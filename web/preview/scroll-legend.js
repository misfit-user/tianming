// 版图用色与显示名：只形成可核对的标注差异，不接管归属、人物、几何或派生边界。
// 官方卷的“晚唐”恰好把初始国名用作编号；编号不是显示名，改名决不能改编号。
(function(global){
  'use strict';
  const own=(o,k)=>o!=null && Object.hasOwn(o,k);
  const object=v=>!!v && typeof v==='object' && !Array.isArray(v);
  const solid=c=>typeof c==='string' && /^#[a-f0-9]{6}$/i.test(c);
  const text=v=>typeof v==='string' ? v : '';
  const labels=['label','name','scenarioFactionName'];
  const colours=['color','scenarioFactionColor'];
  const exists=v=>v!==undefined && v!==null && v!=='';
  const stable=v=>Number.isSafeInteger(v) || typeof v==='string' && v!=='' && !['__proto__','constructor','prototype'].includes(v);
  const keyEqual=(v,id)=>exists(v) && String(v)===String(id);
  function inspect(sc,index,property,proposed) {
    const result={changes:[],legends:0,regions:0,oldKeys:0,unmatched:0,starter:false,linked:false,colour:null};
    const list=sc?.factions, row=Array.isArray(list) && list[index];
    if (!object(row) || !Number.isInteger(index) || !['color','name'].includes(property)) return result;
    const name=text(row.name), id=row.id, colour=property==='color', old=row[property];
    const preview=proposed===undefined;
    const correctName=typeof proposed==='string' && proposed.trim() && !/[\u0000-\u001f]/.test(proposed);
    if (!preview && !(colour?solid(proposed):correctName)) throw Error(colour?'请使用六位十六进制色号。':'势力名称无效。');
    const match=value=>colour ? solid(value)&&solid(old)&&value.toLowerCase()===old.toLowerCase() : old && value===old;
    const stableId=stable(id) && list.filter(x=>keyEqual(x?.id,id)).length===1;
    const duplicate=!name || list.filter(x=>x?.name===name).length!==1;
    const collision=!preview && list.some(x=>x!==row && x?.name===proposed);
    function note(field,table,key,obj,names) {
      const deltas=[];
      for (const k of names) {
        if (!own(obj,k) || !match(obj[k]) || !preview && obj[k]===proposed) continue;
        deltas.push({k,from:obj[k],to:proposed});
      }
      if (deltas.length) {
        if (!preview) result.changes.push({field,table,key,deltas});
        if (table==='regions') result.regions++; else result.legends++;
      }
    }
    for (const field of ['map','mapData']) {
      const map=sc[field];
      if (!object(map)) continue;
      const table=map.factions, regions=Array.isArray(map.regions)?map.regions:[];
      if (Array.isArray(table) && map.source==='scenario-editor-reset-starter') {
        const slots=table.map((x,i)=>x?.key===name?i:-1).filter(i=>i>=0);
        if (!slots.length) continue;
        result.starter=true;
        const k=slots[0], legend=table[k];
        if (duplicate || slots.length!==1 || legend.label!==name || own(legend,'scenarioFactionId') ||
            !colour && (collision || !preview && table.some((x,i)=>k!==i && (x?.key===proposed || x?.label===proposed)))) {
          if (!preview) throw Error('模板舆图的势力键不唯一。请先核对名称和舆图归属。');
          result.unmatched++;continue;
        }
        // 只有原版模板用显示名作键。遇到补绘的地图或新增的所有权字段，不猜测、不迁移。
        if (!colour && regions.some(r=>!object(r) || ['owner','factionId','stableFactionId','controller','initialOwnerKey',
          'controllerKey','currentOwner','factionName','ownerName','initialOwner'].some(key=>own(r,key)) ||
          !preview && [r.ownerKey,r.currentOwnerKey].includes(proposed))) {
          if (!preview) throw Error('模板舆图已扩展。为避免改变归属，请在专业编辑中核对。');
          result.unmatched++;continue;
        }
        result.linked=true;result.colour ||= solid(legend.color)?legend.color:null;
        note(field,'factions',k,legend,colour?['color']:['label','key']);
        if (!colour) regions.forEach((r,i)=>{
          if (r.ownerKey===name || r.currentOwnerKey===name) {
            note(field,'regions',i,r,['ownerKey','currentOwnerKey']);
            result.oldKeys++;
          }
        });
        continue;
      }
      if (!stableId || !object(table) || !own(table,id)) continue;
      const legend=table[id];
      if (!object(legend) || !keyEqual(legend.scenarioFactionId,id) ||
          own(legend,'id') && !keyEqual(legend.id,id)) {
        result.unmatched++;continue;
      }
      if (!colour && collision && [...labels].some(key=>legend[key]===old))
        throw Error('此名称与其他势力重名，舆图标签无法区分。');
      result.linked=true;result.colour ||= solid(legend.color)?legend.color:null;
      note(field,'factions',String(id),legend,colour?colours:labels);
      regions.forEach((r,i)=>{
        if (!object(r) || !keyEqual(r.factionId,id) || !keyEqual(r.owner,id)) return;
        if (exists(r.currentOwner) && !keyEqual(r.currentOwner,id)) {
          result.unmatched++;return;
        }
        // 只同步与原主色或原名称完全相同的显示字段，手定异色、简称、注记照旧。
        note(field,'regions',i,r,colour?['color','factionColor']:['ownerName','factionName']);
      });
    }
    if (result.starter && !preview && !colour && object(sc.map) && object(sc.mapData) && result.legends!==2)
      throw Error('两份模板舆图的势力键不一致，请先核对，尚未改名。');
    return result;
  }
  // 仅复制涉及的图例或记录的第一层；坐标、内环和扩展对象始终沿用各自的历史分支。
  function apply(scenario,changes,undo=false) {
    const next={...scenario}, copied=new Set();
    for (const {field,table,key,deltas} of changes) {
      if (!['map','mapData'].includes(field) || !['regions','factions'].includes(table) ||
          !stable(key) || !object(scenario[field]?.[table]?.[key])) throw Error('舆图条目已变化，未写入。');
      const id=field+'.'+table, current=scenario[field][table];
      if (!copied.has(id)) {
        next[field]={...next[field],[table]:Array.isArray(current)?current.slice():{...current}};
        copied.add(id);
      }
      const obj={...next[field][table][key]};
      for (const {k,from,to} of deltas) {
        if (!['color','factionColor','label','name','scenarioFactionName','scenarioFactionColor','key','ownerKey',
          'currentOwnerKey','ownerName','factionName'].includes(k) || !own(obj,k) ||
          typeof from!=='string' || typeof to!=='string' || obj[k] !== (undo?to:from))
          throw Error('舆图标注已变化，请重新核对。');
        obj[k]=undo?from:to;
      }
      next[field][table][key]=obj;
    }
    return next;
  }
  global.TM.ScrollLegend={solid,inspect,apply};
})(window);
