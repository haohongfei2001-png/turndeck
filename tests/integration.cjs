// Real installed extension. The account, website, message IDs and all form actions
// are local. No test may forward a request to ChatGPT or a connected application.
'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ext=path.resolve(__dirname,'../extension');
const source=fs.readFileSync(path.join(__dirname,'fixture.html'),'utf8')
  .replace('data-logged-out','').replace('<html lang="zh-CN">','<html lang="zh-CN" data-user-id="td-integration">');
const cases=[];
function check(name,test){cases.push([name,test])}
const site='https://chatgpt.com';
const later=p=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
async function scenario(ctx,name,test){
  const p=await ctx.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(6500);
  const r=p.locator('#turndeck-root'),d=r.locator('textarea'),entry=r.locator('.entry');
  const open=async (url='/c/integration-'+name)=>{
    await p.goto(site+url);await require('./enter.cjs')(entry);await later(p);
  };
  const sent=()=>p.evaluate(()=>fixture.sent), finish=()=>p.evaluate(()=>fixture.finish());
  const wait=fn=>p.waitForFunction(fn);
  try{
    await test({p,r,d,open,sent,finish,entry,wait});
    assert.deepEqual(errors,[]);console.log('PASS · '+name);
  }finally{await p.close()}
}
check('delayed-button',async({p,r,d,open,wait,sent,finish})=>{
  await open();await d.fill('甲');await r.locator('[data-td-add]').click();await d.last().fill('乙');
  await p.evaluate(()=>editor.addEventListener('input',()=>{
    send.disabled=true;setTimeout(()=>send.disabled=false,2100);
  },{once:true}));
  await d.first().press('Enter');await d.last().fill('乙稿');
  await wait(()=>fixture.sent.length===1);await finish();
  await r.locator('textarea').nth(1).waitFor({state:'detached'});assert.equal(await d.inputValue(),'乙稿');
  await d.press('Enter');await wait(()=>fixture.sent.length===2);assert.deepEqual(await sent(),['甲','乙稿']);
});
check('history-and-receipt',async({p,d,open,sent,wait})=>{
  await open();
  await p.evaluate(()=>{
    const f=document.querySelector('form'),normal=f.onsubmit;
    f.onsubmit=event=>{
      normal(event);
      const a=append('user','同文'),b=append('assistant','以前的结果');
      list.prepend(a.closest('section'),b.closest('section'));
      setTimeout(()=>fixture.finish(),100);
    };
  });
  await d.fill('同文');await d.press('Enter');await wait(()=>fixture.sent.length&&!fixture.pending);
  await wait(()=>!document.querySelector('#turndeck-root').shadowRoot.querySelector('textarea').value);
  assert.deepEqual(await sent(),['同文']);
});
check('branch-with-common-prefix',async({p,r,d,open,entry,sent})=>{
  await open();await d.fill('仅旧对话');
  await p.evaluate(()=>{
    history.pushState({},'','/c/integration-fork');
    document.querySelector('form').dataset.conversationId='integration-fork';
  });
  await later(p);assert.equal(await d.isVisible(),false);assert.equal(await entry.isVisible(),false);
  await p.evaluate(()=>{
    list.replaceChildren(...Array.from(list.children,n=>n.cloneNode(true)));
    append('user','分支新问题');append('assistant','分支新回答');
  });
  await require('./enter.cjs')(entry);assert.equal(await r.locator('.turn').last().innerText(),'分支新问题');
  assert.equal(await d.inputValue(),'');assert.deepEqual(await sent(),[]);
});
check('project-scope',async({p,r,d,open,sent})=>{
  await open('/g/g-p-sample/c/integration-project');
  await r.locator('.scope-notice').waitFor();assert.equal(await d.count(),0);
  await p.evaluate(()=>document.querySelector('main').dataset.projectVisibility='private');
  await d.waitFor();await d.fill('仅私人');assert.deepEqual(await sent(),[]);
  await p.evaluate(()=>document.querySelector('main').dataset.projectVisibility='shared');
  await r.locator('.scope-notice').waitFor();assert.equal(await d.count(),0);
  await p.evaluate(()=>document.querySelector('main').removeAttribute('data-project-visibility'));await later(p);
  assert.equal(await d.count(),0);assert.deepEqual(await sent(),[]);
});
check('new-notice',async({p,d,r,open,sent})=>{
  await open();await d.fill('留下');await r.locator('.turn').nth(1).click();
  await p.evaluate(()=>{append('notice','站点提醒')});await later(p);
  assert.ok(await d.isVisible());assert.ok(await p.locator('[data-turn=notice]').isVisible());
  assert.equal(await r.locator('.turn').count(),3);
  await p.evaluate(()=>document.querySelector('[data-turn=notice]').remove());await later(p);
  assert.equal(await d.inputValue(),'留下');assert.deepEqual(await sent(),[]);
  assert.equal(await r.locator('.turn').nth(1).getAttribute('aria-current'),'true');
  await p.evaluate(()=>append('unsupported','未知消息结构'));
  await d.waitFor({state:'hidden'});assert.ok(await p.locator('[data-turn=unsupported]').isVisible());
  await p.evaluate(()=>document.querySelector('[data-turn=unsupported]').remove());
  await d.waitFor();assert.equal(await d.inputValue(),'留下');
});
for(const kind of ['cancel','timeout','offline','same-text-edit']){
  check('blocked-'+kind,async({p,r,d,open,wait,sent})=>{
    p.setDefaultTimeout(10000);
    await open();await d.fill('保留原稿');
    await p.evaluate(()=>editor.addEventListener('input',()=>{send.disabled=true},{once:true}));
    await d.press('Enter');
    const cancel=r.locator('.cancel-upload');await cancel.waitFor();
    if(kind==='same-text-edit')await p.evaluate(()=>{
      editor.innerText='独立修改';editor.dispatchEvent(new InputEvent('input',{bubbles:true}));
      editor.innerText='保留原稿';editor.dispatchEvent(new InputEvent('input',{bubbles:true}));send.disabled=true;
    });
    if(kind==='offline')await p.evaluate(()=>{
      window.dispatchEvent(new Event('offline'));window.dispatchEvent(new Event('online'));send.disabled=false;
    });
    if(kind==='cancel'||kind==='same-text-edit')await cancel.click();
    await cancel.waitFor({state:'hidden'});await later(p);
    assert.equal(await d.inputValue(),'保留原稿');
    assert.equal(await p.evaluate(()=>readText()),kind==='same-text-edit'?'保留原稿':'');
    await p.evaluate(()=>send.disabled=false);await later(p);
    assert.deepEqual(await sent(),[]);
  });
}
check('native-composer',async({p,r,d,open,wait,sent,finish})=>{
  await open();await d.fill('甲私稿');await r.locator('[data-td-add]').click();await d.last().fill('乙私稿');
  await p.evaluate(()=>{
    const b=document.createElement('button');b.type='button';b.dataset.composerNavigationTarget='add-context';b.textContent='+';
    b.onclick=()=>{
      const menu=document.createElement('div');menu.dataset.composerOverlayFloatingUi='';menu.textContent='网页文件';
      menu.onclick=()=>menu.remove();document.body.append(menu);
      menu.style.cssText='position:fixed;bottom:100px;right:160px;background:white;z-index:50';editor.focus();
    };
    editor.before(b);
  });
  const tools=r.locator('.native-tools');await tools.click();await p.locator('[data-td-native]').waitFor();
  assert.equal(await p.evaluate(()=>editor===document.activeElement&&!readText()),true);
  await p.locator('[data-composer-navigation-target]').click();await d.last().press('Enter');
  assert.deepEqual(await sent(),[]);await p.locator('[data-composer-overlay-floating-ui]').click();
  const input=p.locator('#prompt-textarea');await input.fill('原生内容');await tools.click();
  assert.equal(await p.evaluate(()=>readText()),'原生内容');await d.last().press('Enter');assert.deepEqual(await sent(),[]);
  await r.locator('.composer-note').click();await p.locator('[data-td-native]').waitFor();
  await p.locator('form button[type=submit]').click();await finish();
  await r.locator('.turn').nth(3).waitFor();await tools.click();await later(p);
  assert.deepEqual(await sent(),['原生内容']);assert.deepEqual(await d.evaluateAll(es=>es.map(e=>e.value)),['甲私稿','乙私稿']);
  await d.first().press('Enter');await wait(()=>fixture.sent.length===2);assert.deepEqual(await sent(),['原生内容','甲私稿']);
});
check('docked-and-modal',async({p,r,d,open,wait,sent})=>{
  await open();await d.fill('面板开关保留');await d.blur();
  await p.evaluate(()=>{
    const panel=document.createElement('div');panel.dataset.testid='canvas-panel';panel.textContent='编辑画布';
    panel.style.cssText='position:fixed;right:0;top:0;height:100vh;width:308px;background:white;z-index:8';
    panel.onclick=()=>fixture.actions++;document.body.append(panel);
  });
  const box=p.locator('[data-testid=canvas-panel]');
  const fit=async width=>{
    await wait(()=>document.querySelector('[data-td-scroll]')?.getBoundingClientRect().right<=document.querySelector('[data-testid=canvas-panel]').getBoundingClientRect().left+1);
    const area=await r.locator('.utilities').boundingBox();assert.ok(area&&area.x+area.width<=1360-width);
    assert.equal(await d.inputValue(),'面板开关保留');await box.click();
  };
  await fit(308);await box.evaluate(b=>b.style.width='398px');await fit(398);
  assert.equal(await p.evaluate(()=>fixture.actions),2);
  await box.evaluate(b=>b.setAttribute('aria-modal','true'));await d.waitFor({state:'hidden'});
  assert.equal(await p.locator('[data-td-scroll]').count(),0);await box.evaluate(b=>b.remove());
  await d.waitFor();assert.equal(await d.inputValue(),'面板开关保留');
  assert.deepEqual(await sent(),[]);
});
check('shell-footer',async({p,r,d,open,sent,wait})=>{
  await open();await d.fill('独立输入');
  await p.evaluate(()=>{
    const b=document.createElement('button');b.type='button';b.dataset.composerNavigationTarget='add-context';b.textContent='+';
    editor.before(b);
    const s=document.querySelector('#scroll'),parent=document.createElement('div');
    parent.style.cssText='position:relative;min-height:0;flex:1';s.before(parent);parent.append(s);
    s.style.height='100%';s.dataset.mcpAppScrollHost='';s.dataset.appActionTimelineScroll='';
    const footer=document.createElement('div');footer.style.cssText='position:absolute;bottom:0';
    s.append(footer);footer.append(document.querySelector('#thread-bottom-container'));
  });
  await r.locator('.native-tools').click();await p.locator('[data-td-native]').waitFor();
  const reserved=()=>wait(()=>document.querySelector('#scroll').getBoundingClientRect().bottom<=
    document.querySelector('[data-td-native]').getBoundingClientRect().top+1);
  await reserved();
  await p.locator('form').evaluate(n=>n.style.height='210px');await reserved();
  await p.setViewportSize({width:710,height:810});await later(p);await reserved();
  await r.locator('.pencil').click();await d.waitFor();
  assert.equal(await p.locator('[data-td-native]').count(),0);
  assert.equal(await d.inputValue(),'独立输入');assert.deepEqual(await sent(),[]);
});
check('project-identity-conflict',async({p,r,d,open,sent})=>{
  await open('/g/g-p-alpha/c/project-conflict');
  await r.locator('.scope-notice').waitFor();
  await p.evaluate(()=>Object.assign(document.querySelector('main').dataset,{projectId:'g-p-beta',projectVisibility:'private'}));
  await later(p);assert.equal(await d.count(),0);
  await p.evaluate(()=>document.querySelector('main').dataset.projectId='g-p-alpha');
  await later(p);assert.equal(await d.count(),0);assert.deepEqual(await sent(),[]);
});
check('desktop-upload-gap',async({p,r,d,open,sent,wait})=>{
  await open();await d.fill('正文');
  await p.evaluate(()=>{
    const form=editor.closest('form');form.dataset.threadFindComposer='';
    editor.dataset.composerMarkdown='';
    const tray=document.createElement('div');
    tray.dataset.composerAttachments='';tray.dataset.visibleAttachments='';form.append(tray);
    for(const accept of ['image/*','']){
      const picker=document.createElement('input');picker.type='file';picker.accept=accept;form.append(picker);
      picker.onchange=()=>{
        fixture.picked=picker.files[0].name;picker.value='';
        tray.innerHTML='<div><span><button type="button" aria-label="移除 test.txt"></button></span></div>';
        send.disabled=true;
      };
    }
    form.onsubmit=ev=>{ev.preventDefault();fixture.sent.push(readText());send.disabled=true};
  });
  const choice=p.waitForEvent('filechooser');await r.locator('.attach').click();
  await (await choice).setFiles({name:'test.txt',mimeType:'text/plain',buffer:Buffer.from('5')});
  await r.locator('.send').click();await wait(()=>fixture.picked==='test.txt');
  await p.waitForTimeout(4350);assert.deepEqual(await sent(),[]);assert.ok(await r.locator('.cancel-upload').isVisible());
  await p.evaluate(()=>{
    document.querySelector('[data-composer-attachments] > div').innerHTML=
      '<span><button type="button" aria-label="test.txt" aria-keyshortcuts="Alt+Enter"></button><button type="button" aria-label="移除 test.txt"></button></span>';
    send.disabled=false;
  });
  await wait(()=>fixture.sent.length===1);assert.deepEqual(await sent(),['正文']);
});
check('shell-viewer',async({p,r,d,open,wait,sent})=>{
  await open();await d.fill('分屏写稿');await d.blur();
  await p.evaluate(()=>{
    const s=document.querySelector('#scroll'),frame=document.createElement('div');
    frame.dataset.appShellPaneFrame='';frame.style.cssText='width:calc(100% - 320px);flex:1;min-height:0';
    s.before(frame);frame.append(s);s.style.height='100%';
    const second=document.createElement('div');
    second.dataset.appShellPaneFrame='';
    second.style.cssText='width:320px;position:fixed;right:0;top:0;height:100vh';
    second.innerHTML='<div data-app-shell-tab-panel-controller role="tabpanel"><section><header data-testid="viewer-header" data-viewer-placement="overlay">文件</header></section></div>';
    document.querySelector('main').append(second);
  });
  const header=p.locator('[data-testid=viewer-header]');
  await wait(()=>document.documentElement.style.getPropertyValue('--td-right')==='320px');
  const s=await p.locator('#scroll').boundingBox(),a=await r.locator('.utilities').boundingBox();
  assert.ok(Math.abs(s.x+s.width-1040)<=1&&a.x+a.width<=1040);
  await header.evaluate(n=>n.closest('[data-app-shell-pane-frame]').style.width='100%');
  await d.waitFor({state:'hidden'});assert.ok(await header.isVisible());
  await header.evaluate(n=>n.closest('[data-app-shell-pane-frame]').style.width='320px');
  await d.waitFor();assert.equal(await d.inputValue(),'分屏写稿');
  await header.evaluate(n=>{n.closest('[data-app-shell-pane-frame]').remove();document.querySelector('[data-app-shell-pane-frame]').style.width='100%'});
  await wait(()=>document.documentElement.style.getPropertyValue('--td-right')==='0px');
  assert.deepEqual(await sent(),[]);
});
async function run(){
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,executablePath:process.env.CHROMIUM_PATH,
    args:['--disable-extensions-except='+ext,'--load-extension='+ext],locale:'zh-CN',viewport:{width:1360,height:840}});
  try{
    await ctx.route('**/*',r=>r.request().isNavigationRequest()&&r.request().url().startsWith(site+'/')
      ?r.fulfill({contentType:'text/html;charset=utf-8',body:source}):r.abort());
    for(const [name,test] of cases){
      try{await scenario(ctx,name,test)}catch(e){console.error('FAIL · '+name,e.stack);process.exitCode=1}
    }
    assert.ok(ctx.serviceWorkers().some(w=>w.url().endsWith('/session.js')),'Installed extension is required');
  }finally{await ctx.close()}
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
