// Only website observations and comparisons. No clicks, persistence or network.
// Match the live form and a continuous run of messages, never an array index.
namespace TurndeckPage {
  type Mark={id:string;question:string;promptId?:string;replyId?:string};
  export function history(before:Mark[],after:Mark[]){
    if(!before.length||after.length<before.length)return;
    const offset=after.findIndex(n=>n.id===before[0].id);
    const suffix=after.length-offset-before.length;
    if(offset<0||(suffix!==0&&suffix!==1))return;
    for(let i=0;i<before.length;i++){
      const a=before[i],b=after[i+offset];
      if(a.id!==b.id||a.promptId!==b.promptId||a.replyId!==b.replyId||a.question!==b.question)return;
    }
    if(suffix){
      const last=after.at(-1)!;
      if(after.slice(0,-1).some(t=>t.id===last.id||last.promptId&&last.promptId===t.promptId))return;
      if(offset&&(!last.promptId||!before.at(-1)?.promptId))return;
    }
    return {appended:suffix===1,prepended:offset>0};
  }
  export function notice(node:HTMLElement){
    const role=node.dataset.turn||node.dataset.messageRole;
    return !!role&&/^(?:notice|notification|system_notice|banner|separator|date_separator)$/.test(role)&&
      !node.querySelector('[data-user-message-bubble],[data-accepted-prompt-id],[data-chatgpt-assistant-response],form,[contenteditable=true],textarea')&&
      !node.querySelector('[data-message-author-role="user"],[data-message-author-role="assistant"]');
  }
  // An unchanged opening message is normal for a fork. A URL change and
  // even a new form are insufficient until the transcript itself changes.
  export type Binding={path:string;prompt:string;text:string;owner:string;first:WeakRef<Element>};
  export function coherent(previous:Binding|undefined,path:string,owner:string,declared:string|null,
                           first:Element,prompt:string,text:string){
    if(!previous)return true;
    if(path===previous.path)return !previous.owner||previous.owner===owner;
    if(previous.owner&&(!owner||owner===previous.owner))return false;
    if(previous.prompt!==prompt||previous.text!==text)return true;
    return !!declared&&declared===path.split('/').at(-1)&&first!==previous.first.deref()&&
      !previous.first.deref()?.isConnected;
  }
  // Treat the original editor as borrowed until the user submits. A site or
  // user edit, even back to the same text, releases our right to undo it.
  export function watchInsertion(el:HTMLElement){
    let changed=false;
    const dirty=()=>{changed=true};
    const mo=new MutationObserver(dirty);
    mo.observe(el,{subtree:true,characterData:true,childList:true});
    const events=['input','beforeinput','paste','drop','compositionstart'];
    for(const type of events)el.addEventListener(type,dirty,true);
    return ()=>{
      for(const type of events)el.removeEventListener(type,dirty,true);
      if(mo.takeRecords().length)changed=true;
      mo.disconnect();return !changed;
    };
  }
  // Observe the receiving controls, not every token in the transcript.
  export function changes(form:HTMLElement){
    let wake:(()=>void)|undefined;
    let timer=0;
    const signal=()=>{clearTimeout(timer);wake?.();wake=undefined};
    const mo=new MutationObserver(signal);
    mo.observe(form,{subtree:true,childList:true,attributes:true,attributeFilter:[
      'disabled','aria-disabled','aria-busy','data-loading','data-visually-disabled',
      'data-empty-paragraph','data-testid','aria-label','data-send-label','data-composer-submit']});
    window.addEventListener('offline',signal);
    return {
      wait:(ms:number)=>new Promise<void>(ok=>{wake=ok;timer=window.setTimeout(signal,ms)}),
      stop:()=>{signal();mo.disconnect();window.removeEventListener('offline',signal)}
    };
  }
  export const desktopFile='form[data-thread-find-composer] [data-composer-attachments][data-visible-attachments] > div > :is(span,div):has(button[aria-label]):not(:has([data-annotation-attachment]))';
  export const desktopPreview='button[aria-label][aria-keyshortcuts="Alt+Enter"]:enabled';
  export const fileSelector=desktopFile+',[data-composer-image-attachment],[data-testid^="attachment"],[data-testid="file-thumbnail"],[data-composer-attachment],'+
    '[data-composer-attachment-pill]:not([data-annotation-attachment]),[data-composer-tool-parameter],[data-composer-material]';
  export const failedFile='[aria-invalid=true],[data-status=error],[data-status=failed],[data-status=cancelled],[data-status=canceled],[data-status=rejected],[role=alert]';
  export const uploadingFile='progress,[role=progressbar],[aria-busy=true],[data-uploading=true],'+
    '[data-status=uploading],[data-status=pending],[data-status=processing],[data-status=queued],[data-loading=true]';
  // An explicit upload status overrides the presence of a filename. The
  // normal native submit button must also be enabled after all checks.
  export function removalLabel(label:string|null,name:string){
    return !!label&&label!==name&&(label.endsWith(name)||label.endsWith('“'+name+'”'));
  }
  export function uploadStatus(node:HTMLElement){
    if(hasState(node,failedFile))return 'failed';
    let waiting=hasState(node,uploadingFile);
    const preview=node.matches(desktopFile)&&node.querySelector<HTMLElement>(desktopPreview);
    let ready=!!(preview&&preview.ariaLabel&&[...node.querySelectorAll<HTMLElement>('button[aria-label]')].some(b=>
      b!==preview&&removalLabel(b.ariaLabel,preview.ariaLabel!)))||node.dataset.uploaded==='true'||!!(node.matches('[data-composer-image-attachment]')&&
      node.querySelector('img[data-composer-image-attachment-preview]'));
    for(const value of [node.dataset.uploadStatus??node.dataset.status,
      ...[...node.querySelectorAll<HTMLElement>('[data-upload-status]')].map(el=>el.dataset.uploadStatus)]){
      if(value===undefined)continue;
      if(/^(ready|done|complete|completed|uploaded|success|succeeded)$/i.test(value)){ready=true;continue}
      if(!/^(uploading|pending|processing|queued|scanning|loading)$/i.test(value))return 'failed';
      waiting=true;
    }
    return waiting?'waiting':ready?'ready':'unknown';
  }
  export const hasState=(node:HTMLElement,selector:string)=>node.matches(selector)||!!node.querySelector(selector);

