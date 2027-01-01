#!/usr/bin/env node
// scripts/smoke-player-orders.js — 裁判开着，玩家的按钮只管下令（规划稿 0.4、0.6，tm-player-orders.js）
//
// 官方剧本真开局，把旧界面、新界面会按到的按钮一个个真按一遍，按一下比一次世界：除了诏令簿、流水这些记事的本子，什么都不许动；
//   诏令簿上多出一道带编号的令，写着哪一种、对谁、多少。当面的赏罚、纳谏不算令，记进平日里的事。
//   再看：同样的令不下两道、改主意改原来那道、推演以前收得回；裁判案单上各立一件，要项和编号都在；关掉裁判，按钮照旧当场动。
// 用法：node smoke-player-orders.js [剧本]；不写就跑天启
'use strict';
const assert = require('assert/strict');
const T = require('./lib-referee-turn');
const W = require('./lib-world-diff');

// 记事的本子：按了什么、说了什么，都照录；人自己记得见过什么，也在这里
const NOTED = /^(?:dayNotes|_chronicle|evtLog|letters|jishiRecords|_edictSuggestions|wenduiHistory|_wdState|_wdRewardPunish|_adoptedCounsel|_wdRefusedCounsel|_pendingOvernight\w*|_envoyAudiences|militaryCommandOrders|_militaryCommand\w*|acts|turnChanges|_personalMemorySequence|_charInteractionCount\w*)\b/;
const OWN = /(?:^|\.)(?:_memory\w*|memory\w*|_memorySeeds|_mem\w*|_lastEmperorVisitTurn|_counselAdoptedTurn|_lastAudienceDeniedTurn|_lastMetTurn|_pendingEnvoyDisposition|lastInteractionMemory|recognitionState|_impressions|_mood)\b/;

