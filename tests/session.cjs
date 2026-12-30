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
  chrome.runtime.getURL=name=>'chrome-extension://test/'+name;
  const store=map=>({
    async get(k){return Object.fromEntries([...map].filter(([key])=>k===null||[k].flat().includes(key)))},
    async getKeys(){return [...map.keys()]},
    async set(data){for(const [k,v] of Object.entries(data))map.set(k,v)},
    async remove(keys){for(const k of [keys].flat())map.delete(k)}
  });
  chrome.storage={session:store(db),local:store(persistent)};
  let now=Date.now();
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../extension/session.js'),'utf8'),{
    chrome,crypto:require('node:crypto').webcrypto,URL,Date:{now:()=>now}
  });
  const scope='1'.repeat(64);
  const send=(op,extra={},incognito=false)=>new Promise(resolve=>{
    assert.equal(receive({op,key,scope,...extra},{...sender,tab:{id:42,incognito}},resolve),true);
  });
  assert.equal(await send('save',{items:['secret']},true),true);
  assert.equal((await send('read',{},true)).items[0],'secret');
  assert.equal(persistent.size,0);
  assert.equal((await send('read')).length,0);
  const source={text:'selected fragment',prompt:'question-a',reply:'answer-b',part:0,start:4};
  await send('save',{items:['original'],pending:[0],quotes:[0],files:[0],sources:[source]});
  await send('stage',{items:['next']});
  const recovered=await send('read');
  assert.equal(recovered.items.join(),'next,original');
  assert.equal(recovered.pending.join(),'1');
  assert.equal(recovered.sources[0],null);assert.equal(recovered.sources[1].text,source.text);
  assert.equal(recovered.quotes.join(),'1');assert.equal(recovered.files.join(),'1');
  const retry=(op,extra={})=>new Promise(resolve=>
    receive({op,key,scope,...extra},{...sender,tab:{id:42},documentId:'docA'},resolve));
  await retry('save',{items:['original'],pending:[0],quotes:[0],files:[0]});
  await retry('stage',{items:['editing']});
  await retry('stage',{items:['next']});
  assert.equal((await retry('read',{resume:true})).items.join(),'original');
  assert.equal((await send('read')).items.join(),'next,original');
  const deadline=(await retry('read',{resume:true})).expires[0];
  await retry('stage',{items:[]});
  const cleared=await retry('read',{resume:true});
  assert.equal(cleared.items.join(),'original','Clearing temporary typing must not delete unread drafts');
  assert.equal(cleared.expires[0],deadline);
  assert.equal(cleared.pending.join(),'0');assert.equal(cleared.quotes.join(),'0');
  await retry('stage',{items:['next']});
  const alternate='2'.repeat(64);
  const transfer=(tab,op,extra={})=>new Promise(resolve=>
    receive({op,key,scope:alternate,...extra},{...sender,url:sender.origin+key,tab:{id:tab}},resolve));
  const expires=[now+50000,now+86400000];
  await transfer(200,'save',{items:['expire','keep'],expires,quotes:[0,1],files:[0,1,1],pending:[1],sources:[{...source,text:'expired fragment'},source]});
  const pair=[...persistent.values()].find(r=>r.items.includes('expire'));
  pair.expires[0]=now-100;
  const originalRemove=chrome.storage.session.remove;
  chrome.storage.session.remove=async keys=>{await new Promise(r=>setTimeout(r,45));return originalRemove(keys)};
  close(200);
  const restored=await transfer(201,'read');
  assert.equal(restored.items.join(),'keep');assert.equal(restored.pending.join(),'0');
  assert.equal(restored.sources.length,1);
  assert.equal(restored.sources[0].text,source.text);
  assert.equal(restored.sources[0].reply,source.reply);
  assert.ok(!JSON.stringify([...persistent.values()]).includes('expired fragment'));
  assert.equal(restored.files.join(),'0,0');assert.equal(restored.quotes.join(),'0');assert.equal(restored.expires[0],expires[1]);
  chrome.storage.session.remove=originalRemove;
  // A blank added in an older tab must not take priority over a newer draft.
  await transfer(202,'save',{items:['older',''],expires:[now+100,now+600]});
  await transfer(203,'save',{items:['newer'],expires:[now+400]});
  close(202);close(203);
  assert.equal((await transfer(204,'read')).items.join(),'newer');
  now+=100;
  assert.equal((await transfer(205,'read')).length,0,'A blank alone cannot keep a record alive');
  assert.ok(![...persistent.values()].some(r=>r.items.includes('older')),'Remove expired unclaimed drafts on read');
  await transfer(205,'save',{items:[''],quotes:[0],expires:[now+100]});
  assert.equal((await transfer(205,'read')).quotes.join(),'0','A quote without text is meaningful');
  await transfer(205,'save',{items:[''],files:[0],expires:[now+100]});
  assert.equal((await transfer(205,'read')).files.join(),'0','Do not drop a file-only draft');
  const place=['question-id','reply-id',234,0,-1,0];
  await transfer(205,'place',{place});
  assert.equal((await transfer(205,'place'))[0][2],234);
  const bookmark='reading.'+alternate;
  persistent.get(bookmark).until=now;
  assert.equal((await transfer(205,'place')).length,0);
  assert.equal(persistent.has(bookmark),false,'Remove expired reading information on read');
  console.log('PASS · interrupted edit cancellation, meaningful draft order and in-session expiry');
  // Conversation reading survives a change of draft lease. A shared
  // version consumes one entry without losing which prompt was selected.
  await transfer(205,'place',{place});
  const second=['second','reply-id',477,0,12,20];
  await transfer(206,'place',{place:second,peers:['question-id','second']});
  const context=await transfer(205,'context');
  assert.equal(context.places.length,1);
  assert.equal(context.places[0][0],'second');
  assert.equal(context.places[0][2],477);
  assert.equal(context.activity,undefined);
  assert.ok(![...persistent.keys()].some(k=>/^(activity\.|reading\.draft\.)/.test(k)));
  await transfer(205,'place',{place:['second','new-reply',820,0,13,10]});
  assert.equal((await transfer(206,'context')).places.length,2);
  assert.equal((await send('context')).places.length,0,'Reading must stay in this conversation');
  console.log('PASS · conversation reading, one place per shared version, no durable unread history');
  const write=chrome.storage.local.set;
  chrome.storage.local.set=async()=>{throw new Error('quota')};
  assert.equal(await send('save',{items:['fail']}),false);
  assert.equal((await send('read')).items.join(),'next,original');
  console.log('PASS · private storage separation, staged quote/receipt indices and quota errors');
  chrome.storage.local.set=write;
  const guest=(op,extra={})=>new Promise(resolve=>receive({op,key:'/uc/example123',...extra},sender,resolve));
  await guest('save',{items:['guest']});
  assert.equal((await guest('read')).items[0],'guest');
  const clear=new Promise(resolve=>receive({op:'clear',epoch:''},{id:'test',url:chrome.runtime.getURL('options.html')},resolve));
  const stale=guest('stage',{items:['stale']});
  const {epoch}=await clear;
  assert.ok(epoch);assert.equal(await stale,false);
  assert.equal(db.size,0);
  assert.equal((await send('read',{},true)).items.length,0);
  assert.equal((await guest('read')).items.length,0);
  assert.equal((await guest('read')).epoch,epoch);
  assert.equal(await guest('save',{items:['new'],epoch}),true);
  assert.equal((await guest('read')).items[0],'new');
  console.log('PASS · clearing guest and private session copies blocks stale writes and allows new edits');

  // A delivered original or a pending action must never be reindexed as a
  // plain editable sibling during quota recovery, expiry, or opt-out.
  const manage=(op,opts)=>new Promise(resolve=>receive({op,...opts},{id:'test',url:chrome.runtime.getURL('options.html')},resolve));
  const initial=await manage('status',{});
  assert.equal(initial.draftLimit,3);assert.equal(initial.rememberReading,true);
  for(const draftLimit of [0,5,1.5,'2',null])
    assert.equal(receive({op:'draft-limit',draftLimit},{id:'test',url:chrome.runtime.getURL('options.html')},()=>assert.fail('bad limit')),undefined);
  assert.equal(receive({op:'draft-limit',draftLimit:1},sender,()=>assert.fail('web preference write')),undefined);
  await send('place',{place,epoch});
  assert.equal((await manage('reading',{rememberReading:false})).epoch,epoch);
  assert.equal((await send('context')).places.length,0);
  assert.equal(await send('place',{place:second,epoch}),false,'A stale page must not persist a new position');
  assert.equal((await manage('draft-limit',{draftLimit:2})).rememberReading,false);
  assert.equal((await manage('reading',{rememberReading:true})).draftLimit,2);
  assert.equal((await send('context')).places[0][2],234);
  console.log('PASS · draft limit and reading preference independent of leases, guarded against invalid and stale writes');
  const account='e'.repeat(64),id1='original',id2='pending',id3='editable';
  const writeGroup=(items,ids,opts={})=>send('save',{scope:account,items,ids,epoch,...opts});
  const readGroup=(version=epoch)=>send('read',{scope:account,epoch:version});
  const sourceText={...source,text:'sensitive selection'};
  const ids=[id1,id2,id3],items=['source','action','sibling'];
  const flags={receipts:[0],pending:[1],quotes:[2],sources:[null,null,sourceText]};
  assert.equal(await writeGroup(items,ids,flags),true);
  chrome.storage.local.set=async data=>{
    if(Object.values(data).some(r=>r.items?.includes('oversized')))throw Error('quota');
    return write(data);
  };
  const partial=await writeGroup(['source','action','oversized'],ids,flags);
  assert.equal(partial.missing.join(),'2');
  const underPressure=await readGroup();
  assert.equal(underPressure.items.join(),'source,action');
  assert.equal(underPressure.receipts.join(),'0');assert.equal(underPressure.pending.join(),'1');
  assert.ok(!JSON.stringify([...persistent.values()]).includes(sourceText.text));
  chrome.storage.local.set=write;
  assert.equal(await writeGroup(items,ids,flags),true);
  const before=(await readGroup()).expires.join();
  const paused=await manage('retention',{enabled:false,epoch});
  assert.equal((await readGroup(paused.epoch)).expires.join(),before);
  assert.equal(await writeGroup(['late-write'],[id3]),false);
  assert.equal(await writeGroup(['source','action'],[id1,id2],{epoch:paused.epoch}),true);
  const stopped=await readGroup(paused.epoch);
  assert.equal(stopped.items.join(),'source,action');assert.equal(stopped.receipts.join(),'0');
  assert.equal(stopped.pending.join(),'1');
  assert.ok(!JSON.stringify([...persistent.values()]).includes(sourceText.text));
  const resumed=await manage('retention',{enabled:true,epoch:paused.epoch});
  assert.equal(await writeGroup(['stale'],[id3],{epoch:paused.epoch}),false);
  const restore=()=>readGroup(resumed.epoch);
  assert.equal((await restore()).items.join(),'source,action');
  console.log('PASS · partial saves, receipts, pending, quote expiry and opt-out reject stale writes');
  const remove=chrome.storage.local.remove;
  const deny=async()=>{throw Error('locked storage')};
  chrome.storage.local.set=chrome.storage.local.remove=deny;
  assert.equal(await writeGroup(['action'],[id2],{epoch:resumed.epoch,pending:[0]}),false);
  assert.equal(await restore(),null,'Stale record should remain inaccessible during storage outage');
  chrome.storage.local.set=write;chrome.storage.local.remove=remove;
  const restartWorker=()=>vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../extension/session.js'),'utf8'),{
    chrome,crypto:require('node:crypto').webcrypto,URL,Date:{now:()=>now}
  });
  restartWorker();
  const kept=await restore();
  assert.equal(kept.items.join(),'action');assert.equal(kept.pending.join(),'0');
  chrome.storage.local.set=chrome.storage.local.remove=deny;
  assert.equal(await writeGroup([],[],{epoch:resumed.epoch}),false);
  assert.equal(await restore(),null,'Failed clear cannot turn into an ordinary draft');
  chrome.storage.local.set=write;chrome.storage.local.remove=remove;
  restartWorker();
  assert.equal((await restore()).length,0);
  assert.ok(![...db.keys(),...persistent.keys()].some(k=>k.startsWith('withdraw.')));
  console.log('PASS · simultaneous write/remove failure quarantines stale rows across worker restart');

  // Interruption after deleting the first store but before clearing the
  // second must not let a stale page write back after the worker restarts.
  const oldEpoch=resumed.epoch;
  assert.equal(await writeGroup(['before-clear'],[id3],{epoch:oldEpoch}),true);
  assert.equal(await guest('save',{items:['private-copy'],epoch:oldEpoch}),true);
  const removeSession=chrome.storage.session.remove;
  chrome.storage.session.remove=deny;
  assert.equal(await manage('clear',{epoch:oldEpoch}),null);
  chrome.storage.session.remove=removeSession;
  restartWorker();
  assert.equal(await writeGroup(['resurrected'],[id3],{epoch:oldEpoch}),false,'Old editor restored cleared data');
  const fresh=await manage('status',{});
  assert.notEqual(fresh.epoch,oldEpoch);
  assert.deepEqual((await guest('read')).items.length,0);
  assert.ok(![...persistent.keys()].some(k=>k.startsWith('draft.')));
  console.log('PASS · interrupted cross-store clear finishes after worker restart without backfill');

  // The other tab is still editing when just this chat's clear is interrupted.
  const version=fresh.epoch,otherScope='a'.repeat(64);
  const current=await send('context'),sibling=await transfer(111,'context',{scope});
  const delayedSave=()=>transfer(111,'save',{scope,epoch:version,slot:sibling.slot,items:['old page']});
  assert.equal(await delayedSave(),true);
  assert.equal(await send('save',{scope:otherScope,epoch:version,items:['unrelated']}),true);
  const request={confirmed:key.slice(3),epoch:version,slot:current.slot};
  chrome.storage.session.remove=deny;
  assert.equal(await send('clear-local-copy',request),false);
  chrome.storage.session.remove=removeSession;
  restartWorker();
  assert.equal(await delayedSave(),false,'Stale tab revived a cleared conversation');
  assert.equal((await send('read',{epoch:version})).length,0);
  assert.equal((await send('read',{epoch:version,scope:otherScope})).items.join(),'unrelated');
  assert.equal(await send('save',{epoch:version,items:['fresh edit']}),true);
  assert.equal((await send('read',{epoch:version})).items.join(),'fresh edit');
  console.log('PASS · interrupted single-chat clear rejects the old lease and allows fresh edits');
  // A stable draft must not re-enter storage with each sibling edit.
  // The close queues immediately behind the last input, without a debounce.
  const long='甲'.repeat(20000),groupScope='d'.repeat(64);
  const longIds=['long','short'],expiry=now+10000;
  const edit=(text,more={})=>transfer(302,'save',{scope:groupScope,epoch:version,items:[long,text],
    ids:longIds,expires:[expiry,now+20000],files:[0,0],pending:[0],...more});
  assert.equal(await edit('乙'),true);
  let bytes=0,calls=0,repeated=0;
  chrome.storage.local.set=async data=>{
    const json=JSON.stringify(data);
    calls++;bytes+=Buffer.byteLength(json);if(json.includes(long))repeated++;
    return write(data);
  };
  const edits=Array.from({length:40},(_,i)=>edit('乙'.repeat(i+2)));
  close(302);
  const recoveredGroup=()=>transfer(303,'read',{scope:groupScope,epoch:version});
  const latestLong=await recoveredGroup();
  chrome.storage.local.set=write;
  assert.ok((await Promise.all(edits)).every(ok=>ok===true));
  assert.equal(latestLong.items.join(),long+','+'乙'.repeat(41));
  assert.equal(latestLong.pending.join(),'0');assert.equal(latestLong.files.join(),'0,0');
  assert.equal(latestLong.expires[0],expiry);
  console.log('Draft storage calls / submitted JSON bytes / unchanged long writes',calls,bytes,repeated);
  assert.equal(calls,40);assert.equal(repeated,0);
  restartWorker();
  assert.equal((await recoveredGroup()).items.join(),latestLong.items.join());
  const persist=(items,ids,more={})=>transfer(303,'save',{scope:groupScope,epoch:version,items,ids,...more});
  assert.equal(await persist(['short',long],longIds.slice().reverse(),{receipts:[1],expires:[now+30000,expiry]}),true);
  const moved=await recoveredGroup();
  assert.equal(moved.items.join(),'short,'+long);assert.equal(moved.receipts.join(),'1');
  now=expiry+1;
  assert.equal((await recoveredGroup()).items.join(),'short');
  assert.ok(!JSON.stringify([...persistent.values()]).includes(long));
  assert.equal(await persist([long, 'B'],longIds),true);
  const longQuota='超'.repeat(10000);
  chrome.storage.local.set=async data=>{
    if(JSON.stringify(data).includes(longQuota))throw Error('quota');
    return write(data);
  };
  const blockedSibling=await persist([long,longQuota],longIds);
  chrome.storage.local.set=write;
  assert.equal(blockedSibling.missing.join(),'1');
  assert.equal((await recoveredGroup()).items.join(),long);
  assert.equal(await persist([long,'B'],longIds),true);
  const chat=await transfer(303,'context',{scope:groupScope});
  const rows=()=>[...persistent].filter(([key])=>key.startsWith('draft.'+groupScope+'.'));
  const savedLong=()=>rows().find(([,row])=>row.items.includes(long));
  const [child]=savedLong();
  assert.equal(rows().length,2);
  assert.ok(rows().every(([,row])=>row.items.every(v=>typeof v==='string')),'Direct rollback needs ordinary string records');
  assert.equal((await transfer(304,'read',{scope:groupScope,epoch:version})).length,0);
  const available=()=>transfer(304,'groups',{scope:groupScope,epoch:version});
  assert.equal((await available()).length,0,'An open group must own all of its rows');
  assert.equal(await transfer(303,'stage',{scope:groupScope,epoch:version,items:['new edit'],ids:['new']}),true);
  const joined=await recoveredGroup();
  assert.equal(joined.items.join(),'new edit,'+long+',B');
  assert.equal(await persist([long,'B'],longIds,{pending:[0],quotes:[0],sources:[source,null],files:[0,0]}),true);
  const legacy=persistent.get(child);
  assert.equal(legacy.pending.join(),'0');assert.equal(legacy.quotes.join(),'0');
  assert.equal(legacy.sources[0].text,source.text);assert.equal(legacy.files.join(),'0,0');
  assert.equal(legacy.ids.join(),longIds[0]);
  // A downgrade may edit one recovered row independently. Its next save is
  // a normal legacy group, without the extension to the storage format.
  persistent.set(child,{ids:['long'],items:['older browser edit'],until:legacy.until,expires:legacy.expires});
  restartWorker();
  assert.equal((await recoveredGroup()).items.join(),'B');
  assert.equal((await available()).length,1);
  assert.equal((await available())[0].slot,child);
  assert.equal(await persist([long,'B'],longIds),true);
  assert.equal(persistent.get(child).items[0],'older browser edit');
  assert.equal(await transfer(303,'clear-local-copy',{scope:groupScope,epoch:version,slot:chat.slot,confirmed:true,category:'drafts'}),true);
  assert.equal(rows().length,0);
  assert.equal((await recoveredGroup()).length,0);
  assert.equal(await persist([long,'C'],longIds),true);
  // A failed removal must quarantine both normal and downgraded reads.
  const [withdrawn]=savedLong();
  chrome.storage.local.set=chrome.storage.local.remove=deny;
  assert.equal(await persist(['C'],['short']),false);
  assert.ok(db.has('withdraw.'+withdrawn));
  assert.equal(await recoveredGroup(),null);
  chrome.storage.local.set=write;chrome.storage.local.remove=remove;
  restartWorker();
  assert.equal((await recoveredGroup()).items.join(),'C');
  assert.ok(!JSON.stringify([...persistent.values()]).includes(long));
  assert.equal(await persist([long,'D'],longIds),true);
  chrome.storage.local.remove=deny;
  assert.equal(await persist(['D'],['short']),true);
  assert.ok(!JSON.stringify([...persistent.values()]).includes(long),'Retired rows must be empty before removal');
  chrome.storage.local.remove=remove;
  restartWorker();
  assert.equal((await recoveredGroup()).items.join(),'D');assert.equal(rows().length,1);
  const third='丙'.repeat(5000);
  const trio=[long,'中间',third],threeIds=['long','short','other'];
  assert.equal(await persist(trio,threeIds,{expires:[now+5000,now+3000,now+6000],pending:[0,1],
    receipts:[2],quotes:[1,2],sources:[null,source,sourceText],files:[0,1,2,2]}),true);
  restartWorker();
  const triple=await recoveredGroup();
  assert.equal(triple.items.join(),trio.join());assert.equal(triple.ids.join(),threeIds.join());
  assert.equal(triple.pending.join(),'0,1');assert.equal(triple.files.join(),'0,1,2,2');
  assert.equal(triple.quotes.join(),'1,2');assert.equal(triple.sources[2].text,sourceText.text);
  assert.equal(triple.receipts.join(),'2');assert.equal(rows().length,3);
  now+=3100;restartWorker();
  const outside=await recoveredGroup();
  assert.equal(outside.items.join(),long+','+third);assert.equal(outside.pending.join(),'0');
  assert.equal(outside.receipts.join(),'1');assert.equal(outside.files.join(),'0,1,1');
  assert.equal(await persist([],[]),true);assert.equal(rows().length,0);
  console.log('PASS · long sibling, immediate close, restart, lease, reorder, rollback, expiry and clear');
  chrome.tabs.sendMessage=()=>new Promise(()=>{});
  const stalled=manage('retention',{enabled:false,epoch:version});
  const observed=send('context',{scope:otherScope});
  let timer;
  try{
    const result=await Promise.race([Promise.all([stalled,observed]),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Frozen tab blocked another chat')),500)})]);
    assert.equal(result[0].epoch,result[1].epoch);
    assert.equal(result[1].enabled,false);
  }finally{clearTimeout(timer)}
  console.log('PASS · frozen recipients cannot block unrelated draft operations');
};
