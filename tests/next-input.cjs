// Turndeck 7 acceptance. Reuse the offline, signed-in integration fixture.
'use strict';
const assert=require('node:assert/strict');
module.exports=check=>{
  for(const old of ['旧稿',''])check('I124-mixed-'+(old?'replace':'empty'),async({p,d,open,sent,wait})=>{
    await open();
    await p.evaluate(()=>{
      const form=document.querySelector('form'),file=document.createElement('input');
      file.type='file';file.multiple=true;form.append(file);
      file.onchange=()=>{
        for(const f of file.files){
          const chip=document.createElement('div');
          Object.assign(chip.dataset,{composerAttachment:'',status:'ready',fileName:f.name});
          chip.textContent=f.name;form.append(chip);
        }
      };
      form.addEventListener('submit',()=>{fixture.files=[...file.files].map(f=>f.name)},true);
    });
    const text=old?'核对\n// 注释\n代码':'说明\n/api/products';
    await d.fill(old);
    await d.evaluate((n,text)=>{
      n.select();const data=new DataTransfer();
      data.items.add(new File(['sample'],'proof.txt',{type:'text/plain'}));
      data.setData('text/plain',text);
      n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
    },text);
    assert.equal(await d.inputValue(),text);
    await d.press('Enter');await wait(()=>fixture.sent.length);
    assert.deepEqual(await sent(),[text]);assert.deepEqual(await p.evaluate(()=>fixture.files),['proof.txt']);
  });
  for(const action of ['enter','arrow'])check('I125-early-'+action,async({p,r,d,open,sent,wait})=>{
    await open();
    await p.evaluate(()=>{
      const f=document.querySelector('form'),submit=f.onsubmit;
      f.onsubmit=e=>{e.preventDefault();fixture.confirm=()=>submit(e)};
    });
    await d.fill('第一问');
    if(action==='enter')await d.press('Enter');else await r.locator('.send').click();
    await p.keyboard.type('next');
    await wait(()=>!!fixture.confirm);assert.deepEqual(await sent(),[]);
    await p.evaluate(()=>fixture.confirm());await wait(()=>fixture.pending);
    await p.waitForTimeout(350);await p.keyboard.type('later');
    assert.deepEqual(await sent(),['第一问']);
    assert.deepEqual(await d.evaluateAll(ns=>ns.map(n=>n.value)),['nextlater']);
  });
  for(const exit of ['close','navigate'])check('I126-owner-'+exit,async({p,d,open,sent,wait})=>{
    await open();const owner=await p.context().newPage();
    try{
      await owner.goto(p.url());const r=owner.locator('#turndeck-root');
      await require('./enter.cjs')(r.locator('.entry'));
      await d.fill('乙稿');await r.locator('textarea').first().fill('甲在生成');
      await r.locator('textarea').first().press('Enter');await owner.waitForFunction(()=>fixture.pending);
      await d.press('Enter');await p.waitForTimeout(300);assert.deepEqual(await sent(),[]);
      if(exit==='close')await owner.close();
      else await owner.evaluate(()=>{history.pushState({},'','/c/other-project-123');fixture.loadThread()});
      await p.waitForTimeout(900);await d.press('Enter');await p.waitForTimeout(850);
      assert.deepEqual(await sent(),[],'No end signal for the first question');
      assert.equal(await d.inputValue(),'乙稿');
    }finally{if(!owner.isClosed())await owner.close()}
  });
  check('I127-unexpected-file',async({p,r,d,open,sent,wait})=>{
    await open();await p.evaluate(()=>{
      const f=document.querySelector('form'),submit=f.onsubmit;
      f.onsubmit=e=>{
        submit(e);
        const chip=document.createElement('div');chip.dataset.fileName='extra.txt';chip.textContent='extra.txt';
        [...document.querySelectorAll('[data-message-author-role=user]')].at(-1).append(chip);
        fixture.finish();
      };
    });
    const text='这一稿只有文字';await d.fill(text);await d.press('Enter');
    await wait(()=>!!document.querySelector('[data-file-name="extra.txt"]'));
    await p.waitForTimeout(1300);
    assert.deepEqual(await sent(),[text]);
    assert.ok(await d.evaluateAll((ns,text)=>ns.some(n=>n.readOnly&&n.value===text),text),'Keep the original for review');
    assert.ok(await r.locator('.original-note:visible,.check-delivery:visible').count());
  });
  const undo=process.platform==='darwin'?'Meta':'Control';
  const paste=field=>field.evaluate(n=>{
    n.focus();const data=new DataTransfer();
    data.items.add(new File(['proof'],'proof.txt',{type:'text/plain'}));
    data.setData('text/plain','说明');
    n.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  });
  for(const file of [true,false])check(file?'I128-switch-file':'I129-switch-undo',async({p,r,d,open,entry})=>{
    await open();await p.evaluate(()=>fixture.loadThread());
    await d.fill('旧文');await p.waitForTimeout(1100);
    if(file)await paste(d);else await p.keyboard.type('ABC');
    const url=p.url();await p.waitForTimeout(600);
    for(const path of ['/c/switch-away-'+Number(file),url]){
      await p.evaluate(path=>{history.pushState({},'',path);fixture.loadThread()},path);
      await p.waitForTimeout(750);await require('./enter.cjs')(entry);
      await p.waitForTimeout(300);
      if(path!==url)assert.equal(await d.inputValue(),'');
    }
    assert.equal(await d.inputValue(),file?'旧文说明':'旧文ABC');
    if(file){
      assert.match(await r.locator('.draft-file').innerText(),/proof\.txt/);
      assert.ok(await r.locator('.send').isEnabled());
    }else{
      await d.focus();await p.keyboard.press(undo+'+z');assert.equal(await d.inputValue(),'旧文');
      await p.keyboard.press(undo+'+Shift+z');assert.equal(await d.inputValue(),'旧文ABC');
    }
  });
  check('I130-mixed-undo',async({p,r,d,open})=>{
    await open();await d.fill('旧文');await d.selectText();await paste(d);
    const files=r.locator('.draft-file');
    assert.equal(await d.inputValue(),'说明');assert.equal(await files.count(),1);
    await p.keyboard.press(undo+'+z');assert.equal(await d.inputValue(),'旧文');assert.equal(await files.count(),0);
    await p.keyboard.press(undo+'+Shift+z');assert.equal(await d.inputValue(),'说明');assert.equal(await files.count(),1);
  });
  for(const redo of [false,true])check(redo?'I132-redo-caret':'I131-insert-caret',async({p,d,open})=>{
    await open();await d.fill(redo?'旧文':'起始\n'+'后文\n'.repeat(55)+'结尾');
    if(redo)await d.selectText();else await d.evaluate(n=>{n.setSelectionRange(3,3);n.scrollTop=0});
    const text='新内容\n'.repeat(redo?100:50);await p.keyboard.insertText(text);
    if(redo){
      await p.keyboard.press(undo+'+z');assert.equal(await d.inputValue(),'旧文');
      await p.keyboard.press(undo+'+Shift+z');
    }
    await p.waitForTimeout(350);
    // Short unwrapped lines, fixed viewport. Check before a key could reveal it.
    const view=await d.evaluate(n=>{
      const style=getComputedStyle(n),line=parseFloat(style.lineHeight);
      const y=parseFloat(style.paddingTop)+line*(n.value.slice(0,n.selectionEnd).split('\n').length-1)-n.scrollTop;
      return {y,line,height:n.clientHeight,index:n.selectionEnd};
    });
    assert.equal(view.index,text.length+(redo?0:3));
    assert.ok(view.y>=-1&&view.y+view.line<=view.height+1,JSON.stringify(view));
  });
  for(const hidden of [false,true])check(hidden?'I133-details':'I133-wide',async({p,r,open})=>{
    await open();await p.evaluate(hidden=>{
      const hit='<span id="needle">查找标识</span>';
      document.querySelector('.markdown').innerHTML=hidden?
        '<details><summary>详情</summary><p>'+hit+'</p></details>':
        '<pre style="width:300px;overflow:auto;white-space:pre">'+'x'.repeat(260)+hit+'</pre>';
    },hidden);
    await p.waitForTimeout(350);await r.locator('.more').click();await r.locator('.search-action').click();
    const q=r.locator('.search input');await q.fill('查找标识');await p.waitForTimeout(250);
    const hit=p.locator('#needle');
    const visible=()=>hit.evaluate(n=>new Promise(resolve=>{
      const observer=new IntersectionObserver(([e])=>{observer.disconnect();resolve(e.intersectionRatio>0.95)});
      observer.observe(n);
    }));
    assert.equal(await visible(),false);
    await q.press('Enter');await p.waitForTimeout(450);
    assert.match(await r.locator('.passages output').innerText(),/1\s*\/\s*1/);
    assert.equal(await visible(),true);
  });
  check('I137-release-notice',async({p,r,d,open,sent,wait})=>{
    await open();const owner=await p.context().newPage();
    try{
      await owner.goto(p.url());const other=owner.locator('#turndeck-root');
      await require('./enter.cjs')(other.locator('.entry'));
      await d.fill('乙稿');await other.locator('textarea').first().fill('甲稿');
      await other.locator('textarea').first().press('Enter');await owner.waitForFunction(()=>fixture.pending);
      await d.press('Enter');await p.waitForTimeout(300);assert.deepEqual(await sent(),[]);
      await owner.evaluate(()=>fixture.finish());await p.waitForTimeout(400);
      assert.deepEqual(await sent(),[]);await d.press('Enter');await wait(()=>fixture.pending);
      assert.deepEqual(await sent(),['乙稿']);
      await p.waitForTimeout(250);
      const notices=await r.locator('.status,.composer-note,.check-delivery').allTextContents();
      assert.doesNotMatch(notices.join(' '),/另一页正在发送或生成|Another tab is busy/);
    }finally{await owner.close()}
  });
};
