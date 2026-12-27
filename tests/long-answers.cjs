// I94. Read two different short lines deep into long, horizontally scrollable
// replies. The caret at mid-viewport is at the end of each paragraph: its
// flattened text offset also describes the beginning of the next paragraph.
const assert=require('node:assert/strict');
const longUrl='https://chatgpt.com/c/reading-long-answers';
function longFixture(html){
  return html+`<script>
    document.querySelector('#thread-list').replaceChildren();
    for(const name of ['甲','乙']){
      append('user',name+'的长答');
      const reply=append('assistant','');
      for(let i=0;i<70;i++){
        const p=document.createElement('p');
        p.textContent=name+' · 句子 '+i;
        reply.append(p);
      }
      reply.insertAdjacentHTML('beforeend','<table style="width:1900px"><tr><td>横向数据</td></tr></table>');
    }
  </script>`;
}
async function checkLong(p,phase,expected,worker){
  const root=p.locator('#turndeck-root'),cards=root.locator('.turn'),scroll=p.locator('#scroll');
  const settle=()=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const read=()=>scroll.evaluate(el=>{
    const view=el.getBoundingClientRect(),reference=view.top+72;
    const lines=[...el.querySelectorAll('[data-td-answer] .markdown p')];
    const nearest=lines.reduce((a,b)=>Math.abs(b.getBoundingClientRect().top-reference)<Math.abs(a.getBoundingClientRect().top-reference)?b:a);
    return [nearest.textContent,Math.round(nearest.getBoundingClientRect().top-view.top),el.scrollLeft];
  });
  const open=async()=>{
    await require('./enter.cjs')(root.locator('.entry'));await cards.nth(1).waitFor();await settle();
  };
  const verify=async i=>{
    await settle();assert.equal(await cards.nth(i).getAttribute('aria-current'),'true');
    const actual=await read();
    assert.equal(actual[0],expected[i][0],'A different sentence was restored');
    assert.ok(Math.abs(actual[1]-expected[i][1])<=2,'Moved reading line: '+actual+' versus '+expected[i]);
    assert.equal(actual[2],expected[i][2]);
  };
  await p.goto(longUrl);await open();
  if(!phase){
    for(const [i,y,x] of [[0,820,132],[1,477,275]]){
      await cards.nth(i).click();
      await scroll.evaluate((n,[y,x])=>{n.scrollTop=y;n.scrollLeft=x},[y,x]);
      await settle();expected[i]=await read();assert.equal(expected[i][2],x);
    }
    await p.waitForTimeout(360);
    assert.equal(await worker.evaluate(async()=>{
      const data=await chrome.storage.local.get(null);
      return Object.entries(data).some(([key,obj])=>key.startsWith('reading.')&&
        obj.list.some(point=>point[2]===820&&point[3]===132)&&obj.list.some(point=>point[2]===477&&point[3]===275));
    }),true,'Both places must reach local storage before reloading');
    await p.reload();await open();
  }
  await verify(1);
  await cards.first().click();await verify(0);
  await p.setViewportSize({width:1040,height:740});await verify(0);
  await cards.nth(1).click();await verify(1);
  await p.waitForTimeout(330);
  if(phase){
    // Hold the worker's context read past automatic entry. Never hold
    // unrelated storage operations, especially the split preference.
    for(const move of [false,true]){
      await worker.evaluate(()=>{
        const store=chrome.storage.local,get=store.get.bind(store);
        globalThis.releaseLong=()=>{store.get=get};
        store.get=async keys=>{
          if(!Array.isArray(keys)||!keys.some(k=>k.startsWith('activity.')))return get(keys);
          store.get=get;
          await new Promise(done=>globalThis.releaseLong=done);
          return get(keys);
        };
      });
      try{
        await p.reload();await open();
        assert.equal(await cards.first().getAttribute('aria-current'),'true');
        if(move){
          const box=await scroll.boundingBox();
          await p.mouse.move(box.x+100,box.y+180);await p.mouse.wheel(0,310);
          await p.waitForFunction(()=>document.querySelector('#scroll').scrollTop>100);
        }
      }finally{
        await worker.evaluate(()=>{globalThis.releaseLong();delete globalThis.releaseLong});
      }
      if(!move){
        await root.locator('.turn[aria-current="true"]').filter({hasText:'乙'}).waitFor();
        await verify(1);await cards.first().click();await verify(0);
        await cards.nth(1).click();await verify(1);await p.waitForTimeout(340);
      }else{
        await p.waitForTimeout(520);
        assert.equal(await cards.first().getAttribute('aria-current'),'true');
        assert.ok(Math.abs(await scroll.evaluate(n=>n.scrollTop)-310)<=2);
      }
    }
  }
  console.log('PASS · I94 two long answers keep the exact sentences and horizontal offsets, '+(phase?'restart':'reload'));
}
module.exports={longUrl,longFixture,checkLong};
