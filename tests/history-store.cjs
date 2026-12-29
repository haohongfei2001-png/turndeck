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
  const notices=[],checks=[];
  let routeReply;
  self.chrome={
    runtime:{id:'unit',getURL:file=>'chrome-extension://unit/'+file,onMessage:{addListener(fn){listener=fn}}},
    storage:{local:map(),session:map()},tabs:{onRemoved:{addListener(){}},
      async sendMessage(tab,msg,options){
        if(msg.op==='history-reset')notices.push([tab,msg]);
        if(msg.op==='confirm-route'){
          checks.push([tab,msg,options]);
          if(routeReply==='gone')throw Error('Document closed');
          return routeReply;
        }
      }}
  };
  importScripts('/session.js');
  // A matching body from a second transaction can already belong to a
  // different revision. Observe the real transaction boundaries in this
  // disposable worker without replacing the IndexedDB operations.
  const accesses=[],transaction=IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction=function(...args){
    const tx=transaction.apply(this,args),names=tx.objectStoreNames;
    if(names.contains('index')||names.contains('bodies'))
      accesses.push({mode:tx.mode,index:names.contains('index'),bodies:names.contains('bodies')});
    return tx;
  };
  self.onmessage=({data:{request,sender}})=>{
    if(request.op==='route-checks'){
      routeReply=request.next;
      return postMessage(checks.splice(0));
    }
    if(request.op==='notices')return postMessage(notices.splice(0));
    if(request.op==='accesses')return postMessage(accesses.splice(0));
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
    const accesses=()=>call({op:'accesses'},settings);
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
    const ref=n=>({prompt:'p'+n,version:'v'+n});
    const touch=(historyEpoch,n,props={})=>query('touch',{historyEpoch,...ref(n),...props});
    const resume=(n,props={})=>query('index',{resume:{prompt:'p'+n,reply:'a'+n},...props});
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
    // After pushState Chromium can still report the document's initial
    // URL. Only the exact sending document can attest its live route.
    const documentId='00000000-0000-4000-8000-000000000001';
    const spa={...sender,url:'https://chatgpt.com/c/previous',documentId};
    const checks=next=>call({op:'route-checks',next},settings);
    const expected=[[1,{op:'confirm-route',key,scope},{documentId}]];
    const flight=(op,source=sender)=>call({...proof,op,token:'t'.repeat(36),prompt:'',after:'p1',reply:'a1',proof:''},source);
    for(const action of ['index','flight-arm']){
      const allowed=async source=>action==='index'?(await query('index',{},source))?.ok===true:
        await flight(action,source)===true;
      await checks(true);
      assert.equal(await allowed(spa),true,action);
      assert.deepEqual(await checks(true),expected,action);
      if(action==='flight-arm')assert.equal(await flight('flight-end'),true);
      for(const invalid of [{url:undefined},{documentId:undefined},{documentId:''},{documentLifecycle:'cached'},
        {frameId:1},{id:'other'},
        {tab:{id:1,incognito:true}},{origin:'https://other.invalid'},
        {url:'https://other.invalid/c/previous'},{url:spa.url+'?temporary-chat=true'},
        {url:sender.url+'?temporary-chat=true'}]){
        assert.equal(await allowed({...spa,...invalid}),false,action);
        assert.deepEqual(await checks(true),[],action);
      }
      for(const reply of [false,undefined,{ok:true},'true','gone']){
        await checks(reply);
        assert.equal(await allowed(spa),false,action);
        assert.deepEqual(await checks(true),expected,action);
      }
      if(action==='flight-arm')assert.equal(await flight('flight-read'),false);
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
    const neighbors=Array.from({length:11},(_,i)=>ref(i+2));
    await accesses();
    assert.deepEqual(await get(token,1,{near:neighbors}),{ok:true,rows:records.slice(0,12)});
    assert.deepEqual(await accesses(),[{mode:'readonly',index:true,bodies:true}]);
    assert.deepEqual((await get(token,1,{preview:true})).item,row(1));
    assert.deepEqual(await accesses(),[{mode:'readonly',index:true,bodies:true}]);
    for(const near of [[...neighbors,ref(13)],[ref(1)],[ref(2),ref(2)],
      [ref(2),{...ref(2),version:'other'}],[null],[{...ref(3),version:''}],ref(3)]){
      assert.equal((await get(token,1,{near})).error,'invalid');
    }
    assert.deepEqual(await get(token,1,{near:[ref(2)],branch:'fork'}),{ok:true,rows:[]});
    for(const resume of [null,{prompt:'p1'},{prompt:'p1',reply:'x'.repeat(2049)}])
      assert.equal((await query('index',{resume})).error,'invalid');
    assert.equal((await resume(1,{branch:'fork'})).item,undefined);
    assert.equal((await resume(1,{resume:{prompt:'p1',reply:'a2'}})).item,undefined);
    assert.equal((await put(token,{...row(12),at:600,version:'changed',body:'新回答'})).stored,1);
    assert.equal((await put(token,row(12))).stored,0);
    assert.equal((await get(token,12)).ok,false);
    assert.deepEqual(await get(token,12,{near:[ref(13),ref(999)]}),{ok:true,rows:[row(13)]});
    assert.deepEqual(await get(token,13,{near:[ref(12),ref(999)]}),{ok:true,rows:[row(13)]});
    assert.equal((await touch(token,12)).error,'missing');
    assert.equal((await touch(token,13,{branch:'fork'})).error,'missing');
    await accesses();
    const restored=await resume(12);
    assert.deepEqual(restored.item,{...row(12),at:600,version:'changed',body:'新回答'});
    assert.equal(restored.items.find(x=>x.prompt==='p12').version,restored.item.version);
    assert.equal(restored.items.some(x=>'body' in x),false);
    const reads=await accesses();
    assert.equal(reads.length,1);
    assert.deepEqual(reads[0],{mode:'readonly',index:true,bodies:true});
    assert.equal((await get(token,12,{version:'changed'})).item.body,'新回答');
    assert.equal((await put(token,{...row(14),prev:'p13',next:'p15'})).stored,1);
    assert.equal((await put(token,{...row(14),at:17})).stored,1);
    assert.deepEqual((await get(token,14)).item,{...row(14),prev:'p13',next:'p15',at:17});
    const changed={...row(14),reply:'new14',at:18,version:'new14',body:'revised'};
    assert.equal((await put(token,changed)).stored,1);
    assert.equal((await resume(14)).item,undefined);
    assert.deepEqual((await get(token,14,{version:'new14'})).item,{...changed,prev:'p13'});
    await restart();await context();
    token=(await query('index')).historyEpoch;
    assert.deepEqual((await get(token,509)).item,row(509));
    console.log('PASS · opt-in, trusted owner, atomic pairs, branch and version checks, 512 rows and worker restart');

    // Use multibyte bodies to distinguish a byte budget from a character
    // count. Trimming must favor the actual reader over speculative reads.
    const body='文'.repeat(200000);
    assert.equal((await put(token,{...row(513),body},{...row(514),body},
      {...row(515),body:body+body},row(516))).stored,4);
    const batch=await get(token,513,{near:[ref(514),ref(515)]});
    assert.ok(batch.ok&&batch.rows.length===1&&batch.rows[0].prompt==='p513');
    assert.equal(batch.rows[0].body===body,true);
    assert.deepEqual(await get(token,515,{near:[ref(516)]}),{ok:true,rows:[row(516)]});
    await accesses();
    assert.equal((await touch(token,509)).ok,true);
    assert.deepEqual(await accesses(),[{mode:'readwrite',index:true,bodies:false}]);
    assert.deepEqual(await get(token,1,{near:neighbors}),{ok:true,rows:records.slice(0,11)});
    console.log('PASS · one-snapshot resume, bounded read-only batches and mismatched records');

    const meter=await admin('status');
    assert.ok(meter.used>0);
    assert.equal((await settingsCall('limited',{limit:750})).ok,false);
    assert.equal((await admin('status')).used,meter.used);
    policy=await settingsCall('limited',{limit:750,allowTrim:true});
    assert.ok(policy.ok&&policy.used<=750&&policy.count>0&&policy.count<512);
    assert.equal((await put(token,row(18))).ok,false);
    assert.equal((await get(token,509,{near:[ref(1)]})).error,'stale');
    assert.equal((await touch(token,509)).error,'stale');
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
    assert.equal((await resume(509)).item,undefined);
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
    assert.equal((await get(token,509,{near:[ref(1)]})).ok,false);
    assert.equal((await touch(token,509)).ok,false);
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
    assert.equal((await get(token,509,{near:[ref(1)]})).error,'stale');
    assert.equal((await touch(token,509)).error,'stale');
    assert.equal((await admin('status')).count,0);
    assert.deepEqual((await change('read')).items,['尚未发出']);
    assert.deepEqual(await change('place'),[mark]);
    const oldToken=token;
    token=(await query('index')).historyEpoch;
    assert.ok((await put(token,row(1))).ok);
    assert.equal((await get(oldToken,1,{near:[ref(2)]})).error,'stale');
    assert.equal((await touch(oldToken,1)).error,'stale');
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
