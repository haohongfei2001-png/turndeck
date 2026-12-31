'use strict';
// Isolate the real popup from browser permissions and live accounts.
const assert=require('node:assert/strict');
const {resolve}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const browserPath=require('../scripts/browser-path.cjs');

function fixture(){
  globalThis.chrome??={};
  const incognito=location.search==='?private';
  const prefs={mode:'single',width:'standard',scale:100,pauseUntil:0,autoNotify:false};
  const slow=location.search==='?slow';
  const pausedChat=location.search==='?pausedChat';
  const tab={...prefs,noStore:pausedChat,state:pausedChat?'ready':slow?'start':'split',canSave:!incognito,canWide:!incognito};
  const tasks=['running','done','done','done','failed','ask','lost'].map((state,i)=>({
    uid:'id'+i,channel:i<5?'a':'b'+i,ordinal:7-i,state,stamp:50-i,deferred:i===3,
    title:i<5?'Moon phases':'<img src="unsafe">',question:'Question '+i,started:Date.now()-180000
  }));
  window.calls=[];
  window.close=()=>window.calls.push('close');
  window.finish=()=>{tasks[0].state='done';window.signal()};
  chrome.runtime={
    connect:()=>({onMessage:{addListener:f=>window.signal=f}}),
    sendMessage:async msg=>{
      window.calls.push(msg);
      if(msg.op==='status')return pausedChat?null:prefs;
      if(slow&&msg.op==='activity')await new Promise(done=>window.finishList=done);
      if(msg.op==='preferences')return Object.assign(prefs,msg.patch);
      if(msg.action==='return'||msg.action==='open')return {ok:true};
      const target=tasks.find(x=>x.uid===msg.uid);
      if(msg.action==='ring')target.ring=msg.ring;
      if(msg.action==='recheck')target.state='running';
      return {ok:true,tasks:tasks.filter(x=>!x.seen),back:'Back to previous position'};
    }
  };
  chrome.permissions={contains:async()=>false,request:async()=>{window.calls.push('permission');return false}};
  chrome.tabs={query:async()=>[{id:12,incognito}],sendMessage:async(id,msg)=>{
    if(!msg.from)return {...tab,token:tab.token=String(Number(tab.token||0)+1)};
    if(msg.token!==tab.token||msg.from!==tab.state)return {changed:false};
    window.calls.push(msg);
    Object.assign(tab,msg.patch.reset?prefs:msg.patch);
    return {changed:true};
  }};
}
async function check(browser,locale,colorScheme,reducedMotion,width){
  const page=await browser.newPage({locale,colorScheme,reducedMotion,viewport:{width,height:600},offline:true});
  const errors=[],ui=s=>page.locator(s),click=s=>ui(s).click();
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(3000);
  async function bounds(){
    const box=await ui('body').evaluate(b=>[b.scrollWidth,b.offsetHeight,b.scrollHeight]);
    assert(box[0]<=Math.min(width,800)&&box[1]<=600&&box[2]<=600,'Overflow '+box);
    for(const button of await ui('button:visible').all())assert(await button.getAttribute('aria-label')||await button.innerText());
  }
  try{
    await page.addInitScript(fixture);
    const url=pathToFileURL(resolve(__dirname,'../extension/popup.html')).href;
    await page.goto(url);
    await ui('[data-group]').waitFor();await bounds();
    assert.equal(await ui('#activity img,[data-ring]').count(),0);
    await click('#larger');assert.equal(await ui('#percent').innerText(),'110%');
    const selection=()=>ui('.segment').first().evaluate(el=>{
      const pill=getComputedStyle(el,'::before');
      return [new DOMMatrix(pill.transform).m41,parseFloat(pill.width),pill.transitionDuration];
    });
    const [left,step,duration]=await selection();
    assert.equal(left,0);assert.equal(duration,reducedMotion==='reduce'?'0s':'0.22s');
    await click('[value=continuous]');
    await page.waitForFunction(()=>document.querySelector('[value=continuous]').checked);
    await ui('.segment').first().evaluate(async el=>{
      getComputedStyle(el,'::before').transform;
      await Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})));
    });
    assert.ok(Math.abs((await selection())[0]-step)<1);
    await click('[value=wide]');
    await click('#restore');assert.equal(await ui('#percent').innerText(),'100%');
    await click('#more');await bounds();
    await click('#noStore');assert(await ui('#noStore').isChecked());
    await click('#eraseChat');await bounds();
    assert(await ui('#clear').isDisabled());
    await click('[value=drafts]');await page.keyboard.press('Escape');
    await click('#eraseChat');assert(await ui('#clear').isDisabled());
    await click('[value=reading]');await click('#clear');
    assert.deepEqual(await page.evaluate(()=>calls.filter(x=>x.patch?.clear).map(x=>x.patch.clear)),['reading']);
    await click('[data-time="-1"]');await click('#resumeAlerts');
    await click('[data-group]');await bounds();
    if(reducedMotion==='reduce')assert(!await page.evaluate(()=>document.getAnimations().length));
    await click('[data-ring=id0]');await ui('#permissionFix').waitFor();
    assert.equal(await ui('[data-ring]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.evaluate(()=>calls.filter(x=>x==='permission').length),0);
    await click('#permissionFix');
    assert.equal(await page.evaluate(()=>calls.filter(x=>x==='permission').length),1);
    assert.equal(await ui('#readAll,#undoRead,[data-seen]').count(),0);
    assert.equal(await ui('.done [data-uid]').count(),3);
    await ui('[data-ring]').focus();await page.evaluate(()=>window.finish());
    await ui('[data-uid=id0]:focus').waitFor();
    assert.equal(await ui('[data-ring]').count(),0);
    await page.keyboard.press('Escape');await ui('[data-group]:focus').waitFor();
    await click('[data-recheck=id6]');await ui('[data-ring=id6]').waitFor();
    await click('[data-uid=id6]');
    assert.deepEqual(await page.evaluate(()=>calls.slice(-2)),[{op:'activity',action:'open',uid:'id6'},'close']);
    await click('#return');
    assert.deepEqual(await page.evaluate(()=>calls.slice(-2)),[{op:'activity',action:'return'},'close']);
    await page.goto(url+'?slow');
    await page.waitForFunction(()=>document.body.dataset.state==='start'&&!!window.finishList);
    assert.ok(await ui('#controls').isVisible(),'A pending activity list must not hide global preferences');
    await click('#larger');assert.equal(await ui('#percent').innerText(),'110%');
    await page.evaluate(()=>window.finishList());await ui('[data-group]').waitFor();
    assert.equal(await ui('#percent').innerText(),'110%');await bounds();
    await page.goto(url+'?pausedChat');
    await page.waitForFunction(()=>document.body.dataset.state==='ready');
    await click('#more');
    assert.equal(await ui('#noStore').isChecked(),true,'Chat saving is independent of layout availability');
    await click('#noStore');
    await page.waitForFunction(()=>calls.some(x=>x.patch?.noStore===false));
    assert.equal(await ui('#noStore').isChecked(),false);
    await page.goto(url+'?private');
    await ui('#larger').waitFor();
    assert.deepEqual(await page.evaluate(()=>calls),[],'Private windows must not read regular activity or preferences');
    assert.equal(await ui('#activity:visible,#widthRow:visible,#more:visible').count(),0);
    await click('#larger');
    assert.equal(await ui('#percent').innerText(),'110%');
    assert.deepEqual(errors,[]);
  }finally{await page.close()}
}
async function run(){
  const browser=await chromium.launch({headless:true,executablePath:browserPath()});
  try{
    await check(browser,'zh-CN','light','no-preference',368);
    await check(browser,'en-US','dark','reduce',320);
    console.log('PASS · popup layout, clear scope, grouped answers, alerts and live keyboard focus');
  }finally{await browser.close()}
}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1});
module.exports=run;
