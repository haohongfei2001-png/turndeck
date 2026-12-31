// Locate a line in the native answer without copying its contents. Paths are
// short-lived, version-scoped and never persisted. Bookmarks still use offsets.
namespace TurndeckReading {
  type Answer={answers:HTMLElement[];assistant?:HTMLElement};
  // Ask the shell to mount one boundary while keeping the selected
  // native group at its screen coordinates. Never clone or reparent it.
  export function recoverViewport(turn:Answer|undefined,scroll:HTMLElement,done:()=>void,edge:'start'|'end'='end',continuous=false,gesture=false,delivered?:()=>void,prefix?:HTMLElement|null){
    const wrapper=turn?.assistant?.closest<HTMLElement>('[data-virtualized-turn]');
    const group=continuous&&wrapper?.parentElement!==scroll?wrapper?.parentElement:wrapper;
    // The selected answer can be outside a verified sliding range. There
    // is then no answer on screen to translate. Only a gesture may probe it.
    if(!turn&&!gesture)return;
    if(turn&&(!group||!scroll.contains(group)||!group.offsetHeight||group.style.translate||
       getComputedStyle(group).translate!=='none'||!turn.answers.every(a=>group.contains(a))))return;
    const y=scroll.scrollTop;
    // A windowed host recycles unfilled replies as soon as the viewport
    // returns. Borrow room above the visible edge until the batch fills.
    const list=prefix?.parentElement;
    if(prefix&&list&&list!==scroll&&y>0&&(!group||group===list)){
      const anchor=turn?.answers[0],top=anchor?.getBoundingClientRect().top;
      const lift=Math.min(y,scroll.clientHeight*3);
      let offset=0,closed=false;
      scroll.setAttribute('data-td-window',String(scroll.clientHeight+lift));
      scroll.setAttribute('data-td-lift',String(lift));
      scroll.scrollTop=y-lift;
      const timer=window.setTimeout(restore,250);
      function restore(){
        if(closed)return;
        closed=true;clearTimeout(timer);
        if(offset)list!.style.removeProperty('translate');
        scroll.removeAttribute('data-td-window');scroll.removeAttribute('data-td-lift');
        scroll.scrollTop+=anchor?.isConnected&&top!==undefined?anchor.getBoundingClientRect().top-top:lift;
        done();
      }
      function sync(){
        if(closed)return;
        if(!prefix!.isConnected)return restore();
        if(anchor?.isConnected&&top!==undefined){
          const shift=top-anchor.getBoundingClientRect().top;
          if(Math.abs(shift)>.5){
            offset+=shift;
            list!.style.translate=offset?'0 '+offset+'px':'';
          }
        }
        let row=prefix!.previousElementSibling;
        if(!row)return;
        while(row?.hasAttribute('data-virtualized-turn')){
          // A tool call or a partial reply can precede the final answer.
          const parts=row.querySelectorAll<HTMLElement>('[data-chatgpt-assistant-response],[data-message-author-role=assistant]');
          let answer:HTMLElement|undefined;
          for(const part of parts)if(!part.closest(TurndeckTranscript.inactive))answer=part;
          if(!answer||!TurndeckTranscript.answerReady(answer))return;
          row=row.previousElementSibling;
        }
        if(!row)restore();
      }
      return Object.assign(restore,{sync});
    }
    const atEnd=edge==='end'&&scroll.scrollHeight-scroll.clientHeight-y<2;
    if(atEnd&&!gesture)return;
    const range=atEnd&&scroll.scrollHeight<=scroll.clientHeight;
    if(range)scroll.setAttribute('data-td-range','');
    else if(atEnd&&y>0)scroll.scrollTop=Math.max(0,y-2);
    let end:number;
    if(edge==='start'&&y===0){
      // Reaching zero must produce a real scroll event even when the reply
      // fits in one screen. Both writes happen before the next layout paint.
      const short=scroll.scrollHeight<=scroll.clientHeight;
      if(short)scroll.setAttribute('data-td-range','');
      try{
        scroll.scrollTop=2;
        if(!scroll.scrollTop)return;
        scroll.scrollTop=0;
        end=scroll.scrollTop;
      }finally{if(short)scroll.removeAttribute('data-td-range')}
    }else{
      scroll.scrollTop=edge==='start'?0:scroll.scrollHeight;
      end=scroll.scrollTop;
    }
    // At zero only the native event is needed. A zero translation would
    // create a new containing block and invalidate layout for no movement.
    if(group&&end!==y)group.style.translate='0 '+(end-y)+'px';
    const owned=end!==y&&group?.style.translate;
    let closed=false;
    // The native event confirms the boundary. Restore after dispatch
    // for automatic probes in either direction. A user scrolling down
    // can still need the translated group through the following frame.
    function reached(event:Event){
      if(event.target===scroll&&scroll.scrollTop===end){delivered?.();window.setTimeout(restore,0)}
    }
    if(edge==='start'||!gesture)scroll.addEventListener('scroll',reached,{capture:true,passive:true});
    function restore(){
      if(closed)return;
      closed=true;clearTimeout(timer);cancelAnimationFrame(frame);
      scroll.removeEventListener('scroll',reached,true);
      if(owned&&group&&group.style.translate===owned)group.style.removeProperty('translate');
      if(range)scroll.removeAttribute('data-td-range');
      if(end!==y&&scroll.scrollTop===end)scroll.scrollTop=y;
      done();
    }
    const timer=window.setTimeout(restore,250);
    let frame=requestAnimationFrame(()=>{frame=requestAnimationFrame(restore)});
    return restore;
  }
  // Native groups may briefly contain only the answer shell when just
  // outside the viewport. Keep the measured extent of the same reply at
  // the current width until its natural content can be measured again.
  export class NativeSlots {
    private width=0;
    private heights=new Map<string,number>();
    private marked=new Set<HTMLElement>();
    private room?:HTMLElement;
    private range?:{list:HTMLElement;first:string;margin:string;tops:Map<string,number>};
    private clearPrefix(){
      this.range?.list.removeAttribute('data-td-prefix');
      this.range=undefined;
    }
    // The site's leading spacer estimates the extent of evicted groups.
    // Once a group has a measured reading extent, the overlapping group
    // owns the shared coordinate across a native-window replacement.
    private prefix(groups:Map<HTMLElement,TurndeckTranscript.Turn|undefined>,scroll:HTMLElement){
      const entries=[...groups].flatMap(([el,t])=>t?.promptId&&t.replyId&&!t.ambiguous?
        [[el,JSON.stringify([t.promptId,t.replyId])] as const]:[]);
      const list=entries[0]?.[0].parentElement;
      const margin=list?.style.marginTop;
      if(!list||!margin||!/^\d+(?:\.\d+)?px$/.test(margin)||entries.some(([el])=>el.parentElement!==list)){
        this.clearPrefix();return;
      }
      const first=entries[0][1],prior=this.range;
      if(prior?.list!==list)this.clearPrefix();
      const origin=()=>scroll.scrollTop-scroll.getBoundingClientRect().top;
      if(prior?.list===list&&(prior.first!==first||prior.margin!==margin)){
        const overlap=entries.find(([,id])=>prior.tops.has(id));
        if(overlap){
          const [el,id]=overlap;
          const delta=prior.tops.get(id)!-el.getBoundingClientRect().top-origin();
          const current=parseFloat(getComputedStyle(list).marginTop);
          const next=Math.max(0,Math.round((current+delta)*2)/2);
          if(Math.abs(next-parseFloat(margin))<.5)list.removeAttribute('data-td-prefix');
          else if(list.getAttribute('data-td-prefix')!==String(next))list.setAttribute('data-td-prefix',String(next));
        }else list.removeAttribute('data-td-prefix');
      }
      const start=origin();
      this.range={list,first,margin,tops:new Map(entries.map(([el,id])=>[id,el.getBoundingClientRect().top+start]))};
    }
    clearRoom(){
      this.room?.removeAttribute('data-td-room');
      this.room?.removeAttribute('data-td-room-origin');
      this.room=undefined;
    }
    align(scroll:HTMLElement,y:number){
      if(!Number.isFinite(y)||y<=0){this.clearRoom();return}
      if(this.room!==scroll){
        this.clearRoom();this.room=scroll;
        if(getComputedStyle(scroll).position==='static')scroll.setAttribute('data-td-room-origin','');
      }
      const endpoint=String(Math.ceil(y+scroll.clientHeight));
      if(scroll.getAttribute('data-td-room')!==endpoint)scroll.setAttribute('data-td-room',endpoint);
    }
    clear(){
      this.clearRoom();this.clearPrefix();
      for(const el of this.marked)el.removeAttribute('data-td-slot');
      this.marked.clear();this.heights.clear();this.width=0;
    }
    sync(turns:TurndeckTranscript.Turn[],width:number,scroll:HTMLElement){
      if(width!==this.width){this.clear();this.width=width}
      const groups=new Map<HTMLElement,TurndeckTranscript.Turn|undefined>();
      for(const turn of turns){
        if(!turn.virtualized||!turn.user.isConnected)continue;
        const group=turn.user.closest<HTMLElement>('[data-virtualized-turn]');
        if(!group||!group.querySelector('[data-turn-transcript]'))continue;
        if(groups.has(group)){groups.set(group,undefined);continue}
        groups.set(group,turn);
      }
      for(const el of this.marked)if(!groups.get(el)){
        el.removeAttribute('data-td-slot');this.marked.delete(el);
      }
      for(const [el,turn] of groups){
        if(!turn?.promptId||!turn.replyId||turn.ambiguous||turn.shared||!turn.assistant||
           !el.contains(turn.assistant)||el.children.length!==1) {
          if(this.marked.delete(el))el.removeAttribute('data-td-slot');
          continue;
        }
        const version=JSON.stringify([turn.promptId,turn.replyId]);
        // Measure the native inner box, not the outer minimum we set.
        // A real smaller answer must be able to shrink at the same width.
        if(turn.assistant.offsetHeight>0&&TurndeckTranscript.responseOf(turn)==='ready'){
          const extent=(el.firstElementChild as HTMLElement).offsetHeight;
          if(extent>0)this.heights.set(version,extent);
        }
        const height=this.heights.get(version);
        if(height){
          if(el.getAttribute('data-td-slot')!==String(height))el.setAttribute('data-td-slot',String(height));
          this.marked.add(el);
        }else if(this.marked.delete(el))el.removeAttribute('data-td-slot');
      }
      this.prefix(groups,scroll);
    }
  }
  export type InnerOffset=[number,number,number,number];
  export type Place = {inner?:InnerOffset[];y:number; left:number; anchor?:{node:Text; index:number; dy:number;path?:number[]}};
  export type Bookmark=[string,string,number,number,number,number,InnerOffset[]?];
  export function restoreInner(offsets:InnerOffset[],blocks:(wrapped:boolean)=>ArrayLike<Element>){
    let pre:ArrayLike<Element>|undefined,wrapped:ArrayLike<Element>|undefined;
    for(const [index,length,x,y] of offsets){
      const block=index<0?(wrapped??=blocks(true))[-1-index]:(pre??=blocks(false))[index];
      if(!block||block.textContent.length!==length)continue;
      block.scrollLeft=x;block.scrollTop=y;
    }
  }
  // Use the same visible text before entering the reader and after a reflow.
  // The initial native view does not yet have any extension attributes.
  export function textAnchor(box:DOMRect,owns:(node:Text)=>boolean,root?:ShadowRoot):Place['anchor']{
    const x=box.left+box.width*.46,y=box.top+Math.min(box.height/6,72);
    const caret=root&&document.caretPositionFromPoint?.(x,y,{shadowRoots:[root]});
    const range=caret?document.createRange():document.caretRangeFromPoint?.(x,y);
    if(caret){range!.setStart(caret.offsetNode,caret.offset);range!.collapse(true)}
    if(!range||!(range.startContainer instanceof Text)||!owns(range.startContainer))return;
    // A caret at the very end of a paragraph and one at the start of
    // the next have the same flat text offset. Keep it on the last glyph.
    const node=range.startContainer,index=range.startOffset;
    if(index&&index===node.length){
      const width=index>1&&/[\uDC00-\uDFFF]/.test(node.data[index-1])?2:1;
      range.setStart(node,index-width);range.collapse(true);
    }
    const dy=range.getBoundingClientRect().top-box.top;
    if(dy>=0&&dy<=box.height)return {node:range.startContainer,index:range.startOffset,dy};
  }
  export function lineTop(anchor:NonNullable<Place['anchor']>){
    if(!anchor.node.isConnected||anchor.index>anchor.node.length)return;
    const marker=document.createRange();
    marker.setStart(anchor.node,anchor.index);
    marker.collapse(true);
    const rect=marker.getBoundingClientRect();
    if(rect.height>0)return rect.top;
  }
  // Bound work on the scroll path even in a very large generated table.
  // A missing path falls back to the last measured scroll position.
  export function track(place:Place,turn:Answer){
    const a=place.anchor;
    if(!a||a.path)return;
    const index=turn.answers.findIndex(root=>root.contains(a.node));
    if(index<0)return;
    let node:Node=a.node,budget=256;
    const path:number[]=[];
    while(node!==turn.answers[index]){
      if(!node.parentNode||path.length>=32)return;
      let i=0;
      for(let n=node.previousSibling;n;n=n.previousSibling){
        if(--budget<0)return;
        i++;
      }
      path.push(i);node=node.parentNode;
    }
    a.path=[index,...path.reverse()];
  }
  // A replacement paragraph is not a new turn. Never jump to the first
  // matching sentence elsewhere, especially in repeated examples or code.
  export function reconnect(place:Place,turn:Answer){
    const a=place.anchor;
    if(!a?.path||a.node.isConnected)return;
    const [index,...path]=a.path;
    let node:Node|undefined=turn.answers[index];
    for(const i of path)node=node?.childNodes[i];
    if(node instanceof Text&&node.isConnected&&node.data===a.node.data&&a.index<=node.length)a.node=node;
  }
}
