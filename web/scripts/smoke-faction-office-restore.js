'use strict';
// 只复现 fullLoadGame 的两步官册恢复；整局存取见 verify-faction-queries-official。
const assert = require('node:assert/strict');
const { context } = require('./smoke-faction-queries-parity');
const { load } = require('./lib-faction-ledger-fixture');
function fixture() {
  const c = context(), g = c.GM;
  for (const src of ['tm-faction-books.js','tm-faction-offices.js','tm-player-possess.js']) load(c, src);
  g.chars[0].isEmperor = true;
  g.chars[4].officialTitle = '吏部尚书';
  Object.assign(g.officeTree[0].positions[0], {
    actualHolders:[{name:'甲使',characterId:'t'}], holder:'甲使', holderId:'t'
  });
  g.facs[1].officeTree = [{name:'乙署', positions:[{id:'p1', name:'吏部尚书', actualHolders:[]}]}];
  g.playerCharacterId = 'p';
  g.playerInfo.characterId = 'p';
  return c;
}
const restore = c => c._offSyncHoldersFromChars({ importSeats:true, dedupChars:true, force:true });
const ids = g => Array.from(g.officeTree[0].positions[0].actualHolders, h => h.characterId);
function check(c, actor) {
  const g = c.GM;
  assert.equal(c.TM.FactionBooks.playerFactionId(g), actor);
  assert.deepEqual(ids(g), ['t']); // 查实际占员，不能由新接口从衔名或模板补出
  const byId = faction => c.TM.FactionOffices.seat(g, {faction, positionId:'p1'}).seat;
  assert.equal(byId('A').holders[0].characterId, 't');
  assert.equal(byId('B').holders.length, 0);
}
const c = fixture(), g = c.GM, normal = fixture();
normal._offMigrateTree(normal.GM.officeTree);
assert.equal(restore(normal).realm, '甲');
check(normal, 'A');
check(c, 'A');
assert.ok(c.TM.Player.possess('q', {world:g, force:true}).ok);
check(c, 'B');
c._offMigrateTree(g.officeTree);
check(c, 'B');
const migrated = JSON.stringify(g.officeTree);
assert.equal(restore(c).realm, '甲');
check(c, 'B');
assert.equal(JSON.stringify(g.officeTree), migrated);
assert.ok(c.TM.Player.possess('p', {world:g, force:true}).ok);
check(c, 'A');
assert.ok(c.TM.Player.possess('q', {world:g, force:true}).ok);
g.adminHierarchy.player.factionId = 'B'; // 旧档多份归属证据冲突时不得改写
let snapshot = JSON.stringify(g);
assert.equal(restore(c).reason, 'owner-conflict');
assert.equal(JSON.stringify(g), snapshot);
delete g.adminHierarchy.player.factionId;
delete g.facs[0].isPlayer;
delete g._possessMeta.origPlayerInfo;
delete c.P.playerInfo;
snapshot = JSON.stringify(g);
assert.equal(restore(c).reason, 'owner-unknown');
assert.equal(JSON.stringify(g), snapshot);
console.log('PASS 附身前后旧式官册恢复同态；归属冲突或未知不重建');

{
  const foreign = fixture(), state = foreign.GM, pos = state.officeTree[0].positions[0];
  assert.equal(foreign.onAppointment('乙使', '吏部尚书', {dept:'吏部'}).ok, true);
  state.chars[4].officialTitle = ''; // 正式在册不以人物附带官衔为证
  assert.ok(foreign.TM.Player.possess('q', {world:state, force:true}).ok);
  foreign._offMigrateTree(state.officeTree);
  const before = JSON.stringify(state.officeTree);
  assert.deepEqual(ids(state), ['r']);
  assert.equal(restore(foreign).reason, 'possessed-office-restore-preserved');
  assert.equal(JSON.stringify(state.officeTree), before);
  assert.deepEqual(ids(state), ['r']);
  assert.equal(foreign.TM.FactionOffices.seat(state, {faction:'B',positionId:'p1'}).seat.vacancyCount, 1);
  Object.assign(pos.actualHolders[0], {appointmentId:'apt-r', expiresTurn:4, appointedTurn:2});
  assert.equal(foreign.TM.FactionOffices.seat(state, {faction:'A',positionId:'p1'}).seat.status, 'stale');
  const expired = JSON.stringify(state.officeTree);
  assert.equal(restore(foreign).ok, true);
  assert.equal(JSON.stringify(state.officeTree), expired);
  assert.equal(foreign.TM.FactionOffices.seat(state, {faction:'A',positionId:'p1'}).seat.status, 'stale');
  assert.equal(pos.actualHolders[0].appointmentId, 'apt-r');
}
console.log('PASS 换方读档保留有正式凭据的跨籍任职、任期及旧方官册原貌');
