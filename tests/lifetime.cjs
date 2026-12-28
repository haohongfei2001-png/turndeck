// Exercise immediate route changes and the original ChatGPT controls.
module.exports = async (page,url,otherUrl,assert,eventually) => {
  const root=page.locator('#turndeck-root'),entry=root.locator('.entry');
  const draft=root.locator('textarea'),panel=root.locator('aside');
  const texts=()=>draft.evaluateAll(els=>els.map(el=>el.value));
  await page.goto(url);
  await require('./enter.cjs')(entry);
  await draft.first().fill('A');
  for(const text of ['B','C']){
    await root.locator('[data-td-add]').click();
    await draft.last().fill(text);
  }
  for(let i=0;i<2;i++){
    await root.locator('.tools').first().hover();
    await root.locator('.remove').first().click();
  }
  assert.match(await root.locator('.dock .undo').textContent(),/B/);
  await root.locator('.dock .undo').click();
  assert.match(await root.locator('.dock .undo').textContent(),/A/);
  await root.locator('.dock .undo').click();
  assert.deepEqual(await texts(),['A','B','C']);
  await draft.first().evaluate((el,path)=>{
    el.value='A edited';
    el.dispatchEvent(new InputEvent('input',{bubbles:true}));
    const add=el.getRootNode().querySelector('[data-td-add]');
    history.pushState({},'',path);
    if(el.getClientRects().length)throw new Error('Stale editing controls still visible');
    el.value='must never be written';
    el.dispatchEvent(new InputEvent('input',{bubbles:true}));
    add.click();
  },otherUrl);
  await panel.waitFor({state:'hidden'});
  await page.waitForTimeout(350);
  assert.equal(await entry.isVisible(),false,'A stale transcript must not reopen after a URL-only switch');
  await page.evaluate(()=>window.fixture.loadThread());
  await require('./enter.cjs')(entry);
  assert.equal(await draft.first().inputValue(),'');
  await page.goBack();
  await page.evaluate(()=>window.fixture.loadThread());
  await require('./enter.cjs')(entry);
  await eventually(async()=>(await texts()).join() === 'A edited,B,C','Keep the last keystroke with its own conversation');
  await page.reload();
  await require('./enter.cjs')(entry);
  await eventually(async()=>(await texts()).join() === 'A edited,B,C','Recover immediately after refresh');
  const tab=await page.context().newPage();
  try{
    await tab.goto(url);
    await require('./enter.cjs')(tab.locator('#turndeck-root .entry'));
    assert.equal(await tab.locator('#turndeck-root textarea').first().inputValue(),'');
  }finally{await tab.close()}
  console.log('PASS · multiple undo, URL-only navigation, final edit and independent tabs');

  await page.locator('#original-action').click();
  await page.keyboard.press('Tab');
  assert.ok(await panel.isVisible(),'Tab should not focus the offscreen native composer');
  await root.locator('.more').click();
  await root.locator('.collapse-action').click();
  await page.setViewportSize({width:900,height:760});
  // A pending resize between a fresh scroll offset and the scroll event used
  // to move the citation out from under the pointer. Exercise both orderings.
  const offsets=await page.locator('#scroll').evaluate(el=>{
    el.scrollTop=47;
    const before=el.scrollTop;
    window.dispatchEvent(new Event('resize'));
    const after=el.scrollTop;
    el.scrollTop=53;
    return [before,after];
  });
  assert.deepEqual(offsets,[47,47],'A resize must not undo scrolling before the scroll event');
  const native=page.locator('#original-action');
  const b=await native.boundingBox();
  await page.mouse.click(b.x+15,b.y+b.height/2);
  assert.equal(await page.evaluate(()=>window.fixture.actions),2,'Restore intercepted the original citation button');
  await root.locator('.restore').click();
  await page.setViewportSize({width:1380,height:820});
  await page.locator('#ds-sidebar').evaluate(el=>el.style.transition='width 280ms linear');
  const gap=await page.evaluate(async()=>{
    const sidebar=document.querySelector('#ds-sidebar');
    const panel=document.querySelector('#turndeck-root').shadowRoot.querySelector('aside');
    let gap=0;
    for(let i=0;i<2;i++){
      document.querySelector('#nav-toggle').click();
      const start=performance.now();
      while(performance.now()-start<390){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const edge=document.querySelector('#scroll').getBoundingClientRect().left;
        gap=Math.max(gap,Math.abs(panel.getBoundingClientRect().right-edge));
        gap=Math.max(gap,Math.abs(sidebar.getBoundingClientRect().right-panel.getBoundingClientRect().left));
      }
    }
    return gap;
  });
  assert.ok(gap<2,'Native sidebar and panel diverged by '+gap+'px');
  await root.evaluate(el=>el.remove());
  await eventually(async()=>page.locator('[data-td-hidden],[data-td-active],[data-td-form]').count().then(n=>!n),
    'All native elements restored on teardown');
  await page.locator('#prompt-textarea').fill('原输入可用');
  assert.equal(await page.locator('#prompt-textarea').innerText(),'原输入可用');
  console.log('PASS · native keyboard path, clickable citation, sidebar animation and teardown');
};
