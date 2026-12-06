#!/usr/bin/env node
'use strict';

// 行为回归测试：阶段四 · 换 1 附身（总纲 §2.2、§8、§13.16）
// 覆盖：
//   1. 前置门禁（缺人/亡者/缺稳定ID/钟走中/推演中/月结中拒切；附身本人 no-op）
//   2. 三部官方真剧本（天启/绍宋/晚唐）A → B → C → B → A 逐字段零差异往返，官制/势力首领/头衔/财库/关系零污染
//   3. 原生世界跨势力附身（nativeWorld.authority 与 startContext.playerFactionId 纹丝不动）
//   4. 草稿（令/批/书 + DOM + 新前端 ui/adapter/edict.js）与精力按人隔离 + 时钟日拍同步回复 + select.perspective() 身份随换人实时切换
//   5. 附身与继位拆开（TM.Succession.succeedSeat 不劫持玩家视角；transferPlayerControl 兼容旧契约且异常原子回滚）
//   6. 五处玩家所为（诏令/奏疏含乞休/鸿雁书信/问对/赶路）以真实 NpcMemorySystem.remember 写入当前附身角色本人记忆
//   7. §13.16 GM.ensouled 附身暂挂、离场恢复且零脏写

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
const REPO = path.resolve(WEB, '..');
let passed = 0;

function ok(cond, label) {
  if (!cond) throw new Error('[smoke-player-possess] FAIL: ' + label);
  passed++;
  console.log('  ok - ' + label);
}

function jstr(v) { return JSON.stringify(v); }

function makeDomMap(ids) {
  const els = Object.create(null);
  ids.forEach((id) => { els[id] = { id, value: '' }; });
  return {
    els,
    document: {
      readyState: 'complete',
      addEventListener() {},
      getElementById(id) { return els[id] || null; },
      createElement(tag) { return { tagName: tag, id: '', value: '', dataset: {}, style: {} }; },
      body: { append() {} }
    }
  };
}

function makeCtx(extra) {
  const ls = Object.create(null);
  const events = [];
  const listeners = Object.create(null);
  const dom = makeDomMap(['edict-pol', 'edict-mil', 'edict-dip', 'edict-eco', 'edict-oth', 'xinglu-pub', 'letter-textarea']);
  const ctx = Object.assign({
    console, Math, Date, JSON, Array, Object, Number, String, RegExp, Map, Set, WeakMap, Promise, Error,
    parseFloat, parseInt, isFinite, isNaN,
    setTimeout, clearTimeout,
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(ls, k) ? ls[k] : null; },
      setItem(k, v) { ls[k] = String(v); },
      removeItem(k) { delete ls[k]; }
    },
    document: dom.document,
    _domEls: dom.els,
    _$(id) { return dom.els[id] || null; },
    addEventListener() {},
    initDataListeners() {},
    _dbg() {},
    toast() {},
    addEB() {},
    uid() { return 'uid_' + Math.random().toString(36).slice(2, 10); },
    deepClone(v) { return v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)); },
    GameEventBus: {
      on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
      emit(ev, payload) {
        events.push({ ev, payload });
        (listeners[ev] || []).forEach((fn) => fn(payload));
      }
    },
    _events: events,
    TM: {}
  }, extra || {});
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  return ctx;
}

function load(ctx, rel) {
  vm.runInContext(fs.readFileSync(path.join(WEB, rel), 'utf8'), ctx, { filename: rel });
}

function makeSimpleWorld() {
  return {
    running: true,
    sid: 'sc-test-possess',
    turn: 2,
    currentDay: 35,
    playerCharacterId: 'char-emp',
    playerInfo: {
      characterId: 'char-emp',
      characterName: '朱由检',
      characterTitle: '皇帝',
      factionId: 'fac-ming',
      factionName: '大明',
      playerRole: 'emperor',
      leaderIsPlayer: true
    },
    _energy: 80,
    _energyMax: 100,
    _indices: null,
    guoku: { money: 500000, grain: 200000 },
    neitang: { money: 120000 },
    rels: { '朱由检::孙承宗': 80 },
    facs: [
      { id: 'fac-ming', name: '大明', isPlayer: true, leaderId: 'char-emp', leader: '朱由检' },
      { id: 'fac-jin', name: '后金', isPlayer: false, leaderId: 'char-khan', leader: '皇太极' }
    ],
    officeTree: [
      {
        name: '内阁',
        positions: [
          {
            id: 'pos-neige', name: '大学士', rank: '正一品', headCount: 1, establishedCount: 1, actualCount: 1, vacancyCount: 0,
            holder: '孙承宗', holderId: 'char-sun', actualHolders: [{ id: 'char-sun', name: '孙承宗', generated: true }]
          }
        ],
        subs: []
      },
      {
        name: '延安府',
        positions: [
          {
            id: 'pos-yanan', name: '延安知府', rank: '正四品', bindingHint: 'region', headCount: 1, establishedCount: 1, actualCount: 1, vacancyCount: 0,
            holder: '张允登', holderId: 'char-zhang', actualHolders: [{ id: 'char-zhang', name: '张允登', generated: true }]
          }
        ],
        subs: []
      }
    ],
    adminHierarchy: {
      'fac-ming': {
        divisions: [
          { id: 'div-yanan', name: '延安府', level: '府', governorId: 'char-zhang', governor: '张允登', mapRegionId: 'r-yanan', mappedRegions: ['r-yanan'] }
        ]
      }
    },
    chars: [
      { id: 'char-emp', name: '朱由检', alive: true, isPlayer: true, role: '皇帝', title: '皇帝', officialTitle: '皇帝', faction: '大明', factionId: 'fac-ming', location: '京师' },
      { id: 'char-sun', name: '孙承宗', alive: true, role: '重臣', title: '大学士', officialTitle: '大学士', faction: '大明', factionId: 'fac-ming', location: '辽东' },
      { id: 'char-zhang', name: '张允登', alive: true, role: '地方官', title: '延安知府', officialTitle: '延安知府', faction: '大明', factionId: 'fac-ming', location: '延安府' },
      { id: 'char-heir', name: '朱慈烺', alive: true, role: '太子', title: '太子', officialTitle: '太子', isCrownPrince: true, isDesignatedHeir: true, faction: '大明', factionId: 'fac-ming', location: '京师' },
      { id: 'char-heir2', name: '朱慈炯', alive: true, role: '亲王', title: '定王', officialTitle: '定王', faction: '大明', factionId: 'fac-ming', location: '京师' },
      { id: 'char-khan', name: '皇太极', alive: true, role: '首领', title: '大汗', officialTitle: '大汗', faction: '后金', factionId: 'fac-jin', location: '沈阳' },
      { id: 'char-dead', name: '魏忠贤', alive: false, role: '宦官', title: '司礼监', faction: '大明', factionId: 'fac-ming', location: '京师' },
      { name: '无号游民', alive: true, faction: '大明', location: '京师' }
    ],
    harem: {
      consorts: [],
      heirs: [{ id: 'char-heir', characterId: 'char-heir', name: '朱慈烺', isCrownPrince: true }],
      crownPrince: '朱慈烺',
      crownPrinceId: 'char-heir'
    }
  };
}

