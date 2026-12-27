// Keep the user's editing target and the question under the pointer through layout changes.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const root=page.locator('#turndeck-root'),nav=root.locator('nav'),turns=nav.locator('.turn');
  const drafts=root.locator('textarea'),draft=drafts.first(),query=root.locator('.search input');
  const focused=el=>el.evaluate(n=>n.getRootNode().activeElement===n);
  const select=el=>el.evaluate(n=>{n.focus();n.setSelectionRange(2,5,'backward')});
  const editing=()=>draft.evaluate(n=>[n.getRootNode().activeElement===n,n.value,n.selectionStart,n.selectionEnd,n.selectionDirection]);
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  await page.setViewportSize({width:1120,height:615});
  await page.goto(url);await root.locator('.entry').click();
  for(const index of [0,1]){
    const texts=['傍晚的颜色会变化吗？','哪些条件保持不变？'];
    await draft.fill(texts[0]);await root.locator('[data-td-add]').click();
    await drafts.last().fill(texts[1]);await select(drafts.nth(1-index));
    await root.locator('.tools').nth(index).hover();
    await root.locator('.remove').nth(index).click();
    assert.deepEqual(await editing(),[true,texts[1-index],2,5,'backward'],'Deleting a draft lost the surviving editor or selection');
  }
  await root.locator('.more').click();await root.locator('.search-action').click();
  await query.fill('日落');await select(draft);
  const before=await editing();
  await page.keyboard.press('Escape');await query.waitFor({state:'hidden'});
  assert.deepEqual(await editing(),before,'Dismissing search interrupted writing');
  await page.keyboard.insertText('测试');
  assert.equal(await draft.inputValue(),before[1].slice(0,2)+'测试'+before[1].slice(5));
  assert.deepEqual(await page.evaluate(()=>window.fixture.sent),[]);
  await turns.first().focus();
  await page.setViewportSize({width:650,height:615});await root.locator('.pick').waitFor();
  assert.ok(await focused(root.locator('.pick')),'A hidden question should hand off focus to its compact control');
  console.log('PASS · draft focus and selection after removal and search, compact question focus');

  await page.setViewportSize({width:1280,height:780});
  await page.goto(otherUrl);await require('./enter.cjs')(root.locator('.entry'));
  // Let one unread reply arrive separately so it remains reachable above the last card.
  const append=count=>page.evaluate(count=>{
    const list=document.querySelector('#thread-list');
    for(let i=0;i<count;i++)for(const n of [0,1]){
      const el=list.children[n].cloneNode(true),id='extra-'+list.children.length;
      el.dataset.turnId=el.dataset.testid=id;
      const msg=el.querySelector('[data-message-id]');msg.dataset.messageId=id;
      msg.firstElementChild.textContent=n?'回答':i===count-1?'当前最后的问题很短。':i+'太阳光为什么会在傍晚时分呈现不同颜色？';
      list.append(el);
    }
  },count);
  await append(1);await nav.locator('.turn.new').waitFor();
  await append(60);await eventually(async()=>await turns.count()===64,'Populate the question list');
  await nav.evaluate(el=>el.scrollTop=el.scrollHeight);
  const newest=root.locator('.newest');
  await eventually(async()=>await newest.isVisible()&&/上方/.test(await newest.textContent()),'Reach an earlier unread reply');
  const last=await turns.last().boundingBox();
  await page.mouse.click(last.x+last.width/2,last.y+last.height/2);
  assert.equal(await turns.last().getAttribute('aria-current'),'true','The unread action intercepted the last question');
  await newest.click();
  assert.equal(await turns.last().getAttribute('aria-current'),'true','Unread text changed the selected answer');
  await nav.locator('.turn.new').first().click();

  const drag=async delta=>{
    const handle=await root.locator('.resize-handle').boundingBox(),x=handle.x+handle.width/2;
    await page.mouse.move(x,handle.y+50);await page.mouse.down();
    await page.mouse.move(x+delta,handle.y+50,{steps:5});await page.mouse.up();await settle();
  };
  await drag(-260);
  const selected=turns.nth(40),browsed=turns.nth(14);
  await selected.evaluate(n=>n.scrollIntoView({block:'center'}));await selected.click();
  const y=async el=>(await el.boundingBox()).y;
  const initial=await selected.boundingBox();
  await drag(260);
  assert.ok((await selected.boundingBox()).height<initial.height,'The fixture should change line wrapping');
  assert.ok(Math.abs(await y(selected)-initial.y)<3,'Widening moved the selected question');
  await browsed.evaluate(n=>n.scrollIntoView({block:'start'}));
  const top=await y(browsed);
  await drag(-260);
  assert.ok(Math.abs(await y(browsed)-top)<3,'Narrowing moved the manually browsed question');
  assert.equal(await selected.getAttribute('aria-current'),'true');
  console.log('PASS · unobstructed last question and long-list position when dragging the divider');
};
