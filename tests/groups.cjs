// Disposable, local HTML only. Use the complete unpacked extension.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const extension=path.resolve(__dirname,'../extension');
const url='https://chatgpt.com/c/group-recovery';
const fixture=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8')
  .replace('data-logged-out','').replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="account-groups">');
async function check(ctx,worker){
  const create=async()=>{
    const page=await ctx.newPage();page.setDefaultTimeout(10500);
    await page.goto(url);
    const root=page.locator('#turndeck-root'),field=root.locator('textarea').first(),cards=root.locator('.turn');
    await root.locator('.entry:visible,textarea:visible').first().waitFor();
    if(await root.locator('.entry').isVisible())await root.locator('.entry').click();
    await field.waitFor();
    const place=async(index,top)=>{
      await cards.nth(index).click();
      await page.locator('#scroll').evaluate((el,top)=>el.scrollTop=top,top);
      await page.waitForTimeout(400);
    };
    const expect=async(text,index,top)=>{
      await page.waitForFunction(([text,index])=>{
        const root=document.getElementById('turndeck-root')?.shadowRoot;
        return root?.querySelector('textarea')?.value===text&&root.querySelectorAll('.turn')[index]?.getAttribute('aria-current')==='true';
      },[text,index]);
      await page.waitForFunction(y=>Math.abs(document.querySelector('#scroll').scrollTop-y)<3,top);
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const current=await page.locator('#scroll').evaluate(n=>n.scrollTop);
      assert.ok(Math.abs(current-top)<3,`Expected stable reading position ${top}, found ${current}`);
    };
    return {page,field,root,cards,place,expect};
  };
  const a=await create();await a.place(0,220);await a.field.fill('first group');
  const b=await create();assert.equal(await b.field.inputValue(),'');
  await b.place(1,430);await b.field.fill('second group');
  await a.root.locator('.more').click();await a.page.waitForTimeout(150);
  assert.equal(await a.root.locator('.recover-group').count(),0,'Must not offer a leased group');
  await a.root.locator('.more').click();await a.place(0,340);
  await b.page.close();await a.page.close();
  const c=await create();await c.expect('second group',1,430);
  const swap=async()=>{await c.root.locator('.more').click();await c.root.locator('.recover-group').click()};
  await swap();await c.expect('first group',0,340);
  await c.field.fill('edited first');await swap();await c.expect('second group',1,430);
  await swap();await c.expect('edited first',0,340);
  console.log('PASS · closed groups, last actual edit, paired reading and writing, same-page retrieval');
  // Recreate the same received message identifiers on the next document.
  const append=()=>{
    const list=document.querySelector('section[data-turn]').parentElement;
    for(const role of ['user','assistant']){
      const el=list.querySelector('section[data-turn="'+role+'"]').cloneNode(true);
      el.dataset.turnId='next-'+role;el.dataset.testid='conversation-turn-'+(list.children.length+1);
      const body=el.querySelector('[data-message-id]');body.dataset.messageId='received-'+role;
      body.firstElementChild.textContent=role==='user'?'Question four':'Newly received reply';
      list.append(el);
    }
  };
  await c.page.evaluate(append);
  await c.root.locator('.turn.new').waitFor();
  await c.page.addInitScript('document.addEventListener("DOMContentLoaded",'+append.toString()+')');
  await c.page.reload();await c.expect('edited first',0,340);
  await c.root.locator('.turn.new').waitFor();
  await c.cards.last().click();await c.place(0,340);
  await c.page.reload();await c.expect('edited first',0,340);
  assert.equal(await c.root.locator('.turn.new').count(),0);
  console.log('PASS · unseen reply survives reload, explicit open clears it without moving the reading position');
  const options=await ctx.newPage();
  await options.goto(new URL('options.html',worker.url()).href);
  options.on('dialog',d=>d.accept());
  await options.locator('#clear').click();await options.locator('output').waitFor();
  await c.field.fill('stale');
  await c.page.reload();await c.field.waitFor();assert.equal(await c.field.inputValue(),'');
  await options.locator('input').uncheck();
  await options.waitForFunction(()=>!document.querySelector('input').disabled);
  await c.page.reload();await c.field.waitFor();await c.field.fill('session draft');
  await c.page.reload();await c.field.waitFor();assert.equal(await c.field.inputValue(),'');
  assert.ok(!await worker.evaluate(async()=>Object.keys(await chrome.storage.local.get(null)).some(k=>k.startsWith('draft.'))));
  await c.page.close();const d=await create();assert.equal(await d.field.inputValue(),'');
  console.log('PASS · independent clear blocks stale writes, disabled persistence keeps new drafts only in the current document');
}
async function run(){
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',executablePath:process.env.CHROMIUM_PATH,
    headless:true,locale:'zh-CN',viewport:{width:1280,height:800},
    args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    await ctx.route('https://**/*',route=>route.request().url()===url?
      route.fulfill({contentType:'text/html; charset=utf-8',body:fixture}):route.abort());
    const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:8000});
    await check(ctx,worker);
  }finally{await ctx.close()}
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
module.exports={check,fixture,url};
