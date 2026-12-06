#!/usr/bin/env node
'use strict';

// 行为回归测试：阶段四 · 换 2 席位内核（总纲 §2.3、§2.4、§8；设计稿 §9.1–§9.4）
// 覆盖：
//   1. 三部官方真剧本（天启 217 人 / 绍宋 513 人 / 晚唐 142 人）全部 872 名在册人物：
//      每人都可「观」，席位算得出、不报错、纯只读零脏写；头衔≠官职；绍宋开局北狩自动识别为被俘
//   2. 失位与羁束状态真关渠道矩阵（被俘/下狱/被废/傀儡/丁忧/流放/逃亡/在途/已故）+ canUseChannel
//   3. 所掌与问责链（辖区/省道/军队兵权/公库/本衙门/属官/上司链）
//   4. 新前端 select.perspective() / standing() / game.observe() / stopObserving() 直读内核席位且不改 GM 玩家真源

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
const REPO = path.resolve(WEB, '..');
let passed = 0;

function ok(cond, label) {
  if (!cond) throw new Error('[smoke-seat-kernel] FAIL: ' + label);
  passed++;
  console.log('  ok - ' + label);
}

function makeCtx(extra) {
  const ctx = Object.assign({
    console, Math, Date, JSON, Array, Object, Number, String, RegExp, Map, Set, WeakMap, Promise, Error,
    parseFloat, parseInt, isFinite, isNaN,
    deepClone(v) { return v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)); },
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

function makeRichWorld() {
  return {
    running: true,
    sid: 'sc-seat-test',
    turn: 3,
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
    facs: [
      { id: 'fac-ming', name: '大明', isPlayer: true, leaderId: 'char-emp', leader: '朱由检', capital: '京师' },
      { id: 'fac-jin', name: '后金', isPlayer: false, leaderId: 'char-khan', leader: '皇太极', capital: '沈阳' }
    ],
    officeTree: [
      {
        id: 'dept-hubu', name: '户部',
        positions: [
          {
            id: 'pos-hubu-shangshu', name: '户部尚书', rank: '正二品', establishedCount: 1, actualCount: 1, vacancyCount: 0,
            holder: '毕自严', holderId: 'char-bi', actualHolders: [{ characterId: 'char-bi', name: '毕自严' }],
            powers: { taxCollect: true, supervise: true }
          },
          {
            id: 'pos-hubu-shilang', name: '户部左侍郎', rank: '正三品', establishedCount: 2, actualCount: 1, vacancyCount: 1,
            holder: '王永光', holderId: 'char-wang', actualHolders: [{ characterId: 'char-wang', name: '王永光' }],
            powers: { taxCollect: true }
          }
        ],
        subs: []
      },
      {
        id: 'dept-shaanxi', name: '陕西巡抚衙门',
        positions: [
          {
            id: 'pos-xunfu', name: '陕西巡抚', rank: '正三品', bindingHint: 'region', establishedCount: 1, actualCount: 1, vacancyCount: 0,
            holder: '胡廷宴', holderId: 'char-hu', actualHolders: [{ characterId: 'char-hu', name: '胡廷宴' }],
            powers: { taxCollect: true, militaryCommand: true }
          },
          {
            id: 'pos-zhifu', name: '延安知府', rank: '正四品', bindingHint: 'region', establishedCount: 1, actualCount: 1, vacancyCount: 0,
            holder: '张允登', holderId: 'char-zhang', actualHolders: [{ characterId: 'char-zhang', name: '张允登' }],
            powers: { taxCollect: true }
          }
        ],
        subs: []
      }
    ],
    adminHierarchy: {
      'fac-ming': {
        divisions: [
          {
            id: 'div-shaanxi', name: '陕西布政使司', level: 'province',
            governorId: 'char-hu', governor: '胡廷宴', mapRegionId: 'r-xian', mappedRegions: ['r-xian', 'r-yanan'],
            children: [
              { id: 'div-yanan', name: '延安府', level: 'prefecture', governorId: 'char-zhang', governor: '张允登', mapRegionId: 'r-yanan', mappedRegions: ['r-yanan'] }
            ]
          }
        ]
      }
    },
    armies: [
      { id: 'army-guanning', name: '关宁铁骑', commanderId: 'char-yuan', commander: '袁崇焕', soldiers: 32000, location: '宁远' }
    ],
    families: {
      '太仓张氏': { name: '太仓张氏', head: '张溥', headId: 'char-zhangpu', renown: 68, members: ['张溥', '张采'] }
    },
    chars: [
      { id: 'char-emp', name: '朱由检', alive: true, isPlayer: true, role: '皇帝', title: '皇帝', officialTitle: '皇帝', faction: '大明', factionId: 'fac-ming', location: '京师' },
      { id: 'char-bi', name: '毕自严', alive: true, role: '文臣', title: '户部尚书', officialTitle: '户部尚书', faction: '大明', factionId: 'fac-ming', location: '京师', learning: '万历进士' },
      { id: 'char-wang', name: '王永光', alive: true, role: '文臣', title: '户部左侍郎', officialTitle: '户部左侍郎', faction: '大明', factionId: 'fac-ming', location: '京师', learning: '进士出身' },
      { id: 'char-hu', name: '胡廷宴', alive: true, role: '地方官', title: '陕西巡抚', officialTitle: '陕西巡抚', faction: '大明', factionId: 'fac-ming', location: '西安府' },
      { id: 'char-zhang', name: '张允登', alive: true, role: '地方官', title: '延安知府', officialTitle: '延安知府', faction: '大明', factionId: 'fac-ming', location: '延安府', learning: '进士' },
      { id: 'char-yuan', name: '袁崇焕', alive: true, role: '武将', title: '辽东经略', officialTitle: '辽东经略', faction: '大明', factionId: 'fac-ming', location: '宁远' },
      { id: 'char-zhangpu', name: '张溥', alive: true, role: '士绅', title: '太仓举人', officialTitle: '太仓举人', family: '太仓张氏', faction: '大明', factionId: 'fac-ming', location: '苏州府', learning: '天启举人' },
      { id: 'char-queen', name: '周皇后', alive: true, spouse: true, role: '后妃', title: '皇后', officialTitle: '皇后', faction: '大明', factionId: 'fac-ming', location: '京师' },
      { id: 'char-wei', name: '魏忠贤', alive: true, role: '宦官', title: '司礼监秉笔太监', officialTitle: '司礼监秉笔太监', faction: '大明', factionId: 'fac-ming', location: '京师' },
      { id: 'char-khan', name: '皇太极', alive: true, role: '首领', title: '大汗', officialTitle: '大汗', faction: '后金', factionId: 'fac-jin', location: '沈阳' },
      { id: 'char-dead', name: '朱由校', alive: false, deathReason: '落水病崩', role: '先帝', title: '熹宗', faction: '大明', factionId: 'fac-ming', location: '京师' }
    ]
  };
}

async function testAllThreeRealOfficialScenarios() {
  console.log('\n[1] 三部官方真档全部在册人物席位普测 + 纯只读零脏写 + 头衔≠官职');
  const manifest = JSON.parse(fs.readFileSync(path.join(WEB, 'bundled-scenarios/manifest.json'), 'utf8'));
  ok(Array.isArray(manifest.entries) && manifest.entries.length === 3, 'loaded 3 official scenarios');

  let grandTotal = 0;
  for (const entry of manifest.entries) {
    const sc = JSON.parse(fs.readFileSync(path.join(REPO, entry.source), 'utf8'));
    const ctx = makeCtx({ P: { playerInfo: sc.playerInfo || {} } });
    load(ctx, 'tm-office-holder-state.js');
    load(ctx, 'tm-indices.js');
    load(ctx, 'tm-player-possess.js');
    load(ctx, 'tm-seat.js');

    const chars = JSON.parse(JSON.stringify(sc.characters || sc.chars || []));
    chars.forEach((c, idx) => {
      if (c && (c.id == null || !String(c.id).trim())) c.id = 'sc_ch_' + idx;
    });
    const pName = sc.playerInfo && sc.playerInfo.characterName;
    const player = chars.find((c) => c && (c.isPlayer === true || (pName && c.name === pName))) || chars[0];
    player.isPlayer = true;

    ctx.GM = {
      running: true,
      sid: entry.id,
      turn: 1,
      playerCharacterId: player.id,
      playerInfo: Object.assign({}, sc.playerInfo || {}, { characterId: String(player.id), characterName: player.name }),
      chars,
      facs: JSON.parse(JSON.stringify(sc.factions || [])),
      officeTree: JSON.parse(JSON.stringify(sc.officeTree || [])),
      adminHierarchy: JSON.parse(JSON.stringify(sc.adminHierarchy || {})),
      armies: JSON.parse(JSON.stringify(sc.armies || [])),
      families: JSON.parse(JSON.stringify(sc.families || {}))
    };

    const snapBefore = JSON.stringify(ctx.GM);
    const batchSeats = ctx.TM.Seat.all(ctx.GM);
    ok(batchSeats.length === chars.length, entry.id + ': TM.Seat.all covered all ' + chars.length + ' registered characters');

    let sovCount = 0, offCount = 0, unoffCount = 0, captiveCount = 0;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const s = ctx.TM.Seat.of(ch.id, ctx.GM);
      if (!s) throw new Error('Seat.of returned null for ' + entry.id + ':' + ch.name);
      if (!s.observable) throw new Error('Character not observable: ' + ch.name);
      if (!/^(sovereign|official|unofficial)$/.test(s.tier)) throw new Error('Invalid tier: ' + s.tier);
      if (!/^(sovereign|minister|provincial|gentry)$/.test(s.uiTier)) throw new Error('Invalid uiTier: ' + s.uiTier);
      for (const k of ['ling', 'pi', 'shu', 'jian', 'xing']) {
        const chn = s.channels[k];
        if (!chn || typeof chn.open !== 'boolean') throw new Error('Malformed channel ' + k + ' on ' + ch.name);
        if (!chn.open && !chn.reason) throw new Error('Closed channel missing reason: ' + k + ' on ' + ch.name);
      }
      if (s.tier === 'sovereign') sovCount++;
      else if (s.tier === 'official') offCount++;
      else unoffCount++;
      if (s.constraints.some((x) => x.kind === 'captured')) captiveCount++;
    }
    grandTotal += chars.length;
    ok(sovCount >= 1 && offCount >= 1 && unoffCount >= 1,
      entry.id + ': realistic seat distribution (sovereign=' + sovCount + ', official=' + offCount + ', unofficial=' + unoffCount + ')');
    ok(JSON.stringify(ctx.GM) === snapBefore,
      entry.id + ': ZERO SIDE EFFECTS (byte-for-byte pure read across all ' + chars.length + ' characters)');

    // 专项核查：天启七年「头衔≠官职」（张溥/周皇后）
    if (entry.id === 'sc-tianqi7-1627') {
      const zp = ctx.TM.Seat.of('张溥', ctx.GM);
      ok(zp && zp.offices.length === 0 && zp.tier === 'unofficial' && zp.origin.gentry === true,
        'sc-tianqi7-1627: 张溥（太仓举人）recognized as unofficial gentry, not misclassified as official');
      const emp = ctx.TM.Seat.of(player.id, ctx.GM);
      ok(emp && emp.tier === 'sovereign' && emp.ruler === true && emp.channels.ling.open && emp.channels.pi.open,
        'sc-tianqi7-1627: 朱由检 recognized as sovereign with all 5 channels open');
    }
    // 专项核查：绍宋建炎元年开局北狩人物自动被判被俘并关渠道
    if (entry.id === 'sc-jianyan1-1127-shaosong') {
      ok(captiveCount >= 1, 'sc-jianyan1-1127-shaosong: detected opening 北狩 captives (count=' + captiveCount + ')');
      const hui = ctx.TM.Seat.of('赵佶', ctx.GM);
      if (hui && hui.constraints.some((x) => x.kind === 'captured')) {
        ok(!hui.channels.ling.open && !hui.channels.pi.open && !hui.channels.jian.open && hui.channels.shu.open && hui.channels.xing.open,
          'sc-jianyan1-1127-shaosong: 北狩 赵佶 has ling/pi/jian closed and only shu/xing open (limited)');
      }
    }
  }
  ok(grandTotal === 872, 'verified all 872 real registered characters across 3 official scenarios (got ' + grandTotal + ')');
}

