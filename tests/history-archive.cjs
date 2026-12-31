// Real unpacked extension, disposable profile and a full browser restart.
// Only the local synthetic fixture can navigate. No account or network access.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const ext=path.resolve(__dirname,'../extension'),url='https://chatgpt.com/c/td-archive-528';
const source=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8')
  .replace('data-logged-out','').replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="td-archive">');
const total=528,tail=24;
async function launch(dir,visible=false){
  const ctx=await require('./test-window.cjs').launch(chromium,dir,{
    channel:'chromium',headless:!visible,executablePath:require('../scripts/browser-path.cjs')(),
    ignoreDefaultArgs:['--disable-extensions'],args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext],
    locale:'zh-CN',viewport:{width:1360,height:840}
  });
  ctx.setDefaultTimeout(15000);
  await ctx.route('https://**/*',r=>r.request().isNavigationRequest()&&r.request().url()===url?
    r.fulfill({contentType:'text/html;charset=utf-8',body:source}):r.abort());
  return ctx;
}
async function options(ctx){
  const worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'))||
    await ctx.waitForEvent('serviceworker',w=>w.url().endsWith('/session.js'));
  const p=await ctx.newPage();
  await p.goto(new URL('options.html',worker.url()).href);
  await p.locator('#historySettings:enabled').waitFor();
  return p;
}
const status=p=>p.evaluate(()=>chrome.runtime.sendMessage({op:'history',action:'status'}));
function install({first,total,resuming=false,long}){
  document.addEventListener('DOMContentLoaded',()=>{
    const list=document.getElementById('thread-list');
    list.replaceChildren();
    // On the second visit these are the *only* nodes created. The site has
    // neither the other 504 answers nor a pagination callback that could supply them.
    if(long==='reading'&&sessionStorage.full)first=503;
    for(let n=first;n<=total;n++){
      const question=append('user',n===long?'长问题展开和收起后仍可连续阅读。'.repeat(180):n<3?'相同的问题':'问题 '+n);
      const answer=append('assistant','');
      question.parentElement.dataset.messageId='p'+n;
      answer.parentElement.dataset.messageId='a'+n;
      question.closest('section').dataset.turnId='turn-'+(2*n-1);
      answer.closest('section').dataset.turnId='turn-'+(2*n);
      const paragraph=document.createElement('p');
      paragraph.textContent='回答 '+n;
      answer.append(paragraph);
      if(long==='reading'&&n===504){
        for(let i=1;i<=60;i++){
          const line=document.createElement('p');
          line.textContent='段落 '+i;answer.append(line);
          if(i===30){
            const pre=document.createElement('pre');
            pre.style.overflow='auto';pre.textContent='0123456789'.repeat(60);answer.append(pre);
          }
        }
      }
      if(n===504&&long==='reading'&&sessionStorage.full){
        const tool=document.createElement('button');tool.textContent='复制';answer.prepend(tool);
        answer.style.paddingTop='45px';
      }
      if(n===1){
        const pre=document.createElement('pre'),code=document.createElement('code');
        code.textContent='line 1\n  line 2';pre.append(code);
        const table=document.createElement('table');
        const merged=table.insertRow().insertCell();
        merged.textContent='保留表格';merged.colSpan=2;merged.rowSpan=2;
        table.rows[0].insertCell().textContent='右上';
        table.insertRow().insertCell().textContent='右下';
        const content=document.createElement('div');
        content.innerHTML='<math display="block"><mrow><mo>−</mo><mfrac><msub><mi>x</mi><mn>1</mn></msub><mn>2</mn></mfrac></mrow></math>'+
          '<a href="https://example.org/paper#result">出处</a>'+
          '<a href="https://example.org/paper?private=synthetic">受限链接</a><img alt="仅在网页中">';
        const action=document.createElement('button');action.textContent='仅在网页操作';
        answer.append(pre,table,action,content);
        answer.insertAdjacentHTML('beforeend','<p>松影 松影 松<b>影</b></p><p>隔</p><p>断</p>'+
          '<table><tr><td>网</td><td>格</td></tr></table><p>硬<br>换</p>');
      }
    }

    if(resuming){
      const nodes=[...list.children];
      for(let i=0;i<nodes.length;i+=2){
        const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';
        wrapper.append(nodes[i],nodes[i+1]);list.append(wrapper);
      }
    }
    const state=window.probe={clicks:[],fixture:performance.now()};

    if(resuming){
      const active=new MutationObserver(()=>{
        if(!document.documentElement.hasAttribute('data-td-active'))return;
        state.active=performance.now();active.disconnect();
      });
      active.observe(document.documentElement,{attributes:true,attributeFilter:['data-td-active']});
      if(document.documentElement.hasAttribute('data-td-active')){state.active=state.fixture;active.disconnect()}
    }
    const shown=el=>{
      if(!el||!el.checkVisibility({visibilityProperty:true,opacityProperty:true}))return false;
      const box=el.getBoundingClientRect();
      return box.width>0&&box.height>0&&box.top>=0&&box.bottom<=innerHeight&&box.left>=0&&box.right<=innerWidth;
    };
    // Count through the first rendering opportunity with readable text,
    // not merely a reply message, a question, or an empty answer container.
    function observe(){
      const root=document.querySelector('#turndeck-root')?.shadowRoot;
      if(root&&!state.native&&shown(list.querySelector('[data-td-answer] .markdown p')))state.native=performance.now();
      if(root&&!state.saved&&root.querySelector('[data-saved-start] .saved-question'))state.saved=performance.now();
      if(resuming){
        if(document.documentElement.hasAttribute('data-td-active'))state.open??=performance.now();
        const match=root?.querySelector('.saved-answer[data-prompt=p1] p');
        if(shown(match)&&match.textContent==='回答 1')state.shown=performance.now();
      }
      if(resuming?!state.shown:!state.native||!state.saved)requestAnimationFrame(observe);
    }
    requestAnimationFrame(observe);
    window.addEventListener('click',e=>{
      const button=e.composedPath().find(el=>el.classList?.contains('saved-question'));
      if(!e.isTrusted||!button)return;
      const prompt=button.dataset.savedPrompt,root=button.getRootNode(),at=performance.now();
      const click={prompt,at};state.clicks.push(click);
      function sample(){
        const pane=root.querySelector('.saved-answer'),p=pane?.querySelector('p');
        if(pane?.dataset.prompt===prompt&&shown(p)&&p.textContent==='回答 '+prompt.slice(1)){
          click.ready=performance.now();return;
        }
        if(performance.now()-at<15000)requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    },{capture:true,passive:true});
  },{once:true});
}
async function chat(ctx,first,errors,long){
  const p=await ctx.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(install,{first,total,long});
  await p.goto(url);
  await require('./enter.cjs')(p.locator('#turndeck-root .entry'));
  await p.waitForFunction(()=>probe.native>0);
  return p;
}
// The synthetic saved prefix consists entirely of single-line questions.
// Measure its actual extent before jumping. Never wait for the answer here.
function centerShort(nav,n,count=total-tail){
  return nav.evaluate((el,{n,count})=>{
    const at=performance.now(),rail=el.querySelector('[data-saved-start]').getBoundingClientRect();
    if(!rail.height||n<1||n>count)throw Error('Invalid fixture jump to '+n);
    el.scrollTop+=rail.top-el.getBoundingClientRect().top+(n-.5)*rail.height/count-el.clientHeight/2;
    return [probe.clicks.length,at];
  },{n,count});
}
async function populate(dir,errors,bookmark=false,draft,long,visible=false){
  const ctx=await launch(dir,visible);
  try{
    const settings=await options(ctx);
    assert.equal((await status(settings)).mode,'session');
    await settings.locator('#historySettings').click();
    await settings.locator('[name=retentionMode][value=forever]').check();
    await settings.locator('#confirm').click();
    await settings.locator('#historySettings:enabled').waitFor();
    assert.equal((await status(settings)).mode,'forever');
    const p=await chat(ctx,1,errors,long);
    const deadline=Date.now()+45000;
    let stored=await status(settings);
    while(stored.count<total&&Date.now()<deadline){
      await new Promise(resolve=>setTimeout(resolve,100));
      stored=await status(settings);
    }
    assert.equal(stored.count,total,'A completed prompt and answer must commit as a pair');
    assert.ok(stored.used>0);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    if(draft)await p.locator('#turndeck-root .draft textarea').fill(draft);
    if(bookmark){
      await p.locator('#turndeck-root .turn').first().click();
      await p.waitForFunction(()=>document.querySelector('[data-td-answer] .markdown p')?.textContent==='回答 1');
      await p.waitForTimeout(420);
    }
    console.log('PASS · installed extension saved',stored.count,'pairs,',stored.used,'logical bytes');
  }finally{await ctx.close()}
}
async function reopen(dir,errors,clearCopies=false){
  const ctx=await launch(dir);
  try{
    // No settings or database probe before the first read in this process.
    const p=await chat(ctx,total-tail+1,errors),root=p.locator('#turndeck-root');
    const draft=root.locator('.draft textarea'),nav=root.locator('nav');
    await draft.fill('保留原稿');
    await nav.locator('[data-saved-start]').waitFor({state:'attached'});
    assert.equal(await p.locator('#thread-list section').count(),2*tail);
    await nav.evaluate(n=>{probe.jump=performance.now();n.scrollTop=0});
    const read=async n=>{
      const button=nav.locator('.saved-question[data-saved-prompt="p'+n+'"]');
      assert.equal(await button.textContent(),'相同的问题');
      const prior=await p.evaluate(()=>probe.clicks.length);
      await button.click();
      await p.waitForFunction(i=>!!probe.clicks[i]?.ready,prior);
      const answer=root.locator('.saved-answer[data-prompt="p'+n+'"]');
      assert.equal(await answer.isVisible(),true);
      assert.equal(await answer.locator('p').first().innerText(),'回答 '+n);
      assert.equal(await draft.inputValue(),'保留原稿');
      return answer;
    };
    const first=await read(1);
    assert.equal(await first.locator('pre code').textContent(),'line 1\n  line 2');
    assert.deepEqual(await first.locator('table').first().locator('td').allTextContents(),['保留表格','右上','右下']);
    assert.deepEqual(await first.locator('td').first().evaluate(el=>[el.colSpan,el.rowSpan]),[2,2]);
    assert.equal(await first.locator('math[display=block] mrow').textContent(),'−x12');
    assert.equal(await first.locator('mfrac msub mn').textContent(),'1');
    assert.equal(await first.locator('a[href]').getAttribute('href'),'https://example.org/paper#result');
    assert.equal(await first.locator('img,[href*="private"]').count(),0);
    assert.equal(await first.locator('.saved-omission').count(),1);
    assert.equal(await first.locator('button').count(),0);
    // Replace one verified answer with the next in place. A paired hide
    // and show in a single task is invisible to a frame-only assertion.
    await first.evaluate(pane=>{
      probe.blank=false;
      const watch=new MutationObserver(records=>{
        if(records.some(r=>r.attributeName==='hidden'||r.type==='childList'&&r.removedNodes.length&&!r.addedNodes.length))
          probe.blank=true;
      });
      watch.observe(pane,{attributes:true,attributeFilter:['hidden'],childList:true});
      probe.stopWatching=()=>{watch.disconnect();delete probe.stopWatching;return probe.blank};
    });
    for(const n of [2,1]){
      await read(n);
      assert.deepEqual(await nav.locator('[aria-current=true]').evaluateAll(nodes=>nodes.map(b=>b.dataset.savedPrompt)),['p'+n]);
      assert.equal(await nav.locator('.saved-question[aria-pressed=true]').count(),1);
    }
    assert.equal(await p.evaluate(()=>probe.stopWatching()),false,'Reselection temporarily removed the answer');
    // The current answer stays put while browsing hundreds of rows away.
    // Reopening the rail must restore the real button in the first frame.
    await draft.focus();
    await nav.evaluate(n=>n.scrollTop=n.scrollHeight);
    await nav.locator('[data-saved-prompt=p1]').waitFor({state:'detached'});
    await root.locator('.more').click();await root.locator('.collapse-action').click();
    await root.locator('.restore').click();
    assert.ok(await nav.evaluate(n=>{
      const row=n.querySelector('[data-saved-prompt=p1][aria-current=true]');
      if(!row||row!==n.getRootNode().activeElement)return false;
      const box=row.getBoundingClientRect(),rail=n.getBoundingClientRect();
      return box.top>=rail.top-1&&box.bottom<=rail.bottom+1;
    }),'Reopened rail lost the off-screen selection');
    assert.equal(await first.locator('p').first().innerText(),'回答 1');
    assert.equal(await draft.inputValue(),'保留原稿');
    const query=root.locator('.search input'),ordinal=root.locator('.passages output');
    await root.locator('.more').click();await root.locator('.search-action').click();
    for(const term of ['隔断','网格','硬换']){
      await query.fill(term);assert.equal(await ordinal.count(),0,'False saved match '+term);
    }
    await query.fill('松影');assert.equal(await ordinal.innerText(),'– / 3');
    for(const i of [1,2,3]){
      await query.press('Enter');assert.equal(await ordinal.innerText(),i+' / 3');
      assert.deepEqual(await p.evaluate(()=>{
        const r=CSS.highlights.get('turndeck-passage')?.values().next().value;
        return r&&[r.toString(),r.startOffset,r.endContainer.parentElement.localName];
      }),['松影',3*(i-1),i===3?'b':'p']);
    }
    await nav.locator('[data-saved-prompt=p1]').click();
    assert.equal(await ordinal.innerText(),'1 / 3','Click a matching saved card to navigate to its first occurrence');
    assert.equal(await p.evaluate(()=>CSS.highlights.get('turndeck-passage')?.values().next().value?.startOffset),0);
    await nav.locator('[data-saved-prompt=p2]').click();
    assert.equal(await ordinal.innerText(),'– / 3');
    await query.press('Escape');assert.equal(await draft.inputValue(),'保留原稿');
    assert.equal(await p.evaluate(()=>CSS.highlights.has('turndeck-passage')),false);
    assert.equal(await p.locator('#thread-list section').count(),2*tail);
    assert.equal(await p.locator('[data-message-id="p1"]').count(),0);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    const times=await p.evaluate(()=>({
      nativeFirstFrame:probe.native,savedListMounted:probe.saved,
      jumpToFirstAnswer:probe.clicks[0].ready-probe.jump,
      clickToFirstAnswer:probe.clicks[0].ready-probe.clicks[0].at,
      clickToRepeat:probe.clicks[2].ready-probe.clicks[2].at
    }));
    assert.ok(Object.values(times).every(Number.isFinite));
    console.log('PASS · cold profile reopen, 504 unseen pairs, same-text questions, read timings (ms)',times);
    const slow=process.argv.includes('--slow');
    if(slow||process.argv.includes('--samples')){
      // A click can use a prefetched answer, join a request or start one.
      // Neither a first visit nor a worker message proves physical disk I/O.
      const sw=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
      assert.ok(sw);
      await sw.evaluate(slow=>{
        const gets=[];
        // Only in this throwaway worker. No request is skipped: add an
        // explicit delay before reading the same IndexedDB transaction.
        const original=historyStore.content;
        if(slow)historyStore.content=async m=>{
          if(m.action==='get')await new Promise(done=>setTimeout(done,36));
          return original(m);
        };
        const watch=m=>{
          if(m?.op==='history'&&m.action==='get'&&/^p\d+$/.test(m.prompt))
            for(const item of [m,...m.near??[]])gets.push([item.prompt,performance.timeOrigin+performance.now()]);
        };
        chrome.runtime.onMessage.addListener(watch);
        self.finishSample=()=>{
          if(slow)historyStore.content=original;
          chrome.runtime.onMessage.removeListener(watch);delete self.finishSample;return gets;
        };
      },slow);
      await p.evaluate(()=>{
        probe.mark=e=>{
          const b=e.composedPath().find(el=>el.classList?.contains('saved-question'));
          if(!e.isTrusted||!b)return;
          const c=probe.clicks.at(-1),pane=b.getRootNode().querySelector('.saved-answer');
          // Bubble phase, after the target's own handler and before any async reply.
          c.sync=pane.dataset.prompt===c.prompt&&!pane.hidden&&!pane.hasAttribute('aria-busy');
        };
        window.addEventListener('click',probe.mark);
      });
      const samples=[];
      let gets;
      try{
        // Coprime stride, 28 distinct targets. Switch away before each repeat.
        const order=Array.from({length:28},(_,i)=>30+16*(i*11%28));
        for(let i=0;i<order.length;i+=2)for(const repeat of [false,true])for(const n of order.slice(i,i+2)){
          const [index,jump]=await centerShort(nav,n);
          await nav.locator('.saved-question[data-saved-prompt="p'+n+'"]').click();
          await p.waitForFunction(i=>!!probe.clicks[i]?.ready,index);
          const c=await p.evaluate(i=>({...probe.clicks[i],origin:performance.timeOrigin}),index);
          assert.equal(c.prompt,'p'+n);assert.equal(typeof c.sync,'boolean');
          samples.push({...c,repeat,jump});
        }
        assert.equal(await draft.inputValue(),'保留原稿');
        assert.equal(await p.locator('#thread-list section').count(),2*tail);
      }finally{
        gets=await sw.evaluate(()=>self.finishSample());
        await p.evaluate(()=>{window.removeEventListener('click',probe.mark);delete probe.mark});
      }
      assert.ok(gets.length,'Expected history get messages from the installed worker');
      const p95=values=>values.length?+values.sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1].toFixed(2):null;
      for(const repeat of [false,true]){
        const rows=samples.filter(c=>c.repeat===repeat);
        const waiting=rows.filter(c=>!c.sync);
        const received=waiting.filter(c=>gets.some(([id,t])=>id===c.prompt&&t>=c.origin+c.at&&t<=c.origin+c.ready));
        const report=r=>({n:r.length,clickP95:p95(r.map(c=>c.ready-c.at))});
        console.log(repeat?'Repeat (ms)':'First selection (ms)',{
          ...report(rows),jumpP95:p95(rows.map(c=>c.ready-c.jump)),
          readyInHandler:report(rows.filter(c=>c.sync)),async:report(waiting),
          asyncWithGetReceivedDuringClick:report(received)
        });
      }
    }
    if(clearCopies){
      const opt=await options(ctx);
      const clear=category=>opt.evaluate(async category=>{
        const {epoch}=await chrome.runtime.sendMessage({op:'status'});
        const {historyEpoch}=await chrome.runtime.sendMessage({op:'history',action:'status'});
        return chrome.runtime.sendMessage({op:'clear',epoch,historyEpoch,category});
      },category);
      await clear('drafts');await p.bringToFront();
      await read(2);
      assert.equal((await status(opt)).count,total);
      await clear('reading');
      await centerShort(nav,322);
      await nav.locator('.saved-question[data-saved-prompt=p322]').click();
      await root.locator('.saved-answer[data-prompt=p322]').waitFor();
      assert.equal(await root.locator('.saved-answer p').innerText(),'回答 322');
      assert.ok((await clear('history')).historyCleared);
      await nav.locator('[data-saved-start]').waitFor({state:'detached'});
      await p.waitForTimeout(280);
      assert.equal((await status(opt)).count,0);
      assert.equal(await draft.inputValue(),'保留原稿');
      assert.equal(await root.locator('.saved-answer[data-prompt]').count(),0);
      await p.evaluate(()=>{append('user','新的合成问题');append('assistant','新的合成回答')});
      await p.waitForTimeout(450);
      assert.equal((await status(opt)).count,1);
      assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
      console.log('PASS · individual clear, old rows stay cleared, new replies storable, no send');
      return;
    }
    await p.locator('main').evaluate(m=>m.dataset.branchCount='2');
    await nav.locator('[data-saved-start]').waitFor({state:'detached'});
    assert.equal(await root.locator('.saved-answer:visible').count(),0);
    assert.equal(await root.locator('.saved-answer[aria-label],.saved-answer[data-prompt]').count(),0);
    await p.locator('main').evaluate(m=>delete m.dataset.branchCount);
    await nav.locator('[data-saved-start]').waitFor({state:'attached'});
    await nav.evaluate(n=>n.scrollTop=0);
    await read(1);
    // A virtualized round trip must preserve the original focused button.
    // Pressing a locator here would silently focus its replacement.
    const second=await nav.locator('[data-saved-prompt=p2]').elementHandle();
    await second.focus();
    for(const n of [252,1]){
      await centerShort(nav,n);
      await nav.locator('[data-saved-prompt=p'+n+']').waitFor({state:'attached'});
      if(n===252)assert.ok(await nav.evaluate(async rail=>{
        const list=rail.querySelector('[data-saved-start]'),before=[...list.children];
        const y=rail.scrollTop,d=rail.clientHeight/3;
        for(const top of [y+d,y-d,y]){
          rail.scrollTop=top;
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
          if(before.length!==list.children.length||before.some((c,i)=>c!==list.children[i]))return false;
        }
        return true;
      }),'A short reversal recycled covered questions');
      assert.ok(await second.evaluate(b=>b.isConnected&&b.getRootNode().activeElement===b));
      const ids=await nav.locator('.saved-question').evaluateAll(rows=>rows.map(b=>Number(b.dataset.savedPrompt.slice(1))));
      assert.ok(ids.length<80&&ids.every((id,i)=>!i||ids[i-1]<id));
    }
    await p.keyboard.press('Enter');
    await root.locator('.saved-answer[data-prompt=p2] p').waitFor();
    assert.equal(await root.locator('.saved-answer p').first().innerText(),'回答 2');
    await second.dispose();
    // An account change must hide the previous owner's private copy before
    // any further click, even though the same URL and DOM are still present.
    await p.evaluate(async()=>{
      document.documentElement.dataset.userId='td-other';
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    });
    assert.equal(await root.locator('.saved-answer:visible').count(),0);
    assert.equal(await root.locator('.saved-question:visible').count(),0);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS · identity change quarantined the open answer and question list');
  }finally{await ctx.close()}
}
async function collapseLong(nav){
  const disclosure=nav.locator('[data-saved-prompt=p252]+.expand');
  await disclosure.click();
  const expanded=await nav.evaluate(rail=>{
    const rect=n=>rail.querySelector('[data-saved-prompt=p'+n+']').getBoundingClientRect();
    const box=rect(252);
    return {tall:box.height>2*rail.clientHeight,top:rail.scrollTop+box.top-rail.getBoundingClientRect().top-12,
      gap:rect(253).top-box.bottom,normal:rect(254).top-rect(253).bottom};
  });
  assert.ok(expanded.tall&&Math.abs(expanded.gap-expanded.normal)<1,'Wrong height after expansion');
  await nav.evaluate(rail=>rail.scrollTop=0);
  await nav.locator('[data-saved-prompt=p1]').waitFor({state:'attached'});
  await nav.evaluate((rail,top)=>rail.scrollTop=top,expanded.top);
  await nav.locator('[data-saved-prompt=p253]').waitFor({state:'attached'});
  const before=await nav.evaluate(rail=>rail.scrollTop);
  await disclosure.click();
  assert.ok(await nav.evaluate((rail,before)=>{
    const view=rail.getBoundingClientRect(),r=rail.querySelector('[data-saved-prompt=p260]')?.getBoundingClientRect();
    return r&&r.top>view.top&&r.bottom<view.bottom&&Math.abs(rail.scrollTop-before)<1;
  },before),'A stationary collapse left a gap in the viewport');
}

