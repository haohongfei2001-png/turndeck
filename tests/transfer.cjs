// Native handoff and long-document control cases, using only synthetic text.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const ui=page.locator('#turndeck-root'),drafts=ui.locator('textarea'),entry=ui.locator('.entry');
  const editor=page.locator('#prompt-textarea'),first=drafts.first();
  const values=()=>drafts.evaluateAll(ns=>ns.map(n=>n.value));
  const action=async name=>{
    await ui.locator('.more').click();await ui.locator('.'+name+'-action').click();await entry.waitFor();
  };
  const native=async()=>{
    await first.focus();await action('native');
    assert.equal(await editor.innerText(),'保留研究问题');
  };
  const submit=async()=>{
    await page.locator('form button').click();await page.evaluate(()=>fixture.finish());await entry.click();
  };
  const sent=()=>page.evaluate(()=>fixture.sent);
  await page.goto(url);await require('./enter.cjs')(entry);
  await first.fill('保留研究问题');await ui.locator('[data-td-add]').click();await drafts.last().fill('第二稿');
  for(const clear of [false,true]){
    await native();
    await editor.selectText();
    if(clear)await page.keyboard.press('Backspace');
    await page.keyboard.insertText('明天天气？');await submit();
    assert.deepEqual(await values(),['保留研究问题','第二稿']);
    assert.deepEqual(await sent(),['明天天气？']);
    await page.reload();await drafts.last().waitFor();
    assert.deepEqual(await values(),['保留研究问题','第二稿']);
  }
  await native();
  for(let i=0;i<2;i++){await entry.click();await action('return')}
  await submit();
  await eventually(async()=>await drafts.count()===1,'A round trip must not orphan the transferred draft');
  assert.deepEqual(await sent(),['保留研究问题']);assert.deepEqual(await values(),['第二稿']);
  await page.reload();await first.waitFor();assert.deepEqual(await values(),['第二稿']);
  console.log('PASS · I82 replacement and deletion preserve originals, I83 two view round trips followed by one native send');
  const code=Array(500).fill('const n = 123;').join('\n');
  const mixed='if (x < y && y > 0) {\n  return "<br>";\n}\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n$E = mc^2$';
  await page.evaluate(()=>{
    fixture.events=0;document.querySelector('#prompt-textarea').addEventListener('input',()=>fixture.events++);
  });
  await first.fill(code);await action('native');
  assert.equal(await editor.innerText(),code);assert.deepEqual(await sent(),[]);
  assert.equal(await page.evaluate(()=>fixture.events),1);
  await entry.click();await ui.locator('.take-native').click();
  assert.equal(await first.inputValue(),code);
  for(const [i,text] of [code,mixed].entries()){
    await first.fill(text);await page.evaluate(()=>fixture.events=0);
    if(i)await ui.locator('.send').first().click();else await first.press('Enter');
    await eventually(async()=>(await sent()).length===i+1,'The original form must receive the whole source');
    assert.equal((await sent())[i],text);assert.equal(await page.evaluate(()=>fixture.events),1);
    await page.evaluate(()=>fixture.finish());
    await eventually(async()=>await first.isVisible()&&await first.inputValue()==='','Completed draft was not removed');
  }
  console.log('PASS · I88 500 lines and indented markup intact, one native input event per transfer');
};
