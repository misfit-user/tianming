#!/usr/bin/env node
'use strict';
// 与预览使用相同的字段表和选择器，不注入外部模型、身份或其他工程的目录。
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
global.window=global;
require('../preview/scroll-locale.js');require('../preview/scroll-fields.js');require('../preview/scroll-links.js');
const L=TM.ScrollLinks,F=TM.ScrollFields;
const places=[{id:'r1',name:'京城',circuitName:'京畿'},{id:'r2',name:'同县',circuitName:'浙西道'},{id:'r3',name:'同县',circuitName:'淮北道'}];
const sc={
 factions:[{id:'a',name:'南庭',leader:'沈安',leaderId:'p',capital:'京城',internalParties:['江右','旧称'],naturalAllies:['b']},
  {id:'b',name:'朔州',leader:'薛胜',capitalName:'北城',capitalId:'north'},
  {id:'c',name:'西海',capital:'蜀中·旧馆',capitalName:'蜀中·旧馆'}],
 parties:[{id:'p1',name:'江右',officePositions:['少师','旧职']},{id:'p2',name:'浙东'}],
 characters:[{id:'p',name:'沈安',birthplace:'杭州·钱塘',concurrentTitle:'署中枢',title:'太祖'},
             {id:'q',name:'薛胜',birthplace:'京城'}],
 families:[{id:'fam',name:'薛氏',ancestralSeat:'内郡·城外'}],
 cities:[{id:'north',name:'北城',mapRegionId:'r2',region:'河西·旧志'},
         {id:'south',name:'春台',mapRegionId:'r1',regionId:'r1',regionName:'京城'}],
 map:{regions:places},
 officeTree:[{id:'dept',name:'尚书省',positions:[{id:'o1',name:'尚书',ownerFactionId:'b'},{id:'o2',name:'少师',holder:'沈安'}]}],
 military:{initialTroops:[{commander:'沈安',commanderCharacterId:'p',commanderTitle:'兼太傅',faction:'南庭'}]}
};
let count=0;
const test=(title,cb)=>{cb();console.log('PASS',++count,title)};
const link=(p,s=sc)=>L.create(s).describe(p), own=(m,p,s=sc)=>F.groups(s,m,p,0).flatMap(g=>g[1].map(x=>x[0]));
function choose(p,v,s=sc) {
 const l=link(p,s);A.ok(l,p);const row=l.table.byId.get(v)?.[0];A.ok(row,p+' row '+v);
 const selected=l.multi?L.listEntries(l).concat({row}):row;
 return Object.fromEntries(L.changes(s,l,selected).map(x=>[x.path,x.to]));
}
test('选首领或统帅同时更新各卷原有的人物外键，不把旧头衔当作姓名',()=>{
 A.deepEqual(choose('factions.0.leader','q'),{'factions.0.leader':'薛胜','factions.0.leaderId':'q'});
 A.deepEqual(choose('military.initialTroops.0.commander','q'),{'military.initialTroops.0.commander':'薛胜','military.initialTroops.0.commanderCharacterId':'q'});
 A.equal(link('characters.0.title'),null);
});
test('纯地名都城同时可用城邑和地图来源，保留旧朝代的称呼',()=>{
 const l=link('factions.0.capital');A.equal(L.lookup(l).row.id,'r1');A.equal(l.suggest,true);
 A.deepEqual(choose(l.path,'north'),{[l.path]:'北城'});
 A.deepEqual(choose('factions.2.capitalName','r1'),{'factions.2.capitalName':'京城','factions.2.capital':'京城'});
 A.equal(sc.factions[2].capital,'蜀中·旧馆');
});
test('双字段都城只用原表 ID；不混用两个命名空间',()=>{
 const l=link('factions.1.capitalName');A.equal(l.kind,'city');A.ok(!l.table.byId.has('r1'));
 A.deepEqual(choose(l.path,'south'),{[l.path]:'春台','factions.1.capitalId':'south'});
 const c=structuredClone(sc);c.factions[1].capitalId='r1';
 A.equal(link(l.path,c).kind,'region');A.deepEqual(choose(l.path,'r3',c),{[l.path]:'同县','factions.1.capitalId':'r3'});
});
test('籍贯、祖籍、兼任职衔、军中职衔提供取名而非强制覆盖',()=>{
 for(const [p,kind] of [['characters.0.birthplace','region'],['families.0.ancestralSeat','region'],['characters.0.concurrentTitle','office'],['military.initialTroops.0.commanderTitle','office']]){
  const l=link(p);A.equal(l.kind,kind);A.ok(l.suggest);
  A.equal(Object.keys(choose(p,kind==='region'?'r1':'o1')).length,1);
 }
 A.equal(sc.characters[0].birthplace,'杭州·钱塘');A.equal(sc.military.initialTroops[0].commanderTitle,'兼太傅');
});
test('同名地块可从省道分辨，只有名称栏时拒绝含混引用',()=>{
 const l=link('characters.0.birthplace');
 A.match(l.table.byId.get('r2')[0].detail,/浙西道/);A.match(l.table.byId.get('r3')[0].detail,/淮北道/);
 A.throws(()=>choose(l.path,'r2'),/同名/);
 A.deepEqual(choose('cities.0.mapRegionId','r3'),{'cities.0.mapRegionId':'r3'});
});
test('城邑地块双编号联动，冲突时不选边，不覆盖地区原文',()=>{
 A.deepEqual(choose('cities.1.regionId','r2'),{'cities.1.regionId':'r2','cities.1.mapRegionId':'r2','cities.1.regionName':'同县'});
 const c=structuredClone(sc);c.cities[1].mapRegionId='r3';A.throws(()=>choose('cities.1.regionId','r2',c),/不一致/);
 A.equal(c.cities[0].region,'河西·旧志');
});
test('新建城邑也能明确绑定，按本卷其他城邑选编号格式',()=>{
 const c=structuredClone(sc);c.cities=[sc.cities[0],{name:'东郡'}];
 A.ok(own(4,'cities.1',c).includes('cities.1.mapRegionId'));
 A.deepEqual(choose('cities.1.mapRegionId','r2',c),{'cities.1.mapRegionId':'r2'});
 c.cities.shift();A.ok(own(4,'cities.0',c).includes('cities.0.regionId'));
});
test('盟友、党派和关联官职名单保留未匹配旧项，不能把自己列作盟友',()=>{
 A.deepEqual(choose('factions.0.naturalAllies','c'),{'factions.0.naturalAllies':['b','c']});
 A.throws(()=>choose('factions.0.naturalAllies','a'),/自身/);
 A.deepEqual(choose('factions.0.internalParties','p2'),{'factions.0.internalParties':['江右','旧称','浙东']});
 A.deepEqual(choose('parties.0.officePositions','o1'),{'parties.0.officePositions':['少师','旧职','尚书']});
});
test('官职建制只存编号的卷可从势力中选，其他岗位不受影响',()=>{
 const p='officeTree.0.positions.0.ownerFactionId';
 A.ok(own(3,'officeTree.0').includes(p));A.deepEqual(choose(p,'a'),{[p]:'a'});
});
test('选择过程中条目改名或被删，拒绝将旧选择写到新条目',()=>{
 const c=structuredClone(sc),l=link('factions.0.leader',c),row=l.table.byId.get('q')[0];
 c.characters[1].name='沈二';A.throws(()=>L.changes(c,l,row),/已变化/);A.equal(c.factions[0].leader,'沈安');
});
if(!process.argv.includes('--quick')) {
 const root=path.resolve(__dirname,'../../scenarios');
 for(const file of fs.readdirSync(root).filter(n=>n.includes('官方')&&n.endsWith('.json'))){
  const s=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));const d=L.create(s);
  const table=s.factions.map((x,i)=>d.describe('factions.'+i+'.'+('capitalName' in x?'capitalName':'capital'))).filter(x=>x&&x.raw);
  test(file.slice(0,2)+' · 实卷关联核验',()=>{
   A.ok(s.factions.every((x,i)=>d.describe('factions.'+i+'.leader').kind==='person'));
   A.ok(s.military.initialTroops.every((x,i)=>d.describe('military.initialTroops.'+i+'.commander').kind==='person'));
   const found=table.filter(l=>L.lookup(l).row);console.log('  都城可直接匹配',found.length,'/',table.length,'；剩余按原文保留');
   if(file.startsWith('绍宋')) A.equal(found.length,35);
   A.ok(s.characters.filter(x=>x.birthplace).every((x)=>d.describe('characters.'+s.characters.indexOf(x)+'.birthplace')?.suggest));
  });
 }
}
console.log('PASS total',count);
