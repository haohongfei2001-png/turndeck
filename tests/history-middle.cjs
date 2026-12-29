// Same-document navigation can leave only a middle slice of the native chat.
'use strict';
const assert=require('node:assert/strict');
module.exports=check=>{
  const frame=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const install=(p,host=false)=>p.addInitScript(host=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let i=1;i<=7;i++){append('user','继续');append('assistant','回答 '+i)}
      const nodes=[...list.children],groups=[];
      for(let i=0;i<nodes.length;i+=2){
        const group=document.createElement('div');
        group.dataset.virtualizedTurn='';
        const q=nodes[i],a=nodes[i+1];
        if(host){
          const transcript=document.createElement('div');transcript.dataset.turnTranscript='';
          for(const node of [q,a]){
            delete node.dataset.turn;delete node.dataset.testid;
            node.dataset.transcriptKey=node.dataset.turnId;
            delete node.firstElementChild.dataset.messageAuthorRole;
          }
          q.firstElementChild.dataset.acceptedPromptId='prompt-'+i;
          q.firstElementChild.firstElementChild.dataset.userMessageBubble='';
          a.dataset.turnResponse='';a.firstElementChild.dataset.chatgptAssistantResponse='';
          transcript.append(q,a);group.append(transcript);
        }else group.append(q,a);
        groups.push(group);
      }
      // Rebuild every wrapper. Neither the repeated text nor the previous
      // node references can identify the linked reply.
      fixture.mount=(start=0,end=groups.length)=>document.querySelector('#thread-list').replaceChildren(
        ...groups.slice(start,end).map(g=>g.cloneNode(true)));
      fixture.mount();
    },{once:true}),host);
  for(const mode of ['link','return','recycle','host','renumber','branch'])check('I157-history-middle-'+mode,async({p,r,d,open,wait,sent})=>{
    const host=mode==='host'||mode==='branch',remount=host||mode==='renumber';
    await install(p,host);
    await open();
    const cards=r.locator('nav .turn'),current=r.locator('nav .turn[aria-current=true]');
    await (remount?cards.nth(3):cards.last()).click();await d.fill('abcde');
    await d.evaluate(el=>{
      el.setSelectionRange(1,3,'backward');fixture.field=el;
      fixture.interrupted=false;
      new MutationObserver(records=>{
        if(!document.documentElement.hasAttribute('data-td-active')||!fixture.remount&&records.some(r=>r.oldValue===null))
          fixture.interrupted=true;
      }).observe(document.documentElement,{attributeFilter:['data-td-active'],attributeOldValue:true});
    });
    const kept=async()=>assert.deepEqual(await d.evaluate(el=>[fixture.interrupted,el===fixture.field,
      el.getRootNode().activeElement===el,el.value,el.selectionStart,el.selectionEnd,el.selectionDirection]),
      [false,true,true,'abcde',1,3,'backward']);
    await p.evaluate(mode=>{
      if(mode==='link')history.pushState({},'','?message_id=message-8');
      const old=list.lastElementChild.firstElementChild;
      fixture.mount(1,5);
      if(mode==='recycle'){
        const replacement=list.firstElementChild.firstElementChild;
        old.replaceChildren(...replacement.childNodes);replacement.replaceWith(old);
      }
    },mode);
    await wait(()=>document.getElementById('turndeck-root').shadowRoot.querySelectorAll('nav .turn').length===4);
    await frame(p);await kept();
    if(mode==='link'){
      assert.equal(await current.getAttribute('data-td-turn'),'turn-7');
      assert.equal(await p.locator('[data-td-answer]:visible').innerText(),'回答 4');
      await p.evaluate(()=>{fixture.mount(2,6);history.back()});await wait(()=>!location.search);await frame(p);await kept();
      await p.evaluate(()=>{fixture.mount(1,5);history.forward()});await wait(()=>!!location.search);await frame(p);await kept();
    }else if(remount){
      await p.evaluate(mode=>{
        fixture.remount=true;
        const scroll=document.querySelector('#scroll'),clone=scroll.cloneNode(true);
        if(mode==='branch')clone.querySelector('[data-turn-response]').dataset.messageId='other-branch';
        if(mode==='renumber')for(const el of clone.querySelectorAll('[data-turn-id]'))el.dataset.turnId='replacement-'+el.dataset.turnId;
        scroll.replaceWith(clone);
      },mode);
      await frame(p);
      if(mode==='branch'){
        assert.ok(await d.isHidden(),'A changed reply cannot verify the previous middle window');
        await p.evaluate(()=>fixture.mount());await d.waitFor();
        assert.equal(await d.inputValue(),'abcde');assert.deepEqual(await sent(),[]);return;
      }
      await kept();
      assert.equal(await p.locator('[data-td-answer]:visible').innerText(),'回答 4');
    }else{
      assert.equal(await current.count(),0);
      assert.equal(await p.locator('[data-td-answer]:visible').count(),0);
    }
    assert.ok(await r.locator('.send').isDisabled());
    await p.keyboard.press('Enter');await frame(p);assert.deepEqual(await sent(),[]);await kept();
    await p.evaluate(()=>fixture.mount());
    await r.locator('.send:enabled').waitFor();await frame(p);await kept();
    assert.equal(await current.getAttribute('data-td-turn'),remount||mode==='link'?'turn-7':'turn-13');
    await p.keyboard.insertText('X');assert.equal(await d.inputValue(),'aXde');
    assert.deepEqual(await sent(),[]);
  });
  for(const mode of ['late-interior','late-tail','cloned-prefix','staged-cut']){
    check('I157-history-middle-'+mode,async({p,r,d,open,sent})=>{
      await install(p);await open();
      await r.locator('nav .turn').nth(3).click();await d.fill('等原来的第七问回来');
      await p.evaluate(mode=>{
        history.pushState({},'','?message_id=message-8');
        fixture.mount(mode==='cloned-prefix'?0:1,mode==='staged-cut'?7:5);
        if(mode==='late-interior'||mode==='late-tail'){
          const row=list.children[mode==='late-tail'?3:1],reply=row.lastElementChild;
          reply.remove();fixture.finishMount=()=>row.append(reply);
        }
      },mode);
      const blocked=async()=>{
        // An uncertain range may temporarily hide the split. If the editor
        // remains visible, neither the button nor Enter can target question 5.
        await frame(p);
        if(await d.isVisible()){
          assert.ok(await r.locator('.send').isDisabled(),'The known seventh prompt is still missing');
          await d.press('Enter');await frame(p);
        }
        assert.deepEqual(await sent(),[]);
      };
      if(mode==='staged-cut'){
        // First remove the head, then the tail in a different frame. The
        // second snapshot now looks like a prefix of the first one.
        await frame(p);await p.evaluate(()=>fixture.mount(1,5));
      }
      await blocked();
      if(mode.startsWith('late-')){
        await p.evaluate(()=>fixture.finishMount());await blocked();
      }
      await p.evaluate(()=>fixture.mount());
      await r.locator('.send:enabled').waitFor();await frame(p);
      assert.equal(await d.inputValue(),'等原来的第七问回来');
      assert.deepEqual(await sent(),[]);
    });
  }
};
