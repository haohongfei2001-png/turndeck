// I86. Inspect actual extension storage, including the tab-only session area.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const worker=p.context().serviceWorkers()[0];
  const ui=p.locator('#turndeck-root'),fields=ui.locator('textarea');
  const values=()=>fields.evaluateAll(xs=>xs.map(x=>x.value));
  const enter=async()=>{await require('./enter.cjs')(ui.locator('.entry'));await fields.first().waitFor()};
  const read=()=>worker.evaluate(async()=>JSON.stringify([await chrome.storage.local.get(null),await chrome.storage.session.get(null)]));
  const set=async(state,user='temp-user-alpha')=>{
    await p.evaluate(([state,user])=>{
      const form=document.querySelector('form');
      if(state===null)delete form.dataset.temporaryChat;
      else form.dataset.temporaryChat=state;
      if(user)document.documentElement.dataset.userId=user;
      else delete document.documentElement.dataset.userId;
    },[state,user]);
    await p.waitForTimeout(370);
  };
  await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
    document.documentElement.dataset.userId='temp-user-alpha';
    const form=document.querySelector('form');form.removeAttribute('data-logged-out');
    form.dataset.temporaryChat=sessionStorage.getItem('ordinary')?'false':'true';
  }));
  await p.goto(url);await enter();
  await fields.first().fill('PRIVATE_86_A');
  await set(null);
  assert.deepEqual(await values(),['PRIVATE_86_A']);
  await ui.locator('[data-td-add]').click();await fields.last().fill('PRIVATE_86_GAP');
  await ui.locator('.remove').last().click();await ui.locator('.undo').click();
  await fields.last().evaluate(el=>{
    const data=new DataTransfer();
    data.items.add(new File(['demo'],'PRIVATE_86.png',{type:'image/png'}));
    el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData:data}));
  });
  assert.doesNotMatch(await read(),/PRIVATE_86/);
  await set('true');
  assert.deepEqual(await values(),['PRIVATE_86_A','PRIVATE_86_GAP']);
  await set('true','');assert.equal(await fields.count(),0);
  await set('true','temp-user-beta');await enter();
  assert.deepEqual(await values(),['']);
  await fields.first().fill('PRIVATE_86_B');
  await set('true');await enter();
  assert.deepEqual(await values(),['PRIVATE_86_A','PRIVATE_86_GAP']);
  await set('false');await enter();
  assert.deepEqual(await values(),['PRIVATE_86_A','PRIVATE_86_GAP']);
  assert.equal(await ui.locator('.draft-file').count(),1);
  await fields.first().fill('PRIVATE_86_REVISED');
  await ui.locator('[data-td-add]').click();await fields.last().fill('normal_86_only');
  await eventually(async()=>(await read()).includes('normal_86_only'),'New regular draft should persist');
  const raw=await read();
  assert.doesNotMatch(raw,/PRIVATE_86/);
  const persisted=Object.values(JSON.parse(raw)[0]).find(v=>v?.items?.includes('normal_86_only'));
  assert.deepEqual(persisted.items,['normal_86_only']);
  assert.deepEqual(persisted.files,[]);assert.deepEqual(persisted.quotes,[]);
  await p.evaluate(()=>sessionStorage.setItem('ordinary','true'));
  await p.reload();await enter();
  assert.deepEqual(await values(),['normal_86_only']);
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  console.log('PASS · I86 signal loss, mixed drafts, file isolation, identity loss, account switch and reload');
};
