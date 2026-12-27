// I80/I81/I94. Same identifiers and local synthetic transcript after restart.
const {longUrl,longFixture,checkLong}=require('./long-answers.cjs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const extension=path.resolve(__dirname,'../extension'),url='https://chatgpt.com/c/reading-activity';
const html=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8').replace('data-logged-out','')
  .replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="reading-test">');
function populate(){
  const list=document.querySelector('#thread-list');
  for(let i=4;i<=28;i++)for(const role of ['user','assistant']){
    const el=list.querySelector('section[data-turn="'+role+'"]').cloneNode(true);
    el.dataset.turnId=role+'-'+i;el.dataset.testid='conversation-turn-'+(list.children.length+1);
    const message=el.querySelector('[data-message-id]');
    message.dataset.messageId=role+'-message-'+i;
    message.firstElementChild.textContent=(role==='user'?'问题':'回答')+i;
    list.append(el);
  }
}
function fixtureFor(phase){
  const updated=phase>=2?`
    const body=document.querySelector('#thread-list section:last-child .markdown');
    body.innerHTML='回答29<img src="data:image/svg+xml,%3Csvg/%3E"><img src="data:image/svg+xml,%3Csvg/%3E"><canvas></canvas><a href="blob:demo" download="demo.csv"></a><div data-tool-result="final"></div>';
  `:'';
  return html+'<script>('+populate.toString()+')();'+updated+'</script>';
}
async function check(page,phase){
  const root=page.locator('#turndeck-root'),turns=root.locator('.turn'),newest=root.locator('.turn.new');
  const field=root.locator('textarea').first(),scroll=page.locator('#scroll'),reply=page.locator('section[data-turn=assistant] .markdown').last();
  const end=turns.last(),first=turns.first();
  const switched=async()=>{await end.click();await first.click()};
  const settled=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const opened=async()=>{
    await root.locator('.entry:visible,textarea:visible').first().waitFor();
    if(await root.locator('.entry').isVisible())await root.locator('.entry').click();
    await field.waitFor();await turns.nth(27).waitFor({state:'attached'});
  };
  const resume=async()=>{
    await opened();
    assert.equal(await field.inputValue(),'待写');
    assert.equal(await turns.nth(26).getAttribute('aria-current'),'true');
    await first.click();await settled();
    const y=await scroll.evaluate(e=>e.scrollTop);
    assert.ok(Math.abs(y-625)<3,'Expected 625 after short answers, got '+y);
    await turns.nth(1).click();await settled();
    const other=await scroll.evaluate(e=>e.scrollTop);
    assert.ok(Math.abs(other-477)<3,'Second answer lost its independent position, got '+other);
    await first.click();await settled();
  };
  await page.goto(url);
  if(phase===0){
    await opened();await first.click();await field.fill('待写');
    await scroll.evaluate(el=>el.scrollTop=625);
    await turns.nth(1).click();await scroll.evaluate(el=>el.scrollTop=477);
    // Switch before the debounce fires. Do not rely on idle time to save
    // both real offsets. Give each short answer time to store its selection.
    for(let i=2;i<=26;i++){await turns.nth(i).click();await page.waitForTimeout(250)}
    await page.reload();await resume();
    await turns.nth(26).click();await page.waitForTimeout(400);
    console.log('PASS · I80/I94 two long-answer anchors survive 25 short selections and reload');
    return;
  }
  if(phase===1){
    await resume();
    assert.equal(await newest.count(),0);
    await reply.evaluate(el=>el.insertAdjacentHTML('beforeend','<img alt="existing">'));
    await switched();
    await reply.evaluate(el=>{
      el.querySelector('img').src='data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E';
      el.insertAdjacentHTML('beforeend','<div role="status">完成</div><span data-placeholder>等待</span>');
      el.style.width='95%';
    });
    await settled();assert.equal(await newest.count(),0);
    for(const markup of ['<img src="data:image/svg+xml,%3Csvg/%3E">','<canvas></canvas>',
      '<a href="blob:demo" download="demo.csv"></a>','<div data-tool-result="final"></div>']){
      await reply.evaluate((el,html)=>el.insertAdjacentHTML('beforeend',html),markup);
      await newest.waitFor();assert.equal(await first.getAttribute('aria-current'),'true');
      await switched();assert.equal(await newest.count(),0);
    }
    await reply.evaluate(el=>el.firstChild.data='回答29');
    await newest.waitFor();
    await page.waitForTimeout(330);
    console.log('PASS · I80 restart, I81 new image, chart, download, final result, equal-length replacement and exclusions');
    return;
  }
  await opened();
  assert.equal(await newest.count(),0,'Reload and restart must not infer unread changes');
  assert.equal(await first.getAttribute('aria-current'),'true');
  console.log('PASS · previously unseen replies are not replayed after restart');
}
async function run(){
  const expected=[];
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-activity-'));
  try{
    for(let phase=0;phase<3;phase++){
      const ctx=await chromium.launchPersistentContext(dir,{channel:'chromium',headless:true,executablePath:process.env.CHROMIUM_PATH,
        locale:'zh-CN',viewport:{width:1280,height:800},args:['--disable-extensions-except='+extension,'--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']});
      try{
        await ctx.route('**/*',route=>route.request().url()===longUrl?
          route.fulfill({contentType:'text/html; charset=utf-8',body:longFixture(html)}):route.request().url()===url?
          route.fulfill({contentType:'text/html; charset=utf-8',body:fixtureFor(phase)}):route.abort());
        const page=ctx.pages()[0];page.setDefaultTimeout(8500);await check(page,phase);
        if(phase<2)await checkLong(page,phase,expected,ctx.serviceWorkers()[0]);
      }finally{await ctx.close()}
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1});
module.exports={check,fixtureFor,url};
