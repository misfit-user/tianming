#!/usr/bin/env node
'use strict';
// smoke-army-recruit-cost — 验证「募兵接国库花费门」(#2·2026-06-14)
// 在 vm 沙箱实跑真 applyAIArmyChange（非重新实现）：
//   A 玩家建军→按兵种单价扣国库银粮 + 标 _recruitChargedTurn（仅作历史凭据）
//   B 敌军建军→绝不动玩家国库
//   C 玩家军募兵性扩编→扣费
//   D 玩家军调防/援军（无募字·非本回合新建）→不扣
//   E 国库不继→尽扣记欠 + 新军士气挫
//   F 源契约：玩家诏书建军路径走 applyAIArmyChange
//   H 旧报价无权记账，待核实募逐笔付费，副本不借正式账，诏令失败回滚
//   I 同名按编号和军籍消歧，拒绝归属冲突；J 审核 Agent 真实写口和预演对象隔离
//   可加 --official 复跑三份官方剧本的初值（不启动整个游戏，不写回剧本）。

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
function assert(c, m){ if(!c) throw new Error('[assert] ' + m); passed++; }

function build(guoku) {
  const eb = [];
  const ctx = {
    console: { log(){}, warn(){}, info(){}, error(){}, debug() {} },
    Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
    isFinite, isNaN, parseInt, parseFloat, Promise, Symbol, Map, Set,
    Error, TypeError, RangeError,
    setTimeout: () => 0, clearTimeout: () => {}
  };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  ctx.GM = {
    turn: 5,
    chars: [], facs: [{ name: '明朝廷', isPlayer: true }], parties: [], classes: [],
    armies: [{ name: '神龙军', faction: '明朝廷', soldiers: 5000, size: 5000, strength: 5000, morale: 70, type: '步军', _createdTurn: 1 }],
    guoku: Object.assign({ money: 100000, grain: 100000, cloth: 10000 }, guoku || {}),
    _turnReport: []
  };
  ctx.P = { playerInfo: { factionName: '明朝廷' }, conf: {} };
  ctx._eb = eb;
  ctx.addEB = (cat, msg) => { eb.push(cat + '|' + msg); };
  ctx.TM = { errors: { capture(){}, captureSilent(){} } };
  // FiscalEngine.spendFromGuoku 仿真：尽扣可用·报 deficit
  ctx.FiscalEngine = {
    spendFromGuoku(amounts, tag) {
      const g = ctx.GM.guoku, out = {};
      ['money', 'grain', 'cloth'].forEach(k => {
        const want = Math.max(0, Number(amounts[k]) || 0);
        const have = Math.max(0, Number(g[k]) || 0);
        const ded = Math.min(want, have);
        g[k] = have - ded;
        out[k] = { deducted: ded, deficit: want - ded };
      });
      return { ok: true, deducted: out };
    }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-ai-change-pathutils.js'), 'utf8'), ctx, { filename: 'pathutils' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-ai-change-army.js'), 'utf8'), ctx, { filename: 'army' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-army-units.js'), 'utf8'), ctx, { filename: 'army-units' });   // 募兵历练稀释(刀3)依赖 TMArmyUnits.diluteVeterancy
  // 全局 applyAIArmyChange 由 applier 模块 alias；此处直接取 army 模块导出
  ctx.applyAIArmyChange = ctx.TM && ctx.TM.AIChange && ctx.TM.AIChange.Army && ctx.TM.AIChange.Army.applyAIArmyChange;
  assert(typeof ctx.applyAIArmyChange === 'function', 'applyAIArmyChange 可调用');
  return ctx;
}

