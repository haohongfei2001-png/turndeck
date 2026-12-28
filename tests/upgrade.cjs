// CHROMIUM_PATH=/path/to/chrome node tests/upgrade.cjs /absolute/path/to/old/extension
// Unpacked upgrade only. Both source directories are read-only inputs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const previous = process.argv[2], current = path.resolve(__dirname, '../extension');
const url = 'https://chatgpt.com/c/9308a578-d2e7-477e-a2ea-685a1d094a77';
const html = fs.readFileSync(path.join(__dirname, 'fixture.html'), 'utf8')
  .replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="upgrade-fixture">')
  .replace('data-logged-out','');
function manifest(dir) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  assert.equal(data.name, 'Turndeck');
  for (const name of ['content.js','page.css','session.js'])
    assert.ok(fs.statSync(path.join(dir, name)).isFile(), 'Build both extensions before testing');
  return data;
}
function versionNumber(version) {
  const parts = version.split('.').map(Number);
  // Chrome compares one to four numeric components, padding omitted parts with zeros.
  return [0,1,2,3].reduce((value,i) => value * 65536n + BigInt(parts[i] ?? 0), 0n);
}
async function installed(context) {
  const matches = w => w.url().startsWith('chrome-extension://') && w.url().endsWith('/session.js');
  return context.serviceWorkers().find(matches) ||
    context.waitForEvent('serviceworker', { predicate:matches, timeout:15000 });
}
const identity = worker => worker.evaluate(() => {
  const { version, version_name } = chrome.runtime.getManifest();
  return { id:chrome.runtime.id, version, version_name };
});

