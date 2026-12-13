'use strict';
const assert = require('assert').strict;
const { world, land, fac, person, write, load } = require('./lib-faction-ledger-fixture');
let passed = 0, failed = 0;
async function test(label, f) {
  try { await f(world()); passed++; }
  catch (e) { console.error('FAIL ' + label + ': ' + e.message.slice(0, 310)); failed++; }
}
function snapshot(c) { return JSON.stringify([c.GM, c.events, c.memories]); }
async function run() {

  const fs=require('fs'), path=require('path'), vm=require('vm');
  function setup(c) {
    delete fac(c,'A').isPlayer;
    c.GM.playerInfo={factionId:'A'};
    c.P.playerInfo={factionName:'丙'};
    c.syncFactionRelationsFromList([
      {from:'乙',to:'甲',value:-70},{from:'甲',to:'乙',value:25},
      {from:'乙',to:'丙',value:70},{from:'丙',to:'乙',value:-60},
      {from:'丁',to:'甲',value:0,directional:true}
    ]);
    Object.assign(fac(c,'B'),{territories:['津口'],playerRelation:90,allies:['旧盟'],relations:{旧盟:92}});
  }
  // 装原入口里嵌在界面、发信、问答回调内的实际计算段；其他文件直接整份装入。
  function statements(file, first, last) {
    const s=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    const tree=require('acorn').parse(s,{ecmaVersion:'latest'});
    function locate(node) {
      if (!node || !node.type) return;
      if (Array.isArray(node.body)) {
        const i=node.body.findIndex(first);
        const j=node.body.findIndex((n,k)=>k>=i && last(n));
        if (i>=0 && j>=i) return s.slice(node.body[i].start,node.body[j].end);
      }
      for (const sub of Object.values(node)) {
        for (const n of Array.isArray(sub)?sub:[sub]) {
          const found=locate(n);
          if (found) return found;
        }
      }
    }
    const body=locate(tree);
    if (!body) throw Error(file+' 入口改变');
    return body;
  }
  const decl=k=>n=>n.type==='VariableDeclaration'&&n.declarations[0].id.name===k;
  const fn=k=>n=>n.type==='FunctionDeclaration'&&n.id.name===k;
  await test('鸿雁：同一津口，乙敌甲而亲丙，换扮后无误拦',c=>{
    setup(c);load(c,'tm-hongyan-office.js'); c._ltIsRouteBlocked=()=>false;
    const route={fromLocation:'京师',toLocation:'津口'};
    assert.equal(c._ltIsSafePath(route),false);
    c.GM.playerInfo={factionId:'C'}; assert.equal(c._ltIsSafePath(route),true);
  });
  await test('奏疏：来方好恶、属地各算一次，换扮后回归正常',c=>{
    setup(c); c._ltIsRouteBlocked=()=>false;
    const rate=vm.runInContext('(function(ch,capital){'+statements('tm-memorials.js',decl('_hostileFacs'),n=>n.type==='IfStatement'&&n.test.name==='_inHostile')+'return _interceptRate;})',c);
    assert.ok(Math.abs(rate({location:'津口'},'京师')-.31)<1e-7);
    c.GM.playerInfo={factionId:'C'}; assert.equal(rate({location:'津口'},'京师'),.03);
  });
  await test('问对：只让在京且敌视当事方的使者窃听',c=>{
    setup(c);c._wdFactionValues=a=>a;c._wdIsAtCapital=p=>p.name==='乙使';
    const intel=n=>n.type==='ExpressionStatement'&&n.expression.callee?.object?.callee?.name==='_wdFactionValues'&&n.expression.callee.object.arguments[0]?.property?.name==='facs';
    const run=vm.runInContext('(function(name,_topicBrief,Math){'+statements('tm-wendui.js',intel,intel)+'})',c);
    run('甲使','关税',{random:()=>0});
    assert.deepEqual(Array.from(c.GM._interceptedIntel||[],x=>x.interceptor),['乙']);
    c.GM.playerInfo={factionId:'C'};run('甲使','关税',{random:()=>0});
    assert.equal(c.GM._interceptedIntel.length,1);
  });
  await test('推演筹划：旧剧本文字和数字不盖现状，零有别于未知',c=>{
    setup(c);
    const line=vm.runInContext('(function(f){'+statements('tm-ai-planning.js',decl('_stren'),n=>n.type==='IfStatement'&&n.test.property?.name==='resources')+'return line;})',c);
    assert.match(line(fac(c,'B')),/-70/); assert.match(line(fac(c,'D')),/关系:0/);
    c.GM.playerInfo={factionId:'C'};assert.match(line(fac(c,'B')),/关系:70/);
  });
  await test('边患汇总：只记来方，旧身份不能带入另一方的敌情',c=>{
    setup(c); const entries={};
    c.SettlementPipeline={register:(key,label,fn)=>{entries[key]=fn;}};
    load(c,'tm-endturn-helpers.js'); entries.borderThreatAgg();
    assert.equal(c.GM.borderThreat,50);
    c.GM.playerInfo={factionId:'C'};entries.borderThreatAgg();assert.equal(c.GM.borderThreat,0);
  });
  await test('三系统：只展示指定一向，身份照存档编号',c=>{
    setup(c);
    const f=vm.runInContext('(function(global){'+statements('tm-three-systems-ui.js',fn('_playerFacName'),fn('_relationBetween'))+'return [_playerFacName,_relationBetween];})(window)',c);
    assert.equal(f[0](),'甲');assert.equal(f[1]('甲','丁'),null);
    assert.equal(f[1]('丁','甲').value,0);
  });
  await test('势力推演上下文不再带剧本旧盟与旧对己值',c=>{
    setup(c); c._$=()=>({style:{},classList:{add(){},remove(){}}}); c.EndTurnHooks={register(){},registerFragment(){}}; c.GameHooks={on(){}};
    load(c,'tm-endturn-core.js'); c.P.factions=[{id:'B',name:'乙',relations:{旧盟:100},playerRelation:'未定'}];
    const b=c.TM.FactionAiMainloopBridge.collectFactionContexts(c.GM,c.P).find(x=>x.id==='B');
    assert.equal(b.state.playerRelation,-70); assert.equal(b.state.relations,undefined);
  });
  await test('新版势力册：真适配器，无约高分不冒充盟；编号换扮、零与未定',c=>{
    setup(c);
    const built=require('esbuild').buildSync({entryPoints:[path.join(__dirname,'../ui/adapter/realm.js')],bundle:true,format:'cjs',write:false}).outputFiles[0].text;
    const mod={exports:{}};
    vm.runInNewContext(built,{window:c,module:mod,exports:mod.exports,console});
    const realm=mod.exports, card=realm.faction('B'), rows=card.juan.find(r=>r[0]==='邦交')[2];
    assert.equal(card.hostile,true);
    assert.equal(realm.factionSeal('A').mine,true);assert.equal(realm.factionSeal('C').mine,false);
    assert.equal(rows.relations.some(r=>r.name==='旧盟'),false);
    assert.ok(rows.relations.some(r=>r.name==='丙' && r.kind!=='meng' && r.note==='亲疏 70'));
    assert.ok(rows.rows.some(r=>r.v==='-70'));
    c.GM.playerInfo={factionId:'C'}; assert.equal(realm.faction('B').hostile,false);
  });
  await test('旧舆图谱牒：不把高分与遗留名册当盟约',c=>{
    setup(c);
    const page=statements('phase8-formal-map-dossier.js',fn('bkRelationRows'),fn('bkBangList'));
    const list=vm.runInContext('(function(){'+page+'return bkBangList;})()',c);
    Object.assign(c,{bkLan:xs=>xs.join(''),bkRow:(a,b)=>b==null?'':a+':'+b,ppValue:String,esc:String,
      hasDisplayValue:v=>v!=null,firstValue:(...a)=>a.find(v=>v!=null)});
    const out=list(fac(c,'B'));
    assert.doesNotMatch(out,/旧盟|盟 好/); assert.match(out,/亲疏 70/);assert.match(out,/亲疏 -70/);
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
