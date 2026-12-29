module.exports = async (p,url,otherUrl,assert,eventually)=>{
  await p.emulateMedia({colorScheme:'light'});
  await p.goto(url);
  const root=p.locator('#turndeck-root'),entry=root.locator('.entry'),draft=root.locator('textarea').first();
  const dark=()=>root.evaluate(host=>host.hasAttribute('data-dark'));
  await p.addStyleTag({content:'@media(prefers-color-scheme:dark){ body {background:#202020} }'});
  await entry.click();
  const original=await root.locator('.turn').first().innerText();
  const widths=await p.evaluate(()=>{
    const answer=document.querySelector('[data-td-answer]');
    const inner=answer.querySelector('.markdown');
    const sample=document.createElement('div');
    sample.className='mx-auto thread-content-max-width';
    sample.style.cssText='width:100%;max-width:240px';inner.append(sample);
    const size=()=>[answer.offsetWidth,sample.offsetWidth];
    const start=size();document.documentElement.setAttribute('data-td-wide','');
    const wide=size();document.documentElement.removeAttribute('data-td-wide');
    const end=size();sample.remove();return {start,wide,end};
  });
  assert.ok(widths.wide[0]>widths.start[0],'The outer answer should widen');
  assert.equal(widths.wide[1],240,'Native component width changed');
  assert.deepEqual(widths.end,widths.start);
  const text='查找问题 · Do not translate this draft.';
  await draft.fill(text);await draft.evaluate(el=>el.setSelectionRange(3,10,'backward'));
  await p.emulateMedia({colorScheme:'dark'});
  await eventually(dark,'No change on an idle page when OS appearance changed');
  await p.evaluate(()=>document.documentElement.dataset.theme='light');
  await eventually(async()=>!(await dark()),'Explicit site theme should take priority');
  await p.evaluate(()=>delete document.documentElement.dataset.theme);
  await eventually(dark,'Return to system theme');
  await p.emulateMedia({colorScheme:'light'});
  await eventually(async()=>!(await dark()),'System light theme was not restored');
  for(const lang of ['en-US','zh-CN','en-US']){
    await p.evaluate(v=>document.documentElement.lang=v,lang);
    const en=lang==='en-US';
    await eventually(async()=>await draft.getAttribute('placeholder')===(en?'Ask a follow-up…':'继续提问…'),'Draft prompt language');
    assert.equal(await draft.getAttribute('aria-description'),en?'Drafts stay in this tab only':'草稿仅在当前标签页内保留');
    assert.equal(await root.locator('.search-action').textContent(),en?'Find questions and answers':'查找问题和回答');
    assert.equal(await root.locator('.return-action').getAttribute('aria-label'),en?'Restore conversation':'返回原对话');
    assert.equal(await root.locator('.turn').first().innerText(),original);
    assert.equal(await root.locator('.expand').first().textContent(),en?'More':'展开');
    assert.deepEqual(await draft.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd,el.selectionDirection,el.getRootNode().activeElement===el]),[text,3,10,'backward',true]);
  }
  await require('./enter.cjs').leave(root);await entry.click();
  assert.equal(await draft.inputValue(),text);
  assert.equal(await draft.getAttribute('aria-label'),'Draft 1');
  console.log('PASS · idle appearance changes and live language updates preserve draft, selection and focus');
};
