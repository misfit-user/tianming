#!/usr/bin/env node
// 剧本工坊 · 舆图数据层（web/workshop-atlas/scroll-atlas-model.js，移植自 Codex 工坊分支）的冒烟：
// 每笔舆图命令只产出路径清单；按清单取值能重放、能撤回、能重做，原卷不被改动；坏指令整笔拒收。
// 默认连三卷官方剧本一起跑；--quick 只跑合成的边角例子。
'use strict';
const A=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const M=require('../workshop-atlas/scroll-atlas-model.js'),S=M.shape;
const sha=o=>crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex');
let passed=0;
function check(label,run){run();console.log('PASS',++passed,label);}
const copy=v=>JSON.parse(JSON.stringify(v));
// 工作本与国师的草稿交来的卷，根以下都是冻住的（web/ui/workshop/model/settle.js）：引擎哪一步就地写了原卷，当场报错
const cold=v=>{if(v===null||typeof v!=='object'||Object.isFrozen(v))return;for(const k in v)cold(v[k]);Object.freeze(v);};
function square(id,x,owner,parent){
  const p=[[x,0],[x+10,0],[x+10,5],[x+10,10],[x,10],[x,5],[x,0]];
  return {id,name:'同县',title:'同县',owner,factionId:owner,parentId:parent,circuitName:'同道',terrain:'plains',points:p,
    coords:p.flat(),polygon:p.map(([x,y])=>({x,y})),geometry:{type:'Polygon',coordinates:[p]},path:S.pathOf([[p]]),extra:'do not remove'};
}
const sc={id:'x',factions:[{id:'east',name:'东',color:'#BA1122'},{id:'west',name:'西',color:'#aaee66'}],
  map:{width:50,height:30,regions:[square('a',0,'east','e'),square('b',10,'west','w'),square('c',20,'west','e')],
    circuitRegistry:[{key:'e',name:'同道'},{key:'w',name:'同道'}],edges:[{from:'a',to:'b',sharedBoundaryLength:10}]},
  other:{meta:1}};
