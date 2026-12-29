// The actual extension worker + activity import, with only browser I/O mocked.
// No live browser, real account, host or desktop notifications.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto').webcrypto;
const script=name=>fs.readFileSync(path.join(__dirname,'../extension',name),'utf8');
const event=()=>{
  const listeners=[];
  return {listeners,addListener:fn=>listeners.push(fn),fire(...args){for(const fn of listeners)fn(...args)}};
};
function fixture(){
  const session={},local={},pages=new Map();
  const area=rows=>({
    async get(keys){return structuredClone(Object.fromEntries(Object.entries(rows).filter(([k])=>keys===null||[keys].flat().includes(k))))},
    async set(data){Object.assign(rows,structuredClone(data))},
    async remove(keys){for(const k of [keys].flat())delete rows[k]},
    async getKeys(){return Object.keys(rows)}
  });
  let clock=1700000000000,front=1;
  const output={badge:'',opened:[],held:[],restored:[],desktop:[],inline:[],popup:0};
  const getURL=name=>'chrome-extension://unit/'+name;
  // In Chrome an unfocused window can also have an active tab. Only query()
  // with lastFocusedWindow tells the worker which account is in front.
  const tab=id=>({id,active:front===id||!!pages.get(id)?.windowActive,incognito:!!pages.get(id)?.incognito,windowId:id+10});
  const permission={granted:false,level:'granted'};
  const notifications={
    onClicked:event(),onClosed:event(),
    async getPermissionLevel(){return permission.level},
    async clear(id){return true},
    async create(id,data){output.desktop.push({id,...structuredClone(data)});return id}
  };
  const chrome={
    storage:{session:area(session),local:area(local)},i18n:{getUILanguage:()=> 'en-US'},
    runtime:{id:'unit',getURL,onConnect:event(),onMessage:event()},
    tabs:{
      onRemoved:event(),onUpdated:event(),onActivated:event(),
      async query(){return [tab(front)]},
      async get(id){return tab(id)},
      async update(id,options){if(options.active)front=id;return tab(id)},
      async sendMessage(id,m,options){
        if(m.op!=='activity-target')return;
        const p=pages.get(id);
        if(!p||p.offline||p.doc!==options?.documentId||p.scope!==m.scope||p.nonce!==m.nonce)return;
        const item=p.items.get(m.prompt);
        switch(m.action){
          case 'inspect':
            if(!item||item.reply!==m.reply)return;
            return {ok:true,state:item.state,ordinal:item.ordinal,title:p.title,notificationTitle:p.notificationTitle,
              question:item.question,visible:!!p.visible,blocked:!!p.blocked};
          case 'notice':output.inline.push({tab:id,...structuredClone(m)});break;
          case 'open':
            if(!item||item.reply!==m.reply||item.state!==m.state||p.blocked)return;
            output.opened.push([id,m.prompt,m.reply]);break;
          case 'hold':output.held.push(id);return {ok:true,token:'saved-'+id};
          case 'check':return {ok:m.token==='saved-'+id&&!p.expired};
          case 'restore':
            if(m.token!=='saved-'+id)return;
            output.restored.push(id);break;
        }
        return {ok:true};
      }
    },
    windows:{async update(){}},
    action:{async setBadgeBackgroundColor(){},async setBadgeText({text}){output.badge=text},async openPopup(){output.popup++}},
    permissions:{async contains(){return permission.granted},onAdded:event(),onRemoved:event()}
  };
  const context=vm.createContext({
    chrome,crypto,URL,setTimeout,clearTimeout,Date:{now:()=>clock},
    importScripts:file=>vm.runInContext(script(file),context,{filename:file})
  });
  vm.runInContext(script('session.js'),context,{filename:'session.js'});
  const send=(message,sender)=>new Promise(resolve=>{
    let intercepted=0;
    for(const fn of chrome.runtime.onMessage.listeners)
      if(fn(structuredClone(message),{id:'unit',...sender},v=>resolve(structuredClone(v)))===true)intercepted++;
    assert.ok(intercepted<=1,'only one worker listener may own each request');
    if(!intercepted)resolve(undefined);
  });
  const popup={url:getURL('popup.html')};
  const panel=(action='list',body={})=>send({op:'activity',action,...body},popup);
  const update=patch=>send({op:'preferences',patch},popup);
  const page=(id,owner='a',scope=String(id))=>{
    const p={id,owner:owner.repeat(64),scope:scope.repeat(64),nonce:crypto.randomUUID(),doc:'doc-'+id,
      items:new Map(),title:'PRIVATE TITLE '+id,notificationTitle:'CONFIRMED TITLE '+id,key:'/c/example-'+id};
    pages.set(id,p);
    const sender=()=>({frameId:0,origin:'https://chatgpt.com',url:'https://chatgpt.com'+p.key,tab:tab(id),documentId:p.doc});
    const request=body=>send({op:'activity',owner:p.owner,scope:p.scope,nonce:p.nonce,...body},sender());
    const report=(state,prompt='q-'+id,reply='reply-'+id,extra={})=>{
      const row={state,prompt,reply,ordinal:p.items.size+1};
      if(state)p.items.set(prompt,{...row,question:'SECRET QUESTION '+id});
      return request({action:'update',...row,...extra});
    };
    const act=(action,prompt='q-'+id)=>request({action,...p.items.get(prompt)});
    const noStore=async()=>{
      const request=op=>({op,scope:p.scope,key:p.key});
      const {slot,epoch}=await send(request('context'),sender());
      return send({...request('conversation'),slot,epoch,patch:{noStore:true}},sender());
    };
    return Object.assign(p,{sender,report,act,noStore});
  };
  function grant(){
    chrome.notifications=notifications;
    permission.granted=true;chrome.permissions.onAdded.fire({permissions:['notifications']});
  }
  function connect(){
    const port={name:'activity-popup',sender:{id:'unit',...popup},onDisconnect:event(),postMessage(){}};
    chrome.runtime.onConnect.fire(port);return ()=>port.onDisconnect.fire();
  }
  const click=async()=>{
    notifications.onClicked.fire(output.desktop.at(-1).id);
    // A list request joins the same serial queue behind an asynchronous click.
    return panel();
  };
  const advance=(n=5000)=>{clock+=n;return clock};
  return {chrome,output,session,local,send,panel,update,page,grant,connect,click,permission,
    front:()=>front,activate:id=>{front=id},advance};
}

