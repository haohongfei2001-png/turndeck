// Hit test the running UI. All messages and controls are local to the fixture.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const root=page.locator('#turndeck-root'),one=s=>root.locator(s).first();
  const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const viewport=async(width,height)=>{await page.setViewportSize({width,height});await settle()};
  const click=async s=>one(s).click();
  const active=el=>el.evaluate(n=>n.getRootNode().activeElement===n);
  const drafts=root.locator('textarea');
  await viewport(930,660);
  await page.goto(url);
  await require('./enter.cjs')(one('.entry'));
  await click('.turn');
  await page.addStyleTag({content:'section{padding-inline:0} #original-action{float:right;width:32px;font-size:14px;line-height:16px;padding:6px 0;white-space:nowrap}'});
  const original=page.locator('#original-action');
  await original.evaluate(n=>n.textContent='引用');
  const menu=one('.more');
  await page.locator('#scroll').evaluate((scroller,y)=>{
    scroller.scrollTop=document.querySelector('#original-action').getBoundingClientRect().top-y;
  },(await menu.boundingBox()).y+1);
  await settle();
  const target=await original.boundingBox(),more=await menu.boundingBox();
  assert.ok(Math.abs(target.y-more.y)<3 && target.x+target.width<=more.x,'Do not overlap a native action at the reading edge');
  await page.mouse.click(target.x+target.width/2,target.y+target.height/2);
  assert.equal(await page.evaluate(()=>fixture.actions),1);
  assert.ok(await one('.choices').isHidden());
  await menu.click();await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
  assert.ok(await active(one('.collapse-action')));
  await viewport(700,720);
  assert.ok(await active(menu));
  await page.keyboard.press('ArrowDown');
  assert.ok(await active(one('.search-action')));
  await page.keyboard.press('Escape');
  console.log('PASS · native right-edge action and a keyboard menu interrupted by a resize');

  await viewport(1070,680);await drafts.first().fill('第一份');
  await click('[data-td-add]');await drafts.last().fill('请接着读\n第二行\n第三行\n第四行\n第五行');
  await click('.fold-drafts');
  await menu.click();await click('.search-action');await one('.search input').fill('蓝色');
  await page.keyboard.press('Enter');
  for(const [width,height] of [[960,580],[960,460],[960,410],[960,390],[960,340],[700,340],[700,400]]){
    await viewport(width,height);
    if(await one('.pencil[aria-expanded=false]').isVisible())await click('.pencil');
    const visible=one('.draft:not([hidden]) .send');
    assert.ok(await visible.evaluate(el=>{
      const box=el.getBoundingClientRect(),group=el.closest('.drafts').getBoundingClientRect();
      const hit=el.getRootNode().elementFromPoint(box.x+box.width/2,box.y+box.height/2);
      return box.top>=group.top && box.bottom<=group.bottom && box.bottom<=innerHeight && el.contains(hit);
    }),'Send must remain reachable at '+width+' × '+height);
  }
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  console.log('PASS · folded multiline editor with search in short and compact windows');

  await viewport(1146,720);
  await page.goto(otherUrl);await require('./enter.cjs')(one('.entry'));
  await page.evaluate(()=>{
    for(const [key,text] of [['modelSelector','GPT-5.4 Pro'],['reasoningSelector','扩展思考'],['toolMode','深度研究']]){
      const el=document.createElement('button');el.type='button';el.dataset[key]='';
      el.textContent=text;el.setAttribute('aria-haspopup','menu');document.querySelector('form').append(el);
    }
  });
  await drafts.first().fill('星空');await click('[data-td-add]');await drafts.last().fill('月光');
  await eventually(async()=>await root.locator('.settings').count()===3,'Configuration controls missing');
  for(const width of [900,1146,1250,1440]){
    await viewport(width,720);
    const check=await root.evaluate(el=>{
      const shadow=el.shadowRoot,rect=selector=>shadow.querySelector(selector).getBoundingClientRect();
      const x=rect('.turn span').left;
      const add=rect('[data-td-add]'),addCenter=add.left+add.width/2;
      return [...shadow.querySelectorAll('.settings')].every(b=>b.scrollWidth<=b.clientWidth+1)
        && [...shadow.querySelectorAll('.draft')].every(row=>{
          const n=row.querySelector('textarea'),arrow=row.querySelector('.send').getBoundingClientRect();
          return Math.abs(n.getBoundingClientRect().left+parseFloat(getComputedStyle(n).paddingLeft)-x)<1
            && Math.abs(arrow.left+arrow.width/2-addCenter)<1;
        });
    });
    assert.ok(check,'Clipped configuration label or shifted axes at '+width);
  }
  const enlarge=one('.enlarge'),icon=()=>enlarge.locator('path').getAttribute('d');
  const small=await icon();await enlarge.click();assert.notEqual(await icon(),small);
  await enlarge.click();assert.equal(await icon(),small);
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  console.log('PASS · shared configuration, aligned draft text, action axes and reversible editor glyph');
};
