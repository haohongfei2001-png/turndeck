namespace TurndeckTheme {
  export const reader = `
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
    .local-copy { position:fixed; z-index:36; top:64px; left:50%; transform:translateX(-50%);
      width:max-content; max-width:calc(100vw - 24px); display:flex; align-items:center; gap:6px;
      font-size:13px; padding:6px 6px 6px 14px; background:var(--surface); border:1px solid var(--edge);
      box-shadow:var(--float); border-radius:16px }
    .local-copy button:not(.icon) { padding:6px 8px; min-height:32px; font-weight:550; flex:none }
    @media(max-width:440px) { .local-copy { flex-wrap:wrap; justify-content:flex-end }
      .local-copy span { margin-right:auto } }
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
      border-radius:21px; transition:box-shadow .08s }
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
      /* Only soften hover exit. A change of selection paints the base color at once. */
      .card:hover { transition:none; box-shadow:inset 0 0 0 100vw color-mix(in srgb,var(--bubble-text) 4%,transparent) }
      .card.selected:hover { box-shadow:inset 0 0 0 100vw color-mix(in srgb,var(--bubble-text) 3%,transparent) }
    }
    .card .turn:enabled:active { background-color:color-mix(in srgb,var(--bubble) 87%,var(--bubble-text)); transition:none }
    .card.selected:before { content:""; position:absolute; right:-8px; top:0; bottom:0; margin:auto;
      width:3px; height:22px; border-radius:4px; background:var(--dot); pointer-events:none }
    .card.selected.full:before { top:var(--vertical); bottom:auto }
    .turn,.turn:enabled:is(:hover,:active) { display:block; text-align:start; width:100%; padding:var(--vertical) var(--inset);
      color:var(--bubble-text); background:none; font-size:16px; line-height:24px; overflow-wrap:anywhere;
      /* Interpolating the old card and the released button can cost
         another presentation frame on a 60 Hz display. */
      border-radius:inherit; line-break:strict; text-wrap:pretty; transition:none }
    .turn span { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3;
      white-space:pre-wrap; overflow:hidden }
    /* Only the last line yields space to the independent disclosure. */
    .clipped:not(.full) span:before { content:""; float:right; width:60px; height:calc(3lh - 1px);
      shape-outside:inset(2lh 0 0 0) }
    .card.full span { display:block }
    .card.full:not(.tall) span:after { content:""; display:inline-block; width:92px; height:1px }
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
    .saved-list { position:relative; width:100% }
    .saved-question { position:absolute; right:0; width:fit-content; min-width:44px; max-width:100%;
      padding:6px var(--inset); background:var(--bubble); color:var(--bubble-text); text-align:start;
      min-height:42px; border-radius:21px; font-size:16px; line-height:18px; overflow-wrap:anywhere }
    .saved-question span { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden }
    .saved-question span.revealed { display:block; max-height:2lh }
    .saved-body ::highlight(turndeck-results) { background-color:rgb(232 179 47 / 22%) }
    .saved-body ::highlight(turndeck-passage) { background-color:rgb(232 179 47 / 38%) }
    .saved-question[aria-pressed=true] { background:color-mix(in srgb,var(--bubble) 93%,var(--bubble-text)) }
    .saved-question[aria-pressed=true]:before { content:""; position:absolute; right:-8px; top:0; bottom:0;
      margin:auto; width:3px; height:22px; border-radius:4px; background:var(--dot) }
    .saved-question.matched { box-shadow:inset 0 0 0 1px var(--dot) }
    .saved-answer { position:fixed; z-index:28; color:var(--ink); background:var(--bg);
      overflow:auto; overscroll-behavior:contain; overflow-wrap:anywhere; line-height:1.75; padding:38px 24px 80px }
    .saved-body { max-width:48rem; margin:auto }
    .saved-answer.wide .saved-body { max-width:72rem }
    .saved-body pre,.saved-body table,.saved-body math[display=block] { overflow:auto; display:block }
    .saved-body pre { background:var(--shade); padding:16px; border-radius:14px; line-height:1.5; font-size:.9em }
    .saved-body table { border-collapse:collapse }
    .saved-body :is(th,td) { padding:.4em .8em; border-bottom:1px solid var(--edge) }
    .saved-body blockquote { border-inline-start:3px solid var(--edge); margin-inline:0; padding-inline:1em }
    .saved-omission { display:block; color:var(--muted); margin-top:1.25em; user-select:none }
    .saved-body a { color:inherit; text-underline-offset:.15em }
    .saved-issue { position:fixed; z-index:36; left:50%; bottom:28px; transform:translateX(-50%);
      border-radius:14px; box-shadow:var(--float); background:var(--surface); padding:10px 16px }
    :host([data-saved-answer]) :is(.awaiting,.source-action) { display:none }
    :host([data-saved-answer]) .card.selected:before { display:none }
    :host([data-saved-answer]) .card.selected { --card:var(--bubble) }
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
    .continuation { position:absolute; width:1px; height:1px; overflow:hidden; pointer-events:none; opacity:0 }
    .drafts.scrolled { mask-image:linear-gradient(transparent,#000 12px) }
    .draft { display:flex; flex-wrap:wrap; align-items:center; gap:9px 0;
      padding:13px var(--rim) 7px; background:var(--surface);
      border:1px solid color-mix(in srgb,var(--ink) 10%,transparent);
      border-radius:26px; flex:none; box-shadow:var(--shadow);
      transition:border-color .14s,box-shadow .14s }
    .draft:hover { border-color:color-mix(in srgb,var(--ink) 18%,transparent) }
    /* Keep the idle hover fade. Focus and the first typed text paint together. */
    .draft:focus-within { border-color:var(--focus); box-shadow:var(--shadow); transition:none }
    /* Pending work retains its own place. The next editor uses the same rim,
       without moving the toolbar, dimming text or animating card geometry. */
    .draft[data-submitting] textarea { caret-color:transparent }
    .draft[data-submitting]:focus-within { border-color:var(--edge) }
    .tools .send:enabled:active svg { transform:translateY(-1px) }
    @media (prefers-reduced-motion:reduce) {
      .tools .send:enabled:active svg { transform:none }
    }
    @media (forced-colors:active) {
      .draft:focus-within { outline:2px solid Highlight; outline-offset:1px }
      .tools .send:disabled { color:GrayText; opacity:1 }
    }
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
    .draft-actions [data-td-add][hidden] { display:flex!important;visibility:hidden;pointer-events:none }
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
    /* Let the short bubble's leading edge enclose its secondary action.
       Keep the text, right edge and wrapping width fixed, even at full width. */
    .card.selected:not(.clipped,.deferred):is(:hover,:focus-within) { --action-inset:12px }
    @media (hover:none) { .card.selected:not(.clipped,.deferred) { --action-inset:12px } }
    .card.selected:not(.clipped,.deferred) {
      --room:var(--action-inset,0px); right:var(--room); margin-right:calc(-1 * var(--room));
      max-width:calc(100% + var(--room)); padding-left:var(--room) }
    .card.selected:not(.clipped,.deferred):has(.material) { width:calc(100% + var(--room)) }
    .source-action { position:absolute; left:2px; top:50%; transform:translateY(-50%);
      width:24px; height:24px; border-radius:50%; color:var(--bubble-text);
      opacity:0; pointer-events:none }
    .source-action svg { width:15px; height:15px }
    .card.selected:is(:hover,:focus-within) .source-action,.card.full .source-action { opacity:1; pointer-events:auto }
    .card.full .source-action { width:28px; height:28px; top:auto; transform:none;
      bottom:calc(var(--vertical) - 2px); right:calc(var(--inset) + 52px); left:auto }
    .card.full:not(.tall):has(.turn:dir(rtl)) .source-action { right:auto; left:calc(var(--inset) + 52px) }
    .card.full.tall .source-action { position:sticky; grid-area:1 / 1; justify-self:start; align-self:end;
      right:auto; bottom:8px; margin:0 0 8px calc(var(--inset) - 5px); z-index:1 }
    @media (hover:none) { .card.selected .source-action { opacity:1; pointer-events:auto } }
    .card:not(.selected) .source-action,.card.clipped:not(.full) .source-action { display:none }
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
    .dock :is(.undo,.flight-review) { max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
    .original-note { flex:1 0 100%; display:flex; align-items:baseline; justify-content:space-between;
      font-size:13px; line-height:1.5; color:var(--muted); gap:4px }
    .original-note button { color:var(--accent); white-space:nowrap; padding:4px 0 }
    .draft:has(.original-note) :is(.attach,.send) { display:none }
    .tools:has(.check-delivery,.review-original) .send,.tools:has(.check-delivery) .review-original { display:none }
    .tools :is(.check-delivery,.review-original) { margin-inline-start:auto; font-size:13px; height:var(--action);
      border-radius:20px; padding-inline:10px; white-space:nowrap; text-overflow:ellipsis; overflow:hidden;
      background:var(--shade) }
    .undo,.check-delivery,.review-original,.flight-review { font-weight:550; padding:5px 6px; color:var(--accent) }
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
    .activity-notice { position:fixed; z-index:40; top:calc(var(--td-top,0px) + 12px); right:calc(12px + var(--td-right,0px));
      display:flex; align-items:center; gap:3px; background:var(--surface); border:1px solid var(--rule); box-shadow:var(--float);
      border-radius:14px; padding:4px; font-size:13px; max-width:calc(100vw - 24px) }
    .activity-notice button:first-child { padding:7px 12px }
    .choices .later[aria-pressed=true] svg { fill:currentColor }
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
    .ending:before { content:"…" }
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
}
