// Compare two installed builds on one machine. No account, web requests,
// golden screenshots, extra permissions, or product-specific style overrides.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {chromium}=require('playwright');
const here=path.resolve(__dirname,'../extension'), baseline=process.argv[2];
const url='https://chatgpt.com/c/approved-reader';
const html=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8');
async function render(extension){
  const ctx=await chromium.launchPersistentContext('',{
    executablePath:process.env.CHROMIUM_PATH,channel:'chromium',headless:true,locale:'zh-CN',
    viewport:{width:1280,height:814},deviceScaleFactor:2,
    args:['--disable-gpu-rasterization','--disable-extensions-except='+extension,'--load-extension='+extension,'--host-resolver-rules=MAP * ~NOTFOUND']
  });
  try{
    await ctx.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html; charset=utf-8',body:html}):r.abort());
    const p=ctx.pages()[0];p.setDefaultTimeout(8000);await p.goto(url);
    const root=p.locator('#turndeck-root'), ui=s=>root.locator(s);
    const out=new Map();
    async function frame(name){
      await p.mouse.move(1,2);
      await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
      // The approved change is contained within the long prompt. Compare
      // its geometry and every pixel outside it against the prior build.
      const heading=ui('.turn').nth(1).locator('span').first();
      if(process.env.TD_SHOTS){
        fs.mkdirSync(process.env.TD_SHOTS,{recursive:true});
        await p.screenshot({path:path.join(process.env.TD_SHOTS,(extension===here?'new-':'old-')+name+'.png'),animations:'disabled',caret:'hide'});
      }
      const box=await heading.boundingBox();
      // A single rasterization of the rounded editor can differ from the
      // very next frame by one grey level. Settle each build independently.
      // Never use the other build to pick a frame or allow a pixel tolerance.
      const mask=box?[heading]:[];
      if(name==='empty'){
        // The default empty editor now offers another draft. Check that
        // action separately and compare every pixel outside its container.
        if(extension===here)assert.ok(await ui('[data-td-add]').isVisible());
        mask.push(ui('.draft-actions'));
      }
      const capture=()=>p.screenshot({animations:'disabled',caret:'hide',mask});
      let image=await capture(),stable=false;
      for(let i=0;i<4&&!stable;i++){
        const next=await capture();
        stable=image.equals(next);image=next;
      }
      if(process.env.TD_SHOTS)
        fs.writeFileSync(path.join(process.env.TD_SHOTS,(extension===here?'new-':'old-')+name+'-checked.png'),image);
      assert.ok(stable,'Unstable rendering: '+name);
      assert.deepEqual(await heading.boundingBox(),box,'Moving long prompt: '+name);
      out.set(name,{box,image});
    }
    await ui('.entry').click();await ui('.turn').nth(1).click();
    const fields=ui('textarea');
    await fields.first().click();await frame('empty');
    await fields.first().fill('能画出这两条光路吗？');
    await ui('[data-td-add]').click();
    await fields.last().fill('如果空气中的尘埃增多，看到的晚霞就一定会更红吗？');
    await frame('two drafts');
    await p.evaluate(()=>document.documentElement.classList.add('dark'));
    await root.locator('aside').waitFor();
    await p.waitForFunction(()=>document.querySelector('#turndeck-root').hasAttribute('data-dark'));
    await frame('dark');
    const chooser=p.waitForEvent('filechooser');await ui('.attach').last().click();
    await (await chooser).setFiles({name:'大气光路与观测条件记录.txt',mimeType:'text/plain',buffer:Buffer.from('example')});
    await ui('.draft-file').waitFor();await frame('attachment');
    await p.setViewportSize({width:1024,height:660});await frame('short');
    await p.setViewportSize({width:700,height:740});
    await ui('.pick').waitFor();
    if(await ui('.pencil[aria-expanded=false]').isVisible())await ui('.pencil').click();
    await fields.last().click();await frame('bottom editor');
    await ui('.pick').click();await ui('.turn').first().waitFor();
    // Compare the reading surface with focus on a non-selected question.
    // The selected original action is tested separately in question-surface.
    await ui('.turn').first().focus();await frame('drawer');
    return out;
  }finally{await ctx.close()}
}
(async()=>{
  assert.ok(baseline&&path.isAbsolute(baseline)&&baseline!==here,'Supply the compiled approved extension directory');
  const ref=await render(baseline),candidate=await render(here);
  assert.equal(ref.size,7);
  for(const [name,original] of ref){
    assert.deepEqual(original.box,candidate.get(name).box,'Changed long-prompt bounds: '+name);
    assert.ok(original.image.equals(candidate.get(name).image),'Compare the rendered view with the approved baseline: '+name);
    console.log('PASS · matching prompt geometry and surrounding 2x rendering · '+name);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
