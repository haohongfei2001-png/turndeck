// Isolated visual and keyboard checks. persistence.cjs covers actual worker and local storage.
const {chromium}=require('playwright');
const path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');

async function run(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const [locale,colorScheme] of [['zh-CN','light'],['en-US','dark']]){
      const page=await browser.newPage({locale,colorScheme});
      await page.addInitScript(()=>{
        globalThis.chrome??={};
        window.calls=[];
        window.fail=location.search==='?failed';
        chrome.runtime={sendMessage:async({op,enabled,split})=>{
          window.calls.push(op);
          if(window.fail)return null;
          return {draftLimit:3,rememberReading:true,enabled:op==='status'||enabled,epoch:'test',split:op==='status'||split};
        },openOptionsPage:async()=>{throw Error('Options unavailable')}};
        chrome.tabs={
          query:async()=>[{id:13}],
          sendMessage:async(id,msg)=>{
            window.calls.push(msg.from||'inspect');
            if(window.hang)return new Promise(resolve=>window.late=resolve);
            return msg.from?{changed:false}:{state:'ready',token:'fixture'};
          },
          create:async()=>window.calls.push('new tab')
        };
      });
      await page.goto(pathToFileURL(path.resolve(__dirname,'../extension/options.html')).href);
      const layout=page.locator('#layout'),limit=page.locator('#draftLimit'),reading=page.locator('#reading'),toggle=page.locator('#save'),clear=page.locator('#clear'),status=page.getByRole('status');
      assert.equal(await toggle.isChecked(),true);
      assert.equal(await page.locator('html').getAttribute('lang'),locale==='zh-CN'?'zh-CN':'en');
      assert.match(await page.locator('#scope').innerText(),/所有账号|all accounts/);
      assert.match(await page.locator('#scope').innerText(),/本机副本可能仍在|may leave local copies/);
      assert.match(await page.locator('#policy').innerText(),/修改旧稿|edited/);
      for(const width of [1280,390,320,240]){
        await page.setViewportSize({width,height:600});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        for(const control of [layout,limit,toggle,reading,clear]){
          const b=await control.boundingBox();
          assert.ok(b&&b.width>=24&&b.height>=24&&b.x>=0&&b.x+b.width<=width);
        }
      }
      await page.emulateMedia({reducedMotion:'reduce',forcedColors:'active'});
      await page.keyboard.press('Tab');
      assert.equal(await layout.evaluate(e=>e.matches(':focus-visible')),true);
      await page.keyboard.press('Tab');
      assert.equal(await limit.evaluate(e=>e.matches(':focus-visible')),true);
      await page.keyboard.press('Tab');
      assert.equal(await toggle.evaluate(e=>e.matches(':focus-visible')),true);
      assert.equal(await toggle.evaluate(e=>getComputedStyle(e,'::before').transitionDuration),'0s');
      await page.keyboard.press('Space');
      assert.equal(await toggle.isChecked(),false);
      assert.equal(await toggle.evaluate(e=>e.matches(':focus-visible')),true);
      await page.keyboard.press('Tab');
      assert.equal(await reading.evaluate(e=>e.matches(':focus-visible')),true);
      await page.keyboard.press('Tab');
      assert.equal(await clear.evaluate(e=>e.matches(':focus-visible')),true);
      page.once('dialog',d=>d.dismiss());
      await page.keyboard.press('Enter');
      assert.deepEqual(await page.evaluate(()=>window.calls),['status','retention']);
      page.once('dialog',d=>d.accept());
      await page.keyboard.press('Enter');
      assert.deepEqual(await page.evaluate(()=>window.calls),['status','retention','clear']);
      assert.match(await status.innerText(),/已清除|cleared/);
      await page.evaluate(()=>{window.fail=true});
      await toggle.click();
      assert.match(await status.innerText(),/无法核实|Unable to verify/);
      assert.ok(await toggle.isDisabled()&&await clear.isDisabled());
      assert.equal(await toggle.evaluate(e=>getComputedStyle(e,'::before').visibility),'hidden');
      const retry=page.locator('#retry');
      assert.equal(await layout.inputValue(),'');
      assert.equal(await limit.inputValue(),'');
      assert.ok(await limit.isDisabled()&&await reading.isDisabled());
      assert.ok(await retry.isEnabled()&&await retry.isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.evaluate(()=>{window.fail=false});await retry.click();
      assert.ok(await retry.isHidden()&&await toggle.isEnabled()&&await toggle.isChecked());
      assert.equal(await layout.inputValue(),'split');
      await page.evaluate(()=>{window.fail=true});
      page.once('dialog',d=>d.accept());
      await clear.press('Enter');
      assert.match(await status.innerText(),/无法确认是否已清除|Clear not confirmed/);
      assert.equal(await retry.evaluate(e=>e.matches(':focus-visible')),true);
      await page.evaluate(()=>{window.fail=false});
      await page.keyboard.press('Enter');
      assert.equal(await layout.evaluate(e=>e.matches(':focus-visible')),true);
      assert.ok(await layout.evaluate(e=>{
        const b=e.getBoundingClientRect();
        return b.top>=5&&b.bottom<=innerHeight-5;
      }),'Reconnected control and focus ring must be fully visible');
      assert.equal(await page.locator('#status').textContent(),'');
      assert.deepEqual(await page.evaluate(()=>window.calls.slice(3)),['retention','status','clear','status']);
      await page.goto(page.url()+'?failed');
      await retry.waitFor();assert.equal(await layout.inputValue(),'');
      assert.ok(await toggle.isDisabled()&&await clear.isDisabled());
      await page.evaluate(()=>{window.fail=false});await retry.click();
      assert.ok(await toggle.isEnabled());assert.deepEqual(await page.evaluate(()=>window.calls),['status','status']);
      await page.setViewportSize({width:324,height:420});
      await page.goto(pathToFileURL(path.resolve(__dirname,'../extension/popup.html')).href);
      const next=page.locator('#next');
      const state=value=>page.locator('body[data-state='+value+']').waitFor();
      await state('ready');await next.press('Enter');await state('changed');
      assert.equal(await next.evaluate(e=>e.matches(':focus-visible')),true);
      await page.evaluate(()=>{window.hang=true});await next.click();await state('failure');
      await page.evaluate(()=>{window.hang=false});await next.click();await state('ready');
      await page.evaluate(()=>window.late({state:'split'}));
      assert.equal(await page.locator('body').getAttribute('data-state'),'ready');
      await page.locator('#settings').click();await state('failure');
      await next.click();await state('ready');
      assert.deepEqual(await page.evaluate(()=>window.calls),['inspect','ready','inspect','inspect','inspect']);
      await page.close();
    }
    console.log('PASS · settings, keyboard, reduced motion, cancel, confirm, read-only retry, stale popup and late response');
  }finally{await browser.close()}
}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1});
module.exports=run;
