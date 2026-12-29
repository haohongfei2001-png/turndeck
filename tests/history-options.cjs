'use strict';
// Real settings UI with an isolated, synthetic worker. Exercise consent and
// the uncertainty of a lost acknowledgement independently of IndexedDB.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const options=pathToFileURL(path.resolve(__dirname,'../extension/options.html')).href;
async function check(browser,locale){
  const page=await browser.newPage({locale,viewport:{width:390,height:760},
    colorScheme:locale==='en-US'?'dark':'light',offline:true,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(4500);
  await page.addInitScript(()=>{
    const prefs={epoch:'drafts',split:true,startMode:'last',position:'last',mode:'single',
      width:'standard',scale:100,enter:'send',draftLimit:3,rememberReading:true,enabled:true,
      autoNotify:false,attention:true,titles:false,pauseUntil:0,canSaveHistory:true};
    let seq=0;
    window.localAnswers={ok:true,mode:'session',limit:128*1024**2,used:0,count:0,historyEpoch:'initial'};
    window.messages=[];
    globalThis.chrome??={};
    chrome.extension={inIncognitoContext:location.search==='?private'};
    chrome.runtime={sendMessage:async message=>{
      messages.push(message);
      const {op,action,historyEpoch,mode,limit,category,includeHistory}=message;
      if(op==='status')return {...prefs};
      if(op==='history'&&action==='status')return {...localAnswers};
      if(op==='preferences'){Object.assign(prefs,message.patch);return {...prefs}}
      if(op==='clear'){
        if(message.epoch!==prefs.epoch)return null;
        if(category!=='history')prefs.epoch='drafts-'+(++seq);
        if(category!=='history'&&!includeHistory)return {...prefs};
        if(historyEpoch!==localAnswers.historyEpoch)return null;
        Object.assign(localAnswers,{used:0,count:0,historyEpoch:'cleared-'+(++seq)});
        return {...prefs,historyCleared:true};
      }
      if(op!=='history'||action!=='configure'||!message.confirmed||
        historyEpoch!==localAnswers.historyEpoch||mode==='limited'&&localAnswers.used>limit&&!message.allowTrim)return null;
      Object.assign(localAnswers,{mode,limit,historyEpoch:'rev-'+(++seq)});
      if(mode==='limited'&&localAnswers.used>limit)Object.assign(localAnswers,{used:limit,count:1});
      return window.lostAck?null:{...localAnswers};
    }};
  });
  const click=id=>page.click('#'+id);
  const choose=mode=>page.locator('input[name=retentionMode][value='+mode+']').check();
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
    (!dialog.open||dialog.scrollWidth<=dialog.clientWidth+1));
  const lastWrite=()=>page.evaluate(()=>messages.findLast(m=>m.action==='configure'||m.op==='clear'));
  try{
    await page.goto(options);
    await page.waitForSelector('#historySettings:enabled');
    assert.equal(await lastWrite(),undefined,'Upgrading with draft and position recovery enabled cannot grant history consent');
    await click('historySettings');assert.ok(await page.isChecked('input[value=session]'));
    assert.ok(await page.isDisabled('#confirm'));await choose('limited');
    for(const width of [1280,390,320,240]){
      await page.setViewportSize({width,height:600});
      assert.ok(await fits(),'Overflow at '+width);
    }
    await page.keyboard.press('Escape');assert.equal(await lastWrite(),undefined);
    await click('historySettings');await choose('forever');
    assert.match(await page.innerText('#historyEffect'),/设备空间|device storage/);
    await click('confirm');await page.waitForSelector('#historySettings:enabled');
    assert.equal((await lastWrite()).mode,'forever');
    await page.evaluate(()=>{
      Object.assign(localAnswers,{used:96*1024**2,count:9});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(()=>document.querySelector('#historyHint').textContent.includes('96 MiB'));
    await click('historySettings');await choose('limited');await page.selectOption('#historyQuota','64');
    assert.match(await page.innerText('#historyEffect'),/无法撤销|permanently/);
    await click('cancel');assert.equal((await lastWrite()).mode,'forever');
    await click('historySettings');await choose('limited');await page.selectOption('#historyQuota','64');
    await click('confirm');await page.waitForSelector('#historySettings:enabled');
    assert.equal((await lastWrite()).allowTrim,true);
    assert.match(await page.innerText('#historyHint'),/64 MiB \/ 64 MiB/);
    await click('historySettings');await choose('session');await click('confirm');
    assert.equal(await page.evaluate(()=>localAnswers.count),1,'Pausing must not erase copies');
    await click('reset');await click('confirm');
    assert.equal(await page.evaluate(()=>localAnswers.mode),'session');
    await click('clear');await page.check('#eraseDrafts');await page.check('#eraseReading');await click('confirm');
    assert.equal((await lastWrite()).includeHistory,undefined);
    assert.equal(await page.evaluate(()=>localAnswers.count),1);
    await click('clear');await page.check('#eraseHistory');await click('confirm');
    assert.equal((await lastWrite()).category,'history');
    assert.equal(await page.evaluate(()=>localAnswers.count),0);
    await click('clear');await page.check('#eraseDrafts');await page.check('#eraseHistory');await click('confirm');
    assert.equal((await lastWrite()).category,'drafts');assert.equal((await lastWrite()).includeHistory,true);
    await page.evaluate(()=>{window.lostAck=true});
    await click('historySettings');await choose('forever');await click('confirm');
    await page.waitForSelector('#historyRetry');assert.ok(await page.isDisabled('#historySettings'));
    const sent=await page.evaluate(()=>messages.length);
    await click('historyRetry');await page.waitForSelector('#historySettings:enabled');
    assert.deepEqual(await page.evaluate(i=>messages.slice(i),sent),[{op:'history',action:'status'}]);
    await click('historySettings');await choose('limited');
    await page.evaluate(()=>{window.lostAck=false;localAnswers.historyEpoch='another-tab'});
    await click('confirm');await page.waitForSelector('#historyRetry');
    assert.equal(await page.evaluate(()=>localAnswers.mode),'forever');
    await page.goto(options+'?private');
    await page.waitForSelector('#reading:enabled');
    assert.ok(await page.isHidden('#historySettings'));
    assert.ok(!await page.evaluate(()=>messages.some(m=>m.op==='history')));
    assert.deepEqual(errors,[]);
    console.log('PASS · history settings',locale);
  }finally{await page.close()}
}
async function checkPopup(browser,locale){
  const popup=pathToFileURL(path.resolve(__dirname,'../extension/popup.html')).href;
  const page=await browser.newPage({locale,viewport:{width:locale==='zh-CN'?368:240,height:600},
    colorScheme:locale==='en-US'?'dark':'light',offline:true,serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(3500);
  await page.addInitScript(()=>{
    globalThis.chrome??={};
    const incognito=location.search==='?private';
    let token=0;
    window.calls=[];
    chrome.runtime={};
    chrome.tabs={query:async()=>[{id:1,incognito}],sendMessage:async(id,msg)=>{
      calls.push(msg);
      if(!msg.from)return {state:'ready',token:String(++token),noStore:true,canSave:true,
        canSaveHistory:location.search!=='?legacy'};
      if(window.lostAck)throw Error();
      if(window.busy)await new Promise(resolve=>{window.finish=resolve});
      return {changed:msg.token===String(token)&&msg.from==='ready'};
    }};
  });
  const click=id=>page.click('#'+id);
  const select=value=>page.check('#confirm input[value='+value+']');
  const sent=()=>page.evaluate(()=>calls.filter(m=>m.patch).map(m=>m.patch));
  try{
    await page.goto(popup);await click('more');await click('eraseChat');
    assert.ok(await page.isVisible('#historyChoice'),'Paused chats still allow removal');
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=600));
    await select('history');await page.keyboard.press('Escape');
    assert.deepEqual(await sent(),[]);
    const expected=[];
    for(const [choices,patch] of [
      [['history'],{clear:'history'}],
      [['drafts'],{clear:'drafts'}],
      [['reading'],{clear:'reading'}],
      [['drafts','reading'],{clear:'all'}],
      [['drafts','history'],{clear:'drafts',includeHistory:true}],
      [['reading','history'],{clear:'reading',includeHistory:true}],
      [['drafts','reading','history'],{clear:'all',includeHistory:true}]
    ]){
      await click('eraseChat');
      assert.ok(await page.isDisabled('#clear'));
      for(const value of choices)await select(value);
      await click('clear');await page.waitForSelector('#eraseChat');
      expected.push(patch);
      assert.deepEqual(await sent(),expected);
    }
    await click('eraseChat');await select('history');
    await page.evaluate(()=>{window.busy=true});await click('clear');
    await page.waitForFunction(()=>!!window.finish);
    assert.equal(await page.locator('#confirm :enabled').count(),0);
    await page.evaluate(()=>{window.busy=false;window.finish();window.lostAck=true});
    await click('eraseChat');await select('history');await click('clear');
    await page.waitForSelector('body[data-state=clearUnknown]');
    await click('next');await page.waitForSelector('#more');
    assert.deepEqual(await sent(),[...expected,{clear:'history'},{clear:'history'}],'A retry only reads the tab');
    await page.goto(popup+'?legacy');await click('more');await click('eraseChat');
    assert.ok(await page.isHidden('#historyChoice')&&await page.isDisabled('input[value=history]'));
    await page.goto(popup+'?private');await page.waitForSelector('body[data-state=ready]');
    assert.ok(await page.isHidden('#more'));
    assert.deepEqual(errors,[]);
    console.log('PASS · popup clear combinations',locale);
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:require('../scripts/browser-path.cjs')()});
  try{for(const locale of ['zh-CN','en-US']){await check(browser,locale);await checkPopup(browser,locale)}}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
