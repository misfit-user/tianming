// 官署只管理本署与明确的下属职位。职衔、人物身份、任职地与实际授职保持不同字段。
(function(global){
  'use strict';
  const {ScrollDocument:doc,ScrollFields:fields,ScrollLinks:links,AuthoringAgent:agent,StartCompiler}=global.TM;
  const app=global.TM_SCENARIO_EDITOR_RESET_APP;
  const object=v=>!!v && typeof v==='object' && !Array.isArray(v);
  const text=x=>typeof x==='string' || typeof x==='number' ? String(x) : '';
  const arr=x=>Array.isArray(x) ? x : [];
  const sc=()=>doc.adapter.getScenario();
  const at=p=>fields.at(sc(),p);
  const has=(o,k)=>Object.hasOwn(o,k);
  const pathTest=/^officeTree\.\d+(?:\.subs\.\d+)*\.positions\.\d+$/;
  const departmentPath=/^officeTree\.\d+(?:\.subs\.\d+)*$/;
  const seatOf=p=>p.split('.positions.')[0];
  function departments(base) {
    if (!departmentPath.test(base)) return [];
    const result=[];
    const visit=(path,head)=>{
      const node=at(path);
      if (!object(node)) return;
      const label=head+(text(node.name) || '未命名官署');
      if (!has(node,'positions') || Array.isArray(node.positions)) result.push({path,label,node});
      arr(node.subs).forEach((_,i)=>visit(path+'.subs.'+i,label+' / '));
    };
    visit(base,'');
    return result;
  }
  function ticket(base) {
    const options=departments(base);
    if (!options.length) throw Error('本署官职并非列表，请使用专业编辑核对。');
    return {base,options,lease:doc.adapter.captureLease()};
  }
  function blank(dept) {
    const list=arr(dept.node.positions);
    const item={holder:'',establishedCount:1,vacancyCount:1};
    if (!list.length) {
      const blank=links.initialId?.(sc().characters);
      if (blank!==undefined) item.holderId=blank;
    }
    if (list.length && list.every(o=>typeof o?.holderId==='string')) item.holderId='';
    if (list.length && list.every(o=>Number.isSafeInteger(o?.holderId))) item.holderId=null;
    if (list.length && Object.hasOwn(item,'holderId') && list.every(o=>!Object.hasOwn(o,'holder'))) delete item.holder;
    if (list.length && list.every(o=>Array.isArray(o?.additionalHolders))) item.additionalHolders=[];
    return item;
  }
  function add(target,index,caption,rank,assign) {
    doc.requireCurrent(target.lease);
    const dept=target.options[index];
    if (!dept || !Number.isSafeInteger(index) || !departmentPath.test(dept.path) || dept.node!==at(dept.path))
      throw Error('官署位置已变化，请重新选择。');
    const name=String(caption??'').trim();
    if (!name) throw Error('请写下官名。');
    if (/[\/]/.test(name)) throw Error('官名中请勿使用 “/”，它用来区分官署和职位。');
    const list=arr(dept.node.positions);
    if (list.some(r=>text(r?.name).trim()===name)) throw Error('本署已有同名职位。多人同职可调整编制并登记其他任职者。');
    const path=dept.path+'.positions';
    // 复用原生构造器的唯一编号；不把新官职自动授予任何人。
    const id=app.buildEntityTemplate('office_pos').id;
    const item={id,name,rank:String(rank??'').trim(),perPersonSalary:'',salary:0,...blank(dept),
      authority:'execution',succession:'appointment',duties:'',
      powers:{appointment:false,impeach:false,supervise:false}};
    const offices=links.officeIndex(sc());
    if (offices.byId.has(String(id)) || offices.byOffice.has(text(dept.node.name)+'/'+name))
      throw Error('此官署和官名在卷内无法唯一辨认，请调整名称后重试。');
    const additions=assign?.(path,item);
    const plan=doc.prepare(path,item,true);
    doc.requireCurrent(target.lease);
    doc.commit(plan,'增设官职 · '+name+(additions?.length?' · 补录'+additions[0].item.name:''),false,additions);
    return path+'.'+list.length;
  }
  function count(value) {
    if (typeof value==='number' && Number.isSafeInteger(value) && value>=0) return value;
    if (typeof value==='string' && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))) return Number(value);
  }
  function check(path,value) {
    if (!/\.(?:establishedCount|vacancyCount)$/.test(path)) return;
    const pos=path.slice(0,path.lastIndexOf('.'));
    if (!pathTest.test(pos)) return;
    const row=at(pos), size=path.endsWith('.establishedCount');
    const seats=count(size ? value : row.establishedCount),vacant=count(size ? row.vacancyCount : value);
    if (seats!==undefined && vacant!==undefined && seats<vacant)
      throw Error(size ? '现有空缺 '+vacant+' 席，不能高于编制。请先调低空缺。' : '现有编制 '+seats+' 席，不能再填更多空缺。');
  }
  function explain(row) {
    if (!object(row)) return {};
    const n=count(row.establishedCount), v=count(row.vacancyCount);
    const appointed=!!(text(row.holder).trim() || text(row.holderId).trim());
    const other=arr(row.additionalHolders).some(v=>v!=null&&v!=='');
    if (row.vacantByRule===true || arr(row.actualHolders).length) return {label:'特殊编制 · 见专业编辑'};
    if (n===undefined || v===undefined) return {label:'编制未全'};
    if (n<v) return {label:'空缺超过编制',warning:true};
    if ((appointed || other) && v===n) {
      if (n===1 && !other && appointed && !row.occupancyStatus) return {label:'已有任职者，仍记空缺',warning:true,fix:0};
      return {label:'任职名册与空缺待核对',warning:true};
    }
    if (n===1 && !other && !appointed && v===0 && ['holder','holderId'].some(k=>has(row,k)))
      return {label:'未记任职者，空缺为零',warning:true};
    return {label:'定员 '+n+' · 空缺 '+v};
  }
  // 空职位可撤销删除；任何可能指向此职位的编号、名称或官署/官名都保守拦截。
  function removal(path) {
    const row=at(path);
    if (!pathTest.test(path) || !object(row)) throw Error('无法核对职位。');
    const label=text(row.name).trim(), id=text(row.id), qualified=text(at(seatOf(path)).name)+'/'+label;
    const block=reason=>({label,reason});
    if (!label) return block('此职缺少官名，请先补齐。');
    if (['holder','holderId','additionalHolders','holders','holderIds','incumbent'].some(k=>{
      const v=row[k];return has(row,k) && (Array.isArray(v) ? v.length>0 : !!(text(v).trim() || object(v)));
    })) return block('此职仍有任职者。请先核对任职名单。');
    if (!id) return block('此职没有独立编号。请在专业编辑中检查任职与引用。');
    const keys=new Set([label,qualified,id].filter(Boolean));
    // 不移除混有未知扩展结构的原生官职，以免丢失内嵌任命和公库数据。
    const safe='id name holder holderId rank establishedCount vacancyCount salary perPersonSalary authority succession duties powers additionalHolders'.split(' ');
    if (Object.keys(row).some(k=>!safe.includes(k)) || (has(row,'powers') &&
        (!object(row.powers) || Object.keys(row.powers).some(k=>!['appointment','impeach','supervise'].includes(k) || typeof row.powers[k]!=='boolean'))))
      return block('含其他任职、财权或扩展资料。请在专业编辑中核对后处理。');
    let matched=false;
    function walk(value) {
      if (matched || value===row || value==null) return;
      if (typeof value==='string') { if (keys.has(value.trim())) matched=true; return; }
      if (typeof value!=='object') { if (id && value===row.id) matched=true;return; }
      if (Array.isArray(value)) {
        if (value.length===2 && !Number.isFinite(row.id) && value.every(v=>typeof v==='number')) return;
        for (const item of value) { walk(item);if (matched) break; }
      } else for (const key of Object.keys(value)) {
        if (keys.has(key)) matched=true;
        else walk(value[key]);
        if (matched) break;
      }
    }
    walk(sc());
    if (matched) return block('仍有相同编号、官名或官署/官名。请先核对全卷引用。');
    return {path,row,label,lease:doc.adapter.captureLease()};
  }
  function remove(target) {
    if (!target || target.reason || !target.lease || !pathTest.test(target.path)) throw Error('请先核对本职。');
    doc.requireCurrent(target.lease);
    const check=removal(target.path);
    if (check.reason || check.row!==target.row) throw Error(check.reason || '官职已变化。');
    const key=target.path.lastIndexOf('.'), slice=target.path.slice(0,key), i=Number(target.path.slice(key+1));
    const draft=agent.makeDraft({officeTree:sc().officeTree});
    fields.at(draft,slice).splice(i,1);
    StartCompiler.assertData(draft);
    doc.requireCurrent(target.lease);
    app.commitScenarioEdit(draft,'撤去空职 · '+target.label,target.lease,{root:'officeTree'});
  }
  global.TM.ScrollOffice={blank,departments,ticket,add,check,explain,removal,remove};
})(window);
