#!/usr/bin/env node
// 复制、新建、移除、开局选择、逆向引用与撤销都走真实工作台；此处只替代 DOM 和小型自动草稿。
'use strict';
const path=require('node:path'), assert=require('node:assert/strict'), storage=new Map();
global.window=global;
global.document={readyState:'loading',addEventListener(){},getElementById(){return null;},querySelector(){return null;}};
global.fetch=()=>{throw Error('禁止联网');};
global.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
for (const f of ['tm-start-contracts','tm-start-compiler','preview/scenario-editor-reset-app','editor-authoring-agent',
  'preview/scroll-fields','preview/scroll-links','preview/scroll-document','preview/scroll-records'])
  require(path.resolve(__dirname,'..',f+'.js'));
const R=TM.ScrollRecords, L=TM.ScrollLinks, F=TM.ScrollFields, D=TM.ScrollDocument;
const app=global.TM_SCENARIO_EDITOR_RESET_APP, current=()=>app.state.scenario, value=k=>F.at(current(),k), json=()=>JSON.stringify(current());
app.setScrollView({canPatch:F.canPatch,refresh(){},indicator(){},status(){}});
const check=(condition,label)=>{assert.ok(condition,label);n++;}, same=(a,b)=>{assert.deepEqual(a,b);n++;};
const refuse=(cb,rx)=>{const before=json(),undo=app.state.undoStack.length;assert.throws(cb,rx);same(json(),before);same(app.state.undoStack.length,undo);};
let n=0;
const open=sc=>app.openScrollDocument(sc,{kind:'import',label:'独立校样'});
const demo=()=>({
 id:'demo',name:'甲卷',playerInfo:{characterName:'原称（旧注）',factionName:'东庭'},
 characters:[{id:'c_1',name:'甲',age:26,gender:'男',faction:'东庭',bio:'甲传',isPlayer:true,isRoyal:true,extension:{unchanged:1}},
  {id:'c_2',name:'乙',age:35,faction:'西庭'},{id:'c_3',name:'丙',age:40,dead:true},{id:'c_4',name:'丁',age:33}],
 factions:[{id:'side_1',name:'东庭',leader:'甲',leaderId:'c_1'},{id:'side_2',name:'西庭',leader:'乙'}],
 officeTree:[{id:'off_1',name:'甲署',positions:[{id:'off_2',name:'主事',holder:'甲',holderId:'c_1'}]}],
 relations:[{id:'rel_1',from:'甲',to:'乙',type:'师友'}],
 military:{initialTroops:[{id:'a_1',name:'甲营',commander:'甲',commanderId:'c_1',soldiers:200}]},
 events:{historical:[{id:'evt_1',name:'一',linkedChars:['甲','乙'],targetArmyId:'a_1',nextEventId:'evt_2'},
       {id:'evt_2',name:'二'}]},
 cities:[{id:'city_1',name:'甲城'}],
 map:{regions:[{id:'r1',name:'第一地',ownerKey:'东庭',polygon:[[0,0],[1,0],[1,1],[0,0]],holes:[[[.1,.1],[.2,.1],[.2,.2]]]}]},
 mapData:{regions:[{id:'r2',name:'第二地',extra:'扩充项'}]},unknown:{rows:[1,2,3]}
});
const choose=(p,id)=>{
 const link=L.create(current()).describe(p),row=link.table.byId.get(id)?.[0];
 D.commitFields(L.changes(current(),link,row),'开局人选',D.adapter.captureLease());
};
open(demo());
let original=json(), root=current().map;
const t=R.target('characters',0);
const refs=R.incoming(current(),'characters',0).map(x=>x.path);
for(const p of ['factions.0.leader','officeTree.0.positions.0.holder','military.initialTroops.0.commander',
  'playerInfo.characterName','events.historical.0.linkedChars','relations.0.from']) check(refs.includes(p),'漏引用：'+p);
