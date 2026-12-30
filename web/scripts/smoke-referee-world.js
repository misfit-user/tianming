#!/usr/bin/env node
// scripts/smoke-referee-world.js — 给裁判看的底：剧本的规矩、判事的尺度、天下大势、剧本埋的事（推演两分·推2b，规矩和材料）
//
// 三部官方剧本真开局。断言的是裁判真拿到手的东西：剧本作者写的必守规则在不在系统词里、串没串别的剧本的；大势里的数是不是局里眼下的数、
// 改了跟不跟着变；调五必审面和重取大势给的是不是新的；剧本埋的条件事件点不点得着。末了真过一回合看它进没进局、进没进史。
'use strict';
const assert = require('assert/strict');
const { open } = require('./lib-referee-opening');
const T = require('./lib-referee-turn');

let pass = 0, fail = 0;
const only = process.argv[2];
async function test(name, fn) {
  if (only && !name.includes(only)) return;
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const row = (text, head) => { const at = text.indexOf('· ' + head); assert(at >= 0, '没有这一行：' + head); return text.slice(at).split('\n')[0]; };
/** 一张案单的全套工具，照循环里那样调 */
function bench(c, opts) {
  const R = c.TM.Referee, run = R.Casebook.assemble(c.GM, c.P, Object.assign({ edicts: { 政: '谕各边谨守汛地' } }, opts)), seen = R.seenBook(() => true); let seq = 0;
  const call = async (name, input) => { const rid = 'r' + (++seq), t = run.tools.find((x) => x.name === name); assert(t, '没有这个工具：' + name); return t.handler(input, { docket: run.docket, round: seq, receiptId: rid, seen: seen.bind(rid, seq) }); };
  return { run, call };
}

(async () => {
  const game = {};
  for (const name of ['天启', '绍宋', '晚唐']) game[name] = await open(name);
  const OWN = { 天启: ['魏忠贤处置只能由玩家决策', '守险、守堡、守城', '阉党存亡·帝权之初试', '盼头：'], 绍宋: ['台谏弹劾权重·御史与谏官并立', '神臂弓', '靖康之难'], 晚唐: ['钱粮发出以后才有受领', '宫门与朝堂', '不为贴合原史强制触发'] };

  await test('系统词：剧本作者写的必守规则、制度、来历都在，不串别的剧本的，不带机器话，一局里逐字不变', async () => {
    for (const name of Object.keys(game)) {
      const c = game[name], sys = c.TM.Referee.Prompt.buildSystemPrompt(c.GM, c.P, {});
      OWN[name].forEach((s) => assert(sys.includes(s), name + ' 缺：' + s));
      Object.keys(OWN).filter((x) => x !== name).forEach((x) => assert(!sys.includes(OWN[x][0]), name + ' 混进了' + x + '的规则'));
      assert.match(sys, /【判事的尺度】[\s\S]*只有这一局/); assert.match(sys, /演义：.*\n?一期里人心起落不过 20 分/);
      assert(sys.length < 14000, name + ' 系统词太长：' + sys.length);
      assert.doesNotMatch(c.TM.Referee.World.scenario(c.GM, c.P), /[A-Za-z_]{4,}|undefined|\[object/);
      c.GM.turn++; assert.equal(c.TM.Referee.Prompt.buildSystemPrompt(c.GM, c.P, {}), sys); c.GM.turn--;
    }
  });

  await test('剧本没写规则的，不拿上一局留在全局里的来充数；松紧和难度跟着设置走；写得太长的截住', async () => {
    const c = game.天启, sc = c.findScenarioById(c.GM.sid), W = c.TM.Referee.World, kept = { r: sc.globalRules, u: sc.rules, m: c.P.conf.gameMode, d: c.P.conf.difficulty };
    delete sc.globalRules; delete sc.rules;
    assert.doesNotMatch(W.scenario(c.GM, c.P), /必守规则（|魏忠贤处置只能由玩家决策/);
    c.P.conf.gameMode = 'strict_hist'; c.P.conf.difficulty = 'hardcore';
    assert.match(W.scenario(c.GM, c.P), /严格史实：[\s\S]*人心起落不过 10 分[\s\S]*也会病死、遇刺[\s\S]*难度从严/);
    c.P.conf.difficulty = '简单'; assert.match(W.scenario(c.GM, c.P), /难度从宽/);
    sc.globalRules = '甲'.repeat(50000); sc.rules = kept.u;
    const long = W.scenario(c.GM, c.P); assert.match(long, /太长，后略/); assert(long.length < W.LIMITS.scenario + 1500, '没截住：' + long.length);
    sc.globalRules = kept.r; c.P.conf.gameMode = kept.m; c.P.conf.difficulty = kept.d;
  });

  await test('尺度和规矩包：六套都翻得开，不带哪一朝的专名，也不教模型写字段', async () => {
    const c = game.绍宋, P = c.TM.Referee.Prompt, tool = bench(c).call;
    const measure = P.buildSystemPrompt(c.GM, c.P, {}).match(/【判事的尺度】[\s\S]*?\n\n/)[0], packs = [];
    for (const name of ['military', 'fiscal', 'diplomacy', 'personnel', 'governance', 'timeline_news']) { const r = await tool('get_rule_pack', { name }); assert(r.ok && r.text.length > 500, name); packs.push(r.text); }
    const all = measure + packs.join('\n');
    assert.doesNotMatch(all, /辽饷|内阁|票拟|司礼监|东厂|锦衣卫|巡抚|军机|宣和|安史/);
    assert.doesNotMatch(measure, /[A-Za-z]{3,}/);
  });

  await test('天下大势：各方一行、不分玩家不玩家，数是局里眼下的数，改了跟着变', async () => {
    for (const name of Object.keys(game)) {
      const c = game[name], G = c.GM, W = c.TM.Referee.World, text = W.brief(G), standing = G.facs.filter((f) => !f.destroyed);
      standing.slice().sort((a, b) => (b.strength || 0) - (a.strength || 0)).slice(0, 40).forEach((f) => row(text, f.name));
      assert.equal(W.brief(G), text); assert(text.length < 12000, name + ' 大势太长：' + text.length);
      assert.doesNotMatch(text.replace(/fireEvent/g, ''), /[A-Za-z_]{4,}|undefined|NaN|\[object|补丁/);
    }
    const c = game.天启, G = c.GM, W = c.TM.Referee.World, fac = (n) => G.facs.find((f) => f.name === n), keep = JSON.parse(JSON.stringify({ s: fac('后金').strength, t: fac('后金').treasury }));
    assert.match(row(W.brief(G), '后金：'), /国力 82｜兵 .*对明朝廷：全面战争/);
    assert.match(row(W.brief(G), '朝鲜：'), /对明朝廷：.*事明/); // 剧本只在明朝那头记了一笔，两头都看得见
    fac('后金').strength = 61; fac('后金').treasury.money = 30000; const army = G.armies.find((a) => a.name === '延绥镇军'), was = army.payArrearsMonths; army.payArrearsMonths = 9; army.mutinyRisk = 88;
    G.minxin.trueIndex = 31.2; G.classes.find((x) => x.name === '军户').satisfaction = 4; G.vars['党争烈度'].value = 71;
    const now = W.brief(G);
    assert.match(row(now, '后金：'), /国力 61.*钱 3 万/); assert.match(row(now, '明朝廷·延绥镇军'), /欠饷 9 个月｜哗变之险 88/); assert.match(now, /民心 31，报上来 54/);
    assert(now.indexOf('· 军户：满意 4') < now.indexOf('· 佃农与流民')); assert.match(now, /· 党争烈度 71（越高越坏）/);
    fac('后金').destroyed = true; assert(!W.brief(G).includes('· 后金：')); delete fac('后金').destroyed;
    Object.assign(fac('后金'), { strength: keep.s, treasury: keep.t }); army.payArrearsMonths = was;
    // 绍宋把国库、民心另记了一份开局时的估数，和账本对不上：只给账本的
    const song = game.绍宋; assert.equal(song.GM.vars['帑廪'].value, 100); const text = song.TM.Referee.World.brief(song.GM);
    assert.doesNotMatch(text, /· 帑廪 100|· 内帑 150|· 民心 35/); assert.match(text, /现存银400万贯/); assert.match(text, /· 御营纪律 35/);
  });

  await test('开卷的第一条消息带大势，令和案单在后头；调五必审面、办到一半重取，给的都是新的', async () => {
    const c = game.天启, G = c.GM, { run, call } = bench(c), first = run.firstMessage;
    assert(first.indexOf('【天下大势】') > 0 && first.indexOf('【天下大势】') < first.indexOf('【玩家本期所下之令') && first.indexOf('【玩家本期所下之令') < first.indexOf('【本期案单】'));
    assert(!JSON.stringify(run.keep).includes('天下大势'), '压前情还拖着旧的大势');
    G.armies.find((a) => a.name === '固原镇军').mutinyRisk = 97;
    assert.match((await call('openMatter', { matter: 'facet-military' })).text, /■ 各方兵马\n[\s\S]*· 后金：\d+ 支[\s\S]*· 明朝廷·固原镇军：.*哗变之险 97/);
    assert.match((await call('openMatter', { matter: 'facet-fiscal' })).text, /■ 各方的库\n[\s\S]*· 朝鲜：钱/);
    assert.match((await call('openMatter', { matter: 'facet-court' })).text, /■ 官缺\n· 缺着的官一共 \d+ 处/);
    assert.match((await call('search_world', { mode: 'overview' })).text, /【天下大势】[\s\S]*固原镇军：.*哗变之险 97/);
  });

  const NAME = '御史钱嘉徵劾魏忠贤十大罪', HOW = '贡士钱嘉徵伏阙上书，列魏忠贤十罪，留在通政司。';
  await test('剧本埋的事：先看底细再点，点着了就不再伏着，认不准的不点，点过的不再点', async () => {
    const c = game.天启, G = c.GM, { call } = bench(c); await call('openMatter', { matter: 'facet-court' });
    const lying = () => c.TM.Referee.World.brief(G).includes('· ' + NAME + '（要紧）：'); assert(lying()); const issues = G.currentIssues.length, before = G.evtLog.length;
    const look = await call('fireEvent', { event: NAME, result: HOW });
    assert(!look.ok); assert.match(look.reason, /还没有发生。条件：阉党权势值 < 85.*要玩家自己选的路：留中不发；召魏忠贤面质十罪.*不替他选/); assert(!G.events.find((e) => e.name === NAME).triggered);
    const done = await call('fireEvent', { event: NAME, result: HOW }), e = G.events.find((x) => x.name === NAME);
    assert(done.ok && done.changed, done.reason); assert.deepEqual([e.triggered, e.triggeredTurn, e.triggeredResult], [true, G.turn, HOW]); assert.doesNotMatch(done.text, /作者设想|留中不发/);
    assert.equal(G.evtLog.length, before + 1); assert.equal(G.currentIssues.length, issues); assert(!lying());
    assert.match((await call('fireEvent', { event: NAME, result: HOW })).reason, /认不准.*阉党立祠去留/);
    assert.match((await call('fireEvent', { event: '萨尔浒之战', result: HOW })).reason, /认不准/); // 剧本列作往事的不算伏着
    c.P.conf.eventUnificationEnabled = true; // 要务合一开着：带选项的收进要务，由玩家定
    for (let i = 0; i < 2; i++) await call('fireEvent', { event: '阉党立祠去留', result: '浙江巡按请毁生祠，朝论汹汹，等旨。' });
    const it = G.currentIssues.find((x) => x.title === '阉党立祠去留'); assert(it && it.status === 'pending' && it.choices.length >= 2); delete c.P.conf.eventUnificationEnabled;
    // 旧推演报名字走的是同一个函数
    assert.equal(c.TM.Endturn.AI.apply.fireScenarioEvent({ name: NAME }), null);
  });

  await test('真过一回合：剧本埋的事发生了，进了局也进了史；史官照剧本作者定的文风写', async () => {
    const asked = [], run = await T.turn((n) => n === 1 ? [['fireEvent', { event: NAME, result: HOW }]] : n === 2 ? [['fireEvent', { event: NAME, result: HOW }]] : n === 3 ? [['closeMatter', { matter: 'm1', account: '已谕各边谨守，朝中有人上书劾魏忠贤。', result: '已办', report: '兵部奏：各边已奉谕谨守。' }]] : null,
      { order: '谕各边谨守汛地', historian: (conv) => { asked.push(conv); return { ok: false, error: { message: '桩' } }; } });
    assert.match(run.first, /【天下大势】[\s\S]*· 后金：/); assert.match(asked[0].system, /这部剧本的文风：编年体。仿实录编年体/);
    const e = run.G.events.find((x) => x.name === NAME); assert.equal(e.triggered, true); assert.equal(e.triggeredTurn, 1);
    assert.match(asked[0].messages[0].text, /钱嘉徵伏阙上书/); assert(run.text.includes('钱嘉徵伏阙上书'), run.text.slice(0, 600));
  });

  console.log('\nsmoke-referee-world: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
