#!/usr/bin/env node
// 新界面剧本工坊 · 国师的改动折子，真跑：
//   怎么摆：同一样东西一致改了好几人的并成一捆、另有别的改动的不拆散；连名带号改的一处只算一处，一同取舍；
//   职位在官署名下、州县在上一级名下；整条添的是一张小传，编号不摊给人看；
//   怎么勾：舍一枚，一捆与全折子的勾都跟着变，落笔的数对得上；
//   定了之后：落笔收成短笺，撤回、重做、照账连带撤，短笺与改动账说的都是同一件事；作者手改过的不受牵连；
//   接着改：上一份折子里舍掉的，下一份里仍旧舍着；
//   接着做什么：新添的人没核过史实的劝核。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-folio] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, more) => Object.assign({ id, name, title: '郎中', faction: '朝廷', alive: true, loyalty: 60, age: 40, wuchangOverride: Object.assign({}, WC) }, more);
const OPENING = '秋风过殿，百官屏息。新君初立，年方十七，四方未定；内有权臣把持票拟，外有强邻整军窥边。太仓见底，边饷却一日不可缺。旧臣多在籍闲住，召与不召，都要你拿主意。';
const BOOK = () => ({
  id: 'sc-smoke-folio', name: '冒烟卷', dynasty: '某朝', era: '某年', startYear: 1000, opening: OPENING,
  characters: ['甲', '乙', '丙', '丁', '戊', '己'].map((n, i) => person('c' + (i + 1), n, { loyalty: 40 + i })),
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }],
  officeTree: [{ name: '吏部', positions: [{ name: '尚书', holder: '甲' }], subs: [] }],
  military: { initialTroops: [{ id: 't1', name: '中军', faction: '朝廷', commander: '甲', commanderId: 'c1', soldiers: 3000, morale: 60 }] },
  adminHierarchy: { player: { divisions: [{ id: 'd1', name: '河东', level: 'province', children: [{ id: 'd2', name: '晋阳', level: 'prefecture', population: 1000 }] }] } }
});

