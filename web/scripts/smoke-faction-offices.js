'use strict';
const assert = require('node:assert/strict');
const { context, nativeWorld, parity } = require('./smoke-faction-queries-parity');
const { load } = require('./lib-faction-ledger-fixture');
const c = context();
['tm-faction-books.js','tm-faction-offices.js','tm-player-possess.js'].forEach(src => load(c, src));
const { FactionOffices:O, FactionBooks:B, Factions:F } = c.TM;
const g = c.GM;
assert.deepStrictEqual(parity(c), require('./fixtures/faction-queries-opening.json').legacy);
const seat = (faction, positionId, extra) => O.seat(g, { faction, positionId, ...extra });
const shot = w => JSON.stringify(w);
async function run() {
  g.chars = [
    { id:'a1', name:'同名', factionId:'A', alive:true, isPlayer:true },
    { id:'a2', name:'同名', factionId:'B', alive:true },
    { id:'d', name:'故人', factionId:'B', alive:false, dutyCapacity:1 },
    { id:'a3', name:'属员', factionId:'B', alive:true }
  ];
  g.playerCharacterId = 'a1';
  g.playerInfo.characterId = 'a1';
  const old = { id:'same', name:'相', holderId:'a1', holder:'同名' };
  g.officeTree = [{ id:'A1', name:'甲署', positions:[old, { name:'旧职', holderId:'a1' }] }];
  g.facs[0].officeTree = [{ id:'template', positions:[{ id:'bad', name:'旧树' }] }];
  const other = g.facs[1];
  other.treasury = { money:13 };
  other.officeTree = [{ id:'B1', name:'乙署', positions:[
    { id:'same', name:'相', holderId:'a2', holder:'同名' },
    { id:'d', name:'主', holderId:'d', holder:'故人' },
    { id:'e', name:'署理', holderId:'a2', leave:{ approved:true, delegateId:'a3' } },
    { id:'x', name:'待核', holder:'同名' },
    { id:'z', name:'未录', actualCount:2, actualHolders:[{ generated:false, name:'同名' }] },
    { id:'m', name:'失考', holderId:'missing', holder:'属员' },
    { id:'t', name:'到期', actualHolders:[{ characterId:'a2', expiresTurn:5 }] },
    { id:'h', name:'汉军总兵', actualHolders:[] },
    { id:'r', name:'员外', actualHolders:[{ characterId:'a2' }, { characterId:'a3' }] }
  ], subs:[{ id:'B2', name:'乙司', positions:[{ id:'j', name:'员外' }] }] }];
  const before = shot(g);
  assert.equal(O.factionOf(g, g.chars[1]).faction, 'B');
  assert.equal(O.factionOf(g, { factionId:'不存在', faction:'乙' }).code, 'unknown-faction');
  assert.equal(O.factionOf(g, { faction:'党名' }).why, '不是势力：党名');
  assert.equal(O.factionOf(g, {}).why, '未写');
  assert.equal(seat('A', 'same').seat.holders[0].characterId, 'a1');
  assert.equal(seat('B', 'same').seat.holders[0].characterId, 'a2');
  assert.equal(seat('A', 'bad').code, 'no-seat');
  assert.equal(seat('C', 'same').code, 'no-tree');
  assert.equal(seat('不存在', 'same').code, 'unknown-faction');
  assert.equal(seat(null, 'same').code, 'missing-faction');
  assert.equal(seat('A', 'same', { dept:'乙署' }).code, 'seat-conflict');
  assert.equal(seat('A', 'same', { position:'错位' }).code, 'seat-conflict');
  assert.equal(seat('B', '无', { position:'相' }).code, 'no-seat');
  assert.equal(O.seat(g, { position:'相' }).code, 'ambiguous-faction');
  assert.equal(O.seat(g, { position:'旧职' }).seat.positionId, null);
  assert.equal(O.seat(g, { faction:'B', position:'员外' }).code, 'ambiguous-seat');
  assert.equal(O.seat(g, { faction:'B', position:'员外', dept:'B2' }).seat.positionId, 'j');
  const partial = O.seat(g, { faction:'B', position:'总兵' });
  assert.equal(partial.code, 'no-seat');
  assert.equal(partial.candidates[0].position, '汉军总兵');
  assert.equal(seat('B', 'd').seat.stale[0].reason, 'dead');
  assert.equal(seat('B', 'd').seat.holders.length, 0);
  assert.equal(seat('B', 'd').seat.vacancyCount, 0); // 残占未落离任，不能释放名额
  assert.equal(seat('B', 'h').seat.vacancyCount, 1);
  assert.equal(seat('B', 'e').seat.delegates[0].characterId, 'a3');
  assert.equal(seat('B', 'e').seat.holders[0].canPerform, false);
  assert.equal(seat('B', 'x').seat.unresolved[0].reason, 'ambiguous');
  assert.equal(seat('B', 'z').seat.unrecordedCount, 1);
  assert.equal(seat('B', 'z').seat.holders.length, 0);
  assert.equal(seat('B', 'm').seat.unresolved[0].reason, 'invalid-id');
  assert.equal(seat('B', 'r').seat.holders.length, 2);
  assert.equal(seat('B', 't').seat.stale[0].reason, 'inactive');
  assert.equal(O.assignments(g, 'd').assignments.length, 0);
  assert.equal(O.assignments(g, 'a1').assignments.length, 2);
  assert.equal(O.assignments(g, 'a2').assignments.length, 3);
  assert.equal(O.assignments(g, 'a3').assignments.filter(h => h.delegated).length, 1);
  assert.equal(O.assignments(g, 'invalid').code, 'unknown-character');
  const inspector = F.inspectLedgers(g, 'B', ['r']);
  assert.equal(inspector.accounts[0].book.money, 13);
  assert.equal(inspector.accounts[2].code, 'wrong-region-owner');
  inspector.offices.positions[0].holders[0].name = '改写快照';
  assert.equal(shot(g), before);
  assert.ok(c.TM.Player.possess('a2', { world:g, force:true }).ok);
  const switched = shot(g);
  for (const w of [g, JSON.parse(switched)]) {
    assert.equal(B.playerFactionId(w), 'B');
    assert.equal(B.stock(w, 'B', 'guoku', 'money'), 13);
    assert.equal(B.stock(w, 'A', 'guoku', 'money'), g.guoku.ledgers.money.stock);
    assert.equal(O.positions(w, 'A').positions.length, 2);
    assert.equal(O.positions(w, 'B').positions.length, 10);
    assert.equal(shot(w), switched);
  }
  assert.ok(c.TM.Player.possess('a1', { world:g, force:true }).ok);
  assert.equal(B.playerFactionId(g), 'A');
  other.officeTree[0].positions.push({ id:'same', name:'第二位' });
  assert.equal(seat('B', 'same').code, 'ambiguous-seat');
  assert.equal(O.seat(g, { faction:'B', position:'相' }).code, 'ambiguous-seat');
  const offline = JSON.parse(switched);
  load(c, 'tm-sim-time.js');
  c.TM.TaxPolicy = { now(){ throw Error('离线查询不得借当前局取日'); } };
  offline.facs[1].officeTree[0].positions[2].leave.endDay = 10;
  const leave = () => O.seat(offline, { faction:'B', positionId:'e' }).seat;
  assert.equal(leave().holders[0].canPerform, null);
  assert.equal(leave().delegates.length, 0);
  assert.ok(!Object.hasOwn(offline, '_tmTime'));
  offline._tmTime = { version:1, currentDay:9, segments:[] };
  assert.equal(leave().delegates[0].characterId, 'a3');
  offline._tmTime.currentDay = 10;
  assert.equal(leave().delegates.length, 0);
  assert.equal(leave().holders[0].canPerform, true);
  const n = await nativeWorld(), raw = shot(n);
  assert.equal(O.seat(n, { faction:'fb', positionId:'pos-b' }).seat.holders[0].characterId, 'cb');
  assert.equal(O.positions(n, 'fa').code, 'no-tree');
  assert.equal(shot(n), raw);
  const read = JSON.parse(raw);
  require('../tm-start-world.js').rebind(read);
  assert.equal(O.seat(read, { faction:'fb', positionId:'pos-b' }).seat.holders[0].characterId, 'cb');
  console.log('PASS 职位跨方、同名重号、死者残占、空缺未详、兼任与代行、附身、原生读档');
}
run().catch(e => { console.error(e.stack); process.exitCode=1; });
