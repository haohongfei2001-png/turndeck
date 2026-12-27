// Exercise the actual handoff controls. No network, clipboard or account data.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),entry=root.locator('.entry');
  const drafts=root.locator('textarea'),add=root.locator('[data-td-add]');
  const files=root.locator('.draft-file span');
  const prepare=async()=>{
    await p.evaluate(()=>{
      const form=document.querySelector('form'),picker=document.createElement('input');
      picker.type='file';picker.multiple=true;form.append(picker);
      fixture.uploads=[];
      picker.onchange=()=>{
        fixture.uploads.push([...picker.files].map(f=>f.name));
        if(fixture.fail)return;
        for(const f of picker.files){
          const item=document.createElement('div');item.dataset.composerAttachment='';item.textContent=f.name;
          form.append(item);
        }
      };
    });
  };
  const uploads=()=>p.evaluate(()=>fixture.uploads);
  const send=()=>p.evaluate(()=>fixture.sent);
  await p.goto(url);await prepare();await entry.click();
  await drafts.first().fill('看图甲');
  for(const [name,event] of [['a.png','paste'],['b.png','drop']]){
    if(event==='drop'){await add.click();await drafts.last().fill('看图乙')}
    await drafts.last().evaluate((el,[title,kind])=>{
      const data=new DataTransfer();
      data.items.add(new File(['fixture'],title,{type:'image/png'}));
      el.dispatchEvent(kind==='paste'?new ClipboardEvent('paste',{bubbles:true,clipboardData:data}):
        new DragEvent('drop',{bubbles:true,dataTransfer:data}));
    },[name,event]);
  }
  await add.click();await drafts.last().fill('看文件丙');
  const select=p.waitForEvent('filechooser');
  await root.locator('.attach').last().click();
  await (await select).setFiles({name:'c.txt',mimeType:'text/plain',buffer:Buffer.from('sample')});
  assert.deepEqual(await files.allTextContents(),['a.png','b.png','c.txt']);
  await drafts.nth(1).focus();await root.locator('.fold-drafts').click();
  assert.deepEqual(await root.locator('.draft-file:visible span').allTextContents(),['b.png']);
  assert.deepEqual(await uploads(),[]);
  await drafts.nth(1).press('Enter');
  await entry.waitFor();
  assert.deepEqual(await uploads(),[['b.png']]);
  assert.deepEqual(await send(),[]);
  assert.equal(await p.locator('#prompt-textarea').innerText(),'看图乙');
  await p.reload();await drafts.nth(2).waitFor();await prepare();
  assert.equal(await root.locator('.draft-file.missing').count(),3);
  await drafts.first().press('Enter');
  assert.deepEqual(await uploads(),[]);assert.deepEqual(await send(),[]);
  await root.locator('.draft-file button').first().click();
  await drafts.first().press('Enter');
  await eventually(async()=>(await send()).length===1,'Removed file still blocked the draft');
  assert.deepEqual(await send(),['看图甲']);
  await p.evaluate(()=>{fixture.finish();fixture.fail=true});
  await root.locator('input[type=file]').last().setInputFiles({name:'new.txt',mimeType:'text/plain',buffer:Buffer.from('x')});
  await eventually(async()=>await root.locator('.send').last().isEnabled(),'New file did not replace missing marker');
  await drafts.last().press('Enter');await entry.waitFor();
  assert.deepEqual(await uploads(),[['new.txt']]);
  assert.deepEqual(await send(),['看图甲']);
  assert.equal((await p.locator('#prompt-textarea').innerText()).trim(),'');
  await entry.click();assert.equal(await drafts.last().inputValue(),'看文件丙');
  assert.equal(await files.last().innerText(),'new.txt');
  console.log('PASS · independent paste, drop and picker, explicit file handoff, reload and failed transfer');
};
