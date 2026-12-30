// I138–I144. Same installed extension and intercepted origins as integration.cjs.
'use strict';
const assert=require('node:assert/strict'),enter=require('./enter.cjs');
const worker=p=>p.context().serviceWorkers().find(w=>w.url().endsWith('/session.js'));
const active=p=>p.locator('#turndeck-root .turn').evaluateAll(ns=>ns.findIndex(n=>n.getAttribute('aria-current')==='true'));
async function clearAll(options){
  await options.click('#clear');await options.check('#eraseDrafts');await options.check('#eraseReading');
  await options.click('#confirm');
}
module.exports=check=>{
  for(const field of ['userId','workspaceId'])check('I138-conflict-'+field,async({p,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      const root=document.documentElement.dataset,el=document.createElement('button');
      root.themeUserId=root.userId=el.dataset.userId='account-one';
      root.themeAccountId=root.workspaceId=el.dataset.workspaceId='space-one';
      el.dataset.testid='profile-button';document.querySelector('header').append(el);
    }));
    await open();
    const text='私稿-'+field;await d.fill(text);await p.waitForTimeout(450);
    const saved=()=>worker(p).evaluate(async()=>Object.entries(await chrome.storage.local.get(null))
      .filter(([k])=>k.startsWith('draft.')).flatMap(([,r])=>r.items));
    assert.ok((await saved()).includes(text));
    await p.evaluate(field=>{
      const marker=document.querySelector('[data-testid=profile-button]');
      marker.dataset[field]=document.documentElement.dataset[field]='another-owner';
      marker.textContent='changed';fixture.loadThread();
    },field);
    await p.waitForTimeout(550);
    const exposed=await d.evaluateAll((ns,text)=>ns.some(n=>n.value===text&&n.checkVisibility()),text);
    await p.keyboard.type('B');await p.keyboard.press('Enter');await p.waitForTimeout(450);
    assert.deepEqual({exposed,retained:(await saved()).includes(text),submitted:await sent()},
      {exposed:false,retained:true,submitted:[]});
  });

  for(const key of ['Enter','x'])check('I139-clipped-'+key,async({p,r,d,open,sent})=>{
    await open();const a=d.first();await a.fill('还没写完');
    for(const x of ['乙','丙']){await r.locator('[data-td-add]').click();await d.last().fill((x+'\n').repeat(8))}
    await a.click();
    const values=()=>d.evaluateAll(ns=>ns.map(n=>n.value));
    const original=await values();
    const box=await a.boundingBox();await p.mouse.move(box.x+5,box.y+5);
    const delta=await a.evaluate(n=>n.closest('.draft').getBoundingClientRect().bottom-n.closest('.drafts').getBoundingClientRect().top-20);
    await p.mouse.wheel(0,delta);await p.waitForTimeout(500);
    const [bottom,edge]=await a.evaluate(n=>{
      const top=n.closest('.drafts').getBoundingClientRect().top;
      return [n.getBoundingClientRect().bottom-top,n.closest('.draft').getBoundingClientRect().bottom-top];
    });
    assert.ok(bottom<0&&edge>0,'The editor should be clipped with a visible card edge');
    await p.keyboard.press(key);await p.waitForTimeout(450);
    assert.deepEqual(await sent(),[]);assert.deepEqual(await values(),original);
  });

  // Reproduce the actual pointer and keyboard path. The old binary
  // accepted 2px of the textarea as "visible" and sent an unreadable draft.
  for(const remain of [0,2,4,10])check('I139-line-'+remain,async({p,r,d,open,sent,wait})=>{
    await p.setViewportSize({width:1120,height:620});await open();
    const text='第一稿：保留这句话，不要误发。';
    const a=d.first(),group=r.locator('.drafts'),send=r.locator('.draft .send').first();
    await a.fill(text);
    for(const x of ['第二稿','第三稿']){
      await r.locator('[data-td-add]').click();
      await d.last().fill((x+'\n').repeat(18));
    }
    const values=()=>d.evaluateAll(ns=>ns.map(n=>n.value)),original=await values();
    await a.click();await p.waitForTimeout(180);
    const delta=await a.evaluate((n,h)=>n.getBoundingClientRect().bottom-n.closest('.drafts').getBoundingClientRect().top-h,remain);
    await group.hover({position:{x:4,y:40}});await p.mouse.wheel(0,delta);
    await p.waitForTimeout(450);
    const b=await send.boundingBox();
    const exposure=await a.evaluate(n=>n.getBoundingClientRect().bottom-n.closest('.drafts').getBoundingClientRect().top);
    assert.ok(Math.abs(exposure-remain)<2,'Expected clipped line, got '+exposure);
    assert.ok(await send.evaluate((n,{x,y})=>n.contains(n.getRootNode().elementFromPoint(x,y)),{x:b.x+b.width/2,y:b.y+b.height/2}),
      'A real click would hit the original footer');
    const enabled=await send.isEnabled();
    await p.keyboard.type('x');await p.keyboard.press('Enter');
    await p.mouse.click(b.x+b.width/2,b.y+b.height/2);
    await p.waitForTimeout(350);
    assert.deepEqual(await sent(),[],'Invisible text must never submit');
    assert.deepEqual(await values(),original);
    assert.equal(enabled,false,'The visible arrow must reflect the same unavailable state');
    await group.hover({position:{x:4,y:40}});await p.mouse.wheel(0,-1000);
    await p.waitForTimeout(350);await a.click();await send.click();
    await wait(()=>fixture.sent.length===1);
    assert.deepEqual(await sent(),[text]);
    assert.deepEqual((await values()).filter(s=>s&&s!==text),original.slice(1));
  });

  check('I139-readable-short-layout',async({p,r,d,open,wait,sent})=>{
    await p.setViewportSize({width:1360,height:680});await open();
    const original=['第一稿：先确认原理。','第二稿：观察同一片叶子，为什么日落以后影子的边缘越来越模糊？','第三稿：进一步想，如果光源变成点光源，影子的边界还有过渡吗？'];
    await d.first().fill(original[0]);
    for(const text of original.slice(1)){
      await r.locator('[data-td-add]').click();
      await d.last().fill(text);
    }
    await p.waitForTimeout(350);
    const visible=await d.evaluateAll(ns=>ns.map(n=>{
      const g=n.closest('.drafts').getBoundingClientRect(),b=n.getBoundingClientRect(),
        s=n.closest('.draft').querySelector('.send'),q=s.getBoundingClientRect();
      return {readable:b.top>=g.top-.5&&b.bottom<=g.bottom+.5&&q.bottom<=g.bottom+.5,enabled:!s.disabled};
    }));
    assert.deepEqual(visible,original.map(()=>({readable:true,enabled:true})));
    await r.locator('.draft .send').nth(1).click();
    await p.keyboard.insertText('原位续写');
    await wait(()=>fixture.sent.length===1);
    assert.deepEqual(await sent(),[original[1]]);
    assert.deepEqual(await d.evaluateAll(ns=>ns.map(n=>n.value)),[original[0],'原位续写',original[2]]);
  });

  check('I140-commit-on-frame',async({p,d,open,wait,sent})=>{
    // The DOM button reacts synchronously. The form consumes the committed value.
    // Settle before measuring to keep initial page load out of the comparison.
    for(let i=0;i<6;i++){
      await open('/c/integration-late-model-'+i);
      await p.evaluate(()=>{
        const e=document.querySelector('#prompt-textarea');let model='';
        e.addEventListener('input',()=>{
          const value=e.innerText;requestAnimationFrame(()=>{model=value});
        });
        document.querySelector('form').onsubmit=event=>{event.preventDefault();fixture.sent.push(model)};
      });
      const text='新指令 '+i;await d.fill(text);
      if(i%2)await p.locator('#turndeck-root .send').click();else await d.press('Enter');
      await wait(()=>fixture.sent.length>0);await p.waitForTimeout(120);
      assert.deepEqual(await sent(),[text],'Form received stale content or repeated the action');
    }
  });

  for(const manual of [false,true])check('I141-open-reflow-'+(manual?'manual':'passive'),async({p,open,r})=>{
    await open();await r.locator('.turn').first().click();
    await p.locator('#scroll').evaluate(n=>n.scrollTop=180);await p.waitForTimeout(550);
    await r.locator('.more').click();await r.locator('.return-action').click();
    await r.locator('.entry').waitFor();
    await p.evaluate(()=>{
      const n=document.querySelector('#scroll'),html=document.documentElement;
      const observer=new MutationObserver(()=>{
        if(!html.hasAttribute('data-td-active'))return;
        observer.disconnect();
        requestAnimationFrame(()=>{
          fixture.first=n.scrollTop;
          n.style.paddingBottom='125px';n.scrollTop=fixture.first+56;
          fixture.changed=true;
        });
      });
      observer.observe(html,{attributes:true,attributeFilter:['data-td-active']});
    });
    await r.locator('.entry').click();await p.waitForFunction(()=>fixture.changed);
    const first=await p.evaluate(()=>fixture.first);assert.ok(Math.abs(first-180)<3);
    if(manual){await p.mouse.move(920,340);await p.mouse.wheel(0,110)}
    await p.waitForTimeout(450);
    const after=await p.locator('#scroll').evaluate(n=>n.scrollTop);
    if(manual)assert.ok(after>first+65,'Genuine input takes over');
    else assert.ok(Math.abs(after-first)<2,'Passive layout moved the saved line by '+(after-first));
  });
  check('I141-stale-reader',async({p,open})=>{
    await open();const url=p.url(),other=await p.context().newPage();
    const place=async(pg,idx,y)=>{
      await pg.locator('#turndeck-root .turn').nth(idx).click();
      await pg.locator('#scroll').evaluate((n,y)=>n.scrollTop=y,y);await pg.waitForTimeout(650);
      assert.equal(await active(pg),idx);assert.equal(await pg.locator('#scroll').evaluate(n=>n.scrollTop),y);
    };
    try{
      await place(p,0,220);await other.goto(url);await enter(other.locator('#turndeck-root .entry'));
      await place(other,1,425);await p.close();await other.waitForTimeout(500);
      const fresh=await other.context().newPage();
      try{
        await fresh.goto(url);await enter(fresh.locator('#turndeck-root .entry'));await fresh.waitForTimeout(500);
        assert.equal(await active(fresh),1);
        assert.ok(Math.abs(await fresh.locator('#scroll').evaluate(n=>n.scrollTop)-425)<4);
      }finally{await fresh.close()}
    }finally{await other.close()}
  });

  for(const route of ['hash','query'])check('I142-link-'+route,async({p,d,open,sent})=>{
    await open();await p.locator('#turndeck-root .turn').first().click();await d.fill('原稿');
    await p.evaluate(route=>{
      if(route==='hash')location.hash='message-4';
      else{history.pushState({},'','?message_id=message-6');dispatchEvent(new PopStateEvent('popstate'))}
    },route);
    await p.waitForTimeout(650);assert.equal(await active(p),route==='hash'?1:2);
    assert.equal(await d.inputValue(),'原稿');assert.deepEqual(await sent(),[]);
  });

  check('I143-inner-scroll',async({p,r,open,entry})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      const code=document.createElement('pre');code.id='wide-code';
      code.style.cssText='white-space:pre;overflow:auto;width:280px;height:120px';
      code.textContent=('abc'.repeat(120)+'\n').repeat(24);
      document.querySelector('.markdown').prepend(code);
    }));
    await open();await r.locator('.turn').first().click();const code=p.locator('#wide-code');
    const pos=()=>code.evaluate(n=>[n.scrollLeft,n.scrollTop]);
    await code.evaluate(n=>{n.scrollLeft=777;n.scrollTop=140});await p.waitForTimeout(600);
    assert.deepEqual(await pos(),[777,140]);await p.reload();await enter(entry);await p.waitForTimeout(600);
    assert.equal(await active(p),0);assert.deepEqual(await pos(),[777,140]);
  });

  check('I143-scrollable-code-parent',async({p,r,open,entry})=>{
    // A scrolling DIV around CODE and a legacy PRE must not share an index.
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      const md=document.querySelector('.markdown');
      const text=('0123456789'.repeat(32)+'\n').repeat(18);
      md.insertAdjacentHTML('beforeend','<p>inline <code>test</code></p>'+
        '<div id="host-code"><code style="display:block;white-space:pre"></code></div><pre id="legacy-code"></pre>');
      for(const el of md.querySelectorAll('#host-code,#legacy-code')){
        el.style.cssText='overflow:auto;width:290px;height:110px';
        (el.firstElementChild||el).textContent=text;
      }
    }));
    await open();await r.locator('.turn').first().click();
    const pos=()=>p.evaluate(()=>['host-code','legacy-code'].map(id=>{
      const el=document.getElementById(id);return [el.scrollLeft,el.scrollTop];
    }));
    await p.evaluate(()=>{
      document.getElementById('host-code').scrollTo(122,47);
      document.getElementById('legacy-code').scrollTo(215,65);
    });
    const expected=[[122,47],[215,65]];
    await p.waitForTimeout(520);assert.deepEqual(await pos(),expected);
    await p.reload();await enter(entry);await p.waitForTimeout(600);
    assert.equal(await active(p),0);assert.deepEqual(await pos(),expected);
  });

  for(const guest of [false,true])check(guest?'I144-clear-guest':'I144-clear-notice',async({p,r,d,open})=>{
    // Only the disposable browser profile. Run last so clearing cannot mask other fixtures.
    await open(guest?'/uc/td-clear-guest':undefined);await d.fill('保留当前输入');await p.waitForTimeout(450);
    const w=worker(p),opts=await p.context().newPage();
    try{
      await opts.route('chrome-extension://**/*',route=>route.continue());
      await opts.goto(new URL('options.html',w.url()).href);
      await clearAll(opts);
      await opts.waitForFunction(()=>document.querySelector('output').textContent.includes('已清除'));
      await p.waitForTimeout(450);
      assert.equal(await d.inputValue(),'保留当前输入');
      const get=()=>w.evaluate(async()=>Object.keys(await chrome.storage.local.get(null)).filter(k=>/^(draft|reading)\./.test(k)));
      assert.deepEqual(await get(),[]);
      const notice=await d.evaluate(n=>[n.title,n.getAttribute('aria-description'),n.closest('.draft').innerText].join(' '));
      assert.doesNotMatch(notice,/保留\s*7\s*天/);assert.match(notice,/暂停|未保存|仅本页|刷新前/);
      await d.fill('旧页不能写回');
      await r.locator('[data-td-add]').click();await d.last().fill('新稿也仅本页');
      await p.waitForTimeout(450);assert.deepEqual(await get(),[]);
      const info=await d.evaluateAll(ns=>ns.map(n=>[n.title,n.getAttribute('aria-description'),n.closest('.draft').querySelector('.draft-state')?.innerText]));
      assert.equal(info.length,2);
      for(const [title,aria,visible] of info){
        assert.match(title,/仅保留在本页/);assert.equal(aria,title);assert.match(visible,/仅本页/);
      }
      assert.doesNotMatch(await r.evaluate(n=>n.shadowRoot.textContent),/无法核实本机副本/);
      await p.reload();await enter(r.locator('.entry'));await p.waitForTimeout(350);
      assert.deepEqual(await d.evaluateAll(ns=>ns.map(n=>n.value)),['']);
      await d.fill('刷新后新稿');await p.waitForTimeout(550);
      await p.reload();await enter(r.locator('.entry'));await p.waitForTimeout(350);
      assert.equal(await d.inputValue(),'刷新后新稿');
    }finally{await opts.close()}
  });
  check('I144-undo-clear',async({p,r,d,open})=>{
    await open();await d.fill('撤销后只能留在本页');
    const w=worker(p),opts=await p.context().newPage();
    try{
      await opts.route("chrome-extension://**/*",route=>route.continue());
      await opts.goto(new URL('options.html',w.url()).href);
      await r.locator('.draft .remove').click();
      await clearAll(opts);
      await opts.locator('[data-cleared]').waitFor();
      await r.locator('.undo').first().click();
      assert.equal(await d.inputValue(),'撤销后只能留在本页');
      assert.match(await d.getAttribute('title'),/仅保留在本页/);
      assert.match(await r.locator('.draft-state').innerText(),/仅本页/);
      await p.evaluate(()=>document.documentElement.lang='en');
      await r.locator('.draft-state').filter({hasText:'This page only'}).waitFor();
      await d.fill('修改仍不上盘');
      await p.reload();await enter(r.locator('.entry'));assert.equal(await d.inputValue(),'');
    }finally{await opts.close()}
  });
  check('I144-private-across-clear',async({p,r,d,open})=>{
    await open();const w=worker(p),opts=await p.context().newPage();
    const jump=async path=>{
      await p.evaluate(path=>{history.pushState({},'',path);fixture.loadThread()},path);
      await p.waitForTimeout(400);await enter(r.locator('.entry'));await d.first().waitFor();
    };
    try{
      await opts.route("chrome-extension://**/*",route=>route.continue());
      await opts.goto(new URL('options.html',w.url()).href);
      await opts.locator('#save').uncheck();await opts.waitForSelector('#save:enabled');
      const first=p.url();
      await d.fill('私稿甲');await jump('/c/private-second-chat');await d.fill('私稿乙');
      await clearAll(opts);
      await opts.locator('[data-cleared]').waitFor();
      await jump(first);assert.equal(await d.inputValue(),'私稿甲');
      await jump('/c/private-second-chat');assert.equal(await d.inputValue(),'私稿乙');
      assert.equal(await w.evaluate(async()=>JSON.stringify(await chrome.storage.local.get(null)).includes('私稿')),false);
      await p.reload();await enter(r.locator('.entry'));assert.equal(await d.inputValue(),'');
    }finally{await opts.locator('#save').check();await opts.waitForSelector('#save:enabled');await opts.close()}
  });
  check('I139-files-policy',async({p,r,d,open})=>{
    await open();
    const first=p.url(),w=worker(p),opts=await p.context().newPage();
    const jump=async path=>{
      await p.evaluate(path=>{history.pushState({},'',path);fixture.loadThread()},path);
      await p.waitForTimeout(400);await enter(r.locator('.entry'));await d.first().waitFor();
    };
    try{
      await opts.route('chrome-extension://**/*',route=>route.continue());
      await opts.goto(new URL('options.html',w.url()).href);
      await d.fill('保留原件');
      await d.evaluate(n=>{
        n.focus();const data=new DataTransfer();
        data.items.add(new File(['private data'],'sample.txt',{type:'text/plain'}));
        n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
      });
      for(const enabled of [false,true]){
        await jump('/c/changed-setting');
        await opts.locator('#save').setChecked(enabled);await opts.waitForSelector('#save:enabled');
        await jump(first);
        assert.equal(await d.inputValue(),'保留原件');
        assert.equal(await r.locator('.draft-file .file-name').textContent(),'sample.txt');
        assert.doesNotMatch(await w.evaluate(async()=>JSON.stringify(await chrome.storage.local.get(null))),/private data|sample[.]txt/);
      }
    }finally{await opts.locator('#save').check();await opts.waitForSelector('#save:enabled');await opts.close()}
  });
  check('I139-tall-attachments',async({p,r,d,open,sent})=>{
    await p.setViewportSize({width:1120,height:560});await open();
    await d.evaluate(n=>{
      n.focus();const data=new DataTransfer();
      for(let i=0;i<8;i++)data.items.add(new File(['x'+i],i+'.txt',{type:'text/plain'}));
      n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
    });
    const items=r.locator('.draft-file'),buttons=items.locator('button');
    assert.equal(await items.count(),8);
    await buttons.first().click();assert.equal(await items.count(),7);
    await buttons.nth(2).focus();await p.keyboard.press('Enter');
    assert.ok(await buttons.nth(2).evaluate(b=>b.getRootNode().activeElement===b));
    await buttons.last().click();
    assert.deepEqual(await items.locator('.file-name').allTextContents(),['1.txt','2.txt','4.txt','5.txt','6.txt']);
    assert.deepEqual(await sent(),[]);
  });
};
