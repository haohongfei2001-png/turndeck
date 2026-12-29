// Build first. The default is a 1,000-pair smoke test. --million compares
// 1,000 with 1,000,000 in separate disposable profiles. No real conversations.
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {launch,install,url,options,status}=require('./history-archive.cjs');
const rounds=100,tail=24,seed=731016;
const workerOf=ctx=>ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
function stats(values){
  assert.ok(values.length&&values.every(t=>Number.isFinite(t)&&t>=0),'Missing timing');
  const sorted=[...values].sort((a,b)=>a-b),n=sorted.length;
  const q=p=>+sorted[Math.ceil(n*p)-1].toFixed(3);
  return {n,p50:q(.5),p95:q(.95),p99:q(.99),p999:q(.999),max:q(1),
    p99Enough:n>=1000,p999Enough:n>=10000,...(process.argv.includes('--raw')?{values}:{})};
}
// Run inside the installed worker against its own history.js and IndexedDB.
// The active conversation is populated by the actual reader. Other chats
// share a deterministic distribution of short answers, never a shared key.
async function exercise({mode,first,last,chats,rounds,seed}){
  const requireOK=value=>{
    if(!value)throw Error('Unexpected history result during '+mode);
  };
  const send=async m=>{
    const answer=await historyStore.content({branch:'conversation',...m});
    requireOK(answer?.ok);return answer;
  };
  const scopeOf=n=>'c'+n.toString(16).padStart(63,'0');
  const open=scope=>send({action:'index',scope});
  const rows=await Promise.all(Array.from({length:rounds},async(_,i)=>{
    const prompt='p'+i,reply='r'+i,question='Question '+i,body=JSON.stringify({parts:[['p',['Answer '+i]]]});
    const data=new TextEncoder().encode(JSON.stringify([prompt,reply,question,body]));
    const sum=await crypto.subtle.digest('SHA-256',data);
    const version=Array.from(new Uint8Array(sum),b=>b.toString(16).padStart(2,'0')).join('');
    return {prompt,reply,question,body,version,at:1,prev:i?'p'+(i-1):null,next:i<rounds-1?'p'+(i+1):null};
  }));
  const put=(scope,historyEpoch,items)=>send({action:'put',scope,historyEpoch,items});
  if(mode==='seed'){
    for(let n=first;n<=last;n++){
      const scope=scopeOf(n),{items,historyEpoch}=await open(scope);
      requireOK(!items.length&&(await put(scope,historyEpoch,rows)).stored===rounds);
    }
    return (await historyStore.status()).count;
  }
  const expect=chats*rounds;
  const clock=()=>performance.timeOrigin+performance.now();
  if(mode==='pressure'){
    const scope=scopeOf(1),{historyEpoch}=await open(scope);
    let sequence=0;
    const save=async()=>{
      const item=rows[++sequence%rounds];
      requireOK((await put(scope,historyEpoch,[{...item,at:Date.now()}])).stored===1);
    };
    await save();
    self.capacityBusy=true;
    const start=clock();
    self.capacityResult=(async()=>{
      while(self.capacityBusy&&clock()-start<30000)await save();
      return {start,end:clock(),writes:sequence};
    })();
    return;
  }
  const samples={};
  async function measure(name,fn){
    const start=performance.now(),result=await fn();
    (samples[name]??=[]).push(performance.now()-start);
    return result;
  }
  // First access in this browser process, before any settings probe.
  const policy=await measure('coldPolicy',()=>historyStore.status());
  requireOK(policy.mode==='forever'&&policy.count===expect);
  const random=limit=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return Math.floor(seed*limit/2**32)};
  for(let i=0;i<40;i++){
    const scope=scopeOf(1+random(chats-1));
    const {historyEpoch,items}=await measure('openIndex',()=>open(scope));
    requireOK(items.length===rounds&&items.every(item=>!('body' in item)));
    const row=rows[random(rounds)];
    const get=()=>send({action:'get',scope,historyEpoch,prompt:row.prompt,version:row.version});
    const {item}=await measure('randomBody',get);
    requireOK(item.question===row.question&&item.reply===row.reply&&item.body===row.body);
    const write=await measure('incremental',()=>put(scope,historyEpoch,[{...row,at:Date.now()}]));
    requireOK(write.stored===1&&(await get()).item.body===row.body);
    if(i>=20)continue;
    await measure('clearChat',()=>send({scope,action:'clear-scope',historyEpoch,confirmed:true}));
    requireOK(!await historyStore.has(scope)&&(await historyStore.status()).count===expect-rounds);
    requireOK(!(await historyStore.content({action:'put',scope,branch:'conversation',historyEpoch,items:[row]})).ok);
    // A deliberate fresh import of the known fixture after deletion.
    // Actual cross-process recovery is checked separately in the reader.
    await measure('refillChat',async()=>{
      const fresh=await open(scope);
      requireOK(!fresh.items.length&&fresh.historyEpoch!==historyEpoch);
      requireOK((await put(scope,fresh.historyEpoch,rows)).stored===rounds);
    });
    const other=await open(scopeOf(scope===scopeOf(1)?2:1));
    requireOK(other.items.length===rounds);
  }
  const result=await historyStore.status();
  requireOK(result.count===expect&&result.used===policy.used);
  return {samples,logicalBytes:result.used};
}
async function chat(ctx,first,errors){
  const p=await ctx.newPage();
  p.on('pageerror',err=>errors.push(err.message));
  await p.addInitScript(install,{first,total:rounds});
  await p.goto(url);
  await require('./enter.cjs')(p.locator('#turndeck-root .entry'));
  await p.waitForFunction(()=>probe.native>0);
  return p;
}
async function fill(dir,chats,errors){
  const ctx=await launch(dir);
  try{
    const settings=await options(ctx),initial=await status(settings);
    assert.equal(initial.count,0);assert.equal(initial.mode,'session');
    await settings.uncheck('#reading');
    await settings.click('#historySettings');
    await settings.check('input[name=retentionMode][value=forever]');
    await settings.click('#confirm');await settings.waitForSelector('#historySettings:enabled');
    assert.equal((await status(settings)).mode,'forever');
    const page=await chat(ctx,1,errors);
    const deadline=Date.now()+15000;
    let policy=await status(settings);
    while(policy.count<rounds&&Date.now()<deadline){
      await settings.waitForTimeout(80);
      policy=await status(settings);
    }
    assert.equal(policy.count,rounds,'Active chat population');
    console.log('Active chat before close',policy.count,policy.used);
    assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);await page.close();
    assert.equal((await status(settings)).count,rounds,'Active chat after close');
    for(let first=1;first<chats;first+=100){
      const last=Math.min(first+99,chats-1);
      const count=await workerOf(ctx).evaluate(exercise,{mode:'seed',first,last,rounds});
      assert.equal(count,(last+1)*rounds);
      if(last%1000===0||last===chats-1)console.log('Seeded',count,'pairs');
    }
  }finally{await ctx.close()}
}
async function probeReader(ctx,errors,samples){
  const page=await chat(ctx,rounds-tail+1,errors),root=page.locator('#turndeck-root');
  await page.waitForFunction(()=>probe.saved>0);
  const draft=root.locator('.draft textarea').first(),nav=root.locator('nav');
  await draft.focus();
  const cdp=await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('HeapProfiler.collectGarbage');
  const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  const idle=await metrics();await page.waitForTimeout(1200);const after=await metrics();
  const footprint={heapBytes:after.JSHeapUsedSize,nodes:after.Nodes,listeners:after.JSEventListeners,
    idleMs:(after.Timestamp-idle.Timestamp)*1000,idleTaskMs:(after.TaskDuration-idle.TaskDuration)*1000};
  const worker=workerOf(ctx);
  await page.evaluate(()=>{
    probe.keys=[];
    document.addEventListener('keydown',e=>{
      if(!e.isTrusted||e.key!=='x')return;
      const input=e.composedPath()[0],start=performance.now(),expected=input.value+'x';
      const item={at:performance.timeOrigin+start};probe.keys.push(item);
      requestAnimationFrame(()=>{
        if(input.value===expected&&input.isConnected&&input.offsetHeight>0)item.ms=performance.now()-start;
      });
    },true);
  });
  await worker.evaluate(exercise,{mode:'pressure',rounds});
  for(let i=0;i<20;i++){
    await page.keyboard.press('x');
    await page.waitForFunction(i=>probe.keys[i]?.ms!==undefined,i);
  }
  const pressure=await worker.evaluate(()=>{self.capacityBusy=false;return self.capacityResult});
  const keys=await page.evaluate(()=>probe.keys);
  assert.ok(keys.length===20&&pressure.writes>1&&keys.every(k=>k.at>=pressure.start&&k.at+k.ms<=pressure.end));
  samples.keyToFrameDuringWrites=keys.map(k=>k.ms);
  assert.equal(await draft.inputValue(),'x'.repeat(20));
  const positions=[1,39,12,66,21,56,3,49,27,72,33,7,54,23,15,59,28,74,42,1];
  for(const n of positions){
    const before=await nav.evaluate((nav,{n,count})=>{
      const box=nav.querySelector('[data-saved-start]'),start=performance.now();
      nav.scrollTop+=box.getBoundingClientRect().top-nav.getBoundingClientRect().top+
        box.offsetHeight*(n-.5)/count-nav.clientHeight/2;
      return {start,i:probe.clicks.length};
    },{n,count:rounds-tail});
    await root.locator('.saved-question[data-saved-prompt="p'+n+'"]').click();
    await page.waitForFunction(i=>!!probe.clicks[i]?.ready,before.i);
    const click=await page.evaluate(i=>probe.clicks[i],before.i);
    assert.equal(click.prompt,'p'+n);
    (samples.clickToReadableFrame??=[]).push(click.ready-click.at);
    (samples.jumpToReadableFrame??=[]).push(click.ready-before.start);
  }
  assert.equal(await draft.inputValue(),'x'.repeat(20));
  assert.equal(await page.locator('#thread-list section').count(),2*tail);
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  return {footprint,writes:pressure.writes,reopen:await page.evaluate(()=>({nativeMs:probe.native,savedRailMs:probe.saved}))};
}
async function run(chats){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-capacity-')),errors=[];
  try{
    await fill(dir,chats,errors);
    const ctx=await launch(dir);
    try{
      const worker=workerOf(ctx)||await ctx.waitForEvent('serviceworker',w=>w.url().endsWith('/session.js'));
      const {samples,logicalBytes}=await worker.evaluate(exercise,{mode:'measure',chats,rounds,seed});
      const reader=await probeReader(ctx,errors,samples);
      assert.deepEqual(errors,[]);
      assert.equal(await worker.evaluate(async()=>(await historyStore.status()).count),chats*rounds);
      console.log(JSON.stringify({pairs:chats*rounds,chats,rounds,seed,logicalBytes,...reader,
        unit:'ms',timings:Object.fromEntries(Object.entries(samples).map(([name,list])=>[name,stats(list)])),
        failures:0,timeouts:0,missing:0,unfinished:0,superseded:0,completed:1,attempts:1},null,2));
    }finally{await ctx.close()}
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
(async()=>{
  for(const chats of process.argv.includes('--million')?[10,10000]:[10]){
    try{await run(chats)}
    catch(e){console.error({pairs:chats*rounds,completed:0,attempts:1,error:e.message});throw e}
  }
})().catch(e=>{console.error(e);process.exitCode=1});
