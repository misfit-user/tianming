#!/usr/bin/env node
'use strict';
// smoke-division-exact-name — 行1 尾巴·精确认名与读回（2026-11-17，行动结算稿 3.4 节）
//   ① 找区划（TM.FieldPipes.resolveDivision）：编号或全名正好相等的认；带间隔点的名字点前那段也算全名；
//      否则去行政后缀后唯一才认；认出多个或一个都没有，返回候选。原先名字互相包含就算、先碰到哪个算哪个。
//   ② AI 挂地块状态：认不到不落、记未落地并写候选；认到的落在那一个区划上。
//      只拦物理上不可能的（岁入减过十成不立、记未落地写原因）；期限按日，旧写法 durationTurns 按每回合天数折成日；
//      删一条该地没有的状态，记未落地并列出该地现有的。
//   ③ AI 区划变动任免地方官：认不到记未落地；官制里只动和这个区划对得上的那一个座。
//   ④ 官制任命同步地方主官：只同步和这个座对得上的那一个区划。
//      真剧本：天启通名「知府」对不上任何府（原先会挂到 136 个空着知府的府上），「大名府知府」只对上大名府，
//      十八个地方座、晚唐四十二个地方座各对上一个区划，没有一座对上多个。
//   ⑤ AI 读回地块状态：写状态名、类别、效果、余期；超过 40 条写明另有几条。
// 跑的是真代码：tm-field-pipelines.js、tm-region-status.js、tm-endturn-ai-context.js 整个 require；
// tm-endturn-apply.js 里的助手按函数名从语法树截出、写回段按段首注释截出，放进 vm 执行；官制任命段配真官制模块。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');

const ROOT = path.resolve(__dirname, '..');
const REPO = path.resolve(ROOT, '..');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ok - ' + msg); } else { fail++; console.error('  FAIL - ' + msg); } }

const FP = require(path.join(ROOT, 'tm-field-pipelines.js'));
const RS = require(path.join(ROOT, 'tm-region-status.js'));
const CTX = require(path.join(ROOT, 'tm-endturn-ai-context.js'));
require(path.join(ROOT, 'tm-sim-time.js'));   // 真日钟，挂在 globalThis.TM.SimTime
const SIM = globalThis.TM.SimTime;

const applySrc = fs.readFileSync(path.join(ROOT, 'tm-endturn-apply.js'), 'utf8');
const comments = [];
const ast = acorn.parse(applySrc, { ecmaVersion: 'latest', sourceType: 'script', onComment: comments });
function fnSource(name) {   // 这几个助手在模块闭包里，整棵树里按名字找
  let hit = null;
  (function walk(node) {
    if (!node || hit || typeof node.type !== 'string') return;
    if (node.type === 'FunctionDeclaration' && node.id && node.id.name === name) { hit = node; return; }
    Object.keys(node).forEach((k) => { const v = node[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); });
  })(ast);
  if (!hit) throw new Error('tm-endturn-apply.js 里找不到函数 ' + name);
  return applySrc.slice(hit.start, hit.end);
}
function segment(from, to) {   // 写回段按段首注释截：从「from」那条注释起，到其后「to」那条注释止
  const head = (c, p) => c.value.trim().slice(0, p.length) === p;
  const a = comments.find((c) => head(c, from));
  const b = a && comments.find((c) => c.start > a.start && head(c, to));
  if (!a || !b) throw new Error('tm-endturn-apply.js 里找不到写回段 ' + from);
  return applySrc.slice(a.start, b.start);
}
const HELPERS = ['_tmEachAdminDivision', '_tmResolveDivision', '_tmDivisionMissReason', '_tmStripAdminSuffix',
  '_tmOfficialPositionCount', '_tmSeatMatchesDivision', '_tmDivisionsForSeat', '_tmSeatsForDivision'].map(fnSource).join('\n');
const STATUS_SEG = segment('处理地块状态变更', '处理中国化管辖层级变更');
const ADMIN_SEG = segment('处理行政区划变动（AI新通道）', '处理地块状态变更');
const OFFICE_SEG = segment('官制活化 Slice④ 改制裁定 pass', '── 官制树确定性任命');

