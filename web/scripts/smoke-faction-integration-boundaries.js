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

  const route=(c,actor,target,action,result='')=>land(c).routeFactionEventWar({actor,target,action,result});
  const wars=c=>Array.from(c.GM.activeWars,w=>w.attacker+'→'+w.defender);
  const between=c=>c.TreatySystem.between('甲','乙');
  await test('E5 入仕后退出：两项空值是无所属，旧模板和旧标志都不能越权接管',c=>{
    const a=fac(c,'A');assert.equal(c._tmPlayerFaction(c.GM,c.P),a);
    assert.equal(c.TM.FactionMembership.unassignChar(person(c,'p'),{silent:true}),true);
    c.buildIndices();assert.deepEqual([c.GM.playerInfo.factionId,c.GM.playerInfo.factionName],['','']);
    for(const withFlag of [true,false]) {
      if(!withFlag)delete a.isPlayer;
      assert.equal(c._tmPlayerFaction(c.GM,c.P),null);
      assert.equal(c._tmIsPlayerFaction(a,c.GM,c.P),false);
      assert.equal(c.TM.AIChange.Narrative.factionRoster.player(a),false);
      assert.equal(c.TM.Factions.relationTo(fac(c,'B'),c.GM),null);
    }
    assert.equal(land(c).landFactionDissolve({name:'甲',cause:'collapsed'}),true);
    assert.equal(fac(c,'A'),undefined);
  });
  await test('E5 换奉：即使旧势力仍有 isPlayer，也只保护现所属；新所属实力止于 1',c=>{
    const a=fac(c,'A'),b=fac(c,'B');
    assert.equal(c.TM.FactionMembership.assignChar(person(c,'p'),'乙',{targetFactionId:'B',silent:true}),true);
    c.buildIndices();assert.equal(c.GM.playerInfo.factionId,'B');
    assert.equal(c._tmPlayerFaction(c.GM,c.P),b);
    assert.equal(c._tmIsPlayerFaction(a,c.GM,c.P),false);
    assert.equal(c._tmIsPlayerFaction(b,c.GM,c.P),true);
    assert.equal(land(c).landFactionChanges({name:'乙',strength_delta:-100}),true);
    assert.equal(b.strength,30); // 本模式单笔最多减 20
    assert.equal(land(c).landFactionChanges({name:'乙',strength_delta:-100}),true);
    assert.equal(b.strength,10);
    assert.equal(land(c).landFactionChanges({name:'乙',strength_delta:-100}),true);
    assert.equal(b.strength,1);assert.equal(fac(c,'B'),b);
  });
  await test('E5 真实编号优先于先同名者，缺运行态的旧档仍可由有效标记或模板选取',c=>{
    const a=fac(c,'A'),b=fac(c,'B');delete a.isPlayer;a.name='B';
    c.GM.playerInfo={factionId:'B',factionName:'乙'};
    assert.equal(c._tmPlayerFaction(c.GM,c.P),b);assert.equal(c._tmIsPlayerFaction(a,c.GM,c.P),false);
    delete c.GM.playerInfo;c.P.playerInfo={factionId:'B'};
    assert.equal(c._tmPlayerFaction(c.GM,c.P),b);
    a.isPlayer=true;assert.equal(c._tmPlayerFaction(c.GM,c.P),a);
  });
  for(const end of [{status:'ended'},{expiresTurn:5},{expiryTurn:4},{active:false},{effectiveTurn:6},{}]){
    await test('C1 真实自定义互防、旧名单、应盟查同一份有效期 '+JSON.stringify(end),c=>{
      c.GM.treaties=[{type:'custom',typeName:'同心约',parties:['甲','乙'],mutual_defense:true,...end}];
      fac(c,'A').aiStrategy={alliances:['乙'],allianceIds:['B']};
      c.TM.FactionDiplomacy.refreshCaches(c.GM);
      const live=!Object.keys(end).length;
      assert.equal(between(c).length,live?1:0);
      assert.deepEqual(Array.from(fac(c,'A').aiStrategy.alliances),live?['乙']:[]);
      assert.deepEqual(Array.from(c.TreatySystem.alliesOf(fac(c,'A'),c.GM),f=>f.name),live?['乙']:[]);
      assert.equal(c.CasusBelliSystem.declareWar('丙','甲','border').success,true);
      assert.deepEqual(wars(c),live?['丙→甲','丙→乙']:['丙→甲']);
    });
  }
  for(const action of ['撕毁停战协定并开战','撕毁停战协定并宣战'])await test('B1/B4 '+action+' 既不并存也不假停战',c=>{
    c.TreatySystem.createTreaty('truce','甲','乙',{},4);
    assert.equal(between(c).length,1);
    assert.equal(route(c,'乙','甲',action),true);
    assert.deepEqual(wars(c),['乙→甲']);assert.equal(between(c).length,0);
    assert.equal(c.WarWeightSystem.truceUntil('甲','乙'),0);
    assert.equal(c.GM.treaties[0].brokenBy,'乙');
  });
  await test('B1 同批先和后宣，未明言背约不毁刚成的和约，不复战',async c=>{
    assert.equal(c.CasusBelliSystem.declareWar('乙','甲','border').success,true);
    await write(c,{faction_events:[{actor:'乙',target:'甲',action:'讲和',result:'双方签署停战协定',diplomaticOutcome:{kind:'truce',state:'effective'}},{actor:'甲',target:'乙',action:'宣战'}]});
    assert.deepEqual(wars(c),[]);assert.equal(between(c).length,1);
    assert.ok(c.WarWeightSystem.truceState('甲','乙').active);
    assert.equal(c.GM.treaties[0].brokenBy,undefined);
  });
  for (const [action,result] of [['请求停战','未达成停战协议'],['停战请求尚待答复',''],['请求停战','停战请求尚待答复'],['停战请求尚未获准',''],['请求停战','两国仍未停战'],['讲和','和议尚待批准']]) {
    await test('B4 议和未决不得罢兵 '+action+'／'+result,c=>{
      c.CasusBelliSystem.declareWar('乙','甲','border');
      route(c,'乙','甲',action,result);
      assert.deepEqual(wars(c),['乙→甲']);assert.equal(between(c).length,0);assert.equal(c.WarWeightSystem.truceUntil('甲','乙'),0);
    });
  }
  await test('普通写回：商谈、格式不明、矛盾、错方只留事件；已经明确签署的另案可以落账',async c=>{
    assert.equal(c.CasusBelliSystem.declareWar('乙','甲','border').success,true);
    const row=(action,result,extra={})=>({actor:'乙',target:'甲',action,result,...extra});
    const pending=[
      row('讨论停战条件','双方各自带回意见'),
      row('双方签署停战协定','两国仍在磋商',{diplomaticOutcome:{kind:'truce',state:'effective'}}),
      row('正式签署停战协定','两国罢兵',{diplomaticOutcome:{kind:'truce',state:'proposed'}}),
      row('正式签署停战协定','两国罢兵',{diplomaticOutcome:{kind:'unknown',state:'effective'}}),
      row('正式签署停战协定','两国罢兵',{diplomaticOutcome:null}),
      row('互换文书','文书已生效',{target:'未知势力',diplomaticOutcome:{kind:'truce',state:'effective'}}),
      row('正式签署停战协定','',{diplomaticOutcome:{kind:'truce',state:'effective'}})
    ];
    await write(c,{faction_events:pending.concat(
      [{actor:'丙',target:'丁',action:'互换文书',result:'条款由双方签署起行',
        diplomaticOutcome:{kind:'trade',state:'effective'}}])});
    assert.deepEqual(wars(c),['乙→甲']);
    assert.equal(between(c).length,0);
    assert.equal(c.WarWeightSystem.truceUntil('甲','乙'),0);
    assert.equal(c.GM.factionEvents.length,pending.length+1);
    assert.equal(c.GM.factionEvents[0].action,'讨论停战条件');
    assert.equal(c.TreatySystem.between('丙','丁').length,1);

    const done=row('互换文书','所议条款签字起行',{diplomaticOutcome:{kind:'truce',state:'effective'}});
    await write(c,{faction_events:[done,done]});
    assert.deepEqual(wars(c),[]);
    assert.equal(between(c).length,1);
    assert.ok(c.WarWeightSystem.truceState('甲','乙').active);
  });
  for(const [action,success] of [['拒绝劝降并向甲宣战',true],['拒绝劝降，继而向甲开战',true],['拒绝随后金对甲宣战',false],['拒绝向甲宣战',false],['拒绝劝降并拟向甲宣战',false],['拒绝劝降并向丙宣战',false]]) {
    await test('B4 区分拒降与拒战，同句明确他方不借 target '+action,c=>{
      route(c,'乙','甲',action);
      assert.deepEqual(wars(c),success?['乙→甲']:[]);
    });
  }
  for(const listed of [10,100]) for(const flip of [false,true]) await test('A1 同向信任格、平键 60 和旧表 '+listed+'，不随枚举顺序 '+flip,c=>{
    const fields=[['乙',{甲:{trust:13}}],['乙->甲',{value:60}]];
    c.GM.factionRelationsMap=Object.fromEntries(flip?fields.reverse():fields);
    c.GM.factionRelations=[{from:'乙',to:'甲',value:listed}];
    const before=snapshot(c);assert.equal(c.factionRelationValue('乙','甲'),60);
    assert.equal(snapshot(c),before);
    const r=c.setFactionRelation('乙','甲',{delta:4},{mirror:false});
    assert.equal(r.value,64);assert.equal(r.trust,15);
    assert.equal(c.factionRelationValue('乙','甲'),64);
    assert.match(JSON.stringify(c.GM._factionRelationImportIssues),/60/);
  });
  await test('A4 已封顶一向不改信任、描述或历史；另一向只记真实增量',c=>{
    c.syncFactionRelationsFromList([{from:'乙',to:'甲',value:100,trust:48,desc:'旧约'},{from:'甲',to:'乙',value:97}]);
    const before=JSON.stringify(c.getFactionRelation('乙','甲'));
    assert.equal(land(c).landFactionRelationShift({from:'乙',to:'甲',relation_delta:10,event:'讲信'}),true);
    assert.equal(JSON.stringify(c.getFactionRelation('乙','甲')),before);
    const changed=c.getFactionRelation('甲','乙');
    assert.equal(changed.value,100);assert.deepEqual(Array.from(changed.historicalEvents,h=>h.delta),[3]);
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
