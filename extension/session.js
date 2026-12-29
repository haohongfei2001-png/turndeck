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
// Stable per-draft identities make deletion independent of the ordinal, text
// and delivery state of adjacent editors. Older groups need no migration write.
const idsOf=row=>row.ids||row.items.map((_,i)=>'old-'+(row.expires?.[i]||row.until||0)+'-'+i);
const flags=['pending','quotes','files','receipts'];
function original(record, documentId) {
  if (!record)return [];
  if (!record.staged)return {...record,ids:idsOf(record)};
  const {staged,...base}=record;
  const current={...base,ids:idsOf(base),sources:sourceList(base)};
  if(documentId&&staged.from===documentId)return current;
  const result={items:[...staged.items,...base.items],ids:[...idsOf(staged),...current.ids],
    sources:[...sourceList(staged),...current.sources],expires:[...(staged.expires||[]),...(base.expires||[])]};
  for(const key of flags)result[key]=[...(staged[key]||[]),...(base[key]||[]).map(i=>i+staged.items.length)];
  return result;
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
const keysOf=async area=>area.getKeys?area.getKeys():Object.keys(await area.get(null));
// A group is leased to a tab, but expiration belongs to each draft.
// Keep any quote and receipt indices aligned when an older sibling expires.
function prune(record,now=Date.now()){
  if(!record||!(record.until>now))return;
  const expires=record.expires??record.items.map(()=>record.until);
  const keep=record.items.map((_,i)=>i).filter(i=>expires[i]>now);
  return project(record,keep,prune(record.staged,now));
}
// Rebuild every aligned field together. In particular a delivered original
// must never reappear as an editable draft after a sibling is filtered out.
function project(record,keep,staged){
  const expires=record.expires??record.items.map(()=>record.until);
  const ids=idsOf(record);
  let until=staged?.until||0;
  for(const i of keep)if(record.items[i]||record.quotes?.includes(i)||record.files?.includes(i))until=Math.max(until,expires[i]);
  if(!until)return;
  const result={...(record.from?{from:record.from}:{}),items:keep.map(i=>record.items[i]),expires:keep.map(i=>expires[i]),
    ids:keep.map(i=>ids[i]),sources:keep.map(i=>record.quotes?.includes(i)?record.sources?.[i]??null:null),
    until,...(staged?{staged}:{})};
  // Reindex every marker, including multiple attachments in a single row.
  const indexes=new Map(keep.map((old,i)=>[old,i]));
  for(const key of flags)result[key]=(record[key]||[]).filter(i=>indexes.has(i)).map(i=>indexes.get(i));
  return result;
}
// If even a shrinking write fails, quarantine only the obsolete identities.
// No message text is copied. A surviving marker is retried before any read,
// including a read by a different tab after the original lease is released.
const blocked=new Map(),blockPrefix='withdraw.';
async function withhold(slot,ids){
  const blockedIds=[...new Set([...(blocked.get(slot)||[]),...ids])];
  if(!blockedIds.length)return;
  blocked.set(slot,blockedIds);
  const marker={[blockPrefix+slot]:blockedIds};
  try{await local.set(marker)}
  catch{await storage.set(marker)}
}
async function cleaned(key,record){
  const excluded=blocked.get(key);
  if(excluded){
    let next;
    if(record){
      const old=original(record);
      next=project(old,old.ids.flatMap((id,i)=>excluded.includes(id)?[]:[i]));
    }
    await commitGroup(key,next);
    record=next;
  }
  if(!record)return;
  const next=prune(record);
  if(!next)await local.remove(key);
  else if(next.until!==record.until||next.items.length!==record.items.length||next.staged?.items.length!==record.staged?.items.length)
    await local.set({[key]:next});
  return next;
}
async function cleanup() {
  // A confirmed, interrupted wipe takes precedence over expiration and recovery.
  const pending=(await local.get(settingsKey))[settingsKey];
  if(pending?.wipe===1)await finishClear(pending);
  const keys=await keysOf(storage);
  const all=await keysOf(local);
  const fences=keys.filter(k=>k.startsWith('erased.'));
  if(fences.length){
    const pending=await storage.get(fences);
    for(const [marker,value] of Object.entries(pending)){
      if(value==='local'||value==='site')
        await finishRemoval(marker.slice(7),value==='local',keys,all);
    }
  }
  const localMarkers=all.filter(k=>k.startsWith(blockPrefix));
  const data=localMarkers.length?await local.get(localMarkers):{};
  const markers=keys.filter(k=>k.startsWith(blockPrefix));
  const sessionMarkers=markers.length?await storage.get(markers):{};
  for(const entries of [data,sessionMarkers]){
    for(const [key,ids] of Object.entries(entries))if(key.startsWith(blockPrefix)&&Array.isArray(ids)){
      const slot=key.slice(blockPrefix.length);
      blocked.set(slot,[...(blocked.get(slot)||[]),...ids]);
    }
  }
  // Bound peak memory on wake-up even with many independent conversations.
  const records=[...new Set([...all,...blocked.keys()])].filter(k=>k.startsWith(prefix)||/^(reading|activity)\./.test(k));
  for(let i=0;i<records.length;i+=32){
    const chunk=records.slice(i,i+32),values=await local.get(chunk);
    for(const key of chunk){
      if(key.startsWith(prefix))await cleaned(key,values[key]);
      else if(values[key]?.until<=Date.now())await local.remove(key);
    }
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
// Reserve a constant-size preference slot before accepting normal drafts.
// Disabling persistence must not itself need additional free storage.
let settings,reserved=false;
async function storePolicy(next){
  const pad=' '.repeat(36-next.epoch.length+Number(next.enabled));
  await local.set({[settingsKey]:{...next,pad}});
  settings=next;reserved=true;
}
async function policy(reserve=false){
  if(!settings){
    const row=(await local.get(settingsKey))[settingsKey];
    if(row?.wipe===1)return finishClear(row);
    settings=row?{enabled:row.enabled,epoch:row.epoch}:defaults;
    reserved=typeof row?.pad==='string';
  }
  if(reserve&&!reserved)await storePolicy(settings).catch(()=>{});
  return settings;
}
async function available(scope){
  const leases=(await keysOf(storage)).filter(k=>k.endsWith('.lease.'+scope));
  const claimed=new Set(leases.length?Object.values(await storage.get(leases)):[]);
  const keys=await keysOf(local);
  const choices=keys.filter(k=>k.startsWith(prefix+scope+'.')&&!claimed.has(k));
  if(!choices.length)return [];
  const data=await local.get(choices),groups=[];
  for(const slot of choices){
    const record=await cleaned(slot,data[slot]);
    if(record)groups.push({slot,record});
  }
  return groups.sort((a,b)=>b.record.until-a.record.until);
}
async function finishRemoval(scope,localOnly,leases,keys){
  const draft=prefix+scope+'.',withdraw=blockPrefix+draft,marker='erased.'+scope;
  const related=k=>k.startsWith(draft)||k.startsWith(withdraw)||k==='reading.'+scope||k==='activity.'+scope;
  const owners=leases.filter(k=>k.startsWith('tab.')&&k.endsWith('.lease.'+scope));
  const views=leases.filter(k=>k.endsWith('.preview'));
  if(views.length){
    const records=await storage.get(views);
    owners.push(...views.filter(k=>records[k]?.scope===scope));
  }
  await local.remove(keys.filter(related));
  const revoked=[...owners,...leases.filter(k=>related(k)||!localOnly&&k==='flight.'+scope)];
  // Retire the manual-clear fence and all old leases in one storage call.
  // Site deletion stays fenced until the browser session ends.
  if(localOnly)revoked.push(marker);
  await storage.remove(revoked);
  if(!localOnly)await storage.set({[marker]:true});
  for(const k of blocked.keys())if(k.startsWith(draft))blocked.delete(k);
  await notifyTabs(owners,{op:'retention',erased:scope,localOnly});
}
async function leaseFor(tab,scope,preview=false){
  const erased='erased.'+scope;
  const fence=(await storage.get(erased))[erased];
  if(fence==='local'||fence==='site')
    await finishRemoval(scope,fence==='local',await keysOf(storage),await keysOf(local));
  if(fence&&fence!=='local')throw Error('Conversation removed');
  const lease=tabKey(tab)+'lease.'+scope;
  let slot=(await storage.get(lease))[lease];
  if(!slot&&preview){
    // One deletion receipt per browsing tab, never an editing lease.
    const token=crypto.randomUUID();
    await storage.set({[tabKey(tab)+'preview']:{scope,token}});
    return {lease,slot:'',token};
  }
  if(!slot){
    slot=(await available(scope))[0]?.slot || prefix+scope+'.'+crypto.randomUUID();
    await storage.set({[lease]:slot});
  }
  return {lease,slot};
}
// Reading follows the conversation. A draft lease controls edits only.
const validLimit=n=>Number.isInteger(n)&&n>=1&&n<=4;
async function readerOptions(){
  const {readerOptions:stored}=await local.get('readerOptions');
  if(stored===undefined)return {draftLimit:3,rememberReading:true};
  if(!validLimit(stored?.draftLimit)||typeof stored.rememberReading!=='boolean')throw Error('Invalid reader preferences');
  return {draftLimit:stored.draftLimit,rememberReading:stored.rememberReading};
}
async function context(scope,slot){
  if(!(await readerOptions()).rememberReading)return {slot,...await policy(),places:[]};
  const key='reading.'+scope;
  const row=(await local.get(key))[key];
  const places=row?.until>Date.now()?row.list:[];
  const last=row?.until>Date.now()?row.last:undefined;
  return {slot,...await policy(),places:last?[last,...places.filter(p=>p[0]!==last[0]||p[1]!==last[1])]:places};
}
async function metadata(tab,message){
  const {scope,op,place,target}=message;
  const prefs=await policy(op==='context');
  if(op!=='context'&&(message.epoch||'')!==prefs.epoch)return false;
  const {lease,slot,token}=await leaseFor(tab,scope,op==='context'&&message.preview===true);
  if(op==='context')return {...await context(scope,slot),token};
  if(message.slot&&message.slot!==slot)return false;
  if(op==='groups'){
    return (await available(scope)).map(({slot,record})=>{
      const group=original(record);
      const count=group.items.filter((text,i)=>text||flags.some(k=>group[k]?.includes(i))).length;
      return {slot,edited:record.until-ttl,count};
    });
  }
  if(op==='switch'){
    if(message.slot!==slot)return;
    const next=(await available(scope)).find(g=>g.slot===target);
    if(!next)return;
    const data={...prefs,slot:target};
    if(!(message.deadline>Date.now()))return;
    await storage.set({[lease]:target});
    return {...data,drafts:original(next.record)};
  }
  if(!(await readerOptions()).rememberReading)return place?false:[];
  const key='reading.'+scope;
  const row=(await local.get(key))[key];
  const list=row?.until>Date.now()?row.list:[];
  if(!place){
    if(row&&!list.length)await local.remove(key);
    return list;
  }
  // Keep one offset per confirmed reply. Last selection may be a short
  // question, or a different prompt for the same shared answer.
  const at=Number.isFinite(message.at)?Math.min(message.at,Date.now()+1):Date.now();
  if(row?.until>Date.now()&&row.at>at)return false;
  const peers=Array.isArray(message.peers)?message.peers:[];
  const rest=list.filter(p=>p[1]!==place[1]||p[0]!==place[0]&&!peers.includes(p[0]));
  const next={at,last:place,list:[place,...rest].filter(p=>p[2]||p[3]||p[6]).slice(0,24),until:Date.now()+lifetime};
  await local.set({[key]:next});
  return true;
}
async function manage(message){
  const prefs=await policy(true);
  if(message.op==='draft-limit'||message.op==='reading'){
    const next=await readerOptions();
    if(message.op==='draft-limit')next.draftLimit=message.draftLimit;
    else next.rememberReading=message.rememberReading;
    await local.set({readerOptions:next});
    await notifyTabs(await keysOf(storage),{op:'reader-options',...next});
    return {...prefs,...next};
  }
  if(message.op==='status')return {...prefs,...await readerOptions(),split:(await local.get(preferences))[preferences]===true};
  // Changing the next layout is independent of retention, leases and live editors.
  if(message.op==='layout'){
    await local.set({[preferences]:message.split});
    return {...prefs,split:message.split};
  }
  if(message.epoch!==prefs.epoch)return;
  const clear=message.op==='clear';
  const next={enabled:clear?prefs.enabled:message.enabled,epoch:crypto.randomUUID()};
  if(clear){
    // Install a durable write barrier *before* either store changes. wipe:1
    // fits the reserved pad even at quota. Repeating the wipe is idempotent.
    await local.set({[settingsKey]:{...next,wipe:1}});
    settings=undefined;reserved=false;
    return finishClear(next,prefs.epoch);
  }
  await storePolicy(next);
  await notifyTabs(await keysOf(storage),{op:'retention',prior:prefs.epoch,...next});
  return next;
}
async function notifyTabs(keys,message){
  if(!chrome.tabs.sendMessage)return;
  const tabs=new Set(keys.map(key=>/^tab\.(\d+)\./.exec(key)?.[1]).filter(Boolean));
  // A frozen receiver must not stall every other chat's storage queue.
  // Epochs and leases enforce revocation even if delivery fails.
  for(const tab of tabs){
    try{Promise.resolve(chrome.tabs.sendMessage(Number(tab),message)).catch(()=>{})}catch{}
  }
}
async function finishClear({enabled,epoch},prior){
  const next={enabled,epoch};
  const keys=await keysOf(local),sessionKeys=await keysOf(storage);
  const remove=keys.filter(k=>k.startsWith(prefix)||k.startsWith(blockPrefix)||/^(reading|activity)\./.test(k));
  if(remove.length)await local.remove(remove);
  // In-flight generation barriers are not drafts and must survive this action.
  const temporary=sessionKeys.filter(k=>/^tab\.\d+\./.test(k)&&!k.endsWith('.options')||k.startsWith(blockPrefix));
  if(temporary.length)await storage.remove(temporary);
  blocked.clear();
  await storePolicy(next);
  await notifyTabs(sessionKeys,{op:'retention',prior,clear:true,...next});
  return next;
}
function compact(record){
  if(!record)return;
  const result={...record};
  if(!result.sources?.some(Boolean))delete result.sources;
  for(const key of flags)if(!result[key]?.length)delete result[key];
  if(result.staged)result.staged=compact(result.staged);
  return result;
}
async function commitGroup(slot,next){
  if(next)await local.set({[slot]:next});
  else await local.remove(slot);
  if(blocked.has(slot)){
    await Promise.all([local.remove(blockPrefix+slot),storage.remove(blockPrefix+slot)]);
    blocked.delete(slot);
  }
}
// Once a full write fails, persist the unaffected rows and retire obsolete
// copies first. Then try changed rows independently, smallest first. The usual
// successful typing path still needs just one write and no extra reads.
async function recoverSpace(slot,record,staged,originalIds){
  const old=prune((await local.get(slot))[slot]);
  const previous=staged?old?.staged:old;
  const current=staged?record?.staged:record;
  if(!current)return false;
  const oldIds=previous?idsOf(previous):[];
  const keep=[],attempt=[];
  current.ids.forEach((id,i)=>{
    const j=oldIds.indexOf(id);
    const same=j>=0&&previous.items[j]===current.items[i]&&previous.expires[j]===current.expires[i]&&
      flags.every(k=>(previous[k]||[]).filter(n=>n===j).length===current[k].filter(n=>n===i).length)&&
      JSON.stringify(previous.sources?.[j]??null)===JSON.stringify(current.sources[i]);
    (same?keep:attempt).push(i);
  });
  const selected=()=>{
    const result=project(current,keep.slice().sort((a,b)=>a-b));
    if(!staged)return compact(result);
    return compact(project(record,record.items.map((_,i)=>i),result));
  };
  const missing=[];
  if(!previous||keep.length!==oldIds.length||!staged&&old.staged){
    const base=selected();
    try{await commitGroup(slot,base)}
    catch(error){
      const unchanged=base?original(base).ids:[];
      if(old)await withhold(slot,original(old).ids.filter(id=>!unchanged.includes(id)));
      throw error;
    }
  }
  const size=i=>current.items[i].length+(current.sources[i]?.text.length||0);
  for(const i of attempt.sort((a,b)=>size(a)-size(b))){
    keep.push(i);
    try{await commitGroup(slot,selected())}
    catch{keep.pop();missing.push(originalIds.indexOf(current.ids[i]))}
  }
  return missing.length?{missing}:true;
}
async function durable(tab, scope, op, value, sender, resume, message) {
  const prefs=await policy();
  if((message.epoch||'')!==prefs.epoch)return op==='read'?null:false;
  const {slot}=await leaseFor(tab,scope);
  if(message.slot&&message.slot!==slot)return op==='read'?null:false;
  if (op === 'read') {
    const record=await cleaned(slot,(await local.get(slot))[slot]);
    return original(record, resume ? sender.documentId : null);
  }
  if(blocked.has(slot))await cleaned(slot,(await local.get(slot))[slot]);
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
  if(!prefs.enabled){
    // The document sends only unmodified draft identities when disabled.
    // Also enforce the boundary here, even for a delayed or malformed sender.
    const prior=prune((await local.get(slot))[slot]);
    if(!prior||op==='stage')return true;
    const old=original(prior),ids=value?.ids||[];
    const keep=old.ids.flatMap((id,i)=>ids.includes(id)?[i]:[]);
    let changed=keep.length!==old.items.length;
    for(const key of ['pending','receipts']){
      const count=old[key]?.length||0;
      old[key]=old.ids.flatMap((id,i)=>old[key]?.includes(i)||value?.[key]?.includes(ids.indexOf(id))?[i]:[]);
      if(old[key].length!==count)changed=true;
    }
    if(!changed)return true;
    value=project(old,keep);
  }
  try{await commitGroup(slot,value);return true}
  catch{
    if(!value){
      // An overwrite can succeed even if remove failed. Never restore a
      // draft whose deletion could not be confirmed as an ordinary send.
      try{await local.set({[slot]:{items:[],until:0}})}
      catch(error){
        const old=(await local.get(slot))[slot];
        if(old)await withhold(slot,original(old).ids);
        throw error;
      }
      return true;
    }
    if(!message.ids)throw Error('Legacy save failed');
    return recoverSpace(slot,value,op==='stage',message.ids);
  }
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
function validIds(items,ids){
  return ids===undefined||Array.isArray(ids)&&ids.length===items.length&&new Set(ids).size===ids.length&&
    ids.every(id=>typeof id==='string'&&id.length>0&&id.length<=80);
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if(sender.id===chrome.runtime.id&&local&&chrome.runtime.getURL&&
     sender.url===chrome.runtime.getURL('options.html')&&!sender.tab?.incognito&&
     (message?.op==='draft-limit'&&validLimit(message.draftLimit)||
      message?.op==='reading'&&typeof message.rememberReading==='boolean'||
      ['clear','status'].includes(message?.op)||message?.op==='layout'&&typeof message.split==='boolean'||message?.op==='retention'&&typeof message.enabled==='boolean')){
    run(serial,()=>manage(message)).then(respond,()=>respond(null));
    return true;
  }
  if (sender.id !== chrome.runtime.id || !Number.isInteger(sender.tab?.id) ||
      sender.frameId !== 0 || sender.origin !== 'https://chatgpt.com') return;
  const privateTab=sender.tab.incognito===true;
  if(message?.op==='reader-options'&&local){
    run(serial,async()=>{
      // Subscribe without observing or broadcasting draft writes.
      const subscription=tabKey(sender.tab.id)+'options';
      // Independent of draft reads. A full session store must not prevent
      // this page from learning its limit or its reading preference.
      try{await storage.set({[subscription]:true})}catch{}
      return readerOptions();
    }).then(respond,()=>respond(null));
    return true;
  }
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
  if(scope&&!privateTab&&['erase-conversation','has-local-copy','clear-local-copy'].includes(op)){
    run(serial,async()=>{
      if(message.confirmed!==message.key.slice(3)||message.epoch!==(await policy()).epoch)return false;
      if(message.slot){
        const lease=tabKey(id)+'lease.'+scope;
        if((await storage.get(lease))[lease]!==message.slot)return false;
      }else{
        const key=tabKey(id)+'preview',view=(await storage.get(key))[key];
        if(!view||view.scope!==scope||view.token!==message.previewToken)return false;
      }
      const leases=await keysOf(storage);
      const draft=prefix+scope+'.',withdraw=blockPrefix+draft;
      const related=k=>k.startsWith(draft)||k.startsWith(withdraw)||k==='reading.'+scope||k==='activity.'+scope;
      const keys=await keysOf(local);
      if(op==='has-local-copy')return keys.some(related)||leases.some(related);
      const localOnly=op==='clear-local-copy';
      // A stopped worker must not leave an old editor authorised to restore
      // data already removed from disk. The session holds no message content.
      await storage.set({['erased.'+scope]:localOnly?'local':'site'});
      await finishRemoval(scope,localOnly,leases,keys);
      return true;
    }).then(respond,()=>respond(false));
    return true;
  }
  if(scope&&!privateTab&&['flight-read','flight-start','flight-end'].includes(op)){
    const {token,prompt}=message,marker='flight.'+scope;
    if(typeof token!=='string'||token.length!==36||typeof prompt!=='string'||prompt.length>256)return;
    run(serial,async()=>{
      const state=(await storage.get(marker))[marker];
      if(op==='flight-read')return state||false;
      if(op==='flight-start'&&prompt)await storage.set({[marker]:{token,prompt}});
      if(op==='flight-end'&&state?.token===token)await storage.remove(marker);
      return true;
    }).then(respond,()=>respond(null));
    return true;
  }
  if (scope && !privateTab) {
    if(['context','place','groups','switch'].includes(op)){
      const {place}=message;
      if(place!==undefined&&(!Array.isArray(place)||![6,7].includes(place.length)||
        !place.slice(0,2).every(x=>typeof x==='string'&&x.length<=256)||
        !place.slice(2,6).every(Number.isFinite)||place.length===7&&(!Array.isArray(place[6])||place[6].length>16||
          !place[6].every(r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)))))return;
      run(serial,()=>metadata(id,message)).then(respond,()=>respond(null));
      return true;
    }
    if(op!=='read' && op!=='stage' && op!=='save')return;
    const {items,pending=[],quotes=[],files=[],receipts=[],sources,ids}=message;
    if(op!=='read' && (!valid(items,pending)||!valid(items,quotes)||!valid(items,files)||!valid(items,receipts)||!validIds(items,ids)||!validSources(items,quotes,sources)))return;
    const expires=message.expires;
    if(expires!==undefined&&(!Array.isArray(expires)||expires.length!==items?.length||!expires.every(Number.isFinite)))return;
    run(serial,()=>durable(id,scope,op,{items,pending,quotes,files,receipts,ids,sources,expires},sender,message.resume,message))
      .then(respond,()=>respond(op==='read'?null:false));
    return true;
  }
  if(!['read','save','stage'].includes(op))return;
  const {items,pending=[],quotes=[],files=[],receipts=[],sources,ids}=message;
  if(op!=='read'&&(!valid(items,pending)||!valid(items,quotes)||!valid(items,files)||!valid(items,receipts)||!validIds(items,ids)||!validSources(items,quotes,sources)))return;
  // Guests and private tabs use session storage only, but a global clear
  // must invalidate queued writes there just as it does for regular chats.
  run(serial,async()=>{
    const {epoch}=local?await policy():defaults;
    if(op!=='read'&&(message.epoch||'')!==epoch)return false;
    const data=await temporary(key,op,{items,pending,quotes,files,receipts,ids,sources},sender,message.resume);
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
    const all = await keysOf(storage);
    const keys = all.filter(k => k.startsWith(tabKey(id)));
    if (keys.length) await storage.remove(keys);
  });
  // A read from a newly opened tab must queue behind lease release, too.
  run(serial,()=>release).catch(()=>{});
});
