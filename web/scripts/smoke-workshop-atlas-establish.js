#!/usr/bin/env node
// 剧本工坊 · 建置（web/workshop-atlas/scroll-atlas-establish.js）：地界动了，账跟着动。拿三卷官方剧本的真数核。
//   分设：户口、赋税、府库照地分，两处合起来还是原来的数，省道的总数一个不差；住在那一片的人、驻在那一片的兵跟过去；
//         图上记着在哪儿的旧地名照着落，岛上的连岛划出去；能隶原来的省道，也能另立一道。
//   划地：割多少地，跟过去多少人口；划给别方的，两方的账一减一增。
//   并入：凡记着甲的都改记乙，没有一处落空；治所搬家，空了的省道（连同它的合计库）撤去。
//   分了再并回去，还是原来那卷。每一笔照路径清单撤得回、放得出，一字不差；原卷不被改动。
//   界线照地弯，不看名字：没起名先看的与起了名落下的是同一刀。
//   底下分着几处账的大块不拆；位置不在界内、割不到那么多、还有别处记着的，说清缘故；说割得出几成的，照着割就成。
//   地块编号与势力编号恰好同名的（晚唐·室韦诸部），并地不碰势力。
'use strict';
const fs = require('fs');
const path = require('path');
const M = require('../workshop-atlas/scroll-atlas-model.js'), C = require('../workshop-atlas/scroll-atlas-carve.js'), V = M.survey, S = M.shape;

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-atlas-establish] FAIL ' + msg);
  passed++;
}
const J = JSON.stringify, near = (a, b, d = 1e-6) => Math.abs(a - b) <= d * Math.max(1, Math.abs(a), Math.abs(b));
const ROOT = path.resolve(__dirname, '..', '..', 'scenarios');
const official = (head) => JSON.parse(fs.readFileSync(path.join(ROOT, fs.readdirSync(ROOT).find((f) => f.startsWith(head) && f.endsWith('（官方）.json'))), 'utf8'));
// 工作本与国师的草稿交来的卷是冻住的：哪一步就地写了原卷，当场报错
const cold = (v) => { if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return v; for (const k in v) cold(v[k]); return Object.freeze(v); };
const cell = (sc, name) => M.index(sc).byName.get(name)[0], slotOf = (sc, name) => M.jurisdictions(sc).cells.get(cell(sc, name).id);
const kids = (n) => [...(n.divisions || []), ...(n.children || [])];
const peek = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);

// 最底下一层州县的几样数：户、口、丁、赋税、府库、田亩、里甲、市镇
const FIGURES = ['population', 'populationDetail.mouths', 'populationDetail.households', 'populationDetail.ding', 'byGender.male', 'byAge.old.count', 'bySettlement.cun.mouths', 'baojia.baoCount',
  'fiscalDetail.claimedRevenue', 'fiscalDetail.actualRevenue', 'fiscalDetail.resources.money.claimedRevenue', 'fiscalDetail.resources.grain.actualRevenue',
  'publicTreasuryInit.money', 'publicTreasuryInit.grain', 'economyBase.farmland', 'economyBase.commerceVolume', 'economyBase.postRelays', 'carryingCapacity.arable', 'governanceMilitary.standingArmy'];
const add = (list) => FIGURES.map((f) => list.reduce((s, n) => s + (Number(peek(n, f)) || 0), 0));
const leaves = (n, out = []) => { const k = kids(n); if (k.length) k.forEach((x) => leaves(x, out)); else out.push(n); return out; };
const all = (sc, root) => (root ? [sc.adminHierarchy[root]] : Object.values(sc.adminHierarchy)).flatMap((r) => kids(r).flatMap((n) => leaves(n)));
const even = (a, b) => a.every((x, i) => near(x, b[i]));
// 省道写着的数，是不是下属之和
const tallied = (province, f) => near(peek(province, f), province.children.reduce((s, n) => s + (Number(peek(n, f)) || 0), 0));

