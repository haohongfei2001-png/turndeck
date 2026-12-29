// Delay native acceptance, not the user's second action. Check both sides of
// the handoff, including the data that must NOT reach the website.
'use strict';
const assert=require('node:assert/strict');
const frame=p=>p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
const values=d=>d.evaluateAll(ns=>ns.map(n=>n.value));
async function hold({p,d,r,open,wait},trigger,count){
  await open();
  await p.evaluate(()=>{
    const form=document.querySelector('form'),submit=form.onsubmit;
    form.onsubmit=e=>{e.preventDefault();fixture.confirm=()=>submit(e)};
  });
  await d.fill('只发甲');
  for(let i=1;i<count;i++){
    await r.locator('[data-td-add]').click();await d.last().fill('保留'+i);
  }
  if(trigger==='enter')await d.first().press('Enter');
  else await r.locator('.send').first().click();
  await wait(()=>!!fixture.confirm);
}
module.exports=check=>{
  for(const phase of ['before','after'])check('I150-preserve-empty-'+phase,async({r,d,p,open,sent,wait})=>{
    await open();
    const add=r.locator('[data-td-add]');
    await add.click();await d.last().fill('甲');
    const blank=await d.first().elementHandle();
    await p.evaluate(()=>{
      const f=document.querySelector('form'),send=f.onsubmit;
      f.onsubmit=e=>{e.preventDefault();fixture.confirm=()=>send(e)};
    });
    await d.last().press('Enter');await wait(()=>fixture.confirm);
    if(phase==='before')await p.keyboard.insertText('续稿');
    await p.evaluate(()=>fixture.confirm());await wait(()=>fixture.pending);await p.waitForTimeout(220);
    if(phase==='after'){
      assert.deepEqual(await values(d),['']);
      await p.keyboard.insertText('续稿');
    }
    assert.equal(await blank.evaluate(n=>n.isConnected&&!n.value),true);
    assert.deepEqual(await values(d),['','续稿']);assert.deepEqual(await sent(),['甲']);
    await p.reload();await require('./enter.cjs')(r.locator('.entry'));await d.first().waitFor();
    assert.deepEqual(await values(d),['续稿']);
  });
  check('I152-read-before-composer',async({p,r,open,d,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('main').dataset.conversationId=location.pathname.split('/').pop();
      window.missing=document.querySelector('form');missing.remove();
    },{once:true}));
    await open();await r.locator('.turn').first().click();
    assert.equal(await r.locator('.turn').first().getAttribute('aria-current'),'true');
    assert.equal(await d.count(),0);
    await p.evaluate(()=>document.querySelector('#thread-bottom-container').append(missing));
    await d.waitFor();await d.fill('新内容');
    assert.equal(await r.locator('.turn').first().getAttribute('aria-current'),'true');
    assert.deepEqual(await sent(),[]);
  });

  check('I150-option-first',async env=>{
    const {p,d,sent,wait}=env;
    await require('./mac-input.cjs')(p);await hold(env,'enter',1);
    await p.keyboard.press('Alt+Enter');await p.keyboard.insertText('下一句');
    assert.deepEqual(await values(d),['只发甲','\n下一句']);
    await p.evaluate(()=>fixture.confirm());await wait(()=>fixture.pending);
    await d.nth(1).waitFor({state:'detached'});
    assert.deepEqual(await values(d),['\n下一句']);assert.deepEqual(await sent(),['只发甲']);
  });
  check('I150-independent-empty-drafts',async({r,d,open,sent})=>{
    await open();
    const add=r.locator('[data-td-add]');
    for(let i=2;i<=3;i++){
      await add.click();assert.equal(await d.count(),i);
      assert.ok(await d.last().evaluate(n=>n===n.getRootNode().activeElement));
    }
    assert.ok(await add.isHidden());
    await d.first().fill('甲');await d.nth(1).fill('乙');await d.last().fill('丙');
    await r.locator('.tools').nth(1).hover();await r.locator('.remove').nth(1).click();await add.click();await d.last().fill('丁');
    await r.locator('.undo').click();
    assert.deepEqual(await values(d),['甲','乙','丙','丁']);
    assert.ok(await add.isHidden());assert.deepEqual(await sent(),[]);
  });
  for(const n of [1,3])check('I150-full-ime-'+n,async env=>{
    const {p,r,d,sent,wait}=env;
    const worker=p.context().serviceWorkers()[0];
    if(n===1)await worker.evaluate(()=>chrome.storage.local.set({readerOptions:{draftLimit:1,rememberReading:true}}));
    try{
      await hold(env,n===1?'enter':'arrow',n);
      const others=n===1?[]:['保留1','保留2'];
      const session=await p.context().newCDPSession(p);
      try{
        await session.send('Input.imeSetComposition',{text:'ni',selectionStart:2,selectionEnd:2});
        assert.deepEqual(await values(r.locator('.draft:visible textarea')),['ni',...others]);
        assert.deepEqual(await values(d),['只发甲','ni',...others]);
        assert.ok(await r.locator('[data-td-add]').isHidden());
        await p.evaluate(()=>fixture.confirm());await wait(()=>fixture.pending);await frame(p);
        await session.send('Input.insertText',{text:'你好'});await frame(p);
        assert.deepEqual(await values(d),['你好',...others]);
        assert.deepEqual(await sent(),['只发甲']);
        await p.keyboard.press('Enter');assert.deepEqual(await sent(),['只发甲']);
      }finally{await session.detach()}
    }finally{if(n===1)await worker.evaluate(()=>chrome.storage.local.remove('readerOptions'))}
  });
  for(const result of ['cancel','failure','late'])check('I150-full-'+result,async env=>{
    const {p,r,d,open,wait,sent}=env;
    const visible=r.locator('.draft:visible textarea');
    if(result==='late')await hold(env,'enter',3);
    else{
      await open();await d.fill('只发甲');
      for(let i=1;i<3;i++){await r.locator('[data-td-add]').click();await d.last().fill('保留'+i)}
      await p.evaluate(()=>editor.addEventListener('input',()=>send.disabled=true));
      await d.first().press('Enter');await r.locator('.cancel-upload').waitFor();
    }
    await p.keyboard.insertText('新输入');
    assert.deepEqual(await values(visible),['新输入','保留1','保留2']);
    if(result==='cancel')await r.locator('.cancel-upload').click();
    if(result==='failure')await p.evaluate(()=>editor.replaceWith(editor.cloneNode(true)));
    await r.locator('.draft:visible').nth(3).waitFor({timeout:14000});
    assert.deepEqual(await values(visible),['只发甲','新输入','保留1','保留2']);
    assert.deepEqual(await sent(),[]);assert.ok(await r.locator('[data-td-add]').isHidden());
    if(result==='late'){
      await p.evaluate(()=>{fixture.confirm();fixture.finish()});
      await wait(()=>document.querySelector('#turndeck-root').shadowRoot.querySelectorAll('.draft').length===3);
      assert.deepEqual(await values(d),['新输入','保留1','保留2']);
      assert.deepEqual(await sent(),['只发甲']);
    }
  });
  for(const trigger of ['enter','arrow'])for(const mode of ['direct','keyboard','paste','ime']){
    check('I150-'+trigger+'-'+mode,async env=>{
      const {p,d,r,sent,wait}=env;
      const count=trigger==='enter'?1:2;
      await hold(env,trigger,count);
      const rest=count===1?[]:['保留1'];
      const text=mode==='keyboard'?'next':mode==='ime'?'选':'下一句\n保留缩进  ';
      if(mode==='direct')await p.keyboard.insertText(text);
      if(mode==='keyboard')await p.keyboard.type(text);
      if(mode==='ime'){
        const session=await p.context().newCDPSession(p);
        try{
          await session.send('Input.imeSetComposition',{text:'xuan',selectionStart:4,selectionEnd:4});
          await session.send('Input.insertText',{text});
        }finally{await session.detach()}
      }
      if(mode==='paste'){
        await r.evaluate((host,text)=>{
          const n=host.shadowRoot.activeElement;
          if(!(n instanceof HTMLTextAreaElement)||n.readOnly)throw Error('Paste needs an active editor');
          const data=new DataTransfer();data.items.add(new File(['sample'],'表.txt',{type:'text/plain'}));
          data.setData('text/plain',text);
          n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
        },text);
        assert.equal(await r.locator('.draft-file').count(),1);
        await p.keyboard.press('Control+z');assert.equal(await r.locator('.draft-file').count(),0);
        assert.equal(await d.nth(1).inputValue(),'');
        await p.keyboard.press('Control+Shift+z');assert.equal(await r.locator('.draft-file').count(),1);
      }
      assert.deepEqual(await values(d),['只发甲',text,...rest]);
      assert.ok(await d.first().evaluate(n=>n.readOnly));
      assert.deepEqual(await sent(),[]);
      await p.evaluate(()=>fixture.confirm());await wait(()=>fixture.pending);
      await wait(()=>document.querySelector('#turndeck-root').shadowRoot.querySelector('textarea').value!=='只发甲');
      await p.keyboard.insertText('。');
      assert.deepEqual(await sent(),['只发甲']);
      assert.deepEqual(await values(d),[text+'。',...rest]);
      assert.equal(await r.locator('.draft-file').count(),mode==='paste'?1:0);
    });
  }
  for(const trigger of ['arrow','enter'])check('I150-'+trigger+'-ime-owner',async env=>{
    const {p,d,r,sent}=env;
    await hold(env,trigger,2);
    // A real macOS IME forgets the initial syllable when the first
    // Process key is redirected into a newly focused textarea.
    const field=await r.evaluateHandle(host=>host.shadowRoot.activeElement);
    assert.ok(await field.evaluate(n=>n instanceof HTMLTextAreaElement&&!n.readOnly&&!n.value));
    assert.ok(await d.first().evaluate(n=>n.readOnly));
    assert.equal(await d.count(),2);
    const session=await p.context().newCDPSession(p);
    try{
      for(const text of ['n','ni','nihao']){
        await session.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
        assert.ok(await field.evaluate(n=>n.getRootNode().activeElement===n));
        assert.equal(await field.evaluate(n=>n.value),text);
        if(text==='ni'){await p.evaluate(()=>fixture.confirm());await frame(p)}
      }
      await session.send('Input.insertText',{text:'你好'});await frame(p);
      assert.deepEqual(await values(d),['你好','保留1']);
      assert.deepEqual(await sent(),['只发甲']);
      await p.keyboard.press('Control+z');assert.deepEqual(await values(d),['','保留1']);
    }finally{await field.dispose();await session.detach()}
  });
  for(const trigger of ['enter','arrow'])check('I150-'+trigger+'-input-only',async env=>{
    const {p,r,d,sent}=env;
    await hold(env,trigger,2);
    assert.ok(await p.evaluate(()=>document.execCommand('insertText',false,'下一句')));
    assert.deepEqual(await values(d),['只发甲','下一句','保留1']);
    await p.evaluate(()=>fixture.confirm());await frame(p);
    assert.deepEqual(await sent(),['只发甲']);assert.deepEqual(await values(d),['下一句','保留1']);
    await p.keyboard.press('Control+z');assert.deepEqual(await values(d),['','保留1']);
    await p.keyboard.press('Control+Shift+z');assert.deepEqual(await values(d),['下一句','保留1']);
    assert.ok(await r.locator('.draft textarea').first().evaluate(n=>n===n.getRootNode().activeElement));
  });
  check('I150-upload-during-composition',async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('图片说明');
    await p.evaluate(()=>{
      const owner=editor.closest('form'),field=document.createElement('input');
      field.type='file';field.multiple=true;owner.append(field);
      field.onchange=()=>{
        const file=field.files[0];field.value='';
        fixture.ready=()=>{
          const pill=document.createElement('span'),img=new Image();
          pill.dataset.composerImageAttachment='';img.dataset.composerImageAttachmentPreview='';
          img.alt=file.name;img.src=URL.createObjectURL(file);pill.append(img);owner.append(pill);
        };
      };
    });
    const pick=p.waitForEvent('filechooser');await r.locator('.attach').click();
    await (await pick).setFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from('test')});
    await d.press('Enter');await wait(()=>!!fixture.ready);
    const session=await p.context().newCDPSession(p);
    try{
      await session.send('Input.imeSetComposition',{text:'ni',selectionStart:2,selectionEnd:2});
      await p.evaluate(()=>fixture.ready());await p.waitForTimeout(380);
      assert.deepEqual(await sent(),[],'Do not borrow focus during composition');
      assert.deepEqual(await values(d),['图片说明','ni']);
      await session.send('Input.imeSetComposition',{text:'nihao',selectionStart:5,selectionEnd:5});
      await session.send('Input.insertText',{text:'你好'});await wait(()=>fixture.sent.length);
      assert.deepEqual(await sent(),['图片说明']);assert.equal(await d.last().inputValue(),'你好');
    }finally{await session.detach()}
  });
  check('I150-choose-different-draft',async env=>{
    const {p,d,sent}=env;await hold(env,'enter',2);
    await d.last().evaluate(n=>{n.focus();n.setSelectionRange(0,2,'backward')});
    await p.keyboard.insertText('指定');await p.evaluate(()=>fixture.confirm());await frame(p);
    assert.deepEqual(await sent(),['只发甲']);assert.equal(await d.last().inputValue(),'指定1');
    assert.ok(await d.last().evaluate(n=>n.getRootNode().activeElement===n));
  });
  check('I150-before-native-ready',async({p,r,d,open,wait,sent})=>{
    await open();await d.fill('提交快照');
    await p.evaluate(()=>{
      editor.addEventListener('input',()=>{send.disabled=true;fixture.held=true},{once:true});
    });
    await d.press('Enter');await wait(()=>fixture.held);
    await p.keyboard.press('Backspace');
    assert.equal(await d.inputValue(),'提交快照');
    for(const keys of ['Control+z','Meta+z','Control+Shift+z']){
      await p.keyboard.press(keys);
      assert.equal(await d.inputValue(),'提交快照');
      assert.equal(await p.evaluate(()=>readText()),'提交快照');
    }
    await p.keyboard.press('Shift+Enter');await p.keyboard.insertText('下一问');
    const handoff=await d.evaluateAll(ns=>({
      drafts:ns.map(n=>n.value),locked:ns[0].readOnly,
      focus:ns.indexOf(ns[0].getRootNode().activeElement),button:send.disabled,
      native:readText(),received:fixture.sent.slice()
    }));
    assert.deepEqual(handoff,{drafts:['提交快照','\n下一问'],locked:true,focus:1,
      button:true,native:'提交快照',received:[]});
    assert.deepEqual(await sent(),[]);await p.evaluate(()=>{send.disabled=false});
    await wait(()=>fixture.sent.length);
    assert.deepEqual(await sent(),['提交快照']);
    assert.equal(await d.last().inputValue(),'\n下一问');
    assert.ok(await r.locator('.send').last().isDisabled());
  });
  check('I151-quiet-siblings',async({p,d,r,open})=>{
    await open();await d.fill('不用改');
    await r.locator('[data-td-add]').click();await d.last().fill('续');
    await frame(p);
    await d.first().evaluate(n=>{
      fixture.writes=[];
      fixture.mo=new MutationObserver(rs=>fixture.writes.push(...rs.map(r=>r.attributeName)));
      fixture.mo.observe(n.closest('.draft'),{subtree:true,attributes:true,childList:true});
    });
    await p.keyboard.type('abcdefghij',{delay:35});await frame(p);
    assert.deepEqual(await values(d),['不用改','续abcdefghij']);
    assert.deepEqual(await p.evaluate(()=>{fixture.mo.disconnect();return fixture.writes}),[]);
  });
  check('I151-wrap-last-draft',async({p,d,r,open,sent})=>{
    await p.setViewportSize({width:1270,height:620});
    const worker=p.context().serviceWorkers()[0];
    await worker.evaluate(()=>chrome.storage.local.set({readerOptions:{draftLimit:4,rememberReading:true}}));
    try{await open()}finally{await worker.evaluate(()=>chrome.storage.local.remove('readerOptions'))}
    await d.fill('第一稿');
    for(const text of ['第二稿','第三稿','第四稿']){
      await r.locator('[data-td-add]').click();await d.last().fill(text);
    }
    await frame(p);
    const lines='\n保留换行'.repeat(5);
    await p.keyboard.insertText(lines);await frame(p);
    assert.deepEqual(await values(d),['第一稿','第二稿','第三稿','第四稿'+lines]);
    assert.ok(await d.last().evaluate(n=>{
      const area=n.closest('.drafts'),row=n.closest('.draft');
      return n.getRootNode().activeElement===n&&area.scrollTop>0&&
        row.getBoundingClientRect().bottom<=area.getBoundingClientRect().bottom+1;
    }),'The growing draft and its controls remain visible');
    assert.deepEqual(await sent(),[]);
  });
  for(const hidden of [false,true])check('I152-duplicate-editor-'+(hidden?'cached':'visible'),async({p,d,open,sent,wait})=>{
    await open();await d.fill('单一目标');
    await p.evaluate(hidden=>{
      const spare=document.createElement('textarea');spare.id='prompt-textarea';spare.hidden=hidden;
      spare.value='原生保留';document.body.append(spare);fixture.spare=spare;
    },hidden);
    await d.press('Enter');
    if(hidden)await wait(()=>fixture.sent.length);else await p.waitForTimeout(580);
    assert.deepEqual(await sent(),hidden?['单一目标']:[]);
    assert.equal(await p.evaluate(()=>fixture.spare.value),'原生保留');
    if(!hidden)assert.equal(await d.first().inputValue(),'单一目标');
  });
  check('I152-live-editor-visibility',async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('目标唯一才允许交付');
    await p.evaluate(()=>{
      const box=document.createElement('div'),spare=document.createElement('div');
      spare.id='prompt-textarea';spare.contentEditable='true';spare.textContent='另一个输入框';
      box.hidden=true;box.append(spare);document.querySelector('main').append(box);
      fixture.box=box;
    });
    const send=r.locator('.send');
    for(const [change,blocked] of [['hidden',false],['shown',true],['invisible',false],['visible',true],['cached',false]]){
      await p.evaluate(change=>{
        const box=fixture.box;
        if(change==='shown')box.hidden=false;
        if(change==='invisible')box.style.visibility='hidden';
        if(change==='visible')box.style.visibility='visible';
        if(change==='cached')box.setAttribute('aria-hidden','true');
      },change);
      await frame(p);
      assert.equal(await send.isDisabled(),blocked,change);
      if(blocked)await d.press('Enter');
      assert.deepEqual(await sent(),[]);
      assert.deepEqual(await p.evaluate(()=>[fixture.box.textContent,readText()]),['另一个输入框','']);
      assert.equal(await d.inputValue(),'目标唯一才允许交付');
    }
    await d.press('Enter');await wait(()=>fixture.pending);
    assert.deepEqual(await sent(),['目标唯一才允许交付']);
  });
  check('I152-late-duplicate',async({p,d,open,sent,wait})=>{
    await open();await d.fill('交给唯一原生框');
    await p.evaluate(()=>{
      editor.addEventListener('input',()=>{
        const other=document.createElement('textarea');other.id='prompt-textarea';other.value='勿动';
        document.body.append(other);fixture.spare=other;
      },{once:true});
    });
    await d.press('Enter');await wait(()=>fixture.spare);await p.waitForTimeout(380);
    assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'交给唯一原生框');
    assert.equal(await p.evaluate(()=>fixture.spare.value),'勿动');
  });
  check('I153-switch-before-scroll-event',async({p,r,open})=>{
    await open();
    const rows=r.locator('.turn'),host=p.locator('#scroll');
    await rows.first().click();await frame(p);
    await rows.nth(1).evaluate(n=>{
      document.querySelector('#scroll').scrollTop=185;
      n.click();
    });
    await frame(p);
    assert.equal(await rows.nth(1).getAttribute('aria-current'),'true');
    assert.equal(await host.evaluate(n=>n.scrollTop),0);
    await rows.first().click();await frame(p);
    assert.ok(Math.abs(await host.evaluate(n=>n.scrollTop)-185)<2);
  });
  for(const jump of ['bottom','offset'])check('I153-switch-delayed-'+jump,async({p,r,open})=>{
    await open();
    const rows=r.locator('.turn'),host=p.locator('#scroll');
    if(jump==='offset')await p.locator('main').evaluate(n=>n.setAttribute('data-app-shell-main-surface',''));
    await rows.first().click();
    await host.evaluate(n=>n.scrollTop=185);await frame(p);
    await rows.nth(1).click();await frame(p);
    await rows.first().click();
    // Site scroll anchoring may shift an interior line, even without a resize.
    const before=await host.evaluate((n,jump)=>{
      requestAnimationFrame(()=>n.scrollTop=jump==='bottom'?n.scrollHeight:n.scrollTop+85);
      return n.scrollTop;
    },jump);
    assert.ok(Math.abs(before-185)<2);
    await frame(p);await frame(p);
    const after=await host.evaluate(n=>n.scrollTop);
    assert.ok(Math.abs(after-before)<2,'Delayed site scroll replaced the reading position: '+after);
    await p.mouse.move(900,340);await p.mouse.wheel(0,-700);
    await p.waitForFunction(()=>document.querySelector('#scroll').scrollTop===0);
    await frame(p);assert.equal(await host.evaluate(n=>n.scrollTop),0);
  });
  for(const during of ['submit','arrival','reset'])check('I153-keep-line-'+during,async({p,r,d,open,sent,wait})=>{
    await open();await r.locator('.turn').first().click();
    await p.locator('#scroll').evaluate(n=>n.scrollTop=185);await p.waitForTimeout(300);
    await p.evaluate(during=>{
      const host=document.getElementById('scroll');
      const jump=()=>{host.scrollTop=during==='reset'?0:host.scrollHeight};
      if(during!=='arrival')document.querySelector('form').addEventListener('submit',()=>{setTimeout(jump,80);setTimeout(jump,115)});
      else {append('user','另一页新问');append('assistant','另一页新答');setTimeout(jump,80)}
    },during);
    if(during!=='arrival'){await d.fill('手动发问');await d.press('Enter');await wait(()=>fixture.sent.length===1)}
    await p.waitForTimeout(400);
    assert.deepEqual(await sent(),during!=='arrival'?['手动发问']:[]);
    const y=await p.locator('#scroll').evaluate(n=>n.scrollTop);
    assert.ok(Math.abs(y-185)<2,'New turn moved the previous answer to '+y);
    await p.mouse.move(900,340);await p.mouse.wheel(0,145);await p.waitForTimeout(260);
    assert.ok(await p.locator('#scroll').evaluate(n=>n.scrollTop)>240);
  });
  for(const background of [false,true])check('I153-replace-lines-'+(background?'away':'reading'),async({p,r,d,open,sent})=>{
    await open();
    const rows=r.locator('.turn');await rows.first().click();
    await d.fill('仍在写');await d.evaluate(n=>n.setSelectionRange(1,2,'backward'));
    await p.evaluate(()=>{
      const body=document.querySelector('.markdown');
      [...body.querySelectorAll('p')].forEach((el,i)=>el.prepend('第'+i+'段 '));
    });
    await frame(p);
    await p.evaluate(()=>{document.querySelector('#scroll').scrollTop=480});
    await frame(p);
    const y=()=>p.evaluate(()=>document.querySelectorAll('.markdown p')[8].getBoundingClientRect().top);
    const prior=await y();
    assert.ok(prior>0&&prior<820,'Need a visible reference line');
    if(background)await rows.nth(1).click();
    await p.evaluate(()=>{
      const body=document.querySelector('.markdown'),next=body.cloneNode(true);
      next.style.paddingTop='123px';body.replaceWith(next);
    });
    await frame(p);if(background)await rows.first().click();
    await frame(p);
    const drift=(await y())-prior;
    assert.ok(Math.abs(drift)<=2,'Reference line drifted '+drift+' px');
    assert.equal(await d.inputValue(),'仍在写');assert.deepEqual(await sent(),[]);
  });
};
