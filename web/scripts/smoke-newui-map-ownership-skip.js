'use strict';
// Actual new-UI selector, syncOwnership and scene setOwnership with only the
// WebGL draw operations replaced by counters. No network or saved game needed.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ui = path.resolve(__dirname, '../ui');
const read = f => fs.readFileSync(path.join(ui, f), 'utf8');
const desk = read('screens/desk.js'), scene = read('scene/map/index.js');
const fragment = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert(i >= 0 && j > i); return s.slice(i, j); };
const sync = fragment(desk, '  function syncOwnership() {', '\n  // ---------- 推演');
const setOwnership = fragment(scene, '    setOwnership(changes) {', '\n    // 京城、要府');
assert.match(desk, /const mr = game\.select\.mapRegions\(true\)/);
assert.match(desk, /game.on\('game:advanced', syncOwnership\)/);
assert.match(desk, /game.on\('clock:month', .*syncOwnership\(\)/);
function sample() {
  const points=[[0,0],[1.00003,2],[1,3],[3,0]];
  const outer=structuredClone(points), hole=[[1,1],[1,2],[2,1]], island=[[5,1],[5,2],[6,1]];
  return {id:'custom',width:20,height:25,projection:{scale:2},factions:{A:{name:'甲',color:'#abc'},B:{name:'乙',color:'#def'}},regions:[
    {id:'N',name:'甲县',points,referenceSeat:[2,3],owner:'A',factionId:'A',path:'M0 0',holes:[structuredClone(hole)],
     geometry:{type:'MultiPolygon',coordinates:[[outer,hole],[island]]}},
    {id:'S',name:'乙县',owner:'B',points:structuredClone(points),geometry:{type:'Polygon',coordinates:[structuredClone(points)]}}
  ]};
}
let points=0, source, matrix;
function reset() {
  source=sample();
  globalThis.GM={mapData:source,sid:'custom',_timelineId:'1',_campaignId:'a'};
  globalThis.P={mapData:source};
  globalThis._tmLoadGen=0;
  globalThis.peekMapSource=()=>source;
  matrix={is2D:true,a:1,b:0,c:0,d:1,e:0,f:0,transformPoint(p){points++;return p;}};
  globalThis.TMShanheRuntime={projection:()=>({world:matrix})};
}
globalThis.window=globalThis;
globalThis.DOMPoint=class {constructor(x,y){this.x=x;this.y=y;}};
(async()=>{
  const moduleURL = src => 'data:text/javascript;base64,'+Buffer.from(src).toString('base64');
  const s=await import(moduleURL(read('adapter/select.js').replace('./currency.js',moduleURL(read('adapter/currency.js')))));
  const {createBus}=await import(moduleURL(read('core/bus.js')));
  reset();
  const mr=s.mapRegions(true);
  const bus=createBus();
  let full=0, hide=0, clear=0, marks=0, borders=0, labels=0;
  const map=Function('regions','applyPolitics','labels','labelData','return ({'+setOwnership+'})')(
    mr.regions,()=>borders++,{setData(x){assert.equal(x[0].faction,'C');labels++;}},()=>mr.regions);
  map.select=x=>{assert.equal(x,null);clear++;};
  const game={select:{...s,mapRegions(){full++;return s.mapRegions();}}};
  const cb=Function('game','mapRegionList','factions','map','card','marks','return ('+sync+')')(
    game,mr.regions,mr.factions,map,{classList:{add(c){assert.equal(c,'hide');hide++;}}},{refresh(){marks++;}});
  const off=bus.on('game:advanced',cb);
  const before=points;
  bus.emit('game:advanced');bus.emit('game:advanced');
  assert.deepEqual([full,points,hide,clear,marks,borders,labels],[0,before,0,0,0,0,0]);
  source.factions.C={name:'丙',color:'#567',short:'丙'};
  source.regions[0].factionId='C';
  bus.emit('game:advanced');bus.emit('game:advanced');
  assert.deepEqual([full,hide,clear,marks,borders,labels],[1,1,1,1,1,1]);
  assert.deepEqual(mr.factions.C,source.factions.C);assert.equal(mr.regions[0].faction,'C');
  source.factions.C.color='#789';bus.emit('game:advanced');
  assert.equal(full,2);assert.equal(borders,1,'color alone must preserve the prior ownership-only behavior');
  off();bus.emit('game:advanced');assert.equal(full,2);

  const mutations={
    'other projection':()=>{matrix.e=2;},
    'map projection definition':m=>{m.projection.scale=3;},
    'secondary coordinate below displayed precision':m=>{m.regions[0].points[1][0]+=1e-8;},
    'unsampled hole':m=>{m.regions[0].geometry.coordinates[0][1][2][1]+=1e-8;},
    'shared primary changed independently':m=>{m.regions[0].geometry.coordinates[0][0][1][0]+=1e-8;},
    'geometry type':m=>{m.regions[0].geometry.type='Polygon';},
    'island':m=>{m.regions[0].geometry.coordinates[1][0][1][0]=0;},
    'same rings regrouped':m=>{const c=m.regions[0].geometry.coordinates;c[1].unshift(c[0].pop());},
    'holes':m=>{m.regions[0].holes[0][2][0]=4;},
    'changed seat':m=>{m.regions[0].referenceSeat[0]=0;},
    'same-length path':m=>{m.regions[0].path='M0 1';},
    'removed row':m=>m.regions.pop(),
    'reorder':m=>m.regions.reverse(),
    'duplicated id':m=>{m.regions[0].id='S';},
    'replace region':m=>{m.regions[1]=structuredClone(m.regions[1]);},
    'replace array':m=>{m.regions=m.regions.slice();},
    'owner only':m=>{m.regions[1].owner='A';},
    'factionId only':m=>{m.regions[0].factionId='B';},
    'replace source':m=>{source=structuredClone(m);},
    'rollback same world':m=>{source=GM.mapData=P.mapData=structuredClone(m);},
    'replace world':()=>{globalThis.GM={...GM};},
    'replace project':()=>{globalThis.P={...P};},
    'load generation':()=>{globalThis._tmLoadGen++;},
    'campaign':()=>{GM._campaignId='b';},
    'timeline':()=>{GM._timelineId='2';},
    'source unavailable':()=>{globalThis.peekMapSource=()=>{throw Error('loading');};}
  };
  for(const [name,mutate] of Object.entries(mutations)){
    reset();const v=s.mapRegions(true);
    assert(s.mapOwnershipUnchanged(v.regions,v.factions),name);
    await Promise.resolve();mutate(source);
    assert.equal(s.mapOwnershipUnchanged(v.regions,v.factions),false,name);
  }
  reset();source.regions[1].id='N';
  const duplicate=s.mapRegions(true);assert(!s.mapOwnershipUnchanged(duplicate.regions,duplicate.factions));
  reset();source.regions[1].points=[];delete source.regions[1].geometry;
  const filtered=s.mapRegions(true);assert.equal(filtered.regions.length,1);
  assert(!s.mapOwnershipUnchanged(filtered.regions,filtered.factions));
  reset();const unwatched=s.mapRegions();assert(!s.mapOwnershipUnchanged(unwatched.regions,unwatched.factions));
  // Execute the real load/release bodies out of order, with the old view still held.
  const release=fragment(desk,'  function releaseOwnershipView() {','\n  }')+'\n  }';
  const load=fragment(desk,'  async function loadWorld() {','\n  // 回合过后');
  assert.match(desk,/hide\(\) \{\s+releaseOwnershipView\(\)/);
  const pending=[],visible=[],ready=[];
  const lifecycle=Function('game','map','bus',`
    let settleGen=0,mapWorldGen=0,mapRegionList=[],factions={},capitalIdx,capitalSet,seatNames;
    const sceneCache=new Map(),placeMemo=new Map(),settleMemo=new Map(),regionDl={};
    const h=()=>{},replaceChildren=()=>{},applyFocus=async()=>{},prewarmWorld=async()=>{},marks={refresh(){}};
    ${release}
    ${load}
    return {loadWorld,releaseOwnershipView,view:()=>({regions:mapRegionList,factions})};
  `)({select:{...s,mapSeats:()=>({capitals:[],seats:[]}),settlements:()=>new Promise(r=>pending.push(r))}},
     {setWorld:async({regions})=>visible.push(regions.mapId)}, {emit:e=>ready.push(e)});
  reset();const slow=lifecycle.loadWorld(),stale=lifecycle.view();
  assert(s.mapOwnershipUnchanged(stale.regions,stale.factions));
  reset();source.id='new';
  const fast=lifecycle.loadWorld(),current=lifecycle.view();
  assert(!s.mapOwnershipUnchanged(stale.regions,stale.factions));
  pending[1](null);assert(await fast);pending[0](null);assert.equal(await slow,false);
  assert.deepEqual(visible,['new']);assert.deepEqual(ready,['world:ready']);
  assert(s.mapOwnershipUnchanged(current.regions,current.factions));
  lifecycle.releaseOwnershipView();
  assert(!s.mapOwnershipUnchanged(current.regions,current.factions));
  const abandoned=lifecycle.loadWorld();lifecycle.releaseOwnershipView();pending[2](null);
  assert.equal(await abandoned,false);assert.deepEqual(visible,['new']);
  console.log('PASS replacing a world or hiding while loading releases the probe and rejects late settlement work');
  console.log('PASS unchanged/real transfer/color-only/repeat/unsubscribe, '+Object.keys(mutations).length+' invalidations, duplicate/filtered/unwatched');
})().catch(err=>{console.error(err);process.exitCode=1;});
