'use strict';
const by=id=>document.getElementById(id);
const zh=/^zh/i.test(navigator.language),text=(cn,en)=>zh?cn:en;
const dialog=by('dialog'),statusText=by('status'),retry=by('retry');
const radios=[...document.querySelectorAll('main input[type=radio]')];
const toggles=[...document.querySelectorAll('main input[role=switch]')];
const steps=[...document.querySelectorAll('[data-step]')];
if(!zh){
  document.documentElement.lang='en';
  document.title='Turndeck · Settings';
  for(const el of document.querySelectorAll('[data-en]'))el.textContent=el.dataset.en;
  steps.forEach((el,i)=>el.setAttribute('aria-label',['Decrease size','Reset to 100%','Increase size'][i]));
  const copy={
    layoutHelp:'Open an existing chat and choose “Read by question” or use the extension icon. Select a question to read its answer. Drag the divider to resize. Choose “Restore conversation” under More to leave. Startup settings leave open pages alone. Start new chats in ChatGPT as usual.',
    inputHelp:'Start with one draft. Empty drafts count toward the limit. Send one draft at a time. When Enter adds a new line, use the send arrow to ask.',
    notificationHelp:'Alerts appear when you are away from an answer. Use the bell for individual answers. Pausing keeps statuses visible. Missed alerts are not replayed. Turndeck asks for browser permission only when you enable desktop notifications.',
    local:'Turndeck runs only on chatgpt.com and uses browser storage. Guest, temporary and private chats do not use regular long-term recovery. ChatGPT handles sending. After deleting the open chat, use “Clear this chat’s copy” if offered to remove only its local data.',
    retention:'Drafts in regular chats may include text and quotes. They are kept for 7 days after the last edit. Only attachment counts are saved. Add files again after reopening.',
    policy:'When off, new and edited drafts stay on this page only. Editing a saved draft removes its old copy. Other drafts expire as scheduled. Turning this back on saves only new drafts.',
    readingHelp:'Positions in regular chats are kept for 30 days. Turning this off stops saving and restoring positions. Existing records expire as scheduled.',
    scope:'Deleting a chat in ChatGPT may leave local copies. This clears the selected data for all accounts in this browser profile. Chats, open drafts and preferences are unaffected.',
    warning:'This cannot be undone. Open pages stop saving the cleared data. Copy important drafts before reloading.',
    restore:'Reset the opening view, layout and draft limit. Enter will send. Alerts, local storage choices, individual chat settings and existing drafts stay as they are.',
    feedbackHelp:'Only the text you enter will be copied. No chat, draft or account details are attached. Leave out private information.',
    recover:'Save important drafts, quotes and files separately. Check that Turndeck is enabled and allowed on chatgpt.com before refreshing. Update in the same folder and reload the extension. Disable or remove it in the browser’s extension manager. Local copies cannot be restored after removal.'
  };
  for(const [id,value] of Object.entries(copy))by(id).textContent=value;
}
const version=chrome.runtime.getManifest?.().version_name;
if(version)by('version').textContent='Turndeck · '+text('版本 ','Version ')+version;
by('percent').title=by('percent').getAttribute('aria-label');
by('autoNotify').closest('label').title=by('notificationHelp').textContent;
const defaults={startMode:'last',position:'last',mode:'single',width:'standard',scale:100,enter:'send',draftLimit:3};
let prefs,desktop=false,dirty=false,busy=false,pauseTimer,statusTimer,permissionRevision=0;
let copies,readingCopies=false,savingCopies=false,copyRevision=0;
const pending=[];
function valid(data){
  return typeof data?.epoch==='string'&&typeof data.split==='boolean'&&
    toggles.every(el=>typeof data[el.name]==='boolean')&&
    Number.isInteger(data.scale)&&data.scale>=80&&data.scale<=150&&
    Number.isSafeInteger(data.pauseUntil)&&data.pauseUntil>=-1&&data.pauseUntil<=8640000000000000&&
    Number.isInteger(data.draftLimit)&&
    Object.keys(defaults).every(name=>name==='scale'||radios.some(el=>el.name===name&&el.value===String(data[name])));
}
function announce(message,kind){
  clearTimeout(statusTimer);
  statusText.toggleAttribute('data-saved',kind==='saved');
  statusText.toggleAttribute('data-cleared',kind==='cleared');
  statusText.toggleAttribute('data-error',kind==='error');
  statusText.textContent=message;
  if(message&&kind!=='error')statusTimer=setTimeout(()=>announce(''),3000);
}
function paused(){
  return prefs?.pauseUntil===-1||prefs?.pauseUntil>Date.now();
}
function updateAlerts(){
  clearTimeout(pauseTimer);
  const pause=paused(),left=prefs?.pauseUntil-Date.now();
  by('pauseState').hidden=!pause;
  by('permissionState').hidden=!prefs||pause||desktop;
  by('testAlert').disabled=!prefs||pause;
  by('testAlert').textContent=desktop?text('测试通知','Test notification'):text('测试页内提醒','Test in-page alert');
  if(!pause)return;
  const minutes=Math.ceil(left/60000);
  by('pauseMessage').textContent=left>0?
    text('提醒已暂停，'+minutes+' 分钟后恢复。','Alerts resume in '+minutes+' min.'):
    text('提醒已暂停','Alerts paused');
  if(left>0&&!document.hidden)pauseTimer=setTimeout(updateAlerts,(left%60000||60000)+20);
}
function render(){
  // While the worker commits an edit, later local choices stay interactive.
  // Destructive and privacy changes wait for a verified epoch.
  const view=prefs&&Object.assign({},prefs,...pending.map(msg=>msg.patch));
  const changingEpoch=pending.some(msg=>msg.op==='clear'||msg.patch?.enabled!==undefined);
  document.documentElement.toggleAttribute('data-ready',!!prefs);
  for(const el of radios){
    el.checked=!!view&&String(view[el.name])===el.value;
    el.disabled=!view||changingEpoch;
  }
  for(const el of toggles){
    el.checked=!!view&&view[el.name];
    el.disabled=!view||pending.length>0;
  }
  for(const id of ['clear','reset','resume','allow'])by(id).disabled=!view||pending.length>0;
  renderCopies();
  by('adjust').disabled=!view;
  if(!view){
    by('defaults').hidden=true;
    by('adjust').setAttribute('aria-expanded','false');
    by('limitHelp').hidden=true;
  }
  for(const el of steps)el.disabled=!view||changingEpoch||(+el.dataset.step<0&&view.scale<=80)||(+el.dataset.step>0&&view.scale>=150);
  by('percent').textContent=view?view.scale+'%':'';
  const selected=name=>radios.find(el=>el.name===name&&el.checked).nextElementSibling.textContent;
  by('digest').textContent=view?[selected('mode'),selected('width'),view.scale+'%'].join(' · '):'';
  by('positionHint').hidden=!view||view.rememberReading||view.position!=='last';
  by('retained').hidden=!view||(view.enabled&&view.rememberReading);
  const sessionOnly=text('仅本页','This page only');
  by('saveHint').textContent=!view?'':view.enabled?text('保留 7 天','7 days'):sessionOnly;
  by('readingHint').textContent=!view?'':view.rememberReading?text('保留 30 天','30 days'):sessionOnly;
  updateAlerts();
}
function request(msg){
  let timer;
  return Promise.race([
    chrome.runtime.sendMessage(msg),
    new Promise(resolve=>{timer=setTimeout(resolve,4000)})
  ]).finally(()=>clearTimeout(timer));
}
async function apply(op='status',patch){
  if(op!=='status')pending.push({op,epoch:prefs.epoch,...patch});
  if(busy){
    if(op==='status')dirty=true;
    else render();
    return;
  }
  busy=true;
  let focus=document.querySelector(':focus-visible');
  const release=()=>{focus=null};
  addEventListener('pointerdown',release,true);
  addEventListener('keydown',release,true);
  retry.disabled=true;
  try{
    do{
      const msg=pending[0]||{op:'status'};
      op=msg.op;
      if(op==='status')dirty=false;
      else {announce('');render()}
      const next=await request(msg);
      const clearCopies=op==='clear'&&(msg.category==='history'||msg.includeHistory);
      if(!valid(next)||op==='clear'&&msg.category!=='history'&&next.epoch===msg.epoch||
         clearCopies&&next.historyCleared!==true||
         msg.patch&&Object.entries(msg.patch).some(([key,value])=>next[key]!==value))throw Error();
      prefs=next;
      if(op!=='status')pending.shift();
      if(statusText.hasAttribute('data-error'))announce('');
      retry.hidden=true;
      render();
      if(clearCopies||op==='status'&&by('historyFailure').hidden)void readCopies();
      if(op==='clear')announce(text('已清除所选数据。','Selected data cleared.'),'cleared');
      if(op==='preferences')announce(text('已保存','Saved'),'saved');
    }while(pending.length||dirty);
    if(focus===retry)focus=by('layout').querySelector(':checked');
    if(focus?.disabled&&focus.matches('[data-step]'))focus=by('percent');
    if(focus===by('resume')&&!paused())focus=by('testAlert');
    if(focus&&document.activeElement===document.body&&document.hasFocus()){
      focus.focus({preventScroll:true});
      focus.scrollIntoView({block:'nearest'});
    }
  }catch{
    // A lost acknowledgement never authorizes a replay, especially a clear.
    prefs=null;
    dirty=false;
    pending.length=0;
    render();
    retry.hidden=retry.disabled=false;
    announce(op==='clear'?
      text('无法确认是否已清除。重新读取只检查设置。','Clear not confirmed. Read again checks settings only.'):
      text('无法核实设置，请重新读取。','Unable to verify settings. Read them again.'),'error');
    if(focus&&!document.hidden&&(document.activeElement===focus||document.activeElement===document.body))retry.focus();
  }finally{
    removeEventListener('pointerdown',release,true);
    removeEventListener('keydown',release,true);
    busy=false;
  }
}
const change=patch=>apply('preferences',{patch});
retry.onclick=()=>apply();
for(const el of [...radios,...toggles])el.onchange=()=>{
  const value=el.type==='checkbox'?el.checked:el.name==='draftLimit'?Number(el.value):el.value;
  if(el.name==='draftLimit')by('limitHelp').hidden=value>=prefs.draftLimit;
  change({[el.name]:value});
};
for(const el of steps)el.onclick=()=>{
  const delta=Number(el.dataset.step);
  change({scale:delta?Math.min(150,Math.max(80,parseInt(by('percent').textContent,10)+delta)):100});
};
for(const id of ['adjust','guide']){
  const trigger=by(id),panel=by(trigger.getAttribute('aria-controls'));
  trigger.onclick=()=>{
    panel.hidden=!panel.hidden;
    trigger.setAttribute('aria-expanded',String(!panel.hidden));
    if(!panel.hidden&&panel.getBoundingClientRect().bottom>innerHeight)trigger.scrollIntoView({block:'start'});
  };
}
by('resume').onclick=()=>change({pauseUntil:0});

