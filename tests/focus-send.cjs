// A completed request never chooses the user's next editing target.
module.exports=async(page,url,otherUrl,assert,eventually)=>{
  const rest=['乙还要改','丙不发'];
  for(const trigger of ['arrow','Enter','delayed','delete']){
    const tab=await page.context().newPage();
    const ui=tab.locator('#turndeck-root'), rows=ui.locator('textarea');
    try{
      await tab.goto(url);await require('./enter.cjs')(ui.locator('.entry'));
      await rows.first().fill('只问甲');
      for(const text of rest){await ui.locator('[data-td-add]').click();await rows.last().fill(text)}
      await rows.last().selectText();await rows.first().focus();
      if(trigger==='delete')await ui.locator('.remove').first().click();
      else {
        if(trigger==='arrow')await ui.locator('[data-td-send]').first().click();
        else await rows.first().press('Enter');
        if(trigger==='delayed'){
          await rows.nth(1).evaluate(e=>{e.focus();e.setSelectionRange(1,3,'backward')});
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
      if(trigger==='arrow'||trigger==='delete')await tab.keyboard.insertText('abc');
      else await tab.keyboard.press('Enter');
      await tab.waitForTimeout(230);
      assert.deepEqual(await tab.evaluate(()=>fixture.sent),trigger==='delete'?[]:['只问甲'],trigger);
      assert.deepEqual(await rows.evaluateAll(xs=>xs.map(n=>n.value)),rest,trigger);
      assert.equal(await rows.evaluateAll(xs=>xs.some(n=>n===n.getRootNode().activeElement)),false);
      if(trigger==='arrow'){
        await tab.setViewportSize({width:700,height:800});
        const pencil=ui.locator('.pencil');
        await pencil.waitFor();
        assert.equal(await pencil.getAttribute('aria-expanded'),'false','Neutral focus opened the writer');
        await pencil.click();
        assert.deepEqual(await ui.locator('textarea:visible').evaluateAll(xs=>xs.map(n=>n.value)),rest,
          'Opening the compact writer must keep every unsent draft accessible');
        await tab.setViewportSize({width:1440,height:900});
      }
      await tab.reload();await require('./enter.cjs')(ui.locator('.entry'));
      await rows.nth(1).waitFor();
      assert.deepEqual(await rows.evaluateAll(xs=>xs.map(n=>n.value)),rest);
    }finally{await tab.close()}
  }
  console.log('PASS · I68 arrow, Enter, deletion, independent selection and reload');
};
