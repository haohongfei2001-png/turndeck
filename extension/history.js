// Imported by session.js in the extension worker only. No page-origin data
// store, networking, HTML interpretation, cookies or draft records here.
// A body and its searchable question become visible in one transaction.
historyStore=(()=>{
  const initial=()=>({mode:'session',limit:128*1024*1024,used:0,count:0,historyEpoch:'initial'});
  const error=code=>({ok:false,error:code});
  const failure=e=>error(e?.name==='QuotaExceededError'?'quota':'storage');
  const id=x=>typeof x==='string'&&x.length>0&&x.length<=2048;
  const range=(...key)=>IDBKeyRange.bound(key,[...key,[]]);
  let connection;
  function open(){
    return connection??=new Promise((resolve,reject)=>{
      const req=indexedDB.open('TurndeckHistory',1);
      req.onupgradeneeded=()=>{
        const db=req.result;
        db.createObjectStore('state');
        db.createObjectStore('index').createIndex('recent','seen');
        db.createObjectStore('bodies');
      };
      req.onsuccess=()=>{
        const db=req.result;
        db.onversionchange=()=>{connection=undefined;db.close()};
        db.onclose=()=>{connection=undefined};
        resolve(db);
      };
      req.onerror=()=>{connection=undefined;reject(req.error)};
    });
  }
  const read=req=>new Promise((resolve,reject)=>{
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
  async function transaction(names,write,action){
    const db=await open(),tx=db.transaction(['state',...names],write?'readwrite':'readonly');
    const finished=new Promise((resolve,reject)=>{
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error||Error('History transaction aborted'));
    });
    try{
      const state=tx.objectStore('state'),data=(await read(state.get('policy')))??initial();
      const result=await action({state,data,index:names.includes('index')&&tx.objectStore('index'),
        bodies:names.includes('bodies')&&tx.objectStore('bodies')});
      await finished;
      return result;
    }catch(e){
      try{tx.abort()}catch{}
      await finished.catch(()=>{});
      throw e;
    }
  }
  const status=()=>transaction([],false,({data})=>({ok:true,...data}));
  const has=scope=>transaction(['index'],false,async({index})=>
    (await read(index.count(range(scope))))>0);
  const invalidate=scope=>transaction([],true,({state})=>{state.delete(scope)});
  const stores=['index','bodies'];
  const stamp=(state,nonce)=>state.historyEpoch+'.'+nonce;
  // Individual scopes use independent, revocable capabilities. Clearing
  // removes even that scope's nonce. Sleeping pages cannot repopulate it.
  const clear=(scope,epoch)=>transaction(stores,true,async({state,data,index,bodies})=>{
    if(scope){
      if(epoch!==undefined){
        const nonce=await read(state.get(scope));
        if(data.mode==='session'?epoch!==data.historyEpoch:!nonce||epoch!==stamp(data,nonce))return error('stale');
      }
      const keys=range(scope),items=await read(index.getAll(keys));
      for(const item of items)data.used-=item.bytes;
      data.count-=items.length;
      index.delete(keys);bodies.delete(keys);state.delete(scope);
    }else{
      if(epoch!==undefined&&epoch!==data.historyEpoch)return error('stale');
      data.used=data.count=0;data.historyEpoch=crypto.randomUUID();
      state.clear();index.clear();bodies.clear();
    }
    state.put(data,'policy');
    return {ok:true,...data};
  });
  // All removals and replacements share the transaction. If the browser
  // refuses a write, *none* of the previously saved answers are evicted.
  async function trim({index,bodies,data}){
    if(data.mode!=='limited'||data.used<=data.limit)return;
    // Bound each metadata read even on a large downgrade. Both requests
    // use the same index and snapshot, including the tie-break by primary key.
    const recent=index.index('recent');
    while(data.used>data.limit){
      const [keys,rows]=await Promise.all([read(recent.getAllKeys(null,128)),read(recent.getAll(null,128))]);
      if(!rows.length)throw Error('Inconsistent history size');
      for(let i=0;i<rows.length&&data.used>data.limit;i++){
        data.used-=rows[i].bytes;data.count--;
        bodies.delete(keys[i]);index.delete(keys[i]);
      }
    }
  }
  const configure=message=>transaction(stores,true,async ctx=>{
    const {state,data}=ctx,{mode,limit=data.limit,historyEpoch,confirmed}=message;
    if(historyEpoch!==data.historyEpoch)return error('stale');
    if(!['session','limited','forever'].includes(mode)||!Number.isSafeInteger(limit)||limit<1)
      return error('invalid');
    if(mode===data.mode&&limit===data.limit)return {ok:true,...data};
    if(confirmed!==true)return error('confirmation');
    if(mode==='limited'&&data.used>limit&&message.allowTrim!==true)return error('stale');
    data.historyEpoch=crypto.randomUUID();data.mode=mode;data.limit=limit;
    await trim(ctx);
    state.put(data,'policy');
    return {ok:true,...data};
  });
  function metadata({prompt,reply,question,version,prev,next}){
    return {prompt,reply,question,version,prev,next};
  }
  function valid(item){
    return item&&id(item.prompt)&&id(item.reply)&&id(item.version)&&
      [item.prev,item.next].every(x=>x===null||id(x)&&x!==item.prompt)&&
      typeof item.question==='string'&&!!item.question.trim()&&
      typeof item.body==='string'&&!!item.body.trim()&&Number.isFinite(item.at)&&item.at>=0;
  }
  async function list(scope,branch,resume){
    // Existing readers only need a shared snapshot. Only the very first
    // reader of a scope competes for the lock that issues its capability.
    const snapshot=write=>transaction(resume?stores:['index'],write,async({state,data,index,bodies})=>{
      if(data.mode==='session')return {ok:true,mode:data.mode,historyEpoch:data.historyEpoch,items:[]};
      let nonce=await read(state.get(scope));
      if(!nonce&&!write)return null;
      if(!nonce){nonce=crypto.randomUUID();state.put(nonce,scope)}
      // The bookmark and its manifest must describe the same snapshot.
      const [items,body]=await Promise.all([read(index.getAll(range(scope,branch))),
        resume&&read(bodies.get([scope,branch,resume.prompt]))]);
      const row=resume&&items.find(r=>r.prompt===resume.prompt&&r.reply===resume.reply);
      const item=row&&valid({...row,body})?{...metadata(row),body,at:row.at}:undefined;
      return {ok:true,mode:data.mode,historyEpoch:stamp(data,nonce),items:items.map(metadata),item};
    });
    return await snapshot(false)??snapshot(true);
  }
  async function authorised({state,data},m){
    if(data.mode==='session')return false;
    const nonce=await read(state.get(m.scope));
    return !!nonce&&m.historyEpoch===stamp(data,nonce);
  }
  // One read-only transaction per small viewport slice. Bound bytes as
  // well as rows, even when the first answer is too large to speculate on.
  async function windowRows(m){
    if(!Array.isArray(m.near)||m.near.length>=12)return error('invalid');
    const wanted=[m,...m.near];
    if(!wanted.every(r=>id(r?.prompt)&&id(r.version))||
       new Set(wanted.map(r=>r.prompt)).size!==wanted.length)return error('invalid');
    return transaction(stores,false,async ctx=>{
      if(!await authorised(ctx,m))return error('stale');
      const keys=wanted.map(r=>[m.scope,m.branch,r.prompt]);
      const meta=await Promise.all(keys.map(k=>read(ctx.index.get(k))));
      let left=1024*1024;
      const rows=await Promise.all(meta.map(async(row,i)=>{
        if(!row||row.version!==wanted[i].version||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>left)return;
        left-=row.bytes;
        const body=await read(ctx.bodies.get(keys[i]));
        if(valid({...row,body}))return {...metadata(row),body,at:row.at};
      }));
      return {ok:true,rows:rows.filter(Boolean)};
    });
  }
  function touch(m){
    return transaction(['index'],true,async ctx=>{
      if(!await authorised(ctx,m))return error('stale');
      const key=[m.scope,m.branch,m.prompt],row=await read(ctx.index.get(key));
      if(row?.version!==m.version)return error('missing');
      ctx.index.put({...row,seen:Date.now()},key);
      return {ok:true};
    });
  }
  async function get(m){
    const key=[m.scope,m.branch,m.prompt];
    const result=await transaction(stores,false,async ctx=>{
      if(!await authorised(ctx,m))return error('stale');
      const [row,body]=await Promise.all([read(ctx.index.get(key)),read(ctx.bodies.get(key))]);
      if(!row||row.version!==m.version||!valid({...row,body}))return error('missing');
      return {ok:true,item:{...metadata(row),body,at:row.at}};
    });
    // Updating recency is best effort. A full disk must not block reads, and
    // a late access marker must never resurrect a deleted or replaced record.
    if(result.ok&&!m.preview)void touch(m).catch(()=>{});
    return result;
  }
  async function put(m){
    const items=m.items;
    if(!Array.isArray(items)||!items.length||!items.every(valid)||
      new Set(items.map(item=>item.prompt)).size!==items.length)return error('invalid');
    const keys=items.map(item=>[m.scope,m.branch,item.prompt]);
    return transaction(stores,true,async ctx=>{
      if(!await authorised(ctx,m))return error('stale');
      const {state,data,index,bodies}=ctx;
      const prior=await Promise.all(keys.map(key=>read(index.get(key))));
      // A matching manifest does not prove the body survived. Inspect only
      // confirmed remounts and retransmits, never all historical answers.
      const existing=await Promise.all(items.map((item,i)=>{
        const old=prior[i];
        if(old?.version===item.version&&(item.verifyOnly||old.at===item.at))return read(bodies.get(keys[i]));
      }));
      const encoder=new TextEncoder(),updates=[];
      let size=0;
      for(let i=0;i<items.length;i++){
        const item=items[i],old=prior[i],key=keys[i];
        const same=old&&old.version===item.version&&old.reply===item.reply&&old.question===item.question;
        if(item.verifyOnly){
          // Never undo eviction or a newer branch. A repair preserves the
          // original timestamp, links, byte count and recency.
          if(same&&existing[i]!==item.body)bodies.put(item.body,key);
          continue;
        }
        if(old&&(old.at>item.at||old.at===item.at&&!same))continue;
        const row=metadata(item);
        if(old?.question===item.question)row.prev??=old.prev;
        if(same)row.next??=old.next;
        if(same&&old.at===item.at&&row.prev===old.prev&&row.next===old.next&&existing[i]===item.body)continue;
        // Logical UTF-8 bytes of serialized metadata, key and structured body.
        const bytes=encoder.encode(JSON.stringify([key,row])).length+encoder.encode(item.body).length;
        size+=bytes;
        updates.push({key,row:{...row,bytes,at:item.at},body:item.body,old});
      }
      if(data.mode==='limited'&&size>data.limit)return error('quota');
      if(!updates.length)return {ok:true,stored:0};
      // Leave pending keys out of the LRU cursor, even on clock ties.
      for(const {key,old} of updates)if(old){
        data.used-=old.bytes;data.count--;index.delete(key);
      }
      data.used+=size;data.count+=updates.length;
      await trim(ctx);
      const seen=Date.now();
      for(const {key,row,body} of updates){
        index.put({...row,seen},key);bodies.put(body,key);
      }
      state.put(data,'policy');
      return {ok:true,stored:updates.length};
    });
  }
  async function content(m){
    if(!id(m.branch))return error('invalid');
    if(m.action==='index'){
      if(m.resume!==undefined&&(!id(m.resume?.prompt)||!id(m.resume.reply)))return error('invalid');
      return list(m.scope,m.branch,m.resume);
    }
    if(m.action==='touch'&&id(m.prompt)&&id(m.version))return touch(m);
    if(m.action==='get'&&m.near!==undefined)return windowRows(m);
    if(m.action==='get'&&id(m.prompt)&&id(m.version))return get(m);
    if(m.action==='put')return put(m);
    if(m.action==='clear-scope'&&m.confirmed===true&&id(m.historyEpoch)){
      const result=await clear(m.scope,m.historyEpoch);
      return result.ok?{ok:true}:result;
    }
    return error('invalid');
  }
  return {status,has,configure,clear,invalidate,content,failure};
})();
