// Exercise the same editors across changes of height, visibility and native configuration.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const root=page.locator('#turndeck-root'),panel=root.locator('aside'),entry=root.locator('.entry');
  const drafts=root.locator('textarea'),first=drafts.first(),last=drafts.last();
  const add=root.locator('[data-td-add]'),group=root.locator('.drafts');
  const width=()=>panel.evaluate(el=>el.offsetWidth);
  const values=()=>drafts.evaluateAll(xs=>xs.map(x=>x.value));
  await page.setViewportSize({width:1146,height:860});
  await page.goto(url);
  await page.evaluate(()=>{
    document.querySelector('#ds-sidebar').style.width='246px';
    const q=document.querySelectorAll('[data-turn=user] .whitespace-pre-wrap')[1];
    const file=document.createElement('span');
    file.dataset.fileName='sample.txt';
    q.parentNode.append(file);
  });
  await entry.click();
  const normal=await width();
  const row=root.locator('.draft');
  await first.fill('如果换成火星呢？');
  await add.click();await last.fill('从月球上看地球呢？');
  assert.ok((await row.evaluateAll(rs=>rs.map(n=>n.offsetHeight))).every(h=>h>0));
  const short=await row.first().evaluate(n=>n.offsetHeight);
  assert.ok(await root.locator('.material').evaluate(el=>{
    const exp=el.parentElement.querySelector('.expand').getBoundingClientRect();
    return exp.height>0&&exp.bottom<=el.getBoundingClientRect().top;
  }),'Opening a long question and viewing its file must have separate targets');
  const long=Array(20).fill('一段长问题').join('\n');
  await first.fill(long);
  await eventually(async()=>await row.first().evaluate(n=>n.offsetHeight)>short,'Draft grows vertically');
  assert.equal(await width(),normal,'Editing must keep the reply column width');
  await first.fill('如果换成火星呢？');
  await last.focus();
  assert.equal(await root.locator('textarea:visible').count(),2);
  await root.locator('.tools').last().hover();
  await root.locator('.remove').last().click();
  await first.fill('');assert.equal(await width(),normal);
  await first.fill('原稿');
  await root.locator('.remove').click();
  assert.equal(await width(),normal);
  await root.locator('.undo').click();
  assert.deepEqual(await values(),['原稿'],'Undo must not leave an automatic empty editor');
  assert.equal(await width(),normal);
  await root.locator('.remove').click();
  await first.fill('删除后写的另一份');await root.locator('.undo').click();
  assert.deepEqual(await values(),['原稿','删除后写的另一份']);

  await last.fill(long);await add.click();await last.fill(long);
  const saved=await values();
  await eventually(()=>group.evaluate(el=>el.scrollTop>0),'Two long drafts scroll the group to the last editor');
  const inView=el=>{
    const b=el.getBoundingClientRect();
    return el.getRootNode().elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('button')===el;
  };
  assert.ok(await add.evaluate(inView),'Add draft scrolled away');
  await first.click();
  assert.ok(await group.evaluate(el=>el.scrollTop<el.scrollHeight-el.clientHeight));
  assert.ok(await add.evaluate(inView),'Add draft moved out of reach at the top');
  await last.click();assert.deepEqual(await values(),saved);
  await first.click();
  assert.equal(await width(),normal);
  assert.deepEqual(await values(),saved);
  console.log('PASS · compact grouped drafts, reachable actions, attached question, precise undo and editor width');

  // System text services use the focused editor. A replacement event must
  // not change a sibling, the native composer or trigger a submission.
  await first.evaluate(e=>{
    e.select();e.setRangeText('听写插入',0,e.value.length,'end');
    e.dispatchEvent(new InputEvent('input',{inputType:'insertReplacementText',data:e.value,bubbles:true}));
  });
  saved[0]='听写插入';
  assert.deepEqual(await values(),saved);
  assert.equal(await page.locator('#prompt-textarea').textContent(),'');
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[]);
  await page.evaluate(()=>{
    window.changes=[];
    for(const [key,text] of [['modelSelector','A'],['reasoningSelector','自动'],['toolMode','工具']]){
      const el=document.createElement('button');el.type='button';el.dataset[key]='';
      el.textContent=text;el.setAttribute('aria-haspopup','menu');
      el.onclick=()=>{changes.push(key);el.textContent=text+'+'};
      document.querySelector('form').append(el);
    }
  });
  const options=root.locator('.settings');
  await eventually(async()=>await options.count()===3,'Missing native configuration');
  await page.evaluate(()=>{
    const b=document.querySelector('[data-tool-mode]');b.disabled=true;b.setAttribute('aria-pressed','true');
  });
  await eventually(async()=>await options.last().isDisabled()&&await options.last().getAttribute('aria-pressed')==='true','Disabled native setting advertised as available');
  await page.evaluate(()=>document.querySelector('[data-tool-mode]').disabled=false);
  await eventually(async()=>await options.last().isEnabled(),'Unblocked native setting not mirrored');
  for(const index of [1,2,0]){
    await drafts.nth(index).focus();
    await options.nth(index).click();
    assert.equal(await entry.isVisible(),false);await first.waitFor();
    assert.deepEqual(await values(),saved);
  }
  assert.deepEqual(await options.allTextContents(),['A+','自动+','工具+']);
  assert.deepEqual(await page.evaluate(()=>changes),['reasoningSelector','toolMode','modelSelector']);
  await page.evaluate(()=>{
    const ui=document.querySelector('#turndeck-root').shadowRoot;
    const observer=new MutationObserver(()=>{
      if(!ui.querySelector('.composer-note'))return;
      fixture.modelOnCancel=ui.querySelector('.settings').textContent;
      observer.disconnect();
    });
    observer.observe(ui,{subtree:true,childList:true});
    document.querySelector('#prompt-textarea').addEventListener('input',()=>{
      document.querySelector('[data-model-selector]').textContent='B';
    },{once:true});
  });
  await root.locator('.send').first().click();
  await root.locator('.composer-note').waitFor();
  assert.deepEqual(await page.evaluate(()=>fixture.sent),[],'Never submit after a concurrent model change');
  assert.equal(await entry.isVisible(),false);assert.deepEqual(await values(),saved);
  assert.equal(await page.evaluate(()=>fixture.modelOnCancel),'B','Cancellation showed stale controls');
  assert.equal(await options.first().innerText(),'B');
  console.log('PASS · shared native controls target their own popup and block a changed configuration during submission');
};
