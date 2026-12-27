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
  const geometry=()=>turns.evaluateAll(nodes=>nodes.map(n=>[n.offsetTop,n.offsetHeight,n.firstChild.offsetHeight]));
  const initial=await geometry();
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
    const button=el.nextElementSibling.getBoundingClientRect();
    return [...text.getClientRects()].every(b=>b.bottom<=button.top||b.left>=button.right||b.right<=button.left);
  }),'RTL text should end before the collapse control');
  await expand.nth(2).click();
  await expand.nth(1).click();
  const toggle=expand.nth(1),box=await toggle.boundingBox(),card=await turns.nth(1).boundingBox();
  assert.ok(box.width>=24&&box.height>=24&&box.width<card.width/2);
  await page.mouse.click(card.x+40,box.y-4);
  assert.equal(await toggle.getAttribute('aria-expanded'),'true','The fade intercepted a click on the question');
  assert.equal(await turns.nth(1).getAttribute('aria-current'),'true');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  console.log('PASS · repeated originals, stable selection, RTL line endings and sticky disclosure hit testing');

  const fold=root.locator('.fold-drafts'),preview=root.locator('.draft-preview');
  await drafts.first().fill('海面的反光');await root.locator('[data-td-add]').click();
  await drafts.last().fill('远处的云团');
  for(const index of [0,1]){
    const keep=drafts.nth(index);
    await keep.evaluate(n=>{n.focus();n.setSelectionRange(1,4,'backward')});
    await fold.click();
    assert.deepEqual(await keep.evaluate(el=>[el.getRootNode().activeElement===el,el.selectionStart,el.selectionEnd,el.selectionDirection]),
      [true,1,4,'backward']);
    assert.equal(await preview.locator('span').textContent(),await drafts.nth(1-index).inputValue());
    assert.equal(await root.locator('textarea:visible').count(),1);
    await preview.click();
  }
  const area=await root.locator('.draft').first().boundingBox();
  await page.mouse.click(area.x+6,area.y+area.height/2);
  assert.ok(await drafts.first().evaluate(el=>el.getRootNode().activeElement===el));
  await fold.click();await root.locator('[data-td-add]').click();
  assert.deepEqual(await drafts.evaluateAll(nodes=>nodes.map(n=>n.value)),['海面的反光','远处的云团','']);
  assert.deepEqual(await page.evaluate(()=>window.fixture.sent),[]);
  console.log('PASS · folding follows the edited draft, preserves selection and keeps creation order');
};
