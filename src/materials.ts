// The native file picker, upload tray and quote controls are one material surface.
// Only an explicit submission calls upload. There is no second import route.
namespace TurndeckMaterials {
  type El=HTMLElement;
  const {$,all}=TurndeckPage;
  const {form,visible,nativeSubmit}=TurndeckPage;
  export const quoteButton='button[data-selection-shortcut="1"],button[data-testid="ask-chatgpt-button"],button[data-testid="quote-button"],'+
    'button[data-testid="quote-selection"],button[aria-label="Ask ChatGPT"],button[aria-label="询问 ChatGPT"],button[aria-label="詢問 ChatGPT"]';
  export const quoteControl=(el:El)=>!el.hasAttribute('data-selection-shortcut')||
    /^(询问|詢問|Ask)\s*ChatGPT$/i.test(el.innerText.trim());
  export const quoteMarker='[data-annotation-attachment],[data-testid="composer-quote"],[data-testid="quoted-message"],'+
    '[data-composer-quote],[data-testid="quote-preview"]';
  export const removeMarker='[data-testid="remove-quote-button"],button[aria-label="Remove quote"],button[aria-label="移除引用"]';
  export const materialRoot=(e:El)=>e.closest('#thread-bottom-container,footer[data-ds-composer]')||form(e);
  export function nativeQuotes(e:El){
    const root=materialRoot(e);
    // The dismiss button of an existing chip is not a second attachment.
    // An independent dismiss button without an identified owner is still a
    // material, even if the site exposes no quote text on that control.
    return all(quoteMarker+','+removeMarker,root).flatMap(marker=>{
      if(marker.matches(quoteMarker))return [marker];
      if(marker.closest(quoteMarker))return [];
      return [marker.parentElement??marker];
    });
  }
  export const nativeQuote=(e:El)=>nativeQuotes(e)[0];
  export function quotePayloadMatches(chip:El,text:string){
    if(!chip.hasAttribute('data-annotation-attachment'))return chip.textContent===text;
    if(chip.hasAttribute('aria-labelledby')){
      // The native annotation group exposes the count and the actual
      // excerpt as two distinct labels, nested below an icon and wrapper.
      const ids=chip.getAttribute('aria-labelledby')!.trim().split(/\s+/);
      if(ids.length!==2||!ids[0]||ids[0]===ids[1])return false;
      const labels=all('[id]',chip);
      const [count,body]=ids.map(id=>labels.filter(n=>n.id===id));
      if(count.length!==1||body.length!==1||count[0].parentElement!==body[0].parentElement)return false;
      const title=count[0].textContent||'';
      return /^(?:1\s*(?:条注释|條註解|條註釋|annotation))$/iu.test(title)&&
        body[0].textContent===text&&chip.textContent===title+text;
    }
    if(chip.textContent===text)return true;
    const parts=[...chip.childNodes].filter(n=>n.textContent);
    return parts.length===2&&/^(引用文字|引用文本|引用|引文|Quoted text|Quote)$/iu.test(parts[0].textContent!)&&
      parts[1].textContent===text;
  }
  export const photoSet=(files:File[])=>files.every(f=>f.type.startsWith('image/'));
  const {desktopFile,desktopPreview,fileSelector,uploadStatus,removalLabel}=TurndeckPage;
  export function fileFields(owner:Element){
    const fields=owner instanceof HTMLFormElement?owner.elements:owner.querySelectorAll('input');
    return [...fields].filter((f):f is HTMLInputElement=>f instanceof HTMLInputElement&&f.type==='file');
  }
  export function fileChips(e:El){
    return all(fileSelector,materialRoot(e)).filter(p=>!p.closest(quoteMarker)&&!p.parentElement?.closest(fileSelector));
  }
  export const hasAttachments=(e:El)=>!!fileChips(e).length||fileFields(form(e)).some(f=>f.files?.length);
  const {hasState,failedFile,uploadingFile}=TurndeckPage;
  const fileNameMatches=(pill:El,file:File)=>{
    if(pill.matches(desktopFile))return $(desktopPreview,pill)?.ariaLabel===file.name;
    const name=pill.dataset.fileName||$('[data-file-name]',pill)?.dataset.fileName||pill.title;
    if(name)return name===file.name;
    return pill.textContent?.trim()===file.name||$('img',pill)?.getAttribute('alt')===file.name||
      all('span,[title]',pill).some(el=>el.title===file.name||el.textContent?.trim()===file.name);
  };
  // The browser file picker is per draft. Only an intentional send presents
  // its files to the site. Never retry a failed import via a second route.
  export type FileCheck={(): 'waiting'|'ready'|'failed';names?:string[]};
  // Both native pickers clear their FileList. Compare only their local
  // previews, one at a time. Never request a remote preview.
  async function matchesPreview(url:string,file:File,live:()=>boolean){
    if(!file.type.startsWith('image/')||!file.size||!live())return false;
    if(url.startsWith('data:'+file.type+';base64,')){
      // The desktop client may label a PNG as WebP while still showing
      // the exact PNG. Never infer equality from a thumbnail or its label.
      if(url.length!==4*Math.ceil(file.size/3)+file.type.length+13)return false;
      return new Promise<boolean>(resolve=>{
        const reader=new FileReader();
        reader.onloadend=()=>resolve(live()&&reader.result===url);
        reader.readAsDataURL(file);
      });
    }
    if(!url.startsWith('blob:'+location.origin+'/'))return false;
    const response=await fetch(url,{mode:'same-origin',redirect:'error'});
    if(!response.ok)return false;
    const blob=await response.blob();
    if(blob.size!==file.size||blob.type!==file.type)return false;
    return sameBytes(blob,file,live);
  }
  async function sameBytes(blob:Blob,file:File,live:()=>boolean){
    const step=256*1024;
    for(let i=0;i<blob.size;i+=step){
      if(!live())return false;
      const [a,b]=await Promise.all([blob,file].map(part=>part.slice(i,i+step).arrayBuffer()));
      const x=new Uint8Array(a),y=new Uint8Array(b);
      if(x.length!==y.length)return false;
      for(let j=0;j<x.length;j++)if(x[j]!==y[j])return false;
    }
    return live();
  }
  // The web photo picker can collapse different clipboard images with
  // identical metadata. Compare just those collisions before touching the
  // form. Only the temporary picker copy gets a distinct timestamp.
  export async function pickerPhotos(files:File[],live:()=>boolean){
    const originals=new Map<string,File[]>(),used=new Set(files.map(f=>f.lastModified));
    let copies=files;
    for(const [i,file] of files.entries()){
      const key=JSON.stringify([file.name,file.size,file.lastModified]);
      const group=originals.get(key);
      if(!group){originals.set(key,[file]);continue}
      for(const prior of group){
        if(await sameBytes(prior,file,live)||!live())return;
      }
      group.push(file);
      let time=file.lastModified;
      const delta=time>0?-1:1;
      do{time+=delta}while(used.has(time));
      used.add(time);
      if(copies===files)copies=files.slice();
      copies[i]=new File([file],file.name,{type:file.type,lastModified:time});
    }
    return copies;
  }
  export function upload(e:El,files:File[],selection:File[],photosOnly:boolean):FileCheck|undefined{
    const owner=form(e),data=new DataTransfer();
    for(const file of selection)data.items.add(file);
    const fields=fileFields(owner);
    const source=photoSet(files)?'photos':'files';
    const candidates=fields.filter(f=>f.dataset.octaneNativeImagePickerSource===source);
    // A signed-in form has separate photo, video, camera and Files inputs.
    // Use only a unique matching picker, including disabled matches in this
    // decision so a permission denial cannot route to an unrelated control.
    const desktop=owner.matches('form[data-thread-find-composer]')&&fields.length>1&&!candidates.length;
    const compatible=candidates.length?candidates:desktop?fields.filter(f=>
      !f.hasAttribute('capture')&&(source==='photos'?f.accept==='image/*':!f.accept)):
      fields.filter(f=>!f.dataset.octaneNativeImagePickerSource);
    if(desktop&&compatible.length!==1)return;
    const usable=compatible.filter(f=>!f.matches(':disabled,[aria-disabled="true"],[capture],[webkitdirectory]'));
    // Disabled pickers are a denial, not an excuse to try paste or a camera.
    if(fields.length&&usable.length!==1)return;
    const field=usable[0];
    if(photosOnly&&(source!=='photos'||!field))return;
    if(field){
      const accept=field.accept.toLowerCase().split(',').map(v=>v.trim()).filter(Boolean);
      if((!field.multiple&&files.length>1)||accept.length&&files.some(f=>!accept.some(rule=>
        rule==='*/*'||rule===f.type||rule.startsWith('.')&&f.name.toLowerCase().endsWith(rule)||
        rule.endsWith('/*')&&f.type.startsWith(rule.slice(0,-1)))))return;
      field.files=data.files;
      field.dispatchEvent(new Event('change',{bubbles:true}));
    }else{
      e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    }
    // Bind each position as soon as its chip appears, not when the last file
    // finishes. Two different files can have the very same display name.
    const captured:{
      node:El;fileId?:string;uploadId?:string;pendingTray?:Element|null;placeholder?:string|null;
      progressLabel?:string;photo?:{tray:Element;src:string;name:string}
    }[]=[];
    let requireOriginals=files!==selection;
    const repeated=new Set(files.map(f=>f.name)).size!==files.length;
    let proofs:{img:HTMLImageElement;url:string}[]|undefined;
    let previewState:ReturnType<FileCheck>='waiting';
    const desktopPhoto=desktop&&source==='photos';
    const converted=(f:File)=>desktopPhoto&&/\.(?:png|jpe?g)$/i.test(f.name)?f.name.replace(/\.[^.]+$/,'.webp'):f.name;
    // A signed-in tray can number an existing photo, e.g. shot(2).png.
    // This only recognises the slot. A renamed image must still match the
    // original local bytes in that exact position before the click.
    function numbered(name:string|null|undefined,f:File){
      if(!name||!desktopPhoto)return false;
      const plain=name.replace(/\([1-9]\d*\)(?=\.[^.]+$)/,'');
      return plain!==name&&(plain===f.name||plain===converted(f));
    }
    const sameSlot=(label:string|null,f:File)=>{
      if(removalLabel(label,f.name)||removalLabel(label,converted(f)))return true;
      if(!desktopPhoto||!label)return false;
      const plain=label.replace(/\([1-9]\d*\)(?=\.[^.]+$)/,'');
      return plain!==label&&(removalLabel(plain,f.name)||removalLabel(plain,converted(f)));
    };
    const matchesChip=(node:El,f:File)=>{
      if(fileNameMatches(node,f))return true;
      if(!desktopPhoto||!node.matches(desktopFile))return false;
      const name=$(desktopPreview,node)?.ariaLabel;
      return name===converted(f)||numbered(name,f);
    };
    const preview=(chip:El)=>{
      if(desktopPhoto&&chip.matches(desktopFile)){
        const imgs=$(desktopPreview,chip)?.querySelectorAll('img');
        if(imgs?.length===1&&!imgs[0].srcset&&!imgs[0].closest('picture'))return imgs[0];
        return;
      }
      const imgs=chip.querySelectorAll<HTMLImageElement>('img[data-composer-image-attachment-preview]');
      if(imgs.length===1&&chip.hasAttribute('data-composer-image-attachment')&&!imgs[0].srcset&&!imgs[0].closest('picture'))return imgs[0];
    };
    let verified=false;
    const started=performance.now();
    const check:FileCheck=()=>{
      if(form(e)!==owner)return 'failed';
      const chips=fileChips(e);
      const selected=fileFields(owner).flatMap(f=>[...(f.files||[])]);
      if(selected.length&&(selected.length!==files.length||selected.some((f,i)=>f!==selection[i])))return 'failed';
      const placeholders=new Map<El,string>();
      const states=chips.map((node,i)=>{
        const status=uploadStatus(node);
        // A signed-in upload can shed its spinner before the preview is
        // available. A lone Remove button proves neither success nor loss.
        // Keep waiting for the two controls on the same, unique slot.
        if(status==='unknown'&&desktop&&(!repeated||desktopPhoto)&&files[i]&&node.matches(desktopFile)){
          const buttons=all('button[aria-label]',node);
          if(buttons.length===1&&!buttons[0].matches('[aria-keyshortcuts]')&&
             buttons[0].ariaLabel&&sameSlot(buttons[0].ariaLabel,files[i])){
            placeholders.set(node,buttons[0].ariaLabel);return 'waiting';
          }
        }
        return status;
      });
      if(chips.length<captured.length||chips.length>files.length||states.includes('failed'))return 'failed';
      for(const [i,node] of chips.entries()){
        const pinned=captured[i]??(captured[i]={node});
        const {fileId,uploadId}=node.dataset;
        // The first desktop upload may render a remove-only placeholder,
        // then a separate progress node, then the actual preview. Permit only
        // that forward transition in the same tray and slot. When another
        // photo finishes, the site may redraw all sibling previews. Before
        // any handoff only, keep the exact local image and name pinned;
        // the final batch must still pass the full byte comparison.
        if(pinned.pendingTray&&pinned.pendingTray!==node.closest('[data-composer-attachments]'))return 'failed';
        if(pinned.node!==node){
          if(pinned.node.isConnected||!node.matches(desktopFile)||pinned.fileId||pinned.uploadId)return 'failed';
          if(pinned.photo){
            const {tray,src,name}=pinned.photo;
            if(proofs||verified||fileId||uploadId||states[i]!=='ready'||node.closest('[data-composer-attachments]')!==tray||
              preview(node)?.src!==src||$(desktopPreview,node)?.ariaLabel!==name)return 'failed';
          }else if(!pinned.pendingTray)return 'failed';
          else if(states[i]==='ready'){
            if(!matchesChip(node,files[i]))return 'failed';
          }else{
            if(states[i]!=='waiting'||!hasState(node,uploadingFile)||$('button[aria-keyshortcuts]',node))return 'failed';
            const label=$('button[aria-label]',node)?.ariaLabel;
            if(!pinned.placeholder){
              // On first import the desktop page can remount both progress
              // controls before either file finishes. This grants no proof
              // of identity. Require every original byte before submission.
              if(!desktopPhoto||fileId||uploadId||!pinned.progressLabel||label!==pinned.progressLabel)return 'failed';
              requireOriginals=true;
            }else if(label!==pinned.placeholder)return 'failed';
          }
          pinned.node=node;
        }
        if(pinned.placeholder===undefined)pinned.placeholder=placeholders.get(node)??null;
        else if(!placeholders.has(node))pinned.placeholder=null;
        else if(pinned.placeholder&&pinned.placeholder!==placeholders.get(node))return 'failed';
        if(states[i]==='ready'){
          pinned.pendingTray=undefined;
          if(desktopPhoto&&!proofs&&!verified){
            const name=$(desktopPreview,node)?.ariaLabel;
            const src=preview(node)?.src,tray=node.closest('[data-composer-attachments]');
            if(pinned.photo&&(pinned.photo.src!==src||pinned.photo.name!==name||pinned.photo.tray!==tray))return 'failed';
            if(name&&src&&tray&&(repeated||name!==files[i].name))pinned.photo={tray,src,name};
          }
        }else if(pinned.photo)return 'failed';
        if(desktop&&(!repeated||desktopPhoto)&&node.matches(desktopFile)&&states[i]==='waiting'){
          const remove=$('button[aria-label]',node);
          if(!remove||!sameSlot(remove.ariaLabel,files[i]))return 'failed';
          if(desktopPhoto&&hasState(node,uploadingFile)&&remove.ariaLabel)pinned.progressLabel=remove.ariaLabel;
          pinned.pendingTray=node.closest('[data-composer-attachments]');
        }
        if(pinned.fileId&&pinned.fileId!==fileId||pinned.uploadId&&pinned.uploadId!==uploadId)return 'failed';
        if(fileId)pinned.fileId=fileId;
        if(uploadId)pinned.uploadId=uploadId;
      }
      // The native photo picker can take longer than four seconds to
      // produce its first preview. Retain the cancellable upload deadline.
      const awaitingPhoto=!chips.length&&field&&(desktop||field.dataset.octaneNativeImagePickerSource==='photos')&&
        field.isConnected&&fileFields(owner).includes(field);
      const unresolved=performance.now()-started>4000?'failed':'waiting';
      if(chips.length!==files.length)return awaitingPhoto?'waiting':unresolved;
      if(states.includes('waiting'))return 'waiting';
      // A filename alone is insufficient. The guest photo picker uses a
      // dedicated preview instead of an upload status.
      if(!states.every(state=>state==='ready'))return unresolved;
      if(!chips.every((p,i)=>matchesChip(p,files[i])))return 'failed';
      const names=chips.map((p,i)=>p.matches(desktopFile)?$(desktopPreview,p)!.ariaLabel!:files[i].name);
      if(check.names&&names.some((name,i)=>name!==check.names![i]))return 'failed';
      if(proofs||requireOriginals||captured.some(slot=>slot.photo)||repeated&&selected.length!==files.length||names.some((name,i)=>name!==files[i].name)){
        if(!proofs){
          const batch:{img:HTMLImageElement;url:string}[]=[];
          for(const chip of chips){
            const img=preview(chip);
            if(!img?.src||batch.some(item=>item.url===img.src))return 'failed';
            batch.push({img,url:img.src});
          }
          proofs=batch;check.names=names;
          void (async()=>{
            for(const [i,{img,url}] of batch.entries()){
              const live=()=>img.isConnected&&img.src===url&&owner.isConnected&&owner.contains(img);
              if(!await matchesPreview(url,files[i],live))return false;
            }
            return true;
          })().then(ok=>previewState=ok?'ready':'failed',()=>previewState='failed');
        }
        if(proofs.some(({img,url},i)=>img!==preview(chips[i])||img.src!==url))return 'failed';
        if(previewState!=='ready')return previewState;
      }
      // Before the first handoff, allow the signed-in page to commit its
      // preview. A later disabled button while accepting text isn't a lost
      // file. Recheck the chip identities above and the button at click time.
      if(desktop&&!verified&&nativeSubmit(e)?.matches(':disabled,[aria-disabled=true]'))return 'waiting';
      verified=true;
      return 'ready';
    };
    return check;
  }
}
