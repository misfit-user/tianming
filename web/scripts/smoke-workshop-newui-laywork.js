#!/usr/bin/env node
// 新界面剧本工坊 · 国师铺整幅图，折子上一条、落笔照样重放（web/ui/workshop/agent/mapwork.js，经 commit.js 落笔、记账、撤回）。
//   铺图把图、区划、势力的辖地单子一起立起来；折子上只列一条「铺图」，说清多少处、各方多少。
//   真内核（脚本化的模型调 layAtlas）、真引擎、一幅小底图，跑到落笔、记账、撤回：
//   全取与草稿一样；撤回就是原来那卷；靠着新州县的几处（它的官长、它的分设）跟着它一起取、一起舍；
//   一轮里铺了两回的只列后一回；先手写过区划的，那几处并进铺图这一条；势力、主角是同一轮里才立的也重放得出；
//   落笔前作者动过图、改过那几处的口数，判冲突；改的是说明、官长的，照落，作者的字留着。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyModules, installFakeDom } = require('./lib/workshop-fake-dom.js');
const { base, cold } = require('./lib/workshop-fake-ground.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-laywork] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

(async () => {
  installFakeDom();
  require(path.join(WEB, 'tm-authoring-extensions.js'));
  require(path.join(WEB, 'editor-authoring-agent.js'));
  require(path.join(WEB, 'editor-authoring-agent-ledger.js'));
  const M = require(path.join(WEB, 'workshop-atlas/scroll-atlas-model.js'));
  globalThis.TM.ScrollAtlasModel = M;
  globalThis.TM.AuthoringExtensions.registerAtlas(M);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-laywork-'));
  try {
    const load = copyModules(dir, ['ui/workshop/model/align.js', 'ui/workshop/model/settle.js', 'ui/adapter/workshop-agent.js', 'ui/workshop/agent/mapwork.js', 'ui/workshop/agent/commit.js', 'ui/workshop/agent/sheet.js']);
    const agent = await load('ui/adapter/workshop-agent.js'), { sameValue } = await load('ui/workshop/model/align.js'), { snapshot } = await load('ui/workshop/model/settle.js');
    const { layOut, groupsOf, labelOf, spotsOf } = await load('ui/workshop/agent/mapwork.js'), { planCommit, ledgerEntry, planRevert } = await load('ui/workshop/agent/commit.js'), { createSheet } = await load('ui/workshop/agent/sheet.js');

    const ground = cold(base()), maps = { list: () => Promise.resolve(['甲卷']), open: () => Promise.resolve({ name: '甲卷', scenario: ground }) };
    const facs = [{ id: 'fa', name: '甲方', territories: [] }, { id: 'fb', name: '乙方', territories: [] }], hero = { factionId: 'fa', factionName: '甲方' };
    const blank = (more) => snapshot({ id: 'new', name: '新卷', factions: facs, playerInfo: hero, adminHierarchy: {}, characters: [], ...more });
    const list = [{ name: '西郡', owner: '甲方', places: ['西城 101.5,32.5', '北寨 101.5,33.6'] }, { name: '东郡', owner: '乙方', places: ['东城 104.5,32.5'] }];
    const lay = (circuits = list) => ({ name: 'layAtlas', input: { circuits } }), edit = (p, value) => ({ name: 'applyEdit', input: { path: p, value, reason: '试' } }), atlas = (...operations) => ({ name: 'editAtlas', input: { operations } });
    // 脚本化的模型：一轮一轮照念；交回草稿与摊好的折子
    async function court(sc, rounds) {
      const draft = agent.makeDraft(sc); let i = 0;
      const res = await agent.run(draft, '铺一幅舆图', { noMemoryRecall: true, maxIterations: 12, maps, caller: () => Promise.resolve({ toolCalls: rounds.concat([[{ name: 'finish', input: { status: 'partial', summary: '好了' } }]])[Math.min(i++, rounds.length)] }) });
      const bad = res.transcript.filter((t) => t.name !== 'finish' && t.result.ok === false);
      check(!bad.length, '本子上的几件都做成了：' + J(bad.map((t) => t.result.reason)));
      const after = snapshot(draft);
      return { draft: after, work: layOut(sc, after, res.atlasWrites) };
    }
    // 全取：与草稿一样；记的账撤得回原来那卷
    function round(sc, { draft, work }, what) {
      const p = planCommit(sc, work, () => true);
      check(!work.whole && p.ok && sameValue(p.next, draft), what + '：全取，落下的与草稿一样');
      check(M.audit(p.next).ok, what + '：落下的图体检没有病');
      const back = planRevert(p.next, [ledgerEntry(sc, p.next, work, p.accepted)]);
      check(back.ok && sameValue(back.next, sc), what + '：照账撤回，就是原来那卷');
      return p;
    }
    const lines = (work) => work.entries.filter((_e, i) => !work.pairs.has(i)).map((e) => (e.type === 'atlas' ? e.place + '·' + e.what : e.path));

    // ———— 只铺图：一条 ————
    const sc = blank(), one = await court(sc, [[lay()]]), row = groupsOf(one.work).find((g) => g.atlas).rows[0];
    check(J(lines(one.work)) === J(['全图·铺图']) && row.note === '3 处，隶 2 道：甲方 2、乙方 1' && spotsOf(one.work) === 1, '折子上只列一条，说清多少处、各方多少：' + row.note);
    round(sc, one, '只铺图');

    // ———— 势力、主角、官长、分设都在同一轮：别的几处靠着铺图 ————
    const bare = blank({ factions: [], playerInfo: {} });
    const many = await court(bare, [[{ name: 'bulkAdd', input: { collection: 'factions', items: facs } }], [lay()], [edit('playerInfo.factionId', 'fa'), edit('playerInfo.factionName', '甲方')], [edit('adminHierarchy.fa.divisions.0.officialPosition', '郡守')], [atlas({ kind: 'split', id: '西城', name: '南寨' })]]);
    round(bare, many, '一轮里立势力、铺图、设官、分设');
    const no = many.work.entries.findIndex((e) => e.what === '铺图'), lean = [...many.work.leans].filter(([, on]) => on.has(no)).map(([i]) => (many.work.entries[i].type === 'atlas' ? many.work.entries[i].what : many.work.entries[i].path));
    check(J(lean.sort()) === J(['adminHierarchy.fa.divisions.0.officialPosition', '分设'].sort()), '新郡的官长、新城的分设靠着铺图：' + J(lean));
    const off = new Set(), sheet = createSheet({ work: many.work, fx: [], off, fxOff: new Set(), doubts: () => [], verdict: null, applyLabel: '', look: () => null, onpaint() {}, oncommit() {}, ondiscard() {} });
    sheet.take([no], false);
    check(off.size === 3 && planCommit(bare, many.work, (_e, i) => !off.has(i)).ok, '舍了铺图，靠着它的两处跟着舍，余下的照落');
    check(planCommit(bare, many.work, (_e, i) => i !== no).reason === 'conflict', '硬要留着靠它的几处：落不下');

    // ———— 一轮里铺两回：只列后一回，中间那几笔不提 ————
    const twice = await court(sc, [[lay(list.slice(0, 1))], [atlas({ kind: 'cell', id: '西城', name: '旧城' })], [lay()], [atlas({ kind: 'cell', id: '东城', ownerId: 'fa' })]]);
    check(J(lines(twice.work)) === J(['全图·铺图', '东城·归属']), '铺了两回：只列后一回与它之后的：' + J(lines(twice.work)));
    round(sc, twice, '铺两回');

    // ———— 先手写了区划再铺：那几处并进铺图这一条 ————
    const hand = { factionId: 'fa', factionName: '甲方', divisions: [{ id: 'd1', name: '西郡', level: 'province', officialPosition: '郡守', children: [{ id: 'd11', name: '西城', level: 'prefecture', population: 40000, description: '旧都' }] }] };
    const first = await court(sc, [[edit('adminHierarchy.player', hand)], [lay()]]);
    check(J(lines(first.work)) === J(['全图·铺图']) && first.work.pairs.size > 0 && first.draft.adminHierarchy.player.divisions[0].officialPosition === '郡守', '先手写的区划随铺图走，不另列几十条：' + J(lines(first.work)));
    round(sc, first, '先手写了区划');

    // ———— 本来就写着区划的：官长、口数还是作者的；落笔前作者又动过 ————
    const old = blank({ adminHierarchy: { player: hand } }), kept = await court(old, [[lay()]]);
    const town = (s) => s.adminHierarchy.player.divisions[0].children.find((n) => n.name === '西城');
    round(old, kept, '本来就写着区划');
    check(town(kept.draft).population === 40000 && town(kept.draft).description === '旧都' && town(kept.draft).mapRegionId, '同名的州县认回来，口数、说明不动');
    const touch = (change) => { const c = JSON.parse(J(old)); change(town(c), c); return snapshot(c); };
    const wrote = planCommit(touch((n) => { n.description = '我改的'; }), kept.work, () => true);
    check(wrote.ok && town(wrote.next).description === '我改的' && M.index(wrote.next).cells.length === 3, '落笔前作者改了说明：照落，作者的字留着');
    const told = (p) => p.reason === 'conflict' && J([...new Set(p.conflicts.map((c) => labelOf(kept.work, c.hunk)))]) === J(['全图 · 铺图']);
    check(told(planCommit(touch((n) => { n.population = 50000; }), kept.work, () => true)), '落笔前作者改了口数：摊好的数不作准了，判冲突');
    const draw = (s, name, ownerId, x) => snapshot(M.plan(s, { kind: 'draw', id: '', name, ownerId, circuitName: name + '道', points: [[x, 10], [x + 200, 20], [x + 180, 200]] }).next);
    const drew = draw(sc, '自绘', 'fb', 10);
    check(planCommit(drew, one.work, () => true).reason === 'conflict', '落笔前作者自己画了地：判冲突，不盖掉');

    // ———— 换掉自己绘的旧图 ————
    const drawn = draw(draw(sc, '又一处', 'fa', 400), '自绘', 'fb', 10), over = await court(drawn, [[lay()]]);
    round(drawn, over, '换掉旧图');
    check(groupsOf(over.work)[0].rows[0].note.endsWith('；撤下旧图 2 处：又一处、自绘'), '折子上写明撤下旧图哪几处：' + groupsOf(over.work)[0].rows[0].note);
    const loose = snapshot({ ...drawn, adminHierarchy: {} }), anew = await court(loose, [[lay()]]);   // 图上有地、区划还空着的
    const named = snapshot({ ...loose, map: { ...loose.map, regions: loose.map.regions.map((r, i) => (i ? r : { ...r, name: '改了名' })) } });
    check(planCommit(named, anew.work, () => true).reason === 'conflict' && planCommit(loose, anew.work, () => true).ok, '落笔前作者改了旧图上的地名：判冲突，不盖掉');

    console.log('[smoke-workshop-newui-laywork] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
