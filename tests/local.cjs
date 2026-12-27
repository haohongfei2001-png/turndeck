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
    await next.locator('#turndeck-root .remove').click();
    await next.reload();await other.first().waitFor();assert.equal(await other.first().inputValue(),'');
  }finally{await next.close()}
  await p.goto(otherUrl);await fields.first().waitFor();assert.deepEqual(await values(),['']);
  await p.goto(url);await fields.first().waitFor();assert.deepEqual(await values(),['初稿','乙']);
  await fields.first().press('Enter');await eventually(async()=>(await values()).join()==='乙','Confirmed draft was retained');
  await p.reload();await fields.first().waitFor();assert.deepEqual(await values(),['乙']);
  await change('');await eventually(async()=>await fields.count()===1&&(await values())[0]==='','Unknown identity exposed old drafts');
  await fields.first().fill('页面临时输入');await p.reload();await fields.first().waitFor();
  assert.deepEqual(await values(),['乙']);
  console.log('PASS · isolated accounts, same-chat tabs, close/reopen, explicit removal, unknown identity and sent drafts');
};
