#!/usr/bin/env node
// 真预检、普通回写、忠诚账与个人记忆；离线，不用模型或玩家档。
'use strict';
const assert = require('node:assert/strict');
const { writer, baseGM, load, run } = require('./lib-player-error-regression');
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
function game() {
  const c = writer();
  for (const f of ['tm-utils.js', 'tm-dynamic-systems.js', 'tm-npc-action-ledger.js',
    'tm-mechanics-memory.js', 'tm-ai-apply-deaths.js', 'tm-endturn-apply.js', 'tm-endturn-apply-stages.js']) load(c, f);
  const chars = [
    { id: 'a', name: '王在晋' }, { id: 'b', name: '王在晋', formerNames: ['王某'] },
    { id: 'q', name: '孙承宗' }, { id: 0, name: '零君' }, { id: 'r', name: '天子', isPlayer: true },
    { name: '旧人' }, { id: 'k', name: 'a' }
  ].map(x => ({ ...x, loyalty: 50, ambition: 30, health: 90, stress: 0, alive: true }));
  c.GM = baseGM({ chars, allCharacters: chars.map(x => ({ ...x, relationValue: x.loyalty })) });
  c.P.playerInfo = { characterName: '天子' };
  c.StressSystem = {};
  c._dbg = () => {};
  c.findCharByName = name => c.GM.chars.findLast(x => x.name === name);
  const apply = c.TM.Endturn.AI.apply;
  const write = (...rows) => apply.writeBack({ results: { sc1: { char_updates: rows } }, prompt: { sc: {} } });
  return { c, g: c.GM, chars, apply, write };
}
test('同名编号、嵌套与扁平字段、事由记忆都落到指定者，无天子镜像', async () => {
  const { g, chars: [a, b], write } = game();
  await write({ characterId: 'b', name: a.name, updates: { health: 85 }, ambition_delta: 7, stress_delta: 6, reason: '督工' });
  assert.deepEqual([a.ambition, b.ambition, a.stress, b.stress, a.health, b.health], [30,37,0,6,90,85]);
  assert.equal(a._memory, undefined);
  assert.equal(b._memory[0].actorId, 'b');
  assert.equal(b._memory[0].who, '');
  assert.equal(g._memoryArchiveFull.length, 1);
  assert.equal(g.turnChanges.characters[0].characterId, 'b');
  assert.equal(g._turnReport.find(x => x.field === 'health').characterId, 'b');
});
test('只报编号、编号为零、唯一旧全名、编号与姓名同字分开认', async () => {
  const { g, chars, write } = game();
  await write({ charId:'b', ambition_delta:1 }, { characterId:0, stress_delta:7, reason:'督工' },
    { name:'旧人', ambition_delta:2 }, { name:'a', ambition_delta:3 }, { name:'孙承宗', ambition_delta:4 });
  assert.deepEqual(chars.map(x => x.ambition), [30,31,34,30,30,32,33]);
  assert.equal(chars[3].stress, 7);
  assert.equal(g._memoryArchiveFull[0].actorId, 0);
});
test('歧义、无效、重号、冲突和前缀，直落和预检都拒；合法邻行仍落', async () => {
  const { c, g, chars, write, apply } = game();
  chars.push({ id:'d', name:'丁' }, { id:'d', name:'戊' });
  const bad = [{}, { name:'王在晋' }, { name:'孙承泽' }, { characterId:'d', name:'丁' }, { name:'戊' },
    { characterId:'ghost' }, { id:'ghost', name:'孙承宗' }, { characterId:'孙承宗' }, { characterId:'a', charId:'b' },
    { characterId:'b', charId:'ghost' }, { characterId:'b', name:'孙承宗' }, { characterId:'b', name:'旧别名' },
    ...[null,false,{},['q'],' ',0.5].map(characterId => ({ characterId, name:'孙承宗' }))].map(row => ({
      ...row, stress_delta:6, reason:'不应写入', updates:{ health:70 }
    }));
  const original = JSON.stringify(g);
  const result = c.validateAIWriteBackBatch({ char_updates: bad });
  assert.deepEqual(Array.from(result.failures, f => f.index), bad.map((_, i) => i));
  for (const r of bad) assert.notEqual(apply.landCharUpdate(r), true);
  assert.equal(JSON.stringify(g), original);
  await write(...bad, { characterId:'q', ambition_delta:3 });
  assert.equal(chars[2].ambition, 33);
  assert.equal(chars.some(x => x.stress || x._memory?.length || x.health === 70), false);
  assert.equal(g._unappliedChanges.length, bad.length);
  assert(g._unappliedChanges.every((f,i) => f.index === i && f.field === 'char_updates' && f.reason && f.code));
});
test('同编号改名不换人，旧称须有依据，别人已用的名字不能用作别名', async () => {
  const { c, chars: [a,b], write } = game();
  await write({ characterId:'b', name:a.name, updates:{ name:'王甲' }, stress_delta:6, reason:'更名' },
    { characterId:'b', name:a.name, updates:{ health:72 }, ambition_delta:4 });
  assert.deepEqual([a.stress,a.ambition,b.stress,b.ambition,b.health], [0,30,6,34,72]);
  await write({ characterId:'b', name:'王某', ambition_delta:2 });
  assert.equal(b.ambition,36);
  b.formerNames.push(a.name);
  assert(!c.validateAIWriteBackBatch({ char_updates:[{ characterId:'b', name:a.name }] }).ok);
});
test('同名忠诚：正本、镜像、记忆、回执分人；重复来源、零值和封顶不重复记', () => {
  const { c, g, chars: [a,b] } = game();
  const opts = { source:'核功', oncePerTurn:true };
  assert.equal(c.adjustCharacterLoyalty(a,7,'甲事',opts).ok,true);
  assert.equal(c.adjustCharacterLoyalty(a,7,'甲事',opts).duplicate,true);
  assert.equal(c.adjustCharacterLoyalty(b,-6,'乙事',opts).ok,true);
  assert.equal(c.adjustCharacterLoyalty('王在晋',1,'不明').ok,false);
  assert.equal(c.adjustCharacterLoyalty(a,0,'不变').skipped,true);
  assert.equal(c.adjustCharacterLoyalty(a,5,'').blocked,true);
  assert.equal(g._loyaltyBlocked[0].characterId,'a');
  assert.deepEqual(g.allCharacters.slice(0,2).map(x => [x.loyalty,x.relationValue]), [[57,57],[44,44]]);
  for (const rows of [g.turnChanges.characters,g._loyaltyLog]) assert.deepEqual(Array.from(rows,x => x.characterId), ['a','b']);
  assert.deepEqual(Array.from(g._memoryArchiveFull,x => x.actorId), ['a','b']);
  assert.equal(a._memory.length,1); assert.equal(b._memory.length,1);
  c.setCharacterLoyalty(b,100,'封顶');
  assert(c.adjustCharacterLoyalty(b,6,'已满').skipped);
  assert.equal(b._memory.length,2);
});
test('忠诚同一笔不重复记事，玩家和裁判原契约不变', async () => {
  const { chars, apply, write } = game();
  await write({ characterId:'a', loyalty_delta:7, reason:'奖勤' },
    { characterId:'r', loyalty_delta:7, legitimacy_delta:5, new_location:'他处', reason:'越权' });
  assert.equal(chars[0]._memory.length,1); assert.equal(chars[4].loyalty,50);
  assert.equal(chars[4].legitimacy,undefined); assert.equal(chars[4].location,undefined);
  assert.equal(apply.landCharUpdate({ characterId:'b' }, { referee:true }), '缺名');
  assert.equal(apply.landCharUpdate({ name:'王在晋', characterId:'b', stress_delta:6, reason:'复核' }, { referee:true }), true);
  assert.equal(chars[1]._memory,undefined);
});
test('原子批后行失败，人物、忠诚、镜像和记忆一并回滚', () => {
  const { c, g } = game();
  const before = JSON.stringify(g);
  const res = c.applyAITurnChanges({ _strictValidation:true, char_updates:[
    { characterId:'b', updates:{ loyalty:60 }, reason:'奖勤' },
    { characterId:'q', updates:{ _unknown:true } }
  ] });
  assert(!res.ok && res.rolledBack);
  assert.equal(JSON.stringify(g),before);
});
test('运行态编号优先于模板名、旧镜像和旧标记，同名旁人照常落账', async () => {
  const { c,g,chars:[a,b,q],write } = game();
  load(c,'tm-indices.js');
  g.playerCharacterId = b.id;
  g.playerInfo = {characterId:q.id, characterName:q.name};
  c.P.playerInfo = {characterName:q.name};
  await write({characterId:b.id,loyalty_delta:5,new_location:'不许',legitimacy_delta:7},
    {characterId:a.id,loyalty_delta:5}, {characterId:q.id,loyalty_delta:8});
  assert.deepEqual([a.loyalty,b.loyalty,q.loyalty],[55,50,58]);
  assert.equal(b.location,undefined); assert.equal(b.legitimacy,undefined);
  c.P.playerInfo.characterName = b.name;
  await write({characterId:a.id,loyalty_delta:4});
  assert.equal(a.loyalty,59);
});
test('真名不能修错号；不挪给别人、不留记忆或成功回执，也不能借另一入口生效', async () => {
  const {c,g,chars,write} = game();
  let calls=0;
  c.callAI = async () => { calls++; throw Error('禁止联网'); };
  await write({characterId:'not-here',name:'孙承宗',stress_delta:6,reason:'不成立'},
    {characterId:'q',name:'王在晋',updates:{alive:false},reason:'不成立'},
    {characterId:'q',updates:{id:'other'},stress_delta:7});
  assert.equal(calls,0); assert.equal(g._unappliedChanges.length,3);
  assert.equal(chars[2].id,'q'); assert.equal(chars[2].alive,true);
  assert.equal(g._memoryArchiveFull?.length || 0,0);
  assert.equal(g.turnChanges.characters.length,0);
  assert.equal(g._turnReport.some(x=>x.type==='char_update'),false);
});
test('同名玩家不能躲进嵌套改忠诚；重复绝对值不多留回执', async () => {
  const { c,g,chars:[a,b],write } = game();
  load(c,'tm-indices.js');
  g.playerCharacterId = b.id;
  await write({characterId:b.id,updates:{loyalty:70,legitimacy:60,location:'他处',health:85},reason:'越权'},
    {characterId:a.id,updates:{loyalty:60},reason:'赏'},
    {characterId:a.id,updates:{loyalty:60},reason:'再赏'});
  assert.deepEqual([a.loyalty,b.loyalty,b.legitimacy,b.location,b.health],[60,50,undefined,undefined,85]);
  assert.equal(g._turnReport.filter(r=>r.field==='loyalty').length,1);
  assert.equal(g._loyaltyLog.length,1); assert.equal(a._memory.length,1);
});
test('无编号旧人的记忆只按全名，不跟过时别名索引；数字和字串重号拒绝', async () => {
  const { c,chars,write } = game();
  c.canonicalizeCharName = () => chars[2].name;
  await write({ name:'旧人',stress_delta:6,reason:'旧账' }, { characterId:'0',ambition_delta:1 });
  assert.equal(chars[5]._memory[0].event,'旧账');
  assert.equal(chars[2]._memory,undefined);
  assert.equal(chars[3].ambition,31);
  chars.push({id:'0',name:'重号'});
  assert.equal(c.validateAIWriteBackBatch({char_updates:[{characterId:0}]}).ok,false);
});
test('唯一在册人物与唯一无号旧镜像：先排除坏号，再绑定，改名后二次写不换人', async () => {
  const { c,g,chars:[,,q],write } = game();
  const shadow = g.allCharacters[2];
  delete shadow.id;
  Object.assign(shadow,{recruited:true,source:'初始'});
  await write({ characterId:'坏号',name:q.name,loyalty_delta:8,reason:'无效' });
  assert.equal(shadow.id,undefined); assert.equal(shadow.loyalty,50);
  assert.equal(c.adjustCharacterLoyalty(q,5,'赏').ok,true);
  assert.deepEqual([shadow.id,shadow.loyalty,shadow.relationValue],['q',55,55]);
  delete shadow.id; // 另一份旧镜像，第一笔即为改名。
  await write({ characterId:q.id,updates:{name:'新名'} },{characterId:q.id,loyalty_delta:6,reason:'赏'});
  assert.deepEqual([shadow.id,shadow.name,shadow.loyalty,shadow.relationValue],['q','新名',61,61]);
});
test('旧镜像与正本任一边不唯一、镜像有别号或不是在册人物，不按姓名绑定', () => {
  for (const mode of ['正本重名','镜像重名','镜像重号','别号','未入册','别名编号']) {
    const { c,g,chars:[,,q] } = game();
    const shadow = g.allCharacters[2];
    delete shadow.id; shadow.recruited=true;
    if (mode==='正本重名') g.chars.push({id:'other',name:q.name});
    if (mode==='镜像重名') g.allCharacters.push({...shadow});
    if (mode==='镜像重号') { shadow.id=q.id; g.allCharacters.push({...shadow}); }
    if (mode==='别号') shadow.id='another';
    if (mode==='未入册') shadow.recruited=false;
    if (mode==='别名编号') shadow.characterId='other';
    const before=JSON.stringify(g.allCharacters);
    c.adjustCharacterLoyalty(q,5,'赏');
    assert.equal(q.loyalty,55);
    assert.equal(JSON.stringify(g.allCharacters),before,mode);
  }
});
test('正本和镜像都只有全名的古档，两个旧值都吻合才同步，不生成编号', () => {
  for (const relationValue of [50,47]) {
    const { c,g,chars } = game();
    const mirror=g.allCharacters[5];
    mirror.relationValue=relationValue;
    assert(c.adjustCharacterLoyalty('旧人',4,'奖勤').ok);
    assert.equal(chars[5].loyalty,54);
    assert.deepEqual([mirror.loyalty,mirror.relationValue],relationValue===50 ? [54,54] : [50,47]);
    assert(!('id' in mirror));assert(!('id' in chars[5]));
  }
});
run(tests);
