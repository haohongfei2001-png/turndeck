// Optional check against the live guest page. Does not reuse an existing
// profile, send a prompt, grant permissions, capture text or take screenshots.
'use strict';
const {chromium}=require('playwright');
const path=require('node:path');
const ext=path.resolve(__dirname,'../extension');
async function inspect(){
  const ctx=await chromium.launchPersistentContext('',{
    executablePath:process.env.CHROMIUM_PATH,channel:'chromium',headless:process.env.TD_HEADFUL==='0'||(process.platform==='linux'&&!process.env.DISPLAY&&!process.env.WAYLAND_DISPLAY),
    locale:'zh-CN',viewport:{width:1350,height:840},
    args:['--disable-extensions-except='+ext,'--load-extension='+ext],
    ignoreDefaultArgs:['--disable-extensions']
  });
  try{
    const page=ctx.pages()[0];
    const res=await page.goto('https://chatgpt.com/',{waitUntil:'domcontentloaded',timeout:35000});
    if(!res?.ok()||new URL(page.url()).origin!=='https://chatgpt.com'){
      console.error('Site unavailable. Guest page not verified.',res?.status());
      process.exitCode=2;return;
    }
    const input='form[data-logged-out]:not([data-logged-out=false]) textarea#mobile-composer-prompt';
    await page.locator(input+':visible').first().waitFor({timeout:18000}).catch(()=>{});
    for(const width of [1350,680]){
      await page.setViewportSize({width,height:840});
      await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
      // document_idle and the native prompt can finish in either order.
      // Wait for a stable native target, never dismiss consent or sign in.
      const inspectPage=async()=>page.evaluate(query=>{
        const visible=n=>!!n.offsetWidth&&!!n.offsetHeight&&!n.closest('[hidden],[inert],[aria-hidden=true]');
        const fields=[...document.querySelectorAll(query)].filter(visible);
        const e=fields[0],f=e?.form,r=document.getElementById('turndeck-root')?.shadowRoot;
        const count=selector=>[...f?.querySelectorAll(selector)||[]].filter(visible).length;
        const b=e?.getBoundingClientRect();
        const target=b?document.elementFromPoint(b.left+b.width/2,b.top+b.height/2):null;
        const hit=!!e&&target===e;
        const sidebar=document.querySelector('#ds-sidebar[role="dialog"][aria-modal="true"]');
        const covered=!!sidebar&&!!document.querySelector(query)?.closest('[inert]')&&
          !!sidebar.querySelector('button[aria-label="关闭边栏"],button[aria-label="Close sidebar"]');
        return {covered,inputs:fields.length,editable:!!e&&!e.disabled&&!e.readOnly,hit,
          extension:!!r?.querySelector('[data-td-toggle]'),native:!document.documentElement.hasAttribute('data-td-active')&&
            !document.querySelector('[data-td-form],[data-td-hidden]')&&!!r?.querySelector('.entry')?.hidden,
          dictation:count('button[data-start-dictation]'),picker:!!f?.querySelector('input[type=file]')};
      },input);
      const ready=s=>s.inputs===1&&s.hit&&s.editable&&s.extension&&s.native;
      const limit=Date.now()+8500;
      let result=await inspectPage(),streak=0,closedSidebar=false;
      while(Date.now()<limit&&streak<3){
        // The website can expand its own navigation at a breakpoint and
        // temporarily make the whole composer inert, even with no extension.
        if(result.covered&&!closedSidebar){
          await page.keyboard.press('Escape');
          closedSidebar=true;
          await page.waitForTimeout(450);
          if((await inspectPage()).covered)await page.evaluate(()=>{
            const sidebar=document.querySelector('#ds-sidebar[role="dialog"][aria-modal="true"]');
            const dismiss=sidebar?.querySelector('button[aria-label="关闭边栏"],button[aria-label="Close sidebar"]');
            if(dismiss?.type==='button'&&!dismiss.disabled)dismiss.click();
          });
        }
        await page.waitForTimeout(180);
        result=await inspectPage();
        streak=ready(result)?streak+1:0;
      }
      console.log(JSON.stringify({width,closedSidebar,...result}));
      if(streak<3){
        console.error('Guest entry not verified. Inspect the visible form or access interstitial.');
        process.exitCode=1;
      }
    }
    if(!process.exitCode)console.log('PASS · live guest entry remains editable at both widths. No submission tested.');
  }finally{await ctx.close()}
}
inspect().catch(e=>{console.error('Guest entry unavailable',e.name);process.exitCode=2});
