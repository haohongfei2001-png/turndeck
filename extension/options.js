const check=document.querySelector('input'),clear=document.querySelector('button'),statusText=document.querySelector('output');
const zh=/^zh/i.test(navigator.language);
if(!zh){
  document.documentElement.lang='en';
  document.title='Turndeck · Local recovery';
  document.querySelector('h1').textContent='Local recovery';
  document.querySelector('label').lastChild.textContent='Keep unsent drafts in this browser';
  document.querySelector('#retention').textContent='Drafts in regular chats are kept for 7 days after the last edit.';
  document.querySelector('#policy').textContent='When this is off, new and edited drafts are lost when you reload or close the page. Editing a saved draft removes its old copy. Unchanged drafts keep their original expiry dates. Turning this back on saves only new drafts.';
  document.querySelector('h2').textContent='Clear recovery data';
  document.querySelector('#scope').textContent='Remove Turndeck drafts, reading positions and new reply indicators for all accounts in this browser profile. ChatGPT conversations and other devices are unaffected.';
  clear.textContent='Clear local data…';
  document.querySelector('#warning').textContent='After clearing, open pages keep your input but stop saving. Copy anything you need before reloading.';
}
let prefs;
async function apply(op){
  // Native disabled controls lose focus. Preserve keyboard navigation across a quick acknowledgement.
  let focus=document.querySelector(':focus-visible');
  const release=()=>{focus=null};
  addEventListener('pointerdown',release,true);
  addEventListener('keydown',release,true);
  check.disabled=clear.disabled=true;
  statusText.textContent='';
  try{
    const next=await chrome.runtime.sendMessage({op,enabled:check.checked,epoch:prefs?.epoch});
    if(!next)throw Error();
    prefs=next;
    check.checked=next.enabled;
    document.documentElement.setAttribute('data-ready','');
    if(op==='clear')statusText.textContent=zh?'已清除恢复数据。':'Recovery data cleared.';
    check.disabled=clear.disabled=false;
    if((focus===check||focus===clear)&&document.activeElement===document.body&&document.hasFocus())
      focus.focus({preventScroll:true});
  }catch{
    document.documentElement.removeAttribute('data-ready');
    statusText.setAttribute('data-error','');
    statusText.textContent=zh?'无法核实设置，请重新加载此页。':'Unable to verify settings. Reload this page.';
  }finally{
    removeEventListener('pointerdown',release,true);
    removeEventListener('keydown',release,true);
  }
}
check.onchange=()=>void apply('retention');
clear.onclick=()=>{
  if(confirm(zh?'清除此浏览器中所有账号的 Turndeck 恢复数据？此操作无法撤销。':
    'Clear Turndeck recovery data for all accounts in this profile? This cannot be undone.'))void apply('clear');
};
void apply('status');
