// Real install, real browser action and MV3 service worker. Only synthetic
// conversations in a disposable profile. Never request desktop permissions.
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fixture}=require('./groups.cjs');
const extension=path.resolve(__dirname,'../extension');
async function run(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-activity-'));
  let ctx;
  try{
    ctx=await chromium.launchPersistentContext(dir,{
      channel:'chromium',executablePath:require('../scripts/browser-path.cjs')(),headless:true,locale:'zh-CN',
      viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],
      args:['--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']
    });
    ctx.setDefaultTimeout(9000);
    const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
    const settings=ctx.pages()[0];
    await settings.goto(new URL('options.html',worker.url()).href);
    await settings.waitForSelector('[data-ready] #save');
    await ctx.route('https://chatgpt.com/**',r=>r.fulfill({contentType:'text/html;charset=utf-8',body:fixture}));
    const open=async id=>{
      const page=await ctx.newPage();
      await page.goto('https://chatgpt.com/c/preferences-'+id);
      await page.evaluate(id=>document.title='合成对话 '+id,id);
      const root=page.locator('#turndeck-root'),draft=root.locator('.draft textarea').first();
      await require('./enter.cjs')(root.locator('.entry'));await draft.waitFor();
      return {page,root,draft};
    };
    const popup=async page=>{
      await page.bringToFront();
      await settings.waitForFunction(()=>!chrome.extension.getViews({type:'popup'}).length);
      await settings.evaluate(()=>chrome.action.openPopup());
      await shown('body[data-state="split"]');
      const sizes=await settings.evaluate(()=>{
        const win=chrome.extension.getViews({type:'popup'})[0];
        return [win.innerWidth,win.innerHeight,win.document.documentElement.scrollWidth];
      });
      assert.ok(sizes[0]<=368&&sizes[1]<=600&&sizes[2]<=sizes[0],JSON.stringify(sizes));
    };
    const shown=selector=>settings.waitForFunction(s=>{
      const n=chrome.extension.getViews({type:'popup'})[0]?.document.querySelector(s);
      return n&&n.getBoundingClientRect().width>0;
    },selector);
    const click=async selector=>{
      await shown(selector);
      await settings.evaluate(s=>chrome.extension.getViews({type:'popup'})[0].document.querySelector(s).click(),selector);
    };
    const close=()=>settings.evaluate(()=>chrome.extension.getViews({type:'popup'})[0]?.close());
    const a=await open('one'),b=await open('two');
    await a.page.bringToFront();
    await a.root.locator('.turn').first().click();
    await a.page.locator('#scroll').evaluate(e=>e.scrollTop=470);
    await a.page.waitForTimeout(300);
    await popup(a.page);
    await click('#larger');
    await a.page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--td-zoom')==='1.1');
    await shown('main[aria-busy=false]');
    await click('input[value=continuous] + span');
    await a.page.waitForFunction(()=>document.querySelectorAll('[data-td-answer]').length===3);
    assert.equal(await b.page.locator('[data-td-answer]').count(),1,'An open second reader must not reflow');
    const globalOptions=()=>worker.evaluate(async()=>(await chrome.storage.local.get('readerOptions')).readerOptions);
    assert.equal((await globalOptions()).mode,'continuous');
    assert.equal((await globalOptions()).scale,110);
    await close();
    await b.page.reload();await b.draft.waitFor();
    await b.page.waitForFunction(()=>document.querySelectorAll('[data-td-answer]').length===3&&
      document.documentElement.style.getPropertyValue('--td-zoom')==='1.1');
    await popup(a.page);await shown('main[aria-busy=false]');await click('#restore');
    await a.page.waitForFunction(()=>document.querySelectorAll('[data-td-answer]').length===1&&
      !document.documentElement.style.getPropertyValue('--td-zoom'));
    await close();
    console.log('PASS · global popup layout, next open adoption, current view and reset');
    await settings.evaluate(()=>chrome.runtime.sendMessage({op:'preferences',patch:{enter:'newline'}}));
    await a.page.bringToFront();
    await a.draft.fill('第一行');await a.draft.press('Enter');
    assert.equal(await a.draft.inputValue(),'第一行\n');
    assert.deepEqual(await a.page.evaluate(()=>fixture.sent),[]);
    await a.draft.fill('明天继续校对这句话');
    await a.draft.evaluate(n=>n.setSelectionRange(2,6,'backward'));
    await a.page.locator('#scroll').evaluate(n=>n.scrollTop=380);
    await a.page.waitForTimeout(400);
    const submit=()=>{const editor=document.querySelector('#prompt-textarea');editor.textContent='跨页合成问题';
      editor.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('form').requestSubmit()};
    await b.page.evaluate(submit);
    await popup(a.page);await click('[data-ring]');
    await shown('[data-ring][aria-pressed=true]');await close();
    await b.page.evaluate(()=>fixture.finish());
    await a.root.locator('.activity-notice').waitFor();
    assert.equal(await a.page.evaluate(()=>document.visibilityState),'visible','Receiving an alert switched tabs');
    const preview=await worker.evaluate(async()=>JSON.stringify((await chrome.storage.session.get('activity.v1'))['activity.v1']));
    assert.doesNotMatch(preview,/跨页合成问题|明天继续|合成对话/);
    await popup(a.page);await click('.event.done [data-uid]');
    await b.page.waitForFunction(()=>!document.hidden&&document.getElementById('turndeck-root').shadowRoot.querySelectorAll('.turn')[3]?.getAttribute('aria-current')==='true');
    const c=await open('three');
    await b.page.bringToFront();
    await c.page.evaluate(submit);
    await popup(b.page);await shown('.event.running [data-uid]');await close();
    await c.page.evaluate(()=>fixture.finish());
    await popup(b.page);
    await shown('.event.done [data-uid]');
    await settings.waitForFunction(()=>[...chrome.extension.getViews({type:'popup'})[0].document.querySelectorAll('.event.done [data-uid]')]
      .some(el=>el.textContent.includes('three')));
    await settings.evaluate(()=>[...chrome.extension.getViews({type:'popup'})[0].document.querySelectorAll('.event.done [data-uid]')]
      .find(el=>el.textContent.includes('three')).click());
    await c.page.waitForFunction(()=>!document.hidden);
    await popup(c.page);await click('#return');
    await a.page.waitForFunction(()=>!document.hidden);
    await a.page.waitForFunction(()=>{const r=document.getElementById('turndeck-root').shadowRoot;return r.activeElement===r.querySelector('textarea')});
    assert.deepEqual(await a.draft.evaluate(n=>[n.value,n.selectionStart,n.selectionEnd,n.selectionDirection]),
      ['明天继续校对这句话',2,6,'backward']);
    assert.ok(Math.abs(await a.page.locator('#scroll').evaluate(n=>n.scrollTop)-380)<4);
    await a.page.keyboard.insertText('已复核');
    assert.equal(await a.draft.inputValue(),'明天已复核这句话');
    assert.deepEqual(await a.page.evaluate(()=>fixture.sent),[]);
    await c.page.close();
    console.log('PASS · two answers, one return, per-reply bell, private fallback, restore source, caret and next input');
    assert.equal(await a.root.locator('.later').count(),0);
    await a.page.reload();await a.draft.waitFor();
    await a.page.waitForFunction(()=>document.getElementById('turndeck-root').shadowRoot.querySelector('textarea')?.value==='明天已复核这句话');
    console.log('PASS · reload after a cross-tab round trip');
    // Scope and expiry are tested with actual tab leases, not only the
    // in-memory store. Never include private data in test failure logs.
    const storage=async()=>JSON.stringify(await worker.evaluate(()=>chrome.storage.local.get(null)));
    const wait=()=>a.page.waitForTimeout(450);
    await a.page.bringToFront();await a.draft.fill('可保留甲');await wait();
    await b.page.bringToFront();await b.draft.fill('可保留乙');await wait();
    assert.match(await storage(),/可保留甲/);assert.match(await storage(),/可保留乙/);
    await popup(a.page);await click('#more');await click('#noStore');await wait();await close();
    await a.draft.fill('暂停敏感内容');await wait();
    assert.doesNotMatch(await storage(),/可保留甲|暂停敏感内容/);assert.match(await storage(),/可保留乙/);
    await popup(a.page);await click('#more');await shown('#noStore:checked');await click('#noStore');await wait();await close();
    await a.root.locator('[data-td-add]').click();await a.root.locator('.draft textarea').last().fill('恢复后新稿');await wait();
    assert.doesNotMatch(await storage(),/暂停敏感内容/);assert.match(await storage(),/恢复后新稿/);
    console.log('PASS pause/restart per-conversation with two live tabs, no backfill');
    await a.root.locator('.turn').nth(1).click();await a.page.locator('#scroll').evaluate(n=>n.scrollTop=395);await wait();
    const positions=await worker.evaluate(async()=>Object.entries(await chrome.storage.local.get(null)).filter(([k,v])=>k.startsWith('reading.')&&v.last[2]===395).map(([k])=>k));
    assert.equal(positions.length,1);
    await popup(a.page);await click('#more');await click('#eraseChat');await click('input[value=reading]');await click('#clear');await wait();await close();
    assert.ok(!(await storage()).includes(positions[0]));assert.match(await storage(),/恢复后新稿/);assert.match(await storage(),/可保留乙/);
    assert.equal(await a.draft.inputValue(),'暂停敏感内容');
    await a.page.locator('#scroll').evaluate(n=>n.scrollTop=455);await wait();
    assert.ok((await storage()).includes(positions[0]));
    await popup(a.page);await click('#more');await click('#eraseChat');await click('input[value=drafts]');await click('#clear');await wait();await close();
    assert.doesNotMatch(await storage(),/恢复后新稿/);assert.match(await storage(),/可保留乙/);assert.ok((await storage()).includes(positions[0]));
    await a.root.locator('.draft textarea').last().fill('旧稿无回灌');await wait();
    assert.doesNotMatch(await storage(),/旧稿无回灌/);assert.equal(await a.draft.inputValue(),'暂停敏感内容');
    console.log('PASS targeted categories, drafts and reading isolated, no late write');
    await a.page.reload();await a.draft.waitFor();await a.draft.fill('重开后恢复');await wait();assert.match(await storage(),/重开后恢复/);
    console.log('PASS reload re-acquires lease');
    // Simulate the installed worker losing its preferences read while
    // the user expects a newline. A missing preference cannot authorize Enter.
    await worker.evaluate(()=>{
      const area=chrome.storage.local,get=area.get.bind(area);
      globalThis.resumePrefs=()=>{area.get=get};
      area.get=k=>k==='split'?Promise.reject(Error('preference unavailable')):get(k);
    });
    try{
      const c=await open('unavailable');
      await c.draft.fill('回车不是发送授权');await c.draft.press('Enter');
      assert.equal(await c.draft.inputValue(),'回车不是发送授权\n');
      assert.deepEqual(await c.page.evaluate(()=>fixture.sent),[]);
    }finally{await worker.evaluate(()=>{globalThis.resumePrefs();delete globalThis.resumePrefs})}
    console.log('PASS · Enter cannot send while preferences are unconfirmed');
  }finally{await ctx?.close();fs.rmSync(dir,{recursive:true,force:true})}
}
run().catch(e=>{console.error(e);process.exitCode=1});
