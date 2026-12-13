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

  for (const text of ['乙邦与甲国结盟。','乙邦与甲国并未结盟。','甲国与乙邦拒绝开战。','甲国与乙邦称臣。']) {
    await test('A8 叙事不是授权：'+text,c=>{
      fac(c,'甲').name='甲国';fac(c,'乙').name='乙邦';
      const before=JSON.stringify(c.GM.facs);
      c.applyAITurnChanges({shizhengji:text});
      assert.equal(JSON.stringify(c.GM.facs),before);
      assert.deepEqual(c.GM.activeWars,[]);
      assert.deepEqual(c.GM.treaties,[]);
    });
  }
  const protectedFields=[
    {liege:'未入册'},{suzerainFaction:'错'},{vassals:['甲']},{vassalType:'tribute'},
    {tributeRate:0.9},{playerRelation:72},{relations:{甲:-66}},{enemies:['甲']},
    {allies:['甲']},{aiStrategy:{alliances:['甲']}},{'aiStrategy.alliances':['甲']},
    {attitude:'敌对'},{id:'D'},{isPlayer:true},{destroyed:true},{leaderId:'故人'},
    {leadership:{liege:'错'}},{aiStrategy:{delegation:{treaties:[{type:'alliance'}]}}},
    {'+allies':['甲']},{'player_relation':91},{'宗主':'错'},{'盟友':['乙']}
  ];
  for(const changes of protectedFields) await test('A9 通用字段拒绝 '+JSON.stringify(changes),c=>{
    const payload=()=>({faction_updates:[{name:'乙',updates:changes}]});
    const before=JSON.stringify(c.GM.facs);
    const valid=c.validateAIWriteBackBatch(payload());
    const r=c.applyAITurnChanges(payload());
    assert.equal(JSON.stringify(c.GM.facs),before);
    assert.ok(r.applied.failed.length, '未报告拒绝');
    assert.equal(valid.ok,false,'严格预检应在正式落账以前挡下');
  });
  await test('A9 真写回不能靠通用字段改宗主',async c=>{
    const ctx=await write(c,{faction_updates:[{name:'乙',updates:{liege:'未入册'}},{name:'丙',updates:{description:'沿海'}}]});
    assert.equal(fac(c,'乙').liege,undefined);
    assert.equal(fac(c,'丙').description,'沿海','同批有效条目落地');
    assert.equal(ctx.results.sc1.faction_updates.length,1);
    assert.ok(c.GM._unappliedChanges.some(x=>x.code==='faction-managed-write' && x.target==='乙' && x.index===0));
  });
  for (const path of ['facs.1.liege','factions[1].aiStrategy.alliances','factionRelationsMap.甲.乙.value','factionRelations.0.type','activeWars.0.attacker','treaties.0.parties']) {
    await test('A9 通用路径 '+path,c=>{
      const paths=c.TM.AIChange.PathUtils;
      assert.equal(paths.isPathBlocked(path),true);
      const before=snapshot(c);
      assert.equal(paths.applyPathSet(c.GM,path,'错').ok,false);
      assert.equal(snapshot(c),before);
    });
  }
  await test('A9 普通描述和策略仍可写，人物同名字段不受牵连',async c=>{
    const r=c.applyAITurnChanges({faction_updates:[{name:'乙',updates:{description:'沿海',aiStrategy:{posture:'警惕'}}}]});
    assert.equal(r.applied.failed.length,0);
    assert.equal(fac(c,'乙').description,'沿海');
    assert.equal(fac(c,'乙').aiStrategy.posture,'警惕');
    assert.equal(c.TM.AIChange.PathUtils.isPathBlocked('chars.2.playerRelation'),false);
  });
  await test('A8 旧私表仅补有明确名册且缺记的一向，不立盟、不抹正式记录',c=>{
    fac(c,'乙').relations={甲:65,丙:12,不存在:15};fac(c,'乙').allies=['甲'];fac(c,'甲')._factionRelations={乙:-15};
    c.GM.factionRelations=[{from:'乙',to:'甲',value:-40}];
    c.generateMemorials=()=>{};
    load(c,'tm-save-lifecycle.js'); c._restoreSavedFields();
    assert.equal(c.factionRelationValue('乙','甲'),-40);
    assert.equal(c.factionRelationValue('乙','丙'),12);
    assert.equal(c.factionRelationValue('丙','乙'),null);
    assert.deepEqual(c.GM.treaties,[]);
    assert.equal(fac(c,'乙').relations,undefined);
    assert.equal(fac(c,'甲')._factionRelations,undefined);
    assert.equal(fac(c,'乙').allies,undefined);
    const once=JSON.stringify(c.GM);
    c.GM=JSON.parse(once);c._restoreSavedFields();
    assert.equal(JSON.stringify(c.GM),once);
  });


  function worldEd(c) {
    // tm-game-loop.js owns the confirmation dialog; load the actual writer without rendering it.
    load(c,'tm-agent-world-editor.js');load(c,'tm-game-loop-wentian-hardchange.js');
    return c.TM.AgentWorldEditor;
  }
  for(const [path,op,value] of [
    ['facs.B.liege','set','丙'],['势力.乙.aiStrategy','merge',{alliances:['甲']}],
    ['factions[1].aiStrategy.alliances','set',['丙']],['facs.1','remove'],['facs','set',[]],
    ['treaties','append',{a:'乙',b:'甲'}],['facs','append',{name:'戊',liege:'丙'}],
    ['facs.乙.leaderId','set','u'],['facs.乙','merge',{playerRelation:50}],
    ['facs','append',{name:'戊',leader:'故人'}],['facs','append',{name:'戊',leader:'乙君'}]
  ]) await test('A9 问天和世界编辑器不能另开写口 '+path+':'+op,c=>{
    const e=worldEd(c), before=snapshot(c);
    const denied=e.write(c.GM,path,op,value,{allowCreate:true});
    assert.equal(denied.ok,false,'AgentWorldEditor');
    assert.ok(denied.reason);
    assert.equal(snapshot(c),before);
    assert.equal(c._wtApplyHardChange(path,op,value,{allowCreate:true}),false,'问天');
    assert.equal(snapshot(c),before);
  });
  await test('A9 缺席势力不可借字段写出无主新势力，显式新建仍可',c=>{
    const e=worldEd(c), before=snapshot(c);
    assert.equal(e.write(c.GM,'facs.戊.description','set','无主',{allowCreate:true}).ok,false);
    assert.equal(snapshot(c),before);
    assert.equal(e.write(c.GM,'facs','append',{name:'戊',leader:'乙使',strength:25},{allowCreate:true}).ok,true);
    assert.equal(fac(c,'戊').leaderId,'r');
  });
  await test('A9 世界编辑器保留未改实体及动态视图',c=>{
    const e=worldEd(c), old=fac(c,'乙');
    Object.defineProperty(old,'derived',{get(){return this.description;}});
    assert.equal(e.write(c.GM,'facs.乙.description','set','民风淳厚',{allowCreate:true}).ok,true);
    assert.equal(fac(c,'乙'),old);
    assert.equal(fac(c,'乙').derived,'民风淳厚');
  });
  await test('A9 拒绝整行，不能先换主再报失败',c=>{
    const before=JSON.stringify(c.GM.facs);
    const r=c.applyAITurnChanges({faction_updates:[{name:'乙',updates:{leader:'乙使',relations:{甲:65}}}]});
    assert.equal(JSON.stringify(c.GM.facs),before);
    assert.ok(r.applied.failed.length);
  });
  await test('A8 仅有私表的旧档也须迁，不把空值或字串当数',c=>{
    fac(c,'乙').relations={甲:0,丙:'-42',丁:'未定'};
    c.generateMemorials=()=>{}; load(c,'tm-save-lifecycle.js');c._restoreSavedFields();
    assert.equal(c.factionRelationValue('乙','甲'),0);
    assert.equal(c.factionRelationValue('乙','丙'),-42);
    assert.equal(c.factionRelationValue('乙','丁'),null);
    assert.equal(fac(c,'乙').relations,undefined);
  });
  await test('A8 DA 按这一向对外态度过滤，不能把自己或未定算成中立',c=>{
    c.syncFactionRelationsFromList([{from:'乙',to:'甲',value:0},{from:'甲',to:'乙',value:-15}]);
    load(c,'tm-data-access.js');
    assert.deepEqual(Array.from(c.DA.factions.byRelation('甲',0),f=>f.id),['B']);
    assert.equal(c.DA.factions.byRelation('乙',0).length,0);
  });
  await test('A1 合法数值字串负数及 0 都进账',c=>{
    c.syncFactionRelationsFromList([{from:'乙',to:'甲',value:' -35 ',reverseValue:'0'}]);
    assert.equal(c.factionRelationValue('甲','乙'),0);
    assert.equal(c.factionRelationValue('乙','甲'),-35);
  });
  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