async function testPreconditions() {
  console.log('\n[1] 前置门禁检验（缺失/死亡/缺ID/时钟运行/推演中/月结中/本人no-op）');
  const ctx = makeCtx({ P: { time: { daysPerTurn: 30 }, playerInfo: { characterName: '朱由检', playerRole: 'emperor' } } });
  load(ctx, 'tm-sim-time.js');
  load(ctx, 'tm-indices.js');
  load(ctx, 'tm-timeline.js');
  load(ctx, 'tm-clock.js');
  load(ctx, 'tm-player-possess.js');
  ctx.GM = makeSimpleWorld();
  ctx.TM.Clock.enable(ctx.GM);

  ok(ctx.TM.Player.possess('no-such-id').reason === 'target-not-found', 'rejects missing target');
  ok(ctx.TM.Player.possess('char-dead').reason === 'target-not-alive', 'rejects dead target');
  ok(ctx.TM.Player.possess('无号游民').reason === 'target-stable-id-missing', 'rejects target without stable ID');

  ctx.TM.Clock.setSpeed(1);
  ok(ctx.TM.Player.possess('char-sun').reason === 'clock-running', 'rejects possession while clock is running');
  ctx.TM.Clock.pause();

  ctx.GM.busy = true;
  ok(ctx.TM.Player.possess('char-sun').reason === 'inference-busy', 'rejects possession during inference (GM.busy)');
  ctx.GM.busy = false;

  ctx.GM._endTurnBusy = true;
  ok(ctx.TM.Player.possess('char-sun').reason === 'inference-busy', 'rejects possession during end-turn (_endTurnBusy)');
  delete ctx.GM._endTurnBusy;

  ctx.GM._clockMonthlyBusy = true;
  ok(ctx.TM.Player.possess('char-sun').reason === 'monthly-busy', 'rejects possession during monthly settlement');
  delete ctx.GM._clockMonthlyBusy;

  const selfRes = ctx.TM.Player.possess('char-emp');
  ok(selfRes.ok === true && selfRes.noop === true, 'possessing current player is a clean no-op');
  ctx.TM.Clock.pause();
}

