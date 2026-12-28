// Version changes before the deliberate gesture are transparent. After the
// gesture, neither the selected answer nor keyboard focus defines the target.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),rows=root.locator('.draft textarea');
  const enter=()=>require('./enter.cjs')(root.locator('.entry'));
  const sent=()=>p.evaluate(()=>fixture.sent);
  await p.goto(url);await enter();
  await rows.first().fill('按当前版本提问');
  await p.evaluate(()=>Array.from(document.querySelectorAll('[data-message-id]')).at(-1).dataset.messageId='updated-before-gesture');
  await rows.first().press('Enter');
  await eventually(async()=>(await sent()).length===1,'A previous change must not block a new send');
  await p.evaluate(()=>fixture.finish());
  await eventually(async()=>await rows.first().inputValue()==='','First send was not confirmed');
  assert.deepEqual(await sent(),['按当前版本提问']);
  console.log('PASS · I75 ordinary send follows the version at the gesture without confirmation');

  await p.goto(otherUrl);await enter();
  await rows.first().fill('只提交这一稿');
  await root.locator('[data-td-add]').click();await rows.last().fill('下一稿');
  await p.evaluate(()=>{
    const editor=document.querySelector('#prompt-textarea'),button=document.querySelector('form button');
    editor.addEventListener('input',()=>{button.disabled=true;fixture.inserted=true},{once:true});
  });
  await root.locator('.send').first().click();
  await eventually(async()=>await p.evaluate(()=>fixture.inserted),'No native handoff');
  // A slow, disabled submit control leaves time for the user to keep writing.
  // Exercise normal DOM focus/selection and the actual trusted keyboard.
  await rows.last().evaluate(el=>{
    el.focus();el.setSelectionRange(3,3);
  });
  assert.ok(await rows.last().evaluate(n=>n.getRootNode().activeElement===n&&!n.readOnly));
  assert.equal(await rows.first().evaluate(n=>n.readOnly),true,'The submitted text must remain immutable until delivery');
  await p.keyboard.insertText('继续写');
  await p.evaluate(()=>{document.querySelector('form button').disabled=false});
  await eventually(async()=>(await sent()).length===1,'Editing another draft cancelled a valid in-flight send');
  await p.evaluate(()=>fixture.finish());
  await eventually(async()=>await rows.count()===1,'Second draft did not survive acknowledgement');
  assert.equal(await rows.first().inputValue(),'下一稿继续写');
  assert.equal(await rows.first().evaluate(e=>e.getRootNode().activeElement===e),true);
  assert.deepEqual(await sent(),['只提交这一稿']);
  await p.reload();await enter();
  assert.equal(await rows.first().inputValue(),'下一稿继续写');
  assert.deepEqual(await sent(),[]);
  console.log('PASS · I84 edit another draft during delayed submission, uninterrupted focus and exactly one delivery');
};
