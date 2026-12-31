// node --test tests/history-measure.test.cjs
// Synthetic timestamps only. These tests exercise the scorer, not Turndeck.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {calibrateTargets,measure,matchInputs}=require('./history-pace.cjs');
const {report,trace}=require('./history-burst.cjs');

const wheel=(at,dy,target=1)=>({kind:'wheel',at,dy,y:400,target});
const pick=(at,target,y=target*54)=>({kind:'click',at,target,y});
function replay(steps){
  const events=steps.map(s=>({kind:s.kind,source:s.at+100,at:s.at+101,y:s.y,dy:s.dy,id:s.target,
    ...(s.kind==='click'?{pressed:s.target,released:s.target,sameButton:true}:{})}));
  const frames=[{at:50,ready:1},{at:66,ready:1}];
  for(const s of steps)for(const delta of [10,26])
    frames.push({at:100+s.at+delta,ready:1,readable:s.kind==='click'?s.target:0,firstVisibleRow:s.target});
  return {events,frames,pages:[],overlap:0,draftKept:true,sent:[],errors:[]};
}
test('504 turns: merged wheels preserve distance and all ten independent hits, fail event count',()=>{
  const steps=[];
  let at=0;
  for(const sign of [-1,1]){
    for(let left=31719;left>0;left-=162){
      steps.push(wheel(at,sign*Math.min(162,left)));
      at+=46;
    }
    for(const offset of [0,4,2,6,0]){
      steps.push(pick(at,sign<0?1+offset:504-offset,sign<0?80+offset*54:730-offset*54));
      at+=60;
    }
  }
  const state=replay(steps);
  assert.equal(measure(steps,state,false,2).ok,true);
  state.events[50].dy=-324;
  state.events.splice(51,1);
  const row=measure(steps,state,false,2,true);
  assert.deepEqual([row.expected,row.eventCount,row.events.length],[402,401,401]);
  assert.deepEqual([row.distanceOK,row.coalescedWheels,row.inputsOK,row.ok],[true,1,false,false]);
  assert.deepEqual(row.distances,[{planned:-31719,actual:-31719},{planned:31719,actual:31719}]);
  assert.deepEqual(row.observed.filter(s=>s.kind==='click').map(s=>s.actual),[1,5,3,7,1,504,500,502,498,504]);
  assert.deepEqual([row.wrong,row.replaced,row.clickP95],[0,0,26]);
  assert.equal(row.observed.filter(s=>s.dispatch==null).length,2);
  assert.equal(calibrateTargets(steps,state,504),false);
});
test('lost distance, extra input and a wrong recipient cannot pass either scorer',()=>{
  const steps=[wheel(0,-162),wheel(92,-162),pick(184,1),pick(304,5)];
  for(const mutate of [
    e=>e.splice(0,1),e=>{e[1].dy=-161},e=>e.push(e.at(-1)),e=>{e[2].id=2}
  ]){
    const state=replay(steps);
    mutate(state.events);
    const pace=measure(steps,state,false,1),burst=report(false,1,steps,state);
    for(const row of [pace,burst]){
      assert.equal(row.ok,false);
      assert.equal(row.coalescedWheels,0);
      assert.equal(row.distanceOK,state.events[1].dy===-162);
    }
    assert.equal(burst.picks.at(-1).readableMs,26);
  }
});
test('an identical later click cannot recover a dropped click or be counted twice',()=>{
  const steps=[wheel(0,-162),pick(92,1),pick(212,1)];
  const state=replay(steps);
  state.events.splice(1,1);
  const {byStep}=matchInputs(steps,state.events);
  assert.equal(byStep.has(steps[1]),false);
  assert.equal(byStep.get(steps[2]),state.events[1]);
  assert.equal(measure(steps,state,false,1).wrong,1);
  assert.deepEqual(report(false,1,steps,state).picks.map(p=>p.readableMs),[null,26]);
});
test('use visible reference rows, preserving the original physical trace',()=>{
  const steps=trace({range:31719,row:54,first:30,y:400});
  const state=replay(steps);
  const before=steps.map(({at,y,dy})=>[at,y,dy]);
  const stop=steps.findLastIndex(s=>s.dy<0);
  for(const [i,s] of steps.entries())if(s.kind==='wheel'){
    const [first,second]=state.frames.slice(2+2*i,4+2*i);
    first.firstVisibleRow=504;
    second.firstVisibleRow=i<=stop?Math.floor(490*(stop-i)/stop)+1:19;
  }
  assert.equal(calibrateTargets(steps,state,504),true);
  assert.deepEqual(steps.map(({at,y,dy})=>[at,y,dy]),before);
  assert.equal(steps[0].target,491);
  assert.equal(steps[stop].target,1);
  assert.deepEqual(steps.filter(s=>s.kind==='click').map(s=>s.target),[1,23,20,25]);
  state.frames[3].firstVisibleRow=585;
  assert.equal(calibrateTargets(steps,state,504),false);
  state.frames.splice(2,2);
  assert.equal(calibrateTargets(steps,state,504),false);
});
test('the second ready frame determines lead, including a late second frame',()=>{
  const steps=[wheel(0,-162),pick(92,1)],state=replay(steps);
  state.frames[1].at=101;
  const row=measure(steps,state,false,1);
  assert.deepEqual([row.minimumLead,row.late,row.ok],[-1,1,false]);
  assert.equal(report(false,1,steps,state).late,1);
});
test('both proven frames must precede the scheduled and the physical reselection',()=>{
  const steps=[wheel(0,-162),pick(92,1),pick(152,5)];
  for(const [source,second] of [[246,246],[260,252]]){
    const state=replay(steps);
    state.events[2].source=source;
    state.events[2].at=source+1;
    state.frames[5].at=second;
    const pace=measure(steps,state,false,2),burst=report(false,2,steps,state);
    assert.equal(pace.replaced,1);
    assert.equal(burst.picks[0].superseded,true);
    assert.equal(burst.picks[1].readableMs,278-source);
    assert.equal(pace.ok||burst.ok,false);
  }
});
test('unrounded second-frame time enforces the 50 ms cutoff in both reports',()=>{
  const steps=[wheel(0,-162),pick(92,1)],state=replay(steps);
  for(const delay of [50,50.04]){
    state.frames.at(-1).at=192+delay;
    for(const row of [measure(steps,state,true,1),report(true,1,steps,state)]){
      assert.equal(row.slow,delay>50?1:0);
      assert.equal(row.ok,delay<=50);
    }
  }
});
test('a rail release, mismatched press, missed release or replaced button cannot score a hit',()=>{
  const steps=[wheel(0,-162),pick(92,1)];
  for(const change of [{id:0,pressed:2,sameButton:false},{pressed:2},{released:0},{sameButton:false}]){
    // The requested answer is already visible for two frames. None of
    // these invalid clicks may take credit for that pre-existing state.
    const state=replay(steps);
    for(const frame of state.frames)frame.readable=1;
    Object.assign(state.events[1],change);
    const pace=measure(steps,state,false,1,true),burst=report(false,1,steps,state);
    assert.equal(calibrateTargets(steps,state,120),false);
    assert.deepEqual([pace.ok,pace.wrong,pace.clickP95],[false,1,null]);
    assert.deepEqual([burst.ok,burst.picks[0].readableMs],[false,null]);
    assert.equal(pace.observed[1].actual,change.id??1);
    assert.equal(burst.picks[0].actual,change.id??1);
    assert.deepEqual([burst.picks[0].actualHit,burst.picks[0].actualFrames],[false,0]);
  }
});
test('a missing target cannot pass by showing the actual button, or hide a blank or wrong frame',()=>{
  const steps=[wheel(0,-162),pick(92,1),pick(116,23)],state=replay(steps);
  Object.assign(state.events[1],{id:13,pressed:13,released:13});
  for(const f of state.frames)if(f.at<216)f.ready=13;
  state.frames[4].readable=13;
  state.frames.splice(5,0,{at:206,readable:0,ready:13},{at:210,readable:12,ready:13},{at:214,readable:13,ready:13});
  const row=report(false,5,steps,state),p=row.picks[0];
  assert.deepEqual([row.ok,row.peakMissing,p.actualHit,p.actual,p.readableMs],[false,12,true,13,null]);
  assert.deepEqual([p.actualFrames,p.correctFrames,p.blankFrames,p.wrongFrames],[4,2,1,1]);
  for(const f of state.frames)if(f.at>=192&&f.at<216)f.readable=13;
  const clean=report(false,5,steps,state);
  assert.deepEqual([clean.ok,clean.picks[0].correctFrames,clean.picks[0].readableMs],[false,4,null]);
});

