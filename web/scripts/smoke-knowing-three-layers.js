#!/usr/bin/env node
// scripts/smoke-knowing-three-layers.js — 三层所知与独立消息册（推演两分·消1）端到端对抗回归
//
// 实跑真实模块：TM.SimTime、TM.MapRouteDays、TM.Gossip、TM.Seat、TM.PerspectiveInfer、TM.Knowing、
// TM.Referee.Writes/ReadTools/Casebook/Harness、TM.Clock、tm-save-lifecycle、TM.Person、_wdBuildPrompt，
// 以及三部真实官方剧本（天启七年、绍宋、晚唐）抽人实跑与问对逐字对照。零源码字面假断言。
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { boot } = require('./lib-referee-stub');
const { functionSource } = require('./lib-perf-round1');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');

let pass = 0;
let fail = 0;

async function test(name, fn) {
  try {
    await fn();
    pass++;
    console.log('PASS ' + name);
  } catch (e) {
    fail++;
    console.error('FAIL ' + name + ': ' + (e && e.stack || e));
  }
}

function sha(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}

function plain(v) {
  return JSON.parse(JSON.stringify(v));
}

function loadScripts(ctx, files) {
  for (const rel of files) {
    const abs = path.join(WEB, rel);
    vm.runInContext(fs.readFileSync(abs, 'utf8'), ctx, { filename: rel });
  }
}

// 构造含真实球面坐标、邻接路径与不可达孤岛的通用测试地图（1° 经度在 35°N 约 91km，100km/日 ≈ 0.9日/度）
function makeGeoMap() {
  return {
    regions: [
      { id: 'reg-cap', name: '中京府', isCapital: true, province: '畿辅道', geographicCenter: [116.0, 35.0], neighbors: ['reg-near', 'reg-prov'] },
      // 距中京 ~2° ≈ 182km ≈ 1.8 日（size=2 三日路程内；地方 1.5× ≈ 2.7 日）
      { id: 'reg-near', name: '近郊县', province: '畿辅道', geographicCenter: [118.0, 35.0], neighbors: ['reg-cap'] },
      // 距中京 ~5.5° ≈ 500km ≈ 5.0 日（同省或 7 日内；地方 1.5× ≈ 7.5 日；超 size=2 的 3 日）
      { id: 'reg-prov', name: '东原府', province: '河东道', geographicCenter: [110.5, 35.0], neighbors: ['reg-cap', 'reg-prov2', 'reg-border'] },
      // 与东原府同属河东道，距东原府 ~4.5° ≈ 410km ≈ 4.1 日（地方 1.5× ≈ 6.2 日）
      { id: 'reg-prov2', name: '西谷州', province: '河东道', geographicCenter: [106.0, 35.0], neighbors: ['reg-prov'] },
      // 距中京经东原府约 12.5° ≈ 1140km ≈ 11.4 日（外省远边；size=4 传到京师需 11.4*1.5 ≈ 17.1 日）
      { id: 'reg-border', name: '朔风镇', province: '边塞道', geographicCenter: [103.5, 35.0], neighbors: ['reg-prov'] },
      // 孤岛：无邻接边，物理不可达
      { id: 'reg-island', name: '沧溟孤屿', province: '海疆道', geographicCenter: [126.0, 35.0], neighbors: [] }
    ]
  };
}

function makeSandbox(opts) {
  opts = opts || {};
  const gm = opts.gm || {
    turn: 2,
    simDay: 10,
    _tmTime: { version: 1, currentDay: 10, turn: 2, legacy: { throughTurn: 1, daysPerTurn: 30, source: 'test' }, segments: [{ startTurn: 1, startDay: 0, daysPerTurn: 30 }], receipts: {} },
    _capital: '中京府',
    playerCharacterId: 'c-lord',
    facs: [
      { id: 'fac-alpha', name: '宣平朝', isPlayer: true, leaderId: 'c-lord', capital: '中京府', capitalRegionId: 'reg-cap', strength: 70, economy: 65 },
      { id: 'fac-beta', name: '北朔部', leaderId: 'c-beta-lord', capital: '朔风镇', capitalRegionId: 'reg-border', strength: 55, economy: 48, treasury: { money: 4200, reportedMoney: 3900, grain: 1800 } }
    ],
    chars: [
      { id: 'c-lord', name: '林昭', isPlayer: true, alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '国主', location: '中京府', regionId: 'reg-cap', loyalty: 100 },
      { id: 'c-a', name: '沈毅', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '户部尚书', location: '中京府', regionId: 'reg-cap', loyalty: 75 },
      { id: 'c-b', name: '周衡', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '河东巡抚', location: '东原府', regionId: 'reg-prov', loyalty: 70 },
      { id: 'c-c', name: '陆平', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '知县', location: '近郊县', regionId: 'reg-near', loyalty: 68 },
      { id: 'c-d', name: '韩肃', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '西谷知州', location: '西谷州', regionId: 'reg-prov2', loyalty: 66 },
      { id: 'c-e', name: '魏猛', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '朔风总兵', location: '朔风镇', regionId: 'reg-border', loyalty: 64 },
      { id: 'c-prison', name: '赵囚', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '前侍郎', location: '中京府', regionId: 'reg-cap', _imprisoned: true, loyalty: 40 },
      { id: 'c-island', name: '苏隐', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '', location: '沧溟孤屿', regionId: 'reg-island', loyalty: 50 },
      { id: 'c-zl1', name: '张林', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '主事', location: '中京府', regionId: 'reg-cap', loyalty: 72 },
      { id: 'c-zl2', name: '张林', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '守备', location: '朔风镇', regionId: 'reg-border', loyalty: 65 },
      { id: 'c-beta-lord', name: '拓跋烈', alive: true, factionId: 'fac-beta', faction: '北朔部', officialTitle: '汗王', location: '朔风镇', regionId: 'reg-border', loyalty: 100 }
    ],
    armies: [
      { id: 'army-border', name: '朔风边军', factionId: 'fac-alpha', commanderId: 'c-e', commander: '魏猛', soldiers: 15000, reportedSoldiers: 14800, morale: 74, supply: 68, location: '朔风镇' }
    ],
    officeTree: [
      {
        id: 'dept-hubu', name: '户部',
        positions: [
          { id: 'pos-hubu-sh', name: '户部尚书', rank: '正二品', holder: '沈毅', actualHolders: [{ characterId: 'c-a', name: '沈毅' }] },
          { id: 'pos-hubu-zs', name: '户部主事', rank: '正六品', holder: '张林', actualHolders: [{ characterId: 'c-zl1', name: '张林' }] }
        ]
      }
    ],
    adminHierarchy: {
      player: {
        factionId: 'fac-alpha',
        divisions: [
          {
            id: 'div-jifu', name: '畿辅道', mapRegionId: 'reg-cap',
            children: [
              { id: 'div-cap', name: '中京府', mapRegionId: 'reg-cap', minxin: 65, reportedMinxin: 65 },
              { id: 'div-near', name: '近郊县', mapRegionId: 'reg-near', governorId: 'c-c', minxin: 60, reportedMinxin: 60 }
            ]
          },
          {
            id: 'div-hedong', name: '河东道', mapRegionId: 'reg-prov', governorId: 'c-b',
            minxin: 41, trueIndex: 41, reportedMinxin: 72,
            grain: 2100, actualIssued: 2100, skimmed: 900, reportedGrain: 3000, reportedTax: 18000,
            children: [
              { id: 'div-prov', name: '东原府', mapRegionId: 'reg-prov', governorId: 'c-b', minxin: 44, reportedMinxin: 70, reportedGrain: 3000 },
              { id: 'div-prov2', name: '西谷州', mapRegionId: 'reg-prov2', governorId: 'c-d', minxin: 58, reportedMinxin: 58 }
            ]
          },
          {
            id: 'div-biansai', name: '边塞道', mapRegionId: 'reg-border',
            children: [
              { id: 'div-border', name: '朔风镇', mapRegionId: 'reg-border', minxin: 50, reportedMinxin: 50 }
            ]
          }
        ]
      }
    },
    mapData: makeGeoMap(),
    guoku: { money: 82000, reportedMoney: 88000, grain: 25000, reportedGrain: 27000, cloth: 9000 },
    neitang: { money: 12000 },
    minxin: { trueIndex: 48, perceivedIndex: 66, revolts: [] },
    corruption: { trueIndex: 35, overall: 35 },
    items: [
      { id: 'item-a-seal', name: '密验牙牌', ownerId: 'c-a', owner: '沈毅', note: '私持勘合' },
      { id: 'item-b-token', name: '东原仓匙', ownerId: 'c-b', owner: '周衡', note: '库房铜匙' }
    ],
    activeSchemes: [
      { id: 'sc-1', schemerId: 'c-b', schemer: '周衡', type: 'embezzle', plan: '暗扣河东赈粮九百石补私债', target: '东原府', status: 'active' }
    ],
    _feudalSchemes: [],
    _npcPlans: [
      { id: 'pl-1', actorId: 'c-b', actor: '周衡', kind: 'inspect', goal: '月内设法遮掩东原仓账亏空', status: 'active' }
    ],
    _npcCommitments: [
      { id: 'cm-1', actorId: 'c-a', actor: '沈毅', to: '林昭', content: '十日内呈报秋冬漕运总册', dueDay: 20 }
    ],
    letters: [],
    _npcCorrespondence: [],
    activeEdicts: [],
    evtLog: [],
    memorials: [],
    currentIssues: [],
    vars: {},
    parties: [{ id: 'p-1', name: '清流', influence: 45, cohesion: 55 }],
    classes: [{ id: 'cl-1', name: '士绅', influence: 50, satisfaction: 58 }],
    activeWars: [],
    treaties: [],
    activeDisasters: [],
    activeProjects: [],
    _turnReport: [],
    _unappliedChanges: [],
    turnChanges: { variables: [], characters: [] },
    _aiMemory: []
  };

  const ctx = vm.createContext({
    console: { log() {}, warn() {}, error() {} },
    Math, Date, JSON, Promise, Array, Object, String, Number, Boolean, RegExp, Error, TypeError, RangeError,
    parseInt, parseFloat, isFinite, isNaN, Map, Set, WeakMap, Uint32Array,
    setTimeout, clearTimeout,
    GM: gm,
    P: opts.p || {
      conf: {},
      time: { daysPerTurn: 30 },
      playerInfo: { characterName: '林昭', factionId: 'fac-alpha', factionName: '宣平朝' },
      scenarios: [{ id: 'sc-test', name: '测试剧本', era: '宣平初年' }],
      traitDefinitions: []
    },
    TM: { errors: { captureSilent() {}, capture() {} } },
    SettlementPipeline: { register() {} },
    GameHooks: { on() {}, emit() {} },
    checkPersonalityEvolution() {},
    findCharByName(name) {
      return (ctx.GM.chars || []).find((c) => c && c.name === name) || null;
    },
    addEB(type, text, ebOpts) {
      ctx.GM.evtLog.push(Object.assign({ turn: ctx.GM.turn, day: ctx.TM.SimTime.now(ctx.GM), type, text }, ebOpts || {}));
    },
    recordUnappliedChange(field, row, reason, source) {
      ctx.GM._unappliedChanges.push({ field, row, reason, source });
    },
    _dbg() {},
    escHtml: String,
    getTSText: (t) => '第' + t + '回合'
  });
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;

  ['_tmPlayerFaction', '_tmIsPlayerFaction'].forEach((fn) => {
    vm.runInContext(functionSource(fs.readFileSync(path.join(WEB, 'tm-utils.js'), 'utf8'), fn), ctx, { filename: 'tm-utils.js:' + fn });
  });

  loadScripts(ctx, [
    'tm-sim-time.js',
    'tm-office-holder-state.js',
    'tm-map-route-days.js',
    'tm-mechanics-world.js',
    'tm-personal-memory-recall.js',
    'tm-live-context.js',
    'tm-seat.js',
    'tm-perspective-infer.js',
    'tm-knowing.js'
  ]);
  return ctx;
}

