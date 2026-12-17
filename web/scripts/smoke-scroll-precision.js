#!/usr/bin/env node
// 用真实编辑器写口与撤销栈检验小型构造卷；不需要用户存档、不发起联网请求。
'use strict';
const path=require('node:path'), assert=require('node:assert/strict'), storage=new Map();
global.window=global;
global.document={readyState:'loading',addEventListener(){},getElementById(){return null;},querySelector(){return null;}};
global.fetch=()=>{throw Error('禁止联网');};
global.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
for (const f of ['tm-start-contracts','tm-start-compiler','preview/scenario-editor-reset-app','editor-authoring-agent',
  'preview/scroll-locale','preview/scroll-fields','preview/scroll-links','preview/scroll-document','preview/scroll-records','preview/scroll-office','preview/scroll-legend','preview/scroll-rules','preview/scroll-writing','preview/scroll-changes'])
  require(path.resolve(__dirname,'..',f+'.js'));
const R=TM.ScrollRecords, L=TM.ScrollLinks, F=TM.ScrollFields, D=TM.ScrollDocument;
const app=global.TM_SCENARIO_EDITOR_RESET_APP, current=()=>app.state.scenario, value=k=>F.at(current(),k), json=()=>JSON.stringify(current());
app.setScrollView({canPatch:F.canPatch,refresh(){},indicator(){},status(){}});
const check=(condition,label)=>{assert.ok(condition,label);n++;}, same=(a,b)=>{assert.deepEqual(a,b);n++;};
const refuse=(cb,rx)=>{const before=json(),undo=app.state.undoStack.length;assert.throws(cb,rx);same(json(),before);same(app.state.undoStack.length,undo);};
let n=0;
for (const [key,id,title] of [['type','fictional','虚构'],['royalRelation','emperor_family','帝室宗亲'],
  ['spouseRank','concubine','侧室'],['familyTier','gentry','士绅']]) {
  const path='characters.2.'+key, local='卷中原称';
  const list=F.options(path,local);
  same(list.find(x=>x[0]===id)?.[1],title);
  same(list.at(-1)[0],local);
  same(F.options(path,5),null);
  same(F.options('factions.2.'+key,id),null);
  list[1][1]='改标题';
  check(!app.characterOptions(key).some(([,n])=>n==='改标题'),'专业词典不能被改写');
}
const civil=F.options('characters.0.familyTier','common').filter(x=>x[1].startsWith('平民'));
same(civil.length,2);check(civil[0][1]!==civil[1][1],'平民同名原键要能区分');
same(app.characterOptions('__proto__'),null);
const open=sc=>app.openScrollDocument(sc,{kind:'import',label:'独立校样'});

