// Synthetic page controls exercise the native selection path and receipt.
// No ChatGPT request, clipboard access or private API is involved.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  // Count actual drafts. The focused continuation owns no text or quote.
  const root=p.locator('#turndeck-root'),draft=root.locator('.draft textarea');
  const chip=root.locator('.quote'),add=root.locator('[data-td-add]');
  const quote=p.locator('[data-testid=ask-chatgpt-button]');
  await p.goto(url);
  await p.evaluate(()=>{
    const f=document.querySelector('form'),normal=f.onsubmit,button=document.createElement('button');
    button.dataset.testid='ask-chatgpt-button';button.textContent='询问 ChatGPT';
    button.style='position:fixed;right:100px;top:8px;z-index:100';
    document.body.append(button);fixture.actual=[];
    document.addEventListener('selectionchange',()=>button.hidden=!getSelection()?.toString());
    button.onmousedown=event=>event.preventDefault();
    button.onclick=()=>{
      const box=document.createElement('div');
      box.dataset.testid='composer-quote';box.textContent=getSelection().toString();
      f.prepend(box);getSelection().removeAllRanges();
    };
    f.onsubmit=e=>{
      const box=f.querySelector('[data-testid=composer-quote]');
      fixture.actual.push(box?.textContent||'');
      box?.remove();normal(e);
    };
    for(let i=4;i<=20;i++){append('user','Q'+i);append('assistant','A'+i)}
  });
  await root.locator('.entry').click();await root.locator('.turn').nth(2).click();
  const select=async()=>{
    await p.locator('[data-td-answer] h2').evaluate(el=>{const r=new Range();r.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(r)});
    await quote.click();
  };
  await draft.first().fill('A');await add.click();await draft.last().fill('B');
  await draft.first().fill('这一步是怎么推导出来的？');
  await select();
  assert.equal(await draft.first().locator('..').locator('.quote span').textContent(),'月球上的白昼');
  assert.equal(await chip.count(),1);
  assert.equal(await p.locator('[data-testid=composer-quote]').count(),0);
  await root.locator('.turn').first().click();await select();
  assert.equal(await chip.locator('span').textContent(),'月球上的白昼');
  await root.locator('.quote-choice .cancel').click();
  assert.equal(await chip.locator('span').textContent(),'月球上的白昼');
  await select();await root.locator('.quote-choice .replace').click();
  assert.equal(await chip.locator('span').textContent(),'光在空气中的散射');
  await root.locator('.turn').nth(2).click();await select();
  await root.locator('.quote-choice .replace').click();
  await draft.first().press('Enter');
  await eventually(async()=>await draft.count()===1,'A not sent');
  await p.evaluate(()=>fixture.finish());
  assert.equal(await draft.first().inputValue(),'B');
  assert.equal(await chip.count(),0);
  assert.deepEqual(await p.evaluate(()=>[fixture.sent,fixture.actual]),[['这一步是怎么推导出来的？'],['月球上的白昼']]);
  assert.equal(await root.locator('.turn[aria-current=true]').innerText(),'从月球表面看，白天的天空也会亮吗？');
  await add.click();await draft.last().fill('C');
  assert.equal(await draft.last().locator('..').locator('.quote').count(),0);
  await draft.first().press('Enter');
  await eventually(async()=>await draft.count()===1,'B not sent independently');
  assert.deepEqual(await p.evaluate(()=>[fixture.sent,fixture.actual]),[['这一步是怎么推导出来的？','B'],['月球上的白昼','']]);
  assert.equal(await draft.first().inputValue(),'C');
  await p.evaluate(()=>fixture.finish());await select();
  await chip.locator('button[aria-label=移除引用]').click();
  assert.equal(await chip.count(),0);
  await select();
  await quote.evaluate(b=>b.remove());
  await draft.first().press('Enter');await root.locator('.status:not(:empty)').waitFor();
  assert.equal(await chip.count(),1);assert.equal(await p.evaluate(()=>fixture.sent.length),2);
  await add.click();await draft.last().fill('D');
  await p.reload();await chip.waitFor();
  assert.match(await chip.locator('span').innerText(),/待修复.*月球上的白昼/);
  assert.equal(await chip.locator('.repair').count(),1);
  await p.evaluate(()=>document.querySelectorAll('[data-turn=assistant] [data-message-id]')[2].dataset.messageId='replacement');
  await chip.locator('.repair').waitFor();
  assert.match(await chip.locator('span').innerText(),/待修复.*月球上的白昼/);
  await draft.first().press('Enter');await root.locator('.status:not(:empty)').waitFor();
  assert.equal(await p.evaluate(()=>fixture.sent.length),0);
  await p.evaluate(()=>{
    const b=document.createElement('button');b.dataset.testid='ask-chatgpt-button';
    b.textContent='引用';b.style='position:fixed;right:100px;top:8px;z-index:100';
    b.onmousedown=e=>e.preventDefault();document.body.append(b);
  });
  await root.locator('.turn').nth(2).click();
  await chip.locator('.repair').click();await chip.locator('.repair').click();
  assert.match(await chip.locator('span').innerText(),/待修复.*月球上的白昼/);
  await draft.last().focus();
  await chip.locator('.repair').click();await select();
  assert.equal(await draft.first().locator('..').locator('.quote span').textContent(),'月球上的白昼');
  assert.equal(await draft.last().locator('..').locator('.quote').count(),0);
  await root.locator('.turn').first().click();await select();
  assert.deepEqual(await chip.locator('span').allTextContents(),['月球上的白昼','光在空气中的散射']);
  await chip.first().locator('button[aria-label=移除引用]').click();
  await p.evaluate(()=>document.querySelector('form').insertAdjacentHTML('afterbegin','<div data-composer-quote>已有原生引用</div>'));
  await draft.first().press('Enter');
  assert.equal(await p.evaluate(()=>fixture.sent.length),0);
  assert.equal(await p.locator('[data-composer-quote]').textContent(),'已有原生引用');
  console.log('PASS · turn 3 of 20, direct follow-up, quote ownership, removal, unavailable toolbar and native quote safety');
};
