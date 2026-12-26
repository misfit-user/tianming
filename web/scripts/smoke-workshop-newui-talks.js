#!/usr/bin/env node
// 新界面剧本工坊 · 国师的话存得下来（web/ui/workshop/agent/{talks,desk}.js、adapter/workshop-talks.js，连同席上的翻开与收拾、外壳与开卷页的那一头）。
//   等取舍的折子、舍掉的几处、笺上没发的字、附着的资料、批了一半的计划、答了一半的请教：掩卷、关窗再翻开，照原样摆着；翻开不问模型，也不动稿子；
//   摆回来的还使得上：折子落得下，落了的撤得回，计划批得了，答的话送得到；
//   做到一半关了的：说得出没做完、给得出「接着做」；做完过一步的，那一步的改动在折子上，接着做时国师记得先前；
//   你其间改过的、落了却没存的，不硬塞回去，席上说明白，也告诉国师；
//   两个窗口各说各的，谁也不盖谁；另起了话头，旧的搁下；钥匙一处不留；图同样的只存一张，没人用了就清掉；
//   没存过的卷，只跟国师说过话的也留得住，开卷页上认得出，说不要了连话一并清掉。
// 席、国师核心、适配层、外壳都是真的，模型照本子念，本机库是假的。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, installDarkroom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick, spoken, outline, unlike } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-talks] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v), copy = (v) => JSON.parse(J(v));
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, title) => ({ id, name, title, faction: '朝廷', alive: true, loyalty: 50, wuchangOverride: Object.assign({}, WC) });
const BOOK = (id = 'sc-smoke-talks', name = '话头卷') => ({
  id, name, dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎'), person('c3', '丙', '主事')],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }]
});
const edit = (at, value) => ({ name: 'applyEdit', input: { path: at, value } });
const done = (summary) => [{ name: 'finish', input: { status: 'completed', summary } }];
const SECRET = 'my-own-key-0123456789', OTHER = 'sk-abcdefghijklmnopqrstuvwxyz0123';

