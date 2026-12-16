// 修订校样只读两份历史快照。限制遍历和输出，不把整张舆图或长篇文稿拼成字符串。
(function(global) {
  'use strict';
  const F=global.TM.ScrollFields,locale=global.TM.ScrollLocale;
  const titles={
    name:'剧本名',playerInfo:'开局身份',emperor:'开局君主',era:'年号',startYear:'年',startMonth:'月',opening:'开场白',
    openingText:'旧版开场',background:'时代背景',overview:'剧本概述',gameSettings:'时间与设置',dynasty:'朝代',role:'身份',
    characters:'人物',relations:'人物关系',families:'家族',items:'物品',factions:'势力',parties:'党派',
    factionRelations:'势力关系',classes:'阶层',officeTree:'官署',government:'政制',cities:'城邑',adminHierarchy:'辖区',
    map:'舆图',mapData:'副图',guoku:'国库',economyConfig:'经济',populationConfig:'编户',military:'军务',
    events:'事件',timeline:'编年',rigidHistoryEvents:'历史节点',globalRules:'全局规则',rules:'规则',variables:'变量',
    imperialEdicts:'初始诏令',influenceGroups:'影响群体',offendGroups:'得罪群体'
  };
  const chapters=[
    'name playerInfo emperor era startYear startMonth opening openingText background overview gameSettings dynasty role',
    'characters relations families items','factions parties factionRelations classes','officeTree government',
    'cities adminHierarchy map mapData','guoku economyConfig populationConfig','military','events timeline rigidHistoryEvents',
    'globalRules rules variables imperialEdicts influenceGroups offendGroups'
  ].map(s=>s.split(' '));
  const extra={
    name:'名称',id:'编号',leaderId:'首领编号',leader:'首领',ruler:'主事者',commanderId:'统帅编号',commander:'统帅',
    factionId:'势力编号',faction:'所属势力',officeId:'官职编号',holderId:'任职者编号',provinceName:'所属地区',ownerName:'所属势力',
    factionName:'势力名',ownerKey:'归属',color:'颜色',colour:'颜色',factionColor:'势力用色',scenarioFactionColor:'势力用色',
    label:'标注',regionId:'地块编号',mapRegionId:'地块编号',terrain:'地形',type:'类别',garrisonName:'驻地',locationName:'所在地'
  };
  const has=(x,k)=>x!=null&&Object.hasOwn(x,k);
  const node=v=>v!==null&&typeof v==='object';
  const named=v=>!node(v)?'':[v.name,v.title,v.label,v.id].find(s=>
    typeof s==='string' && s.trim() || typeof s==='number');
  const short=(value,offset=0,limit=76)=>{
    if (value===undefined) return '未设';
    if (value===null) return '空值';
    if (typeof value==='boolean') return value?'开启':'关闭';
    if (Array.isArray(value)) return value.length+' 项';
    if (node(value)) return named(value)==null?'一组资料':short(named(value),0);
    if (value==='') return '空白';
    const text=String(value);
    const from=Math.max(0,offset-18);
    const start=/[\uDC00-\uDFFF]/.test(text[from])?Math.max(0,from-1):from;
    let end=Math.min(text.length,start+limit);
    if (/[\uD800-\uDBFF]/.test(text[end-1])) end++;
    return (start?'…':'')+text.slice(start,end).replace(/\r\n|\r|\n/g,' ↵ ').replace(/\t/g,' ⇥ ')+(end<text.length?'…':'');
  };
  const identifier=v=>v && (typeof v.id==='string'&&!!v.id || typeof v.id==='number');
  function identities(list) {
    const ids=new Map(),positions=new Map(),unkeyed=[];
    for (const row of list) if (identifier(row)) ids.set(row.id,(ids.get(row.id)||0)+1);
    return {list,ids,positions,unkeyed};
  }
  function partition(a,b) {
    const left=identities(a),right=identities(b);
    for (const part of [left,right]) part.list.forEach((row,i)=>{
      if (!identifier(row) || left.ids.get(row.id)>1 || right.ids.get(row.id)>1) part.unkeyed.push(i);
      else part.positions.set(row.id,i);
    });
    return [left,right];
  }
  function collect(before,after,roots) {
    const rows=[], templates=new Map(),tables=new Map();
    let visits=0,truncated=false;
    function locate(m,path) {
      if (m<0) return {};
      if (!tables.has(m)) tables.set(m,F.buckets(after,m));
      const lists=tables.get(m);
      const i=lists.findIndex(([root])=>root&&path.startsWith(root+'.'));
      const section=Math.max(0,i);
      let base='',r=0;
      if (F.dict[m][3]) {
        if (i<0) return {};
        const list=lists[i][0], index=path.slice(list.length+1).split('.')[0];
        if (!/^(?:0|[1-9]\d*)$/.test(index)) return {};
        r=Number(index);base=list+'.'+r;
        if (!node(F.at(after,base))) return {};
      }
      const cache=m+':'+base;
      try {
        if (!templates.has(cache)) {
          const byPath=new Map();
          for (const [t,[group,specs]] of F.groups(after,m,base,section).entries())
            for (const [key,label] of specs) byPath.set(key,{t,label,group});
          templates.set(cache,byPath);
        }
        const item=F.at(after,base),spec=templates.get(cache).get(path);
        const hit=spec?{m,t:spec.t,r,section,path}:base===path?{m,t:0,r,section}:null;
        return {hit,label:spec?.label,title:base?named(item):spec?.group};
      } catch (_) {return {};}
    }
    function record(keys,a,b,kind='edit',owner='',note='') {
      if (rows.length>=320) {truncated=true;return;}
      const root=keys[0],key=keys.at(-1),path=keys.join('.');
      const m=chapters.findIndex(v=>v.includes(root));
      const table=has(titles,root)?titles[root]:locale.field(root,{root:true,fallback:'其他资料'});
      const current=kind!=='delete' && kind!=='summary' && keys.every(F.safePart) ?
        locate(m,path) : {};
      const label=current.label || (keys.length===1 ? table : has(extra,key) ? extra[key] :
        /^\d+$/.test(key)?table:locale.field(key));
      const title=current.title || owner || table;
      let offset=0;
      if (typeof a==='string' && typeof b==='string') {
        const max=Math.min(a.length,b.length);
        while(offset<max && a.charCodeAt(offset)===b.charCodeAt(offset)) offset++;
      }
      const shown=(value)=>locale.enumLabel(path,value)||short(value,offset);
      const prior=shown(a),next=shown(b);
      const detail=note || (prior===next?'内容或格式变化，请核对原文':'');
      rows.push({m,path,kind,table,label,title:short(title,0,40),prior,next,detail,hit:current.hit||null});
    }
    function walk(keys,a,b,title='',note='') {
      if (a===b || truncated) return;
      if (++visits>140000) {truncated=true;return;}
      if (keys.length>18) {record(keys,a,b,'summary',title,'层级较深，按整组核对');return;}
      if (!node(a) || !node(b) || Array.isArray(a)!==Array.isArray(b)) {
        record(keys,a,b,a===undefined?'add':b===undefined?'delete':'edit',title,note);return;
      }
      if (['map','mapData'].includes(keys[0]) && ['geometry','polygon','holes','extraPolygons','extraPolygonHoles'].includes(keys.at(-1))) return;
      if (Array.isArray(a)) {
        if (a.length+b.length>10000) {record(keys,a,b,'summary',title,'条目较多，按整组核对');return;}
        // 正式《天启》同一目录中既有唯一编号，也有两条无编号旧人物。
        // 先独立配对两边均不重复的编号。余项决不按姓名猜人，只明示按相对位置核对。
        const [left,right]=partition(a,b),L=left.positions,R=right.positions;
        if (L.size || R.size) {
          let last=-1,reordered=false;
          for (const [id,i] of L) if (!R.has(id)) {
            if (truncated) return;
            walk([...keys,String(i)],a[i],undefined,named(a[i]),'');
          }
          for (const [id,i] of R) {
            if (truncated) return;
            const j=L.get(id);
            if (j!=null) {if(j<last)reordered=true;last=j;}
            walk([...keys,String(i)],j==null?undefined:a[j],b[i],named(b[i]),'');
          }
          if (reordered) record(keys,a,b,'summary',title,'条目次序变化');
        }
        const u=left.unkeyed,v=right.unkeyed;
        if (u.length!==v.length) {
          record(keys,u,v,'summary',title,L.size || R.size?'另有缺号或同号条目，按组核对':'没有完整的唯一编号，按整组核对');
        } else for (let i=0;i<u.length && !truncated;i++) {
          const x=a[u[i]],y=b[v[i]];
          walk([...keys,String(v[i])],x,y,named(y)||title,node(x)||node(y)?'缺号或同号，按相对位置对照':note);
        }
        return;
      }
      const left=Object.keys(a),right=Object.keys(b);
      const seen=new Set(left);
      for(const key of left) {
        if(truncated)return;
        walk([...keys,key],a[key],has(b,key)?b[key]:undefined,title,note);
      }
      for(const key of right) {
        if(truncated)return;
        if(!seen.has(key)) walk([...keys,key],undefined,b[key],title,note);
      }
    }
    for (const {key} of roots) {
      if(truncated)break;
      const count=rows.length, a=has(before,key)?before[key]:undefined,b=has(after,key)?after[key]:undefined;
      walk([key],a,b);
      // 顺序、几何、专业字段不作猜测。根级变动始终有独立记录，不宣称列出了全部坐标。
      if(!truncated && rows.length===count) record([key],a,b,'summary','','整组内容或顺序变化');
    }
    return {rows,truncated};
  }
  global.TM.ScrollChanges={collect};
})(window);
