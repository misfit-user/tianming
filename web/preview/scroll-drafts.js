// 只处理本机自动草稿的分层；不改变正式案卷、原生导出或旧版完整草稿。
(function(global){
  'use strict';
  const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const count = v => v && (Array.isArray(v.regions) ? v.regions.length : -1);
  const keys = ['map','mapData'];
  // 输入仅来自已与活动对象脱离的历史快照。不可对仍可原位修改的地图使用引用比较。
  function plan(payload,memo) {
    if (!object(payload.scenario) || !object(payload.original) || !global.crypto?.randomUUID ||
        !keys.some(k=>count(payload.scenario[k])>=100)) return null;
    const refs = [], shells = [payload.scenario,payload.original].map(source=>{
      const shell = {...source};
      for (const key of keys) {
        const layer = Object.hasOwn(source,key) && object(source[key]) ? source[key] : null;
        refs.push(layer);
        if (layer) shell[key] = null; // 原处占位，恢复不改变 JSON 键序
      }
      return shell;
    });
    const reuse = !!memo && refs.every((r,i)=>r===memo.refs[i]);
    const token = reuse ? memo.token : global.crypto.randomUUID();
    const draft = {...payload,atlasRef:{token,shells,counts:refs.map(count)}};
    delete draft.scenario;
    delete draft.original;
    return {draft,token,refs,reuse};
  }
  function restore(draft,packet,id) {
    const ref = draft?.atlasRef;
    if (!ref || typeof ref.token !== 'string' || !ref.token || !Array.isArray(ref.shells) || ref.shells.length!==2 ||
        !packet || packet.id!==id || packet.token!==ref.token || !Array.isArray(packet.refs) || packet.refs.length!==4 ||
        !Array.isArray(ref.counts) || ref.counts.length!==4 || draft.scenario || draft.original) return null;
    const pair = ref.shells.map(shell=>object(shell) && {...shell});
    if (!pair[0] || !pair[1]) return null;
    for (let i=0;i<4;i++) {
      const obj = pair[i<2?0:1], key = keys[i%2], layer = packet.refs[i];
      if (count(layer)!==ref.counts[i]) return null;
      if (layer===null) continue;
      if (!object(layer) || obj[key]!==null) return null;
      obj[key] = layer;
    }
    if (!keys.some(k=>count(pair[0][k])>=100)) return null;
    const full = {...draft,scenario:pair[0],original:pair[1]};
    delete full.atlasRef;
    return full;
  }
  global.TM = global.TM || {};
  global.TM.ScrollDrafts = {plan,restore};
})(window);
