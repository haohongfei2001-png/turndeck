// Native controls are discovered on the active surface at the time of use.
// Writing text never clicks a button or retries an uncertain edit.
namespace TurndeckComposer {
  type El=HTMLElement;
  const {$,all}=TurndeckPage;
  const {editor,form,visible,withoutSuggestion}=TurndeckPage;
  const {selector,inactive,promptText}=TurndeckTranscript;
  export const configSelector='button[data-composer-navigation-target="reasoning"],button[data-octane-web-search-toggle],button[data-octane-web-search-pill]:not([data-octane-web-search-placeholder]),button[data-testid="model-switcher-dropdown-button"],button[data-model-selector],button[data-reasoning-selector],button[data-tool-mode],button[aria-label="选择 ChatGPT 模型"],button[aria-label="Choose ChatGPT model"]';
  export function configControls(){
    const e=editor();
    if(!e)return [];
    const owner=form(e);
    // The native search switch lives inside a closed tools menu. Only use
    // its unique, explicitly stateful toggle, never a hidden action or clone.
    const switches=all('button[type=button][data-octane-web-search-toggle]:is([aria-pressed=true],[aria-pressed=false])',owner);
    const toggle=switches.length===1&&all('[data-octane-native-image-menu-trigger]',owner).some(visible)?switches[0]:null;
    const candidates=all(configSelector,owner);
    for(const header of document.querySelectorAll('header')){
      if(header.closest(selector)||owner.contains(header)||header.parentElement?.closest('header'))continue;
      for(const b of all(configSelector,header))if(!owner.contains(b))candidates.push(b);
    }
    if(candidates.length>1)candidates.sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
    return candidates.filter((b):b is HTMLButtonElement=>b instanceof HTMLButtonElement&&
      !b.closest('[data-app-shell-active-page="false"],#ds-sidebar')&&!b.closest(selector)&&
      (b===toggle||visible(b)&&!(toggle&&b.hasAttribute('data-octane-web-search-pill')))&&
      (owner.contains(b)||!!b.closest('header')));
  }
  export const configName=(b:HTMLButtonElement)=>b.innerText.trim()||b.dataset.modelSelector||
    b.dataset.reasoningSelector||b.dataset.toolMode||b.ariaLabel||b.title||b.textContent?.trim()||'';
  export const configState=()=>JSON.stringify(configControls().map(b=>[configName(b),b.dataset.modelSelector,
    b.dataset.reasoningSelector,b.dataset.selectedReasoningEffort,b.dataset.toolMode,b.getAttribute('aria-pressed')]));
  export function voiceButton(e:El,action:'start'|'cancel'|'submit'){
    const found=all(action==='start'?'button[data-start-dictation],button[data-dictation-button="idle"]':'button[data-'+action+'-dictation]',form(e)).filter(b=>visible(b)&&!b.closest(inactive));
    const b=found[0];
    if(found.length!==1||!(b instanceof HTMLButtonElement)||b.type!=='button'||
      b.matches('[data-send-dictation],[data-composer-submit],[data-testid="send-button"],[data-composer-primary-action],#composer-submit-button,[aria-disabled=true],:disabled')||
      ['start','cancel','submit'].some(a=>a!==action&&b.hasAttribute('data-'+a+'-dictation')))return;
    return b;
  }
  // Elapsed time cannot prove that an editor committed its model. A timer
  // can only veto the handoff. A hidden tab must not click when it wakes.
  export function afterNativeInput(){
    return new Promise<boolean>(resolve=>{
      function finish(ok:boolean){
        cancelAnimationFrame(frame);clearTimeout(timer);
        document.removeEventListener('visibilitychange',lost);
        resolve(ok);
      }
      const lost=()=>finish(false);
      const frame=requestAnimationFrame(()=>finish(!document.hidden));
      const timer=window.setTimeout(lost,2500);
      document.addEventListener('visibilitychange',lost,{once:true});
      if(document.hidden)lost();
    });
  }
  export function composerText(e:El){
    const copy=withoutSuggestion(e);
    // ProseMirror can leave a non-editable suggestion and a layout-only
    // terminal break in the empty paragraph for one transaction. Ignore
    // only that sentinel on the detached copy. A user BR still counts.
    if(copy)for(const br of all('p[data-empty-paragraph=true] > br.ProseMirror-trailingBreak:last-child',copy))br.remove();
    const value=copy?promptText(copy):e instanceof HTMLTextAreaElement?e.value:e.innerText;
    return value.replace(/\r\n?/g,'\n');
  }
  export function sameInput(e:El,text:string){
    return composerText(e)===text;
  }
  export function write(e:El,text:string,valid:()=>boolean):boolean {
      if(e instanceof HTMLTextAreaElement) {
        const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!;
        set.call(e,text);
        e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
      } else if(typeof document.execCommand!=='function'||
          text.includes('\n')&&e.matches(TurndeckPage.shellEditor)&&e.hasAttribute('data-virtualkeyboard')){
        // The signed-in shell turns inserted HTML breaks into a mix of
        // extra paragraph boundaries and BRs. Its literal paste path owns
        // line structure, including blanks and leading spaces.
        // Give a rich editor its own paste transaction. Without a positive
        // host edit we stop here. Never inject DOM text behind its model.
        if(!valid()||document.activeElement!==e)return false;
        const data=new DataTransfer();
        data.setData('text/plain',text);
        e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
        return sameInput(e,text);
      } else {
        // One editing transaction, even for long code blocks. insertText
        // turns LF into paragraphs. Escape all markup before adding only
        // explicit line breaks so blank lines and indentation survive.
        if(!text.includes('\n'))return document.execCommand('insertText',false,text);
        const escaped=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
        if(!document.execCommand('insertHTML',false,escaped.replaceAll('\n','<br>')))return false;
      }
      return true;
  }
  export const historySelector='button[data-testid="load-more-messages"],button[data-load-earlier]';
  // A scroll is never consent to submit, reset or act on a conversation.
  // A button outside the composer can still own it through its form ID.
  function safeHistoryAction(b:El|undefined):b is HTMLButtonElement {
    return b instanceof HTMLButtonElement&&!b.form&&actionable(b)&&
      !b.matches('[form],[formaction],[type]:not([type=button i]),[data-composer-submit],[data-composer-primary-action],'+
        '#composer-submit-button,[data-requires-user-action],[aria-haspopup],[data-send-label],[data-stop-label],'+
        configSelector)&&!TurndeckPage.otherAction(b)&&
      !/send|submit|delete|remove|approve|发送|提交|删除|移除|确认操作/i.test([b.ariaLabel,b.title,b.innerText].join(' '));
  }
  export function historyButton(root:El|undefined|null){
    if(!root)return null;
    const buttons=all(historySelector,root)
      .filter(el=>visible(el)&&el.closest('main')===root&&!el.closest('form,[inert],[hidden],[aria-hidden=true],'+selector)&&
        getComputedStyle(el).visibility==='visible');
    const b=buttons[0];
    if(buttons.length!==1||!safeHistoryAction(b)||b.matches('[data-testid]:not([data-testid="load-more-messages"])'))return null;
    return b;
  }
  const historyError=/^(?:(?:未能|无法)加载(?:更早|之前)的消息|加载(?:更早|之前)的消息失败|(?:failed to|could(?: not|n['’]t)|unable to) load (?:earlier|older|previous) messages)[。.]?/i;
  const retryLabel=/^(?:重试|重新尝试|retry|try again)$/i;
  // Only inspect the leading siblings on the path to the first native turn.
  // Never search a reply for an error or a retry label, even on long threads.
  // false means the host reported failure but has no single safe recovery.
  export function historyRetry(root:El|undefined|null):HTMLButtonElement|false|null {
    const first=root&&$(selector,root),host=first?.closest('[data-td-scroll]');
    if(!first||!host||host.closest('main')!==root)return null;
    let retry:HTMLButtonElement|null=null;
    for(let branch:El|null=first;branch&&branch!==host;branch=branch.parentElement){
      for(let row=branch.previousElementSibling;row;row=row.previousElementSibling){
        if(!(row instanceof HTMLElement)||!historyError.test(row.textContent?.trim().replace(/\s+/g,' ')??'')||
           row.closest(inactive)||!visible(row)||getComputedStyle(row).visibility!=='visible')continue;
        const text=row.innerText.trim().replace(/\s+/g,' '),error=historyError.exec(text);
        if(!error)continue;
        const buttons=all('button',row),b=buttons[0];
        if(retry||buttons.length!==1||!safeHistoryAction(b)||getComputedStyle(b).visibility!=='visible'||
           getComputedStyle(b).pointerEvents==='none'||b.checkVisibility?.({checkOpacity:true})===false||
           b.closest(selector+',[data-message-author-role],[data-message-role],[data-virtualized-turn],'+
             'a,header,nav,aside,dialog,[role=dialog],[role=toolbar],article,.markdown,blockquote,pre,code,'+
             'form,[contenteditable],[role=textbox],[data-composer],[data-app-shell-active-page=false],'+
             '[inert],[hidden],[aria-hidden=true],[aria-disabled=true],[aria-busy=true],[data-rate-limited=true]')||
           $('a,input,textarea,select,[role=button]:not(button),[contenteditable]',row)||
           b.matches('[aria-labelledby],[aria-controls],[role]:not([role=button]),[popovertarget],[commandfor],'+
             '[data-testid]:not([data-testid="retry-load-earlier-messages"])'))return false;
        const label=b.innerText.trim();
        if(text.slice(error[0].length).trim()!==label||!retryLabel.test(label||b.ariaLabel||'')||
           [b.ariaLabel,b.title].some(s=>s&&!retryLabel.test(s.trim())))return false;
        retry=b;
      }
    }
    return retry;
  }
  export function actionable(b:HTMLButtonElement){
    return !TurndeckPage.isStop(b)&&visible(b)&&
      !b.matches(':disabled,[aria-disabled=true],[data-visually-disabled=true],[aria-busy=true],[data-loading=true]');
  }
}
