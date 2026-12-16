// 本地桌面定位。这里不保存剧本文字、搜索、审批状态、会话或任何连接信息。
(function (global) {
  'use strict';
  const TM=global.TM=global.TM||{}, BOOK='tm_scroll_desk_places_v1', PREFS='tm_scroll_desk_prefs_v1';
  const workKey=key=>typeof key==='string'&&/^work:work-[A-Za-z0-9_-]{7,115}$/.test(key);
  const revKey=key=>typeof key==='string'&&/^rev-[A-Za-z0-9_-]{8,116}$/.test(key);
  const ceil=(value,max)=>Number.isFinite(value)?Math.min(max,Math.max(0,Math.round(value))):0;
  const word=(value,max=160)=>['number','string'].includes(typeof value)
    && String(value).length<=max && !/[\u0000-\u001f\u007f]/.test(String(value)) ? String(value) : '';
  const savedGroups=['writing','records','simulation'];
  let memory={}, ready=null, persisted=Promise.resolve(), database=null;
  function read(key,fallback) {
    if(memory[key])return memory[key];
    try {
      const raw=global.localStorage.getItem(key);
      const parsed=raw&&JSON.parse(raw);
      return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:fallback;
    }catch(_){return fallback;}
  }
  function start() {
    if(ready)return ready;
    ready=new Promise(resolve=>{
      if(!global.indexedDB)return resolve();
      const timer=setTimeout(finish,850);
      let open,ended=false;
      function finish(){if(!ended){ended=true;clearTimeout(timer);resolve();}}
      try{open=global.indexedDB.open('tm-scroll-workbench-places',1);}catch(_){return finish();}
      open.onupgradeneeded=()=>{open.result.createObjectStore('local',{keyPath:'key'});};
      open.onerror=open.onblocked=finish;
      open.onsuccess=()=>{
        database=open.result;
        database.onversionchange=()=>{database?.close();database=null;};
        if(ended)return;
        try{
          const tx=database.transaction('local','readonly'), req=tx.objectStore('local').getAll();
          req.onsuccess=()=>{
            if(ended)return;
            for(const {key,value} of req.result)if((key===BOOK||key===PREFS)&&value&&typeof value==='object'&&!memory[key])
              memory[key]=value;
          };
          tx.oncomplete=tx.onabort=finish;
        }catch(_){finish();}
      };
    });
    return ready;
  }
  function write(key,value) {
    memory[key]=value;
    try { global.localStorage.setItem(key,JSON.stringify(value)); } catch(_) {}
    // Engine-local UI preferences stay readable if storage is disabled; when available
    // a compact, explicit transaction commits them promptly without an unload handler.
    persisted=persisted.then(start).then(()=>new Promise(done=>{
      if(!database)return done(false);
      let tx;
      try{tx=database.transaction('local','readwrite',{durability:'strict'});}
      catch(_){try{tx=database.transaction('local','readwrite');}catch(_){return done(false);}}
      tx.onabort=()=>done(false);tx.oncomplete=()=>done(true);
      try{tx.objectStore('local').put({key,value});}catch(_){tx.abort();}
    }));
  }
  function prefs(value) {
    const x=value||{};
    return {tucked:x.tucked===true,closed:savedGroups.filter(k=>Array.isArray(x.closed)&&x.closed.includes(k)),
      width:Number.isFinite(x.width)&&x.width>=286?Math.min(520,Math.floor(x.width)):0};
  }
  function bookmark(value) {
    if(!value||typeof value!=='object'||!word(value.module,64))return null;
    return {module:word(value.module,64),bucket:word(value.bucket,96),tab:ceil(value.tab,50),
      row:ceil(value.row,100000),id:word(value.id),admin:word(value.admin),
      revision:revKey(value.revision)?value.revision:'',list:ceil(value.list,220000),
      scroll:ceil(value.scroll,240000),tabScroll:ceil(value.tabScroll,12000)};
  }
  function recall(key) {
    if(!workKey(key))return null;
    return bookmark(read(BOOK,{}).places?.[key]?.view);
  }
  function remember(key,value) {
    const view=bookmark(value);if(!workKey(key)||!view)return false;
    const records=read(BOOK,{}).places||{}, previous=records[key];
    if(previous&&JSON.stringify(previous.view)===JSON.stringify(view))return true;
    const sorted=Object.entries(records).filter(([k,v])=>k!==key&&workKey(k)&&v&&bookmark(v.view))
      .sort((a,b)=>(Number(b[1].t)||0)-(Number(a[1].t)||0)).slice(0,31);
    const places=Object.fromEntries(sorted);places[key]={t:Date.now(),view};
    write(BOOK,{places});return true;
  }
  function identity(row) {
    return row&&Object.prototype.hasOwnProperty.call(row,'id')?word(row.id):'';
  }
  // A recorded ordinal can only be reused for an ID-less entry in the same
  // exact saved revision. With stable IDs, reordering cannot point to a neighbor.
  function recordIndex(rows,place,revision) {
    if(!Array.isArray(rows)||!place)return -1;
    if(place.id){
      let index=-1;
      for(let i=0;i<rows.length;i++)if(identity(rows[i])===place.id){if(index!==-1)return -1;index=i;}
      return index;
    }
    return revKey(revision)&&place.revision===revision&&Number.isSafeInteger(place.row)&&!!rows[place.row]?place.row:-1;
  }
  TM.ScrollDeskState={start,whenSaved:()=>persisted,readPrefs:()=>prefs(read(PREFS,{})),savePrefs:x=>write(PREFS,prefs(x)),remember,recall,identity,recordIndex};
  start();
})(typeof window==='undefined'?globalThis:window);
