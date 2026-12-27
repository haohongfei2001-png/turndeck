// Serialize writes with cleanup. A reload must read after the last input write,
// and closing a tab must clear its data after any outstanding writes.
const jobs = new Map();
const tabKey = id => 'tab.' + id + '.';
function run(id, action) {
  const job = (jobs.get(id) || Promise.resolve()).then(action, action);
  jobs.set(id, job);
  const done = () => { if (jobs.get(id) === job) jobs.delete(id); };
  job.then(done, done);
  return job;
}

const storage = chrome.storage.session;
// An interrupted read must not turn the first subsequent edit into a destructive
// replacement. Keep that document's edits distinct until the old data is read.
// One source per explicitly quoted row. Legacy quote flags carry no text.
function sourceList(record){
  return record.items.map((_,i)=>record.quotes?.includes(i)?record.sources?.[i]??null:null);
}
function validSources(items,quotes,sources){
  return sources===undefined||Array.isArray(sources)&&sources.length===items.length&&sources.every((s,i)=>
    s===null||quotes.includes(i)&&typeof s.text==='string'&&typeof s.prompt==='string'&&typeof s.reply==='string'&&
    Number.isInteger(s.part)&&Number.isInteger(s.start));
}
function original(record, documentId) {
  if (!record?.staged) return record ?? [];
  const {items, pending, quotes=[], files=[], staged} = record;
  if (documentId && staged.from === documentId) return {items,pending,quotes,files,sources:sourceList(record),expires:record.expires};
  return {items:[...staged.items,...items],sources:[...sourceList(staged),...sourceList(record)],files:[...(staged.files||[]),...files.map(i=>i+staged.items.length)],expires:[...(staged.expires||[]),...(record.expires||[])],quotes:[...(staged.quotes||[]),...quotes.map(i=>i+staged.items.length)],pending:[
    ...staged.pending,...pending.map(i => i + staged.items.length)
  ]};
}
// Local recovery is available only to a recognised user in a regular chat.
// Each tab leases its own record. Closing the tab (or restarting Chrome)
// releases that lease, without overwriting a second tab's independent drafts.
function valid(items,pending) {
  return Array.isArray(items) && items.every(item => typeof item==='string') &&
    Array.isArray(pending) && pending.every(i=>Number.isInteger(i) && i>=0 && i<items.length);
}
const local = chrome.storage.local;
const ttl = 7 * 24 * 60 * 60 * 1000;
const prefix = 'draft.';
const preferences = 'split';
const serial = 'local';
// A group is leased to a tab, but expiration belongs to each draft.
// Keep any quote and receipt indices aligned when an older sibling expires.
function prune(record,now=Date.now()){
  if(!record||!(record.until>now))return;
  const expires=record.expires??record.items.map(()=>record.until);
  const keep=record.items.map((_,i)=>i).filter(i=>expires[i]>now);
  const index=ids=>keep.flatMap((old,i)=>ids?.includes(old)?[i]:[]);
  const staged=prune(record.staged,now);
  // Preserve a blank editor alongside a real draft, but it must never
  // extend a lease's recovery deadline or outrank another tab's writing.
  let until=staged?.until||0;
  for(const i of keep)if(record.items[i]||record.quotes?.includes(i)||record.files?.includes(i))until=Math.max(until,expires[i]);
  if(!until)return;
  return {...(record.from?{from:record.from}:{}),items:keep.map(i=>record.items[i]),expires:keep.map(i=>expires[i]),
    sources:keep.map(i=>record.quotes?.includes(i)?record.sources?.[i]??null:null),
    pending:index(record.pending),quotes:index(record.quotes),files:index(record.files),
    until,...(staged?{staged}:{})};
}
async function cleaned(key,record){
  if(!record)return;
  const next=prune(record);
  if(!next)await local.remove(key);
  else if(next.until!==record.until||next.items.length!==record.items.length||next.staged?.items.length!==record.staged?.items.length)
    await local.set({[key]:next});
  return next;
}
async function cleanup() {
  const data=await local.get(null);
  for(const key of Object.keys(data)){
    if(key.startsWith(prefix))await cleaned(key,data[key]);
    if(/^(reading|activity)\./.test(key)&&data[key]?.until<=Date.now())await local.remove(key);
  }
}
if (local) {
  // Draft contents stay in the worker. The content script asks for just its
  // account and conversation, never a dump of all other local drafts.
  local.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'}).catch(()=>{});
  run(serial,cleanup).catch(()=>{});
}
// Keep group choice, lease transfer and reads in the same serial transaction.
// Metadata sent to a menu never includes draft text or message bodies.
const lifetime=30*86400000;
const settingsKey='recovery';
const defaults={enabled:true,epoch:''};
let settings;
async function policy(){
  return settings ??= (await local.get(settingsKey))[settingsKey] || defaults;
}
async function available(scope){
  const claimed=new Set(Object.entries(await storage.get(null)).filter(([k])=>k.includes('.lease.')).map(([,slot])=>slot));
  const keys=local.getKeys?await local.getKeys():Object.keys(await local.get(null));
  const choices=keys.filter(k=>k.startsWith(prefix+scope+'.')&&!claimed.has(k));
  if(!choices.length)return [];
  const data=await local.get(choices),groups=[];
  for(const slot of choices){
    const record=await cleaned(slot,data[slot]);
    if(record)groups.push({slot,record});
  }
  return groups.sort((a,b)=>b.record.until-a.record.until);
}
async function leaseFor(tab,scope){
  const lease=tabKey(tab)+'lease.'+scope;
  let slot=(await storage.get(lease))[lease];
  if(!slot){
    slot=(await available(scope))[0]?.slot || prefix+scope+'.'+crypto.randomUUID();
    await storage.set({[lease]:slot});
  }
  return {lease,slot};
}
const groupReading=slot=>'reading.'+slot;
async function context(scope,slot,initial){
  const bookmark='reading.'+scope,group=groupReading(slot),activity='activity.'+scope;
  const data=await local.get([group,bookmark,activity]);
  // Legacy builds stored only the conversation-wide fallback. Once a group
  // has its own place, a different tab's last read must never replace it.
  const row=data[group] || (initial?data[bookmark]:undefined);
  const changes=data[activity];
  const places=row?.until>Date.now()?row.list:[];
  const last=row?.until>Date.now()?row.last:undefined;
  return {slot,...await policy(),places:last?[last,...places.filter(p=>p[0]!==last[0]||p[1]!==last[1])]:places,
    activity:changes?.until>Date.now()?changes.list:[]};
}
async function metadata(tab,message){
  const {scope,op,place,target}=message;
  const prefs=await policy();
  if(op!=='context'&&(message.epoch||'')!==prefs.epoch)return false;
  const {lease,slot}=await leaseFor(tab,scope);
  if(op==='context')return context(scope,slot,true);
  if(message.slot&&message.slot!==slot)return false;
  if(op==='groups'){
    if(!prefs.enabled)return [];
    return (await available(scope)).map(({slot,record})=>({slot,edited:record.until-ttl,count:original(record).items.length}));
  }
  if(op==='switch'){
    if(!prefs.enabled||message.slot!==slot)return;
    const next=(await available(scope)).find(g=>g.slot===target);
    if(!next)return;
    const data=await context(scope,target,false);
    if(!(message.deadline>Date.now()))return;
    await storage.set({[lease]:target});
    return {...data,drafts:original(next.record)};
  }
  const activity=op==='activity';
  const bookmark=(activity?'activity.':'reading.')+scope;
  const key=activity||!message.slot?bookmark:groupReading(slot);
  const data=await local.get(key===bookmark?key:[key,bookmark]);
  const row=data[key]||data[bookmark];
  const list=row?.until>Date.now()?row.list:[];
  if(!place){
    if(row&&!list.length)await local.remove(key);
    return list;
  }
  const index=list.findIndex(p=>p[0]===place[0]&&p[1]===place[1]);
  // One event per substantive arrival/open. An older tab cannot relight
  // a version another tab already opened, or clear longer unseen text.
  if(activity&&index>=0){
    const prior=list[index];
    if(prior.length===6&&place.length===6){
      // Equality includes replacements of the same length and new artifacts.
      // A stale page cannot overwrite another page's newer observation.
      const same=prior[4]===place[4]&&prior[5]===place[5];
      if(same?prior[3]<=place[3]:message.previous!==prior[4]+'.'+prior[5])return prior;
    }else if(prior[2]>place[2] || (prior[2]===place[2]&&prior[3]<=place[3]))return prior;
  }
  // Track the last selection separately. A short answer needs no scroll
  // record. Preserve useful offsets when upgrading the legacy combined list.
  const rest=list.filter((_,i)=>i!==index);
  const next=activity?{list:[place,...rest].slice(0,256),until:Date.now()+lifetime}:
    {last:place,list:[place,...rest].filter(p=>p[2]||p[3]).slice(0,24),until:Date.now()+lifetime};
  await local.set({[key]:next,[bookmark]:next});
  return activity?place:true;
}
async function manage(message){
  const prefs=await policy();
  if(message.op==='status')return prefs;
  if(message.epoch!==prefs.epoch)return;
  const clear=message.op==='clear';
  const next={enabled:clear?prefs.enabled:message.enabled,epoch:crypto.randomUUID()};
  const keys=local.getKeys?await local.getKeys():Object.keys(await local.get(null));
  const remove=keys.filter(k=>k.startsWith(prefix)||clear&&/^(reading|activity)\./.test(k));
  if(remove.length)await local.remove(remove);
  // Discard leases and temporary copies too. Existing tabs retain live input
  // but cannot rewrite cleared records from stale caches or delayed events.
  const entries=await storage.get(null);
  const temporary=Object.keys(entries).filter(k=>/^tab\.\d+\./.test(k));
  if(temporary.length)await storage.remove(temporary);
  await local.set({[settingsKey]:next});
  settings=next;
  return next;
}
async function durable(tab, scope, op, value, sender, resume, message) {
  const prefs=await policy();
  if((message.epoch||'')!==prefs.epoch)return op==='read'?null:false;
  if(!prefs.enabled)return temporary(tabKey(tab)+scope,op,value,sender,resume);
  const {slot}=await leaseFor(tab,scope);
  if(message.slot&&message.slot!==slot)return op==='read'?null:false;
  if (op === 'read') {
    const record=await cleaned(slot,(await local.get(slot))[slot]);
    return original(record, resume ? sender.documentId : null);
  }
  const now=Date.now();
  value.expires=value.items.map((_,i)=>Math.min(value.expires?.[i]??now+ttl,now+ttl));
  value.until=Math.max(0,...value.expires);
  if (op === 'stage') {
    const record = (await local.get(slot))[slot];
    const old = original(prune(record),sender.documentId);
    const base = Array.isArray(old) ? {items:old,pending:[]} : old;
    // original() flattens staged data. Keep the original deadlines even
    // when this document clears every character of its temporary edit.
    value = {...base,until:Math.max(value.until,...(base.expires||[])), staged:{...value,from:sender.documentId}};
  }
  value=prune(value);
  if (!value) await local.remove(slot);
  else await local.set({[slot]:value});
  return true;
}
async function temporary(key,op,value,sender,resume){
  if(op==='read')return original((await storage.get(key))[key],resume?sender.documentId:null);
  if(op==='stage'){
    const old=original((await storage.get(key))[key],sender.documentId);
    const base=Array.isArray(old)?{items:old,pending:[]}:old;
    await storage.set({[key]:{...base,staged:{...value,from:sender.documentId}}});
  }else if(value.items.some(Boolean)||value.quotes.length||value.files?.length)await storage.set({[key]:value});
  else await storage.remove(key);
  return true;
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if(sender.id===chrome.runtime.id&&local&&chrome.runtime.getURL&&
     sender.url===chrome.runtime.getURL('options.html')&&!sender.tab?.incognito&&
     (['clear','status'].includes(message?.op)||message?.op==='retention'&&typeof message.enabled==='boolean')){
    run(serial,()=>manage(message)).then(respond,()=>respond(null));
    return true;
  }
  if (sender.id !== chrome.runtime.id || !Number.isInteger(sender.tab?.id) ||
      sender.frameId !== 0 || sender.origin !== 'https://chatgpt.com') return;
  const privateTab=sender.tab.incognito===true;
  if (message?.op==='view' && local) {
    const area=privateTab?storage:local;
    if (message.split!==undefined && typeof message.split!=='boolean')return;
    run(serial,async()=>{
      if (message.split!==undefined) await area.set({[preferences]:message.split});
      return (await area.get(preferences))[preferences]===true;
    }).then(respond,()=>respond(null));
    return true;
  }
  if (typeof message?.key !== 'string' || !/^\/(?:uc|c)\/[\w-]{6,100}$/.test(message.key)) return;
  const id = sender.tab.id, key = tabKey(id) + (message.scope || message.key);
  const {scope,op}=message;
  if (scope!==undefined && (!/^[0-9a-f]{64}$/.test(scope) || typeof scope!=='string' ||
      !message.key.startsWith('/c/') || !local))return;
  if (scope && !privateTab) {
    if(['context','place','activity','groups','switch'].includes(op)){
      const {place}=message;
      if(place!==undefined&&(!Array.isArray(place)||(place.length!==6&&!(op==='activity'&&place.length===4))||
        !place.slice(0,2).every(x=>typeof x==='string'&&x.length<=256)||
        !place.slice(2).every(Number.isFinite)))return;
      run(serial,()=>metadata(id,message)).then(respond,()=>respond(null));
      return true;
    }
    if(op!=='read' && op!=='stage' && op!=='save')return;
    const {items,pending=[],quotes=[],files=[],sources}=message;
    if(op!=='read' && (!valid(items,pending)||!valid(items,quotes)||!valid(items,files)||!validSources(items,quotes,sources)))return;
    const expires=message.expires;
    if(expires!==undefined&&(!Array.isArray(expires)||expires.length!==items?.length||!expires.every(Number.isFinite)))return;
    run(serial,()=>durable(id,scope,op,{items,pending,quotes,files,sources,expires},sender,message.resume,message))
      .then(respond,()=>respond(op==='read'?null:false));
    return true;
  }
  if(!['read','save','stage'].includes(op))return;
  const {items,pending=[],quotes=[],files=[],sources}=message;
  if(op!=='read'&&(!valid(items,pending)||!valid(items,quotes)||!valid(items,files)||!validSources(items,quotes,sources)))return;
  // Guests and private tabs use session storage only, but a global clear
  // must invalidate queued writes there just as it does for regular chats.
  run(serial,async()=>{
    const {epoch}=local?await policy():defaults;
    if(op!=='read'&&(message.epoch||'')!==epoch)return false;
    const data=await temporary(key,op,{items,pending,quotes,files,sources},sender,message.resume);
    if(op!=='read'||!epoch)return data;
    return {...(Array.isArray(data)?{items:data}:data),epoch};
  }).then(respond,()=>respond(op==='read'?null:false));
  return true;
});
chrome.tabs.onRemoved.addListener(id => {
  // Serialize removal with both kinds of write; do not release a lease
  // while its last keystroke is still being persisted.
  const outstanding=jobs.get(serial);
  const release=run(id, async () => {
    if(outstanding)await outstanding.catch(()=>{});
    const all = storage.getKeys ? await storage.getKeys() : Object.keys(await storage.get(null));
    const keys = all.filter(k => k.startsWith(tabKey(id)));
    if (keys.length) await storage.remove(keys);
  });
  // A read from a newly opened tab must queue behind lease release, too.
  run(serial,()=>release).catch(()=>{});
});