// 走一笔：体检不添新病，全卷州县的总数不变，照路径清单撤得回、放得出
const deed = (sc, op) => {
  const was = J(sc), p = M.plan(sc, op), now = J(p.next), sick = (s) => M.audit(s).problems.length;
  check(J(sc) === was && now !== was, p.detail + '：原卷没被改动');
  const back = M.copyFrom(p.next, sc, p.paths);
  check(J(back) === was && J(M.copyFrom(back, p.next, p.paths)) === now, p.detail + '：照路径清单撤回、重放，一字不差');
  check(sick(p.next) === sick(sc) && even(add(all(p.next)), add(all(sc))), p.detail + '：体检不添新病，全卷州县的总数不变');
  return p;
};
// 这几处与外邻的界，两边一个点一个点都对得上的有多长
const met = (sc, names) => {
  const idx = M.index(sc), ours = names.map((n) => idx.byName.get(n)[0]), ids = new Set(ours.map((c) => c.id)), kin = new Set(ours.flatMap((c) => c.r.neighbors).filter((x) => !ids.has(x)));
  return C.borders([...ids, ...kin].map((x) => [x, S.polygons(idx.byId.get(x)[0].r)]), V.grid(idx.map)).filter((e) => ids.has(e.key) && kin.has(e.other)).reduce((s, e) => s + Math.hypot(e.a[0] - e.b[0], e.a[1] - e.b[1]), 0);
};
const refused = (sc, op) => { try { M.plan(sc, op); } catch (err) { return err.message; } return ''; };

