// The fixture declares membership explicitly. Identical prompts and adjacent
// inputs without that declaration are intentionally not members.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),cards=root.locator('.turn'),scroll=p.locator('#scroll');
  const position=()=>scroll.evaluate(n=>[n.scrollTop,n.scrollLeft]);
  const settle=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const jump=async(y,x)=>{await scroll.evaluate((n,[y,x])=>{n.scrollTop=y;n.scrollLeft=x},[y,x]);await settle()};
  const unread=root.locator('.turn.new'),generating=root.locator('.turn.busy');
  const query=root.locator('.search input'),visible=root.locator('.turn.matched');
  await p.setViewportSize({width:1150,height:760});
  await p.goto(url);await require('./enter.cjs')(root.locator('.entry'));
  await cards.first().click();await jump(315,0);
  await p.evaluate(()=>{
    const a=append('user','共同输入 · 甲'),b=append('user','共同输入 · 乙');
    const answer=append('assistant','');
    answer.innerHTML='<p>唯一结果</p><p>重复命中</p>'+'<p>可核对的正文</p>'.repeat(56)+
      '<p>重复命中</p><table style="width:1800px"><tr><td>宽表</td></tr></table>';
    answer.closest('section').dataset.responseFor=[a,b].map(q=>q.parentElement.dataset.messageId).join(' ');
    answer.classList.add('result-streaming');
  });
  await eventually(async()=>await generating.count()===2,'Both linked cards must report the same generation');
  await p.evaluate(()=>document.querySelector('.result-streaming').classList.remove('result-streaming'));
  await eventually(async()=>await generating.count()===0&&await unread.count()===2,'Both cards should indicate the new result');
  assert.deepEqual(await position(),[315,0]);
  await cards.nth(3).click();assert.equal(await unread.count(),0);
  assert.equal(await p.locator('[data-td-answer]').count(),1);
  const label=p.locator('[data-td-shared]');
  assert.match(await label.getAttribute('data-td-shared'),/共同回应 2/);
  assert.doesNotMatch(await label.getAttribute('data-td-shared'),/打印/);
  await jump(665,271);await cards.nth(4).click();
  assert.equal(await cards.nth(4).getAttribute('aria-current'),'true');
  assert.deepEqual(await position(),[665,271]);
  await jump(1178,333);await cards.nth(3).click();assert.deepEqual(await position(),[1178,333]);
  await cards.first().click();assert.deepEqual(await position(),[315,0]);
  await cards.nth(4).click();assert.deepEqual(await position(),[1178,333]);
  await root.locator('.more').click();await root.locator('.search-action').click();
  await query.fill('唯一结果');assert.equal(await visible.count(),1);
  await query.fill('共同输入');assert.equal(await visible.count(),2);
  await query.fill('重复命中');assert.equal(await visible.count(),1);
  await visible.click();assert.equal(await root.locator('.passages output').innerText(),'1 / 2');
  await root.getByRole('button',{name:'下一处匹配'}).click();
  assert.equal(await root.locator('.passages output').innerText(),'2 / 2');
  await root.locator('.clear-search').click();
  await cards.first().click();
  await p.evaluate(()=>document.querySelector('[data-response-for] .markdown').insertAdjacentHTML('beforeend','<p>新增结果</p>'));
  await eventually(async()=>await unread.count()===2,'Late arrival should update the whole response');
  await cards.nth(3).click();assert.equal(await unread.count(),0);
  await p.evaluate(()=>document.querySelector('[data-response-for] [data-message-id]').dataset.messageId='regenerated');
  await settle();assert.deepEqual(await position(),[0,0]);
  await p.evaluate(()=>{
    append('user','共同输入 · 甲');append('user','共同输入 · 乙');
    append('assistant','唯一结果');
  });
  await cards.nth(5).click();assert.equal(await p.locator('[data-td-answer]').count(),0);
  await cards.nth(6).click();assert.equal(await label.count(),0);
  await root.locator('.more').click();await root.locator('.search-action').click();
  await query.fill('唯一结果');assert.equal(await visible.count(),2);
  await root.locator('.clear-search').click();await cards.nth(4).click();
  // A regrouping in the same task as a print request must never enlarge
  // the output silently. Test the preflight before the observer can run.
  assert.equal(await p.evaluate(()=>{
    const node=document.querySelector('[data-response-for]');
    node.dataset.responseFor+=' unknown-absent';
    dispatchEvent(new Event('beforeprint'));
    const n=document.querySelectorAll('[data-td-paper]').length;
    dispatchEvent(new Event('afterprint'));return n;
  }),0);
  await settle();assert.equal(await label.count(),0);
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  console.log('PASS · I95 confirmed multi-prompt answer, shared position and arrival, distinct cards, exact search and print scope');
};
