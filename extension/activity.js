// A browser-session index of *observed* replies, never a chat history. No
// titles, questions, drafts, URLs or answer bodies are written to this index.
// The owning document resolves labels and revalidates each gesture on demand.
(() => {
  const area=chrome.storage.session, key='activity.v1', ports=new Set();
  const popup=chrome.runtime.getURL('popup.html');
  const isPopup=s=>s.id===chrome.runtime.id&&s.url===popup&&!s.tab?.incognito;
  const zh=/^zh/i.test(chrome.i18n.getUILanguage()), t=(cn,en)=>zh?cn:en;
  const valid=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
  const urgent=r=>r.state==='ask'||r.state==='failed';
  const current=async()=> (await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0];
  const ping=()=>{for(const p of ports)try{p.postMessage({refresh:true})}catch{}};
  chrome.runtime.onConnect.addListener(p=>{
    if(!isPopup(p.sender)||p.name!=='activity-popup')return;
    ports.add(p);p.onDisconnect.addListener(()=>ports.delete(p));
  });
  const load=async()=> (await area.get(key))[key]||{pages:{},rows:[],stack:[],owner:''};
  const send=async(page,action,row,extra={})=>{
    if(!page)return;
    let clock;
    try{
      return await Promise.race([chrome.tabs.sendMessage(page.tab,{
        op:'activity-target',scope:page.scope,nonce:page.nonce,action,
        prompt:row?.prompt,reply:row?.reply,...extra
      },{documentId:page.doc}),new Promise(resolve=>{clock=setTimeout(resolve,650)})]);
    }catch{return undefined}finally{clearTimeout(clock)}
  };
  function removePage(db,id){
    delete db.pages[id];
    db.stack=db.stack.filter(b=>b.tab!==id&&b.target!==id);
    db.rows=db.rows.filter(r=>r.tab!==id||Object.values(db.pages).some(p=>{
      if(p.scope!==r.channel)return false;
      r.tab=p.tab;return true;
    }));
  }
  async function persist(db,changed=true){
    // Keep a short read history for undo and duplicate suppression. Live
    // reminders and intentionally deferred items always take precedence.
    const cutoff=Date.now()-86400000;
    const history=db.rows.filter(r=>r.seen&&r.stamp>cutoff).slice(-128);
    db.rows=db.rows.filter(r=>!r.seen||history.includes(r));
    if(db.notice&&!db.rows.some(r=>!r.seen&&db.notice.ids.includes(r.uid))){
      if(db.notice.id)void chrome.notifications?.clear(db.notice.id).catch(()=>{});
      delete db.notice;
    }
    await area.set({[key]:db});
    const visible=db.rows.filter(r=>!r.seen&&r.owner===db.owner);
    const waiting=visible.some(urgent), count=visible.filter(r=>r.state==='done').length;
    await chrome.action.setBadgeBackgroundColor({color:waiting?'#9d4c21':'#167659'}).catch(()=>{});
    await chrome.action.setBadgeText({text:waiting?'!':count?String(count):''}).catch(()=>{});
    if(changed)ping();
  }
  async function resolve(db,r,action='inspect'){
    const primary=db.pages[r.tab];
    // A dormant duplicate document must never stand in for a different version.
    const pages=[primary,...Object.values(db.pages).filter(p=>p!==primary&&p.scope===r.channel)];
    for(const page of pages){
      if(page?.scope!==r.channel||page.owner!==r.owner)continue;
      const info=await send(page,action,r);
      if(info?.ok)return {info,page};
    }
    return {};
  }
  async function list(db,owner,active,ok=true){
    const tasks=await Promise.all(db.rows.filter(r=>!r.seen&&r.owner===owner).map(async r=>{
      const {info}=await resolve(db,r);
      const {uid,channel,state,stamp,started,ring,deferred,ordinal}=r;
      return {uid,channel,state:info&&info.state===state?state:'lost',stamp,started,ring,deferred,ordinal:info?.ordinal||ordinal,
        title:info?.title||t('对话暂不可用','Chat unavailable'),question:info?.question||''};
    }));
    const last=db.stack.at(-1);
    return {ok,tasks,back:last?.owner===owner&&last.target===active?.id?
      (last.token?t('返回上次阅读位置','Back to previous position'):t('返回上一标签页','Back to previous tab')):undefined};
  }
  async function focus(tab){
    const target=await chrome.tabs.update(tab,{active:true});
    await chrome.windows.update(target.windowId,{focused:true});
  }
  async function visit(db,r,from){
    if(!from||from.incognito||r.seen)return false;
    const {page,info}=await resolve(db,r,'inspect');
    if(!info||info.blocked||info.state!==r.state)return false;
    const origin=db.pages[from.id];
    const saved=await send(origin,'hold',null);
    if(origin&&!saved?.token)return false;
    if((await current())?.id!==from.id)return false;
    const checkpoint={owner:r.owner,target:page.tab,tab:from.id,token:saved?.token};
    if(page.tab!==from.id)await focus(page.tab);
    const moved=await send(page,'open',r,{state:r.state});
    if(!moved?.ok)return false;
    db.stack.push(checkpoint);db.stack=db.stack.slice(-8);
    r.deferred=false;
    await persist(db);return true;
  }
  async function goBack(db,tab,owner){
    const item=db.stack.at(-1);
    if(!item||item.target!==tab||item.owner!==owner)return false;
    const source=db.pages[item.tab];
    if(item.token&&!(await send(source,'check',null,{token:item.token}))?.ok){
      db.stack.pop();await persist(db);return false;
    }
    if((await current())?.id!==tab)return false;
    if(item.tab!==tab)await focus(item.tab);
    const ok=!item.token||!!(await send(source,'restore',null,{token:item.token}))?.ok;
    db.stack.pop();
    await send(db.pages[tab],'back-state',null,{available:false});
    const next=db.stack.at(-1);
    if(next?.target===item.tab)await send(source,'back-state',null,{available:true});
    await persist(db);return ok;
  }
  const quiet=p=>p.pauseUntil===-1||p.pauseUntil>Date.now();
  const noticeId='turndeck-activity';
  // One visible notification. A burst is coalesced, with actionable items
  // first. No timers, delayed queue or replay after a pause / worker restart.
  async function announce(db,r){
    const front=await current();
    if(!front||front.incognito||(db.pages[front.id]?.owner||db.owner)!==r.owner)return;
    const prefs=await globalPreferences();
    if(ports.size||quiet(prefs)||!(urgent(r)?prefs.attention:r.ring??prefs.autoNotify))return;
    const {info}=await resolve(db,r);
    if(!info||info.visible||info.state!==r.state)return;
    const now=Date.now(), recent=db.notice;
    const ids=recent?.owner===r.owner&&now-recent.at<4500?recent.ids:[];
    const pending=[...db.rows.filter(x=>ids.includes(x.uid)&&!x.seen&&x!==r),r];
    const priority=pending.filter(urgent);
    const visible=priority.length?priority:pending;
    const multi=visible.length>1, first=visible[0];
    const title=multi?(priority.length?t(visible.length+' 条回答待处理',visible.length+' replies need attention'):
      t(visible.length+' 条新回答',visible.length+' new replies')):
      first.state==='ask'?t('需要你确认','Confirmation needed'):first.state==='failed'?
      t('回答已中断','Reply interrupted'):t('回答完成','Reply ready');
    // A sleeping renderer can reply after preferences, the active
    // account or a per-conversation opt-out have changed. Commit only
    // against the live policy and the original foreground tab.
    async function recheck(){
      const origin=await current();
      if(origin?.id!==front.id||origin.incognito)return;
      const fresh=(await resolve(db,first)).info;
      if(!fresh||fresh.visible||fresh.state!==first.state)return;
      const [policy,scopePrefs,active]=await Promise.all([
        globalPreferences(),conversationOptions(first.channel),current()
      ]);
      if(ports.size||!active||active.id!==front.id||active.incognito||quiet(policy)||
         (db.pages[active.id]?.owner||db.owner)!==r.owner||
         !(urgent(first)?policy.attention:first.ring??policy.autoNotify))return;
      const label=!multi&&prefs.titles&&policy.titles&&!scopePrefs.noStore?fresh.notificationTitle:'';
      return {message:label||'Turndeck'};
    }
    const notice={id:noticeId+'-'+crypto.randomUUID(),owner:r.owner,ids:pending.map(x=>x.uid),at:now,uid:multi?'':first.uid};
    if(chrome.notifications&&await chrome.permissions.contains({permissions:['notifications']})){
      try{
        if(await chrome.notifications.getPermissionLevel()==='granted'){
          const allowed=await recheck();
          if(!allowed)return;
          await chrome.notifications.create(notice.id,{type:'basic',iconUrl:chrome.runtime.getURL('icon-128.png'),
            title,message:allowed.message,silent:true});
          db.notice=notice;await area.set({[key]:db});
          if(recent?.id)void chrome.notifications.clear(recent.id).catch(()=>{});
          return;
        }
      }catch{/* Permission can change between the check and creation. */}
    }
    const page=db.pages[front.id];
    if(page?.owner===r.owner&&await recheck())await send(page,'notice',null,{title,uid:multi?'':first.uid});
  }
  async function report(db,m,s){
    const tab=s.tab.id;
    const old=db.pages[tab];
    if(m.action==='detach'){
      if(old?.nonce===m.nonce&&old.doc===s.documentId){removePage(db,tab);await persist(db)}
      return {ok:true};
    }
    if(!valid(m.scope)||!valid(m.owner)||typeof m.nonce!=='string'||!m.nonce.length||m.nonce.length>80||!s.documentId||
      [m.prompt,m.reply].some(v=>v!==undefined&&(typeof v!=='string'||v.length>512))||
      m.ordinal!==undefined&&(!Number.isSafeInteger(m.ordinal)||m.ordinal<1||m.ordinal>1000000))return;
    const fresh=!old||old.doc!==s.documentId||old.nonce!==m.nonce||old.scope!==m.scope;
    if(fresh){
      if(old)removePage(db,tab);
      db.pages[tab]={tab,doc:s.documentId,nonce:m.nonce,scope:m.scope,owner:m.owner};
    }
    const ownerChanged=db.owner!==m.owner&&(tab===(await current())?.id||!db.owner);
    if(ownerChanged){
      db.owner=m.owner;
      if(db.notice?.owner!==db.owner){
        if(db.notice?.id)void chrome.notifications?.clear(db.notice.id).catch(()=>{});
        delete db.notice;
      }
    }
    const row=db.rows.findLast(r=>r.channel===m.scope&&r.prompt===m.prompt&&
      (r.reply===m.reply||!r.reply&&['running','ask'].includes(r.state)));
    if(m.action==='read'){
      if(row&&!row.seen&&!ports.size&&!row.deferred&&['done','failed'].includes(row.state)){
        row.seen=true;await persist(db);
      }
      return {ok:!ports.size};
    }
    if(m.action==='later'){
      if(!m.prompt||!m.reply||m.state!=='done')return;
      const item=row||makeRow(db,m,tab);
      item.deferred=!item.deferred;item.seen=!item.deferred;
      await persist(db);return {ok:true,deferred:item.deferred};
    }
    if(m.action==='probe')return {ok:true,deferred:!!row?.deferred};
    if(m.stopped&&m.state!=='running'){
      if(row){row.seen=true;row.state='failed';await persist(db)}
      return {ok:true};
    }
    if(!m.prompt||!['running','ask','done','failed'].includes(m.state)||m.state==='done'&&!m.reply){
      if(fresh||ownerChanged)await persist(db);
      return {ok:true};
    }
    // A first scan of a finished conversation is history, not a new event.
    if(!m.observed&&(!row||row.tab!==tab)&&m.state!=='running'&&m.state!=='ask'){
      if(fresh||ownerChanged)await persist(db);
      return {ok:true};
    }
    if(row&&row.state===m.state&&row.reply===m.reply){
      if(fresh||ownerChanged)await persist(db);
      return {ok:true};
    }
    if(row&&['failed','done'].includes(row.state)&&row.tab!==tab&&m.state==='running')return {ok:true};
    // A new confirmed reply version supersedes the old branch. Do not
    // transfer a one-shot bell or a return target between versions.
    if(m.reply)for(const old of db.rows){
      if(old!==row&&old.channel===m.scope&&old.prompt===m.prompt&&old.tab===tab&&old.reply!==m.reply)old.seen=true;
    }
    const item=row||makeRow(db,m,tab);
    if(row&&m.state==='running'&&['done','failed'].includes(row.state)){
      // Even if a site reuses a message id, a regeneration is a new reply.
      item.uid=crypto.randomUUID();item.started=Date.now();delete item.ring;
    }
    Object.assign(item,{tab,reply:m.reply,state:m.state,stamp:Date.now(),seen:false,deferred:false});
    await persist(db);
    if(item.state!=='running')await announce(db,item);
    return {ok:true};
  }
  function makeRow(db,m,tab){
    const item={uid:crypto.randomUUID(),owner:m.owner,channel:m.scope,prompt:m.prompt,reply:m.reply,
      ordinal:m.ordinal,tab,state:m.state,stamp:Date.now(),started:Date.now()};
    db.rows.push(item);return item;
  }
  async function handle(m,s,fromPopup){
    const db=await load();
    if(!fromPopup&&['update','detach','later','probe','read'].includes(m.action))return report(db,m,s);
    const active=await current();
    if(!active||active.incognito)return {ok:false,tasks:[]};
    const page=db.pages[active.id],owner=page?.owner||db.owner;
    if(!fromPopup&&(active.id!==s.tab.id||!page||page.doc!==s.documentId||page.nonce!==m.nonce))return;
    const row=db.rows.find(r=>r.uid===m.uid&&r.owner===owner);
    let ok=false;
    if(m.action==='open'&&row)return {ok:await visit(db,row,active)};
    if(m.action==='return')return {ok:await goBack(db,active.id,owner)};
    if(m.action==='panel'){await chrome.action.openPopup();return {ok:true}}
    if(!fromPopup)return;
    if(m.action==='list')ok=true;
    if(m.action==='recheck'&&row){
      const {info}=await resolve(db,row);
      ok=!!info;
      if(info)await send(db.pages[row.tab],'rescan',null);
    }
    if(m.action==='ring'&&row?.state==='running'&&typeof m.ring==='boolean'&&
       (await resolve(db,row)).info?.state==='running'){row.ring=m.ring;ok=true}
    if((m.action==='seen'||m.action==='undo')&&Array.isArray(m.ids)){
      for(const r of db.rows)if(r.owner===owner&&m.ids.includes(r.uid)&&r.state==='done'){
        if(m.action==='seen'&&(!r.deferred||m.ids.length===1)&&!r.seen){
          r.undo={until:Date.now()+8000,deferred:r.deferred};r.seen=true;r.deferred=false;ok=true;
        }else if(m.action==='undo'&&r.seen&&r.undo?.until>Date.now()){
          r.seen=false;r.deferred=r.undo.deferred;delete r.undo;ok=true;
        }
      }
    }
    if(ok&&m.action!=='list'){
      await persist(db);
      if(m.action==='seen'||m.action==='undo'){
        for(const r of db.rows.filter(r=>r.owner===owner&&m.ids.includes(r.uid)&&r.state==='done'))
          for(const target of Object.values(db.pages))if(target.scope===r.channel)
            void send(target,'mark',r,{seen:r.seen,deferred:!!r.deferred});
      }
    }
    return list(db,owner,active,ok);
  }
  const serial=fn=>run('activity',fn);
  chrome.runtime.onMessage.addListener((m,s,reply)=>{
    if(m?.op!=='activity'||s.id!==chrome.runtime.id||s.tab?.incognito)return;
    const fromPopup=isPopup(s);
    if(!fromPopup&&(!s.tab||s.frameId!==0||!s.url?.startsWith('https://chatgpt.com/')))return;
    serial(()=>handle(m,s,fromPopup)).then(reply,()=>reply({ok:false,tasks:[]}));
    return true;
  });
  function forget(id,externalOnly=false){
    serial(async()=>{
      const db=await load();
      if(externalOnly&&db.pages[id])return;
      if(!db.pages[id]&&!db.stack.some(b=>b.tab===id||b.target===id))return;
      removePage(db,id);await persist(db);
    }).catch(()=>{});
  }
  chrome.tabs.onRemoved.addListener(id=>forget(id));
  chrome.tabs.onUpdated.addListener((id,change)=>{if(change.status==='loading')forget(id,true)});
  // A fresh permission grant can expose the API after this worker started.
  let listening=false;
  function listen(){
    if(!chrome.notifications||listening)return;
    listening=true;
    chrome.notifications.onClicked.addListener(id=>{
      if(!id.startsWith(noticeId+'-'))return;
      serial(async()=>{
        const db=await load(),n=db.notice,tab=await current();
        if(!n||n.id!==id||!tab||tab.incognito||(db.pages[tab.id]?.owner||db.owner)!==n.owner||quiet(await globalPreferences()))return;
        const r=db.rows.find(x=>x.uid===n.uid&&x.owner===n.owner);
        if(!r||!await visit(db,r,tab))await chrome.action.openPopup();
      }).catch(()=>{});
    });
  }
  chrome.permissions.onRemoved?.addListener(changes=>{
    if(changes.permissions?.includes('notifications'))listening=false;
  });
  listen();chrome.permissions.onAdded.addListener(listen);
})();
