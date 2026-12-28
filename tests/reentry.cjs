// Exercise reuse of the same reader, not a sequence of fresh test pages.
// CDP only observes the disposable, request-intercepted local fixture.
'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const url='https://chatgpt.com/c/reentry-fixture',extension=path.resolve(__dirname,'../extension');
const html=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8');
async function test(){
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    executablePath:process.env.CHROMIUM_PATH,viewport:{width:1400,height:850},
    args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
  try{
    await ctx.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html;charset=utf-8',body:html}):r.abort());
    const p=ctx.pages()[0],errors=[];
    p.setDefaultTimeout(12000);p.on('pageerror',error=>errors.push(error.message));
    const root=p.locator('#turndeck-root'),entry=root.locator('.entry'),draft=root.locator('textarea');
    await p.goto(url);
    await p.evaluate(()=>{
      for(let i=3;i<120;i++){
        append('user','追问'+i);append('assistant','这一段回答是第 '+i+' 轮。'.repeat(12));
      }
    });
    await entry.click();await draft.fill('不要丢掉这一句');
    await root.locator('[data-td-add]').click();await draft.last().fill('保留的另一句');
    const cdp=await ctx.newCDPSession(p),samples=[];
    for(let i=1;i<=30;i++){
      const result=await p.evaluate(async i=>{
        const ui=document.querySelector('#turndeck-root').shadowRoot,button=s=>ui.querySelector(s);
        const frame=()=>new Promise(ok=>requestAnimationFrame(ok));
        if(i>1)button('.entry').click();
        await frame();
        const rows=ui.querySelectorAll('.turn');
        rows[i%2?1:119]?.click();
        await frame();await frame();
        const selected=ui.querySelector('.turn[aria-current=true]')?.dataset.tdTurn;
        const drafts=[...ui.querySelectorAll('textarea')].map(n=>n.value);
        button('.more').click();button('.return-action').click();
        await frame();
        return {turns:rows.length,selected,active:document.documentElement.hasAttribute('data-td-active'),
          original:!!editor.getClientRects().length&&!editor.closest('[data-td-form]'),
          remaining:document.querySelectorAll('[data-td-hidden],[data-td-answer],[data-td-scroll],[data-td-form]').length,
          drafts,sent:fixture.sent.length};
      },i);
      assert.deepEqual(result,{turns:120,selected:i%2?'turn-3':'turn-239',active:false,original:true,
        remaining:0,drafts:['不要丢掉这一句','保留的另一句'],sent:0},'Cycle '+i+' '+JSON.stringify(result));
      if(i%5===0){
        await cdp.send('HeapProfiler.collectGarbage');
        const {documents,nodes,jsEventListeners}=await cdp.send('Memory.getDOMCounters');
        const {usedSize}=await cdp.send('Runtime.getHeapUsage');
        samples.push({cycles:i,documents,nodes,jsEventListeners,heapKiB:Math.round(usedSize/1024)});
      }
    }
    console.log(JSON.stringify(samples));
    assert.deepEqual(errors,[]);
    await entry.click();await draft.last().click();await draft.last().press('End');await p.keyboard.insertText('！');
    assert.deepEqual(await draft.evaluateAll(ns=>ns.map(n=>n.value)),['不要丢掉这一句','保留的另一句！']);
    assert.ok(ctx.serviceWorkers().some(w=>w.url().endsWith('/session.js')),'Installed extension is required');
    console.log('PASS · 30 reentries, 120 turns, native teardown, two drafts, first edit after reopening');
  }finally{await ctx.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
