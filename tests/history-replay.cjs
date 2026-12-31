// Build first, then node tests/history-replay.cjs [--raw] [--visible]. Real MV3 storage,
// three disposable profiles. Only the synthetic 24-pair tail exists on return.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {matchInputs,confirmed,hit}=require('./history-pace.cjs');
const {trace}=require('./history-burst.cjs');

function plan({range,row,y,first},factor){
  const steps=[];
  for(let left=range;left>0;left-=840)
    steps.push({kind:'wheel',at:steps.length*92,dy:-Math.min(840,left),y});
  const offset=steps.length*92;
  // Use the same reverse and rapid reselections as the web supply test.
  for(const step of trace({range:0,row,y,first}))steps.push({...step,at:step.at+offset});
  return steps.map(s=>({...s,at:s.at/factor}));
}

function observe(nav){
  const root=nav.getRootNode(),pane=root.querySelector('.saved-answer'),events=[],frames=[];
  const number=b=>Number(b?.dataset.savedPrompt?.slice(1))||0;
  let down,up,pressed,released,press;
  for(const kind of ['pointerdown','pointerup','pointercancel','wheel','click'])window.addEventListener(kind,e=>{
    if(!e.isTrusted)return;
    const b=e.composedPath().find(el=>el.matches?.('button.saved-question:enabled')&&nav.contains(el));
    if(kind==='pointerdown'){
      press={pressSource:e.timeStamp,pressIndex:events.length};
      down=b;pressed=number(b);up=undefined;released=0;return;
    }
    if(kind==='pointerup'){if(press)press.releaseIndex=events.length;up=b;released=number(b);return}
    if(kind==='pointercancel'){press=down=up=undefined;return}
    const event={kind,source:e.timeStamp,at:performance.now(),y:e.clientY,dy:e.deltaY,id:number(b),top:nav.scrollTop};
    if(kind==='click'){
      Object.assign(event,press,{pressed,released,sameButton:!!b&&b===down&&b===up});
      press=down=up=undefined;pressed=released=0;
    }
    events.push(event);
  },{capture:true,passive:true});
  window.addEventListener('click',e=>{
    const input=events.at(-1);
    if(!e.isTrusted||input?.kind!=='click'||input.source!==e.timeStamp)return;
    input.handled=performance.now();
    input.atReturn=!pane.hidden&&!pane.hasAttribute('aria-busy')?Number(pane.dataset.prompt?.slice(1))||0:0;
  });
  function sample(){
    const p=!pane.hidden&&pane.querySelector('p'),prompt=Number(pane.dataset.prompt?.slice(1))||0;
    const selected=nav.querySelectorAll('.saved-question[aria-pressed=true]');
    const box=p&&p.getBoundingClientRect(),view=box&&pane.getBoundingClientRect();
    const readable=prompt&&selected.length===1&&number(selected[0])===prompt&&!pane.hasAttribute('aria-busy')&&
      p&&p.textContent==='回答 '+prompt&&p.checkVisibility({visibilityProperty:true,opacityProperty:true})&&
      box.width&&box.height&&box.top>=Math.max(0,view.top)&&box.bottom<=Math.min(innerHeight,view.bottom)&&
      box.left>=Math.max(0,view.left)&&box.right<=Math.min(innerWidth,view.right)&&
      (prompt!==1||(pane.querySelector('mfrac msub mn')?.textContent==='1'&&
        pane.querySelector('table tr:last-child td')?.textContent==='右下'&&
        pane.querySelector('pre code')?.textContent==='line 1\n  line 2'))?prompt:0;
    frames.push({at:performance.now(),prompt,selected:number(selected[0]),readable,top:nav.scrollTop});
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
  probe.replay={events,frames};
}

function report(steps,{events,frames}){
  const {byStep,diagnostics}=matchInputs(steps,events);
  // A wheel can arrive after a newer click. Keep capture order for hit
  // checks, but measure the input span on the source clock.
  const sources=events.map(e=>e.source),start=Math.min(...sources);
  const clicks=steps.filter(s=>s.kind==='click');
  const ms=t=>Number.isFinite(t)?+t.toFixed(1):null;
  let last;
  const picks=clicks.map((s,i)=>{
    const input=byStep.get(s),valid=hit(input,s.target),next=clicks[i+1];
    const replacement=byStep.get(next),limit=replacement?.source??Infinity;
    const until=next?Math.min(start+next.at,limit):Infinity;
    const readable=f=>f.readable===s.target;
    const visible=valid&&frames.find(f=>f.at>=input.at&&f.at<limit&&readable(f));
    const shown=valid&&confirmed(frames,readable,input.at,until);
    // A slipped input may leave room for a late second frame. It still
    // fails the planned deadline, but wasn't preempted by the next click.
    const superseded=!!(visible&&replacement&&hit(replacement,next.target)&&!confirmed(frames,readable,input.at,limit));
    if(!next)last=shown;
    // Explain a failure without giving credit for a single frame,
    // a synchronous DOM change or a late replacement.
    const samples=input?frames.filter(f=>f.at>=input.at&&f.at<until):[];
    // Capture order survives clock ties. Old traces recorded only the click.
    let lateWheels=0,duringPress=0;
    if(input)events.forEach((e,j)=>{
      if(e.kind!=='wheel'||e.source>=(input.pressSource??input.source))return;
      if(input.pressIndex==null?e.at<=input.at:j<input.pressIndex)return;
      lateWheels++;
      if(j<input.releaseIndex)duringPress++;
    });
    // Separate the clock budget from late input and actual presentation.
    // Never count samples before dispatch toward the two correct frames.
    const count=(from,to)=>frames.filter(f=>f.at>=from&&f.at<to).length;
    const plannedFrames=next?count(start+s.at,start+next.at):null;
    const sourceFrames=input&&replacement?count(input.source,limit):null;
    return {lateWheels,duringPress,plannedFrames,sourceFrames,opportunities:samples.length,correctFrames:samples.filter(readable).length,
      handlerMs:ms(input?.handled-input?.at),dispatchMs:ms(input?.at-input?.source),atReturn:input?.atReturn,
      target:s.target,actual:input?.id??0,top:input?.top,miss:!valid,superseded,
      plannedMs:ms(s.at),receivedMs:ms(input?.source-start),slow:!!shown&&shown.at-input.source>50,
      firstFrameMs:visible?ms(visible.at-input.source):null,readableMs:shown?ms(shown.at-input.source):null};
  });
  const stable=!!last&&frames.every(f=>f.at<last.at||f.readable===clicks.at(-1).target);
  const ok=diagnostics.inputsOK&&picks[0].top===0&&stable&&picks.every(p=>!p.miss&&!p.slow&&p.readableMs!==null);
  const drift=steps.map(s=>Math.abs(byStep.get(s)?.source-start-s.at));
  return {...diagnostics,plannedMs:ms(steps.at(-1).at),inputsMs:ms(Math.max(...sources)-start),
    maxDriftMs:ms(Math.max(...drift)),totalMs:ms(last?.at-start),picks,stable,ok};
}

// The browser can report DOM wheel deltas at a different scale from the
// automation command. Calibrate on a plain native scroller, before the chat
// loads, never from the tested rail or its outcome.
function wheelScale(samples){
  const inputs=[84,420,-91.5,-420];
  assert.equal(samples.length,inputs.length,'Incomplete wheel calibration');
  const ratio=samples[0].actual/inputs[0];
  assert.ok(Number.isFinite(ratio)&&ratio>0,'Invalid wheel scale');
  for(const [i,s] of samples.entries()){
    assert.equal(s.input,inputs[i]);
    assert.equal(s.count,1,'Calibration must deliver exactly one event');
    assert.equal(s.mode,0,'Expected pixel wheel events');
    assert.ok(Math.abs(s.actual-s.input*ratio)<0.1,'Inconsistent wheel scale');
    assert.ok(Math.abs(s.moved-s.input)<0.5,'Native control did not scroll the command distance');
  }
  return ratio;
}
async function calibrateWheel(ctx){
  const p=await ctx.newPage();
  const client=await ctx.newCDPSession(p);
  try{
    await p.setContent('<div id="rail" style="width:340px;height:700px;overflow:auto"><div style="height:50000px"></div></div>');
    const info=await p.evaluate(async()=>{
      if(document.querySelector('#turndeck-root'))throw Error('Calibration must be outside the extension page');
      const rail=document.getElementById('rail');rail.scrollTop=20000;
      window.deltas=[];rail.addEventListener('wheel',e=>{
        if(e.isTrusted)deltas.push({actual:e.deltaY,mode:e.deltaMode});
      },{passive:true});
      const times=[];
      for(let i=0;i<22;i++)times.push(await new Promise(requestAnimationFrame));
      return {dpr:devicePixelRatio,frameMedian:times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)[10]};
    });
    const samples=[];
    for(const input of [84,420,-91.5,-420]){
      const before=await p.evaluate(()=>{deltas.length=0;return rail.scrollTop});
      await client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:160,y:230,deltaX:0,deltaY:input});
      await p.waitForTimeout(200);
      const end=await p.evaluate(()=>({top:rail.scrollTop,count:deltas.length,...deltas.at(-1)}));
      samples.push({input,actual:end.actual,mode:end.mode,count:end.count,moved:end.top-before});
    }
    return {...info,samples,ratio:wheelScale(samples)};
  }finally{await client.detach();await p.close()}
}

