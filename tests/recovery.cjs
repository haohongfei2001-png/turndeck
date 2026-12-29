// Fault injection is restricted to the disposable extension worker.
module.exports = async (page,url,worker,assert,eventually) => {
  const root=page.locator('#turndeck-root'), entry=root.locator('.entry');
  const values=()=>root.locator('textarea').evaluateAll(els=>els.map(e=>e.value));
  await page.goto(url);await require('./enter.cjs')(entry);
  await root.locator('textarea').first().fill('草稿甲');
  await worker.evaluate(()=>{
    const storage=chrome.storage.session;
    globalThis.savedGet=storage.get.bind(storage);
    storage.get=key=>typeof key==='string'?Promise.reject(new Error('test-only')):globalThis.savedGet(key);
  });
  try {
    await page.reload();await require('./enter.cjs')(entry);
    await root.locator('.retry-read').waitFor();
    await root.locator('textarea').first().fill('草稿乙');
    const retained=await worker.evaluate(async()=>Object.values(await globalThis.savedGet(null))
      .some(value=>value?.items?.[0]==='草稿甲'));
    assert.equal(retained,true,'A failed read must not cause an overwrite');
  }finally{
    await worker.evaluate(()=>{chrome.storage.session.get=globalThis.savedGet;delete globalThis.savedGet});
  }
  await root.locator('.retry-read').click();
  await eventually(async()=>(await values()).join()==='草稿乙,草稿甲','Merge the locally edited draft and the original');
  await page.reload();await require('./enter.cjs')(entry);
  await eventually(async()=>(await values()).join()==='草稿乙,草稿甲','Both drafts should survive recovery');
  await worker.evaluate(()=>{
    const storage=chrome.storage.session,get=storage.get.bind(storage);
    // Fail the draft read itself, never a simultaneous badge / activity lookup.
    storage.get=key=>{
      if(!/^tab\.\d+\.\//.test(key))return get(key);
      storage.get=get;return Promise.reject(new Error('test-once'));
    };
  });
  await page.reload();await require('./enter.cjs')(entry);
  await root.locator('.retry-read').waitFor();
  await root.locator('textarea').first().fill('草稿丙');
  await page.reload();await require('./enter.cjs')(entry);
  await eventually(async()=>(await values()).join()==='草稿丙,草稿乙,草稿甲','Reload before retry must retain all drafts');
  console.log('PASS · actual extension session read failure, no overwrite, recovery and reload');

  // Keep the actual storage promise pending. An outright rejection takes a different path.
  async function holdRead(whileHeld, markPending=false) {
    await worker.evaluate(markPending=>{
      const storage=chrome.storage.session,get=storage.get.bind(storage);
      globalThis.restoreRead=()=>{storage.get=get};
      storage.get=key=>{
        if(!/^tab\.\d+\.\//.test(key))return get(key);
        storage.get=get;
        return new Promise(resolve=>{
          globalThis.finishRead=()=>resolve(get(key).then(data=>{
            // Reload restores staged edits before the older stored drafts.
            if(markPending)(data[key].staged??data[key]).pending=[0];
            return data;
          }));
        });
      };
    },markPending);
    try {
      await page.reload();await require('./enter.cjs')(entry);
      await root.locator('.retry-read').waitFor({timeout:4000});
      assert.equal(await worker.evaluate(()=>!!globalThis.finishRead),true);
      await whileHeld();
    } finally {
      await worker.evaluate(()=>{
        globalThis.restoreRead();globalThis.finishRead?.();
        delete globalThis.restoreRead;delete globalThis.finishRead;
      });
    }
    await root.locator('.retry-read').waitFor({state:'detached',timeout:4000});
  }
  const first=root.locator('textarea').first();
  await holdRead(async()=>{
    await root.locator('.turn').nth(1).click();
    assert.equal(await root.locator('.turn').nth(1).getAttribute('aria-current'),'true');
    await first.fill('草稿丙');
    await first.press('Enter');
    await root.locator('.check-delivery').waitFor({timeout:2500});
    assert.deepEqual(await page.evaluate(()=>window.fixture.sent),[]);
    await first.fill('正在写');
    await first.evaluate(n=>n.setSelectionRange(1,2));
  },true);
  assert.deepEqual(await values(),['正在写','草稿丙','草稿乙','草稿甲']);
  assert.ok(await root.locator('[data-td-add]').isHidden(),'Recovery above the limit preserves the entire group');
  assert.equal(await first.evaluate(n=>n.getRootNode().activeElement===n),true);
  await page.keyboard.insertText('接着');
  assert.equal(await first.inputValue(),'正接着写');
  await holdRead(async()=>{assert.deepEqual(await values(),[''])});
  assert.deepEqual(await values(),['正接着写','草稿丙','草稿乙','草稿甲']);
  await root.locator('textarea').nth(1).press('Enter');
  await root.locator('.check-delivery').waitFor({timeout:2500});
  assert.deepEqual(await page.evaluate(()=>window.fixture.sent),[]);
  console.log('PASS · pending reads allow editing and protect send, focus, selection and all drafts');

  // Release the native page at the deadline without throwing away the
  // saved preference when the worker replies later.
  await worker.evaluate(async()=>{
    const local=chrome.storage.local;
    await local.set({split:true});
    const get=local.get.bind(local);
    local.get=async key=>{
      if(key!=='split')return get(key);
      local.get=get;
      await new Promise(resolve=>setTimeout(resolve,950));
      return get(key);
    };
  });
  await page.reload();
  await first.waitFor();
  assert.deepEqual(await values(),['正接着写','草稿丙','草稿乙','草稿甲']);
  console.log('PASS · late split preference restores the drafts without a second click');
};