async function testRealOfficialScenariosZeroDiff() {
  console.log('\n[2] 三部官方真剧本 A → B → C → B → A 逐字段零差异往返');
  const manifest = JSON.parse(fs.readFileSync(path.join(WEB, 'bundled-scenarios/manifest.json'), 'utf8'));
  ok(Array.isArray(manifest.entries) && manifest.entries.length === 3, 'loaded official scenarios manifest (3 scenarios)');

  for (const entry of manifest.entries) {
    const abs = path.join(REPO, entry.source);
    const sc = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const ctx = makeCtx({ P: { time: { daysPerTurn: (sc.time && sc.time.daysPerTurn) || 30 }, playerInfo: sc.playerInfo || {} } });
    load(ctx, 'tm-indices.js');
    load(ctx, 'tm-player-possess.js');

    const rawChars = Array.isArray(sc.characters) ? sc.characters : (Array.isArray(sc.chars) ? sc.chars : []);
    const chars = JSON.parse(JSON.stringify(rawChars));
    // 给真剧本角色补上运行态稳定 ID（与开局迁移一致），且不给 NPC 预设 isPlayer 字段
    chars.forEach((c, idx) => {
      if (c && (c.id == null || !String(c.id).trim())) c.id = 'sc_ch_' + idx;
    });
    const pName = sc.playerInfo && sc.playerInfo.characterName;
    const player = chars.find((c) => c && (c.isPlayer === true || (pName && c.name === pName))) || chars[0];
    player.isPlayer = true;
    const others = chars.filter((c) => c && c !== player && c.alive !== false && !c.dead && c.id);
    ok(others.length >= 2, entry.id + ': has at least 2 live non-player characters (' + chars.length + ' total)');
    const b = others[0];
    const c = others[Math.min(5, others.length - 1)];

    ctx.GM = {
      running: true,
      sid: entry.id,
      turn: 1,
      currentDay: 0,
      playerCharacterId: player.id,
      playerInfo: Object.assign({}, sc.playerInfo || {}, {
        characterId: String(player.id),
        characterName: player.name
      }),
      _energy: 95,
      _energyMax: 100,
      _indices: null,
      chars,
      facs: JSON.parse(JSON.stringify(sc.factions || [])),
      officeTree: JSON.parse(JSON.stringify(sc.officeTree || [])),
      rels: JSON.parse(JSON.stringify(sc.relations || {})),
      guoku: { money: 100000, grain: 50000 }
    };

    const snapBefore = jstr(ctx.GM);
    const officeBefore = jstr(ctx.GM.officeTree);
    const facsBefore = jstr(ctx.GM.facs);
    const relsBefore = jstr(ctx.GM.rels);
    const bTitleBefore = b.officialTitle || b.title || '';
    const pTitleBefore = player.officialTitle || player.title || '';
    const bHadOwnIsPlayer = Object.prototype.hasOwnProperty.call(b, 'isPlayer');

    const r1 = ctx.TM.Player.possess(b.id);
    ok(r1.ok && !r1.noop, entry.id + ': A → B succeeded (' + player.name + ' → ' + b.name + ')');
    ok(ctx.GM.playerCharacterId === b.id, entry.id + ': GM.playerCharacterId updated to B');
    ok(ctx.TM.Player.getCharacter(ctx.GM) === b, entry.id + ': TM.Player.getCharacter returns B');
    ok(ctx.TM.Player.getInfo().characterId === String(b.id), entry.id + ': TM.Player.getInfo tracks B');
    ok(ctx.GM.chars.filter((x) => x && x.isPlayer === true).length === 1 && b.isPlayer === true, entry.id + ': exactly one char has isPlayer=true');
    ok(jstr(ctx.GM.officeTree) === officeBefore, entry.id + ': officeTree untouched while possessing B');
    ok(jstr(ctx.GM.facs) === facsBefore, entry.id + ': facs/leaders untouched while possessing B');
    ok(jstr(ctx.GM.rels) === relsBefore, entry.id + ': relations untouched while possessing B');
    ok((b.officialTitle || b.title || '') === bTitleBefore && (player.officialTitle || player.title || '') === pTitleBefore, entry.id + ': titles untouched while possessing B');

    const r2 = ctx.TM.Player.possess(c.id);
    ok(r2.ok && ctx.TM.Player.getCharacter(ctx.GM) === c, entry.id + ': B → C succeeded (' + c.name + ')');
    const r3 = ctx.TM.Player.possess(b.id);
    ok(r3.ok && ctx.TM.Player.getCharacter(ctx.GM) === b, entry.id + ': C → B succeeded');
    const r4 = ctx.TM.Player.possess(player.id);
    ok(r4.ok && ctx.TM.Player.getCharacter(ctx.GM) === player, entry.id + ': B → A returned to original player');

    ok(Object.prototype.hasOwnProperty.call(b, 'isPlayer') === bHadOwnIsPlayer, entry.id + ': no isPlayer pollution left on B');
    ok(!('_possessMeta' in ctx.GM) && !('_personEnergy' in ctx.GM) && !('_personDrafts' in ctx.GM), entry.id + ': temporary possession containers pruned on clean return');
    ok(jstr(ctx.GM) === snapBefore, entry.id + ': BYTE-FOR-BYTE ZERO DIFF after A → B → C → B → A across all ' + chars.length + ' chars');
  }
}

async function testNativeWorldCrossFaction() {
  console.log('\n[3] 原生世界跨势力附身（authority 与 playerFactionId 不动且零差异往返）');
  const ctx = makeCtx({ P: {} });
  load(ctx, 'tm-start-contracts.js');
  load(ctx, 'tm-start-world.js');
  load(ctx, 'tm-indices.js');
  load(ctx, 'tm-player-possess.js');

  ctx.GM = Object.assign(makeSimpleWorld(), {
    startContext: {
      schemaVersion: 'tm-start-context/1',
      playerFactionId: 'fac-ming',
      playerCharacterId: 'char-emp',
      currentPlayerCharacterId: 'char-emp',
      successions: []
    },
    nativeWorld: {
      schemaVersion: 'tm-native-world/1',
      enabled: true,
      authority: { roleKind: 'headOfState', characterId: 'char-emp', headTitle: '大明皇帝' },
      ruleset: { config: { government: { headOfStateTitle: '大明皇帝' } } },
      revokedAuthorityCharacters: []
    }
  });

  const before = jstr(ctx.GM);
  const res = ctx.TM.Player.possess('char-khan');
  ok(res.ok && ctx.GM.playerCharacterId === 'char-khan', 'native world can possess character in another faction');
  const info = ctx.TM.NativeWorld.info(ctx.GM);
  ok(info.character.id === 'char-khan' && info.faction.id === 'fac-jin', 'TM.NativeWorld.info reflects possessed character and their faction');
  ok(ctx.GM.startContext.playerFactionId === 'fac-ming', 'focused startContext.playerFactionId stays untouched');
  ok(ctx.GM.nativeWorld.authority.characterId === 'char-emp', 'nativeWorld.authority.characterId stays untouched');
  ok(ctx.GM.facs[0].leaderId === 'char-emp' && ctx.GM.facs[1].leaderId === 'char-khan', 'both faction leaders stay untouched');

  const back = ctx.TM.Player.possess('char-emp');
  ok(back.ok && jstr(ctx.GM) === before, 'native world cross-faction roundtrip is byte-for-byte zero diff');

  // 回归（CI 47588039503）：
  // 1) 原生档直接写 startContext.currentPlayerCharacterId 时（未改 playerCharacterId），info() 仍认新人物
  ctx.GM.startContext.currentPlayerCharacterId = 'char-sun';
  ok(ctx.TM.NativeWorld.info(ctx.GM).character.id === 'char-sun', 'native info honors updated startContext.currentPlayerCharacterId over stale playerCharacterId');
  ctx.GM.startContext.currentPlayerCharacterId = 'char-emp';

  // 2) 旧夹具（如 office-duty-cases）杀掉原 playerCharacterId 人物并换 GM.playerInfo.characterId 为活人时，
  //    _tmFindPlayerCharRaw / getPlayerCharacter / buildIndices 不把新活人清成 isPlayer=false
  const dutyCtx = makeCtx({ P: {} });
  load(dutyCtx, 'tm-indices.js');
  load(dutyCtx, 'tm-player-possess.js');
  dutyCtx.GM = {
    running: true, sid: 'office-duty-regression', turn: 1,
    playerCharacterId: 'old-dead-emp',
    playerInfo: { characterId: 'duty-player', characterName: '玩家申请人' },
    chars: [
      { id: 'old-dead-emp', name: '旧帝', alive: false, dead: true, isPlayer: true },
      { id: 'duty-player', name: '玩家申请人', alive: true, isPlayer: true }
    ],
    facs: [], officeTree: []
  };
  dutyCtx.buildIndices({ skipScenarioIndex: true });
  ok(dutyCtx.TM.Player.getCharacter(dutyCtx.GM).id === 'duty-player', 'stale dead playerCharacterId yields to live GM.playerInfo.characterId');
  ok(dutyCtx.GM.chars[1].isPlayer === true && dutyCtx.GM.chars[0].isPlayer === false, 'buildIndices preserves isPlayer=true on live duty-player');
}

