// 书卷只装入选中的官方源。脚本仍由构建器生成，file:// 也能用；不把 JSON 再复制进另一份包。
(function (global) {
  'use strict';
  const scripts = document.getElementById('tm-official-sources')?.content.querySelectorAll('script[src]');
  if (!scripts || scripts.length !== 4) return;
  const sources = {
    tianqi7: ['sc-tianqi7-1627', scripts[0]],
    shaosong: ['sc-jianyan1-1127-shaosong', scripts[1]],
    tang840: ['sc-tang840-840', scripts[2]]
  };
  const pending = new Map(), owned = new Set(), keys = new Map();
  let keepAll = false, preparing = null;
  function install(tag) {
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.onload = () => { script.remove(); resolve(); };
      script.onerror = () => { script.remove(); reject(Error('未能读取内置卷。请核对文件是否齐全后重试。')); };
      // 必须使用本页固定清单；不接收剧本、链接参数或导入文件指定的路径。
      script.src = tag.getAttribute('src');
      document.head.append(script);
    });
  }
  async function source(key) {
    if (!Object.hasOwn(sources,key)) throw Error('未收录这份内置卷。');
    if (global.P) throw Error('请在独立工坊中打开内置卷。');
    const [id,tag] = sources[key];
    if (!global.TMOfficialScenarioBuiltins?.[id]) {
      if (!pending.has(key)) pending.set(key,install(tag).then(()=>owned.add(key)).finally(()=>pending.delete(key)));
      await pending.get(key);
    }
    const value = global.TMOfficialScenarioBuiltins?.[id];
    if (value?.id !== id) throw Error('内置卷来源与所选剧本不符，原卷未动。');
    keys.set(key,new Set(Object.keys(value)));
    return value;
  }
  // http(s) 上首选独立线程；file:、旧壳、已注入的源和专业表单仍用同一份固定脚本。
  // 线程只做静态资源读取。取消 / 超时即销毁，不持有草稿，也不在后台提交文档。
  function readAlone(key,signal) {
    const [id,tag] = sources[key], url = new URL(tag.getAttribute('src'), document.baseURI);
    const largeOfficial = key === 'tang840' || key === 'shaosong';
    return new Promise((resolve,reject) => {
      let reader;
      try { reader = new Worker('scroll-archive-worker.js?v=2'); }
      catch (_) { resolve(null); return; }
      const timer = setTimeout(()=>stop(null),60000);
      function cancel() { stop(null,true); }
      function stop(scenario,aborted) {
        if (!reader) return;
        reader.terminate(); reader=null;
        signal?.removeEventListener('abort',cancel);
        clearTimeout(timer);
        if (aborted) reject(Object.assign(Error('已取消打开，原卷未变。'),{code:'project-cancelled'}));
        else if (!scenario && largeOfficial) {
          // 已启动独立读卷但失败了：不要再把巨型脚本塞给仍保有当前卷的主页面。
          // 未支持 Worker / 文件协议仍走原兼容路径，取消开卷的处理也不变。
          reject(Object.assign(Error('大卷后台读取未完成。当前案卷保留，可重试；如重复失败，可先保存、合卷，再打开。'),
            {code:'official-worker-failed'}));
        } else resolve(scenario);
      }
      reader.onmessage = ({data}) => stop(data.source?.id === id ? data.source : null);
      reader.onmessageerror = () => stop(null);
      reader.onerror = () => stop(null);
      if (signal?.aborted) { cancel(); return; }
      signal?.addEventListener('abort',cancel,{once:true});
      try { reader.postMessage({key,id,version:url.search}); }
      catch (_) { stop(null); }
    });
  }
  async function withSource(key, use,signal) {
    if (!keepAll && !global.P && Object.hasOwn(sources,key) &&
        !global.TMOfficialScenarioBuiltins?.[sources[key][0]] &&
        /^https?:$/.test(global.location.protocol) && typeof Worker === 'function') {
      const copy = await readAlone(key,signal);
      if (copy) {
        keys.set(key,new Set(Object.keys(copy)));
        return use(copy,true);
      }
    }
    const value = await source(key);
    try { return use(value); }
    finally {
      // 只释放本工作台临时装入的注册项；不会删改外部预装、专业编辑或正在对照的来源。
      if (!keepAll && owned.has(key) && global.TMOfficialScenarioBuiltins[value.id] === value) {
        delete global.TMOfficialScenarioBuiltins[value.id];
        owned.delete(key);
      }
    }
  }
  function all() {
    if (global.TM_OFFICIAL_SCENARIOS) return Promise.resolve();
    if (preparing) return preparing;
    keepAll = true;
    preparing = (async () => {
      for (const key of Object.keys(sources)) await source(key);
      await install(scripts[3]);
      if (!global.TM_OFFICIAL_SCENARIOS) throw Error('原卷对照表未能装入，请重试。');
    })().finally(()=>{preparing=null;});
    return preparing;
  }
  global.TM = global.TM || {};
  global.TM.ScrollSources = {withSource,all,has:key=>Object.hasOwn(sources,key),
    builtInId:id=>!!id&&Object.values(sources).some(row=>row[0]===id),
    officialKey:id=>typeof id==='string'&&Object.keys(sources).find(key=>sources[key][0]===id)||'',
    provenance:(key,field)=>keys.get(key)?.has(field)};
})(window);
