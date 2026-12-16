// 编写推演规则和变量。保留纯文本、分段、具名类别和公式各自的原生结构。
(function(global){
  'use strict';
  const {ScrollFields:fields,ScrollDocument:doc,AuthoringAgent:agent,StartCompiler}=global.TM;
  const app=global.TM_SCENARIO_EDITOR_RESET_APP;
  const object=x=>!!x && typeof x==='object' && !Array.isArray(x);
  const text=v=>typeof v==='string' ? v : '';
  const live=()=>doc.adapter.getScenario();
  const read=path=>fields.at(live(),path);
  function ruleTarget(tab,index) {
    const key=['globalRules','rules'][tab], list=live()[key];
    if (!key || !Array.isArray(list) || !list.every(v=>typeof v==='string') || !fields.canPatch(key))
      throw Error('本卷并非逐条文本规则。原结构未改。');
    if (index!==undefined && (!Number.isSafeInteger(index) || index<0 || index>=list.length)) throw Error('没有找到该条规则。');
    return {key,index,list,lease:doc.adapter.captureLease()};
  }
  function editRule(ticket,operation,text) {
    doc.requireCurrent(ticket.lease);
    const {key,index,list}=ticket;
    if (!['globalRules','rules'].includes(key) || live()[key]!==list || agent.isBlocked(key) || !fields.canPatch(key))
      throw Error('当前规则已变化，未写入。');
    const next=list.slice();
    let target=index;
    if (operation==='insert') {
      if (typeof text!=='string' || !text.trim()) throw Error('请写下规则正文。');
      next.push(text);target=next.length-1;
    } else {
      if (!Number.isSafeInteger(index) || index<0 || index>=next.length) throw Error('规则位置无效。');
      if (operation==='remove') {next.splice(index,1);target=Math.min(index,next.length-1);}
      else if (operation==='up' || operation==='down') {
        target=operation==='up'?index-1:index+1;
        if (target<0 || target>=next.length) return index;
        [next[index],next[target]]=[next[target],next[index]];
      } else throw Error('操作未识别。');
    }
    const payload={[key]:next};
    StartCompiler.assertData(payload);
    doc.requireCurrent(ticket.lease);
    app.commitScenarioEdit(payload,operation==='insert'?'新增规则':operation==='remove'?'删除规则':'调整规则顺序',ticket.lease,{root:key});
    return target;
  }
  function variableLists(sc) {
    if (Array.isArray(sc.variables)) return [['variables','变量表']];
    if (!object(sc.variables)) return [];
    return [['base','基础变量'],['other','其他变量']].filter(([k])=>Array.isArray(sc.variables[k]))
      .map(([k,l])=>['variables.'+k,l]);
  }
  function bounds(list) {
    const [min,value,max]=list;
    if (!list.every(n=>typeof n==='number' && Number.isFinite(n))) throw Error('请填写有效的最小值、初始值和最大值。');
    if (min>max) throw Error('最小值不能大于最大值。');
    if (value<min || value>max) throw Error('初始值须在 '+min+' 至 '+max+' 之间。');
  }
  function target(path) {
    const lists=variableLists(live());
    if (!lists.length) throw Error('本卷的变量由自定义结构管理，请到专业编辑处理。');
    const ticket={lists,path,lease:doc.adapter.captureLease()};
    if (path===undefined) return ticket;
    const parts=path.split('.'),index=parts.pop();
    if (!lists.some(([k])=>k===parts.join('.')) || !/^(?:0|[1-9]\d*)$/.test(index) || agent.isBlocked(path)) throw Error('此处并非可调整的变量。');
    const row=read(path), info=fields.boundsOf(row);
    if (!info?.keys || !Number.isFinite(row[info.main])) throw Error('本卷未明确上下限，不能重设区间。');
    return {...ticket,row,info};
  }
  function adjust(ticket,values) {
    doc.requireCurrent(ticket.lease);bounds(values);
    const {path,row,info}=ticket;
    if (read(path)!==row) throw Error('该变量已变化，未写入。');
    const paths=[info.keys[0],info.main,info.keys[1]];
    const edits=paths.map((k,i)=>({path:path+'.'+k,from:fields.at(row,k),to:values[i]}));
    return doc.commitFields(edits,'调整区间 · '+row.name,ticket.lease);
  }
  function checkName(path,name,id) {
    if (!/^variables(?:\.[^.]+)?\.\d+\.name$/.test(path)) return;
    const found=path.split('.').slice(0,-1).join('.');
    const self=read(found);
    const rows=Array.isArray(live().variables) ? live().variables : Object.values(live().variables || {}).flatMap(x=>Array.isArray(x)?x:[]);
    if (rows.some(v=>v!==self && (text(v?.name).trim()===text(name).trim() || id!=null && v?.id===id)))
      throw Error('变量名或编号重复，请换一个能区分的名称。');
  }
  function create(ticket,index,title,values,category,unit) {
    doc.requireCurrent(ticket.lease);bounds(values);
    const path=ticket.lists[index]?.[0], groups=variableLists(live());
    if (!Number.isInteger(index) || !path || !groups.some(([k])=>k===path)) throw Error('请重新选择变量类别。');
    const name=text(title).trim();
    if (!name) throw Error('请填写变量名。');
    const id=app.buildEntityTemplate('var').id;
    const result=path+'.'+read(path).length;
    checkName(result+'.name',name,id);
    const [min,value,max]=values, common={id,name,unit:text(unit).trim(),desc:''}, cat=text(category).trim()||'自定义';
    const item=path==='variables' ? {...common,value,min,max,cat,visible:true} :
      {...common,kind:path.split('.')[1],initial:value,range:[min,max],axis:cat,inverse:false};
    const plan=doc.prepare(path,item,true);
    doc.requireCurrent(ticket.lease);
    doc.commit(plan,'新增变量 · '+name);
    return result;
  }
  global.TM.ScrollRules={ruleTarget,editRule,variableLists,target,adjust,create,checkName};
})(window);