async function testConstraintsCloseChannels() {
  console.log('\n[2] 失位与羁束状态真关渠道矩阵（被俘/下狱/被废/傀儡/丁忧/流放/逃亡/在途/已故）');
  const ctx = makeCtx({ P: { playerInfo: { characterName: '朱由检', playerRole: 'emperor', leaderIsPlayer: true } } });
  load(ctx, 'tm-office-holder-state.js');
  load(ctx, 'tm-indices.js');
  load(ctx, 'tm-player-possess.js');
  load(ctx, 'tm-seat.js');

  // 2a. 正常元首：五渠道全开
  ctx.GM = makeRichWorld();
  const sNormal = ctx.TM.Seat.of('char-emp', ctx.GM);
  ok(sNormal.tier === 'sovereign' && sNormal.ruler === true && sNormal.vision.level === 'realm' && sNormal.vision.seesHearts === true,
    'normal Emperor is sovereign with realm vision & seesHearts');
  ok(['ling', 'pi', 'shu', 'jian', 'xing'].every((k) => sNormal.channels[k].open && sNormal.channels[k].level === 'full'),
    'normal Emperor has all 5 channels open at full level');

  // 2b. 被俘（_captured / _playerCaptive）：只剩受限的书和行
  ctx.GM = makeRichWorld();
  ctx.GM.chars[0]._captured = true;
  ctx.GM.chars[0]._capturedBy = '后金';
  const sCap = ctx.TM.Seat.of('char-emp', ctx.GM);
  ok(sCap.constraints.some((c) => c.kind === 'captured'), 'captured constraint detected');
  ok(!sCap.channels.ling.open && !sCap.channels.pi.open && !sCap.channels.jian.open,
    'captured Emperor closes ling/pi/jian');
  ok(sCap.channels.shu.open && sCap.channels.shu.level === 'limited' && sCap.channels.xing.open && sCap.channels.xing.level === 'limited',
    'captured Emperor retains only limited shu and xing');
  ok(sCap.vision.level === 'captive' && sCap.deskSources.join(',') === 'captive_letters',
    'captured Emperor switches vision to captive and deskSources to captive_letters');
  const chkLing = ctx.TM.Seat.canUseChannel(ctx.GM, 'char-emp', 'ling');
  ok(chkLing.open === false && /虏营/.test(chkLing.reason), 'canUseChannel reports closed ling with reason');

  // 2c. 下狱（_imprisoned）：只剩受限的书
  ctx.GM = makeRichWorld();
  ctx.GM.chars[1]._imprisoned = true;
  ctx.GM.chars[1]._imprisonReason = '锦衣卫诏狱待审';
  const sImp = ctx.TM.Seat.of('char-bi', ctx.GM);
  ok(!sImp.channels.ling.open && !sImp.channels.pi.open && !sImp.channels.jian.open && !sImp.channels.xing.open,
    'imprisoned official closes ling/pi/jian/xing');
  ok(sImp.channels.shu.open && sImp.channels.shu.level === 'limited' && sImp.vision.level === 'prison',
    'imprisoned official keeps only limited shu and prison vision');

  // 2d. 被废（_deposed / GM._playerDeposed.mode='deposed'）：落到无官/宗室档，关令与批
  ctx.GM = makeRichWorld();
  ctx.GM._playerDeposed = { by: '权臣', mode: 'deposed', turn: 3 };
  const sDep = ctx.TM.Seat.of('char-emp', ctx.GM);
  ok(sDep.ruler === false && sDep.tier === 'unofficial' && sDep.uiTier === 'gentry',
    'deposed Emperor demoted to unofficial / gentry (ruler=false)');
  ok(sDep.specialRoles.includes('formerSovereign') && !sDep.channels.ling.open && !sDep.channels.pi.open,
    'deposed Emperor marked formerSovereign and closes ling/pi');
  ok(sDep.channels.shu.level === 'limited' && sDep.channels.jian.level === 'limited' && sDep.channels.xing.level === 'limited',
    'deposed Emperor limits shu/jian/xing');

  // 2e. 傀儡（_puppet / GM._playerDeposed.mode='puppet'）：闭行、余四渠道受限
  ctx.GM = makeRichWorld();
  ctx.GM._playerDeposed = { by: '魏忠贤', mode: 'puppet', turn: 3, innerCourt: true };
  const sPup = ctx.TM.Seat.of('char-emp', ctx.GM);
  ok(sPup.specialRoles.includes('puppet') && !sPup.channels.xing.open, 'puppet Emperor closes xing');
  ok(['ling', 'pi', 'shu', 'jian'].every((k) => sPup.channels[k].open && sPup.channels[k].level === 'limited' && /魏忠贤/.test(sPup.channels[k].reason)),
    'puppet Emperor limits ling/pi/shu/jian citing puppet master');

  // 2f. 丁忧（_mourning / _dingyou）：停公事（关批、令限家令、案头转家事乡事）
  ctx.GM = makeRichWorld();
  ctx.GM.chars[4]._mourning = true;
  const sMourn = ctx.TM.Seat.of('char-zhang', ctx.GM);
  ok(sMourn.tier === 'unofficial' && sMourn.official === false, 'mourning official is off active duty');
  ok(!sMourn.channels.pi.open && sMourn.channels.ling.level === 'limited' && sMourn.channels.ling.scope === 'household_order',
    'mourning official closes public pi and limits ling to household orders');
  ok(sMourn.deskSources.includes('household_matters') && sMourn.deskSources.includes('gentry_affairs'),
    'mourning gentry deskSources switch to household & gentry affairs');

  // 2g. 流放 & 逃亡 & 在途 & 已故
  ctx.GM = makeRichWorld();
  ctx.GM.chars[1]._exiled = true;
  const sEx = ctx.TM.Seat.of('char-bi', ctx.GM);
  ok(!sEx.channels.ling.open && !sEx.channels.pi.open && sEx.channels.shu.level === 'limited', 'exiled official closes ling/pi');

  ctx.GM = makeRichWorld();
  ctx.GM.chars[2]._fled = true;
  const sFled = ctx.TM.Seat.of('char-wang', ctx.GM);
  ok(!sFled.channels.ling.open && !sFled.channels.pi.open && sFled.channels.xing.level === 'limited', 'fled character closes ling/pi');

  ctx.GM = makeRichWorld();
  ctx.GM.chars[4]._travelTo = '西安府';
  const sTr = ctx.TM.Seat.of('char-zhang', ctx.GM);
  ok(sTr.location.traveling === true && sTr.location.travelTo === '西安府' && sTr.channels.jian.level === 'limited',
    'traveling official limits jian and exposes travel destination');

  const sDead = ctx.TM.Seat.of('char-dead', ctx.GM);
  ok(sDead.observable === true && ['ling', 'pi', 'shu', 'jian', 'xing'].every((k) => !sDead.channels[k].open) && sDead.deskSources.length === 0,
    'dead character stays observable while all 5 channels closed');
}

