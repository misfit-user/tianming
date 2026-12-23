#!/usr/bin/env node
// 新界面剧本工坊 · 国师改舆图，折子一笔一条、落笔照样重放（web/ui/workshop/agent/mapwork.js，经 commit.js 落笔、记账、撤回）。
//   把一处州县划给别家，引擎连带改好区划账目、两家辖地名单、人物驻军的所在，叶子上差出几百处；叫作者拿这些叶子取舍，
//   舍一处就图上没划、账上划了。这里真内核（脚本化的模型调 editAtlas）、真引擎、真天启卷，跑到落笔：
//   折子上一笔一条，全取与草稿一字不差；舍两处，那两处图上、账上都还归原主，体检不添毛病；
//   新立的势力接州县：舍掉几处，它的辖地名单里也没有；舍掉这个势力却要它的州县，说「离不开没取的那几处」；
//   同一处改来改去只列最后一回；作者其间手改过同一处的判冲突，已改成一样的不算；
//   直写地块归属的被内核挡下；记的账撤得回，摊开来仍是一笔一条；重放不出来的整份取舍；
//   改隶、划归时省道的户口钱粮随州县走（少了这一步，改隶必因「上级人口少于下级之和」落不了笔）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-mapwork] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const clone = (v) => JSON.parse(J(v));

