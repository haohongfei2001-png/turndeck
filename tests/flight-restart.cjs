// I126. Two separate Chromium processes, one disposable offline profile.
// The site fixture never replays a POST. Only this test can supply a reply.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const {fixture}=require('./groups.cjs');
const enter=require('./enter.cjs');
const browserPath=require('../scripts/browser-path.cjs');
const extension=path.resolve(__dirname,'../extension');
const prefix='https://chatgpt.com/c/td-flight-restart-';
const cases=['absent','waiting','complete','paused'];
const original=name=>'甲稿-'+name,other=name=>'乙稿-'+name;

async function visit(ctx,name,snapshot='absent'){
  const page=await ctx.newPage();
  page.setDefaultTimeout(10000);
  if(snapshot!=='absent')await page.addInitScript(({text,complete})=>{
    document.addEventListener('DOMContentLoaded',()=>{
      append('user',text);
      if(complete)append('assistant','本次回答已完成');
    },{once:true});
  },{text:original(name),complete:snapshot==='complete'});
  await page.goto(prefix+name);
  const root=page.locator('#turndeck-root'),draft=root.locator('textarea').first();
  await enter(root.locator('.entry'));await draft.waitFor();
  const review=root.locator('.check-delivery');
  const untouched=async text=>{
    assert.deepEqual(await page.evaluate(()=>fixture.sent),[],name+' must never replay or submit a rejected Enter');
    assert.equal(await page.evaluate(()=>readText()),'',name+' must leave the original composer untouched');
    assert.equal(await draft.inputValue(),text);
  };
  const reviewOnly=async text=>{
    await draft.press('Enter');
    await page.waitForFunction(()=>fixture.sent.length||
      document.querySelector('#turndeck-root')?.shadowRoot.querySelector('.check-delivery'));
    await untouched(text);
    await review.waitFor();
  };
  const submit=async text=>{
    await untouched(text);
    await draft.press('Enter');
    await page.waitForFunction(()=>fixture.pending);
    await page.evaluate(()=>fixture.finish());
    await page.waitForTimeout(250);
    assert.deepEqual(await page.evaluate(()=>fixture.sent),[text]);
  };
  return {page,draft,root,review,untouched,reviewOnly,submit};
}
// Hold the worker response at the reservation boundary. The renderer must
// recheck the actual destination and action before it can click anything.
async function interrupted(ctx,worker,mode){
  const {page,draft,submit}=await visit(ctx,mode),text=original(mode);
  await draft.fill(text);
  await worker.evaluate(mode=>{
    const disk=mode==='quota',area=disk?chrome.storage.local:chrome.storage.session,write=area.set;
    globalThis.armStarted=false;
    area.set=async function(patch,...rest){
      if(Object.keys(patch).some(k=>disk?k.endsWith('.flight'):k.startsWith('flight.'))){
        area.set=write;
        globalThis.armStarted=true;
        if(disk||mode==='reject')throw Error('storage denied');
        await new Promise(resolve=>globalThis.resumeArm=resolve);
      }
      return write.call(this,patch,...rest);
    };
  },mode);
  await draft.press('Enter');
  for(let i=0;i<100&&!await worker.evaluate(()=>globalThis.armStarted);i++)await page.waitForTimeout(40);
  assert.equal(await worker.evaluate(()=>globalThis.armStarted),true);
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  if(mode==='offline')await page.evaluate(()=>dispatchEvent(new Event('offline')));
  if(mode==='reroute')await page.evaluate(()=>document.querySelector('form').setAttribute('data-project-shared','true'));
  if(mode==='stop')await page.evaluate(()=>{
    send.disabled=true;send.dataset.testid='stop-button';send.ariaLabel='停止生成';
  });
  if(!['reject','quota'].includes(mode))await worker.evaluate(()=>globalThis.resumeArm());
  await page.waitForTimeout(850);
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  if(mode!=='reroute')assert.equal(await draft.inputValue(),text);
  assert.equal(await worker.evaluate(async text=>{
    const rows=await chrome.storage.local.get(null);
    return !(await chrome.storage.session.getKeys()).some(k=>k.startsWith('flight.'))&&
      !Object.keys(rows).some(k=>k.endsWith('.flight'))&&Object.values(rows).some(v=>v?.items?.includes(text));
  },text),true,mode+' must keep the draft and release both reservations');
  if(mode!=='reroute'&&mode!=='stop')await submit(text);
  await page.close();
  console.log('PASS · I126 interrupted before click · '+mode);
}
async function prepare(ctx,worker,name){
  const peer=await visit(ctx,name),owner=await visit(ctx,name);
  await peer.draft.fill(other(name));
  await owner.page.evaluate(echo=>{
    document.querySelector('form').onsubmit=event=>{
      event.preventDefault();
      const text=readText();fixture.sent.push(text);editor.replaceChildren();send.disabled=true;
      if(echo)append('user',text);
    };
  },name==='waiting'||name==='complete');
  await owner.draft.fill(original(name));
  let options;
  if(name==='paused'){
    const stored=()=>worker.evaluate(async text=>Object.values(await chrome.storage.local.get(null))
      .some(row=>row.items?.includes(text)),original(name));
    for(let i=0;i<100&&!await stored();i++)await owner.page.waitForTimeout(40);
    assert.ok(await stored());
    options=await ctx.newPage();await options.goto(new URL('options.html',worker.url()).href);
    await options.waitForFunction(()=>document.querySelector('#save')?.disabled===false);
    await options.locator('#save').uncheck();
    await owner.page.waitForFunction(()=>/已关闭|Saving off/.test(
      document.querySelector('#turndeck-root').shadowRoot.querySelector('textarea').title));
  }
  await owner.draft.press('Enter');
  await owner.page.waitForFunction(()=>fixture.sent.length===1);
  assert.deepEqual(await owner.page.evaluate(()=>fixture.sent),[original(name)]);
  await owner.page.close();
  await peer.untouched(other(name));
  await peer.page.close();
  await verifyDisk(worker,name);
  if(options){
    assert.equal(await worker.evaluate(async text=>{
      const rows=await chrome.storage.local.get(null);
      const key=Object.keys(rows).find(k=>rows[k]?.items?.includes(text));
      return Object.hasOwn(rows,key.split('.').slice(0,2).join('.')+'.flight');
    },original(name)),false,'paused submission may only mark its existing copy pending');
    await options.locator('#save').check();await options.waitForFunction(()=>!document.querySelector('#save').disabled);
    await options.close();
  }
}
async function verifyDisk(worker,name){
  // A fresh process must recover two independent groups, only one pending.
  for(let i=0;i<100;i++){
    if(await worker.evaluate(async ([a,b])=>{
      const rows=Object.entries(await chrome.storage.local.get(null))
        .filter(([k])=>k.startsWith('draft.')).map(([,row])=>row);
      const match=text=>rows.find(row=>row.items?.includes(text));
      const owner=match(a),peer=match(b);
      return !!owner&&!!peer&&owner!==peer&&owner.pending?.includes(owner.items.indexOf(a))&&
        !peer.pending?.includes(peer.items.indexOf(b));
    },[original(name),other(name)]))return;
    await new Promise(done=>setTimeout(done,60));
  }
  assert.fail(name+' missing independent owner/peer records or incorrect pending flags');
}
async function recover(ctx,worker,name){
  await verifyDisk(worker,name);
  // Leases are new after restart. Never assume which group gets claimed first.
  const snapshot=name==='complete'?'complete':'absent';
  const pages=[await visit(ctx,name,snapshot),await visit(ctx,name,snapshot)];
  const values=await Promise.all(pages.map(p=>p.draft.inputValue()));
  assert.deepEqual([...values].sort(),[original(name),other(name)].sort());
  const owner=pages[values.indexOf(original(name))],peer=pages[values.indexOf(other(name))];
  await owner.untouched(original(name));await peer.untouched(other(name));
  if(name==='absent'||name==='paused'){
    await owner.root.locator('.review-original').waitFor();
    await owner.untouched(original(name));
    await owner.reviewOnly(original(name));
    assert.match(await owner.review.innerText(),/核对原对话|Check original chat/);
    const unlock=peer.root.locator('.flight-review').filter({hasText:/解除占用|Unlock/});
    await unlock.waitFor();await peer.untouched(other(name));
    // Even a third, initially empty group must see the same unresolved send.
    const blank=await visit(ctx,name);
    await blank.untouched('');
    await blank.draft.fill('丙稿');await blank.draft.press('Enter');await blank.page.waitForTimeout(300);
    await blank.root.locator('.flight-review').filter({hasText:/解除占用|Unlock/}).waitFor();
    await blank.untouched('丙稿');await blank.page.close();
    const separate=await visit(ctx,'different');
    await separate.untouched('');
    await separate.draft.fill('另一条对话');await separate.submit('另一条对话');
    await separate.page.close();
    await peer.untouched(other(name));
    await unlock.click();
    await peer.root.locator('.status').filter({hasText:/已解除占用|Unlocked/}).waitFor({state:'attached'});
    await peer.untouched(other(name));
  }else if(name==='waiting'){
    // The origin saw a message ID before shutdown, but the reopened peer
    // still has the old, apparently idle tail. Its first Enter must fail.
    await peer.draft.press('Enter');await peer.page.waitForTimeout(400);
    await peer.untouched(other(name));
    await peer.page.evaluate(text=>{append('user',text)},original(name));
    await peer.page.waitForTimeout(350);
    for(let i=0;i<2;i++){
      await peer.draft.press('Enter');await peer.page.waitForTimeout(350);
      await peer.untouched(other(name));assert.equal(await peer.review.count(),0);
    }
    await peer.page.evaluate(()=>append('assistant','本次回答已完成'));
    await peer.page.waitForTimeout(450);
    await peer.untouched(other(name));
  }
  // On a completed snapshot, the first intentional Enter must work directly.
  await peer.submit(other(name));
  await owner.untouched(original(name));
  await peer.page.close();await owner.page.close();
  console.log('PASS · I126 full browser restart · '+name);
}
async function run(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-flight-restart-'));
  try{
    for(const phase of [prepare,recover]){
      const ctx=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,
        executablePath:browserPath(),locale:'zh-CN',viewport:{width:1440,height:900},
        args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
      try{
        await ctx.route('**/*',route=>route.request().url().startsWith('chrome-extension://')?route.continue():
          route.request().isNavigationRequest()&&route.request().url().startsWith(prefix)?
          route.fulfill({contentType:'text/html; charset=utf-8',body:fixture}):route.abort());
        const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
        if(phase===prepare){
          await worker.evaluate(()=>chrome.storage.session.set({testBeforeRestart:true}));
          for(const mode of ['reject','quota','offline','reroute','stop'])await interrupted(ctx,worker,mode);
        }
        else assert.equal(await worker.evaluate(async()=>(await chrome.storage.session.get('testBeforeRestart')).testBeforeRestart),undefined);
        for(const name of cases)await phase(ctx,worker,name);
      }finally{await ctx.close()}
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1});