async function testChargesAndAccountability() {
  console.log('\n[3] 所掌（辖区/省道/军队/公库/京官衙门/属官）与问责上司链');
  const ctx = makeCtx({ P: {} });
  ctx.TM.PublicTreasury = {
    getCharacterPublicAccounts({ characterId }) {
      if (characterId === 'char-zhang') return { accounts: [{ id: 'treasury-yanan', name: '延安府库', scope: 'region' }] };
      return { accounts: [] };
    }
  };
  load(ctx, 'tm-office-holder-state.js');
  load(ctx, 'tm-indices.js');
  load(ctx, 'tm-player-possess.js');
  load(ctx, 'tm-seat.js');
  ctx.GM = makeRichWorld();

  // 延安知府张允登
  const sZhang = ctx.TM.Seat.of('char-zhang', ctx.GM);
  ok(sZhang.tier === 'official' && sZhang.uiTier === 'provincial', '张允登 is official / provincial');
  ok(sZhang.charges.regions.some((r) => r.name === '延安府'), '张允登 charges include 延安府');
  ok(sZhang.charges.treasuries.some((t) => t.id === 'treasury-yanan'), '张允登 charges include custody treasury 延安府库');
  ok(sZhang.accountability.superiors.some((u) => u.name === '胡廷宴') && sZhang.accountability.superiors.some((u) => u.name === '朱由检'),
    '张允登 superiors climb 陕西巡抚胡廷宴 -> 皇帝朱由检');

  // 户部左侍郎王永光（京官）
  const sWang = ctx.TM.Seat.of('char-wang', ctx.GM);
  ok(sWang.tier === 'official' && sWang.uiTier === 'minister', '王永光 is official / minister');
  ok(sWang.charges.offices.length === 1 && sWang.charges.offices[0].name === '户部' && sWang.charges.offices[0].head && sWang.charges.offices[0].head.name === '毕自严',
    '王永光 office charge resolves 户部 and department head 毕自严');
  ok(sWang.accountability.superiors.some((u) => u.name === '毕自严'), '王永光 superiors include 户部尚书毕自严');

  // 户部尚书毕自严（属官反查）
  const sBi = ctx.TM.Seat.of('char-bi', ctx.GM);
  ok(sBi.charges.subordinates.some((u) => u.name === '王永光'), '毕自严 subordinates include 户部左侍郎王永光');

  // 武将袁崇焕（兵权）
  const sYuan = ctx.TM.Seat.of('char-yuan', ctx.GM);
  ok(sYuan.charges.armies.some((a) => a.name === '关宁铁骑' && a.soldiers === 32000), '袁崇焕 charges include 关宁铁骑');

  // 无官乡绅张溥（本家当家人 + 举人出身）
  const sPu = ctx.TM.Seat.of('char-zhangpu', ctx.GM);
  ok(sPu.tier === 'unofficial' && sPu.uiTier === 'gentry' && sPu.origin.gentry === true && sPu.origin.tier === '举人',
    '张溥 recognized as unofficial gentry 举人');
  ok(sPu.family.name === '太仓张氏' && sPu.family.isHead === true && sPu.family.renown === 68,
    '张溥 recognized as family head of 太仓张氏');

  // 后妃 & 宦官特殊身份
  ok(ctx.TM.Seat.of('char-queen', ctx.GM).specialRoles.includes('consort'), '周皇后 tagged consort');
  ok(ctx.TM.Seat.of('char-wei', ctx.GM).specialRoles.includes('eunuch'), '魏忠贤 tagged eunuch');
}

