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
    for(const name of ['document','classic','scroll','form','native','hidden','answer','shared','paper']){
      const attr='data-td-'+name;
      document.querySelectorAll('['+attr+']').forEach(el=>el.removeAttribute(attr));
    }
  }
  type El = HTMLElement;
  type Turn = {id: string; question: string; user: El; answers: El[]; promptId?: string; replyId?: string;
    assistant?: El; segments?: El[]; shared?: Turn[]; ambiguous?: boolean; response?: 'waiting'|'ready'|'failed'};
  type Draft = {originalOnly?:boolean;storageId:string;pageOnly?:boolean;awaitingDelivery?:string;expires:number; quote?:Quote|null; source?:QuoteSource; files?:File[]|null; filesMissing?:number; order: number; row: El; input: HTMLTextAreaElement; send: HTMLButtonElement};
  type Policy={epoch:string;prior?:string;enabled:boolean;erased?:string;clear?:boolean};
  type PolicyListener=(message:Policy&{op:string},sender:{id?:string;tab?:unknown})=>void;
  type Session = {id?:string; onMessage?:{addListener(fn:PolicyListener):void;removeListener(fn:PolicyListener):void}; sendMessage(message: unknown): Promise<unknown>};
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
    :host([data-covered]) { display:none!important }
    :host { all:initial; color-scheme:light;
      --bg:var(--td-bg,var(--app-color-background-surface,#fff)); --ink:var(--app-color-text-foreground,#0d0d0d);
      --muted:#606060; --sub:#707070; --rule:#ececec; --edge:#dedede;
      --surface:var(--color-background-control-opaque,#fff); --shade:#f5f5f5; --hover:#0000000d; --focus:#b4b4b4;
      --sel:#ebebeb; --accent:var(--ink); --dot:#393939; --on:#fff; --danger:#b42318;
      --bubble:var(--color-background-user-message,rgba(233,233,233,.5));
      --bubble-text:var(--color-text-user-message,#0d0d0d);
      --send:var(--color-background-composer-primary,#000); --send-ink:var(--color-text-composer-primary,#fff);
      --shadow:0 2px 8px #0000000b,0 1px 3px #00000005;
      --float:0 2px 6px #0000000a,0 8px 32px #00000014;
      --pad:clamp(12px,1vw,18px); --inset:16px;
      font:14px/1.5 var(--font-sans,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans CJK SC",sans-serif);
      color:var(--ink); -webkit-font-smoothing:antialiased; text-align:start; }
    :host([data-dark]) { color-scheme:dark;
      --bg:var(--td-bg,var(--app-color-background-surface,#212121)); --ink:var(--app-color-text-foreground,#fafafa);
      --muted:#b9b9b9; --sub:#aaa; --rule:#383838; --edge:#484848;
      --surface:var(--color-background-control-opaque,#303030); --shade:#3c3c3c; --hover:#ffffff14; --focus:#737373;
      --sel:#414141; --dot:#dedede; --on:#171717; --danger:#ffafa8;
      --bubble:var(--color-background-user-message,rgba(50,50,50,.85)); --bubble-text:var(--color-text-user-message,#fff);
      --send:var(--color-background-composer-primary,#fff); --send-ink:var(--color-text-composer-primary,#000);
      --shadow:inset 0 0 1px #ffffff26,0 1px 3px #0001; --float:0 1px 4px #0002,0 8px 32px #0005 }
    * { box-sizing:border-box; scrollbar-width:thin; scrollbar-color:transparent transparent }
    *:hover { scrollbar-color:color-mix(in srgb,var(--muted) 26%,transparent) transparent }
    [hidden] { display:none!important }
    button,input,textarea { appearance:none; font:inherit; border:none; background:none; color:inherit;
      padding:0; margin:0; min-width:0 }
    button { cursor:pointer; border-radius:8px; transition:background-color .13s,color .13s; touch-action:manipulation }
    button:enabled:hover { background:var(--hover); color:var(--ink) }
    button:enabled:active { background-color:color-mix(in srgb,var(--muted) 15%,transparent); transition:none }
    button:focus-visible,.resize-handle:focus-visible { outline:2px solid var(--dot); outline-offset:-2px }
    button:disabled { cursor:default; opacity:.4 }
    svg { display:block; width:18px; height:18px; fill:none; stroke:currentColor;
      stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; flex:none }
    .icon { width:32px; height:32px; flex:none; display:grid; place-items:center; color:var(--muted) }
    .entry { position:fixed; right:calc(12px + var(--td-right,0px)); top:calc(45% - 18px); width:36px; height:36px;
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
    nav,.write,.search {
      --pad:clamp(12px,4.5cqi,18px);
      --inset:clamp(14px,5cqi,16px)
    }
    .search { background:var(--surface); margin:var(--pad) var(--pad) 0; padding:0 4px 0 var(--inset); height:40px;
      border-radius:22px; flex:none; color:var(--sub); box-shadow:0 0 0 1px var(--edge) }
    .search:focus-within { box-shadow:0 0 0 1px var(--dot),0 0 0 4px color-mix(in srgb,var(--dot) 8%,transparent) }
    .search:focus-within>svg { color:var(--accent) }
    .search input { outline:none; flex:1; margin-left:4px; color:var(--ink) }
    .search svg { width:17px; height:17px }
    .empty { font-size:13px; padding:10px 12px 0; color:var(--muted); text-align:center }
    nav,.drafts { overflow:auto; overscroll-behavior:contain; scroll-padding-block:6px }
    nav { padding:var(--pad); flex:1; overflow-anchor:none; min-height:48px; scrollbar-width:none }
    /* Follow the site's message colors, including its user-selected accent.
       Short questions hug the text. Long ones can use the full reading width. */
    .card { position:relative; --card:var(--bubble); background-color:var(--card); --vertical:9px;
      width:fit-content; min-width:44px; max-width:100%; margin:0 0 12px auto;
      border-radius:21px; transition:background-color .08s }
    .card:is(.deferred,.clipped,.full),.card:has(.material) { width:100% }
    .card.deferred { content-visibility:auto; contain-intrinsic-block-size:auto 54px; overflow:clip }
    /* An offscreen row keeps its last height. A fixed inline size also
       keeps a drag from rewrapping distant text. Resume before it enters. */
    /* Container units on descendants would invalidate every distant turn
       on each pixel of a resize, even with content-visibility:auto. */
    :host(:not([data-narrow])) .card.deferred {
      --pad:12px; --inset:14px; width:calc(254px - 2 * var(--pad)); max-width:none
    }
    .card:last-child { margin-bottom:0 }
    .card.selected { --card:color-mix(in srgb,var(--bubble) 93%,var(--bubble-text)) }
    @media (hover:hover) {
      /* Highlight immediately. Only soften the exit, never the press. */
      .card:hover { transition:none; --card:color-mix(in srgb,var(--bubble) 96%,var(--bubble-text)) }
      .card.selected:hover { --card:color-mix(in srgb,var(--bubble) 90%,var(--bubble-text)) }
    }
    .card:has(.turn:active) { --card:color-mix(in srgb,var(--bubble) 87%,var(--bubble-text)); transition:none }
    .card.selected:before { content:""; position:absolute; right:-8px; top:0; bottom:0; margin:auto;
      width:3px; height:22px; border-radius:4px; background:var(--dot); pointer-events:none }
    .card.selected.full:before { top:var(--vertical); bottom:auto }
    .turn,.turn:enabled:is(:hover,:active) { display:block; text-align:start; width:100%; padding:var(--vertical) var(--inset);
      color:var(--bubble-text); background:none; font-size:16px; line-height:24px; overflow-wrap:anywhere;
      border-radius:inherit; line-break:strict; text-wrap:pretty }
    .turn span { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3;
      white-space:pre-wrap; overflow:hidden }
    /* Only the last line yields space to the independent disclosure. */
    .clipped:not(.full) span:before { content:""; float:right; width:60px; height:calc(3lh - 1px);
      shape-outside:inset(2lh 0 0 0) }
    .card.full span { display:block }
    .card.full:not(.tall) span:after { content:""; display:inline-block; width:60px; height:1px }
    .expand { position:absolute; right:calc(var(--inset) - 6px); bottom:calc(var(--vertical) - 4px);
      font-size:13px; height:32px; display:flex; align-items:center; gap:2px; color:var(--bubble-text); padding:0 5px; opacity:.8 }
    :host([data-dark]) mark { background:#665123; color:var(--ink) }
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
      background:linear-gradient(transparent,var(--card) 10px),linear-gradient(transparent,var(--bg) 10px); pointer-events:none; z-index:-1 }
    .card.full.tall { overflow:clip }
    .card.full.tall.selected:before { right:6px; top:13px }
    .card.full.tall .turn:is(.new,.busy):before { left:4px }
    .card.full.tall .turn.needs:after { left:2px }
    .selected .expand,.expand:enabled:hover { color:var(--bubble-text); opacity:1 }
    .expand:enabled:hover { text-decoration:underline; text-underline-offset:3px }
    .expand svg { width:14px; height:14px; transition:transform .15s }
    .full .expand svg { transform:rotate(180deg) }
    .turn.new:before,.turn.busy:before { content:""; position:absolute; left:-11px; top:calc(var(--vertical) + 8px);
      box-sizing:border-box; width:8px; height:8px; background:var(--dot); border-radius:50% }
    .awaiting { position:fixed; z-index:28; top:calc(var(--td-top) + 58px); right:calc(30px + var(--td-right,0px));
      color:var(--muted); text-align:center }
    .has-progress:before { content:""; position:absolute; left:1px; top:2px;
      box-sizing:border-box; width:8px; height:8px; border-radius:50%; border:2px solid var(--dot);
      background:var(--surface); animation:breathe 1.6s ease-in-out infinite }
    .turn.busy:before { animation:breathe 1.6s ease-in-out infinite; border:2px solid var(--dot); background:var(--card) }
    @keyframes breathe { 50% { opacity:.54 } }
    .write { position:relative; max-height:60%; display:flex; flex-direction:column; min-height:0;
      padding:6px var(--pad) var(--pad) }
    .write:before { content:""; position:absolute; bottom:100%; left:1px; right:0; height:12px;
      pointer-events:none; background:linear-gradient(transparent,var(--bg)) }
    /* A draft always has a full-width writing area above a stable action row. */
    .write { --rim:calc(var(--inset) - 1px); --action:36px }
    .drafts { min-height:0; scrollbar-width:none; padding:6px; margin:0 -6px -6px;
      display:flex; flex-direction:column; gap:12px; overflow-anchor:none }
    .drafts.scrolled { mask-image:linear-gradient(transparent,#000 12px) }
    .draft { display:flex; flex-wrap:wrap; align-items:center; gap:9px 0;
      padding:13px var(--rim) 7px; background:var(--surface);
      border:1px solid color-mix(in srgb,var(--ink) 10%,transparent);
      border-radius:26px; flex:none; box-shadow:var(--shadow);
      transition:border-color .14s,box-shadow .14s }
    .draft:hover { border-color:color-mix(in srgb,var(--ink) 18%,transparent) }
    .draft:focus-within { border-color:var(--focus); box-shadow:var(--shadow) }
    .draft.dragging { border-color:var(--dot); background:color-mix(in srgb,var(--shade) 60%,var(--surface)); box-shadow:0 0 0 2px var(--rule) }
    .drafts:focus-visible { outline:2px solid var(--dot); outline-offset:-2px; border-radius:26px }
    .draft,.tools { cursor:text }
    textarea { outline:none; resize:none; display:block; width:100%; flex:0 0 100%;
      font-size:16px; line-height:25px; padding:0; min-height:25px; max-height:clamp(75px,21dvh,264px);
      caret-color:var(--ink); overflow-wrap:anywhere; letter-spacing:0 }
    textarea::placeholder,input::placeholder { color:var(--sub); opacity:1 }
    @supports (field-sizing:content) { textarea { field-sizing:content } }
    .quote.arrived { background-color:var(--sel); box-shadow:inset 3px 0 var(--dot); border-radius:6px }
    .quote { display:flex; flex:0 0 100%; min-width:0; align-items:center; gap:8px;
      margin:0; padding:1px 0 1px 10px; border-left:2px solid var(--edge);
      color:var(--muted); font-size:13px; line-height:20px }
    .quote span { flex:1; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2;
      overflow:hidden; overflow-wrap:anywhere; white-space:pre-wrap; tab-size:4 }
    .quote svg { width:15px; height:15px }
    .quote-limit { flex:0 0 100%; font-size:13px; line-height:19px; color:var(--muted) }
    .draft-file { flex:0 0 100%; min-width:0; display:grid;
      grid-template-columns:32px minmax(0,1fr) 26px; grid-template-rows:auto auto;
      align-items:center; column-gap:9px; padding:8px; background:var(--shade);
      border:1px solid var(--rule); border-radius:14px; color:var(--ink); cursor:default }
    .draft-file > :is(svg,img) { grid-column:1; grid-row:1 / 3; justify-self:center; flex:none }
    .draft-file > svg { width:24px; height:24px; color:var(--muted); stroke-width:1.5 }
    .draft-file img { width:32px; height:32px; object-fit:cover; border-radius:5px }
    .draft-file .file-name { grid-column:2; grid-row:1; display:flex; min-width:0;
      font-size:14px; line-height:20px; overflow:hidden; white-space:nowrap }
    .file-stem { overflow:hidden; text-overflow:ellipsis; min-width:0 }
    .file-extension { flex:none }
    .draft-file > small { grid-column:2; grid-row:2; color:var(--muted); font-size:12px; line-height:17px }
    .draft-file > .icon { grid-column:3; grid-row:1 / 3; width:26px; height:28px; color:var(--muted) }
    .draft-file > .icon svg { width:15px; height:15px }
    .quote-choice { flex:0 0 100%; min-width:0; display:flex; align-items:center;
      gap:6px; font-size:13px; color:var(--muted) }
    .quote-choice span { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; flex:1 }
    .quote-choice button,.repair { color:var(--accent); padding:5px; flex:none }
    .cancel-upload { padding:4px 6px; color:var(--accent) }
    .draft-state { flex:0 0 100%; font-size:12px; line-height:18px; color:var(--muted) }
    .draft-state.failed,.draft-file.missing { color:var(--danger) }
    .tools { --outset:calc(var(--rim) - 7px); flex:0 0 calc(100% + 2 * var(--outset));
      margin-inline:calc(-1 * var(--outset)); min-height:var(--action); gap:2px; justify-content:flex-start }
    .tools .icon { width:34px; height:34px; color:var(--muted); border-radius:50% }
    .tools .icon svg { width:18px; height:18px; stroke-width:1.7 }
    .tools .attach { color:var(--ink); width:var(--action); height:var(--action) }
    .tools .attach svg { width:22px; height:22px; stroke-width:1.9 }
    .tools .remove:enabled:hover { color:var(--danger) }
    .tools .mic { margin-left:auto; color:var(--ink); margin-right:5px }
    .tools .mic.native-mic { opacity:0 }
    .tools .mic:not([hidden])+.send { margin-left:0 }
    .draft.recording { border-color:var(--focus) }
    .voice { display:flex; align-items:center; justify-content:space-between; width:100%;
      padding:0 6px; color:var(--ink); font-size:13px }
    .voice .icon { width:32px; height:32px; color:var(--ink) }
    .voice .finish { background:var(--send); color:var(--send-ink); border-radius:50% }
    .tools .send { margin-left:auto; background:var(--send); color:var(--send-ink);
      width:var(--action); height:var(--action); transition:background-color .14s,opacity .14s }
    .tools .send svg { width:20px; height:20px; stroke-width:2.1 }
    .tools .send:enabled:hover { color:var(--send-ink); background:color-mix(in srgb,var(--send) 84%,var(--send-ink)) }
    .tools .send:enabled:active { background:color-mix(in srgb,var(--send) 72%,var(--send-ink)) }
    .tools .send:disabled { opacity:.25 }
    .tools .send:focus-visible { outline-color:var(--send-ink); outline-offset:-4px }
    @media (hover:hover) and (pointer:fine) and (not (any-pointer:coarse)) {
      .draft:not(:hover,:focus-within) .remove { opacity:0; pointer-events:none }
      .draft:is(:hover,:focus-within) .remove { transition:none }
    }
    .pick span { margin-inline-start:9px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .status { color:var(--muted); margin:0 4px 6px; font-size:13px; overflow-wrap:anywhere }
    .status:empty { display:none }
    .dock { color:var(--muted); font-size:12px; flex:none; flex-wrap:wrap;
      margin-bottom:4px; gap:5px 6px }
    .draft-actions { display:flex; flex:1 0 max-content; justify-content:flex-end; min-height:32px; order:1 }
    .draft-actions [data-td-add] { display:flex; gap:6px; width:auto; height:32px; padding:0 10px;
      font-size:14px; font-weight:500; color:var(--muted); border-radius:18px }
    .draft-actions [data-td-add]:enabled:hover { color:var(--ink) }
    .draft-actions [data-td-add] svg { width:17px; height:17px }
    @container (max-width:345px) {
      .dock:has(.configuration .settings:nth-child(3)) [data-td-add] { width:32px; padding:0; justify-content:center }
      .dock:has(.configuration .settings:nth-child(3)) [data-td-add] span { display:none }
      .dock:has(.configuration .settings:nth-child(3)) [data-td-add] svg { width:19px; height:19px }
    }
    .composer-note { text-align:start; padding:4px 6px; overflow-wrap:anywhere }
    .composer-note:enabled { color:var(--accent) }
    .composer-note:disabled { opacity:1 }
    /* Keep the glyph legible across the bubble edge and keyboard outline.
       The target fits inside the rail padding and never covers the first glyph. */
    .source-action { --radius:clamp(12px,var(--pad) - 2px,14px);
      position:absolute; left:calc(0px - var(--radius)); top:50%; transform:translateY(-50%);
      width:calc(2 * var(--radius)); height:calc(2 * var(--radius));
      border-radius:50%; background:var(--surface); color:var(--muted);
      border:1px solid var(--edge); box-shadow:var(--shadow); opacity:0; pointer-events:none }
    .source-action svg { width:16px; height:16px }
    .source-action:enabled:hover,.source-action:enabled:active { background:var(--shade); color:var(--ink) }
    .card.selected:is(:hover,:focus-within) .source-action { opacity:1; pointer-events:auto }
    .card.selected:not(.tall):is(:hover,:focus-within):has(.source-action) .turn:is(.new,.busy):before { opacity:0 }
    /* Expanded questions already have a sticky footer. Share its clear space. */
    .card.full.tall .source-action { position:sticky; grid-area:1 / 1; justify-self:start; align-self:end;
      left:auto; top:auto; bottom:8px; transform:none; margin:0 0 8px calc(var(--inset) - 5px); z-index:1 }
    .card:not(.selected) .source-action { display:none }
    .settings,.need,.material,.older { display:flex; align-items:center; color:var(--accent);
      font-size:13px; max-width:100%; min-height:30px; padding:4px 8px; gap:6px; overflow-wrap:anywhere }
    .configuration { display:flex; flex-wrap:wrap; align-items:center; min-width:0; max-width:100%;
      flex:0 1 auto; gap:2px; padding-left:calc(var(--inset) - 6px) }
    .configuration:empty { display:none }
    .settings { display:block; color:var(--muted); text-align:start; white-space:nowrap;
      text-overflow:ellipsis; overflow:hidden; padding-inline:6px }
    .settings:enabled:hover { background:var(--shade) }
    .settings[aria-pressed=true] { background:var(--sel); color:var(--accent); font-weight:550 }
    .need { font-weight:550; background:var(--sel) }
    .material { justify-self:start; margin:0 6px 6px 8px }
    .material canvas { height:32px; width:38px; object-fit:cover; border-radius:6px }
    .turn.needs:after,.has-action:after { content:'!'; position:absolute; top:4px; right:3px;
      font-size:13px; line-height:18px; width:12px; text-align:center; border-radius:4px;
      color:var(--accent); background:var(--sel); font-weight:700; box-shadow:none }
    .turn.needs:after { left:-12px; right:auto; top:calc(var(--vertical) + 3px) }
    .turn.needs:before { display:none }
    .dock:not(:has(> :not([hidden]))) { display:none }
    .has-unread:not(.has-action):after { content:""; width:7px; height:7px; position:absolute; top:4px; right:4px;
      background:var(--dot); border-radius:50%; box-shadow:0 0 0 2px var(--bg) }
    .scope-notice { padding:10px; color:var(--accent); font-size:13px; line-height:1.45 }
    .dock .undo { max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .original-note { flex:1 0 100%; display:flex; align-items:baseline; justify-content:space-between;
      font-size:13px; line-height:1.5; color:var(--muted); gap:4px }
    .original-note button { color:var(--accent); white-space:nowrap; padding:4px 0 }
    .draft:has(.original-note) :is(.attach,.send) { display:none }
    .tools:has(.check-delivery) .send { display:none }
    .tools .check-delivery { margin-inline-start:auto; font-size:13px; height:var(--action);
      border-radius:20px; padding-inline:10px; white-space:nowrap; text-overflow:ellipsis; overflow:hidden;
      background:var(--shade) }
    .undo,.check-delivery { font-weight:550; padding:5px 6px; color:var(--accent) }
    .newest { color:var(--accent); text-align:center; align-self:center; border-radius:16px;
      font-size:13px; padding:6px 12px; flex:none; background:var(--sel); min-height:30px }
    .newest:hover { background:var(--hover) }
    .utilities,.restore { position:fixed; top:calc(var(--td-top) + 10px); right:calc(6px + var(--td-right,0px)); z-index:32 }
    .restore { left:calc(var(--td-left) + 6px); right:auto }
    .more,.restore { width:34px; height:34px; border-radius:10px; background:var(--td-bg) }
    .more[aria-expanded=true] { background:var(--shade); color:var(--ink) }
    .choices { max-height:calc(100dvh - var(--td-top) - 64px); overflow-y:auto; position:absolute; top:40px; right:0; width:max-content; min-width:182px; max-width:calc(100vw - 24px); padding:5px;
      background:var(--surface); border:1px solid var(--edge); border-radius:14px; box-shadow:var(--float) }
    .choices button { display:flex; width:100%; height:auto; min-height:40px; text-align:start; overflow-wrap:anywhere; justify-content:flex-start; gap:11px;
      padding:10px; color:var(--ink); align-items:center; border-radius:9px }
    .choices svg { color:var(--muted) }
    .choices button:is(:hover,:focus-visible) svg { color:var(--ink) }
    .choices button:last-child { margin-top:7px; position:relative }
    .choices button:last-child:before { content:""; position:absolute; left:10px; right:10px; top:-4px; height:1px; background:var(--rule) }
    .dismiss { position:absolute; top:10px; left:calc(100% + 5px); width:34px; height:34px;
      color:var(--ink); border-radius:50%; background:var(--surface); box-shadow:var(--shadow) }
    .dismiss:enabled:hover { background:var(--bg); color:var(--accent) }
    .shade { position:fixed; inset:0 var(--td-right,0px) 0 0; background:#0d122052; z-index:33 }
    .mobile-bar { position:fixed; bottom:0; left:var(--td-left); right:var(--td-right,0px); z-index:31; padding:8px 54px 8px 10px;
      border-top:1px solid var(--rule); background:var(--surface); gap:6px; height:60px }
    :host([data-dark]) .mobile-bar { --shade:#3b3b40; --hover:#46464b }
    .mobile-bar button { height:40px; border-radius:12px; gap:9px; padding:0 12px }
    .passages { display:flex; align-items:center; color:var(--muted); font-size:12px; font-variant-numeric:tabular-nums }
    .passages .icon { padding:0 }
    .passages output { min-width:44px; text-align:center; white-space:nowrap; padding:0 4px }
    .search .passages { flex:none; gap:0 }
    .search .passages .icon { width:28px; height:32px }
    .search input { min-width:0; width:0 }
    .turn.matched { box-shadow:inset 0 0 0 1.5px color-mix(in srgb,#da9e25 70%,transparent) }
    mark.current { background:color-mix(in srgb,#efb928 76%,transparent) }
    .turn span.short { display:block; height:72px }
    .card.clipped:not(.full) span.short:before { display:none }
    .short i { display:block; font-style:normal; overflow:hidden }
    .short .lead { height:48px }
    .short .ending { height:24px; margin-inline-end:62px; white-space:nowrap; text-overflow:ellipsis }
    .ending:before,.ending.middle:after { content:"…" }
    .pick { position:relative; flex:1; display:flex; align-items:center; background:var(--shade); color:var(--ink) }
    .pick svg { color:var(--accent) }
    .pencil { width:40px; background:var(--sel); color:var(--accent) }
    :host([data-narrow]) .utilities { top:auto; bottom:13px; right:calc(10px + var(--td-right,0px)) }
    :host([data-narrow]) .more { background:transparent }
    :host([data-narrow]) .more:is(:hover,[aria-expanded=true]) { background:var(--hover) }
    :host([data-narrow]) .choices { top:auto; bottom:42px }
    :host([data-narrow]) aside[role=dialog] { box-shadow:var(--float) }
    aside[role=dialog] .write { display:none }
    /* Keep the same editors mounted across breakpoints, including the IME session. */
    aside.composing { top:auto; bottom:60px; right:var(--td-right,0px); border:0; z-index:30 }
    aside.composing > :not(.write) { display:none }
    aside.composing .write { max-height:min(44dvh,calc(var(--room) - 144px)); overflow:auto }
    aside.composing .drafts { min-height:92px }
    aside[role=dialog] > .icon.stop { align-self:center; flex:none; margin-bottom:6px }
    .pencil[aria-expanded=true] { background:var(--shade); color:var(--muted) }
    aside { --room:calc(100dvh - var(--td-top)) }
    aside:not(.composing):has(.search:not([hidden])) { --room:calc(100dvh - var(--td-top) - var(--pad) - 40px) }
    @media(max-height:660px) {
      .card { --vertical:8px; margin-bottom:10px }
      .write { padding-top:3px; padding-bottom:10px }
    }
    @media (max-height:600px) { .draft { padding-block:10px 7px; row-gap:6px } }
    /* Short windows keep the full action row while the text area scrolls. */
    @media (max-height:520px) {
      .write { max-height:min(72%,calc(var(--room) - 62px)); overflow:auto }
      .write { --action:32px }
      .draft { border-radius:24px; padding-block:10px 7px; row-gap:6px }
      textarea { min-height:26px; max-height:15vh }
      .drafts .draft:only-child:not(:has(> div:not(.tools,[hidden]))) {
        flex:0 1 auto; min-height:85px; flex-flow:column nowrap;
        & > textarea { flex:0 1 auto; width:100% }
        & > .tools { flex:none; width:calc(100% + 2 * var(--outset)); align-self:flex-start }
      }
      aside.composing .write { max-height:min(52dvh,calc(var(--room) - 136px)) }
      .write .drafts { min-height:98px }
    }
    @media (forced-colors:active) {
      .draft:not(:hover,:focus-within) .remove { opacity:1; pointer-events:auto }
      .card { outline:1px solid CanvasText; outline-offset:-1px }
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
  // A keyboard landing spot with no editing or submission behaviour.
  group.tabIndex=-1;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',t('草稿','Drafts'));
  status.setAttribute('role','status');
  const newest=create('button','newest');
  newest.type='button';
  newest.setAttribute('aria-live','polite');
  newest.onclick=()=>{
    const id=newest.dataset.target;
    const item=id&&unseen.has(id)&&rows.get(id);
    if(!item||!active||!panelOpen)return;
    const keyboard=shadow.activeElement===newest;
    revealCard(item);
    if(keyboard)item.row.focus({preventScroll:true});
    updateUnread();
  };
  newest.hidden=true;
  let editing:Draft|undefined;
  const currentDraft=()=>editing&&drafts.includes(editing)&&editing!==pending?editing:
    drafts.slice().reverse().find(d=>d!==pending)??drafts.at(-1);
  const actions=create('div','draft-actions');
  const addText=create('span', '', t('新草稿','New draft'));
  const add = button(['再写一个问题','Add a draft'],penPath,()=>{
    if(!active||key!==route()||identity(key)!==account)return;
    const last=drafts.at(-1);
    if(last&&last!==pending&&!last.input.readOnly&&!needsReview(last)&&!last.input.value.trim()&&last.quote===undefined&&!hasFiles(last)){
      updateControls();focusDraft(last);
    }else makeDraft('',true);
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
  // Preserve a readable beginning and use only the last line for a
  // differentiator. Clipping never changes the question or its search offsets.
  const measure=document.createElement('canvas').getContext('2d');
  function preview(item:Card,width:number):Span|undefined{
    const q=item.question;
    if(!q||width<66||!measure)return;
    let edge=-1;
    for(const j of [item.index-1,item.index+1]){
      const other=turns[j]?.question;
      if(!other||other===q)continue;
      let n=0;
      while(n<q.length&&n<other.length&&other[n]===q[n])n++;
      if(n>=10&&n<q.length)edge=Math.max(edge,n);
    }
    const point=edge<0?q.length:edge;
    const text=q.slice(Math.max(0,point-90),point+50);
    const base=Math.max(0,point-90);
    const parts=Array.from(graphemes.segment(text));
    let i=parts.findIndex(p=>p.index+base>=point);
    if(i<0)i=parts.length-1;
    const difference=edge>=0&&point<q.length;
    let first=i,last=i;
    const room=width-5;
    const fits=(a:number,b:number)=>{
      const left=base+parts[a].index,right=base+(parts[b+1]?.index??text.length);
      return measure.measureText('…'+q.slice(left,right).replace(/\s+/gu,' ')+(right<q.length?'…':'')).width<=room;
    };
    // The final words are preferred, unless an earlier difference is decisive.
    while(difference&&last+1<parts.length&&last-i<6&&fits(first,last+1))last++;
    // Find the longest suffix that fits without measuring every prefix.
    let lo=0;
    while(lo<first){
      const mid=(lo+first)>>>1;
      if(fits(mid,last))first=mid;
      else lo=mid+1;
    }
    while(last+1<parts.length&&fits(first,last+1))last++;
    let left=base+parts[first].index;
    const right=base+(parts[last+1]?.index??text.length);
    if(!left||left<4&&right===q.length)return;
    // Avoid starting the last line halfway through a word when there is
    // room for a natural boundary. Never drop the distinguishing character.
    const word=wordBreaks.segment(text).containing(left-base);
    if(word&&word.index<left-base){
      const next=base+word.index+word.segment.length;
      if(next<=point&&right-next>=4)left=next;
    }
    return [left,right];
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
      tail.classList.toggle('middle',slice[1]<question.length);
      content.append(lead,tail);
      if(slice[1]<question.length){
        const rest=create('i','',question.slice(slice[1]));rest.hidden=true;content.append(rest);
      }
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
  function findPassages(turn:Turn,term:RegExp){
    const ranges:Range[]=[];
    if(!turn.assistant)return ranges;
    const parts=turn.segments?.flatMap(prose)??prose(turn.assistant);
    const excluded=inactive+',script,style,button,svg,.sr-only,[role="status"]';
    let root:El|undefined;
    for(const block of parts){
      if(root?.contains(block))continue;
      root=block;
      // Keep inline emphasis and links contiguous. Do not concatenate
      // separate paragraphs, table cells, list items or explicit breaks.
      if(block.closest(excluded))continue;
      if(!term.test(block.textContent??''))continue;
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
        nodes.push({node,offset:text.length});
        text+=node.data;
      }
      let nodeIndex=0;
      for(const matched of text.matchAll(new RegExp(term.source,'giu'))){
        const range=new Range(),end=matched.index+matched[0].length;
        while(nodeIndex+1<nodes.length&&nodes[nodeIndex+1].offset<=matched.index)nodeIndex++;
        for(let j=nodeIndex;j<nodes.length;j++){
          const {node,offset}=nodes[j];
          if(j===nodeIndex)range.setStart(node,matched.index-offset);
          if(end<=offset+node.length){range.setEnd(node,end-offset);break}
        }
        if(!range.collapsed)ranges.push(range);
      }
    }
    return ranges;
  }
  type Occurrence={id:string;part:'question'|'answer';at:number;range?:Range};
  let foundHits:Occurrence[]=[],atMatch=-1,findTimer=0;
  function markAnswers(){
    CSS.highlights?.delete('turndeck-passage');
    CSS.highlights?.delete('turndeck-results');
    const current=foundHits[atMatch];
    const answer=rows.get(selected);
    const visibleRanges=foundHits.filter(m=>m.range&&answer&&
      turns[rows.get(m.id)?.index??-1]?.answers===turns[answer.index]?.answers);
    if(typeof Highlight!=='undefined'&&visibleRanges.length){
      const results=new Highlight();
      for(const m of visibleRanges)results.add(m.range!);
      CSS.highlights?.set('turndeck-results',results);
      if(current?.range&&visibleRanges.includes(current))
        CSS.highlights?.set('turndeck-passage',new Highlight(current.range));
    }
    const last=$('mark.current',nav);
    last?.classList.remove('current');
    if(current?.part==='question'){
      const heading=rows.get(current.id)?.heading;
      if(heading)$('mark[data-at="'+current.at+'"]',heading)?.classList.add('current');
    }
    if(foundHits.length){
      ordinal.textContent=(atMatch<0?'–':String(atMatch+1))+' / '+foundHits.length;
      mountPassages();
    }else passages.remove();
  }
  function updateSearch(reset=false){
    clearTimeout(findTimer);findTimer=0;
    const term=searchTerm(),previous=reset?undefined:foundHits[atMatch];
    foundHits=[];atMatch=-1;
    const seen=new Set<El[]>();
    for(const turn of turns){
      const item=rows.get(turn.id);
      if(!item)continue;
      const hits:Span[]=[];
      const before=foundHits.length;
      if(term){
        for(const m of turn.question.matchAll(new RegExp(term.source,'giu'))){
          foundHits.push({id:turn.id,part:'question',at:hits.length});
          hits.push([m.index,m.index+m[0].length]);
        }
        if(!seen.has(turn.answers)){
          seen.add(turn.answers);
          findPassages(turn,term).forEach((range,at)=>foundHits.push({id:turn.id,part:'answer',at,range}));
        }
      }
      item.row.classList.toggle('matched',before<foundHits.length);
      if(hits.length||item.hits.length){item.hits=hits;paintMatch(item)}
    }
    if(previous)atMatch=foundHits.findIndex(m=>m.id===previous.id&&m.part===previous.part&&m.at===previous.at);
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
      deferDistantCards();
    }
    search.hidden=false;query.focus();query.select();
  });
  const collapse=action('collapse-action',['收起问题栏','Hide questions'],openPath,()=>setPanel(false));
  const source=button(['查看原问题','View original question'],'M13 5h6v6M19 5 10 14M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4',()=>{
    const turn=turns.find(t=>t.id===selected);
    if(turn&&source.parentElement===rows.get(selected)?.card)revealNative(turn.user);
  });
  source.classList.add('source-action');
  function revealNative(target:El){
    if(!active||!target.isConnected||key!==route()||account!==identity(key))return;
    closeReader(false);
    target.scrollIntoView({block:'center',behavior:'instant'});
  }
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
  const pick=button(['选择问题','Choose a question'],'M8 6h13M8 12h13M8 18h13M3 6h.3M3 12h.3M3 18h.3',()=>setPanel(true));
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
  const audioControl=(b:El)=>b.matches('[data-dictation-button],[data-composer-voice-start],[data-composer-dictation],[data-start-dictation],[data-submit-dictation],[data-cancel-dictation],[data-send-dictation],[data-recording="true"]')||
    /voice|dictat|microphone|record|audio|语音|語音|听写|聽寫|麦克风|麥克風|录音|錄音/i
      .test([b.ariaLabel,b.title,b.innerText,b.dataset.testid].join(' '));
  const otherAction=(b:HTMLButtonElement)=>audioControl(b)||/stop|停止|中止/i
    .test([b.ariaLabel,b.title,b.innerText,b.dataset.testid].join(' '));
  // A stable test id alone is not an authorization to click. A second
  // live target, a conflicting label or a foreign form cancels the handoff.
  function nativeSubmit(e:El) {
    const owner=form(e);
    const buttons=all('button[data-testid="send-button"],button[data-composer-submit],button[data-composer-primary-action],button#composer-submit-button',owner)
      .filter((b):b is HTMLButtonElement=>b instanceof HTMLButtonElement&&visible(b)&&
        !b.closest('[inert],[hidden],[aria-hidden=true]')&&getComputedStyle(b).visibility==='visible'&&!otherAction(b));
    if(buttons.length!==1)return null;
    const b=buttons[0];
    if(b.form!==(owner instanceof HTMLFormElement?owner:null)||b.type==='reset'||b.hasAttribute('formaction'))return null;
    const label=(b.ariaLabel||b.innerText||b.title||'').trim();
    const declared=b.dataset.sendLabel?.trim();
    if(declared&&label!==declared)return null;
    return /^(?:send(?: message| prompt)?|发送(?:消息|提示|提示词)?|傳送(?:訊息|提示)?|送出(?:訊息|提示)?)$/i.test(label)||
      !!declared&&label===declared ? b : null;
  }
  const isStop = (b:El) => !audioControl(b)&&(b.dataset.testid === 'stop-button' || b.hasAttribute('data-stop-generating')
    || /^(stop|停止|中止)/i.test(b.ariaLabel || '') || (b.hasAttribute('data-stop-label') && b.ariaLabel===b.getAttribute('data-stop-label')));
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
  // The signed-in shell can deliver a file without a text bubble. Its
  // actionable preview belongs to an accepted user prompt, never a reply.
  const receivedFile='[data-accepted-prompt-id] button[aria-label][aria-busy="false"]';
  function shellPrompt(el:El){
    const bubble=$('[data-user-message-bubble]',el);
    if(bubble)return bubble;
    if(!$('[data-conversation-role="user"]',el))return null;
    const file=$(receivedFile,el);
    return file?.ariaLabel&&file.parentElement?.textContent?.includes(file.ariaLabel)?
      file.closest<El>('[data-accepted-prompt-id]'):null;
  }
  const textOf = (el:El) => {
    if(el.matches('[data-accepted-prompt-id]')){
      const names=all(receivedFile,el).map(b=>b.ariaLabel).filter(Boolean);
      if(names.length)return names.join(' · ');
    }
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
      if(TurndeckPage.notice(el))continue; // Keep independent site notices visible in place.
      let msg = $('[data-message-author-role]',el);
      if(msg?.closest(inactive)) {
        msg=all('[data-message-author-role]',el).find(node=>!node.closest(inactive))||null;
        if(!msg)continue;
      }
      // New app-shell markup groups multiple transcript items inside a
      // virtualized turn. File-only prompts have no text bubble.
      const shell=el.hasAttribute('data-transcript-key');
      const user=shell?shellPrompt(el):null;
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
        // The shell reuses transcript keys, even across distinct file-only
        // prompts. The accepted prompt identity survives that reuse.
        const id = el.dataset.turnId || (shell?promptId:el.dataset.transcriptKey) || promptId || el.id || el.dataset.testid;
        if(!id||ids.has(id)) return [];
        ids.add(id);
        current = {user:el, question:textOf(user||msg||el), id, answers:[], promptId};
        turns.push(current);
      } else if(current && (role==='assistant'||role==='tool'||role==='reasoning'||role==='analysis')){
        if(msg?.dataset.messageAuthorRole==='user')return [];
        current.answers.push(el);
        if(role==='assistant'){
          current.replyId=msg?.dataset.messageId || el.dataset.messageId || el.dataset.turnId ||
            (shell?current.id+'/' + ($('[data-dil-message-id]',el)?.dataset.dilMessageId||el.dataset.transcriptKey):undefined);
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
      if(turn.shared)continue;
      const links=turn.answers.flatMap(el=>el.hasAttribute('data-response-for')?
        [new Set(el.dataset.responseFor!.trim().split(/\s+/))]:[]);
      if(!links.length)continue;
      const refs=links[0],peers=turns.filter(x=>x.promptId&&refs.has(x.promptId));
      if(!turn.replyId||!peers.includes(turn)||peers.at(-1)!==turn||peers.length!==refs.size||
         new Set(peers.map(x=>x.promptId)).size!==refs.size||
         links.some(link=>link.size!==refs.size||peers.some(x=>!link.has(x.promptId!)))||
         peers.some(x=>x!==turn&&x.answers.length)){
        turn.ambiguous=true;continue;
      }
      if(peers.length<2)continue;
      for(const peer of peers){
        peer.shared=peers;peer.answers=turn.answers;peer.assistant=turn.assistant;
        peer.segments=turn.segments;peer.replyId=turn.replyId;
      }
    }
    if(current)current.response=responseOf(current);
    return turns;
  }
  const reading=(turn?:Turn)=>!!turn&&(turn.id===selected||!!turn.shared?.some(x=>x.id===selected));
  function rememberFor(turn:Turn,place:Place){
    for(const peer of turn.shared??[turn])positions.set(peer.id,place);
  }
  const matches=(turn:Turn,b:Bookmark)=>b[1]===version(turn)&&
    (b[0]===turn.promptId||!!turn.shared?.some(x=>x.promptId===b[0]));
  // SPA navigation can update the URL, transcript and composer in different
  // frames. Keep the last coherent binding until the page catches up. Elapsed
  // time, a rerender or an unrelated mutation are not evidence of a new chat.
  type Binding=TurndeckPage.Binding;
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
    let first=$(selector,root);
    if(first&&(TurndeckPage.notice(first)||first.closest(inactive)))
      first=all(selector,root).find(n=>!n.parentElement?.closest(selector)&&!n.closest(inactive)&&!TurndeckPage.notice(n))??null;
    if(!first)return false;
    const msg=$('[data-message-author-role="user"]',first)||first;
    const prompt=msg.dataset.messageId||first.dataset.messageId||first.dataset.turnId||first.dataset.transcriptKey||first.id;
    const text=textOf(msg);
    if(!TurndeckPage.coherent(binding,path,ownerKey,declared??null,first,prompt,text))return false;
    if(commit)binding={path,prompt,text,owner:ownerKey,first:new WeakRef(first)};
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
      tag(el,'answer',false);tag(el,'shared',false);tag(el,'hidden',false);tagged.delete(el);
    }
    const previous=new Map(turns.map(turn=>[turn.id,turn]));
    let reset=false;
    for(const turn of next){
      const prior=previous.get(turn.id);
      if(!prior)continue;
      const edited=turn.question!==prior.question || (turn.promptId && prior.promptId && turn.promptId!==prior.promptId);
      if(edited || turn.replyId!==prior.replyId&&(!!prior.replyId||!!prior.shared||!!turn.shared)){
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
    for(const turn of next)if(turn.shared?.at(-1)===turn){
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
  type InnerOffset=[number,number,number,number];
  type Place = {inner?:InnerOffset[];y:number; left:number; anchor?:{node:Text; index:number; dy:number}};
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
  const live = new AbortController();
  const listen = {signal:live.signal};
  // Save offsets and message identities only. The text node is reconstructed
  // from its ordinal in the original answer, never from stored reply text.
  type Bookmark=[string,string,number,number,number,number,InnerOffset[]?];
  let bookmarks:Bookmark[]=[],placeTimer=0;
  type RecoveryContext=Policy&{slot:string;places?:Bookmark[]};
  type StoredDrafts={epoch?:string;ids?:string[];items?:unknown;expires?:number[];pending?:number[];receipts?:number[];quotes?:number[];sources?:(QuoteSource|null)[];files?:number[]};
  let draftSlot='',recoveryEpoch='',persistDrafts=true,switching=false;
  let lateContext:Promise<void>|undefined;
  const detachedGroups=new Map<string,Draft[]>();
  function recoveryId(){return {scope,key,slot:draftSlot,epoch:recoveryEpoch}}
  function useContext(data:RecoveryContext){
    if(recoveryEpoch!==data.epoch){
      parked.clear();
      // Never let a pre-clear in-memory cache repopulate the new storage.
      known.clear();draftIds.clear();originalRows.clear();deadlines.clear();quotedRows.clear();sourceRows.clear();fileRows.clear();detachedGroups.clear();pendingRows.clear();
    }
    draftSlot=data.slot;recoveryEpoch=data.epoch;persistDrafts=data.enabled;
    if(data.places)bookmarks=data.places;
  }
  async function offerGroups(){
    if(!writerAudience||writerAudience!==audience())return;
    for(const button of all('.recover-group',choices))button.remove();
    if(!scope||!draftSlot||privateTab||switching||pending||voice||unreadable.has(key))return;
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
  function bookmarkPlace(turn:Turn,b:Bookmark):Place{
    const place:Place={y:b[2],left:b[3],inner:b[6]};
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
    // A provisional selection must not replace a saved line with zero.
    if(!place&&bookmarks.some(b=>matches(turn,b)))return;
    let offset=-1;
    if(a&&turn.assistant?.contains(a.node)){
      const walker=document.createTreeWalker(turn.assistant,NodeFilter.SHOW_TEXT);
      offset=a.index;let node;
      while((node=walker.nextNode())&&node!==a.node)offset+=(node as Text).length;
    }
    const record:Bookmark=[turn.promptId,version(turn),place?.y||0,place?.left||0,offset,a?.dy??0];
    if(place?.inner?.length)record.push(place.inner);
    bookmarks=[record,...bookmarks.filter(b=>(b[2]||b[3]||b[6])&&!matches(turn,b)).slice(0,24)];
    try{runtime.sendMessage({op:'place',...recoveryId(),at:lastReadAt,place:record,peers:turn.shared?.map(x=>x.promptId)}).catch(()=>{})}catch{}
  }
  let lastReadAt=0;
  function saveLater(){
    if(!scope)return;
    lastReadAt=performance.timeOrigin+performance.now();
    clearTimeout(placeTimer);placeTimer=window.setTimeout(storePlace,220);
  }
  // The trailing timer can be throttled or the renderer can exit before it
  // fires. Commit a settled reading gesture once, never every scroll tick.
  function finishReading(){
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
    if(following&&active&&busy&&scroller&&reading(turns.at(-1))){
      scroller.scrollTop=scroller.scrollHeight;rememberPosition();return true;
    }
    return false;
  }
  function rememberPosition(){
    // Detached / emptied scroll hosts report zero during a site remount.
    if(!main?.isConnected||!scroller?.isConnected||!selected||!active)return;
    const selectedTurn=turns[rows.get(selected)?.index??-1];
    if(selectedTurn?.id===selected&&!selectedTurn.user.isConnected)return;
    trackEnd();
    const saved=positions.get(selected);
    if(scroller.scrollTop===appliedScroll&&(saved?.left??0)===scroller.scrollLeft)return;
    if(clampedByLayout(scroller)&&positions.get(selected)?.anchor?.node.isConnected){
      restorePosition();return;
    }
    const y=scroller.scrollTop, box=scroller.getBoundingClientRect();
    const place:Place={y,left:scroller.scrollLeft,inner:saved?.inner};
    if(y>0)place.anchor=textAnchor(box,node=>!!node.parentElement?.closest('[data-td-answer]'));
    const current=turns[rows.get(selected)?.index??-1];
    if(current?.id===selected)rememberFor(current,place);
    saveLater();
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
  // Offsets only, scoped to the matching question and answer version.
  const codeBlocks=(turn:Turn)=>turn.answers.flatMap(answer=>all('pre',answer));
  document.addEventListener('scroll',event=>{
    const el=event.target;
    if(!active||!(el instanceof HTMLPreElement)||!el.closest('[data-td-answer]')||!scroller)return;
    const turn=turns[rows.get(selected)?.index??-1];
    if(!turn||turn.id!==selected||!turn.replyId)return;
    const index=codeBlocks(turn).indexOf(el);
    if(index<0)return;
    const place:Place=positions.get(selected)??{y:scroller.scrollTop,left:scroller.scrollLeft};
    const old=place.inner?.find(v=>v[0]===index);
    if((old?.[2]??0)===el.scrollLeft&&(old?.[3]??0)===el.scrollTop)return;
    place.inner=(place.inner??[]).filter(v=>v[0]!==index).slice(0,15);
    if(el.scrollLeft||el.scrollTop)place.inner.unshift([index,el.textContent?.length??0,el.scrollLeft,el.scrollTop]);
    rememberFor(turn,place);saveLater();
  },{...listen,capture:true,passive:true});
  function restorePosition(){
    if(!scroller||!selected)return;
    if(!positions.has(selected)&&bookmarks.length){
      const turn=turns[rows.get(selected)?.index??-1];
      const point=turn&&bookmarks.find(b=>matches(turn,b));
      if(point&&turn.id===selected)rememberFor(turn,bookmarkPlace(turn,point));
    }
    const place=positions.get(selected);
    if(place?.inner?.length){
      const turn=turns[rows.get(selected)?.index??-1];
      if(turn?.id===selected){
        const blocks=codeBlocks(turn);
        for(const [index,length,x,y] of place.inner){
          const block=blocks[index];
          if(!block||block.textContent?.length!==length)continue;
          block.scrollLeft=x;block.scrollTop=y;
        }
      }
    }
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
    if(scope&&draftSlot&&writerAudience&&!privateTab&&persistDrafts){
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
    if(held&&held.scope===scope&&held.epoch===recoveryEpoch&&held.audience===writerAudience&&persistDrafts){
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
    if(scope&&!privateTab&&(!draftSlot||!persistDrafts)&&!d.pageOnly){
      d.pageOnly=true;
      describeRetention(d.input,true);
    }
    if(d.pageOnly)showStorage(d);
  }
  // Deletion needs both a trusted confirmation and a subsequent site receipt
  // naming the same conversation. A redirect, timeout or missing item is never proof.
  document.addEventListener('click',event=>{
    if(!event.isTrusted||!scope||!draftSlot||!runtime||privateTab||!account||identity(key)!==account||
       key!==route()||!(event.target instanceof Element))return;
    const confirm=event.target.closest('[data-testid="delete-conversation-confirm-button"]');
    const dialog=confirm?.closest('[role="dialog"],[role="alertdialog"],dialog');
    if(!dialog||dialog.closest('main [data-message-author-role]'))return;
    const id=key.slice(3);
    if(dialog.getAttribute('data-conversation-id')!==id)return;
    const request={...recoveryId(),op:'erase-conversation',confirmed:id},owner=account;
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
  const retentionChanged:PolicyListener=(msg,sender)=>{
    if(disposed||sender.tab||sender.id!==extensionId||msg?.op!=='retention')return;
    if(msg.erased){
      for(const [id,item] of parked)if(item.scope===msg.erased)parked.delete(id);
      for(const id of detachedGroups.keys())if(id.startsWith('draft.'+msg.erased+'.'))detachedGroups.delete(id);
      if(scope!==msg.erased)return;
      for(const map of [known,draftIds,originalRows,deadlines,quotedRows,sourceRows,fileRows,pendingRows])map.delete(key);
      privateEditors.delete(privateKey());forgetRemoval();readEpoch++;sendAttempt++;
      closeReader(false);drafts=[];group.replaceChildren();draftSlot='';bookmarks=[];pending=null;receipt=null;
      scope=undefined;writerAudience='';return;
    }
    if(msg.prior!==recoveryEpoch)return;
    if(msg.clear){
      parked.clear();detachedGroups.clear();privateEditors.clear();known.clear();
      for(const d of drafts){d.pageOnly=true;showStorage(d)}
      return;
    }
    parked.clear();recoveryEpoch=msg.epoch;persistDrafts=msg.enabled;
    for(const d of drafts)describeRetention(d.input,d.pageOnly);
  };
  runtime?.onMessage?.addListener(retentionChanged);
  live.signal.addEventListener('abort',()=>runtime?.onMessage?.removeListener(retentionChanged));
  function save() {
    if (!key||key!==route()||identity(key)!==account) return;
    // Do not send writes with a guessed storage policy or an old lease.
    if(scope&&!privateTab&&!draftSlot)return;
    // All indices are relative to this projection, including receipts,
    // quote sources and attachment flags. A later edit cannot declassify a draft.
    const retained=drafts.filter(d=>!d.pageOnly);
    const items=retained.map(d=>d.input.value);
    const expires=retained.map(d=>d.expires);deadlines.set(key,expires);
    const quotes=retained.flatMap((d,i)=>d.quote!==undefined?[i]:[]);
    // One index per file. Keep counts across repeated reloads without saving
    // filenames, types, upload identifiers or file contents. v3 wrote one index per row.
    const files=retained.flatMap((d,i)=>Array<number>((d.files?.length??0)+(d.filesMissing??0)).fill(i));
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
          if(!draftSlot)throw Error();
        }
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
    const row=d.input.getBoundingClientRect(),area=group.getBoundingClientRect(),frame=write.getBoundingClientRect();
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
  group.addEventListener('click',event=>{
    if(event.target===group)parkDraftFocus();
  });
  function guardDraftViewport(){
    if(port)unpinMic();
    group.classList.toggle('scrolled',group.scrollTop>1);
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
    if(savingOff())markEdit(draft);
    if(!removed.length)forgetRemoval();else describeUndo();
    updateControls();size(input);focusDraft(draft);
    input.setSelectionRange(item.start,item.end,item.direction);
    input.scrollTop=item.top;input.scrollLeft=item.left;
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
  type PasteFiles={added:File[];missing:number;restored:number};
  const pasteEdits=new WeakMap<HTMLTextAreaElement,PasteFiles>();
  type DraftEdit={paste?:PasteFiles;value:string;start:number;end:number;direction:'forward'|'backward'|'none'};
  const historyFor=new WeakMap<HTMLTextAreaElement,(redo:boolean)=>void>();
  function bindHistory(d:Draft){
    const field=d.input;
    const back:DraftEdit[]=[],forward:DraftEdit[]=[];
    const snapshot=():DraftEdit=>({value:field.value,start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection});
    let prior=snapshot(),before:DraftEdit|undefined,composing=false,replaying=false,kind='',time=0;
    const reset=()=>{kind='';before=undefined};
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
      before=undefined;prior=next;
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
      if(!composing&&!replaying)record(before??prior,(event as InputEvent).inputType||'');
    });
    field.addEventListener('blur',()=>{endComposition();reset()});
    historyFor.set(field,redo=>{
      if(field.readOnly||composing||!visible(field))return;
      if(prior.value!==field.value){back.length=forward.length=0;prior=snapshot();reset();return}
      const state=(redo?forward:back).pop();
      if(!state)return;
      (redo?back:forward).push({...snapshot(),paste:state.paste});reset();
      if(state.paste){
        const {added,missing,restored}=state.paste;
        const files=d.files??[];
        const next=redo?[...files,...added]:files.filter(f=>!added.includes(f));
        const left=(d.filesMissing??0)===(redo?missing:restored)?(redo?restored:missing):d.filesMissing;
        showFiles(d,next.length?next:undefined,left);
        if(stagedUpload?.draft===d){stagedUpload=undefined;uploadOwner=undefined}
      }
      field.value=state.value;field.setSelectionRange(state.start,state.end,state.direction);
      prior=snapshot();replaying=true;
      try{field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:redo?'historyRedo':'historyUndo'}))}
      finally{replaying=false}
      revealCaret(field);
    });
    return ()=>composing;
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
  function makeDraft(value='',focus=false,restored=false) {
    if(port)unpinMic();
    const row=create('div','draft');
    const input=create('textarea');
    input.dir='auto';
    const temporary=account.startsWith('temporary:')||!restored&&savingOff();
    describeRetention(input,temporary);
    input.rows=1;
    input.placeholder=t('继续提问…','Ask a follow-up…');
    input.value=value;

    const send=button(['发送到当前对话','Send to the current conversation'],'M12 20V4 M5 11l7-7 7 7',event=>{if(event.isTrusted)void submit(draft)});
    send.dataset.tdSend=''; send.classList.add('send');
    const draft:Draft={row,input,send,storageId:crypto.randomUUID(),pageOnly:temporary,order:draftOrder++,expires:Date.now()+7*86400000};
    const composing=bindHistory(draft);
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
    row.append(input,tools);
    group.append(row);
    drafts.push(draft);
    input.addEventListener('focus',()=>{editing=draft});
    input.addEventListener('input',()=>{
      if(!drafts.includes(draft)||disposed||key!==route())return;
      markEdit(draft);
      if(receipt?.draft===draft)receipt=null;

      // An edit may be undone or pasted back. Only hide the old retry action.
      dismissReview();
      updateControls();size(input);save();
      if(shadow.activeElement===input && row.getBoundingClientRect().bottom>group.getBoundingClientRect().bottom)
        group.scrollTop+=row.getBoundingClientRect().bottom-group.getBoundingClientRect().bottom;
    });
    input.addEventListener('keydown',e=>{
      // Some IMEs drop the flag on the final key before compositionend.
      // Keep native candidate handling intact. Never infer a timeout.
      if(composing()&&(e.key==='Enter'||e.key==='Escape')){
        e.stopPropagation();
        if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229)e.preventDefault();
        return;
      }
      // Put new typing in its own editor before the native key's default action.
      if(e.isTrusted&&draft===pending&&continueFrom===draft&&drafts.length===1&&
         !e.metaKey&&!e.ctrlKey&&!e.altKey&&(e.key.length===1||e.key==='Process'||e.keyCode===229)){
        continueFrom=undefined;makeDraft('',true);return;
      }
      if(e.key==='Enter')e.stopPropagation();
      if(e.isTrusted && e.key==='Enter' && !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && !e.isComposing && e.keyCode!==229) {
        e.preventDefault();
        if(!e.repeat && !send.disabled) void submit(draft);
      }
    });
    updateControls();size(input);if(!restored)syncMics();
    if(focus){focusDraft(draft);save()}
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
  const configSelector='button[data-composer-navigation-target="reasoning"],button[data-octane-web-search-toggle],button[data-octane-web-search-pill]:not([data-octane-web-search-placeholder]),button[data-testid="model-switcher-dropdown-button"],button[data-model-selector],button[data-reasoning-selector],button[data-tool-mode],button[aria-label="选择 ChatGPT 模型"],button[aria-label="Choose ChatGPT model"]';
  function configControls(){
    const e=editor();
    if(!e)return [];
    const owner=form(e);
    // The native search switch lives inside a closed tools menu. Only use
    // its unique, explicitly stateful toggle, never a hidden action or clone.
    const switches=all('button[type=button][data-octane-web-search-toggle]:is([aria-pressed=true],[aria-pressed=false])',owner);
    const toggle=switches.length===1&&all('[data-octane-native-image-menu-trigger]',owner).some(visible)?switches[0]:null;
    const candidates=all(configSelector,owner);
    for(const header of document.querySelectorAll('header')){
      if(header.closest(selector)||owner.contains(header)||header.parentElement?.closest('header'))continue;
      for(const b of all(configSelector,header))if(!owner.contains(b))candidates.push(b);
    }
    if(candidates.length>1)candidates.sort((a,b)=>a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
    return candidates.filter((b):b is HTMLButtonElement=>b instanceof HTMLButtonElement&&
      !b.closest('[data-app-shell-active-page="false"],#ds-sidebar')&&!b.closest(selector)&&
      (b===toggle||visible(b)&&!(toggle&&b.hasAttribute('data-octane-web-search-pill')))&&
      (owner.contains(b)||!!b.closest('header')));
  }
  const configName=(b:HTMLButtonElement)=>b.innerText.trim()||b.dataset.modelSelector||
    b.dataset.reasoningSelector||b.dataset.toolMode||b.ariaLabel||b.title||b.textContent?.trim()||'';
  const configState=()=>JSON.stringify(configControls().map(b=>[configName(b),b.dataset.modelSelector,
    b.dataset.reasoningSelector,b.dataset.selectedReasoningEffort,b.dataset.toolMode,b.getAttribute('aria-pressed')]));
  const openingSettings=new WeakSet<El>();
  function pinSetting(target:El,control:El){
    // An ancestor with a transform establishes a fixed-position origin.
    // Correct the measured offset, including the hidden composer's inset.
    const anchor=control.getBoundingClientRect();
    target.setAttribute('data-td-anchor','');
    target.style.setProperty('--td-x','0px');target.style.setProperty('--td-y','0px');
    const origin=target.getBoundingClientRect();
    target.style.setProperty('--td-x',anchor.left-origin.left+'px');
    target.style.setProperty('--td-y',anchor.top-origin.top+'px');
    openingSettings.add(target);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      openingSettings.delete(target);
      if(!target.matches('[aria-expanded=true],[data-state=open]'))unpin(target);
    }));
  }
  function unpin(target:El){
    target.removeAttribute('data-td-anchor');
    target.style.removeProperty('--td-x');target.style.removeProperty('--td-y');
  }
  // A visible setting can be read-only, or a control can be repurposed
  // between rendering the mirror and a click. Never use it as a submit.
  const canOpenSetting=(b:HTMLButtonElement)=>b.type==='button'&&
    b.matches('[aria-haspopup]:not([aria-haspopup="false"]),[data-octane-web-search-toggle],[data-octane-web-search-pill]')&&
    !b.matches('[data-octane-composer-auth-tool],:disabled,[aria-disabled="true"],[aria-busy="true"],[data-loading="true"],[aria-expanded="true"],[data-composer-primary-action],[data-composer-submit],[data-testid="send-button"]')&&
    !otherAction(b)&&!isStop(b);
  function syncConfig(){
    if(deliveryReview&&deliveryReview.configuration!==configState())dismissReview();
    for(const target of all('[data-td-anchor]:not([aria-expanded=true]):not([data-state=open])')){
      if(!openingSettings.has(target))unpin(target);
    }
    const controls=configControls().filter(configName);
    const e=editor();
    nativeTools.hidden=!nativeOpen&&(!e||!contextButton(e));
    nativeTools.disabled=!!pending||!!voice;
    nativeTools.setAttribute('aria-expanded',String(nativeOpen));
    nativeTools.setAttribute('aria-pressed',String(nativeOpen));
    const toolsLabel=nativeOpen?t('收起原输入框','Hide original'):t('原生工具','Native tools');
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
      control.toggleAttribute('data-unavailable',!canOpenSetting(target));
      control.disabled=!!pending||control.hasAttribute('data-unavailable');
      const pressed=target.getAttribute('aria-pressed');
      if(pressed===null)control.removeAttribute('aria-pressed');else control.setAttribute('aria-pressed',pressed);
      control.title=name+t(' · 所有草稿共用',' · Shared by all drafts');
      control.onclick=event=>{
        if(!event.isTrusted||key!==route()||pending||!configControls().includes(target)||configName(target)!==name)return;
        if(canOpenSetting(target)){
          // Position the native menu's anchor at its visible counterpart.
          // Leave the site's editor mounted and its tab order untouched.
          if(composer?.contains(target)&&control&&target.hasAttribute('aria-haspopup'))pinSetting(target,control);
          target.click();syncConfig();
        }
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
  // The site can take over the whole viewport for navigation. Never
  // dismiss it or put a floating entry above its focus boundary.
  function navigationActive(m=conversation(),e=editor()){
    if(m?.closest('[inert]')||e?.closest('[inert]'))return true;
    const dialog=currentElement('#ds-sidebar[aria-modal=true][role=dialog]');
    if(!dialog||dialog.closest(inactive)||getComputedStyle(dialog).visibility!=='visible')return false;
    const rect=dialog.getBoundingClientRect();
    return rect.width>0&&rect.height>0&&rect.right>0&&rect.left<innerWidth&&rect.bottom>0&&rect.top<innerHeight;
  }
  const configPending=()=>navigationActive()||nativeMenu()||configControls().some(b=>b.matches('[aria-expanded=true],[aria-busy="true"],[data-loading="true"]'))||!!nativeNotice(needs);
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

  }
  let continueFrom:Draft|undefined;
  let composerBlocked=false,uploadOwner:Draft|undefined;
  function leaveDraft(event:Event){
    if(continueFrom&&event.isTrusted&&!event.composedPath().includes(continueFrom.row))continueFrom=undefined;
  }
  for(const type of ['pointerdown','wheel','touchstart'])document.addEventListener(type,leaveDraft,{...listen,capture:true,passive:true});
  function updateControls() {
    const locked=busy||!!pending||waitingForAnswer;
    const message=cancelText?t('等待发送按钮','Waiting for Send'):abortUpload?t('附件上传中','Uploading files'):busy ? t('正在回答，可继续写','Generating · Keep writing')
      : waitingForAnswer ? waitingLabel() : t('正在确认发送…','Confirming send…');
    if(locked&&note.textContent!==message)note.textContent=message;
    // Hide the original only after an exact echo. Keep it for recovery
    // while a response is pending, with a separate writable continuation.
    const echoed=receipt?.echo&&pending===receipt.draft?pending:null;
    if(echoed&&drafts.length===1&&receipt?.echo?.question===receipt?.text){
      makeDraft();return;
    }
    const available=drafts.filter(d=>d!==echoed);
    const transfer=echoed&&continueFrom===echoed&&
      (echoed.input===shadow.activeElement||echoed.send===shadow.activeElement)&&draftInView(echoed);
    if(echoed)continueFrom=undefined;
    drafts.forEach(({input,row,send},i)=>{
      const singleBlank=available.length===1&&!input.value&&drafts[i].quote===undefined&&!hasFiles(drafts[i]);
      for(const b of row.querySelectorAll<HTMLButtonElement>('.quote button,.quote-choice button,.attach,.draft-file button'))
        b.disabled=voice?.d.input===input||pending?.input===input||row.hasAttribute('data-original');
      const wasHidden=row.hidden;
      row.hidden=drafts[i]===echoed;
      input.setAttribute('aria-label',drafts[i].originalOnly?t('已送达的原文，只读','Delivered original, read only'):t('问题草稿 ','Draft ')+(i+1));
      input.readOnly=voice?.d.input===input||pending?.input===input||row.hasAttribute('data-original');
      send.disabled=locked||nativeOpen||!!voice||input.readOnly||!composer||composerBlocked&&uploadOwner!==drafts[i]||(!input.value.trim()&&!hasFiles(drafts[i]))||!!drafts[i].filesMissing||!!$('.quote-choice',row);
      const remove=$<HTMLButtonElement>('.remove',row)!;
      remove.hidden=singleBlank;
      remove.disabled=voice?.d.input===input||pending?.input===input;
      if(wasHidden&&!row.hidden)size(input);
    });
    if(port&&(pending||!port.slot.isConnected))unpinMic();
    if(actions.parentElement!==dock)dock.append(actions);
    add.hidden=!!available.length&&!available.some(d=>d.input.value.trim()||d.quote!==undefined||hasFiles(d)||needsReview(d));
    if(transfer)settleFocus();
    if(locked && !note.isConnected) dock.append(note);
    if(locked && stopButton()){if(!stop.parentElement)dock.append(stop);placeNeed()}else stop.remove();
    if(!locked)note.remove();
    if(!pending||!abortUpload&&!cancelText)cancelUpload.remove();
    nativeTools.disabled=!!pending||!!voice;
    if(active)for(const control of config.children)(control as HTMLButtonElement).disabled=!!pending||control.hasAttribute('data-unavailable');
  }

  // Persist only the selected excerpt with its source identity and offset.
  // Never replay stored text into the composer in place of a live selection.
  type QuoteSource={text:string;prompt:string;reply:string;part:number;start:number;partId?:string;width?:number};
  type Quote={text:string;raw:string;attached?:El;range:Range;answer:El;source:QuoteSource};
  function restoreQuote(d:Draft,source?:QuoteSource|null){
    d.source=source??undefined;
    showQuote(d,null);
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
    const turn=turns.find(t=>t.id===selected);
    const answer=turn?.answers.find(el=>el.contains(range.commonAncestorContainer));
    if(answer&&text.trim()&&turn){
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
  let pressedQuote:Quote|undefined,pressedRepair:Draft|undefined;
  document.addEventListener('pointerdown',event=>{
    if(active&&!event.composedPath().includes(host))rememberCaret();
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
    event.preventDefault();event.stopImmediatePropagation();
    if(!quote||!d||!e||!boundComposer(e)){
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
        if(!chip.isConnected||!editable(d)||!draftInView(d)||d.files!==files)return;
        const next=files?.filter((_,i)=>i!==index);
        const lost=file?missing:0;
        showFiles(d,next?.length?next:lost?null:undefined,lost);
        materialChanged(d);
      });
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
  const photoSet=(files:File[])=>files.every(f=>f.type.startsWith('image/'));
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
      // Restored slots are counts, not original file identities. If two
      // selections cannot be distinguished, keep the unfilled reminder
      // until the user chooses a replacement or explicitly dismisses it.
      let credited=files.length;
      if(d.filesMissing){
        const seen=new Set<string>();
        credited=0;
        for(const [i,file] of next.entries()){
          const meta=JSON.stringify([file.name,file.type,file.size,file.lastModified]);
          if(i>=(d.files?.length??0)&&!seen.has(meta))credited++;
          seen.add(meta);
        }
      }
      const incomplete=Math.max(0,(d.filesMissing??0)-credited,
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
  const {desktopFile,desktopPreview,fileSelector,uploadStatus,removalLabel}=TurndeckPage;
  function fileFields(owner:Element){
    const fields=owner instanceof HTMLFormElement?owner.elements:owner.querySelectorAll('input');
    return [...fields].filter((f):f is HTMLInputElement=>f instanceof HTMLInputElement&&f.type==='file');
  }
  function fileChips(e:El){
    return all(fileSelector,materialRoot(e)).filter(p=>!p.closest(quoteMarker)&&!p.parentElement?.closest(fileSelector));
  }
  const hasAttachments=(e:El)=>!!fileChips(e).length||fileFields(form(e)).some(f=>f.files?.length);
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
  type FileCheck={(): 'waiting'|'ready'|'failed';names?:string[]};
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
  function upload(e:El,files:File[]):FileCheck|undefined{
    const owner=form(e),data=new DataTransfer();
    for(const file of files)data.items.add(file);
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
    if(guestPhotosOnly(e)&&(source!=='photos'||!field))return;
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
    let requireOriginals=false;
    const repeated=new Set(files.map(f=>f.name)).size!==files.length;
    let proofs:{img:HTMLImageElement;url:string}[]|undefined;
    let previewState:ReturnType<FileCheck>='waiting';
    const desktopPhoto=desktop&&source==='photos';
    const converted=(f:File)=>desktopPhoto&&/\.(?:png|jpe?g)$/i.test(f.name)?f.name.replace(/\.[^.]+$/,'.webp'):f.name;
    const sameSlot=(label:string|null,f:File)=>removalLabel(label,f.name)||removalLabel(label,converted(f));
    const matchesChip=(node:El,f:File)=>fileNameMatches(node,f)||desktopPhoto&&node.matches(desktopFile)&&
      $(desktopPreview,node)?.ariaLabel===converted(f);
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
      if(selected.length&&(selected.length!==files.length||selected.some((f,i)=>f!==files[i])))return 'failed';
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
  function voiceButton(e:El,action:'start'|'cancel'|'submit'){
    const found=all(action==='start'?'button[data-start-dictation],button[data-dictation-button="idle"]':'button[data-'+action+'-dictation]',form(e)).filter(b=>visible(b)&&!b.closest(inactive));
    const b=found[0];
    if(found.length!==1||!(b instanceof HTMLButtonElement)||b.type!=='button'||
      b.matches('[data-send-dictation],[data-composer-submit],[data-testid="send-button"],[data-composer-primary-action],#composer-submit-button,[aria-disabled=true],:disabled')||
      ['start','cancel','submit'].some(a=>a!==action&&b.hasAttribute('data-'+a+'-dictation')))return;
    return b;
  }
  function unpinMic(){
    if(!port)return;
    const {target,slot}=port;port=undefined;
    target.removeEventListener('pointerleave',leaveMic);
    target.removeEventListener('blur',leaveMic);
    target.removeAttribute('popover');target.removeAttribute('data-td-mic');
    target.style.removeProperty('--td-mic-x');target.style.removeProperty('--td-mic-y');
    slot.classList.remove('native-mic');
  }
  function syncMics(){
    const e=editor(),start=e&&voiceButton(e,'start');
    const ready=e&&start&&!nativeOpen&&!voice&&!pending&&!switching&&!occupied(e)&&!nativeQuote(e);
    for(const d of drafts){
      const mic=$<HTMLButtonElement>('.mic',d.row)!;
      mic.hidden=!start||!!voice||!!d.originalOnly||needsReview(d);
      mic.disabled=!ready||d.input.readOnly;
    }
    if(port&&(port.target!==start||port.slot.disabled||port.slot.hidden||!port.slot.isConnected))unpinMic();
  }
  function micSlot(d:Draft){
    const slot=button(['开始听写','Start dictation'],'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4',
      event=>{if(event.isTrusted)pin(true)});
    slot.hidden=true;slot.classList.add('mic');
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
  // Give the website's input handlers and observers a rendering turn. A
  // throttled tab retains the original timeout. Both paths recheck the full
  // destination, text and material state before considering a native click.
  function afterNativeInput(){
    return new Promise<void>(resolve=>{
      const frame=requestAnimationFrame(()=>{clearTimeout(timer);resolve()});
      const timer=window.setTimeout(()=>{cancelAnimationFrame(frame);resolve()},45);
    });
  }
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
        if(!text.includes('\n'))return document.execCommand('insertText',false,text)&&boundComposer(e)&&sameInput(e,text);
        const escaped=text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
        if(!document.execCommand('insertHTML',false,escaped.replaceAll('\n','<br>')))return false;
      }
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
  function syncComposer(){
    const e=editor();
    syncMics();
    const held=!!(e&&composer&&!nativeOpen&&!voice&&!pending&&(occupied(e)||nativeQuote(e)||nativeMenu()));
    const upload=stagedUpload;
    const owner=held&&e&&upload?.editor===e&&upload.from===key&&upload.account===account&&
      upload.version===tailVersion(turns)&&upload.audience===writerAudience&&upload.configuration===configState()&&
      drafts.includes(upload.draft)&&upload.files===upload.draft.files&&upload.quote===upload.draft.quote&&
      !unavailable(e)&&!populated(e)&&quoteMatches(e,upload.draft)&&hasAttachments(e)&&upload.check()!=='failed'?
      upload.draft:undefined;
    if(composerBlocked!==held||uploadOwner!==owner){
      composerBlocked=held;uploadOwner=owner;updateControls();
    }
    if(!e||!composer||held){
      const unavailableOnly=!e||!composer||unavailable(e)&&!populated(e)&&!nativeQuote(e)&&!hasAttachments(e);
      const message=unavailableOnly?t('原输入框暂不可用，可继续写','Composer unavailable. Keep writing.'):
        owner?
          t('发送已取消，可从原稿继续','Cancelled. Resume from the same draft.'):
        nativeQuote(e)?t('原输入框已有引用','Original composer contains a quote'):
        hasAttachments(e)?t('原输入框已有附件','Original composer contains attachments'):
        t('原输入框有未处理的内容','Original composer already in use');
      composerNote.disabled=unavailableOnly;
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
  let receipt:{draft:Draft;names?:string[];text:string;from:string;before:Stamp[];native:El;echo?:Stamp;wake?:()=>void}|null=null;
  // A text echo alone is not a receipt for mixed text and attachments.
  function filesReceived(turn:Turn,draft:Draft){
    const files=draft.files;
    if(!files?.length)return !all(receivedFile+',[data-file-name],[data-testid="file-name"],[data-composer-attachment]',turn.user)
      .some(p=>!p.closest(quoteMarker)&&!p.closest('[aria-hidden=true],[role=presentation]'));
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
        keepOriginal(draft);updateControls();save();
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
        keepOriginal(draft);updateControls();save();
      }
      return;
    }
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
  function syncAudience(){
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
      // Once a scope changes, never reattach the old private editors on
      // the strength of an attribute disappearing during a rerender.
      writerAudience='';dismissReview();clearQuoteChoice();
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
  function offerReview(d:Draft,from:string,text:string,reveal=true){
    const button=create('button','check-delivery',t('核对原对话','Check original chat'));
    button.type='button';
    const quote=d.quote, files=d.files, user=account, attempt=sendAttempt, previous=receipt;
    const loading=unreadable.has(from), revision=readEpoch;
    const token={owner:d,button,configuration:configState()};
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
  // Web Locks disappear on navigation. Keep only a session-scoped generation
  // receipt in the extension worker, never text or files. A stale idle tab
  // cannot retire it until its own transcript includes that completed turn.
  type Flight={key:string;scope:string;token:string;prompt:string};
  let held:{from:string;user:string;release:()=>void;flight?:Flight}|undefined;
  function finishFlight(flight:Flight|undefined){
    if(flight)void runtime?.sendMessage({...flight,op:'flight-end'}).catch(()=>{});
  }
  function rememberFlight(flight:Flight,tail?:Turn){
    if(!tail?.promptId||flight.prompt===tail.promptId)return;
    flight.prompt=tail.promptId;
    void runtime?.sendMessage({...flight,op:'flight-start'}).catch(()=>{});
  }
  function checkRelease(){
    if(!held)return;
    if(!disposed&&held.from===route()&&held.user===identity(held.from)&&
        (pending||streaming()||active&&waitingForAnswer))return;
    if(!disposed&&held.from===route()&&held.user===identity(held.from)&&main===conversation()&&
       (!held.flight?.prompt||turns.some(t=>t.promptId===held!.flight!.prompt&&t.response!=='waiting')))
      finishFlight(held.flight);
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
    if(!selection||!selection.isCollapsed||!e.isContentEditable)return;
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
    const text=d.input.value, e=editor(), from=key;
    if(identity(from)!==account||account==='conflict')return;
    if(nativeOpen || voice || d.originalOnly || d.input.readOnly || !validReader() || !active || !drafts.includes(d) || !draftInView(d) || (!text.trim()&&!hasFiles(d)) || pending || streaming() || waitingForAnswer || busy || from!==route())return;
    if(!navigator.onLine) {
      notify(offline);
      return;
    }
    dismissReview();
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
    const resume=stagedUpload;
    const reuse=!!e&&!!resume&&resume.editor===e&&resume.draft===d&&resume.files===files&&resume.quote===quote&&
      resume.account===user&&resume.from===from&&resume.audience===destination&&resume.version===version&&
      resume.configuration===configState()&&hasAttachments(e)&&resume.check()!=='failed';
    const blocked=(el:El)=>reuse?unavailable(el)||populated(el)||!quoteMatches(el,d)||resume.check()==='failed':
      occupied(el)||!!nativeQuote(el);
    if(!e||!boundComposer(e)||blocked(e)) {
      notify(['请查看原输入框。草稿已保留。','Check the original composer. Your draft is safe.']);
      return;
    }
    if($('.quote-choice',d.row)||d.filesMissing)return;
    const configuration=configState();
    // A disabled native button loses keyboard focus immediately in Chromium.
    // Move only the initiating draft's own send button back to its textarea.
    if(shadow.activeElement===d.send)d.input.focus({preventScroll:true});
    continueFrom=shadow.activeElement===d.input?d:undefined;
    pending=d;updateControls();
    // Keep a short-lived record of changes even if the site switches back
    // while its disabled native button is being rebuilt.
    let changed=false,interrupted=false;
    const interrupt=()=>{interrupted=true};
    window.addEventListener('offline',interrupt);
    window.addEventListener('pagehide',interrupt);
    // Keep this cache for one manual attempt only. A mutation invalidates
    // it synchronously via takeRecords, even before observer delivery.
    let dirty=false,cachedVersion=version;
    const transcript=new MutationObserver(()=>{dirty=true});
    transcript.observe(main!,{subtree:true,childList:true,characterData:true,attributes:true,
      attributeFilter:['data-message-id','data-transcript-key','data-accepted-prompt-id','data-turn',
        'data-turn-id','data-message-role','data-message-author-role','data-response-for','aria-hidden','hidden','class','style']});
    function sameDestination(final=false){
      if(main!==conversation()||destination!==writerAudience||destination!==audience())return false;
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
    let release:(()=>void)|undefined,clicked=false;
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
        const barrier=await runtime.sendMessage({...flight,op:'flight-read'}) as Flight|false|null;
        if(!current())return;
        if(barrier!==false){
          const confirmed=barrier&&snapshot.some(t=>t.promptId===barrier.prompt&&t.replyId&&
            (t.response==='ready'||t.response==='failed')&&!streaming());
          if(!barrier||!confirmed){
            notify(['请刷新原对话，核实上一问已结束后再发送。','Refresh the original chat to verify the previous reply before sending.']);return;
          }
          finishFlight({...flight,token:barrier.token});
        }
      }
      if(statusCopy===otherBusy){clearTimeout(noticeTimer);status.textContent=''}
      if(!boundComposer(e)||configState()!==configuration||
          blocked(e)||configPending()||streaming()||!navigator.onLine)return;
      if(!validDestination())return;
      const unchanged=()=>current()&&boundComposer(e)&&!streaming()&&navigator.onLine&&
        !configPending()&&configState()===configuration&&validDestination();
      if(files?.length&&guestPhotosOnly(e)&&!photoSet(files)){notify(guestLimit);return}
      if(!reuse&&quote!==undefined&&!await attachQuote(e,d,unchanged)){
        if(current())explainQuote(d);
        return;
      }
      if(!unchanged()||!quoteMatches(e,d)||(reuse?blocked(e):occupied(e)))return;
      let materialOK=()=>!hasAttachments(e);
      stagedUpload=undefined;
      if(files?.length){
        const check=reuse?resume.check:upload(e,files);
        if(!check){
          notify(['当前输入框不支持这组附件，未发送。','Unsupported attachments. Nothing sent.']);return;
        }
        let cancelled=false;
        abortUpload=()=>{cancelled=true};
        fileStatus(d,['上传中','Uploading']);updateControls();dock.append(cancelUpload);
        const deadline=performance.now()+120000;
        let state=check();
        while(!cancelled&&state==='waiting'&&performance.now()<deadline){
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
        if(cancelled||state!=='ready'||!unchanged()){
          notify(cancelled?['已取消发送，草稿已保留。','Send cancelled. Draft kept.']:
            ['未能确认全部附件，未发送。','Could not verify all attachments. Nothing sent.']);return;
        }
        checkedFiles=check;
        materialOK=()=>check()==='ready';
        fileStatus(d,['已添加','Attached']);
      }
      const prior=shadow.activeElement;
      const caret=prior instanceof HTMLTextAreaElement?[prior.selectionStart,prior.selectionEnd,prior.selectionDirection] as const:undefined;
      const allowed=()=>unchanged()&&materialOK()&&quoteMatches(e,d)&&!unavailable(e)&&!populated(e);
      if(!allowed()||text&&!insert(e,text,allowed)){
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
      let stagedText=false;
      const richText=text&&e.matches(shellEditor)&&!!(files?.length||quote);
      for(let first=true;performance.now()<deadline;first=false) {
        if(first){
          // A synchronous button change may precede the site's own model.
          // Let the frame registered by the editor run before inspecting it.
          await afterNativeInput();
        }else await gate.wait(stagedText?40:180);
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
        if(richText){
          if(all('[data-empty-paragraph=true]',e).some(p=>p.textContent?.length)){stagedText=false;continue}
          if(!stagedText){stagedText=true;continue}
        }
        if(!send||isStop(send)||!visible(send)||send.matches(':disabled,[aria-disabled=true],[data-visually-disabled=true],[aria-busy=true],[data-loading=true]'))continue;
        if(!validDestination(true))return;
        if(cancelledText)break;
        monitor.disconnect();transcript.disconnect();gate.stop();gate=undefined;
        if(cancelText){cancelText=undefined;cancelUpload.remove()}
        owns?.();owns=undefined;
        d.awaitingDelivery=value;
        save(); // A reload after this point must not silently re-enable the same send.
        receipt={draft:d,text,from,before:snapshot.map(stamp),native:e,names:checkedFiles?.names};
        clicked=true;send.click(); // exactly once, only following a manual draft submission
        if(!current())return;
        if(flight&&streaming()){
          const tail=main&&collect(main).at(-1);
          if(tail&&!previous.has(tail.id))rememberFlight(flight,tail);
        }
        for(let j=0;j<100;) {
          await new Promise<void>(resolve=>{
            const wake=()=>{
              clearTimeout(timer);
              if(wakeSubmission===wake)wakeSubmission=undefined;
              resolve();
            };
            const timer=window.setTimeout(wake,75);
            wakeSubmission=wake;
            if(receipt?.draft===d)receipt.wake=wake;
          });
          if(!current())return;
          // A prepended historical question, whitespace-altered code or a
          // local echo without a reply is not confirmation of this send.
          const delivered=turns.at(-1);
          if(flight&&receipt?.echo&&busy)rememberFlight(flight,delivered);
          const interrupted=delivered&&(delivered.response==='failed'||
            delivered.id===stoppedId&&!busy&&delivered.response!=='ready');
          // A failed answer says nothing about the operation. A newly
          // identified, matching question stays in the transcript; there
          // must not also be a sendable copy in the draft group.
          if(receipt?.draft===d&&receipt.echo&&interrupted&&delivered?.promptId&&
            receipt.echo.promptId===delivered.promptId&&!receipt.before.some(t=>t.promptId===delivered.promptId)&&
            echoMatches(delivered,d,text)&&!occupied(e)){
            const owned=d.row.contains(shadow.activeElement)||document.activeElement===e;
            receipt=null;pending=null;d.awaitingDelivery=undefined;drop(d);
            if(owned)settleFocus();
            notify(['问题已送达，请在原对话核对执行结果。','Question received. Check the operation in the original chat.']);
            return;
          }
          if(receipt?.echo&&interrupted)break;
          if(files?.length&&delivered?.response==='ready'&&turns.at(-2)?.id===lastId&&!previous.has(delivered.id)
            &&!filesReceived(delivered,d))break;
          // Thinking is not a receipt. Don't time out a live, matched request.
          if(!busy||!receipt?.echo||delivered?.response!=='waiting')j++;
          if(receipt?.draft===d&&receipt.echo&&delivered&&turns.at(-2)?.id===lastId&&!previous.has(delivered.id)
            &&echoMatches(delivered,d,text)&&d.input.value===text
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
        abortUpload=undefined;pending=null;continueFrom=undefined;
        if(files?.length)fileStatus(d,clicked?['待核对','Check delivery']:['未发送','Not sent']);
        updateControls();
        if(active){
          // Cancellation may beat the next frame. Never show an occupied
          // composer alongside the previous model or tool selection.
          if(!clicked)syncConfig();
          syncComposer();
        }
      }
      if(release){
        if(clicked&&!disposed&&route()===from&&user===account&&(streaming()||active&&waitingForAnswer)){
          if(flight&&receipt?.echo)rememberFlight(flight,turns.at(-1));
          held={from,user,release,flight};
        }else{
          if(!disposed&&route()===from&&user===account&&flight?.prompt)finishFlight(flight);
          release();
        }
      }
    }
  }

  type Card = {
    card:El; row:HTMLButtonElement; heading:El; expand:HTMLButtonElement;
    index:number; question:string; hits:Span[]; preview?:Span; measured:number;
  };
  function createCard(id:string,index:number):Card {
    const card=create('div','card');
    const row=create('button','turn');
    const heading=create('span');
    heading.id='prompt-'+(++nextCardId);
    row.type='button';row.dataset.tdTurn=id;row.dir='auto';
    row.append(heading);
    row.onclick=()=>{
      const at=foundHits.findIndex(m=>m.id===id);
      if(at!==-1)goToMatch(at);
      else{
        atMatch=-1;
        if(id!==selected){rememberPosition();choose(id)}
        if(narrow)setPanel(false);
        if(foundHits.length)markAnswers();
      }
    };
    const expand=create('button','expand');
    expand.append(t('展开','More'),glyph('M6 9l6 6 6-6'));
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
  function measureCards(drag=false) {
    if(!active||!panelOpen)return;
    // A streaming answer or a draft growing by one line need not reflow every card.
    const metric=nav.clientWidth-2*parseFloat(getComputedStyle(nav).paddingLeft);
    const dirty=[...rows.values()].filter(r=>r.measured!==metric&&!deferredCards.has(r.card)&&!r.card.hidden);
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
    const font=getComputedStyle(dirty[0].row);
    if(measure)measure.font=font.fontSize+' '+font.fontFamily;
    const room=metric-parseFloat(font.paddingLeft)-parseFloat(font.paddingRight)-62;
    const anchor=nav.scrollTop;
    for(const [i,item] of dirty.entries()){
      if(clippedBefore[i])continue;
      item.card.classList.remove('clipped','full');
      if(item.hits.length||item.preview){
        item.heading.classList.remove('short');item.heading.textContent=item.question;
      }
    }
    const clipped=dirty.map(({heading},i)=>clippedBefore[i]||heading.scrollHeight>heading.clientHeight+1);
    dirty.forEach((item,i)=>{
      item.measured=metric;
      if(!clipped[i]&&shadow.activeElement===item.expand)item.row.focus({preventScroll:true});
      if(!clippedBefore[i]){
        item.expand.hidden=!clipped[i];
        item.card.classList.toggle('clipped',clipped[i]);
      }
      if(full[i])setExpanded(item,clipped[i]);
      const previous=item.preview;
      item.preview=clipped[i]?preview(item,room):undefined;
      if(clippedBefore[i]&&previous&&previous[0]===item.preview?.[0]&&previous[1]===item.preview[1])return;
      if(previous||item.preview||item.hits.length)paintMatch(item);
    });
    updateLongCards();
    nav.scrollTop=anchor;
  }
  function updateLongCards(){
    const cards=all('.card.full:not([hidden])',nav);
    if(!cards.length)return;
    const limit=nav.clientHeight-16;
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
        for(const j of [i-1,i+1]){
          const neighbor=rows.get(turns[j]?.id);
          if(neighbor?.preview)neighbor.measured=0;
        }
      }
      if(batch&&turns.length>near*3&&i>=near&&Math.abs(i-origin)>near){
        card.classList.add('deferred');deferredCards.add(card);
      }
      const current=String(id===selected);
      if(row.getAttribute('aria-current')!==current)row.setAttribute('aria-current',current);
      card.classList.toggle('selected',id===selected);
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
    if(batch)nav.append(batch);
    const title=turns.find(x=>x.id===selected)?.question??'';
    if(pickText.textContent!==title)pickText.textContent=title;
    if(remeasure)measureCards();
    if(query.value.trim())updateSearch();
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
      const n=view.shared.length;
      first.dataset.tdShared=t('共同回应 '+n+' 条要求','One reply to '+n+' prompts');
    }
    answerSize.disconnect();
    for(const answer of view?.answers??[])answerSize.observe(answer);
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
    if(!item)return;
    const answer=hit.part==='answer';
    if(answer&&!hit.range?.startContainer.isConnected){updateSearch();return}
    atMatch=index;
    if(!panelOpen&&(!narrow||!answer))setPanel(true);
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
    if(answer&&narrow&&panelOpen)setPanel(false);
    markAnswers();
    if(!answer){revealHit(item.card);return}
    const range=hit.range!;
    const origin=range.startContainer.parentElement;
    for(let el=origin;el&&el!==scroller;el=el.parentElement)
      if(el instanceof HTMLDetailsElement)el.open=true;
    for(let el=origin;el&&el!==scroller;el=el.parentElement){
      if(el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight)continue;
      const box=range.getBoundingClientRect(),clip=el.getBoundingClientRect(),style=getComputedStyle(el);
      if(/auto|scroll/.test(style.overflowX)&&(box.left<clip.left||box.right>clip.right))
        el.scrollLeft+=box.left-clip.left-12;
      if(/auto|scroll/.test(style.overflowY)&&(box.top<clip.top||box.bottom>clip.bottom))
        el.scrollTop+=box.top-clip.top-12;
    }
    const box=range.getBoundingClientRect(),view=scroller?.getBoundingClientRect();
    if(!box.height||!scroller||!view){atMatch=-1;markAnswers();return}
    pauseFollow();scroller.scrollTop+=box.top-view.top-Math.min(140,view.height*.28);
    rememberPosition();
  }
  function choose(id:string) {
    if(!active||!scroller)return;
    pauseFollow();
    const previous=selected;
    // A quick switch can beat the deferred scroll write. Flush only an
    // actual reading position, without persisting every card on the way.
    if(previous!==id&&placeTimer&&positions.has(previous))storePlace();
    const tail=turns.at(-1);
    const leavingTail=!previous||reading(tail);
    selected=id;saveLater();
    if(reading(tail))leftReply=undefined;
    else if(leavingTail&&tail?.response==='ready')leftReply=replySnapshot(tail);
    const opened=turns[rows.get(id)?.index??-1]??turns.find(x=>x.id===id);
    if(opened)unread(opened,false);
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
    if(!to?.shared||from?.answers!==to.answers||previous===id)restorePosition();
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
    if(active&&sidebar&&rect){
      sidebar.toggleAttribute('data-td-edge',rect.height>0&&rect.width>0&&Math.abs(rect.right-left)<1);
    }
    const available=innerWidth-left-rightInset;
    if(available<310||innerHeight<340)return null;
    const compact=innerWidth<720||available<724;
    const max=Math.min(480,available-470);
    // Give ordinary questions and two-line drafts room, while leaving at least 470px for the reply.
    const preferred=customWidth||Math.max(306,Math.min(380,innerWidth*.305,available*.35));
    const width=compact?Math.min(356,available-44):Math.round(Math.min(max,preferred));
    const chrome=currentElement('[data-ds-top-chrome],header[data-app-shell-titlebar]') || $('header',root);
    const top=chrome?Math.min(84,Math.max(0,Math.round(chrome.getBoundingClientRect().bottom))):0;
    return {left,width,top,compact,max};
  }
  // The drawer and the bottom editor have independent visibility. Opening the
  // former temporarily suspends the latter without touching the draft nodes.
  let compactWriting=false;
  function syncBottom(){
    const bottom=(narrow?60+(compactWriting&&!panelOpen?aside.offsetHeight:0):0)+
      (nativeOpen&&composer?Math.ceil(composer.getBoundingClientRect().height):0);
    const value=bottom+'px';
    if(html.style.getPropertyValue('--td-bottom')!==value)html.style.setProperty('--td-bottom',value);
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
  function geometry() {
    const area=main&&layout(main);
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
    host.toggleAttribute('data-narrow',compact);
    html.style.setProperty('--td-top',top+'px');
    // A floating native sidebar may cover the left part of a full-width main.
    const overlay=useDoc?0:Math.max(0,left-Math.round(main!.getBoundingClientRect().left));
    splitBounds=!narrow&&panelOpen?{left,overlay,max,viewport:innerWidth}:undefined;
    // Leave a real gutter for Restore when collapsed. It must not intercept
    // a click on a citation, heading or link at the edge of the answer.
    scroller!.style.setProperty('--td-space',(overlay+(narrow?0:panelOpen?width:46))+'px');
    html.style.setProperty('--td-gutter',narrow?'0px':'42px');
    html.style.setProperty('--td-left',left+'px');
    html.style.setProperty('--td-input-left',(left+(narrow?0:panelOpen?width:46))+'px');
    html.style.setProperty('--td-input-bottom',narrow?'60px':'0px');
    html.style.setProperty('--td-right',rightInset+'px');
    // In the app shell main still spans both panes. Only subtract the
    // portion not already allocated by the native conversation frame.
    const column=rightInset&&scroller!.closest('[data-app-shell-pane-frame]')||main!;
    const overlap=rightInset&&!useDoc?Math.max(0,Math.round(column.getBoundingClientRect().right-innerWidth+rightInset)):0;
    scroller!.style.setProperty('--td-clip',overlap+'px');
    // The page may draw the conversation on a different surface from its shell.
    const clear='rgba(0, 0, 0, 0)';
    const paper=useDoc?clear:getComputedStyle(main!).backgroundColor;
    const background=paper===clear?getComputedStyle(document.body).backgroundColor:paper;
    html.style.setProperty('--td-bg',background===clear?'':background);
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
  function setPanel(show:boolean){
    if(!active)return;
    rememberPosition();
    if(voice&&(!show||narrow)){mayResume=false;closeReader(false);return}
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
      checkTranscript=mayResume;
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
      if(nativeOpen)html.style.setProperty('--td-input-left',bounds.left+width+'px');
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
    if(active)reflowColumns();
    schedule();
  }
  // The reader may resume once per visit. A temporary fallback or a native
  // edit must not start a loop in which both composers fight over focus.
  let checkTranscript=false;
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
        lateContext=request.then(data=>{
          if(disposed||epoch!==scopeEpoch||key!==route()||identity(key)!==account||!data?.slot||draftSlot)return;
          useContext(data);
          if(!active)return;
          for(const d of drafts)describeRetention(d.input,d.pageOnly);
          const last=bookmarks[0];
          const resume=last&&intent===readingIntent&&!location.hash&&!new URLSearchParams(location.search).has('message_id')
            &&turns.find(t=>t.promptId===last[0]&&version(t)===last[1]);
          if(resume){
            // Opening while metadata was pending created a provisional
            // viewport. Do not flush that default over the restored place.
            clearTimeout(placeTimer);placeTimer=0;
            const initial=turns.find(t=>t.id===selected);
            if(initial)for(const q of initial.shared??[initial])positions.delete(q.id);
            rememberFor(resume,bookmarkPlace(resume,last));
            choose(resume.id);revealSelected();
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
    if(!main||!e||dictating(e)||!account||identity(key)!==account||!surface(main,e,key,true)){entry.hidden=true;return}
    const next=collect(main);
    if(!next.length) {
      entry.hidden=true;
      return;
    }
    reconcile(next);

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
    if(resumed)rememberFor(resumed,bookmarkPlace(resumed,last));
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
        rememberFor(initial,{y,left:beforeLeft,anchor});
      }
    }
    active=true;followOriginal=false;mayResume=false;checkTranscript=false;
    if(!automatic)void view(true);
    trackSidebar();
    html.dataset.tdActive=useDoc?'document':'classic';
    tag(main,useDoc?'document':'classic');
    tag(scroller,'scroll');
    composer=nativeContainer(e);
    tag(composer,'form');
    entry.hidden=true;sendNotice.textContent='';
    busy=streaming();syncWaiting();watchReply();
    if(writerAudience==='pending')beginAudience();
    syncAudience();
    for(const d of drafts)size(d.input);
    selected='';
    choose(initial.id);
    if(!automatic){
      if(narrow)pick.focus({preventScroll:true});
      else rows.get(selected)?.row.focus({preventScroll:true});
    }
    scroller.addEventListener('scroll',rememberPosition,{passive:true});
    scroller.addEventListener('scrollend',finishReading,{passive:true});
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

  function closeReader(focus:boolean) {
    unpinMic();releaseVoice();
    for(const target of all('[data-td-anchor]'))unpin(target);
    if(!active)return;
    composerSize.disconnect();nativeOpen=false;
    endPrint();sharedLabel=undefined;clearQuoteChoice();
    dismissReview();pauseFollow();flushReading();
    if(pending&&receipt&&main)reconcile(collect(main));
    // The receipt can be gone after a conflicting echo. Wake the original
    // sender anyway so its finally block can check actual generation now.
    wakeSubmission?.();
    scroller?.removeEventListener('scroll',rememberPosition);
    scroller?.removeEventListener('scrollend',finishReading);
    appliedScroll=-1;
    followOriginal=focus;
    for(const card of deferredCards)resumeCard(card);
    active=false;streamObserver.disconnect();answerSize.disconnect();sidebarSize.disconnect();
    watchedSidebar?.removeAttribute('data-td-edge');watchedSidebar=null;
    clearTimeout(answerTimer);waitingForAnswer=false;waitingId='';awaiting.hidden=true;
    delete html.dataset.tdActive;
    for(const el of tagged) for(const name of ['document','classic','scroll','form','native','hidden','answer','shared'])el.removeAttribute('data-td-'+name);
    tagged.clear();
    for(const name of ['document','classic','scroll','form','native','hidden','answer','shared','paper']){
      const attr='data-td-'+name;
      for(const el of all('['+attr+']'))el.removeAttribute(attr);
    }
    scroller?.style.removeProperty('--td-space');
    scroller?.style.removeProperty('--td-clip');
    for(const prop of ['--td-left','--td-top','--td-bg','--td-bottom','--td-gutter','--td-right','--td-input-left','--td-input-bottom'])html.style.removeProperty(prop);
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
    continueFrom=undefined;composerBlocked=false;uploadOwner=undefined;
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
    older.textContent=t('加载更早的问题','Load earlier questions');
    describeUndo();
    retryRead.textContent=t('重新读取此前草稿','Retry loading drafts');
    if(sendNotice.textContent)sendNotice.textContent=t(...noticeCopy);
    if(status.firstChild&&statusCopy){
      status.firstChild.nodeValue=t(...statusCopy);
      const retry=deliveryReview?.button;
      if(retry)retry.textContent=t('核对原对话','Check original chat');
    }
    for(const {input,row,quote,source,pageOnly,filesMissing} of [...drafts,...removed.map(item=>item.draft)]){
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
  function refresh() {
    refreshFrame=0;
    if(disposed||!validReader())return;
    try {
      const path=route();
      const user=identity(path);
      if(key!==path || account!==user) {
        cancelResumeFocus();parkPrivateEditors();
        const switched=account!==user;
        const changing=key!==path;
        const reopen=active&&!changing&&!pending;
        // A hop through the empty home route does not prove the transcript
        // has changed. Keep its binding until the next surface is coherent.
        if(switched)parked.clear();
        if(switched||!recoverable()){
          known.clear();draftIds.clear();originalRows.clear();deadlines.clear();pageOnly.clear();quotedRows.clear();sourceRows.clear();fileRows.clear();unreadable.clear();pendingRows.clear();
        }
        if(!switched&&placeTimer)storePlace();
        bookmarks=[];draftSlot='';lateContext=undefined;detachedGroups.clear();account=user;scope=undefined;scopeEpoch++;
        if(conversation())beginAudience();else {writerAudience='pending';waitingProject=undefined}
        identifying=user.startsWith('[');
        if(identifying)void identify(user,path,scopeEpoch).catch(()=>{});
        if(changing||switched)checkTranscript=false;
        mayResume=changing||reopen||mayResume;
        if(changing){viewReady=false;void view()}
        receipt=null;pressedQuote=undefined;closeReader(false);sendNotice.textContent='';
        forgetRemoval();editing=undefined;followOriginal=false;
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
      if(navigationActive(m,e)){
        host.toggleAttribute('data-covered',true);return;
      }
      if(covered){
        host.removeAttribute('data-covered');
        if(active&&m===main&&scroller?.isConnected)reflowColumns();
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
      const rebuilding=active&&!e&&!!m&&main===m&&!!account&&account===user&&binding?.path===key&&
        scroller?.isConnected&&turns.some(turn=>turn.id===selected&&m.contains(turn.user));
      if(!key||!user||!m||(!e?!rebuilding:!surface(m,e,key,true))||innerWidth<310||innerHeight<340) {
        if(!m||innerWidth<310||innerHeight<340||!scroller?.isConnected)suspendReader();
        else closeReader(false);
        entry.hidden=true;return;
      }
      if(active&&(m!==main||!scroller?.isConnected))suspendReader();
      if(!active) {
        if(!e)return;
        if(!viewReady||identifying){entry.hidden=true;return}
        entry.hidden=!layout(m)||!$(receivedFile+',[data-user-message-bubble],[data-message-author-role="user"],[data-message-role="user"],[data-turn="user"]',m);
        if(checkTranscript&&mayResume&&preferSplit){
          if(!collect(m).length){entry.hidden=true;return}
          checkTranscript=false;
        }
        if(!entry.hidden&&mayResume&&preferSplit){
          const focused=document.activeElement;
          const writing=focused instanceof HTMLElement && (focused.isContentEditable ||
            focused.matches('textarea,input,[role="textbox"]'));
          if(!writing&&window.getSelection()?.isCollapsed!==false&&!occupied(e)&&!nativeQuote(e)&&!$('dialog[open],[aria-modal="true"]')){
            mayResume=false;
            const field=suspendedInput;cancelResumeFocus();
            open(true);
            if(active&&field?.isConnected&&visible(field)&&!field.readOnly&&document.activeElement===document.body)
              field.focus({preventScroll:true});
          }
        }
        return;
      }
      if(waitingProject||write.isConnected&&writerAudience!==audience())syncAudience();
      const container=e?nativeContainer(e):null;
      if(container!==composer){
        dismissReview();
        composerSize.disconnect();
        if(composer){tag(composer,'form',false);tag(composer,'native',false);tagged.delete(composer)}
        composer=container;
        if(composer){
          tag(composer,'form');
          if(nativeOpen){tag(composer,'native');composerSize.observe(composer)}
        }
        if(nativeOpen)syncBottom();
        updateControls();
      }
      trackSidebar();
      const next=collect(m);
      if(!next.length||!next.some(x=>x.id===selected)){
        // Reconsider a transient unsupported page only when a coherent
        // transcript returns. Never toggle repeatedly on every mutation.
        suspendReader();return;
      }
      const changes=next.length!==turns.length || next.some((x,i)=>{
        const y=turns[i];
        return x.response!==y.response||x.ambiguous!==y.ambiguous||x.assistant!==y.assistant||x.user!==y.user||x.id!==y.id||x.question!==y.question||x.promptId!==y.promptId||x.replyId!==y.replyId||x.answers.length!==y.answers.length||x.answers.some((a,j)=>a!==y.answers[j]);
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
        const appended=!!prior&&!rows.has(last.id)&&(next.at(-2)?.id===prior.id||
          !!last.shared&&next.some(x=>x.id===prior.id));
        const arrived=last.id===prior?.id&&prior.response!=='ready';
        const reset=replaceTurns(next);
        if(last.response!=='ready'||reading(last))unread(last,false);
        else if(appended||arrived||last.shared&&unseen.has(last.id))unread(last,true);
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
  const observer = new MutationObserver(records=>{
    if(disposed||!validReader())return;
    if(key!==route()){schedule();return}
    // A reused, initially unlabelled form can receive its owner just before
    // navigation. Bind that evidence now, while the old URL still applies.
    // Otherwise both the old question and its form look new on the next frame.
    if(binding?.path===key && !binding.owner && records.some(r=>
      r.attributeName==='data-conversation'||r.attributeName==='data-conversation-id')){
      const m=conversation(), e=editor();
      if(m&&e)surface(m,e,key,true);
    }
    for(const record of records){
      const node=record.target instanceof Element?record.target:record.target.parentElement;
      if(!node)continue;
      const attr=record.attributeName;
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
        checkReplacement(node,record);scheduleFind();
        if(!waiting&&![...record.addedNodes,...record.removedNodes].some(child=>child instanceof Element &&
          (child.matches(structural) || child.querySelector(structural))))continue;
      }
      schedule();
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
  function observePage(){
    observer.observe(watchedBody,{subtree:true,childList:true,characterData:true,attributes:true,attributeOldValue:true,
      attributeFilter:[...audienceKeys,'contenteditable','readonly','aria-readonly','inert','role','form','aria-modal','data-viewer-placement','data-artifact-panel','data-composer-navigation-target','data-accepted-prompt-id','data-selected-reasoning-effort','data-dictation-button','data-start-dictation','data-requires-user-action','data-response-for','data-model-selector','data-tool-mode','data-reasoning-selector','aria-busy','data-app-shell-active-page','aria-expanded','data-testid','data-message-complete','data-turn','data-message-role','data-is-streaming',
        'aria-label','disabled','aria-disabled','data-recording','data-dictating','data-composer-dictation','aria-pressed','data-streaming','data-message-status','data-stop-generating','data-turn-id','data-message-id','data-message-author-role','data-transcript-key','data-final-response','data-chatgpt-assistant-response','data-composer-primary-action','data-composer-voice-start',
        'data-user-id','data-workspace-id','data-logged-out','data-temporary-chat','hidden','aria-hidden','style','class','data-conversation-id','data-conversation']});
    if(document.head)observer.observe(document.head,{subtree:true,childList:true,attributes:true,attributeFilter:['content']});
    observer.observe(html,{childList:true,attributes:true,attributeOldValue:true,attributeFilter:[...audienceKeys,'class','data-theme','lang','data-theme-account-id','data-theme-user-id','data-user-id','data-workspace-id']});
  }
  observePage();
  // SPA history changes can arrive before (or without) a DOM mutation.
  let linkFrame=0;
  function onNavigation(){
    if(linkFrame)cancelAnimationFrame(linkFrame);
    if(active&&key===route()){
      const id=location.hash.slice(1)||new URLSearchParams(location.search).get('message_id');
      if(id)linkFrame=requestAnimationFrame(()=>{
        if(disposed||!active||key!==route()||account!==identity(key))return;
        const found=turns.filter(t=>[t.promptId,t.replyId,t.id].includes(id));
        if(found.length===1&&found[0].id!==selected){
          rememberPosition();choose(found[0].id);revealSelected();
        }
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
    if(validReader()&&!document.hidden)schedule();
  }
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
  const resumeIfIdle=()=>{if(!active&&mayResume&&preferSplit)schedule()};
  document.addEventListener('focusout',resumeIfIdle,listen);
  document.addEventListener('selectionchange',resumeIfIdle,listen);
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
    else if(event.target===host)closeReader(true);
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
  function dispose(){
    if(disposed)return;
    closeReader(false);disposed=true;checkRelease();readEpoch++;forgetRemoval();clearTimeout(sendNoticeTimer);
    clearTimeout(resizeTimer);observer.disconnect();workspaceSize.disconnect();composerSize.disconnect();panelSize.disconnect();writerSize.disconnect();live.abort();cancelAnimationFrame(refreshFrame);host.remove();
  }
  host.addEventListener('turndeck:dispose',dispose,{once:true});
  refresh();
})();
