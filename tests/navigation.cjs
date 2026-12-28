// The old URL, messages and receiving form can each be the last to change.
module.exports = async (p,url,otherUrl,assert,eventually) => {
  const root=p.locator('#turndeck-root'),entry=root.locator('.entry'),edit=root.locator('textarea').first();
  const settle=()=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const load=async (path,label)=>{
    await p.goto(path);
    await p.evaluate(label=>{
      window.fixture.render=(v,part='all')=>{
        if(part!=='form'){
          document.querySelector('section .whitespace-pre-wrap').textContent=v+' 问题';
          document.querySelector('section h2').textContent=v+' 回答';
        }
        if(part!=='text')document.querySelector('form').dataset.conversation=v;
      };
      window.fixture.render(label);
      const f=document.querySelector('form'),normal=f.onsubmit;
      window.fixture.receipts=[];
      f.onsubmit=e=>{window.fixture.receipts.push(f.dataset.conversation);normal(e)};
    },label);
    await require('./enter.cjs')(entry);await edit.fill(label+' only');
    await p.waitForTimeout(110);
  };
  await load(otherUrl,'B');await load(url,'A');
  await p.evaluate(path=>history.pushState({},'',path),otherUrl);
  await p.waitForTimeout(350);
  const blocked=async()=>{
    await settle();
    assert.equal(await entry.isVisible(),false);
    assert.equal(await edit.isVisible(),false);
    assert.equal(await p.locator('#prompt-textarea').textContent(),'');
    assert.deepEqual(await p.evaluate(()=>fixture.receipts),[]);
  };
  await blocked();
  await p.evaluate(()=>fixture.render('B','text'));
  await blocked(); // The page is new but the old form is still connected.
  await p.evaluate(()=>fixture.render('B','form'));
  await require('./enter.cjs')(entry);
  await eventually(async()=>await edit.inputValue()==='B only','Original B draft was not restored');
  assert.equal(await root.locator('.turn').first().innerText(),'B 问题');
  // The page changes first. A submit in the same task must also be safe.
  await p.evaluate(()=>fixture.render('A'));
  await blocked();
  await p.goBack();await require('./enter.cjs')(entry);
  await eventually(async()=>await edit.inputValue()==='A only','Missing A after back navigation');
  await p.goForward();await blocked();
  await p.goBack();await require('./enter.cjs')(entry);
  assert.equal(await edit.inputValue(),'A only');
  await p.evaluate(path=>{history.pushState({},'',path);fixture.render('B')},otherUrl);
  await require('./enter.cjs')(entry);
  await eventually(async()=>await edit.inputValue()==='B only','Missing B after coherent switch');
  await edit.press('Enter');
  await eventually(async()=>await p.evaluate(()=>fixture.receipts.length===1),'Normal B send blocked');
  await eventually(async()=>await edit.inputValue()==='', 'Confirmed B send should clear its draft');
  assert.deepEqual(await p.evaluate(()=>[fixture.receipts,fixture.sent]),[['B'],['B only']]);
  console.log('PASS · URL-first, delayed composer, page-first, rapid back and correct receiving form');

  // A reused, unlabelled composer must wait for new transcript evidence.
  await p.goto(url);
  await require('./enter.cjs')(entry);await edit.fill('原会话');
  await p.evaluate(path=>history.pushState({},'',path),otherUrl);
  await settle();
  await p.evaluate(()=>document.querySelector('main').append(document.createElement('span')));
  await settle();assert.equal(await entry.isVisible(),false);
  await p.evaluate(()=>{
    document.querySelector('section [data-message-id]').dataset.messageId='msg-b';
    document.querySelector('section .whitespace-pre-wrap').textContent='另一个对话';
  });
  await require('./enter.cjs')(entry);await eventually(async()=>await edit.inputValue()==='','Unexpected draft on B');
  assert.equal(await root.locator('.turn').first().innerText(),'另一个对话');
  console.log('PASS · an unrelated mutation cannot release a stale unlabelled composer');
  await p.evaluate(()=>history.pushState({},'','/'));await settle();
  await p.evaluate(path=>history.pushState({},'',path),url);
  await settle();await p.waitForTimeout(100);
  assert.equal(await entry.isVisible(),false);
  assert.equal(await edit.isVisible(),false,'A homepage hop must not release the previous transcript');
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  await p.evaluate(()=>fixture.loadThread());
  await edit.waitFor();assert.equal(await edit.inputValue(),'原会话');
  console.log('PASS · a homepage between two chats preserves the stale transcript guard');
  // The original form gets its owner between two frames. Do not wait for a
  // paint between this last old-page update and the URL switching.
  await p.goto(otherUrl);await require('./enter.cjs')(entry);await edit.fill('B 草稿');
  await p.evaluate(async path=>{
    fixture.receipts=[];
    document.querySelector('section .whitespace-pre-wrap').textContent='B 最后一次更新';
    document.querySelector('form').dataset.conversation='B';
    await Promise.resolve();
    history.pushState({},'',path);
  },url);
  await blocked();
  await p.evaluate(()=>{
    document.querySelector('section .whitespace-pre-wrap').textContent='A 问题';
  });
  await blocked();
  await p.evaluate(()=>document.querySelector('form').dataset.conversation='A');
  await require('./enter.cjs')(entry);
  await eventually(async()=>await edit.inputValue()==='原会话','Missing original after late owner');
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  console.log('PASS · late owner before next frame cannot expose a draft beside another chat');
};
