// Track actual text and selection across layout changes, not just scrollTop.
module.exports = async (p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),entry=root.locator('.entry'),scroll=p.locator('#scroll');
  const cards=root.locator('.turn'),drafts=root.locator('.draft textarea');
  const settle=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  for(const [width,phrase] of [[940,'蓝色天空'],[940,'Longer sentences wrap. '],[1400,'蓝色天空']]){
    await p.setViewportSize({width,height:800});await p.goto(url);
    await p.locator('section .markdown').first().evaluate((node,text)=>{
      node.replaceChildren(...Array.from({length:80},(_,i)=>{
        const par=document.createElement('p');
        par.textContent=(i+1)+' '+text.repeat(42);
        return par;
      }));
      node.children[29].scrollIntoView({block:'start'});
    },phrase);
    await settle();
    const point=await scroll.evaluate(el=>{
      const box=el.getBoundingClientRect();
      const marker=document.caretRangeFromPoint(box.left+box.width*.46,box.top+72);
      window.fixture.line=marker.cloneRange();
      return marker.getBoundingClientRect().top;
    });
    const y=()=>p.evaluate(()=>fixture.line.getBoundingClientRect().top);
    await require('./enter.cjs')(entry);await settle();
    assert.ok(Math.abs(await y()-point)<3,'Opening the reader lost the current line');
    await root.locator('.more').click();await root.locator('.return-action').click();await settle();
    assert.ok(Math.abs(await y()-point)<3,'Restoring the conversation lost the original line');
  }
  console.log('PASS · same text before and after opening and closing the reader at 940 and 1400 px');

  await p.setViewportSize({width:1100,height:780});await p.goto(url);
  await p.locator('section .whitespace-pre-wrap').first().evaluate(el=>el.textContent='长问题\n'.repeat(60));
  await require('./enter.cjs')(entry);assert.equal(await cards.first().getAttribute('aria-current'),'true');
  await p.evaluate(()=>{
    for(const block of document.querySelectorAll('section .markdown')){
      block.insertAdjacentHTML('beforeend','<table style="width:1800px;height:700px"><tr><td>宽表</td></tr></table>');
    }
  });
  await scroll.evaluate(el=>{el.scrollLeft=700;el.scrollTop=1200});
  await settle();
  const pos=()=>scroll.evaluate(el=>[el.scrollLeft,el.scrollTop]);
  assert.deepEqual(await pos(),[700,1200]);
  await cards.nth(1).click();assert.deepEqual(await pos(),[0,0]);
  await scroll.evaluate(el=>el.scrollLeft=280);
  await cards.first().click();assert.deepEqual(await pos(),[700,1200]);
  await cards.nth(1).click();assert.deepEqual(await pos(),[280,0]);
  await p.locator('section[data-turn="assistant"]').first().evaluate(old=>{
    const copy=old.cloneNode(true);
    copy.querySelector('[data-message-id]').dataset.messageId='regenerated';
    const thinking=document.createElement('section');
    thinking.dataset.turn='reasoning';thinking.textContent='思考过程';
    old.replaceWith(thinking,copy);
  });
  await settle();await cards.first().click();assert.deepEqual(await pos(),[0,0]);
  console.log('PASS · initial long question, independent horizontal and vertical reading, changed reply plus reasoning');

  await p.goto(url);await require('./enter.cjs')(entry);
  await drafts.first().fill('延后确认');await root.locator('[data-td-add]').click();
  await drafts.nth(1).fill('继续写');
  await p.evaluate(()=>{
    const f=document.querySelector('form'),submit=f.onsubmit;
    f.onsubmit=e=>{e.preventDefault();fixture.ack=()=>submit(e)};
  });
  await drafts.first().press('Enter');
  await p.waitForFunction(()=>!!window.fixture.ack);
  await p.locator('section h2').first().evaluate(el=>{
    const range=document.createRange();range.selectNodeContents(el);
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
    document.activeElement.blur();
  });
  const selection=()=>p.evaluate(()=>getSelection().toString());
  assert.equal(await selection(),'光在空气中的散射');
  await p.evaluate(()=>fixture.ack());
  await eventually(async()=>await drafts.count()===1,'Deferred form did not finish');
  assert.equal(await selection(),'光在空气中的散射');
  assert.equal(await drafts.first().inputValue(),'继续写');
  console.log('PASS · a late send confirmation does not collapse the user’s selected answer text');
};
