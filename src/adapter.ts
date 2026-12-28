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
}
