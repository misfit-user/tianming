#!/usr/bin/env node
// 新界面剧本工坊 · 国师席的落笔判断（web/ui/workshop/agent/commit.js，经 ui/adapter/workshop-agent.js 用真国师内核）。
//   脚本化的模型（caller）在草稿上改两处 → 只取其一落进工作本（一笔「国师」事务）→ 撤销后与原卷相同；
//   国师干活期间同一处被手改 → 判冲突，一处不落，现稿不动；
//   草稿添了重名人物 → 折子的结论就报「会拦住落笔」（不靠国师交回的校验报告），全取落笔被拦，去掉那条就能落；
//   草稿往人物列里混进 JSON 字串 → 落笔时解析回条目，整键换进工作本；
//   一轮里 saveMemory / saveSkill 只暂存（席上原先没收这一批，落笔也不存）：并起来同名不重复，
//   落笔后只存取了的那几条，一条不成形整批不存、本机原样；
//   「国师记着的」：技能分清内置、能力包、存下的（只有存下的删得掉），记忆删得掉，存下的约定下一轮就进了系统提示。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import；内核桥按浏览器写（window.TM），这里把 window 指向全局。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-guoshi] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const clone = (v) => JSON.parse(J(v));

// 一卷小剧本（朝代中立）；人物都带五常，免得「缺五常」这条把别的结论盖住
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, title) => ({ id, name, title, faction: '朝廷', alive: true, wuchangOverride: Object.assign({}, WC) });
const BASE = {
  id: 'sc-smoke-guoshi', name: '冒烟卷', dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎')],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }]
};