// Report only a synthetic question number and a match flag, even on timeout.
function restoredState(host){
  const root=host.shadowRoot;
  const id=root.querySelector('.saved-answer:not([hidden])')?.dataset.prompt;
  return {restoredPrompt:/^p[1-9]\d*$/.test(id)?Number(id.slice(1)):null,
    restoredDraft:root.querySelector('.draft textarea')?.value==='旧稿续写'};
}

async function run(factor){
  const {launch,install,url,populate,tail,total}=require('./history-archive.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-replay-')),errors=[];
  const result={factor,errors};
  const visible=process.argv.includes('--visible');
  let ctx,scale=1;
  async function open(){
    ctx=await launch(dir,visible);
    if(visible&&!result.calibration){
      result.calibration=await calibrateWheel(ctx);
      scale=result.calibration.ratio;
    }
    const p=await ctx.newPage();
    p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(install,{first:total-tail+1,total,resuming:true});
    await p.goto(url);
    const root=p.locator('#turndeck-root'),nav=root.locator('nav'),draft=root.locator('.draft textarea');
    await require('./enter.cjs')(root.locator('.entry'));
    await nav.locator('[data-saved-start]').waitFor({state:'attached'});
    assert.equal(await p.locator('#thread-list section').count(),2*tail);
    return {p,root,nav,draft};
  }
  try{
    await populate(dir,errors,true,undefined,undefined,visible);
    const {p,nav,draft}=await open();
    await p.waitForFunction(()=>probe.shown>0);
    await draft.fill('旧稿');
    await nav.evaluate(n=>n.scrollTop=n.scrollHeight);
    await nav.locator('.turn').last().click();
    await p.waitForFunction(()=>document.querySelector('[data-td-answer] .markdown p')?.textContent==='回答 528'&&
      !document.querySelector('#turndeck-root').shadowRoot.querySelector('.saved-answer:not([hidden])'));
    const view=await nav.evaluate((n,count)=>{
      const box=n.getBoundingClientRect(),list=n.querySelector('[data-saved-start]').getBoundingClientRect();
      return {x:list.right-30,first:list.top+n.scrollTop+22,y:box.top+box.height*.38,
        range:n.scrollTop,row:list.height/count};
    },total-tail);
    assert.ok(view.range>0&&view.row>0);
    const client=await ctx.newCDPSession(p),steps=plan(view,factor);
    await p.mouse.move(view.x,view.y);
    await p.evaluate(()=>{
      const a=document.querySelector('[data-message-id=a528] .markdown');
      a.classList.add('result-streaming');a.dataset.messageStatus='streaming';
      fixture.ticks=0;
      fixture.timer=setInterval(()=>a.firstChild.textContent='合成生成中 '+(++fixture.ticks),45);
    });
    await nav.evaluate(observe);
    // Schedule all physical inputs up front. No polling, retry or retarget.
    const start=performance.now()+120;
    await Promise.all(steps.map(async s=>{
      await new Promise(done=>setTimeout(done,Math.max(0,start+s.at-performance.now())));
      const point={x:view.x,y:s.y};
      if(s.kind==='wheel')return client.send('Input.dispatchMouseEvent',{...point,type:'mouseWheel',deltaX:0,deltaY:s.dy/scale});
      const click={...point,button:'left',clickCount:1};
      await Promise.all(['mousePressed','mouseReleased'].map(type=>client.send('Input.dispatchMouseEvent',{...click,type})));
    }));
    await draft.press('End');await p.keyboard.insertText('续写');
    result.ticks=await p.evaluate(()=>{
      clearInterval(fixture.timer);
      const a=document.querySelector('[data-message-id=a528] .markdown');
      a.firstChild.textContent='完成的最新回答';a.classList.remove('result-streaming');delete a.dataset.messageStatus;
      return fixture.ticks;
    });
    await p.waitForTimeout(620);
    const state=await p.evaluate(()=>probe.replay);
    Object.assign(result,report(steps,state));
    if(process.argv.includes('--raw'))Object.assign(result,{view,steps,...state});
    result.draftKept=await draft.inputValue()==='旧稿续写';
    result.sent=await p.evaluate(()=>fixture.sent.length);
    await ctx.close();ctx=null;
    const second=await open();
    const answer=second.root.locator('.saved-answer[data-prompt=p25] p').first();
    let answerOK=false;
    try{
      answerOK=await answer.innerText()==='回答 25'&&await answer.isVisible();
    }finally{
      Object.assign(result,await second.root.evaluate(restoredState));
      result.restored=answerOK&&result.restoredPrompt===25&&result.restoredDraft;
    }
    await second.draft.press('End');await second.p.keyboard.press('x');
    result.nextKey=await second.draft.inputValue()==='旧稿续写x';
    result.sent+=await second.p.evaluate(()=>fixture.sent.length);
    result.ok=result.ok&&result.ticks>0&&result.draftKept&&result.restored&&result.nextKey&&!result.sent&&!errors.length;
  }catch(e){
    if(e.code==='TD_DISPLAY')throw e;
    errors.push(e.stack);result.ok=false;
  }
  finally{await ctx?.close();fs.rmSync(dir,{recursive:true,force:true,maxRetries:4})}
  return result;
}
async function main(){
  for(const factor of [1,2,5]){
    const result=await run(factor);
    console.log(JSON.stringify(result));
    if(!result.ok)process.exitCode=1;
  }
}
module.exports={report,wheelScale,restoredState};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
