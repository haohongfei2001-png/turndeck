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
  await menu.click();await click('.search-action');await one('.search input').fill('蓝色');
  await page.keyboard.press('Enter');
  await drafts.last().click();
  for(const [width,height] of [[960,580],[960,460],[960,410],[960,390],[960,340],[700,340],[700,400]]){
    await viewport(width,height);
    if(await one('.pencil[aria-expanded=false]').isVisible())await click('.pencil');
    assert.equal(await root.locator('textarea:visible').count(),2,'Compact mode must keep both drafts');
    const sends=root.locator('.draft .send');
    const reachable=el=>{
      const box=el.getBoundingClientRect(),group=el.closest('.drafts').getBoundingClientRect();
      const hit=el.getRootNode().elementFromPoint(box.x+box.width/2,box.y+box.height/2);
      return box.top>=group.top-1 && box.bottom<=group.bottom+1 && box.bottom<=innerHeight && el.contains(hit);
    };
    assert.ok(await sends.last().evaluate(reachable),'Keep the active send reachable at '+width+' × '+height);
    for(const button of await sends.all()){
      await button.scrollIntoViewIfNeeded();
      assert.ok(await button.evaluate(reachable),'Each send must remain reachable at '+width+' × '+height);
    }
  }
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  console.log('PASS · active multiline draft with a neighbour and search in short and compact windows');

  await viewport(1280,814);
  await page.goto(otherUrl);
  const sample='傍晚时地平线变红，头顶却还是蓝色。这两种颜色能用同一个原理解释吗？';
  await page.locator('[data-turn=user] .whitespace-pre-wrap').first().evaluate((n,text)=>{n.textContent=text},sample);
  await require('./enter.cjs')(one('.entry'));
  await drafts.first().waitFor();
  const question=one('.turn span');
  // A remembered split can paint the original fixture before the mutation is observed.
  await eventually(async()=>await question.textContent()===sample,'New question did not reach the rail');
  await settle();
  assert.ok(await question.evaluate(n=>n.scrollWidth<=n.clientWidth+1&&n.scrollHeight<=n.clientHeight+1),
    'The sample question should fit the bubble without clipping or requiring disclosure at desktop width');
  const checkOrigins=async()=>assert.ok(await drafts.evaluateAll(nodes=>{
    const boxes=nodes.map(n=>n.getBoundingClientRect());
    return boxes.every(b=>Math.abs(b.left-boxes[0].left)<1&&Math.abs(b.right-boxes[0].right)<1);
  }),'Editing another draft must keep the writing areas aligned');
  await drafts.first().fill('星空');
  await viewport(960,720);
  const origin=(await drafts.first().boundingBox()).x;
  await click('[data-td-add]');await drafts.last().fill('月光');
  assert.ok(Math.abs((await drafts.first().boundingBox()).x-origin)<1,'Adding a second draft shifted the original text');
  await checkOrigins();
  await drafts.first().fill('从月球上看地球呢？');
  await checkOrigins();
  let previous=0;
  for(const width of [1120,1180,1200,1208,1240,1280,1440]){
    await viewport(width,720);
    const room=await drafts.first().evaluate(n=>n.getBoundingClientRect().width-parseFloat(getComputedStyle(n).paddingLeft));
    assert.ok(room>=previous-1,'Widening the rail reduced the writing area at '+width);
    previous=room;
  }
  console.log('PASS · natural question wrapping, aligned drafts and steady growth through the compact breakpoint');

  await viewport(1146,720);
  await page.evaluate(()=>{
    for(const [key,text] of [['modelSelector','GPT-5.4 Pro'],['reasoningSelector','扩展思考'],['toolMode','深度研究']]){
      const el=document.createElement('button');el.type='button';el.dataset[key]='';
      el.textContent=text;el.setAttribute('aria-haspopup','menu');document.querySelector('form').append(el);
    }
  });
  await eventually(async()=>await root.locator('.settings').count()===3,'Configuration controls missing');
  for(const width of [900,1146,1250,1440]){
    await viewport(width,720);
    const check=await root.evaluate(el=>{
      const shadow=el.shadowRoot;
      const rail=shadow.querySelector('aside').getBoundingClientRect();
      const buttons=[...shadow.querySelectorAll('.settings,[data-td-add]')];
      const accessible=button=>{
        const b=button.getBoundingClientRect();
        return b.left>=rail.left&&b.right<=rail.right&&button.scrollWidth<=button.clientWidth+1&&
          button.contains(shadow.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      };
      const add=shadow.querySelector('[data-td-add]').getBoundingClientRect();
      const arrowX=shadow.querySelector('.send').getBoundingClientRect().left;
      return add.bottom<=shadow.querySelector('.drafts').getBoundingClientRect().top+1
        &&buttons.length===4&&buttons.every(accessible)
        && [...shadow.querySelectorAll('.draft')].every(row=>{
          const input=row.querySelector('textarea').getBoundingClientRect();
          const attach=row.querySelector('.attach'),send=row.querySelector('.send');
          const arrow=send.getBoundingClientRect();
          return Math.abs(arrow.left-arrowX)<1&&input.bottom<=arrow.top&&accessible(attach)&&accessible(send);
        });
    });
    assert.ok(check,'Clipped configuration label or blocked draft action at '+width);
    await checkOrigins();
  }
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  console.log('PASS · shared configuration above aligned editors and reachable attachment and send buttons');
};