(async () => {
  globalThis.window = globalThis;
  const store = new Map();   // 内核把记忆、技能存在 localStorage
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
  require(path.join(WEB, 'editor-authoring-agent.js'));
  check(globalThis.TM && globalThis.TM.AuthoringAgent && typeof globalThis.TM.AuthoringAgent.runAuthoringLoop === 'function', '国师内核装上了');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-guoshi-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    const files = ['path', 'labels', 'catalog', 'doc', 'dialect', 'align', 'folio'].map((f) => 'ui/workshop/model/' + f + '.js')
      .concat(['ui/adapter/workshop-fields.js', 'ui/adapter/workshop-agent.js', 'ui/adapter/workshop-atlas.js', 'ui/workshop/agent/mapwork.js', 'ui/workshop/agent/commit.js']);
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const load = (rel) => import(pathToFileURL(path.join(dir, rel)).href);
    const agent = await load('ui/adapter/workshop-agent.js');
    const { verdictOf, planCommit, mergeEffects, effectRows, landEffects } = await load('ui/workshop/agent/commit.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const { layOut } = await load('ui/workshop/agent/mapwork.js');

    // ———— 一轮国师：脚本化的模型改两处，再收尾 ————
    const base = agent.makeDraft(BASE);
    const draft = agent.makeDraft(base);
    const script = [
      [{ name: 'applyEdit', input: { path: 'characters.0.title', value: '丞相' } },
        { name: 'applyPush', input: { path: 'characters', value: person('c3', '丙', '主事') } }],
      [{ name: 'finish', input: { summary: '改了一处官职，添了一人' } }]
    ];
    let round = 0;
    const steps = [];
    const res = await agent.run(draft, '改甲的官职，再添一人', {
      noMemoryRecall: true, maxIterations: 6,
      caller: () => Promise.resolve({ toolCalls: script[Math.min(round++, script.length - 1)] }),
      onStep: (s) => steps.push(s.name)
    });
    check(steps.includes('applyEdit') && steps.includes('applyPush'), '两步写都经内核执行：' + J(steps));
    check(draft.characters[0].title === '丞相' && draft.characters.length === 3, '草稿上改了官职、添了一人');
    check(J(base) === J(agent.makeDraft(BASE)), '开工时的稿没被草稿带着改');
    check(res && typeof res.stopReason === 'string', '国师交回了结果：' + (res && res.stopReason));

    const work = layOut(base, draft), diffs = work.entries;
    const titleDiff = diffs.find((d) => d.path === 'characters.0.title');
    const addDiff = diffs.find((d) => d.path === 'characters.2');
    check(titleDiff && titleDiff.type === 'changed' && addDiff && addDiff.type === 'added', '比对出改官职、添一人两条：' + J(diffs.map((d) => d.path)));

    // 只取改官职那一条，落进工作本，再撤销
    const live = clone(BASE);
    const plan = planCommit(live, work, (d) => d.path === 'characters.0.title');
    check(plan.ok && J(plan.keys) === J(['characters']), '只取一条：成，整键换「characters」：' + J(plan.keys));
    check(plan.next.characters[0].title === '丞相' && plan.next.characters.length === 2 && plan.accepted.length === 1, '落笔的那一份只带取了的那条');
    check(live.characters[0].title === '尚书', '拼落笔那一份不动现稿');
    const doc = createDoc(live);
    doc.replaceKeys(plan.next, plan.keys, '国师：改甲的官职', { kind: 'guoshi' });
    check(doc.scenario.characters[0].title === '丞相' && doc.history().done[0].kind === 'guoshi', '工作本落了一笔「国师」事务');
    doc.undo();
    check(J(doc.scenario) === J(BASE), '撤销后与原卷相同');

    // ———— 冲突：国师干活期间同一处被手改 ————
    const handEdited = clone(BASE);
    handEdited.characters[0].title = '太尉';
    const before = J(handEdited);
    const conflict = planCommit(handEdited, work, () => true);
    check(!conflict.ok && conflict.reason === 'conflict' && conflict.conflicts.length === 1 && conflict.conflicts[0].hunk.path === 'characters.0.title' && conflict.conflicts[0].why === 'changed', '同一处被手改：判冲突，点出那一处：' + J(conflict));
    check(J(handEdited) === before, '冲突时现稿一字不动');

    // ———— 重名：折子的结论与落笔的拦截同一口径 ————
    const dupDraft = agent.makeDraft(BASE);
    dupDraft.characters[1].title = '郎中';
    dupDraft.characters.push(person('c4', '甲', '主簿'));
    const dupWork = layOut(BASE, dupDraft);
    const v = verdictOf(BASE, dupDraft, agent.issuesOf(BASE));
    check(!v.clean && v.blocking.some((x) => /重名/.test(x)), '国师没交校验报告，折子照样报出会拦住落笔的重名：' + J(v.blocking));
    const refused = planCommit(clone(BASE), dupWork, () => true);
    check(!refused.ok && refused.reason === 'issues' && refused.fresh.some((x) => /重名/.test(x)), '全取落笔被拦，说出缘由：' + J(refused));
    const partial = planCommit(clone(BASE), dupWork, (d) => !d.path.startsWith('characters.2'));
    check(partial.ok && partial.next.characters[1].title === '郎中' && partial.next.characters.length === 2, '去掉重名那条，其余照落');
    const cleanDraft = agent.makeDraft(BASE);
    cleanDraft.characters[1].title = '郎中';
    check(verdictOf(BASE, cleanDraft, agent.issuesOf(BASE)).clean, '只改官职：折子说没带来新问题');

    // ———— 整形：人物列里混进 JSON 字串 ————
    const strDraft = agent.makeDraft(BASE);
    strDraft.characters.push(J(person('c5', '丁', '主簿')));
    const coerced = planCommit(clone(BASE), layOut(BASE, strDraft), () => true);
    check(coerced.ok && coerced.fix.fixed === 1 && coerced.keys.includes('characters'), '字串条目解析回来，人物整键换进工作本：' + J(coerced.ok ? coerced.fix : coerced));
    check(coerced.next.characters[2] && coerced.next.characters[2].name === '丁' && typeof coerced.next.characters[2] === 'object', '解析出的是条目对象');

    check(!planCommit(clone(BASE), work, () => false).ok, '一条都没取：不成');

    // ———— 国师想记下的：记忆、技能 ————
    const AA = globalThis.TM.AuthoringAgent;
    const memory = { name: 'bio-length', type: 'feedback', description: '人物小传写一百五十字上下', body: '作者嫌小传太长：一百五十字上下，出身、要事、处境各一两句。' };
    const skill = { name: '补官职', description: '给缺官职的人物补上', whenToUse: '补人物官职时', body: '1. 先看同势力的官署树。\n2. 照品级补。' };
    const fxDraft = agent.makeDraft(BASE);
    const fxScript = [
      [{ name: 'saveMemory', input: memory }, { name: 'saveSkill', input: skill }, { name: 'applyEdit', input: { path: 'characters.1.title', value: '郎中' } }],
      [{ name: 'finish', input: { summary: '改了乙的官职，记下两条' } }]
    ];
    let fxRound = 0;
    const fxRes = await agent.run(fxDraft, '改乙的官职，记住小传的长短', {
      noMemoryRecall: true, maxIterations: 6,
      caller: () => Promise.resolve({ toolCalls: fxScript[Math.min(fxRound++, fxScript.length - 1)] })
    });
    check(fxDraft.characters[1].title === '郎中' && fxRes.sideEffects.length === 2 && !AA.memories.list().length && !AA.skills.list().some((x) => x.name === '补官职'),
      '一轮里记忆、技能只暂存在结果上，本机一条没存：' + J(fxRes.sideEffects.map((f) => f.type)));
    let pending = mergeEffects([], fxRes.sideEffects);
    pending = mergeEffects(pending, fxRes.sideEffects.concat([{ id: 'later:0', type: 'memory', input: Object.assign({}, memory, { body: '改过的正文' }) }]));
    check(pending.length === 2 && pending[0].input.body === '改过的正文', '接着做的一轮把同一批又交回来不重复；同名的记忆后一份顶替前一份：' + J(pending.map((f) => f.id)));
    const rows = effectRows(pending);
    check(rows[0].tag === '记忆 · 你的反馈' && rows[0].note === memory.description && rows[1].tag === '技能' && rows[1].note === skill.whenToUse,
      '折子上称「记忆 · 你的反馈」「技能」，说明取摘要、何时用：' + J(rows.map((r) => [r.tag, r.note])));
    // 落笔：先落稿子，再存取了的那几条（这里不要那条技能）
    const fxPlan = planCommit(clone(BASE), layOut(BASE, fxDraft), () => true);
    const fxDoc = createDoc(clone(BASE));
    fxDoc.replaceKeys(fxPlan.next, fxPlan.keys, '国师：改乙的官职', { kind: 'guoshi' });
    const landed = landEffects(pending.filter((f) => f.type === 'memory'));
    const mem = AA.memories.list().find((m) => m.name === 'bio-length');
    check(fxDoc.scenario.characters[1].title === '郎中' && landed.ok && landed.committed === 1 && mem && mem.body === '改过的正文' && mem.type === 'feedback'
      && !AA.skills.list().some((x) => x.name === '补官职'), '落笔后只存了取的那条记忆（正文是后一份），没要的技能不存：' + J(landed));
    const memBefore = store.get('tm_aa_memdir');
    const bad = landEffects([{ id: 'x:0', type: 'memory', input: { name: 'ok-one', description: '一条好的', body: '好的' } }, { id: 'x:1', type: 'memory', input: { name: 'no-body', description: '缺正文' } }]);
    check(!bad.ok && /必填/.test(bad.error) && store.get('tm_aa_memdir') === memBefore, '一条不成形（缺正文）：整批不存，本机原样，说出缘由：' + J(bad));

    // ———— 国师记着的：约定、记忆、技能 ————
    landEffects(pending.filter((f) => f.type === 'skill'));
    const src = (name) => { const x = agent.skillList().find((k) => k.name === name); return x ? x.source + (x.pack ? '·' + x.pack : '') : '无'; };
    check(src('人物塑造章法') === 'builtin' && src('人物立绘生成规范') === 'pack·立绘工坊' && src('补官职') === 'mine',
      '技能分清三处来：' + J(['人物塑造章法', '人物立绘生成规范', '补官职'].map(src)));
    check(agent.removeSkill('人物塑造章法').ok === false && src('人物塑造章法') === 'builtin' && agent.removeSkill('补官职').ok && src('补官职') === '无',
      '内置的删不掉，存下的删得掉');
    check(agent.memoryList().some((m) => m.name === 'bio-length') && agent.removeMemory('bio-length').ok && !agent.memoryList().some((m) => m.name === 'bio-length'), '记忆删得掉');
    check(agent.saveConventions('- 人名照正史写法') && agent.conventions() === '- 人名照正史写法', '约定存得下、读得回');
    let sys = '';
    await agent.run(agent.makeDraft(BASE), '看看', {
      noMemoryRecall: true, maxIterations: 2,
      caller: (conv, offered, tracked) => { sys = (tracked && tracked.system) || sys; return Promise.resolve({ toolCalls: [{ name: 'finish', input: { summary: '看过了' } }] }); }
    });
    check(sys.includes('人名照正史写法'), '存下的约定，下一轮国师动手时就在系统提示里');
    console.log('[smoke-workshop-newui-guoshi] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
