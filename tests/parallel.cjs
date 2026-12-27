// The local form is the observable boundary. Never retry the losing click.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const other=await page.context().newPage(),independent=await page.context().newPage();
  const setup=async(p,path,text)=>{
    await p.goto(path);
    const ui=p.locator('#turndeck-root');
    await require('./enter.cjs')(ui.locator('.entry'));
    const field=ui.locator('textarea').first();
    await field.fill(text);
    return {p,ui,field,text,send:()=>field.press('Enter'),sent:()=>p.evaluate(()=>fixture.sent)};
  };
  try{
    const a=await setup(page,url,'同一对话甲'), b=await setup(other,url,'同一对话乙');
    const count=async()=>(await a.sent()).length+(await b.sent()).length;
    await Promise.all([a.send(),b.send()]);
    await eventually(async()=>await count()>0,'No native send');
    await page.waitForTimeout(300);
    assert.equal(await count(),1);
    const [owner,idle]=(await a.sent()).length?[a,b]:[b,a];
    await idle.field.fill('还能继续写');
    await idle.send();await idle.p.waitForTimeout(270);
    assert.equal(await count(),1);assert.equal(await idle.field.inputValue(),'还能继续写');
    const c=await setup(independent,otherUrl,'另一个对话');
    await c.send();await eventually(async()=>(await c.sent()).length===1,'Independent chat blocked');
    await owner.p.evaluate(()=>fixture.finish());await idle.p.waitForTimeout(320);
    assert.equal(await count(),1,'A blocked click must not be queued');
    await idle.send();await eventually(async()=>await count()===2,'Manual send after finish');
    assert.deepEqual(await idle.sent(),['还能继续写']);
    await idle.p.evaluate(()=>fixture.finish());await c.p.evaluate(()=>fixture.finish());
    console.log('PASS · I64 same-conversation exclusion, other conversations, no queue and explicit resume');
  }finally{await other.close();await independent.close()}
};
