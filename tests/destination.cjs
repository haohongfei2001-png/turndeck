module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const ui=page.locator('#turndeck-root'),entry=ui.locator('.entry'), field=ui.locator('textarea');
  const sent=()=>page.evaluate(()=>fixture.sent);
  for(const change of ['question','answer','reverted','redraw','audience']){
    await page.goto(url);
    await require('./enter.cjs')(entry);
    await field.fill('Okay, do that');
    await page.evaluate(change=>{
      const e=document.querySelector('#prompt-textarea'), send=document.querySelector('form button');
      e.addEventListener('input',()=>{
        send.disabled=true;
        setTimeout(()=>{
          const messages=[...document.querySelectorAll('[data-message-id]')];
          const node=messages.at(change==='question'?-2:-1);
          if(change==='redraw')node.replaceWith(node.cloneNode(true));
          else if(change==='audience')document.querySelector('main').dataset.projectVisibility='shared';
          else {
            const original=node.dataset.messageId;
            node.dataset.messageId='different-version';
            if(change==='reverted')setTimeout(()=>{node.dataset.messageId=original},55);
          }
          fixture.changed=true;
        },65);
        setTimeout(()=>{send.disabled=false;fixture.enabled=true},300);
      },{once:true});
    },change);
    if(change==='question')await ui.locator('.send').click();else await field.press('Enter');
    await eventually(async()=>await page.evaluate(()=>fixture.changed&&fixture.enabled),'Native control must become available');
    if(change==='redraw'){
      await eventually(async()=>(await sent()).length===1,'Same-version redraw blocked');
      assert.deepEqual(await sent(),['Okay, do that']);await page.evaluate(()=>fixture.finish());
      await eventually(async()=>await field.first().inputValue()==='','Receipt');
    }else{
      await page.waitForTimeout(460);
      assert.deepEqual(await sent(),[],change);
      if(change!=='audience'){
        await require('./enter.cjs')(entry);
        assert.equal(await field.inputValue(),'Okay, do that');
      }
    }
  }
  console.log('PASS · I75 changed last prompt or answer and audience cancel submission, identical remount allowed');
  // Set the audience before any extension code runs, as on a server-rendered page.
  await page.addInitScript(other=>{
    const init=()=>{
      if(!document.documentElement)return;
      document.documentElement.dataset.projectId='p1';
      if(location.href===other)document.documentElement.dataset.projectVisibility='private';
      observer.disconnect();
    };
    const observer=new MutationObserver(init);
    observer.observe(document,{childList:true});init();
  },otherUrl);
  await page.goto(otherUrl);
  await require('./enter.cjs')(entry);
  await field.fill('Private draft');
  await page.evaluate(()=>document.querySelector('main').dataset.projectVisibility='shared');
  await ui.locator('.scope-notice').waitFor();
  assert.equal(await field.count(),0);
  await ui.locator('.turn').first().click();
  await ui.locator('.more').click();await ui.locator('.native-action').click();await entry.waitFor();
  assert.equal((await page.locator('#prompt-textarea').innerText()).trim(),'');
  assert.deepEqual(await sent(),[]);
  await page.goto(url);

  await require('./enter.cjs')(entry);await ui.locator('.scope-notice').waitFor();
  assert.equal(await field.count(),0);
  console.log('PASS · private to shared and unknown project visibility keep reading without prefill or private editors');
};
