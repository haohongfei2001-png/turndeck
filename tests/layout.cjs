// User-facing focus, list restoration and compact editing. Operates on browser.cjs's offline conversation.
module.exports = async (page,url,otherUrl,assert,eventually) => {
  const root=page.locator('#turndeck-root'), panel=root.locator('aside');
  const question=root.locator('.turn'),nav=panel.locator('nav');
  const hasFocus=control=>control.evaluate(el=>el.getRootNode().activeElement===el);
  const more=root.locator('.more'),query=root.locator('.search input');
  const pick=root.locator('.pick'),dismiss=root.locator('.dismiss');
  const selected=panel.locator('.selected .turn');
  await page.setViewportSize({width:1060,height:700});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(url);
  await page.locator('.whitespace-pre-wrap').first().waitFor();
  await root.locator('.entry').click();
  await selected.waitFor();
  assert.ok(await hasFocus(selected));
  const fiveLines='读完这段我有个疑问。\n如果初始条件不变，\n只把方向调过来，\n先前的推导还成立吗？\n请指出失效的那一步。';
  await page.locator('[data-turn=user] .whitespace-pre-wrap').nth(1).evaluate((node,text)=>node.textContent=text,fiveLines);
  await eventually(async()=>await question.nth(1).textContent()===fiveLines,'Preserve original line breaks');
  const height=()=>question.nth(1).locator('span').evaluate(el=>Math.round(el.clientHeight/parseFloat(getComputedStyle(el).lineHeight)));
  const disclosure=panel.locator('.expand').nth(1);
  assert.equal(await height(),3);
  await disclosure.click();
  assert.equal(await height(),5);
  assert.equal(await question.first().getAttribute('aria-current'),'true');
  await disclosure.click();
  assert.equal(await height(),3);
  await page.emulateMedia({reducedMotion:'no-preference'});
  const transitions=await disclosure.evaluate(async button=>{
    const samples=[],card=button.closest('.card');
    for(let i=0;i<2;i++){
      button.click();
      for(let frame=0;frame<12;frame++){
        const rect=card.getBoundingClientRect(),next=card.nextElementSibling.getBoundingClientRect();
        samples.push({gap:next.top-rect.bottom,inside:button.getBoundingClientRect().bottom<=rect.bottom+1});
        await new Promise(requestAnimationFrame);
      }
    }
    return samples;
  });
  assert.ok(transitions.every(({gap,inside})=>gap>0&&Math.abs(gap-transitions[0].gap)<1&&inside),
    'Card disclosure must remain in bounds and never overlap or move the next question twice');
  await page.emulateMedia({reducedMotion:'reduce'});
  await more.press('ArrowDown');
  assert.ok(await hasFocus(root.locator('.search-action')));
  assert.deepEqual(await root.locator('.choices button:visible').evaluateAll(bs=>bs.map(b=>
    Array.from(b.classList).find(cls=>cls.endsWith('-action')))),
    ['search-action','collapse-action','return-action']);
  await page.keyboard.press('ArrowUp');
  assert.ok(await hasFocus(root.locator('.return-action')));
  await page.keyboard.press('Escape');
  assert.ok(await hasFocus(more));
  // The reader can be browsing a different part of the list than the current answer.
  await page.evaluate(()=>{
    for(let n=0;n<30;n++){
      for(const role of ['user','assistant']){
        const turn=document.querySelector('[data-turn='+role+']').cloneNode(true);
        turn.dataset.turnId=turn.dataset.testid=role+'-'+n;
        const message=turn.querySelector('[data-message-author-role]');
        message.dataset.messageId=role+'-message-'+n;
        message.firstElementChild.textContent=(role==='user'?'不同段落的补充提问 ':'回答 ')+n;
        document.querySelector('#thread-list').append(turn);
      }
    }
  });
  await eventually(async()=>await question.count()===33,'Expected a long question list');
  await nav.evaluate(n=>n.scrollTop=412);
  await more.click();await root.locator('.search-action').click();
  for(const field of [query,panel.locator('textarea').first()]){
    const ratio=await field.evaluate(input=>{
      const luminance=rgb=>rgb.match(/\d+/g).map(n=>n/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
        .reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
      const style=getComputedStyle(input,'::placeholder');
      return (luminance(getComputedStyle(input.parentElement).backgroundColor)+.05)/(luminance(style.color)+.05);
    });
    assert.ok(ratio>=4.5,'Light placeholder has insufficient contrast: '+ratio);
  }
  await query.fill('月球');
  await query.fill('');
  assert.ok(Math.abs(await nav.evaluate(n=>n.scrollTop)-412)<2,'Clearing the last letter should restore the list');
  await query.fill('月球');
  await root.locator('.clear-search').click();
  assert.ok(Math.abs(await nav.evaluate(n=>n.scrollTop)-412)<2,'Cancel search should preserve list position');
  assert.ok(await hasFocus(panel.locator('nav :focus')));
  console.log('PASS · menu navigation and independent question list position');

  await page.setViewportSize({width:500,height:380});
  await pick.click();
  assert.equal(await panel.getAttribute('role'),'dialog');
  assert.ok(await hasFocus(selected),'Drawer focus remained behind the shade');
  await page.keyboard.press('Shift+Tab');
  assert.ok(await hasFocus(dismiss));
  await page.keyboard.press('Tab');
  assert.ok(await hasFocus(question.first()));
  await dismiss.click();
  assert.ok(await hasFocus(pick));
  await root.locator('.pencil').click();
  const draft=panel.locator('textarea').last();
  await draft.fill('一行较长的内容，换行后继续写下一条提问。\n'.repeat(8));
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const available=await panel.evaluate(p=>{
    const last=[...p.querySelectorAll('.draft')].at(-1);
    const send=last.querySelector('.send').getBoundingClientRect();
    const group=last.parentElement.getBoundingClientRect();
    return send.bottom<=group.bottom+1 && send.top>=group.top;
  });
  assert.ok(available,'The multiline bottom editor must keep the send action visible');
  await root.locator('.pencil').click();
  await more.click();await root.locator('.search-action').click();
  assert.ok(await hasFocus(query));
  assert.ok((await nav.boundingBox()).height>=90);
  assert.ok(await draft.isHidden(),'The question drawer should not duplicate the editor');
  await page.keyboard.press('Escape');
  await nav.evaluate(n=>n.scrollTop=86);
  await disclosure.click();
  assert.ok((await question.nth(1).locator('span').boundingBox()).y>=(await nav.boundingBox()).y,
    'A partly scrolled card should reveal its first line when expanded');
  await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
  assert.ok(await hasFocus(pick));
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({reducedMotion:'no-preference'});
  console.log('PASS · drawer keyboard boundaries, visible dismissal and compact editor');

  const drafts=panel.locator('textarea'),add=panel.locator('[data-td-add]');
  for(const value of ['已清空','海水','气温']){
    await drafts.last().fill(value);
    await add.click();
    assert.ok(await hasFocus(drafts.last()));
  }
  await drafts.first().fill('');
  await add.click();
  assert.ok(await hasFocus(drafts.last()),'Reuse the trailing empty draft');
  assert.equal(await panel.locator('textarea:visible').count(),4);
  await drafts.last().click();await drafts.first().click();
  assert.ok(await hasFocus(drafts.first()),'Two empty editors must remain independently selectable');
  assert.deepEqual(await drafts.evaluateAll(rows=>rows.map(r=>r.value)),['','海水','气温','']);
  console.log('PASS · disclosure frames, light placeholders and four inline drafts');
};
