// node tests/draft-writes.cjs /path/to/previous/extension
// Only the disposable copy, profile, local account and offline fixture are used.
// Count Chrome API submissions, change events and quota, never disk writes.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('playwright'),{fixture}=require('./groups.cjs');
const current=path.resolve(__dirname,'../extension'),previous=process.argv[2];
const url='https://chatgpt.com/c/td-draft-writes';
const initial='乙',edits='0123456789'.repeat(4).slice(0,-1)+'末',final=initial+edits;

// Called inside the real worker. Follow every draft key, including a long
// sibling that might be physically separate or move to another key.
async function observe({stable,initial,final}){
  const local=chrome.storage.local,write=local.set,encoder=new TextEncoder();
  const stats={messages:0,payloadBytes:0,bodiesContainingA:0,setCalls:0,submittedBytes:0,setsContainingA:0,changeEvents:0,
    changedKeys:0,changesContainingA:0};
  const draft=key=>key.startsWith('draft.');
  const read=async()=>{
    const keys=(await local.getKeys()).filter(draft),data=await local.get(keys);
    const items=Object.values(data).flatMap(r=>r.items.map((text,i)=>({
      text,expires:r.expires[i],id:r.ids[i],pending:r.pending?.includes(i)
    })));
    return {items,bytes:await local.getBytesInUse(keys)};
  };
  const before=await read(),a=before.items.find(x=>x.text===stable);
  if(!a||!before.items.some(x=>x.text===initial))throw Error('Incomplete baseline');
  let done;
  const finished=new Promise(resolve=>{done=resolve});
  function measure(data,...args){
    const json=JSON.stringify(data);
    if(Object.keys(data).some(draft)||json.includes(stable)){
      stats.setCalls++;
      stats.submittedBytes+=encoder.encode(json).byteLength;
      if(json.includes(stable))stats.setsContainingA++;
    }
    return write.call(this,data,...args);
  }
  function changed(changes){
    if(!Object.keys(changes).some(draft))return;
    stats.changeEvents++;
    for(const [key,{oldValue:old,newValue:row}] of Object.entries(changes)){
      if(!draft(key))continue;
      if(JSON.stringify(old)!==JSON.stringify(row))stats.changedKeys++;
      if(row?.items?.includes(stable))stats.changesContainingA++;
      if(row?.items?.includes(final))done();
    }
  }
  function observeMessage(message){
    if(message?.op!=='save')return;
    stats.messages++;
    stats.payloadBytes+=encoder.encode(JSON.stringify(message)).byteLength;
    if(message.items.includes(stable))stats.bodiesContainingA++;
  }
  chrome.runtime.onMessage.addListener(observeMessage);
  local.set=measure;
  if(local.set!==measure)throw Error('Cannot observe storage.set calls');
  local.onChanged.addListener(changed);
  globalThis.draftProbe=async()=>{
    await finished;
    chrome.runtime.onMessage.removeListener(observeMessage);
    local.onChanged.removeListener(changed);local.set=write;
    const after=await read(),copy=after.items.filter(x=>x.text===stable);
    return {...stats,quotaDeltaBytes:after.bytes-before.bytes,
      stableUnchanged:copy.length===1&&JSON.stringify(copy[0])===JSON.stringify(a),
      stored:after.items.filter(x=>x.text===final).length===1};
  };
}