const permission={permissions:['notifications']};
async function checkPermission(){
  const revision=++permissionRevision;
  let granted=false;
  try{
    granted=await chrome.permissions.contains(permission)&&
      !!chrome.notifications&&await chrome.notifications.getPermissionLevel()==='granted';
  }catch{/* Keep the in-page channel available. */}
  if(revision!==permissionRevision)return;
  desktop=granted;
  updateAlerts();
}
by('allow').onclick=async()=>{
  if(paused())return;
  try{await chrome.permissions.request(permission)}catch{/* Permission changes are verified below. */}
  await checkPermission();
  if(desktop){
    by('testAlert').focus({preventScroll:true});
    announce(text('已开启桌面通知','Desktop notifications enabled'));
  }else announce(text('请检查浏览器和系统通知权限。仍可使用页内提醒。','Check browser and system permissions. In-page alerts still work.'));
};
by('testAlert').onclick=async()=>{
  if(!prefs||paused())return;
  await checkPermission();
  if(!prefs||paused())return;
  if(desktop){
    try{
      await chrome.notifications.create('turndeck-test',{
        type:'basic',iconUrl:chrome.runtime.getURL('icon-128.png'),title:'Turndeck',
        message:text('桌面通知测试','Desktop notification test')
      });
      return;
    }catch{desktop=false;updateAlerts()}
  }
  announce(text('页内提醒测试 · 未发送桌面通知','In-page alert test · No desktop notification sent'));
};

