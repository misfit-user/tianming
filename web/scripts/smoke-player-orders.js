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
const NOTED = /^(?:dayNotes|_chronicle|evtLog|letters|jishiRecords|_edictSuggestions|wenduiHistory|_wdState|_wdRewardPunish|_adoptedCounsel|_wdRefusedCounsel|_pendingOvernight\w*|_envoyAudiences|militaryCommandOrders|commandOrders|_militaryCommand\w*|acts|turnChanges|_personalMemorySequence|_charInteractionCount\w*)\b/;
const OWN = /(?:^|\.)(?:_memory\w*|memory\w*|_memorySeeds|_mem\w*|_lastEmperorVisitTurn|_counselAdoptedTurn|_lastAudienceDeniedTurn|_lastMetTurn|_pendingEnvoyDisposition|lastInteractionMemory|recognitionState|_impressions|_relationHistory|_mood)\b/;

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
  // 先按格子比字串，只把动过的格子摊开细比：世界大的剧本一下要比两三秒，按一百多下等不起
  const snap = () => { const o = {}; Object.keys(G).forEach((k) => { if (typeof G[k] !== 'function') o[k] = JSON.stringify(G[k]); }); return o; };
  const open1 = (o, keys) => { const w = {}; keys.forEach((k) => { if (o[k] !== undefined) w[k] = JSON.parse(o[k]); }); return W.world(w, []); };
  const diff = (a, b) => { const keys = [...new Set(Object.keys(a).concat(Object.keys(b)))].filter((k) => a[k] !== b[k]); return keys.length ? W.diff(open1(a, keys), open1(b, keys)) : []; };
  let was = snap();
  const orders = () => G._edictTracker.filter((e) => e.playerOrder), log = [];
  async function press(name, run, want) {
    const n = orders().length, m = (G.dayNotes || []).length;
    if (process.env.TRACE) console.log('· ' + Math.round(process.uptime()) + ' ' + name);
    await run();
    // 受军令的军，易将另有一份军令和候回报的议题，也还是令
    const now = snap(), moved = diff(was, now).filter((x) => !NOTED.test(x) && !OWN.test(x) && !/^currentIssues.*command-issue/.test(x));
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
  await press('兴大役', () => c.HujiEngine.startLargeCorvee(c.HujiEngine.LARGE_CORVEE_PRESETS[0].id), new RegExp(c.HujiEngine.LARGE_CORVEE_PRESETS[0].name)); await press('户口面板调兵', () => c.HujiDeepFill.dispatchTroops({ fromRegion: '陕西', toRegion: '辽东', branch: 'infantry', strength: 3000 }), /3000/);
  await press('养山川', () => c.EnvCapacityEngine.enactPolicy('feng_shan_mu'), /封山育木/); await press('复育', () => c.EnvRecoveryFill.enactRecovery('dredge'), /大浚河道/);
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
  Object.assign(inputs, { 'gy-name': '新元', 'gy-year': '1628', 'gy-month': '1', 'gy-day': '1', 'diplo-target': far.name, 'diplo-envoy': ours[4].name, 'diplo-terms': '互市三处', 'diplo-bottom': '不许割地' });
  await press('改元', () => { c.openGaiyuanModal(); return c.__save(); }, /新元[^]*1628-1-1/); await press('遣使', () => c.sendDiplomaticMission(), esc(far.id || far.name));
  // 圣裁议题、年度赋役
  Object.assign(inputs, { 'mf-name': '新屯', 'mf-region': '陕西', 'mf-acres': '200000', 'mf-garrison': '5000', 'mc-new': '洛阳', 'mc-timeline': '5', 'fr-region': '辽东', 'fr-type': 'tuntian', 'fuyi-tax': '10', 'fuyi-corvee': '1', 'fuyi-relief': '' });
  await press('军屯', () => c.PhaseF5._submitMilitaryFarm(), /陕西/); await press('迁都', () => c.PhaseF5._submitMoveCapital(), /洛阳/); await press('边疆开发', () => c.PhaseF5._submitFrontier(), /辽东/);
  await press('年度赋役', () => c.PhaseE._approveFuyi(), /10%/);
  // 时局要务
  const issue = (G.currentIssues || []).find((x) => x && Array.isArray(x.choices) && x.choices.length && !x._scenarioEventId && x.status !== 'resolved');
  if (issue) { const n = G._edictTracker.length; await c._chooseIssueOption(issue.id, 0); const moved = diff(was, snap()).filter((x) => !NOTED.test(x) && !OWN.test(x) && !/^currentIssues/.test(x)); assert.deepEqual(moved, [], '时局要务当场动了世界'); assert.equal(G._edictTracker.length, n + 1); was = snap(); }

  // 朝会：常朝、廷议、御前。记录照写，人心、党势、威望、官职都不许动
  const COURT = /^(?:_courtRecords|_pendingTinyiTopics|_ccHeldItems|deptTasks|_chaoyi\w*|_chronicleTracks|chronicleTracks|_ty3\w*|_tinyi\w*|_pendingShiji\w*|_pendingPartTopics|activeSchemes|_sealedEdicts\w*|_yq\w*|_convening\w*|_cyS\w*|_lastCourtTurn|_courtMeter|courtRecords|_pendingMartyrEvents|recentChaoyi|_regaliaCounters|unlockedRegalia|currentIssues|_kj\w*)\b/;
  const [A, B, C, D] = ours.slice(7, 11), stance = (x, now) => ({ current: now, initial: now, confidence: 80, locked: false });
  const sit = (topicType) => { c.CY._ty2 = { topic: '议清丈田亩', topicType: topicType || 'finance', attendees: [A.name, B.name, C.name, D.name], stances: { [A.name]: stance(A, '支持'), [B.name]: stance(B, '反对'), [C.name]: stance(C, '反对'), [D.name]: stance(D, '折中') }, stanceHistory: [], _publicMeta: {}, _mediation: { content: '先清一省试行' } }; c.CY._ty3 = { topic: '议清丈田亩', attendees: [A.name, B.name, C.name, D.name], proposerParty: A.party || party, opposing: [] }; };
  c.addCYBubble = () => {}; c._cy_jishiAdd = c._cy_jishiAdd || (() => {});
  const courtBad = [];
  async function court(name, run) {
    sit(); was = snap();
    if (process.env.TRACE) console.log('· ' + Math.round(process.uptime()) + ' ' + name);
    try { await run(); } catch (e) { courtBad.push(name + ' 抛错：' + String(e && e.stack || e).split('\n').slice(0, 3).join(' ')); }
    const now = snap(), moved = diff(was, now).filter((x) => !NOTED.test(x) && !OWN.test(x) && !COURT.test(x));
    was = now; log.push({ name });
    if (moved.length) courtBad.push(name + '：' + moved.slice(0, 6).join('；'));
  }
  const item = { title: '请发饷', detail: '军中欠饷', presenter: A.name, dept: '户部' };
  for (const k of ['approve', 'reject', 'hold', 'refer', 'escalate', 'modify', 'decree', 'admonish', 'praise']) await court('常朝·' + k, () => c._cc3_writeActionToGM(k, item, k === 'modify' ? '减半发给' : k === 'decree' ? { text: '着户部发饷', tier: 'A' } : null, k));
  for (const k of ['majority', 'override', 'mediation', 'defer']) await court('廷议·' + k, () => c._ty2_decide(k));
  for (const k of ['S', 'A', 'B', 'C', 'D']) await court('定档·' + k, () => c._ty3_applyArchonGrade(k, { proposerParty: party, opposingParties: [(G.parties[1] || {}).name].filter(Boolean), topic: '议清丈田亩' }));
  await court('改币制', () => { const r = c.CurrencyEngine.REFORM_PRESETS[0]; c.EconomyGapFill.onTinyiDecision({ _economyReform: true, reformType: 'currency', reformId: r.id }, 'approve'); assert(orders().some((e) => e.content.includes(r.name)), '改币制该立令'); });
  await court('硬推', () => c._ty3_dgPick('force')); await court('留中', () => c._ty3_paDoHold('议清丈田亩', { proposer: A.name })); await court('私决', () => c._ty3_paDoPrivate('议清丈田亩', {})); await court('小议', () => c._ty3_paDoSmall('议清丈田亩', {}));
  await court('点人草诏', () => c._ty3_phase5_pick(A.name, 'conventional')); await court('钦点', () => c._ty3_phase3_qinDing(B.name, party));
  await court('强行用印', () => { c.CY._ty3_seal_hostile = { partyName: party, officePos: '掌印', holdProb: 1 }; c.CY._ty3_seal_ctx = { grade: 'B', decision: { mode: 'majority' }, opts: { topic: '议清丈田亩', proposerParty: party, opposingParties: [] } }; c._ty3_phase6_doSeal(true); });
  await court('用印遇阻', () => { c.CY._ty3_seal_hostile = { partyName: party, officePos: '掌印', holdProb: 1 }; c.CY._ty3_seal_ctx = { grade: 'B', decision: { mode: 'majority' }, opts: { topic: '议清丈田亩', proposerParty: party, opposingParties: [] } }; c._ty3_phase6_doSeal(false); assert.notEqual(c.CY._ty3.sealStatus, 'blocked', '程序掷骰把诏拦下了'); });
  for (const f of ['_ty3_actionFlogging', '_ty3_actionStrip', '_ty3_actionDismiss', '_ty3_actionRevoke']) await court(f, () => c[f](C, {}));
  await court('准劾', () => c._ty3_phase12_onAccusationApproved('劾贪墨', [D.name], A.name, { verdictGrade: 'A' }));
  await court('御前没召', () => { c.CY._yq2 = { topic: '易储', excluded: [B.name], advisors: [A.name], record: 'secret' }; c._yq2_triggerExcludedFeelings(); });
  // 科举：议定了、授了官、放了榜，都还是令和记事
  const exam = { id: 'x1', type: 'zhengke', stage: 'finished', chiefExaminer: A.name, statistics: { passedCount: 2, quality: '优秀', classRatio: Object.fromEntries((G.classes || []).slice(0, 2).map((x, i) => [x.name, i ? 0.05 : 0.9])) }, dianshiResults: [{ name: C.name, rank: 1, score: 90 }, { name: D.name, rank: 2, score: 85 }], tiers: [] };
  const kjWas = { exam: P.keju.currentExam, state: c.KEYI_STATE }, types = Object.keys(c.KEYI_TOPIC_TYPES || {}).filter((t) => t !== 'kaike');
  assert(types.length >= 3, '科议的议题没找到');
  P.keju.currentExam = exam; if (!G.keju) G.keju = {};
  for (const t of types) for (const m of ['council', 'defy']) await court('科议·' + t + '·' + m, () => {
    G.keju._pendingProposal = { proposalId: 'kp_' + t + m, topicType: t, topicData: { topic: '议' + t, paradigmDiff: { subjects: { added: [{ id: 'suanxue', name: '算学', weight: 10 }] } }, academyName: '某书院', subtype: 'reign-change' }, callbackName: c.KEYI_TOPIC_TYPES[t].callback };
    c.KEYI_STATE = { attendees: [{ name: A.name, party: A.party }, { name: B.name, party: B.party }], stances: { [A.name]: { stance: 'support', reason: '便' }, [B.name]: { stance: 'oppose', reason: '不便' } }, _opposingMinisters: [B.name], _opposingParties: [party], _breakdown: { support: 1, oppose: 1, abstain: 0 }, support: 0.5, passed: true, _passed: true };
    const n = orders().length; c._keyiConfirmStart(m); assert(orders().length > n && /^keju\./.test(orders().pop().playerOrder.act), '科议定了该立令');
  });
  await court('进士授官', () => { c._kejuVacantPosts = [{ dept: '翰林院', pos: '修撰', fullName: '翰林院修撰' }]; c._kejuAssignConfirm(0, 0); assert(orders().some((e) => e.playerOrder.act === 'keju.assign' && e.content.includes(C.name))); });
  await court('放榜后的人心', () => { c._kejuAggregateGradsEffect([{ name: '某甲', class: (G.classes[0] || {}).name, score: 90 }], exam); c._kejuMobilityFlow(exam, exam.statistics, exam.dianshiResults); c._kejuAllocateGradsToOffices([{ name: '某甲', rank: 5 }]); });
  P.keju.currentExam = kjWas.exam;
  assert.deepEqual(courtBad, [], '朝会上就动了世界');
  assert(orders().some((e) => e.playerOrder.label === '廷杖') && orders().some((e) => e.playerOrder.label === '准劾'), '廷上处置人该立令');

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
  assert(diff(before, snap()).some((x) => /armies/.test(x)), '没开裁判，犒军该照旧当场见效');
  console.log('PASS 按钮只下令：' + log.length + ' 个按钮逐个按过，世界没动；令 ' + (count) + ' 道，平日里的事 ' + G.dayNotes.length + ' 桩');
  process.exit(0);
})().catch((e) => { console.error(String(e && e.stack || e).slice(0, 2500)); process.exit(1); });
