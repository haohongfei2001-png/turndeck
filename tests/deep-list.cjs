// All prompts stay addressable on cold open. Long and short rows alternate at a distance.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  await p.setViewportSize({width:1360,height:780});
  await p.goto(url);
  await p.evaluate(()=>{
    for(let i=3;i<450;i++){
      append('user',i%2?'继续':'请分四行解释\n第一行\n第二行\n第三行 '+i);
      append('assistant','示例正文 '+i);
    }
  });
  const root=p.locator('#turndeck-root'),cards=root.locator('.card'),nav=root.locator('nav');
  await root.locator('.entry').click();
  await eventually(async()=>await cards.count()===450,'Lost distant questions on cold open');
  const direct=async i=>{
    const target=cards.nth(i);
    const inView=await target.evaluate(async el=>{
      el.scrollIntoView({block:'center',behavior:'instant'});
      await new Promise(requestAnimationFrame);
      const bounds=el.parentElement.getBoundingClientRect();
      const box=el.getBoundingClientRect();
      return [box.top>=bounds.top-1,box.bottom<=bounds.bottom+1,!el.querySelector('.expand').hidden];
    });
    assert.deepEqual(inView,[true,true,i%2===0],'First frame after jump to '+i);
    return target;
  };
  for(const i of [224,449,242,55,422,6,310]){
    const target=await direct(i);
    await target.locator('.turn').click();
    await p.locator('[data-td-answer]').getByText('示例正文 '+i,{exact:true}).waitFor();
  }
  await cards.nth(310).locator('.expand').click();
  await root.locator('.more').click();await root.locator('.search-action').click();
  const search=root.locator('.search input');
  await search.fill('正文 448');await search.press('Enter');
  await p.locator('[data-td-answer]').getByText('示例正文 448',{exact:true}).waitFor();
  assert.equal(await root.locator('.back,button.newest').count(),0);
  await cards.nth(310).locator('.turn').click();
  await p.locator('[data-td-answer]').getByText('示例正文 310',{exact:true}).waitFor();
  assert.equal(await cards.nth(310).locator('.expand').getAttribute('aria-expanded'),'true');
  assert.ok(await nav.evaluate(el=>{
    const cur=el.querySelector('.selected').getBoundingClientRect(),box=el.getBoundingClientRect();
    return cur.bottom>box.top&&cur.top<box.bottom;
  }),'Lost the question on returning from a filtered long list');
  console.log('PASS · 450 mounted questions, first-frame direct jumps, find and manually reselect an expanded question');
};
