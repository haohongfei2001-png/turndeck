// Changes to the host, with an actual installed content script and a local receiving form.
'use strict';
const assert=require('node:assert/strict');
module.exports=check=>{
  const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  for(const edge of ['prefix','interior','control','tail'])check('I157-segment-'+edge,async({p,r,d,open,sent,wait})=>{
    await open();
    const cards=r.locator('.turn');
    await cards.last().click();await d.fill('仍在读第三题');
    await p.evaluate(edge=>{
      const extra=document.createElement('section');
      extra.dataset.turn=edge==='prefix'?'assistant':'new_kind';
      extra.textContent='历史碎片';
      if(edge==='control')extra.append(document.createElement('button'));
      if(edge==='prefix')list.prepend(extra);
      else if(edge==='tail')list.append(extra);
      else list.children[1].after(extra);
      window.fragment=extra;
    },edge);
    await frame(p);
    if(edge==='control'||edge==='tail'){
      await d.waitFor({state:'hidden'});
      assert.equal(await p.evaluate(()=>!!fragment.offsetHeight),true);
    }else{
      assert.ok(await d.isVisible(),'A bounded passive fragment must not suspend unrelated turns');
      assert.equal(await cards.count(),3);
      assert.equal(await p.evaluate(()=>!!fragment.offsetHeight),false);
      await cards.first().click();
      assert.equal(await p.evaluate(()=>!!fragment.offsetHeight),false);
      await d.press('Enter');await wait(()=>fixture.sent.length===1);
      assert.deepEqual(await sent(),['仍在读第三题']);
    }
    await p.evaluate(()=>fragment.remove());await frame(p);
    await d.waitFor();
    if(edge==='control'||edge==='tail'){
      assert.equal(await d.inputValue(),'仍在读第三题');assert.deepEqual(await sent(),[]);
    }
  });
  check('I157-reused-wrapper',async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('标识仍可区分');
    await p.evaluate(()=>list.children[2].dataset.turnId=list.firstChild.dataset.turnId);
    await frame(p);assert.equal(await r.locator('.turn:visible').count(),3);
    await r.locator('.turn').nth(1).click();
    assert.ok(await p.locator('section').nth(3).isVisible());
    await d.press('Enter');await wait(()=>fixture.pending);assert.deepEqual(await sent(),['标识仍可区分']);
  });
  check('I157-conflicting-prompt',async({p,r,d,open,sent})=>{
    await open();await d.fill('不能猜归属');
    await p.evaluate(()=>{list.children[4].firstChild.dataset.messageId=list.children[2].firstChild.dataset.messageId});
    await frame(p);if(await d.isVisible())await d.press('Enter');
    await p.waitForTimeout(260);assert.deepEqual(await sent(),[]);
  });
  check('I158-hidden-history',async({p,d,r,open})=>{
    await open();
    await p.evaluate(()=>{
      fixture.loads=[];
      for(const key of ['cached','current']){
        const b=document.createElement('button');b.hidden=key==='cached';b.dataset.loadEarlier='';
        b.onclick=()=>fixture.loads.push(key);document.querySelector('main').append(b);
      }
    });
    await frame(p);assert.ok(await r.locator('.older').isVisible());
    await r.locator('.older').click();assert.deepEqual(await p.evaluate(()=>fixture.loads),['current']);
    await p.evaluate(()=>document.querySelector('button[data-load-earlier]').hidden=false);
    await frame(p);assert.ok(await r.locator('.older').isHidden());
    assert.ok(await d.isVisible());
  });
  check('I158-hidden-composer',async({p,d,open,sent,wait})=>{
    await open();await d.fill('当前输入框');
    await p.evaluate(()=>{
      const f=document.createElement('form');f.hidden=true;
      const t=document.createElement('textarea');t.id='prompt-textarea';f.append(t);
      document.body.prepend(f);window.cached=t;
    });
    await frame(p);assert.ok(await d.isVisible());
    await d.press('Enter');await wait(()=>fixture.pending);
    assert.deepEqual(await sent(),['当前输入框']);assert.equal(await p.evaluate(()=>cached.value),'');
  });
  // Host CSS hiding is not a second editable destination. Read/write must
  // remain usable, while an actually visible competing form still vetoes
  // submission until it leaves. The first new gesture after recovery wins.
  for(const kind of ['css','inert'])check('I158-maturity-'+kind+'-editor',async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('甲稿');await r.locator('[data-td-add]').click();
    const a=d.first(),b=d.nth(1);await b.fill('乙稿');
    await p.evaluate(kind=>{
      const f=document.createElement('form');
      if(kind==='css')f.style.visibility='hidden';else f.inert=true;
      const t=document.createElement('textarea');t.id='prompt-textarea';f.append(t);
      document.body.prepend(f);window.cachedForm=f;window.cached=t;
    },kind);
    await frame(p);
    await r.locator('.turn').first().click();
    assert.ok(await p.locator('[data-td-answer]:visible').count());
    assert.equal(await a.inputValue(),'甲稿');assert.equal(await b.inputValue(),'乙稿');
    assert.ok(!await r.locator('.send').nth(1).isDisabled(),'Hidden or inert cache must not block active composer');
    await p.evaluate(()=>{cachedForm.style.visibility='visible';cachedForm.inert=false});await frame(p);
    assert.ok(await r.locator('.send').nth(1).isDisabled(),'actually competing editor must block submission');
    await b.press('Enter');assert.deepEqual(await sent(),[]);
    assert.equal(await a.inputValue(),'甲稿');assert.equal(await b.inputValue(),'乙稿');
    await p.evaluate(kind=>{if(kind==='css')cachedForm.style.visibility='hidden';else cachedForm.inert=true},kind);await frame(p);
    await r.locator('.send:enabled').nth(1).waitFor();
    assert.deepEqual(await sent(),[]);
    await b.press('Enter');await wait(()=>fixture.pending);
    assert.deepEqual(await sent(),['乙稿']);assert.equal(await a.inputValue(),'甲稿');
    assert.equal(await p.evaluate(()=>cached.value),'');
  });
  // The app may retain inactive header/menu controls. They cannot
  // describe the effective configuration, obstruct sending or receive a click.
  for(const kind of ['header','toggle'])check('I158-maturity-config-'+kind,async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('甲稿');await r.locator('[data-td-add]').click();
    const a=d.first(),b=d.nth(1);await b.fill('乙稿');
    await p.evaluate(kind=>{
      const form=editor.closest('form'),make=(text,id)=>{
        const button=document.createElement('button');button.type='button';button.textContent=text;
        if(kind==='header'){
          button.dataset.modelSelector=id;button.setAttribute('aria-haspopup','menu');
        }else{
          button.dataset.octaneWebSearchToggle='';button.setAttribute('aria-pressed','false');
        }
        button.onclick=()=>{fixture.configClicks.push(id);button.setAttribute('aria-pressed','true')};
        return button;
      };
      fixture.configClicks=[];
      const current=make('当前配置','current'),cached=make('旧配置','cached');
      const abandoned=document.createElement(kind==='header'?'header':'div');abandoned.inert=true;
      cached.setAttribute('aria-expanded','true');abandoned.append(cached);
      if(kind==='header'){
        document.body.prepend(abandoned);form.append(current);
      }else{
        const trigger=document.createElement('button');trigger.type='button';trigger.dataset.octaneNativeImageMenuTrigger='';trigger.textContent='+';
        const menu=document.createElement('div');menu.hidden=true;menu.append(current);
        form.append(trigger,menu,abandoned);
      }
    },kind);
    const config=r.locator('.configuration button');
    await config.filter({hasText:'当前配置'}).waitFor({timeout:2000});
    assert.equal(await config.count(),1,'An inert cache is not part of the active configuration');
    await config.click();assert.deepEqual(await p.evaluate(()=>fixture.configClicks),['current']);
    await r.locator('.turn').first().click();
    assert.equal(await a.inputValue(),'甲稿');assert.equal(await b.inputValue(),'乙稿');
    await b.press('Enter');await wait(()=>fixture.pending);
    assert.deepEqual(await sent(),['乙稿']);assert.equal(await a.inputValue(),'甲稿');
  });
  // Losing the composer's route marker must not tear down the independently
  // verified question/answer or draft. Actual delivery remains blocked.
  for(const kind of ['foreign','missing'])check('I158-composer-binding-'+kind,async({p,r,d,open,sent,wait})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('form').dataset.conversationId=location.pathname.split('/').at(-1);
    },{once:true}));
    await open();
    const rows=r.locator('.turn');
    await rows.first().click();
    await d.fill('甲稿');await r.locator('[data-td-add]').click();
    const a=d.first(),b=d.nth(1);await b.fill('乙稿');
    await p.evaluate(kind=>{
      fixture.modes=[];
      new MutationObserver(rs=>fixture.modes.push(...rs.map(m=>m.oldValue)))
        .observe(document.documentElement,{attributes:true,attributeOldValue:true,attributeFilter:['data-td-active']});
      if(kind==='foreign')editor.closest('form').dataset.conversationId='another-conversation';
      else delete editor.closest('form').dataset.conversationId;
    },kind);
    await frame(p);
    assert.ok(await a.isVisible(),'A composer marker must not close the verified reader');
    assert.equal(await rows.first().getAttribute('aria-current'),'true');
    assert.ok(await p.locator('[data-td-answer]:visible').count());
    await rows.last().click();assert.equal(await rows.last().getAttribute('aria-current'),'true');
    await b.press('End');await p.keyboard.insertText('继续');
    assert.equal(await b.inputValue(),'乙稿继续');
    assert.ok(await r.locator('.send').nth(1).isDisabled());
    await b.press('Enter');await frame(p);assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>{editor.closest('form').dataset.conversationId=location.pathname.split('/').at(-1)});
    await r.locator('.send:enabled').nth(1).waitFor();
    assert.deepEqual(await p.evaluate(()=>fixture.modes),[],'no native/split churn');
    assert.deepEqual(await sent(),[]);
    await b.press('Enter');await wait(()=>fixture.pending);
    assert.deepEqual(await sent(),['乙稿继续']);assert.equal(await a.inputValue(),'甲稿');
  });
  check('I158-composer-binding-initial',async({p,r,d,open,sent,wait})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('main').dataset.conversationId=location.pathname.split('/').at(-1);
      document.querySelector('form').dataset.conversationId='another-conversation';
    },{once:true}));
    await open();await r.locator('.turn').first().click();
    assert.ok(await p.locator('[data-td-answer]:visible').count());
    await d.fill('先读再写');assert.ok(await r.locator('.send').isDisabled());
    await d.press('Enter');assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>{editor.closest('form').dataset.conversationId=location.pathname.split('/').at(-1)});
    await r.locator('.send:enabled').waitFor();assert.deepEqual(await sent(),[]);
    await d.press('Enter');await wait(()=>fixture.pending);
    assert.deepEqual(await sent(),['先读再写']);
  });
  check('I158-composer-binding-foreign-reading',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('form').dataset.conversationId=location.pathname.split('/').at(-1);
    },{once:true}));
    await open();await d.fill('这里不能发');
    await p.evaluate(()=>document.querySelector('main').dataset.conversationId='another-conversation');
    await frame(p);assert.ok(!await d.isVisible(),'A conflicting transcript owner cannot retain the reader');
    assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>delete document.querySelector('main').dataset.conversationId);
    await r.locator('.entry').waitFor();
    await r.locator('.entry').click();await d.waitFor();
    assert.equal(await d.inputValue(),'这里不能发');assert.deepEqual(await sent(),[]);
  });
  check('I158-hidden-file-control',async({p,d,open,sent,wait})=>{
    await open();await p.evaluate(()=>{
      const upload=document.createElement('input');upload.type='file';upload.disabled=true;
      document.querySelector('form').append(upload);
    });
    await d.fill('纯文本');await d.press('Enter');await wait(()=>fixture.pending);assert.deepEqual(await sent(),['纯文本']);
  });
  for(const kind of ['missing','partial','ignored'])check('I159-native-write-'+kind,async({p,d,open,sent,wait})=>{
    await open();await d.fill('正文必须完整');
    if(kind==='missing')await p.evaluate(()=>editor.addEventListener('paste',ev=>{
      ev.preventDefault();editor.textContent=ev.clipboardData.getData('text/plain');
      editor.dispatchEvent(new InputEvent('input',{bubbles:true}));
    }));
    // Force the command outcome inside the extension's isolated world.
    const cdp=await p.context().newCDPSession(p),worlds=[];
    cdp.on('Runtime.executionContextCreated',e=>worlds.push(e.context));await cdp.send('Runtime.enable');
    const world=worlds.find(w=>w.origin.startsWith('chrome-extension://')&&w.auxData?.type==='isolated');
    assert.ok(world,'missing content script world');
    const result=await cdp.send('Runtime.evaluate',{contextId:world.id,expression:kind!=='partial'?
      'document.execCommand=undefined':"document.execCommand=()=>{document.activeElement.textContent='片段';return false}"});
    assert.ok(!result.exceptionDetails);await cdp.detach();
    const start=Date.now();
    await d.press('Enter');
    if(kind!=='missing'){
      await p.waitForTimeout(380);
      assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'正文必须完整');
      assert.equal(await p.evaluate(()=>readText()),kind==='partial'?'片段':'');
    }else{
      // The native editor may not paint until after a throttled frame.
      // Observe actual receipt, report the delay, then also check for replay.
      await wait(()=>fixture.sent.length>0);
      const elapsed=Date.now()-start;
      console.log('I159 command unavailable · key to observed receipt',elapsed,'ms',elapsed>380?'(late)':'');
      await p.waitForTimeout(380);
      assert.deepEqual(await sent(),['正文必须完整']);
    }
  });
  for(const mode of ['pairs','missing','nested'])check('I157-native-group-'+mode,async({p,r,d,open,sent})=>{
    await open();await d.fill('分组不影响编辑');
    await p.evaluate(mode=>{
      const g=document.createElement('div');g.dataset.turnTranscript='';
      for(let i=0;i<2;i++){
        const pair=document.createElement('div');pair.dataset.open='';
        pair.innerHTML='<div data-transcript-key="shared-wrapper"><div data-accepted-prompt-id="p'+i+'"><div data-user-message-bubble>旧问题'+i+'</div></div></div>'+
          '<div data-transcript-key="a'+i+'"><div data-chatgpt-assistant-response data-chatgpt-search-message-ids="r'+i+'">原回答'+i+'</div></div>';
        if(mode==='missing'&&!i)pair.lastChild.remove();
        if(mode==='nested'&&i)pair.firstChild.removeAttribute('data-transcript-key');
        g.append(pair);
      }
      if(mode==='nested')g.firstChild.firstChild.append(g.lastChild.firstChild);
      list.prepend(g);
    },mode);
    await frame(p);
    if(mode!=='pairs'){
      assert.ok(await d.isHidden());assert.deepEqual(await sent(),[]);return;
    }
    assert.equal(await r.locator('.turn:visible').count(),5);
    for(let i=0;i<2;i++){
      await r.locator('.turn').nth(i).click();
      assert.equal(await p.locator('[data-chatgpt-assistant-response]:visible').innerText(),'原回答'+i);
      assert.equal(await d.inputValue(),'分组不影响编辑');
    }
  });
  check('I159-throttled-render',async({p,d,open,sent,wait})=>{
    await open();await d.fill('慢帧原文');
    // Schedule both worlds on a delayed rendering turn, past the former 45 ms fallback.
    const cdp=await p.context().newCDPSession(p),worlds=[];
    cdp.on('Runtime.executionContextCreated',e=>worlds.push(e.context));await cdp.send('Runtime.enable');
    const world=worlds.find(w=>w.origin.startsWith('chrome-extension://')&&w.auxData?.type==='isolated');
    assert.ok(world);
    await p.evaluate(()=>{
      editor.addEventListener('input',()=>{
        const value=readText();setTimeout(()=>fixture.committed=value,90);
      });
      document.querySelector('form').onsubmit=e=>{e.preventDefault();fixture.sent.push(fixture.committed||'')};
    });
    const res=await cdp.send('Runtime.evaluate',{contextId:world.id,expression:
      'const realFrame=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>setTimeout(()=>realFrame(fn),150)'});
    assert.ok(!res.exceptionDetails);await cdp.detach();
    await d.press('Enter');await p.waitForFunction(()=>fixture.sent.length>0,null,{polling:50});
    assert.deepEqual(await sent(),['慢帧原文']);
  });
  for(const kind of ['literal','lossy','refused'])check('I159-shell-paste-'+kind,async({p,d,open,sent,wait})=>{
    await open();
    const text='第一行 <code> & 中文\n\n  缩进必须保留\n结束';
    await p.evaluate(kind=>{
      const form=editor.closest('form');form.dataset.threadFindComposer='';
      editor.dataset.composerMarkdown='';editor.dataset.virtualkeyboard='';
      fixture.pastes=0;
      editor.onpaste=ev=>{
        ev.preventDefault();fixture.pastes++;
        if(kind==='refused')return;
        const value=ev.clipboardData.getData('text/plain');
        const span=document.createElement('span');span.dataset.promptLiteralPaste='';
        for(const [i,line] of value.split('\n').entries()){
          if(i)span.append(document.createElement('br'));
          span.append(document.createTextNode(kind==='lossy'?line.trim():line));
        }
        const para=document.createElement('p');para.append(span);editor.replaceChildren(para);
        editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}));
      };
    },kind);
    await frame(p);await d.fill(text);await d.press('Enter');
    if(kind==='literal'){
      await wait(()=>fixture.pending);assert.deepEqual(await sent(),[text]);
    }else{
      await p.waitForTimeout(380);assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),text);
    }
    assert.equal(await p.evaluate(()=>fixture.pastes),1);
  });
  for(const kind of ['id','name','text','multiple','foreign','disabled','private','valid'])check('I158-stop-'+kind,async({p,r,d,open,sent})=>{
    await open();await d.fill('分栏私稿');
    await p.evaluate(kind=>{
      fixture.stops=fixture.other=0;
      const b=send;b.disabled=false;
      if(kind!=='name')b.dataset.testid='stop-button';
      if(kind!=='id')b.ariaLabel='停止生成';
      if(!['id','name','text'].includes(kind))b.textContent='停止';
      if(kind==='foreign')b.setAttribute('form','other');
      if(kind==='disabled')b.disabled=true;
      if(['id','name','private'].includes(kind))editor.textContent='原生私稿';
      if(kind==='valid'||kind==='multiple')b.onclick=e=>{e.preventDefault();fixture.stops++};
      else b.onclick=()=>fixture.other++;
      if(kind==='multiple'){
        const other=b.cloneNode(true);other.onclick=e=>{e.preventDefault();fixture.other++};b.before(other);
      }
    },kind);
    await frame(p);
    const stop=r.locator('button.stop');
    if(await stop.isVisible())await stop.click();
    assert.deepEqual(await p.evaluate(()=>[fixture.stops,fixture.other,readText()]),
      [Number(kind==='valid'),0,['id','name','private'].includes(kind)?'原生私稿':'']);
    assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'分栏私稿');
  });
  for(const which of ['editor','form'])check('I158-inert-'+which,async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('原稿');
    await p.evaluate(which=>{fixture.held=which==='editor'?editor:editor.closest('form');fixture.held.inert=true},which);
    await frame(p);assert.ok(await d.isVisible());await d.fill('仍能编辑');
    await d.press('Enter');assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'仍能编辑');
    await p.evaluate(()=>fixture.held.inert=false);await r.locator('.send:enabled').waitFor();
    await d.press('Enter');await wait(()=>fixture.pending);assert.deepEqual(await sent(),['仍能编辑']);
  });
  for(const target of ['ready','editor','form'])check('I158-continue-'+target,async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('甲稿');await r.locator('[data-td-add]').click();
    const a=d.first(),b=d.nth(1);
    await b.fill('乙稿');
    if(target!=='ready'){
      await p.evaluate(which=>{fixture.held=which==='editor'?editor:editor.closest('form');fixture.held.inert=true},target);
      await frame(p);await b.press('Enter');await frame(p);assert.deepEqual(await sent(),[]);
    }
    await b.fill('乙稿改完');await a.fill('甲稿也改完');
    if(target!=='ready')await p.evaluate(()=>fixture.held.inert=false);
    await r.locator('.send:enabled').nth(1).waitFor();await frame(p);
    assert.deepEqual(await sent(),[]);
    await b.press('Enter');await wait(()=>fixture.pending);
    assert.deepEqual(await sent(),['乙稿改完']);
    await p.evaluate(()=>fixture.finish());await frame(p);
    assert.equal(await a.inputValue(),'甲稿也改完');
    await a.press('End');await a.press('a');
    assert.equal(await a.inputValue(),'甲稿也改完a');assert.deepEqual(await sent(),['乙稿改完']);
  });
  check('I157-hidden-branch',async({p,r,d,open})=>{
    await open();await p.addStyleTag({content:'.cachedVariant { display:none!important }'});
    await p.evaluate(()=>{
      const wrap=document.createElement('div');list.prepend(wrap);
      wrap.append(list.children[1],list.children[2]);fixture.branch=wrap;
    });
    await frame(p);await p.evaluate(()=>fixture.branch.className='cachedVariant');await frame(p);
    await r.locator('.turn:visible').nth(1).waitFor();
    assert.equal(await r.locator('.turn:visible').count(),2);
    assert.ok(await p.locator('[data-td-answer]').isVisible());
    await p.evaluate(()=>{fixture.branch.inert=true;fixture.branch.className=''});await frame(p);
    assert.equal(await r.locator('.turn:visible').count(),2);
    await p.evaluate(()=>fixture.branch.inert=false);await r.locator('.turn:visible').nth(2).waitFor();
  });
  for(const mode of ['restore','manual'])check('I157-remount-'+mode,async({p,r,d,open})=>{
    await open();const cards=r.locator('.turn');
    await cards.first().click();await p.locator('#scroll').evaluate(el=>el.scrollTop=520);await p.waitForTimeout(380);
    await p.evaluate(()=>fixture.held=[...list.children].slice(0,2).map(n=>{n.remove();return n}));
    await p.waitForTimeout(510);await d.waitFor();
    if(mode==='manual')await cards.last().click();
    await p.evaluate(()=>list.prepend(...fixture.held));await cards.nth(2).waitFor();await frame(p);
    assert.equal(await (mode==='manual'?cards.last():cards.first()).getAttribute('aria-current'),'true');
    if(mode==='restore')assert.ok(Math.abs(await p.locator('#scroll').evaluate(el=>el.scrollTop)-520)<2);
  });
  for(const mode of ['late','manual','newer'])check('I157-link-'+mode,async({p,r,d,open})=>{
    await open();const cards=r.locator('.turn');
    await cards.first().click();await d.fill('保留');
    await p.evaluate(()=>history.pushState({},'','?message_id=message-8'));await frame(p);
    if(mode==='manual')await cards.nth(2).click();
    if(mode==='newer')await p.evaluate(()=>history.pushState({},'','?message_id=message-4'));
    await p.waitForTimeout(350);await p.evaluate(()=>{append('user','后到');append('assistant','新回复')});
    await cards.nth(3).waitFor();await frame(p);
    assert.equal(await cards.nth({late:3,manual:2,newer:1}[mode]).getAttribute('aria-current'),'true');
    assert.equal(await d.inputValue(),'保留');
  });
  check('I159-resize-resume',async({p,d,open})=>{
    await open();await d.fill('abcde');await d.evaluate(e=>e.setSelectionRange(1,3,'backward'));
    for(const [width,height] of [[600,325],[600,360],[1280,810]]){
      await p.setViewportSize({width,height});await p.waitForTimeout(450);
    }
    await p.keyboard.insertText('X');assert.equal(await d.inputValue(),'aXde');
  });
  check('I157-entry',async({p,r,d,open,entry,sent})=>{
    await open();await r.locator('.more').click();await r.locator('.return-action').click();
    await entry.waitFor();
    await p.evaluate(()=>{fixture.extra=append('event','不能识别').closest('section')});
    await frame(p);assert.ok(await entry.isHidden());
    await p.evaluate(()=>fixture.extra.remove());await entry.waitFor();await entry.click();
    await d.waitFor();assert.deepEqual(await sent(),[]);
  });
  // Restore a saved line even if the shell initially mounts only its suffix.
  // A real choice or a replacement answer must beat an old bookmark.
  for(const mode of ['returned','layout','layout-busy','deadline','choice','version','absent','staged','stalled','reset'])check('I157-virtual-prefix-'+mode,async({p,r,open,entry,sent})=>{
    await open();
    const cards=r.locator('.turn'),scroll=p.locator('#scroll');
    await cards.first().click();
    await scroll.evaluate(el=>el.scrollTop=310);
    await p.waitForTimeout(420);
    await p.addInitScript(mode=>document.addEventListener('DOMContentLoaded',()=>{
      const list=document.querySelector('#thread-list'),host=document.querySelector('#scroll');
      const nodes=Array.from(list.children);
      const groups=[0,2,4].map(i=>{
        const group=document.createElement('div');group.dataset.virtualizedTurn='';
        group.append(...nodes.slice(i,i+2));return group;
      });
      // Some builds represent the gap with padding and report a zero margin.
      list.style.paddingTop='1200px';list.append(...groups.slice(1));host.scrollTop=1510;
      if(mode==='staged'||mode==='stalled')document.querySelector('main').dataset.appShellMainSurface='';
      if(mode==='layout-busy'||mode==='deadline'){
        // Hold the opening frame before native scroll dispatch. Keep the
        // same 90 ms page, 70 ms layout and deadline as the ordinary case.
        const busy=new MutationObserver(()=>{
          if(!host.hasAttribute('data-td-resuming'))return;
          busy.disconnect();
          const until=performance.now()+145;
          while(performance.now()<until){} // bounded synthetic long task
        });
        busy.observe(host,{attributes:true,attributeFilter:['data-td-resuming']});
      }
      if(mode==='reset'){
        document.querySelector('main').dataset.appShellMainSurface='';
        const opened=new MutationObserver(()=>{
          if(!host.hasAttribute('data-td-resuming'))return;
          opened.disconnect();
          // A native end-follow scroll can overwrite the first request
          // before the browser ever dispatches the scroll event.
          host.scrollTop=host.scrollHeight;
        });
        opened.observe(host,{attributes:true,attributeFilter:['data-td-resuming']});
      }
      // A nonselected group is display:none in the signed-in app. It
      // cannot be the clock for advancing to the next virtual page.
      const css=document.createElement('style');
      css.textContent='[data-virtualized-turn][data-suppressed]:not(:has([data-td-answer])){display:none}';
      document.head.append(css);
      window.paints=[];
      // Sample just before paint, including the native answer's real box.
      // Never count a withheld frame as the first readable result.
      window.stopSample=false;
      const sample=()=>{
        if(window.stopSample)return;
        const answer=document.querySelector('[data-td-answer]'),root=document.getElementById('turndeck-root')?.shadowRoot;
        if(answer?.checkVisibility({visibilityProperty:true,opacityProperty:true})&&answer.offsetHeight){
          const current=root.querySelector('.turn[aria-current=true]');
          window.paints.push([current?.dataset.tdTurn,answer.dataset.turnId,Math.round(host.scrollTop)]);
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      window.attempts=0;
      window.prependFirst=()=>{
        if(mode==='version')groups[0].querySelector('[data-message-author-role=assistant]').dataset.messageId='different-answer';
        if(mode==='layout'||mode==='layout-busy'){
          const body=groups[0].querySelector('.markdown');
          body.hidden=true;
          setTimeout(()=>{body.hidden=false;host.scrollTop=0},70);
        }
        list.style.paddingTop='';list.prepend(groups[0]);
      };
      host.addEventListener('scroll',()=>{
        if(host.scrollTop!==0||!groups.some(g=>g.style.translate))return;
        window.attempts++;
        if(mode==='staged'||mode==='stalled'){
          if(window.attempts===1)setTimeout(()=>{
            // The shell first mounts an earlier page which still does
            // not include the saved question. Never retry the same head.
            const middle=groups[1].cloneNode(true);
            for(const [i,row] of Array.from(middle.children).entries()){
              row.dataset.turnId='turn-'+(7+i);row.dataset.testid='conversation-turn-'+(7+i);
              row.querySelector('[data-message-id]').dataset.messageId='message-'+(7+i);
              for(const attr of ['data-td-answer','data-td-hidden'])row.removeAttribute(attr);
            }
            const y=host.scrollTop;
            middle.dataset.suppressed='';
            list.prepend(middle);
            // The native layout can restore the old offset at the end
            // of the very same frame in which the new page was indexed.
            const resize=new ResizeObserver(()=>{resize.disconnect();host.scrollTop=y});
            resize.observe(host);
          },460);
          else if(mode==='staged')setTimeout(prependFirst,55);
          else list.append(document.createElement('span'));
        }
        if(mode==='choice'){
          const root=document.getElementById('turndeck-root').shadowRoot;
          window.duringRestore=host.hasAttribute('data-td-resuming');
          root.querySelectorAll('.turn')[1].click();
          window.released=!host.hasAttribute('data-td-resuming');
          setTimeout(prependFirst,90);
        }
        if(mode==='deadline'){
          // Delivery came late. The page's 90 ms response and the fallback
          // will both be runnable after one more occupied main-thread task.
          setTimeout(()=>{
            const until=performance.now()+200;
            while(performance.now()<until){}
          },0);
        }
        if(['returned','layout','layout-busy','deadline','version','reset'].includes(mode))setTimeout(prependFirst,90);
      });
    },{once:true}),mode);
    await p.reload();await require('./enter.cjs')(entry);
    const paged=mode==='staged'||mode==='stalled';
    await p.waitForTimeout(paged?(mode==='staged'?930:1850):360);
    assert.equal(await p.evaluate(()=>window.attempts),paged?2:1);
    const frames=await p.evaluate(()=>{window.stopSample=true;return window.paints});
    assert.ok(frames.length,'Restoration must not leave the article suppressed');
    if(mode==='choice'){
      assert.ok(await p.evaluate(()=>window.duringRestore&&window.released));
      assert.equal(await cards.count(),3);
      assert.ok(frames.every(([question,reply])=>question==='turn-5'&&reply==='turn-6'));
      assert.equal(await cards.last().getAttribute('aria-current'),'true');
    }else if(mode==='returned'||mode==='layout'||mode==='layout-busy'||mode==='deadline'||mode==='staged'||mode==='reset'){
      assert.equal(await cards.count(),paged?4:3);
      assert.equal(await cards.first().getAttribute('aria-current'),'true');
      assert.ok(Math.abs(await scroll.evaluate(el=>el.scrollTop)-310)<2);
      assert.deepEqual(frames.filter(([question,reply,top])=>
        question!=='turn-1'||reply!=='turn-2'||Math.abs(top-310)>1),[],
        'Do not present a provisional turn or its zero position');
    }else if(mode==='version'){
      assert.equal(await cards.count(),3);
      assert.equal(await cards.first().getAttribute('aria-current'),'false');
    }else if(mode==='stalled'){
      assert.equal(await cards.count(),3);
      const current=await r.locator('.turn[aria-current=true]').getAttribute('data-td-turn');
      await p.evaluate(()=>prependFirst());await frame(p);
      assert.equal(await cards.count(),4);
      assert.equal(await r.locator('.turn[aria-current=true]').getAttribute('data-td-turn'),current);
    }else assert.equal(await cards.count(),2);
    assert.deepEqual(await sent(),[]);
    assert.ok(await p.evaluate(()=>[...document.querySelectorAll('[data-virtualized-turn]')].every(g=>!g.style.translate)));
  });
  for(const mode of ['returned','batch','absent'])check('I157-virtual-tail-'+mode,async({p,r,d,open,sent,wait})=>{
    await open();await r.locator('.turn').first().click();await d.fill('未发');
    await p.evaluate(()=>{
      const nodes=[...list.children];
      fixture.groups=[0,2,4].map(i=>{
        const g=document.createElement('div');g.dataset.virtualizedTurn='';list.append(g);
        g.append(...nodes.slice(i,i+2));return g;
      });
    });
    await frame(p);await p.locator('#scroll').evaluate(el=>el.scrollTop=310);await p.waitForTimeout(400);
    await p.evaluate(mode=>{
      const s=document.querySelector('#scroll'),g=fixture.groups[0],tail=fixture.groups[2];
      // The virtualizer loads at the previous content boundary. A temporary
      // visual translation can itself increase the CSS overflow area.
      const top=g.getBoundingClientRect().top,end=s.scrollHeight-s.clientHeight;
      if(end<=s.scrollTop)throw Error('Need a scrollable native answer');
      fixture.attempts=0;
      s.addEventListener('scroll',()=>{
        if(s.scrollTop<end-1||!g.style.translate)return;
        fixture.attempts++;fixture.shift=g.getBoundingClientRect().top-top;
        if(mode==='returned')list.append(tail);
        if(mode==='batch')list.append(...fixture.groups.slice(1));
      });tail.remove();if(mode==='batch')fixture.groups[1].remove();
    },mode);
    await p.waitForTimeout(420);
    assert.deepEqual(await p.evaluate(()=>[fixture.attempts,fixture.shift,fixture.groups[0].style.translate]),[1,0,'']);
    if(mode==='absent'){
      // The selected pair still exists. A missing destination should
      // disable submission without closing either column or stealing focus.
      assert.ok(await d.isVisible()&&await d.isEditable());
      assert.ok(await d.evaluate(n=>n.getRootNode().activeElement===n));
      assert.equal(await r.locator('.turn:visible').count(),2);
      assert.equal(await r.locator('.turn').first().getAttribute('aria-current'),'true');
      assert.ok(await r.locator('.send').isDisabled());
      await d.press('Enter');await d.press('End');await d.press('x');
      assert.equal(await d.inputValue(),'未发x');assert.deepEqual(await sent(),[]);
      assert.ok(Math.abs(await p.locator('#scroll').evaluate(el=>el.scrollTop)-310)<2);
      // Evict a second batch and restore only the intermediate tail.
      // Neither that older answer nor a layout refresh authorizes sending.
      await p.evaluate(()=>fixture.groups[1].remove());await frame(p);
      assert.equal(await r.locator('.turn:visible').count(),1);
      await p.evaluate(()=>list.append(fixture.groups[1]));await frame(p);
      assert.equal(await r.locator('.turn:visible').count(),2);
      assert.ok(await r.locator('.send').isDisabled());
      await d.press('Enter');assert.deepEqual(await sent(),[]);
      await p.evaluate(()=>list.append(fixture.groups[2]));
      await r.locator('.send:enabled').waitFor();
      assert.equal(await d.inputValue(),'未发x');assert.deepEqual(await sent(),[]);
    }
    await d.waitFor();assert.equal(await d.inputValue(),mode==='absent'?'未发x':'未发');assert.deepEqual(await sent(),[]);
    assert.equal(await r.locator('.turn:visible').count(),3);assert.equal(await r.locator('.turn').first().getAttribute('aria-current'),'true');
    assert.ok(Math.abs(await p.locator('#scroll').evaluate(el=>el.scrollTop)-310)<2);
    if(mode==='absent'){
      await d.press('Enter');await wait(()=>fixture.pending);assert.deepEqual(await sent(),['未发x']);
    }
  });
  check('I157-virtual-range',async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('明确末轮才能发');
    await p.evaluate(()=>list.dataset.virtualizedTurnsBelow='true');
    await frame(p);assert.ok(await r.locator('.send').isDisabled());await d.press('Enter');
    assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>list.removeAttribute('data-virtualized-turns-below'));
    await r.locator('.send:enabled').waitFor();assert.deepEqual(await sent(),[]);
    await d.press('Enter');await wait(()=>fixture.pending);assert.deepEqual(await sent(),['明确末轮才能发']);
  });
  for(const mode of ['same','swapped','missing','other'])check('I159-numbered-photos-'+mode,async({p,d,r,open,wait,sent})=>{
    await open();
    // The toolbar can precede the asynchronous draft lease. Unlike fill()
    // or press(), a raw DOM paste has no built-in target readiness check.
    await d.waitFor({state:'visible'});
    await p.evaluate(mode=>{
      const f=editor.closest('form');f.dataset.threadFindComposer='';editor.dataset.composerMarkdown='';
      const tray=document.createElement('div');tray.dataset.composerAttachments='';tray.dataset.visibleAttachments='';
      const inner=document.createElement('div');tray.append(inner);f.append(tray);
      for(const accept of ['image/*','']){
        const input=document.createElement('input');input.type='file';input.accept=accept;input.multiple=true;f.append(input);
        input.onchange=()=>{
          const files=[...input.files];input.value='';
          files.forEach((file,i)=>{
            const span=document.createElement('span');inner.append(span);
            const name=mode==='other'?'other.png':file.name.replace('.png','(2).png');
            span.innerHTML='<span role="progressbar"></span><button type="button" aria-label="移除“'+name+'”"></button>';
            const reader=new FileReader();
            reader.onloadend=()=>setTimeout(()=>{
              const chip=document.createElement('span');
              chip.innerHTML='<button type="button" aria-label="'+name+'" aria-keyshortcuts="Alt+Enter">'+
                (mode==='missing'?'':'<img src="'+reader.result+'">')+'</button><button type="button" aria-label="移除“'+name+'”"></button>';
              span.replaceWith(chip);send.disabled=false;
            },150);
            reader.readAsDataURL(mode==='swapped'?files[1-i]:file);
          });
        };
      }
      const data=new DataTransfer();
      for(const [i,color] of ['red','blue'].entries()){
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        ctx.fillStyle=color;ctx.fillRect(0,0,40,40);
        const bytes=Uint8Array.from(atob(canvas.toDataURL().split(',')[1]),ch=>ch.charCodeAt(0));
        data.items.add(new File([bytes],'sample'+i+'.png',{type:'image/png'}));
      }
      data.setData('text/plain','两张图片');document.querySelector('#turndeck-root').shadowRoot.querySelector('.draft textarea')
        .dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,cancelable:true,bubbles:true}));
    },mode);
    await r.locator('.draft-file').nth(1).waitFor();await d.press('Enter');
    if(mode==='same'){await wait(()=>fixture.pending);assert.deepEqual(await sent(),['两张图片'])}
    else{
      await p.waitForTimeout(750);assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'两张图片');
      assert.equal(await r.locator('.draft-file').count(),2);
    }
  });
  for(const mode of ['terminal','delayed','unrelated','ambiguous'])check('I158-cancelled-'+mode,async({p,d,r,open,wait,sent})=>{
    await open();await d.fill('下一问');
    await p.evaluate(mode=>{
      const state=document.createElement('div');state.dataset.virtualizedTurn='';
      const group=document.createElement('div');group.dataset.turnTranscript='';
      group.innerHTML='<div data-transcript-key="p"><div data-accepted-prompt-id="cancelled-p"><div data-user-message-bubble>停止前的问题</div></div></div>';
      state.append(group);list.append(state);
      fixture.terminal=state;
      if(mode==='ambiguous')state.insertAdjacentHTML('beforeend','<div data-accepted-prompt-id="other"></div>');
      if(mode==='unrelated')list.firstElementChild.dataset.talvtTurnState='cancelled';
      if(mode!=='delayed'&&mode!=='unrelated')state.dataset.talvtTurnState='cancelled';
    },mode);
    await r.locator('.turn').nth(3).waitFor();await frame(p);
    if(mode!=='terminal'){
      await d.press('Enter');await p.waitForTimeout(200);
      assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'下一问');
      if(mode!=='delayed')return;
      await p.evaluate(()=>fixture.terminal.dataset.talvtTurnState='cancelled');
    }
    await r.locator('.send:enabled').waitFor();assert.deepEqual(await sent(),[]);
    await d.press('Enter');await wait(()=>fixture.pending);assert.deepEqual(await sent(),['下一问']);
  });
  for(const restore of [true,false])check('I157-reopen-prefix-'+(restore?'ready':'stalled'),async({p,r,d,open,sent})=>{
    await open();await d.fill('缩放前草稿');await r.locator('.turn').first().click();
    await p.locator('#scroll').evaluate(el=>el.scrollTop=315);await p.waitForTimeout(360);
    await p.setViewportSize({width:600,height:325});await d.waitFor({state:'hidden'});
    await p.evaluate(restore=>{
      const s=document.querySelector('#scroll'),g=document.createElement('div');
      g.dataset.virtualizedTurn='';g.append(...Array.from(list.children).slice(0,2));
      const suffix=Array.from(list.children);list.replaceChildren(g);
      list.dataset.virtualizedTurnsBelow='true';fixture.moves=0;
      s.addEventListener('scroll',()=>{
        if(!g.style.translate)return;
        fixture.moves++;
        if(restore){list.append(...suffix);delete list.dataset.virtualizedTurnsBelow}
        else list.append(document.createElement('span'));
      });
    },restore);
    await p.setViewportSize({width:1280,height:810});await d.waitFor();await p.waitForTimeout(620);
    assert.equal(await p.evaluate(()=>fixture.moves),1);
    assert.equal(await r.locator('.turn:visible').count(),restore?3:1);
    assert.ok(Math.abs(await p.locator('#scroll').evaluate(el=>el.scrollTop)-315)<2);
    assert.equal(await r.locator('.send').isEnabled(),restore);
    assert.equal(await d.inputValue(),'缩放前草稿');assert.deepEqual(await sent(),[]);
    if(!restore)return;
    // A second native eviction after changing questions must not inherit
    // the first selection's spent recovery attempt.
    await r.locator('.turn').nth(1).click();await r.locator('.turn').first().click();
    await p.evaluate(()=>{
      for(const n of [...list.children].slice(1))n.remove();
      list.dataset.virtualizedTurnsBelow='true';
    });
    await p.waitForTimeout(440);
    assert.equal(await p.evaluate(()=>fixture.moves),2);
    assert.equal(await r.locator('.turn:visible').count(),3);
    assert.equal(await r.locator('.turn').first().getAttribute('aria-current'),'true');
    assert.equal(await d.inputValue(),'缩放前草稿');assert.deepEqual(await sent(),[]);
  });
  check('I157-early-scroll',async({p,r,d,open,sent})=>{
    await open();await r.locator('.turn').first().click();await d.fill('保持原稿');
    await p.locator('#scroll').evaluate(n=>n.scrollTop=283);await p.waitForTimeout(440);
    await p.evaluate(()=>{
      const s=document.querySelector('#scroll');
      append('user','新问');append('assistant','新答');
      // The browser dispatches this scroll before the reader's next frame.
      s.scrollTop=s.scrollHeight;
    });
    await r.locator('.turn').nth(3).waitFor();await frame(p);
    assert.ok(Math.abs(await p.locator('#scroll').evaluate(n=>n.scrollTop)-283)<2);
    assert.equal(await d.inputValue(),'保持原稿');assert.deepEqual(await sent(),[]);
  });
};
