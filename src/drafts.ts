// Each editor owns its history. Storage and delivery each get a different
// projection. Neither may infer ownership from a row index or active field.
namespace TurndeckDrafts {
  // The focused draft and the pre-receipt continuation share the same key.
  // Leave native editing and IME commands alone, including Shift+Return.
  export function returnAction(e:KeyboardEvent,enterSends:boolean){
    if(e.key!=='Enter'||!e.isTrusted||!e.cancelable||e.defaultPrevented||
       e.isComposing||e.keyCode===229||e.metaKey||e.ctrlKey||e.shiftKey)return;
    if(e.altKey)return navigator.platform.startsWith('Mac')?'option-break':undefined;
    if(enterSends)return 'send';
  }
  type Item={input:HTMLTextAreaElement;storageId:string;expires:number;pageOnly?:boolean;
    files?:File[]|null;filesMissing?:number;originalOnly?:boolean;quote?:unknown};
  export function project<S,D extends Item & {source?:S}>(rows:D[],review:(d:D)=>boolean){
    const items:string[]=[],expires:number[]=[],quotes:number[]=[],files:number[]=[];
    const pendingItems:number[]=[],receipts:number[]=[],ids:string[]=[],sources:(S|null)[]=[];
    for(const d of rows){
      if(d.pageOnly||!d.input.value&&d.quote===undefined&&!d.files?.length&&!d.filesMissing&&!d.originalOnly&&!review(d))continue;
      const i=items.length;
      items.push(d.input.value);expires.push(d.expires);
      ids.push(d.storageId);sources.push(d.source??null);
      if(d.quote!==undefined)quotes.push(i);
      for(let n=(d.files?.length??0)+(d.filesMissing??0);n>0;n--)files.push(i);
      if(review(d))pendingItems.push(i);
      if(d.originalOnly)receipts.push(i);
    }
    return {items,expires,quotes,files,pendingItems,receipts,ids,sources};
  }
  export function lock(d:Item){
    const {storageId,quote,files,filesMissing}=d,text=d.input.value,order=files?.slice();
    return Object.freeze({text,unchanged:()=>d.storageId===storageId&&d.input.value===text&&
      d.quote===quote&&d.files===files&&d.filesMissing===filesMissing&&
      (!order||files?.length===order.length&&order.every((f,i)=>files[i]===f))});
  }
  type PasteFiles={added:File[];missing:number;restored:number};
  export const pasteEdits=new WeakMap<HTMLTextAreaElement,PasteFiles>();
  type DraftEdit={paste?:PasteFiles;value:string;start:number;end:number;direction:'forward'|'backward'|'none'};
  // Same-value notifications from a single browser edit need no new save.
  // Keep the event itself intact for the host and other observers.
  export const repeatedInput=new WeakSet<Event>();
  export const historyFor=new WeakMap<HTMLTextAreaElement,(redo:boolean)=>void>();
  export function bind(field:HTMLTextAreaElement,visible:(field:HTMLTextAreaElement)=>boolean,
                       revealCaret:(field:HTMLTextAreaElement)=>void,restore:(paste:PasteFiles,redo:boolean)=>void,fromEmpty=false){
    const back:DraftEdit[]=[],forward:DraftEdit[]=[];
    const snapshot=():DraftEdit=>({value:field.value,start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection});
    let prior:DraftEdit=fromEmpty?{value:'',start:0,end:0,direction:'none'}:snapshot();
    let before:DraftEdit|undefined,composing=false,replaying=false,kind='',time=0;
    let selection:DraftEdit|undefined;
    // Keep selection changes separate from the last typing position used
    // for undo grouping. A command need not issue beforeinput at all.
    const remember=()=>{
      if(!composing&&!replaying&&field.value===prior.value&&field.matches(':focus'))selection=snapshot();
    };
    field.addEventListener('selectionchange',remember);
    field.addEventListener('select',remember);
    const commandStart=()=>{
      const old=prior.value,now=field.value,at=field.selectionEnd;
      const end=old.length-now.length+at;
      if(field.selectionStart!==at||end<0||old.slice(end)!==now.slice(at))return prior;
      // The caret can be moved and text inserted in the same task before
      // selectionchange fires. Use only an edit that leaves the suffix intact.
      if(selection?.value===old&&selection.end===end&&selection.start<=at&&
        old.slice(0,selection.start)===now.slice(0,selection.start))return selection;
      let start=0;
      const limit=Math.min(end,at);
      while(start<limit&&old[start]===now[start])start++;
      if(start>0&&start<old.length&&/[\uDC00-\uDFFF]/.test(old[start]))start--;
      return {...prior,start,end,direction:'none' as const};
    };
    const reset=()=>{kind='';before=selection=undefined};
    const record=(from:DraftEdit,type:string)=>{
      const next=snapshot(),now=performance.now();
      if(from.value!==prior.value){back.length=forward.length=0;kind=''}
      const paste=pasteEdits.get(field);
      if(paste){from.paste=paste;pasteEdits.delete(field)}
      if(paste||from.value!==next.value){
        const merge=type===kind&&now-time<1000&&from.start===from.end&&from.start===prior.end&&
          /^(insertText|deleteContentBackward|deleteContentForward)$/.test(type);
        if(!merge){
          back.push(from);
          // Bound retained snapshots even for long pasted text.
          let size=0;
          for(let i=back.length-1;i>=0;i--){
            size+=back[i].value.length;
            if(back.length-i>80||size>500000&&i<back.length-1){back.splice(0,i+1);break}
          }
        }
        forward.length=0;kind=type;time=now;
      }
      before=selection=undefined;prior=next;
    };
    field.addEventListener('beforeinput',event=>{
      if(composing||event.isComposing)return;
      before=snapshot();
      // Chromium can edit one paragraph at a time for a multiline insertion.
      // Keep the same undo snapshot and replace the selected range once.
      const text=event.data;
      if(!event.isTrusted||event.defaultPrevented||!event.cancelable||field.readOnly||
         !text||text.length<2||!text.includes('\n')||
         (event.inputType!=='insertText'&&event.inputType!=='insertFromPaste'))return;
      event.preventDefault();
      field.setRangeText(text.replace(/\r\n?/g,'\n'),before.start,before.end,'end');
      field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste',data:text}));
      revealCaret(field);
    });
    field.addEventListener('compositionstart',()=>{composing=true;before=snapshot();kind=''});
    const endComposition=()=>{
      if(!composing)return;
      composing=false;record(before??prior,'composition');
    };
    field.addEventListener('compositionend',endComposition);
    field.addEventListener('input',event=>{
      if(composing||replaying)return;
      const edit=event as InputEvent;
      // Some editing commands install the entire replacement, then emit a
      // trusted input per fragment with no beforeinput. Never merge such a
      // command with adjacent keystrokes or replay its data into the field.
      const command=!before&&edit.isTrusted&&!edit.isComposing&&edit.inputType==='insertText'&&!pasteEdits.has(field);
      if(command&&prior.value===field.value&&prior.start===field.selectionStart&&prior.end===field.selectionEnd){
        repeatedInput.add(event);
        return;
      }
      record(command?commandStart():before??prior,command?'command':edit.inputType||'');
      if(command&&field.matches(':focus')&&visible(field))revealCaret(field);
    });
    field.addEventListener('blur',()=>{endComposition();reset()});
    historyFor.set(field,redo=>{
      if(field.readOnly||composing||!visible(field))return;
      if(prior.value!==field.value){back.length=forward.length=0;prior=snapshot();reset();return}
      const state=(redo?forward:back).pop();
      if(!state)return;
      (redo?back:forward).push({...snapshot(),paste:state.paste});reset();
      if(state.paste)restore(state.paste,redo);
      field.value=state.value;field.setSelectionRange(state.start,state.end,state.direction);
      prior=snapshot();replaying=true;
      try{field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:redo?'historyRedo':'historyUndo'}))}
      finally{replaying=false}
      revealCaret(field);
    });
    return ()=>composing;
  }
}
