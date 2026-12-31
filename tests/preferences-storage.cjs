// Exercise the installed worker protocol without a network, account or browser.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto').webcrypto;
const worker=fs.readFileSync(path.join(__dirname,'../extension/session.js'),'utf8');

async function verifyStorage(){
  const disk=new Map(),memory=new Map(),notices=[];
  const area=rows=>({
    async get(keys){return structuredClone(Object.fromEntries([...rows].filter(([key])=>keys===null||[keys].flat().includes(key))))},
    async getKeys(){return [...rows.keys()]},
    async set(values){for(const [key,value] of Object.entries(values))rows.set(key,structuredClone(value))},
    async remove(keys){for(const key of [keys].flat())rows.delete(key)}
  });
  let listen,clock=1700000000000;
  const getURL=name=>'chrome-extension://unit/'+name;
  const chrome={
    runtime:{id:'unit',getURL,onMessage:{addListener(fn){listen=fn}}},
    storage:{local:area(disk),session:area(memory)},
    tabs:{onRemoved:{addListener(){}},async sendMessage(tab,msg){notices.push([tab,structuredClone(msg)])}}
  };
  const restart=()=>vm.runInNewContext(worker,{
    chrome,crypto,URL,Date:{now:()=>clock},importScripts:name=>assert.equal(name,'activity.js')
  });
  const call=(sender,message)=>new Promise(resolve=>{
    if(listen(structuredClone(message),{id:'unit',...sender},value=>resolve(structuredClone(value)))!==true)resolve(undefined);
  });
  const options={url:getURL('options.html')},popup={url:getURL('popup.html')};
  const admin=(op,body={})=>call(options,{op,...body});
  const update=patch=>call(popup,{op:'preferences',patch});
  const key='/c/first-123',scope='a'.repeat(64),other='b'.repeat(64);
  const page={origin:'https://chatgpt.com',url:'https://chatgpt.com'+key,frameId:0,tab:{id:1}};
  const request=(op,extra={},tab=1)=>call({...page,tab:{id:tab}},{op,scope,key,...extra});
  const save=(text,extra={},tab)=>request('save',{items:[text],ids:['one'],...extra},tab);
  const place=['p','r',123,0,15,0];
  const mark=(extra={},tab)=>request('place',{at:clock,place,...extra},tab);
  const denied=async()=>{throw Error('interrupted storage')};

  disk.set('readerOptions',{rememberReading:false,draftLimit:2,titles:true});
  disk.set('split',true);
  restart();
  const initial=await admin('status');
  assert.deepEqual(initial,{draftLimit:2,rememberReading:false,enabled:true,epoch:'',split:true,
    startMode:'last',position:'last',width:'standard',scale:100,mode:'single',enter:'send',
    autoNotify:false,attention:true,pauseUntil:0});
  assert.deepEqual(await request('reader-options'),initial);
  assert.equal(await request('view'),true);
  assert.equal(await request('activity'),undefined);
  for(const sender of [page,{url:getURL('options.html#spoof')},{...popup,tab:{incognito:true}},{...options,id:'other'}])
    assert.equal(await call(sender,{op:'preferences',patch:{titles:true}}),undefined);
  for(const patch of [{},{scale:79},{scale:151},{scale:100.4},{mode:'all'},{enter:'noop'},{title:true},
    {pauseUntil:-2},{titles:1},{titles:true},{draftLimit:5},{enabled:false,epoch:''},{split:'true'},{noStore:false},{position:'any'}])
    assert.equal(await update(patch),null);
  assert.deepEqual(await admin('status'),initial);
  const change={scale:120,mode:'continuous',width:'wide',enter:'newline',autoNotify:true,
    attention:false,pauseUntil:-1,startMode:'native',position:'latest',rememberReading:true};
  const result=await update(change);
  assert.deepEqual(result,{...initial,...change});
  assert.deepEqual(notices.at(-1),[1,{op:'reader-options',...result}]);
  assert.equal(await request('view'),false);
  await request('view',{split:true});
  assert.equal(await request('view'),false,'explicit mode wins on next open');
  await update({startMode:'split'});
  await request('view',{split:false});
  assert.equal(await request('view'),true);
  const privatePage={...page,tab:{id:42,incognito:true}};
  const privateCall=(op,extra={})=>call(privatePage,{op,...extra});
  const privatePrefs=await privateCall('reader-options');
  assert.equal(privatePrefs.scale,100);
  assert.equal(privatePrefs.mode,'single');
  assert.equal(privatePrefs.draftLimit,3);
  assert.equal(privatePrefs.autoNotify,false);
  assert.equal(await privateCall('view'),false);
  await privateCall('view',{split:true});
  assert.equal(await privateCall('view'),true);
  await update({startMode:'last'});
  assert.equal(notices.some(([id,msg])=>id===42&&msg.op==='reader-options'),false);
  assert.equal(await request('view'),false);
  await admin('draft-limit',{draftLimit:4});
  assert.equal((await admin('status')).mode,'continuous','legacy changes preserve new keys');
  const before=await admin('status'),write=chrome.storage.local.set;
  chrome.storage.local.set=denied;
  assert.equal(await update({enabled:false,width:'standard'}),null);
  chrome.storage.local.set=write;
  assert.deepEqual(await admin('status'),before);
  const stopped=await update({enabled:false});
  assert.equal(stopped.enabled,false);assert.notEqual(stopped.epoch,before.epoch);
  assert.equal(await save('late',{epoch:before.epoch}),false);
  let {epoch}=await update({enabled:true});
  console.log('PASS · legacy preference migration, full broadcasts, trusted surfaces, atomic updates and view precedence');

  const {slot}=await request('context'),proof={epoch,slot};
  const preview=await request('context',{preview:true},2);
  await request('context',{scope:other},3);
  const layout={mode:'single',width:'standard',scale:90};
  const patch={noStore:false};
  const edit=(changes,extra={})=>request('conversation',{...proof,...extra,patch:changes});
  assert.equal(await edit(patch,{slot:'wrong'}),null);
  assert.equal(await edit(patch,{scope:other}),null);
  assert.equal(await edit({titles:true}),undefined);
  assert.equal(await edit(layout),undefined);
  assert.equal(await request('reader-layout',{patch:{enabled:false}}),undefined);
  assert.equal((await request('reader-layout',{patch:layout})).scale,90);
  assert.equal((await admin('status')).scale,90);
  assert.equal(await call({...page,tab:{id:1,incognito:true}},{op:'conversation',scope,key,...proof,patch}),undefined);
  assert.equal(await call({...page,url:'https://chatgpt.com/c/wrong-123'},{op:'conversation',scope,key,...proof,patch}),undefined);
  notices.length=0;
  assert.deepEqual(await request('conversation',{epoch,previewToken:preview.token,patch},2),{...patch,noStore:false});
  assert.deepEqual(notices.map(([tab])=>tab).sort(),[1,2]);
  assert.deepEqual((await request('context',{scope:other},3)).conversation,{noStore:false});
  assert.equal(await save('untouched',proof),true);
  assert.equal(await mark(proof),true);
  const paused=await edit({noStore:true});
  const pausedProof={...proof,revision:paused.revision};
  const attempt={token:crypto.randomUUID(),prompt:'',after:'previous',reply:'reply-id',proof:'a'.repeat(64)};
  const guard='draft.'+scope+'.flight';
  assert.equal(await request('flight-arm',{...attempt,...pausedProof,keep:true}),false);
  assert.equal(disk.has(guard),false);
  assert.equal(await save('stale',proof),false);
  assert.equal(await mark(pausedProof),false);
  assert.deepEqual((await request('context')).places,[]);
  assert.equal(await edit({reset:true},pausedProof),undefined);
  assert.deepEqual((await request('context')).conversation,{noStore:true,revision:paused.revision});
  await save('private edit',pausedProof);
  assert.deepEqual((await request('read',pausedProof)).items,['untouched']);
  await request('save',{...pausedProof,items:[],ids:[]});
  assert.equal(disk.has(slot),false);
  assert.equal(await edit({noStore:false}),null,'stale settings cannot re-enable storage');
  const {revision}=await edit({noStore:false},pausedProof);
  assert.notEqual(revision,paused.revision);
  restart();
  assert.equal(await save('outdated',pausedProof),false);
  const current={...proof,revision};
  const long='甲'.repeat(20000),until=clock+60000;
  const quoted={text:'原句',prompt:'question',reply:'answer',part:1,start:12};
  const baselineRows={...current,items:['',long,'乙'],ids:['blank','one','two'],expires:[until,until,until],
    quotes:[1],pending:[1],files:[1,1],sources:[null,quoted,null]};
  assert.equal(await request('save',baselineRows),true);
  restart();
  const moved={...current,items:['乙改',null],ids:['two','one'],expires:[until+1000,until],
    quotes:[1],pending:[1],files:[1,1],sources:[null,null]};
  assert.equal(await request('save',moved),true);
  const resumed=await request('read',current);
  assert.deepEqual(resumed.items,['乙改',long]);
  assert.deepEqual(resumed.sources,[null,quoted]);
  assert.deepEqual(resumed.files,[1,1]);
  assert.deepEqual(resumed.pending,[1]);
  for(const patch of [{expires:[until,until+1]},{ids:['two','missing']},{quotes:[]}]){
    assert.equal(await request('save',{...moved,...patch}),'need-snapshot');
    assert.deepEqual((await request('read',current)).items,['乙改',long]);
  }
  assert.equal(await request('save',{...moved,slot:'wrong'}),false);
  assert.equal(await request('save',{...moved,items:[null,null],sources:undefined}),undefined);
  console.log('PASS · cold reference resolution, reorder, quote, duplicate files, pending, wrong ID and revision');
  assert.equal(await save('active',current),true);
  assert.ok(!JSON.stringify(notices).includes('private edit'));
  assert.ok(!JSON.stringify([...disk]).includes('private edit'));
  assert.equal((await request('context')).places.length,1,'pausing did not clear the previous reading position');
  console.log('PASS · global layout, native preview, retired overrides, per-chat opt-out and stale-write barriers');

  assert.equal(await save('unrelated',{scope:other,epoch},3),true);
  assert.equal(await mark({scope:other,epoch},3),true);
  const clearChat=category=>request('clear-local-copy',{...current,category,confirmed:true});
  assert.equal(await clearChat('typo'),false);
  assert.equal(await request('clear-local-copy',{...current,category:'reading',confirmed:false}),false);
  const removeSession=chrome.storage.session.remove;
  chrome.storage.session.remove=denied;
  assert.equal(await clearChat('reading'),false);
  chrome.storage.session.remove=removeSession;
  restart();
  assert.equal(await mark(current),false,'pending scroll did not resurrect a cleared position');
  assert.equal(disk.has('reading.'+scope),false);
  assert.equal(disk.has('reading.'+other),true);
  assert.equal(await save('still editing',current),true);
  clock+=100;
  assert.equal(await mark(current),true);
  assert.equal(await clearChat('drafts'),true);
  assert.equal(await request('flight-arm',{...attempt,...current,keep:true}),false,'a reader cannot recreate the reservation');
  assert.equal(disk.has(guard),false);
  assert.equal(await save('old page',current),false);
  assert.equal(disk.has(slot),false);
  assert.equal(await mark(current),true,'drafts-only clear retains reading rights');
  assert.deepEqual((await request('read',{scope:other,epoch},3)).items,['unrelated']);
  const fresh=await request('context');
  assert.notEqual(fresh.slot,slot);
  assert.equal(await save('old page',current),false);
  assert.equal(await save('fresh',{...current,slot:fresh.slot}),true);
  console.log('PASS · scoped category clear, interrupted worker recovery and unaffected chat isolation');

  const clear=category=>admin('clear',{epoch,category});
  assert.equal(await clear('typo'),null);
  assert.equal(await admin('clear',{epoch:'wrong',category:'all'}),null);
  const flight='flight.'+scope;
  const first={token:crypto.randomUUID(),prompt:'',after:'u-previous',reply:'a-previous',proof:'a'.repeat(64)};
  const second={...first,token:crypto.randomUUID()};
  const arm=attempt=>request('flight-arm',attempt);
  assert.equal(await arm({...first,proof:'not a fingerprint'}),false);
  assert.equal(await arm(first),true);
  restart();
  assert.equal((await request('flight-read',second,2)).token,first.token);
  assert.equal(await arm(second),false);
  assert.equal(await request('flight-start',{...first,prompt:'received'}),true);
  assert.equal(await request('flight-end',first),false,'Stale manual unlock');
  assert.deepEqual(memory.get(flight),{...first,prompt:'received',since:clock});
  assert.equal(await request('flight-end',{...first,prompt:'received'}),true);
  assert.equal(await arm(second),true);
  assert.equal(await request('flight-start',{...first,prompt:'too-late'}),false);
  assert.equal(await request('flight-end',{...first,prompt:'received'}),false);
  assert.equal((await request('flight-read',first,2)).token,second.token);
  assert.equal(await request('flight-end',second),true);
  const writeSession=chrome.storage.session.set;
  chrome.storage.session.set=denied;
  assert.equal(await arm(second),null);
  chrome.storage.session.set=writeSession;
  assert.equal(memory.has(flight),false);
  console.log('PASS · pre-click reservation, worker restart, held ID, stale callbacks, manual unlock and storage failure');
  const durable={...first,...current,slot:fresh.slot,keep:true};
  assert.equal(await arm({...durable,slot}),false,'stale lease');
  assert.equal(await arm({...durable,revision:pausedProof.revision}),false,'stale opt-in');
  chrome.storage.local.set=denied;
  assert.equal(await arm(durable),null);
  chrome.storage.local.set=write;
  assert.equal(memory.has(flight)||disk.has(guard),false);
  assert.equal(await arm(durable),true);
  assert.deepEqual(disk.get(guard),{items:[],gate:[clock,first.after,first.reply,'']});
  memory.delete(flight);restart();
  assert.equal(await arm(second),false,'a new tab cannot bypass a cold reservation');
  const cold=await request('flight-read',second,2);
  assert.notEqual(cold.token,first.token);
  assert.equal(cold.proof,'');
  assert.equal(await request('flight-end',first),false);
  assert.equal(await request('flight-end',cold),true);
  assert.equal(disk.has(guard),false);
  assert.equal(await arm(durable),true);
  assert.equal(await request('flight-start',{...first,prompt:'accepted'}),true);
  memory.delete(flight);restart();
  const accepted=await request('flight-read',second,2);
  assert.equal(accepted.prompt,'accepted');
  assert.equal(await request('flight-end',accepted),true);
  disk.set(guard,{items:[],gate:[clock-7*86400000,'past','reply','']});
  restart();
  assert.equal(await request('flight-read',second),false);
  assert.equal(disk.has(guard),false);
  assert.equal(await arm(durable),true);
  console.log('PASS · cold reservation, minimal recovery data, lease, pause, expiry and interrupted writes');
  const removeDisk=chrome.storage.local.remove;
  chrome.storage.local.remove=denied;
  assert.equal(await clear('reading'),null);
  chrome.storage.local.remove=removeDisk;
  restart();
  const after=await admin('status');
  assert.notEqual(after.epoch,epoch);
  assert.equal(await mark({...current,slot:fresh.slot}),false);
  epoch=after.epoch;
  assert.equal([...disk.keys()].some(k=>k.startsWith('reading.')),false);
  assert.equal(disk.has(guard),true,'reading-only clear preserves unresolved delivery');
  const newProof={epoch,slot:fresh.slot,revision};
  assert.deepEqual((await request('read',newProof)).items,['fresh']);
  assert.equal(await save('keep editing',newProof),true);
  assert.equal(await mark(newProof),true);
  assert.equal(await request('save',{scope:undefined,items:['guest'],epoch},4),true);
  const reset=await clear('drafts');
  assert.notEqual(reset.epoch,epoch);
  assert.equal(await save('old editor',{...newProof,epoch:reset.epoch}),false);
  assert.equal(await mark({...newProof,epoch:reset.epoch}),true);
  assert.equal([...disk.keys()].some(k=>k.startsWith('draft.')),false);
  assert.equal(await request('flight-start',{...first,prompt:'late-receipt'}),true);
  assert.equal(disk.has(guard),false,'late receipt must not recreate a cleared reservation');
  assert.equal(memory.has('tab.4.'+key),false);
  epoch=reset.epoch;
  assert.equal((await clear('all')).scale,90);
  assert.equal(disk.has('reading.'+scope),false);
  assert.equal(memory.has(flight),true);
  assert.equal(disk.get('readerOptions').draftLimit,4);
  console.log('PASS · global category barriers survive restart, preserve settings and never release an active send');
}
module.exports=verifyStorage;
if(require.main===module)verifyStorage().catch(error=>{console.error(error);process.exitCode=1});
