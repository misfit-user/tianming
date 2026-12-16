// Pre-document rehearsal storage purpose only, not a setting, key or game grant.
(function(w){
  'use strict';
  const TM=w.TM=w.TM||{};
  const id=w.__tmRefereeOfflineShelf;
  const validId=typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
  const local=()=>validId&&w.location?.protocol==='http:'&&w.location.hostname==='tm-referee-'+id+'.localhost'&&
    Number(w.location.port)>=1024&&!w.tianming?.isDesktop&&!w.Capacitor?.isNativePlatform?.();
  const name=local()?id:'';
  const scopedStorage=()=>{
    const store=w.localStorage;
    if(!name)return store;
    const key=k=>'tm_referee_'+name+'_'+k;
    return {getItem:k=>store.getItem(key(k)),setItem:(k,v)=>store.setItem(key(k),v),removeItem:k=>store.removeItem(key(k))};
  };
  TM.RefereeRehearsalStorage=Object.freeze({name,local,scopedStorage,database:db=>name?db+'_referee_'+name:db});
})(typeof window!=='undefined'?window:globalThis);