check(R.examine(t).blocked,'标有主角且被引用');refuse(()=>R.remove(t),/引用/);
check(R.examine(R.target('officeTree',0)).blocked,'含下属编制');
check(R.examine(R.target('military.initialTroops',0)).blocked,'事件指定部队');
check(R.examine(R.target('events.historical',1)).blocked,'后续事件');
check(R.outgoing(current(),2,0,0).some(x=>x.title==='甲'&&x.dest?.m===1),'势力首领可定位');
same(json(),original);
choose('playerInfo.characterName','c_1');same(json(),original);
refuse(()=>choose('playerInfo.characterName','c_3'),/已故/);
choose('playerInfo.characterName','c_2');
same(value('playerInfo.characterName'),'乙');same(value('characters.0.isPlayer'),false);same(value('characters.1.isPlayer'),true);
same(value('playerInfo.factionName'),'东庭');same(value('characters.1.faction'),'西庭');
same(TM.StartContracts.inspectLegacy(current()).profiles[0].summary.characterId,'c_2');
app.undoEdit();same(json(),original);refuse(()=>R.remove(t),/变化/);
const copy=R.duplicate(R.target('characters',0),'甲之副本',true);
check(copy.id!=='c_1' && !!copy.id,'新编号');same(copy.age,26);same(copy.bio,'甲传');
check(!copy.isPlayer && !copy.isRoyal && !copy.extension && !copy.party && !copy.faction,'不克隆身份、阵营和自定义字段');
same(value('characters.0.extension'),{unchanged:1});same(current().map===root,true);
const copied=json();
refuse(()=>R.duplicate(R.target('characters',0),'甲'),/区分/);
R.remove(R.target('characters',4));same(json(),original);app.undoEdit();same(json(),copied);
app.redoEdit();same(json(),original);app.undoEdit();app.undoEdit();same(json(),original);
const m=R.target('characters',3);check(!R.examine(m).blocked,'无引用应允许移除');
R.remove(m);same(current().characters.length,3);app.undoEdit();same(json(),original);
refuse(()=>R.target('characters.__proto__',0),/条目/);refuse(()=>R.target('map.regions',0),/条目/);
refuse(()=>R.target('characters',-1),/条目/);
const extra=demo();extra.unknown.ownerCharacterId='c_4';open(extra);
check(R.examine(R.target('characters',3)).blocked,'原生字段外的旧引用应阻止无声删除');
refuse(()=>R.remove(R.target('characters',3)),/引用/);
const map=demo();map.characters=[];map.playerInfo={};map.events=[];map.relations=[];
open(map);check(R.examine(R.target('factions',0)).caution.some(x=>x.path.endsWith('ownerKey')),'地块归属不可悬空');
const d=demo();d.characters.push({id:'c_5',name:'甲'});open(d);
check(R.incoming(current(),'characters',4).some(hit=>hit.path==='relations.0.from'&&hit.warning),'同名对应未决');
check(!R.incoming(current(),'characters',4).some(hit=>hit.path==='factions.0.leader'),'成对编号优先');
const e=demo();e.playerInfo.characterId='c_2';open(e);
refuse(()=>choose('playerInfo.characterName','c_4'),/标记/);
const numeric=demo();numeric.items=[{id:10,name:'物一',quantity:1}];open(numeric);
same(R.duplicate(R.target('items',0),'物二').id,11);
same(R.examine(R.target('items',1)).blocked,false);
const time=demo();time.events.historical.push({id:'evt_3',name:'三',description:'单独正文'});open(time);
const ev=R.duplicate(R.target('events.historical',2),'四');same(value('events.historical.3.name'),'四');
check(ev.id && ev.id!==time.events.historical[2].id,'多分组事件新编号');
const foreign=demo();foreign.nativeStart={schemaVersion:9,profiles:[{playerCharacterId:'c_4'}]};open(foreign);
same(L.create(current()).describe('playerInfo.characterName'),null);check(R.examine(R.target('characters',3)).blocked,'原生开局编号不可悬空');
console.log('PASS 条目闭环、开局身份、编号与依赖保护：'+n+' 断言');
