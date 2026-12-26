#!/usr/bin/env node
// 新界面剧本工坊 · 差事单：要国师办的几件先列清，它照单逐件办，办讫一件销一件（席是真的，国师核心是真的，只有模型是照本子念的假模型）。
//   话里分了条的，一条一件：种进国师的任务表，没办完想收尾会被它自己拦下；每件在步子里起题头，办讫了销掉（照稿子核过的才盖「讫」，见 -proof.js）；
//   停在半道：没办完的随卷记着，换一席再开还在，「接着办」只交代余下的几件；
//   另说一件事：先前没办完的搁着，不塞给国师，也不拦着它收尾；
//   批了计划：留着的步子就是单子，勾去的不在里头。
// 连同纯的几样：哪些话算一张单子；国师重报的表怎么跟原来那张对上。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-charges] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, title) => ({ id, name, title, faction: '朝廷', alive: true, wuchangOverride: Object.assign({}, WC) });
const BOOK = () => ({
  id: 'sc-smoke-charges', name: '冒烟卷', dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎'), person('c3', '丙', '主事')],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }], parties: [{ id: 'p1', name: '清议党' }]
});
const todo = (...rows) => ({ name: 'todoWrite', input: { todos: rows.map(([content, status]) => ({ content, status })) } });
const DONE = 'completed', NOW = 'in_progress', WAIT = 'pending';
const title = (i, value) => ({ name: 'applyEdit', input: { path: 'characters.' + i + '.title', value } });
const finish = (summary, status = DONE) => ({ name: 'finish', input: { status, summary } });

