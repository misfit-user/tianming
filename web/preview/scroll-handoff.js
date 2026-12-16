/* A handoff describes an existing record; it never chooses a same-named candidate or sends anything. */
(function(global){
  'use strict';
  const TM=global.TM;
  const roots=Object.freeze({characters:'人物',factions:'势力',military:'军务',officeTree:'官署',cities:'城邑',adminHierarchy:'行政区划',
    parties:'党派',classes:'阶层',families:'家族',items:'物品',events:'事件',relations:'人物关系',factionRelations:'势力关系',
    playerInfo:'开局身份',gameSettings:'纪年与开局',guoku:'国库',overview:'剧本概述',globalRules:'全局规则',
    name:'剧本名',dynasty:'朝代',era:'纪年',role:'开局身份',emperor:'在位者',background:'时代背景',opening:'开场叙事',
    openingText:'开场叙事',startYear:'开局年份',startMonth:'开局月份',economyConfig:'财赋',populationConfig:'编户',
    government:'施政',timeline:'编年',rigidHistoryEvents:'历史节点',rules:'推演规则',variables:'规则变量',
    imperialEdicts:'诏令',influenceGroups:'影响群体',offendGroups:'受损群体'});
  const scalar=s=>typeof s==='string'||typeof s==='number'?String(s).replace(/[\u0000-\u001f\u007f]/g,' ').trim():'';
  const own=(o,k)=>o&&typeof o==='object'&&Object.hasOwn(o,k);
  function inspect(scenario,path){
    const fields=TM.ScrollFields, locale=TM.ScrollLocale;
    const p=String(path||'');if(!p||p.length>430)return null;
    const bits=p.split('.');if(!bits.every(fields.safePart)||!Object.hasOwn(roots,bits[0]))return null;
    let node=scenario,owner=null;
    for(let i=0;i<bits.length;i++){
      const k=bits[i];
      if(Array.isArray(node)){
        if(!/^\d+$/.test(k)||!own(node,k))return null;
        if(!node[k]||typeof node[k]!=='object'){
          if(i!==bits.length-1)return null;
          node=node[k];break;
        }
        const row=node[k],idKey=['id','stableId','sid'].find(x=>scalar(row[x])), id=idKey&&scalar(row[idKey]);
        const name=scalar(row.name||row.title||row.displayName)||'第 '+(+k+1)+' 项';
        owner={name:name.slice(0,90),path:bits.slice(0,i+1).join('.'),idKey,id: id||'',
          unique:!!id&&node.filter(o=>scalar(o?.[idKey])===id).length===1};
      }
      if(!own(node,k)){if(i!==bits.length-1||!node||typeof node!=='object')return null;node=undefined;}
      else node=node[k];
    }
    const top=bits[0],leaf=bits.at(-1),field=bits.length===1?roots[top]:/^\d+$/.test(leaf)?'第 '+(+leaf+1)+' 条':locale.field(leaf);
    const name=[roots[top],owner?.name,owner?.path===p||bits.length===1?'':field].filter(Boolean).join(' · ');
    return {top,path:p,label:name,owner, field, canIdentify:!owner||owner.unique};
  }
  const defaultLinkRoots=Object.freeze({characters:['characters','factions'],factions:['factions','characters'],
    officeTree:['officeTree','characters'],military:['military','characters','factions','cities'],events:['events','characters','factions'],
    cities:['cities','adminHierarchy'],playerInfo:['playerInfo','characters','factions']});
  function prepare(scenario,path,source={}) {
    const target=inspect(scenario,path);if(!target)return null;
    const human=scalar(source.label).slice(0,115)||target.label;
    const description=scalar(source.description).slice(0,320);
    const candidates=Array.isArray(source.targetRoots)?source.targetRoots:defaultLinkRoots[target.top]||[];
    const scopes=[...new Set([target.top,...candidates].filter(x=>Object.hasOwn(roots,x)))];
    const intent=source.intent==='manuscript' && target.path===target.top &&
      ['overview','background','opening','openingText'].includes(target.top)?'manuscript':'';
    const manuscriptPath=intent==='manuscript'?target.path:null;
    const editableManuscript=!manuscriptPath||!!TM.AuthoringAgent?.checkWorkbookManuscript?.(
      {mode:'orchestrate',manuscriptPath,roots:scopes,binding:{path:target.path,record:null,allowedDraftRoots:scopes}},scenario);
    return {label:human,description,target,scopes,scopeNames:scopes.map(x=>roots[x]).join('、'),intent,manuscriptPath,
      editable: target.canIdentify && source.canPropose!==false && candidates.length>0 && editableManuscript};
  }
  function compose(brief,kind) {
    if(kind!=='review'&&(kind!=='orchestrate'||!brief.editable))return null;
    const {target,label,description,scopes,scopeNames}=brief;
    const marker='【工坊交办】';
    const edit=kind==='orchestrate';
    const instructions=brief.intent==='manuscript'?
      (edit?'先读本篇，只给这一篇拟改。保留已有事实与人物称谓；发现史实不明时标注疑点，不补造事实。不触碰其他章节，改动只留草稿，等我审。':
      '只读审阅本篇。说明哪里不清楚、可怎样调整；核对发现不确定的史实请标明。不修改正文。'):
      (edit?'先核对卷内现有条目与对应关系，再逐步拟补唯一能确认的关联。保留其他字段和已有史实；若名字或归属有歧义，先向我确认，不要猜或新建条目。改动只留草稿，等我审。':
      '只读核查这处内容及它引用的条目。用中文说清哪里有问题、怎么定位、怎样改；不要改正文，不确定就指出。');
    const text=marker+label+'\n'+(description?'待核：'+description+'\n':'')+(edit?'拟改范围：'+scopeNames+'。\n':'')+instructions;
    const binding={path:target.path,field:target.field,record:target.owner?{path:target.owner.path,idKey:target.owner.idKey,id:target.owner.id,
        disambiguated:target.owner.unique}:null,allowedDraftRoots:edit?scopes:[]};
    return {text, label, binding, scopeNames:edit?scopeNames:'只读',mode:kind,roots:edit?scopes:[],
      ...(edit&&brief.manuscriptPath?{manuscriptPath:brief.manuscriptPath}:{}),
      context:'【工坊发起处 · 该范围只对本次委托】'+JSON.stringify(binding)+'。请先读卷内真实记录核对，不从名称或行号猜其他实体。'};
  }
  TM.ScrollHandoff={prepare,compose,inspect};
})(window);
