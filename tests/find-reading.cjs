// Results remain original questions. Only a deliberate choice moves the reader.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),cards=root.locator('.turn'),nav=root.locator('nav');
  const query=root.locator('.search input'),next=root.getByRole('button',{name:'下一处匹配'});
  const prev=root.getByRole('button',{name:'上一处匹配'});
  const scroll=p.locator('#scroll'),y=()=>scroll.evaluate(n=>n.scrollTop);
  const settle=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const search=async(term='波长 λ')=>{
    await root.locator('.more').click();await root.locator('.search-action').click();
    await query.fill(term);
  };
  const checkHit=async(id,count)=>{
    const hit=await p.locator('#'+id).boundingBox();
    assert.ok(hit&&hit.y>45&&hit.y<400,'chosen passage visible: '+id);
    assert.equal(await root.locator('.passages output').innerText(),count);
    assert.equal(await p.evaluate(()=>CSS.highlights.get('turndeck-passage')?.values().next().value?.toString()),'波长 λ');
  };
  await p.setViewportSize({width:1240,height:760});
  await p.goto(url);
  await p.evaluate(()=>{
    for(let i=0;i<18;i++){append('user','继续');append('assistant','补充')}
    const gap='<p>另一段文字</p>'.repeat(25);
    append('user','波长 λ 指什么？');
    append('assistant','').innerHTML=gap+'<p id="first">波<strong>长 λ</strong></p>';
    append('tool','波长 λ');
    append('assistant','').innerHTML=gap+'<p id="second">波长 λ</p><button>波长 λ</button>'+
      gap+'<p id="third">波长 λ</p>'+gap;
    append('user','继续');append('assistant','').innerHTML=gap+'<p id="only">波长 λ</p>'+gap;
  });
  await require('./enter.cjs')(root.locator('.entry'));
  await cards.first().click();await scroll.evaluate(n=>n.scrollTop=280);
  await nav.evaluate(n=>n.scrollTop=96);await settle();
  const origin=await y();
  const reselect=async()=>{
    assert.equal(await root.locator('.back').count(),0);
    if(await query.isVisible())await root.locator('.clear-search').click();
    await cards.first().click();await settle();
    assert.equal(await cards.first().getAttribute('aria-current'),'true');
    assert.ok(Math.abs(await y()-origin)<=1,[await y(),origin].join(' vs '));
    assert.equal(await root.locator('.passages').count(),0);
    assert.equal(await p.evaluate(()=>CSS.highlights.has('turndeck-passage')),false);
  };
  await search();await settle();
  assert.deepEqual(await root.locator('.turn.matched').allInnerTexts(),['波长 λ 指什么？','继续']);
  assert.equal(await cards.count(),23);
  assert.equal(await y(),origin);
  await query.press('Enter');assert.equal(await root.locator('mark.current').innerText(),'波长 λ');
  assert.equal(await root.locator('.passages output').innerText(),'1 / 5');
  await query.press('Enter');await checkHit('first','2 / 5');
  await p.keyboard.press('Enter');await checkHit('second','3 / 5');
  await p.locator('#third').evaluate(n=>n.innerHTML='<em>波长 λ</em>');
  await next.click();await checkHit('third','4 / 5');
  await next.click();await checkHit('only','5 / 5');
  await prev.click();await checkHit('third','4 / 5');
  await p.locator('#third').evaluate(n=>n.insertAdjacentHTML('afterend','<p id="fourth">波长 λ</p>'));
  await next.click();await checkHit('fourth','5 / 6');
  await reselect();
  await search('光在空气');await query.press('Enter');
  assert.equal(await y(),0);
  await cards.last().click();await cards.first().click();assert.equal(await y(),0);
  await scroll.evaluate((n,y)=>n.scrollTop=y,origin);await settle();
  await search();await root.locator('.turn.matched').first().click();
  await root.locator('.turn.matched').last().click();await checkHit('only','6 / 6');
  await reselect();
  await p.setViewportSize({width:458,height:780});await root.locator('.pick').waitFor();
  await search();await query.press('Enter');await query.press('Enter');
  await next.click();await checkHit('second','3 / 6');
  await p.setViewportSize({width:1240,height:760});
  await root.locator('.search .passages').waitFor();await next.click();await checkHit('third','4 / 6');
  console.log('PASS · multi-hit reading, keyboard navigation, live markup, direct selection and narrow layout');
};
