#!/usr/bin/env node
'use strict';

// ============================================================
// smoke-perspective-infer.js — 阶段四 · 换 3「推演按视角」验收烟测
// 覆盖：
//   1. 三档身份词表隔离（元首 / 有官 / 无官，非元首档零帝王专称泄漏）
//   2. 三部官方真档（天启 / 绍宋 / 晚唐）上场两圈分配（50%/50%、总量不膨胀、
//      皇帝局重合、非皇帝局在位皇帝居天下圈首位、赋予人格不占常额、零副作用）
//   3. 皇帝局回归（提示词块零侵入、过滤零拦截、不污染 _personalAnnals）
//   4. 延安知府张允登连续三次推演（真档天启 + 确定性桩世界输出）：
//      - 提示词注入世界层/视角层与皇帝 AI 朝廷粗办
//      - 同府暗中克扣、江南密谋、辽东本地军务、禁中密议、模型夹带偷渡均被严格拦在年谱之外
//      - 本辖区赈灾、亲历详文、上官/皇帝回批与公开发布邸报准确落入年谱、粗办回执与 _chronicle
//   5. 新前端适配（select.gazette/personalAnnals/courtCoarseReceipts、bio.person）与存读档往返
// ============================================================

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const REPO = path.resolve(ROOT, '..');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'bundled-scenarios/manifest.json'), 'utf8'));
const SCENARIOS = (MANIFEST.entries || []).map((e) => ({
  key: e.id,
  file: path.join(REPO, e.source),
  label: e.name || e.id
}));

let passed = 0;
function check(cond, msg) {
  if (!cond) {
    console.error('[FAIL]', msg);
    process.exit(1);
  }
  passed++;
}

function loadKernelSandbox() {
  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Map,
    Set,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout,
    clearTimeout,
    initDataListeners() {}
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.TM = {};
  ctx.P = { conf: {}, ai: {}, time: { daysPerTurn: 30 } };
  ctx.GM = null;
  vm.createContext(ctx);

  const files = [
    'tm-sim-time.js',
    'tm-office-holder-state.js',
    'tm-indices.js',
    'tm-player-possess.js',
    'tm-seat.js',
    'tm-perspective-infer.js'
  ];
  for (const rel of files) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  return ctx;
}

function loadRealScenarioWorld(absPath) {
  const raw = JSON.parse(fs.readFileSync(absPath, 'utf8'));
  const chars = (raw.characters || raw.chars || []).map((c, idx) => {
    const copy = Object.assign({}, c);
    if (copy.id == null || !String(copy.id).trim()) copy.id = 'sc_ch_' + idx;
    return copy;
  });
  const facs = (raw.factions || raw.facs || []).map((f) => Object.assign({}, f));
  const playerFac = facs.find((f) => f && f.isPlayer) || facs[0] || null;
  const pi = Object.assign({}, raw.playerInfo || {});
  let playerChar = null;
  if (pi.characterId) playerChar = chars.find((c) => c && String(c.id) === String(pi.characterId));
  if (!playerChar && pi.characterName) playerChar = chars.find((c) => c && c.name === pi.characterName);
  if (!playerChar && playerFac && playerFac.leaderId) {
    playerChar = chars.find((c) => c && String(c.id) === String(playerFac.leaderId));
  }
  if (!playerChar) playerChar = chars.find((c) => c && (c.isPlayer || c.isEmperor || c.role === 'emperor')) || chars[0];
  if (playerChar) playerChar.isPlayer = true;

  const G = {
    sid: raw.id || path.basename(absPath),
    turn: 1,
    _gameDate: (raw.time && raw.time.startDate) || '元年正月',
    _capital: (raw.playerInfo && raw.playerInfo.capital) || (playerFac && playerFac.capital) || '京师',
    chars,
    facs,
    officeTree: JSON.parse(JSON.stringify(raw.officeTree || [])),
    adminHierarchy: JSON.parse(JSON.stringify(raw.adminHierarchy || {})),
    armies: JSON.parse(JSON.stringify(raw.armies || [])),
    families: JSON.parse(JSON.stringify(raw.families || {})),
    playerCharacterId: playerChar ? String(playerChar.id) : '',
    playerInfo: Object.assign({}, pi, {
      characterId: playerChar ? String(playerChar.id) : '',
      characterName: playerChar ? playerChar.name : (pi.characterName || ''),
      factionId: playerFac ? String(playerFac.id) : (pi.factionId || ''),
      factionName: playerFac ? playerFac.name : (pi.factionName || ''),
      playerRole: pi.playerRole || 'emperor'
    }),
    _chronicle: [],
    shijiHistory: [],
    qijuHistory: [],
    clock: { day: 1, inferenceSeq: 0, speed: 0 }
  };
  return { G, raw, playerChar, playerFac };
}

