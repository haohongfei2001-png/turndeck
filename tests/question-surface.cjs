// Compare hit targets as seen by the browser, including the sticky control over a long prompt.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const root=page.locator('#turndeck-root'),nav=root.locator('nav'),turns=nav.locator('.turn');
  const expand=nav.locator('.expand'),drafts=root.locator('textarea');
  await page.setViewportSize({width:1240,height:760});
  await page.goto(url);
  await page.evaluate(()=>{
    const q=document.querySelectorAll('[data-turn=user] .whitespace-pre-wrap');
    q[1].textContent='太阳光沿哪个方向传播？\n'.repeat(120);
    q[2].textContent='ما لون السماء؟\n'.repeat(3)+'هل يتغير لون السماء؟';
    for(let i=0;i<8;i++){append('user','继续');append('assistant','回答 '+i)}
  });
  await root.locator('.entry').click();await turns.first().click();
  const same=nav.getByRole('button',{name:'继续',exact:true});
  assert.equal(await same.count(),8);
  const geometry=()=>turns.evaluateAll(nodes=>nodes.map(n=>{
    const b=n.firstChild.getBoundingClientRect();
    return [n.offsetTop,n.offsetHeight,b.x,b.width,b.height];
  }));
  const initial=await geometry();
  const source=nav.locator('.selected .source-action');
  const actionable=()=>source.evaluate(button=>{
    const b=button.getBoundingClientRect();
    return Number(getComputedStyle(button).opacity)>0&&
      button.contains(button.getRootNode().elementFromPoint(b.x+b.width/2,b.y+b.height/2));
  });
  const clearTarget=()=>source.evaluate(el=>{
    const card=el.closest('.card'),button=el.getBoundingClientRect();
    const text=document.createRange();text.selectNodeContents(card.querySelector('.turn span'));
    const bubble=card.getBoundingClientRect();
    return button.left>=bubble.left&&button.right<=bubble.right&&button.top>=bubble.top&&button.bottom<=bubble.bottom&&button.width>=24&&button.height>=24&&button.left>=card.closest('nav').getBoundingClientRect().left-0.5&&
      ([...text.getClientRects()].every(r=>r.right<=button.left||r.left>=button.right||r.bottom<=button.top||r.top>=button.bottom)||card.classList.contains('tall')&&
        button.right<=card.querySelector('.expand').getBoundingClientRect().left);
  });
  await drafts.first().click();
  assert.equal(await actionable(),false);
  await turns.first().focus();assert.ok(await actionable(),'Keyboard focus must reveal the original question action');
  assert.ok(await clearTarget(),'The original action must clear the text and remain legible over the focus ring');
  await drafts.first().click();await turns.first().hover();
  assert.ok(await actionable(),'Hover must reveal the original question action');
  assert.deepEqual(await geometry(),initial,'Revealing the action must not shift any question');
  for(const i of [2,0,1]){
    await same.nth(i).hover();await same.nth(i).click();
    assert.equal(await root.locator('.selected .turn').getAttribute('data-td-turn'),await same.nth(i).getAttribute('data-td-turn'));
    assert.deepEqual(await geometry(),initial,'Selecting a repeated question moved its neighbours');
  }
  await turns.first().click();
  await expand.nth(2).click();
  assert.ok(await turns.nth(2).evaluate(el=>{
    const text=document.createRange();
    text.selectNodeContents(el.firstChild);
    const button=el.closest('.card').querySelector('.expand').getBoundingClientRect();
    return [...text.getClientRects()].every(b=>b.bottom<=button.top||b.left>=button.right||b.right<=button.left);
  }),'RTL text should end before the collapse control');
  await expand.nth(2).click();
  await turns.nth(1).click();await turns.nth(1).hover();
  assert.ok(await source.isHidden(),'No original action on a collapsed long question');
  await expand.nth(1).click();
  const toggle=expand.nth(1),box=await toggle.boundingBox(),card=await turns.nth(1).boundingBox();
  assert.ok(box.width>=24&&box.height>=24&&box.width<card.width/2);
  await page.mouse.click(card.x+40,box.y-4);
  assert.equal(await toggle.getAttribute('aria-expanded'),'true','The fade intercepted a click on the question');
  assert.equal(await turns.nth(1).getAttribute('aria-current'),'true');
  await nav.evaluate(el=>el.scrollTop+=180);
  await turns.nth(1).evaluate(el=>el.focus({preventScroll:true}));
  assert.ok(await actionable()&&await clearTarget(),'Keep both controls reachable when a long original is scrolled');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  assert.ok(await source.isHidden());
  console.log('PASS · repeated originals, stable selection, RTL line endings and sticky disclosure hit testing');

  await drafts.first().fill('海面的反光');await root.locator('[data-td-add]').click();
  await drafts.last().fill('远处的云团');
  for(const index of [0,1]){
    const keep=drafts.nth(index);
    await keep.evaluate(n=>{n.focus();n.setSelectionRange(1,4,'backward')});
    await drafts.nth(1-index).hover();
    assert.deepEqual(await keep.evaluate(el=>[el.getRootNode().activeElement===el,el.selectionStart,el.selectionEnd,el.selectionDirection]),
      [true,1,4,'backward']);
    assert.equal(await root.locator('textarea:visible').count(),2);
  }
  const area=await root.locator('.draft').first().boundingBox();
  await page.mouse.click(area.x+6,area.y+area.height/2);
  assert.ok(await drafts.first().evaluate(el=>el.getRootNode().activeElement===el));
  await root.locator('[data-td-add]').click();
  assert.deepEqual(await drafts.evaluateAll(nodes=>nodes.map(n=>n.value)),['海面的反光','远处的云团','']);
  assert.deepEqual(await page.evaluate(()=>window.fixture.sent),[]);
  console.log('PASS · hover keeps the active draft and selection, adding preserves creation order');
};
