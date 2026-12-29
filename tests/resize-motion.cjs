// Width changes must settle even for cards far outside the viewport.
module.exports = async (page,url,otherUrl,assert,eventually) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto(url);
  const root=page.locator('#turndeck-root');
  const handle=root.locator('.resize-handle'), nav=root.locator('nav');
  await page.evaluate(()=>{
    for(let i=0;i<120;i++){
      append('user', i===6?'光'.repeat(56):i%2===0?'随列宽改变行数的原文用于松手定位测试':'第 '+i+' 问\n第二行\n第三行\n第四行');
      append('assistant','第 '+i+' 答');
    }
  });
  await root.locator('.entry').click();
  const last=root.locator('.turn').last(), disclosure=root.locator('.expand').last();
  await last.waitFor({state:'attached'});
  assert.equal(await last.getAttribute('data-td-turn'),'turn-245');
  const remote=nav.locator('.card').nth(9),more=remote.locator('.expand');
  assert.ok(await more.isHidden(),'Width-sensitive question should fit before dragging');
  // Browse away from the selection. Let the top probe fall between cards at release.
  await nav.evaluate(el=>{el.scrollTop=el.scrollHeight/2});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const edge=await handle.boundingBox(), x=edge.x+edge.width/2, y=edge.y+edge.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  // A four-line question stays clipped at both widths. Rebuilding every
  // disclosure on release would strip its class and reapply it.
  const probe=await nav.locator('.card').nth(4).evaluateHandle(card=>{
    const state={width:card.offsetWidth,card,changes:0,observer:new MutationObserver(records=>state.changes+=records.length)};
    state.observer.observe(card,{attributes:true,attributeFilter:['class']});
    return state;
  });
  await page.mouse.move(x+55,y,{steps:5});
  await page.mouse.move(x-65,y,{steps:6});
  assert.ok(await probe.evaluate(({card,width})=>width>0&&card.offsetWidth===width),
    'A distant question reflowed with the container before it entered the viewport');
  // A distant question changes while the pointer still owns the divider.
  await page.locator('[data-turn=user] .whitespace-pre-wrap').last().evaluate(el=>el.textContent='末题');
  await eventually(async()=>await last.textContent()==='末题','A question failed to update during drag');
  const anchor=await nav.evaluateHandle(el=>{
    const box=el.getBoundingClientRect();
    const row=[...el.querySelectorAll('.card')].find(card=>card.getBoundingClientRect().top>=box.top+24);
    el.scrollTop+=row.getBoundingClientRect().top-box.top-29;
    return {row,top:row.getBoundingClientRect().top};
  });
  await page.mouse.up();
  assert.ok(await anchor.evaluate(({row,top})=>Math.abs(row.getBoundingClientRect().top-top)<2),
    'Releasing the divider displaced the question being read');
  await eventually(async()=>await disclosure.isHidden(),'Stale disclosure after releasing the divider');
  assert.ok(await nav.evaluate(el=>{
    const box=el.getBoundingClientRect();
    return [...el.querySelectorAll('.card')].every(card=>{
      const rect=card.getBoundingClientRect();
      return rect.bottom<=box.top||rect.top>=box.bottom||!card.style.height&&getComputedStyle(card).contentVisibility==='visible';
    });
  }),'Visible questions retained stale heights');
  assert.equal(await probe.evaluate(state=>{state.observer.disconnect();return state.changes}),0,
    'Resizing rebuilt distant clipped questions');
  // A direct jump must use the new line length on its first frame.
  const jump=()=>remote.evaluate(async card=>{
    card.scrollIntoView({block:'center'});
    await new Promise(requestAnimationFrame);
    return !card.querySelector('.expand').hidden;
  });
  assert.ok(await jump(),'A distant question still used the wide column');
  await more.click();
  assert.equal(await more.getAttribute('aria-expanded'),'true');
  await more.click();
  await remote.locator('.turn').click();
  await page.locator('[data-td-answer]').getByText('第 6 答',{exact:true}).waitFor();
  await last.click();
  await page.locator('[data-td-answer]').getByText('第 119 答',{exact:true}).waitFor();
  const divider=await handle.boundingBox(),start=divider.x+divider.width/2;
  await page.mouse.move(start,y);await page.mouse.down();
  await page.mouse.move(start+140,y,{steps:6});await page.mouse.up();
  assert.equal(await jump(),false,'A distant question still used the narrow column');
  // Edge can lose capture before pointerup while the document stays focused.
  const begin=async()=>{
    const box=await handle.boundingBox(),x=box.x+box.width/2;
    await handle.evaluate(h=>h.addEventListener('pointerdown',e=>h.dataset.pointer=String(e.pointerId),{once:true}));
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-12,y);
    await handle.evaluate(h=>h.releasePointerCapture(Number(h.dataset.pointer)));
    return box.x;
  };
  const before=await begin();
  // A trackpad hover can interrupt a mouse drag without ending it.
  await handle.evaluate(h=>h.dispatchEvent(new PointerEvent('pointermove',{
    pointerId:Number(h.dataset.pointer),buttons:0,clientX:145,bubbles:true,composed:true
  })));
  assert.ok(Math.abs((await handle.boundingBox()).x-before+12)<2,'Buttonless movement changed the width');
  await page.mouse.move(before-44,y);await page.mouse.up();
  assert.ok(Math.abs((await handle.boundingBox()).x-before+48)<2,'Lost capture dropped the final divider position');
  await begin();
  await handle.evaluate(h=>h.dispatchEvent(new PointerEvent('pointercancel',{
    pointerId:Number(h.dataset.pointer),bubbles:true,composed:true
  })));
  const cancelled=await handle.boundingBox();
  await page.mouse.move(before-120,y);await page.mouse.up();
  assert.equal((await handle.boundingBox()).x,cancelled.x,'Cancelled drag resumed on pointerup');
  await root.locator('.more').click();
  await root.locator('.return-action').click();
  assert.equal(await page.locator('#scroll').evaluate(el=>el.style.getPropertyValue('--td-space')),'');
  assert.equal(await nav.locator('.card.deferred').count(),0,'Closing left stale card heights');
  console.log('PASS · reverse drag, offscreen edit, bounded release, first-frame disclosures and original layout');
};
