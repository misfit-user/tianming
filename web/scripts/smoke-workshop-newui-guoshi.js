#!/usr/bin/env node
// 新界面剧本工坊 · 国师席的落笔判断（web/ui/workshop/agent/commit.js，经 ui/adapter/workshop-agent.js 用真国师内核）。
//   脚本化的模型（caller）在草稿上改两处 → 只取其一落进工作本（一笔「国师」事务）→ 撤销后与原卷相同；
//   国师干活期间同一处被手改 → 判冲突，一处不落，现稿不动；
//   草稿添了重名人物 → 折子的结论就报「会拦住落笔」（不靠国师交回的校验报告），全取落笔被拦，去掉那条就能落；
//   草稿往人物列里混进 JSON 字串 → 落笔时解析回条目，整键换进工作本。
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
  require(path.join(WEB, 'editor-authoring-agent.js'));
  check(globalThis.TM && globalThis.TM.AuthoringAgent && typeof globalThis.TM.AuthoringAgent.runAuthoringLoop === 'function', '国师内核装上了');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-guoshi-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    const files = ['path', 'labels', 'catalog', 'doc', 'dialect', 'folio'].map((f) => 'ui/workshop/model/' + f + '.js')
      .concat(['ui/adapter/workshop-fields.js', 'ui/adapter/workshop-agent.js', 'ui/workshop/agent/commit.js']);
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const load = (rel) => import(pathToFileURL(path.join(dir, rel)).href);
    const agent = await load('ui/adapter/workshop-agent.js');
    const { verdictOf, planCommit } = await load('ui/workshop/agent/commit.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');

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

    const diffs = agent.diff(base, draft);
    const titleDiff = diffs.find((d) => d.path === 'characters.0.title');
    const addDiff = diffs.find((d) => d.path === 'characters.2');
    check(titleDiff && titleDiff.type === 'changed' && addDiff && addDiff.type === 'added', '比对出改官职、添一人两条：' + J(diffs.map((d) => d.path)));

    // 只取改官职那一条，落进工作本，再撤销
    const live = clone(BASE);
    const plan = planCommit(live, draft, diffs, (d) => d.path === 'characters.0.title');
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
    const conflict = planCommit(handEdited, draft, diffs, () => true);
    check(!conflict.ok && conflict.reason === 'conflict' && conflict.conflicts.includes('characters.0.title'), '同一处被手改：判冲突，点出那一处：' + J(conflict));
    check(J(handEdited) === before, '冲突时现稿一字不动');

    // ———— 重名：折子的结论与落笔的拦截同一口径 ————
    const dupDraft = agent.makeDraft(BASE);
    dupDraft.characters[1].title = '郎中';
    dupDraft.characters.push(person('c4', '甲', '主簿'));
    const dupDiffs = agent.diff(BASE, dupDraft);
    const v = verdictOf(BASE, dupDraft, agent.issuesOf(BASE));
    check(!v.clean && v.blocking.some((x) => /重名/.test(x)), '国师没交校验报告，折子照样报出会拦住落笔的重名：' + J(v.blocking));
    const refused = planCommit(clone(BASE), dupDraft, dupDiffs, () => true);
    check(!refused.ok && refused.reason === 'issues' && refused.fresh.some((x) => /重名/.test(x)), '全取落笔被拦，说出缘由：' + J(refused));
    const partial = planCommit(clone(BASE), dupDraft, dupDiffs, (d) => !d.path.startsWith('characters.2'));
    check(partial.ok && partial.next.characters[1].title === '郎中' && partial.next.characters.length === 2, '去掉重名那条，其余照落');
    const cleanDraft = agent.makeDraft(BASE);
    cleanDraft.characters[1].title = '郎中';
    check(verdictOf(BASE, cleanDraft, agent.issuesOf(BASE)).clean, '只改官职：折子说没带来新问题');

    // ———— 整形：人物列里混进 JSON 字串 ————
    const strDraft = agent.makeDraft(BASE);
    strDraft.characters.push(J(person('c5', '丁', '主簿')));
    const coerced = planCommit(clone(BASE), strDraft, agent.diff(BASE, strDraft), () => true);
    check(coerced.ok && coerced.fix.fixed === 1 && coerced.keys.includes('characters'), '字串条目解析回来，人物整键换进工作本：' + J(coerced.ok ? coerced.fix : coerced));
    check(coerced.next.characters[2] && coerced.next.characters[2].name === '丁' && typeof coerced.next.characters[2] === 'object', '解析出的是条目对象');

    check(!planCommit(clone(BASE), draft, diffs, () => false).ok, '一条都没取：不成');
    console.log('[smoke-workshop-newui-guoshi] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
