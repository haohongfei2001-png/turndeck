module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),entry=root.locator('.entry'),draft=root.locator('textarea').first();
  const native=p.locator('#prompt-textarea'),more=root.locator('.more');
  await p.goto(url);await entry.click();await draft.fill('只属于前一问');
  await draft.press('Escape');
  assert.ok(await draft.isVisible(),'Esc without a transient layer must preserve the split reader');
  assert.equal(await draft.inputValue(),'只属于前一问');
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  await p.reload();await draft.waitFor();
  assert.equal(await draft.inputValue(),'只属于前一问');
  assert.equal(await root.locator(':focus').count(),0,'Auto open took keyboard focus');
  await more.click();await root.locator('.collapse-action').click();
  await p.evaluate(path=>{history.pushState({},'',path);fixture.loadThread()},otherUrl);
  await draft.waitFor();assert.equal(await draft.inputValue(),'');
  // Inspecting the selected original is local to that question. It must
  // not give the original composer focus or revoke the reader preference.
  await root.locator('.selected .turn').hover();
  await root.locator('.selected .source-action').click();
  await entry.waitFor();
  assert.equal(await native.evaluate(el=>document.activeElement===el),false);
  await native.fill('在这里继续编辑');await p.waitForTimeout(200);
  assert.equal(await entry.isVisible(),true);
  await p.evaluate(()=>history.pushState({},'','/'));
  await entry.waitFor({state:'hidden'});
  await p.evaluate(path=>{history.pushState({},'',path);fixture.loadThread()},url);
  await entry.waitFor();
  assert.equal(await native.innerText(),'在这里继续编辑');
  // Clearing native text is an edit on this visit. Blurring the empty
  // composer must not give late auto-open another chance to take over.
  await native.evaluate(e=>e.addEventListener('beforeinput',ev=>{
    if(ev.isTrusted)window.editedHere=true;
  },{once:true}));
  await native.fill('');
  await native.evaluate(async e=>{
    e.blur();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  assert.equal(await p.evaluate(()=>window.editedHere),true);
  assert.equal(await native.innerText().then(text=>text.trim()),'');
  assert.equal(await entry.isVisible(),true);
  assert.equal(await draft.isVisible(),false);
  // The cancellation is per visit. The saved view and original draft survive.
  await p.reload();await draft.waitFor();
  assert.equal(await draft.inputValue(),'只属于前一问');
  await more.click();await root.locator('.return-action').click();
  await p.reload();await entry.waitFor();assert.equal(await draft.isVisible(),false);
  await entry.click();await draft.waitFor();
  // New chat starts with the site's own composer. No answer exists yet.
  await p.evaluate(()=>{
    history.pushState({},'','/');
    document.querySelector('#thread-list').replaceChildren();
    document.querySelector('form').removeAttribute('data-conversation-id');
  });
  await entry.waitFor({state:'hidden'});await native.fill('原生首问');
  await p.evaluate(path=>{
    history.pushState({},'',path);
    document.querySelector('form').requestSubmit();
    window.fixture.finish();
  },otherUrl);
  await entry.waitFor();
  assert.ok(await native.evaluate(el=>document.activeElement===el));
  await native.evaluate(el=>el.blur());
  await draft.waitFor();
  assert.equal(await root.locator('.turn').innerText(),'原生首问');
  assert.deepEqual(await p.evaluate(()=>fixture.sent),['原生首问']);
  console.log('PASS · remembered split view, native focus, reload, collapse, switch, explicit exit and first question');
};
