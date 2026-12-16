// 案卷库的单卷只读入口：不启动编辑器、不触碰自动草稿，也不携带游戏状态。
(function() {
  'use strict';
  const $=id=>document.getElementById(id);
  const owner=window.TM?.ProjectAssets;
  let file=null, row=null, busy=false, task=null;
  const clock=value=>{
    const date=new Date(value);
    return value && Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN',{hour12:false}) : '';
  };
  function label(message,tone='') {
    $('hint').textContent=message;
    $('hint').dataset.tone=tone;
  }
  function clear() {
    if (task) { task.worker.terminate(); clearTimeout(task.timer); task=null; }
    row?.removeAttribute('aria-current');
    row=null;file=null;
    $('card').hidden=true;
    $('ok').hidden=true;
    $('ok').querySelector('details').open=false;
    $('reading').hidden=true;
    $('outcome').textContent='';
    setBusy(false);
  }
  function setBusy(next) {
    busy=next;
    $('reload').disabled=next;
    for (const b of $('list').children) b.disabled=next;
  }
  function entry(key,meta) {
    const button=document.createElement('button');
    button.type='button';button.className='row';
    const who=document.createElement('span'),title=document.createElement('b'),stamp=document.createElement('small');
    const call=document.createElement('em');
    title.textContent=typeof meta?.name==='string'?meta.name:'未列入索引的案卷';
    stamp.textContent=[clock(meta?.updatedAt),key.slice(-12)].filter(Boolean).join(' · ');
    call.textContent='核对 ›';
    who.append(title,stamp);button.append(who,call);button.title=key;
    button.addEventListener('click',()=>load(key,button));
    $('list').append(button);
  }
  async function lookup() {
    if (busy) return;
    clear();
    $('list').replaceChildren();
    $('count').textContent='';
    label('正在读取本机索引…');
    setBusy(true);
    try {
      if (!owner?.archiveIndex || !window.TM?.fileExport?.saveJsonParts) return label('缺少本机核验组件，请确认已完整解压。','error');
      if (!['http:','https:'].includes(location.protocol) || window.TM.fileExport.isNative())
        return label('当前入口不支持独立案卷库。请回到保存时的工坊直接导出。','error');
      const {keys,metas}=await owner.archiveIndex();
      let stored=[];
      try {
        const source=JSON.parse(localStorage.getItem('tm.scenarioEditorReset.projectLibrary.v1') || '[]');
        if (Array.isArray(source)) stored=source;
      } catch (_) { /* 索引仅作导航，缺失时列出可核验的项目键。 */ }
      const hints=new Map();
      for (const meta of [...stored,...metas]) if (meta?.id && !hints.has(meta.id)) hints.set(meta.id,meta);
      const ts=key=>Date.parse(hints.get(key)?.updatedAt)||0;
      keys.sort((a,b)=>ts(b)-ts(a));
      $('count').textContent=keys.length+' 卷';
      for (const key of keys) entry(key,hints.get(key));
      label(keys.length?'选一卷，核对库中的实际修订后再下载。':'这里还没有可以核对的案卷。');
    } catch (_) { label('无法读取本机索引。请用保存时的浏览器和地址重试，并确认解压完整、本机存储可用。','error'); }
    finally { setBusy(false); }
  }
  function stop(note,tone='') {
    const last=row;
    clear();label(note,tone);last?.focus();
  }
  function load(key,button) {
    if (busy) return;
    clear();setBusy(true);
    row=button;
    row.setAttribute('aria-current','true');
    $('reading').hidden=$('card').hidden=false;
    label('正在核对 '+key.slice(-12)+'…');
    $('cancel').focus();
    let worker;
    try { worker=new Worker('preview/scroll-proof-worker.js?v=2'); }
    catch (_) { return stop('浏览器未能启动核验组件。请回到原工坊直接导出。','error'); }
    const timer=setTimeout(()=>{
      if (task?.worker===worker) stop('读取时间过长，已停止核对。原案卷未变，可重试。','error');
    },120000);
    task={worker,timer};
    const problem=()=>{if (task?.worker===worker) stop('无法核对，请确认文件已完整解压并关闭其他工坊页面后重试。','error');};
    worker.onmessageerror=worker.onerror=problem;
    worker.onmessage=({data})=>{
      if (task?.worker!==worker) return;
      if (data?.error) return stop(data.error,'error');
      const shell=data?.shell, root=shell?.workbenchRoot;
      if (shell?.id!==key || !Number.isSafeInteger(root?.revision) || root.revision<1 ||
          !/^[a-f0-9]{64}$/.test(root.worldHash) || !(data.file instanceof Blob) ||
          !data.file.size || data.file.size>owner.maxBytes) return problem();
      clearTimeout(timer);worker.terminate();task=null;
      file=data;
      const stamp=clock(shell.updatedAt);
      $('title').textContent=shell.name || shell.scenarioName;
      const size=data.file.size, amount=size>=1048576?(size/1048576).toFixed(2)+'\u00a0MiB':size>=1024?(size/1024).toFixed(1)+'\u00a0KiB':size+' 字节';
      $('revision').textContent=['修订 '+root.revision,stamp,amount].filter(Boolean).join(' · ');
      $('identity').textContent=key;
      $('digest').textContent=root.worldHash;
      $('reading').hidden=true;$('ok').hidden=false;
      setBusy(false);label('正文摘要与案卷修订一致。','pass');
      $('save').focus();
    };
    try { worker.postMessage({id:key,action:'archive'}); }
    catch (_) { problem(); }
  }
  async function download() {
    const source=file;
    if (!source || busy) return;
    const {shell}=source;
    const label=(shell.name || shell.scenarioName || '天命').slice(0,64).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_');
    const name='天命-'+label+'-修订'+shell.workbenchRoot.revision+'.json';
    try {
      await window.TM.fileExport.saveJsonParts([source.file],name);
      if (file===source) $('outcome').textContent='已请求下载。请在浏览器下载列表确认文件完整。';
    } catch (_) { if (file===source) $('outcome').textContent='浏览器没有接收下载。请检查下载权限与剩余空间后重试。'; }
  }
  $('reload').onclick=lookup;
  $('cancel').onclick=()=>stop('已停止核对，原案卷未变。');
  $('release').onclick=()=>stop('已释放这一份下载副本。案卷仍在库中。');
  $('save').onclick=download;
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',e=>{if(e.persisted)lookup();});
  lookup();
})();
