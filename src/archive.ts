// Detached reading copies. Never put a cached node in the site's transcript,
// or pass a saved turn to a writer, a quote, the activity feed or a receipt.
namespace TurndeckArchive {
  type Turn=TurndeckTranscript.Turn;
  type Place=TurndeckReading.Place;
  export type Mark={offset:number;dy:number};
  type Position={y:number;inner?:Place['inner'];mark?:Mark;other?:[number,number,number][]};
  export type Meta={prompt:string;reply:string;version:string;question:string;prev:string|null;next:string|null};
  type Row=Meta & {body:string;at:number};
  type Result={ok:boolean;error?:string;mode?:string;historyEpoch?:string;items?:Meta[];item?:Row;rows?:Row[]};
  export type Access={scope:string;branch:string;key:string;epoch:string;slot:string;previewToken:string;revision?:string};
  export type QuestionCard={
    card:HTMLElement;row:HTMLButtonElement;heading:HTMLElement;expand:HTMLButtonElement;
    index:number;question:string;hits:[number,number][];preview?:[number,number];measured:number;
  };
  type Hooks={
    make:(id:string,index:number,select:()=>void,resize:()=>void)=>QuestionCard;
    paintMatch:(item:QuestionCard)=>void;
    measure:(items:QuestionCard[])=>void;expand:(item:QuestionCard,full:boolean)=>void;
    access:()=>Access|undefined;send:(request:object)=>Promise<unknown>|undefined;
    live:(turn:Turn,place:Place)=>void;start:(side:'prev'|'next',origin:'card'|'find')=>void;changed:()=>void;
    label:(cn:string,en:string)=>string;cover:(on:boolean)=>void;remember:()=>void;
    resume:()=>Position&{prompt:string;reply:string;question?:string;reveal?:boolean}|undefined;
    layout:()=>{box:DOMRect;scale:number;wide:boolean}|undefined;
  };
  // No source HTML, bindings, classes, arbitrary attributes or remote image
  // requests survive. Recheck the vocabulary even for records from our own DB.
  type Part=string|[string,Part[],string?];
  const html=new Set('p section div br span pre code b strong i em del s u mark q blockquote sup sub h1 h2 h3 h4 h5 h6 ul ol li dl dt dd hr kbd table thead tbody tfoot th tr td caption a cite details summary'.split(' '));
  const math=new Set('math mrow mi mn mo mtext mfrac mspace msqrt mroot msub msup msubsup munder mover munderover menclose mpadded mstyle mtable mtr mtd mfenced mmultiscripts mprescripts none semantics'.split(' '));
  function href(value:string){
    try{
      const u=new URL(value);
      if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&(!u.hash||/^#[a-z0-9_-]{1,80}$/i.test(u.hash))&&!/\/files?\/|\/backend-api\//i.test(u.pathname))
        return u.origin+u.pathname+u.hash;
    }catch{}
    return '';
  }
  const skip=TurndeckTranscript.inactive+',[data-message-role=tool],[data-testid=thinking-block],[data-message-author-role=tool],button,textarea,style,script,form,svg,iframe,object,video,audio,canvas,img,link,template,annotation,'+
    '[hidden],[aria-hidden=true],.hidden,.sr-only,[inert],[role=status],[role=button],[data-testid=copy-turn-action-button]';
  type Missing={media?:true;source?:true};
  function encode(node:Node,missing:Missing,depth=0):Part|null{
    if(node.nodeType===Node.TEXT_NODE)return node.textContent;
    if(!(node instanceof Element))return null;
    if(node.matches('img,video,audio,canvas,object,iframe,svg')&&!node.matches('[aria-hidden=true],[hidden]')){
      missing.media=true;return null;
    }
    if(node.matches(skip))return null;
    if(depth>90)throw Error('Structure too deep');
    const tag=node.localName,kind=html.has(tag)||math.has(tag)?tag:'span';
    const children:Part[]=[];
    for(const c of node.childNodes){
      const item=encode(c,missing,depth+1);
      if(item!==null)children.push(item);
    }
    if(node instanceof HTMLTableCellElement&&(node.colSpan!==1||node.rowSpan!==1))
      return [kind,children,node.colSpan+','+node.rowSpan];
    const extra=tag==='a'?href(node.getAttribute('href')||''):
      tag==='math'&&node.getAttribute('display')==='block'?'block':tag==='ol'?node.getAttribute('start'):'';
    if(tag==='a'&&!extra&&node.hasAttribute('href'))missing.source=true;
    return extra?[kind,children,extra]:[kind,children];
  }
  function restore(part:Part,depth=0):Node{
    if(typeof part==='string')return document.createTextNode(part);
    if(!Array.isArray(part)||depth>90||!Array.isArray(part[1]))throw Error('Invalid structure');
    const [kind,children,extra]=part;
    if(!html.has(kind)&&!math.has(kind))throw Error('Invalid element');
    const el=math.has(kind)?document.createElementNS('http://www.w3.org/1998/Math/MathML',kind):document.createElement(kind);
    if(extra&&kind==='a'&&href(extra)){
      el.setAttribute('href',href(extra));el.setAttribute('target','_blank');el.setAttribute('rel','noopener noreferrer');
    }
    if(el instanceof HTMLTableCellElement&&extra){
      if(!/^[1-9]\d{0,3},\d{1,5}$/.test(extra))throw Error('Invalid cell span');
      const [columns,rows]=extra.split(',').map(Number);
      if(columns>1000||rows>65534)throw Error('Invalid cell span');
      el.colSpan=columns;el.rowSpan=rows;
    }
    if(kind==='math'&&extra==='block')el.setAttribute('display','block');
    if(kind==='ol'&&extra&&/^-?\d+$/.test(extra))el.setAttribute('start',extra);
    for(const item of children)el.append(restore(item,depth+1));
    return el;
  }
  const unsafe='[data-message-complete=false],[data-message-status=streaming],[data-message-status=pending],'+
    '[data-incomplete=true],[aria-busy=true],[data-requires-user-action=true],[contenteditable=true],'+
    TurndeckTranscript.streamMarker;
  function valid(turn:Turn){
    return !!(turn.promptId&&turn.replyId&&turn.question.trim()&&turn.assistant&&
      !turn.ambiguous&&!turn.excluded?.length&&turn.user.isConnected&&turn.assistant.isConnected&&
      !turn.user.closest(unsafe)&&!turn.answers.some(el=>el.closest(unsafe)||el.querySelector(unsafe))&&
      TurndeckTranscript.responseOf(turn)==='ready');
  }
  function contentBlocks(turn:Turn){
    const roots:HTMLElement[]=[];
    for(const segment of turn.segments??[turn.assistant!]){
      if(segment.closest(TurndeckTranscript.inactive))return [];
      const candidates=[...segment.querySelectorAll<HTMLElement>('.markdown,[data-dil-response]')];
      const blocks=candidates
        .filter(el=>!el.parentElement?.closest('.markdown,[data-dil-response]')&&!el.closest(TurndeckTranscript.inactive));
      roots.push(...(candidates.length?blocks:[segment]));
    }
    return roots;
  }
  // A native toolbar can disappear from a saved copy. Both sides count only
  // text that survives capture. Keep legacy offsets into the full assistant
  // readable. -1 is unset, -2 and below are offsets into the shared body.
  function* textNodes(source:Turn|HTMLElement,legacy=false){
    const saved=source instanceof HTMLElement;
    const blocks=saved?source.querySelectorAll('.saved-body > :not(.saved-shared,.saved-omission)'):
      !source.assistant?[]:legacy?[source.assistant]:contentBlocks(source);
    for(const block of blocks){
      const walker=document.createTreeWalker(block,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
        acceptNode:n=>n instanceof Text?NodeFilter.FILTER_ACCEPT:
          !legacy&&!saved&&(n as Element).matches(skip)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_SKIP
      });
      let n;
      while((n=walker.nextNode()) instanceof Text)yield n;
    }
  }
  // A short reply may never cross the normal reading line. Measure its
  // first visible glyph in the destination viewport, in either direction.
  export function firstLine(source:Turn|HTMLElement,top:number,height:number):Place['anchor']{
    for(const node of textNodes(source)){
      if(!node.data.trim())continue;
      const first={node,index:0,dy:0},y=TurndeckReading.lineTop(first);
      if(y===undefined)continue;
      if(y>=top&&y<top+height)return {...first,dy:y-top};
      return;
    }
  }
  export function markAt(source:Turn|HTMLElement,anchor?:Place['anchor']):Mark|undefined{
    if(!anchor)return;
    let offset=anchor.index;
    for(const node of textNodes(source)){
      if(node===anchor.node)return {offset:-2-offset,dy:anchor.dy};
      offset+=node.length;
    }
  }
  export function anchorAt(source:Turn|HTMLElement,mark?:Mark):Place['anchor']{
    if(!mark||mark.offset===-1)return;
    const legacy=mark.offset>=0;
    if(legacy&&source instanceof HTMLElement)return;
    let offset=legacy?mark.offset:-2-mark.offset;
    for(const node of textNodes(source,legacy)){
      if(offset<node.length)return {node,index:offset,dy:mark.dy};
      offset-=node.length;
    }
  }
  export function bookmarkPlace(turn:Turn,b:TurndeckReading.Bookmark):Place{
    return {y:b[2],left:b[3],inner:b[6],anchor:anchorAt(turn,{offset:b[4],dy:b[5]})};
  }
  function capture(turn:Turn){
    if(!valid(turn))return;
    const parts:Part[]=[],missing:Missing={};
    for(const el of contentBlocks(turn)){
      const part=encode(el,missing);
      if(part)parts.push(part);
    }
    if(!parts.length||!parts.some(hasText))return;
    return JSON.stringify({parts,shared:turn.shared?.map(t=>t.promptId),...missing});
  }
  const hasText=(p:Part):boolean=>typeof p==='string'?!!p.trim():p[1].some(hasText);
  // Same boundaries for a live response, a verified in-memory copy and
  // its visible DOM. Offscreen copies never need a DOM or a disk scan.
  const boundary=new Set('p br hr div li td th tr dt dd pre blockquote h1 h2 h3 h4 h5 h6 section article figure figcaption caption summary'.split(' '));
  export function occurrences(text:string,term:RegExp){
    return text.matchAll(new RegExp(term.source,'giu'));
  }
  export function passages(blocks:(Part|Node)[],term:RegExp){
    const ranges:(Range|undefined)[]=[],nodes:{node:Text;offset:number}[]=[];
    let text='';
    function flush(){
      if(!text)return;
      let i=0;
      for(const hit of occurrences(text,term)){
        if(!nodes.length){ranges.push(undefined);continue}
        const end=hit.index+hit[0].length;
        while(i+1<nodes.length&&nodes[i+1].offset<=hit.index)i++;
        const r=new Range();r.setStart(nodes[i].node,hit.index-nodes[i].offset);
        while(i+1<nodes.length&&nodes[i+1].offset<end)i++;
        r.setEnd(nodes[i].node,end-nodes[i].offset);ranges.push(r);
      }
      nodes.length=0;text='';
    }
    function walk(part:Node|Part,depth=0){
      if(depth>100)return;
      if(typeof part==='string'){text+=part;return}
      if(part instanceof Text){nodes.push({node:part,offset:text.length});text+=part.data;return}
      if(!Array.isArray(part)&&!(part instanceof Element))return;
      if(part instanceof Element&&part.matches(skip))return;
      const block=boundary.has(Array.isArray(part)?part[0]:part.localName);
      if(block)flush();
      for(const child of Array.isArray(part)?part[1]:part.childNodes)walk(child,depth+1);
      if(block)flush();
    }
    for(const block of blocks){
      if(block instanceof Element&&(block.closest(skip)||!term.test(block.textContent||'')))continue;
      walk(block);flush();
    }
    return ranges;
  }
  export type Occurrence={id:string;prompt?:string;reply?:string;question:string;
    saved?:Meta;part:'question'|'answer';at:number;range?:Range};
  async function fingerprint(row:Pick<Row,'prompt'|'reply'|'question'|'body'>){
    const bytes=new TextEncoder().encode(JSON.stringify([row.prompt,row.reply,row.question,row.body]));
    const sum=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(sum),b=>b.toString(16).padStart(2,'0')).join('');
  }
  function chain(live:Turn[],index:Map<string,Meta>,side:'prev'|'next',prior?:Meta[]){
    const result:Meta[]=[],edge=side==='prev'?live[0]:live.at(-1);
    if(!edge?.promptId||edge.ambiguous||!edge.replyId)return result;
    let point=index.get(edge.promptId);
    if(!point||point.question!==edge.question)return result;
    // A newly mounted revision at a previously verified question changes
    // its answer, never its ancestors. Keep only that already proven prefix
    // during capture. Never extend a suffix through a changed reply.
    if(point.reply!==edge.replyId&&(side!=='prev'||!prior?.includes(point)||!valid(edge)))return result;
    const reverse=side==='prev'?'next':'prev';
    const seen=new Set(live.map(t=>t.promptId));
    while(point?.[side]){
      const item=index.get(point[side]!);
      if(!item||item[reverse]!==point.prompt||seen.has(item.prompt))break;
      result.push(item);seen.add(item.prompt);point=item;
    }
    if(side==='prev')result.reverse();
    return result;
  }
  // The saved portions extend the same question rail. Only a few screens
  // of buttons and a single selected answer need a layout tree.
  function strip(side:'prev'|'next',nav:HTMLElement,h:Hooks,select:(m:Meta)=>void,prepare:(m:Meta)=>void,focus:(m:Meta)=>void){
    const box=document.createElement('div');
    box.className='saved-list';box.setAttribute(side==='prev'?'data-saved-start':'data-saved-end','');
    type Cell={view:QuestionCard;item:Meta;pressed?:boolean;query?:string;ordinal?:number};
    let items:Meta[]=[],buttons=new Map<string,Cell>(),step=0,gap=0,width=0;
    // Estimate unopened rows from the same single-line CSS geometry as
    // native cards. Store only deviations and keep hit testing logarithmic.
    const heights=new Map<string,number>(),expanded=new Set<string>();
    let sums=new Float64Array(1);
    function add(i:number,delta:number){
      for(let n=i+1;n<sums.length;n+=n&-n)sums[n]+=delta;
    }
    function top(i:number){
      let value=i*step;
      for(let n=i;n>0;n-=n&-n)value+=sums[n];
      return value;
    }
    function at(y:number){
      if(y<0)return -1;
      if(!items.length)return 0;
      // Descend the same Fenwick tree used for height corrections.
      // Include the regular pitch even for an unmeasured block.
      let i=0;
      for(let bit=1<<(31-Math.clz32(items.length));bit>0;bit>>=1){
        const next=i+bit;
        if(next>items.length)continue;
        const height=bit*step+sums[next];
        if(height<=y){y-=height;i=next}
      }
      return i;
    }
    function geometry(){
      const css=getComputedStyle(nav);
      gap=parseFloat(css.getPropertyValue('--question-gap'));
      step=gap+2*parseFloat(css.getPropertyValue('--vertical'))+parseFloat(css.getPropertyValue('--question-line'));
      width=nav.clientWidth;
    }
    function size(){box.style.height=top(items.length)+'px'}
    function arrange(){
      for(const {view} of buttons.values()){
        const y=top(view.index)+'px';
        if(view.card.style.top!==y)view.card.style.top=y;
      }
    }
    function fit(cells:Cell[]){
      if(!cells.length||!nav.clientWidth)return;
      h.measure(cells.map(cell=>cell.view));
      const y=nav.getBoundingClientRect().top-box.getBoundingClientRect().top;
      const anchor=Math.max(0,at(y)),before=top(anchor);
      let changed=false;
      for(const {view,item} of cells){
        const height=view.card.offsetHeight;
        if(!height)continue;
        const key=item.version,next=height+gap,prior=heights.get(key)??step;
        if(prior===next)continue;
        if(next===step)heights.delete(key);else heights.set(key,next);
        add(view.index,next-prior);changed=true;
      }
      if(changed){
        const scroll=nav.scrollTop;
        size();arrange();
        nav.scrollTop=scroll+(top(anchor)-before);
      }
    }
    let mountedFrom=0,mountedTo=0;
    function uncovered(){
      if(!items.length||!box.isConnected)return false;
      const rail=nav.getBoundingClientRect(),y=rail.top-box.getBoundingClientRect().top;
      if(y>=top(items.length)||y+rail.height<=0)return false;
      return (mountedFrom>0&&y<top(mountedFrom))||
        (mountedTo<items.length&&y+rail.height>top(mountedTo));
    }
    function mark(cell:Cell,pressed:boolean){
      if(cell.pressed===pressed)return;
      const {card,row}=cell.view;
      row.setAttribute('aria-pressed',String(pressed));row.setAttribute('aria-current',String(pressed));
      card.classList.toggle('selected',pressed);cell.pressed=pressed;
    }
    function change(prompt:string,pressed:boolean){
      const cell=buttons.get(prompt);if(cell)mark(cell,pressed);
    }
    function paint(selected:string,ahead:number,query?:RegExp,hit?:Occurrence){
      if(!box.isConnected||!items.length||!nav.clientWidth)return;
      const view=nav.getBoundingClientRect(),y=view.top-box.getBoundingClientRect().top;
      const first=Math.max(0,at(y)),end=Math.min(items.length,at(y+view.height)+1);
      // Keep a covered viewport on the same set of real buttons. Refill
      // a screen at once as either edge reaches the three-row margin.
      const covered=first<end&&(!mountedFrom||mountedFrom+3<=first)&&
        (mountedTo===items.length||end+3<=mountedTo);
      const from=covered?mountedFrom:Math.max(0,at(y-view.height)-3);
      const to=covered?mountedTo:Math.min(items.length,at(y+2*view.height)+4);
      // Visible rows first. A fast flick looks further ahead, never
      // through the intervening rows of a jump. Repaint drops old work.
      if(first<=end){
        for(let i=first;i<end;i++)prepare(items[i]);
        const extra=Math.max(2,Math.abs(ahead));
        for(let n=0;n<extra;n++){
          const lead=ahead<0?first-n-1:end+n,other=ahead<0?end+n:first-n-1;
          if(items[lead])prepare(items[lead]);
          if(n<2&&items[other])prepare(items[other]);
        }
      }
      const keep=new Map<string,Cell>(),measure:Cell[]=[],match=query&&new RegExp(query.source,'iu');
      // A quick round trip must not detach the keyboard target. Preserve
      // at most its own card, never the intervening pages or a stale binding.
      const active=(nav.getRootNode() as ShadowRoot).activeElement;
      let pin=-1;
      if(box.contains(active))for(const {view,item} of buttons.values()){
        if(view.card.contains(active)&&items[view.index]?.version===item.version){pin=view.index;break}
      }
      if(pin>=0&&pin<from)mount(pin);
      for(let i=from;i<to;i++)mount(i);
      if(pin>=to)mount(pin);
      function mount(i:number){
        const item=items[i],pressed=item.prompt===selected;
        let cell=buttons.get(item.prompt);
        if(cell?.item.version!==item.version){
          cell?.view.card.remove();
          const view=h.make(item.prompt,i,()=>select(item),()=>{
            if(view.card.classList.contains('full'))expanded.add(item.version);else expanded.delete(item.version);
            fit([{view,item}]);
          });
          view.question=view.heading.textContent=item.question;
          if(expanded.has(item.version))h.expand(view,true);
          view.row.onfocus=view.row.onpointerenter=()=>focus(item);
          cell={item,view,ordinal:-1};measure.push(cell);
        }else if(cell.view.index!==i){
          cell.view.index=i;cell.view.measured=0;measure.push(cell);
        }else if(!cell.view.measured)measure.push(cell);
        mark(cell,pressed);
        const at=hit?.saved?.version===item.version&&hit.part==='question'?hit.at:-1;
        if(cell.query!==match?.source||cell.ordinal!==at){
          const v=cell.view;cell.query=match?.source;cell.ordinal=at;
          v.hits=match?Array.from(occurrences(item.question,match),m=>[m.index,m.index+m[0].length]):[];
          v.row.classList.toggle('matched',v.hits.length>0);
          h.paintMatch(v);
          if(at>=0&&v.preview&&!v.card.classList.contains('full')){
            h.expand(v,true);expanded.add(item.version);h.paintMatch(v);measure.push(cell);
          }
        }
        keep.set(item.prompt,cell);
      }
      for(const [id,cell] of buttons)if(!keep.has(id))cell.view.card.remove();
      // Insert predecessors before retained buttons. Appending them would
      // invert keyboard and assistive reading order after an upward flick.
      let cursor=box.firstElementChild;
      for(const {view} of keep.values()){
        if(view.card===cursor)cursor=cursor.nextElementSibling;
        else box.insertBefore(view.card,cursor);
      }
      mountedFrom=from;mountedTo=to;
      buttons=keep;arrange();fit(measure);
      if(hit?.saved&&hit.part==='question'){
        const v=buttons.get(hit.saved.prompt)?.view;
        v?.heading.querySelector('mark[data-at="'+hit.at+'"]')?.classList.add('current');
      }
    }
    function set(list:Meta[]){
      if(!list.length){
        box.remove();box.replaceChildren();buttons.clear();heights.clear();expanded.clear();
        items=[];sums=new Float64Array(1);return;
      }
      if(box.isConnected&&items.length===list.length&&list.every((item,i)=>item===items[i]))return;
      if(!items.length)geometry();
      mountedFrom=mountedTo=0;
      items=list;sums=new Float64Array(list.length+1);
      if(heights.size||expanded.size){
        const keys=new Set(items.map(m=>m.version));
        for(const key of heights.keys())if(!keys.has(key))heights.delete(key);
        for(const key of expanded)if(!keys.has(key))expanded.delete(key);
        items.forEach((m,i)=>{const known=heights.get(m.version);if(known)add(i,known-step)});
      }
      size();
      if(side==='prev'&&box!==nav.firstChild)nav.prepend(box);
      if(side==='next'&&box!==nav.lastChild)nav.append(box);
    }
    function resize(){
      if(!items.length||!nav.clientWidth)return;
      const prior=step,w=width,y=nav.getBoundingClientRect().top-box.getBoundingClientRect().top;
      const anchor=Math.max(0,at(y)),before=top(anchor);
      geometry();
      mountedFrom=mountedTo=0;
      if(width===w&&step===prior)return;
      heights.clear();sums.fill(0);
      for(const {view} of buttons.values())view.measured=0;
      const scroll=nav.scrollTop;
      size();nav.scrollTop=scroll+(top(anchor)-before);
    }
    function reveal(id:string){
      const i=items.findIndex(m=>m.prompt===id);
      if(i<0)return;
      nav.scrollTop+=box.getBoundingClientRect().top-nav.getBoundingClientRect().top+top(i)-nav.clientHeight/2;
    }
    return {box,set,paint,change,uncovered,reveal,resize,get items(){return items},get step(){return step},get height(){return top(items.length)}};
  }
  export function create(nav:HTMLElement,root:ShadowRoot,h:Hooks){
    const host=root.host;
    const pane=document.createElement('article'),notice=document.createElement('div');
    pane.tabIndex=0;pane.className='saved-answer';pane.hidden=notice.hidden=true;
    notice.className='saved-issue';notice.setAttribute('role','status');root.append(pane,notice);
    let access:Access|undefined,token=0,historyEpoch='',persistent=false,indexed=false;
    let live:Turn[]=[],busy=false,chosen:Meta|undefined,choice=0,search:RegExp|undefined;
    let requested:{target:Meta;automatic:boolean}|undefined;
    const index=new Map<string,Meta>(),hot=new Map<string,Row>(),loads=new Map<string,Promise<Row|undefined>>();
    const points=new Map<string,Promise<Row|undefined>>();
    let cursor:Occurrence|undefined;
    const positions=new Map<string,Position>();
    let pumping=false,collecting=false;
    const paused=new WeakSet<Element>(),prefetch=new Map<string,Meta>();
    // A cleared page may save *new* replies. Remounting an already
    // cleared pair in the same tab must never repopulate its disk row.
    const cleared=new Map<string,Set<string>>();
    let memory=0,draw=0,timer=0,work=0;
    const seen=new Map<string,{turn:Turn;prev:string|null;next:string|null}>();
    const dirty=new Map<string,Turn>();
    type Pending=Row & {verifyOnly?:boolean};
    const outbox=new Map<string,Pending>(),checked=new Set<string>();
    let retryWrite=0,retryList=0;
    const head=strip('prev',nav,h,m=>select(m,'prev'),prepare,focus),tail=strip('next',nav,h,m=>select(m,'next'),prepare,focus);
    function allowed(epoch=token){
      if(!access||epoch!==token)return;
      const now=h.access();
      if(now&&now.scope===access.scope&&now.branch===access.branch&&now.key===access.key)return now;
    }
    function request(action:string,data:object={},now=allowed()):Promise<Result|undefined>{
      if(!now)return Promise.resolve(undefined);
      try{return Promise.resolve(h.send({op:'history',action,...now,private:true,historyEpoch,...data}) as Promise<Result>|undefined)
        .catch(()=>undefined)}catch{return Promise.resolve(undefined)}
    }
    function message(full=false){
      notice.textContent=full?h.label('本机空间不足，这批问答未保存','Not enough space to save this batch'):
        h.label('这批问答未能在本机核实，仍可从网页加载','Local copy unavailable. Web loading remains active.');
      notice.hidden=false;clearTimeout(timer);timer=window.setTimeout(()=>notice.hidden=true,6000);
    }
    function putHot(item:Row){
      if(search)h.changed();
      const old=hot.get(item.prompt);
      if(old){memory-=old.body.length;hot.delete(item.prompt)}
      memory+=item.body.length;hot.set(item.prompt,item);
      while(hot.size>1&&(memory>(persistent?3:12)*1024*1024||hot.size>(persistent?96:1024))){
        const id=hot.keys().next().value!;
        memory-=hot.get(id)!.body.length;hot.delete(id);
        if(indexed&&!persistent)index.delete(id);
      }
    }
    let windows=0;
    async function matches(m:Meta,row:Row|undefined){
      return row&&row.prompt===m.prompt&&row.reply===m.reply&&row.question===m.question&&
        row.version===m.version&&await fingerprint(row)===m.version?row:undefined;
    }
    const ref=({prompt,version}:Meta)=>({prompt,version});
    function pump(){
      if(!prefetch.size||windows>=2)return;
      // Interleave adjacent rows across two independent requests. A slow
      // first answer cannot hold the very next choice behind its disk read.
      const count=2-windows,batches:Meta[][]=Array.from({length:count},()=>[]);
      let n=0;
      for(const [version,m] of prefetch){
        prefetch.delete(version);
        if(!loads.has(version)&&!points.has(version)&&hot.get(m.prompt)?.version!==version&&index.get(m.prompt)?.version===version)
          batches[n++%count].push(m);
        if(n===count*12)break;
      }
      for(const group of batches)if(group.length)prefetchGroup(group);
    }
    function prefetchGroup(group:Meta[]){
      const epoch=token,[first,...rest]=group;
      windows++;
      const batch=request('get',{...ref(first),near:rest.map(ref)}).then(result=>
        result?.ok&&epoch===token?new Map(result.rows?.map(r=>[r.prompt,r])):undefined);
      const reads=group.map(m=>{
        // A click can consume its own digest immediately. select() rechecks
        // access and the selected version before publishing the answer.
        const read=batch.then(rows=>matches(m,rows?.get(m.prompt))).catch(()=>undefined);
        loads.set(m.version,read);return read;
      });
      void Promise.all(reads).then(rows=>{
        if(epoch!==token)return;
        for(const m of group)loads.delete(m.version);
        windows--;
        // Commit only this bounded background batch under a fresh access
        // check. No async boundary between the check and the last write.
        if(!allowed(epoch))return;
        for(const row of rows)if(row&&index.get(row.prompt)?.version===row.version)putHot(row);
        pump();
      });
    }
    function prepare(m:Meta){
      if(!persistent||hot.get(m.prompt)?.version===m.version||loads.has(m.version))return;
      prefetch.set(m.version,m);
    }
    function focus(m:Meta){
      if(!persistent||index.get(m.prompt)?.version!==m.version||hot.get(m.prompt)?.version===m.version)return;
      if(!loads.has(m.version)&&!points.size){prefetch.delete(m.version);void warm(m)}
    }
    function warm(m:Meta):Promise<Row|undefined>{
      const found=hot.get(m.prompt);
      if(found?.version===m.version)return Promise.resolve(found);
      if(!persistent)return Promise.resolve(undefined);
      const existing=loads.get(m.version),epoch=token,stamp=choice;
      // Give an in-flight viewport one frame to finish. Only a still-current
      // click can bypass it. No timer or extra read for hover or idle rows.
      if(existing)return new Promise(resolve=>{
        let started=false;
        const demand=()=>{
          if(started)return;
          started=true;
          if(stamp!==choice||requested?.target!==m||!allowed(epoch)||index.get(m.prompt)?.version!==m.version)
            return resolve(undefined);
          void pointRead(m).then(resolve);
        };
        const timer=window.setTimeout(demand,16);
        void existing.then(row=>{clearTimeout(timer);if(row)resolve(row);else demand()});
      });
      return pointRead(m);
    }
    function pointRead(m:Meta):Promise<Row|undefined>{
      const current=points.get(m.version);
      if(current)return current;
      const epoch=token;
      const req=request('get',{...ref(m),preview:true}).then(async value=>{
        // A transient point failure says nothing about the original
        // viewport read. Leave that verified result eligible for selection.
        if(epoch===token&&transient(value))return loads.get(m.version);
        const row=await matches(m,value?.item);
        if(!row||!allowed(epoch)||index.get(m.prompt)?.version!==m.version)return;
        putHot(row);return row;
      }).catch(()=>undefined).finally(()=>{if(epoch===token){points.delete(m.version);pump()}});
      points.set(m.version,req);return req;
    }
    function layout(){
      if(!chosen)return;
      const area=h.layout();if(!area)return;
      const {box,wide,scale}=area;
      Object.assign(pane.style,{top:box.top+'px',left:box.left+'px',width:box.width+'px',height:box.height+'px',
        fontSize:16*scale/100+'px'});
      pane.classList.toggle('wide',wide);
    }
    let lastScroll=0,lastAt=0,lookahead=0;
    function paint(){
      if(draw){cancelAnimationFrame(draw);draw=0}
      if(!access||!head.items.length&&!tail.items.length){prefetch.clear();return}
      const at=performance.now(),scroll=nav.scrollTop,delta=scroll-lastScroll;
      if(delta){
        const elapsed=Math.max(16,at-lastAt);
        // At most one screen beyond the leading edge. Neither a rail
        // resize nor a distant jump can enqueue a whole conversation.
        const step=head.step||tail.step;
        const rows=Math.min(12,Math.ceil(nav.clientHeight/step),Math.ceil(Math.abs(delta)/step*90/elapsed));
        lookahead=Math.sign(delta)*rows;lastScroll=scroll;lastAt=at;
      }else if(at-lastAt>150)lookahead=0;
      const id=chosen?.prompt||'';
      prefetch.clear();head.paint(id,lookahead,search,cursor);tail.paint(id,lookahead,search,cursor);pump();
    }
    function redraw(){
      if(!access||draw)return;
      draw=requestAnimationFrame(()=>{draw=0;paint()});
    }
    function scrolled(){if(nav.scrollTop!==lastScroll)redraw()}
    nav.addEventListener('scroll',scrolled,{passive:true});
    let mounting:HTMLElement|undefined;
    const sizes=new ResizeObserver(entries=>{
      if(mounting?.offsetHeight&&entries.some(e=>e.target===mounting)&&allowed())rebuild();
      if(entries.some(e=>e.target===nav)){head.resize();tail.resize();layout();redraw()}
    });sizes.observe(nav);
    function watchMount(body?:HTMLElement){
      if(mounting===body)return;
      if(mounting)sizes.unobserve(mounting);
      mounting=body;
      if(body)sizes.observe(body);
    }
    function dismiss(){
      choice++;requested=undefined;releaseDisplay();
    }
    function keepPosition(){
      if(chosen&&!pane.hidden){
        const inner:TurndeckReading.InnerOffset[]=[],other:[number,number,number][]=[];
        pane.querySelectorAll('pre').forEach((el,i)=>{
          if(el.scrollLeft||el.scrollTop)inner.push([i,el.textContent.length,el.scrollLeft,el.scrollTop]);
        });
        pane.querySelectorAll('table,math').forEach((el,i)=>{
          if(el.scrollLeft||el.scrollTop)other.push([i,el.scrollLeft,el.scrollTop]);
        });
        const y=pane.scrollTop;
        const box=pane.getBoundingClientRect();
        const line=TurndeckReading.textAnchor(box,n=>pane.contains(n),root)??
          (!y?firstLine(pane,box.top,box.height):undefined);
        const mark=markAt(pane,line);
        const pos={y,inner,other,mark};
        positions.set(chosen.version,pos);
        return pos;
      }
    }
    function releaseDisplay(){
      watchMount();keepPosition();
      if(chosen)h.cover(false);
      chosen=undefined;pane.hidden=true;pane.replaceChildren();
      if(!requested)pane.removeAttribute('aria-busy');
      pane.removeAttribute('aria-label');delete pane.dataset.prompt;
      host.removeAttribute('data-saved-answer');redraw();
    }
    pane.addEventListener('scroll',()=>{if(chosen&&!pane.hidden)h.remember()},{passive:true,capture:true});
    function place(){
      if(chosen&&!pane.hidden&&allowed()){
        return {prompt:chosen.prompt,reply:chosen.reply,...keepPosition()!};
      }
    }
    // The visible or explicitly requested saved answer is the current
    // reading destination, independent of the underlying native window.
    // A verified version still belongs to the reader after its native
    // body has taken over. A later virtual eviction may use that copy again.
    function owns(turn:Turn|undefined){
      if(!turn?.promptId||!turn.replyId||turn.ambiguous||!allowed())return false;
      const m=index.get(turn.promptId);
      return m?.reply===turn.replyId&&m.question===turn.question;
    }
    function destination(){
      const target=requested?.target??chosen;
      if(!target||!allowed()||index.get(target.prompt)?.version!==target.version)return;
      const pos=chosen?.version===target.version?keepPosition():positions.get(target.version);
      return {prompt:target.prompt,reply:target.reply,question:target.question,mark:pos?.mark,
        place:pos&&{y:pos.y,left:0,inner:pos.inner}};
    }
    function renderBody(row:Row){
      const {parts,shared,media,source}=JSON.parse(row.body) as Missing & {parts:Part[];shared?:string[]};
      const body=document.createElement('div');body.className='saved-body';
      if(shared?.length){
        const label=document.createElement('div');label.className='saved-shared';
        label.textContent=h.label('共同回应 ','Shared response · ')+shared.length;body.append(label);
      }
      for(const part of parts)body.append(restore(part));
      if(!body.textContent?.trim())throw Error('Empty answer');
      if(media||source){
        // Keep the reader aware of omissions without persisting a media
        // URL, a signed link or an invented link to a different target.
        const note=document.createElement('small');
        note.className='saved-omission';
        const what=media&&source?h.label('媒体和部分链接','Media and some links'):
          media?h.label('媒体','Media'):h.label('部分链接','Some links');
        note.textContent=what+h.label('仅在原对话中可用',' are only available in the original conversation');
        body.append(note);
      }
      return body;
    }
    function display(body:HTMLElement,row:Row,y:number){
      layout();pane.replaceChildren(body);
      pane.setAttribute('aria-label',row.question);pane.dataset.prompt=row.prompt;
      pane.hidden=false;pane.scrollTop=y;
      const {inner,other,mark}=positions.get(row.version)??{};
      if(inner?.length)TurndeckReading.restoreInner(inner,wrapped=>pane.querySelectorAll(wrapped?'div:has(> code)':'pre'));
      if(other?.length){
        const boxes=pane.querySelectorAll('table,math');
        for(const [i,x,y] of other)boxes[i]?.scrollTo(x,y);
      }
      const anchor=anchorAt(pane,mark);
      const line=anchor&&TurndeckReading.lineTop(anchor);
      if(anchor&&line!==undefined){
        const target=pane.scrollTop+line-pane.getBoundingClientRect().top-anchor.dy;
        pane.scrollTop=target;
        // A short copy cannot scroll through its own top inset. Move only
        // its flow origin by the unmet distance. The next body starts fresh.
        if(mark?.offset===-2&&pane.scrollHeight<=pane.clientHeight&&Math.abs(target)>.5){
          body.style.position='relative';
          body.style.top=-target+'px';
        }
      }
      if(search)h.changed();
    }
    function stillWanted(m:Meta,automatic:boolean){
      if(!automatic)return true;
      const place=h.resume();
      return place?.prompt===m.prompt&&place.reply===m.reply&&(!place.question||place.question===m.question);
    }
    function select(m:Meta,side:'prev'|'next',y=positions.get(m.version)?.y??0,origin:'card'|'find'|'resume'='card'){
      const automatic=origin==='resume';
      const accessNow=allowed();
      if(!accessNow||index.get(m.prompt)?.version!==m.version||live.some(t=>t.promptId===m.prompt))return;
      const stamp=++choice,epoch=token;
      if(chosen?.version===m.version&&!pane.hidden){
        // Re-selecting the still visible answer cancels a slower choice
        // without rebuilding its DOM, losing a selection or rewinding it.
        requested=undefined;pane.removeAttribute('aria-busy');
        if(!automatic){h.remember();h.start(side,origin)}
        return;
      }
      requested={target:m,automatic};
      const read=(row?:Row,immediate?:Access)=>{
        if(stamp!==choice)return;
        // Only a synchronous hot hit shares the click's access check.
        // Every async completion must verify the current page again.
        const current=immediate??allowed(epoch);
        if(!current)return;
        if(!stillWanted(m,automatic)||index.get(m.prompt)?.version!==m.version){
          requested=undefined;pane.removeAttribute('aria-busy');return;
        }
        try{
          if(row&&row.version===m.version){
            // Publish selection and body together. Until verification completes
            // the old selection keeps its own label, contents and position.
            const body=renderBody(row),previous=chosen;
            const native=immediate?undefined:live.find(t=>t.promptId===m.prompt);
            watchMount(native&&shell(m,native));keepPosition();requested=undefined;chosen=m;
            pane.removeAttribute('aria-busy');h.cover(true);
            if(!previous)host.setAttribute('data-saved-answer','');
            display(body,row,y);
            // A reselection is not a viewport change. Preserve the pane,
            // scroll work and real buttons under the pointer.
            if(!automatic&&previous&&!draw&&nav.scrollTop===lastScroll){
              head.change(previous.prompt,false);tail.change(previous.prompt,false);
              (side==='prev'?head:tail).change(m.prompt,true);
            }else if(!automatic||!immediate)paint();
            if(!automatic)h.remember();
            if(persistent)void request('touch',ref(m),current);
            return;
          }
        }catch{}
        // Failure of this read does not disprove its verified neighbours or
        // revoke the current selection. Leave the same target retryable.
        requested=undefined;pane.removeAttribute('aria-busy');message();
      };
      const ready=hot.get(m.prompt);
      // Synchronous auto-resume runs inside rebuild(), which paints below.
      if(ready?.version===m.version)read(ready,accessNow);
      else{
        pane.setAttribute('aria-busy','true');
        void warm(m).then(read);
      }
      if(!automatic)h.start(side,origin);
    }
    // Layout and text can arrive in either order. Keep a verified copy
    // only for the same question and reply, never across a revision.
    function shell(dest:Meta,native:Turn){
      const body=native.assistant;
      return native.virtualized&&!native.ambiguous&&native.question===dest.question&&
        native.replyId===dest.reply&&body?.closest('[data-td-answer]')&&
        (!body.offsetHeight||TurndeckTranscript.responseOf(native)==='waiting')?body:undefined;
    }
    function handoff(dest:Meta,native:Turn){
      if(native.ambiguous||native.question!==dest.question)return;
      const pos=native.replyId===dest.reply?positions.get(dest.version):undefined;
      h.live(native,{y:pos?.y??0,left:0,inner:pos?.inner,anchor:anchorAt(native,pos?.mark)});
    }
    function rebuild(previous=live,railTop?:number){
      if(!access)return;
      const old=head.height,first=head.items[0]?.prompt??previous[0]?.promptId;
      const before=chain(live,index,'prev',head.items),after=chain(live,index,'next');
      head.set(before);tail.set(after);
      // Re-linking a neighbour can replace the metadata object without
      // changing the verified prompt and reply.
      function linked(target:Meta){
        const item=index.get(target.prompt);
        return item?.version===target.version&&(before.includes(item)||after.includes(item));
      }
      const delta=head.height-old;
      // The browser may clamp the rail to zero between native removal
      // and saved insertion. Reuse the pre-removal coordinate only when
      // the two sources agree on the first question.
      if(delta){
        const same=first===(before[0]?.prompt??live[0]?.promptId);
        nav.scrollTop=same&&railTop!==undefined?railTop:nav.scrollTop+delta;
      }
      if(requested){
        const {target:dest,automatic}=requested,native=live.find(t=>t.promptId===dest.prompt);
        if(!stillWanted(dest,automatic)){
          choice++;requested=undefined;pane.removeAttribute('aria-busy');
        }else if(native){
          const waiting=shell(dest,native);
          if(waiting)watchMount(waiting);
          else{dismiss();handoff(dest,native)}
        }else if(!linked(dest)){
          choice++;requested=undefined;pane.removeAttribute('aria-busy');
        }
      }
      if(chosen){
        const native=live.find(t=>t.promptId===chosen!.prompt);
        const waiting=native&&shell(chosen,native);
        if(waiting){
          watchMount(waiting);
        }else if(native){
          const dest=chosen;
          // A native refresh of A can arrive while B is being read. The
          // automatic handoff of A is not a third selection cancelling B.
          const pending=requested,stamp=choice;
          releaseDisplay();requested=undefined;
          try{handoff(dest,native)}finally{if(choice===stamp)requested=pending}
        }else if(!linked(chosen))releaseDisplay();
      }
      if(!chosen&&!requested){
        const target=h.resume();
        if(target){
          const m=index.get(target.prompt);
          if(m&&m.reply===target.reply&&(!target.question||target.question===m.question)){
            const rail=before.includes(m)?head:after.includes(m)?tail:undefined;
            if(rail){
              if(target.mark||!positions.has(m.version))positions.set(m.version,{y:target.y,inner:target.inner,mark:target.mark});
              // Only an opening bookmark requests navigation. A virtual
              // eviction must not scroll back to the selected answer.
              if(target.reveal)rail.reveal(m.prompt);
              select(m,rail===head?'prev':'next',target.y,'resume');
            }
          }
        }
      }
      paint();if(search)h.changed();
    }
    function pause(turns:Turn[]){
      for(const t of turns)if(t.assistant)paused.add(t.assistant);
    }
    function reset(block=false,stop=false){
      if(stop)pause(live);
      if(block&&access){
        const omitted=cleared.get(access.scope)??new Set<string>();
        for(const m of index.values())omitted.add(JSON.stringify([m.prompt,m.reply]));
        for(const t of live)if(t.promptId&&t.replyId)omitted.add(JSON.stringify([t.promptId,t.replyId]));
        cleared.set(access.scope,omitted);
      }
      dismiss();token++;cancelAnimationFrame(draw);draw=0;clearTimeout(work);work=0;clearTimeout(timer);
      access=undefined;memory=0;historyEpoch='';persistent=indexed=false;notice.hidden=true;
      head.set([]);tail.set([]);seen.clear();dirty.clear();hot.clear();index.clear();loads.clear();positions.clear();outbox.clear();
      live=[];search=undefined;cursor=undefined;notice.textContent='';
      clearTimeout(retryWrite);clearTimeout(retryList);retryWrite=retryList=0;
      lastScroll=lastAt=lookahead=windows=0;prefetch.clear();points.clear();checked.clear();pumping=collecting=false;
    }
    const transient=(result?:Result)=>!result||result.error==='storage';
    function flush(attempt=0){
      if(pumping||retryWrite||!persistent||!outbox.size||!allowed())return;
      pumping=true;
      const epoch=token,items:Pending[]=[];
      let chars=0;
      for(const item of outbox.values()){
        if(items.length&&(items.length>=32||chars+item.body.length>512*1024))break;
        items.push(item);chars+=item.body.length;
      }
      void request('put',{items}).then(result=>{
        if(epoch!==token)return;
        pumping=false;
        if(transient(result)&&attempt<2&&allowed(epoch)){
          retryWrite=window.setTimeout(()=>{retryWrite=0;flush(attempt+1)},attempt?320:60);
          return;
        }
        // A callback acknowledges only its own immutable snapshot. A newer
        // answer queued while the transaction was open must still be sent.
        for(const item of items)if(outbox.get(item.prompt)===item){
          outbox.delete(item.prompt);
          if(result?.ok)checked.add(item.version);
        }
        if(result?.error==='stale'||result?.error==='denied'){outbox.clear();persistent=false;return}
        if(!result?.ok&&result?.error!=='stale')message(result?.error==='quota');
        flush();
      });
    }
    async function collectChunk(){
      work=0;
      if(!allowed())return;
      collecting=true;
      const epoch=token,start=performance.now(),jobs:Promise<{row:Row;turn:Turn}>[]=[];
      for(const [id,turn] of dirty){
        dirty.delete(id);
        const link=seen.get(id);
        if(link?.turn!==turn||!turn.user.isConnected||busy&&turn===live.at(-1))continue;
        try{
          const body=capture(turn);
          if(!body)continue;
          const base={prompt:id,reply:turn.replyId!,question:turn.question,body,at:Date.now(),prev:link.prev,next:link.next};
          jobs.push(fingerprint(base).then(version=>({row:{...base,version},turn})));
        }catch{}
        if(jobs.length>=24||performance.now()-start>=3)break;
      }
      const rows=await Promise.all(jobs).catch(()=>[]);
      if(epoch!==token)return;
      collecting=false;
      if(!allowed(epoch))return;
      let update=false;
      for(const {row,turn} of rows){
        // Capture required a complete, attached answer. Its virtual window
        // may have moved during the digest. A newer mount still wins.
        if(dirty.has(row.prompt))continue;
        const current=seen.get(row.prompt);
        if(current){
          if(current.turn!==turn||current.prev!==row.prev||current.next!==row.next||
             !turn.virtualized&&!turn.user.isConnected)continue;
        }else if(!turn.virtualized||turn.user.isConnected||live.some(t=>t.promptId===row.prompt))continue;
        const prior=index.get(row.prompt),{body,at,...meta}=row;
        // Regenerating the answer at the first mounted question does
        // not remove its verified ancestors. Never carry descendants of
        // an amended answer across that boundary.
        if(prior?.question===row.question)meta.prev??=prior.prev;
        if(prior?.version===row.version)meta.next??=prior.next;
        const changed=prior?.version!==row.version||prior.prev!==meta.prev||prior.next!==meta.next;
        if(changed){
          update=true;index.set(row.prompt,meta);
        }
        if((changed||persistent&&!checked.has(row.version)&&!outbox.has(row.prompt))&&
           (!indexed||persistent)&&!paused.has(turn.assistant!)&&
           !cleared.get(access!.scope)?.has(JSON.stringify([row.prompt,row.reply])))
          outbox.set(row.prompt,{...row,...meta,verifyOnly:!changed});
        putHot({...row,...meta});
      }
      if(update&&index.size>live.length)rebuild();
      if(dirty.size)queue();
      flush();
    }
    function queue(mounted=false){
      if(collecting||!dirty.size||work===-1)return;
      // A virtualized reply can disappear on the very next task. Read
      // one bounded batch after the DOM mutations, before the host recycles it.
      if(mounted){
        clearTimeout(work);work=-1;
        queueMicrotask(()=>{if(work===-1)void collectChunk()});
      }else if(!work)work=window.setTimeout(()=>void collectChunk(),0);
    }
    function refresh(turns:Turn[],generating:boolean,railTop?:number){
      const now=h.access();
      if(!now){if(access)reset();return}
      if(!access||access.scope!==now.scope||access.branch!==now.branch){
        reset();access=now;
        const epoch=token;
        const place=h.resume();
        const resume=place&&{prompt:place.prompt,reply:place.reply};
        const open=(attempt:number):void=>{void request('index',{resume}).then(async result=>{
          if(!allowed(epoch))return;
          if(transient(result)&&attempt<2){
            retryList=window.setTimeout(()=>{retryList=0;open(attempt+1)},attempt?320:60);
            return;
          }
          indexed=true;
          persistent=!!(result?.ok&&result.historyEpoch&&['limited','forever'].includes(result.mode||''));
          if(!persistent){outbox.clear();return}
          historyEpoch=result!.historyEpoch!;
          for(const m of result!.items??[]){
            const recent=index.get(m.prompt);
            if(!recent)index.set(m.prompt,m);
            else if(recent.question===m.question){
              recent.prev??=m.prev;
              if(recent.version===m.version)recent.next??=m.next;
              const pending=outbox.get(m.prompt);
              if(pending)Object.assign(pending,recent,{verifyOnly:recent.version===m.version&&recent.prev===m.prev&&recent.next===m.next});
            }
          }
          if(resume&&result?.item){
            const m=index.get(resume.prompt);
            const row=m&&await matches(m,result.item).catch(()=>undefined);
            if(!allowed(epoch))return;
            if(row&&index.get(row.prompt)?.version===row.version)putHot(row);
          }
          rebuild();flush();
        })};
        open(0);
      }
      const prior=live,wasBusy=busy;
      live=turns;busy=generating;
      const next=new Set<string>();
      for(let i=0;i<turns.length;i++){
        const t=turns[i],id=t.promptId;
        if(!id||!t.replyId||t.ambiguous||!t.user.isConnected)continue;
        next.add(id);
        const prev=turns[i-1]?.promptId??null,after=turns[i+1]?.promptId??null;
        const old=seen.get(id);
        if(old&&old.turn.assistant===t.assistant&&old.turn.replyId===t.replyId&&old.turn.question===t.question&&
          old.prev===prev&&old.next===after&&!(t===live.at(-1)&&!busy&&(wasBusy||old.turn.response!=='ready')))continue;
        seen.set(id,{turn:t,prev,next:after});
        if(!busy||i<turns.length-1)dirty.set(id,t);
      }
      for(const id of seen.keys())if(!next.has(id)){seen.delete(id);dirty.delete(id)}
      if(prior.length&&(head.items.length||tail.items.length||index.size))rebuild(prior,railTop);
      queue(!!turns[0]?.virtualized&&!!prior.length&&turns[0].promptId!==prior[0].promptId);
    }
    function invalidate(el:Element){
      // A streaming tail does not own earlier replies filling in place.
      if(!access||busy&&live.at(-1)?.answers.includes(el as HTMLElement))return;
      const t=live.find(t=>t.answers.includes(el as HTMLElement));
      if(t?.promptId){
        for(const peer of t.shared??[t]){
          if(!peer.promptId)continue;
          const saved=seen.get(peer.promptId);
          if(saved){saved.turn=peer;dirty.set(peer.promptId,peer)}
        }
        queue(t.virtualized&&t!==live.at(-1)&&index.get(t.promptId)?.reply!==t.replyId);
      }
    }
    const counts=new WeakMap<Row,{term:string;count:number;shared:boolean}>();
    function hits(term:RegExp|undefined,side:'prev'|'next',shared:Set<string>){
      search=term;
      const matches:Occurrence[]=[];
      if(term)for(const m of (side==='prev'?head:tail).items){
        const key={id:m.prompt,prompt:m.prompt,question:m.question,reply:m.reply,saved:m};
        let at=0;
        for(const _ of occurrences(m.question,term))matches.push({...key,at:at++,part:'question'});
        const row=hot.get(m.prompt);
        if(row?.version!==m.version)continue;
        let result=counts.get(row);
        if(result?.term!==term.source)try{
          const data=JSON.parse(row.body);
          result={term:term.source,count:passages(data.parts,term).length,shared:!!data.shared?.length};
          counts.set(row,result);
        }catch{continue}
        if(result.shared){
          if(shared.has(m.reply))continue;
          shared.add(m.reply);
        }
        for(let at=0;at<result.count;at++)matches.push({...key,at,part:'answer'});
      }
      redraw();return matches;
    }
    function highlight(hit?:Occurrence){
      cursor=hit?.saved?hit:undefined;
      if(!chosen||!search||pane.hidden||pane.hasAttribute('aria-busy'))return;
      const body=pane.querySelector('.saved-body');
      if(!body)return;
      const parts=[...body.childNodes].filter(n=>!(n instanceof Element&&n.matches('.saved-shared,.saved-omission')));
      const ranges=passages(parts,search).filter((r):r is Range=>!!r);
      const current=cursor?.saved?.version===chosen.version&&cursor.part==='answer'?ranges[cursor.at]:undefined;
      return {ranges,current,pane};
    }
    function find(hit:Occurrence){
      const m=hit.saved!;
      cursor=hit;
      const side=head.items.some(t=>t.prompt===m.prompt)?'prev':'next';
      (side==='prev'?head:tail).reveal(m.prompt);
      if(requested||chosen?.version!==m.version)select(m,side,undefined,'find');
      if(hit.part==='question'||chosen?.version===m.version)paint();
    }
    // A pointer can land before scroll dispatch anywhere on the rail. Only
    // break frame coalescing when the visible span has outrun real buttons.
    function ensureVisible(){if(head.uncovered()||tail.uncovered())paint()}
    function revealChosen(){
      if(!chosen)return;
      const row=nav.querySelector<HTMLElement>('.saved-question[aria-current=true]');
      if(row)row.scrollIntoView({block:'nearest'});
      else{
        head.reveal(chosen.prompt);tail.reveal(chosen.prompt);
      }
      ensureVisible();
    }
    return {refresh,invalidate,dismiss,reset,pause,hits,find,highlight,layout,place,destination,owns,ensureVisible,revealChosen,
      get mounting(){return mounting},get showing(){return !!chosen},get prompt(){return chosen?.prompt},get selecting(){return !!requested},get prefix(){return head.box.isConnected?1:0},
      get end(){return tail.box.isConnected?tail.box:null},
      dispose(){reset();sizes.disconnect();nav.removeEventListener('scroll',scrolled)}};
  }
}
