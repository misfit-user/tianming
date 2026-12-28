#!/usr/bin/env node
// 新界面剧本工坊 · 国师改舆图，折子一笔一条、落笔照样重放（web/ui/workshop/agent/mapwork.js，经 commit.js 落笔、记账、撤回）。
//   把一处州县划给别家，引擎连带改好区划账目、两家辖地名单、人物驻军的所在，叶子上差出几百处；叫作者拿这些叶子取舍，
//   舍一处就图上没划、账上划了。这里真内核（脚本化的模型调 editAtlas）、真引擎、真天启卷，跑到落笔：
//   折子上一笔一条，全取与草稿一字不差；舍两处，那两处图上、账上都还归原主，体检不添毛病；
//   新立的势力接州县：舍掉几处，它的辖地名单里也没有；舍掉这个势力却要它的州县，说「离不开没取的那几处」；
//   同一处改来改去只列最后一回；作者其间手改过同一处的判冲突，已改成一样的不算；
//   直写地块归属的被内核挡下；记的账撤得回，摊开来仍是一笔一条；重放不出来的整份取舍；
//   改隶、划归时省道的户口钱粮随州县走（少了这一步，改隶必因「上级人口少于下级之和」落不了笔）；
//   分设、划地、并入各是一条，引擎随手改好的税目、驻地不另列；靠着新州县的几处（它的说明、它的隶属）跟着它一起取、一起舍。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyModules, installFakeDom } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-mapwork] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const clone = (v) => JSON.parse(J(v));

