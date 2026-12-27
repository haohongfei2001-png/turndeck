const check=document.querySelector('input'),clear=document.querySelector('button'),statusText=document.querySelector('output');
const zh=/^zh/i.test(navigator.language);
if(!zh){
  document.documentElement.lang='en';
  document.title='Turndeck · Local recovery';
  document.querySelector('h1').textContent='Local recovery';
  document.querySelector('label').lastChild.textContent='Keep unsent drafts in this browser';
  document.querySelector('#retention').textContent='Regular chat drafts are kept for 7 days after the last edit. Turning this off clears saved drafts. New drafts stay in the current tab only. Reading positions and new reply indicators are still saved.';
  document.querySelector('h2').textContent='Clear recovery data';
  document.querySelector('#scope').textContent='Remove Turndeck drafts, reading positions and new reply indicators for all accounts in this browser profile. ChatGPT conversations and other devices are unaffected.';
  clear.textContent='Clear local data…';
  document.querySelector('#warning').textContent='Open pages keep your current input but stop saving after a change. Copy anything you need before reloading.';
}
let prefs;
async function apply(op){
  check.disabled=clear.disabled=true;
  try{
    const next=await chrome.runtime.sendMessage({op,enabled:check.checked,epoch:prefs?.epoch});
    if(!next)throw Error();
    prefs=next;
    check.checked=next.enabled;
    statusText.textContent=op==='status'?'':zh?'已完成。':'Done.';
    check.disabled=clear.disabled=false;
  }catch{
    statusText.textContent=zh?'无法核实设置，请重新加载此页。':'Unable to verify settings. Reload this page.';
  }
}
check.onchange=()=>{
  if(!check.checked&&!confirm(zh?'关闭保存并清除所有账号已保存的草稿？':'Turn off draft recovery and clear saved drafts for all accounts?')){
    check.checked=prefs.enabled;return;
  }
  void apply('retention');
};
clear.onclick=()=>{
  if(confirm(zh?'清除此浏览器中所有账号的 Turndeck 恢复数据？此操作无法撤销。':
    'Clear Turndeck recovery data for all accounts in this profile? This cannot be undone.'))void apply('clear');
};
void apply('status');
