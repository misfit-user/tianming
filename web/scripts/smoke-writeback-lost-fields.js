#!/usr/bin/env node
'use strict';
// 主推演输出里落账器认得的字段，走过回合回写要真落账（12-07 普查查出的漏传）。
//
// 主写回把主推演输出交给落账器 applyAITurnChanges 时，交的那份清单（tm-endturn-apply-stages.js 的
// _mainWritebackBatch1）是一个字段一个字段列的。没列上的，过了预检还在输出里，到这一步一声不响丢掉，
// 落空清单里也没有。这里装上游戏页的全部脚本，往主推演输出里放一条，跑真的预检和回写，看账上落没落。
// 末两例在推演阶段：专项推演（sc1c）写的地方官自办要并进主推演输出；主推演只在没人落的旧名里写了东西，不当成形。

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const golden = require('./verify-writeback-golden');
const runmain = require('./verify-runmain-golden');

const WEB = path.resolve(__dirname, '..');
const HEADLESS = path.join(__dirname, 'headless-smoke.js');

let assertions = 0;
function ok(cond, msg) {
  assertions++;
  if (!cond) { console.error('[smoke-writeback-lost-fields] FAIL ' + msg); process.exit(1); }
}

function loadHeadlessHelpers() {
  const source = fs.readFileSync(HEADLESS, 'utf8')
    .replace(/^#![^\n]*\n/, '')
    .replace(/\nmain\(\);\s*$/, '\nreturn { makeStubs, parseIndexHtmlScripts };');
  const factory = new Function('require', 'process', '__dirname', '__filename', 'module', 'exports', source);
  return factory(require, process, __dirname, HEADLESS, { exports: {} }, {});
}
const helpers = loadHeadlessHelpers();

// 游戏页的脚本按 index.html 的次序装起来（测试套件那支不装）
function boot() {
  const env = helpers.makeStubs();
  env.win.console = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const sandbox = vm.createContext(env.win);
  const scripts = helpers.parseIndexHtmlScripts({ includeLazyScenarios: false });
  const cutoff = scripts.findIndex((src) => path.basename(src) === 'tm-test-harness.js');
  const errors = [];
  for (const src of (cutoff >= 0 ? scripts.slice(0, cutoff) : scripts)) {
    const abs = path.join(WEB, src);
    if (!fs.existsSync(abs)) { errors.push(src + '：文件不在'); continue; }
    sandbox.document.currentScript = { src: 'http://127.0.0.1/' + String(src).replace(/\\/g, '/') };
    try { vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: src, timeout: 20000 }); }
    catch (e) { errors.push(src + '：' + (e && e.message)); }
    finally { sandbox.document.currentScript = null; }
  }
  if (errors.length) throw new Error('游戏页脚本没装全：\n  ' + errors.join('\n  '));
  vm.runInContext('Math.random = function () { return 0.42; };', sandbox);
  return sandbox;
}

// 写回金样那个小世界（崇祯朝、东林浙党、吏部），补上国库和事件簿；主推演输出只放要测的那一样
async function runWriteBack(world, sc1, setup) {
  const sandbox = boot();
  sandbox.GM = Object.assign(golden.makeBaseGM(), { evtLog: [], rels: {} }, world || {});
  vm.runInContext('if (typeof P === "undefined" || !P) P = {}; P.playerInfo = P.playerInfo || { characterName: "崇祯" }; GM = this.GM;', sandbox);
  if (setup) setup(sandbox);
  const ctx = {
    input: {}, prompt: { sc: {} }, subcalls: {}, results: { sc1: Object.assign({ shizhengji: '' }, sc1) }, apply: {}, followup: {}, record: {},
    meta: { errors: [], warnings: [], timing: {}, retries: {} }
  };
  await sandbox.TM.Endturn.AI.apply.writeBack(ctx);
  return { sandbox, G: sandbox.GM, ctx };
}

function eventBookMentions(G, re) {
  return (G.evtLog || []).some((e) => re.test(JSON.stringify(e)));
}