(async () => {
  installFakeDom();
  require(path.join(WEB, 'tm-authoring-extensions.js'));
  require(path.join(WEB, 'editor-authoring-agent.js'));
  require(path.join(WEB, 'editor-authoring-agent-ledger.js'));
  const M = require(path.join(WEB, 'workshop-atlas/scroll-atlas-model.js'));
  globalThis.TM.ScrollAtlasModel = M;
  globalThis.TM.AuthoringExtensions.registerAtlas(M);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-mapwork-'));
  try {
    const load = copyModules(dir, ['ui/workshop/model/align.js', 'ui/workshop/model/folio.js', 'ui/adapter/workshop-agent.js', 'ui/workshop/agent/mapwork.js', 'ui/workshop/agent/commit.js', 'ui/workshop/agent/sheet.js']);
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

    // ———— 分设、划地、并入：一笔一条；靠着新州县的几处跟着它 ————
    const say = (at, value) => ({ name: 'applyEdit', input: { path: at, value } }), born0 = 'adminHierarchy.player.divisions.18.children.0', liu = BASE.characters.findIndex((c) => c.name === '刘诏');
    const make = await court([[atlas({ kind: 'split', id: '顺天府', name: '通州', circuitName: '通蓟' }, { kind: 'cell', id: '通州', terrain: '丘陵' }, { kind: 'jurisdiction', id: '永平府', circuitName: '通蓟' },
      { kind: 'annex', id: '保定府', into: '真定府', share: .25 }, { kind: 'merge', id: '广平府', into: '顺德府' })], [say(born0 + '.description', '漕运尽头。'), say('characters.' + liu + '.title', '蓟辽总督，驻密云')]]);
    const work5 = layOut(BASE, make.draft, make.res.atlasWrites), g5 = groupsOf(work5), m5 = g5.find((g) => g.atlas), row5 = m5.rows.map((r) => [r.place, r.what, r.note || r.before + '→' + r.after, r.held].join(' '));
    check(M.jurisdictions(make.draft).cells.get(work5.maps[0].op.newId).pathKey === born0 && !work5.whole && work5.entries.length === 7, '五笔图上的、两处别的，没有多出一条：' + J(work5.entries.map((d) => d.path)));
    check(J(row5.map((s) => s.replace(/[一二三四五六七八九]成半?/, 'X'))) === J(['顺天府 分设 东面X立「通州」，隶新设的通蓟 3', '通州 地形 平原→丘陵 0', '永平府 所属省道 北直隶→通蓟 0', '保定府 划地 西南面X归「真定府」 0', '广平府 并入 「顺德府」 0']), '每条说清割了哪一面、归了谁；分设的一条后面有三处靠着它：' + J(row5));
    check(['区划账目', '税目与地方开支'].every((s) => m5.also.includes(s)) && m5.also.some((s) => /支驻军的驻地/.test(s)), '引擎随手改好的另说一句：' + m5.also.join('、'));
    const all5 = planCommit(BASE, work5, () => true), entry5 = clone(ledgerEntry(clone(BASE), all5.next, work5, all5.accepted)), undo5 = planRevert(all5.next, [entry5]);
    check(all5.ok && sameValue(all5.next, make.draft) && undo5.ok && sameValue(undo5.next, BASE), '全取与草稿一字不差；照账撤得干净');
    const shown = chaptersOf(groupsOf(reopen(all5.next, [Object.assign({ id: 'L5', fileKey: 'k', ts: 1, undone: false }, entry5)], Object.assign({ id: 'L5', fileKey: 'k', ts: 1, undone: false }, entry5)))).flatMap((c) => c.rows);
    check(J(shown.filter((r) => r.type === 'atlas').map((r) => [r.place, r.what, r.note || r.after])) === J(m5.rows.map((r) => [r.place, r.what, r.note || r.after])), '改动账里摊开，还是那五条：' + J(shown.map((r) => [r.place || r.label, r.note || r.after])));

    // 舍了分设，靠着它的三处一并舍；取回其中一处，分设也取回
    const { createSheet } = await load('ui/workshop/agent/sheet.js'), off = new Set(), every5 = (el, fn, out = []) => { for (const c of el.children || []) { if (fn(c)) out.push(c); every5(c, fn, out); } return out; };
    const sheet = createSheet({ work: work5, fx: [], off, fxOff: new Set(), doubts: () => [], verdict: null, applyLabel: '', look: () => null, onpaint() {}, oncommit() {}, ondiscard() {} });
    const line = (s) => every5(sheet.el, (x) => x.has('ag-it')).find((x) => x.textContent.includes(s)), flip = (s) => { const box = line(s).find((x) => x.tagName === 'INPUT'); box.checked = !box.checked; box.click(); };
    const left = () => work5.entries.map((d, i) => (off.has(i) ? '' : d.place || d.at.segs[0])).filter(Boolean).join();
    check(line('立「通州」').textContent.includes('后面有 3 处靠着它：舍了它，一并舍去。') && !line('归「真定府」').textContent.includes('靠着它'), '分设的那一条说明后面有几处靠着它');
    flip('立「通州」');
    check(left() === '保定府,广平府,characters', '舍了分设：地形、改隶、说明一并舍，余下的不动：' + left());
    const some5 = planCommit(BASE, work5, (_d, i) => !off.has(i)), i5 = some5.ok && M.index(some5.next);
    check(some5.ok && !i5.byName.has('通州') && !J(some5.next).includes(work5.maps[0].op.newId) && i5.byName.get('永平府')[0].slice.label === '北直隶' && !i5.byName.has('广平府'), '照这样落：没有通州，也没有一处提到它；别的几笔照落');
    flip('漕运尽头');
    check(left() === '顺天府,保定府,广平府,adminHierarchy,characters', '取回通州的说明：分设也取回，地形、改隶仍舍着：' + left());
    const some6 = planCommit(BASE, work5, (_d, i) => !off.has(i)), i6 = some6.ok && M.index(some6.next), t6 = i6 && i6.byName.get('通州')[0];
    check(some6.ok && t6.r.terrain === '平原' && t6.slice.label === '通蓟' && t6.slice.cells.length === 1 && M.jurisdictions(some6.next).cells.get(t6.id).node.description === '漕运尽头。', '照这样落：通州自成一道，地形照旧，说明在它名下');
    createSheet({ work: work5, fx: [], off: off.clear() || off.add(0), fxOff: new Set(), doubts: () => [], verdict: null, applyLabel: '', look: () => null, onpaint() {}, oncommit() {}, ondiscard() {} });
    check(left() === '保定府,广平府,characters', '上一份折子里舍掉的带过来：靠着它的一上来就舍着：' + left());

    // 作者其间手改：同一处的地形照留；那一处已被作者并走，只判这一笔落不下
    const near5 = planCommit(hand({ kind: 'cell', id: at0.byName.get('顺天府')[0].id, values: { terrain: '山地' } }), work5, () => true);
    check(near5.ok && M.index(near5.next).byName.get('顺天府')[0].r.terrain === '山地' && M.index(near5.next).byName.has('通州'), '作者改了顺天府的地形：分设照落，地形留着');
    const lost5 = planCommit(hand({ kind: 'merge', id: at0.byName.get('广平府')[0].id, into: at0.byName.get('大名府')[0].id }), work5, () => true);
    check(!lost5.ok && lost5.reason === 'conflict' && J([...new Set(lost5.conflicts.map((c) => labelOf(work5, c.hunk)))]) === J(['广平府 · 并入']), '作者已把广平府并给了大名府：只判这一笔落不下：' + J((lost5.conflicts || []).map((c) => [c.why, labelOf(work5, c.hunk)])));

    // 只改隶、不分设，也能另立一道：后一处靠着头一处
    const two = await court([[atlas({ kind: 'jurisdiction', id: '永平府', circuitName: '山海' }, { kind: 'jurisdiction', id: '延庆州', circuitName: '山海' })]]), work7 = layOut(BASE, two.draft, two.res.atlasWrites);
    check(J([...work7.leans].map(([i, on]) => [i, [...on]])) === J([[1, [0]]]) && groupsOf(work7)[0].rows.every((r) => r.before === '北直隶' && r.after === '山海'), '改隶时另立的一道：第二处靠着头一处');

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
