(() => {
  if (document.getElementById('turndeck-root')) return;
  type El = HTMLElement;
  type Turn = {id: string; question: string; user: El; answers: El[]};
  type Draft = {row: El; input: HTMLTextAreaElement; send: HTMLButtonElement};
  type Session = {sendMessage(message: unknown): Promise<unknown>};
  const runtime = (globalThis as typeof globalThis & {chrome?: {runtime?: Session}}).chrome?.runtime;
  const $ = <E extends El = El>(s: string, within: ParentNode = document) => within.querySelector<E>(s);
  const all = (s: string, within: ParentNode = document) => [...within.querySelectorAll<El>(s)];
  const html = document.documentElement;
  const zh = /^zh/i.test(html.lang || navigator.language);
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
  function button(name: string, d: string, fn: (event:MouseEvent) => void) {
    const b = create('button','icon');
    b.type = 'button';
    label(b, name);
    b.append(glyph(d));
    b.addEventListener('click',fn);
    return b;
  }
  const host = create('div');
  host.id = 'turndeck-root';
  const shadow = host.attachShadow({mode:'open'});
  const style = create('style');
  style.textContent = `
    :host { all:initial; color-scheme:light; --bg:#f5f6f8; --ink:#20232b; --muted:#616979; --sub:#798191;
      --rule:#e7e9ef; --edge:#dfe2eb; --surface:#fff; --hover:#1019350c; --body:#30323a;
      --sel:#edf0ff; --accent:#354bc7; --dot:#485de0; --on:#fff; --pad:clamp(13px,1.22vw,20px);
      --shadow:0 1px 3px #17224906,0 3px 12px #17224905;
      font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans CJK SC",sans-serif;
      color:var(--ink); -webkit-font-smoothing:antialiased; text-align:start; }
    :host([data-dark]) { color-scheme:dark; --bg:#16181d; --ink:#f2f3f8; --muted:#b5bbca;
      --sub:#9ca4b4; --rule:#30333b; --edge:#393d49; --surface:#282b33; --hover:#eff2ff0c;
      --sel:#2b3254; --accent:#bfcbff; --dot:#a7b4ff; --on:#181d32; --body:#d9dce5; --shadow:none }
    * { box-sizing:border-box; scrollbar-width:thin; scrollbar-color:transparent transparent }
    *:hover { scrollbar-color:color-mix(in srgb,var(--muted) 26%,transparent) transparent }
    [hidden] { display:none!important }
    button,input,textarea { appearance:none; font:inherit; border:none; background:none; color:inherit;
      padding:0; margin:0; min-width:0 }
    button { cursor:pointer; border-radius:9px; transition:background-color .14s,color .14s; touch-action:manipulation }
    button:hover { background:var(--hover) }
    button:focus-visible,.resize-handle:focus-visible { outline:2px solid var(--dot); outline-offset:-2px }
    button:disabled { cursor:default; opacity:.36 }
    svg { display:block; width:18px; height:18px; fill:none; stroke:currentColor;
      stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; flex:none }
    .icon { width:30px; height:30px; flex:none; display:grid; place-items:center; color:var(--muted) }
    .entry { position:fixed; right:12px; top:calc(45% - 18px); width:34px; height:36px;
      z-index:30; background:var(--surface); border:1px solid var(--rule); border-radius:11px;
      box-shadow:0 2px 9px #0000000a; color:var(--muted) }
    .entry:hover { background:var(--bg); color:var(--accent) }
    aside { position:fixed; z-index:34; top:var(--td-top); left:var(--td-left); bottom:0; display:flex;
      flex-direction:column; background:var(--bg); border-right:1px solid var(--rule); isolation:isolate }
    .resize-handle { position:absolute; top:0; right:-4px; bottom:0; width:8px; touch-action:none; cursor:col-resize }
    .resize-handle:after { content:""; position:absolute; inset:0 3px; transition:background .16s .1s }
    .resize-handle:hover:after,.resize-handle:active:after { background:color-mix(in srgb,var(--accent) 50%,transparent) }
    .tools,.dock,.search,.mobile-bar { display:flex; align-items:center; gap:4px }
    .search { background:var(--surface); margin:var(--pad) var(--pad) 0; padding:0 5px 0 12px; height:40px;
      border-radius:13px; flex:none; color:var(--sub); box-shadow:0 0 0 1px var(--edge) }
    .search:focus-within { box-shadow:0 0 0 1px var(--dot) }
    .search input { outline:none; flex:1; margin-left:5px; color:var(--ink) }
    .search svg { width:16px; height:16px }
    .empty { padding:18px 12px; color:var(--muted) }
    nav,.drafts { overflow:auto; overscroll-behavior:contain; scroll-padding-block:6px }
    nav { padding:var(--pad) var(--pad) 11px; flex:1; overflow-anchor:none; min-height:48px; scrollbar-width:none }
    .card { position:relative; --card:var(--surface); background:var(--card); --inset:16px; --vertical:12px;
      --outline:color-mix(in srgb,var(--edge) 53%,var(--surface)); border-radius:15px; margin:0 0 10px;
      box-shadow:inset 0 0 0 1px var(--outline),0 1px 2px #202b4a06; transition:background .16s,box-shadow .16s }
    .card:has(+ .empty) { margin-bottom:0 }
    .card:hover { --outline:color-mix(in srgb,var(--muted) 30%,var(--card)) }
    .card.selected { --card:var(--sel); --outline:color-mix(in srgb,var(--dot) 38%,var(--card)) }
    .turn,.turn:hover { display:block; text-align:start; width:100%; padding:var(--vertical) var(--inset);
      color:var(--body); background:none; font-size:14.5px; letter-spacing:.008em; line-height:23.5px;
      overflow-wrap:anywhere; border-radius:inherit; line-break:strict }
    .selected .turn { color:color-mix(in srgb,var(--ink) 74%,var(--accent)) }
    .turn span { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3;
      white-space:pre-wrap; overflow:hidden }
    /* Reserve only the end of the third line for the disclosure. */
    .clipped:not(.full) span:before { content:""; float:right; width:54px; height:calc(3lh - 1px);
      shape-outside:inset(2lh 0 0 0) }
    .card.full span { display:block }
    .card.full:not(.tall) span:after { content:""; display:inline-block; width:54px; height:1px }
    .expand { position:absolute; right:calc(var(--inset) - 6px); bottom:calc(var(--vertical) - 5px);
      font-size:13px; height:33px; display:flex; align-items:center; gap:2px; color:var(--muted); padding:0 5px }
    mark { background:color-mix(in srgb,#f3be38 36%,transparent); color:inherit; border-radius:3px }
    .card.full { display:grid; grid-template-columns:minmax(0,1fr) }
    .card.full .turn,.card.full .expand { grid-area:1 / 1 }
    .card.full .expand { position:sticky; align-self:end; justify-self:end; margin:0 calc(var(--inset) - 6px) calc(var(--vertical) - 5px) 0;
      background:var(--card); box-shadow:0 0 0 2px var(--card); bottom:5px }
    .card.full.tall .turn { padding-bottom:43px }
    .card.full.tall .expand { justify-self:stretch; justify-content:flex-end; padding:10px var(--inset) 9px;
      margin:0 1px 1px; height:45px; border-radius:0 0 14px 14px; bottom:-1px; box-shadow:none;
      background:linear-gradient(transparent,var(--card) 10px) }
    .card.full.tall .expand:after { content:""; position:absolute; inset:auto 0 -11px; height:12px;
      background:var(--card); pointer-events:none }
    .card.full.tall { overflow:clip }
    .expand:hover,.selected .expand { color:var(--accent); background:none }
    .expand svg { width:14px; height:14px; transition:transform .15s }
    .full .expand svg { transform:rotate(180deg) }
    .turn.new:before,.turn.busy:before { content:""; position:absolute; right:-3px; top:11px;
      width:7px; height:7px; border:2px solid var(--bg); background:var(--dot); border-radius:50% }
    .turn.busy:before { animation:breathe 1.45s ease-in-out infinite }
    @keyframes breathe { 50% { opacity:.28 } }
    .write { position:relative; max-height:55%; display:flex; flex-direction:column; min-height:0; padding:0 var(--pad) var(--pad) }
    .drafts { padding:4px; margin:0 -4px -4px; display:flex; flex-direction:column; gap:10px }
    .draft { background:var(--surface); border:1px solid var(--edge); border-radius:19px;
      padding:12px 10px 9px; flex:none; box-shadow:var(--shadow); transition:border-color .16s,box-shadow .16s }
    .draft:focus-within { border-color:color-mix(in srgb,var(--dot) 58%,var(--edge));
      box-shadow:0 0 0 3px color-mix(in srgb,var(--dot) 7%,transparent),var(--shadow) }
    textarea { outline:none; resize:none; display:block; width:100%; line-height:24px; font-size:15px;
      padding:0 5px; min-height:24px; max-height:18vh; caret-color:var(--accent) }
    textarea::placeholder,input::placeholder { color:var(--sub) }
    .draft.blank { display:flex; align-items:center; padding:10px; gap:5px }
    .blank textarea { flex:1 }
    .blank .tools { margin:0; flex:none }
    .tools { margin-top:7px }
    .tools .send { margin-left:auto; background:var(--ink); color:var(--surface); border-radius:50%; width:33px; height:33px }
    .tools .send:enabled:hover { background:var(--accent); color:var(--on) }
    .tools .send svg { stroke-width:2.05 }
    .tools .send:disabled { background:var(--edge); color:var(--sub); opacity:1 }
    .draft-preview { display:flex; align-items:baseline; gap:12px; width:100%; text-align:start; padding:9px 11px;
      color:var(--body); border-radius:11px; margin-bottom:6px; flex:none }
    .draft-preview small { font-size:12px; color:var(--muted); flex:none }
    .draft-preview span,.pick span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .write:has(.draft-preview:not([hidden])):before { content:""; height:1px; background:var(--rule); margin-bottom:4px }
    .status { color:var(--muted); margin:0 4px 6px; font-size:12px; overflow-wrap:anywhere }
    .status:empty { display:none }
    .dock { color:var(--muted); font-size:12px; flex:none; flex-wrap:wrap; margin-bottom:6px }
    .dock:not(:has(> :not([hidden]))) { display:none }
    .has-unread:after { content:""; width:7px; height:7px; position:absolute; top:4px; right:4px;
      background:var(--dot); border-radius:50%; box-shadow:0 0 0 2px var(--bg) }
    .dock:not(:has(> :not(.newest):not([hidden]))) { margin:0 }
    .newest { color:var(--accent); font-weight:550; position:absolute; bottom:calc(100% + 8px); left:50%; transform:translateX(-50%);
      border-radius:18px; background:var(--surface); box-shadow:0 0 0 1px var(--edge),0 3px 14px #18205015;
      padding:7px 13px; white-space:nowrap }
    .newest:hover { background:var(--sel) }
    .undo { font-weight:550; padding:4px; color:var(--accent) }
    .utilities,.restore { position:fixed; top:calc(var(--td-top) + 10px); right:12px; z-index:32 }
    .restore { left:calc(var(--td-left) + 12px); right:auto }
    .more,.restore { width:34px; height:34px; border-radius:11px; background:var(--td-bg) }
    .more:hover,.restore:hover,.more[aria-expanded=true] { background:var(--bg); color:var(--ink) }
    .choices { position:absolute; top:40px; right:0; width:max-content; min-width:178px; padding:6px;
      background:var(--surface); border:1px solid var(--rule); border-radius:15px;
      box-shadow:0 2px 6px #181a2709,0 10px 36px #181a2716 }
    .choices button { display:flex; width:100%; height:41px; justify-content:flex-start; gap:11px;
      padding:10px; color:var(--body); align-items:center }
    .choices button:last-child { margin-top:5px; position:relative }
    .choices button:last-child:before { content:""; position:absolute; left:10px; right:10px; top:-3px; height:1px; background:var(--rule) }
    .shade { position:fixed; inset:0; background:#121b383f; z-index:33 }
    .mobile-bar { position:fixed; bottom:0; left:var(--td-left); right:0; z-index:31; padding:8px 54px 8px 12px;
      border-top:1px solid var(--rule); background:var(--surface); gap:8px; height:60px }
    .mobile-bar button { height:40px; border-radius:12px; gap:7px; padding:0 12px }
    .pick { position:relative; flex:1; display:flex; align-items:center; background:var(--bg) }
    .pick svg,.pencil { color:var(--accent) }
    .pencil { width:40px; background:var(--sel) }
    :host([data-narrow]) .utilities { top:auto; bottom:13px }
    :host([data-narrow]) .choices { top:auto; bottom:42px }
    :host([data-narrow]) aside { box-shadow:4px 0 22px #10193518 }
    .draft.large textarea { max-height:45vh; min-height:32vh }
    .write:has(.large:not([hidden])) { max-height:80% }
    @media(max-height:800px) {
      .card { --vertical:10px; --inset:14px; margin-bottom:9px }
      .turn,.turn:hover { font-size:14px; line-height:22px }
      .expand { height:32px }
    }
    @media (prefers-reduced-motion:reduce) { * {transition:none!important} .turn.busy:before { animation:none } }
  `;
  const openPath='M4 5h16v14H4z M11 5v14 M7 9h1 M7 12h1';
  const penPath='M13 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7 M10 14l1-4 8-8 3 3-8 8z';
  const searchPath='M21 21l-5.5-5.5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0';
  const entry = button(t('按问题阅读 · Turndeck','Read by question · Turndeck'),openPath,open);
  entry.classList.add('entry');
  entry.dataset.tdToggle = '';
  const aside = create('aside');
  aside.setAttribute('aria-label',t('本次对话','Current conversation'));
  const nav = create('nav');
  nav.setAttribute('aria-label', t('本次对话的问题','Questions in this conversation'));
  const write = create('div','write');
  const status = create('div','status');
  const dock = create('div','dock');
  const group = create('div','drafts');
  status.setAttribute('role','status');
  const newest=create('button','newest',t('新回答 ↓','New reply ↓'));
  newest.hidden=true;
  newest.onclick=()=>{
    const latest=turns.slice().reverse().find(turn=>unseen.has(turn.id));
    if(latest) { resetSearch();choose(latest.id);revealSelected();if(narrow)setPanel(false) }
  };
  const fold=button(t('收起其他草稿','Fold other drafts'),'M6 9l6 6 6-6',()=>{
    folded=true;updateControls();focusDraft(drafts[drafts.length-1]);
  });
  fold.classList.add('fold-drafts');
  const preview=create('button','draft-preview');
  const previewText=create('span');
  preview.append(create('small','',t('草稿','Drafts')),previewText);
  preview.onclick=()=>{
    folded=false;updateControls();focusDraft(drafts[0]);
  };
  const add = button(t('再写一个问题','Add a draft'),'M5 12h14 M12 5v14',()=>{
    folded=false;makeDraft('',true);
  });
  add.dataset.tdAdd = '';
  dock.append(newest);
  write.append(status,dock,preview,group);

  const search=create('div','search');
  const query=create('input');
  query.placeholder=t('查找问题','Find a question');
  query.setAttribute('aria-label',query.placeholder);
  query.autocomplete='off';
  const clearSearch=button(t('关闭查找','Close search'),'M6 6l12 12M6 18L18 6',()=>{
    resetSearch();revealSelected();rows.get(selected)?.row.focus({preventScroll:true});
  });
  clearSearch.classList.add('clear-search');
  search.append(glyph(searchPath),query,clearSearch);
  const empty=create('div','empty',t('没有匹配的问题','No matching questions'));
  empty.setAttribute('role','status');
  nav.append(empty);
  // Keep the original prompt in the card. Only show a local excerpt during a search
  // when the first hit would otherwise be beyond the line clamp.
  function paintMatch(item:Card){
    const {heading,question,hit,card}=item;
    if(!hit) {
      heading.textContent=question;
      return;
    }
    const [start,end]=hit;
    const excerpt=card.classList.contains('clipped')&&!card.classList.contains('full')
      && (start>23||question.slice(0,start).includes('\n'));
    const context=question.slice(Math.max(0,start-28),start).split(/[，。！？：；、,.!?;:\n]/u).pop()!.trimStart();
    const prefix=excerpt?'…'+Array.from(context).slice(-12).join(''):question.slice(0,start);
    heading.replaceChildren(prefix,create('mark','',question.slice(start,end)),question.slice(end));
  }
  function filterQuestions(){
    const term=query.value.trim().toLocaleLowerCase();
    let count=0;
    for(const item of rows.values()){
      const {card,question}=item;
      const at=term?question.toLocaleLowerCase().indexOf(term):-1;
      card.hidden=!!term&&at<0;
      if(!card.hidden)count++;
      if(item.hit||at>=0){
        item.hit=at<0?null:[at,at+term.length];
        paintMatch(item);
      }
    }
    empty.hidden=count>0||!term;
    updateUnread();
  }
  function resetSearch(){
    search.hidden=true;
    if(query.value){query.value='';filterQuestions();measureCards()}
  }
  query.oninput=()=>{filterQuestions();measureCards();nav.scrollTop=0};
  query.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||e.key!=='Enter')return;
    e.preventDefault();e.stopPropagation();
    const match=$<HTMLButtonElement>('.card:not([hidden]) .turn',nav);
    if(match&&query.value.trim()){
      resetSearch();match.click();revealSelected();
      if(!aside.hidden)match.focus({preventScroll:true});
    }
  };

  const utility=create('div','utilities');
  const choices=create('div','choices');
  const more=button(t('更多选项','More options'),'M5 12h.1 M12 12h.1 M19 12h.1',()=>menu(choices.hidden));
  more.classList.add('more');
  more.querySelector('svg')!.style.strokeWidth='3';
  function menu(visible:boolean){
    choices.hidden=!visible;more.setAttribute('aria-expanded',String(visible));
  }
  function action(cls:string,name:string,path:string,fn:()=>void) {
    const item=button(name,path,()=>{menu(false);fn()});
    item.classList.add(cls);item.append(name);choices.append(item);return item;
  }
  action('search-action',query.placeholder,searchPath,()=>{
    setPanel(true);search.hidden=false;query.focus();query.select();
  });
  const collapse=action('collapse-action',t('收起问题栏','Hide questions'),openPath,()=>setPanel(false));
  action('native-action',t('使用原输入框','Use original composer'),penPath,()=>{
    closeReader(false);editor()?.focus();
  });
  const close=action('return-action',t('返回原对话','Restore conversation'),
    'M10 5l-7 7 7 7M3 12h13a5 5 0 0 1 5 5v2',()=>closeReader(true));
  close.dataset.tdToggle='';
  utility.append(more,choices);
  menu(false);
  const restore=button(t('显示问题栏','Show questions'),openPath,()=>setPanel(true));
  restore.classList.add('restore');
  const handle=create('div','resize-handle');
  handle.setAttribute('role','separator');handle.tabIndex=0;
  handle.setAttribute('aria-orientation','vertical');
  handle.title=t('拖动调整宽度，双击复原','Drag to resize, double click to reset');
  handle.setAttribute('aria-label',handle.title);
  let dragStart=0, startWidth=0;
  handle.onpointerdown=e=>{
    if(e.button!==0)return;
    handle.setPointerCapture(e.pointerId);dragStart=e.clientX;startWidth=aside.offsetWidth;
  };
  handle.onpointermove=e=>{
    if(handle.hasPointerCapture(e.pointerId))adjustWidth(startWidth+e.clientX-dragStart);
  };
  handle.ondblclick=()=>adjustWidth(0);
  handle.onkeydown=e=>{
    if(e.key==='Enter')adjustWidth(0);
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();adjustWidth(aside.offsetWidth+(e.key==='ArrowRight'?16:-16));
    }
  };
  function adjustWidth(width:number){
    rememberPosition();
    customWidth=width?Math.max(254,Math.min(width,480)):0;geometry();measureCards();
    for(const d of drafts)size(d.input);
  }
  const shade=create('div','shade');
  shade.onclick=()=>setPanel(false);
  const bar=create('div','mobile-bar');
  const pick=button(t('选择问题','Choose a question'),'M8 6h13M8 12h13M8 18h13M3 6h.3M3 12h.3M3 18h.3',()=>setPanel(true));
  pick.className='pick';
  const pickText=create('span');
  pick.append(pickText);
  const pencil=button(t('写草稿','Write draft'),penPath,()=>{
    setPanel(true);if(drafts.length)focusDraft(drafts[drafts.length-1]);
  });
  pencil.classList.add('pencil');
  bar.append(pick,pencil);
  aside.append(search,nav,write,handle);
  entry.hidden=aside.hidden=shade.hidden=bar.hidden=search.hidden=empty.hidden=utility.hidden=restore.hidden=preview.hidden=true;
  shadow.append(style,entry,aside,utility,restore,bar,shade);
  document.body.append(host);

  const editor = () => $<El>('#mobile-composer-prompt, #prompt-textarea[contenteditable=true], textarea#prompt-textarea, form[data-type="unified-composer"] [contenteditable="true"]');
  const content = (e:El) => (e instanceof HTMLTextAreaElement ? e.value : e.innerText).replace(/\r\n/g,'\n').trim();
  const form = (e:El) => e.closest('form') || e.closest('#thread-bottom-container') || e.parentElement!;
  const visible = (el: El | null) => !!el && !!el.getClientRects().length && !el.hidden;
  function nativeSubmit(e:El) {
    const b=$<HTMLButtonElement>('button[data-testid="send-button"], button[data-composer-submit]',form(e));
    if(b && visible(b)) return b;
    const fallback=$<HTMLButtonElement>('button#composer-submit-button',form(e));
    return fallback && /^(send\b|发送|傳送)/i.test(fallback.ariaLabel || '') ? fallback : null;
  }
  const isStop = (b:El) => b.dataset.testid === 'stop-button' || b.hasAttribute('data-stop-generating')
    || /^(stop|停止|中止)/i.test(b.ariaLabel || '') || (b.hasAttribute('data-stop-label') && b.ariaLabel===b.getAttribute('data-stop-label'));
  const stopButton = () => {
    const e = editor();
    return e && all('button[data-composer-submit],button[data-testid="stop-button"],button#composer-submit-button,button[data-stop-generating]',form(e)).find(b=>visible(b)&&isStop(b));
  };
  const streaming = () => !!stopButton() || !!$('main .result-streaming,main [data-is-streaming="true"],main [data-message-role="assistant"][data-streaming]:not([data-streaming="false"])');
  const route = () => location.pathname.match(/\/(?:c|uc)\/[\w-]{6,100}\/?$/)?.[0].replace(/\/$/,'') || '';
  const textOf = (el:El) => {
    const body = $('[data-user-message-copy],.whitespace-pre-wrap',el) || $('[data-message-author-role="user"]',el);
    return (body?.textContent || el.textContent || '').trim() || t('附件','Attachment');
  };
  const selector = '[data-conversation-transcript] > [data-message-role], [data-testid^="conversation-turn-"], section[data-turn], article[data-turn]';
  function collect(main:El):Turn[] {
    const turns:Turn[] = [];
    let current:Turn|undefined;
    const ids=new Set<string>();
    for(const el of all(selector,main)) {
      if(el.parentElement?.closest(selector)) continue;
      const msg = $('[data-message-author-role]',el);
      const role = el.dataset.messageRole || el.dataset.turn || msg?.dataset.messageAuthorRole;
      if(role==='user') {
        const id = el.dataset.turnId || msg?.dataset.messageId || el.id || el.dataset.testid;
        if(!id||ids.has(id)) return [];
        ids.add(id);
        current = {user:el, question:textOf(el), id, answers:[]};
        turns.push(current);
      } else if(role==='assistant' && current) current.answers.push(el);
      else if(role==='assistant') return []; // incomplete, virtualized transcript
    }
    return turns;
  }
  const known = new Map<string,string[]>();
  let key='', active=false, disposed=false;
  let turns:Turn[]=[], selected='', drafts:Draft[]=[];
  let main:El|null=null, scroller:El|null=null, composer:El|null=null;
  let beforeScroll=0, originalDocY=0, savedX=0, useDoc=false;
  let pending:Draft|null=null, waitingForAnswer=false, lastSentId='', readEpoch=0;
  let folded=false, narrow=false, panelOpen=true, customWidth=0;
  let busy=false, nativeInsert=false;
  let resizeTimer=0, answerTimer=0, refreshFrame=0, noticeTimer=0;
  // Keep a text position as well as a pixel offset. Line wrapping can change
  // while another answer is selected or while the panel is being resized.
  type Place = {y:number; width:number; anchor?:{node:Text; index:number; dy:number}};
  const positions = new Map<string,Place>();
  let appliedScroll=-1;
  function rememberPosition(){
    if(!scroller||!selected||!active||scroller.scrollTop===appliedScroll)return;
    const y=scroller.scrollTop, box=scroller.getBoundingClientRect();
    const place:Place={y,width:scroller.clientWidth};
    if(y>0){
      const range=document.caretRangeFromPoint?.(box.left+box.width*.46,box.top+Math.min(box.height/6,72));
      if(range&&range.startContainer instanceof Text&&range.startContainer.parentElement?.closest('[data-td-answer]')){
        const dy=range.getBoundingClientRect().top-box.top;
        if(dy>=0&&dy<=box.height)place.anchor={node:range.startContainer,index:range.startOffset,dy};
      }
    }
    positions.set(selected,place);
    appliedScroll=y;
  }
  function lineTop(anchor:NonNullable<Place['anchor']>){
    if(!anchor.node.isConnected||anchor.index>anchor.node.length)return;
    const marker=document.createRange();
    marker.setStart(anchor.node,anchor.index);
    marker.collapse(true);
    const rect=marker.getBoundingClientRect();
    if(rect.height>0)return rect.top;
  }
  function restorePosition(){
    if(!scroller||!selected)return;
    const place=positions.get(selected);
    const anchor=place?.anchor;
    let y=place?.y??0;
    if(anchor&&place.width!==scroller.clientWidth&&anchor.node.parentElement?.closest('[data-td-answer]')){
      const line=lineTop(anchor);
      if(line!==undefined)y=scroller.scrollTop+line-scroller.getBoundingClientRect().top-anchor.dy;
    }
    scroller.scrollTop=y;
    appliedScroll=scroller.scrollTop;
  }
  const unseen = new Set<string>();
  const rows = new Map<string,Card>();
  let nextCardId=0;
  const tagged = new Set<El>();
  const live = new AbortController();
  const listen = {signal:live.signal};
  const tag = (el:El,name:string,flag=true) => {
    if (flag) {
      if(!el.hasAttribute('data-td-'+name))el.setAttribute('data-td-'+name,'');
      tagged.add(el);
    }
    else el.removeAttribute('data-td-'+name);
  };
  const notify = (message:string) => {
    clearTimeout(noticeTimer);
    status.textContent=message;
    noticeTimer=window.setTimeout(()=>{status.textContent=''},4800);
  };
  function save() {
    if (!key) return;
    const items=drafts.map(d=>d.input.value);
    if(!items.some(Boolean))items.length=0;
    const savedKey=key;
    // An empty list is authoritative while the asynchronous storage removal is in flight.
    known.set(key,items);
    if(!runtime?.sendMessage) return;
    const fail=()=>{if(key===savedKey && known.get(key)===items) notify(t('草稿仅保留在本页，请勿刷新','Drafts only available until reload'))};
    try {
      runtime.sendMessage({op:'save',key,items}).then(ok=>{if(!ok)fail()},fail);
    } catch { fail() }
  }
  async function loadDrafts() {
    const epoch=++readEpoch;
    group.replaceChildren(); drafts=[];
    let list=known.get(key);
    if(!list && runtime?.sendMessage) {
      try {
        const result=await runtime.sendMessage({op:'read',key});
        if(Array.isArray(result) && result.every(x=>typeof x==='string')) list=result;
      } catch {}
    }
    if(epoch!==readEpoch||disposed||route()!==key) return;
    for (const text of list?.length?list:['']) makeDraft(text);
    updateControls();
  }
  function size(input:HTMLTextAreaElement){
    if(!input.getClientRects().length)return;
    input.style.height='auto';
    input.style.height=Math.max(24,input.scrollHeight)+'px';
  }
  function focusDraft(d:Draft) {
    d.input.focus({preventScroll:true});
    const rect=d.row.getBoundingClientRect(),area=group.getBoundingClientRect();
    if(rect.top<area.top)group.scrollTop+=rect.top-area.top-3;
    else if(rect.bottom>area.bottom)group.scrollTop+=rect.bottom-area.bottom+3;
  }
  function makeDraft(value='',focus=false,index=drafts.length) {
    const row=create('div','draft');
    const input=create('textarea');
    input.dir='auto';
    input.rows=1;
    input.placeholder=t('继续提问…','Ask a follow-up…');
    input.value=value;
    const send=button(t('发送到当前对话','Send to the current conversation'),'M12 20V4 M5 11l7-7 7 7',event=>{if(event.isTrusted)void submit(draft)});
    send.dataset.tdSend=''; send.classList.add('send');
    const draft:Draft={row,input,send};
    const tools=create('div','tools');
    const remove=button(t('移除草稿','Remove draft'),'M6 6l12 12M6 18L18 6',()=>{
      if(pending===draft||!drafts.includes(draft)||route()!==key) return;
      const deleted=input.value, at=drafts.indexOf(draft);
      drop(draft);
      if(deleted) {
        $('.undo',dock)?.remove();
        const undo=create('button','undo',t('撤销删除','Undo removal'));
        undo.onclick=()=>{
          if(!undo.isConnected||route()!==key)return;
          undo.remove();folded=false;makeDraft(deleted,true,at);
        };
        dock.prepend(undo);
        window.setTimeout(()=>undo.remove(),8000);
      }
    });
    remove.classList.add('remove');
    const enlarge=button(t('放大编辑','Expand editor'),'M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6',()=>{
      const large=row.classList.toggle('large');
      label(enlarge,large?t('收起编辑','Shrink editor'):t('放大编辑','Expand editor'));
      enlarge.setAttribute('aria-pressed',String(large));
      size(input);focusDraft(draft);
    });
    enlarge.classList.add('enlarge');
    tools.append(enlarge,remove,send);
    row.append(input,tools);
    group.insertBefore(row,drafts[index]?.row??null);
    drafts.splice(index,0,draft);
    input.addEventListener('input',()=>{
      if(!drafts.includes(draft)||route()!==key)return;
      updateControls();size(input);save();
      if(shadow.activeElement===input && row.getBoundingClientRect().bottom>group.getBoundingClientRect().bottom)
        group.scrollTop+=row.getBoundingClientRect().bottom-group.getBoundingClientRect().bottom;
    });
    input.addEventListener('keydown',e=>{
      if(e.key==='Enter')e.stopPropagation();
      if(e.isTrusted && e.key==='Enter' && !e.shiftKey && !e.isComposing && e.keyCode!==229) {
        e.preventDefault();
        if(!e.repeat && !send.disabled) void submit(draft);
      }
    });
    updateControls();size(input);
    if(focus){focusDraft(draft);save()}
  }
  function drop(draft:Draft) {
    draft.row.remove();
    drafts=drafts.filter(d=>d!==draft);
    if(!drafts.length)makeDraft();
    updateControls();save();
  }
  const note=create('span','',t('正在回答，可继续写','Generating · Keep writing'));
  const stop=button(t('停止生成','Stop generating'),'M7 7h10v10H7z',e=>{if(e.isTrusted)stopButton()?.click()});
  function updateControls() {
    const locked=busy||!!pending||waitingForAnswer;
    if(drafts.length<2)folded=false;
    preview.hidden=!folded;
    previewText.textContent=folded?(drafts[0].input.value.trim()||t('空白草稿','Empty draft')):'';
    drafts.forEach(({input,row,send},i)=>{
      const last=i===drafts.length-1;
      const singleBlank=(drafts.length===1||folded)&&!input.value;
      const wasHidden=row.hidden;
      row.hidden=folded&&!last;
      row.classList.toggle('blank',singleBlank);
      input.setAttribute('aria-label',t('问题草稿 ','Draft ')+(i+1));
      input.readOnly=pending?.input===input;
      send.disabled=locked||!input.value.trim();
      const remove=$<HTMLButtonElement>('.remove',row)!;
      remove.hidden=singleBlank||drafts.length===1;
      remove.disabled=input.readOnly;
      const enlarge=$<HTMLButtonElement>('.enlarge',row)!;
      enlarge.hidden=singleBlank;
      if(singleBlank&&row.classList.contains('large')){
        row.classList.remove('large');enlarge.setAttribute('aria-pressed','false');
        label(enlarge,t('放大编辑','Expand editor'));
      }
      if(i===0&&fold.parentElement!==send.parentElement)send.parentElement!.prepend(fold);
      if(last&&add.parentElement!==send.parentElement)send.parentElement!.prepend(add);
      if(wasHidden&&!row.hidden)size(input);
    });
    fold.hidden=drafts.length<2||folded;
    add.hidden=!drafts.length||!drafts[drafts.length-1].input.value.trim();
    if(locked && !note.isConnected) dock.append(note);
    if(locked && stopButton()){if(!stop.isConnected)dock.append(stop)}else stop.remove();
    if(!locked)note.remove();
  }

  const hasAttachments=(e:El)=>!!$('[data-testid^="attachment"],[data-testid="file-thumbnail"],[data-composer-attachment]',form(e))
    || all('input[type="file"]',form(e)).some(file=>(file as HTMLInputElement).files?.length);
  const sameText=(x:string,y:string)=>x.trim().replace(/\s+/gu,' ')===y.trim().replace(/\s+/gu,' ');
  const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
  function insert(e:El,text:string):boolean {
    nativeInsert=true;
    try {
      e.focus({preventScroll:true});
      // Focusing can restore the site's own unsent text or change the composer.
      if(document.activeElement!==e || route()!==key || content(e) || hasAttachments(e))return false;
      if(e instanceof HTMLTextAreaElement) {
        const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!;
        set.call(e,text);
        e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
      } else {
        // In a paragraph-based editor inserting a whole string converts each LF
        // into a paragraph boundary, which can duplicate blank lines.
        const lines=text.split('\n');
        for(let i=0;i<lines.length;i++){
          if(document.activeElement!==e)return false;
          if(i && !document.execCommand('insertLineBreak',false))return false;
          if(lines[i] && (document.activeElement!==e || !document.execCommand('insertText',false,lines[i])))return false;
        }
      }
      return true;
    } finally {nativeInsert=false}
  }
  let sendAttempt=0;
  async function submit(d:Draft) {
    const text=d.input.value, e=editor(), from=key;
    if(!active || !drafts.includes(d) || !text.trim() || pending || streaming() || waitingForAnswer || busy || from!==route())return;
    const attempt=++sendAttempt;
    const current=()=>attempt===sendAttempt && !disposed && active && key===from && route()===from && pending===d;
    if(!e||content(e)||hasAttachments(e)) {
      notify(t('原输入框有内容，已保留草稿。请返回原界面查看。','Check the original composer. Your draft is safe.'));
      return;
    }
    pending=d;updateControls();
    const previous=new Set(turns.map(x=>x.id));
    try {
      if(!insert(e,text)){
        if(current())closeReader(false);
        return;
      }
      // Inserting must not leave the caret in the hidden site composer.
      d.input.focus({preventScroll:true});
      if(document.activeElement===e) e.blur();
      for(let i=0;i<32;i++) {
        await delay(45);
        if(!current())return;
        const send=nativeSubmit(e);
        if(!e.isConnected||streaming()||editor()!==e||hasAttachments(e)||content(e)!==text.trim())break;
        if(!send||isStop(send)||!visible(send)||send.disabled||send.getAttribute('aria-disabled')==='true')continue;
        send.click(); // exactly once, only following a manual draft submission
        if(!current())return;
        for(let j=0;j<100;j++) {
          await delay(75);
          if(!current())return;
          const delivered=turns.find(x=>!previous.has(x.id)&&sameText(x.question,text));
          if(delivered) {
            lastSentId=delivered.id;
            waitingForAnswer=!delivered.answers.length;
            const shouldFocus=document.activeElement===e||document.activeElement===document.body||d.row.contains(shadow.activeElement);
            if(waitingForAnswer) {
              clearTimeout(answerTimer);
              answerTimer=window.setTimeout(()=>{
                if(waitingForAnswer && key===from && !streaming())closeReader(false);
              },15000);
            }
            const index=drafts.indexOf(d);
            pending=null;drop(d);
            if(shouldFocus)focusDraft(drafts[Math.min(index,drafts.length-1)]);
            return;
          }
        }
        break;
      }
      if(current()) {
        // A site change, timeout or blocked send must never trigger a retry.
        closeReader(false);editor()?.focus();
        entry.title=t('发送未确认，草稿已保留。请检查原对话。','Send not confirmed. Check the chat before retrying.');
      }
    } catch {
      if(current())closeReader(false);
    } finally {
      if(attempt===sendAttempt && pending===d){pending=null;updateControls()}
    }
  }

  type Card = {
    card:El; row:HTMLButtonElement; heading:El; expand:HTMLButtonElement;
    question:string; hit:[number,number]|null; measured:number;
  };
  function createCard(id:string):Card {
    const card=create('div','card');
    const row=create('button','turn');
    const heading=create('span');
    heading.id='prompt-'+(++nextCardId);
    row.type='button';row.dataset.tdTurn=id;row.dir='auto';
    row.append(heading);
    row.onclick=()=>{
      if(id!==selected)choose(id);
      if(narrow){resetSearch();setPanel(false)}
    };
    const expand=create('button','expand');
    expand.append(t('展开','More'),glyph('M6 9l6 6 6-6'));
    expand.dataset.tdExpand='';expand.hidden=true;
    expand.setAttribute('aria-controls',heading.id);
    expand.setAttribute('aria-expanded','false');
    const item:Card={row,heading,card,expand,question:'',hit:null,measured:0};
    expand.onclick=()=>{
      for(const animation of card.getAnimations())animation.cancel();
      const full=!card.classList.contains('full');
      const before=card.getBoundingClientRect(),box=nav.getBoundingClientRect();
      setExpanded(item,full);
      if(item.hit)paintMatch(item);
      card.classList.toggle('tall',full&&card.offsetHeight>nav.clientHeight-16);
      const after=card.getBoundingClientRect();
      // Move the list only as far as needed to expose the rest of this card.
      if(full&&after.bottom>box.bottom)nav.scrollTop+=Math.min(Math.max(0,after.top-box.top-8),after.bottom-box.bottom+8);
      if(!full&&after.top<box.top)nav.scrollTop+=after.top-box.top-8;
      const delta=after.height-before.height;
      if(Math.abs(delta)<box.height/2&&!reduced.matches&&after.top===before.top){
        for(let sibling=card.nextElementSibling;sibling;sibling=sibling.nextElementSibling){
          if(sibling.getBoundingClientRect().top>box.bottom+Math.abs(delta))break;
          sibling.animate([{transform:'translateY('+(-delta)+'px)'},{transform:'none'}],{duration:155,easing:'ease-out'});
        }
        card.animate([{height:before.height+'px',overflow:'hidden'},{height:after.height+'px',overflow:'hidden'}],
          {duration:155,easing:'ease-out'});
      }
      updateUnread();
    };
    card.append(row,expand);
    return item;
  }
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function setExpanded({card,expand}:Card,full:boolean){
    card.classList.toggle('full',full);
    if(!full)card.classList.remove('tall');
    expand.setAttribute('aria-expanded',String(full));
    expand.firstChild!.nodeValue=full?t('收起','Less'):t('展开','More');
  }
  function measureCards() {
    if(!active||aside.hidden)return;
    // A streaming answer or a draft growing by one line need not reflow every card.
    const metric=nav.clientWidth-2*Math.round(parseFloat(getComputedStyle(nav).paddingLeft))+(innerHeight>800?1000:0);
    const dirty=[...rows.values()].filter(r=>!r.card.hidden&&r.measured!==metric);
    if(!dirty.length)return;
    const full=dirty.map(({card})=>card.classList.contains('full'));
    const anchor=nav.scrollTop;
    for(const item of dirty){
      item.card.classList.remove('clipped','full');
      if(item.hit)item.heading.textContent=item.question;
    }
    const clipped=dirty.map(({heading})=>heading.scrollHeight>heading.clientHeight+1);
    dirty.forEach((item,i)=>{
      item.measured=metric;
      item.expand.hidden=!clipped[i];
      item.card.classList.toggle('clipped',clipped[i]);
      setExpanded(item,full[i]&&clipped[i]);
      if(item.hit)paintMatch(item);
    });
    updateLongCards();
    nav.scrollTop=anchor;
  }
  function updateLongCards(){
    const limit=nav.clientHeight-16;
    const cards=all('.card.full:not([hidden])',nav);
    const tall=cards.map(card=>$('.turn span',card)!.offsetHeight+24>limit);
    cards.forEach((card,i)=>card.classList.toggle('tall',tall[i]));
  }
  function updateUnread() {
    if(!active)return;
    const hasUnread=unseen.size>0;
    if(pick.classList.contains('has-unread')!==hasUnread){
      pick.classList.toggle('has-unread',hasUnread);
      restore.classList.toggle('has-unread',hasUnread);
      label(pick,hasUnread?t('选择问题，有新回答','Choose a question, new reply'):t('选择问题','Choose a question'));
      label(restore,hasUnread?t('显示问题栏，有新回答','Show questions, new reply'):t('显示问题栏','Show questions'));
    }
    const latest=unseen.size?[...unseen].pop():undefined;
    const card=latest&&rows.get(latest)?.card;
    if(!card||aside.hidden){newest.hidden=true;return}
    const box=nav.getBoundingClientRect();
    const rect=!card.hidden?card.getBoundingClientRect():null;
    newest.hidden=!!(rect&&rect.top<box.bottom-22&&rect.bottom>box.top+22);
    if(!newest.hidden)newest.textContent=t('新回答','New reply')+(rect&&rect.bottom<=box.top+22?' ↑':' ↓');
  }
  nav.addEventListener('scroll',updateUnread,{passive:true});
  function renderTurns(focus=false) {
    const ids=new Set(turns.map(turn=>turn.id));
    let remeasure=focus;
    for(const [id,{card}] of rows) if(!ids.has(id)) {
      card.remove();rows.delete(id);unseen.delete(id);positions.delete(id);remeasure=true;
    }
    turns.forEach(({id,question},i)=>{
      let parts=rows.get(id);
      if(!parts) {parts=createCard(id);rows.set(id,parts)}
      const {card,row,heading}=parts;
      if(nav.children[i]!==card)nav.insertBefore(card,nav.children[i]||null);
      if(parts.question!==question) {
        parts.question=question;heading.textContent=question;parts.measured=0;remeasure=true;
      }
      const current=String(id===selected);
      if(row.getAttribute('aria-current')!==current)row.setAttribute('aria-current',current);
      card.classList.toggle('selected',id===selected);
      row.classList.toggle('new',unseen.has(id));
      row.classList.toggle('busy',busy&&i===turns.length-1);
    });
    const title=turns.find(x=>x.id===selected)?.question??'';
    if(pickText.textContent!==title)pickText.textContent=title;
    if(remeasure){filterQuestions();measureCards()}
    if(focus)revealSelected();
    updateUnread();
  }
  function show() {
    for (const el of tagged)if(!el.isConnected)tagged.delete(el);
    for (const turn of turns) {
      tag(turn.user,'hidden');
      for (const answer of turn.answers) {
        tag(answer,'hidden',turn.id!==selected);
        tag(answer,'answer',turn.id===selected);
      }
    }
    const view=turns.find(x=>x.id===selected);
    const waiting=t('等待回答…','Waiting for a reply…');
    if(view && !view.answers.length)notify(waiting);
    else if(status.textContent===waiting)status.textContent='';
  }
  function choose(id:string) {
    if(!active||!scroller)return;
    rememberPosition();
    selected=id;
    unseen.delete(id);
    show();
    renderTurns();
    restorePosition();
  }
  function findScroll(el:El) {
    let p=el.parentElement;
    while(p && p!==document.body) {
      if(/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
      p=p.parentElement;
    }
    return null;
  }
  function dark() {
    const light=html.classList.contains('light') || html.dataset.theme==='light';
    return !light && (html.classList.contains('dark') || html.dataset.theme==='dark'
      || getComputedStyle(html).colorScheme==='dark' || matchMedia('(prefers-color-scheme: dark)').matches);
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
    const available=innerWidth-left;
    if(available<310||innerHeight<340)return null;
    const compact=innerWidth<720||available<724;
    const max=Math.min(480,available-470);
    const preferred=customWidth||Math.min(386,Math.max(290,innerWidth*.2475));
    const width=compact?Math.min(356,available-44):Math.round(Math.min(max,preferred));
    const chrome=$('[data-ds-top-chrome]') || $('header',root);
    const top=chrome?Math.min(84,Math.max(0,Math.round(chrome.getBoundingClientRect().bottom))):0;
    return {left,width,top,compact,max};
  }
  function geometry() {
    const area=main&&layout(main);
    if(!area)return false;
    const {left,width,top,compact,max}=area;
    if(!active)panelOpen=!compact;
    else if(narrow!==compact){
      const editing=shadow.activeElement instanceof HTMLTextAreaElement||shadow.activeElement===query;
      panelOpen=!compact||editing;
    }
    narrow=compact;
    host.toggleAttribute('data-narrow',compact);
    html.style.setProperty('--td-top',top+'px');
    // A floating native sidebar may cover the left part of a full-width main.
    const overlay=useDoc?0:Math.max(0,left-Math.round(main!.getBoundingClientRect().left));
    html.style.setProperty('--td-space',(overlay+(!narrow&&panelOpen?width:0))+'px');
    html.style.setProperty('--td-gutter',narrow?'0px':'26px');
    html.style.setProperty('--td-left',left+'px');
    html.style.setProperty('--td-bottom',narrow?'60px':'0px');
    html.style.setProperty('--td-bg',getComputedStyle(document.body).backgroundColor);
    aside.style.width=width+'px';
    aside.hidden=!panelOpen;
    shade.hidden=!narrow||!panelOpen;
    restore.hidden=narrow||panelOpen;
    handle.hidden=narrow;
    handle.setAttribute('aria-valuemin','254');
    handle.setAttribute('aria-valuemax',String(max));
    handle.setAttribute('aria-valuenow',String(width));
    bar.hidden=!narrow;
    collapse.hidden=narrow||!panelOpen;
    utility.hidden=false;
    if(active&&scroller)restorePosition();
    return true;
  }
  function revealSelected(){
    if(!aside.hidden)rows.get(selected)?.card.scrollIntoView({block:'nearest'});
  }
  function setPanel(show:boolean){
    if(!active)return;
    rememberPosition();
    panelOpen=show;
    if(!geometry()){closeReader(false);return}
    if(show) {
      measureCards();revealSelected();updateUnread();
      for(const d of drafts)size(d.input);
    } else if(narrow)pick.focus({preventScroll:true});
    else restore.focus({preventScroll:true});
  }
  function resizeReader(){
    if(active&&!geometry())closeReader(false);
    if(active) {
      measureCards();
      for(const d of drafts)size(d.input);
      const focused=drafts.find(d=>d.input===shadow.activeElement);
      if(focused)focusDraft(focused);
      updateUnread();
    }
    schedule();
  }
  function open(){
    if(active||disposed)return;
    const e=editor();
    main=$('main[data-slot="conversation"],main#main,main');
    if(!main||!e||!key||key!==route())return;
    const next=collect(main);
    if(!next.length||!next.some(x=>x.answers.length)) {
      entry.hidden=true;
      return;
    }
    turns=next;
    const oldScroll=findScroll(turns[0].user);
    useDoc=!oldScroll || oldScroll===main;
    scroller=useDoc?main:oldScroll;
    if(!scroller || !geometry()){entry.hidden=true;return}
    label(entry,t('按问题阅读 · Turndeck','Read by question · Turndeck'));
    savedX=Math.max(0,Math.round(main.getBoundingClientRect().left));
    originalDocY=window.scrollY;
    beforeScroll=scroller.scrollTop;
    const selectedBefore=turns.find(turn=>turn.id===selected);
    const initial=selectedBefore || turns.find(turn=>turn.answers.some(el=>{
      const b=el.getBoundingClientRect();return b.bottom>100 && b.top<innerHeight*.5;
    })) || turns.at(-1)!;
    if(!selectedBefore) {
      const first=initial.answers[0];
      if(first) positions.set(initial.id,{width:scroller.clientWidth,
        y:Math.max(0,(oldScroll?.getBoundingClientRect().top||60)-first.getBoundingClientRect().top)});
    }
    active=true;
    html.dataset.tdActive=useDoc?'document':'classic';
    tag(main,useDoc?'document':'classic');
    tag(scroller,'scroll');
    composer=e.closest('footer[data-ds-composer],#thread-bottom-container')||form(e);
    tag(composer,'form');
    entry.hidden=true;
    busy=streaming();watchReply();
    if(!drafts.length)void loadDrafts();
    for(const d of drafts)size(d.input);
    selected='';
    choose(initial.id);
    scroller.addEventListener('scroll',rememberPosition,{passive:true});
    if(scroller.scrollTop>0){appliedScroll=-1;rememberPosition()}
    revealSelected();
    updateControls();
    if(content(e))notify(t('原输入框已有内容，返回原界面可继续编辑','Your native draft is preserved in the original view.'));
  }
  function closeReader(focus:boolean) {
    if(!active)return;
    rememberPosition();
    scroller?.removeEventListener('scroll',rememberPosition);
    appliedScroll=-1;
    active=false;streamObserver.disconnect();
    clearTimeout(answerTimer);waitingForAnswer=false;
    delete html.dataset.tdActive;
    for(const el of tagged) for(const name of ['document','classic','scroll','form','hidden','answer'])el.removeAttribute('data-td-'+name);
    tagged.clear();
    for(const prop of ['--td-left','--td-space','--td-top','--td-bg','--td-bottom','--td-gutter'])html.style.removeProperty(prop);
    aside.hidden=utility.hidden=bar.hidden=shade.hidden=restore.hidden=true;
    menu(false);resetSearch();entry.hidden=false;
    if(scroller?.isConnected && route()===key) {
      scroller.scrollTop=beforeScroll;
      if(useDoc)window.scrollTo({top:originalDocY,behavior:'instant'});
      // Explicitly returning should reveal the passage being read. A safety
      // fallback or opening the original composer keeps the site's position.
      const current=focus&&turns.find(turn=>turn.id===selected);
      if(current&&current.user.isConnected){
        const place=positions.get(selected), anchor=place?.anchor;
        const line=anchor&&lineTop(anchor);
        const scroll=useDoc&&getComputedStyle(scroller).overflowY==='visible'?window:scroller;
        const top=scroll===window?60:scroller.getBoundingClientRect().top;
        const target=anchor&&line!==undefined?line-anchor.dy:
          place?.y&&current.answers.length?current.answers[0].getBoundingClientRect().top+place.y:
          current.user.getBoundingClientRect().top-8;
        scroll.scrollBy({top:target-top,behavior:'instant'});
      }
    }
    if(focus) entry.focus({preventScroll:true});
    main=scroller=composer=null;
    clearTimeout(noticeTimer);status.textContent='';
    pending=null;
  }
  function refresh() {
    refreshFrame=0;
    if(disposed)return;
    try {
      const path=route();
      if(key!==path) {
        closeReader(false);
        key=path;readEpoch++;selected='';lastSentId='';waitingForAnswer=false;
        turns=[];drafts=[];rows.clear();unseen.clear();positions.clear();
        folded=false;preview.hidden=newest.hidden=empty.hidden=true;
        previewText.textContent=pickText.textContent=query.value='';
        group.replaceChildren();dock.replaceChildren(newest);nav.replaceChildren(empty);
      }
      const e=editor();
      const m=$('main[data-slot="conversation"],main#main,main');
      const night=dark();
      if(host.hasAttribute('data-dark')!==night) {
        host.toggleAttribute('data-dark',night);
        if(active)geometry();
      }
      if(!key||!m||!e||!$(selector,m)||innerWidth<310||innerHeight<340) {
        closeReader(false); entry.hidden=true;return;
      }
      if(!active) {
        entry.hidden=!layout(m) || !$('[data-message-author-role="assistant"],[data-message-role="assistant"],[data-turn="assistant"]',m);
        return;
      }
      if(m!==main || !scroller?.isConnected || !composer?.contains(e)) {closeReader(false);schedule();return}
      const next=collect(m);
      if(!next.length || !next.some(x=>x.id===selected)) {closeReader(false);return}
      const changes=next.length!==turns.length || next.some((x,i)=>{
        const y=turns[i];
        return x.user!==y.user||x.id!==y.id||x.question!==y.question||x.answers.length!==y.answers.length||x.answers.some((a,j)=>a!==y.answers[j]);
      });
      const generation=streaming();
      if(changes) {
        // A batch usually means restored history. Only one new turn appended
        // after the previous tail counts as an incoming reply.
        const last=next.at(-1)!;
        if(next.at(-2)?.id===turns.at(-1)?.id&&last.id!==selected&&!rows.has(last.id))unseen.add(last.id);
        turns=next;watchReply();
        show();
      }
      if(changes||busy!==generation||waitingForAnswer) {
        busy=generation;
        if(waitingForAnswer && (!turns.some(x=>x.id===lastSentId) || turns.some(x=>x.id===lastSentId&&x.answers.length) || generation)){
          clearTimeout(answerTimer);waitingForAnswer=false;
        }
        const nearEnd=nav.scrollHeight-nav.clientHeight-nav.scrollTop<32;
        renderTurns();updateControls();
        if (nearEnd && pending && changes && unseen.has(turns.at(-1)!.id)) {
          nav.scrollTop=nav.scrollHeight;
          updateUnread();
        }
      }
    } catch {closeReader(false);entry.hidden=true}
  }
  function schedule(){if(!refreshFrame&&!disposed)refreshFrame=requestAnimationFrame(refresh)}
  // Streaming text changes within a known answer do not affect the question list.
  const streamObserver=new MutationObserver(records=>{
    if(records.some(r=>r.oldValue?.split(' ').includes('result-streaming')
      || (r.target as Element).classList.contains('result-streaming')))schedule();
  });
  function watchReply(){
    streamObserver.disconnect();
    if(active)for(const el of turns.at(-1)?.answers??[])
      streamObserver.observe(el,{subtree:true,attributeFilter:['class'],attributeOldValue:true});
  }
  const observer = new MutationObserver(records=>{
    for (const record of records) {
      const node=record.target;
      if(!(node instanceof HTMLElement))continue;
      if(record.attributeName==='aria-expanded' && node.getAttribute('aria-controls')==='ds-sidebar') {
        requestAnimationFrame(resizeReader);
        clearTimeout(resizeTimer);resizeTimer=window.setTimeout(resizeReader,350);
      }
      if (record.type==='childList' && node.closest('[data-td-answer], [data-message-role="assistant"], [data-turn="assistant"]')) {
        if(![...record.addedNodes,...record.removedNodes].some(child=>child instanceof Element &&
          (child.matches('.result-streaming') || child.querySelector('.result-streaming'))))continue;
      }
      schedule();
    }
  });
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,
    attributeFilter:['aria-expanded','data-testid','data-message-complete','data-turn','data-message-role','data-is-streaming','aria-label','data-streaming','data-stop-generating']});
  observer.observe(html,{attributes:true,attributeFilter:['class','data-theme','lang']});
  window.addEventListener('resize',resizeReader,listen);
  let previousWidth=0;
  const panelSize=new ResizeObserver(([entry])=>{
    if(previousWidth!==entry.contentRect.width){previousWidth=entry.contentRect.width;measureCards()}
    else if(active&&!aside.hidden)updateLongCards();
    updateUnread();
  });
  panelSize.observe(nav);
  document.addEventListener('transitionend',event=>{
    if(event.target instanceof HTMLElement && event.target.matches('#ds-sidebar, :has(> #ds-sidebar)'))resizeReader();
  },listen);
  window.addEventListener('popstate',schedule,listen);
  window.addEventListener('pageshow',schedule,listen);
  document.addEventListener('focusin',event=>{
    if(active && !pending && !nativeInsert && event.target===editor())closeReader(false);
  },listen);
  function dismissMenu(event:Event){
    if(!choices.hidden&&!event.composedPath().includes(utility))menu(false);
  }
  document.addEventListener('pointerdown',dismissMenu,listen);
  document.addEventListener('focusin',dismissMenu,listen);
  document.addEventListener('keydown',event=>{
    if(!active||event.key!=='Escape'||event.isComposing||event.defaultPrevented)return;
    if(!choices.hidden){menu(false);more.focus()}
    else if(!search.hidden)clearSearch.click();
    else if(narrow&&panelOpen)setPanel(false);
    else if(event.target===host)closeReader(true);
  },listen);
  host.addEventListener('turndeck:dispose',()=>{
    closeReader(false);disposed=true;
    clearTimeout(resizeTimer);observer.disconnect();panelSize.disconnect();live.abort();cancelAnimationFrame(refreshFrame);host.remove();
  },{once:true});
  refresh();
})();