const {scoreEdge}=require('./history-edge.cjs');
const stopPlan={mode:'first',period:18.4,want:'p1',initial:687,steps:[-687]};
function stopTrace(hit='p1'){
  const events=[{kind:'wheel',source:100,at:116,top:687,dy:-687}];
  for(const kind of ['pointerdown','pointerup','click']){
    const source=kind==='pointerdown'?118.4:120;
    events.push({kind,source,at:source+1,top:0,hit,id:1});
  }
  const frames=[135,152].map(at=>({at,readable:hit==='p1',selected:hit,prompt:hit}));
  return {events,frames,changes:[hit],top:0,sent:0,kept:true};
}
test('a wheel created before the press can reach capture during or after it',()=>{
  for(const [idx,phase] of [[1,'during-press'],[3,'after-click']]){
    const state=stopTrace('p14'),[w]=state.events.splice(0,1);
    for(const event of state.events.slice(0,idx))event.top=687;
    w.at=idx===1?120:122;state.events.splice(idx,0,w);
    const row=scoreEdge(stopPlan,state);
    assert.deepEqual([row.ok,row.stage,row.sourceOrder,row.phase],[false,'wheel-dispatch',true,phase]);
    assert.deepEqual([row.applied,row.landed,row.miss,row.severe],[true,false,true,false]);
    assert.ok(row.sourceLeadMs>0&&row.dispatchLeadMs<0);
    w.source=118.4;
    assert.equal(scoreEdge(stopPlan,state).stage,'source-tie');
    w.source=w.at;
    assert.equal(scoreEdge(stopPlan,state).stage,'source-order');
  }
});
test('locate a missed stop separately from an answer assigned to the wrong button',()=>{
  const score=state=>scoreEdge(stopPlan,state);
  assert.equal(score(stopTrace()).ok,true);
  const miss=stopTrace('p14');
  assert.deepEqual([score(miss).stage,score(miss).severe],['physical-hit',false]);
  miss.changes.push('p1');
  assert.equal(score(miss).severe,true);
  const state=stopTrace();
  state.changes.push('p14');
  assert.deepEqual([score(state).stage,score(state).miss,score(state).severe],['selection',false,true]);
  state.events[1].top=687;
  assert.deepEqual([score(state).stage,score(state).distance,score(state).applied],['rail-motion',true,false]);
  state.events.shift();
  assert.deepEqual([score(state).stage,score(state).distance],['wheel-packets',false]);
  const slow=stopTrace();
  slow.frames.at(-1).at=170.001;
  assert.equal(score(slow).stage,'readability');
});
test('the intentional post-press gap controls do not count as a late wheel',()=>{
  for(const mode of ['cancel','later']){
    const state=stopTrace();
    Object.assign(state,{frames:[],changes:[],native:'回答 528',current:'问题 528'});
    const dy=mode==='later'?-14:27;
    const [w,down,up,click]=state.events;
    w.top=701;
    for(const e of [down,up,click])Object.assign(e,{top:14,hit:'gap',id:undefined});
    state.top=14+dy;
    if(mode==='cancel')up.top=click.top=state.top;
    const source=mode==='cancel'?119:122;
    state.events.splice(mode==='cancel'?2:4,0,{kind:'wheel',source,at:source+1,top:14,dy});
    const row=scoreEdge({...stopPlan,mode,want:null,initial:701,g:{near:14,dy}},state);
    assert.deepEqual([row.ok,row.safe,row.phase,row.late],[true,true,'before-down',0]);
  }
});

