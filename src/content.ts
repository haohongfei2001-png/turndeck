(() => {
  // Re-injecting after an extension update may leave an invalidated reader behind.
  const prior=document.getElementById('turndeck-root');
  if(prior) {
    if(!prior.shadowRoot?.querySelector('[data-td-toggle]'))return;
    prior.dispatchEvent(new Event('turndeck:dispose'));
    if(prior.isConnected)prior.remove();
  }
  if(document.documentElement.hasAttribute('data-td-active')) {
    document.documentElement.removeAttribute('data-td-active');
    document.documentElement.removeAttribute('data-td-continuous');
    document.documentElement.removeAttribute('data-td-wide');document.documentElement.style.removeProperty('--td-zoom');
    for(const name of ['document','classic','scroll','form','native','hidden','answer','shared','resuming','paper','archive','slot','room','room-origin','prefix']){
      const attr='data-td-'+name;
      document.querySelectorAll('['+attr+']').forEach(el=>el.removeAttribute(attr));
    }
  }
  type El = HTMLElement;
  type Turn = TurndeckTranscript.Turn;
  type Draft = {originalOnly?:boolean;storageId:string;pageOnly?:boolean;awaitingDelivery?:string;expires:number; quote?:Quote|null; source?:QuoteSource; files?:File[]|null; filesMissing?:number; order: number; row: El; input: HTMLTextAreaElement; send: HTMLButtonElement};
  type Policy={epoch:string;prior?:string;enabled:boolean;erased?:string;localOnly?:boolean;clear?:boolean};
  type Appearance={mode:'single'|'continuous';width:'standard'|'wide';scale:number};
  type ConversationPrefs={noStore?:boolean;revision?:string};
  type ReaderOptions=Appearance&{draftLimit:number;rememberReading:boolean;enter:'send'|'newline';position:'last'|'latest'};
  type ReaderMessage={op:string;reason?:string;from?:string;token?:string;scope?:string;category?:string;conversation?:ConversationPrefs;
    patch?:ConversationPrefs&Partial<Appearance>&{reset?:boolean;clear?:string;includeHistory?:boolean};nonce?:string;action?:string;prompt?:string;reply?:string;state?:string;
    available?:boolean;title?:string;uid?:string;seen?:boolean;deferred?:boolean;key?:string};
  type PolicyListener=(message:Policy&Partial<ReaderOptions>&ReaderMessage,
    sender:{id?:string;tab?:unknown;url?:string},respond:(reply:unknown)=>void)=>void;
  type Session = {id?:string; onMessage?:{addListener(fn:PolicyListener):void;removeListener(fn:PolicyListener):void}; sendMessage(message: unknown): Promise<unknown>};
  const runtime = (globalThis as typeof globalThis & {chrome?: {runtime?: Session}}).chrome?.runtime;
  const extensionId=runtime?.id;
  const {$,all}=TurndeckPage;
  const html = document.documentElement;
  const chinese=()=>/^zh/i.test(html.lang || navigator.language);
  let zh=chinese();
  const t = (cn: string, en: string) => zh ? cn : en;
  const create = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const glyph = (d: string) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    const path = document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d', d);
    svg.append(path);
    return svg;
  };
  function label(button: HTMLButtonElement, name: string) {
    button.title = name;
    button.setAttribute('aria-label',name);
  }
  type Copy=readonly [string,string];
  const titles=new WeakMap<HTMLButtonElement,Copy>();
  function button(name: Copy, d: string, fn: (event:MouseEvent) => void) {
    const b = create('button','icon');
    b.type = 'button';
    titles.set(b,name);label(b,t(...name));
    b.append(glyph(d));
    b.addEventListener('click',fn);
    return b;
  }
  const host = create('div');
  host.id = 'turndeck-root';
  const shadow = host.attachShadow({mode:'open'});
  const style = create('style');
  style.textContent = TurndeckTheme.reader;
  const openPath='M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M10 4v16 M6 9h1 M6 12h1';
  const penPath='M13 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7 M10 14l1-4 8-8 3 3-8 8z';
  const searchPath='M21 21l-5.5-5.5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0';
  const entry = button(['进入分栏','Open split view'],openPath,()=>open());
  entry.classList.add('entry');
  entry.removeAttribute('title');
  entry.dataset.tdToggle = '';
  const aside = create('aside');
  aside.setAttribute('part','panel');
  aside.setAttribute('aria-label',t('本次对话','Current conversation'));
  const nav = create('nav');
  nav.setAttribute('aria-label', t('本次对话的问题','Questions in this conversation'));
  const write = create('div','write');
  const status = create('div','status');
  const dock = create('div','dock');
  const group = create('div','drafts');
  // A keyboard landing spot with no editing or submission behaviour.
  group.tabIndex=-1;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',t('草稿','Drafts'));
  status.setAttribute('role','status');
  const newest=create('button','newest');
  newest.type='button';
  newest.setAttribute('aria-live','polite');
  let advertised:Turn|undefined,pressedReply:Turn|undefined;
  newest.onpointerdown=()=>{pressedReply=advertised};
  newest.onpointercancel=()=>{pressedReply=undefined};
  newest.onclick=event=>{
    const target=event.detail?pressedReply:advertised;
    pressedReply=undefined;
    if(!target||!main||main!==conversation()||route()!==key||identity(key)!==account||
        !active||!panelOpen||!unseen.has(target.id)||newest.dataset.target!==target.id)return;
    const item=rows.get(target.id);
    const matchesTarget=(t?:Turn)=>t?.id===target.id&&t.promptId===target.promptId&&t.replyId===target.replyId&&
      t.user===target.user&&t.assistant===target.assistant&&t.question===target.question&&!!t.answers.length&&!t.ambiguous;
    if(!item||!matchesTarget(turns[item.index])||!matchesTarget(collect(main).find(t=>t.id===target.id)))return;
    const keyboard=shadow.activeElement===newest;
    rememberPosition();atMatch=-1;choose(target.id);
    revealCard(item);
    if(narrow)setPanel(false);
    else if(keyboard)item.row.focus({preventScroll:true});
    if(foundHits.length)markAnswers();
  };
  newest.hidden=true;
  let draftLimit=3,rememberReading=true;
  const initialLayout:Appearance={mode:'single',width:'standard',scale:100};
  let defaults={...initialLayout},appearance={...defaults},receivedLayout=false;
  let localPrefs:ConversationPrefs={},enterSends=!runtime,startLatest=false,globalSave=true;
  const continuous=()=>appearance.mode==='continuous';
  function resetReading(){
    bookmarks=[];clearTimeout(placeTimer);placeTimer=0;
    if(pendingTarget&&'bookmark' in pendingTarget){pendingTarget=undefined;publishReading()}
  }
  function paintReading(){
    if(!active)return;
    html.toggleAttribute('data-td-continuous',continuous());
    html.toggleAttribute('data-td-wide',appearance.width==='wide');
    if(appearance.scale===100)html.style.removeProperty('--td-zoom');
    else html.style.setProperty('--td-zoom',String(appearance.scale/100));
  }
  function adapt(prefs:ConversationPrefs){
    const storageChanged=!!prefs.noStore!==!!localPrefs.noStore;
    localPrefs=prefs;
    if(storageChanged){
      confirmedBodies.rows.clear();
      archive.pause(turns);archive.reset(false,true);
      if(active)archive.refresh(turns,busy);
    }
    persistDrafts=globalSave&&!prefs.noStore;
    if(prefs.noStore)resetReading();
    for(const d of drafts)describeRetention(d.input,d.pageOnly);
  }
  function applyLayout(next:Appearance){
    if(next.mode===appearance.mode&&next.width===appearance.width&&next.scale===appearance.scale)return;
    if(active&&scroller){
      rememberPosition();
      const view=turns.find(t=>t.id===selected);
      if(view){
        const point=positions.get(selected)??{y:scroller.scrollTop,left:scroller.scrollLeft};
        point.anchor=textAnchor(scroller.getBoundingClientRect(),node=>view.answers.some(a=>a.contains(node)))??point.anchor;
        if(!point.anchor&&next.mode!==appearance.mode)point.y=0;
        rememberFor(view,point);
      }
    }
    nativeSlots.clear();appearance=next;
    if(active){paintReading();show();restorePosition();keepLine();archive.layout()}
  }
  let editing:Draft|undefined;
  const editorRows=()=>drafts.filter(d=>!d.originalOnly&&!d.row.hidden);
  const currentDraft=()=>editing&&drafts.includes(editing)&&editing!==pending&&!editing.originalOnly?editing:
    drafts.slice().reverse().find(d=>d!==pending&&!d.originalOnly);
  const actions=create('div','draft-actions');
  const addText=create('span', '', t('新草稿','New draft'));
  const add = button(['新草稿','New draft'],penPath,()=>{
    if(!active||key!==route()||identity(key)!==account)return;
    if(editorRows().length<draftLimit)makeDraft('',true);
  });
  add.dataset.tdAdd = '';
  add.append(addText);
  actions.append(add);
  dock.append(actions);
  write.append(status,dock,group);

  const search=create('div','search');
  const query=create('input');
  query.placeholder=t('查找问题和回答','Find questions and answers');
  query.setAttribute('aria-label',query.placeholder);
  query.autocomplete='off';
  const clearSearch=button(['关闭查找','Close search'],'M6 6l12 12M6 18L18 6',()=>{
    const editing=group.contains(shadow.activeElement);
    resetSearch();
    if(editing)return;
    const box=nav.getBoundingClientRect();
    for(const {row} of rows.values()){
      const rect=row.getBoundingClientRect();
      if(rect.bottom>box.top+18&&rect.top<box.bottom-18){row.focus({preventScroll:true});return}
    }
    nav.focus({preventScroll:true});
  });
  clearSearch.classList.add('clear-search');
  search.append(glyph(searchPath),query,clearSearch);
  const empty=create('div','empty',t('已加载内容中未找到','Not found in loaded messages'));
  empty.setAttribute('role','status');
  type Span=[number,number];
  // The last line depends only on this question and its measured width.
  // A delayed neighbour must never move a clipping or search boundary.
  const measure=document.createElement('canvas').getContext('2d');
  function preview(item:Card,width:number):Span|undefined{
    const q=item.question;
    if(!q||width<66||!measure)return;
    const base=Math.max(0,q.length-128);
    const text=q.slice(base),parts=Array.from(graphemes.segment(text));
    let lo=base?1:0,hi=parts.length-1;
    if(lo>hi)return;
    while(lo<hi){
      const mid=(lo+hi)>>>1;
      if(measure.measureText('…'+text.slice(parts[mid].index).replace(/\s+/gu,' ')).width<=width-5)hi=mid;
      else lo=mid+1;
    }
    let left=parts[lo].index;
    if(base+left<4)return;
    const word=wordBreaks.segment(text).containing(left);
    if(word&&word.index<left&&text.length-word.index-word.segment.length>=4)left=word.index+word.segment.length;
    return [base+left,q.length];
  }
  const wordBreaks=new Intl.Segmenter('zh',{granularity:'word'});
  const graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  function paintMatch(item:Card){
    const {heading,question,hits,card,row}=item;
    const slice=item.preview&&!card.classList.contains('full')?item.preview:undefined;
    const content=document.createDocumentFragment();
    const part=(into:Node,start:number,end:number)=>{
      let cursor=start;
      hits.forEach(([a,b],i)=>{
        if(b<=start||a>=end)return;
        if(a>cursor)into.appendChild(document.createTextNode(question.slice(cursor,a)));
        const mark=create('mark','',question.slice(Math.max(a,start),Math.min(b,end)));
        mark.dataset.at=String(i);into.appendChild(mark);cursor=Math.min(end,b);
      });
      if(cursor<end)into.appendChild(document.createTextNode(question.slice(cursor,end)));
    };
    heading.classList.toggle('short',!!slice);
    if(slice){
      const lead=create('i','lead'),tail=create('i','ending');
      part(lead,0,slice[0]);part(tail,slice[0],slice[1]);
      content.append(lead,tail);
      row.setAttribute('aria-label',question);
    }else{
      row.removeAttribute('aria-label');part(content,0,question.length);
    }
    heading.replaceChildren(content);
  }
  // A visual ellipsis must never become the copied or submitted question.
  nav.addEventListener('copy',event=>{
    const selection=window.getSelection();
    if(!selection?.rangeCount||selection.isCollapsed||!event.clipboardData)return;
    const range=selection.getRangeAt(0);
    for(const {heading,question} of rows.values()){
      if(!heading.classList.contains('short')||!heading.contains(range.commonAncestorContainer))continue;
      const selected=range.cloneContents().textContent;
      if(!selected)return;
      event.clipboardData.setData('text/plain',range.toString()===heading.textContent?question:selected);
      event.preventDefault();return;
    }
  });
  // Match the original string directly. Lowercasing can add code units (e.g. İ).
  function searchTerm(){
    const term=query.value.trim();
    return term?new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'iu'):null;
  }
  // Resolve ranges from the current text nodes. Never keep an index across
  // a query, transcript replacement or deliberate navigation gesture.
  const answerBody='.markdown,[data-dil-response]';
  function prose(body:El){
    const parts=all(answerBody,body);
    return parts.length?parts:[body];
  }
  type Occurrence=TurndeckArchive.Occurrence;
  let foundHits:Occurrence[]=[],atMatch=-1,findTimer=0;
  function markAnswers(){
    CSS.highlights?.delete('turndeck-passage');
    CSS.highlights?.delete('turndeck-results');
    const current=foundHits[atMatch];
    const answer=rows.get(selected);
    const copy=archive.highlight(current);
    const ranges=copy?.ranges??foundHits.flatMap(m=>m.range&&answer&&!archive.showing&&
      turns[rows.get(m.id)?.index??-1]?.answers===turns[answer.index]?.answers?[m.range]:[]);
    const activeRange=copy?.current??current?.range;
    if(typeof Highlight!=='undefined'&&ranges.length){
      const results=new Highlight();
      for(const r of ranges)results.add(r);
      CSS.highlights?.set('turndeck-results',results);
      if(activeRange&&ranges.includes(activeRange))
        CSS.highlights?.set('turndeck-passage',new Highlight(activeRange));
    }
    $('.turn mark.current',nav)?.classList.remove('current');
    if(current?.part==='question'&&!current.saved){
      const heading=rows.get(current.id)?.heading;
      if(heading)$('mark[data-at="'+current.at+'"]',heading)?.classList.add('current');
    }
    if(foundHits.length){
      ordinal.textContent=(atMatch<0?'–':String(atMatch+1))+' / '+foundHits.length;
      mountPassages();
    }else passages.remove();
    return copy;
  }
  function updateSearch(reset=false){
    clearTimeout(findTimer);findTimer=0;
    const term=searchTerm(),previous=reset?undefined:foundHits[atMatch];
    const shared=new Set<string>();
    foundHits=archive.hits(term??undefined,'prev',shared);atMatch=-1;
    const seen=new Set<El[]>();
    for(const turn of turns){
      const item=rows.get(turn.id);
      if(!item)continue;
      const hits:Span[]=[];
      const before=foundHits.length;
      if(term){
        const key={id:turn.id,prompt:turn.promptId,reply:turn.replyId,question:turn.question};
        for(const m of TurndeckArchive.occurrences(turn.question,term)){
          foundHits.push({...key,part:'question',at:hits.length});
          hits.push([m.index,m.index+m[0].length]);
        }
        if(turn.assistant&&!seen.has(turn.answers)&&!(turn.shared&&turn.replyId&&shared.has(turn.replyId))){
          seen.add(turn.answers);
          if(turn.shared&&turn.replyId)shared.add(turn.replyId);
          const parts=turn.segments?.flatMap(prose)??prose(turn.assistant);
          TurndeckArchive.passages(parts.filter((p,i)=>!i||!parts[i-1].contains(p)),term)
            .forEach((range,at)=>foundHits.push({...key,part:'answer',at,range}));
        }
      }
      item.row.classList.toggle('matched',before<foundHits.length);
      if(hits.length||item.hits.length){item.hits=hits;paintMatch(item)}
    }
    foundHits.push(...archive.hits(term??undefined,'next',shared));
    // A native wrapper id can change after remount. A different reply under
    // the same wrapper must not inherit the last selected passage.
    if(previous)atMatch=foundHits.findIndex(m=>m.part===previous.part&&m.at===previous.at&&
      (previous.prompt?m.prompt===previous.prompt:m.id===previous.id)&&m.question===previous.question&&
      (m.part==='question'||m.reply===previous.reply));
    empty.hidden=!term||foundHits.length>0;
    markAnswers();syncHistory();updateUnread();
  }
  function scheduleFind(){
    if(!query.value.trim()||findTimer)return;
    findTimer=window.setTimeout(()=>{findTimer=0;if(active&&query.value.trim())updateSearch()},90);
  }
  function revealHit(container:El){
    const mark=$('mark.current',container)||$('mark',container);
    if(!mark?.closest('.card.full.tall'))return;
    const line=mark.getClientRects()[0],box=nav.getBoundingClientRect();
    if(!line)return;
    if(line.top<box.top+4||line.bottom>box.bottom-56)
      nav.scrollTop+=(line.top+line.bottom-box.top-box.bottom+56)/2;
  }
  function resetSearch(){
    composingFind=false;search.hidden=true;
    if(query.value||foundHits.length){query.value='';updateSearch(true)}
    clearPassages();empty.hidden=true;
  }
  query.oninput=()=>{if(!composingFind)updateSearch(true)};
  let composingFind=false;
  query.addEventListener("compositionstart",()=>{composingFind=true});
  query.addEventListener("compositionend",()=>{composingFind=false;updateSearch(true)});
  query.addEventListener('blur',()=>{if(composingFind){composingFind=false;updateSearch(true)}});
  query.onkeydown=e=>{
    if(composingFind&&(e.key==='Enter'||e.key==='Escape')){e.stopPropagation();return}
    if(e.isComposing||e.keyCode===229||e.key!=='Enter')return;
    e.preventDefault();e.stopPropagation();stepPassage(e.shiftKey?-1:1);
  };

  const utility=create('div','utilities');
  const choices=create('div','choices');
  const more=button(['更多选项','More options'],'M5 12h.1 M12 12h.1 M19 12h.1',()=>menu(choices.hidden));
  more.classList.add('more');
  more.querySelector('svg')!.style.strokeWidth='3';
  function menu(visible:boolean){
    if(visible&&choices.hidden){void offerGroups()}
    choices.hidden=!visible;more.setAttribute('aria-expanded',String(visible));
  }
  utility.addEventListener('keydown',event=>{
    if(event.isComposing||event.keyCode===229)return;
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    if(choices.hidden&&!event.key.startsWith('Arrow'))return;
    event.preventDefault();event.stopPropagation();menu(true);
    const items=all('button:not([hidden])',choices),i=items.indexOf(shadow.activeElement as El);
    const step=event.key==='ArrowDown'?1:-1;
    if(event.key==='Home'||(i<0&&event.key==='ArrowDown'))items[0]?.focus();
    else if(event.key==='End'||i<0)items.at(-1)?.focus();
    else items[(i+step+items.length)%items.length]?.focus();
  });
  function action(cls:string,name:Copy,path:string,fn:()=>void) {
    const item=button(name,path,()=>{menu(false);fn()});
    item.classList.add(cls);item.append(t(...name));choices.append(item);return item;
  }
  action('search-action',['查找问题和回答','Find questions and answers'],searchPath,()=>{
    if(!panelOpen)setPanel(true);
    if(!active)return;
    if(search.hidden){
      deferDistantCards();
    }
    search.hidden=false;query.focus();query.select();
  });
  const collapse=action('collapse-action',['收起问题栏','Hide questions'],openPath,()=>setPanel(false));
  const source=button(['在原对话中查看','View in original conversation'],'M13 5h6v6M19 5 10 14M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4',()=>{
    const turn=turns.find(t=>t.id===selected);
    if(turn&&source.parentElement===rows.get(selected)?.card)revealNative(turn.user);
  });
  source.classList.add('source-action');
  function revealNative(target:El){
    if(!active||!target.isConnected||key!==route()||account!==identity(key))return;
    closeReader(false);
    target.scrollIntoView({block:'center',behavior:'instant'});
  }
  const close=action('return-action',['返回原对话','Return to chat'],
    'M10 5l-7 7 7 7M3 12h13a5 5 0 0 1 5 5v2',()=>closeReader(true));
  close.dataset.tdToggle='';
  utility.append(more,choices);
  menu(false);
  const restore=button(['显示问题栏','Show questions'],openPath,showQuestions);
  restore.classList.add('restore');
  const handle=create('div','resize-handle');
  handle.setAttribute('role','separator');handle.tabIndex=0;
  handle.setAttribute('aria-orientation','vertical');
  handle.title=t('拖动调整宽度，双击复原','Drag to resize, double click to reset');
  handle.setAttribute('aria-label',handle.title);
  // Keep distant cards in the accessibility tree at their last known height.
  // Repair only the approaching rows, never the whole thread on pointerup.
  const deferredCards=new Set<El>();
  function resumeCard(card:El){
    if(!deferredCards.delete(card))return;
    card.classList.remove('deferred');
    card.style.removeProperty('height');
  }
  function resumeNearby(){
    if(!deferredCards.size||!active||!panelOpen)return;
    const box=nav.getBoundingClientRect();
    // Resolve a direct scroll before paint, including a jump to either end.
    const atEnd=nav.scrollTop+nav.clientHeight>=nav.scrollHeight-1;
    const anchor=listAnchor()?.card??$('.card:not([hidden])',nav);
    if(!anchor)return;
    const near=[];
    for(const next of ['previousElementSibling','nextElementSibling'] as const){
      for(let sibling=anchor[next];sibling;sibling=sibling[next]){
        const rect=sibling.getBoundingClientRect();
        if(!rect.height)continue;
        if(rect.bottom<box.top-box.height||rect.top>box.bottom+box.height)break;
        if(deferredCards.has(sibling as El))near.push(sibling as El);
      }
    }
    if(deferredCards.has(anchor))near.push(anchor);
    if(!near.length)return;
    const top=anchor.getBoundingClientRect().top,scroll=nav.scrollTop;
    for(const card of near)resumeCard(card);
    measureCards();
    if(atEnd)nav.scrollTop=nav.scrollHeight;
    else if(scroll)nav.scrollTop=scroll+anchor.getBoundingClientRect().top-top;
  }
  function deferDistantCards(){
    const box=nav.getBoundingClientRect();
    if(nav.scrollHeight<3*box.height)return;
    const distant=[];
    for(const {card} of rows.values()){
      if(card.hidden||deferredCards.has(card)||card.classList.contains('full'))continue;
      const rect=card.getBoundingClientRect();
      if(rect.bottom<box.top-box.height || rect.top>box.bottom+box.height)
        distant.push({card,height:rect.height});
    }
    for(const {card,height} of distant){
      card.style.height=height+'px';
      card.classList.add('deferred');
      deferredCards.add(card);
    }
  }
  let stopResize:(()=>void)|undefined;
  handle.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary||stopResize)return;
    const id=e.pointerId,origin=e.clientX,width=aside.offsetWidth;
    handle.setPointerCapture(id);
    deferDistantCards();
    // Edge may drop capture before the physical release. Follow only this
    // gesture, even if its last event lands outside the divider.
    const drag=new AbortController(),options={capture:true,signal:drag.signal};
    const end=()=>{
      drag.abort();stopResize=undefined;
      if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
    };
    stopResize=end;
    let last=origin;
    const move=(event:PointerEvent)=>{
      if(event.pointerId!==id)return;
      if(!active||narrow||!panelOpen||event.type==='pointercancel'||event.type==='pointerdown')return end();
      // A hover from another pointing device may arrive between moves.
      // It neither supplies a drag coordinate nor proves release.
      if(event.type==='pointermove'&&!(event.buttons&1))return;
      if(event.type==='pointerup')end();
      if(event.clientX===last)return;
      last=event.clientX;
      adjustWidth(width+last-origin);
    };
    window.addEventListener('pointerdown',move,options);
    window.addEventListener('pointermove',move,options);
    window.addEventListener('pointerup',move,options);
    window.addEventListener('pointercancel',move,options);
    window.addEventListener('blur',end,{signal:drag.signal});
    document.addEventListener('visibilitychange',end,{signal:drag.signal});
  };
  nav.addEventListener('scroll',resumeNearby,{passive:true});
  handle.ondblclick=()=>adjustWidth(0);
  handle.onkeydown=e=>{
    if(!e.repeat&&['Enter','ArrowRight','ArrowLeft'].includes(e.key))deferDistantCards();
    if(e.key==='Enter')adjustWidth(0);
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();adjustWidth(aside.offsetWidth+(e.key==='ArrowRight'?16:-16));
    }
  };
  function adjustWidth(width:number){
    rememberPosition();
    customWidth=width?Math.max(254,Math.min(width,480)):0;
    reflowColumns(customWidth>0);
  }
  const shade=create('div','shade');
  const dismiss=button(['关闭问题栏','Close questions'],'M6 6l12 12M6 18L18 6',()=>setPanel(false));
  dismiss.classList.add('dismiss');
  shade.onclick=()=>setPanel(false);
  aside.addEventListener('keydown',event=>{
    if(!narrow||!panelOpen||event.key!=='Tab'||event.defaultPrevented)return;
    if(!event.shiftKey&&shadow.activeElement!==dismiss)return;
    const first=all('button:enabled,input,textarea',aside).find(visible);
    if(!first||event.shiftKey&&shadow.activeElement!==first)return;
    event.preventDefault();
    (event.shiftKey?dismiss:first).focus();
  });
  const bar=create('div','mobile-bar');
  const pick=button(['选择问题','Choose a question'],'M8 6h13M8 12h13M8 18h13M3 6h.3M3 12h.3M3 18h.3',showQuestions);
  pick.className='pick';
  const pickText=create('span');
  pick.append(pickText);
  const pencil=button(['写草稿','Write draft'],penPath,()=>{
    if(compactWriting){setWriter(false);return}
    const d=currentDraft();
    setWriter(true);
    if(d&&d!==pending)focusDraft(d);
    else add.focus({preventScroll:true});
  });
  pencil.classList.add('pencil');
  bar.append(pick,pencil);
  aside.append(search,empty,nav,newest,write,handle,dismiss);
  entry.hidden=aside.hidden=shade.hidden=bar.hidden=search.hidden=empty.hidden=utility.hidden=restore.hidden=true;
  shadow.append(style,entry,aside,utility,restore,bar,shade);
  document.body.append(host);

  const {hasState,shellEditor, pageMarker, currentElement, conversation, editor, onlySuggestion, content, form, visible, otherAction, nativeSubmit, isStop, stopButton}=TurndeckPage;
  const {streamMarker,selector,receivedFile,inactive,failure,responseOf,collect,textOf}=TurndeckTranscript;
  // Only native branch visibility matters. The reader itself hides the active
  // reply when someone is reading an earlier answer.
  function streaming(tail=turns.at(-1)){
    return TurndeckPage.generationControl() || !!tail?.answers.some(el=>el.isConnected && !el.closest(inactive)
      && (el.matches(streamMarker)||all(streamMarker,el).some(marker=>!marker.closest(inactive))));
  }
  const route = () => location.pathname.match(/\/(?:c|uc)\/[\w-]{6,100}\/?$/)?.[0].replace(/\/$/,'') || '';
  // Guest links can target the assistant <li> itself. A DOM anchor
  // locates text on this page; it never proves delivery or account identity.
  function linkedTurn(id:string){
    const matches=turns.filter(t=>t.id===id||t.promptId===id||t.replyId===id||
      t.answers.some(a=>a.dataset.messageRole==='assistant'&&a.id===id));
    return matches.length===1?matches[0]:undefined;
  }
  const reading=(turn?:Turn)=>!!turn&&(turn.id===selected||!!turn.shared?.some(x=>x.id===selected));
  function rememberFor(turn:Turn,place:Place){
    TurndeckReading.track(place,turn);
    for(const peer of turn.shared??[turn])positions.set(peer.id,place);
  }
  const matches=(turn:Turn,b:Bookmark)=>b[1]===version(turn)&&
    (b[0]===turn.promptId||!!turn.shared?.some(x=>x.promptId===b[0]));
  // SPA navigation can update the URL, transcript and composer in different
  // frames. Keep the last coherent binding until the page catches up. Elapsed
  // time, a rerender or an unrelated mutation are not evidence of a new chat.
  type Binding=TurndeckPage.Binding & {message?:string};
  let binding:Binding|undefined;
  function readingSurface(root:El,path:string){
    if(!path||path!==route()||!root.isConnected)return false;
    const page=root.closest(pageMarker),declared=root.closest('[data-conversation-id]')?.getAttribute('data-conversation-id');
    return (!page||page.getAttribute('data-app-shell-active-page')==='true')&&(!declared||declared===path.split('/').at(-1));
  }
  function surface(root:El,e:El|null,path:string,commit=false){
    if(!readingSurface(root,path)||e&&(!e.isConnected||root.closest(pageMarker)!==e.closest(pageMarker)))return false;
    const target=path.split('/').at(-1)!;
    const owner=e?form(e):root;
    const declared=owner.closest('[data-conversation-id]')?.getAttribute('data-conversation-id');
    if(!e&&!declared&&binding?.path!==path&&!account.startsWith('['))return false;
    if(declared&&declared!==target)return false;
    const ownerKey=declared||owner.dataset.conversation||'';
    let first=$(selector,root);
    if(first&&(TurndeckPage.notice(first)||first.closest(inactive)))
      first=all(selector,root).find(n=>!n.parentElement?.closest(selector)&&!n.closest(inactive)&&!TurndeckPage.notice(n))??null;
    if(!first)return false;
    const msg=$('[data-message-author-role="user"]',first)||first;
    const message=msg.dataset.messageId||first.dataset.messageId||
      $('[data-accepted-prompt-id]',first)?.dataset.acceptedPromptId;
    // A late prepend can change the first message after the URL has
    // changed. A recycled transcript may even replace every wrapper.
    // Do not assign the old conversation's form to the new route.
    if(binding&&binding.path!==path){
      const old=binding.first.deref();
      if(old&&old!==first&&root.contains(old))return false;
      if(!declared&&binding.message&&binding.message!==message){
        const id=CSS.escape(binding.message);
        if($('[data-message-id="'+id+'"],[data-accepted-prompt-id="'+id+'"]',root))return false;
      }
    }
    if(!e&&!declared&&!message&&!first.dataset.transcriptKey)return false;
    const prompt=message||first.dataset.turnId||first.dataset.transcriptKey||first.id;
    const text=textOf(msg);
    if(!TurndeckPage.coherent(binding,path,ownerKey,declared??null,first,prompt,text))return false;
    if(commit)binding={path,prompt,text,owner:ownerKey,first:new WeakRef(first),message};
    return true;
  }
  // Opening a known transcript must not depend on the readiness of a
  // different native composer. Only an explicit matching transcript owner
  // permits the independent initial binding; actual action uses surface().
  function bindReading(root:El,e:El|null,path:string){
    return surface(root,e,path,true)||!pending&&!voice&&!nativeOpen&&
      !!root.closest('[data-conversation-id]')&&surface(root,null,path,true);
  }
  function boundComposer(e:El){
    return identity(key)===account&&!!main&&!!composer?.contains(e)&&editor()===e&&surface(main,e,key);
  }
  let answerNodes=new WeakSet<El>();
  // A branch can replace the message inside a stable turn element. Reuse
  // positions only when the underlying question and answer still match.
  function revision(prior:Turn,turn:Turn){
    if(turn.question!==prior.question||turn.promptId&&prior.promptId&&turn.promptId!==prior.promptId)return 'prompt';
    if(turn.replyId!==prior.replyId&&(prior.replyId||prior.shared||turn.shared))return 'reply';
  }
  function replaceTurns(next:Turn[],prefix=0){
    // An old branch can remain mounted and later be reused by the site.
    // A verified prepend preserves every prior node, ID and answer.
    // Register the new answers and leave the old observers attached.
    const added=prefix?next.slice(0,prefix):next;
    const current=new Set<El>();
    if(!prefix)answerNodes=new WeakSet<El>();
    for(const turn of added){
      for(const el of turn.excluded??[]){current.add(el);tag(el,'hidden')}
      current.add(turn.user);
      for(const el of turn.answers){current.add(el);answerNodes.add(el)}
    }
    if(!prefix)for(const el of tagged)if(el!==main && el!==scroller && el!==composer && !current.has(el)){
      tag(el,'answer',false);tag(el,'shared',false);tag(el,'hidden',false);tagged.delete(el);
    }
    const previous=prefix?undefined:new Map(turns.map(turn=>[turn.id,turn]));
    let reset=false;
    for(const turn of added){
      const prior=previous?.get(turn.id);
      if(!prior)continue;
      const change=revision(prior,turn);
      if(change){
        const edited=change==='prompt';
        unseen.delete(turn.id);
        positions.delete(turn.id);
        const saved=bookmarks.find(b=>matches(turn,b));
        if(saved&&!edited)rememberFor(turn,bookmarkPlace(turn,saved));
        const card=rows.get(turn.id);
        if(edited && card)setExpanded(card,false);
        if(turn.id===selected)reset=true;
      }
    }
    // A native link can arrive one render after its response. The existing
    // response keeps its progress when an earlier prompt joins it.
    for(const turn of added)if(turn.shared?.at(-1)===turn){
      const place=positions.get(turn.id);
      if(place)rememberFor(turn,place);
      unread(turn,!reading(turn)&&unseen.has(turn.id));
    }
    turns=next;
    for(const d of drafts){
      if(d!==pending&&d.quote&&!validQuote(d.quote))restoreQuote(d,d.source);
    }
    return reset;
  }
  const known = new Map<string,string[]>();
  const deadlines=new Map<string,number[]>();
  const draftIds=new Map<string,string[]>();
  const originalRows=new Map<string,number[]>();
  const pendingRows=new Map<string,number[]>();
  const needsReview=(d:Draft)=>d.awaitingDelivery!==undefined&&d.awaitingDelivery===normalized(d.input.value);
  const fileRows=new Map<string,number[]>();
  const sourceRows=new Map<string,(QuoteSource|null)[]>();
  const quotedRows=new Map<string,number[]>();
  let key='', active=false, disposed=false;
  let turns:Turn[]=[], selected='', drafts:Draft[]=[];
  let main:El|null=null, scroller:El|null=null, composer:El|null=null;
  let beforeScroll=0, beforeLeft=0, originalDocY=0, savedX=0, useDoc=false;
  let pending:Draft|null=null, waitingForAnswer=false, waitingId='', readEpoch=0;
  let narrow=false, panelOpen=true, widePanelOpen=true, customWidth=0;
  let busy=false, nativeInsert=false;
  let resizeTimer=0, answerTimer=0, refreshFrame=0, noticeTimer=0;
  // Keep a text position as well as a pixel offset. Line wrapping can change
  // while another answer is selected or while the panel is being resized.
  type Place=TurndeckReading.Place;
  const {textAnchor,lineTop}=TurndeckReading;
  const {bookmarkPlace,markAt}=TurndeckArchive;
  const positions = new Map<string,Place>();
  let appliedScroll=-1;
  // The native scroll host also moves when the site mounts earlier answers.
  // Only a gesture in the reading pane may transfer selection to a neighbour.
  let readerScroll=false;
  // The shell adjusts its offset on open and may repeatedly move the
  // scroll host to either end when a question arrives. Preserve the old reply only through that
  // layout change. A real gesture takes priority in the very same frame.
  let settling:{id:string;intent:number;bookmark?:Bookmark;lineOffset?:number;height?:number;restored?:boolean;painting?:boolean;until:number}|undefined;
  function keepLine(height?:number,bookmark?:Bookmark,lineOffset?:number){
    const guard={id:selected,intent:readingIntent,height,bookmark,lineOffset,until:performance.now()+350,painting:true,
      restored:height===undefined&&turns[rows.get(selected)?.index??-1]?.virtualized};
    settling=guard;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      // The second callback still runs BEFORE paint. A continuous prepend
      // can queue its final scroll here, delivered in the next scroll phase.
      // A new user gesture always invalidates the guard synchronously.
      if(lineOffset!==undefined&&settling===guard)requestAnimationFrame(()=>{guard.painting=false});
      else guard.painting=false;
    }));
  }
  // A shrinking image can clamp the old scroll offset to the new bottom.
  // The scroll event and ResizeObserver may arrive in either order.
  function clampedByLayout(el:El){
    const limit=el.scrollHeight-el.clientHeight;
    return appliedScroll>limit&&Math.abs(el.scrollTop-limit)<1;
  }
  const live = new AbortController();
  const listen = {signal:live.signal};
  // Save offsets and message identities only. The text node is reconstructed
  // from its ordinal in the original answer, never from stored reply text.
  type Bookmark=TurndeckReading.Bookmark;
  let bookmarks:Bookmark[]=[],placeTimer=0;
  type RecoveryContext=Policy&{slot:string;token?:string;places?:Bookmark[];conversation?:ConversationPrefs};
  type StoredDrafts={epoch?:string;ids?:string[];items?:unknown;expires?:number[];pending?:number[];receipts?:number[];quotes?:number[];sources?:(QuoteSource|null)[];files?:number[]};
  let draftSlot='',previewToken='',recoveryEpoch='',persistDrafts=true,switching=false;
  // A confirmed clear invalidates this tab's writer until it reads a
  // fresh context. Keep old and newly typed text visible without retrying
  // writes under the revoked epoch or claiming a storage failure.
  let clearedLease=false;
  let lateContext:Promise<void>|undefined;
  const detachedGroups=new Map<string,Draft[]>();
  function recoveryId(){return {scope,key,slot:draftSlot,epoch:recoveryEpoch,revision:localPrefs.revision}}
  function useContext(data:RecoveryContext,refreshArchive=true){
    if(recoveryEpoch!==data.epoch){
      clearedLease=false;
      parked.clear();
      // Never let a pre-clear in-memory cache repopulate the new storage.
      known.clear();draftIds.clear();originalRows.clear();deadlines.clear();quotedRows.clear();sourceRows.clear();fileRows.clear();detachedGroups.clear();pendingRows.clear();
    }
    if(data.slot)clearedLease=false;
    draftSlot=data.slot;previewToken=data.token||'';recoveryEpoch=data.epoch;globalSave=data.enabled;adapt(data.conversation||{});
    if(data.places&&rememberReading)bookmarks=data.places;
    if(active&&refreshArchive)archive.refresh(turns,busy);
    if(active)void inspectPrevious();
  }
  let groupRequest=0;
  async function offerGroups(){
    const request=++groupRequest;
    for(const button of all('.recover-group',choices))button.remove();
    const eligible=()=>active&&!disposed&&scope&&draftSlot&&!privateTab&&!switching&&!pending&&!voice&&
      !unreadable.has(key)&&writerAudience&&writerAudience===audience()&&route()===key&&identity(key)===account;
    if(!eligible())return;
    const epoch=scopeEpoch,id=recoveryId(),slot=id.slot;
    try{
      // Listing available drafts never holds the menu open or blocks entry.
      // A still-valid reply may arrive after the startup metadata deadline.
      const groups=await runtime?.sendMessage({op:'groups',...id});
      if(request!==groupRequest||choices.hidden||!Array.isArray(groups)||!eligible()||epoch!==scopeEpoch||
         id.scope!==scope||slot!==draftSlot||id.epoch!==recoveryEpoch||id.revision!==localPrefs.revision)return;
      for(const button of all('.recover-group',choices))button.remove();
      for(const {slot:target,edited,count} of groups){
        const time=new Date(edited).toLocaleString(zh?'zh-CN':'en',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
        const item=action('recover-group',[`恢复 ${count} 份草稿 · ${time}`,`Restore drafts (${count}) · ${time}`],
          'M3 11a9 9 0 1 1 2 7 M3 5v6h6 M12 7v5l3 2',()=>void restoreGroup(target,slot,epoch));
        close.before(item);
      }
    }catch{/* Keep all other actions available. */}
  }
  async function restoreGroup(target:string,slot:string,epoch:number){
    if(!active||!drafts.length||switching||pending||voice||draftSlot!==slot||scopeEpoch!==epoch||
       route()!==key||identity(key)!==account||unreadable.has(key))return;
    const original=drafts;
    switching=write.inert=true;
    try{
      if(!await readMetadata(save()))throw Error();
      if(epoch!==scopeEpoch||!active||pending||original!==drafts||key!==route()||identity(key)!==account)return;
      const data=await readMetadata(runtime?.sendMessage({op:'switch',...recoveryId(),target,deadline:Date.now()+900}),1200) as
        (RecoveryContext&{drafts:StoredDrafts})|undefined;
      if(!data||data.slot!==target)throw Error();
      if(epoch!==scopeEpoch||original!==drafts||key!==route()||identity(key)!==account)return;
      dismissReview();
      forgetRemoval();receipt=null;pressedQuote=undefined;
      parkPrivateEditors();
      if(known.get(key)?.length)detachedGroups.set(slot,original.filter(d=>!d.pageOnly));
      else detachedGroups.delete(slot);
      const cached=detachedGroups.get(target);
      detachedGroups.delete(target);
      useContext(data);
      known.delete(key);draftIds.delete(key);originalRows.delete(key);deadlines.delete(key);quotedRows.delete(key);sourceRows.delete(key);fileRows.delete(key);pendingRows.delete(key);
      await loadDrafts(false,data.drafts);
      if(cached&&cached.length===drafts.length&&cached.every((d,i)=>
        d.input.value===drafts[i].input.value&&d.expires===drafts[i].expires)){
        // A page-local File or live quote cannot be reconstructed from disk.
        drafts=cached;group.replaceChildren(...drafts.map(d=>d.row));updateControls();
      }
      resumePrivateEditors();updateControls();
      more.focus({preventScroll:true});
    }catch{
      if(epoch===scopeEpoch)notify(['未切换草稿，请重新打开菜单核对','Drafts unchanged. Reopen the menu to check.']);
    }finally{switching=write.inert=false}
  }
  const version=(t:Turn)=>t.replyId||'';
  function storePlace(){
    clearTimeout(placeTimer);placeTimer=0;
    if(!rememberReading||localPrefs.noStore||!active||!scope||!draftSlot||!runtime?.sendMessage||
       key===route()&&identity(key)!==account)return;
    const saved=archive.place();
    if(!saved&&archive.showing)return;
    const turn=saved?undefined:turns.find(t=>t.id===selected);
    const prompt=saved?.prompt??turn?.promptId,reply=saved?.reply??turn?.replyId;
    if(!prompt||!reply)return;
    const place=turn?positions.get(selected):undefined;
    // A provisional selection must not replace a saved line with zero.
    if(!place&&turn&&bookmarks.some(b=>matches(turn,b)))return;
    const mark=saved?.mark??(turn&&markAt(turn,place?.anchor));
    const record:Bookmark=[prompt,reply,saved?.y??place?.y??0,place?.left??0,mark?.offset??-1,mark?.dy??0];
    const inner=saved?.inner??place?.inner;
    if(inner?.length)record.push(inner.slice(0,16));
    const peers=turn?.shared?.map(x=>x.promptId);
    bookmarks=[record,...bookmarks.filter(b=>(b[2]||b[3]||b[6])&&
      (b[1]!==reply||b[0]!==prompt&&!peers?.includes(b[0]))).slice(0,24)];
    try{runtime.sendMessage({op:'place',...recoveryId(),at:lastReadAt,place:record,peers}).catch(()=>{})}catch{}
  }
  let lastReadAt=0;
  function saveLater(){
    if(!scope||!rememberReading||localPrefs.noStore||pendingTarget&&'bookmark' in pendingTarget)return;
    lastReadAt=performance.timeOrigin+performance.now();
    clearTimeout(placeTimer);placeTimer=window.setTimeout(storePlace,220);
  }
  // The trailing timer can be throttled or the renderer can exit before it
  // fires. Commit a settled reading gesture once, never every scroll tick.
  function finishReading(){
    readerScroll=false;
    if(active&&placeTimer&&!following&&scroller&&scroller.scrollTop===appliedScroll)storePlace();
  }
  function flushReading(){
    if(!active)return;
    rememberPosition();if(placeTimer)storePlace();
  }
  window.addEventListener('pagehide',flushReading,listen);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flushReading()},listen);
  let following=false,downIntent=0;
  function pauseFollow(){following=false;downIntent=0}
  function trackEnd(){
    if(!active||!scroller||!busy||!reading(turns.at(-1)))return;
    if(performance.now()<downIntent&&scroller.scrollHeight>scroller.clientHeight+2)
      following=scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-3;
  }
  function scrollIntent(delta:number){
    if(delta<=0){pauseFollow();return}
    if(!scroller||!busy||!reading(turns.at(-1))||scroller.scrollHeight<=scroller.clientHeight+2)return;
    downIntent=performance.now()+650;trackEnd();
  }
  window.addEventListener('wheel',event=>{
    if(event.isTrusted&&active&&event.timeStamp>=inputBoundary&&scroller?.contains(event.target as Node))scrollIntent(event.deltaY);
  },{...listen,capture:true,passive:true});
  document.addEventListener('keydown',event=>{
    if(!active||event.composedPath().includes(host))return;
    if(['PageDown','End','ArrowDown'].includes(event.key))scrollIntent(1);
    if(['PageUp','Home','ArrowUp'].includes(event.key))pauseFollow();
  },listen);
  for(const type of ['pointerdown','copy'])document.addEventListener(type,pauseFollow,{...listen,capture:true});
  document.addEventListener('selectionchange',()=>{if(!getSelection()?.isCollapsed)pauseFollow()},listen);
  function followEnd(){
    if(following&&active&&busy&&scroller&&reading(turns.at(-1))){
      nativeSlots.clearRoom();scroller.scrollTop=scroller.scrollHeight;rememberPosition();return true;
    }
    return false;
  }
  function rememberPosition(){
    if(archive.showing||viewportRepair||resuming)return;
    // Detached / emptied scroll hosts report zero during a site remount.
    if(!main?.isConnected||!scroller?.isConnected||!selected||!active)return;
    if(continuous()&&readerScroll&&appliedScroll!==scroller.scrollTop){
      // Derive the visible question from a native answer under the reading
      // line, without rescanning layout for every turn on every scroll.
      const rect=scroller.getBoundingClientRect();
      const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+Math.min(72,rect.height/4))?.closest('[data-td-answer]');
      const item=hit&&turns.find(turn=>turn.answers.includes(hit as El));
      if(item&&!reading(item)&&rows.has(item.id)){
        const old=rows.get(selected),next=rows.get(item.id)!;
        old?.card.classList.remove('selected');old?.row.setAttribute('aria-current','false');
        next.card.classList.add('selected');next.row.setAttribute('aria-current','true');next.card.append(source);
        selected=item.id;pickText.textContent=item.question;updateReadingState(item);
      }
    }
    const selectedTurn=turns[rows.get(selected)?.index??-1];
    if(selectedTurn?.id===selected&&!selectedTurn.user.isConnected)return;
    // A native rebase can leave a sliver of the right reply in view.
    // Preserve the passage even then. Never record the rebase as a read.
    if(continuous()&&!readerScroll&&appliedScroll>=0&&scroller.scrollTop!==appliedScroll&&!following&&
       (selectedTurn?.virtualized||positions.get(selected)?.anchor)){
      restorePosition();return;
    }
    trackEnd();
    const saved=positions.get(selected);
    if(scroller.scrollTop===appliedScroll&&(saved?.left??0)===scroller.scrollLeft)return;
    const layout=settling;
    if(layout&&appliedScroll>=0){
      if(layout.id===selected&&layout.intent===readingIntent&&(layout.painting||performance.now()<layout.until)&&
         (layout.height===undefined
           ? layout.lineOffset!==undefined||layout.restored||scroller.scrollTop<1||scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-1
           : saved&&layout.height!==scroller.scrollHeight)){
        restorePosition();return;
      }
      settling=undefined;
    }
    if(clampedByLayout(scroller)&&positions.get(selected)?.anchor?.node.isConnected){
      restorePosition();return;
    }
    const y=scroller.scrollTop, box=scroller.getBoundingClientRect();
    const place:Place={y,left:scroller.scrollLeft,inner:saved?.inner};
    if(selectedTurn?.id===selected){
      if(y>0)place.anchor=textAnchor(box,node=>selectedTurn.answers.some(answer=>answer.contains(node)));
      rememberFor(selectedTurn,place);
    }
    saveLater();
    appliedScroll=y;
  }
  // Offsets only, scoped to the matching question and answer version.
  // Keep existing PRE indices stable. The site also renders a
  // scrolling parent around CODE. Its offsets use -1, -2, ... instead.
  const codeBlocks=(turn:Turn,wrapped:boolean)=>turn.answers.flatMap(answer=>
    all(wrapped?'div:has(> code)':'pre',answer));
  document.addEventListener('scroll',event=>{
    const el=event.target;
    if(!active||!(el instanceof HTMLElement)||!scroller||el===scroller||!el.closest('[data-td-answer]'))return;
    const wrapped=el instanceof HTMLDivElement;
    if(wrapped?!el.querySelector(':scope > code'):!(el instanceof HTMLPreElement))return;
    const turn=turns[rows.get(selected)?.index??-1];
    if(!turn||turn.id!==selected||!turn.replyId)return;
    const ordinal=codeBlocks(turn,wrapped).indexOf(el);
    if(ordinal<0)return;
    const index=wrapped?-1-ordinal:ordinal;
    const place:Place=positions.get(selected)??{y:scroller.scrollTop,left:scroller.scrollLeft};
    const old=place.inner?.find(v=>v[0]===index);
    if((old?.[2]??0)===el.scrollLeft&&(old?.[3]??0)===el.scrollTop)return;
    place.inner=(place.inner??[]).filter(v=>v[0]!==index);
    if(el.scrollLeft||el.scrollTop)place.inner.unshift([index,el.textContent?.length??0,el.scrollLeft,el.scrollTop]);
    rememberFor(turn,place);saveLater();
  },{...listen,capture:true,passive:true});
  function restorePosition(atOrigin=false,explicit=false){
    if(!scroller||!selected)return;
    // While a saved virtual turn is mounting, the first layout can contain
    // just the shell, or a clamped 0px range. Rebuild from the original
    // bookmark once the answer is measurable, yielding to the first gesture.
    const guard=settling?.id===selected&&settling.intent===readingIntent&&
      (settling.painting||performance.now()<settling.until)?settling:undefined;
    const waiting=guard?.bookmark;
    if(waiting&&rememberReading){
      const turn=turns[rows.get(selected)?.index??-1];
      if(turn?.id===selected&&matches(turn,waiting)&&!turn.ambiguous&&turn.assistant?.offsetHeight)
        rememberFor(turn,bookmarkPlace(turn,waiting));
    }
    if(!positions.has(selected)&&bookmarks.length){
      const turn=turns[rows.get(selected)?.index??-1];
      const point=turn&&bookmarks.find(b=>matches(turn,b));
      if(point&&turn.id===selected)rememberFor(turn,bookmarkPlace(turn,point));
    }
    const place=positions.get(selected);
    // When both answers start at the origin there is nothing to restore.
    // Reading scrollTop after swapping their visibility would force layout.
    if(atOrigin&&!place?.y&&!place?.left&&!place?.anchor&&!place?.inner?.length){
      appliedScroll=0;return;
    }
    if(place?.inner?.length){
      const turn=turns[rows.get(selected)?.index??-1];
      if(turn?.id===selected)TurndeckReading.restoreInner(place.inner,wrapped=>codeBlocks(turn,wrapped));
    }
    if(place?.anchor&&!place.anchor.node.isConnected){
      const turn=turns[rows.get(selected)?.index??-1];
      if(turn?.id===selected)TurndeckReading.reconnect(place,turn);
    }
    const view=turns[rows.get(selected)?.index??-1];
    const savedAnchor=place?.anchor;
    let anchor=savedAnchor&&view?.answers.some(a=>a.contains(savedAnchor.node))?savedAnchor:undefined;
    const first=view?.answers[0],last=view?.answers.at(-1);
    // A caret inside a short answer is not a reason to crop its beginning.
    // Keep the reading line when the whole reply cannot fit in the pane.
    if(explicit&&continuous()&&anchor&&first&&last&&guard?.lineOffset===undefined&&
       last.getBoundingClientRect().bottom-first.getBoundingClientRect().top<=scroller.clientHeight-20){
      // User reselects a short reply: read it whole. An automatic rebase
      // or source handoff retains the actual saved line instead.
      if(place)delete place.anchor;
      anchor=undefined;
    }
    let y=place?.y??0;
    if(continuous()&&!anchor){
      // At the top there may be no text caret to save. A late native
      // rebase must preserve the measured line, not the entry inset.
      if(first){
        const rect=scroller.getBoundingClientRect();
        y=Math.max(0,scroller.scrollTop+first.getBoundingClientRect().top-rect.top-(guard?.lineOffset??10));
        if(explicit&&view.virtualized){
          const start=TurndeckArchive.firstLine(view,rect.top+y-scroller.scrollTop,rect.height);
          if(start)rememberFor(view,{...place,y,left:place?.left??0,anchor:start});
        }
      }
    }
    if(anchor&&place){
      const line=lineTop(anchor);
      if(line!==undefined){
        y=scroller.scrollTop+line-scroller.getBoundingClientRect().top-anchor.dy;
        // Media can insert siblings before a live paragraph. Refresh its
        // path before a later redraw can mistake a repeated line for this one.
        if(Math.abs(place.y-y)>.5){
          const turn=turns[rows.get(selected)?.index??-1];
          if(turn?.id===selected){anchor.path=undefined;TurndeckReading.track(place,turn)}
        }
        // Keep the fallback current if a later rerender detaches this node.
        place.y=y;
      }
    }
    if(nativeRange()&&first)nativeSlots.align(scroller,y);
    else nativeSlots.clearRoom();
    scroller.scrollLeft=place?.left??0;
    scroller.scrollTop=y;
    appliedScroll=scroller.scrollTop;
  }
  // Images, web fonts and equations can change a paragraph's position without
  // changing the column width. Never rewind a scroll the user has just made.
  const nativeSlots=new TurndeckReading.NativeSlots();
  const nativeRange=()=>continuous()&&main?.hasAttribute('data-app-shell-main-surface')&&turns[0]?.virtualized;
  function syncSlots(){
    if(viewportRepair?.sync)return viewportRepair.sync();
    if(active&&scroller&&nativeRange())nativeSlots.sync(turns,scroller.clientWidth,scroller);
  }
  const answerSize=new ResizeObserver(()=>{
    syncSlots();
    if(viewportRepair||followEnd())return;
    if(resuming){publishWhenReady();return}
    if(!active||!scroller||archive.showing)return;
    if(nativeRange()&&!readerScroll&&!earlier){restorePosition();return}
    if(!positions.get(selected)?.anchor&&!settling?.bookmark)return;
    if(scroller.scrollTop===appliedScroll||clampedByLayout(scroller))restorePosition();
  });
  const unseen = new Set<string>();
  // Newly observed changes live only for this page, never across sessions.
  function unread(turn:Turn,value:boolean){
    for(const peer of turn.shared??[turn]){
      if(value)unseen.add(peer.id);
      else unseen.delete(peer.id);
      const row=rows.get(peer.id)?.row;
      if(!row)continue;
      row.classList.toggle('new',value);
      if(!row.classList.contains('busy')){
        if(value)row.setAttribute('aria-description',t('未读回答','Unread reply'));
        else row.removeAttribute('aria-description');
      }
    }
  }
  const rows = new Map<string,Card>();
  let nextCardId=0;
  const tagged = new Set<El>();

  const tag = (el:El,name:string,flag=true) => {
    if (flag) {
      if(!el.hasAttribute('data-td-'+name))el.setAttribute('data-td-'+name,'');
      tagged.add(el);
    }
    else if(el.hasAttribute('data-td-'+name))el.removeAttribute('data-td-'+name);
  };
  let statusCopy:Copy, noticeCopy:Copy;
  const notify = (message:Copy) => {
    statusCopy=message;
    clearTimeout(noticeTimer);
    status.textContent=t(...message);
    noticeTimer=window.setTimeout(()=>{status.textContent=''},4800);
  };
  const offline:Copy=['网络已断开，草稿已保留。恢复连接后请手动发送。','Offline. Draft kept. Send manually when back online.'];
  window.addEventListener('online',()=>{
    if(statusCopy===offline){clearTimeout(noticeTimer);status.textContent=''}
  },listen);
  // A failed storage read isn't an empty collection. Keep new text in this
  // page until the previous session record is available to merge with it.
  const pageOnly=new Set<string>();
  // Hold actual editors, including their File objects and undo stacks, only
  // in this document. Never use the URL alone to recover a private draft.
  const parked=new Map<string,{scope:string;epoch:string;audience:string;retained:Draft[]}>();
  const privateEditors=new Map<string,{retained:Draft[];order:Map<string,number>}>();
  const privateKey=()=>JSON.stringify([account.replace(/^temporary:/,''),key]);
  function parkPrivateEditors(){
    if(!key||!account||!drafts.length)return;
    if(scope&&draftSlot&&writerAudience&&!privateTab){
      const retained=drafts.filter(d=>!d.pageOnly&&!needsReview(d)&&!d.originalOnly&&d!==pending);
      if(retained.length)parked.set(draftSlot,{scope,epoch:recoveryEpoch,audience:writerAudience,retained});
    }
    const retained=drafts.filter(d=>d.pageOnly&&(d.input.value||d.quote!==undefined||hasFiles(d)));
    if(retained.length)privateEditors.set(privateKey(),{retained,order:new Map(drafts.map(d=>[d.storageId,d.order]))});
  }
  function resumePrivateEditors(){
    if(!account||identity(key)!==account||key!==route()||!writerAudience||writerAudience!==audience())return;
    const held=parked.get(draftSlot);
    parked.delete(draftSlot);
    if(held&&held.scope===scope&&held.epoch===recoveryEpoch&&held.audience===writerAudience){
      drafts=drafts.map(d=>{
        const saved=held.retained.find(row=>row.storageId===d.storageId&&row.expires===d.expires&&
          row.input.value===d.input.value&&row.expires>Date.now()&&!d.originalOnly&&!needsReview(d)&&
          (row.files?.length??0)+(row.filesMissing??0)===(d.filesMissing??0));
        if(!saved)return d;
        if(saved.quote!==undefined)restoreQuote(saved,saved.source);
        return saved;
      });
      group.replaceChildren(...drafts.map(d=>d.row));
    }
    const previous=privateEditors.get(privateKey());
    if(!previous)return;
    privateEditors.delete(privateKey());
    if(drafts.length===1&&!drafts[0].input.value&&drafts[0].quote===undefined&&!hasFiles(drafts[0]))drafts=[];
    for(const d of previous.retained){
      if(d.quote!==undefined)restoreQuote(d,d.source);
      showStorage(d);
    }
    // Keep page-only editors interleaved with their original neighbours.
    // A changed order would silently redirect the next quote to another draft.
    const rank=(d:Draft)=>previous.order.get(d.storageId)??Number.MAX_SAFE_INTEGER;
    drafts=[...previous.retained,...drafts].sort((a,b)=>rank(a)-rank(b));
    for(const d of drafts)d.order=draftOrder++;
    group.replaceChildren(...drafts.map(d=>d.row));
  }
  const unreadable=new Set<string>();
  const retryRead=create('button','undo retry-read',t('重新读取此前草稿','Retry loading drafts'));
  retryRead.onclick=()=>void loadDrafts(true);
  // Turning recovery off changes future edits only. Keep protected editors
  // in this document, even if the preference is turned on again.
  // Keep warnings with the exact document cache, not with a transient row
  // or a position that can change when other drafts are removed.
  const unsaved=new WeakMap<string[],Set<string>>();
  function showStorage(d:Draft,failed=false){
    const existing=$('.draft-state',d.row);
    const text=failed?t('未保存 · 刷新或关页后可能丢失','Not saved · Changes may be lost on reload or close'):
      d.pageOnly&&(scope||clearedLease)&&(d.input.value||d.quote!==undefined||hasFiles(d))?
        t('仅本页 · 刷新或关页后不保留','This page only · Lost on reload or close'):'';
    if(!text){
      if(existing)existing.remove();
      describeRetention(d.input,d.pageOnly);
      return;
    }
    const note=existing??create('small','draft-state');
    note.classList.toggle('failed',failed);
    if(note.textContent!==text)note.textContent=text;
    if(!existing){note.setAttribute('role','status');d.row.append(note)}
    describeRetention(d.input,d.pageOnly);
  }
  const savingOff=()=>!!scope&&!privateTab&&!persistDrafts;
  function markEdit(d:Draft){
    d.expires=Date.now()+7*86400000;
    if((clearedLease||scope&&!privateTab&&(!draftSlot||!persistDrafts))&&!d.pageOnly){
      d.pageOnly=true;
      describeRetention(d.input,true);
    }
    if(d.pageOnly)showStorage(d);
  }
  // The app shell currently supplies no receipt. A matched request can only
  // offer a separate local action after leaving the chat, never authorize it.
  let localOffer:(()=>void)|undefined;
  let dismissStaleOffer:(()=>void)|undefined;
  function offerLocalClear(target:Element){
    const control=target.closest('button');
    if(!control||!/^(删除聊天|刪除聊天|Delete chat)$/i.test(control.textContent?.trim()||''))return;
    const dialog=control.closest<HTMLElement>('[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]');
    if(!dialog||dialog.closest('main,form')||!visible(dialog)||!scope||!(draftSlot||previewToken)||!runtime||!account.startsWith('['))return;
    const id=key.slice(3),owner=account,request={...recoveryId(),previewToken,confirmed:id};
    const row=document.querySelector('[data-sidebar-archive-chatgpt-id="'+id+'"]');
    const link=row?.querySelector<HTMLAnchorElement>('a[aria-current][href="'+key+'"]');
    const title=link?.textContent?.trim();
    if(!link||!title||!['page','true'].includes(link.getAttribute('aria-current')||'')||
      row?.querySelectorAll('a').length!==1||!dialog.innerText.includes(title))return;
    localOffer?.();
    const stillHere=()=>!disposed&&ownerIdentity(request.key)===owner;
    const home=()=>stillHere()&&location.pathname==='/'&&!new URLSearchParams(location.search).has('temporary-chat')&&!document.querySelector('a[href="'+request.key+'"]');
    const box=create('div','local-copy');
    box.setAttribute('role','group');box.setAttribute('aria-label',t('Turndeck 本机恢复','Turndeck local recovery'));
    const note=create('span','',t('这条对话在本机还有恢复数据。','Local recovery data remains for this chat.'));
    note.setAttribute('role','status');
    const clear=create('button','',t('清除此条…','Clear this chat’s copy…'));
    const close=button(['关闭','Dismiss'],'M6 6l12 12M6 18L18 6',()=>stop());
    let timeout=0;
    const stop=()=>{
      clearTimeout(timeout);observer.disconnect();box.remove();
      live.signal.removeEventListener('abort',stop);
      if(localOffer===stop){localOffer=undefined;dismissStaleOffer=undefined}
    };
    const observer=new MutationObserver(()=>{
      if(!stillHere()||route()&&route()!==request.key){stop();return}
      if(!home()||dialog.isConnected&&visible(dialog))return;
      observer.disconnect();
      void runtime!.sendMessage({...request,op:'has-local-copy'}).then(exists=>{
        if(localOffer!==stop)return;
        if(!exists||!home()){stop();return}
        box.append(note,clear,close);shadow.append(box);
        clearTimeout(timeout);timeout=window.setTimeout(stop,45000);
      }).catch(stop);
    });
    clear.onclick=async event=>{
      if(!event.isTrusted||!home()||!box.isConnected||document.hidden)return;
      if(!window.confirm(t('仅清除刚才这条对话在此浏览器中的全部草稿副本、阅读位置和已发问答？其他对话不受影响。已打开的稿件仅保留在原页面。此操作无法撤销。',
        'Clear all saved drafts, reading positions and saved answers for just this chat? Other chats are unaffected. Open drafts stay on their pages only. This cannot be undone.')))return;
      if(!home()||localOffer!==stop)return;
      clear.disabled=true;
      let ok=false;
      try{ok=await runtime!.sendMessage({...request,op:'clear-local-copy',includeHistory:true})===true}catch{}
      if(localOffer!==stop)return;
      clear.remove();
      note.textContent=ok?t('已清除此条对话的本机副本。','Local copy cleared.'):
        t('未能确认清除，请到 Turndeck 设置核对清除范围。','Clear not confirmed. Check the scope in Turndeck settings.');
      clearTimeout(timeout);timeout=window.setTimeout(stop,ok?3500:15000);
    };
    localOffer=stop;
    dismissStaleOffer=()=>{if(!stillHere()||box.isConnected&&location.pathname!=='/')stop()};
    timeout=window.setTimeout(stop,10000);
    live.signal.addEventListener('abort',stop,{once:true});
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-hidden','data-state','hidden']});
  }
  // Deletion needs both a trusted confirmation and a subsequent site receipt
  // naming the same conversation. A redirect, timeout or missing item is never proof.
  document.addEventListener('click',event=>{
    if(!event.isTrusted||!scope||!(draftSlot||previewToken)||!runtime||privateTab||!account||identity(key)!==account||
       key!==route()||!(event.target instanceof Element))return;
    const confirm=event.target.closest('[data-testid="delete-conversation-confirm-button"]');
    if(!confirm){offerLocalClear(event.target);return}
    const dialog=confirm?.closest('[role="dialog"],[role="alertdialog"],dialog');
    if(!dialog||dialog.closest('main [data-message-author-role]'))return;
    const id=key.slice(3);
    if(dialog.getAttribute('data-conversation-id')!==id)return;
    const request={...recoveryId(),previewToken,op:'erase-conversation',confirmed:id},owner=account;
    const observer=new MutationObserver(records=>{
      if(ownerIdentity(request.key)!==owner){stop();return}
      for(const record of records)for(const n of record.addedNodes){
        if(!(n instanceof Element)||!n.isConnected)continue;
        const selector='[role="status"][data-deleted-conversation-id],[role="alert"][data-deleted-conversation-id]';
        const proof=n.matches(selector)?n:n.querySelector(selector);
        if(!proof||proof.closest('[data-message-author-role],[data-turn],form')||
            proof.getAttribute('data-deleted-conversation-id')!==id)continue;
        stop();void runtime.sendMessage(request).catch(()=>{});return;
      }
    });
    const stop=()=>{observer.disconnect();clearTimeout(timer)};
    const timer=window.setTimeout(stop,15000);
    observer.observe(document.body,{subtree:true,childList:true});
    live.signal.addEventListener('abort',stop,{once:true});
  },{capture:true,...listen});
  // A sibling tab may already have navigated elsewhere when deletion is
  // confirmed. Resolve the old cache key without broadcasting chat IDs.
  const scopeKeys=new Map<string,string>();
  let preferenceRequest=0;
  function applyOptions(value?:Partial<ReaderOptions>){
    // Until the installed worker confirms Enter means Send, preserve the
    // keystroke as input. The explicit arrow remains available.
    if(disposed)return;
    if(!value?.draftLimit||![1,2,3,4].includes(value.draftLimit)||typeof value.rememberReading!=='boolean'){
      if(runtime)enterSends=false;
      return;
    }
    draftLimit=value.draftLimit;
    rememberReading=value.rememberReading;
    if(!rememberReading)resetReading();
    enterSends=value.enter==='send';startLatest=value.position==='latest';
    defaults={mode:value.mode??'single',width:value.width??'standard',scale:value.scale??100};
    // A second open reader keeps its live layout until the next entry.
    if(!active||!receivedLayout)applyLayout(defaults);
    receivedLayout=true;
    refreshAdd(editorRows());
  }
  async function readOptions(){
    const request=++preferenceRequest;
    try{
      const value=await runtime?.sendMessage({op:'reader-options'}) as ReaderOptions|undefined;
      if(request===preferenceRequest)applyOptions(value);
    }catch{if(request===preferenceRequest)enterSends=false}
  }
  const retentionChanged:PolicyListener=(msg,sender,respond)=>{
    if(disposed||sender.tab||sender.id!==extensionId)return;
    if(msg?.op==='confirm-route'){
      const root=conversation(),field=editor();
      respond(!!extensionId&&!!scope&&scope===msg.scope&&key===msg.key&&key===route()&&
        !privateTab&&!identifying&&account.startsWith('[')&&identity(key)===account&&
        !!root&&!!field&&surface(root,field,key)&&(!active||main===root&&writerAudience===audience()));
      return;
    }
    if(msg?.op==='history-reset'){
      if(!msg.scope||msg.scope===scope){
        archive.pause(turns);
        archive.reset(msg.reason==='clear',true);
        if(active)archive.refresh(turns,busy);
      }
      return;
    }
    if(msg?.op==='reader-options'){
      if(privateTab)return;
      if('pauseUntil' in msg&&(msg.pauseUntil===-1||Number(msg.pauseUntil)>Date.now()))noticeBox.hidden=true;
      preferenceRequest++;applyOptions(msg);return;
    }
    if(msg?.op==='conversation'&&msg.scope===scope&&msg.conversation){adapt(msg.conversation);return}
    if(msg?.op==='flight-changed'&&scope&&msg.scope===scope){void inspectPrevious();return}
    if(msg?.op==='groups-changed'&&scope&&msg.scope===scope){
      void inspectPrevious();
      if(active&&!choices.hidden)void offerGroups();
      return;
    }
    if(msg?.op!=='retention')return;
    confirmedBodies.rows.clear();
    if((msg.clear||msg.erased===scope&&msg.erased)&&msg.category!=='drafts')resetReading();
    if(msg.erased&&msg.category==='reading')return;
    if(msg.erased){
      for(const [id,item] of parked)if(item.scope===msg.erased)parked.delete(id);
      for(const id of detachedGroups.keys())if(id.startsWith('draft.'+msg.erased+'.'))detachedGroups.delete(id);
      const erasedKey=scopeKeys.get(msg.erased);
      scopeKeys.delete(msg.erased);
      if(erasedKey){
        for(const map of [known,draftIds,originalRows,deadlines,quotedRows,sourceRows,fileRows,pendingRows,unreadable,pageOnly])
          map.delete(erasedKey);
        if(!msg.localOnly)privateEditors.delete(JSON.stringify([account,erasedKey]));
      }
      if(scope!==msg.erased)return;
      if(msg.localOnly){
        // Revoking a local copy cannot discard the sibling tab's live input.
        if(msg.category!=='drafts')draftSlot='';
        clearedLease=true;
        for(const d of [...drafts,...removed.map(item=>item.draft)]){d.pageOnly=true;showStorage(d)}
        return;
      }
      forgetRemoval();readEpoch++;sendAttempt++;
      closeReader(false);drafts=[];group.replaceChildren();draftSlot='';bookmarks=[];pending=null;receipt=null;
      scope=undefined;writerAudience='';return;
    }
    if(msg.clear&&msg.category!=='reading'){
      localOffer?.();
      if(msg.epoch===recoveryEpoch)return;
      clearedLease=true;recoveryEpoch=msg.epoch;
      // Page-only editors never entered recovery storage. They may be
      // the sole copy of unsent text in a different chat in this document.
      parked.clear();detachedGroups.clear();known.clear();
      for(const d of [...drafts,...removed.map(item=>item.draft)]){d.pageOnly=true;showStorage(d)}
      return;
    }
    if(msg.prior!==recoveryEpoch)return;
    // A policy change does not invalidate untouched local File objects.
    for(const held of parked.values())if(held.epoch===msg.prior)held.epoch=msg.epoch;
    recoveryEpoch=msg.epoch;globalSave=msg.enabled;persistDrafts=globalSave&&!localPrefs.noStore;
    for(const d of drafts)describeRetention(d.input,d.pageOnly);
  };
  // Only the installed toolbar can ask this frame to use its existing controls.
  // A popup cannot follow a SPA navigation, account change or document replacement.
  let ticket:{token:string;revision:number;state:string}|undefined;
  function toolbarState(){
    if(!host.isConnected||document.hidden)return 'blocked';
    const e=editor(),current=key===route()&&!!account&&identity(key)===account;
    const covered=!readerAvailable()||navigationActive()||openModal();
    const busyAction=pending||voice||switching||e&&dictating(e);
    if(active)return covered||!current||busyAction||main!==conversation()||!scroller?.isConnected?'leave':'split';
    if(covered)return 'blocked';
    if(!route())return location.pathname==='/'&&e?'start':'unavailable';
    if(!current||identifying||!viewReady)return 'unavailable';
    if(busyAction)return 'busy';
    // Refresh owns entry readiness. Open itself verifies the current native
    // transcript once at activation; popup inspection must not rescan it.
    return !entry.hidden&&visible(entry)?'ready':'unavailable';
  }
  const toolbar:PolicyListener=(msg,sender,respond)=>{
    if(disposed||!extensionId||sender.id!==extensionId||
       sender.url!=='chrome-extension://'+extensionId+'/popup.html'||msg?.op!=='toolbar')return;
    if(msg.from===undefined){
      const state=toolbarState();
      ticket={state,revision:scopeEpoch,token:crypto.randomUUID()};
      const canSave=!!scope&&!privateTab&&!!(draftSlot||previewToken)&&!identifying;
      respond({state,token:ticket.token,...appearance,canSave,canSaveHistory:canSave&&key.startsWith('/c/'),canWide:(scroller?.clientWidth??0)>800,
        draftCount:editorRows().filter(d=>d.input.value||d.quote!==undefined||hasFiles(d)||needsReview(d)).length,
        noStore:!!localPrefs.noStore});return;
    }
    const intent=ticket;
    ticket=undefined;
    const state=toolbarState();
    const leaving=active&&!msg.patch&&(state==='split'||state==='leave')&&
      (msg.from==='split'||msg.from==='leave');
    if(!intent||intent.token!==msg.token||intent.revision!==scopeEpoch||intent.state!==msg.from||
       !leaving&&(key!==route()||identity(key)!==account||state!==msg.from||state!=='split'&&state!=='ready')){
      respond({changed:false});return;
    }
    if(msg.patch){
      const {clear,includeHistory,...patch}=msg.patch;
      const same=()=>!disposed&&intent.revision===scopeEpoch&&key===route()&&identity(key)===account;
      if(!clear&&!('noStore' in patch)){
        if(!same()||state!=='split'){respond({changed:false});return}
        const delta=patch.reset?initialLayout:patch;
        if(privateTab){applyLayout({...appearance,...delta});respond({changed:true});return}
        runtime!.sendMessage({op:'reader-layout',patch:delta}).then(value=>{
          if(!same()||!value||!active){respond({changed:false});return}
          applyLayout({...appearance,...delta});respond({changed:true});
        },()=>respond({changed:false}));
        return true;
      }
      if(!scope||privateTab||!(draftSlot||previewToken)){respond({changed:false});return}
      const context={...recoveryId(),previewToken};
      const operation=clear?{op:'clear-local-copy',...context,category:clear,includeHistory:includeHistory===true,confirmed:true}:
        {op:'conversation',...context,patch};
      runtime!.sendMessage(operation).then(value=>{
        if(!same()||!value){respond({changed:false});return}
        if(!clear)adapt(value as ConversationPrefs);
        respond({changed:true});
      },()=>respond({changed:false}));
      return true;
    }
    if(active)closeReader(true);
    else open();
    respond({changed:active===(state==='ready')});
  };
  runtime?.onMessage?.addListener(toolbar);
  live.signal.addEventListener('abort',()=>runtime?.onMessage?.removeListener(toolbar));
  runtime?.onMessage?.addListener(retentionChanged);
  live.signal.addEventListener('abort',()=>runtime?.onMessage?.removeListener(retentionChanged));
  // The page holds only the last acknowledged references for its current
  // lease. A changed or removed row loses its reference before the next IPC.
  type SavedBody={text:string;expires:number;source:QuoteSource|null};
  let confirmedBodies={slot:'',epoch:'',rows:new Map<string,SavedBody>()};
  function save(required?:Draft) {
    if (!key||key!==route()||identity(key)!==account) return;
    // Do not send writes with a guessed storage policy or an old lease.
    if(clearedLease||scope&&!privateTab&&!draftSlot)return;
    // All indices are relative to this projection, including receipts,
    // quote sources and attachment flags. A later edit cannot declassify a draft.
    const {items,expires,quotes,files,pendingItems,receipts,ids,sources}=
      TurndeckDrafts.project<QuoteSource,Draft>(drafts,needsReview);
    deadlines.set(key,expires);fileRows.set(key,files);pendingRows.set(key,pendingItems);
    originalRows.set(key,receipts);draftIds.set(key,ids);quotedRows.set(key,quotes);sourceRows.set(key,sources);
    const savedKey=key;
    // An empty list is authoritative while the asynchronous storage removal is in flight.
    known.set(key,items);
    if(!runtime?.sendMessage||!recoverable()){
      if(!recoverable()&&drafts.some(d=>d.input.value||d.quote!==undefined||hasFiles(d))&&!pageOnly.has(key)){
        pageOnly.add(key);notify(['草稿仅保留在本页','Drafts are kept only on this page']);
      }
      return;
    }
    const current=()=>key===savedKey&&known.get(key)===items;
    const report=(missed:number[])=>{
      if(known.get(savedKey)!==items)return;
      const failed=new Set(missed.map(i=>ids[i]));
      if(failed.size)unsaved.set(items,failed);
      if(current())for(const d of drafts)if(!d.pageOnly)showStorage(d,failed.has(d.storageId));
    };
    const fail=()=>{
      report(ids.map((_,i)=>i));
      // The affected editor already carries its own persistent warning.
      // Only removal has no editor left where that result can be shown.
      if(!ids.length&&current()&&active)notify(['未确认本机草稿已移除','Local draft removal not confirmed']);
      return false;
    };
    try {
      const context=recoveryId(),stage=unreadable.has(key);
      const partial=!stage&&!!context.slot&&!!scope&&!privateTab&&persistDrafts;
      if(!partial||confirmedBodies.slot!==context.slot||confirmedBodies.epoch!==context.epoch)
        confirmedBodies={slot:context.slot,epoch:context.epoch,rows:new Map()};
      const bodies=confirmedBodies.rows;
      for(const id of bodies.keys())if(!ids.includes(id))bodies.delete(id);
      const payload=items.map((text,i)=>{
        const saved=bodies.get(ids[i]);
        if(saved&&saved.expires===expires[i]&&text===saved.text&&sources[i]===saved.source)return null;
        bodies.delete(ids[i]);return text;
      });
      const operation={op:stage?'stage':'save',...context,quotes,files,ids,expires,pending:pendingItems,receipts};
      const changes={...operation,items:payload,sources:sources.map((source,i)=>payload[i]===null?null:source)};
      return runtime.sendMessage(changes).then(async ok=>{
        // An older worker or an evicted baseline may require a full snapshot.
        // Never replay a superseded edit, or cross a lease or policy change.
        if((ok==='need-snapshot'||ok===undefined)&&payload.includes(null)&&current()&&
           confirmedBodies.rows===bodies&&persistDrafts&&!clearedLease&&context.slot===draftSlot&&
           context.epoch===recoveryEpoch&&context.scope===scope&&context.revision===localPrefs.revision&&
           key===route()&&identity(key)===account)
          ok=await runtime!.sendMessage({...operation,items,sources}).catch(()=>false);
        if(!ok||ok==='need-snapshot')return fail();
        const missing=(ok as {missing?:number[]}).missing;
        if(partial&&current()&&bodies===confirmedBodies.rows)
          ids.forEach((id,i)=>{
            if(missing?.includes(i))bodies.delete(id);
            else bodies.set(id,{text:items[i],source:sources[i],expires:expires[i]});
          });
        report(missing??[]);
        return required?!missing?.some(i=>ids[i]===required.storageId):!missing?.length;
      },fail);
    } catch { fail() }
  }
  const privateTab=(globalThis as typeof globalThis & {chrome?:{extension?:{inIncognitoContext?:boolean}}})
    .chrome?.extension?.inIncognitoContext;
  async function loadDrafts(merge=false,stored?:StoredDrafts) {
    dismissReview();
    const epoch=++readEpoch;
    if(!merge){clearQuoteChoice();group.replaceChildren();drafts=[];editing=undefined}
    const cached=known.get(key), dates=deadlines.get(key)??[], markers=quotedRows.get(key)??[];
    // A same-document chat switch can restore the page cache without a
    // worker read. Apply expiry on restoration, never to a live editor.
    const now=Date.now();
    const keep=!merge&&scope&&!privateTab&&cached?.length&&dates.some(time=>time<=now)
      ?cached.flatMap((_,i)=>dates[i]>now?[i]:[]):undefined;
    const local=keep?keep.map(i=>cached![i]):cached;
    const restoreWarning=(d:Draft,id:string)=>{
      d.storageId=id;
      if(cached&&unsaved.get(cached)?.has(id))showStorage(d,true);
    };
    const savedIds=draftIds.get(key)??[];
    const localIds=keep?keep.map(i=>savedIds[i]):savedIds;
    let ids=localIds;
    const localDates=keep?keep.map(i=>dates[i]):dates;
    const localQuotes=keep?keep.flatMap((old,i)=>markers.includes(old)?[i]:[]):markers;
    const savedSources=sourceRows.get(key)??[];
    const localSources=keep?keep.map(i=>savedSources[i]):savedSources;
    let sources=localSources;
    const fileMarkers=fileRows.get(key)??[];
    const originals=originalRows.get(key)??[];
    const localCopies=keep?keep.flatMap((old,i)=>originals.includes(old)?[i]:[]):originals;
    let copies=unreadable.has(key)?[]:localCopies;
    const flagged=pendingRows.get(key)??[];
    const localFlags=keep?keep.flatMap((old,i)=>flagged.includes(old)?[i]:[]):flagged;
    const localFiles=keep?keep.flatMap((old,i)=>fileMarkers.filter(j=>j===old).map(()=>i)):fileMarkers;
    let files=localFiles;
    let list=unreadable.has(key)?undefined:local;
    let expires=localDates, quotes=localQuotes, waiting:number[]=list?localFlags:[], failed=false;
    const current=()=>epoch===readEpoch&&!disposed&&route()===key&&identity(key)===account;
    const allowLocalEditing=()=>{
      unreadable.add(key);dock.prepend(retryRead);
      if(!merge){
        if(local?.length)for(const text of local)makeDraft(text,false,true);else makeDraft();
        for(const [i,id] of localIds.entries())if(drafts[i])restoreWarning(drafts[i],id);
        restoreFiles(files);
        for(const i of quotes)if(drafts[i])restoreQuote(drafts[i],localSources[i]);
        for(const [i,until] of expires.entries())if(drafts[i])drafts[i].expires=until;
        for(const i of localCopies)if(drafts[i])keepOriginal(drafts[i]);
        for(const i of localFlags)if(drafts[i])drafts[i].awaitingDelivery=normalized(drafts[i].input.value);
        resumePrivateEditors();updateControls();
      }
      merge=true;
    };
    if(!list && runtime?.sendMessage && recoverable()) {
      // Continue awaiting the original read. A stalled read cannot claim an empty store.
      const timer=merge?undefined:window.setTimeout(()=>{
        if(!current())return;
        allowLocalEditing();
        notify(['仍在读取此前草稿，新文字暂留本页','Still loading drafts. New edits are on this page only.']);
      },350);
      try {
        // A slow account lookup may outlive the automatic opening deadline.
        // Let the user type locally, but wait for this account's actual policy
        // before reading the saved group. A stale epoch would look like failure.
        if(scope&&!privateTab&&!draftSlot&&lateContext){
          await lateContext;
          if(!current())return;
        }
        if(scope&&!privateTab&&!draftSlot){
          const data=await runtime.sendMessage({op:'context',scope,key}) as RecoveryContext;
          if(!current())return;
          if(!data?.slot)throw Error();
          useContext(data);
        }
        const result=stored??await runtime.sendMessage({op:'read',...recoveryId(),resume:unreadable.has(key)}) as StoredDrafts|string[]|null;
        if(current()&&!Array.isArray(result)&&result?.epoch&&result.epoch!==recoveryEpoch&&(!scope||privateTab)){
          known.clear();draftIds.clear();deadlines.clear();quotedRows.clear();sourceRows.clear();fileRows.clear();pendingRows.clear();originalRows.clear();
          recoveryEpoch=result.epoch;clearedLease=false;
        }
        const items=Array.isArray(result)?result:result?.items;
        if(Array.isArray(items) && items.every(x=>typeof x==='string')){
          list=items;
          ids=!Array.isArray(result)&&Array.isArray(result?.ids)?result.ids:[];
          expires=!Array.isArray(result)&&Array.isArray(result?.expires)?result.expires:[];
          if(!Array.isArray(result)&&Array.isArray(result?.pending))waiting=result.pending;
          copies=!Array.isArray(result)&&Array.isArray(result?.receipts)?result.receipts:[];
          files=!Array.isArray(result)&&Array.isArray(result?.files)?result.files:[];
          sources=!Array.isArray(result)&&Array.isArray(result?.sources)?result.sources:[];
          quotes=!Array.isArray(result)&&Array.isArray(result?.quotes)?result.quotes:[];
        }else failed=true;
      } catch {failed=true}
      finally {clearTimeout(timer)}
    }
    if(!current())return;
    if(failed){
      allowLocalEditing();
      notify(['没有取回此前的草稿，已暂停覆盖。','Previous drafts unavailable. Saving paused.']);
      return;
    }
    dismissReview();retryRead.remove();
    const recovering=unreadable.delete(key);
    // Never replace the temporary editor during composition or a live selection.
    if(merge&&list?.length&&drafts.length===1&&!drafts[0].input.value&&drafts[0].quote===undefined&&!hasFiles(drafts[0])&&
       !drafts[0].row.contains(shadow.activeElement)&&!pending){
      group.replaceChildren();drafts=[];editing=undefined;
    }
    const start=merge?drafts.length:recovering?(local?.length||0):0;
    if(merge) {
      for(const text of list??[])makeDraft(text,false,true);
    }else {
      const texts=recovering?[...(local??[]),...(list??[])]:list;
      if(texts?.length)for(const text of texts)makeDraft(text,false,true);else makeDraft();
    }
    // A saved selection is evidence of intent, not a native attachment.
    if(recovering&&!merge){
      for(const [i,id] of localIds.entries())if(i<start)restoreWarning(drafts[i],id);
      for(const i of localCopies)if(i<start)keepOriginal(drafts[i]);
      for(const i of localFlags)if(i<start)drafts[i].awaitingDelivery=normalized(drafts[i].input.value);
      restoreFiles(localFiles);
      for(const i of localQuotes)if(drafts[i])restoreQuote(drafts[i],localSources[i]);
      for(const [i,until] of localDates.entries())if(i<start)drafts[i].expires=until;
    }
    for(const [i,id] of ids.entries())if(drafts[start+i])restoreWarning(drafts[start+i],id);
    for(const i of copies)if(drafts[start+i])keepOriginal(drafts[start+i]);
    for(const i of waiting)if(drafts[start+i])drafts[start+i].awaitingDelivery=normalized(drafts[start+i].input.value);
    restoreFiles(files,start);
    for(const i of quotes)if(drafts[start+i])restoreQuote(drafts[start+i],sources[i]);
    for(const [i,until] of expires.entries())if(drafts[start+i])drafts[start+i].expires=until;
    if(!merge&&!stored)resumePrivateEditors();
    if(!drafts.some(d=>!d.originalOnly))makeDraft();
    if(keep||recovering&&known.has(key))save();
    updateControls();
    if(active)syncComposer();
    if(drafts.some(needsReview))notify(unconfirmed);
    else if(recovering)notify(list?.some(Boolean)?['已恢复草稿','Drafts restored']:['草稿可正常保存','Draft saving available']);
  }
  const naturalSize=CSS.supports('field-sizing','content');
  function size(input:HTMLTextAreaElement){
    if(naturalSize)return;
    if(!input.getClientRects().length)return;
    input.style.height='auto';
    input.style.height=Math.max(24,input.scrollHeight)+'px';
  }
  // Use the same visible writing area for editing and whole-draft actions.
  // A few intersecting pixels do not expose a line of text. An independently
  // visible material control can still act on its own identified material.
  function draftClip(target:HTMLElement){
    const row=target.getBoundingClientRect(),area=group.getBoundingClientRect(),frame=write.getBoundingClientRect();
    const left=Math.max(0,row.left,area.left,frame.left),right=Math.min(innerWidth,row.right,area.right,frame.right);
    const top=Math.max(0,row.top,area.top,frame.top),bottom=Math.min(innerHeight,row.bottom,area.bottom,frame.bottom);
    return {row,left,right,top,bottom};
  }
  function draftInView(d:Draft,target:HTMLElement=d.input){
    if(!active||!d.row.isConnected||d.row.hidden)return false;
    const {row,left,right,top,bottom}=draftClip(target);
    if(right<=left||bottom<=top)return false;
    let y=(top+bottom)/2;
    if(target===d.input){
      // Align with the textarea's own line grid, including its independent
      // scroll offset. Require one entire line in the painted area.
      const style=getComputedStyle(target),line=parseFloat(style.lineHeight);
      const origin=row.top+target.clientTop+parseFloat(style.paddingTop)-target.scrollTop;
      const first=origin+Math.max(0,Math.ceil((top-origin-.5)/line))*line;
      if(!Number.isFinite(first)||first+line>bottom+.5)return false;
      y=first+line/2;
    }else if(bottom-top<row.height-.5||right-left<row.width-.5)return false;
    for(const fraction of [.5,.12,.88]){
      const x=left+(right-left)*fraction;
      if(document.elementFromPoint(x,y)===host&&target.contains(shadow.elementFromPoint(x,y)))return true;
    }
    return false;
  }
  // Offscreen controls remain reachable by normal keyboard navigation; a
  // clipped row with a visible footer must never advertise a whole-draft
  // action while its editor has no readable line.
  function clippedDraft(d:Draft){
    if(!active||!d.row.isConnected||d.row.hidden)return false;
    const {top,bottom,left,right}=draftClip(d.row);
    return bottom>top&&right>left&&!draftInView(d);
  }
  function parkDraftFocus(){
    group.focus({preventScroll:true});
    clearEditorCaret();
  }
  function clearEditorCaret(){
    // Chromium can still deliver insertion to a blurred textarea via the
    // document selection. Clear its collapsed proxy, retaining selectionStart
    // and selectionEnd on the actual field and any real answer selection.
    const selection=window.getSelection();
    if(selection?.isCollapsed)selection.removeAllRanges();
  }
  group.addEventListener('focus',clearEditorCaret);
  // Signed-in ChatGPT forwards unclaimed typing to its native composer at
  // document capture, before a shadow listener can protect a hidden editor.
  function neutralReaderTarget(event:Event){
    if(!active||nativeOpen||host.hasAttribute('data-covered'))return false;
    if(event.target===document.body||event.target===html)
      return !openModal()&&!nativeMenu();
    if(event.target!==host)return false;
    const field=event.composedPath()[0];
    return field instanceof HTMLElement&&!field.matches('textarea,input,[contenteditable="true"]');
  }
  window.addEventListener('keydown',event=>{
    // Space activates on release. This capture listener can keep the
    // site's own keyboard handler from seeing a reader command.
    if(active&&event.isTrusted&&!event.repeat&&(event.key===' '||event.key==='Enter')){
      const row=shadow.activeElement;
      keyPress=beginPress(row);
      if(keyPress&&event.key===' '){inputBoundary=Math.max(inputBoundary,event.timeStamp);cancelHistoryIntent()}
    }
    if(event.metaKey||event.ctrlKey||event.altKey||
       event.key.length!==1&&event.key!=='Process'&&event.keyCode!==229&&event.key!=='Enter')return;
    if(!neutralReaderTarget(event))return;
    // Keep Space/Enter activation and scrolling, as well as normal shortcuts.
    if(event.key==='Enter'&&shadow.activeElement!==group)return;
    if(event.key!==' ')event.preventDefault();
    event.stopPropagation();
  },{...listen,capture:true});
  window.addEventListener('paste',event=>{
    if(neutralReaderTarget(event)){event.preventDefault();event.stopPropagation()}
  },{...listen,capture:true});
  group.addEventListener('click',event=>{
    if(event.target===group)parkDraftFocus();
  });
  // Measure after layout and only if the focused field has actually resized.
  // Do not scroll on focus, after a manual scroll, or on behalf of a sibling.
  let revealEdit:Draft|undefined;
  const editedSize=new ResizeObserver(entries=>{
    const d=revealEdit;
    if(!d||!entries.some(e=>e.target===d.input))return;
    revealEdit=undefined;
    if(!active||!d.row.isConnected||shadow.activeElement!==d.input)return;
    const clipped=d.row.getBoundingClientRect().bottom-group.getBoundingClientRect().bottom;
    if(clipped>0)group.scrollTop+=clipped;
  });
  function syncDraftViewport(){
    if(port)unpinMic();
    if(!active)return;
    for(const d of drafts)syncEditorActions(d);
    const owner=deliveryReview?.owner;
    if(owner&&!draftInView(owner))dismissReview();
    const field=shadow.activeElement;
    if(!revealEdit&&editing&&editing.input===field&&!draftInView(editing))parkDraftFocus();
  }
  function guardDraftViewport(){revealEdit=undefined;syncDraftViewport()}
  for(const region of [group,write])region.addEventListener('scroll',guardDraftViewport,{passive:true});
  const draftViewportSize=new ResizeObserver(syncDraftViewport);
  const watchedDraftRows=new Set<HTMLElement>();
  draftViewportSize.observe(group);draftViewportSize.observe(write);
  function trackDraftViewport(){
    const rows=new Set(drafts.map(d=>d.row));
    for(const row of watchedDraftRows)if(!rows.has(row)){draftViewportSize.unobserve(row);watchedDraftRows.delete(row)}
    for(const row of rows)if(!watchedDraftRows.has(row)){draftViewportSize.observe(row);watchedDraftRows.add(row)}
  }
  function focusDraft(d:Draft) {
    d.input.focus({preventScroll:true});
    const rect=d.row.getBoundingClientRect(),area=group.getBoundingClientRect();
    if(rect.top<area.top)group.scrollTop+=rect.top-area.top-3;
    else if(rect.bottom>area.bottom)group.scrollTop+=rect.bottom-area.bottom+3;
    syncEditorActions(d);
  }
  // Keep the same textarea and its editing state until the undo window ends.
  // Creation order survives deletions, sends and new drafts during that window.
  function settleFocus(){
    if(!active||!visible(group)||window.getSelection()?.isCollapsed===false)return;
    const blank=drafts.find(d=>d!==pending&&!d.input.readOnly&&visible(d.row)&&
      !d.input.value&&d.quote===undefined&&!hasFiles(d)&&!d.row.querySelector('.check-delivery'));
    if(blank&&draftInView(blank)&&!needsReview(blank))focusDraft(blank);
    else parkDraftFocus();
  }
  let draftOrder=0;
  const removed:{draft:Draft;placeholder?:Draft;top:number;left:number;
    start:number;end:number;direction:HTMLTextAreaElement['selectionDirection']}[]=[];
  const undo=create('button','undo',t('撤销删除','Undo removal'));
  function describeUndo(){
    const d=removed.at(-1)?.draft;
    if(!d)return;
    const label=d.input.value.trim()||d.files?.[0]?.name||d.quote?.text||
      (hasFiles(d)?t('附件','Attachment'):t('引文','Quote'));
    const chars=Array.from(label.slice(0,40).replace(/\s+/gu,' '));
    const preview=chars.slice(0,10).join('')+(chars.length>10?'…':'');
    undo.textContent=t('撤销删除「'+preview+'」','Restore “'+preview+'”');
  }
  let undoTimer=0;
  function forgetRemoval(){
    clearTimeout(undoTimer);removed.length=0;undo.remove();undo.textContent='';
  }
  undo.onclick=()=>{
    if(!undo.isConnected||route()!==key)return;
    const item=removed.pop();
    if(!item)return;
    const {draft}=item,{input}=draft;
    // Undo replaces only the untouched editor created by this deletion.
    const blank=item.placeholder;
    if(blank&&drafts.length===1&&drafts[0]===blank&&!blank.input.value&&blank.quote===undefined&&!hasFiles(blank)){
      blank.row.remove();drafts.pop();
    }
    const next=drafts.findIndex(d=>d.order>draft.order);
    group.insertBefore(draft.row,drafts[next]?.row??null);
    drafts.splice(next<0?drafts.length:next,0,draft);
    if(savingOff()||clearedLease||scope&&!privateTab&&!draftSlot)markEdit(draft);
    if(!removed.length)forgetRemoval();else describeUndo();
    updateControls();size(input);focusDraft(draft);
    input.setSelectionRange(item.start,item.end,item.direction);
    input.scrollTop=item.top;input.scrollLeft=item.left;
    save();
  };
  function describeRetention(input:HTMLTextAreaElement,privateDraft=false){
    const title=input.parentElement?.querySelector('.draft-state.failed')?
      t('未保存 · 刷新或关页前可先复制此稿','Not saved · You can copy this draft before reloading or closing'):privateDraft?t('此稿仅保留在本页','This draft stays on this page only'):
      scope&&!privateTab&&!persistDrafts?t('已关闭保存，新建或改写的稿件只留本页','Saving off. New or edited drafts stay on this page only.'):
      scope&&!privateTab&&persistDrafts?t('未发稿在此设备保留 7 天，可逐条移除','Unsent drafts stay on this device for 7 days. Remove them individually.')
      :recoverable()?t('草稿仅在当前标签页内保留','Drafts stay in this tab only'):t('草稿仅保留在本页','Drafts stay on this page only');
    if(input.title!==title)input.title=title;
    if(input.getAttribute('aria-description')!==title)input.setAttribute('aria-description',title);
  }
  // Chromium can direct a native history command at the last changed
  // control, even while a different textarea owns the caret. Intercept only
  // while editing a draft. A browser menu action also emits beforeinput.
  // Measure only programmatic edits. A mirror respects wrapping, bidi and tabs without moving the selection.
  function revealCaret(field:HTMLTextAreaElement){
    if(!field.isConnected||field.scrollHeight<=field.clientHeight)return;
    const end=field.selectionDirection==='backward'?field.selectionStart:field.selectionEnd;
    if(!end){field.scrollTop=0;return}
    if(end===field.value.length){field.scrollTop=field.scrollHeight;return}
    const mirror=create('div'),css=getComputedStyle(field);
    mirror.style.cssText='position:fixed;visibility:hidden;pointer-events:none;left:0;top:0;box-sizing:border-box';
    for(const prop of ['font','line-height','letter-spacing','white-space','overflow-wrap','word-break','tab-size','padding','direction'])
      mirror.style.setProperty(prop,css.getPropertyValue(prop));
    mirror.style.width=field.clientWidth+'px';
    const mark=create('span');
    mark.textContent='\u200b';
    mirror.append(field.value.slice(0,end),mark,field.value.slice(end));shadow.append(mirror);
    const y=mark.offsetTop,h=parseFloat(css.lineHeight)||mark.offsetHeight;
    mirror.remove();
    if(y<field.scrollTop)field.scrollTop=Math.max(0,y-2);
    else if(y+h>field.scrollTop+field.clientHeight)field.scrollTop=y+h-field.clientHeight+2;
  }
  const {historyFor,pasteEdits}=TurndeckDrafts;
  function bindHistory(d:Draft,fromEmpty:boolean){
    return TurndeckDrafts.bind(d.input,visible,revealCaret,({added,missing,restored},redo)=>{
      const files=d.files??[];
      const next=redo?[...files,...added]:files.filter(f=>!added.includes(f));
      const left=(d.filesMissing??0)===(redo?missing:restored)?(redo?restored:missing):d.filesMissing;
      showFiles(d,next.length?next:undefined,left);
      if(stagedUpload?.draft===d){stagedUpload=undefined;uploadOwner=undefined}
    },fromEmpty);
  }
  function draftHistory(event:Event,redo:boolean){
    const field=shadow.activeElement;
    if(!active||!(field instanceof HTMLTextAreaElement)||!event.cancelable)return;
    // The unclaimed follow-up has no history. Chromium can otherwise
    // redirect Undo to the last edited control, including the frozen sender.
    if(field===continuation?.input){
      event.preventDefault();event.stopImmediatePropagation();return;
    }
    if(!historyFor.has(field))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(editing&&editing!==pending&&field===editing.input&&draftInView(editing))historyFor.get(field)!(redo);
  }
  document.addEventListener('beforeinput',event=>{
    if(event.inputType==='historyUndo'||event.inputType==='historyRedo')draftHistory(event,event.inputType==='historyRedo');
  },{...listen,capture:true});
  document.addEventListener('keydown',event=>{
    if(event.isComposing||event.keyCode===229||event.altKey||!(event.metaKey||event.ctrlKey))return;
    const key=event.key.toLowerCase();
    if(key==='z'||key==='y'&&event.ctrlKey)draftHistory(event,key==='y'||event.shiftKey);
  },{...listen,capture:true});
  const compositions=new WeakMap<HTMLTextAreaElement,()=>boolean>();
  const choosingText=()=>{
    const field=shadow.activeElement;
    return field instanceof HTMLTextAreaElement&&compositions.get(field)?.();
  };
  function makeDraft(value='',focus=false,restored=false,prepared?:Continuation) {
    if(port)unpinMic();
    const row=prepared?.row??create('div','draft');
    const input=prepared?.input??create('textarea');
    input.dir='auto';
    const temporary=clearedLease||account.startsWith('temporary:')||!restored&&savingOff()&&!!(input.value||value);
    describeRetention(input,temporary);
    input.rows=1;
    input.placeholder=t('继续提问…','Ask a follow-up…');
    // An accessibility or editing command can arrive as input only,
    // with the value and selection already installed by the browser.
    if(!prepared)input.value=value;

    const send=button(['发送到当前对话','Send to the current conversation'],'M12 20V4 M5 11l7-7 7 7',event=>{if(event.isTrusted)void submit(draft)});
    send.dataset.tdSend=''; send.classList.add('send');
    const draft:Draft={row,input,send,storageId:crypto.randomUUID(),pageOnly:temporary,order:draftOrder++,expires:Date.now()+7*86400000};
    const composing=bindHistory(draft,!!prepared);
    compositions.set(input,composing);
    // Cover keyboard commands and editing paths that bypass keydown.
    const guard=(event:Event)=>{
      if(event instanceof KeyboardEvent&&['Tab','Escape'].includes(event.key))return;
      if(event.target instanceof HTMLButtonElement&&event.target.closest('.draft-file')&&draftInView(draft,event.target))return;
      if(draftInView(draft))return;
      event.preventDefault();event.stopImmediatePropagation();
      if(row.contains(shadow.activeElement))parkDraftFocus();
    };
    for(const kind of ['keydown','beforeinput','paste','cut','drop','compositionstart'])
      row.addEventListener(kind,guard,true);
    const tools=create('div','tools');
    row.addEventListener('click',event=>{
      if(event.target===row||event.target===tools)focusDraft(draft);
    });
    const remove=button(['删除草稿','Delete draft'],'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7M14 10v7',()=>{
      if(voice?.d===draft||pending===draft||!drafts.includes(draft)||route()!==key||!draftInView(draft)) return;
      if(input.value||draft.quote!==undefined||hasFiles(draft)) {
        removed.push({draft,
          top:input.scrollTop,left:input.scrollLeft,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection});
        describeUndo();dock.prepend(undo);
        clearTimeout(undoTimer);undoTimer=window.setTimeout(forgetRemoval,8000);
      }
      // A pointer click on Remove can blur a different, deliberately
      // selected editor. Restore only that exact editor, never a neighbour.
      const previous=preserved;
      preserved=undefined;
      const item=drafts.length===1?removed.at(-1):null;
      drop(draft);
      if(item?.draft===draft)item.placeholder=drafts[0];
      if(previous&&drafts.includes(previous)&&visible(previous.row)&&!previous.input.readOnly)
        focusDraft(previous);
      else settleFocus();
    });
    let preserved:Draft|undefined;
    remove.addEventListener('pointerdown',()=>{
      preserved=drafts.find(d=>d!==draft&&d.input===shadow.activeElement);
    });
    remove.addEventListener('pointercancel',()=>{preserved=undefined});
    remove.addEventListener('keydown',()=>{preserved=undefined});
    remove.classList.add('remove');
    tools.append(fileControl(draft),remove,micSlot(draft),send);
    // Moving a focused textarea through append() cancels the system IME.
    if(!prepared){row.append(input);group.append(row)}
    row.append(tools);
    if(prepared?.released){
      draft.order=prepared.from.order;
      const next=drafts.findIndex(d=>d.order>draft.order);
      drafts.splice(next<0?drafts.length:next,0,draft);
    }else if(prepared){
      // Keep the original in recovery until the receipt settles. Leave a
      // distinct position for the successor even across deletion and undo.
      const from=prepared.from;
      for(const other of [...drafts,...removed.map(item=>item.draft)])if(other.order>from.order)other.order++;
      draft.order=from.order+1;
      drafts.splice(drafts.indexOf(from)+1,0,draft);
      replacement={from,draft};
    }else drafts.push(draft);
    const trackSize=()=>{
      editing=draft;
      editedSize.disconnect();editedSize.observe(input);
    };
    input.addEventListener('focus',trackSize);
    input.addEventListener('blur',()=>{
      editedSize.unobserve(input);
      if(revealEdit===draft)revealEdit=undefined;
    });
    if(shadow.activeElement===input)trackSize();
    input.addEventListener('input',event=>{
      if(TurndeckDrafts.repeatedInput.has(event)||!drafts.includes(draft)||disposed||key!==route())return;
      markEdit(draft);
      if(receipt?.draft===draft)receipt=null;

      // An edit may be undone or pasted back. Only hide the old retry action.
      dismissReview();
      refreshEditor(draft);
      size(input);save();
      if(shadow.activeElement===input)revealEdit=draft;
    });
    input.addEventListener('keydown',e=>{
      // Some IMEs drop the flag on the final key before compositionend.
      // Keep native candidate handling intact. Never infer a timeout.
      if(composing()&&(e.key==='Enter'||e.key==='Escape')){
        e.stopPropagation();
        if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229)e.preventDefault();
        return;
      }
      if(e.key==='Enter')e.stopPropagation();
      const action=TurndeckDrafts.returnAction(e,enterSends);
      if(action==='option-break'){
        e.preventDefault();
        if(input.readOnly||input.disabled||shadow.activeElement!==input||!draftInView(draft))return;
        replaceSelection(input,'\n',input.selectionStart,input.selectionEnd,'insertLineBreak');
        revealCaret(input);
      }else if(action==='send'){
        e.preventDefault();
        if(!e.repeat) void submit(draft);
      }
    });
    updateControls();size(input);if(!restored)syncMics();
    if(focus){focusDraft(draft);if(input.value)save()}
    return draft;
  }
  // The site accepted the question but displayed a different representation.
  // Keep the original in the same expiring record. No separate archive, no retry.
  function keepOriginal(d:Draft){
    if(d.originalOnly)return;
    d.originalOnly=true;d.row.dataset.original='';
    d.awaitingDelivery=undefined;
    d.input.readOnly=true;
    const info=create('div','original-note');
    const copy=create('button','copy-original',t('复制原文','Copy original'));
    copy.type='button';
    info.append(t('已送达，回显有差异','Received with changes'),copy);
    copy.onclick=async event=>{
      if(!event.isTrusted||!draftInView(d)||!drafts.includes(d)||route()!==key||identity(key)!==account)return;
      try{
        await navigator.clipboard.writeText(d.input.value);
        if(d.row.isConnected)copy.textContent=t('已复制','Copied');
      }catch{
        if(!draftInView(d))return;
        d.input.select();
        notify(['已选中原文，请使用系统复制。','Original selected. Use Copy.']);
      }
    };
    d.row.prepend(info);
  }
  function drop(draft:Draft) {
    if(repairing===draft)repairing=undefined;
    if(stagedUpload?.draft===draft)stagedUpload=undefined;

    $('.quote-choice',draft.row)?.remove();
    if(receipt?.draft===draft)receipt=null;
    if(editing===draft){editing=undefined}
    draft.row.remove();
    drafts=drafts.filter(d=>d!==draft);
    dismissReview();
    if(!drafts.some(d=>!d.originalOnly))makeDraft();
    updateControls();save();
  }
  const awaiting=create('div','awaiting');
  awaiting.setAttribute('role','status');
  awaiting.hidden=true;shadow.append(awaiting);
  const waitingLabel=()=>t('等待回答','Waiting for a reply');
  // A reader can open between a submitted question and its first answer.
  // Derive the lock from the transcript, including native sends and re-entry.
  function syncWaiting(){
    const tail=turns.at(-1);
    const id=tail?.response==='waiting'&&tail.id!==stoppedId?tail.id:'';
    if(!id||busy||id!==waitingId){
      clearTimeout(answerTimer);
      waitingId=id;
      waitingForAnswer=!!id;
      if(id&&!busy)answerTimer=window.setTimeout(()=>{
        if(!active||key!==route()||waitingId!==id||streaming())return;
        if(!tail?.answers.length)return;
        waitingForAnswer=false;checkRelease();
        updateReadingState();renderTurns();updateControls();
        notify(['暂未收到回答，请检查原对话。','No reply yet. Check the original chat.']);
      },15000);
    }
  }
  const note=create('span','',t('正在回答','Generating'));
  note.setAttribute('role','status');
  let stoppedId='';
  let stopTarget:HTMLButtonElement|null=null;
  const stop=button(['停止生成','Stop generating'],'M7 7h10v10H7z',event=>{
    if(!event.isTrusted)return;
    const e=editor(),target=stopButton();
    if(active&&e&&boundComposer(e)&&!populated(e)&&!hasAttachments(e)&&!nativeQuote(e)&&
       target&&target===stopTarget&&main===conversation()&&!navigationActive()){stoppedId=turns.at(-1)?.id||'';target.click()}
  });
  stop.classList.add('stop');
  // A single live native configuration, accessible with every draft.
  // No cached model choice and no synthetic confirmation of tool actions.
  const config=create('div','configuration');
  config.hidden=true;
  // Keep the real editor and any portal menus in their original DOM.
  // Never convert an app selection, mention or library file to plain text.
  const nativeTools=create('button','settings native-tools');
  nativeTools.type='button';nativeTools.hidden=true;
  let nativeOpen=false;
  const composerSize=new ResizeObserver(()=>{if(nativeOpen&&active)syncBottom()});
  const moreContext='button[type="button"][data-composer-navigation-target="add-context"],button[type="button"][data-testid="composer-plus-btn"]';
  function contextButton(e:El){
    const controls=all(moreContext,form(e)).filter(b=>visible(b)&&!b.closest(inactive)&&
      !b.matches('[data-composer-submit],[data-composer-primary-action],[data-testid=send-button]'));
    return controls.length===1?controls[0]:null;
  }
  function nativeMenu(){
    return !!composer?.querySelector('[data-composer-navigation-target][data-state=open],[data-testid=composer-plus-btn][aria-expanded=true]')||
      all('[data-composer-overlay-floating-ui]').some(node=>visible(node)&&!node.closest(inactive));
  }
  function showNative(value:boolean){
    if(!composer||!active||value===nativeOpen)return;
    dismissReview();unpinMic();
    for(const target of all('[data-td-anchor]',composer))unpin(target);
    nativeOpen=value;
    if(!value)clearVars(composer,inputVars);
    tag(composer,'native',value);
    composerSize.disconnect();
    if(value){
      composerSize.observe(composer);
      if(narrow){compactWriting=false;panelOpen=false}
    }
    if(!geometry()){closeReader(false);return}
    updateControls();syncComposer();syncConfig();
  }
  nativeTools.onclick=event=>{
    const e=editor();
    if(!event.isTrusted||!active||!e||!boundComposer(e)||pending||voice||!composer)return;
    if(nativeOpen){
      if(dictating(e)||nativeMenu()){e.focus({preventScroll:true});return}
      showNative(false);return;
    }
    if(!contextButton(e))return;
    showNative(true);
    // Only the person using the page may activate an actual native tool.
    if(nativeOpen&&boundComposer(e)){
      const rect=e.getBoundingClientRect();
      if(!rect.width||!rect.height||rect.bottom>innerHeight+1||rect.top<0||rect.right>innerWidth-rightInset+1||
         rect.left<parseFloat(html.style.getPropertyValue('--td-input-left'))-1){
        closeReader(false);
      }
      if(e===editor())e.focus({preventScroll:true});
    }
  };
  const {configSelector,configControls,configName,configState,voiceButton,composerText,sameInput,afterNativeInput}=TurndeckComposer;
  // A transformed ancestor establishes the native popover's fixed origin.
  // The shell may move it again after the opening click. Track only the
  // live anchor's two chains, and never observe the offsets we write.
  let pin:{target:El;control:El;opening:boolean;stop:()=>void}|undefined;
  function alignSetting(){
    if(!pin)return;
    const {target,control}=pin;
    if(!active||!composer?.contains(target)||!target.isConnected||!control.isConnected||
       !pin.opening&&!target.matches('[aria-expanded=true],[data-state=open]')){
      unpin(target);return;
    }
    const anchor=control.getBoundingClientRect(),origin=target.getBoundingClientRect();
    if(!anchor.width||!anchor.height){unpin(target);return}
    const shift=(key:string,delta:number)=>{
      if(Math.abs(delta)>.5)target.style.setProperty(key,((parseFloat(target.style.getPropertyValue(key))||0)+delta)+'px');
    };
    shift('--td-x',anchor.left-origin.left);shift('--td-y',anchor.top-origin.top);
  }
  function pinSetting(target:El,control:El){
    if(pin)unpin(pin.target);
    const changed=new MutationObserver(alignSetting),size=new ResizeObserver(alignSetting);
    for(let el=target.parentElement;el;el=el.parentElement)
      changed.observe(el,{attributes:true,attributeFilter:['style','class']});
    size.observe(control);size.observe(write);size.observe(target);
    const current=pin={target,control,opening:true as boolean,stop:()=>{
      changed.disconnect();size.disconnect();
    }};
    target.setAttribute('data-td-anchor','');
    target.style.setProperty('--td-x','0px');target.style.setProperty('--td-y','0px');
    alignSetting();
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(pin!==current)return;
      current.opening=false;alignSetting();
    }));
  }
  function unpin(target:El){
    if(pin?.target===target){pin.stop();pin=undefined}
    target.removeAttribute('data-td-anchor');
    target.style.removeProperty('--td-x');target.style.removeProperty('--td-y');
  }
  // A visible setting can be read-only, or a control can be repurposed
  // between rendering the mirror and a click. Never use it as a submit.
  const canOpenSetting=(b:HTMLButtonElement)=>b.type==='button'&&
    b.matches('[aria-haspopup]:not([aria-haspopup="false"]),[data-octane-web-search-toggle],[data-octane-web-search-pill]')&&
    !b.matches('[data-octane-composer-auth-tool],:disabled,[aria-disabled="true"],[aria-busy="true"],[data-loading="true"],[aria-expanded="true"],[data-composer-primary-action],[data-composer-submit],[data-testid="send-button"]')&&
    !otherAction(b)&&!isStop(b);
  function syncConfig(bound?:boolean){
    if(deliveryReview&&deliveryReview.configuration!==configState())dismissReview();
    const controls=configControls().filter(configName);
    const e=editor(),badBinding=!!e&&!(bound??boundComposer(e));
    nativeTools.hidden=!nativeOpen&&(!e||!contextButton(e));
    nativeTools.toggleAttribute('data-unavailable',badBinding);
    disabled(nativeTools,!!pending||!!voice||badBinding);
    nativeTools.setAttribute('aria-expanded',String(nativeOpen));
    nativeTools.setAttribute('aria-pressed',String(nativeOpen));
    const toolsLabel=nativeOpen?t('收起 ChatGPT 输入框','Hide ChatGPT composer'):t('ChatGPT 输入框','ChatGPT composer');
    if(nativeTools.textContent!==toolsLabel)nativeTools.textContent=toolsLabel;
    nativeTools.title=t('在分栏内使用 ChatGPT 原输入框。草稿单独保留。','Use the ChatGPT composer in split view. Drafts stay separate.');
    if(!nativeTools.hidden&&!nativeTools.isConnected)dock.append(nativeTools);
    if(nativeTools.hidden)nativeTools.remove();
    config.hidden=nativeOpen||!controls.length;
    while(config.children.length>controls.length)config.lastElementChild!.remove();
    controls.forEach((target,index)=>{
      const name=configName(target);
      let control=config.children[index] as HTMLButtonElement|undefined;
      if(!control){control=create('button','settings');config.append(control)}
      if(control.textContent!==name)control.textContent=name;
      control.toggleAttribute('data-unavailable',badBinding||!canOpenSetting(target));
      control.disabled=!!pending||control.hasAttribute('data-unavailable');
      const pressed=target.getAttribute('aria-pressed');
      if(pressed===null)control.removeAttribute('aria-pressed');else control.setAttribute('aria-pressed',pressed);
      control.title=name+t(' · 所有草稿共用',' · Shared by all drafts');
      control.onclick=event=>{
        const field=editor();
        if(!event.isTrusted||key!==route()||pending||field&&!boundComposer(field)||!configControls().includes(target)||configName(target)!==name)return;
        if(canOpenSetting(target)){
          // Position the native menu's anchor at its visible counterpart.
          // Leave the site's editor mounted and its tab order untouched.
          if(composer?.contains(target)&&control&&target.hasAttribute('aria-haspopup'))pinSetting(target,control);
          target.click();syncConfig();
        }
      };
    });
    if(pin){
      if(nativeOpen||controls[Array.from(config.children).indexOf(pin.control)]!==pin.target)unpin(pin.target);
      else alignSetting();
    }
  }
  const needs='[data-requires-user-action="true"],[data-message-status="requires_action"],[data-testid="approval-request"],[data-testid="user-input-request"]';
  const need=create('button','need');
  need.hidden=true;
  const older=create('button','older',t('加载更早的问题','Load earlier questions'));
  older.hidden=true;nav.before(older);
  const historyButton=()=>TurndeckComposer.historyButton(main);
  // One native request per verified head. Only additional, unconsumed
  // movement can authorize the next request after a prepend.
  type HistoryLine={turn:Turn;top:number};
  const historyTimeout=2200;
  type HistoryMotion={region:El;last:number;wheelAt?:number;speed:number;remaining:number;covered:number;supplied?:number;heads:Set<string>;waitingRange?:boolean;gate?:{button:HTMLButtonElement;head:Turn;started:number}};
  let earlier:{head:string;control?:HTMLButtonElement;retry?:boolean;line?:HistoryLine;timer:number;touched?:boolean;started:number;motion?:HistoryMotion}|undefined;
  let historyMotion:HistoryMotion|undefined,historyLatency=110;
  let offscreen:{prompt:string;reply:string;question:string;place?:Place;mark?:TurndeckArchive.Mark}|undefined;
  let tailProbe:{tail:string;until:number}|undefined;
  let browsingHistory=false;
  let railIntent=0,readerIntent=0,touchY=0,readerLead=0;
  const historyOffset=new WeakMap<El,number>();
  function newMotion(region:El):HistoryMotion{
    return {region,last:0,speed:0,remaining:0,covered:0,heads:new Set()};
  }
  // Opening the reader can expose a short native window before there is
  // wheel input. Borrow the same in-flight request, never invent travel.
  let opening:HistoryMotion|undefined;
  const reserveLimit=3;
  function prepareRail(){
    if(!active||!panelOpen||busy||lostTail||pendingTarget||archive.showing||historyControl||earlier||
       !turns[0]?.virtualized||!hasNativeHistory(turns[0])||nav.scrollTop>=2*nav.clientHeight||
       nav.firstElementChild?.hasAttribute('data-saved-start'))return;
    opening=historyMotion=newMotion(nav);
    requestEarlier('rail');
    if(!earlier){opening=undefined;cancelHistoryIntent()}
  }
  // A click can interrupt the first batch. A new approach to the rail
  // may use the remainder of the opening budget. Never resume
  // unspent scrolling, button requests, or a page that made no progress.
  nav.addEventListener('pointermove',e=>{
    const motion=opening,head=turns[0];
    if(!motion||historyMotion||!e.isTrusted||e.buttons||e.pointerType!=='mouse')return;
    opening=undefined;
    if(motion.last||motion.heads.size>=reserveLimit||!panelOpen||busy||lostTail||pendingTarget||
       archive.showing||historyControl||nav.scrollTop>=4*nav.clientHeight)return;
    if(earlier){
      if(earlier.motion===motion)historyMotion=motion;
    }else if(head?.virtualized&&head.promptId&&hasNativeHistory(head)&&!motion.heads.has(head.promptId)){
      historyMotion=motion;
      requestEarlier('rail');
    }
  },{passive:true});
  let inputBoundary=-Infinity,endedAt=-Infinity;
  function cancelHistoryIntent(){
    endedAt=inputBoundary;
    if(historyMotion)historyOffset.delete(historyMotion.region);
    railIntent=readerIntent=0;historyMotion=undefined;
  }
  function endEarlier(){
    clearTimeout(earlier?.timer);earlier=undefined;
  }
  function idleEarlier(){
    opening=undefined;endEarlier();cancelHistoryIntent();
  }
  let lastUp=0,lastRetry=-Infinity;
  function historyBlocked(root:El,button:El|null){
    // A disabled or ambiguous history action must not be bypassed by
    // probing the scroll host. Do not interpret text inside a reply.
    if(!button&&all(TurndeckComposer.historySelector,root).some(b=>!b.closest(selector)&&visible(b)))return true;
    if(root.matches('[aria-busy=true],[data-rate-limited=true],[data-history-loading=true]'))return true;
    return all('[role=alert],[data-rate-limited=true]',root).some(el=>
      !el.closest(selector)&&visible(el)&&(el.dataset.rateLimited==='true'||
        /\b429\b|too many requests|rate limit|请求过于频繁|请求过多|操作过于频繁/i.test(el.textContent??'')));
  }
  function requestEarlier(origin:'rail'|'answer'|'natural'|'button'|'saved',gesture=false,overrun=0){
    const box=scroller,head=turns[0];
    // No action could be accepted without either a verified control
    // or a virtual boundary. Avoid a document-wide scan on every saved
    // card and every wheel over a fully mounted transcript.
    if((!historyControl&&!head?.virtualized)||(earlier&&!gesture&&origin!=='button'))return;
    if(!active||!box||!main||resuming||viewportRepair||pending||nativeOpen||voice||
       document.hidden||!head?.promptId||head.ambiguous||!head.user.isConnected||!box.isConnected||
       key!==route()||account!==identity(key)||account==='conflict'||main!==conversation()||
       window.getSelection()?.isCollapsed===false||openModal()||!validReader())return;
    const retry=TurndeckComposer.historyRetry(main),normal=historyButton();
    const button=retry||normal;
    if(retry===false||retry&&normal||button!==historyControl||(!button&&origin==='button')||
       historyBlocked(main,retry?null:button)){
      cancelHistoryIntent();return;
    }
    // A retry is a distinct user action. Scroll events, residual motion,
    // bookmark restores and selecting a saved answer never authorize one.
    if(retry){
      if((!gesture&&origin!=='button')||performance.now()-lastRetry<1000||earlier?.retry)return;
    }else if(earlier)return;
    if(!button&&(!head.virtualized||head.user.closest('[data-virtualized-turns-above=false]')))return;
    const turn=turns[rows.get(selected)?.index??-1];
    if(!offscreen&&(!turn||turn.id!==selected||turn.ambiguous))return;
    const line=turn?.answers[0]&&{turn,top:turn.answers[0].getBoundingClientRect().top};
    if(retry){
      endEarlier();cancelHistoryIntent();lastRetry=performance.now();
    }
    const motion=origin==='saved'||origin==='button'?undefined:historyMotion;
    if(motion?.heads.has(head.promptId))return;
    motion?.heads.add(head.promptId);
    if(motion){motion.waitingRange=false;motion.remaining+=overrun}
    railIntent=readerIntent=0;
    earlier={head:head.promptId,control:normal||undefined,retry:!!retry,line,motion,started:performance.now(),
      timer:window.setTimeout(idleEarlier,historyTimeout)};
    if(button){
      button.click();
    }else if(origin!=='natural'){
      requestBoundary(turns,'start',true);
      if(!viewportRepair){endEarlier();cancelHistoryIntent()}
    }
  }
  function settleEarlier(next:Turn[]){
    const page=earlier;
    if(!page||!next.length||next[0].promptId===page.head)return;
    endEarlier();
    const at=next.findIndex(t=>t.promptId===page.head&&!t.ambiguous);
    if(at<1){cancelHistoryIntent();return}
    // A replaced answer or branch is not proof of a continuous page.
    if(page.motion&&(!next[0].promptId||page.motion.heads.has(next[0].promptId)||
       !turns.slice(0,next.length-at).every((old,i)=>old.promptId&&old.promptId===next[i+at].promptId&&
         old.question===next[i+at].question&&old.replyId===next[i+at].replyId&&!old.ambiguous&&!next[i+at].ambiguous)))
      cancelHistoryIntent();
    return {page,at};
  }
  function nativeDistance(region:El){
    // Saved questions can occupy many screens before the first web card.
    // They are already readable, but are never a reason to delay the web.
    if(region===nav&&nav.firstElementChild?.hasAttribute('data-saved-start')){
      const first=rows.get(turns[0]?.id)?.card;
      if(first)return nav.getBoundingClientRect().top-first.getBoundingClientRect().top;
    }
    return region.scrollTop;
  }
  // A new press cancels further loading, not the layout of a page
  // already on its way. Reconcile the native prefix before it can paint
  // above the new selection. refresh() owns pair and overlap validation.
  function flushHistoryPrefix(records:MutationRecord[]){
    if(!refreshFrame||viewportRepair||pending||document.hidden||earlier?.head!==turns[0]?.promptId)return;
    const first=turns[0]?.user.closest('[data-virtualized-turn]');
    if(first?.isConnected&&records.some(r=>r.nextSibling===first&&r.addedNodes.length&&
       [...r.addedNodes].every(n=>n instanceof Element&&n.isConnected&&n.matches('[data-virtualized-turn]'))))
      settleViewport();
  }
  function hasNativeHistory(head:Turn){
    // The live app shell exposes an estimated leading spacer instead
    // of a page flag. A zero estimate can be transient during hydration.
    const flag=head.user.closest('[data-virtualized-turns-above]');
    if(flag)return flag.getAttribute('data-virtualized-turns-above')==='true';
    const margin=main?.hasAttribute('data-app-shell-main-surface')&&head.user.closest('[data-virtualized-turn]')?.parentElement?.style.marginTop;
    return !!margin&&margin.endsWith('px')&&parseFloat(margin)>0;
  }
  // One horizon for both a wheel packet and a completed page. When the
  // user consumes more than the site can deliver in one round trip, leave
  // room for the next serial batch too. Prediction never authorizes travel.
  function historyLead(motion:HistoryMotion,more:boolean,interval=15,packet=0){
    const height=motion.region.clientHeight;
    // Estimate one packet per frame until we have a measured interval.
    // Only measured velocity may extend the lead across a second page.
    const cadence=motion.speed?Math.min(60,interval):15;
    const speed=motion.speed||packet/cadence;
    const travel=speed*historyLatency;
    const fast=more&&!historyControl&&motion.speed>0&&travel>(motion.supplied??height);
    const lead=travel*(fast?2:1)+speed*(50+cadence);
    return Math.min(height*(fast?5:3),lead);
  }
  function continueHistory(result:ReturnType<typeof settleEarlier>){
    if(!result)return;
    const {page,at}=result,motion=page.motion;
    const elapsed=Math.min(1200,performance.now()-page.started);
    historyLatency=.7*historyLatency+.3*elapsed;
    if(!motion||motion!==historyMotion)return;
    const region=motion.region,rail=region===nav;
    if(!active||document.hidden||!region.clientHeight||(!rail&&region!==scroller))return;
    const edge=(turn:Turn)=>rail?rows.get(turn.id)?.card:turn.answers[0];
    const from=edge(turns[at]),to=edge(turns[0]);
    if(!from||!to)return;
    const supplied=from.getBoundingClientRect().top-to.getBoundingClientRect().top;
    if(supplied<1)return;
    motion.supplied=supplied;
    // Spend the wheel distance the browser could not apply at zero. A
    // short or sliding window may supply rows without growing scrollHeight.
    // Motion over already readable saved cards must drive the web too.
    // Never apply the same distance to the user's scroll position twice.
    const covered=Math.min(motion.covered,supplied);
    motion.covered-=covered;
    const step=Math.min(motion.remaining,supplied-covered);
    motion.remaining-=step;
    if(step>0&&region.scrollTop>0){
      // In continuous mode the reader is the site's own scroll host.
      // Landing on zero already dispatches its boundary event.
      if(!rail&&(!main||historyBlocked(main,historyButton()))){cancelHistoryIntent();return}
      region.scrollTop-=step;
      if(!rail){
        settling=undefined;rememberPosition();
        if(region.scrollTop<=0){
          requestEarlier('natural');
          return;
        }
      }
    }
    const head=turns[0],more=rail&&hasNativeHistory(head);
    if(rail){
      historyOffset.set(region,region.scrollTop);
      // While measuring a new batch the app shell reports zero leading
      // space. Another probe here only reopens the same window. Wait for
      // a verified range change, without holding the viewport or polling.
      if(!more&&!page.control&&nativeRange()){
        motion.waitingRange=motion.remaining+motion.covered>=1;
        return;
      }
      if(!motion.speed&&motion.last<=page.started&&!more)motion.remaining=0;
    }
    // A page can arrive a frame before its own load button is unlocked.
    // Carry only unused input and only across that same disabled button.
    // Never substitute a scroll probe, a replacement control or a retry.
    if(rail&&page.control){
      motion.gate={button:page.control,head,started:page.started};
      return;
    }
    // Before the first packet, fill a bounded area of the short rail.
    // Once input arrives, only the user's actual motion drives the lead.
    const reserve=!motion.last&&motion.heads.size<reserveLimit&&panelOpen&&!busy&&!lostTail&&
      region.scrollTop<4*region.clientHeight&&supplied<2*region.clientHeight;
    const projected=historyLead(motion,more);
    const travel=motion.remaining+motion.covered;
    if(more&&!historyControl&&head.virtualized&&
       (reserve||travel>=1||motion.last>page.started&&performance.now()-motion.last<80&&
        projected>0&&nativeDistance(region)<=projected)&&
       turns.slice(0,at).every(t=>t.promptId&&t.replyId&&t.assistant&&!t.shared&&!t.ambiguous&&(!reserve||responseOf(t)==='ready'))){
      requestEarlier('rail');
      return;
    }
    if(travel<1)return;
    // Let native size observers finish rebasing the old offset. Recheck
    // intent and identity immediately afterwards, before another probe.
    window.setTimeout(()=>{
      if(motion!==historyMotion||earlier||head.promptId!==turns[0]?.promptId||
         !region.clientHeight||!head.user.isConnected||(!rail&&!continuous()&&!offscreen))return;
      requestEarlier(rail?'rail':'answer');
    },0);
  }
  function resumeHistoryButton(motion:HistoryMotion){
    const gate=motion.gate;
    if(!gate)return;
    const {button,head}=gate,current=turns[0];
    if(!main||earlier||!panelOpen||performance.now()-gate.started>historyTimeout||!main.contains(button)||
       current?.user!==head.user||current.ambiguous||current.promptId!==head.promptId||
       current.replyId!==head.replyId||current.question!==head.question||
       retryControl||historyBlocked(main,button)){
      cancelHistoryIntent();return;
    }
    if(!historyControl&&button.matches(':disabled,[aria-disabled=true],[aria-busy=true],[data-loading=true]'))return;
    motion.gate=undefined;
    if(historyControl!==button)cancelHistoryIntent();
    else if(motion.remaining+motion.covered>=1)requestEarlier('rail');
  }
  function restoreHistoryLine(line:HistoryLine|undefined){
    const box=scroller;
    if(!line||!box)return;
    const {turn,top}=line,current=turns[rows.get(selected)?.index??-1];
    if(!current||!current.answers[0]||current.ambiguous||current.promptId!==turn.promptId||
       current.replyId!==turn.replyId||current.question!==turn.question)return;
    // Compute the residual after native scroll anchoring and after our own
    // hidden prompt styles. Never add scrollHeight deltas twice.
    const dy=current.answers[0].getBoundingClientRect().top-top;
    if(Math.abs(dy)>.5)box.scrollTop+=dy;
    appliedScroll=box.scrollTop;
    const place=positions.get(selected)??{y:appliedScroll,left:box.scrollLeft};
    place.y=appliedScroll;
    rememberFor(current,place);
    keepLine(undefined,undefined,continuous()?top-box.getBoundingClientRect().top:undefined);
  }
  function upward(region:El,delta:number,pixel=false,wheelAt?:number){
    if(!active||!scroller||!delta)return;
    opening=undefined;
    const rail=region===nav;
    if(!rail&&!continuous()&&!offscreen)return;
    if(delta>0){
      cancelHistoryIntent();
      const tail=turns.at(-1);
      const suffix=rail&&nav.lastElementChild?.hasAttribute('data-saved-end')?(nav.lastElementChild as El).offsetHeight:0;
      if(lostTail&&!pending&&!viewportRepair&&!earlier&&tail?.promptId&&tail.virtualized&&
         tail.user.isConnected&&!tail.ambiguous&&region.scrollTop+region.clientHeight+delta>=region.scrollHeight-suffix-1&&
         (!tailProbe||tailProbe.tail!==tail.promptId||performance.now()>tailProbe.until)&&
         main===conversation()&&route()===key&&account===identity(key)&&!openModal()){
        requestBoundary(turns,'end',true);
        if(viewportRepair)tailProbe={tail:tail.promptId,until:performance.now()+1500};
      }
      return;
    }
    const now=performance.now(),height=region.clientHeight;
    if(!height)return;
    // Wheel input can queue behind the very frame that delivered the
    // previous packet. A new packet sourced during that frame belongs
    // to the same burst, without treating an isolated jump as a fling.
    const queued=pixel&&historyMotion?.region===region&&wheelAt!==undefined&&wheelAt<=now&&
      wheelAt>=(historyMotion.wheelAt??Infinity)&&wheelAt-historyMotion.last<180&&now-historyMotion.last<historyTimeout;
    const fresh=!queued&&(!lastUp||now-lastUp>180);
    lastUp=now;
    if(fresh&&nativeDistance(region)+delta<=Math.min(height*1.05,600)){
      syncHistoryControl();
      if(retryControl){requestEarlier(rail?'rail':'answer',true);return}
    }
    if(historyMotion&&historyMotion.region!==region)cancelHistoryIntent();
    const gate=historyMotion?.gate;
    if(!historyMotion||(!earlier&&(gate?now-gate.started>historyTimeout:!queued&&now-historyMotion.last>180)))
      historyMotion=newMotion(region);
    const motion=historyMotion,delivery=now-motion.last;
    const stamp=wheelAt&&wheelAt<=now?wheelAt:undefined;
    const interval=stamp&&motion.wheelAt&&stamp>motion.wheelAt?stamp-motion.wheelAt:delivery;
    motion.wheelAt=stamp;
    if(motion.last&&(queued||delivery<180&&interval<180)){
      const speed=-delta/Math.max(8,interval);
      motion.speed=motion.speed ? .4*motion.speed+.6*speed : speed;
    }else motion.speed=0;
    motion.last=now;
    // The compositor can already have applied this wheel delta, even
    // before the scroll event. Charge only movement past the prior edge.
    const y=Math.max(region.scrollTop,historyOffset.get(region)??0);
    historyOffset.set(region,Math.max(0,y+delta));
    const distance=nativeDistance(region)+y-region.scrollTop;
    if(rail&&distance<y){
      const inSaved=Math.min(y,-delta,Math.max(0,-distance-delta));
      motion.covered+=inSaved;
    }
    if(motion.gate){
      motion.remaining+=Math.max(0,-delta-y);
      resumeHistoryButton(motion);
      return;
    }
    if(earlier){
      // The triggering gesture owns its first batch. Additional input
      // that reaches an already exhausted boundary is not discarded.
      // An outstanding page is still owned while the same gesture
      // continues. A quiet timeout must not turn its next packet into
      // another request for the same head. Never extend a button gate.
      if(!fresh&&!earlier.control&&earlier.motion===motion&&turns[0]?.promptId===earlier.head){
        clearTimeout(earlier.timer);
        earlier.timer=window.setTimeout(idleEarlier,historyTimeout);
      }
      earlier.motion=motion;
      motion.heads.add(earlier.head);
      motion.remaining+=Math.max(0,-delta-y);
      return;
    }
    const explicit=rail&&!!turns[0]&&hasNativeHistory(turns[0]);
    const packet=rail&&!historyControl&&pixel&&!motion.supplied?-delta:0;
    const approach=!explicit&&motion.supplied&&distance+delta>=motion.supplied-1?
      0:historyLead(motion,explicit,interval,explicit?packet:0);
    const base=Math.min(height*1.05,600);
    const lead=Math.max(base+Math.min(height,packet),approach);
    if(rail){
      railIntent=now+350;
      // A short rail cannot consume even the first wheel packet.
      // On a scrollable rail a single probe keeps the old line.
      if(distance+delta<=lead){
        const carry=pixel&&(motion.speed||!historyControl&&(explicit||region.scrollHeight<=height||nativeRange()));
        requestEarlier('rail',false,carry?Math.max(0,-delta-y):0);
      }
    }else{
      readerIntent=now+350;readerLead=lead;
      // Let a native movement land before probing. At zero there is no
      // scroll event, so the gesture itself must bridge that boundary.
      if(region.scrollTop<=0)requestEarlier('answer');
    }
  }
  function historyRegion(event:Event){
    if(!event.isTrusted||!active||!scroller)return;
    const path=event.composedPath();
    const region=path.includes(nav)?nav:(continuous()||offscreen)&&path.includes(scroller)?scroller:null;
    if(!region)return;
    for(const el of path){
      if(el===region)return region;
      if(el instanceof HTMLElement&&el.matches('input,textarea,select,[contenteditable=true]'))return;
      if(el instanceof HTMLElement&&el.scrollTop>0&&el.scrollHeight>el.clientHeight)return;
    }
  }
  older.onclick=event=>{if(event.isTrusted)requestEarlier('button')};
  // Only explicit actionable requests take precedence over a prior error.
  function nativeNotice(selector:string){
    return main&&all(selector,main).find(el=>!el.closest(inactive)&&el.closest('[data-td-answer],[data-td-hidden]'));
  }
  // The site can take over the whole viewport for navigation. Never
  // dismiss it or put a floating entry above its focus boundary.
  // The site retains inactive dialogs between visits. Their markup alone
  // must never veto an action or make the toolbar report a blocked page.
  function openModal(){
    return all('dialog[open],[aria-modal=true]').some(node=>{
      if(node.matches(':modal'))return true;
      if(node.closest(inactive)||!node.checkVisibility({visibilityProperty:true,opacityProperty:true}))return false;
      const r=node.getBoundingClientRect();
      return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight;
    });
  }
  // A host can stay connected while the site hides or disables it.
  // Only a usable reader may take the place of the native interface.
  function readerAvailable(){
    const style=getComputedStyle(host);
    return style.getPropertyValue('--td-page-ready').trim()==='1'&&style.pointerEvents!=='none'&&
      !host.closest('[inert],[aria-hidden=true]')&&host.checkVisibility({visibilityProperty:true,opacityProperty:true});
  }
  function navigationActive(m=conversation(),e=editor()){
    if(m?.closest('[inert]')||e?.closest('[inert]')&&openModal())return true;
    const dialog=currentElement('#ds-sidebar[aria-modal=true][role=dialog]');
    if(!dialog||dialog.closest(inactive)||getComputedStyle(dialog).visibility!=='visible')return false;
    const rect=dialog.getBoundingClientRect();
    return rect.width>0&&rect.height>0&&rect.right>0&&rect.left<innerWidth&&rect.bottom>0&&rect.top<innerHeight;
  }
  const configPending=()=>navigationActive()||nativeMenu()||configControls().some(b=>b.matches('[aria-expanded=true],[aria-busy="true"],[data-loading="true"]'))||!!nativeNotice(needs);
  let historyControl:El|null=null,retryControl=false;
  function syncHistoryControl(){
    const retry=TurndeckComposer.historyRetry(main),normal=historyButton();
    const load=retry===false||retry&&(!main||normal||historyBlocked(main,null))?null:retry||normal;
    // An inserted error row can move the visible answer even though the
    // message list did not change. Restore it before exposing the retry.
    if(retry&&!retryControl&&!continuous()&&!viewportRepair){
      if(earlier?.line)restoreHistoryLine(earlier.line);
      else if(scroller&&scroller.scrollTop===appliedScroll&&positions.get(selected)?.anchor?.node.isConnected)
        restorePosition();
    }
    retryControl=!!retry&&!!load;
    const label=retryControl?t('重试加载更早的问题','Retry loading earlier questions'):t('加载更早的问题','Load earlier questions');
    if(older.textContent!==label)older.textContent=label;
    historyControl=load&&visible(load)&&load.closest('main')===main&&!load.closest('form')?load:null;
    syncHistory();
  }
  function syncHistory(){
    older.hidden=!historyControl||(!query.value.trim()&&nav.scrollTop>2);
  }
  nav.addEventListener('scroll',()=>{
    historyOffset.set(nav,nav.scrollTop);
    syncHistory();
    if(railIntent&&performance.now()<railIntent&&nav.scrollTop<=2){
      railIntent=0;requestEarlier('rail');
    }
  },{passive:true});
  function placeNeed(){
    const parent=narrow&&panelOpen?aside:dock;
    if(need.parentElement!==parent)parent.insertBefore(need,parent===aside?nav:null);
    if(stop.parentElement&&stop.parentElement!==parent)parent.insertBefore(stop,parent===aside?write:null);
  }
  function syncStop(locked:boolean,bound?:boolean){
    const e=editor();
    stopTarget=locked&&e&&(bound??boundComposer(e))&&!populated(e)&&!hasAttachments(e)&&!nativeQuote(e)?stopButton():null;
    if(stopTarget){if(!stop.parentElement)dock.append(stop);placeNeed()}else stop.remove();
  }
  function syncNative(){
    if(!active)return;
    const e=editor(),bound=!!e&&boundComposer(e);
    if(!pending)syncComposer(bound);
    syncStop(busy||!!pending||waitingForAnswer,bound);
    if(!config.isConnected)dock.append(config);
    syncConfig(bound);
    syncHistoryControl();
    const notice=nativeNotice(needs)||nativeNotice(failure);
    const turn=notice&&turns.find(t=>t.answers.some(a=>a.contains(notice)));
    const action=notice&&notice.matches(needs);
    const old=$('.turn.needs',nav);
    if(old?.dataset.tdTurn!==turn?.id)old?.classList.remove('needs');
    need.hidden=!turn||!notice||!!notice.closest(inactive);
    if(turn&&notice&&!need.hidden){
      rows.get(turn.id)?.row.classList.add('needs');
      const text=action?t('需要操作','Action needed'):t('查看异常','View error');
      need.dataset.state=action?text:t('执行异常','Error');
      if(need.textContent!==text)need.textContent=text;
      need.onclick=()=>{
        if(notice.isConnected&&!notice.closest(inactive)&&notice.matches(needs+','+failure))revealNative(notice);
      };
    }else {need.onclick=null;old?.classList.remove('needs')}
    const attention=!need.hidden;
    if(pick.classList.contains('has-action')!==attention){
      for(const control of [pick,restore])control.classList.toggle('has-action',attention);
      updateUnread(true);
    }

  }
  // Give the next keystroke its final editor *before* the IME begins.
  // The unclaimed field takes no layout or storage slot. On first input
  // it becomes the ordinary draft in place, with no blur or text replay.
  type Continuation=Pick<Draft,'input'|'row'>&{from:Draft;released?:boolean};
  let replacement:{from:Draft;draft:Draft}|undefined;
  let continuation:Continuation|undefined;
  function endContinuation(){
    const field=continuation;
    if(!field)return false;
    continuation=undefined;
    const owned=shadow.activeElement===field.input;
    field.row.remove();
    return owned;
  }
  function deliveredDraft(from:Draft){
    const owns=continuation?.from===from&&shadow.activeElement===continuation.input;
    const alone=!drafts.some(d=>d!==from&&!d.originalOnly);
    // Keep the same IME target after a fast acknowledgement. Only the first
    // real input claims the vacated slot. Never focus another empty draft.
    if(owns&&!alone)continuation!.released=true;
    else endContinuation();
    pending=null;from.awaitingDelivery=undefined;drop(from);
    if(owns&&alone)focusDraft(editorRows()[0]);
  }
  function prepareContinuation(from:Draft){
    const row=create('div','continuation'),input=create('textarea');
    input.rows=1;input.dir='auto';input.tabIndex=-1;
    input.setAttribute('aria-label',t('继续提问','Ask a follow-up'));
    row.append(input);
    from.row.after(row);
    continuation={from,row,input};
    input.focus({preventScroll:true});
  }
  group.addEventListener('focusout',event=>{
    const field=continuation;
    if(field&&field.input===event.target)queueMicrotask(()=>{
      // Native insertion may borrow focus and return it in the same task.
      if(continuation===field&&shadow.activeElement!==field.input)endContinuation();
    });
  });
  function claimContinuation(event:Event){
    const field=continuation;
    if(!field||event.target!==field.input)return;
    if(event instanceof KeyboardEvent){
      const action=TurndeckDrafts.returnAction(event,enterSends);
      if(action==='send'){
        event.preventDefault();event.stopPropagation();return;
      }
      if(action!=='option-break'&&(event.metaKey||event.ctrlKey||event.altKey||
        event.key.length!==1&&event.keyCode!==229&&event.key!=='Process'))return;
    }
    if(event.type==='input'&&!field.input.value)return;
    if(event.type==='beforeinput'&&event instanceof InputEvent&&!event.inputType.startsWith('insert')){
      event.preventDefault();return;
    }
    if(!active||!visible(group)||shadow.activeElement!==field.input||
        (!field.released&&(field.from!==pending||!field.from.row.hidden&&!draftInView(field.from)))||
        route()!==key||identity(key)!==account||writerAudience!==audience()){
      event.preventDefault();event.stopImmediatePropagation();endContinuation();return;
    }
    focusDraft(promoteContinuation(field));
  }
  function promoteContinuation(field:Continuation){
    continuation=undefined;
    field.row.className='draft';field.input.removeAttribute('tabindex');
    return editing=makeDraft('',false,false,field);
  }
  for(const type of ['keydown','beforeinput','compositionstart','paste','input'])
    group.addEventListener(type,claimContinuation,true);
  let composerBlocked=false,uploadOwner:Draft|undefined;
  function leaveDraft(event:Event){
    if(continuation&&event.isTrusted&&(event.type!=='wheel'||event.timeStamp>=inputBoundary)&&endContinuation())parkDraftFocus();
  }
  for(const type of ['pointerdown','wheel','touchstart'])document.addEventListener(type,leaveDraft,{...listen,capture:true,passive:true});
  function disabled(button:HTMLButtonElement,state:boolean){
    if(button.disabled!==state)button.disabled=state;
  }
  function refreshAdd(available:Draft[]){
    const hide=draftLimit===1||available.length>=draftLimit;
    if(add.hidden!==hide)add.hidden=hide;
    if(actions.hidden!==(draftLimit===1))actions.hidden=draftLimit===1;
  }
  // A keystroke changes just this editor and possibly the shared Add button.
  // Global transitions (voice, native UI, pending, echo) still update every row.
  function refreshEditor(d:Draft,rows?:Draft[],remove=$<HTMLButtonElement>('.remove',d.row)!){
    const available=rows??editorRows();
    const blank=!d.originalOnly&&available.length===1&&!d.input.value&&d.quote===undefined&&!hasFiles(d);
    // Restored or unconfirmed originals have a direct, non-submitting path
    // to the native transcript even when a file still needs reattaching.
    const review=$<HTMLButtonElement>('.review-original',d.row);
    if(!d.originalOnly&&pending!==d&&needsReview(d)){
      if(!review){
        const inspect=create('button','review-original',t('核对原对话','Check original chat'));
        inspect.type='button';
        inspect.onclick=event=>{
          if(event.isTrusted&&active&&!pending&&!voice&&!switching&&drafts.includes(d)&&d.row.contains(inspect)&&
            draftInView(d)&&key===route()&&account===identity(key)&&writerAudience&&writerAudience===audience()&&needsReview(d))
            closeReader(false);
        };
        d.send.after(inspect);
      }
    }else if(review)review.remove();
    if(remove.hidden!==blank)remove.hidden=blank;
    syncEditorActions(d);
    if(!rows)refreshAdd(available);
  }
  function sendBlocked(d:Draft){
    return !!lostTail||busy||!!pending||waitingForAnswer||nativeOpen||!!voice||d.input.readOnly||!composer||
      composerBlocked&&uploadOwner!==d||(!d.input.value.trim()&&!hasFiles(d))||!!d.filesMissing||!!$('.quote-choice',d.row);
  }
  function syncEditorActions(d:Draft){
    const clipped=clippedDraft(d),frozen=voice?.d===d||pending===d;
    disabled(d.send,sendBlocked(d)||clipped);
    disabled($<HTMLButtonElement>('.remove',d.row)!,frozen||clipped);
    disabled($<HTMLButtonElement>('.attach',d.row)!,d.input.readOnly||clipped);
    const mic=$<HTMLButtonElement>('.mic',d.row)!;
    // The normal mic readiness is synchronized with the native composer.
    disabled(mic,clipped||mic.hasAttribute('data-unavailable'));
    for(const control of d.row.querySelectorAll<HTMLButtonElement>('.review-original,.check-delivery,.copy-original'))disabled(control,clipped);
  }
  function updateControls() {
    trackDraftViewport();
    if(continuation&&!continuation.released&&pending!==continuation.from)endContinuation();
    const locked=busy||!!pending||waitingForAnswer;
    const message=cancelText?t('等待发送按钮','Waiting for Send'):abortUpload?t('上传中','Uploading'):busy ? t('正在回答','Generating')
      : waitingForAnswer||receipt?.echo&&receipt.draft===pending ? waitingLabel() : t('正在确认发送…','Confirming send…');
    if(locked&&note.textContent!==message)note.textContent=message;
    // A full group can display the successor in the sender's slot. Failure
    // brings both back, even if recovery now exceeds the creation limit.
    if(replacement&&(pending!==replacement.from||!drafts.includes(replacement.draft)))replacement=undefined;
    const echoed=replacement?.from??(receipt?.echo&&pending===receipt.draft?pending:null);
    const available=drafts.filter(d=>d!==echoed&&!d.originalOnly);
    // A question can appear long before its answer. Keep one visible
    // editor even then, without moving a focused IME or borrowing a sibling.
    if(echoed&&!available.length){
      if(continuation?.from===echoed&&shadow.activeElement===continuation.input)
        promoteContinuation(continuation);
      else {endContinuation();makeDraft()}
      return;
    }
    let visibleIndex=0;

    drafts.forEach(d=>{
      const {row,input}=d,wasHidden=row.hidden,hidden=d===echoed;
      const frozen=voice?.d===d||pending===d;
      const readOnly=frozen||!!d.originalOnly;
      for(const b of row.querySelectorAll<HTMLButtonElement>('.quote button,.quote-choice button,.draft-file button'))
        disabled(b,readOnly);
      if(wasHidden!==hidden)row.hidden=hidden;
      if(row.hasAttribute('data-submitting')!==(d===pending))row.toggleAttribute('data-submitting',d===pending);
      if(!hidden&&!d.originalOnly)visibleIndex++;
      const name=d.originalOnly?t('已送达的原文，只读','Delivered original, read only'):t('问题草稿 ','Draft ')+Math.max(1,visibleIndex);
      if(!row.hasAttribute('role'))row.setAttribute('role','group');
      if(row.getAttribute('aria-label')!==name)row.setAttribute('aria-label',name);
      if(input.getAttribute('aria-label')!==name)input.setAttribute('aria-label',name);
      if(input.readOnly!==readOnly)input.readOnly=readOnly;
      const remove=$<HTMLButtonElement>('.remove',row)!;
      refreshEditor(d,available,remove);
      if(wasHidden&&!hidden)size(input);
    });
    if(port&&(pending||!port.slot.isConnected))unpinMic();
    if(actions.parentElement!==dock)dock.append(actions);
    refreshAdd(available);

    if(locked && !note.isConnected) dock.append(note);
    syncStop(locked);
    if(!locked||waitingForAnswer&&!busy&&!awaiting.hidden)note.remove();
    if(!pending||!abortUpload&&!cancelText)cancelUpload.remove();
    disabled(nativeTools,!!pending||!!voice||nativeTools.hasAttribute('data-unavailable'));
    if(active)for(const control of config.children)disabled(control as HTMLButtonElement,!!pending||control.hasAttribute('data-unavailable'));
  }

  // Persist only the selected excerpt with its source identity and offset.
  // Never replay stored text into the composer in place of a live selection.
  type QuoteSource={text:string;prompt:string;reply:string;part:number;start:number;partId?:string;width?:number};
  type Quote={text:string;raw:string;attached?:El;range:Range;answer:El;source:QuoteSource};
  function restoreQuote(d:Draft,source?:QuoteSource|null){
    d.source=source??undefined;
    showQuote(d,null);
  }
  const {quoteButton,quoteControl,quoteMarker,nativeQuotes,nativeQuote}=TurndeckMaterials;
  const missingQuote=()=>t('请重新选择引文','Select the quote again');
  // Repair keeps its original recipient even after another editor was selected.
  let repairing:Draft|undefined;
  function materialChanged(d:Draft){
    dismissReview();
    if(stagedUpload?.draft===d){stagedUpload=undefined;uploadOwner=undefined}
    if(receipt?.draft===d)receipt=null;
    markEdit(d);
    updateControls();save();
  }
  function editable(d:Draft){
    return active&&write.isConnected&&route()===key&&identity(key)===account&&drafts.includes(d)&&pending!==d&&!d.input.readOnly;
  }
  function clearQuoteChoice(){
    $('.quote-choice',group)?.remove();
    const target=repairing;repairing=undefined;
    if(target&&drafts.includes(target))showQuote(target,target.quote);
  }
  function showQuote(d:Draft,value:Quote|null|undefined){
    dismissReview();d.quote=value;
    d.source=value===null?d.source:value?.source;
    $('.quote-limit',d.row)?.remove();
    $('.quote-choice',d.row)?.remove();
    $('.quote',d.row)?.remove();
    if(value===undefined)return;
    const box=create('div','quote'),text=create('span','',d.source?.text||missingQuote());
    const source=d.source;
    const turn=source&&turns.find(t=>t.promptId===source.prompt&&t.replyId===source.reply);
    const origin=turn?.question||source?.prompt;
    text.dir='auto';text.title=[text.textContent,origin,source?.reply].filter(Boolean).join('\n');
    const current=()=>box.isConnected&&editable(d)&&!d.row.hidden&&d.quote===value;
    const remove=button(['移除引用','Remove quote'],'M6 6l12 12M6 18L18 6',()=>{
      if(!current())return;
      if(repairing===d)repairing=undefined;
      showQuote(d,undefined);materialChanged(d);
    });
    box.append(text);
    if(!value){
      const repair=create('button','repair',repairing===d?t('取消','Cancel'):t('重选','Reselect'));
      if(d.source)text.textContent=(repairing===d?t('请重新引用','Quote again'):t('待修复','Needs repair'))+' · '+d.source.text;
      else if(repairing===d)text.textContent=t('请在回答中重新引用','Quote the passage in its reply');
      repair.onclick=()=>{
        if(!current())return;
        const cancel=repairing===d;
        clearQuoteChoice();
        if(!cancel){repairing=d;showQuote(d,null)}
        updateControls();
      };
      box.append(repair);
    }
    box.append(remove);d.row.prepend(box);
  }
  function showRecipient(d:Draft){
    const quote=$('.quote',d.row);
    if(!quote||!d.quote||!visible(group))return;
    const anchor=d.row.offsetHeight<=group.clientHeight-8?d.row:quote;
    const box=anchor.getBoundingClientRect(),clip=group.getBoundingClientRect();
    if(box.top<clip.top+3)group.scrollTop+=box.top-clip.top-3;
    else if(box.bottom>clip.bottom-3)group.scrollTop+=box.bottom-clip.bottom+3;
    quote.classList.add('arrived');
    window.setTimeout(()=>quote.classList.remove('arrived'),1450);
  }
  function chooseQuote(d:Draft,quote:Quote){
    const old=d.quote;
    clearQuoteChoice();
    const choice=create('div','quote-choice');
    const text=create('span','',quote.text);
    text.title=quote.text;text.dir='auto';
    const replace=create('button','replace',t('替换引用','Replace'));
    const cancel=create('button','cancel',t('取消','Cancel'));
    const current=()=>choice.isConnected&&editable(d)&&!d.row.hidden&&d.quote===old;
    cancel.onclick=()=>{if(current()){choice.remove();updateControls()}};
    replace.onclick=()=>{
      if(!current())return;
      if(!validQuote(quote)){
        choice.remove();updateControls();
        notify(['选段已变化，请重新选择。','The passage changed. Select it again.']);return;
      }
      showQuote(d,quote);materialChanged(d);showRecipient(d);
    };
    choice.append(text,replace,cancel);$('.quote',d.row)?.after(choice);
    updateControls();choice.scrollIntoView({block:'nearest'});
  }
  function quotePartId(answer:El){
    return $('[data-message-id]',answer)?.dataset.messageId||answer.dataset.messageId||answer.dataset.transcriptKey;
  }
  function validQuote(q:Quote){
    return q.answer.isConnected&&q.answer.contains(q.range.commonAncestorContainer)&&
      (!q.source.partId||quotePartId(q.answer)===q.source.partId)&&
      q.range.toString()===q.raw&&turns.some(t=>(t.replyId||'')===q.source.reply&&
        (t.promptId||'')===q.source.prompt&&t.answers[q.source.part]===q.answer);
  }
  function selectedAnswer(){
    const selection=window.getSelection();
    if(selection?.rangeCount!==1||selection.isCollapsed)return;
    const range=selection.getRangeAt(0).cloneRange(), text=selection.toString();
    const node=range.commonAncestorContainer;
    const answer=(node instanceof Element?node:node.parentElement)?.closest<El>('[data-td-answer]');
    if(!answer||answer.hasAttribute('data-td-hidden')||!text.trim())return;
    // Continuous mode can show several answers. A shared answer still needs
    // an unambiguous prompt, not whichever question happens to be nearest.
    const owners=turns.filter(t=>t.answers.includes(answer));
    const turn=owners.length===1?owners[0]:owners.find(t=>t.id===selected);
    if(turn&&!turn.ambiguous){
      const prefix=new Range();prefix.selectNodeContents(answer);
      prefix.setEnd(range.startContainer,range.startOffset);
      const raw=range.toString(),start=prefix.toString().length;
      return {range,text,raw,answer,source:{text,prompt:turn.promptId||'',reply:turn.replyId||'',part:turn.answers.indexOf(answer),partId:quotePartId(answer),width:raw.length,start}};
    }
  }
  // The document selection can collapse a textarea's selection before the
  // site's Quote action arrives. Restore only the same, unedited field.
  type DraftCaret=[number,number,HTMLTextAreaElement['selectionDirection']];
  const draftCarets=new WeakMap<HTMLTextAreaElement,DraftCaret>();
  function rememberCaret(){
    const input=shadow.activeElement;
    if(!(input instanceof HTMLTextAreaElement)||!group.contains(input))return;
    const node=window.getSelection()?.anchorNode;
    if(node&&node!==host&&main?.contains(node)&&!window.getSelection()?.isCollapsed)return;
    draftCarets.set(input,[input.selectionStart,input.selectionEnd,input.selectionDirection]);
  }
  group.addEventListener('selectionchange',rememberCaret,true);
  group.addEventListener('select',rememberCaret,true);
  for(const type of ['pointerdown','keyup','input','focusout'])group.addEventListener(type,rememberCaret,true);
  function quoteRecipient(){
    if(repairing)return repairing;
    if(editing&&drafts.includes(editing))return editing;
    return drafts.slice().reverse().find(editable);
  }
  let pressedQuote:Quote|undefined,pressedRepair:Draft|undefined,pressedRecipient:Draft|undefined;
  let pressedControl:Element|null=null;
  document.addEventListener('pointerdown',event=>{
    if(active&&!event.composedPath().includes(host))rememberCaret();
    pressedRepair=repairing;
    pressedControl=active&&event.isTrusted&&event.target instanceof Element?event.target.closest(quoteButton):null;
    pressedRecipient=pressedControl?quoteRecipient():undefined;
    pressedQuote=pressedControl?selectedAnswer():undefined;
  },{...listen,capture:true});
  document.addEventListener('click',event=>{
    const previous=pressedQuote;pressedQuote=undefined;
    if(!active||!event.isTrusted||!(event.target instanceof Element)||!write.isConnected||!writerAudience)return;
    // A click inside the reader cannot be a native quote. Do not scan the
    // entire transcript for project markers unless a quote is being taken.
    const control=event.target.closest<HTMLButtonElement>(quoteButton);
    if(!control||writerAudience!==audience()||!quoteControl(control)||control.disabled||control.closest('form')||!visible(control))return;
    const quote=selectedAnswer()||(event.detail?previous:undefined);
    const repair=repairing;
    if((event.detail&&pressedControl&&(pressedControl!==control||pressedRepair!==repair))||(repair&&!editable(repair))){
      event.preventDefault();event.stopImmediatePropagation();clearQuoteChoice();return;
    }
    const d=event.detail&&pressedControl===control?pressedRecipient:quoteRecipient();
    pressedControl=null;pressedRecipient=undefined;
    const e=editor();
    event.preventDefault();event.stopImmediatePropagation();
    if(!quote||!d||!editable(d)||!e||!boundComposer(e)){
      notify(['请选择回答中的文字和可编辑的草稿。','Select a passage with an editable draft available.']);return;
    }
    const sourceField=editing?.input;
    const caret=sourceField&&draftCarets.get(sourceField);
    window.getSelection()?.removeAllRanges();
    if(sourceField&&caret&&sourceField.isConnected)sourceField.setSelectionRange(...caret);
    if(!validQuote(quote))return;
    updateControls();
    showWriter();
    if(!repair&&d.quote!==undefined){chooseQuote(d,quote);return}
    repairing=undefined;
    showQuote(d,quote);materialChanged(d);
    // A quotation is not permission to edit its recipient's old selection.
    if(visible(group)&&!drafts.some(x=>x.input===shadow.activeElement))parkDraftFocus();
    showRecipient(d);
  },{...listen,capture:true});
  function quoteMatches(e:El,d:Draft,attaching=false){
    const chips=nativeQuotes(e),q=d.quote;
    if(q===undefined)return !chips.length;
    // The current native path is single-selection. Reject every additional
    // item, including one after the expected chip or a second identical one.
    if(!q||chips.length!==1||!validQuote(q))return false;
    const chip=chips[0];
    if(!attaching&&q.attached!==chip)return false;
    if(chip.matches('[aria-invalid=true],[data-status=error],[data-status=failed]'))return false;
    const {prompt,reply,start,width}=q.source;
    // The attachment must be the one just produced by the selected live
    // source. Never accept a different exposed source just because it has
    // the same text. An app-shell transcript key may be local to its turn.
    const replyIds=[reply,q.answer.dataset.transcriptKey].filter(Boolean);
    const messageIds=q.source.partId?[q.source.partId]:replyIds;
    for(const node of [chip,...all('*',chip)]){
      const matches=(names:string[],expected:(string|undefined)[])=>names.every(name=>{
        const value=node.getAttribute('data-'+name);
        return value===null||!!value&&expected.includes(value);
      });
      if(!matches(['source','source-id','source-message-id','message-id','quote-message-id','quote-source-id'],messageIds)||
         !matches(['source-reply-id','reply-id','answer-id','source-version','version-id'],replyIds)||
         !matches(['prompt-id','source-prompt-id'],[prompt])||
         !matches(['quote-start'],[String(start)])||!matches(['quote-end'],[String(start+(width??q.text.length))]))return false;
    }
    if(!TurndeckMaterials.quotePayloadMatches(chip,q.text))return false;
    if(attaching)q.attached=chip;
    return true;
  }
  function explainQuote(d:Draft){
    if(!d.quote||!validQuote(d.quote)){
      if(d.quote)showQuote(d,null);
      notify(['请在原稿重选或移除待修复的引文。','Reselect or remove the unavailable quote in its draft.']);
    }else if(d.quote.answer.hasAttribute('data-td-hidden')){
      if(!$('.quote-limit',d.row))$('.quote',d.row)?.after(create('div','quote-limit',
        t('原页未能附上引文。请选中来源问题后再发。','Select the original question to attach this quote, then send again.')));
    }else notify(['原页暂未能附上引文，草稿已保留。','The site could not attach this quote. Draft kept.']);
  }
  async function attachQuote(e:El,d:Draft,current:()=>boolean){
    const q=d.quote, selection=window.getSelection();
    if(!q||!selection||!validQuote(q))return false;
    const answer=q.answer;
    if(!visible(answer)||answer.hasAttribute('data-td-hidden'))return false;
    const matches=()=>{
      if(!selection.rangeCount||!validQuote(q))return false;
      const r=selection.getRangeAt(0);
      return r.startContainer===q.range.startContainer&&r.startOffset===q.range.startOffset&&
        r.endContainer===q.range.endContainer&&r.endOffset===q.range.endOffset;
    };
    try{
      // Selecting answer text in Chromium can move the insertion point
      // of a focused textarea to zero without blurring it. Borrow the selection
      // only synchronously when another draft already has the keyboard.
      for(let i=0;i<20;i++){
        if(i)await delay(35);
        if(!current()||!boundComposer(e)||occupied(e)||nativeQuote(e)||!validQuote(q))return false;
        const other=drafts.find(item=>item!==d&&item.input===shadow.activeElement)?.input;
        const caret=other&&[other.selectionStart,other.selectionEnd,other.selectionDirection] as const;
        const controls=()=>all(quoteButton).filter(c=>quoteControl(c)&&visible(c)&&!c.closest('form')&&!c.matches(':disabled,[aria-disabled="true"]'));
        if(i&&!matches()){
          // Never displace a new selection in an answer while waiting.
          if(!other||!selection.isCollapsed&&selection.anchorNode!==host)return false;
          if(controls().length!==1)continue;
        }
        try{
          if(!matches()){
            selection.removeAllRanges();selection.addRange(q.range.cloneRange());
          }
          if(!i&&answer.hasAttribute('data-transcript-key')){
            const rect=q.range.getBoundingClientRect();
            q.range.startContainer.parentElement?.dispatchEvent(new MouseEvent('mouseup',
              {bubbles:true,clientX:rect.right,clientY:rect.top+rect.height/2}));
          }
          const buttons=controls();
          if(buttons.length!==1)continue;
          if(!matches()||selection.toString()!==q.text){showQuote(d,null);return false}
          if(!current()||!boundComposer(e)||occupied(e)||nativeQuote(e))return false;
          buttons[0].click();
        }finally{
          if(other&&caret&&other.isConnected&&active){
            if(document.activeElement===e||document.activeElement===document.body)other.focus({preventScroll:true});
            if(shadow.activeElement===other)other.setSelectionRange(...caret);
          }
        }
        for(let j=0;j<24;j++){
          await delay(35);
          if(!current()||!boundComposer(e)||occupied(e))return false;
          if(nativeQuote(e))return quoteMatches(e,d,true);
        }
        return false;
      }
      return false;
    }catch{
      // A native selection API can be unavailable even in a supported chat.
      return false;
    }finally{
      if(matches())selection.removeAllRanges();
    }
  }
  // File objects are page-local. An unavailable file is still part of its
  // draft until the user replaces it or explicitly removes the warning.
  const attachPath='M5 12h14M12 5v14';
  function hasFiles(d:Draft){return d.files!==undefined||!!d.filesMissing}
  const fileLabels=new WeakMap<El,Copy>();
  function restoreFiles(markers:number[],offset=0){
    const counts=new Map<number,number>();
    for(const i of markers)counts.set(i,(counts.get(i)??0)+1);
    for(const [i,count] of counts)if(drafts[i+offset])showFiles(drafts[i+offset],null,count);
  }
  function missingFiles(count:number){
    return count>1?t('还需补附 '+count+' 个文件','Reattach '+count+' more files'):
      t('请重新添加附件','Reattach missing files');
  }
  function showFiles(d:Draft,files?:File[]|null,missing=0){
    d.files=files;d.filesMissing=missing;
    for(const item of all('.draft-file',d.row))item.remove();
    const name:Copy=hasFiles(d)?['发送此稿和附件','Send this draft with attachments']:
      ['发送到当前对话','Send to the current conversation'];
    titles.set(d.send,name);label(d.send,t(...name));
    const row=(file?:File,index=-1)=>{
      const chip=create('div',file?'draft-file':'draft-file missing');
      const title=file?.name||missingFiles(missing);
      const text=create('span','file-name');text.dir='auto';text.title=title;
      const suffix=file?.name.match(/(\.[^.\s]{1,16})$/)?.[1]||'';
      text.append(create('span','file-stem',suffix?title.slice(0,-suffix.length):title));
      if(suffix)text.append(create('span','file-extension',suffix));
      const remove=button(file?['移除附件','Remove attachment']:['移除待补附件','Discard missing attachments'],'M6 6l12 12M6 18L18 6',()=>{
        if(!chip.isConnected||!editable(d)||!draftInView(d,remove)||d.files!==files)return;
        const refocus=shadow.activeElement===remove;
        const next=files?.filter((_,i)=>i!==index);
        const lost=file?missing:0;
        showFiles(d,next?.length?next:lost?null:undefined,lost);
        materialChanged(d);
        if(refocus){
          const buttons=d.row.querySelectorAll<HTMLButtonElement>('.draft-file button');
          if(buttons.length)buttons[index<0?buttons.length-1:Math.min(index,buttons.length-1)].focus();
          else focusDraft(d);
        }
      });
      remove.setAttribute('aria-description',title);
      chip.append(glyph('M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5ZM14 3v5h5M8 13h8M8 17h6'),text);
      if(file&&/^image\/(png|jpeg|gif|webp|avif)$/i.test(file.type)){
        const img=create('img');img.alt='';img.decoding='async';
        const url=URL.createObjectURL(file);
        img.onload=img.onerror=()=>URL.revokeObjectURL(url);
        img.addEventListener('error',()=>img.remove());
        img.src=url;chip.firstChild?.replaceWith(img);
      }
      if(file){
        const bytes=file.size,units=bytes<1024?bytes+' B':bytes<1048576?Math.max(1,Math.round(bytes/1024))+' KB':
          (bytes/1048576).toFixed(bytes<10485760?1:0)+' MB';
        const type=suffix?suffix.slice(1).toUpperCase():'';
        const words:Copy=[(type||'文件')+' · '+units,(type||'File')+' · '+units];
        const badge=create('small','',t(...words));fileLabels.set(badge,words);chip.append(badge);
      }
      chip.append(remove);
      d.input.before(chip);
    };
    files?.forEach(row);
    if(missing)row();
  }
  // On some guest pages the native picker accepts photos while the
  // separate Files tool requires sign-in. Respect that boundary on every
  // input path and again before touching the native composer.
  function guestPhotosOnly(e:El){
    return ownerIdentity(key)==='guest'&&all('[data-octane-composer-auth-tool]',form(e)).some(b=>
      /添加文件|上傳檔案|新增檔案|add files|upload files/i.test([b.ariaLabel,b.textContent].join(' ')));
  }
  const {photoSet}=TurndeckMaterials;
  const guestLimit:Copy=['当前访客页仅支持照片。上传其他文件需要登录。','Only photos are available here. Sign in to upload other files.'];
  function fileControl(d:Draft){
    const picker=create('input');
    picker.type='file';picker.hidden=true;picker.multiple=true;
    d.row.append(picker);
    const accept=(list:FileList|null,expected?:number)=>{
      if(!editable(d)||!draftInView(d))return;
      editing=d;
      const files=list?[...list]:[];
      const next=[...(d.files??[]),...files];
      // Slots describe missing quantities only. Upload verifies the actual files.
      const incomplete=Math.max(0,(d.filesMissing??0)-files.length,
        (expected??files.length)-files.length,files.length?0:1);
      const e=editor();
      if(e&&guestPhotosOnly(e)&&!photoSet(next)){
        // Keep a visible blocked material so Enter cannot send only the text.
        showFiles(d,next,incomplete);materialChanged(d);fileStatus(d,['需登录','Sign in required']);notify(guestLimit);return;
      }
      showFiles(d,next.length?next:null,incomplete);
      materialChanged(d);
    };
    picker.onchange=()=>{accept(picker.files);picker.value=''};
    d.row.addEventListener('paste',event=>{
      const data=event.clipboardData;
      if(!data||(!data.files.length&&!data.types.includes('Files')))return;
      event.preventDefault();event.stopPropagation();
      const field=d.input,text=data.getData('text/plain');
      if(!editable(d)||!draftInView(d))return;
      const start=field.selectionStart,end=field.selectionEnd;
      const missing=d.filesMissing??0,old=d.files?.length??0;
      const rows=text.trim().split(/\r?\n/);
      // Never drop a whole instruction because one line starts with / or //.
      const pathOnly=rows.every(line=>/^(?:file:\/\/|[a-z]:\\|\\\\|\/(?!\/))/i.test(line.trim()));
      const implicit=pathOnly&&rows.length===data.files.length&&rows.every((line,i)=>{
        try{return decodeURIComponent(line.trim().split(/[\\/]/).pop()!)===data.files[i].name}catch{return false}
      });
      if(text&&pathOnly&&!implicit){
        showFiles(d,d.files,(d.filesMissing??0)+Math.max(1,data.files.length));materialChanged(d);
        notify(['无法区分文字与路径，请分别粘贴。','Paste text and files separately to avoid including a path.']);return;
      }
      accept(data.files,[...data.items].filter(i=>i.kind==='file').length);
      if(text&&!implicit&&event.target===field&&editable(d)){
        pasteEdits.set(field,{added:d.files?.slice(old)??[],missing,restored:d.filesMissing??0});
        replaceSelection(field,text,start,end,'insertFromPaste');
        revealCaret(field);
      }
    });
    d.row.addEventListener('dragover',event=>{
      if(!event.dataTransfer?.types.includes('Files'))return;
      event.preventDefault();
      d.row.classList.toggle('dragging',editable(d)&&draftInView(d));
    });
    d.row.addEventListener('dragleave',event=>{
      if(!(event.relatedTarget instanceof Node)||!d.row.contains(event.relatedTarget))
        d.row.classList.remove('dragging');
    });
    d.row.addEventListener('drop',event=>{
      d.row.classList.remove('dragging');
      const data=event.dataTransfer;
      if(!data||(!data.files.length&&!data.types.includes('Files')))return;
      event.preventDefault();event.stopPropagation();
      accept(data.files,[...data.items].filter(i=>i.kind==='file').length);
    });
    const attach=button(['添加附件','Attach files'],attachPath,event=>{
      if(!event.isTrusted||!editable(d)||!draftInView(d))return;
      const e=editor();
      picker.accept=e&&guestPhotosOnly(e)?'image/*':'';
      editing=d;picker.click();
    });
    attach.classList.add('attach');
    return attach;
  }
  type FileCheck=TurndeckMaterials.FileCheck;
  const {fileFields,fileChips,hasAttachments,pickerPhotos}=TurndeckMaterials;
  const upload=(e:El,files:File[],selection:File[])=>TurndeckMaterials.upload(e,files,selection,guestPhotosOnly(e));
  // Only a cancelled, never-submitted transfer can be resumed. Nothing is
  // persisted or scheduled, and the site must still hold this exact import.
  let stagedUpload:{draft:Draft;editor:El;check:FileCheck;configuration:string;version:string;
    from:string;account:string;audience:string;files:File[];quote?:Quote|null}|undefined;
  let abortUpload:(()=>void)|undefined,cancelText:(()=>void)|undefined;
  const cancelUpload=create('button','cancel-upload',t('取消发送','Cancel send'));
  cancelUpload.type='button';
  cancelUpload.onclick=event=>{if(event.isTrusted)(abortUpload??cancelText)?.()};
  function fileStatus(d:Draft,status:Copy){
    for(const badge of all('.draft-file small',d.row)){fileLabels.set(badge,status);badge.textContent=t(...status)}
  }
  const normalized=(text:string)=>text.trim().replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ');
  const desktopRecording='[data-dictation-button]:is([data-dictation-button="starting"],[data-dictation-button="dictating"],[data-dictation-button="recording"],[data-dictation-button="transcribing"],[data-dictation-button="processing"])';
  const dictating=(e:El)=>hasState(form(e) as El,desktopRecording+',[data-recording="true"],[data-dictating="true"],[data-testid="stop-recording-button"],[data-testid="stop-dictation-button"]')||
    all('[data-cancel-dictation],[data-submit-dictation],[data-send-dictation]',form(e)).some(b=>visible(b)&&!b.closest(inactive));
  // The site starts dictation only on a real user gesture. Expose its actual
  // button at the microphone slot, without moving it out of the native form.
  type Voice={d:Draft;e:El;desktop:boolean;epoch:number;value:string;start:number;end:number;
    phase:'starting'|'live'|'finish'|'cancel'|'return';timer:number;result?:string;conflict?:boolean};
  let voice:Voice|undefined,port:{target:HTMLButtonElement;slot:HTMLButtonElement;d:Draft}|undefined;
  const voiceBar=create('div','voice'),voiceLabel=create('span');
  voiceLabel.setAttribute('role','status');
  const cancelVoice=button(['取消听写','Cancel dictation'],'M6 6l12 12M6 18L18 6',ev=>endVoice(ev,false));
  const finishVoice=button(['完成听写','Finish dictation'],'M5 12l5 5L20 7',ev=>endVoice(ev,true));
  finishVoice.classList.add('finish');
  voiceBar.append(cancelVoice,voiceLabel,finishVoice);
  function unpinMic(){
    if(!port)return;
    const {target,slot}=port;port=undefined;
    target.removeEventListener('pointerleave',leaveMic);
    target.removeEventListener('blur',leaveMic);
    target.removeAttribute('popover');target.removeAttribute('data-td-mic');
    target.style.removeProperty('--td-mic-x');target.style.removeProperty('--td-mic-y');
    slot.classList.remove('native-mic');
  }
  function syncMics(bound?:boolean){
    const e=editor(),start=e&&voiceButton(e,'start');
    const ready=e&&(bound??boundComposer(e))&&start&&!nativeOpen&&!voice&&!pending&&!switching&&!occupied(e)&&!nativeQuote(e);
    for(const d of drafts){
      const mic=$<HTMLButtonElement>('.mic',d.row)!;
      mic.hidden=!start||!!voice||!!d.originalOnly||needsReview(d);
      mic.toggleAttribute('data-unavailable',!ready||d.input.readOnly);
      disabled(mic,mic.hasAttribute('data-unavailable')||clippedDraft(d));
    }
    if(port&&(port.target!==start||port.slot.disabled||port.slot.hidden||!port.slot.isConnected))unpinMic();
  }
  function micSlot(d:Draft){
    const slot=button(['开始听写','Start dictation'],'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4',
      event=>{if(event.isTrusted)pin(true)});
    slot.hidden=true;slot.setAttribute('data-unavailable','');slot.classList.add('mic');
    function pin(focus=false){
      const e=editor(),target=e&&voiceButton(e,'start');
      if(!target||!e||!editable(d)||needsReview(d)||!draftInView(d)||!boundComposer(e)||occupied(e)||nativeQuote(e)||voice||pending||switching)return;
      if(port?.slot!==slot){
        unpinMic();
        if(target.hasAttribute('popover')||!target.showPopover)return;
        const {left,top}=slot.getBoundingClientRect();
        port={slot,target,d};
        target.setAttribute('data-td-mic','');
        target.style.setProperty('--td-mic-x',left+'px');target.style.setProperty('--td-mic-y',top+'px');
        target.popover='manual';
        try{target.showPopover()}catch{unpinMic();return}
        slot.classList.add('native-mic');
        target.addEventListener('pointerleave',leaveMic,{once:true});
        target.addEventListener('blur',leaveMic,{once:true});
      }
      if(focus)target.focus({preventScroll:true});
    }
    slot.addEventListener('pointerenter',ev=>{if(ev.pointerType!=='touch')pin()});
    return slot;
  }
  function leaveMic(ev:Event){if(port?.target===ev.target)unpinMic()}
  window.addEventListener('resize',unpinMic,listen);

  window.addEventListener('click',event=>{
    // The signed-in button keeps the dictating state while finishing,
    // then returns directly to idle. Its separate cancel button is not a stop.
    const v=voice;
    if(v?.desktop&&event.isTrusted&&event.target instanceof Element&&
       event.target.closest('button[data-dictation-button="dictating"]')&&form(v.e).contains(event.target)){
      clearTimeout(v.timer);v.phase='finish';
      v.timer=window.setTimeout(()=>releaseVoice(true),45000);
      voiceLabel.textContent=t('正在转写','Transcribing');
      return;
    }
    if(!port||!event.composedPath().includes(port.target))return;
    const {target,slot,d}=port,e=editor(),a=slot.getBoundingClientRect(),b=target.getBoundingClientRect();
    if(!event.isTrusted||!e||voiceButton(e,'start')!==target||!editable(d)||needsReview(d)||!draftInView(d)||
       !boundComposer(e)||!writerAudience||writerAudience!==audience()||occupied(e)||nativeQuote(e)||voice||pending||switching||
       Math.abs(a.left-b.left)>1||Math.abs(a.top-b.top)>1||!a.width){
      event.preventDefault();event.stopImmediatePropagation();unpinMic();return;
    }
    const field=d.input;
    const desktop=target.hasAttribute('data-dictation-button');
    voice={d,e,desktop,epoch:scopeEpoch,value:field.value,start:field.selectionStart,end:field.selectionEnd,phase:'starting',timer:0};
    d.row.classList.add('recording');dock.prepend(voiceBar);
    // The desktop editor owns its recording UI. Keep it visible, even for
    // an unfamiliar recording state or a permission request.
    if(desktop&&composer)tag(composer,'form',false);
    finishVoice.hidden=cancelVoice.hidden=desktop;
    voiceLabel.textContent=t('准备听写','Starting dictation');
    finishVoice.disabled=cancelVoice.disabled=true;
    voice.timer=window.setTimeout(()=>releaseVoice(true),8000);
    queueMicrotask(()=>{unpinMic();updateControls();syncMics();schedule()});
  },{...listen,capture:true});
  function validVoice(v:Voice){
    return active&&v===voice&&scopeEpoch===v.epoch&&key===route()&&boundComposer(v.e)&&
      writerAudience&&writerAudience===audience()&&drafts.includes(v.d)&&v.d.input.value===v.value&&
      !v.conflict&&!pending&&!switching&&!hasAttachments(v.e)&&!nativeQuote(v.e)&&visible(voiceBar);
  }
  function releaseVoice(fallback=false){
    if(!voice)return;
    const v=voice;voice=undefined;clearTimeout(v.timer);
    v.d.row.classList.remove('recording');voiceBar.remove();
    if(v.desktop&&active&&composer)tag(composer,'form');
    updateControls();
    if(fallback&&active){
      if(dictating(v.e)){mayResume=false;closeReader(false);return}
      notify(populated(v.e)?['请在原输入框核对听写内容。','Review dictation in the original composer.']:
        ['未收到听写内容。','No dictation received.']);
    }
    if(active)schedule();
  }
  function endVoice(event:MouseEvent,finish:boolean){
    const v=voice;
    if(!event.isTrusted||!v||v.phase!=='live')return;
    const target=voiceButton(v.e,finish?'submit':'cancel');
    if(v.desktop||!target||!validVoice(v)||populated(v.e)){releaseVoice(true);return}
    v.phase=finish?'finish':'cancel';
    finishVoice.disabled=cancelVoice.disabled=true;
    voiceLabel.textContent=finish?t('正在转写','Transcribing'):t('正在取消','Cancelling');
    v.timer=window.setTimeout(()=>releaseVoice(true),finish?45000:5000);
    target.click();schedule();
  }
  function checkVoice(v:Voice){
    if(!validVoice(v)){releaseVoice(true);return}
    if(v.desktop){
      const stage=$('[data-dictation-button]',form(v.e))?.dataset.dictationButton;
      if(stage==='starting')return;
      if(stage==='recording'||stage==='dictating'||stage==='transcribing'||stage==='processing'){
        if(v.phase!=='finish'){
          clearTimeout(v.timer);
          v.phase=stage==='recording'||stage==='dictating'?'live':'finish';
          if(v.phase==='finish')v.timer=window.setTimeout(()=>releaseVoice(true),45000);
          voiceLabel.textContent=v.phase==='live'?t('正在听写','Dictating'):t('正在转写','Transcribing');
        }
        return;
      }
      if(stage!=='idle'){releaseVoice();mayResume=false;closeReader(false);return}
      if(v.phase==='live'){releaseVoice();return}
    }
    if(dictating(v.e)){
      if(v.phase==='starting'&&voiceButton(v.e,'cancel')&&voiceButton(v.e,'submit')){
        clearTimeout(v.timer);v.phase='live';finishVoice.disabled=cancelVoice.disabled=false;
        voiceLabel.textContent=t('正在听写','Dictating');
      }
      return;
    }
    if(v.phase==='starting')return;
    if(v.phase==='cancel'){releaseVoice();return}
    if(v.phase!=='finish'&&v.phase!=='return'){releaseVoice(true);return}
    if(!v.result||!v.result.trim()||!sameInput(v.e,v.result)){
      if(!populated(v.e)&&!v.result){
        if(v.phase!=='return'){
          v.phase='return';clearTimeout(v.timer);v.timer=window.setTimeout(()=>releaseVoice(true),1500);
        }
      }else releaseVoice(true);
      return;
    }
    const {d,e,result,start,end}=v;
    // Only consume a single site-generated return from the otherwise empty
    // editor. Preserve the draft first and keep the other editor's focus.
    releaseVoice();
    replaceSelection(d.input,result,start,end,'insertReplacementText');
    if(e instanceof HTMLTextAreaElement&&boundComposer(e)&&sameInput(e,result)){
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(e,'');
      e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
    }
    if(v.desktop&&e.isContentEditable&&boundComposer(e)&&sameInput(e,result)&&
       !e.querySelector('img,[contenteditable=false],a,button')&&window.getSelection()?.isCollapsed!==false){
      // Keep the site's own edit model in sync. Do not replace its DOM.
      const prior=shadow.activeElement;
      nativeInsert=true;composer?.setAttribute('data-td-insert','');
      try{
        e.focus({preventScroll:true});
        if(document.activeElement===e&&boundComposer(e)&&sameInput(e,result)){
          const range=document.createRange(),selection=window.getSelection();
          range.selectNodeContents(e);selection?.removeAllRanges();selection?.addRange(range);
          if(selection?.toString()===result)document.execCommand('delete');
        }
      }finally{
        if(document.activeElement===e)e.blur();
        nativeInsert=false;composer?.removeAttribute('data-td-insert');
        if(prior instanceof HTMLElement&&prior.isConnected)prior.focus({preventScroll:true});
      }
    }
    if(document.activeElement===document.body&&!shadow.activeElement&&draftInView(d)&&window.getSelection()?.isCollapsed!==false)focusDraft(d);
  }
  function replaceSelection(field:HTMLTextAreaElement,text:string,start:number,end:number,inputType:string){
    field.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,inputType,data:text}));
    field.setRangeText(text,start,end,'end');
    field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType,data:text}));
  }
  const unavailable=(e:El)=>e.matches(':disabled,[readonly],[aria-disabled="true"]')
    || !!e.closest('[inert],[aria-busy="true"],[aria-readonly="true"]')
    || (!(e instanceof HTMLTextAreaElement)&&!e.isContentEditable)
    || dictating(e);
  const populated=(e:El)=>!!(e instanceof HTMLTextAreaElement?e.value:e.textContent)&&!onlySuggestion(e);
  const occupied=(e:El)=>populated(e)||hasAttachments(e)||unavailable(e);
  const sendNotice=create('div','send-notice');
  sendNotice.setAttribute('role','status');
  shadow.append(sendNotice);
  let sendNoticeTimer=0;
  // An exit can race the native click. Do not infer success from the editor
  // emptying, retry automatically, or delete drafts in a later conversation.
  const unconfirmed:Copy=['发送未确认，操作可能已执行。请在原对话核对结果。','Delivery unconfirmed. Check the original chat before repeating any action.'];
  function reportSend(message:Copy) {
    noticeCopy=message;
    clearTimeout(sendNoticeTimer);
    sendNotice.textContent=t(...message);
    sendNoticeTimer=window.setTimeout(()=>sendNotice.textContent='',8000);
  }
  const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
  function insert(e:El,text:string,allowed=()=>!occupied(e)):boolean {
    nativeInsert=true;
    composer?.setAttribute('data-td-insert','');
    try {
      e.focus({preventScroll:true});
      // Focusing can restore the site's own unsent text or change the composer.
      if(document.activeElement!==e || !boundComposer(e) || !allowed())return false;
      if(!TurndeckComposer.write(e,text,()=>boundComposer(e)&&allowed()))return false;
      return boundComposer(e)&&sameInput(e,text);
    } catch {return false}
    finally {nativeInsert=false;composer?.removeAttribute('data-td-insert')}
  }
  // Switching views never moves text, consumes a draft or clears a native input.
  const composerNote=create('button','composer-note');
  composerNote.type='button';
  composerNote.onclick=()=>{
    const e=editor();
    if(e&&(occupied(e)||nativeQuote(e))){
      if(nativeOpen)e.focus({preventScroll:true});
      else if(contextButton(e)&&!pending&&!voice&&boundComposer(e)){
        showNative(true);if(e===editor())e.focus({preventScroll:true});
      }else continueNative();
    }
  };
  const nativeContainer=(e:El)=>e.closest<El>("[data-thread-composer-backdrop],footer[data-ds-composer],#thread-bottom-container")||form(e);
  function syncComposer(verified?:boolean){
    const e=editor(),bound=verified??(!!e&&boundComposer(e));
    syncMics(bound);
    // Menu interaction suspends submission but owns no draft content.
    const watch=!!(e&&composer&&!nativeOpen&&!voice&&!pending);
    const incomplete=!!watch&&below(turns);
    const ambiguous=!!(watch&&e&&(!bound||!TurndeckPage.soleEditor(e)));
    const inUse=!!(watch&&e&&(incomplete||ambiguous||occupied(e)||nativeQuote(e)));
    const menuOpen=watch&&nativeMenu();
    const held=inUse||menuOpen;
    const upload=stagedUpload;
    const owner=held&&!ambiguous&&!menuOpen&&!incomplete&&e&&upload?.editor===e&&upload.from===key&&upload.account===account&&
      upload.version===tailVersion(turns)&&upload.audience===writerAudience&&upload.configuration===configState()&&
      drafts.includes(upload.draft)&&upload.files===upload.draft.files&&upload.quote===upload.draft.quote&&
      !unavailable(e)&&!populated(e)&&quoteMatches(e,upload.draft)&&hasAttachments(e)&&upload.check()!=='failed'?
      upload.draft:undefined;
    if(composerBlocked!==held||uploadOwner!==owner){
      composerBlocked=held;uploadOwner=owner;updateControls();
    }
    if(!e||!composer||inUse){
      const unavailableOnly=ambiguous||!e||!composer||unavailable(e)&&!populated(e)&&!nativeQuote(e)&&!hasAttachments(e);
      const message=incomplete?t('末轮尚未加载，可继续写','Latest turn not loaded. Keep writing.'):
        unavailableOnly?t('原输入框暂不可用，可继续写','Composer unavailable. Keep writing.'):
        owner?
          t('发送已取消，可从原稿继续','Cancelled. Resume from the same draft.'):
        nativeQuote(e)?t('原输入框已有引用','Original composer contains a quote'):
        hasAttachments(e)?t('原输入框已有附件','Original composer contains attachments'):
        t('原输入框有未处理的内容','Original composer already in use');
      composerNote.disabled=incomplete||unavailableOnly;
      const notice=composerNote.disabled?message:message+t(' · 查看',' · Review');
      if(composerNote.textContent!==notice)composerNote.textContent=notice;
      if(!composerNote.isConnected)dock.prepend(composerNote);
    }else composerNote.remove();
  }
  function continueNative(){
    if(!active||pending||key!==route()||identity(key)!==account)return;
    const e=editor();
    closeReader(false);
    if(e&&e===editor())e.focus({preventScroll:true});
  }
  // Only the original document can reconcile a click interrupted by closing
  // the reader. A reload retains the retry warning, never this evidence.
  type Stamp=Pick<Turn,'id'|'promptId'|'question'|'replyId'>;
  const stamp=({id,promptId,question,replyId}:Turn):Stamp=>({id,promptId,question,replyId});
  let wakeSubmission:(()=>void)|undefined;
  let receipt:{flight?:Flight;draft:Draft;names?:string[];text:string;from:string;before:Stamp[];native:El;echo?:Stamp;wake?:()=>void}|null=null;
  // A text echo alone is not a receipt for mixed text and attachments.
  function noReceivedFiles(turn:Turn){
    return !all(receivedFile+',[data-file-name],[data-testid="file-name"],[data-composer-attachment]',turn.user)
      .some(p=>!p.closest(quoteMarker)&&!p.closest('[aria-hidden=true],[role=presentation]'));
  }
  function filesReceived(turn:Turn,draft:Draft){
    const files=draft.files;
    if(!files?.length)return noReceivedFiles(turn);
    const marker=receivedFile+',[data-file-name],[data-testid="file-name"],a[download],img[alt]';
    const actual=all(marker,turn.user).filter(p=>!p.closest(quoteMarker)&&!p.parentElement?.closest(marker));
    const names=receipt?.draft===draft?receipt.names:undefined;
    return files.length===actual.length&&actual.every((p,i)=>
      ((p.matches(receivedFile)?p.ariaLabel:'')||p.dataset.fileName||p.getAttribute('download')||p.getAttribute('alt')||p.textContent?.trim())===(names?.[i]??files[i].name));
  }
  function echoMatches(turn:Turn,draft:Draft,text:string){
    return (text?turn.question===text:!!draft.files?.length)&&filesReceived(turn,draft);
  }
  function reconcile(next:Turn[]){
    if(!receipt)return;
    const {draft,text,from,before,native,echo}=receipt;
    const last=next.at(-1);
    const sequence=TurndeckPage.history(before,next);
    const appended=sequence?.appended;
    // A delayed prepend may coincide with delivery. A rewritten echo paired
    // with a history change is ambiguous, even if only whitespace changed.
    // Once a conflicting echo or branch has appeared, a later edit that
    // happens to look identical must not consume the original draft.
    if(key!==from||route()!==from||draft.input.value!==text||!drafts.includes(draft)
      ||editor()!==native||!last||!sequence
      ||(appended&&sequence.prepended&&text&&last.question!==text)
      ||(echo&&(!appended||echo.id!==last.id||(echo.promptId&&echo.promptId!==last.promptId)
        ||(echo.replyId&&echo.replyId!==last.replyId)))
      ||(appended&&!echoMatches(last,draft,text)&&(!text||last.question.replace(/\s+/gu,'')!==text.replace(/\s+/gu,'')))){
      receipt=null;
      return;
    }
    if(!appended)return;
    if(!filesReceived(last,draft)){
      if(!draft.files?.length&&text&&text===last.question&&last.promptId&&
         !before.some(t=>t.promptId===last.promptId)&&needsReview(draft)&&!occupied(native)){
        receipt=null;if(pending===draft)pending=null;
        keepOriginal(draft);if(!drafts.some(d=>!d.originalOnly))makeDraft();updateControls();save();
      }
      return;
    }
    receipt.echo=stamp(last);
    // Do not treat a lossy echo as faithful delivery. A confirmed copy
    // follows the draft's original storage policy and is never sendable.
    if(text&&last.question!==text){
      if(last.promptId&&!occupied(native)&&needsReview(draft)&&!before.some(t=>t.promptId===last.promptId)&&
          (last.response==='failed'||last.response==='ready'&&last.replyId&&!before.some(t=>t.replyId===last.replyId))){
        receipt=null;
        if(pending===draft)pending=null;
        keepOriginal(draft);if(!drafts.some(d=>!d.originalOnly))makeDraft();updateControls();save();
      }
      return;
    }
    // A matching prompt can precede both the first token and the stop control.
    if(pending===draft&&receipt.flight)rememberFlight(receipt.flight,last);
    // Wake the existing owner. Removing the editor here would expose an enabled
    // next submit before the first submit has released its Web Lock.
    if(pending===draft&&last.response==='ready')receipt.wake?.();
    // Normal sends use the live completion path. For a late result require
    // both fresh native message identities and an actual assistant reply.
    if(pending||last.response!=='ready'||!last.promptId||!last.replyId||occupied(native)
      ||before.some(t=>t.promptId===last.promptId||t.replyId===last.replyId)
      ||!needsReview(draft))return;
    receipt=null;
    draft.awaitingDelivery=undefined;
    drop(draft);
    notify(['已在原对话中确认发送。','Send confirmed in the original chat.']);
  }
  // A manual native submission while the reader is closed is ambiguous.
  function nativeAction(event:Event){
    if(voice&&event.target===voice.e){
      if(event.type==='input'&&(voice.phase==='finish'||voice.phase==='return')&&!event.isTrusted&&!voice.result)
        voice.result=composerText(voice.e);
      else voice.conflict=true;
      schedule();
    }
    if(active&&!nativeInsert&&event.type==='input'){
      const field=event.target;
      // The website may associate a picker outside the composer via form=.
      // A selection or removal changes .files without a DOM mutation.
      if(field===editor()||field instanceof HTMLInputElement&&field.type==='file')syncComposer();
    }
    if((!active||nativeOpen)&&receipt&&event.target instanceof Node&&form(receipt.native).contains(event.target)
      &&(event.type==='submit'||event.isTrusted||content(receipt.native)))receipt=null;
  }
  document.addEventListener('input',nativeAction,listen);
  document.addEventListener('submit',nativeAction,{...listen,capture:true});
  // This control only opens the native record. An ambiguous click can
  // never authorize a second request, even after a reload.
  let deliveryReview:{owner:Draft;button:HTMLButtonElement;configuration:string;label:Copy;}|undefined;
  function dismissReview(){
    if(!deliveryReview)return;
    deliveryReview.button.onclick=null;
    deliveryReview.button.remove();
    deliveryReview=undefined;
  }
  shadow.addEventListener('focusin',event=>{
    const owner=deliveryReview?.owner;
    if(owner&&!owner.row.contains(event.target as Node))dismissReview();
  },true);
  document.addEventListener('pointerdown',event=>{
    const owner=deliveryReview?.owner;
    if(owner&&!event.composedPath().includes(owner.row))dismissReview();
  },{...listen,capture:true});
  // Only trust project metadata on the active conversation. A link to a
  // shared project in the sidebar says nothing about the current audience.
  const audienceKeys=['data-project-id','data-project-visibility','data-project-shared','data-project-access',
    'data-conversation-visibility','data-is-shared','data-audience','data-project-audience','data-shared-project'];
  function scopeTarget(node:Element){
    return node===html||node===document.body||!!main?.contains(node)&&
      !node.closest('[data-app-shell-active-page=false],[data-message-author-role],[data-turn-transcript],#ds-sidebar');
  }
  // A→B→A can arrive as one observer batch. Read both ends of each
  // mutation so a transient shared destination cannot reattach private drafts.
  function priorExposure(name:string,old:string|null){
    if(old===null)return false;
    if(name==='data-project-id')return !!old&&'private:'+old!==(waitingProject||writerAudience);
    return !/^(?:private|personal|only-me|owner-only)$/i.test(old)&&!(name.includes('shared')&&old==='false');
  }
  function audience(){
    const surface=conversation();
    if(!surface)return '';
    const path=location.pathname.match(/^\/g\/(g-p-[^/]+)\//)?.[1];
    const marker=audienceKeys.map(k=>'['+k+']').join(',');
    const nodes=[html,document.body,surface,...surface.querySelectorAll<El>(marker+', [data-testid="project-header"]')]
      .filter(n=>!n.closest('[data-app-shell-active-page="false"],[data-message-author-role],[data-turn-transcript]'));
    let project=path,declared=false;
    for(const n of nodes){
      if(n.dataset.projectId&&project&&project!=='project'&&project!==n.dataset.projectId)return '';
      project=n.dataset.projectId||project;
      if(n.matches('[data-testid="project-header"]')&&!project)project='project';
      for(const attr of audienceKeys.slice(1)){
        const value=n.getAttribute(attr);
        if(value===null)continue;
        if(/^(?:private|personal|only-me|owner-only)$/i.test(value)){declared=true;continue}
        if(value==='false'&&attr.includes('shared'))continue;
        return '';
      }
    }
    return project?(declared?'private:'+project:''):'personal';
  }
  let writerAudience='';
  let waitingProject:string|undefined;
  function pendingProject(){
    const surface=conversation();
    if(!surface)return;
    const project=location.pathname.match(/^\/g\/(g-p-[^/]+)\//)?.[1];
    const nodes=[html,document.body,surface,...all(audienceKeys.map(k=>'['+k+']').join(','),surface)
      .filter(n=>!n.closest('[data-app-shell-active-page=false],[data-message-author-role],[data-turn-transcript]'))];
    const ids=new Set([project,...nodes.map(n=>n.dataset.projectId)].filter((x):x is string=>!!x));
    if(ids.size!==1||nodes.some(n=>audienceKeys.slice(1).some(a=>n.hasAttribute(a)&&
      !(a.includes('shared')&&n.getAttribute(a)==='false'))))return;
    return 'private:'+Array.from(ids)[0];
  }
  function beginAudience(){
    writerAudience=audience();
    // An empty first render can await an explicit positive declaration.
    // Never recover old private editors after a change of audience.
    waitingProject=writerAudience?undefined:pendingProject();
  }
  const scopeNotice=button(['请在原对话核对发送范围','Check recipients in the original chat'],penPath,()=>closeReader(false));
  scopeNotice.classList.add('scope-notice');
  let readingOnly=false;
  function syncAudience(){
    // A transcript alone can authorise reading, never a private draft restore.
    if(!composer&&!drafts.length){
      readingOnly=true;write.remove();pencil.hidden=true;
      return;
    }
    readingOnly=false;
    const now=audience();
    if(waitingProject){
      if(now===waitingProject&&identity(key)===account&&key===route()&&main===conversation()){
        writerAudience=now;waitingProject=undefined;
      }else if(waitingProject!==pendingProject())waitingProject=undefined;
    }
    const allowed=!!writerAudience&&writerAudience===now;
    if(allowed){
      scopeNotice.remove();pencil.hidden=false;
      if(!write.isConnected)aside.insertBefore(write,handle);
      if(!drafts.length)void loadDrafts();
    }else{
      // A missing declaration on the same project is not an audience
      // change. Hide its editors until that exact private declaration
      // returns. Known sharing/conflict (including batched changes) clears
      // the wait, and disappearance alone never grants access.
      if(!now&&writerAudience.startsWith('private:')&&writerAudience===pendingProject()&&
         identity(key)===account&&key===route()&&main===conversation())waitingProject=writerAudience;
      writerAudience='';forgetPrevious();dismissReview();clearQuoteChoice();
      write.remove();compactWriting=false;pencil.hidden=true;
      for(const choice of all('.recover-group',choices))choice.remove();
      if(!scopeNotice.isConnected){
        scopeNotice.textContent=t('请在原对话核对发送范围','Check recipients in the original chat');
        aside.insertBefore(scopeNotice,handle);
        geometry();
      }
    }
  }
  const tailVersion=(snapshot=main&&main===conversation()?collect(main):[])=>TurndeckTranscript.tailVersion(snapshot);
  function offerReview(d:Draft,from:string,text:string,reveal=true){
    const label:Copy=['核对原对话','Check original chat'];
    const button=create('button','check-delivery',t(...label));
    button.type='button';
    const quote=d.quote, files=d.files, user=account, attempt=sendAttempt, previous=receipt;
    const loading=unreadable.has(from), revision=readEpoch;
    const token={owner:d,button,configuration:configState(),label};
    deliveryReview=token;
    button.onclick=event=>{
      if(!event.isTrusted||deliveryReview!==token)return;
      const valid=button.parentElement===d.send.parentElement&&d.row.contains(button)&&visible(button)&&draftInView(d)&&
        d.row.contains(shadow.activeElement)&&key===from&&route()===from&&account===user&&identity(from)===user&&
        d.input.value===text&&d.quote===quote&&d.files===files&&!d.filesMissing&&configState()===token.configuration&&
        revision===readEpoch&&loading===unreadable.has(from)&&attempt===sendAttempt&&receipt===previous&&
        (loading||needsReview(d));
      dismissReview();
      if(!valid)return;
      closeReader(false);
    };
    // Reuse the send slot. Removing an extra row on pointerdown could move
    // Add out from under the pointer before its click reaches the button.
    d.send.after(button);
    if(reveal)button.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  // A Web Lock is shared by same-origin tabs and dies with the document.
  // Never queue a send. The successful click can be acknowledged before
  // the stream finishes, so keep ownership through the native busy state.
  // For recoverable drafts, only the transcript IDs and time survive a
  // browser restart. A stale idle tab cannot infer completion.
  type Flight={key:string;scope:string;token:string;prompt:string};
  let held:{from:string;user:string;release:()=>void;flight?:Flight}|undefined;
  type Reservation=Pick<Flight,'token'|'prompt'>&{since?:number;after?:string;reply?:string;proof?:string;pendingOnly?:boolean};
  function finishFlight(flight:Flight){
    return runtime?.sendMessage({...flight,op:'flight-end'}).then(ok=>ok===true,()=>false);
  }
  // Keep a salted comparison in the session, never the text or file names.
  // It can verify a successor, but cannot remove a draft or retry a click.
  async function textProof(token:string,text:string){
    const bytes=new TextEncoder().encode(token+'\n'+text);
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('');
  }
  function flightEvidence(state:Reservation,items:Turn[],matchesText:boolean){
    const index=state.prompt?items.findIndex(t=>t.promptId===state.prompt):-1;
    if(index>=0){
      if(state.proof&&!matchesText||items.some((t,i)=>i>=index&&(t.promptId||t.id)===state.after))return 'blocked';
      return completedFlight(state.prompt,items)?'complete':'blocked';
    }
    const tail=items.at(-1);
    if(!tail||!ended(tail)||below(items)||isEvictedTail(items)||shiftedHistory(items))return 'blocked';
    if(state.pendingOnly)return 'review';
    if(!state.after)return 'blocked';
    const anchor=items.filter(t=>(t.promptId||t.id)===state.after&&(t.replyId||'')===state.reply);
    if(anchor.length!==1||!ended(anchor[0]))return 'blocked';
    // Only one new, exact, plain-text turn can substitute for a missing ID.
    // A replaced ID requires explicit review even when the text still agrees.
    if(anchor[0]!==tail){
      if(items.at(-2)!==anchor[0]||!tail.promptId||!tail.replyId)return 'blocked';
      if(state.proof){
        if(!matchesText||!noReceivedFiles(tail)||tail.user.querySelector(quoteMarker))return 'blocked';
        if(!state.prompt)return 'complete';
      }
    }
    // Repeated presses and elapsed time in a stale tab never grant a release.
    return state.since&&performance.timeOrigin>state.since?'review':'blocked';
  }
  // One verdict for passive checks and a deliberate submit. A digest can
  // finish after an SPA navigation or an edit, so re-read the actual turn.
  async function inspectEvidence(state:Reservation,current:()=>boolean){
    if(!current()||!main||streaming())return;
    const observed=collect(main);
    const target=(items:Turn[])=>(state.prompt&&items.find(t=>t.promptId===state.prompt))||items.at(-1);
    const candidate=target(observed);
    const compare=!!state.proof&&!!candidate;
    const matches=compare&&await textProof(state.token,candidate.question)===state.proof;
    if(!current()||!main||streaming())return;
    const verified=compare?collect(main):observed;
    if(compare&&candidate.question!==target(verified)?.question)return;
    return flightEvidence(state,verified,matches);
  }
  const previousAction=create('button','flight-review');
  previousAction.type='button';
  let previousCheck=0,previousUnresolved=false;
  function forgetPrevious(){
    previousCheck++;previousUnresolved=false;
    previousAction.onclick=null;previousAction.remove();
  }
  // Never enqueue a submit, take focus, or change a draft here. The action
  // belongs to a scoped reservation, not to whatever the user types next.
  // Two notifications can arrive while the first check owns the Web Lock.
  // Superseding it mid-check would abandon the receipt and fail to acquire
  // its lock on the second pass. Only rescan evidence, never queue a submit.
  let inspectingPrevious=false,inspectAgain=false;
  async function inspectPrevious(){
    if(inspectingPrevious){inspectAgain=true;return}
    inspectingPrevious=true;
    try{
      do{
        inspectAgain=false;
        await checkPrevious();
      }while(inspectAgain&&!disposed);
    }finally{inspectingPrevious=false}
  }
  async function checkPrevious(){
    if(!active||disposed||!runtime||!scope||privateTab||pending||held||!writerAudience)return;
    const check=++previousCheck,epoch=scopeEpoch,user=account,destination=writerAudience;
    const request={scope,key,token:crypto.randomUUID(),prompt:''};
    const current=()=>check===previousCheck&&!disposed&&active&&!pending&&!held&&epoch===scopeEpoch&&
      request.scope===scope&&request.key===key&&key===route()&&account===user&&identity(key)===user&&
      writerAudience===destination&&destination===audience()&&!!main&&main===conversation()&&navigator.onLine;
    if(!current())return;
    try{
      const state=await runtime.sendMessage({...request,op:'flight-read'}) as Reservation|false|null;
      if(!current())return;
      if(state===false){forgetPrevious();return}
      previousUnresolved=true;
      if(!state){previousAction.remove();return}
      const flight={...request,token:state.token,prompt:state.prompt};
      const evidence=await inspectEvidence(state,current);
      if(!current())return;
      if(!evidence){previousAction.remove();return}
      const release=async(kind:'review'|'complete')=>{
        const unlock=await claimSend(request.scope);
        if(!unlock)return false;
        try{
          if(await inspectEvidence(state,current)!==kind||!current())return false;
          return await finishFlight(flight);
        }finally{unlock()}
      };
      if(evidence==='complete'){
        previousAction.remove();
        if(await release('complete')&&current())forgetPrevious();
        return;
      }
      const version=tailVersion();
      const manual=evidence==='review';
      previousAction.textContent=manual?t('已核对上一问，解除占用','Verified idle · Unlock'):t('核对上一问','Check previous request');
      previousAction.onclick=async event=>{
        if(!event.isTrusted||!current()||streaming()||version!==tailVersion())return;
        if(!manual){closeReader(false);return}
        const released=await release('review').catch(()=>false);
        if(!active||epoch!==scopeEpoch||user!==identity(request.key)||request.key!==route())return;
        if(released&&current())forgetPrevious();
        notify(released?['已解除占用。未发送任何内容。','Unlocked. Nothing sent.']:otherBusy);
      };
      if(!previousAction.isConnected)dock.prepend(previousAction);
    }catch{if(current())previousAction.remove()}
  }
  function rememberFlight(flight:Flight,tail?:Turn){
    if(flight.prompt||!tail?.promptId||tail.ambiguous)return;
    flight.prompt=tail.promptId;
    void runtime?.sendMessage({...flight,op:'flight-start'}).catch(()=>{});
  }
  function ended(turn:Turn){
    return !turn.ambiguous&&!streaming(turn)&&
      (TurndeckTranscript.cancelled(turn)||!!turn.replyId&&responseOf(turn)!=='waiting');
  }
  function completedFlight(prompt:string,items:Turn[]){
    const matches=items.filter(t=>t.promptId===prompt);
    return matches.length===1&&ended(matches[0]);
  }
  // A closing or hidden tab may never receive another render frame. Check
  // only the original transcript, without using this signal to remove a draft.
  function captureFlight(){
    const flight=receipt?.flight;
    if(!flight||flight.prompt||pending!==receipt?.draft||!main||main!==conversation()||
       flight.key!==route()||identity(flight.key)!==account)return;
    const next=collect(main);
    const tail=next.at(-1),{draft,text,before,native}=receipt;
    if(tail&&draft.input.value===text&&editor()===native&&TurndeckPage.history(before,next)?.appended&&
       echoMatches(tail,draft,text))rememberFlight(flight,tail);
  }
  function checkRelease(){
    if(!held)return;
    if(!disposed&&held.from===route()&&held.user===identity(held.from)&&
        (pending||streaming()||active&&waitingForAnswer))return;
    if(!disposed&&held.from===route()&&held.user===identity(held.from)&&main===conversation()&&
       held.flight?.prompt&&completedFlight(held.flight.prompt,turns))
      finishFlight(held.flight);
    held.release();held=undefined;void inspectPrevious();
  }
  function claimSend(name:string){
    return new Promise<(()=>void)|undefined>((resolve,reject)=>{
      navigator.locks.request('turndeck:send:'+name,{ifAvailable:true},lock=>{
        if(!lock){resolve(undefined);return}
        return new Promise<void>(release=>resolve(release));
      }).catch(reject);
    });
  }
  const otherBusy:Copy=['另一页正在发送或生成，结束后请手动发送。','Another tab is busy. Send again when it finishes.'];
  let sendAttempt=0;
  // Only release an untouched text transfer known to have started empty,
  // with no submit, quote, unverified file or competing native edit. Never use
  // undo here: the site's undo stack might already belong to someone else.
  function releaseText(e:El,text:string,valid:()=>boolean,materials:()=>boolean){
    if(!valid()||!boundComposer(e)||!sameInput(e,text)||!materials()||nativeQuote(e)||
       !text||unavailable(e)||e.querySelector('a,button,[contenteditable=false],img,video,iframe'))return;
    if(e instanceof HTMLTextAreaElement){
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(e,'');
      e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));return;
    }
    const selection=window.getSelection(),prior=shadow.activeElement;
    if(!selection||!selection.isCollapsed||!e.isContentEditable||choosingText())return;
    nativeInsert=true;composer?.setAttribute('data-td-insert','');
    try{
      e.focus({preventScroll:true});
      if(document.activeElement!==e||!valid()||!boundComposer(e)||!sameInput(e,text)||!materials()||nativeQuote(e))return;
      const range=document.createRange();range.selectNodeContents(e);
      selection.removeAllRanges();selection.addRange(range);
      if(selection.toString()===text)document.execCommand('delete');
    }finally{
      if(document.activeElement===e)e.blur();
      nativeInsert=false;composer?.removeAttribute('data-td-insert');
      if(prior instanceof HTMLElement&&prior.isConnected)prior.focus({preventScroll:true});
    }
  }
  async function submit(d:Draft) {
    const locked=TurndeckDrafts.lock(d),text=locked.text,e=editor(),from=key;
    if(document.hidden||viewportRepair||lostTail||identity(from)!==account||account==='conflict')return;
    if(sendBlocked(d)||d.originalOnly||!validReader()||!active||!drafts.includes(d)||!draftInView(d)||streaming()||from!==route())return;
    if(!navigator.onLine) {
      notify(offline);
      return;
    }
    dismissReview();
    const snapshot=main&&main===conversation()?collect(main):[];
    const destination=writerAudience,version=tailVersion(snapshot);
    if(!destination||destination!==audience()||!version||isEvictedTail(snapshot)||shiftedHistory(snapshot)||below(snapshot)){syncAudience();return}
    const value=normalized(text);
    // An unread record can contain a pending send for this exact text.
    if(unreadable.has(from)||needsReview(d)) {
      notify(unreadable.has(from)
        ? ['此前草稿尚未取回，请先核对原对话，避免重复发送。','Earlier drafts unavailable. Check the chat to avoid sending twice.']
        : unconfirmed);
      offerReview(d,from,text);
      return;
    }
    const attempt=++sendAttempt;
    const user=account, quote=d.quote, files=d.files;
    const current=()=>attempt===sendAttempt&&!disposed&&active&&key===from&&route()===from&&pending===d&&
      identity(from)===user&&account===user&&drafts.includes(d)&&locked.unchanged();
    if(configPending()){
      notify(['请先完成原页操作','Complete the action on the original page first']);return;
    }
    const resume=stagedUpload;
    const reuse=!!e&&!!resume&&resume.editor===e&&resume.draft===d&&resume.files===files&&resume.quote===quote&&
      resume.account===user&&resume.from===from&&resume.audience===destination&&resume.version===version&&
      resume.configuration===configState()&&hasAttachments(e)&&resume.check()!=='failed';
    const blocked=(el:El)=>reuse?unavailable(el)||populated(el)||!quoteMatches(el,d)||resume.check()==='failed':
      occupied(el)||!!nativeQuote(el);
    if(!e||!boundComposer(e)||blocked(e)||!TurndeckPage.soleEditor(e)) {
      notify(['请查看原输入框。草稿已保留。','Check the original composer. Your draft is safe.']);
      return;
    }
    if($('.quote-choice',d.row)||d.filesMissing)return;
    const configuration=configState();
    // A disabled native button loses keyboard focus immediately in Chromium.
    // Move only the initiating draft's own send button back to its textarea.
    if(shadow.activeElement===d.send)d.input.focus({preventScroll:true});
    pending=d;
    if(shadow.activeElement===d.input)prepareContinuation(d);
    updateControls();
    // Keep a short-lived record of changes even if the site switches back
    // while its disabled native button is being rebuilt.
    let changed=false,interrupted=false;
    const interrupt=()=>{interrupted=true;captureFlight()};
    window.addEventListener('offline',interrupt);
    window.addEventListener('pagehide',interrupt);
    // Keep this cache for one manual attempt only. A mutation invalidates
    // it synchronously via takeRecords, even before observer delivery.
    let dirty=false,cachedVersion=version;
    const transcript=new MutationObserver(()=>{dirty=true});
    transcript.observe(main!,{subtree:true,childList:true,characterData:true,attributes:true,
      attributeFilter:['data-message-id','data-transcript-key','data-accepted-prompt-id','data-turn',
        'data-turn-id','data-message-role','data-message-author-role','data-response-for','data-virtualized-turns-below','aria-hidden','hidden','class','style']});
    function sameDestination(final=false){
      if(main!==conversation()||destination!==writerAudience||destination!==audience()||below(snapshot))return false;
      if(transcript.takeRecords().length||dirty||final){cachedVersion=tailVersion();dirty=false}
      return version===cachedVersion;
    }
    const settings=['data-model-selector','data-tool-mode','data-reasoning-selector','data-selected-reasoning-effort','aria-pressed'];
    const accountKeys=['data-theme-account-id','data-theme-user-id','data-workspace-id','data-user-id','data-logged-out'];
    const owner=form(e);
    const last=snapshot.at(-1)!;
    const inspect=(records:MutationRecord[])=>{
      if(changed||!records.length)return;
      changed=records.some(record=>{
        const node=record.target as Element,attr=record.attributeName!;
        if(record.oldValue===node.getAttribute(attr))return false;
        if(attr==='data-message-id'||attr==='data-transcript-key'||attr==='data-accepted-prompt-id')
          return last.user.contains(node)||last.answers.some(el=>el.contains(node));
        if(settings.includes(attr))return !!node.closest(configSelector)||attr!=='aria-pressed'&&
          (owner.contains(node)||!!node.closest('header'))&&!node.closest(selector);
        if(accountKeys.includes(attr))return node===html||node===document.body||node===owner||
          !!node.closest('[data-testid="accounts-profile-button"],[data-testid="profile-button"],#accounts-profile-button');
        if(attr==='aria-modal')return node.id==='ds-sidebar';
        if(attr==='inert'||attr==='data-app-shell-active-page')return node.contains(owner)||!!main&&node.contains(main);
        if(attr==='data-conversation-id'||attr==='data-conversation'||attr==='data-temporary-chat')
          return node.contains(owner)||node===main;
        return audienceKeys.includes(attr)&&scopeTarget(node);
      });
      if(!changed&&current())changed=!sameDestination()||configState()!==configuration;
    };
    const monitor=new MutationObserver(inspect);
    monitor.observe(html,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:[...audienceKeys,
      ...settings,...accountKeys,'data-message-id','data-transcript-key','data-accepted-prompt-id','data-temporary-chat',
      'data-conversation-id','data-conversation','data-app-shell-active-page','aria-modal','inert']});
    const validDestination=(final=false)=>{
      inspect(monitor.takeRecords());
      if(interrupted){if(current())notify(offline);return false}
      if(!changed&&sameDestination(final))return true;
      if(active&&key===from&&route()===from&&pending===d){
        const reason:Copy=['对话版本或发送范围已变化，未发送。请核对原对话。','Chat version or recipients changed. Not sent. Check the original chat.'];
        notify(reason);
      }
      return false;
    };
    const lastId=snapshot.at(-1)?.id;
    const previous=new Set(snapshot.map(x=>x.id));
    const previousDelivery=d.awaitingDelivery;
    let release:(()=>void)|undefined,clicked=false,armed=false,journaled=false;
    const flight:Flight|undefined=scope&&runtime&&!privateTab?
      {key:from,scope,token:crypto.randomUUID(),prompt:''}:undefined;
    let owns:(()=>boolean)|undefined, gate:ReturnType<typeof TurndeckPage.changes>|undefined;
    let cancelledText=false,sawSend=false,checkedFiles:FileCheck|undefined;
    try {
      release=await claimSend(scope??from);
      if(!current())return;
      if(!release){
        notify(otherBusy);
        return;
      }
      if(flight&&runtime){
        const barrier=await runtime.sendMessage({...flight,op:'flight-read'}) as Reservation|false|null;
        if(!current())return;
        if(barrier!==false){
          if(!barrier||!main||streaming()) {notify(otherBusy);return}
          const prior={...flight,token:barrier.token,prompt:barrier.prompt};
          const evidence=await inspectEvidence(barrier,()=>current()&&validDestination(true));
          if(!current()||!evidence)return;
          if(evidence!=='complete'){
            previousUnresolved=true;
            notify(evidence==='review'?['请核对上一问。仅在确认没有任务进行时解除占用。','Check the previous request. Unlock only if nothing is running.']:
              ['请刷新原对话，核实上一问已结束后再发送。','Refresh the original chat to verify the previous reply before sending.']);
            return;
          }
          if(!await finishFlight(prior)){if(current())notify(otherBusy);return}
        }
      }
      if(statusCopy===otherBusy){clearTimeout(noticeTimer);status.textContent=''}
      if(!boundComposer(e)||!TurndeckPage.soleEditor(e)||configState()!==configuration||
          blocked(e)||configPending()||streaming()||!navigator.onLine)return;
      if(!validDestination())return;
      const unchanged=()=>current()&&boundComposer(e)&&TurndeckPage.soleEditor(e)&&!streaming()&&navigator.onLine&&
        !configPending()&&configState()===configuration&&validDestination();
      if(files?.length&&guestPhotosOnly(e)&&!photoSet(files)){notify(guestLimit);return}
      let selection=files;
      if(!reuse&&files&&files.length>1&&photoSet(files)&&
          fileFields(owner).some(f=>f.dataset.octaneNativeImagePickerSource==='photos')){
        selection=pickerPhotos(files);
        if(!unchanged()||blocked(e))return;
      }
      if(!reuse&&quote!==undefined&&!await attachQuote(e,d,unchanged)){
        if(current())explainQuote(d);
        return;
      }
      if(!unchanged()||!quoteMatches(e,d)||(reuse?blocked(e):occupied(e)))return;
      let materialOK=()=>!hasAttachments(e);
      stagedUpload=undefined;
      if(files?.length){
        const check=reuse?resume.check:upload(e,files,selection??files);
        if(!check){
          notify(['当前输入框不支持这组附件，未发送。','Unsupported attachments. Nothing sent.']);return;
        }
        let cancelled=false;
        abortUpload=()=>{cancelled=true};
        fileStatus(d,['','']);updateControls();dock.append(cancelUpload);
        const deadline=performance.now()+120000;
        let state=check();
        // Finishing an upload must not commit half a syllable in the next
        // draft. Keep the same cancel button, deadline and ownership checks.
        while(!cancelled&&(state==='waiting'||state==='ready'&&text&&choosingText())&&performance.now()<deadline){
          await delay(100);
          if(!current())return;
          if(interrupted||!boundComposer(e)||!navigator.onLine||!quoteMatches(e,d)||populated(e)||streaming()||configPending()||
            configState()!==configuration||audience()!==destination||changed){
            notify(['材料或对话已变化，未发送。','Attachments or chat changed. Not sent.']);return;
          }
          state=check();
        }
        if(!current())return;
        abortUpload=undefined;updateControls();
        if(cancelled&&state!=='failed'&&unchanged()&&quoteMatches(e,d)&&!populated(e)&&
            fileChips(e).length===files.length&&check()!=='failed'){
          stagedUpload={draft:d,editor:e,check,configuration,version,from,account:user,audience:destination,files,quote};
        }
        if(cancelled||state!=='ready'||text&&choosingText()||!unchanged()){
          notify(cancelled?['已取消发送，草稿已保留。','Send cancelled. Draft kept.']:
            fileChips(e).length>0&&fileChips(e).length<files.length?
            ['原输入框只接收了部分附件，未发送。请核对。','Only some attachments arrived. Check the composer. Nothing sent.']:
            ['未能核对附件或顺序，未发送。','Could not verify attachments or order. Nothing sent.']);return;
        }
        checkedFiles=check;
        materialOK=()=>check()==='ready';
        fileStatus(d,['已添加','Attached']);
      }
      const prior=shadow.activeElement;
      const caret=prior instanceof HTMLTextAreaElement?[prior.selectionStart,prior.selectionEnd,prior.selectionDirection] as const:undefined;
      const allowed=()=>unchanged()&&materialOK()&&quoteMatches(e,d)&&!unavailable(e)&&!populated(e);
      if(!allowed()||text&&(choosingText()||!insert(e,text,allowed))){
        if(document.activeElement===e)e.blur();
        if(current())notify(['输入内容或材料有变化，未发送。','Input or attachments changed. Nothing sent.']);
        return;
      }
      if(text&&!quote)owns=TurndeckPage.watchInsertion(e);
      // Inserting must not leave the caret in the hidden site composer.
      if(document.activeElement===e||document.activeElement===document.body){
        if(prior instanceof HTMLElement&&visible(prior)&&!prior.matches(':disabled')&&prior.isConnected)
          {prior.focus({preventScroll:true});
           if(caret&&prior instanceof HTMLTextAreaElement&&shadow.activeElement===prior)prior.setSelectionRange(...caret)}
        else parkDraftFocus();
      }
      if(document.activeElement===e) e.blur();
      // React to actual readiness. A missing or repurposed control does
      // not grant a longer click window. Keep a hard deadline and a cancel
      // action for recognised controls that are still settling.
      const started=performance.now(),deadline=started+(files?.length?10000:6000);
      gate=TurndeckPage.changes(form(e));
      // Files can enable Send before the signed-in editor has committed
      // its text. Wait for the site to retire its empty paragraph marker,
      // then allow the native state change to render before the final checks.
      let stagedText=false,recheck=false;
      const richText=text&&e.matches(shellEditor)&&!!(files?.length||quote);
      for(let first=true;performance.now()<deadline;first=false) {
        if(first){
          // A synchronous button change may precede the site's own model.
          // Let the frame registered by the editor run before inspecting it.
          if(!await afterNativeInput()){
            sawSend=!!nativeSubmit(e);
            if(current())notify(['网页尚未就绪，未发送。','The page is not ready. Nothing sent.']);
            return;
          }
        }else if(!recheck)await gate.wait(stagedText?40:180);
        recheck=false;
        if(!current())return;
        if(cancelledText||performance.now()>deadline)break;
        const send=nativeSubmit(e);
        if(send)sawSend=true;
        if(!sawSend&&!files?.length&&performance.now()-started>1500)break;
        if(sawSend&&(owns||checkedFiles&&!quote)&&!cancelText&&performance.now()-started>400){
          cancelText=()=>{cancelledText=true;gate?.stop()};
          dock.append(cancelUpload);updateControls();
        }
        if(changed){validDestination();return}
        if(interrupted||!boundComposer(e)||!quoteMatches(e,d)||streaming()||configPending()||configState()!==configuration||!materialOK()||unavailable(e)
          ||(text?!sameInput(e,text):populated(e))||d.input.value!==text||!navigator.onLine)break;
        if(text&&e.matches(shellEditor)&&all('[data-empty-paragraph=true]',e).some(p=>p.textContent?.length)){
          stagedText=false;continue;
        }
        if(richText&&!stagedText){stagedText=true;continue}
        if(!send||!TurndeckComposer.actionable(send))continue;
        if(!validDestination(true))return;
        if(!TurndeckPage.soleEditor(e)){
          notify(['网页上有多个输入框，未发送。请核对原对话。','More than one composer. Check the chat before sending.']);
          return;
        }
        if(cancelledText||document.hidden)break;
        if(flight&&runtime&&!armed){
          // The Web Lock is document-scoped. Acknowledge the session marker
          // and the recoverable draft's pending bit before the native click.
          // Never let an unrelated sibling's quota failure veto this draft.
          const proof=text&&!files?.length&&!quote?await textProof(flight.token,text):'';
          if(!current()||cancelledText||!validDestination())return;
          const keep=!!draftSlot&&!d.pageOnly&&!clearedLease&&persistDrafts;
          armed=await runtime.sendMessage({...flight,...recoveryId(),keep,op:'flight-arm',after:last.promptId||last.id,
            reply:last.replyId||'',proof})===true;
          if(!current())return;
          if(!armed){notify(['无法确认跨页状态，未发送。','Could not verify other tabs. Nothing sent.']);return}
          if(!d.pageOnly&&draftSlot&&!clearedLease){
            d.awaitingDelivery=value;journaled=true;
            if(!await save(d)){
              if(current())notify(['未能保存待核对状态，未发送。','Could not save delivery status. Nothing sent.']);
              return;
            }
          }
          // Read the button, document, audience, materials and editor again
          // immediately. Never act on the pre-await decision.
          recheck=true;continue;
        }
        monitor.disconnect();transcript.disconnect();gate.stop();gate=undefined;
        if(cancelText){cancelText=undefined;cancelUpload.remove()}
        owns?.();owns=undefined;
        if(!journaled){d.awaitingDelivery=value;save()}
        receipt={flight,draft:d,text,from,before:snapshot.map(stamp),native:e,names:checkedFiles?.names};
        keepLine();
        clicked=true;send.click(); // exactly once, only following a manual draft submission
        if(!current())return;
        captureFlight();
        // A wake is an observation, not a clock tick. Slow frames must not
        // strand a hidden draft, and bursts of mutations cannot spend time.
        let remaining=7500;
        while(remaining>0) {
          const observed=performance.now();
          const liveEcho=busy&&receipt?.echo&&turns.at(-1)?.response==='waiting';
          await new Promise<void>(resolve=>{
            const wake=()=>{
              clearTimeout(timer);
              if(wakeSubmission===wake)wakeSubmission=undefined;
              resolve();
            };
            const timer=window.setTimeout(wake,Math.min(75,remaining));
            wakeSubmission=wake;
            if(receipt?.draft===d)receipt.wake=wake;
          });
          if(!current())return;
          const elapsed=performance.now()-observed;
          if(!turns.at(-1)?.user.isConnected){
            remaining-=elapsed;
            schedule();continue;
          }
          // A prepended historical question, whitespace-altered code or a
          // local echo without a reply is not confirmation of this send.
          const delivered=turns.at(-1);
          const interrupted=delivered&&(delivered.response==='failed'||
            delivered.id===stoppedId&&!busy&&delivered.response!=='ready');
          // A failed answer says nothing about the operation. A newly
          // identified, matching question stays in the transcript; there
          // must not also be a sendable copy in the draft group.
          if(receipt?.draft===d&&receipt.echo&&interrupted&&delivered?.promptId&&
            receipt.echo.promptId===delivered.promptId&&!receipt.before.some(t=>t.promptId===delivered.promptId)&&
            echoMatches(delivered,d,text)&&!occupied(e)){
            deliveredDraft(d);
            notify(['问题已送达，请在原对话核对执行结果。','Question received. Check the operation in the original chat.']);
            return;
          }
          if(receipt?.echo&&interrupted)break;
          if(files?.length&&delivered?.response==='ready'&&turns.at(-2)?.id===lastId&&!previous.has(delivered.id)
            &&!filesReceived(delivered,d))break;
          // Thinking is not a receipt. Don't time out a live, matched request.
          if(!liveEcho&&(!busy||!receipt?.echo||delivered?.response!=='waiting'))remaining-=elapsed;
          if(receipt?.draft===d&&receipt.echo&&delivered&&turns.at(-2)?.id===lastId&&!previous.has(delivered.id)
            &&echoMatches(delivered,d,text)&&d.input.value===text
            &&delivered.response==='ready') {
            d.awaitingDelivery=undefined;
            deliveredDraft(d);
            return;
          }
        }
        break;
      }
      if(current()) {
        // A site change, timeout or blocked send must never trigger a retry.
        if(!e.isConnected||editor()!==e){
          notify(clicked?unconfirmed:['输入框已变化，草稿已保留。','Composer changed. Draft kept.']);
        }else notify(clicked?unconfirmed:['暂未发送，草稿已保留。','Not sent. Draft kept.']);
      }
    } catch {
      if(current())notify(clicked?unconfirmed:['未能附上全部内容，未发送。','Could not attach all content. Nothing sent.']);
    } finally {
      monitor.disconnect();transcript.disconnect();
      window.removeEventListener('offline',interrupt);
      window.removeEventListener('pagehide',interrupt);
      gate?.stop();
      const untouched=owns?.();
      if(attempt===sendAttempt && pending===d){
        cancelText=undefined;
        if(!clicked&&sawSend&&(untouched||!text)&&!quote&&current()&&!changed&&!streaming()&&destination===audience()){
          const safe=()=>current()&&boundComposer(e)&&destination===writerAudience&&destination===audience()&&
            configState()===configuration&&version===tailVersion()&&!streaming();
          const imported=checkedFiles;
          const materials=()=>imported?imported()==='ready':!hasAttachments(e);
          try{
            if(untouched)releaseText(e,text,safe,materials);
            // Do not delete website uploads. Only this draft can reuse the
            // verified import after a deliberate cancellation, never on a timer.
            if(cancelledText&&files&&imported&&safe()&&!populated(e)&&!nativeQuote(e)&&
              fileChips(e).length===files.length&&imported()!=='failed')
              stagedUpload={draft:d,editor:e,check:imported,configuration,version,from,account:user,audience:destination,files,quote};
          }catch{/* An unverified native edit stays available for review. */}
        }
        // Expose the safe action immediately after an unverified upload.
        // Do not scroll the reader or pull focus from another draft.
        if(clicked&&files?.length&&current()&&needsReview(d)&&!deliveryReview)
          offerReview(d,from,text,false);
        const restore=endContinuation();
        abortUpload=undefined;pending=null;
        if(!turns.at(-1)?.user.isConnected)schedule();
        if(files?.length)fileStatus(d,clicked?['待核对','Check delivery']:['未发送','Not sent']);
        updateControls();
        if(active){
          if(restore&&draftInView(d)&&!d.input.readOnly)focusDraft(d);
          // Cancellation may beat the next frame. Never show an occupied
          // composer alongside the previous model or tool selection.
          if(!clicked)syncConfig();
          syncComposer();
        }
      }
      if(!clicked&&journaled&&d.awaitingDelivery===value){
        d.awaitingDelivery=previousDelivery;
        if(key===from&&user===account&&drafts.includes(d))save();
      }
      if(release){
        if(armed&&!clicked&&flight)void finishFlight(flight);
        if(clicked&&!disposed&&route()===from&&user===account&&(streaming()||active&&waitingForAnswer)){
          held={from,user,release,flight};
        }else{
          if(!disposed&&route()===from&&user===identity(from)&&flight?.prompt&&main&&main===conversation()&&
             completedFlight(flight.prompt,turns))finishFlight(flight);
          release();
          if(clicked||previousUnresolved)void inspectPrevious();
        }
      }
    }
  }

  type Card=TurndeckArchive.QuestionCard;
  // Only the original button owns a click. Scroll events move the rail,
  // never complete a cancelled press or turn blank space into a selection.
  type Press={row:HTMLButtonElement;pointer?:number;at?:number;delta?:number;turn?:Turn;cancelled?:boolean};
  let press:Press|undefined,keyPress:Press|undefined;
  function pressedTurn(row:HTMLButtonElement){
    const card=rows.get(row.dataset.tdTurn||'');
    return card&&card.row===row?turns[card.index]:undefined;
  }
  function beginPress(row:Element|null,pointer?:number,at?:number){
    if(row instanceof HTMLButtonElement&&row.matches('.turn,.saved-question'))
      return {row,pointer,at,turn:pressedTurn(row)};
  }
  function stalePress(row:HTMLButtonElement,held?:Press){
    if(held&&(held.cancelled||held.row!==row))return true;
    const expected=held?.turn??pressedTurn(row);
    if(!expected)return false; // Saved questions have their own versioned source.
    let target=pressedTurn(row);
    // Reconcile a detached native pair before reading, but do not force a
    // whole transcript scan for an ordinary click or streaming token.
    if(refreshFrame&&target&&(!target.user.isConnected||target.answers.some(el=>!el.isConnected))){
      cancelAnimationFrame(refreshFrame);refresh();target=pressedTurn(row);
    }
    return !active||!target||!row.isConnected||key!==route()||identity(key)!==account||
      target.question!==expected.question||target.promptId!==expected.promptId||
      !target.promptId&&target.user!==expected.user||!TurndeckTranscript.currentPrompt(target);
  }
  function ownedRow(event:Event){
    return event.target instanceof Element?event.target.closest<HTMLButtonElement>('button.turn,button.saved-question'):null;
  }
  nav.addEventListener('pointerdown',e=>{
    if(e.isTrusted&&e.button===0){
      nav.classList.remove('held');
      press=beginPress(ownedRow(e),e.pointerId,e.timeStamp);
    }
  },true);
  nav.addEventListener('pointercancel',e=>{
    if(press?.pointer===e.pointerId){
      if(press.delta)wheel=undefined;
      press.cancelled=true;nav.classList.remove('held');
    }
  },true);
  window.addEventListener('pointerup',e=>{
    const held=press;
    if(e.isTrusted&&held&&held.pointer===e.pointerId)window.setTimeout(()=>{
      if(press!==held)return;
      press=undefined;nav.classList.remove('held');
      if(held.delta&&!held.cancelled&&active&&panelOpen&&held.row.isConnected){
        nav.scrollTop+=held.delta;
        if(wheel)wheel.top=nav.scrollTop;
        archive.ensureVisible();
      }
    },0);
  },{...listen,capture:true});
  window.addEventListener('keyup',e=>{
    const held=keyPress;
    if(e.isTrusted&&held&&(e.key===' '||e.key==='Enter'))window.setTimeout(()=>{if(keyPress===held)keyPress=undefined},0);
  },{...listen,capture:true});
  nav.addEventListener('click',e=>{
    if(!e.isTrusted)return;
    const row=ownedRow(e),held=e.detail?press:keyPress;
    if(!row)return;
    if(e.detail){if(keyPress)keyPress.cancelled=true}
    else {keyPress=undefined;if(press)press.cancelled=true}
    if(stalePress(row,held)){e.preventDefault();e.stopPropagation()}
  },true);
  // Keep coordinates only for the current rolling input window. A click
  // changes selection, never the coordinate system of an earlier wheel.
  type RailPoint={end:number;max:number};
  type RailStep=RailPoint&{at:number;delta:number};
  let wheel:{top:number;start:RailPoint;steps:RailStep[]}|undefined;
  function prependRail(top:number){
    if(!wheel||wheel.top!==top)return;
    const prior=wheel.steps.at(-1)!;
    const end=nav.scrollTop,max=nav.scrollHeight-nav.clientHeight,delta=end-top;
    if(delta<=0||Math.abs(max-prior.max-delta)>1)return;
    // Rebase after the last applied packet. The next forward packet can
    // use these rows even if it was queued before the mounting frame.
    // A packet preceding the reversal still sees the original boundary.
    wheel.steps.push({at:prior.at,delta,max,end:prior.end+delta});
    wheel.top=end;
  }
  function railTarget(top:number,max:number,at:number,delta:number){
    if(!wheel||wheel.top!==top||(wheel.steps.at(-1)??wheel.start).max!==max)
      wheel={top,start:{end:top,max},steps:[]};
    const {steps}=wheel;
    // Resolve just the out-of-order suffix. Clamp each displacement in
    // source order at both edges. Never dispatch events or replay actions.
    let i=steps.length;
    while(i&&steps[i-1].at>at)i--;
    const prior=i?steps[i-1]:wheel.start;
    steps.splice(i,0,{at,delta,end:0,max:prior.max});
    let y=prior.end;
    for(;i<steps.length;i++){
      const step=steps[i];
      step.end=y=Math.max(0,Math.min(step.max,y+step.delta));
    }
    const cutoff=steps[steps.length-1].at-160;
    while(steps[0].at<cutoff)wheel.start=steps.shift()!;
    return y;
  }
  nav.addEventListener('wheel',event=>{
    if(!event.isTrusted||!active)return;
    const region=wheelIntent(event);
    if(region!==nav)return;
    // The compositor can otherwise hit-test a click before applying the
    // last two wheel steps. Apply only this rail's pixel deltas in order.
    // Preserve platform momentum, fractional motion and nested scrollers.
    if(event.defaultPrevented||!event.cancelable||event.deltaMode!==WheelEvent.DOM_DELTA_PIXEL||
       !panelOpen)return;
    const max=nav.scrollHeight-nav.clientHeight;
    if(max<=0)return;
    event.preventDefault();
    const top=nav.scrollTop,at=event.timeStamp;
    const target=railTarget(top,max,at,event.deltaY);
    // An earlier packet in this same upward gesture still owns its
    // clipped travel. It can add distance, never issue another request.
    const motion=historyMotion;
    if(event.deltaY<0&&at<inputBoundary&&at>endedAt&&inputBoundary-at<=160&&
       motion?.region===nav&&motion.wheelAt===inputBoundary&&earlier?.motion===motion)
      motion.remaining+=Math.max(0,target-top-event.deltaY);
    // A pre-press packet may not slide the button before native release.
    // Fresh movement consumes the entire outstanding displacement once.
    if(press?.at!==undefined&&!press.cancelled&&at<press.at){
      press.delta=target-top;
      return;
    }
    if(press)press.delta=undefined;
    nav.scrollTop=target;
    wheel!.top=nav.scrollTop;
    if(top!==nav.scrollTop)archive.ensureVisible();
  },{passive:false});
  function createCard(id:string,index:number,saved?:{select:()=>void;resize:()=>void}):Card {
    const card=create('div','card');
    const row=create('button',saved?'saved-question':'turn');
    const heading=create('span');
    heading.id='prompt-'+(++nextCardId);
    row.type='button';row.dir='auto';
    if(saved)row.dataset.savedPrompt=id;else row.dataset.tdTurn=id;
    row.append(heading);
    row.onclick=event=>{
      if(saved&&!event.isTrusted)return;
      if(!saved){
        if(archive.showing||archive.selecting){
          if(placeTimer)storePlace();
          archive.dismiss();
          if(id===selected)saveLater();
        }
        const confirmed=id===selected&&pendingTarget&&'bookmark' in pendingTarget;
        pendingTarget=undefined;publishReading();
        if(confirmed)saveLater();
      }
      const at=foundHits.findIndex(m=>!!m.saved===!!saved&&m.id===id);
      if(at!==-1){goToMatch(at);return}
      atMatch=-1;
      if(saved)saved.select();
      else{
        if(id!==selected){rememberPosition();choose(id)}
        if(narrow)setPanel(false);
      }
      if(foundHits.length)markAnswers();
    };
    const expand=create('button','expand');
    expand.textContent=t('展开','More');
    expand.dataset.tdExpand='';expand.hidden=true;
    expand.setAttribute('aria-controls',heading.id);
    expand.setAttribute('aria-expanded','false');
    const item:Card={index,row,heading,card,expand,question:'',hits:[],measured:0};
    expand.onmousedown=event=>{
      if(event.button===0&&item.hits.length&&shadow.activeElement===query)event.preventDefault();
    };
    expand.onclick=()=>{
      const full=!card.classList.contains('full');
      const box=nav.getBoundingClientRect();
      setExpanded(item,full);
      paintMatch(item);
      card.classList.toggle('tall',full&&card.offsetHeight>nav.clientHeight-16);
      // Measure the final padding. Collapsing may expose more rows
      // without changing scrollTop or triggering a scroll event.
      if(saved){saved.resize();archive.ensureVisible()}
      const after=card.getBoundingClientRect();
      // Only the chevron animates. Keep both the disclosure and adjacent click targets
      // in their final, non-overlapping boxes from the first frame.
      if(after.top<box.top)nav.scrollTop+=after.top-box.top-8;
      else if(full&&after.bottom>box.bottom)
        nav.scrollTop+=Math.min(Math.max(0,after.top-box.top-8),after.bottom-box.bottom+8);
      if(full&&item.hits.length)revealHit(card);
      if(!full)resumeNearby();
      updateUnread();
    };
    card.append(row,expand);
    return item;
  }
  function setExpanded({card,expand}:Card,full:boolean){
    card.classList.toggle('full',full);
    if(!full)card.classList.remove('tall');
    expand.setAttribute('aria-expanded',String(full));
    expand.firstChild!.nodeValue=full?t('收起','Less'):t('展开','More');
  }
  function measureCards(drag=false,group?:Card[]) {
    if(!active||!panelOpen)return;
    // A streaming answer or a draft growing by one line need not reflow every card.
    const metric=nav.clientWidth-2*parseFloat(getComputedStyle(nav).paddingLeft);
    const dirty=(group??[...rows.values()]).filter(r=>r.measured!==metric&&!deferredCards.has(r.card)&&!r.card.hidden);
    if(!dirty.length)return;
    const full=dirty.map(({card})=>card.classList.contains('full'));
    // Read all leads before changing any DOM. Even on expansion, a prefix
    // that still fills four lines proves that the full question cannot fit.
    // Keep its text, marks and disclosure instead of laying out the entire
    // question a second time. A changed prompt must always be measured.
    const clippedBefore=dirty.map((item,i)=>{
      if(!drag||full[i]||!item.preview||!item.measured)return false;
      if(metric<item.measured)return true;
      const lead=item.heading.firstElementChild;
      return !!lead?.classList.contains('lead') && lead.scrollHeight>item.heading.clientHeight+1;
    });
    const anchor=nav.scrollTop;
    for(const [i,item] of dirty.entries()){
      if(clippedBefore[i])continue;
      if(full[i]||item.card.classList.contains('clipped'))item.card.classList.remove('clipped','full');
      if(item.hits.length||item.preview){
        item.heading.classList.remove('short');item.heading.textContent=item.question;
      }
    }
    const clipped=dirty.map(({heading},i)=>clippedBefore[i]||heading.scrollHeight>heading.clientHeight+1);
    let room=0;
    if(clipped.some(Boolean)){
      const font=getComputedStyle(dirty[0].row);
      if(measure)measure.font=font.fontSize+' '+font.fontFamily;
      room=metric-parseFloat(font.paddingLeft)-parseFloat(font.paddingRight)-62;
    }
    dirty.forEach((item,i)=>{
      item.measured=metric;
      if(!clipped[i]&&shadow.activeElement===item.expand)item.row.focus({preventScroll:true});
      if(!clippedBefore[i]){
        if(clipped[i]&&!item.expand.firstElementChild)item.expand.append(glyph('M6 9l6 6 6-6'));
        if(item.expand.hidden===clipped[i])item.expand.hidden=!clipped[i];
        item.card.classList.toggle('clipped',clipped[i]);
      }
      if(full[i])setExpanded(item,clipped[i]);
      const previous=item.preview;
      item.preview=clipped[i]?preview(item,room):undefined;
      if(clippedBefore[i]&&previous&&previous[0]===item.preview?.[0]&&previous[1]===item.preview[1])return;
      if(previous||item.preview||item.hits.length)paintMatch(item);
    });
    if(!group||full.some(Boolean))updateLongCards();
    if(nav.scrollTop!==anchor)nav.scrollTop=anchor;
  }
  function updateLongCards(){
    const cards=all('.card.full:not([hidden])',nav);
    if(!cards.length)return;
    const limit=nav.clientHeight-16;
    const tall=cards.map(card=>$(':is(.turn,.saved-question) span',card)!.offsetHeight+24>limit);
    cards.forEach((card,i)=>card.classList.toggle('tall',tall[i]));
  }
  function updateUnread(force=false) {
    if(!active)return;
    const hasUnread=unseen.size>0;
    const progress=busy||waitingForAnswer;
    if(force||pick.classList.contains('has-unread')!==hasUnread||pick.classList.contains('has-progress')!==progress
      ||pick.classList.contains('generating')!==busy){
      const suffix=(need.hidden?'':t('，需查看',', attention needed'))+(hasUnread?t('，有新回答',', new reply'):'')+
        (busy?t('，正在回答',', generating'):waitingForAnswer?t('，等待回答',', waiting for a reply'):'');
      for(const b of [pick,restore]){
        b.classList.toggle('has-unread',hasUnread);
        b.classList.toggle('has-progress',progress);
        b.classList.toggle('generating',busy);
        label(b,(b===pick?t('选择问题','Choose a question'):t('显示问题栏','Show questions'))+suffix);
      }
    }
    let text='';advertised=undefined;
    if(hasUnread&&panelOpen){
      const box=nav.getBoundingClientRect();
      for(const id of unseen){
        const card=rows.get(id)?.card;
        if(!card||card.hidden)continue;
        const rect=card.getBoundingClientRect();
        if(rect.top<box.bottom-22&&rect.bottom>box.top+22)continue;
        advertised=turns[rows.get(id)!.index];
        newest.dataset.target=id;
        text=rect.bottom<=box.top+22?t('上方有新回答','New reply above'):t('下方有新回答','New reply below');
        break;
      }
    }
    if(!text)delete newest.dataset.target;
    newest.hidden=!text;
    if(newest.textContent!==text)newest.textContent=text;
  }
  nav.addEventListener('scroll',()=>updateUnread(),{passive:true});
  const previews=new WeakMap<El,HTMLImageElement>();
  function syncMaterial(card:El,user:El,reload=false){
    const photo=$<HTMLImageElement>('[data-user-message-bubble] img[src],.whitespace-pre-wrap img[src],[data-user-image-frame] img[src],img[data-attachment]',user);
    let material=$<HTMLButtonElement>('.material',card);
    if(photo||$(receivedFile+',[data-file-name],a[download],[data-annotation-attachment]',user)){
      if(!material){material=create('button','material');card.append(material)}
      material.onclick=()=>revealNative(user);
      const title=photo?t('查看原图','View image'):t('查看原件','View source');
      // Reuse pixels already displayed by ChatGPT. Do not re-request an
      // attachment URL or copy its signed address to the question card.
      if(reload||material.textContent!==title||previews.get(material)!==(photo||undefined)){
        material.replaceChildren(title);
        if(photo&&photo.complete&&photo.naturalWidth){
          const thumb=create('canvas');
          thumb.width=76;thumb.height=64;thumb.setAttribute('aria-hidden','true');
          const scale=Math.max(76/photo.naturalWidth,64/photo.naturalHeight);
          const w=photo.naturalWidth*scale,h=photo.naturalHeight*scale;
          thumb.getContext('2d')?.drawImage(photo,(76-w)/2,(64-h)/2,w,h);
          material.prepend(thumb);previews.set(material,photo);
        }else previews.delete(material);
      }
    }else material?.remove();
  }
  // Native placeholders may resolve without changing the surrounding message.
  function imageChanged(event:Event){
    const photo=event.target;
    if(!active||!(photo instanceof HTMLImageElement)||key!==route())return;
    const user=photo.closest<El>(selector);
    if(!user||!photo.matches('[data-user-message-bubble] img,.whitespace-pre-wrap img,[data-user-image-frame] img,img[data-attachment]'))return;
    const turn=turns.find(t=>t.user===user);
    const item=turn&&rows.get(turn.id);
    if(item){resumeCard(item.card);syncMaterial(item.card,user,true)}
  }
  for(const type of ['load','error'])document.addEventListener(type,imageChanged,{...listen,capture:true});
  function renderTurns(focus=false,prefix=0) {
    const ids=prefix?undefined:new Set(turns.map(turn=>turn.id));
    // Older messages may be loaded above the viewport. Anchor to the list the
    // user is browsing, even if the selected answer is now far offscreen.
    let anchor: {card: El; top?: number}|undefined;
    if(prefix&&panelOpen&&!archive.prefix){
      const first=rows.get(turns[prefix].id)?.card;
      // With no other leading content the two first-card tops give the
      // exact inserted height. Read both after the write, never force a
      // layout of the native batch just to sample the old rail at zero.
      if(older.hidden&&first&&first===nav.firstElementChild&&!first.hidden&&historyOffset.get(nav)===0)
        anchor={card:first};
      else{
        const card=nav.scrollTop?listAnchor()?.card:first;
        if(card?.parentElement===nav&&!card.hidden)anchor={card,top:card.getBoundingClientRect().top};
      }
    }
    if(!anchor&&panelOpen && rows.size && turns[0]?.id!==$('.turn',nav)?.dataset.tdTurn){
      const top=nav.getBoundingClientRect().top;
      for(const card of all(':scope > .card:not([hidden])',nav)){
        const rect=card.getBoundingClientRect();
        if(rect.bottom>top && (!ids||ids.has($('.turn',card)!.dataset.tdTurn!))){
          anchor={card,top:rect.top};break;
        }
      }
    }
    const batch=!rows.size?document.createDocumentFragment():null;
    const prepend=prefix?document.createDocumentFragment():null;
    // Mount every real button immediately. Only measure disclosures near
    // the opening question or the top of a long list on the first paint.
    const near=Math.ceil(innerHeight/40)*2;
    const origin=batch?turns.findIndex(t=>t.id===selected):0;
    let remeasure=focus;
    if(ids)for(const [id,{card}] of rows) if(!ids.has(id)) {
      deferredCards.delete(card);card.remove();rows.delete(id);unseen.delete(id);positions.delete(id);remeasure=true;
    }
    if(prefix)for(const parts of rows.values())parts.index+=prefix;
    const added=prefix?turns.slice(0,prefix):turns;
    added.forEach(({id,question},i)=>{
      let parts=rows.get(id);
      if(!parts) {parts=createCard(id,i);rows.set(id,parts)}
      else parts.index=i;
      const {card,row,heading}=parts;
      syncMaterial(card,turns[i].user);
      if(prepend)prepend.append(card);
      else if(batch)batch.append(card);
      else if(nav.children[i+archive.prefix]!==card)nav.insertBefore(card,nav.children[i+archive.prefix]||null);
      if(parts.question!==question) {
        resumeCard(card);parts.question=question;heading.textContent=question;parts.measured=0;remeasure=true;
      }
      if(batch&&turns.length>near*3&&i>=near&&Math.abs(i-origin)>near){
        card.classList.add('deferred');deferredCards.add(card);
      }
      const current=!resuming&&(archive.showing?turns[i].promptId===archive.prompt:id===selected);
      if(row.getAttribute('aria-current')!==String(current))row.setAttribute('aria-current',String(current));
      card.classList.toggle('selected',current);
      if(id===selected&&source.parentElement!==card)card.append(source);
      const unread=unseen.has(id),generating=(busy||waitingForAnswer)&&turns[i].answers===turns.at(-1)?.answers;
      row.classList.toggle('new',unread);
      row.classList.toggle('busy',generating);
      const description=generating?(busy?t('正在回答','Generating'):waitingLabel()):unread?t('未读回答','Unread reply'):null;
      if(row.getAttribute('aria-description')!==description){
        if(description)row.setAttribute('aria-description',description);
        else row.removeAttribute('aria-description');
      }
    });
    if(batch)nav.insertBefore(batch,archive.end);
    if(prepend)nav.insertBefore(prepend,nav.children[archive.prefix]||null);
    const title=turns.find(x=>x.id===selected)?.question??offscreen?.question??'';
    if(pickText.textContent!==title)pickText.textContent=title;
    // A verified prepend cannot change the clipping of an old question.
    // Width changes still invalidate the whole rail via the resize observer.
    if(remeasure)measureCards(false,prefix?added.map(t=>rows.get(t.id)!):undefined);
    if(query.value.trim())updateSearch();
    if(anchor && !anchor.card.hidden){
      const top=anchor.top??nav.firstElementChild!.getBoundingClientRect().top;
      const target=nav.scrollTop+anchor.card.getBoundingClientRect().top-top;
      nav.scrollTop=target;
      // Short lists clamp the adjustment to zero. Keep the same real
      // button under the pointer until native hit testing has finished.
      if(press&&!press.cancelled&&press.row.isConnected&&target-nav.scrollTop>1){
        nav.classList.add('held');nav.scrollTop=target;
      }
      // Removing a native load affordance also changes the top of the rail.
      if(!older.hidden&&!query.value.trim()&&nav.scrollTop>older.offsetHeight+2){
        syncHistory();nav.scrollTop+=anchor.card.getBoundingClientRect().top-top;
      }
    }
    if(focus)revealSelected();
    updateUnread();
  }
  function show(prefix=0) {
    const showing=turns.find(t=>t.id===selected)?.answers;
    for (const turn of prefix?turns.slice(0,prefix):turns) {
      if(turn.user.hasAttribute('data-td-answer'))tag(turn.user,'answer',false);
      tag(turn.user,'hidden');
      for (const answer of turn.answers) {
        tag(answer,'hidden',!continuous()&&turn.answers!==showing);
        tag(answer,'answer',continuous()||turn.answers===showing);
      }
    }
    syncSlots();if(!prefix)updateReadingState();
  }
  let sharedLabel:El|undefined;
  function updateReadingState(view=turns.find(x=>x.id===selected)){
    const first=view?.shared&&view.answers[0];
    if(sharedLabel&&first!==sharedLabel)sharedLabel.removeAttribute('data-td-shared');
    sharedLabel=first;
    if(first&&view?.shared){
      const n=view.shared.length;
      first.dataset.tdShared=t('共同回应 '+n+' 条要求','One reply to '+n+' prompts');
    }
    answerSize.disconnect();
    for(const answer of view?.answers??[])answerSize.observe(answer);
    if(nativeRange()){
      const range=turns[0].user.closest('[data-virtualized-turn]')?.parentElement?.parentElement;
      if(range&&range!==scroller&&range!==main)answerSize.observe(range);
      for(const turn of turns){
        const inner=turn.user.closest('[data-virtualized-turn]')?.firstElementChild;
        if(inner?.querySelector('[data-turn-transcript]')||inner?.matches('[data-turn-transcript]'))answerSize.observe(inner);
      }
    }
    if(offscreen&&!view){
      awaiting.hidden=false;
      awaiting.textContent=browsingHistory?t('向下滚动可返回刚才的回答','Scroll down to return to your answer'):
        t('当前回答暂未加载','This answer is not loaded yet');
      return;
    }
    const tail=turns.at(-1);
    awaiting.hidden=!view||(view.answers===tail?.answers?tail.response!=='waiting':!!view.answers.length);
    if(!awaiting.hidden)awaiting.textContent=view?.answers===tail?.answers&&waitingForAnswer
      ? waitingLabel() : t('暂未收到回答，请检查原对话。','No reply yet. Check the original chat.');
  }
  const passages=create('div','passages'),ordinal=create('output');
  const prevPassage=button(['上一处匹配','Previous match'],'M6 15l6-6 6 6',()=>stepPassage(-1));
  const nextPassage=button(['下一处匹配','Next match'],'M6 9l6 6 6-6',()=>stepPassage(1));
  passages.append(prevPassage,ordinal,nextPassage);
  function mountPassages(){
    const parent=narrow&&!panelOpen?bar:search;
    if(passages.parentElement!==parent)parent.insertBefore(passages,parent===bar?pencil:clearSearch);
  }
  function clearPassages(){
    clearTimeout(findTimer);findTimer=0;foundHits=[];atMatch=-1;passages.remove();
    CSS.highlights?.delete('turndeck-passage');CSS.highlights?.delete('turndeck-results');
  }
  function stepPassage(direction:number){
    updateSearch();
    const count=foundHits.length;
    if(count)goToMatch(atMatch<0?(direction>0?0:count-1):(atMatch+direction+count)%count);
  }
  function goToMatch(index:number){
    const hit=foundHits[index],item=hit&&rows.get(hit.id);
    if(!hit||!hit.saved&&!item)return;
    const answer=hit.part==='answer';
    if(!hit.saved&&answer&&!hit.range?.startContainer.isConnected){updateSearch();return}
    // Navigation owns the drawer, even for a repeated hit in an already
    // displayed saved answer. Selecting a question must keep its mark visible.
    const showQuestions=!narrow||!answer;
    if(panelOpen!==showQuestions)setPanel(showQuestions);
    if(!active)return;
    if(hit.saved){
      atMatch=index;archive.find(hit);
      const copy=markAnswers();
      if(!answer)revealHit(nav);
      else if(copy?.current)revealPassage(copy.current,copy.pane);
      return;
    }
    if(!item)return;
    if(archive.showing||archive.selecting)archive.dismiss();
    atMatch=index;
    if(panelOpen)revealCard(item);
    if(hit.id!==selected){rememberPosition();choose(hit.id)}
    if(!answer&&!item.card.classList.contains('full')&&item.card.classList.contains('clipped')){
      const mark=$('mark[data-at="'+hit.at+'"]',item.heading);
      const rect=mark?.getBoundingClientRect(),limit=(mark?.closest('.lead')||item.heading).getBoundingClientRect();
      if(!mark||!rect||rect.bottom>limit.bottom+1||rect.top<limit.top-1||
          mark.textContent?.length!==item.hits[hit.at][1]-item.hits[hit.at][0]){
        setExpanded(item,true);paintMatch(item);updateLongCards();revealCard(item);
      }
    }
    markAnswers();
    if(!answer){revealHit(item.card);return}
    if(scroller)revealPassage(hit.range!,scroller);
  }
  function revealPassage(range:Range,viewport:El){
    const origin=range.startContainer.parentElement;
    for(let el=origin;el&&el!==viewport;el=el.parentElement)
      if(el instanceof HTMLDetailsElement)el.open=true;
    for(let el=origin;el&&el!==viewport;el=el.parentElement){
      if(el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight)continue;
      const box=range.getBoundingClientRect(),clip=el.getBoundingClientRect(),style=getComputedStyle(el);
      if(/auto|scroll/.test(style.overflowX)&&(box.left<clip.left||box.right>clip.right))
        el.scrollLeft+=box.left-clip.left-12;
      if(/auto|scroll/.test(style.overflowY)&&(box.top<clip.top||box.bottom>clip.bottom))
        el.scrollTop+=box.top-clip.top-12;
    }
    const box=range.getBoundingClientRect(),view=viewport.getBoundingClientRect();
    if(!box.height){atMatch=-1;markAnswers();return}
    pauseFollow();viewport.scrollTop+=box.top-view.top-Math.min(140,view.height*.28);
    if(viewport===scroller)rememberPosition();else saveLater();
  }
  // A link can precede its native node. A detached selection is weaker
  // evidence: both identities must return before it can be restored.
  type DeferredTarget={link:string}|{bookmark:Bookmark}|{prompt:string;reply:string;question:string};
  let pendingTarget:DeferredTarget|undefined;
  // The virtualizer can supply a provisional suffix before the saved pair,
  // and then an empty box before the answer. Publish selection and text in
  // one layout. A missing prefix must never block a readable fallback.
  type ReadingWait={box:El;until:number;timer:number;layout?:ResizeObserver;heads:Set<string>;delivered?:()=>void};
  let resuming:ReadingWait|undefined;
  function publishReading(){
    if(!resuming)return;
    const {box,timer,layout}=resuming;
    resuming=undefined;
    layout?.disconnect();clearTimeout(timer);
    box.removeAttribute('data-td-resuming');
    const target=rows.get(selected);
    if(target){
      target.row.setAttribute('aria-current','true');
      target.card.classList.add('selected');
    }
  }
  function awaitReading(){
    if(!scroller||resuming)return;
    const box=scroller;
    box.setAttribute('data-td-resuming','');
    const target=rows.get(selected);
    target?.row.setAttribute('aria-current','false');
    target?.card.classList.remove('selected');
    // A busy renderer may deliver the deadline before the queued frame.
    // Reconcile an already mounted target before revealing the fallback.
    const grace=180;
    const finish=()=>{
      if(resuming!==wait)return;
      const now=performance.now(),end=wait.until+grace;
      if(refreshFrame&&!viewportRepair){cancelAnimationFrame(refreshFrame);refresh()}
      if(resuming!==wait)return;
      if(!pendingTarget&&!viewportRepair&&active){
        const view=turns[rows.get(selected)?.index??-1];
        // A confirmed pair may still be waiting for its native body.
        if(now<end&&view?.id===selected&&view.replyId&&settling?.bookmark&&
           (!view.assistant?.offsetHeight||responseOf(view)!=='ready')){
          wait.timer=window.setTimeout(finish,end-now);return;
        }
        restorePosition();
      }
      // A late page must not replace an answer already handed to the reader.
      if(pendingTarget&&'bookmark' in pendingTarget)pendingTarget=undefined;
      publishReading();
    };
    // The signed-in shell may deliver its first history page several
    // hundred milliseconds after the scroll. This is a single deadline
    // for missing content, never restarted by a mutation or by progress.
    const limit=main?.hasAttribute('data-app-shell-main-surface')?1500:220;
    const wait:ReadingWait=resuming={box,until:performance.now()+limit,timer:window.setTimeout(finish,limit),
      heads:new Set([turns[0].promptId??''])};
    // Arm the existing one-shot allowance at native scroll delivery.
    // If both timers run late, an earlier site response must run before
    // the fallback. Testing the clock in the old timer loses that order.
    wait.delivered=()=>{
      wait.delivered=undefined;
      const now=performance.now(),remaining=wait.until-now;
      if(remaining>=grace||remaining<=-grace)return;
      clearTimeout(wait.timer);
      wait.timer=window.setTimeout(finish,Math.min(grace,remaining+grace));
    };
  }
  function advancePrefix(){
    const wait=resuming,head=turns[0];
    if(!wait||!head?.virtualized||!head.promptId||head.ambiguous||wait.heads.has(head.promptId)||
       wait.heads.size>=3||performance.now()>=wait.until||pending||viewportRepair||below(turns))return;
    // Only an actual prepend authorizes another boundary request. A
    // remount, a shrinking range or a reply update cannot retrigger it.
    if(!turns.some((turn,i)=>i>0&&turn.promptId&&wait.heads.has(turn.promptId)))return;
    wait.heads.add(head.promptId);
    afterPrefixLayout(wait,head);
  }
  function startPrefix(){
    const wait=resuming;
    if(!wait||pending||viewportRepair||below(turns))return;
    if(main?.hasAttribute('data-app-shell-main-surface')){
      // Opening already measured the viewport. Let same-task native
      // end-follow settle, without spending a frame waiting for a resize.
      const head=turns[0];
      window.setTimeout(()=>probePrefix(wait,head),0);
    }else probePrefix(wait,turns[0]);
  }
  function afterPrefixLayout(wait:NonNullable<typeof resuming>,head:Turn){
    // A native resize callback may still be pinning the previous offset.
    // Let that layout commit before moving the boundary. A gesture, new
    // document or a different front page invalidates the pending probe.
    wait.layout?.disconnect();
    const observer=wait.layout=new ResizeObserver(()=>{
      observer.disconnect();
      // Run after the host's own resize delivery. A later page must still
      // have the same head and belong to this uninterrupted restoration.
      window.setTimeout(()=>probePrefix(wait,head),0);
    });
    // Non-selected native groups may be display:none. The viewport itself
    // still has a layout box when the app shell finishes placing that page.
    observer.observe(wait.box);
  }
  function probePrefix(wait:ReadingWait,head:Turn){
    if(resuming!==wait||!pendingTarget||!('bookmark' in pendingTarget)||pending||viewportRepair||
       !active||key!==route()||!validReader()||head.promptId!==turns[0]?.promptId||
       !head.user.isConnected||below(turns)||performance.now()>=wait.until)return;
    requestBoundary(turns,'start',false,()=>{if(resuming===wait)wait.delivered?.()});
  }
  function publishWhenReady(){
    const wait=resuming;
    if(!wait||!active||viewportRepair||pendingTarget)return;
    const turn=turns[rows.get(selected)?.index??-1];
    if(!turn||turn.id!==selected||!turn.assistant?.offsetHeight||responseOf(turn)!=='ready')return;
    restorePosition();
    const place=positions.get(selected);
    if(place&&place.y>appliedScroll+1&&performance.now()<wait.until)return;
    // The selected row, actual answer and its first scroll position become
    // visible together. keepLine still protects against a late site scroll.
    publishReading();
  }
  const linkedId=()=>location.hash.slice(1)||new URLSearchParams(location.search).get('message_id')||'';
  function resolveTarget(){
    const target=pendingTarget;
    if(!target||!active)return;
    if('bookmark' in target){
      // Claiming the draft lease can refresh the metadata via structured
      // clone. The saved destination is a pair of IDs, not an array identity.
      const b=bookmarks[0];
      if(!rememberReading||!b||b[0]!==target.bookmark[0]||b[1]!==target.bookmark[1]||linkedId()){
        pendingTarget=undefined;publishReading();return;
      }
      const found=turns.find(t=>t.promptId===b[0]);
      if(!found){advancePrefix();return}
      if(!found.replyId)return;
      pendingTarget=undefined;
      if(found.ambiguous||version(found)!==b[1]){publishReading();return}
      rememberFor(found,bookmarkPlace(found,b));
      choose(found.id,false);
      keepLine(undefined,b);publishWhenReady();
      revealSelected();return;
    }
    const match='link' in target?target.link===linkedId()&&linkedTurn(target.link):
      turns.find(t=>t.promptId===target.prompt&&t.replyId===target.reply&&t.question===target.question);
    if(!match||match.ambiguous)return;
    pendingTarget=undefined;
    if(match.id!==selected){rememberPosition();choose(match.id);revealSelected()}
  }
  function choose(id:string,record=true) {
    if(archive.showing||archive.selecting)archive.dismiss();
    cancelHistoryIntent();
    offscreen=undefined;
    if(earlier)earlier.line=undefined;
    if(record)publishReading();
    viewportRepair?.();
    pendingTarget=undefined;
    if(!active||!scroller)return;
    pauseFollow();queueSeen();
    const previous=selected;
    readerScroll=false;
    // A continuous reader already scrolls the live list. Moving to its
    // end here would evict the answer that was just selected.
    if(!continuous()&&previous&&previous!==id){
      probedViewport=undefined;attemptedTail=undefined;
      if(below(turns))schedule();
    }
    const atOrigin=!continuous()&&!!previous&&previous!==id&&appliedScroll===0&&
      scroller.scrollTop===0&&scroller.scrollLeft===0;
    // A quick switch can beat the deferred scroll write. Flush only an
    // actual reading position, without persisting every card on the way.
    if(previous!==id&&placeTimer&&positions.has(previous))storePlace();
    const tail=turns.at(-1);
    const leavingTail=!previous||reading(tail);
    selected=id;if(record)saveLater();
    if(reading(tail))leftReply=undefined;
    else if(leavingTail&&tail?.response==='ready')leftReply=replySnapshot(tail);
    const opened=turns[rows.get(id)?.index??-1]??turns.find(x=>x.id===id);
    if(opened)unread(opened,false);
    // Switching answers only changes the old and new views. Reconcile the
    // complete list on transcript changes, never on every navigation click.
    const from=turns[rows.get(previous)?.index??-1],to=turns[rows.get(id)?.index??-1];
    if(from?.id===previous&&to?.id===id){
      for(const turn of [from,to]){
        if(!continuous()&&from.answers!==to.answers)for(const answer of turn.answers){
          tag(answer,'hidden',turn.id!==id);
          tag(answer,'answer',turn.id===id);
        }
        const item=rows.get(turn.id)!;
        item.row.setAttribute('aria-current',String(turn.id===id&&!resuming));
        item.card.classList.toggle('selected',turn.id===id&&!resuming);
        if(turn.id===id&&source.parentElement!==item.card)item.card.append(source);
        item.row.classList.toggle('new',unseen.has(turn.id));
        if(turn.id===id&&!item.row.classList.contains('busy'))item.row.removeAttribute('aria-description');
        if(turn.id===id)pickText.textContent=turn.question;
      }
      updateReadingState(to);
      updateUnread();
    }else{
      show();
      renderTurns();
    }
    for(const d of drafts)if(d.quote&&!d.quote.answer.hasAttribute('data-td-hidden'))
      $('.quote-limit',d.row)?.remove();
    if(!to?.shared||from?.answers!==to.answers||previous===id){
      restorePosition(atOrigin,record);
      // After a switch the shell may shift the text by a partial viewport
      // or follow the bottom. Yield immediately on the next real gesture.
      if(!continuous()&&previous!==id&&appliedScroll>0&&appliedScroll+scroller.clientHeight<scroller.scrollHeight-1){
        // A throttled window may not paint even once within 160 ms. Cover
        // the first two paints as well, always yielding to a real gesture.
        const guard={id,intent:readingIntent,restored:main?.hasAttribute('data-app-shell-main-surface'),
          until:performance.now()+160,painting:true};
        settling=guard;
        requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
          guard.painting=false;
          // A busy tab may spend the entire time budget presenting the
          // new answer. The site's delayed scroll can follow that paint.
          guard.until=performance.now()+160;
        })));
      }
    }
  }
  function findScroll(el:El) {
    let p=el.parentElement;
    while(p && p!==document.body) {
      if(/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
      p=p.parentElement;
    }
    return null;
  }
  const systemTheme=matchMedia('(prefers-color-scheme: dark)');
  systemTheme.addEventListener('change',schedule,listen);
  function dark() {
    const light=html.classList.contains('light') || html.dataset.theme==='light';
    return !light && (html.classList.contains('dark') || html.dataset.theme==='dark'
      || getComputedStyle(html).colorScheme==='dark' || (getComputedStyle(html).colorScheme!=='light'&&systemTheme.matches));
  }
  let rightInset=0,workPanel:El|null=null;
  const panelSelector='[data-testid="canvas-panel"],[data-testid="file-viewer"],[data-artifact-panel="open"],'+
    '[data-app-shell-pane-frame]:has([data-app-shell-tab-panel-controller] [data-testid="viewer-header"])';
  const workspaceSize=new ResizeObserver(()=>{if(workPanel)schedule()});
  function workspaceEdge(){
    const panels=all(panelSelector).filter(n=>!n.closest(inactive)&&visible(n)&&
      !n.parentElement?.closest(panelSelector)&&getComputedStyle(n).visibility!=='hidden');
    const panel=panels[0]??null;
    if(panel!==workPanel){
      workspaceSize.disconnect();workPanel=panel;
      if(panel)workspaceSize.observe(panel);
    }
    if(!panel)return 0;
    const b=panel.getBoundingClientRect();
    // A modal or inline preview owns its page. Share space only with a
    // measurable side pane outside the transcript, never with a guess.
    // The file header calls both the docked and the full viewer "overlay".
    // The two sibling frame edges disambiguate them on the live site.
    const chatFrame=editor()?.closest('[data-app-shell-pane-frame]')?.getBoundingClientRect();
    if(panels.length!==1||chatFrame&&(chatFrame.width<310||chatFrame.right>b.left+1)||
       panel.closest('[aria-modal=true],dialog[open],'+selector)||
       panel.contains(conversation())||panel.contains(editor())||b.width<160||b.height<innerHeight*.42||
       b.left<310||Math.abs(innerWidth-b.right)>12)return -1;
    return Math.ceil(innerWidth-b.left);
  }
  function layout(root:El) {
    // Use the native column's unmodified edge. Only the scroller inside it is inset.
    const sidebar=$('#ds-sidebar');
    const rect=sidebar?.getBoundingClientRect();
    let left=active&&useDoc?savedX:Math.max(0,Math.round(root.getBoundingClientRect().left));
    if(sidebar && rect && rect.left<20 && rect.width<innerWidth*.8) {
      const edge=rect.height&&getComputedStyle(sidebar).visibility!=='hidden'?Math.max(0,Math.round(rect.right)):0;
      left=active&&useDoc?edge:Math.max(left,edge);
    }
    const aligned=!!rect&&rect.height>0&&rect.width>0&&Math.abs(rect.right-left)<1;
    if(active&&sidebar)sidebar.toggleAttribute('data-td-edge',aligned);
    const available=innerWidth-left-rightInset;
    if(available<310||innerHeight<340)return null;
    const compact=innerWidth<720||available<724;
    const max=Math.min(480,available-470);
    // Give ordinary questions and two-line drafts room, while leaving at least 470px for the reply.
    const preferred=customWidth||Math.max(306,Math.min(380,innerWidth*.305,available*.35));
    const width=compact?Math.min(356,available-44):Math.round(Math.min(max,preferred));
    const chrome=currentElement('[data-ds-top-chrome],header[data-app-shell-titlebar]') || $('header',root);
    const top=chrome?Math.min(84,Math.max(0,Math.round(chrome.getBoundingClientRect().bottom))):0;
    return {left,width,top,compact,max,sidebar,aligned};
  }
  // The drawer and the bottom editor have independent visibility. Opening the
  // former temporarily suspends the latter without touching the draft nodes.
  let compactWriting=false;
  function syncBottom(){
    const bottom=(narrow?60+(compactWriting&&!panelOpen?aside.offsetHeight:0):0)+
      (nativeOpen&&composer?Math.ceil(composer.getBoundingClientRect().height):0);
    const value=bottom+'px';
    if(scroller&&scroller.style.getPropertyValue('--td-bottom')!==value)scroller.style.setProperty('--td-bottom',value);
  }
  const writerSize=new ResizeObserver(()=>{if(active&&narrow&&compactWriting)syncBottom()});
  writerSize.observe(write);
  function setWriter(show:boolean){
    if(!active||!narrow)return;
    if(nativeOpen&&show){
      const e=editor();
      if(nativeMenu()||e&&dictating(e))return;
      showNative(false);
    }
    if(voice&&!show){mayResume=false;closeReader(false);return}
    dismissReview();rememberPosition();compactWriting=show;panelOpen=false;
    if(!geometry()){closeReader(false);return}
    if(show)for(const draft of drafts)size(draft.input);
    else pencil.focus({preventScroll:true});
  }
  function showWriter(){
    if(narrow)setWriter(true);
    else if(!panelOpen)setPanel(true);
  }
  let compactFocus:HTMLButtonElement|undefined;
  let splitBounds:{left:number;overlay:number;max:number;viewport:number}|undefined;
  const panelVars=['--td-top','--td-left','--td-right','--td-bg'];
  const inputVars=['--td-input-left','--td-input-bottom','--td-right','--td-bg'];
  function clearVars(node:El|null,props:string[]){
    if(node)for(const prop of props)node.style.removeProperty(prop);
  }
  function geometry(area=main&&layout(main)) {
    if(!area)return false;
    const {left,top,compact,max,width}=area;
    const focus=shadow.activeElement;
    if(!active){widePanelOpen=true;panelOpen=!compact;compactWriting=false}
    else if(narrow!==compact){
      if(compact){
        // A neutral post-send focus is not a request to open a draft.
        compactWriting=focus!==group&&write.contains(focus);
        panelOpen=focus===query;
      }else {
        panelOpen=widePanelOpen||compactWriting||focus===query;
        compactWriting=false;
      }
    }
    const composing=compact&&compactWriting&&!panelOpen;
    const movePassages=passages.isConnected;
    narrow=compact;
    // These reads must precede every inherited CSS variable write.
    // Otherwise the signed-in shell recomputes the entire page after each.
    const column=rightInset&&scroller!.closest('[data-app-shell-pane-frame]')||main!;
    const overlap=rightInset&&!useDoc?Math.max(0,Math.round(column.getBoundingClientRect().right-innerWidth+rightInset)):0;
    const clear='rgba(0, 0, 0, 0)';
    const paper=useDoc?clear:getComputedStyle(main!).backgroundColor;
    const background=paper===clear?getComputedStyle(document.body).backgroundColor:paper;
    // A floating native sidebar may cover the left part of a full-width main.
    const overlay=useDoc?0:Math.max(0,left-Math.round(main!.getBoundingClientRect().left));
    splitBounds=!narrow&&panelOpen?{left,overlay,max,viewport:innerWidth}:undefined;
    // Leave a real gutter for Restore when collapsed. It must not intercept
    // a click on a citation, heading or link at the edge of the answer.
    host.toggleAttribute('data-narrow',compact);
    // Keep geometry out of the application root. Inherited changes
    // there invalidate unrelated navigation, menus and cached threads.
    const inset=left+(narrow?0:panelOpen?width:46);
    for(const node of useDoc?[host,scroller!]:[host]){
      node.style.setProperty('--td-top',top+'px');
      node.style.setProperty('--td-left',left+'px');
      node.style.setProperty('--td-right',rightInset+'px');
      node.style.setProperty('--td-bg',background===clear?'':background);
    }
    scroller!.style.setProperty('--td-space',(overlay+inset-left)+'px');
    scroller!.style.setProperty('--td-gutter',narrow?'0px':'42px');
    scroller!.style.setProperty('--td-clip',overlap+'px');
    if(composer&&nativeOpen){
      composer.style.setProperty('--td-input-left',inset+'px');
      composer.style.setProperty('--td-input-bottom',narrow?'60px':'0px');
      composer.style.setProperty('--td-right',rightInset+'px');
      composer.style.setProperty('--td-bg',background===clear?'':background);
    }
    awaiting.style.left=(left+(!narrow&&panelOpen?width:0)+30)+'px';
    aside.style.width=composing?'auto':width+'px';
    aside.hidden=!panelOpen&&!composing;
    aside.classList.toggle('composing',composing);
    pencil.setAttribute('aria-expanded',String(composing));
    label(pencil,composing?t('关闭编辑区','Close editor'):t('写草稿','Write draft'));
    dismiss.hidden=shade.hidden=!narrow||!panelOpen;
    if(narrow&&panelOpen){
      aside.setAttribute('role','dialog');aside.setAttribute('aria-modal','true');
    }else{
      aside.removeAttribute('role');aside.removeAttribute('aria-modal');
    }
    placeNeed();syncBottom();if(archive.showing)archive.layout();
    pick.setAttribute('aria-expanded',String(panelOpen));
    restore.hidden=narrow||panelOpen;
    handle.hidden=narrow;
    handle.setAttribute('aria-valuemin','254');
    handle.setAttribute('aria-valuemax',String(max));
    handle.setAttribute('aria-valuenow',String(width));
    bar.hidden=!narrow;
    if(movePassages){
      mountPassages();
      if(focus instanceof HTMLButtonElement&&passages.contains(focus)&&narrow!==panelOpen)
        focus.focus({preventScroll:true});
    }
    collapse.hidden=narrow||!panelOpen;
    if(collapse.hidden&&focus===collapse&&!choices.hidden)more.focus({preventScroll:true});
    utility.hidden=false;
    if(active&&narrow&&!panelOpen&&!(composing&&write.contains(focus))&&(aside.contains(focus)||focus===restore)){
      compactFocus=focus instanceof HTMLButtonElement&&nav.contains(focus)?focus:undefined;
      pick.focus({preventScroll:true});
    }
    if(active&&!narrow&&(bar.contains(focus)||focus===dismiss)){
      if(!panelOpen)restore.focus({preventScroll:true});
      else {
        // Resizing can hide a disclosure, and the selected question may be
        // filtered out or off screen. Preserve the list position and answer.
        measureCards();
        const target=compactFocus??rows.get(selected)?.row;
        const rect=target?.getBoundingClientRect(),box=nav.getBoundingClientRect();
        if(rect&&rect.bottom>box.top+12&&rect.top<box.bottom-12)target?.focus({preventScroll:true});
        else if(!search.hidden)query.focus({preventScroll:true});
        else $('.turn',listAnchor()?.card??nav)?.focus({preventScroll:true});
      }
    }
    if(!active||!narrow||panelOpen)compactFocus=undefined;
    if(active&&scroller)restorePosition();
    return true;
  }
  function revealCard(item:Card){
    resumeCard(item.card);measureCards();
    const box=nav.getBoundingClientRect(),card=item.card.getBoundingClientRect();
    if(card.top<box.top+6||card.bottom>box.bottom-6)
      nav.scrollTop+=card.top-box.top-Math.max(6,(box.height-card.height)/2);
    resumeNearby();
  }
  function revealSelected(){
    if(panelOpen)rows.get(selected)?.card.scrollIntoView({block:'nearest'});
  }
  function showQuestions(event:MouseEvent){
    setPanel(true);
    if(event.isTrusted)prepareRail();
  }
  function setPanel(show:boolean){
    if(!active)return;
    rememberPosition();
    if(voice&&(!show||narrow)){mayResume=false;closeReader(false);return}
    dismissReview();if(!narrow)widePanelOpen=show;
    panelOpen=show;
    if(!geometry()){closeReader(false);return}
    if(show) {
      measureCards();
      if(archive.showing)archive.revealChosen();
      else revealSelected();
      updateUnread();
      const current=archive.showing?$<HTMLButtonElement>('button[aria-current=true]',nav):rows.get(selected)?.row;
      if(!search.hidden)query.focus({preventScroll:true});
      else current?.focus({preventScroll:true});
      for(const d of drafts)size(d.input);
    } else if(narrow)pick.focus({preventScroll:true});
    else restore.focus({preventScroll:true});
  }
  // On a long thread, changing the line count of earlier questions can move
  // the current card by several screens. Anchor the question being browsed,
  // even when the user has deliberately scrolled away from the selected one.
  function listAnchor(){
    if(!panelOpen||nav.scrollTop<1)return;
    const box=nav.getBoundingClientRect();
    const card=rows.get(selected)?.card,rect=card?.getBoundingClientRect();
    if(card&&rect&&rect.top>=box.top&&rect.top<box.bottom-22)return {card,y:rect.top-box.top};
    for(const dy of [8,24]){
      // Short right-aligned bubbles can end before the midpoint of the rail.
      const hit=shadow.elementFromPoint(box.right-34,box.top+dy)?.closest<El>('.card');
      if(hit)return {card:hit,y:hit.getBoundingClientRect().top-box.top};
    }
  }
  // A surface can disappear for a frame while typing. Only the very same
  // field may regain focus, and only before any intervening user action.
  let suspendedInput:HTMLTextAreaElement|undefined;
  // Detaching a body clears shadow.activeElement before the observer runs.
  // Retain only the field that had focus across that exact detachment.
  let lastField:HTMLTextAreaElement|undefined;
  shadow.addEventListener('focusin',event=>{
    lastField=event.target instanceof HTMLTextAreaElement?event.target:undefined;
  });
  shadow.addEventListener('focusout',event=>{
    queueMicrotask(()=>{
      if(host.isConnected&&lastField===event.target&&shadow.activeElement!==lastField)lastField=undefined;
    });
  });
  const cancelResumeFocus=()=>{
    suspendedInput=undefined;
    if(!host.isConnected||document.activeElement!==host)lastField=undefined;
  };
  for(const event of ['pointerdown','focusin','keydown'])
    document.addEventListener(event,cancelResumeFocus,{...listen,capture:true});
  function suspendReader(detached?:HTMLTextAreaElement){
    if(active){
      mayResume=!pending&&!voice&&!nativeOpen;
      const focused=shadow.activeElement??detached;
      suspendedInput=mayResume?drafts.find(d=>d.input===focused)?.input:undefined;
    }
    closeReader(false);
  }
  function reflowColumns(drag=false){
    const bounds=splitBounds;
    const anchor=listAnchor();
    // The divider changes only the two column widths. Keep the offset on
    // the scroll container (a non-inherited property), so every pointer
    // move need not restyle the full history or remeasure the native page.
    if(drag&&active&&panelOpen&&!narrow&&scroller?.isConnected&&bounds&&bounds.viewport===innerWidth){
      const width=Math.round(Math.min(bounds.max,customWidth));
      if(handle.getAttribute('aria-valuenow')===String(width))return;
      scroller.style.setProperty('--td-space',bounds.overlay+width+'px');
      if(nativeOpen)composer?.style.setProperty('--td-input-left',bounds.left+width+'px');
      aside.style.width=width+'px';
      awaiting.style.left=bounds.left+width+30+'px';
      handle.setAttribute('aria-valuenow',String(width));
      restorePosition();
    }else if(!geometry()){suspendReader();return}
    measureCards(drag);
    for(const d of drafts)size(d.input);
    const focused=drafts.find(d=>d.input===shadow.activeElement);
    if(focused)focusDraft(focused);
    if(anchor&&panelOpen){
      const rect=anchor.card.getBoundingClientRect();
      nav.scrollTop+=rect.top-nav.getBoundingClientRect().top-Math.max(anchor.y,22-rect.height);
    }
    updateUnread();
  }
  function resizeReader(){
    if(host.hasAttribute('data-covered')||navigationActive()){schedule();return}
    // On a resize the old pane width can briefly leave no room.
    // Measure the current dock before deciding whether to relinquish the page.
    if(active&&workPanel) {
      const now=workspaceEdge();
      if(now<0){mayResume=true;closeReader(false)}
      else {rightInset=now;host.style.setProperty('--td-right',now+'px')}
    }
    if(active){
      // Resize can arrive before the pending scroll event. Capture a fresh
      // interior position before geometry restores the old paragraph. At the
      // edges, keep the existing protections for a clamped or remounted host.
      if(scroller&&scroller.scrollTop!==appliedScroll&&scroller.scrollTop>0&&
         scroller.scrollTop<scroller.scrollHeight-scroller.clientHeight)rememberPosition();
      reflowColumns();
    }
    schedule();
  }
  // The reader may resume once per visit. A temporary fallback or a native
  // edit must not start a loop in which both composers fight over focus.
  let preferSplit=false, viewReady=false, mayResume=true, viewRevision=0;
  // A preference or bookmark read must never hold the entire native entry hostage.
  async function readMetadata<T>(request:Promise<T>|undefined,limit=350){
    let timer=0;
    try{
      return await Promise.race([request,new Promise<undefined>(resolve=>{
        timer=window.setTimeout(()=>resolve(undefined),limit);
      })]);
    }finally{clearTimeout(timer)}
  }
  function metadataReady(){
    // A confirmed automatic reopen can start the local read in this task.
    // The normal refresh still checks the current route, selection and writer.
    if(!active&&mayResume&&preferSplit&&viewReady&&!identifying&&!document.hidden&&!disposed){
      queueMicrotask(()=>{
        if(disposed)return;
        cancelAnimationFrame(refreshFrame);refresh();
      });
    }else schedule();
  }
  async function view(split?:boolean){
    const revision=++viewRevision;
    if(split!==undefined)preferSplit=split;
    try{
      const request=runtime?.sendMessage({op:'view',split});
      const saved=await readMetadata(request);
      if(revision===viewRevision&&typeof saved==='boolean')preferSplit=saved;
      else if(split===undefined&&saved===undefined&&request){
        // The deadline frees the entry, not the preference. A late read can
        // still restore split view unless the user chose another view.
        void request.then(value=>{
          if(revision!==viewRevision||disposed||typeof value!=='boolean')return;
          preferSplit=value;
          if(!active&&mayResume&&value)metadataReady();
        }).catch(()=>{});
      }
    }catch{/* Continue in this tab when the browser storage is unavailable. */}
    if(revision===viewRevision&&!disposed){viewReady=true;metadataReady()}
  }
  // Read only explicit account markers, never display names, message text,
  // cookies or session credentials. An unidentifiable account is page-only.
  // Losing a marker is never evidence of a conversion. Only an explicit
  // ordinary state on this page can end its provisional private mode.
  const temporaryPaths=new Set<string>();
  function identity(path:string){
    if(!path)return '';
    const owner=ownerIdentity(path);
    const mode=new URLSearchParams(location.search).get('temporary-chat');
    if(mode==='true'||currentElement('main[data-temporary-chat="true"],form[data-temporary-chat="true"]')){
      temporaryPaths.add(path);
    }else if(owner&&temporaryPaths.has(path)&&(mode==='false'||
      currentElement('main[data-temporary-chat="false"],form[data-temporary-chat="false"]'))){
      temporaryPaths.delete(path);
    }
    if(owner==='conflict')return owner;
    return owner&&temporaryPaths.has(path)?'temporary:'+owner:owner;
  }
  function ownerIdentity(path:string){
    if(path.startsWith('/uc/')||currentElement('form[data-logged-out]:not([data-logged-out="false"])'))return 'guest';
    const marker=currentElement('[data-testid="accounts-profile-button"],[data-testid="profile-button"],#accounts-profile-button');
    const users=[html.dataset.themeUserId,marker?.dataset.userId,marker?.querySelector<El>('[data-user-id]')?.dataset.userId,
      $('meta[name="user-id"]')?.getAttribute('content'),html.dataset.userId,document.body?.dataset.userId].filter(Boolean);
    const workspaces=[html.dataset.themeAccountId,marker?.dataset.workspaceId,html.dataset.workspaceId,document.body?.dataset.workspaceId].filter(Boolean);
    if(new Set(users).size>1||new Set(workspaces).size>1)return 'conflict';
    const uid=users[0],workspace=workspaces[0]||'';
    if(!uid&&active&&account==='guest'&&key===path&&main===conversation()&&!editor())return 'guest';
    if(!uid||!/^[-\w]{6,128}$/.test(uid))return '';
    return JSON.stringify([uid,workspace]);
  }
  let account='',scope:string|undefined;
  const recoverable=()=>account==='guest'||!!scope;
  let readingIntent=0;
  for(const event of ['pointerdown','keydown','wheel','touchstart']){
    document.addEventListener(event,e=>{
      if(!e.isTrusted)return;
      const keyScroll=event==='keydown'&&['Home','End','ArrowDown','ArrowUp','PageDown','PageUp',' '].includes((e as KeyboardEvent).key);
      if(!active&&!pendingTarget&&!resuming){
        if(followOriginal&&(event==='wheel'||event==='touchstart'||keyScroll||event==='pointerdown')&&
           !e.composedPath().includes(host)&&(keyScroll||e.target instanceof Element&&e.target.closest('main')))originalGesture=true;
        return;
      }
      if(event==='wheel'&&e.timeStamp<inputBoundary)return;
      inputBoundary=Math.max(inputBoundary,e.timeStamp);
      const path=e.composedPath(),rail=path.includes(nav);
      if(active&&continuous()){
        if(event==='wheel')readerScroll=path.includes(scroller!)&&!(e as WheelEvent).ctrlKey&&!!(e as WheelEvent).deltaY;
        else if(event==='keydown')readerScroll=!path.includes(host)&&keyScroll;
        else readerScroll=path.includes(scroller!)&&(event==='touchstart'||e.target===scroller);
      }
      if(event==='pointerdown')cancelHistoryIntent();
      if(!rail||(!earlier&&!tailProbe)||event==='pointerdown')viewportRepair?.();
      if(earlier&&!rail&&scroller&&path.includes(scroller)&&
         (event!=='wheel'||!continuous()||scroller.scrollTop>0||(e as WheelEvent).deltaY>0))
        earlier.line=undefined;
      if(active)readingIntent++;
      if(!path.some(n=>n instanceof HTMLTextAreaElement&&drafts.some(d=>n===d.input))){
        pendingTarget=undefined;publishReading();
      }
      if(event==='wheel'&&!rail)wheelIntent(e as WheelEvent);
    },{...listen,capture:true,passive:true});
  }
  // Resolve the scroll owner once. A delayed wheel still moves the
  // rail exactly once, but cannot reopen a pagination gesture cancelled
  // by a later press, restart a retry, or override a new reading intent.
  function wheelIntent(event:WheelEvent){
    const stale=event.timeStamp<inputBoundary;
    if(event.ctrlKey||event.shiftKey||event.metaKey||event.altKey||Math.abs(event.deltaX)>=Math.abs(event.deltaY)){
      if(!stale&&(event.deltaX||event.deltaY))cancelHistoryIntent();
      return;
    }
    const region=historyRegion(event);
    if(!stale){
      if(region)upward(region,event.deltaY*(event.deltaMode===1?18:event.deltaMode===2?region.clientHeight:1),
        event.deltaMode===WheelEvent.DOM_DELTA_PIXEL,event.timeStamp);
      else if(event.deltaY)cancelHistoryIntent();
    }
    return region;
  }
  document.addEventListener('touchstart',event=>{touchY=event.touches[0]?.clientY??0},{...listen,capture:true,passive:true});
  document.addEventListener('touchmove',event=>{
    if(event.touches.length!==1){if(event.isTrusted)cancelHistoryIntent();return}
    const y=event.touches[0].clientY,region=historyRegion(event);
    if(region)upward(region,touchY-y);
    else if(event.isTrusted&&touchY!==y)cancelHistoryIntent();
    touchY=y;
  },{...listen,capture:true,passive:true});
  document.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['Home','PageUp','ArrowUp','End','PageDown','ArrowDown'].includes(event.key)){
      if(event.isTrusted)cancelHistoryIntent();
      return;
    }
    const region=historyRegion(event);
    const direction=['Home','PageUp','ArrowUp'].includes(event.key)?-1:1;
    if(region)upward(region,direction*(event.key.startsWith('Page')?region.clientHeight:event.key.startsWith('Arrow')?40:region.scrollHeight));
    else if(event.isTrusted)cancelHistoryIntent();
  },{...listen,capture:true});
  document.addEventListener('scroll',event=>{
    if(!active||!continuous()||event.target!==scroller||!scroller||viewportRepair)return;
    historyOffset.set(scroller,scroller.scrollTop);
    if(scroller.scrollTop<=readerLead&&performance.now()<readerIntent){
      readerIntent=0;rememberPosition();requestEarlier(scroller.scrollTop===0?'natural':'answer');
    }
  },{...listen,capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelHistoryIntent()},listen);
  async function identify(user:string,path:string,epoch:number){
    if(!user.startsWith('['))return;
    try{
      const bytes=new TextEncoder().encode(JSON.stringify([user,path]));
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      if(disposed||epoch!==scopeEpoch||account!==user||path!==key)return;
      scope=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
      if(privateTab)return;
      scopeKeys.set(scope,path);
      const ownerBytes=new TextEncoder().encode(user);
      void crypto.subtle.digest('SHA-256',ownerBytes).then(hash=>{
        if(disposed||epoch!==scopeEpoch||key!==route()||identity(key)!==account)return;
        activityOwner=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
        activityNonce=crypto.randomUUID();scanActivity(true);
      }).catch(()=>{});
      const intent=readingIntent;
      const request=runtime?.sendMessage({op:'context',scope,key:path,preview:true}) as Promise<RecoveryContext>|undefined;
      const records=await readMetadata(request);
      if(epoch!==scopeEpoch||disposed)return;
      if(records?.slot||records?.token)useContext(records);
      else if(request){
        // The short wait gates the automatic opening only. A late reply
        // can still supply its lease, without undoing a later user choice.
        lateContext=request.then(data=>{
          if(disposed||epoch!==scopeEpoch||key!==route()||identity(key)!==account||!(data?.slot||data?.token)||draftSlot)return;
          // The late preview also needs the requested pair in its first
          // index read, before draft recovery can occupy the writer queue.
          useContext(data,false);
          if(!active)return;
          for(const d of drafts)describeRetention(d.input,d.pageOnly);
          const last=startLatest?undefined:bookmarks[0];
          const resume=last&&intent===readingIntent&&!location.hash&&!new URLSearchParams(location.search).has('message_id')
            &&turns.find(t=>t.promptId===last[0]&&version(t)===last[1]);
          if(resume){
            // Opening while metadata was pending created a provisional
            // viewport. Do not flush that default over the restored place.
            clearTimeout(placeTimer);placeTimer=0;
            const initial=turns.find(t=>t.id===selected);
            if(initial)for(const q of initial.shared??[initial])positions.delete(q.id);
            rememberFor(resume,bookmarkPlace(resume,last));
            choose(resume.id,false);revealSelected();
          }
          if(!resume&&last&&intent===readingIntent&&!linkedId()&&!pendingTarget&&turns[0]?.virtualized&&
             !turns.some(t=>t.promptId===last[0])){
            clearTimeout(placeTimer);placeTimer=0;
            pendingTarget={bookmark:last};awaitReading();
            startPrefix();
          }
          archive.refresh(turns,busy);
          renderTurns();if(!resume)saveLater();
        }).catch(()=>{});
      }
    }finally{
      if(epoch===scopeEpoch){identifying=false;metadataReady()}
    }
  }
  let scopeEpoch=0,identifying=false;

  // The split shell belongs to the conversation, not to a particular native
  // scroll element. Attach the viewport once and transfer it on a coherent
  // remount; only a real loss of the conversation relinquishes the shell.
  function bindViewport(){
    scroller!.addEventListener('scroll',rememberPosition,{passive:true});
    scroller!.addEventListener('scrollend',finishReading,{passive:true});
  }
  function unbindViewport(){
    nativeSlots.clear();
    scroller?.removeEventListener('scroll',rememberPosition);
    scroller?.removeEventListener('scrollend',finishReading);
  }
  function rebindViewport(root:El,e:El|null,next:Turn[]){
    if(!main||!scroller||pending||voice||nativeOpen||resuming||viewportRepair||!next.length||
       e&&(populated(e)||hasAttachments(e)||nativeQuote(e)))return false;
    const current=turns.find(turn=>turn.id===selected);
    // A reused container or an unrelated branch is not the same reading.
    // Require the visible pair itself, not an array index or the first row.
    const same=current&&next.find(turn=>!turn.ambiguous&&!current.ambiguous&&
      (turn.user===current.user||!!current.promptId&&turn.promptId===current.promptId)&&
      turn.question===current.question&&turn.replyId===current.replyId&&
      (!!current.replyId||turn.answers.every((answer,i)=>current.answers[i]===answer)));
    const area=same&&layout(root);
    if(!same||!area||lostTail&&!next.some(turn=>turn.promptId===lostTail&&!turn.ambiguous)&&!middleRange(next,true))return false;
    const native=findScroll(next[0].user),box=native&&native!==root?native:root;
    unbindViewport();
    tag(main,useDoc?'document':'classic',false);tagged.delete(main);
    tag(scroller,'scroll',false);tagged.delete(scroller);
    clearVars(scroller,['--td-space','--td-clip','--td-bottom','--td-gutter']);
    if(useDoc)clearVars(scroller,panelVars);
    main=root;scroller=box;useDoc=box===root;
    savedX=Math.max(0,Math.round(root.getBoundingClientRect().left));
    if(archiveBox){archiveBox.removeAttribute('data-td-archive');archiveBox=box;box.setAttribute('data-td-archive','')}
    // Preserve the reading intention, focus, draft nodes and rail. The
    // normal reconciliation below binds the new native pair before paint.
    if(same.id!==selected){const place=positions.get(selected);if(place)rememberFor(same,place);selected=same.id}
    geometry(area);
    const mode=useDoc?'document':'classic';
    if(html.dataset.tdActive!==mode)html.dataset.tdActive=mode;
    tag(main,mode);tag(scroller,'scroll');bindViewport();trackSidebar(area);
    return true;
  }

  // Opening the same untouched page should not quantize a text anchor
  // again. Only re-sample after the native reading position has moved.
  let followOriginal=false,originalGesture=false,originalOffset=0,originalWindow=0;
  function open(automatic?:{root:El;snapshot:Turn[]}){
    if(active||disposed||!readerAvailable())return;
    const e=editor();
    main=conversation();
    if(!main||e&&dictating(e)||!account||identity(key)!==account||!bindReading(main,e,key)){entry.hidden=true;return}
    // Only the synchronous automatic path has just read this same native root.
    // A manual open or a replaced transcript always needs a fresh scan.
    const next=automatic?.root===main?automatic.snapshot:collect(main);
    if(!next.length) {
      entry.hidden=true;
      return;
    }
    if(!lostTail&&shiftedHistory(next))lostTail=turns.at(-1)?.promptId;
    const prior=automatic&&lostTail?turns.find(t=>t.id===selected):undefined;
    const movedTurn=prior?.promptId&&prior.replyId&&middleRange(next,true)?
      next.find(t=>t.promptId===prior.promptId&&t.replyId===prior.replyId&&t.question===prior.question):undefined;
    // Automatic restoration needs the same answer. A deliberate open can
    // read the current verified range, with delivery still gated by lostTail.
    if(automatic&&lostTail&&!movedTurn){mayResume=true;return}
    const priorPlace=movedTurn&&positions.get(selected);
    reconcile(next);
    applyLayout(defaults);
    replaceTurns(next);
    if(movedTurn){
      selected=movedTurn.id;
      if(priorPlace)rememberFor(movedTurn,priorPlace);
    }
    const oldScroll=findScroll(turns[0].user);
    useDoc=!oldScroll || oldScroll===main;
    scroller=useDoc?main:oldScroll;
    if(!scroller){entry.hidden=true;return}
    savedX=Math.max(0,Math.round(main.getBoundingClientRect().left));
    originalDocY=window.scrollY;
    beforeScroll=scroller.scrollTop;
    beforeLeft=scroller.scrollLeft;
    const moved=followOriginal&&(!continuous()||!turns[0]?.virtualized||originalGesture)&&
      (Math.abs(beforeScroll-originalOffset)>1||Math.abs(window.scrollY-originalWindow)>1);
    const direct=linkedId();
    const explicit=direct&&linkedTurn(direct);
    const last=startLatest?undefined:bookmarks[0];
    const resumed=!direct&&!selected&&last&&turns.find(t=>t.promptId===last[0]&&version(t)===last[1]);
    if(resumed)rememberFor(resumed,bookmarkPlace(resumed,last));
    // A partial native window can start several questions after the
    // saved reply. Its provisional selection must never become a new read.
    const omitted=!direct&&!selected&&!pendingTarget&&last&&!resumed&&turns[0].virtualized&&
      !turns.some(t=>t.promptId===last[0]);
    const selectedBefore=explicit||resumed||(!moved&&turns.find(turn=>turn.id===selected))||(!direct&&!selected&&startLatest&&turns.at(-1));
    const area=layout(main);
    if(!area){entry.hidden=true;return}
    const viewport=oldScroll?.getBoundingClientRect()??
      new DOMRect(savedX,area.top,innerWidth-savedX,innerHeight);
    const visibleStart=Math.max(0,viewport.top,area.top);
    const initial=selectedBefore || turns.find(turn=>[turn.user,...turn.answers].some(el=>{
      const b=el.getBoundingClientRect();
      return b.bottom>visibleStart+12&&b.top<Math.min(viewport.bottom,innerHeight);
    })) || turns.at(-1)!;
    if(!selectedBefore) {
      const first=initial.answers[0];
      if(first){
        const y=Math.max(0,visibleStart-first.getBoundingClientRect().top);
        const anchor=y>0?textAnchor(viewport,node=>initial.answers.some(answer=>answer.contains(node))):undefined;
        rememberFor(initial,{y,left:beforeLeft,anchor});
      }
    }
    // Sample the untouched page and the old reading line before mounting
    // either column. The next layout can already include the active state.
    if(!geometry(area)){entry.hidden=true;return}
    active=true;followOriginal=false;mayResume=false;browsingHistory=!!lostTail;
    probedViewport=undefined;
    if(below(turns))schedule();
    if(!automatic)void view(true);
    trackSidebar(area);
    html.dataset.tdActive=useDoc?'document':'classic';
    paintReading();
    tag(main,useDoc?'document':'classic');tag(scroller,'scroll');
    composer=e?nativeContainer(e):null;
    if(composer)tag(composer,'form');
    entry.hidden=true;sendNotice.textContent='';
    busy=streaming();syncWaiting();watchReply();
    if(writerAudience==='pending')beginAudience();
    // For a missing bookmark, let the verified read-only preview request
    // its index before the writer claims a draft group on the same queue.
    if(omitted){
      pendingTarget={bookmark:last};
      archive.refresh(turns,busy);
    }
    syncAudience();void inspectPrevious();
    for(const d of drafts)size(d.input);
    selected='';
    const deferred=pendingTarget;
    choose(initial.id,!omitted&&(!automatic||!resumed));
    if(omitted){pendingTarget=deferred;awaitReading()}
    else if(direct&&!explicit)pendingTarget={link:direct};
    else if(automatic&&!explicit)pendingTarget=deferred;
    resolveTarget();
    if(!automatic){
      if(narrow)pick.focus({preventScroll:true});
      else rows.get(selected)?.row.focus({preventScroll:true});
    }
    bindViewport();
    if(scroller.scrollTop>0&&!omitted&&!(automatic&&resumed)){
      appliedScroll=-1;rememberPosition();
      if(selectedBefore)keepLine(scroller.scrollHeight);
    }
    revealSelected();
    updateControls();
    syncNative();
    if(omitted)startPrefix();
    else archive.refresh(turns,busy);
    if(!omitted&&!direct&&main.hasAttribute('data-app-shell-main-surface'))prepareRail();
  }
  // Print the verified native message nodes in place. Never copy the whole
  // page or the shadow tree, even briefly, into a printable document.
  const paper=new Set<El>();
  function endPrint(){
    for(const node of paper)node.removeAttribute('data-td-paper');
    paper.clear();
  }
  function preparePrint(){
    endPrint();
    if(archive.showing)return;
    if(!active||!main||!main.isConnected||route()!==key||identity(key)!==account)return;
    const view=turns.find(t=>t.id===selected);
    const live=collect(main),current=live.find(t=>t.id===selected);
    if(!view||!current||view.ambiguous||current.ambiguous||current.replyId!==view.replyId||
       !current.assistant||current.assistant!==view.assistant||responseOf(current)!=='ready'||
       current.answers===live.at(-1)?.answers&&streaming(current))return;
    const expected=view.shared??[view],inputs=current.shared??[current];
    if(current.shared&&(!sharedLabel?.isConnected||sharedLabel!==current.answers[0]||!sharedLabel.dataset.tdShared))return;
    if(inputs.length!==expected.length||inputs.some((x,i)=>x.user!==expected[i].user||
       x.promptId!==expected[i].promptId||x.question!==expected[i].question||
       x.user.closest(inactive)||live.indexOf(x)!==turns.indexOf(expected[i])))return;
    const questions=inputs.map(x=>all('[data-user-message-bubble],[data-user-message-copy],[data-message-author-role="user"]',x.user)
      .find(el=>!el.closest(inactive))??x.user);
    const answers=current.segments??[current.assistant];
    if(answers.length!==(view.segments?.length??1)||answers.some((body,i)=>body!==(view.segments?.[i]??view.assistant)))return;
    const nodes=[...questions,...answers];
    if(nodes.some(n=>!n.isConnected||n.closest(inactive)||$('form,textarea,input,[contenteditable="true"],'+selector,n)))return;
    for(const node of nodes){
      paper.add(node);node.dataset.tdPaper=questions.includes(node)?'question':'answer';
    }
  }
  window.addEventListener('beforeprint',preparePrint,listen);
  window.addEventListener('afterprint',endPrint,listen);

  function closeReader(explicitReturn:boolean) {
    if(archive.showing&&placeTimer)storePlace();
    archive.reset();press=keyPress=undefined;nav.classList.remove('held');wheel=undefined;
    stopResize?.();
    lastUp=0;lastRetry=-Infinity;retryControl=false;
    opening=undefined;endEarlier();cancelHistoryIntent();historyLatency=110;offscreen=tailProbe=undefined;browsingHistory=false;
    viewportRepair?.();publishReading();
    if(explicitReturn)pendingTarget=undefined;
    editedSize.disconnect();revealEdit=undefined;
    unpinMic();releaseVoice();
    if(pin)unpin(pin.target);
    if(!active)return;
    composerSize.disconnect();nativeOpen=false;
    endPrint();sharedLabel=undefined;clearQuoteChoice();
    forgetPrevious();dismissReview();pauseFollow();flushReading();
    if(pending&&receipt&&main)reconcile(collect(main));
    // The receipt can be gone after a conflicting echo. Wake the original
    // sender anyway so its finally block can check actual generation now.
    wakeSubmission?.();
    unbindViewport();
    appliedScroll=-1;settling=undefined;readerScroll=false;
    followOriginal=explicitReturn;originalGesture=false;
    for(const card of deferredCards)resumeCard(card);
    active=false;nativeSlots.clear();streamObserver.disconnect();answerSize.disconnect();sidebarSize.disconnect();
    watchedSidebar?.removeAttribute('data-td-edge');watchedSidebar=null;
    clearTimeout(answerTimer);waitingForAnswer=false;waitingId='';awaiting.hidden=true;
    delete html.dataset.tdActive;delete html.dataset.tdContinuous;delete html.dataset.tdWide;html.style.removeProperty('--td-zoom');
    for(const el of tagged) for(const name of ['document','classic','scroll','form','native','hidden','answer','shared'])el.removeAttribute('data-td-'+name);
    tagged.clear();
    for(const name of ['document','classic','scroll','form','native','hidden','answer','shared','resuming','paper','archive','slot','room','room-origin','prefix']){
      const attr='data-td-'+name;
      for(const el of all('['+attr+']'))el.removeAttribute(attr);
    }
    clearVars(scroller,['--td-space','--td-clip','--td-bottom','--td-gutter']);
    if(useDoc)clearVars(scroller,panelVars);
    clearVars(composer,inputVars);
    clearVars(host,panelVars);
    aside.hidden=utility.hidden=bar.hidden=shade.hidden=restore.hidden=true;
    menu(false);clearPassages();leftReply=undefined;resetSearch();entry.hidden=false;
    if(scroller?.isConnected && route()===key) {
      scroller.scrollLeft=beforeLeft;
      scroller.scrollTop=beforeScroll;
      if(useDoc)window.scrollTo({top:originalDocY,behavior:'instant'});
      // Explicitly returning should reveal the passage being read. A safety
      // fallback or opening the original composer keeps the site's position.
      const current=explicitReturn&&turns.find(turn=>turn.id===selected);
      if(current&&current.user.isConnected){
        const place=positions.get(selected), anchor=place?.anchor;
        const line=anchor&&lineTop(anchor);
        const scroll=useDoc&&getComputedStyle(scroller).overflowY==='visible'?window:scroller;
        const top=scroll===window?60:scroller.getBoundingClientRect().top;
        const target=anchor&&line!==undefined?line-anchor.dy:
          place?.y&&current.answers.length?current.answers[0].getBoundingClientRect().top+place.y:
          current.user.getBoundingClientRect().top-8;
        scroll.scrollBy({top:target-top,behavior:'instant'});
        originalOffset=scroller.scrollTop;originalWindow=window.scrollY;
      }
    }
    if(explicitReturn){
      mayResume=false;
      void view(false);
      if(!navigationActive()&&!openModal())entry.focus({preventScroll:true});
    }
    // Keep the editors alive for undo and re-entry, off the page tree.
    endContinuation();composerBlocked=false;uploadOwner=undefined;
    cancelText?.();cancelText=undefined;abortUpload=undefined;stagedUpload=undefined;cancelUpload.remove();
    scopeNotice.remove();write.remove();
    main=scroller=composer=null;
    if(pending&&route()===key)reportSend(needsReview(pending)?unconfirmed:
      ['尚未发送，草稿已保留。请查看原输入框。','Not sent. Draft kept. Check the original composer.']);
    clearTimeout(noticeTimer);status.textContent='';
    pending=null;
  }
  // Refresh only our own copy. Recreating the controls would discard text
  // selections, IME composition, scroll positions and pending undo actions.
  function refreshLanguage(){
    zh=chinese();group.setAttribute('aria-label',t('草稿','Drafts'));
    for(const b of new Set([entry,add,stop,prevPassage,nextPassage,...shadow.querySelectorAll('button')])){
      const words=titles.get(b);
      if(!words)continue;
      const name=t(...words);
      label(b,name);
      if(choices.contains(b))b.lastChild!.nodeValue=name;
    }
    entry.removeAttribute('title');
    aside.setAttribute('aria-label',t('本次对话','Current conversation'));
    nav.setAttribute('aria-label',t('本次对话的问题','Questions in this conversation'));
    handle.title=t('拖动调整宽度，双击复原','Drag to resize, double click to reset');
    handle.setAttribute('aria-label',handle.title);
    addText.textContent=t('新草稿','New draft');
    query.placeholder=t('查找问题和回答','Find questions and answers');
    query.setAttribute('aria-label',query.placeholder);
    empty.textContent=t('已加载内容中未找到','Not found in loaded messages');
    older.textContent=retryControl?t('重试加载更早的问题','Retry loading earlier questions'):t('加载更早的问题','Load earlier questions');
    describeUndo();
    retryRead.textContent=t('重新读取此前草稿','Retry loading drafts');
    if(sendNotice.textContent)sendNotice.textContent=t(...noticeCopy);
    if(status.firstChild&&statusCopy){
      status.firstChild.nodeValue=t(...statusCopy);
      if(deliveryReview)deliveryReview.button.textContent=t(...deliveryReview.label);
    }
    for(const d of [...drafts,...removed.map(item=>item.draft)]){
      const {input,row,quote,source,filesMissing}=d;
      showStorage(d,!!$('.draft-state.failed',row));
      if(!row.isConnected)for(const b of row.querySelectorAll('button')){
        const words=titles.get(b);
        if(words)label(b,t(...words));
      }
      const missing=$('.quote span',row);
      if(missing&&!quote){
        const activeRepair=repairing?.row===row;
        if(!source)missing.textContent=missing.title=activeRepair?t('请在回答中重新引用','Quote the passage in its reply'):missingQuote();
        const repair=$('.repair',row);
        if(repair)repair.textContent=activeRepair?t('取消','Cancel'):t('重选','Reselect');
      }
      for(const el of all('.draft-file small',row)){
        const words=fileLabels.get(el);if(words)el.textContent=t(...words);
      }
      const lost=$('.draft-file.missing span',row);
      if(lost)lost.textContent=lost.title=missingFiles(filesMissing??0);
      const choice=$('.quote-choice',row);
      if(choice){
        $('.replace',choice)!.textContent=t('替换引用','Replace');
        $('.cancel',choice)!.textContent=t('取消','Cancel');
      }
      input.placeholder=t('继续提问…','Ask a follow-up…');
    }
    for(const {card,expand} of rows.values()){
      expand.firstChild!.nodeValue=card.classList.contains('full')?t('收起','Less'):t('展开','More');
    }
    if(active&&narrow&&compactWriting)label(pencil,t('收起草稿','Hide drafts'));
    if(active){updateReadingState();renderTurns();updateControls();updateUnread(true);measureCards()}
  }
  let viewportRepair:((()=>void)&{sync?:()=>void})|undefined,refreshDuringRepair=false;
  let attemptedTail:string|undefined,lostTail:string|undefined;
  let probedViewport:{width:number;height:number}|undefined;
  function requestBoundary(next:Turn[],edge:'start'|'end'='end',gesture=false,delivered?:()=>void){
    if(nativeOpen||voice||!scroller||document.hidden||window.getSelection()?.isCollapsed===false)return;
    const current=next.find(x=>x.id===selected);
    const page=gesture&&edge==='start'&&earlier?.motion?.region===nav?earlier:undefined;
    let reached=false;
    refreshDuringRepair=false;
    const prefix=page&&nativeRange()&&scroller.scrollTop>0?next[0]?.user.closest<El>('[data-virtualized-turn]'):undefined;
    const moved=page&&!prefix&&scroller.scrollTop>0;
    if(current||offscreen&&gesture)viewportRepair=TurndeckReading.recoverViewport(current,scroller,()=>{
      viewportRepair=undefined;
      // The site can restore its offset before receiving the boundary
      // scroll. A probe it never saw must not lock the next real gesture.
      if(moved&&!reached&&earlier===page)idleEarlier();
      // A rail probe only borrowed the offset. Its own restoration is
      // not a transcript update. Replay a refresh that had to stop for
      // the repair, including a page mounted inside the scroll handler.
      if(prefix||!gesture&&edge==='end')settleViewport();
      else if(!page||!reached||refreshDuringRepair||earlier!==page||page.motion!==historyMotion||
         page.touched||busy||pending||resuming||document.hidden)schedule();
    },edge,continuous(),gesture,()=>{reached=true;delivered?.()},prefix);
  }
  // Require a continuous overlap of stable native identities. Neither the
  // number of elements nor a repeated question identifies a moving window.
  function overlappingRange(next:Turn[]){
    if(!next.length||!turns.length)return false;
    let i=turns.findIndex(t=>t.promptId===next[0].promptId),j=0;
    if(i<0){i=0;j=next.findIndex(t=>t.promptId===turns[0].promptId)}
    if(j<0)return false;
    for(;i<turns.length&&j<next.length;i++,j++){
      const a=turns[i],b=next[j];
      if(!a.virtualized||!b.virtualized||!a.promptId||a.promptId!==b.promptId||a.replyId!==b.replyId||
         a.question!==b.question||a.ambiguous||b.ambiguous||a.shared||b.shared)return false;
    }
    return true;
  }
  // The signed-in shell declares a hidden suffix, including on the first
  // opened frame. A visible historic prompt is never proof of the live tail.
  function below(snapshot:Turn[]){
    return !!snapshot.at(-1)?.user.closest('[data-virtualized-turns-below=true]');
  }
  // Following a message link or traversing session history can replace both
  // ends of the mounted range without a scroll gesture. Only accept an exact
  // interior slice of the previous native messages, never matching by index,
  // a recycled wrapper or the URL alone.
  function middleRange(next:Turn[],remount=false){
    const first=next[0],tail=turns.at(-1);
    if(!first?.virtualized||!first.promptId||!tail?.promptId||tail.ambiguous||tail.shared)return false;
    // A replacement scroll host may remount exactly the already verified
    // middle. Never relax the bounds for an ordinary missing suffix.
    const margin=remount&&lostTail&&lostTail!==tail.promptId?0:1;
    if(next.length+2*margin>turns.length)return false;
    const start=turns.findIndex(t=>t.promptId===first.promptId);
    return start>=margin&&start+next.length<=turns.length-margin&&next.every(t=>!!t.replyId)&&overlappingRange(next);
  }
  // A sliding window can have exactly the same size as its predecessor.
  // A detached suffix does not identify the current delivery destination.
  function shiftedHistory(next:Turn[],middle=middleRange(next)){
    const first=turns[0],last=turns.at(-1);
    if(middle)return true;
    if(!first?.promptId||!last?.promptId||!next.length||!(first.virtualized||earlier)||
       next.at(-1)?.promptId===last.promptId||next.some(t=>t.promptId===last.promptId))return false;
    // Missing replies and cloned wrappers can only weaken the evidence
    // for sending. A formerly interior prompt cannot become the delivery
    // destination just because the site remounted it as the last row.
    const end=next.at(-1)!;
    if(last.virtualized&&end.promptId&&turns.some(t=>t.promptId===end.promptId))return true;
    return first.promptId!==next[0].promptId&&
      (!!earlier||next.some((t,i)=>i>0&&t.promptId===first.promptId));
  }
  function isEvictedTail(next:Turn[]){
    const last=turns.at(-1);
    return next.length>0&&next.length<turns.length&&!!last?.promptId&&(!!last.replyId||below(next))&&
      !last.user.isConnected&&last.virtualized&&!last.shared&&
      next.every((t,i)=>t.user===turns[i].user&&t.promptId===turns[i].promptId&&
        t.replyId===turns[i].replyId&&!t.ambiguous);
  }
  // A missing body is a reading state, not a mode switch. Keep the desired
  // identity and offsets, but never display a neighbouring answer as it.
  function parkReading(turn:Turn|undefined){
    if(!turn?.promptId||!turn.replyId||turn.ambiguous||turn.shared)return false;
    const place=positions.get(turn.id);
    offscreen={prompt:turn.promptId,reply:turn.replyId,question:turn.question,
      mark:markAt(turn,place?.anchor),place:place&&{y:place.y,left:place.left,inner:place.inner}};
    selected='';settling=undefined;
    return true;
  }
  function refresh() {
    refreshFrame=0;
    if(viewportRepair)refreshDuringRepair=true;
    if(disposed||!validReader())return;
    try {
      const path=route();
      const user=identity(path);
      dismissStaleOffer?.();
      if(key!==path || account!==user) {
        detachActivity();cancelResumeFocus();parkPrivateEditors();
        const switched=account!==user;
        const changing=key!==path;
        const reopen=active&&!changing&&!pending;
        // A hop through the empty home route does not prove the transcript
        // has changed. Keep its binding until the next surface is coherent.
        if(switched){parked.clear();scopeKeys.clear()}
        if(switched||!recoverable()){
          known.clear();draftIds.clear();originalRows.clear();deadlines.clear();pageOnly.clear();quotedRows.clear();sourceRows.clear();fileRows.clear();unreadable.clear();pendingRows.clear();
        }
        if(!switched&&placeTimer)storePlace();
        confirmedBodies.rows.clear();bookmarks=[];draftSlot='';previewToken='';lateContext=undefined;detachedGroups.clear();account=user;scope=undefined;scopeEpoch++;
        if(conversation())beginAudience();else {writerAudience='pending';waitingProject=undefined}
        identifying=user.startsWith('[');
        if(identifying)void identify(user,path,scopeEpoch).catch(()=>{});
        mayResume=changing||reopen||mayResume;
        if(changing){viewReady=false;void view()}
        receipt=null;pressedQuote=undefined;closeReader(false);sendNotice.textContent='';
        forgetRemoval();editing=undefined;followOriginal=false;
        lostTail=attemptedTail=undefined;pendingTarget=undefined;
        localPrefs={};appearance={...defaults};persistDrafts=globalSave;clearedLease=false;
        key=path;readEpoch++;selected='';waitingId='';waitingForAnswer=false;stoppedId='';
        turns=[];drafts=[];rows.clear();unseen.clear();positions.clear();
        newest.hidden=empty.hidden=true;
        pickText.textContent=query.value='';
        group.replaceChildren();dock.replaceChildren(actions);nav.replaceChildren();
      }
      if(user==='conflict'){entry.hidden=true;return}
      const e=editor();
      const m=conversation();
      const covered=host.hasAttribute('data-covered');
      const navigating=navigationActive(m,e);
      if(navigating!==covered)host.toggleAttribute('data-covered',navigating);
      if(navigating||!readerAvailable()){
        if(active)suspendReader();
        entry.hidden=true;
        return;
      }
      // Recording controls must remain accessible until the site finishes.
      if(voice)checkVoice(voice);
      if(!nativeOpen&&!voice&&e&&dictating(e)){mayResume=false;closeReader(false);entry.hidden=true;return}
      if(zh!==chinese())refreshLanguage();
      const night=dark();
      if(host.hasAttribute('data-dark')!==night) {
        // Apply text and surfaces together. Cross-fading opposite palettes briefly erases the text.
        host.setAttribute('data-theme-change','');
        host.toggleAttribute('data-dark',night);
        requestAnimationFrame(()=>host.removeAttribute('data-theme-change'));
        if(active)geometry();
      }
      const edge=workspaceEdge();
      if(edge<0){
        if(active)mayResume=true;
        closeReader(false);entry.hidden=true;return;
      }
      if(edge!==rightInset){
        rightInset=edge;
        host.style.setProperty('--td-right',edge+'px');
        if(active&&main===m){
          if(!m||!layout(m)){mayResume=true;closeReader(false);entry.hidden=true;return}
          reflowColumns();
        }
      }
      const verified=!!key&&!!user&&!!m&&bindReading(m,e,key);
      // A virtual list can briefly unmount every row between two windows.
      // Keep only the verified saved view. No native send target exists yet.
      if(!verified&&active&&m&&m===main&&binding?.path===key&&readingSurface(m,key)&&
         turns[0]?.virtualized&&archive.showing&&!$(selector,m)&&archive.destination()){
        lostTail??=turns.at(-1)?.promptId;
        updateControls();
        return;
      }
      // A composer can lose its route marker or be replaced independently.
      // A coherent, already bound native reading surface still belongs to
      // this chat. Keep it; the composer retains its own strict action gate.
      const prior=turns[rows.get(selected)?.index??-1];
      const retained=!verified&&active&&!!m&&m===main&&!!account&&account===user&&binding?.path===key&&
        scroller?.isConnected&&(!e||!pending&&!voice&&!nativeOpen)&&readingSurface(m,key)&&
        !!prior&&m.contains(prior.user)&&TurndeckTranscript.currentPrompt(prior);
      if(!key||!user||!m||(!verified&&!retained)||innerWidth<310||innerHeight<340) {
        if(!m||innerWidth<310||innerHeight<340||!scroller?.isConnected)suspendReader();
        else closeReader(false);
        entry.hidden=true;return;
      }
      let snapshot:Turn[]|undefined,rebound=false;
      if(active&&(m!==main||!scroller?.isConnected)){
        snapshot=collect(m);
        rebound=rebindViewport(m,e,snapshot);
        if(!rebound)suspendReader();
      }
      if(!active) {
        if(!viewReady||identifying){entry.hidden=true;return}
        entry.hidden=!layout(m)||!$(receivedFile+',[data-user-message-bubble],[data-message-author-role="user"],[data-message-role="user"],[data-turn="user"]',m);
        if(entry.hidden)return;
        snapshot??=collect(m);
        observeReplies(snapshot);
        if(!snapshot.length){entry.hidden=true;return}
        // The last live prompt gates delivery, not entry into earlier answers.
        if(lostTail&&snapshot.some(t=>t.promptId===lostTail&&!t.ambiguous))lostTail=undefined;
        if(mayResume&&preferSplit){
          const focused=document.activeElement;
          const writing=focused instanceof HTMLElement && (focused.isContentEditable ||
            focused.matches('textarea,input,[role="textbox"]'));
          if(!writing&&window.getSelection()?.isCollapsed!==false&&(!e||!occupied(e)&&!nativeQuote(e))&&!openModal()){
            mayResume=false;
            const field=suspendedInput;cancelResumeFocus();
            open({root:m,snapshot});
            if(active&&field?.isConnected&&!field.readOnly&&document.activeElement===document.body){
              if(narrow&&!compactWriting)setWriter(true);
              if(active&&visible(field))field.focus({preventScroll:true});
            }
          }
        }
        return;
      }
      if(!readingOnly&&(waitingProject||write.isConnected&&writerAudience!==audience()))syncAudience();
      const container=e?nativeContainer(e):null;
      if(container!==composer){
        dismissReview();
        composerSize.disconnect();
        if(composer){clearVars(composer,inputVars);tag(composer,'form',false);tag(composer,'native',false);tagged.delete(composer)}
        composer=container;
        if(composer){
          tag(composer,'form');
          if(readingOnly)syncAudience();
          if(nativeOpen){tag(composer,'native');composerSize.observe(composer)}
        }
        if(nativeOpen&&!geometry()){suspendReader();return}
        updateControls();
      }
      trackSidebar();
      if(viewportRepair)return;
      const next=snapshot??collect(m);
      // The current reading identity outlives the virtualizer. A saved
      // destination remains authoritative during handoff; the same verified
      // native answer can then return to its saved copy if evicted again.
      const priorSelection=turns[rows.get(selected)?.index??-1];
      const cachedTarget=(!selected||!next.some(t=>t.id===selected))?archive.destination():undefined;
      if(cachedTarget){offscreen=cachedTarget;selected='';settling=undefined}
      else if(priorSelection?.virtualized&&!next.some(t=>t.promptId===priorSelection.promptId)&&
              next.some(t=>t.virtualized)&&archive.owns(priorSelection)){
        parkReading(priorSelection);
        if(!pending&&!next.some(t=>t.promptId===turns.at(-1)?.promptId)){
          lostTail??=turns.at(-1)?.promptId;browsingHistory=true;
        }
      }
      const middle=middleRange(next);
      // Range identity comes from overlapping verified pairs. A native
      // virtualizer can slide independently of our own pagination requests.
      const shifted=turns[0]?.promptId!==next[0]?.promptId||turns.at(-1)?.promptId!==next.at(-1)?.promptId;
      const paging=!pending&&(middle||shifted&&!!turns[0]?.virtualized&&overlappingRange(next));
      if(lostTail&&next.some(x=>x.promptId===lostTail&&!x.ambiguous)){
        lostTail=tailProbe=undefined;browsingHistory=false;updateControls();
      }
      if(!lostTail&&shiftedHistory(next,middle)){
        // Losing the suffix alone (e.g. a resize) is not a request for old
        // messages. A verified middle range or prepend can stay in history.
        browsingHistory=paging;
        lostTail=turns.at(-1)?.promptId;updateControls();
      }
      if(isEvictedTail(next)&&!(paging&&(continuous()||earlier||historyMotion))){
        // A background window may receive an incomplete virtual range.
        // Reconcile on visibilitychange, without scrolling an invisible tab.
        if(document.hidden)return;
        const tail=turns.at(-1)!;
        if(!pending){lostTail??=tail.promptId;updateControls()}
        if(attemptedTail!==tail.promptId){
          attemptedTail=tail.promptId;
          requestBoundary(next);
          if(viewportRepair)return;
        }
        // During a pending click do not reconcile the historic prefix as
        // a rejection. Wait for the matching prompt or submission timeout.
        if(pending)return;
        // A proven prefix still owns its current answer and draft. Keep
        // the missing tail identity as the submission barrier. A changed
        // pair or branch must not inherit the old selection.
        const kept=next.find(t=>t.id===selected);
        if(!overlappingRange(next)||!kept?.replyId&&!offscreen&&!parkReading(turns.find(t=>t.id===selected))){
          suspendReader();entry.hidden=true;return;
        }
        browsingHistory=true;
      }
      const touched=earlier?.touched;
      const railTop=paging&&panelOpen?nav.scrollTop:undefined;
      const loadedPage=settleEarlier(next),historyLine=loadedPage?.page.line;
      let returning=false;
      if(offscreen){
        const target=offscreen,back=next.find(t=>t.promptId===target.prompt);
        if(back&&!back.ambiguous&&back.replyId===target.reply&&back.question===target.question){
          selected=back.id;offscreen=undefined;returning=true;
          if(target.place)rememberFor(back,{...target.place,anchor:TurndeckArchive.anchorAt(back,target.mark)});
        }else if(back&&!cachedTarget)offscreen=undefined;
      }
      // An interior pair may also be temporarily removed by a normal
      // rerender. The same native tail proves this is not a lost send target.
      const oldTail=turns.at(-1),newTail=next.at(-1);
      const sameTail=oldTail&&newTail&&oldTail.user===newTail.user&&oldTail.promptId===newTail.promptId&&
        oldTail.replyId===newTail.replyId&&oldTail.question===newTail.question&&!newTail.ambiguous;
      if(!offscreen&&priorSelection?.promptId&&!next.some(t=>t.promptId===priorSelection.promptId)&&
         (paging||sameTail&&!priorSelection.user.isConnected))
        parkReading(priorSelection);
      if(priorSelection?.promptId&&priorSelection.id===selected){
        const moved=next.find(t=>t.promptId===priorSelection.promptId&&!t.ambiguous);
        if(moved&&moved.id!==selected&&moved.replyId===priorSelection.replyId&&moved.question===priorSelection.question){
          const place=positions.get(selected);
          if(place)rememberFor(moved,place);
          selected=moved.id;
        }
      }
      if(!next.length||!offscreen&&!next.some(x=>x.id===selected)){
        const current=turns.find(t=>t.id===selected);
        if(!pendingTarget&&current?.promptId&&current.replyId&&!current.user.isConnected)
          pendingTarget={prompt:current.promptId,reply:current.replyId,question:current.question};
        // Reconsider a transient unsupported page only when a coherent
        // transcript returns. Never toggle repeatedly on every mutation.
        suspendReader();entry.hidden=true;
        if(next.length)schedule();
        return;
      }
      const changed=(x:Turn,y:Turn)=>{
        if(x.excluded?.length!==y.excluded?.length||x.excluded?.some((el,n)=>y.excluded?.[n]!==el))return true;
        return x.virtualized!==y.virtualized||x.response!==y.response||x.ambiguous!==y.ambiguous||x.assistant!==y.assistant||x.user!==y.user||x.id!==y.id||x.question!==y.question||x.promptId!==y.promptId||x.replyId!==y.replyId||x.answers.length!==y.answers.length||x.answers.some((a,j)=>a!==y.answers[j]);
      };
      const changes=next.length!==turns.length||next.some((t,i)=>changed(t,turns[i]));
      observeReplies(next);
      const generation=streaming(next.at(-1));
      const stateChanged=busy!==generation;
      if(stateChanged&&!generation)waitingId='';
      if(previousUnresolved&&!generation&&(changes||stateChanged))void inspectPrevious();
      if((stateChanged&&generation)||next.at(-1)?.id!==stoppedId)stoppedId='';
      if(!generation)pauseFollow();
      busy=generation;
      // A pure prepend does not need to measure or rebind the old cards.
      // Keep the full native scan. Any change to a prior node, attachment,
      // reply, generation or search state takes the ordinary render path.
      const added=next.length-turns.length;
      const prefix=added>0&&historyLine&&!touched&&!busy&&!stateChanged&&!waitingForAnswer&&!pending&&
        !query.value.trim()&&rows.size===turns.length&&!next.some(t=>t.shared||t.ambiguous)&&
        turns.every((t,i)=>!t.shared&&!changed(next[i+added],t)&&rows.get(t.id)?.index===i)?added:0;
      if(changes) {
        reconcile(next);
        // History can be prepended in batches. Only mark a reply as unread
        // when it arrives at the tail, possibly later than its question.
        const last=next.at(-1)!,prior=turns.at(-1);
        const appended=!!prior&&!rows.has(last.id)&&(next.at(-2)?.id===prior.id||
          !!last.shared&&next.some(x=>x.id===prior.id));
        const arrived=last.id===prior?.id&&prior.response!=='ready';
        const reset=replaceTurns(next,prefix);
        if(last.response!=='ready'||reading(last))unread(last,false);
        else if(appended||arrived||last.shared&&unseen.has(last.id))unread(last,true);
        syncWaiting();
        if(!prefix)watchReply();
        show(prefix);checkGrowth();
        if(appended&&!reading(last))keepLine();
        if(reset)restorePosition();
      }else if(stateChanged){
        syncWaiting();
        updateReadingState();
      }
      if(changes||stateChanged) {
        renderTurns(false,prefix);updateControls();
        if(railTop!==undefined&&loadedPage?.at===added&&sameTail)prependRail(railTop);
      }
      restoreHistoryLine(historyLine);
      if(returning||rebound){restorePosition();keepLine()}
      else if(changes&&continuous()&&!readerScroll&&!historyLine&&!archive.showing&&selected&&
              priorSelection?.virtualized&&priorSelection.id===selected){
        restorePosition();
      }
      if(changes||stateChanged||archiveCheck){
        archiveCheck=false;archive.refresh(turns,busy,railTop);
      }
      resolveTarget();publishWhenReady();syncNative();
      continueHistory(loadedPage);
      if(historyMotion?.gate)resumeHistoryButton(historyMotion);
      if(historyMotion?.waitingRange&&!loadedPage){
        if(performance.now()-historyMotion.last>historyTimeout||!nativeRange()||shifted&&!paging)
          cancelHistoryIntent();
        else if(!earlier&&!historyControl&&hasNativeHistory(turns[0]))requestEarlier('rail');
      }
      // A resize can suspend and reopen the reader with only a short
      // prefix. No previous tail is available for comparison in that case.
      // Each view gets one probe. A failed probe alone cannot trigger a retry.
      if(!continuous()&&below(turns)&&!pending&&!document.hidden&&
         (probedViewport?.width!==innerWidth||probedViewport?.height!==innerHeight)){
        probedViewport={width:innerWidth,height:innerHeight};
        requestBoundary(turns);
      }
    } catch {closeReader(false);entry.hidden=true}
    finally {checkRelease()}
  }
  // Reconcile a virtual boundary before paint. Waiting for a second
  // frame after scroll delivery can leave the rail and the body on
  // different pages. Coalesce mutations and never interrupt a live probe.
  let settlingViewport=false;
  function settleViewport(){
    if(settlingViewport||disposed)return;
    settlingViewport=true;
    queueMicrotask(()=>{
      settlingViewport=false;
      if(viewportRepair||disposed||!active)return;
      cancelAnimationFrame(refreshFrame);refresh();
    });
  }
  function schedule(){
    if(active&&!viewportRepair&&!disposed){
      const tail=turns.at(-1),view=turns[rows.get(selected)?.index??-1];
      // Resolve a detached reading body before the same paint, just as
      // for the native tail. A surviving tail is not evidence the reader
      // still has its selected virtual reply.
      if(resuming||tail?.virtualized&&!tail.user.isConnected||
         view?.virtualized&&(!view.user.isConnected||!!view.assistant&&!view.assistant.isConnected)){
        settleViewport();return;
      }
    }
    if(document.hidden&&!disposed)scheduleActivity();
    if(!refreshFrame&&!disposed)refreshFrame=requestAnimationFrame(refresh);
  }
  // Observe just the live response. Loading an existing image, changing a
  // signed URL or rewrapping the same text does not produce another result.
  type ReplySnapshot={id:string;prompt?:string;reply?:string;text:string;materials:number;slots:number};
  const artifact='img,video,audio,canvas,[data-chart-id],[data-testid="chart"],[data-file-id],a[download],[data-tool-result="final"],[data-final-response="true"]';
  const ignoredResult=inactive+',button,[role="button"],[role="status"],script,style,.sr-only,[aria-busy="true"],[data-placeholder],.animate-pulse,[data-message-role="reasoning"],[data-turn="reasoning"]';
  let leftReply:ReplySnapshot|undefined;
  function replySnapshot(turn:Turn):ReplySnapshot{
    const out:string[]=[];
    let materials=0,slots=0;
    for(const segment of turn.segments??(turn.assistant?[turn.assistant]:[])){
      const bodies=all(answerBody,segment);
      for(const el of bodies.length?bodies:[segment]){
        const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
        for(let n=w.nextNode();n;n=w.nextNode()){
          if(!n.parentElement?.closest(ignoredResult+',svg'))out.push(n.textContent||'');
        }
      }
      for(const item of all(artifact,segment)){
        if(item.closest(ignoredResult)||item.parentElement?.closest(artifact))continue;
        slots++;
        if(item.matches('img,video,audio')&&!item.getAttribute('src')&&!item.getAttribute('srcset')&&!$('source[src]',item))continue;
        if(item.matches('a')&&!item.getAttribute('href'))continue;
        materials++;
      }
    }
    const text=out.join('').replace(/[\s\u200b]+/gu,'');
    return {id:turn.id,prompt:turn.promptId,reply:turn.replyId,text,materials,slots};
  }
  function checkGrowth(){
    if(!leftReply||!active)return;
    const tail=turns.at(-1);
    if(!tail||tail.id!==leftReply.id||reading(tail)||tail.promptId!==leftReply.prompt||tail.replyId!==leftReply.reply){leftReply=undefined;return}
    if(tail.response!=='ready')return;
    const next=replySnapshot(tail);
    if((!next.text||next.text===leftReply.text)&&next.materials<=leftReply.slots)return;
    leftReply=undefined;
    unread(tail,true);
    updateUnread();
  }
  const streamObserver=new MutationObserver(records=>{
    if(following)followEnd();
    if(leftReply&&records.some(r=>r.type!=='attributes'||r.attributeName!=='class'))checkGrowth();
    if(records.some(r=>r.type==='attributes'&&(r.attributeName!=='class'?turns.at(-1)?.response!=='ready':
      /(?:^|\s)result-streaming(?:\s|$)/.test(r.oldValue||'') !==
      (r.target as Element).classList.contains('result-streaming'))))schedule();
  });
  function watchReply(){
    streamObserver.disconnect();
    if(active)for(const el of turns.at(-1)?.answers??[])
      streamObserver.observe(el,{subtree:true,childList:true,characterData:true,attributeFilter:['class','src','srcset','href','download','data-file-id','data-chart-id','data-tool-result','aria-busy'],attributeOldValue:true});
  }
  // Some regenerations reuse both the message id and its outer elements.
  // Inspect wholesale body replacements only, never an appended token or image.
  function checkReplacement(node:Element, record:MutationRecord){
    if(!active || !record.removedNodes.length)return;
    const whole=!record.previousSibling && !record.nextSibling;
    const body='.markdown,[data-message-author-role="assistant"]';
    if(!(whole && node.matches(body+', [data-td-answer], [data-turn="assistant"], [data-message-role="assistant"]'))
      && ![...record.removedNodes].some(n=>n instanceof Element && n.matches(body)))return;
    const answer=node.closest<El>(selector);
    const turn=answer && turns.find(t=>t.answers.includes(answer));
    if(!turn || !positions.get(turn.id)?.y)return;
    const old=[...record.removedNodes].map(n=>n.textContent).join('').trim().slice(0,96);
    if(!old || node.textContent?.includes(old))return;
    rememberFor(turn,{y:0,left:0});
    if(reading(turn))restorePosition();
  }
  const structural=needs+','+'[data-chatgpt-assistant-response],[data-transcript-key],.result-streaming,[data-message-author-role],[data-is-streaming],'+failure;
  function writingOnPage(){
    const focused=document.activeElement;
    return !active&&!pending&&!voice&&focused instanceof HTMLElement&&focused.isContentEditable&&
      focused.matches(TurndeckPage.editorSelector)?focused:null;
  }
  // A pure prefix insert cannot change the observed tail. While the
  // reader is closed only the first-message binding needs updating.
  // Opening still validates the whole live transcript at that instant.
  function nativePrefix(records:MutationRecord[]){
    if(active||entry.hidden||pending||voice||lostTail||mayResume&&preferSplit||
       !records.length||!binding||binding.path!==key)return false;
    const head=binding.first.deref(),parent=records[0].target;
    if(!head?.isConnected)return false;
    // A host may prepend one virtual wrapper at a time. Each insert
    // must touch the original head or the prefix just verified in this
    // delivery. A mixed append, removal or attribute edit needs refresh.
    const prefix=new Set<Node>();
    for(const r of records){
      if(r.type!=='childList'||r.target!==parent||r.removedNodes.length||!r.addedNodes.length||
         !r.nextSibling||!prefix.has(r.nextSibling)&&!r.nextSibling.contains(head))return false;
      for(const n of r.addedNodes){
        if(!(n instanceof HTMLElement)||n.parentNode!==parent||!n.hasAttribute('data-virtualized-turn')||
           !n.querySelector(selector)||n.querySelector('form,[contenteditable=true],[aria-modal=true]'))return false;
        prefix.add(n);
      }
    }
    const root=conversation(),field=editor();
    return !!root&&!!field&&root.contains(parent)&&identity(key)===account&&surface(root,field,key,true);
  }
  const observer = new MutationObserver(records=>{
    if(disposed||!validReader())return;
    if(key!==route()){archive.reset();schedule();return}
    if(nativePrefix(records))return;
    // A reused, initially unlabelled form can receive its owner just before
    // navigation. Bind that evidence now, while the old URL still applies.
    // Otherwise both the old question and its form look new on the next frame.
    if(binding?.path===key && !binding.owner && records.some(r=>
      r.attributeName==='data-conversation'||r.attributeName==='data-conversation-id')){
      const m=conversation(), e=editor();
      if(m&&e)surface(m,e,key,true);
    }
    const writing=writingOnPage();
    for(const record of records){
      const node=record.target instanceof Element?record.target:record.target.parentElement;
      if(!node)continue;
      if(earlier&&node.closest(selector))earlier.touched=true;
      if(record.attributeName==='data-rate-limited'&&node===main&&
         (record.oldValue==='true'||main.dataset.rateLimited==='true'))cancelHistoryIntent();
      if((record.attributeName==='data-rate-limited'||record.attributeName==='data-loading')&&
         node!==main&&!node.matches(TurndeckComposer.historySelector))continue;
      const attr=record.attributeName;
      // The leading estimate can arrive a frame after the overlap.
      if(historyMotion?.waitingRange&&(attr==='data-virtualized-turns-above'||
         attr==='style'&&node===turns[0]?.user.closest('[data-virtualized-turn]')?.parentElement))schedule();
      if(node===host&&attr){
        // Our own resize writes only change custom properties.
        if(attr!=='style'||/(?:^|;)\s*(?:display|visibility|opacity|content-visibility|pointer-events)\s*:/i.test(
          (record.oldValue||'')+';'+(host.getAttribute('style')||'')))schedule();
        continue;
      }
      // The bookmarked body can be unhidden without inserting any nodes.
      // Resolve that layout now, before ResizeObserver and the next paint.
      if(resuming&&!pendingTarget&&(attr==='hidden'||attr==='aria-hidden')&&
         node.closest('[data-td-answer]'))schedule();
      if(active&&(record.type==='characterData'||attr==='hidden'||attr==='aria-hidden')&&
         scroller?.contains(node)&&!node.closest(selector)&&node.parentElement?.querySelector('button')&&
         !node.querySelector(selector)&&turns[0]?.user.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_PRECEDING)
        schedule();
      if(active&&!archiveCheck&&boundaryChanged(record,node)){
        archive.reset();archiveCheck=true;schedule();
      }else if(active&&(!attr||attr==='data-message-complete'||attr==='data-message-status'||
          attr==='aria-busy'&&record.oldValue==='true'&&node.getAttribute(attr)!=='true')){
        const section=node.closest(selector);
        if(section)archive.invalidate(section);
      }
      // A fixed-size shell may receive text while a different reply is
      // streaming. Its display is independent of collecting cache writes.
      if(active&&!archiveCheck&&archive.mounting?.contains(node)){
        archiveCheck=true;schedule();
      }
      // A focused native editor already vetoes auto-open. A text edit
      // cannot change the transcript. Keep element and owner changes,
      // including rebuilt editors, chips and dictation controls observable.
      if(writing&&writing.contains(node)&&!node.closest(configSelector)&&
         (record.type==='characterData'||record.type==='childList'&&
          [...record.addedNodes,...record.removedNodes].every(n=>n.nodeType===Node.TEXT_NODE)))continue;
      // A host may reveal an already mounted body without inserting
      // nodes. Re-establish the line *before* that body's first paint.
      if(resuming&&!pendingTarget&&attr&&['hidden','aria-hidden','style','class'].includes(attr)&&node.closest('[data-td-answer]')){
        schedule();continue;
      }
      if(attr==='class'&&node.classList.contains('result-streaming')!==(record.oldValue||'').split(/\s+/).includes('result-streaming'))schedule();
      if(active&&attr&&audienceKeys.includes(attr)&&scopeTarget(node)){
        if(priorExposure(attr,record.oldValue)){
          writerAudience='';waitingProject=undefined;stagedUpload=undefined;
          syncAudience();
        }else if(write.isConnected&&writerAudience!==audience())syncAudience();
      }
      if(deliveryReview&&(node===html||node.closest(configSelector)||attr==='data-user-id'||attr==='data-workspace-id'))dismissReview();
      if(node===html||attr==='inert'||attr==='aria-modal'||node.id==='ds-sidebar'&&
         (attr==='role'||node.getAttribute('aria-modal')==='true')){schedule();continue}
      if(attr&&(node===workPanel||node.hasAttribute('data-app-shell-pane-frame')||
        attr==='data-viewer-placement'||attr==='data-artifact-panel'||node.matches('[data-testid="canvas-panel"],[data-testid="file-viewer"]'))){
        schedule();continue;
      }
      if(attr==='aria-expanded'&&node.getAttribute('aria-controls')==='ds-sidebar'){
        requestAnimationFrame(resizeReader);
        clearTimeout(resizeTimer);resizeTimer=window.setTimeout(resizeReader,350);
      }
      const tail=active?turns.at(-1):undefined;
      // Scroll events run before the next animation frame. Protect the
      // saved line as soon as a new question is appended, not just in
      // refresh(), which can arrive after the native jump under load.
      if(tail&&record.type==='childList'&&appliedScroll>0&&tail.user.isConnected&&
         main?.contains(node)&&!node.closest(selector)&&record.addedNodes.length){
        const prompt='[data-turn="user"],[data-message-role="user"],[data-message-author-role="user"],[data-user-message-bubble]';
        for(const added of record.addedNodes){
          if(added instanceof HTMLElement&&added.isConnected&&
             (tail.user.compareDocumentPosition(added)&Node.DOCUMENT_POSITION_FOLLOWING)&&
             (added.matches(prompt)||added.querySelector(prompt))){
            keepLine();break;
          }
        }
      }
      // The website can fill an existing empty text node in place. Observe
      // only the transition to actual content, not every subsequent token.
      const waiting=tail?.response==='waiting'&&tail.assistant?.contains(node);
      if(record.type==='characterData'){
        if(active&&node.closest(selector))scheduleFind();
        if(waiting||node.closest(configSelector)||composer?.contains(node)||!active&&mayResume&&node.closest('form'))schedule();
        if(active && node.closest('[data-user-message-bubble],[data-turn="user"],[data-message-author-role="user"],[data-message-role="user"]'))schedule();
        continue;
      }
      if(attr==='hidden'||attr==='aria-hidden'||attr==='class'||attr==='style'){
        if(node.matches('[data-cancel-dictation],[data-submit-dictation],[data-send-dictation]')||
          node.closest('form')&&node.querySelector('[data-cancel-dictation],[data-submit-dictation],[data-send-dictation]')){
          schedule();continue;
        }
        // A second editor can become visible without a child-list change.
        // Recheck the same eligibility used at the irreversible boundary.
        if(active&&!node.closest(selector)&&
           (attr!=='style'||/(?:^|;)\s*(?:display|visibility)\s*:/i.test(
             (record.oldValue||'')+';'+(node.getAttribute('style')||'')))&&
           (node.matches(TurndeckPage.editorSelector)||node.querySelector(TurndeckPage.editorSelector))){
          schedule();continue;
        }
        // Ignore styling churn within Markdown, the composer and native menus.
        if(node.matches(selector)||!node.closest(selector)&&node.closest('main')&&node.querySelector(selector)){
          if(attr!=='style'||(node as HTMLElement).style.display==='none'||/display:\s*none/.test(record.oldValue||''))schedule();
          continue;
        }
        if(!active)continue;
        if(attr==='class' && node.classList.contains('hidden')===(record.oldValue||'').split(/\s+/).includes('hidden'))continue;
        if(attr==='style' && (node as HTMLElement).style.display!=='none' && !/display:\s*none/.test(record.oldValue||''))continue;
        if(!(node.matches(selector)||node.matches(TurndeckComposer.historySelector)||node.matches(configSelector)||node.matches('[data-message-author-role]')||
          waiting||node.matches(needs)||node.matches(streamMarker)||node.querySelector(streamMarker)||
          (main?.contains(node)&&!node.closest(selector)&&node.querySelector(selector))))continue;
      }
      if(active&&main?.isConnected&&host.isConnected&&node.closest('#ds-sidebar')&&identity(key)===account)continue;
      // Hidden answers may have only a test id, or contain tool or reasoning
      // results. Use the same message membership as the visible reader.
      const turn=active && record.type==='childList' && node.closest<El>(selector);
      if(turn && answerNodes.has(turn)){
        checkReplacement(node,record);scheduleFind();
        if(!waiting&&![...record.addedNodes,...record.removedNodes].some(child=>child instanceof Element &&
          (child.matches(structural) || child.querySelector(structural))))continue;
      }
      schedule();
    }
    if(earlier)flushHistoryPrefix(records);
    if(viewportRepair?.sync)viewportRepair.sync();
    else if(active&&nativeRange()&&records.some(r=>scroller?.contains(r.target)&&
       (r.target instanceof Element?r.target:r.target.parentElement)?.closest('[data-virtualized-turn]')))
      syncSlots();
    // The app shell can mount an empty response, then fill it without
    // changing any turn identity. Reconcile the line in this same delivery,
    // before the site measures the new heights and emits a later scroll.
    if(active&&continuous()&&!readerScroll&&!following&&!earlier&&!viewportRepair&&!resuming&&!archive.showing){
      const view=turns[rows.get(selected)?.index??-1];
      const line=view?.virtualized&&view.answers[0];
      const list=line&&line.closest('[data-virtualized-turn]')?.parentElement;
      if(list&&line.isConnected&&records.some(r=>list.contains(r.target)&&
          (r.target===list||!!(r.target.compareDocumentPosition(line)&Node.DOCUMENT_POSITION_FOLLOWING))))
        restorePosition();
    }
    // An Enter or click can arrive after native completion but before the
    // next paint. Reconcile both controls together, never replay a busy key.
    // Only inspect the transcript on an end signal, not on each token.
    if(active && busy && !pending && records.some(({attributeName:a,oldValue:v,removedNodes})=>
      a==='data-testid' && v==='stop-button' || a==='data-stop-generating' && v!==null ||
      a==='aria-label' && /^(stop|停止|中止)/i.test(v||'') ||
      a==='class' && /(?:^|\s)result-streaming(?:\s|$)/.test(v||'') ||
      (a==='data-is-streaming'||a==='data-streaming') && v!==null && v!=='false' ||
      !a && [...removedNodes].some(n=>n instanceof HTMLElement && n.matches('button') && isStop(n))
    ) && !streaming()){
      if(refreshFrame)cancelAnimationFrame(refreshFrame);
      refresh();
    }
  });
  let watchedBody=document.body;
  const branchControl='[data-branch-count]:not([data-branch-count="1"]),[data-testid="branch-switcher"],[data-testid="regenerate-response-previous"]';
  const archiveKeys=[...audienceKeys,'data-user-id','data-workspace-id','data-theme-user-id','data-theme-account-id',
    'data-logged-out','data-temporary-chat','data-active-branch-id','data-branch-id','data-branch-count','content'];
  const identitySelector=[branchControl,'meta[name="user-id"]',...archiveKeys.filter(k=>k!=='content').map(k=>'['+k+']')].join(',');
  function boundaryChanged(record:MutationRecord,node:Element){
    const attr=record.attributeName;
    if(attr==='data-testid')return node.matches(branchControl)||['branch-switcher','regenerate-response-previous'].includes(record.oldValue||'');
    if(attr)return archiveKeys.includes(attr)&&(attr!=='content'||node.matches('meta[name="user-id"]'))&&record.oldValue!==node.getAttribute(attr);
    if(record.type!=='childList'||node.closest(selector))return false;
    for(const nodes of [record.addedNodes,record.removedNodes])for(const el of nodes){
      if(el instanceof Element&&(el.matches(identitySelector)||el.querySelector(identitySelector)))return true;
    }
    return false;
  }
  let archiveCheck=false,archiveBox:El|undefined;
  const archive=TurndeckArchive.create(nav,shadow,{
    label:t,send:req=>runtime?.sendMessage(req),changed:scheduleFind,
    make:(id,index,select,resize)=>createCard(id,index,{select,resize}),
    paintMatch,measure:cards=>measureCards(false,cards),expand:setExpanded,
    access(){
      if(!active||disposed||!main||!scroller?.isConnected||privateTab||!scope||localPrefs.noStore||
         !(draftSlot||previewToken)||!account.startsWith('[')||!key.startsWith('/c/')||key!==route()||
         writerAudience!=='personal'||identity(key)!==account||main!==conversation()||audience()!=='personal')return;
      const ids=new Set([html,main,scroller,...main.querySelectorAll<El>('[data-active-branch-id],[data-branch-id]')]
        .filter(el=>!el.closest(inactive)).flatMap(el=>[el.dataset.activeBranchId,el.dataset.branchId]).filter(Boolean));
      if(ids.size>1||!ids.size&&(html.matches(branchControl)||main.matches(branchControl)||main.querySelector(branchControl)))return;
      const id=ids.values().next().value;
      return {...recoveryId(),scope,branch:id?'id:'+id:'conversation',previewToken};
    },
    cover(show){
      const next=show?scroller??undefined:undefined;
      if(archiveBox!==next){archiveBox?.removeAttribute('data-td-archive');archiveBox=next}
      if(next&&!next.hasAttribute('data-td-archive'))next.setAttribute('data-td-archive','');
      const row=rows.get(selected)?.row,current=String(!show);
      if(row&&row.getAttribute('aria-current')!==current)row.setAttribute('aria-current',current);
    },
    layout:()=>active&&scroller?{box:scroller.getBoundingClientRect(),scale:appearance.scale,wide:appearance.width==='wide'}:undefined,
    resume(){
      if(pendingTarget&&'bookmark' in pendingTarget&&rememberReading&&!linkedId()){
        const [prompt,reply,y,,offset,dy,inner]=pendingTarget.bookmark;
        return {prompt,reply,y,inner,mark:{offset,dy},reveal:true};
      }
      if(offscreen)return {...offscreen,y:offscreen.place?.y??0,inner:offscreen.place?.inner};
    },
    remember:saveLater,
    start(side,origin){
      cancelHistoryIntent();pendingTarget=undefined;publishReading();pauseFollow();
      if(side==='prev')requestEarlier('saved');
      else if(below(turns)&&!pending&&!document.hidden)requestBoundary(turns,'end',true);
      if(narrow&&origin==='card')setPanel(false);
    },
    live(turn,place){
      if(!active)return;
      rememberFor(turn,place);choose(turn.id,false);restorePosition();keepLine();
    }
  });
  function observePage(){
    observer.observe(watchedBody,{subtree:true,childList:true,characterData:true,attributes:true,attributeOldValue:true,
      attributeFilter:[...archiveKeys,'contenteditable','readonly','aria-readonly','inert','role','form','aria-modal','data-viewer-placement','data-artifact-panel','data-composer-navigation-target','data-accepted-prompt-id','data-selected-reasoning-effort','data-dictation-button','data-start-dictation','data-requires-user-action','data-response-for','data-model-selector','data-tool-mode','data-reasoning-selector','aria-busy','data-app-shell-active-page','aria-expanded','data-testid','data-message-complete','data-turn','data-message-role','data-is-streaming',
        'aria-label','disabled','aria-disabled','data-recording','data-dictating','data-composer-dictation','aria-pressed','data-streaming','data-message-status','data-stop-generating','data-turn-id','data-message-id','data-message-author-role','data-transcript-key','data-dil-message-id','data-final-response','data-chatgpt-assistant-response','data-composer-primary-action','data-composer-voice-start',
        'data-user-id','data-workspace-id','data-logged-out','data-temporary-chat','data-virtualized-turns-above','data-virtualized-turns-below','data-talvt-turn-state','hidden','aria-hidden','style','class','data-conversation-id','data-conversation','data-load-earlier','data-rate-limited','data-loading']});
    if(document.head)observer.observe(document.head,{subtree:true,childList:true,attributes:true,attributeFilter:['content']});
    observer.observe(html,{childList:true,attributes:true,attributeOldValue:true,attributeFilter:[...archiveKeys,'class','data-theme','lang','data-theme-account-id','data-theme-user-id','data-user-id','data-workspace-id']});
  }
  observePage();
  // SPA history changes can arrive before (or without) a DOM mutation.
  let linkFrame=0;
  function onNavigation(){
    if(linkFrame)cancelAnimationFrame(linkFrame);
    if(active&&key===route()){
      const id=linkedId();
      pendingTarget=id?{link:id}:undefined;
      publishReading();
      if(id)linkFrame=requestAnimationFrame(()=>{
        if(disposed||!active||key!==route()||account!==identity(key))return;
        resolveTarget();
      });
    }
    if(key!==route()){
      // Detach the old controls synchronously, before a new input event. The
      // page can keep showing its previous transcript while loading history.
      // A redirect may return to this exact route within one paint.
      // A lasting navigation cancels the suspended focus in refresh().
      suspendReader();
      entry.hidden=true;
    }
    schedule();
  }
  (window as Window & {navigation?:EventTarget}).navigation?.addEventListener('currententrychange',onNavigation,listen);
  window.addEventListener('hashchange',onNavigation,listen);
  // A restored textarea value produces neither a mutation nor an input event.
  // Coalesce window activation and page restoration into one reconciliation.
  function onReturn(){
    if(validReader()&&!document.hidden){
      if(active&&below(turns))probedViewport=undefined;
      void inspectPrevious();
      schedule();
    }
  }
  // Only a verified ordinary conversation can join the browser session.
  // Keep volatile editor state here, in its original renderer. The worker
  // receives a one-use reference, never the selected text or an upload.
  let activityOwner='',activityNonce='',activityClock=0,seenClock=0;
  type AnswerRef={prompt:string;reply:string;state:string;ordinal:number};
  let observedTail:AnswerRef|undefined;
  const watching=new Map<string,AnswerRef>();
  const checkpoints=new Map<string,(apply:boolean)=>boolean>();
  function signal(action:string,data:object={}){
    try{
      return runtime?.sendMessage({op:'activity',action,nonce:activityNonce,scope,owner:activityOwner,...data})
        .catch(()=>null) as Promise<{ok:boolean}|null>|undefined;
    }catch{return}
  }
  function inScope(){
    return !!(activityOwner&&activityNonce&&scope&&!privateTab&&!disposed&&route()===key&&identity(key)===account);
  }
  function detachActivity(){
    if(activityNonce)void signal('detach');
    activityNonce=activityOwner='';observedTail=undefined;watching.clear();checkpoints.clear();
    clearTimeout(activityClock);clearTimeout(seenClock);activityClock=seenClock=0;
    previousPlace.hidden=true;noticeBox.hidden=true;
  }
  function stateFor(view:Turn,tail:boolean){
    if(view.answers.some(a=>a.matches(needs)&&!a.closest(inactive)||all(needs,a).some(n=>!n.closest(inactive))))return 'ask';
    const result=view.response||responseOf(view);
    if(result==='failed')return 'failed';
    if(tail&&(streaming(view)||result==='waiting'))return 'running';
    return result==='ready'&&view.replyId?'done':'lost';
  }
  function actuallyReading(view:Turn){
    if(archive.showing)return false;
    if(document.hidden||!document.hasFocus()||host.hasAttribute('data-covered')||navigationActive()||
      openModal()||active&&(narrow&&panelOpen||!continuous()&&!reading(view)||!choices.hidden)||
      (shadow.activeElement instanceof HTMLTextAreaElement)||document.activeElement?.matches('textarea,input,[contenteditable="true"]'))return false;
    const body=view.assistant||view.answers.at(-1);
    if(!body||!body.isConnected)return false;
    const rect=body.getBoundingClientRect(),box=(active?scroller:findScroll(body))?.getBoundingClientRect();
    const top=Math.max(0,box?.top??0),bottom=Math.min(innerHeight,box?.bottom??innerHeight);
    return rect.height>0&&bottom>top&&Math.min(rect.bottom,bottom)-Math.max(rect.top,top)>=Math.min(118,(bottom-top)*.38,rect.height*.68);
  }
  function queueSeen(){
    clearTimeout(seenClock);seenClock=0;
    if(document.hidden||!watching.size||!activityNonce||!document.hasFocus())return;
    const nonce=activityNonce;
    seenClock=window.setTimeout(()=>{
      if(nonce!==activityNonce||!inScope()||!watching.size)return;
      const m=conversation();if(!m)return;
      const snapshot=active?turns:collect(m);
      const eligible=[...watching.values()].filter(r=>{
        const v=snapshot.find(x=>x.promptId===r.prompt&&x.replyId===r.reply);
        return v&&!v.ambiguous&&actuallyReading(v);
      });
      if(!eligible.length)return;
      seenClock=window.setTimeout(()=>{
        if(nonce!==activityNonce||!inScope())return;
        for(const r of eligible){
          const v=snapshot.find(x=>x.promptId===r.prompt&&x.replyId===r.reply);
          if(!v||!actuallyReading(v)||watching.get(r.prompt)!==r)continue;
          void signal('read',r)?.then(result=>{
            if(result?.ok&&watching.get(r.prompt)===r)watching.delete(r.prompt);
          });
        }
      },950);
    },60);
  }
  function observeReplies(snapshot:Turn[],force=false){
    if(!activityNonce||!scope||privateTab||!snapshot.length||lostTail||below(snapshot)||shiftedHistory(snapshot))return;
    const tail=snapshot.at(-1)!;
    if(!tail.promptId||tail.ambiguous)return;
    const state=stateFor(tail,true),prior=observedTail;
    const event={prompt:tail.promptId,reply:tail.replyId||'',state,ordinal:snapshot.length};
    if(!force&&prior&&prior.prompt===event.prompt&&prior.reply===event.reply&&prior.state===state)return;
    const appended=!!prior&&snapshot.at(-2)?.promptId===prior.prompt;
    const observed=appended||!!prior&&prior.prompt===event.prompt&&
      (prior.state==='running'||prior.state==='ask'||prior.reply!==event.reply);
    observedTail=event;
    if((observed||force)&&['done','failed'].includes(state)){
      watching.set(event.prompt,event);queueSeen();
    }
    const nonce=activityNonce;
    void signal('update',{...event,observed,stopped:tail.id===stoppedId})?.then(result=>{
      if(!result?.ok&&nonce===activityNonce&&observedTail===event)observedTail=undefined;
    });
  }
  // requestAnimationFrame is suspended in hidden tabs. Coalesce structural
  // changes, never sample on a timer while the conversation is idle.
  function scanActivity(force=false){
    if(!inScope()){
      if(activityNonce&&(key!==route()||identity(key)!==account))detachActivity();
      return;
    }
    const m=conversation(),e=editor();
    if(!m||!surface(m,e,key,false))return;
    observeReplies(collect(m),force);
  }
  function scheduleActivity(){
    if(activityClock||!activityNonce)return;
    activityClock=window.setTimeout(()=>{activityClock=0;scanActivity()},document.hidden?240:70);
  }
  function checkpoint(){
    if(voice||switching||navigationActive()||openModal())return;
    const token=crypto.randomUUID(),epoch=scopeEpoch,split=active;
    const view=turns.find(x=>x.id===selected);
    const prompt=view?.promptId,reply=view?.replyId,question=view?.question;
    const field=shadow.activeElement||document.activeElement;
    const text=field instanceof HTMLTextAreaElement?field:null;
    const draft=text&&drafts.find(d=>d.input===text);
    const selection=text&&{start:text.selectionStart,end:text.selectionEnd,direction:text.selectionDirection,
      top:text.scrollTop,left:text.scrollLeft,value:text.value};
    const range=!text&&getSelection()?.rangeCount?getSelection()!.getRangeAt(0).cloneRange():undefined;
    const rail=nav.scrollTop,editScroll=group.scrollTop,panel=panelOpen,writing=compactWriting;
    const native=editor(),original=conversation()?.querySelector<El>(selector);
    const scroll=original&&findScroll(original),y=scroll?.scrollTop,x=scroll?.scrollLeft,wy=window.scrollY;
    if(active)rememberPosition();
    const anchor=positions.get(selected);
    const saved=anchor&&{...anchor,anchor:anchor.anchor&&{...anchor.anchor},inner:anchor.inner?.slice()};
    checkpoints.set(token,apply=>{
      if(epoch!==scopeEpoch||!inScope()||switching||voice||navigationActive()||openModal())return false;
      const target=split&&turns.find(item=>item.promptId===prompt&&item.replyId===reply&&!item.ambiguous);
      if(split&&(!active||!target||target.question!==question||!target.user.isConnected||main!==conversation()))return false;
      if(text&&selection&&draft&&(!drafts.includes(draft)||draft.input!==text||!text.isConnected||
         text.value!==selection.value||text.selectionStart!==selection.start||text.selectionEnd!==selection.end||
         text.selectionDirection!==selection.direction))return false;
      if(!split&&(native!==editor()||!original?.isConnected))return false;
      if(!apply)return true;
      checkpoints.delete(token);
      if(split&&target){
        rememberPosition();
        if(saved)rememberFor(target,saved);
        else positions.delete(target.id);
        if(narrow&&compactWriting!==writing)setWriter(writing);
        if(panelOpen!==panel)setPanel(panel);
        choose(target.id);nav.scrollTop=rail;group.scrollTop=editScroll;
      }else{
        if(active)closeReader(false);
        if(scroll){scroll.scrollTop=y||0;scroll.scrollLeft=x||0}
        window.scrollTo({top:wy,behavior:'instant'});
      }
      // Keep the actual textarea and its undo history. Never write the
      // captured value back or replace a newer selection on changed text.
      if(text&&selection&&draft){
        if(drafts.includes(draft)&&draft.input===text&&text.isConnected&&!text.readOnly&&text.value===selection.value){
          editing=draft;text.focus({preventScroll:true});
          text.setSelectionRange(selection.start,selection.end,selection.direction);
          text.scrollTop=selection.top;text.scrollLeft=selection.left;
        }
      }else if(field instanceof HTMLElement&&field.isConnected&&field!==document.body){
        field.focus({preventScroll:true});
        if(range?.startContainer.isConnected&&range.endContainer.isConnected&&native?.contains(range.commonAncestorContainer)){
          getSelection()?.removeAllRanges();getSelection()?.addRange(range);
        }
      }
      queueSeen();return true;
    });
    if(checkpoints.size>2)checkpoints.delete(checkpoints.keys().next().value!);
    return token;
  }
  const noticeBox=create('div','activity-notice');
  const followNotice=create('button'),hideNotice=button(['关闭提醒','Dismiss notification'],'M6 6l12 12M18 6 6 18',()=>{noticeBox.hidden=true});
  noticeBox.hidden=true;noticeBox.setAttribute('role','status');noticeBox.append(followNotice,hideNotice);shadow.append(noticeBox);
  let noticeClock=0;
  const previousPlace=action('previous-place',['返回上次阅读位置','Back to previous position'],
    'M9 5l-6 6 6 6M3 11h11a6 6 0 0 1 6 6v2',()=>{
      void signal('return')?.then(r=>{if(!r?.ok){previousPlace.hidden=true;notify(['上次的位置已不可用','Previous position unavailable'])}});
    });
  previousPlace.hidden=true;choices.insertBefore(previousPlace,close);
  const activityListener:PolicyListener=(msg,sender,respond)=>{
    if(sender.id!==extensionId||sender.tab||msg?.op!=='activity-target'||!inScope()||
        msg.scope!==scope||msg.nonce!==activityNonce)return;
    const ok=(value=true)=>respond({ok:value});
    if(msg.action==='hold'){respond({token:checkpoint()});return}
    if(msg.action==='check'||msg.action==='restore'){
      ok(!!checkpoints.get(msg.token||'')?.(msg.action==='restore'));return;
    }
    if(msg.action==='back-state'){previousPlace.hidden=!msg.available;ok();return}
    if(msg.action==='rescan'){scanActivity(true);ok();return}
    if(msg.action==='notice'){
      if(document.hidden||!document.hasFocus()){ok(false);return}
      followNotice.textContent=msg.title||'Turndeck';noticeBox.hidden=false;
      followNotice.onclick=e=>{
        if(!e.isTrusted)return;
        noticeBox.hidden=true;void signal(msg.uid?'open':'panel',{uid:msg.uid});
      };
      clearTimeout(noticeClock);noticeClock=window.setTimeout(()=>{noticeBox.hidden=true},6500);
      ok();return;
    }
    const m=conversation(),e=editor();
    if(!m||!surface(m,e,key,false)){ok(false);return}
    const snapshot=collect(m);
    const item=snapshot.find(q=>q.promptId===msg.prompt&&(q.replyId||'')===msg.reply&&!q.ambiguous);
    if(!item){ok(false);return}
    const state=stateFor(item,item===snapshot.at(-1));
    const blocked=navigationActive()||openModal()||!!voice||switching||!!e&&!!dictating(e);
    if(msg.action==='inspect'){
      const title=document.title.replace(/^(ChatGPT|OpenAI)\s*[-·|–—]\s*/i,'').trim();
      // Only the local popup may use the first question as a fallback
      // label. A system banner never inherits that text.
      const chatTitle=/^(ChatGPT|OpenAI|New chat|新对话|新聊天)$/i.test(title)?'':title.slice(0,110);
      respond({ok:true,blocked,state,ordinal:snapshot.indexOf(item)+1,visible:actuallyReading(item),
        title:chatTitle||snapshot[0].question.slice(0,110),question:item.question.slice(0,220)});
      return;
    }
    if(msg.action!=='open'||blocked||msg.state!==state){ok(false);return}
    if(active){
      const match=turns.find(q=>q.promptId===item.promptId&&q.replyId===item.replyId&&q.user===item.user&&q.assistant===item.assistant);
      if(!match||m!==main||!scroller?.isConnected){ok(false);return}
      rememberPosition();if(narrow&&panelOpen)setPanel(false);
      if(narrow&&compactWriting)setWriter(false);
      choose(match.id);revealSelected();
      rows.get(match.id)?.row.focus({preventScroll:true});
      if(continuous()||state==='ask'||state==='failed'){
        const target=item.answers.flatMap(a=>all(needs+','+failure,a))[0]||item.assistant;
        target?.scrollIntoView({block:'start',behavior:'instant'});
      }
    }else{
      const target=item.assistant||item.answers[0]||item.user;
      if(e&&document.activeElement===e)e.blur();
      target.scrollIntoView({block:'start',behavior:'instant'});
    }
    previousPlace.hidden=false;
    if(state==='done'||state==='failed'){
      watching.set(msg.prompt!,{prompt:msg.prompt!,reply:msg.reply!,state,ordinal:snapshot.indexOf(item)+1});
      queueSeen();
    }
    ok();
  };
  runtime?.onMessage?.addListener(activityListener);
  live.signal.addEventListener('abort',()=>runtime?.onMessage?.removeListener(activityListener));
  document.addEventListener('click',event=>{
    const b=event.target instanceof Element&&event.target.closest('button');
    if(event.isTrusted&&b&&isStop(b)&&observedTail?.state==='running'&&b===stopButton()){
      stoppedId=turns.at(-1)?.id||'';
      if(!active&&conversation())stoppedId=collect(conversation()!).at(-1)?.id||'';
    }
  },{...listen,capture:true});
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden){scanActivity(true);queueSeen()}
    else {captureFlight();noticeBox.hidden=true;clearTimeout(seenClock)}
  },listen);
  for(const action of ['focus','blur','focusin','focusout','scroll','resize'])window.addEventListener(action,queueSeen,{...listen,capture:true,passive:true});
  window.addEventListener('pagehide',event=>{if(!event.persisted)detachActivity()},listen);

  void readOptions();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void readOptions()},listen);
  window.addEventListener('online',onReturn,listen);
  window.addEventListener('pageshow',onReturn,listen);
  window.addEventListener('focus',onReturn,listen);
  document.addEventListener('visibilitychange',onReturn,listen);
  document.addEventListener('pointerdown',validReader,{...listen,capture:true});
  document.addEventListener('keydown',validReader,{...listen,capture:true});
  window.addEventListener('resize',resizeReader,listen);
  // Observe the actual native edge throughout a width transition. A fixed
  // delay alone leaves both overlap and blank frames on slower machines.
  let watchedSidebar:El|null=null;
  const sidebarSize=new ResizeObserver(()=>{
    if(active&&watchedSidebar?.isConnected&&Math.abs(watchedSidebar.getBoundingClientRect().right-
      parseFloat(host.style.getPropertyValue('--td-left')))>0.5)resizeReader();
  });
  function trackSidebar(area?:NonNullable<ReturnType<typeof layout>>){
    const sidebar=area?area.sidebar:$('#ds-sidebar');
    if(sidebar===watchedSidebar)return;
    watchedSidebar?.removeAttribute('data-td-edge');
    sidebarSize.disconnect();watchedSidebar=sidebar;
    if(sidebar){
      if(area)sidebar.toggleAttribute('data-td-edge',area.aligned);
      else {
        const rect=sidebar.getBoundingClientRect();
        sidebar.toggleAttribute('data-td-edge',rect.height>0&&rect.width>0&&
          Math.abs(rect.right-parseFloat(host.style.getPropertyValue('--td-left')))<1);
      }
      sidebarSize.observe(sidebar);
    }
  }
  let previousWidth=0,previousHeight=0;
  const panelSize=new ResizeObserver(([entry])=>{
    if(previousHeight!==entry.contentRect.height){previousHeight=entry.contentRect.height;resumeNearby()}
    if(previousWidth!==entry.contentRect.width){previousWidth=entry.contentRect.width;measureCards()}
    else if(active&&panelOpen)updateLongCards();
    updateUnread();
  });
  panelSize.observe(nav);
  document.addEventListener('transitionend',event=>{
    if(pin&&event.target instanceof HTMLElement&&event.target.contains(pin.target))alignSetting();
    if(event.target instanceof HTMLElement && event.target.matches('#ds-sidebar, :has(> #ds-sidebar)'))resizeReader();
  },listen);
  window.addEventListener('popstate',onNavigation,listen);
  // Native reading or editing wins over delayed preference and identity reads.
  function nativeIntent(event:Event){
    if(!event.isTrusted||active||!mayResume||event.composedPath().includes(host)||!route())return;
    if(event.type==='keydown'&&event instanceof KeyboardEvent&&
      !['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key))return;
    mayResume=false;
  }
  for(const kind of ['wheel','touchmove','beforeinput','keydown','selectstart'])
    document.addEventListener(kind,nativeIntent,{...listen,capture:true,passive:true});
  const resumeIfIdle=()=>{if(!active&&mayResume&&preferSplit)schedule()};
  document.addEventListener('focusout',resumeIfIdle,listen);
  document.addEventListener('selectionchange',()=>{if(!writingOnPage())resumeIfIdle()},listen);
  document.addEventListener('focusin',event=>{
    if(active && !nativeOpen && !voice && !pending && !nativeInsert && event.target===editor())closeReader(false);
  },listen);
  function dismissMenu(event:Event){
    if(!choices.hidden&&!event.composedPath().includes(utility))menu(false);
  }
  document.addEventListener('pointerdown',dismissMenu,listen);
  document.addEventListener('focusin',dismissMenu,listen);
  shadow.addEventListener('focusin',dismissMenu,listen);
  document.addEventListener('keydown',event=>{
    if(!active||host.hasAttribute('data-covered')||event.key!=='Escape'||event.isComposing||event.keyCode===229||event.defaultPrevented)return;
    if(nativeOpen&&(composer?.contains(event.target as Node)||nativeMenu()))return;
    if(!choices.hidden){menu(false);more.focus()}
    else if(panelOpen&&!search.hidden)clearSearch.click();
    else if(narrow&&panelOpen)setPanel(false);
    else if(narrow&&compactWriting&&event.target===host)setWriter(false);
    else return;
    event.preventDefault();
  },listen);
  function validReader(){
    if(disposed)return false;
    if(extensionId&&!runtime?.id){dispose();return false}
    if(watchedBody!==document.body){
      // An exchanged body takes our host and our mutation target with it.
      // Keep listening on <html> across a gap. Never resurrect a removed
      // extension, or expose the old writer before a fresh identity check.
      if(host.parentNode!==watchedBody&&!host.isConnected){dispose();return false}
      if(!document.body)return false;
      if(document.getElementById(host.id)&&!host.isConnected){dispose();return false}
      suspendReader(!host.isConnected?lastField:undefined);entry.hidden=true;lastField=undefined;
      observer.disconnect();watchedBody=document.body;
      if(!host.isConnected)watchedBody.append(host);
      observePage();schedule();
    }
    if(!host.isConnected)dispose();
    return !disposed;
  }
  // A quiet document need not receive a page event when the extension
  // is disabled or uninstalled. Check just the runtime identity, without
  // touching layout, messaging the worker or scanning the conversation.
  const lifetime=extensionId?window.setInterval(()=>{
    if(runtime?.id!==extensionId)dispose();
  },1000):0;
  function dispose(){
    if(disposed)return;
    archive.dispose();
    clearInterval(lifetime);
    detachActivity();clearTimeout(noticeClock);closeReader(false);disposed=true;checkRelease();readEpoch++;forgetRemoval();clearTimeout(sendNoticeTimer);
    clearTimeout(resizeTimer);observer.disconnect();workspaceSize.disconnect();composerSize.disconnect();panelSize.disconnect();writerSize.disconnect();draftViewportSize.disconnect();live.abort();cancelAnimationFrame(refreshFrame);host.remove();
  }
  host.addEventListener('turndeck:dispose',dispose,{once:true});
  refresh();
})();
