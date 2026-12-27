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
  const {items, pending, staged} = record;
  if (documentId && staged.from === documentId) return {items,pending};
  return {items:[...staged.items,...items],pending:[
    ...staged.pending,...pending.map(i => i + staged.items.length)
  ]};
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !Number.isInteger(sender.tab?.id) ||
      sender.frameId !== 0 || sender.origin !== 'https://chatgpt.com') return;
  if (typeof message?.key !== 'string' || !/^\/(?:uc|c)\/[\w-]{6,100}$/.test(message.key)) return;
  const id = sender.tab.id, key = tabKey(id) + message.key;
  if (message.op === 'read') {
    run(id, async () => original((await storage.get(key))[key], message.resume ? sender.documentId : null))
      .then(respond, () => respond(null));
  } else if (message.op === 'save' || message.op === 'stage') {
    const {items, pending = []} = message;
    if (!Array.isArray(items) || !items.every(item => typeof item === 'string') ||
        !Array.isArray(pending) || !pending.every(i => Number.isInteger(i) && i >= 0 && i < items.length)) return;
    run(id, async () => {
      if (message.op === 'stage') {
        const old = original((await storage.get(key))[key],sender.documentId);
        const base = Array.isArray(old) ? {items:old,pending:[]} : old;
        return storage.set({[key]:{...base,staged:{items,pending,from:sender.documentId}}});
      }
      return items.some(Boolean) ? storage.set({[key]:{items,pending}}) : storage.remove(key);
    }).then(() => respond(true), () => respond(false));
  } else return;
  return true;
});
chrome.tabs.onRemoved.addListener(id => {
  run(id, async () => {
    const all = storage.getKeys ? await storage.getKeys() : Object.keys(await storage.get(null));
    const keys = all.filter(k => k.startsWith(tabKey(id)));
    if (keys.length) await storage.remove(keys);
  }).catch(() => {}); // The session itself may already be shutting down.
});
