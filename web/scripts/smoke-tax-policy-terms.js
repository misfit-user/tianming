#!/usr/bin/env node
'use strict';
// 分地方、有期限的征免（tm-tax-policy.js）：只收字段；真走计征，看各处该收多少、满期恢复。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
let fails = 0;
const test = (name, fn) => { try { fn(); console.log('PASS ' + name); } catch (e) { fails++; console.error('FAIL ' + name + '\n' + e.stack); } };
function world() {
  const tax = (id, name, rate, base) => ({ id, name, base: base || 'arableLand', rate, annual: false, storeAs: 'money' });
  const land = (id, name, children) => Object.assign({ id, name, economyBase: { farmland: 1000, commerceVolume: 1000 } }, children ? { children } : {});
  const g = { turn: 1, playerInfo: { factionId: 'own', factionName: '本朝' }, facs: [{ id: 'own', name: '本朝' }, { id: 'other', name: '外国' }], chars: [], guoku: { money: 1234 },
    fiscalConfig: { taxList: [tax('land', '田赋', 0.1), tax('commerce', '商税', 0.1, 'commerce'), tax('liaoxiang', '辽饷', 0.05), tax('jiaoxiang', '剿饷', 0.02), tax('odd', '门摊钱', 0.01)] },
    adminHierarchy: { 本朝: { divisions: [land('sx', '陕西'), land('hn', '河南')] }, 外国: { divisions: [{ id: 'foreign', name: '外国地区' }] } },
    mapData: { regions: [{ id: 'sx', name: '陕西', owner: 'own' }, { id: 'hn', name: '河南', owner: 'own' }, { id: 'foreign', name: '外国地区', owner: 'other' }] } };
  const c = { console, GM: g, P: { time: { daysPerTurn: 30 } }, setTimeout() {}, clearTimeout() {}, addEB() {}, toast() {} };
  c.window = c; c.globalThis = c; vm.createContext(c);
  for (const f of ['tm-fiscal-engine.js', 'tm-tax-policy.js', 'tm-native-fiscal-adapter.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), c, { filename: f });
  let seq = 0;
  const T = c.TM.TaxPolicy, order = (terms, id) => T.apply(c.GM, terms, { sourceId: id || 'o' + (++seq) });
  const due = (id, name, days) => c.FiscalEngine.assessTax(c.GM.adminHierarchy['本朝'].divisions.find((d) => d.id === id), c.GM.fiscalConfig.taxList.find((t) => t.name === name),
    { game: c.GM, accountingV2: true, fiscalConfig: c.GM.fiscalConfig, turnDays: days || 30 });
  return { c, g, T, order, due, ok: (terms, id) => { const r = order(terms, id); assert(r.ok, JSON.stringify(r)); return r; }, no: (terms, why) => { const was = JSON.stringify(c.GM), r = order(terms); assert(!r.ok); assert.match(r.reason, why); assert.equal(JSON.stringify(c.GM), was); } };
}
test('天下全免一年：各税都免，满期照旧，不动库银', () => {
  const w = world(); w.ok({ region: '天下', times: 0, days: 360 });
  assert.equal(w.due('sx', '田赋'), 0); assert.equal(w.due('hn', '商税'), 0); w.g.turn = 13; assert.equal(w.due('sx', '田赋'), 100); assert.equal(w.g.guoku.money, 1234);
});
test('一处一税：别处、别的税不动；除外的地方照收；编号名字都认', () => {
  const w = world(); w.ok({ region: 'sx', tax: '田赋', times: 0, days: 90 });
  assert.deepEqual([w.due('sx', '田赋'), w.due('hn', '田赋'), w.due('sx', '商税')], [0, 100, 100]);
  w.ok({ regions: ['天下'], except: ['陕西'], tax: 'commerce', times: 0.5 }); assert.deepEqual([w.due('sx', '商税'), w.due('hn', '商税')], [100, 50]);
});
test('照原额收几倍、税率定为多少、复征', () => {
  const w = world(); w.ok({ region: '陕西', tax: '田赋', times: 0.3 }); assert.equal(w.due('sx', '田赋'), 30);
  w.ok({ region: '天下', tax: '商税', rate: 0.15 }); assert.equal(w.due('hn', '商税'), 150); w.ok({ region: '天下', tax: '商税', restore: true }); assert.equal(w.due('hn', '商税'), 100);
  w.ok({ region: '天下', tax: '商税', times: 1.2 }); assert.equal(w.due('hn', '商税'), 120);
});
test('三饷一并指剧本里有的那几项加派；剧本自己立的税按名字指', () => {
  const w = world(); w.ok({ region: '天下', tax: '三饷', times: 0 }); assert.deepEqual([w.due('sx', '辽饷'), w.due('sx', '剿饷'), w.due('sx', '田赋')], [0, 0, 100]);
  w.ok({ region: '天下', tax: '门摊钱', times: 0 }); assert.equal(w.due('sx', '门摊钱'), 0);
});
test('缺一样、对不上，就说缺什么，整档不动', () => {
  const w = world();
  w.no({ tax: '田赋', times: 0 }, /region/); w.no({ region: '乌有州', times: 0 }, /没有「乌有州」/); w.no({ region: '天下', except: ['乌有州'], times: 0 }, /没有「乌有州」/);
  w.no({ region: '外国地区', times: 0 }, /不归本方/); w.no({ region: '天下', tax: '奢侈税', times: 0 }, /没有「奢侈税」这一项税，现有：田赋/); w.no({ region: '天下', tax: '练饷', times: 0 }, /练饷/);
  w.no({ region: '天下' }, /times/); w.no({ region: '天下', times: 0, rate: 0.1 }, /写一样/); w.no({ region: '天下', rate: 5 }, /0 到 1/); w.no({ region: '天下', times: -1 }, /0 到 11/);
  w.no({ region: '天下', times: 0, days: 0 }, /days/); w.no({ region: '天下', times: 0, startDay: -5 }, /startDay/); w.no('免除全国田赋一年', /region/);
  assert(!w.T.apply(w.g, { region: '天下', times: 0 }, {}).ok);
});
test('同一条命令重交不登记第二遍，改了内容要另下一条；明日起的今日不算', () => {
  const w = world(), one = { region: '陕西', tax: '田赋', times: 0.5 }; w.ok(one, 'a'); assert(w.ok(one, 'a').duplicate); assert.equal(w.g.fiscalConfig.taxPolicies.length, 1);
  assert.equal(w.order({ region: '陕西', tax: '田赋', times: 0.2 }, 'a').code, 'tax-source-changed'); assert.equal(w.due('sx', '田赋'), 50);
  w.ok({ region: '河南', tax: '田赋', times: 0, startDay: 30 }); assert.equal(w.due('hn', '田赋'), 100); w.g.turn = 2; assert.equal(w.due('hn', '田赋'), 0);
});
test('不足一回合按天折；地方易手就不再管；存档读回照旧', () => {
  const w = world(); w.ok({ region: '天下', times: 0, days: 15 }); assert.equal(w.due('sx', '田赋'), 50);
  const v = world(); v.ok({ region: '陕西', times: 0, days: 90 }); v.c.GM = JSON.parse(JSON.stringify(v.g)); assert.equal(v.due('sx', '田赋'), 0);
  v.c.GM.mapData.regions[0].owner = 'other'; assert.equal(v.due('sx', '田赋'), 100);
});
test('老档按句子登记的征免照旧有效', () => {
  const w = world(); w.g.fiscalConfig.taxPolicies = [{ id: 'tax-policy-1', sourceId: 'edict:e1', text: '减至3%', taxKind: 'land', taxIds: [], operation: 'set', value: 0.03, bound: 'down', regionKeys: ['sx'], regionNames: ['陕西'], factionId: 'own', factionName: '本朝', startDay: 0, endDay: null, status: 'active' }];
  assert.equal(w.due('sx', '田赋'), 30); assert.match(w.T.describe(w.g), /减至3%/); assert.equal(w.g.fiscalConfig.taxPolicies.length, 1);
});
test('实账剧本走同一条征免', () => {
  const w = world(), { g, c } = w; g.startContext = { playerFactionId: 'own' }; c.TM.NativeWorld = { enabled: () => true };
  g.nativeWorld = { accounts: [{ id: 'public', name: '地块税收', ownerFactionId: 'own', kind: 'public', resource: 'money', unit: '两', flowModel: { type: 'region-tax', periodDays: 30, rate: 0.1 } }] };
  g.mapData.regions = [{ id: 'sx', name: '陕西', taxAuthorityFactionId: 'own', taxBase: 1000, taxBaseResource: 'money', taxBaseUnit: '两' }];
  assert.equal(c.TM.NativeFiscal.taxReceipts(g, 30)[0].amount, 100); w.ok({ region: '天下', times: 0, days: 360 }); assert.equal(c.TM.NativeFiscal.taxReceipts(g, 30)[0].amount, 0);
});
console.log('smoke-tax-policy-terms: ' + (fails ? fails + ' failed' : '全过')); process.exitCode = fails ? 1 : 0;
