'use strict';
const assert=require('node:assert/strict');
const settle=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
module.exports=check=>{
  // Simulate a platform delivering an unflagged key before compositionend.
  // Playwright sends the actual trusted key. No OS input method is assumed.
  for(const key of ['Enter','Escape'])check('I147-composing-'+key,async({p,d,open,sent,wait})=>{
    await open();await d.fill('正在选词');
    await d.dispatchEvent('compositionstart',{bubbles:true});
    await p.keyboard.press(key);await settle(p);
    assert.deepEqual(await sent(),[]);assert.ok(await d.isVisible());
    assert.equal(await d.inputValue(),'正在选词');
    await d.dispatchEvent('compositionend',{bubbles:true});
    await p.keyboard.press('Enter');await wait(()=>fixture.sent.length);
    assert.deepEqual(await sent(),['正在选词']);
  });
  check('I147-browser-composition',async({p,d,open,sent,wait})=>{
    await open();await d.fill('原文');await d.press('End');
    const session=await p.context().newCDPSession(p);
    await session.send('Input.imeSetComposition',{text:'xuan',selectionStart:4,selectionEnd:4});
    await session.send('Input.insertText',{text:'选'});await session.detach();
    assert.equal(await d.inputValue(),'原文选');assert.deepEqual(await sent(),[]);
    await d.press('Control+z');assert.equal(await d.inputValue(),'原文');
    await d.press('Enter');await wait(()=>fixture.sent.length);
    assert.deepEqual(await sent(),['原文']);
  });
  check('I147-interrupted',async({p,d,open,sent,wait})=>{
    await open();await d.fill('中断后继续');
    await d.dispatchEvent('compositionstart');await d.blur();await d.focus();
    await p.keyboard.press('Enter');await wait(()=>fixture.sent.length);
    assert.deepEqual(await sent(),['中断后继续']);
  });
  for(const event of ['visibilitychange','focus'])check('I148-restore-'+event,async({p,d,r,open,sent})=>{
    await open('/uc/recover-'+event);await d.fill('保留草稿');await settle(p);
    const toggle=async value=>{
      await p.evaluate(({event,value})=>{
        editor.value=value;
        (event==='focus'?window:document).dispatchEvent(new Event(event));
      },{event,value});await settle(p);
    };
    await toggle('原生恢复');assert.ok(await r.locator('.send').isDisabled());
    await d.press('Enter');assert.equal(await p.evaluate(()=>editor.value),'原生恢复');
    await toggle('');assert.ok(await r.locator('.send').isEnabled());
    assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
  });
  for(const mode of ['bounce','body','gap'])check('I149-'+mode,async({p,r,d,open,sent})=>{
    await open();await r.locator('.turn').first().click();
    await d.fill('甲乙丙丁');await d.evaluate(n=>n.setSelectionRange(1,3,'backward'));
    await p.evaluate(mode=>{
      if(mode==='bounce'){
        const url=location.href;history.replaceState({},'','/c/loading');history.replaceState({},'',url);
      }else{
        const body=document.createElement('body');
        body.append(document.querySelector('main'));
        if(mode==='gap'){fixture.restore=()=>document.documentElement.append(body);document.body.remove()}
        else document.body.replaceWith(body);
      }
    },mode);
    if(mode==='gap'){await settle(p);await p.evaluate(()=>fixture.restore())}
    await settle(p);await settle(p);
    assert.ok(await d.isVisible());assert.equal(await r.count(),1);
    assert.equal(await r.locator('.turn').first().getAttribute('aria-current'),'true');
    assert.deepEqual(await d.evaluate(n=>[n.selectionStart,n.selectionEnd,n.selectionDirection]),[1,3,'backward']);
    await p.keyboard.insertText('续');assert.equal(await d.inputValue(),'甲续丁')
    await p.evaluate(()=>editor.setAttribute('aria-readonly','true'));await settle(p);
    assert.ok(await r.locator('.send').isDisabled());assert.deepEqual(await sent(),[]);
  });
  check('I149-no-steal',async({p,d,open,sent})=>{
    await open();await d.fill('不抢焦点');
    await p.evaluate(()=>{
      const body=document.createElement('body'),button=document.createElement('button');
      button.id='keep';body.append(button,document.querySelector('main'));
      document.body.replaceWith(body);button.focus();
    });await settle(p);await settle(p);
    assert.equal(await p.evaluate(()=>document.activeElement.id),'keep');
    assert.deepEqual(await sent(),[]);
  });
  check('I149-hidden-host',async({p,r,d,open,sent,entry})=>{
    await open();await d.fill('分栏未发');await d.evaluate(n=>n.setSelectionRange(1,3));
    const native=p.locator('#prompt-textarea');
    for(const [attr,value] of [['hidden',''],['aria-hidden','true'],['style','display:none'],['inert','']]){
      await r.evaluate((el,[k,v])=>el.setAttribute(k,v),[attr,value]);
      await settle(p);
      assert.equal(await p.locator('html[data-td-active],[data-td-hidden],[data-td-form]').count(),0,attr);
      assert.ok(await native.isVisible());await native.focus();assert.ok(await native.evaluate(n=>n===document.activeElement));
      if(attr==='inert')await native.pressSequentially('keep');
      await native.blur();
      await r.evaluate((el,k)=>el.removeAttribute(k),attr);
      if(attr==='inert'){
        await entry.waitFor();assert.equal(await native.innerText(),'keep');
        assert.ok(await d.isHidden());await entry.click();
      }
      await d.waitFor();assert.equal(await d.inputValue(),'分栏未发');
      assert.deepEqual(await d.evaluate(n=>[n.selectionStart,n.selectionEnd]),[1,3]);
    }
    await require('./enter.cjs').leave(r);
    assert.equal(await native.innerText(),'keep');assert.deepEqual(await sent(),[]);
  });
  for(const mode of ['removed','inert','hidden'])check('I149-native-'+mode,async({p,r,d,open,sent})=>{
    await open();await d.fill('只留本页');
    const result=await r.evaluate((host,mode)=>{
      const field=document.querySelector('#prompt-textarea'),form=field.closest('form');
      const question=document.querySelector('[data-td-hidden]');
      const usable=()=>[getComputedStyle(form).pointerEvents!=='none',
        field.checkVisibility({opacityProperty:true,visibilityProperty:true}),
        getComputedStyle(question).display!=='none'];
      const before=usable();
      if(mode==='removed')host.remove();else host[mode]=true;
      // Read in the same task, before a mutation observer or cleanup runs.
      return [before,usable()];
    },mode);
    assert.deepEqual(result,[[false,false,false],[true,true,true]]);
    await settle(p);
    await p.locator('#prompt-textarea').fill('原生继续使用');
    assert.deepEqual(await sent(),[]);
  });
  check('I149-pointer',async({p,r,d,open,sent,entry})=>{
    await open();await d.fill('留在分栏');
    await r.evaluate(n=>n.style.pointerEvents='none');await settle(p);
    const native=p.locator('#prompt-textarea');
    await native.click({timeout:1800});await p.keyboard.type('native');
    await r.evaluate(n=>n.style.removeProperty('pointer-events'));
    await entry.waitFor();await entry.click();await d.waitFor();
    assert.equal(await d.inputValue(),'留在分栏');
    await require('./enter.cjs').leave(r);
    assert.equal(await native.innerText(),'native');assert.deepEqual(await sent(),[]);
  });
  check('I149-dispose',async({p,r,d,open})=>{
    await open();await d.fill('退出');
    await r.evaluate(root=>root.remove());await settle(p);
    assert.equal(await r.count(),0);assert.ok(await p.locator('#prompt-textarea').isVisible());
  });
  check('I149-account',async({p,d,open,sent})=>{
    await open();await d.fill('仅属于甲');
    await p.evaluate(()=>{
      const next=document.createElement('body');next.append(document.querySelector('main'));
      document.documentElement.dataset.userId='another';document.body.replaceWith(next);
    });await settle(p);await settle(p);
    assert.equal(await d.evaluateAll(fields=>fields.some(f=>f.value.includes('仅属于甲'))),false);
    assert.deepEqual(await sent(),[]);
  });
};
