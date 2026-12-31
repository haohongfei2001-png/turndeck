// Repeated use in one persistent local conversation. No account or network.
// TD_ROUNDS=240 TD_DAILY_MINUTES=480 for the extended run. Only the
// extended run collects post-GC samples, outside the timed work interval.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {fixture}=require('./groups.cjs');
const url='https://chatgpt.com/c/daily-test-three';
async function daily(p,rounds=24,minutes=0){
  const root=p.locator('#turndeck-root'),field=root.locator('textarea'),cards=root.locator('.turn');
  const scroll=p.locator('#scroll');
  const questions=[],quotes=[];
  const start=Date.now();
  const wait=async(fn,why)=>{
    for(let i=0;i<120;i++){if(await fn())return;await p.waitForTimeout(60)}
    assert.fail(why);
  };
  await p.goto(url);
  await p.evaluate(()=>{
    const b=document.createElement('button'),form=document.querySelector('form'),submit=form.onsubmit;
    b.dataset.testid='ask-chatgpt-button';b.textContent='引用';
    b.style='position:fixed;right:70px;top:8px;z-index:100';document.body.append(b);
    b.onmousedown=e=>e.preventDefault();fixture.sources=[];
    b.onclick=()=>{
      const sel=getSelection();if(!sel.toString())return;
      const chip=document.createElement('div');chip.dataset.testid='composer-quote';
      chip.textContent=sel.toString();form.prepend(chip);sel.removeAllRanges();
    };
    form.onsubmit=e=>{
      const chip=form.querySelector('[data-testid=composer-quote]');
      fixture.sources.push(chip?.textContent||'');chip?.remove();submit(e);
    };
  });
  await require('./enter.cjs')(root.locator('.entry'));
  await cards.first().click();await scroll.evaluate(n=>n.scrollTop=384);
  await field.first().fill('长稿甲');
  await root.locator('[data-td-add]').click();await field.last().fill('草稿乙');
  const verify=async()=>{
    assert.equal(await cards.first().getAttribute('aria-current'),'true');
    assert.ok(Math.abs(await scroll.evaluate(n=>n.scrollTop)-384)<3,'Lost the initial passage');
  };
  const cdp=minutes>0?await p.context().newCDPSession(p):null;
  for(let i=0;i<rounds;i++){
    const roundStart=Date.now();
    const other='长稿甲 · '+i;
    await field.first().fill(other);
    await root.locator('[data-td-add]').click();
    const q='补问 '+(i+1);
    await field.last().fill(q);
    if(i%4===0){
      await cards.nth(1).click();await cards.first().click();
      await p.locator('[data-td-answer] h2').evaluate(n=>{
        const range=new Range();range.selectNodeContents(n);
        getSelection().removeAllRanges();getSelection().addRange(range);
      });
      await p.locator('[data-testid=ask-chatgpt-button]').click();
      await root.locator('.quote').waitFor();
      await cards.first().click();
      await wait(async()=>Math.abs(await scroll.evaluate(n=>n.scrollTop)-384)<3,'A selected answer lost its place');
    }
    await field.nth(1).click();await field.last().click();
    assert.deepEqual(await root.locator('textarea:visible').evaluateAll(ns=>ns.map(n=>n.value)),[other,'草稿乙',q]);
    await verify();
    await wait(()=>root.locator('.send').last().isEnabled(),'Previous generation never ended');
    if(i%8===4)await p.evaluate(()=>{
      const b=document.querySelector('[data-testid=ask-chatgpt-button]');
      b.disabled=true;setTimeout(()=>{b.disabled=false},250);
    });
    // Force both possible orderings around an asynchronous send lock.
    // Include an insertion inside a sentence, where "move to end" is wrong.
    const at=i%3===1?2:other.length;
    const early=i%8===0||i%8===5||i===4;
    const end=i===4||i===16?at+2:at;
    if(early)await field.last().evaluate((n,[at,end])=>{
      const other=n.getRootNode().querySelector('textarea');
      n.addEventListener('keydown',()=>{
        other.focus();other.setSelectionRange(at,end,'backward');
      },{once:true});
    },[at,end]);
    // The synthetic form is the authority. Preserve evidence before the
    // transient warning clears, even if a stalled frame never reaches it.
    await root.evaluate(host=>{
      const ui=host.shadowRoot,form=document.querySelector('form');
      fixture.trace={start:performance.now(),edits:0,clicks:0,submits:0,hidden:document.hidden,notices:[]};
      if(fixture.watching)return;
      fixture.watching=true;
      const mark=kind=>{const t=fixture.trace;t[kind]++;t[kind+'Ms']=Math.round(performance.now()-t.start)};
      form.addEventListener('input',()=>mark('edits'),true);
      form.addEventListener('click',e=>{if(e.target.closest('button[type=submit],button[data-testid=send-button]'))mark('clicks')},true);
      form.addEventListener('submit',()=>mark('submits'),true);
      document.addEventListener('visibilitychange',()=>{if(document.hidden)fixture.trace.hidden=true});
      const status=ui.querySelector('.status');
      new MutationObserver(()=>{if(status.textContent)fixture.trace.notices.push(status.textContent)}).observe(status,{childList:true});
    });
    await field.last().press('Enter');
    if(!early)await field.first().evaluate((n,at)=>{n.focus();n.setSelectionRange(at,at)},at);
    const caret=()=>field.first().evaluate(n=>[n.selectionStart,n.selectionEnd,n.getRootNode().activeElement===n]);
    assert.deepEqual(await caret(),[at,end,true],'Lost the insertion point before typing');
    await p.keyboard.insertText('。');
    try{await wait(()=>p.evaluate(()=>fixture.pending),'Missing submission '+q)}
    catch(error){
      console.error('SUBMISSION',i+1,JSON.stringify(await root.evaluate(host=>{
        const ui=host.shadowRoot,t=fixture.trace;
        return {...t,elapsed:Math.round(performance.now()-t.start),received:fixture.sent.length,
          pending:fixture.pending,occupied:!!readText(),drafts:ui.querySelectorAll('.draft').length,
          focus:ui.activeElement===ui.querySelector('textarea'),disabled:[...ui.querySelectorAll('.send')].at(-1)?.disabled};
      })));
      throw error;
    }
    await p.evaluate(()=>fixture.finish());
    await wait(async()=>await field.count()===2,'Did not reconcile '+q);
    questions.push(q);quotes.push(i%4===0?'光在空气中的散射':'');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),questions);
    assert.deepEqual(await p.evaluate(()=>fixture.sources),quotes);
    const edited=other.slice(0,at)+'。'+other.slice(end);
    assert.deepEqual(await field.evaluateAll(ns=>ns.map(n=>n.value)),[edited,'草稿乙']);
    assert.deepEqual(await caret(),[at+1,at+1,true],'Acknowledgement moved the insertion point');
    assert.ok(await field.first().evaluate(n=>n.getRootNode().activeElement===n),'Keyboard focus shifted');
    await verify();
    console.log('ROUND',i+1,'of',rounds,'elapsed seconds',Math.round((Date.now()-start)/1000));
    console.log('WORK',i+1,Date.now()-roundStart);
    if(cdp&&(i%10===0||i+1===rounds)){
      await cdp.send('HeapProfiler.collectGarbage');
      console.log('SAMPLE',JSON.stringify({i:i+1,...await cdp.send('Memory.getDOMCounters'),heap:(await cdp.send('Runtime.getHeapUsage')).usedSize,turns:await cards.count()}));
    }
    // Resume the cadence after sleep. Never compress missed intervals into a burst.
    const remaining=roundStart+Math.round(minutes*60000/rounds)-Date.now();
    if(remaining>0)await p.waitForTimeout(remaining);
  }
  await verify();
  const saved=await field.evaluateAll(ns=>ns.map(n=>n.value));
  await p.reload();await require('./enter.cjs')(root.locator('.entry'));await field.nth(1).waitFor();
  assert.deepEqual(await field.evaluateAll(ns=>ns.map(n=>n.value)),saved);
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  console.log('PASS ·',rounds,'manual submissions with two parallel edits, reading, quotation and reload, seconds',Math.round((Date.now()-start)/1000));
}
async function main(){
  const extension=path.resolve(process.env.TD_EXTENSION||path.join(__dirname,'../extension'));
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,locale:'zh-CN',
    executablePath:process.env.CHROMIUM_PATH,viewport:{width:1280,height:860},
    args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    await ctx.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html; charset=utf-8',body:fixture}):r.abort());
    const p=ctx.pages()[0];p.setDefaultTimeout(12000);
    const minutes=Number(process.env.TD_DAILY_MINUTES||0),rounds=Number(process.env.TD_ROUNDS||24);
    assert.ok(Number.isSafeInteger(rounds)&&rounds>=24&&Number.isFinite(minutes)&&minutes>=0);
    await daily(p,rounds,minutes);
  }finally{await ctx.close()}
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
module.exports={daily};
