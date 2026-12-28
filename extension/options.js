'use strict';
const by=id=>document.getElementById(id);
const check=by('save'),clear=by('clear'),layout=by('layout'),statusText=document.querySelector('output');
const retry=by('retry');
const zh=/^zh/i.test(navigator.language);
if(!zh){
  document.documentElement.lang='en';
  document.title='Turndeck · Settings';
  const copy={
    retry:'Read again', title:'Settings', layoutLabel:'Next conversation', original:'Original view', split:'Split view',
    layoutHelp:'Remembers your latest choice. Changes here leave open pages alone. Start new chats in ChatGPT as usual.',
    saveLabel:'Keep unsent drafts in this browser',
    retention:'Drafts in regular chats are kept for 7 days after the last edit. Only attachment counts are saved. Add files again after reopening.',
    policy:'When off, new and edited drafts stay on this page only. Editing a saved draft removes its old copy. Other drafts expire as scheduled. Turning this back on saves only new drafts.',
    data:'Local recovery data', scope:'Deleting a chat in ChatGPT may leave local copies. Clear drafts and reading positions for all accounts in this browser profile. Chats and preferences are unaffected.',
    clear:'Clear recovery data…', warning:'After clearing, open pages stop saving. Copy anything you need before reloading.',
    guide:'Using Turndeck and privacy', begin:'Getting started',
    start:'Open an existing chat or ask a question. Choose “Read by question” or use the extension icon. Select a question to read its answer. Draft several questions and send one at a time. To leave, choose “Restore conversation” under More.',
    privacy:'What stays on this device',
    local:'Turndeck runs only on chatgpt.com and uses browser storage. Regular drafts may include text and quotes. Reading positions are kept separately for 30 days. Guest, temporary and private chats do not use regular long-term recovery. ChatGPT handles sending. After deleting the open chat, use “Clear this chat’s copy” if offered to remove only its local data.',
    update:'Reconnecting, updating or removing',
    recover:'Save important drafts, quotes and files separately. Check that Turndeck is enabled and allowed on chatgpt.com before refreshing. Update in the same folder and reload the extension. Disable or remove it in the browser’s extension manager. Local copies cannot be restored after removal.'
  };
  for(const [id,text] of Object.entries(copy))by(id).textContent=text;
}
const version=chrome.runtime.getManifest?.().version_name;
if(version)by('version').textContent=(zh?'版本 ':'Version ')+version;
let prefs,busy=false,dirty=false;
async function apply(op,keyboardTarget){
  if(busy){dirty=true;return}
  busy=true;
  let focus=keyboardTarget||document.querySelector(':focus-visible');
  const release=()=>{focus=null};
  addEventListener('pointerdown',release,true);
  addEventListener('keydown',release,true);
  const controls=[check,clear,layout];
  retry.disabled=true;
  for(const el of controls)el.disabled=true;
  if(op!=='status'){
    statusText.removeAttribute('data-cleared');
    statusText.textContent='';
  }
  let timer;
  try{
    const next=await Promise.race([
      chrome.runtime.sendMessage({op,enabled:check.checked,epoch:prefs?.epoch,split:layout.value==='split'}),
      new Promise(resolve=>{timer=setTimeout(resolve,4000)})
    ]);
    if(typeof next?.enabled!=='boolean'||typeof next.epoch!=='string')throw Error();
    if((op==='status'||op==='layout')&&typeof next.split!=='boolean')throw Error();
    prefs=next;
    retry.hidden=true;
    check.checked=next.enabled;
    if(typeof next.split==='boolean')layout.value=next.split?'split':'original';
    document.documentElement.setAttribute('data-ready','');
    if(statusText.hasAttribute('data-error'))statusText.textContent='';
    statusText.removeAttribute('data-error');
    if(op==='clear')statusText.setAttribute('data-cleared','');
    if(op==='clear')statusText.textContent=zh?'已清除恢复数据。':'Recovery data cleared.';
    if(op==='layout'||op==='retention')statusText.textContent=zh?'设置已保存。':'Settings saved.';
    for(const el of controls)el.disabled=false;
    const reconnect=focus===retry;
    if(reconnect)focus=layout;
    if(controls.includes(focus)&&document.activeElement===document.body&&document.hasFocus()){
      focus.focus({preventScroll:true});
      if(reconnect)layout.closest('.row').scrollIntoView({block:'nearest'});
    }
  }catch{
    document.documentElement.removeAttribute('data-ready');
    layout.selectedIndex=-1;
    statusText.setAttribute('data-error','');
    // A lost acknowledgement does not prove a write failed. Re-read the
    // settings independently. In particular, never repeat a clear.
    retry.hidden=retry.disabled=false;
    statusText.textContent=op==='clear'?
      (zh?'无法确认是否已清除。重新读取只检查设置。':'Clear not confirmed. Read again checks settings only.'):
      (zh?'无法核实设置，请重新读取。':'Unable to verify settings. Read them again.');
    if(focus&&!document.hidden&&(document.activeElement===focus||document.activeElement===document.body))retry.focus();
  }finally{
    clearTimeout(timer);
    removeEventListener('pointerdown',release,true);
    removeEventListener('keydown',release,true);
    busy=false;
    if(dirty){dirty=false;if(retry.hidden)void apply('status')}
  }
}
retry.onclick=e=>void apply('status',e.detail===0?retry:null);
layout.onchange=()=>void apply('layout');
check.onchange=()=>void apply('retention');
clear.onclick=e=>{
  if(confirm(zh?'清除此浏览器中所有账号的 Turndeck 恢复数据？此操作无法撤销。':
    'Clear Turndeck recovery data for all accounts in this profile? This cannot be undone.'))void apply('clear',e.detail===0?clear:null);
};
// Hidden settings tabs must not receive every draft edit as a storage event.
// Re-read just the preferences on return, including changes in another window.
function onPreference(changes){
  if(retry.hidden&&(changes.split||changes.recovery))void apply('status');
}
function watch(){
  const event=chrome.storage?.local?.onChanged;
  if(!event)return;
  if(document.hidden)event.removeListener(onPreference);
  else event.addListener(onPreference);
}
document.addEventListener('visibilitychange',()=>{
  watch();
  if(!document.hidden&&retry.hidden)void apply('status');
});
watch();
void apply('status');
