// Real installed extension. The account, website, message IDs and all form actions
// are local. No test may forward a request to ChatGPT or a connected application.
'use strict';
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
  const r=p.locator('#turndeck-root'),d=r.locator('.draft textarea'),entry=r.locator('.entry');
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
check('finish-key',async({p,r,d,open,wait,sent})=>{
  await open();await d.fill('第一问');await r.locator('[data-td-add]').click();await d.last().fill('下一问');
  await d.first().press('Enter');
  await wait(()=>fixture.pending);
  await d.nth(1).waitFor({state:'detached'});await d.focus();await later(p);
  await p.keyboard.press('Enter');await later(p);
  assert.deepEqual(await sent(),['第一问']);assert.ok(await p.evaluate(()=>fixture.pending));
  // After native completion the very next event can precede the next frame.
  const ready=await r.evaluate(async root=>{
    fixture.finish();await Promise.resolve();
    return !root.shadowRoot.querySelector('.send').disabled;
  });
  assert.equal(ready,true);assert.deepEqual(await sent(),['第一问']);
  await p.keyboard.press('Enter');await wait(()=>fixture.sent.length===2);
  await later(p);assert.deepEqual(await sent(),['第一问','下一问']);
});
check('sync-enable-revoked',async({p,d,open,sent,wait})=>{
  await open();await d.fill('只交给原来的对话');
  await p.evaluate(()=>editor.addEventListener('input',()=>{
    if(send.disabled)throw Error('Fixture must first enable its send button');
    queueMicrotask(()=>{
      send.disabled=true;
      [...document.querySelectorAll('section [data-message-id]')].at(-1).dataset.messageId='changed-tail';
      fixture.revoked=true;
    });
  },{once:true}));
  await d.press('Enter');await wait(()=>fixture.revoked);await later(p);
  assert.deepEqual(await sent(),[]);
  assert.equal(await d.evaluate(n=>n.value),'只交给原来的对话');
});
check('delayed-button',async({p,r,d,open,wait,sent,finish})=>{
  await open();await d.fill('甲');await r.locator('[data-td-add]').click();await d.last().fill('乙');
  await p.evaluate(()=>editor.addEventListener('input',()=>{
    send.disabled=true;setTimeout(()=>send.disabled=false,2100);
  },{once:true}));
  await d.first().press('Enter');await d.last().fill('乙稿');
  await wait(()=>fixture.sent.length===1);
  // Removing the accepted question can precede the end of its answer.
  // A key during generation must never be queued, even for the other draft.
  await r.locator('textarea').nth(1).waitFor({state:'detached'});assert.equal(await d.inputValue(),'乙稿');
  assert.ok(await r.locator('.send').isDisabled());
  await d.press('Enter');assert.deepEqual(await sent(),['甲']);
  assert.ok(await p.evaluate(()=>fixture.pending));
  await finish();
  await r.locator('.send:enabled').waitFor({timeout:1500});
  assert.deepEqual(await sent(),['甲']);assert.equal(await d.inputValue(),'乙稿');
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
  await p.evaluate(()=>document.querySelector('main').dataset.projectVisibility='private');await later(p);
  assert.equal(await d.count(),0);assert.deepEqual(await sent(),[]);
});
check('project-visibility-remount',async({p,r,d,open,sent,wait})=>{
  await open('/g/g-p-sample/c/integration-project-remount');
  await r.locator('.scope-notice').waitFor();
  await p.evaluate(()=>document.querySelector('main').dataset.projectVisibility='private');
  await d.waitFor();await d.fill('ALPHA');
  await r.locator('[data-td-add]').click();await d.last().fill('BETA');
  await d.first().focus();await d.first().evaluate(n=>n.setSelectionRange(1,3,'backward'));
  await p.evaluate(()=>document.querySelector('main').removeAttribute('data-project-visibility'));
  await r.locator('.scope-notice').waitFor();assert.equal(await d.count(),0);
  assert.deepEqual(await sent(),[]);
  // Positive, same-project private evidence returns, not merely the
  // disappearance of an explicit sharing or audience-change marker.
  await p.evaluate(()=>document.querySelector('main').dataset.projectVisibility='private');
  await d.first().waitFor();assert.equal(await d.count(),2);
  assert.deepEqual(await d.evaluateAll(ns=>ns.map(n=>n.value)),['ALPHA','BETA']);
  assert.deepEqual(await d.first().evaluate(n=>[n.selectionStart,n.selectionEnd,n.selectionDirection]),[1,3,'backward']);
  assert.deepEqual(await sent(),[]);
  await r.locator('.send').first().click();await wait(()=>fixture.sent.length===1);
  assert.deepEqual(await sent(),['ALPHA']);
  assert.ok(await d.evaluateAll(ns=>ns.some(n=>n.value==='BETA')));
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
check('native-typing-idle',async({p,r,open,entry,sent})=>{
  await open();await r.locator('.more').click();await r.locator('.return-action').click();
  await entry.waitFor();
  const field=p.locator('#prompt-textarea');
  await field.click();await p.keyboard.type('a');
  await later(p);
  await entry.evaluate(el=>{
    window.entryChanges=0;
    window.entryObserver=new MutationObserver(records=>{window.entryChanges+=records.length});
    window.entryObserver.observe(el,{attributes:true,attributeFilter:['hidden']});
  });
  await p.keyboard.type('bcdefghijklmnopqrstuvwxyz',{delay:24});
  await later(p);
  assert.equal(await p.evaluate(()=>{window.entryObserver.disconnect();return window.entryChanges}),0,
    'Typing ordinary text on the original page must not repaint the entry');
  assert.deepEqual(await field.evaluate(n=>[n===document.activeElement,n.textContent]),[true,'abcdefghijklmnopqrstuvwxyz']);
  assert.deepEqual(await sent(),[]);
  // Text edits must not mask an unrelated structural change in the same batch.
  await p.evaluate(()=>{
    document.querySelector('#prompt-textarea p').firstChild.appendData('X');
    window.extra=append('event','unknown').closest('section');
  });
  await entry.waitFor({state:'hidden'});
  await p.evaluate(()=>window.extra.remove());await entry.waitFor();
  assert.equal(await field.textContent(),'abcdefghijklmnopqrstuvwxyzX');
  assert.deepEqual(await sent(),[]);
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
  assert.deepEqual(await p.evaluate(()=>Array.from(document.documentElement.style).filter(k=>k.startsWith('--td-')&&k!=='--td-zoom')),[]);
  await wait(()=>document.querySelector('#turndeck-root').style.getPropertyValue('--td-right')==='320px');
  const s=await p.locator('#scroll').boundingBox(),a=await r.locator('.utilities').boundingBox();
  assert.ok(Math.abs(s.x+s.width-1040)<=1&&a.x+a.width<=1040);
  await header.evaluate(n=>n.closest('[data-app-shell-pane-frame]').style.width='100%');
  await d.waitFor({state:'hidden'});assert.ok(await header.isVisible());
  await header.evaluate(n=>n.closest('[data-app-shell-pane-frame]').style.width='320px');
  await d.waitFor();assert.equal(await d.inputValue(),'分屏写稿');
  await header.evaluate(n=>{n.closest('[data-app-shell-pane-frame]').remove();document.querySelector('[data-app-shell-pane-frame]').style.width='100%'});
  await wait(()=>document.querySelector('#turndeck-root').style.getPropertyValue('--td-right')==='0px');
  assert.deepEqual(await sent(),[]);
});
// These cases use a real extension in an isolated browser profile. No account
// data or network access is required, including for the long transcript.
for(const kind of ['repurposed','two-targets','shadow-target','detached-form']){
  check('native-action-'+kind,async({p,d,r,open,sent})=>{
    await open();await d.fill('只有这份可以提交');
    await p.evaluate(kind=>{
      const trap=send.cloneNode(true);trap.disabled=false;
      const unexpected=event=>{event.preventDefault();fixture.actions++};
      if(kind==='repurposed'){
        send.ariaLabel='确认授权';send.textContent='确认授权';send.onclick=unexpected;
      }else if(kind==='detached-form'){
        const other=document.createElement('form');other.id='export';document.body.append(other);
        send.setAttribute('form',other.id);send.onclick=unexpected;
      }else{
        trap.onclick=unexpected;send.before(trap);
        if(kind==='shadow-target')trap.style.visibility='hidden';
      }
    },kind);
    await d.press('Enter');await p.waitForTimeout(470);
    assert.equal(await p.evaluate(()=>fixture.actions),0,'Never click a stale or ambiguous action');
    if(kind==='shadow-target'){
      await p.waitForFunction(()=>fixture.sent.length===1);
    }else{
      assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'只有这份可以提交');
    }
  });
}
for(const kind of ['model','workspace','shared','scope-id','switchback','last-question','last-answer','modal']){
  check('transient-'+kind,async({p,d,r,open,wait,sent})=>{
    await open();await d.fill('不要越过授权变化');
    await p.evaluate(()=>{
      const config=document.createElement('button');config.type='button';config.dataset.modelSelector='A';
      config.textContent='A';config.id='config';editor.closest('form').append(config);
      editor.addEventListener('input',()=>send.disabled=true,{once:true});
    });
    await r.locator('.configuration button').waitFor();await d.press('Enter');
    await r.locator('.cancel-upload').waitFor();
    await p.evaluate(kind=>{
      const main=document.querySelector('main'),root=document.documentElement;
      if(kind==='model'){
        const c=document.getElementById('config');c.dataset.modelSelector='B';c.dataset.modelSelector='A';
      }else if(kind==='workspace'){
        root.dataset.themeAccountId='different';delete root.dataset.themeAccountId;
      }else if(kind==='switchback'){
        editor.closest('form').dataset.conversationId='elsewhere';
        delete editor.closest('form').dataset.conversationId;
      }else if(kind==='last-question'||kind==='last-answer'){
        const msg=Array.from(main.querySelectorAll('[data-message-id]')).at(kind==='last-question'?-2:-1);
        const old=msg.dataset.messageId;msg.dataset.messageId='different';msg.dataset.messageId=old;
      }else if(kind==='modal'){
        main.inert=true;main.inert=false;
      }else if(kind==='scope-id'){
        main.dataset.projectId='g-p-different';delete main.dataset.projectId;
      }else{
        main.dataset.conversationVisibility='shared';delete main.dataset.conversationVisibility;
      }
      send.disabled=false;
    },kind);
    await p.waitForTimeout(440);assert.deepEqual(await sent(),[]);
    if(kind==='shared'||kind==='scope-id'){
      await r.locator('.scope-notice').waitFor();assert.equal(await d.count(),0);
    }else{
      assert.equal(await d.inputValue(),'不要越过授权变化');
      assert.equal(await d.evaluate(n=>n.readOnly),false);
    }
  });
}
check('unbound-project',async({p,d,r,open,sent})=>{
  await open();await d.fill('只留在本地');
  await p.evaluate(()=>{
    const m=document.querySelector('main');
    history.replaceState({},'','/g/g-p-other'+location.pathname);
    m.dataset.projectVisibility='private';
  });
  await r.locator('.scope-notice').waitFor();assert.equal(await d.count(),0);assert.deepEqual(await sent(),[]);
});
check('site-navigation',async({p,r,d,open,sent,wait})=>{
  await open();await d.fill('下一问');await d.evaluate(n=>n.setSelectionRange(1,2));
  await p.evaluate(()=>{
    const nav=document.getElementById('ds-sidebar');nav.role='dialog';nav.ariaModal='true';
    nav.style.cssText='position:fixed;z-index:10;inset:0;width:100vw;height:100vh';
    const m=document.querySelector('main');m.inert=true;
    const b=document.createElement('button');b.id='keep-native';b.textContent='返回';
    b.onclick=()=>{m.inert=false;nav.removeAttribute('role');nav.removeAttribute('aria-modal');nav.removeAttribute('style');b.remove()};
    nav.append(b);b.focus();
  });
  await later(p);assert.ok(!await d.isVisible(),'Native modal retains control');
  assert.equal(await p.evaluate(()=>document.activeElement.id),'keep-native');
  assert.equal(await p.locator('html[data-td-active],[data-td-hidden],[data-td-form]').count(),0,
    'Hiding the extension must also release all native content');
  await p.locator('#keep-native').click();await d.waitFor();
  assert.equal(await d.inputValue(),'下一问');assert.deepEqual(await sent(),[]);
  assert.deepEqual(await d.evaluate(n=>[n.selectionStart,n.selectionEnd]),[1,2]);
});
check('multi-file-cancel-after-upload',async({p,r,d,open,wait,sent})=>{
  await open();await d.fill('附上甲乙');
  await p.evaluate(()=>{
    const form=editor.closest('form'),picker=document.createElement('input'),normal=form.onsubmit;
    picker.type='file';picker.multiple=true;form.append(picker);
    fixture.picks=0;fixture.ready=false;picker.onchange=()=>{
      fixture.picks++;
      for(const file of picker.files){
        const chip=document.createElement('span');
        Object.assign(chip.dataset,{composerAttachment:'',fileName:file.name,uploadId:'upload-'+file.name,status:'ready'});
        chip.textContent=file.name;form.append(chip);
      }
    };
    editor.addEventListener('input',()=>send.disabled=!fixture.ready);
    form.onsubmit=ev=>{
      normal(ev);const user=list.querySelector('[data-turn=user]:nth-last-child(2)');
      form.querySelectorAll('[data-composer-attachment]').forEach(node=>user.append(node));picker.value='';
    };
  });
  const pick=p.waitForEvent('filechooser');await r.locator('.attach').click();
  await (await pick).setFiles(['a.txt','b.txt'].map(name=>({name,mimeType:'text/plain',buffer:Buffer.from(name)})));
  await d.press('Enter');await wait(()=>readText()==='附上甲乙');
  const abort=r.locator('.cancel-upload');await abort.waitFor({timeout:2300});await abort.click();
  await wait(()=>!readText());assert.equal(await d.inputValue(),'附上甲乙');
  await r.locator('[data-td-add]').click();await d.last().fill('不要夹带');await d.last().press('Enter');
  await later(p);assert.deepEqual(await sent(),[]);
  await p.evaluate(()=>{fixture.ready=true;send.disabled=false});await d.first().press('Enter');
  await wait(()=>fixture.sent.length===1);await p.evaluate(()=>fixture.finish());
  await d.nth(1).waitFor({state:'detached'});
  assert.deepEqual(await sent(),['附上甲乙']);assert.equal(await p.evaluate(()=>fixture.picks),1);
  assert.equal(await d.inputValue(),'不要夹带');
});
check('native-context-ownership',async({p,r,d,open,sent})=>{
  await open();await d.fill('此稿不借用站点的素材');
  await p.evaluate(()=>{
    const element=document.createElement('span');element.dataset.composerToolParameter='1';
    element.textContent='关联资料';editor.before(element);
  });
  await r.locator('.composer-note').waitFor();await d.press('Enter');await later(p);
  assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'此稿不借用站点的素材');
});
// A desktop file preview and the send button have independent lifetimes.
// The editor may leave Send disabled while it commits the inserted text.
for(const action of ['release','cancel','replace']){
  check('desktop-after-input-'+action,async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('第二阶段只交付原材料');
    await p.evaluate(()=>{
      const form=editor.closest('form');form.dataset.threadFindComposer='';
      editor.dataset.composerMarkdown='';
      const tray=document.createElement('div');
      tray.dataset.composerAttachments='';tray.dataset.visibleAttachments='';form.append(tray);
      fixture.imports=0;
      for(const accept of ['image/*','']){
        const field=document.createElement('input');field.type='file';field.accept=accept;form.append(field);
        field.onchange=()=>{
          fixture.imports++;field.value='';
          tray.innerHTML='<div><span><button type="button" aria-label="proof.txt" aria-keyshortcuts="Alt+Enter"></button>'+
            '<button type="button" aria-label="移除 proof.txt"></button></span></div>';
          send.disabled=false;
        };
      }
      editor.addEventListener('input',()=>{if(readText()&&!fixture.release)send.disabled=true});
      form.onsubmit=ev=>{ev.preventDefault();fixture.sent.push(readText());send.disabled=true};
    });
    const pick=p.waitForEvent('filechooser');await r.locator('.attach').click();
    await (await pick).setFiles({name:'proof.txt',mimeType:'text/plain',buffer:Buffer.from('6')});
    await d.press('Enter');await wait(()=>readText()==='第二阶段只交付原材料');
    await p.waitForTimeout(660);assert.deepEqual(await sent(),[]);
    if(action==='cancel'){
      await r.locator('.cancel-upload').click({timeout:2400});await wait(()=>!readText());
      assert.equal(await d.inputValue(),'第二阶段只交付原材料');
    }
    await p.evaluate(action=>{
      if(action==='replace'){
        const chip=document.querySelector('[data-composer-attachments] span');chip.replaceWith(chip.cloneNode(true));
      }
      fixture.release=true;send.disabled=false;
    },action);
    if(action==='replace'){
      await later(p);await p.waitForTimeout(440);assert.deepEqual(await sent(),[]);
      assert.equal(await d.inputValue(),'第二阶段只交付原材料');return;
    }
    if(action==='cancel'){await later(p);assert.deepEqual(await sent(),[]);await d.press('Enter')}
    await wait(()=>fixture.sent.length===1);
    assert.deepEqual(await sent(),['第二阶段只交付原材料']);assert.equal(await p.evaluate(()=>fixture.imports),1);
  });
}
for(const method of ['Enter','arrow','changed-focus']){
  check('one-draft-'+method,async({p,r,d,open,wait,sent,finish})=>{
    await open();await d.fill('问完就写');await d.focus();
    if(method==='changed-focus')await p.evaluate(()=>{
      const f=editor.closest('form'),original=f.onsubmit;
      f.onsubmit=ev=>{ev.preventDefault();setTimeout(()=>original(ev),530)};
    });
    if(method==='arrow')await r.locator('.send').click();
    else await p.keyboard.press('Enter');
    if(method==='changed-focus')await r.locator('.turn').first().click();
    await wait(()=>fixture.sent.length===1);
    await r.locator('textarea:visible:not([readonly])').waitFor();
    const active=await r.locator('textarea:visible').evaluate(n=>n===n.getRootNode().activeElement);
    assert.equal(active,method!=='changed-focus','No click to continue, no focus stolen');
    if(active){
      await p.keyboard.insertText('首字');await p.keyboard.press('Enter');
      await p.keyboard.down('Enter');await p.keyboard.down('Enter');await p.keyboard.up('Enter');
      assert.equal(await r.locator('textarea:visible').inputValue(),'首字');
    }
    await finish();await d.nth(1).waitFor({state:'detached'});
    assert.equal(await d.inputValue(),active?'首字':'');assert.deepEqual(await sent(),['问完就写']);
  });
}
check('original-occupancy',async({p,r,d,open,wait,sent})=>{
  await open();await d.fill('留下的追问');
  const arrow=r.locator('.send');
  for(const content of ['text','file','quote']){
    await p.evaluate(content=>{
      const f=editor.closest('form');
      if(content==='text')editor.textContent='尚未发送的半句';
      else {
        const el=document.createElement('div');el.id='native-input';
        el.setAttribute(content==='file'?'data-composer-attachment':'data-composer-quote','');
        el.textContent='网页材料';f.append(el);
      }
      editor.dispatchEvent(new InputEvent('input',{bubbles:true}));
    },content);
    await r.locator('.composer-note').waitFor();
    assert.ok(await arrow.isDisabled(),content);await d.press('Enter');assert.deepEqual(await sent(),[]);
    assert.ok(await d.isEditable());assert.equal(await d.inputValue(),'留下的追问');
    await p.evaluate(()=>{
      editor.replaceChildren();document.querySelector('#native-input')?.remove();
      editor.dispatchEvent(new InputEvent('input',{bubbles:true}));
    });
    await r.locator('.send:enabled').waitFor();assert.deepEqual(await sent(),[]);
  }
  await arrow.click();await wait(()=>fixture.sent.length===1);assert.deepEqual(await sent(),['留下的追问']);
});
check('long-openings',async({p,r,d,open})=>{
  await open();
  await p.evaluate(()=>{
    for(const end of ['引用','听写','附件']){append('user','从第一行开始，'+'保持开头不变，'.repeat(24)+'隐蔽词，'+'继续检查。'.repeat(12)+'请处理'+end);append('assistant','好')}
  });
  const last=r.locator('.card').last();await last.locator('.ending').waitFor();
  // A neighbour that starts diverging in the middle may not replace the end.
  const before=await last.locator('.ending').innerText();
  await p.evaluate(()=>{
    const previous=[...document.querySelectorAll('section[data-turn=user]')].at(-2);
    const bubble=previous.querySelector('[data-message-author-role=user] > div');
    bubble.textContent=bubble.textContent.replace('隐蔽词','另一词隐蔽词');
  });
  await r.locator('.turn').filter({hasText:'另一词'}).waitFor({state:'attached'});
  await later(p);
  assert.equal(await last.locator('.ending').innerText(),before);
  for(const width of [1340,1030,600,1340]){
    await p.setViewportSize({width,height:840});await later(p);
    if(width===600&&!await last.isVisible())await r.locator('.pick').click();
    await later(p);
    const content=await r.locator('.turn span').evaluateAll(ns=>ns.slice(-3).map(n=>[
      n.innerText.startsWith('从第一行开始'),n.innerText.slice(-2),n.clientHeight,
      n.querySelector('.ending')?.scrollWidth<=n.querySelector('.ending')?.clientWidth+1]));
    assert.deepEqual(content,['引用','听写','附件'].map(v=>[true,v,72,true]),'Width '+width+' '+JSON.stringify(content));
  }
  await r.locator('.more').click();await r.locator('.search-action').click();
  const query=r.locator('.search input');await query.fill('隐蔽词');
  assert.equal(await r.locator('.turn:visible').count(),6);assert.equal(await r.locator('.matched').count(),3);
  assert.ok((await last.innerText()).startsWith('从第一行开始'));
  await query.press('Enter');await r.locator('.card.full mark.current').waitFor();
  assert.equal(await r.locator('.card.full mark.current').innerText(),'隐蔽词');
  await r.locator('.card.full .expand').click();assert.ok((await last.innerText()).startsWith('从第一行开始'));
});
for(const width of [1380,660]){
  check('locate-new-'+width,async({p,r,d,open,finish,wait})=>{
    await open();
    await p.evaluate(()=>{for(let i=3;i<60;i++){append('user','问'+i);append('assistant','答'+i)}});
    await r.locator('.turn').nth(59).waitFor();await r.locator('.turn').first().click();
    await p.locator('#scroll').evaluate(n=>n.scrollTop=660);await later(p);
    await d.fill('请保持读点');await d.press('Enter');await wait(()=>fixture.sent.length===1);await finish();
    await d.nth(1).waitFor({state:'detached'});await d.fill('还在写');
    if(width<720){
      await p.setViewportSize({width,height:780});await r.locator('.pick').click();
    }
    const hint=r.locator('.newest'),nav=r.locator('nav');
    const y=await p.locator('#scroll').evaluate(n=>n.scrollTop);
    await hint.waitFor();await hint.click();await later(p);
    assert.equal(await r.locator('.turn').last().getAttribute('aria-current'),'true');
    assert.equal(await r.locator('.turn.new').count(),0);
    assert.ok(await hint.isHidden());assert.equal(await d.inputValue(),'还在写');
    assert.ok(await p.locator('[data-td-answer]').last().isVisible());
    if(width<720){
      assert.ok(await nav.isHidden());
      await r.locator('.pick').click();
    }
    await r.locator('.turn').first().click();await later(p);
    assert.ok(Math.abs(await p.locator('#scroll').evaluate(n=>n.scrollTop)-y)<2);
  });
}
check('quote-in-current',async({p,r,d,open,sent})=>{
  await p.emulateMedia({reducedMotion:'reduce'});
  await open();await d.fill('甲稿留在这里');
  await r.locator('[data-td-add]').click();await d.last().fill('乙稿保留');
  await d.first().focus();await d.first().evaluate(n=>n.setSelectionRange(1,4,'backward'));await later(p);
  await p.evaluate(()=>{
    const b=document.createElement('button');b.dataset.testid='ask-chatgpt-button';b.id='quote-here';
    b.style='position:fixed;right:96px;top:12px';b.textContent='引用';document.body.append(b);
    b.onmousedown=e=>e.preventDefault();
    const range=new Range();range.selectNodeContents(document.querySelector('[data-td-answer] h2'));
    getSelection().removeAllRanges();getSelection().addRange(range);
  });
  await p.locator('#quote-here').click();
  const quote=r.locator('.draft').first().locator('.quote');
  await quote.waitFor();
  assert.deepEqual(await d.first().evaluate(n=>[n.value,n.selectionStart,n.selectionEnd,n.selectionDirection]),['甲稿留在这里',1,4,'backward']);
  assert.equal(await r.locator('.draft').last().locator('.quote').count(),0);
  assert.ok(await quote.evaluate(n=>{
    const box=n.getBoundingClientRect(),bounds=n.closest('.drafts').getBoundingClientRect();
    return n.classList.contains('arrived')&&box.top>=bounds.top-1&&box.bottom<=bounds.bottom+1;
  }));
  await r.locator('.quote.arrived').waitFor({state:'detached'});
  assert.ok(await quote.isVisible());assert.deepEqual(await sent(),[]);
});
// The second desktop file may finish before the first. The positions, not
// the completion order, still decide which original is ready for handoff.
for(const phase of ['reverse-completion','first-upload','second-spinner','changed-tray','swapped-progress','same-suffix','replaced-stub'])
check('desktop-'+phase,async({p,r,d,open,wait,sent})=>{
  await open();await d.fill('保留第一稿');
  await r.locator('[data-td-add]').click();await d.last().fill('第二稿的两个文件');
  await p.evaluate(()=>{
    const form=editor.closest('form');form.dataset.threadFindComposer='';
    editor.dataset.composerMarkdown='';
    const tray=document.createElement('div');
    tray.dataset.composerAttachments='';tray.dataset.visibleAttachments='';
    const list=tray.appendChild(document.createElement('div'));form.append(tray);
    fixture.imports=0;
    for(const accept of ['image/*','']){
      const field=document.createElement('input');field.type='file';field.multiple=true;
      field.accept=accept;form.append(field);
      field.onchange=()=>{
        fixture.imports++;
        const names=[...field.files].map(x=>x.name);field.value='';
        const progress=name=>{
          const chip=document.createElement('span');
          chip.innerHTML='<span role="progressbar"></span><button type="button" aria-label="移除 '+name+'"></button>';
          return chip;
        };
        for(const name of names)list.append(progress(name));
        fixture.advance=phase=>{
          if(phase==='changed-tray'){
            const other=tray.cloneNode(false);tray.replaceWith(other);other.append(list);
          }
          if(phase==='replaced-stub')return list.firstChild.replaceWith(list.firstChild.cloneNode(true));
          list.replaceChildren(...names.map((name,i)=>progress(
            phase==='swapped-progress'?names[1-i]:phase==='same-suffix'?'other-'+name:name)));
        };
        fixture.complete=i=>{
          const name=names[i],chip=document.createElement('span');
          chip.innerHTML='<button type="button" aria-keyshortcuts="Alt+Enter" aria-label="'+name+'"></button>'+
            '<button type="button" aria-label="移除 '+name+'"></button>';
          list.children[i].replaceWith(chip);
          if(!list.querySelector('[role=progressbar]'))send.disabled=false;
        };
      };
    }
    form.onsubmit=event=>{
      event.preventDefault();
      fixture.sent.push([readText(),...[...list.querySelectorAll('[aria-keyshortcuts]')].map(x=>x.ariaLabel)]);
      send.disabled=true;
    };
  });
  const pick=p.waitForEvent('filechooser');await r.locator('.attach').last().click();
  await (await pick).setFiles(['a.txt','b.txt'].map(name=>({name,mimeType:'text/plain',buffer:Buffer.from(name)})));
  if(phase!=='reverse-completion')await p.evaluate(()=>{
    const f=editor.closest('form');
    f.addEventListener('change',()=>{
      for(const bar of f.querySelectorAll('[role=progressbar]'))bar.remove();
    });
  });
  await d.last().press('Enter');await wait(()=>fixture.imports===1);
  if(phase!=='reverse-completion'){
    // The signed-in page showed a remove-only placeholder before progress.
    // Both are replaced with new nodes in the same slots, even on one upload.
    await p.waitForTimeout(320);await p.evaluate(phase=>fixture.advance(phase),phase);
    if(phase==='second-spinner'){
      await p.waitForTimeout(230);await p.evaluate(()=>fixture.advance('second-spinner'));
    }
    if(phase!=='first-upload'){
      await r.locator('.cancel-upload').waitFor({state:'hidden',timeout:2800});
      await p.evaluate(()=>{fixture.complete(0);fixture.complete(1)});
      await p.waitForTimeout(260);
      assert.deepEqual(await sent(),[]);assert.equal(await p.evaluate(()=>readText()),'');
      assert.equal(await p.evaluate(()=>fixture.imports),1);
      assert.deepEqual(await d.evaluateAll(fields=>fields.map(f=>f.value)),['保留第一稿','第二稿的两个文件']);
      return;
    }
  }
  await p.waitForTimeout(230);await p.evaluate(()=>fixture.complete(1));
  await p.waitForTimeout(240);assert.deepEqual(await sent(),[]);
  assert.equal(await p.evaluate(()=>readText()),'');assert.ok(await r.locator('.cancel-upload').isVisible());
  await p.evaluate(()=>fixture.complete(0));await wait(()=>fixture.sent.length===1);
  assert.deepEqual(await sent(),[['第二稿的两个文件','a.txt','b.txt']]);
  assert.equal(await p.evaluate(()=>fixture.imports),1);
  assert.equal(await d.first().inputValue(),'保留第一稿');
});
const only=require.main===module&&process.argv.slice(2).find(arg=>arg.startsWith('--'))?.slice(2);
if(only)cases.length=0;
require('./focused.cjs')(check,only);
module.exports=cases.map(([name])=>name);
async function run(){
  const {chromium}=require('playwright');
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
