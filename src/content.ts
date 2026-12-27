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
    for(const name of ['document','classic','scroll','form','hidden','answer','shared','paper']){
      const attr='data-td-'+name;
      document.querySelectorAll('['+attr+']').forEach(el=>el.removeAttribute(attr));
    }
  }
  type El = HTMLElement;
  type Turn = {id: string; question: string; user: El; answers: El[]; promptId?: string; replyId?: string;
    assistant?: El; segments?: El[]; shared?:Turn[]; incompleteGroup?:boolean; response?: 'waiting'|'ready'|'failed'};
  type Draft = {originalOnly?:boolean;storageId:string;pageOnly?:boolean;awaitingDelivery?:string;expires:number; quote?:Quote|null; source?:QuoteSource; files?:File[]|null; filesMissing?:boolean; order: number; row: El; input: HTMLTextAreaElement; send: HTMLButtonElement};
  type RetentionUpdate={op:string;prior:string;enabled:boolean;epoch:string};
  type Listener=(message:RetentionUpdate,sender:{id?:string})=>void;
  type Session = {id?:string; onMessage?:{addListener(fn:Listener):void;removeListener(fn:Listener):void}; sendMessage(message: unknown): Promise<unknown>};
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
    @media print { :host { display:none!important } }
    :host { all:initial; color-scheme:light;
      --bg:#f5f6f4; --ink:#192320; --body:#444d4a; --muted:#596560; --sub:#65706b;
      --rule:#e1e6e3; --edge:#d7dedb; --surface:#fff; --shade:#eaeeec; --hover:#0e32240e;
      --sel:#e0ede7; --accent:#176657; --dot:#268270; --on:#fff; --danger:#ad3b2d;
      --active:#ecf5f0; --focus:#72a89a; --quiet:#fcfdfc; --disabled:#edf0ee;
      --shadow:0 1px 2px #16291f08,0 3px 9px #16291f05;
      --float:0 2px 5px #10261e0a,0 12px 38px -8px #10261e33;
      --pad:clamp(12px,1vw,18px); --inset:16px; --rim:9px; --action:32px;
      font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans CJK SC",sans-serif;
      color:var(--ink); -webkit-font-smoothing:antialiased; text-align:start; }
    :host([data-dark]) { color-scheme:dark;
      --bg:#1b1e1d; --ink:#f3f6f4; --body:#cdd3d0; --muted:#abb7b1; --sub:#a8b3af;
      --rule:#373e3b; --edge:#424b47; --surface:#2a2e2c; --shade:#292e2b; --hover:#ddfff212;
      --sel:#253e36; --accent:#8addc4; --dot:#74cab2; --on:#132b23; --danger:#ffaea1;
      --active:#233a32; --focus:#609f8e; --quiet:#232725; --disabled:#393f3c;
      --shadow:0 1px 4px #0002; --float:0 2px 6px #0003,0 12px 36px #0006 }
    * { box-sizing:border-box; scrollbar-width:thin; scrollbar-color:transparent transparent }
    *:hover { scrollbar-color:color-mix(in srgb,var(--muted) 26%,transparent) transparent }
    [hidden] { display:none!important }
    button,input,textarea { appearance:none; font:inherit; border:none; background:none; color:inherit;
      padding:0; margin:0; min-width:0 }
    button { cursor:pointer; border-radius:8px; transition:background-color .12s ease-out,color .12s ease-out; touch-action:manipulation }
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
      flex-direction:column; background:var(--bg); border:0;
      isolation:isolate; container-type:inline-size }
    /* Reserve an optical gutter without shifting the drag edge or obscuring native history. */
    aside:not([role=dialog],.composing) { margin-bottom:8px; padding-left:8px; background:var(--td-bg) }
    aside:not([role=dialog],.composing)::before { content:""; position:absolute; inset:0 0 0 8px;
      background:var(--bg); border-radius:20px; pointer-events:none; z-index:-1 }
    .resize-handle { position:absolute; top:0; right:-4px; bottom:0; width:8px; touch-action:none; cursor:col-resize }
    .resize-handle:after { content:""; position:absolute; inset:16px 3px; border-radius:2px; transition:background .12s ease-out .06s }
    .resize-handle:hover:after,.resize-handle:active:after { background:color-mix(in srgb,var(--dot) 60%,transparent) }
    .tools,.dock,.search,.mobile-bar { display:flex; align-items:center; gap:4px }
    .search { background:var(--surface); margin:var(--pad) var(--pad) 0; padding:0 4px 0 var(--inset); height:40px;
      border-radius:12px; flex:none; color:var(--sub); box-shadow:0 0 0 1px var(--edge) }
    .search:focus-within { box-shadow:0 0 0 1px var(--dot),0 0 0 4px color-mix(in srgb,var(--dot) 8%,transparent) }
    .search:focus-within>svg { color:var(--accent) }
    .search input { outline:none; flex:1; margin-left:4px; color:var(--ink); min-width:0 }
    .search svg { width:17px; height:17px }
    .empty { padding:20px 12px; color:var(--muted); text-align:center }
    nav,.drafts { overflow:auto; overscroll-behavior:contain; scroll-padding-block:6px }
    nav { padding:var(--pad); flex:1; overflow-anchor:none; min-height:48px; scrollbar-width:none }
    /* Keep question geometry fixed across hover, keyboard focus and selection. */
    .card { position:relative; --card:var(--bg); background:var(--card); --vertical:10px;
      border-radius:12px; margin:0 0 8px; transition:background-color .12s ease-out }
    .card.deferred { content-visibility:auto; contain-intrinsic-block-size:auto 52px; overflow:clip }
    .card:has(+ .empty) { margin-bottom:0 }
    @media (hover:hover) {
      .card:hover { --card:var(--shade) }
      .card.selected:hover { --card:color-mix(in srgb,var(--dot) 6%,var(--sel)) }
    }
    .card.selected { --card:var(--sel) }
    .card:has(.turn:active) { --card:color-mix(in srgb,var(--dot) 16%,var(--bg)); transition:none }
    .card.selected:before { content:""; position:absolute; left:5px; top:var(--vertical);
      width:3px; height:24px; border-radius:3px; background:var(--dot); pointer-events:none }
    .turn,.turn:enabled:is(:hover,:active) { display:block; text-align:start; width:100%; padding:var(--vertical) var(--inset);
      color:var(--body); background:none; font-size:15px; line-height:24px; overflow-wrap:anywhere;
      border-radius:inherit; line-break:strict; text-wrap:pretty }
    .card:is(:hover,.selected) .turn { color:var(--ink) }
    .card.selected .turn { -webkit-text-stroke:.18px }
    .card:not(.clipped,.full) .turn span { text-wrap:balance }
    .turn small { display:block; font-size:12px; line-height:19px; color:var(--muted); -webkit-text-stroke:0 }
    .turn span { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3;
      white-space:pre-wrap; overflow:hidden }
    /* Only the last line yields space to the independent disclosure. */
    .clipped:not(.full) span:before { content:""; float:right; width:60px; height:calc(3lh - 1px);
      shape-outside:inset(2lh 0 0 0) }
    .card.full span { display:block }
    .card.full:not(.tall) span:after { content:""; display:inline-block; width:60px; height:1px }
    .expand { position:absolute; right:calc(var(--inset) - 6px); bottom:calc(var(--vertical) - 4px);
      font-size:13px; height:32px; display:flex; align-items:center; gap:2px; color:var(--muted); padding:0 5px }
    mark { background:light-dark(#ffe5a3,#705322); color:var(--ink); border-radius:3px; box-decoration-break:clone }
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
    .expand:enabled:hover { background:var(--hover) }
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
    /* The active editor has a complete outline. The reading mark belongs to the question alone. */
    .drafts { padding:4px; margin:0 -4px -4px; display:flex; flex-direction:column; gap:7px;
      overflow-anchor:none; min-height:0; scrollbar-width:none }
    .draft { --text-inset:calc(var(--inset) - var(--rim));
      display:flex; align-items:center; flex-wrap:wrap; gap:6px 4px; flex:none;
      padding:8px calc(var(--rim) - 1px); background:var(--surface); border:1px solid var(--edge);
      border-radius:16px; box-shadow:var(--shadow); transition:border-color .12s,box-shadow .12s }
    .multiple .draft:not(:focus-within) { background:var(--quiet); border-color:var(--rule); box-shadow:none }
    .multiple .draft:not(:focus-within) textarea { color:var(--body) }
    .draft:focus-within { border-color:var(--focus);
      box-shadow:0 0 0 3px color-mix(in srgb,var(--dot) 9%,transparent),var(--shadow) }
    .drafts:focus-visible { outline:2px solid var(--dot); outline-offset:-2px; border-radius:18px }
    .draft,.tools { cursor:text }
    textarea { outline:none; resize:none; display:block; width:100%; line-height:24px; font-size:15px;
      padding:0 0 0 var(--text-inset); min-height:24px; max-height:18vh; caret-color:var(--accent) }
    textarea::placeholder,input::placeholder { color:var(--sub); opacity:1 }
    .quote { display:flex; flex:1 0 100%; min-width:0; align-items:center; gap:6px; margin:1px 0 2px; padding:5px 4px 5px 10px; border-radius:2px 9px 9px 2px; background:var(--active);
      border-left:2px solid var(--dot); color:var(--muted); font-size:13px; line-height:19px }
    .quote span { flex:1; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2;
      overflow:hidden; overflow-wrap:anywhere; white-space:pre-wrap }
    .quote svg { width:15px; height:15px }
    .quote-limit { flex:1 0 100%; font-size:13px; line-height:19px; color:var(--muted) }
    .draft-file,.quote-choice { flex:1 0 100%; min-width:0; display:flex; align-items:center;
      gap:6px; padding-left:var(--text-inset); font-size:13px; color:var(--muted); cursor:default; background:var(--bg); border-radius:9px }
    .draft-file span,.quote-choice span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; flex:1 }
    .draft-file svg { width:16px; height:16px }
    .quote-choice button,.repair { color:var(--accent); padding:5px; flex:none }
    .draft-state { flex:1 0 100%; padding-inline:6px; font-size:12px; line-height:18px; color:var(--muted) }
    .draft-state.failed { color:var(--danger) }
    .draft-file.missing { color:var(--danger) }
    .tools { flex:1 0 auto; gap:0; justify-content:flex-end }
    .tools .enlarge { margin-right:auto }
    .tools [data-td-add] { color:var(--ink) }
    .tools .icon { width:30px; border-radius:9px }
    .tools .icon:not(.send) svg { width:17px; height:17px }
    .tools .remove:enabled:hover { color:var(--danger); background:color-mix(in srgb,var(--danger) 9%,transparent) }
    .enlarge[aria-pressed=true] { color:var(--accent); background:var(--active) }
    .tools .send { margin-left:4px; background:var(--ink); color:var(--surface); border-radius:50%; width:var(--action); height:var(--action) }
    .multiple .draft:not(:focus-within) .send:enabled:not(:hover) { background:var(--sel); color:var(--accent) }
    .tools .send:enabled:hover { background:var(--accent); color:var(--on) }
    .tools .send svg { width:19px; height:19px; stroke-width:2.25 }
    .tools .send:disabled { background:var(--disabled); color:color-mix(in srgb,var(--sub) 67%,var(--surface)); opacity:1 }
    /* Let the browser keep short drafts on one line. When the text no longer fits,
       the whole control group moves below, leaving the full line for writing. */
    @supports (field-sizing:content) {
      textarea { field-sizing:content; width:max-content; max-width:100%; flex:1000 0 auto }
      .draft:is(.large,.multiline) textarea { flex-basis:100% }
    }
    @supports not (field-sizing:content) {
      .draft:has(textarea:placeholder-shown) textarea { flex:1 }
    }
    @media (hover:hover) and (pointer:fine) and (not (any-pointer:coarse)) {
      .draft:not(:hover,:focus-within) :is(.remove,.enlarge) { opacity:0 }
      .draft:is(:hover,:focus-within) :is(.remove,.enlarge) { transition:none }
    }
    .draft-preview { display:flex; align-items:baseline; gap:10px; width:100%; text-align:start;
      padding:7px var(--inset); color:var(--body); border-radius:10px; margin-bottom:5px; flex:none;
      background:var(--shade); font-size:13px }
    .draft-preview small { font-size:12px; color:var(--accent); flex:none }
    .draft-preview span,.pick span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .status { color:var(--muted); margin:0 4px 6px; font-size:13px; overflow-wrap:anywhere }
    .status:empty { display:none }
    .dock { color:var(--muted); font-size:12px; flex:none; flex-wrap:wrap; margin-bottom:5px; gap:2px 6px }
    .draft-actions { display:flex; align-items:center; margin-left:auto; padding-right:var(--rim); gap:4px; order:1 }
    .draft-actions .icon { height:30px }
    .dock:not(:has(.configuration)) .draft-actions:only-child { width:100%; justify-content:space-between; padding-left:calc(var(--inset) - 6px) }
    .draft-actions [data-td-add] { color:var(--ink); width:var(--action); border-radius:50% }
    .draft-actions:has([data-td-add][hidden]) { padding-right:calc(var(--rim) + var(--action) + 4px) }
    .draft-actions .fold-drafts { display:flex; width:auto; gap:4px; padding:0 6px; font-size:13px; font-weight:500 }
    .fold-drafts svg { width:15px }
    .settings,.need,.material,.older { display:flex; align-items:center; color:var(--accent);
      font-size:13px; max-width:100%; min-height:30px; padding:4px 8px; gap:6px; overflow-wrap:anywhere }
    .configuration { display:flex; align-items:center; min-width:0; max-width:100%; flex:1 1 max-content; gap:2px }
    .settings { display:block; color:var(--muted); text-align:start; white-space:nowrap;
      text-overflow:ellipsis; overflow:hidden; padding-inline:6px }
    .settings:enabled:hover { background:var(--shade) }
    .need { font-weight:550; background:var(--sel) }
    .material { justify-self:start; margin:0 6px 6px 8px }
    .material canvas { height:32px; width:38px; object-fit:cover; border-radius:6px }
    .turn.needs:after,.has-action:after { content:'!'; position:absolute; top:4px; right:3px;
      font-size:13px; line-height:18px; width:12px; text-align:center; border-radius:4px;
      color:var(--accent); background:var(--sel); font-weight:700; box-shadow:none }
    .turn.needs:before { display:none }
    .outside:not(:empty) { font-size:13px; color:var(--accent); margin:8px var(--inset) 0; flex:none }
    .older { margin:4px var(--pad) 0; align-self:flex-start }
    .dock:not(:has(> :not([hidden]))) { display:none }
    .has-unread:not(.has-action):after { content:""; width:7px; height:7px; position:absolute; top:4px; right:4px;
      background:var(--dot); border-radius:50%; box-shadow:0 0 0 2px var(--bg) }
    .scope-notice { padding:10px; color:var(--accent); font-size:13px; line-height:1.45 }
    .dock .undo { max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .original-note { flex:1 0 100%; display:flex; align-items:baseline; justify-content:space-between;
      font-size:13px; line-height:1.5; color:var(--muted); gap:4px }
    .original-note button { color:var(--accent); white-space:nowrap; padding:4px 0 }
    .draft:has(.original-note) :is(.attach,.send) { display:none }
    .check-delivery { margin-inline-start:auto; font-size:13px }
    .undo,.check-delivery,.take-native { font-weight:550; padding:5px 6px; color:var(--accent) }
    .newest { color:var(--accent); text-align:center; font-size:13px; padding:4px; flex:none }
    .utilities,.restore { position:fixed; top:calc(var(--td-top) + 10px); right:6px; z-index:32 }
    .restore { left:calc(var(--td-left) + 6px); right:auto }
    .more,.restore { width:34px; height:34px; border-radius:10px; background:var(--td-bg) }
    .more svg { width:20px; height:20px; stroke-width:2.6 }
    .more[aria-expanded=true] { background:var(--shade); color:var(--ink) }
    .choices { max-height:calc(100dvh - var(--td-top) - 64px); overflow-y:auto; position:absolute; top:40px; right:0; width:max-content; min-width:196px; max-width:calc(100vw - 20px); padding:6px;
      background:var(--surface); border:1px solid var(--edge); border-radius:14px; box-shadow:var(--float) }
    .choices button { display:flex; width:100%; min-height:38px; text-align:start; overflow-wrap:anywhere; justify-content:flex-start; gap:11px;
      padding:8px 11px; color:var(--ink); align-items:center; border-radius:9px }
    .choices .icon:enabled:hover { background:var(--shade) }
    .choices svg { color:var(--muted) }
    .choices button:is(:hover,:focus-visible) svg { color:var(--accent) }
    .choices button:last-child { margin-top:7px; position:relative }
    .choices button:last-child:before { content:""; position:absolute; left:10px; right:10px; top:-4px; height:1px; background:var(--rule) }
    .dismiss { position:absolute; top:10px; left:calc(100% + 5px); width:34px; height:34px;
      color:var(--ink); border-radius:50%; background:var(--surface); box-shadow:var(--shadow) }
    .dismiss:enabled:hover { background:var(--bg); color:var(--accent) }
    .shade { position:fixed; inset:0; background:#081b164d; z-index:33 }
    .mobile-bar { position:fixed; bottom:0; left:var(--td-left); right:0; z-index:31; padding:8px 54px 8px 10px;
      border-top:1px solid var(--rule); background:var(--bg); gap:8px; height:60px }
    .mobile-bar button { height:40px; border-radius:12px; gap:9px; padding:0 12px }
    .passages { display:flex; align-items:center; color:var(--muted); font-size:12px; font-variant-numeric:tabular-nums }
    .passages .icon { padding:0 }
    .passages output { min-width:44px; text-align:center; white-space:nowrap; padding:0 4px }
    .dock .passages { margin-inline-start:auto }
    .pick { position:relative; flex:1; display:flex; align-items:center; background:var(--shade); color:var(--ink) }
    .mobile-bar .pick { background:var(--surface); box-shadow:var(--shadow); min-width:0 }
    .pick svg { color:var(--accent) }
    .pencil { width:40px; background:var(--sel); color:var(--accent) }
    :host([data-narrow]) .utilities { top:auto; bottom:13px; right:10px }
    :host([data-narrow]) .more { background:var(--bg) }
    :host([data-narrow]) .more:is(:hover,[aria-expanded=true]) { background:var(--shade) }
    :host([data-narrow]) .choices { top:auto; bottom:42px }
    :host([data-narrow]) aside[role=dialog] { box-shadow:var(--float); border-start-end-radius:18px }
    aside[role=dialog] .write { display:none }
    /* Keep the same editors mounted across breakpoints, including the IME session. */
    aside.composing { top:auto; bottom:60px; right:0; border:0; z-index:30 }
    aside.composing > :not(.write) { display:none }
    aside.composing .write { max-height:min(44dvh,calc(var(--room) - 144px)); overflow:auto }
    aside.composing .write:has(.large:not([hidden])) { max-height:calc(var(--room) - 114px) }
    aside.composing .drafts { min-height:68px }
    aside.composing .draft.large textarea { --limit:max(42px,calc(var(--room) - 255px)) }
    aside[role=dialog] > .icon.stop { align-self:center; flex:none; margin-bottom:6px }
    .pencil[aria-expanded=true] { background:var(--ink); color:var(--surface) }
    .pick small { color:var(--accent); font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .pick small:not(:empty)+span { display:none }
    aside { --room:calc(100dvh - var(--td-top)) }
    aside:not(.composing):has(.search:not([hidden])) { --room:calc(100dvh - var(--td-top) - var(--pad) - 40px) }
    .draft.large textarea { --limit:max(42px,calc(var(--room) - 205px));
      max-height:min(45vh,var(--limit)); min-height:min(32vh,var(--limit)) }
    .write:has(.large:not([hidden])) { max-height:min(80%, max(135px, calc(var(--room) - 111px))) }
    @container (max-width:300px) {
      nav,.write,.search { --pad:8px; --inset:14px; --rim:8px }
      .draft { column-gap:2px }
      .tools .icon:not(.send) { width:24px }
      .multiple .draft { column-gap:0 }
      .multiple .tools .send { margin-left:1px }
    }
    /* When search and a folded preview share a short viewport, scroll the
       text first and keep the current row of actions in reach. */
    @media (max-height:520px) {
      .write { max-height:min(72%,calc(var(--room) - 62px)); overflow:auto }
      .draft-preview { padding-block:4px; margin-bottom:3px }
      .drafts:not(.multiple) .draft.multiline:not(.large):not(:has(> div:not(.tools))) {
        flex:0 1 auto; min-height:80px; flex-flow:column nowrap }
      .drafts:not(.multiple) .draft.multiline:not(.large) textarea { flex:0 1 auto; width:100% }
      .drafts:not(.multiple) .draft.multiline:not(.large) .tools { flex:none; width:100% }
      aside.composing .write { max-height:min(52dvh,calc(var(--room) - 136px)) }
      .write .drafts { min-height:88px }
    }
    @media(max-height:660px) {
      .card { --vertical:9px }
      .write { padding-top:3px; padding-bottom:10px }
    }
    @media (forced-colors:active) {
      .draft:not(:hover,:focus-within) :is(.remove,.enlarge) { opacity:1; pointer-events:auto }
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
  const expandPath='M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7';
  const shrinkPath='M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7';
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
  // A keyboard landing spot with no editing or submission behaviour.
  group.tabIndex=-1;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',t('草稿','Drafts'));
  status.setAttribute('role','status');
  const newest=create('div','newest');
  newest.setAttribute('role','status');
  newest.hidden=true;
  let editing:Draft|undefined;
  const currentDraft=()=>editing&&drafts.includes(editing)&&editing!==pending?editing:
    drafts.slice().reverse().find(d=>d!==pending)??drafts.at(-1);
  const fold=button(['收起其他草稿','Fold other drafts'],'M6 9l6 6 6-6',()=>{
    dismissReview();editing=currentDraft();folded=true;updateControls();if(editing)focusDraft(editing);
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
  let expandedOffset=0;
  preview.onclick=()=>{
    dismissReview();folded=false;updateControls();
    group.scrollTop=expandedOffset;
    parkDraftFocus();
  };
  const add = button(['再写一个问题','Add a draft'],'M5 12h14 M12 5v14',()=>{
    if(!active||key!==route()||identity(key)!==account)return;
    const last=drafts.at(-1);
    folded=false;
    if(last&&last!==pending&&!last.input.value.trim()&&last.quote===undefined&&!hasFiles(last)){
      updateControls();focusDraft(last);
    }else makeDraft('',true);
  });
  add.dataset.tdAdd = '';
  write.append(status,dock,preview,group);

  const search=create('div','search');
  const query=create('input');
  query.placeholder=t('查找问题和回答','Find questions and answers');
  query.setAttribute('aria-label',query.placeholder);
  query.autocomplete='off';
  const outside=create('div','outside');
  outside.setAttribute('role','status');
  // Track questions received during this filter, never old history loaded above it.
  const received=new Set<string>();
  let beforeSearch:{top:number}|undefined;
  const clearSearch=button(['关闭查找','Close search'],'M6 6l12 12M6 18L18 6',()=>{
    const origin=beforeSearch,editing=group.contains(shadow.activeElement);
    resetSearch();
    if(origin){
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
      // Keep inline emphasis and links contiguous. Do not concatenate
      // separate paragraphs, table cells, list items or explicit breaks.
      if(block.closest(excluded))continue;
      if(index===undefined&&!term.test(block.textContent??''))continue;
      const nodes:{node:Text;offset:number}[]=[];
      const walker=document.createTreeWalker(block,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
      const boundary='p,br,hr,div,li,td,th,tr,dt,dd,pre,blockquote,h1,h2,h3,h4,h5,h6,section,article,figure,figcaption';
      let text='',segment:Element|null=null;
      for(let node=walker.nextNode();node;node=walker.nextNode()){
        if(node instanceof Element){
          if(node.matches(boundary)){text+='\n';segment=null}
          continue;
        }
        if(!(node instanceof Text)||node.parentElement?.closest(excluded))continue;
        const owner=node.parentElement?.closest(boundary)??null;
        if(segment&&segment!==owner)text+='\n';
        segment=owner;
        if(index!==undefined)nodes.push({node,offset:text.length});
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
        for(const {node,offset} of nodes){
          if(offset<=matched.index&&matched.index<offset+node.length)range.setStart(node,matched.index-offset);
          if(end<=offset+node.length){range.setEnd(node,end-offset);break}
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
      const turn=turns[item.index];
      // An answer contributes one result, preferring the selected card or
      // a matching prompt. Prompt matches remain independently selectable.
      const representative=literal&&!hit&&turn?.shared&&
        (turn.shared.find(q=>literal.test(q.question))??turn.shared.find(q=>q.id===selected)??turn.shared[0]);
      const hidden=!!literal&&!hit&&((!!representative&&representative!==turn)||!findPassage(turn,literal));
      if(card.hidden!==hidden)card.hidden=hidden;
      if(!hidden)count++;
      if(item.hit||hit){
        if(hit)resumeCard(card);
        item.hit=hit?[hit.index,hit.index+hit[0].length]:null;
        paintMatch(item);
      }
    }
    if(!literal)received.clear();
    empty.hidden=count>0||!literal;syncHistory();syncOutside();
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
    search.hidden=true;beforeSearch=undefined;received.clear();outside.textContent='';
    if(query.value){query.value='';filterQuestions();measureCards()}
  }
  query.oninput=()=>{
    clearPassages();
    filterQuestions();measureCards();
    if(query.value.trim()){nav.scrollTop=0;revealHit(nav)}
    else if(beforeSearch)nav.scrollTop=beforeSearch.top;
    else revealSelected();
  };
  query.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229||e.key!=='Enter')return;
    e.preventDefault();e.stopPropagation();
    const match=$<HTMLButtonElement>('.card:not([hidden]) .turn',nav);
    if(match&&query.value.trim()){
      match.click();resetSearch();revealSelected();
      if(passages.isConnected)nextPassage.focus({preventScroll:true});
      else if(panelOpen)match.focus({preventScroll:true});
    }
  };

  const utility=create('div','utilities');
  const choices=create('div','choices');
  const more=button(['更多选项','More options'],'M5 12h.1 M12 12h.1 M19 12h.1',()=>menu(choices.hidden));
  more.classList.add('more');
  more.querySelector('svg')!.style.strokeWidth='3';
  function menu(visible:boolean){
    if(visible&&choices.hidden)void offerGroups();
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
      beforeSearch={top:nav.scrollTop};
      deferDistantCards();
    }
    search.hidden=false;query.focus();query.select();
  });
  const collapse=action('collapse-action',['收起问题栏','Hide questions'],openPath,()=>setPanel(false));
  const original=action('source-action',['查看原问题','View original question'],'M7 4h10v16H7z M10 9h4 M10 13h4',()=>{
    const turn=turns.find(t=>t.id===selected);if(turn)revealNative(turn.user);
  });
  function revealNative(target:El){
    if(!active||!target.isConnected||key!==route()||account!==identity(key))return;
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
  let dragStart=0, startWidth=0;
  handle.onpointerdown=e=>{
    if(e.button!==0)return;
    handle.setPointerCapture(e.pointerId);dragStart=dragX=e.clientX;startWidth=aside.offsetWidth;
    deferDistantCards();
  };
  // Under load the last move can be coalesced. Use the actual release
  // coordinate without doing a second layout when it is already applied.
  let dragX=0;
  handle.onpointermove=e=>{
    if(!handle.hasPointerCapture(e.pointerId))return;
    dragX=e.clientX;adjustWidth(startWidth+dragX-dragStart);
  };
  handle.onpointerup=e=>{
    if(handle.hasPointerCapture(e.pointerId)&&e.clientX!==dragX)adjustWidth(startWidth+e.clientX-dragStart);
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
  const compactStatus=create('small');
  pick.append(compactStatus,pickText);
  const pencil=button(['写草稿','Write draft'],penPath,()=>{
    if(compactWriting){setWriter(false);return}
    const d=currentDraft();
    if(d&&drafts.length>1){editing=d;folded=true;updateControls()}
    setWriter(true);
    if(d&&d!==pending)focusDraft(d);
    else add.focus({preventScroll:true});
  });
  pencil.classList.add('pencil');
  bar.append(pick,pencil);
  aside.append(search,outside,nav,newest,write,handle,dismiss);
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
    const literal=promptText(body);
    return literal.trim()?literal:name||image?.alt||t('附件','Attachment');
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
    // Share the actual response nodes, never copies. Ambiguous claims (including
    // a reference to an unloaded question) cannot establish a print scope.
    for(const turn of turns){
      const first=turn.answers.find(n=>n.hasAttribute('data-response-for'));
      if(!first)continue;
      const refs=new Set(first.dataset.responseFor!.trim().split(/\s+/));
      const inputs=turns.filter(q=>q.promptId&&refs.has(q.promptId));
      if(!turn.promptId||inputs.at(-1)!==turn||inputs.length!==refs.size||
         new Set(inputs.map(q=>q.promptId)).size!==refs.size||
         inputs.some(q=>q!==turn&&q.answers.length)||
         turn.answers.some(node=>{
           if(node===first||node.dataset.responseFor===undefined)return false;
           const ids=new Set(node.dataset.responseFor!.trim().split(/\s+/));
           return ids.size!==refs.size||[...ids].some(id=>!refs.has(id));
         })){
        turn.incompleteGroup=true;
        continue;
      }
      if(inputs.length<2)continue;
      for(const q of inputs){
        q.shared=inputs;
        q.answers=turn.answers;q.assistant=turn.assistant;q.segments=turn.segments;q.replyId=turn.replyId;
      }
    }
    if(current)current.response=responseOf(current);
    return turns;
  }
  // Selection belongs to a card. Progress, new results and streaming belong
  // to its native response. The receiving (last) prompt owns the activity key.
  function covers(turn:Turn|undefined,id=selected){
    return !!turn&&(turn.id===id||!!turn.shared?.some(q=>q.id===id));
  }
  const owner=(turn:Turn)=>turn.shared?.at(-1)??turn;
  function setPlace(turn:Turn,place:Place){
    if(turn.shared)for(const q of turn.shared)positions.set(q.id,place);
    else positions.set(turn.id,place);
  }
  function savedPlace(turn:Turn){
    return bookmarks.find(b=>b[1]===version(turn)&&(b[0]===turn.promptId||turn.shared?.some(q=>q.promptId===b[0])));
  }
  function setUnread(turn:Turn,value:boolean){
    for(const q of turn.shared??[turn]){
      if(value)unseen.add(q.id);
      else unseen.delete(q.id);
    }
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
      tag(el,'answer',false);tag(el,'hidden',false);tag(el,'shared',false);tagged.delete(el);
    }
    const previous=new Map(turns.map(turn=>[turn.id,turn]));
    let reset=false;
    for(const turn of next){
      const prior=previous.get(turn.id);
      if(!prior)continue;
      const edited=turn.question!==prior.question || (turn.promptId && prior.promptId && turn.promptId!==prior.promptId);
      if(edited || (prior.replyId&&turn.replyId!==prior.replyId)){
        if(!covers(turn)&&activity.get(activityKey(turn))?.[3])unseen.add(turn.id);
        else unseen.delete(turn.id);
        positions.delete(turn.id);
        const saved=savedPlace(turn);
        if(saved&&!edited)positions.set(turn.id,bookmarkPlace(turn,saved));
        const card=rows.get(turn.id);
        if(edited && card)setExpanded(card,false);
        if(turn.id===selected)reset=true;
      }
    }
    for(const turn of next)if(turn.shared&&owner(turn)===turn){
      // A native linkage can arrive one render after the answer itself.
      const place=positions.get(turn.id);
      if(place)setPlace(turn,place);
      setUnread(turn,!covers(turn)&&unseen.has(turn.id));
    }
    turns=next;
    for(const d of drafts){
      if(d!==pending&&d.quote&&!validQuote(d.quote))restoreQuote(d,d.source);
      else if(d.quote===null&&d.source&&d!==repairing&&d!==pending){
        const live=resolveQuote(d.source);
        if(live)showQuote(d,live);
      }
    }
    return reset;
  }
  const known = new Map<string,string[]>();
  const draftIds=new Map<string,string[]>();
  const deadlines=new Map<string,number[]>();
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
  type Activity=[string,string,number,number,number?,number?];
  type RecoveryContext={epoch:string;slot:string;enabled:boolean;places:Bookmark[];activity:Activity[]};
  type StoredDrafts={epoch?:string;ids?:string[];items?:unknown;expires?:number[];pending?:number[];receipts?:number[];quotes?:number[];sources?:(QuoteSource|null)[];files?:number[]};
  let draftSlot='',recoveryEpoch='',persistDrafts=true,switching=false;
  const detachedGroups=new Map<string,Draft[]>();
  function recoveryId(){return {scope,key,slot:draftSlot,epoch:recoveryEpoch}}
  function useContext(data:RecoveryContext){
    if(recoveryEpoch!==data.epoch){
      // Never let a pre-clear in-memory cache repopulate the new storage.
      known.clear();draftIds.clear();deadlines.clear();quotedRows.clear();sourceRows.clear();fileRows.clear();detachedGroups.clear();pendingRows.clear();originalRows.clear();
    }
    draftSlot=data.slot;recoveryEpoch=data.epoch;persistDrafts=data.enabled;
    bookmarks=data.places;
    activity.clear();
    for(const item of data.activity)activity.set(JSON.stringify(item.slice(0,2)),item);
  }
  async function offerGroups(){
    if(!writerAudience||writerAudience!==audience())return;
    for(const button of all('.recover-group',choices))button.remove();
    if(!scope||!draftSlot||privateTab||switching||pending||handoff||unreadable.has(key))return;
    const epoch=scopeEpoch,slot=draftSlot;
    try{
      const groups=await readMetadata(runtime?.sendMessage({op:'groups',...recoveryId()}));
      if(epoch!==scopeEpoch||slot!==draftSlot||!Array.isArray(groups)||choices.hidden||!writerAudience||writerAudience!==audience())return;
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
    if(!active||!drafts.length||switching||pending||handoff||draftSlot!==slot||scopeEpoch!==epoch||
       route()!==key||identity(key)!==account||unreadable.has(key))return;
    const original=drafts,from=selected;
    switching=write.inert=true;
    storePlace();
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
      known.delete(key);draftIds.delete(key);deadlines.delete(key);quotedRows.delete(key);sourceRows.delete(key);fileRows.delete(key);pendingRows.delete(key);originalRows.delete(key);
      await loadDrafts(false,data.drafts);
      if(cached&&cached.length===drafts.length&&cached.every((d,i)=>
        d.input.value===drafts[i].input.value&&d.expires===drafts[i].expires)){
        // A page-local File or live quote cannot be reconstructed from disk.
        drafts=cached;group.replaceChildren(...drafts.map(d=>d.row));updateControls();
      }
      resumePrivateEditors();updateControls();
      const last=bookmarks[0];
      if(!active||from!==selected||location.hash||new URLSearchParams(location.search).has('message_id'))return;
      const resume=last&&turns.find(t=>t.promptId===last[0]&&version(t)===last[1]);
      if(resume){
        positions.clear();
        setPlace(resume,bookmarkPlace(resume,last));choose(resume.id);revealSelected();
      }
      more.focus({preventScroll:true});
    }catch{
      if(epoch===scopeEpoch)notify(['未切换草稿，请重新打开菜单核对','Drafts unchanged. Reopen the menu to check.']);
    }finally{switching=write.inert=false}
  }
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
    clearTimeout(placeTimer);placeTimer=0;
    const turn=turns.find(t=>t.id===selected);
    if(!active||!turn||!scope||!draftSlot||!runtime?.sendMessage||!turn.replyId||!turn.promptId||key===route()&&identity(key)!==account)return;
    const place=positions.get(selected),a=place?.anchor;
    // Metadata may have arrived while this card was still showing its
    // provisional top. A selection-only write must not erase a saved line.
    if(!place&&savedPlace(turn))return;
    let offset=-1;
    if(a&&turn.assistant?.contains(a.node)){
      const walker=document.createTreeWalker(turn.assistant,NodeFilter.SHOW_TEXT);
      // An end-of-node caret and the beginning of the next paragraph have
      // the same flattened offset. Store the final glyph, not the next line.
      offset=Math.min(a.index,Math.max(0,a.node.length-1));let node;
      while((node=walker.nextNode())&&node!==a.node)offset+=(node as Text).length;
    }
    const record:Bookmark=[turn.promptId,version(turn),place?.y||0,place?.left||0,offset,a?.dy??0];
    const sharedIds=turn.shared?.map(q=>q.promptId);
    const rest=bookmarks.filter(b=>(b[2]||b[3])&&(b[1]!==record[1]||
      (b[0]!==record[0]&&!sharedIds?.includes(b[0]))));
    bookmarks=[record,...rest.slice(0,24)];
    try{runtime.sendMessage({op:'place',...recoveryId(),place:record,sharedIds}).catch(()=>{})}catch{}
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
    if(!active||!scroller||!busy||!covers(turns.at(-1)))return;
    if(performance.now()<downIntent&&scroller.scrollHeight>scroller.clientHeight+2)
      following=scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-3;
  }
  function scrollIntent(delta:number){
    if(delta<=0){pauseFollow();return}
    if(!scroller||!busy||!covers(turns.at(-1))||scroller.scrollHeight<=scroller.clientHeight+2)return;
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
    if(following&&active&&busy&&scroller&&covers(turns.at(-1))){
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
    const turn=turns[rows.get(selected)?.index??-1];
    if(turn?.id!==selected)return;
    setPlace(turn,place);saveLater();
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
    if(!positions.has(selected)&&bookmarks.length){
      const turn=turns[rows.get(selected)?.index??-1];
      const point=turn&&savedPlace(turn);
      if(point&&turn.id===selected)setPlace(turn,bookmarkPlace(turn,point));
    }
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
  // Never persist a reply, image, filename or URL. Keep only a compact
  // change detector and the count of material results for each version.
  const activity=new Map<string,Activity>();
  const activityKey=(turn:Turn)=>JSON.stringify([owner(turn).promptId,turn.replyId]);
  function markReply(turn:Turn,isNew:boolean,snapshot?:ReplySnapshot){
    turn=owner(turn);
    if(!scope||!draftSlot||privateTab||!runtime?.sendMessage||identity(key)!==account||!turn.promptId||!turn.replyId||(turn.response??responseOf(turn))!=='ready')return;
    const result=snapshot??replySnapshot(turn);
    if(!result.text&&!result.materials)return;
    // Counting reserved slots as well prevents a lazy image already on
    // screen from looking like a newly created result after reopening.
    const place:Activity=[turn.promptId,turn.replyId,result.text.length,Number(isNew),result.signature,result.slots];
    const id=activityKey(turn),prior=activity.get(id);
    if(prior&&prior[4]===place[4]&&prior[5]===place[5]&&prior[3]===place[3])return;
    const previous=prior&&prior[4]+'.'+prior[5];
    activity.set(id,place);
    try{runtime.sendMessage({op:'activity',...recoveryId(),place,previous}).then(result=>{
      if(activity.get(id)!==place||!Array.isArray(result))return;
      activity.set(id,result as Activity);
      if(isNew&&!result[3]&&active&&unseen.has(turn.id)){
        const current=turns.find(t=>t.id===turn.id&&activityKey(t)===id);
        if(current){setUnread(current,false);renderTurns()}
      }
    }).catch(()=>{})}catch{}
  }
  function restoreActivity(){
    if(!scope||privateTab)return;
    const tail=turns.at(-1);
    for(const turn of turns){
      if(!turn.promptId||!turn.replyId)continue;
      const saved=activity.get(activityKey(turn));
      if(saved?.[3]&&(turn.response??responseOf(turn))==='ready')unseen.add(turn.id);
    }
    if(!tail||tail.response!=='ready'||unseen.has(tail.id))return;
    const saved=activity.get(activityKey(tail)),snapshot=replySnapshot(tail);
    const changed=saved&&(snapshot.text.length>saved[2]||
      saved[4]!==undefined&&snapshot.text.length===saved[2]&&snapshot.signature!==saved[4]||
      saved[5]!==undefined&&snapshot.materials>saved[5]);
    if(changed)setUnread(tail,true);
    markReply(tail,!!changed,snapshot);
    if(!changed&&!covers(tail))leftReply=snapshot;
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
  const privateEditors=new Map<string,{retained:Draft[];order:Map<string,number>}>();
  const privateKey=()=>JSON.stringify([account.replace(/^temporary:/,''),key]);
  function parkPrivateEditors(){
    if(!key||!account||!drafts.length)return;
    const retained=drafts.filter(d=>d.pageOnly&&(d.input.value||d.quote!==undefined||hasFiles(d)));
    if(retained.length)privateEditors.set(privateKey(),{retained,order:new Map(drafts.map(d=>[d.storageId,d.order]))});
  }
  function resumePrivateEditors(){
    if(!account||identity(key)!==account||key!==route()||!writerAudience||writerAudience!==audience())return;
    const previous=privateEditors.get(privateKey());
    if(!previous)return;
    privateEditors.delete(privateKey());
    if(drafts.length===1&&!drafts[0].input.value&&drafts[0].quote===undefined&&!hasFiles(drafts[0]))drafts=[];
    for(const d of previous.retained){
      if(d.quote!==undefined)restoreQuote(d,d.source);
      describeRetention(d.input,true);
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
    const text=failed?t('未保存，刷新前请复制此稿','Not saved. Copy this draft before reloading.'):
      d.pageOnly&&scope&&(d.input.value||d.quote!==undefined||hasFiles(d))?
        t('仅本页 · 刷新或关页后不保留','This page only · Lost on reload or close'):'';
    if(!text){
      if(existing){existing.remove();describeRetention(d.input,d.pageOnly)}
      return;
    }
    const note=existing??create('small','draft-state');
    note.classList.toggle('failed',failed);
    if(note.textContent!==text)note.textContent=text;
    if(!existing){note.setAttribute('role','status');d.row.append(note)}
    describeRetention(d.input,d.pageOnly);
  }
  function markEdit(d:Draft){
    d.expires=Date.now()+7*86400000;
    if(scope&&!privateTab&&!persistDrafts&&!d.pageOnly){
      d.pageOnly=true;
      describeRetention(d.input,true);
    }
    if(d.pageOnly)showStorage(d);
  }
  const retentionChanged:Listener=(msg,sender)=>{
    if(disposed||sender.id!==extensionId||msg?.op!=='retention'||msg.prior!==recoveryEpoch)return;
    recoveryEpoch=msg.epoch;persistDrafts=msg.enabled;
    for(const d of drafts)describeRetention(d.input,d.pageOnly);
  };
  runtime?.onMessage?.addListener(retentionChanged);
  live.signal.addEventListener('abort',()=>runtime?.onMessage?.removeListener(retentionChanged));
  function save() {
    if (!key||key!==route()||identity(key)!==account) return;
    // All indices are relative to this projection, including receipts,
    // quote sources and attachment flags. A later edit cannot declassify a draft.
    const retained=drafts.filter(d=>!d.pageOnly);
    const items=retained.map(d=>d.input.value);
    const expires=retained.map(d=>d.expires);deadlines.set(key,expires);
    const quotes=retained.flatMap((d,i)=>d.quote!==undefined?[i]:[]);
    // Preserve missing-file warnings across reloads without storing filenames or bytes.
    const files=retained.flatMap((d,i)=>hasFiles(d)?[i]:[]);
    fileRows.set(key,files);
    const pendingItems=retained.flatMap((d,i)=>needsReview(d)?[i]:[]);
    pendingRows.set(key,pendingItems);
    const receipts=retained.flatMap((d,i)=>d.originalOnly?[i]:[]);
    originalRows.set(key,receipts);
    if(!items.some(Boolean)&&!quotes.length&&!files.length)items.length=0;
    const ids=retained.slice(0,items.length).map(d=>d.storageId);
    draftIds.set(key,ids);
    quotedRows.set(key,quotes);
    const sources=items.map((_,i)=>retained[i].source??null);
    sourceRows.set(key,sources);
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
      if(current())notify(['无法核实本机副本，刷新前请复制重要内容','Local copies unverified. Copy important drafts before reloading.']);
      return false;
    };
    try {
      return runtime.sendMessage({op:unreadable.has(key)?'stage':'save',...recoveryId(),items,quotes,files,sources,ids,expires:expires.slice(0,items.length),pending:pendingItems,receipts}).then(ok=>{
        if(!ok)return fail();
        const missing=(ok as {missing?:number[]}).missing;
        report(missing??[]);
        return !missing?.length;
      },fail);
    } catch { fail() }
  }
  const privateTab=(globalThis as typeof globalThis & {chrome?:{extension?:{inIncognitoContext?:boolean}}})
    .chrome?.extension?.inIncognitoContext;
  async function loadDrafts(merge=false,stored?:StoredDrafts) {
    dismissReview();
    const epoch=++readEpoch;
    if(!merge){clearQuoteChoice();group.replaceChildren();drafts=[];editing=undefined;folded=false}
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
    const localFiles=keep?keep.flatMap((old,i)=>fileMarkers.includes(old)?[i]:[]):fileMarkers;
    let files=localFiles;
    let list=unreadable.has(key)?undefined:local;
    let expires=localDates, quotes=localQuotes, waiting:number[]=list?localFlags:[], failed=false;
    const current=()=>epoch===readEpoch&&!disposed&&route()===key&&identity(key)===account;
    const allowLocalEditing=()=>{
      unreadable.add(key);dock.prepend(retryRead);
      if(!merge){
        for(const text of local?.length?local:[''])makeDraft(text);
        for(const [i,id] of localIds.entries())if(drafts[i])restoreWarning(drafts[i],id);
        for(const i of files)if(drafts[i])showFiles(drafts[i],null);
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
        const result=stored??await runtime.sendMessage({op:'read',...recoveryId(),resume:unreadable.has(key)}) as StoredDrafts|string[]|null;
        if(current()&&!Array.isArray(result)&&result?.epoch&&result.epoch!==recoveryEpoch&&(!scope||privateTab)){
          known.clear();draftIds.clear();deadlines.clear();quotedRows.clear();sourceRows.clear();fileRows.clear();pendingRows.clear();originalRows.clear();
          recoveryEpoch=result.epoch;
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
      folded=false;
      for(const text of list??[])makeDraft(text);
    }else {
      const texts=recovering?[...(local??[]),...(list??[])]:list;
      for(const text of texts?.length?texts:[''])makeDraft(text);
    }
    // A saved selection is evidence of intent, not a native attachment.
    if(recovering&&!merge){
      for(const [i,id] of localIds.entries())if(i<start)restoreWarning(drafts[i],id);
      for(const i of localCopies)if(i<start)keepOriginal(drafts[i]);
      for(const i of localFlags)if(i<start)drafts[i].awaitingDelivery=normalized(drafts[i].input.value);
      for(const i of localFiles)if(drafts[i])showFiles(drafts[i],null);
      for(const i of localQuotes)if(drafts[i])restoreQuote(drafts[i],localSources[i]);
      for(const [i,until] of localDates.entries())if(i<start)drafts[i].expires=until;
    }
    for(const [i,id] of ids.entries())if(drafts[start+i])restoreWarning(drafts[start+i],id);
    for(const i of copies)if(drafts[start+i])keepOriginal(drafts[start+i]);
    for(const i of waiting)if(drafts[start+i])drafts[start+i].awaitingDelivery=normalized(drafts[start+i].input.value);
    for(const i of files)if(drafts[start+i])showFiles(drafts[start+i],null);
    for(const i of quotes)if(drafts[start+i])restoreQuote(drafts[start+i],sources[i]);
    for(const [i,until] of expires.entries())if(drafts[start+i])drafts[start+i].expires=until;
    if(!merge&&!stored)resumePrivateEditors();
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
  // A row can have a layout box and still be entirely clipped by the
  // scrolling draft group. Check the actual target, never choose a substitute.
  function draftInView(d:Draft){
    if(!active||!d.row.isConnected||d.row.hidden)return false;
    const row=d.row.getBoundingClientRect(),area=group.getBoundingClientRect(),frame=write.getBoundingClientRect();
    const left=Math.max(0,row.left,area.left,frame.left),right=Math.min(innerWidth,row.right,area.right,frame.right);
    const top=Math.max(0,row.top,area.top,frame.top),bottom=Math.min(innerHeight,row.bottom,area.bottom,frame.bottom);
    if(right<=left||bottom<=top)return false;
    for(const fraction of [.5,.12,.88]){
      const x=left+(right-left)*fraction,y=top+(bottom-top)*fraction;
      if(document.elementFromPoint(x,y)===host&&d.row.contains(shadow.elementFromPoint(x,y)))return true;
    }
    return false;
  }
  function parkDraftFocus(){
    group.focus({preventScroll:true});
    // Chromium can still deliver insertion to a blurred textarea via the
    // document selection. Clear its collapsed proxy, retaining selectionStart
    // and selectionEnd on the actual field and any real answer selection.
    const selection=window.getSelection();
    if(selection?.isCollapsed)selection.removeAllRanges();
  }
  function guardDraftViewport(){
    const owner=deliveryReview?.owner;
    if(owner&&!draftInView(owner))dismissReview();
    const field=shadow.activeElement;
    if(editing&&editing.input===field&&!draftInView(editing))parkDraftFocus();
  }
  for(const region of [group,write])region.addEventListener('scroll',guardDraftViewport,{passive:true});
  function focusDraft(d:Draft) {
    d.input.focus({preventScroll:true});
    const rect=d.row.getBoundingClientRect(),area=group.getBoundingClientRect();
    if(rect.top<area.top)group.scrollTop+=rect.top-area.top-3;
    else if(rect.bottom>area.bottom)group.scrollTop+=rect.bottom-area.bottom+3;
  }
  // Keep the same textarea and its editing state until the undo window ends.
  // Creation order survives deletions, sends and new drafts during that window.
  function settleFocus(){
    if(!active||!visible(group)||window.getSelection()?.isCollapsed===false)return;
    const blank=drafts.find(d=>d!==pending&&!d.input.readOnly&&visible(d.row)&&
      !d.input.value&&d.quote===undefined&&!hasFiles(d)&&!d.row.querySelector('.check-delivery'));
    if(blank)focusDraft(blank);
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
    folded=false;
    // Undo replaces only the untouched editor created by this deletion.
    const blank=item.placeholder;
    if(blank&&drafts.length===1&&drafts[0]===blank&&!blank.input.value&&blank.quote===undefined&&!hasFiles(blank)){
      blank.row.remove();drafts.pop();
    }
    const next=drafts.findIndex(d=>d.order>draft.order);
    group.insertBefore(draft.row,drafts[next]?.row??null);
    drafts.splice(next<0?drafts.length:next,0,draft);
    if(!removed.length)forgetRemoval();else describeUndo();
    updateControls();size(input);focusDraft(draft);
    input.setSelectionRange(item.start,item.end,item.direction);
    input.scrollTop=item.top;input.scrollLeft=item.left;
    if(scope&&!privateTab&&!persistDrafts)markEdit(draft);
    save();
  };
  function describeRetention(input:HTMLTextAreaElement,privateDraft=false){
    input.title=input.parentElement?.querySelector('.draft-state.failed')?
      t('未保存，刷新前请复制此稿','Not saved. Copy this draft before reloading.'):privateDraft?t('此稿仅保留在本页','This draft stays on this page only'):
      scope&&!privateTab&&!persistDrafts?t('已关闭保存，新建或改写的稿件只留本页','Saving off. New or edited drafts stay on this page only.'):
      scope&&!privateTab&&persistDrafts?t('未发稿在此设备保留 7 天，可逐条移除','Unsent drafts stay on this device for 7 days. Remove them individually.')
      :recoverable()?t('草稿仅在当前标签页内保留','Drafts stay in this tab only'):t('草稿仅保留在本页','Drafts stay on this page only');
    input.setAttribute('aria-description',input.title);
  }
  // Chromium can direct a native history command at the last changed
  // control, even while a different textarea owns the caret. Intercept only
  // while editing a draft. A browser menu action also emits beforeinput.
  type DraftEdit={value:string;start:number;end:number;direction:'forward'|'backward'|'none'};
  const historyFor=new WeakMap<HTMLTextAreaElement,(redo:boolean)=>void>();
  function bindHistory(field:HTMLTextAreaElement){
    const back:DraftEdit[]=[],forward:DraftEdit[]=[];
    const snapshot=():DraftEdit=>({value:field.value,start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection});
    let prior=snapshot(),before:DraftEdit|undefined,composing=false,replaying=false,kind='',time=0;
    const reset=()=>{kind='';before=undefined};
    const record=(from:DraftEdit,type:string)=>{
      const next=snapshot(),now=performance.now();
      if(from.value!==prior.value){back.length=forward.length=0;kind=''}
      if(from.value!==next.value){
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
      before=undefined;prior=next;
    };
    field.addEventListener('beforeinput',()=>{if(!composing)before=snapshot()});
    field.addEventListener('compositionstart',()=>{composing=true;before=snapshot();kind=''});
    field.addEventListener('compositionend',()=>{composing=false;record(before??prior,'composition')});
    field.addEventListener('input',event=>{
      if(!composing&&!replaying)record(before??prior,(event as InputEvent).inputType||'');
    });
    field.addEventListener('blur',reset);
    historyFor.set(field,redo=>{
      if(field.readOnly||composing||!visible(field))return;
      if(prior.value!==field.value){back.length=forward.length=0;prior=snapshot();reset();return}
      const state=(redo?forward:back).pop();
      if(!state)return;
      (redo?back:forward).push(snapshot());reset();
      field.value=state.value;field.setSelectionRange(state.start,state.end,state.direction);
      prior=snapshot();replaying=true;
      try{field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:redo?'historyRedo':'historyUndo'}))}
      finally{replaying=false}
    });
  }
  function draftHistory(event:Event,redo:boolean){
    const field=shadow.activeElement;
    if(!active||!(field instanceof HTMLTextAreaElement)||!historyFor.has(field)||!event.cancelable)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(editing&&field===editing.input&&draftInView(editing))historyFor.get(field)!(redo);
  }
  document.addEventListener('beforeinput',event=>{
    if(event.inputType==='historyUndo'||event.inputType==='historyRedo')draftHistory(event,event.inputType==='historyRedo');
  },{...listen,capture:true});
  document.addEventListener('keydown',event=>{
    if(event.isComposing||event.keyCode===229||event.altKey||!(event.metaKey||event.ctrlKey))return;
    const key=event.key.toLowerCase();
    if(key==='z'||key==='y'&&event.ctrlKey)draftHistory(event,key==='y'||event.shiftKey);
  },{...listen,capture:true});
  function makeDraft(value='',focus=false) {
    const row=create('div','draft');
    const input=create('textarea');
    input.dir='auto';
    const temporary=account.startsWith('temporary:');
    describeRetention(input,temporary);
    input.rows=1;
    input.placeholder=t('继续提问…','Ask a follow-up…');
    input.value=value;
    bindHistory(input);
    const send=button(['发送到当前对话','Send to the current conversation'],'M12 20V4 M5 11l7-7 7 7',event=>{if(event.isTrusted)void submit(draft)});
    send.dataset.tdSend=''; send.classList.add('send');
    const draft:Draft={row,input,send,storageId:crypto.randomUUID(),pageOnly:temporary||!!scope&&!privateTab&&!persistDrafts&&focus,order:draftOrder++,expires:Date.now()+7*86400000};
    // Cover keyboard commands and editing paths that bypass keydown.
    const guard=(event:Event)=>{
      if(event instanceof KeyboardEvent&&['Tab','Escape'].includes(event.key))return;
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
    const remove=button(['移除草稿','Remove draft'],'M6 6l12 12M6 18L18 6',()=>{
      if(pending===draft||!drafts.includes(draft)||route()!==key||!draftInView(draft)) return;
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
    const enlarge=button(['放大编辑','Expand editor'],expandPath,()=>{
      rememberPosition();
      const large=row.classList.toggle('large');
      label(enlarge,large?t('收起编辑','Shrink editor'):t('放大编辑','Expand editor'));
      enlarge.setAttribute('aria-pressed',String(large));
      enlarge.querySelector('path')!.setAttribute('d',large?shrinkPath:expandPath);
      reflowColumns();restorePosition();size(input);focusDraft(draft);
      // The same textarea keeps its selection direction, including a caret
      // at the beginning of a backwards selection.
      const {selectionStart:start,selectionEnd:end,selectionDirection:direction}=input;
      input.setSelectionRange(start,end,direction);
    });
    enlarge.classList.add('enlarge');enlarge.setAttribute('aria-pressed','false');
    tools.append(remove,enlarge,fileControl(draft),send);
    row.append(input,tools);
    group.append(row);
    drafts.push(draft);
    input.addEventListener('focus',()=>{editing=draft});
    input.addEventListener('input',()=>{
      if(!drafts.includes(draft)||disposed||key!==route())return;
      markEdit(draft);
      if(receipt?.draft===draft)receipt=null;
      if(handoff?.draft===draft){handoff=undefined;syncComposer()}
      // An edit may be undone or pasted back. Only hide the old retry action.
      dismissReview();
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
  // The site accepted the question but displayed a different representation.
  // Keep the original in the same expiring record. No separate archive, no retry.
  function keepOriginal(d:Draft){
    if(d.originalOnly)return;
    d.originalOnly=true;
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
    if(handoff?.draft===draft)handoff=undefined;
    $('.quote-choice',draft.row)?.remove();
    if(receipt?.draft===draft)receipt=null;
    if(editing===draft){editing=undefined;folded=false}
    draft.row.remove();
    drafts=drafts.filter(d=>d!==draft);
    dismissReview();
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
        waitingForAnswer=false;checkRelease();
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
  stop.classList.add('stop');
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
    if(deliveryReview&&deliveryReview.configuration!==configState())dismissReview();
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
  older.hidden=true;nav.before(older);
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
  function placeNeed(){
    const parent=narrow&&panelOpen?aside:dock;
    if(need.parentElement!==parent)parent.insertBefore(need,parent===aside?nav:null);
    if(stop.parentElement&&stop.parentElement!==parent)parent.insertBefore(stop,parent===aside?write:null);
  }
  // A filtered-out question remains in the transcript. Report its state here,
  // never clear the filter, select a result or turn the summary into a link.
  function syncOutside(){
    let text='';
    if(query.value.trim()){
      const states=new Map<string,number>();
      const tail=turns.at(-1);
      for(const turn of turns){
        const {id,response}=turn;
        if(turn.shared&&(owner(turn)!==turn||turn.shared.some(q=>!rows.get(q.id)?.card.hidden)))continue;
        const item=rows.get(id);
        if(!item?.card.hidden)continue;
        const state=item.row.classList.contains('needs')?need.dataset.state:
          tail?.id===id&&response==='failed'?t('执行异常','Error'):
          tail?.id===id&&busy?t('正在回答','Generating'):
          tail?.id===id&&waitingForAnswer?t('等待回答','Waiting'):
          unseen.has(id)?t('有新回答','New reply'):
          received.has(id)?t('问题已接收','Received'):'';
        if(state)states.set(state,(states.get(state)??0)+1);
      }
      if(states.size)text=t('筛选外 · ','Outside filter · ')+[...states].map(([s,n])=>n>1?s+' × '+n:s).join(' · ');
    }
    if(outside.textContent!==text)outside.textContent=text;
    if(compactStatus.textContent!==text){
      compactStatus.textContent=text;
      if(text)pick.setAttribute('aria-description',text);
      else pick.removeAttribute('aria-description');
    }
  }
  function syncNative(){
    if(!active)return;
    if(!pending)syncComposer();
    if(!config.isConnected)dock.append(config);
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
    syncOutside();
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
    if(folded&&preview.hidden)expandedOffset=group.scrollTop;
    preview.hidden=!folded;
    if(folded){
      const hidden=available.length-1;
      const texts=available.filter(d=>d!==kept).map(d=>{
        const material=d.filesMissing?t('待补附件','Missing file'):d.files?.[0]?.name;
        const quote=d.quote===undefined?'':(d.quote?t('引文','Quote'):t('待修复','Repair'))+' '+(d.source?.text||'');
        const text=d.input.value.trim();
        return [d.originalOnly?t('已送达原文','Delivered original'):'',quote,material,text,needsReview(d)?t('未确认','Unconfirmed'):''].filter(Boolean).join(' · ');
      }).filter(Boolean);
      previewCount.textContent=available.some(d=>d!==kept&&d.originalOnly)
        ?t(hidden+' 项',hidden+(hidden===1?' item':' items'))
        :t(hidden+' 份草稿',hidden+(hidden===1?' draft':' drafts'));
      // Keep the folded row compact while leaving room for more than one preview.
      const summary=texts.map(text=>{
        if(texts.length===1)return text;
        const start=Array.from(text.slice(0,24));
        return start.length>6?start.slice(0,6).join('')+'…':text;
      }).join(' · ')||t('空白草稿','Empty draft');
      preview.title=texts.join('\n');
      if(previewText.textContent!==summary)previewText.textContent=summary;
    }else {previewText.textContent='';preview.removeAttribute('title')}
    drafts.forEach(({input,row,send},i)=>{
      const original=!!drafts[i].originalOnly;
      const last=drafts[i]===(folded?kept:available.at(-1));
      const singleBlank=(available.length===1||folded)&&!input.value&&drafts[i].quote===undefined&&!hasFiles(drafts[i]);
      for(const b of row.querySelectorAll<HTMLButtonElement>('.quote button,.quote-choice button,.attach,.draft-file button'))
        b.disabled=original||pending?.input===input;
      const wasHidden=row.hidden;
      row.hidden=drafts[i]===echoed||(folded&&!last);
      row.classList.toggle('multiline',input.value.includes('\n'));
      input.setAttribute('aria-label',original?t('已送达的原文，只读','Delivered original, read only'):t('问题草稿 ','Draft ')+(i+1));
      input.readOnly=original||pending?.input===input;
      send.disabled=original||locked||!composer||(!input.value.trim()&&!hasFiles(drafts[i]))||!!drafts[i].filesMissing||!!$('.quote-choice',row);
      const remove=$<HTMLButtonElement>('.remove',row)!;
      remove.hidden=singleBlank;
      remove.disabled=pending?.input===input;
      const enlarge=$<HTMLButtonElement>('.enlarge',row)!;
      enlarge.hidden=singleBlank;
      if(singleBlank&&row.classList.contains('large')){
        row.classList.remove('large');enlarge.setAttribute('aria-pressed','false');
        enlarge.querySelector('path')!.setAttribute('d',expandPath);
        label(enlarge,t('放大编辑','Expand editor'));
      }
      if(wasHidden&&!row.hidden)size(input);
    });
    const multiple=available.length>1&&!folded;
    group.classList.toggle('multiple',multiple);
    if(multiple){
      if(actions.parentElement!==dock)dock.append(actions);
      const total=available.length+(available.some(d=>d.originalOnly)?t(' 项',' items'):t(' 份草稿',' drafts'));
      if(count.textContent!==total)count.textContent=total;
      if(add.parentElement!==actions)actions.append(add);
    }else actions.remove();
    const addTarget=folded?kept:available.at(-1);
    add.hidden=!!addTarget&&!available.some(d=>d.input.value.trim()||d.quote!==undefined||hasFiles(d));
    if(addTarget&&!multiple&&add.parentElement!==addTarget.send.parentElement)addTarget.send.before(add);
    if(!addTarget&&echoed&&add.parentElement!==dock)dock.append(add);
    if(transfer)settleFocus();
    if(locked && !note.isConnected) dock.append(note);
    if(locked && stopButton()){if(!stop.parentElement)dock.append(stop);placeNeed()}else stop.remove();
    if(!locked)note.remove();
    if(active)for(const control of config.children)(control as HTMLButtonElement).disabled=!!pending;
    if(active&&wideEditor()!==writingWide){
      rememberPosition();reflowColumns();restorePosition();
    }
  }

  // Persist only the selected excerpt with its source identity and offset.
  // Never replay stored text into the composer in place of a live selection.
  // Selection.toString() includes rendered cell separators, paragraphs and
  // line breaks. Range offsets instead count UTF-16 units in the text nodes.
  type QuoteSource={text:string;prompt:string;reply:string;part:number;start:number;partId?:string;width?:number;edges?:[number[],number[]]};
  type Quote={text:string;range:Range;answer:El;source:QuoteSource;attached?:El};
  // A range ending just outside a cell may select a terminal line break.
  // Text offsets alone cannot distinguish that boundary from the last glyph.
  function quoteEdge(answer:El,node:Node,offset:number){
    const path=[offset];
    for(let n=node;n!==answer&&n.parentNode;n=n.parentNode)
      path.unshift(Array.prototype.indexOf.call(n.parentNode.childNodes,n));
    return path;
  }
  function resolveQuote(source:QuoteSource):Quote|null{
    const {text,prompt,reply,part,start,width=text.length}=source;
    if(!text||!prompt||!reply||start<0||!Number.isSafeInteger(width)||width<1)return null;
    const matches=turns.filter(turn=>turn.promptId===prompt&&turn.replyId===reply);
    const answer=matches.length===1?matches[0].answers[part]:undefined;
    if(!answer||!answer.isConnected)return null;
    const walker=document.createTreeWalker(answer,NodeFilter.SHOW_TEXT),range=new Range();
    let pos=0,started=false;
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      const end=pos+(n as Text).length;
      if(!started&&end>start){range.setStart(n,start-pos);started=true}
      if(started&&end>=start+width){
        range.setEnd(n,start+width-pos);
        if(source.edges){
          const point=(path:number[]):[Node,number]=>{
            let node:Node=answer;
            for(const index of path.slice(0,-1))node=node.childNodes[index];
            return [node,path.at(-1)!];
          };
          try{
            const exact=new Range();
            exact.setStart(...point(source.edges[0]));exact.setEnd(...point(source.edges[1]));
            const prefix=new Range();prefix.selectNodeContents(answer);
            prefix.setEnd(exact.startContainer,exact.startOffset);
            if(prefix.toString().length===start&&exact.toString()===range.toString())
              return validQuote({text,range:exact,answer,source})?{text,range:exact,answer,source}:null;
          }catch{/* A site redraw may have split text nodes. Verify the text range below. */}
        }
        const q={text,range,answer,source};
        return validQuote(q)?q:null;
      }
      pos=end;
    }
    return null;
  }
  function restoreQuote(d:Draft,source?:QuoteSource|null){
    d.source=source??undefined;
    showQuote(d,source?resolveQuote(source):null);
  }
  const quoteButton='button[data-selection-shortcut="1"],button[data-testid="ask-chatgpt-button"],button[data-testid="quote-button"],'+
    'button[data-testid="quote-selection"],button[aria-label="Ask ChatGPT"],button[aria-label="询问 ChatGPT"],button[aria-label="詢問 ChatGPT"]';
  const quoteControl=(el:El)=>!el.hasAttribute('data-selection-shortcut')||
    /^(询问|詢問|Ask)\s*ChatGPT$/i.test(el.innerText.trim());
  const quoteMarker='[data-annotation-attachment],[data-testid="composer-quote"],[data-testid="quoted-message"],'+
    '[data-composer-quote],[data-testid="quote-preview"]';
  const removeMarker='[data-testid="remove-quote-button"],button[aria-label="Remove quote"],button[aria-label="移除引用"]';
  const materialRoot=(e:El)=>e.closest('#thread-bottom-container,footer[data-ds-composer]')||form(e);
  function nativeQuotes(e:El){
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
  const nativeQuote=(e:El)=>nativeQuotes(e)[0];
  const missingQuote=()=>t('请重新选择引文','Select the quote again');
  // Never infer a replacement target from focus. A repair is scoped to one
  // missing quote. Normal new selections always go to the newest editor.
  let repairing:Draft|undefined;
  function materialChanged(d:Draft){
    dismissReview();
    if(receipt?.draft===d)receipt=null;
    if(handoff?.draft===d)handoff=undefined;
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
      showQuote(d,quote);materialChanged(d);
    };
    choice.append(text,replace,cancel);$('.quote',d.row)?.after(choice);
    updateControls();choice.scrollIntoView({block:'nearest'});
  }
  // Locating a range is only preparation. The native browser selection must
  // reproduce the exact saved excerpt before any attachment is requested.
  function quotePartId(answer:El){
    return $('[data-message-id]',answer)?.dataset.messageId||answer.dataset.messageId||answer.dataset.transcriptKey;
  }
  function validQuote(q:Quote){
    const {source,range,answer}=q;
    if(!answer.isConnected||!answer.contains(range.commonAncestorContainer)||
       source.partId&&source.partId!==quotePartId(answer))return false;
    const raw=range.toString();
    if(source.width===undefined?raw!==q.text:
      raw.length!==source.width||raw.replace(/\s/gu,'')!==q.text.replace(/\s/gu,''))return false;
    return turns.some(t=>(t.replyId||'')===source.reply&&
        (t.promptId||'')===source.prompt&&t.answers[source.part]===answer);
  }
  function selectedAnswer():Quote|undefined{
    const selection=window.getSelection();
    if(selection?.rangeCount!==1||selection.isCollapsed)return;
    const range=selection.getRangeAt(0).cloneRange(), text=selection.toString(), raw=range.toString();
    const turn=turns.find(t=>t.id===selected);
    const answer=turn?.answers.find(el=>el.contains(range.commonAncestorContainer));
    if(answer&&text.trim()&&raw&&turn){
      const prefix=new Range();prefix.selectNodeContents(answer);
      prefix.setEnd(range.startContainer,range.startOffset);
      const start=prefix.toString().length;
      return {range,text,answer,source:{text,prompt:turn.promptId||'',reply:turn.replyId||'',part:turn.answers.indexOf(answer),partId:quotePartId(answer),start,
        ...(raw===text?{}:{width:raw.length}),
        ...((range.startContainer instanceof Text&&range.endContainer instanceof Text)?{}:
          {edges:[quoteEdge(answer,range.startContainer,range.startOffset),quoteEdge(answer,range.endContainer,range.endOffset)]})}};
    }
  }
  let pressedQuote:Quote|undefined,pressedRepair:Draft|undefined;
  document.addEventListener('pointerdown',event=>{
    pressedRepair=repairing;
    pressedQuote=active&&event.isTrusted&&event.target instanceof Element&&event.target.closest(quoteButton)
      ?selectedAnswer():undefined;
  },{...listen,capture:true});
  document.addEventListener('click',event=>{
    const previous=pressedQuote;pressedQuote=undefined;
    if(!active||!event.isTrusted||!(event.target instanceof Element)||!write.isConnected||!writerAudience||writerAudience!==audience())return;
    const control=event.target.closest<HTMLButtonElement>(quoteButton);
    if(!control||!quoteControl(control)||control.disabled||control.closest('form')||!visible(control))return;
    const quote=selectedAnswer()||(event.detail?previous:undefined);
    const repair=repairing;
    if((previous&&event.detail&&pressedRepair!==repair)||(repair&&!editable(repair))){
      event.preventDefault();event.stopImmediatePropagation();clearQuoteChoice();return;
    }
    const d=repair||drafts.slice().reverse().find(d=>d!==pending&&!d.input.readOnly);
    const e=editor();
    if(!quote||!d||!e||!boundComposer(e)||occupied(e)||nativeQuote(e)){
      closeReader(false);return;
    }
    event.preventDefault();event.stopImmediatePropagation();
    window.getSelection()?.removeAllRanges();
    folded=false;
    if(!validQuote(quote))return;
    updateControls();
    showWriter();
    if(!repair&&d.quote!==undefined){chooseQuote(d,quote);return}
    repairing=undefined;
    showQuote(d,quote);materialChanged(d);
    // A quotation is not permission to edit its recipient's old selection.
    if(visible(group))parkDraftFocus();
    $('.quote',d.row)?.scrollIntoView({block:'nearest'});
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
    if(chip.textContent!==q.text){
      // The app shell renders a label plus a single payload. Matching an
      // arbitrary descendant span would miss an appended second passage.
      const parts=[...chip.childNodes].filter(n=>n.textContent);
      if(!chip.hasAttribute('data-annotation-attachment')||parts.length!==2||
         !/^(引用文字|引用文本|引用|引文|Quoted text|Quote)$/iu.test(parts[0].textContent!)||
         parts[1].textContent!==q.text)return false;
    }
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
    const hidden=answer.hasAttribute('data-td-hidden');
    if(!hidden&&!visible(answer))return false;
    // A display:none range has no native selection text. Give only the
    // original source a temporary layout outside the viewport. It stays
    // hidden, leaves the document flow and never becomes the chosen reply.
    let sheet:CSSStyleSheet|undefined;
    const matches=()=>{
      if(selection.rangeCount!==1||!validQuote(q))return false;
      const r=selection.getRangeAt(0);
      return r.startContainer===q.range.startContainer&&r.startOffset===q.range.startOffset&&
        r.endContainer===q.range.endContainer&&r.endOffset===q.range.endOffset;
    };
    try{
      if(hidden){
        sheet=new CSSStyleSheet();
        sheet.replaceSync('@media screen { html[data-td-active] [data-td-hidden][data-td-quoting] {'+
          'display:block!important;position:fixed!important;left:-200vw!important;top:0!important;'+
          'opacity:0!important;pointer-events:none!important;width:75vw!important} }');
        document.adoptedStyleSheets.push(sheet);
        answer.setAttribute('data-td-quoting','');
      }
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
      if(sheet){
        answer.removeAttribute('data-td-quoting');
        const index=document.adoptedStyleSheets.indexOf(sheet);
        if(index>=0)document.adoptedStyleSheets.splice(index,1);
      }
    }
  }
  // File objects are page-local. An unavailable file is still part of its
  // draft until the user replaces it or explicitly removes the warning.
  const clipPath='M21 11.5 12 20.5a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8L15 6.3';
  function hasFiles(d:Draft){return d.files!==undefined||!!d.filesMissing}
  function showFiles(d:Draft,files?:File[]|null,missing=files===null){
    d.files=files;d.filesMissing=missing;
    for(const item of all('.draft-file',d.row))item.remove();
    const name:Copy=hasFiles(d)?['到原页核对附件并发送','Review attachments and send on original page']:
      ['发送到当前对话','Send to the current conversation'];
    titles.set(d.send,name);label(d.send,t(...name));
    const row=(file?:File,index=-1)=>{
      const chip=create('div',file?'draft-file':'draft-file missing');
      const title=file?.name||t('请重新添加附件','Reattach missing files');
      const text=create('span','',title);text.dir='auto';text.title=title;
      const remove=button(['移除附件','Remove attachment'],'M6 6l12 12M6 18L18 6',()=>{
        if(!chip.isConnected||!editable(d)||d.row.hidden||d.files!==files)return;
        const next=files?.filter((_,i)=>i!==index);
        const lost=!!file&&missing;
        showFiles(d,next?.length?next:lost?null:undefined,lost);
        materialChanged(d);
      });
      chip.append(glyph(clipPath),text);
      if(file)chip.append(create('small','',t('待上传','Not uploaded')));
      chip.append(remove);
      d.input.before(chip);
    };
    files?.forEach(row);
    if(missing)row();
  }
  function fileControl(d:Draft){
    const picker=create('input');
    picker.type='file';picker.hidden=true;picker.multiple=true;
    d.row.append(picker);
    const accept=(list:FileList|null,expected?:number)=>{
      if(!editable(d)||d.row.hidden)return;
      editing=d;
      const files=list?[...list]:[];
      const incomplete=!files.length||(expected!==undefined&&files.length!==expected);
      const next=[...(d.files??[]),...files];
      showFiles(d,next.length?next:null,incomplete);
      materialChanged(d);
    };
    picker.onchange=()=>{accept(picker.files);picker.value=''};
    d.row.addEventListener('paste',event=>{
      const data=event.clipboardData;
      if(!data||(!data.files.length&&!data.types.includes('Files')))return;
      event.preventDefault();event.stopPropagation();
      accept(data.files,[...data.items].filter(i=>i.kind==='file').length);
    });
    d.row.addEventListener('dragover',event=>{
      if(event.dataTransfer?.types.includes('Files'))event.preventDefault();
    });
    d.row.addEventListener('drop',event=>{
      const data=event.dataTransfer;
      if(!data||(!data.files.length&&!data.types.includes('Files')))return;
      event.preventDefault();event.stopPropagation();
      accept(data.files,[...data.items].filter(i=>i.kind==='file').length);
    });
    const attach=button(['添加附件','Attach files'],clipPath,event=>{
      if(event.isTrusted&&editable(d)&&!d.row.hidden){editing=d;picker.click()}
    });
    attach.classList.add('attach');
    return attach;
  }
  // Transfer just the requested files, once, to the site's own composer.
  // An input change or a paste isn't proof of upload. Never click native send.
  async function handoffFiles(d:Draft,e:El,validDestination:()=>boolean){
    const files=d.files, text=d.input.value, from=key, configuration=configState(), quote=d.quote;
    if(!files?.length||d.filesMissing||pending!==d)return;
    const current=()=>active&&pending===d&&validDestination()&&key===from&&route()===from&&boundComposer(e)&&
      d.files===files&&d.quote===quote&&d.input.value===text&&drafts.includes(d)&&
      !configPending()&&configState()===configuration&&navigator.onLine&&!streaming();
    const review=(message:Copy)=>{
      const typing=drafts.some(other=>other!==d&&other.row.contains(shadow.activeElement));
      pending=null;updateControls();
      if(typing){syncComposer();notify(message)}
      else {closeReader(false);reportSend(message)}
    };
    try{
      if(d.quote!==undefined&&!await attachQuote(e,d,current)){
        if(current()&&!nativeQuote(e)&&!occupied(e))explainQuote(d);
        else if(current())review(materialMismatch);
        return;
      }
      if(!current()||occupied(e)||!quoteMatches(e,d))return;
      const transfer=new DataTransfer();
      for(const file of files)transfer.items.add(file);
      const inputs=fileInputs(e).filter(f=>!f.disabled&&!f.hasAttribute('webkitdirectory'));
      const field=inputs.length===1?inputs[0]:undefined;
      if(field){
        const accept=field.accept.toLowerCase().split(',').map(v=>v.trim()).filter(Boolean);
        if((!field.multiple&&files.length>1)||accept.length&&files.some(f=>!accept.some(rule=>
          rule==='*/*'||rule===f.type||rule.startsWith('.')&&f.name.toLowerCase().endsWith(rule)||
          rule.endsWith('/*')&&f.type.startsWith(rule.slice(0,-1))))){
          notify(['原输入框不支持这些附件，请调整后再试。','The original composer cannot accept these files.']);return;
        }
        field.files=transfer.files;
        field.dispatchEvent(new Event('change',{bubbles:true}));
      }else{
        e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
      }
      // Only transfer text after a matching attachment UI exists. If the
      // original did not acknowledge every file, keep the entire draft.
      const attached=()=>{
        const pills=all(attachmentMarker,materialRoot(e));
        const actual=fileInputs(e).flatMap(field=>Array.from(field.files||[]));
        if(actual.length&&(actual.length!==files.length||actual.some((f,i)=>f!==files[i])))return false;
        return quoteMatches(e,d)&&pills.length===files.length&&pills.every((pill,i)=>
          !pill.matches('[aria-invalid=true],[data-status=error],[data-status=failed]')&&
          (pill.dataset.fileName??(pill.title||pill.textContent?.trim()||$('img',pill)?.getAttribute('alt')))===files[i].name);
      };
      for(let i=0;i<12&&current()&&!attached();i++)await delay(40);
      if(!current())return;
      const allowed=()=>current()&&attached()&&!unavailable(e)&&!content(e);
      const prior=shadow.activeElement;
      const complete=allowed()&&(!text||insert(e,text,allowed))&&current()&&attached()&&sameInput(e,text);
      if(!current())return;
      restoreAfterInsert(prior,d,e);
      if(complete&&text)handoff={native:e,draft:d,text,from,before:turns.map(stamp),attached};
      review(complete?['请在原页核对附件，上传完成后手动发送。','Review files and send on the original page after upload.']:
        ['附件未能全部核实，草稿已保留。请核对原输入框。','Could not verify every attachment. Draft kept. Check the original composer.']);
    }catch{
      if(active&&pending===d)notify(['未能交接附件，草稿已保留。','Could not transfer files. Draft kept.']);
    }finally{
      if(pending===d){pending=null;updateControls()}
    }
  }
  const attachmentMarker='[data-testid^="attachment"],[data-testid="file-thumbnail"],[data-composer-attachment],'+
    '[data-composer-attachment-pill]:not([data-annotation-attachment]),[data-composer-tool-parameter],[data-composer-material]';
  function fileInputs(e:El){
    const owner=form(e);
    // The form attribute also associates controls outside the form subtree.
    const fields=owner instanceof HTMLFormElement?owner.elements:all('input[type="file"]',owner);
    return [...fields].filter((field):field is HTMLInputElement=>field instanceof HTMLInputElement&&field.type==='file');
  }
  function hasAttachments(e:El){
    return !!$(attachmentMarker,materialRoot(e))||fileInputs(e).some(field=>field.files?.length);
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
  const unconfirmed:Copy=['发送未确认，操作可能已执行。请在原对话核对结果。','Delivery unconfirmed. Check the original chat before repeating any action.'];
  function reportSend(message:Copy) {
    noticeCopy=message;
    clearTimeout(sendNoticeTimer);
    sendNotice.textContent=t(...message);
    sendNoticeTimer=window.setTimeout(()=>sendNotice.textContent='',8000);
  }
  const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
  function composerText(e:El){
    const copy=withoutSuggestion(e);
    const value=copy?promptText(copy):e instanceof HTMLTextAreaElement?e.value:e.innerText;
    return value.replace(/\r\n?/g,'\n');
  }
  function sameInput(e:El,text:string){
    return composerText(e)===text;
  }
  function insert(e:El,text:string,allowed=()=>!occupied(e)):boolean {
    nativeInsert=true;
    composer?.setAttribute('data-td-insert','');
    try {
      e.focus({preventScroll:true});
      // Focusing can restore the site's own unsent text or change the composer.
      if(document.activeElement!==e || !boundComposer(e) || !allowed())return false;
      if(e instanceof HTMLTextAreaElement) {
        const set=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!;
        set.call(e,text);
        e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
      } else {
        // One editing transaction, even for long code blocks. insertText
        // turns LF into paragraphs. Escape all markup before adding only
        // explicit line breaks so blank lines and indentation survive.
        if(!text.includes('\n'))return document.execCommand('insertText',false,text);
        const escaped=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
        if(!document.execCommand('insertHTML',false,escaped.replaceAll('\n','<br>')))return false;
      }
      return boundComposer(e)&&sameInput(e,text);
    } catch {return false}
    finally {nativeInsert=false;composer?.removeAttribute('data-td-insert')}
  }
  // The website keeps ownership of attachments, model selection and
  // dictation. A handoff never presses a button or discards a local draft.
  type Handoff={last?:string;attached?:()=>boolean;draft:Draft;native:El;text:string;from:string;before:Stamp[]};
  let handoff:Handoff|undefined;
  const takeNative=create('button','take-native');
  const composerNote=create('span','composer-note');
  const nativeContainer=(e:El)=>e.closest<El>('[data-thread-composer-backdrop],footer[data-ds-composer],#thread-bottom-container')||form(e);
  // No rich content, attachments, voice input or inferred ownership. The user
  // explicitly moves plain text; entering split view never drains the editor.
  function recoverText(e:El){
    if(!active||!boundComposer(e)||pending||busy||waitingForAnswer||switching||!drafts.length||
      unavailable(e)||nativeQuote(e)||hasAttachments(e)||configPending()||streaming()||
      (!account&&!key.startsWith('/uc/'))||receipt?.native===e)return;
    if(e instanceof HTMLTextAreaElement)return e.value;
    if($('[contenteditable="false"],[data-mention],:not(p,div,br,span)',e))return;
    return promptText(e);
  }
  function localSource(e:El){
    const h=handoff;
    if(h?.native===e&&!h.attached&&!hasFiles(h.draft)&&h.from===key&&drafts.includes(h.draft)&&h.draft.input.value===h.text&&
        h.draft.quote===undefined&&!needsReview(h.draft))return h.draft;
  }
  function syncComposer(){
    const e=editor();
    const missing=!e||!composer;
    const occupiedNative=!missing&&(!!content(e)||hasAttachments(e)||!!nativeQuote(e)||unavailable(e));
    const offered=occupiedNative&&recoverText(e);
    const source=e&&handoff&&matchesHandoff(handoff)?localSource(e):undefined;
    if(offered&&offered.trim()){
      if(!takeNative.isConnected)dock.prepend(takeNative);
      takeNative.textContent=source?t('接回原稿','Return to draft'):t('原框文字另存为稿','Move to a new draft');
      takeNative.title=t('接回后清空原输入框，不会发送','Moves text out of the original composer without sending');
      takeNative.onclick=event=>{
        if(!event.isTrusted||!e||recoverText(e)!==offered||localSource(e)!==source)return;
        // Focusing the site can restore a different native draft. Verify
        // again before touching either editor and retain both on rejection.
        const from=key, user=account, original=drafts;
        let clearing=false;
        dismissReview();
        nativeInsert=true;composer?.setAttribute('data-td-insert','');
        try {
          e.focus({preventScroll:true});
          if(document.activeElement!==e||recoverText(e)!==offered||localSource(e)!==source)return;
          clearing=true;
          if(e instanceof HTMLTextAreaElement){
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(e,'');
            e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
          }else{
            const range=document.createRange();range.selectNodeContents(e);
            const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(range);
            if(selection?.anchorNode&&e.contains(selection.anchorNode))document.execCommand('delete',false);
          }
        }finally{
          composer?.removeAttribute('data-td-insert');nativeInsert=false;
          if(active&&key===from&&route()===from&&account===user&&identity(key)===user&&drafts===original){
            if(content(e)){
              notify(['原框仍有文字，请回原页核对。','Check the text still in the original composer.']);
            }else if(clearing){
              const blank=drafts.length===1&&!drafts[0].input.value&&drafts[0].quote===undefined&&!hasFiles(drafts[0])?drafts[0]:undefined;
              const same=source&&source===localSource(e)?source:undefined;
              if(!same&&!blank)makeDraft();
              const target=same||blank||drafts.at(-1)!;
              folded=false;handoff=undefined;
              if(target.input.value!==offered){
                target.input.value=offered;
                markEdit(target);
              }
              updateControls();size(target.input);save();focusDraft(target);
            }
            syncComposer();
          }
        }
      };
      composerNote.remove();
    }else{
      takeNative.remove();takeNative.onclick=null;
      if(missing||occupiedNative&&!pending){
        const note=missing?t('原输入框暂不可用，可继续写','Composer unavailable. Keep writing.')
          :t('原框有内容，请回原页处理','Check the original composer before sending.');
        if(composerNote.textContent!==note)composerNote.textContent=note;
        if(!composerNote.isConnected)dock.prepend(composerNote);
      }else composerNote.remove();
    }
  }
  function continueNative(){
    if(!writerAudience||writerAudience!==audience()){closeReader(false);return}
    const d=currentDraft(),e=editor();
    if(!e||!active||!boundComposer(e))return;
    if(d&&(d.originalOnly||!draftInView(d))){closeReader(false);return}
    if(d&&hasFiles(d)){
      if(d.filesMissing||pending||busy||waitingForAnswer||d.row.hidden){
        closeReader(false);
        reportSend(['附件仍在原稿，请核对后再交接。','Files kept in draft. Review them before transfer.']);
      }else void submit(d);
      return;
    }
    if(d&&d.input.value.trim()&&d.quote===undefined&&!occupied(e)&&!nativeQuote(e)&&!configPending()
      &&!pending&&!busy&&!waitingForAnswer&&!needsReview(d)){
      const text=d.input.value;
      if(insert(e,text,()=>!occupied(e)&&!!writerAudience&&writerAudience===audience())&&boundComposer(e)){
        if(sameInput(e,text))
          handoff={native:e,draft:d,text,from:key,before:turns.map(stamp)};
      }
    }
    closeReader(false);editor()?.focus();
    if(d?.quote!==undefined)reportSend(['引用保留在草稿中','Quote kept in the draft']);
  }
  // Record the actual replacement range before Chromium mutates the editor.
  // A whole selection replaced by paste, typing or IME need not pass through
  // an empty string. Never infer draft ownership from textual similarity.
  let nativeEdit:{owner:Handoff;whole:boolean}|undefined;
  function markUncertain(h:Handoff){
    if(h.from!==key||key!==route()||identity(key)!==account||!drafts.includes(h.draft)||h.draft.input.value!==h.text)return;
    h.draft.awaitingDelivery=normalized(h.text);save();
  }
  function loseHandoff(h:Handoff){
    if(handoff!==h)return;
    handoff=undefined;nativeEdit=undefined;
    markUncertain(h);
  }
  const matchesHandoff=(h:Handoff)=>sameInput(h.native,h.last??h.text);
  document.addEventListener('beforeinput',event=>{
    const h=handoff;
    nativeEdit=undefined;
    if(!h||nativeInsert||event.target!==h.native||!event.isTrusted)return;
    const e=h.native;
    if(!matchesHandoff(h)||event.inputType.startsWith('history'))return;
    let whole=false;
    if(e instanceof HTMLTextAreaElement){
      whole=e.selectionStart===0&&e.selectionEnd===e.value.length;
    }else{
      const selected=window.getSelection();
      const r=event.getTargetRanges()[0]??(selected?.rangeCount?selected.getRangeAt(0):null);
      if(!r||!e.contains(r.startContainer)||!e.contains(r.endContainer))return;
      if(!r.collapsed){
        const before=document.createRange(),after=document.createRange();
        before.selectNodeContents(e);before.setEnd(r.startContainer,r.startOffset);
        after.selectNodeContents(e);after.setStart(r.endContainer,r.endOffset);
        whole=!before.toString().trim()&&!after.toString().trim();
      }
    }
    nativeEdit={owner:h,whole};
  },{...listen,capture:true});
  window.addEventListener('pagehide',()=>{
    // The replacement document cannot prove a later native submission.
    if(handoff)loseHandoff(handoff);
  },listen);
  function nativeSendIntent(event:Event){
    const h=handoff;
    if(!h||active||!event.isTrusted||!event.target||!(event.target instanceof Element))return;
    const e=h.native;
    if(event instanceof MouseEvent){
      const button=nativeSubmit(e);
      if(!button||event.target.closest('button')!==button)return;
    }
    if(event instanceof KeyboardEvent&&(event.key!=='Enter'||event.isComposing||event.shiftKey||event.target!==e))return;
    if(editor()!==e||!matchesHandoff(h)||h.attached&&!h.attached()){
      loseHandoff(h);return;
    }
    if(h.from!==route()||editor()!==e||!form(e).contains(event.target)||!content(e)||
       h.draft.input.value!==h.text||identity(key)!==account)return;
    // A user can also modify text in the native editor. Match the final
    // submitted text and the unchanged local source independently.
    receipt={...h,nativeText:composerText(e)};
    markUncertain(h);
  }
  for(const name of ['click','keydown','submit'])
    document.addEventListener(name,nativeSendIntent,{...listen,capture:true});
  // Only the original document can reconcile a click interrupted by closing
  // the reader. A reload retains the retry warning, never this evidence.
  type Stamp=Pick<Turn,'id'|'promptId'|'question'|'replyId'>;
  const stamp=({id,promptId,question,replyId}:Turn):Stamp=>({id,promptId,question,replyId});
  let receipt:{draft:Draft;text:string;from:string;before:Stamp[];native:El;nativeText?:string;echo?:Stamp}|null=null;
  // Whitespace equivalence can link a changed echo with its click. It can
  // never authorize deleting the original. An unrelated echo remains unknown.
  const equivalentEcho=(a:string,b:string)=>a===b||a.replace(/\s+/gu,'')===b.replace(/\s+/gu,'');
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
      ||(appended&&!equivalentEcho(last.question,receipt.nativeText??text))){
      receipt=null;
      return;
    }
    if(!appended)return;
    receipt.echo=stamp(last);
    const sent=receipt.nativeText??text;
    if(last.question!==sent&&last.promptId&&!occupied(native)&&needsReview(draft)&&
        !before.some(t=>t.promptId===last.promptId)&&
        (last.response==='failed'||last.response==='ready'&&last.replyId&&!before.some(t=>t.replyId===last.replyId))){
      receipt=null;handoff=undefined;
      if(pending===draft)pending=null;
      // In the native composer the user may have continued writing before submission.
      if(draft.input.value!==sent)draft.input.value=sent;
      keepOriginal(draft);updateControls();save();
      return;
    }
    // Normal sends use the live completion path. For a late result require
    // both fresh native message identities and an actual assistant reply.
    if(last.question!==sent||pending||last.response!=='ready'||!last.promptId||!last.replyId||occupied(native)
      ||before.some(t=>t.promptId===last.promptId||t.replyId===last.replyId)
      ||!needsReview(draft))return;
    receipt=null;handoff=undefined;
    draft.awaitingDelivery=undefined;
    drop(draft);
    notify(['已在原对话中确认发送。','Send confirmed in the original chat.']);
  }
  // A manual native submission while the reader is closed is ambiguous.
  function nativeAction(event:Event){
    if(active&&!nativeInsert&&event.type==='input'&&event.target===editor())syncComposer();
    if(!nativeInsert&&handoff&&event.type==='input'&&event.target===handoff.native){
      const h=handoff,edit=nativeEdit;nativeEdit=undefined;
      const actual=composerText(h.native);
      if(edit?.owner===h){
        if(edit.whole||!actual)handoff=undefined;
        else{
          // A trusted partial edit belongs to the handed-off draft. Keep the
          // original text until explicit return or delivery, but retire the
          // old local copy immediately if the edit was made with saving off.
          if(!persistDrafts&&scope&&!privateTab&&!h.draft.pageOnly&&actual!==(h.last??h.text)&&
             h.from===key&&key===route()&&identity(key)===account&&drafts.includes(h.draft)){
            markEdit(h.draft);save();
          }
          h.last=actual;
        }
      }else if(!matchesHandoff(h))loseHandoff(h);
    }
    if(!active&&receipt?.nativeText){
      if(event.type==='input'&&event.target===receipt.native&&content(receipt.native))receipt=null;
      return;
    }
    if(!active&&receipt&&event.target instanceof Node&&form(receipt.native).contains(event.target)
      &&(event.type==='submit'||event.isTrusted||content(receipt.native)))receipt=null;
  }
  document.addEventListener('input',nativeAction,listen);
  document.addEventListener('submit',nativeAction,{...listen,capture:true});
  // This control only opens the native record. An ambiguous click can
  // never authorize a second request, even after a reload.
  let deliveryReview:{owner:Draft;button:HTMLButtonElement;configuration:string}|undefined;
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
  function audience(){
    const surface=conversation();
    if(!surface)return '';
    const path=location.pathname.match(/^\/g\/(g-p-[^/]+)\//)?.[1];
    const marker=audienceKeys.map(k=>'['+k+']').join(',');
    const nodes=[html,document.body,surface,...surface.querySelectorAll<El>(marker+', [data-testid="project-header"]')]
      .filter(n=>!n.closest('[data-app-shell-active-page="false"],[data-message-author-role],[data-turn-transcript]'));
    let project=path,declared=false;
    for(const n of nodes){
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
  const scopeNotice=button(['请在原对话核对发送范围','Check recipients in the original chat'],penPath,()=>closeReader(false));
  scopeNotice.classList.add('scope-notice');
  function syncAudience(){
    const allowed=!!writerAudience&&writerAudience===audience();
    if(allowed){
      scopeNotice.remove();pencil.hidden=false;
      if(!write.isConnected)aside.insertBefore(write,handle);
      if(!drafts.length)void loadDrafts();
    }else{
      // Once a scope changes, never reattach the old private editors on
      // the strength of an attribute disappearing during a rerender.
      writerAudience='';dismissReview();clearQuoteChoice();handoff=undefined;
      write.remove();compactWriting=false;pencil.hidden=true;
      for(const choice of all('.recover-group',choices))choice.remove();
      if(!scopeNotice.isConnected){
        scopeNotice.textContent=t('请在原对话核对发送范围','Check recipients in the original chat');
        aside.insertBefore(scopeNotice,handle);
        geometry();
      }
    }
  }
  function tailVersion(snapshot=main&&main===conversation()?collect(main):[]){
    const last=snapshot.at(-1);
    return last?JSON.stringify([last.promptId||last.id,last.question,last.replyId,
      last.answers.map(a=>[a.dataset.transcriptKey,a.dataset.messageId,$('[data-message-id]',a)?.dataset.messageId])]):'';
  }
  function offerReview(d:Draft,from:string,text:string){
    const button=create('button','check-delivery',t('核对原对话','Check original chat'));
    button.type='button';
    const quote=d.quote, files=d.files, user=account, attempt=sendAttempt, previous=receipt;
    const loading=unreadable.has(from), revision=readEpoch;
    const token={owner:d,button,configuration:configState()};
    deliveryReview=token;
    button.onclick=event=>{
      if(!event.isTrusted||deliveryReview!==token)return;
      const valid=button.parentElement===d.row&&visible(button)&&draftInView(d)&&
        d.row.contains(shadow.activeElement)&&key===from&&route()===from&&account===user&&identity(from)===user&&
        d.input.value===text&&d.quote===quote&&d.files===files&&!d.filesMissing&&configState()===token.configuration&&
        revision===readEpoch&&loading===unreadable.has(from)&&attempt===sendAttempt&&receipt===previous&&
        (loading||needsReview(d));
      dismissReview();
      if(!valid)return;
      closeReader(false);
    };
    d.row.append(button);
    button.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  // A Web Lock is shared by same-origin tabs and dies with the document.
  // Never queue a send. The successful click can be acknowledged before
  // the stream finishes, so keep ownership through the native busy state.
  let held:{from:string;user:string;release:()=>void}|undefined;
  function checkRelease(){
    if(!held)return;
    if(!disposed&&held.from===route()&&held.user===identity(held.from)&&
        (pending||streaming()||active&&waitingForAnswer))return;
    held.release();held=undefined;
  }
  function claimSend(name:string){
    return new Promise<(()=>void)|undefined>((resolve,reject)=>{
      navigator.locks.request('turndeck:send:'+name,{ifAvailable:true},lock=>{
        if(!lock){resolve(undefined);return}
        return new Promise<void>(release=>resolve(release));
      }).catch(reject);
    });
  }
  const textMismatch:Copy=['原输入框里的文字有变化，未发送。原文已保留。','Composer text changed. Not sent. Original kept.'];
  const materialMismatch:Copy=['原页材料与草稿不符，未发送。请核对原输入框。','Materials changed. Not sent. Check the original composer.'];
  function restoreAfterInsert(prior:Element|null,d:Draft,e:El){
    // The composer is briefly focused for native insertion. Restore only the
    // precise prior target, particularly when another editor is already in use.
    if(document.activeElement!==e&&document.activeElement!==document.body)return;
    if(prior instanceof HTMLElement&&visible(prior)&&!prior.matches(':disabled')){
      prior.focus({preventScroll:true});
    }else if(draftInView(d)&&editing===d)d.input.focus({preventScroll:true});
    else if(active&&visible(group))parkDraftFocus();
    if(document.activeElement===e)e.blur();
  }
  let sendAttempt=0;
  async function submit(d:Draft) {
    const text=d.input.value, e=editor(), from=key;
    if(d.originalOnly || !validReader() || !active || !drafts.includes(d) || !draftInView(d) || (!text.trim()&&!hasFiles(d)) || pending || streaming() || waitingForAnswer || busy || from!==route())return;
    if(!navigator.onLine) {
      notify(offline);
      return;
    }
    dismissReview();
    // The current conversation at the user gesture is authoritative, even
    // when a branch change has not yet reached the next rendering frame.
    const snapshot=main&&main===conversation()?collect(main):[];
    const destination=writerAudience,version=tailVersion(snapshot);
    if(!destination||destination!==audience()||!version){syncAudience();return}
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
      identity(from)===user&&account===user&&drafts.includes(d)&&d.input.value===text&&d.quote===quote&&d.files===files;
    if(configPending()){
      notify(['请先完成原页操作','Complete the action on the original page first']);return;
    }
    if(!e||!boundComposer(e)||occupied(e)||nativeQuote(e)) {
      notify(['请查看原输入框。草稿已保留。','Check the original composer. Your draft is safe.']);
      return;
    }
    if($('.quote-choice',d.row)||d.filesMissing)return;
    const configuration=configState();
    pending=d;updateControls();
    // Keep a short-lived record of changes even if the site switches back
    // while its disabled native button is being rebuilt.
    let changed=false;
    const sameDestination=()=>destination===writerAudience&&destination===audience()&&version===tailVersion();
    const monitor=new MutationObserver(()=>{
      if(!changed&&current())changed=!sameDestination()||configState()!==configuration;
    });
    monitor.observe(html,{subtree:true,attributes:true,attributeFilter:[...audienceKeys,
      'data-message-id','data-transcript-key','data-accepted-prompt-id','data-model-selector',
      'data-tool-mode','data-reasoning-selector','data-workspace-id','data-user-id']});
    const validDestination=()=>{
      if(!changed&&sameDestination())return true;
      if(active&&key===from&&route()===from&&pending===d){
        const reason:Copy=['对话版本或发送范围已变化，未发送。请核对原对话。','Chat version or recipients changed. Not sent. Check the original chat.'];
        if(occupied(e)||nativeQuote(e)){closeReader(false);reportSend(reason)}
        else notify(reason);
      }
      return false;
    };
    const lastId=snapshot.at(-1)?.id;
    const previous=new Set(snapshot.map(x=>x.id));
    let release:(()=>void)|undefined,clicked=false;
    try {
      release=await claimSend(scope??from);
      if(!current())return;
      if(!release){
        notify(['另一页正在发送或生成，结束后请手动发送。','Another tab is busy. Send again when it finishes.']);
        return;
      }
      if(!boundComposer(e)||configState()!==configuration||
          occupied(e)||nativeQuote(e)||configPending()||streaming()||!navigator.onLine)return;
      if(!validDestination())return;
      if(hasFiles(d)){await handoffFiles(d,e,validDestination);return}
      if(d.quote!==undefined && !await attachQuote(e,d,()=>current()&&validDestination())){
        if(current()){
          if(nativeQuote(e)||occupied(e)){
            closeReader(false);reportSend(materialMismatch);
          }
          else explainQuote(d);
        }
        return;
      }
      if(!current()||!quoteMatches(e,d)||streaming()||!navigator.onLine)return;
      const prior=shadow.activeElement;
      if(configPending()||configState()!==configuration||!validDestination()||!insert(e,text,()=>!occupied(e)&&quoteMatches(e,d)&&current()&&validDestination())){
        if(current()){
          const mismatch=!sameInput(e,text);
          closeReader(false);
          if(mismatch)reportSend(textMismatch);
        }
        return;
      }
      restoreAfterInsert(prior,d,e);
      // A throttled tab can stretch 32 short polls into several seconds.
      // Bound the wait for a usable native control, not the website's reply.
      const deadline=performance.now()+1500;
      for(let i=0;i<32;i++) {
        await delay(45);
        if(!current())return;
        if(performance.now()>deadline)break;
        const send=nativeSubmit(e);
        if(!boundComposer(e)||!quoteMatches(e,d)||streaming()||configPending()||configState()!==configuration||hasAttachments(e)||unavailable(e)
          ||!sameInput(e,text)||d.input.value!==text||!navigator.onLine)break;
        if(!send||isStop(send)||!visible(send)||send.disabled||send.getAttribute('aria-disabled')==='true')continue;
        if(!validDestination())return;
        monitor.disconnect();
        d.awaitingDelivery=value;
        save(); // A reload after this point must not silently re-enable the same send.
        receipt={draft:d,text,from,before:snapshot.map(stamp),native:e};
        clicked=true;send.click(); // exactly once, only following a manual draft submission
        if(!current())return;
        for(let j=0;j<100;) {
          await delay(75);
          if(!current())return;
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
            delivered.question===text&&!occupied(e)){
            const owned=d.row.contains(shadow.activeElement)||document.activeElement===e;
            receipt=null;pending=null;d.awaitingDelivery=undefined;drop(d);
            if(owned)settleFocus();
            notify(['问题已送达，请在原对话核对执行结果。','Question received. Check the operation in the original chat.']);
            return;
          }
          if(receipt?.echo&&interrupted)break;
          // Thinking is not a receipt. Don't time out a live, matched request.
          if(!busy||!receipt?.echo||delivered?.response!=='waiting')j++;
          if(receipt?.draft===d&&delivered&&turns.at(-2)?.id===lastId&&!previous.has(delivered.id)
            &&delivered.question===text&&d.input.value===text
            &&delivered.response==='ready') {
            d.awaitingDelivery=undefined;
            const owned=d.row.contains(shadow.activeElement)||document.activeElement===e;
            pending=null;drop(d);
            if(owned)settleFocus();
            return;
          }
        }
        break;
      }
      if(current()) {
        // A site change, timeout or blocked send must never trigger a retry.
        if(!e.isConnected||editor()!==e){
          notify(clicked?unconfirmed:['输入框已变化，草稿已保留。','Composer changed. Draft kept.']);
        }else{
          const mismatch=!clicked&&(!quoteMatches(e,d)||hasAttachments(e));
          const altered=!clicked&&!sameInput(e,text);
          closeReader(false);
          if(mismatch)reportSend(materialMismatch);
          else if(altered)reportSend(textMismatch);
        }
      }
    } catch {
      if(current())closeReader(false);
    } finally {
      monitor.disconnect();
      if(attempt===sendAttempt && pending===d){pending=null;updateControls();if(active)syncComposer()}
      if(release){
        if(clicked&&!disposed&&route()===from&&user===account&&(streaming()||active&&waitingForAnswer)){
          held={from,user,release};
        }else release();
      }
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
      beforeSearch=undefined;
      selectQuestion(id,searchTerm());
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
    if(!active||!panelOpen)return;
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
      const suffix=(need.hidden?'':t('，需查看',', attention needed'))+(hasUnread?t('，有新回答',', new reply'):'')+
        (busy?t('，正在回答',', generating'):waitingForAnswer?t('，等待回答',', waiting for a reply'):'');
      for(const b of [pick,restore]){
        b.classList.toggle('has-unread',hasUnread);
        b.classList.toggle('has-progress',progress);
        b.classList.toggle('generating',busy);
        label(b,(b===pick?t('选择问题','Choose a question'):t('显示问题栏','Show questions'))+suffix);
      }
    }
    let text='';
    if(hasUnread&&panelOpen){
      const box=nav.getBoundingClientRect();
      for(const id of unseen){
        const card=rows.get(id)?.card;
        if(!card||card.hidden)continue;
        const rect=card.getBoundingClientRect();
        if(rect.top<box.bottom-22&&rect.bottom>box.top+22)continue;
        text=rect.bottom<=box.top+22?t('上方有新回答','New reply above'):t('下方有新回答','New reply below');
        break;
      }
    }
    newest.hidden=!text;
    if(newest.textContent!==text)newest.textContent=text;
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
    if(panelOpen && rows.size && turns[0]?.id!==$('.turn',nav)?.dataset.tdTurn){
      const top=nav.getBoundingClientRect().top;
      for(const card of all('.card:not([hidden])',nav)){
        const rect=card.getBoundingClientRect();
        if(rect.bottom>top && ids.has($('.turn',card)!.dataset.tdTurn!)){
          anchor={card,top:rect.top};break;
        }
      }
    }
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
      const unread=unseen.has(id),generating=(busy||waitingForAnswer)&&covers(turns.at(-1),id);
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
  let sharedLabel:El|undefined;
  function updateReadingState(view=turns.find(x=>x.id===selected)){
    const first=view?.shared&&view.answers[0];
    if(sharedLabel&&first!==sharedLabel)sharedLabel.removeAttribute('data-td-shared');
    sharedLabel=first;
    if(first&&view?.shared){
      const n=view.shared.length,indices=view.shared.map(q=>turns.indexOf(q)+1).join(zh?'、':', ');
      first.dataset.tdShared=t('共同回应 '+n+' 条要求 · 打印含本页第 '+indices+' 问',
        'One reply to '+n+' prompts · Prints prompts '+indices+' on this page');
    }
    answerSize.disconnect();
    for(const answer of view?.answers??[])answerSize.observe(answer);
    awaiting.hidden=!view||(owner(view)===turns.at(-1)?owner(view).response!=='waiting':!!view.answers.length);
    if(!awaiting.hidden)awaiting.textContent=covers(turns.at(-1))&&waitingForAnswer
      ? waitingLabel() : t('暂未收到回答，请检查原对话。','No reply yet. Check the original chat.');
  }
  let currentPassage:{id:string;term:RegExp;index:number;count:number}|undefined;
  const passages=create('div','passages'),ordinal=create('output');
  const prevPassage=button(['上一处匹配','Previous match'],'M6 15l6-6 6 6',()=>stepPassage(-1));
  const nextPassage=button(['下一处匹配','Next match'],'M6 9l6 6 6-6',()=>stepPassage(1));
  passages.append(prevPassage,ordinal,nextPassage);
  function mountPassages(){
    if(narrow)pencil.before(passages);
    else dock.prepend(passages);
  }
  function clearPassages(){
    currentPassage=undefined;passages.remove();
    CSS.highlights?.delete('turndeck-passage');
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
  function selectQuestion(id:string,term?:RegExp|null){
    const result=term&&findPassage(turns.find(t=>t.id===id),term,0);
    if(!result&&id===selected){clearPassages();return}
    rememberPosition();
    clearPassages();
    if(id!==selected)choose(id);
    if(result&&result.range)showPassage(term,0,result.count,result.range);
  }
  function choose(id:string) {
    if(!active||!scroller)return;
    pauseFollow();
    const previous=selected;
    // A quick switch can beat the deferred scroll write. Flush only an
    // actual reading position, without persisting every card on the way.
    if(previous!==id&&placeTimer&&positions.has(previous))storePlace();
    const tail=turns.at(-1);
    if(covers(tail,id))leftReply=undefined;
    else if(covers(tail,previous)&&tail?.response==='ready'){
      leftReply=replySnapshot(tail);
      markReply(tail,false,leftReply);
    }
    selected=id;saveLater();
    const opened=turns[rows.get(id)?.index??-1]??turns.find(t=>t.id===id);
    if(opened&&(unseen.has(id)||covers(tail,id))){
      setUnread(opened,false);markReply(opened,false);
    }
    // Switching answers only changes the old and new views. Reconcile the
    // complete list on transcript changes, never on every navigation click.
    const from=turns[rows.get(previous)?.index??-1],to=turns[rows.get(id)?.index??-1];
    if(from?.id===previous&&to?.id===id){
      for(const turn of to.shared?[from,...to.shared]:[from,to]){
        if(from.answers!==to.answers&&(turn===from||turn===to))for(const answer of turn.answers){
          tag(answer,'hidden',turn.id!==id);
          tag(answer,'answer',turn.id===id);
        }
        const item=rows.get(turn.id)!;
        item.row.setAttribute('aria-current',String(turn.id===id));
        item.card.classList.toggle('selected',turn.id===id);
        item.row.classList.toggle('new',unseen.has(turn.id));
        if(covers(to,turn.id)&&!item.row.classList.contains('busy'))item.row.removeAttribute('aria-description');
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
    // Changing only the card must not replay scrollTop or snap to an anchor.
    if(!to?.shared||!covers(to,previous)||id===previous)restorePosition();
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
    const preferred=customWidth||Math.max(254,Math.min(376,innerWidth*.25,available*.32));
    const width=compact?Math.min(356,available-44):Math.round(Math.min(max,preferred));
    const chrome=currentElement('[data-ds-top-chrome],header[data-app-shell-titlebar]') || $('header',root);
    const top=chrome?Math.min(84,Math.max(0,Math.round(chrome.getBoundingClientRect().bottom))):0;
    return {left,width,top,compact,max};
  }
  // The drawer and the bottom editor have independent visibility. Opening the
  // former temporarily suspends the latter without touching the draft nodes.
  let compactWriting=false;
  function syncBottom(){
    const bottom=narrow?60+(compactWriting&&!panelOpen?aside.offsetHeight:0):0;
    const value=bottom+'px';
    if(html.style.getPropertyValue('--td-bottom')!==value)html.style.setProperty('--td-bottom',value);
  }
  const writerSize=new ResizeObserver(()=>{if(active&&narrow&&compactWriting)syncBottom()});
  writerSize.observe(write);
  function setWriter(show:boolean){
    if(!active||!narrow)return;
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
  let writingWide=false;
  const wideEditor=()=>drafts.some(d=>!d.row.hidden&&d.row.classList.contains('large'));
  function geometry() {
    const area=main&&layout(main);
    if(!area)return false;
    const {left,top,compact,max}=area;
    writingWide=wideEditor();
    const width=writingWide&&!compact?Math.max(area.width,Math.min(680,innerWidth-left-(compact?44:420))):area.width;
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
    const movePassages=narrow!==compact&&passages.isConnected;
    narrow=compact;
    host.toggleAttribute('data-narrow',compact);
    html.style.setProperty('--td-top',top+'px');
    // A floating native sidebar may cover the left part of a full-width main.
    const overlay=useDoc?0:Math.max(0,left-Math.round(main!.getBoundingClientRect().left));
    // Leave a real gutter for Restore when collapsed. It must not intercept
    // a click on a citation, heading or link at the edge of the answer.
    scroller!.style.setProperty('--td-space',(overlay+(narrow?0:panelOpen?width:46))+'px');
    html.style.setProperty('--td-gutter',narrow?'0px':'42px');
    html.style.setProperty('--td-left',left+'px');
    html.style.setProperty('--td-bg',getComputedStyle(document.body).backgroundColor);
    awaiting.style.left=(left+(!narrow&&panelOpen?width:0)+30)+'px';
    aside.style.width=composing?'auto':width+'px';
    aside.hidden=!panelOpen&&!composing;
    aside.classList.toggle('composing',composing);
    pencil.setAttribute('aria-expanded',String(composing));
    label(pencil,composing?t('收起草稿','Hide drafts'):t('写草稿','Write draft'));
    dismiss.hidden=shade.hidden=!narrow||!panelOpen;
    if(narrow&&panelOpen){
      aside.setAttribute('role','dialog');aside.setAttribute('aria-modal','true');
    }else{
      aside.removeAttribute('role');aside.removeAttribute('aria-modal');
    }
    placeNeed();syncBottom();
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
  function revealSelected(){
    if(panelOpen)rows.get(selected)?.card.scrollIntoView({block:'nearest'});
  }
  function setPanel(show:boolean){
    if(!active)return;
    rememberPosition();
    dismissReview();if(!narrow)widePanelOpen=show;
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
    if(!panelOpen||nav.scrollTop<1)return;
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
    if(anchor&&panelOpen){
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
  async function readMetadata<T>(request:Promise<T>|undefined,limit=350){
    let timer=0;
    try{
      return await Promise.race([request,new Promise<undefined>(resolve=>{
        timer=window.setTimeout(()=>resolve(undefined),limit);
      })]);
    }finally{clearTimeout(timer)}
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
          if(!active&&mayResume&&value)schedule();
        }).catch(()=>{});
      }
    }catch{/* Continue in this tab when the browser storage is unavailable. */}
    if(revision===viewRevision&&!disposed){viewReady=true;schedule()}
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
    return owner&&temporaryPaths.has(path)?'temporary:'+owner:owner;
  }
  function ownerIdentity(path:string){
    if(path.startsWith('/uc/')||currentElement('form[data-logged-out]:not([data-logged-out="false"])'))return 'guest';
    const marker=currentElement('[data-testid="accounts-profile-button"],[data-testid="profile-button"],#accounts-profile-button');
    const uid=html.dataset.themeUserId || marker?.dataset.userId || marker?.querySelector<El>('[data-user-id]')?.dataset.userId ||
      $('meta[name="user-id"]')?.getAttribute('content') || html.dataset.userId || document.body.dataset.userId;
    if(!uid&&active&&account==='guest'&&key===path&&main===conversation()&&!editor())return 'guest';
    if(!uid || !/^[\w-]{6,128}$/.test(uid))return '';
    const workspace=html.dataset.themeAccountId||marker?.dataset.workspaceId||html.dataset.workspaceId||'';
    return JSON.stringify([uid,workspace]);
  }
  let account='',scope:string|undefined;
  const recoverable=()=>account==='guest'||!!scope;
  let readingIntent=0;
  for(const event of ['pointerdown','keydown','wheel','touchstart']){
    document.addEventListener(event,e=>{if(e.isTrusted&&active)readingIntent++},{...listen,capture:true,passive:true});
  }
  async function identify(user:string,path:string,epoch:number){
    if(!user.startsWith('['))return;
    try{
      const bytes=new TextEncoder().encode(JSON.stringify([user,path]));
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      if(disposed||epoch!==scopeEpoch||account!==user||path!==key)return;
      scope=Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
      if(privateTab)return;
      const intent=readingIntent;
      const request=runtime?.sendMessage({op:'context',scope,key:path}) as Promise<RecoveryContext>|undefined;
      const records=await readMetadata(request);
      if(epoch!==scopeEpoch||disposed)return;
      if(records?.slot)useContext(records);
      else if(request){
        // The short wait gates the automatic opening only. A late reply
        // can still supply its lease, without undoing a later user choice.
        void request.then(data=>{
          if(disposed||epoch!==scopeEpoch||key!==route()||identity(key)!==account||!data?.slot||draftSlot)return;
          useContext(data);
          if(!active)return;
          for(const d of drafts)describeRetention(d.input,d.pageOnly);
          for(const turn of turns)if(unseen.has(turn.id))markReply(turn,true);
          restoreActivity();
          const last=bookmarks[0];
          const resume=last&&intent===readingIntent&&!location.hash&&!new URLSearchParams(location.search).has('message_id')
            &&turns.find(t=>t.promptId===last[0]&&version(t)===last[1]);
          if(resume){
            // Do not flush the provisional native viewport into the lease
            // we have just received. It may cover another long answer.
            clearTimeout(placeTimer);placeTimer=0;
            const initial=turns.find(t=>t.id===selected);
            if(initial)for(const q of initial.shared??[initial])positions.delete(q.id);
            setPlace(resume,bookmarkPlace(resume,last));
            choose(resume.id);revealSelected();
          }else if(unseen.delete(selected)){
            const opened=turns.find(t=>t.id===selected);
            if(opened){setUnread(opened,false);markReply(opened,false)}
          }
          renderTurns();saveLater();
        }).catch(()=>{});
      }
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
    if(!main||!e||!account||identity(key)!==account||!surface(main,e,key,true)){entry.hidden=true;return}
    const next=collect(main);
    if(!next.length) {
      entry.hidden=true;
      return;
    }
    reconcile(next);
    if(handoff&&(handoff.native!==e||!matchesHandoff(handoff)))loseHandoff(handoff);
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
    if(resumed)setPlace(resumed,bookmarkPlace(resumed,last));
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
        setPlace(initial,{y,left:beforeLeft,anchor});
      }
    }
    active=true;followOriginal=false;mayResume=false;
    if(!automatic)void view(true);
    trackSidebar();
    html.dataset.tdActive=useDoc?'document':'classic';
    tag(main,useDoc?'document':'classic');
    tag(scroller,'scroll');
    composer=nativeContainer(e);
    tag(composer,'form');
    entry.hidden=true;sendNotice.textContent='';
    busy=streaming();syncWaiting();watchReply();
    if(writerAudience==='pending')writerAudience=audience();
    syncAudience();
    for(const d of drafts)size(d.input);
    selected='';
    restoreActivity();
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
    if(!active||!main||!main.isConnected||route()!==key||identity(key)!==account)return;
    const view=turns.find(t=>t.id===selected);
    const live=collect(main),current=live.find(t=>t.id===selected);
    if(!view||!current||current.user!==view.user||current.promptId!==view.promptId||
       current.replyId!==view.replyId||!current.assistant||current.question!==view.question||
       current.incompleteGroup||view.incompleteGroup||responseOf(current)!=='ready'||
       (covers(live.at(-1))&&streaming(current)))return;
    const inputs=current.shared??[current],shown=view.shared??[view];
    if(current.shared&&!sharedLabel?.isConnected)return;
    // Scope and order must still be exactly what the reader saw. A last-
    // moment regrouping or hidden edit must not expand a print job.
    if(inputs.length!==shown.length||inputs.some((q,i)=>q.user!==shown[i].user||
       q.promptId!==shown[i].promptId||q.question!==shown[i].question||
       q.user.closest(inactive)||live.indexOf(q)!==turns.indexOf(shown[i])))return;
    const answers=current.segments??[current.assistant];
    if(answers.some(body=>!body.isConnected||body.closest(inactive)))return;
    for(const input of inputs){
      const question=all('[data-user-message-bubble],[data-user-message-copy],[data-message-author-role="user"]',input.user)
        .find(el=>!el.closest(inactive))??input.user;
      paper.add(question);question.dataset.tdPaper='question';
    }
    for(const body of answers){paper.add(body);body.dataset.tdPaper='answer'}
  }
  window.addEventListener('beforeprint',preparePrint,listen);
  window.addEventListener('afterprint',endPrint,listen);

  function closeReader(focus:boolean) {
    if(!active)return;
    endPrint();sharedLabel=undefined;clearQuoteChoice();
    dismissReview();pauseFollow();storePlace();clearTimeout(placeTimer);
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
    for(const el of tagged) for(const name of ['document','classic','scroll','form','hidden','answer','shared'])el.removeAttribute('data-td-'+name);
    tagged.clear();
    for(const name of ['document','classic','scroll','form','hidden','answer','shared','paper']){
      const attr='data-td-'+name;
      for(const el of all('['+attr+']'))el.removeAttribute(attr);
    }
    scroller?.style.removeProperty('--td-space');
    for(const prop of ['--td-left','--td-top','--td-bg','--td-bottom','--td-gutter'])html.style.removeProperty(prop);
    aside.hidden=utility.hidden=bar.hidden=shade.hidden=restore.hidden=true;
    menu(false);clearPassages();leftReply=undefined;resetSearch();entry.hidden=false;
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
    // Keep the editors alive for undo and re-entry, off the page tree.
    scopeNotice.remove();write.remove();takeNative.remove();takeNative.onclick=null;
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
    for(const b of new Set([entry,fold,add,stop,prevPassage,nextPassage,...shadow.querySelectorAll('button')])){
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
    describeUndo();
    retryRead.textContent=t('重新读取此前草稿','Retry loading drafts');
    if(sendNotice.textContent)sendNotice.textContent=t(...noticeCopy);
    if(status.firstChild&&statusCopy){
      status.firstChild.nodeValue=t(...statusCopy);
      const retry=deliveryReview?.button;
      if(retry)retry.textContent=t('核对原对话','Check original chat');
    }
    for(const {input,row,quote,source,pageOnly} of [...drafts,...removed.map(item=>item.draft)]){
      describeRetention(input,pageOnly);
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
      for(const el of all('.draft-file small',row))el.textContent=t('待上传','Not uploaded');
      const lost=$('.draft-file.missing span',row);
      if(lost)lost.textContent=lost.title=t('请重新添加附件','Reattach missing files');
      const choice=$('.quote-choice',row);
      if(choice){
        $('.replace',choice)!.textContent=t('替换引用','Replace');
        $('.cancel',choice)!.textContent=t('取消','Cancel');
      }
      input.placeholder=t('继续提问…','Ask a follow-up…');
      if(row.classList.contains('large'))label($<HTMLButtonElement>('.enlarge',row)!,t('收起编辑','Shrink editor'));
    }
    for(const {card,expand} of rows.values()){
      expand.firstChild!.nodeValue=card.classList.contains('full')?t('收起','Less'):t('展开','More');
    }
    if(active&&narrow&&compactWriting)label(pencil,t('收起草稿','Hide drafts'));
    if(active){updateReadingState();renderTurns();updateControls();updateUnread(true);measureCards()}
  }
  function refresh() {
    refreshFrame=0;
    if(disposed||!validReader())return;
    try {
      const path=route();
      const user=identity(path);
      if(key!==path || account!==user) {
        parkPrivateEditors();
        const switched=account!==user;
        const changing=key!==path;
        const reopen=active&&!changing&&!pending;
        // A hop through the empty home route does not prove the transcript
        // has changed. Keep its binding until the next surface is coherent.
        if(switched||!recoverable()){
          known.clear();draftIds.clear();deadlines.clear();pageOnly.clear();quotedRows.clear();sourceRows.clear();fileRows.clear();unreadable.clear();pendingRows.clear();originalRows.clear();
        }
        if(!switched)storePlace();
        bookmarks=[];draftSlot='';detachedGroups.clear();activity.clear();account=user;scope=undefined;scopeEpoch++;
        writerAudience=conversation()?audience():'pending';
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
        group.replaceChildren();dock.replaceChildren();nav.replaceChildren(empty);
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
      const rebuilding=active&&!e&&!!m&&main===m&&!!account&&account===user&&binding?.path===key&&
        scroller?.isConnected&&turns.some(turn=>turn.id===selected&&m.contains(turn.user));
      if(!key||!user||!m||(!e?!rebuilding:!surface(m,e,key,true))||innerWidth<310||innerHeight<340) {
        closeReader(false); entry.hidden=true;return;
      }
      if(!active) {
        if(!e)return;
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
      if(m!==main || !scroller?.isConnected) {closeReader(false);schedule();return}
      if(write.isConnected&&writerAudience!==audience())syncAudience();
      const container=e?nativeContainer(e):null;
      if(container!==composer){
        dismissReview();
        if(composer){tag(composer,'form',false);tagged.delete(composer)}
        composer=container;
        if(composer)tag(composer,'form');
        updateControls();
      }
      trackSidebar();
      const next=collect(m);
      if(!next.length || !next.some(x=>x.id===selected)) {closeReader(false);return}
      const changes=next.length!==turns.length || next.some((x,i)=>{
        const y=turns[i];
        return x.response!==y.response||x.incompleteGroup!==y.incompleteGroup||x.assistant!==y.assistant||x.user!==y.user||x.id!==y.id||x.question!==y.question||x.promptId!==y.promptId||x.replyId!==y.replyId||x.answers.length!==y.answers.length||x.answers.some((a,j)=>a!==y.answers[j]);
      });
      const generation=streaming(next.at(-1));
      const stateChanged=busy!==generation;
      if(stateChanged&&!generation)waitingId='';
      if((stateChanged&&generation)||next.at(-1)?.id!==stoppedId)stoppedId='';
      if(!generation)pauseFollow();
      if(stateChanged&&!generation){
        const final=next.at(-1);
        if(final&&(covers(final)||unseen.has(final.id)))markReply(final,!covers(final));
      }
      busy=generation;
      if(changes) {
        reconcile(next);
        // History can be prepended in batches. Only mark a reply as unread
        // when it arrives at the tail, possibly later than its question.
        const last=next.at(-1)!,prior=turns.at(-1);
        const appended=next.at(-2)?.id===prior?.id&&!rows.has(last.id);
        if(query.value.trim()&&prior&&prior.id!==last.id){
          const start=next.findIndex(turn=>turn.id===prior.id);
          if(start>=0)for(const turn of next.slice(start+1))received.add(turn.id);
        }
        const arrived=last.id===prior?.id&&prior.response!=='ready';
        const newGroup=last.shared&&prior&&last.shared.some(q=>q.id===prior.id||!rows.has(q.id));
        if(last.response!=='ready')setUnread(last,false);
        else if(!covers(last)&&(appended||arrived||newGroup&&last.id!==prior?.id)){
          setUnread(last,true);markReply(last,true);
        }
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
    finally {checkRelease()}
  }
  function schedule(){if(!refreshFrame&&!disposed)refreshFrame=requestAnimationFrame(refresh)}
  // Observe just the live response. Loading an existing image, changing a
  // signed URL or rewrapping the same text does not produce another result.
  type ReplySnapshot={id:string;version:string;text:string;signature:number;materials:number;slots:number};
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
    let signature=2166136261;
    for(let i=0;i<text.length;i++)signature=Math.imul(signature^text.charCodeAt(i),16777619);
    return {id:turn.id,version:activityKey(turn),text,signature:signature>>>0,materials,slots};
  }
  function checkGrowth(){
    if(!leftReply||!active)return;
    const tail=turns.at(-1);
    if(!tail||tail.id!==leftReply.id||covers(tail)||activityKey(tail)!==leftReply.version){leftReply=undefined;return}
    if(tail.response!=='ready')return;
    const next=replySnapshot(tail);
    if((!next.text||next.text===leftReply.text)&&next.materials<=leftReply.slots)return;
    leftReply=undefined;
    setUnread(tail,true);markReply(tail,true,next);syncOutside();
    for(const q of tail.shared??[tail]){
      const row=rows.get(q.id)?.row;
      row?.classList.add('new');
      if(row&&!row.classList.contains('busy'))row.setAttribute('aria-description',t('未读回答','Unread reply'));
    }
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
    for(const q of turn.shared??[turn])positions.delete(q.id);
    if(covers(turn))restorePosition();
  }
  const structural=needs+','+'[data-chatgpt-assistant-response],[data-transcript-key],.result-streaming,[data-message-author-role],[data-is-streaming],'+failure;
  const observer = new MutationObserver(records=>{
    if(disposed||!validReader())return;
    if(key!==route()){schedule();return}
    for(const record of records){
      const node=record.target instanceof Element?record.target:record.target.parentElement;
      if(!node)continue;
      const attr=record.attributeName;
      if(active&&attr&&audienceKeys.includes(attr)&&write.isConnected&&writerAudience!==audience())syncAudience();
      if(deliveryReview&&(node===html||node.closest(configSelector)||attr==='data-user-id'||attr==='data-workspace-id'))dismissReview();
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
    attributeFilter:[...audienceKeys,'data-accepted-prompt-id','data-requires-user-action','data-response-for','data-model-selector','data-tool-mode','data-reasoning-selector','aria-busy','data-app-shell-active-page','aria-expanded','data-testid','data-message-complete','data-turn','data-message-role','data-is-streaming',
      'aria-label','data-streaming','data-message-status','data-stop-generating','data-turn-id','data-message-id','data-message-author-role','data-transcript-key','data-final-response','data-chatgpt-assistant-response','data-composer-primary-action','data-composer-voice-start',
      'data-user-id','data-workspace-id','data-logged-out','data-temporary-chat','hidden','aria-hidden','style','class','data-conversation-id','data-conversation']});
  if(document.head)observer.observe(document.head,{subtree:true,childList:true,attributes:true,attributeFilter:['content']});
  observer.observe(html,{childList:true,attributes:true,attributeFilter:[...audienceKeys,'class','data-theme','lang','data-theme-account-id','data-theme-user-id','data-user-id','data-workspace-id']});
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
    else if(active&&panelOpen)updateLongCards();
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
    else if(panelOpen&&!search.hidden)clearSearch.click();
    else if(narrow&&panelOpen)setPanel(false);
    else if(narrow&&compactWriting&&event.target===host)setWriter(false);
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
    closeReader(false);disposed=true;checkRelease();readEpoch++;forgetRemoval();clearTimeout(sendNoticeTimer);
    clearTimeout(resizeTimer);observer.disconnect();panelSize.disconnect();writerSize.disconnect();live.abort();cancelAnimationFrame(refreshFrame);host.remove();
  }
  host.addEventListener('turndeck:dispose',dispose,{once:true});
  refresh();
})();
