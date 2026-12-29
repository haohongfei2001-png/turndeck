// Use only synthetic, intercepted forms. Never grant the browser microphone access.
module.exports = async (page,url,otherUrl,assert,eventually) => {
  const root=page.locator('#turndeck-root'), entry=root.locator('.entry');
  const drafts=root.locator('.draft textarea'), first=drafts.first(), add=root.locator('[data-td-add]');
  const sent=()=>page.evaluate(()=>window.fixture.sent);
  const start=async path=>{await page.goto(path);await require('./enter.cjs')(entry);await first.waitFor()};
  await page.setViewportSize({width:1440,height:900});
  await start(url);
  const file=page.locator('#associated-file'),editor=page.locator('#prompt-textarea');
  await page.evaluate(()=>{
    const f=document.querySelector('form');
    f.id='compose';
    f.insertAdjacentHTML('beforebegin','<input id="associated-file" type="file" name="file" form="compose">');
    f.insertAdjacentHTML('afterend','<form id="other"></form>');
  });
  await file.setInputFiles({name:'offline.txt',mimeType:'text/plain',buffer:Buffer.from('test')});
  await first.fill('text-only');
  await root.locator('.composer-note').waitFor();
  assert.ok(await root.locator('.send').isDisabled());
  await first.press('Enter');
  assert.equal(await editor.textContent(),'');
  assert.equal(await first.inputValue(),'text-only');
  assert.deepEqual(await sent(),[]);
  assert.equal(await file.evaluate(f=>new FormData(f.form).get('file').name),'offline.txt');
  // An upload can finish between insertion into the editor and the actual click.
  await file.setInputFiles([]);
  await root.locator('.send:enabled').waitFor();
  assert.deepEqual(await sent(),[]);
  await editor.evaluate(e=>e.addEventListener('input',()=>{
    const dt=new DataTransfer();
    dt.items.add(new File(['test'],'late.txt'));
    document.querySelector('#associated-file').files=dt.files;
  },{once:true}));
  await first.press('Enter');
  await root.locator('.composer-note').waitFor();
  assert.equal(await entry.isVisible(),false);
  await root.locator('.more').click();await root.locator('.return-action').click();await entry.waitFor();
  assert.deepEqual(await sent(),[]);
  assert.equal(await file.evaluate(f=>f.files[0].name),'late.txt');
  assert.equal(await first.count(),0);
  await editor.fill('');
  await file.evaluate(f=>f.setAttribute('form','other'));
  await page.locator('#compose button').evaluate(b=>b.ariaLabel='Send prompt');
  await require('./enter.cjs')(entry);
  assert.equal(await first.inputValue(),'text-only');
  await first.press('Enter');
  await eventually(async()=>await first.inputValue()==='','An unrelated form must not block sending');
  assert.deepEqual(await sent(),['text-only']);
  console.log('PASS · associated file controls before and during send, unrelated form and English send');

  await start('https://chatgpt.com/uc/test-guest-reader');
  const native=page.locator('#mobile-composer-prompt');
  const websiteInput=v=>native.evaluate((e,v)=>{e.value=v;e.dispatchEvent(new InputEvent('input',{bubbles:true}))},v);
  await websiteInput('    \n');
  await first.fill('只发文字');
  await root.locator('.composer-note').waitFor();
  assert.ok(await root.locator('.send').isDisabled());
  await first.press('Enter');
  assert.deepEqual(await sent(),[]);
  assert.equal(await native.inputValue(),'    \n');
  await websiteInput('');
  await root.locator('.send:enabled').waitFor();
  // A site edit without events is still checked again at handoff.
  await native.evaluate(e=>e.value='    \n');
  await first.press('Enter');
  await root.locator('.status:not(:empty),.composer-note').first().waitFor();
  assert.deepEqual(await sent(),[]);
  assert.equal(await native.inputValue(),'    \n');
  await websiteInput('');await root.locator('.send:enabled').waitFor();
  for(const [name,caption] of [['开始语音','语音'],['发送','录音']]){
    await page.locator('form button').evaluate((b,[name,caption])=>{
      b.type='button';
      b.ariaLabel=name;b.textContent=caption;
      b.onclick=()=>window.fixture.actions++;
    },[name,caption]);
    await first.press('Enter');
    await root.locator('.composer-note').waitFor();
    assert.equal(await entry.isVisible(),false);
    await root.locator('.more').click();await root.locator('.return-action').click();await entry.waitFor();
    assert.equal(await page.evaluate(()=>window.fixture.actions),0,'Misleading send ID clicked a voice control');
    assert.equal(await first.count(),0);
    await native.fill('');
    await require('./enter.cjs')(entry);
    assert.equal(await first.inputValue(),'只发文字');
  }
  assert.deepEqual(await sent(),[]);
  console.log('PASS · preserved native whitespace and rejected conflicting voice and recording controls');

  await start(otherUrl);
  await page.evaluate(()=>{
    const f=document.querySelector('form'), normal=f.onsubmit;
    f.onsubmit=event=>{
      event.preventDefault();
      const editor=document.querySelector('#prompt-textarea');
      window.fixture.sent.push(editor.innerText);
      editor.replaceChildren();
      f.onsubmit=normal;
    };
  });
  const message='还未收到回执';
  await first.fill(message);
  await first.press('Enter');
  await eventually(async()=>(await sent()).length===1,'Original send');
  await require('./enter.cjs').leave(root);await require('./enter.cjs')(entry);
  const check=async d=>{
    assert.equal(await d.inputValue(),message);
    await d.press('Enter');
    await root.locator('.check-delivery').waitFor({timeout:2000});
    assert.deepEqual(await sent(),[message]);
  };
  await first.press('End');await first.press('x');await first.press('Backspace');
  await check(first);
  for(const inputType of ['historyUndo','insertFromPaste']){
    await first.fill('修改');
    await first.evaluate((e,{text,inputType})=>{
      e.value=text;
      e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType,data:text}));
    },{text:message,inputType});
    await check(first);
  }
  await first.fill('临时改写');
  await add.click();await drafts.last().fill('一份无关的草稿');
  await root.locator('.remove').last().click();
  await first.fill(message);await check(first);
  await add.click();
  assert.deepEqual(await drafts.evaluateAll(rows=>rows.map(el=>el.value)),[message,''],
    'Clicking Add beside a delivery check must create a fresh editor and preserve the unresolved text');
  await drafts.last().fill(message);
  assert.equal(await root.locator('.check-delivery').count(),0,'An independent draft is not a retry');
  await drafts.last().fill('另一个问题');await drafts.last().press('Enter');
  await eventually(async()=>await drafts.count()===1,'A different question should not require confirmation');
  assert.equal(await first.inputValue(),message);
  assert.deepEqual(await sent(),[message,'另一个问题']);
  console.log('PASS · unconfirmed owner survives backspace, undo, paste and a second matching draft');

  await start(url);
  const text=Array.from({length:60},(_,i)=>'B'+i).join('\n');
  await first.fill('A');await add.click();await drafts.last().fill(text);await add.click();await drafts.last().fill('C');
  const long=drafts.nth(1);
  await long.scrollIntoViewIfNeeded();
  const state=e=>[e.selectionStart,e.selectionEnd,e.selectionDirection,e.scrollTop,e.clientHeight];
  await long.evaluate(e=>{e.focus();e.setSelectionRange(40,49,'backward');e.scrollTop=165});
  const before=await long.evaluate(state);
  await root.locator('.remove').nth(1).click();
  await add.click();await drafts.last().fill('D');
  await first.press('Enter');
  await eventually(async()=>await drafts.count()===2,'A should have been sent');
  await root.locator('.dock .undo').click();
  assert.deepEqual(await drafts.evaluateAll(rows=>rows.map(el=>el.value)),[text,'C','D']);
  assert.deepEqual(await first.evaluate(state),before);
  await page.keyboard.insertText('X');
  assert.equal(await first.inputValue(),text.slice(0,40)+'X'+text.slice(49));
  assert.deepEqual(await sent(),['A']);
  console.log('PASS · undo restores draft order, selection, scroll and editor size after adding and sending');
};
