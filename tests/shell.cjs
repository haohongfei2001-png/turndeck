// Reproduce the desktop app shell without copying any real conversation.
module.exports=async(p,url,otherUrl,assert,eventually)=>{
  const root=p.locator('#turndeck-root'),entry=root.locator('.entry'),drafts=root.locator('.draft textarea');
  await p.goto(url);
  await p.evaluate(()=>{
    const main=document.querySelector('main'),list=document.querySelector('#thread-list');
    main.dataset.appShellMainSurface='';
    const form=document.querySelector('form');
    form.removeAttribute('data-type');form.dataset.threadFindComposer='';
    const editor=form.querySelector('[contenteditable]'),send=form.querySelector('button');
    editor.removeAttribute('id');editor.dataset.composerMarkdown='';
    editor.innerHTML='<p data-empty-paragraph="true"><span data-cumberbatch contenteditable="false">建议内容</span><br></p>';
    editor.onfocus=()=>{if(editor.querySelector('[data-cumberbatch]'))editor.innerHTML='<p><br></p>'};
    send.removeAttribute('data-testid');
    send.dataset.composerPrimaryAction='';send.disabled=false;
    send.ariaLabel='开始语音';send.dataset.composerVoiceStart='';
    editor.oninput=()=>{send.removeAttribute('data-composer-voice-start');send.ariaLabel='发送'};
    list.replaceChildren();
    fixture.part=(prompt,answer)=>{
      const id=list.children.length+1;
      const box=document.createElement('div');
      box.style.height='1100px';
      box.innerHTML='<div><div data-virtualized-turn style="height:1100px;contain:size"><div data-turn-transcript>'+
        '<div data-transcript-key="user-'+id+'"><div data-accepted-prompt-id="accepted-'+id+'"><div data-user-message-bubble><span class="whitespace-pre-wrap"></span></div></div></div>'+
        '<div data-transcript-key="assistant-'+id+'"><div data-chatgpt-assistant-response><div data-dil-response></div></div></div></div></div></div>';
      box.querySelector('.whitespace-pre-wrap').textContent=prompt;
      box.querySelector('[data-dil-response]').textContent=answer;
      list.append(box);
      return box;
    };
    fixture.part('同一个问题','有一段可以引用的文字');fixture.part('同一个问题','下一份回答');
    const shortcut=document.createElement('button');
    shortcut.dataset.selectionShortcut=1;shortcut.textContent='询问 ChatGPT';
    shortcut.style='position:fixed;right:160px;top:6px;z-index:100';
    shortcut.onmousedown=e=>e.preventDefault();
    shortcut.onclick=()=>{
      const chip=document.createElement('button');
      chip.type='button';chip.dataset.composerAttachmentPill='';chip.dataset.annotationAttachment='';
      chip.innerHTML='<span>引用文字</span><span></span>';
      chip.lastChild.textContent=getSelection().toString();form.prepend(chip);
    };
    document.body.append(shortcut);
    form.onsubmit=e=>{
      e.preventDefault();
      const chip=form.querySelector('[data-annotation-attachment]');
      const text=editor.innerText.trim();
      fixture.sent.push([text,chip?.lastChild.textContent]);chip?.remove();editor.replaceChildren();
      fixture.result=fixture.part(text,'');
      const item=fixture.result.querySelector('[data-transcript-key^="assistant"]');
      item.dataset.transcriptKey='response-pending';item.firstChild.removeAttribute('data-chatgpt-assistant-response');
      send.ariaLabel='停止';send.innerText='停止';
    };
  });
  await entry.click();const turns=root.locator('.turn');
  await turns.first().click();
  const answer=p.locator('[data-td-answer] [data-dil-response]');
  assert.equal(await answer.innerText(),'有一段可以引用的文字');
  assert.equal(await p.locator('[data-user-message-bubble]:visible').count(),0);
  assert.equal(await p.locator('[data-virtualized-turn]:visible').count(),1);
  assert.ok(await p.locator('#scroll').evaluate(e=>e.scrollHeight<=e.clientHeight+1));
  await drafts.first().fill('照原文提问');
  await answer.evaluate(el=>{const r=new Range();r.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(r)});
  await p.locator('[data-selection-shortcut]').click();
  await root.locator('.quote').waitFor();
  await root.locator('.send').click();
  await turns.nth(2).waitFor();
  assert.deepEqual(await p.evaluate(()=>fixture.sent),[['照原文提问','有一段可以引用的文字']]);
  // I110: an accepted prompt leaves a writable draft even while its
  // answer is pending. Type without activating Add or refocusing.
  const ready=root.locator('textarea:visible');
  await eventually(async()=>await ready.count()===1&&await ready.evaluate(t=>
    !t.value&&!t.disabled&&!t.readOnly&&t.getRootNode().activeElement===t),'Continue as soon as the prompt is accepted');
  assert.equal(await root.locator('[data-td-add]').isVisible(),true);
  await p.keyboard.insertText('新稿不能丢');
  assert.equal(await ready.inputValue(),'新稿不能丢');
  await p.evaluate(()=>{
    const item=fixture.result.querySelector('[data-transcript-key^="response"]');
    item.dataset.transcriptKey='assistant-1';item.firstChild.dataset.chatgptAssistantResponse='';
    fixture.result.querySelector('[data-dil-response]').textContent='延迟的真实正文';
    fixture.result.querySelector('[data-chatgpt-assistant-response]').dataset.finalResponse='';
    const send=document.querySelector('[data-composer-primary-action]');
    send.ariaLabel='开始语音';send.dataset.composerVoiceStart='';send.innerText='语音';
  });
  await eventually(async()=>await drafts.count()===1,'Only the matched recovery copy can be removed');
  assert.equal(await drafts.first().inputValue(),'新稿不能丢');
  assert.equal(await answer.innerText(),'有一段可以引用的文字');
  await turns.last().click();assert.equal(await answer.innerText(),'延迟的真实正文');
  // The site can remove a suggestion one task after input. Even an
  // identical independent submission must leave the draft alone.
  await p.evaluate(()=>{
    const e=document.querySelector('[data-composer-markdown]');
    e.addEventListener('input',()=>{
      const hint=document.createElement('span');hint.dataset.cumberbatch='';
      hint.contentEditable='false';hint.textContent='建议';
      e.append(hint);setTimeout(()=>hint.remove(),80);
    },{once:true});
  });
  await root.locator('.more').click();await root.locator('.return-action').click();
  await entry.waitFor();
  const native=p.locator('[data-composer-markdown]');
  assert.equal(await native.evaluate(el=>document.activeElement===el),false);
  await native.focus();
  assert.equal((await native.innerText()).trim(),'');
  await p.keyboard.insertText('新稿不能丢');
  await p.locator('[data-composer-markdown] [data-cumberbatch]').waitFor({state:'detached'});
  assert.equal(await p.locator('[data-composer-markdown]').innerText(),'新稿不能丢');
  await p.locator('[data-composer-primary-action]').click();
  await p.evaluate(()=>{
    const item=fixture.result.querySelector('[data-transcript-key^="response"]');
    item.dataset.transcriptKey='assistant-1';item.firstChild.dataset.chatgptAssistantResponse='';
    item.querySelector('[data-dil-response]').textContent='确认';
  });
  await entry.click();
  assert.equal(await drafts.first().inputValue(),'新稿不能丢');
  assert.equal(await p.evaluate(()=>fixture.sent[1][0]),'新稿不能丢');
  await require('./enter.cjs').leave(root);await entry.waitFor();
  assert.equal(await p.locator('[data-virtualized-turn]:visible').count(),4);
  // A cached page may precede the current one even after a full URL
  // change. Neither its composer nor its identity flags belong to this tab.
  await p.evaluate(()=>{
    const main=document.querySelector('main'),cached=main.cloneNode(true);
    cached.dataset.appShellActivePage='false';cached.style.display='none';
    cached.querySelector('[data-user-message-bubble]').textContent='旧页问题';
    cached.querySelector('[data-composer-markdown]').textContent='旧页输入';
    main.dataset.appShellActivePage='true';main.before(cached);
  });
  await entry.click();await turns.first().waitFor();
  assert.equal(await turns.first().innerText(),'同一个问题');
  await drafts.first().fill('本页输入');
  await p.evaluate(()=>document.querySelector('[data-app-shell-active-page=true]').dataset.appShellActivePage='false');
  await drafts.first().waitFor({state:'hidden'});
  assert.equal(await entry.isVisible(),false);
  assert.equal(await p.locator('[data-composer-markdown]').first().textContent(),'旧页输入');
  await p.evaluate(()=>document.querySelectorAll('main')[1].dataset.appShellActivePage='true');
  await require('./enter.cjs')(entry);await drafts.first().waitFor();
  assert.equal(await drafts.first().inputValue(),'本页输入');
  console.log('PASS · app shell virtualized turns, native quote pill, inert suggestion and delayed receipt');
};