function attachYananPrefect(G, playerFac) {
  const prefectId = 'prefect_yanan_zyd';
  const prefect = {
    id: prefectId,
    name: '张允登',
    alive: true,
    age: 42,
    gender: '男',
    faction: (playerFac && playerFac.name) || '大明',
    factionId: (playerFac && playerFac.id) || '',
    officialTitle: '延安知府',
    title: '延安知府',
    location: '延安',
    learning: '进士',
    family: '张氏',
    personality: '干练持重·忧民务实',
    bio: '万历进士，出守延安府。'
  };
  const baoanMag = {
    id: 'county_baoan_li',
    name: '李保明',
    alive: true,
    age: 38,
    faction: prefect.faction,
    factionId: prefect.factionId,
    officialTitle: '保安知县',
    title: '保安知县',
    location: '延安',
    personality: '贪鄙徇私'
  };
  const ansaiMag = {
    id: 'county_ansai_wang',
    name: '王安正',
    alive: true,
    age: 35,
    faction: prefect.faction,
    factionId: prefect.factionId,
    officialTitle: '安塞知县',
    title: '安塞知县',
    location: '延安',
    personality: '谨守奉公'
  };
  G.chars.push(prefect, baoanMag, ansaiMag);

  // 确保陕西巡抚（胡廷宴）存在，用于验证上官关系
  let gov = G.chars.find((c) => c && c.name === '胡廷宴');
  if (!gov) {
    gov = {
      id: 'gov_shaanxi_hty',
      name: '胡廷宴',
      alive: true,
      faction: prefect.faction,
      factionId: prefect.factionId,
      officialTitle: '陕西巡抚',
      title: '陕西巡抚',
      location: '西安',
      personality: '苟安避事'
    };
    G.chars.push(gov);
  }

  // 在官制树中挂入延安府署节点与属官关系（确保 TM.Seat.of 从官制树在任记录读取）
  G.officeTree = G.officeTree || [];
  G.officeTree.push({
    id: 'dept_yanan_fu',
    name: '延安府署',
    jurisdiction: '延安',
    positions: [
      {
        id: 'pos_yanan_zhifu',
        name: '延安知府',
        rank: '正四品',
        holderId: prefectId,
        holder: '张允登',
        actualHolders: [{ characterId: prefectId, name: '张允登' }],
        jurisdiction: '延安',
        superior: gov.name,
        superiorId: String(gov.id),
        powers: ['征税', '刑名', '营造']
      },
      {
        id: 'pos_baoan_zhixian',
        name: '保安知县',
        rank: '正七品',
        holderId: baoanMag.id,
        holder: baoanMag.name,
        actualHolders: [{ characterId: baoanMag.id, name: baoanMag.name }],
        jurisdiction: '延安',
        superior: '张允登',
        superiorId: prefectId,
        powers: ['征税']
      },
      {
        id: 'pos_ansai_zhixian',
        name: '安塞知县',
        rank: '正七品',
        holderId: ansaiMag.id,
        holder: ansaiMag.name,
        actualHolders: [{ characterId: ansaiMag.id, name: ansaiMag.name }],
        jurisdiction: '延安',
        superior: '张允登',
        superiorId: prefectId,
        powers: ['征税']
      }
    ]
  });

  return { prefect, baoanMag, ansaiMag, gov };
}

