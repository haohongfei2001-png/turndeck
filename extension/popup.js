'use strict';
const by=selector=>document.querySelector(selector);
const zh=/^zh/i.test(navigator.language);
const t=(cn,en)=>zh?cn:en;
document.documentElement.lang=t('zh-CN','en');
by('#settings span').textContent=t('设置','Settings');
const next=by('#next');
const retry=t('重新检查','Check again');
const screens={
  checking:[t('正在连接…','Connecting…'),''],
  disconnected:[t('在 ChatGPT 里按问题阅读','Read by question in ChatGPT'),
    t('已打开 ChatGPT？安装或更新后，请先另存未发内容，再刷新原页面。','Already there? After installing or updating, copy unsent text before refreshing the chat.'),
    t('打开 ChatGPT','Open ChatGPT')],
  start:[t('先写下第一问','Start with a question'),
    t('照常在 ChatGPT 提问，或从侧栏打开已有对话。随后点「按问题阅读」进入分栏。','Ask in ChatGPT or open an existing conversation. Then choose “Read by question” to split the view.')],
  ready:[t('按问题阅读','Read by question'),
    t('选一问，只看对应的回答。想到下一问，可以先写在草稿里。','Focus on one answer and draft your next question as you read.'),
    t('进入分栏','Open split view')],
  split:[t('正在分栏阅读','Split view is on'),
    t('切回原对话后，草稿仍留在本页。再次进入分栏就能继续写。','Drafts stay on this page when you switch back. Reopen split view to continue writing.'),
    t('返回原对话','Return to conversation')],
  busy:[t('请先完成当前操作','Finish the current action'),
    t('听写、发送或切换草稿组结束后，再切换视图。','Switch views after dictation, sending or draft recovery finishes.')],
  blocked:[t('请先回到对话','Return to the chat'),
    t('关闭网页上打开的菜单或对话框，再试一次。','Close any open navigation or dialog in ChatGPT and try again.')],
  unavailable:[t('此页暂时无法分栏','Split view unavailable'),
    t('打开有问答的对话，等页面加载完成。若窗口较小，试着放宽窗口。','Open a conversation and let it finish loading. Try widening a small window.'),retry],
  changed:[t('页面状态已变化','The page has changed'),t('重新检查当前对话，再选择要打开的视图。','Check the current chat before choosing a view.'),retry],
  failure:[t('暂时无法确认状态','Status unavailable'),t('可以重新检查当前页，或从扩展管理页进入设置。','Check this tab again or open settings from your extensions manager.'),retry]
};
let revision=0;
function show(state){
  const [title,description,action]=screens[state];
  by('h1').textContent=title;
  by('p').textContent=description;
  next.textContent=action||'';
  next.hidden=!action;
  next.disabled=false;
  next.onclick=state==='changed'||state==='failure'||state==='unavailable'?inspect:null;
  document.querySelector('main').setAttribute('aria-busy',String(state==='checking'));
  document.body.dataset.state=state;
}
const tab=async()=>(await chrome.tabs.query({currentWindow:true,active:true}))[0]?.id;
const tell=(id,data)=>chrome.tabs.sendMessage(id,{op:'toolbar',...data},{frameId:0});
// Bound each browser call. A timeout is not a missing receiver, and
// retrying must only read state, never replay a click on a different page.
async function bounded(promise,ms=1800){
  let timer;
  try{
    return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('No response')),ms);
    })]);
  }finally{clearTimeout(timer)}
}
async function inspect(){
  const current=++revision;
  const restore=document.activeElement===next;
  show('checking');
  try{
    const id=await bounded(tab());
    if(current!==revision)return;
    if(!Number.isInteger(id))return show('failure');
    const answer=await bounded(tell(id,{}).catch(()=>null),900);
    if(current!==revision)return;
    const state=answer&&Object.hasOwn(screens,answer.state)?answer.state:'disconnected';
    show(state);
    if(next.hidden||state==='changed'||state==='failure'||state==='unavailable')return;
    next.onclick=async()=>{
      if(current!==revision||next.disabled)return;
      next.disabled=true;
      try{
        const active=await bounded(tab());
        if(current!==revision)return;
        if(active!==id)return show('changed');
        if(state==='disconnected')await bounded(chrome.tabs.create({url:'https://chatgpt.com/'}));
        else {
          const result=await bounded(tell(id,{from:state,token:answer.token}));
          if(current!==revision)return;
          if(!result?.changed)return show('changed');
        }
        if(current===revision)window.close();
      }catch{if(current===revision)show('failure')}
      finally{
        if(current===revision&&!next.disabled&&document.activeElement===document.body)next.focus();
      }
    };
  }catch{if(current===revision)show('failure')}
  finally{
    if(current===revision&&restore&&!next.hidden&&document.activeElement===document.body)next.focus();
  }
}
const settings=by('#settings');
settings.onclick=async()=>{
  const current=++revision;
  next.disabled=settings.disabled=true;
  try{await bounded(chrome.runtime.openOptionsPage());window.close()}
  catch{if(current===revision)show('failure')}
  finally{settings.disabled=false}
};
void inspect();