async function testPerPersonDraftsEnergyAndNewUI() {
  console.log('\n[4] 按人草稿与精力隔离 + 时钟日拍双人回复 + 新前端 edict/select 适配');
  const ctx = makeCtx({ P: { time: { daysPerTurn: 30 }, playerInfo: { characterName: '朱由检', playerRole: 'emperor', leaderIsPlayer: true } } });
  load(ctx, 'tm-sim-time.js');
  load(ctx, 'tm-indices.js');
  load(ctx, 'tm-timeline.js');
  load(ctx, 'tm-clock.js');
  load(ctx, 'tm-player-possess.js');
  ctx.GM = makeSimpleWorld();
  ctx.TM.Clock.enable(ctx.GM);
  ctx.GM._energy = 70;
  ctx.GM._energyMax = 100;
  ctx._domEls['edict-pol'].value = '命户部核查九边饷银';
  ctx._domEls['xinglu-pub'].value = '御文华殿阅边报';
  ctx._domEls['letter-textarea'].value = '致孙承宗密谕';
  ctx.GM._memorialDrafts = { m1: '准奏，着户部速办' };

  // 切到延安知府张允登
  ok(ctx.TM.Player.possess('char-zhang').ok, 'possess 延安知府张允登');
  ok(ctx.GM._energy === 100, 'target starts with full independent energy (100)');
  ok(ctx._domEls['edict-pol'].value === '' && ctx._domEls['xinglu-pub'].value === '' && ctx._domEls['letter-textarea'].value === '', 'DOM draft boxes cleared on switch');
  ok(!ctx.GM._savedEdictDrafts && !ctx.GM._memorialDrafts, 'GM active drafts cleared for fresh character');
  ok(ctx.TM.Player.getDrafts(ctx.GM, 'char-emp').edicts['edict-pol'] === '命户部核查九边饷银', 'emperor edict draft preserved under char-emp');
  ok(ctx.TM.Player.getDrafts(ctx.GM, 'char-emp').letter === '致孙承宗密谕', 'emperor letter draft preserved under char-emp');
  ok(ctx.TM.Player.getDrafts(ctx.GM, 'char-emp').memorials.m1 === '准奏，着户部速办', 'emperor memorial draft preserved under char-emp');

  // 张允登耗精力 40 并写自己的草稿
  ctx.GM._energy = 60;
  ctx._domEls['edict-pol'].value = '具详陕西巡抚请缓征延安辽饷';
  ctx._domEls['letter-textarea'].value = '致保安知县私书';
  ctx.GM._memorialDrafts = { m2: '容查后再复' };

  // 切回皇帝朱由检
  ok(ctx.TM.Player.possess('char-emp').ok, 'switch back to Emperor');
  ok(ctx.GM._energy === 70, 'Emperor energy restored to 70');
  ok(ctx._domEls['edict-pol'].value === '命户部核查九边饷银' && ctx._domEls['letter-textarea'].value === '致孙承宗密谕', 'Emperor DOM drafts restored');
  ok(ctx.GM._memorialDrafts && ctx.GM._memorialDrafts.m1 === '准奏，着户部速办', 'Emperor memorial drafts restored');

  // 时钟推进 6 天（100/30 * 6 = 20 点精力），验证在位皇帝与离线知府双双回复
  for (let d = 0; d < 6; d++) {
    await ctx.TM.Clock.stepDay(ctx.GM, { skipMonthly: true, silent: true });
  }
  ok(ctx.GM._energy === 90, 'Emperor active energy recovered 70 -> 90 after 6 days (got ' + ctx.GM._energy + ')');
  ok(ctx.TM.Player.getEnergy(ctx.GM, 'char-zhang').energy === 80, 'stored 张允登 energy recovered 60 -> 80 after 6 days (got ' + ctx.TM.Player.getEnergy(ctx.GM, 'char-zhang').energy + ')');

  // 再切回张允登，验证回复后的精力与草稿都在
  ok(ctx.TM.Player.possess('char-zhang').ok, 'return to 张允登 after 6 days');
  ok(ctx.GM._energy === 80, '张允登 active energy reflects offline recovery (80)');
  ok(ctx._domEls['edict-pol'].value === '具详陕西巡抚请缓征延安辽饷' && ctx._domEls['letter-textarea'].value === '致保安知县私书', '张允登 drafts restored');
  ok(ctx.GM._memorialDrafts && ctx.GM._memorialDrafts.m2 === '容查后再复', '张允登 memorial draft restored');

  // 新前端 adapter/edict.js 与 adapter/select.js 实测（动态 ESM import）
  const prevWin = globalThis.window;
  const prevLs = globalThis.localStorage;
  const prevDoc = globalThis.document;
  const uiLs = Object.create(null);
  globalThis.localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(uiLs, k) ? uiLs[k] : null; },
    setItem(k, v) { uiLs[k] = String(v); },
    removeItem(k) { delete uiLs[k]; }
  };
  globalThis.document = ctx.document;
  globalThis.window = {
    GM: ctx.GM,
    P: ctx.P,
    TM: ctx.TM,
    _tmLoadGen: 1
  };
  try {
    const edictMod = await import(pathToFileURL(path.join(WEB, 'ui/adapter/edict.js')).href);
    const selectMod = await import(pathToFileURL(path.join(WEB, 'ui/adapter/select.js')).href);

    // 当前是张允登：perspective() 应判为地方官（provincial, ruler=false），而非继承 P.playerInfo.playerRole='emperor'
    const pZhang = selectMod.perspective();
    ok(pZhang.id === 'char-zhang' && pZhang.ruler === false && pZhang.tier === 'provincial',
      'new UI perspective() classifies possessed 延安知府 as provincial non-ruler (tier=' + pZhang.tier + ', ruler=' + pZhang.ruler + ')');

    edictMod.setDraft({ political: '张允登告示稿' });
    ok(edictMod.draft().political === '张允登告示稿', 'new UI edict adapter stores draft under char-zhang');

    ctx.TM.Player.possess('char-emp');
    const pEmp = selectMod.perspective();
    ok(pEmp.id === 'char-emp' && pEmp.ruler === true && pEmp.tier === 'sovereign',
      'new UI perspective() restores sovereign tier on return to Emperor');
    ok(edictMod.draft().political === '', 'Emperor sees empty new UI draft (isolated from 张允登)');
    edictMod.setDraft({ political: '皇帝诏书稿' });

    ctx.TM.Player.possess('char-zhang');
    ok(edictMod.draft().political === '张允登告示稿', 'switching back to 张允登 restores 张允登 new UI draft');
    edictMod.clearDraft();
    ok(edictMod.draft().political === '', 'clearing 张允登 new UI draft clears only 张允登');

    ctx.TM.Player.possess('char-emp');
    ok(edictMod.draft().political === '皇帝诏书稿', 'Emperor new UI draft survived 张允登 clearDraft()');
  } finally {
    globalThis.window = prevWin;
    globalThis.localStorage = prevLs;
    globalThis.document = prevDoc;
  }
  ctx.TM.Clock.pause();
}