function sandbox(GM, extra) {
  const c = Object.assign({ console: { log() {}, warn() {}, error() {} }, Date, JSON, Math, GM, P: {}, events: [], failures: [], appointed: [], dismissed: [] }, extra || {});
  c.TM = Object.assign({ FieldPipes: FP, RegionStatus: RS, SimTime: SIM }, c.TM || {});
  c.global = c; c.window = c; c.globalThis = c;
  c.addEB = (cat, text) => c.events.push({ cat, text });
  c._tmRecordSemanticFailure = (kind, ref, reason) => { c.failures.push({ kind, ref, reason }); return false; };
  vm.createContext(c);
  vm.runInContext(HELPERS, c, { filename: 'tm-endturn-apply.js#helpers' });
  return c;
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 仿天启形状：省（官名是完整座名）下挂府（官名是通名「知府」）
function tianqiLikeWorld() {
  return {
    turn: 8,
    adminHierarchy: { player: { divisions: [
      { id: 'div_sx', name: '陕西布政使司', officialPosition: '陕西巡抚', governor: '胡廷宴', children: [
        { id: 'div_xa', name: '西安府', officialPosition: '知府', governor: '' },
        { id: 'div_ya', name: '延安府', officialPosition: '知府', governor: '' }
      ] },
      { id: 'div_bzl', name: '北直隶', officialPosition: '顺天巡抚(北直隶)', governor: '单明诩', children: [
        { id: 'div_dm', name: '大名府', officialPosition: '知府', governor: '' },
        { id: 'div_bd', name: '保定府', officialPosition: '知府', governor: '' },
        { id: 'div_hj', name: '河间府', officialPosition: '知府', governor: '' }
      ] },
      { id: 'div_sxd', name: '山西布政使司', officialPosition: '山西巡抚', governor: '', children: [
        { id: 'div_dt', name: '大同府', officialPosition: '知府', governor: '' },
        { id: 'div_dtx', name: '大同县', officialPosition: '知县', governor: '' }
      ] },
      { id: 'div_pd', name: '皮岛·原账分项', officialPosition: '', governor: '' }
    ] } },
    officeTree: [{ id: 'dfdf', name: '地方督抚', positions: [
      { name: '陕西巡抚', holder: '胡廷宴' }, { name: '大名府知府', holder: '' }, { name: '山西巡抚', holder: '' }
    ], subs: [] }],
    provinceStats: {}
  };
}

console.log('=== ① 找区划 ===');
{
  const G = tianqiLikeWorld();
  const r = (q) => FP.resolveDivision(G, q);
  ok(r('西安府').div && r('西安府').div.id === 'div_xa', '全名正好相等就认');
  ok(r('div_ya').div && r('div_ya').div.name === '延安府', '编号正好相等就认');
  ok(r('陕西').div && r('陕西').div.id === 'div_sx', '去掉「布政使司」后唯一：「陕西」认陕西布政使司');
  ok(r('西安').div && r('西安').div.id === 'div_xa', '去掉「府」后唯一：「西安」认西安府');
  const dt = r('大同');
  ok(!dt.div && dt.candidates.indexOf('大同府') >= 0 && dt.candidates.indexOf('大同县') >= 0, '「大同」同时对上大同府、大同县：认不到，两个都列成候选');
  ok(r('皮岛').div && r('皮岛').div.id === 'div_pd', '带间隔点的名字，点前那段也算全名');
  const miss = r('西安府城');
  ok(!miss.div && miss.candidates.indexOf('西安府') >= 0, '对不上的不认（原先「西安府城」会认到西安府），相近的列成候选');
  ok(!r('山').div, '去后缀剩一个字的不认（「山」不认山西）');
  ok(FP.findDivisionByName(G, '陕西').id === 'div_sx' && FP.findDivisionByName(G, '大同') === null, 'findDivisionByName 走同一规矩');
}

console.log('=== ② AI 挂地块状态 ===');
{
  const G = tianqiLikeWorld();
  const c = sandbox(G);
  vm.runInContext('function applyStatus(p1){' + STATUS_SEG + '\n}', c, { filename: 'tm-endturn-apply.js#region_status_changes' });
  c.applyStatus({ region_status_changes: [
    { action: 'add', region: '大同', name: '兵燹', kind: 'disaster', econPct: -0.2, durationTurns: 3, reason: '套寇入犯' },
    { action: 'add', region: '西安', name: '开埠', kind: 'event', econPct: 0.1, reason: '通商' }
  ] });
  const all = []; (function walk(ds) { ds.forEach((d) => { (d.statusEffects || []).forEach((s) => all.push(d.name + ':' + s.name)); walk(d.children || []); }); })(G.adminHierarchy.player.divisions);
  ok(all.indexOf('西安府:开埠') >= 0, '「西安」的开埠落在西安府');
  ok(!all.some((s) => /兵燹/.test(s)), '「大同」认不到，兵燹哪里都不落（原先落到第一个名字里带「大同」的区划）');
  const f = c.failures.find((x) => x.kind === 'region_status_changes.add' && x.ref === '大同');
  ok(f && /大同府/.test(f.reason) && /大同县/.test(f.reason), '记未落地，原因里列出候选大同府、大同县');
}

console.log('=== ②b AI 挂地块状态：只拦物理上不可能的，期限按日 ===');
{
  const G = tianqiLikeWorld();
  G._tmTime = { version: 1, currentDay: 1000, segments: [] };   // 日钟走到第 1000 日（回合数折不出来：前面有回合被约见截短过）
  const c = sandbox(G);
  vm.runInContext('function applyStatus(p1){' + STATUS_SEG + '\n}', c, { filename: 'tm-endturn-apply.js#region_status_changes' });
  c.applyStatus({ region_status_changes: [
    { action: 'add', region: '西安府', name: '赤地', kind: 'disaster', econPct: -1.5, reason: '大旱' },
    { action: 'add', region: '西安府', name: '大旱', kind: 'disaster', econPct: -0.6, minxinPerTurn: -5, durationDays: 120, reason: '赤地千里' },
    { action: 'add', region: '延安府', name: '兵燹', kind: 'disaster', econPct: -0.3, durationTurns: 3, reason: '旧写法' },
    { action: 'add', region: '大名府', name: '漕运畅通', kind: 'event', econPct: 0.4 },
    { action: 'remove', region: '大名府', name: '漕运阻滞' }
  ] });
  const [xa, ya] = G.adminHierarchy.player.divisions[0].children;
  const dm = G.adminHierarchy.player.divisions[1].children[0];
  const byName = (d, n) => (d.statusEffects || []).find((s) => s.name === n);
  const fRed = c.failures.find((x) => x.kind === 'region_status_changes.add' && x.ref === '西安府');
  ok(!byName(xa, '赤地') && fRed && /至多减尽/.test(fRed.reason), '岁入减过十成（-1.5）：不立，记未落地，原因写「岁入至多减尽」');
  const dh = byName(xa, '大旱');
  ok(dh && dh.econPct === -0.6 && dh.minxinPerTurn === -5, '岁入 -60%、民心每回合 -5 照写（原先夹到 -25%、-2）');
  ok(dh && dh.startDay === 1000 && dh.expiresDay === 1120 && dh.expiresTurn === null, 'durationDays 120：对着日钟记，第 1000 日立、第 1120 日到期');
  const bh = byName(ya, '兵燹');
  ok(bh && bh.expiresDay === 1090 && bh.expiresTurn === null, '旧写法 durationTurns 3：按每回合 30 日折成 90 日（第 1090 日到期）');
  ok(byName(dm, '漕运畅通') && RS.remainingText(byName(dm, '漕运畅通'), G) === '长存', '不写期限＝长存');
  const fRm = c.failures.find((x) => x.kind === 'region_status_changes.remove' && x.ref === '大名府');
  ok(fRm && /漕运阻滞/.test(fRm.reason) && /现有：漕运畅通/.test(fRm.reason), '删一条该地没有的状态：记未落地，列出该地现有的（原先一声不吭）');
  globalThis.P = { time: { daysPerTurn: 10 } };   // 晚唐每回合 10 日
  try {
    c.applyStatus({ region_status_changes: [{ action: 'add', region: '保定府', name: '兵燹', kind: 'disaster', econPct: -0.3, durationTurns: 3 }] });
  } finally { delete globalThis.P; }
  const bd = G.adminHierarchy.player.divisions[1].children[1];
  ok(byName(bd, '兵燹') && byName(bd, '兵燹').expiresDay === 1030, '每回合 10 日的剧本：durationTurns 3 折成 30 日');
  const text = CTX.appendPromptPolicyContext('', { GM: G });
  ok(/西安府：大旱（灾异，岁入-60%，民心每回合-5，余120日）/.test(text), 'AI 读回按日记的状态写「余120日」');
}

console.log('=== ③ AI 区划变动任免地方官 ===');
{
  const G = tianqiLikeWorld();
  const c = sandbox(G, {
    clamp: (n, lo, hi) => Math.max(lo, Math.min(hi, n)),
    findCharByName: () => null, _tmApplyLoyaltyDelta() {},
    _offAppointPerson(pos, person) { c.appointed.push(pos.name + '=' + person); pos.holder = person; return { ok: true }; },
    _offDismissPerson(pos, person) { c.dismissed.push(pos.name + '-' + person); if (pos.holder === person) pos.holder = ''; return { ok: true }; }
  });
  vm.runInContext('function applyAdmin(p1){' + ADMIN_SEG + '\n}', c, { filename: 'tm-endturn-apply.js#admin_changes' });
  c.applyAdmin({ admin_changes: [{ action: 'appoint_governor', division: '大名府', person: '卢象升', reason: '擢' }] });
  const dm = G.adminHierarchy.player.divisions[1].children[0];
  ok(dm.governor === '卢象升', '大名府主官是卢象升');
  ok(c.appointed.join('|') === '大名府知府=卢象升', '官制里只动「大名府知府」这一座，经官制任命接口（原先比通名「知府」）');
  c.applyAdmin({ admin_changes: [{ action: 'appoint_governor', division: '陕西', person: '武之望', reason: '代' }] });
  ok(G.adminHierarchy.player.divisions[0].governor === '武之望', '「陕西」认到陕西布政使司，主官换人');
  ok(c.dismissed.indexOf('陕西巡抚-胡廷宴') >= 0 && G.officeTree[0].positions[0].holder === '武之望', '陕西巡抚座：旧任胡廷宴卸任、武之望到任');
  c.applyAdmin({ admin_changes: [{ action: 'remove_governor', division: '大名府', reason: '丁忧' }] });
  ok(dm.governor === '' && G.officeTree[0].positions[1].holder === '' && c.dismissed.indexOf('大名府知府-卢象升') >= 0, '罢大名府主官：区划与那一座一起清');
  c.applyAdmin({ admin_changes: [{ action: 'appoint_governor', division: '不存在府', person: '某人' }] });
  const f = c.failures.find((x) => x.kind === 'admin_changes.appoint_governor' && x.ref === '不存在府');
  ok(f && /认不到区划/.test(f.reason), '认不到的区划记未落地（原先一声不吭地丢掉）');
}

console.log('=== ④ 官制任命同步地方主官 ===');
{
  function officeSandbox() {
    const G = tianqiLikeWorld();
    G.sid = 'tianqi-like'; G.month = 9; G.chars = [{ id: 'c-lu', name: '卢象升', alive: true, faction: '明' }];
    G.facs = []; G.guoku = { money: 1e6, balance: 1e6 }; G.huangquan = { index: 60 }; G.huangwei = { index: 60 };
    G.dynamicInstitutions = []; G.customOffices = []; G._pendingMemorials = []; G._pendingClarifications = [];
    const c = { console: { log() {}, warn() {}, error() {} }, Date, JSON, Math, setTimeout() {}, clearTimeout() {},
      P: { conf: { officeActivationEnabled: false } }, GM: G, events: [], failures: [],
      toast() {}, _dbg() {}, callAI: async () => null,
      _tmBuildOfficeMoveExitMap() { return {}; }, _tmApplyLoyaltyDelta() {}, findCharByName(name) { return G.chars.find((ch) => ch.name === name); } };
    c.addEB = (cat, text) => c.events.push({ cat, text });
    c._tmRecordSemanticFailure = (kind, ref, reason) => { c.failures.push({ kind, ref, reason }); return false; };
    c.window = c; c.globalThis = c; c.global = c;
    vm.createContext(c);
    for (const name of ['tm-office-runtime.js', 'tm-office-runtime-summary-appoint.js', 'tm-office-system.js', 'tm-office-flags.js', 'tm-office-creation.js', 'tm-office-reform.js', 'tm-fiscal-engine.js', 'tm-edict-parser.js']) {
      vm.runInContext(fs.readFileSync(path.join(ROOT, name), 'utf8'), c, { filename: name });
    }
    c.TM = c.TM || {}; c.TM.FieldPipes = FP;
    vm.runInContext(HELPERS, c, { filename: 'tm-endturn-apply.js#helpers' });
    vm.runInContext('function applyOffice(p1){' + OFFICE_SEG + '\n}', c, { filename: 'tm-endturn-apply.js#office_changes' });
    return c;
  }
  const c = officeSandbox();
  c.applyOffice({ office_changes: [{ action: 'appoint', dept: '地方督抚', position: '大名府知府', person: '卢象升', reason: '擢' }] });
  const kids = c.GM.adminHierarchy.player.divisions[1].children;
  ok(kids[0].governor === '卢象升', '任「大名府知府」，大名府主官同步为卢象升（原先座名带地名，一个府都对不上）');
  ok(kids[1].governor === '' && kids[2].governor === '', '保定府、河间府不受牵连');
  const others = []; (function walk(ds) { ds.forEach((d) => { if (d.governor === '卢象升' && d.id !== 'div_dm') others.push(d.name); walk(d.children || []); }); })(c.GM.adminHierarchy.player.divisions);
  ok(others.length === 0, '全国别的府都没挂上卢象升');
}
{
  // 天启、晚唐真剧本：座和区划逐一对，看有没有一座对上多个区划
  for (const file of ['天启七年·九月（官方）.json', '晚唐·开成五年（官方）.json']) {
    const sc = JSON.parse(fs.readFileSync(path.join(REPO, 'scenarios', file), 'utf8'));
    const G = { adminHierarchy: sc.adminHierarchy, officeTree: sc.officeTree };
    const c = sandbox(G);
    let one = 0, many = 0;
    (function walk(ns) { (ns || []).forEach((n) => { (n.positions || []).forEach((p) => { const k = c._tmDivisionsForSeat(G, p.name, n.name).length; if (k === 1) one++; else if (k > 1) many++; }); walk(n.subs); }); })(sc.officeTree);
    const tag = file.slice(0, 2);
    ok(many === 0, tag + '：没有一座对上多个区划');
    if (tag === '天启') {
      ok(one === 18, '天启：十八个地方座各对上一个区划（实 ' + one + '）');
      ok(c._tmDivisionsForSeat(G, '知府', '地方督抚').length === 0, '天启：通名「知府」对不上任何府（原先只比官名，会对上 136 个府）');
      const dm = c._tmDivisionsForSeat(G, '大名府知府', '地方督抚');
      ok(dm.length === 1 && dm[0].name === '大名府', '天启：「大名府知府」只对上大名府');
    } else {
      ok(one === 42, '晚唐：四十二个地方座各对上一个区划（实 ' + one + '）');
    }
  }
}

console.log('=== ⑤ AI 读回地块状态 ===');
{
  const G = tianqiLikeWorld();
  const xa = G.adminHierarchy.player.divisions[0].children[0];
  RS.add(xa, { kind: 'disaster', name: '民变扰攘', econPct: -0.12, minxinPerTurn: -0.4, durationTurns: 2, source: 'revolt' }, G);
  RS.add(xa, { kind: 'disaster', name: '流寇劫掠', econPct: -0.08, minxinPerTurn: -1.5, durationTurns: 2, source: 'roving' }, G);
  const text = CTX.appendPromptPolicyContext('', { GM: G });
  ok(/西安府：民变扰攘（灾异，岁入-12%，民心每回合-0\.4，余2回合）/.test(text), 'AI 读得到「民变扰攘」及其效果、余期（原先只看到 disaster）');
  ok(/西安府：流寇劫掠/.test(text), 'AI 读得到「流寇劫掠」');
  const dm = G.adminHierarchy.player.divisions[1].children[0];
  dm.statusEffects = [];
  for (let i = 0; i < 45; i++) dm.statusEffects.push(RS.normalize({ kind: 'event', name: '杂事' + i, econPct: 0.01 }, G));
  const text2 = CTX.appendPromptPolicyContext('', { GM: G });
  const listed = (text2.match(/：杂事\d+（/g) || []).length;
  ok(/民变扰攘/.test(text2) && /流寇劫掠/.test(text2), '排在前面的西安府两条照样列上');
  ok(listed === 38 && /另有 7 条未列/.test(text2), '全国列满 40 条，超出的写明另有 7 条未列（原先列满 12 条就不提了；实列 ' + listed + '）');
}

console.log('[smoke-division-exact-name] ' + (fail ? 'FAIL' : 'PASS') + ' — ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
