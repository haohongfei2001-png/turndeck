'use strict';
const assert=require('node:assert/strict');
const settle=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
const pictures=p=>p.evaluate(()=>['red','blue'].map(color=>{
  const c=document.createElement('canvas');c.width=c.height=24;
  const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,24,24);return c.toDataURL().split(',')[1];
}));
module.exports=check=>{
  for(const change of ['contenteditable','readonly','aria-readonly','text'])check('I145-editor-'+change,async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('下一句');
    await p.evaluate(()=>{editor.replaceChildren(document.createTextNode(''))});
    await settle(p);
    const toggle=async on=>{
      await p.evaluate(({change,on})=>{
        if(change==='text')editor.firstChild.data=on?'网页保留':'';
        else if(change==='contenteditable')editor.contentEditable=String(!on);
        else if(on)editor.setAttribute(change,'true');else editor.removeAttribute(change);
      },{change,on});await settle(p);
    };
    await toggle(true);assert.ok(await r.locator('.send').isDisabled(),change+' must block');
    const note=r.locator('.composer-note');
    assert.equal(await note.isDisabled(),change!=='text');
    if(change!=='text')assert.match(await note.textContent(),/暂不可用/);
    await d.press('Enter');await d.press('End');await p.keyboard.insertText('继续');
    assert.equal(await d.inputValue(),'下一句继续');assert.deepEqual(await sent(),[]);
    await toggle(false);assert.ok(await r.locator('.send').isEnabled(),change+' must recover');
    assert.deepEqual(await sent(),[]);await d.press('Enter');await wait(()=>fixture.sent.length);
    assert.deepEqual(await sent(),['下一句继续']);
  });
  for(const mode of ['scroll','main','gap','space'])check('I146-rebuild-'+mode,async({p,r,d,open,sent})=>{
    await open();await r.locator('.turn').first().click();
    await p.locator('#scroll').evaluate(n=>n.scrollTop=330);await settle(p);
    const y=await p.locator('#scroll').evaluate(n=>n.scrollTop);assert.ok(y>200);
    await d.fill('读到这里');await d.evaluate(n=>n.setSelectionRange(1,3,'backward'));
    if(mode==='space'){
      await p.setViewportSize({width:1300,height:320});await settle(p);
      await p.setViewportSize({width:1360,height:840});
    }else{
      await p.evaluate(mode=>{
        const old=document.querySelector(mode==='scroll'?'#scroll':'main');
        const next=document.createElement(old.tagName);next.id=old.id;
        if(mode==='gap'){fixture.again=()=>document.body.insertBefore(old,document.querySelector('#turndeck-root'));old.remove()}
        else{next.append(...old.childNodes);old.replaceWith(next)}
      },mode);
      if(mode==='gap'){await settle(p);await p.evaluate(()=>fixture.again())}
    }
    await settle(p);await settle(p);
    assert.ok(await d.isVisible(),'return to reader');
    assert.equal(await r.locator('.turn').first().getAttribute('aria-current'),'true');
    assert.equal(await d.inputValue(),'读到这里');
    assert.deepEqual(await d.evaluate(n=>[n.selectionStart,n.selectionEnd,n.selectionDirection]),[1,3,'backward']);
    const end=await p.locator('#scroll').evaluate(n=>n.scrollTop);assert.ok(Math.abs(y-end)<3,'read point '+y+' -> '+end);
    await p.keyboard.insertText('又');
    assert.equal(await d.inputValue(),'读又里');assert.deepEqual(await sent(),[]);
  });
  // The mode and visible controls must remain stable, not merely reopen at the end.
  for(const mode of ['main','scroll'])check('I146-stable-surface-'+mode,async({p,r,d,open,sent})=>{
    await open();await r.locator('.turn').first().click();
    await p.locator('#scroll').evaluate(el=>el.scrollTop=330);await settle(p);
    const y=await p.locator('#scroll').evaluate(el=>el.scrollTop);
    await d.fill('继续写这里');await d.evaluate(el=>el.setSelectionRange(1,3,'backward'));
    await p.evaluate(mode=>{
      fixture.modeWrites=[];const html=document.documentElement;
      const observer=new MutationObserver(rs=>fixture.modeWrites.push(...rs.map(r=>r.oldValue)));
      observer.observe(html,{attributes:true,attributeOldValue:true,attributeFilter:['data-td-active']});
      const old=document.querySelector(mode==='main'?'main':'#scroll'),next=document.createElement(old.tagName);
      next.id=old.id;next.append(...old.childNodes);old.replaceWith(next);
    },mode);
    await settle(p);await settle(p);
    assert.deepEqual(await p.evaluate(()=>fixture.modeWrites),[], 'no split/native mode churn during a verified remount');
    assert.equal(await r.locator('.turn').first().getAttribute('aria-current'),'true');
    assert.equal(await d.inputValue(),'继续写这里');
    assert.deepEqual(await d.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[1,3,'backward']);
    assert.ok(Math.abs(await p.locator('#scroll').evaluate(el=>el.scrollTop)-y)<3);
    await p.keyboard.insertText('又');assert.equal(await d.inputValue(),'继又这里');
    await r.locator('.turn').last().click();assert.equal(await r.locator('.turn').last().getAttribute('aria-current'),'true');
    assert.deepEqual(await sent(),[]);
  });
  for(const action of ['restore','change'])check('I146-stable-missing-answer-'+action,async({p,r,d,open,sent})=>{
    await open();await r.locator('.turn').first().click();
    await p.locator('#scroll').evaluate(el=>el.scrollTop=330);await settle(p);
    const y=await p.locator('#scroll').evaluate(el=>el.scrollTop);
    await d.fill('仍然可以写');await d.evaluate(el=>el.setSelectionRange(1,3,'backward'));
    await p.evaluate(()=>{
      fixture.modeWrites=[];new MutationObserver(rs=>fixture.modeWrites.push(...rs.map(r=>r.oldValue)))
        .observe(document.documentElement,{attributes:true,attributeOldValue:true,attributeFilter:['data-td-active']});
      const pair=[list.children[0],list.children[1]];pair.forEach(n=>n.remove());
      fixture.returnPair=()=>list.prepend(...pair);
    });
    await settle(p);await settle(p);
    assert.deepEqual(await p.evaluate(()=>fixture.modeWrites),[]);
    assert.ok(await d.isVisible());assert.equal(await r.locator('.turn[aria-current=true]').count(),0);
    assert.equal(await p.locator('[data-td-answer]:visible').count(),0,'never show a different answer as current');
    assert.deepEqual(await d.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd,el.selectionDirection]),['仍然可以写',1,3,'backward']);
    if(action==='change')await r.locator('.turn').last().click();
    await p.evaluate(()=>fixture.returnPair());await settle(p);await settle(p);
    const target=action==='change'?r.locator('.turn').last():r.locator('.turn').first();
    assert.equal(await target.getAttribute('aria-current'),'true');
    if(action==='restore')assert.ok(Math.abs(await p.locator('#scroll').evaluate(el=>el.scrollTop)-y)<3);
    assert.deepEqual(await p.evaluate(()=>fixture.modeWrites),[]);
    assert.equal(await d.inputValue(),'仍然可以写');assert.deepEqual(await sent(),[]);
  });
  check('I146-native-takes-focus',async({p,d,open,sent})=>{
    await open();await d.fill('原稿');
    await p.evaluate(()=>{
      const old=document.querySelector('main'),next=document.createElement('main');
      next.id=old.id;next.append(...old.childNodes);old.replaceWith(next);
      editor.textContent='原生未发';
    });
    await settle(p);await settle(p);
    await p.locator('#prompt-textarea').focus();await p.keyboard.press('End');await p.keyboard.insertText('继续');await settle(p);
    assert.ok(!await d.isVisible());assert.equal(await p.evaluate(()=>readText()),'原生未发继续');
    assert.deepEqual(await sent(),[]);
  });

  for(const mode of ['exact','reverse','reused','replaced','remote'])check('I134-preview-'+mode,async({p,r,d,open,sent,wait})=>{
    await open();
    await p.evaluate(mode=>{
      const owner=document.querySelector('form'),field=document.createElement('input');
      field.type='file';field.multiple=true;owner.append(field);fixture.imports=0;
      field.onchange=()=>{
        fixture.imports++;
        const fs=[...field.files];field.value='';
        const urls=fs.map(f=>URL.createObjectURL(f));fixture.urls=urls;
        if(mode==='reverse')urls.reverse();
        fs.forEach((f,i)=>{
          const pill=document.createElement('span'),img=new Image();
          pill.dataset.composerImageAttachment='';img.dataset.composerImageAttachmentPreview='';
          img.alt=f.name;img.src=mode==='remote'?'https://chatgpt.com/preview.png':urls[mode==='reused'?0:i];
          pill.append(img);owner.append(pill);
          if(!i&&mode==='replaced')editor.addEventListener('input',()=>img.src=urls[1],{once:true});
        });
      };
      owner.addEventListener('submit',()=>{
        fixture.actual=[...owner.querySelectorAll('[data-composer-image-attachment-preview]')].map(n=>fixture.urls.indexOf(n.src));
      },true);
    },mode);
    await d.fill('看图');const choice=p.waitForEvent('filechooser');await r.locator('.attach').click();
    const pics=await pictures(p);
    await (await choice).setFiles(pics.map(data=>({name:'image.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})));
    await d.press('Enter');await wait(()=>fixture.imports===1);
    if(mode==='exact'){
      await p.waitForTimeout(650);assert.deepEqual(await sent(),['看图']);
      assert.deepEqual(await p.evaluate(()=>fixture.actual),[0,1]);
    }else{
      await p.waitForTimeout(650);assert.deepEqual(await sent(),[]);
      assert.equal(await d.inputValue(),'看图');assert.equal(await r.locator('.draft-file').count(),2);
    }
    assert.equal(await p.evaluate(()=>fixture.imports),1);
  });

  for(const mode of ['exact','reversed','changed','single','remount','remount-swap','remount-tray','progress','progress-swap','progress-label','progress-tray'])check('I134-desktop-'+mode,async({p,r,d,open,sent,wait})=>{
    await open();await d.fill('图片顺序');
    await p.evaluate(mode=>{
      const form=editor.closest('form');form.dataset.threadFindComposer='';editor.dataset.composerMarkdown='';
      const tray=document.createElement('div');tray.dataset.composerAttachments='';tray.dataset.visibleAttachments='';
      const list=tray.appendChild(document.createElement('div'));form.append(tray);
      const field=document.createElement('input');field.type='file';field.multiple=true;field.accept='image/*';
      const other=field.cloneNode();other.accept='';form.append(field,other);
      field.onchange=async()=>{
        const files=[...field.files];field.value='';
        for(const file of files)list.insertAdjacentHTML('beforeend','<div><span role="progressbar"></span><button type="button" aria-label="移除“image.png”"></button></div>');
        const data=await Promise.all(files.map(file=>new Promise(resolve=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(file);
        })));
        if(mode==='reversed'||mode==='progress-swap')data.reverse();
        if(mode.startsWith('progress'))setTimeout(()=>{
          list.replaceChildren(...[...list.children].map(n=>n.cloneNode(true)));
          if(mode==='progress-label')list.querySelector('button').ariaLabel='移除“other.png”';
          if(mode==='progress-tray')tray.replaceWith(tray.cloneNode(true));
        },150);
        setTimeout(()=>{
          const ready=data.map(src=>'<div><button type="button" aria-keyshortcuts="Alt+Enter" aria-label="image.webp"><img alt="image.webp" src="'+src+'"></button><button type="button" aria-label="移除“image.webp”"></button></div>');
          if(ready.length===2)list.lastElementChild.outerHTML=ready[1];
          setTimeout(()=>{
            if(mode.startsWith('remount')){
              if(mode==='remount-swap')ready.reverse();
              list.innerHTML=ready.join('');
              if(mode==='remount-tray')tray.replaceWith(tray.cloneNode(true));
            }else list.firstElementChild.outerHTML=ready[0];
            if(mode==='changed')editor.addEventListener('input',()=>list.querySelector('img').src=data[1],{once:true});
            send.disabled=false;fixture.ready=true;
          },180);
        },mode.startsWith('progress')?390:170);
      };
      const normal=form.onsubmit;
      form.onsubmit=e=>{
        normal(e);
        const user=[...document.querySelectorAll('section[data-turn=user]')].at(-1);
        for(const img of list.querySelectorAll('img'))user.append(img.cloneNode());
        list.replaceChildren();
      };
    },mode);
    const choice=p.waitForEvent('filechooser');await r.locator('.attach').click();
    const pics=await pictures(p);
    await (await choice).setFiles(pics.slice(0,mode==='single'?1:2).map(data=>({name:'image.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')})));
    await d.press('Enter');await wait(()=>fixture.ready);await p.waitForTimeout(650);
    if(mode==='exact'||mode==='single'||mode==='remount'||mode==='progress'){
      assert.deepEqual(await sent(),['图片顺序']);await p.evaluate(()=>fixture.finish());
      await wait(()=>!document.querySelector('#turndeck-root').shadowRoot.querySelector('textarea').value);
    }else{
      assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'图片顺序');
    }
  });
};
