// Real installed extension, synthetic host. No bookmark and no web requests.
'use strict';
const assert=require('node:assert/strict');
module.exports=check=>{
  const frame=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const up=async(p,nav)=>{
    const b=await nav.boundingBox();
    assert.ok(b,'The question rail disappeared');
    await p.mouse.move(b.x+b.width*.45,b.y+b.height*.4);
    await p.mouse.wheel(0,-4000);
  };
  for(const mode of ['long','short','immediate','button','stalled','choice','wrapper','shift','keyboard','mixed']){
    check('I157-history-scroll-'+mode,async({p,r,d,open,sent,wait})=>{
      const short=mode==='short',initial=short?2:24,pages=mode==='long'?4:1,batch=6;
      const total=initial+batch*pages;
      await p.addInitScript(({mode,total,initial,batch})=>document.addEventListener('DOMContentLoaded',()=>{
        const list=document.querySelector('#thread-list'),host=document.querySelector('#scroll');
        list.replaceChildren();
        // Identical questions must not be deduplicated by their text.
        for(let i=1;i<=total;i++){
          append('user',i%2?'继续':'问题 '+i);
          const selected=mode==='shift'?total-batch:total;
          append('assistant','回答 '+i+(i===selected&&mode!=='short'?'，长文。'.repeat(1150):''));
        }
        const nodes=Array.from(list.children),older=[];
        for(let i=0;i<nodes.length;i+=2){
          const group=document.createElement('div');
          group.dataset.virtualizedTurn='';group.append(nodes[i],nodes[i+1]);older.push(group);
        }
        if(mode==='wrapper'){
          // An older wrapper number now collides with the active question.
          older[0].firstChild.dataset.turnId=older.at(-1).firstChild.dataset.turnId;
        }
        list.append(...older.splice(-initial));
        fixture.requests=0;fixture.overlaps=0;fixture.wrong=0;
        const request=()=>{
          if(!fixture.armed)return;
          fixture.requests++;
          if(!older.length||mode==='stalled')return;
          if(fixture.release){fixture.overlaps++;return}
          fixture.release=()=>{
            fixture.release=null;
            const root=document.getElementById('turndeck-root').shadowRoot;
            const first=root.querySelector('.turn');
            fixture.anchor=[first.dataset.tdTurn,first.getBoundingClientRect().top];
            if(mode==='shift'){
              fixture.tail=Array.from(list.children).slice(-batch);
              for(const el of fixture.tail)el.remove();
            }
            if(mode==='mixed'){
              // A same-delivery revision of a previously mounted answer
              // invalidates the pure prepend, including the old row text.
              const old=list.firstElementChild;
              old.querySelector('.whitespace-pre-wrap').textContent='同批修正的问题';
              const reply=old.querySelector('[data-message-author-role=assistant]');
              reply.dataset.messageId='same-batch-revision';
              reply.querySelector('.markdown').textContent='同批修正的回答';
            }
            list.prepend(...older.splice(-batch));
          };
          // Some hosts mount the prefix in the very same scroll event.
          if(mode==='immediate')fixture.release();
          else if(mode!=='choice')setTimeout(fixture.release,100);
        };
        if(mode==='button'||mode==='choice'){
          for(const hidden of [true,false]){
            const b=document.createElement('button');
            b.dataset.loadEarlier='';b.hidden=hidden;b.textContent='加载更多';
            b.onclick=hidden?()=>fixture.wrong++:request;document.querySelector('main').append(b);
          }
        }else{
          host.addEventListener('scroll',()=>{if(host.scrollTop<=0)request()});
        }
      },{once:true}),{mode,total,initial,batch});
      await open();
      const nav=r.locator('nav'),cards=nav.locator('.turn'),scroll=p.locator('#scroll');
      const selected=()=>nav.locator('.turn[aria-current=true]').getAttribute('data-td-turn');
      const current=mode==='shift'?total-batch:total;
      await cards.nth(current-total+initial-1).click();
      await d.fill('正在修改的草稿');await d.evaluate(el=>el.setSelectionRange(1,4,'backward'));
      if(!short)await scroll.evaluate(el=>el.scrollTop=380);
      await nav.evaluate(el=>el.scrollTop=el.scrollHeight);
      await frame(p);
      assert.equal(await cards.count(),initial);
      assert.equal(await selected(),'turn-'+(2*current-1));
      const y=short?0:380;
      assert.equal(await scroll.evaluate(el=>el.scrollTop),y);
      if(short){
        for(const region of [nav,scroll])assert.ok(await region.evaluate(el=>el.scrollHeight<=el.clientHeight));
      }
      await p.evaluate(()=>fixture.armed=true);
      await p.waitForTimeout(230);
      assert.equal(await p.evaluate(()=>fixture.requests),0,'Opening the reader must not crawl the chat');
      for(let page=1;page<=pages;page++){
        if(mode==='keyboard'){
          await nav.evaluate(n=>{n.tabIndex=-1;n.focus({preventScroll:true})});
          await p.keyboard.press('Home');
        }else await up(p,nav);
        await p.waitForFunction(n=>fixture.requests>=n,page);
        if(mode==='shift'){
          // Equal-length slide, no explicit suffix flag. The visible historic
          // tail must not become the authority to deliver an unsent question.
          await wait(()=>!!fixture.tail);await frame(p);
          if(await d.isVisible())await d.press('Enter');
          await p.waitForTimeout(280);
          assert.deepEqual(await sent(),[]);
          await p.evaluate(()=>list.append(...fixture.tail));
          await d.waitFor();await r.locator('.send:enabled').waitFor();
          assert.equal(await d.inputValue(),'正在修改的草稿');
          assert.equal(await selected(),'turn-'+(2*current-1));
          assert.deepEqual(await sent(),[]);
          return;
        }else if(mode==='stalled'){
          // No new prefix. Layout changes and an unrelated node must not start a retry loop.
          await p.evaluate(()=>list.append(document.createElement('span')));
          await p.waitForTimeout(1700);
          assert.equal(await cards.count(),initial);
        }else{
          if(mode==='choice'){
            await wait(()=>!!fixture.release);
            await cards.nth(1).click();
            const early=await p.evaluate(()=>new Promise(done=>{
              const box=document.getElementById('scroll');
              const top=()=>box.querySelector('[data-td-answer] .markdown').getBoundingClientRect().top;
              const before=top();
              requestAnimationFrame(()=>done(top()-before));
              fixture.release();
            }));
            assert.ok(Math.abs(early)<2,'A late prefix displaced the new answer before the first paint: '+early);
          }
          const count=initial+page*batch;
          await p.waitForFunction(n=>document.getElementById('turndeck-root').shadowRoot
            .querySelectorAll('nav .turn').length>=n,count);
          await frame(p);
          const ids=await cards.evaluateAll(rows=>rows.map(row=>row.dataset.tdTurn));
          if(mode==='wrapper'){
            assert.equal(new Set(ids).size,total);
            assert.equal(await cards.last().getAttribute('aria-current'),'true');
          }else assert.deepEqual(ids,Array.from({length:count},(_,i)=>'turn-'+(2*(total-count+i)+1)));
          if(mode==='long'||mode==='button'){
            const [id,top]=await p.evaluate(()=>fixture.anchor);
            const after=await nav.locator('[data-td-turn="'+id+'"]').evaluate(el=>el.getBoundingClientRect().top);
            assert.ok(Math.abs(after-top)<2,'The old first question jumped after a prepend');
          }
          await p.waitForTimeout(240);
        }
        assert.deepEqual(await p.evaluate(()=>[fixture.requests,fixture.overlaps,fixture.wrong]),[page,0,0],
          'Only one native load per gesture, never a hidden button or an idle loop');
        const active=mode==='choice'?total-initial+2:total;
        if(mode!=='wrapper')assert.equal(await selected(),'turn-'+(active*2-1));
        assert.equal(await p.locator('[data-td-answer]:visible').getAttribute('data-turn-id'),'turn-'+active*2);
        assert.ok(Math.abs(await scroll.evaluate(el=>el.scrollTop)-(mode==='choice'?0:y))<2);
        assert.deepEqual(await d.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd,el.selectionDirection]),
          ['正在修改的草稿',1,4,'backward']);
        assert.deepEqual(await sent(),[]);
      }
      if(mode==='stalled'){
        await up(p,nav);
        await p.waitForTimeout(720);
        assert.equal(await p.evaluate(()=>fixture.requests),1,'No automatic retry while waiting');
        await up(p,nav);await p.waitForTimeout(220);
        assert.equal(await p.evaluate(()=>fixture.requests),2,'A fresh gesture must not keep a stalled request alive');
      }
      if(mode==='mixed'){
        assert.equal(await cards.nth(batch).textContent(),'同批修正的问题');
        await cards.nth(batch).click();
        assert.equal(await p.locator('[data-td-answer]:visible .markdown').textContent(),'同批修正的回答');
      }
      if(mode==='long'||mode==='wrapper'||mode==='mixed'){
        // Verify the oldest page is actionable, then return to the original line.
        await cards.first().click();
        assert.equal(await p.locator('[data-td-answer]:visible .markdown').textContent(),'回答 1');
        await cards.last().click();await frame(p);
        assert.ok(Math.abs(await scroll.evaluate(el=>el.scrollTop)-y)<2);
        assert.equal(await d.inputValue(),'正在修改的草稿');assert.deepEqual(await sent(),[]);
      }
    });
  }
  check('I157-history-rebind-during-press',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let n=1;n<=5;n++){append('user','问题 '+n);append('assistant','回答 '+n)}
    },{once:true}));
    await open();
    const nav=r.locator('nav'),first=nav.locator('.turn').first(),last=nav.locator('.turn').last();
    await last.click();await d.fill('保留原稿');
    for(const mode of ['edit','reply','space','roundtrip','unrelated']){
      await last.click();
      const key=mode==='space';
      if(key){await first.focus();await p.keyboard.down('Space')}
      else {await first.hover();await p.mouse.down()}
      await p.evaluate(mode=>{
        const q=list.children[0].firstChild,a=list.children[1].firstChild;
        if(mode==='edit')q.firstChild.textContent='问题 甲';
        else if(mode==='unrelated')list.children[6].firstChild.firstChild.textContent='问题 乙';
        else {a.dataset.messageId='revised-'+mode;a.firstChild.textContent='修订 '+mode}
      },mode);
      await frame(p);
      if(mode==='roundtrip'){
        await p.evaluate(()=>{list.children[1].firstChild.dataset.messageId='revised-space'});
        await frame(p);
      }
      if(key)await p.keyboard.up('Space');else await p.mouse.up();
      await frame(p);
      const current=()=>nav.locator('.turn[aria-current=true]').innerText();
      assert.equal(await current(),mode==='edit'?'问题 5':'问题 甲',mode);
      if(mode==='reply'||mode==='space'||mode==='roundtrip')assert.equal(await p.locator('[data-td-answer]:visible .markdown').innerText(),'修订 '+mode,mode);
      // No quarantine interval. A fresh action on the new version works immediately.
      if(key)await first.press('Enter');else await first.click();
      assert.equal(await current(),'问题 甲');
      assert.equal(await d.inputValue(),'保留原稿');assert.deepEqual(await sent(),[]);
    }
  });
  for(const mode of ['reply','prompt','space','enter','touch','same-batch','dil','stream','unrelated',
      'remove-id','prompt-back','prompt-text','same-text','reply-back','stream-redraw']){
    check('I157-history-rebind-at-release-'+mode,async({p,r,d,open,sent})=>{
      await p.addInitScript(mode=>document.addEventListener('DOMContentLoaded',()=>{
        list.replaceChildren();
        for(let n=1;n<=5;n++){append('user','问题 '+n);append('assistant','回答 '+n)}
        if(mode==='dil'){
          const g=document.createElement('div');g.dataset.turnTranscript='';
          g.innerHTML='<div data-transcript-key="q"><div data-accepted-prompt-id="p"><div data-user-message-bubble>问题 1</div></div></div>'+
            '<div data-transcript-key="a"><div data-chatgpt-assistant-response data-dil-message-id="v1">回答 1</div></div>';
          list.children[0].remove();list.children[0].replaceWith(g);
        }
      },{once:true}),mode);
      await open();
      const nav=r.locator('nav'),first=nav.locator('.turn').first(),last=nav.locator('.turn').last();
      await last.click();await d.fill('保留原稿');await first.focus();
      // No frame between the host's last change and the native button click.
      await p.evaluate(mode=>{
        const event=mode==='space'?'keyup':mode==='enter'?'keydown':'pointerup';
        window.addEventListener(event,()=>{
          const q=list.children[0].firstChild,a=list.children[1].firstChild;
          if(mode==='dil')list.querySelector('[data-dil-message-id]').dataset.dilMessageId='v2';
          else if(mode==='stream')a.firstChild.append(' 后续');
          else if(mode==='unrelated')list.children[5].firstChild.dataset.messageId='other';
          else if(mode==='prompt')q.firstChild.textContent='编辑后';
          else if(mode==='prompt-text'||mode==='same-text'){
            const text=q.firstChild.firstChild,saved=text.data;
            text.data=mode==='prompt-text'?'暂时改变':saved;text.data=saved;
          }else if(mode==='prompt-back'){
            const saved=q.firstChild.textContent;
            q.firstChild.textContent='暂时改变';q.firstChild.textContent=saved;
          }else if(mode==='reply-back'||mode==='stream-redraw'){
            const fresh=a.cloneNode(true);
            if(mode==='reply-back')fresh.dataset.messageId='other';
            else fresh.firstChild.append(' 后续');
            a.replaceWith(fresh);
            if(mode==='reply-back')fresh.replaceWith(a);
          }else if(mode==='remove-id'){
            const saved=a.dataset.messageId;
            delete a.dataset.messageId;a.dataset.messageId=saved;
          }else if(mode==='same-batch'){
            const saved=a.dataset.messageId;
            a.dataset.messageId='other';a.dataset.messageId=saved;
          }else a.dataset.messageId='revised';
        },{capture:true,once:true});
      },mode);
      if(mode==='space'||mode==='enter')await p.keyboard.press(mode==='space'?'Space':'Enter');
      else if(mode==='touch'){
        const session=await p.context().newCDPSession(p),b=await first.boundingBox();
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
        await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await session.detach();
      }else await first.click();
      await frame(p);
      const current=()=>nav.locator('.turn[aria-current=true]').innerText();
      // Only a different question at release is a different click target.
      assert.equal(await current(),mode==='prompt'?'问题 5':'问题 1',mode);
      await first.click();
      assert.equal(await current(),mode==='prompt'?'编辑后':'问题 1');
      assert.equal(await d.inputValue(),'保留原稿');assert.deepEqual(await sent(),[]);
    });
  }
  check('I157-history-rebind-overlap',async({p,r,d,open,sent})=>{
    await open();
    const nav=r.locator('nav'),first=nav.locator('.turn').first(),last=nav.locator('.turn').last();
    await last.click();await d.fill('保留原稿');
    await first.hover();await p.mouse.down();
    await p.evaluate(()=>{list.children[1].firstChild.dataset.messageId='new'});
    await frame(p);
    // A separate keyboard action cannot revive the stale pointer.
    await last.press('Enter');
    await p.mouse.up();await frame(p);
    assert.equal(await first.getAttribute('aria-current'),'false');
    await first.click();
    assert.equal(await first.getAttribute('aria-current'),'true');
    assert.equal(await d.inputValue(),'保留原稿');assert.deepEqual(await sent(),[]);
  });
  check('I157-history-late-wheel',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let n=1;n<=40;n++){append('user','问题 '+n);append('assistant','回答 '+n)}
      const b=document.createElement('button');b.dataset.loadEarlier='';b.textContent='加载更多';
      fixture.loads=0;b.onclick=()=>fixture.loads++;document.querySelector('main').append(b);
    },{once:true}));
    await open();
    const nav=r.locator('nav'),cards=nav.locator('.turn');
    await cards.last().click();await d.fill('保留原稿');
    await nav.evaluate(n=>n.scrollTop=680);await frame(p);
    const client=await p.context().newCDPSession(p),box=await nav.boundingBox();
    const wheel=timestamp=>client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:box.x+60,
      y:box.y+90,deltaX:0,deltaY:-180,timestamp});
    const previous=await p.evaluate(()=>Date.now()/1000);
    await cards.nth(16).click();
    assert.equal(await nav.evaluate(n=>n.scrollTop),680);
    // Force reversed dispatch with real inputs, without relying on a slow frame.
    await wheel(previous);await frame(p);
    assert.equal(await nav.evaluate(n=>n.scrollTop),500);
    assert.equal(await p.evaluate(()=>fixture.loads),0);
    await wheel();await frame(p);
    assert.equal(await nav.evaluate(n=>n.scrollTop),320);
    assert.equal(await p.evaluate(()=>fixture.loads),1);
    assert.equal(await nav.locator('.turn[aria-current=true]').innerText(),'问题 17');
    assert.equal(await d.inputValue(),'保留原稿');assert.deepEqual(await sent(),[]);
  });
  check('I157-history-reverse-delivery',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let n=1;n<=40;n++){append('user','问题 '+n);append('assistant','回答 '+n)}
    },{once:true}));
    await open();
    const nav=r.locator('nav'),cards=nav.locator('.turn'),client=await p.context().newCDPSession(p);
    await cards.last().click();await d.fill('保留草稿');
    const b=await nav.boundingBox(),x=b.x+b.width/2,y=b.y+100;
    for(const [top,count] of [[39,1],[0,1],[360,1],[39,2]]){
      await nav.evaluate((n,t)=>n.scrollTop=t,top);await frame(p);
      const timestamp=await p.evaluate(()=>Date.now()/1000);
      const point=await nav.evaluate(n=>{
        const edge=n.getBoundingClientRect().top;
        const item=[...n.querySelectorAll('.turn')].find(b=>b.getBoundingClientRect().top>edge+40);
        const r=item.getBoundingClientRect();
        return {x:r.right-22,y:r.top+r.height/2,chosen:item.innerText};
      });
      const {chosen}=point;
      await p.mouse.click(point.x,point.y);
      await p.mouse.move(x,y);
      for(let i=0;i<count;i++){await p.mouse.wheel(0,162);await frame(p)}
      assert.equal(await nav.evaluate(n=>n.scrollTop),top+162*count);
      await client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:-162,timestamp});
      await frame(p);
      assert.equal(await nav.evaluate(n=>n.scrollTop),Math.max(0,top-162)+162*count,'Late delta undid the reversal');
      assert.equal(await nav.locator('.turn[aria-current=true]').innerText(),chosen);
      assert.equal(await p.locator('[data-td-answer] .markdown').innerText(),chosen.replace('问题','回答'));
    }
    assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
  });
  for(const kind of ['repick','reverse','between','held'])check('I157-history-reorder-'+kind,async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let n=1;n<=40;n++){append('user','问题 '+n);append('assistant','回答 '+n)}
    },{once:true}));
    await open();
    const nav=r.locator('nav'),client=await p.context().newCDPSession(p);
    await d.fill('保留草稿');
    await nav.evaluate(n=>n.scrollTop=39);await frame(p);
    const base=await p.evaluate(()=>Date.now()/1000-.05);
    const {x,y}=await nav.boundingBox();
    const move=(dy,ms)=>client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:x+100,y:y+110,
      deltaX:0,deltaY:dy,timestamp:base+ms/1000});
    const hit=async()=>{
      const point=await nav.evaluate(n=>{
        const edge=n.getBoundingClientRect().top;
        const b=[...n.querySelectorAll('.turn')].find(b=>b.getBoundingClientRect().top>edge+50);
        const r=b.getBoundingClientRect();
        return {x:r.right-25,y:r.top+r.height/2,q:b.innerText};
      });
      await p.mouse.move(point.x,point.y);
      return point.q;
    };
    let chosen=await hit();await p.mouse.down();await p.mouse.up();
    const t=await p.evaluate(()=>Date.now()/1000);
    await move(162,(t-base)*1000);await frame(p);
    assert.equal(await nav.evaluate(n=>n.scrollTop),201);
    if(kind!=='reverse'){
      chosen=await hit();await p.mouse.down();
      if(kind!=='held')await p.mouse.up();
    }
    if(kind==='reverse'||kind==='between'){
      await move(kind==='reverse'?-54:162,(t-base)*1000+18);await frame(p);
    }
    await move(-162,0);await frame(p);
    if(kind==='held'){
      assert.equal(await nav.evaluate(n=>n.scrollTop),201);
      await p.mouse.up();await frame(p);
    }
    const expected=kind==='reverse'?108:kind==='between'?324:162;
    assert.equal(await nav.evaluate(n=>n.scrollTop),expected,'Arrival order changed the final displacement');
    assert.equal(await nav.locator('.turn[aria-current=true]').innerText(),chosen);
    assert.equal(await p.locator('[data-td-answer] .markdown').innerText(),chosen.replace('问题','回答'));
    assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
  });
  for(const mode of ['ready','limited','repick','inflight','resume','shell'])check('I157-history-reserve-'+mode,async({p,r,d,open,sent})=>{
    await p.addInitScript(require('./history-pace.cjs').install,{total:120,initial:24,batch:12,delay:100,fromOpen:mode==='shell'});
    await open();
    const nav=r.locator('nav'),cards=nav.locator('.turn');
    const position=()=>cards.last().evaluate(b=>b.getBoundingClientRect().top);
    if(mode!=='shell'){
      await cards.last().click();await d.fill('保留草稿');
      await r.locator('.more').click();await r.locator('.collapse-action').click();
      await p.evaluate(limited=>{
        if(limited)document.querySelector('main').dataset.rateLimited='true';
        pace.armed=true;
      },mode==='limited');
      await r.locator('.restore').click();
    }
    const y=await position();
    if(mode==='repick'||mode==='resume'){
      await cards.nth(22).click();
      if(mode==='resume'){
        const b=await nav.boundingBox();
        await p.mouse.move(b.x+110,b.y+120);
      }
    }
    if(mode==='inflight'){
      const b=await nav.boundingBox();
      await p.mouse.move(b.x+110,b.y+120);await p.mouse.wheel(0,-120);
    }
    await p.waitForTimeout(470);
    const count=mode==='limited'?0:mode==='repick'||mode==='inflight'?1:3;
    assert.deepEqual(await p.evaluate(()=>[pace.pages.length,pace.overlap]),[count,0]);
    assert.equal(await cards.count(),24+count*12);
    assert.ok(Math.abs(await position()-y-(mode==='inflight'?120:0))<1,'Preparation displaced an existing question');
    if(mode!=='shell'){
      const n=mode==='repick'||mode==='resume'?119:120;
      assert.equal(await nav.locator('.turn[aria-current=true]').innerText(),'问题 '+n);
      assert.equal(await p.locator('[data-td-answer] .markdown').innerText(),'回答 '+n);
      assert.equal(await d.inputValue(),'保留草稿');
    }
    assert.deepEqual(await sent(),[]);
  });
  check('I157-history-undelivered-boundary',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let i=0;i<24;i++){
        const g=document.createElement('div');g.dataset.virtualizedTurn='';
        append('user','问题 '+i);append('assistant','回答 '+i+(i===23?'。长文'.repeat(1800):''));
        g.append(list.children[list.children.length-2],list.lastElementChild);
        list.append(g);
      }
      list.dataset.virtualizedTurnsAbove='true';
    },{once:true}));
    await open();
    const nav=r.locator('nav'),host=p.locator('#scroll');
    await nav.locator('.turn').last().click();await d.fill('保留草稿');
    await host.evaluate(el=>el.scrollTop=350);await frame(p);
    const y=await host.evaluate(el=>{
      const start=el.scrollTop;
      fixture.requests=0;
      el.addEventListener('scroll',()=>{if(!el.scrollTop){fixture.requests++;el.scrollTop=start}});
      window.addEventListener('wheel',()=>{
        fixture.probed=el.scrollTop===0;el.scrollTop=start;
      },{once:true,passive:true});
      return start;
    });
    assert.ok(y>0);
    await up(p,nav);await frame(p);await frame(p);
    assert.equal(await p.evaluate(()=>fixture.probed),true);
    assert.equal(await p.evaluate(()=>fixture.requests),0);
    await up(p,nav);await frame(p);await frame(p);
    assert.equal(await p.evaluate(()=>fixture.requests),1,'An undelivered probe blocked a new gesture');
    await up(p,nav);await frame(p);
    assert.equal(await p.evaluate(()=>fixture.requests),1,'Repeated a delivered request');
    assert.equal(await host.evaluate(el=>el.scrollTop),y);
    assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
  });
  check('I157-history-wheel-during-press',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let n=1;n<=40;n++){append('user','问题 '+n);append('assistant','回答 '+n)}
    },{once:true}));
    await open();
    const nav=r.locator('nav'),cards=nav.locator('.turn'),client=await p.context().newCDPSession(p);
    await cards.last().click();await d.fill('保留草稿');
    await nav.evaluate(n=>n.scrollTop=680);await frame(p);
    const b=await cards.nth(16).boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
    await p.mouse.move(x,y);
    const timestamp=await p.evaluate(()=>Date.now()/1000);
    await p.mouse.down();
    await nav.evaluate(n=>n.addEventListener('wheel',e=>fixture.received=e.isTrusted,{once:true}));
    await client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:-54,timestamp});
    await p.waitForFunction(()=>fixture.received);await frame(p);
    const still=await nav.evaluate(n=>n.scrollTop);
    await p.mouse.up();await frame(p);
    assert.equal(still,680,'An earlier wheel displaced the pressed question before release');
    assert.equal(await nav.locator('.turn[aria-current=true]').innerText(),'问题 17');
    assert.equal(await p.locator('[data-td-answer] .markdown').innerText(),'回答 17');
    assert.equal(await nav.evaluate(n=>n.scrollTop),626,'The late movement must be consumed exactly once');
    const old=await p.evaluate(()=>Date.now()/1000);
    await p.mouse.down();
    await client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:-54,timestamp:old});
    await frame(p);await p.mouse.wheel(0,162);await frame(p);await p.mouse.up();await frame(p);
    assert.equal(await nav.evaluate(n=>n.scrollTop),734,'A new movement discarded the preceding packet');
    assert.equal(await nav.locator('.turn[aria-current=true]').innerText(),'问题 17');
    assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
  });
  check('I157-history-stationary-release',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let n=1;n<=40;n++){append('user','问题 '+n);append('assistant','回答 '+n)}
    },{once:true}));
    await open();const nav=r.locator('nav'),cards=nav.locator('.turn');
    await cards.last().click();await d.fill('原稿');
    const point=await nav.evaluate(n=>{
      n.scrollTop=0;
      const [a,b]=n.querySelectorAll('.turn'),box=a.getBoundingClientRect();
      const row=b.getBoundingClientRect().top-box.top;
      fixture.hits=[];
      for(const kind of ['pointerdown','pointerup','click'])n.addEventListener(kind,e=>{
        if(!e.isTrusted)return;
        const button=e.composedPath().find(el=>el.classList?.contains('turn'));
        fixture.hits.push([kind,button?.textContent??'gap',e.detail]);
      },true);
      return {x:box.right-25,y:box.top+box.height/2,row};
    });
    const verifySelection=async n=>{
      assert.equal(await nav.locator('.turn[aria-current=true]').innerText(),'问题 '+n);
      assert.equal(await p.locator('[data-td-answer] .markdown').innerText(),'回答 '+n);
      assert.equal(await d.inputValue(),'原稿');assert.deepEqual(await sent(),[]);
    };
    // Real inputs at one screen position. The rail moves between down
    // and up. A click on their common ancestor cannot select either row.
    for(const [drag,distance,down] of [[true,1,'问题 2'],[false,3,'问题 4'],[false,2.5,'gap'],[false,1,'问题 2']]){
      await p.mouse.move(point.x,point.y);
      await nav.evaluate((n,h)=>{n.scrollTop=h;fixture.hits=[]},distance*point.row+1);await frame(p);
      await nav.evaluate(el=>el.addEventListener('wheel',()=>fixture.wheel=true,{once:true,passive:true}));
      await p.mouse.wheel(0,-1);
      await p.waitForFunction(()=>{if(fixture.wheel){fixture.wheel=false;return true}});
      await p.mouse.down();
      if(drag)await p.mouse.move(point.x-6,point.y);
      await nav.evaluate(n=>n.scrollTop=0);
      await p.mouse.up();await frame(p);
      assert.deepEqual(await p.evaluate(()=>fixture.hits.map(([kind,id])=>[kind,id])),
        [['pointerdown',down],['pointerup','问题 1'],['click','gap']]);
      await verifySelection(40);
    }
    // A subsequent wheel cannot complete a click in the gap.
    await nav.evaluate((n,row)=>{n.scrollTop=row/2;fixture.hits=[]},point.row);await frame(p);
    await p.mouse.click(point.x,point.y);
    await p.mouse.wheel(0,-point.row);
    await p.waitForFunction(()=>document.querySelector('#turndeck-root').shadowRoot.querySelector('nav').scrollTop===0);
    await frame(p);
    assert.deepEqual(await p.evaluate(()=>fixture.hits.map(([kind,id])=>[kind,id])),
      [['pointerdown','gap'],['pointerup','gap'],['click','gap']]);
    await verifySelection(40);
    // A removed native pair invalidates the original button. The new
    // row at this point must not receive a click intended for that pair.
    await p.evaluate(()=>fixture.hits=[]);
    await p.mouse.down();
    await p.evaluate(()=>{list.firstElementChild.remove();list.firstElementChild.remove()});
    await p.waitForFunction(()=>document.querySelector('#turndeck-root').shadowRoot
      .querySelector('nav .turn')?.textContent==='问题 2');
    // A verified saved copy of #1 may now occupy the original slot.
    // Put the actual next web button under the still-held pointer.
    await nav.evaluate((n,y)=>{
      const b=n.querySelector('.turn').getBoundingClientRect();
      n.scrollTop+=b.top+b.height/2-y;
    },point.y);
    await frame(p);
    await p.mouse.up();await frame(p);
    assert.deepEqual(await p.evaluate(()=>fixture.hits.slice(0,2).map(([kind,id])=>[kind,id])),
      [['pointerdown','问题 1'],['pointerup','问题 2']]);
    await verifySelection(40);
    // Normal hits stay synchronous. Enter and Space activate the currently
    // focused button without requiring any pointer history.
    await p.evaluate(()=>fixture.hits=[]);
    await p.mouse.click(point.x,point.y);
    assert.deepEqual(await p.evaluate(()=>fixture.hits.map(([kind,id])=>[kind,id])),
      [['pointerdown','问题 2'],['pointerup','问题 2'],['click','问题 2']]);
    await verifySelection(2);
    for(const [key,n] of [['Enter',3],['Space',4]]){
      await cards.nth(n-2).focus();
      await p.evaluate(()=>fixture.hits=[]);
      await p.keyboard.press(key);
      assert.deepEqual(await p.evaluate(()=>fixture.hits),[['click','问题 '+n,0]]);
      await verifySelection(n);
    }
  });
  // Delay the first batch until the subsequent input has actually arrived.
  // Extra upward motion at zero should survive that wait, but a single
  // probe, reverse gesture or explicit selection never walks the thread.
  async function openContinuous(p,open,count){
    // A default layout change must no longer switch an already open tab.
    // Seed only this disposable profile, restore it even on a failed open.
    const ctx=p.context(),worker=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'))||
      await ctx.waitForEvent('serviceworker',w=>w.url().endsWith('/session.js'));
    const saved=await worker.evaluate(async()=>{
      const before=await chrome.storage.local.get('readerOptions');
      await chrome.storage.local.set({readerOptions:{draftLimit:3,rememberReading:true,
        ...before.readerOptions,mode:'continuous'}});
      return before;
    });
    try{
      await open();
      await p.waitForFunction(n=>document.querySelectorAll('[data-td-answer]').length===n,count);
    }finally{
      await worker.evaluate(before=>Object.hasOwn(before,'readerOptions')?
        chrome.storage.local.set(before):chrome.storage.local.remove('readerOptions'),saved);
    }
  }
  check('I157-continuous-selection-window',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      list.replaceChildren();
      for(let i=1;i<=6;i++){append('user','继续');append('assistant','回答 '+i)}
      const nodes=[...list.children];
      fixture.groups=[0,2,4,6,8,10].map(i=>{
        const g=document.createElement('div');g.dataset.virtualizedTurn='';
        g.append(nodes[i],nodes[i+1]);return g;
      });
      list.append(...fixture.groups.slice(2));
    },{once:true}));
    await openContinuous(p,open,4);
    const current=r.locator('nav .turn[aria-current=true]');
    await r.locator('[data-td-turn="turn-11"]').click();await d.fill('保留草稿');
    await d.evaluate(el=>{
      fixture.field=el;fixture.transitions=0;
      new MutationObserver(rs=>fixture.transitions+=rs.length)
        .observe(document.documentElement,{attributeFilter:['data-td-active']});
      // Native history can slide without a rail gesture or a change of URL.
      list.replaceChildren(...fixture.groups.slice(0,4));
    });
    await frame(p);
    assert.equal(await p.evaluate(()=>fixture.transitions),0,'Native history closed the reader');
    assert.ok(await d.evaluate(el=>el===fixture.field&&el.getRootNode().activeElement===el));
    assert.ok(await r.locator('.send').isDisabled());
    await d.press('Enter');assert.deepEqual(await sent(),[]);
    await r.locator('[data-td-turn="turn-5"]').click();
    assert.equal(await current.getAttribute('data-td-turn'),'turn-5');
    assert.equal(await p.evaluate(()=>fixture.transitions),0);
    // Explicit return while the site still holds a partial range should
    // not hide the only way back. The missing tail still prevents sending.
    await require('./enter.cjs').leave(r);await frame(p);
    await r.locator('.entry').click();await frame(p);
    assert.equal(await current.getAttribute('data-td-turn'),'turn-5');
    assert.equal(await p.evaluate(()=>fixture.transitions),2);
    assert.ok(await r.locator('.send').isDisabled());
    await p.evaluate(()=>list.append(...fixture.groups.slice(4)));
    await r.locator('.send:enabled').waitFor();await frame(p);
    assert.equal(await current.getAttribute('data-td-turn'),'turn-5');
    assert.equal(await p.evaluate(()=>fixture.transitions),2);
    assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
  });
  check('I157-continuous-native-slot',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('main').dataset.appShellMainSurface='';
      list.replaceChildren();
      const outer=document.createElement('div'),native=document.createElement('div');
      outer.append(native);list.append(outer);
      for(let i=1;i<=4;i++){
        const box=document.createElement('div');
        box.dataset.virtualizedTurn='';box.style='height:360px;contain:size;overflow:clip;margin-top:12px';
        box.innerHTML='<div data-turn-transcript><div data-transcript-key="user-'+i+'"><div data-accepted-prompt-id="accepted-'+i+'"><div data-user-message-bubble>问题 '+i+'</div></div></div>'+
          '<div data-transcript-key="assistant-'+i+'"><div data-chatgpt-assistant-response><div data-dil-response style="height:360px">回答 '+i+'</div></div></div></div>';
        native.append(box);
      }
      fixture.row=native.children[0];fixture.body=fixture.row.querySelector('[data-dil-response]');
      fixture.native=native;
      outer.style.height='1500px';
    },{once:true}));
    await openContinuous(p,open,4);
    const cards=r.locator('nav .turn'),box=p.locator('#scroll');
    await cards.nth(1).click();await d.fill('保留这一稿');await frame(p);
    const original=await box.evaluate(el=>[el.scrollTop,el.querySelectorAll('[data-td-answer]')[1].getBoundingClientRect().top]);
    const samples=await box.evaluate(async el=>{
      const out=[];
      for(let i=0;i<4;i++){
        const shell=fixture.row.querySelector('[data-chatgpt-assistant-response]');
        fixture.body.remove();fixture.row.style.height='1px';
        // A mounted response shell can retain a nonzero action-bar
        // height although none of the actual response body is present.
        shell.style.minHeight='16px';
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
        out.push([el.scrollTop,el.querySelectorAll('[data-td-answer]')[1].getBoundingClientRect().top]);
        shell.style.removeProperty('min-height');shell.append(fixture.body);fixture.row.style.height='360px';
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
        out.push([el.scrollTop,el.querySelectorAll('[data-td-answer]')[1].getBoundingClientRect().top]);
      }
      return out;
    });
    assert.ok(samples.every(([y,top])=>Math.abs(y-original[0])<2&&Math.abs(top-original[1])<2),'Unloading a measured native slot changed the resting scroll position');
    await p.evaluate(()=>{fixture.body.style.height='240px';fixture.row.style.height='240px'});await frame(p);
    assert.equal(await p.locator('[data-virtualized-turn]').first().evaluate(el=>el.offsetHeight),240,'A real smaller response must shrink');
    await cards.first().click();await frame(p);
    assert.equal(await r.locator('.turn[aria-current=true]').getAttribute('data-td-turn'),await cards.first().getAttribute('data-td-turn'));
    assert.equal(await d.inputValue(),'保留这一稿');assert.deepEqual(await sent(),[]);
    await require('./enter.cjs').leave(r);
    assert.equal(await p.locator('[data-td-slot]').count(),0,'Native geometry was left behind after return');
  });
  check('I157-continuous-native-range',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('main').dataset.appShellMainSurface='';
      list.replaceChildren();
      const outer=document.createElement('div'),native=document.createElement('div');
      outer.dataset.virtualizedTurnsBelow='true';
      outer.style.height='1020px';outer.append(native);list.append(outer);
      for(let i=1;i<=4;i++){
        const box=document.createElement('div');
        box.dataset.virtualizedTurn='';box.style='height:240px;contain:size;overflow:clip;margin-top:12px';
        box.innerHTML='<div data-turn-transcript><div data-transcript-key="user-'+i+'"><div data-accepted-prompt-id="accepted-'+i+'"><div data-user-message-bubble>问题 '+i+'</div></div></div>'+
          '<div data-transcript-key="assistant-'+i+'"><div data-chatgpt-assistant-response><div data-dil-response style="height:240px">回答 '+i+'</div></div></div></div>';
        native.append(box);
      }
      fixture.range=outer;
    },{once:true}));
    await openContinuous(p,open,4);
    const cards=r.locator('nav .turn'),box=p.locator('#scroll');
    await cards.last().click();await d.fill('保留草稿');await frame(p);
    const line=()=>box.evaluate(el=>el.querySelectorAll('[data-td-answer]')[3].getBoundingClientRect().top-el.getBoundingClientRect().top);
    assert.ok(Math.abs(await line()-10)<2,'The selected line cannot reach its reading inset in a short native range');
    // The real host changes its estimated virtual height before the new
    // window is available. The passage must not move on a painted frame.
    const shifts=await box.evaluate(async el=>{
      const out=[];
      for(const height of [850,1350,900,1200,1020]){
        fixture.range.style.height=height+'px';
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
        out.push(el.querySelectorAll('[data-td-answer]')[3].getBoundingClientRect().top-el.getBoundingClientRect().top);
      }
      return out;
    });
    assert.ok(shifts.every(y=>Math.abs(y-10)<2),'The native range displaced the selected line: '+shifts);
    await cards.first().click();await frame(p);
    assert.ok(Math.abs(await box.evaluate(el=>el.querySelector('[data-td-answer]').getBoundingClientRect().top-el.getBoundingClientRect().top)-10)<2);
    assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
    await require('./enter.cjs').leave(r);
    assert.equal(await p.locator('[data-td-room]').count(),0,'Reader range left behind after exit');
  });
  for(const mode of ['prefix','supply','question','media','segment','rebase','rebase-late','rebase-cancel'])check('I157-continuous-native-'+mode,async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelector('main').dataset.appShellMainSurface='';
      list.replaceChildren();
      const outer=document.createElement('div'),native=document.createElement('div');
      native.style.marginTop='0px';outer.style.height='1600px';outer.append(native);list.append(outer);
      for(let i=1;i<=4;i++){
        const box=document.createElement('div');
        box.dataset.virtualizedTurn='';box.style='height:240px;contain:size;overflow:clip;margin-top:12px';
        box.innerHTML='<div data-turn-transcript><div data-transcript-key="user-'+i+'"><div data-accepted-prompt-id="accepted-'+i+'"><div data-user-message-bubble>问题 '+i+'</div></div></div>'+
          '<div data-transcript-key="assistant-'+i+'"><div data-chatgpt-assistant-response><div data-dil-response style="height:240px">回答 '+i+'</div></div></div></div>';
        native.append(box);
      }
      fixture.first=native.firstElementChild;fixture.native=native;
    },{once:true}));
    await openContinuous(p,open,4);
    const cards=r.locator('nav .turn'),box=p.locator('#scroll');
    await cards.nth(2).click();await d.fill('保留草稿');await frame(p);
    const expected=await box.evaluate(el=>el.scrollTop);
    if(mode!=='prefix'){
      // A windowed host mounts two shells. Leave the second empty until
      // the next frame. Returning immediately would evict both replies.
      await box.evaluate((el,mode)=>{
        const anchor=el.querySelectorAll('[data-td-answer]')[2],start=anchor.getBoundingClientRect().top;
        fixture.shifts=[];fixture.height=el.clientHeight;fixture.probes=0;
        const record=()=>fixture.shifts.push(anchor.getBoundingClientRect().top-start);
        el.addEventListener('scroll',()=>{
          if(el.scrollTop)return;
          if(++fixture.probes>1)return;
          const older=['a','b'].map(id=>{
            const g=fixture.first.cloneNode(true);
            for(const n of [g,...g.querySelectorAll('*')])
              for(const k of n.getAttributeNames())if(k.startsWith('data-td-'))n.removeAttribute(k);
            const question=g.querySelector('[data-accepted-prompt-id]');
            question.dataset.acceptedPromptId='earlier-'+id;
            if(mode==='question')question.firstElementChild.classList.add('markdown');
            question.firstElementChild.textContent='更早的问题 '+id;
            g.querySelectorAll('[data-transcript-key]').forEach(x=>x.dataset.transcriptKey+=id);
            if(mode==='segment'){
              const last=g.querySelector('[data-chatgpt-assistant-response]').parentElement;
              const part=last.cloneNode(true);
              part.dataset.transcriptKey+='-part';
              last.before(part);
            }
            g.querySelectorAll('[data-dil-response]')[mode==='segment'?1:0].textContent='';
            return g;
          });
          fixture.native.prepend(...older);
          const fill=i=>requestAnimationFrame(()=>{
            record();
            if(el.scrollTop===0){
              const content=older[i].querySelectorAll('[data-dil-response]')[mode==='segment'?1:0];
              if(mode==='media')content.append(document.createElement('canvas'));
              else content.textContent='更早的回答 '+i;
              if(!i)return fill(1);
              fixture.filled=true;
            }else older.forEach(n=>n.remove());
            fixture.finished=true;
          });
          fill(0);
        });
      },mode);
      await up(p,r.locator('nav'));await p.waitForFunction(()=>fixture.finished);await frame(p);
      const result=await box.evaluate(el=>({filled:!!fixture.filled,shifts:fixture.shifts,height:el.clientHeight-fixture.height}));
      assert.ok(result.filled,'The virtualizer evicted a partially filled batch');
      assert.equal(result.height,0);assert.ok(result.shifts.every(x=>Math.abs(x)<2),JSON.stringify(result));
      assert.equal(await cards.count(),6);
      if(mode.startsWith('rebase')){
        // After filling the first two replies the site evicts one and
        // only then publishes the new leading space. Never probe at zero.
        if(mode==='rebase-cancel')await cards.nth(4).click();
        await frame(p);
        assert.equal(await p.evaluate(()=>fixture.probes),1,'Probed before the site exposed a new range');
        await p.evaluate(async late=>{
          fixture.native.firstElementChild.remove();
          if(late)await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
          fixture.native.style.marginTop='720px';
        },mode==='rebase-late');
        if(mode!=='rebase-cancel'){
          await p.waitForFunction(()=>fixture.probes===2,null,{timeout:1400});
          await p.waitForFunction(()=>!document.querySelector('[data-td-window]'));
        }
        await frame(p);
        assert.equal(await p.evaluate(()=>fixture.probes),mode==='rebase-cancel'?1:2);
      }
      assert.equal(await r.locator('nav .turn[aria-current=true]').innerText(),'问题 3');
      assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
      assert.equal(await p.locator('[data-td-lift],[data-td-window]').count(),0);
      return;
    }
    const sample=await box.evaluate(async el=>{
      const out=[];
      for(let i=0;i<4;i++){
        fixture.first.remove();fixture.native.style.marginTop='76px';
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
        out.push(el.scrollTop);
        fixture.native.prepend(fixture.first);fixture.native.style.marginTop='0px';
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
        out.push(el.scrollTop);
      }
      return out;
    });
    assert.ok(sample.every(y=>Math.abs(y-expected)<2),'The leading virtual estimate changed the selected coordinate: '+sample);
    assert.equal(await d.inputValue(),'保留草稿');assert.deepEqual(await sent(),[]);
    await require('./enter.cjs').leave(r);
    assert.equal(await p.locator('[data-td-prefix]').count(),0);
    assert.equal(await p.locator('[data-virtualized-turn]').first().evaluate(el=>el.parentElement.style.marginTop),'0px');
  });
  check('I157-continuous-short-return',async({p,r,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelectorAll('.markdown')[0].querySelectorAll('p').forEach((el,i)=>{if(i>=4)el.remove()});
      const nodes=[...list.children];
      for(let i=0;i<nodes.length;i+=2){
        const group=document.createElement('div');group.dataset.virtualizedTurn='';
        group.append(nodes[i],nodes[i+1]);list.append(group);
      }
    },{once:true}));
    await openContinuous(p,open,3);
    const cards=r.locator('nav .turn'),box=p.locator('#scroll'),rect=await box.boundingBox();
    await cards.first().click();
    await p.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.4);await p.mouse.wheel(0,138);
    await p.waitForFunction(()=>document.querySelector('#scroll').scrollTop>100);
    await frame(p);
    await cards.nth(1).click();await frame(p);
    const shift=await box.evaluate(async el=>{
      const [previous,chosen]=el.querySelectorAll('[data-td-answer]');
      const top=chosen.getBoundingClientRect().top;
      const extra=document.createElement('div');extra.style.height='236px';
      previous.querySelector('.markdown').append(extra);
      await new Promise(done=>requestAnimationFrame(done));
      return chosen.getBoundingClientRect().top-top;
    });
    assert.ok(Math.abs(shift)<2,'Late content above the current answer displaced it');
    await cards.first().click();await frame(p);
    const fits=await box.evaluate(el=>{
      const a=el.querySelector('[data-td-answer]').getBoundingClientRect(),b=el.getBoundingClientRect();
      return a.top>=b.top-1&&a.bottom<=b.bottom+1;
    });
    assert.ok(fits,'A short answer should fit as a whole after reselection');
    await require('./enter.cjs').leave(r);await frame(p);
    await box.evaluate(el=>el.scrollTop=el.scrollHeight);await frame(p);
    await r.locator('.entry').click();await frame(p);
    assert.equal(await r.locator('nav .turn[aria-current=true]').getAttribute('data-td-turn'),'turn-1');
    assert.deepEqual(await sent(),[]);
  });
  check('I157-continuous-selection-rebase',async({p,r,d,open,sent})=>{
    await openContinuous(p,open,3);
    const cards=r.locator('nav .turn'),current=r.locator('nav .turn[aria-current=true]');
    const box=p.locator('#scroll'),rect=await box.boundingBox();
    await cards.nth(1).click();await cards.first().click();
    await p.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.4);await p.mouse.wheel(0,230);
    await p.waitForFunction(()=>document.querySelector('#scroll').scrollTop>200);
    await frame(p);
    const line=await box.evaluate(el=>el.scrollTop);
    await cards.nth(1).click();await cards.first().click();
    await p.waitForTimeout(420);
    assert.ok(Math.abs(await box.evaluate(el=>el.scrollTop)-line)<2);
    await box.evaluate(el=>el.scrollTop+=47);await frame(p);
    assert.ok(Math.abs(await box.evaluate(el=>el.scrollTop)-line)<2,'A partial rebase displaced the passage');
    // The host rebases after all initial paints. Only actual reader input
    // should authorize the ensuing scroll event to select another answer.
    const delta=await box.evaluate(el=>{
      const dy=el.querySelectorAll('[data-td-answer]')[1].getBoundingClientRect().top-el.getBoundingClientRect().top+120;
      el.scrollTop+=dy;return dy;
    });
    await frame(p);
    assert.equal(await current.getAttribute('data-td-turn'),'turn-1');
    assert.ok(Math.abs(await box.evaluate(el=>el.scrollTop)-line)<2,'The site displaced the selected passage');
    await p.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.4);await p.mouse.wheel(0,delta);
    await r.locator('[data-td-turn="turn-3"][aria-current=true]').waitFor();
    assert.ok(Math.abs(await box.evaluate(el=>el.scrollTop)-line-delta)<2);
    assert.equal(await d.inputValue(),'');assert.deepEqual(await sent(),[]);
  });
  check('I157-continuous-quote-visible-neighbour',async({p,r,d,open,sent,wait})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      document.querySelectorAll('.markdown p').forEach(el=>el.remove());
      const form=document.querySelector('form'),button=document.createElement('button');
      button.dataset.testid='ask-chatgpt-button';button.textContent='引用';
      button.style='position:fixed;right:120px;top:8px;z-index:100';
      document.body.append(button);button.onmousedown=e=>e.preventDefault();
      button.onclick=()=>{
        const box=document.createElement('div');
        box.dataset.testid='composer-quote';box.textContent=getSelection().toString();
        const source=getSelection().anchorNode.parentElement.closest('[data-message-id]');
        box.dataset.sourceMessageId=source.dataset.messageId;
        form.prepend(box);getSelection().removeAllRanges();
      };
      form.addEventListener('submit',()=>{
        const box=form.querySelector('[data-testid=composer-quote]');
        fixture.quote=[box?.textContent,box?.dataset.sourceMessageId];box?.remove();
      },true);
    }));
    await openContinuous(p,open,3);
    await r.locator('.turn').first().click();
    const current=r.locator('.turn[aria-current=true]'),first=await current.innerText();
    await d.fill('保留');await r.locator('[data-td-add]').click();await d.last().fill('追问');
    const heads=p.locator('[data-td-answer] h2');
    assert.ok(await heads.nth(1).evaluate(el=>el.getBoundingClientRect().bottom<innerHeight));
    const quote=async cross=>{
      await heads.evaluateAll((nodes,cross)=>{
        const range=new Range();range.selectNodeContents(nodes[1]);
        if(cross)range.setStart(nodes[0],0);
        getSelection().removeAllRanges();getSelection().addRange(range);
      },cross);
      await p.locator('[data-testid=ask-chatgpt-button]').click();
    };
    await quote(true);assert.equal(await r.locator('.quote').count(),0);
    await quote(false);
    assert.deepEqual(await r.locator('.quote span').allTextContents(),['光穿过大气的距离']);
    assert.equal(await current.innerText(),first);
    await d.last().press('Enter');await wait(()=>fixture.sent.length===1);
    assert.deepEqual(await sent(),['追问']);
    assert.deepEqual(await p.evaluate(()=>fixture.quote),['光穿过大气的距离','message-4']);
    assert.equal(await d.first().inputValue(),'保留');
  });
  for(const mode of ['burst','held','held-wheel','held-dual','held-late','held-idle','held-edit','held-rate','held-replace','short','flick','flick-press','throw','throw-end','flick-reverse','reverse','leave','edit','horizontal','first','opening','runway','carry','cross','reorder','reorder-up','reorder-up-pick','pick','limit','pace','reader','reader-limit','reader-exact'])check('I157-history-demand-'+mode,async({p,r,d,open,sent,wait})=>{
    const flick=mode.startsWith('flick');
    const initial=mode==='short'||flick?2:mode==='runway'?90:45,reader=mode.startsWith('reader');
    const several=['burst','held','held-wheel','held-dual','held-late','short','flick','throw','reader'].includes(mode),exact=mode==='reader-exact';
    await p.addInitScript(({initial,mode})=>document.addEventListener('DOMContentLoaded',()=>{
      const host=document.querySelector('#scroll'),older=[];
      list.replaceChildren();
      for(let i=1;i<=initial+30;i++){append('user','问题 '+i);append('assistant','回答 '+i)}
      const nodes=Array.from(list.children);
      for(let i=0;i<nodes.length;i+=2){
        const g=document.createElement('div');g.dataset.virtualizedTurn='';
        g.append(nodes[i],nodes[i+1]);older.push(g);
      }
      list.append(...older.splice(-initial));
      fixture.requests=0;fixture.overlap=0;fixture.distance=0;
      host.addEventListener('wheel',event=>{
        if(event.isTrusted&&fixture.armed)fixture.distance-=event.deltaY;
      },{passive:true,capture:true});
      const more=mode.startsWith('held')&&document.createElement('button');
      function request(){
        if(!fixture.armed)return;
        fixture.requests++;
        if(fixture.release||more&&more.disabled){fixture.overlap++;return}
        if(more)more.disabled=true;
        fixture.release=()=>{
          fixture.release=null;list.prepend(...older.splice(-3));
          if(!older.length||mode==='throw-end')list.dataset.virtualizedTurnsAbove='false';
          if(more&&fixture.requests>1)more.disabled=false;
        };
        if(fixture.requests>1&&!fixture.hold)setTimeout(fixture.release,55);
      }
      if(more){
        if(mode==='held-dual')list.dataset.virtualizedTurnsAbove='true';
        more.type='button';more.dataset.loadEarlier='';more.textContent='加载更多';
        more.onclick=request;document.querySelector('main').append(more);
        fixture.unlock=()=>{
          if(mode==='held-replace'){
            const other=more.cloneNode(true);other.onclick=request;other.disabled=false;more.replaceWith(other);
          }else more.disabled=false;
        };
      }else host.addEventListener('scroll',()=>{if(!host.scrollTop)request()});
    },{once:true}),{initial,mode});
    if(reader)await openContinuous(p,open,initial);else await open();
    const nav=r.locator('nav'),cards=nav.locator('.turn');
    // Start continuous reading at the first loaded answer.
    await (reader?cards.first():cards.last()).click();await d.fill('翻阅不影响编辑');
    if(reader)await frame(p);
    const region=reader?p.locator('#scroll'):nav;
    if(flick||mode.startsWith('throw')||mode==='carry'||mode==='runway'||mode.startsWith('reorder-up'))await p.evaluate(()=>document.querySelector('#thread-list').dataset.virtualizedTurnsAbove='true');
    if(mode==='runway')await region.evaluate(n=>n.scrollTop=n.clientHeight*4.4);
    else if(mode==='first'||mode==='opening')await region.evaluate((n,opening)=>{
      document.querySelector('#thread-list').dataset.virtualizedTurnsAbove='true';
      n.scrollTop=Math.round(opening?n.clientHeight*3.1:Math.min(n.clientHeight*1.05,600)+n.clientHeight*.65);
    },mode==='opening');
    else await region.evaluate((n,pace)=>n.scrollTop=pace?n.clientHeight*1.65:0,mode==='pace'||mode==='cross');
    await frame(p);
    const box=await region.boundingBox();await p.mouse.move(box.x+box.width*.5,box.y+box.height*.4);
    const supplied=await region.evaluate((el,hold)=>{
      fixture.armed=true;fixture.hold=hold;
      const groups=el.querySelectorAll('[data-virtualized-turn]');
      return hold?groups[3].getBoundingClientRect().top-groups[0].getBoundingClientRect().top:0;
    },exact);
    if(mode.startsWith('reorder-up')){
      const client=await p.context().newCDPSession(p);
      const height=await nav.evaluate(n=>{n.scrollTop=239;return n.scrollHeight});
      await frame(p);
      const timestamp=await p.evaluate(()=>Date.now()/1000-.01);
      await p.mouse.wheel(0,-280);await wait(()=>!!fixture.release);
      if(mode==='reorder-up-pick'){
        await cards.nth(2).click();await p.mouse.wheel(0,-20);await frame(p);
      }
      await client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:box.x+100,y:box.y+110,
        deltaX:0,deltaY:-40,timestamp});await frame(p);
      await p.evaluate(()=>fixture.release());await frame(p);
      const added=await nav.evaluate(n=>n.scrollHeight)-height;
      assert.equal(await nav.evaluate(n=>n.scrollTop),mode==='reorder-up-pick'?added-20:added+239-280-40);
      assert.equal(await p.evaluate(()=>fixture.requests),1);
      assert.equal(await d.inputValue(),'翻阅不影响编辑');assert.deepEqual(await sent(),[]);
      return;
    }
    if(mode==='reorder'){
      const client=await p.context().newCDPSession(p);
      const height=await nav.evaluate(n=>{n.scrollTop=239;return n.scrollHeight});
      await frame(p);await p.mouse.wheel(0,-200);await wait(()=>!!fixture.release);await frame(p);
      assert.equal(await nav.evaluate(n=>n.scrollTop),39);
      const timestamp=await p.evaluate(()=>Date.now()/1000);
      const target=cards.nth(2),chosen=await target.innerText();
      await target.click();await p.mouse.wheel(0,162);await frame(p);
      assert.equal(await nav.evaluate(n=>n.scrollTop),201);
      const queued=await p.evaluate(()=>Date.now()/1000);
      // An old packet was produced before the click but delivered after
      // the next page moved the old boundary. Only 39 px were available.
      await p.evaluate(()=>fixture.release());await frame(p);
      const added=await nav.evaluate(n=>n.scrollHeight)-height;
      assert.ok(added>0);
      assert.equal(await nav.evaluate(n=>n.scrollTop),added+201);
      await client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:box.x+100,y:box.y+110,
        deltaX:0,deltaY:-162,timestamp});await frame(p);
      assert.equal(await nav.evaluate(n=>n.scrollTop),added+162);
      assert.equal(await p.evaluate(()=>fixture.requests),1);
      // The next packet in source order may use the newly arrived rows,
      // even if the browser queued it during the mounting frame.
      await client.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:box.x+100,y:box.y+110,
        deltaX:0,deltaY:-270,timestamp:queued});await frame(p);
      assert.equal(await nav.evaluate(n=>n.scrollTop),added+162-270);
      assert.equal(await nav.locator('.turn[aria-current=true]').innerText(),chosen);
      assert.equal(await p.locator('[data-td-answer] .markdown').innerText(),chosen.replace('问题','回答'));
      assert.equal(await d.inputValue(),'翻阅不影响编辑');assert.deepEqual(await sent(),[]);
      return;
    }
    if(flick||mode.startsWith('throw')){
      assert.equal(await nav.evaluate(n=>n.scrollHeight<=n.clientHeight),flick);
      const stride=await cards.evaluateAll(rows=>rows[1].getBoundingClientRect().top-rows[0].getBoundingClientRect().top);
      await p.mouse.wheel(0,-Math.round(7*stride));
      await wait(()=>!!fixture.release);
      if(mode==='flick-press'){
        // Both windows fit in the rail. Clamping scrollTop to zero
        // cannot absorb the prepend without moving the pressed button.
        const original=await cards.first().elementHandle(),before=await original.boundingBox();
        await p.mouse.move(before.x+before.width/2,before.y+before.height/2);
        await p.mouse.down();
        await p.evaluate(()=>fixture.release());await frame(p);
        const after=await original.boundingBox();
        await p.mouse.up();await frame(p);
        assert.ok(Math.abs(after.y-before.y)<1,'Prepend moved a pressed question by '+(after.y-before.y));
        assert.equal(await original.getAttribute('aria-current'),'true');
        assert.equal(await p.locator('[data-td-answer] .markdown').innerText(),'回答 31');
        assert.equal(await cards.count(),5);
        assert.equal(await nav.evaluate(n=>n.scrollHeight-n.clientHeight),0);
        assert.equal(await p.evaluate(()=>fixture.requests),1);
        assert.equal(await d.inputValue(),'翻阅不影响编辑');assert.deepEqual(await sent(),[]);
        return;
      }
      if(mode==='flick-reverse'){
        await nav.evaluate(n=>n.addEventListener('wheel',e=>{if(e.deltaY>0)fixture.down=true},{once:true}));
        await p.mouse.wheel(0,80);await wait(()=>fixture.down);
      }
    }else if(mode==='runway'){
      // At this speed one page will be spent before it can arrive.
      // A reversal must still cancel the lead without moving the list.
      const client=await p.context().newCDPSession(p);
      const stamp=await p.evaluate(()=>Date.now()/1000-.05);
      for(const timestamp of [stamp,stamp+.0184]){
        await client.send('Input.dispatchMouseEvent',{type:'mouseWheel',timestamp,
          x:box.x+box.width/2,y:box.y+box.height*.4,deltaX:0,deltaY:-Math.round(box.height*.52)});
        await frame(p);
      }
      assert.ok(await nav.evaluate(n=>n.scrollTop>n.clientHeight*3));
      assert.equal(await p.evaluate(()=>fixture.requests),1,'Fast approach failed to reserve the following batch');
      await p.mouse.wheel(0,90);await frame(p);
    }else if(mode==='opening'){
      // A small motion at this distance should not start a probe. One
      // sizeable packet may prepare a page, never a chain of requests.
      await p.mouse.wheel(0,-8);await frame(p);
      assert.equal(await p.evaluate(()=>fixture.requests),0);
      await p.mouse.wheel(0,8);await frame(p);
      const stride=await cards.evaluateAll(rows=>rows[1].getBoundingClientRect().top-rows[0].getBoundingClientRect().top);
      await p.mouse.wheel(0,-3*stride);await frame(p);
      assert.equal(await p.evaluate(()=>fixture.requests),1,'A large first packet waited for a second event');
      assert.ok(await nav.evaluate(n=>n.scrollTop>n.clientHeight*2.5));
    }else if(mode==='first'){
      // A second packet this size would already reach the normal lead.
      // The first should prepare one page, without waiting for a second.
      await p.mouse.wheel(0,-Math.round(box.height*.4));
      await wait(()=>!!fixture.release);
      assert.ok(await nav.evaluate(n=>n.scrollTop>Math.min(n.clientHeight*1.05,600)));
    }else if(mode==='carry'){
      // A decelerating flick reaches the end of the supplied batch.
      // Its last few pixels predict crossing the remaining gap, without
      // enough speed to cover a second full batch. Release on the actual
      // wheel event so a slow test driver cannot change the stop time.
      await p.mouse.wheel(0,-130);await wait(()=>!!fixture.release);
      const stride=await nav.evaluate(n=>{
        const cards=n.querySelectorAll('.turn');
        let left=Math.round(cards[3].getBoundingClientRect().top-cards[0].getBoundingClientRect().top);
        n.addEventListener('wheel',event=>{
          if(!event.isTrusted)return;
          left+=event.deltaY;
          if(!left){fixture.release();fixture.spent=true}
        },{passive:true});
        return left;
      });
      await p.mouse.wheel(0,-stride+16);
      for(let i=0;i<8;i++)await p.mouse.wheel(0,-2);
      await wait(()=>fixture.spent);
    }else if(mode==='cross'){
      // The second packet both requests a page and crosses zero. Its
      // unconsumed distance belongs to that page even if no third packet comes.
      const top=await nav.evaluate(n=>n.scrollTop);
      await p.mouse.wheel(0,-30);await p.mouse.wheel(0,-top-30);
      await wait(()=>!!fixture.release);
      assert.equal(await nav.evaluate(n=>n.scrollTop),0);
    }else if(mode==='pace'){
      await p.mouse.wheel(0,-30);await p.mouse.wheel(0,-Math.round(box.height*.45));
      await wait(()=>!!fixture.release);
      assert.ok(await nav.evaluate(n=>n.scrollTop>n.clientHeight),'Fast input should prepare a batch more than one screen early');
    }else{
      await p.mouse.wheel(0,-130);await wait(()=>!!fixture.release);
      if(exact){
        assert.ok(supplied>0);await p.mouse.wheel(0,-supplied);
      }else if(!['held-late','held-idle'].includes(mode))for(let i=0;i<3;i++)await p.mouse.wheel(0,-170);
      if(reader)await p.waitForFunction(target=>fixture.distance>=target-1,130+(exact?supplied:510));
      if(mode==='reverse')await p.mouse.wheel(0,110);
      if(mode==='leave'){
        // No pointerdown. A reverse gesture over the editor must still
        // stop the late rail movement without canceling this page's load.
        await d.evaluate(n=>n.addEventListener('wheel',e=>{if(e.isTrusted&&e.deltaY>0)fixture.left=true},{passive:true}));
        await d.hover();await p.mouse.wheel(0,110);await wait(()=>fixture.left);
      }
      if(mode==='edit')await p.keyboard.press('ArrowLeft');
      if(mode==='horizontal'){
        await nav.evaluate(n=>n.addEventListener('wheel',e=>{if(e.isTrusted&&e.deltaX)fixture.side=true},{passive:true}));
        await p.mouse.wheel(110,0);await wait(()=>fixture.side);
      }
      if(mode==='pick')await cards.nth(1).click();
      if(mode==='limit'||mode==='reader-limit')await p.evaluate(()=>{
        const alert=document.createElement('div');alert.setAttribute('role','alert');
        alert.textContent='HTTP 429 · Too many requests';document.querySelector('main').append(alert);
      });
    }
    if(mode!=='carry')await p.evaluate(()=>fixture.release());
    if(mode.startsWith('held')){
      // The site mounts a batch before its original button becomes usable.
      // No extra wheel input, automatic retry or consent to a new control.
      await cards.nth(initial+2).waitFor({state:'attached'});await frame(p);
      assert.equal(await p.evaluate(()=>fixture.requests),1);
      if(mode==='held-wheel'||mode==='held-late'){
        await nav.evaluate(n=>n.addEventListener('wheel',e=>{if(e.isTrusted)fixture.extra=true},{once:true}));
        await p.mouse.wheel(0,mode==='held-wheel'?-80:-540);await wait(()=>fixture.extra);
        assert.equal(await p.evaluate(()=>fixture.requests),1);
      }
      if(mode==='held-edit')await p.keyboard.press('ArrowLeft');
      if(mode==='held-rate'){
        await p.evaluate(()=>document.querySelector('main').dataset.rateLimited='true');
        await frame(p);
        await p.evaluate(()=>delete document.querySelector('main').dataset.rateLimited);
      }
      await p.evaluate(()=>fixture.unlock());
    }
    if(exact){
      // When the new page exactly consumes the extra wheel distance
      // the native request at zero must still own the next input.
      await wait(()=>fixture.requests===2);
      await p.mouse.wheel(0,-25);
      await p.waitForFunction(target=>fixture.distance>=target-1,130+supplied+25);
      await frame(p);await p.evaluate(()=>fixture.release());
    }
    if(several&&!flick)await wait(()=>fixture.requests>=3);
    await p.waitForTimeout(470);
    const count=await p.evaluate(()=>fixture.requests);
    if(mode==='flick'||mode==='throw')assert.equal(count,3,'A seven-row flick requires three three-row batches');
    if(several){
      assert.ok(count<10,'A finite burst cannot authorize crawling through every remaining page');
    }else assert.equal(count,exact||mode==='carry'?2:1);
    await p.waitForTimeout(210);
    assert.deepEqual(await p.evaluate(()=>[fixture.requests,fixture.overlap]),[count,0]);
    assert.equal(await cards.count(),initial+3*count);
    if(['cross','leave','edit','horizontal'].includes(mode)){
      const moved=await nav.evaluate(n=>{
        const cards=n.querySelectorAll('.turn');
        return cards[3].getBoundingClientRect().top-cards[0].getBoundingClientRect().top-n.scrollTop;
      });
      assert.ok(Math.abs(moved-(mode==='cross'?60:0))<2,'Incorrect residual movement: '+moved);
    }
    assert.equal(await cards.first().innerText(),'问题 '+(31-3*count));
    const answers=p.locator('[data-td-answer]:visible .markdown');
    assert.equal(await answers.count(),reader?initial+3*count:1);
    assert.equal(await answers.last().innerText(),'回答 '+(mode==='pick'?32:initial+30));
    assert.equal(await d.inputValue(),'翻阅不影响编辑');assert.deepEqual(await sent(),[]);
  });
  for(const mode of ['last','switch','twice'])check('I157-history-window-'+mode,async({p,r,d,open,sent})=>{
    // The shell keeps a moving range. The user is reading the LAST reply
    // when it is unloaded. No manual DOM rescue on the return gesture.
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      const host=document.querySelector('#scroll');
      list.replaceChildren();
      for(let i=1;i<=8;i++){
        append('user','问题 '+i);append('assistant','回答 '+i+(i===8?'，长文。'.repeat(1150):''));
      }
      const nodes=Array.from(list.children),groups=[];
      for(let i=0;i<nodes.length;i+=2){
        const g=document.createElement('div');g.dataset.virtualizedTurn='';
        g.append(nodes[i],nodes[i+1]);groups.push(g);
      }
      list.append(...groups.slice(2));
      fixture.back=0;
      fixture.shrink=()=>groups.slice(4,6).forEach(g=>g.remove());
      fixture.partial=()=>list.append(...groups.slice(4,6));
      host.addEventListener('scroll',()=>{
        if(fixture.step==='up'&&host.scrollTop===0){
          fixture.step='waiting';
          setTimeout(()=>{
            groups.slice(6).forEach(g=>g.remove());list.prepend(...groups.slice(0,2));
          },60);
        }else if(fixture.step==='down'&&host.scrollTop>0&&host.scrollTop+host.clientHeight>=host.scrollHeight-1){
          fixture.step='done';fixture.back++;
          setTimeout(()=>list.append(...groups.slice(6)),70);
        }
      });
    },{once:true}));
    await open();const nav=r.locator('nav'),cards=nav.locator('.turn'),scroll=p.locator('#scroll');
    await cards.last().click();await d.fill('保留我的草稿');
    await scroll.evaluate(el=>el.scrollTop=380);await frame(p);
    await p.evaluate(()=>fixture.step='up');await up(p,nav);
    await p.waitForTimeout(360);
    assert.ok(await d.isVisible(),'The reader closed when the live tail left the window');
    assert.equal(await cards.first().innerText(),'问题 1');
    assert.equal(await nav.locator('.turn[aria-current=true]').count(),0);
    // The live tail left the web window. Its local, verified copy is
    // the one current answer, including its complete body and identity.
    const current=nav.locator('[aria-current=true]');
    assert.equal(await current.count(),1);
    assert.equal(await current.innerText(),'问题 8');
    assert.equal(await current.getAttribute('data-saved-prompt'),'message-15');
    const saved=r.locator('.saved-answer:visible');
    assert.equal(await saved.getAttribute('data-prompt'),'message-15');
    assert.equal(await saved.textContent(),'回答 8'+'，长文。'.repeat(1150));
    assert.equal(await p.locator('[data-td-answer]:visible').count(),0);
    if(mode==='switch')await cards.first().click();
    if(mode==='twice'){
      await p.evaluate(()=>fixture.shrink());await frame(p);await p.waitForTimeout(120);
      await p.evaluate(()=>fixture.partial());await frame(p);
      assert.equal(await cards.count(),6);
    }
    assert.ok(await r.locator('.send').isDisabled());
    await d.press('Enter');assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>fixture.step='down');
    const b=await nav.boundingBox();
    await p.mouse.move(b.x+b.width*.5,b.y+b.height*.4);await p.mouse.wheel(0,4000);
    await r.locator('.send:enabled').waitFor({timeout:1800});await frame(p);
    assert.equal(await p.evaluate(()=>fixture.back),1);
    assert.equal(await cards.count(),8);
    assert.equal(await nav.locator('[aria-current=true]').innerText(),mode==='switch'?'问题 1':'问题 8');
    assert.equal(await p.locator('[data-td-answer]:visible').getAttribute('data-turn-id'),mode==='switch'?'turn-2':'turn-16');
    assert.ok(Math.abs(await scroll.evaluate(el=>el.scrollTop)-(mode==='switch'?0:380))<2);
    assert.equal(await d.inputValue(),'保留我的草稿');assert.deepEqual(await sent(),[]);
  });
  for(const recycled of [false,true])check('I157-history-route-'+(recycled?'clone':'prepend'),async({p,r,d,open,sent,wait})=>{
    await p.addInitScript(recycled=>document.addEventListener('DOMContentLoaded',()=>{
      const host=document.querySelector('#scroll'),nodes=Array.from(list.children);
      const groups=[0,2,4].map(i=>{
        const group=document.createElement('div');group.dataset.virtualizedTurn='';
        group.append(nodes[i],nodes[i+1]);return group;
      });
      list.append(...groups.slice(1));
      host.addEventListener('scroll',()=>{
        if(host.scrollTop!==0||!fixture.armed)return;
        fixture.armed=false;
        // The URL wins the race. The old form and the late history
        // batch must never become evidence that the new page is ready.
        // These are independent new chats. Sharing a destination would
        // correctly retain the first case's in-flight submission lock.
        history.pushState({},'','/c/new-history-route-'+(recycled?'clone':'prepend'));
        setTimeout(()=>{
          if(recycled)list.replaceChildren(...groups.map(g=>g.cloneNode(true)));
          else list.prepend(groups[0]);
          fixture.delayed=true;
        },90);
      });
    },{once:true}),recycled);
    await open();await d.fill('前一对话的草稿');
    await p.evaluate(()=>fixture.armed=true);
    await up(p,r.locator('nav'));await wait(()=>fixture.delayed);await frame(p);
    await p.waitForTimeout(240);
    assert.equal(await d.isVisible(),false);
    assert.equal(await r.locator('.entry').isVisible(),false);
    assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>{
      list.replaceChildren();append('user','新对话首问');append('assistant','新对话首答');
      list.querySelector('[data-message-id]').dataset.messageId='new-prompt';
      document.querySelector('form').dataset.conversationId=location.pathname.split('/').at(-1);
    });
    await require('./enter.cjs')(r.locator('.entry'));await d.waitFor();
    assert.equal(await d.inputValue(),'');assert.deepEqual(await sent(),[]);
    await d.fill('仅新对话');await d.press('Enter');await wait(()=>fixture.sent.length===1);
    assert.deepEqual(await sent(),['仅新对话']);
  });
  for(const hazard of ['form','conflict'])check('I157-history-scroll-reject-'+hazard,async({p,r,d,open,sent})=>{
    await open();await d.fill('不能误发');
    await p.evaluate(hazard=>{
      fixture.wrong=0;
      const b=document.createElement('button');
      b.dataset.loadEarlier='';b.textContent='加载更多';b.onclick=()=>fixture.wrong++;
      if(hazard==='form'){
        const f=editor.closest('form');f.id='receiver';b.setAttribute('form',f.id);
      }else b.dataset.composerSubmit='';
      document.querySelector('main').append(b);
    },hazard);
    await frame(p);await up(p,r.locator('nav'));await p.waitForTimeout(240);
    assert.equal(await p.evaluate(()=>fixture.wrong),0);
    assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'不能误发');
  });
  for(const mode of ['delayed','present','reveal'])check('I157-history-retry-'+mode,async({p,r,d,open,sent,wait})=>{
    await p.addInitScript(mode=>document.addEventListener('DOMContentLoaded',()=>{
      const nodes=Array.from(list.children),host=document.querySelector('#scroll');
      const [head,...rest]=[0,2,4].map(i=>{
        const g=document.createElement('div');g.dataset.virtualizedTurn='';
        g.append(nodes[i],nodes[i+1]);return g;
      });
      list.append(...rest);
      fixture.requests=fixture.retries=0;
      const row=document.createElement('div');
      row.innerHTML=mode==='delayed'
        ?'<span>未能加载更早的消息。</span> <button type="button"><span>重试</span></button>'
        :'<div role="alert">Failed to load earlier messages. <button>Retry</button></div>';
      row.querySelector('button').onclick=()=>{
        fixture.retries++;
        // A slow, still clickable error must not trigger a second request.
        fixture.release=()=>{row.remove();list.prepend(head)};
      };
      if(mode!=='delayed'){
        row.hidden=mode==='reveal';
        list.before(row);
        fixture.reveal=()=>{row.hidden=false};
      }
      host.addEventListener('scroll',()=>{
        if(host.scrollTop>0||!fixture.armed)return;
        fixture.requests++;
        if(!row.isConnected)setTimeout(()=>list.prepend(row),40);
      });
    },{once:true}),mode);
    await open();
    const nav=r.locator('nav'),cards=nav.locator('.turn');
    await cards.first().click();await d.fill('重试期间保留草稿');
    await d.evaluate(el=>el.setSelectionRange(1,4,'backward'));
    await p.locator('#scroll').evaluate(el=>el.scrollTop=380);await frame(p);
    const answer=p.locator('[data-td-answer]:visible');
    const line=await answer.evaluate(el=>el.getBoundingClientRect().top);
    if(mode==='delayed'){
      await p.evaluate(()=>fixture.armed=true);
      await up(p,nav);await wait(()=>fixture.requests===1);
      await p.waitForTimeout(2350); // Past the no-progress deadline.
    }
    assert.equal(await cards.count(),2);
    assert.equal(await p.evaluate(()=>fixture.retries),0,'No unsolicited retry');
    if(mode==='reveal'){
      // No child-list mutation. Recover when the host reveals an existing row.
      await p.evaluate(()=>fixture.reveal());await frame(p);
    }else{
      await r.locator('.older').waitFor();
      assert.match(await r.locator('.older').innerText(),/重试|retry/i);
    }
    assert.ok(Math.abs(await answer.evaluate(el=>el.getBoundingClientRect().top)-line)<2,'Error row moved the reader');
    if(mode==='present')await r.locator('.older').click();
    else await up(p,nav);
    await wait(()=>!!fixture.release);
    await up(p,nav);await up(p,nav);await frame(p);
    assert.equal(await p.evaluate(()=>fixture.retries),1);
    assert.equal(await p.evaluate(()=>fixture.requests),mode==='delayed'?1:0);
    await p.evaluate(()=>{fixture.armed=false;fixture.release()});
    await cards.nth(2).waitFor();await frame(p);
    assert.deepEqual(await cards.evaluateAll(es=>es.map(e=>e.dataset.tdTurn)),['turn-1','turn-3','turn-5']);
    assert.equal(await nav.locator('.turn[aria-current=true]').getAttribute('data-td-turn'),'turn-3');
    assert.equal(await answer.getAttribute('data-turn-id'),'turn-4');
    assert.ok(Math.abs(await answer.evaluate(el=>el.getBoundingClientRect().top)-line)<2,'Lost reading position after retry');
    assert.deepEqual(await d.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd,el.selectionDirection]),
      ['重试期间保留草稿',1,4,'backward']);
    assert.deepEqual(await sent(),[]);
  });
  check('I157-history-retry-reject',async({p,r,d,open,sent})=>{
    await open();await d.fill('不能误发');
    await p.evaluate(()=>{
      fixture.wrong=0;
      document.addEventListener('click',e=>{
        if(e.target.closest('[data-test-recovery]')){e.preventDefault();fixture.wrong++}
      },true);
    });
    for(const hazard of ['reply','editor','unrelated','ambiguous','duplicate','form','submit','conflict',
                         'command','hidden','transparent','blocked','disabled','limit','rate','mixed','other','action']){
      await p.evaluate(hazard=>{
        document.querySelectorAll('[data-test-recovery]').forEach(row=>row.remove());
        const row=document.createElement('div');row.dataset.testRecovery='';
        row.innerHTML='<span>未能加载更早的消息</span> <button type="button">重试</button>';
        const b=row.querySelector('button');
        list.prepend(row);
        if(hazard==='reply')list.querySelectorAll('.markdown')[2].append(row);
        if(hazard==='editor')row.contentEditable='true';
        if(hazard==='unrelated')row.firstChild.textContent='生成回复时发生错误。';
        if(hazard==='ambiguous')row.append(b.cloneNode(true));
        if(hazard==='duplicate')row.after(row.cloneNode(true));
        if(hazard==='form'){
          const f=editor.closest('form');f.id='receiver';b.setAttribute('form',f.id);
        }
        if(hazard==='submit')b.type='submit';
        if(hazard==='conflict')b.setAttribute('aria-label','重新生成回答');
        if(hazard==='command')b.setAttribute('commandfor','receiver');
        if(hazard==='hidden')row.hidden=true;
        if(hazard==='transparent')row.style.opacity='0';
        if(hazard==='blocked')b.style.pointerEvents='none';
        if(hazard==='disabled')b.setAttribute('aria-disabled','true');
        if(hazard==='limit')row.dataset.rateLimited='true';
        if(hazard==='rate'){
          const limit=document.createElement('div');limit.dataset.testRecovery='';
          limit.setAttribute('role','alert');limit.textContent='429 Too many requests';row.before(limit);
        }
        if(hazard==='mixed')row.append(' 请求过于频繁');
        if(hazard==='other')b.dataset.testid='regenerate-response';
        if(hazard==='action')b.dataset.composerSubmit='';
      },hazard);
      await frame(p);
      assert.equal(await r.locator('.older').isVisible(),false,hazard);
      await up(p,r.locator('nav'));await frame(p);
      assert.equal(await p.evaluate(()=>fixture.wrong),0,hazard);
    }
    assert.deepEqual(await sent(),[]);assert.equal(await d.inputValue(),'不能误发');
  });
  check('I157-history-scroll-continuous',async({p,r,d,open,sent})=>{
    await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
      const list=document.querySelector('#thread-list'),nodes=Array.from(list.children);
      const [first,...rest]=[0,2,4].map(i=>{
        const g=document.createElement('div');g.dataset.virtualizedTurn='';
        g.append(nodes[i],nodes[i+1]);return g;
      });
      list.append(...rest);
      fixture.head=first;
    },{once:true}));
    await openContinuous(p,open,2);await d.fill('连续阅读中');
    await frame(p);
    const scroll=p.locator('#scroll');
    await scroll.evaluate(el=>el.scrollTop=0);await frame(p);
    assert.equal(await r.locator('.turn').count(),2);
    await scroll.evaluate(el=>{
      fixture.requests=0;
      el.addEventListener('scroll',()=>{
        if(el.scrollTop>0||fixture.requests++)return;
        fixture.top=list.firstElementChild.getBoundingClientRect().top;
        // Sample and perturb on the browser clock. Test driver round
        // trips can outlast the gesture's layout protection.
        setTimeout(()=>{
          list.prepend(fixture.head);
          const sample=()=>{
            if(document.querySelectorAll('[data-td-answer]').length!==3)return requestAnimationFrame(sample);
            requestAnimationFrame(()=>{
              fixture.rebased=list.children[1].getBoundingClientRect().top;
              el.scrollTop-=47;
              requestAnimationFrame(()=>requestAnimationFrame(()=>{
                fixture.corrected=list.children[1].getBoundingClientRect().top;
              }));
            });
          };
          requestAnimationFrame(sample);
        },80);
      });
    });
    // The reader is already at zero. The wheel still expresses an explicit
    // request for earlier content, even without a native position change.
    await up(p,scroll);
    await p.waitForFunction(()=>fixture.corrected!==undefined);
    const sample=await p.evaluate(()=>[fixture.requests,fixture.top,fixture.rebased,fixture.corrected,
      list.children[1].getBoundingClientRect().top]);
    assert.equal(sample[0],1);
    assert.ok(Math.abs(sample[2]-sample[1])<2,'Prepending a continuous answer moved the line under the reader');
    assert.ok(sample.slice(3).every(y=>Math.abs(y-sample[1])<2),
      'A late adjustment moved the continuous reading line to the entry inset');
    await up(p,scroll);await frame(p);
    assert.ok(await p.locator('[data-td-answer]').first().evaluate(el=>el.getBoundingClientRect().top>=-1));
    assert.equal(await d.inputValue(),'连续阅读中');assert.deepEqual(await sent(),[]);
  });
};
