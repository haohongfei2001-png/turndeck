// Replenishing history and regenerating a response have opposite scroll semantics.
module.exports = async (page,url,otherUrl,assert,eventually) => {
  await page.setViewportSize({width:1300,height:820});
  await page.goto(url);
  await page.evaluate(()=>{
    const list=document.querySelector('#thread-list');
    const [q,a]=list.children;
    window.addHistory=(start,end,prepend)=>{
      const batch=document.createDocumentFragment();
      for(let i=start;i<end;i++) for(const source of [q,a]){
        const copy=source.cloneNode(true), id=source.dataset.turn+'-'+i;
        copy.dataset.turnId=id;copy.dataset.testid='conversation-turn-'+id;
        copy.querySelector('[data-message-author-role]').dataset.messageId=id;
        if(source===q)copy.querySelector('.whitespace-pre-wrap').textContent='Question '+i+(i<0&&i%2?'\n早期的长问题。'.repeat(5):'');
        else if(i!==25)copy.querySelector('.markdown').textContent='Answer '+i;
        batch.append(copy);
      }
      if(prepend)list.prepend(batch);else list.replaceChildren(batch);
    };
    window.addHistory(0,60,false);
  });
  const root=page.locator('#turndeck-root'),cards=root.locator('.turn'),nav=root.locator('nav');
  const target=root.locator('[data-td-turn="user-25"]'),scroller=page.locator('#scroll');
  const read=()=>scroller.evaluate(el=>el.scrollTop);
  const box=()=>target.evaluate(el=>el.getBoundingClientRect().top);
  const body=page.locator('[data-turn-id="assistant-25"] .markdown');
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))));
  await require('./enter.cjs')(root.locator('.entry'));
  await target.click();
  await target.evaluate(el=>el.scrollIntoView({block:'center'}));
  await scroller.evaluate(el=>el.scrollTop=420);
  await settle();
  const initial=await box();
  await page.evaluate(()=>window.addHistory(-20,0,true));
  await eventually(async()=>await cards.count()===80,'Expected prepended history');
  await settle();
  assert.ok(Math.abs(await box()-initial)<2,'Prepending older turns moved the selected question');
  assert.equal(await read(),420);
  await nav.evaluate(el=>el.scrollTop+=840);
  await settle();
  const offset=await box();
  await page.evaluate(()=>window.addHistory(-28,-20,true));
  await eventually(async()=>await cards.count()===88,'Expected another history batch');
  await settle();
  assert.ok(Math.abs(await box()-offset)<2,'History must preserve a manually browsed list even with selection offscreen');
  await body.evaluate(el=>el.append('新增一段'));
  await settle();
  assert.equal(await read(),420);
  await body.evaluate(el=>el.insertAdjacentHTML('afterbegin','<div style="height:112px"></div>'));
  await eventually(async()=>Math.abs(await read()-532)<2,'The same paragraph should stay visible when media loads');
  await body.evaluate(el=>{el.innerHTML=el.innerHTML+'<p>新内容</p>'});
  await settle();
  assert.ok(Math.abs(await read()-532)<2,'Streaming and equivalent rerenders must not rewind');
  await body.evaluate(el=>el.innerHTML='<p>这是一份完全不同的新回答</p>'.repeat(80));
  await eventually(async()=>await read()===0,'A replacement with the same ids must start at the top');
  assert.equal(await target.getAttribute('aria-current'),'true');
  await scroller.evaluate(el=>el.scrollTop=320);
  await settle();
  const line=body.locator('p').nth(8);
  const y=await line.evaluate(el=>el.getBoundingClientRect().top);
  await root.locator('.more').click();
  await root.locator('[data-td-toggle]:visible').click();
  await root.locator('aside').waitFor({state:'hidden'});
  await settle();
  assert.ok(Math.abs(await line.evaluate(el=>el.getBoundingClientRect().top)-y)<2,'Keep reading the same paragraph on return to the original conversation');
  await require('./enter.cjs')(root.locator('.entry'));
  await eventually(async()=>Math.abs(await read()-320)<2,'Reopening a regenerated answer should restore the new reading position');
  console.log('PASS · prepended history, offscreen selection, asynchronous media, streamed and replaced answers, native return');
};