const O=TM.ScrollOffice,H=TM.ScrollLegend,clone=x=>JSON.parse(JSON.stringify(x));
const rename=(name,index=0)=>D.commitFields(L.rename(current(),'factions.'+index+'.name',name).edits,'改名',D.adapter.captureLease());
const colour=(to,index=0)=>{const path='factions.'+index+'.color';D.commitFields([{path,from:value(path),to}],'主色',D.adapter.captureLease());};
const source=app.buildStarterScenario('imperial');
open(source);
let original=json();rename('东庭');
same(current().map.factions[0].key,'东庭');same(current().map.regions[0].currentOwnerKey,'东庭');
same(current().factions[0].id,'fac_court');same(current().playerInfo.factionName,'东庭');same(current().characters[0].faction,'东庭');
same(app.state.undoStack.length,1);
app.undoEdit();same(json(),original);app.redoEdit();same(current().map.regions[0].ownerKey,'东庭');
colour('#873343');same(current().map.factions[0].color,'#873343');app.undoEdit();app.undoEdit();same(json(),original);
refuse(()=>rename('边镇'),/同名|区分|不唯一|重名/);
const shape=clone(source);shape.mapData=clone(shape.map);shape.mapData.factions[0].key='他部';open(shape);
refuse(()=>rename('南庭'),/两份模板/);
const extra=clone(source);extra.map.regions[0].controller='客军';open(extra);
refuse(()=>rename('南庭'),/模板舆图/);
const data=(id,name)=>({
  id:'case',name:'孤卷',factions:[{id,name,color:'#abc456'},{id:'f2',name:'西州',color:'#777777'}],
  characters:[{id:'char',name:'曹',factionId:id,faction:name}],
  map:{factions:{[id]:{label:name,short:'短',name,scenarioFactionId:id,scenarioFactionName:name,color:'#ABC456',line:'#abc456',note:name}},regions:[
    {id:'r1',owner:id,currentOwner:id,ownerKey:'original',stableFactionId:'fac-key',factionId:id,ownerName:name,factionName:name,
     polygon:[[0,0],[1,0],[1,1]],holes:[[[.1,.1],[.2,.1],[.2,.2]]],factionColor:'#ABC456',color:'#abc456',note:name},
    {id:'r2',owner:'f2',factionId:id,ownerName:name,color:'#abc456'},
    {id:'r3',owner:id,factionId:id,currentOwner:'f2',ownerName:name,color:'#abc456'},
    {id:'r4',owner:id,currentOwner:id,factionId:id,ownerName:'异名',factionColor:'#000000',color:'#112233'}]},
  unknown:{v:['扩充',name,'#abc456']}
});
for (const [id,title] of [['fac_ab','大宋'],['唐朝廷','唐朝廷']]) {
 const source=data(id,title);source.mapData=clone(source.map);source.mapData.regions.reverse();source.mapData.name='第二幅';
 source.mapData.regions[3].holes[0][0][0]=.1342;open(source);
 const original=json(),geom=current().map.regions[0].holes,baseline=app.state.historyCheckpoint;
 const oldOther=current().mapData.regions[0],oldRecords=current().map.regions;
 const legend=H.inspect(current(),0,'name');
 same(legend.legends,2);same(legend.regions,2);same(legend.unmatched,2);
 rename('南朝');same(app.state.undoStack.length,1);
 same(current().factions[0].id,id);same(current().characters[0].factionId,id);same(current().characters[0].faction,'南朝');
 for(const [key,index] of [['map',0],['mapData',3]]) {
   const l=current()[key].factions[id],r=current()[key].regions[index];
   same(l.label,'南朝');same(l.scenarioFactionName,'南朝');same(l.short,'短');same(l.note,title);
   same(r.owner,id);same(r.ownerKey,'original');same(r.stableFactionId,'fac-key');same(r.ownerName,'南朝');same(r.factionName,'南朝');
   same(r.holes,source[key].regions[index].holes);same(r.note,title);
 }
 check(current().map.regions[0].holes===geom,'活动分支不复制坐标');
 check(current().mapData.regions[0]===oldOther,'无关异色地块保持原对象');
 check(app.state.historyCheckpoint.map.regions[0].holes===baseline.map.regions[0].holes,'历史分支只复制文字');
 check(app.state.historyCheckpoint.map.regions[0].holes!==geom,'历史与活动不串写');
 same(current().map.regions.slice(1),oldRecords.slice(1));same(current().unknown,source.unknown);
 const renamed=json();colour('#9d2311');const coloured=json();
 same(current().map.factions[id].color,'#9d2311');same(current().map.factions[id].line,'#abc456');
 same(current().map.regions[0].color,'#9d2311');same(current().mapData.regions[3].factionColor,'#9d2311');
 same(current().map.regions.slice(1),oldRecords.slice(1));
 app.undoEdit();same(json(),renamed);app.undoEdit();same(json(),original);
 app.redoEdit();app.redoEdit();same(json(),coloured);refuse(()=>colour('red'),/六位/);
}
const dept=app.buildStarterScenario('imperial');dept.officeTree[0].subs=[{id:'s01',name:'东院',positions:[]}];open(dept);
const create=O.ticket('officeTree.0');same(create.options.length,2);
const pos=O.add(create,1,'都水使','正五品');
same(pos,'officeTree.0.subs.0.positions.0');same(value(pos).vacancyCount,1);same(value(pos).holder,'');
refuse(()=>O.add(create,1,'二使',''),/变化/);
refuse(()=>O.add(O.ticket('officeTree.0'),1,'都水使',''),/同名/);
refuse(()=>O.check(pos+'.establishedCount',0),/空缺/);
refuse(()=>O.check(pos+'.vacancyCount',2),/编制/);
refuse(()=>O.add(O.ticket('officeTree.0'),1,'户部/使',''),/区分/);
const fresh=json(), ticket=O.removal(pos);
O.remove(ticket);same(value(pos),undefined);app.undoEdit();same(json(),fresh);
refuse(()=>O.remove(ticket),/变化/);
function change(path,value){D.commit(D.prepare(path,value),'修订');}
change('characters.1.officeId',value(pos+'.id'));
check(O.removal(pos).reason.includes('编号'),'按编号拦截');app.undoEdit();
change('characters.1.officialTitle','东院/都水使');check(O.removal(pos).reason.includes('官名'),'按完整官位拦截');app.undoEdit();
change(pos+'.extension','传承');check(O.removal(pos).reason.includes('扩展'),'保留扩展');app.undoEdit();
change(pos+'.authority','古制');same(F.options(pos+'.authority','古制').at(-1)[0],'古制');
same(F.checkedValue(undefined,'false','power'),false);same(F.checkedValue(false,'true','power'),true);
const edge=clone(dept);edge.officeTree[0].positions[0].powers={rare:'自定'};open(edge);
const prefix='officeTree.0.positions.0.';change(prefix+'powers.appointment',true);
same(value(prefix+'powers'),{rare:'自定',appointment:true});app.undoEdit();same(value(prefix+'powers'),{rare:'自定'});
const U=TM.ScrollRules;
const manual=app.buildStarterScenario('imperial');
manual.variables={base:[{id:'v0',name:'旧量',initial:3,unit:'万贯',scale:10000,min:1}],
  other:[{id:'v1',name:'防务',initial:70,range:[0,100],linkedFaction:'fac_court',desc:'不改'},
    {id:'v2',name:'河务',initial:70,range:[0,100],linkedFaction:manual.factions[1].name}],
  formulas:[{name:'导出项',expr:'旧量/2',modern:{data:[1,2,3]}}]};
