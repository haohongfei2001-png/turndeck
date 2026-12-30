// Build first. node tests/history-edge.cjs [--repeat=3] [--tight] [--raw]
// Fixed physical inputs. Never wait for the intended row, retry or retarget a press.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const repeat=Number(process.argv.find(a=>a.startsWith('--repeat='))?.slice(9)??1);
assert.ok(Number.isSafeInteger(repeat)&&repeat>0);
const draft='首答回放，保留原稿';

function observe(nav,want){
  const root=nav.getRootNode(),events=[],frames=[],stop=new AbortController(),ids=new Map();
  for(const kind of ['wheel','pointerdown','pointerup','click'])window.addEventListener(kind,e=>{
    if(!e.isTrusted)return;
    const path=e.composedPath(),button=path.find(b=>b.matches?.('button.saved-question:enabled')&&nav.contains(b));
    if(button&&!ids.has(button))ids.set(button,ids.size+1);
    const hit=button?.dataset.savedPrompt||(path[0]?.classList?.contains('saved-list')?'gap':'outside');
    events.push({kind,hit,id:ids.get(button),key:kind==='click'&&!e.detail&&button===root.activeElement,
      source:e.timeStamp,at:performance.now(),top:nav.scrollTop,dy:e.deltaY});
  },{capture:true,passive:true,signal:stop.signal});
  // Include a short-lived selection even if it was withdrawn before the next frame.
  const pane=root.querySelector('.saved-answer'),changes=[];
  const monitor=new MutationObserver(records=>{
    for(const r of records)if(r.oldValue)changes.push(r.oldValue);
    if(pane.dataset.prompt)changes.push(pane.dataset.prompt);
  });
  monitor.observe(pane,{attributes:true,attributeFilter:['data-prompt'],attributeOldValue:true});
  function sample(){
    if(stop.signal.aborted)return;
    const p=!pane.hidden&&pane.querySelector('p');
    const selected=[...nav.querySelectorAll('.saved-question[aria-pressed=true]')].map(b=>b.dataset.savedPrompt).join(',');
    const box=p&&p.getBoundingClientRect(),view=box&&pane.getBoundingClientRect();
    const readable=!!(want&&pane.dataset.prompt===want&&selected===want&&!pane.hasAttribute('aria-busy')&&
      p&&p.textContent==='回答 '+want.slice(1)&&p.checkVisibility({visibilityProperty:true,opacityProperty:true})&&
      box.width&&box.height&&box.top>=Math.max(0,view.top)&&box.bottom<=Math.min(innerHeight,view.bottom)&&
      box.left>=Math.max(0,view.left)&&box.right<=Math.min(innerWidth,view.right)&&
      (want!=='p1'||(pane.querySelector('mfrac msub mn')?.textContent==='1'&&
        pane.querySelector('table tr:last-child td')?.textContent==='右下'&&
        pane.querySelector('pre code')?.textContent==='line 1\n  line 2')));
    frames.push({at:performance.now(),selected,prompt:pane.dataset.prompt,body:p?.textContent,readable,top:nav.scrollTop});
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
  probe.finish=()=>{
    stop.abort();monitor.disconnect();
    const native=document.querySelector('[data-td-answer] .markdown p')?.textContent;
    const current=nav.querySelector('.turn[aria-current=true]')?.textContent;
    return {events,frames,changes,native,current,top:nav.scrollTop,sent:fixture.sent.length};
  };
}

// Only the separate controls use measured geometry. They must still land in a
// real empty interval after changes to button size, row pitch or list padding.
async function controls(nav){
  return nav.evaluate(async n=>{
    const list=n.querySelector('[data-saved-start]'),root=n.getRootNode();
    const settle=top=>new Promise(done=>{n.scrollTop=top;requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))});
    const rect=id=>list.querySelector('[data-saved-prompt='+id+']').getBoundingClientRect();
    await settle(0);
    const reverse=Math.round(rect('p3').top-rect('p1').top);
    await settle(687);
    const rail=list.getBoundingClientRect(),x=rail.right-30,y=rail.top+n.scrollTop+22;
    const rows=[...list.querySelectorAll('button.saved-question:enabled')].map(b=>b.getBoundingClientRect())
      .sort((a,b)=>a.top-b.top).filter(r=>r.bottom>n.getBoundingClientRect().top);
    const [a,b,c]=rows;
    const near=Math.round((a.bottom+b.top)/2-rail.top-22);
    await settle(near);
    const dy=Math.round(b.top+b.height/2-rail.top-near-22),end=dy+Math.round(c.top-b.top);
    const at=d=>root.elementFromPoint(x,y+d),prompt=d=>at(d)?.closest('button.saved-question:enabled')?.dataset.savedPrompt;
    if(at(0)!==list||!prompt(dy)||!prompt(end)||prompt(dy)===prompt(end))throw Error('Cannot verify control geometry');
    return {near,reverse,dy,end,from:prompt(dy),to:prompt(end)};
  });
}

