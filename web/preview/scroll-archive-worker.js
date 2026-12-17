// 只在临时线程中解析官方生成脚本。关闭线程后不把几十兆的 JS 源文、
// 字面量和注册表常驻在作者页面；消息里的剧本已由浏览器结构化复制。
'use strict';
const paths = {
  tianqi7:'../scenarios/tianqi7-1627.js',
  shaosong:'../scenarios/shaosong-jianyan-1127.js',
  tang840:'../scenarios/tang840-840.js'
};
self.onmessage = ({data}) => {
  try {
    const {key,id,version} = data;
    if (!Object.hasOwn(paths,key) || !/^(?:\?v=[\w.-]+)?$/.test(version)) throw Error();
    importScripts(paths[key] + version);
    const source = self.TMOfficialScenarioBuiltins?.[id];
    if (!source || source.id !== id) throw Error();
    // 合并后再结构化传递；浏览器保留同一消息的共享引用，少搬两套坐标。
    try {importScripts('scroll-atlas-memory.js?v=workshop-equal-rails');self.TM.ScrollAtlasMemory.compact(source,true);}catch(_){}
    self.postMessage({source});
  } catch (_) {
    self.postMessage({error:true});
  } finally {
    self.close();
  }
};