async function testDecoupledSuccession() {
  console.log('\n[5] 附身与继位拆开（succeedSeat 不劫持视角；transferPlayerControl 兼容旧契约且原子回滚）');
  const ctx = makeCtx({
    P: { playerInfo: { characterName: '朱由检', playerRole: 'emperor' } },
    _offVacateByCharId(charId, reason, tree) {
      const vacated = [];
      (tree || []).forEach((dept) => {
        (dept.positions || []).forEach((pos) => {
          if (pos.holderId === charId) {
            vacated.push(dept.name + '/' + pos.name);
            pos.holder = '';
            pos.holderId = '';
            pos.actualHolders = [];
            pos.actualCount = 0;
            pos.vacancyCount = 1;
          }
        });
      });
      return { ok: true, vacated };
    }
  });
  ctx.TM.FactionIndex = { rebuild() {} };
  load(ctx, 'tm-start-contracts.js');
  load(ctx, 'tm-start-world.js');
  load(ctx, 'tm-indices.js');
  load(ctx, 'tm-player-possess.js');

  ctx.GM = Object.assign(makeSimpleWorld(), {
    startContext: {
      schemaVersion: 'tm-start-context/1',
      playerFactionId: 'fac-ming',
      playerCharacterId: 'char-emp',
      currentPlayerCharacterId: 'char-emp',
      successions: []
    },
    nativeWorld: {
      schemaVersion: 'tm-native-world/1',
      enabled: true,
      authority: { roleKind: 'headOfState', characterId: 'char-emp', headTitle: '皇帝' },
      ruleset: { config: { government: { headOfStateTitle: '皇帝' } } },
      revokedAuthorityCharacters: []
    }
  });
  // 给储君安排一个官职以验证继位时照常注销
  ctx.GM.officeTree.push({
    name: '詹事府',
    positions: [{
      id: 'pos-zhanshi', name: '詹事', headCount: 1, establishedCount: 1, actualCount: 1, vacancyCount: 0,
      holder: '朱慈烺', holderId: 'char-heir', actualHolders: [{ id: 'char-heir', name: '朱慈烺' }]
    }],
    subs: []
  });

  // 玩家先附身延安知府张允登
  ok(ctx.TM.Player.possess('char-zhang').ok, 'player possesses 张允登');

  // 朝廷发生禅让：朱由检 → 朱慈烺（玩家此刻是延安知府，并非当事人）
  const seatRes = ctx.TM.Succession.succeedSeat({ world: ctx.GM, from: 'char-emp', to: 'char-heir', reason: 'abdication' });
  ok(seatRes.ok && seatRes.perspectiveChanged === false, 'TM.Succession.succeedSeat commits without hijacking perspective');
  const emp = ctx.GM.chars.find((c) => c.id === 'char-emp');
  const heir = ctx.GM.chars.find((c) => c.id === 'char-heir');
  const zhang = ctx.GM.chars.find((c) => c.id === 'char-zhang');
  ok(heir.title === '皇帝' && emp.title === '前任元首' && ctx.GM.facs[0].leaderId === 'char-heir', 'world seat, titles and faction leader updated');
  ok(ctx.GM.nativeWorld.authority.characterId === 'char-heir', 'nativeWorld.authority moved to new ruler');
  ok(ctx.GM.officeTree[2].positions[0].holder === '' && ctx.GM.officeTree[2].positions[0].vacancyCount === 1, 'heir vacated prior office');
  ok(ctx.GM.playerCharacterId === 'char-zhang' && ctx.TM.Player.getCharacter(ctx.GM) === zhang && zhang.isPlayer === true && !heir.isPlayer,
    'player remains 张允登 throughout world succession');

  // 玩家再附身新君朱慈烺，然后走传统 transferPlayerControl 禅让给朱慈炯
  ok(ctx.TM.Player.possess('char-heir').ok, 'player possesses new Emperor 朱慈烺');

  // 先验证失败回滚（剔除运行态缓存 _indices，其余世界与附身字段必须逐字段复原）
  const stripIndices = (g) => {
    const o = JSON.parse(jstr(g));
    delete o._indices;
    return o;
  };
  const snapBeforeFail = stripIndices(ctx.GM);
  ctx.TM.FactionIndex.rebuild = () => { throw new Error('boom-rollback'); };
  const failRes = ctx.TM.Succession.transferPlayerControl({ world: ctx.GM, from: 'char-heir', to: 'char-heir2', reason: 'abdication' });
  ctx.TM.FactionIndex.rebuild = () => {};
  ok(failRes.ok === false && failRes.reason === 'transaction-failed', 'failed transferPlayerControl reports transaction-failed');
  require('assert').deepStrictEqual(stripIndices(ctx.GM), snapBeforeFail);
  ok(true, 'failed transferPlayerControl rolls back all world + possession state atomically');

  // 正常禅让
  const okTransfer = ctx.TM.Succession.transferPlayerControl({ world: ctx.GM, from: 'char-heir', to: 'char-heir2', reason: 'abdication' });
  const heir2 = ctx.GM.chars.find((c) => c.id === 'char-heir2');
  ok(okTransfer.ok && okTransfer.perspectiveChanged === true, 'transferPlayerControl succeeds and hands off perspective');
  ok(ctx.GM.playerCharacterId === 'char-heir2' && ctx.TM.Player.getCharacter(ctx.GM) === heir2 && heir2.isPlayer === true && heir.isPlayer === false,
    'player perspective moved to 朱慈炯 after abdication');
}

