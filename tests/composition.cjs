// Check full-page geometry and the live editor, including native CJK line breaks.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const root=page.locator('#turndeck-root'),panel=root.locator('aside');
  const drafts=root.locator('textarea'),first=drafts.first(),last=drafts.last();
  const send=root.locator('[data-td-send]'),turns=root.locator('.turn');
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  await page.setViewportSize({width:1420,height:860});
  await page.goto(url);
  await page.locator('#ds-sidebar').evaluate(el=>el.style.width='246px');
  await root.locator('.entry').click();
  await first.waitFor();
  const bounds=async()=>panel.evaluate(p=>{
    const rect=sel=>p.querySelector(sel).getBoundingClientRect();
    return [rect('nav').bottom,rect('.draft').height,rect('textarea').left,rect('.send').right,rect('.send').top];
  });
  const blank=await bounds();
  await first.focus();
  for(const value of ['问','下一步呢？','','光学']){
    await first.fill(value);
    assert.equal(await root.locator('[data-td-add]').isVisible(),true,
      'Add depends on the number of drafts, including empty ones');
    assert.deepEqual(await bounds(),blank,'The first glyph or clearing a draft shifted the controls or list');
  }
  await root.locator('[data-td-add]').click();
  await last.fill('日落呢？');
  await last.evaluate(n=>n.setSelectionRange(1,3,'backward'));
  for(const width of [1420,1146,700,1146,1420]){
    await page.setViewportSize({width,height:860});await settle();
    const editing=await last.evaluate(el=>[el.getRootNode().activeElement===el,el.selectionStart,el.selectionEnd,el.selectionDirection]);
    assert.deepEqual(editing,[true,1,3,'backward']);
    const side=await page.locator('#ds-sidebar').boundingBox(),rail=await panel.boundingBox();
    const answer=await page.locator('#scroll').boundingBox();
    assert.ok(Math.abs(rail.x-side.x-side.width)<1.5);
    if(width===700){
      assert.equal(await panel.getAttribute('role'),null);
      assert.ok(await root.locator('.shade').isHidden());
      assert.ok(answer.y+answer.height<=rail.y+1);
    }
    else{
      assert.ok(Math.abs(answer.x-rail.x-rail.width)<1.5);
      assert.ok(answer.width>=470,'A default rail must leave room for reading');
    }
    const positions=await root.locator('.draft').evaluateAll(rows=>rows.map(row=>{
      const text=row.querySelector('textarea').getBoundingClientRect();
      const tools=row.querySelector('.tools').getBoundingClientRect();
      const style=getComputedStyle(row);
      const room=row.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
      return [row.offsetHeight,tools.top>=text.bottom,text.width>=room-1&&text.width<=room+1];
    }));
    assert.ok(positions.every(([h,separate,full])=>h===blank[1]&&separate&&full),'Every draft needs a full-width writing area and a separate action row');
    if(width===700)continue;
    const heading=turns.nth(1).locator('span');
    assert.equal(await heading.evaluate(el=>Math.round(el.clientHeight/parseFloat(getComputedStyle(el).lineHeight))),3);
    const expand=root.locator('.expand').nth(1);
    assert.ok(await expand.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return el.getRootNode().elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===el;
    }));
  }
  const short=await send.last().boundingBox();
  await root.locator('.draft').last().hover();
  assert.deepEqual(await send.last().boundingBox(),short,'Hover moved the send button');
  for(const text of ['第一行\n第二行','阈值附近 '.repeat(25),'https://example.org/'+ 'x'.repeat(180)]){
    await last.fill(text);
    const input=await last.boundingBox(),action=await send.last().boundingBox();
    assert.ok(action.y>=input.y+input.height&&Math.abs(action.x-short.x)<1,'Long draft must leave the controls below the text');
    assert.ok(await last.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.clientHeight>=48));
    assert.equal(await first.inputValue(),'光学');
  }
  await last.fill('短句');
  assert.deepEqual(await send.last().boundingBox(),short);
  assert.deepEqual(await page.evaluate(()=>window.fixture.sent),[]);
  console.log('PASS · first glyph, short and wrapped drafts, three-column and compact editing geometry');
};