// A browser restart may retain the previous service worker even after the
// files changed in place. Check the functions executing in that worker, not
// just its extension ID, version or the file served by the extension URL.
async function installed(ctx,env,build,extension){
  const matches=w=>w.url().startsWith('chrome-extension://')&&w.url().endsWith('/session.js');
  let worker=ctx.serviceWorkers().find(matches)||await ctx.waitForEvent('serviceworker',{predicate:matches,timeout:15000});
  const id=await worker.evaluate(()=>chrome.runtime.id);
  env.id??=id;assert.equal(id,env.id);
  if(build!==env.active){
    const manager=await ctx.newPage();
    await manager.goto('chrome://extensions/');
    const mode=manager.locator('extensions-toolbar #devMode,developer-mode-switch #dev-switch:visible');
    await mode.waitFor();
    if(!await mode.evaluate(n=>n.checked))await mode.click();
    assert.ok(await mode.evaluate(n=>n.checked));
    await manager.close();
    // Only the disposable copy changes. Reload it in place as a same-version
    // unpacked update, before any chat page or content script is opened.
    const staged=path.join(env.dir,'staged');
    fs.cpSync(fs.realpathSync(build),staged,{recursive:true});
    fs.renameSync(extension,path.join(env.dir,'retired-'+env.revision++));
    fs.renameSync(staged,extension);
    const prior=worker,next=ctx.waitForEvent('serviceworker',{
      predicate:w=>w!==prior&&w.url()===prior.url(),timeout:45000
    });
    next.catch(()=>{});
    await prior.evaluate(()=>{setTimeout(()=>chrome.runtime.reload(),50)});
    worker=await next;
    env.active=build;
  }
  const expected=fs.readFileSync(path.join(build,'session.js'),'utf8');
  const running=await worker.evaluate(()=>({
    id:chrome.runtime.id,
    functions:['project','commitGroup','joinGroup','writeGroup','durable'].map(name=>
      [name,typeof globalThis[name]==='function'?Function.prototype.toString.call(globalThis[name]):null])
  }));
  assert.equal(running.id,env.id);
  for(const [name,source] of running.functions){
    const defined=expected.includes('function '+name+'(');
    assert.ok(defined?source&&expected.includes(source):!source,'Wrong running worker for '+name+' in '+build);
  }
  console.log('Verified running worker · '+(build===previous?'previous':'current')+' · '+id);
  return worker;
}
async function visit(env,build,action){
  const {dir}=env,extension=path.join(dir,'live');
  if(!env.active){
    fs.cpSync(fs.realpathSync(build),extension,{recursive:true});
    env.active=build;env.revision=0;
  }
  const ctx=await chromium.launchPersistentContext(path.join(dir,'profile'),{
    channel:'chromium',headless:true,locale:'zh-CN',executablePath:process.env.CHROMIUM_PATH,
    viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],
    args:['--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    await ctx.route('https://**/*',r=>r.request().url()===url&&r.request().isNavigationRequest()?
      r.fulfill({contentType:'text/html; charset=utf-8',body:fixture}):r.abort());
    const worker=await installed(ctx,env,build,extension);
    const page=await ctx.newPage();page.setDefaultTimeout(12000);
    await page.goto(url);
    const root=page.locator('#turndeck-root'),fields=root.locator('.draft textarea');
    await require('./enter.cjs')(root.locator('.entry'));
    await fields.first().waitFor();
    const values=()=>fields.evaluateAll(ns=>ns.map(n=>n.value));
    const saved=async(text,pending=false)=>{
      for(let i=0;i<100;i++){
        if(await worker.evaluate(async({text,pending})=>Object.entries(await chrome.storage.local.get(null))
          .some(([k,r])=>k.startsWith('draft.')&&r?.items?.some((t,i)=>t===text&&(!pending||r.pending?.includes(i)))),
          {text,pending}))return;
        await page.waitForTimeout(50);
      }
      assert.fail('Expected stored text of length '+text.length+', pending='+pending);
    };
    const review=async field=>{
      await field.scrollIntoViewIfNeeded();await field.press('Enter');
      await root.locator('.check-delivery').waitFor();
      assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
    };
    return await action({ctx,worker,page,root,fields,values,saved,review});
  }finally{await ctx.close()}
}
async function clearCheck(worker){
  const clean=await worker.evaluate(async()=>[await chrome.storage.local.get(null),
    await chrome.storage.session.get(null)].every(data=>!Object.keys(data).some(k=>k.startsWith('draft.'))&&
      !JSON.stringify(data).includes('甲'.repeat(100))&&!JSON.stringify(data).includes('乙0123456789')));
  assert.ok(clean,'Cleared draft content persisted');
}

