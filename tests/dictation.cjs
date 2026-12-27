// A real pointer click on the website's button, synthetic transcription only.
// Run under the intercepted browser suite. No audio or microphone permission.
module.exports=async(p,url,other,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),inputs=root.locator('textarea'),a=inputs.first(),b=inputs.last();
  const values=()=>inputs.evaluateAll(ns=>ns.map(e=>e.value));
  await p.goto('https://chatgpt.com/uc/test-guest-reader');
  await p.evaluate(()=>{
    const form=document.querySelector('form'),field=form.querySelector('textarea');
    const add=(name,fn)=>{
      const btn=document.createElement('button');btn.type='button';btn.textContent=name;
      btn.setAttribute('data-'+name+'-dictation','');btn.onclick=fn;form.append(btn);return btn;
    };
    fixture.starts=0;
    const reset=()=>{start.disabled=false;form.querySelectorAll('button[data-cancel-dictation],button[data-submit-dictation],button[data-send-dictation]').forEach(b=>b.remove())};
    const start=add('start',ev=>{
      if(!ev.isTrusted)return;
      fixture.starts++;start.disabled=true;
      add('cancel',reset);
      add('submit',()=>{fixture.result=text=>{
        field.value=text;field.dispatchEvent(new InputEvent('input',{bubbles:true}));reset();
      }});
      add('send',()=>fixture.actions++);
    });
  });
  await require('./enter.cjs')(root.locator('.entry'));
  await a.fill('甲原文。');await root.locator('[data-td-add]').click();await b.fill('乙。');
  const start=async i=>{
    const slot=root.locator('.mic').nth(i);await slot.waitFor();
    await slot.scrollIntoViewIfNeeded();
    const box=await slot.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    await p.mouse.move(x,y);
    await p.locator('button[data-td-mic]:popover-open').waitFor();
    // A top-layer button can look correct but inherit an inert ancestor.
    // Verify the receiving element before spending the user's gesture.
    const hit=await p.evaluate(([x,y])=>!!document.elementFromPoint(x,y)?.closest('[data-td-mic]'),[x,y]);
    assert.ok(hit,'Pointer cannot reach the original microphone');
    await p.mouse.click(x,y);
    await root.locator('.voice .finish:enabled').waitFor();
    assert.equal(await root.locator('.send:enabled').count(),0);
  };
  await a.evaluate(n=>n.setSelectionRange(1,3,'backward'));
  await start(0);await root.locator('.voice .finish').click();
  await b.fill('乙正在编辑');await b.press('Enter');
  await p.evaluate(()=>fixture.result('新词'));
  await eventually(async()=>await a.inputValue()==='甲新词。','Transcript lost');
  assert.deepEqual(await values(),['甲新词。','乙正在编辑']);
  assert.ok(await b.evaluate(n=>n.getRootNode().activeElement===n));
  assert.equal(await p.locator('form textarea').inputValue(),'');
  await a.press((process.platform==='darwin'?'Meta':'Control')+'+z');
  assert.deepEqual(await values(),['甲原文。','乙正在编辑']);
  await start(1);await root.locator('.voice button').first().click();
  await root.locator('.voice').waitFor({state:'detached'});
  assert.deepEqual(await values(),['甲原文。','乙正在编辑']);
  await b.evaluate(n=>n.setSelectionRange(1,1));
  await start(1);await root.locator('.voice .finish').click();
  await p.evaluate(()=>fixture.result('稿'));
  await eventually(async()=>await b.inputValue()==='乙稿正在编辑','Second microphone lost');
  assert.deepEqual(await p.evaluate(()=>[fixture.starts,fixture.actions,fixture.sent]),[3,0,[]]);
  console.log('PASS · both native microphone slots, delayed result, selection, undo, cancellation, no voice send');
  await start(0);await root.locator('.voice .finish').click();
  await p.evaluate(()=>{
    const field=document.querySelector('form textarea');field.value='其他输入';
    field.dispatchEvent(new InputEvent('input',{bubbles:true}));fixture.result('来源不明');
  });
  await root.locator('.voice').waitFor({state:'detached'});
  assert.deepEqual(await values(),['甲原文。','乙稿正在编辑']);
  assert.equal(await p.locator('form textarea').inputValue(),'来源不明');
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  console.log('PASS · conflicting native edits remain in the original composer');

  await p.goto(url);await require('./enter.cjs')(root.locator('.entry'));
  for(const login of [false,true]){
    // Re-enter the slot after replacing the mock website control. A mouse
    // already parked at the same coordinates need not emit pointerenter.
    await p.mouse.move(2,2);
    if(login){
      await p.locator('button[data-dictation-button]').evaluate(n=>n.remove());
      await root.locator('.mic').last().waitFor({state:'hidden'});
    }
    await p.evaluate(login=>{
      const f=document.querySelector('form'),mic=document.createElement('button');
      mic.type='button';mic.dataset.dictationButton='idle';mic.textContent='听写';
      mic.onclick=()=>{if(mic.dataset.dictationButton==='idle')mic.dataset.dictationButton=login?'starting':'recording'};
      f.append(mic);
    },login);
    await a.fill('甲');
    if(!login)await root.locator('[data-td-add]').click();
    await b.fill('乙');
    const mic=root.locator('.mic:enabled').last();await mic.waitFor();
    const rect=await mic.boundingBox();await p.mouse.move(rect.x+17,rect.y+17);
    await p.locator('[data-td-mic]').waitFor();await p.mouse.click(rect.x+17,rect.y+17);
    const native=p.locator('button[data-dictation-button]');
    if(login){
      await root.locator('.voice').waitFor();
      await p.waitForTimeout(350);
      await native.evaluate(n=>n.dataset.dictationButton='dictating');
      await eventually(async()=>await root.locator('.voice').innerText()==='正在听写','Signed-in dictation closed the reader');
      await native.click();
    }else await p.locator('button[data-dictation-button=recording]').waitFor();
    assert.equal(await p.locator('[data-td-form]').count(),0);
    if(!login)await native.evaluate(n=>n.dataset.dictationButton='transcribing');
    await eventually(async()=>await root.locator('.voice').innerText()==='正在转写','Native recording state not reflected');
    await a.fill('甲继续');await p.evaluate(()=>{
      const e=document.querySelector('[contenteditable=true]');e.textContent='听写';
      e.dispatchEvent(new InputEvent('input',{bubbles:true}));
      document.querySelector('[data-dictation-button]').dataset.dictationButton='idle';
    });
    await eventually(async()=>await b.inputValue()==='乙听写','Missing desktop return');
    assert.deepEqual(await values(),['甲继续','乙听写']);
    assert.equal(await p.locator('#prompt-textarea').textContent(),'');
    assert.ok(await a.evaluate(n=>n.getRootNode().activeElement===n));
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  }
  console.log('PASS · simulated desktop recording stays visible and returns only to the initiating selection');
};
