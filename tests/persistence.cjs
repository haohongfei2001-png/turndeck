// I90 and I96. Only synthetic drafts in a temporary, offline browser profile.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const fs=require('node:fs'),os=require('node:os');
const {fixture}=require('./groups.cjs');
const extension=path.resolve(__dirname,'../extension');
async function check(ctx,worker,phase){
  const groups=()=>worker.evaluate(async()=>{
    const area=chrome.storage.local,keys=(await area.getKeys()).filter(k=>k.startsWith('draft.'));
    return Object.values(await area.get(keys));
  });
  async function waitFor(predicate,message){
    for(let i=0;i<100;i++){
      if(await predicate())return;
      await new Promise(r=>setTimeout(r,60));
    }
    assert.fail(message);
  }
  const includes=async text=>(await groups()).some(row=>row.items.includes(text));
  const visit=async(name,account='test-account-A')=>{
    const page=await ctx.newPage();page.setDefaultTimeout(10000);
    if(phase==='restart'&&name==='send')await page.addInitScript(()=>{sessionStorage.lastQuestion='send-A'});
    await page.addInitScript(id=>document.addEventListener('DOMContentLoaded',()=>{
      document.documentElement.dataset.userId=id;
      const sent=sessionStorage.lastQuestion;
      if(sent){append('user',sent);append('assistant','Local answer')}
      document.querySelector('form').addEventListener('submit',()=>{
        if(fixture.sent.length)sessionStorage.lastQuestion=fixture.sent[0];
      });
    }),account);
    await page.goto('https://chatgpt.com/c/td-recovery-'+name);
    const root=page.locator('#turndeck-root'),drafts=root.locator('.draft textarea');
    const values=()=>drafts.evaluateAll(ns=>ns.map(n=>n.value));
    const open=async()=>{await require('./enter.cjs')(root.locator('.entry'));await drafts.first().waitFor()};
    const reload=async()=>{await page.reload();await open()};
    const add=async text=>{await root.locator('[data-td-add]').click();await drafts.last().fill(text)};
    await open();
    return {page,root,drafts,values,reload,add};
  };
  for(const send of [false,true]){
    const name=send?'send':'delete',a=name+'-A',b=name+'-B',c=name+'-C',long=b+'x'.repeat(4096);
    const {page,root,drafts,values,reload,add}=await visit(name);
    if(phase==='restart'){
      assert.deepEqual(await values(),[c+'!']);
      assert.equal(await root.locator('.turn').count(),send?4:3);
      await page.keyboard.press('Enter');await page.waitForTimeout(180);
      assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
      await page.close();
      continue;
    }
    await drafts.first().fill(a);await add(b);await add(c);
    await waitFor(()=>includes(c),'Initial healthy save');
    // Fill only this disposable test profile. Keep enough space for a receipt
    // flag and a small valid sibling edit, but not for the expanded second draft.
    await worker.evaluate(async()=>{
      const area=chrome.storage.local;
      const free=area.QUOTA_BYTES-await area.getBytesInUse(null);
      await area.set({filler:'x'.repeat(free-210)});
    });
    try{
      await drafts.nth(1).fill(long);
      await root.locator('.draft-state.failed').waitFor();
      assert.equal(await root.locator('.draft-state.failed').count(),1);
      assert.ok(await includes(a)&&!await includes(b)&&await includes(c));
      assert.doesNotMatch(await root.locator('.status').innerText(),/复制|Copy/i);
      assert.match(await drafts.nth(1).getAttribute('aria-description'),/可先复制此稿|can copy this draft/);
      await require('./enter.cjs').leave(root);
      const native=page.locator('#prompt-textarea');
      await native.fill('原生可用');assert.equal(await native.innerText(),'原生可用');
      await native.fill('');
      assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
      await require('./enter.cjs')(root.locator('.entry'));
      assert.deepEqual(await values(),[a,long,c]);
      assert.equal(await root.locator('.draft-state.failed').count(),1);
      const switchTo=async id=>page.evaluate(id=>{
        history.pushState({},'','/c/td-recovery-'+id);
        fixture.loadThread();
      },id);
      await switchTo('different');
      await waitFor(async()=>JSON.stringify(await values())==='[""]','Could not leave the quota case');
      await switchTo(name);
      await waitFor(async()=>(await values()).length===3,'Missing live draft after switching back');
      assert.deepEqual(await values(),[a,long,c]);
      assert.equal(await root.locator('.draft-state.failed').count(),1);
      assert.match(await drafts.nth(1).getAttribute('aria-description'),/未保存|Not saved/);
      if(send){
        await drafts.first().press('Enter');
        await page.waitForFunction(()=>fixture.sent.length===1);
        await page.evaluate(()=>fixture.finish());
      }else{
        await root.locator('.tools').first().hover();
        await root.locator('.remove').first().click();
      }
      await waitFor(async()=>JSON.stringify(await values())===JSON.stringify([long,c])&&!await includes(a),'A must disappear, B stays in the live editor');
      await drafts.last().fill(c+'!');
      await waitFor(()=>includes(c+'!'),'One failing draft blocked a healthy edit');
      assert.deepEqual(await page.evaluate(()=>fixture.sent),send?[a]:[]);
    }finally{await worker.evaluate(()=>chrome.storage.local.remove('filler'))}
    await reload();
    assert.deepEqual(await values(),[c+'!']);
    assert.equal(await root.locator('.turn').count(),send?4:3);
    await page.keyboard.press('Enter');await page.waitForTimeout(150);
    assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
    await page.close();
  }
  console.log('PASS · I90 quota, sibling edits, deletion and confirmed delivery with preserved native transcript, '+phase);
  if(phase==='reload')return;
  const {page,root,drafts,values,reload,add}=await visit('toggle');
  await drafts.first().fill('A-old');await add('C-unchanged');
  const other=await visit('toggle','test-account-B');
  await other.drafts.first().fill('other-account');
  await waitFor(()=>includes('other-account'),'Other account missing');
  const deadline=async()=>{const row=(await groups()).find(r=>r.items.includes('C-unchanged'));return row.expires[row.items.indexOf('C-unchanged')]};
  const before=await deadline();
  const options=await ctx.newPage();await options.goto(new URL('options.html',worker.url()).href);
  const switcher=options.locator('#save');
  const ready=()=>options.waitForFunction(()=>!document.querySelector('#save').disabled);
  await ready();
  await options.check('input[name=draftLimit][value="4"]');await ready();
  // At exactly the quota, the privacy setting must still be changeable.
  const remaining=await worker.evaluate(async()=>{
    const area=chrome.storage.local;
    const free=area.QUOTA_BYTES-await area.getBytesInUse(null);
    await area.set({filler:'x'.repeat(free-8)});
    return area.QUOTA_BYTES-await area.getBytesInUse(null);
  });
  try{
    assert.equal(remaining,0);
    await switcher.uncheck();await ready();
  }finally{await worker.evaluate(()=>chrome.storage.local.remove('filler'))}
  await waitFor(async()=>/已关闭|Saving off/.test(await drafts.first().getAttribute('title')),'Active tab did not receive privacy choice');
  assert.ok(await includes('other-account')&&await includes('A-old'));
  await drafts.first().fill('A-private');await add('B-private');
  await waitFor(async()=>!await includes('A-old'),'Old version was retained');
  assert.equal(await deadline(),before);
  await switcher.check();await ready();
  assert.ok(await options.locator('dialog').isHidden());
  await waitFor(async()=>/7/.test(await drafts.nth(1).getAttribute('title')),'Recovery did not resume');
  await drafts.first().fill('A-private!');await drafts.last().fill('B-private!');await add('D-new');
  await waitFor(()=>includes('D-new'),'New ordinary draft missing');
  assert.equal(await deadline(),before);
  assert.deepEqual(await values(),['A-private!','C-unchanged','B-private!','D-new']);
  const switchChat=async name=>page.evaluate(name=>{
    history.pushState({},'','/c/td-recovery-'+name);
    fixture.loadThread();
  },name);
  await switchChat('alternate');
  await waitFor(async()=>JSON.stringify(await values())==='[""]','Private drafts exposed in another chat');
  await switchChat('toggle');
  await waitFor(async()=>(await values()).length===4,'Document-local drafts missing on return');
  assert.deepEqual(await values(),['A-private!','C-unchanged','B-private!','D-new']);
  await drafts.nth(2).fill('B-private!!');
  await drafts.last().fill('D-new!');
  await waitFor(()=>includes('D-new!'),'Ordinary draft not saved after chat switch');
  const stores=await worker.evaluate(async()=>JSON.stringify([await chrome.storage.local.get(null),await chrome.storage.session.get(null)]));
  assert.doesNotMatch(stores,/A-private|B-private|A-old/);
  assert.ok(await includes('other-account'));
  await reload();
  // Wait for this ordinary read. The next case intentionally holds a read
  // open and must still be able to type in the provisional editor.
  await root.locator('.retry-read').waitFor({state:'detached'});
  assert.deepEqual(await values(),['C-unchanged','D-new!']);
  // Delay only the account metadata, after toggling has rotated the policy
  // epoch. The provisional editor must never replace the stored group.
  await worker.evaluate(()=>{
    const store=chrome.storage.local,get=store.get.bind(store);
    globalThis.resumeContext=()=>{store.get=get};
    store.get=async keys=>{
      if(typeof keys!=='string'||!keys.startsWith('reading.'))return get(keys);
      store.get=get;
      await new Promise(done=>globalThis.resumeContext=done);
      return get(keys);
    };
  });
  try{
    await other.reload();
    assert.deepEqual(await other.values(),['']);
    await other.drafts.first().fill('local-while-policy-pending');
  }finally{await worker.evaluate(()=>{globalThis.resumeContext();delete globalThis.resumeContext})}
  await waitFor(async()=>(await other.values()).length===2,'Delayed policy did not restore the original draft');
  assert.deepEqual(await other.values(),['local-while-policy-pending','other-account']);
  assert.equal(await includes('local-while-policy-pending'),false);
  await other.reload();
  await waitFor(async()=>JSON.stringify(await other.values())==='["other-account"]','Isolated account lost its saved draft');
  await options.click('#clear');
  assert.ok(await options.locator('#confirm').isDisabled());
  await options.check('#eraseDrafts');await options.click('#cancel');
  assert.ok(await includes('D-new!')&&await includes('other-account'));
  await options.click('#clear');
  assert.ok(await options.locator('#confirm').isDisabled());
  await options.check('#eraseDrafts');await options.check('#eraseReading');
  await options.click('#confirm');await ready();
  await other.drafts.first().fill('stale-writer');await other.reload();
  assert.deepEqual(await other.values(),['']);assert.equal((await groups()).length,0);
  await options.close();await page.close();await other.page.close();
  console.log('PASS · I96 live opt-out, old copies, separate accounts, no backfill, independent cancel/clear and late writes');
}
async function visitProfile(dir,phase){
  const ctx=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,locale:'zh-CN',
    executablePath:process.env.CHROMIUM_PATH,viewport:{width:1440,height:900},
    args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    await ctx.route('https://**/*',route=>route.request().url().startsWith('https://chatgpt.com/c/td-recovery-')?
      route.fulfill({contentType:'text/html; charset=utf-8',body:fixture}):route.abort());
    const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:10000});
    await check(ctx,worker,phase);
  }finally{await ctx.close()}
}
async function run(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-persistence-'));
  try{
    await visitProfile(dir,'reload');
    await visitProfile(dir,'restart');
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