async function testFivePlayerActionSelfMemories() {
  console.log('\n[6] 五处玩家所为入本人记忆（诏令 / 奏疏含乞休 / 鸿雁书信 / 问对 / 赶路）');
  const ctx = makeCtx({
    P: {
      time: { daysPerTurn: 30 },
      playerInfo: { characterName: '朱由检', characterId: 'char-emp', factionName: '大明' },
      officeConfig: { departments: [] }
    },
    getTSText() { return '崇祯元年二月'; },
    getCurrentGameDay() { return 35; },
    _getDaysPerTurn() { return 30; },
    calcLetterDays() { return 4; },
    _ltHerePlace() {
      const ch = ctx.TM.Player.getCharacter(ctx.GM);
      return (ch && ch.location) || '京师';
    },
    _isSameLocation(a, b) { return String(a || '').trim() === String(b || '').trim(); },
    findCharByName(n) { return (ctx.GM.chars || []).find((c) => c && c.name === n) || null; },
    renderLetterPanel() {},
    _memMarkIllegalPresenter() { return false; },
    _memorialSendReply() {},
    adjustCharacterLoyalty() {},
    FaceSystem: { changeFace() {} },
    LETTER_TYPES: { personal: { label: '私书' }, formal_edict: { label: '公文', formal: true } },
    LETTER_CIPHERS: { none: { label: '' } },
    LETTER_TOKENS: {},
    computeExecutionPipeline() { return { stages: [], summary: '' }; }
  });
  load(ctx, 'tm-indices.js');
  load(ctx, 'tm-mechanics-memory.js');
  load(ctx, 'tm-player-possess.js');
  load(ctx, 'tm-endturn-edict.js');
  load(ctx, 'tm-memorials.js');
  load(ctx, 'tm-hongyan-office.js');

  ctx.GM = makeSimpleWorld();
  // 切到延安知府张允登，验证五处玩家所为都写入「张允登」的记忆而非朱由检
  ok(ctx.TM.Player.possess('char-zhang').ok, 'possess 张允登 before testing 5 action memory paths');
  const emp = ctx.GM.chars.find((c) => c.id === 'char-emp');
  const zhang = ctx.GM.chars.find((c) => c.id === 'char-zhang');
  const sun = ctx.GM.chars.find((c) => c.id === 'char-sun');

  // 1) 下的令：processEdictEffects
  ctx.processEdictEffects('命安塞、保安两县开常平仓赈饥三千石', '政令');
  ok(Array.isArray(zhang._memory) && zhang._memory.some((m) => m.source === 'player_action' && m.type === 'edict' && /开常平仓/.test(m.event)),
    '1/5 edict recorded into possessed 张允登 memory');
  ok(!emp._memory || emp._memory.length === 0, 'edict did NOT leak into non-possessed Emperor memory');

  // 2) 批的文：_commitMemorialDecisions（通用批复 + 乞休）
  ctx.GM.memorials = [
    { id: 'mem-1', turn: 2, from: '孙承宗', title: '请拨辽饷疏', content: '关宁欠饷三月，请急拨银十万两', status: 'approved', reply: '准即筹拨' },
    { id: 'mem-2', turn: 2, from: '孙承宗', type: '乞休', title: '乞骸骨疏', content: '臣年老多病，恳请致仕', status: 'rejected', reply: '边事方殷，勉为朕留' }
  ];
  ctx._commitMemorialDecisions();
  ok(zhang._memory.some((m) => m.source === 'player_action' && m.type === 'memorial' && /请拨辽饷疏/.test(m.event)),
    '2a/5 general memorial disposition recorded into possessed 张允登 memory');
  ok(zhang._memory.some((m) => m.source === 'player_action' && m.type === 'memorial' && /慰留孙承宗乞休/.test(m.event)),
    '2b/5 乞休 memorial disposition recorded into possessed 张允登 memory');
  ok(Array.isArray(sun._memory) && sun._memory.length >= 2, 'target NPC 孙承宗 still received his own memorial memories');

  // 3) 写的信：sendLetter（顺便检验自检剔除的是当前附身的张允登，而非模板主角朱由检）
  ctx.sendLetter({ content: '延安旱蝗，敢请阁老在朝代陈缓征', targets: ['张允登', '孙承宗'], letterType: 'personal', urgency: 'urgent' });
  ok(Array.isArray(ctx.GM.letters) && ctx.GM.letters.length === 1 && ctx.GM.letters[0].to === '孙承宗',
    '3a/5 sendLetter self-filter dropped possessed 张允登 and dispatched to 孙承宗');
  ok(zhang._memory.some((m) => m.source === 'player_action' && m.type === 'letter' && /致书孙承宗/.test(m.event)),
    '3b/5 sent letter recorded into possessed 张允登 memory');

  // 4) 见的人：TM.Player.recordActionMemory 问对路径 + 校验 _noMirror 不双写
  const memCountBeforeWd = zhang._memory.length;
  const sunCountBeforeWd = sun._memory.length;
  ctx.NpcMemorySystem.remember('孙承宗', '私下促膝长谈——共议边防', '敬', 7, '张允登', { _noMirror: true });
  ctx.TM.Player.recordActionMemory(ctx.GM, {
    type: 'dialogue',
    emotion: '喜',
    importance: 7,
    related: '孙承宗',
    event: '与孙承宗私下深谈：共议关宁边防（对方答：当固守宁远）'
  });
  ok(zhang._memory.length === memCountBeforeWd + 1 && zhang._memory[zhang._memory.length - 1].type === 'dialogue' && zhang._memory[zhang._memory.length - 1].source === 'player_action',
    '4/5 audience dialogue recorded cleanly once into possessed 张允登 memory');
  ok(sun._memory.length === sunCountBeforeWd + 1, 'target NPC received single audience memory without reverse-mirror duplication');

  // 5) 走的路：真实 tm-npc-travel.js startJourneyFor（玩家本人启程记记忆，其他 NPC 启程不污染玩家记忆）
  const { dailyFixture } = require('./lib-npc-daily-fixture');
  const tc = dailyFixture();
  tc.load('tm-indices.js');
  tc.load('tm-mechanics-memory.js');
  tc.load('tm-player-possess.js');
  tc.GM.mapData.regions[0].geographicCenter = [116, 40];
  tc.GM.mapData.regions[0].neighbors = ['place-b'];
  tc.GM.mapData.regions[1].geographicCenter = [117, 40];
  tc.GM.mapData.regions[1].neighbors = ['place-a'];
  tc.TM.SimTime.ensure(tc.GM);
  const tEmp = tc.add('travel:emp', '朱由检', { regionId: 'place-a', mapRegionId: 'place-a', location: '城内', isPlayer: true });
  const tZhang = tc.add('travel:zhang', '张允登', { regionId: 'place-a', mapRegionId: 'place-a', location: '城内' });
  const tSun = tc.add('travel:sun', '孙承宗', { regionId: 'place-b', mapRegionId: 'place-b', location: '别处' });
  tc.GM.playerCharacterId = tEmp.id;
  tc.GM.playerInfo = { characterId: tEmp.id, characterName: tEmp.name };
  tc.GM.affinityMap = { [ ['张允登', '孙承宗'].sort().join('|') ]: 80 };

  ok(tc.TM.Player.possess(tZhang.id).ok, 'travel harness: possess 张允登');
  const D = tc.TM.NPC.DailyActivities;
  const startDay = D.day() + 14;
  // 先建一个双方会面计划，把会面地设在别处（place-b），使位于城内（place-a）的张允登必须启程赶路
  const mtgCmd = {
    actionId: 'possess:meeting',
    activityKind: 'meeting',
    targetId: tSun.id,
    meeting: { locationId: 'place-b', requestedStartDay: startDay, durationDays: 2, windowDays: 4 }
  };
  const mtgSub = D.submitHuman(D.ticket(tZhang, mtgCmd), mtgCmd);
  ok(mtgSub && mtgSub.outcome === 'submitted', '5a/5 submitted player meeting at remote place-b (' + (mtgSub && (mtgSub.outcome + ':' + (mtgSub.reason || ''))) + ')');
  const mtgPlan = D.get(mtgSub.planId);
  const adv = (days) => {
    tc.P.time.daysPerTurn = days;
    const iv = tc.TM.SimTime.prepare(tc.GM);
    tc.GM.turn++;
    tc.TM.SimTime.commit(tc.GM, iv);
    tc.TM.NPC.ActionLedger.advance(tc.GM);
  };
  adv(3);
  const accRes = tc.step(tSun, mtgPlan, 'respond', 'accept');
  ok(accRes.outcome === 'submitted', '5b/5 target accepted meeting (' + accRes.outcome + ':' + (accRes.reason || '') + ')');
  adv(3);
  // 张允登启程前往别处
  const depCmd = {
    actionId: 'possess:depart',
    planId: mtgPlan.id,
    phase: 'depart',
    expectedRevision: mtgPlan.localActivity.revision,
    termsVersion: mtgPlan.localActivity.termsVersion
  };
  const depRes = D.submitHuman(D.ticket(tZhang, depCmd), depCmd);
  ok(depRes && /^(started|submitted|completed)$/.test(depRes.outcome), '5c/5 possessed 张允登 departed via real tm-npc-travel startJourneyFor (' + (depRes && (depRes.outcome + ':' + (depRes.reason || ''))) + ')');
  ok(Array.isArray(tZhang._memory) && tZhang._memory.some((m) => m.source === 'player_action' && m.type === 'travel' && /别处|place-b/.test(m.event)),
    '5d/5 travel departure recorded into possessed 张允登 memory');
  ok(!tEmp._memory || tEmp._memory.length === 0, '5e/5 travel did NOT leak into Emperor memory');
  // 验证另一 NPC（孙承宗）单独赴甲地约见时不会污染当前附身角色张允登的记忆
  const zhangMemBeforeOther = tZhang._memory.length;
  const npcCmd = {
    actionId: 'possess:npc-meeting',
    activityKind: 'meeting',
    targetId: tEmp.id,
    meeting: { locationId: 'place-a', requestedStartDay: D.day() + 4, durationDays: 1, windowDays: 2 }
  };
  const npcSub = D.submitNPC(tSun, npcCmd);
  if (npcSub && npcSub.outcome === 'submitted') {
    const npcPlan = D.get(npcSub.planId);
    adv(1);
    tc.step(tEmp, npcPlan, 'respond', 'accept');
    adv(2);
  }
  ok(tZhang._memory.length === zhangMemBeforeOther, '5f/5 another NPC departing does NOT pollute possessed player memory');
}