async function aggregation(){
  const f=fixture(),a=f.page(1),b=f.page(2),other=f.page(3,'b');
  const fake={op:'activity',action:'list'};
  for(const patch of [{id:'wrong'},{frameId:1},{tab:{id:1,incognito:true}},{url:'https://chatgpt.com.invalid/'}])
    assert.equal(await f.send(fake,{...a.sender(),...patch}),undefined);
  for(const invalid of [{prompt:{text:'SECRET QUESTION'}},{reply:['PRIVATE TITLE']},{ordinal:'PRIVATE TITLE'},{nonce:''}])
    await a.report('running','invalid','bad',invalid);
  assert.deepEqual((await f.panel()).tasks,[],'invalid message metadata cannot enter the activity index');
  await a.report('done','historical','old');
  assert.deepEqual((await f.panel()).tasks,[],'first scan never invents a completion');
  await a.report('running');
  await b.report('running');
  await other.report('running');
  const [one,two]=(await f.panel()).tasks;
  assert.equal(one.title,a.title);assert.equal(two.title,b.title);
  assert.equal((await f.panel()).tasks.length,2,'no cross-account tasks');
  await b.report('done');
  await b.report('done');
  assert.equal(f.output.badge,'1');
  assert.equal((await f.panel()).tasks.filter(x=>x.state==='done').length,1);
  await a.report('ask');
  assert.equal(f.output.badge,'!');
  assert.equal((await f.panel('ring',{uid:two.uid,ring:true})).ok,false,'finished replies cannot acquire a bell');
  b.offline=true;
  assert.equal((await f.panel()).tasks.find(x=>x.uid===two.uid).state,'lost');
  assert.equal((await f.panel('open',{uid:two.uid})).ok,false);
  assert.equal(f.front(),1);
  b.offline=false;
  b.items.get('q-2').reply='different-version';
  assert.equal((await f.panel('open',{uid:two.uid})).ok,false,'a different version must not receive the jump');
  assert.ok(!/PRIVATE TITLE|CONFIRMED TITLE|SECRET QUESTION|https:/.test(JSON.stringify([f.local,f.session])));
  f.chrome.tabs.onRemoved.fire(2);
  assert.equal((await f.panel()).tasks.length,1);
  assert.equal(f.output.opened.length,0);
}
async function reminders(){
  const f=fixture(),a=f.page(1),b=f.page(2);
  await a.report();await b.report('running');
  const uid=(await f.panel()).tasks[0].uid;
  assert.equal((await f.panel('ring',{uid,ring:true})).tasks[0].ring,true);
  await b.report('done');
  assert.equal(f.output.inline.length,1,'without permission use the current ChatGPT page');
  assert.equal(f.output.inline[0].tab,1);
  assert.ok(!JSON.stringify(f.output.inline).includes('PRIVATE TITLE'));
  assert.equal(f.output.desktop.length,0);
  f.grant();
  await f.update({autoNotify:true});
  const finish=async n=>{
    f.advance();
    await b.report('running','p-'+n,'r-'+n);
    await b.report('done','p-'+n,'r-'+n);
  };
  await finish(1);
  assert.equal(f.output.desktop.length,1,'grant is recognized without restarting the worker');
  assert.equal(f.output.desktop.at(-1).message,'Turndeck');
  await f.update({titles:true});
  await finish(2);
  assert.equal(f.output.desktop.at(-1).message,b.notificationTitle);
  assert.equal((await b.noStore()).noStore,true);
  await finish(3);
  assert.equal(f.output.desktop.at(-1).message,'Turndeck','noStore suppresses the title even when globally enabled');
  const before=f.output.desktop.length;
  await f.update({pauseUntil:-1});
  await finish(4);
  await f.update({pauseUntil:f.advance()+6000});
  await finish(5);
  b.visible=true;await finish(6);b.visible=false;
  const close=f.connect();await finish(7);close();
  await f.update({attention:false});
  await b.report('ask','ask','ask-id');
  await b.report('running','muted','m');
  const running=(await f.panel()).tasks.find(x=>x.state==='running');
  assert.equal((await f.panel('ring',{uid:running.uid,ring:false})).ok,true);
  await b.report('done','muted','m');
  assert.equal(f.output.desktop.length,before,'paused, visible, open panel and explicitly muted replies stay silent');
  assert.equal(f.output.inline.length,1);
  f.permission.level='denied';await finish(8);
  assert.equal(f.output.desktop.length,before);
  assert.equal(f.output.inline.length,2,'a denied system permission falls back without exposing a title');
  assert.ok(!/PRIVATE TITLE|CONFIRMED TITLE|SECRET QUESTION/.test(JSON.stringify(f.output.inline)));
}
async function unnamedConversation(){
  const f=fixture(),a=f.page(1),b=f.page(2);
  await a.report();f.grant();
  await f.update({autoNotify:true,titles:true});
  // A page titled "ChatGPT" has no confirmed chat title. Its first question
  // can still label the row in the popup, but must never reach the desktop.
  b.title='PRIVATE FIRST QUESTION';
  b.notificationTitle='';
  await b.report('running');await b.report('done');
  const [task]=(await f.panel()).tasks;
  assert.equal(task.title,b.title);
  assert.equal(task.question,'SECRET QUESTION 2');
  assert.equal(f.output.desktop.length,1);
  assert.equal(f.output.desktop[0].message,'Turndeck');
  assert.ok(!/PRIVATE FIRST QUESTION|SECRET QUESTION/.test(JSON.stringify([f.output.desktop,f.session,f.local])));
}
// Suspend only the response to inspect. Release it after a concurrent
// preference change was acknowledged, without relying on a timed sleep.
async function delayedInspection(change){
  const f=fixture(),a=f.page(1),b=f.page(2),other=f.page(3,'b');
  a.windowActive=other.windowActive=true;
  await a.report();await other.report();f.grant();
  await f.update({autoNotify:true,titles:true});
  await b.report('running');
  const send=f.chrome.tabs.sendMessage;
  let inspected,release;
  const started=new Promise(resolve=>{inspected=resolve});
  const resumed=new Promise(resolve=>{release=resolve});
  f.chrome.tabs.sendMessage=async(id,m,options)=>{
    const result=await send(id,m,options);
    if(id===b.id&&m.action==='inspect'){
      inspected(result);
      await resumed;
    }
    return result;
  };
  const completion=b.report('done');
  try{
    const reply=await Promise.race([started,completion.then(()=>null)]);
    assert.equal(reply?.notificationTitle,b.notificationTitle,'inspect must start before changing the policy');
    await change(f,b,other);
  }finally{release()}
  assert.equal((await completion)?.ok,true);
  assert.ok(!/PRIVATE TITLE|CONFIRMED TITLE|SECRET QUESTION/.test(JSON.stringify([f.output.desktop,f.output.inline])));
  return f.output;
}
async function delayedPrivacy(){
  const hidden=await delayedInspection(async f=>assert.equal((await f.update({titles:false})).titles,false));
  assert.equal(hidden.desktop[0]?.message,'Turndeck');
  const privateChat=await delayedInspection(async(f,b)=>assert.equal((await b.noStore()).noStore,true));
  assert.equal(privateChat.desktop[0]?.message,'Turndeck');
}
async function delayedPause(){
  const paused=await delayedInspection(async f=>assert.equal((await f.update({pauseUntil:-1})).pauseUntil,-1));
  assert.deepEqual([paused.desktop,paused.inline],[[],[]]);
  const disabled=await delayedInspection(async f=>assert.equal((await f.update({autoNotify:false})).autoNotify,false));
  assert.deepEqual([disabled.desktop,disabled.inline],[[],[]]);
  const reading=await delayedInspection((f,b)=>{b.visible=true});
  assert.deepEqual([reading.desktop,reading.inline],[[],[]],'a late inspection must not alert about a visible reply');
}
async function delayedRevocation(){
  const revoke=f=>{
    f.permission.granted=false;
    f.chrome.permissions.onRemoved.fire({permissions:['notifications']});
  };
  const revoked=await delayedInspection(revoke);
  assert.equal(revoked.desktop.length,0);
  assert.equal(revoked.inline.length,1,'the same-account in-chat fallback remains available');
  const paused=await delayedInspection(async f=>{
    revoke(f);
    assert.equal((await f.update({pauseUntil:-1})).pauseUntil,-1);
  });
  assert.deepEqual([paused.desktop,paused.inline],[[],[]],'the in-chat fallback must also recheck pause');
}
async function delayedWindowSwitch(){
  const switched=await delayedInspection((f,b,other)=>f.activate(other.id));
  assert.deepEqual([switched.desktop,switched.inline],[[],[]],'a different account is now focused');
  const incognito=await delayedInspection((f,b,other)=>{other.incognito=true;f.activate(other.id)});
  assert.deepEqual([incognito.desktop,incognito.inline],[[],[]]);
}
async function seenAndUndo(){
  const f=fixture(),a=f.page(1),b=f.page(2);
  await a.report('running');await b.report('running');
  await a.report('done');await b.report('done');
  const ids=(await f.panel()).tasks.map(x=>x.uid);
  assert.equal((await b.act('later')).deferred,true);
  await b.act('read');
  const done=await f.panel('seen',{ids});
  assert.equal(done.tasks.length,1);
  assert.equal(done.tasks[0].deferred,true,'bulk read preserves deferred answers');
  assert.equal((await f.panel('undo',{ids})).tasks.length,2);
  await f.panel('seen',{ids:[ids[1]]});
  assert.equal((await f.panel('undo',{ids:[ids[1]]})).tasks.find(x=>x.uid===ids[1]).deferred,true);
  await f.panel('seen',{ids:[ids[0]]});
  f.advance(8100);
  assert.equal((await f.panel('undo',{ids})).ok,false,'expired undo cannot resurrect a completed dismissal');
  await b.act('later');
  assert.equal((await f.panel()).tasks.length,0);
  assert.equal(f.output.badge,'');
  await a.report('running','another','second');await a.report('done','another','second');
  const close=f.connect();
  await a.act('read','another');
  assert.equal((await f.panel()).tasks.length,1,'opening the toolbar must not consume a reply');
  close();
  await a.act('read','another');
  assert.equal((await f.panel()).tasks.length,0);
}
async function burstAndPriority(){
  const f=fixture(),a=f.page(1),b=f.page(2),c=f.page(3);
  await a.report();f.grant();
  await f.update({autoNotify:true,titles:true});
  await b.report('running');await b.report('done');
  await c.report('running');await c.report('done');
  assert.equal(f.output.desktop.at(-1).message,'Turndeck','no single title on a combined alert');
  await f.click();
  assert.equal(f.output.popup,1,'a combined notice opens the list, not a guessed target');
  assert.equal(f.front(),1);
  await b.report('failed','second','version-2',{observed:true});
  assert.equal(f.output.badge,'!');
  await f.click();
  assert.equal(f.front(),2);
  assert.deepEqual(f.output.opened,[[2,'second','version-2']]);
}
async function duplicatePage(){
  const f=fixture(),a=f.page(1),b=f.page(2),duplicate=f.page(3,'a','2');
  await a.report();await b.report('running');
  await duplicate.report('running','q-2','reply-2');
  const [row]=(await f.panel()).tasks;
  await f.panel('ring',{uid:row.uid,ring:true});
  await b.report('done');
  await duplicate.report('done','q-2','reply-2');
  assert.equal(f.output.inline.length,1,'a duplicated browser tab never doubles a reminder');
  f.chrome.tabs.onRemoved.fire(2);
  const tasks=(await f.panel()).tasks;
  assert.equal(tasks.length,1);
  assert.equal(tasks[0].uid,row.uid);
  assert.equal(tasks[0].state,'done');
  assert.equal((await f.panel('open',{uid:row.uid})).ok,true);
  assert.equal(f.front(),3);
  await duplicate.report('running','q-2','reply-2');
  const again=(await f.panel()).tasks[0];
  assert.notEqual(again.uid,row.uid,'a regeneration must not inherit the earlier command identity');
  assert.equal(again.ring,undefined);
  assert.equal((await f.panel('open',{uid:row.uid})).ok,false);
}
async function completionIdentity(){
  const f=fixture(),a=f.page(1),b=f.page(2);
  await a.report();
  await b.report('running','late-id','');
  const [row]=(await f.panel()).tasks;
  await f.panel('ring',{uid:row.uid,ring:true});
  await b.report('done','late-id','arrived');
  const [finished]=(await f.panel()).tasks;
  assert.equal(finished.uid,row.uid);
  assert.equal(finished.state,'done');
  assert.equal(f.output.inline.length,1);
  await b.report('running','stopped','partial');
  await b.report('failed','stopped','partial',{stopped:true});
  assert.equal(f.output.inline.length,1,'intentional stop must not trigger an interruption alert');
  assert.equal((await f.panel()).tasks.length,1);
}
async function navigation(){
  const f=fixture(),a=f.page(1),b=f.page(2),c=f.page(3);
  await a.report();await b.report('running');await c.report('running');
  await b.report('done');await c.report('ask');
  const [two,three]=(await f.panel()).tasks;
  b.blocked=true;
  assert.equal((await f.panel('open',{uid:two.uid})).ok,false);
  assert.equal(f.front(),1);
  b.blocked=false;
  assert.equal((await f.panel('open',{uid:two.uid})).ok,true);
  assert.equal(f.front(),2);
  assert.equal((await f.panel('open',{uid:three.uid})).ok,true);
  assert.equal(f.front(),3);
  assert.ok((await f.panel()).back);
  assert.equal((await f.panel('return')).ok,true);
  assert.equal(f.front(),2);
  assert.equal((await f.panel('return')).ok,true);
  assert.equal(f.front(),1);
  assert.deepEqual(f.output.restored,[2,1]);
  await f.panel('open',{uid:two.uid});
  a.expired=true;
  assert.equal((await f.panel('return')).ok,false);
  assert.equal(f.front(),2,'expired work state must not switch the tab');
}
async function notificationTarget(){
  const f=fixture(),a=f.page(1),b=f.page(2),c=f.page(3);
  await a.report();f.grant();
  await f.update({autoNotify:true});
  await b.report('running');await b.report('done');
  f.advance();
  f.permission.level='denied';
  await c.report('running');await c.report('done');
  assert.equal(f.output.desktop.length,1);
  await f.click();
  assert.notEqual(f.front(),3,'clicking an earlier system notification cannot open a later inline fallback');
}
async function ownerBoundary(){
  const f=fixture(),a=f.page(1),b=f.page(2,'b');
  b.windowActive=true;
  await a.report();f.grant();
  await f.update({autoNotify:true,titles:true});
  await b.report('running');await b.report('done');
  assert.equal((await f.panel()).tasks.length,0);
  assert.equal(f.output.desktop.length,0,'background accounts cannot disclose titles to the active account');
  assert.equal(f.output.badge,'','the current account has no pending answers');
}
async function verifyActivity(){
  const failures=[];
  for(const fn of [aggregation,reminders,unnamedConversation,delayedPrivacy,delayedPause,delayedRevocation,delayedWindowSwitch,
    seenAndUndo,burstAndPriority,duplicatePage,completionIdentity,navigation,notificationTarget,ownerBoundary]){
    try{await fn();console.log('PASS · '+fn.name)}
    catch(error){failures.push(error);console.error('FAIL · '+fn.name,error.message)}
  }
  if(failures.length)throw new AggregateError(failures,'activity regression');
}
module.exports=verifyActivity;
if(require.main===module)verifyActivity().catch(error=>{console.error(error);process.exitCode=1});
