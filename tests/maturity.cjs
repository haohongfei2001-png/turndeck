'use strict';
const assert=require('node:assert/strict');
module.exports=check=>{
  for(const extra of [false,true])check('I156-suggestion-'+(extra?'real-break':'sentinel'),async({p,d,open,sent})=>{
    await open();await p.evaluate(extra=>{
      const form=editor.closest('form');form.dataset.threadFindComposer='';editor.dataset.composerMarkdown='';
      editor.innerHTML='<p data-empty-paragraph="true"><span inert aria-hidden="true" data-cumberbatch contenteditable="false">建议</span><img class="ProseMirror-separator"><br class="ProseMirror-trailingBreak"></p>';
      editor.addEventListener('input',()=>{
        // Transient shell DOM on the first editing transaction. The send
        // control may become enabled while its internal model is still empty.
        editor.firstElementChild?.remove();
        editor.innerHTML='<p data-empty-paragraph="true">单独发送'+(extra?'<br>':'')+'<span inert aria-hidden="true" data-cumberbatch contenteditable="false">建议</span><img class="ProseMirror-separator"><br class="ProseMirror-trailingBreak"></p>';
        send.disabled=false;fixture.model='';
        setTimeout(()=>{editor.innerHTML=extra?'<p>单独发送<br><br></p>':'<p>单独发送</p>';fixture.model=editor.innerText},75);
      },{once:true});
      form.onsubmit=e=>{e.preventDefault();fixture.sent.push(fixture.model);editor.replaceChildren();fixture.pending=true};
    },extra);
    await p.waitForTimeout(320);await d.fill('单独发送');await d.press('Enter');await p.waitForTimeout(650);
    assert.deepEqual(await sent(),extra?[]:['单独发送']);
    if(extra)assert.equal(await d.first().inputValue(),'单独发送');
  });
  for(const mode of ['hash','query','initial','ambiguous'])check('I142-guest-'+mode,async({p,d,r,open,sent})=>{
    // The guest site supplies an id on the message itself, without the
    // signed-in attributes. It is useful for navigation only.
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelectorAll('[data-message-role]').forEach((n,i)=>{
        n.removeAttribute('data-turn-id');n.id='msg-'+i;
        n.querySelector('[data-message-id]')?.removeAttribute('data-message-id');
      });
    }));
    await open('/uc/guest-link-'+mode+(mode==='initial'?'?message_id=msg-3':''));
    const active=()=>r.locator('.turn').evaluateAll(ns=>ns.findIndex(n=>n.ariaCurrent==='true'));
    if(mode!=='initial'){
      await r.locator('.turn').first().click();await d.fill('不改稿');
      if(mode==='ambiguous')await p.evaluate(()=>document.getElementById('msg-5').id='msg-3');
      await d.evaluate(n=>n.setSelectionRange(1,2,'backward'));
      await p.evaluate(mode=>{
        history.pushState(history.state,'',mode==='hash'?'#msg-3':'?message_id=msg-3');
        dispatchEvent(new PopStateEvent('popstate'));
      },mode);
      await p.waitForTimeout(400);assert.equal(await d.inputValue(),'不改稿');
      assert.deepEqual(await d.evaluate(n=>[n.selectionStart,n.selectionEnd,n.selectionDirection]),[1,2,'backward']);
    }
    assert.equal(await active(),mode==='ambiguous'?0:1);assert.deepEqual(await sent(),[]);
  });
  check('I154-menu-occupancy',async({p,d,r,open,wait,sent})=>{
    await open();await d.fill('原稿');
    const send=r.locator('.send'),note=r.locator('.composer-note');
    assert.ok(await send.isEnabled());
    await p.evaluate(()=>{
      const b=document.createElement('button');b.type='button';
      b.dataset.composerNavigationTarget='reasoning';b.dataset.state='open';
      document.querySelector('form').append(b);
    });
    await wait(()=>document.querySelector('#turndeck-root').shadowRoot.querySelector('.send').disabled);
    assert.equal(await note.count(),0);
    await d.press('Enter');assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>document.querySelector('[data-composer-navigation-target]').remove());
    await wait(()=>!document.querySelector('#turndeck-root').shadowRoot.querySelector('.send').disabled);
    assert.equal(await d.inputValue(),'原稿');assert.equal(await note.count(),0);
    await p.evaluate(()=>{editor.textContent='原生内容';editor.dispatchEvent(new Event('input',{bubbles:true}))});
    await note.waitFor();assert.ok(await send.isDisabled());
  });
  for(const mode of ['different','reversed','duplicate','duplicate-shared','shared-wrong','collapsed','ordinary','time-taken','restore-pair','duplicate-restore']){
    check('I155-clipboard-'+mode,async({p,d,r,open,sent,wait})=>{
      await open();
      if(mode.endsWith('restore')||mode==='restore-pair'){
        await d.fill('图序');
        const picker=p.waitForEvent('filechooser');await r.locator('.attach').click();
        await (await picker).setFiles(['A','B'].map(s=>({name:'image.png',mimeType:'image/png',buffer:Buffer.from(s)})));
        await p.reload();await require('./enter.cjs')(r.locator('.entry'));
        await r.locator('.draft-file.missing').waitFor();
        assert.equal(await d.inputValue(),'图序');
        assert.ok(await r.locator('.send').isDisabled());
        await d.selectText();
      }
      await p.evaluate(mode=>{
        const f=document.createElement('input'),owner=document.querySelector('form');
        f.type='file';f.multiple=true;f.dataset.octaneNativeImagePickerSource='photos';
        owner.append(f);fixture.imports=0;
        f.onchange=()=>{
          fixture.imports++;
          const files=[...f.files];f.value='';
          const seen=new Set();fixture.names=[];fixture.times=[];fixture.nativeFiles=[];let firstUrl;
          if(mode==='reversed')files.reverse();
          for(const file of files){
            const key=JSON.stringify([file.name,file.size,file.lastModified]);
            if(seen.has(key)||mode==='collapsed'&&seen.size)continue;
            seen.add(key);fixture.names.push(file.name);fixture.times.push(file.lastModified);fixture.nativeFiles.push(file);
            const pill=document.createElement('span'),img=new Image();
            pill.dataset.composerImageAttachment='';img.dataset.composerImageAttachmentPreview='';
            img.alt=file.name;const url=URL.createObjectURL(file);firstUrl??=url;
            img.src=['duplicate-shared','shared-wrong'].includes(mode)?firstUrl:url;pill.append(img);owner.append(pill);
          }
        };
        owner.addEventListener('submit',()=>{fixture.received=Promise.all(fixture.nativeFiles.map(f=>f.text()))},true);
      },mode);
      await d.focus();
      await d.evaluate((n,mode)=>{
        const data=new DataTransfer();
        for(const [i,value] of (mode==='time-taken'?['A','B','C']:['A',mode.startsWith('duplicate')?'A':'B']).entries()){
          data.items.add(new File([value],'image.png',{type:'image/png',lastModified:5000+(mode==='ordinary'?i:i===2?1:0)}));
        }
        data.setData('text/plain','图序');
        n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
      },mode);
      const count=mode==='time-taken'?3:2;
      assert.equal(await r.locator('.draft-file').count(),count);
      await d.press('Enter');
      if(['reversed','shared-wrong','collapsed'].includes(mode)){
        await wait(()=>fixture.imports===1);
        await p.waitForTimeout(mode==='collapsed'?4600:720);assert.deepEqual(await sent(),[]);
        assert.equal(await d.inputValue(),'图序');assert.equal(await r.locator('.draft-file').count(),count);
        assert.equal(await p.evaluate(()=>fixture.imports),1);
      }else{
        await wait(()=>fixture.sent.length===1);assert.deepEqual(await sent(),['图序']);
        const [imports,names,times]=await p.evaluate(()=>[fixture.imports,fixture.names,fixture.times]);
        assert.equal(imports,1);assert.deepEqual(names,Array(count).fill('image.png'));
        assert.equal(new Set(times).size,count);
        const received=mode==='time-taken'?['A','B','C']:['A',mode.startsWith('duplicate')?'A':'B'];
        assert.deepEqual(await p.evaluate(()=>fixture.received),received);
        if(mode==='ordinary')assert.deepEqual(times,[5000,5001]);
        if(mode==='time-taken')assert.equal(times[2],5001);
      }
    });
  }
};