async function testEnsouledPauseResume() {
  console.log('\n[7] §13.16 GM.ensouled 附身暂挂与离场恢复');
  // 数组格式
  const ctx1 = makeCtx({ P: {} });
  load(ctx1, 'tm-indices.js');
  load(ctx1, 'tm-player-possess.js');
  ctx1.GM = makeSimpleWorld();
  ctx1.GM.ensouled = [{ characterId: 'char-sun', sinceDay: 10 }];
  const snapArr = jstr(ctx1.GM);

  ok(ctx1.TM.Player.possess('char-sun').ok, 'possess ensouled character (array format)');
  ok(ctx1.GM.ensouled[0].pausedByPossession === true, 'ensouled entry paused during possession');
  ok(ctx1.TM.Player.possess('char-emp').ok, 'leave ensouled character');
  ok(!('pausedByPossession' in ctx1.GM.ensouled[0]), 'pausedByPossession cleared on leave');
  ok(jstr(ctx1.GM) === snapArr, 'ensouled array roundtrip is byte-for-byte zero diff');

  // 映射表格式
  const ctx2 = makeCtx({ P: {} });
  load(ctx2, 'tm-indices.js');
  load(ctx2, 'tm-player-possess.js');
  ctx2.GM = makeSimpleWorld();
  ctx2.GM.ensouled = { 'char-sun': { sinceDay: 10 } };
  const snapMap = jstr(ctx2.GM);

  ok(ctx2.TM.Player.possess('char-sun').ok && ctx2.GM.ensouled['char-sun'].pausedByPossession === true, 'ensouled map paused during possession');
  ok(ctx2.TM.Player.possess('char-emp').ok && jstr(ctx2.GM) === snapMap, 'ensouled map roundtrip is byte-for-byte zero diff');

  // 继位切人（fromSuccession: true）同样暂挂 ensouled
  ok(ctx2.TM.Player.possess('char-sun', { fromSuccession: true }).ok && ctx2.GM.ensouled['char-sun'].pausedByPossession === true,
    'fromSuccession possession still pauses target ensouled entry');

  // 被废前任元首（role 仍标「皇帝」）附身时不派生为在位元首
  const ctx3 = makeCtx({ P: {} });
  load(ctx3, 'tm-indices.js');
  load(ctx3, 'tm-player-possess.js');
  ctx3.GM = makeSimpleWorld();
  ctx3.GM.chars.push({ id: 'char-dep', name: '太上皇', role: '皇帝', _deposed: true, alive: true, faction: '明朝廷', factionId: 'fac-ming' });
  const depRes = ctx3.TM.Player.possess('char-dep');
  ok(depRes.ok && ctx3.GM.playerInfo && ctx3.GM.playerInfo.playerRole === 'character' && ctx3.GM.playerInfo.leaderIsPlayer === false,
    'possessing deposed former sovereign does not derive emperor playerRole or leaderIsPlayer');
}

(async function main() {
  await testPreconditions();
  await testRealOfficialScenariosZeroDiff();
  await testNativeWorldCrossFaction();
  await testPerPersonDraftsEnergyAndNewUI();
  await testDecoupledSuccession();
  await testFivePlayerActionSelfMemories();
  await testEnsouledPauseResume();
  console.log('\n[smoke-player-possess] PASS (' + passed + ' assertions)');
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
