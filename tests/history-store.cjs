// Real IndexedDB + a disposable worker with synthetic Chrome storage.
// All requests are fulfilled locally. Do not load a profile or website.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
function bootstrap(){
  const map=()=>{const rows=new Map();return {
    async get(keys){return structuredClone(Object.fromEntries([...rows].filter(([key])=>keys===null||[keys].flat().includes(key))))},
    async getKeys(){return [...rows.keys()]},
    async set(values){for(const [key,value] of Object.entries(values))rows.set(key,structuredClone(value))},
    async remove(keys){for(const key of [keys].flat())rows.delete(key)}
  }};
  let listener;
  const notices=[];
  self.chrome={
    runtime:{id:'unit',getURL:file=>'chrome-extension://unit/'+file,onMessage:{addListener(fn){listener=fn}}},
    storage:{local:map(),session:map()},tabs:{onRemoved:{addListener(){}},
      async sendMessage(tab,msg){if(msg.op==='history-reset')notices.push([tab,msg])}}
  };
  importScripts('/session.js');
  self.onmessage=({data:{request,sender}})=>{
    if(request.op==='notices')return postMessage(notices.splice(0));
    if(request.inject){
      const original=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args){
        if(this.name===request.inject){
          IDBObjectStore.prototype.put=original;
          throw new DOMException('Test quota exceeded','QuotaExceededError');
        }
        return original.apply(this,args);
      };
    }
    if(listener(request,sender,response=>postMessage(response))!==true)postMessage(null);
  };
}
async function main(){
  const browser=await chromium.launch({headless:true,executablePath:require('../scripts/browser-path.cjs')()});
  try{
    const page=await browser.newPage();
    const files={'/':'<!doctype html>','/bootstrap.js':'('+bootstrap.toString()+')()','/activity.js':''};
    for(const f of ['session.js','history.js'])files['/'+f]=fs.readFileSync(path.resolve(__dirname,'../extension',f),'utf8');
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),key=url.pathname;
      return url.origin==='https://store.invalid'&&Object.hasOwn(files,key)?
        route.fulfill({contentType:key==='/'?'text/html':'text/javascript',body:files[key]}):route.abort();
    });
    await page.goto('https://store.invalid/');
    const restart=()=>page.evaluate(()=>{
      window.store?.terminate();
      window.store=new Worker('/bootstrap.js');
    });
    await restart();
    const call=(request,sender)=>page.evaluate(payload=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Missing response to '+payload.request.op)),15000);
      store.onerror=event=>{clearTimeout(timer);reject(Error(event.message))};
      store.onmessage=event=>{clearTimeout(timer);resolve(event.data)};
      store.postMessage(payload);
    }),{request,sender:{id:'unit',...sender}});
    const settings={url:'chrome-extension://unit/options.html'};
    const admin=(action,props={})=>call({op:'history',action,...props},settings);
    const notices=()=>call({op:'notices'},settings);
    const scope='a'.repeat(64),key='/c/test-chat',branch='ordinary';
    const sender={tab:{id:1},frameId:0,origin:'https://chatgpt.com',url:'https://chatgpt.com'+key};
    let proof={scope,key};
    const context=async()=>{
      const {slot,epoch,conversation}=await call({scope,key,op:'context'},sender);
      proof={scope,key,slot,epoch,revision:conversation.revision};
    };
    await context();
    const query=(action,props={},override={})=>call({op:'history',private:true,action,branch,...proof,...props},{...sender,...override});
    let policy=await admin('status');
    assert.equal(policy.mode,'session');
    assert.equal(policy.count,0);
    const settingsCall=(mode,props={})=>admin('configure',{historyEpoch:policy.historyEpoch,confirmed:true,mode,...props});
    const row=n=>({prompt:'p'+n,reply:'a'+n,question:'同文',body:'body '+n,version:'v'+n,at:n,prev:null,next:null});
    const put=(historyEpoch,...items)=>query('put',{historyEpoch,items});
    const get=(historyEpoch,n,props={})=>query('get',{historyEpoch,prompt:'p'+n,version:'v'+n,...props});
    assert.equal((await put(policy.historyEpoch,row(1))).ok,false);
    assert.equal((await settingsCall('forever',{confirmed:false})).ok,false);
    assert.equal((await settingsCall('forever',{historyEpoch:'other'})).ok,false);
    assert.equal((await query('configure',{mode:'forever',confirmed:true})).ok,false);
    policy=await settingsCall('forever');
    assert.equal(policy.ok,true);
    assert.deepEqual(await notices(),[[1,{op:'history-reset',reason:'settings',mode:'forever'}]]);
    for(const spoof of [{id:'else'},{tab:{id:1,incognito:true}},{tab:{id:2}},{frameId:1},{url:sender.url+'?temporary-chat=true'},
      {url:'https://chatgpt.com/c/elsewhere'},{origin:'https://example.com'}]){
      assert.equal((await query('index',{},spoof)).ok,false);
    }
    for(const bad of [{private:false},{scope:'b'.repeat(64)},{branch:''},{slot:'expired'},{epoch:'old'}]){
      assert.equal((await query('index',bad)).ok,false);
    }
    let {historyEpoch:token}=await query('index');
    assert.equal((await put(token,row(1),{...row(2),body:''})).ok,false);
    assert.equal((await admin('status')).count,0);
    const records=Array.from({length:512},(_,i)=>row(i+1));
    assert.equal((await put(token,...records)).stored,records.length);
    const index=await query('index');
    assert.equal(index.items.length,512);
    assert.equal(index.items.some(row=>'body' in row),false);
    assert.deepEqual((await query('index',{branch:'fork'})).items,[]);
    assert.equal((await get(token,12,{branch:'fork'})).ok,false);
    assert.deepEqual((await get(token,509)).item,row(509));
    assert.equal((await put(token,{...row(12),at:600,version:'changed',body:'新回答'})).stored,1);
    assert.equal((await put(token,row(12))).stored,0);
    assert.equal((await get(token,12)).ok,false);
    assert.equal((await get(token,12,{version:'changed'})).item.body,'新回答');
    assert.equal((await put(token,{...row(14),prev:'p13',next:'p15'})).stored,1);
    assert.equal((await put(token,{...row(14),at:17})).stored,1);
    assert.deepEqual((await get(token,14)).item,{...row(14),prev:'p13',next:'p15',at:17});
    const changed={...row(14),reply:'new14',at:18,version:'new14',body:'revised'};
    assert.equal((await put(token,changed)).stored,1);
    assert.deepEqual((await get(token,14,{version:'new14'})).item,{...changed,prev:'p13'});
    await restart();await context();
    token=(await query('index')).historyEpoch;
    assert.deepEqual((await get(token,509)).item,row(509));
    console.log('PASS · opt-in, trusted owner, atomic pairs, branch and version checks, 512 rows and worker restart');

    const meter=await admin('status');
    assert.ok(meter.used>0);
    assert.equal((await settingsCall('limited',{limit:750})).ok,false);
    assert.equal((await admin('status')).used,meter.used);
    policy=await settingsCall('limited',{limit:750,allowTrim:true});
    assert.ok(policy.ok&&policy.used<=750&&policy.count>0&&policy.count<512);
    assert.equal((await put(token,row(18))).ok,false);
    token=(await query('index')).historyEpoch;
    assert.ok((await get(token,509)).ok,'the last read row should survive trimming');
    assert.equal((await put(token,{...row(3),body:'🔍'.repeat(800)})).error,'quota');
    assert.equal((await admin('status')).used,policy.used);
    const saved=(await query('index')).items;
    const failed=await query('put',{historyEpoch:token,inject:'bodies',
      items:[{...row(509),version:'replace',at:999,body:'x'.repeat(450)}]});
    assert.equal(failed.error,'quota');
    assert.deepEqual((await query('index')).items,saved);
    assert.deepEqual(await admin('status'),policy);
    assert.deepEqual((await get(token,509,{inject:'index'})).item,row(509));
    assert.ok((await get(token,509)).ok);
    policy=await settingsCall('session');
    assert.deepEqual((await query('index')).items,[]);
    assert.equal((await get(token,509)).ok,false);
    policy=await settingsCall('forever');
    assert.equal((await put(token,row(18))).ok,false);
    token=(await query('index')).historyEpoch;
    assert.ok((await get(token,509)).ok);
    console.log('PASS · downgrade consent, LRU, quota rollback, session opt-out and stale settings');

    const change=(op,props={})=>call({...proof,op,...props},sender);
    await notices();
    const pause=await change('conversation',{patch:{noStore:true}});
    assert.deepEqual(await notices(),[[1,{op:'history-reset',reason:'pause',scope}]]);
    assert.equal((await get(token,509)).ok,false);
    proof.revision=pause.revision;
    assert.equal((await query('index')).ok,false);
    proof.revision=(await change('conversation',{patch:{noStore:false}})).revision;
    assert.equal((await put(token,row(1))).ok,false);
    token=(await query('index')).historyEpoch;
    assert.ok((await get(token,509)).ok);
    const mark=['p1','v1',95,0,0,0];
    assert.equal(await change('save',{items:['尚未发出'],ids:['one']}),true);
    assert.equal(await change('place',{place:mark}),true);
    const clear=(category,props={})=>call({op:'clear',epoch:proof.epoch,category,historyEpoch:policy.historyEpoch,...props},settings);
    await notices();
    assert.equal(await clear('history',{historyEpoch:undefined}),null);
    const cleared=await clear('history');
    assert.deepEqual(await notices(),[[1,{op:'history-reset',reason:'clear'}]]);
    assert.equal(cleared.epoch,proof.epoch);assert.equal(cleared.historyCleared,true);
    assert.equal((await put(token,row(1))).ok,false);
    assert.equal((await admin('status')).count,0);
    assert.deepEqual((await change('read')).items,['尚未发出']);
    assert.deepEqual(await change('place'),[mark]);
    token=(await query('index')).historyEpoch;
    assert.ok((await put(token,row(1))).ok);
    assert.equal(await change('clear-local-copy',{category:'history',confirmed:true}),true);
    assert.deepEqual(await notices(),[[1,{op:'history-reset',reason:'clear',scope}]]);
    assert.equal((await put(token,row(1))).ok,false);
    assert.equal((await admin('status')).count,0);
    assert.deepEqual((await change('read')).items,['尚未发出']);
    assert.deepEqual(await change('place'),[mark]);
    token=(await query('index')).historyEpoch;
    assert.ok((await put(token,row(1))).ok);
    const legacy=await clear('all');
    assert.ok(legacy.epoch!==proof.epoch&&!legacy.historyCleared);
    await context();
    assert.deepEqual((await get(token,1)).item,row(1));
    assert.equal(await change('save',{items:['保留草稿'],ids:['two']}),true);
    assert.equal(await change('place',{place:mark}),true);
    policy=await admin('status');
    const mixed=await clear('reading',{includeHistory:true});
    assert.ok(mixed.historyCleared&&mixed.epoch!==proof.epoch);
    proof.epoch=mixed.epoch;
    assert.equal((await admin('status')).count,0);
    assert.deepEqual(await change('place'),[]);
    assert.deepEqual((await change('read')).items,['保留草稿']);
    assert.equal((await put(token,row(3))).ok,false);
    token=(await query('index')).historyEpoch;
    assert.ok((await put(token,row(1))).ok);
    assert.deepEqual(await query('clear-scope',{historyEpoch:token,confirmed:true}),{ok:true});
    assert.equal((await put(token,row(3))).ok,false);
    token=(await query('index')).historyEpoch;
    assert.ok((await put(token,row(1))).ok);
    assert.equal(await change('erase-conversation',{confirmed:key.slice(3)}),true);
    assert.equal((await admin('status')).count,0);
    assert.equal((await put(token,row(3))).ok,false);
    assert.equal((await query('index')).ok,false);
    console.log('PASS · scoped pause and resumption, category-specific clears, native deletion and delayed writes');
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
