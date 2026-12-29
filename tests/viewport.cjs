// Offscreen editors keep their selection. Adding a draft never selects a populated neighbour.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),drafts=root.locator('textarea'),group=root.locator('.drafts');
  const sent=()=>p.evaluate(()=>fixture.sent);
  const make=async values=>{
    for(const [i,text] of values.entries()){
      if(i)await root.locator('[data-td-add]').click();
      await drafts.last().fill(text);
    }
  };
  const values=()=>drafts.evaluateAll(ns=>ns.map(n=>n.value));
  const settle=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const select=el=>el.evaluate(n=>{n.focus();n.setSelectionRange(0,n.value.length,'backward')});
  await p.setViewportSize({width:1146,height:810});
  await p.goto(url);await require('./enter.cjs')(root.locator('.entry'));
  const lines=Array.from({length:4},(_,i)=>('稿件 '+i+'\n').repeat(10)+'结尾');
  await make(lines);
  await select(drafts.last());await group.hover({position:{x:3,y:40}});await p.mouse.wheel(0,-3000);
  await eventually(async()=>await group.evaluate(el=>el.scrollTop===0),'Scroll back to the first draft');
  const box=await group.boundingBox();
  assert.ok((await drafts.last().boundingBox()).y>box.y+box.height);
  await p.keyboard.type('abc');await p.keyboard.press('Backspace');await p.keyboard.insertText('贴入');
  await drafts.last().evaluate(el=>{
    const data=new DataTransfer();data.items.add(new File(['X'],'private.png',{type:'image/png'}));
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:data}));
  });
  await p.keyboard.press('Enter');await p.waitForTimeout(220);
  assert.equal(await root.locator('.draft-file').count(),0);
  assert.deepEqual(await sent(),[]);assert.deepEqual(await values(),lines);
  assert.deepEqual(await drafts.last().evaluate(n=>[n.selectionStart,n.selectionEnd]),[0,lines.at(-1).length]);
  await root.locator('.more').click();await root.locator('.return-action').click();await settle();
  assert.equal((await p.locator('#prompt-textarea').innerText()).trim(),'');assert.deepEqual(await sent(),[]);
  await require('./enter.cjs')(root.locator('.entry'));
  assert.deepEqual(await values(),lines);
  await drafts.first().click();await drafts.first().evaluate(n=>{n.scrollTop=36;n.setSelectionRange(0,0)});
  await p.locator('#scroll').hover();await p.mouse.wheel(0,360);await p.keyboard.type('OK');
  await p.keyboard.press('Enter');
  await eventually(async()=>(await sent()).length===1,'Visible draft remains usable');
  assert.deepEqual(await sent(),['OK'+lines[0]]);
  console.log('PASS · I84 hidden draft rejects mutation, attachment, send and implicit native edits');

  await p.goto(otherUrl);await require('./enter.cjs')(root.locator('.entry'));
  const samples=['SECRET','PUBLIC','OTHER'];
  await make(samples);await select(drafts.first());
  const add=root.locator('[data-td-add]');
  const rows=root.locator('.draft');
  for(const target of ['gap','keyboard']){
    await drafts.last().click();
    if(target==='gap'){
      const a=await rows.nth(1).boundingBox(),b=await rows.last().boundingBox();
      assert.ok(b.y>a.y+a.height,'Adjacent drafts need a visible separation');
      await p.mouse.click(a.x+a.width/2,(a.y+a.height+b.y)/2);
    }else{
      await add.press('Enter');
      assert.equal(await drafts.count(),4);
      await rows.last().locator('.remove').press('Enter');
      assert.ok(await group.evaluate(n=>n.getRootNode().activeElement===n));
    }
    assert.ok(await drafts.evaluateAll(ns=>ns.every(n=>n.getRootNode().activeElement!==n)));
    await p.keyboard.type('abc');await p.keyboard.insertText('粘贴');await p.keyboard.press('Enter');await settle();
    assert.deepEqual(await values(),samples,'Neutral focus changed another draft via '+target);
    assert.deepEqual(await sent(),[],'Neutral focus submitted another draft via '+target);
    assert.deepEqual(await drafts.first().evaluate(n=>[n.selectionStart,n.selectionEnd]),[0,6]);
  }
  const actions=root.locator('.draft-actions');
  await actions.click({position:{x:3,y:5}});
  await p.keyboard.type('abc');await p.keyboard.insertText('贴入');await p.keyboard.press('Enter');await settle();
  assert.deepEqual(await values(),samples);assert.deepEqual(await sent(),[]);
  for(const gesture of ['click','keyboard']){
    await select(drafts.first());
    if(gesture==='click')await add.click();
    else await add.press('Enter');
    assert.ok(await drafts.last().evaluate(n=>n.getRootNode().activeElement===n));
    await p.keyboard.press('Enter');await settle();
    assert.deepEqual(await values(),[...samples,'']);assert.deepEqual(await sent(),[]);
    assert.deepEqual(await drafts.first().evaluate(n=>[n.selectionStart,n.selectionEnd]),[0,6]);
    assert.ok(await add.isHidden());
    await rows.last().locator('.remove').click();
  }
  await p.keyboard.press('Enter');await settle();
  assert.deepEqual(await values(),samples);assert.deepEqual(await sent(),[]);
  await drafts.nth(1).click();await p.keyboard.press('End');await p.keyboard.type('!');
  assert.deepEqual(await values(),['SECRET','PUBLIC!','OTHER']);
  await p.keyboard.press('Enter');
  await eventually(async()=>(await sent()).length===1,'Only explicit selection can send');
  assert.deepEqual(await sent(),['PUBLIC!']);
  console.log('PASS · I85 adding and removing the adjacent blank draft never edits or sends a neighbour');

  await p.evaluate(()=>{
    fixture.finish();
    const b=append('user','测试匹配边界');const a=append('assistant','');
    a.innerHTML='<p>结论暂时不</p><p>可靠性待核</p><p>仪器<br>故障</p><ul><li>苹果</li><li>手机</li></ul>'+
      '<table><tr><td>0.23</td><td>17</td></tr></table><p>不<strong>可靠</strong></p><p>不<em>可</em><a>靠</a></p>';
  });
  await root.locator('.turn').last().waitFor();
  await root.locator('.more').click();await root.locator('.search-action').click();
  const query=root.locator('.search input'),matches=root.locator('.turn.matched');
  for(const q of ['0.2317','仪器故障','苹果手机']){
    await query.fill(q);assert.equal(await matches.count(),0,q);
  }
  for(const q of ['0.23','17','不可靠']){
    await query.fill(q);assert.equal(await matches.count(),1,q);
  }
  await query.press('Enter');assert.equal(await root.locator('.passages output').innerText(),'1 / 2');
  await root.locator('.passages button').last().click();
  assert.equal(await root.locator('.passages output').innerText(),'2 / 2');
  assert.equal(await p.evaluate(()=>CSS.highlights.get('turndeck-passage').values().next().value.toString()),'不可靠');
  console.log('PASS · I89 no phantom matches across paragraph, line, list or cell boundaries');
};