(async () => {
  installFakeDom();
  const model = installFakeModel();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-folio-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const { layOut, groupsOf, spotsOf, touchedBy } = await load('ui/workshop/agent/mapwork.js');
    const { chaptersOf } = await load('ui/workshop/model/bundles.js');
    const { createSheet } = await load('ui/workshop/agent/sheet.js');
    const { nextAsks } = await load('ui/workshop/model/asks.js');
    const { ledger } = await load('ui/adapter/workshop-agent.js');

    // ———— 怎么摆 ————
    const base = BOOK(), draft = BOOK();
    for (let i = 0; i < 5; i++) draft.characters[i].loyalty = 15;
    draft.characters[4].title = '侍郎';                       // 戊另有一处：不进捆，两处摆在他名下
    draft.characters.splice(5, 1);                            // 删己
    draft.characters.push(person('c9', '庚', { officialTitle: '翰林院修撰', bio: '江左人，少孤贫，读书不辍；某年登第，累官至修撰。', intelligence: 78 }));
    draft.officeTree[0].positions[0].holder = '乙';
    Object.assign(draft.military.initialTroops[0], { commander: '乙', commanderId: 'c2' });
    draft.adminHierarchy.player.divisions[0].children[0].population = 1500;
    const work = layOut(base, draft, []), chapters = chaptersOf(groupsOf(work)), of = (id) => chapters.find((c) => c.id === id).units;
    check(J(chapters.map((c) => c.id)) === J(['peopleLineages', 'courtInstitutions', 'adminMap', 'militaryFrontier']), '分章照章轨的次序：' + J(chapters.map((c) => c.id)));
    const [gone, pack, own, fresh] = of('peopleLineages');
    check(of('peopleLineages').length === 4 && gone.g.status === 'removed' && gone.g.name === '己' && fresh.g.status === 'added' && fresh.g.name === '庚', '删去的在前，新添的在后');
    check(pack.kind === 'bundle' && pack.how === 'to' && pack.after === 15 && J(pack.rows.map((x) => x.g.name)) === J(['甲', '乙', '丙', '丁']), '四人同改忠诚并成一捆');
    check(own.kind === 'group' && own.g.name === '戊' && J(own.rows.map((x) => x.row.label).sort()) === J(['头衔', '忠诚'].sort()), '戊另改了头衔：两处都摆在他名下：' + J(own.rows.map((x) => x.row.label)));
    const seat = of('courtInstitutions')[0].g, place = of('adminMap')[0].g, troop = of('militaryFrontier')[0];
    check(seat.name === '尚书' && seat.of === '吏部' && place.name === '晋阳' && place.of === '河东', '职位在官署名下，州县在上一级名下：' + J([seat.name, seat.of, place.name, place.of]));
    check(troop.kind === 'single' && troop.g.name === '中军' && troop.rows[0].row.after === '乙' && troop.rows[0].row.idxs.length === 2 && spotsOf(work) === work.entries.length - 1, '统帅连名带号改的，是一处');

    // ———— 怎么勾 ————
    const off = new Set();
    const sheet = createSheet({ work, fx: [], off, fxOff: new Set(), doubts: () => [], verdict: null, applyLabel: '', look: () => null, onpaint() {}, oncommit() {}, ondiscard() {} });
    const items = all(sheet.el, (e) => e.has('ag-it')), boxIn = (e) => e.find((x) => x.tagName === 'INPUT'), go = () => all(sheet.acts, (e) => e.tagName === 'BUTTON')[0].textContent;
    const click = (box) => { box.checked = !box.checked; box.click(); };
    const total = spotsOf(work), whole = boxIn(sheet.el);
    check(go() === '落笔 ' + total + ' 处' && whole.checked && !whole.indeterminate, '起先全取：' + go());
    const bundle = items.find((e) => e.has('bundle')), chip = all(bundle, (e) => e.has('ag-pl')).find((e) => e.textContent.startsWith('乙'));
    click(boxIn(chip));
    check(off.size === 1 && boxIn(bundle).indeterminate && whole.indeterminate && go() === '落笔 ' + (total - 1) + ' 处', '舍掉一枚，一捆与全折子的勾半取，数少一：' + go());
    click(boxIn(items.find((e) => e.has('single') && e.textContent.includes('中军'))));
    check(off.size === 3 && go() === '落笔 ' + (total - 2) + ' 处', '舍掉统帅，名与号一同舍，只算一处');
    const faint = () => items.filter((e) => e.has('off')).map((e) => e.textContent.replace(/看$/, ''));
    check(faint().length === 1 && faint()[0].includes('中军'), '全舍了的那一条淡下去，只舍了一枚的那一捆不淡：' + J(faint()));
    const kept = touchedBy(work, (_d, i) => !off.has(i)).map((x) => x.op + x.name);
    check(J(kept) === J(['rm己', 'chg甲', 'chg丙', 'chg丁', 'chg戊', 'add庚', 'chg尚书', 'chg晋阳']), '动了谁，照折子上的先后：' + J(kept));
    const card = items.find((e) => e.has('entry') && e.has('added')).textContent;
    check(/翰林院修撰/.test(card) && /40 岁/.test(card) && card.includes('智谋78') && /少孤贫/.test(card) && !card.includes('c9'), '新添的是一张小传，编号不摊给人看：' + card);

    // ———— 接着做什么 ————
    const landed = [{ op: 'add', segs: ['characters', 5] }];
    check(nextAsks(draft, landed).some((a) => a.id === 'verify' && a.text.includes('庚')) && !nextAsks(draft, landed, { checked: true }).some((a) => a.id === 'verify') && !nextAsks(draft, landed, { historical: false }).some((a) => a.id === 'verify'),
      '新添的人没核过史实的劝核；核过的、虚构的卷不劝');

    // ———— 落笔、撤回、重做、照账撤 ————
    const went = [], asks = [];
    const { dock, doc, st, say } = await seatDock(load, model, BOOK(), { navigate: (to) => went.push(to), confirm: async (x) => { asks.push(x); return true; } });
    const note = () => all(st.log, (e) => e.has('ag-landed')).map((e) => (e.has('undone') ? '撤' : '落') + e.find((x) => x.tagName === 'B').textContent.replace(/\D/g, ''));
    const book = async () => { await tick(20); return (await ledger.list('ws:' + doc.scenario.id, '冒烟卷')).mine.map((e) => (e.undone ? '撤' : '落') + e.total).reverse(); };
    const same = async (want, what) => { const a = note(), b = await book(); check(J(a) === J(want) && J(b) === J(want), what + '：短笺 ' + J(a) + '，改动账 ' + J(b)); };
    const c = (i) => doc.scenario.characters[i], status = () => dock.el.find((e) => e.has('ag-status')).textContent;
    model.play([[{ name: 'multiEdit', input: { edits: [{ path: 'characters.1.title', value: '尚书' }, { path: 'characters.2.loyalty', value: 90 }] } }], [{ name: 'finish', input: { status: 'completed', summary: '改好了。' } }]]);
    let t = await say('改两位');
    const drop = all(t, (e) => e.has('ag-it')).find((e) => e.textContent.includes('丙'));
    click(boxIn(drop));
    // 没落就接着说：国师在同一份草稿上再改一处，先前舍掉的那处还舍着
    model.play([[{ name: 'applyEdit', input: { path: 'characters.0.title', value: '太师' } }], [{ name: 'finish', input: { status: 'completed', summary: '又改了一处。' } }]]);
    t = await say('再把甲升一级');
    check(st.work.entries.length === 3 && st.rejected.size === 1 && button(t, '落笔').textContent === '落笔 2 处', '接着改：上一份里舍掉的仍旧舍着：' + button(t, '落笔').textContent);
    check(all(t, (e) => e.has('ag-it') && e.has('off')).length === 1, '重画的折子上，舍着的那一条一上来就是淡的');
    button(t, '落笔').click();
    await until(() => c(1).title === '尚书', '落笔');
    check(c(0).title === '太师' && c(2).loyalty === 42, '取了的落下，舍掉的没动');
    check(went.length === 1 && went[0].sel && went[0].sel[1] === 0, '主案翻到折子上头一处：' + J(went));
    await same(['落2'], '落了笔');
    doc.undo();
    await same(['撤2'], 'Ctrl+Z 撤的');
    button(st.log, '落回去').click();
    check(c(1).title === '尚书', '短笺上落得回去');
    await same(['落2'], '落回去');

    doc.set(['characters', 3, 'title'], '御史', '手改丁的头衔');
    button(st.log, '撤回').click();
    await until(() => c(1).title === '郎中', '照账撤');
    check(asks.length === 1 && c(0).title === '郎中' && c(3).title === '御史', '后面又手改过别处：照账撤，手改的不受牵连');
    await same(['撤2'], '照账撤的');
    doc.undo();
    await same(['落2'], '撤销那一回撤回');
    doc.set(['characters', 1, 'title'], '阁老', '手改乙的头衔');
    button(st.log, '撤回').click();
    await tick(40);
    check(c(1).title === '阁老' && c(0).title === '太师' && /撤不回.*「乙」.*手改过/.test(status()), '那一处后来又手改过：一处不撤，说是哪一处：' + status());
    await same(['落2'], '没撤成的');

    console.log('[smoke-workshop-newui-folio] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