// ———— 天启 ————
{
  const sc = cold(official('天启')), id = (n) => cell(sc, n).id, old = slotOf(sc, '顺天府').node, person = (s, n) => s.characters.find((x) => x.name === n), army = (s, n) => s.military.initialTroops.find((x) => x.name === n);

  // 分设：只给个名字，图上记着通州在哪儿
  const p = deed(sc, { kind: 'split', id: id('顺天府'), name: '通州' }), n = p.next, fresh = cell(n, '通州'), rest = cell(n, '顺天府'), a = slotOf(n, '通州'), b = slotOf(n, '顺天府');
  check(p.detail === '顺天府 · 东面三成分设「通州」' && p.brief === '东面三成立「通州」' && p.id === fresh.id, '说得清划了哪一面、几成：' + p.detail);
  const spot = sc.map.geographicReferences.find((g) => g.name === '通州' && g.logicalName === '顺天府').xy;
  check(Math.hypot(...V.seat(fresh.r).map((x, i) => x - spot[i])) < .01 && V.inside(S.polygons(fresh.r), spot) && !V.inside(S.polygons(rest.r), spot), '新治所落在图上记着的通州，也圈在新界里');
  const area = (c) => V.area(S.polygons(c.r)), share = area(fresh) / (area(fresh) + area(rest));
  check(near(area(fresh) + area(rest), area(cell(sc, '顺天府')), 2e-3) && near(a.node.population / old.population, share, .02), '人口照地分：地占 ' + share.toFixed(3) + '，人口占 ' + (a.node.population / old.population).toFixed(3));
  check(even(add([a.node, b.node]), add([old])) && a.node.population > 0, '两处合起来，户口、赋税、府库、田亩还是原来的数');
  check([[fresh, a], [rest, b]].every(([c, s]) => ['population', 'populationDetail.mouths', 'publicTreasuryInit.money'].every((f) => peek(c.r.data, f) === peek(s.node, f))), '地块里抄着的那份账与区划里的一致');
  check(['prosperity', 'minxin', 'corruption', 'fiscalDetail.compliance', 'byFaith.儒'].every((f) => peek(a.node, f) === peek(old, f) && peek(b.node, f) === peek(old, f)), '民心、繁荣这一类比率不照地分，两处一样');
  check(a.parent.node.id === b.parent.node.id && a.parent.node.children.length === slotOf(sc, '顺天府').parent.children.length + 1 && fresh.owner === rest.owner && fresh.slice.id === rest.slice.id, '新州隶原来的省道，归原主');
  check(J({ ...a.parent.node, children: 0, mappedRegions: 0 }) === J({ ...slotOf(sc, '顺天府').parent.node, children: 0, mappedRegions: 0 }), '省道自己的账一个数没动');
  check(a.node.mapAccounting.logicalRegionId === fresh.id && a.node.mapAccounting.sourceAccountId === a.node.id && fresh.r.adminBinding === a.node.id && fresh.r.data.name === '通州', '地块与州县互相认得（开局与转隶都凭这个）');
  check(a.node.description === '' && a.node.officialPosition === '' && !a.node.capital, '顺天府的描述、官名、京师的身份不照抄给通州');
  check(person(n, '朱梅').regionId === fresh.id && person(n, '刘诏').regionId === rest.id && army(n, '蓟州镇军').garrisonRegionId === fresh.id, '住在那一片的人（蓟州总兵朱梅）、驻在那一片的兵跟过去，在顺天的留下');
  check(n.map.locationAliases.filter((x) => x.text === '密云').every((x) => x.regionId === fresh.id) && n.map.locationAreas.find((x) => x.text === '北直隶').regionIds.includes(fresh.id), '旧地名「密云」归通州管，「北直隶」一片里也有它');
  const mates = fresh.r.neighbors.map((x) => M.index(n).byId.get(x)[0]);
  check(mates.length > 1 && mates.every((m) => m.r.neighbors.includes(fresh.id)) && V.around(M.index(n), fresh).rows.every((r) => !r.loose && r.line.length), '四邻两边都登记，图上也真挨着');
  check(near(met(n, ['顺天府', '通州']), met(sc, ['顺天府'])), '新界落到外邻的界上，外邻那边也添了界点：对得上的界一分不少');
  check(M.plan(sc, { kind: 'split', id: id('顺天府'), name: '通州', newId: fresh.id }).next.map.regions.length === 308 && M.placeId(M.index(sc), cell(sc, '顺天府'), '通州') === fresh.id, '编号照地与名目来：再做一遍还是它');

  // 分了再并回去
  const m = deed(n, { kind: 'merge', id: fresh.id, into: rest.id }), whole = cell(m.next, '顺天府');
  check(near(area(whole), area(cell(sc, '顺天府')), 1e-9) && J([...whole.r.neighbors].sort()) === J([...cell(sc, '顺天府').r.neighbors].sort()), '并回去：地还是那么大，四邻还是那几家');
  check(['characters', 'military', 'fiscalConfig', 'cities'].every((k) => J(m.next[k]) === J(sc[k])) && J(slotOf(m.next, '顺天府').node) === J(old), '并回去：人、兵、税目、顺天府的账一字不差');
  check(cell(m.next, '顺天府').r.aliases.includes('通州'), '通州这个名字留作别称，文里再提到还找得着');

  // 界线照地弯，不看名字：没起名先看的那一片，与起了名落下的是同一片；割过一回再割，是另一条弯法
  const at = V.frame(M.index(sc).map).point([116.4, 39.3]), look = M.plan(sc, { kind: 'split', id: id('顺天府'), name: '未名', spot: at }), real = M.plan(sc, { kind: 'split', id: id('顺天府'), name: '固安县', spot: at });
  check(J(look.piece.polys) === J(real.piece.polys) && J(look.piece.seat) === J(at) && V.inside(real.piece.polys, at) && !look.piece.known && p.piece.known, '点一处立治所：起什么名都是这条界，治所就在点的那里');
  check(near(real.piece.people, slotOf(real.next, '固安县').node.population, 1e-9) && near(real.piece.share, V.area(real.piece.polys) / area(cell(sc, '顺天府')), 1e-6), '说的几成、多少口，就是写进稿子的');
  check(/^给「新县」定的位置不在「顺天府」界内，落在「.+」。$/.test(refused(sc, { kind: 'split', id: id('顺天府'), name: '新县', spot: V.seat(cell(sc, '保定府').r) })), '点的那处不在界内，说得出落在谁家');
  // 岛、位置、割不到、分着几处账
  const isle = deed(sc, { kind: 'split', id: id('宁波府'), name: '象山县' }).next, was = S.polygons(cell(sc, '宁波府').r), one = S.polygons(cell(isle, '象山县').r);
  check(one.length === 1 && was.some((q) => near(V.area([q]), V.area(one), 1e-9)) && S.polygons(cell(isle, '宁波府').r).length === was.length - 1, '「象山县」就是图上记着的象山，在岛上：整座岛划出去，不拦腰切');
  check(/不在「顺天府」界内，落在「黄州府」/.test(refused(sc, { kind: 'split', id: id('顺天府'), name: '遵化州', at: [114.9, 29.6] })), '位置给错了，说得出落在谁家');
  // 割不成的说得出割得了几成；照着那个数再割，就成
  const NUM = '一二三四五六七八九', much = (t) => (NUM.indexOf(t[0]) + 1 + (t.endsWith('半') ? .5 : 0)) / 10;
  for (const [share, spot, at, how] of [[.9, null, '通州', '最多割得出'], [.8, [116.27, 40.32], '城北', '最多割得出'], [.05, [116.9, 40], '城东', '最少要割']]) {
    const op = { kind: 'split', id: id('顺天府'), name: spot ? '新县' : '通州', share, ...(spot && { at: spot }) }, why = refused(sc, op), hit = why.match(new RegExp('^割(.+?)，圈不进「' + op.name + '」又留得住「顺天府」的治所：' + how + '(.+)。$'));
    check(hit && hit[1] !== hit[2] && near(M.plan(sc, { ...op, share: much(hit[2]) }).piece.share, much(hit[2]), .12), at + '：' + why + '照着再割，就成');
  }
  check(/往西割不出二成，最多割得出一成半上下/.test(refused(sc, { kind: 'split', id: id('顺天府'), name: '新县', side: '西', share: .2 })), '那一面割不出这么多，说得出最多多少');
  check(/已经有「保定府」/.test(refused(sc, { kind: 'split', id: id('顺天府'), name: '保定府' })) && /底下却分着几处的账（皮岛、铁山/.test(refused(sc, { kind: 'split', id: id('皮岛'), name: '新岛' })), '重名的、底下分着几处账的，都不动');
  check(refused(sc, { kind: 'split', id: id('南康府'), name: '新县', at: [116.09, 29.44], share: .08 }) === '割一成，圈不进「新县」又留得住「南康府」的治所：换个位置、换个大小再割。', '往少往多都没有割得成的，不编一个数');
  const ready = M.jurisdictions(sc, M.index(sc)), can = (n) => M.fixed(M.index(sc), ready, id(n));
  check(can('顺天府') === '' && can('皮岛') === refused(sc, { kind: 'split', id: id('皮岛'), name: '新岛' }), '没动手先问一声：动得的不说话，动不得的说同一句缘故');

  // 划地：同一方、跨两方
  const q = deed(sc, { kind: 'annex', id: id('保定府'), into: id('真定府'), share: .25 }), heads = (s, x) => slotOf(s, x).node.population, moved = heads(sc, '保定府') - heads(q.next, '保定府');
  check(near(moved / heads(sc, '保定府'), .25, .02) && heads(q.next, '真定府') - heads(sc, '真定府') === moved && /^保定府 · 西南面二成半划归「真定府」/.test(q.detail), '划四分之一过去，跟过去四分之一的人口：' + moved);
  check(FIGURES.slice(0, 4).every((f) => !peek(slotOf(sc, '保定府').parent.node, f) || peek(slotOf(sc, '保定府').parent.node, f) === peek(slotOf(q.next, '保定府').parent.node, f)), '同在一道，省道的总数不动');
  const far = deed(sc, { kind: 'annex', id: id('锦州城'), into: id('小凌河东'), share: .3 }), lost = add(all(sc, 'player')).map((x, i) => x - add(all(far.next, 'player'))[i]);
  check(lost[0] > 0 && even(add(all(far.next, slotOf(sc, '小凌河东').rootKey)), add(all(sc, slotOf(sc, '小凌河东').rootKey)).map((x, i) => x + lost[i])), '划给别方：明朝少了 ' + lost[0] + ' 口，后金多了一样多，赋税府库也一样');
  const up = (s, x) => slotOf(s, x).parent.node.population;
  check(up(sc, '锦州城') - up(far.next, '锦州城') === lost[0] && up(far.next, '小凌河东') - up(sc, '小凌河东') === lost[0], '两边省道的总数也一减一增');
  check(/没有共界，划不过去/.test(refused(sc, { kind: 'annex', id: id('顺天府'), into: id('武昌府') })) && /先改归一方，再并/.test(refused(sc, { kind: 'merge', id: id('锦州城'), into: id('小凌河东') })), '不挨着的划不过去，不同主的并不到一处');

  // 并入：改记干净，治所搬家
  const g = deed(sc, { kind: 'merge', id: id('广平府'), into: id('顺德府') }), dead = [id('广平府'), slotOf(sc, '广平府').node.id], said = J({ ...g.next, map: { ...g.next.map, refinementNotes: 0 } });
  check(J(sc).includes(dead[0]) && dead.every((x) => !said.includes(x)) && g.next.map.regions.length === 306, '广平府并走了，全卷没有一处还记着它的编号');
  check(near(heads(g.next, '顺德府'), heads(sc, '顺德府') + heads(sc, '广平府')) && g.next.map.locationAliases.some((x) => x.text === '广平府' && x.regionId === id('顺德府')), '人口归到顺德，文里的「广平府」指到顺德');
  const seat = M.plan(sc, { kind: 'merge', id: id('顺天府'), into: id('保定府') }).next;
  check(slotOf(sc, '保定府').parent.node.capitalChildId === old.id && slotOf(seat, '保定府').parent.node.capitalChildId === slotOf(sc, '保定府').node.id && slotOf(seat, '保定府').node.capital === true, '省治所在的一处并走了，治所跟到并进的那一处');
}

