// Signed-in shell structure, intercepted HTML only. No microphone, service
// requests, actual account markers or persisted user content.
module.exports=async(p,url,other,assert,eventually)=>{
  await p.goto(url);
  const ui=p.locator('#turndeck-root'),drafts=ui.locator('.draft textarea');
  await p.evaluate(()=>{
    const form=document.querySelector('form'),native=form.querySelector('[contenteditable]');
    form.dataset.threadFindComposer='';native.dataset.composerMarkdown='';
    native.innerHTML='<p data-empty-paragraph="true"><br></p>';
    form.parentElement.style.transform='translate3d(0,6px,0)';
    const menu=document.createElement('button');
    menu.type='button';menu.setAttribute('aria-haspopup','menu');menu.dataset.modelSelector='Model';
    menu.onclick=()=>requestAnimationFrame(()=>menu.ariaExpanded='true');form.append(menu);
    const list=document.querySelector('#thread-list');list.replaceChildren();
    fixture.addFile=(id,name,text='')=>{
      const row=document.createElement('div');row.dataset.turnTranscript='';
      row.innerHTML='<div data-transcript-key="user-media"><h4 data-conversation-role="user"></h4>'+
        '<div data-accepted-prompt-id="'+id+'"><div><button aria-busy="false" aria-label="'+name+'"></button><span>'+name+'</span></div>'+
        (text?'<div data-user-message-bubble><span class="whitespace-pre-wrap">'+text+'</span></div>':'')+
        '</div></div><div data-transcript-key="assistant"><div data-chatgpt-assistant-response><div data-dil-response>回答 '+id+'</div></div></div>';
      list.append(row);
    };
    fixture.addFile('A','a.txt');fixture.addFile('B','b.txt');
    const tray=document.createElement('div');tray.dataset.composerAttachments='';
    tray.dataset.visibleAttachments='';tray.append(document.createElement('div'));form.append(tray);
    const submit=form.querySelector('[type=submit]');
    fixture.picks=[];
    for(const [i,accept] of ['image/*','image/*,video/*','image/*',''].entries()){
      const input=document.createElement('input');input.type='file';input.multiple=true;
      if(!i)input.setAttribute('capture','');input.accept=accept;form.append(input);
      input.onchange=()=>{
        const name=input.files[0].name;fixture.picks.push(i);input.value='';
        const span=document.createElement('span');
        span.innerHTML='<span role="progressbar"></span><button type="button" aria-label="移除 '+name+'"></button>';
        tray.firstChild.append(span);submit.disabled=true;
        fixture.ready=()=>{
          const done=document.createElement('span');
          done.innerHTML='<span><button type="button" aria-label="'+name+'" aria-keyshortcuts="Alt+Enter"></button></span><button type="button" aria-label="移除 '+name+'"></button>';
          span.replaceWith(done);submit.disabled=false;
        };
      };
    }
    let committed='';
    native.oninput=()=>{setTimeout(()=>{
      native.querySelector('p')?.removeAttribute('data-empty-paragraph');
      committed=native.innerText.trim();
    },220)};
    form.onsubmit=ev=>{
      ev.preventDefault();fixture.sent.push(committed);
      native.replaceChildren();tray.firstChild.replaceChildren();submit.disabled=true;
      fixture.addFile('C','c.txt',committed);
    };
  });
  await require('./enter.cjs')(ui.locator('.entry'));
  await eventually(async()=>await ui.locator('.turn').count()===2,'File-only rows lost');
  assert.deepEqual(await ui.locator('.turn').allInnerTexts(),['a.txt','b.txt']);
  const setting=ui.locator('.settings'),target=p.locator('[data-model-selector]');
  await setting.click();await p.locator('[data-model-selector][aria-expanded=true]').waitFor();
  const a=await setting.boundingBox(),b=await target.boundingBox();
  assert.ok(Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2,'Native menu anchored offscreen');
  // The real shell can finish translating *after* the popover opens.
  await p.evaluate(()=>document.querySelector('form').parentElement.style.transform='translate3d(13px,31px,0)');
  await eventually(async()=>{
    const a=await setting.boundingBox(),b=await target.boundingBox();
    return a&&b&&Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2;
  },'Native menu drifted after shell translation');
  await target.evaluate(el=>el.ariaExpanded='false');
  await p.locator('[data-td-anchor]').waitFor({state:'detached'});
  await p.evaluate(()=>document.querySelector('form').parentElement.style.transform='translate3d(0,6px,0)');
  assert.ok(await target.evaluate(el=>!el.style.getPropertyValue('--td-x')&&!el.style.getPropertyValue('--td-y')));
  await drafts.first().fill('甲稿');await ui.locator('[data-td-add]').click();
  await drafts.last().fill('乙旧稿');
  await drafts.last().evaluate(el=>{
    el.setSelectionRange(1,2);
    const data=new DataTransfer();
    data.items.add(new File(['green'],'c.txt',{type:'text/plain'}));data.setData('text/plain','新');
    el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  });
  assert.equal(await drafts.last().inputValue(),'乙新稿');
  assert.equal(await ui.locator('.draft-file').count(),1);
  await drafts.last().press('Enter');await p.waitForFunction(()=>fixture.picks.length);
  await p.waitForTimeout(200);await p.evaluate(()=>fixture.ready());
  await eventually(async()=>await p.evaluate(()=>fixture.sent.length===1),'Missing mixed receipt');
  assert.deepEqual(await p.evaluate(()=>[fixture.sent,fixture.picks]),[['乙新稿'],[3]]);
  await eventually(async()=>await drafts.count()===1,'Did not reconcile exact material echo');
  assert.equal(await drafts.first().inputValue(),'甲稿');
  console.log('PASS · repeated transcript keys, file-only questions, menu origin, desktop picker, mixed paste and delayed text commit');
};
