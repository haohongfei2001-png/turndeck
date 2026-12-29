// A local counter stands in for an operation. No network or actual tasks.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const ui=p.locator('#turndeck-root'),field=ui.locator('textarea').first();
  const enter=()=>require('./enter.cjs')(ui.locator('.entry'));
  const count=()=>p.evaluate(()=>Number(sessionStorage.operations||0));
  for(const echo of [true,false]){
    await p.goto(echo?url:otherUrl);await enter();
    await p.evaluate(echo=>{
      const form=document.querySelector('form');
      form.onsubmit=event=>{
        event.preventDefault();
        const editor=document.querySelector('#prompt-textarea'),text=editor.innerText;
        fixture.sent.push(text);editor.replaceChildren();
        sessionStorage.operations=String(Number(sessionStorage.operations||0)+1);
        if(!echo)return;
        const list=document.querySelector('#thread-list');
        for(const role of ['user','assistant']){
          const node=list.querySelector('[data-turn="'+role+'"]').cloneNode(true);
          const id='fresh-'+role;
          node.dataset.turnId=id;node.querySelector('[data-message-id]').dataset.messageId=id;
          if(role==='user')node.querySelector('.whitespace-pre-wrap').textContent=text;
          else node.querySelector('.markdown').innerHTML='<div role="alert">Summary failed</div>';
          list.append(node);
        }
      };
    },echo);
    const before=await count();
    await field.fill('登记一次测试任务');await field.press('Enter');
    await eventually(async()=>await count()===before+1,'Native click missing');
    if(echo){
      await eventually(async()=>await field.inputValue()==='','A delivered question became a draft again');
      assert.equal(await ui.locator('.turn').count(),4);
      await field.press('Enter');
    }else{
      await require('./enter.cjs').leave(ui);await enter();
      await field.press('Enter');await ui.locator('.check-delivery').waitFor();
      await ui.locator('.check-delivery').click();await enter();
      await field.press('Enter');await ui.locator('.check-delivery').waitFor();
    }
    assert.equal(await ui.locator('.retry').count(),0);
    await p.reload();await enter();
    if(!echo)assert.equal(await field.inputValue(),'登记一次测试任务');
    await field.press('Enter');await p.waitForTimeout(200);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    assert.equal(await count(),before+1);
  }
  console.log('PASS · I87 delivered with failed summary, unknown execution and reload never repeat the operation');
};
