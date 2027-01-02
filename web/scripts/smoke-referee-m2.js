#!/usr/bin/env node
// scripts/smoke-referee-m2.js — 裁判 M2 验收（只读工具+先看后写闭环、系统词/规矩包/心得记要、通用案单与完整会话装配）
'use strict';

const assert = require('node:assert/strict');
const { boot, model } = require('./lib-referee-stub');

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
  'tm-referee-paths.js',
  'tm-referee-writes.js',
  'tm-referee-write-death.js',
  'tm-referee-measures.js',
  'tm-referee-ledgers.js',
  'tm-referee-write-timeline.js',
  'tm-referee-write-message.js',
  'tm-referee-write-edit.js',
  'tm-referee-write-fallback.js',
  'tm-referee-read-tools.js',
  'tm-referee-prompt.js',
  'tm-referee-orders.js',
  'tm-referee-casebook.js'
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
  const gm = {
    turn: 5,
    sid: 'test-m2-scenario',
    playerCharacterId: 'c-emp',
    facs: [
      { id: 'f-a', name: '甲朝', isPlayer: true, strength: 70, economy: 65, treasury: { money: 12000 } },
      { id: 'f-b', name: '乙国', isPlayer: false, strength: 60, economy: 55, treasury: { money: 8000 } }
    ],
    chars: [
      { id: 'c-emp', name: '甲君', isPlayer: true, alive: true, faction: '甲朝', officialTitle: '君主', loyalty: 100 },
      { id: 'c-gen', name: '李甲', alive: true, faction: '甲朝', officialTitle: '总兵', loyalty: 68, ambition: 40, stress: 20, location: '边城' },
      { id: 'c-b',   name: '王乙', alive: true, faction: '乙国', officialTitle: '大将', loyalty: 80, ambition: 55, stress: 15, location: '北塞' },
      { id: 'c-spy', name: '周丙', alive: true, faction: '甲朝', officialTitle: '主簿', loyalty: 60, ambition: 25, location: '京师' }
    ],
    armies: [
      { id: 'a-1', name: '边镇前军', faction: '甲朝', commander: '李甲', soldiers: 12000, morale: 75, supply: 80, location: '边城' }
    ],
    parties: [{ id: 'p-1', name: '清流', influence: 50, cohesion: 60, leader: '周丙' }],
    classes: [{ id: 'cl-1', name: '士绅', satisfaction: 55, influence: 62 }],
    items: [{ id: 'it-1', name: '虎符', owner: '李甲', acquired: false }],
    vars: {
      '粮道畅通度': { value: 72, min: 0, max: 100, unit: '点' }
    },
    adminHierarchy: {
      player: {
        faction: '甲朝',
        divisions: [{ id: 'd-bian', name: '边城', population: 50000, prosperity: 58, children: [] }]
      }
    },
    provinceStats: {
      '边城': { governor: '李甲', prosperity: 58, minxin: 62, corruption: 24 }
    },
    guoku: { money: 10000, grain: 5000, cloth: 2000 },
    neitang: { money: 3000, grain: 0, cloth: 0 },
    minxin: { trueIndex: 60, revolts: [] },
    corruption: { trueIndex: 25, activeCases: [] },
    activeWars: [],
    treaties: [],
    activeDisasters: [],
    activeEdicts: [],
    activeProjects: [],
    memorials: [{ id: 'mem-1', from: '李甲', title: '乞增边饷疏', status: 'pending', content: '边城寒苦，请拨军饷。' }],
    currentIssues: [{ id: 'iss-1', title: '边饷告急', status: 'pending', description: '前军缺饷两月。' }],
    evtLog: [],
    _turnReport: [],
    turnChanges: { variables: [], characters: [] },
    _aiMemory: [],
    _edictTracker: [],
    _playerDirectives: [
      { id: 'dir-abs', _absolute: true, type: 'rule', content: '本局边城绝不生瘟疫' },
      { id: 'dir-rule', type: 'rule', content: '所有外方交涉均须写明利害筹码', _lastStatus: 'ignored', _ignoredCount: 1 },
      { id: 'dir-done', category: 'hardChange', _oneshot: true, content: '已办完的一次性直改', operationReceipts: [{ ok: true }] }
    ],
    _unappliedChanges: [
      { turn: 4, field: 'army_changes', reason: '目标地块名未在舆图找到' }
    ]
  };
  const p = {
    conf: { refereeInsightCap: 3 },
    scenarios: [
      {
        id: 'test-m2-scenario',
        name: '测试剧本',
        era: '某朝初年',
        postSystem: { mainRoutes: [{ name: '京边驿道', from: '京师', to: '边城', distance: 900 }] }
      }
    ],
    playerInfo: { characterName: '甲君', factionName: '甲朝' }
  };
  return { gm, p };
}