const drafts=by('eraseDrafts'),reading=by('eraseReading'),historyBox=by('eraseHistory'),confirmButton=by('confirm');
function openDialog(panel,title,action){
  for(const name of ['erase','restore','report','copies'])by(name).hidden=name!==panel;
  by('dialogTitle').textContent=title;
  confirmButton.textContent=action;
  confirmButton.disabled=panel!=='restore';
  by('cancel').textContent=panel==='report'?text('关闭','Close'):text('取消','Cancel');
  dialog.showModal();
}
by('cancel').onclick=()=>dialog.close();
drafts.onchange=reading.onchange=historyBox.onchange=()=>{confirmButton.disabled=!drafts.checked&&!reading.checked&&!historyBox.checked};
by('clear').onclick=()=>{
  const epoch=prefs.epoch,historyEpoch=copies?.historyEpoch;
  drafts.checked=reading.checked=historyBox.checked=false;
  by('historyChoice').hidden=!historyEpoch;
  openDialog('erase',text('清除本机数据？','Clear local data?'),text('清除所选','Clear selected'));
  confirmButton.onclick=()=>{
    if(!drafts.checked&&!reading.checked&&!historyBox.checked||historyBox.checked&&!historyEpoch)return;
    const category=drafts.checked&&reading.checked?'all':drafts.checked?'drafts':reading.checked?'reading':'history';
    const include=historyBox.checked?{historyEpoch,...(category!=='history'?{includeHistory:true}:{})}:{};
    dialog.close();
    if(prefs)apply('clear',{epoch,category,...include});
  };
};

