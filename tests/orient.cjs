// The visible question and the answer being read can be different.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const wide={width:1160,height:680},root=page.locator('#turndeck-root');
  const nav=root.locator('nav'),turns=nav.locator('.turn'),query=root.locator('.search input');
  const focused=el=>el.evaluate(n=>n.getRootNode().activeElement===n);
  const roundTrip=async()=>{
    await page.setViewportSize({...wide,width:750});
    await root.locator('.pick').waitFor();
    assert.ok(await focused(root.locator('.pick')));
    await page.setViewportSize(wide);await nav.waitFor();
  };
  await page.setViewportSize(wide);await page.goto(url);
  const questions=await page.evaluate(()=>{
    const stem='在不同的天气条件下，假设观察者的位置和太阳高度保持不变，请先从太阳光通过大气时的传播路径出发，再详细解释下列现象？';
    const questions=[stem+'海面的反光。请继续。',stem+'山谷里的雾。\n请继续。'];
    for(let i=0;i<20;i++){append('user','另一个问题 '+i);append('assistant','回答')}
    for(const q of questions){append('user',q);append('assistant','回答')}
    return questions;
  });
  await root.locator('.entry').click();await turns.first().click();
  const last=turns.last();
  await last.evaluate(el=>{el.scrollIntoView({block:'end'});el.focus()});
  await roundTrip();
  assert.ok(await focused(last),'Preserve the browsed question instead of focusing the offscreen selection');
  assert.ok((await last.boundingBox()).y>=(await nav.boundingBox()).y);
  await root.locator('.more').click();await root.locator('.search-action').click();
  await query.fill('请继续');
  const results=nav.locator('.card:visible .turn');
  assert.equal(await results.count(),2);
  assert.match(await results.first().textContent(),/海面的反光/);
  assert.match(await results.last().textContent(),/山谷里的雾/);
  await results.last().focus();await roundTrip();
  assert.ok(await focused(results.last()),'Filtering out the selection must not lose focus');
  await nav.locator('.card:visible .expand').last().click();
  assert.equal(await results.last().textContent(),questions[1]);
  assert.equal(await turns.first().getAttribute('aria-current'),'true');
  console.log('PASS · visible question focus across compact layouts and distinct search excerpts');
};
