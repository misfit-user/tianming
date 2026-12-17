'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const stage=process.argv[2]||'fixed',dir=process.argv[3]||path.resolve(__dirname,'..');
const Mem=require(path.join(dir,'preview/scroll-atlas-memory.js'));
const M=require(path.join(dir,'preview/scroll-atlas-model.js'));
const sha=s=>crypto.createHash('sha256').update(JSON.stringify(s)).digest('hex');
function shape(id,x,owner,circuit,rail){
 const points=rail||[[x,0],[x+10,0],[x+10,5],[x+10,10],[x,10],[x,5],[x,0]];
 return {id,name:id,owner,factionId:owner,parentId:circuit,circuitName:circuit,terrain:'plains',
   points:structuredClone(points),coords:structuredClone(points),polygon:structuredClone(points),
   geometry:{type:'Polygon',coordinates:[structuredClone(points)]},path:M.shape.pathOf([[points]]),extra:{remark:'keep'}};
}
const dense=[];
for(let step=0;step<5008;step++)dense.push([300000+step,300000]);
for(let step=0;step<5008;step++)dense.push([305008,300000+step]);
for(let step=0;step<5008;step++)dense.push([305008-step,305008]);
for(let step=0;step<5008;step++)dense.push([300000,305008-step]);
dense.push(dense[0].slice());
const a=shape('a',0,'west','w'), b=shape('b',10,'east','e'), c=shape('dense',0,'east','e',dense);
const e=shape('legacy',60,'east','e');
e.coords=e.points.flat();e.polygon=e.points.map(([x,y])=>({x,y}));
const ordinary={id:'alias-rail-bench',factions:[{id:'west',name:'West'},{id:'east',name:'East'}],
  map:{width:400000,height:400000,regions:[a,b,c,e],circuitRegistry:[{key:'e',name:'e'},{key:'w',name:'w'}],
    edges:[{from:'a',to:'b',sharedBoundaryLength:10}]}};
ordinary.mapData=structuredClone(ordinary.map);
ordinary.mapData.regions.reverse();
ordinary.mapData.legacy='keep legacy';
const old=sha(ordinary);
function counts(sc){
 const unique=new Set();
 for(const map of [sc.map,sc.mapData])
  for(const r of map.regions){
   for(const v of [r.points,r.coords,r.polygon,r.geometry?.coordinates?.[0]])
    if(Array.isArray(v))unique.add(v);
  }
 return [...unique].reduce((s,p)=>({rails:s.rails+1,slots:s.slots+p.length,encodedBytes:s.encodedBytes+Buffer.byteLength(JSON.stringify(p))}),{rails:0,slots:0,encodedBytes:0});
}
const raw=counts(ordinary);Mem.compact(ordinary);const compacted=counts(ordinary);
assert.equal(sha(ordinary),old);
for(const k of ['map','mapData']){
 const target=ordinary[k].regions.find(r=>r.id==='dense'),legacy=ordinary[k].regions.find(r=>r.id==='legacy');
 assert(Object.isFrozen(target.points));assert(Object.isFrozen(target.points[0]));
 assert.equal(target.points===target.coords,stage==='fixed');
 assert.equal(target.points===target.polygon,stage==='fixed');
 assert.notEqual(legacy.points,legacy.coords);
 assert.notEqual(legacy.points,legacy.polygon);
 assert.equal(typeof legacy.coords[0],'number');assert.equal(typeof legacy.polygon[0].x,'number');
}
assert(stage!=='fixed'||raw.slots-compacted.slots>=2*dense.length);
const draft=Mem.clone(ordinary,structuredClone);
assert.equal(sha(draft),old);
assert.notEqual(draft.map,ordinary.map);
assert.notEqual(draft.map.regions[0],ordinary.map.regions[0]);
assert.notEqual(draft.map.regions[0].extra,ordinary.map.regions[0].extra);
assert.equal(draft.map.regions[0].points,ordinary.map.regions[0].points);
assert.throws(()=>{draft.map.regions[0].points[0][0]=70;},TypeError);
const move=M.plan(draft,{kind:'boundary',id:'a',from:[10,5],to:[11,5]});
assert.equal(sha(ordinary),old);assert.notEqual(sha(move.next),old);
for(const k of ['map','mapData']){
 for(const id of ['a','b']){
   const r=move.next[k].regions.find(p=>p.id===id), oldRegion=draft[k].regions.find(p=>p.id===id);
   assert.notEqual(r.points,oldRegion.points);
   for(const stem of ['points','coords','polygon']) assert(r[stem].some(([x,y])=>x===11&&y===5),stem);
   assert(!oldRegion.coords.some(([x])=>x===11));
 }
 const untouched=draft[k].regions.find(x=>x.id==='dense');
 assert.equal(move.next[k].regions.find(x=>x.id==='dense').points,untouched.points);
}
const undo=M.copyFrom(move.next,draft,move.paths);
assert.equal(sha(undo),old);assert.equal(sha(M.copyFrom(undo,move.next,move.paths)),sha(move.next));
const reserved=structuredClone(ordinary);
const altered=reserved.map.regions.find(r=>r.id==='a');
altered.coords=structuredClone(altered.coords);
altered.coords[0][0]+=9;
const reservedHash=sha(reserved);
Mem.compact(reserved);
assert.equal(sha(reserved),reservedHash);
assert.notEqual(reserved.map.regions.find(r=>r.id==='a').points,reserved.map.regions.find(r=>r.id==='a').coords);
console.log('fixture',stage,JSON.stringify({worldBytes:Buffer.byteLength(JSON.stringify(ordinary)),raw,compacted,exactHash:old}));
const generated=path.join(dir,'scenarios/tianqi7-1627.js');
if(fs.existsSync(generated)){
 const cx={};vm.runInNewContext(fs.readFileSync(generated,'utf8'),cx);
 const sc=cx.TMOfficialScenarioBuiltins['sc-tianqi7-1627'],same=sha(sc),before=counts(sc);
 Mem.compact(sc,true);const wire=structuredClone(sc);Mem.compact(wire);
 assert.equal(sha(wire),same);
 console.log('official static only',stage,JSON.stringify({sourceBytes:Buffer.byteLength(JSON.stringify(wire)),before,compacted:counts(wire),hash:same}));
}
