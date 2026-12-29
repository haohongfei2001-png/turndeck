module.exports=async(page,url,otherUrl,assert,eventually)=>{
  await page.goto(url);
  const ui=page.locator('#turndeck-root'), drafts=ui.locator('.draft textarea');
  const a=drafts.first(),b=drafts.last();
  await require('./enter.cjs')(ui.locator('.entry'));
  await a.click();await page.keyboard.type('Do not send');
  await ui.locator('[data-td-add]').click();await page.keyboard.type('Please answer');
  await a.press('End');await page.keyboard.type(' first');await b.click();
  const expect=async text=>{
    assert.deepEqual(await drafts.evaluateAll(es=>es.map(e=>e.value)),['Do not send first',text]);
    assert.ok(await b.evaluate(e=>e.getRootNode().activeElement===e));
    assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  };
  const modifier=process.platform==='darwin'?'Meta':'Control';
  await page.keyboard.press(modifier+'+z');await expect('');
  await page.keyboard.press(modifier+'+z');await expect('');
  await page.keyboard.press('Enter');await expect('');
  await page.keyboard.press(modifier+'+Shift+z');await expect('Please answer');
  const block=Array(500).fill('  示例 <b> & 🧪  ').join('\n');
  await b.evaluate(e=>e.setSelectionRange(2,8,'backward'));
  await page.keyboard.insertText(block);
  await expect('Pl'+block+'nswer');
  await page.keyboard.press(modifier+'+z');await expect('Please answer');
  assert.deepEqual(await b.evaluate(e=>[e.selectionStart,e.selectionEnd,e.selectionDirection]),[2,8,'backward']);
  await page.keyboard.press(modifier+'+Shift+z');await expect('Pl'+block+'nswer');
  await page.keyboard.press(modifier+'+z');await expect('Please answer');
  // Ask Chromium's editor to invoke its own native command (no shortcut).
  const devtools=await page.context().newCDPSession(page);
  try{
    await devtools.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Unidentified',commands:['Undo']});
    await expect('');
  }finally{await devtools.detach()}
  await page.keyboard.type('Only this draft');
  await page.keyboard.press('Enter');
  await eventually(async()=>await page.evaluate(()=>fixture.sent.length===1),'Target send');
  assert.deepEqual(await page.evaluate(()=>fixture.sent),['Only this draft']);
  await page.evaluate(()=>fixture.finish());
  await eventually(async()=>await drafts.count()===1,'Target response');
  await page.reload();await require('./enter.cjs')(ui.locator('.entry'));
  assert.equal(await a.inputValue(),'Do not send first');
  console.log('PASS · I74 isolated undo and redo, exhausted history, native editor command and subsequent Enter');
};