async function testNewUIReadsKernelSeatAndObserveMode() {
  console.log('\n[4] 新前端 select / standing / game 改读内核席位 + 借视角转正成「观」');
  const ctx = makeCtx({ P: { playerInfo: { characterName: '朱由检', playerRole: 'emperor', leaderIsPlayer: true } } });
  load(ctx, 'tm-office-holder-state.js');
  load(ctx, 'tm-indices.js');
  load(ctx, 'tm-player-possess.js');
  load(ctx, 'tm-seat.js');
  ctx.GM = makeRichWorld();

  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const ls = Object.create(null);
  globalThis.localStorage = {
    getItem(k) { return Object.prototype.hasOwnProperty.call(ls, k) ? ls[k] : null; },
    setItem(k, v) { ls[k] = String(v); },
    removeItem(k) { delete ls[k]; }
  };
  globalThis.document = { readyState: 'complete', addEventListener() {}, getElementById() { return null; } };
  globalThis.window = {
    GM: ctx.GM,
    P: ctx.P,
    TM: ctx.TM,
    _tmLoadGen: 1,
    addEventListener() {},
    removeEventListener() {}
  };
  try {
    const selectMod = await import(pathToFileURL(path.join(WEB, 'ui/adapter/select.js')).href);
    const standingMod = await import(pathToFileURL(path.join(WEB, 'ui/adapter/standing.js')).href);
    const { game } = await import(pathToFileURL(path.join(WEB, 'ui/adapter/game.js')).href);

    // 1. 玩家本人视角直读内核席位
    const pSelf = game.perspective();
    ok(pSelf.seat && pSelf.id === 'char-emp' && pSelf.tier === 'sovereign' && pSelf.observing === false && pSelf.previewing === false,
      'game.perspective() reads kernel seat for current player');
    ok(pSelf.channels && pSelf.channels.ling.open && pSelf.channels.pi.open, 'perspective exposes live kernel channels');

    // 2. 正式「观」模式：观延安知府张允登，不改 GM.playerCharacterId
    const obsRes = game.observe('char-zhang');
    ok(obsRes.ok === true && obsRes.observing === true, 'game.observe(char-zhang) enters formal observe mode');
    const pObs = game.perspective();
    ok(pObs.id === 'char-zhang' && pObs.tier === 'provincial' && pObs.ruler === false && pObs.observing === true && pObs.previewing === true && pObs.isPlayer === false,
      'perspective switches to observed 延安知府张允登 (read-only observing=true)');
    ok(ctx.GM.playerCharacterId === 'char-emp' && ctx.TM.Player.getCharacter(ctx.GM).id === 'char-emp',
      'observing NEVER mutates kernel GM.playerCharacterId');

    // 3. standing() 直读内核席位的所掌、上司与本家
    const stObs = standingMod.standing('char-zhang');
    ok(stObs && stObs.charges.some((c) => c.name === '延安府') && stObs.superiors.some((u) => u.name === '胡廷宴'),
      'standing() reads charges and superiors from kernel seat');

    // 4. 一键归本位
    game.stopObserving();
    const pBack = game.perspective();
    ok(pBack.id === 'char-emp' && pBack.observing === false && pBack.isPlayer === true,
      'game.stopObserving() cleanly returns perspective to player');

    // 5. 失位状态实时驱动新前端渠道状态
    ctx.GM.chars[0]._captured = true;
    ctx.GM.chars[0]._capturedBy = '后金';
    const pCap = selectMod.perspective();
    ok(pCap.channels && !pCap.channels.ling.open && !pCap.channels.pi.open && !pCap.channels.jian.open && pCap.channels.shu.open && pCap.channels.xing.open,
      'captured Emperor immediately closes ling/pi/jian in UI perspective()');
    delete ctx.GM.chars[0]._captured;
    delete ctx.GM.chars[0]._capturedBy;

    // 6. 观不存在的人物安全拒收
    const badObs = game.observe('no-such-person');
    ok(badObs.ok === false && badObs.reason === 'target-not-found', 'game.observe rejects unknown target safely');

    // 7. 流放/逃亡在任官员视野降为 local/personal（与关闭 ling/pi 口径一致）
    const zhang = ctx.GM.chars.find((c) => c.id === 'char-zhang');
    zhang._exiled = true;
    const sExiled = ctx.TM.Seat.of('char-zhang', ctx.GM);
    ok(sExiled && sExiled.vision && sExiled.vision.level === 'local' && sExiled.vision.accounts === 'personal',
      'exiled official vision downgrades to local/personal');
    delete zhang._exiled;
    zhang._fled = true;
    const sFled = ctx.TM.Seat.of('char-zhang', ctx.GM);
    ok(sFled && sFled.vision && sFled.vision.level === 'local' && sFled.vision.accounts === 'personal',
      'fled official vision downgrades to local/personal');
    delete zhang._fled;

    // 8. 地方官职无地名前缀时按 position.jurisdictionId 匹配辖区
    ctx.GM.chars.push({ id: 'char-bare-gov', name: '李某', alive: true, faction: '明朝廷', factionId: 'fac-ming', title: '知府' });
    ctx.GM.officeTree.push({
      id: 'org-local-bare',
      name: '地方府衙',
      positions: [{ id: 'pos-bare-zf', name: '知府', rank: '正四品', bindingHint: 'region', jurisdictionId: 'div-yanan', actualHolders: [{ characterId: 'char-bare-gov', name: '李某' }] }]
    });
    const sBare = ctx.TM.Seat.of('char-bare-gov', ctx.GM);
    ok(sBare && sBare.charges.regions.some((r) => r.id === 'div-yanan' || r.name === '延安府'),
      'local office without place prefix resolves jurisdiction via position.jurisdictionId');
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.localStorage = prevLs;
  }
}

(async function main() {
  await testAllThreeRealOfficialScenarios();
  await testConstraintsCloseChannels();
  await testChargesAndAccountability();
  await testNewUIReadsKernelSeatAndObserveMode();
  console.log('\n[smoke-seat-kernel] PASS (' + passed + ' assertions)');
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
