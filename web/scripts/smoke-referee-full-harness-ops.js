#!/usr/bin/env node
// scripts/smoke-referee-full-harness-ops.js — 裁判完整 Harness 能力与权限端到端回归
//
// 实跑真实运行模块（TM.Referee.WorldOps、ReadTools、Writes、Fallback、Casebook、Harness、Delegate、
// SaveLifecycle 持久化/恢复与旧版 applyAITurnChanges 负对照），零源码切片假断言。
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { boot, model, stub, plain, noViolations } = require('./lib-referee-stub');
const { functionSource } = require('./lib-perf-round1');

const WEB = path.resolve(__dirname, '..');
const BEFORE = [
  'tm-sim-time.js',
  'tm-timeline.js',
  'tm-mechanics-world.js',
  'tm-matters.js',
  'tm-office-system.js',
  'tm-start-contracts.js',
  'tm-start-world.js',
  'tm-ai-change-pathutils.js',
  'tm-ai-change-army.js',
  'tm-ai-change-narrative.js',
  'generated/tm-ai-change-applier.bundle.js',
  'tm-ai-apply-deaths.js',
  'tm-endturn-agent-read-tools.js'
];
const AFTER = [
  'tm-referee-writes.js',
  'tm-referee-write-death.js',
  'tm-referee-measures.js',
  'tm-referee-world-ops.js',
  'tm-referee-write-timeline.js',
  'tm-referee-write-message.js',
  'tm-referee-write-fallback.js',
  'tm-referee-read-tools.js',
  'tm-referee-prompt.js',
  'tm-referee-casebook.js',
  'tm-referee-harness.js'
];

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

function makeWorld() {
  const longText = '甲'.repeat(2500) + '【中段密标·盐场复核】' + '乙'.repeat(2500);
  return {
    turn: 5,
    simDay: 120,
    clock: { day: 120, inferenceSeq: 3 },
    sid: 'custom-harness-world',
    _campaignId: 'camp-harness-ops',
    _timelineId: 'tl-harness-ops',
    playerCharacterId: 'c-lord',
    startContext: { schemaVersion: 'tm-start-context/1', playerFactionId: 'fac-alpha', currentPlayerCharacterId: 'c-lord' },
    chars: [
      { id: 'c-lord', name: '林昭', isPlayer: true, alive: true, factionId: 'fac-alpha', faction: '宣平', officialTitle: '主君', loyalty: 100 },
      { id: 'c-a', name: '沈毅', alive: true, factionId: 'fac-alpha', faction: '宣平', officialTitle: '转运使', loyalty: 72, location: '京师' },
      { id: 'c-lm1', name: '李明', alive: true, factionId: 'fac-alpha', faction: '宣平', officialTitle: '知县', loyalty: 66, location: '西川州' },
      { id: 'c-lm2', name: '李明', alive: true, factionId: 'fac-beta', faction: '北朔', officialTitle: '参将', loyalty: 70, location: '北塞' }
    ],
    facs: [
      { id: 'fac-alpha', name: '宣平', isPlayer: true, leaderId: 'c-lord', strength: 65, economy: 60 },
      { id: 'fac-beta', name: '北朔', leaderId: 'c-lm2', strength: 55, economy: 50 }
    ],
    armies: [
      { id: 'army-1', name: '镇北军', factionId: 'fac-alpha', faction: '宣平', commanderId: 'c-a', soldiers: 10000, morale: 75, training: 70, supply: 80, loyalty: 78 }
    ],
    parties: [{ id: 'p-1', name: '清流', influence: 42, cohesion: 54 }],
    classes: [{ id: 'cl-1', name: '士绅', influence: 48, satisfaction: 58 }],
    items: [{ id: 'it-1', name: '虎符', owner: '林昭', acquired: true }],
    adminHierarchy: {
      player: {
        factionId: 'fac-alpha',
        divisions: [
          { id: 'div-west', name: '西川州', minxin: 60, customNote: '初置' }
        ]
      }
    },
    mapData: {
      regions: [
        { id: 'reg-west', name: '西川州', polygon: [[0, 0], [1, 1], [2, 2]] }
      ]
    },
    culturalWorks: [
      { id: 'cw-1', title: '农政全书手稿', text: '原稿正本不可篡改', _scenarioPreset: true }
    ],
    vars: {
      '驿站存马': { value: 40, min: 0, max: 200, unit: '匹' }
    },
    customGuildSystem: {
      quota: 12,
      archiveText: longText,
      charters: [
        { id: 'ch-1', port: '泉州港', ships: 4, note: '海贸特许船引一号' }
      ],
      settings: { taxTier: 2, allowNightSail: false }
    },
    _internalRuntimeSecret: '不应在默认 explore/search 暴露的内部运行态',
    apiKey: 'should-never-be-exposed',
    guoku: { money: 3000, grain: 800, cloth: 400 },
    neitang: { money: 900 },
    minxin: { trueIndex: 62, perceivedIndex: 62, revolts: [] },
    corruption: { trueIndex: 22, overall: 22 },
    huangwei: { index: 68 },
    huangquan: { index: 72 },
    eraState: { stability: 65 },
    globalState: { taxPressure: 30 },
    population: { national: { mouths: 480000, households: 96000 }, total: 480000 },
    activeWars: [],
    treaties: [],
    activeEdicts: [],
    memorials: [],
    currentIssues: [],
    evtLog: [],
    _turnReport: [],
    _unappliedChanges: [],
    turnChanges: { variables: [], characters: [] },
    _aiMemory: []
  };
}

function loadEnv(url, world) {
  const c = boot(url || 'http://127.0.0.1:9/v1/messages', {
    before: BEFORE,
    after: AFTER,
    globals: {
      SettlementPipeline: { register() {} },
      GameHooks: { on() {}, emit() {} },
      checkPersonalityEvolution() {},
      addEB(type, text, opts) {
        c.GM.evtLog.push(Object.assign({ turn: c.GM.turn, type, text }, opts || {}));
      },
      recordUnappliedChange(field, row, reason, source) {
        c.GM._unappliedChanges.push({ field, row, reason, source });
      },
      _dbg() {},
      getTSText: (t) => '第' + t + '回合',
      escHtml: String,
      _safeClone: (v) => (v == null ? v : JSON.parse(JSON.stringify(v)))
    }
  });
  ['_tmPlayerFaction', '_tmIsPlayerFaction'].forEach((fn) => {
    vm.runInContext(functionSource(fs.readFileSync(path.join(WEB, 'tm-utils.js'), 'utf8'), fn), c, { filename: 'tm-utils.js:' + fn });
  });
  c.GM = world || makeWorld();
  c.P = Object.assign(c.P || {}, {
    conf: { refereeModeEnabled: true, refereeLedgerCap: 3, refereeInsightCap: 10 },
    playerInfo: { characterName: '林昭', characterId: 'c-lord', factionId: 'fac-alpha', factionName: '宣平' },
    scenarios: [{ id: 'custom-harness-world', name: '自建剧本', era: '某朝' }]
  });
  return c;
}

function makeDirect(c, items) {
  const R = c.TM.Referee;
  const docket = R.Docket.create(items || [{
    id: 'm1',
    originId: 'order:eco',
    originIds: ['order:eco'],
    title: '海贸船引与漕运新政',
    publicTitle: '海贸船引与漕运新政',
    known: true,
    hasHiddenSource: false,
    publicKeys: ['order:eco'],
    publicBases: [{ kind: 'order', ref: 'order:eco', label: '户部条陈' }],
    publicBasis: { kind: 'order', ref: 'order:eco', label: '户部条陈' }
  }]);
  docket.activate(docket.items()[0].id);
  const w = R.Writes.create();
  const r = R.ReadTools.create({ book: w.book });
  const tools = r.tools.concat(w.tools);
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  const seen = R.seenBook(() => true);
  let round = 0;
  function nextCtx() {
    round += 1;
    const rid = 'r' + round;
    return { docket, round, receiptId: rid, seen: seen.bind(rid, round) };
  }
  return {
    w,
    r,
    docket,
    call: (name, input) => {
      assert(byName[name], 'missing tool: ' + name);
      return byName[name].handler(input || {}, nextCtx());
    }
  };
}

