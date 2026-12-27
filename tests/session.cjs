// Run the real worker with deliberately reversed storage latency.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
module.exports = async function verifySession() {
  const db = new Map();
  let receive, close;
  const chrome = {
    runtime: { id:'test', onMessage:{addListener(fn){receive=fn}} },
    tabs:{onRemoved:{addListener(fn){close=fn}}},
    storage:{session:{
      async get(k){return {[k]:db.get(k)}},
      async getKeys(){return [...db.keys()]},
      async set(data){
        const [k,v]=Object.entries(data)[0];
        if(v.items[0]==='old')await new Promise(resolve=>setTimeout(resolve,35));
        db.set(k,v);
      },
      async remove(keys){for(const k of [keys].flat())db.delete(k)}
    }}
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../extension/session.js'),'utf8'),{chrome});
  const sender = {id:'test', origin:'https://chatgpt.com', tab:{id:4}, frameId:0};
  const key='/c/example123';
  const call = (op,items,pending,tab=4) => new Promise(resolve => {
    assert.equal(receive({op,key,items,pending},{...sender,tab:{id:tab}},resolve),true);
  });
  for(const patch of [{origin:'https://other.invalid'},{frameId:1},{id:'another'},{tab:null}])
    assert.equal(receive({op:'read',key},{...sender,...patch},()=>assert.fail('unknown sender')),undefined);
  for(const patch of [{key:'/bad/key'},{items:[7]},{pending:[-1]},{pending:[1]}])
    assert.equal(receive({op:'save',key,items:['a'],...patch},sender,()=>assert.fail('invalid record')),undefined);
  const old=call('save',['old']),latest=call('save',['draft'],[0]);
  const after=await call('read');
  assert.equal(after.items[0],'draft');
  assert.equal(after.pending[0],0);
  await Promise.all([old,latest]);
  const stage = (items,documentId) => new Promise(resolve =>
    receive({op:'stage',key,items},{...sender,documentId},resolve));
  await stage(['new-1'],'doc1');
  await stage(['new-2'],'doc1');
  const all=await call('read');
  assert.equal(all.items.join(),'new-2,draft');
  assert.equal(all.pending.join(),'1');
  const oldOnly=await new Promise(resolve=>receive({op:'read',key,resume:true},{...sender,documentId:'doc1'},resolve));
  assert.equal(oldOnly.items.join(),'draft');
  await call('save',['other'],[],41);
  const delayed=call('save',['old']);
  close(4);
  assert.equal((await call('read')).length,0);
  await delayed;
  assert.equal((await call('read',undefined,undefined,41)).items[0],'other');
  await call('save',[],[],41);
  assert.equal(db.size,0);
  console.log('PASS · worker ordering, invalid senders, tab isolation, delayed writes, close and removal');
  // Do not use regular local storage for private tabs, even with an identity.
  const persistent=new Map();
  const store=map=>({
    async get(k){return Object.fromEntries([...map].filter(([key])=>k===null||[k].flat().includes(key)))},
    async getKeys(){return [...map.keys()]},
    async set(data){for(const [k,v] of Object.entries(data))map.set(k,v)},
    async remove(keys){for(const k of [keys].flat())map.delete(k)}
  });
  chrome.storage={session:store(db),local:store(persistent)};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../extension/session.js'),'utf8'),{chrome,crypto:require('node:crypto').webcrypto});
  const scope='1'.repeat(64);
  const send=(op,extra={},incognito=false)=>new Promise(resolve=>{
    assert.equal(receive({op,key,scope,...extra},{...sender,tab:{id:42,incognito}},resolve),true);
  });
  assert.equal(await send('save',{items:['secret']},true),true);
  assert.equal((await send('read',{},true)).items[0],'secret');
  assert.equal(persistent.size,0);
  assert.equal((await send('read')).length,0);
  await send('save',{items:['original'],pending:[0],quotes:[0]});
  await send('stage',{items:['next']});
  const recovered=await send('read');
  assert.equal(recovered.items.join(),'next,original');
  assert.equal(recovered.pending.join(),'1');
  assert.equal(recovered.quotes.join(),'1');
  const retry=(op,extra={})=>new Promise(resolve=>
    receive({op,key,scope,...extra},{...sender,tab:{id:42},documentId:'docA'},resolve));
  await retry('save',{items:['original'],pending:[0],quotes:[0]});
  await retry('stage',{items:['editing']});
  await retry('stage',{items:['next']});
  assert.equal((await retry('read',{resume:true})).items.join(),'original');
  assert.equal((await send('read')).items.join(),'next,original');
  const alternate='2'.repeat(64);
  const transfer=(tab,op,extra={})=>new Promise(resolve=>
    receive({op,key,scope:alternate,...extra},{...sender,tab:{id:tab}},resolve));
  const expires=[Date.now()+50000,Date.now()+86400000];
  await transfer(200,'save',{items:['expire','keep'],expires,quotes:[1],pending:[1]});
  const pair=[...persistent.values()].find(r=>r.items.includes('expire'));
  pair.expires[0]=Date.now()-100;
  const originalRemove=chrome.storage.session.remove;
  chrome.storage.session.remove=async keys=>{await new Promise(r=>setTimeout(r,45));return originalRemove(keys)};
  close(200);
  const restored=await transfer(201,'read');
  assert.equal(restored.items.join(),'keep');assert.equal(restored.pending.join(),'0');
  assert.equal(restored.quotes.join(),'0');assert.equal(restored.expires[0],expires[1]);
  chrome.storage.session.remove=originalRemove;
  chrome.storage.local.set=async()=>{throw new Error('quota')};
  assert.equal(await send('save',{items:['fail']}),false);
  assert.equal((await send('read')).items.join(),'next,original');
  console.log('PASS · private storage separation, staged quote/receipt indices and quota errors');
};
