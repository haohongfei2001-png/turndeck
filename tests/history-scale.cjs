// Build first. node tests/history-scale.cjs [100|500|1000|5000|10000] [--raw] [--stress] [--slow]
// Short, isolated latency samples, not a playback or physical-display test.
// Only seed the disposable extension profile. Reopen in another browser process
// with the same local fixture, identity and 24 site pairs as history-archive.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {launch,install,url,options,status}=require('./history-archive.cjs');
const scales=[100,500,1000,5000,10000],tail=24,seed=20261229,rounds=process.argv.includes('--stress')?1000:32;
const slow=process.argv.includes('--slow');
async function populate(dir,total){
  const ctx=await launch(dir);
  try{
    const settings=await options(ctx),sw=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
    assert.equal((await status(settings)).mode,'session');
    await sw.evaluate(async({total,tail,path})=>{
      const digest=async data=>{
        const bytes=new TextEncoder().encode(JSON.stringify(data));
        const sum=await crypto.subtle.digest('SHA-256',bytes);
        return Array.from(new Uint8Array(sum),x=>x.toString(16).padStart(2,'0')).join('');
      };
      const scope=await digest([JSON.stringify(['td-archive','']),path]);
      const before=await historyStore.status();
      const policy=await historyStore.configure({mode:'forever',confirmed:true,historyEpoch:before.historyEpoch});
      if(!policy.ok||policy.count)throw Error('Expected an empty test profile');
      const context={scope,branch:'conversation'};
      const {historyEpoch}=await historyStore.content({...context,action:'index'});
      async function row(n){
        const prompt='p'+n,reply='a'+n,question=n<3?'相同的问题':'问题 '+n;
        // The overlapping web tail must hash identically. Every saved target
        // has the same extra code, MathML and table structure at every scale.
        const blocks=[['p',['回答 '+n]]];
        if(n<=total-tail)blocks.push(['pre',[['code',['x = 1\ny = x + 1']]]],
          ['math',[['mfrac',[['mi',['x']],['mn',['2']]]]]],
          ['table',[['tbody',[['tr',[['td',['结果']]]]]]]]);
        const body=JSON.stringify({parts:[['div',blocks]]});
        return {prompt,reply,question,body,version:await digest([prompt,reply,question,body]),
          prev:n>1?'p'+(n-1):null,next:n<total?'p'+(n+1):null,at:Date.now()};
      }
      for(let start=1;start<=total;start+=128){
        const items=await Promise.all(Array.from({length:Math.min(128,total-start+1)},(_,i)=>row(start+i)));
        const result=await historyStore.content({...context,action:'put',historyEpoch,items});
        if(result.stored!==items.length)throw Error('Incomplete fixture batch at '+start);
      }
    },{total,tail,path:new URL(url).pathname});
    const data=await status(settings);
    assert.equal(data.count,total);
    return data.used;
  }finally{await ctx.close()}
}
function targets(count){
  // Identical normalized strata and shuffle at every scale. Keep adjacent
  // targets one step away and distant targets at least 40% of the rail away.
  let state=seed;
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/2**32);
  const order=Array.from({length:rounds},(_,i)=>1+Math.floor(count*(i+random())/rounds));
  for(let i=order.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [order[i],order[j]]=[order[j],order[i]];
  }
  return order.flatMap(n=>{
    const step=random()<.5?-1:1;
    const adjacent=n===1?2:n===count?n-1:n+step;
    const end=Math.floor(random()*count*.1);
    const far=adjacent<=count/2?count-end:1+end;
    return [['random',n],['adjacent',adjacent],['far',far],['return',n]];
  });
}
// Locate a virtual row, and wait only for its clickable surface, never its
// answer. Use a real mouse click without Playwright's extra hover/stability wait.
async function locate({n,count}){
  const root=document.querySelector('#turndeck-root').shadowRoot;
  const nav=root.querySelector('nav'),rail=nav.querySelector('[data-saved-start]');
  const start=performance.now(),box=nav.getBoundingClientRect();
  const bounds=rail.getBoundingClientRect(),pitch=bounds.height/count,y=bounds.top+(n-.5)*pitch;
  if(y<box.top+pitch/2||y>box.bottom-pitch/2)nav.scrollTop+=y-box.top-box.height/2;
  let checks=0;
  do{
    checks++;
    const b=rail.querySelector('[data-saved-prompt="p'+n+'"]');
    if(b&&!b.disabled){
      if(b.textContent!==(n<3?'相同的问题':'问题 '+n))throw Error('Wrong question '+n);
      const rect=b.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
      if(y>box.top&&y<box.bottom&&b.contains(root.elementFromPoint(x,y)))
        return {index:probe.clicks.length,start,found:performance.now(),x,y};
    }
    await new Promise(requestAnimationFrame);
  }while(performance.now()-start<2500);
  const target=rail.querySelector('[data-saved-prompt="p'+n+'"]');
  return {error:'unavailable',checks,elapsed:performance.now()-start,visibility:document.visibilityState,
    scrollTop:nav.scrollTop,mounted:!!target,offset:target?target.getBoundingClientRect().top-box.top:null};
}
function observe(){
  // Capture in install() marks the trusted click. Bubble observes whether
  // its target handler rendered immediately, including any prefetch hit.
  // Async may join an in-flight get. Neither class proves physical disk I/O.
  window.addEventListener('click',e=>{
    const b=e.composedPath().find(el=>el.classList?.contains('saved-question'));
    if(!b||!e.isTrusted)return;
    const c=probe.clicks.at(-1),pane=b.getRootNode().querySelector('.saved-answer');
    c.sync=pane.dataset.prompt===c.prompt&&!pane.hidden&&!pane.hasAttribute('aria-busy');
  });
}
async function verify(index){
  const c=probe.clicks[index];
  if(!c)return {error:'missed'};
  let checks=0;
  while(!c.ready&&performance.now()-c.at<2500){checks++;await new Promise(requestAnimationFrame)}
  if(!c.ready)return {error:'timeout',checks,elapsed:performance.now()-c.at,visibility:document.visibilityState,
    prompt:c.prompt,sync:c.sync,shown:document.querySelector('#turndeck-root').shadowRoot.querySelector('.saved-answer')?.dataset.prompt};
  // Verify the first readable frame remained correct across another frame.
  await new Promise(requestAnimationFrame);
  const root=document.querySelector('#turndeck-root').shadowRoot,pane=root.querySelector('.saved-answer');
  const para=pane.querySelector('p'),rect=para?.getBoundingClientRect();
  if(pane.dataset.prompt!==c.prompt||!rect?.height||para.textContent!=='回答 '+c.prompt.slice(1)||
     !pane.contains(root.elementFromPoint(rect.left+10,rect.top+rect.height/2))||
     pane.querySelector('td')?.textContent!=='结果'||!pane.querySelector('math mfrac')||!pane.querySelector('pre code'))
    return {error:'unstable'};
  return c;
}
function stats(values){
  values.sort((a,b)=>a-b);
  const q=p=>values.length?+values[Math.ceil(values.length*p)-1].toFixed(3):null;
  return {n:values.length,p50:q(.5),p95:q(.95),max:q(1),
    p99:values.length>=1000?q(.99):'insufficient',p999:values.length>=10000?q(.999):'insufficient'};
}
function report(rows){
  const valid=rows.filter(s=>!s.error),click=group=>stats(group.map(s=>s.click));
  const failures={};
  for(const s of rows)if(s.error)failures[s.error]=(failures[s.error]||0)+1;
  return {expected:rows.length,missing:rows.length-valid.length,failures,
    locate:stats(valid.map(s=>s.locate)),click:click(valid),total:stats(valid.map(s=>s.total)),
    sync:click(valid.filter(s=>s.sync)),async:click(valid.filter(s=>!s.sync))};
}
async function run(total){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-scale-')),count=total-tail;
  const plan=targets(count),rows=[],errors=[];
  let ctx;
  try{
    const bytes=await populate(dir,total);
    ctx=await launch(dir);
    const p=await ctx.newPage();
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(install,{first:count+1,total});
    await p.goto(url);
    const root=p.locator('#turndeck-root'),draft=root.locator('.draft textarea');
    await require('./enter.cjs')(root.locator('.entry'));
    await p.waitForFunction(()=>probe.native&&probe.saved);
    const start=await p.evaluate(()=>({native:probe.native,list:probe.saved}));
    await draft.fill('保留原稿');
    if(slow){
      const worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
      await worker.evaluate(()=>{
        const original=historyStore.content;
        historyStore.content=async m=>{
          if(m.action==='get')await new Promise(done=>setTimeout(done,36));
          return original(m);
        };
      });
    }
    await p.evaluate(observe);
    for(const [kind,n] of plan){
      const pos=await p.evaluate(locate,{n,count});
      const sample={kind,n};
      if(pos.error)Object.assign(sample,pos);
      else{
        await p.mouse.click(pos.x,pos.y);
        const c=await p.evaluate(verify,pos.index);
        if(c.error)Object.assign(sample,c);
        else if(c.prompt!=='p'+n)sample.error='wrong';
        else if(typeof c.sync!=='boolean'||!Number.isFinite(c.ready-c.at))sample.error='missing';
        else Object.assign(sample,{sync:c.sync,locate:pos.found-pos.start,click:c.ready-c.at,total:c.ready-pos.start});
      }
      rows.push(sample);
      if(sample.error||process.argv.includes('--raw'))console.log('sample',total,JSON.stringify(sample));
      if(sample.error==='wrong'||sample.error==='unstable')break;
    }
    const result={total,bytes,seed,start,slow,rounds,groups:{}};
    for(const kind of ['random','adjacent','far','return']){
      const group=rows.filter(s=>s.kind===kind);
      while(group.length<rounds)group.push({error:'unfinished'});
      result.groups[kind]=report(group);
    }
    console.log('history-scale ms',JSON.stringify(result));
    assert.equal(await draft.inputValue(),'保留原稿');
    assert.equal(await p.locator('#thread-list section').count(),2*tail);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    assert.deepEqual(errors,[]);
    assert.equal(rows.filter(s=>!s.error).length,plan.length,'Missing or incorrect answer samples');
    return result.groups.random;
  }finally{
    try{await ctx?.close()}finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
  }
}
async function main(){
  const args=process.argv.slice(2).filter(a=>!['--raw','--stress','--slow'].includes(a));
  assert.ok(args.length<=1&&(!args.length||scales.includes(+args[0])),'Expected one standard size, or omit it for all five');
  const results={};
  for(const n of args.length?[+args[0]]:scales)results[n]=await run(n);
  if(results[100]&&results[10000])for(const kind of ['sync','async']){
    const small=results[100][kind],large=results[10000][kind];
    console.log('Random '+kind+' P95 (ms)',{small,large,
      growthPercent:small.p95>0&&large.n?+((large.p95/small.p95-1)*100).toFixed(2):null});
  }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
