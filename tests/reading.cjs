// I62 and I73. Verify the real scroll target and native form, not just labels.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const root=page.locator('#turndeck-root'),scroll=page.locator('#scroll');
  const pencil=root.locator('.pencil'),pick=root.locator('.pick'),draft=root.locator('textarea').first();
  const query=root.locator('.search input'),outside=root.locator('.outside');
  const y=()=>scroll.evaluate(n=>n.scrollTop);
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.setViewportSize({width:700,height:800});
  await page.goto(url);await root.locator('.entry').click();
  await pencil.click();await draft.fill('再举一个例子');
  assert.ok(await root.locator('.shade').isHidden());
  assert.ok(await root.locator('nav').isHidden());
  await page.mouse.move(619,320);await page.mouse.wheel(0,430);
  await eventually(async()=>await y()>360,'Bottom writer blocked native scrolling');
  await settle();
  const top=await y();
  const rect=await scroll.boundingBox(),editor=await root.locator('.write').boundingBox();
  assert.ok(rect.y+rect.height<=editor.y+1,'The answer extends under the editor');
  const x=rect.x+52;
  await page.mouse.move(x,312);await page.mouse.down();
  await page.mouse.move(x+160,372,{steps:8});await page.mouse.up();
  assert.ok(await page.evaluate(()=>getSelection().toString().length>0));
  await page.evaluate(()=>{
    document.addEventListener('copy',event=>{
      fixture.copied=getSelection().toString();event.preventDefault();
    },{once:true});
  });
  await page.keyboard.press(process.platform==='darwin'?'Meta+c':'Control+c');
  assert.ok(await page.evaluate(()=>fixture.copied?.trim().length>0));
  assert.ok(await draft.isVisible());await draft.focus();await draft.press('End');await draft.press('1');
  assert.equal(await draft.inputValue(),'再举一个例子1');
  await draft.fill('多行输入仍可继续读。\n'.repeat(10));await settle();
  assert.ok(Math.abs(await y()-top)<2);
  await draft.fill('再举一个例子1');await settle();
  assert.ok(Math.abs(await y()-top)<2);
  await pick.click();assert.ok(await root.locator('.shade').isVisible());
  await root.locator('.dismiss').click();assert.ok(await draft.isVisible());
  await draft.evaluate(n=>n.setSelectionRange(1,3,'backward'));await draft.focus();
  for(const width of [1220,700,1220]){
    await page.setViewportSize({width,height:800});await settle();
    assert.deepEqual(await draft.evaluate(n=>[n.getRootNode().activeElement===n,n.selectionStart,n.selectionEnd,n.selectionDirection]),[true,1,3,'backward']);
    assert.ok(await root.locator('.shade').isHidden());
  }
  console.log('PASS · I62 bottom writer, wheel, text selection, drawer and width changes');

  await root.locator('.more').click();await root.locator('.search-action').click();await query.fill('散射');
  const current=await root.locator('.turn[aria-current=true]').getAttribute('data-td-turn');
  const saved=await y();
  await draft.fill('再举一个例子');await draft.press('Enter');
  const state=async re=>eventually(async()=>re.test(await outside.textContent()),'Missing filter status '+re);
  await state(/筛选外.*正在回答/);
  assert.deepEqual(await page.evaluate(()=>fixture.sent),['再举一个例子']);
  await page.evaluate(()=>fixture.finish());await state(/筛选外.*有新回答/);
  // Wait for our receipt before injecting a second, unrelated question.
  // The filtered status can appear one frame before the draft is retired.
  await eventually(async()=>await draft.isEditable()&&await draft.inputValue()==='',
    'The submitted draft must clear exactly once before the next question');
  await page.evaluate(()=>{append('user','补充一下')});
  await state(/等待回答/);
  await page.evaluate(()=>{
    const answer=append('assistant','要继续吗？');
    const prompt=document.createElement('button');
    prompt.textContent='确定';prompt.onclick=()=>fixture.actions++;answer.append(prompt);
    window.promptControl=prompt;
  });
  await state(/有新回答/);
  assert.doesNotMatch(await outside.textContent(),/×|[0-9]/,'Do not show counts for filtered questions');
  assert.ok(await root.locator('.need').isHidden());
  await page.evaluate(()=>promptControl.dataset.requiresUserAction='true');
  await state(/需要操作|需操作/);assert.ok(await root.locator('.need').isVisible());
  assert.doesNotMatch(await outside.textContent(),/有新回答/,'Only the most relevant state belongs in the filter');
  assert.equal(await query.inputValue(),'散射');
  assert.equal(await root.locator('.turn[aria-current=true]').getAttribute('data-td-turn'),current);
  assert.ok(Math.abs(await y()-saved)<2);
  await page.evaluate(()=>{delete promptControl.dataset.requiresUserAction;promptControl.dataset.messageStatus='failed'});
  await state(/异常/);assert.equal(await page.evaluate(()=>fixture.actions),0);
  await query.fill('找不到这个词');await root.locator('.empty').waitFor();await state(/异常/);
  await query.fill('补充一下');await eventually(async()=>!/异常/.test(await outside.textContent()),'A visible result was reported outside the filter');
  await query.fill('散射');await state(/异常/);
  await page.setViewportSize({width:700,height:800});await root.locator('.dismiss').click();
  assert.match(await pick.innerText(),/筛选外/);
  await pick.click();assert.equal(await query.inputValue(),'散射');
  await root.locator('.clear-search').click();
  assert.equal(await outside.textContent(),'');
  await root.locator('.turn').last().click();assert.ok(await root.locator('.shade').isHidden());
  assert.deepEqual(await page.evaluate(()=>fixture.sent),['再举一个例子']);
  console.log('PASS · I73 filtered send, waiting, unread, requests, errors, zero hits and compact state');
  // A native pause, steering or takeover choice belongs to the current task.
  // Returning to that composer must not transfer the next draft or click a choice.
  await page.setViewportSize({width:1240,height:800});await settle();
  await page.evaluate(()=>{
    delete promptControl.dataset.messageStatus;
    promptControl.parentElement.classList.add('result-streaming');
    for(const text of ['补充要求','暂停','修改方向','接管']){
      const control=document.createElement('button');
      control.type='button';control.textContent=text;control.onclick=()=>fixture.actions++;
      document.querySelector('form').append(control);
    }
  });
  await draft.fill('这是下一问');await root.locator('.turn.busy').last().waitFor();
  await draft.press('Enter');
  await root.locator('.more').click();await root.locator('.return-action').click();
  await page.locator('#prompt-textarea').waitFor();
  assert.equal(await page.locator('#prompt-textarea').innerText(),'');
  assert.equal(await page.evaluate(()=>fixture.actions),0);
  await page.getByRole('button',{name:'暂停',exact:true}).click();
  await root.locator('.entry').click();
  assert.equal(await draft.inputValue(),'这是下一问');
  assert.equal(await page.evaluate(()=>fixture.actions),1);
  assert.deepEqual(await page.evaluate(()=>fixture.sent),['再举一个例子']);
  console.log('PASS · current-task controls stay native and keep the next draft intact');
};
