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
        chrome.runtime={sendMessage:async({op,enabled})=>{
          window.calls.push(op);
          if(window.fail)return null;
          return {enabled:op==='status'||enabled,epoch:'test'};
        }};
      });
      await page.goto(pathToFileURL(path.resolve(__dirname,'../extension/options.html')).href);
      const layout=page.getByRole('combobox'),toggle=page.getByRole('switch'),clear=page.getByRole('button'),status=page.getByRole('status');
      assert.equal(await toggle.isChecked(),true);
      assert.equal(await page.locator('html').getAttribute('lang'),locale==='zh-CN'?'zh-CN':'en');
      assert.match(await page.locator('#scope').innerText(),/所有账号|all accounts/);
      assert.match(await page.locator('#scope').innerText(),/本机副本可能仍在|may leave local copies/);
      assert.match(await page.locator('#policy').innerText(),/修改旧稿|edited/);
      for(const width of [1280,390,320,240]){
        await page.setViewportSize({width,height:600});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        for(const control of [layout,toggle,clear]){
          const b=await control.boundingBox();
          assert.ok(b&&b.width>=24&&b.height>=24&&b.x>=0&&b.x+b.width<=width);
        }
      }
      await page.emulateMedia({reducedMotion:'reduce',forcedColors:'active'});
      await page.keyboard.press('Tab');
      assert.equal(await layout.evaluate(e=>e.matches(':focus-visible')),true);
      await page.keyboard.press('Tab');
      assert.equal(await toggle.evaluate(e=>e.matches(':focus-visible')),true);
      assert.equal(await toggle.evaluate(e=>getComputedStyle(e,'::before').transitionDuration),'0s');
      await page.keyboard.press('Space');
      assert.equal(await toggle.isChecked(),false);
      assert.equal(await toggle.evaluate(e=>e.matches(':focus-visible')),true);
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
      await page.close();
    }
    console.log('PASS · local recovery layout, keyboard, reduced motion, cancel, confirm and failed acknowledgement');
  }finally{await browser.close()}
}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1});
module.exports=run;
