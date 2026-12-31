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
let historyStore;
if(typeof indexedDB!=='undefined'&&typeof importScripts==='function')importScripts('history.js');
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
// Share the draft erasure boundary but never offer this record as a group.
// Older builds discard an empty, expired row on first access.
const gateKey=scope=>prefix+scope+'.flight';
const gateRow=({since,after,reply,prompt})=>({items:[],gate:[since,after,reply,prompt]});
const preferences = 'split';
const serial = 'local';
const keysOf=async area=>area.getKeys?area.getKeys():Object.keys(await area.get(null));
// A group is leased to a tab, but expiration belongs to each draft.
// Keep any quote and receipt indices aligned when an older sibling expires.
function prune(record,now=Date.now()){
  if(!record||!(record.until>now))return;
  const expires=record.expires??record.items.map(()=>record.until);
  const keep=record.items.map((_,i)=>i).filter(i=>expires[i]>now&&
    (record.items[i]||flags.some(k=>record[k]?.includes(i))));
  return project(record,keep,prune(record.staged,now));
}
// Rebuild every aligned field together. In particular a delivered original
// must never reappear as an editable draft after a sibling is filtered out.
function project(record,keep,staged,until=staged?.until||0){
  const expires=record.expires??record.items.map(()=>record.until);
  const ids=idsOf(record);
  for(const i of keep)if(record.items[i]||flags.some(k=>record[k]?.includes(i)))until=Math.max(until,expires[i]);
  if(!until)return;
  const result={...(record.from?{from:record.from}:{}),items:keep.map(i=>record.items[i]),expires:keep.map(i=>expires[i]),
    ids:keep.map(i=>ids[i]),sources:keep.map(i=>record.quotes?.includes(i)?record.sources?.[i]??null:null),
    until,...(staged?{staged}:{})};
  // Reindex every marker, including multiple attachments in a single row.
  const indexes=new Map(keep.map((old,i)=>[old,i]));
  for(const key of flags)result[key]=(record[key]||[]).filter(i=>indexes.has(i)).map(i=>indexes.get(i));
  return result;
}
// A long editor gets its own ordinary draft record. Its pending, receipt,
// quote, file and expiry fields travel with the text. An older extension
// can read, edit, expire and clear it as an independent recovery group.
// The owner holds only ordered references in addition to its inline rows.
// A legacy edit strips the relationship on that side, so never infer one
// from a matching text, identity, slot prefix or position alone.
let recent;
async function claims(scope){
  const leases=(await keysOf(storage)).filter(k=>k.endsWith('.lease.'+scope));
  return new Set(leases.length?Object.values(await storage.get(leases)):[]);
}
function pieces(slot,head){
  return (head?.parts||[]).map(([index,id,token])=>({index,id,token,key:slot+'~'+token}));
}
function linked(part,row){
  return row?.piece===part.token&&row?.ids?.length===1&&row.ids[0]===part.id&&
    row.items?.length===1&&typeof row.items[0]==='string'&&!row.staged&&!row.parts;
}
async function joinGroup(slot,head,data,claimed){
  const attached=new Map();
  const order=pieces(slot,head);
  if(order.length){
    data??=await local.get(order.map(p=>p.key));
    claimed??=await claims(slot.split('.')[1]);
    const merged={items:[...head.items],ids:[...head.ids],expires:[...head.expires],sources:sourceList(head)};
    for(const key of flags)merged[key]=[...(head[key]||[])];
    const indexes=head.items.map((_,i)=>i);
    const kept=[];
    let detached=0;
    for(const part of order){
      const row=data[part.key];
      if(!linked(part,row)||claimed.has(part.key)){detached++;continue}
      kept.push([part.index-detached,part.id,part.token]);
      attached.set(part.id,{...part,row});
      const i=merged.items.length;
      indexes.splice(part.index-detached,0,i);
      merged.items.push(row.items[0]);merged.ids.push(part.id);
      merged.expires.push(row.expires[0]);merged.sources.push(row.sources?.[0]??null);
      for(const key of flags)for(const n of row[key]||[])if(n===0)merged[key].push(i);
    }
    // A separately leased piece belongs to a tab from an older build. Once
    // detached it must not be reclaimed when that tab subsequently closes.
    if(detached){
      await local.set({[slot]:{...head,parts:kept}});
    }
    head=project(merged,indexes,head.staged,head.until);
    if(head)for(const key of flags)head[key].sort((a,b)=>a-b);
  }
  // Only cache the last transaction's external rows. No read is needed
  // per keystroke. A worker restart or a lease change rechecks ownership.
  recent={slot,attached,record:head};
  return head;
}
async function readGroup(slot){
  return joinGroup(slot,(await local.get(slot))[slot]);
}
function sameDraft(a,i,b,j){
  return a.items[i]===b.items[j]&&a.expires[i]===b.expires[j]&&
    flags.every(k=>(a[k]||[]).filter(n=>n===i).length===(b[k]||[]).filter(n=>n===j).length)&&
    JSON.stringify(a.sources?.[i]??null)===JSON.stringify(b.sources?.[j]??null);
}
async function writeGroup(slot,record){
  if(recent?.slot!==slot)await readGroup(slot);
  const old=recent.attached,attached=new Map();
  if(!record){
    await local.remove(old.size?[slot,...[...old.values()].map(p=>p.key)]:slot);
  }else{
    const writes={},inline=[],parts=[];
    let head=record;
    // Interrupted provisional saves can overlap identities. Keep these
    // inline until the active document resolves the overlap.
    if(record.ids&&(record.items.length>1||old.size)&&new Set(record.ids).size===record.ids.length){
      for(const [i,text] of record.items.entries()){
        if(text.length<4096){inline.push(i);continue}
        const id=record.ids[i],previous=old.get(id);
        const token=previous?.token??crypto.randomUUID(),key=slot+'~'+token;
        let row=previous?.row;
        if(!row||!sameDraft(row,0,record,i)){
          row={...compact(project(record,[i])),piece:token};
          writes[key]=row;
        }
        attached.set(id,{key,row,token});
        parts.push([i,id,token]);
      }
      if(parts.length){
        // Keep the legacy group's native deadline so merely reopening it
        // in an older build does not trigger a rewrite of the head.
        const base=project(record,inline,record.staged)??project(record,inline,record.staged,record.until);
        head={...compact(base),parts};
      }
    }
    // Replacing the owner and its changed records is a single transaction.
    // Retired keys are already empty if the worker stops before removal.
    const retired=[...old].filter(([id])=>!attached.has(id)).map(([,p])=>p.key);
    for(const key of retired)writes[key]={items:[],until:0};
    writes[slot]=head;
    try{await local.set(writes)}
    catch(error){
      // Extra metadata must not cost a previously valid inline save at quota.
      if(old.size||!parts.length)throw error;
      await local.set({[slot]:record});attached.clear();
    }
    if(retired.length)await local.remove(retired).catch(()=>{});
  }
  recent={slot,attached,record};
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
  // A rollback reads each piece separately. Fence its own key as well.
  if(recent?.slot===slot)for(const id of blockedIds){
    const part=recent.attached.get(id);
    if(part){blocked.set(part.key,[id]);marker[blockPrefix+part.key]=[id]}
  }
  try{await local.set(marker)}
  catch{await storage.set(marker)}
}
async function cleaned(key,record,data,claimed){
  record=await joinGroup(key,record,data,claimed);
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
  if(!next)await writeGroup(key);
  else if(next.until!==record.until||next.items.length!==record.items.length||next.staged?.items.length!==record.staged?.items.length)
    await writeGroup(key,next);
  return next;
}
async function cleanup() {
  // A confirmed, interrupted wipe takes precedence over expiration and recovery.
  const pending=(await local.get(settingsKey))[settingsKey];
  if(wipeKind[pending?.wipe])await finishClear(pending);
  const keys=await keysOf(storage);
  const all=await keysOf(local);
  const fences=keys.filter(k=>k.startsWith('erased.'));
  if(fences.length){
    const pending=await storage.get(fences);
    for(const [marker,value] of Object.entries(pending)){
      if(removalKind(value))await finishRemoval(marker.slice(7),value,keys,all);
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
  // Apply physical withdrawal markers first. Never process a stale piece
  // from a batch that was read before its owner finished a withdrawal.
  for(const key of [...blocked.keys()].sort((a,b)=>b.length-a.length)){
    if(key.startsWith(prefix))await cleaned(key,(await local.get(key))[key]);
  }
  // Bound peak memory on wake-up even with many independent conversations.
  const records=[...new Set([...all,...blocked.keys()])].filter(k=>k.startsWith(prefix)||/^(reading|activity)\./.test(k));
  const unverified=new Set();
  for(let i=0;i<records.length;i+=32){
    const chunk=records.slice(i,i+32),values=await local.get(chunk);
    for(const key of chunk){
      if(key.startsWith(prefix)&&key.endsWith('.flight')){
        const since=values[key]?.gate?.[0];
        if(Number.isFinite(since)&&since+ttl<=Date.now())await local.remove(key);
      }else if(key.startsWith(prefix)){
        const record=await cleaned(key,values[key]);
        if(record?.pending?.length||record?.staged?.pending?.length)unverified.add(key.split('.')[1]);
      }
      else if(values[key]?.until<=Date.now())await local.remove(key);
    }
  }
  // A previous build, or a pre-existing draft sent while saving was paused,
  // can leave only a pending bit. Require review across all groups on cold
  // start without persisting any additional data or replacing a live lock.
  for(const scope of unverified){
    const marker='flight.'+scope;
    if(keys.includes(marker)||keys.some(k=>k.endsWith('.lease.'+scope))||all.includes(gateKey(scope)))continue;
    await storage.set({[marker]:{token:crypto.randomUUID(),prompt:'',pendingOnly:true}});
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
// Keep the on-disk barrier as small as the original wipe:1 at quota.
// Preserve old wipe codes: pre-history confirmations must never authorize
// removal of a category that was not in the confirmation dialog.
const wipeKind=[null,'all','drafts','reading','all','drafts','reading'];
const validCategory=category=>category===undefined||['all','drafts','reading','history'].includes(category);
const removalKind=value=>['local','site','drafts','reading','local-history','drafts-history','reading-history'].includes(value);
// Reserve a constant-size preference slot before accepting normal drafts.
// Disabling persistence must not itself need additional free storage.
let settings,reserved=false;
function policyRecord(next){
  const pad=' '.repeat(36-next.epoch.length+Number(next.enabled));
  return {...next,pad};
}
async function storePolicy(next){
  await local.set({[settingsKey]:policyRecord(next)});
  settings=next;reserved=true;
}
async function policy(reserve=false){
  if(!settings){
    const row=(await local.get(settingsKey))[settingsKey];
    if(wipeKind[row?.wipe])return finishClear(row);
    settings=row?{enabled:row.enabled,epoch:row.epoch}:defaults;
    reserved=typeof row?.pad==='string';
  }
  if(reserve&&!reserved)await storePolicy(settings).catch(()=>{});
  return settings;
}
async function available(scope){
  const claimed=await claims(scope);
  const choices=(await keysOf(local)).filter(k=>k.startsWith(prefix+scope+'.')&&k!==gateKey(scope)&&!claimed.has(k));
  if(!choices.length)return [];
  // An editor on another tab may own the head, but not a separate lease
  // for each piece. Check the heads too, without offering them for recovery.
  const parents=choices.filter(k=>k.includes('~')).map(k=>k.slice(0,k.lastIndexOf('~')));
  const data=await local.get([...new Set([...choices,...parents])]),groups=[],hidden=new Set();
  for(const [slot,record] of Object.entries(data))for(const part of pieces(slot,record))
    if(linked(part,data[part.key]))hidden.add(part.key);
  for(const slot of choices){
    if(hidden.has(slot))continue;
    const record=await cleaned(slot,data[slot],data,claimed);
    if(record)groups.push({slot,record});
  }
  return groups.sort((a,b)=>b.record.until-a.record.until);
}
async function ownersOf(scope,keys){
  const owners=keys.filter(k=>k.startsWith('tab.')&&k.endsWith('.lease.'+scope));
  const previews=keys.filter(k=>k.endsWith('.preview'));
  if(previews.length){
    const views=await storage.get(previews);
    owners.push(...previews.filter(k=>views[k]?.scope===scope));
  }
  return owners;
}
// Existing editors lose their draft lease on a drafts-only clear, but keep
// permission to record a new reading position. Never promote one implicitly.
async function readersOnly(keys){
  const leases=keys.filter(k=>/^tab\.\d+\.lease\./.test(k));
  if(!leases.length)return;
  const changes={};
  for(const [key,slot] of Object.entries(await storage.get(leases))){
    if(typeof slot==='string')changes[key]={reader:slot};
  }
  if(Object.keys(changes).length)await storage.set(changes);
}
async function finishRemoval(scope,kind,leases,keys){
  const eraseHistory=kind==='site'||kind.endsWith('-history');
  kind=kind.replace(/-history$/,'');
  const localOnly=kind!=='site',category=kind==='site'||kind==='local'?'all':kind;
  const drafts=category!=='reading',reading=category!=='drafts';
  const draft=prefix+scope+'.',withdraw=blockPrefix+draft,marker='erased.'+scope;
  const related=k=>drafts&&(k.startsWith(draft)||k.startsWith(withdraw))||
    reading&&(k==='reading.'+scope||k==='activity.'+scope);
  const owners=await ownersOf(scope,leases);
  if(eraseHistory&&historyStore){
    await historyStore.clear(scope);
    await notifyTabs(leases,{op:'history-reset',reason:'clear',scope});
  }
  // A pending reading timer carries the original gesture time. Reject it
  // even if a frozen renderer missed the notice and still owns the drafts.
  if(category==='reading')await storage.set({['readAfter.'+scope]:Date.now()});
  if(category==='drafts')await readersOnly(owners);
  await local.remove(keys.filter(k=>related(k)||!localOnly&&k==='conversation.'+scope));
  const revoked=leases.filter(k=>related(k)||!localOnly&&k==='flight.'+scope);
  if(category==='all')revoked.push(...owners,'readAfter.'+scope);
  // Retire the manual-clear fence and all old leases in one storage call.
  // Site deletion stays fenced until the browser session ends.
  if(localOnly)revoked.push(marker);
  await storage.remove(revoked);
  if(!localOnly){
    await storage.set({[marker]:true});
    conversations.delete(scope);
  }
  if(drafts&&recent?.slot.startsWith(draft))recent=undefined;
  if(drafts)for(const k of blocked.keys())if(k.startsWith(draft))blocked.delete(k);
  await notifyTabs(owners,{op:'retention',erased:scope,localOnly,category});
}
async function checkRemoval(scope){
  const erased='erased.'+scope;
  const fence=(await storage.get(erased))[erased];
  if(removalKind(fence))await finishRemoval(scope,fence,await keysOf(storage),await keysOf(local));
  if(fence===true||fence==='site')throw Error('Conversation removed');
}
async function leaseFor(tab,scope,preview=false,requested){
  await checkRemoval(scope);
  const lease=tabKey(tab)+'lease.'+scope;
  let slot=(await storage.get(lease))[lease];
  if(slot?.reader){
    if(requested)return {lease,slot:slot.reader,readingOnly:true};
    slot=undefined;
  }
  if(!slot&&requested)return {lease,slot:''};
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
const boolean=value=>typeof value==='boolean';
const appearance={
  mode:value=>value==='single'||value==='continuous',
  width:value=>value==='standard'||value==='wide',
  scale:value=>Number.isInteger(value)&&value>=80&&value<=150
};
const readerDefaults={
  draftLimit:3,rememberReading:true,startMode:'last',position:'last',mode:'single',
  width:'standard',scale:100,enter:'send',autoNotify:false,attention:true,pauseUntil:0
};
const optionFields={
  ...appearance,draftLimit:validLimit,rememberReading:boolean,
  startMode:value=>['last','native','split'].includes(value),
  position:value=>value==='last'||value==='latest',
  enter:value=>value==='send'||value==='newline',
  autoNotify:boolean,attention:boolean,
  pauseUntil:value=>Number.isSafeInteger(value)&&value>=-1&&value<=8640000000000000
};
const globalFields={...optionFields,enabled:boolean,split:boolean};
const conversationFields={noStore:boolean};
function validPatch(patch,fields){
  return !!patch&&typeof patch==='object'&&!Array.isArray(patch)&&Object.keys(patch).length>0&&
    Object.entries(patch).every(([key,value])=>Object.hasOwn(fields,key)&&fields[key](value));
}
async function readerOptions(){
  const {readerOptions:stored}=await local.get('readerOptions');
  if(stored===undefined)return {...readerDefaults};
  const next={...readerDefaults};
  for(const [key,validate] of Object.entries(optionFields)){
    if(stored?.[key]===undefined&&key!=='rememberReading'&&key!=='draftLimit')continue;
    if(!validate(stored?.[key]))throw Error('Invalid reader preferences');
    next[key]=stored[key];
  }
  return next;
}
async function globalPreferences(){
  const [prefs,options,layout]=await Promise.all([policy(),readerOptions(),local.get(preferences)]);
  return {...prefs,...options,split:layout[preferences]===true,...(historyStore?{canSaveHistory:true}:{})};
}
// No titles, route strings, prompt IDs or editor contents are part of either
// preferences object. Cache only worker-owned overrides on the typing path.
const conversations=new Map();
async function conversationOptions(scope){
  if(conversations.has(scope))return conversations.get(scope);
  const key='conversation.'+scope;
  const row=(await local.get(key))[key];
  const next={noStore:false};
  if(row!==undefined){
    if(!boolean(row?.noStore)||row.revision!==undefined&&
      (typeof row.revision!=='string'||row.revision.length!==36))throw Error('Invalid conversation preferences');
    next.noStore=row.noStore;
    if(row.revision)next.revision=row.revision;
  }
  if(conversations.size>=256)conversations.delete(conversations.keys().next().value);
  conversations.set(scope,next);
  return next;
}
async function ownsContext(tab,message){
  const {scope,epoch,slot,previewToken}=message;
  if(epoch!==(await policy()).epoch)return false;
  await checkRemoval(scope);
  if(slot){
    const key=tabKey(tab)+'lease.'+scope;
    const lease=(await storage.get(key))[key];
    return typeof slot==='string'&&(lease===slot||lease?.reader===slot);
  }
  const key=tabKey(tab)+'preview',view=(await storage.get(key))[key];
  return !!view&&view.scope===scope&&view.token===previewToken;
}
async function changeConversation(tab,message){
  if(!await ownsContext(tab,message))return null;
  const {scope,patch}=message,key='conversation.'+scope;
  const old=await conversationOptions(scope);
  if(message.revision!==old.revision)return null;
  const next={...old};
  next.noStore=patch.noStore;
  // A write queued before pausing or resuming must never acquire the new
  // permission merely because the original tab still owns its draft lease.
  if(next.noStore!==old.noStore)next.revision=crypto.randomUUID();
  if(!next.noStore&&Object.keys(next).length===1)await local.remove(key);
  else await local.set({[key]:next});
  conversations.set(scope,next);
  const subscribers=await keysOf(storage),owners=await ownersOf(scope,subscribers);
  await notifyTabs(owners,{op:'conversation',scope,conversation:next});
  if(next.noStore!==old.noStore&&historyStore){
    await historyStore.invalidate(scope);
    await notifyTabs(subscribers,{op:'history-reset',reason:'pause',scope});
  }
  return next;
}
async function context(scope,slot,conversation){
  const state={slot,...await policy(),conversation};
  if(conversation.noStore||!(await readerOptions()).rememberReading)return {...state,places:[]};
  const key='reading.'+scope;
  const row=(await local.get(key))[key];
  const places=row?.until>Date.now()?row.list:[];
  const last=row?.until>Date.now()?row.last:undefined;
  return {...state,places:last?[last,...places.filter(p=>p[0]!==last[0]||p[1]!==last[1])]:places};
}
async function metadata(tab,message){
  const {scope,op,place,target}=message;
  const prefs=await policy(op==='context');
  if(op!=='context'&&(message.epoch||'')!==prefs.epoch)return false;
  const {lease,slot,token,readingOnly}=await leaseFor(tab,scope,op==='context'&&message.preview===true,message.slot);
  const conversation=await conversationOptions(scope);
  if(op==='context')return {...await context(scope,slot,conversation),token};
  if(message.slot&&message.slot!==slot||readingOnly&&op!=='place'||message.revision!==conversation.revision)return false;
  if(op==='groups'){
    return (await available(scope)).map(({slot,record})=>{
      const group=original(record);
      const count=group.items.filter((text,i)=>!group.receipts?.includes(i)&&(text||flags.some(k=>group[k]?.includes(i)))).length;
      return {slot,edited:record.until-ttl,count};
    });
  }
  if(op==='switch'){
    if(message.slot!==slot)return;
    const next=(await available(scope)).find(g=>g.slot===target);
    if(!next)return;
    const data={...prefs,slot:target,conversation};
    if(!(message.deadline>Date.now()))return;
    await storage.set({[lease]:target});
    return {...data,drafts:original(next.record)};
  }
  if(conversation.noStore||!(await readerOptions()).rememberReading)return place?false:[];
  if(place){
    const barrier='readAfter.'+scope;
    const after=(await storage.get(barrier))[barrier];
    if(after!==undefined&&!(Number.isFinite(message.at)&&message.at>after))return false;
  }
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
  const {op,epoch}=message;
  if(op==='status')return globalPreferences();
  if(op==='clear'){
    if(epoch!==prefs.epoch||!validCategory(message.category))return null;
    const history=message.includeHistory===true||message.category==='history';
    if(history&&(!historyStore||message.historyEpoch!==(await historyStore.status()).historyEpoch))return null;
    if(message.category==='history'){
      if(!(await historyStore.clear(undefined,message.historyEpoch)).ok)return null;
      await notifyTabs(await keysOf(storage),{op:'history-reset',reason:'clear'});
      return {...await globalPreferences(),historyCleared:true};
    }
    const marker={enabled:prefs.enabled,epoch:crypto.randomUUID(),wipe:wipeKind.indexOf(message.category??'all')+(history?3:0)};
    // Install a durable write barrier before either store changes. Replaying
    // a partial wipe after worker suspension must keep exactly the same scope.
    await local.set({[settingsKey]:marker});
    settings=undefined;reserved=false;
    await finishClear(marker,prefs.epoch);
    return {...await globalPreferences(),...(history?{historyCleared:true}:{})};
  }
  if((op==='retention'||epoch!==undefined)&&epoch!==prefs.epoch)return null;
  const patch=op==='preferences'?message.patch:op==='layout'?{split:message.split}:
    op==='draft-limit'?{draftLimit:message.draftLimit}:op==='reading'?{rememberReading:message.rememberReading}:
    {enabled:message.enabled};
  if(!validPatch(patch,globalFields))return null;
  const state=await globalPreferences();
  const next={...state,...patch},changes={};
  if(next.split!==state.split)changes[preferences]=next.split;
  const keys=Object.keys(optionFields);
  if(keys.some(key=>next[key]!==state[key]))changes.readerOptions=Object.fromEntries(keys.map(key=>[key,next[key]]));
  if(next.enabled!==prefs.enabled){
    next.epoch=crypto.randomUUID();
    changes[settingsKey]=policyRecord({enabled:next.enabled,epoch:next.epoch});
  }
  if(!Object.keys(changes).length)return next;
  // One atomic local write, including retention, so a failed composite
  // preference change never leaves the settings surface half applied.
  await local.set(changes);
  const prior=prefs.epoch;
  if(next.epoch!==prior){
    settings={enabled:next.enabled,epoch:next.epoch};
    reserved=true;
  }
  const subscribers=await keysOf(storage);
  if(next.epoch!==prior)await notifyTabs(subscribers,{op:'retention',prior,...settings});
  await notifyTabs(subscribers.filter(k=>k.endsWith('.options')),{op:'reader-options',...next});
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
async function finishClear({enabled,epoch,wipe},prior){
  const next={enabled,epoch},category=wipeKind[wipe];
  const drafts=category!=='reading',reading=category!=='drafts';
  const keys=await keysOf(local),sessionKeys=await keysOf(storage);
  if(wipe>3){
    await historyStore.clear();
    await notifyTabs(sessionKeys,{op:'history-reset',reason:'clear'});
  }
  const remove=keys.filter(k=>drafts&&(k.startsWith(prefix)||k.startsWith(blockPrefix))||
    reading&&/^(reading|activity)\./.test(k));
  if(remove.length)await local.remove(remove);
  // Keep open subscriptions, conversation overrides and generation barriers.
  // Reading-only clears must leave every editor and its lease untouched.
  if(category==='drafts')await readersOnly(sessionKeys);
  const temporary=sessionKeys.filter(k=>
    drafts&&(k.startsWith(blockPrefix)||/^tab\.\d+\.(?:\/|[0-9a-f]{64}$)/.test(k))||
    category==='all'&&(/^tab\.\d+\.(?:lease\.|preview$)/.test(k)||k.startsWith('readAfter.')));
  if(temporary.length)await storage.remove(temporary);
  if(drafts){blocked.clear();recent=undefined}
  await storePolicy(next);
  await notifyTabs(sessionKeys,{op:'retention',prior,clear:true,category,...next});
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
  const cleared=blocked.has(slot)?[slot]:[];
  if(cleared.length&&recent?.slot===slot)for(const {key} of recent.attached.values())
    if(blocked.has(key))cleared.push(key);
  await writeGroup(slot,next);
  if(cleared.length){
    const keys=cleared.map(k=>blockPrefix+k);
    await Promise.all([local.remove(keys),storage.remove(keys)]);
    for(const key of cleared)blocked.delete(key);
  }
}
// Once a full write fails, persist the unaffected rows and retire obsolete
// copies first. Then try changed rows independently, smallest first. The usual
// successful typing path still needs just one write and no extra reads.
async function recoverSpace(slot,record,staged,originalIds){
  const old=prune(await readGroup(slot));
  const previous=staged?old?.staged:old;
  const current=staged?record?.staged:record;
  if(!current)return false;
  const oldIds=previous?idsOf(previous):[];
  const keep=[],attempt=[];
  current.ids.forEach((id,i)=>{
    const j=oldIds.indexOf(id);
    const same=j>=0&&sameDraft(previous,j,current,i);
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
  const {slot,readingOnly}=await leaseFor(tab,scope,false,message.slot);
  const conversation=await conversationOptions(scope);
  if(readingOnly||message.slot&&message.slot!==slot||message.revision!==conversation.revision)
    return op==='read'?null:false;
  if (op === 'read') {
    const record=await cleaned(slot,(await local.get(slot))[slot]);
    return original(record, resume ? sender.documentId : null);
  }
  if(blocked.has(slot))await cleaned(slot,(await local.get(slot))[slot]);
  // Null is a reference within this lease, never an empty editor. Resolve
  // after policy and ownership checks, before pruning or touching storage.
  if(value.items.includes(null)){
    if(!prefs.enabled||conversation.noStore)return false;
    const prior=recent?.slot===slot?recent.record:await readGroup(slot);
    if(!prior||prior.staged||!prior.ids)return 'need-snapshot';
    for(let i=0;i<value.items.length;i++){
      if(value.items[i]!==null)continue;
      const index=prior.ids.indexOf(value.ids[i]);
      if(index<0||prior.expires?.[index]!==value.expires[i]||
         !!prior.quotes?.includes(index)!==value.quotes.includes(i))return 'need-snapshot';
      value.items[i]=prior.items[index];
      value.sources[i]=prior.sources?.[index]??null;
    }
  }
  const now=Date.now();
  value.expires=value.items.map((_,i)=>Math.min(value.expires?.[i]??now+ttl,now+ttl));
  value.until=Math.max(0,...value.expires);
  if (op === 'stage') {
    const record=await readGroup(slot);
    const old = original(prune(record),sender.documentId);
    const base = Array.isArray(old) ? {items:old,pending:[]} : old;
    // original() flattens staged data. Keep the original deadlines even
    // when this document clears every character of its temporary edit.
    value = {...base,until:Math.max(value.until,...(base.expires||[])), staged:{...value,from:sender.documentId}};
  }
  value=prune(value);
  if(!prefs.enabled||conversation.noStore){
    // The document sends only unmodified draft identities when disabled.
    // Also enforce the boundary here, even for a delayed or malformed sender.
    const prior=prune(await readGroup(slot));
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
      try{await writeGroup(slot,{items:[],until:0})}
      catch(error){
        const old=await readGroup(slot);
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
const historyDenied={ok:false,error:'denied'};
// Chromium can keep the original document URL on MessageSender after
// pushState. Never trust a replacement route from the request alone.
// Ask only the exact sending document to recheck its bound conversation.
async function matchesDocument(sender,{key,scope}){
  if(!sender.url)return false;
  const url=new URL(sender.url);
  if(url.origin!==sender.origin||url.searchParams.get('temporary-chat')==='true')return false;
  if(url.pathname.replace(/\/+$/,'').endsWith(key))return true;
  if(typeof sender.documentId!=='string'||!sender.documentId||sender.documentLifecycle&&sender.documentLifecycle!=='active')return false;
  try{
    return await chrome.tabs.sendMessage(sender.tab.id,{op:'confirm-route',key,scope},
      {documentId:sender.documentId})===true;
  }catch{return false}
}
async function manageHistory(message){
  if(message.action==='status')return historyStore.status();
  if(message.action!=='configure'&&!(message.action==='clear'&&message.confirmed===true&&
     typeof message.historyEpoch==='string'))return historyDenied;
  const clear=message.action==='clear';
  const result=await (clear?historyStore.clear(undefined,message.historyEpoch):historyStore.configure(message));
  if(result.ok)await notifyTabs(await keysOf(storage),{op:'history-reset',
    reason:clear?'clear':'settings',mode:result.mode});
  return result;
}
async function historyAllowed(tab,message){
  if(!await ownsContext(tab,message))return false;
  const chat=await conversationOptions(message.scope);
  return !chat.noStore&&message.revision===chat.revision;
}
// Share only an outstanding, identical read authorization. Any intervening
// job (including a clear, lease change or draft edit) is a hard boundary.
let pendingReader;
function authorizeHistory(tab,message){
  if(message.action!=='get')return run(serial,()=>historyAllowed(tab,message));
  const previous=pendingReader;
  if(previous&&jobs.get(serial)===previous.job&&previous.tab===tab&&
    ['scope','key','branch','slot','epoch','revision','previewToken','historyEpoch']
      .every(k=>message[k]===previous.message[k]))return previous.job;
  const job=run(serial,()=>historyAllowed(tab,message));
  pendingReader={job,tab,message};
  const done=()=>{if(pendingReader?.job===job)pendingReader=undefined};
  job.then(done,done);
  return job;
}
async function handleHistory(message,sender){
  if(!historyStore||sender.id!==chrome.runtime.id||!local||sender.tab?.incognito)return historyDenied;
  if(sender.url===chrome.runtime.getURL('options.html')&&
    (sender.frameId===undefined||sender.frameId===0))return run(serial,()=>manageHistory(message));
  const tab=sender.tab?.id;
  if(sender.origin!=='https://chatgpt.com'||sender.frameId!==0||!Number.isInteger(tab)||
     typeof sender.url!=='string'||message.private!==true||typeof message.key!=='string'||
     !/^\/c\/[\w-]{6,100}$/.test(message.key)||typeof message.scope!=='string'||
     !/^[0-9a-f]{64}$/.test(message.scope))return historyDenied;
  if(!await matchesDocument(sender,message))return historyDenied;
  // Authorize on the draft queue, then release it. A slow body read or
  // quota-limited batch must not hold up typing, sending, or tab handoff.
  if(!await authorizeHistory(tab,message))return historyDenied;
  const result=await historyStore.content(message);
  if(message.action==='clear-scope'&&result.ok){
    await notifyTabs(await keysOf(storage),{op:'history-reset',reason:'clear',scope:message.scope});
  }
  return result;
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if(message?.op==='activity')return;
  if(message?.op==='history'){
    handleHistory(message,sender).then(respond,e=>respond(historyStore?.failure(e)||historyDenied));
    return true;
  }
  if(sender.id===chrome.runtime.id&&local&&chrome.runtime.getURL&&
     (sender.url===chrome.runtime.getURL('options.html')||sender.url===chrome.runtime.getURL('popup.html'))&&
     !sender.tab?.incognito&&(sender.frameId===undefined||sender.frameId===0)&&
     (message?.op==='preferences'||message?.op==='draft-limit'&&validLimit(message.draftLimit)||
      message?.op==='reading'&&typeof message.rememberReading==='boolean'||
      ['clear','status'].includes(message?.op)||message?.op==='layout'&&typeof message.split==='boolean'||message?.op==='retention'&&typeof message.enabled==='boolean')){
    run(serial,()=>manage(message)).then(respond,()=>respond(null));
    return true;
  }
  if (sender.id !== chrome.runtime.id || !Number.isInteger(sender.tab?.id) ||
      sender.frameId !== 0 || sender.origin !== 'https://chatgpt.com') return;
  const privateTab=sender.tab.incognito===true;
  if(message?.op==='reader-layout'&&local&&!privateTab&&validPatch(message.patch,appearance)){
    run(serial,()=>manage({op:'preferences',patch:message.patch})).then(respond,()=>respond(null));
    return true;
  }
  if(message?.op==='reader-options'&&local){
    run(serial,async()=>{
      if(privateTab)return {...readerDefaults,rememberReading:false};
      // Subscribe without observing or broadcasting draft writes.
      const subscription=tabKey(sender.tab.id)+'options';
      // Independent of draft reads. A full session store must not prevent
      // this page from learning its limit or its reading preference.
      try{await storage.set({[subscription]:true})}catch{}
      return globalPreferences();
    }).then(respond,()=>respond(null));
    return true;
  }
  if (message?.op==='view' && local) {
    const area=privateTab?storage:local;
    if (message.split!==undefined && typeof message.split!=='boolean')return;
    run(serial,async()=>{
      if(message.split!==undefined){
        await area.set({[preferences]:message.split});
        return message.split;
      }
      const {startMode}=privateTab?readerDefaults:await readerOptions();
      return startMode==='split'||startMode==='last'&&(await area.get(preferences))[preferences]===true;
    }).then(respond,()=>respond(null));
    return true;
  }
  if (typeof message?.key !== 'string' || !/^\/(?:uc|c)\/[\w-]{6,100}$/.test(message.key)) return;
  const id = sender.tab.id, key = tabKey(id) + (message.scope || message.key);
  const {scope,op}=message;
  if (scope!==undefined && (!/^[0-9a-f]{64}$/.test(scope) || typeof scope!=='string' ||
      !message.key.startsWith('/c/') || !local))return;
  const currentRoute=()=>matchesDocument(sender,message);
  if(scope&&!privateTab&&op==='conversation'){
    if(!validPatch(message.patch,conversationFields))return;
    run(serial,async()=>await currentRoute()?changeConversation(id,message):undefined).then(respond,()=>respond(null));
    return true;
  }
  if(scope&&!privateTab&&['erase-conversation','has-local-copy','clear-local-copy'].includes(op)){
    run(serial,async()=>{
      const localOnly=op==='clear-local-copy';
      const explicit=localOnly&&message.confirmed===true&&await currentRoute();
      if(!explicit&&message.confirmed!==message.key.slice(3))return false;
      if(!validCategory(message.category)||!localOnly&&message.category!==undefined)return false;
      if(!await ownsContext(id,message))return false;
      const leases=await keysOf(storage);
      const draft=prefix+scope+'.',withdraw=blockPrefix+draft;
      const related=k=>k.startsWith(draft)||k.startsWith(withdraw)||k==='reading.'+scope||k==='activity.'+scope;
      const keys=await keysOf(local);
      if(op==='has-local-copy')return keys.some(related)||leases.some(related)||!!(historyStore&&await historyStore.has(scope));
      if(message.category==='history'){
        if(!historyStore||!(await historyStore.clear(scope)).ok)return false;
        await notifyTabs(leases,{op:'history-reset',reason:'clear',scope});
        return true;
      }
      // A stopped worker must not leave an old editor authorised to restore
      // data already removed from disk. The session holds no message content.
      if(localOnly&&message.includeHistory===true&&!historyStore)return false;
      const base=message.category==='drafts'||message.category==='reading'?message.category:'local';
      const kind=!localOnly?'site':base+(message.includeHistory===true?'-history':'');
      await storage.set({['erased.'+scope]:kind});
      await finishRemoval(scope,kind,leases,keys);
      return true;
    }).then(respond,()=>respond(false));
    return true;
  }
  // A Web Lock dies with its page. Acknowledge the reservation before the
  // native click, then promote that exact token when a prompt ID arrives.
  // An interrupted owner's late reply cannot revive or retire a newer send.
  if(scope&&!privateTab&&['flight-read','flight-arm','flight-start','flight-end'].includes(op)){
    const {token,prompt,after,reply,proof}=message,marker='flight.'+scope,disk=gateKey(scope);
    const id=value=>typeof value==='string'&&value.length<=256;
    if(typeof token!=='string'||token.length!==36||!id(prompt))return;
    run(serial,async()=>{
      let state=(await storage.get(marker))[marker];
      if(!state&&(op==='flight-read'||op==='flight-arm')){
        await policy();
        await checkRemoval(scope);
        const row=(await local.get(disk))[disk];
        if(row){
          const [since,after,reply,prompt]=row.gate;
          if(!Number.isFinite(since)||![after,reply,prompt].every(id))return null;
          if(since+ttl<=Date.now())await local.remove(disk);
          else{
            // A new process must verify an exact ID or ask for review.
            // Never restore a content fingerprint or an old unlock token.
            state={token:crypto.randomUUID(),prompt,after,reply,since,proof:'',keep:true};
            await storage.set({[marker]:state});
          }
        }
      }
      if(op==='flight-read')return state||false;
      if(op==='flight-arm'){
        if(state||!await currentRoute()||prompt||!id(after)||!id(reply)||
           typeof proof!=='string'||proof&&!/^[a-f0-9]{64}$/.test(proof))return false;
        const next={token,prompt,after,reply,proof,since:Date.now()};
        if(message.keep===true){
          const prefs=await policy();
          if(!message.slot||!prefs.enabled||message.epoch!==prefs.epoch)return false;
          const lease=await leaseFor(sender.tab.id,scope,false,message.slot);
          if(lease.readingOnly||lease.slot!==message.slot)return false;
          const opts=await conversationOptions(scope);
          if(opts.noStore||opts.revision!==message.revision)return false;
          next.keep=true;
        }
        await storage.set({[marker]:next});
        if(next.keep)try{await local.set({[disk]:gateRow(next)})}
        catch(error){await storage.remove(marker);throw error}
      }else{
        if(!state||state.token!==token)return false;
        if(op==='flight-start'){
          if(!prompt||state.prompt)return false;
          await storage.set({[marker]:{...state,prompt}});
          // No late receipt may recreate a cleared record. A failed ID
          // upgrade leaves the more conservative, unconfirmed reservation.
          if(state.keep&&(await policy()).enabled&&!(await conversationOptions(scope)).noStore&&
            (await local.get(disk))[disk]?.gate?.[0]===state.since)
            await local.set({[disk]:gateRow({...state,prompt})});
        }else{
          if(state.prompt!==prompt)return false;
          if(state.keep)await local.remove(disk);
          await storage.remove(marker);
        }
      }
      // Invalidate peer views only after the reservation is committed.
      // A suspended receiver must never delay the pre-click acknowledgement.
      void keysOf(storage).then(keys=>ownersOf(scope,keys))
        .then(keys=>notifyTabs(keys,{op:'flight-changed',scope})).catch(()=>{});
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
    const references=op==='save'&&Array.isArray(items)&&items.includes(null);
    if(references&&(!message.slot||!ids||!message.expires||!sources))return;
    const check=references?items.map(text=>text===null?'':text):items;
    if(op!=='read' && (!valid(check,pending)||!valid(check,quotes)||!valid(check,files)||!valid(check,receipts)||
        !validIds(check,ids)||!validSources(check,quotes,sources)))return;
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
    // A sibling may have opened its menu while this release was queued.
    // Invalidate only existing owners of the same scope, never send drafts.
    const prefix=tabKey(id)+'lease.';
    const released=new Set(keys.filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length)));
    const peers=all.filter(k=>!k.startsWith(tabKey(id))&&/^tab\.\d+\.lease\./.test(k));
    for(const scope of released){
      const owners=peers.filter(k=>k.endsWith('.lease.'+scope));
      if(owners.length)await notifyTabs(owners,{op:'groups-changed',scope});
    }
  });
  // A read from a newly opened tab must queue behind lease release, too.
  run(serial,()=>release).catch(()=>{});
});

// The standalone storage tests run the same worker without a browser loader.
if(typeof importScripts==='function')importScripts('activity.js');