sc.mapData=copy(sc.map);sc.mapData.regions.reverse();sc.mapData.legacy='untouched';
const idx=M.index(sc);
function roundTrip(s,edit) {
  Object.values(s).forEach(cold);
  const before=sha(s),p=M.plan(s,edit),after=sha(p.next);
  A.notEqual(before,after);A.equal(sha(s),before,'original mutated');
  const history=M.copyFrom(s,p.next,p.paths);
  A.equal(sha(history),after,'history differs');
  const restored=M.copyFrom(p.next,s,p.paths);
  A.equal(sha(restored),before,'undo differs');
  A.equal(sha(M.copyFrom(restored,history,p.paths)),after,'redo differs');
  A.ok(!p.paths.some(path=>path.some(x=>typeof x==='object')));
  return p.next;
}
check('same names are not identifiers; mixed circuit splits by owner',()=>{
  A.equal(idx.circuits.size,2);A.equal(idx.slices.size,3);A.equal(idx.byName.get('同县').length,3);
  A.notEqual(idx.cells[1].slice.key,idx.cells[2].slice.key);
});
check('reordered map and mapData, direct references intact',()=>{
  const out=roundTrip(sc,{kind:'cell',id:'b',values:{ownerId:'east',name:'新县',terrain:'forest'}});
  for(const k of ['map','mapData']) {
    const r=out[k].regions.find(x=>x.id==='b');
    A.equal(r.owner,'east');A.equal(r.initialOwner,'east');A.equal(r.title,'新县');A.equal(r.extra,'do not remove');
    A.equal(out[k].regions.find(x=>x.id==='c').name,'同县');
  }
  A.equal(out.mapData.legacy,'untouched');A.strictEqual(out.other,sc.other);
  A.strictEqual(out.map.regions[1].points,sc.map.regions[1].points);
});
check('one registry only; every owner slice shares its new label',()=>{
  const n=roundTrip(sc,{kind:'circuit',id:'e',name:'北道'});
  A.deepEqual(n.map.regions.map(x=>x.circuitName),['北道','同道','北道']);
  A.deepEqual(n.mapData.circuitRegistry.map(x=>x.name),['北道','同道']);
});
check('shared boundary and all geometry encodings stay stitched',()=>{
  const n=roundTrip(sc,{kind:'boundary',id:'a',from:[10,5],to:[11,5]});
  for(const k of ['map','mapData']) {
    A.ok(n[k].edges[0].sharedBoundaryLength>10);
    for(const id of ['a','b']) {
      const r=n[k].regions.find(x=>x.id===id);
      A.ok(r.points.some(p=>S.eq(p,[11,5])));A.ok(!r.points.some(p=>S.eq(p,[10,5])));
      A.ok(r.polygon.some(p=>p.x===11&&p.y===5));A.ok(r.coords.includes(11));A.ok(r.path.includes('11,5'));
      A.deepEqual(r.geometry.coordinates[0],r.points);
    }
  }
});
check('settled outlines are sounded once per sheet; a loose one edited in place is sounded again',()=>{
  const broken=s=>M.audit(s).problems.filter(p=>p.code==='geometry').map(p=>p.id),s=copy(sc);
  A.deepEqual(broken(s),[]);
  for(const k of ['map','mapData'])s[k].regions.find(r=>r.id==='a').geometry.coordinates[0][1][0]=999;
  A.deepEqual(broken(s),['a']);
  Object.values(s).forEach(cold);
  A.deepEqual(broken(s),['a']);A.deepEqual(broken(s),['a']);
  A.deepEqual(broken({...s,map:{...s.map,width:1000},mapData:{...s.mapData,width:1000}}),[]);
});
check('audit tells a mirror whose outline differs from one that only is another copy',()=>{
  const differ=s=>M.audit(s).problems.filter(p=>p.code==='mirror'&&p.id==='b').length,s=copy(sc);
  A.equal(differ(s),0);
  s.mapData.regions.find(r=>r.id==='b').geometry.coordinates[0][2][0]+=.5;
  A.equal(differ(s),1);
});
check('multi-polygon hole and separate island survive a coast edit',()=>{
  const s=copy(sc),r=s.map.regions[0];
  r.geometry={type:'MultiPolygon',coordinates:[r.geometry.coordinates.concat([[[2,2],[3,2],[3,3],[2,2]]]),[[[33,2],[36,2],[35,3],[33,2]]]]};
  r.holes=[r.geometry.coordinates[0][1]];r.extraPolygons=[r.geometry.coordinates[1][0]];
  delete s.mapData;
  const out=roundTrip(s,{kind:'boundary',id:'a',from:[10,5],to:[10.2,5]}).map.regions[0];
  A.deepEqual(out.holes,r.holes);A.deepEqual(out.extraPolygons,r.extraPolygons);
  A.equal((out.path.match(/M/g)||[]).length,3);
});
for(const [name,mutate,edit,error] of [
  ['duplicate ID',s=>s.map.regions[1].id='a',null,/编号/],
  ['stale duplicate map',s=>s.mapData.regions[2].terrain='swamp',null,/原值/],
  ['missing owner',()=>{},{kind:'cell',id:'a',values:{ownerId:'missing'}},/本卷/],
  ['duplicate faction name',s=>s.factions[1].name='东',null,/势力名称/],
  ['arbitrary field injection',()=>{},{kind:'cell',id:'a',values:{ownerId:'west',population:1}},/只接受/],
  ['locked neighbor',s=>s.map.regions[1].mutable=false,{kind:'boundary',id:'a',from:[10,5],to:[11,5]},/锁定/],
  ['extreme move',()=>{},{kind:'boundary',id:'a',from:[10,5],to:[32,5]},/过大|微调/],
  ['coincident point',()=>{},{kind:'boundary',id:'a',from:[10,5],to:[10,0]},/重合/],
  ['missing stable ID',s=>delete s.mapData.regions[2].id,null,/编号/],
  ['invalid vertex',()=>{},{kind:'boundary',id:'a',from:[10,5],to:[NaN,1]},/界点/],
  ['duplicate circuit key',s=>s.map.circuitRegistry.push({key:'e',name:'非此道'}),{kind:'circuit',id:'e',name:'新名'},/唯一/],
]) check('refuse '+name+' without dirtying input',()=>{
  const s=copy(sc);mutate(s);const before=sha(s);
  A.throws(()=>M.plan(s,edit||{kind:'cell',id:'a',values:{ownerId:'west'}}),error);
  A.equal(sha(s),before);
});
check('create first named circuit and draw a territory on a truly empty document',()=>{
  const s={id:'draft',factions:[{id:'one',name:'南庭',color:'#983827'}]};
  const e={kind:'draw',id:'',name:'京城',circuitName:'京畿',ownerId:'one',points:[[40,40],[120,40],[120,90],[40,90]]};
  const out=roundTrip(s,e),idx=M.index(out);
  A.equal(idx.cells.length,1);A.equal(idx.cells[0].slice.label,'京畿');A.equal(idx.cells[0].owner,'one');
  A.deepEqual(idx.cells[0].r.center,[80,65]);
  const next=roundTrip(out,{...e,name:'郊县',circuitId:idx.cells[0].slice.id,points:[[120,40],[200,40],[200,90],[120,90]]});
  const i=M.index(next);A.equal(i.circuits.size,1);A.equal(i.cells.length,2);
  A.equal(i.map.edges[0].sharedBoundaryLength,50);
  A.deepEqual(i.cells[0].r.neighbors,[i.cells[1].id]);A.deepEqual(i.cells[1].r.neighbors,[i.cells[0].id]);
  const third=roundTrip(next,{...e,name:'西桥',circuitId:i.cells[0].slice.id,
    points:[[40,90],[120,90],[200,90],[200,140],[40,140]]});
  A.equal(third.map.edges.length,3);
  A.equal(third.map.regions[2].neighbors.length,2);
  A.throws(()=>M.plan(next,{...e,name:'重叠',circuitId:i.cells[0].slice.id,points:[[51,42],[90,44],[83,55]]}),/重叠/);
  A.throws(()=>M.plan(next,{...e,name:'叉',circuitId:i.cells[0].slice.id,points:[[250,40],[299,98],[299,40],[250,98]]}),/界线交叉/);
});
check('a drawn circuit taken over leaves no empty province: its record goes to whoever holds more of it',()=>{
  let s={id:'draft',factions:['one','two','three'].map(id=>({id,name:id,color:'#983827'}))};
  const box=x=>[[x,40],[x+50,40],[x+50,90],[x,90]],give=(id,ownerId)=>{s=roundTrip(s,{kind:'cell',id,values:{ownerId}});};
  for(const [i,name] of ['甲','乙','丙'].entries())s=M.plan(s,{kind:'draw',id:'',ownerId:'one',name,points:box(50+i*50),
    ...(i?{circuitId:M.index(s).cells[0].slice.id}:{circuitName:'京畿'})}).next;
  s.adminHierarchy.one.divisions[0].governor='张三';
  const [a,b,c]=M.index(s).cells.map(x=>x.id),held=k=>s.adminHierarchy[k].divisions.map(p=>[p.name,p.governor,p.children.length]);
  give(a,'two');A.deepEqual(held('one'),[['京畿','张三',2]]);A.deepEqual(held('two'),[['京畿',undefined,1]]);
  give(b,'two');give(c,'three');
  A.deepEqual([held('one'),held('two'),held('three')],[[],[['京畿','张三',2]],[['京畿',undefined,1]]]);
  A.equal(M.audit(s).ok,true);
});
check('rename only anchored place labels, never rewrite textual IDs or troop affiliation',()=>{
  const s=copy(sc),id='b',label='原州';
  s.map.regions[1].name=label;s.mapData.regions[1].name=label;
  s.characters=[{name:'某人',mapRegionId:id,location:'原州南门外',mapLocationBinding:{regionId:id,regionName:label,sourceText:'原州南门外'}}];
  s.military={initialTroops:[
    {name:'官军',garrison:id,location:id,garrisonName:label,locationName:label,regionHint:label,faction:'西'},
    {name:'北营',garrison:label,regionId:'a',garrisonRegionName:label,regionHint:label},
    {name:'散驻',garrison:label},
    {name:'北郡',garrison:'南门',regionId:id,garrisonRegionName:label,mapLocationBinding:{regionId:id,regionName:label,sourceText:'南门'}}]};
  s.factions[0].provinceIds=[];s.factions[1].provinceIds=[id];
  const a=roundTrip(s,{kind:'cell',id,values:{name:'北州',ownerId:'east'}});
  const [army,other,free,guard]=a.military.initialTroops;
  A.equal(army.garrison,id);A.equal(army.location,id);
  A.equal(army.locationName,'北州');A.equal(army.garrisonName,'北州');A.equal(army.regionHint,'北州');A.equal(army.faction,'西');
  A.equal(guard.garrisonRegionName,'北州');A.equal(guard.mapLocationBinding.regionName,'北州');A.equal(guard.garrison,'南门');
  A.equal(a.characters[0].mapLocationBinding.regionName,'北州');A.equal(a.characters[0].location,'原州南门外');
  A.equal(other.garrisonRegionName,label);A.equal(free.garrison,label);
  A.deepEqual(a.factions.map(x=>x.provinceIds),[[id],[]]);
  A.deepEqual(a.map.regions[1].aliases,[label]);
  s.cities=[{name:'西都',mapRegionId:id,regionId:'a'}];
  A.throws(()=>M.plan(s,{kind:'cell',id,values:{ownerId:'east'}}),/城邑/);
  delete s.cities;
  s.characters=[{...s.characters[0],regionId:'a'}];
  A.throws(()=>M.plan(s,{kind:'cell',id,values:{name:'北州'}}),/驻地/);
});
check('complete a starter shape without losing identity, ownership legend, or troops',()=>{
  const s={id:'starter',factions:[{id:'court',name:'朝廷'}],adminHierarchy:[{id:'j',name:'京畿'}],
    map:{width:1200,height:720,source:'scenario-editor-reset-starter',factions:[{key:'朝廷',label:'朝廷'}],
      regions:[{id:'capital',name:'京师',adminBinding:'京畿',ownerKey:'朝廷',troops:12000}]}};
  const out=roundTrip(s,{kind:'draw',id:'capital',ownerId:'court',circuitName:'京畿',points:[[100,200],[450,200],[460,400],[150,440]]});
  const c=M.index(out).cells[0];
  A.equal(c.id,'capital');A.equal(c.owner,'court');A.equal(c.r.troops,12000);A.equal(c.slice.id,'j');
  A.equal(out.map.factions.length,1);
});
if(!process.argv.includes('--quick')) {
  const dir=path.resolve(__dirname,'../../scenarios'),files=fs.readdirSync(dir).filter(x=>x.includes('官方')&&x.endsWith('.json'));
  A.equal(files.length,3);
  for(const file of files) {
    const s=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8')),idx=M.index(s),c=idx.cells[1],target=[...idx.factions.values()].find(x=>x.id!==c.owner&&idx.realms.has(x.id));
    const l=file.slice(0,2);
    check(l+' exact hierarchy',()=>{
      A.deepEqual([idx.cells.length,idx.circuits.size,idx.slices.size],({'天启':[307,43,43],'晚唐':[575,107,107],'绍宋':[566,101,104]})[l]);
      A.equal(idx.cells.filter(c=>c.why).length,0);A.equal(M.canDraw(s),false);
    });
    check(l+' owner, terrain, name, account, history',()=>{
      const out=roundTrip(s,{kind:'cell',id:c.id,values:{ownerId:target.id,name:c.label+'勘校',terrain:'forest'}});
      const x=M.index(out).byId.get(c.id)[0];
      A.equal(x.owner,target.id);A.equal(x.r.parentId,c.r.parentId);
      A.equal(x.r.data?.dejureOwner,c.r.data?.dejureOwner);
      A.ok(out.adminHierarchy[target.id]||out.adminHierarchy.player?.factionId===target.id);
      if(s.publicTreasuryConfig?.schema==='tm-public-treasury/2') {
        const a=out.publicTreasuryConfig.accounts.find(a=>a.source?.kind==='region'&&a.source.id===c.r.adminBinding);
        A.equal(a.factionId,target.id,'treasury matches transferred source');
      }
    });
    check(l+' a circuit changes hands with its province record; split, the record goes with the larger part',()=>{
      const j=M.jurisdictions(s,idx),slice=[...idx.slices.values()].find(x=>x.cells.length>2&&j.slices.get(x.key)?.node.capitalChildId);
      const was=j.slices.get(slice.key),[t,u]=[...idx.factions.values()].filter(x=>x.id!==slice.owner&&idx.realms.has(x.id));
      const give=(sc,cells,to)=>cells.reduce((n,c)=>M.plan(n,{kind:'cell',id:c.id,values:{ownerId:to}}).next,sc);
      const where=(sc,id=was.node.id)=>{const slot=M.jurisdictions(sc).byId.get(id)[0];return {key:slot.rootKey,node:slot.node};};
      const record=({children,prefectures,factionId,factionName,...own})=>({...own,seats:children.map(c=>c.id)});
      const whole=give(s,slice.cells,t.id),got=where(whole);
      A.equal(whole.adminHierarchy[got.key].factionId||got.key,t.id);
      A.deepEqual(record(got.node),record(was.node),'the whole record, sums and seat included');
      A.deepEqual(where(give(whole,slice.cells,slice.owner)).key,was.rootKey);
      const bare=[...idx.slices.values()].find(x=>{const n=j.slices.get(x.key)?.node;return x.cells.length>1&&x.cells.length<9&&n?.population?.mouths===0&&n.children.some(c=>c.population>0);});
      A.equal(!!bare,l==='晚唐');
      if(bare) {
        const n=j.slices.get(bare.key).node,to=[...idx.factions.values()].find(x=>x.id!==bare.owner&&idx.realms.has(x.id)).id;
        const tidy=x=>({...record(x),seats:x.children.map(c=>c.id).sort()});
        A.deepEqual(tidy(where(give(s,bare.cells,to),n.id).node),tidy(n),'a province never tallied (population 0) is not tallied by moving');
      }
      const split=give(give(s,slice.cells.slice(0,-1),t.id),slice.cells.slice(-1),u.id),part=where(split);
      A.equal(part.key,got.key);A.equal(part.node.children.length,slice.cells.length-1);
      const heads=n=>n.populationDetail.mouths;
      A.equal(heads(part.node),heads(was.node)-heads(was.node.children.find(n=>!part.node.children.some(m=>m.id===n.id))));
      A.equal(M.audit(split).ok,true);
    });
    check(l+' registry and matching member labels',()=>{
      const n=c.slice.label+'勘校',out=roundTrip(s,{kind:'circuit',id:c.slice.id,name:n});
      A.ok(M.index(out).circuits.get(c.slice.id).members.every(m=>m.region.circuitName===n));
    });
    check(l+' real common edge editable and reversible',()=>{
      const ring=S.polygons(c.r)[0][0];
      for(let i=0;i<Math.min(50,S.size(ring));i++) {
        const from=ring[i],prev=ring[i?i-1:S.size(ring)-1],to=from.map((n,j)=>+(n+(prev[j]-n)*0.09).toFixed(7));
        let moved;try{moved=S.move(idx.map,c.i,from,to);}catch(_){continue;}
        if(moved.regions.length<2) continue;
        const out=roundTrip(s,{kind:'boundary',id:c.id,from,to});
        for(const row of moved.regions) A.ok(S.polygons(out.map.regions[row.i]).some(poly=>poly.some(r=>r.some(x=>S.eq(x,to)))));
        return;
      }
      throw Error('no safe common point');
    });
  }
}
console.log('PASS total '+passed);