async function refreshNative(dir,errors,overlap=false){
  const ctx=await launch(dir);
  try{
    const p=await chat(ctx,total-tail+1,errors),root=p.locator('#turndeck-root');
    await root.locator('nav [data-saved-start]').waitFor({state:'attached'});
    const button=root.locator('.saved-question[data-saved-prompt="p504"]');
    await centerShort(root.locator('nav'),504);
    await button.click();
    await root.locator('.saved-answer[data-prompt="p504"] p').waitFor();
    assert.equal(await root.locator('.saved-answer p').innerText(),'回答 504');
    const draft=root.locator('.draft textarea');
    if(overlap){
      const sw=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
      await sw.evaluate(()=>{
        const original=historyStore.content;
        const hold=new Promise(done=>self.resumeClick=done);
        historyStore.content=async m=>{
          if(m.action==='get'&&[m,...(m.near||[])].some(r=>r.prompt==='p252'))await hold;
          return original(m);
        };
      });
      await centerShort(root.locator('nav'),252);
      await root.locator('[data-saved-prompt=p252]').click();
      assert.equal(await root.locator('.saved-answer[data-prompt=p504][aria-busy=true]').count(),1);
    }
    await draft.fill('正文更新时保留');
    await p.evaluate(()=>{
      const list=document.getElementById('thread-list');
      const q=append('user','问题 504'),a=append('assistant','新版回答 504');
      q.parentElement.dataset.messageId='p504';a.parentElement.dataset.messageId='revised-a504';
      q.closest('section').dataset.turnId='turn-1007';a.closest('section').dataset.turnId='turn-1008';
      list.prepend(q.closest('section'),a.closest('section'));
    });
    await p.locator('[data-td-answer] [data-message-id="revised-a504"] .markdown').waitFor();
    assert.equal(await root.locator('.saved-answer:visible').count(),0);
    assert.equal(await root.locator('.turn[aria-current=true]').innerText(),'问题 504');
    assert.equal(await draft.inputValue(),'正文更新时保留');
    assert.ok(await draft.evaluate(d=>d.getRootNode().activeElement===d));
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    if(overlap){
      const sw=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
      await sw.evaluate(()=>self.resumeClick());
      await root.locator('.saved-answer[data-prompt=p252] p').waitFor();
      assert.equal(await root.locator('.saved-answer p').innerText(),'回答 252');
      assert.equal(await draft.inputValue(),'正文更新时保留');
      assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
      await collapseLong(root.locator('nav'));
      assert.equal(await root.locator('.saved-answer p').innerText(),'回答 252');
      assert.equal(await draft.inputValue(),'正文更新时保留');
      console.log('PASS · native handoff of previous answer does not cancel latest selection');
      return;
    }
    await root.locator('nav').evaluate(nav=>nav.scrollTop=0);
    await root.locator('.saved-question[data-saved-prompt="p1"]').waitFor();
    await root.locator('.saved-question[data-saved-prompt="p1"]').click();
    await root.locator('.saved-answer[data-prompt="p1"] p').first().waitFor();
    assert.equal(await root.locator('.saved-answer p').first().innerText(),'回答 1');
    assert.equal(await draft.inputValue(),'正文更新时保留');
    console.log('PASS · native revision replaced the correct cached answer without moving draft focus');
  }finally{await ctx.close()}
}
async function resumeLine(dir,errors){
  await populate(dir,errors,false,undefined,'reading');
  const ctx=await launch(dir);
  try{
    const settings=await options(ctx);
    await settings.evaluate(()=>chrome.storage.local.set({readerOptions:{draftLimit:3,rememberReading:true,mode:'continuous'}}));
    const p=await ctx.newPage(),root=p.locator('#turndeck-root');
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(install,{first:total-tail+1,total,resuming:true,long:'reading'});
    await p.goto(url);
    await require('./enter.cjs')(root.locator('.entry'));
    await root.locator('.draft textarea').fill('留在这里');
    await root.locator('nav [data-saved-start]').waitFor({state:'attached'});
    await centerShort(root.locator('nav'),504);
    await root.locator('[data-saved-prompt=p504]').click();
    const pane=root.locator('.saved-answer[data-prompt=p504]');
    await pane.locator('pre').waitFor();
    const measure=(el,set)=>{
      const box=el.closest('#scroll')||el,pre=el.querySelector('pre');
      const y=()=>el.querySelectorAll('p')[30].getBoundingClientRect().top-box.getBoundingClientRect().top;
      if(set){box.scrollTop+=y()-60;pre.scrollLeft=172}
      return [Math.round(y()),pre.scrollLeft];
    };
    const expected=await pane.evaluate(measure,true);
    assert.ok(Math.abs(expected[0]-60)<=1&&expected[1]===172);
    await p.waitForTimeout(420);
    await p.reload();
    await require('./enter.cjs')(root.locator('.entry'));
    await pane.locator('pre').waitFor();
    const reopened=await pane.evaluate(measure,false);
    const native=p.locator('[data-td-answer] [data-message-id=a504] .markdown');
    async function reloadAt(web){
      await p.evaluate(flag=>{sessionStorage.full=flag?'yes':''},web);
      await p.reload();
      await require('./enter.cjs')(root.locator('.entry'));
      const target=web?native:pane;
      await target.locator('pre').waitFor();
      await p.waitForTimeout(360);
      return target.evaluate(measure,false);
    }
    const direct=await reloadAt(true);
    await native.evaluate(measure,true);
    await p.waitForTimeout(420);
    const back=await reloadAt(false);
    await pane.evaluate(measure,true);
    await pane.evaluate(el=>{
      const q=append('user','问题 504'),a=append('assistant','');
      a.replaceChildren(...[...el.querySelector('.saved-body').firstElementChild.childNodes].map(n=>n.cloneNode(true)));
      const tool=document.createElement('button');tool.textContent='复制';a.prepend(tool);
      a.style.paddingTop='45px';a.querySelector('pre').style.overflow='auto';
      q.parentElement.dataset.messageId='p504';a.parentElement.dataset.messageId='a504';
      q.closest('section').dataset.turnId='turn-1007';a.closest('section').dataset.turnId='turn-1008';
      const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';
      wrapper.append(q.closest('section'),a.closest('section'));
      document.getElementById('thread-list').prepend(wrapper);
    });
    await native.waitFor();
    await pane.waitFor({state:'hidden'});
    await p.waitForTimeout(360);
    const handed=await native.evaluate(measure,false);
    console.log('I157 same answer', {expected,reopened,direct,back,handed});
    assert.deepEqual(reopened,expected);
    for(const [name,pos] of Object.entries({direct,back,handed}))
      assert.ok(Math.abs(pos[0]-expected[0])<=1&&pos[1]===expected[1],name+' '+pos);
    assert.equal(await root.locator('.turn[aria-current=true]').innerText(),'问题 504');
    assert.equal(await root.locator('.draft textarea').inputValue(),'留在这里');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    // A short saved reply starts at the top of its pane and may never
    // supply a caret at the ordinary reading line. Preserve its first
    // glyph on the same-version handoff, not an unrelated scroll origin.
    await centerShort(root.locator('nav'),503);
    await root.locator('[data-saved-prompt=p503]').click();
    const short=root.locator('.saved-answer[data-prompt=p503]');
    await short.locator('p').waitFor();
    const glyph=(el)=>{
      const box=el.closest('#scroll')||el,p=el.querySelector('p'),range=document.createRange();
      range.setStart(p.firstChild,0);range.collapse(true);
      return range.getBoundingClientRect().top-box.getBoundingClientRect().top;
    };
    const shortLine=await short.evaluate(glyph);
    // A different reply is generating throughout the fixed-height mount.
    const tailMessage=p.locator('[data-message-id=a528]');
    await tailMessage.evaluate(el=>el.setAttribute('data-is-streaming','true'));
    await p.evaluate(()=>{
      const list=document.getElementById('thread-list');
      for(const n of [503,502]){
        const q=append('user','问题 '+n),a=append('assistant','');
        if(n===503)a.style.height='48px';
        else a.insertAdjacentHTML('beforeend','<p>回答 '+n+'</p>');
        q.parentElement.dataset.messageId='p'+n;a.parentElement.dataset.messageId='a'+n;
        q.closest('section').dataset.turnId='turn-'+(2*n-1);
        a.closest('section').dataset.turnId='turn-'+(2*n);
        const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';
        wrapper.append(q.closest('section'),a.closest('section'));list.prepend(wrapper);
      }
    });
    const shell=p.locator('[data-message-id=a503] .markdown');
    await p.waitForTimeout(140);
    assert.ok(await shell.evaluate(el=>el.offsetHeight>0&&!el.textContent));
    assert.ok(await short.locator('p').isVisible(),'A nonempty box with no reply replaced a readable answer');
    assert.equal(await short.evaluate(glyph),shortLine);
    await shell.evaluate(el=>el.insertAdjacentHTML('beforeend','<p>回答 503</p>'));
    const nativeShort=p.locator('[data-td-answer] [data-message-id=a503] .markdown');
    await nativeShort.waitFor();await short.waitFor({state:'hidden'});
    await p.waitForTimeout(360);
    const shortHanded=await nativeShort.evaluate(glyph);
    await tailMessage.evaluate(el=>el.removeAttribute('data-is-streaming'));
    console.log('I157 short answer source line', {shortLine,shortHanded});
    assert.ok(Math.abs(shortHanded-shortLine)<=1,'The short cached reply moved on native handoff');
    assert.equal(await root.locator('.turn[aria-current=true]').innerText(),'问题 503');
    assert.equal(await root.locator('.draft textarea').inputValue(),'留在这里');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    // Choosing a verified saved answer transfers reading ownership.
    // A subsequent native page may have no overlapping old live rows.
    // The actual destination is present and belongs to the same branch.
    await centerShort(root.locator('nav'),501);
    await root.locator('[data-saved-prompt=p501]').click();
    const saved501=root.locator('.saved-answer[data-prompt=p501]');
    await saved501.locator('p').waitFor();
    await p.evaluate(()=>{
      fixture.modeChanges=0;
      new MutationObserver(records=>fixture.modeChanges+=records.length)
        .observe(document.documentElement,{attributeFilter:['data-td-active']});
      const list=document.getElementById('thread-list');
      list.replaceChildren();
    });
    await p.waitForTimeout(120);
    assert.ok(await saved501.locator('p').isVisible(),'The saved reader closed between native windows');
    assert.ok(await root.locator('.draft .send').isDisabled(),'No delivery target exists in the empty window');
    assert.equal(await root.locator('.draft textarea').inputValue(),'留在这里');
    assert.equal(await p.evaluate(()=>fixture.modeChanges),0);
    await p.evaluate(()=>{
      const list=document.getElementById('thread-list');
      for(const n of [500,501]){
        const q=append('user','问题 '+n),a=append('assistant','');
        a.insertAdjacentHTML('beforeend','<p>回答 '+n+'</p>');
        q.parentElement.dataset.messageId='p'+n;a.parentElement.dataset.messageId='a'+n;
        q.closest('section').dataset.turnId='turn-'+(2*n-1);
        a.closest('section').dataset.turnId='turn-'+(2*n);
        const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';
        wrapper.append(q.closest('section'),a.closest('section'));list.append(wrapper);
      }
    });
    await p.waitForTimeout(450);
    assert.equal(await p.evaluate(()=>fixture.modeChanges),0,'The previous native selection closed the active saved reader');
    await p.locator('[data-td-answer] [data-message-id=a501] .markdown').waitFor();
    assert.equal(await saved501.count(),0);
    assert.equal(await root.locator('.turn[aria-current=true]').innerText(),'问题 501');
    assert.equal(await root.locator('.draft textarea').inputValue(),'留在这里');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS · saved selection owns the reader across a disjoint native window');
    await p.setViewportSize({width:835,height:820});
    await root.locator('.pick').waitFor();
    // A successful handoff does not end the logical reading selection.
    // The native virtualizer can evict that same reply in its next window.
    await p.evaluate(()=>{
      const list=document.getElementById('thread-list');
      list.replaceChildren();
      for(const n of [503,504]){
        const q=append('user','问题 '+n),a=append('assistant','');
        a.insertAdjacentHTML('beforeend','<p>回答 '+n+'</p>');
        q.parentElement.dataset.messageId='p'+n;a.parentElement.dataset.messageId='a'+n;
        q.closest('section').dataset.turnId='turn-'+(2*n-1);
        a.closest('section').dataset.turnId='turn-'+(2*n);
        const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';
        wrapper.append(q.closest('section'),a.closest('section'));list.append(wrapper);
      }
    });
    await p.waitForTimeout(450);
    assert.equal(await p.evaluate(()=>fixture.modeChanges),0,'The native reader closed after a successful same-version handoff');
    await saved501.locator('p').waitFor({timeout:3000});
    // The list was hidden when this turn changed source. The first
    // frame after opening must contain the right keyboard target.
    const drawer=await root.evaluate(async el=>{
      const r=el.shadowRoot;
      r.querySelector('.pick').click();
      await new Promise(requestAnimationFrame);
      const row=r.querySelector('[data-saved-prompt=p501][aria-current=true]');
      return {visible:!!row?.offsetHeight,focused:!!row&&row===r.activeElement};
    });
    assert.deepEqual(drawer,{visible:true,focused:true});
    await p.setViewportSize({width:1360,height:840});
    await root.locator('.pick').waitFor({state:'hidden'});
    assert.equal(await root.locator('[data-saved-prompt=p501][aria-current=true]').count(),1);
    assert.equal(await root.locator('.draft textarea').inputValue(),'留在这里');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS · the same logical selection survives a second disjoint native window');
    await p.evaluate(()=>{
      const list=document.getElementById('thread-list');
      list.replaceChildren();
      for(const n of [500,501,502]){
        const q=append('user','问题 '+n),a=append('assistant','');
        a.insertAdjacentHTML('beforeend','<p>回答 '+n+'</p>');
        q.parentElement.dataset.messageId='p'+n;a.parentElement.dataset.messageId='a'+n;
        q.closest('section').dataset.turnId='turn-'+(2*n-1);
        a.closest('section').dataset.turnId='turn-'+(2*n);
        const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';
        if(n===502)wrapper.style.minHeight='1300px';
        wrapper.append(q.closest('section'),a.closest('section'));list.append(wrapper);
      }
    });
    await p.locator('[data-td-answer] [data-message-id=a501] .markdown').waitFor();
    await saved501.waitFor({state:'hidden'});
    // Explicitly return to the start on the web. This inset differs from
    // the saved pane's default, and a short reply has no scroll range.
    const nextCard=root.locator('button.turn').filter({hasText:'问题 501'});
    const priorCard=root.locator('button.turn').filter({hasText:'问题 500'});
    await priorCard.scrollIntoViewIfNeeded();
    const cardTop=()=>nextCard.evaluate(el=>el.getBoundingClientRect().top+el.closest('nav').scrollTop);
    const top=await cardTop();
    await priorCard.click();
    assert.equal(await cardTop(),top,'Focusing the previous row moved the next click target');
    await nextCard.click();
    assert.equal(await nextCard.getAttribute('aria-current'),'true');
    const liveLine=await p.locator('[data-message-id=a501] .markdown').evaluate(glyph);
    assert.ok(liveLine>=0&&liveLine<shortLine-1,'Expected a distinct native starting line');
    // The same version can transfer again into an interior native row.
    // The native tail remains connected while the interior reply is evicted.
    const firstPaint=await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>{
      const list=document.getElementById('thread-list');
      for(const id of ['p500','p501']){
        list.querySelector('[data-message-id="'+id+'"]').closest('[data-virtualized-turn]').remove();
      }
      for(const n of [503,504]){
        const q=append('user','问题 '+n),a=append('assistant','');
        a.insertAdjacentHTML('beforeend','<p>回答 '+n+'</p>');
        q.parentElement.dataset.messageId='p'+n;a.parentElement.dataset.messageId='a'+n;
        q.closest('section').dataset.turnId='turn-'+(2*n-1);
        a.closest('section').dataset.turnId='turn-'+(2*n);
        const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';
        wrapper.append(q.closest('section'),a.closest('section'));list.append(wrapper);
      }
      setTimeout(()=>{
        const r=document.getElementById('turndeck-root').shadowRoot,saved=r.querySelector('.saved-answer[data-prompt=p501]:not([hidden])');
        done({active:document.documentElement.hasAttribute('data-td-active'),body:!!saved?.querySelector('p')});
      },0);
    })));
    assert.deepEqual(firstPaint,{active:true,body:true},'The native interior eviction exposed a blank reading frame');

    const savedLine=await saved501.evaluate(glyph);
    console.log('I157 native to saved line',{liveLine,savedLine});
    assert.ok(Math.abs(savedLine-liveLine)<=1,'The first line shifted when the web evicted the selected answer');
    assert.equal(await p.evaluate(()=>fixture.modeChanges),0);
    assert.equal(await root.locator('[data-saved-prompt=p501][aria-current=true]').count(),1);
    assert.equal(await root.locator('.draft textarea').inputValue(),'留在这里');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS · same-frame interior eviction restores verified content before paint');


  }finally{await ctx.close()}
}
// A fixed-height history batch fills in place while the newest reply
// is streaming. It leaves the virtual window before that stream ends.
async function streamingHistory(dir,errors,offset=0){
  const ctx=await launch(dir);
  try{
    const p=await ctx.newPage(),root=p.locator('#turndeck-root');
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(install,{first:504,total,resuming:true,long:'reading'});
    await p.goto(url);
    await require('./enter.cjs')(root.locator('.entry'));
    await root.locator('.draft textarea').fill('留在这里');
    await p.evaluate(async offset=>{
      const list=document.getElementById('thread-list'),rows=[];
      document.querySelector('[data-message-id=a528]').setAttribute('data-is-streaming','true');
      for(const n of [503,502,501,500]){
        const q=append('user','问题 '+n),a=append('assistant','');
        a.style.height='48px';
        if(n===502){
          a.setAttribute('aria-busy','true');
          a.insertAdjacentHTML('beforeend','<p>回答 '+n+'</p>');
        }
        q.parentElement.dataset.messageId='p'+n;a.parentElement.dataset.messageId='a'+n;
        q.closest('section').dataset.turnId='turn-'+(2*n-1);
        a.closest('section').dataset.turnId='turn-'+(2*n);
        const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';
        wrapper.append(q.closest('section'),a.closest('section'));list.prepend(wrapper);rows.push({wrapper,a,n});
      }
      await new Promise(done=>setTimeout(done,140));
      for(const {a,n} of rows){
        if(n===502)a.removeAttribute('aria-busy');
        else a.insertAdjacentHTML('beforeend','<p>回答 '+n+'</p>');
      }
      const rail=document.querySelector('#turndeck-root').shadowRoot.querySelector('nav');
      rail.scrollTop=offset;
      await new Promise(done=>setTimeout(done,0));
      for(const {wrapper} of rows)wrapper.remove();
    },offset);
    await p.waitForTimeout(360);
    assert.equal(await root.locator('nav').evaluate(n=>n.scrollTop),offset,
      'Switching the same first question to its saved copy moved the rail');
    for(const n of [500,501,502,503]){
      await root.locator('[data-saved-prompt=p'+n+']').click();
      assert.equal(await root.locator('.saved-answer[data-prompt=p'+n+'] p').innerText(),'回答 '+n);
    }
    assert.equal(await root.locator('.draft textarea').inputValue(),'留在这里');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS · mounted history survives an unrelated streaming tail');
  }finally{await ctx.close()}
}

async function main(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-history-')),errors=[];
  try{
    await streamingHistory(path.join(dir,'shells-top'),errors);
    await streamingHistory(path.join(dir,'shells'),errors,108);
    await resumeLine(path.join(dir,'reading'),errors);
    await populate(dir,errors);
    await reopen(dir,errors);
    await refreshNative(dir,errors);
    // The first run persists a revised 504. Start the second from the
    // exact same old body so a stale version cannot make the race pass.
    const fresh=path.join(dir,'separate-profile');
    await populate(fresh,errors,false,undefined,252);
    await refreshNative(fresh,errors,true);
    assert.deepEqual(errors,[]);
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={launch,install,url,options,status,populate,chat,reopen,total,tail,centerShort};
