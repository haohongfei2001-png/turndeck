// Check literal data in both directions. All requests go to the local fixture.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),fields=root.locator('.draft textarea'),field=fields.first();
  const enter=()=>require('./enter.cjs')(root.locator('.entry'));
  const sent=()=>p.evaluate(()=>fixture.sent);
  const sample='    if (x < 3) {  \n\n        return 4;\n    }  ';
  await p.goto(url);await enter();
  await field.fill(sample);
  // The browser accepts the whole text, then the native editor changes it
  // before its submit control is ready.
  await p.evaluate(()=>{
    const editor=document.querySelector('#prompt-textarea');
    editor.addEventListener('input',()=>{
      editor.textContent=editor.innerText.trim();
    },{once:true});
  });
  await field.press('Enter');await root.locator('.composer-note').waitFor();
  assert.deepEqual(await sent(),[]);
  await p.reload();await enter();
  assert.equal(await field.inputValue(),sample);
  // The normal fixture models a service trimming the value during submission.
  await root.locator('.send').first().click();
  await eventually(async()=>(await sent()).length===1,'Native form never received the literal text');
  await p.evaluate(()=>fixture.finish());
  assert.deepEqual(await sent(),[sample.trim()]);
  const original=root.locator('.original-note');
  await original.waitFor();
  for(const reload of [false,true]){
    if(reload){await p.reload();await enter();await original.waitFor()}
    assert.equal(await field.inputValue(),sample);
    assert.equal(await field.isEditable(),false);
    assert.equal(await root.locator('.draft[data-original] .send:visible').count(),0);
    const ordinary=root.locator('.draft:not([data-original])');
    assert.equal(await ordinary.count(),1);
    assert.equal(await ordinary.locator('textarea').inputValue(),'');
    assert.equal(await ordinary.locator('.send').isEnabled(),false);
    await field.press('Enter');await field.press('Backspace');await p.waitForTimeout(125);
    assert.equal(await field.inputValue(),sample);
    assert.deepEqual(await sent(),reload?[]:[sample.trim()]);
  }
  await fields.last().fill('继续写另一稿');
  await root.locator('.tools').first().hover();
  await root.locator('.remove').first().click();
  assert.equal(await original.count(),0);
  assert.equal(await fields.count(),1);assert.equal(await field.inputValue(),'继续写另一稿');
  await p.reload();await enter();assert.equal(await original.count(),0);
  console.log('PASS · I92 changed composer blocks submission, changed receipt preserves a read-only copy until explicit removal');
  // Unaltered leading, internal and trailing spaces are a different result.
  await p.goto(otherUrl);await enter();
  await p.evaluate(()=>{
    const form=document.querySelector('form'),old=form.onsubmit;
    form.onsubmit=event=>{
      const text=document.querySelector('#prompt-textarea').innerText;
      old(event);
      fixture.sent[fixture.sent.length-1]=text;
      Array.from(document.querySelectorAll('.whitespace-pre-wrap')).at(-1).textContent=text;
    };
  });
  for(const [i,text] of [sample,'\n    一段原文  \n\n第二段','正常正文'].entries()){
    await field.fill(text);
    await eventually(async()=>await root.locator('.send').first().isEnabled(),'Wait for the native generation to finish');
    await field.press('Enter');
    await eventually(async()=>(await sent()).length===i+1,'Identical text must be accepted');
    await p.evaluate(()=>fixture.finish());
    assert.equal((await sent())[i],text);
    await eventually(async()=>await field.inputValue()===''&&await original.count()===0,'Only altered receipts keep a copy');
  }
  console.log('PASS · I92 matching code, blank lines, trailing spaces and ordinary text clear once');
};