async function check(context, live, staged) {
  let loads = 0;
  await context.route('**/*', route => {
    const request = route.request();
    if (request.url() !== url || request.method() !== 'GET' || !request.isNavigationRequest())
      return route.abort();
    loads++;
    return route.fulfill({ contentType:'text/html; charset=utf-8', body:html });
  });
  const page = context.pages()[0] || await context.newPage();
  page.setDefaultTimeout(15000);
  const root = page.locator('#turndeck-root'), panel = root.locator('aside');
  const native = page.locator('#prompt-textarea'), draft = panel.locator('textarea').first();
  const geometry = () => page.evaluate(() => ['#scroll','form'].map(selector => {
    const el = document.querySelector(selector), rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return [rect.x,rect.width,style.position,style.opacity,style.pointerEvents];
  }));
  const restored = async baseline => {
    assert.equal(await page.locator('[data-td-active],[data-td-hidden],[data-td-answer],[data-td-classic],'+
      '[data-td-scroll],[data-td-form],[data-td-insert],[data-td-edge],[data-td-document]').count(),0);
    assert.equal(await page.locator('section:visible').count(),6);
    assert.deepEqual(await geometry(),baseline);
    assert.deepEqual(await page.evaluate(() => window.fixture.sent),[]);
  };

  await page.goto(url);
  await root.locator('.entry').waitFor();
  // A command-line extension can initially run with Developer mode off,
  // then become disabled when Chrome reloads it as a local unpacked install.
  // Match the normal unpacked-install flow in this throwaway profile only.
  const manager=await context.newPage();
  await manager.goto('chrome://extensions/');
  const mode=manager.locator('extensions-toolbar #devMode,developer-mode-switch #dev-switch:visible');
  await mode.waitFor();
  if(!(await mode.evaluate(el=>el.checked)))await mode.click();
  assert.equal(await mode.evaluate(el=>el.checked),true);
  await manager.close();
  await page.bringToFront();
  const initial = await geometry();
  await native.fill('原生输入保留');
  await root.locator('.entry').click();
  await draft.waitFor();
  await panel.locator('.turn').first().click();
  assert.equal(await page.locator('section:visible').count(),1);
  const worker = await installed(context);
  const old = await identity(worker);
  assert.equal(old.version,manifest(previous).version);
  const scroll=page.locator('#scroll');
  await scroll.evaluate(n=>n.scrollTop=315);
  await page.waitForFunction(()=>document.querySelector('#scroll').scrollTop===315);
  // Test the actual predecessor, including a same-number unpacked rebuild.
  await draft.fill('升级前写的第一份');
  await root.locator('[data-td-add]').click();
  await panel.locator('textarea').last().fill('另一份未发稿');
  const picker=page.waitForEvent('filechooser');
  await root.locator('.attach').last().click();
  await (await picker).setFiles({name:'fixture-private.txt',mimeType:'text/plain',buffer:Buffer.from('test file')});
  await root.locator('.draft-file').waitFor();
  const saved=()=>worker.evaluate(async()=>Object.entries(await chrome.storage.local.get(null))
    .some(([key,v])=>key.startsWith('draft.')&&v.items?.[1]==='另一份未发稿'&&v.files?.includes(1)&&
       !JSON.stringify(v).includes('fixture-private.txt')));
  for(let i=0;i<80&&!await saved();i++)await page.waitForTimeout(40);
  assert.ok(await saved(),'The old build must persist both drafts before upgrade');
  await page.waitForFunction(()=>document.querySelector('#scroll').scrollTop===315);
  await page.waitForTimeout(300);
  console.log('Loaded previous reader',old.version);

  // A stable unpacked path keeps the extension identity. Replace only our temporary copy.
  fs.renameSync(live,live+'-retired');
  fs.renameSync(staged,live);
  const closed = new Promise(resolve => worker.once('close',resolve));
  const nextWorker=context.waitForEvent('serviceworker',{
    predicate:w=>w!==worker&&w.url()===worker.url(),timeout:45000
  });
  nextWorker.catch(()=>{}); // Cleanup may close the context if an earlier assertion fails.
  await worker.evaluate(() => { setTimeout(() => chrome.runtime.reload(),50); });
  let timeout;
  try {
    await Promise.race([closed,new Promise((_,reject) => {
      timeout = setTimeout(() => reject(new Error('Old extension worker did not stop')),15000);
    })]);
  } finally { clearTimeout(timeout); }
  await page.locator('header').click();
  await root.waitFor({state:'detached'});
  assert.equal(loads,1,'Old-page recovery must not depend on reloading the page');
  assert.equal(await native.innerText(),'原生输入保留');
  await restored(initial);
  await native.fill('原生输入仍可用');
  assert.equal(await native.innerText(),'原生输入仍可用');
  console.log('PASS · upgrade restores the existing page, native geometry and input before refresh');

  // A closed old worker only confirms unload. Refreshing during the gap
  // navigates an unprotected tab before Chrome has registered the new script.
  const ready=await identity(await nextWorker);
  assert.equal(ready.version,manifest(current).version);
  console.log('Replacement worker ready',ready.version_name,ready.version);
  await page.reload();
  assert.equal(loads,2);
  await panel.waitFor();
  await panel.locator('textarea').nth(1).waitFor();
  assert.deepEqual(await panel.locator('textarea').evaluateAll(ns=>ns.map(n=>n.value)),
    ['升级前写的第一份','另一份未发稿']);
  await root.locator('.draft').last().locator('.draft-file.missing').waitFor();
  assert.ok(await root.locator('.send').last().isDisabled());
  assert.equal(await panel.locator('.turn').first().getAttribute('aria-current'),'true');
  await page.waitForFunction(()=>Math.abs(document.querySelector('#scroll').scrollTop-315)<4);
  console.log('PASS · selected answer, original reading position and attachment ownership survive upgrade');
  console.log('PASS · split preference and both unsent drafts restored from',old.version_name);
  await draft.fill('升级后继续编辑');
  const next = await identity(await installed(context));
  assert.equal(next.id,old.id);
  assert.equal(next.version,manifest(current).version);
  assert.equal(next.version_name,manifest(current).version_name);
  assert.equal(next.version_name,next.version.split('.')[0]);
  if(next.version===old.version){
    const different=require('../scripts/runtime.json').find(name=>
      !fs.existsSync(path.join(previous,name))||!fs.readFileSync(path.join(previous,name)).equals(fs.readFileSync(path.join(current,name))));
    assert.ok(different,'Use a distinct earlier build, not the same code twice');
    const matches=await (await installed(context)).evaluate(async ([name,expected])=>{
      const res=await fetch(chrome.runtime.getURL(name),{cache:'no-store'});
      const hash=await crypto.subtle.digest('SHA-256',await res.arrayBuffer());
      return res.ok&&Array.from(new Uint8Array(hash)).join()===expected;
    },[different,Array.from(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(current,different))).digest()).join()]);
    assert.ok(matches,'The reloaded extension must serve the replacement build');
  }else assert.ok(versionNumber(next.version)>versionNumber(old.version),'Do not downgrade Chrome versions');
  await panel.locator('.turn').nth(1).click();
  assert.equal(await draft.inputValue(),'升级后继续编辑');
  await root.locator('.more').click();
  await root.locator('.return-action').click();
  await panel.waitFor({state:'hidden'});
  await restored(initial);
  await native.fill('返回原生页面');
  assert.equal(await native.innerText(),'返回原生页面');
  console.log('PASS · same extension ID, edit and return after refresh, display name',next.version_name);
}

(async()=>{
  assert.ok(previous && path.isAbsolute(previous),'Pass the absolute previous extension directory');
  manifest(previous);manifest(current);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(),'turndeck-upgrade-'));
  const live = path.join(scratch,'extension'), staged = path.join(scratch,'next');
  try {
    // Copy the real directory so Chrome will reload the staged path even when the source is a link.
    fs.cpSync(fs.realpathSync(previous),live,{recursive:true});
    fs.cpSync(current,staged,{recursive:true});
    const context = await chromium.launchPersistentContext(path.join(scratch,'profile'), {
      channel:'chromium', executablePath:process.env.CHROMIUM_PATH, ignoreDefaultArgs:['--disable-extensions'], headless:true, locale:'zh-CN',
      viewport:{width:1440,height:900},args:[
        '--load-extension='+live,'--host-resolver-rules=MAP * ~NOTFOUND'
      ]
    });
    try { await check(context,live,staged); }
    finally { await context.close(); }
  } finally { fs.rmSync(scratch,{recursive:true,force:true,maxRetries:3}); }
})().catch(error => {console.error(error);process.exitCode=1});
