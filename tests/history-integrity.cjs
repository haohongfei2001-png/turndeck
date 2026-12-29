// Installed extension, isolated profile and offline archive fixture only.
// A valid manifest does not prove that its bodies survived on disk.
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {launch,options,status,populate,chat,total,tail,centerShort}=require('./history-archive.cjs');
const draftText='正文缺失时仍保留这份未发稿';

async function damage(){
  const read=req=>new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  const db=await read(indexedDB.open('TurndeckHistory',1));
  const tx=db.transaction(['index','bodies'],'readwrite'),store=tx.objectStore('bodies');
  const keys=await read(tx.objectStore('index').getAllKeys());
  const targets=['p503','p504'].map(id=>keys.find(key=>key[2]===id));
  const original=await Promise.all(targets.map(key=>read(store.get(key))));
  if(!original.every((body,i)=>body.includes('回答 '+(503+i))))throw Error('Expected both original fixture answers');
  // Keep the same IDs, versions, links, JSON structure and byte lengths.
  store.delete(targets[0]);
  store.put(original[1].replace('回答 504','错答 504'),targets[1]);
  await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)});
  db.close();
  self.intact=async()=>{
    const db=await read(indexedDB.open('TurndeckHistory',1));
    try{
      const store=db.transaction('bodies').objectStore('bodies');
      return await Promise.all(targets.map(async(key,i)=>await read(store.get(key))===original[i]));
    }finally{db.close()}
  };
  // Delay delivery of a real viewport transaction, without locking the
  // database or replacing any of its results with simulated responses.
  const content=historyStore.content,held=new Promise(done=>self.releaseBatch=done);
  self.batches=[];self.points=[];
  historyStore.content=async m=>{
    const result=await content(m);
    if(m.action==='get'){
      if(Array.isArray(m.near)){
        const ids=[m,...m.near].map(item=>item.prompt);
        self.batches.push(ids);
        if(ids.includes('p504'))await held;
      }else{
        self.points.push(m.prompt);
        if(m.prompt==='p504')await held;
      }
    }
    return result;
  };
}

function supply({numbers,prepend=false}){
  const nodes=[];
  for(const n of numbers){
    const q=append('user','问题 '+n),a=append('assistant','');
    q.parentElement.dataset.messageId='p'+n;a.parentElement.dataset.messageId='a'+n;
    q.closest('section').dataset.turnId='turn-'+(2*n-1);
    a.closest('section').dataset.turnId='turn-'+(2*n);
    a.append(Object.assign(document.createElement('p'),{textContent:'回答 '+n}));
    nodes.push(q.closest('section'),a.closest('section'));
  }
  if(prepend)document.getElementById('thread-list').prepend(...nodes);
}

function reader(p){
  const root=p.locator('#turndeck-root'),nav=root.locator('nav'),draft=root.locator('.draft textarea');
  const button=n=>nav.locator('.saved-question[data-saved-prompt=p'+n+']');
  const hit=n=>button(n).click();
  const check=async n=>{
    const answer=root.locator('.saved-answer[data-prompt=p'+n+']:not([aria-busy])');
    await answer.waitFor();
    assert.equal(await answer.locator('p').innerText(),'回答 '+n);
    assert.equal(await answer.getAttribute('aria-label'),'问题 '+n);
    assert.equal(await button(n).getAttribute('aria-pressed'),'true');
    assert.equal(await draft.inputValue(),draftText);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  };
  const jump=async()=>{
    await nav.locator('[data-saved-start]').waitFor({state:'attached'});
    await centerShort(nav,504);
    await button(504).waitFor();
  };
  return {root,nav,draft,hit,check,jump};
}