(async () => {
  const c = await T.start(process.argv[2] || '天启', true), G = c.GM, P = c.P, PO = c.TM.PlayerOrders;
  assert(PO, '没有载入 tm-player-orders.js');
  P.conf.refereeModeEnabled = true;
  const inputs = {}, find = c.document.getElementById.bind(c.document), told = [];
  c.document.getElementById = (id) => (id in inputs ? { value: inputs[id], checked: inputs[id] === true, closest: () => null, remove() {}, style: {}, querySelectorAll: () => [] } : find(id));
  c.prompt = (q, d) => d || '试'; c.confirm = () => true; c.toast = (t) => told.push(String(t));
  c.openGenericModal = (t, h, save) => { c.__save = save; }; c.closeGenericModal = () => {};
  const mine = G.facs.find((f) => f.isPlayer) || {}, self = c.TM.Player.getCharacter(G);
  const ours = G.chars.filter((x) => !x.isPlayer && x.alive !== false && x.faction === mine.name), far = G.facs.find((f) => f !== mine);
  const army = G.armies.find((a) => a.faction === mine.name && !a.destroyed) || G.armies[0], general = ours.find((x) => x.name !== army.commander);
  const snap = () => W.world(G, []);
  let was = snap();
  const orders = () => G._edictTracker.filter((e) => e.playerOrder), log = [];
  async function press(name, run, want) {
    const n = orders().length, m = (G.dayNotes || []).length;
    await run();
    const now = snap(), moved = W.diff(was, now).filter((x) => !NOTED.test(x) && !OWN.test(x));
    was = now;
    const made = orders().slice(n), noted = (G.dayNotes || []).slice(m);
    log.push({ name, moved, made, noted });
    assert.deepEqual(moved, [], name + '：按一下就动了世界');
    if (want === 'note') assert(noted.length >= 1 && !made.length, name + '：该记成平日里的事');
    else { assert.equal(made.length, 1, name + '：该多一道令，多了 ' + made.length); assert(made[0].content && made[0].playerOrder.label, name); if (want) assert(want.test(PO.lines(made[0]).join('\n')), name + '：要项里没有 ' + want + '：' + PO.lines(made[0]).join('；')); }
  }
  const esc = (s) => new RegExp(String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  // 军务、外交、党派
  inputs.ts_appoint_sel = general.name;
  await press('易将', () => c._tsConfirmAppoint(army.name), esc(general.id));
  await press('犒军', () => c._tsBoostMorale(army.name), esc(army.id));
  await press('补饷', () => c._tsSettleArrears(army.name), esc(army.id));
  c.prompt = () => G._capital || '京师'; await press('调兵（军务面板）', () => c._tsTransferArmy(army.name), esc(army.id)); c.prompt = (q, d) => d || '试';
  for (const [n, f] of [['宣战', '_tsDeclareWar'], ['议和', '_tsProposePeace'], ['册封', '_tsGrantVassal'], ['通好', '_tsTribute']]) await press(n, () => c[f](far.name), esc(far.id || far.name));
  const party = (G.parties[0] || {}).name || '某党';
  c.prompt = (q) => (/姓名|目标/.test(q) ? general.name : '贪墨'); await press('弹劾', () => c._tsImpeachByParty(party), esc(general.id)); c.prompt = (q, d) => d || '试';
  for (const [n, f] of [['召集', '_tsSummonParty'], ['清洗', '_tsPurgeParty'], ['制衡', '_tsBalanceParty']]) await press(n, () => c[f](party), esc(party));
  // 国库、内帑、吏治：新旧界面都走这几个引擎动作
  const K = c.GuokuEngine, N = c.NeitangEngine, L = c.CorruptionEngine;
  await press('加派', () => K.Actions.extraTax(0.3), /30%/);
  await press('开仓', () => K.Actions.openGranary('regional'), /一方/);
  await press('借贷', () => K.Actions.takeLoanBySource(Object.keys(K.LOAN_SOURCES)[0], 300000, 12), /300000/);
  await press('减赋', () => K.Actions.reduceTax(0.2)); await press('裁冗员', () => K.Actions.cutOfficials(0.1)); await press('发钞', () => K.Actions.issuePaperCurrency(500000), /500000/);
  await press('改革', () => K.enactReform(Object.keys(K.FISCAL_REFORMS)[0]), /guoku\.reform/);
  await press('减重改铸', () => K.MintingActions.lightCoining(0.2)); await press('禁私铸', () => K.MintingActions.banPrivateMint()); await press('铸新钱', () => K.MintingActions.newCoining('通宝'));
  await press('帑廪拨内帑', () => N.Actions.transferFromGuoku(100000), /100000/); await press('内帑拨国用', () => N.Actions.rescueGuoku(100000), /100000/);
  await press('开特别税', () => N.Actions.enableSpecialTax('矿税', 20000), /矿税/); await press('行大典', () => N.Actions.holdCeremony('minor'));
  for (const a of ['dispatchCommissioner', 'launchPurge', 'reformSalary', 'factionExposure', 'openAppeals', 'rotateOfficials', 'harshRule']) await press(a, () => L.Actions[a]({}));
  await press('设监察机构', () => L.Actions.setupSecretPolice('censorate'), /都察院/); await press('开捐纳', () => L.openJuanna('restricted'));
  await press('遣御史', () => c.PhaseA.dispatchAudit('陕西', 'normal'), /陕西/);
  // 人：抄没、查案、赏罚、任免、储位、后宫、狱中
  Object.assign(inputs, { confIntensity: '0.6', confClan: false, confDest: 'neitang' });
  const rich = ours[3];
  if (c._charConfiscate) await press('抄没', () => { c._charConfiscate(rich.name); return c.__save(); }, esc(rich.id));
  if (c._charInspect) await press('查案', () => c._charInspect(rich.name), esc(rich.id));
  G.wenduiTarget = general.name;
  was = snap();
  for (const t of ['gold', 'robe', 'feast']) await press('赏·' + t, () => c._wdDoReward(t), 'note');
  for (const t of ['fine', 'cane']) await press('罚·' + t, () => c._wdDoPunish(t), 'note');
  await press('下狱', () => c._wdDoPunish('imprison'), esc(general.id));
  await press('纳谏', () => c._wdAdoptCounsel(), 'note');
  await press('拒见', () => c._wdDenyAudience(ours[4].name), 'note');
  await press('立储', () => c.designateHeir(self.name, ours[5].name), esc(ours[5].id));
  await press('召回', () => c._summonRecall(ours[6].name), esc(ours[6].id));
  await press('禅让', () => c._confirmAbdication(ours[5].id), esc(ours[5].id));
  const big = ours.find((x) => (c.TMPromotion && c.TMPromotion.resolveRankLevel ? c.TMPromotion.resolveRankLevel(x, G) : x.rankLevel) <= 6 && !x._menyinGranted);
  if (big) { await press('门荫', () => c._offMenyin(big.name), esc(big.id)); await press('荐辟', () => c._offJianbi(big.name), esc(big.id)); }
  // 圣裁议题、年度赋役
  Object.assign(inputs, { 'mf-name': '新屯', 'mf-region': '陕西', 'mf-acres': '200000', 'mf-garrison': '5000', 'mc-new': '洛阳', 'mc-timeline': '5', 'fr-region': '辽东', 'fr-type': 'tuntian', 'fuyi-tax': '10', 'fuyi-corvee': '1', 'fuyi-relief': '' });
  await press('军屯', () => c.PhaseF5._submitMilitaryFarm(), /陕西/); await press('迁都', () => c.PhaseF5._submitMoveCapital(), /洛阳/); await press('边疆开发', () => c.PhaseF5._submitFrontier(), /辽东/);
  await press('年度赋役', () => c.PhaseE._approveFuyi(), /10%/);
  // 时局要务
  const issue = (G.currentIssues || []).find((x) => x && Array.isArray(x.choices) && x.choices.length && !x._scenarioEventId && x.status !== 'resolved');
  if (issue) { const n = G._edictTracker.length; await c._chooseIssueOption(issue.id, 0); const moved = W.diff(was, snap()).filter((x) => !NOTED.test(x) && !OWN.test(x) && !/^currentIssues/.test(x)); assert.deepEqual(moved, [], '时局要务当场动了世界'); assert.equal(G._edictTracker.length, n + 1); was = snap(); }

  // 同样的令不下两道；改主意改原来那道；收得回
  const count = orders().length;
  K.Actions.openGranary('regional'); assert.equal(orders().length, count, '同样的令又立了一道');
  K.Actions.extraTax(0.1); assert.equal(orders().length, count, '加派改主意，该改原来那道'); assert(/10%/.test(orders().find((e) => e.playerOrder.label === '加派').content));
  const back = orders().find((e) => e.playerOrder.label === '铸新钱'); assert(PO.withdraw(back.id).ok); assert.equal(orders().length, count - 1); assert(!PO.withdraw(back.id).ok);
  assert.equal(new Set(orders().map((e) => e.id)).size, orders().length, '编号重了');

  // 推演、结算当中不拦：那时动手的是裁判和日历
  G.busy = true; assert(!PO.on()); G.busy = false; assert(PO.on());

  // 案单：一道令一件，要项在材料里；平日里的事归一件
  const built = c.TM.Referee.Casebook.buildDocket(G, { edicts: {} }), items = built.docket.items(), dossier = (it) => (built.dossiers && built.dossiers[it.id]) || it;
  orders().forEach((e) => {
    const hit = items.filter((it) => [].concat(dossier(it).edicts || []).includes(e.id));
    assert.equal(hit.length, 1, e.content + ' 立了 ' + hit.length + ' 件');
    const text = JSON.stringify(dossier(hit[0]));
    PO.lines(e).forEach((x) => assert(text.includes(JSON.stringify(x).slice(1, -1)), e.content + ' 的要项没摆上：' + x));
  });
  assert.equal(items.filter((it) => [].concat(dossier(it).keys || []).includes('order:daily')).length, 1, '平日里的事该归一件');

  // 关掉裁判：照旧当场动
  P.conf.refereeModeEnabled = false;
  const before = snap(), total = orders().length; c._tsBoostMorale(army.name);
  assert.equal(orders().length, total, '没开裁判也只下令了');
  assert(W.diff(before, snap()).some((x) => /armies/.test(x)), '没开裁判，犒军该照旧当场见效');
  console.log('PASS 按钮只下令：' + log.length + ' 个按钮逐个按过，世界没动；令 ' + (count) + ' 道，平日里的事 ' + G.dayNotes.length + ' 桩');
  process.exit(0);
})().catch((e) => { console.error(String(e && e.stack || e).slice(0, 2500)); process.exit(1); });
