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
        await d.first().evaluate((n,text)=>{
          const data=new DataTransfer();data.items.add(new File(['sample'],'表.txt',{type:'text/plain'}));
          data.setData('text/plain',text);
          n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
        },text);
        assert.equal(await r.locator('.draft-file').count(),1);
        await p.keyboard.press('Control+z');assert.equal(await r.locator('.draft-file').count(),0);
        assert.equal(await d.last().inputValue(),'');
        await p.keyboard.press('Control+Shift+z');assert.equal(await r.locator('.draft-file').count(),1);
      }
      assert.deepEqual(await values(d),['只发甲',...rest,text]);
      assert.ok(await d.first().evaluate(n=>n.readOnly));
      assert.deepEqual(await sent(),[]);
      await p.evaluate(()=>fixture.confirm());await wait(()=>fixture.pending);
      await wait(()=>document.querySelector('#turndeck-root').shadowRoot.querySelector('textarea').value!=='只发甲');
      await p.keyboard.insertText('。');
      assert.deepEqual(await sent(),['只发甲']);
      assert.deepEqual(await values(d),[...rest,text+'。']);
      assert.equal(await r.locator('.draft-file').count(),mode==='paste'?1:0);
    });
  }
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
    await p.keyboard.press('Backspace');await p.keyboard.press('Control+z');
    assert.equal(await d.inputValue(),'提交快照');
    await p.keyboard.press('Shift+Enter');await p.keyboard.insertText('下一问');
    assert.deepEqual(await values(d),['提交快照','\n下一问']);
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
