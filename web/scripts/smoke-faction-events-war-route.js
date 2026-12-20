#!/usr/bin/env node
'use strict';
// smoke-faction-events-war-route — 自治事件保留叙事；成约事实才交战事、盟约写主
//   回写里写讲和、停战的，以前只立一份停战之约，两方的战事照打（问对准和、诏令议和、外交成约三条都了结战事）；
//   写宣战的，宣战没成（停战期内、已在交战）也照报开战。这里装真的回写（tm-endturn-apply.js 的 routeFactionEventWar，
//   回写逐条调它）和战事那本（tm-feudal-warfare.js），照几样事件转一遍，看战事、停战、约、报开战落成什么样。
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
function route(c, fe) { c.__fe = fe; vm.runInContext('TM.Endturn.AI.apply.routeFactionEventWar(__fe)', c); }
const wars = (c) => c.GM.activeWars.map((w) => w.attacker + '→' + w.defender);
const truce = (c, a, b) => { c.__ab = [a, b]; return vm.runInContext('WarWeightSystem.truceUntil(__ab[0], __ab[1])', c); };
const pacts = (c) => c.GM.treaties.map((t) => [t.typeName, t.parties.map((p) => p.name || p).join('|'), t.expiryTurn, t.terms]);

// 讲和：两方之间有战事的，战事了结、上停战期，再立停战之约（约文照事件写的）；旧档只有应盟标记，未指明哪一场主战，不连带了结
{
  const c = world();
  c.GM.activeWars.push(
    { id: 'w1', attacker: '后金', defender: '明', casusBelli: 'border', casusBelliName: '边境争端', startTurn: 2, truceMonths: 12 },
    { id: 'w2', attacker: '后金', defender: '科尔沁', casusBelli: 'mutual_defense', casusBelliName: '应盟参战', startTurn: 2, truceMonths: 12, _alliedWar: true });
  route(c, { actor: '明', target: '后金', action: '遣使讲和', result: '双方签署和约', terms: { 岁币: 10 } });
  ok(same(wars(c), ['后金→科尔沁']), '讲和了结两方之间的战事，旧档无关联的应盟战不动：' + wars(c).join('、'));
  ok(truce(c, '后金', '明') === 17, '讲和上停战期，至第 17 回合（默认停战约 12 个月）：' + truce(c, '后金', '明'));
  ok(same(pacts(c), [['停战', '明|后金', 17, { 岁币: 10 }]]), '讲和立一份停战之约，约文照事件写的：' + JSON.stringify(pacts(c)));
}

// 停战：两方之间没有战事的，立停战之约，禁战同止
{
  const c = world();
  route(c, { actor: '明', target: '科尔沁', action: '约定停战' });
  ok(same(pacts(c), [['停战', '明|科尔沁', 17, {}]]) && truce(c, '明', '科尔沁') === 17, '没有战事也按约期禁战：' + JSON.stringify(pacts(c)));
}

// 宣战：成了的报一次开战；停战期内、已在交战的没成，不报开战
{
  const c = world();
  route(c, { actor: '后金', target: '明', action: '宣战', casusBelli: 'border' });
  ok(same(wars(c), ['后金→明']) && same(c.started, ['后金→明']), '宣战成了，战事入册，报一次开战：' + c.started.join('、'));
  route(c, { actor: '后金', target: '明', action: '再度开战' });
  ok(same(wars(c), ['后金→明']) && same(c.started, ['后金→明']), '已在交战的宣战没成，不再报开战：' + c.started.join('、'));
  vm.runInContext('WarWeightSystem.addTruce("后金", "科尔沁", 6)', c);
  route(c, { actor: '科尔沁', target: '后金', action: '宣战' });
  ok(same(wars(c), ['后金→明']) && same(c.started, ['后金→明']), '停战期内的宣战没成，不报开战：' + c.started.join('、'));
}