(async () => {
  installFakeDom();
  const model = installFakeModel(), { asked } = model;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-charges-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const C = await load('ui/workshop/model/charges.js');
    const names = (list) => list.map((x) => (x.state === 'done' ? '讫' : x.state === 'now' ? '正' : '待') + C.nameOf(x));

    // ———— 哪些话算一张单子 ————
    check(J(C.readList('开局前：\n1. 补两位文臣\n2、写开场白\n   三五百字就好\n3）理党派\n别动主角')) === J(['补两位文臣', '写开场白，三五百字就好', '理党派']), '编了号的，缩进的接上一件');
    check(J(C.readList('先办：1.改年号 2.改国号')) === J(['改年号', '改国号']), '写在一行里的');
    for (const s of ['把甲升一级', '税率定在 1.5 到 2.5 之间', '· 卷名「某」\n· 主角：甲', '1. 只有一件']) check(!C.readList(s).length, '不是单子：' + s);
    check(J(C.add([], ['人物：主角身边的要人', '官制：主角一方的官制']).map(C.nameOf)) === J(['人物', '官制']), '条条写成「名目：细说」的，单子上只写名目');

    // ———— 国师重报的表，对上原来那张 ————
    let list = C.takeUp(C.add([], ['补两位文臣', '写开场白', '理党派']));
    let r = C.follow(list, [{ content: '已补两位文臣', status: DONE }, { content: '写开场白', status: NOW }]);
    check(J(names(r.list)) === J(['讫补两位文臣', '正写开场白', '待理党派']), '改了说法认得出，漏报的不丢：' + J(names(r.list)));
    check(J(r.done.map(C.nameOf)) === J(['补两位文臣']) && J(r.began.map(C.nameOf)) === J(['写开场白']), '这一报里新办讫的、新开办的');
    r = C.follow(r.list, [{ content: '补两位文臣', status: DONE }, { content: '写开场白', status: DONE }, { content: '理党派', status: DONE }, { content: '补两位武将', status: NOW }]);
    check(J(names(r.list)) === J(['讫补两位文臣', '讫写开场白', '讫理党派', '正补两位武将']), '它新添的另算一件：' + J(names(r.list)));

    // ———— 打一张单子，照单办 ————
    const seat = await seatDock(load, model, BOOK()), { doc, st, dock, say, settled } = seat;
    const strip = () => dock.el.find((e) => e.has('ag-job'));
    model.play([
      [finish('一件没办就想收尾')],
      [todo(['升甲', NOW], ['升乙', WAIT], ['升丙', WAIT]), title(0, '太傅')],
      [todo(['升甲', DONE], ['升乙', NOW], ['升丙', WAIT]), title(1, '尚书')],
      [todo(['升甲', DONE], ['升乙', DONE], ['升丙', NOW]), title(2, '侍郎')],
      [todo(['升甲', DONE], ['升乙', DONE], ['升丙', DONE]), finish('三位都升了。')]
    ]);
    let t = await say('把这几位各升一级：\n1. 升甲\n2. 升乙\n3. 升丙');
    check(asked.length === 5 && asked[1].includes('升甲') && /todos-pending|任务/.test(asked[1]), '没办完想收尾，被拦下接着办');
    const heads = all(t, (e) => e.has('job'));
    check(J(heads.map((e) => e.textContent)) === J(['升甲动笔 1', '升乙动笔 1', '升丙动笔 1']) && heads.every((e) => e.has('done')), '一件一行题头，都销了：' + J(heads.map((e) => e.textContent + '|' + e.className)));
    check(st.work.entries.length === 3 && !st.charges.length, '三处改动在折子里，单子销了');
    button(t, '放弃').click();
    // 两件交错着办，有一笔没写成：各算各底下写成的
    model.play([
      [todo(['升甲', NOW], ['升乙', WAIT]), title(0, '太傅')],
      [todo(['升甲', NOW], ['升乙', NOW]), title(1, '尚书'), title(2, '侍郎'), { name: 'removeEntity', input: { path: 'characters.无此人' } }],
      [todo(['升甲', DONE], ['升乙', DONE]), { name: 'finish', input: { status: 'partial', summary: '升了。' } }]
    ]);
    t = await say('升甲、升乙');
    check(J(all(t, (e) => e.has('job')).map((e) => e.textContent)) === J(['升甲动笔 1', '升乙动笔 2']), '各件底下动过几回笔，没写成的不算：' + J(all(t, (e) => e.has('job') || e.has('st')).map((e) => e.textContent)));
    button(t, '放弃').click();
    model.play([
      [todo(['升甲', NOW], ['升乙', WAIT], ['升丙', WAIT]), title(0, '太傅')],
      [todo(['升甲', DONE], ['升乙', NOW], ['升丙', WAIT]), title(1, '尚书')],
      [todo(['升甲', DONE], ['升乙', DONE], ['升丙', NOW]), title(2, '侍郎')],
      [todo(['升甲', DONE], ['升乙', DONE], ['升丙', DONE]), finish('三位都升了。')]
    ]);
    t = await say('把这几位各升一级');
    button(t, '落笔').click();
    await until(() => doc.scenario.characters[2].title === '侍郎', '落笔');

    // ———— 停在半道 ————
    model.play([
      [todo(['降甲', NOW], ['降乙', WAIT], ['降丙：降为主事，外放', WAIT]), title(0, '尚书')],
      [todo(['降甲', DONE], ['降乙', NOW], ['降丙：降为主事，外放', WAIT]), finish('先办了一件。', 'partial')]
    ]);
    t = await say('再把他们降回去：\n1. 降甲\n2. 降乙\n3. 降丙：降为主事，外放');
    check(J(names(st.charges)) === J(['讫降甲', '待降乙', '待降丙：降为主事，外放']) && /还有 2 件没办/.test(strip().textContent), '办了几件、还剩几件看得见：' + strip().textContent);

    // ———— 从断处接着办：只说余下的，办了一件又停 ————
    model.play([[todo(['降甲', DONE], ['降乙', DONE], ['降丙：降为主事，外放', NOW]), title(1, '侍郎'), finish('又办了一件。', 'partial')]]);
    const a = asked.length;
    button(strip(), '接着办').click();
    await until(() => asked.length > a, '接着办');
    await settled();
    const on = JSON.parse(asked[a]).pop().content;
    check(/余下的 2 件/.test(on) && on.includes('1. 降乙') && !/\d\. 降甲/.test(on), '只交代余下的几件：' + on.slice(0, 200));
    check(J(names(st.charges)) === J(['讫降甲', '讫降乙', '待降丙：降为主事，外放']), '又办讫一件：' + J(names(st.charges)));
    st.charges = C.patch(st.charges, st.charges[1].id, { state: 'wait' });   // 下面照剩两件的走

    // ———— 另说一件事：先前的搁着 ————
    model.play([[title(2, '郎中')], [finish('改了。')]]);
    const n = asked.length;
    await say('把丙改作郎中');
    check(asked.length === n + 2 && !JSON.parse(asked[n]).pop().content.includes('降乙'), '搁着的不塞给国师，也不拦着收尾');
    check(J(names(st.charges)) === J(['待降乙', '待降丙：降为主事，外放']) && /2 件待办/.test(strip().textContent), '搁着的还在单子上：' + strip().textContent);

    // ———— 照着它问的编号作答，不是在列差事 ————
    model.play([[{ name: 'askClarification', input: { questions: ['放在朝中还是外放？', '要不要有党派？'] } }]]);
    await say('添一个人');
    model.play([[finish('明白了。')]]);
    const q = asked.length;
    await say('1. 放在朝中\n2. 不要党派');
    check(asked.length === q + 1 && !C.liveOf(st.charges).length, '答的话没进单子：' + J(names(st.charges)));

    // ———— 落了笔的才算坐实 ————
    const five = C.add([], ['子', '丑', '寅']), mark = (l, i, s) => C.patch(l, l[i].id, { state: s }), sees = (l) => J(l.map((x) => x.text + (x.state === 'done' ? (x.sure ? '实' : '讫') : '待')));
    const half = mark(C.sure(mark(five, 0, 'done')), 1, 'done');
    check(sees(half) === J(['子实', '丑讫', '寅待']) && J(C.doneOf(half)) === J(['丑']), '落过笔的坐实，折子上的另算：' + sees(half));
    check(sees(C.again(half)) === J(['子实', '丑待', '寅待']), '折子扔了、搁下了：只有没落的退回待办：' + sees(C.again(half)));
    check(sees(C.redo(C.again(half), ['丑', '没这件'])) === J(['子实', '丑讫', '寅待']), '折子翻回来：里头办讫的又算办讫');
    check(sees(C.unpack(JSON.parse(J(C.pack(half))))) === J(['子实', '丑讫', '寅待']), '存一回、取一回，坐没坐实还分得清');
    const undone = C.follow(half, [{ content: '子', status: 'pending' }, { content: '丑', status: 'completed' }, { content: '寅', status: 'pending' }]).list;
    check(sees(C.again(mark(undone, 0, 'done'))) === J(['子待', '丑待', '寅待']), '国师说又没办成的，再办讫也得等落笔才坐实：' + sees(undone));

    // ———— 换一席再开这一卷，照单办 ————
    const later = await seatDock(load, model, BOOK());
    const row = later.dock.el.find((e) => e.has('ag-job'));
    check(!row.hidden && /2 件待办/.test(row.textContent), '没办完的随卷记着：' + row.textContent);
    model.play([[todo(['降乙', DONE], ['降丙：降为主事，外放', DONE]), title(1, '侍郎'), finish('都办了。')]]);
    const m = asked.length;
    button(row, '照单办').click();
    await until(() => asked.length > m, '照单办');
    await later.settled();
    const told = JSON.parse(asked[m]).pop().content;
    check(told.includes('降乙') && told.includes('外放') && !told.includes('降甲'), '交代的是单子上这几件：' + told.slice(0, 200));
    check(!later.st.charges.length && !JSON.parse(localStorage.getItem('tm.workshop.charges') || '{}')['ws:' + BOOK().id], '办完了，本机也不再记着');

    // ———— 问策：批下的步子就是单子 ————
    dock.setDoc(doc);
    st.mode = 'plan';
    model.play([[{ name: 'proposePlan', input: { summary: '分三步', steps: ['降甲为郎中', '降乙为郎中', '另立一党'] } }]]);
    t = await say('理一理这几位的官职');
    const ticks = all(t, (e) => e.tagName === 'INPUT');
    check(ticks.length === 3 && !st.charges.some((x) => !x.held), '计划等批，还不上单子');
    ticks[2].checked = false;
    model.play([[todo(['降甲为郎中', DONE], ['降乙为郎中', NOW]), title(0, '郎中')], [finish('歇一歇', 'partial')]]);
    const k = asked.length;
    button(t, '照此动手').click();
    await until(() => asked.length > k, '批了就动手');
    await settled();
    check(J(names(C.liveOf(st.charges))) === J(['讫降甲为郎中', '待降乙为郎中']), '勾去的那步不在单子里：' + J(names(st.charges)));

    console.log('[smoke-workshop-newui-charges] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