test('the saved replay cannot use the next selection to confirm a one-frame answer',()=>{
  const saved=require('./history-replay.cjs');
  const steps=[wheel(0,-162),pick(18.4,1),pick(42.4,2)],state=replay(steps);
  for(const event of state.events){event.top=0;event.handled=event.at+1;event.atReturn=event.id}
  state.frames=state.frames.filter(f=>f.at!==126).sort((a,b)=>a.at-b.at);
  const a=saved.report(steps,state);
  assert.deepEqual([a.ok,a.picks[0].opportunities,a.picks[0].correctFrames,a.picks[0].readableMs],[false,1,1,null]);
  assert.equal(a.picks[1].readableMs,26);
  state.frames.splice(-3,0,{at:140,readable:1});
  assert.equal(saved.report(steps,state).ok,true);
  // Two samples on the planned clock do not give a late handler two frames.
  const delayed=structuredClone(state);
  delayed.events[1].at=130;delayed.events[1].handled=131;
  const late=saved.report(steps,delayed),first=late.picks[0];
  assert.deepEqual([first.plannedFrames,first.sourceFrames,first.opportunities,late.ok],[2,2,1,false]);
  delayed.events[1].source=129;
  assert.equal(saved.report(steps,delayed).picks[0].sourceFrames,1);
  const [old]=state.events.splice(0,1);old.at=141;state.events.splice(1,0,old);
  const b=saved.report(steps,state);
  assert.equal(b.inputsOK,false);assert.equal(b.picks[0].lateWheels,1);assert.equal(b.ok,false);
});