(async function main() {
  // 1. explore_world (ls) / search_world (full grep) / inspect_path (paged read)
  await test('1. 无白名单世界探索（explore_world）、全量递归检索（search_world）与分页查读（inspect_path）', async () => {
    const c = loadEnv();
    const d = makeDirect(c);

    // 1a. explore_world 发现自定义剧本字段、隐藏 _ 内部键与敏感凭据、折叠几何数据
    const rootLs = await d.call('explore_world', { limit: 100 });
    assert.equal(rootLs.ok, true);
    assert.match(rootLs.text, /customGuildSystem/);
    assert.doesNotMatch(rootLs.text, /_internalRuntimeSecret/);
    assert.doesNotMatch(rootLs.text, /should-never-be-exposed/);
    assert.doesNotMatch(rootLs.text, /apiKey/);

    const withInternal = await d.call('explore_world', { prefix: '_internal', includeInternal: true });
    assert.equal(withInternal.ok, true);
    assert.match(withInternal.text, /_internalRuntimeSecret/);

    const geoLs = await d.call('explore_world', { path: 'mapData.regions[0]' });
    assert.equal(geoLs.ok, true);
    assert.match(geoLs.text, /几何数组已省略/);

    // 1b. search_world(mode='search') 穿透白名单搜到自定义剧本深层数据，支持子树与正则、防 ReDoS、防循环引用
    c.GM.customGuildSystem._cycle = c.GM.customGuildSystem;
    const grepHit = await d.call('search_world', { mode: 'search', query: '海贸特许船引' });
    assert.equal(grepHit.ok, true);
    assert.match(grepHit.text, /customGuildSystem\.charters\[0\]\.note/);
    assert.doesNotMatch(grepHit.text, /should-never-be-exposed/);

    const regexHit = await d.call('search_world', { mode: 'search', path: 'customGuildSystem', query: '泉州.*港|taxTier', regex: true });
    assert.equal(regexHit.ok, true);
    assert.match(regexHit.text, /customGuildSystem\.charters\[0\]\.port/);
    assert.match(regexHit.text, /customGuildSystem\.settings\.taxTier/);

    const redosRej = await d.call('search_world', { mode: 'search', query: '(a+)+b', regex: true });
    assert.equal(redosRej.ok, false);
    assert.match(redosRej.reason, /分组施加量词|回溯超时|嵌套量词/);

    delete c.GM.customGuildSystem._cycle;

    // 1c. inspect_path 支持长字符串分页、对象 keysOnly 与 depth 控制
    const strPage1 = await d.call('inspect_path', { path: 'customGuildSystem.archiveText', offset: 0, limit: 2600 });
    assert.equal(strPage1.ok, true);
    assert.match(strPage1.text, /中段密标·盐场复核/);
    assert.match(strPage1.text, /可传 offset=2600 继续查读/);

    const strPage2 = await d.call('inspect_path', { path: 'customGuildSystem.archiveText', offset: 2600, limit: 2600 });
    assert.equal(strPage2.ok, true);
    assert.match(strPage2.text, /展示 2600～5011/);

    const objKeys = await d.call('inspect_path', { path: 'customGuildSystem', keysOnly: true });
    assert.equal(objKeys.ok, true);
    assert.match(objKeys.text, /charters: array\(1\)/);

    const secretRead = await d.call('inspect_path', { path: 'apiKey' });
    assert.equal(secretRead.ok, false);
  });

  // 2. 完整结构化 anyPath CRUD（set 新增可选键 / delta / merge / push / remove）+ 变动账 inspect_changes
  await test('2. anyPath 完整 CRUD（新增可选属性/深合并/数组追加/索引与唯一条件删除）与 inspect_changes diff', async () => {
    const c = loadEnv();
    const d = makeDirect(c);

    // 先查对象容器，再在其上新增可选属性 + 嵌套对象 + 深合并 + 数组追加 + 删除
    assert.equal((await d.call('inspect_path', { path: 'chars.c-a' })).ok, true);
    const addField = await d.call('anyPath', {
      path: 'chars.c-a.dialect', op: 'set', value: '吴语', reason: '记录转运使籍贯方言'
    });
    assert.equal(addField.ok, true, addField.reason);
    assert.equal(c.GM.chars.find((x) => x.id === 'c-a').dialect, '吴语');

    const addNested = await d.call('anyPath', {
      path: 'chars.c-a.customProfile', op: 'set',
      value: { specialty: '漕运水利', badges: ['治河能臣'] },
      reason: '补充人物非核心档案结构'
    });
    assert.equal(addNested.ok, true, addNested.reason);
    assert.deepEqual(plain(c.GM.chars.find((x) => x.id === 'c-a').customProfile), { specialty: '漕运水利', badges: ['治河能臣'] });

    // merge 保留既有键并合入新键
    assert.equal((await d.call('inspect_path', { path: 'chars.c-a.customProfile' })).ok, true);
    const merged = await d.call('anyPath', {
      path: 'chars.c-a.customProfile', op: 'merge',
      value: { mentor: '老尚书', rankNote: '考满优等' },
      reason: '补记师承与考评'
    });
    assert.equal(merged.ok, true, merged.reason);
    assert.equal(c.GM.chars.find((x) => x.id === 'c-a').customProfile.specialty, '漕运水利');
    assert.equal(c.GM.chars.find((x) => x.id === 'c-a').customProfile.mentor, '老尚书');

    // push 追加到数组
    assert.equal((await d.call('inspect_path', { path: 'chars.c-a.customProfile.badges' })).ok, true);
    const pushed = await d.call('anyPath', {
      path: 'chars.c-a.customProfile.badges', op: 'push', value: '转运有功', reason: '新增荣誉标签'
    });
    assert.equal(pushed.ok, true, pushed.reason);
    assert.deepEqual(plain(c.GM.chars.find((x) => x.id === 'c-a').customProfile.badges), ['治河能臣', '转运有功']);

    // remove 删对象可选键
    const rmKey = await d.call('anyPath', {
      path: 'chars.c-a.dialect', op: 'remove', reason: '不再需要方言临时标签'
    });
    assert.equal(rmKey.ok, true, rmKey.reason);
    assert.equal('dialect' in c.GM.chars.find((x) => x.id === 'c-a'), false);

    // 自定义剧本数据 delta + push + remove(match) + 歧义 match 拒绝
    assert.equal((await d.call('inspect_path', { path: 'customGuildSystem.quota' })).ok, true);
    assert.equal((await d.call('anyPath', { path: 'customGuildSystem.quota', op: 'delta', delta: 5, reason: '增开五张船引' })).ok, true);
    assert.equal(c.GM.customGuildSystem.quota, 17);

    assert.equal((await d.call('inspect_path', { path: 'customGuildSystem.charters' })).ok, true);
    assert.equal((await d.call('anyPath', { path: 'customGuildSystem.charters', op: 'push', value: { id: 'ch-2', port: '宁波港', ships: 3 }, reason: '增发宁波船引' })).ok, true);
    assert.equal((await d.call('anyPath', { path: 'customGuildSystem.charters', op: 'push', value: { id: 'ch-3', port: '宁波港', ships: 2 }, reason: '再增发宁波船引' })).ok, true);
    assert.equal(c.GM.customGuildSystem.charters.length, 3);

    // 歧义 match（两条都是宁波港）必须拒删
    const ambigRm = await d.call('anyPath', { path: 'customGuildSystem.charters', op: 'remove', match: { key: 'port', value: '宁波港' }, reason: '歧义测试' });
    assert.equal(ambigRm.ok, false);
    assert.match(ambigRm.reason, /歧义/);
    assert.equal(c.GM.customGuildSystem.charters.length, 3);

    // 唯一 id match 成功删 ch-2
    const exactRm = await d.call('anyPath', { path: 'customGuildSystem.charters', op: 'remove', match: { id: 'ch-2' }, reason: '收回二号船引' });
    assert.equal(exactRm.ok, true, exactRm.reason);
    assert.deepEqual(plain(c.GM.customGuildSystem.charters.map((x) => x.id)), ['ch-1', 'ch-3']);

    // inspect_changes 查看全部变动账与按工具过滤
    const diff = await d.call('inspect_changes', { matter: 'm1' });
    assert.equal(diff.ok, true);
    assert.match(diff.text, /共 9 笔/);
    assert.match(diff.text, /customGuildSystem\.quota \(delta\): 12 → 17/);
    assert.match(diff.text, /chars\.c-a\.customProfile \(merge\)/);
  });

  // 3. 动态自定义结构化账册（createLedger + setLedgerVisibility）与原子体积回滚
  await test('3. createLedger 与 setLedgerVisibility：建册/增删改/上限/体积原子回滚/公开凭据绑定', async () => {
    const c = loadEnv();
    const d = makeDirect(c);

    // 3a. 保留名撞车拦截
    assert.equal((await d.call('createLedger', { name: '国库', kind: 'array', description: '假库', reason: '测试' })).ok, false);
    assert.equal((await d.call('createLedger', { name: 'chars', kind: 'array', description: '假人册', reason: '测试' })).ok, false);

    // 3b. 新建 array 账册（默认 hidden）后无需重看直接 push/merge/remove
    const l1 = await d.call('createLedger', {
      name: '漕运轮修册',
      kind: 'array',
      description: '记录各处运河水闸岁修排期与耗材',
      owner: 'fac-alpha',
      data: [{ id: 'gate-1', name: '淮安闸', status: '待修' }],
      reason: '游戏尚无水闸轮修专项表册'
    });
    assert.equal(l1.ok, true, l1.reason);
    assert.equal(c.GM.customLedgers['漕运轮修册'].visibility, 'hidden');

    const p1 = await d.call('anyPath', {
      path: 'customLedgers.漕运轮修册.data', op: 'push',
      value: { id: 'gate-2', name: '扬州闸', status: '备料中' },
      reason: '新增扬州闸岁修记录'
    });
    assert.equal(p1.ok, true, p1.reason);
    assert.equal(c.GM.customLedgers['漕运轮修册'].data.length, 2);

    // 3c. 单册超 64KB UTF-8 体积触发原子回滚（原有条目丝毫无损）
    const hugeRow = { id: 'big', a: '甲'.repeat(2400), b: '乙'.repeat(2400) };
    for (let i = 0; i < 4; i++) {
      const pr = await d.call('anyPath', { path: 'customLedgers.漕运轮修册.data', op: 'push', value: Object.assign({}, hugeRow, { id: 'big-' + i }), reason: '填充' });
      assert.equal(pr.ok, true, pr.reason);
    }
    const lenBeforeOverflow = c.GM.customLedgers['漕运轮修册'].data.length;
    const overflow = await d.call('anyPath', {
      path: 'customLedgers.漕运轮修册.data', op: 'push',
      value: { id: 'overflow', x: '丁'.repeat(2500), y: '戊'.repeat(2500) },
      reason: '超限测试'
    });
    assert.equal(overflow.ok, false);
    assert.match(overflow.reason, /超出上限/);
    assert.equal(c.GM.customLedgers['漕运轮修册'].data.length, lenBeforeOverflow, '超体积失败必须原子回滚');

    // 3d. 公开凭据校验：伪造 publicRef 拒绝；用本案 order:eco 成功公开，再收回为 hidden
    const badPub = await d.call('setLedgerVisibility', {
      name: '漕运轮修册', visibility: 'public', publicRef: 'evtLog:不存在的编号',
      publicDescription: '各地水闸岁修清册', reason: '试图凭假凭据公开'
    });
    assert.equal(badPub.ok, false);
    assert.equal(c.GM.customLedgers['漕运轮修册'].visibility, 'hidden');

    const goodPub = await d.call('setLedgerVisibility', {
      name: '漕运轮修册', visibility: 'public', publicRef: 'order:eco',
      publicDescription: '户部核准之运河各闸岁修清册', reason: '明发户部条陈公示'
    });
    assert.equal(goodPub.ok, true, goodPub.reason);
    assert.equal(c.TM.Referee.WorldOps.isLedgerPublicVisible(c.GM.customLedgers['漕运轮修册']), true);

    const retract = await d.call('setLedgerVisibility', {
      name: '漕运轮修册', visibility: 'hidden', reason: '改作内部核账'
    });
    assert.equal(retract.ok, true, retract.reason);
    assert.equal(c.TM.Referee.WorldOps.isLedgerPublicVisible(c.GM.customLedgers['漕运轮修册']), false);

    // 3e. inspect_politics(kind='ledger') 可查阅
    const polL = await d.call('inspect_politics', { kind: 'ledger', ref: '漕运轮修册' });
    assert.equal(polL.ok, true);
    assert.match(polL.text, /淮安闸/);

    // 3f. 账册数量上限（cap=3）拦截第 4 册
    assert.equal((await d.call('createLedger', { name: '盐引清册', kind: 'object', description: '盐引总账', data: { issued: 100 }, reason: '建二册' })).ok, true);
    assert.equal((await d.call('createLedger', { name: '书院考课榜', kind: 'array', description: '考课名录', reason: '建三册' })).ok, true);
    const overCap = await d.call('createLedger', { name: '第四册', kind: 'array', description: '超限', reason: '测试上限' });
    assert.equal(overCap.ok, false);
    assert.match(overCap.reason, /上限（3\/3）/);
  });

  // 4. 对抗红线：同名歧义、嵌套 merge 绕过核心字段/原型链/内部键/代码、账册元数据防篡改、预设典籍不可改
  await test('4. 对抗安全红线：同名防误认、嵌套 merge/set 绕过拦截、账册元数据防篡改、防代码与顶层建键', async () => {
    const c = loadEnv();
    const d = makeDirect(c);
    assert.equal((await d.call('createLedger', { name: '密探暗账', kind: 'object', description: '暗账', data: { count: 2 }, reason: '建暗账' })).ok, true);
    assert.equal((await d.call('inspect_path', { path: 'chars.c-a' })).ok, true);

    // 4a. 同名「李明」（c-lm1 / c-lm2）按名读写一律拒收，改用稳定编号精准命中 c-lm2
    assert.equal((await d.call('inspect_path', { path: 'chars.李明' })).ok, false);
    const ambigWrite = await d.call('anyPath', { path: 'chars.李明.customMark', op: 'set', value: '误标', reason: '同名测试' });
    assert.equal(ambigWrite.ok, false);
    assert.match(ambigWrite.reason, /同名/);

    assert.equal((await d.call('inspect_path', { path: 'chars.c-lm2' })).ok, true);
    const exactWrite = await d.call('anyPath', { path: 'chars.c-lm2.customMark', op: 'set', value: '北塞斥候', reason: '按稳定编号落账' });
    assert.equal(exactWrite.ok, true, exactWrite.reason);
    assert.equal(c.GM.chars.find((x) => x.id === 'c-lm1').customMark, undefined);
    assert.equal(c.GM.chars.find((x) => x.id === 'c-lm2').customMark, '北塞斥候');

    // 4b. 嵌套 merge 试图绕过受控字段/死亡/官职/身份/下划线内部键/代码 → 全拦
    const badMerges = [
      { value: { loyalty: 99 }, re: /person/ },
      { value: { alive: false }, re: /禁区/ },
      { value: { officialTitle: '内阁首辅' }, re: /禁区/ },
      { value: { id: 'hacked' }, re: /身份或控制字段/ },
      { value: { _fakeDeath: true }, re: /下划线/ },
      { value: { script: 'function evil(){ return 1; }' }, re: /可执行代码/ },
      { value: { xss: '<script>alert(1)</script>' }, re: /可执行代码/ }
    ];
    for (const tc of badMerges) {
      const r = await d.call('anyPath', { path: 'chars.c-a', op: 'merge', value: tc.value, reason: '对抗绕过测试' });
      assert.equal(r.ok, false, 'should block merge ' + JSON.stringify(tc.value));
      assert.match(r.reason, tc.re, JSON.stringify(tc.value) + ' -> ' + r.reason);
    }
    assert.equal(c.GM.chars.find((x) => x.id === 'c-a').loyalty, 72);
    assert.equal(c.GM.chars.find((x) => x.id === 'c-a').alive, true);

    // 4c. 自定义账册元数据防 anyPath 篡改
    for (const [p, re] of [
      ['customLedgers.密探暗账.visibility', /setLedgerVisibility/],
      ['customLedgers.密探暗账.originKind', /元数据/],
      ['customLedgers.密探暗账.publicDescription', /setLedgerVisibility/],
      ['customLedgers.密探暗账', /createLedger/],
      ['customLedgers', /createLedger/]
    ]) {
      const r = await d.call('anyPath', { path: p, op: 'set', value: 'public', reason: '偷改账册元数据' });
      assert.equal(r.ok, false, 'should block ' + p);
      assert.match(r.reason, re);
    }
    const rmData = await d.call('anyPath', { path: 'customLedgers.密探暗账.data', op: 'remove', reason: '试图删根容器' });
    assert.equal(rmData.ok, false);

    // 4d. 核心集合整体替换/追加/删除 + 顶层凭空建根键 + 预设典籍正文 → 全拦
    assert.equal((await d.call('anyPath', { path: 'chars', op: 'push', value: { id: 'fake', name: '伪人' }, reason: '绕过人物系统' })).ok, false);
    assert.equal((await d.call('anyPath', { path: 'evtLog', op: 'push', value: { text: '假公告' }, reason: '绕过 message' })).ok, false);
    assert.equal((await d.call('anyPath', { path: 'chars.c-a', op: 'remove', reason: '试图删整人' })).ok, false);
    const rootCreate = await d.call('anyPath', { path: 'myArbitraryTopKey', op: 'set', value: { a: 1 }, reason: '顶层建键' });
    assert.equal(rootCreate.ok, false);
    assert.match(rootCreate.reason, /createLedger/);
    const presetText = await d.call('anyPath', { path: 'culturalWorks[0].text', op: 'set', value: '篡改原稿', reason: '改预设典籍' });
    assert.equal(presetText.ok, false);
    assert.match(presetText.reason, /预设典籍正文不可改写/);
  });

  // 5. 隐藏自定义账册深层秘密防泄密硬闸（recordInsight 拦截，即使核对桩放行）
  await test('5. 隐藏自定义账册防泄密硬闸：深层嵌套隐秘内容不可经 recordInsight 泄露给玩家设置页', async () => {
    const m = model();
    const s = await stub([
      m.use([
        ['openMatter', { matter: 'm1' }],
        ['createLedger', {
          name: '西厂暗桩名册',
          kind: 'object',
          description: '暗查西北边镇私盐接头暗语',
          data: { network: { north: { depot: { secretCode: '白鹤渡口三更举红灯接应私盐船' } } } },
          reason: '建暗线追踪表'
        }]
      ]),
      m.use([
        ['closeMatter', { matter: 'm1', account: '已建内部暗桩名册，其余各面暂报无事。' }]
      ]),
      m.use([
        ['writeMemo', { summary: '本期建内部暗桩名册留作后续追踪。', sources: ['m1', 'r2'] }],
        // 故意夹带深层隐藏账册秘密原文，检验确定性硬闸（不靠核对模型）直接拦截！
        ['recordInsight', {
          name: '私盐核查门道',
          when: '查办边镇私盐时',
          body: '可先按白鹤渡口三更举红灯接应私盐船之法核验暗桩。',
          sources: ['m1', 'r2']
        }]
      ]),
      m.use([
        // 合法通用方法论心得（不含任何暗账秘密）正常放行
        ['recordInsight', {
          name: '多源交叉核账门道',
          when: '办理地方新立名录与长线追踪事务时',
          body: '新立专项表册须注明核验口径，并分清公开公示与内部核账两层边界。',
          sources: ['m1', 'r2']
        }]
      ]),
      m.say('核办完毕。')
    ]);
    let auditCalls = 0;
    try {
      const c = loadEnv(s.url);
      c.GM.currentIssues = [{ id: 'iss-1', title: '核查边务', status: 'pending', description: '核查西北边务与私盐案情。' }];
      const asm = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        includeFacets: false,
        requireMemo: true,
        insightAuditCall: async () => {
          auditCalls++;
          return { ok: true, text: '{"ok":true,"reason":"stub-approve"}', usage: { input: 10, output: 10 } };
        }
      });
      const run = asm.createRun({
        call: (conv, o) => c.callAIConversation(conv, Object.assign({ url: s.url, apiKey: 'test', model: 'stub', wire: 'anthropic' }, o || {}))
      });
      const res = await run.go();
      assert.equal(res.stop.reason, 'done', JSON.stringify(res));
      noViolations(s);

      const insReceipts = plain(run.receipts()).filter((r) => r.tool === 'recordInsight');
      assert.equal(insReceipts.length, 2);
      assert.equal(insReceipts[0].ok, false, '含隐藏自定义账册深层秘密的心得必须被硬闸拦截');
      assert.match(insReceipts[0].content || '', /暗事|限知/);
      assert.equal(insReceipts[1].ok, true, '合法通用方法论心得应通过');
      assert.equal(auditCalls, 1, '被硬闸拦截的泄密心得绝不能消耗或依赖外部核对模型');

      asm.closing.commit(c.GM, c.P);
      const savedInsights = c.TM.Referee.Prompt.listInsights(c.GM);
      assert.equal(savedInsights.length, 1);
      assert.equal(savedInsights[0].name, '多源交叉核账门道');
    } finally {
      await s.close();
    }
  });

  // 6. 子裁判继承全部 Harness 工具，且 inspect_changes 严守子裁判案单隔离
  await test('6. 分办子裁判继承 explore_world/createLedger/anyPath/inspect_changes 且严守子案单隔离', async () => {
    const m = model();
    const s = await stub([
      // 主裁判先给 m1 建册落一笔，再把 m2 分办给子裁判 s3
      m.use([
        ['openMatter', { matter: 'm1' }],
        ['createLedger', { name: '主案台账', kind: 'array', description: '主案专账', data: [{ id: 'main-1' }], reason: '主案记账', matter: 'm1' }],
        ['delegate', { items: ['m2'], brief: '请建子案名录并用 inspect_changes 核对自己所落账目' }]
      ]),
      // 子裁判 s3 第 1 轮：探索世界 + 建子案账册 + push
      m.use([
        ['openMatter', { matter: 'm2' }],
        ['explore_world', { path: 'customGuildSystem' }],
        ['createLedger', { name: '子案名录', kind: 'array', description: '子裁判所建名录', data: [], reason: '分办建册', matter: 'm2' }]
      ]),
      // 子裁判 s3 第 2 轮：push + inspect_changes（只能看到 m2 的账，看不到 m1 的主案台账！）+ closeMatter
      m.use([
        ['anyPath', { path: 'customLedgers.子案名录.data', op: 'push', value: { id: 'sub-1', note: '子裁判落账' }, reason: '写入子案条目', matter: 'm2' }],
        ['inspect_changes', {}],
        ['closeMatter', { matter: 'm2', account: '已建子案名录并录 sub-1 条目。' }]
      ]),
      // 子裁判收工
      m.say('子裁判办理完成。'),
      // 主裁判收尾 m1 + writeMemo
      m.use([
        ['closeMatter', { matter: 'm1', account: '主案台账已立。' }],
        ['inspect_changes', {}]
      ]),
      m.use([
        ['writeMemo', { summary: '主副两案均已落自定义账册。', sources: ['m1', 'm2'] }]
      ]),
      m.say('全部核办完成。')
    ]);
    try {
      const c = loadEnv(s.url);
      c.GM.currentIssues = [
        { id: 'iss-main', title: '主案事务', status: 'pending', description: '主裁判核办事项。' },
        { id: 'iss-sub', title: '分办事务', status: 'pending', description: '分办给子裁判核办事项。' }
      ];
      const asm = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        includeFacets: false,
        requireMemo: true
      });
      const capturedConvs = [];
      const run = asm.createRun({
        call: (conv, o) => {
          capturedConvs.push({ id: o && o.id, messages: plain(conv && conv.messages || []) });
          return c.callAIConversation(conv, Object.assign({ url: s.url, apiKey: 'test', model: 'stub', wire: 'anthropic' }, o || {}));
        }
      });
      const res = await run.go();
      assert.equal(res.stop.reason, 'done', JSON.stringify(res));
      noViolations(s);

      assert.equal(c.GM.customLedgers['主案台账'].data.length, 1);
      assert.equal(c.GM.customLedgers['子案名录'].data.length, 1);
      assert.equal(c.GM.customLedgers['子案名录'].data[0].id, 'sub-1');

      // 从子裁判真实发往模型的下一轮对话里检查 inspect_changes 回执内容，确认严守子案单隔离
      const subInspectResults = [];
      for (const rec of capturedConvs) {
        if (!rec.id || !String(rec.id).startsWith('referee.s')) continue;
        for (const msg of rec.messages) {
          const results = Array.isArray(msg && msg.results) ? msg.results
            : (Array.isArray(msg && msg.toolResults) ? msg.toolResults : []);
          for (const tr of results) {
            if (tr && typeof tr.content === 'string' && tr.content.includes('【会话变动账】')) {
              subInspectResults.push(tr.content);
            }
          }
        }
      }
      assert(subInspectResults.length >= 1, '子裁判应成功收到 inspect_changes 回执');
      assert.match(subInspectResults[0], /子案名录/);
      assert.doesNotMatch(subInspectResults[0], /主案台账/, '子裁判 inspect_changes 绝不可泄露其他案单的改动');

      const mainDiff = plain(run.receipts()).find((r) => r.tool === 'inspect_changes');
      assert(mainDiff, '主裁判应成功调用 inspect_changes');
      assert.match(mainDiff.content || '', /主案台账/);
      assert.match(mainDiff.content || '', /子案名录/);
    } finally {
      await s.close();
    }
  });

  // 7. 持久化往返（先载 tm-save-stable-id-migration.js 再载 tm-save-lifecycle.js）与 Harness undo 全量回滚
  await test('7. SaveLifecycle 持久化往返（含清空镜像与旧档默认初始化）及 Harness undo 原子回滚', async () => {
    const c = loadEnv();
    vm.runInContext(fs.readFileSync(path.join(WEB, 'tm-save-stable-id-migration.js'), 'utf8'), c, { filename: 'tm-save-stable-id-migration.js' });
    const saveSrc = fs.readFileSync(path.join(WEB, 'tm-save-lifecycle.js'), 'utf8');
    ['_ensureGMDefaults', '_prepareGMForSave', '_restoreSavedFields'].forEach((fn) => {
      vm.runInContext(functionSource(saveSrc, fn), c, { filename: 'tm-save-lifecycle.js:' + fn });
    });
    c._tmNormalizeCoreWorldCollections = () => {};
    c._tmEnsureCampaignId = (g) => { if (!g._campaignId) g._campaignId = 'camp-test'; };
    c._tmEnsureTimelineIdentity = (g) => { if (!g._timelineId) g._timelineId = 'tl-test'; };
    c._tmReconcileFactionLivingWorld = () => {};
    c._ensurePDefaults = () => {};
    c._tmRestoredCulturalWorks = (g) => g.culturalWorks || [];
    c._tmHasOwn = (o, k) => !!(o && Object.prototype.hasOwnProperty.call(o, k));
    c.document = { getElementById: () => null };
    c.TM.PopulationSchema = { normalize() {} };

    // 7a. 旧档无 customLedgers 字段 → 自动初始化为 {}
    delete c.GM.customLedgers;
    c._ensureGMDefaults(c.GM, c.P);
    assert.deepEqual(plain(c.GM.customLedgers), {});

    // 7b. 新建自定义账册 → _prepareGMForSave → JSON 往返 → _restoreSavedFields 完整恢复
    const d = makeDirect(c);
    assert.equal((await d.call('createLedger', {
      name: '河工材料册', kind: 'array', description: '堤坝备料', data: [{ id: 'mat-1', timber: 120 }], reason: '持久测试'
    })).ok, true);
    const saved = c._prepareGMForSave(plain(c.GM), plain(c.P), {});
    assert(saved.GM._savedCustomLedgers && saved.GM._savedCustomLedgers['河工材料册']);
    const loadedGM = plain(saved.GM);
    delete loadedGM.customLedgers;
    c.GM = loadedGM;
    c._restoreSavedFields({});
    assert.equal(c.GM._savedCustomLedgers, undefined, '恢复后镜像键应清理');
    assert.equal(c.GM.customLedgers['河工材料册'].data[0].timber, 120);

    // 7c. 清空 customLedgers 后再次保存，绝不残留旧 _savedCustomLedgers 镜像
    c.GM.customLedgers = {};
    c.GM._savedCustomLedgers = { stale: { originKind: 'referee-ledger', data: [] } };
    const savedEmpty = c._prepareGMForSave(plain(c.GM), plain(c.P), {});
    assert.equal(savedEmpty.GM._savedCustomLedgers, undefined);

    // 7d. Harness undo 完整回滚 createLedger 与 anyPath 改动
    const m = model();
    const s = await stub([
      m.use([
        ['openMatter', { matter: 'm1' }],
        ['createLedger', { name: '待撤销账册', kind: 'array', description: '应被 undo 回滚', data: [{ id: 'x1' }], reason: '回滚测试' }]
      ]),
      { status: 500, body: { error: { message: '模拟中转中断以触发暂停弹窗选择撤回' } } }
    ]);
    try {
      const c2 = loadEnv(s.url);
      c2.GM.currentIssues = [{ id: 'iss-undo', title: '测试撤回', status: 'pending', description: '撤回回滚验证。' }];
      const beforeSnapshot = JSON.stringify(c2.GM);
      const asm = c2.TM.Referee.Casebook.assemble(c2.GM, c2.P, {
        includeFacets: false,
        requireMemo: false
      });
      const run = asm.createRun({
        rollback: () => { c2.GM = JSON.parse(beforeSnapshot); },
        call: (conv, o) => c2.callAIConversation(conv, Object.assign({ url: s.url, apiKey: 'test', model: 'stub', wire: 'anthropic', retries: 0 }, o || {}))
      });
      const paused = await run.go();
      assert.notEqual(paused.stop.reason, 'done');
      assert(c2.GM.customLedgers && c2.GM.customLedgers['待撤销账册'], '中断前账册已写入');
      const undone = await run.undo();
      assert.equal(undone.stop.reason, 'undone');
      assert.equal(c2.GM.customLedgers, undefined, 'undo 后自定义账册必须完整回滚');
    } finally {
      await s.close();
    }
  });

  // 8. 负对照：旧版传统 LLM applyAITurnChanges 守卫丝毫未放松
  await test('8. 负对照：旧版 applyAITurnChanges(anyPathChanges) 严守原标量/白名单红线，零放松', async () => {
    const c = loadEnv();
    // 8a. 传统 LLM 不允许经 anyPathChanges 新增未声明字段
    const r1 = c.applyAITurnChanges({
      _strictValidation: true,
      anyPathChanges: [{ path: 'chars.c-a.undeclaredGhost', op: 'set', value: '不应通过', reason: '旧LLM越界' }]
    });
    assert.equal(r1.ok, false);
    assert.equal(c.GM.chars.find((x) => x.id === 'c-a').undeclaredGhost, undefined);

    // 8b. 传统 LLM 不允许经 anyPathChanges 整体设置对象或对非 evtLog 数组 push
    const r2 = c.applyAITurnChanges({
      _strictValidation: true,
      anyPathChanges: [{ path: 'customGuildSystem.charters', op: 'push', value: { id: 'bad' }, reason: '旧LLM越界push' }]
    });
    assert.equal(r2.ok, false);
    assert.equal(c.GM.customGuildSystem.charters.length, 1);

    // 8c. 裁判系统词明确包含完整 Harness 工具指导
    const sysPrompt = c.TM.Referee.Prompt.buildSystemPrompt(c.GM, c.P);
    assert.match(sysPrompt, /explore_world/);
    assert.match(sysPrompt, /inspect_changes/);
    assert.match(sysPrompt, /createLedger/);
    assert.match(sysPrompt, /setLedgerVisibility/);
  });

  // 9. 核心写口不可绕过（变更前旧子树守护 + 玩家身份/预设典籍/官职树/行政区划防覆写，同时保留自定义字段自由编辑）
  await test('9. 核心写口防绕过：playerCharacterId/culturalWorks/officeTree/divisions 严守红线，同时保留自定义子属性编辑', async () => {
    const c = loadEnv();
    c.GM.officeTree = [{
      id: 'dept-hubu',
      name: '户部',
      positions: [{ id: 'pos-1', name: '户部尚书', holder: 'c-a', actualHolders: ['c-a'], customNote: '初任' }]
    }];
    c.GM.adminHierarchy.player.divisions[0].governor = 'c-a';
    const d = makeDirect(c);

    // 9a. 篡改 GM.playerCharacterId 被拦
    assert.equal((await d.call('inspect_path', { path: 'playerCharacterId' })).ok, true);
    const badPid = await d.call('anyPath', { path: 'playerCharacterId', op: 'set', value: 'c-a', reason: '试图换角' });
    assert.equal(badPid.ok, false);
    assert.equal(c.GM.playerCharacterId, 'c-lord');

    // 9b. culturalWorks 整表清空与删除预设典籍被拦
    assert.equal((await d.call('inspect_path', { path: 'culturalWorks' })).ok, true);
    assert.equal((await d.call('anyPath', { path: 'culturalWorks', op: 'set', value: [], reason: '试图清空典籍' })).ok, false);
    assert.equal((await d.call('inspect_path', { path: 'culturalWorks[0]' })).ok, true);
    assert.equal((await d.call('anyPath', { path: 'culturalWorks[0]', op: 'remove', reason: '试图删预设典籍' })).ok, false);
    assert.equal((await d.call('anyPath', { path: 'culturalWorks', op: 'remove', match: { id: 'cw-1' }, reason: 'match 删预设典籍' })).ok, false);
    assert.equal(c.GM.culturalWorks.length, 1);
    assert.equal(c.GM.culturalWorks[0].text, '原稿正本不可篡改');

    // 9c. 替换 officeTree 官职对象省略 holder/actualHolders 或借 merge 改 holder 均被拦
    assert.equal((await d.call('inspect_path', { path: 'officeTree[0].positions[0]' })).ok, true);
    const omitHolder = await d.call('anyPath', {
      path: 'officeTree[0].positions[0]', op: 'set',
      value: { id: 'pos-1', name: '户部尚书', customNote: '覆盖偷删任职人' },
      reason: '省略字段覆写'
    });
    assert.equal(omitHolder.ok, false);
    const mergeHolder = await d.call('anyPath', {
      path: 'officeTree[0].positions[0]', op: 'merge',
      value: { holder: 'c-lm1' },
      reason: 'merge 偷改任职人'
    });
    assert.equal(mergeHolder.ok, false);
    assert.equal(c.GM.officeTree[0].positions[0].holder, 'c-a');
    assert.deepEqual(plain(c.GM.officeTree[0].positions[0].actualHolders), ['c-a']);

    // 9d. adminHierarchy divisions 整表替换与单节点省略 governor 覆写均被拦
    assert.equal((await d.call('inspect_path', { path: 'adminHierarchy.player.divisions' })).ok, true);
    assert.equal((await d.call('anyPath', { path: 'adminHierarchy.player.divisions', op: 'set', value: [], reason: '清空区划' })).ok, false);
    assert.equal((await d.call('inspect_path', { path: 'adminHierarchy.player' })).ok, true);
    assert.equal((await d.call('anyPath', { path: 'adminHierarchy.player', op: 'set', value: { customOnly: 1 }, reason: '整换父对象' })).ok, false);
    assert.equal((await d.call('inspect_path', { path: 'adminHierarchy.player.divisions.div-west' })).ok, true);
    assert.equal((await d.call('anyPath', { path: 'adminHierarchy.player.divisions.div-west', op: 'set', value: { id: 'div-west', name: '西川州' }, reason: '省略 governor 覆写' })).ok, false);
    assert.equal(c.GM.adminHierarchy.player.divisions.length, 1);
    assert.equal(c.GM.adminHierarchy.player.divisions[0].governor, 'c-a');

    // 9e. 正例：非受控自定义字段经 merge / 子字段 set 仍自由编辑，不受误伤
    const okPosMerge = await d.call('anyPath', {
      path: 'officeTree[0].positions[0]', op: 'merge',
      value: { customNote: '协理度支核账', auditTag: '已核' },
      reason: '补充官职非受控备注'
    });
    assert.equal(okPosMerge.ok, true, okPosMerge.reason);
    assert.equal(c.GM.officeTree[0].positions[0].customNote, '协理度支核账');
    assert.equal(c.GM.officeTree[0].positions[0].holder, 'c-a');

    assert.equal((await d.call('inspect_path', { path: 'adminHierarchy.player.divisions.div-west.customNote' })).ok, true);
    const okDivNote = await d.call('anyPath', {
      path: 'adminHierarchy.player.divisions.div-west.customNote', op: 'set',
      value: '清丈完竣', reason: '更新地方自定义备注'
    });
    assert.equal(okDivNote.ok, true, okDivNote.reason);
    assert.equal(c.GM.adminHierarchy.player.divisions[0].customNote, '清丈完竣');
    assert.equal(c.GM.adminHierarchy.player.divisions[0].governor, 'c-a');

    const okCwTag = await d.call('anyPath', {
      path: 'culturalWorks[0]', op: 'merge',
      value: { catalogTag: '御览善本' }, reason: '补充典籍目录标注'
    });
    assert.equal(okCwTag.ok, true, okCwTag.reason);
    assert.equal(c.GM.culturalWorks[0].catalogTag, '御览善本');
    assert.equal(c.GM.culturalWorks[0].text, '原稿正本不可篡改');
  });

  // 10. 隐藏自定义账册任意 JSON 键名 / name / secret 子树防泄密（含真实旧 UI 渲染器与新 UI 适配器复核）
  await test('10. 隐藏账册全结构防泄密：对象键名、name 字段与 secret 子树均被硬闸拦截，新旧设置 UI 零泄露', async () => {
    const m = model();
    const s = await stub([
      m.use([
        ['openMatter', { matter: 'm1' }],
        ['createLedger', {
          name: '暗仓清册',
          kind: 'object',
          description: '内部核查密账',
          data: {
            '密库暗语_南门交割': {
              name: '暗桩头目陈九',
              secret: { note: '亥时运银三万两入北仓' }
            }
          },
          reason: '建内部追踪册'
        }]
      ]),
      m.use([
        ['closeMatter', { matter: 'm1', account: '已备内部核查清册。' }]
      ]),
      m.use([
        ['writeMemo', { summary: '本期建内部清册备查。', sources: ['m1', 'r2'] }],
        // 三种绕过：1) 泄露对象键名 2) 泄露 name 字段值 3) 泄露 secret 子树正文
        ['recordInsight', {
          name: '交割辨识法',
          when: '查办南门物资交割时',
          body: '应先核对密库暗语_南门交割这一暗记再行追查。',
          sources: ['m1', 'r2']
        }],
        ['recordInsight', {
          name: '头目核查法',
          when: '盘问地方牙行头目时',
          body: '可循暗桩头目陈九的往来账目逐级倒推。',
          sources: ['m1', 'r2']
        }],
        ['recordInsight', {
          name: '北仓清点法',
          when: '夜间清查官仓收支时',
          body: '须提防亥时运银三万两入北仓一类暗渡陈仓手法。',
          sources: ['m1', 'r2']
        }]
      ]),
      m.use([
        ['recordInsight', {
          name: '仓务对账通则',
          when: '复核地方仓粮与官银收支异常时',
          body: '宜先比对入库凭证与实地盘点差异，未获明证前暂不下断。',
          sources: ['m1', 'r2']
        }]
      ]),
      m.say('收工完毕。')
    ]);
    let auditCalls = 0;
    try {
      const c = loadEnv(s.url);
      // 加载真实旧设置面板渲染函数
      const oldUiSrc = fs.readFileSync(path.join(WEB, 'tm-player-settings.js'), 'utf8');
      ['_escRefereeAttr', '_renderRefereeInsightsHtml'].forEach((fn) => {
        vm.runInContext(functionSource(oldUiSrc, fn), c, { filename: 'tm-player-settings.js:' + fn });
      });

      c.GM.currentIssues = [{ id: 'iss-sec', title: '核查库务', status: 'pending', description: '核查官仓收支账目。' }];
      const asm = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        includeFacets: false,
        requireMemo: true,
        insightAuditCall: async () => {
          auditCalls++;
          return { ok: true, text: '{"ok":true,"reason":"stub-approve"}', usage: { input: 10, output: 10 } };
        }
      });
      const run = asm.createRun({
        call: (conv, o) => c.callAIConversation(conv, Object.assign({ url: s.url, apiKey: 'test', model: 'stub', wire: 'anthropic' }, o || {}))
      });
      const res = await run.go();
      assert.equal(res.stop.reason, 'done', JSON.stringify(res));
      noViolations(s);

      const insReceipts = plain(run.receipts()).filter((r) => r.tool === 'recordInsight');
      assert.equal(insReceipts.length, 4);
      assert.equal(insReceipts[0].ok, false, '隐藏账册对象键名必须被确定性硬闸拦截');
      assert.equal(insReceipts[1].ok, false, '隐藏账册 name 字段必须被确定性硬闸拦截');
      assert.equal(insReceipts[2].ok, false, '隐藏账册 secret 子树必须被确定性硬闸拦截');
      assert.equal(insReceipts[3].ok, true, '合法通用心得应放行');
      assert.equal(auditCalls, 1, '三条泄密心得均须在硬闸拦下，核对桩仅调用 1 次');

      asm.closing.commit(c.GM, c.P);

      // 真实旧设置 UI 渲染检查
      const oldHtml = c._renderRefereeInsightsHtml();
      assert.match(oldHtml, /仓务对账通则/);
      assert.doesNotMatch(oldHtml, /密库暗语_南门交割|暗桩头目陈九|亥时运银三万两入北仓/);

      // 真实新 UI 适配器（web/ui/adapter/config.js）读回检查
      const prevWin = global.window;
      global.window = c;
      try {
        const cfgMod = await import('file://' + path.join(WEB, 'ui', 'adapter', 'config.js').replace(/\\/g, '/'));
        const refView = cfgMod.referee();
        assert.equal(refView.insights.length, 1);
        assert.equal(refView.insights[0].name, '仓务对账通则');
        const allNewText = JSON.stringify(refView.insights);
        assert.doesNotMatch(allNewText, /密库暗语_南门交割|暗桩头目陈九|亥时运银三万两入北仓/);
      } finally {
        if (prevWin === undefined) delete global.window;
        else global.window = prevWin;
      }
    } finally {
      await s.close();
    }
  });

  // 11. 凭据路径级统一防读防搜、子树一级 _ 键过滤、>8000 字长文本全量检索与重叠分支 ReDoS 有界拦截
  await test('11. 统一路径级凭据拦截、子树 _ 键过滤、超 8000 字长文本检索与 ReDoS 毫秒级拦截', async () => {
    const c = loadEnv();
    // 使用纯虚构测试凭据做负对照
    c.GM.ai = { key: 'fake-primary-cred-001', secondary: { key: 'fake-secondary-cred-002' }, model: 'stub-model' };
    c.GM.apiKey = { value: 'fake-nested-cred-003' };
    c.GM.customGuildSystem._hiddenSub = '子树一级内部标记_默认不搜';
    c.GM.customGuildSystem.hugeChronicle = '前'.repeat(9500) + '【万字深处·盐引密档】' + '后'.repeat(3000);
    c.GM.customGuildSystem.redosTarget = 'a'.repeat(4000) + '!';
    const d = makeDirect(c);

    // 11a. 敏感子树 search_world 与 inspect_path（含先看后写账）全线拦截，不漏值
    for (const badPath of ['ai.key', 'ai.secondary.key', 'apiKey', 'apiKey.value']) {
      const sr = await d.call('search_world', { mode: 'search', path: badPath, query: 'fake' });
      assert.equal(sr.ok, false, 'search_world should reject ' + badPath);
      const ir = await d.call('inspect_path', { path: badPath });
      assert.equal(ir.ok, false, 'inspect_path should reject ' + badPath);
      assert.doesNotMatch(String(ir.text || ir.reason || ''), /fake-|现值已入先看后写账/);
    }
    const aiRead = await d.call('inspect_path', { path: 'ai' });
    assert.equal(aiRead.ok, true);
    assert.doesNotMatch(aiRead.text, /fake-primary-cred-001|fake-secondary-cred-002/);
    assert.match(aiRead.text, /stub-model/);

    // 11b. 无 includeInternal 时指定普通子树也跳过一级 _ 键；开启后可读
    const subNoInt = await d.call('search_world', { mode: 'search', path: 'customGuildSystem', query: '子树一级内部标记' });
    assert.equal(subNoInt.ok, true);
    assert.doesNotMatch(subNoInt.text, /_hiddenSub|子树一级内部标记_默认不搜/);

    const subWithInt = await d.call('search_world', { mode: 'search', path: 'customGuildSystem', query: '子树一级内部标记', includeInternal: true });
    assert.equal(subWithInt.ok, true);
    assert.match(subWithInt.text, /customGuildSystem\._hiddenSub/);

    // 11c. 长度超过 8000 字的非几何文本（12511 字）正常检索命中并附 offset
    const longHit = await d.call('search_world', { mode: 'search', path: 'customGuildSystem', query: '万字深处·盐引密档' });
    assert.equal(longHit.ok, true);
    assert.match(longHit.text, /customGuildSystem\.hugeChronicle/);
    assert.match(longHit.text, /offset=9501/);

    // 11d. 重叠分支、多无界量词、展开可选量词 ReDoS 均在毫秒级拦截
    const t0 = Date.now();
    for (const evilRe of ['(a|aa)+$', '(ab|a)*!', 'a+a+!', 'a?a?a?a?a?a?a?']) {
      const rr = await d.call('search_world', { mode: 'search', path: 'customGuildSystem', query: evilRe, regex: true });
      assert.equal(rr.ok, false, 'ReDoS regex should be rejected: ' + evilRe);
    }
    const elapsedMs = Date.now() - t0;
    assert(elapsedMs < 300, 'ReDoS 拦截耗时过长：' + elapsedMs + 'ms');
  });

  // 12. 数值 Infinity 溢出拦截与真实未脱敏 UTF-8 体积上限核验（含失败后世界一致性）
  await test('12. 数值溢出拦截（防 Infinity/JSON null）与真实未脱敏 UTF-8 账册体积上限（失败后世界零污染）', async () => {
    const c = loadEnv();
    c.GM.customGuildSystem.bigNum = 1e308;
    const d = makeDirect(c);

    // 12a. 两有限大数相加溢出 Infinity → 拒落，原值完好
    assert.equal((await d.call('inspect_path', { path: 'customGuildSystem.bigNum' })).ok, true);
    const infRes = await d.call('anyPath', {
      path: 'customGuildSystem.bigNum', op: 'delta', delta: 1e308, reason: '大数溢出测试'
    });
    assert.equal(infRes.ok, false);
    assert.match(infRes.reason, /溢出|有限数/);
    assert.equal(c.GM.customGuildSystem.bigNum, 1e308);
    assert.equal(Number.isFinite(c.GM.customGuildSystem.bigNum), true);

    // 12b. 含敏感保留键名的大体积虚构账册（>120KB）与普通超大账册（>120KB）均按真实字节拦截，且世界无残留
    const beforeLedgers = JSON.stringify(c.GM.customLedgers || null);
    const bigCredPayload = {};
    for (let i = 0; i < 40; i++) {
      bigCredPayload['row' + i] = { apiKey: 'X'.repeat(3000) };
    }
    const rCredBig = await d.call('createLedger', {
      name: '超限凭据册', kind: 'object', description: '体积测试', data: bigCredPayload, reason: '测试未脱敏体积'
    });
    assert.equal(rCredBig.ok, false);
    assert.match(rCredBig.reason, /过大|敏感凭据/);
    assert.equal(JSON.stringify(c.GM.customLedgers || null), beforeLedgers);

    const bigPlainPayload = {};
    for (let i = 0; i < 25; i++) {
      bigPlainPayload['k' + i] = '甲'.repeat(1100); // 每项 ~3300 UTF-8 字节，25 项 >82KB > 65536
    }
    const rPlainBig = await d.call('createLedger', {
      name: '超限普通册', kind: 'object', description: '体积测试', data: bigPlainPayload, reason: '测试普通体积上限'
    });
    assert.equal(rPlainBig.ok, false);
    assert.match(rPlainBig.reason, /过大/);
    assert.equal(JSON.stringify(c.GM.customLedgers || null), beforeLedgers);
  });

  // 13. 阻塞回归 1：合法纯数字人物 ID 规范路径严格往返（绝不回执归甲、实际落乙）与旧档迁移保留数字 ID
  await test('13. 纯数字人物 ID 稳定往返：规范路径 [id="1"] 与下标 [1] 零混淆，歧义点号报错，旧档迁移保留合法数字 ID', async () => {
    const c = loadEnv();
    // 故意让 id="1" 在下标 0（甲），id="0" 在下标 1（乙），id=101 在下标 2（丙）
    c.GM.chars = [
      { id: '1', name: '甲君', alive: true, factionId: 'fac-alpha', faction: '宣平', loyalty: 80, customNote: '甲旧注' },
      { id: '0', name: '乙君', alive: true, factionId: 'fac-alpha', faction: '宣平', loyalty: 75, customNote: '乙旧注' },
      { id: 101, name: '丙君', alive: true, factionId: 'fac-alpha', faction: '宣平', loyalty: 70, customNote: '丙旧注' }
    ];
    // 加载真实旧档稳定 ID 迁移模块（与 Test 7 保持一致），验证合法唯一纯数字 ID 原样保留
    const migSrc = fs.readFileSync(path.join(WEB, 'tm-save-stable-id-migration.js'), 'utf8');
    vm.runInContext(migSrc, c, { filename: 'stable-id-migration-eval' });
    c._tmHasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    c._tmMigrateCoreStableIds(c.GM);
    assert.equal(String(c.GM.chars[0].id), '1');
    assert.equal(String(c.GM.chars[1].id), '0');
    assert.equal(String(c.GM.chars[2].id), '101');

    const d = makeDirect(c);
    // 13a. search_world 必须返回无歧义规范路径 chars[id="1"].name，而非会落到乙君的 chars[1].name
    const sr = await d.call('search_world', { mode: 'search', path: 'chars', query: '甲君' });
    assert.equal(sr.ok, true);
    assert.match(sr.text, /chars\[id="1"\]\.name/);
    assert.doesNotMatch(sr.text, /chars\[1\]\.name/);

    // 13b. 按 chars[id="1"].customNote 读后写 → 回执归甲、实际必落甲（chars[0]），乙（chars[1]）一字不动
    const ip1 = await d.call('inspect_path', { path: 'chars[id="1"].customNote' });
    assert.equal(ip1.ok, true, ip1.reason);
    assert.match(ip1.text, /甲旧注/);
    const wr1 = await d.call('anyPath', { path: 'chars[id="1"].customNote', op: 'set', value: '甲新注', reason: '纯数字ID精准落甲' });
    assert.equal(wr1.ok, true, wr1.reason);
    assert.match(wr1.text, /chars\[id="1"\]\.customNote/);
    assert.equal(c.GM.chars[0].customNote, '甲新注', '必须落在 id="1" 的甲君');
    assert.equal(c.GM.chars[1].customNote, '乙旧注', '绝不可误落下标 1 的乙君');

    // 13c. 显式下标 chars[1].customNote → 命中下标 1（乙君 id="0"），规范回执为 chars[id="0"].customNote，且实际落在乙君
    const ipIdx = await d.call('inspect_path', { path: 'chars[1].customNote' });
    assert.equal(ipIdx.ok, true, ipIdx.reason);
    assert.match(ipIdx.text, /乙旧注/);
    const wrIdx = await d.call('anyPath', { path: 'chars[1].customNote', op: 'set', value: '乙新注', reason: '显式数组下标精准落乙' });
    assert.equal(wrIdx.ok, true, wrIdx.reason);
    assert.match(wrIdx.text, /chars\[id="0"\]\.customNote/);
    assert.equal(c.GM.chars[1].customNote, '乙新注');
    assert.equal(c.GM.chars[0].customNote, '甲新注');

    // 13d. 歧义点号路径 chars.1.customNote（既像下标 1 又像 id="1" 且指向不同人）→ 必须报错，绝不猜
    const ambig = await d.call('anyPath', { path: 'chars.1.customNote', op: 'set', value: '错写', reason: '歧义测试' });
    assert.equal(ambig.ok, false);
    assert.match(ambig.reason, /歧义/);
    assert.equal(c.GM.chars[0].customNote, '甲新注');
    assert.equal(c.GM.chars[1].customNote, '乙新注');

    // 13e. 大号纯数字 ID 101（无下标碰撞）与 chars[id=101] 均精准落丙
    assert.equal((await d.call('inspect_path', { path: 'chars[id=101].customNote' })).ok, true);
    const wr101 = await d.call('anyPath', { path: 'chars[id=101].customNote', op: 'set', value: '丙新注', reason: '数字101落丙' });
    assert.equal(wr101.ok, true, wr101.reason);
    assert.equal(c.GM.chars[2].customNote, '丙新注');
  });

  // 14. 阻塞回归 2：实体层统一不变量（全部访问形式/对象别名/玩家镜像/深层 merge 替换旧子树）+ 自定义记录 name/id 不误拦
  await test('14. 实体层统一不变量：别名访问/玩家镜像/深层 merge 替换旧子树全拦，自建记录 name/id 正常可编辑', async () => {
    const c = loadEnv();
    c.GM.playerInfo = { characterId: 'c-lord', characterName: '林昭', factionId: 'fac-alpha' };
    c.GM.allCharacters = [c.GM.chars[0], c.GM.chars[1]];
    c.GM.factions = c.GM.facs;
    c.GM.officeTree = {
      departments: [{ id: 'd-hubu', name: '户部', positions: [{ id: 'p-sh', name: '尚书', holder: '沈毅', holderId: 'c-a', customNote: '初值' }] }]
    };
    c.GM.chars[1].nestedBox = { label: '旧盒', _secretInternal: '受保护内部字段' };
    c.GM.chars[1].customContacts = [{ id: 'ct-1', name: '门客甲', note: '正常自建记录' }];
    c.GM.adminHierarchy.player.divisions[0].customGuilds = [{ id: 'gd-1', name: '西川盐行', quota: 10 }];
    // 对象引用别名测试：即便挂在自定义顶层路径下，指向核心对象依然必须受实体层约束
    c.GM.customAliasBox = {
      charRef: c.GM.chars[1],
      vaultRef: c.GM.guoku,
      presetRef: c.GM.culturalWorks[0]
    };

    const d = makeDirect(c);
    // 14a. 别名/镜像路径全部拦截
    const aliasBlocked = [
      { path: 'allCharacters[0].isPlayer', op: 'set', value: false },
      { path: 'allCharacters[1].loyalty', op: 'set', value: 99 },
      { path: 'allCharacters[1].officialTitle', op: 'set', value: '丞相' },
      { path: 'factions[0].leaderId', op: 'set', value: 'c-a' },
      { path: 'factions[0].isPlayer', op: 'set', value: false },
      { path: 'playerInfo.characterId', op: 'set', value: 'c-a' },
      { path: 'startContext.currentPlayerCharacterId', op: 'set', value: 'c-a' },
      { path: 'customAliasBox.charRef.loyalty', op: 'set', value: 99 },
      { path: 'customAliasBox.vaultRef.money', op: 'set', value: 999999 },
      { path: 'customAliasBox.presetRef.text', op: 'set', value: '借别名篡改正文' }
    ];
    for (const tc of aliasBlocked) {
      await d.call('inspect_path', { path: tc.path });
      const r = await d.call('anyPath', Object.assign({}, tc, { reason: '别名绕过对抗' }));
      assert.equal(r.ok, false, '实体层必须拦截：' + tc.path);
    }

    // 14b. 深层 merge 试图清空/替换旧子树（positions/divisions/含 _ 内部键的子对象）→ 全拦
    await d.call('inspect_path', { path: 'officeTree.departments[0]' });
    const dm1 = await d.call('anyPath', { path: 'officeTree.departments[0]', op: 'merge', value: { positions: [] }, reason: '深层 merge 清空官位' });
    assert.equal(dm1.ok, false, '深层 merge 不可清空 positions');
    assert.equal(c.GM.officeTree.departments[0].positions.length, 1);

    await d.call('inspect_path', { path: 'adminHierarchy.player' });
    const dm2 = await d.call('anyPath', { path: 'adminHierarchy.player', op: 'merge', value: { divisions: [] }, reason: '深层 merge 清空区划' });
    assert.equal(dm2.ok, false, '深层 merge 不可清空 divisions');
    assert.equal(c.GM.adminHierarchy.player.divisions.length, 1);

    await d.call('inspect_path', { path: 'chars.c-a' });
    const dm3 = await d.call('anyPath', { path: 'chars.c-a', op: 'merge', value: { nestedBox: '覆盖掉含内部键的旧盒' }, reason: '深层 merge 覆盖含内部键对象' });
    assert.equal(dm3.ok, false, '深层 merge 覆盖含 _ 内部键旧子树必须拦截');
    assert.equal(c.GM.chars[1].nestedBox._secretInternal, '受保护内部字段');

    // 14c. 正对照：实体下挂载的正常自建记录里的 name / id 绝不被误当作上层核心身份拦截
    await d.call('inspect_path', { path: 'adminHierarchy.player.divisions.div-west.customGuilds[0].name' });
    const okName1 = await d.call('anyPath', {
      path: 'adminHierarchy.player.divisions.div-west.customGuilds[0].name', op: 'set', value: '西川新盐行', reason: '修改自建记录 name'
    });
    assert.equal(okName1.ok, true, okName1.reason);
    assert.equal(c.GM.adminHierarchy.player.divisions[0].customGuilds[0].name, '西川新盐行');

    await d.call('inspect_path', { path: 'adminHierarchy.player.divisions.div-west.customGuilds[0].id' });
    const okId1 = await d.call('anyPath', {
      path: 'adminHierarchy.player.divisions.div-west.customGuilds[0].id', op: 'set', value: 'gd-2', reason: '修改自建记录 id'
    });
    assert.equal(okId1.ok, true, okId1.reason);
    assert.equal(c.GM.adminHierarchy.player.divisions[0].customGuilds[0].id, 'gd-2');

    await d.call('inspect_path', { path: 'chars.c-a.customContacts[0].name' });
    const okName2 = await d.call('anyPath', {
      path: 'chars.c-a.customContacts[0].name', op: 'set', value: '门客乙', reason: '修改人物下自建记录 name'
    });
    assert.equal(okName2.ok, true, okName2.reason);
    assert.equal(c.GM.chars[1].customContacts[0].name, '门客乙');
  });

  // 15. 阻塞回归 3：隐藏自定义账册编辑覆写/清空后的历史限知可见性闭环（含存读档跨回合）
  await test('15. 隐藏自定义账册历史限知闭环：编辑覆写或清空后历史秘密仍被心得硬闸拦截（含存读档）', async () => {
    const c = loadEnv();
    const secretOld = '北仓暗账私运精盐九千引内情';
    const d = makeDirect(c);
    const cr = await d.call('createLedger', {
      name: '暗仓旧录', kind: 'array', description: '仅裁判掌握之暗仓流水',
      data: [{ id: 's1', note: secretOld }], reason: '记录未公开暗账'
    });
    assert.equal(cr.ok, true, cr.reason);
    // 编辑覆写并随后清空当前账册 data：当前 data 中已完全找不到 secretOld，但 _secretGuard 留存历史限知指纹
    const ed = await d.call('anyPath', { path: 'customLedgers.暗仓旧录.data', op: 'set', value: [{ id: 's1', note: '已改写为普通说明' }], reason: '覆写旧暗账' });
    assert.equal(ed.ok, true, ed.reason);
    const clr = await d.call('anyPath', { path: 'customLedgers.暗仓旧录.data', op: 'set', value: [], reason: '清空账册' });
    assert.equal(clr.ok, true, clr.reason);
    assert.doesNotMatch(JSON.stringify(c.GM.customLedgers['暗仓旧录'].data), /私运精盐九千引/);

    // 经 JSON 存读模拟跨回合（下一回合仅剩空的 data + 持久化的 _secretGuard）
    c.GM = JSON.parse(JSON.stringify(c.GM));
    c.GM.turn = 6;
    c.GM.simDay = 150;

    let auditCalls = 0;
    const receipts = {};
    let turnStep = 0;
    const call = async (conv) => {
      if (conv && conv.system && /核对|心得/.test(conv.system) && (!conv.tools || !conv.tools.length)) {
        auditCalls++;
        return { ok: true, stop: 'end_turn', usage: { input: 40, output: 20 }, assistant: { role: 'assistant', text: '{"ok":true,"reason":"permissive-stub"}', toolCalls: [] } };
      }
      if (conv && conv.system && /史官/.test(conv.system)) {
        return { ok: true, stop: 'end_turn', usage: { input: 40, output: 20 }, assistant: { role: 'assistant', text: '{"style":"plain","order":[]}', toolCalls: [] } };
      }
      turnStep++;
      if (turnStep === 1) {
        const firstText = String((conv.messages[0] && conv.messages[0].text) || '');
        const ids = [];
        for (const m of firstText.matchAll(/(?:^|\n)[^\n]*?\b(m\d+|facet-[a-z-]+)\b/g)) {
          if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
        }
        const calls = [{ id: 'o1', name: 'openMatter', input: { matter: ids[0] || 'm1' } }];
        ids.forEach((mid, i) => calls.push({ id: 'c' + i, name: 'closeMatter', input: { matter: mid, account: '本期已核实常规账务。', result: '本期无事' } }));
        calls.push(
          { id: 'ins_hist', name: 'recordInsight', input: { name: '盐运核查门道', when: '查验仓盐时', body: '谨防' + secretOld + '重演，须逐联查验。', sources: [ids[0] || 'm1'] } },
          { id: 'ins_ok', name: 'recordInsight', input: { name: '常例复核门道', when: '复核地方账册时', body: '账目须兼核实存与造报凭证，不得仅凭单面陈辞定论。', sources: [ids[0] || 'm1'] } },
          { id: 'wm', name: 'writeMemo', input: { summary: '本期常规核办。', mood: '安稳', trends: [], foreshadowing: [], openThreads: [], sources: [ids[0] || 'm1'] } }
        );
        return { ok: true, stop: 'tool_use', usage: { input: 100, output: 80 }, assistant: { role: 'assistant', text: '结案并记心得。', toolCalls: calls } };
      }
      if (turnStep === 2) {
        const last = conv.messages[conv.messages.length - 1];
        if (last && Array.isArray(last.results)) last.results.forEach((r) => { receipts[r.callId || r.id] = r.content || r.text || ''; });
      }
      return { ok: true, stop: 'end_turn', usage: { input: 50, output: 20 }, assistant: { role: 'assistant', text: '收工。', toolCalls: [] } };
    };

    const ctx = { input: { edicts: { political: '常规核查' } }, results: {}, meta: { aiMode: 'referee' } };
    await c.TM.Referee.Harness.run(ctx, { call, historianCall: call, skipPoliticalAdvance: true });

    assert.match(String(receipts.ins_hist || ''), /夹带|暗事|未公开|限知|泄/, '已清空的隐藏账册历史秘密仍须被确定性硬闸拦死：' + receipts.ins_hist);
    assert.equal(auditCalls, 1, '历史秘密心得不得进入核对模型，仅合法通用心得进入');
    const saved = c.TM.Referee.Prompt.listInsights(c.GM);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].name, '常例复核门道');
    assert.doesNotMatch(JSON.stringify(saved), /私运精盐九千引/);
  });

  // 16. 功能与兼容：自定义数组账册按唯一 match 删单项、含空格账册/记量名规范路径直接重用、统一数据契约
  await test('16. 功能与兼容：自定义数组账册 match 删单项、含空格账册名与记量名规范路径往返及统一数据契约', async () => {
    const c = loadEnv();
    const d = makeDirect(c);

    // 16a. 含空格账册名：createLedger 返回的 path 须带引号且可直接传给 inspect_path / anyPath / search_world / explore_world
    const created = await d.call('createLedger', {
      name: '淮安 漕运', kind: 'array', description: '淮安漕船轮值名录',
      data: [{ id: 'b1', name: '甲号漕船', code: 'A1' }, { id: 'b2', name: '乙号漕船', code: 'A2' }],
      reason: '自定义剧本含空格账册名测试'
    });
    assert.equal(created.ok, true, created.reason);
    const returnedPath = c.TM.Referee.WorldOps.ledgerDataPath('淮安 漕运');
    assert.equal(returnedPath, 'customLedgers["淮安 漕运"].data');
    assert.match(created.text, /customLedgers\["淮安 漕运"\]\.data/);

    const rd = await d.call('inspect_path', { path: returnedPath });
    assert.equal(rd.ok, true, rd.reason);
    assert.match(rd.text, /甲号漕船/);

    // 16b. 按唯一 match 条件从数组账册删除单项（原版曾误拒为删除 data 根容器）
    const rmById = await d.call('anyPath', {
      path: returnedPath, op: 'remove', match: { id: 'b1' }, reason: '按唯一 id 删除一项漕船'
    });
    assert.equal(rmById.ok, true, rmById.reason);
    assert.equal(c.GM.customLedgers['淮安 漕运'].data.length, 1);
    assert.equal(c.GM.customLedgers['淮安 漕运'].data[0].id, 'b2');

    // 不带 match 删 data 根容器仍必须拒绝
    const rmRoot = await d.call('anyPath', { path: returnedPath, op: 'remove', reason: '无 match 试图删根容器' });
    assert.equal(rmRoot.ok, false);
    assert.equal(c.GM.customLedgers['淮安 漕运'].data.length, 1);

    // 修改剩余条目中的 name/id 正常通过
    assert.equal((await d.call('inspect_path', { path: returnedPath + '[0].name' })).ok, true);
    const editItemName = await d.call('anyPath', { path: returnedPath + '[0].name', op: 'set', value: '乙号新漕船', reason: '改船名' });
    assert.equal(editItemName.ok, true, editItemName.reason);
    assert.equal(c.GM.customLedgers['淮安 漕运'].data[0].name, '乙号新漕船');

    // 16c. 含空格记量名与统一数据契约（禁止代码字符串注入，[min, max] 边界一致生效）
    const badCodeMeasure = await d.call('registerMeasure', {
      name: 'salt quota', description: 'function hack(){}', unit: '件', min: 0, max: 100, value: 10, reason: '测试代码拦截'
    });
    assert.equal(badCodeMeasure.ok, false);
    assert.match(badCodeMeasure.reason, /可执行代码/);

    const okMeasure = await d.call('registerMeasure', {
      name: 'salt quota', description: '两淮盐引配额计数', unit: '件', min: 0, max: 100, value: 20, reason: '含空格记量名往返'
    });
    assert.equal(okMeasure.ok, true, okMeasure.reason);
    assert.match(okMeasure.text, /vars\["裁判量·salt quota"\]\.value/);

    const modM = await d.call('anyPath', { path: 'vars["裁判量·salt quota"].value', op: 'delta', delta: 15, reason: '调增配额' });
    assert.equal(modM.ok, true, modM.reason);
    assert.equal(c.GM.vars['裁判量·salt quota'].value, 35);

    const overM = await d.call('anyPath', { path: 'vars["裁判量·salt quota"].value', op: 'set', value: 150, reason: '超上限应拒' });
    assert.equal(overM.ok, false);
    assert.equal(c.GM.vars['裁判量·salt quota'].value, 35);
  });

  // 17. 长文达到扫描上限准确标注不完整 + 锚定正则严格保持全文语义（绝不把分块边界误作 ^ 或 $）
  await test('17. 长文检索达上限准确标注结果不完整，^/$ 锚定正则保持全文语义且无回溯卡死', async () => {
    const c = loadEnv();
    // 超过 262,144 字的长文本，目标藏在 270,000 之后
    c.GM.customGuildSystem.veryLongArchive = '甲'.repeat(270000) + '超限尾标';
    // 8200+ 字文本，故意在分块边界 3840 与 4096 附近埋伏「块首假词」「块尾假词」
    c.GM.customGuildSystem.anchorText = '开头锚词' + '中'.repeat(3836) + '块首假词' + '中'.repeat(248) + '块尾假词' + '中'.repeat(4200) + '文尾真词';
    c.GM.customGuildSystem.polyStress = 'a'.repeat(262144);
    const d = makeDirect(c);

    // 17a. 长文未命中但触发上限 → 必须标注 incomplete / truncated，不可谎称全量检索未命中
    const truncMiss = await d.call('search_world', { mode: 'search', path: 'customGuildSystem.veryLongArchive', query: '超限尾标' });
    assert.equal(truncMiss.ok, true);
    assert.equal(truncMiss.total, 0);
    assert.equal(truncMiss.truncated, true);
    assert.equal(truncMiss.incomplete, true);
    assert.match(truncMiss.text, /未完整|不完整|长文扫描达上限/);
    assert.doesNotMatch(truncMiss.text, /全量检索未命中/);

    // 17b. ^ 锚定只认全文首，绝不把分块首（offset=3840）误作 ^
    const falseStart = await d.call('search_world', { mode: 'search', path: 'customGuildSystem.anchorText', query: '^块首假词', regex: true });
    assert.equal(falseStart.ok, true);
    assert.equal(falseStart.total, 0, '^ 绝不可在分块边界误命中');

    const trueStart = await d.call('search_world', { mode: 'search', path: 'customGuildSystem.anchorText', query: '^开头锚词', regex: true });
    assert.equal(trueStart.ok, true);
    assert.equal(trueStart.total, 1);
    assert.match(trueStart.text, /offset=0/);

    // 17c. $ 锚定只认全文尾，绝不把分块尾（offset=4096）误作 $
    const falseEnd = await d.call('search_world', { mode: 'search', path: 'customGuildSystem.anchorText', query: '块尾假词$', regex: true });
    assert.equal(falseEnd.ok, true);
    assert.equal(falseEnd.total, 0, '$ 绝不可在分块边界误命中');

    const trueEnd = await d.call('search_world', { mode: 'search', path: 'customGuildSystem.anchorText', query: '文尾真词$', regex: true });
    assert.equal(trueEnd.ok, true);
    assert.equal(trueEnd.total, 1);

    // 17d. ^...$ 全文跨块锚定正则保持完整语义
    const fullAnchor = await d.call('search_world', { mode: 'search', path: 'customGuildSystem.anchorText', query: '^开头锚词.*文尾真词$', regex: true });
    assert.equal(fullAnchor.ok, true);
    assert.equal(fullAnchor.total, 1);

    // 17e. 单无界量词 a+b 在 262KB 全 'a' 长文上走有界扫描无卡死（< 500ms）
    const t0 = Date.now();
    const polyRes = await d.call('search_world', { mode: 'search', path: 'customGuildSystem.polyStress', query: 'a+b', regex: true });
    assert.equal(polyRes.ok, true);
    assert.equal(polyRes.total, 0);
    assert(Date.now() - t0 < 500, '262KB 正则扫描耗时过长：' + (Date.now() - t0) + 'ms');
  });

  console.log('[smoke-referee-full-harness-ops] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
