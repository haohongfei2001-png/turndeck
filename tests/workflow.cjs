// Compare the same reading task in a native fixture, installed, and split.
// Count deliberate actions and measured distances. No scripted speed score.
'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright'),{fixture}=require('./groups.cjs');
const extension=path.join(__dirname,'../extension'),base='https://chatgpt.com/c/td-distance-';
async function task(context,mode,count,reverse){
  const p=await context.newPage();
  try{
    const split=mode==='split',root=p.locator('#turndeck-root');
    await p.goto(base+mode+count);await p.bringToFront();
    await p.evaluate(count=>{
      document.querySelector('#thread-list').replaceChildren();
      for(let i=0;i<count;i++){
        append('user','问题 '+(i+1)+' · 为什么天空是蓝色的？');
        const answer=append('assistant','');
        for(let j=0;j<18;j++){
          const para=document.createElement('p');
          para.textContent='第 '+(i+1)+' 问，第 '+(j+1)+' 段。短波光在空气中更容易被散射，观察方向会影响天空的颜色。';
          if(i===0&&j===7)para.id='reference';
          if(i===count-1&&j===2)para.id='recent';
          answer.append(para);
        }
      }
      editor.onkeydown=e=>{
        if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){
          e.preventDefault();document.querySelector('form').requestSubmit();
        }
      };
    },count);
    await p.evaluate(()=>document.querySelector('form').addEventListener('submit',()=>{
      fixture.at=performance.now();
    },true));
    let entry=0;
    if(split){
      await root.locator('.entry:visible,.utilities:visible').first().waitFor();
      if(await root.locator('.entry').isVisible())entry++;
      await require('./enter.cjs')(root.locator('.entry'));
    }
    const cards=root.locator('.turn'),scroll=p.locator('#scroll');
    const question='如果换成红光呢？',next='保留这个想法';
    const field=split?root.locator('.draft textarea'):p.locator('#prompt-textarea');
    if(split&&await cards.first().getAttribute('aria-current')!=='true')await cards.first().click();
    const y=()=>p.locator('#reference').evaluate(n=>n.getBoundingClientRect().top);
    const go=async id=>{
      await p.evaluate(id=>{
        const s=document.querySelector('#scroll'),ref=document.getElementById(id);
        s.scrollTop+=ref.getBoundingClientRect().top-s.getBoundingClientRect().top-100;
      },id);await p.waitForTimeout(350);
    };
    const top=()=>scroll.evaluate(s=>s.scrollTop);
    await go('reference');
    const start=await y(),origin=await top();assert.ok(start>0&&start<700);
    await field.click();await p.keyboard.insertText(question);
    let steps=0;const height=await scroll.evaluate(s=>s.clientHeight);
    let recent=origin,listDelta=0,inside=0;
    if(count>1){
      if(split){
        const offset=()=>cards.last().evaluate(b=>b.closest('nav').scrollTop);
        const left=await offset();await cards.last().click();steps++;
        listDelta=Math.abs(await offset()-left);inside=await top();
      }
      await go('recent');recent=await top();
      if(split){inside=Math.abs(inside-recent);await cards.first().click();steps++;await p.waitForTimeout(380)}
      else await go('reference');
    }
    const drift=await y()-start;
    assert.ok(Math.abs(drift)<=2,'Lost the paragraph: '+drift);
    const draft=await field.evaluate(n=>n.value??n.textContent);
    assert.equal(draft,question);
    await field.click();await field.press('End');
    await field.evaluate(n=>n.addEventListener('keydown',e=>fixture.start=e.timeStamp,{once:true}));
    await field.press('Enter');
    await p.waitForFunction(()=>fixture.pending);await p.waitForTimeout(200);
    const atSubmit=await y()-start;
    await p.keyboard.insertText(next);await p.waitForTimeout(200);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[question]);
    const kept=await field.evaluate(n=>n.value??n.textContent);
    assert.equal(kept,next);
    console.log(JSON.stringify({mode,count,reverse,entry,switches:steps,listDelta,inside,
      receipt:await p.evaluate(()=>Math.round((fixture.at-fixture.start)*10)/10),
      threadDistancePx:split?null:Math.round(2*Math.abs(recent-origin)),
      threadScreens:split?null:Math.round(20*Math.abs(recent-origin)/height)/10,
      drift,atSubmit,next:kept===next}));
  }finally{await p.close()}
}
async function run(){
  const order=['native','installed','split'];
  for(const reverse of [false,true])for(const mode of reverse?[...order].reverse():order){
    const ctx=await require('./test-window.cjs').launch(chromium,'',{channel:'chromium',executablePath:process.env.CHROMIUM_PATH,
      headless:process.env.TD_HEADFUL!=='1',locale:'zh-CN',viewport:{width:1440,height:900},
      args:['--host-resolver-rules=MAP * ~NOTFOUND',...(mode==='native'?['--disable-extensions']:['--disable-extensions-except='+extension,'--load-extension='+extension])]});
    try{
      await ctx.route('**/*',r=>r.request().url().startsWith(base)?r.fulfill({contentType:'text/html;charset=utf-8',body:fixture}):r.abort());
      for(const n of [1,3,12])await task(ctx,mode,n,reverse);
    }finally{await ctx.close()}
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