async function main() {
  // ── 采买军备 armory_procurement：玩家下诏市买、外购军械，银换军械入武库 ──
  {
    const { sandbox, G } = await runWriteBack(
      { guoku: { money: 100000 } },
      { shizhengji: '诏市买火器三百以备边。', armory_procurement: [{ category: '火器', quantity: 300, channel: '市买', reason: '诏市买火器以备边' }] }
    );
    const AR = sandbox.TMArmory;
    ok(AR && typeof AR.stock === 'function', '武库模块装上了');
    ok(AR.stock(G, '火器') >= 300, '采买军备：火器入了武库（实得 ' + AR.stock(G, '火器') + '）');
    ok(G.guoku.money < 100000, '采买军备：国库扣了银（余 ' + G.guoku.money + '）');
    ok(eventBookMentions(G, /采买火器/), '采买军备：事件簿记了采买');
  }

  // ── 改换门庭 allegiance_changes：人物因当回合事由改投他势力 ──
  // 叙事留空：叙事扫描另有一条按动词补漏的路，这里只看结构化的这份落没落
  {
    const { G } = await runWriteBack(null, {
      allegiance_changes: [{ character: '周延儒', newFaction: '浙党', reason: '为温体仁所策反，改投浙党', type: 'defect' }]
    });
    const zhou = G.chars.find((c) => c.name === '周延儒');
    ok(zhou && zhou.faction === '浙党', '改换门庭：周延儒改投了浙党（现属 ' + (zhou && zhou.faction) + '）');
    ok(eventBookMentions(G, /改换门庭/), '改换门庭：事件簿记了改投');
  }

  // ── 改革力度 reform_effects：玩家本回合下了财政改革，AI 按情境给力度 ──
  // 改革本身不靠它：应用器照本回合的改革清单拨开关，AI 给了力度用 AI 的（夹护栏），没给走粗保底。
  // 这里玩家下的是盐政改革，AI 判减税（rateDelta 为负）；粗保底是加税，税率往哪边走就看出用的是谁的
  {
    const { G } = await runWriteBack(
      { _turnFiscalReforms: [{ type: 'saltreform' }], policies: { saltTaxRate: 0.4 } },
      { reform_effects: [{ type: 'saltreform', rateDelta: -0.1, reason: '盐引壅滞，减课以通商' }] }
    );
    ok(Array.isArray(G._turnFiscalReforms) && G._turnFiscalReforms.length === 0, '改革力度：本回合的改革清单消费掉了');
    ok(G.policies.saltTaxRate < 0.4, '改革力度：盐课照 AI 判的减了（现 ' + G.policies.saltTaxRate + '），不是粗保底的加');
  }

  // ── 地方官自办 localActions：地方官按本地财力自己办的事，花地方公库的钱 ──
  {
    const hangzhou = { id: 'div-hz', name: '杭州府', governor: '韩旷', publicTreasury: { money: { stock: 1000 } } };
    const { G } = await runWriteBack(
      { adminHierarchy: { player: { divisions: [hangzhou] } } },
      { localActions: [{ region: '杭州府', type: 'public_works_water', amount: 100, reason: '疏浚西湖', proposer: '韩旷' }] }
    );
    const div = G.adminHierarchy.player.divisions[0];
    const spent = ((div.fiscal && div.fiscal.expenditures && div.fiscal.expenditures.discretionary) || []).filter((e) => e.type === 'public_works_water');
    ok(spent.length === 1 && spent[0].amount === 100, '地方官自办：杭州府的自主开支记了这笔修水利');
    ok(div.publicTreasury.money.stock === 900, '地方官自办：地方公库扣了这一百（余 ' + div.publicTreasury.money.stock + '）');
    ok(eventBookMentions(G, /杭州府/), '地方官自办：事件簿记了这件事');
  }

  // 附身后走真实 SC1 回写：开局角色的同名人不能被权限保护或记忆路由误中。
  {
    const chars = [
      { id: 'old', name: '朱由校', alive: true, isPlayer: true, loyalty: 50 },
      { id: 'new', name: '袁崇焕', alive: true, loyalty: 50 },
      { id: 'same', name: '朱由校', alive: true, loyalty: 50 },
      { id: 'dead', name: '王忠', alive: false, loyalty: 31 },
      { id: 'alive', name: '王忠', alive: true, loyalty: 41 },
      { id: 'legacy-dead', name: '赵五', alive: true, dead: true, loyalty: 30 },
      { name: '赵五', alive: true, loyalty: 40 },
      { id: 'historic-only', name: '高谷', alive: false, dead: true, loyalty: 26 }
    ];
    const grants = ['old', 'new', 'same'].map((characterId, i) => ({
      characterId, name: chars[i].name, action: 'honor', honor: ['功名一', '禁止', '功名二'][i]
    }));
    const merits = grants.map((row, i) => ({ characterId: row.characterId, name: row.name, amount: 5 + i, reason: '查账功过' + i }));
    const modelCalls = [];
    const { sandbox, G, ctx } = await runWriteBack({
      chars, playerCharacterId: 'old', playerInfo: { characterId: 'old', characterName: '朱由校' }
    }, {
      player_inner: '此事尚须细想', gongming_grants: grants, merit_changes: merits,
      title_changes: [{ characterId: 'new', character: '袁崇焕', action: 'grant', titleName: '守边侯' }],
      char_updates: [
        { characterId: ' ', charId: 'same', name: '朱由校', loyalty_delta: 7, reason: '同名人物所受奖赏' },
        { characterId: '', charId: '', name: '王忠', loyalty_delta: 6, reason: '在世者所历之事', updates: { age: 38 } },
        { characterId: ' ', charId: ' ', name: '赵五', loyalty_delta: 5, reason: '无编号旧档人物的经历' },
        { characterId: 'dead', name: '王忠', loyalty_delta: 9, reason: '已殁不得写' },
        { name: '高谷', updates: { age: 99 }, loyalty_delta: 9, reason: '只有这一位已殁同名' },
        { name: '朱由校', loyalty_delta: 11, reason: '两个在世同名不得任意写' },
        { characterId: 'invalid', name: '王忠', loyalty_delta: 13, reason: '坏编号不得改投同名者' },
        { characterId: 'old', charId: 'same', name: '朱由校', loyalty_delta: 15, reason: '编号冲突不得写' }
      ],
      cultural_works: [
        { author: '朱由校', authorId: 'same', title: '同名文士之作', content: '虚构短章' },
        { author: '袁崇焕', title: '不许代作', content: '虚构短章' }
      ]
    }, c => {
      c.P.playerInfo = { characterName: '朱由校' };
      c.callAI = async (prompt, tokens, signal, tier, options) => { modelCalls.push(options && options.id || String(prompt).slice(0, 50)); throw Error('offline fixture: no model repair'); };
      ok(c.TM.Player.possess('new').ok, '通过真实附身入口改控对象');
      // A legacy mirror can still carry the old seat; authoritative id wins.
      chars[0].isPlayer = true;
      ok(c.P.playerInfo.characterName === '朱由校' && c.GM.playerCharacterId === 'new', '模板名与运行席位确实分离');
    });
    const [old, now, namesake, dead, live, legacyDead, idless, historicOnly] = G.chars;
    const has = (ch, event) => (ch._memory || []).some(m => m.event === event);
    const honors = ch => (sandbox.TMGongming.ensureGongming(ch, G).honors || []);
    const merit = ch => sandbox.CharEconEngine.achievementBalance(ch);
    ok(honors(old).includes('功名一') && honors(namesake).includes('功名二') && !honors(now).includes('禁止'), '普通授功名只保护当前本位，不按模板名拦所有同名');
    ok(merit(old) === 5 && merit(namesake) === 7 && merit(now) === 0, '普通记功可落原本位和同名 NPC，当前本位不落');
    ok(now.loyalty === 50 && now.titles.some(x => x.name === '守边侯'), '普通册封保留爵位效果但不改当前玩家的忠诚');
    ok(has(now, '此事尚须细想') && !has(old, '此事尚须细想'), '内省写给当前本位，不写开局模板人物');
    ok(G.culturalWorks.some(x => x.title === '同名文士之作') && namesake.works.length === 1 && !G.culturalWorks.some(x => x.title === '不许代作'), '文事按身份保护本位并写对同名作者');
    ok(namesake.loyalty === 57 && old.loyalty === 50 && has(namesake, '同名人物所受奖赏') && !has(old, '同名人物所受奖赏'), '空主编号退到合法别名编号，同名状态和记忆只给命中的人');
    ok(live.age === 38 && live.loyalty === 47 && has(live, '在世者所历之事') && dead.loyalty === 31 && !has(dead, '在世者所历之事'), '一死一活同名可走预检、嵌套更新、扁平更新和真实 NPC 记忆');
    ok(idless.loyalty === 45 && has(idless, '无编号旧档人物的经历') && legacyDead.loyalty === 30, '旧档在世者没有 ID 也能把记忆写给实际对象，dead 标记不参与');
    ok(historicOnly.loyalty === 26 && historicOnly.age == null, '仅有一位历史死者的普通属性更新也不应写入');
    ok(!G.chars.some(ch => ['已殁不得写','只有这一位已殁同名','两个在世同名不得任意写','坏编号不得改投同名者','编号冲突不得写'].some(reason => has(ch, reason))), '死者、活人同名、坏编号、冲突编号都不会误写');
    const failures = (G._unappliedChanges || []).filter(row => row.field === 'char_updates');
    for (const [target, code] of [['高谷','target-not-living'], ['dead','target-not-living'], ['朱由校','ambiguous-reference'], ['invalid','character-not-found'], ['old','conflicting-identity']]) {
      ok(failures.some(row => row.target === target && row.code === code && row.droppedBy === 'strict-preflight'), '坏条目逐条留回执：' + target + ' / ' + code);
    }
    ok(ctx.results.sc1.char_updates.length === 3 && !modelCalls.some(x => /identity-normal|主写回定向修复/.test(x)), '坏条目没有要求模型修复或阻断整轮，保留三条合法人物回写：' + JSON.stringify(modelCalls));
  }

  // ── 专项推演（sc1c，势力与 NPC）写的地方官自办，要并进主推演输出 ──
  // sc1c 的提示词在「地方官·辖区治理行为」那段也让写 localActions；推演阶段把它的结果一样样并进主推演输出，原先没并这一样。
  // 借推演阶段金样的罐装世界、上下文、调用桩跑真的推演阶段，让 sc1c 的罐头回答多带一条
  {
    const sandbox = boot();
    const ns = sandbox.TM.Endturn.AI.subcalls;
    runmain.setupCannedWorld(sandbox);
    sandbox.GM.chars.push(
      { id: 'wang-a', name: '王忠', alive: true, faction: '甲', officialTitle: '知县' },
      { id: 'wang-b', name: '王忠', alive: true, faction: '乙', officialTitle: '司马' },
      { id: 'wang-dead', name: '王忠', alive: false, officialTitle: '故人' }
    );
    const fromSc1c = { region: '杭州府', type: 'disaster_relief', amount: 200, reason: '钱塘饥民待赈', proposer: '韩旷' };
    const calls = [];
    runmain.installCallStub(ns, runmain.makeCallStub(calls, function (id, parsed) {
      if (id === 'sc1c' && parsed && typeof parsed === 'object') parsed.localActions = [fromSc1c];
      return parsed;
    }));
    const ctx = runmain.makeCtx();
    await ns.runMain(ctx, async function () {});
    const core = calls.find((c) => c.id === 'sc1');
    ok(core && core.user.includes('王忠：甲·知县〔wang-a〕／乙·司马〔wang-b〕') && !core.user.includes('故人〔wang-dead〕'), '真实 SC1 prompt 用真实在世编号区分同名，不列已殁旧人');
    ok(core.user.includes('有多位在世同名者必须附唯一编号') && /"char_updates":\[\{"name":"角色名","characterId":/.test(core.user), 'SC1 人物回写模板显示可选编号，并解释同名时须填写');
    const sent = calls.find((c) => c.id === 'sc1c');
    ok(sent && /字段：\{actor,.*diplomaticOutcome\?:\{kind:"truce\|alliance\|trade\|marriage",state:"effective"\}\|null/.test(sent.user), '真实 SC1c 请求的 faction_events 字段表列出结构化成约字段');
    ok(sent.user.includes('正式生效但有次要细节另议'), 'SC1c 对正式生效和次要未决条款有明确区别');
    const merged = (ctx.results.sc1 && ctx.results.sc1.localActions) || [];
    ok(merged.some((la) => la && la.reason === '钱塘饥民待赈'), '专项推演写的地方官自办并进了主推演输出（主推演输出里有 ' + merged.length + ' 条）');
  }

  // ── 推演阶段：主推演只在没人落的旧名里写了东西，不当成形 ──
  // office_dismissals（罢免照提示词写 office_assignments）、variable_changes（数值变化照提示词写 resource_changes）
  // 没有提示词要、也没人落，12-07 退掉。推演阶段看有没有「重字段」判主推演成没成形；它俩原先算重字段，
  // 主推演只在它俩里写了东西也当成形放过去，这一回合什么都没落。现在照没成形办：补一轮，补不出就中止本回合
  for (const [name, value] of [
    ['office_dismissals', [{ name: '周延儒', post: '礼部尚书', reason: '结党营私' }]],
    ['variable_changes', { huangquan: -2 }],
  ]) {
    const sandbox = boot();
    const ns = sandbox.TM.Endturn.AI.subcalls;
    runmain.setupCannedWorld(sandbox);
    const calls = [];
    runmain.installCallStub(ns, runmain.makeCallStub(calls, function (id, parsed) {
      if (id !== 'sc1') return parsed;
      return { turn_summary: '诸事如常', shizhengji_basis: '朝中无大事', player_status: '勤于政事', [name]: value };
    }));
    let err = null;
    try { await ns.runMain(runmain.makeCtx(), async function () {}); } catch (e) { err = e; }
    ok(calls.some((c) => c.id === 'sc1_inc_retry'), '主推演只在 ' + name + ' 里写了东西：推演阶段补一轮（这回调了 ' + calls.map((c) => c.id).join('、') + '）');
    ok(err && err.code === 'sc1-result-unavailable', '主推演只在 ' + name + ' 里写了东西：补不出就中止本回合（' + (err ? (err.code || err.message) : '没中止') + '）');
  }

  console.log('[smoke-writeback-lost-fields] PASS assertions=' + assertions);
  process.exit(0);
}

main().catch((err) => {
  console.error('[smoke-writeback-lost-fields] CRASH', err && err.stack || err);
  process.exit(1);
});