(async () => {
  globalThis.window = globalThis;
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  require(path.join(WEB, 'tm-authoring-extensions.js'));
  require(path.join(WEB, 'editor-authoring-agent.js'));
  require(path.join(WEB, 'editor-authoring-agent-ledger.js'));
  const M = require(path.join(WEB, 'workshop-atlas/scroll-atlas-model.js'));
  globalThis.TM.ScrollAtlasModel = M;
  globalThis.TM.AuthoringExtensions.registerAtlas(M);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-mapwork-'));
  try {
    const load = copyModules(dir, ['ui/workshop/model/align.js', 'ui/workshop/model/folio.js', 'ui/adapter/workshop-agent.js', 'ui/workshop/agent/mapwork.js', 'ui/workshop/agent/commit.js']);
    const agent = await load('ui/adapter/workshop-agent.js');
    const { diff, sameValue } = await load('ui/workshop/model/align.js');
    const { layOut, groupsOf, labelOf } = await load('ui/workshop/agent/mapwork.js');
    const { planCommit, ledgerEntry, planRevert, reopen } = await load('ui/workshop/agent/commit.js'), { chaptersOf } = await load('ui/workshop/model/bundles.js');

    const BASE = agent.makeDraft(JSON.parse(fs.readFileSync(path.join(WEB, '..', 'scenarios', '天启七年·九月（官方）.json'), 'utf8')));
    const at0 = M.index(BASE), realms = [...at0.realms.values()].filter((r) => r.fac && !r.fac.why).sort((a, b) => b.cells.length - a.cells.length);
    const [ours, theirs, third] = realms, cells = ours.cells.filter((c) => !c.why);
    // 图上归谁、账上记在谁家
    const whose = (sc, id) => { const idx = M.index(sc); return [idx.byId.get(id)[0].owner, String(M.jurisdictions(sc, idx).cells.get(id).rootKey)]; };
    const homeOf = (fid) => (fid === ours.key ? whose(BASE, cells[0].id)[1] : fid);
    // 脚本化的模型：一轮一轮照念，跑完交回草稿与这一回的结果
    async function court(rounds) {
      const draft = agent.makeDraft(BASE);
      let i = 0;
      const res = await agent.run(draft, '照念', { noMemoryRecall: true, maxIterations: 10, caller: () => Promise.resolve({ toolCalls: rounds.concat([[{ name: 'finish', input: { summary: '好了' } }]])[Math.min(i++, rounds.length)] }) });
      return { draft, res };
    }
    const atlas = (...operations) => ({ name: 'editAtlas', input: { operations } });
    const give = (c, owner) => ({ kind: 'cell', id: c.id, ownerId: owner });

    // ———— 一笔一条；全取就是那份草稿 ————
    const ten = cells.slice(0, 10), renamed = cells[10];
    const { draft, res } = await court([[atlas(...ten.map((c) => give(c, theirs.key)))], [atlas({ kind: 'cell', id: renamed.id, name: '试改之府' })], [{ name: 'applyEdit', input: { path: 'characters.0.title', value: '试职' } }]]);
    const work = layOut(BASE, draft, res.atlasWrites), leaves = diff(BASE, draft).length;
    const groups = groupsOf(work), map = groups.find((g) => g.atlas);
    check(leaves > 100 && work.entries.length === 12 && map.rows.length === 11 && !work.whole, '叶子差 ' + leaves + ' 处，折子只列 12 条：划归十笔、改名一笔、官衔一处');
    check(map.rows[0].place === ten[0].label && map.rows[0].what === '归属' && map.rows[0].before === ours.label && map.rows[0].after === theirs.label && map.rows[10].before === renamed.label && map.rows[10].after === '试改之府',
      '每条说清哪一处、改的哪一样、改前改后：' + J(map.rows.slice(0, 1)));
    check(map.also.includes('区划账目'), '随着图改好的账目另说一句：' + map.also.join('、'));
    const every = planCommit(BASE, work, () => true);
    check(every.ok && sameValue(every.next, draft), '全取：落下的与草稿一字不差');

    // ———— 舍两处：那两处图上、账上都还归原主 ————
    const some = planCommit(BASE, work, (d) => d.type !== 'atlas' || ![ten[2].id, ten[7].id].includes(d.op.id));
    check(some.ok && some.accepted.length === 10, '舍两处，落其余十处：' + J(some.ok ? '' : some));
    for (const c of ten) {
      const kept = c === ten[2] || c === ten[7], [owner, book] = whose(some.next, c.id);
      check(owner === (kept ? ours.key : theirs.key) && book === (kept ? homeOf(ours.key) : book) && (kept || book !== homeOf(ours.key)), c.label + (kept ? '舍了' : '取了') + '：图上归 ' + owner + '，账上记在 ' + book);
    }
    check(M.audit(some.next).problems.length === M.audit(BASE).problems.length, '整幅图体检：没添毛病');

    // ———— 记账、撤回 ————
    const live = clone(BASE), entry = clone(ledgerEntry(live, some.next, work, some.accepted));
    check(entry.maps === 9 && entry.total === 10 && entry.names.some((n) => n.name === ten[0].label) && !entry.names.some((n) => n.name === ten[2].label), '账上记着舆图九笔、点得出州县名：' + J([entry.maps, entry.total, entry.counts]));
    const later = Object.assign({}, some.next, { characters: some.next.characters.map((c, i) => (i === 5 ? Object.assign({}, c, { bio: '后来手改' }) : c)) });
    const back = planRevert(later, [entry]);
    check(back.ok && back.next.characters[5].bio === '后来手改' && J(whose(back.next, ten[0].id)) === J(whose(BASE, ten[0].id)) && sameValue(back.next.map, BASE.map) && sameValue(back.next.adminHierarchy, BASE.adminHierarchy), '撤回这一笔：图与账都回到原样，后来的手改留着');
    // 改动账里摊开这一笔：照折子的样子，图上一笔一行；连带改好的账目差出上百处，一处也不摊
    const seen = (sc, undone) => { const e = Object.assign({ id: 'L1', fileKey: 'k', ts: 1, undone }, entry), cs = chaptersOf(groupsOf(reopen(sc, [e], e))); return { rows: cs.flatMap((c) => c.rows), also: cs.flatMap((c) => c.also) }; };
    for (const [what, s] of [['落着', seen(later, false)], ['撤了', seen(back.next, true)]]) {
      const maps = s.rows.filter((r) => r.type === 'atlas');
      check(entry.diffs.length > 80 && s.rows.length === 10 && maps.length === 9 && maps.some((r) => r.place === ten[0].label && r.after === theirs.label) && s.rows.some((r) => r.label === '头衔' && r.after === '试职') && s.also.includes('区划账目'),
        what + '的一笔摊开：' + J(s.rows.map((r) => [r.place || r.label, r.before, r.after])));
    }

    // ———— 作者其间手改 ————
    const hand = (command) => Object.assign(clone(BASE), M.plan(BASE, command).next);
    const clash = planCommit(hand({ kind: 'cell', id: ten[3].id, values: { ownerId: third.key } }), work, () => true);
    check(!clash.ok && clash.reason === 'conflict' && clash.conflicts.map((c) => c.why + labelOf(work, c.hunk)).join() === 'changed' + ten[3].label + ' · 归属', '同一处被作者划给了第三家：只判这一处冲突');
    const agreed = planCommit(hand({ kind: 'cell', id: ten[3].id, values: { ownerId: theirs.key } }), work, () => true);
    check(agreed.ok && whose(agreed.next, ten[3].id)[0] === theirs.key, '作者自己已经划成一样的：不算冲突');
    const beside = hand({ kind: 'cell', id: ten[3].id, values: { terrain: M.terrainOptions(at0).find((t) => t !== ten[3].r.terrain) } });
    const both = planCommit(beside, work, () => true);
    check(both.ok && M.index(both.next).byId.get(ten[3].id)[0].r.terrain === M.index(beside).byId.get(ten[3].id)[0].r.terrain, '同一处州县作者改的是地形：归属照划，地形留着');

    // ———— 新立一方，接几处州县 ————
    const born = cells.slice(20, 25), fresh = { id: 'fac-smoke', name: '新立之国', color: '#445566', territories: [], provinceIds: [] };
    const second = await court([[{ name: 'applyPush', input: { path: 'factions', value: fresh } }], [atlas(...born.map((c) => give(c, 'fac-smoke')))]]);
    const work2 = layOut(BASE, second.draft, second.res.atlasWrites);
    const all2 = planCommit(BASE, work2, () => true);
    check(work2.entries.length === 6 && all2.ok && sameValue(all2.next, second.draft), '新势力一条、州县五笔：全取与草稿一字不差');
    const less = planCommit(BASE, work2, (d) => d.type !== 'atlas' || d.op.id !== born[1].id);
    const nation = less.ok && less.next.factions.find((f) => f.id === 'fac-smoke');
    check(less.ok && !J(nation).includes(born[1].id) && !J(nation).includes('"' + born[1].label + '"') && J(nation).includes(born[0].label), '舍一处：新势力的辖地名单里也没有它：' + J(nation && [nation.territories, nation.provinceIds]));
    const orphan = planCommit(BASE, work2, (d) => d.type === 'atlas');
    check(!orphan.ok && orphan.reason === 'conflict' && orphan.conflicts.every((c) => c.why === 'tied'), '不要这个势力却要它的州县：说离不开没取的那几处，不赖作者手改');

    // ———— 改来改去：只列最后一回，绕回原样的不列；直写归属的被挡下 ————
    const third2 = await court([[atlas(give(cells[30], theirs.key), give(cells[31], theirs.key))], [atlas(give(cells[30], third.key), give(cells[31], ours.key))],
      [{ name: 'applyEdit', input: { path: 'map.regions.' + cells[32].i + '.owner', value: theirs.key } }, atlas(give(cells[32], theirs.key))]]);
    const work3 = layOut(BASE, third2.draft, third2.res.atlasWrites), rows3 = groupsOf(work3).flatMap((g) => g.rows);
    check(rows3.length === 2 && rows3[0].place === cells[30].label && rows3[0].after === third.label && rows3[1].place === cells[32].label, '同一处改了两回只列最后一回，绕回原主的不列，引擎的碎痕也不列：' + J(rows3.map((r) => [r.label, r.before, r.after])));
    const land3 = planCommit(BASE, work3, () => true);
    check(land3.ok && whose(land3.next, cells[30].id)[0] === third.key && J(whose(land3.next, cells[31].id)) === J(whose(BASE, cells[31].id)) && whose(land3.next, cells[32].id)[0] === theirs.key && third2.res.finished, '落下来就是最后那个样子，挡下的直写补成了引擎命令');

    // ———— 改隶：户口钱粮随州县走 ————
    const jur = M.jurisdictions(BASE, at0), mouths = (n) => n.populationDetail.mouths;
    const seatOf = (sc, id) => M.jurisdictions(sc, M.index(sc)).cells.get(id);
    const from = jur.cells.get(cells[0].id).parent;
    const mover = from.children.map((s) => s.cell).find((c) => c && M.circuitOptions(BASE, at0, c, jur).rows.length);
    const dest = M.circuitOptions(BASE, at0, mover, jur).rows[0], to = jur.slices.get(dest.key), node = jur.cells.get(mover.id).node;
    const moved = await court([[{ name: 'editAtlas', input: { operations: [{ kind: 'jurisdiction', id: mover.id, circuitId: dest.id }] } }]]);
    const land4 = planCommit(BASE, layOut(BASE, moved.draft, moved.res.atlasWrites), () => true);
    check(land4.ok, mover.label + ' 改隶 ' + dest.label + '：落得了笔：' + J(land4.fresh || land4.reason || ''));
    const nodeOf = (sc, id) => M.jurisdictions(sc, M.index(sc)).unique(id).node;
    const a = nodeOf(land4.next, from.node.id), b = nodeOf(land4.next, to.node.id);
    check(seatOf(land4.next, mover.id).parent.node === b && mouths(a) === mouths(from.node) - mouths(node) && mouths(b) === mouths(to.node) + mouths(node) && b.fiscalDetail.actualRevenue === to.node.fiscalDetail.actualRevenue + node.fiscalDetail.actualRevenue,
      '原省道减去、新省道加上：' + J([mouths(from.node), mouths(a), mouths(to.node), mouths(b), mouths(node)]));
    check(mouths(nodeOf(some.next, from.node.id)) < mouths(from.node), '划给别家的州县，原省道的户口也跟着减');

    // ———— 重放不出来的：照叶子列，整份取舍 ————
    const lost = layOut(BASE, draft, [{ ops: [{ kind: 'cell', id: '没有这一处', values: { name: '甲' } }] }]);
    check(lost.whole && lost.maps.length === 0 && lost.entries.length === leaves, '记下的命令重放不出来：退回逐处列，标明要整份取舍');

    console.log('[smoke-workshop-newui-mapwork] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
