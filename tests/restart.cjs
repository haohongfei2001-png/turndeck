// Real browser restarts. No real ChatGPT content or accounts.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const extension=path.resolve(__dirname,'../extension');
const fixture=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8');
const url='https://chatgpt.com/c/restart-test';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'turndeck-restart-'));
async function visit(user,run,temporary=false){
  const ctx=await chromium.launchPersistentContext(temp,{channel:'chromium',headless:true,
    executablePath:process.env.CHROMIUM_PATH,locale:'zh-CN',viewport:{width:1280,height:800},
    args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    const page=ctx.pages()[0];page.setDefaultTimeout(8500);
    const body=fixture.replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="'+user+'">')
      .replace('data-logged-out',temporary?'data-temporary-chat="true"':'');
    await ctx.route('**/*',route=>route.request().url()===url
      ?route.fulfill({contentType:'text/html; charset=utf-8',body}):route.abort());
    await page.goto(url);
    const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:8000});
    const root=page.locator('#turndeck-root'),draft=root.locator('textarea');
    const data=()=>worker.evaluate(async()=>Object.entries(await chrome.storage.local.get(null))
      .filter(([k])=>k.startsWith('draft.')));
    const values=async()=>{await draft.first().waitFor();return draft.evaluateAll(xs=>xs.map(x=>x.value))};
    const stored=async expectation=>{
      for(let i=0;i<80;i++){
        if(expectation(await data()))return;
        await page.waitForTimeout(40);
      }
      assert.fail('Unexpected local storage state');
    };
    await run({worker,root,draft,values,stored,data,page});
  }finally{await ctx.close()}
}
(async()=>{
  try{
    await visit('account-one',async({root,draft,stored,data,page,worker})=>{
      await root.locator('.entry').click();await draft.first().fill('保留甲');
      await root.locator('[data-td-add]').click();await draft.last().fill('保留乙');
      await stored(d=>d[0]?.[1].items.join()==='保留甲,保留乙');
      await root.locator('.turn').nth(1).click();await page.locator('#scroll').evaluate(n=>n.scrollTop=340);
      await page.waitForTimeout(500);
      // Distinguish a missed write from an incorrect choice after restart.
      const saved=await worker.evaluate(async()=>Object.entries(await chrome.storage.local.get(null))
        .find(([name])=>name.startsWith('reading.'))?.[1].last?.slice(0,3));
      assert.deepEqual(saved,['message-3','message-4',340],'Selected question and scroll position before exit');
      const records=await data();assert.equal(records.length,1);
      assert.doesNotMatch(JSON.stringify(records),/account-one|restart-test|月球/);
      assert.ok(Math.abs(records[0][1].until-Date.now()-7*86400000)<30000);
    });
    await visit('account-two',async({values})=>assert.deepEqual(await values(),['']));
    await visit('account-one',async({values,draft})=>{
      assert.deepEqual(await values(),['']);await draft.first().fill('不保留');
    },true);
    await visit('account-one',async({values,root,stored,draft,page})=>{
      assert.deepEqual(await values(),['保留甲','保留乙']);
      assert.equal(await root.locator('.turn').nth(1).getAttribute('aria-current'),'true');
      assert.ok(Math.abs(await page.locator('#scroll').evaluate(el=>el.scrollTop)-340)<3);
      await root.locator('.tools').first().hover();
      await root.locator('.remove').first().click();
      await stored(d=>d[0][1].items.join()==='保留乙');
      await draft.first().press('Enter');await page.waitForFunction(()=>fixture.pending);
      // The accepted draft must already be gone while its reply is still
      // streaming. Only the cross-page reservation can remain until idle.
      await stored(d=>d.length===1&&d[0][0].endsWith('.flight')&&d[0][1].gate?.[3]==='message-7'&&
        !d[0][1].items.length&&!JSON.stringify(d).includes('保留'));
      assert.deepEqual(await page.evaluate(()=>fixture.sent),['保留乙']);
      await page.evaluate(()=>fixture.finish());await stored(d=>!d.length);
    });
    console.log('PASS · browser restart, per-account recovery, temporary chat, confirmed send and deletion');
    await visit('account-one',async({values,draft,stored,worker})=>{
      assert.deepEqual(await values(),['']);
      await draft.fill('过期内容');await stored(d=>d[0]?.[1].items[0]==='过期内容');
      await worker.evaluate(async()=>{
        const [key,row]=Object.entries(await chrome.storage.local.get(null)).find(([k])=>k.startsWith('draft.'));
        await chrome.storage.local.set({[key]:{...row,until:Date.now()-1000}});
      });
    });
    await visit('account-one',async({values,stored})=>{
      assert.deepEqual(await values(),['']);await stored(d=>!d.length);
    });
    console.log('PASS · expired local drafts are purged on browser startup');
  }finally{fs.rmSync(temp,{recursive:true,force:true,maxRetries:3})}
})().catch(e=>{console.error(e);process.exitCode=1});
