// One in-memory queue per tab. A reload must read after the last input write,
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
function original(record, documentId) {
  if (!record?.staged) return record ?? [];
  const {items, pending, quotes=[], staged} = record;
  if (documentId && staged.from === documentId) return {items,pending,quotes,expires:record.expires};
  return {items:[...staged.items,...items],expires:[...(staged.expires||[]),...(record.expires||[])],quotes:[...(staged.quotes||[]),...quotes.map(i=>i+staged.items.length)],pending:[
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
  if(!keep.length&&!staged)return;
  return {...(record.from?{from:record.from}:{}),items:keep.map(i=>record.items[i]),expires:keep.map(i=>expires[i]),
    pending:index(record.pending),quotes:index(record.quotes),
    until:Math.max(staged?.until||0,...keep.map(i=>expires[i])),...(staged?{staged}:{})};
}
async function cleaned(key,record){
  if(!record)return;
  const next=prune(record);
  if(!next)await local.remove(key);
  else if(next.items.length!==record.items.length||next.staged?.items.length!==record.staged?.items.length)
    await local.set({[key]:next});
  return next;
}
async function cleanup() {
  const data=await local.get(null);
  for(const key of Object.keys(data)){
    if(key.startsWith(prefix))await cleaned(key,data[key]);
    if(key.startsWith('reading.')&&data[key]?.until<=Date.now())await local.remove(key);
  }
}
if (local) {
  // Draft contents stay in the worker. The content script asks for just its
  // account and conversation, never a dump of all other local drafts.
  local.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'}).catch(()=>{});
  run(serial,cleanup).catch(()=>{});
}
async function durable(tab, scope, op, value, sender, resume) {
  const lease = tabKey(tab) + 'lease.' + scope;
  const group = prefix + scope + '.';
  const state = await storage.get(lease);
  let slot = state[lease];
  if (!slot) {
    const all = await storage.get(null);
    const claimed = new Set(Object.entries(all).filter(([k]) => k.includes('.lease.')).map(([,v]) => v));
    const keys = local.getKeys ? await local.getKeys() : Object.keys(await local.get(null));
    const candidates = keys.filter(k => k.startsWith(group) && !claimed.has(k));
    // If another window was also closed, its drafts stay separate and are
    // recoverable in a second tab. Do not mix lists or merge by text.
    const data = await local.get(candidates);
    slot = candidates.filter(k => data[k]?.until > Date.now())
      .sort((a,b) => data[b].until - data[a].until)[0] || group + crypto.randomUUID();
    await storage.set({[lease]:slot});
  }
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
    value = {...base,until:Math.max(base.until||0,value.until), staged:{...value,from:sender.documentId}};
  }
  value=prune(value);
  if (!value || !value.staged && !value.items.some(Boolean) && !value.quotes.length) await local.remove(slot);
  else await local.set({[slot]:value});
  return true;
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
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
    if(op==='place'){
      const bookmark='reading.'+scope;
      const {place}=message;
      if(place!==undefined&&(!Array.isArray(place)||place.length!==6||
        !place.slice(0,2).every(x=>typeof x==='string'&&x.length<=256)||
        !place.slice(2).every(Number.isFinite)))return;
      run(serial,async()=>{
        const row=(await local.get(bookmark))[bookmark];
        const list=row?.until>Date.now()?row.list:[];
        if(!place)return list;
        const next=[place,...list.filter(p=>p[0]!==place[0]||p[1]!==place[1])].slice(0,24);
        await local.set({[bookmark]:{list:next,until:Date.now()+30*86400000}});
        return true;
      }).then(respond,()=>respond(null));
      return true;
    }
    if(op!=='read' && op!=='stage' && op!=='save')return;
    const {items,pending=[],quotes=[]}=message;
    if(op!=='read' && (!valid(items,pending)||!valid(items,quotes)))return;
    const expires=message.expires;
    if(expires!==undefined&&(!Array.isArray(expires)||expires.length!==items?.length||!expires.every(Number.isFinite)))return;
    run(serial,()=>durable(id,scope,op,{items,pending,quotes,expires},sender,message.resume))
      .then(respond,()=>respond(op==='read'?null:false));
    return true;
  }
  if (message.op === 'read') {
    run(id, async () => original((await storage.get(key))[key], message.resume ? sender.documentId : null))
      .then(respond, () => respond(null));
  } else if (message.op === 'save' || message.op === 'stage') {
    const {items, pending = [], quotes=[]} = message;
    if (!valid(items,pending)||!valid(items,quotes)) return;
    run(id, async () => {
      if (message.op === 'stage') {
        const old = original((await storage.get(key))[key],sender.documentId);
        const base = Array.isArray(old) ? {items:old,pending:[]} : old;
        return storage.set({[key]:{...base,staged:{items,pending,quotes,from:sender.documentId}}});
      }
      return items.some(Boolean)||quotes.length ? storage.set({[key]:{items,pending,quotes}}) : storage.remove(key);
    }).then(() => respond(true), () => respond(false));
  } else return;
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
