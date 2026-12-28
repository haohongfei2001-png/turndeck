// Verify the same native question and answer stay in view when the list changes.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  await page.setViewportSize({width:1240,height:880});
  await page.goto(url);
  const root=page.locator('#turndeck-root'),panel=root.locator('aside');
  const nav=panel.locator('nav'),turns=nav.locator('.turn'),more=root.locator('.more');
  const query=panel.locator('.search input'),draft=panel.locator('textarea').first();
  const newest=root.locator('.newest'),restore=root.locator('.restore');
  const focus=el=>el.evaluate(node=>node.getRootNode().activeElement===node);
  const selected=nav.locator('.selected .turn');
  const scroll=page.locator('#scroll');
  await page.evaluate(()=>{
    const questions=document.querySelectorAll('[data-turn=user] .whitespace-pre-wrap');
    questions[0].textContent='Ω İSTANBUL 蓝天和大海 e\u0301 🧭 Term [a+b]*?';
    questions[1].textContent='日落时\n'+'光的折射和反射在计算时有什么区别？'.repeat(200)+'\n当天的天气好吗？';
  });
  await root.locator('.entry').click();
  await turns.first().click();
  await scroll.evaluate(el=>el.scrollTop=245);
  await more.click();await root.locator('.search-action').click();
  const mark=nav.locator('mark');
  for(const [term,original] of [['蓝天','蓝天'],['ω','Ω'],['🧭','🧭'],['e\u0301','e\u0301'],['TERM','Term'],['[a+b]*?','[a+b]*?']]){
    await query.fill(term);
    assert.equal(await mark.textContent(),original,'Highlight the exact original text');
  }
  const hitVisible=async()=>{
    const box=await nav.boundingBox(),line=await mark.boundingBox();
    assert.ok(line.y>=box.y&&line.y+line.height<=box.y+box.height,'A match scrolled out of view');
    assert.ok(await mark.evaluate(el=>{
      const r=el.getClientRects()[0];
      return el.getRootNode().elementFromPoint(r.left+r.width/2,r.top+r.height/2)===el;
    }),'A control covers the match');
    assert.ok(await focus(query),'Continue typing after revealing a search hit');
  };
  await query.fill('天气');
  const expand=nav.locator('.expand:visible');
  assert.ok((await turns.nth(1).innerText()).startsWith('日落时'));
  assert.equal(await turns.count(),3);
  await expand.click();await hitVisible();
  await query.fill('日落');
  assert.equal(await scroll.evaluate(el=>el.scrollTop),245);
  await query.fill('天气');await hitVisible();
  await expand.click();await hitVisible();
  await query.press('Escape');
  assert.equal(await selected.getAttribute('data-td-turn'),'turn-1');
  assert.equal(await scroll.evaluate(el=>el.scrollTop),245);
  console.log('PASS · exact mixed-script highlights, long search hits, focus and reading position');

  await more.click();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Shift+Tab');
  assert.ok(await focus(panel.locator('.attach').first()),'Keyboard access to the file picker');
  await page.keyboard.press('Shift+Tab');
  assert.ok(await focus(draft));
  await page.keyboard.type('your question');
  assert.equal(await draft.inputValue(),'your question');
  assert.equal(await more.getAttribute('aria-expanded'),'false');
  await draft.evaluate(el=>el.setSelectionRange(3,8));
  const resize=async width=>{
    await page.setViewportSize({width,height:760});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  };
  await resize(800);await resize(1200);
  assert.ok(await focus(draft));
  assert.deepEqual(await draft.evaluate(el=>[el.selectionStart,el.selectionEnd]),[3,8]);
  await more.click();await root.locator('.collapse-action').click();
  await resize(960);await resize(800);await resize(1200);
  assert.ok(await restore.isVisible()&&!await panel.isVisible(),'Keep an intentionally collapsed wide panel');
  await restore.click();await resize(800);await resize(1200);
  assert.ok(await panel.isVisible());
  assert.equal(await draft.inputValue(),'your question');
  console.log('PASS · keyboard dismissal and wide panel preference across compact layouts');

  await page.emulateMedia({forcedColors:'active'});
  try {
    await turns.nth(1).click();await draft.focus();
    assert.ok(await selected.evaluate(el=>{
      const card=el.closest('.card');
      return getComputedStyle(card,'::before').backgroundColor!==getComputedStyle(card).backgroundColor;
    }),'Forced colors must not hide the selection stripe');
    await turns.first().click();
    const append=()=>page.evaluate(()=>{
      const list=document.querySelector('#thread-list');
      for(const n of [0,1]){
        const el=list.children[n].cloneNode(true);
        el.dataset.turnId=el.dataset.testid='extra-'+list.children.length;
        const msg=el.querySelector('[data-message-id]');msg.dataset.messageId=el.dataset.turnId;
        msg.firstElementChild.textContent=(n?'回答':'问题')+list.children.length;
        list.append(el);
      }
    });
    for(let i=0;i<15;i++){
      await append();
      await eventually(async()=>await turns.count()===4+i,'Append an unread answer');
      if(!i)assert.ok(await newest.isHidden(),'All unread questions are visible');
    }
    assert.ok(await turns.last().evaluate(el=>getComputedStyle(el,'::before').backgroundColor!==getComputedStyle(el.closest('.card')).backgroundColor));
    assert.match(await newest.textContent(),/下方/);
    await nav.evaluate(el=>el.scrollTop=el.scrollHeight);
    await eventually(async()=>/上方/.test(await newest.textContent()),'Earlier unread answers must be reachable from the bottom');
    assert.equal(await selected.getAttribute('data-td-turn'),'turn-1');
    const above=await nav.evaluate(el=>[...el.querySelectorAll('.turn.new')].filter(t=>t.getBoundingClientRect().bottom<=el.getBoundingClientRect().top+22).map(t=>t.dataset.tdTurn));
    assert.ok(above.length);
    assert.equal(await newest.evaluate(el=>el.tabIndex),0);
    const target=await newest.getAttribute('data-target');
    await newest.click();
    assert.ok(await nav.evaluate((n,t)=>{
      const row=n.querySelector('[data-td-turn="'+t+'"].new'),box=n.getBoundingClientRect(),b=row?.getBoundingClientRect();
      return !!b&&b.top>=box.top-1&&b.bottom<=box.bottom+1;
    },target),'Reveal the earlier bubble, keeping it unread');
    assert.equal(await selected.getAttribute('data-td-turn'),'turn-1');
    await root.locator('[data-td-turn="'+above[0]+'"]').click();
    assert.ok(above.includes(await selected.getAttribute('data-td-turn')));
    assert.ok(await focus(selected));
    await nav.evaluate(el=>el.scrollTop=(el.scrollHeight-el.clientHeight)/2);
    await eventually(async()=>/下方/.test(await newest.textContent()),'Find the latest offscreen reply');
    await turns.last().click();
    assert.equal(await turns.last().getAttribute('aria-current'),'true');
    assert.ok(await focus(selected));
  }finally{await page.emulateMedia({forcedColors:'none'})}
  console.log('PASS · forced-color selection and reachable offscreen replies in both directions');
};
