// A native selection fixture records the actual quote, not just the chip text.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),drafts=root.locator('.draft textarea'),turns=root.locator('.turn');
  const add=root.locator('[data-td-add]'),chip=root.locator('.quote span');
  const install=()=>p.evaluate(()=>{
    const b=document.createElement('button'),f=document.querySelector('form'),submit=f.onsubmit;
    b.dataset.testid='ask-chatgpt-button';b.textContent='引用';fixture.received=[];
    b.style='position:fixed;right:60px;top:8px;z-index:100';document.body.append(b);
    b.onmousedown=e=>e.preventDefault();
    b.onclick=()=>{
      const q=getSelection();if(!q.toString())return;
      const box=document.createElement('div');box.dataset.testid='composer-quote';
      box.textContent=q.toString();f.prepend(box);q.removeAllRanges();
    };
    f.onsubmit=e=>{
      const box=f.querySelector('[data-testid=composer-quote]');
      fixture.received.push(box?.textContent);box?.remove();submit(e);
    };
  });
  const quote=async index=>{
    await turns.nth(index).click();
    await p.locator('[data-td-answer] h2').evaluate(n=>{
      const r=new Range();r.selectNodeContents(n);getSelection().removeAllRanges();getSelection().addRange(r);
    });
    await p.locator('[data-testid=ask-chatgpt-button]').click();
  };
  await p.goto(url);await install();await require('./enter.cjs')(root.locator('.entry'));
  await quote(2);await add.click();await quote(1);
  await drafts.first().focus();
  assert.deepEqual(await chip.allTextContents(),['月球上的白昼','光穿过大气的距离']);
  assert.equal(await drafts.count(),2);
  assert.equal(await root.locator('.draft:has(.quote)').count(),2,'Keep each excerpt in its own draft');
  await p.reload();await chip.last().waitFor();await install();
  assert.deepEqual(await chip.allTextContents(),['待修复 · 月球上的白昼','待修复 · 光穿过大气的距离']);
  assert.notEqual(await chip.first().getAttribute('title'),await chip.last().getAttribute('title'));
  assert.equal(await root.locator('.repair').count(),2);
  await drafts.first().fill('甲');await drafts.last().fill('丢不得的乙');
  await drafts.last().selectText();await drafts.first().focus();
  await quote(2);
  await root.locator('.quote-choice .replace').click();
  await p.keyboard.type('abc');await p.keyboard.press('Enter');
  assert.deepEqual(await drafts.evaluateAll(xs=>xs.map(x=>x.value)),['甲','丢不得的乙']);
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  await root.locator('.quote button[aria-label=移除引用]').last().click();
  await drafts.last().focus();await drafts.last().selectText();
  await quote(2);await p.keyboard.type('abc');await p.keyboard.press('Enter');
  assert.deepEqual(await drafts.evaluateAll(xs=>xs.map(x=>x.value)),['甲','丢不得的乙']);
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  assert.equal(await drafts.last().evaluate(el=>el===el.getRootNode().activeElement),false);
  await turns.first().click();await p.locator('#scroll').evaluate(el=>el.scrollTop=320);
  await p.evaluate(()=>{
    const b=document.createElement('button');b.type='button';b.dataset.modelSelector='second';
    b.textContent='Second';document.querySelector('header').append(b);
  });
  await root.locator('.settings').filter({hasText:'Second'}).waitFor();
  await drafts.last().press('Enter');
  await root.locator('.quote-limit').last().waitFor();
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  assert.equal(await turns.first().getAttribute('aria-current'),'true');
  assert.ok(Math.abs(await p.locator('#scroll').evaluate(el=>el.scrollTop)-320)<3);
  await turns.nth(2).click();await drafts.last().press('Enter');
  await eventually(async()=>await p.evaluate(()=>fixture.sent.length===1),'Native quote from visible source');
  assert.deepEqual(await p.evaluate(()=>[fixture.sent,fixture.received]),[['丢不得的乙'],['月球上的白昼']]);
  assert.equal(await p.locator('[data-td-quoting]').count(),0);
  await eventually(async()=>await drafts.count()===1,'Confirm the exact quote owner');
  await drafts.first().press('End');await p.keyboard.type('extra');
  await p.keyboard.press((process.platform==='darwin'?'Meta':'Control')+'+z');
  assert.equal(await drafts.first().inputValue(),'甲');
  await p.evaluate(()=>fixture.finish());
  assert.deepEqual(await p.evaluate(()=>fixture.sent),['丢不得的乙']);
  await p.reload();await chip.first().waitFor();
  assert.deepEqual(await drafts.evaluateAll(xs=>xs.map(x=>x.value)),['甲']);
  assert.match(await chip.textContent(),/待修复.*月球上的白昼/);
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[],'No queued or replayed submission');
  console.log('PASS · I68 quote focus, I77 material-only drafts, I78 excerpt recovery and I79 no hidden source replay');
};