async function run(p,client,mode,period,g={}){
  const nav=p.locator('#turndeck-root nav'),key=mode==='key';
  const want=mode==='first'?'p1':mode==='reverse'?'p3':key?'p2':null;
  const initial=key?0:want?3207:2520+g.near;
  await nav.evaluate(n=>n.scrollTop=n.scrollHeight);
  await nav.locator('.turn').last().click();
  await p.waitForFunction(()=>document.querySelector('[data-td-answer] .markdown p')?.textContent==='回答 528'&&
    !document.querySelector('#turndeck-root').shadowRoot.querySelector('.saved-answer:not([hidden])'));
  const {x,y,mid}=await nav.evaluate((n,initial)=>{
    n.scrollTop=initial;
    const box=n.getBoundingClientRect(),list=n.querySelector('[data-saved-start]').getBoundingClientRect();
    return {x:list.right-30,y:list.top+initial+22,mid:box.top+box.height*.38};
  },initial);
  await p.mouse.move(x,mid);await p.waitForTimeout(120);
  if(key)await nav.locator('button[data-saved-prompt=p2]').focus();
  assert.equal(await nav.evaluate(n=>n.scrollTop),initial);
  await nav.evaluate(observe,want);
  const wheel=(deltaY,y=mid)=>client.send('Input.dispatchMouseEvent',{x,y,type:'mouseWheel',deltaX:0,deltaY});
  const steps=key?[]:[-840,-840,-840];
  if(want&&!key)steps.push(-687);
  if(mode==='reverse')steps.push(g.reverse);
  const start=performance.now()+120;
  await Promise.all([...steps,0].map(async(dy,i)=>{
    await new Promise(done=>setTimeout(done,Math.max(0,start+period*i-performance.now())));
    if(dy)return wheel(dy);
    if(key)return p.keyboard.press('Enter');
    if(want)return p.mouse.click(x,y);
    await p.mouse.move(x,mode==='conflict'?y+g.dy:y);await p.mouse.down();
    if(mode==='drag'||mode==='conflict')await p.mouse.move(x,y+(mode==='drag'?g.dy:g.end),{steps:4});
    if(mode==='cancel')await wheel(g.dy,y);
    await p.mouse.up();
    if(mode==='later')await wheel(-g.near,y);
  }));
  await p.waitForTimeout(500);
  const {events,frames,changes,native,current,top,sent}=await p.evaluate(()=>probe.finish());
  const kept=await p.locator('#turndeck-root .draft textarea').inputValue()===draft;
  const row=scoreEdge({mode,period,want,g,initial,steps},{events,frames,changes,native,current,top,sent,kept});
  console.log(JSON.stringify(process.argv.includes('--raw')?{...row,events,frames,changes}:row));
  return row;
}

