// A form records every attached quote, never just the first matching label.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const ui=p.locator('#turndeck-root'),draft=ui.locator('textarea').first(),chips=ui.locator('.quote span');
  const enter=()=>require('./enter.cjs')(ui.locator('.entry'));
  await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
    const body=document.querySelector('.markdown'),form=document.querySelector('form'),submit=form.onsubmit;
    body.innerHTML='<table><tr id="cells"><td>0.23</td><td>17</td></tr></table>'+
      '<pre id="code"><span>    if (x) {</span><br>        act();<br>}</pre>'+
      '<div id="paragraphs"><p>甲</p><p>乙</p></div><ul id="steps"><li>第一步</li><li>第二步</li></ul>'+
      '<p id="inline" style="width:50px">你<em>看到</em>的是<strong>同一句</strong>话。</p>';
    const button=document.createElement('button');
    button.dataset.testid='ask-chatgpt-button';button.textContent='引用';
    button.style='position:fixed;right:120px;top:8px;z-index:100';
    document.body.append(button);fixture.actual=[];
    button.onmousedown=e=>e.preventDefault();
    button.onclick=()=>{
      const selection=getSelection(),mode=fixture.mode;
      const chip=document.createElement('div');
      chip.dataset.composerQuote='';chip.textContent=selection.toString();
      chip.dataset.sourceMessageId=selection.anchorNode.parentElement.closest('[data-message-id]').dataset.messageId;
      fixture.attached=true;
      if(mode==='missing')return;
      if(mode?.startsWith('annotated')){
        const text=chip.textContent;
        chip.dataset.annotationAttachment='true';
        chip.setAttribute('aria-labelledby','annotation-count annotation-payload');
        chip.innerHTML='<div></div><div><span><span id="annotation-count">1 条注释</span>'+
          '<span id="annotation-payload"><span></span></span></span></div>';
        const body=chip.querySelector('#annotation-payload');
        body.firstChild.textContent=text;
        if(mode==='annotated-many')chip.querySelector('#annotation-count').textContent='2 条注释';
        if(mode==='annotated-partial')body.firstChild.textContent=text.slice(0,-1);
        if(mode==='annotated-extra')chip.append('unexpected');
        if(mode==='annotated-duplicate')body.after(body.cloneNode(true));
        if(mode==='annotated-other')chip.setAttribute('aria-labelledby','annotation-count other');
      }
      form.prepend(chip);selection.removeAllRanges();
      const extra=chip.cloneNode(true);extra.textContent='未选择的材料';
      if(mode==='before')chip.before(extra);
      if(mode==='after')chip.after(extra);
      if(mode==='same')chip.after(chip.cloneNode(true));
      if(mode==='wrong')chip.dataset.sourceMessageId='another-version';
      if(mode==='version')chip.dataset.sourceVersion='different-reply';
      if(mode==='nested')chip.insertAdjacentHTML('beforeend','<span data-source-id="another-version"></span>');
      if(mode==='distorted')chip.textContent=chip.textContent.replace(/\s/g,'');
      if(mode==='file')chip.insertAdjacentHTML('afterend','<i data-composer-attachment>私有文件</i>');
      if(mode==='late')document.querySelector('#prompt-textarea').addEventListener('input',()=>{
        chip.after(extra);fixture.inputMutation=mode;
      },{once:true});
      if(mode==='replace')document.querySelector('#prompt-textarea').addEventListener('input',()=>{
        chip.replaceWith(chip.cloneNode(true));fixture.inputMutation=mode;
      },{once:true});
    };
    form.onsubmit=e=>{
      const all=[...form.querySelectorAll('[data-composer-quote]')];
      fixture.actual.push(all.map(el=>[el.dataset.sourceMessageId,el.querySelector('#annotation-payload')?.textContent??el.textContent]));
      for(const el of all)el.remove();
      submit(e);
    };
  },{once:true}));
  await p.goto(url);await enter();
  const quote=async id=>{
    await ui.locator('.turn').first().click();
    const expected=await p.locator('#'+id).evaluate(node=>{
      const range=new Range();range.selectNodeContents(node);
      const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
      return selection.toString();
    });
    await p.locator('[data-testid=ask-chatgpt-button]').click();
    await chips.waitFor();
    assert.equal(await chips.textContent(),expected,id);
    return expected;
  };
  await draft.fill('只看这段');
  const table=await quote('cells');
  assert.match(table,/^0\.23\t17\n?$/);
  const reload=async(id='cells')=>{
    await p.reload();await chips.waitFor();await ui.locator('.repair').click();
    await quote(id);await ui.locator('.repair').waitFor({state:'detached'});
  };
  await reload();assert.equal(await chips.textContent(),table);
  for(const mode of ['after','before','same','wrong','version','nested','distorted','file','late','replace','missing',
      'annotated-many','annotated-partial','annotated-extra','annotated-duplicate','annotated-other']){
    await p.evaluate(mode=>{fixture.mode=mode;fixture.attached=false;fixture.inputMutation=null},mode);
    await draft.press('Enter');
    await eventually(async()=>await p.evaluate(()=>fixture.attached),'Native selection did not attach: '+mode);
    // The initial quote is attached before the native input event. Another
    // writable draft can already exist. Require the injected mutation itself
    // and the submitting editor's release, then count every remaining chip.
    if(mode==='late'||mode==='replace')
      await p.waitForFunction(mode=>fixture.inputMutation===mode,mode);
    await p.waitForFunction(()=>{
      const root=document.querySelector('#turndeck-root')?.shadowRoot;
      return root&&!root.querySelector('.draft[data-submitting]')&&
        (root.querySelector('.entry')?.offsetHeight||root.querySelector('.draft textarea:not([readonly])')?.offsetHeight);
    });
    assert.deepEqual(await p.evaluate(()=>[fixture.sent,fixture.actual]),[[],[]],mode);
    if(mode!=='missing'){
      const count=await p.locator('[data-composer-quote]').count();
      assert.equal(count,['after','before','same','late'].includes(mode)?2:1,'Native materials were removed: '+mode);
    }
    if(mode==='file')assert.equal(await p.locator('[data-composer-attachment]').textContent(),'私有文件');
    await reload();
    assert.equal(await draft.inputValue(),'只看这段');assert.equal(await chips.textContent(),table);
  }
  console.log('PASS · I91 unexpected, missing, replaced, duplicated and wrong-source materials keep the original without submission');
  for(const id of ['cells','code','paragraphs','steps','inline']){
    const expected=id==='cells'?table:await quote(id);
    if(id==='code')assert.equal(expected,'    if (x) {\n        act();\n}');
    if(id==='inline')assert.equal(expected,'你看到的是同一句话。');
    if(id==='steps'||id==='paragraphs')assert.match(expected,/\n/);
    if(id!=='cells'){
      await draft.fill('只看这段');await reload(id);
      assert.equal(await chips.textContent(),expected);
    }
    if(id==='inline')await p.evaluate(()=>{fixture.mode='annotated-single'});
    await draft.press('Enter');
    await eventually(async()=>await p.evaluate(()=>fixture.sent.length===1),'Missing exact submission: '+id);
    assert.deepEqual(await p.evaluate(()=>fixture.actual),[[['message-2',expected]]],id);
    await p.evaluate(()=>fixture.finish());
    await eventually(async()=>await chips.count()===0&&await draft.inputValue()==='','Quote receipt: '+id);
  }
  console.log('PASS · I93 table columns, code indentation, line breaks, lists and inline emphasis survive reload and native submission');
};