// ── A. 玩家建军 → 扣国库 ──
{
  const ctx = build();
  const m0 = ctx.GM.guoku.money, g0 = ctx.GM.guoku.grain;
  ctx.applyAIArmyChange({ name: '京营新军', action: 'create', soldiers: 10000, faction: '明朝廷', branch: '募兵' }, { source: 'edict.build_army' });
  const m1 = ctx.GM.guoku.money, g1 = ctx.GM.guoku.grain;
  assert(m0 - m1 === 20000, 'A 玩家建军1万·扣银 10000×2=20000（实扣 ' + (m0 - m1) + '）');
  assert(g0 - g1 === 10000, 'A 玩家建军1万·扣粮 10000×1=10000（实扣 ' + (g0 - g1) + '）');
  const a = ctx.GM.armies.find(x => x.name === '京营新军');
  assert(a && a._recruitChargedTurn === 5, 'A 标记 _recruitChargedTurn=本回合');
  assert(a && a._recruitCost && a._recruitCost.silver === 20000, 'A _recruitCost.silver 记账');
  assert(ctx._eb.some(s => s.indexOf('募京营新军') >= 0), 'A 落事件栏可见');
}

// ── B. 敌军建军 → 不动玩家国库 ──
{
  const ctx = build();
  ctx.GM.facs.push({ name: '后金' });
  const m0 = ctx.GM.guoku.money;
  ctx.applyAIArmyChange({ name: '后金正白旗', action: 'create', soldiers: 10000, faction: '后金', branch: '骑兵' }, { source: 'ai_military_change' });
  assert(ctx.GM.guoku.money === m0, 'B 敌军建军·玩家国库分文不动（' + m0 + '→' + ctx.GM.guoku.money + '）');
  const a = ctx.GM.armies.find(x => x.name === '后金正白旗');
  assert(a && a._recruitChargedTurn === undefined, 'B 敌军不标 _recruitChargedTurn');
}

// ── C. 玩家军募兵性扩编 → 扣费 ──
{
  const ctx = build();
  const m0 = ctx.GM.guoku.money;
  ctx.applyAIArmyChange({ name: '神龙军', soldiers_delta: 3000, reason: '招募新兵充实行伍', action: 'recruit' }, { source: 'ai_military_change' });
  assert(m0 - ctx.GM.guoku.money === 6000, 'C 募兵3000·扣银 3000×2=6000（实扣 ' + (m0 - ctx.GM.guoku.money) + '）');
  assert(ctx.GM.armies[0].soldiers === 8000, 'C 兵额 5000→8000');
}

// ── D. 玩家军调防/援军（无募字·非本回合新建）→ 不扣 ──
{
  const ctx = build();
  const m0 = ctx.GM.guoku.money;
  ctx.applyAIArmyChange({ name: '神龙军', soldiers_delta: 2000, reason: '调防援京', action: 'reinforce' }, { source: 'ai_military_change' });
  assert(ctx.GM.guoku.money === m0, 'D 调防增兵·非募兵·不扣国库（' + m0 + '→' + ctx.GM.guoku.money + '）');
  assert(ctx.GM.armies[0].soldiers === 7000, 'D 兵额仍增 5000→7000（兵力照动·只是不收募兵开销）');
}

// ── E. 国库不继 → 尽扣记欠 + 新军士气挫 ──
{
  const ctx = build({ money: 5000, grain: 100000 });
  ctx.applyAIArmyChange({ name: '勤王新军', action: 'create', soldiers: 10000, faction: '明朝廷', branch: '募兵', morale: 60 }, { source: 'edict.build_army' });
  assert(ctx.GM.guoku.money === 0, 'E 国库银 5000 被尽扣至 0');
  const a = ctx.GM.armies.find(x => x.name === '勤王新军');
  assert(a && a.morale === 48, 'E 欠饷→新军士气 60→48（实 ' + (a && a.morale) + '）');
  assert(a && a._recruitArrears === 5, 'E 标记欠饷回合');
  assert(ctx._eb.some(s => s.indexOf('欠银') >= 0), 'E 事件栏明示欠银');
}