// ———— 晚唐：府库账户、开支、户籍总表、省道的合计库 ————
{
  const sc = cold(official('晚唐')), books = (s) => s.publicTreasuryConfig.accounts, costs = (s) => { const f = s.fiscalConfig.fixedExpense; return [f.recurringExpenses.reduce((x, r) => x + (r.monthly.money || 0), 0), f.administrativeStaff.reduce((x, r) => x + r.count * (r.monthlyPay.money || 0), 0)]; };
  const table = (s) => s.populationConfig.initial.byRegion, sum = (t) => Object.values(t).reduce((x, r) => x + r.mouths, 0);
  const p = deed(sc, { kind: 'split', id: '陕州', name: '硖石县', circuitName: '硖石防御' }), n = p.next, slot = slotOf(n, '硖石县'), mine = books(n).find((x) => x.source && x.source.id === '硖石县'), pool = books(n).find((x) => x.name === '硖石防御诸库合计');
  check(J(books(n).slice(0, books(sc).length).map((x) => x.id)) === J(books(sc).map((x) => x.id)) && mine && J(slot.node.treasuryBinding.accountRefs) === J([mine.id]), '新县有自己的公库账户，添在末尾，旧账户的次序不乱');
  check(pool && J(pool.members) === J([mine.id]) && slot.parent.node.name === '硖石防御' && slot.parent.children.length === 1 && slot.parent.node.population.mouths === slot.node.population, '另立一道：名册、合计库、省道的户口都立起来了');
  const bills = (s) => [s.fiscalConfig.fixedExpense.recurringExpenses, s.fiscalConfig.fixedExpense.administrativeStaff], pays = (list, id) => list.filter((r) => r.regionId === id).reduce((x, r) => x + (r.count || r.monthly.money || 0), 0);
  check(bills(n).every((list, i) => J(list.slice(0, bills(sc)[i].length).map((r) => r.id)) === J(bills(sc)[i].map((r) => r.id)) && pays(list, '硖石县') > 0 && near(pays(list, '硖石县') + pays(list, '陕州'), pays(bills(sc)[i], '陕州'))), '地方开支从陕州分出一份给硖石，添在单子末尾');
  check(costs(n).every((x, i) => near(x, costs(sc)[i], 1e-6)) && sum(table(n)) === sum(table(sc)) && table(n).硖石县.mouths === slot.node.populationDetail.mouths, '官吏俸给、月支合计不变；户籍总表分出一行，合计不变');
  check(J(n.fiscalConfig.centralLocalRules.regionOverrides.硖石县) === J(sc.fiscalConfig.centralLocalRules.regionOverrides.陕州), '中央与地方的分成照原来的写法抄一份');
  const back = deed(n, { kind: 'merge', id: '硖石县', into: '陕州' });
  check(/撤去空了的「硖石防御」/.test(back.detail) && J(books(back.next)) === J(books(sc)) && sum(table(back.next)) === sum(table(sc)) && back.next.map.circuitRegistry.length === sc.map.circuitRegistry.length,
    '并回去：新立的一道连同它的合计库一起撤，账户还是原来那些');
  check(costs(back.next).every((x, i) => near(x, costs(sc)[i], 1e-6)) && back.next.fiscalConfig.fixedExpense.administrativeStaff.length === sc.fiscalConfig.fixedExpense.administrativeStaff.length, '两处同一项的开支合成一条');

  const g = deed(sc, { kind: 'merge', id: '虢州', into: '陕州' }), refs = [];
  const seek = (v) => { if (typeof v === 'string') { if (v === 'region:虢州') refs.push(v); } else if (v && typeof v === 'object') Object.values(v).forEach(seek); };
  seek(g.next);
  check(!refs.length && J(books(g.next).find((x) => x.id === books(sc).find((y) => (y.members || []).includes('region:虢州')).id).members) === J(['region:陕州']), '虢州的公库并进陕州：官员指着的账户、合计库的名单都改了过去');
  const tribe = (s) => [s.factions.some((f) => f.id === '室韦诸部'), s.characters.filter((c) => c.factionId === '室韦诸部').length], c = M.index(sc).byId.get('室韦诸部')[0], to = V.around(M.index(sc), c).rows.find((r) => r.cell.owner === c.owner && r.share > .1).cell;
  const w = M.plan(sc, { kind: 'merge', id: c.id, into: to.id }).next;
  check(tribe(sc)[1] > 0 && J(tribe(w)) === J(tribe(sc)) && !M.index(w).byId.has('室韦诸部'), '地块「室韦诸部」并走了，同编号的那一方势力与它的人都还在');
  check(/只剩「同州」一处，并走就空了，而「.+」还记在它名下/.test(refused(sc, { kind: 'merge', id: '同州', into: '河中府' })), '一道只剩一处、别处还记着这一道的，不撤，说得出是谁');
}

