// Exercise native controls and live DOM changes without submitting a message.
module.exports = async (page, url, otherUrl, assert, eventually) => {
  await page.setViewportSize({width: 1330, height: 830});
  await page.goto(url);
  const root=page.locator('#turndeck-root'), entry=root.locator('.entry');
  const questions=root.locator('[data-td-turn]'), panel=root.locator('aside');
  const list=page.locator('#thread-list'), scroll=page.locator('#scroll');
  const draft=root.locator('textarea').first();
  await list.evaluate(el=>{
    const [q,a,q2,a2,q3]=el.children;
    q.querySelector('.whitespace-pre-wrap').innerHTML='foo<br>bar<div>baz</div>test';
    q3.querySelector('.whitespace-pre-wrap').innerHTML='<img alt="图片"><button>编辑</button>';
    const old=q.cloneNode(true), oldAnswer=a.cloneNode(true);
    old.dataset.turnId='stale';oldAnswer.dataset.turnId='stale-a';
    old.hidden=oldAnswer.hidden=true;
    old.querySelector('.whitespace-pre-wrap').textContent='隐藏分支';
    q.before(old,oldAnswer);
    const inactive=document.createElement('div');
    inactive.style.display='none';
    inactive.append(q.cloneNode(true),a.cloneNode(true));
    el.append(inactive);
    a2.insertAdjacentHTML('beforebegin','<section data-turn="reasoning">思考</section><section data-turn="tool">工具结果</section>');
    a2.querySelector('.markdown').insertAdjacentHTML('afterbegin',
      '<pre><code>  x = 1</code></pre><table><tr><td>42</td></tr></table><math><mi>x</mi></math><a href="#ref">引文</a>');
  });
  await require('./enter.cjs')(entry);
  await questions.first().click();
  assert.equal(await questions.count(),3,'Inactive branches must not create extra questions');
  assert.equal(await questions.first().locator('span').first().textContent(),'foo\nbar\nbaz\ntest');
  assert.match(await questions.last().innerText(),/附件|Attachment/);
  assert.equal(await list.locator('[data-turn=tool]:visible,[data-turn=reasoning]:visible').count(),0);
  await page.locator('#original-action:visible').click();
  assert.equal(await page.evaluate(()=>window.fixture.actions),1);
  await questions.nth(1).click();
  for(const selector of ['[data-turn=tool]','[data-turn=reasoning]','table','math','code','a[href="#ref"]'])
    assert.equal(await list.locator(selector).isVisible(),true,selector);
  assert.equal(await list.locator('code').textContent(),'  x = 1');
  await draft.fill('分支切换时保留这条');
  await scroll.evaluate(el=>el.scrollTop=420);
  await page.waitForTimeout(160);
  assert.equal(await scroll.evaluate(el=>el.scrollTop),420);
  await list.locator('[data-turn-id="turn-4"]').evaluate(el=>{
    const answer=el.querySelector('[data-message-id]');
    answer.dataset.messageId='regenerated-answer';
    answer.querySelector('h2').textContent='新的回答';
  });
  await eventually(async()=>await scroll.evaluate(el=>el.scrollTop)===0,'A regenerated answer should start at its own beginning');
  await list.locator('[data-turn-id="turn-4"] h2').waitFor();
  assert.equal(await draft.inputValue(),'分支切换时保留这条');
  await list.locator('[data-turn-id="turn-3"] .whitespace-pre-wrap').evaluate(el=>el.firstChild.data='已编辑的问题');
  await eventually(async()=>(await questions.nth(1).textContent()).includes('已编辑的问题'),'In-place edits must update the card');
  await list.evaluate(el=>{
    const q=el.querySelector('[data-turn-id="turn-1"]'), a=el.querySelector('[data-turn-id="turn-2"]');
    q.hidden=a.hidden=true;
    el.querySelector('[data-turn-id="stale"]').hidden=el.querySelector('[data-turn-id="stale-a"]').hidden=false;
  });
  await eventually(async()=>(await questions.first().textContent()).includes('隐藏分支'),'Switch to the newly active branch');
  assert.equal(await questions.count(),3);
  assert.equal(await list.locator('[data-turn-id="turn-1"][data-td-hidden]').count(),0);
  assert.equal(await questions.nth(1).getAttribute('aria-current'),'true');
  await list.evaluate(el=>el.insertAdjacentHTML('beforeend','<section data-turn="unsupported">未知结构</section>'));
  await panel.waitFor({state:'hidden'});
  assert.equal(await page.locator('[data-td-hidden],[data-td-answer],[data-td-form]').count(),0);
  assert.equal(await list.locator('[data-turn=unsupported]').isVisible(),true);
  await list.locator('[data-turn=unsupported]').evaluate(el=>el.remove());
  await require('./enter.cjs')(entry);
  assert.equal(await draft.inputValue(),'分支切换时保留这条');
  await list.locator('[data-turn-id="turn-3"]').evaluate(el=>el.append(document.createElement('textarea')));
  await panel.waitFor({state:'hidden'});
  assert.equal(await list.locator('textarea').isVisible(),true,'Native editing must remain accessible');
  await list.locator('textarea').evaluate(el=>el.remove());
  await require('./enter.cjs')(entry);
  // Same conversation, new native nodes. Do not accept leftover cloned
  // attributes as proof of re-entry. Check the actual new transcript.
  await page.locator('main').evaluate(el=>{
    const next=el.cloneNode(true);
    for(const n of [next,...next.querySelectorAll('*')])
      for(const attr of n.getAttributeNames())if(attr.startsWith('data-td-'))n.removeAttribute(attr);
    next.querySelector('[data-turn-id="turn-3"] .whitespace-pre-wrap').textContent='重建后的问题';
    el.replaceWith(next);
  });
  await eventually(async()=>await panel.isVisible()&&await questions.nth(1).getAttribute('aria-current')==='true'&&
    (await questions.nth(1).textContent()).includes('重建后的问题')&&await list.locator('[data-td-answer]').count()>0,
    'Coherent replacement must recover automatically and bind the new nodes');
  await questions.nth(1).click();
  assert.equal(await draft.inputValue(),'分支切换时保留这条');
  assert.equal(await list.locator('[data-turn=tool]').isVisible(),true);
  console.log('PASS · native rich content, tool grouping, branch switches, edited and regenerated messages, unknown turns and remount');
  // A shared answer requires explicit stable links. Preserve both question
  // texts, one active card, one passage, one reading position, one new reply.
  await page.goto(url);await require("./enter.cjs")(entry);
  await questions.first().click();
  await page.evaluate(()=>{
    const a=append('user','补充条件甲'),b=append('user','补充条件乙');
    window.shared=append('assistant','only-shared-match');
    shared.insertAdjacentHTML('beforeend','<p>段落</p>'.repeat(95));
    shared.parentElement.parentElement.dataset.responseFor=[a,b].map(x=>x.parentElement.dataset.messageId).join(' ');
  });
  const marks=root.locator('.turn.new'),a=questions.nth(3),b=questions.nth(4);
  await eventually(async()=>await marks.count()===2,'Both explicit participants reflect the same new reply');
  await a.click();assert.equal(await marks.count(),0);
  for(const [y,target] of [[665,b],[1178,a]]){
    await scroll.evaluate((el,y)=>el.scrollTop=y,y);await target.click();
    assert.ok(Math.abs(await scroll.evaluate(el=>el.scrollTop)-y)<2);
    assert.equal(await target.getAttribute('aria-current'),'true');
  }
  await page.evaluate(()=>shared.classList.add('result-streaming'));
  await eventually(async()=>await root.locator('.turn.busy').count()===2,'Shared generation reflects on both cards');
  await page.evaluate(()=>shared.classList.remove('result-streaming'));
  await questions.first().click();await page.evaluate(()=>shared.append('新结果'));
  await eventually(async()=>await marks.count()===2,'Shared growth reflects on both cards');
  await root.locator('.more').click();await root.locator('.search-action').click();
  const filter=root.locator('.search input');await filter.fill('only-shared-match');
  await eventually(async()=>await root.locator('.turn.matched').count()===1,'One shared match only');
  assert.equal(await root.locator('.outside').count(),0);
  await filter.fill('补充条件');
  await eventually(async()=>await root.locator('.turn.matched').count()===2,'Keep both matching prompts');
  await b.click();assert.equal(await marks.count(),0);
  await root.locator('.clear-search').click();
  await page.evaluate(()=>{
    append('user','相同问题');append('user','相同问题');append('assistant','没有共同标识');
  });
  await questions.nth(5).click();
  assert.equal(await page.locator('[data-td-answer]').count(),0);
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  console.log('PASS · I95 explicit shared reading, unread, streaming and search; unrelated inputs stay separate');
};
