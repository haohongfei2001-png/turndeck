// Supplemental tests on the exact same unpacked extension. All delays
// are in the isolated fixture or its disposable background worker.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {launch,install,url,options,populate,chat,reopen,total,tail,centerShort}=require('./history-archive.cjs');
async function resume(dir,errors,warm){
  const shared=warm?await launch(dir):null;
  const times=[];let tab;
  try{
    for(let i=0;i<20;i++){
      const ctx=shared||await launch(dir);
      try{
        const p=tab||await ctx.newPage();
        if(!tab){
          p.setDefaultTimeout(6000);
          p.on('pageerror',e=>errors.push(e.message));
          await p.addInitScript(install,{first:total-tail+1,total,resuming:true});
          await p.goto(url);
          if(warm)tab=p;
        }else await p.reload();
        await require('./enter.cjs')(p.locator('#turndeck-root .entry'));
        await p.waitForFunction(()=>probe.shown>0);
        const time=await p.evaluate(()=>[probe.shown,probe.shown-probe.fixture,probe.shown-probe.open,probe.shown-probe.active]);
        assert.ok(time.every(Number.isFinite));
        times.push(time);
        assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
        await p.waitForTimeout(290);
        assert.equal(await p.locator('#turndeck-root .saved-answer[data-prompt=p1] p').innerText(),'回答 1');
      }finally{if(!shared)await ctx.close()}
    }
  }finally{if(shared)await shared.close()}
  console.log(warm?'20 warm':'20 cold',summary(times));
}
function summary(series){
  if(process.argv.includes('--raw'))console.log('samples',JSON.stringify(series));
  return series[0].map((_,i)=>{
    const sorted=series.map(r=>r[i]).sort((a,b)=>a-b);
    return [sorted[9],sorted[18],sorted[19]].map(n=>+n.toFixed(1));
  });
}
async function delayedWriter(dir,errors,late=false){
  const ctx=await launch(dir);
  try{
    await options(ctx);
    const worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
    await worker.evaluate(late=>{
      const original=metadata;
      metadata=async (tab,message)=>{
        // In the late case the reader opens before it learns the bookmark.
        // Both cases then hold the actual writer queue until the body is shown.
        if(message.op==='context'){
          if(late&&message.preview&&!self.releasePreview)
            await new Promise(done=>{self.releasePreview=done});
          if(!message.preview&&!self.releaseWriter)
            await new Promise(done=>{self.releaseWriter=done});
        }
        return original(tab,message);
      };
    },late);
    const p=await ctx.newPage();
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(install,{first:total-tail+1,total,resuming:true});
    await p.goto(url);
    const root=p.locator('#turndeck-root'),draft=root.locator('.draft textarea');
    await require('./enter.cjs')(root.locator('.entry'));
    if(late)await worker.evaluate(()=>self.releasePreview());
    await draft.waitFor();
    assert.ok(await worker.evaluate(()=>typeof self.releaseWriter==='function'));
    await p.waitForFunction(()=>probe.shown>0);
    await draft.fill('此时新写');
    await worker.evaluate(()=>self.releaseWriter());
    await draft.nth(1).waitFor({state:'attached'});
    assert.deepEqual(await draft.evaluateAll(els=>els.map(el=>el.value)),['此时新写','此前未发']);
    assert.equal(await root.locator('.saved-answer[data-prompt=p1] p').innerText(),'回答 1');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS - first saved answer before draft claim, both drafts retained',late?'late preview':'ordinary preview');
  }finally{await ctx.close()}
}
async function preempt(dir,errors){
  const ctx=await launch(dir);
  try{
    const p=await chat(ctx,total-tail+1,errors),root=p.locator('#turndeck-root');
    const sw=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
    await sw.evaluate(()=>{
      const original=historyStore.content;
      const delayed=new Set(['p1','p3','p5']);
      self.needed=[];
      historyStore.content=async m=>{
        const r=await original(m);
        const waiting=m.action==='get'&&[m,...m.near??[]].find(r=>delayed.has(r.prompt));
        if(waiting){
          self.needed.push(waiting.prompt);
          await new Promise(done=>setTimeout(done,1450));
          self.firstReturned=true;
        }
        return r;
      };
    });
    const nav=root.locator('nav'),draft=root.locator('.draft textarea');
    await draft.fill('未发内容');
    await nav.locator('[data-saved-start]').waitFor({state:'attached'});
    await nav.evaluate(el=>el.scrollTop=0);
    const hit=async n=>nav.locator('.saved-question[data-saved-prompt=p'+n+']').click();
    await hit(1);
    assert.equal(await root.locator('.saved-answer[aria-busy=true]').count(),1);
    assert.ok(await p.locator('[data-td-answer]:visible').count(),'First pending read cleared the web answer');
    await hit(2);
    await root.locator('.saved-answer[data-prompt=p2] p').waitFor();
    assert.ok(!await sw.evaluate(()=>self.firstReturned),'A delayed first answer blocked the second');
    await p.waitForTimeout(1550);
    assert.equal(await root.locator('.saved-answer[data-prompt=p2] p').innerText(),'回答 2');
    assert.ok((await sw.evaluate(()=>self.needed)).includes('p1'));
    assert.equal(await draft.inputValue(),'未发内容');
    console.log('PASS - preempted a delayed first response, second wins even after first returns');
    await sw.evaluate(()=>{
      const original=historyStore.content;
      historyStore.content=async m=>{
        const r=await original(m);
        if(m.action==='get'&&[m,...m.near??[]].some(r=>r.prompt==='p327')){
          self.needed.push('p327');
          await new Promise(done=>setTimeout(done,950));
        }
        return r;
      };
    });
    await centerShort(nav,327);
    await hit(327);
    assert.equal(await root.locator('.saved-answer[aria-busy=true]').count(),1);
    assert.equal(await root.locator('.saved-answer[data-prompt=p2] p').innerText(),'回答 2');
    assert.equal(await root.locator('.saved-answer').getAttribute('aria-label'),'相同的问题');
    await p.evaluate(()=>{document.documentElement.dataset.workspaceId='workspace-2'});
    await p.waitForTimeout(1150);
    assert.ok((await sw.evaluate(()=>self.needed)).includes('p327'));
    assert.equal(await root.locator('.saved-answer[data-prompt],.saved-question,.saved-answer[aria-label]').count(),0);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS - revocation while still in flight, no stale answer or title leaked');
  }finally{await ctx.close()}
}
function bind({round,first,total}){
  window.addEventListener('DOMContentLoaded',()=>{
    const list=document.getElementById('thread-list'),host=document.getElementById('scroll');
    const v=window.arrival={started:0,n:0};
    const group=(q,a)=>{
      const el=document.createElement('div');
      el.dataset.virtualizedTurn='';el.append(q,a);return el;
    };
    const current=[...list.children],groups=[];
    for(let i=0;i<current.length;i+=2)groups.push(group(current[i],current[i+1]));
    list.append(...groups);
    const rail=()=>document.getElementById('turndeck-root')?.shadowRoot.querySelector('nav');
    window.addEventListener('wheel',e=>{
      if(!e.isTrusted||!v.armed||v.started||e.deltaY>=0)return;
      v.started=performance.now();
    },{capture:true,passive:true});
    host.addEventListener('scroll',()=>{
      if(!v.started||host.scrollTop>0||v.n++)return;
      v.request=performance.now();
      setTimeout(()=>{
        const added=[];
        for(let n=first-12;n<first;n++){
          const q=append('user','问题 '+n),a=append('assistant','');
          q.parentElement.dataset.messageId='p'+n;
          a.parentElement.dataset.messageId='a'+n;
          q.closest('section').dataset.turnId='turn-'+(2*n-1);
          a.closest('section').dataset.turnId='turn-'+(2*n);
          a.append(Object.assign(document.createElement('p'),{textContent:'新回答 '+n+' · '+round}));
          added.push(group(q.closest('section'),a.closest('section')));
        }
        list.prepend(...added);v.mount=performance.now();
        function check(){
          const row=rail()?.querySelector('.turn');
          if(!row||row.dataset.tdTurn!=='turn-985'||row.disabled||!row.offsetHeight)return requestAnimationFrame(check);
          if(Array.from(rail().querySelectorAll('.turn')).slice(0,12).some((r,i)=>{
            const n=493+i,body=list.children[i].querySelector('.markdown p');
            return r.textContent!=='问题 '+n||body.textContent!=='新回答 '+n+' · '+round;
          }))throw Error('Version or order mismatch');
          v.ready=performance.now();
        }
        queueMicrotask(()=>requestAnimationFrame(check));
      },80);
    });
  },{once:true});
}
async function parallel(dir,errors){
  const ctx=await launch(dir);
  const samples={off:[],part:[],full:[],slow:[]};
  try{
    await options(ctx);
    const worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
    const all=Object.keys(samples);
    for(let round=0;round<20;round++)for(let j=0;j<all.length;j++){
      const mode=all[(j+round)%4];
      await worker.evaluate(mode=>{
        self.realContent??=historyStore.content;
        historyStore.content=async m=>{
          if(mode==='slow'&&m.action!=='index')await new Promise(done=>setTimeout(done,180));
          const res=await self.realContent(m);
          if(m.action==='index'&&res.ok){
            if(mode==='off')return {...res,mode:'session',items:[]};
            if(mode==='part')res.items=res.items.filter(r=>+r.prompt.slice(1)>=501);
          }
          return res;
        };
      },mode);
      const p=await ctx.newPage(),first=505;
      p.setDefaultTimeout(7000);p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(install,{first,total});
      await p.addInitScript(bind,{round:round*4+j,first,total});
      await p.goto(url);await p.bringToFront();
      const root=p.locator('#turndeck-root'),nav=root.locator('nav'),draft=root.locator('.draft textarea');
      await require('./enter.cjs')(root.locator('.entry'));
      await root.locator('.turn').last().click();await draft.fill('未发送的原稿');
      if(mode!=='off')await nav.locator('[data-saved-start]').waitFor({state:'attached'});
      await nav.evaluate(n=>{
        const first=n.querySelector('.turn').getBoundingClientRect().top;
        n.scrollTop+=first-n.getBoundingClientRect().top+418;
      });
      await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const pos=await nav.boundingBox();await p.mouse.move(pos.x+pos.width*.4,pos.y+pos.height*.45);
      await p.evaluate(()=>arrival.armed=true);
      await p.mouse.wheel(0,-155);
      await p.waitForFunction(()=>arrival.ready>0);
      const v=await p.evaluate(()=>arrival);
      assert.equal(v.n,1);
      assert.equal(await nav.locator('.turn').count(),36);
      assert.equal(await draft.inputValue(),'未发送的原稿');
      assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
      samples[mode].push([v.request-v.started,v.ready-v.mount,v.ready-v.started]);
      await p.close();
    }
    for(const [mode,series] of Object.entries(samples)){
      console.log(mode,series.length,summary(series));
    }
  }finally{await ctx.close()}
}
async function main(){
  const tests={writer:delayedWriter,late:(d,e)=>delayedWriter(d,e,true),race:preempt,clear:(d,e)=>reopen(d,e,true),warm:(d,e)=>resume(d,e,true),cold:(d,e)=>resume(d,e,false),parallel};
  const names=process.argv.slice(2).filter(arg=>arg!=='--raw');
  for(const name of names.length?names:Object.keys(tests)){
    assert.ok(Object.hasOwn(tests,name),'Unknown test '+name);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-history-')),errors=[];
    try{
      const writer=name==='writer'||name==='late';
      await populate(dir,errors,writer||name==='warm'||name==='cold',writer?'此前未发':undefined);
      await tests[name](dir,errors);
      assert.deepEqual(errors,[]);
    }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
  }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
