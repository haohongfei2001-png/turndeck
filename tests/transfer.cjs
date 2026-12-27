// Independent native editing and long-document control cases, using only synthetic text.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const ui=page.locator('#turndeck-root'),drafts=ui.locator('textarea'),entry=ui.locator('.entry');
  const editor=page.locator('#prompt-textarea'),first=drafts.first();
  const values=()=>drafts.evaluateAll(ns=>ns.map(n=>n.value));
  const exitReader=async()=>{
    await ui.locator('.more').click();await ui.locator('.return-action').click();await entry.waitFor();
  };
  const native=async()=>{
    await first.focus();await exitReader();
    assert.equal(await editor.evaluate(e=>document.activeElement===e),false);
    assert.equal((await editor.innerText()).trim(),'');
  };
  const submit=async()=>{
    await page.locator('form button').click();await page.evaluate(()=>fixture.finish());await entry.click();
  };
  const sent=()=>page.evaluate(()=>fixture.sent);
  await page.goto(url);await require('./enter.cjs')(entry);
  await first.fill('保留研究问题');await ui.locator('[data-td-add]').click();await drafts.last().fill('第二稿');
  for(const clear of [false,true]){
    await native();
    await editor.fill('独立输入');await editor.selectText();
    if(clear)await page.keyboard.press('Backspace');
    await page.keyboard.insertText('明天天气？');await submit();
    assert.deepEqual(await values(),['保留研究问题','第二稿']);
    assert.deepEqual(await sent(),['明天天气？']);
    await page.reload();await drafts.last().waitFor();
    assert.deepEqual(await values(),['保留研究问题','第二稿']);
  }
  await native();await editor.fill('保留研究问题');
  for(let i=0;i<2;i++){await entry.click();await exitReader()}
  await submit();
  assert.deepEqual(await sent(),['保留研究问题']);
  assert.deepEqual(await values(),['保留研究问题','第二稿']);
  await page.reload();await first.waitFor();assert.deepEqual(await values(),['保留研究问题','第二稿']);
  await ui.locator('.tools').last().hover();
  await ui.locator('.remove').last().click();
  console.log('PASS · I82/I83 independent native edits and identical native submissions preserve both drafts across reload');
  const code=Array(500).fill('const n = 123;').join('\n');
  const mixed='if (x < y && y > 0) {\n  return "<br>";\n}\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n$E = mc^2$';
  await page.evaluate(()=>{
    fixture.events=0;document.querySelector('#prompt-textarea').addEventListener('input',()=>fixture.events++);
  });
  await first.selectText();await page.keyboard.insertText(code);await exitReader();
  assert.equal((await editor.innerText()).trim(),'');assert.deepEqual(await sent(),[]);
  assert.equal(await page.evaluate(()=>fixture.events),0);
  await entry.click();
  assert.equal(await first.inputValue(),code);
  for(const [i,text] of [code,mixed].entries()){
    if(i)await first.fill(text);
    await page.evaluate(()=>fixture.events=0);
    if(i)await ui.locator('.send').first().click();else await first.press('Enter');
    await eventually(async()=>(await sent()).length===i+1,'The original form must receive the whole source');
    assert.equal((await sent())[i],text);assert.equal(await page.evaluate(()=>fixture.events),1);
    await page.evaluate(()=>fixture.finish());
    await eventually(async()=>await first.isVisible()&&await first.inputValue()==='','Completed draft was not removed');
  }
  console.log('PASS · I88 500 lines and indented markup intact, one native input event per transfer');
};
