// Turndeck 7 acceptance. Reuse the offline, signed-in integration fixture.
'use strict';
const assert=require('node:assert/strict');
module.exports=check=>{
  for(const old of ['旧稿',''])check('I124-mixed-'+(old?'replace':'empty'),async({p,d,open,sent,wait})=>{
    await open();
    await p.evaluate(()=>{
      const form=document.querySelector('form'),file=document.createElement('input');
      file.type='file';file.multiple=true;form.append(file);
      file.onchange=()=>{
        for(const f of file.files){
          const chip=document.createElement('div');
          Object.assign(chip.dataset,{composerAttachment:'',status:'ready',fileName:f.name});
          chip.textContent=f.name;form.append(chip);
        }
      };
      form.addEventListener('submit',()=>{fixture.files=[...file.files].map(f=>f.name)},true);
    });
    const text=old?'核对\n// 注释\n代码':'说明\n/api/products';
    await d.fill(old);
    await d.evaluate((n,text)=>{
      n.select();const data=new DataTransfer();
      data.items.add(new File(['sample'],'proof.txt',{type:'text/plain'}));
      data.setData('text/plain',text);
      n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
    },text);
    assert.equal(await d.inputValue(),text);
    await d.press('Enter');await wait(()=>fixture.sent.length);
    assert.deepEqual(await sent(),[text]);assert.deepEqual(await p.evaluate(()=>fixture.files),['proof.txt']);
  });
  for(const action of ['enter','arrow'])check('I125-early-'+action,async({p,r,d,open,sent,wait})=>{
    await open();
    await p.evaluate(()=>{
      const f=document.querySelector('form'),submit=f.onsubmit;
      f.onsubmit=e=>{e.preventDefault();fixture.confirm=()=>submit(e)};
    });
    await d.fill('第一问');
    if(action==='enter')await d.press('Enter');else await r.locator('.send').click();
    await p.keyboard.type('next');
    await wait(()=>!!fixture.confirm);assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>fixture.confirm());await wait(()=>fixture.pending);
    await p.waitForTimeout(350);await p.keyboard.type('later');
    assert.deepEqual(await sent(),['第一问']);
    assert.deepEqual(await d.evaluateAll(ns=>ns.map(n=>n.value)),['nextlater']);
  });
  // A different client can append its own completed turn while this page
  // is submitting. The new turn is visible to both pages, not our receipt.
  for(const mode of ['absent','no-id','idle-review','wrong-echo','changed-id','missing-tail','wrong-file'])check('I126-unidentified-'+mode,async({p,d,r,open,sent,wait,entry})=>{
    await open();
    // A completed, identical older question in this chat is deliberately
    // present on both pages. It must not clear the new in-flight submission.
    const text=await p.evaluate(()=>examples[0][0]);
    const owner=await p.context().newPage();
    try{
      await owner.goto(p.url());const other=owner.locator('#turndeck-root');
      await require('./enter.cjs')(other.locator('.entry'));
      await d.fill('保留乙稿');
      await owner.evaluate(mode=>{
        document.querySelector('form').onsubmit=e=>{
          e.preventDefault();
          const text=readText();fixture.sent.push(text);editor.replaceChildren();send.disabled=true;
          if(mode==='no-id')delete append('user',text).parentElement.dataset.messageId;
          if(mode==='changed-id')append('user',text).parentElement.dataset.messageId='temporary-client-id';
          if(mode==='wrong-echo'){
            append('user','另一端的问题').parentElement.dataset.messageId='another-request';
            append('assistant','另一端的回答').parentElement.dataset.messageId='another-answer';
          }
        };
      },mode);
      const source=other.locator('textarea').first();
      await source.fill(text);await source.press('Enter');
      await owner.waitForFunction(()=>fixture.sent.length===1);
      assert.deepEqual(await owner.evaluate(()=>fixture.sent),[text]);
      const remote=mode==='wrong-echo'&&await owner.evaluate(()=>
        [...list.children].slice(-2).map(node=>node.outerHTML).join(''));
      await owner.close();
      if(remote){
        await p.evaluate(pair=>list.insertAdjacentHTML('beforeend',pair),remote);
        await p.waitForTimeout(350);
      }
      if(mode==='wrong-file'){
        await p.evaluate(text=>{
          const other=append('user',text);
          const file=document.createElement('span');
          file.dataset.fileName='other.txt';file.textContent='other.txt';
          other.parentElement.append(file);append('assistant','另一端的回答');
        },text);
        await p.waitForTimeout(350);
      }
      for(let i=0;i<2;i++){
        await d.press('Enter');await p.waitForTimeout(400);
        assert.deepEqual(await sent(),[],'Missing identity cannot release the previous submission');
        assert.equal(await p.evaluate(()=>readText()),'');
        assert.equal(await d.inputValue(),'保留乙稿');
      }
      if(mode==='missing-tail'){
        await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
          if(sessionStorage.partial)return;
          sessionStorage.partial='1';list.lastElementChild.remove();list.lastElementChild.remove();
        },{once:true}));
        await p.reload();await require('./enter.cjs')(entry);
        await d.press('Enter');await p.waitForTimeout(400);
        assert.equal(await r.locator('.check-delivery').count(),0);
        assert.deepEqual(await sent(),[]);
      }
      if(mode==='idle-review'){
        assert.equal(await r.locator('.check-delivery').count(),0);
        await p.reload();await require('./enter.cjs')(entry);
        const review=r.locator('.flight-review');
        await review.filter({hasText:/解除占用|Unlock/}).waitFor();assert.deepEqual(await sent(),[]);
        // A new edit never hides the previous request's independent action.
        await d.fill('核实后的乙稿');assert.equal(await review.count(),1);
        await review.click();await p.waitForTimeout(180);
        assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'核实后的乙稿');
        await d.press('Enter');await wait(()=>fixture.pending);
        assert.deepEqual(await sent(),['核实后的乙稿']);return;
      }
      if(mode==='absent'){
        const independent=await p.context().newPage();
        try{
          await independent.goto(p.url()+'-separate');
          const root=independent.locator('#turndeck-root');
          await require('./enter.cjs')(root.locator('.entry'));
          const field=root.locator('textarea').first();
          await field.fill('另一条对话');await field.press('Enter');
          await independent.waitForFunction(()=>fixture.pending);
          assert.deepEqual(await independent.evaluate(()=>fixture.sent),['另一条对话']);
          await independent.evaluate(()=>fixture.finish());
        }finally{await independent.close()}
      }
      // The next server snapshot supplies one completed turn directly after
      // the pre-click tail. Recovery must never replay either rejected key.
      await p.addInitScript(text=>document.addEventListener('DOMContentLoaded',()=>{
        append('user',text);append('assistant','本次回答结束');
      },{once:true}),text);
      await p.reload();await require('./enter.cjs')(entry);
      await p.waitForTimeout(350);
      assert.equal(await d.inputValue(),'保留乙稿');assert.deepEqual(await sent(),[]);
      if(mode==='changed-id'){
        await r.locator('.flight-review').filter({hasText:/解除占用|Unlock/}).click();
        await p.waitForTimeout(180);assert.deepEqual(await sent(),[]);
      }
      await d.press('Enter');await wait(()=>fixture.pending);
      assert.deepEqual(await sent(),['保留乙稿']);
    }finally{if(!owner.isClosed())await owner.close()}
  });
  for(const exit of ['immediate','close','leave','navigate'])check('I126-waiting-'+exit,async({p,d,open,sent,wait})=>{
    await open();const owner=await p.context().newPage();
    try{
      await owner.goto(p.url());const other=owner.locator('#turndeck-root');
      await require('./enter.cjs')(other.locator('.entry'));
      await d.fill('乙稿');
      await owner.evaluate(immediate=>{
        // The site accepted a question before mounting its stop control or response.
        document.querySelector('form').onsubmit=e=>{
          e.preventDefault();
          const text=readText();fixture.sent.push(text);editor.replaceChildren();send.disabled=true;
          if(immediate)append('user',text);else setTimeout(()=>append('user',text),150);
        };
      },exit==='immediate');
      await other.locator('textarea').first().fill('甲在等首字');
      await other.locator('textarea').first().press('Enter');
      await owner.waitForFunction(()=>fixture.sent.length===1);
      await owner.waitForFunction(()=>list.lastElementChild.textContent.includes('甲在等首字'));
      const prompt=await owner.evaluate(()=>list.lastElementChild.outerHTML);
      if(exit!=='immediate')await owner.waitForTimeout(420);
      if(exit==='close'||exit==='immediate')await owner.close();
      else if(exit==='leave')await require('./enter.cjs').leave(other);
      else await owner.evaluate(()=>{history.pushState({},'','/c/other-project-123');fixture.loadThread()});
      await p.waitForTimeout(500);await d.press('Enter');await p.waitForTimeout(650);
      assert.deepEqual(await sent(),[],'The pending prompt has no verified reply');
      assert.equal(await d.inputValue(),'乙稿');
      if(exit==='immediate'){
        // Identical text in another turn is not the previous submission.
        await p.evaluate(()=>{
          const question=append('user','甲在等首字'),answer=append('assistant','其他回答');
          question.parentElement.dataset.messageId='different-prompt';
          question.closest('section').dataset.turnId='different-turn';
          list.prepend(question.closest('section'),answer.closest('section'));
        });
        await p.waitForTimeout(300);await d.press('Enter');await p.waitForTimeout(450);
        assert.deepEqual(await sent(),[],'An unrelated answer must never release this prompt');
        await p.evaluate(html=>{
          const copy=document.createElement('template');copy.innerHTML=html;
          list.querySelector('[data-message-id="different-prompt"]').dataset.messageId=
            copy.content.querySelector('[data-message-id]').dataset.messageId;
        },prompt);
        await p.waitForTimeout(300);await d.press('Enter');await p.waitForTimeout(450);
        assert.deepEqual(await sent(),[],'An ID reused before the original tail cannot confirm delivery');
        await p.evaluate(()=>{list.firstElementChild.remove();list.firstElementChild.remove()});
      }
      await p.evaluate(saved=>{
        list.insertAdjacentHTML('beforeend',saved);append('assistant','完成');
      },prompt);
      await p.waitForTimeout(450);assert.deepEqual(await sent(),[]);
      await d.press('Enter');await wait(()=>fixture.pending);
      assert.deepEqual(await sent(),['乙稿']);
    }finally{if(!owner.isClosed())await owner.close()}
  });
  for(const exit of ['close','navigate','history'])check('I126-owner-'+exit,async({p,d,open,sent,wait})=>{
    await open();const owner=await p.context().newPage();
    const worker=p.context().serviceWorkers()[0];
    const markers=()=>worker.evaluate(async()=>(await chrome.storage.session.getKeys()).filter(k=>k.startsWith('flight.')));
    const prior=await markers();
    try{
      await owner.goto(p.url());const r=owner.locator('#turndeck-root');
      await require('./enter.cjs')(r.locator('.entry'));
      await d.fill('乙稿');await r.locator('textarea').first().fill('甲在生成');
      await r.locator('textarea').first().press('Enter');await owner.waitForFunction(()=>fixture.pending);
      await d.press('Enter');await p.waitForTimeout(300);assert.deepEqual(await sent(),[]);
      const pair=await owner.evaluate(()=>[...document.querySelectorAll('#thread-list > section')].slice(-2).map(n=>n.outerHTML));
      if(exit!=='navigate')await owner.close();
      else await owner.evaluate(()=>{history.pushState({},'','/c/other-project-123');fixture.loadThread()});
      await p.waitForTimeout(900);await d.press('Enter');await p.waitForTimeout(850);
      assert.deepEqual(await sent(),[],'No end signal for the first question');
      assert.equal(await d.inputValue(),'乙稿');
      // Other scenarios intentionally leave unresolved reservations.
      const added=(await markers()).filter(key=>!prior.includes(key));
      assert.equal(added.length,1);
      const other=await p.context().newPage();
      try{
        await other.goto(p.url()+'-separate');
        const ui=other.locator('#turndeck-root');
        await require('./enter.cjs')(ui.locator('.entry'));
        await ui.locator('textarea').first().fill('独立会话');
        await ui.locator('textarea').first().press('Enter');await other.waitForFunction(()=>fixture.pending);
        await other.evaluate(()=>fixture.finish());
      }finally{await other.close()}
      assert.deepEqual(await sent(),[]);
      // Only a matching completed turn permits another manual send.
      await p.evaluate(parts=>{
        const list=document.querySelector('#thread-list');
        list.insertAdjacentHTML('beforeend',parts.join(''));
        const body=list.lastElementChild.querySelector('.markdown');
        body.classList.remove('result-streaming');body.textContent='完成';
      },pair);
      if(exit==='history')await p.evaluate(async()=>{
        append('user','丙');append('assistant','已结束');
        // Activation, network recovery and a later turn can land on top of
        // the same receipt. No further user action should be necessary.
        for(const type of ['online','pageshow','online']){
          window.dispatchEvent(new Event(type));
          await new Promise(ok=>requestAnimationFrame(()=>ok()));
        }
      });
      await p.waitForFunction(()=>!document.querySelector('#turndeck-root').shadowRoot.querySelector('.flight-review'));
      for(let i=0;i<60&&(await markers()).includes(added[0]);i++)await p.waitForTimeout(50);
      assert.ok(!(await markers()).includes(added[0]),'No passive receipt');
      assert.deepEqual(await sent(),[]);
      await d.press('Enter');await wait(()=>fixture.pending);
      assert.deepEqual(await sent(),['乙稿']);
    }finally{if(!owner.isClosed())await owner.close()}
  });
  check('I127-unexpected-file',async({p,r,d,open,sent,wait})=>{
    await open();await p.evaluate(()=>{
      const f=document.querySelector('form'),submit=f.onsubmit;
      f.onsubmit=e=>{
        submit(e);
        const chip=document.createElement('div');chip.dataset.fileName='extra.txt';chip.textContent='extra.txt';
        [...document.querySelectorAll('[data-message-author-role=user]')].at(-1).append(chip);
        fixture.finish();
      };
    });
    const text='这一稿只有文字';await d.fill(text);await d.press('Enter');
    await wait(()=>!!document.querySelector('[data-file-name="extra.txt"]'));
    await p.waitForTimeout(1300);
    assert.deepEqual(await sent(),[text]);
    assert.ok(await d.evaluateAll((ns,text)=>ns.some(n=>n.readOnly&&n.value===text),text),'Keep the original for review');
    assert.ok(await r.locator('.original-note:visible,.check-delivery:visible').count());
  });
  const undo=process.platform==='darwin'?'Meta':'Control';
  const paste=field=>field.evaluate(n=>{
    n.focus();const data=new DataTransfer();
    data.items.add(new File(['proof'],'proof.txt',{type:'text/plain'}));
    data.setData('text/plain','说明');
    n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  for(const file of [true,false])check(file?'I128-switch-file':'I129-switch-undo',async({p,r,d,open,entry})=>{
    await open();await p.evaluate(()=>fixture.loadThread());
    await d.fill('旧文');await p.waitForTimeout(1100);
    if(file)await paste(d);else await p.keyboard.type('ABC');
    const url=p.url();await p.waitForTimeout(600);
    for(const path of ['/c/switch-away-'+Number(file),url]){
      await p.evaluate(path=>{history.pushState({},'',path);fixture.loadThread()},path);
      await p.waitForTimeout(750);await require('./enter.cjs')(entry);
      await p.waitForTimeout(300);
      if(path!==url)assert.equal(await d.inputValue(),'');
    }
    assert.equal(await d.inputValue(),file?'旧文说明':'旧文ABC');
    if(file){
      const name=r.locator('.draft-file .file-name');
      assert.equal(await name.textContent(),'proof.txt');
      assert.equal(await name.getAttribute('title'),'proof.txt');
      assert.ok(await name.isVisible());
      assert.ok(await r.locator('.send').isEnabled());
    }else{
      await d.focus();await p.keyboard.press(undo+'+z');assert.equal(await d.inputValue(),'旧文');
      await p.keyboard.press(undo+'+Shift+z');assert.equal(await d.inputValue(),'旧文ABC');
    }
  });
  check('I130-mixed-undo',async({p,r,d,open})=>{
    await open();await d.fill('旧文');await d.selectText();await paste(d);
    const files=r.locator('.draft-file');
    assert.equal(await d.inputValue(),'说明');assert.equal(await files.count(),1);
    await p.keyboard.press(undo+'+z');assert.equal(await d.inputValue(),'旧文');assert.equal(await files.count(),0);
    await p.keyboard.press(undo+'+Shift+z');assert.equal(await d.inputValue(),'说明');assert.equal(await files.count(),1);
  });
  check('I129-command-selection',async({p,d,open,sent})=>{
    await open();await d.fill('开头甲乙丙结尾');
    await d.evaluate(n=>{n.focus();n.setSelectionRange(2,5,'backward')});
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await d.evaluate(()=>document.execCommand('insertText',false,'替换\n第二行'));
    assert.equal(await d.inputValue(),'开头替换\n第二行结尾');
    await p.keyboard.press(undo+'+z');
    assert.deepEqual(await d.evaluate(n=>[n.value,n.selectionStart,n.selectionEnd,n.selectionDirection]),['开头甲乙丙结尾',2,5,'backward']);
    await p.keyboard.press(undo+'+Shift+z');
    assert.deepEqual(await d.evaluate(n=>[n.value,n.selectionStart,n.selectionEnd]),['开头替换\n第二行结尾',8,8]);
    assert.deepEqual(await sent(),[]);
  });
  check('I131-command-caret',async({p,d,r,open,sent})=>{
    await open();
    await p.setViewportSize({width:615,height:1050});
    await r.locator('.pencil').waitFor();
    if(!await d.isVisible())await r.locator('.pencil').click();
    const old='起始\n'+'后文\n'.repeat(55)+'结尾',text='新内容\n'.repeat(50);
    await d.fill(old);
    const at=await p.locator('[data-td-scroll]').evaluate(n=>{n.scrollTop=250;return n.scrollTop});
    const inserted=await d.evaluate((n,text)=>{
      n.focus();n.setSelectionRange(3,3);n.scrollTop=0;
      // Chromium may emit only input, once for each fragment of the
      // same replacement. The installed value is already complete.
      return document.execCommand('insertText',false,text);
    },text);
    assert.ok(inserted);
    const verify=async()=>{
      await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const state=await d.evaluate(n=>{
        const css=getComputedStyle(n),line=parseFloat(css.lineHeight);
        const y=parseFloat(css.paddingTop)+(n.value.slice(0,n.selectionEnd).split('\n').length-1)*line-n.scrollTop;
        return {y,line,height:n.clientHeight,index:n.selectionEnd,focused:n.matches(':focus')};
      });
      assert.ok(state.y>=-1&&state.y+state.line<=state.height+1,JSON.stringify(state));
      assert.equal(state.index,3+text.length);assert.ok(state.focused);
      assert.equal(await d.inputValue(),old.slice(0,3)+text+old.slice(3));
      assert.equal(await p.locator('[data-td-scroll]').evaluate(n=>n.scrollTop),at);
    };
    await verify();await p.keyboard.press(undo+'+z');
    assert.equal(await d.inputValue(),old);
    assert.deepEqual(await d.evaluate(n=>[n.selectionStart,n.selectionEnd]),[3,3]);
    await p.keyboard.press(undo+'+Shift+z');await verify();
    await p.keyboard.insertText('X');
    assert.equal(await d.inputValue(),old.slice(0,3)+text+'X'+old.slice(3));
    assert.deepEqual(await sent(),[]);
  });
  for(const redo of [false,true])check(redo?'I132-redo-caret':'I131-insert-caret',async({p,d,open})=>{
    await open();await d.fill(redo?'旧文':'起始\n'+'后文\n'.repeat(55)+'结尾');
    if(redo)await d.selectText();else await d.evaluate(n=>{n.setSelectionRange(3,3);n.scrollTop=0});
    const text='新内容\n'.repeat(redo?100:50);await p.keyboard.insertText(text);
    if(redo){
      await p.keyboard.press(undo+'+z');assert.equal(await d.inputValue(),'旧文');
      await p.keyboard.press(undo+'+Shift+z');
    }
    await p.waitForTimeout(350);
    // Short unwrapped lines, fixed viewport. Check before a key could reveal it.
    const view=await d.evaluate(n=>{
      const style=getComputedStyle(n),line=parseFloat(style.lineHeight);
      const y=parseFloat(style.paddingTop)+line*(n.value.slice(0,n.selectionEnd).split('\n').length-1)-n.scrollTop;
      return {y,line,height:n.clientHeight,index:n.selectionEnd};
    });
    assert.equal(view.index,text.length+(redo?0:3));
    assert.ok(view.y>=-1&&view.y+view.line<=view.height+1,JSON.stringify(view));
  });
  check('I133-source-switch',async({p,r,d,entry,sent})=>{
    await p.goto('https://chatgpt.com/c/td-passages-133');
    await p.evaluate(()=>{
      list.querySelector('.whitespace-pre-wrap').textContent='柳梢 柳梢';
      list.querySelector('.markdown').innerHTML='<p>松影 松影 松<b>影</b></p>'+
        '<p>隔</p><p>断</p><table><tr><td>网</td><td>格</td></tr></table><p>硬<br>换</p>';
    });
    await require('./enter.cjs')(entry);
    await r.locator('.turn').last().click();
    await d.fill('第一稿保留');await r.locator('[data-td-add]').click();await d.last().fill('第二稿保留');
    await r.locator('.more').click();await r.locator('.search-action').click();
    const q=r.locator('.search input'),count=r.locator('.passages output');
    const checkText=async()=>{
      for(const word of ['隔断','网格','硬换']){
        await q.fill(word);assert.equal(await count.count(),0,word);
      }
      await q.fill('柳梢');assert.equal(await count.innerText(),'– / 2');
      await q.fill('松影');assert.equal(await count.innerText(),'– / 3');
    };
    await checkText();
    await p.evaluate(()=>{fixture.first=[...list.children].slice(0,2);for(const el of fixture.first)el.remove()});
    const first=r.locator('[data-saved-prompt="message-1"]');
    await first.waitFor();await first.click();await r.locator('.saved-answer p').first().waitFor();
    await p.setViewportSize({width:660,height:820});
    await r.locator('aside').waitFor({state:'hidden'});
    await r.getByRole('button',{name:/选择问题|Choose a question/}).click();
    await q.fill('松影');await q.press('Enter');
    await r.locator('aside').waitFor({state:'hidden',timeout:2000});
    await r.getByRole('button',{name:/选择问题|Choose a question/}).click();
    await r.locator('.turn').last().click();
    await r.locator('aside').waitFor({state:'hidden'});
    await r.getByRole('button',{name:/选择问题|Choose a question/}).click();
    await q.fill('柳梢');await q.press('Enter');
    await r.locator('aside').waitFor({timeout:2000});
    await first.locator('mark.current').waitFor({timeout:2000});
    await p.setViewportSize({width:1280,height:840});
    await q.waitFor();
    await checkText();await q.fill('柳梢');await q.press('Enter');await q.press('Enter');
    await first.locator('mark.current').waitFor();
    assert.equal(await count.innerText(),'2 / 2');
    await q.fill('松影');await q.press('Shift+Enter');
    assert.equal(await count.innerText(),'3 / 3');
    const hit=()=>p.evaluate(()=>{
      const range=CSS.highlights.get('turndeck-passage')?.values().next().value;
      return range&&[range.toString(),range.startOffset,range.endContainer.parentElement.localName];
    });
    assert.deepEqual(await hit(),['松影',6,'b']);
    await d.last().focus();
    await p.evaluate(()=>{
      fixture.first[0].dataset.turnId='new-wrapper';
      list.prepend(...fixture.first);
    });
    await r.locator('.saved-answer').waitFor({state:'hidden'});
    await p.locator('[data-td-answer] [data-message-id="message-2"]').waitFor();
    await p.waitForFunction(()=>CSS.highlights.get('turndeck-passage')?.values().next().value?.startContainer.getRootNode()===document);
    assert.deepEqual(await hit(),['松影',6,'b']);
    assert.equal(await count.innerText(),'3 / 3');
    assert.ok(await d.last().evaluate(el=>el.getRootNode().activeElement===el));
    await p.keyboard.insertText('续');assert.deepEqual(await d.evaluateAll(es=>es.map(e=>e.value)),['第一稿保留','第二稿保留续']);
    await q.press('Shift+Enter');assert.deepEqual(await hit(),['松影',3,'p']);
    await p.evaluate(()=>{list.querySelector('.markdown').parentElement.dataset.messageId='revised-2'});
    await p.waitForFunction(()=>document.querySelector('#turndeck-root').shadowRoot.querySelector('.passages output')?.textContent==='– / 3');
    assert.equal(await hit(),undefined);assert.deepEqual(await sent(),[]);
  });
  for(const hidden of [false,true])check(hidden?'I133-details':'I133-wide',async({p,r,open})=>{
    await open();await p.evaluate(hidden=>{
      const hit='<span id="needle">查找标识</span>';
      document.querySelector('.markdown').innerHTML=hidden?
        '<details><summary>详情</summary><p>'+hit+'</p></details>':
        '<pre style="width:300px;overflow:auto;white-space:pre">'+'x'.repeat(260)+hit+'</pre>';
    },hidden);
    await p.waitForTimeout(350);await r.locator('.more').click();await r.locator('.search-action').click();
    const q=r.locator('.search input');await q.fill('查找标识');await p.waitForTimeout(250);
    const hit=p.locator('#needle');
    const visible=()=>hit.evaluate(n=>new Promise(resolve=>{
      const observer=new IntersectionObserver(([e])=>{observer.disconnect();resolve(e.intersectionRatio>0.95)});
      observer.observe(n);
    }));
    assert.equal(await visible(),false);
    await q.press('Enter');await p.waitForTimeout(450);
    assert.match(await r.locator('.passages output').innerText(),/1\s*\/\s*1/);
    assert.equal(await visible(),true);
  });
  check('I137-release-notice',async({p,r,d,open,sent,wait})=>{
    await open();const owner=await p.context().newPage();
    try{
      await owner.goto(p.url());const other=owner.locator('#turndeck-root');
      await require('./enter.cjs')(other.locator('.entry'));
      await d.fill('乙稿');await other.locator('textarea').first().fill('甲稿');
      await other.locator('textarea').first().press('Enter');await owner.waitForFunction(()=>fixture.pending);
      await d.press('Enter');await p.waitForTimeout(300);assert.deepEqual(await sent(),[]);
      await owner.evaluate(()=>fixture.finish());await p.waitForTimeout(400);
      assert.deepEqual(await sent(),[]);await d.press('Enter');await wait(()=>fixture.pending);
      assert.deepEqual(await sent(),['乙稿']);
      await p.waitForTimeout(250);
      const notices=await r.locator('.status,.composer-note,.check-delivery').allTextContents();
      assert.doesNotMatch(notices.join(' '),/另一页正在发送或生成|Another tab is busy/);
    }finally{await owner.close()}
  });
  check('I136-option-return-selection',async({p,d,r,open,sent})=>{
    await require('./mac-input.cjs')(p);await open();
    await d.fill('单独保留');await r.locator('[data-td-add]').click();
    const edit=d.last();
    await edit.fill('甲替换乙');await edit.evaluate(n=>n.setSelectionRange(1,3,'backward'));
    await p.keyboard.press('Alt+Enter');
    const state=()=>edit.evaluate(n=>[n.value,n.selectionStart,n.selectionEnd]);
    assert.deepEqual(await state(),['甲\n乙',2,2]);
    await p.keyboard.press(undo+'+z');assert.deepEqual(await state(),['甲替换乙',1,3]);
    await p.keyboard.press(undo+'+Shift+z');assert.deepEqual(await state(),['甲\n乙',2,2]);
    await p.keyboard.press('Shift+Enter');assert.deepEqual(await state(),['甲\n\n乙',3,3]);
    assert.equal(await d.first().inputValue(),'单独保留');assert.deepEqual(await sent(),[]);
  });
  check('I136-modified-return',async({p,d,open,sent})=>{
    await open();await d.fill('保留组合键');
    for(const key of ['Alt+Enter','Control+Enter','Meta+Enter','Shift+Enter']){
      await d.press(key);await p.waitForTimeout(80);
      assert.deepEqual(await sent(),[],key);
    }
    assert.match(await d.inputValue(),/\n/);
    await d.evaluate(n=>n.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true})));
    assert.deepEqual(await sent(),[]);
  });
  for(const native of [false,true])check(native?'I135-native-local-copy':'I135-local-copy',async({p,d,r,open})=>{
    await open();
    const ctx=p.context(),worker=ctx.serviceWorkers()[0],sibling=await ctx.newPage(),other=await ctx.newPage();
    const prefix=native?'NATIVE-':'LOCAL-';
    const copies=()=>worker.evaluate(async prefix=>Object.values(await chrome.storage.local.get(null))
      .flatMap(x=>x.items||[]).filter(v=>v.startsWith(prefix)).sort(),prefix);
    const expectCopies=async wanted=>{
      for(let i=0;i<30&&JSON.stringify(await copies())!==JSON.stringify(wanted);i++)await p.waitForTimeout(50);
      assert.deepEqual(await copies(),wanted);
    };
    try{
      const url=p.url();
      await d.fill(prefix+'A');
      const edit=async (page,url,text)=>{
        await page.goto(url);const ui=page.locator('#turndeck-root');
        await require('./enter.cjs')(ui.locator('.entry'));
        await ui.locator('textarea').first().fill(text);
        return ui.locator('textarea').first();
      };
      const live=await edit(sibling,url,prefix+'B');
      await edit(other,url+'-other',prefix+'C');
      const saved=[prefix+'A',prefix+'B',prefix+'C'];
      await expectCopies(saved);
      await p.bringToFront();
      const dialog=async (match,page=p)=>{
        await page.evaluate(match=>{
          const row=document.createElement('div');
          row.dataset.sidebarArchiveChatgptId=location.pathname.slice(3);
          const link=document.createElement('a');
          link.href=location.pathname;link.ariaCurrent='page';link.textContent='我的测试';
          row.append(link);document.body.append(row);
          const dlg=document.createElement('div');dlg.setAttribute('role','dialog');dlg.ariaModal='true';
          dlg.style.cssText='position:fixed;left:40%;top:30%;z-index:2147483647;background:white';
          dlg.textContent='删除聊天？这将永久删除“'+(match?'我的测试':'别的对话')+'”。';
          const btn=document.createElement('button');btn.textContent='删除聊天';dlg.append(btn);document.body.append(dlg);
          btn.onclick=()=>{dlg.remove();row.remove();history.pushState({},'','/');document.body.append(document.createElement('div'))};
        },match);
        await page.getByRole('button',{name:'删除聊天',exact:true}).click();
      };
      const clear=r.locator('.local-copy button').first();
      await dialog(false);await p.waitForTimeout(300);
      assert.equal(await clear.count(),0);await expectCopies(saved);
      if(native){
        // A new native-only view may clear this chat after confirmation,
        // without claiming any editor from either remaining tab.
        await worker.evaluate(()=>chrome.storage.local.set({split:false}));
        const view=await ctx.newPage();
        try{
          await view.goto(url);await view.locator('#turndeck-root .entry').waitFor();
          assert.equal(await view.locator('#turndeck-root textarea:visible').count(),0);
          await dialog(true,view);
          const ask=view.locator('#turndeck-root .local-copy button').first();
          await ask.waitFor();await expectCopies(saved);
          view.once('dialog',dlg=>dlg.accept());await ask.click();
          await expectCopies([prefix+'C']);
          assert.equal(await live.inputValue(),prefix+'B');
        }finally{await view.close();await worker.evaluate(()=>chrome.storage.local.set({split:true}))}
        return;
      }
      await p.goto(url);await require('./enter.cjs')(r.locator('.entry'));
      await dialog(true);
      await clear.waitFor({state:'visible'});await expectCopies(saved);
      await clear.evaluate(el=>el.click());await expectCopies(saved);
      p.once('dialog',dlg=>dlg.dismiss());await clear.click();await expectCopies(saved);
      p.once('dialog',dlg=>dlg.accept());await clear.click();
      await expectCopies([prefix+'C']);
      await r.locator('.local-copy [role=status]').filter({hasText:'已清除'}).waitFor();
      assert.equal(await live.inputValue(),prefix+'B');
      await live.fill(prefix+'NEW');await sibling.waitForTimeout(420);
      await expectCopies([prefix+'C']);
      await sibling.reload();await require('./enter.cjs')(sibling.locator('#turndeck-root .entry'));
      assert.equal(await live.inputValue(),'');await expectCopies([prefix+'C']);
    }finally{await sibling.close();await other.close()}
  });
  check('I135-confirmed-removal',async({p,d,open,wait})=>{
    await open();
    const owner=p.url().split('/').pop(),ctx=p.context(),worker=ctx.serviceWorkers()[0];
    const other=await ctx.newPage(),third=await ctx.newPage();
    try{
      await other.goto(p.url());const ui=other.locator('#turndeck-root');
      await require('./enter.cjs')(ui.locator('.entry'));
      await ui.locator('textarea').first().fill('ERASE-SIBLING');
      await d.fill('ERASE-CURRENT');
      await third.goto(p.url()+'-untouched');
      const t=third.locator('#turndeck-root');await require('./enter.cjs')(t.locator('.entry'));
      await t.locator('textarea').first().fill('KEEP-OTHER');
      const stillHere=()=>worker.evaluate(async()=>Object.values(await chrome.storage.local.get(null))
        .some(x=>(x.items||[]).includes('KEEP-OTHER')));
      for(let i=0;i<25&&!await stillHere();i++)await p.waitForTimeout(80);
      assert.ok(await stillHere());
      const copies=()=>worker.evaluate(async()=>Object.values(await chrome.storage.local.get(null))
        .flatMap(x=>x.items||[]).filter(s=>s.startsWith('ERASE-')).sort());
      await p.evaluate(id=>{
        const dialog=document.createElement('div');
        dialog.setAttribute('role','dialog');dialog.dataset.conversationId=id;
        dialog.style.cssText='position:fixed;left:40%;top:30%;z-index:2147483647';
        dialog.innerHTML='<button data-testid="delete-conversation-confirm-button">Test delete</button>';
        document.body.append(dialog);
        fixture.receipt=(id,ok)=>{
          const result=document.createElement('div');result.setAttribute('role','status');
          if(ok)result.dataset.deletedConversationId=id;
          result.innerText=ok?'done':'failed';document.body.append(result);
        };
      },owner);
      await p.locator('[data-testid=delete-conversation-confirm-button]').click();
      await p.evaluate(id=>{fixture.receipt('other',true);fixture.receipt(id,false)},owner);
      assert.deepEqual(await copies(),['ERASE-CURRENT','ERASE-SIBLING']);
      // Another tab can move to a sibling chat before the receipt. Its
      // cached drafts must not resurrect on a same-document history trip.
      const visit=async id=>{
        await other.evaluate(id=>{history.pushState({},'', '/c/'+id);fixture.loadThread()},id);
        await other.waitForTimeout(240);
        await require('./enter.cjs')(ui.locator('.entry'));
      };
      await visit(owner+'-away');
      await ui.locator('.draft textarea').first().fill('KEEP-AWAY');
      await p.evaluate(id=>fixture.receipt(id,true),owner);
      for(let i=0;i<25&&(await copies()).length;i++)await p.waitForTimeout(80);
      assert.deepEqual(await copies(),[]);
      await other.waitForTimeout(200);
      assert.equal(await ui.locator('.draft textarea').first().inputValue(),'KEEP-AWAY');
      await visit(owner);
      assert.ok(!(await ui.locator('.draft textarea').evaluateAll(ns=>ns.some(n=>n.value==='ERASE-SIBLING'))),
        'Deleted draft came back from the other tab’s in-memory cache');
      await other.reload();await p.waitForTimeout(250);assert.deepEqual(await copies(),[]);assert.ok(await stillHere());
    }finally{await third.close();await other.close()}
  });
  for(const clear of [false,true])check('I134-duplicates-'+(clear?'ambiguous':'identified'),async({p,d,r,open,sent,wait})=>{
    await open();
    await p.evaluate(clear=>{
      const form=document.querySelector('form'),file=document.createElement('input');
      file.type='file';file.multiple=true;form.append(file);
      file.onchange=()=>{
        for(const f of file.files){
          const chip=document.createElement('span');
          Object.assign(chip.dataset,{composerAttachment:'',status:'ready',fileName:f.name});
          chip.textContent=f.name;form.append(chip);
        }
        if(clear)file.value='';
      };
      form.addEventListener('submit',()=>{fixture.bytes=Promise.all([...file.files].map(f=>f.text()))},true);
    },clear);
    await d.fill('原文');
    const choice=p.waitForEvent('filechooser');await r.locator('.attach').click();
    await (await choice).setFiles(['left','right'].map(s=>({name:'image.png',mimeType:'image/png',buffer:Buffer.from(s)})));
    await d.press('Enter');
    if(clear){
      await p.waitForTimeout(550);assert.deepEqual(await sent(),[]);
      assert.equal(await d.inputValue(),'原文');assert.equal(await r.locator('.draft-file').count(),2);
      await p.evaluate(()=>document.querySelectorAll('[data-composer-attachment]').forEach(n=>n.remove()));
      await r.locator('.send:enabled').waitFor();assert.deepEqual(await sent(),[]);
    }else{
      await wait(()=>fixture.sent.length===1);
      assert.deepEqual(await p.evaluate(()=>fixture.bytes),['left','right']);assert.deepEqual(await sent(),['原文']);
    }
  });
};