async function rescue(dir,errors){
  const ctx=await launch(dir);
  try{
    const settings=await options(ctx),before=await status(settings);
    const sw=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
    await sw.evaluate(damage);
    assert.deepEqual(await sw.evaluate(()=>self.intact()),[false,false]);
    const p=await chat(ctx,total-tail+1,errors),{root,nav,draft,hit,check,jump}=reader(p);
    await draft.fill(draftText);
    await jump();
    await hit(504);
    assert.equal(await root.locator('.saved-answer[aria-busy=true]').count(),1);
    const blocked=await sw.evaluate(async()=>{
      const end=Date.now()+4000;
      while(Date.now()<end){
        const batch=self.batches.find(batch=>batch.includes('p504'));
        if(batch)return batch;
        await new Promise(done=>setTimeout(done,20));
      }
      return [];
    });
    const healthy=[502,501,500,499,498,497];
    const other=healthy.find(n=>!blocked.includes('p'+n));
    if(other){await hit(other);await check(other)}
    const next=healthy.find(n=>blocked.includes('p'+n));
    assert.ok(next,'The fault must share a real prefetch with a healthy answer');
    // A click in the very same stalled batch must bypass it.
    await hit(next);await check(next);
    assert.ok(await sw.evaluate(id=>self.points.includes(id),'p'+next));
    await sw.evaluate(()=>self.releaseBatch());
    for(const n of [503,504]){
      await hit(n);await check(next);
      assert.ok(await sw.evaluate(id=>self.points.includes(id),'p'+n),'Expected individual verification for p'+n);
    }
    await hit(502);await check(502);
    assert.deepEqual(await sw.evaluate(()=>self.intact()),[false,false]);
    console.log('PASS · delayed corrupt prefetch and missing body left healthy answers, selection and draft usable');

    // The web supplies the exact original versions after those failed reads.
    // Neither a different message ID nor an amended answer may force a write.
    await draft.focus();
    await p.evaluate(supply,{numbers:[503,504],prepend:true});
    await nav.locator('[data-saved-prompt=p504]').waitFor({state:'detached'});
    const deadline=Date.now()+10000;
    let restored;
    do{
      restored=await sw.evaluate(()=>self.intact());
      if(restored.every(Boolean))break;
      await p.waitForTimeout(50);
    }while(Date.now()<deadline);
    assert.deepEqual(restored,[true,true],'Same-version web answers must repair both disk bodies');
    await check(502);
    assert.ok(await draft.evaluate(el=>el.getRootNode().activeElement===el));
    const after=await status(settings);
    assert.equal(after.count,total);assert.equal(after.used,before.used);
    console.log('PASS · web restored both original bodies on disk, no duplicate storage or late selection');
  }finally{await ctx.close()}
}

function transientFailures(){
  const content=historyStore.content,fail={ok:false,error:'storage'};
  const log=self.faults={index:0,attempts:0,ack:[],partial:null};
  historyStore.content=async m=>{
    if(m.action==='index'&&++log.index===1)return fail;
    if(m.action!=='put')return content(m);
    const has=id=>m.items.some(row=>row.prompt===id);
    if(has('p531')||has('p532')){
      // A separate writer has already committed one of the same rows.
      // The next real transaction should only count the remaining updates.
      const rows=m.items.filter(row=>!row.verifyOnly);
      if(!log.partial&&rows.length>1){
        const one=await content({...m,items:[rows[0]]});
        const rest=await content(m);
        log.partial=[one.stored,rest.stored,rows.length];
        return rest;
      }
    }else if(has('p530')){
      const result=await content(m);
      log.ack.push(result.stored);
      if(log.ack.length===1)return fail; // transaction committed, acknowledgement lost
      return result;
    }else if(has('p529')&&++log.attempts===1)return fail; // no transaction yet
    return content(m);
  };
}

async function transient(dir,errors){
  const ctx=await launch(dir);
  try{
    const settings=await options(ctx);
    const sw=ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js'));
    await sw.evaluate(transientFailures);
    const p=await chat(ctx,total-tail+1,errors),{draft,jump,hit,check}=reader(p);
    await jump();await hit(502);await check(502);
    assert.ok(await sw.evaluate(()=>self.faults.index>=2),'A single index error disabled persistent history');
    await draft.focus();
    for(const numbers of [[529],[530],[531,532]]){
      await p.evaluate(supply,{numbers});
      const count=numbers.at(-1),deadline=Date.now()+10000;
      let log;
      do{
        const current=await status(settings);
        log=await sw.evaluate(()=>self.faults);
        if(current.count===count&&(count!==530||log.ack.length>=2)&&(count!==532||log.partial))break;
        await p.waitForTimeout(50);
      }while(Date.now()<deadline);
      assert.equal((await status(settings)).count,count,JSON.stringify(log));
      assert.ok(log.attempts>=2,'Lost the first uncommitted batch');
      if(count===530){
        assert.ok(log.ack[0]>0,'The first write must actually commit');
        assert.equal(log.ack[1],0,'Replaying a lost acknowledgement rewrote existing rows');
      }
      if(count===532){
        assert.ok(log.partial,'Expected a mixed batch containing an already committed row');
        const [one,rest,size]=log.partial;
        assert.equal(one,1);assert.equal(rest,size-1);
      }
      assert.equal(await draft.inputValue(),draftText);
      assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
    }
    const saved=await status(settings);
    const sums=await sw.evaluate(async()=>{
      const read=req=>new Promise((resolve,reject)=>{
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      });
      const db=await read(indexedDB.open('TurndeckHistory',1));
      try{
        const tx=db.transaction(['index','bodies']);
        const [rows,bodies]=await Promise.all([read(tx.objectStore('index').getAll()),read(tx.objectStore('bodies').count())]);
        return [rows.length,bodies,rows.reduce((n,row)=>n+row.bytes,0)];
      }finally{db.close()}
    });
    assert.deepEqual(sums,[532,532,saved.used]);
    console.log('PASS · transient index and write errors, lost acknowledgement and partially redundant batch');
  }finally{await ctx.close()}
}