// Saving answers is a separate opt-in. Draft recovery and bookmarks never
// grant it. Loading usage must not delay the other settings or their retry.
const copyButton=by('historySettings'),quota=by('historyQuota'),mib=1024**2;
const modes=[...document.querySelectorAll('[name=retentionMode]')];
function canSaveCopies(){
  return prefs?.canSaveHistory===true&&!chrome.extension?.inIncognitoContext;
}
function isCopyStatus(data){
  return data?.ok===true&&typeof data.historyEpoch==='string'&&!!data.historyEpoch&&
    modes.some(el=>el.value===data.mode)&&Number.isSafeInteger(data.limit)&&data.limit>0&&
    Number.isSafeInteger(data.used)&&data.used>=0&&Number.isSafeInteger(data.count)&&data.count>=0;
}
function amount(bytes){
  const i=bytes>=1024*mib?3:bytes>=mib?2:bytes>=1024?1:0;
  return +(bytes/(1024**i)).toFixed(1)+' '+['B','KiB','MiB','GiB'][i];
}
function renderCopies(){
  const allowed=canSaveCopies();
  if(!allowed){
    copies=null;copyRevision++;readingCopies=false;
    by('historyFailure').hidden=true;
  }
  copyButton.hidden=!allowed;
  copyButton.disabled=!copies||readingCopies||savingCopies||!!pending.length;
  if(readingCopies||savingCopies)by('clear').disabled=true;
  by('historyRetry').disabled=!allowed||readingCopies||savingCopies||!!pending.length;
  const label=copies&&modes.find(el=>el.value===copies.mode).nextElementSibling.textContent;
  by('historyHint').textContent=!copies?'':label+(copies.mode==='limited'
    ?' · '+amount(copies.used)+' / '+amount(copies.limit)
    :copies.count?' · '+amount(copies.used):'');
}
function copyFailure(){
  copies=null;
  by('historyError').textContent=text('无法核实问答保存状态。重新读取只检查现状。','Could not verify saved answers. Read again only checks the current state.');
  by('historyFailure').hidden=false;
}
async function readCopies(){
  if(!canSaveCopies()||savingCopies)return;
  const revision=++copyRevision;
  readingCopies=true;render();
  try{
    const data=await request({op:'history',action:'status'});
    if(revision!==copyRevision)return;
    if(!isCopyStatus(data))throw Error();
    copies=data;by('historyFailure').hidden=true;
  }catch{if(revision===copyRevision)copyFailure()}
  finally{
    if(revision===copyRevision){readingCopies=false;render()}
  }
}
by('historyRetry').onclick=()=>readCopies();
async function configureCopies(before,mode,limit){
  if(savingCopies||!canSaveCopies())return;
  if(copies?.historyEpoch!==before.historyEpoch){copyFailure();render();return}
  const revision=++copyRevision;
  readingCopies=false;savingCopies=true;
  announce('');render();
  try{
    const data=await request({op:'history',action:'configure',historyEpoch:before.historyEpoch,mode,limit,
      confirmed:true,allowTrim:mode==='limited'&&before.used>limit});
    if(revision!==copyRevision)return;
    if(!isCopyStatus(data)||data.historyEpoch===before.historyEpoch||data.mode!==mode||
       mode==='limited'&&data.limit!==limit)throw Error();
    copies=data;
    announce(text('已保存','Saved'),'saved');
  }catch{if(revision===copyRevision)copyFailure()}
  finally{
    savingCopies=false;render();
    if(revision===copyRevision&&document.activeElement===document.body)
      (copies?copyButton:by('historyRetry')).focus({preventScroll:true});
  }
}
copyButton.onclick=()=>{
  const before=copies;
  if(!before||copyButton.disabled)return;
  const selected=()=>modes.find(el=>el.checked).value;
  const limit=()=>selected()==='limited'?Number(quota.value)*mib:before.limit;
  const effect=by('historyEffect');
  const update=()=>{
    const mode=selected(),limited=mode==='limited';
    const shrink=limited&&before.used>limit();
    by('quotaRow').hidden=!limited;
    effect.toggleAttribute('data-warning',shrink);
    effect.textContent=mode==='session'?
      text('问答仅在本次使用。已有副本停止读取，仍保留在本机，可在「清除数据」中删除。',
        'Use answers only for this session. Existing copies stay on this device but will not be read. Remove them under Clear data.'):
      mode==='forever'?
      text('Turndeck 不设容量上限，不按时间或容量删除。仍受浏览器和设备空间限制。',
        'No Turndeck limit or automatic removal by age or size. Browser and device storage limits still apply.'):
      shrink?
      text('改为 '+amount(limit())+' 将从最久未使用的问答开始删除本机副本，直到符合上限。无法撤销，ChatGPT 原对话不变。',
        'Reducing to '+amount(limit())+' permanently removes the least recently used copies until they fit. ChatGPT chats stay intact.'):
      text('达到上限时，优先清理最久未使用的问答副本。ChatGPT 原对话不变。',
        'When full, the least recently used copies are removed first. ChatGPT chats stay intact.');
    confirmButton.disabled=mode===before.mode&&limit()===before.limit;
    confirmButton.textContent=shrink?text('更改并清理','Change and remove'):text('保存','Save');
  };
  for(const el of modes){el.checked=el.value===before.mode;el.onchange=update}
  quota.querySelector('[data-current]')?.remove();
  if(![...quota.options].some(el=>Number(el.value)*mib===before.limit)){
    const current=new Option(amount(before.limit),String(before.limit/mib));
    current.dataset.current='';quota.add(current);
  }
  quota.value=String(before.limit/mib);quota.onchange=update;
  by('historyUsage').textContent=text('已保存 '+before.count+' 组问答','Saved pairs · '+before.count)+' · '+amount(before.used);
  update();
  openDialog('copies',text('已发问答','Questions and answers'),text('保存','Save'));
  confirmButton.onclick=()=>{
    const mode=selected(),bytes=limit();
    dialog.close();
    void configureCopies(before,mode,bytes);
  };
};
by('reset').onclick=()=>{
  openDialog('restore',text('恢复初始设置？','Restore defaults?'),text('恢复设置','Restore'));
  confirmButton.onclick=()=>{
    dialog.close();
    by('limitHelp').hidden=true;
    if(prefs)change(defaults);
  };
};
by('feedback').onclick=()=>{
  const field=by('issue'),caption=text('复制反馈','Copy feedback');
  field.value='';
  openDialog('report',text('反馈问题','Report a problem'),caption);
  field.focus();
  field.oninput=()=>{confirmButton.disabled=!field.value.trim();confirmButton.textContent=caption};
  confirmButton.onclick=async()=>{
    try{
      await navigator.clipboard.writeText(field.value.trim());
      if(dialog.open&&!by('report').hidden)confirmButton.textContent=text('已复制','Copied');
    }catch{
      if(dialog.open&&!by('report').hidden){field.select();confirmButton.textContent=text('请手动复制','Copy manually')}
    }
  };
};
dialog.onclose=()=>{if(!dialog.open){by('issue').value='';confirmButton.onclick=null}};

// Hidden settings tabs must not receive every draft edit as a storage event.
function onPreference(changes){
  if(retry.hidden&&(changes.split||changes.recovery||changes.readerOptions))apply();
}
function watch(){
  const event=chrome.storage?.local?.onChanged;
  if(document.hidden){event?.removeListener(onPreference);clearTimeout(pauseTimer)}
  else {
    event?.addListener(onPreference);
    checkPermission();
    if(retry.hidden)apply();
  }
}
chrome.permissions?.onAdded?.addListener(checkPermission);
chrome.permissions?.onRemoved?.addListener(checkPermission);
document.addEventListener('visibilitychange',watch);
watch();
if(document.hidden)apply();
