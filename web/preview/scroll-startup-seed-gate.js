/* Experimental seam: load a complete compatibility seed without changing an open document.
 * Deliberately not included by production HTML. Public routing still uses the full legacy seed.
 */
(function(g,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else(g.TM=g.TM||{}).ScrollStartupSeedGate=api;
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const keys=['sourceSha256','source','summary','blueprint'];
  const own=(x,k)=>!!x&&Object.hasOwn(x,k);
  const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
  const err=(text,code)=>Object.assign(Error(text),{code});
  // Scope the future experiment to explicitly chosen HTTP(S) authoring shells.
  // file://, no Worker, direct professional UI and old/default URLs stay on the known full seed.
  function shell({protocol,search,WorkerType}={}) {
    const q=new URLSearchParams(search);
    return (protocol==='https:'||protocol==='http:')&&typeof WorkerType==='function'&&
      q.get('tmWorkshop')==='scroll'&&q.get('from')==='title'&&q.get('tmStartupSeed')==='1'
      ?'experimental-scroll':'legacy-full';
  }
  function inspect(meta,source) {
    const mismatch=()=>err('兼容底稿与当前启动资料不符，未更改案卷。','startup-seed-mismatch');
    if(!object(meta)||!object(source)||!/^[a-f0-9]{64}$/.test(meta.sourceSha256||'')||
        typeof meta.source!=='string'||!meta.source||typeof meta.summary?.id!=='string'||
        !Array.isArray(meta.blueprint?.modules)||!meta.blueprint.modules.length||
        !Array.isArray(meta.summary.keys)||!meta.summary.keys.length||
        !object(source.scenario)||source.scenario.id!==meta.summary.id||
        meta.summary.keys.some(k=>typeof k!=='string'||!own(source.scenario,k)))throw mismatch();
    // Compare the actual generator provenance and metadata. The SHA refers to
    // the official input JSON, not to JSON.stringify of the expanded document.
    for(const k of keys)
      if(!own(meta,k)||!own(source,k)||JSON.stringify(meta[k])!==JSON.stringify(source[k]))throw mismatch();
    return source.scenario;
  }
  function guardedRead(read,signal,active) {
    return new Promise((resolve,reject)=>{
      let done=false;
      const settle=(fn,value)=>{if(done)return;done=true;signal?.removeEventListener('abort',cancel);fn(value);};
      const cancel=()=>settle(reject,err('已取消读取，原案卷未变。','project-cancelled'));
      if(signal?.aborted){cancel();return;}
      signal?.addEventListener('abort',cancel,{once:true});
      Promise.resolve().then(()=>{active();return read({signal});}).then(
        value=>settle(resolve,value),problem=>settle(reject,problem));
    });
  }
  function create(meta) {
    let published=null, epoch=0;
    async function ensure({read,isCurrent,signal,validate}={}) {
      if(typeof read!=='function'||typeof isCurrent!=='function'||typeof validate!=='function')
        throw err('缺少已核实的读取来源、案卷租约或全文校验。','startup-seed-context');
      const ticket=++epoch;
      function active(){
        if(signal?.aborted)throw err('已取消读取，原案卷未变。','project-cancelled');
        if(ticket!==epoch||!isCurrent())throw err('等待期间案卷已有变化，未替换原内容。','startup-seed-stale');
      }
      active();
      if(published)return published;
      const full=await guardedRead(read,signal,active);
      active();
      const verified=inspect(meta,full);
      if(validate(verified)!==true)throw err('兼容底稿未通过全文校验，原案卷未变。','startup-seed-invalid');
      active();
      // One assignment after all checks. This closure owns only the legacy seed
      // pointer, never the active scenario, undo history, saved project, or draft.
      published=verified;
      return published;
    }
    return Object.freeze({ensure,peek:()=>published});
  }
  return Object.freeze({shell,inspect,create});
});