async function run() {
  const ctx = loadKernelSandbox();
  const PI = ctx.TM.PerspectiveInfer;
  const Seat = ctx.TM.Seat;
  const Player = ctx.TM.Player;

  // ── 1. 三档身份词表与防泄漏验证 ──
  const vSov = PI.vocab('sovereign');
  const vOff = PI.vocab('official');
  const vUn = PI.vocab('unofficial');
  check(vSov.isSovereign === true && vSov.selfPronoun === '朕' && vSov.recordKind === 'state_annal', 'sovereign vocab valid');
  check(vOff.isSovereign === false && vOff.recordKind === 'personal_annal' && vOff.deskLabel === '公案', 'official vocab valid');
  check(vUn.isSovereign === false && vUn.recordKind === 'personal_annal' && vUn.deskLabel === '书案', 'unofficial vocab valid');
  check(PI.checkVocabIsolation(vOff).ok, 'official vocab has zero sovereign-only terms');
  check(PI.checkVocabIsolation(vUn).ok, 'unofficial vocab has zero sovereign-only terms');

  const officeSamples = [
    { post: '延安知府', expectSelf: '本府', expectAddr: '府尊' },
    { post: '陕西巡抚', expectSelf: '本部堂', expectAddr: '抚台' },
    { post: '辽东总兵', expectSelf: '本镇', expectAddr: '将军' },
    { post: '保安知县', expectSelf: '本县', expectAddr: '县尊' },
    { post: '礼部主事', expectSelf: '本官', expectAddr: '大人' }
  ];
  for (const s of officeSamples) {
    const fakeSeat = { tier: 'official', ruler: false, offices: [{ post: s.post }], character: { officialTitle: s.post } };
    const v = PI.vocab(fakeSeat);
    check(v.selfPronoun === s.expectSelf && v.addressToPlayer === s.expectAddr, `official pronoun/address for ${s.post}`);
    check(PI.checkVocabIsolation(v).ok, `no sovereign leak for ${s.post}`);
  }
  const studentVocab = PI.vocab({ tier: 'unofficial', ruler: false, offices: [], origin: { tier: '生员', gentry: true }, character: {} });
  check(studentVocab.selfPronoun === '生员' && studentVocab.addressToPlayer === '先生' && PI.checkVocabIsolation(studentVocab).ok, 'unofficial student vocab clean');

  // ── 2. 三部官方真档：两圈选人、总量不膨胀、皇帝NPC首位、零副作用 ──
  for (const sc of SCENARIOS) {
    const { G, playerChar } = loadRealScenarioWorld(sc.file);
    ctx.GM = G;
    ctx.P.playerInfo = JSON.parse(JSON.stringify(G.playerInfo));
    if (typeof ctx.buildIndices === 'function') ctx.buildIndices();

    const snapBefore = JSON.stringify(G);

    // 2a. 皇帝局回归
    const sovCast = PI.selectCast(G, { quota: 12 });
    check(sovCast.merged === true && sovCast.mode === 'sovereign', `${sc.label} sovereign cast merged`);
    check(sovCast.combined.length > 0 && sovCast.combined.length <= 12, `${sc.label} sovereign cast bounded <= 12`);
    check(sovCast.emperorNpc === null, `${sc.label} sovereign has no external emperorNpc`);
    check(PI.isSovereignMode(G) === true, `${sc.label} isSovereignMode true for emperor`);
    check(PI.shouldSkipSovereignOnly(G, 'harem') === false, `${sc.label} sovereign does not skip harem`);
    const sovPrompt = PI.buildPromptBlock(G, { quota: 12 });
    check(sovPrompt.isSovereign === true && sovPrompt.tpBlock === '' && sovPrompt.sysBlock === '' && sovPrompt.sc1dBlock === '', `${sc.label} sovereign prompt blocks untouched/empty`);
    const sovApply = PI.applyPerspectiveOutcome(G, { events: [{ title: '国事', text: '照旧' }] });
    check(sovApply.applied === false && sovApply.mode === 'sovereign', `${sc.label} sovereign applyPerspectiveOutcome no-op`);
    check(!G._personalAnnals, `${sc.label} sovereign does not create _personalAnnals`);

    // 2b. 选一名非皇帝在册活人测两圈选人（不修改存档，验证只读无副作用）
    const nonRuler = G.chars.find((c) => {
      if (!c || c.alive === false || c.dead || String(c.id) === String(playerChar.id)) return false;
      const st = Seat.of(c, G);
      return st && !st.ruler && st.tier === 'official';
    }) || G.chars.find((c) => c && c.alive !== false && String(c.id) !== String(playerChar.id));
    check(!!nonRuler, `${sc.label} found non-ruler character`);

    const offCast = PI.selectCast(G, { actor: nonRuler.id, quota: 12, nearRatio: 0.5 });
    check(offCast.merged === false, `${sc.label} non-ruler cast split into two rings`);
    check(offCast.combined.length <= 12 && offCast.combined.length > 0, `${sc.label} non-ruler cast does not bloat (${offCast.combined.length} <= 12)`);
    check(offCast.near.length + offCast.realm.length === offCast.combined.length, `${sc.label} near+realm == combined`);
    const nearSet = new Set(offCast.near.map((x) => x.id));
    check(offCast.realm.every((x) => !nearSet.has(x.id)), `${sc.label} near and realm disjoint`);
    check(offCast.emperorNpc && offCast.emperorNpc.id === String(playerChar.id), `${sc.label} emperorNpc identified as reigning sovereign (${playerChar.name})`);
    check(offCast.realm.length > 0 && offCast.realm[0].id === String(playerChar.id), `${sc.label} emperorNpc occupies realm[0] highest priority`);

    // 2c. 零副作用验证
    check(JSON.stringify(G) === snapBefore, `${sc.label} selectCast/buildPromptBlock zero side-effects on GM`);
  }

  // ── 3. 赋予人格不占两圈常额（§13.16）──
  const tqEntry = SCENARIOS.find((s) => /tianqi/i.test(s.key)) || SCENARIOS[0];
  const { G: tqG, playerChar: chongzhen, playerFac: mingFac } = loadRealScenarioWorld(tqEntry.file);
  ctx.GM = tqG;
  ctx.P.playerInfo = JSON.parse(JSON.stringify(tqG.playerInfo));
  const { prefect, baoanMag, gov } = attachYananPrefect(tqG, mingFac);
  if (typeof ctx.buildIndices === 'function') ctx.buildIndices();

  tqG.ensouled = [{ id: baoanMag.id, day: 1 }];
  const ensCast = PI.selectCast(tqG, { actor: prefect.id, quota: 12 });
  check(ensCast.ensouled.some((x) => x.id === baoanMag.id), 'ensouled actor tracked separately');
  check(ensCast.combined.length <= 12, 'two-ring quota stays <= 12 with ensouled present');
  delete tqG.ensouled;

  // ── 4. 核心验收：附身延安知府张允登，连续 3 次推演 ──
  const posRes = Player.possess(prefect.id, { world: tqG });
  check(posRes && posRes.ok === true, 'TM.Player.possess to YanAn prefect succeeded: ' + JSON.stringify(posRes));
  check(PI.isSovereignMode(tqG) === false, 'isSovereignMode false after possessing prefect');
  check(PI.shouldSkipSovereignOnly(tqG, 'harem') === true, 'non-sovereign skips harem');
  check(PI.shouldSkipSovereignOnly(tqG, 'court_meter') === true, 'non-sovereign skips court_meter');
  check(PI.shouldSkipSovereignOnly(tqG, 'sovereign_shiji') === true, 'non-sovereign skips sovereign_shiji');

  const yananSeat = Seat.of(null, tqG);
  check(yananSeat && yananSeat.tier === 'official' && yananSeat.ruler === false, 'YanAn prefect seat is official non-ruler');
  check(yananSeat.charges.regions.some((r) => (r.name || r).indexOf('延安') >= 0), 'YanAn prefect seat holds YanAn jurisdiction');

  const pBlock = PI.buildPromptBlock(tqG, { quota: 12 });
  const pFrame = PI.promptActionFraming(tqG, { seat: yananSeat });
  check(!pBlock.isSovereign && pBlock.vocab.selfPronoun === '本府', 'prompt block uses 本府 for YanAn prefect');
  check(pBlock.emperorNpc && pBlock.emperorNpc.name === chongzhen.name, 'prompt block identifies 朱由检 as AI emperor NPC');
  check(pBlock.sysBlock.indexOf('朝廷粗办') >= 0 && pBlock.sysBlock.indexOf('本人年谱') >= 0, 'sysBlock declares 朝廷粗办 and 本人年谱');
  check(pBlock.sysBlock.indexOf('近圈') >= 0 && pBlock.sysBlock.indexOf('天下圈') >= 0, 'sysBlock lists two-ring cast');
  check(pBlock.cast.near.some((x) => x.name === gov.name || x.name === baoanMag.name), 'near circle includes superior or subordinate');
  check(pBlock.cast.realm[0].name === chongzhen.name, 'realm[0] is 朱由检');
  check(pFrame && pFrame.basisA.indexOf('君主本回合') < 0 && pFrame.innerVoiceLine.indexOf('本府') >= 0, 'promptActionFraming removes sovereign framing');

  // 3 次确定性桩推演（每次混入本辖区/本人/回批/邸报 + 多种严禁泄漏的暗事/远方私事）
  const stubPasses = [
    {
      turn: 1,
      day: 10,
      dateText: '天启七年九月初十',
      seq: 1,
      sc1: {
        turn_summary: '延安开仓赈济，朝廷粗办批复各省灾报',
        events: [
          { title: '延安开仓赈灾', text: '张允登开常平仓三千石，分赈安塞、保安两县饥民。', region: '延安', actor: '张允登', source: '亲历' },
          { title: '保安暗中克扣赈粮', text: '李保明暗中克扣三成赈粮九百石，仅与户书共知。', region: '延安', visibility: 'secret', knownBy: [baoanMag.id, 'clerk_baoan'] },
          { title: '江南盐商私贿阉党', text: '扬州盐商密谋行贿京中阉党以保引额。', region: '江南', visibility: 'secret' }
        ],
        court_coarse_decisions: [
          {
            actor: chongzhen.name,
            topic: '陕北旱灾请赈',
            decision: '命户部核议陕北赈务，暂准各府动支常平仓济民。',
            target: '延安',
            reply_to_player: '延安知府张允登所报灾情已悉，准动常平仓，辽饷不得擅缓。',
            gazette_headline: '中枢明发陕北赈务批示',
            public: true,
            importance: '急'
          }
        ],
        gazette_items: [
          { title: '京师邸报·严饬吏治', text: '朝廷明发上谕，饬令各省督抚查核秋粮亏欠。', source: '邸报', importance: '议' }
        ],
        personal_annal: {
          title: '九月初十·延安开仓与接奉回批',
          entries: [
            { title: '开仓放粮', text: '本府开常平仓三千石发往安塞、保安两县。', source: '亲历' },
            { title: '详文申省', text: '具详陕西巡抚胡廷宴，请缓征本季辽饷。', source: '公文' }
          ]
        }
      }
    },
    {
      turn: 2,
      day: 25,
      dateText: '天启七年九月廿五',
      seq: 2,
      sc1: {
        turn_summary: '巡抚驳回缓征，朝廷粗办惩治魏党余孽',
        events: [
          { title: '陕西巡抚驳回详文', text: '胡廷宴回批：府库自筹，辽饷不得缓。', region: '延安', to: '张允登', from: '胡廷宴', source: '回批' },
          { title: '辽东边军内部换防', text: '宁远前屯守军夜间轮换防务，尚未报京。', region: '辽东', visibility: 'local' },
          { title: '禁中私议撤换阁臣', text: '宫中夜议撤换内阁首辅人选。', type: '禁中密议', knownBy: [String(chongzhen.id), 'eunuch_wang'] }
        ],
        court_coarse_decisions: [
          {
            actor: chongzhen.name,
            topic: '惩治阉党逆案',
            decision: '下旨查抄逆党家产，通告各直省遵行。',
            target: '天下各省',
            gazette_headline: '朝廷明发查办阉党上谕',
            public: true,
            importance: '急'
          }
        ],
        personal_annal: {
          title: '九月廿五·抚台驳回缓征与闻邸报',
          entries: [
            { title: '接抚台批驳', text: '胡抚台批驳缓征详文，令本府自筹赈银。', source: '回批' }
          ]
        }
      }
    },
    {
      turn: 3,
      day: 45,
      dateText: '天启七年十月十五',
      seq: 3,
      sc1: {
        turn_summary: '延安贴出暂缓催科告示，朝廷粗办准拨陕北协饷',
        events: [
          { title: '延安出榜安民', text: '延安府城贴出告示，抚慰饥民并整饬粮站。', region: '延安', actor: '张允登', source: '亲历' }
        ],
        court_coarse_decisions: [
          {
            actor: chongzhen.name,
            topic: '拨发陕北协赈银',
            decision: '准户部拨银三万两协济陕西，令巡抚督发延安诸府。',
            target: '张允登',
            reply_to_player: '准拨协赈银，着延安府实报核销，毋得冒滥。',
            gazette_headline: '户部奉旨拨银协赈陕北',
            public: true,
            importance: '议'
          }
        ],
        // 故意在模型 personal_annal 中夹带两条绝不该被延安知府知道的暗事/远方私事，验证代码闸门拦截
        personal_annal: {
          title: '十月十五·延安安民与奉拨协赈',
          entries: [
            { title: '城中贴榜安民', text: '本府出榜安抚流民，核查常平仓余粮。', source: '亲历' },
            { title: '松江私铸暗桩', text: '松江豪族密谋私铸铜钱。', region: '松江', visibility: 'secret' },
            { title: '广东市舶私账', text: '广州海商暗中分赃市舶银。', region: '广州' }
          ]
        }
      }
    }
  ];

  const FORBIDDEN_LEAKS = ['克扣', '江南盐商', '辽东边军', '禁中私议', '松江私铸', '广东市舶'];

  for (const pass of stubPasses) {
    tqG.turn = pass.turn;
    tqG.clock.day = pass.day;
    tqG.clock.inferenceSeq = pass.seq;
    tqG._gameDate = pass.dateText;

    // 验证 sc1d 喂入前 filterWorldFactsForSeat 就已拦掉暗事与他处私事
    const filt = PI.filterWorldFactsForSeat(tqG, pass.sc1, { seat: yananSeat, cast: pBlock.cast });
    const filtJson = JSON.stringify(filt.filtered);
    if (pass.turn === 1) {
      check(filt.blockedCount >= 2, 'pass 1 filterWorldFactsForSeat blocks secret baoan & jiangnan');
      check(filtJson.indexOf('克扣') < 0 && filtJson.indexOf('江南盐商') < 0, 'pass 1 filtered facts contain zero secrets');
    }
    if (pass.turn === 2) {
      check(filt.blockedCount >= 2, 'pass 2 filterWorldFactsForSeat blocks liaodong local & palace secret');
      check(filtJson.indexOf('辽东边军') < 0 && filtJson.indexOf('禁中私议') < 0, 'pass 2 filtered facts contain zero distant/palace secrets');
    }

    // 落账
    const res = PI.applyPerspectiveOutcome(tqG, pass.sc1, {
      seat: yananSeat,
      cast: pBlock.cast,
      turn: pass.turn,
      day: pass.day,
      dateText: pass.dateText,
      inferenceSeq: pass.seq
    });
    check(res.applied === true && res.mode === 'official', `pass ${pass.turn} applyPerspectiveOutcome applied`);
    check(res.receiptsAdded.length >= 1, `pass ${pass.turn} recorded AI emperor court coarse receipt`);
    check(res.gazettesAdded.length >= 1, `pass ${pass.turn} published court gazette to _chronicle`);

    // 幂等重入校验（fallbackOnly 不覆盖已写的结构化年谱，也不重复发邸报）
    const dupRes = PI.applyPerspectiveOutcome(tqG, { turn_summary: '兜底文本' }, {
      seat: yananSeat,
      turn: pass.turn,
      day: pass.day,
      dateText: pass.dateText,
      inferenceSeq: pass.seq,
      fallbackOnly: true
    });
    check(dupRes.applied === false && dupRes.reason === 'already_recorded', `pass ${pass.turn} fallbackOnly idempotent`);
  }

  const annals = PI.getPersonalAnnals(tqG, prefect.id);
  check(annals.length === 3, `YanAn prefect has exact 3 personal annal entries after 3 passes (got ${annals.length})`);
  check(tqG.shijiHistory.length === 0, 'non-sovereign mode did NOT pollute imperial GM.shijiHistory');

  const annalsText = JSON.stringify(annals);
  for (const leak of FORBIDDEN_LEAKS) {
    check(annalsText.indexOf(leak) < 0, `personal annals strictly zero-leak for "${leak}"`);
  }
  check(annalsText.indexOf('开仓') >= 0, 'personal annals recorded YanAn granary relief');
  check(annalsText.indexOf('胡廷宴') >= 0 || annalsText.indexOf('胡抚台') >= 0, 'personal annals recorded superior reply');
  check(annalsText.indexOf('阉党') >= 0, 'personal annals received public gazette on court decree');
  check(annalsText.indexOf('协赈') >= 0, 'personal annals recorded pass 3 relief reply');
  check(annals[2].filteredCount >= 2, 'pass 3 blocked both smuggled entries inside personal_annal');

  const receipts = PI.getCourtCoarseReceipts(tqG);
  check(receipts.length === 3, `exact 3 AI emperor court coarse receipts recorded (got ${receipts.length})`);
  check(receipts.every((r) => r.emperorName === chongzhen.name && r.source === 'court_coarse'), 'all court coarse receipts attributed to AI emperor 朱由检');

  // ── 5. 新前端适配（bio.js / select.js）与存读档往返 ──
  const savedJson = JSON.stringify(tqG);
  const reloadedG = JSON.parse(savedJson);
  check(PI.getPersonalAnnals(reloadedG, prefect.id).length === 3, 'save/load roundtrip preserves _personalAnnals');
  check(PI.getCourtCoarseReceipts(reloadedG).length === 3, 'save/load roundtrip preserves _courtCoarseReceipts');
  check(reloadedG._chronicle.length >= 4, 'save/load roundtrip preserves published 邸报 in _chronicle');

  // ESM 导入新前端适配器验证
  globalThis.window = {
    GM: reloadedG,
    P: ctx.P,
    TM: ctx.TM,
    TMZhi: {
      __parts: {
        adaptChar: (c) => Object.assign({ career: [], arcs: [], memory: [], relationships: [], impressions: [], bloodRelatives: [] }, c)
      }
    },
    addEventListener() {},
    removeEventListener() {}
  };
  const selectMod = await import(pathToFileURL(path.join(ROOT, 'ui/adapter/select.js')).href);
  const bioMod = await import(pathToFileURL(path.join(ROOT, 'ui/adapter/bio.js')).href);

  const uiGazettes = selectMod.gazette(50, { outer: true });
  check(uiGazettes.length >= 4, `UI select.gazette(outer=true) shows all court coarse 邸报 (${uiGazettes.length})`);
  check(uiGazettes.some((g) => g.title.indexOf('陕北赈务') >= 0 && g.sealed === ''), 'UI gazette unsealed for court coarse public decree');
  check(uiGazettes.some((g) => g.title.indexOf('阉党') >= 0 && g.sealed === ''), 'UI gazette unsealed for imperial decree on 邸报');

  const uiAnnals = selectMod.personalAnnals(prefect.id);
  check(uiAnnals.length === 3, 'UI select.personalAnnals returns all 3 entries');
  check(selectMod.courtCoarseReceipts().length === 3, 'UI select.courtCoarseReceipts returns all 3 receipts');

  const uiBio = bioMod.person('张允登');
  const annalCareerRows = uiBio.career.filter((r) => r.tag === '年谱');
  check(annalCareerRows.length === 3, `UI bio.person('张允登').career includes 3 年谱 rows (got ${annalCareerRows.length})`);
  check(uiBio.personalAnnals.length === 3, 'UI bio.person exposes personalAnnals');
  const uiBioText = JSON.stringify(uiBio.career);
  for (const leak of FORBIDDEN_LEAKS) {
    check(uiBioText.indexOf(leak) < 0, `UI bio career has zero leak for "${leak}"`);
  }

  // 切回皇帝朱由检后恢复元首模式，且张允登年谱不丢
  const backRes = Player.possess(chongzhen.id, { world: tqG });
  check(backRes && backRes.ok === true, 'possess back to emperor succeeded');
  check(PI.isSovereignMode(tqG) === true, 'emperor mode restored after switching back');
  check(PI.getPersonalAnnals(tqG, prefect.id).length === 3, 'YanAn prefect personal annals preserved after switching back');

  // ── 6. 真实管线步（tm-endturn-pipeline-steps.js post-ai-edict）端到端接线验证 ──
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-endturn-pipeline-steps.js'), 'utf8'), ctx, { filename: 'tm-endturn-pipeline-steps.js' });
  const postStep = (ctx.TM.Endturn && ctx.TM.Endturn.PipelineSteps && ctx.TM.Endturn.PipelineSteps.list || []).find((s) => s && s.name === 'post-ai-edict');
  check(!!postStep && typeof postStep.fn === 'function', 'loaded real post-ai-edict pipeline step');

  // 6a. 皇帝视角跑 post-ai-edict：不写 _personalAnnals，允许 TyrantActivitySystem
  let tyrantCalled = 0;
  ctx.TyrantActivitySystem = { applyEffects: (arr) => { tyrantCalled += arr.length; return { ok: true }; } };
  const empPipeCtx = {
    input: { tyrantActivities: [{ id: 't1' }] },
    prompt: { perspective: PI.buildPromptBlock(tqG, { quota: 12 }) },
    results: { sc1: { events: [{ title: '朝堂例会', text: '皇帝临朝听政' }] }, aiResult: {} }
  };
  await postStep.fn(empPipeCtx);
  check(tyrantCalled === 1, 'sovereign post-ai-edict still runs TyrantActivitySystem');
  check(empPipeCtx.results.perspectiveOutcome && empPipeCtx.results.perspectiveOutcome.applied === false, 'sovereign post-ai-edict leaves personalAnnals untouched');

  // 6b. 附身延安知府跑 post-ai-edict：跳过 TyrantActivitySystem，并直接把朝廷粗办与过滤后的年谱落账
  Player.possess(prefect.id, { world: tqG });
  tqG.turn = 4;
  tqG.clock.day = 60;
  tqG.clock.enabled = true;
  tqG.clock.inferenceSeq = 17;
  tqG._gameDate = '天启七年十一月初一';
  const offPipeCtx = {
    input: { tyrantActivities: [{ id: 't2' }] },
    prompt: { perspective: PI.buildPromptBlock(tqG, { quota: 12 }) },
    results: {
      sc1: {
        turn_summary: '延安冬赈收尾',
        events: [
          { title: '延安施粥冬赈', text: '延安城内设粥厂济民。', region: '延安', actor: '张允登', source: '亲历' },
          { title: '太原私卖军械', text: '晋商暗中走私军械出塞。', region: '太原', visibility: 'secret' }
        ],
        court_coarse_decisions: [
          { actor: chongzhen.name, topic: '岁末核销', decision: '令各省巡抚依限呈报岁末赈销册。', target: '各省', gazette_headline: '岁末赈销核查明发', public: true }
        ]
      },
      aiResult: {}
    }
  };
  await postStep.fn(offPipeCtx);
  check(tyrantCalled === 1, 'non-sovereign post-ai-edict skips TyrantActivitySystem');
  check(offPipeCtx.results.perspectiveOutcome && offPipeCtx.results.perspectiveOutcome.applied === true, 'non-sovereign post-ai-edict applied perspective outcome');
  const annals4 = PI.getPersonalAnnals(tqG, prefect.id);
  const nativeDay = ctx.TM.SimTime.now(tqG);
  check(annals4.length === 4, `post-ai-edict appended 4th annal entry (got ${annals4.length})`);
  check(annals4[3].turn === 4 && annals4[3].inferenceSeq === 17 && annals4[3].day === nativeDay,
    'ordinary clock-enabled inference retains its original clock sequence, independent of turn');
  const clockFallback = PI.applyPerspectiveOutcome(tqG, {turn_summary:'不能替换日钟年谱'}, {turn:4,fallbackOnly:true});
  check(clockFallback.reason === 'already_recorded' && PI.getPersonalAnnals(tqG,prefect.id).length === 4,
    'existing clock-enabled history fallback reuses the same record');
  check(JSON.stringify(annals4[3]).indexOf('延安施粥') >= 0 && JSON.stringify(annals4[3]).indexOf('太原私卖') < 0, 'post-ai-edict kept local winter relief and blocked Taiyuan secret');

  // ── 7. 查漏补缺回归：seat.offices[].title 优先于 character.officialTitle，且识别中文「皇帝」/原生 headOfState ──
  const fakeSeat = {
    tier: 'official',
    ruler: false,
    character: { id: 'char-test-off', name: '试官甲', officialTitle: '旧虚衔太保', title: '旧虚衔太保' },
    offices: [{ dept: '户部', title: '户部左侍郎', rank: '正三品', local: false }],
    charges: { regions: [], circuits: [], armies: [], treasuries: [], offices: [], subordinates: [] },
    location: { text: '京师' },
    constraints: [],
    accountability: { superiors: [] },
    faction: { id: 'f1', name: '明朝廷' }
  };
  const blk7 = PI.buildPromptBlock(tqG, { seat: fakeSeat, quota: 6 });
  check(blk7.sysBlock.indexOf('户部·户部左侍郎') >= 0, 'buildPromptBlock reads seat.offices[].title (not undefined .post)');
  const frm7 = PI.promptActionFraming(tqG, { seat: fakeSeat });
  check(frm7 && frm7.basisA.indexOf('户部左侍郎') >= 0 && frm7.basisA.indexOf('旧虚衔太保') < 0, 'promptActionFraming uses seat.offices[0].title over stale officialTitle');
  const out7 = PI.applyPerspectiveOutcome(tqG, { events: [{ title: '户部清账', text: '户部核对岁入。', actor: '试官甲', source: '亲历' }] }, { seat: fakeSeat, turn: 5, inferenceSeq: 5 });
  check(out7 && out7.annal && out7.annal.office === '户部左侍郎', 'applyPerspectiveOutcome records seat.offices[0].title as annal.office');

  const zhEmpWorld = {
    facs: [{ id: 'f-zh', name: '大明', isPlayer: true }],
    chars: [
      { id: 'c-self', name: '边将', alive: true, factionId: 'f-zh', faction: '大明' },
      { id: 'c-zh-emp', name: '崇祯', alive: true, role: '皇帝', factionId: 'f-zh', faction: '大明', location: '京师' }
    ]
  };
  const foundZhEmp = PI.findEmperorNpc(zhEmpWorld, { tier: 'official', ruler: false, character: zhEmpWorld.chars[0], faction: { id: 'f-zh', name: '大明' } });
  check(foundZhEmp && foundZhEmp.id === 'c-zh-emp', 'findEmperorNpc recognizes Chinese role="皇帝"');

  console.log(`[smoke-perspective-infer] PASS (${passed} checks)`);
}

run().catch((err) => {
  console.error('[smoke-perspective-infer] FATAL:', err);
  process.exit(1);
});
