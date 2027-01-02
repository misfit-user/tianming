#!/usr/bin/env node
'use strict';
// smoke-faction-events-war-route — 势力自治事件：成约只照 diplomaticOutcome 写明的种类、状态立，行为和结果的字句照录、不从里头认
//   （2026-12-31 前会从「宣战」「讲和」「改革」这些字里认，开战、立约、增减实力）。这里装真的回写（tm-endturn-apply.js 的
//   routeFactionEventPact，回写逐条调它）和战事那本（tm-feudal-warfare.js），看战事、停战、约落成什么样。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function ok(cond, msg) { if (!cond) throw new Error('[smoke-faction-events-war-route] ' + msg); passed += 1; console.log('  ✓ ' + msg); }
const plain = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(b);

function world() {
  const c = { console: { log() {}, warn() {}, error() {}, info() {} }, Math, JSON, Date, Object, Array, String, Number, Error,
    localStorage: { getItem() { return null; }, setItem() {} } };
  c.window = c; c.globalThis = c;
  c.GM = {
    turn: 5,
    facs: [{ id: 'f-hj', name: '后金' }, { id: 'f-ming', name: '明' }, { id: 'f-kq', name: '科尔沁' }],
    activeWars: [], treaties: []
  };
  c.P = {};
  c.EB = [];
  c.started = [];
  c.addEB = (kind, text) => c.EB.push(kind + '：' + text);
  c._dbg = () => {};
  c.SettlementPipeline = { register() {} };
  c.GameEventBus = { emit(name, data) { if (name === 'war:start') c.started.push(data.attacker + '→' + data.defender); } };
  vm.createContext(c);
  ['tm-utils.js', 'tm-ai-change-pathutils.js', 'tm-ai-change-army.js', 'tm-ai-change-narrative.js',
    'generated/tm-ai-change-applier.bundle.js', 'tm-feudal-warfare.js', 'tm-faction-war-events.js', 'tm-endturn-apply.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), c, { filename: f }));
  return c;
}
function route(c, fe) { c.__fe = fe; vm.runInContext('TM.Endturn.AI.apply.routeFactionEventPact(__fe)', c); }
const wars = (c) => c.GM.activeWars.map((w) => w.attacker + '→' + w.defender);
const truce = (c, a, b) => { c.__ab = [a, b]; return vm.runInContext('WarWeightSystem.truceUntil(__ab[0], __ab[1])', c); };
const pacts = (c) => c.GM.treaties.map((t) => [t.typeName, t.parties.map((p) => p.name || p).join('|'), t.expiryTurn, t.terms]);

const done = (kind) => ({ diplomaticOutcome: { kind, state: 'effective' } });
const war = () => ({ id: 'w1', attacker: '后金', defender: '明', casusBelli: 'border', casusBelliName: '边境争端', startTurn: 2, truceMonths: 12 });

// 停战：两方之间有战事的，战事了结、上停战期，再立停战之约（约文照事件写的）；旧档只有应盟标记，未指明哪一场主战，不连带了结
{
  const c = world();
  c.GM.activeWars.push(war(),
    { id: 'w2', attacker: '后金', defender: '科尔沁', casusBelli: 'mutual_defense', casusBelliName: '应盟参战', startTurn: 2, truceMonths: 12, _alliedWar: true });
  route(c, { actor: '明', target: '后金', action: '互换文书', result: '', terms: { 岁币: 10 }, ...done('truce') });
  ok(same(wars(c), ['后金→科尔沁']), '停战了结两方之间的战事，旧档无关联的应盟战不动：' + wars(c).join('、'));
  ok(truce(c, '后金', '明') === 17, '停战期至第 17 回合（默认停战约 12 个月）：' + truce(c, '后金', '明'));
  ok(same(pacts(c), [['停战', '明|后金', 17, { 岁币: 10 }]]), '立一份停战之约，约文照事件写的：' + JSON.stringify(pacts(c)));
}
{
  const c = world();
  route(c, { actor: '明', target: '科尔沁', action: '互换文书', ...done('truce') });
  ok(same(pacts(c), [['停战', '明|科尔沁', 17, {}]]) && truce(c, '明', '科尔沁') === 17, '没有战事也按约期禁战：' + JSON.stringify(pacts(c)));
}
for (const [actor, target, kind, name] of [['明', '后金', 'trade', '互市'], ['后金', '科尔沁', 'alliance', '同盟'], ['明', '科尔沁', 'marriage', '和亲']]) {
  const c = world();
  route(c, { actor, target, action: '两国互换文书', result: '税率尚未议定，另一桩停战之议被拒', ...done(kind) });
  ok(same(pacts(c).map((p) => p.slice(0, 2)), [[name, actor + '|' + target]]), '写明成约的照立，结果里怎么措辞都不改：' + name);
}

// 没写成约的、种类状态写得不对的，不立约、不罢兵；行为写成什么字都不开战
{
  const c = world();
  c.GM.activeWars.push(war());
  const facs = JSON.stringify(c.GM.facs);
  for (const action of ['双方正式签署停战协定', '议和告成', '缔结同盟', '准许互市', '两国和亲', '向科尔沁宣战', '撕毁盟约并宣战', '被后金宣战', '遣使朝贡', '政变成功', '厉行改革', '大举征兵', '围困明城']) {
    for (const more of [{}, { diplomaticOutcome: null }, { diplomaticOutcome: { kind: 'truce', state: 'proposed' } }, { diplomaticOutcome: { kind: 'war', state: 'effective' } }]) {
      route(c, { actor: '明', target: '后金', action, result: '两国罢兵，成功', ...more });
      route(c, { actor: '科尔沁', target: '明', action, result: '应允', ...more });
    }
  }
  ok(same(wars(c), ['后金→明']) && !c.started.length, '照字眼不开战、不罢兵：' + wars(c).join('、'));
  ok(same(pacts(c), []) && truce(c, '明', '后金') === 0, '照字眼不立约、不上停战期');
  ok(JSON.stringify(c.GM.facs) === facs, '照字眼不动势力');
}

console.log('[smoke-faction-events-war-route] ' + passed + ' passed');