// ———— 工坊里手绘的小图 ————
{
  let sc = { id: 'draft', factions: [{ id: 'one', name: '南庭', color: '#983827' }, { id: 'two', name: '北庭', color: '#2f5f74' }] };
  const draw = (name, x, y, w, h, owner, more) => { sc = M.plan(sc, { kind: 'draw', id: '', name, ownerId: owner, points: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], ...more }).next; };
  draw('京城', 40, 40, 160, 120, 'one', { circuitName: '京畿' });
  draw('西陲', 200, 40, 160, 120, 'two', { circuitName: '西道' });
  sc = cold(sc);
  const p = deed(sc, { kind: 'split', id: cell(sc, '京城').id, name: '郊县', side: '南', share: .3 }), area = (s, n) => V.area(S.polygons(cell(s, n).r));
  check(near(area(p.next, '郊县') / (160 * 120), .3, .02) && V.heart(S.polygons(cell(p.next, '郊县').r))[1] > 120 && M.canDraw(p.next), '手绘图上照说的那一面、那几成分，分完还能接着绘');
  const e = deed(sc, { kind: 'split', id: cell(sc, '京城').id, name: '东郊', side: '东', share: .3 }).next, kin = (x) => cell(e, x).r.neighbors.map((y) => M.index(e).byId.get(y)[0].label).sort().join();
  check(kin('京城') === '东郊' && kin('西陲') === '东郊' && kin('东郊') === ['京城', '西陲'].sort().join(), '东面整条割走：西陲不再挨着京城，只挨着东郊');
  const q = deed(p.next, { kind: 'annex', id: cell(sc, '西陲').id, into: cell(sc, '京城').id, share: .2 });
  check(near(area(q.next, '西陲') / (160 * 120), .8, .02) && cell(q.next, '京城').owner === 'one' && area(q.next, '京城') > area(p.next, '京城'), '北庭划两成地给南庭：地归了南庭的京城');
  const m = deed(q.next, { kind: 'merge', id: cell(p.next, '郊县').id, into: cell(sc, '京城').id });
  check(near(area(m.next, '京城'), 160 * 120 * 1.2, .02) && M.index(m.next).cells.length === 2, '郊县并回京城');
}

console.log('[smoke-workshop-atlas-establish] PASS assertions=' + passed);
