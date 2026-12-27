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
};