test('saved replay measures the source span even if either wheel arrives after the final click',()=>{
  const saved=require('./history-replay.cjs');
  const steps=[wheel(0,-162),wheel(18,-162),pick(36,20)];
  for(const i of [0,1]){
    const state=replay(steps),[late]=state.events.splice(i,1);
    late.at=142;state.events.push(late);
    const row=saved.report(steps,state);
    assert.deepEqual([row.inputsMs,row.picks[0].receivedMs,row.picks[0].lateWheels],[36,36,1]);
    assert.deepEqual([row.inputsOK,row.ok],[false,false]);
    const burst=report(false,5,steps,state);
    assert.deepEqual([burst.inputsMs,burst.actualUpwardMs,burst.picks[0].received,burst.ok],[36,18,36,false]);
  }
});

test('reopen diagnostics disclose only a question number and draft match',()=>{
  const {restoredState}=require('./history-replay.cjs');
  const read=(prompt,value)=>restoredState({shadowRoot:{querySelector:selector=>
    selector==='.draft textarea'?{value}:{dataset:{prompt}}}});
  assert.deepEqual(read('p22','旧稿续写'),{restoredPrompt:22,restoredDraft:true});
  assert.deepEqual(read('p25','other draft'),{restoredPrompt:25,restoredDraft:false});
  assert.deepEqual(read('other id',''),{restoredPrompt:null,restoredDraft:false});
});

test('saved replay counts a pre-press wheel delivered between down and up even at tied capture times',()=>{
  const saved=require('./history-replay.cjs');
  const steps=[wheel(0,-162),wheel(18,-162),pick(36,20)],state=replay(steps);
  const [,w,click]=state.events;
  w.at=click.at;
  Object.assign(click,{pressSource:134,pressIndex:1,releaseIndex:2,pressed:20,released:23,id:0,sameButton:false,top:0});
  const row=saved.report(steps,state),pick0=row.picks[0];
  assert.deepEqual([pick0.lateWheels,pick0.duringPress,pick0.miss,row.ok],[1,1,true,false]);
  click.pressIndex=2;
  assert.equal(saved.report(steps,state).picks[0].lateWheels,0);
  click.pressIndex=1;
  w.source=click.pressSource;
  assert.equal(saved.report(steps,state).picks[0].lateWheels,0);
});

test('visible replay only calibrates a uniform measured wheel unit, never its result',()=>{
  const {wheelScale}=require('./history-replay.cjs');
  const samples=ratio=>[84,420,-91.5,-420].map(input=>({input,actual:input*ratio,mode:0,moved:input,count:1}));
  assert.equal(wheelScale(samples(1)),1);
  assert.equal(wheelScale(samples(2)),2);
  for(const change of [{actual:-91.4},{count:2},{mode:1},{moved:-85},{actual:NaN}]){
    const data=samples(2);
    Object.assign(data[2],change);
    assert.throws(()=>wheelScale(data));
  }
  assert.throws(()=>wheelScale(samples(2).slice(0,3)));
});
