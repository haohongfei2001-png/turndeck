// The fixture keeps native file identities and upload IDs separate from display names.
// Synthetic files only. These checks never call a server.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),input=root.locator('.draft textarea'),send=root.locator('.send');
  const enter=()=>require('./enter.cjs')(root.locator('.entry'));
  const choose=async names=>{
    const select=p.waitForEvent('filechooser');
    await root.locator('.attach').last().click();
    await (await select).setFiles(names.map((name,i)=>({name,mimeType:'text/plain',buffer:Buffer.from('file '+i)})));
  };
  const pending=root.locator('.cancel-upload');
  const result=()=>p.evaluate(()=>[fixture.imports,fixture.sent]);
  const start=async()=>{
    await p.goto(url);await enter();
    for(let i=0;i<4&&await root.locator('.remove:visible').count();i++){
      const last=root.locator('.remove:visible').last();
      await root.locator('.draft:has(.remove:visible)').last().hover();
      await last.click();
    }
    await p.evaluate(()=>{
      const form=document.querySelector('form'),picker=document.createElement('input'),normal=form.onsubmit;
      picker.type='file';picker.multiple=true;form.append(picker);
      fixture.imports=0;
      picker.onchange=()=>{
        fixture.imports++;
        fixture.chips=Array.from(picker.files,(file,i)=>{
          const node=document.createElement('div');
          node.dataset.composerAttachment='';node.dataset.fileName=file.name;
          node.dataset.status='uploading';node.dataset.uploadId='local-'+i;
          node.textContent=file.name;form.append(node);return node;
        });
      };
      form.onsubmit=event=>{
        normal(event);
        const q=Array.from(document.querySelectorAll('[data-turn=user]')).at(-1);
        for(const chip of fixture.chips){
          if(!fixture.omit)q.append(chip.cloneNode(true));chip.remove();
        }
        picker.value='';
      };
    });
  };
  const finishUpload=mode=>p.evaluate(mode=>{
    const chips=fixture.chips;
    for(const node of chips)node.dataset.status='ready';
    if(mode==='name-only')delete chips[0].dataset.status;
    if(mode==='replaced')chips[0].replaceWith(chips[0].cloneNode(true));
    if(mode==='changed-id')chips[0].dataset.uploadId='unrelated';
    if(mode==='swapped')chips[1].after(chips[0]);
    if(mode==='missing-receipt')fixture.omit=true;
  },mode);
  await p.goto(otherUrl);await enter();
  await input.first().fill('保留正文');await choose(['one.txt','two.txt']);
  await p.reload();await enter();
  await root.locator('.draft-file.missing').waitFor();await choose(['one.txt']);
  assert.ok(await send.first().isDisabled(),'Attaching only one of two files must not enable sending after reload');
  assert.equal(await root.locator('.draft-file.missing').count(),1);
  await p.reload();await enter();await root.locator('.draft-file.missing').waitFor();
  await choose(['one.txt','two.txt']);
  assert.equal(await root.locator('.draft-file.missing').count(),0);
  assert.ok(await send.first().isEnabled());
  console.log('PASS · I97 multiple missing attachments survive partial replacement and another reload');

  for(const mode of ['name-only','replaced','changed-id','swapped']){
    await start();await input.first().fill('不要漏件');
    await choose(mode==='swapped'?['same.txt','same.txt']:['a.txt']);
    await send.first().click();await pending.waitFor();
    await p.waitForTimeout(140);await finishUpload(mode);await p.waitForTimeout(350);
    if(await pending.isVisible())await pending.click();
    await pending.waitFor({state:'detached'});
    assert.deepEqual(await result(),[1,[]],mode);
    assert.equal(await input.first().inputValue(),'不要漏件');
    assert.equal(await p.locator('#prompt-textarea').innerText().then(s=>s.trim()),'');
  }
  console.log('PASS · I91 unverified, reordered and silently replaced attachments do not submit');
  await start();await input.first().fill('只交付这份');await choose(['held.txt']);
  await input.first().press('Enter');await pending.waitFor();await pending.click();
  await pending.waitFor({state:'detached'});await finishUpload();
  await root.locator('[data-td-add]').click();await input.last().fill('另一个问题');
  await input.last().press('Enter');await p.waitForTimeout(165);
  assert.deepEqual(await result(),[1,[]],'No automatic retry or cross-draft reuse');
  await send.first().click();
  await eventually(async()=>(await result())[1].length===1,'An explicit retry should reuse the verified upload');
  await p.evaluate(()=>fixture.finish());await eventually(async()=>await input.count()===1,'Only confirmed owner should disappear');
  assert.deepEqual(await result(),[1,['只交付这份']]);
  assert.equal(await input.first().inputValue(),'另一个问题');
  console.log('PASS · I98 only the owner can explicitly resume a cancelled send, with one import');
  await start();await input.first().fill('要附图');await choose(['check.txt']);
  await send.first().click();await pending.waitFor();await finishUpload('missing-receipt');
  await eventually(async()=>(await result())[1].length===1,'Native click received');
  await p.evaluate(()=>fixture.finish());await p.waitForTimeout(400);
  assert.equal(await input.first().inputValue(),'要附图','Text alone does not confirm a file');
  assert.equal(await root.locator('.draft-file').count(),1);
  await root.locator('.check-delivery').waitFor();
  assert.ok(await send.first().isHidden(),'Offer review, never a live resend arrow for an incomplete receipt');
  await input.first().press('Enter');await p.waitForTimeout(135);
  assert.deepEqual(await result(),[1,['要附图']]);
  console.log('PASS · I99 an incomplete material receipt never discards the draft or resends it');
};