// ── F. 源契约 ──
{
  const edict = fs.readFileSync(path.join(ROOT, 'tm-endturn-edict.js'), 'utf8');
  assert(/armyBuilds[\s\S]{0,400}applyAIArmyChange|_applyArmy\(\{/.test(edict), 'F 玩家诏书建军走 applyAIArmyChange（扣费点覆盖玩家路径）');
}

// ── G. 募兵新兵稀释累计历练(§12.3·整编屏刀3·老兵金贵) ──
{
  const ctx = build();
  const army = ctx.GM.armies[0];                 // 神龙军 5000
  army.quality = '精锐'; army.veterancy = 30;     // 基线55+累计30→有效历练85
  ctx.applyAIArmyChange({ name: '神龙军', soldiers_delta: 1000, reason: '招募新兵充实行伍', action: 'recruit' }, { source: 'ai_military_change' });
  assert(army.soldiers === 6000, 'G 募兵 5000→6000');
  assert(army.veterancy < 30 && army.veterancy > 0, 'G 募1000绿兵入5000老兵→累计历练部分稀释 30→' + army.veterancy + '(老兵金贵·§12.3)');
  // 调防增兵(非募绿兵·老兵转隶) → 不稀释
  const ctx2 = build();
  const a2 = ctx2.GM.armies[0]; a2.quality = '精锐'; a2.veterancy = 30;
  ctx2.applyAIArmyChange({ name: '神龙军', soldiers_delta: 1000, reason: '调防援京', action: 'reinforce' }, { source: 'ai_military_change' });
  assert(a2.veterancy === 30, 'G 调防增兵(非募绿兵)→历练不稀释(老兵转隶·非新募·与不扣费同条件)');
}

// ── H. 真诏令、军队写口和财政账；只替换模型响应并跳过无关子调用。 ──
async function checkRecruitment(sc) {
  const c = build(), g = c.GM;
  c._dbg = c.showLoading = () => {};
  c.P.ai = { sc18Lite: false };
  g.conv = [];
  g.facs.push({ name: '后金', treasury: { money: 20000, grain: 20000, cloth: 3000 } });
  for (const file of ['tm-number-parser.js', 'tm-endturn-edict.js', 'tm-fiscal-engine.js',
    'tm-armory.js', 'tm-endturn-agent-write-tools.js', 'tm-endturn-followup-helpers.js', 'tm-endturn-followup.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), c, { filename: file });
  }
  if (sc) {
    c.P.playerInfo = sc.playerInfo;
    g.sid = sc.id;
    g.facs = sc.factions;
    g.armies = sc.military.initialTroops?.length ? sc.military.initialTroops : sc.military.armies;
    g.guoku = { money: sc.guoku.initialMoney, grain: sc.guoku.initialGrain, cloth: sc.guoku.initialCloth };
    c.TMArmory.seedFromScenario(g, sc.guoku);
  }
  const player = c.P.playerInfo.factionName;
  const other = g.facs.find(f => f.name && !f.isPlayer && f.name !== player);
  const { money, grain, cloth } = g.guoku;
  const paidFor = (n, world = g) => world.guoku.money === money - 2 * n &&
    world.guoku.grain === grain - n && world.guoku.cloth === cloth;
  const accounts = () => JSON.stringify([g.guoku, other.treasury, g.armies, g._turnReport, c._eb]);
  async function sc18(quotes, changes = []) {
    const calls = [];
    const payload = { military_situation: '复核兵额', recruitment_costs: quotes, supplementary_army_changes: changes };
    g._turnAiResults = {};
    const ctx = { results: { sc1: {} }, subcalls: {
      _tok: n => n, _checkTruncated() {},
      _parseOrRepairJsonResult: async raw => ({ raw, parsed: JSON.parse(raw) }),
      _callEndturnAI: async (body, opts) => {
        calls.push({ id: opts.id, prompt: body.messages[1].content });
        return { ok: true, data: {}, raw: JSON.stringify(payload) };
      },
      _runSubcall: async (id, label, tier, fn) => id === 'sc18' ? fn() : null,
      _runSubcallBatch: async (name, jobs) => Promise.all(jobs.map(fn => fn())),
      _queuePostTurnSubcall() {}, _flushQueuedPostTurnSubcalls() {}
    }};
    await c.TM.Endturn.AI.followup.run(ctx);
    assert(calls.length === 1 && calls[0].id === 'sc18' && ctx.results.sc18?.military_situation === payload.military_situation, 'H 完整 SC18 返回');
    return calls[0].prompt;
  }

  const edicts = c.extractEdictActions('组建澄江营五百人。组建月湖营。');
  assert(c.applyEdictActions(edicts).ok, 'H 奉诏建军');
  const paid = g.armies.find(a => a.name === '澄江营'), pending = g.armies.find(a => a.name === '月湖营');
  assert(paid.soldiers === 500 && paid._recruitCost.silver === 1000 && paidFor(500), 'H 定额实募才扣款');
  assert(pending.soldiers === 0 && pending._pendingMilitarySizing && !pending._recruitCost, 'H 未定额先入册，不付费');
  const npc = c.applyAIArmyChange({ name: '乙部新军', action: 'create', soldiers: 500, faction: other.name }, { source: 'endturn.army_changes' }).army;
  assert(npc.faction === other.name && !npc._recruitCost && paidFor(500), 'H 他方新军未扣本方');
  // 旧档：同名跨方、无主，及只有历史单据而没有回合标记的军。
  g.armies.push({ name: '同名军', faction: player, _createdTurn: 5 }, { name: '同名军', faction: other.name, _createdTurn: 5 },
    { name: '无主军', _createdTurn: 5 }, { name: '旧单军', faction: player, _createdTurn: 5, _recruitCost: { turn: 4, silver: 123 } });
  const quote = a => ({ name: a.name, silver: 1000, grain: 500, cloth: 20 });
  const before = accounts();
  const prompt = await sc18([quote(npc)]);
  assert(accounts() === before, 'H NPC 单报不改双方账、名册、军报和事件');
  assert(prompt.includes('supplementary_army_changes') && !prompt.includes('recruitment_costs'), 'H SC18 只征求兵额，不征求自由报价');
  const repeated = [quote(npc), ...g.armies.map(quote), { name: pending.name, money: 99001, cloth: 99999 }];
  await sc18(repeated);
  await sc18(repeated);
  assert(accounts() === before, 'H 重报和重放不追扣、不清待核、不改旧单或同名军');
  await sc18(repeated, [170, 230].map(n => ({ name: pending.name, faction: pending.faction, soldiers_delta: n, reason: '招募' })));
  assert(pending.soldiers === 400 && !pending._pendingMilitarySizing && pending._recruitCost.silver === 800, 'H 实募两笔同军同回合都生效');
  assert(paidFor(900) && g.guoku.ledgers.money.sinks['募兵·月湖营'] === 800, 'H 银粮只按实际增量入账');
  assert(g._turnReport.filter(x => x.field === 'recruitCost').map(x => x.silver).join('/') === '1000/340/460', 'H 实际三笔各记一次');
  const settled = accounts();
  await sc18(repeated);
  assert(accounts() === settled, 'H 已核兵额重放报价不再付费');

  // 预演副本走同一计价规则，但不动正式库、武库、名册或财政事件。
  const world = JSON.parse(JSON.stringify(g));
  const preview = { world, preview: true };
  const create = { name: '试算营', action: 'create', soldiers: 500, faction: player };
  assert(c.applyAIArmyChange(create, preview).created, 'H 副本建军');
  assert(c.applyAIArmyChange({ name: paid.name, soldiers_delta: 100, reason: '招募' }, preview).changed, 'H 副本增募');
  assert(paidFor(1500, world) && accounts() === settled, 'H 预演两笔只扣副本');
  assert(c.applyAIArmyChange(create, { preview: true }).ok === false && accounts() === settled, 'H 没有副本不得把正式世界当预演');
  const shallow = { ...world, guoku: { ...g.guoku } };
  assert(!c.applyAIArmyChange(create, { world: shallow, preview: true }).ok && accounts() === settled, 'H 浅拷贝共用账本也不得扣款');

  // 真诏令事务：第二支登记失败时，第一支已发生的国库、武库和军报变动必须一并回滚。
  const book = () => JSON.stringify([g.guoku, g.armies, g._turnReport]);
  const snapshot = book(), api = c.TM.AIChange.Army, apply = api.applyAIArmyChange;
  let rolledBack = false;
  try {
    api.applyAIArmyChange = (change, opts) => {
      if (change.name === '退回营') throw new Error('测试登记失败');
      return apply(change, opts);
    };
    c.applyEdictActions(c.extractEdictActions('组建先行营一百人。组建退回营五十人。'));
  } catch (err) {
    rolledBack = err.message === '测试登记失败';
  } finally {
    api.applyAIArmyChange = apply;
  }
  assert(rolledBack && book() === snapshot, 'H 诏令执行失败后不留已扣账或新军');
  // 同名军须按军籍或编号消歧；付费和其它变更必须在同一目标上，不能先扣后改隶。
  const left = { id: 'lhs', name: '双旗营', faction: player, soldiers: 8000, _createdTurn: 1 };
  const right = { id: 'rhs', name: '双旗营', faction: other.name, soldiers: 30000, _createdTurn: 1, _edictBuilt: true };
  g.armies.push(left, right, { id: 'none', name: '无籍营', soldiers: 5000, _createdTurn: 1 });
  const inc = { name: left.name, soldiers_delta: 500, reason: '招募' };
  await sc18([], [{ ...inc, faction: other.name }]);
  assert(paidFor(900) && left.soldiers === 8000 && left.faction === player && right.soldiers === 30500 &&
    right.faction === other.name && !right._recruitCost, 'I 同名 NPC 旧诏建军只增本军，不扣玩家');
  await sc18([], [{ ...inc, armyId: right.id }]);
  assert(paidFor(900) && left.soldiers === 8000 && right.soldiers === 31000, 'I 唯一军号可消歧，也不信旧诏建标记');
  const unchanged = book();
  for (const invalid of [
    inc, { name: left.name, armyId: left.id, soldiers_delta: 100 },
    { ...inc, name: npc.name, armyName: paid.name }, { ...inc, name: paid.name, army: npc.name },
    { name: left.name, armyId: left.id, delta: 100, reason: '叙事军队数值补录', source: 'narrative.army_fields' },
    { ...inc, name: '无籍营' }, { ...inc, name: paid.name, faction: other.name },
    { ...inc, name: paid.name, armyId: right.id }, { ...inc, armyId: 'missing' },
    { ...inc, faction: player, owner: other.name }, { ...inc, faction: player, factionId: 'missing' },
    { ...inc, name: '无籍新营', source: 'edict.build_army' }, { ...inc, name: '幽灵新营', faction: '未登记之方' }
  ]) {
    await sc18([], [invalid]);
    assert(book() === unchanged && g.armies.includes(left) && g.armies.includes(right), 'I 未识别、无主、冲突均拒整条并保留军队引用');
  }
  assert(c._eb.some(s => s.includes('军事待核') && s.includes('双旗营')), 'I SC18 模糊招募可见退回原因');
  await sc18([], [{ ...inc, armyName: '双旗·营', armyId: left.id }]);
  assert(paidFor(1400) && left.soldiers === 8500 && right.soldiers === 31000 && left._recruitCost.silver === 1000, 'I 本方同名军按编号实募一次');
  const legacy = { name: '旧籍营', owner: player, soldiers: 50 };
  g.armies.push(legacy);
  assert(c.applyAIArmyChange({ ...inc, name: legacy.name }, { source: 'political-command' }).ok &&
    legacy.soldiers === 550 && paidFor(1900), 'I 旧档既有军籍不靠诏建标记也能实募');
  assert(c.applyAIArmyChange({ name: legacy.name, soldiers_delta: -15, reason: '病损' }).ok &&
    legacy.soldiers === 535 && paidFor(1900), 'I 独立减员不触发募费');
  const tools = c.TM.Endturn.AgentWriteTools;
  const props = tools.defs().find(x => x.name === 'command_army').parameters.properties;
  assert(props.armyId && props.id && props.factionId && props.reason, 'J Agent 声明军号、别名、所属和原因');
  const command = x => tools.handle('command_army', { armyName: left.name, ...x }, { GM: g });
  assert(!(await command({ name: npc.name, armyId: left.id, soldiersDelta: 100, action: 'recruit' })).ok &&
    paidFor(1900) && left.soldiers === 8500, 'J Agent 不得静默丢弃同条冲突的两个军名');
  const wrong = await command({ armyId: right.id, faction: player, soldiersDelta: 100, action: 'recruit' });
  assert(!wrong.ok && wrong.text.includes('未扣款') && paidFor(1900) && left.soldiers === 8500 && right.soldiers === 31000, 'J 军号与军籍冲突，Agent 明示拒绝');
  assert((await command({ id: right.id, soldiers: 31100, reason: '招募' })).ok && right.soldiers === 31100 &&
    left.soldiers === 8500 && paidFor(1900), 'J 同名绝对额按目标军自身原额换算，非本方不收费');
  assert((await command({ armyId: left.id, soldiersDelta: 100, action: 'recruit' })).ok &&
    left.soldiers === 8600 && paidFor(2000), 'J Agent 仅报 recruit 也计价');
  assert((await command({ id: left.id, soldiersDelta: 100, reason: '招募' })).ok &&
    left.soldiers === 8700 && paidFor(2100), 'J Agent 仅报募兵原因也计价');

  for (const target of [{ faction: other.name }, { armyId: right.id, faction: other.name }]) {
    const expected = right.soldiers - 1000;
    const result = await command({ ...target, soldiers: expected, reason: '病损' });
    assert(result.ok && right.soldiers === expected && right.faction === other.name &&
      left.soldiers === 8700 && left.faction === player && paidFor(2100), 'J 同名绝对兵额下调只写核准的目标军');
  }

  for (const reason of ['援兵', '增援', '援军']) {
    const expected = left.soldiers + 100;
    await sc18([], [{ name: left.name, armyId: left.id, soldiers_delta: 100, reason }]);
    assert(left.soldiers === expected && paidFor(2100), 'J SC18 ' + reason + '不是新募，正常调入而不计价');
  }

  const firstCount = left.soldiers;
  for (const identity of [{ faction: other.name }, { armyId: right.id }, { armyId: right.id, faction: other.name }]) {
    const expected = right.soldiers - 100;
    await sc18([], [{ name: left.name, soldiers_delta: -100, reason: '病损', ...identity }]);
    assert(right.soldiers === expected && left.soldiers === firstCount && left.faction === player &&
      right.faction === other.name && paidFor(2100), 'K 同名减员只写消歧后的军队，不能借机改隶');
  }
  const lossBook = book();
  for (const identity of [{}, { armyId: left.id, faction: other.name }, { armyId: 'not-registered' },
    { armyId: right.id, id: left.id }, { armyName: paid.name, faction: other.name }]) {
    await sc18([], [{ name: left.name, soldiers_delta: -100, reason: '病损', ...identity }]);
    assert(book() === lossBook, 'K 军号、军名或军籍冲突的负额不改军籍和兵数');
  }

  c.TMArmory.add(g, { '兵刃': 2000, '甲胄': 2000 }, '试算');
  const live = accounts();
  const copy = () => JSON.parse(JSON.stringify(g));
  for (const share of [
    w => { w.armies = g.armies.slice(); }, w => { w._turnReport = g._turnReport; },
    w => { w.guoku.ledgers = { ...g.guoku.ledgers }; }, w => { w.guoku.armory = g.guoku.armory; },
    w => { w.guoku.ledgers.money.sinks = g.guoku.ledgers.money.sinks; }
  ]) {
    const w = copy(); share(w);
    assert(!apply({ ...inc, armyId: left.id }, { world: w, preview: true }).ok && accounts() === live, 'J 浅拷贝预演不污染真实兵数、支出分录、库存和报告');
  }
  let orders = 0;
  c.TM.CommandAuthority = { prepare() { orders++; return { allowed: true }; } };
  assert(!apply({ ...inc, armyId: left.id, destination: '南京' }, { world: copy(), preview: true }).ok &&
    !orders && accounts() === live, 'J 混合行军的预演不触发真实军令链');
  if (sc) console.log('PASS', sc.id, player, other.name, '银粮布', [g.guoku.money, g.guoku.grain, g.guoku.cloth]);
}

(async () => {
  await checkRecruitment();
  if (process.argv.includes('--official')) {
    const dir = path.join(ROOT, '..', 'scenarios');
    for (const name of ['天启七年·九月', '晚唐·开成五年', '绍宋·建炎元年八月']) {
      await checkRecruitment(JSON.parse(fs.readFileSync(path.join(dir, name + '（官方）.json'), 'utf8')));
    }
  }
  console.log('PASS smoke-army-recruit-cost · ' + passed + ' 断言');
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