manual.rules=['留白不可删','有疑必阙'];
manual.globalRules=['春分起记','秋分止记'];
open(manual);
const v0='variables.base.0',v1='variables.other.0',v2='variables.other.1',link1=v1+'.linkedFaction',link2=v2+'.linkedFaction';
const fx=n=>L.create(current()).describe(n);
const entire=json(),start=U.target(v1),stale=U.ruleTarget(0,0),newVar=U.target();
same(F.boundsOf(value(v0)).min,1);same(F.rangeText([1,Number.MAX_VALUE]),'至少为 1');
same(F.rangeText([-Number.MAX_VALUE,12]),'至多为 12');same(F.boundsOf({value:0,max:3}).max,3);
same(F.boundsOf({value:0,min:1,max:3,range:[1,4]}),undefined);
refuse(()=>U.target(v0),/上下限/);
refuse(()=>U.target('variables.formulas.0'),/可调整/);
refuse(()=>U.checkName(v1+'.name','  旧量'),/重复/);
refuse(()=>U.adjust(start,[101,0,100]),/最小值/);
refuse(()=>U.adjust(start,[0,-2,100]),/初始值/);
refuse(()=>U.adjust(start,[0,100,NaN]),/有效/);
U.adjust(start,[-10,15.25,106.5]);same(value(v1).initial,15.25);same(value(v1).range,[-10,106.5]);
same(value(v1).desc,'不改');same(value(link1),'fac_court');same(app.state.undoStack.length,1);
refuse(()=>U.adjust(start,[0,90,100]),/变化/);refuse(()=>U.editRule(stale,'remove'),/变化/);
refuse(()=>U.create(newVar,1,'降雨',[0,10,20],'天气','天'),/变化/);
app.undoEdit();same(json(),entire);
const via=fx(link1),second=fx(link2);
same(via.storedId,true);same(second.storedId,false);same(L.lookup(via).row.source.id,'fac_court');
same(L.changes(current(),via,via.table.rows[1])[0].to,manual.factions[1].id);
same(L.changes(current(),second,second.table.rows[0])[0].to,manual.factions[0].name);
same(R.incoming(current(),'factions',0,true).some(r=>r.path===link1),true);
same(R.incoming(current(),'factions',1,true).some(r=>r.path===link2),true);
rename('改元',0);same(value(link1),'fac_court');rename('镇抚',1);same(value(link2),'镇抚');
app.undoEdit();app.undoEdit();same(json(),entire);
refuse(()=>U.create(U.target(),1,'旧量',[0,10,20],'天气','天'),/重复/);
refuse(()=>U.create(U.target(),0,'导出项',[0,10,20],'天气','天'),/重复/);
refuse(()=>U.create(U.target(),2,'降雨',[0,10,20],'天气','天'),/重新选择/);
const added=U.create(U.target(),1,'降雨',[0,10,20],'天气','天');
same(added,'variables.other.2');same(value(added+'.axis'),'天气');same(value(added+'.initial'),10);
same(value('variables.formulas'),manual.variables.formulas);app.undoEdit();same(json(),entire);
const collision=clone(manual);collision.factions[1].name='fac_court';open(collision);
check(!!fx(link1).lock,'异名编号交叉时锁定变量关联');
refuse(()=>L.changes(current(),fx(link1),null),/其他势力/);
open(manual);
for(const [tab,key] of [['0','globalRules'],['1','rules']]) {
  const before=value(key).slice();
  refuse(()=>U.editRule(U.ruleTarget(tab),'insert',' '),/正文/);
  U.editRule(U.ruleTarget(tab),'insert',' 校  阅\n续行 ');
  same(value(key),[...before,' 校  阅\n续行 ']);U.editRule(U.ruleTarget(tab,2),'up');
  same(value(key)[1],' 校  阅\n续行 ');U.editRule(U.ruleTarget(tab,1),'down');
  U.editRule(U.ruleTarget(tab,2),'remove');same(value(key),before);
  for(let j=0;j<4;j++) app.undoEdit();same(json(),entire);
}
const noList=clone(manual);noList.globalRules='保持文本';noList.rules={special:'旧朝',custom:{count:1}};
open(noList);refuse(()=>U.ruleTarget(1),/逐条/);refuse(()=>U.ruleTarget(0),/逐条/);
const specs=F.groups(current(),8,'',0)[1][1];check(specs.some(([p])=>p==='rules.special'),'自定义规则原文可写');
same(value('rules.custom'),{count:1});
for(const raw of ['', '一夜无话。', '甲'.repeat(959)+'𠮷'+'乙'.repeat(1010),
  '甲'.repeat(959)+'\r\n'+'东'.repeat(966), '城中传言：“无船可渡。”\r\n'.repeat(460), '长'.repeat(12_000)]) {
  const cuts=TM.ScrollWriting.pageEnds(raw),parts=cuts.slice(1).map((last,i)=>raw.slice(cuts[i],last));
  same(parts.join(''),raw);same(cuts[0],0);same(cuts.at(-1),raw.length);
  check(parts.every(s=>s.length<=1000 && !/[\uD800-\uDBFF]$/.test(s) && !s.endsWith('\r')),'试读不截断字或换行');
}
const C=TM.ScrollChanges;
const originalRevision={
  name:'未校',opening:'江'.repeat(4000)+'田',characters:[{id:0,name:'重名',age:33},{id:'将',name:'重名',age:28},{id:'去',name:'旧名'}],
  factions:[{id:'f',name:'南',leader:'重名',leaderId:'将'}],military:{initialTroops:[{id:'g',name:'前军',commander:'重名'}]},
  map:{regions:[{id:'east',name:'东',polygon:[[1,1],[1,2],[2,2]]}]},
  events:{historical:[{id:'e',name:'往年事',affectedRegion:'东'}]},legacy:{'a.b':{v:'存疑'}}
};
const nextRevision=clone(originalRevision);
nextRevision.characters=[{id:'将',name:'重名',age:37},{id:'增',name:'新人',age:18},nextRevision.characters[0]];
nextRevision.opening='江'.repeat(4000)+'山';nextRevision.name='校毕';nextRevision.factions[0].leaderId='增';
nextRevision.military.initialTroops[0].commander='新人';nextRevision.events.historical[0].affectedRegion='内廷';
nextRevision.map.regions[0].name='江东';nextRevision.legacy['a.b'].v='照录';
const snapA=JSON.stringify(originalRevision),snapB=JSON.stringify(nextRevision);
const report=C.collect(originalRevision,nextRevision,Object.keys(originalRevision).map(key=>({key})));
const rowAt=path=>report.rows.find(r=>r.path===path);
const age=rowAt('characters.0.age');
same(age.label,'年龄');same(age.prior,'28');same(age.next,'37');same(age.hit,{m:1,t:0,r:0,section:0,path:'characters.0.age'});
same(rowAt('characters.1').kind,'add');same(rowAt('characters.2').kind,'delete');same(rowAt('characters.2').hit,null);
check(report.rows.some(x=>x.detail==='条目次序变化'),'同名按编号比较，单列重排');
same(rowAt('events.historical.0.affectedRegion').hit.m,7);
same(rowAt('military.initialTroops.0.commander').hit.m,6);
same(rowAt('legacy.a.b.v').hit,null);
check(rowAt('opening').prior.endsWith('田')&&rowAt('opening').next.endsWith('山'),'长文截取实际改动处');
same(rowAt('map.regions.0.name').next,'江东');
same(report.rows.some(r=>r.path.includes('polygon')),false);
same(JSON.stringify(originalRevision),snapA);same(JSON.stringify(nextRevision),snapB);
const volume=n=>({characters:Array.from({length:380},(_,i)=>({id:i,name:'人'+i,age:n}))});
const paged=C.collect(volume(21),volume(22),[{key:'characters'}]);same(paged.truncated,true);same(paged.rows.length,320);
const mixedTable=C.collect({characters:[{name:'无号',age:17},{id:'p',name:'甲',age:18}]},
  {characters:[{id:'n',name:'新'}, {name:'无号',age:22},{id:'p',name:'甲',age:21}]},[{key:'characters'}]);
same(mixedTable.rows.find(x=>x.path==='characters.0').kind,'add');
same(mixedTable.rows.find(x=>x.path==='characters.2.age').prior,'18');
check(mixedTable.rows.find(x=>x.path==='characters.1.age').detail.includes('位置'),'与明确编号并存的无编号条目只按相对位置对照');
const uncertain=C.collect({events:[{id:'a'},{id:'a'}]},{events:[{id:'a'}]},[{key:'events'}]);same(uncertain.rows[0].kind,'summary');same(uncertain.rows[0].hit,null);
console.log('PASS 图例、双图所有权与坐标、编制、规则、变量、试读、校样、选择与误删保护 '+n+' 断言');
