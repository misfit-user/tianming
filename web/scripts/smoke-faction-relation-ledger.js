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

  const sync = (c, rows) => c.syncFactionRelationsFromList(rows);
  const v = (c, a, b) => c.GM.factionRelationsMap[a][b];
  const row = (c,a,b) => c.GM.factionRelations.find(x=>x.from===a && x.to===b);
  const sides = [
    {from:'乙',to:'甲',value:-40,type:'hostile',desc:'断市'},
    {from:'甲',to:'乙',value:-20,type:'rival'}];
  const seed = c => sync(c, JSON.parse(JSON.stringify(sides)));
  await test('A1 双向异值不能被数组尾盖掉', c => {
    seed(c);
    assert.deepEqual([v(c,'甲','乙').value,v(c,'乙','甲').value],[-20,-40]);
    assert.equal(v(c,'甲','乙').type,'rival');
    assert.equal(v(c,'乙','甲').type,'hostile');
    const other = world(); sync(other, sides.slice().reverse());
    assert.equal(v(other,'乙','甲').value,-40);
  });
  await test('A1 相反方向明写数字 0 不是缺省', c => {
    sync(c,[{from:'乙',to:'甲',value:-40,reverseValue:0,type:'hostile'}]);
    assert.equal(v(c,'甲','乙').value,0);
    assert.equal(v(c,'乙','甲').value,-40);
  });
  await test('A1/A3 写回扁平变化，两头各自起算，没有半额', async c => {
    seed(c);
    await write(c,{faction_relation_changes:[{from:'乙',to:'甲',delta:-10,reason:'裂帛'}]});
    assert.deepEqual([v(c,'乙','甲').value,v(c,'甲','乙').value],[-50,-30]);
    assert.deepEqual([row(c,'乙','甲').value,row(c,'甲','乙').value],[-50,-30]);
    assert.equal(v(c,'甲','乙').type,'rival');
    assert.equal(v(c,'乙','甲').historicalEvents.length,1);
  });
  await test('A3 原有单行，不能用增量作反行基数', async c => {
    c.GM.factionRelations=[{from:'甲',to:'乙',value:-40,type:'hostile'}];
    await write(c,{faction_relation_changes:[{from:'甲',to:'乙',delta:-10,reason:'断市'}]});
    assert.deepEqual([v(c,'甲','乙').value,v(c,'乙','甲').value],[-50,-50]);
    assert.equal(v(c,'乙','甲').type,'hostile');
  });
  await test('A3 同批同号只落一回，两件独立事情可叠加', async c => {
    const one={actionId:'同一笔',from:'甲',to:'乙',delta:-5,reason:'绝交'};
    await write(c,{faction_relation_changes:[one,{...one,actionId:'另一笔'}],
      faction_relation_shift:[{from:'甲',to:'乙',relation_delta:-5,event:'绝交',actionId:one.actionId}]});
    assert.equal(v(c,'甲','乙').value,-10);
    assert.equal(v(c,'甲','乙').historicalEvents.length,2);
  });
  await test('A3 超过二百行与少量行同规则、异向自算且不重排', async c => {
    const many=[];
    for (let j=0;j<202;j++) {
      c.GM.facs.push({id:'x'+j,name:'外'+j});
      many.push({from:'外'+j,to:'甲',type:'friend',value:10});
    }
    sync(c,many.concat(sides));
    await write(c,{faction_relation_changes:[{from:'甲',to:'乙',delta:-4}]});
    assert.equal(v(c,'乙','甲').value,-44);
    assert.equal(v(c,'甲','乙').value,-24);
    assert.equal(v(c,'外201','甲').value,10);
  });
  await test('A4 无反向保留对称关系的类型与数值', c => {
    c.setFactionRelation('甲','乙',{type:'hostile',value:-30},{mirror:false});
    assert.equal(row(c,'乙','甲'),undefined);
    c.setFactionRelation('甲','乙',{delta:-5});
    assert.deepEqual([row(c,'乙','甲').type,row(c,'乙','甲').value],['hostile',-35]);
  });
  await test('A4 宗藩只能按正确的方向，不复制臣属身份', c => {
    sync(c,[{from:'乙',to:'甲',type:'vassal',value:10}]);
    assert.notEqual(v(c,'甲','乙').type,'vassal');
    assert.equal(fac(c,'乙').liege,undefined);
  });
  for (const [x,y] of [['甲','甲'],['A','甲'],['不在册','乙'],['甲','已亡'],['乙','同名']]) await test('A4 拒绝幽灵、自指、已亡、歧义 '+x+'→'+y,c=>{
    c.GM.facs.push({id:'J',name:'已亡',destroyed:true},{id:'K',name:'同名'},{id:'L',name:'同名'});
    const before=snapshot(c);
    assert.equal(c.setFactionRelation(x,y,{delta:7}),null);
    assert.equal(typeof land(c).landFactionRelationShift({from:x,to:y,relation_delta:7}),'string');
    assert.equal(snapshot(c),before);
  });
  await test('A4 精确 ID 不产生同一人的第二份记录',c=>{
    seed(c);
    assert.ok(c.setFactionRelation('B','id:A',{delta:3},{mirror:false}));
    assert.equal(v(c,'乙','甲').value,-37);
    assert.equal(c.GM.factionRelations.length,2);
    assert.equal(c.GM.factionRelationsMap.B,undefined);
  });
  await test('A4 纯读无副作用，改名按编号仍认得',c=>{
    const before=snapshot(c);
    assert.equal(c.getFactionRelation('B','甲'),null);
    assert.equal(snapshot(c),before);
    seed(c);fac(c,'乙').name='新乙';
    assert.equal(c.getFactionRelation('新乙','A').value,-40);
    assert.equal(c.getFactionRelation('乙','A'),null);
    assert.equal(row(c,'新乙','甲').value,-40);
  });
  await test('A7 遣使后重同步、无关写回不抹六维，不另造影子约',async c=>{
    sync(c,[sides[0]]);
    const first=v(c,'乙','甲').trust;
    assert.equal(c.applyFactionInteraction('乙','甲','send_envoy',{treatyType:'alliance'}),true);
    const plus=v(c,'乙','甲').trust;
    assert.ok(plus>first);
    sync(c,c.GM.factionRelations);
    await write(c,{faction_relation_changes:[{from:'丙',to:'丁',delta:5}]});
    assert.equal(v(c,'乙','甲').trust,plus);
    assert.ok(!v(c,'乙','甲').activeTreaties?.length);
    assert.equal(c.GM.treaties.length,0);
    c.setFactionRelation('乙','甲',{delta:-4});
    assert.equal(v(c,'乙','甲').trust,plus-1);
    assert.equal(v(c,'乙','甲').historicalEvents.length,2);
  });
  await test('A1 类型条目、非数值与零不混算',c=>{
    sync(c,[{from:'乙',to:'甲',type:'hostile',value:'-71条'},{from:'甲',to:'乙',type:'friend',value:0}]);
    assert.equal(v(c,'乙','甲').value,undefined);
    assert.equal(v(c,'甲','乙').value,0);
    const before=snapshot(c);
    assert.equal(c.setFactionRelation('甲','乙',{delta:'7x'}),null);
    assert.equal(snapshot(c),before);
  });
  await test('A1 真实存档只含一本事实，再解包、再存逐字相同', c=>{
    c.generateMemorials=()=>{};
    load(c,'tm-save-lifecycle.js');
    c.GM._savedFactionRelations=JSON.parse(JSON.stringify(sides));
    c.GM._savedFactionRelationsMap={'乙->甲':{value:-20,trust:28,spiesTo:1,activeTreaties:[{type:'mystery'}]}};
    c._restoreSavedFields();
    const a=JSON.stringify(c.GM);
    assert.ok(!a.includes('"_savedFactionRelations'));
    assert.notEqual(a.includes('"factionRelations":'),a.includes('"factionRelationsMap":'));
    assert.equal(c.getFactionRelation('乙','甲').value,-40);
    assert.equal(c.getFactionRelation('乙','甲').trust,28);
    assert.equal(c.getFactionRelation('乙','甲').spiesTo,1);
    assert.doesNotMatch(a,/"activeTreaties":|"spiesFrom":|"borderOpen":|"tradeOpen":/);
    c.GM=JSON.parse(a); c._restoreSavedFields();
    assert.equal(JSON.stringify(c.GM),a);
    assert.equal(row(c,'乙','甲').value,-40);
  });


  await test('A1 未开局的旧调用也不能让公开读口与写口起点不同',c=>{
    delete fac(c,'乙').id; delete fac(c,'甲').id;
    c.GM.factionRelations=[sides[0]];
    const before=c.factionRelationValue('乙','甲');
    assert.equal(before,-40);
    c.setFactionRelation('乙','甲',{delta:-10});
    assert.equal(c.factionRelationValue('乙','甲'),-50);
    assert.equal(c.factionRelationValue('甲','乙'),-50);
    assert.ok(!JSON.stringify(c.GM).includes('"factionRelations":'));
  });
  await test('A1 无编号的已开局世界也照唯一名认旧记录、落正式回写',async c=>{
    delete fac(c,'乙').id; delete fac(c,'甲').id;
    c.GM.factionRelations=[sides[0]];
    await write(c,{faction_relation_shift:[{from:'乙',to:'甲',relation_delta:-10}]});
    assert.equal(c.factionRelationValue('乙','甲'),-50);
    assert.equal(c.factionRelationValue('甲','乙'),-50);
  });
  await test('A1 旧六维没有历史时，显式值接管原有势力，但不会凭空补丢失数',c=>{
    c.GM.factionRelationsMap={乙:{甲:{value:25,culturalAffinity:52}}};
    sync(c,[{from:'乙',to:'甲',value:'未定',type:'normal'}]);
    assert.equal(c.factionRelationValue('乙','甲'),25);
    assert.equal(v(c,'乙','甲').culturalAffinity,52);
  });
  await test('A1 旧单向私表只补缺顶层，不把阴谋增减当成外交现值',c=>{
    fac(c,'乙')._factionRelations={甲:-15};
    fac(c,'乙').allies=['其他势力（近来互市）'];
    sync(c,[]);
    assert.equal(c.factionRelationValue('乙','甲'),null);
    assert.equal(fac(c,'乙').allies,undefined);
    assert.ok(JSON.stringify(fac(c,'乙').historicalEvents).includes('其他势力（近来互市）'));
    assert.ok(c.GM._factionRelationImportIssues.some(i=>i.old.甲===-15));
  });
  console.log(require('path').basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}
run().catch(error => { console.error(error); process.exitCode = 1; });
