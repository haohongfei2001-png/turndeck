// I88. Measure event to first animation frame, native input and form receipt.
// A renderer callback is an estimate of readiness, not a display timestamp.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {stats}=require('./performance.cjs');
const extension=path.resolve(__dirname,'../extension');
const html=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8');
const url='https://chatgpt.com/c/td-multiline';
(async()=>{
  const ctx=await require('./test-window.cjs').launch(chromium,'',{executablePath:process.env.CHROMIUM_PATH,channel:'chromium',
    headless:!process.argv.includes('--visible'),locale:'zh-CN',viewport:{width:1440,height:900},
    args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    await ctx.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html; charset=utf-8',body:html}):r.abort());
    const p=ctx.pages()[0];p.setDefaultTimeout(8000);await p.goto(url);
    const root=p.locator('#turndeck-root'),fields=root.locator('.draft textarea');
    await root.locator('.entry').click();await root.locator('.turn').first().click();
    await fields.first().fill('保留的另一份草稿');
    await p.evaluate(()=>{
      const ui=document.querySelector('#turndeck-root').shadowRoot;
      const start=e=>{
        if(!e.isTrusted||!(e.type==='keydown'?e.key==='Enter':e.target.closest('.send')))return;
        const row=e.target.closest('.draft'),field=row.querySelector('textarea'),original=field.value;
        const sample=fixture.timing={start:e.timeStamp,inputs:0,dispatch:performance.now()-e.timeStamp};
        requestAnimationFrame(()=>{
          sample.frame=performance.now()-sample.start;
          // Feedback and immutability belong to the initiating draft. A
          // readonly field elsewhere is not feedback for the submitted row.
          const status=ui.querySelector('.dock > span[role=status]');
          const locked=row.matches('[data-submitting]')&&field.readOnly&&field.matches(':read-only')&&field.ariaReadOnly!=='false'&&
            row.querySelector('.send').disabled&&status?.getClientRects().length&&status.textContent;
          sample.feedback=field.value===original&&!!(locked||fixture.pending);
        });
      };
      ui.addEventListener('keydown',start,true);ui.addEventListener('click',start,true);
      document.querySelector('#prompt-textarea').addEventListener('input',()=>{
        const r=fixture.timing;r.input=performance.now()-r.start;r.inputs++;
      });
      document.querySelector('form').addEventListener('submit',()=>{
        const r=fixture.timing;r.receipt=performance.now()-r.start;r.handoff=r.receipt-r.input;
      });
    });
    const data={};
    for(let i=0;i<40;i++){
      const multi=i%2===1,arrow=i%4===1||i%4===2;
      const text=Array(500).fill('const n = 123;').join(multi?'\n':' ');
      assert.equal(text.length,7499);
      await root.locator('[data-td-add]').click();
      // Keep browser automation and text insertion separate from submit latency.
      const beforeFill=performance.now();
      await fields.last().fill(text);
      const fill=performance.now()-beforeFill;
      if(arrow)await root.locator('.send').last().click();else await fields.last().press('Enter');
      await p.waitForFunction(n=>fixture.sent.length>=n&&fixture.timing.frame!==undefined,i+1);
      const r=await p.evaluate(text=>{
        const r={...fixture.timing,equal:fixture.sent.at(-1)===text,count:fixture.sent.length};
        fixture.finish();return r;
      },text);
      r.fill=fill;
      assert.ok(r.equal&&r.feedback&&r.count===i+1&&r.inputs===1,JSON.stringify(r));
      await fields.nth(1).waitFor({state:'detached'});
      assert.equal(await fields.first().inputValue(),'保留的另一份草稿');
      (data[(multi?'500 lines':'one line')+(arrow?' / arrow':' / enter')]??=[]).push(r);
    }
    for(const [name,list] of Object.entries(data)){
      const report={};
      for(const field of ['fill','dispatch','frame','input','handoff','receipt'])report[field]=stats(list.map(x=>x[field]));
      console.log(name,JSON.stringify(report));
    }
  }finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
