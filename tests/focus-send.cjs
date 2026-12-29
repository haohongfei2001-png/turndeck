// A completed request never chooses the user's next editing target.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const rest=['乙还要改','丙不发'];
  for(const trigger of ['arrow','Enter','delayed','delete']){
    const tab=await page.context().newPage();
    const ui=tab.locator('#turndeck-root'), rows=ui.locator('.draft textarea');
    try{
      await tab.goto(url);await require('./enter.cjs')(ui.locator('.entry'));
      await rows.first().fill('只问甲');
      for(const text of rest){await ui.locator('[data-td-add]').click();await rows.last().fill(text)}
      await rows.last().selectText();await rows.first().focus();
      if(trigger==='delete')await ui.locator('.remove').first().click();
      else {
        // Pin the actual sibling before submitting. At the limit the IME
        // landing field is inserted between the sender and this sibling.
        const second=trigger==='delayed'?await rows.nth(1).elementHandle():null;
        if(trigger==='arrow')await ui.locator('[data-td-send]').first().click();
        else await rows.first().press('Enter');
        if(second){
          assert.equal(await second.inputValue(),rest[0]);
          await second.evaluate(e=>{e.focus();e.setSelectionRange(1,3,'backward')});
          await second.dispose();
        }
        await eventually(async()=>await tab.evaluate(()=>fixture.pending),'Missing native request');
        await tab.evaluate(()=>fixture.finish());
      }
      await eventually(async()=>await rows.count()===2,'Only the target should disappear');
      if(trigger==='delayed'){
        assert.deepEqual(await rows.first().evaluate(e=>[e.getRootNode().activeElement===e,e.selectionStart,e.selectionEnd,e.selectionDirection]),[true,1,3,'backward']);
        await tab.keyboard.insertText('改');assert.equal(await rows.first().inputValue(),'乙改改');
        assert.equal(await rows.last().inputValue(),rest[1]);continue;
      }
      // Signed-in ChatGPT captures printable keys on the document and writes
      // into its composer when it sees a non-editable target in the reader.
      await tab.evaluate(()=>{
        document.addEventListener('keydown',event=>{
          if(event.key==='t'&&!event.composedPath()[0]?.matches('input,textarea,[contenteditable=true]')){
            event.preventDefault();
            document.querySelector('#prompt-textarea').textContent='unclaimed key';
          }
        },true);
      });
      if(trigger!=='delete'){
        // Empty Return never repeats a click. The first real character
        // creates an independent editor precisely where the sender was.
        await tab.keyboard.press('Enter');
        assert.equal(await rows.count(),2);
      }
      await tab.keyboard.press('t');
      assert.equal((await tab.locator('#prompt-textarea').innerText()).trim(),'','Neutral keys reached the hidden composer');
      if(trigger==='arrow'||trigger==='delete')await tab.keyboard.insertText('abc');
      else await tab.keyboard.press('Shift+Enter');
      await tab.waitForTimeout(230);
      assert.deepEqual(await tab.evaluate(()=>fixture.sent),trigger==='delete'?[]:['只问甲'],trigger);
      const expected=trigger==='delete'?rest:[trigger==='arrow'?'tabc':'t\n',...rest];
      assert.deepEqual(await rows.evaluateAll(xs=>xs.map(n=>n.value)),expected,trigger);
      assert.equal(await rows.evaluateAll(xs=>xs.findIndex(n=>n===n.getRootNode().activeElement)),trigger==='delete'?-1:0);
      if(trigger==='arrow'){
        await tab.setViewportSize({width:700,height:800});
        const pencil=ui.locator('.pencil');
        await pencil.waitFor();
        if(await pencil.getAttribute('aria-expanded')==='false')await pencil.click();
        assert.deepEqual(await ui.locator('.draft textarea:visible').evaluateAll(xs=>xs.map(n=>n.value)),expected);
        await tab.setViewportSize({width:1440,height:900});
      }
      await ui.locator('.more').focus();
      await tab.keyboard.press('t');
      await ui.evaluate(host=>host.shadowRoot.activeElement?.blur());
      await tab.keyboard.press('t');
      assert.equal((await tab.locator('#prompt-textarea').innerText()).trim(),'','Reading or menu keys reached the hidden composer');
      await ui.locator('.more').press('Space');
      assert.equal(await ui.locator('.more').getAttribute('aria-expanded'),'true','Keep native control activation');
      await tab.keyboard.press('Escape');
      await tab.reload();await require('./enter.cjs')(ui.locator('.entry'));
      await rows.nth(1).waitFor();
      assert.deepEqual(await rows.evaluateAll(xs=>xs.map(n=>n.value)),expected);
    }finally{await tab.close()}
  }
  console.log('PASS · I68 arrow, Enter, deletion, independent selection and reload');
};
