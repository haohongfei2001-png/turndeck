'use strict';
const $=selector=>document.querySelector(selector);
const all=selector=>[...document.querySelectorAll(selector)];
const zh=/^zh/i.test(navigator.language);
const t=(cn,en)=>zh?cn:en;
document.documentElement.lang=t('zh-CN','en');
function label(node,title,name=title){
  node.title=title;
  node.setAttribute('aria-label',name);
}
function icon(name){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  const use=document.createElementNS(ns,'use');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  use.setAttribute('href','#i-'+name);
  svg.append(use);
  return svg;
}
function element(tag,cls,text){
  const node=document.createElement(tag);
  node.className=cls;
  if(text)node.textContent=text;
  return node;
}
for(const node of all('[data-icon]'))node.append(icon(node.dataset.icon));
if(!zh)for(const node of all('[data-en]'))node.textContent=node.dataset.en;
const next=$('#next'),settings=$('#settings'),more=$('#more'),list=$('#activity');
let privateWindow=!!chrome.extension?.inIncognitoContext;
const retry=t('重新检查','Check again');
label(settings,t('设置','Settings'));
label($('#groupBack'),t('返回对话动态','Back to conversations'));
label($('#menuBack'),t('返回','Back'));
label($('#cancel'),t('取消清除','Cancel'));
label($('#restore'),t('恢复默认阅读设置','Restore default reading settings'));
label($('#smaller'),t('减小字号','Decrease text size'));
label($('#larger'),t('增大字号','Increase text size'));
$('#controls').setAttribute('aria-label',t('仅调整当前对话的阅读方式','Reading settings for this chat only'));

const screens={
  checking:[t('正在连接…','Connecting…')],
  disconnected:[t('在 ChatGPT 里按问题阅读','Read by question in ChatGPT'),
    t('已打开 ChatGPT？安装或更新后，请先另存未发内容，再刷新原页面。','Already there? After installing or updating, copy unsent text before refreshing the chat.'),
    t('打开 ChatGPT','Open ChatGPT')],
  start:[t('先写下第一问','Start with a question'),
    t('照常在 ChatGPT 提问，或从侧栏打开已有对话。','Ask in ChatGPT or open an existing conversation.')],
  ready:['','',t('进入分栏','Open split view')],
  split:['','',t('返回原对话','Return to chat')],
  busy:[t('请先完成当前操作','Finish the current action'),
    t('听写、发送或切换草稿组结束后，再切换视图。','Switch views after dictation, sending or draft recovery finishes.')],
  blocked:[t('请先回到对话','Return to the chat'),
    t('关闭网页上打开的菜单或对话框，再试一次。','Close any open navigation or dialog in ChatGPT and try again.')],
  unavailable:[t('此页暂时无法分栏','Split view unavailable'),
    t('打开有问答的对话，等页面加载完成。若窗口较小，试着放宽窗口。','Open a conversation and let it finish loading. Try widening a small window.'),retry],
  changed:[t('页面状态已变化','The page has changed'),
    t('重新检查当前对话，再继续操作。','Check the current chat again before continuing.'),retry],
  clearUnknown:[t('无法确认是否已清除','Clear not confirmed'),
    t('重新检查只读取当前对话的状态，不会再次清除。','Checking this chat again will not repeat the clear.'),retry],
  failure:[t('暂时无法确认状态','Status unavailable'),
    t('可以重新检查当前页，或从扩展管理页进入设置。','Check this tab again or open settings from your extensions manager.'),retry]
};
let prefs={mode:'single',width:'standard',scale:100,pauseUntil:0};
let tasks=[],back='',order=[],group=null,pane='main',permission=false;
let snapshot={state:'checking'},revision=0,localBusy=false;
let noticeTimer,scopeTimer;
function notice(text,error=false){
  clearTimeout(noticeTimer);
  $('#message span').textContent=text;
  $('#message').classList.toggle('error',error);
  $('#retry').hidden=!error;
  $('#message').hidden=!text;
  if(text&&!error)noticeTimer=setTimeout(()=>notice(''),2600);
}
function scope(text){
  clearTimeout(scopeTimer);
  $('#scope').textContent=text;
  scopeTimer=setTimeout(()=>$('#scope').textContent='',2200);
}
async function bounded(promise,ms=1800){
  let timer;
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('No response')),ms);
    })]);
  }finally{clearTimeout(timer)}
}
const tab=async()=>(await chrome.tabs.query({currentWindow:true,active:true}))[0];
const tell=(id,data)=>chrome.tabs.sendMessage(id,{op:'toolbar',...data},{frameId:0});
const message=data=>bounded(chrome.runtime.sendMessage(data));
const paused=()=>prefs.pauseUntil===-1||prefs.pauseUntil>Date.now();
const local=()=>['split','ready'].includes(snapshot.state);
const value=key=>snapshot[key]??prefs[key];

