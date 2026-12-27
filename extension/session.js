// Session storage stays in the extension. No conversation text or account information.
const tabKey = id => 'tab.' + id + '.';
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!sender.tab || sender.frameId !== 0 || sender.origin !== 'https://chatgpt.com') return;
  if (!/^\/(?:uc|c)\/[\w-]{6,100}$/.test(message?.key)) return;
  const key = tabKey(sender.tab.id) + message.key;
  const storage = chrome.storage.session;
  if (message.op === 'read') {
    storage.get(key).then(data => respond(data[key] ?? []), () => respond(null));
  } else if (message.op === 'save' && Array.isArray(message.items)
    && message.items.every(item => typeof item === 'string')) {
    const job = message.items.some(Boolean) ? storage.set({[key]:message.items}) : storage.remove(key);
    job.then(() => respond(true), () => respond(false));
  } else return;
  return true;
});
chrome.tabs.onRemoved.addListener(async id => {
  const storage = chrome.storage.session;
  const keys = (await storage.getKeys()).filter(k => k.startsWith(tabKey(id)));
  if (keys.length) await storage.remove(keys);
});
