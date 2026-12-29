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
    await require('./enter.cjs')(root.locator('.entry'));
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
  await b.page.close();await a.place(0,340);await a.page.close();
  const c=await create();await c.expect('second group',0,340);
  const swap=async()=>{await c.root.locator('.more').click();await c.root.locator('.recover-group').click()};
  // The list is asynchronous and does not block the menu. Make the
  // existing worker return after the short preference-read budget.
  await worker.evaluate(()=>{
    const fn=globalThis.metadata;
    globalThis.metadata=async(tab,msg)=>{
      if(msg.op!=='groups')return fn(tab,msg);
      globalThis.metadata=fn;
      const reply=await fn(tab,msg);
      await new Promise(resolve=>setTimeout(resolve,550));
      return reply;
    };
  });
  await swap();await c.expect('first group',0,340);
  await c.field.fill('edited first');await swap();await c.expect('second group',0,340);
  await swap();await c.expect('edited first',0,340);
  await c.cards.nth(1).click();await c.expect('edited first',1,430);
  await c.cards.first().click();await c.expect('edited first',0,340);
  console.log('PASS · draft retrieval preserves the selected answer and both reading positions');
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
  const bookmark=()=>worker.evaluate(async()=>Object.entries(await chrome.storage.local.get(null))
    .find(([k])=>k.startsWith('reading.'))?.[1]);
  await c.page.waitForTimeout(500);
  const lastRead=await bookmark();
  assert.ok(lastRead?.until);
  await c.page.reload();await c.expect('edited first',0,340);
  await c.page.waitForTimeout(450);
  assert.deepEqual(await bookmark(),lastRead,'Passive session restoration must not renew a bookmark');
  assert.equal(await c.root.locator('.turn.new').count(),0,'No unread inference across reload');
  await c.cards.last().click();await c.place(0,340);
  await c.page.reload();await c.expect('edited first',0,340);
  assert.equal(await c.root.locator('.turn.new').count(),0);
  console.log('PASS · new reply is local to this page, reading position survives reload');
  const options=await ctx.newPage();
  await options.goto(new URL('options.html',worker.url()).href);
  const stored=()=>worker.evaluate(async()=>Object.entries(await chrome.storage.local.get(null))
    .filter(([key])=>key.startsWith('draft.')).flatMap(([,r])=>r.items.map((text,i)=>[text,r.expires[i]])));
  const toggle=async enabled=>{
    await options.locator('#save').setChecked(enabled);
    await options.waitForFunction(()=>!document.querySelector('#save').disabled);
  };
  const before=await stored();
  assert.equal(before.length,2);
  await toggle(false);
  assert.deepEqual(await stored(),before);
  await c.field.fill('private edit');
  await c.root.locator('[data-td-add]').click();
  await c.root.locator('textarea').last().fill('private new');
  const untouched=before.filter(([text])=>text!=='edited first');
  assert.deepEqual(await stored(),untouched);
  await toggle(true);
  await c.field.fill('private edit!');
  await c.root.locator('textarea').last().fill('private new!');
  await c.root.locator('[data-td-add]').click();
  await c.root.locator('textarea').last().fill('after');
  await c.page.reload();await c.field.waitFor();
  assert.deepEqual(await c.root.locator('textarea').evaluateAll(es=>es.map(e=>e.value)),['after']);
  assert.deepEqual((await stored()).filter(([text])=>text!=='after'),untouched);
  console.log('PASS · I96 toggling does not clear other drafts, backfill protected edits or renew deadlines');
  await options.click('#clear');await options.check('#eraseDrafts');await options.click('#cancel');
  assert.equal((await stored()).length,2);
  await options.click('#clear');await options.check('#eraseDrafts');await options.check('#eraseReading');
  await options.click('#confirm');await options.waitForFunction(()=>!document.querySelector('#save').disabled);
  await c.field.fill('stale');
  await c.page.reload();await c.field.waitFor();assert.equal(await c.field.inputValue(),'');
  await toggle(false);
  await c.page.reload();await c.field.waitFor();await c.field.fill('page draft');
  await c.page.reload();await c.field.waitFor();assert.equal(await c.field.inputValue(),'');
  assert.deepEqual(await stored(),[]);
  await c.page.close();const d=await create();assert.equal(await d.field.inputValue(),'');
  await d.root.locator('[data-td-add]').click();
  const used=d.root.locator('.draft textarea').last();
  await used.fill('private before enabling');await used.fill('');
  await toggle(true);
  await d.page.waitForFunction(()=>document.querySelector('#turndeck-root').shadowRoot.querySelector('.draft textarea').title.includes('7'));
  await used.fill('never backfill');
  await d.root.locator('.draft textarea').first().fill('recover only the real draft');
  await d.page.waitForTimeout(300);
  assert.deepEqual((await stored()).map(([text])=>text),['recover only the real draft']);
  await d.page.reload();await d.field.waitFor();
  assert.deepEqual(await d.root.locator('.draft textarea').evaluateAll(fields=>fields.map(x=>x.value)),['recover only the real draft']);
  await d.root.locator('[data-td-add]').click();
  await d.page.waitForTimeout(300);
  const sibling=await create();
  // The page may already have closed while its worker release is queued.
  // Keep the menu open through that transition and require a fresh offer.
  await sibling.root.locator('.more').click();
  await sibling.page.waitForTimeout(150);
  assert.equal(await sibling.root.locator('.recover-group').count(),0);
  await d.page.close();
  assert.match(await sibling.root.locator('.recover-group').innerText(),/恢复 1 份/);
  await sibling.page.close();
  await worker.evaluate(()=>chrome.storage.local.set({split:false}));
  const browse=await ctx.newPage();
  await browse.goto(url);await browse.locator('#turndeck-root .entry').waitFor();
  await browse.goto('about:blank');
  const claims=await worker.evaluate(async()=>Object.keys(await chrome.storage.session.get(null)).filter(k=>k.includes('.lease.')));
  assert.deepEqual(claims,[]);
  const editor=await create();
  assert.deepEqual(await editor.root.locator('.draft textarea').evaluateAll(es=>es.map(e=>e.value)),['recover only the real draft']);
  await browse.close();
  console.log('PASS · native browsing leaves the group available, no empty placeholders in the count');
  console.log('PASS · independent clear blocks stale writes, off-period drafts never survive reload');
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