(async () => {
  installFakeDom();
  const hand = installFakeIdb(), model = installFakeModel(), { asked } = model;
  installDarkroom();
  localStorage.setItem('tm_api', J({ url: 'http://model.test/v1', key: SECRET, model: 'm' }));
  const warn = console.warn;
  console.warn = (...a) => { if (!/舆图引擎没借给国师|人物字段规格没载入|目录/.test(a.join(' '))) warn(...a); };   // 假文档里装不了这几样脚本
  // 模型答过 left 回就不作声了（等着的那一回，掐断了才算完）
  const net = globalThis.fetch;
  let left = Infinity, waiting = 0;
  globalThis.fetch = (url, init) => {
    if (left-- > 0) return net(url, init);
    waiting++;
    return new Promise((_ok, no) => init.signal.addEventListener('abort', () => no(Object.assign(new Error('掐断了'), { name: 'AbortError' }))));
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-talks-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const store = await load('ui/adapter/workshop-talks.js');
    const rows = (name) => [...((hand.db('tm-guoshi-talks') || new Map()).get(name) || new Map()).values()];
    // 等库里写停当
    const still = async () => { for (let n = -1; n !== hand.wrote.length;) { n = hand.wrote.length; await tick(40); } };
    const settle = (d) => until(() => !d.st.waking && !d.st.owed, '翻开');
    const open = async (sc, shell) => { const d = await seatDock(load, model, sc, shell); await settle(d); await tick(20); return d; };
    // 掩卷：外壳叫席收拾；关窗、断电：只有那时进了库的还在，往后一个字也写不进
    const shut = async (d) => { d.dock.dispose(); await still(); d.dock.el.remove(); return copy(d.doc.scenario); };
    const flush = async () => { document.body.send('pagehide'); await still(); };
    const kill = async (d) => { await flush(); await d.dock.forget(); d.dock.el.remove(); return copy(d.doc.scenario); };
    const looks = async (d) => { spoken(d.st.log); await tick(20); return spoken(d.st.log).map((e) => outline(e)); };
    const same = (was, now, what) => { check(was.length === now.length, what + '，多了少了：' + was.length + ' / ' + now.length); was.forEach((a, i) => { const no = unlike(a, now[i]); check(!no, what + '，第 ' + (i + 1) + ' 样不一样，' + no); }); };
    const pen = (d) => (d.dock || d).el.find((e) => e.has('ag-in')), write = (d, text) => { const box = pen(d); box.value = text; box.send('input'); };
    const turn = (d) => all(d.st.log, (e) => e.has('ag-t')).pop(), items = (t) => all(t, (e) => e.has('ag-it'));
    let d = null;
    const click = (box) => { box.checked = !box.checked; box.fire('change'); box.click(); d.dock.el.send('input'); };   // 假文档里 click() 不往上传，补一声
    const land = async (d) => { button(turn(d), '落笔').click(); await until(() => !d.st.folio, '落笔'); await still(); };
    const press = async (d, b) => { const n = asked.length; b.click(); await until(() => asked.length > n, '话交到模型手里'); await d.settled(); return turn(d); };
    const cards = (d, cls) => all(d.st.log, (e) => e.has(cls));

    // ———— 等取舍的折子，笺上没发的字、附的资料 ————
    d = await open(BOOK());
    check(d.st.log.find((e) => e.has('ag-letter')) && !rows('talks').length, '头一回开：席上是问候');
    model.play([[{ think: '先看看。' }, edit('characters.1.title', '尚书右仆射'), edit('characters.2.loyalty', 80), { name: 'flagUncertain', input: { path: 'characters.1.title', reason: '旧制有别' } }, { usage: { prompt_tokens: 41000, completion_tokens: 90, total_tokens: 41090, prompt_tokens_details: { cached_tokens: 30000 } } }], done('乙升了一级。')]);
    let t = await d.say('把乙升一级');
    click(items(t).find((e) => e.textContent.includes('丙')).find((e) => e.tagName === 'INPUT'));
    write(d, '再把甲');
    const files = d.dock.el.find((e) => e.tagName === 'INPUT' && e.attrs.get('type') === 'file');
    files.files = [new File(['史料一页'], '史料.txt', { type: 'text/plain' })];
    files.fire('change');
    await until(() => (d.st.att.files[0] || {}).text, '附上了资料');
    await tick(20);
    let was = await looks(d), n = asked.length;
    await tick(760);
    await still();
    check(rows('talks').length === 1 && rows('talks')[0].state === 'folio' && rows('talks')[0].wait === 1, '不必等到关：过一会儿就记下了，停在折子上，还等着 1 处');
    let sc = await shut(d);
    d = await open(sc);
    same(was, await looks(d), '掩卷再翻开');
    check(asked.length === n && J(d.doc.scenario) === J(sc) && !d.doc.canUndo(), '翻开不问模型，也不动稿子');
    check(pen(d).value === '再把甲' && J(d.st.att.files) === J([{ name: '史料.txt', text: '史料一页' }]) && d.dock.el.find((e) => e.has('ag-chip')).textContent.includes('史料.txt'), '笺上没发的字、附的资料都在');
    check(/说到这里$/.test(d.st.log.children[d.st.log.children.length - 1].textContent), '末了一道线，写着上回说到什么时候');
    check(turn(d).textContent.includes('旧制有别'), '国师说拿不准的那一处还标着');
    check(all(turn(d), (e) => /^送去 41k token（缓存 73%），回来 90/.test(e.title)).length === 1 && d.st.usage.sent === 41000, '那一轮用了多少、一共用了多少，都还查得到');
    await land(d);
    check(d.doc.scenario.characters[1].title === '尚书右仆射' && d.doc.scenario.characters[2].loyalty === 50, '摆回来的折子落得下，舍掉的仍舍着');

    // ———— 落了的：撤得回；没随卷存下的，不作数 ————
    sc = await kill(d);
    d = await open(BOOK());
    check(/不在稿上了/.test(cards(d, 'ag-landed')[0].textContent) && cards(d, 'ag-landed')[0].find((e) => e.has('ag-back')).hidden, '话里落过、卷却没存：说明白，不给撤');
    model.play([done('知道了。')]);
    await d.say('接着说');
    check(asked[asked.length - 1].includes('没随卷存下'), '也告诉国师');
    await kill(d);
    d = await open(sc);
    const back = () => button(cards(d, 'ag-landed')[0], '撤回');
    check(back() && !back().hidden, '卷里有的，照旧撤得回');
    back().click();
    await until(() => d.doc.scenario.characters[1].title === '侍郎', '撤回');
    sc = await kill(d);
    d = await open(sc);
    check(cards(d, 'ag-landed')[0].textContent.includes('撤回了这 1 处'), '撤过的，翻出来还是撤过的');

    // ———— 做到一半关了 ————
    left = 0;
    d.dock.say('把丙升作郎中', { send: true });
    await until(() => waiting === 1, '话交出去，还没回音');
    sc = await shut(d);
    left = Infinity;
    d = await open(sc);
    check(/关上的时候还没做完/.test(turn(d).textContent) && /还没动到稿子/.test(turn(d).textContent) && button(turn(d), '重来') && !d.st.folio, '头一步没回音就关了：说没做完，没有折子');
    model.play([[edit('characters.2.title', '郎中')], done('丙升了。')]);
    n = asked.length;
    t = await press(d, button(turn(d), '接着做'));
    check(asked[n].includes('把丙升作郎中') && items(t).length === 1, '「接着做」：原来那句话带得到，做得成');
    await land(d);
    model.play([[edit('characters.0.title', '太师')]]);
    left = 1;
    d.dock.say('甲升太师，忠诚也抬一抬', { send: true });
    await until(() => waiting === 2, '做完一步，第二步没回音');
    sc = await kill(d);
    check(rows('talks')[0].state === 'run', '正做着就断了的，摘要里记着没做完');
    left = Infinity;
    d = await open(sc);
    await flush();
    check(sc.characters[0].title === '尚书' && /关上的时候还没做完/.test(turn(d).textContent) && items(turn(d)).length === 1 && button(turn(d), '只落已有的') && rows('talks')[0].state === 'folio', '断在第二步：头一步的改动在折子上，等着取舍');
    model.play([[edit('characters.0.loyalty', 66)], done('都改了。')]);
    n = asked.length;
    t = await press(d, button(turn(d), '接着做'));
    check(asked[n].includes('太师') && asked[n].includes('甲升太师，忠诚也抬一抬'), '接着做时，国师记得先前做过的那一步');
    await land(d);
    check(d.doc.scenario.characters[0].title === '太师' && d.doc.scenario.characters[0].loyalty === 66, '前后两步合在一份折子上，一起落下');

    model.play([[edit('characters.0.loyalty', 67)], [edit('characters.0.title', '半步'), { name: 'webFetch', input: { url: 'https://example.org/yi' } }], done('查过了。')]);
    d.dock.say('再抬一抬，顺带查一查', { send: true });
    await until(() => cards(d, 'web').length && d.st.draft.characters[0].title === '半步', '第二步做到一半，等着许可');
    write(d, '等着的时候又写了几个字');
    sc = await kill(d);
    d = await open(sc);
    check(d.st.draft.characters[0].loyalty === 67 && d.st.draft.characters[0].title === '太师' && items(turn(d)).length === 1, '断在一步的半当中：退到上一步做完的时候，话与稿对得齐');
    button(turn(d), '放弃').click();
    await until(() => !d.st.folio, '放弃');
    write(d, '');

    // ———— 折子等着，你又自己改过 ————
    model.play([[edit('characters.1.title', '右相'), edit('characters.2.loyalty', 90)], done('两处。')]);
    await d.say('再改两处');
    sc = await shut(d);
    sc.characters[1].title = '左相';
    d = await open(sc);
    check(/有 1 处你后来动过，没带回来/.test(turn(d).textContent) && items(turn(d)).length === 1 && items(turn(d))[0].textContent.includes('丙'), '你动过的那处听你的，别的照旧等着：' + turn(d).textContent);
    model.play([done('好。')]);
    await d.say('再看看还差什么');
    check(/草稿里，有 1 处作者后来动过/.test(asked[asked.length - 1]), '草稿少了一处，国师也知道');
    await land(d);
    check(d.doc.scenario.characters[1].title === '左相' && d.doc.scenario.characters[2].loyalty === 90, '落笔不盖掉你改的');
    model.play([[edit('characters.1.loyalty', 40)], done('降了。')]);
    await d.say('乙降一降');
    sc = await shut(d);
    sc.characters[1].loyalty = 40;
    d = await open(sc);
    check(!d.st.folio && /稿子上都已经有了/.test(turn(d).textContent), '折子上的你自己都改好了：不再摆一份空折子');

    // ———— 等批的计划、答了一半的请教 ————
    d.st.mode = 'plan';
    model.play([[{ name: 'proposePlan', input: { summary: '分三步。', steps: ['改甲的忠诚', '改乙的忠诚', '改丙的忠诚'] } }]]);
    t = await d.say('三位都改改');
    d.st.mode = 'review';
    click(all(t, (e) => e.tagName === 'INPUT')[1]);
    was = await looks(d);
    await kill(d);
    check(store && rows('talks')[0].state === 'plan', '停在等批的计划上');
    d = await open(sc);
    same(was, await looks(d), '等批的计划');
    model.play([[edit('characters.0.loyalty', 71), edit('characters.2.loyalty', 72)], [{ name: 'todoWrite', input: { todos: ['改甲的忠诚', '改丙的忠诚'].map((content) => ({ content, status: 'completed' })) } }, ...done('改了两位。')]]);
    n = asked.length;
    await press(d, button(turn(d), '照此动手'));
    check(/改甲的忠诚/.test(JSON.parse(asked[n]).pop().content) && !/改乙的忠诚/.test(JSON.parse(asked[n]).pop().content), '翻出来的计划批得了，勾掉的那步不做');
    await land(d);
    model.play([[{ name: 'askClarification', input: { questions: ['放在朝中还是外放？', '要不要有党派？'] } }]]);
    t = await d.say('添一个人');
    const cell = all(t, (e) => e.tagName === 'TEXTAREA')[0];
    cell.value = '外放';
    cell.send('input');
    sc = await shut(d);
    d = await open(sc);
    check(all(turn(d), (e) => e.tagName === 'TEXTAREA')[0].value === '外放' && d.st.asking, '答了一半的请教：答的字还在');
    model.play([done('知道了。')]);
    n = asked.length;
    await press(d, button(turn(d), '答好了'));
    check(asked[n].includes('答：外放') && asked[n].includes('添一个人'), '翻出来的请教答得了，国师记得在问什么');

    check(rows('talks')[0].landed === d.st.rows.flatMap((r) => r.res || []).reduce((n, x) => n + (x.k === 'landed' ? x.n : 0), 0) && rows('talks')[0].landed > 2, '摘要里记着落过几处');

    // ———— 差事件件办讫、单子收了，折子还等着 ————
    const jobs = (...s) => ({ name: 'todoWrite', input: { todos: [{ content: '抬高甲丙的忠诚', status: s[0], accept: [{ in: 'characters', names: ['甲', '丙'], have: { loyalty: { min: 80 } } }] }, { content: '看一眼官制', status: s[1], accept: [] }] } });
    model.play([[jobs('in_progress', 'pending'), edit('characters.0.loyalty', 81), edit('characters.2.loyalty', 82), jobs('completed', 'completed'), ...done('改了两位。')]]);
    await d.say('两件都办了');
    check(d.st.met.length === 2 && !d.st.charges.length && d.st.work.entries.length === 2, '单子收了，办讫的跟着草稿记着');
    sc = await kill(d);
    d = await open(sc);
    check(!d.st.charges.length && !/办不足/.test(turn(d).textContent), '翻出来：单子收着，都取着就没有差的');
    d.st.folio.sheet.take([1], false);
    await until(() => /办不足/.test(turn(d).textContent), '说出哪件办不足');
    check(/照这样落，1 件差事办不足「抬高甲丙的忠诚」丙忠诚/.test(turn(d).textContent), '翻出来的折子舍掉一处，照旧说得出哪件差事办不足：' + turn(d).textContent.slice(-160));
    button(turn(d), '放弃').click();
    check(!d.st.met.length, '折子放弃了，也不再记着');

    // ———— 话长了 ————
    sc = await shut(d);
    d = await open(sc);
    const more = d.st.log.children.find((e) => e.has('ag-earlier')), laid = () => d.st.log.children.filter((e) => e.has('ag-t') || e.has('ag-u')).length;
    check(!more.hidden && /^前面还有 \d+ 轮话$/.test(more.textContent) && laid() < 14 && d.st.rows.length > 20, '话长的先摆末了一截：' + laid() + ' / ' + d.st.rows.length);
    check(spoken(d.st.log).length === d.st.rows.length && more.hidden, '往前翻，一轮不少');
    const all4 = d.st.rows, aged = copy(all4.slice(0, 6));
    aged.forEach((r, i) => { r.at = Date.now() - (2 - (i >> 1)) * 864e5; });
    d.st.log.replaceChildren();
    d.dock.recall(aged);
    const days = d.st.log.children.filter((x) => x.has('ag-day')).map((x) => x.textContent);
    check(days.length === 4 && days[1] === '昨天' && days[2] === '今天' && /^今天 .*说到这里$/.test(days[3]) && d.st.log.children.findIndex((x) => x.textContent === '昨天') === 4, '隔了日子的，中间写一道日子：' + J(days));
    d.st.log.replaceChildren();
    d.dock.recall(all4);

    // ———— 两个窗口 ————
    const e = await open(sc), long = d.st.rows.length;
    model.play([done('这边好了。')]);
    await d.say('这边说一句');
    model.play([done('那边好了。')]);
    await e.say('那边说一句');
    await kill(d);
    await kill(e);
    const words = rows('parts').filter((p) => p.id.endsWith('\nwords')).map((p) => ['这边说一句', '那边说一句'].map((w) => p.text.includes(w)));
    check(rows('talks').length === 2 && J(words.sort()) === J([[false, true], [true, false]]), '两个窗口各说各的：两段都在，谁也没盖谁：' + J(words));
    for (const m of rows('talks')) check((await store.readTalk(m.id)).parts.has('r0') && (await store.readTalk(m.id)).parts.has('r' + (long + 1)), '另立的那一段，从头到尾也都在');

    // ———— 另起话头 ————
    d = await open(sc);
    write(d, '新的半句');
    button(d.dock.el, '新话').click();
    await until(() => !d.st.rows.length, '新话');
    await kill(d);
    d = await open(sc);
    check(d.st.log.find((x) => x.has('ag-letter')) && pen(d).value === '新的半句' && !d.st.conversation && rows('talks').filter((m) => m.aside).length === 1, '另起了话头，翻开的是新的那一段；笺上的字跟着走，旧的搁下还在');
    check(rows('talks').filter((m) => m.aside).every((m) => JSON.parse(rows('parts').find((p) => p.id === m.id + '\ndesk').text).pen === null), '搁下的那一段不留笺上的字');
    write(d, '');
    await kill(d);
    d = await open(sc);
    check(!d.st.rows.length && d.st.log.find((x) => x.has('ag-letter')), '另起了话头、一句没说就关了：再开还是问候，不翻出搁下的');
    await kill(d);

    // ———— 换一卷：资料、空话、来不及存的 ————
    const other = BOOK('sc-other', '另一卷'), mine = (name) => rows(name).filter((x) => x.id.startsWith('sc-other\n')), page = (name) => mine('parts').find((x) => x.id.endsWith('\n' + name));
    d = await open(other);
    write(d, '半句');
    await flush();
    check(mine('talks').length === 1, '只写了半句，也记下');
    write(d, '');
    await flush();
    check(!mine('talks').length, '抹掉了就不留');
    const attach = async (name, text) => { const box = d.dock.el.find((x) => x.tagName === 'INPUT' && x.attrs.get('type') === 'file'); box.files = [new File([text], name, { type: 'text/plain' })]; box.fire('change'); await until(() => (d.st.att.files.find((x) => x.name === name) || {}).text, '附上了资料'); await tick(20); };
    await attach('不要的.txt', '用不着');
    await flush();
    check(page('fa不要的.txt'), '附上还没发的，也记着');
    d.dock.el.find((x) => x.has('ag-chip') && x.textContent.includes('不要的')).children.find((x) => x.tagName === 'BUTTON').click();
    await attach('史料.txt', '史料一页');
    await attach('长编.txt', '长'.repeat(400001));
    model.play([done('看过了。')]);
    await d.say('照这两份看看');
    await flush();
    check(!page('fa不要的.txt') && page('fc史料.txt') && mine('parts').every((x) => x.text.length < 1e5), '卸下的不留，交出去的随话存着，太长的不存：' + mine('parts').map((x) => x.id.split('\n').pop() + ' ' + x.text.length).join('，'));
    await kill(d);
    d = await open(other);
    check(d.st.carry.length === 1 && d.st.carry[0].text === '史料一页' && d.dock.el.find((x) => x.has('big') && x.textContent.includes('长编.txt')), '翻开：国师还查得到那份资料；太长的那份，说要重新附上');
    await store.dropTalks('sc-other');
    d.dock.el.remove();
    d = await open(other);
    model.play([[edit('characters.0.loyalty', 61)], done('改了一处。')]);
    await d.say('随口一问');
    button(d.dock.el, '新话').click();
    await until(() => !d.st.rows.length, '新话');
    await still();
    check(mine('talks').length === 1 && mine('talks')[0].aside && mine('talks')[0].turns === 1, '刚说完就另起话头，来不及存的也搁下了');
    model.play([[edit('characters.0.loyalty', 62)], done('又改了一处。')]);
    await d.say('再改一处');
    await kill(d);
    // 折子还没重做出来的当口（扣住它等的那一帧），又关了
    const paint = globalThis.requestAnimationFrame, frames = [];
    globalThis.requestAnimationFrame = (fn) => frames.push(fn);
    d = await seatDock(load, model, other);
    await until(() => d.st.owed, '等着重做');
    write(d, '等着');
    await shut(d);
    const now = mine('talks').find((m) => !m.aside);
    check(now.state === 'folio' && JSON.parse(rows('parts').find((x) => x.id === now.id + '\ndraft').text).rest.length === 1, '草稿还没重做出来就又关了：库里那一份不动');
    globalThis.requestAnimationFrame = paint;
    for (const fn of frames) fn();
    d = await open(other);
    check(d.st.folio && pen(d).value === '等着', '再翻开，折子照样摆回来');
    // 说了不要的，手头还没写进去的也不写
    write(d, '还没写进去的');
    document.body.send('pagehide');
    await d.dock.forget();
    await still();
    check(!J(mine('parts')).includes('还没写进去的'), '不要了：排着队的也不写了');
    d.dock.el.remove();
    await store.dropTalks('sc-other');
    d = await open(other);
    await d.dock.forget();
    write(d, '说不要之后写的');
    await flush();
    check(!mine('talks').length, '不要了：往后写的一个字也不记');
    d.dock.el.remove();

    // ———— 库：几段话合用一张图、一卷留多少段、开卷页取哪一段 ————
    const hold = (id, at, more) => store.keepTalk(Object.assign({ v: 1, id, book: id.split('\n')[0], at, aside: false, pics: [] }, more), { parts: [['r0', '字' + id]], gone: [], pics: ((more || {}).pics || []).map((k) => [k, '图' + k]) }, 0);
    const day = 864e5, today = Date.now();
    await hold('甲卷\n1', today - 3, { pics: ['p'] });
    await hold('甲卷\n2', today - 2, { pics: ['p', 'q'] });
    await hold('己卷\n1', today - 4);
    await hold('己卷\n2', today - 1, { aside: true });
    await hold('乙卷\n1', today - 2 * day);
    await hold('丙卷\n1', today - 5);
    await hold('戊卷\n1', today - 9 * day);
    const last = await store.lastTalks(new Set(['甲卷', '己卷', '戊卷']));
    check(last.get('甲卷').id === '甲卷\n2' && !last.has('己卷'), '开卷页上说的是末了那一段；它搁下了的，就不说');
    check(!rows('talks').some((m) => m.book === '乙卷') && rows('talks').some((m) => m.book === '丙卷') && last.has('戊卷') && rows('talks').some((m) => m.book === '戊卷'), '卷早不在了的，话也清掉；刚走的先留着，卷还在的隔多久都留着');
    await store.dropTalks('甲卷', ['甲卷\n2']);
    check(J(rows('pics').filter((x) => x.id.startsWith('甲卷')).map((x) => x.id)) === J(['甲卷\np']) && (await store.readTalk('甲卷\n1')).pics.get('p') === '图p', '丢了一段：别段还用着的图留着，没人用的清掉');
    for (let i = 0; i < 122; i++) await hold('丁卷\n' + String(i).padStart(3, '0'), today + i);
    const left120 = (await store.talksOf('丁卷')).map((m) => m.id.slice(3));
    check(left120.length === 120 && left120[0] === '121' && left120[119] === '002' && !rows('parts').some((x) => x.id.startsWith('丁卷\n000')), '一卷至多留一百二十段，再多就丢最早的');
    for (const b of ['甲卷', '丙卷', '丁卷', '戊卷', '己卷']) await store.dropTalks(b);

    // ———— 钥匙、图 ————
    d = await open(sc);
    const pic = 'data:image/webp;base64,' + 'QUJD'.repeat(600);
    const send = async (text) => { d.st.att.images = [{ name: '像', url: pic, src: pic }]; model.play([done('好。')]); await d.say(text); };
    await send('我的钥匙是 ' + SECRET + '，还有一把 ' + OTHER);
    await send('同一张图再附一回');
    sc = await kill(d);
    const dump = J(['talks', 'parts', 'pics'].map(rows));
    check(dump.includes('我的钥匙是') && !dump.includes(SECRET) && !dump.includes(OTHER), '写在话里的钥匙不入库');
    check(rows('pics').length === 1 && rows('pics')[0].src === pic && !J(rows('parts')).includes('base64'), '图另放，同样的只存一张');
    d = await open(sc);
    check(all(d.st.log, (x) => x.tagName === 'IMG' && x.getAttribute('src') === pic).length === 2, '翻出来，两回附的图都在');
    model.play([done('好。')]);
    n = asked.length;
    await d.say('照图说');
    check(asked[n].includes('〔密钥〕') && !asked[n].includes(SECRET), '国师记着的也是抹去了的');
    await kill(d);
    await store.dropTalks(sc.id);
    check(!['talks', 'parts', 'pics'].some((x) => rows(x).length), '整卷不要了：一页、一张图也不剩');

    // ———— 外壳与开卷页：没存过的卷 ————
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js'), { createDock } = await load('ui/workshop/agent/dock.js');
    const book = BOOK('sc-in-game', '局中卷');
    Object.assign(globalThis, { P: { scenarios: [book] }, startGame() {} });
    const begin = () => createShell({ session: { doc: null, ui: newUiState() }, extensions: { dock: (api) => createDock(api) } });
    const agent = () => shell.session.agent, talk = async (text) => { const k = asked.length; agent().dock.say(text, { send: true }); await until(() => asked.length > k, '交到模型手里'); await until(() => !agent().run, '说完'); await tick(20); };
    const shelf = () => all(shell.el, (x) => x.has('ws-book') && x.has('small')).filter((x) => x.textContent.includes('局中卷'));
    const metas = () => [...hand.db('tm-workshop').get('meta').values()];
    // 从开卷目录里开「局中卷」
    const pick = async () => { const row = () => shell.el.find((x) => x.has('ws-lrow') && x.textContent.includes('局中卷')); await until(row, '开卷目录'); row().click(); await until(() => shell.session.doc, '开卷'); };
    let shell = begin();
    await pick();
    await shell.close();
    await still();
    check(!metas().length && !rows('talks').length, '开了又掩，什么也没说：不留');
    shell = begin();
    await pick();
    model.play([[{ name: 'submitAnswer', input: { answer: '丙最忠心。' } }]]);
    await talk('/问 谁最忠心');
    await shell.close();
    await still();
    shell = begin();
    await until(() => /说过 1 轮/.test((shelf()[0] || {}).textContent), '接着写里有它');
    check(shelf().length === 1 && !shelf()[0].textContent.includes('没存') && metas().length === 1 && metas()[0].idle, '稿子没动、只说过话的：也在「接着写」里，不说它没存');
    shelf()[0].find((x) => x.has('ws-book-main')).click();
    await until(() => shell.session.doc && agent().rows.length === 2, '接着说');
    check(!shell.session.unsaved && J(shell.session.doc.scenario) === J(book) && agent().log.textContent.includes('丙最忠心'), '翻开，话还在，稿子也没变成没存的');
    model.play([[edit('characters.0.title', '少师')], done('改了。')]);
    await talk('甲改作少师');
    await shell.close();
    await still();
    shell = begin();
    await until(() => /国师的折子等你取舍 · 1 处/.test((shelf()[0] || {}).textContent), '书架上说国师的折子等着');
    check(shelf()[0].find((x) => x.has('owe')).textContent === '国师的折子等你取舍 · 1 处', '开卷页上就看得见国师那头等着什么');
    shelf()[0].find((x) => x.has('ws-book-main')).click();
    await until(() => shell.session.doc && agent().folio, '折子摆回来');
    shell.session.doc.set(['name'], '改了名', '改名');
    write(agent(), '临走又写了半句');
    button(shell.el, '换一卷')?.click();
    if (!document.body.find((x) => x.has('ws-juan'))) { shell.el.find((x) => x.attrs.get('aria-haspopup') === 'menu' && x.has('ws-key')).click(); await tick(20); all(shell.el, (x) => x.tagName === 'BUTTON' && x.textContent.startsWith('换一卷'))[0].click(); }
    const ask = await until(() => document.body.find((x) => x.has('ws-juan')), '问存不存').then(() => document.body.find((x) => x.has('ws-juan')));
    check(/跟国师说过的话也一并丢掉/.test(ask.textContent), '没存过的卷，不存就连话也没了：先说清楚');
    button(ask, '不存').click();
    await until(() => !shell.session.doc, '换卷');
    await still();
    check(!metas().length && !['talks', 'parts', 'pics'].some((x) => rows(x).length), '说了不存：稿子、话都清掉');

    console.log('[smoke-workshop-newui-talks] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