// Compare event creation order with window capture order. A correct answer for
// the button actually hit can still fail the planned stop. Never score a
// displaced hit, a late wheel or a partial movement as a successful stop.
function scoreEdge({mode,period,want,g,initial,steps},{events,frames,changes,native,current,top,sent,kept}){
  const key=mode==='key';
  const of=kind=>events.filter(e=>e.kind===kind);
  const [down]=of('pointerdown'),[up]=of('pointerup'),[click]=of('click'),wheels=of('wheel');
  const late=click&&down?wheels.filter(w=>events.indexOf(w)>events.indexOf(click)&&w.source<down.source).length:0;
  const hit=click?.hit;
  const valid=!!click?.id&&(key?click.key:!click.key&&[down,up].every(e=>e?.id===click.id&&e.hit===hit));
  const miss=!!want&&(!valid||hit!==want);
  const shown=new Set([...changes,...frames.flatMap(f=>[f.selected,f.prompt,f.body&&f.body.replace(/^回答 /,'p')])].filter(Boolean));
  const wrong=[...shown].filter(id=>id!==want);
  const severe=shown.size>0&&(!valid||[...shown].some(id=>id!==hit));
  const after=frames.filter(f=>f.at>=click?.at),ready=after.find((f,i)=>f.readable&&after[i-1]?.readable);
  const stable=!!ready&&after.every(f=>f.at<ready.at||f.readable);
  const readableMs=ready?+(ready.at-click.source).toFixed(2):null;
  const expected=mode==='reverse'?g.reverse:mode==='cancel'?g.near+g.dy:want||mode==='later'?0:g.near;
  const distance=wheels.reduce((s,w)=>s+w.dy,0)===expected-initial&&top===expected;
  const inputs=of('pointerdown').length===Number(!key)&&of('pointerup').length===Number(!key)&&of('click').length===1&&distance;
  const atPress=initial+steps.reduce((a,b)=>a+b,0);
  const plan=steps.concat(mode==='cancel'?[g.dy]:mode==='later'?[-g.near]:[]);
  const sourced=wheels.slice().sort((a,b)=>a.source-b.source);
  const packets=plan.length===wheels.length&&plan.every((dy,i)=>sourced[i].dy===dy);
  const last=packets?sourced[steps.length-1]:undefined;
  const sourceOrder=!!click&&packets&&(key||!!down&&!!up&&last?.source<down.source&&
    down.source<=up.source&&up.source<=click.source&&
    (mode!=='cancel'||sourced.at(-1).source>=down.source&&sourced.at(-1).source<=up.source)&&
    (mode!=='later'||sourced.at(-1).source>=click.source));
  const phase=!last||!down?null:events.indexOf(last)<events.indexOf(down)?'before-down':
    events.indexOf(last)<events.indexOf(up)?'during-press':events.indexOf(last)<events.indexOf(click)?'before-click':'after-click';
  const delivered=packets&&(key||!!down&&steps.every((_,i)=>sourced[i]===wheels[i]&&events.indexOf(wheels[i])<events.indexOf(down)));
  // All steps in this trace are in bounds. The next event samples the
  // previous wheel's result before its own default action runs.
  const applied=distance&&wheels.every(w=>
    (events[events.indexOf(w)+1]?.top??top)===w.top+w.dy);
  const landed=key||down?.top===atPress;
  const safe=!valid&&!shown.size&&native==='回答 528'&&current==='问题 528';
  const ok=inputs&&sourceOrder&&delivered&&applied&&landed&&!wrong.length&&!severe&&kept&&!sent&&(want?
    !miss&&stable&&ready.at-click.source<=50:
    safe&&down.top===g.near&&hit==='gap'&&(mode==='conflict'?down.hit===g.from&&up.hit===g.to:
      down.hit==='gap'&&(mode==='drag'?up.hit===g.from:mode==='cancel'||up.hit==='gap')));
  const stage=ok?null:!packets?'wheel-packets':last&&last.source===down?.source?'source-tie':
    !sourceOrder?'source-order':!delivered?'wheel-dispatch':
    !landed||!applied?'rail-motion':miss?'physical-hit':severe?'selection':want&&(!stable||ready.at-click.source>50)?
    'readability':'control';
  return {mode,period,want,down:down?.hit,up:up?.hit,hit,valid,miss,safe,severe,late,inputs,top,readableMs,
    stage,sourceOrder,phase,delivered,distance,applied,landed,pressTop:down?.top,expectedPressTop:atPress,
    sourceLeadMs:last&&down?+(down.source-last.source).toFixed(2):null,
    dispatchLeadMs:last&&down?+(down.at-last.at).toFixed(2):null,
    wrong,unfinished:!!want&&!stable,kept,sent,ok};
}

