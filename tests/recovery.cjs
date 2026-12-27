// Fault injection is restricted to the disposable extension worker.
module.exports = async (page,url,worker,assert,eventually) => {
  const root=page.locator('#turndeck-root'), entry=root.locator('.entry');
  const values=()=>root.locator('textarea').evaluateAll(els=>els.map(e=>e.value));
  await page.goto(url);await entry.click();
  await root.locator('textarea').first().fill('草稿甲');
  await worker.evaluate(()=>{
    const storage=chrome.storage.session;
    globalThis.savedGet=storage.get.bind(storage);
    storage.get=key=>typeof key==='string'?Promise.reject(new Error('test-only')):globalThis.savedGet(key);
  });
  try {
    await page.reload();await entry.click();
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
  await page.reload();await entry.click();
  await eventually(async()=>(await values()).join()==='草稿乙,草稿甲','Both drafts should survive recovery');
  await worker.evaluate(()=>{
    const storage=chrome.storage.session,get=storage.get.bind(storage);
    storage.get=key=>{storage.get=get;return Promise.reject(new Error('test-once'))};
  });
  await page.reload();await entry.click();
  await root.locator('.retry-read').waitFor();
  await root.locator('textarea').first().fill('草稿丙');
  await page.reload();await entry.click();
  await eventually(async()=>(await values()).join()==='草稿丙,草稿乙,草稿甲','Reload before retry must retain all drafts');
  console.log('PASS · actual extension session read failure, no overwrite, recovery and reload');
};
