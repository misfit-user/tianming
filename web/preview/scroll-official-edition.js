/* Isolated experiment: prove that a generated official script and the startup
 * metadata are the same edition. No app state, networking, or script execution.
 */
(function(w,make){
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports=make();
  else(w.TM=w.TM||{}).ScrollOfficialEdition=make();
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
  const mismatch=detail=>Object.assign(Error('官方底稿版本不一致（'+detail+'），当前案卷未更改。'),{code:'official-source-version-mismatch'});
  function bind(meta,entry) {
    if(!meta||!entry||meta.summary?.id!==entry.id||meta.source!==entry.source||
        !hex(meta.sourceSha256)||meta.sourceSha256!==entry.sourceSha256)
      throw mismatch('启动摘要与正式卷来源不符');
    if(!hex(entry.sha256)||!Number.isSafeInteger(entry.bytes)||entry.bytes<=0||
        !/^scenarios\/[A-Za-z0-9_-]+\.js$/.test(entry.builtinScript||'')||entry.scriptUrl!==entry.builtinScript)
      throw mismatch('正式卷清单缺少可核对的文件信息');
    // Capture only facts generated in the same build. Never hash the JSON
    // after parsing and claim that it is the original source or emitted JS.
    return Object.freeze({id:entry.id,path:entry.builtinScript,length:entry.bytes,sha256:entry.sha256,
      originalPath:entry.source,originalHash:entry.sourceSha256});
  }
  function checkBytes(ticket,length,sha256) {
    if(!ticket||length!==ticket.length||!hex(sha256)||sha256!==ticket.sha256)
      throw mismatch('所取正文与同版生成文件不同');
    return ticket;
  }
  async function readSmall({meta,entry,read,digest,isCurrent,signal}={}) {
    const active=()=>{
      if(signal?.aborted)throw Object.assign(Error('已取消打开，当前案卷未更改。'),{code:'project-cancelled'});
      if(typeof isCurrent!=='function'||!isCurrent())
        throw Object.assign(Error('当前案卷已变化，未打开另一卷。'),{code:'official-source-stale'});
    };
    active();
    const ticket=bind(meta,entry);
    if(typeof read!=='function'||typeof digest!=='function')throw mismatch('缺少来源校验');
    // This bounded prototype uses an owned small byte copy to prove that
    // verification and later consumption can share the exact same bytes.
    // Large production scripts need a separately measured Worker design.
    if(ticket.length>256*1024)throw mismatch('此实验只核对小卷夹具的正文');
    const raw=await read(ticket.path,{signal});
    active();
    if(!(raw instanceof Uint8Array)||raw.byteLength!==ticket.length)throw mismatch('正文长度不符');
    const owned=new Uint8Array(raw);
    const sha=await digest(owned);
    active();
    checkBytes(ticket,owned.byteLength,sha);
    return {ticket,bytes:owned};
  }
  return Object.freeze({bind,checkBytes,readSmall});
});
