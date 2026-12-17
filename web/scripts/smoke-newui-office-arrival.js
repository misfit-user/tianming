'use strict';
// Actual NewUI office register, existing appointment and local meeting journey.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { dailyFixture } = require('./lib-npc-daily-fixture');

const c = dailyFixture();
const g = c.GM;
g._capital = '东城';
g.mapData.regions = [
  { id: 'east', name: '东城', geographicCenter: [116, 40], neighbors: ['west'] },
  { id: 'west', name: '西城', geographicCenter: [117, 40], neighbors: ['east'] }
];
const player = c.add('p', '本地属官', { location: '东城', isPlayer: true });
const officer = c.add('a', '陈主簿', { location: '西城' });
const partner = c.add('b', '严同僚', { location: '西城' });
g.playerInfo = { characterId: player.id, characterName: player.name };
g.playerCharacterId = player.id;
g.officeTree = [{ id: 'east-office', name: '东署', positions: [
  { id: 'main-clerk', name: '主簿', actualHolders: [] }
] }, { id: 'west-office', name: '西署', positions: [
  { id: 'other-clerk', name: '主簿', actualHolders: [{ characterId: partner.id, name: partner.name }] }
] }];
c._isSameLocation = (a, b) => a === b;
c.calcLetterDays = () => 3;
c.toast = () => {};
c.load('tm-office-panel.js');

function ui(file, names) {
  const src = fs.readFileSync(path.join(__dirname, '../ui', file + '.js'), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '');
  return vm.runInContext('(()=>{' + src + '\nreturn {' + names + '};})()', c, { filename: file });
}
function h(tag, props, ...children) {
  if (!props || typeof props !== 'object' || props.tag || Array.isArray(props)) { children.unshift(props); props = {}; }
  return { tag, props, children: children.flat(Infinity).filter(x => x != null), style: {}, classList: { add(){}, remove(){} }, addEventListener(){} };
}
Object.assign(c, { h, replaceChildren(n, ...items){ n.children = items.flat(Infinity).filter(x => x != null); },
  qianzi: () => ({ setValue(){} }), num: n => n, bus: { emit(){} } });
const O = ui('adapter/offices', 'COURTS,groups,departments,department,ownPublicTransferRequests,checkPublicTransferPreparation');
const { createOffices } = ui('screens/offices', 'createOffices');
let opened;
const render = createOffices({
  root: { append(n){ opened = n; } },
  game: { offices: O, perspective: () => ({ previewing: false }), on(){} },
  profile: () => ({ annals: { decree: '公文' } }),
  role: () => ({ sovereign: false, self: player.name, acts: { office: [] } })
});
const walk = n => n && typeof n === 'object' ? [n, ...(n.children || []).flatMap(walk)] : [];
const label = n => typeof n === 'string' ? n : (n?.children || []).map(label).join('');
function row(dept, who) {
  render.show(dept);
  const n = walk(opened).find(n => n.tag.startsWith('button.of-holder') && n.children.some(x => x.tag === 'b' && label(x) === who));
  assert.ok(n, dept + ' missing ' + who);
  return n;
}
const marked = (dept, who) => row(dept, who).children.some(x => x.tag === 'em' && label(x) === '赴任');
const snapshot = () => JSON.stringify(c.GM);

c._offPickerConfirm(officer.name, '东署', '主簿', '', 'resign');
assert.equal(officer._travelAssignPost, '东署/主簿', 'existing picker writes the qualified office assignment');
assert.equal(officer._travelTo, '东城');
assert.equal(officer.location, '西城', 'designation is not arrival');
assert.equal(g.officeTree[0].positions[0].holderId, officer.id);
assert.equal(marked('西署', partner.name), false);
const appointment = snapshot();
const beforeArrival = marked('东署', officer.name);
assert.equal(snapshot(), appointment, 'opening the register does not advance the appointment');
const detached = c.GM = JSON.parse(appointment);
const onRoad = detached.chars.find(x => x.id === officer.id);
const afterRestore = marked('东署', officer.name);
assert.equal(snapshot(), appointment, 'opening the detached archive-shaped record preserves the appointment');
c.AIChangeApplier.advanceCharTravelByDays(3);
assert.equal(onRoad.location, '东城');
assert.equal(onRoad._travelTo, undefined);
assert.equal(marked('东署', onRoad.name), false, 'real arrival clears the travel label');

const d = c.TM.NPC.DailyActivities;
const receiver = detached.chars.find(x => x.id === partner.id);
detached.affinityMap = { [[onRoad.name, receiver.name].sort().join('|')]: 80 };
const submitted = d.submitNPC(onRoad, { actionId: 'same-officer-private-meeting', activityKind: 'meeting', targetId: receiver.id,
  meeting: { locationId: 'west', requestedStartDay: d.day() + 14, durationDays: 2, windowDays: 4 } });
assert.equal(submitted.outcome, 'submitted', submitted.reason);
const plan = d.get(submitted.planId);
function advance(n) { c.GM.turn += n; c.deliver(); }
advance(3);
assert.equal(c.step(receiver, plan, 'respond', 'accept').outcome, 'submitted');
advance(3);
assert.equal(onRoad._travelTo, '西城', 'original daily meeting actually started a different journey');
assert.equal(onRoad._localTravelRef.planId, plan.id);
assert.equal(onRoad._travelAssignPost, undefined);
const travel = snapshot();
const falseAppointment = marked('东署', onRoad.name);
assert.equal(snapshot(), travel);
assert.deepEqual(c.apiAttempts, []);

if (process.argv.includes('--reproduce')) {
  assert.deepEqual([beforeArrival, afterRestore, falseAppointment], [false, false, true]);
  console.log('REPRODUCED: qualified appointment omitted before/after reload, unrelated actual journey marked 赴任');
} else {
  assert.deepEqual([beforeArrival, afterRestore, falseAppointment], [true, true, false]);

  // Compatibility readback: never resolve one name across several held posts
  // or use the already loaded row of a different person with the same name.
  c.GM = JSON.parse(appointment);
  const original = c.GM.chars.find(x => x.id === officer.id);
  const east = c.GM.officeTree[0].positions[0], west = c.GM.officeTree[1].positions[0];
  c.GM.chars.unshift({ ...original, id: 'same-name', _travelAssignPost: '西署/主簿' });
  assert.equal(marked('东署', original.name), true, 'the first matching name is not the holder');
  original._travelAssignPost = '主簿';
  assert.equal(marked('东署', original.name), true, 'unique older bare title still resolves for this holder');
  west.actualHolders = [{ characterId: original.id, name: original.name }];
  assert.equal(marked('东署', original.name), false, 'ambiguous older title does not mark either post');
  assert.equal(marked('西署', original.name), false);
  original._travelAssignPost = '东署/主簿';
  assert.equal(marked('东署', original.name), true, 'qualified appointment does not mark the other simultaneous post');
  assert.equal(marked('西署', original.name), false);
  east.expiresTurn = c.GM.turn;
  assert.equal(marked('东署', original.name), false, 'an expired post is not a current appointment trip');
  assert.deepEqual(c.apiAttempts, []);
  console.log('PASS NewUI office register: actual appointment, save-shaped readback, arrival, unrelated meeting, same-name and legacy negatives (zero model calls)');
}
