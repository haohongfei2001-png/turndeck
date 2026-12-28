'use strict';
const by=selector=>document.querySelector(selector);
const zh=/^zh/i.test(navigator.language);
const t=(cn,en)=>zh?cn:en;
document.documentElement.lang=t('zh-CN','en');
by('#settings span').textContent=t('设置','Settings');
const next=by('#next');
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
    t('打开有问答的对话，等页面加载完成。若窗口较小，试着放宽窗口。','Open a conversation and let it finish loading. Try widening a small window.')],
  changed:[t('页面状态已变化','The page has changed'),t('请确认当前对话后重试。','Check the current conversation before trying again.')],
  failure:[t('未能完成操作','Couldn’t complete the action'),t('请重新打开扩展，或从浏览器的扩展管理页进入设置。','Reopen Turndeck or use the browser’s extension manager to open settings.')]
};
let revision=0;
function show(state){
  const [title,description,action]=screens[state];
  by('h1').textContent=title;
  by('p').textContent=description;
  next.textContent=action||'';
  next.hidden=!action;
  next.disabled=false;
  document.body.dataset.state=state;
}
const tab=async()=>(await chrome.tabs.query({currentWindow:true,active:true}))[0]?.id;
const tell=(id,data)=>chrome.tabs.sendMessage(id,{op:'toolbar',...data},{frameId:0});
async function inspect(){
  const current=++revision;
  show('checking');
  const id=await tab();
  let timer,answer;
  try{
    answer=await Promise.race([tell(id,{}),new Promise(resolve=>{timer=setTimeout(resolve,900)})]);
  }catch{/* No content script. Never request access to the tab URL. */}
  finally{clearTimeout(timer)}
  if(current!==revision)return;
  const state=answer&&Object.hasOwn(screens,answer.state)?answer.state:'disconnected';
  show(state);
  next.onclick=async()=>{
    next.disabled=true;
    try{
      if(await tab()!==id)return show('changed');
      if(state==='disconnected')await chrome.tabs.create({url:'https://chatgpt.com/'});
      else if(!(await tell(id,{from:state,token:answer.token}))?.changed)return show('changed');
      window.close();
    }catch{show('failure')}
  };
}
by('#settings').onclick=async()=>{
  revision++;
  try{await chrome.runtime.openOptionsPage();window.close()}
  catch{show('failure')}
};
inspect().catch(()=>show('failure'));