  // The page, editor and action controls must all describe the same native surface.
  type El=HTMLElement;
  export const $ = <E extends El = El>(s: string, within: ParentNode = document) => within.querySelector<E>(s);
  export const all = (s: string, within: ParentNode = document) => [...within.querySelectorAll<El>(s)];
  export const shellEditor='form[data-thread-find-composer] [data-composer-markdown][contenteditable="true"]';
  // The app shell retains previous pages, including their forms and
  // duplicate ids. Never bind a new URL to the first cached conversation.
  export const pageMarker='[data-app-shell-active-page]';
  const inactivePage='[data-app-shell-active-page="false"]';
  const hiddenSurface=inactivePage+',[hidden],[aria-hidden=true],.hidden';
  export function currentElement(selector:string){
    const first=$(selector);
    if(!first||!first.closest(inactivePage))return first;
    return all(selector).find(el=>!el.closest(inactivePage))??null;
  }
  export const conversation=()=>currentElement('main[data-slot="conversation"],main#main,main');
  export const editorSelector=shellEditor+', #mobile-composer-prompt, #prompt-textarea[contenteditable=true], textarea#prompt-textarea, form[data-type="unified-composer"] [contenteditable="true"]';
  // A single definition of a live native surface. Off-screen positioning
  // and the reader's opacity are intentional; a host-hidden surface is not.
  export const visible = (el: El | null) => !!el && !!el.getClientRects().length && !el.hidden;
  export const shown=(el:El)=>!el.closest(hiddenSurface)&&visible(el)&&getComputedStyle(el).visibility==='visible';
  export const actionVisible=(el:El)=>shown(el)&&!el.closest('[inert]');
  export function editor(){
    const first=$(editorSelector);
    if(!first||actionVisible(first))return first;
    const candidates=all(editorSelector);
    // Retain a read-only view of the real composer when the site suspends
    // it, but never prefer that view over an actionable editor.
    return candidates.find(actionVisible)??candidates.find(shown)??null;
  }
  // A non-editable suggestion can still be in the editor during the
  // input event. Ignore only that widget, without touching the native DOM.
  const suggestion='[data-cumberbatch][contenteditable="false"]';
  export function withoutSuggestion(e:El){
    if(!e.matches(shellEditor)||!$(suggestion,e))return;
    const copy=e.cloneNode(true) as El;
    for(const node of all(suggestion,copy))node.remove();
    if(!$('img:not(.ProseMirror-separator),[contenteditable="false"]',copy))return copy;
  }
  export function onlySuggestion(e:El){
    if(e.children.length!==1||!e.firstElementChild?.matches('p[data-empty-paragraph="true"]'))return false;
    return withoutSuggestion(e)?.textContent==='';
  }
  export const content = (e:El) => onlySuggestion(e)?'': (e instanceof HTMLTextAreaElement ? e.value : e.innerText).replace(/\r\n/g,'\n').trim();
  export const form = (e:El) => e.closest('form') || e.closest('#thread-bottom-container') || e.parentElement!;
  // An old submit ID can survive a control changing to recording or voice mode.
  const audioControl=(b:El)=>b.matches('[data-dictation-button],[data-composer-voice-start],[data-composer-dictation],[data-start-dictation],[data-submit-dictation],[data-cancel-dictation],[data-send-dictation],[data-recording="true"]')||
    /voice|dictat|microphone|record|audio|语音|語音|听写|聽寫|麦克风|麥克風|录音|錄音/i
      .test([b.ariaLabel,b.title,b.innerText,b.dataset.testid].join(' '));
  export const otherAction=(b:HTMLButtonElement)=>audioControl(b)||/stop|停止|中止/i
    .test([b.ariaLabel,b.title,b.innerText,b.dataset.testid].join(' '));
  // Ownership is a fact, not a readiness check: a disabled native submit
  // may still be the right control while the editor is settling.
  export const ownedButton=(b:HTMLButtonElement,owner:El)=>
    b.form===(owner instanceof HTMLFormElement?owner:null)&&b.type!=='reset'&&!b.hasAttribute('formaction');
  // A stable test id alone is not an authorization to click. A second
  // live target, a conflicting label or a foreign form cancels the handoff.
  export function nativeSubmit(e:El) {
    const owner=form(e);
    const buttons=all('button[data-testid="send-button"],button[data-composer-submit],button[data-composer-primary-action],button#composer-submit-button',owner)
      .filter((b):b is HTMLButtonElement=>b instanceof HTMLButtonElement&&actionVisible(b)&&!otherAction(b));
    const b=buttons[0];
    if(buttons.length!==1||!ownedButton(b,owner))return null;
    const label=(b.ariaLabel||b.innerText||b.title||'').trim();
    const declared=b.dataset.sendLabel?.trim();
    if(declared&&label!==declared)return null;
    return /^(?:send(?: message| prompt)?|发送(?:消息|提示|提示词)?|傳送(?:訊息|提示)?|送出(?:訊息|提示)?)$/i.test(label)||
      !!declared&&label===declared ? b : null;
  }
  // Reject unrelated controls from attributes alone. Reading innerText
  // or client rects here can lay out the entire newly mounted native page.
  export const isStop = (b:El) => (b.dataset.testid === 'stop-button' || b.hasAttribute('data-stop-generating')
    || /^(stop|停止|中止)/i.test(b.ariaLabel || '') || (b.hasAttribute('data-stop-label') && b.ariaLabel===b.getAttribute('data-stop-label')))&&!audioControl(b);
  // Evidence of generation is a veto on Send. It is not sufficient
  // authority to click Stop, especially while the primary button is reused.
  function stopCandidates(e:El){
    return all('button',form(e)).filter((b):b is HTMLButtonElement=>
      b instanceof HTMLButtonElement&&isStop(b)&&shown(b));
  }
  export function generationControl(){
    const e=editor();
    return !!e&&stopCandidates(e).length>0;
  }
  export function stopButton(){
    const e=editor();
    if(!e||!soleEditor(e))return null;
    const candidates=stopCandidates(e),owner=form(e);
    if(candidates.length!==1)return null;
    const b=candidates[0];
    if(!ownedButton(b,owner)||b.matches(':disabled,[aria-disabled=true],[data-testid="send-button"]')||
       b.closest('[inert]')||nativeSubmit(e))return null;
    const labels=[b.ariaLabel,b.innerText,b.title].map(s=>s?.trim()).filter((s):s is string=>!!s);
    const stop=/^(?:stop(?: generating| streaming| response)?|停止(?:生成|回答|回覆|回复|输出|輸出)?|中止(?:生成)?)$/i;
    return labels.length&&labels.every(s=>stop.test(s)||s===b.dataset.stopLabel&&
      !/send|发送|傳送|送出|提交/i.test(s))?b:null;
  }

  // At the irreversible boundary, an ambiguous second editor vetoes a click.
  // A cached inactive page, hidden fallback or nested suggestion is not a second editor.
  export function soleEditor(e:HTMLElement){
    const scope=e.closest(pageMarker)??document;
    return !all(editorSelector,scope).some(other=>other!==e&&!e.contains(other)&&!other.contains(e)&&
      actionVisible(other));
  }
}
