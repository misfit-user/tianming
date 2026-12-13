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

  function seed(c) {
    c.GM.eraState={centralControl:.9};
    c.GM.adminHierarchy={B:{factionId:'B',divisions:[{name:'乙州',children:[{name:'乙县'}]}]},
      C:{factionId:'C',divisions:[{name:'丙州'}]},D:{factionId:'D',divisions:[{name:'丁州'}]}};
    return c.GM.adminHierarchy;
  }
  const bond={action:'establish',vassal:'乙',liege:'丙',relationType:'vassal'};
  const set=(c,row)=>land(c).landFactionVassal(row);
  for (const bad of [0,.01,.041,.055,.81,-1,1.1,NaN,Infinity,'0.12文','',null,false,[]]) {
    await test('D2 新约拒绝无效贡率 '+String(bad)+'，不先建属',c=>{
      seed(c);const was=snapshot(c);
      assert.equal(typeof set(c,{...bond,tributeRate:bad}),'string');
      assert.equal(snapshot(c),was);
    });
  }
  await test('D2 既有条款不被空白、尾字或越界静默替换',c=>{
    seed(c); assert.equal(set(c,{...bond,tributeRate:'0.30'}),true);
    const was=snapshot(c);
    for (const x of [.81,.04,'0.12省',NaN,null,' ']) {
      assert.equal(typeof set(c,{...bond,action:'change_tribute',tributeRate:x}),'string');
      assert.equal(c.setVassalTerms('乙',{tributeRate:x}),false);
    }
    assert.equal(snapshot(c),was);
  });
  await test('D2 真回写坏贡率不落半笔，并有明确失败',async c=>{
    seed(c);await write(c,{vassal_changes:[{...bond,tributeRate:'0.1文'}]});
    assert.ok(!fac(c,'B').liege);
    assert.match(JSON.stringify([c.events,c.GM._unappliedChanges]),/贡率|tribute|vassal_changes/);
  });
  await test('D2 第二个正规写口拒绝也不许留下半边',c=>{
    seed(c);const before=snapshot(c);c.setVassalTerms=()=>false;
    assert.equal(typeof set(c,{...bond,tributeRate:.15}),'string');assert.equal(snapshot(c),before);
  });
  await test('D2/D5 非主角一方不借玩家朝代，未记模板取 30%，确有本朝集权 0 时取 20%',c=>{
    seed(c); assert.equal(set(c,bond),true);assert.equal(fac(c,'B').tributeRate,.3);
    fac(c,'C').eraState={centralControl:0};
    assert.equal(set(c,{...bond,vassal:'丁'}),true);assert.equal(fac(c,'D').tributeRate,.2);
    assert.equal(set(c,{...bond,vassal:'丙',liege:'甲'}),true);assert.equal(fac(c,'C').tributeRate,.56);
  });
  for(const [type,expected] of [['tributary',.15],['jimi',.10],['fanzhen',.30]]) await test('D6 无时代、无旧率：'+type+' 不留 NaN',c=>{
    assert.equal(c.establishVassalage('乙','丙',type),true);
    assert.equal(fac(c,'B').tributeRate,expected);
  });
  await test('D5 各方一致，换扮不改真实宗主，属地和子区划刷新，独立自治不擦',c=>{
    const h=seed(c), province=h.B.divisions[0], county=province.children[0];
    const actual={type:'fanzhen',holder:'节度使',source:'诏授',tributeRate:.07};
    h.B.divisions.push({name:'受封地',autonomy:actual});
    delete fac(c,'A').isPlayer;c.GM.playerInfo={factionId:'B'};
    assert.equal(set(c,{...bond,relationType:'jimi',tributeRate:.2}),true);
    [province,county].forEach(d=>assert.deepEqual([d.autonomy.type,d.autonomy.suzerain,d.autonomy.tributeRate],['jimi','丙',.2]));
    c.GM.playerInfo={factionId:'A'}; c.P.playerInfo={factionName:'丙'};c.applyAutonomyToAllDivisions();
    assert.equal(province.autonomy.suzerain,'丙');
    assert.equal(c.setVassalTerms('乙',{tributeRate:.25}),true);assert.equal(county.autonomy.tributeRate,.25);
    assert.equal(c.breakVassalage('乙'),true);assert.equal(county.autonomy.suzerain,null);
    assert.equal(province.autonomy.type,null);assert.equal(province.autonomy.tributeRate,0);
    assert.equal(h.B.divisions[1].autonomy,actual);
  });
  await test('D7 主从只认 liege，反查无陈旧项、不入档、换奉立即更新',c=>{
    const B=fac(c,'B'), A=fac(c,'A'),C=fac(c,'C');
    A.vassals=['乙','丙','乙']; C.vassals=['乙'];
    B.liege='丙'; B.tributeRate=.2; B._effectiveTributeRate=.3;
    c.TM.Vassals.migrate(c.GM,c.P);
    assert.deepEqual(Array.from(A.vassals),[]);assert.deepEqual(Array.from(C.vassals),['乙']);
    assert.equal(set(c,{...bond,liege:'甲',tributeRate:.17}),true);
    assert.deepEqual(Array.from(A.vassals),['乙']);assert.deepEqual(Array.from(C.vassals),[]);
    assert.ok(Object.isFrozen(A.vassals)); assert.doesNotMatch(JSON.stringify(c.GM.facs),/"vassals"|"_effectiveTributeRate"/);
    const once=snapshot(c);c.TM.Vassals.migrate(c.GM,c.P);assert.equal(snapshot(c),once);
    assert.equal(c.establishVassalage('甲','乙','vassal'),false);assert.equal(snapshot(c),once);
  });
  await test('D7 不能凭旧名单生造关系；循环、失主遗存和非法贡率显式留痕，仍可再次恢复',c=>{
    const [a,b,d,e]=c.GM.facs;
    a.vassals=['乙','丁'];b.liege='丙';d.liege='乙'; e.liege='已亡';e.relationType='jimi';e.tributeRate=.7;
    c.TM.Vassals.migrate(c.GM,c.P);
    assert.ok(c.GM.facs.every(f=>!f.liege));assert.ok(c.GM._vassalImportIssues.length>=3);
    assert.ok(!e.relationType && e.tributeRate==null);
    const once=snapshot(c);c.TM.Vassals.migrate(c.GM,c.P);assert.equal(snapshot(c),once);
  });
  await test('D7 同名不凭旧索引错认，旧档无索引仍能按唯一名出入',c=>{
    const x={id:'C2',name:'丙'};c.GM.facs.push(x);const before=snapshot(c);
    assert.equal(typeof set(c,bond),'string');assert.equal(snapshot(c),before);
    c.GM.facs.pop();delete c.GM._indices;
    assert.equal(set(c,bond),true);assert.deepEqual(Array.from(c.liegeChainOf('乙')),['丙']);
    assert.equal(c.breakVassalage('乙'),true);
  });
  await test('D9 宗主亡于自家封臣，无人转奉征服者或奉自己；旧表、禁战、地块同步',c=>{
    const h=seed(c);fac(c,'C').overlord='乙';fac(c,'C').suzerainId='B';
    for (const v of ['丙','丁']) assert.equal(set(c,{...bond,vassal:v,liege:'乙',tributeRate:.2}),true);
    c.GM._warTruces={truces:{'id:B|id:C':'permanent','乙|丁':30,'id:A|id:C':50}};
    assert.equal(land(c).landFactionDissolve({name:'乙',cause:'absorbed',conqueror:'丙'}),true);
    for(const id of ['C','D']){
      const side=fac(c,id);
      assert.equal(side.liege,null);assert.equal(side.relationType,null);assert.ok(side.tributeRate==null);
      assert.ok(!side.overlord && !side.suzerainId);assert.deepEqual(Array.from(side.vassals),[]);
      assert.equal(c.GM.adminHierarchy[id].divisions[0].autonomy.suzerain,null);
    }
    assert.deepEqual(Object.keys(c.GM._warTruces.truces),['id:A|id:C']);
    assert.equal(h.B.divisions.length,1);
  });
  await test('D9 月结清无效宗主，连同旧条款、地块彻底解除',c=>{
    const h=seed(c),B=fac(c,'B');
    Object.assign(B,{liege:'丙',vassalType:'官译',relationType:'jimi',tributeRate:.2});
    h.B.divisions[0].autonomy={type:'jimi',suzerain:'丙',holder:'乙',tributeRate:.2};
    fac(c,'C').strength=0;c.updateVassalSystem();
    assert.equal(B.liege,null);assert.ok(!B.relationType && !B.vassalType && B.tributeRate==null);
    assert.equal(h.B.divisions[0].autonomy.suzerain,null);
  });
  await test('D7 回滚后重绑只读主从，遗留枚举值不被回滚钩子吞掉',c=>{
    assert.equal(set(c,bond),true);
    const back=JSON.parse(JSON.stringify(c.GM));
    c.TM.WorldRestoreViews.vassals(back);assert.deepEqual(Array.from(back.facs[2].vassals),['乙']);
    assert.doesNotMatch(JSON.stringify(back.facs),/"vassals"/);
    const legacy={facs:[{name:'甲',vassals:['未核']} ]};const once=JSON.stringify(legacy);
    c.TM.WorldRestoreViews.vassals(legacy);assert.equal(JSON.stringify(legacy),once);
  });

  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