// 写着没成的不转（Codex 12-13 审出）：拒了的讲和不了结战事；只请没答的不算，答应了的才算；撕毁停战再宣战的只开战，
//   原有的约作废；拒绝宣战的不开战、约也不作废；拒绝和亲、背弃同盟不立约
{
  const c = world();
  const w = () => ({ id: 'w1', attacker: '后金', defender: '明', casusBelli: 'border', casusBelliName: '边境争端', startTurn: 2, truceMonths: 12 });
  c.GM.activeWars.push(w());
  route(c, { actor: '明', target: '后金', action: '请求停战，遭拒' });
  route(c, { actor: '明', target: '后金', action: '请求停战', result: '后金拒之' });
  route(c, { actor: '明', target: '后金', action: '遣使讲和', result: '后金不允' });
  route(c, { actor: '明', target: '后金', action: '请求停战' });
  ok(same(wars(c), ['后金→明']) && truce(c, '后金', '明') === 0 && same(pacts(c), []), '拒了的、只请没答的讲和不了结战事，不上停战、不立约：' + wars(c).join('、') + ' 约 ' + JSON.stringify(pacts(c)));
  route(c, { actor: '明', target: '后金', action: '请求停战', result: '后金应允，两国罢兵' });
  ok(same(wars(c), []) && truce(c, '后金', '明') === 17, '请了、对方答应的讲和才了结战事：停战至第 ' + truce(c, '后金', '明') + ' 回合');
}
{
  const c = world();
  c.GM.treaties.push({ id: 't1', type: 'truce', typeName: '停战', parties: ['后金', '明'], startTurn: 1, durationTurns: 0, expiryTurn: 0, terms: {}, active: true });
  route(c, { actor: '后金', target: '明', action: '撕毁停战协定并宣战' });
  ok(same(wars(c), ['后金→明']) && same(c.started, ['后金→明']) && truce(c, '后金', '明') === 0, '撕毁停战再宣战的只开战，不随即停战：' + wars(c).join('、') + ' 停战至 ' + truce(c, '后金', '明'));
  ok(c.GM.treaties.length === 1 && c.GM.treaties[0].active === false, '撕毁停战再宣战的，原有的停战之约作废，不另立新约：' + JSON.stringify(c.GM.treaties.map((t) => [t.typeName, t.active])));
}
{
  const c = world();
  c.GM.treaties.push({ id: 't2', type: 'alliance', typeName: '同盟', parties: ['科尔沁', '明'], startTurn: 1, durationTurns: 0, expiryTurn: 0, terms: {}, active: true });
  route(c, { actor: '科尔沁', target: '明', action: '拒绝随后金对明宣战' });
  ok(same(wars(c), []) && same(c.started, []) && c.GM.treaties[0].active === true, '拒绝宣战的不开战，约也不作废：' + wars(c).join('、') + ' 约 ' + c.GM.treaties[0].active);
  route(c, { actor: '明', target: '科尔沁', action: '拒绝和亲' });
  route(c, { actor: '后金', target: '科尔沁', action: '背弃同盟' });
  route(c, { actor: '后金', target: '明', action: '请求互市' });
  ok(c.GM.treaties.length === 1, '拒绝和亲、背弃同盟、只请没答的互市都不立约：' + JSON.stringify(pacts(c)));
  route(c, { actor: '后金', target: '明', action: '请求互市', result: '明许之' });
  ok(same(pacts(c).slice(1).map((p) => p.slice(0, 2)), [['互市', '后金|明']]), '请了、对方许了的互市才立约：' + JSON.stringify(pacts(c).slice(1)));
}

// 旧记录：种类词可能只是讨论主题、案由、既有状态，不是本期成约。
{
  const c = world();
  for (const [action, result] of [
    ['讨论两国互市的可能性', '双方仅交换意见'],
    ['通报同盟军的行军路线', '使者返程'],
    ['拟订互市协定', '条款已誊清'],
    ['遣使讲和', '使者启程'],
    ['请求互市', '丙国应允'],
    ['请求互市', '成功递交']
  ]) route(c, { actor: '明', target: '后金', action, result });
  ok(same(pacts(c), []), '商议、拟议、通报和第三方答复都不立约');
  route(c, { actor: '明', target: '后金', action: '签订互市条款', result: '双方开始通商' });
  ok(same(pacts(c).map(p => p[0]), ['互市']), '旧记录中明确签订互市条款仍落约');
}

{
  const c = world();
  // 用普通的合法势力名和不同的叙事措辞；写口选择来自明确种类，不是从正文抓词。
  for (const [actor, target, kind, name] of [
    ['明', '后金', 'trade', '互市'],
    ['后金', '科尔沁', 'alliance', '同盟'],
    ['明', '科尔沁', 'marriage', '和亲']
  ]) {
    route(c, { actor, target, action: '两国互换文书', result: '所议条款已由双方签署并即时生效',
      diplomaticOutcome: { kind, state: 'effective' } });
    ok(pacts(c).some(p => p[0] === name && p[1] === actor + '|' + target), '结构化本期成约落入原账：' + name);
  }
}

// 正式成约、非成约和条约与实施细节之间的边界。
{
  for (const result of [
    '双方正式签订互市条约，但辽东互市税率尚未议定',
    '双方已签互市条约，但互市地点仍待商议，另外停战协定尚未生效'
  ]) {
    const c = world();
    route(c, { actor: '明', target: '后金', action: '交接互市约书', result,
      diplomaticOutcome: { kind: 'trade', state: 'effective' } });
    ok(same(pacts(c).map(p => p[0]), ['互市']), '正式互市不受次要细节或其他条约影响：' + result);
  }
}
{
  const c = world();
  c.GM.activeWars.push({ id: 'w1', attacker: '后金', defender: '明', startTurn: 2, truceMonths: 12 });
  for (const result of [
    '', '双方尚未签署停战协定', '两国继续协商', '协议尚未正式生效', '两国停战协议仍待批准',
    '后金不允', '双方仍未停战', '两国议和谈判破裂', '双方仅讨论停战协定', '双方尚未正式生效'
  ]) route(c, { actor: '明', target: '后金', action: '交换停战文书', result,
    diplomaticOutcome: { kind: 'truce', state: 'effective' } });
  route(c, { actor: '明', target: '后金', action: '签署停战协定', result: '双方签署文书', diplomaticOutcome: null });
  route(c, { actor: '明', target: '后金', action: '讲和', result: '' });
  route(c, { actor: '明', target: '后金', action: '讲和', result: '使者返程' });
  route(c, { actor: '明', target: '后金', action: '与科尔沁签订停战协定', result: '两国罢兵' });
  ok(same(wars(c), ['后金→明']) && same(pacts(c), []) && truce(c, '明', '后金') === 0,
    '明确否认、空结果、显式 null、含糊旧话和第三方签字都不落约或停战');
  route(c, { actor: '明', target: '后金', action: '与后金签订停战协定' });
  ok(same(wars(c), []) && truce(c, '明', '后金') === 17 && pacts(c).length === 1,
    '旧记录行动本身明确签署且点明相对方时，复用原停战与盟约写口');
}

console.log('[smoke-faction-events-war-route] ' + passed + ' passed');