function show(answer){
  snapshot=answer;
  const {state,draftCount}=snapshot;
  const [title,description,action]=screens[state];
  $('h1').textContent=title;
  $('#screen p').textContent=description||'';
  $('#screen p').hidden=!description;
  $('#controls').hidden=state!=='split';
  next.replaceChildren();
  if(state==='split')next.append(icon('back'));
  if(state==='ready')next.append(icon('split'));
  next.append(state==='ready'&&draftCount>0?
    t('回到分栏 · '+draftCount+' 份未发','Resume split view · '+draftCount+(draftCount===1?' draft':' drafts')):action||'');
  next.disabled=false;
  if(!local()&&group===null)pane='main';
  $('main').setAttribute('aria-busy',String(state==='checking'));
  renderControls();
  layout();
  document.body.dataset.state=state;
}
function renderControls(){
  if(!local())return;
  for(const radio of all('#controls input'))radio.checked=radio.value===value(radio.name);
  $('#widthRow').hidden=snapshot.canWide===false;
  const size=value('scale');
  $('#smaller').disabled=size<=80;
  $('#larger').disabled=size>=150;
  $('#percent').textContent=size+'%';
  label($('#percent'),t('恢复默认字号 ','Reset text size to ')+prefs.scale+'%',size+'%, '+t('恢复默认字号 ','Reset to ')+prefs.scale+'%');
  $('#noStore').checked=!!snapshot.noStore;
}
function layout(){
  const detail=group!==null;
  const web=snapshot.state==='disconnected'&&(tasks.length||back);
  const quiet=paused();
  const save=local()&&snapshot.canSave;
  const batch=freshTasks();
  const canMark=batch.length>1&&(detail||new Set(batch.map(x=>x.channel)).size>1);
  const canMore=!privateWindow&&(save||canMark||(!quiet&&(local()||tasks.length)));
  if(pane==='menu'&&!canMore)pane='main';
  const confirm=pane==='confirm';
  $('#home').hidden=detail||confirm;
  $('#detail').hidden=!detail;
  list.hidden=confirm||!list.childElementCount;
  $('#feedback').hidden=confirm||!undoIds.length;
  const readAll=$('#readAll');
  readAll.hidden=!canMark;
  const head=detail?$('#detail'):$('#menu header');
  if(readAll.parentNode!==head)head.append(readAll);
  label(readAll,detail?t('此对话的新回答标为已读','Mark new answers in this chat as read'):
    t('所有对话的新回答标为已读','Mark new answers across all chats as read'));
  $('main').hidden=detail||pane!=='main';
  $('#menu').hidden=detail||pane!=='menu';
  $('#confirm').hidden=detail||pane!=='confirm';
  $('#menu strong').textContent=quiet?t('更多选项','More options'):t('暂停提醒','Pause alerts');
  $('#quiet').hidden=quiet;
  $('#privacy').hidden=!save;
  $('#return').hidden=detail||pane!=='main'||!back;
  $('#return bdi').textContent=back;
  $('#screen').hidden=!!web||!screens[snapshot.state][0];
  next.hidden=!!web||!screens[snapshot.state][2];
  $('#restore').hidden=snapshot.state!=='split'||!snapshot.custom;
  more.hidden=!canMore;
  const privateMode=local()&&snapshot.noStore;
  more.classList.toggle('text',next.hidden);
  const moreLabel=next.hidden&&!save&&!canMark?t('暂停提醒','Pause alerts'):t('更多选项','More options');
  label(more,privateMode?t('更多选项 · 此对话已暂停保存','More options · Saving paused in this chat'):moreLabel);
  if(next.hidden)more.replaceChildren(moreLabel,icon('next'));
  else more.replaceChildren(icon(privateMode?'private':'more'));
  const pageOnly=!permission&&tasks.some(x=>x.state==='running'&&(x.ring??prefs.autoNotify));
  document.body.toggleAttribute('data-quiet',quiet);
  $('#availability').hidden=confirm||!quiet&&!pageOnly;
  $('#resumeAlerts').hidden=!quiet;
  $('#permissionFix').hidden=quiet;
  const minutes=Math.max(1,Math.ceil((prefs.pauseUntil-Date.now())/60000));
  $('#availability span').textContent=!quiet?t('仅在对话页内提醒','In-chat alerts only'):
    prefs.pauseUntil===-1?t('提醒已暂停','Alerts paused'):t(minutes+' 分钟后恢复','Resumes in '+minutes+' min');
}

