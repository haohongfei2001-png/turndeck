// Detached reading copies. Never put a cached node in the site's transcript,
// or pass a saved turn to a writer, a quote, the activity feed or a receipt.
namespace TurndeckArchive {
  type Turn=TurndeckTranscript.Turn;
  export type Meta={prompt:string;reply:string;version:string;question:string;prev:string|null;next:string|null};
  type Row=Meta & {body:string;at:number};
  type Result={ok:boolean;error?:string;mode?:string;historyEpoch?:string;items?:Meta[];item?:Row};
  export type Access={scope:string;branch:string;key:string;epoch:string;slot:string;previewToken:string;revision?:string};
  type Hooks={
    access:()=>Access|undefined;send:(request:object)=>Promise<unknown>|undefined;
    live:(item:Meta,y:number)=>void;start:(side:'prev'|'next',origin:'card'|'find')=>void;changed:()=>void;
    label:(cn:string,en:string)=>string;cover:(on:boolean)=>void;remember:()=>void;
    resume:()=>{prompt:string;reply:string;y:number;question?:string}|undefined;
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
  function capture(turn:Turn){
    if(!valid(turn))return;
    const parts:Part[]=[],missing:Missing={};
    for(const segment of turn.segments??[turn.assistant!]){
      if(segment.closest(TurndeckTranscript.inactive))return;
      const candidates=[...segment.querySelectorAll('.markdown,[data-dil-response]')];
      const blocks=candidates
        .filter(el=>!el.parentElement?.closest('.markdown,[data-dil-response]')&&!el.closest(TurndeckTranscript.inactive));
      for(const el of candidates.length?blocks:[segment]){
        const part=encode(el,missing);
        if(part)parts.push(part);
      }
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
  function chain(live:Turn[],index:Map<string,Meta>,side:'prev'|'next'){
    const result:Meta[]=[],edge=side==='prev'?live[0]:live.at(-1);
    if(!edge?.promptId||edge.ambiguous||!edge.replyId)return result;
    let point=index.get(edge.promptId);
    if(!point||point.reply!==edge.replyId||point.question!==edge.question)return result;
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
  function strip(side:'prev'|'next',nav:HTMLElement,select:(m:Meta)=>void,prepare:(m:Meta)=>void,focus:(m:Meta)=>void){
    const box=document.createElement('div');
    box.className='saved-list';box.setAttribute(side==='prev'?'data-saved-start':'data-saved-end','');
    const height=60;
    let items:Meta[]=[],buttons=new Map<string,HTMLButtonElement>();
    function paint(selected:string,ahead:number,query?:RegExp,current?:Occurrence){
      if(!box.isConnected||!items.length)return;
      const view=nav.getBoundingClientRect(),y=view.top-box.getBoundingClientRect().top;
      const from=Math.max(0,Math.floor((y-view.height)/height)-3);
      const to=Math.min(items.length,Math.ceil((y+2*view.height)/height)+3);
      // Visible rows first. A fast flick looks further ahead, never
      // through the intervening rows of a jump. Repaint drops old work.
      const first=Math.max(0,Math.floor(y/height)),end=Math.min(items.length,Math.ceil((y+view.height)/height));
      if(first<=end){
        for(let i=first;i<end;i++)prepare(items[i]);
        const extra=Math.max(2,Math.abs(ahead));
        for(let n=0;n<extra;n++){
          const lead=ahead<0?first-n-1:end+n,other=ahead<0?end+n:first-n-1;
          if(items[lead])prepare(items[lead]);
          if(n<2&&items[other])prepare(items[other]);
        }
      }
      const keep=new Map<string,HTMLButtonElement>();
      for(let i=from;i<to;i++){
        const item=items[i];
        let b=buttons.get(item.prompt);
        if(!b){
          b=document.createElement('button');b.type='button';b.dir='auto';b.className='saved-question';
          b.dataset.savedPrompt=item.prompt;
          const label=document.createElement('span');b.append(label);box.append(b);
        }
        b.style.top=(i*height)+'px';b.title=item.question;
        const label=b.firstElementChild as HTMLElement;
        const at=current?.saved?.version===item.version&&current.part==='question'?current.at:-1;
        if(label.textContent!==item.question||label.dataset.query!==(query?.source??'')||label.dataset.at!==String(at)){
          label.dataset.query=query?.source??'';label.dataset.at=String(at);
          const parts=document.createDocumentFragment();let start=0,n=0;
          if(query)for(const match of occurrences(item.question,query)){
            const mark=document.createElement('mark');mark.textContent=match[0];
            if(n++===at)mark.className='current';
            parts.append(item.question.slice(start,match.index),mark);start=match.index+match[0].length;
          }
          parts.append(item.question.slice(start));label.replaceChildren(parts);
          label.classList.toggle('revealed',at>=0);
          const active=label.querySelector<HTMLElement>('mark.current');
          if(active)label.scrollTop+=active.getBoundingClientRect().top-label.getBoundingClientRect().top;
        }
        b.onclick=e=>{if(e.isTrusted)select(item)};
        b.onfocus=b.onpointerenter=()=>focus(item);
        b.setAttribute('aria-pressed',String(item.prompt===selected));
        b.classList.toggle('matched',!!query&&query.test(item.question));
        keep.set(item.prompt,b);
      }
      for(const [id,b] of buttons)if(!keep.has(id))b.remove();
      buttons=keep;
    }
    function set(list:Meta[]){
      items=list;box.style.height=items.length*height+'px';
      if(!items.length){box.remove();box.replaceChildren();buttons.clear();return}
      if(side==='prev'&&box!==nav.firstChild)nav.prepend(box);
      if(side==='next'&&box!==nav.lastChild)nav.append(box);
    }
    function reveal(id:string){
      const at=items.findIndex(m=>m.prompt===id);
      if(at<0)return;
      nav.scrollTop+=box.getBoundingClientRect().top-nav.getBoundingClientRect().top+at*height-nav.clientHeight/2;
    }
    return {box,set,paint,reveal,get items(){return items}};
  }
  export function create(nav:HTMLElement,root:ShadowRoot,h:Hooks){
    const host=root.host;
    const pane=document.createElement('article'),notice=document.createElement('div');
    pane.tabIndex=0;pane.className='saved-answer';pane.hidden=notice.hidden=true;
    notice.className='saved-issue';notice.setAttribute('role','status');root.append(pane,notice);
    let access:Access|undefined,token=0,historyEpoch='',persistent=false,indexed=false;
    let live:Turn[]=[],busy=false,chosen:Meta|undefined,choice=0,search:RegExp|undefined;
    const index=new Map<string,Meta>(),hot=new Map<string,Row>(),loads=new Map<string,Promise<Row|undefined>>();
    let cursor:Occurrence|undefined;
    const positions=new Map<string,{y:number;inner:[number,number,number][]}>();
    let pumping=false,collecting=false;
    const paused=new WeakSet<Element>(),prefetch=new Map<string,Meta>();
    // A cleared page may save *new* replies. Remounting an already
    // cleared pair in the same tab must never repopulate its disk row.
    const cleared=new Map<string,Set<string>>();
    let memory=0,draw=0,timer=0,work=0;
    const seen=new Map<string,{turn:Turn;prev:string|null;next:string|null}>();
    const dirty=new Map<string,Turn>();
    const outbox=new Map<string,Row>();
    const head=strip('prev',nav,m=>select(m,'prev'),prepare,focus),tail=strip('next',nav,m=>select(m,'next'),prepare,focus);
    function allowed(epoch=token){
      if(!access||epoch!==token)return false;
      const now=h.access();
      return !!now&&now.scope===access.scope&&now.branch===access.branch&&now.key===access.key;
    }
    function request(action:string,data:object={}):Promise<Result|undefined>{
      const now=h.access();
      if(!now||!access||now.scope!==access.scope||now.branch!==access.branch)return Promise.resolve(undefined);
      try{return Promise.resolve(h.send({op:'history',action,...now,private:true,historyEpoch,...data}) as Promise<Result>|undefined)
        .catch(()=>undefined)}catch{return Promise.resolve(undefined)}
    }
    function message(full=false){
      notice.textContent=full?h.label('本机空间不足，这批问答未保存','Not enough space to save this batch'):
        h.label('这批问答未能在本机核实，仍可从网页加载','Local copy unavailable. Web loading remains active.');
      notice.hidden=false;clearTimeout(timer);timer=window.setTimeout(()=>notice.hidden=true,6000);
    }
    function putHot(item:Row){
      const old=hot.get(item.prompt);
      if(old){memory-=old.body.length;hot.delete(item.prompt)}
      memory+=item.body.length;hot.set(item.prompt,item);
      while(hot.size>1&&(memory>(persistent?3:12)*1024*1024||hot.size>(persistent?96:1024))){
        const id=hot.keys().next().value!;
        memory-=hot.get(id)!.body.length;hot.delete(id);
        if(indexed&&!persistent)index.delete(id);
      }
    }
    function pump(){
      while(prefetch.size&&loads.size<3){
        const m=prefetch.values().next().value!;
        prefetch.delete(m.version);
        if(index.get(m.prompt)?.version===m.version)void warm(m);
      }
    }
    function prepare(m:Meta){
      if(!persistent||hot.get(m.prompt)?.version===m.version||loads.has(m.version))return;
      prefetch.set(m.version,m);
    }
    function focus(m:Meta){
      if(!persistent||index.get(m.prompt)?.version!==m.version||hot.get(m.prompt)?.version===m.version)return;
      // Reserve one extra slot for the pointer or keyboard. Explicit
      // selections always skip the speculative queue, even on a slow disk.
      if(loads.size<4){prefetch.delete(m.version);void warm(m)}
    }
    function warm(m:Meta):Promise<Row|undefined>{
      const found=hot.get(m.prompt);
      if(found?.version===m.version)return Promise.resolve(found);
      if(!persistent)return Promise.resolve(undefined);
      const existing=loads.get(m.version);
      if(existing)return existing;
      const epoch=token;
      const req=request('get',{prompt:m.prompt,version:m.version}).then(async value=>{
        const row=value?.item;
        if(!row||row.prompt!==m.prompt||row.question!==m.question||row.reply!==m.reply||
           row.version!==m.version||await fingerprint(row)!==m.version||!allowed(epoch)||index.get(m.prompt)?.version!==m.version)return;
        putHot(row);if(search)h.changed();return row;
      }).catch(()=>undefined).finally(()=>{if(epoch===token){loads.delete(m.version);pump()}});
      loads.set(m.version,req);return req;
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
      if(!access||!head.items.length&&!tail.items.length){prefetch.clear();return}
      const at=performance.now(),scroll=nav.scrollTop,delta=scroll-lastScroll;
      if(delta){
        const elapsed=Math.max(16,at-lastAt);
        // At most one screen beyond the leading edge. Neither a rail
        // resize nor a distant jump can enqueue a whole conversation.
        const rows=Math.min(12,Math.ceil(nav.clientHeight/60),Math.ceil(Math.abs(delta)/60*90/elapsed));
        lookahead=Math.sign(delta)*rows;lastScroll=scroll;lastAt=at;
      }else if(at-lastAt>150)lookahead=0;
      const id=chosen?.prompt||'';
      prefetch.clear();head.paint(id,lookahead,search,cursor);tail.paint(id,lookahead,search,cursor);pump();
    }
    function redraw(){
      if(!access||draw)return;
      draw=requestAnimationFrame(()=>{draw=0;paint()});
    }
    nav.addEventListener('scroll',redraw,{passive:true});
    const sizes=new ResizeObserver(()=>{layout();redraw()});sizes.observe(nav);
    function dismiss(){
      choice++;
      if(chosen&&!pane.hidden&&!pane.hasAttribute('aria-busy')){
        const inner:[number,number,number][]=[];
        pane.querySelectorAll<HTMLElement>('pre,table,math').forEach((el,i)=>{
          if(el.scrollLeft||el.scrollTop)inner.push([i,el.scrollLeft,el.scrollTop]);
        });
        positions.set(chosen.version,{y:pane.scrollTop,inner});
      }
      if(chosen)h.cover(false);
      chosen=undefined;pane.hidden=true;pane.replaceChildren();
      pane.removeAttribute('aria-busy');pane.removeAttribute('aria-label');delete pane.dataset.prompt;
      host.removeAttribute('data-saved-answer');redraw();
    }
    pane.addEventListener('scroll',()=>{if(chosen&&!pane.hidden)h.remember()},{passive:true});
    function place(){
      if(chosen&&!pane.hidden&&!pane.hasAttribute('aria-busy')&&allowed())
        return {prompt:chosen.prompt,reply:chosen.reply,y:pane.scrollTop};
    }
    function display(row:Row,y:number){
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
      pane.replaceChildren(body);layout();
      pane.setAttribute('aria-label',row.question);pane.dataset.prompt=row.prompt;
      pane.hidden=false;pane.scrollTop=y;
      const inner=positions.get(row.version)?.inner;
      if(inner?.length){
        const boxes=pane.querySelectorAll<HTMLElement>('pre,table,math');
        for(const [i,x,y] of inner)boxes[i]?.scrollTo(x,y);
      }
      if(search)h.changed();
    }
    function select(m:Meta,side:'prev'|'next',y=positions.get(m.version)?.y??0,origin:'card'|'find'|'resume'='card'){
      const automatic=origin==='resume';
      if(!allowed()||index.get(m.prompt)?.version!==m.version||live.some(t=>t.promptId===m.prompt))return;
      dismiss();chosen=m;
      const stamp=choice,epoch=token;
      h.cover(true);host.setAttribute('data-saved-answer','');
      const read=(row?:Row)=>{
        if(stamp!==choice||!allowed(epoch)||index.get(m.prompt)?.version!==m.version)return;
        try{if(row&&row.version===m.version){display(row,y);if(!automatic)h.remember();return}}catch{}
        dismiss();index.delete(m.prompt);message();rebuild();
      };
      const ready=hot.get(m.prompt);
      if(ready?.version===m.version)read(ready);
      else{
        pane.replaceChildren();layout();pane.hidden=false;pane.setAttribute('aria-busy','true');
        void warm(m).then(row=>{if(stamp===choice)pane.removeAttribute('aria-busy');read(row)});
      }
      paint();
      if(!automatic)h.start(side,origin);
    }
    function rebuild(){
      if(!access)return;
      const old=head.items.length;
      const before=chain(live,index,'prev'),after=chain(live,index,'next');
      const delta=(before.length-old)*60;
      head.set(before);tail.set(after);
      if(delta)nav.scrollTop+=delta;
      if(chosen){
        const native=live.find(t=>t.promptId===chosen!.prompt);
        if(native){
          const dest=chosen,y=native.replyId===dest.reply&&native.question===dest.question?pane.scrollTop:0;
          dismiss();
          if(!native.ambiguous&&native.question===dest.question)h.live(dest,y);
        }else if(!before.some(t=>t.prompt===chosen!.prompt)&&!after.some(t=>t.prompt===chosen!.prompt))dismiss();
      }
      if(!chosen){
        const target=h.resume();
        if(target){
          const m=index.get(target.prompt);
          if(m&&m.reply===target.reply&&(!target.question||target.question===m.question)){
            const rail=before.includes(m)?head:after.includes(m)?tail:undefined;
            if(rail){rail.reveal(m.prompt);select(m,rail===head?'prev':'next',target.y,'resume')}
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
      dismiss();token++;cancelAnimationFrame(draw);draw=0;clearTimeout(work);clearTimeout(timer);
      access=undefined;memory=0;historyEpoch='';persistent=indexed=false;notice.hidden=true;
      head.set([]);tail.set([]);seen.clear();dirty.clear();hot.clear();index.clear();loads.clear();positions.clear();outbox.clear();
      live=[];search=undefined;cursor=undefined;notice.textContent='';
      lastScroll=lastAt=lookahead=0;prefetch.clear();pumping=collecting=false;
    }
    function flush(){
      if(pumping||!persistent||!outbox.size||!allowed())return;
      pumping=true;
      const epoch=token,items=Array.from(outbox.values()).slice(0,32);
      for(const item of items)outbox.delete(item.prompt);
      void request('put',{items}).then(result=>{
        if(epoch!==token)return;
        pumping=false;
        if(!result?.ok&&result?.error!=='stale')message(result?.error==='quota');
        flush();
      });
    }
    async function collectChunk(){
      work=0;
      if(!allowed())return;
      collecting=true;
      const epoch=token,start=performance.now(),jobs:Promise<Row>[]=[];
      for(const [id,turn] of dirty){
        dirty.delete(id);
        const link=seen.get(id);
        if(link?.turn!==turn||!turn.user.isConnected||busy&&turn===live.at(-1))continue;
        try{
          const body=capture(turn);
          if(!body)continue;
          const base={prompt:id,reply:turn.replyId!,question:turn.question,body,at:Date.now(),prev:link.prev,next:link.next};
          jobs.push(fingerprint(base).then(version=>({...base,version})));
        }catch{}
        if(jobs.length>=24||performance.now()-start>=3)break;
      }
      const rows=await Promise.all(jobs).catch(()=>[]);
      if(epoch!==token)return;
      collecting=false;
      if(!allowed(epoch))return;
      let update=false;
      for(const row of rows){
        const current=seen.get(row.prompt);
        if(!current||current.prev!==row.prev||current.next!==row.next||!current.turn.user.isConnected||current.turn.replyId!==row.reply||current.turn.question!==row.question||dirty.has(row.prompt))continue;
        const prior=index.get(row.prompt),{body,at,...meta}=row;
        // Regenerating the answer at the first mounted question does
        // not remove its verified ancestors. Never carry descendants of
        // an amended answer across that boundary.
        if(prior?.question===row.question)meta.prev??=prior.prev;
        if(prior?.version===row.version)meta.next??=prior.next;
        if(prior?.version!==row.version||prior.prev!==meta.prev||prior.next!==meta.next){
          update=true;index.set(row.prompt,meta);
          if((!indexed||persistent)&&!paused.has(current.turn.assistant!)&&
             !cleared.get(access!.scope)?.has(JSON.stringify([row.prompt,row.reply])))outbox.set(row.prompt,{...row,...meta});
        }
        putHot({...row,...meta});
      }
      if(update&&index.size>live.length)rebuild();
      if(dirty.size)queue();
      flush();
    }
    function queue(){
      if(!collecting&&!work&&dirty.size)work=window.setTimeout(()=>void collectChunk(),0);
    }
    function refresh(turns:Turn[],generating:boolean){
      const now=h.access();
      if(!now){if(access)reset();return}
      if(!access||access.scope!==now.scope||access.branch!==now.branch){
        reset();access=now;
        const epoch=token;
        void request('index').then(result=>{
          if(!allowed(epoch))return;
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
              const pending=outbox.get(m.prompt);if(pending)Object.assign(pending,recent);
            }
          }
          rebuild();flush();
        });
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
      if(prior.length&&(head.items.length||tail.items.length||index.size))rebuild();
      queue();
    }
    function invalidate(el:Element){
      if(!access||busy)return;
      const t=live.find(t=>t.answers.includes(el as HTMLElement));
      if(t?.promptId){
        for(const peer of t.shared??[t]){
          if(!peer.promptId)continue;
          const saved=seen.get(peer.promptId);
          if(saved){saved.turn=peer;dirty.set(peer.promptId,peer)}
        }
        queue();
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
    function find(m:Meta){
      const side=head.items.some(t=>t.prompt===m.prompt)?'prev':'next';
      (side==='prev'?head:tail).reveal(m.prompt);
      if(chosen?.version!==m.version)select(m,side,undefined,'find');
      else paint();
    }
    return {refresh,invalidate,dismiss,reset,pause,hits,find,highlight,layout,place,
      get showing(){return !!chosen},get prefix(){return head.box.isConnected?1:0},
      get end(){return tail.box.isConnected?tail.box:null},
      dispose(){reset();sizes.disconnect();nav.removeEventListener('scroll',redraw)}};
  }
}
