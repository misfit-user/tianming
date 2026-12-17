'use strict';
// Actual NewUI biography + official administrative/office excerpts. The
// fixture plays the sourced official in a small local world, not a campaign.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { dailyFixture } = require('./lib-npc-daily-fixture');

function sourceExcerpt() {
  const book = JSON.parse(fs.readFileSync(path.join(__dirname, '../../scenarios/天启七年·九月（官方）.json')));
  const playerTree = book.adminHierarchy.player, actor = book.characters.find(ch => ch.name === '张延登');
  const ruler = book.characters.find(ch => ch.name === book.playerInfo.characterName);
  const province = playerTree.divisions.find(row => row.governor === actor.name && row.governorOffice === '地方督抚/浙江巡抚');
  const dept = book.officeTree.find(row => row.name === '地方督抚');
  const post = dept.positions.find(row => row.name === '浙江巡抚' && row.holder === actor.name);
  const city = province.children.find(row => row.capital === true);
  const cityRegion = book.map.regions.find(row => row.id === city.mapRegionId);
  assert.equal(city.name, '杭州府');
  assert.equal(cityRegion.adminBinding, city.id);
  return { actor, ruler, cityRegion, province, playerTree, dept, post };
}

const c = dailyFixture();
const g = c.GM;
const { actor, ruler, cityRegion, province, playerTree, dept, post } = sourceExcerpt();
g.chars = [{ ...actor, isPlayer: true }, { ...ruler, isPlayer: false }];
g.playerCharacterId = actor.id;
g.playerInfo = { characterId: actor.id, factionId: actor.factionId, characterName: actor.name, factionName: actor.faction };
c.P.playerInfo = { ...g.playerInfo };
g.facs = [{ id: actor.factionId, name: actor.faction, leaderId: ruler.id, leader: ruler.name, isPlayer: true }];
g.officeTree = [{ ...dept, positions: [post], subs: [] }];
g.adminHierarchy = { player: { ...playerTree, divisions: [province] } };
g.mapData.regions = [cityRegion];
for (const f of ['tm-seat.js', 'tm-division-reassign.js', 'tm-circuit-governance.js', 'tm-renwu-tuzhi.js']) c.load(f);

function ui(file, names) {
  const src = fs.readFileSync(path.join(__dirname, '../ui', file + '.js'), 'utf8')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '');
  return vm.runInContext('(()=>{' + src + '\nreturn {' + names + '};})()', c, { filename: file });
}
function h(tag, props, ...children) {
  if (!props || typeof props !== 'object' || props.tag || Array.isArray(props)) { children.unshift(props); props = {}; }
  return { tag, props, children: children.flat(Infinity).filter(x => x != null), style: {}, classList: { add(){}, remove(){} }, addEventListener(){} };
}
Object.assign(c, { h, replaceChildren(n, ...items) { n.children = items.flat(Infinity).filter(x => x != null); },
  num: n => n, turnTag: n => String(n ?? ''), bus: { emit(_k, x) { throw Error(x?.text || 'unexpected toast'); } },
  zhou: () => h('div'), pinned: () => false, localStorage: { getItem: () => null } });
const B = ui('adapter/bio', 'person,note,ownPostingPlaces');
const S = ui('adapter/select', 'perspective');
const { createBio } = ui('screens/bio', 'createBio');
let opened, viewAs;
const hooks = new Map();
const render = createBio({
  root: { append(n){ opened = n; } }, game: { bio: B, perspective: () => S.perspective(viewAs), on(key, cb){ hooks.set(key, cb); } },
  profile: () => ({ tier: S.perspective(viewAs).tier }), viewer: () => S.perspective(viewAs).name
});
const walk = n => n && typeof n === 'object' ? [n, ...(n.children || []).flatMap(walk)] : [];
const text = n => typeof n === 'string' ? n : (n?.children || []).map(text).join('');
function displayed() {
  assert.equal(render.opened, true);
  const part = walk(opened).find(n => n.tag === 'section.lz-sec' && n.children.some(x => x.tag === 'h4' && text(x) === '官制与任事'));
  assert.ok(part);
  return new Map(walk(part).filter(n => n.tag === 'p').filter(n => n.children[0]?.tag === 'span').map(n => n.children.map(text)));
}
function dutyRows(name) { render.show(name, 'career'); return displayed(); }
const sourceSeat = S.perspective();
assert.equal(sourceSeat.isPlayer, true);
assert.equal(sourceSeat.seatTier, 'official');
assert.ok(sourceSeat.posts.some(p => p.title === post.name));
const initial = JSON.stringify(g);
const present = dutyRows(actor.name);
const afterSeal = c.GM = JSON.parse(initial);
const same = afterSeal.chars[0];
same.location = '嘉兴府';
same._travelTo = '苏州府';
same._travelReason = '私人拜会';
const otherPlace = dutyRows(actor.name);

if (process.argv.includes('--reproduce')) {
  assert.equal(present.get('任所'), '杭州府');
  assert.equal(otherPlace.get('任所'), '嘉兴府 → 苏州府');
  assert.equal(otherPlace.has('治所'), false);
  console.log('REPRODUCED: current location and private journey were presented as the office station');
} else {
  assert.equal(present.get('所在与行程'), '杭州府');
  assert.equal(present.get('治所'), '杭州府');
  assert.equal(otherPlace.get('所在与行程'), '嘉兴府 → 苏州府');
  assert.equal(otherPlace.get('治所'), '杭州府');
  assert.equal(otherPlace.get('任辖'), '浙江布政使司');
  assert.equal(otherPlace.has('到任'), false, 'mere presence or travel is not a confirmed arrival receipt');
  const actualReadback = JSON.stringify(c.GM);
  dutyRows(actor.name);
  assert.equal(JSON.stringify(c.GM), actualReadback, 'the new source read does not restore duties or write saves');
  viewAs = ruler.id;
  hooks.get('view:changed')();
  assert.equal(displayed().has('治所'), false, 'an already open biography drops the own posting on observing');
  assert.equal(dutyRows(ruler.name).has('治所'), false);
  viewAs = undefined;
  assert.equal(dutyRows(ruler.name).has('任辖'), false, 'ordinary other-person biography does not acquire this read');
  const reset = () => c.GM = JSON.parse(actualReadback);
  assert.equal(dutyRows(actor.name).get('治所'), '杭州府');
  reset().officeTree[0].positions[0].expiresTurn = g.turn;
  assert.equal(dutyRows(actor.name).has('任辖'), false, 'historical title is not an active post');
  reset().mapData.regions[0].currentOwner = 'another-faction';
  assert.equal(dutyRows(actor.name).has('治所'), false, 'a foreign-controlled mapped city does not originate a current own station');
  reset().adminHierarchy.player.divisions[0].capitalChildId = 'not-in-original-tree';
  assert.equal(dutyRows(actor.name).has('治所'), false, 'unmatched original station is not inferred from current whereabouts');
  reset().officeTree.push({ ...c.GM.officeTree[0], positions: [{ ...c.GM.officeTree[0].positions[0] }] });
  assert.equal(dutyRows(actor.name).has('任辖'), false, 'duplicate office ref is not resolved from an arbitrary first row');
  assert.deepEqual(c.apiAttempts, []);

  console.log('PASS NewUI independent station and whereabouts using the Tianqi source excerpt');
}