// A timeout never authorizes replay. Only inspect issues a new tab token.
async function inspect(){
  const current=++revision;
  const restore=document.activeElement===next;
  show({state:'checking'});
  try{
    const active=await bounded(tab());
    if(current!==revision)return;
    const id=active?.id;
    if(!Number.isInteger(id))return show({state:'failure'});
    privateWindow||=!!active.incognito;
    if(!privateWindow&&!port&&chrome.runtime.connect)watchActivity();
    const answer=await bounded(tell(id,{}).catch(()=>null),900);
    if(current!==revision)return;
    show(answer&&Object.hasOwn(screens,answer.state)?{...answer,id}:{state:'disconnected',id});
  }catch{if(current===revision)show({state:'failure'})}
  finally{
    if(current===revision&&restore&&!next.hidden&&document.activeElement===document.body)next.focus();
  }
}
async function change(patch){
  if(localBusy||settings.disabled)return renderControls();
  const {state,id,token}=snapshot;
  if(!local()&&(patch||state!=='disconnected'))return;
  const current=++revision;
  const focus=document.activeElement;
  localBusy=true;
  next.disabled=true;
  $('main').setAttribute('aria-busy','true');
  try{
    const active=await bounded(tab());
    if(current!==revision)return;
    if(active?.id!==id)return show({state:'changed'});
    if(state==='disconnected')await bounded(chrome.tabs.create({url:'https://chatgpt.com/'}));
    else{
      const result=await bounded(tell(id,{from:state,token,...(patch?{patch}:{})}));
      if(current!==revision)return;
      if(!result?.changed)return show({state:patch?.clear?'clearUnknown':'changed'});
      if(patch){
        const updated=await bounded(tell(id,{}));
        if(current!==revision)return;
        if(updated?.state!==state||!updated.token)return show({state:'changed'});
        if(patch.clear)pane='menu';
        show({...updated,id});
        if(patch.clear){
          notice(t('已清除所选本机记录','Selected local copies cleared'));
          (snapshot.canSave?$('#eraseChat'):$('#menuBack')).focus();
        }else if('noStore' in patch)notice(patch.noStore?t('已暂停保存此对话','Saving paused for this chat'):t('已恢复默认保存设置','Default saving settings restored'));
        else scope(patch.reset?t('已恢复默认','Reset'):t('仅此对话','This chat'));
        return;
      }
    }
    if(current===revision)window.close();
  }catch{if(current===revision)show({state:patch?.clear?'clearUnknown':'failure'})}
  finally{
    localBusy=false;
    if(current===revision&&document.activeElement===document.body){
      if(patch&&snapshot.state==='split'&&!$('#controls').hidden)$('#percent').focus();
      else if(!next.hidden&&!next.disabled)next.focus();
      else if(focus?.isConnected)focus.focus();
    }
  }
}
next.onclick=()=>local()||snapshot.state==='disconnected'?change():inspect();
settings.onclick=async()=>{
  const current=++revision;
  next.disabled=settings.disabled=true;
  try{await bounded(chrome.runtime.openOptionsPage());window.close()}
  catch{if(current===revision)show({state:'failure'})}
  finally{settings.disabled=false}
};
$('#controls').onchange=e=>change({[e.target.name]:e.target.value});
$('#smaller').onclick=()=>change({scale:Math.max(80,value('scale')-10)});
$('#larger').onclick=()=>change({scale:Math.min(150,value('scale')+10)});
$('#percent').onclick=()=>change({scale:prefs.scale});
$('#restore').onclick=()=>change({reset:true});
$('#noStore').onchange=e=>change({noStore:e.target.checked});
more.onclick=()=>{pane='menu';layout();$('#menuBack').focus()};
$('#menuBack').onclick=()=>{pane='main';layout();more.focus()};
$('#eraseChat').onclick=()=>{
  if(localBusy||!local()||!snapshot.canSave||privateWindow)return;
  notice('');
  const history=snapshot.canSaveHistory===true;
  $('#historyChoice').hidden=!history;
  for(const check of all('#confirm input')){
    check.checked=false;
    check.disabled=check.value==='history'&&!history;
  }
  $('#cancel').disabled=false;
  $('#clear').disabled=true;
  pane='confirm';layout();$('#cancel').focus();
};
$('#cancel').onclick=()=>{pane='menu';layout();$('#eraseChat').focus()};
$('#confirm').onchange=()=>$('#clear').disabled=!$('#confirm input:enabled:checked');
$('#clear').onclick=()=>{
  const selected=all('#confirm input:enabled:checked').map(check=>check.value);
  if(!selected.length||localBusy||pane!=='confirm')return;
  for(const control of all('#confirm input,#confirm button'))control.disabled=true;
  // "all" predates answer storage and still means drafts plus position.
  const previous=selected.filter(value=>value!=='history');
  const clear=previous.length===2?'all':previous[0]||'history';
  change(previous.length&&selected.includes('history')?{clear,includeHistory:true}:{clear});
};