async function check(env,length){
  const stable='甲'.repeat(length),rollback=length===20000&&!!previous;
  if(rollback)await visit(env,previous,async({page,root,fields,saved})=>{
    await fields.first().fill(stable);await root.locator('[data-td-add]').click();
    await fields.last().fill('旧乙');await saved('旧乙');
    // The original package is closed after a click with no website receipt.
    await page.evaluate(()=>{document.querySelector('form').onsubmit=e=>{
      e.preventDefault();fixture.sent.push(readText());editor.replaceChildren();send.disabled=true;
    }});
    await fields.first().scrollIntoViewIfNeeded();await fields.first().press('Enter');
    await page.waitForFunction(()=>fixture.sent.length===1);
    assert.ok(await page.evaluate(text=>fixture.sent[0]===text,stable));
    await saved(stable,true);
  });
  const stats=await visit(env,current,async({worker,page,fields,root,saved,values,review})=>{
    if(rollback){
      await fields.nth(1).waitFor();assert.deepEqual(await values(),[stable,'旧乙']);
      await review(fields.first());
    }else{
      await fields.first().fill(stable);await root.locator('[data-td-add]').click();
    }
    await fields.last().fill(initial);await saved(initial);
    await worker.evaluate(observe,{stable,initial,final});
    await fields.last().pressSequentially(edits.slice(0,-1),{delay:32});
    await page.keyboard.insertText(edits.slice(-1));
    await page.close();
    const stats=await worker.evaluate(()=>Promise.race([globalThis.draftProbe(),
      new Promise((_,reject)=>setTimeout(()=>reject(Error('Last edit lost on close')),10000))]));
    assert.ok(stats.setCalls&&stats.submittedBytes&&stats.changeEvents&&stats.changedKeys);
    assert.ok(stats.stored&&stats.stableUnchanged);
    assert.ok(stats.messages>=edits.length&&stats.payloadBytes);
    assert.equal(stats.bodiesContainingA,0,'Unedited sibling text crossed the extension boundary');
    if(length===20000){
      assert.equal(stats.setsContainingA,0,'Unedited long draft was resubmitted');
      assert.equal(stats.changesContainingA,0);
    }
    return stats;
  });
  await visit(env,current,async({fields,values,review,page})=>{
    await fields.nth(1).waitFor();assert.deepEqual(await values(),[stable,final]);
    if(rollback)await review(fields.first());
    assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  });
  console.log(JSON.stringify({stableChars:length,edits:edits.length,...stats,recoveredAfterRestart:true,physicalWrites:null}));
  if(!rollback)return;
  await visit(env,previous,async({ctx,page,worker,fields,root,values,review})=>{
    // Older readers offer two ordinary recovery groups. A reader that
    // understands the layout may present both drafts together.
    const seen=[];
    for(let n=0;n<2;n++){
      const group=await values();
      seen.push(...group);
      if(group.includes(stable))await review(fields.nth(group.indexOf(stable)));
      if(seen.length===2)break;
      if(!n){
        await root.locator('.more').click();await root.locator('.recover-group').click();
        await page.waitForFunction(old=>document.querySelector('#turndeck-root').shadowRoot
          .querySelector('.draft textarea')?.value===old,group[0]===stable?final:stable);
      }
    }
    assert.deepEqual(seen.sort(),[stable,final].sort());
    assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
    const options=await ctx.newPage();await options.goto(new URL('options.html',worker.url()).href);
    // Exercise the actual rollback UI in this disposable profile. Version
    // 10 has one native confirmation. Version 11 lets us clear drafts alone.
    if(await options.evaluate(()=>chrome.runtime.getManifest().version_name==='10')){
      const confirm=options.waitForEvent('dialog',{timeout:5000});
      const click=options.click('#clear');
      const dialog=await confirm;
      assert.equal(dialog.type(),'confirm');
      assert.match(dialog.message(),/清除此浏览器中所有账号的 Turndeck 恢复数据|Clear Turndeck recovery data for all accounts/);
      await dialog.accept();await click;
      await options.locator('output[data-cleared]').waitFor();
    }else{
      await options.click('#clear');await options.check('#eraseDrafts');await options.click('#confirm');
    }
    await options.waitForFunction(()=>!document.querySelector('#save').disabled);
    await clearCheck(worker);
  });
  await visit(env,current,async({worker,values,page})=>{
    await clearCheck(worker);assert.deepEqual(await values(),['']);
    assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  });
  console.log('PASS · same-ID upgrade, pending draft review, rollback retrieval and clear, clean re-upgrade');
}
async function run(){
  for(const length of [20,20000]){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-draft-writes-'));
    try{await check({dir},length)}
    finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
  }
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
