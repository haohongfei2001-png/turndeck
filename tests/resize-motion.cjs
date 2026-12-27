// Width changes must settle even for cards far outside the viewport.
module.exports = async (page,url,otherUrl,assert,eventually) => {
  await page.setViewportSize({width:1440,height:900});
  await page.goto(url);
  const root=page.locator('#turndeck-root');
  const handle=root.locator('.resize-handle'), nav=root.locator('nav');
  await page.evaluate(()=>{
    for(let i=0;i<120;i++){
      append('user', i%2===0?'随列宽改变行数的原文用于松手定位测试':'第 '+i+' 问\n第二行\n第三行\n第四行');
      append('assistant','第 '+i+' 答');
    }
  });
  await root.locator('.entry').click();
  const last=root.locator('.turn').last(), disclosure=root.locator('.expand').last();
  await last.waitFor({state:'attached'});
  assert.equal(await last.getAttribute('data-td-turn'),'turn-245');
  // Browse away from the selection. Let the top probe fall between cards at release.
  await nav.evaluate(el=>{el.scrollTop=el.scrollHeight/2});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const edge=await handle.boundingBox(), x=edge.x+edge.width/2, y=edge.y+edge.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+55,y,{steps:5});
  await page.mouse.move(x-65,y,{steps:6});
  // A distant question changes while the pointer still owns the divider.
  await page.locator('[data-turn=user] .whitespace-pre-wrap').last().evaluate(el=>el.textContent='末题');
  await eventually(async()=>await last.textContent()==='末题','A question failed to update during drag');
  const anchor=await nav.evaluateHandle(el=>{
    const box=el.getBoundingClientRect();
    const row=[...el.querySelectorAll('.card')].find(card=>card.getBoundingClientRect().top>=box.top+24);
    el.scrollTop+=row.getBoundingClientRect().top-box.top-29;
    return {row,top:row.getBoundingClientRect().top};
  });
  await page.mouse.up();
  assert.ok(await anchor.evaluate(({row,top})=>Math.abs(row.getBoundingClientRect().top-top)<2),
    'Releasing the divider displaced the question being read');
  await eventually(async()=>await disclosure.isHidden(),'Stale disclosure after releasing the divider');
  assert.equal(await nav.locator('.card[style*="content-visibility"]').count(),0);
  await last.click();
  await page.locator('[data-td-answer]').getByText('第 119 答',{exact:true}).waitFor();
  await root.locator('.more').click();
  await root.locator('.return-action').click();
  assert.equal(await page.locator('#scroll').evaluate(el=>el.style.getPropertyValue('--td-space')),'');
  console.log('PASS · reverse drag, late offscreen edit, release, navigation and original layout');
};