// Keep conversations in place as replies finish. The detail view uses question order.
const states={
  ask:t('待确认','Needs input'),failed:t('已中断','Interrupted'),lost:t('未连接','Offline'),
  running:t('回答中','Answering'),done:t('新回答','New answer'),later:t('稍后再读','Saved for later')
};
const rank=task=>Object.keys(states).indexOf(kind(task));
const kind=task=>task.state==='done'&&task.deferred?'later':task.state;
const ordinal=task=>t('第 '+task.ordinal+' 问','Q'+task.ordinal);
const title=task=>task.title||t('无标题对话','Untitled chat');
const freshTasks=()=>tasks.filter(task=>task.state==='done'&&!task.deferred&&(group===null||task.channel===group));
function elapsed(started){
  if(!started)return '';
  const n=Math.floor((Date.now()-started)/60000);
  return n>=600?Math.floor(n/60)+t(' 小时',' hr'):n>0?n+t(' 分钟',' min'):'';
}
function summary(rows){
  const counts=new Map();
  for(const row of rows)counts.set(kind(row),(counts.get(kind(row))||0)+1);
  const unread=counts.get('done');
  const unreadText=unread?t(unread+' 条未读',unread+' unread'):'';
  const full=[...counts].map(([state,n])=>{
    if(state==='done')return unreadText;
    if(state==='later')return t(n+' 条稍后读',n+' saved');
    return n===1?states[state]:t(n+' 条'+states[state],n+' '+states[state].toLowerCase());
  });
  const first=kind(rows[0]);
  const short=full.length===1?full[0]:rank(rows[0])<3?
    t(states[first]+' · '+rows.length+' 条',states[first]+' · '+rows.length):
    unreadText||t(rows.length+' 条动态',rows.length+' updates');
  return {short,full:full.join(' · ')};
}
function row(rows,duplicate=false){
  const task=rows[0],type=kind(task),detail=group!==null;
  const holder=element('div','event '+type);
  const button=element('button','task');
  const waiting=type==='running'?elapsed(task.started):'';
  const info=[ordinal(task),states[type],waiting].filter(Boolean).join(' · ');
  const caption=detail?task.question||ordinal(task):title(task);
  const labelText=type==='running'?waiting:['done','later'].includes(type)?'':states[type];
  const status=element('span','status',labelText);
  const text=element('span','caption',caption);
  text.dir='auto';
  button.append(icon(type));
  if(duplicate&&task.question)button.append(element('span','meta',ordinal(task)));
  button.append(text,status);
  holder.append(button);
  const action=element('button','action');
  const context=title(task)+' · '+ordinal(task);
  if(rows.length>1){
    const counts=summary(rows);
    status.textContent=counts.short;
    button.append(icon('next'));
    button.dataset.group=task.channel;
    label(button,caption+' · '+counts.full);
    return holder;
  }
  button.dataset.uid=task.uid;
  label(button,[info,task.question].filter(Boolean).join(' · '),caption+' · '+info);
  if(type==='running'){
    const on=task.ring??prefs.autoNotify;
    const name=on?t('取消本次提醒','Cancel alert for this answer'):t('本次回答完成后提醒我','Alert me when this answer is ready');
    label(action,name+(paused()?t('（提醒已暂停）',' (paused)'):''),name+' · '+context);
    action.setAttribute('aria-pressed',String(!!on));
    action.dataset.ring=task.uid;
    action.append(icon('bell'));
  }else if(task.state==='done'){
    const name=t('标为已读','Mark as read');
    label(action,name,name+' · '+context);
    action.dataset.seen=task.uid;
    action.append(icon('seen'));
  }else if(type==='lost'){
    label(action,retry,retry+' · '+context);
    action.dataset.recheck=task.uid;
    action.append(icon('reset'));
  }else return holder;
  holder.append(action);
  return holder;
}
function renderTasks(){
  const old=document.activeElement;
  const previous=old.closest('.event')?.querySelector('[data-uid]')?.dataset.uid;
  const key=Object.keys(old.dataset)[0];
  const waiting=new Set(all('[data-ring]').map(x=>x.dataset.ring));
  const scroll=list.scrollTop;
  const groups=new Map();
  for(const task of tasks){
    if(!groups.has(task.channel))groups.set(task.channel,[]);
    groups.get(task.channel).push(task);
  }
  const rows=[];
  if(group===null){
    for(const items of groups.values())items.sort((a,b)=>rank(a)-rank(b)||b.ordinal-a.ordinal);
    const sorted=[...groups.values()].sort(([a],[b])=>rank(a)-rank(b)||b.stamp-a.stamp);
    for(const [task] of sorted)if(!order.includes(task.channel))order.push(task.channel);
    for(const id of order)if(groups.has(id))rows.push(row(groups.get(id)));
  }else{
    const items=groups.get(group)||[];
    if(items.length)$('#topic').textContent=title(items[0]);
    for(const task of items.sort((a,b)=>b.ordinal-a.ordinal)){
      rows.push(row([task],items.some(other=>other!==task&&other.question===task.question)));
    }
    if(!items.length)rows.push(element('p','empty',t('没有待看的回答','No pending answers')));
  }
  list.setAttribute('aria-label',group===null?t('对话动态','Conversations'):t('逐条回答','Answers'));
  list.replaceChildren(...rows);
  layout();
  list.scrollTop=scroll;
  for(const b of all('[data-uid]'))if(waiting.has(b.dataset.uid)&&!b.closest('.running'))b.firstChild.classList.add('arrived');
  if(!old.isConnected||old.hidden){
    const buttons=all('#activity button');
    const replacement=buttons.find(b=>key&&b.dataset[key]===old.dataset[key])||
      buttons.find(b=>previous&&b.dataset.uid===previous);
    (replacement||buttons[0]||(group===null?settings:$('#groupBack'))).focus({preventScroll:true});
  }
}
let homeScroll=0;
function backToList(){
  const id=group;
  group=null;
  renderTasks();
  list.scrollTop=homeScroll;
  (all('[data-group]').find(b=>b.dataset.group===id)||
    all('[data-uid]').find(b=>tasks.some(x=>x.channel===id&&x.uid===b.dataset.uid))||settings).focus({preventScroll:true});
}
$('#groupBack').onclick=backToList;
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  if(group!==null)backToList();
  else if(pane==='confirm')$('#cancel').click();
  else if(pane==='menu')$('#menuBack').click();
  else return window.close();
  event.preventDefault();
});

