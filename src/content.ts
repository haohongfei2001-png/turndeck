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
    for(const name of ['document','classic','scroll','form','hidden','answer']){
      const attr='data-td-'+name;
      document.querySelectorAll('['+attr+']').forEach(el=>el.removeAttribute(attr));
    }
  }
  type El = HTMLElement;
  type Turn = {id: string; question: string; user: El; answers: El[]; promptId?: string; replyId?: string;
    assistant?: El; segments?: El[]; response?: 'waiting'|'ready'|'failed'};
  type Draft = {expires:number; quote?:Quote|null; order: number; row: El; input: HTMLTextAreaElement; send: HTMLButtonElement};
  type Session = {id?:string; sendMessage(message: unknown): Promise<unknown>};
  const runtime = (globalThis as typeof globalThis & {chrome?: {runtime?: Session}}).chrome?.runtime;
  const extensionId=runtime?.id;
  const $ = <E extends El = El>(s: string, within: ParentNode = document) => within.querySelector<E>(s);
  const all = (s: string, within: ParentNode = document) => [...within.querySelectorAll<El>(s)];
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
  style.textContent = `
    :host { all:initial; color-scheme:light;
      --bg:#fff; --ink:#202229; --body:#40434b; --muted:#59616f; --sub:#636b79;
      --rule:#ebebed; --edge:#dcdde1; --surface:#fff; --shade:#f5f6f8; --hover:#17223b0e;
      --sel:#edf2fd; --accent:#36589f; --dot:#526fb7; --on:#fff; --danger:#ad352b;
      --shadow:0 1px 2px #17223b08,0 4px 14px #17223b06;
      --float:0 1px 4px #17223b0b,0 10px 36px #17223b1c;
      --pad:clamp(12px,1vw,18px); --inset:16px;
      font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans CJK SC",sans-serif;
      color:var(--ink); -webkit-font-smoothing:antialiased; text-align:start; }
    :host([data-dark]) { color-scheme:dark;
      --bg:#202020; --ink:#f5f6f8; --body:#d2d2d6; --muted:#b3b9c7; --sub:#a8afbe;
      --rule:#353538; --edge:#48484c; --surface:#2c2c2f; --shade:#2b2b2e; --hover:#eaf0ff10;
      --sel:#2c3851; --accent:#b2c9ff; --dot:#99b8fc; --on:#1d294c; --danger:#ffaba4;
      --shadow:0 2px 6px #0002; --float:0 1px 4px #0002,0 8px 32px #0005 }
    * { box-sizing:border-box; scrollbar-width:thin; scrollbar-color:transparent transparent }
    *:hover { scrollbar-color:color-mix(in srgb,var(--muted) 26%,transparent) transparent }
    [hidden] { display:none!important }
    button,input,textarea { appearance:none; font:inherit; border:none; background:none; color:inherit;
      padding:0; margin:0; min-width:0 }
    button { cursor:pointer; border-radius:8px; transition:background-color .13s,color .13s,opacity .13s; touch-action:manipulation }
    button:enabled:hover { background:var(--hover); color:var(--ink) }
    button:enabled:active { background-color:color-mix(in srgb,var(--muted) 15%,transparent); transition:none }
    button:focus-visible,.resize-handle:focus-visible { outline:2px solid var(--dot); outline-offset:-2px }
    button:disabled { cursor:default; opacity:.4 }
    svg { display:block; width:18px; height:18px; fill:none; stroke:currentColor;
      stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; flex:none }
    .icon { width:32px; height:32px; flex:none; display:grid; place-items:center; color:var(--muted) }
    .entry { position:fixed; right:12px; top:calc(45% - 18px); width:36px; height:36px;
      z-index:30; background:var(--surface); border:1px solid var(--edge); border-radius:12px;
      box-shadow:var(--shadow); color:var(--muted) }
    .entry:enabled:hover { background:var(--sel); color:var(--accent) }
    .entry:after { content:attr(aria-label); position:absolute; right:calc(100% + 8px);
      background:var(--ink); color:var(--surface); font-size:13px; line-height:20px; padding:5px 10px;
      border-radius:9px; white-space:nowrap; opacity:0; pointer-events:none; transition:opacity .12s }
    .entry:is(:focus-visible,:hover):after { opacity:1 }
    .send-notice:not(:empty) { position:fixed; z-index:31; right:14px; top:calc(45% + 26px);
      width:min(280px,90vw); padding:10px 13px; background:var(--surface); color:var(--ink);
      border:1px solid var(--edge); border-radius:12px; box-shadow:var(--shadow); pointer-events:none }
    aside { position:fixed; z-index:34; top:var(--td-top); left:var(--td-left); bottom:0; display:flex;
      flex-direction:column; background:var(--bg); border-right:1px solid var(--rule);
      isolation:isolate; container-type:inline-size }
    .resize-handle { position:absolute; top:0; right:-4px; bottom:0; width:8px; touch-action:none; cursor:col-resize }
    .resize-handle:after { content:""; position:absolute; inset:0 3px; transition:background .14s .08s }
    .resize-handle:hover:after,.resize-handle:active:after { background:color-mix(in srgb,var(--dot) 60%,transparent) }
    .tools,.dock,.search,.mobile-bar { display:flex; align-items:center; gap:4px }
    .search { background:var(--surface); margin:var(--pad) var(--pad) 0; padding:0 4px 0 13px; height:40px;
      border-radius:12px; flex:none; color:var(--sub); box-shadow:0 0 0 1px var(--edge) }
    .search:focus-within { box-shadow:0 0 0 1px var(--dot),0 0 0 4px color-mix(in srgb,var(--dot) 8%,transparent) }
    .search:focus-within>svg { color:var(--accent) }
    .search input { outline:none; flex:1; margin-left:4px; color:var(--ink) }
    .search svg { width:17px; height:17px }
    .empty { padding:20px 12px; color:var(--muted); text-align:center }
    nav,.drafts { overflow:auto; overscroll-behavior:contain; scroll-padding-block:6px }
    nav { padding:var(--pad); flex:1; overflow-anchor:none; min-height:48px; scrollbar-width:none }
    /* Resting cards share the reading surface. Keep the same hit area in every state. */
    .card { position:relative; --card:var(--bg); background:var(--card); --vertical:10px;
      border-radius:11px; margin:0 0 8px; transition:background-color .12s }
    .card.deferred { content-visibility:auto; contain-intrinsic-block-size:auto 52px; overflow:clip }
    .card:has(+ .empty) { margin-bottom:0 }
    @media (hover:hover) {
      .card:hover { --card:var(--shade) }
      .card.selected:hover { --card:color-mix(in srgb,var(--dot) 6%,var(--sel)) }
    }
    .card.selected { --card:var(--sel) }
    .card:has(.turn:active) { --card:color-mix(in srgb,var(--muted) 13%,var(--bg)); transition:none }
    .card.selected:before { content:""; position:absolute; left:0; top:0; bottom:0; margin:auto;
      width:3px; height:50%; max-height:38px; border-radius:4px; background:var(--dot); pointer-events:none }
    .card.selected.full:before { top:var(--vertical); bottom:auto }
    .turn,.turn:enabled:is(:hover,:active) { display:block; text-align:start; width:100%; padding:var(--vertical) var(--inset);
      color:var(--body); background:none; font-size:15px; line-height:24px; overflow-wrap:anywhere;
      border-radius:inherit; line-break:strict; text-wrap:pretty }
    .card:is(:hover,.selected) .turn { color:var(--ink) }
    .turn span { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3;
      white-space:pre-wrap; overflow:hidden }
    /* Only the last line yields space to the independent disclosure. */
    .clipped:not(.full) span:before { content:""; float:right; width:60px; height:calc(3lh - 1px);
      shape-outside:inset(2lh 0 0 0) }
    .card.full span { display:block }
    .card.full:not(.tall) span:after { content:""; display:inline-block; width:60px; height:1px }
    .expand { position:absolute; right:calc(var(--inset) - 6px); bottom:calc(var(--vertical) - 4px);
      font-size:13px; height:32px; display:flex; align-items:center; gap:2px; color:var(--muted); padding:0 5px }
    mark { background:color-mix(in srgb,#efb928 40%,transparent); color:inherit; border-radius:3px }
    .card:is(.full,:has(.material)) { display:grid; grid-template-columns:minmax(0,1fr) }
    .card:is(.full,:has(.material)) :is(.turn,.expand) { grid-area:1 / 1 }
    .card:is(.full,:has(.material)) .expand { position:static; align-self:end; justify-self:end;
      margin:0 calc(var(--inset) - 6px) calc(var(--vertical) - 4px) 0 }
    .card.full:not(.tall) .turn:dir(rtl)+.expand { justify-self:start; margin-inline:calc(var(--inset) - 6px) 0 }
    .card.full.tall .turn { padding-bottom:46px }
    .card.full.tall .expand { position:sticky; bottom:4px; height:36px; min-width:56px;
      justify-content:center; margin-top:32px; isolation:isolate }
    /* The fade can cover the column. Only the visible control may collapse it. */
    .card.full.tall .expand:before { content:""; position:absolute; inset:-9px -24px -16px -100vw;
      background:linear-gradient(transparent,var(--card) 10px); pointer-events:none; z-index:-1 }
    .card.full.tall { overflow:clip }
    .selected .expand,.expand:enabled:hover { color:var(--accent) }
    .expand:enabled:hover { text-decoration:underline; text-underline-offset:3px }
    .expand svg { width:14px; height:14px; transition:transform .15s }
    .full .expand svg { transform:rotate(180deg) }
    .turn.new:before,.turn.busy:before { content:""; position:absolute; right:4px; top:calc(var(--vertical) + 8px);
      box-sizing:border-box; width:8px; height:8px; background:var(--dot); border-radius:50% }
    .awaiting { position:fixed; z-index:28; top:calc(var(--td-top) + 58px); right:30px;
      color:var(--muted); text-align:center }
    .has-progress:before { content:""; position:absolute; left:1px; top:2px;
      box-sizing:border-box; width:8px; height:8px; border-radius:50%; border:2px solid var(--dot);
      background:var(--surface); animation:breathe 1.6s ease-in-out infinite }
    .turn.busy:before { animation:breathe 1.6s ease-in-out infinite; border:2px solid var(--dot); background:var(--card) }
    @keyframes breathe { 50% { opacity:.54 } }
    .write { position:relative; max-height:55%; display:flex; flex-direction:column; min-height:0;
      padding:6px var(--pad) var(--pad) }
    .write:before { content:""; position:absolute; bottom:100%; left:1px; right:0; height:12px;
      pointer-events:none; background:linear-gradient(transparent,var(--bg)) }
    .drafts { padding:4px; margin:0 -4px -4px; display:flex; flex-direction:column; gap:8px; overflow-anchor:none }
    .draft { display:flex; align-items:center; flex-wrap:wrap; gap:6px 4px;
      background:var(--surface); border:1px solid var(--edge); border-radius:16px;
      padding:9px; flex:none; box-shadow:var(--shadow); transition:border-color .14s,box-shadow .14s }
    .draft:focus-within { border-color:var(--dot) }
    /* One editing surface, with the group actions outside the scroll area. */
    .drafts.multiple { margin:0; padding:0; gap:0; border-radius:16px;
      background:var(--surface); box-shadow:inset 0 0 0 1px var(--edge),var(--shadow) }
    .multiple .draft { position:relative; border-radius:0; border-color:transparent;
      box-shadow:none; background:none; transition:background-color .12s }
    .multiple .draft:focus-within { background:color-mix(in srgb,var(--dot) 7%,transparent) }
    .multiple .draft:not([hidden]) ~ .draft:before { content:""; position:absolute;
      left:calc(var(--inset) - 1px); right:calc(var(--inset) - 1px); top:-1px; height:1px; background:var(--rule) }
    .multiple .draft:not(:focus-within) textarea { color:var(--body) }
    .multiple .draft:focus-within:after { content:""; position:absolute; width:3px;
      height:24px; left:-1px; top:14px; border-radius:2px; background:var(--dot) }
    .draft,.tools { cursor:text }
    textarea { outline:none; resize:none; display:block; width:100%; line-height:24px; font-size:15px;
      padding:0 calc(var(--inset) - 10px); min-height:24px; max-height:18vh; caret-color:var(--accent) }
    textarea::placeholder,input::placeholder { color:var(--sub); opacity:1 }
    .quote { display:flex; flex:1 0 100%; min-width:0; align-items:center; gap:6px; margin:0 0 2px; padding-left:10px;
      border-left:2px solid var(--dot); color:var(--muted); font-size:13px; line-height:19px }
    .quote span { flex:1; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2;
      overflow:hidden; overflow-wrap:anywhere; white-space:pre-wrap }
    .quote svg { width:15px; height:15px }
    .tools { flex:1 0 auto; gap:0; justify-content:flex-end }
    .tools .enlarge { margin-right:auto }
    .tools [data-td-add] { color:var(--ink) }
    .tools .icon { width:29px }
    .tools .icon:not(.send) svg { width:17px; height:17px }
    .tools .remove:enabled:hover { color:var(--danger) }
    .tools .send { margin-left:4px; background:var(--ink); color:var(--surface); border-radius:50%; width:34px; height:34px }
    .tools .send:enabled:hover { background:var(--accent); color:var(--on) }
    .tools .send svg { stroke-width:2.15 }
    .tools .send:disabled { background:var(--rule); color:var(--sub); opacity:1 }
    /* Let the browser keep short drafts on one line. When the text no longer fits,
       the whole control group moves below, leaving the full line for writing. */
    @supports (field-sizing:content) {
      textarea { field-sizing:content; width:max-content; max-width:100%; flex:1000 0 auto }
      .draft:is(.large,.multiline) textarea { flex-basis:100% }
    }
    @supports not (field-sizing:content) {
      .draft:has(textarea:placeholder-shown) textarea { flex:1 }
    }
    @media (hover:hover) and (pointer:fine) {
      .draft:not(:hover,:focus-within) :is(.remove,.enlarge) { opacity:0 }
      .draft:is(:hover,:focus-within) :is(.remove,.enlarge) { transition:none }
      .multiple .draft:not(:hover,:focus-within) .send:enabled { background:var(--shade); color:var(--muted) }
    }
    .draft-preview { display:flex; align-items:baseline; gap:10px; width:100%; text-align:start;
      padding:8px var(--inset); color:var(--body); border-radius:10px; margin-bottom:4px; flex:none }
    .draft-preview small { font-size:12px; color:var(--accent); flex:none }
    .draft-preview span,.pick span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .status { color:var(--muted); margin:0 4px 6px; font-size:13px; overflow-wrap:anywhere }
    .status:empty { display:none }
    .dock { color:var(--muted); font-size:12px; flex:none; flex-wrap:wrap; margin-bottom:5px; gap:2px 6px }
    .draft-actions { display:flex; align-items:center; margin-left:auto; gap:4px; order:1 }
    .draft-actions .icon { height:30px }
    .draft-actions [data-td-add] { color:var(--ink) }
    .draft-actions:has([data-td-add][hidden]) { padding-right:36px }
    .draft-actions .fold-drafts { display:flex; width:auto; gap:4px; padding:0 6px; font-weight:500 }
    .fold-drafts svg { width:15px }
    .settings,.need,.material,.older { display:flex; align-items:center; color:var(--accent);
      font-size:13px; max-width:100%; min-height:30px; padding:4px 8px; gap:6px; overflow-wrap:anywhere }
    .configuration { display:flex; align-items:center; min-width:0; flex:1 1 120px; gap:2px }
    .settings { display:block; color:var(--muted); text-align:start; white-space:nowrap;
      text-overflow:ellipsis; overflow:hidden; padding-inline:6px }
    .settings:enabled:hover { background:var(--shade) }
    .need { font-weight:550; background:var(--sel) }
    .material { justify-self:start; margin:0 6px 6px 8px }
    .material canvas { height:32px; width:38px; object-fit:cover; border-radius:6px }
    .turn.needs:after { content:'!';position:absolute;top:6px;right:6px;color:var(--accent);font-weight:bold }
    .dock:not(:has(> :not([hidden]))) { display:none }
    .has-unread:after { content:""; width:7px; height:7px; position:absolute; top:4px; right:4px;
      background:var(--dot); border-radius:50%; box-shadow:0 0 0 2px var(--bg) }
    .newest { color:var(--accent); font-weight:550; border-radius:10px; background:var(--sel);
      padding:5px 10px; white-space:nowrap; margin-right:auto }
    .undo,.retry { font-weight:550; padding:5px 6px; color:var(--accent) }
    .utilities,.restore { position:fixed; top:calc(var(--td-top) + 10px); right:10px; z-index:32 }
    .restore { left:calc(var(--td-left) + 6px); right:auto }
    .more,.restore { width:34px; height:34px; border-radius:10px; background:var(--td-bg) }
    .more[aria-expanded=true] { background:var(--shade); color:var(--ink) }
    .choices { max-height:calc(100dvh - var(--td-top) - 64px); overflow-y:auto; position:absolute; top:40px; right:0; width:max-content; min-width:182px; padding:5px;
      background:var(--surface); border:1px solid var(--edge); border-radius:14px; box-shadow:var(--float) }
    .choices button { display:flex; width:100%; height:40px; justify-content:flex-start; gap:11px;
      padding:10px; color:var(--ink); align-items:center; border-radius:9px }
    .choices svg { color:var(--muted) }
    .choices button:last-child { margin-top:7px; position:relative }
    .choices button:last-child:before { content:""; position:absolute; left:10px; right:10px; top:-4px; height:1px; background:var(--rule) }
    .dismiss { position:absolute; top:10px; left:calc(100% + 5px); width:34px; height:34px;
      color:var(--ink); border-radius:50%; background:var(--surface); box-shadow:var(--shadow) }
    .dismiss:enabled:hover { background:var(--bg); color:var(--accent) }
    .shade { position:fixed; inset:0; background:#0d122052; z-index:33 }
    .mobile-bar { position:fixed; bottom:0; left:var(--td-left); right:0; z-index:31; padding:8px 54px 8px 10px;
      border-top:1px solid var(--rule); background:var(--surface); gap:6px; height:60px }
    .mobile-bar button { height:40px; border-radius:12px; gap:9px; padding:0 12px }
    .passages { display:flex; align-items:center; color:var(--muted); font-size:12px; font-variant-numeric:tabular-nums }
    .passages .icon { padding:0 }
    .passages output { min-width:44px; text-align:center; white-space:nowrap; padding:0 4px }
    .dock .passages { margin-inline-start:auto }
    .pick { position:relative; flex:1; display:flex; align-items:center; background:var(--shade); color:var(--ink) }
    .pick svg { color:var(--accent) }
    .pencil { width:40px; background:var(--sel); color:var(--accent) }
    :host([data-narrow]) .utilities { top:auto; bottom:13px }
    :host([data-narrow]) .choices { top:auto; bottom:42px }
    :host([data-narrow]) aside { box-shadow:var(--float) }
    aside { --room:calc(100dvh - var(--td-top)) }
    aside:has(.search:not([hidden])) { --room:calc(100dvh - var(--td-top) - var(--pad) - 40px) }
    .draft.large textarea { --limit:max(42px,calc(var(--room) - 205px));
      max-height:min(45vh,var(--limit)); min-height:min(32vh,var(--limit)) }
    .write:has(.large:not([hidden])) { max-height:min(80%, max(135px, calc(var(--room) - 111px))) }
    @container (max-width:300px) {
      nav,.write,.search { --pad:10px; --inset:14px }
      .draft { padding-inline:7px; column-gap:2px }
      textarea { padding:0 0 0 6px }
      .tools .icon:not(.send) { width:24px }
    }
    @media(max-height:660px) {
      .card { --vertical:9px }
      .write { padding-top:3px; padding-bottom:10px }
    }
    @media (forced-colors:active) {
      .draft:not(:hover,:focus-within) :is(.remove,.enlarge) { opacity:1 }
      .card.selected:before { forced-color-adjust:none; background:Highlight }
      .turn.new:before,.has-unread:after { forced-color-adjust:none; background:CanvasText; border-color:Canvas }
      .turn.busy:before,.has-progress:before { forced-color-adjust:none; background:Canvas; border-color:CanvasText;
        box-shadow:none; animation:none }
      button:focus-visible { outline:2px dashed Highlight }
      textarea:focus-visible,input:focus-visible { outline:1px solid Highlight }
    }
    :host([data-theme-change]) :is(button,.card,.draft), :host([data-theme-change]) .resize-handle::after {
      transition:none!important }
    @media (prefers-reduced-motion:reduce) { *,*::before,*::after {transition:none!important;animation:none!important} }
  `;
  const openPath='M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M10 4v16 M6 9h1 M6 12h1';
  const penPath='M13 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7 M10 14l1-4 8-8 3 3-8 8z';
  const searchPath='M21 21l-5.5-5.5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0';
  const entry = button(['按问题阅读','Read by question'],openPath,()=>open());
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
  status.setAttribute('role','status');
  const newest=create('button','newest');
  let unreadTarget='';
  newest.hidden=true;
  newest.onclick=()=>{
    const id=unreadTarget;
    if(!unseen.has(id)||!rows.has(id))return;
    jump(id);resetSearch();revealSelected();
    if(narrow)setPanel(false);
    else rows.get(id)?.row.focus({preventScroll:true});
  };
  let editing:Draft|undefined;
  const currentDraft=()=>editing&&drafts.includes(editing)&&editing!==pending?editing:
    drafts.slice().reverse().find(d=>d!==pending)??drafts.at(-1);
  const fold=button(['收起其他草稿','Fold other drafts'],'M6 9l6 6 6-6',()=>{
    editing=currentDraft();folded=true;updateControls();if(editing)focusDraft(editing);
  });
  fold.classList.add('fold-drafts');
  const actions=create('div','draft-actions');
  const count=create('span');
  fold.prepend(count);
  actions.append(fold);
  const preview=create('button','draft-preview');
  const previewText=create('span');
  const previewCount=create('small');
  preview.append(previewCount,previewText);
  preview.onclick=()=>{
    const target=drafts.find(d=>d.row.hidden&&d!==pending&&d.input.value.trim())||currentDraft()!;
    folded=false;updateControls();focusDraft(target);
  };
  const add = button(['再写一个问题','Add a draft'],'M5 12h14 M12 5v14',()=>{
    if(!active||key!==route()||identity(key)!==account)return;
    const last=drafts.at(-1);
    folded=false;
    if(last&&last!==pending&&!last.input.value.trim()&&last.quote===undefined){
      updateControls();focusDraft(last);
    }else makeDraft('',true);
  });
  add.dataset.tdAdd = '';
  dock.append(newest);
  write.append(status,dock,preview,group);

  const search=create('div','search');
  const query=create('input');
  query.placeholder=t('查找问题和回答','Find questions and answers');
  query.setAttribute('aria-label',query.placeholder);
  query.autocomplete='off';
  type ReadPoint={id:string;top:number;position?:Place};
  let beforeSearch:{id:string;top:number;origin?:ReadPoint}|undefined;
  const clearSearch=button(['关闭查找','Close search'],'M6 6l12 12M6 18L18 6',()=>{
    const origin=beforeSearch,editing=group.contains(shadow.activeElement);
    resetSearch();
    if(origin?.id===selected){
      nav.scrollTop=origin.top;
      if(editing)return;
      const box=nav.getBoundingClientRect();
      // Return keyboard focus to a visible item without dragging an old selection into view.
      for(const {row} of rows.values()){
        const rect=row.getBoundingClientRect();
        if(rect.bottom>box.top+18 && rect.top<box.bottom-18){
          row.focus({preventScroll:true});return;
        }
      }
    }
    revealSelected();
    if(!editing)rows.get(selected)?.row.focus({preventScroll:true});
  });
  clearSearch.classList.add('clear-search');
  search.append(glyph(searchPath),query,clearSearch);
  const empty=create('div','empty',t('已加载内容中未找到','Not found in loaded messages'));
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
    // A shared closing phrase can follow a full stop or a newline. Keep the
    // preceding words in the excerpt, leaving the expanded original untouched.
    const prefix=excerpt?'…'+Array.from(question.slice(Math.max(0,start-28),start)
      .replace(/\s+/gu,' ')).slice(-12).join('').trimStart():question.slice(0,start);
    heading.replaceChildren(prefix,create('mark','',question.slice(start,end)),question.slice(end));
  }
  // Match the original string directly. Lowercasing can add code units (e.g. İ).
  function searchTerm(){
    const term=query.value.trim();
    return term?new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'iu'):null;
  }
  // Filtering needs only presence. Resolve a single live range on demand,
  // since the site may replace text nodes between two visits to a passage.
  const answerBody='.markdown,[data-dil-response]';
  function prose(body:El){
    const parts=all(answerBody,body);
    return parts.length?parts:[body];
  }
  function findPassage(turn:Turn|undefined,term:RegExp,index?:number){
    if(!turn?.assistant)return;
    const parts=turn.segments?.flatMap(prose)??prose(turn.assistant);
    const excluded=inactive+',script,style,button,svg,.sr-only,[role="status"]';
    let count=0,range:Range|undefined,root:El|undefined;
    for(const block of parts){
      if(root?.contains(block))continue;
      root=block;
      // Ordinary prose needs no per-node walk or allocations while typing.
      if(index===undefined&&!block.querySelector(excluded)){
        if(term.test(block.textContent??'')&&!block.closest(excluded))return {count:1,range};
        continue;
      }
      const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
      const nodes:Text[]=[];
      let text='';
      for(let node=walker.nextNode() as Text|null;node;node=walker.nextNode() as Text|null){
        if(node.parentElement?.closest(excluded))continue;
        if(index!==undefined)nodes.push(node);
        text+=node.data;
      }
      if(index===undefined){
        if(term.test(text))return {count:1,range};
        continue;
      }
      for(const matched of text.matchAll(new RegExp(term.source,'giu'))){
        if(count++!==index)continue;
        range=new Range();
        const end=matched.index+matched[0].length;
        let offset=0;
        for(const node of nodes){
          if(offset<=matched.index&&matched.index<offset+node.length)range.setStart(node,matched.index-offset);
          if(end<=offset+node.length){range.setEnd(node,end-offset);break}
          offset+=node.length;
        }
      }
    }
    if(count)return {count,range};
  }
  function filterQuestions(){
    const literal=searchTerm();
    let count=0;
    for(const item of rows.values()){
      const {card,question}=item;
      const hit=literal?.exec(question);
      const hidden=!!literal&&!hit&&!findPassage(turns[item.index],literal);
      if(card.hidden!==hidden)card.hidden=hidden;
      if(!hidden)count++;
      if(item.hit||hit){
        if(hit)resumeCard(card);
        item.hit=hit?[hit.index,hit.index+hit[0].length]:null;
        paintMatch(item);
      }
    }
    empty.hidden=count>0||!literal;syncHistory();
    resumeNearby();
    updateUnread();
  }
  function revealHit(container:El){
    const mark=$('mark',container);
    if(!mark?.closest('.card.full.tall'))return;
    const line=mark.getClientRects()[0],box=nav.getBoundingClientRect();
    if(!line)return;
    // The sticky disclosure occupies the bottom of a tall question.
    const bottom=box.bottom-56;
    if(line.top<box.top+4||line.bottom>bottom)
      nav.scrollTop+=(line.top+line.bottom-box.top-bottom)/2;
  }
  function resetSearch(){
    search.hidden=true;beforeSearch=undefined;
    if(query.value){query.value='';filterQuestions();measureCards()}
  }
  query.oninput=()=>{
    clearPassages();
    filterQuestions();measureCards();
    if(query.value.trim()){nav.scrollTop=0;revealHit(nav)}
    else if(beforeSearch?.id===selected)nav.scrollTop=beforeSearch.top;
    else revealSelected();
  };
  query.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||e.key!=='Enter')return;
    e.preventDefault();e.stopPropagation();
    const match=$<HTMLButtonElement>('.card:not([hidden]) .turn',nav);
    if(match&&query.value.trim()){
      match.click();resetSearch();revealSelected();
      if(passages.isConnected)nextPassage.focus({preventScroll:true});
      else if(!aside.hidden)match.focus({preventScroll:true});
    }
  };

  const utility=create('div','utilities');
  const choices=create('div','choices');
  const more=button(['更多选项','More options'],'M5 12h.1 M12 12h.1 M19 12h.1',()=>menu(choices.hidden));
  more.classList.add('more');
  more.querySelector('svg')!.style.strokeWidth='3';
  function menu(visible:boolean){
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
      beforeSearch={id:selected,top:nav.scrollTop};
      deferDistantCards();
    }
    search.hidden=false;query.focus();query.select();
  });
  const collapse=action('collapse-action',['收起问题栏','Hide questions'],openPath,()=>setPanel(false));
  const original=action('source-action',['查看原问题','View original question'],'M7 4h10v16H7z M10 9h4 M10 13h4',()=>{
    const turn=turns.find(t=>t.id===selected);if(turn)revealNative(turn.user);
  });
  function revealNative(target:El){
    if(!active||!target.isConnected||key!==route())return;
    closeReader(false);
    target.scrollIntoView({block:'center',behavior:'instant'});
  }
  action('native-action',['使用原输入框','Use original composer'],penPath,()=>{
    continueNative();
  });
  const close=action('return-action',['返回原对话','Restore conversation'],
    'M10 5l-7 7 7 7M3 12h13a5 5 0 0 1 5 5v2',()=>closeReader(true));
  close.dataset.tdToggle='';
  utility.append(more,choices);
  menu(false);
  const restore=button(['显示问题栏','Show questions'],openPath,()=>setPanel(true));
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
    if(!deferredCards.size||!active||aside.hidden)return;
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
  let dragStart=0, startWidth=0;
  handle.onpointerdown=e=>{
    if(e.button!==0)return;
    handle.setPointerCapture(e.pointerId);dragStart=e.clientX;startWidth=aside.offsetWidth;
    deferDistantCards();
  };
  handle.onpointermove=e=>{
    if(handle.hasPointerCapture(e.pointerId))adjustWidth(startWidth+e.clientX-dragStart);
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
    reflowColumns();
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
  const pick=button(['选择问题','Choose a question'],'M8 6h13M8 12h13M8 18h13M3 6h.3M3 12h.3M3 18h.3',()=>setPanel(true));
  pick.className='pick';
  const pickText=create('span');
  pick.append(pickText);
  const pencil=button(['写草稿','Write draft'],penPath,()=>{
    setPanel(true);const d=currentDraft();if(d&&d!==pending)focusDraft(d);else if(pending)makeDraft('',true);
  });
  pencil.classList.add('pencil');
  bar.append(pick,pencil);
  aside.append(search,nav,write,handle,dismiss);
  entry.hidden=aside.hidden=shade.hidden=bar.hidden=search.hidden=empty.hidden=utility.hidden=restore.hidden=preview.hidden=true;
  shadow.append(style,entry,aside,utility,restore,bar,shade);
  document.body.append(host);

  const shellEditor='form[data-thread-find-composer] [data-composer-markdown][contenteditable="true"]';
  // The app shell retains previous pages, including their forms and
  // duplicate ids. Never bind a new URL to the first cached conversation.
  const pageMarker='[data-app-shell-active-page]';
  function currentElement(selector:string){
    const first=$(selector);
    if(!first||!first.closest('[data-app-shell-active-page="false"]'))return first;
    return all(selector).find(el=>!el.closest('[data-app-shell-active-page="false"]'))??null;
  }
  const conversation=()=>currentElement('main[data-slot="conversation"],main#main,main');
  const editor = () => currentElement(shellEditor+', #mobile-composer-prompt, #prompt-textarea[contenteditable=true], textarea#prompt-textarea, form[data-type="unified-composer"] [contenteditable="true"]');
  // A non-editable suggestion can still be in the editor during the
  // input event. Ignore only that widget, without touching the native DOM.
  const suggestion='[data-cumberbatch][contenteditable="false"]';
  function withoutSuggestion(e:El){
    if(!e.matches(shellEditor)||!$(suggestion,e))return;
    const copy=e.cloneNode(true) as El;
    for(const node of all(suggestion,copy))node.remove();
    if(!$('img:not(.ProseMirror-separator),[contenteditable="false"]',copy))return copy;
  }
  function onlySuggestion(e:El){
    if(e.children.length!==1||!e.firstElementChild?.matches('p[data-empty-paragraph="true"]'))return false;
    return withoutSuggestion(e)?.textContent==='';
  }
  const content = (e:El) => onlySuggestion(e)?'': (e instanceof HTMLTextAreaElement ? e.value : e.innerText).replace(/\r\n/g,'\n').trim();
  const form = (e:El) => e.closest('form') || e.closest('#thread-bottom-container') || e.parentElement!;
  const visible = (el: El | null) => !!el && !!el.getClientRects().length && !el.hidden;
  // An old submit ID can survive a control changing to recording or voice mode.
  const otherAction=(b:HTMLButtonElement)=>/voice|dictat|microphone|record|audio|stop|语音|語音|听写|聽寫|麦克风|麥克風|录音|錄音|停止|中止/i
    .test([b.ariaLabel,b.title,b.innerText,b.dataset.testid].join(' '));
  function nativeSubmit(e:El) {
    const b=$<HTMLButtonElement>('button[data-testid="send-button"], button[data-composer-submit],button[data-composer-primary-action]:not([data-composer-voice-start])',form(e));
    // The site reuses the same submit control for voice, send and stop.
    if(b && visible(b)) {
      if(otherAction(b))return null;
      const label=b.ariaLabel?.trim() || '';
      const sendLabel=b.getAttribute('data-send-label');
      if(sendLabel)return label===sendLabel?b:null;
      if(b.dataset.testid==='send-button'||/^(send( message| prompt)?|发送(消息|提示)?|傳送(訊息)?)$/i.test(label))return b;
      return null;
    }
    const fallback=$<HTMLButtonElement>('button#composer-submit-button',form(e));
    return fallback && !otherAction(fallback) && /^(send\b|发送|傳送)/i.test(fallback.ariaLabel || '') ? fallback : null;
  }
  const isStop = (b:El) => b.dataset.testid === 'stop-button' || b.hasAttribute('data-stop-generating')
    || /^(stop|停止|中止)/i.test(b.ariaLabel || '') || (b.hasAttribute('data-stop-label') && b.ariaLabel===b.getAttribute('data-stop-label'));
  const stopButton = () => {
    const e = editor();
    return e && all('button[data-composer-primary-action],button[data-composer-submit],button[data-testid="stop-button"],button#composer-submit-button,button[data-stop-generating]',form(e)).find(b=>visible(b)&&isStop(b));
  };
  const streamMarker='.result-streaming,[data-is-streaming="true"],[data-message-role="assistant"][data-streaming]:not([data-streaming="false"])';
  // Only native branch visibility matters. The reader itself hides the active
  // reply when someone is reading an earlier answer.
  function streaming(tail=turns.at(-1)){
    return !!stopButton() || !!tail?.answers.some(el=>el.isConnected && !el.closest(inactive)
      && (el.matches(streamMarker)||all(streamMarker,el).some(marker=>!marker.closest(inactive))));
  }
  const route = () => location.pathname.match(/\/(?:c|uc)\/[\w-]{6,100}\/?$/)?.[0].replace(/\/$/,'') || '';
  // innerText omits layout breaks once the site message is hidden by the reader.
  function promptText(el:El):string {
    if(!el.childElementCount)return el.textContent || '';
    let text='';
    for(const part of el.childNodes){
      if(part.nodeType===Node.TEXT_NODE)text+=part.textContent;
      if(!(part instanceof HTMLElement)||part.matches('button,[aria-hidden="true"],[hidden],.hidden'))continue;
      if(part.tagName==='BR')text+='\n';
      else {
        const block=part.matches('div,p,pre');
        if(text && block && !text.endsWith('\n'))text+='\n';
        text+=promptText(part);
        if(block&&part.nextSibling&&!text.endsWith('\n'))text+='\n';
      }
    }
    return text;
  }
  const textOf = (el:El) => {
    const body = $('[data-user-message-copy]',el) ||
      (el.matches('[data-user-message-bubble]')?all('.whitespace-pre-wrap',el).find(n=>!n.closest('[data-annotation-attachment]')):
        $('.whitespace-pre-wrap',el)) || el;
    const file=$('[data-file-name],a[download],[data-testid="file-name"]',el);
    const name=file?.dataset.fileName||file?.getAttribute('download')||file?.innerText;
    const image=$<HTMLImageElement>('img[src]',body);
    return promptText(body).trim()||name||image?.alt||t('附件','Attachment');
  };
  const selector = '[data-turn-transcript] [data-transcript-key], [data-conversation-transcript] > [data-message-role], [data-testid^="conversation-turn-"], section[data-turn], article[data-turn]';
  // Native branch selectors can keep inactive alternatives mounted. Never use
  // offsetHeight here: our own CSS also hides every unselected turn.
  const inactive = '[hidden], [aria-hidden="true"], .hidden, [style*="display: none"], [style*="display:none"]';
  const failure='[role="alert"],[data-message-status="error"],[data-message-status="failed"],[data-message-status="cancelled"],[data-message-status="canceled"],[data-message-status="stopped"]';
  function hasResult(el:Element):boolean {
    if(el.matches(inactive+',button,[role="button"],[role="status"],.sr-only,script,style,svg'))return false;
    if(el.matches('img[src],img[srcset],video[src],audio[src],canvas,math,iframe[src],a[download]'))return true;
    for(const child of el.childNodes){
      if(child instanceof Element ? hasResult(child) :
        child instanceof Text && /[^\s\u200b]/.test(child.data))return true;
    }
    return false;
  }
  // Keep the process nodes for display but only a real response acknowledges
  // a draft. Only the tail needs inspection, even in a long conversation.
  function responseOf(turn:Turn){
    if(turn.answers.some(el=>el.matches(failure)||all(failure,el).some(node=>!node.closest(inactive))))return 'failed';
    if(!turn.assistant)return 'waiting';
    const bodies=all('.markdown,[data-dil-response]',turn.assistant);
    if(turn.assistant.matches('[data-chatgpt-assistant-response]')&&!bodies.length)return 'waiting';
    const ready=bodies.length?bodies.some(el=>!el.closest(inactive)&&hasResult(el)):hasResult(turn.assistant);
    return ready?'ready':'waiting';
  }
  function collect(main:El):Turn[] {
    const turns:Turn[] = [];
    let current:Turn|undefined;
    const ids=new Set<string>();
    for(const el of all(selector,main)) {
      if(el.parentElement?.closest(selector) || el.style.display==='none') continue;
      const branch=el.closest(inactive);
      if(branch && main.contains(branch))continue;
      let msg = $('[data-message-author-role]',el);
      if(msg?.closest(inactive)) {
        msg=all('[data-message-author-role]',el).find(node=>!node.closest(inactive))||null;
        if(!msg)continue;
      }
      // New app-shell markup groups multiple transcript items inside a
      // virtualized turn. Only a user bubble starts a new question.
      const shell=el.hasAttribute('data-transcript-key');
      const user=shell?$('[data-user-message-bubble]',el):null;
      const answer=shell?$('[data-chatgpt-assistant-response]',el):null;
      // A pending response can have a transient key, or no response body
      // at all. In a known group only a real answer can confirm a send.
      const sameGroup=shell&&current&&current.user.closest('[data-turn-transcript]')===el.closest('[data-turn-transcript]');
      if(shell&&((!user&&!sameGroup)||(user&&sameGroup)))return [];
      const role = el.dataset.messageRole || el.dataset.turn || msg?.dataset.messageAuthorRole ||
        (user?'user':answer?'assistant':sameGroup?'tool':'');
      if(role==='user') {
        // Native editing needs its own controls and must not become a card.
        if($('textarea,[contenteditable="true"]',el) || (msg && msg.dataset.messageAuthorRole!=='user'))return [];
        const promptId=msg?.dataset.messageId || el.dataset.messageId ||
          user?.closest<El>('[data-accepted-prompt-id]')?.dataset.acceptedPromptId || el.dataset.transcriptKey;
        const id = el.dataset.turnId || el.dataset.transcriptKey || promptId || el.id || el.dataset.testid;
        if(!id||ids.has(id)) return [];
        ids.add(id);
        current = {user:el, question:textOf(user||msg||el), id, answers:[], promptId};
        turns.push(current);
      } else if(current && (role==='assistant'||role==='tool'||role==='reasoning'||role==='analysis')){
        if(msg?.dataset.messageAuthorRole==='user')return [];
        current.answers.push(el);
        if(role==='assistant'){
          current.replyId=msg?.dataset.messageId || el.dataset.messageId || el.dataset.turnId ||
            (shell?current.id+'/' + el.dataset.transcriptKey:undefined);
          // Only genuine assistant text participates in search. A tool call
          // may separate two visible parts of the same reply.
          const body=answer||msg||el;
          if(current.assistant)(current.segments??=[current.assistant]).push(body);
          current.assistant=body;
        }
      } else return []; // Unknown or incomplete transcript: leave the original usable.
    }
    // Only explicit native links can attach one result to several inputs.
    // Never infer this from adjacency, duplicate questions or timestamps.
    for(const turn of turns){
      const refs=turn.answers.find(n=>n.dataset.responseFor)?.dataset.responseFor?.split(/\s+/);
      if(!refs||!turn.promptId||!refs.includes(turn.promptId))continue;
      for(const other of turns){
        if(!other.answers.length&&other.promptId&&refs.includes(other.promptId)){
          other.answers=turn.answers;other.assistant=turn.assistant;other.segments=turn.segments;other.replyId=turn.replyId;
        }
      }
    }
    if(current)current.response=responseOf(current);
    return turns;
  }
  // SPA navigation can update the URL, transcript and composer in different
  // frames. Keep the last coherent binding until the page catches up. Elapsed
  // time, a rerender or an unrelated mutation are not evidence of a new chat.
  type Binding={path:string; prompt:string; text:string; owner:string};
  let binding:Binding|undefined;
  function surface(root:El,e:El,path:string,commit=false){
    if(!path||path!==route()||!root.isConnected||!e.isConnected)return false;
    const page=root.closest(pageMarker);
    if(page!==e.closest(pageMarker)||(page&&page.getAttribute('data-app-shell-active-page')!=='true'))return false;
    const target=path.split('/').at(-1)!;
    const owner=form(e);
    const declared=owner.closest('[data-conversation-id]')?.getAttribute('data-conversation-id');
    if(declared&&declared!==target)return false;
    const ownerKey=declared||owner.dataset.conversation||'';
    const first=$(selector,root);
    if(!first)return false;
    const msg=$('[data-message-author-role="user"]',first)||first;
    const prompt=msg.dataset.messageId||first.dataset.messageId||first.dataset.turnId||first.dataset.transcriptKey||first.id;
    const text=textOf(msg);
    if(binding){
      const changed=binding.path!==path;
      const otherForm=binding.owner!==ownerKey;
      if(changed){
        if(binding.prompt===prompt&&binding.text===text)return false;
        if(binding.owner&&(!ownerKey||!otherForm))return false;
      }else if(binding.owner&&otherForm)return false;
    }
    if(commit)binding={path,prompt,text,owner:ownerKey};
    return true;
  }
  function boundComposer(e:El){
    return identity(key)===account&&!!main&&!!composer?.contains(e)&&editor()===e&&surface(main,e,key);
  }
  let answerNodes=new WeakSet<El>();
  // A branch can replace the message inside a stable turn element. Reuse
  // positions only when the underlying question and answer still match.
  function replaceTurns(next:Turn[]){
    // An old branch can remain mounted and later be reused by the site.
    const current=new Set<El>();
    answerNodes=new WeakSet<El>();
    for(const turn of next){
      current.add(turn.user);
      for(const el of turn.answers){current.add(el);answerNodes.add(el)}
    }
    for(const el of tagged)if(el!==main && el!==scroller && el!==composer && !current.has(el)){
      tag(el,'answer',false);tag(el,'hidden',false);tagged.delete(el);
    }
    const previous=new Map(turns.map(turn=>[turn.id,turn]));
    let reset=false;
    for(const turn of next){
      const prior=previous.get(turn.id);
      if(!prior)continue;
      const edited=turn.question!==prior.question || (turn.promptId && prior.promptId && turn.promptId!==prior.promptId);
      if(edited || (turn.replyId && prior.replyId && turn.replyId!==prior.replyId)){
        positions.delete(turn.id);
        const saved=bookmarks.find(b=>b[0]===turn.promptId&&b[1]===version(turn));
        if(saved&&!edited)positions.set(turn.id,bookmarkPlace(turn,saved));
        const card=rows.get(turn.id);
        if(edited && card)setExpanded(card,false);
        if(turn.id===selected)reset=true;
      }
    }
    turns=next;
    return reset;
  }
  const known = new Map<string,string[]>();
  const deadlines=new Map<string,number[]>();
  const quotedRows=new Map<string,number[]>();
  let key='', active=false, disposed=false;
  let turns:Turn[]=[], selected='', drafts:Draft[]=[];
  let main:El|null=null, scroller:El|null=null, composer:El|null=null;
  let beforeScroll=0, beforeLeft=0, originalDocY=0, savedX=0, useDoc=false;
  let pending:Draft|null=null, waitingForAnswer=false, waitingId='', readEpoch=0;
  let folded=false, narrow=false, panelOpen=true, widePanelOpen=true, customWidth=0;
  let busy=false, nativeInsert=false;
  let resizeTimer=0, answerTimer=0, refreshFrame=0, noticeTimer=0;
  // Keep a text position as well as a pixel offset. Line wrapping can change
  // while another answer is selected or while the panel is being resized.
  type Place = {y:number; left:number; anchor?:{node:Text; index:number; dy:number}};
  const positions = new Map<string,Place>();
  let appliedScroll=-1;
  // A shrinking image can clamp the old scroll offset to the new bottom.
  // The scroll event and ResizeObserver may arrive in either order.
  function clampedByLayout(el:El){
    const limit=el.scrollHeight-el.clientHeight;
    return appliedScroll>limit&&Math.abs(el.scrollTop-limit)<1;
  }
  // Use the same visible text before entering the reader and after a reflow.
  // The initial native view does not yet have any extension attributes.
  function textAnchor(box:DOMRect,owns:(node:Text)=>boolean):Place['anchor']{
    const range=document.caretRangeFromPoint?.(box.left+box.width*.46,box.top+Math.min(box.height/6,72));
    if(!range||!(range.startContainer instanceof Text)||!owns(range.startContainer))return;
    const dy=range.getBoundingClientRect().top-box.top;
    if(dy>=0&&dy<=box.height)return {node:range.startContainer,index:range.startOffset,dy};
  }
  const live = new AbortController();
  const listen = {signal:live.signal};
  // Save offsets and message identities only. The text node is reconstructed
  // from its ordinal in the original answer, never from stored reply text.
  type Bookmark=[string,string,number,number,number,number];
  let bookmarks:Bookmark[]=[],placeTimer=0;
  const version=(t:Turn)=>t.replyId||'';
  function bookmarkPlace(turn:Turn,b:Bookmark):Place{
    const place:Place={y:b[2],left:b[3]};
    if(b[4]>=0&&turn.assistant){
      const walker=document.createTreeWalker(turn.assistant,NodeFilter.SHOW_TEXT);
      let offset=b[4],node;
      while((node=walker.nextNode()) instanceof Text){
        if(offset<node.length){place.anchor={node,index:offset,dy:b[5]};break}
        offset-=node.length;
      }
    }
    return place;
  }
  function storePlace(){
    clearTimeout(placeTimer);
    const turn=turns.find(t=>t.id===selected);
    if(!active||!turn||!scope||!runtime?.sendMessage||!turn.replyId||!turn.promptId)return;
    const place=positions.get(selected),a=place?.anchor;
    let offset=-1;
    if(a&&turn.assistant?.contains(a.node)){
      const walker=document.createTreeWalker(turn.assistant,NodeFilter.SHOW_TEXT);
      offset=a.index;let node;
      while((node=walker.nextNode())&&node!==a.node)offset+=(node as Text).length;
    }
    const record:Bookmark=[turn.promptId,version(turn),place?.y||0,place?.left||0,offset,a?.dy??0];
    bookmarks=[record,...bookmarks.filter(b=>b[0]!==record[0]||b[1]!==record[1])].slice(0,24);
    try{runtime.sendMessage({op:'place',key,scope,place:record}).catch(()=>{})}catch{}
  }
  function saveLater(){
    if(!scope)return;
    clearTimeout(placeTimer);placeTimer=window.setTimeout(storePlace,220);
  }
  window.addEventListener('pagehide',storePlace,listen);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)storePlace()},listen);
  let following=false,downIntent=0;
  function pauseFollow(){following=false;downIntent=0}
  function trackEnd(){
    if(!active||!scroller||!busy||turns.at(-1)?.id!==selected)return;
    if(performance.now()<downIntent&&scroller.scrollHeight>scroller.clientHeight+2)
      following=scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-3;
  }
  function scrollIntent(delta:number){
    if(delta<=0){pauseFollow();return}
    if(!scroller||!busy||turns.at(-1)?.id!==selected||scroller.scrollHeight<=scroller.clientHeight+2)return;
    downIntent=performance.now()+650;trackEnd();
  }
  window.addEventListener('wheel',event=>{
    if(event.isTrusted&&scroller?.contains(event.target as Node))scrollIntent(event.deltaY);
  },{...listen,capture:true,passive:true});
  document.addEventListener('keydown',event=>{
    if(!active||event.composedPath().includes(host))return;
    if(['PageDown','End','ArrowDown'].includes(event.key))scrollIntent(1);
    if(['PageUp','Home','ArrowUp'].includes(event.key))pauseFollow();
  },listen);
  for(const type of ['pointerdown','copy'])document.addEventListener(type,pauseFollow,{...listen,capture:true});
  document.addEventListener('selectionchange',()=>{if(!getSelection()?.isCollapsed)pauseFollow()},listen);
  function followEnd(){
    if(following&&active&&busy&&scroller&&turns.at(-1)?.id===selected){
      scroller.scrollTop=scroller.scrollHeight;rememberPosition();return true;
    }
    return false;
  }
  function rememberPosition(){
    if(!scroller||!selected||!active)return;
    trackEnd();
    const saved=positions.get(selected);
    if(scroller.scrollTop===appliedScroll&&(saved?.left??0)===scroller.scrollLeft)return;
    if(clampedByLayout(scroller)&&positions.get(selected)?.anchor?.node.isConnected){
      restorePosition();return;
    }
    const y=scroller.scrollTop, box=scroller.getBoundingClientRect();
    const place:Place={y,left:scroller.scrollLeft};
    if(y>0)place.anchor=textAnchor(box,node=>!!node.parentElement?.closest('[data-td-answer]'));
    positions.set(selected,place);saveLater();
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
    if(anchor&&anchor.node.parentElement?.closest('[data-td-answer]')){
      const line=lineTop(anchor);
      if(line!==undefined){
        y=scroller.scrollTop+line-scroller.getBoundingClientRect().top-anchor.dy;
        // Keep the fallback current if a later rerender detaches this node.
        place.y=y;
      }
    }
    scroller.scrollLeft=place?.left??0;
    scroller.scrollTop=y;
    appliedScroll=scroller.scrollTop;
  }
  // Images, web fonts and equations can change a paragraph's position without
  // changing the column width. Never rewind a scroll the user has just made.
  const answerSize=new ResizeObserver(()=>{
    if(followEnd())return;
    if(!active||!scroller||!positions.get(selected)?.anchor)return;
    if(scroller.scrollTop===appliedScroll||clampedByLayout(scroller))restorePosition();
  });
  const unseen = new Set<string>();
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
  const unreadable=new Set<string>();
  const retryRead=create('button','undo retry-read',t('重新读取此前草稿','Retry loading drafts'));
  retryRead.onclick=()=>void loadDrafts(true);
  function save() {
    if (!key||key!==route()||identity(key)!==account) return;
    const items=drafts.map(d=>d.input.value);
    const expires=drafts.map(d=>d.expires);deadlines.set(key,expires);
    const quotes=drafts.flatMap((d,i)=>d.quote!==undefined?[i]:[]);
    if(!items.some(Boolean)&&!quotes.length)items.length=0;
    quotedRows.set(key,quotes);
    const savedKey=key;
    // An empty list is authoritative while the asynchronous storage removal is in flight.
    known.set(key,items);
    if(!runtime?.sendMessage||!recoverable()){
      if(!recoverable()&&items.length&&!pageOnly.has(key)){
        pageOnly.add(key);notify(['草稿仅保留在本页','Drafts are kept only on this page']);
      }
      return;
    }
    const fail=()=>{if(key===savedKey && known.get(key)===items) notify(['草稿仅保留在本页，请勿刷新','Drafts only available until reload'])};
    try {
      runtime.sendMessage({op:unreadable.has(key)?'stage':'save',scope,key,items,quotes,expires:expires.slice(0,items.length),pending:items.flatMap((text,i)=>
        uncertain.get(key)?.has(normalized(text))?[i]:[])}).then(ok=>{if(!ok)fail()},fail);
    } catch { fail() }
  }
  const privateTab=(globalThis as typeof globalThis & {chrome?:{extension?:{inIncognitoContext?:boolean}}})
    .chrome?.extension?.inIncognitoContext;
  async function loadDrafts(merge=false) {
    const epoch=++readEpoch;
    if(!merge){group.replaceChildren();drafts=[];editing=undefined;folded=false}
    const cached=known.get(key), dates=deadlines.get(key)??[], markers=quotedRows.get(key)??[];
    // A same-document chat switch can restore the page cache without a
    // worker read. Apply expiry on restoration, never to a live editor.
    const now=Date.now();
    const keep=!merge&&scope&&!privateTab&&cached?.length&&dates.some(time=>time<=now)
      ?cached.flatMap((_,i)=>dates[i]>now?[i]:[]):undefined;
    const local=keep?keep.map(i=>cached![i]):cached;
    const localDates=keep?keep.map(i=>dates[i]):dates;
    const localQuotes=keep?keep.flatMap((old,i)=>markers.includes(old)?[i]:[]):markers;
    let list=unreadable.has(key)?undefined:local;
    let expires=localDates, quotes=localQuotes, waiting:number[]=[], failed=false;
    const current=()=>epoch===readEpoch&&!disposed&&route()===key&&identity(key)===account;
    const allowLocalEditing=()=>{
      unreadable.add(key);dock.prepend(retryRead);
      if(!merge){
        for(const text of local?.length?local:[''])makeDraft(text);
        for(const i of quotes)if(drafts[i])showQuote(drafts[i],null);
        for(const [i,until] of expires.entries())if(drafts[i])drafts[i].expires=until;
        updateControls();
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
        const result=await runtime.sendMessage({op:'read',scope,key,resume:unreadable.has(key)}) as {items?:unknown;expires?:number[];pending?:number[];quotes?:number[]}|string[]|null;
        const items=Array.isArray(result)?result:result?.items;
        if(Array.isArray(items) && items.every(x=>typeof x==='string')){
          list=items;
          expires=!Array.isArray(result)&&Array.isArray(result?.expires)?result.expires:[];
          if(!Array.isArray(result)&&Array.isArray(result?.pending))waiting=result.pending;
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
    retryRead.remove();
    const recovering=unreadable.delete(key);
    if(waiting.length&&list)uncertain.set(key,new Set([...(uncertain.get(key)??[]),...waiting.map(i=>normalized(list![i]))]));
    // Never replace the temporary editor during composition or a live selection.
    if(merge&&list?.length&&drafts.length===1&&!drafts[0].input.value&&drafts[0].quote===undefined&&
       !drafts[0].row.contains(shadow.activeElement)&&!pending){
      group.replaceChildren();drafts=[];editing=undefined;
    }
    const start=merge?drafts.length:recovering?(local?.length||0):0;
    if(merge) {
      folded=false;
      for(const text of list??[])makeDraft(text);
    }else {
      const texts=recovering?[...(local??[]),...(list??[])]:list;
      for(const text of texts?.length?texts:[''])makeDraft(text);
    }
    // A restored selection has no live DOM range. Require an explicit
    // re-selection or removal before it can ever be sent without its quote.
    if(recovering&&!merge){
      for(const i of localQuotes)if(drafts[i])showQuote(drafts[i],null);
      for(const [i,until] of localDates.entries())if(i<start)drafts[i].expires=until;
    }
    for(const i of quotes)if(drafts[start+i])showQuote(drafts[start+i],null);
    for(const [i,until] of expires.entries())if(drafts[start+i])drafts[start+i].expires=until;
    if(keep||recovering&&known.has(key))save();
    updateControls();
    if(drafts.some(d=>uncertain.get(key)?.has(normalized(d.input.value))))notify(unconfirmed);
    else if(recovering)notify(list?.some(Boolean)?['已恢复草稿','Drafts restored']:['草稿可正常保存','Draft saving available']);
  }
  const naturalSize=CSS.supports('field-sizing','content');
  function size(input:HTMLTextAreaElement){
    if(naturalSize)return;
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
  // Keep the same textarea and its editing state until the undo window ends.
  // Creation order survives deletions, sends and new drafts during that window.
  let draftOrder=0;
  const removed:{draft:Draft;placeholder?:Draft;pending:boolean;top:number;left:number;
    start:number;end:number;direction:HTMLTextAreaElement['selectionDirection']}[]=[];
  const undo=create('button','undo',t('撤销删除','Undo removal'));
  let undoTimer=0;
  function forgetRemoval(){
    clearTimeout(undoTimer);removed.length=0;undo.remove();
  }
  undo.onclick=()=>{
    if(!undo.isConnected||route()!==key)return;
    const item=removed.pop();
    if(!item)return;
    const {draft}=item,{input}=draft;
    if(item.pending){
      const pendingText=uncertain.get(key)??new Set<string>();
      pendingText.add(normalized(input.value));uncertain.set(key,pendingText);
    }
    folded=false;
    // Undo replaces only the untouched editor created by this deletion.
    const blank=item.placeholder;
    if(blank&&drafts.length===1&&drafts[0]===blank&&!blank.input.value&&blank.quote===undefined){
      blank.row.remove();drafts.pop();
    }
    const next=drafts.findIndex(d=>d.order>draft.order);
    group.insertBefore(draft.row,drafts[next]?.row??null);
    drafts.splice(next<0?drafts.length:next,0,draft);
    if(!removed.length)forgetRemoval();
    updateControls();size(input);focusDraft(draft);
    input.setSelectionRange(item.start,item.end,item.direction);
    input.scrollTop=item.top;input.scrollLeft=item.left;
    save();
  };
  function describeRetention(input:HTMLTextAreaElement){
    input.title=scope&&!privateTab?t('未发稿在此设备保留 7 天，可逐条移除','Unsent drafts stay on this device for 7 days. Remove them individually.')
      :recoverable()?t('草稿仅在当前标签页内保留','Drafts stay in this tab only'):t('草稿仅保留在本页','Drafts stay on this page only');
    input.setAttribute('aria-description',input.title);
  }
  function makeDraft(value='',focus=false) {
    const row=create('div','draft');
    const input=create('textarea');
    input.dir='auto';
    describeRetention(input);
    input.rows=1;
    input.placeholder=t('继续提问…','Ask a follow-up…');
    input.value=value;
    const send=button(['发送到当前对话','Send to the current conversation'],'M12 20V4 M5 11l7-7 7 7',event=>{if(event.isTrusted)void submit(draft)});
    send.dataset.tdSend=''; send.classList.add('send');
    const draft:Draft={row,input,send,order:draftOrder++,expires:Date.now()+7*86400000};
    const tools=create('div','tools');
    row.addEventListener('click',event=>{
      if(event.target===row||event.target===tools)focusDraft(draft);
    });
    const remove=button(['移除草稿','Remove draft'],'M6 6l12 12M6 18L18 6',()=>{
      if(pending===draft||!drafts.includes(draft)||route()!==key) return;
      if(input.value||draft.quote!==undefined) {
        removed.push({draft,pending:!!uncertain.get(key)?.has(normalized(input.value)),
          top:input.scrollTop,left:input.scrollLeft,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection});
        dock.prepend(undo);
        clearTimeout(undoTimer);undoTimer=window.setTimeout(forgetRemoval,8000);
      }
      const index=drafts.indexOf(draft);
      const item=drafts.length===1?removed.at(-1):null;
      drop(draft);
      if(item?.draft===draft)item.placeholder=drafts[0];
      focusDraft(drafts[Math.min(index,drafts.length-1)]);
    });
    remove.classList.add('remove');
    const enlarge=button(['放大编辑','Expand editor'],'M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6',()=>{
      rememberPosition();
      const large=row.classList.toggle('large');
      label(enlarge,large?t('收起编辑','Shrink editor'):t('放大编辑','Expand editor'));
      enlarge.setAttribute('aria-pressed',String(large));
      reflowColumns();restorePosition();size(input);focusDraft(draft);
      // The same textarea keeps its selection direction, including a caret
      // at the beginning of a backwards selection.
      const {selectionStart:start,selectionEnd:end,selectionDirection:direction}=input;
      input.setSelectionRange(start,end,direction);
    });
    enlarge.classList.add('enlarge');
    tools.append(remove,enlarge,send);
    row.append(input,tools);
    group.append(row);
    drafts.push(draft);
    input.addEventListener('focus',()=>{editing=draft});
    input.addEventListener('input',()=>{
      if(!drafts.includes(draft)||disposed||key!==route())return;
      draft.expires=Date.now()+7*86400000;
      if(receipt?.draft===draft)receipt=null;
      // An edit may be undone or pasted back. Only hide the old retry action.
      if($('.retry',status))status.textContent='';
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
    if(receipt?.draft===draft)receipt=null;
    if(editing===draft){editing=undefined;folded=false}
    draft.row.remove();
    drafts=drafts.filter(d=>d!==draft);
    forgetRemovedSend(normalized(draft.input.value));
    if(!drafts.length)makeDraft();
    updateControls();save();
  }
  const awaiting=create('div','awaiting');
  awaiting.setAttribute('role','status');
  awaiting.hidden=true;shadow.append(awaiting);
  const waitingLabel=()=>t('等待回答…','Waiting for a reply…');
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
        waitingForAnswer=false;
        updateReadingState();renderTurns();updateControls();
        notify(['暂未收到回答，请检查原对话。','No reply yet. Check the original chat.']);
      },15000);
    }
  }
  const note=create('span','',t('正在回答，可继续写','Generating · Keep writing'));
  let stoppedId='';
  const stop=button(['停止生成','Stop generating'],'M7 7h10v10H7z',e=>{
    if(!e.isTrusted)return;
    const target=stopButton();
    if(target){stoppedId=turns.at(-1)?.id||'';target.click()}
  });
  // A single live native configuration, accessible with every draft.
  // No cached model choice and no synthetic confirmation of tool actions.
  const config=create('div','configuration');
  config.hidden=true;
  const configSelector='button[data-testid="model-switcher-dropdown-button"],button[data-model-selector],button[data-reasoning-selector],button[data-tool-mode],button[aria-label="选择 ChatGPT 模型"],button[aria-label="Choose ChatGPT model"]';
  function configControls(){
    const e=editor();
    if(!e)return [];
    return all(configSelector).filter((b):b is HTMLButtonElement=>b instanceof HTMLButtonElement&&
      !b.closest('[data-app-shell-active-page="false"],#ds-sidebar')&&!b.closest(selector)&&visible(b)&&
      (form(e).contains(b)||!!b.closest('header')));
  }
  const configName=(b:HTMLButtonElement)=>b.innerText.trim()||b.dataset.modelSelector||
    b.dataset.reasoningSelector||b.dataset.toolMode||b.ariaLabel||'';
  const configState=()=>JSON.stringify(configControls().map(b=>[configName(b),b.dataset.modelSelector,
    b.dataset.reasoningSelector,b.dataset.toolMode]));
  function syncConfig(){
    const controls=configControls().filter(configName);
    config.hidden=!controls.length;
    while(config.children.length>controls.length)config.lastElementChild!.remove();
    controls.forEach((target,index)=>{
      const name=configName(target);
      let control=config.children[index] as HTMLButtonElement|undefined;
      if(!control){control=create('button','settings');config.append(control)}
      if(control.textContent!==name)control.textContent=name;
      control.disabled=!!pending;
      control.title=name+t(' · 所有草稿共用，在原页修改',' · Shared by all drafts. Change on original page');
      control.onclick=event=>{
        if(!event.isTrusted||key!==route()||pending||!configControls().includes(target)||configName(target)!==name)return;
        closeReader(false);
        target.focus({preventScroll:true});
        // Go directly to the chosen popup. Never trigger a one-shot action or submit.
        if(target.type==='button'&&target.matches('[aria-haspopup]:not([aria-haspopup="false"])')&&
          !target.matches(':disabled,[aria-disabled="true"],[aria-busy="true"],[data-loading="true"],[aria-expanded="true"],[data-composer-primary-action],[data-composer-submit],[data-testid="send-button"]')&&
          !otherAction(target)&&!isStop(target))target.click();
      };
    });
  }
  const needs='[data-requires-user-action="true"],[data-message-status="requires_action"],[data-testid="approval-request"],[data-testid="user-input-request"]';
  const need=create('button','need');
  need.hidden=true;
  const older=create('button','older',t('加载更早的问题','Load earlier questions'));
  older.hidden=true;
  const historyButton=()=>currentElement('button[data-testid="load-more-messages"],button[data-load-earlier]');
  older.onclick=event=>{
    const target=historyButton();
    if(event.isTrusted&&target&&target.closest('main')===main&&!target.closest('form')&&key===route())target.click();
  };
  // Only explicit actionable requests take precedence over a prior error.
  function nativeNotice(selector:string){
    return main&&all(selector,main).find(el=>!el.closest(inactive)&&el.closest('[data-td-answer],[data-td-hidden]'));
  }
  const configPending=()=>configControls().some(b=>b.matches('[aria-busy="true"],[data-loading="true"]'))||!!nativeNotice(needs);
  let historyControl:El|null=null;
  function syncHistory(){
    older.hidden=!historyControl||(!query.value.trim()&&nav.scrollTop>2);
  }
  nav.addEventListener('scroll',syncHistory,{passive:true});
  function syncNative(){
    if(!active)return;
    if(!config.isConnected)dock.append(config,need,older);
    syncConfig();
    const load=historyButton();
    historyControl=load&&visible(load)&&load.closest('main')===main&&!load.closest('form')?load:null;
    syncHistory();
    const notice=nativeNotice(needs)||nativeNotice(failure);
    const turn=notice&&turns.find(t=>t.answers.some(a=>a.contains(notice)));
    const action=notice&&notice.matches(needs);
    const old=$('.turn.needs',nav);
    if(old?.dataset.tdTurn!==turn?.id)old?.classList.remove('needs');
    need.hidden=!turn||!notice||!!notice.closest(inactive);
    if(turn&&notice&&!need.hidden){
      rows.get(turn.id)?.row.classList.add('needs');
      const text=action?t('需要操作','Action needed'):t('查看异常','View error');
      if(need.textContent!==text)need.textContent=text;
      need.onclick=()=>revealNative(notice);
    }else {need.onclick=null;old?.classList.remove('needs')}
  }
  function updateControls() {
    const locked=busy||!!pending||waitingForAnswer;
    const message=busy ? t('正在回答，可继续写','Generating · Keep writing')
      : waitingForAnswer ? waitingLabel() : t('正在确认发送…','Confirming send…');
    if(locked&&note.textContent!==message)note.textContent=message;
    // Keep the unconfirmed copy for recovery. With no other editor, offer +.
    const echoed=receipt?.echo&&pending===receipt.draft?pending:null;
    const available=drafts.filter(d=>d!==echoed);
    const transfer=echoed?.row.contains(shadow.activeElement);
    if(available.length<2)folded=false;
    const kept=currentDraft();
    preview.hidden=!folded;
    if(folded){
      const hidden=available.length-1;
      const texts=available.filter(d=>d!==kept).map(d=>d.input.value.trim()).filter(Boolean);
      previewCount.textContent=t(hidden+' 份草稿',hidden+(hidden===1?' draft':' drafts'));
      // Keep the folded row compact while leaving room for more than one preview.
      const summary=texts.map(text=>{
        if(texts.length===1)return text;
        const start=Array.from(text.slice(0,24));
        return start.length>6?start.slice(0,6).join('')+'…':text;
      }).join(' · ')||t('空白草稿','Empty draft');
      if(previewText.textContent!==summary)previewText.textContent=summary;
    }else previewText.textContent='';
    drafts.forEach(({input,row,send},i)=>{
      const last=drafts[i]===(folded?kept:available.at(-1));
      const singleBlank=(available.length===1||folded)&&!input.value&&drafts[i].quote===undefined;
      const unquote=$<HTMLButtonElement>('.quote button',row);
      if(unquote)unquote.disabled=pending?.input===input;
      const wasHidden=row.hidden;
      row.hidden=drafts[i]===echoed||(folded&&!last);
      row.classList.toggle('multiline',input.value.includes('\n'));
      input.setAttribute('aria-label',t('问题草稿 ','Draft ')+(i+1));
      input.readOnly=pending?.input===input;
      send.disabled=locked||!input.value.trim();
      const remove=$<HTMLButtonElement>('.remove',row)!;
      remove.hidden=singleBlank;
      remove.disabled=input.readOnly;
      const enlarge=$<HTMLButtonElement>('.enlarge',row)!;
      enlarge.hidden=singleBlank;
      if(singleBlank&&row.classList.contains('large')){
        row.classList.remove('large');enlarge.setAttribute('aria-pressed','false');
        label(enlarge,t('放大编辑','Expand editor'));
      }
      if(wasHidden&&!row.hidden)size(input);
    });
    const multiple=available.length>1&&!folded;
    group.classList.toggle('multiple',multiple);
    if(multiple){
      if(actions.parentElement!==dock)dock.append(actions);
      const total=available.length+t(' 份草稿',' drafts');
      if(count.textContent!==total)count.textContent=total;
      if(add.parentElement!==actions)actions.append(add);
    }else actions.remove();
    const addTarget=folded?kept:available.at(-1);
    add.hidden=!!addTarget&&!addTarget.input.value.trim();
    if(addTarget&&!multiple&&add.parentElement!==addTarget.send.parentElement)addTarget.send.before(add);
    if(!addTarget&&echoed&&add.parentElement!==dock)dock.append(add);
    if(transfer){
      if(addTarget)focusDraft(addTarget);
      else add.focus({preventScroll:true});
    }
    if(locked && !note.isConnected) dock.append(note);
    if(locked && stopButton()){if(!stop.isConnected)dock.append(stop)}else stop.remove();
    if(!locked)note.remove();
    if(active)for(const control of config.children)(control as HTMLButtonElement).disabled=!!pending;
    if(active&&wideEditor()!==writingWide){
      rememberPosition();reflowColumns();restorePosition();
    }
  }

  // Keep the exact selection in this document only. The native composer is
  // shared by all drafts, so invoke its quote action only for the owner.
  type Quote={text:string;range:Range;answer:El;reply?:string};
  const quoteButton='button[data-selection-shortcut="1"],button[data-testid="ask-chatgpt-button"],button[data-testid="quote-button"],'+
    'button[data-testid="quote-selection"],button[aria-label="Ask ChatGPT"],button[aria-label="询问 ChatGPT"],button[aria-label="詢問 ChatGPT"]';
  const quoteControl=(el:El)=>!el.hasAttribute('data-selection-shortcut')||
    /^(询问|詢問|Ask)\s*ChatGPT$/i.test(el.innerText.trim());
  const quoteMarker='[data-annotation-attachment],[data-testid="composer-quote"],[data-testid="quoted-message"],[data-composer-quote],'+
    '[data-testid="quote-preview"],[data-testid="remove-quote-button"],button[aria-label="Remove quote"],button[aria-label="移除引用"]';
  function nativeQuote(e:El){
    const root=e.closest('#thread-bottom-container,footer[data-ds-composer]')||form(e);
    const marker=$(quoteMarker,root);
    return marker?.matches('button:not([data-annotation-attachment])')?marker.parentElement:marker;
  }
  const missingQuote=()=>t('请重新选择引文','Select the quote again');
  function showQuote(d:Draft,value:Quote|null|undefined){
    d.quote=value;
    $('.quote',d.row)?.remove();
    if(value===undefined)return;
    const box=create('div','quote'),text=create('span','',value?.text||missingQuote());
    text.dir='auto';text.title=text.textContent!;
    const remove=button(['移除引用','Remove quote'],'M6 6l12 12M6 18L18 6',()=>{
      if(!active||pending===d||!drafts.includes(d)||route()!==key)return;
      d.expires=Date.now()+7*86400000;showQuote(d,undefined);updateControls();save();focusDraft(d);
    });
    box.append(text,remove);d.row.prepend(box);
  }
  function selectedAnswer(){
    const selection=window.getSelection();
    if(!selection?.rangeCount||selection.isCollapsed)return;
    const range=selection.getRangeAt(0).cloneRange(), text=range.toString().trim();
    const turn=turns.find(t=>t.id===selected);
    const answer=turn?.answers.find(el=>el.contains(range.commonAncestorContainer));
    if(answer&&text)return {range,text,answer,reply:turn?.replyId};
  }
  let pressedQuote:Quote|undefined;
  document.addEventListener('pointerdown',event=>{
    pressedQuote=active&&event.isTrusted&&event.target instanceof Element&&event.target.closest(quoteButton)
      ?selectedAnswer():undefined;
  },{...listen,capture:true});
  document.addEventListener('click',event=>{
    const previous=pressedQuote;pressedQuote=undefined;
    if(!active||!event.isTrusted||!(event.target instanceof Element))return;
    const control=event.target.closest<HTMLButtonElement>(quoteButton);
    if(!control||!quoteControl(control)||control.disabled||control.closest('form')||!visible(control))return;
    const quote=selectedAnswer()||(event.detail?previous:undefined);
    const d=drafts.slice().reverse().find(d=>d!==pending&&!d.input.readOnly);
    const e=editor();
    if(!quote||!d||!e||!boundComposer(e)||occupied(e)||nativeQuote(e)){
      closeReader(false);return;
    }
    event.preventDefault();event.stopImmediatePropagation();
    window.getSelection()?.removeAllRanges();
    folded=false;
    d.expires=Date.now()+7*86400000;showQuote(d,quote);updateControls();save();
    if(!panelOpen)setPanel(true);
    focusDraft(d);
  },{...listen,capture:true});
  function quoteMatches(e:El,d:Draft){
    const chip=nativeQuote(e);
    if(d.quote===undefined)return !chip;
    if(!d.quote||!chip)return false;
    const clean=(s:string)=>s.trim().replace(/\s+/gu,' ');
    const expected=clean(d.quote.text);
    return clean(chip.textContent||'')===expected ||
      (chip.hasAttribute('data-annotation-attachment')&&all('span',chip).some(part=>clean(part.textContent||'')===expected));
  }
  async function attachQuote(e:El,d:Draft,current:()=>boolean){
    const q=d.quote, selection=window.getSelection();
    if(!q||!selection||!q.answer.isConnected||!visible(q.answer)||
      !q.answer.contains(q.range.commonAncestorContainer)||q.range.toString().trim()!==q.text||
      !turns.some(t=>t.id===selected&&t.replyId===q.reply&&t.answers.includes(q.answer)))return false;
    selection.removeAllRanges();selection.addRange(q.range.cloneRange());
    if(q.answer.hasAttribute('data-transcript-key')){
      const rect=q.range.getBoundingClientRect();
      q.range.startContainer.parentElement?.dispatchEvent(new MouseEvent('mouseup',
        {bubbles:true,clientX:rect.right,clientY:rect.top+rect.height/2}));
    }
    try{
      // Wait for the website's selection toolbar. Never click an ambiguous
      // button or turn a missing native quote into a plain text prefix.
      for(let i=0;i<20;i++){
        await delay(35);
        if(!current()||!boundComposer(e)||occupied(e)||nativeQuote(e)||selectedAnswer()?.text!==q.text)return false;
        const controls=all(quoteButton).filter(c=>quoteControl(c)&&visible(c)&&!c.closest('form')&&!c.matches(':disabled,[aria-disabled="true"]'));
        if(controls.length!==1)continue;
        controls[0].click();
        for(let j=0;j<24;j++){
          await delay(35);
          if(!current()||!boundComposer(e)||occupied(e))return false;
          if(quoteMatches(e,d))return true;
        }
        return false;
      }
      return false;
    }finally{
      if(selectedAnswer()?.text===q.text)selection.removeAllRanges();
    }
  }
  function hasAttachments(e:El){
    const owner=form(e);
    if($('[data-testid^="attachment"],[data-testid="file-thumbnail"],[data-composer-attachment],[data-composer-attachment-pill]:not([data-annotation-attachment])',owner))return true;
    // The form attribute also associates controls outside the form subtree.
    const fields=owner instanceof HTMLFormElement?owner.elements:all('input[type="file"]',owner);
    return [...fields].some(field=>field instanceof HTMLInputElement&&field.type==='file'&&field.files?.length);
  }
  const normalized=(text:string)=>text.trim().replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ');
  const unavailable=(e:El)=>e.matches(':disabled,[readonly],[aria-disabled="true"]')
    || !!e.closest('[inert],[aria-busy="true"],[aria-readonly="true"]')
    || (!(e instanceof HTMLTextAreaElement)&&!e.isContentEditable)
    || !!$('[data-recording="true"],[data-testid="stop-recording-button"]',form(e));
  const occupied=(e:El)=>(!!(e instanceof HTMLTextAreaElement?e.value:e.textContent)&&!onlySuggestion(e))||hasAttachments(e)||unavailable(e);
  const sendNotice=create('div','send-notice');
  sendNotice.setAttribute('role','status');
  shadow.append(sendNotice);
  let sendNoticeTimer=0;
  // An exit can race the native click. Do not infer success from the editor
  // emptying, retry automatically, or delete drafts in a later conversation.
  const uncertain=new Map<string,Set<string>>();
  const unconfirmed:Copy=['发送未确认，草稿已保留。请先查看原对话。','Send not confirmed. Draft kept. Check the chat before retrying.'];
  function forgetRemovedSend(value:string) {
    if($('.retry',status))status.textContent='';
    const items=uncertain.get(key);
    if(!items)return;
    if(!drafts.some(d=>normalized(d.input.value)===value))items.delete(value);
    if(!drafts.length||!items.size)uncertain.delete(key);
  }
  function reportSend(message:Copy) {
    noticeCopy=message;
    clearTimeout(sendNoticeTimer);
    sendNotice.textContent=t(...message);
    sendNoticeTimer=window.setTimeout(()=>sendNotice.textContent='',8000);
  }
  const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
  function insert(e:El,text:string):boolean {
    nativeInsert=true;
    composer?.setAttribute('data-td-insert','');
    try {
      e.focus({preventScroll:true});
      // Focusing can restore the site's own unsent text or change the composer.
      if(document.activeElement!==e || !boundComposer(e) || occupied(e))return false;
      if(e instanceof HTMLTextAreaElement) {
        const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!;
        set.call(e,text);
        e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
      } else {
        // In a paragraph-based editor inserting a whole string converts each LF
        // into a paragraph boundary, which can duplicate blank lines.
        const lines=text.split('\n');
        for(let i=0;i<lines.length;i++){
          if(document.activeElement!==e || route()!==key || !e.isConnected)return false;
          if(i && !document.execCommand('insertLineBreak',false))return false;
          if(lines[i] && (document.activeElement!==e || !document.execCommand('insertText',false,lines[i])))return false;
        }
      }
      return true;
    } finally {nativeInsert=false;composer?.removeAttribute('data-td-insert')}
  }
  // The website keeps ownership of attachments, model selection and
  // dictation. A handoff never presses a button or discards a local draft.
  type Handoff={draft:Draft;native:El;text:string;from:string;before:Stamp[]};
  let handoff:Handoff|undefined;
  function continueNative(){
    const d=currentDraft(),e=editor();
    if(!e||!active||!boundComposer(e))return;
    if(d&&d.input.value.trim()&&d.quote===undefined&&!occupied(e)&&!nativeQuote(e)
      &&!pending&&!busy&&!waitingForAnswer&&!uncertain.get(key)?.has(normalized(d.input.value))){
      const text=d.input.value;
      if(insert(e,text)&&boundComposer(e)){
        const copy=withoutSuggestion(e);
        if(normalized(copy?promptText(copy):content(e))===normalized(text))
          handoff={native:e,draft:d,text,from:key,before:turns.map(stamp)};
      }
    }
    closeReader(false);editor()?.focus();
    if(d?.quote!==undefined)reportSend(['引用保留在草稿中','Quote kept in the draft']);
  }
  function nativeSendIntent(event:Event){
    const h=handoff;
    if(!h||active||!event.isTrusted||!event.target||!(event.target instanceof Element))return;
    const e=h.native;
    if(event instanceof MouseEvent){
      const button=nativeSubmit(e);
      if(!button||event.target.closest('button')!==button)return;
    }
    if(event instanceof KeyboardEvent&&(event.key!=='Enter'||event.isComposing||event.shiftKey||event.target!==e))return;
    if(h.from!==route()||editor()!==e||!form(e).contains(event.target)||!content(e)||
       h.draft.input.value!==h.text||identity(key)!==account)return;
    // A user can also modify text in the native editor. Match the final
    // submitted text and the unchanged local source independently.
    receipt={...h,nativeText:content(e)};
    const values=uncertain.get(key)??new Set<string>();
    values.add(normalized(h.text));uncertain.set(key,values);save();
  }
  for(const name of ['click','keydown','submit'])
    document.addEventListener(name,nativeSendIntent,{...listen,capture:true});
  // Only the original document can reconcile a click interrupted by closing
  // the reader. A reload retains the retry warning, never this evidence.
  type Stamp=Pick<Turn,'id'|'promptId'|'question'|'replyId'>;
  const stamp=({id,promptId,question,replyId}:Turn):Stamp=>({id,promptId,question,replyId});
  let receipt:{draft:Draft;text:string;from:string;before:Stamp[];native:El;nativeText?:string;echo?:Stamp}|null=null;
  function reconcile(next:Turn[]){
    if(!receipt)return;
    const {draft,text,from,before,native,echo}=receipt;
    const last=next.at(-1);
    const appended=next.length===before.length+1;
    // Once a conflicting echo or branch has appeared, a later edit that
    // happens to look identical must not consume the original draft.
    if(key!==from||route()!==from||draft.input.value!==text||!drafts.includes(draft)
      ||editor()!==native||!last||(!appended&&next.length!==before.length)
      ||before.some((turn,i)=>turn.id!==next[i].id||turn.promptId!==next[i].promptId
        ||turn.question!==next[i].question||turn.replyId!==next[i].replyId)
      ||(echo&&(!appended||echo.id!==last.id||(echo.promptId&&echo.promptId!==last.promptId)
        ||(echo.replyId&&echo.replyId!==last.replyId)))
      ||(appended&&normalized(last.question)!==normalized(receipt.nativeText??text))){
      receipt=null;
      return;
    }
    if(!appended)return;
    receipt.echo=stamp(last);
    // Normal sends use the live completion path. For a late result require
    // both fresh native message identities and an actual assistant reply.
    if(pending||last.response!=='ready'||!last.promptId||!last.replyId||occupied(native)
      ||before.some(t=>t.promptId===last.promptId||t.replyId===last.replyId)
      ||!uncertain.get(from)?.has(normalized(text)))return;
    receipt=null;handoff=undefined;
    const items=uncertain.get(from)!;
    items.delete(normalized(text));
    if(!items.size)uncertain.delete(from);
    drop(draft);
    notify(['已在原对话中确认发送。','Send confirmed in the original chat.']);
  }
  // A manual native submission while the reader is closed is ambiguous.
  function nativeAction(event:Event){
    if(!active&&handoff&&event.type==='input'&&event.target===handoff.native&&!content(handoff.native))handoff=undefined;
    if(!active&&receipt?.nativeText){
      if(event.type==='input'&&event.target===receipt.native&&content(receipt.native))receipt=null;
      return;
    }
    if(!active&&receipt&&event.target instanceof Node&&form(receipt.native).contains(event.target)
      &&(event.type==='submit'||event.isTrusted||content(receipt.native)))receipt=null;
  }
  document.addEventListener('input',nativeAction,listen);
  document.addEventListener('submit',nativeAction,{...listen,capture:true});
  let sendAttempt=0;
  async function submit(d:Draft,retry=false) {
    const text=d.input.value, e=editor(), from=key;
    if(!validReader() || !active || !drafts.includes(d) || !text.trim() || pending || streaming() || waitingForAnswer || busy || from!==route())return;
    if(!navigator.onLine) {
      notify(offline);
      return;
    }
    const value=normalized(text);
    // An unread record can contain a pending send for this exact text.
    if(!retry&&(unreadable.has(from)||uncertain.get(from)?.has(value))) {
      notify(unreadable.has(from)
        ? ['此前草稿尚未取回，请先核对原对话，避免重复发送。','Earlier drafts unavailable. Check the chat to avoid sending twice.']
        : unconfirmed);
      const resend=create('button','retry',t('仍要发送','Send anyway'));
      resend.onclick=event=>{
        if(!event.isTrusted||!resend.isConnected||key!==from||d.input.value!==text)return;
        status.textContent='';
        void submit(d,true);
      };
      status.append(resend);
      return;
    }
    if($('.retry',status))status.textContent='';
    const attempt=++sendAttempt;
    const current=()=>attempt===sendAttempt && !disposed && active && key===from && route()===from && pending===d;
    if(configPending()){
      notify(['请先完成原页操作','Complete the action on the original page first']);return;
    }
    if(!e||!boundComposer(e)||occupied(e)||nativeQuote(e)) {
      notify(['请查看原输入框。草稿已保留。','Check the original composer. Your draft is safe.']);
      return;
    }
    const configuration=configState();
    pending=d;updateControls();
    const lastId=turns.at(-1)?.id;
    const previous=new Set(turns.map(x=>x.id));
    try {
      if(d.quote!==undefined && !await attachQuote(e,d,current)){
        if(current()){
          if(nativeQuote(e)||occupied(e))closeReader(false);
          else notify(['请回到引用的回答重新选择，或移除引用。','Reselect the passage in its reply or remove the quote.']);
        }
        return;
      }
      if(!current()||!quoteMatches(e,d)||streaming()||!navigator.onLine)return;
      if(configPending()||configState()!==configuration||!insert(e,text)){
        if(current())closeReader(false);
        return;
      }
      // Inserting must not leave the caret in the hidden site composer.
      d.input.focus({preventScroll:true});
      if(document.activeElement===e) e.blur();
      // A throttled tab can stretch 32 short polls into several seconds.
      // Bound the wait for a usable native control, not the website's reply.
      const deadline=performance.now()+1500;
      for(let i=0;i<32;i++) {
        await delay(45);
        if(!current())return;
        if(performance.now()>deadline)break;
        const send=nativeSubmit(e);
        if(!boundComposer(e)||!quoteMatches(e,d)||streaming()||configPending()||configState()!==configuration||hasAttachments(e)||unavailable(e)
          ||normalized(content(e))!==value||d.input.value!==text||!navigator.onLine||turns.at(-1)?.id!==lastId)break;
        if(!send||isStop(send)||!visible(send)||send.disabled||send.getAttribute('aria-disabled')==='true')continue;
        const unresolved=uncertain.get(from)??new Set<string>();
        uncertain.set(from,unresolved);
        unresolved.add(value);
        save(); // A reload after this point must not silently re-enable the same send.
        receipt={draft:d,text,from,before:turns.map(stamp),native:e};
        send.click(); // exactly once, only following a manual draft submission
        if(!current())return;
        for(let j=0;j<100;) {
          await delay(75);
          if(!current())return;
          // A prepended historical question, whitespace-altered code or a
          // local echo without a reply is not confirmation of this send.
          const delivered=turns.at(-1);
          if(receipt?.echo&&(delivered?.response==='failed'||
            (delivered?.id===stoppedId&&!busy&&delivered.response!=='ready')))break;
          // Thinking is not a receipt. Don't time out a live, matched request.
          if(!busy||!receipt?.echo||delivered?.response!=='waiting')j++;
          if(receipt?.draft===d&&delivered&&turns.at(-2)?.id===lastId&&!previous.has(delivered.id)
            &&normalized(delivered.question)===value&&d.input.value===text
            &&delivered.response==='ready') {
            unresolved.delete(value);
            if(!unresolved.size)uncertain.delete(from);
            const shouldFocus=window.getSelection()?.isCollapsed!==false &&
              (document.activeElement===e||document.activeElement===document.body||d.row.contains(shadow.activeElement)
                ||(shadow.activeElement===add&&add.parentElement===dock));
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
        closeReader(false);
      }
    } catch {
      if(current())closeReader(false);
    } finally {
      if(attempt===sendAttempt && pending===d){pending=null;updateControls()}
    }
  }

  type Card = {
    card:El; row:HTMLButtonElement; heading:El; expand:HTMLButtonElement;
    index:number; question:string; hit:[number,number]|null; measured:number;
  };
  function createCard(id:string,index:number):Card {
    const card=create('div','card');
    const row=create('button','turn');
    const heading=create('span');
    heading.id='prompt-'+(++nextCardId);
    row.type='button';row.dataset.tdTurn=id;row.dir='auto';
    row.append(heading);
    row.onclick=()=>{
      jump(id,searchTerm());
      if(narrow){resetSearch();setPanel(false)}
    };
    const expand=create('button','expand');
    expand.append(t('展开','More'),glyph('M6 9l6 6 6-6'));
    expand.dataset.tdExpand='';expand.hidden=true;
    expand.setAttribute('aria-controls',heading.id);
    expand.setAttribute('aria-expanded','false');
    const item:Card={index,row,heading,card,expand,question:'',hit:null,measured:0};
    expand.onmousedown=event=>{
      if(event.button===0&&item.hit&&shadow.activeElement===query)event.preventDefault();
    };
    expand.onclick=()=>{
      const full=!card.classList.contains('full');
      const box=nav.getBoundingClientRect();
      setExpanded(item,full);
      if(item.hit)paintMatch(item);
      card.classList.toggle('tall',full&&card.offsetHeight>nav.clientHeight-16);
      const after=card.getBoundingClientRect();
      // Only the chevron animates. Keep both the disclosure and adjacent click targets
      // in their final, non-overlapping boxes from the first frame.
      if(after.top<box.top)nav.scrollTop+=after.top-box.top-8;
      else if(full&&after.bottom>box.bottom)
        nav.scrollTop+=Math.min(Math.max(0,after.top-box.top-8),after.bottom-box.bottom+8);
      if(full&&item.hit)revealHit(card);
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
  function measureCards() {
    if(!active||aside.hidden)return;
    // A streaming answer or a draft growing by one line need not reflow every card.
    const metric=nav.clientWidth-2*parseFloat(getComputedStyle(nav).paddingLeft);
    const dirty=[...rows.values()].filter(r=>!r.card.hidden&&r.measured!==metric&&!deferredCards.has(r.card));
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
      if(!clipped[i]&&shadow.activeElement===item.expand)item.row.focus({preventScroll:true});
      item.expand.hidden=!clipped[i];
      item.card.classList.toggle('clipped',clipped[i]);
      if(full[i])setExpanded(item,clipped[i]);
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
  function updateUnread(force=false) {
    if(!active)return;
    const hasUnread=unseen.size>0;
    const progress=busy||waitingForAnswer;
    if(force||pick.classList.contains('has-unread')!==hasUnread||pick.classList.contains('has-progress')!==progress
      ||pick.classList.contains('generating')!==busy){
      const suffix=(hasUnread?t('，有新回答',', new reply'):'')+
        (busy?t('，正在回答',', generating'):waitingForAnswer?t('，等待回答',', waiting for a reply'):'');
      for(const b of [pick,restore]){
        b.classList.toggle('has-unread',hasUnread);
        b.classList.toggle('has-progress',progress);
        b.classList.toggle('generating',busy);
        label(b,(b===pick?t('选择问题','Choose a question'):t('显示问题栏','Show questions'))+suffix);
      }
    }
    unreadTarget='';
    if(!hasUnread||aside.hidden){newest.hidden=true;return}
    const box=nav.getBoundingClientRect();
    let direction='';
    // A visible latest reply does not account for earlier offscreen replies.
    for(const id of [...unseen].reverse()){
      const card=rows.get(id)?.card;
      if(!card)continue;
      if(card.hidden){unreadTarget ||= id;continue}
      const rect=card.getBoundingClientRect();
      if(rect.top<box.bottom-22&&rect.bottom>box.top+22)continue;
      unreadTarget=id;direction=rect.bottom<=box.top+22?' ↑':' ↓';break;
    }
    newest.hidden=!unreadTarget;
    const text=t('新回答','New reply')+direction;
    if(unreadTarget&&newest.textContent!==text){newest.textContent=text;label(newest,text)}
  }
  nav.addEventListener('scroll',()=>updateUnread(),{passive:true});
  const previews=new WeakMap<El,HTMLImageElement>();
  function syncMaterial(card:El,user:El,reload=false){
    const photo=$<HTMLImageElement>('[data-user-message-bubble] img[src],.whitespace-pre-wrap img[src],img[data-attachment]',user);
    let material=$<HTMLButtonElement>('.material',card);
    if(photo||$('[data-file-name],a[download],[data-annotation-attachment]',user)){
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
    if(!user||!photo.matches('[data-user-message-bubble] img,.whitespace-pre-wrap img,img[data-attachment]'))return;
    const turn=turns.find(t=>t.user===user);
    const item=turn&&rows.get(turn.id);
    if(item){resumeCard(item.card);syncMaterial(item.card,user,true)}
  }
  for(const type of ['load','error'])document.addEventListener(type,imageChanged,{...listen,capture:true});
  function renderTurns(focus=false) {
    const ids=new Set(turns.map(turn=>turn.id));
    // Older messages may be loaded above the viewport. Anchor to the list the
    // user is browsing, even if the selected answer is now far offscreen.
    let anchor: {card: El; top: number}|undefined;
    if(!aside.hidden && rows.size && turns[0]?.id!==$('.turn',nav)?.dataset.tdTurn){
      const top=nav.getBoundingClientRect().top;
      for(const card of all('.card:not([hidden])',nav)){
        const rect=card.getBoundingClientRect();
        if(rect.bottom>top && ids.has($('.turn',card)!.dataset.tdTurn!)){
          anchor={card,top:rect.top};break;
        }
      }
    }
    if(previousRead&&!ids.has(previousRead.id))clearJump();
    if(currentPassage&&currentPassage.id!==selected)clearPassages();
    const batch=!rows.size?document.createDocumentFragment():null;
    // Mount every real button immediately. Only measure disclosures near
    // the opening question or the top of a long list on the first paint.
    const near=Math.ceil(innerHeight/40)*2;
    const origin=batch?turns.findIndex(t=>t.id===selected):0;
    let remeasure=focus;
    for(const [id,{card}] of rows) if(!ids.has(id)) {
      deferredCards.delete(card);card.remove();rows.delete(id);unseen.delete(id);positions.delete(id);remeasure=true;
    }
    turns.forEach(({id,question},i)=>{
      let parts=rows.get(id);
      if(!parts) {parts=createCard(id,i);rows.set(id,parts)}
      else parts.index=i;
      const {card,row,heading}=parts;
      syncMaterial(card,turns[i].user);
      if(batch)batch.append(card);
      else if(nav.children[i]!==card)nav.insertBefore(card,nav.children[i]||null);
      if(parts.question!==question) {
        resumeCard(card);parts.question=question;heading.textContent=question;parts.measured=0;remeasure=true;
      }
      if(batch&&turns.length>near*3&&i>=near&&Math.abs(i-origin)>near){
        card.classList.add('deferred');deferredCards.add(card);
      }
      const current=String(id===selected);
      if(row.getAttribute('aria-current')!==current)row.setAttribute('aria-current',current);
      card.classList.toggle('selected',id===selected);
      const unread=unseen.has(id),generating=(busy||waitingForAnswer)&&i===turns.length-1;
      row.classList.toggle('new',unread);
      row.classList.toggle('busy',generating);
      const description=generating?(busy?t('正在回答','Generating'):waitingLabel()):unread?t('未读回答','Unread reply'):null;
      if(row.getAttribute('aria-description')!==description){
        if(description)row.setAttribute('aria-description',description);
        else row.removeAttribute('aria-description');
      }
    });
    if(batch)nav.insertBefore(batch,empty);
    const title=turns.find(x=>x.id===selected)?.question??'';
    if(pickText.textContent!==title)pickText.textContent=title;
    if(remeasure||query.value.trim()){filterQuestions();measureCards()}
    if(anchor && !anchor.card.hidden)nav.scrollTop+=anchor.card.getBoundingClientRect().top-anchor.top;
    if(focus)revealSelected();
    updateUnread();
  }
  function show() {
    const showing=turns.find(t=>t.id===selected)?.answers;
    for (const turn of turns) {
      if(turn.user.hasAttribute('data-td-answer'))tag(turn.user,'answer',false);
      tag(turn.user,'hidden');
      for (const answer of turn.answers) {
        tag(answer,'hidden',turn.answers!==showing);
        tag(answer,'answer',turn.answers===showing);
      }
    }
    updateReadingState();
  }
  function updateReadingState(view=turns.find(x=>x.id===selected)){
    answerSize.disconnect();
    for(const answer of view?.answers??[])answerSize.observe(answer);
    awaiting.hidden=!view||(view===turns.at(-1)?view.response!=='waiting':!!view.answers.length);
    if(!awaiting.hidden)awaiting.textContent=view===turns.at(-1)&&waitingForAnswer
      ? waitingLabel() : t('暂未收到回答，请检查原对话。','No reply yet. Check the original chat.');
  }
  // One reversible jump, not a second history stack.
  let previousRead:ReadPoint|undefined;
  const back=button(['返回刚才的段落','Back to previous passage'],
    'M9 5l-6 6 6 6M3 11h11a6 6 0 0 1 6 6v2',()=>{
      const target=previousRead;
      if(!target||!rows.has(target.id))return;
      rememberPosition();resetSearch();
      choose(target.id);
      if(target.position)positions.set(target.id,target.position);
      else positions.delete(target.id);
      restorePosition();
      nav.scrollTop=target.top;
      clearJump();
      if(narrow)setPanel(false);
      else rows.get(selected)?.row.focus({preventScroll:true});
    });
  back.classList.add('back');
  let currentPassage:{id:string;term:RegExp;index:number;count:number}|undefined;
  const passages=create('div','passages'),ordinal=create('output');
  const prevPassage=button(['上一处匹配','Previous match'],'M6 15l6-6 6 6',()=>stepPassage(-1));
  const nextPassage=button(['下一处匹配','Next match'],'M6 9l6 6 6-6',()=>stepPassage(1));
  passages.append(prevPassage,ordinal,nextPassage);
  function mountPassages(){
    if(narrow)pencil.before(passages);
    else back.after(passages);
  }
  function clearPassages(){
    currentPassage=undefined;passages.remove();
    CSS.highlights?.delete('turndeck-passage');
  }
  function clearJump(){
    previousRead=undefined;back.remove();
    clearPassages();
  }
  function stepPassage(direction:number){
    if(!currentPassage||currentPassage.id!==selected)return;
    const {term,count,index}=currentPassage;
    const turn=turns.find(t=>t.id===selected);
    let at=(index+direction+count)%count;
    let result=findPassage(turn,term,at);
    if(result&&result.count!==count){
      at=(index+direction+result.count)%result.count;
      result=findPassage(turn,term,at);
    }
    if(result?.range)showPassage(term,at,result.count,result.range);
    else clearPassages();
  }
  function showPassage(term:RegExp,index:number,count:number,match:Range){
    if(!scroller||!match.startContainer.isConnected||match.collapsed)return;
    const box=match.getBoundingClientRect(),view=scroller.getBoundingClientRect();
    if(!box.height)return;
    pauseFollow();
    scroller.scrollTop+=box.top-view.top-Math.min(140,view.height*.28);
    rememberPosition();
    if(typeof Highlight!=='undefined')CSS.highlights?.set('turndeck-passage',new Highlight(match));
    currentPassage={id:selected,term,index,count};
    if(count>1){
      ordinal.textContent=(index+1)+' / '+count;
      if(!passages.isConnected)mountPassages();
    }else passages.remove();
  }
  function jump(id:string,term?:RegExp|null){
    const result=term&&findPassage(turns.find(t=>t.id===id),term,0);
    if(!result&&id===selected)return;
    rememberPosition();
    const before=rows.get(selected),after=rows.get(id);
    const distant=!before||!after||Math.abs(before.index-after.index)>1;
    clearJump();
    if(result||distant||beforeSearch||unseen.has(id)){
      const origin=beforeSearch?.origin;
      previousRead=origin&&rows.has(origin.id)?origin:
        {id:selected,top:beforeSearch?.top??nav.scrollTop,position:positions.get(selected)};
      if(beforeSearch)beforeSearch.origin=previousRead;
      dock.prepend(back);
    }
    if(id!==selected)choose(id);
    if(result&&result.range)showPassage(term,0,result.count,result.range);
  }
  function choose(id:string) {
    if(!active||!scroller)return;
    pauseFollow();
    const previous=selected;
    const tail=turns.at(-1);
    if(tail?.id===id)leftReply=undefined;
    else if(tail?.id===previous&&tail?.response==='ready')
      leftReply={id:previous,text:replyText(tail)};
    selected=id;saveLater();
    unseen.delete(id);
    // Switching answers only changes the old and new views. Reconcile the
    // complete list on transcript changes, never on every navigation click.
    const from=turns[rows.get(previous)?.index??-1],to=turns[rows.get(id)?.index??-1];
    if(from?.id===previous&&to?.id===id){
      for(const turn of [from,to]){
        if(from.answers!==to.answers)for(const answer of turn.answers){
          tag(answer,'hidden',turn.id!==id);
          tag(answer,'answer',turn.id===id);
        }
        const item=rows.get(turn.id)!;
        item.row.setAttribute('aria-current',String(turn.id===id));
        item.card.classList.toggle('selected',turn.id===id);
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
  const systemTheme=matchMedia('(prefers-color-scheme: dark)');
  systemTheme.addEventListener('change',schedule,listen);
  function dark() {
    const light=html.classList.contains('light') || html.dataset.theme==='light';
    return !light && (html.classList.contains('dark') || html.dataset.theme==='dark'
      || getComputedStyle(html).colorScheme==='dark' || (getComputedStyle(html).colorScheme!=='light'&&systemTheme.matches));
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
    if(active&&sidebar&&rect){
      sidebar.toggleAttribute('data-td-edge',rect.height>0&&rect.width>0&&Math.abs(rect.right-left)<1);
    }
    const available=innerWidth-left;
    if(available<310||innerHeight<340)return null;
    const compact=innerWidth<720||available<724;
    const max=Math.min(480,available-470);
    // At most one quarter of the window, less if native history takes a large share.
    const preferred=customWidth||Math.max(254,Math.min(386,innerWidth*.25,available*.31));
    const width=compact?Math.min(356,available-44):Math.round(Math.min(max,preferred));
    const chrome=currentElement('[data-ds-top-chrome],header[data-app-shell-titlebar]') || $('header',root);
    const top=chrome?Math.min(84,Math.max(0,Math.round(chrome.getBoundingClientRect().bottom))):0;
    return {left,width,top,compact,max};
  }
  let compactFocus:HTMLButtonElement|undefined;
  let writingWide=false;
  const wideEditor=()=>drafts.some(d=>!d.row.hidden&&d.row.classList.contains('large'));
  function geometry() {
    const area=main&&layout(main);
    if(!area)return false;
    const {left,top,compact,max}=area;
    writingWide=wideEditor();
    const width=writingWide?Math.max(area.width,Math.min(680,innerWidth-left-(compact?44:420))):area.width;
    const focus=shadow.activeElement;
    if(!active){widePanelOpen=true;panelOpen=!compact}
    else if(narrow!==compact){
      const editing=shadow.activeElement instanceof HTMLTextAreaElement||shadow.activeElement===query;
      panelOpen=editing||(!compact&&widePanelOpen);
    }
    const movePassages=narrow!==compact&&passages.isConnected;
    narrow=compact;
    host.toggleAttribute('data-narrow',compact);
    html.style.setProperty('--td-top',top+'px');
    // A floating native sidebar may cover the left part of a full-width main.
    const overlay=useDoc?0:Math.max(0,left-Math.round(main!.getBoundingClientRect().left));
    // Leave a real gutter for Restore when collapsed. It must not intercept
    // a click on a citation, heading or link at the edge of the answer.
    scroller!.style.setProperty('--td-space',(overlay+(narrow?0:panelOpen?width:46))+'px');
    html.style.setProperty('--td-gutter',narrow?'0px':'26px');
    html.style.setProperty('--td-left',left+'px');
    html.style.setProperty('--td-bottom',narrow?'60px':'0px');
    html.style.setProperty('--td-bg',getComputedStyle(document.body).backgroundColor);
    awaiting.style.left=(left+(!narrow&&panelOpen?width:0)+30)+'px';
    aside.style.width=width+'px';
    aside.hidden=!panelOpen;
    dismiss.hidden=shade.hidden=!narrow||!panelOpen;
    if(narrow&&panelOpen){
      aside.setAttribute('role','dialog');aside.setAttribute('aria-modal','true');
    }else{
      aside.removeAttribute('role');aside.removeAttribute('aria-modal');
    }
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
    utility.hidden=false;
    if(active&&narrow&&!panelOpen&&(aside.contains(focus)||focus===restore)){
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
  function revealSelected(){
    if(!aside.hidden)rows.get(selected)?.card.scrollIntoView({block:'nearest'});
  }
  function setPanel(show:boolean){
    if(!active)return;
    rememberPosition();
    if(!narrow)widePanelOpen=show;
    panelOpen=show;
    if(!geometry()){closeReader(false);return}
    if(show) {
      measureCards();revealSelected();updateUnread();
      if(!search.hidden)query.focus({preventScroll:true});
      else rows.get(selected)?.row.focus({preventScroll:true});
      for(const d of drafts)size(d.input);
    } else if(narrow)pick.focus({preventScroll:true});
    else restore.focus({preventScroll:true});
  }
  // On a long thread, changing the line count of earlier questions can move
  // the current card by several screens. Anchor the question being browsed,
  // even when the user has deliberately scrolled away from the selected one.
  function listAnchor(){
    if(aside.hidden||nav.scrollTop<1)return;
    const box=nav.getBoundingClientRect();
    const card=rows.get(selected)?.card,rect=card?.getBoundingClientRect();
    if(card&&rect&&rect.top>=box.top&&rect.top<box.bottom-22)return {card,y:rect.top-box.top};
    for(const dy of [8,24]){
      const hit=shadow.elementFromPoint(box.left+box.width/2,box.top+dy)?.closest<El>('.card');
      if(hit)return {card:hit,y:hit.getBoundingClientRect().top-box.top};
    }
  }
  function reflowColumns(){
    const anchor=listAnchor();
    if(!geometry()){closeReader(false);return}
    measureCards();
    for(const d of drafts)size(d.input);
    const focused=drafts.find(d=>d.input===shadow.activeElement);
    if(focused)focusDraft(focused);
    if(anchor&&!aside.hidden){
      const rect=anchor.card.getBoundingClientRect();
      nav.scrollTop+=rect.top-nav.getBoundingClientRect().top-Math.max(anchor.y,22-rect.height);
    }
    updateUnread();
  }
  function resizeReader(){
    if(active)reflowColumns();
    schedule();
  }
  // The reader may resume once per visit. A temporary fallback or a native
  // edit must not start a loop in which both composers fight over focus.
  let preferSplit=false, viewReady=false, mayResume=true, viewRevision=0;
  // A preference or bookmark read must never hold the entire native entry hostage.
  async function readMetadata<T>(request:Promise<T>|undefined){
    let timer=0;
    try{
      return await Promise.race([request,new Promise<undefined>(resolve=>{
        timer=window.setTimeout(()=>resolve(undefined),350);
      })]);
    }finally{clearTimeout(timer)}
  }
  async function view(split?:boolean){
    const revision=++viewRevision;
    if(split!==undefined)preferSplit=split;
    try{
      const saved=await readMetadata(runtime?.sendMessage({op:'view',split}));
      if(revision===viewRevision&&typeof saved==='boolean')preferSplit=saved;
    }catch{/* Continue in this tab when the browser storage is unavailable. */}
    if(revision===viewRevision&&!disposed){viewReady=true;schedule()}
  }
  // Read only explicit account markers, never display names, message text,
  // cookies or session credentials. An unidentifiable account is page-only.
  function identity(path:string){
    if(!path)return '';
    if(new URLSearchParams(location.search).get('temporary-chat')==='true' ||
      currentElement('main[data-temporary-chat="true"],form[data-temporary-chat="true"]'))return 'temporary';
    if(path.startsWith('/uc/')||currentElement('form[data-logged-out]:not([data-logged-out="false"])'))return 'guest';
    const marker=currentElement('[data-testid="accounts-profile-button"],[data-testid="profile-button"],#accounts-profile-button');
    const uid=html.dataset.themeUserId || marker?.dataset.userId || marker?.querySelector<El>('[data-user-id]')?.dataset.userId ||
      $('meta[name="user-id"]')?.getAttribute('content') || html.dataset.userId || document.body.dataset.userId;
    if(!uid || !/^[\w-]{6,128}$/.test(uid))return '';
    const workspace=html.dataset.themeAccountId||marker?.dataset.workspaceId||html.dataset.workspaceId||'';
    return JSON.stringify([uid,workspace]);
  }
  let account='',scope:string|undefined;
  const recoverable=()=>account==='guest'||!!scope;
  async function identify(user:string,path:string,epoch:number){
    if(!user.startsWith('['))return;
    try{
      const bytes=new TextEncoder().encode(JSON.stringify([user,path]));
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      if(disposed||epoch!==scopeEpoch||account!==user||path!==key)return;
      scope=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
      const records=await readMetadata(runtime?.sendMessage({op:'place',scope,key:path}));
      if(epoch===scopeEpoch&&Array.isArray(records))bookmarks=records as Bookmark[];
    }finally{
      if(epoch===scopeEpoch){identifying=false;schedule()}
    }
  }
  let scopeEpoch=0,identifying=false;

  // Opening the same untouched page should not quantize a text anchor
  // again. Only re-sample after the native reading position has moved.
  let followOriginal=false,originalOffset=0,originalWindow=0;
  function open(automatic=false){
    if(active||disposed)return;
    const e=editor();
    main=conversation();
    if(!main||!e||!surface(main,e,key,true)){entry.hidden=true;return}
    const next=collect(main);
    if(!next.length) {
      entry.hidden=true;
      return;
    }
    reconcile(next);handoff=undefined;
    replaceTurns(next);
    const oldScroll=findScroll(turns[0].user);
    useDoc=!oldScroll || oldScroll===main;
    scroller=useDoc?main:oldScroll;
    if(!scroller || !geometry()){entry.hidden=true;return}
    savedX=Math.max(0,Math.round(main.getBoundingClientRect().left));
    originalDocY=window.scrollY;
    beforeScroll=scroller.scrollTop;
    beforeLeft=scroller.scrollLeft;
    const moved=followOriginal&&(Math.abs(beforeScroll-originalOffset)>1||Math.abs(window.scrollY-originalWindow)>1);
    const direct=location.hash.slice(1)||new URLSearchParams(location.search).get('message_id');
    const explicit=direct&&turns.find(t=>[t.promptId,t.replyId,t.id].includes(direct));
    const last=bookmarks[0];
    const resumed=!direct&&!selected&&last&&turns.find(t=>t.promptId===last[0]&&version(t)===last[1]);
    if(resumed)positions.set(resumed.id,bookmarkPlace(resumed,last));
    const selectedBefore=explicit||resumed||(!moved&&turns.find(turn=>turn.id===selected));
    const viewport=oldScroll?.getBoundingClientRect()??
      new DOMRect(savedX,layout(main)?.top??0,innerWidth-savedX,innerHeight);
    const visibleStart=Math.max(0,viewport.top,layout(main)?.top??0);
    const initial=selectedBefore || turns.find(turn=>[turn.user,...turn.answers].some(el=>{
      const b=el.getBoundingClientRect();
      return b.bottom>visibleStart+12&&b.top<Math.min(viewport.bottom,innerHeight);
    })) || turns.at(-1)!;
    if(!selectedBefore) {
      const first=initial.answers[0];
      if(first){
        const y=Math.max(0,visibleStart-first.getBoundingClientRect().top);
        const anchor=y>0?textAnchor(viewport,node=>initial.answers.some(answer=>answer.contains(node))):undefined;
        positions.set(initial.id,{y,left:beforeLeft,anchor});
      }
    }
    active=true;followOriginal=false;mayResume=false;
    if(!automatic)void view(true);
    trackSidebar();
    html.dataset.tdActive=useDoc?'document':'classic';
    tag(main,useDoc?'document':'classic');
    tag(scroller,'scroll');
    composer=e.closest('[data-thread-composer-backdrop],footer[data-ds-composer],#thread-bottom-container')||form(e);
    tag(composer,'form');
    entry.hidden=true;sendNotice.textContent='';
    busy=streaming();syncWaiting();watchReply();
    if(!drafts.length)void loadDrafts();
    for(const d of drafts)size(d.input);
    selected='';
    choose(initial.id);
    if(!automatic){
      if(narrow)pick.focus({preventScroll:true});
      else rows.get(selected)?.row.focus({preventScroll:true});
    }
    scroller.addEventListener('scroll',rememberPosition,{passive:true});
    if(scroller.scrollTop>0){appliedScroll=-1;rememberPosition()}
    revealSelected();
    updateControls();
    syncNative();
    if(content(e))notify(['原输入框已有内容，返回原界面可继续编辑','Your native draft is preserved in the original view.']);
  }
  function closeReader(focus:boolean) {
    if(!active)return;
    pauseFollow();storePlace();clearTimeout(placeTimer);
    if(pending&&receipt&&main)reconcile(collect(main));
    rememberPosition();
    scroller?.removeEventListener('scroll',rememberPosition);
    appliedScroll=-1;
    followOriginal=focus;
    for(const card of deferredCards)resumeCard(card);
    active=false;streamObserver.disconnect();answerSize.disconnect();sidebarSize.disconnect();
    watchedSidebar?.removeAttribute('data-td-edge');watchedSidebar=null;
    clearTimeout(answerTimer);waitingForAnswer=false;waitingId='';awaiting.hidden=true;
    delete html.dataset.tdActive;
    for(const el of tagged) for(const name of ['document','classic','scroll','form','hidden','answer'])el.removeAttribute('data-td-'+name);
    tagged.clear();
    for(const name of ['document','classic','scroll','form','hidden','answer']){
      const attr='data-td-'+name;
      for(const el of all('['+attr+']'))el.removeAttribute(attr);
    }
    scroller?.style.removeProperty('--td-space');
    for(const prop of ['--td-left','--td-top','--td-bg','--td-bottom','--td-gutter'])html.style.removeProperty(prop);
    aside.hidden=utility.hidden=bar.hidden=shade.hidden=restore.hidden=true;
    menu(false);clearJump();leftReply=undefined;resetSearch();entry.hidden=false;
    if(scroller?.isConnected && route()===key) {
      scroller.scrollLeft=beforeLeft;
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
        originalOffset=scroller.scrollTop;originalWindow=window.scrollY;
      }
    }
    if(focus){void view(false);entry.focus({preventScroll:true})}
    main=scroller=composer=null;
    if(pending&&route()===key)reportSend(uncertain.get(key)?.has(normalized(pending.input.value))?unconfirmed:
      ['尚未发送，草稿已保留。请查看原输入框。','Not sent. Draft kept. Check the original composer.']);
    clearTimeout(noticeTimer);status.textContent='';
    pending=null;
  }
  // Refresh only our own copy. Recreating the controls would discard text
  // selections, IME composition, scroll positions and pending undo actions.
  function refreshLanguage(){
    zh=chinese();
    for(const b of new Set([entry,fold,add,stop,back,prevPassage,nextPassage,...shadow.querySelectorAll('button')])){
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
    query.placeholder=t('查找问题和回答','Find questions and answers');
    query.setAttribute('aria-label',query.placeholder);
    empty.textContent=t('已加载内容中未找到','Not found in loaded messages');
    older.textContent=t('加载更早的问题','Load earlier questions');
    undo.textContent=t('撤销删除','Undo removal');
    retryRead.textContent=t('重新读取此前草稿','Retry loading drafts');
    if(sendNotice.textContent)sendNotice.textContent=t(...noticeCopy);
    if(status.firstChild&&statusCopy){
      status.firstChild.nodeValue=t(...statusCopy);
      const retry=$('.retry',status);
      if(retry)retry.textContent=t('仍要发送','Send anyway');
    }
    for(const {input,row,quote} of [...drafts,...removed.map(item=>item.draft)]){
      describeRetention(input);
      if(!row.isConnected)for(const b of row.querySelectorAll('button')){
        const words=titles.get(b);
        if(words)label(b,t(...words));
      }
      const missing=$('.quote span',row);
      if(missing&&!quote)missing.textContent=missing.title=missingQuote();
      input.placeholder=t('继续提问…','Ask a follow-up…');
      if(row.classList.contains('large'))label($<HTMLButtonElement>('.enlarge',row)!,t('收起编辑','Shrink editor'));
    }
    for(const {card,expand} of rows.values()){
      expand.firstChild!.nodeValue=card.classList.contains('full')?t('收起','Less'):t('展开','More');
    }
    if(active){updateReadingState();renderTurns();updateControls();updateUnread(true);measureCards()}
  }
  function refresh() {
    refreshFrame=0;
    if(disposed||!validReader())return;
    try {
      const path=route();
      const user=identity(path);
      if(key!==path || account!==user) {
        const switched=account!==user;
        const changing=key!==path;
        const reopen=active&&!changing&&!pending;
        // A hop through the empty home route does not prove the transcript
        // has changed. Keep its binding until the next surface is coherent.
        if(switched||!recoverable()){
          known.clear();deadlines.clear();pageOnly.clear();quotedRows.clear();unreadable.clear();uncertain.clear();
        }
        if(!switched)storePlace();
        bookmarks=[];account=user;scope=undefined;scopeEpoch++;
        identifying=user.startsWith('[');
        if(identifying)void identify(user,path,scopeEpoch).catch(()=>{});
        mayResume=changing||reopen||mayResume;
        if(changing){viewReady=false;void view()}
        receipt=null;handoff=undefined;pressedQuote=undefined;closeReader(false);sendNotice.textContent='';
        forgetRemoval();editing=undefined;followOriginal=false;
        key=path;readEpoch++;selected='';waitingId='';waitingForAnswer=false;stoppedId='';
        turns=[];drafts=[];rows.clear();unseen.clear();positions.clear();
        folded=false;preview.hidden=newest.hidden=empty.hidden=true;
        previewText.textContent=pickText.textContent=query.value='';
        group.replaceChildren();dock.replaceChildren(newest);nav.replaceChildren(empty);
      }
      const e=editor();
      const m=conversation();
      if(zh!==chinese())refreshLanguage();
      const night=dark();
      if(host.hasAttribute('data-dark')!==night) {
        // Apply text and surfaces together. Cross-fading opposite palettes briefly erases the text.
        host.setAttribute('data-theme-change','');
        host.toggleAttribute('data-dark',night);
        requestAnimationFrame(()=>host.removeAttribute('data-theme-change'));
        if(active)geometry();
      }
      const workspace=currentElement('[data-testid="canvas-panel"],[data-testid="file-viewer"],[data-artifact-panel="open"]');
      if(workspace&&visible(workspace)){
        if(active)mayResume=true;
        closeReader(false);entry.hidden=true;return;
      }
      if(!key||!m||!e||!surface(m,e,key,true)||innerWidth<310||innerHeight<340) {
        closeReader(false); entry.hidden=true;return;
      }
      if(!active) {
        if(receipt?.nativeText&&editor()===receipt.native)reconcile(collect(m));
        if(!viewReady||identifying){entry.hidden=true;return}
        entry.hidden=!layout(m)||!$('[data-user-message-bubble],[data-message-author-role="user"],[data-message-role="user"],[data-turn="user"]',m);
        if(!entry.hidden&&mayResume&&preferSplit){
          const focused=document.activeElement;
          const writing=focused instanceof HTMLElement && (focused.isContentEditable ||
            focused.matches('textarea,input,[role="textbox"]'));
          if(!writing&&window.getSelection()?.isCollapsed!==false&&!occupied(e)&&!nativeQuote(e)&&!$('dialog[open],[aria-modal="true"]')){
            mayResume=false;
            open(true);
          }
        }
        return;
      }
      if(m!==main || !scroller?.isConnected || !composer?.contains(e)) {closeReader(false);schedule();return}
      trackSidebar();
      const next=collect(m);
      if(!next.length || !next.some(x=>x.id===selected)) {closeReader(false);return}
      const changes=next.length!==turns.length || next.some((x,i)=>{
        const y=turns[i];
        return x.response!==y.response||x.assistant!==y.assistant||x.user!==y.user||x.id!==y.id||x.question!==y.question||x.promptId!==y.promptId||x.replyId!==y.replyId||x.answers.length!==y.answers.length||x.answers.some((a,j)=>a!==y.answers[j]);
      });
      const generation=streaming(next.at(-1));
      const stateChanged=busy!==generation;
      if(stateChanged&&!generation)waitingId='';
      if((stateChanged&&generation)||next.at(-1)?.id!==stoppedId)stoppedId='';
      if(!generation)pauseFollow();
      busy=generation;
      if(changes) {
        reconcile(next);
        // History can be prepended in batches. Only mark a reply as unread
        // when it arrives at the tail, possibly later than its question.
        const last=next.at(-1)!,prior=turns.at(-1);
        const appended=next.at(-2)?.id===prior?.id&&!rows.has(last.id);
        const arrived=last.id===prior?.id&&prior.response!=='ready';
        if(last.response!=='ready')unseen.delete(last.id);
        else if(last.id!==selected&&(appended||arrived))unseen.add(last.id);
        const reset=replaceTurns(next);
        syncWaiting();watchReply();show();checkGrowth();
        if(reset)restorePosition();
      }else if(stateChanged){
        syncWaiting();
        updateReadingState();
      }
      if(changes||stateChanged) {
        renderTurns();updateControls();
      }
      syncNative();
    } catch {closeReader(false);entry.hidden=true}
  }
  function schedule(){if(!refreshFrame&&!disposed)refreshFrame=requestAnimationFrame(refresh)}
  // Streaming text changes within a known answer do not affect the question list.
  // Only compare a reply the user has already left, and stop at its
  // first substantive addition. Cosmetic mutations never create unread dots.
  let leftReply:{id:string;text:string}|undefined;
  function replyText(turn:Turn){
    if(!turn.assistant)return '';
    const bodies=all(answerBody,turn.assistant);
    const out:string[]=[];
    for(const el of bodies.length?bodies:[turn.assistant]){
      const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      for(let n=w.nextNode();n;n=w.nextNode()){
        if(!n.parentElement?.closest(inactive+',button,[role="status"],script,style,svg,.sr-only'))out.push(n.textContent||'');
      }
    }
    return out.join('').replace(/\s+/gu,'');
  }
  function checkGrowth(){
    if(!leftReply||!active)return;
    const tail=turns.at(-1);
    if(!tail||tail.id!==leftReply.id||tail.id===selected){leftReply=undefined;return}
    if(tail.response!=='ready'||replyText(tail).length<=leftReply.text.length)return;
    leftReply=undefined;
    unseen.add(tail.id);
    const row=rows.get(tail.id)?.row;
    row?.classList.add('new');
    if(row&&!row.classList.contains('busy'))row.setAttribute('aria-description',t('未读回答','Unread reply'));
    updateUnread();
  }
  const streamObserver=new MutationObserver(records=>{
    if(following)followEnd();
    if(leftReply&&records.some(r=>r.type!=='attributes'))checkGrowth();
    if(records.some(r=>r.type==='attributes'&&(r.attributeName!=='class'?turns.at(-1)?.response!=='ready':
      /(?:^|\s)result-streaming(?:\s|$)/.test(r.oldValue||'') !==
      (r.target as Element).classList.contains('result-streaming'))))schedule();
  });
  function watchReply(){
    streamObserver.disconnect();
    if(active)for(const el of turns.at(-1)?.answers??[])
      streamObserver.observe(el,{subtree:true,childList:true,characterData:true,attributeFilter:['class','src','srcset'],attributeOldValue:true});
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
    positions.delete(turn.id);
    if(turn.id===selected)restorePosition();
  }
  const structural=needs+','+'[data-chatgpt-assistant-response],[data-transcript-key],.result-streaming,[data-message-author-role],[data-is-streaming],'+failure;
  const observer = new MutationObserver(records=>{
    if(disposed||!validReader())return;
    if(key!==route()){schedule();return}
    for(const record of records){
      const node=record.target instanceof Element?record.target:record.target.parentElement;
      if(!node)continue;
      const attr=record.attributeName;
      if(node===html){schedule();continue}
      if(attr==='aria-expanded'&&node.getAttribute('aria-controls')==='ds-sidebar'){
        requestAnimationFrame(resizeReader);
        clearTimeout(resizeTimer);resizeTimer=window.setTimeout(resizeReader,350);
      }
      const tail=active?turns.at(-1):undefined;
      // The website can fill an existing empty text node in place. Observe
      // only the transition to actual content, not every subsequent token.
      const waiting=tail?.response==='waiting'&&tail.assistant?.contains(node);
      if(record.type==='characterData'){
        if(waiting||receipt?.nativeText||node.closest(configSelector))schedule();
        if(active && node.closest('[data-user-message-bubble],[data-turn="user"],[data-message-author-role="user"],[data-message-role="user"]'))schedule();
        continue;
      }
      if(attr==='hidden'||attr==='aria-hidden'||attr==='class'||attr==='style'){
        // Ignore styling churn within Markdown, the composer and native menus.
        if(!active)continue;
        if(attr==='class' && node.classList.contains('hidden')===(record.oldValue||'').split(/\s+/).includes('hidden'))continue;
        if(attr==='style' && (node as HTMLElement).style.display!=='none' && !/display:\s*none/.test(record.oldValue||''))continue;
        if(!(node.matches(selector)||node.matches(configSelector)||node.matches('[data-message-author-role]')||
          waiting||node.matches(needs)||node.matches(streamMarker)||node.querySelector(streamMarker)||
          (main?.contains(node)&&!node.closest(selector)&&node.querySelector(selector))))continue;
      }
      if(active&&main?.isConnected&&host.isConnected&&node.closest('#ds-sidebar')&&identity(key)===account)continue;
      // Hidden answers may have only a test id, or contain tool or reasoning
      // results. Use the same message membership as the visible reader.
      const turn=active && record.type==='childList' && node.closest<El>(selector);
      if(turn && answerNodes.has(turn)){
        checkReplacement(node,record);
        if(!waiting&&![...record.addedNodes,...record.removedNodes].some(child=>child instanceof Element &&
          (child.matches(structural) || child.querySelector(structural))))continue;
      }
      schedule();
    }
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeOldValue:true,
    attributeFilter:['data-requires-user-action','data-response-for','data-model-selector','data-tool-mode','data-reasoning-selector','aria-busy','data-app-shell-active-page','aria-expanded','data-testid','data-message-complete','data-turn','data-message-role','data-is-streaming',
      'aria-label','data-streaming','data-message-status','data-stop-generating','data-turn-id','data-message-id','data-message-author-role','data-transcript-key','data-final-response','data-chatgpt-assistant-response','data-composer-primary-action','data-composer-voice-start',
      'data-user-id','data-workspace-id','data-logged-out','data-temporary-chat','hidden','aria-hidden','style','class','data-conversation-id','data-conversation']});
  if(document.head)observer.observe(document.head,{subtree:true,childList:true,attributes:true,attributeFilter:['content']});
  observer.observe(html,{childList:true,attributes:true,attributeFilter:['class','data-theme','lang','data-theme-account-id','data-theme-user-id','data-user-id','data-workspace-id']});
  // SPA history changes can arrive before (or without) a DOM mutation.
  function onNavigation(){
    if(key!==route()){
      // Detach the old controls synchronously, before a new input event. The
      // page can keep showing its previous transcript while loading history.
      closeReader(false);
      entry.hidden=true;
    }
    schedule();
  }
  (window as Window & {navigation?:EventTarget}).navigation?.addEventListener('currententrychange',onNavigation,listen);
  window.addEventListener('hashchange',schedule,listen);
  window.addEventListener('pageshow',validReader,listen);
  document.addEventListener('visibilitychange',validReader,listen);
  document.addEventListener('pointerdown',validReader,{...listen,capture:true});
  document.addEventListener('keydown',validReader,{...listen,capture:true});
  window.addEventListener('resize',resizeReader,listen);
  // Observe the actual native edge throughout a width transition. A fixed
  // delay alone leaves both overlap and blank frames on slower machines.
  let watchedSidebar:El|null=null;
  const sidebarSize=new ResizeObserver(()=>{
    if(active&&watchedSidebar?.isConnected&&Math.abs(watchedSidebar.getBoundingClientRect().right-
      parseFloat(html.style.getPropertyValue('--td-left')))>0.5)resizeReader();
  });
  function trackSidebar(){
    const sidebar=$('#ds-sidebar');
    if(sidebar===watchedSidebar)return;
    watchedSidebar?.removeAttribute('data-td-edge');
    sidebarSize.disconnect();watchedSidebar=sidebar;
    if(sidebar){
      const rect=sidebar.getBoundingClientRect();
      sidebar.toggleAttribute('data-td-edge',rect.height>0&&rect.width>0&&
        Math.abs(rect.right-parseFloat(html.style.getPropertyValue('--td-left')))<1);
      sidebarSize.observe(sidebar);
    }
  }
  let previousWidth=0,previousHeight=0;
  const panelSize=new ResizeObserver(([entry])=>{
    if(previousHeight!==entry.contentRect.height){previousHeight=entry.contentRect.height;resumeNearby()}
    if(previousWidth!==entry.contentRect.width){previousWidth=entry.contentRect.width;measureCards()}
    else if(active&&!aside.hidden)updateLongCards();
    updateUnread();
  });
  panelSize.observe(nav);
  document.addEventListener('transitionend',event=>{
    if(event.target instanceof HTMLElement && event.target.matches('#ds-sidebar, :has(> #ds-sidebar)'))resizeReader();
  },listen);
  window.addEventListener('popstate',onNavigation,listen);
  window.addEventListener('pageshow',schedule,listen);
  const resumeIfIdle=()=>{if(!active&&mayResume&&preferSplit)schedule()};
  document.addEventListener('focusout',resumeIfIdle,listen);
  document.addEventListener('selectionchange',resumeIfIdle,listen);
  document.addEventListener('focusin',event=>{
    if(active && !pending && !nativeInsert && event.target===editor())closeReader(false);
  },listen);
  function dismissMenu(event:Event){
    if(!choices.hidden&&!event.composedPath().includes(utility))menu(false);
  }
  document.addEventListener('pointerdown',dismissMenu,listen);
  document.addEventListener('focusin',dismissMenu,listen);
  shadow.addEventListener('focusin',dismissMenu,listen);
  document.addEventListener('keydown',event=>{
    if(!active||event.key!=='Escape'||event.isComposing||event.keyCode===229||event.defaultPrevented)return;
    if(!choices.hidden){menu(false);more.focus()}
    else if(!aside.hidden&&!search.hidden)clearSearch.click();
    else if(narrow&&panelOpen)setPanel(false);
    else if(event.target===host)closeReader(true);
    else return;
    event.preventDefault();
  },listen);
  function validReader(){
    if(!host.isConnected || (extensionId && !runtime?.id))dispose();
    return !disposed;
  }
  function dispose(){
    if(disposed)return;
    closeReader(false);disposed=true;readEpoch++;forgetRemoval();clearTimeout(sendNoticeTimer);
    clearTimeout(resizeTimer);observer.disconnect();panelSize.disconnect();live.abort();cancelAnimationFrame(refreshFrame);host.remove();
  }
  host.addEventListener('turndeck:dispose',dispose,{once:true});
  refresh();
})();
