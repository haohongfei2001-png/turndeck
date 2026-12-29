// All account IDs below belong to intercepted local HTML only.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const ctx=p.context(), root=p.locator('#turndeck-root'), fields=root.locator('textarea');
  const values=()=>fields.evaluateAll(nodes=>nodes.map(e=>e.value));
  const setup=async(page,user)=>{
    await page.addInitScript(id=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('form').removeAttribute('data-logged-out');
      document.documentElement.dataset.userId=id;
    }),user);
    await page.goto(url);
  };
  await setup(p,'account-one');
  await root.locator('.entry').click();
  await fields.first().fill('初稿');await root.locator('[data-td-add]').click();
  await fields.last().fill('乙');
  const change=user=>p.evaluate(id=>document.documentElement.dataset.userId=id,user);
  await change('account-two');
  await eventually(async()=>(await values()).join()===''&&await fields.count()===1,'Another account saw drafts');
  await fields.first().fill('新账号');
  await change('account-one');
  await eventually(async()=>(await values()).join()==='初稿,乙','Return to the same account');
  const tab=await ctx.newPage();
  await setup(tab,'account-one');
  const parallel=tab.locator('#turndeck-root textarea').first();
  await parallel.waitFor();assert.equal(await parallel.inputValue(),'');
  await parallel.fill('另一个标签');
  await tab.close();
  const next=await ctx.newPage();
  try{
    await setup(next,'account-one');
    const other=next.locator('#turndeck-root textarea');
    await other.first().waitFor();assert.equal(await other.first().inputValue(),'另一个标签');
    await next.locator('#turndeck-root .tools').hover();
    await next.locator('#turndeck-root .remove').click();
    await next.reload();await other.first().waitFor();assert.equal(await other.first().inputValue(),'');
  }finally{await next.close()}
  await p.goto(otherUrl);await fields.first().waitFor();assert.deepEqual(await values(),['']);
  await p.goto(url);await fields.first().waitFor();assert.deepEqual(await values(),['初稿','乙']);
  // Only the delivered text retires. The in-place continuation stays
  // writable on this visit and must not become another restored draft.
  await fields.first().press('Enter');
  await eventually(async()=>(await values()).join()===',乙','Missing continuation or retained submitted text');
  assert.deepEqual(await values(),['','乙']);
  assert.deepEqual(await p.evaluate(()=>fixture.sent),['初稿']);
  assert.equal(await root.locator('.draft textarea').count(),1);
  assert.equal(await root.locator('.draft textarea').inputValue(),'乙');
  assert.ok(await root.locator('.continuation textarea').evaluate(el=>
    !el.readOnly&&!el.disabled&&el.getRootNode().activeElement===el));
  await p.reload();await fields.first().waitFor();assert.deepEqual(await values(),['乙']);
  await change('');await eventually(async()=>await fields.count()===0&&await root.locator('.entry').isHidden(),'Unknown identity exposed old drafts');
  await p.reload();await fields.first().waitFor();
  assert.deepEqual(await values(),['乙']);
  console.log('PASS · isolated accounts, same-chat tabs, close/reopen, explicit removal, unknown identity and sent drafts');

  // A failed read lets the user type locally. Erasing this new text before
  // retry must leave the original record and its editing deadline intact.
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker');
  await worker.evaluate(()=>{
    const local=chrome.storage.local,get=local.get.bind(local);
    local.get=key=>{
      if(typeof key!=='string'||!key.startsWith('draft.'))return get(key);
      local.get=get;return Promise.reject(new Error('test-only'));
    };
  });
  await p.reload();
  const retry=root.locator('.retry-read');
  await retry.waitFor();
  await fields.first().fill('暂时编辑');await fields.first().fill('');
  await retry.click();
  await eventually(async()=>(await values()).join()==='乙','Clearing temporary input deleted the old draft');
  await p.reload();await fields.first().waitFor();assert.deepEqual(await values(),['乙']);
  console.log('PASS · clearing temporary text after an interrupted durable read and reloading');

  // Simulate a draft crossing its deadline immediately after restoration.
  // Only the isolated worker clock is held back, never the live editor's.
  await worker.evaluate(async()=>{
    const local=chrome.storage.local;
    const [key,row]=Object.entries(await local.get(null)).find(([k,r])=>k.startsWith('draft.')&&r.items.join()==='乙');
    const now=Date.now, deadline=now()-1;
    await local.set({[key]:{...row,expires:[deadline],until:deadline}});
    globalThis.resumeClock=()=>{Date.now=now;delete globalThis.resumeClock};
    Date.now=()=>deadline-1;
  });
  try{await p.reload();await fields.first().waitFor();assert.deepEqual(await values(),['乙'])}
  finally{await worker.evaluate(()=>globalThis.resumeClock())}
  await root.locator('[data-td-add]').click();await fields.last().fill('丙');
  assert.deepEqual(await values(),['乙','丙'],'Expiry interrupted a live editor');
  const switchChat=async(path,label)=>p.evaluate(([path,label])=>{
    history.pushState({},'',path);
    document.querySelector('section .whitespace-pre-wrap').textContent=label;
    document.querySelector('form').dataset.conversation=label;
  },[path,label]);
  await switchChat(otherUrl,'B');
  await eventually(async()=>await fields.count()===1&&(await values())[0]==='','Missing clean second chat');
  await switchChat(url,'A');
  await eventually(async()=>(await values()).join()==='丙','Restored expired drafts from page cache');
  console.log('PASS · expiry across same-document navigation without clearing a live editor');
};