function setup() {
  const { gm, p } = makeWorld();
  const c = boot('https://example.invalid/v1/messages', {
    before: BEFORE,
    after: AFTER,
    globals: {
      GM: gm,
      P: p,
      addEB(type, text) { gm.evtLog.push({ turn: gm.turn, type, text }); },
      SettlementPipeline: { register() {} },
      GameHooks: { on() {}, emit() {} },
      checkPersonalityEvolution() {},
      findCharByName(n) { return gm.chars.find((x) => x.name === n) || null; },
      findScenarioById(id) { return p.scenarios.find((s) => s.id === id) || null; },
      _dbg() {},
      getTSText(t) { return '第' + t + '回合'; },
      fetch() { throw new Error('测试不应发真实网络请求'); }
    }
  });
  return c;
}

(async function main() {
  // 1. 只读工具 + 先看后写闭环 + 相同查询去重 + 变动后自动刷新
  await test('只读工具登记 seenBook、同查询去重、状态变更后自动刷新，并放行后续写口', async () => {
    const c = setup();
    const R = c.TM.Referee;
    const docket = R.Docket.create([{ id: 'm1', title: '核查边城与李甲', known: true }]);
    docket.activate('m1');
    const writes = R.Writes.create();
    const reads = R.ReadTools.create();
    const tools = reads.tools.concat(writes.tools);

    let round = 1;
    let visible = true;
    const seen = R.seenBook(() => visible);
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    const callTool = async (name, input, rid) => {
      const ctx = { docket, round, receiptId: rid, seen: seen.bind(rid, round) };
      return byName[name].handler(input, ctx);
    };

    // 第 1 轮：查李甲、查路径、查势力、查军队
    const p1 = await callTool('inspect_person', { who: '李甲' }, 'r1');
    assert.equal(p1.ok, true);
    assert.match(p1.text, /李甲〔c-gen〕/);
    assert.match(p1.text, /先看后写账/);

    const path1 = await callTool('inspect_path', { path: 'vars.粮道畅通度.value' }, 'r2');
    assert.equal(path1.ok, true);
    assert.match(path1.text, /72/);

    const f1 = await callTool('inspect_faction', { faction: '甲朝' }, 'r3');
    assert.equal(f1.ok, true);
    assert.match(f1.text, /边镇前军/);

    const a1 = await callTool('inspect_army', { army: '边镇前军' }, 'r4');
    assert.equal(a1.ok, true);
    assert.match(a1.text, /12000/);

    // 第 2 轮：相同查询命中去重；同时写口无需被写前闸拦截直接一次落账！
    round = 2;
    const pDup = await callTool('inspect_person', { who: '李甲' }, 'r5');
    assert.equal(pDup.ok, true);
    assert.match(pDup.text, /与第 1 轮回执〔r1〕所得相同/);

    const wPath = await callTool('edit', {
      edits: [{ path: 'vars.粮道畅通度.value', op: 'add', value: -12 }], reason: '大雪阻路导致粮道受阻'
    }, 'r6');
    assert.equal(wPath.ok, true, wPath.reason);
    assert.equal(wPath.changed, true);
    assert.equal(c.GM.vars['粮道畅通度'].value, 60);

    // 第 3 轮：粮道畅通度已从 72 变为 60 → 相同路径查询不再去重，返回最新 60！
    round = 3;
    const pathFresh = await callTool('inspect_path', { path: 'vars.粮道畅通度.value' }, 'r7');
    assert.equal(pathFresh.ok, true);
    assert.match(pathFresh.text, /60/);
    assert.doesNotMatch(pathFresh.text, /所得相同/);

    // 模拟前次查询被折叠/压掉（visible=false）→ 再次查询李甲重给全量！
    visible = false;
    const pReRead = await callTool('inspect_person', { who: '李甲' }, 'r8');
    assert.equal(pReRead.ok, true);
    assert.match(pReRead.text, /【人物档案】李甲/);
    assert.doesNotMatch(pReRead.text, /所得相同/);

    // 第 4 轮（恢复可见）：因第 3 轮 r8 重新看过李甲，此刻直接调 death 一次落账！
    visible = true;
    round = 4;
    const dWrite = await callTool('death', { who: '李甲', kind: '死', cause: '战死边城' }, 'r9');
    assert.equal(dWrite.ok, true, dWrite.reason);
    assert.equal(dWrite.changed, true);
    assert.equal(c.GM.chars.find((x) => x.id === 'c-gen').alive, false);
  });

  // 2. 系统词、问天层0过滤、6套官方规矩包、本局心得上限/防注入/降级目录、收工记要与第一条消息
  await test('系统词、问天层0、规矩包、心得（上限/删改/过长只列名）与收工记要闭环', async () => {
    const c = setup();
    const PAPI = c.TM.Referee.Prompt;

    // 问天过滤：应保留天意与持久规则，过滤掉已办结的 hardChange
    const dirs = PAPI.activeDirectives(c.GM);
    assert.deepEqual(dirs.map((d) => d.id), ['dir-abs', 'dir-rule']);

    // 规矩包与子裁判预展开
    assert.equal(PAPI.RULE_PACKS.length, 6);
    assert.ok(PAPI.getRulePack(c.GM, 'military').body.includes('补给'));
    const subRules = PAPI.rulesByName(['military', 'fiscal', '没有这套']);
    assert.match(subRules, /军事与边防/);
    assert.match(subRules, /财计与国用/);
    assert.equal(PAPI.rulesByName([]), '', '没点名就不附，不照件名的字猜');

    // 心得：防重名、防代码注入、强制出处、上限控制（P.conf.refereeInsightCap=3）、降上限不删既有
    assert.equal(PAPI.addInsight(c.GM, c.P, { name: 'military', when: '战时', body: '覆盖官方', sources: ['T5 r1'] }).ok, false);
    assert.equal(PAPI.addInsight(c.GM, c.P, { name: '坏心得', when: '随时', body: '<script>alert(1)</script>', sources: ['T5 r1'] }).ok, false);
    assert.equal(PAPI.addInsight(c.GM, c.P, { name: '无出处', when: '随时', body: '凭空心得', sources: [] }).ok, false);

    assert.equal(PAPI.addInsight(c.GM, c.P, { name: '边镇冬季耗粮规律', when: '冬季北方调兵时', body: '寒冬出师耗粮按常季一点五倍核算。', sources: ['T5 m1 r2'] }).ok, true);
    assert.equal(PAPI.addInsight(c.GM, c.P, { name: '驿道冰雪顺延', when: '北境雪季发令时', body: '雪季急递须加两日。', sources: ['T5 m2 r3'] }).ok, true);
    assert.equal(PAPI.addInsight(c.GM, c.P, { name: '清流弹劾节奏', when: '派系冲突时', body: '言官连章多在次月发酵。', sources: ['T5 m3 r4'] }).ok, true);
    // 第 4 条超上限（3）
    const over = PAPI.addInsight(c.GM, c.P, { name: '第四条超限', when: '测试', body: '不应收', sources: ['T5 r5'] });
    assert.equal(over.ok, false);
    assert.match(over.reason, /上限/);

    // 调低上限不删既有，删除一条后恢复空间
    c.P.conf.refereeInsightCap = 2;
    assert.equal(PAPI.listInsights(c.GM).length, 3);
    assert.equal(PAPI.removeInsight(c.GM, '清流弹劾节奏').ok, true);
    assert.equal(PAPI.listInsights(c.GM).length, 2);

    // 心得按 getRulePack 统一读取
    const gotIns = PAPI.getRulePack(c.GM, '边镇冬季耗粮规律');
    assert.equal(gotIns.origin, 'insight');
    assert.match(gotIns.body, /T5 m1 r2/);

    // 系统词：含天意、持久规则、剧本驿路、规矩包与心得目录；超目录预算自动退化为仅列名称
    const sysNormal = PAPI.buildSystemPrompt(c.GM, c.P);
    assert.match(sysNormal, /天意至高法则/);
    assert.match(sysNormal, /本局边城绝不生瘟疫/);
    assert.match(sysNormal, /京边驿道/);
    assert.match(sysNormal, /边镇冬季耗粮规律：冬季北方调兵时/);
    assert.doesNotMatch(sysNormal, /已办完的一次性直改/);

    const sysCompact = PAPI.buildSystemPrompt(c.GM, c.P, { indexBudgetChars: 10 });
    assert.match(sysCompact, /仅列名称/);
    assert.doesNotMatch(sysCompact, /冬季北方调兵时/);

    // 跨回合前缀缓存稳定：静段（核心工作法+官方规矩包+剧本时代+视角）在问天指令与本局心得之前，新增易变条目不破坏前段逐字一致
    const cClean = setup();
    cClean.GM._playerDirectives = [];
    const sysBefore = cClean.TM.Referee.Prompt.buildSystemPrompt(cClean.GM, cClean.P);
    cClean.GM._playerDirectives.push({ id: 'd-new', type: 'rule', content: '次期新增问天持久规则' });
    cClean.TM.Referee.Prompt.addInsight(cClean.GM, cClean.P, { name: '次期新心得', when: '战时', body: '新增心得正文', sources: ['T6 r1'] });
    const sysAfter = cClean.TM.Referee.Prompt.buildSystemPrompt(cClean.GM, cClean.P);
    assert.equal(sysAfter.startsWith(sysBefore + '\n\n'), true, '新增问天指令与心得只应追加在静前缀之后，保持 100% 跨回合前缀一致');

    // 收工记要 + 自定义新量 → 进入下次推演第一条消息，且玩家令与案单进 keep
    assert.equal(PAPI.saveMemo(c.GM, {
      summary: '边镇初冬告急，乙国陈兵北塞。',
      foreshadowing: ['周丙暗查边饷流向'],
      trends: ['北境粮价看涨'],
      openThreads: ['李甲请饷疏尚未拨银']
    }).ok, true);
    c.TM.Referee.Measures.register(c.GM, c.P, {
      name: '边城存炭', unit: '件', min: 0, max: 5000, value: 1200,
      description: '边城过冬炭薪储备', owner: '甲朝', reason: '现无冬炭专账'
    });

    const first = PAPI.buildFirstMessage(c.GM, c.P, {
      edicts: { military: '严守边城，不得轻出。' },
      xinglu: '夜召周丙问边饷账目。',
      docketText: '- m1「核办边防」〔未办〕'
    });
    assert.match(first.text, /严守边城，不得轻出/);
    assert.match(first.text, /上次写回没落成的账/);
    assert.match(first.text, /周丙暗查边饷流向/);
    assert.match(first.text, /裁判量·边城存炭/);
    assert.equal(first.keep.length, 2);
    assert.match(first.keep[0].text, /严守边城/);
  });

  // 3. 通用立案、并查集并案、时间线回案、上次留案与五必审面守卫
  await test('通用案单：五路立案、同键并案、五必审面', async () => {
    const c = setup();
    // 造一条待复核时间线回案
    c.TM.Timeline.ensure(c.GM);
    c.GM.timeline.pendingReview.push({
      id: 'tl-rev-1', status: 'invalidated', visibility: 'public',
      title: '原定援军会师', summary: '前提已变', reason: '主帅变动'
    });

    const built = c.TM.Referee.Casebook.buildDocket(c.GM, c.P, {
      edicts: { military: '命李甲固守边城' },
      extraItems: [
        { title: '第一道令：李甲领军东进', kind: 'order', from: '令', keys: ['char:c-gen'] },
        { title: '第二道令：李甲即刻回京述职', kind: 'order', from: '令', keys: ['char:c-gen'] }
      ],
      previousDeferred: [
        { id: 'old-m9', title: '乙国商使求市', known: true, reason: '前番待议税率', keys: ['fac:f-b'] }
      ]
    });

    const items = built.docket.items();
    // 同键的两道令并成一件，顶不顶由裁判看，代码不标
    const both = items.find((x) => x.keys.includes('char:c-gen'));
    assert.match(both.title, /（并 2 件）$/); assert.equal(both.from, '令'); assert.ok(!items.some((x) => /撞车/.test(x.title + x.from)));
    // 应含时间线回案、上次留案与全部 5 个必审面
    assert.ok(items.some((x) => x.from === '回案' && x.keys.includes('timeline:tl-rev-1')));
    assert.ok(items.some((x) => x.from === '留案' && /乙国商使求市/.test(x.title)));
    assert.equal(items.filter((x) => x.kind === 'facet').length, 5);
  });

  // 4. 完整多轮裁判循环 + 子裁判分办 + 改口再结 + 调卷自动先看后写
  await test('完整会话装配（Casebook.assemble → createRun）：调卷先看后写、写口落账、改口再结、子裁判分办、五面结案', async () => {
    const c = setup();
    const asm = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
      edicts: { military: '查办边城战事与李甲失职案' },
      extraItems: [
        { title: '核查李甲失守边城案', kind: 'order', from: '令', keys: ['char:c-gen', 'army:a-1'] }
      ]
    });

    // 找到包含 char:c-gen 的件号，以及五必审面件号
    const allItems = asm.docket.items();
    const targetMatter = allItems.find((it) => it.keys.includes('char:c-gen'));
    assert.ok(targetMatter, '应立出涉李甲案单');
    const otherNonFacets = allItems.filter((it) => it.kind !== 'facet' && it.id !== targetMatter.id);
    const facets = allItems.filter((it) => it.kind === 'facet');
    assert.equal(facets.length, 5);

    // 构造桩模型脚本（含主裁判 5 轮 + 子裁判 2 轮）
    let subTurn = 0;
    let mainTurn = 0;
    const callFn = async (conv) => {
      const firstText = (conv.messages[0] && conv.messages[0].text) || '';
      const isSub = firstText.includes('【分办】');
      if (isSub) {
        subTurn++;
        if (subTurn === 1) {
          // 确认子裁判收到了预展开的规矩包
          assert.match(firstText, /〔规矩〕/);
          assert.match(firstText, /军事与边防|势力与外交/);
          return {
            ok: true,
            stop: 'tool_use',
            usage: { input: 200, output: 80 },
            assistant: {
              role: 'assistant',
              text: '子裁判核查两面并结案。',
              toolCalls: [
                { id: 'sc1', name: 'closeMatter', input: { matter: facets[0].id, account: '本期无事，因甲乙两方未有使节往来且无新条约。', result: '本期无事' } },
                { id: 'sc2', name: 'closeMatter', input: { matter: facets[1].id, account: '本期边防军情已归主案单核办，余镇按兵未动。', result: '已办' } }
              ]
            }
          };
        }
        return {
          ok: true, stop: 'end_turn', usage: { input: 150, output: 30 },
          assistant: { role: 'assistant', text: '分办两面已全部结案。', toolCalls: [] }
        };
      }

      mainTurn++;
      if (mainTurn === 1) {
        // 第 1 轮：看案单、取规矩包、调卷（自动把 char:c-gen / army:a-1 写入 seenBook!）、增补一件
        return {
          ok: true, stop: 'tool_use', usage: { input: 400, output: 120 },
          assistant: {
            role: 'assistant',
            text: '先通盘审视，调卷并取人事规矩包。',
            toolCalls: [
              { id: 'mc1', name: 'viewDocket', input: {} },
              { id: 'mc2', name: 'get_rule_pack', input: { name: 'personnel' } },
              { id: 'mc3', name: 'openMatter', input: { matter: targetMatter.id } },
              { id: 'mc4', name: 'addMatter', input: { title: '核查边城冬炭储备', reason: '边城寒冬恐生哗变', keys: [] } }
            ]
          }
        };
      }
      if (mainTurn === 2) {
        // 第 2 轮：借调卷先看后写，一次落账 death(李甲)、登记新量、排未来、发暗事风声、报缺口；必审面留不得案；结论不写四样之一的不收
        return {
          ok: true, stop: 'tool_use', usage: { input: 500, output: 180 },
          assistant: {
            role: 'assistant',
            text: '落账李甲伏法、登记边城冬炭、排未来复查并传出风声。',
            toolCalls: [
              { id: 'mc5', name: 'death', input: { who: '李甲', kind: '死', cause: '失守边城正法', matter: targetMatter.id } },
              { id: 'mc6', name: 'registerMeasure', input: { name: '边城冬炭', unit: '件', min: 0, max: 2000, value: 800, description: '边城过冬炭薪', owner: '甲朝', reason: '边城防寒无专账', matter: targetMatter.id } },
              { id: 'mc7', name: 'timeline', input: { action: 'schedule', afterDays: 10, kind: 'due', title: '核验边城换防', matter: targetMatter.id } },
              { id: 'mc8', name: 'message', input: { layer: 'rumor', text: '军中暗传边镇将领不满粮饷迟发', seeds: ['周丙'], evidence: '主簿周丙查账听闻', matter: targetMatter.id } },
              { id: 'mc9', name: 'deferMatter', input: { matter: facets[2].id, reason: '测试必审面不可留案' } },
              { id: 'mc10', name: 'closeMatter', input: { matter: facets[2].id, account: '本期无事', result: '无事' } }
            ]
          }
        };
      }
      if (mainTurn === 3) {
        // 第 3 轮：经过里写了没落账的「王乙被斩」：程序不看字，照记，只把名下落了哪几笔列给它
        return {
          ok: true, stop: 'tool_use', usage: { input: 550, output: 100 },
          assistant: {
            role: 'assistant',
            text: '先结主案。',
            toolCalls: [
              { id: 'mc11', name: 'closeMatter', input: { matter: targetMatter.id, account: '李甲失守正法，王乙被斩于阵前。', result: '已办' } }
            ]
          }
        };
      }
      if (mainTurn === 4) {
        // 第 4 轮：看了账单改口，再结一次主案单；其余非面案单留案；分办前两必审面给子裁判；结余下三面
        const calls = [
          { id: 'mc12', name: 'closeMatter', input: { matter: targetMatter.id, account: '李甲因失守边城伏法，并已登记冬炭储备与排定十日后换防核验。', result: '已办' } },
          { id: 'mc13', name: 'delegate', input: { items: [facets[0].id, facets[1].id], brief: '请核办外交与边防两面，依据军事与外交规矩包结案。', rules: ['military', 'diplomacy'] } },
          { id: 'mc14', name: 'closeMatter', input: { matter: facets[2].id, account: '本期无事，因国库与内帑均无大宗新支，收支平缓。', result: '本期无事' } },
          { id: 'mc15', name: 'closeMatter', input: { matter: facets[3].id, account: '本期无事，因边城及各州县民情平稳，未现灾异。', result: '本期无事' } },
          { id: 'mc16', name: 'closeMatter', input: { matter: facets[4].id, account: '本期朝局已于主案单核办李甲伏法，军中风声已入风闻队列。', result: '已办' } }
        ];
        otherNonFacets.forEach((it, idx) => {
          calls.push({ id: 'md' + idx, name: 'deferMatter', input: { matter: it.id, reason: '待下期进一步核实原据' } });
        });
        return {
          ok: true, stop: 'tool_use', usage: { input: 600, output: 200 },
          assistant: { role: 'assistant', text: '改过经过，完成分办与五面结案。', toolCalls: calls }
        };
      }
      return {
        ok: true, stop: 'end_turn', usage: { input: 300, output: 40 },
        assistant: { role: 'assistant', text: '本期案单与五必审面已全部核结，申请收工。', toolCalls: [] }
      };
    };

    const run = asm.createRun({ call: callFn });
    const got = await run.go();
    assert.equal(got.stop.reason, 'done', JSON.stringify(got.stop));

    // 校验世界真实落地
    assert.equal(c.GM.chars.find((x) => x.id === 'c-gen').alive, false, '李甲应已伏法');
    assert.equal(c.GM.chars.find((x) => x.id === 'c-b').alive, true, '王乙未被写口击杀应仍存活');
    assert.equal(c.GM.vars['裁判量·边城冬炭'].value, 800, '自定义新量应落入 GM.vars');
    assert.equal(c.TM.Timeline.listPending(c.GM).length, 1, '应新增 1 条排期');
    assert.equal(c.GM._gossipQueue.length, 1, '暗事风声应进风闻队列');
    assert.ok(!c.GM.evtLog.some((e) => /不满粮饷迟发/.test(e.text || '')), '暗事风声绝不泄入公开事件簿');

    // 结论照后一次的记，没有退回
    const tmItem = asm.docket.get(targetMatter.id);
    assert.equal(tmItem.status, 'closed');
    assert.equal(tmItem.returns, 0); assert.match(tmItem.account, /排定十日后换防核验/);

    const receipts = typeof run.receipts === 'function' ? run.receipts() : (got.receipts || []);
    const deferBad = receipts.find((r) => r.call && r.call.id === 'mc9');
    assert.equal(deferBad.ok, false, '必审面不能留案');
    const bareFacet = receipts.find((r) => r.call && r.call.id === 'mc10');
    assert.equal(bareFacet.ok, false, '结论只收四样');

    // 校验增补未结自动留案、子裁判确实运行且缺口单记下 registerMeasure
    assert.ok(subTurn >= 2, '子裁判应真实执行');
    assert.ok(asm.extractDeferred().length >= 1, '留案与未结增补应可提取供次期续办');
    assert.ok(asm.writes.gaps.list().some((g) => g.source === 'registerMeasure'), '登记新量应自动入缺口单');
  });

  console.log('[smoke-referee-m2] ' + pass + ' pass / ' + fail + ' fail');
  if (fail > 0) process.exit(1);
})().catch((e) => {
  console.error('FATAL:', e && e.stack || e);
  process.exit(1);
});
