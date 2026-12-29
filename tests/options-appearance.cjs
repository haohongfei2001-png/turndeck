// Isolated visual and keyboard checks. persistence.cjs covers actual worker and local storage.
const {chromium}=require('playwright');
const path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');

async function run(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const [locale,colorScheme] of [['zh-CN','light'],['en-US','dark']]){
      const page=await browser.newPage({locale,colorScheme});
      await page.addInitScript(()=>{
        if(location.pathname.endsWith('/options.html'))return;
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
      await page.addInitScript(()=>{
        if(!location.pathname.endsWith('/options.html'))return;
        globalThis.chrome??={};
        chrome.runtime={getURL:name=>name};
        window.calls=[];
        window.fail=location.search==='?failed';
        window.saved={draftLimit:3,rememberReading:true,enabled:true,epoch:'test',split:true,
          startMode:'last',mode:'single',width:'standard',position:'last',scale:100,enter:'send',
          autoNotify:false,attention:true,titles:false,pauseUntil:location.search==='?paused'?-1:0};
        window.granted=false;
        window.permissionRequests=0;
        window.notifications=[];
        window.categories=[];
        chrome.runtime.sendMessage=async({op,patch,category,epoch})=>{
          window.calls.push(op);
          if(window.fail||op!=='status'&&epoch!==saved.epoch)return null;
          if(op==='preferences')Object.assign(window.saved,patch);
          if(op==='clear'){
            window.categories.push(category);
            if(!window.stale)window.saved.epoch='cleared-'+window.categories.length;
          }
          return {...window.saved};
        };
        chrome.permissions={contains:async()=>window.granted,request:async()=>{window.permissionRequests++;return window.granted=true}};
        chrome.notifications={getPermissionLevel:async()=>'granted',create:async(id,data)=>window.notifications.push(data)};
      });
      const url=pathToFileURL(path.resolve(__dirname,'../extension/options.html')).href;
      await page.goto(url);
      const layout=page.locator('input[name=startMode][value=last]'),limit=page.locator('input[name=draftLimit][value="3"]'),
        reading=page.locator('#reading'),toggle=page.locator('#save'),clear=page.locator('#clear'),status=page.getByRole('status'),
        confirm=page.locator('#confirm'),retry=page.locator('#retry');
      const focused=el=>el.evaluate(e=>e.matches(':focus-visible'));
      const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
      assert.equal(await toggle.isChecked(),true);
      assert.equal(await page.locator('html').getAttribute('lang'),locale==='zh-CN'?'zh-CN':'en');
      assert.match(await page.locator('#scope').textContent(),/所有账号|all accounts/);
      assert.match(await page.locator('#scope').textContent(),/本机副本可能仍在|may leave local copies/);
      assert.match(await page.locator('#policy').textContent(),/修改旧稿|edited/);
      for(const width of [1280,390,320,240]){
        await page.setViewportSize({width,height:600});
        assert.ok(await fits());
        for(const control of [layout,limit,toggle,reading,clear]){
          const b=await control.boundingBox();
          assert.ok(b&&b.width>=24&&b.height>=24&&b.x>=0&&b.x+b.width<=width);
        }
      }
      await page.emulateMedia({reducedMotion:'reduce',forcedColors:'active'});
      for(const control of [layout,page.locator('input[name=position]:checked'),page.locator('#adjust'),
        page.locator('input[name=enter]:checked'),limit,page.locator('#testAlert'),page.locator('#allow'),
        page.locator('#autoNotify'),page.locator('#attention'),page.locator('#titles'),clear,toggle]){
        await page.keyboard.press('Tab');
        assert.equal(await focused(control),true);
      }
      assert.equal(await toggle.evaluate(e=>getComputedStyle(e,'::before').transitionDuration),'0s');
      await page.keyboard.press('Space');
      assert.equal(await toggle.isChecked(),false);
      assert.equal(await focused(toggle),true);
      await page.keyboard.press('Tab');
      assert.equal(await focused(reading),true);
      await clear.press('Enter');
      assert.ok(await focused(page.locator('#cancel'))&&await confirm.isDisabled()&&await fits());
      await page.check('#eraseDrafts');
      await page.keyboard.press('Escape');
      assert.deepEqual(await page.evaluate(()=>window.calls),['status','preferences']);
      await clear.press('Enter');
      assert.ok(await confirm.isDisabled());
      await page.check('#eraseReading');
      await confirm.press('Enter');
      assert.deepEqual(await page.evaluate(()=>window.calls),['status','preferences','clear']);
      assert.deepEqual(await page.evaluate(()=>window.categories),['reading']);
      assert.match(await status.innerText(),/已清除|cleared/);
      await page.evaluate(()=>{window.fail=true});
      await toggle.click();
      assert.match(await status.innerText(),/无法核实|Unable to verify/);
      assert.ok(await toggle.isDisabled()&&await clear.isDisabled());
      assert.equal(await toggle.evaluate(e=>getComputedStyle(e,'::before').visibility),'hidden');
      assert.equal(await page.locator('main input:checked').count(),0);
      assert.ok(await limit.isDisabled()&&await reading.isDisabled());
      assert.ok(await retry.isEnabled()&&await retry.isVisible()&&await fits());
      await page.evaluate(()=>{window.fail=false});await retry.click();
      assert.ok(await retry.isHidden()&&await toggle.isEnabled()&&!await toggle.isChecked()&&await layout.isChecked());
      await page.evaluate(()=>{window.fail=true});
      await clear.press('Enter');await page.check('#eraseDrafts');await confirm.press('Enter');
      assert.match(await status.innerText(),/无法确认是否已清除|Clear not confirmed/);
      assert.equal(await focused(retry),true);
      await page.evaluate(()=>{window.fail=false});
      await page.keyboard.press('Enter');
      assert.equal(await focused(layout),true);
      assert.ok(await layout.evaluate(e=>{
        const b=e.getBoundingClientRect();
        return b.top>=5&&b.bottom<=innerHeight-5;
      }),'Reconnected control and focus ring must be fully visible');
      assert.equal(await status.textContent(),'');
      assert.deepEqual(await page.evaluate(()=>window.calls.slice(3)),['preferences','status','clear','status']);
      await page.goto(url+'?failed');
      await retry.waitFor();assert.equal(await page.locator('main input:checked').count(),0);
      assert.ok(await toggle.isDisabled()&&await clear.isDisabled());
      await page.evaluate(()=>{window.fail=false});await retry.click();
      assert.ok(await toggle.isEnabled());assert.deepEqual(await page.evaluate(()=>window.calls),['status','status']);
      await page.goto(url+'?paused');
      assert.ok(await page.isDisabled('#testAlert')&&await page.isHidden('#allow'));
      await page.click('#resume');await page.click('#testAlert');
      assert.match(await status.innerText(),/页内提醒测试|In-page alert test/);
      assert.equal(await page.evaluate(()=>window.permissionRequests),0);
      await page.click('#allow');await page.click('#testAlert');
      assert.equal(await page.evaluate(()=>window.permissionRequests),1);
      assert.equal(await page.evaluate(()=>window.notifications.length),1);
      await page.click('#adjust');assert.ok(await fits());
      await layout.press('ArrowRight');assert.equal(await page.evaluate(()=>saved.startMode),'native');
      await page.check('input[name=position][value=latest]');
      await limit.press('ArrowRight');assert.equal(await page.evaluate(()=>saved.draftLimit),4);
      await page.check('input[name=width][value=wide]');
      await page.check('input[name=mode][value=continuous]');
      await page.click('[data-step="10"]');
      assert.match(await page.locator('#digest').textContent(),/110%/);
      await page.click('#percent');assert.match(await page.locator('#digest').textContent(),/100%/);
      await page.check('input[name=enter][value=newline]');
      await page.check('#titles');await toggle.uncheck();await reading.uncheck();
      await page.check('#autoNotify');await page.uncheck('#attention');
      await page.click('#reset');await page.click('#cancel');
      assert.deepEqual(await page.evaluate(()=>[saved.mode,saved.enter]),['continuous','newline']);
      await page.click('#reset');await confirm.click();
      assert.deepEqual(await page.evaluate(()=>[saved.mode,saved.width,saved.enter,saved.startMode,saved.position,saved.draftLimit]),
        ['single','standard','send','last','last',3]);
      assert.deepEqual(await page.evaluate(()=>[saved.autoNotify,saved.attention,saved.titles,saved.enabled,saved.rememberReading]),
        [true,false,true,false,false]);
      await clear.click();await page.check('#eraseDrafts');
      await page.evaluate(()=>{saved.epoch='another-tab';document.dispatchEvent(new Event('visibilitychange'))});
      await confirm.click();await retry.waitFor();
      assert.deepEqual(await page.evaluate(()=>window.categories),[],'Do not clear a newer generation');
      await retry.click();
      await page.evaluate(()=>{window.stale=true});
      await clear.click();await page.check('#eraseDrafts');await confirm.click();
      assert.match(await status.innerText(),/无法确认是否已清除|Clear not confirmed/);
      await retry.click();
      assert.deepEqual(await page.evaluate(()=>window.categories),['drafts'],'Never repeat a clear after an ambiguous reply');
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