let undoIds=[],undoTimer;
function undoFeedback(ids){
  clearTimeout(undoTimer);
  const focused=document.activeElement===$('#undoRead');
  undoIds=ids;
  $('#feedback').hidden=!ids.length;
  if(!ids.length){
    if(focused)($('#activity button')||(group===null?settings:$('#groupBack'))).focus();
    return;
  }
  $('#feedback span').textContent=t(ids.length+' 条回答已标为已读',ids.length+' marked as read');
  $('#undoRead').focus({preventScroll:true});
  undoTimer=setTimeout(()=>undoFeedback([]),5500);
}
const notificationPermission={permissions:['notifications']};
async function desktopEnabled(){
  try{
    return await chrome.permissions.contains(notificationPermission)&&
      await chrome.notifications.getPermissionLevel()==='granted';
  }catch{return false}
}
async function requestAlerts(){
  try{await chrome.permissions.request(notificationPermission)}catch{/* Recheck below. */}
  permission=await desktopEnabled();
  layout();
  notice(permission?t('已开启桌面通知','Desktop alerts enabled'):t('请检查浏览器和系统通知权限','Check browser and system notification permissions.'));
}
$('#permissionFix').onclick=requestAlerts;

// Ignore refreshes started before a mutation. Signals received during the write
// are coalesced into one fresh read, without invalidating the active tab token.
let generation=0,writing=false,pending=false,port;
const activity=(action,params={})=>message({op:'activity',action,...params});
function update(result){
  if(!result?.ok||!Array.isArray(result.tasks))throw Error('Activity unavailable');
  back=result.back||'';
  tasks=result.tasks;
  renderTasks();
}
async function refresh(){
  if(writing){pending=true;return}
  const current=++generation;
  try{
    const [result,status,allowed]=await Promise.all([
      activity('list'),message({op:'status'}),
      bounded(desktopEnabled(),900).catch(()=>false)
    ]);
    if(generation!==current)return;
    permission=!!allowed;
    if(status)prefs={...prefs,...status};
    update(result);
    renderControls();
    if(!$('#retry').hidden)notice('');
  }catch{
    if(generation===current){
      tasks=[];back='';group=null;
      undoFeedback([]);renderTasks();
      notice(t('暂时无法读取对话动态','Conversation updates unavailable'),true);
    }
  }
}
async function act(action,params={}){
  if(writing)return;
  writing=true;
  ++generation;
  notice('');
  try{
    if(action==='pause'){
      const result=await message({op:'preferences',patch:params});
      if(result?.pauseUntil!==params.pauseUntil)throw Error('Pause failed');
      prefs={...prefs,...result};
      pane='main';
      renderTasks();
      (paused()?$('#resumeAlerts'):more.hidden?settings:more).focus();
      return;
    }
    const result=await activity(action,params);
    if(result?.ok&&(action==='open'||action==='return'))return window.close();
    if(action==='seen'&&pane==='menu')pane='main';
    if(action==='recheck'&&(!result?.ok||result.tasks?.some(x=>x.uid===params.uid&&x.state==='lost'))){
      notice(t('仍无法连接，请检查对话标签页','Still offline. Check the chat tab.'));
      return;
    }
    update(result);
    if(action==='seen')undoFeedback(params.ids);
    if(action==='undo')undoFeedback([]);
  }catch{
    notice(action==='open'||action==='return'?t('无法定位原对话，请检查标签页','Chat unavailable. Check its tab.'):
      t('未能确认操作结果，请重新检查','Could not confirm the change. Check again.'),true);
  }finally{
    writing=false;
    if(pending){pending=false;void refresh()}
  }
}
list.onclick=e=>{
  const button=e.target.closest('button');
  if(!button||writing)return;
  const data=button.dataset;
  if(data.group!==undefined){
    group=data.group;
    homeScroll=list.scrollTop;
    pane='main';
    renderTasks();
    list.scrollTop=0;
    $('#groupBack').focus();
  }else if(data.ring){
    const ring=button.getAttribute('aria-pressed')!=='true';
    void act('ring',{uid:data.ring,ring});
  }else if(data.seen)void act('seen',{ids:[data.seen]});
  else if(data.recheck)void act('recheck',{uid:data.recheck});
  else if(data.uid)void act(button.closest('.lost')?'recheck':'open',{uid:data.uid});
};
$('#readAll').onclick=()=>act('seen',{ids:freshTasks().map(x=>x.uid)});
$('#undoRead').onclick=()=>act('undo',{ids:undoIds});
$('#return').onclick=()=>act('return');
$('#resumeAlerts').onclick=()=>act('pause',{pauseUntil:0});
for(const b of all('[data-time]'))b.onclick=()=>{
  const minutes=Number(b.dataset.time);
  void act('pause',{pauseUntil:minutes===-1?-1:Date.now()+minutes*60000});
};
$('#retry').onclick=refresh;
function watchActivity(){
  port=chrome.runtime.connect({name:'activity-popup'});
  port.onMessage.addListener(refresh);
  void refresh();
  setInterval(()=>{
    if(tasks.some(x=>x.state==='running'))renderTasks();
    else layout();
  },30000);
}
void inspect();