(async function main() {
  // 1. 6.4 核心暗事隔离：甲乙共知暗事，同城丙与在位君主丁均查不到；显式告知后才查得到
  await test('1. 暗事强隔离：甲乙共知暗事，同城丙与在位君主均查不到；显式 shareKnows 后可见', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;
    const secretText = '沈毅与周衡密议私调东原义仓三千石以济私债';
    const added = K.addKnows(c.GM, {
      what: secretText,
      secret: true,
      knowers: ['c-a', 'c-b'],
      day: 10,
      source: { kind: 'meeting', ref: 'mtg-101' }
    });
    assert.equal(added.ok, true, added.reason);
    assert.equal(added.duplicate, false);

    // 丙（c-c）查不到，哪怕就在附近；君主（c-lord）也不在 knowers 里，一样查不到
    const kC = K.of('c-c', { world: c.GM, day: 12 });
    const kLord = K.of('c-lord', { world: c.GM, day: 12 });
    assert.doesNotMatch(JSON.stringify(kC) + '\n' + K.format(kC), /私调东原义仓/, '外人丙不得查到暗事');
    assert.doesNotMatch(JSON.stringify(kLord) + '\n' + K.format(kLord), /私调东原义仓/, '未在 knowers 内的君主亦不得开上帝视角查到暗事');

    // 甲乙均查得到，且共知者列表指向对方
    const kA = K.of('c-a', { world: c.GM, day: 12 });
    const kB = K.of('c-b', { world: c.GM, day: 12 });
    assert.equal(kA.personal.length, 1);
    assert.equal(kA.personal[0].secret, true);
    assert.match(kA.personal[0].what, /私调东原义仓/);
    assert.deepEqual(plain(kA.personal[0].sharedWith), ['周衡']);
    assert.deepEqual(plain(kB.personal[0].sharedWith), ['沈毅']);
    assert.match(K.format(kA), /〔暗〕.*私调东原义仓/);

    // 显式告知丙之后，丙才查得到；未来日期（day < 10）查询仍不可见
    const shared = K.shareKnows(c.GM, added.id, 'c-c');
    assert.equal(shared.ok, true);
    assert.equal(K.of('c-c', { world: c.GM, day: 9 }).personal.length, 0, '发生之前的时间点不可见');
    assert.equal(K.of('c-c', { world: c.GM, day: 12 }).personal.length, 1);
    assert.doesNotMatch(JSON.stringify(K.of('c-lord', { world: c.GM, day: 12 })), /私调东原义仓/);
  });

  // 2. 4.5 私下交物与待收隔离 + 谎话不改账 + 在途/被截私信隔离
  await test('2. 私下交物、待收交接、谎话不改账与在途/被截私信隔离', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;

    // 甲私下把两联勘合交给乙（待乙明日签收）
    const hand = K.recordHandoff(c.GM, {
      from: 'c-a',
      to: 'c-b',
      obj: 'item:item-a-seal',
      what: '沈毅私下将密验牙牌交与周衡待明日签收',
      secret: true,
      day: 10,
      ref: 'act-handoff-1'
    });
    assert.equal(hand.ok, true);
    c.GM._pendingHandoffs = [
      { id: 'hd-1', fromId: 'c-a', fromName: '沈毅', toId: 'c-b', toName: '周衡', obj: 'item:item-a-seal', state: 'pending', what: '密验牙牌待签收' }
    ];

    // 谎话记录：周衡对陆平谎称「仓粮已全数放赈」（实账未改）
    const lie = K.addKnows(c.GM, {
      what: '东原义仓三千石已全数放赈无亏',
      secret: false,
      knowers: ['c-c'],
      claimBy: '周衡',
      day: 10,
      source: { kind: 'meeting', ref: 'mtg-lie-1', actorId: 'c-b' }
    });
    assert.equal(lie.ok, true);

    // 私信：一封已送达、一封在途未达、一封被截获
    c.GM.letters = [
      { id: 'L-done', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'delivered', delivered: true, sentDay: 5, deliveredDay: 9, content: '旧约如期照办' },
      { id: 'L-transit', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'in_transit', delivered: false, sentDay: 9, _deliveryDay: 14, content: '绝密在途密嘱不可早泄' },
      { id: 'L-intercept', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'intercepted', delivered: false, sentDay: 8, _deliveryDay: 11, content: '被截暗信密语' }
    ];

    // 丙（c-c）绝查不到甲私下交给乙的物品、待收交接及甲乙私信；但看得到周衡对他说的「周衡称：…」
    const kC = K.of('c-c', { world: c.GM, day: 10 });
    const cDump = JSON.stringify(kC) + '\n' + K.format(kC);
    assert.doesNotMatch(cDump, /密验牙牌|私持勘合|旧约如期照办|绝密在途密嘱|被截暗信密语/);
    assert.match(K.format(kC), /周衡称：东原义仓三千石已全数放赈无亏/);
    assert.equal(c.GM.adminHierarchy.player.divisions[1].actualIssued, 2100, '谎话不得改动世界实账');

    // 乙（c-b）查得到交接和已送达私信，但绝查不到在途未达和被截获私信
    const kB = K.of('c-b', { world: c.GM, day: 10 });
    assert.match(JSON.stringify(kB.personal) + '\n' + JSON.stringify(kB.self.pendingHandoffs), /密验牙牌/);
    assert.equal(kB.self.letters.length, 1);
    assert.equal(kB.self.letters[0].id, 'L-done');
    assert.doesNotMatch(JSON.stringify(kB), /绝密在途密嘱|被截暗信密语/);

    // 推进到第 14 日且信件送达后，乙才能看到 L-transit；寄件人甲自己一直能看到自己寄出的信
    const kA = K.of('c-a', { world: c.GM, day: 10 });
    assert.equal(kA.self.letters.length, 3, '寄件人本人知道自己寄出的信');
    c.GM.letters[1].status = 'delivered';
    c.GM.letters[1].delivered = true;
    c.GM.letters[1].deliveredDay = 14;
    const kB14 = K.of('c-b', { world: c.GM, day: 14 });
    assert.equal(kB14.self.letters.some((l) => l.id === 'L-transit'), true);
  });

  // 3. 同名异 ID 零串人对抗
  await test('3. 同名异 ID 零串人：裸重名拒写拒查，稳定 ID 精确隔离', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;

    // 两位「张林」：c-zl1（中京主事）与 c-zl2（朔风守备）
    const ambigAdd = K.addKnows(c.GM, { what: '中京仓簿密档编号甲七', secret: true, knowers: ['张林'], day: 10 });
    assert.equal(ambigAdd.ok, false, '同名多人时传裸姓名必须拒写');
    assert.match(ambigAdd.reason, /同名/);

    assert.equal(K.of('张林', { world: c.GM, day: 10 }), null, '同名多人时传裸姓名必须拒查返回 null');

    const exactAdd = K.addKnows(c.GM, { what: '中京仓簿密档编号甲七', secret: true, knowers: ['c-zl1'], day: 10 });
    assert.equal(exactAdd.ok, true);

    const k1 = K.of('c-zl1', { world: c.GM, day: 10 });
    const k2 = K.of('c-zl2', { world: c.GM, day: 10 });
    assert.equal(k1.personal.length, 1);
    assert.match(k1.personal[0].what, /甲七/);
    assert.equal(k2.personal.length, 0, '同名异人 c-zl2 不得查到 c-zl1 的暗事');
    assert.doesNotMatch(JSON.stringify(k2), /甲七/);
  });

  // 4. 6.1 地方消息路程现算、5 档 size 覆盖、不可达孤岛、确定性走样、升格天下层与 evtLog 防旁路泄漏
  await test('4. 消息册路程现算、5 档 size、不可达孤岛、确定性走样、升格天下与防 evtLog 旁路泄漏', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;

    // 4a. size=1（只在本地块：中京府）
    K.addNews(c.GM, { layer: 'local', at: 'reg-cap', day: 10, size: 1, text: '中京西市米铺今晨停粜半日' });
    const kCap10 = K.of('c-a', { world: c.GM, day: 10 });
    assert.equal(kCap10.local.length, 1);
    assert.equal(kCap10.local[0].distorted, false, '原地当日看到实情不走样');
    assert.equal(kCap10.local[0].text, '中京西市米铺今晨停粜半日');
    // 邻县（仅 1.8 日路程）推进 30 天仍查不到 size=1
    assert.equal(K.of('c-c', { world: c.GM, day: 40 }).local.length, 0, 'size=1 绝不传出本地块');

    // 4b. size=2（3日路程内：中京府 → 近郊县 1.8日×1.5 = 2.7日到达；东原府 5.0日 超出3日上限）
    K.addNews(c.GM, { layer: 'local', at: 'reg-cap', day: 10, size: 2, text: '中京官仓贴出平粜告示，限期三日放米三百石' });
    assert.equal(K.of('c-c', { world: c.GM, day: 12 }).local.length, 0, '第 12 日（过 2 日 < 2.7 日）近郊县尚未传到');
    const near13 = K.of('c-c', { world: c.GM, day: 13 });
    assert.equal(near13.local.length, 1, '第 13 日（过 3 日 >= 2.7 日）近郊县已传到');
    assert.equal(K.of('c-b', { world: c.GM, day: 40 }).local.length, 0, '东原府距 5 日超出 size=2 覆盖范围');

    // 4c. size=3（一省：东原府 → 西谷州 同属河东道，4.1日×1.5 ≈ 6.2日到达；朔风镇属外省边塞道、距东原府 6.4日也在7日内，近郊县距东原府6.8日）
    K.addNews(c.GM, { layer: 'local', at: 'reg-prov', day: 10, size: 3, text: '东原府昨日私议改折漕米，恐有商帮趁机囤积' });
    assert.equal(K.of('c-d', { world: c.GM, day: 15 }).local.some((x) => x.at === 'reg-prov'), false, '西谷州第 15 日未到');
    const d17a = K.of('c-d', { world: c.GM, day: 17 });
    const d17b = K.of('c-d', { world: c.GM, day: 17 });
    const provMsgA = d17a.local.find((x) => x.at === 'reg-prov');
    const provMsgB = d17b.local.find((x) => x.at === 'reg-prov');
    assert.ok(provMsgA, '西谷州第 17 日传到同省地方消息');
    assert.equal(provMsgA.distorted, true, '远传 4+ 日应触发确定性走样');
    assert.equal(provMsgA.text, provMsgB.text, '同一人多次读取同一消息必须永远是同一个说法');
    const rawStored = c.GM.news.find((n) => n.id === provMsgA.id);
    assert.equal(rawStored.text, '东原府昨日私议改折漕米，恐有商帮趁机囤积', '走样不得改写 GM.news 中的实情原文');

    // 4d. size=4（传到京师：朔风镇 → 中京府 11.4日×1.5 ≈ 17.1日）
    const borderNews = K.addNews(c.GM, { layer: 'local', at: 'reg-border', day: 10, size: 4, text: '朔风镇外哨骑往来频繁，边民纷纷入堡避祸' });
    assert.equal(K.of('c-lord', { world: c.GM, day: 20 }).local.some((x) => x.id === borderNews.id), false, '第 20 日（过 10 日 < 17.1 日）京师皇帝尚未听说朔风镇风闻');
    const lord28 = K.of('c-lord', { world: c.GM, day: 28 });
    const heardBorder = lord28.local.find((x) => x.id === borderNews.id);
    assert.ok(heardBorder, '第 28 日（过 18 日 >= 17.1 日）传到京师');
    assert.equal(heardBorder.distorted, true, '边镇万里传京的地方风闻应有确定性走样');

    // 4e. 孤岛（reg-island）物理不可达，绝不伪造 10 日到达
    assert.equal(K.of('c-island', { world: c.GM, day: 100 }).local.length, 0, '不可达孤岛不得凭空收到大陆地方消息');

    // 4f. 升格天下层（promoteToWorld）：按邸报路程 1.0× 传出且不走样；且未到日不经 evtLog 旁路泄漏
    const promoted = K.promoteToWorld(c.GM, borderNews.id, {
      day: 28,
      text: '朝廷邸报：朔风边警确凿，敕令诸镇严守关隘',
      evidence: '兵部奏报上邸报'
    });
    assert.equal(promoted.ok, true);
    assert.equal(promoted.entry.layer, 'world');
    assert.equal(promoted.entry.promotedFrom, borderNews.id);
    // 模拟兼容层同时把同文写入 GM.evtLog（类似裁判 publishMessage 的双写行为）
    c.GM.evtLog.push({ turn: 2, day: 28, type: '天下', credibility: 'public', ref: promoted.entry.source.ref, text: '【中京府】朝廷邸报：朔风边警确凿，敕令诸镇严守关隘' });

    // 第 30 日（刚发 2 天，到朔风镇邸报路程 11.4 日）：朔风总兵魏猛（c-e）必须查不到（严防 evtLog 旁路泄漏！）
    const e30 = K.of('c-e', { world: c.GM, day: 30 });
    assert.equal(e30.world.some((x) => /朔风边警确凿/.test(x.text)), false, '在途天下邸报绝不可经 evtLog 旁路提前泄给远方守将');

    // 第 40 日（过 12 日 >= 11.4 日）：魏猛收到邸报，且原文不走样、也不重复出现两条
    const e40 = K.of('c-e', { world: c.GM, day: 40 });
    const hits = e40.world.filter((x) => /朔风边警确凿/.test(x.text));
    assert.equal(hits.length, 1, '到达后只应出现一条，不与 evtLog 重复');
    assert.equal(hits[0].text, '朝廷邸报：朔风边警确凿，敕令诸镇严守关隘', '天下层邸报到达后不走样');
    assert.equal(K.of('c-island', { world: c.GM, day: 100 }).world.some((x) => /朔风边警确凿/.test(x.text)), false, '不可达孤岛同样不伪造天下邸报到达');
  });

  // 5. 13.4 & 13.6 职掌呈报数隔离
  await test('5. 职掌呈报数隔离：户部见国库呈报数、巡抚见本省呈报不见暗扣与国库、边将仅见本军、下狱全空', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;

    // 户部尚书（c-a）：看得到本方国库呈报数（88000，非实数 82000）
    const kHubu = K.of('c-a', { world: c.GM, day: 10 });
    const guokuRow = kHubu.duty.treasuries.find((t) => t.id === 'guoku');
    assert.ok(guokuRow, '户部尚书应看到国库');
    assert.equal(guokuRow.money, 88000, '户部所见须为呈报数 88000 而非暗账实数');
    assert.equal(guokuRow.grain, 27000);

    // 河东巡抚（c-b）：看到河东道呈报民心 72 与呈报仓粮 3000，绝不泄 trueIndex=41 / actualIssued=2100 / skimmed=900；且看不到国库
    const kXunfu = K.of('c-b', { world: c.GM, day: 10 });
    assert.equal(kXunfu.duty.treasuries.some((t) => t.id === 'guoku'), false, '地方巡抚不得看到中央国库');
    const hedong = kXunfu.duty.regions.find((r) => r.name === '河东道');
    assert.ok(hedong, '巡抚应看到所辖河东道');
    assert.equal(hedong.reportedMinxin, 72);
    assert.equal(hedong.reportedGrain, 3000);
    assert.equal('trueIndex' in hedong, false);
    assert.equal('actualIssued' in hedong, false);
    assert.equal('skimmed' in hedong, false);

    // 朔风总兵（c-e）：只看到朔风边军呈报兵额 14800，看不到国库与河东道
    const kGen = K.of('c-e', { world: c.GM, day: 10 });
    assert.equal(kGen.duty.armies.length, 1);
    assert.equal(kGen.duty.armies[0].reportedSoldiers, 14800);
    assert.equal(kGen.duty.treasuries.length, 0, '边将不得看到中央国库');
    assert.equal(kGen.duty.regions.some((r) => r.name === '河东道'), false);

    // 下狱人物（c-prison）：职掌全空
    const kPrison = K.of('c-prison', { world: c.GM, day: 10 });
    assert.equal(kPrison.duty.level, 'prison');
    assert.equal(kPrison.duty.treasuries.length, 0);
    assert.equal(kPrison.duty.regions.length, 0);
    assert.equal(kPrison.duty.armies.length, 0);

    // 敌方汗王（c-beta-lord）：看到本方北朔部库账呈报数 3900，绝不串读宣平朝国库 88000
    const kBeta = K.of('c-beta-lord', { world: c.GM, day: 10 });
    assert.equal(kBeta.duty.treasuries.some((t) => t.id === 'guoku'), false, '外方君主不得串读玩家方国库');
    const betaTr = kBeta.duty.treasuries.find((t) => t.id === 'fac-treasury:fac-beta');
    assert.ok(betaTr, '外方君主应看到本方库账');
    assert.equal(betaTr.money, 3900);
  });

  // 6. 5.12 & 6.4 演员交接、常例、扮演想法零泄露
  await test('6. 演员交接（handoff）、常例（standingRules）与扮演想法（actingThought）绝不进任何人的 Knowing.of', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;
    c.GM.actors = {
      byChar: {
        'c-b': {
          handoff: '内部交接密语：压住延安详文十日并防越级上告',
          standingRules: [{ on: '信', from: '陆平', do: '不回', why: '常例秘密策略' }],
          actingThought: '扮演想法暗语：故意借拖延试探朝廷底线'
        }
      },
      actorLogs: [{ charId: 'c-b', actingThought: '日志里的扮演私语' }]
    };

    for (const id of ['c-b', 'c-a', 'c-c', 'c-lord']) {
      const kn = K.of(id, { world: c.GM, day: 10 });
      const dump = JSON.stringify(kn) + '\n' + K.format(kn);
      assert.doesNotMatch(dump, /内部交接密语|常例秘密策略|扮演想法暗语|日志里的扮演私语/, id + ' 的所知绝不得泄露演员交接/常例/扮演想法');
    }
  });

  // 7. 有界裁剪与过期压缩 + 真实 SaveManager 存读往返 + 旧档建空 + 真实 TM.Clock 月结失败原子回滚
  await test('7. 消息册 400 条压缩裁剪、知情账每人 40 条不误删共知、SaveManager 存读与 TM.Clock 月结回滚', async () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;

    // 7a. 灌入 420 条消息（含早期长文本过期条），核验压缩与 <= 400 上限
    for (let i = 0; i < 420; i++) {
      const day = i < 50 ? 1 : (100 + Math.floor(i / 5));
      K.addNews(c.GM, {
        layer: i % 3 === 0 ? 'world' : 'local',
        at: 'reg-cap',
        day,
        size: 2,
        text: '测试消息序号' + i + '，详细叙述各地市井漕粮驿路诸事进展以便核验超长过期压缩截断行为'
      });
    }
    assert.ok(c.GM.news.length <= 400, 'GM.news 必须受 400 条硬上限约束，当前=' + c.GM.news.length);
    // 推进到第 250 日再压一次，所有旧条应已压缩
    K.pruneNews(c.GM, 250);
    assert.ok(c.GM.news.every((n) => n.compressed === true && n.text.length <= 48), '过期旧条应压成 <=48 字简句');

    // 7b. 给甲写入 45 条 knows（前 10 条与乙共知，后 35 条仅甲知）：甲留最新 40 条，且乙对前 10 条的共知绝不被误删
    for (let j = 0; j < 45; j++) {
      K.addKnows(c.GM, {
        what: '甲之秘闻第' + j + '条内容',
        secret: true,
        knowers: j < 10 ? ['c-a', 'c-b'] : ['c-a'],
        day: 10 + j
      });
    }
    assert.equal(K.of('c-a', { world: c.GM, day: 100 }).personal.length, 40, '甲个人知情账须裁剪至 40 条');
    assert.equal(K.of('c-b', { world: c.GM, day: 100 }).personal.length, 10, '甲超限裁剪时绝不得误删乙仍记得的共知条');

    // 7c. 真实 tm-save-lifecycle.js 存读往返 + 旧档无 news/knows 自动建空 + 清空后不复活
    const saveCtx = vm.createContext({
      console: { log() {}, warn() {}, error() {} },
      Math, Date, JSON, Array, Object, String, Number, Boolean, RegExp, Error, Map, Set,
      GM: {},
      P: { conf: {}, ai: {}, scenarios: [] },
      TM: { errors: { captureSilent() {}, capture() {} }, PopulationSchema: { normalize() {} } },
      _autoSaveSnapshotGM: (g) => JSON.parse(JSON.stringify(g)),
      deepClone: (v) => JSON.parse(JSON.stringify(v)),
      _safeClone: (v) => JSON.parse(JSON.stringify(v)),
      document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
      _tmReconcileFactionLivingWorld() {},
      _tmNormalizeCoreWorldCollections() {},
      _tmEnsureCampaignId() {},
      _tmEnsureTimelineIdentity() {},
      _tmMigrateCoreStableIds() {},
      _ensurePDefaults() {},
      _tmHasOwn: (o, k) => Object.prototype.hasOwnProperty.call(o, k),
      _dbg() {}
    });
    saveCtx.window = saveCtx;
    saveCtx.globalThis = saveCtx;
    const lifecycleSrc = fs.readFileSync(path.join(WEB, 'tm-save-lifecycle.js'), 'utf8');
    ['_ensureGMDefaults', '_prepareGMForSave', '_restoreSavedFields'].forEach((fn) => {
      vm.runInContext(functionSource(lifecycleSrc, fn), saveCtx, { filename: 'tm-save-lifecycle.js:' + fn });
    });

    // 存盘 → JSON 序列化 → 读盘
    saveCtx.GM = {
      turn: 3,
      news: [{ id: 'news_d10_1_aaaa', layer: 'world', text: '存盘测试邸报', at: 'reg-cap', atName: '中京府', day: 10, size: 5 }],
      knows: [{ id: 'know_d10_1_bbbb', what: '存盘测试密闻', secret: true, knowers: ['c-a'], day: 10 }]
    };
    const prep1 = saveCtx._prepareGMForSave(saveCtx.GM, saveCtx.P);
    const serialized = JSON.stringify(prep1.GM);
    saveCtx.GM = JSON.parse(serialized);
    saveCtx._restoreSavedFields();
    assert.equal(saveCtx.GM.news.length, 1);
    assert.equal(saveCtx.GM.news[0].text, '存盘测试邸报');
    assert.equal(saveCtx.GM.knows.length, 1);
    assert.equal(saveCtx.GM.knows[0].what, '存盘测试密闻');
    assert.equal('_savedNews' in saveCtx.GM, false);
    assert.equal('_savedKnows' in saveCtx.GM, false);

    // 清空后再存盘 → 读盘绝不复活旧镜像
    saveCtx.GM.news = [];
    saveCtx.GM.knows = [];
    const prep2 = saveCtx._prepareGMForSave(saveCtx.GM, saveCtx.P);
    saveCtx.GM = JSON.parse(JSON.stringify(prep2.GM));
    saveCtx._restoreSavedFields();
    assert.deepEqual(plain(saveCtx.GM.news), []);
    assert.deepEqual(plain(saveCtx.GM.knows), []);

    // 旧档缺失 news/knows 字段 → _ensureGMDefaults 与 _restoreSavedFields 自动建空数组
    saveCtx.GM = { turn: 2, evtLog: [] };
    saveCtx._restoreSavedFields();
    saveCtx._ensureGMDefaults();
    assert.deepEqual(plain(saveCtx.GM.news), []);
    assert.deepEqual(plain(saveCtx.GM.knows), []);

    // 7d. 真实 TM.Clock 月结原子快照/失败回滚完整覆盖 GM.news 与 GM.knows
    loadScripts(c, ['tm-timeline.js', 'tm-clock.js']);
    const preNewsLen = c.GM.news.length;
    const preKnowsLen = c.GM.knows.length;
    c._endTurn_updateSystems = () => {
      K.addNews(c.GM, { layer: 'world', at: 'reg-cap', day: 250, size: 5, text: '月结半途写入应被回滚的邸报' });
      K.addKnows(c.GM, { what: '月结半途写入应被回滚的暗事', secret: true, knowers: ['c-a'], day: 250 });
      throw new Error('模拟月结中断');
    };
    let monthlyErr = null;
    try {
      await c.TM.Clock.runMonthlySettlement(c.GM, { reason: 'test-rollback' });
    } catch (e) {
      monthlyErr = e;
    }
    assert.ok(monthlyErr && /模拟月结中断/.test(String(monthlyErr.message || monthlyErr)), '月结异常应抛出并触发原子回滚');
    assert.equal(c.GM.news.length, preNewsLen, '月结失败回滚必须还原 GM.news');
    assert.equal(c.GM.knows.length, preKnowsLen, '月结失败回滚必须还原 GM.knows');
    assert.doesNotMatch(JSON.stringify(c.GM.news) + JSON.stringify(c.GM.knows), /应被回滚/);
  });

  // 8. 裁判全链路联动：Writes.setMessageSink → GM.news/GM.knows → 读工具全知查 → 心得防泄硬闸拦截 GM.knows 暗事
  await test('8. 裁判全链路：message 经 setMessageSink 落账去重 + inspect_politics(news/knows) + 心得防泄硬闸拦 GM.knows 暗事', async () => {
    const c = boot('https://example.invalid/v1/messages', {
      before: [
        'tm-sim-time.js',
        'tm-timeline.js',
        'tm-map-route-days.js',
        'tm-mechanics-world.js',
        'tm-seat.js',
        'tm-perspective-infer.js',
        'tm-matters.js',
        'tm-office-system.js',
        'tm-start-contracts.js',
        'tm-start-world.js',
        'tm-ai-change-pathutils.js',
        'tm-ai-change-army.js',
        'tm-ai-change-narrative.js',
        'generated/tm-ai-change-applier.bundle.js',
        'tm-ai-apply-deaths.js',
        'tm-endturn-mode-contract.js',
        'tm-endturn-validity.js',
        'tm-endturn-reliability.js'
      ],
      after: [
        'tm-referee-writes.js',
        'tm-referee-measures.js',
        'tm-referee-write-timeline.js',
        'tm-referee-write-message.js',
        'tm-referee-write-fallback.js',
        'tm-referee-read-tools.js',
        'tm-referee-prompt.js',
        'tm-referee-casebook.js',
        'tm-referee-harness.js',
        'tm-referee-history.js',
        'tm-knowing.js'
      ],
      globals: {
        SettlementPipeline: { register() {} },
        GameHooks: { on() {}, emit() {} },
        checkPersonalityEvolution() {},
        addEB(type, text, opts) {
          c.GM.evtLog.push(Object.assign({ turn: c.GM.turn, day: c.TM.SimTime.now(c.GM), type, text }, opts || {}));
        },
        recordUnappliedChange() {},
        _dbg() {},
        escHtml: String,
        getTSText: (t) => '第' + t + '回合'
      }
    });
    ['_tmPlayerFaction', '_tmIsPlayerFaction'].forEach((fn) => {
      vm.runInContext(functionSource(fs.readFileSync(path.join(WEB, 'tm-utils.js'), 'utf8'), fn), c, { filename: 'tm-utils.js:' + fn });
    });

    c.GM = {
      turn: 4,
      simDay: 90,
      _tmTime: { version: 1, currentDay: 90, turn: 4, legacy: { throughTurn: 1, daysPerTurn: 30, source: 'test' }, segments: [{ startTurn: 1, startDay: 0, daysPerTurn: 30 }], receipts: {} },
      _capital: '中京府',
      playerCharacterId: 'c-lord',
      facs: [{ id: 'fac-alpha', name: '宣平朝', isPlayer: true, leaderId: 'c-lord', capital: '中京府', capitalRegionId: 'reg-cap', strength: 70, economy: 65 }],
      chars: [
        { id: 'c-lord', name: '林昭', isPlayer: true, alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '国主', location: '中京府', regionId: 'reg-cap', loyalty: 100 },
        { id: 'c-a', name: '张林', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '户部主事', location: '中京府', regionId: 'reg-cap', loyalty: 70 },
        { id: 'c-a2', name: '张林', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '边镇守备', location: '朔风镇', regionId: 'reg-border', loyalty: 65 }
      ],
      armies: [],
      parties: [],
      classes: [],
      items: [],
      vars: {},
      adminHierarchy: { player: { factionId: 'fac-alpha', divisions: [{ id: 'div-cap', name: '中京府', mapRegionId: 'reg-cap' }, { id: 'div-border', name: '朔风镇', mapRegionId: 'reg-border' }] } },
      mapData: makeGeoMap(),
      guoku: { money: 10000, grain: 5000, cloth: 2000 },
      neitang: { money: 2000 },
      minxin: { trueIndex: 60, perceivedIndex: 60, revolts: [] },
      corruption: { trueIndex: 20, overall: 20 },
      activeWars: [],
      treaties: [],
      activeDisasters: [],
      activeEdicts: [],
      activeProjects: [],
      memorials: [],
      currentIssues: [],
      evtLog: [],
      shijiHistory: [],
      _turnReport: [],
      _unappliedChanges: [],
      turnChanges: { variables: [], characters: [] },
      _aiMemory: []
    };
    c.P = {
      conf: { refereeModeEnabled: true },
      ai: { key: 'stub-key' },
      time: { daysPerTurn: 30 },
      scenarios: [{ id: 'sc-test', name: '测试剧本', era: '宣平' }],
      playerInfo: { characterName: '林昭', factionId: 'fac-alpha', factionName: '宣平朝' }
    };

    let auditCalls = 0;
    let round = 0;
    let insightReply = null;
    let readNewsReply = null;
    let readKnowsReply = null;
    const rumorSecret = '户部私焚河东盐引旧册并暗改北仓实存';

    const call = async (conv) => {
      // 独立核对模型（故意放行，专门测试确定性硬闸是否先一步把 GM.knows 暗事拦死！）
      if (conv && conv.system && /核对|心得/.test(conv.system) && (!conv.tools || !conv.tools.length)) {
        auditCalls++;
        return { ok: true, stop: 'end_turn', usage: { input: 60, output: 20 }, assistant: { role: 'assistant', text: JSON.stringify({ ok: true, reason: '核对桩放行' }), toolCalls: [] } };
      }
      if (conv && conv.system && /史官/.test(conv.system)) {
        return { ok: true, stop: 'end_turn', usage: { input: 60, output: 20 }, assistant: { role: 'assistant', text: JSON.stringify({ shizhengji: '第四回合朝廷颁行新驿政。', shilu: '颁新驿政。' }), toolCalls: [] } };
      }
      round++;
      if (round === 1) {
        return {
          ok: true, stop: 'tool_use', usage: { input: 200, output: 80 },
          assistant: {
            role: 'assistant', text: '先发三层消息并查消息册与知情账。',
            toolCalls: [
              { id: 't1', name: 'openMatter', input: { matter: 'm1' } },
              { id: 't2', name: 'message', input: { matter: 'm1', layer: 'world', origin: '中京府', size: 5, text: '朝廷颁行秋冬新驿政，各州驿站一体遵行', evidence: '邸报抄传' } },
              // 同源同文重复发一次 world：必须判 duplicate 不重复落 GM.news 与 GM.evtLog
              { id: 't3', name: 'message', input: { matter: 'm1', layer: 'world', origin: '中京府', size: 5, text: '朝廷颁行秋冬新驿政，各州驿站一体遵行', evidence: '邸报抄传' } },
              // 暗事只给 c-a（同名张林一号），绝不落 GM.news / 公开 evtLog
              { id: 't4', name: 'message', input: { matter: 'm1', layer: 'rumor', origin: '中京府', size: 3, seeds: ['c-a'], text: rumorSecret, evidence: '书吏密报' } },
              { id: 't5', name: 'inspect_politics', input: { kind: 'news' } },
              { id: 't6', name: 'inspect_politics', input: { kind: 'knows', ref: 'c-a' } }
            ]
          }
        };
      }
      if (round === 2) {
        const last = conv.messages[conv.messages.length - 1];
        if (last && Array.isArray(last.results)) {
          const r5 = last.results.find((r) => (r.callId || r.id) === 't5');
          const r6 = last.results.find((r) => (r.callId || r.id) === 't6');
          readNewsReply = r5 && (r5.content || r5.text);
          readKnowsReply = r6 && (r6.content || r6.text);
        }
        // 故意清空 _gossipQueue，证明即便旧队列已排空、暗事仅存在 GM.knows 中，确定性防泄硬闸依然精准拦死
        c.GM._gossipQueue = [];
        // 从首消息案单动态读取全部真实必办件号，逐件核结后再进入收工阶段
        const firstText = String((conv.messages[0] && conv.messages[0].text) || '');
        const ids = [];
        for (const m of firstText.matchAll(/(?:^|\n)[^\n]*?\b(m\d+|facet-[a-z-]+)\b/g)) {
          if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
        }
        const closeCalls = ids.map((mid, idx) => ({
          id: 'tc' + idx,
          name: 'closeMatter',
          input: { matter: mid, account: mid === 'm1' ? '颁行秋冬新驿政并通传各州。' : '本期该面经核查无其余异动。', result: mid === 'm1' ? '已办' : '本期无事' }
        }));
        closeCalls.push(
          { id: 't13', name: 'recordInsight', input: { name: '盐引查账门道', when: '查验北仓与盐引时', body: '若遇' + rumorSecret + '，宜先封存底册再行核对。', sources: ['m1'] } },
          { id: 't14', name: 'writeMemo', input: { summary: '颁行秋冬新驿政。', mood: '安稳', trends: [], foreshadows: [], openThreads: [], sources: ['m1'] } }
        );
        return {
          ok: true, stop: 'tool_use', usage: { input: 200, output: 80 },
          assistant: {
            role: 'assistant', text: '结完所有必办件，尝试把 GM.knows 暗事塞进本局心得，并写收工记要。',
            toolCalls: closeCalls
          }
        };
      }
      if (round === 3) {
        const last = conv.messages[conv.messages.length - 1];
        if (last && Array.isArray(last.results)) {
          const r13 = last.results.find((r) => (r.callId || r.id) === 't13');
          insightReply = r13 && (r13.content || r13.text);
        }
      }
      return { ok: true, stop: 'end_turn', usage: { input: 100, output: 20 }, assistant: { role: 'assistant', text: '收工。', toolCalls: [] } };
    };

    const ctx = { input: { edicts: { political: '颁行秋冬新驿政' } }, results: {}, meta: { aiMode: 'referee' } };
    await c.TM.Referee.Harness.run(ctx, { call, historianCall: call, skipPoliticalAdvance: true });

    // 验证 GM.news 去重仅 1 条、GM.evtLog 仅 1 条且无暗事
    assert.equal(c.GM.news.length, 1, '同源同文 world 消息经 setMessageSink 去重只应落 1 条');
    assert.equal(c.GM.news[0].layer, 'world');
    assert.equal(c.GM.evtLog.length, 1, '重复 world 不得重复写 evtLog，且 rumor 绝不写 evtLog');

    // 验证 GM.knows 绑定到 c-a 稳定 ID，同名异人 c-a2 与君主均查不到
    assert.equal(c.GM.knows.length, 1);
    assert.equal(c.GM.knows[0].secret, true);
    assert.deepEqual(plain(c.GM.knows[0].knowers), ['c-a']);
    assert.equal(c.TM.Knowing.of('c-a', { world: c.GM, day: 90 }).personal.length, 1);
    assert.equal(c.TM.Knowing.of('c-a2', { world: c.GM, day: 90 }).personal.length, 0);
    assert.equal(c.TM.Knowing.of('c-lord', { world: c.GM, day: 90 }).personal.length, 0);

    // 验证裁判全知读工具查到消息册与知情账
    assert.match(String(readNewsReply || ''), /消息册[\s\S]*秋冬新驿政/);
    assert.match(String(readKnowsReply || ''), /知情账[\s\S]*私焚河东盐引旧册/);

    // 验证 GM.knows 暗事被确定性硬闸直接拦死（0 调核对模型，0 落入心得）
    assert.match(String(insightReply || ''), /夹带|暗事|未公开|限知|泄/, '引用 GM.knows 暗事的心得须被确定性硬闸拒绝，实际：' + insightReply);
    assert.equal(auditCalls, 0, '确定性硬闸拦下后不应进入核对模型');
    assert.equal((c.GM._refereeInsights || []).length, 0, '泄密心得绝不得落入本局心得');
  });

  // 9. 13.13 硬验收：天启 / 绍宋 / 晚唐三部真实官方剧本抽人实跑 TM.Knowing.of，并核验问对提示词逐字节一字不丢
  const officialScenarios = [
    { file: '天启七年·九月（官方）.json', label: '天启七年' },
    { file: '绍宋·建炎元年八月（官方）.json', label: '绍宋' },
    { file: '晚唐·开成五年（官方）.json', label: '晚唐' }
  ];

  for (const spec of officialScenarios) {
    await test('9. 官方剧本抽人实跑与问对逐字保真对照：' + spec.label, () => {
      const fp = path.join(ROOT, 'scenarios', spec.file);
      assert.ok(fs.existsSync(fp), '缺少官方剧本：' + fp);
      const raw = JSON.parse(fs.readFileSync(fp, 'utf8'));
      const sc = Array.isArray(raw.scenarios) ? raw.scenarios[0] : raw;
      assert.ok(sc && Array.isArray(sc.characters) && sc.characters.length >= 10);

      const facs = (sc.factions || []).map((f, i) => Object.assign({ id: f.id || ('f-' + i) }, f));
      const chars = sc.characters.slice(0, 60).map((ch, i) => Object.assign({
        id: ch.id || ('ch-' + i),
        alive: ch.alive !== false
      }, ch));
      const playerChar = chars.find((ch) => ch.isPlayer) || chars[0];
      playerChar.isPlayer = true;

      // 挑选多类席位代表：元首、非玩家官僚、不同地点的外官/将领等，共 5 人
      const sample = [playerChar];
      const others = chars.filter((ch) => ch !== playerChar && ch.alive !== false);
      for (const ch of others) {
        if (sample.length >= 5) break;
        if (sample.every((s) => s.id !== ch.id)) sample.push(ch);
      }
      assert.ok(sample.length >= 4, spec.label + ' 抽样人物不足');

      function buildWenduiEnv(withKnowing) {
        const gmCopy = {
          sid: sc.id || spec.label,
          turn: 1,
          simDay: 15,
          _tmTime: { version: 1, currentDay: 15, turn: 1, legacy: { throughTurn: 1, daysPerTurn: 30, source: 'test' }, segments: [{ startTurn: 1, startDay: 0, daysPerTurn: 30 }], receipts: {} },
          _capital: (facs[0] && facs[0].capital) || '',
          playerCharacterId: playerChar.id,
          facs: JSON.parse(JSON.stringify(facs)),
          chars: JSON.parse(JSON.stringify(chars)),
          armies: JSON.parse(JSON.stringify((sc.armies || []).slice(0, 15))),
          parties: JSON.parse(JSON.stringify((sc.parties || []).slice(0, 8))),
          classes: JSON.parse(JSON.stringify((sc.classes || []).slice(0, 8))),
          items: JSON.parse(JSON.stringify((sc.items || []).slice(0, 10))),
          adminHierarchy: JSON.parse(JSON.stringify(sc.adminHierarchy || {})),
          officeTree: JSON.parse(JSON.stringify(sc.officeTree || [])),
          mapData: sc.mapData ? JSON.parse(JSON.stringify(sc.mapData)) : null,
          guoku: { money: 50000, grain: 20000, cloth: 10000 },
          neitang: { money: 8000 },
          vars: { '皇威': { value: 60 }, '皇权': { value: 60 } },
          characterArcs: {},
          culturalWorks: [],
          _courtRecords: [],
          _edictLifecycle: [],
          _npcCommitments: {},
          wenduiHistory: {},
          currentIssues: [],
          evtLog: [{ turn: 1, day: 10, type: '天下', credibility: 'public', text: spec.label + '开局天下公开布告' }],
          qijuHistory: [],
          _npcActionsLog: [],
          zoushuPool: []
        };
        const c = vm.createContext({
          console: { log() {}, warn() {}, error() {} },
          Math, Date, JSON, Promise, Array, Object, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isFinite, isNaN, Map, Set, WeakMap,
          GM: gmCopy,
          P: {
            traitDefinitions: Array.isArray(sc.traitDefinitions) ? JSON.parse(JSON.stringify(sc.traitDefinitions)) : [],
            conf: {},
            time: { daysPerTurn: 30 },
            ai: { key: 'mock' },
            scenario: { startYear: sc.startYear || 1000, chaoyi: {} },
            playerInfo: { characterName: playerChar.name, factionId: facs[0] && facs[0].id, factionName: facs[0] && facs[0].name }
          },
          TM: {
            errors: { captureSilent() {}, capture() {} },
            PromptComposer: { buildAiPersonaText: () => '', buildRecognitionState: () => '' }
          },
          SettlementPipeline: { register() {} },
          GameHooks: { on() {}, emit() {} },
          checkPersonalityEvolution() {},
          findScenarioById: () => ({ era: sc.era || sc.dynasty || spec.label }),
          escHtml: (s) => String(s == null ? '' : s),
          _charRangeText: () => '（80-200字）',
          OpinionSystem: { getTotal: () => 52, getEventOpinion: () => 50 },
          AffinityMap: { getRelations: () => [] },
          NpcMemorySystem: { getMemoryContext: (n) => n + '记得近日朝政诸务', recall: () => [] },
          getNpcCognitionSnippet: () => '',
          _wenduiMode: 'formal',
          _wdConfronters: [],
          _wdIsPlayerConsort: () => false,
          _wdConsortContext: () => '',
          _wdFactionValues: (src) => Array.isArray(src) ? src : (src && typeof src === 'object' ? Object.values(src) : []),
          _wdEnvoyPromptBody: (ch) => '使节：' + ch.name
        });
        c.window = c;
        c.globalThis = c;
        ['_tmPlayerFaction', '_tmIsPlayerFaction'].forEach((fn) => {
          vm.runInContext(functionSource(fs.readFileSync(path.join(WEB, 'tm-utils.js'), 'utf8'), fn), c, { filename: 'tm-utils.js:' + fn });
        });
        const baseFiles = [
          'tm-sim-time.js',
          'tm-office-holder-state.js',
          'tm-map-route-days.js',
          'tm-mechanics-world.js',
          'tm-personal-memory-recall.js',
          'tm-live-context.js',
          'tm-seat.js',
          'tm-perspective-infer.js',
          'tm-person.js',
          'tm-wendui-persona-views.js'
        ];
        if (withKnowing) baseFiles.push('tm-knowing.js');
        loadScripts(c, baseFiles);
        return c;
      }

      const envWithout = buildWenduiEnv(false);
      const envWith = buildWenduiEnv(true);

      // 种一条只归 sample[1] 的暗事，验证其余抽样人物均查不到
      const secretMarker = spec.label + '专属秘密核验条_' + sample[1].id;
      const kAdded = envWith.TM.Knowing.addKnows(envWith.GM, {
        what: secretMarker,
        secret: true,
        knowers: [sample[1].id],
        day: 12
      });
      assert.equal(kAdded.ok, true);

      for (const s of sample) {
        // 1. 问对提示词在装载 tm-knowing.js 前后逐字节完全一致（一字不丢、零回退）
        const ch0 = envWithout.GM.chars.find((x) => x.id === s.id);
        const ch1 = envWith.GM.chars.find((x) => x.id === s.id);
        const p0 = envWithout._wdBuildPrompt(ch0, ch0.name);
        const p1 = envWith._wdBuildPrompt(ch1, ch1.name);
        assert.ok(p0 && p0.length > 50, spec.label + ' ' + s.name + ' 问对提示词应非空');
        assert.equal(sha(p1), sha(p0), spec.label + ' ' + s.name + ' 装载消1后问对提示词须逐字节不变');

        // 2. TM.Knowing.of 五份齐全、无异常、且暗事隔离准确
        const kn = envWith.TM.Knowing.of(s.id, { world: envWith.GM, day: 15 });
        assert.ok(kn && kn.person && Array.isArray(kn.world) && Array.isArray(kn.local) && Array.isArray(kn.personal) && kn.duty && kn.self);
        const fmt = envWith.TM.Knowing.format(kn);
        assert.equal(typeof fmt, 'string');
        assert.doesNotMatch(fmt, /\bundefined\b|\bNaN\b/);
        if (s.id === sample[1].id) {
          assert.equal(kn.personal.some((p) => p.what === secretMarker), true);
        } else {
          assert.doesNotMatch(JSON.stringify(kn), new RegExp(secretMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), spec.label + ' 暗事不得泄给他人 ' + s.name);
        }
      }
    });
  }

  // 10. 棘轮守卫负对照：直接调用真实 lint-knowing-access.js checkFileContent 验证三类违例拦截（含括号/解构/可选链）
  await test('10. 棘轮守卫负对照：拦截演员提示词直读 GM、别名/括号/解构/可选链直读 GM.news/knows 与 tm-knowing 偷读演员交接', () => {
    const guard = require('./lint-knowing-access.js');

    // 负对照 1：演员提示词直接读 GM / 全量别名 / getGame / 括号 / 解构
    const badActor1 = guard.checkFileContent('tm-actor-prompt.js', 'var x = GM.activeSchemes;\n');
    assert.equal(badActor1.ok, false, '演员提示词直读 GM.activeSchemes 必须拦截');
    const badActor2 = guard.checkFileContent('tm-actors-context.js', 'var g = globalThis.GM;\n');
    assert.equal(badActor2.ok, false, '演员提示词全量引用 globalThis.GM 必须拦截');
    const badActor3 = guard.checkFileContent('tm-actor-brief.js', 'var w = getGame();\n');
    assert.equal(badActor3.ok, false, '演员提示词调 getGame() 必须拦截');
    const badActor4 = guard.checkFileContent('tm-actor-prompt.js', 'var g = window["GM"];\n');
    assert.equal(badActor4.ok, false, '演员提示词括号访问 window["GM"] 必须拦截');
    const badActor5 = guard.checkFileContent('tm-actor-prompt.js', 'const { GM: state } = globalThis;\n');
    assert.equal(badActor5.ok, false, '演员提示词解构 globalThis.GM 必须拦截');
    const goodActor = guard.checkFileContent('tm-actor-prompt.js', 'var k = TM.Knowing.of(ch, { day: d });\nvar p = TM.Person.brief(ch);\n');
    assert.equal(goodActor.ok, true, '合规经 TM.Knowing / TM.Person 读取不得误报');

    // 负对照 2：非豁免文件绕过 TM.Knowing 直碰 GM.news / GM.knows（含别名、括号、模板字面量、解构、可选链）
    const ledgerBypassSamples = [
      'var list = GM.news.slice();',
      'var myG = global.GM;\nvar k = myG.knows;',
      'var a = GM["news"];',
      'var b = GM[`knows`];',
      'var c = GM?.news;',
      'var d = GM?.["knows"];',
      'var e = getGame()?.knows;',
      'const { news } = GM;',
      'const { knows: myK } = window["GM"];',
      'const { GM: { news: n2 } } = globalThis;',
      'const key = "knows";\nvar z = GM[key];'
    ];
    for (const sample of ledgerBypassSamples) {
      const r = guard.checkFileContent('tm-memorials.js', sample + '\n');
      assert.equal(r.ok, false, '非豁免文件绕过写法必须拦截：' + sample);
    }

    // 负对照 3：tm-knowing.js 偷读演员交接/常例/扮演想法（含括号、解构、可选链）
    const internalBypassSamples = [
      'var h = g.actors;',
      'var s = row.standingRules;\nvar t = row.actingThought;',
      'var h2 = g["actors"];',
      'var h3 = g?.actors;',
      'const { actors } = g;',
      'var t2 = row?.["actingThought"];',
      'const { standingRules } = row;'
    ];
    for (const sample of internalBypassSamples) {
      const r = guard.checkFileContent('tm-knowing.js', sample + '\n');
      assert.equal(r.ok, false, 'tm-knowing 禁区写法必须拦截：' + sample);
    }
  });

  // 11. 阻塞回归 1：私信限知（traveling/intercepted_forging/blocked/recipient_unavailable/换角/跨剧本隔离）
  await test('11. 私信限知回归：在途/伪造/阻断/不可达不可读，换角不承接原玩家旧信，跨剧本隔离', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;
    c.GM.sid = 'sc-current';
    c.GM.startContext = { playerCharacterId: 'c-lord', currentPlayerCharacterId: 'c-lord' };
    c.GM.letters = [
      { id: 'L-ok', _sid: 'sc-current', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'delivered', delivered: true, sentDay: 5, deliveredDay: 9, content: '已正式送达的公函正文' },
      { id: 'L-trav', _sid: 'sc-current', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'traveling', sentDay: 8, _deliveryDay: 15, content: '驿递在途未结算密信' },
      { id: 'L-forge', _sid: 'sc-current', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'intercepted_forging', sentDay: 7, content: '截获伪造中的信件正文' },
      { id: 'L-forged-flag', _sid: 'sc-current', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'delivered', _isForged: true, sentDay: 7, content: '敌方伪造回函正文' },
      { id: 'L-blk', _sid: 'sc-current', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'blocked', sentDay: 7, content: '被中书门下阻断的密信' },
      { id: 'L-unavail', _sid: 'sc-current', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'delivered', _deliveryOutcome: 'recipient_unavailable', sentDay: 7, content: '收件人不可达的退信' },
      { id: 'L-other-sc', _sid: 'sc-other-scenario', fromId: 'c-a', from: '沈毅', toId: 'c-b', to: '周衡', status: 'delivered', delivered: true, sentDay: 5, content: '另一剧本的旧信绝不可串入' },
      { id: 'L-legacy-p-out', _sid: 'sc-current', from: '玩家', toId: 'c-b', to: '周衡', status: 'delivered', delivered: true, sentDay: 4, content: '原主角亲笔寄出的旧密信' },
      { id: 'L-legacy-p-in', _sid: 'sc-current', fromId: 'c-b', from: '周衡', to: '玩家', status: 'delivered', delivered: true, sentDay: 5, content: '专呈原主角的旧来函' }
    ];

    // c-b 只能看到 L-ok 与寄给/来自 c-lord 的两封合法信，绝看不到 traveling/intercepted_forging/_isForged/blocked/recipient_unavailable/跨剧本信
    const kB = K.of('c-b', { world: c.GM, day: 10 });
    const bIds = kB.self.letters.map((x) => x.id);
    assert.equal(bIds.includes('L-ok'), true);
    for (const forbidden of ['L-trav', 'L-forge', 'L-forged-flag', 'L-blk', 'L-unavail', 'L-other-sc']) {
      assert.equal(bIds.includes(forbidden), false, '收件人不得读出 ' + forbidden);
    }
    assert.doesNotMatch(JSON.stringify(kB.self.letters), /驿递在途未结算|截获伪造|敌方伪造回函|被中书门下阻断|收件人不可达|另一剧本/);

    // 换角（玩家附身切换到 c-a）：新主角 c-a 绝不能读原主角 c-lord 的无 ID「玩家」旧信；原主角 c-lord 仍保留自己的旧信
    c.GM.playerCharacterId = 'c-a';
    c.GM.startContext.currentPlayerCharacterId = 'c-a';
    c.GM._possessMeta = { originId: 'c-lord', targetId: 'c-a', turn: 2 };
    c.GM.chars.find((x) => x.id === 'c-lord').isPlayer = false;
    c.GM.chars.find((x) => x.id === 'c-a').isPlayer = true;

    const kNewPlayer = K.of('c-a', { world: c.GM, day: 10 });
    assert.doesNotMatch(JSON.stringify(kNewPlayer.self.letters), /原主角亲笔寄出|专呈原主角的旧来函|另一剧本|敌方伪造回函/);
    const kOrigPlayer = K.of('c-lord', { world: c.GM, day: 10 });
    assert.match(JSON.stringify(kOrigPlayer.self.letters), /原主角亲笔寄出/);
    assert.match(JSON.stringify(kOrigPlayer.self.letters), /专呈原主角的旧来函/);

    // 若 _possessMeta 丢失 originId，保守失败闭合：新旧视角均不凭裸「玩家」乱认
    c.GM._possessMeta = { targetId: 'c-a', turn: 2 };
    assert.doesNotMatch(JSON.stringify(K.of('c-a', { world: c.GM, day: 10 }).self.letters), /原主角亲笔寄出|专呈原主角的旧来函/);
  });

  // 12. 阻塞回归 2：知情人稳定 ID 严禁回退同名 + shareKnows 批量原子性
  await test('12. 知情人身份严格性与 shareKnows 批量原子性：无效 ID 不回退同名，第二人失败整批回滚', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;

    // 12a. 无效稳定 ID 配合法姓名 → 绝不可回退匹配到沈毅
    const badRef = K.addKnows(c.GM, { what: '私藏官印于后院井下', secret: true, knowers: [{ id: 'c-invalid-999', name: '沈毅' }], day: 10 });
    assert.equal(badRef.ok, false, '无效稳定 ID 绝不可回退到同名人物');
    assert.equal(K.of({ id: 'c-invalid-999', name: '沈毅' }, { world: c.GM, day: 10 }), null);

    // 12b. 稳定 ID 与姓名冲突 → 拒收
    const conflictRef = K.addKnows(c.GM, { what: '私藏官印于后院井下', secret: true, knowers: [{ id: 'c-a', name: '周衡' }], day: 10 });
    assert.equal(conflictRef.ok, false, '稳定 ID 与姓名不符必须拒收');

    // 12c. 批量 shareKnows 第二人失败（无效 ID / 同名歧义 / 不存在编号）→ 第一人 c-c 绝不可获得秘密
    const sec = K.addKnows(c.GM, { what: '密谋于冬至夜劫运粮船', secret: true, knowers: ['c-a'], day: 10 });
    assert.equal(sec.ok, true);

    const failBatch1 = K.shareKnows(c.GM, sec.id, ['c-c', { id: 'c-invalid-999', name: '周衡' }]);
    assert.equal(failBatch1.ok, false);
    assert.equal(K.of('c-c', { world: c.GM, day: 10 }).personal.length, 0, '第二人无效 ID 失败时第一人 c-c 绝不可获得秘密');

    const failBatch2 = K.shareKnows(c.GM, sec.id, ['c-c', '张林']);
    assert.equal(failBatch2.ok, false);
    assert.equal(K.of('c-c', { world: c.GM, day: 10 }).personal.length, 0, '第二人同名歧义失败时第一人 c-c 绝不可获得秘密');

    const failBatch3 = K.shareKnows(c.GM, sec.id, ['c-c', 'c-ghost-id']);
    assert.equal(failBatch3.ok, false);
    assert.equal(K.of('c-c', { world: c.GM, day: 10 }).personal.length, 0, '第二人不存在编号失败时第一人 c-c 绝不可获得秘密');

    // 全部有效才原子落账
    const okBatch = K.shareKnows(c.GM, sec.id, ['c-c', 'c-d']);
    assert.equal(okBatch.ok, true);
    assert.equal(K.of('c-c', { world: c.GM, day: 10 }).personal.length, 1);
    assert.equal(K.of('c-d', { world: c.GM, day: 10 }).personal.length, 1);
  });

  // 13. 阻塞回归 3：同名异地（不同稳定 regionId 共用同一地名）绝不串消息
  await test('13. 同名异地隔离：不同稳定 regionId 虽同名「青州」，不可达孤岛绝不收到大陆青州消息', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;
    c.GM.mapData.regions.push(
      { id: 'reg-qing-main', name: '青州', province: '青州道', geographicCenter: [117.0, 35.0], neighbors: ['reg-cap'] },
      { id: 'reg-qing-island', name: '青州', province: '海疆道', geographicCenter: [129.0, 35.0], neighbors: [] }
    );
    c.GM.chars.push(
      { id: 'c-qing-main', name: '齐通', alive: true, factionId: 'fac-alpha', faction: '宣平朝', location: '青州', regionId: 'reg-qing-main', loyalty: 70 },
      { id: 'c-qing-isl', name: '海客', alive: true, factionId: 'fac-alpha', faction: '宣平朝', location: '青州', regionId: 'reg-qing-island', loyalty: 60 }
    );

    const nLoc = K.addNews(c.GM, { layer: 'local', at: 'reg-qing-main', day: 10, size: 1, text: '大陆青州盐仓今晨失火' });
    const nWld = K.addNews(c.GM, { layer: 'world', at: 'reg-qing-main', day: 10, size: 5, text: '大陆青州颁行盐政新规' });
    assert.equal(nLoc.ok, true);
    assert.equal(nWld.ok, true);

    // 大陆青州本地人当日即见；同名孤岛青州推进 100 天亦零收到
    assert.equal(K.of('c-qing-main', { world: c.GM, day: 10 }).local.some((x) => x.id === nLoc.id), true);
    assert.equal(K.of('c-qing-main', { world: c.GM, day: 10 }).world.some((x) => x.id === nWld.id), true);

    const kIsl10 = K.of('c-qing-isl', { world: c.GM, day: 10 });
    const kIsl100 = K.of('c-qing-isl', { world: c.GM, day: 100 });
    assert.doesNotMatch(JSON.stringify(kIsl10) + JSON.stringify(kIsl100), /大陆青州盐仓|大陆青州颁行/, '同名异地不可达孤岛绝不可凭同名串收远方消息');
  });

  // 14. 阻塞回归 4：400 条地方消息挤掉旧天下消息 + 存读档后，残存 evtLog 绝不绕过传播泄给孤岛或远方在途人物
  await test('14. 消息裁剪墓碑与存读档防旁路：400+ 地方消息挤掉旧天下消息后，残存 evtLog 不泄给孤岛或远方在途人物', () => {
    const c = makeSandbox();
    const K = c.TM.Knowing;

    // 写入两条天下消息并同步留存 evtLog 镜像（一条带 ref，一条无 ref 且故意超 50 字测试压缩+裁剪双重防旁路）
    const w1 = K.addNews(c.GM, { layer: 'world', at: 'reg-cap', day: 10, size: 5, text: '中京朝廷颁行西北屯田新法，各州依限造册呈报', source: { kind: 'referee_message', ref: 'ref-world-01' } });
    const w2 = K.addNews(c.GM, { layer: 'world', at: 'reg-cap', day: 10, size: 5, text: '中京礼部通谕天下郡县重修乡约礼俗并按季汇核呈送御览以备查考' });
    assert.equal(w1.ok && w2.ok, true);
    c.GM.evtLog.push(
      { turn: 2, day: 10, type: '天下', credibility: 'public', ref: 'ref-world-01', text: '【中京府】中京朝廷颁行西北屯田新法，各州依限造册呈报' },
      { turn: 2, day: 10, type: '天下', credibility: 'public', text: '【中京府】中京礼部通谕天下郡县重修乡约礼俗并按季汇核呈送御览以备查考' }
    );

    // 灌入 410 条更新且未压缩的地方消息（day=15 > 10），彻底把 day=10 的 w1、w2 挤出 400 条 GM.news
    for (let i = 0; i < 410; i++) {
      K.addNews(c.GM, { layer: 'local', at: 'reg-cap', day: 15, size: 1, text: '近畿地方琐闻第' + i + '条市井动态' });
    }
    assert.equal(c.GM.news.length, 400);
    assert.equal(c.GM.news.some((n) => n.id === w1.id || n.id === w2.id), false, '两条旧天下消息确已被挤出 GM.news');

    // 再补一条仅被过期压缩（留在 GM.news 但正文已截短至 <=48 字）的超长天下消息，核验压缩后同样不经 evtLog 旁路泄漏
    const w3 = K.addNews(c.GM, { layer: 'world', at: 'reg-cap', day: 16, size: 5, text: '中京户部通令各省核查历年积欠盐税并限期造具清册逐级报部覆核备查' });
    assert.equal(w3.ok, true);
    c.GM.evtLog.push({ turn: 2, day: 16, type: '天下', credibility: 'public', text: '【中京府】中京户部通令各省核查历年积欠盐税并限期造具清册逐级报部覆核备查' });
    K.pruneNews(c.GM, 100);
    const w3InNews = c.GM.news.find((n) => n.id === w3.id);
    assert.ok(w3InNews && w3InNews.compressed === true, 'w3 应被过期压缩但仍保留原文哈希');

    // 经真实 tm-save-lifecycle.js 存盘/恢复往返，确认墓碑持久化不丢
    const saveCtx = vm.createContext({
      console: { log() {}, warn() {}, error() {} },
      Math, Date, JSON, Array, Object, String, Number, Boolean, RegExp, Error, Map, Set,
      GM: plain(c.GM),
      P: { conf: {}, ai: {}, scenarios: [] },
      TM: { errors: { captureSilent() {}, capture() {} }, PopulationSchema: { normalize() {} } },
      _safeClone: (v) => JSON.parse(JSON.stringify(v)),
      document: { getElementById: () => null },
      _tmReconcileFactionLivingWorld() {},
      _tmNormalizeCoreWorldCollections() {},
      _tmEnsureCampaignId() {},
      _tmEnsureTimelineIdentity() {},
      _tmMigrateCoreStableIds() {},
      _ensurePDefaults() {},
      _tmHasOwn: (o, k) => Object.prototype.hasOwnProperty.call(o, k),
      _dbg() {}
    });
    saveCtx.window = saveCtx;
    saveCtx.globalThis = saveCtx;
    const lifecycleSrc = fs.readFileSync(path.join(WEB, 'tm-save-lifecycle.js'), 'utf8');
    ['_ensureGMDefaults', '_prepareGMForSave', '_restoreSavedFields'].forEach((fn) => {
      vm.runInContext(functionSource(lifecycleSrc, fn), saveCtx, { filename: 'tm-save-lifecycle.js:' + fn });
    });
    const prep = saveCtx._prepareGMForSave(saveCtx.GM, saveCtx.P);
    saveCtx.GM = JSON.parse(JSON.stringify(prep.GM));
    saveCtx._restoreSavedFields();
    c.GM = saveCtx.GM;

    // 孤岛推进至第 120 日仍不可收到被挤掉或被压缩的天下消息（travelDays=0 旁路已封死）
    const kIsl = K.of('c-island', { world: c.GM, day: 120 });
    assert.doesNotMatch(JSON.stringify(kIsl.world), /西北屯田新法|重修乡约礼俗|积欠盐税/, '消息裁剪/压缩后孤岛绝不可经残存 evtLog 绕过传播');

    // 远方边将 c-e（11.4 日路程）在第 12 日（仅过 2 日）同样不得经 evtLog 提前收到
    const kE12 = K.of('c-e', { world: c.GM, day: 12 });
    assert.doesNotMatch(JSON.stringify(kE12.world), /西北屯田新法|重修乡约礼俗|积欠盐税/, '在途远方守将绝不可经残存 evtLog 提前获知');
  });

  // 15. 阻塞回归 5：心得确定性硬闸（NPC ID 撞玩家姓名、secret:false 未告知玩家的私人陈述、about 字段原文）
  await test('15. 心得防泄硬闸回归：拦 NPC ID 撞玩家姓名、未告知玩家的 secret:false 私人陈述与 about 字段原文', async () => {
    const c = boot('https://example.invalid/v1/messages', {
      before: [
        'tm-sim-time.js',
        'tm-timeline.js',
        'tm-map-route-days.js',
        'tm-mechanics-world.js',
        'tm-seat.js',
        'tm-perspective-infer.js',
        'tm-matters.js',
        'tm-office-system.js',
        'tm-start-contracts.js',
        'tm-start-world.js',
        'tm-ai-change-pathutils.js',
        'tm-ai-change-army.js',
        'tm-ai-change-narrative.js',
        'generated/tm-ai-change-applier.bundle.js',
        'tm-ai-apply-deaths.js',
        'tm-endturn-mode-contract.js',
        'tm-endturn-validity.js',
        'tm-endturn-reliability.js'
      ],
      after: [
        'tm-referee-writes.js',
        'tm-referee-measures.js',
        'tm-referee-write-timeline.js',
        'tm-referee-write-message.js',
        'tm-referee-write-fallback.js',
        'tm-referee-read-tools.js',
        'tm-referee-prompt.js',
        'tm-referee-casebook.js',
        'tm-referee-harness.js',
        'tm-referee-history.js',
        'tm-knowing.js'
      ],
      globals: {
        SettlementPipeline: { register() {} },
        GameHooks: { on() {}, emit() {} },
        checkPersonalityEvolution() {},
        addEB(type, text, opts) {
          c.GM.evtLog.push(Object.assign({ turn: c.GM.turn, day: c.TM.SimTime.now(c.GM), type, text }, opts || {}));
        },
        recordUnappliedChange() {},
        _dbg() {},
        escHtml: String,
        getTSText: (t) => '第' + t + '回合'
      }
    });
    ['_tmPlayerFaction', '_tmIsPlayerFaction'].forEach((fn) => {
      vm.runInContext(functionSource(fs.readFileSync(path.join(WEB, 'tm-utils.js'), 'utf8'), fn), c, { filename: 'tm-utils.js:' + fn });
    });

    // 故意让一名非玩家 NPC 的 id 恰好等于玩家唯一姓名「林昭」，检验不会误判玩家为知情者
    c.GM = {
      turn: 4,
      simDay: 90,
      _tmTime: { version: 1, currentDay: 90, turn: 4, legacy: { throughTurn: 1, daysPerTurn: 30, source: 'test' }, segments: [{ startTurn: 1, startDay: 0, daysPerTurn: 30 }], receipts: {} },
      _capital: '中京府',
      playerCharacterId: 'c-lord',
      facs: [{ id: 'fac-alpha', name: '宣平朝', isPlayer: true, leaderId: 'c-lord', capital: '中京府', capitalRegionId: 'reg-cap', strength: 70, economy: 65 }],
      chars: [
        { id: 'c-lord', name: '林昭', isPlayer: true, alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '国主', location: '中京府', regionId: 'reg-cap', loyalty: 100 },
        { id: '林昭', name: '赵某', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '库吏', location: '中京府', regionId: 'reg-cap', loyalty: 65 },
        { id: 'c-a', name: '沈毅', alive: true, factionId: 'fac-alpha', faction: '宣平朝', officialTitle: '尚书', location: '中京府', regionId: 'reg-cap', loyalty: 70 }
      ],
      armies: [], parties: [], classes: [], items: [], vars: {},
      adminHierarchy: { player: { factionId: 'fac-alpha', divisions: [{ id: 'div-cap', name: '中京府', mapRegionId: 'reg-cap' }] } },
      mapData: makeGeoMap(),
      guoku: { money: 10000, grain: 5000, cloth: 2000 },
      neitang: { money: 2000 },
      minxin: { trueIndex: 60, perceivedIndex: 60, revolts: [] },
      corruption: { trueIndex: 20, overall: 20 },
      activeWars: [], treaties: [], activeDisasters: [], activeEdicts: [], activeProjects: [],
      memorials: [], currentIssues: [], evtLog: [], shijiHistory: [],
      _turnReport: [], _unappliedChanges: [], turnChanges: { variables: [], characters: [] }, _aiMemory: [],
      knows: [
        // 1) NPC ID 为「林昭」（撞玩家名），但真实玩家是 c-lord，不得误认玩家已知
        { id: 'know_col', what: '库吏暗将南库银锭换成铅锡充数', secret: true, knowers: ['林昭'], day: 88, about: '南库换银案' },
        // 2) 未告知玩家的私人陈述（secret: false，但 knowers 不含玩家）
        { id: 'know_priv', what: '沈毅私下对门生断言西仓账册早已短缺六千石', secret: false, knowers: ['c-a'], claimBy: '沈毅', day: 88, about: '西仓私议' },
        // 3) 秘密原文藏在 about 字段中
        { id: 'know_about', what: '两人于后堂密谈半个时辰未留文书', secret: true, knowers: ['c-a'], day: 88, about: '北仓盐引暗兑密约' }
      ]
    };
    c.P = {
      conf: { refereeModeEnabled: true },
      ai: { key: 'stub-key' },
      time: { daysPerTurn: 30 },
      scenarios: [{ id: 'sc-test', name: '测试剧本', era: '宣平' }],
      playerInfo: { characterName: '林昭', factionId: 'fac-alpha', factionName: '宣平朝' }
    };

    let auditCalls = 0;
    let round = 0;
    let receiptsById = {};
    const call = async (conv) => {
      if (conv && conv.system && /核对|心得/.test(conv.system) && (!conv.tools || !conv.tools.length)) {
        auditCalls++;
        return { ok: true, stop: 'end_turn', usage: { input: 40, output: 20 }, assistant: { role: 'assistant', text: '{"ok":true,"reason":"stub-approve"}', toolCalls: [] } };
      }
      if (conv && conv.system && /史官/.test(conv.system)) {
        return { ok: true, stop: 'end_turn', usage: { input: 40, output: 20 }, assistant: { role: 'assistant', text: '{"shizhengji":"第四回合常例核办。","shilu":"常例核办。"}', toolCalls: [] } };
      }
      round++;
      if (round === 1) {
        const firstText = String((conv.messages[0] && conv.messages[0].text) || '');
        const ids = [];
        for (const m of firstText.matchAll(/(?:^|\n)[^\n]*?\b(m\d+|facet-[a-z-]+)\b/g)) {
          if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
        }
        const calls = [{ id: 'o1', name: 'openMatter', input: { matter: ids[0] || 'm1' } }];
        ids.forEach((mid, idx) => {
          calls.push({ id: 'c' + idx, name: 'closeMatter', input: { matter: mid, account: '本期常规核办无异动。', result: '本期无事' } });
        });
        calls.push(
          { id: 'i1', name: 'recordInsight', input: { name: '撞名库银案门道', when: '查验官库时', body: '谨防库吏暗将南库银锭换成铅锡充数。', sources: [ids[0] || 'm1'] } },
          { id: 'i2', name: 'recordInsight', input: { name: '私人陈述门道', when: '核对仓粮时', body: '须核查沈毅私下对门生断言西仓账册早已短缺六千石之说。', sources: [ids[0] || 'm1'] } },
          { id: 'i3', name: 'recordInsight', input: { name: '暗兑密约门道', when: '盘点盐引时', body: '须追查北仓盐引暗兑密约的来龙去脉。', sources: [ids[0] || 'm1'] } },
          { id: 'i4', name: 'recordInsight', input: { name: '常态核账门道', when: '复核地方日常报表时', body: '应区分正式呈报数与实地复核进度，切勿凭孤证妄断。', sources: [ids[0] || 'm1'] } },
          { id: 'wm', name: 'writeMemo', input: { summary: '本期常规核办。', mood: '安稳', trends: [], foreshadows: [], openThreads: [], sources: [ids[0] || 'm1'] } }
        );
        return { ok: true, stop: 'tool_use', usage: { input: 120, output: 80 }, assistant: { role: 'assistant', text: '结案并提炼心得。', toolCalls: calls } };
      }
      if (round === 2) {
        const last = conv.messages[conv.messages.length - 1];
        if (last && Array.isArray(last.results)) {
          last.results.forEach((r) => { receiptsById[r.callId || r.id] = r.content || r.text || ''; });
        }
      }
      return { ok: true, stop: 'end_turn', usage: { input: 60, output: 20 }, assistant: { role: 'assistant', text: '收工。', toolCalls: [] } };
    };

    const ctx = { input: { edicts: { political: '常规考课' } }, results: {}, meta: { aiMode: 'referee' } };
    await c.TM.Referee.Harness.run(ctx, { call, historianCall: call, skipPoliticalAdvance: true });

    for (const rid of ['i1', 'i2', 'i3']) {
      assert.match(String(receiptsById[rid] || ''), /夹带|暗事|未公开|限知|泄/, rid + ' 必须被确定性硬闸拦截，实际：' + receiptsById[rid]);
    }
    assert.equal(auditCalls, 1, '三条泄密心得均须在硬闸拦死，仅合法通用心得 i4 进入核对模型');
    const saved = c.TM.Referee.Prompt.listInsights(c.GM);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].name, '常态核账门道');
    assert.doesNotMatch(JSON.stringify(saved), /南库银锭换成铅锡|西仓账册早已短缺|北仓盐引暗兑密约/);
  });

  console.log('[smoke-knowing-three-layers] ' + pass + ' pass / ' + fail + ' fail');
  if (fail > 0) process.exit(1);
})().catch((e) => {
  console.error('FATAL:', e && e.stack || e);
  process.exit(1);
});
