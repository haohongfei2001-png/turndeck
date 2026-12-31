// Install the delivered bytes, never a developer profile.
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {fixture}=require('./groups.cjs');
async function check(dir){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'td-installed-'));
  const live=path.join(tmp,'install');
  let ctx;
  try{
    if(dir.endsWith('.zip')){
      require('node:child_process').execFileSync('python3',['-c',`
import sys, json, zipfile, pathlib
with zipfile.ZipFile(sys.argv[1]) as z:
    files = json.loads(sys.argv[3])
    if z.namelist() != files or any(z.read(f) != (pathlib.Path(sys.argv[4])/f).read_bytes() for f in files):
        raise ValueError("Installed archive does not match the audited runtime")
    z.extractall(sys.argv[2])
`,dir,live,JSON.stringify(require('../scripts/runtime.json')),path.resolve(__dirname,'../extension')]);
    }else fs.cpSync(dir,live,{recursive:true});
    const manifest=JSON.parse(fs.readFileSync(path.join(live,'manifest.json')));
    assert.equal(manifest.action?.default_popup,'popup.html','A first click must open the product');
    assert.deepEqual(manifest.permissions,['storage']);
    assert.deepEqual(manifest.optional_permissions,['notifications']);
    assert.equal(manifest.host_permissions,undefined);
    assert.deepEqual(manifest.content_scripts.map(c=>c.matches),[['https://chatgpt.com/*']]);
    for(const file of [manifest.action.default_popup,manifest.options_ui.page,...[16,32,48,128].map(n=>manifest.icons[n])])
      assert.ok(fs.statSync(path.join(live,file)).size>0,file);
    ctx=await require('./test-window.cjs').launch(chromium,path.join(tmp,'profile'),{
      channel:'chromium',headless:!process.argv.includes('--visible'),locale:'zh-CN',executablePath:process.env.CHROMIUM_PATH,
      viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],
      args:['--load-extension='+live,'--host-resolver-rules=MAP * ~NOTFOUND']
    });
    ctx.setDefaultTimeout(9000);
    const worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'))||
      await ctx.waitForEvent('serviceworker',{predicate:w=>w.url().endsWith('/session.js')});
    const settings=ctx.pages()[0],url=new URL('options.html',worker.url()).href;
    const id=new URL(url).hostname;
    await settings.goto(url);
    const ready=()=>settings.waitForSelector('[data-ready] #save:enabled');
    const checked=name=>settings.inputValue('input[name='+name+']:checked');
    const pick=async(name,value)=>{await settings.locator('input[name='+name+'][value="'+value+'"]').evaluate(n=>n.labels[0].click());await ready()};
    await ready();
    assert.equal(await checked('startMode'),'last');
    assert.equal(await settings.locator('#save').isChecked(),true);
    assert.equal(await checked('draftLimit'),'3');
    assert.equal(await settings.isChecked('#reading'),true);
    assert.equal(ctx.pages().length,1,'No surprise onboarding tabs');
    const p=await ctx.newPage(),root=p.locator('#turndeck-root'),entry=root.locator('.entry');
    const draft=root.locator('textarea').first(),native=p.locator('#prompt-textarea');
    await ctx.route('https://chatgpt.com/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:fixture}));
    const state=async expected=>{
      await settings.waitForFunction(s=>chrome.extension.getViews({type:'popup'})[0]?.document.body?.dataset.state===s,expected);
      const data=await settings.evaluate(()=>{
        const win=chrome.extension.getViews({type:'popup'})[0];
        return [win.document.documentElement.scrollWidth-win.innerWidth,win.document.body.innerText];
      });
      assert.ok(data[0]<=0,'Popup overflows');
      assert.doesNotMatch(data[1],/正文样本|尚未发送|另存未发内容|复制重要内容|请先回到对话/);
    };
    async function popup(expected){
      if(await p.evaluate(()=>document.hidden))await p.bringToFront();
      await settings.waitForFunction(()=>!chrome.extension.getViews({type:'popup'}).length);
      await settings.evaluate(()=>chrome.action.openPopup());
      await state(expected);
    }
    const click=selector=>settings.evaluate(selector=>{
      const doc=chrome.extension.getViews({type:'popup'})[0].document;
      if(!doc.querySelector(selector)?.offsetHeight)throw Error('Missing '+selector);
      doc.querySelector(selector).click();
    },selector);
    const dismiss=()=>settings.evaluate(()=>chrome.extension.getViews({type:'popup'})[0]?.close());
    const dialogs=[];
    p.on('dialog',async dialog=>{dialogs.push(dialog.type());await dialog.dismiss()});
    await p.goto('about:blank');
    await popup('disconnected');
    await settings.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#controls')?.offsetHeight);
    const opened=ctx.waitForEvent('page');await click('#next');
    const other=await opened;
    await other.waitForURL('https://chatgpt.com/');await other.close();
    await p.goto('https://chatgpt.com/');
    await root.waitFor({state:'attached'});
    await native.fill('首页原生草稿');
    const panel=async percent=>settings.waitForFunction(expected=>{
      const doc=chrome.extension.getViews({type:'popup'})[0]?.document;
      return doc?.querySelector('#controls')?.offsetHeight&&doc.querySelector('#percent').textContent===expected&&
        doc.querySelector('#widthRow').offsetHeight&&
        (doc.body.dataset.state==='start'?doc.querySelector('#screen').offsetHeight&&
          doc.querySelector('#screen h1').textContent==='首问后即可分栏读写':!doc.querySelector('#screen').offsetHeight);
    },percent);
    await popup('start');await panel('100%');
    // Extension pages can inherit a different browser body font than the
    // identical HTML opened as a file. Check the actual toolbar document.
    const metrics=await settings.evaluate(()=>{
      const w=chrome.extension.getViews({type:'popup'})[0],doc=w.document;
      const labels=[...doc.querySelectorAll('#controls .row>span')].map(el=>w.getComputedStyle(el).fontSize);
      const group=doc.querySelector('.segment'),pill=w.getComputedStyle(group,'::before');
      const stepWidths=[...doc.querySelectorAll('.steps button')].map(b=>b.offsetWidth);
      return [w.innerWidth,labels,group.offsetWidth,group.offsetHeight,pill.width,pill.height,stepWidths];
    });
    assert.deepEqual(metrics,[368,['14px','14px','14px'],188,34,'91px','28px',[52,84,52]]);
    console.log('PASS · installed popup typography, selector size and selection indicator');
    await click('#larger');await panel('110%');await dismiss();
    assert.equal(await native.innerText(),'首页原生草稿');
    assert.equal(await p.locator('html[data-td-active]').count(),0);
    await native.press('End');await native.press('a');
    assert.equal(await native.innerText(),'首页原生草稿a');
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS · toolbar layout before the first question, native input remains editable');
    await p.goto('https://chatgpt.com/c/td-installed-one');
    await entry.waitFor();
    await p.evaluate(()=>{
      const old=document.createElement('div');old.ariaModal='true';old.hidden=true;document.body.append(old);
    });
    await popup('ready');await panel('110%');
    await click('#restore');await panel('100%');
    await p.evaluate(()=>{history.pushState(null,'','/c/td-installed-two');fixture.loadThread()});
    await click('#next');await state('changed');
    await entry.waitFor();
    await click('#next');await state('ready');await dismiss();
    assert.equal(await draft.isVisible(),false);
    console.log('PASS · toolbar on other sites, first question, stale popup after navigation');
    await p.reload();await entry.waitFor();
    await p.evaluate(()=>document.body.appendChild(document.createElement('dialog')).showModal());
    await popup('blocked');await panel('100%');await dismiss();
    assert.equal(await p.locator('dialog:modal').count(),1);
    await p.evaluate(()=>document.querySelector('dialog').remove());
    await native.fill('正文样本');
    await popup('ready');await click('#next');
    await draft.waitFor();
    // Reject the storage call entirely, independently of a per-row quota miss.
    await worker.evaluate(()=>{
      const area=chrome.storage.session,read=area.get.bind(area);
      globalThis.restoreRead=()=>{area.get=read;delete globalThis.restoreRead};
      area.get=async()=>{throw Error('unavailable test storage')};
    });
    try{
      await draft.fill('写入失败时仍能退出');
      await root.locator('.draft-state.failed').waitFor();
      assert.doesNotMatch(await root.locator('.status').innerText(),/复制|Copy/i);
      await popup('split');await click('#next');await entry.waitFor();
      assert.equal(await native.innerText(),'正文样本');
      assert.ok(await native.isEditable());
      assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    }finally{await worker.evaluate(()=>globalThis.restoreRead())}
    await popup('ready');await click('#next');await draft.waitFor();
    assert.equal(await draft.inputValue(),'写入失败时仍能退出');
    await draft.fill('尚未发送');
    await root.locator('.draft-state.failed').waitFor({state:'detached'});
    console.log('PASS · storage failure stays with the draft, native access and re-entry remain available');
    await root.locator('[data-td-add]').click();
    await root.locator('textarea').last().fill('第二稿');
    await root.locator('.turn').first().click();
    await p.locator('#scroll').evaluate(el=>el.scrollTop=300);
    // Options can stay open behind a chat for hours. Check refresh on return,
    // without subscribing a hidden settings page to every draft body.
    await settings.bringToFront();
    await settings.waitForFunction(async()=>!!(await chrome.runtime.sendMessage({op:'status'}))?.split);
    await p.bringToFront();
    await p.evaluate(()=>document.body.appendChild(document.createElement('dialog')).showModal());
    await popup('leave');await click('#next');await entry.waitFor();
    assert.equal(await p.locator('dialog:modal').count(),1);
    assert.equal(await p.locator('html[data-td-active]').count(),0);
    await p.evaluate(()=>document.querySelector('dialog').remove());
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS · return to native under a dialog without closing it or sending');
    assert.equal(await native.innerText(),'正文样本');
    await popup('ready');await click('#next');await draft.waitFor();
    assert.deepEqual(await root.locator('textarea').evaluateAll(ns=>ns.map(n=>n.value)),['尚未发送','第二稿']);
    // A site overlay may appear or close after the toolbar was opened.
    // The same page and same Return action remain valid in both directions.
    for(const opening of [true,false]){
      const modal=()=>p.evaluate(()=>{document.body.appendChild(document.createElement('dialog')).showModal()});
      if(!opening)await modal();
      await popup(opening?'split':'leave');
      if(opening)await modal();else await p.locator('dialog').evaluate(el=>el.remove());
      await click('#next');await entry.waitFor();
      assert.equal(await p.locator('dialog:modal').count(),Number(opening));
      if(opening)await p.locator('dialog').evaluate(el=>el.remove());
      assert.equal(await native.innerText(),'正文样本');
      assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
      await popup('ready');await click('#next');await draft.waitFor();
      assert.deepEqual(await root.locator('textarea').evaluateAll(ns=>ns.map(n=>n.value)),['尚未发送','第二稿']);
    }
    console.log('PASS · return across opening and closing site dialogs without extra clicks');
    await popup('split');await click('#settings');
    await settings.waitForFunction(()=>!document.hidden);
    assert.equal(ctx.pages().filter(p=>p.url()===url).length,1);
    const limit=async n=>{await pick('draftLimit',String(n))};
    const add=root.locator('[data-td-add]');
    await limit(2);await add.waitFor({state:'hidden'});
    await limit(4);await add.waitFor();
    assert.equal(await root.locator('.draft').count(),2);
    await settings.uncheck('#reading');await ready();
    await pick('startMode','native');
    assert.equal(await draft.inputValue(),'尚未发送');
    await settings.reload();await ready();assert.equal(await checked('startMode'),'native');
    assert.equal(await checked('draftLimit'),'4');
    assert.equal(await settings.isChecked('#reading'),false);
    assert.equal(await settings.isChecked('#save'),true);
    await limit(1);await add.waitFor({state:'hidden'});
    await p.bringToFront();await p.reload();await entry.waitFor();
    assert.equal(await draft.isVisible(),false);
    await settings.bringToFront();await ready();
    await pick('startMode','split');
    await p.bringToFront();await p.reload();await draft.waitFor();
    await add.waitFor({state:'hidden'});
    assert.deepEqual(await root.locator('textarea').evaluateAll(ns=>ns.map(n=>n.value)),['尚未发送','第二稿']);
    await settings.bringToFront();await limit(3);await settings.check('#reading');await ready();
    await p.bringToFront();await add.waitFor();
    console.log('PASS · installed settings, live limits, independent reading and over-limit recovery');
    assert.equal(await draft.inputValue(),'尚未发送');
    assert.equal(await p.evaluate(()=>fixture.sent.length),0);
    console.log('PASS · native dialog, toolbar round trip, intact composer and two drafts, settings, next conversation');
    // Only the exact unpacked extension in this disposable profile.
    const manager=await ctx.newPage();
    await manager.goto('chrome://extensions/');
    const mode=manager.locator('extensions-toolbar #devMode,developer-mode-switch #dev-switch:visible');
    if(!await mode.evaluate(el=>el.checked))await mode.click();
    const edge=manager.url().startsWith('edge:');
    // The disposable profile contains just the one unpacked test extension.
    const item=edge?manager.locator('extension-card:has(.toggle-switch[aria-label*="Turndeck"])'):
      manager.locator('extensions-item[id="'+id+'"]');
    const control=item.locator('#enableToggle,.toggle-switch');
    const nativeRestored=async label=>{
      // No clicks, tab activation or reload may be needed to disarm an old page.
      await root.waitFor({state:'detached',timeout:3200}).catch(()=>assert.fail(label+' left the reader mounted on an idle document'));
      assert.equal(await p.locator('[data-td-active],[data-td-hidden],[data-td-form],[data-td-answer],[data-td-scroll]').count(),0,label);
      assert.ok(await native.isVisible(),label);
      assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    };
    await control.click();
    await nativeRestored('disable');
    await p.bringToFront();
    assert.equal(await p.locator('[data-td-active],[data-td-hidden]').count(),0);
    await native.fill('原对话可用');
    await manager.bringToFront();await control.click();
    await p.bringToFront();await p.reload();await draft.waitFor();
    assert.deepEqual(await root.locator('textarea').evaluateAll(ns=>ns.map(n=>n.value)),['尚未发送','第二稿']);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    console.log('PASS · disable returns the native page, re-enable and reload recover both drafts');
    const test=await ctx.newPage();await test.goto(url);
    const closed=test.waitForEvent('close',{timeout:3000}).catch(()=>{});
    await test.evaluate(()=>{setTimeout(()=>chrome.management.uninstallSelf({showConfirmDialog:false}),50)});
    if(edge){
      // Edge can keep a stale card in the background management tab.
      await manager.bringToFront();
      await closed;
      await manager.reload();
      await manager.getByRole('banner').filter({hasText:/未安装扩展|No extensions installed/i}).waitFor();
    }
    await item.waitFor({state:'detached'});
    await nativeRestored('uninstall');
    await p.bringToFront();
    await native.fill('刷新前即可编辑');
    assert.equal(await native.innerText(),'刷新前即可编辑');
    await p.reload();
    await native.fill('移除后原生可写');
    assert.equal(await root.count(),0);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    assert.deepEqual(dialogs,[],'No browser prompt on access, editing or exit');
    console.log('PASS · uninstall only the temporary extension and verify native editing');
  }finally{
    if(ctx)await ctx.close();
    fs.rmSync(tmp,{recursive:true,force:true});
  }
}
check(path.resolve(process.argv.slice(2).find(arg=>arg!=='--visible')||'extension')).catch(err=>{console.error(err);process.exitCode=1});