// The worker has already read the real viewport, but the faster point
// request fails before that viewport reaches the reader.
async function interrupted(p,sw){
  const {root,nav,hit,check}=reader(p);
  const seen=async field=>assert.ok(await sw.evaluate(async field=>{
    const end=Date.now()+4000;
    while(!self.reads[field]&&Date.now()<end)await new Promise(done=>setTimeout(done,20));
    return self.reads[field];
  },field),'Missing '+field);
  for(const [n,mode] of [[252,'storage'],[362,'change'],[126,'denied'],[52,'revoke']]){
    await sw.evaluate(({id,mode})=>{
      const read=historyStore.content,log=self.reads={window:0,point:0};
      const held=new Promise(done=>self.releaseRead=()=>{historyStore.content=read;done()});
      historyStore.content=async m=>{
        if(m.action!=='get'||![m,...m.near??[]].some(r=>r.prompt===id))return read(m);
        if(!m.near){log.point++;return {ok:false,error:mode==='denied'?'denied':'storage'}}
        const result=await read(m);
        if(result.rows?.some(r=>r.prompt===id))log.window++;
        await held;
        return result;
      };
    },{id:'p'+n,mode});
    await centerShort(nav,n);
    await seen('window');await hit(n);await seen('point');
    await p.waitForTimeout(80);
    assert.equal(await root.locator('.saved-answer[aria-busy=true]').count(),mode==='denied'?0:1,mode);
    if(mode==='change'){await hit(n+1);await check(n+1)}
    if(mode==='revoke'){
      await p.evaluate(()=>document.documentElement.dataset.workspaceId='workspace-2');
      await nav.locator('.saved-question').first().waitFor({state:'detached'});
    }
    const reads=await sw.evaluate(()=>{self.releaseRead();return self.reads});
    assert.deepEqual(reads,{window:1,point:1});
    await p.waitForTimeout(120);
    if(mode==='storage')await check(n);
    if(mode==='change')await check(n+1);
    if(mode==='denied')assert.equal(await root.locator('.saved-answer').getAttribute('data-prompt'),'p363');
    if(mode==='revoke')assert.equal(await root.locator('.saved-answer[data-prompt],.saved-question,.saved-answer[aria-label]').count(),0);
    assert.deepEqual(await p.evaluate(()=>fixture.sent),[]);
  }
  console.log('PASS · transient point error, later choice, denial and workspace change with a verified window in flight');
}

async function restart(dir,errors){
  const ctx=await launch(dir);
  try{
    const p=await chat(ctx,total-tail+1,errors),{nav,hit,check,jump}=reader(p);
    await p.waitForFunction(text=>document.querySelector('#turndeck-root').shadowRoot.querySelector('.draft textarea')?.value===text,draftText);
    await jump();
    for(const n of [503,504,502]){await hit(n);await check(n)}
    await nav.locator('[data-saved-end]').waitFor({state:'attached'});
    await nav.evaluate(nav=>nav.scrollTop=nav.scrollHeight);
    for(const n of [529,530,531,532]){await hit(n);await check(n)}
    assert.equal(await p.locator('#thread-list section').count(),2*tail);
    assert.equal(await p.locator('#thread-list [data-message-id="a503"],#thread-list [data-message-id="a504"]').count(),0);
    console.log('PASS · repaired, retried and neighbouring answers and unsent draft survived full browser restart');
    await interrupted(p,ctx.serviceWorkers().find(w=>w.url().endsWith('/session.js')));
  }finally{await ctx.close()}
}

async function main(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'td-integrity-')),errors=[];
  try{
    await populate(dir,errors);
    await rescue(dir,errors);
    await transient(dir,errors);
    await restart(dir,errors);
    assert.deepEqual(errors,[]);
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
