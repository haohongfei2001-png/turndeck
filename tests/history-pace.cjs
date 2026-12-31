// Build first, then node tests/history-pace.cjs [--long] [--raw] [--click-cadence].
// Offline, real wheel and click inputs. These frame samples check layout,
// text and hit targets. They do not prove physical presentation at 60/120Hz.
'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const ext=path.resolve(__dirname,'../extension');
const source=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8')
  .replace('data-logged-out','').replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="td-pace">');
const config={total:process.argv.includes('--long')?504:120,initial:24,batch:12,delay:80,period:92,clickPeriod:120,clickCadence:process.argv.includes('--click-cadence')};
function install({total,initial,batch,delay,fromOpen=false}){
  document.addEventListener('DOMContentLoaded',()=>{
    const list=document.querySelector('#thread-list'),host=document.querySelector('#scroll'),older=[];
    list.replaceChildren();
    for(let i=1;i<=total;i++){append('user','问题 '+i);append('assistant','回答 '+i)}
    const nodes=Array.from(list.children);
    for(let i=0;i<nodes.length;i+=2){
      const g=document.createElement('div');g.dataset.virtualizedTurn='';
      g.append(nodes[i],nodes[i+1]);older.push(g);
    }
    list.append(...older.splice(-initial));
    list.dataset.virtualizedTurnsAbove=String(!!older.length);
    const state=window.pace={events:[],pages:[],frames:[],overlap:0};
    // The default host ignores all requests until the trace starts.
    // The app shell can supply history as soon as the reader opens.
    if(fromOpen)document.querySelector('main').dataset.appShellMainSurface='';
    let loading=false;
    host.addEventListener('scroll',()=>{
      if(!state.armed&&!fromOpen||host.scrollTop>0||!older.length)return;
      if(loading){state.overlap++;return}
      const page={request:performance.now()};state.pages.push(page);loading=true;
      setTimeout(()=>{
        list.prepend(...older.splice(-batch));loading=false;
        list.dataset.virtualizedTurnsAbove=String(!!older.length);
        page.first=older.length+1;page.mount=performance.now();
      },delay);
    });
    // A physical hit needs the same live button and turn identity at
    // press, release and click. Record misses without redirecting them.
    const button=e=>e.composedPath().find(el=>el.classList?.contains('turn')&&el.isConnected&&!el.disabled);
    const number=row=>row?(+row.dataset.tdTurn.slice(5)+1)/2:0;
    let down,up,pressed,released;
    for(const kind of ['pointerdown','pointerup','pointercancel','wheel','click'])window.addEventListener(kind,e=>{
      if(!state.armed||!e.isTrusted)return;
      const card=button(e);
      if(kind==='pointerdown'){down=card;pressed=number(card);up=undefined;released=0;return}
      if(kind==='pointerup'){up=card;released=number(card);return}
      if(kind==='pointercancel'){down=up=undefined;return}
      const event={kind,source:e.timeStamp,at:performance.now(),y:e.clientY,dy:e.deltaY,id:number(card)};
      if(kind==='click'){
        Object.assign(event,{pressed,released,sameButton:!!card&&card===down&&card===up});
        down=up=undefined;pressed=released=0;
      }
      state.events.push(event);
    },{capture:true,passive:true});
    state.start=trackRail=>{
      const root=document.getElementById('turndeck-root').shadowRoot,nav=root.querySelector('nav');
      // Only the fully mounted, original-speed reference supplies targets.
      // Deferred cards change height as they approach the viewport. Inspect
      // the outer boxes so offscreen descendants can stay deferred.
      const rail=trackRail?nav.getElementsByClassName('card'):null;
      function firstVisible(){
        const top=nav.getBoundingClientRect().top;
        let lo=0,hi=rail.length;
        while(lo<hi){
          const mid=(lo+hi)>>1;
          if(rail[mid].getBoundingClientRect().bottom<=top)lo=mid+1;
          else hi=mid;
        }
        return rail.length===total&&lo<total?lo+1:null;
      }
      let previous=total+1,ready=total+1;
      state.armed=true;
      function sample(){
        if(!state.armed)return;
        const head=nav.querySelector('.turn'),first=(+head.dataset.tdTurn.slice(5)+1)/2;
        if(first<previous){
          // Every newly available question must have its assigned body too.
          const cards=nav.querySelectorAll('.turn');
          for(let i=0;i<previous-first;i++){
            const n=first+i,group=list.children[i],row=cards[i];
            if(row?.textContent!=='问题 '+n||row.dataset.tdTurn!=='turn-'+(2*n-1)||row.disabled||
               group?.children[0].textContent!=='问题 '+n||group.children[1].textContent!=='回答 '+n||
               group.children[1].dataset.turnId!=='turn-'+(2*n))throw Error('Incorrect new pair '+n);
          }
          previous=first;
        }
        ready=head.offsetHeight?first:total+1;
        const current=nav.querySelector('.turn[aria-current=true]');
        const answer=host.querySelector('[data-td-answer] .markdown'),rect=answer?.getBoundingClientRect();
        const box=host.getBoundingClientRect(),n=current?(+current.dataset.tdTurn.slice(5)+1)/2:0;
        const readable=n&&rect?.height&&rect.top>=box.top-1&&rect.top<box.bottom&&
          answer.textContent==='回答 '+n&&answer.closest('[data-turn-id]').dataset.turnId==='turn-'+(2*n)&&
          answer.checkVisibility({visibilityProperty:true,opacityProperty:true})?n:0;
        const firstVisibleRow=rail?firstVisible():undefined;
        state.frames.push({at:performance.now(),ready,readable,selected:n,top:nav.scrollTop,firstVisibleRow});
        requestAnimationFrame(sample);
      }
      sample();
    };
  },{once:true});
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

function hit(input,target){
  return !!input?.sameButton&&input.id===target&&input.pressed===target&&input.released===target;
}
// Freeze the visible top row just before the next input on the prepared
// trace. Never infer a target by dividing scrollTop by the last row's height.
function calibrateTargets(steps,{events,frames},total){
  if(!matchInputs(steps,events).inputsOK||
     steps.some((s,i)=>s.kind==='click'&&!hit(events[i],s.target)))return false;
  const targets=steps.map((s,i)=>{
    if(s.kind==='click')return s.target;
    const next=events[i+1]?.source??Infinity;
    return frames.findLast(f=>f.at>=events[i].source&&f.at<next)?.firstVisibleRow;
  });
  if(!targets.every(n=>Number.isInteger(n)&&n>0&&n<=total)||
     targets[steps.findLastIndex(s=>s.dy<0)]!==1)return false;
  steps.forEach((s,i)=>s.target=targets[i]);
  return true;
}
// Match clicks by position in time order, independently of wheel delivery.
// A dropped or merged wheel must not shift every subsequent selection.
function matchInputs(steps,events){
  const byStep=new Map(),clicks=steps.filter(s=>s.kind==='click');
  const received=events.filter(e=>e.kind==='click'),wheels=events.filter(e=>e.kind==='wheel');
  let c=0,coalescedWheels=0,distanceOK=true;
  for(const [i,e] of received.entries()){
    const time=e.source-events[0].source;
    let best=-1;
    for(let j=c;j<clicks.length;j++){
      if(Math.abs(e.y-clicks[j].y)>=1)continue;
      if(best<0||Math.abs(clicks[j].at-time)<Math.abs(clicks[best].at-time))best=j;
      // The same coordinate is reused on returning to the first question.
      if(received.length-i>=clicks.length-c)break;
    }
    if(best<0)continue;
    byStep.set(clicks[best],e);
    c=best+1;
  }
  // Only contiguous, same-direction steps with matching total distance
  // can explain one larger event. Do not invent individual dispatch times.
  const distances=[];
  for(const sign of [-1,1]){
    const planned=steps.filter(s=>s.dy*sign>0),actual=wheels.filter(e=>e.dy*sign>0);
    const sum=list=>list.reduce((total,s)=>total+s.dy,0);
    distances.push({planned:sum(planned),actual:sum(actual)});
    // When distance is lost, identical steps cannot be attributed safely.
    if(Math.abs(sum(planned)-sum(actual))>.001){distanceOK=false;continue}
    let w=0;
    for(const e of actual){
      if(!planned[w])break;
      let dy=planned[w].dy,last=w;
      while(Math.abs(dy)<Math.abs(e.dy)-.001&&planned[last+1])dy+=planned[++last].dy;
      if(Math.abs(dy-e.dy)>.001)break;
      if(last===w)byStep.set(planned[w],e);
      else coalescedWheels+=last-w;
      w=last+1;
    }
  }
  const inputsOK=distanceOK&&events.length===steps.length&&steps.every((s,i)=>byStep.get(s)===events[i]);
  const diagnostics={eventCount:events.length,expected:steps.length,wheelCount:wheels.length,
    expectedWheels:steps.length-clicks.length,coalescedWheels,distances,distanceOK,inputsOK};
  return {byStep,diagnostics,inputsOK};
}
// Timestamp the confirming frame. Both samples must belong to the same
// click, even when the next physical selection beats its scheduled time.
function confirmed(frames,test,from=-Infinity,until=Infinity){
  return frames.find((f,j)=>j&&frames[j-1].at>=from&&f.at<until&&test(frames[j-1])&&test(f));
}
async function exercise(ctx,prepared,factor,profile){
  const page=await ctx.newPage(),errors=[];
  try{
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6500);
    await page.addInitScript(install,{...config,initial:prepared?config.total:config.initial});
    await page.goto('https://chatgpt.com/c/pace-'+(prepared?'full':'web')+'-'+factor);
    const root=page.locator('#turndeck-root');
    await require('./enter.cjs')(root.locator('.entry'));
    await root.locator('.turn').last().click();await root.locator('.draft textarea').fill('保留');
    const view=await root.locator('nav').evaluate(n=>{
      n.scrollTop=n.scrollHeight;
      const box=n.getBoundingClientRect(),cards=n.querySelectorAll('.turn');
      const r=cards[cards.length-1].getBoundingClientRect(),b=cards[cards.length-2].getBoundingClientRect();
      // This fixture consists of single-line questions. Offscreen rendering
      // must reserve the very same pitch without forcing those rows to lay out.
      const css=getComputedStyle(n),pitch=r.top-b.top;
      const expected=(cards.length-1)*pitch+r.height+parseFloat(css.paddingTop)+parseFloat(css.paddingBottom);
      return {x:r.right-26,y:box.top+box.height*.4,h:box.height,
        row:pitch,last:r.top+r.height/2,range:n.scrollTop,error:n.scrollHeight-expected};
    });
    assert.ok(view.row>0&&view.range>0);
    assert.ok(Math.abs(view.error)<=1,'Single-line rail height drifted by '+view.error+'px');
    if(prepared&&!profile.length){
      const {total,period}=config,unit=view.row*3;
      const first=await root.locator('nav').evaluate(n=>{
        n.scrollTop=0;const r=n.querySelector('.turn').getBoundingClientRect();
        n.scrollTop=n.scrollHeight;return r.top+r.height/2;
      });
      let at=0;
      const move=sign=>{
        for(let distance=0;distance<view.range;distance+=unit){
          const amount=Math.min(unit,view.range-distance);
          profile.push({kind:'wheel',at,dy:amount*sign,y:view.y});
          at+=period;
        }
      };
      const select=(start,sign,base)=>{
        // Keep the original wheel-to-click stress case by default.
        // Independently test entering a series at the same pace as all
        // its following clicks. Both are fixed BEFORE collecting data.
        if(config.clickCadence)at+=config.clickPeriod-period;
        for(const i of [0,4,2,6,0]){
          profile.push({kind:'click',at,y:base+i*view.row*sign,target:start+i*sign});at+=config.clickPeriod;
        }
      };
      move(-1);select(1,1,first);move(1);select(total,-1,view.last);
    }
    await page.mouse.move(view.x,view.y);await page.waitForTimeout(180);
    const client=await ctx.newCDPSession(page);
    await page.evaluate(track=>pace.start(track),prepared&&factor===1);
    const actions=profile.map(step=>({...step,at:step.at/factor})),start=performance.now()+60;
    // Dispatch according to a fixed clock. Neither a missing page nor an
    // unacknowledged previous input reschedules the user's next action.
    await Promise.all(actions.map(async step=>{
      await new Promise(done=>setTimeout(done,Math.max(0,start+step.at-performance.now())));
      const point={x:view.x,y:step.y};
      if(step.kind==='wheel')return client.send('Input.dispatchMouseEvent',{...point,type:'mouseWheel',deltaX:0,deltaY:step.dy});
      const click={...point,button:'left',clickCount:1};
      await client.send('Input.dispatchMouseEvent',{...click,type:'mousePressed'});
      await client.send('Input.dispatchMouseEvent',{...click,type:'mouseReleased'});
    }));
    await page.waitForTimeout(500);
    const result=await page.evaluate(()=>{pace.armed=false;return {events:pace.events,frames:pace.frames,pages:pace.pages,overlap:pace.overlap,sent:fixture.sent}});
    assert.deepEqual(errors,[]);assert.deepEqual(result.sent,[]);
    assert.equal(await root.locator('.draft textarea').inputValue(),'保留');
    // Replay the complete, observed input trace (not the time it takes a
    // slower version to finish a load). Refuse to calibrate on lost events.
    if(prepared&&factor===1){
      profile.calibrated=calibrateTargets(actions,result,config.total);
      // Passive wheel listeners can run several frames after dispatch.
      // Use input creation time so this delay does not compress the
      // interval before the first click a second time on replay.
      if(profile.calibrated)for(let i=0;i<profile.length;i++){
        profile[i].target=actions[i].target;
        profile[i].at=result.events[i].source-result.events[0].source;
      }
    }
    return measure(actions,result,prepared,factor);
  }finally{await page.close()}
}
function measure(actions,{events,frames,pages,overlap},prepared,factor,raw=process.argv.includes('--raw')){
  const start=events[0]?.source??frames[0].at;
  const {byStep,diagnostics}=matchInputs(actions,events);
  const times=[],supply=[],observed=[];let wrong=0,replaced=0;
  const clicks=actions.filter(s=>s.kind==='click');
  for(const step of actions){
    const due=start+step.at,input=byStep.get(step);
    const armed=confirmed(frames,f=>f.ready<=step.target);
    const lead=armed?due-armed.at:null;
    if(step.dy<0)supply.push(lead);
    const detail={...step,lead,dispatch:input?input.source-due:null,handler:input?input.at-input.source:null};
    if(step.kind==='click'){
      const next=clicks[clicks.indexOf(step)+1];
      detail.actual=input?.id||0;
      const valid=hit(input,step.target);
      if(!detail.actual&&input?.released)detail.railRelease=true;
      const end=next?Math.min(start+next.at,byStep.get(next)?.source??Infinity):Infinity;
      const shown=valid&&confirmed(frames,f=>f.readable===step.target,input.at,end);
      if(shown){
        detail.click=shown.at-input.source;detail.total=shown.at-start;times.push(detail.click);
      }else if(valid&&end<Infinity){detail.replaced=true;replaced++}
      else {detail.miss=true;wrong++}
    }
    observed.push(detail);
  }
  const ms=v=>Math.round(v*10)/10,p95=x=>x.length?ms([...x].sort((a,b)=>a-b)[Math.ceil(x.length*.95)-1]):null;
  const valid=supply.filter(n=>n!==null),minimum=valid.length?ms(Math.min(...valid)):null;
  const first=observed.find(a=>a.target===1&&a.kind==='click');
  const summary={prepared,factor,events:events.length,...diagnostics,overlap,slow:times.filter(t=>t>50).length,
    batches:pages.length,readyFirst:frames.at(-1).ready,minimumLead:minimum,
    late:valid.filter(x=>x<0).length,missing:supply.length-valid.length,wrong,replaced,
    railReleases:observed.filter(x=>x.railRelease).length,clickP95:p95(times),firstQuestionMs:first?.total==null?null:ms(first.total),
    inputDelayP95:p95(observed.map(x=>x.dispatch).filter(n=>n!==null)),
    handlerDelayP95:p95(observed.map(x=>x.handler).filter(n=>n!==null))};
  return {...summary,...(raw?{observed,events,pages,frames}:{}),ok:
    overlap===0&&diagnostics.inputsOK&&summary.late+summary.missing+wrong+replaced===0&&
    summary.clickP95!==null&&!summary.slow&&summary.readyFirst===1};
}
async function main(){
  const {chromium}=require('playwright');
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    executablePath:require('../scripts/browser-path.cjs')(),locale:'zh-CN',viewport:{width:1360,height:840},
    ignoreDefaultArgs:['--disable-extensions'],args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext]});
  try{
    await ctx.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url().startsWith('https://chatgpt.com/c/pace-')
      ?r.fulfill({contentType:'text/html;charset=utf-8',body:source}):r.abort());
    const profile=[],results=[];
    const run=async(prepared,factor)=>{
      const r=await exercise(ctx,prepared,factor,profile);results.push(r);
      const {observed,events,pages,frames,...brief}=r;console.error(brief);return r;
    };
    await run(true,1);
    if(profile.calibrated){
      await run(true,2);
      for(const speed of [1,2,3,4,6,8])if(!(await run(false,speed)).ok&&speed>=2)break;
    }
    console.log(JSON.stringify({config,calibrated:profile.calibrated,results}));
    if(!profile.calibrated||results.some(r=>r.factor<=2&&!r.ok))process.exitCode=1;
  }finally{await ctx.close()}
}
module.exports={install,calibrateTargets,matchInputs,confirmed,measure,hit,calibrateWheel,wheelScale};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
