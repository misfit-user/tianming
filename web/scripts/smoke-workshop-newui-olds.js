#!/usr/bin/env node
// 新界面剧本工坊 · 旧话（web/ui/workshop/agent/olds.js 的那一栏，连同席上的翻过去、搁下来）：
//   席头写着有几段；单子按末一句的日子排开，说得出几轮、落过几处、停在哪一步；话里说过的字寻得着，点出那一截；
//   改名、删去就在那一行上办，库里跟着变；翻到一段：折子、取舍、办讫的差事照旧，笺上没发的字跟着人走，不问模型，也不动稿子；
//   另起话头时没落的折子跟着旧的那段存着，不必扔——机器上存不住的才问一声；国师正忙着，翻不走、也删不掉眼下这段。
// 席、国师核心、适配层都是真的，模型照本子念，本机库是假的。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, installDarkroom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-olds] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v), copy = (v) => JSON.parse(J(v));
const person = (id, name, title) => ({ id, name, title, faction: '朝廷', alive: true, loyalty: 50, wuchangOverride: { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 } });
const BOOK = () => ({ id: 'sc-smoke-olds', name: '旧话卷', dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎'), person('c3', '丙', '主事')], factions: [{ id: 'f1', name: '朝廷', leader: '甲' }] });
const edit = (at, value) => ({ name: 'applyEdit', input: { path: at, value } });
const finish = (summary, status = 'completed') => ({ name: 'finish', input: { status, summary } });

(async () => {
  installFakeDom();
  const hand = installFakeIdb(), model = installFakeModel(), { asked } = model;
  installDarkroom();
  const warn = console.warn;
  console.warn = (...a) => { if (!/舆图引擎没借给国师|人物字段规格没载入|目录/.test(a.join(' '))) warn(...a); };   // 假文档里装不了这几样脚本
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-olds-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const store = await load('ui/adapter/workshop-talks.js');
    const rows = (name) => [...((hand.db('tm-guoshi-talks') || new Map()).get(name) || new Map()).values()], metaOf = (title) => rows('talks').find((m) => m.title === title);
    const still = async () => { document.body.send('pagehide'); for (let n = -1; n !== hand.wrote.length;) { n = hand.wrote.length; await tick(40); } };
    const questions = [];
    const open = async (sc, early) => { const d = await seatDock(load, model, sc, { confirm: async (q) => { questions.push(q); return false; } }); if (early) early(d); await until(() => !d.st.waking && !d.st.owed, '翻开'); await tick(20); return d; };
    let d = await open(BOOK());
    const find = (cls) => d.dock.el.find((e) => e.has(cls)), pen = () => find('ag-in'), write = (text) => { pen().value = text; pen().send('input'); }, head = () => find('ag-ti'), status = () => find('ag-status').textContent;
    const pane = () => all(d.dock.el, (e) => e.has('ag-lg')).find((e) => e.attrs.get('aria-label') === '旧话');
    const list = () => all(pane(), (e) => e.has('ag-jiu')), names = () => list().map((x) => x.find((e) => e.tagName === 'B').textContent), row = (t) => list().find((x) => x.textContent.includes(t)), turn = (t) => row(t).find((e) => e.tagName === 'BUTTON').click();
    const look = async (n) => { if (pane().hidden) head().click(); await until(() => list().length === n, '旧话有 ' + n + ' 段：' + pane().textContent); };
    const fresh = async () => { button(d.dock.el, '新话').click(); await until(() => !d.st.rows.length, '新话'); await still(); await tick(20); };
    const seek = async (text) => { const box = find('ws-search'); box.value = text; box.fire('input'); await still(); await tick(20); };
    const marks = () => d.st.charges.map((c) => (c.state === 'done' ? '讫' : '待')).join('');   // 差事单上四件，办讫了哪几件

    // ———— 没落的折子跟着旧的那段走 ————
    check(head().hidden, '还没说过话：席头空着');
    model.play([[{ name: 'todoWrite', input: { todos: [{ content: '升乙的官', status: 'completed' }, { content: '调丙的忠诚', status: 'completed' }, { content: '添一位丁', status: 'in_progress' }, { content: '给丁派个差事', status: 'pending' }] } },
      edit('characters.1.title', '尚书右仆射'), edit('characters.2.loyalty', 80)], [{ say: '驿站裁撤是后来的事，先埋一笔伏笔。' }, finish('做了两件，丁还没添。', 'partial')]]);
    await d.say('1. 升乙的官\n2. 调丙的忠诚\n3. 添一位丁\n4. 给丁派个差事');
    check(d.st.folio && d.st.work.entries.length === 2, '两处等着取舍');
    check(marks() === '讫讫待待', '四件办讫了两件：' + marks());
    const box = all(d.st.folio.box, (e) => e.has('ag-it'))[1].find((e) => e.attrs.get('type') === 'checkbox');
    box.checked = false;
    box.click();
    d.dock.el.send('input');   // 假文档里 click() 不往上传，补一声
    const first = d.st.title, before = J(d.doc.scenario);
    write('写了一半的字');
    await fresh();
    check(!questions.length && !d.st.folio && pen().value === '写了一半的字' && /折子留在旧话里/.test(status()), '另起话头：不问扔不扔，折子留在旧话里，笺上的字还在：' + status());
    check(marks() === '待待待待', '折子没落，办讫的两件在稿子上还不算数：' + marks());
    await until(() => !head().hidden, '席头数出有几段');
    check(head().textContent === '旧话 1 段', '席头写着有几段旧话：' + head().textContent);
    const spoken = rows('talks').filter((m) => m.turns);
    check(J(spoken.map((m) => [m.title, m.aside, m.state, m.wait])) === J([[first, true, 'folio', 1]]), '搁下的那一段，记着折子还等着取舍几处：' + J(spoken));

    // ———— 再说两段：一段落了笔，一段只问 ————
    model.play([[edit('characters.0.title', '左仆射')], [finish('甲改了官衔。')]]);
    await d.say('给甲改官衔');
    button(d.dock.el, '落笔').click();
    await until(() => !d.st.folio, '落笔');
    await fresh();
    model.play([[{ name: 'submitAnswer', input: { answer: '甲是一朝的首辅。\n\n他手上三件事：\n1. 掌文书\n2. 兼管**漕运**，三年一换\n3. 会商边务' } }]]);
    await d.say('/问 甲是谁');
    await still();
    await look(3);
    check(J(names()) === J([d.st.title, '给甲改官衔', first]) && list()[0].has('on') && !list()[1].has('on'), '近的在前，眼下这一段标出来：' + J(names()));
    check(/^眼下这段 · 1 轮$/.test(list()[0].find((e) => e.tagName === 'SMALL').textContent) && /^1 轮 · 落过 1 处$/.test(list()[1].find((e) => e.tagName === 'SMALL').textContent)
      && /^1 处等你取舍 · 1 轮$/.test(list()[2].find((e) => e.tagName === 'SMALL').textContent), '几轮、落过几处、停在哪一步：' + list().map((x) => x.textContent).join('｜'));
    check(find('ag-seek').hidden, '才三段，不摆寻话的一格');
    head().click();
    check(pane().hidden, '再点一下就收起');

    // ———— 按末一句的日子排；寻话 ————
    const day = 864e5, now = Date.now();
    const put = (title, ago, words) => store.keepTalk({ v: 1, id: 'sc-smoke-olds\n0' + title, book: 'sc-smoke-olds', title, made: now, at: now, said: now - ago * day, aside: true, turns: 2, landed: 0, state: '', wait: 0, pics: [] }, { parts: [['words', J(words)]], gone: [], pics: [] }, 0);
    await put('辽西城寨', 1, '辽西城寨\n山海关到锦州一路');
    await put('陕北灾情', 400, '陕北灾情\n那几年旱蝗相继，流民渐多，官府又裁撤了沿途的驿站，驿卒没了生计\n沿途官道也失修了');
    await put('很早的一段', 401, '很早的一段');
    await look(6);
    const days = all(pane(), (e) => e.tagName === 'H4').map((e) => e.textContent), old = new Date(now - 400 * day);
    check(days[0] === '今天' && days[1] === '昨天' && days[2].startsWith(old.getFullYear() + ' 年 ') && days.length === 4, '一天一天排开，照的是末一句什么时候说的：' + J(days));
    check(!find('ag-seek').hidden, '够六段了，摆出寻话的一格');
    await seek('驿站');
    check(J(names()) === J([first, '陕北灾情']), '话里说过的也寻得着：' + J(names()));
    const quote = list()[1].find((e) => e.tagName === 'Q');
    check(quote.textContent.startsWith('…') && quote.textContent.includes('裁撤了沿途的驿站') && all(quote, (e) => e.tagName === 'MARK').map((e) => e.textContent).join() === '驿站', '摆出说到它的那一截，点出那几个字：' + quote.textContent);
    await seek('陕北 旱蝗');
    check(J(names()) === J(['陕北灾情']) && list()[0].find((e) => e.tagName === 'Q').textContent.includes('旱蝗'), '几个词，有的在名上、有的在话里，也算；摆的是话里的那一截');
    await seek('旱蝗 官道');
    check(J(names()) === J(['陕北灾情']) && list()[0].find((e) => e.tagName === 'Q').textContent.includes('旱蝗相继'), '两个词不在一句里的，摆头一处说到的');
    await seek('辽西');
    check(J(names()) === J(['辽西城寨']) && !list()[0].find((e) => e.tagName === 'Q'), '名上就有的，不必再摆那一截');
    await seek('漕运');
    check(list().length === 1 && list()[0].find((e) => e.tagName === 'Q').textContent === '兼管漕运，三年一换', '分了行的话，只摆说到它的那一行，不带排版的记号：' + list().map((x) => x.textContent).join('｜'));
    await seek('海禁');
    check(!list().length && pane().textContent.includes('没说过'), '寻不着，说一声');
    const esc = find('ws-search').send('keydown', { key: 'Escape' });
    await tick(20);
    check(esc.stopped && list().length === 6 && !pane().hidden, 'Esc 先清掉寻的字，单子还开着');

    const at = () => list().findIndex((x) => x.children[0] === document.activeElement), press = (key) => (document.activeElement || pane()).send('keydown', { key });
    find('ws-search').focus();
    press('ArrowDown'); press('ArrowDown');
    check(at() === 1, '↓ 从寻话的那一格挪进单子');
    press('ArrowUp'); press('ArrowUp');
    check(document.activeElement === find('ws-search'), '从头一段再往上，回到寻话的那一格');

    pen().focus();
    d.dock.widen();
    await until(() => list().length === 6, '钉到旁边');
    check(document.activeElement === pen() && !find('ag-seek').hidden, '满案时钉在旁边：摆着寻话的一格，键盘不去抢');
    d.dock.widen();
    await look(6);

    // ———— 改名、删去 ————
    const rename = (t, name, key = 'Enter') => { button(row(t), '改名').click(); const b = row(name === null ? t : '')?.find((e) => e.has('ws-in')) || all(pane(), (e) => e.has('ws-in'))[0]; if (name !== null) b.value = name; b.send('keydown', { key }); };
    rename('辽西城寨', '不改了', 'Escape');
    check(row('辽西城寨') && !pane().hidden, 'Esc：名照旧');
    rename('辽西城寨', '  ');
    check(row('辽西城寨'), '写空了：名照旧');
    rename('辽西城寨', '关宁一线');
    await still();
    check(row('关宁一线') && metaOf('关宁一线') && !metaOf('辽西城寨'), '改了名，库里跟着改');
    await seek('关宁');
    check(J(names()) === J(['关宁一线']), '照新名寻得着：' + J(names()));
    await seek('');
    rename(d.st.title, '问甲');
    await still();
    check(d.st.title === '问甲' && head().textContent === '问甲' && metaOf('问甲'), '改的是眼下这一段：席头跟着改');
    button(row('很早的一段'), '删去').click();
    check(row('很早的一段').textContent.includes('找不回'), '删之前说清楚');
    button(row('很早的一段'), '留着').click();
    check(row('很早的一段') && !row('很早的一段').textContent.includes('找不回') && metaOf('很早的一段'), '留着，就还在');
    button(row('很早的一段'), '删去').click();
    button(row('很早的一段').find((e) => e.tagName === 'P'), '删去').click();
    await look(5);
    check(!metaOf('很早的一段') && !rows('parts').some((p) => p.id.startsWith('sc-smoke-olds\n0很早')), '删去了，一页不留');
    button(row(first), '删去').click();
    check(row(first).textContent.includes('没落的折子'), '里头还有没落的折子，也说清楚');
    const kept = button(row(first), '留着').send('keydown', { key: 'Escape' });
    check(kept.stopped && !pane().hidden && !row(first).textContent.includes('没落的折子'), 'Esc 就是留着，单子还开着');

    // ———— 翻到旧的一段 ————
    const n = asked.length, was = copy(d.doc.scenario);
    write('随手半句');
    turn(first);
    document.body.send('pagehide');   // 正翻着，窗口就要关：不另记一段空的
    await until(() => d.st.folio, '折子摆回来');
    await still();
    check(pane().hidden && asked.length === n && J(d.doc.scenario) === J(was), '翻过去：不问模型，稿子不动');
    check(d.st.work.entries.length === 2 && d.st.rejected.size === 1 && d.st.title === first && /只落已有的 1 处/.test(d.st.folio.box.textContent), '折子与取舍照旧：' + d.st.folio.box.textContent);
    check(pen().value === '随手半句', '笺上没发的字跟着人走');
    check(marks() === '讫讫待待', '折子里办讫的两件，又算办讫：' + marks());
    check(metaOf('问甲').aside && !metaOf(first).aside && rows('talks').filter((m) => !m.aside).length === 1, '原来那段搁下，从此接着这一段记：' + J(rows('talks').map((m) => [m.title, m.turns, m.aside, m.state])));
    await look(5);
    check(J(names()) === J(['问甲', '给甲改官衔', first, '关宁一线', '陕北灾情']) && row(first).has('on'), '只翻出来看看，没再说什么：还排在原处：' + J(names()));
    head().click();
    button(d.dock.el, '只落已有的').click();
    await until(() => !d.st.folio, '落笔');
    check(d.doc.scenario.characters[1].title === '尚书右仆射' && d.doc.scenario.characters[2].loyalty === 50, '落得下，舍掉的那一处不落');
    await fresh();
    check(marks() === '讫讫待待', '落过笔的就是办讫了，另起话头也不重来：' + marks());
    model.play([[{ name: 'todoWrite', input: { todos: [{ content: '添一位丁', status: 'completed' }, { content: '给丁派个差事', status: 'pending' }] } }, { name: 'applyPush', input: { path: 'characters', value: person('c4', '丁', '给事中') } }], [finish('丁添上了。', 'partial')]]);
    const m = asked.length;
    button(find('ag-job'), '接着办').click();
    await until(() => asked.length > m, '接着办');
    await d.settled();
    check(d.st.folio && marks() === '讫讫讫待', '第三件也办讫了，等着落笔：' + marks());
    await fresh();
    check(marks() === '讫讫待待', '折子没落就另起话头：只有这一回的退回待办，先前落了的不动：' + marks());
    await look(6);
    turn(first);
    await until(() => d.st.title === first, '再翻回来');
    await still();
    check(/1 轮 · 落过 1 处$/.test((await look(6), row(first).find((e) => e.tagName === 'SMALL').textContent)), '落过的，单子上也跟着改');
    head().click();
    model.play([[finish('记得。')]]);
    await d.say('先前说到哪了');
    const heard = J(asked[asked.length - 1]);
    check(heard.includes('调丙的忠诚') && heard.includes('隔了一阵') && !heard.includes('首辅'), '接着说：国师记得这一段先前的话，知道隔了一阵；别段的话不混进来');

    // ———— 只体检过一回的，不算说过话 ————
    await fresh();
    d.dock.say('/体检', { send: true });
    await until(() => d.st.rows.length && all(d.st.log, (e) => e.has('check') && e.has('ag-card')).length, '体检');
    await still();
    await fresh();
    check(rows('talks').every((x) => x.turns), '另起话头：没说过话的那一段不搁下：' + J(rows('talks').map((x) => [x.title, x.turns])));

    // ———— 关了再开 ————
    const shut = async () => { await still(); await d.dock.forget(); d.dock.el.remove(); return copy(d.doc.scenario); };
    write('先前写的');
    d = await open(await shut(), (x) => { d = x; check(x.st.waking, '还没翻开'); write('手快又写的'); });
    await until(() => !head().hidden, '席头数出有几段');   // 摆回来以后另去数的
    check(!d.st.rows.length && head().textContent === '旧话 6 段', '关了再开：还是空着的一席，席头写着有几段：' + head().textContent);
    check(pen().value === '先前写的\n手快又写的', '翻开的当口又写了字：接在先前没发的后头：' + pen().value);
    write('');
    // 又开一个窗口：只开着看看，这边说下去不另立一段；那边也说了话，才各记各的
    await look(6);
    turn('给甲改官衔');
    await until(() => d.st.title === '给甲改官衔', '翻过去');
    await still();
    const many = rows('talks').length, other = await open(copy(d.doc.scenario));
    check(other.st.title === '给甲改官衔', '另一个窗口翻开的也是这一段：' + other.st.title);
    model.play([[finish('说完了。')]]);
    await d.say('接着往下说');
    await still();
    check(rows('talks').length === many && metaOf('给甲改官衔').turns === 2, '别的窗口只是开着，不另立：' + J(rows('talks').map((x) => [x.title, x.turns])));
    model.play([[finish('那边也说完了。')]]);
    await other.say('那边另说一句');
    await still();
    const theirs = other.st.talk.id;
    check(rows('talks').length === many + 1 && theirs !== d.st.talk.id, '两边都说了话，各记各的');
    await other.dock.forget();
    other.dock.el.remove();
    // 翻到那边说的那一段，关了再开还是它
    await look(7);
    list()[0].find((e) => e.tagName === 'BUTTON').click();
    await until(() => d.st.talk && d.st.talk.id === theirs, '翻过去');
    d = await open(await shut());
    check(d.st.talk && d.st.talk.id === theirs, '翻到哪一段，关了再开就是哪一段');
    await fresh();

    // ———— 国师忙着 ————
    const reply = globalThis.fetch;
    globalThis.fetch = (_url, init) => new Promise((_ok, no) => init.signal.addEventListener('abort', () => no(Object.assign(new Error('掐断了'), { name: 'AbortError' }))));
    d.dock.say('慢慢想', { send: true });
    await until(() => d.st.run, '国师动手');
    await look(8);
    turn('关宁一线');
    check(d.st.run && /先停下/.test(status()), '国师忙着：翻不走：' + status());
    button(row('慢慢想'), '删去').click();
    check(!row('慢慢想').textContent.includes('找不回') && d.st.run, '眼下说着的这段也删不掉');
    find('ag-go').click();
    await until(() => !d.st.run, '停下');
    globalThis.fetch = reply;

    // ———— 删掉眼下这一段；库坏了 ————
    write('还没呈的半句');
    button(row('慢慢想'), '删去').click();
    button(row('慢慢想').find((e) => e.tagName === 'P'), '删去').click();
    await look(7);
    await still();
    check(!d.st.rows.length && !d.st.title && !metaOf('慢慢想') && d.st.log.find((e) => e.has('ag-letter')), '删掉眼下这一段：席上空出来，库里不留');
    head().click();
    check(pen().value === '还没呈的半句' && !rows('parts').some((p) => p.text.includes('慢慢想')), '笺上的字还在，往后另是一段；删掉的不跟着写回去');
    write('');
    model.play([[edit('characters.0.loyalty', 66)], [finish('改了一处。')]]);
    await d.say('再改一处');
    await still();
    globalThis.indexedDB = undefined;
    button(d.dock.el, '新话').click();
    await tick(20);
    check(questions.length === 1 && d.st.folio && /没落笔的这份折子就没了/.test(questions[0].text), '机器上存不住的，才问一声；说不，折子还在：' + J(questions));
    console.log('[smoke-workshop-newui-olds] PASS ' + passed + ' 项');
    process.exit(0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
