// Build first, then node tests/history-burst.cjs [--raw] [--fast-site] [--initial=60] [--visible] [--from-open].
// Disposable Chromium profile, synthetic chat only. Two matching animation
// frames establish readable layout, not physical screen presentation.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ext=path.resolve(__dirname,'../extension');
const source=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8')
  .replace('data-logged-out','').replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="td-burst">');
// Change only the amount already present. Calibration, deadlines, input
// distances and the default cold run remain identical.
const initial=Number(process.argv.find(a=>a.startsWith('--initial='))?.slice(10)??24);
assert.ok(Number.isSafeInteger(initial)&&initial>=24&&initial<120);
const config={total:120,initial,batch:12,delay:process.argv.includes('--fast-site')?30:80,period:92,clickPeriod:120,observe:1500};
if(process.argv.includes('--from-open'))config.fromOpen=true;
const raw=process.argv.includes('--raw');
const {install,calibrateTargets,matchInputs,confirmed,hit,calibrateWheel}=require('./history-pace.cjs');
// Record distances and exact hit points once on the fully mounted rail.
// A missing page is never a reason to postpone, retarget or retry a click.
function trace({row,range,y,first}){
  const steps=[];
  let at=0;
  function move(distance,up){
    for(let left=distance;left>0;left-=3*row){
      const d=Math.min(left,3*row);
      steps.push({kind:'wheel',at,dy:up?-d:d,y});
      at+=config.period;
    }
  }
  function pick(base,offset){
    steps.push({kind:'click',at,y:first+offset*row,target:base+offset});
    at+=config.clickPeriod;
  }
  move(range,true);pick(1,0);
  move(18*row,false);
  for(const offset of [4,1,6])pick(19,offset);
  return steps;
}
const ms=x=>x==null?null:Math.round(x*10)/10;
function report(prepared,factor,steps,state){
  const {events,frames,pages,overlap,draftKept,sent,errors}=state;
  const sources=events.map(e=>e.source);
  const start=sources.length?Math.min(...sources):frames[0].at;
  const {byStep,diagnostics}=matchInputs(steps,events);
  const wheels=events.filter(e=>e.kind==='wheel');
  const stop=steps.findLast(s=>s.dy<0);
  const end=steps.at(-1),due=start+end.at;
  // Compare *scheduled* demand even when the browser coalesces inputs.
  // A row becomes available only on the second consecutive verified frame.
  let peakMissing=0,late=0;
  const demand=steps.map(s=>{
    const frame=frames.findLastIndex(f=>f.at<=start+s.at);
    const ready=Math.max(frames[frame]?.ready??config.total+1,frames[frame-1]?.ready??config.total+1);
    const missing=s.target==null?null:Math.max(0,ready-s.target);
    peakMissing=Math.max(peakMissing,missing);
    if(missing)late++;
    return {...s,ready,missing};
  });
  const expected=steps.filter(s=>s.kind==='click');
  let lastShown,slow=0;
  const picks=expected.map((s,i)=>{
    const input=byStep.get(s);
    const actual=input?.id||0;
    const next=expected[i+1];
    const valid=hit(input,s.target);
    const until=next?Math.min(start+next.at,byStep.get(next)?.source??Infinity):Infinity;
    // A missing page can put a different button under the pointer. Track
    // its body separately, without crediting it toward the planned hit.
    const actualHit=actual>0&&hit(input,actual);
    const samples=actualHit?frames.filter(f=>f.at>=input.at&&f.at<until):[];
    const correctFrames=samples.filter(f=>f.readable===actual).length;
    const blankFrames=samples.filter(f=>!f.readable).length;
    const shown=valid?confirmed(frames,f=>f.readable===s.target,input.at,until):null;
    const visible=valid&&frames.find(f=>f.at>=input.at&&f.at<until&&f.readable===s.target);
    if(shown&&shown.at-input.source>50)slow++;
    if(!next)lastShown=shown;
    return {target:s.target,actual,superseded:!!(next&&valid&&visible&&!shown),scheduled:ms(s.at),received:ms(input&&input.source-start),
      actualHit,actualFrames:samples.length,correctFrames,blankFrames,wrongFrames:samples.length-correctFrames-blankFrames,
      readableMs:ms(shown&&shown.at-input.source),fromStartMs:ms(shown&&shown.at-start)};
  });
  const last=picks.at(-1);
  const reached=confirmed(frames,f=>f.ready<=stop.target);
  const stable=frames.findLast(f=>f.readable!==end.target||f.ready>end.target);
  const restored=lastShown&&frames.find((f,j)=>j&&frames[j-1].at>=due&&
    (!stable||frames[j-1].at>stable.at)&&f.at>=lastShown.at);
  const upward=wheels.filter(e=>e.dy<0).map(e=>e.source);
  const row={prepared,factor,plannedMs:ms(end.at),inputsMs:sources.length?ms(Math.max(...sources)-start):null,
    upwardMs:ms(stop.at),actualUpwardMs:upward.length?ms(Math.max(...upward)-start):null,events:events.length,...diagnostics,slow,
    batches:pages.length,overlap,peakMissing,late,firstAtEnd:frames.at(-1)?.ready,
    beforeInput:pages.filter(page=>page.mount<start).length,firstRequestMs:pages.length?ms(pages[0].request-start):null,
    stopToSupplyMs:reached?ms(Math.max(0,reached.at-start-stop.at)):null,
    lastClickToReadableMs:last.readableMs,recoveryMs:restored?ms(restored.at-due):null,
    totalMs:restored?ms(restored.at-start):null,observedMs:ms(frames.at(-1).at-start),
    picks,draftKept,sent:sent.length,errors};
  row.ok=!!(diagnostics.inputsOK&&demand.every(d=>d.missing===0)&&!slow&&!overlap&&restored&&draftKept&&
    !sent.length&&!errors.length&&picks.every(p=>p.readableMs!==null&&p.readableMs<=50));
  return raw?{...row,demand,inputs:events,frames,pages}:row;
}
async function run(ctx,prepared,factor,profile){
  const page=await ctx.newPage(),errors=[];
  try{
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6500);
    await page.addInitScript(install,{...config,initial:prepared?config.total:config.initial});
    await page.goto('https://chatgpt.com/c/burst-'+(prepared?'full':'web')+'-'+factor);
    const root=page.locator('#turndeck-root'),draft=root.locator('.draft textarea');
    await require('./enter.cjs')(root.locator('.entry'));
    await root.locator('.turn').last().click();await draft.fill('保留草稿');
    const view=await root.locator('nav').evaluate(n=>{
      const cards=n.querySelectorAll('.turn'),box=n.getBoundingClientRect();
      n.scrollTop=0;const first=cards[0].getBoundingClientRect();
      n.scrollTop=n.scrollHeight;
      const r=cards[cards.length-1].getBoundingClientRect(),b=cards[cards.length-2].getBoundingClientRect();
      return {x:r.right-26,y:box.top+box.height*.4,first:first.top+first.height/2,
        row:r.top-b.top,range:n.scrollTop};
    });
    assert.ok(view.row>0&&view.range>0);
    if(!profile.steps){profile.steps=trace(view);profile.x=view.x}
    const steps=profile.steps.map(s=>({...s,at:s.at/factor}));
    await page.mouse.move(profile.x,view.y);await page.waitForTimeout(180);
    const client=await ctx.newCDPSession(page);
    await page.evaluate(track=>pace.start(track),prepared&&factor===1);
    const start=performance.now()+70;
    await Promise.all(steps.map(async s=>{
      await new Promise(done=>setTimeout(done,Math.max(0,start+s.at-performance.now())));
      const point={x:profile.x,y:s.y};
      if(s.kind==='wheel')return client.send('Input.dispatchMouseEvent',{...point,type:'mouseWheel',deltaX:0,deltaY:s.dy/(profile.calibration?.ratio??1)});
      const click={...point,button:'left',clickCount:1};
      await Promise.all(['mousePressed','mouseReleased'].map(type=>client.send('Input.dispatchMouseEvent',{...click,type})));
    }));
    await page.waitForTimeout(config.observe);
    const state=await page.evaluate(()=>{pace.armed=false;return {...pace,start:undefined,sent:fixture.sent}});
    state.errors=errors;state.draftKept=(await draft.inputValue())==='保留草稿';
    if(prepared&&factor===1)profile.targetsMeasured=calibrateTargets(steps,state,config.total);
    const row=report(prepared,factor,steps,state);
    if(prepared&&factor===1){
      const events=state.events;
      profile.calibrated=profile.targetsMeasured&&row.ok&&steps.every((s,i)=>events[i].kind===s.kind&&
        Math.abs(events[i].source-events[0].source-s.at)<config.period/2);
      profile.steps.forEach((s,i)=>{
        s.target=steps[i].target;
        if(profile.calibrated)s.at=events[i].source-events[0].source;
      });
    }
    return row;
  }finally{await page.close()}
}
async function main(){
  const {chromium}=require('playwright');
  const visible=process.argv.includes('--visible');
  const ctx=await require('./test-window.cjs').launch(chromium,'',{channel:'chromium',headless:!visible,
    executablePath:require('../scripts/browser-path.cjs')(),locale:'zh-CN',viewport:{width:1360,height:840},
    ignoreDefaultArgs:['--disable-extensions'],args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext]});
  try{
    await ctx.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url().startsWith('https://chatgpt.com/c/burst-')
      ?r.fulfill({contentType:'text/html;charset=utf-8',body:source}):r.abort());
    const profile={},results=[];
    if(visible)profile.calibration=await calibrateWheel(ctx);
    replay:for(const factor of [1,2,5])for(const prepared of [true,false]){
      const row=await run(ctx,prepared,factor,profile);
      results.push(row);
      const {frames,inputs,demand,pages,...brief}=row;console.error(brief);
      if(!profile.targetsMeasured)break replay;
    }
    console.log(JSON.stringify({config,profile,results}));
    if(!profile.calibrated||results.some(r=>!r.ok))process.exitCode=1;
  }finally{await ctx.close()}
}
module.exports={trace,report};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