// Check the real hit surface at wheel dispatch, before any scroll event or rAF.
async function coverage(p,nav,pinned){
  const {x,y}=await nav.evaluate(async(n,pinned)=>{
    const list=n.querySelector('[data-saved-start]'),root=n.getRootNode(),rail=n.getBoundingClientRect();
    // Only the original focused button may live outside the contiguous
    // window. Repeat without a pin and require every mounted ID in order.
    const held=pinned?root.activeElement:null;
    if(pinned&&held?.dataset.savedPrompt!=='p2')throw Error('Missing original keyboard focus');
    n.scrollTop=13000;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const rows=[...list.querySelectorAll('.saved-question')].filter(b=>b!==held),rect=rows[0].getBoundingClientRect();
    const step=(rows[1].getBoundingClientRect().top-rect.top)/
      (Number(rows[1].dataset.savedPrompt.slice(1))-Number(rows[0].dataset.savedPrompt.slice(1)));
    const x=rect.right-30,y=rail.top+rail.height/2,checks=[],stop=new AbortController();
    window.coverageProbe={checks,stop};
    window.addEventListener('wheel',e=>{
      if(!e.isTrusted||!e.composedPath().includes(n))return;
      const box=list.getBoundingClientRect(),missing=[];
      let count=0;
      for(let i=Math.floor((rail.top-box.top)/step);;i++){
        const cy=box.top+i*step+rect.height/2;
        if(cy>=rail.bottom-1)break;
        if(cy<=rail.top+1)continue;
        const hit=root.elementFromPoint(x,cy)?.closest('.saved-question')?.dataset.savedPrompt;
        if(hit!=='p'+(i+1))missing.push(i+1);
        count++;
      }
      const mounted=[...list.querySelectorAll('.saved-question')];
      const ids=mounted.filter(b=>b!==held).map(b=>+b.dataset.savedPrompt.slice(1));
      const focusOK=!pinned||held===root.activeElement&&held===mounted[0]&&held.dataset.savedPrompt==='p2'&&
        held.getBoundingClientRect().bottom<rail.top&&ids[0]>2;
      checks.push({top:n.scrollTop,count,missing,pinned,focusOK,ordered:ids.every((id,i)=>!i||id===ids[i-1]+1)});
    },{passive:true,signal:stop.signal});
    return {x,y};
  },pinned);
  await p.mouse.move(x,y);
  const steps=[-2000,-330,2200,330,-840,840];
  for(const [i,dy] of steps.entries()){
    await p.mouse.wheel(0,dy);
    await p.waitForFunction(i=>coverageProbe.checks.length>i,i,{timeout:3000});
    await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  }
  const rows=await p.evaluate(()=>{coverageProbe.stop.abort();return coverageProbe.checks});
  console.log('wheel coverage',JSON.stringify(rows));
  let top=13000;
  assert.equal(rows.length,steps.length);
  for(const [i,row] of rows.entries()){
    top+=steps[i];
    assert.equal(row.top,top);
    assert.ok(row.count>0&&row.ordered&&!row.missing.length);
    assert.ok(row.focusOK,'Lost, replaced or reordered the focused question');
  }
}

async function main(){
  const {launch,populate,chat,total,tail}=require('./history-archive.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-edge-')),errors=[],rows=[];
  let ctx;
  try{
    await populate(dir,errors);
    ctx=await launch(dir);
    const p=await chat(ctx,total-tail+1,errors),client=await ctx.newCDPSession(p),nav=p.locator('#turndeck-root nav');
    await nav.locator('[data-saved-start]').waitFor({state:'attached'});
    assert.equal(await p.locator('#thread-list section').count(),2*tail);
    await p.locator('#turndeck-root .draft textarea').fill(draft);
    const periods=process.argv.includes('--tight')?[18.4,16,14,12,9]:[92,46,18.4];
    for(let i=0;i<repeat;i++)for(const period of periods)rows.push(await run(p,client,'first',period));
    const g=await controls(nav);
    for(const mode of ['reverse','gap','drag','conflict','cancel','later','key'])rows.push(await run(p,client,mode,92,g));
    await coverage(p,nav,true);
    await p.locator('#turndeck-root .draft textarea').focus();
    await coverage(p,nav,false);
    assert.equal(await p.locator('#turndeck-root .draft textarea').inputValue(),draft);
    const count=key=>rows.filter(r=>r[key]).length;
    console.log({runs:rows.length,physicalMisses:count('miss'),safeGaps:rows.filter(r=>r.safe&&r.hit==='gap').length,
      severe:count('severe'),unfinished:count('unfinished'),wrong:rows.filter(r=>r.wrong.length).length,
      failed:rows.length-count('ok'),errors});
    assert.deepEqual(errors,[]);
    assert.equal(count('ok'),rows.length);
  }finally{await ctx?.close();fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
module.exports={scoreEdge};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
