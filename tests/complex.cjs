module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),entry=root.locator('.entry'),draft=root.locator('textarea');
  const turns=root.locator('.turn'),send=root.locator('.send'),scroll=p.locator('#scroll');
  const settle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await p.goto(url);
  await p.evaluate(()=>{
    const list=document.querySelector('#thread-list');
    list.replaceChildren(list.firstElementChild);
    const menu=document.createElement('button');menu.type='button';menu.dataset.modelSelector='';
    menu.textContent='Model A';menu.setAttribute('aria-haspopup','menu');
    menu.onclick=()=>menu.textContent='Model B';document.querySelector('form').prepend(menu);
  });
  await entry.click();await draft.fill('第二稿');await draft.press('Enter');
  assert.equal(await send.isEnabled(),false);assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  await p.evaluate(()=>{const a=append('assistant','');window.first=a});
  await settle();assert.equal(await send.isEnabled(),false);
  await p.evaluate(()=>window.first.textContent='已确认的回答');
  await eventually(()=>send.isEnabled(),'Confirmed first answer');
  await root.locator('[data-td-add]').click();await draft.last().fill('第三稿');
  await draft.first().focus();await root.locator('.settings').click();
  assert.equal(await entry.isVisible(),false,'Shared setting must keep the split view open');
  await eventually(async()=>await root.locator('.settings').innerText()==='Model B','Shared setting update');
  assert.deepEqual(await draft.evaluateAll(ns=>ns.map(n=>n.value)),['第二稿','第三稿']);
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  await p.evaluate(()=>{
    const input=append('user','补充甲');const b=append('user','补充乙');
    const result=append('assistant','同一个原生结果');
    result.closest('section').dataset.responseFor=[input.parentElement.dataset.messageId,b.parentElement.dataset.messageId].join(' ');
    append('assistant','同一轮的第二段');
  });
  for(const i of [1,2,1]){
    await turns.nth(i).click();
    assert.deepEqual(await p.locator('[data-td-answer] .markdown').allInnerTexts(),['同一个原生结果','同一轮的第二段']);
  }
  await turns.first().click();
  await p.evaluate(()=>{
    const body=append('assistant','普通问句？');
    const action=document.createElement('button');action.textContent='确认';
    action.onclick=()=>fixture.actions++;body.append(action);window.blocker=action;
  });
  await settle();assert.equal(await root.locator('.need').isVisible(),false);
  await p.evaluate(()=>{
    const old=document.createElement('span');old.setAttribute('role','alert');old.hidden=true;
    document.querySelector('.markdown').append(old);
    window.blocker.dataset.requiresUserAction='true';
  });
  await root.locator('.need').waitFor();assert.equal(await turns.first().getAttribute('aria-current'),'true');
  await root.locator('.need').click();await entry.waitFor();
  assert.equal(await p.evaluate(()=>fixture.actions),0);
  await p.evaluate(()=>{
    window.blocker.remove();
    const older=document.createElement('button');older.dataset.loadEarlier='';
    older.onclick=()=>{fixture.loads=(fixture.loads||0)+1;older.remove()};
    document.querySelector('main').prepend(older);
  });await entry.click();
  assert.equal(await p.evaluate(()=>fixture.loads),undefined);
  await root.locator('.older').click();
  await root.locator('.older').waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>fixture.loads),1);
  assert.deepEqual(await draft.evaluateAll(ns=>ns.map(n=>n.value)),['第二稿','第三稿']);
  assert.equal(await root.locator('.need').isVisible(),false);
  console.log('PASS · before first reply, shared native setting, explicit shared result and action without approval');
  await p.evaluate(()=>{
    for(let i=0;i<2;i++){
      const body=append('user',''),img=document.createElement('img');
      img.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="'+(28+i)+'"/>');
      img.alt='image-'+i;body.append(img);append('assistant','结果 '+i);
    }
  });
  const picture=root.locator('.material').last();
  await picture.waitFor();
  // The same native image can initially show a placeholder, then load its real pixels.
  await p.locator('img[alt="image-1"]').evaluate(async img=>{
    img.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="red"/></svg>');
    await img.decode();
  });
  await eventually(()=>picture.evaluate(el=>{
    const canvas=el.querySelector('canvas');
    return canvas?.getContext('2d').getImageData(20,20,1,1).data[0]===255;
  }),'A late native image must replace the original thumbnail');
  await picture.click();
  await entry.waitFor();assert.ok(await p.locator('img[alt="image-1"]').isVisible());
  await entry.click();await root.locator('.material').first().click();
  assert.ok(await p.locator('img[alt="image-0"]').isVisible());
  await entry.click();
  await p.evaluate(()=>{const last=document.querySelector('#thread-list').lastElementChild.querySelector('.markdown');
    last.classList.add('result-streaming');window.growing=last;
    window.moreLines=()=>last.insertAdjacentHTML('beforeend','<p>新内容</p>'.repeat(20));moreLines();moreLines()});
  await turns.last().click();await settle();
  await scroll.hover();await p.mouse.wheel(0,12000);
  const gap=()=>scroll.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop);
  await eventually(async()=>await gap()<3,'Reach bottom manually');
  await p.evaluate(()=>moreLines());await settle();
  await eventually(async()=>await gap()<3,'Keep following explicit scroll to end');
  await p.mouse.wheel(0,-350);await eventually(async()=>await gap()>240,'Scroll up to stop');
  const old=await scroll.evaluate(el=>el.scrollTop);
  await p.evaluate(()=>moreLines());await settle();
  assert.equal(await scroll.evaluate(el=>el.scrollTop),old);
  console.log('PASS · inspect original images and follow only after a deliberate scroll to the live end');
};
