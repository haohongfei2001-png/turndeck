// Check what the local form received. Never upload a real file.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),entry=root.locator('.entry'),inputs=root.locator('textarea');
  const sent=()=>p.evaluate(()=>fixture.sent),files=root.locator('.draft-file .file-name');
  const prepare=(multiple=true)=>p.evaluate(multiple=>{
    const form=document.querySelector('form'),picker=document.createElement('input'),normal=form.onsubmit;
    picker.type='file';picker.multiple=true;form.append(picker);
    if(multiple){
      picker.dataset.octaneNativeImagePickerSource='files';
      for(const source of ['photos','camera']){
        const input=picker.cloneNode(true);input.accept='image/*';
        input.dataset.octaneNativeImagePickerSource=source;form.append(input);
      }
    }
    fixture.uploads=[];fixture.actual=[];
    form.addEventListener('change',event=>{
      const picker=event.target;
      fixture.source=picker.dataset.octaneNativeImagePickerSource;
      fixture.uploads.push([...picker.files].map(f=>f.name));
      const items=[...picker.files].map(f=>{
        const el=document.createElement('div');el.dataset.composerAttachment='';el.dataset.status='uploading';
        el.dataset.fileName=f.name;el.textContent=f.name;form.append(el);return el;
      });
      fixture.ready=(mode='ready')=>{
        for(const el of items)el.dataset.status=mode;
        if(mode==='extra')form.append(items[0].cloneNode(true));
        if(mode==='mismatch')items[0].dataset.fileName='other.txt';
        if(mode==='missing')items.pop().remove();
        if(mode==='quote')form.insertAdjacentHTML('afterbegin','<div data-composer-quote>extra</div>');
        form.querySelector('button').disabled=false;
      };
    });
    form.onsubmit=event=>{
      const chips=[...form.querySelectorAll('[data-composer-attachment]')];
      const names=chips.map(n=>n.dataset.fileName);
      fixture.actual.push(names);
      const quote=form.querySelector('[data-testid="composer-quote"]');
      fixture.received=quote?.textContent;quote?.remove();
      chips.forEach(c=>c.remove());for(const input of form.querySelectorAll('input[type=file]'))input.value='';
      if(names.length&&!document.querySelector('#prompt-textarea').innerText.trim()){
        event.preventDefault();fixture.sent.push('');
        const msg=append('user','');
        for(const name of names){
          const chip=document.createElement('div');chip.dataset.fileName=name;msg.append(chip);
        }
        append('assistant','收到附件');return;
      }
      normal(event);
    };
  },multiple);
  const file=name=>({name,mimeType:'text/plain',buffer:Buffer.from('sample')});
  const attach=async names=>{
    const select=p.waitForEvent('filechooser');
    await root.locator('.attach').last().click();
    await (await select).setFiles(names.map(file));
  };
  const waiting=()=>root.locator('.cancel-upload').waitFor();
  const ready=mode=>p.evaluate(mode=>fixture.ready(mode),mode);
  await p.goto(url);await prepare();await entry.click();
  await inputs.first().fill('看图甲');
  for(const [name,event] of [['a.png','paste'],['b.png','drop']]){
    if(event==='drop'){await root.locator('[data-td-add]').click();await inputs.last().fill('看图乙')}
    await inputs.last().evaluate((el,[title,kind])=>{
      const data=new DataTransfer();
      data.items.add(new File(['fixture'],title,{type:'image/png'}));
      el.dispatchEvent(kind==='paste'?new ClipboardEvent('paste',{bubbles:true,clipboardData:data}):
        new DragEvent('drop',{bubbles:true,dataTransfer:data}));
    },[name,event]);
  }
  await root.locator('[data-td-add]').click();await inputs.last().fill('看文件丙');await attach(['c.txt']);
  assert.deepEqual(await files.allTextContents(),['a.png','b.png','c.txt']);
  const badges=root.locator('.draft-file small');
  const descriptions=['PNG · 7 B','PNG · 7 B','TXT · 6 B'];
  assert.deepEqual(await badges.allTextContents(),descriptions);
  await p.evaluate(()=>document.documentElement.lang='en-US');
  await eventually(async()=>await inputs.first().getAttribute('placeholder')==='Ask a follow-up…','File language change');
  assert.deepEqual(await badges.allTextContents(),descriptions,'Language changes must preserve file type and size');
  await p.evaluate(()=>document.documentElement.lang='zh-CN');
  await eventually(async()=>await inputs.first().getAttribute('placeholder')==='继续提问…','Restore file language');
  assert.deepEqual(await p.evaluate(()=>fixture.uploads),[]);
  await inputs.nth(1).press('Enter');await waiting();
  assert.equal(await badges.nth(1).textContent(),'上传中');
  await p.evaluate(()=>document.documentElement.lang='en-US');
  await eventually(async()=>await badges.nth(1).textContent()==='Uploading','Live upload state must survive a language change');
  assert.equal(await badges.first().textContent(),descriptions[0]);
  await p.evaluate(()=>document.documentElement.lang='zh-CN');
  await eventually(async()=>await badges.nth(1).textContent()==='上传中','Restore the current upload label');
  assert.equal(await p.evaluate(()=>fixture.source),'photos');
  await inputs.last().fill('丙还可以编辑');await inputs.last().press('Enter');
  assert.deepEqual(await sent(),[]);
  await ready();
  await eventually(async()=>(await sent()).length===1,'Single direct send from split');
  assert.equal(await entry.isVisible(),false);assert.deepEqual(await sent(),['看图乙']);
  assert.deepEqual(await p.evaluate(()=>[fixture.uploads,fixture.actual]),[[['b.png']],[['b.png']]]);
  assert.equal(await inputs.last().evaluate(n=>n===n.getRootNode().activeElement),true);
  await p.evaluate(()=>fixture.finish());
  await eventually(async()=>await inputs.count()===2,'Only confirmed owner should be removed');
  assert.deepEqual(await files.allTextContents(),['a.png','c.txt']);
  await p.reload();await prepare();await inputs.last().waitFor();
  assert.equal(await root.locator('.draft-file.missing').count(),2);
  assert.equal(await inputs.last().inputValue(),'丙还可以编辑');
  await inputs.first().press('Enter');assert.deepEqual(await sent(),[]);
  await root.locator('.draft-file button').first().click();
  await inputs.first().press('Enter');
  await eventually(async()=>(await sent()).length===1,'Explicit removal re-enables the draft');
  await p.evaluate(()=>fixture.finish());await eventually(async()=>await inputs.count()===1,'Owner not removed');
  await inputs.last().fill('');await attach(['a.txt','b.txt']);
  await root.locator('.send').last().click();await waiting();await ready();
  await eventually(async()=>(await sent()).length===2,'File-only submission');
  assert.equal(await p.evaluate(()=>fixture.source),'files');
  assert.deepEqual(await p.evaluate(()=>fixture.actual.at(-1)),['a.txt','b.txt']);
  await eventually(async()=>await files.count()===0,'File-only confirmation');
  // An upload does not bind the reading pane or a second editor.
  await p.reload();await prepare();await require('./enter.cjs')(entry);
  await p.evaluate(()=>{
    const q=document.createElement('button');q.dataset.testid='quote-selection';q.textContent='引用';
    q.style='position:fixed;right:100px;top:8px;z-index:100';
    q.onmousedown=ev=>ev.preventDefault();
    q.onclick=()=>{
      const chip=document.createElement('div');chip.dataset.testid='composer-quote';
      chip.textContent=getSelection().toString();document.querySelector('form').prepend(chip);getSelection().removeAllRanges();
    };
    document.body.append(q);
  });
  await root.locator('.turn').first().click();
  await inputs.first().fill('甲');await root.locator('[data-td-add]').click();await inputs.last().fill('附图乙');
  await p.locator('[data-td-answer] h2').evaluate(n=>{
    const r=new Range();r.selectNodeContents(n);getSelection().removeAllRanges();getSelection().addRange(r);
  });
  await p.locator('button[data-testid="quote-selection"]').click();await attach(['data.txt']);
  await inputs.last().press('Enter');await waiting();await inputs.first().fill('继续甲');
  await root.locator('.turn').nth(1).click();await ready();
  await eventually(async()=>(await sent()).length===1,'Mixed upload');
  assert.deepEqual(await p.evaluate(()=>[fixture.sent,fixture.received,fixture.actual]),[['附图乙'],'光在空气中的散射',[['data.txt']]]);
  await p.evaluate(()=>fixture.finish());await eventually(async()=>await inputs.count()===1,'Mixed owner');
  assert.equal(await inputs.first().inputValue(),'继续甲');
  assert.equal(await root.locator('.turn').nth(1).getAttribute('aria-current'),'true');
  for(const mode of ['failed','extra','mismatch','missing','quote','cancel']){
    await p.goto(otherUrl);await prepare(false);await require('./enter.cjs')(entry);
    await inputs.first().fill('保留');await attach(['1.txt','2.txt']);
    await inputs.first().press('Enter');await waiting();
    if(mode==='cancel')await root.locator('.cancel-upload').click();
    await ready(mode);
    await root.locator('.cancel-upload').waitFor({state:'detached'});
    await p.waitForTimeout(220);
    assert.deepEqual(await sent(),[],mode);assert.equal(await entry.isVisible(),false);
    assert.equal(await inputs.first().inputValue(),'保留');
    assert.deepEqual(await files.allTextContents(),['1.txt','2.txt']);
  }
  console.log('PASS · independent draft files, one gesture, new typing, material-only, altered, incomplete, cancelled, failed');
};
