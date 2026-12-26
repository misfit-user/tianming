#!/usr/bin/env node
// 新界面剧本工坊 · 国师席上的案头资料（web/ui/workshop/agent/shelf.js，存取在 adapter/workshop-books.js）：真的国师内核、照本子念的模型。
//   附上文件、文件夹（点选、拖进来、粘贴），收完了摆在笺上，随下一句交出去；国师翻得到，步子上说得出翻了哪一份哪一章；
//   资料跟着卷走：另起话头、掩卷再翻开都还在，别的卷看不见；卷删了，资料跟着删；
//   同名的换新，同一个文件夹重新附，里头少了的跟着撤；撤下了的国师知道；收到一半换了卷、不要了，不留尾巴；
//   存不进本机的，这一回里照样能用，说明白；国师忙着的时候附上的，随插的话递进去。
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, installFakeIdb, installDarkroom, pictureFile, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-shelf] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const BOOK = (id = 'sc-shelf') => ({ id, name: '资料卷', dynasty: '某朝', era: '某年', startYear: 1000, characters: [{ id: 'c1', name: '甲', title: '尚书', faction: '朝廷', alive: true, loyalty: 50, wuchangOverride: WC }], factions: [{ id: 'f1', name: '朝廷', leader: '甲' }] });
const done = (summary = '看过了。') => [{ name: 'finish', input: { status: 'completed', summary } }];
const LONG = '旧志总叙。' + '山川形胜，备载于篇。'.repeat(1200) + '\n第一章 城池\n' + '周回九里。'.repeat(40) + '\n第二章 兵额\n馬步軍三千二百人。\n';

(async () => {
  installFakeDom();
  const hand = installFakeIdb(), model = installFakeModel(), { asked } = model;
  installDarkroom();
  localStorage.setItem('tm_api', J({ url: 'http://model.test/v1', key: 'k', model: 'm' }));
  const warn = console.warn;
  console.warn = (...a) => { if (!/舆图引擎没借给国师|人物字段规格没载入|目录|资料没存进本机/.test(a.join(' '))) warn(...a); };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-shelf-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const kept = async (id) => { await tick(40); for (let n = -1; n !== hand.db('tm-guoshi-books').get('bodies').size;) { n = hand.db('tm-guoshi-books').get('bodies').size; await tick(40); } return [...hand.db('tm-guoshi-books').get('bodies').keys()].filter((k) => k.startsWith(id + '\n')).map((k) => k.split('\n').pop()); };   // 等写停当了再看
    let saves = 0;
    const open = async (sc) => { const d = await seatDock(load, model, sc, { keep: () => { saves++; } }); await until(() => !d.st.waking, '翻开'); await tick(20); return d; };
    const find = (d, cls) => d.dock.el.find((e) => e.has(cls)), status = (d) => find(d, 'ag-status').textContent, chips = (d) => all(d.dock.el, (e) => e.has('ag-chip')).map((e) => e.textContent), clip = (d) => find(d, 'ag-clip').textContent;
    const pane = async (d) => { const pop = find(d, 'ag-pop'); if (pop.hidden) find(d, 'ag-clip').click(); await until(() => !pop.hidden, '案头翻开'); return pop; }, shut = (d) => { if (!find(d, 'ag-pop').hidden) find(d, 'ag-clip').click(); };
    const rows = (pop) => all(pop, (e) => e.tagName === 'LI').map((e) => e.textContent);
    const heard = (n = asked.length - 1) => J(asked[n]), settled = (d) => until(() => !find(d, 'wet'), '资料收完');
    const inFolder = (at, body) => { const f = new File([body], at.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: at }); return f; };
    const folder = async (d, list) => { const box = d.dock.el.find((e) => e.tagName === 'INPUT' && e.attrs.has('webkitdirectory')); box.files = list.map(([at, body]) => inFolder(at, body)); box.fire('change'); await settled(d); };

    // ———— 附上，交出去，翻得到 ————
    let d = await open(BOOK());
    check(clip(d) === '' && !find(d, 'ag-clip').has('has') && (await pane(d)).textContent.includes('还没有资料'), '案头空着：点开说能附什么');
    await d.attach(['旧志.txt', LONG], ['名册.csv', '姓名,官\n甲,尚书\n']);
    check(find(d, 'ag-pop').hidden && document.activeElement === find(d, 'ag-in'), '挑好了文件，小页收起，光标回到笺上');
    check(J(chips(d)) === J(['旧志.txt1.2 万字×', '名册.csv10 字×']), '两份都摆在笺上：' + J(chips(d)));
    check(clip(d) === '2' && find(d, 'ag-clip').has('has') && /收下了 2 样/.test(status(d)), '钮上记着有几样，说一声收下了：' + status(d));
    check(saves > 0, '附了资料，从没存过的卷先留一份');
    model.play([[{ name: 'listAttachments', input: { name: '旧志.txt' } }, { name: 'readAttachment', input: { name: '旧志', section: '兵额' } }, { name: 'searchAttachment', input: { query: '马步军' } }], done()]);
    let t = await d.say('照旧志写兵额');
    const said = heard(asked.length - 2);
    check(said.includes('照旧志写兵额') && said.includes('【附件 · 旧志.txt（共 ') && said.includes('第二章 兵额 @') && said.includes('姓名,官'), '长的报章目，短的给全文');
    check(!said.includes('三千二百人') && heard().includes('馬步軍三千二百人'), '章里的话没塞进来，国师自己翻到了');
    const steps = all(t, (e) => e.tagName === 'LI').map((e) => e.textContent).join('\n');
    check(steps.includes('看《旧志》的目录') && steps.includes('读《旧志》· 第二章 兵额') && steps.includes('在案头资料里找「马步军」（1 处）'), '步子上写着翻了哪一份、哪一章：' + steps);
    const slip = all(d.st.log, (e) => e.has('ag-uatt')).map((e) => e.textContent).join();
    check(slip.includes('旧志.txt') && slip.includes('名册.csv') && !chips(d).length && clip(d) === '2', '交出去了：笺上空了，案头还在；说过的话底下写着附了哪几份：' + slip);
    model.play([done()]);
    await d.say('再看看');
    check(heard().split('【附件 · 旧志.txt').length === 2 && !heard().includes('【案头资料】'), '说过一回的不再说');

    // ———— 另起话头、掩卷再开、别的卷 ————
    button(d.dock.el, '新话').click();
    await until(() => !d.st.rows.length, '新话');
    model.play([done()]);
    await d.say('另说一件事');
    check(/【案头资料】旧志\.txt（共 \d+ 字，2 个章目）、名册\.csv/.test(heard()) && !heard().includes('姓名,官'), '另起话头：资料还在，只报名目');
    d.dock.dispose();
    d.dock.el.remove();
    const other = await open(BOOK('sc-else'));
    check(!other.st.books.length && clip(other) === '', '别的卷看不见它');
    other.dock.dispose();
    other.dock.el.remove();
    const quick = indexedDB.open;
    indexedDB.open = (name) => { if (name !== 'tm-guoshi-books') return quick.call(indexedDB, name); const late = {}; setTimeout(() => { const r = quick.call(indexedDB, name); r.onupgradeneeded = () => { late.result = r.result; late.onupgradeneeded?.(); }; r.onsuccess = () => { late.result = r.result; late.onsuccess?.(); }; }, 80); return late; };
    d = await seatDock(load, model, BOOK(), { keep() {} });
    button(d.dock.el, '新话').click();
    model.play([done()]);
    await d.say('一翻开就问');
    indexedDB.open = quick;
    check(clip(d) === '2' && !chips(d).length && heard().includes('【案头资料】旧志.txt'), '再翻开，案头还是那两样；一翻开就问，也等得到它');
    model.play([[{ name: 'readAttachment', input: { name: '旧志', section: '兵额' } }], done()]);
    await d.say('兵额再核一遍');
    check(heard().includes('馬步軍三千二百人'), '正文从本机取得回来');

    // ———— 文件夹 ————
    await folder(d, [['旧史/卷十.txt', '卷十\n末一卷。'], ['旧史/卷二.txt', '卷二\n说甲。'], ['旧史/卷二五九.txt', '卷二五九\n说乙。'], ['旧史/.DS_Store', 'x'], ['旧史/图.png', Buffer.from([137, 80, 78, 71, 0, 1, 2, 3, 200, 201, 202, 203])]]);
    check(J(d.st.books.filter((b) => b.dir).map((b) => b.name)) === J(['旧史/卷二.txt', '旧史/卷十.txt', '旧史/卷二五九.txt']), '一个文件夹收进来，照卷次排：' + J(d.st.books.map((b) => b.name)));
    check(clip(d) === '3' && chips(d).length === 1 && chips(d)[0].startsWith('旧史3 份') && /「图\.png」没附上：不是文字/.test(status(d)), '一个文件夹算一样；里头读不了的说一声：' + status(d));
    let pop = await pane(d);
    check(J(rows(pop).map((s) => s.slice(0, 3))) === J(['文旧志', '表名册', '函旧史']) && rows(pop)[2].includes('随下一句交3 份，共 21 字 · 3 个章目'), '小页上一样一行，书脊上写着是什么：' + J(rows(pop)));
    shut(d);
    find(d, 'ag-ring').click();
    await until(() => !pop.hidden, '翻开会话上下文');
    check(pop.textContent.includes('案头资料 · 3 样'), '会话上下文里报的数，与钮上的一样');
    pop.scrollTop = 300;
    button(pop, '翻看、撤下').click();
    check(rows(pop).length === 3 && pop.scrollTop === 0, '从那里点过来，案头资料从头看起');
    shut(d);
    await folder(d, [['旧史/卷二.txt', '卷二\n改过了。']]);
    check(J(d.st.books.filter((b) => b.dir).map((b) => b.name)) === J(['旧史/卷二.txt']) && J((await kept('sc-shelf')).filter((n) => n.startsWith('旧史'))) === J(['旧史/卷二.txt']) && (await (await d.st.books.find((b) => b.dir).body()).text()).includes('改过了'), '重新附：换新的，里头没有了的跟着撤');
    model.play([done()]);
    await d.say('看看旧史');
    check(heard().includes('【附件 · 文件夹「旧史」（1 份'), '文件夹随话报上去');

    // ———— 同名换新、撤下 ————
    await d.attach(['名册.csv', '姓名,官\n乙,侍郎\n']);
    model.play([done()]);
    await d.say('名册改过了');
    check(clip(d) === '3' && heard().includes('乙,侍郎'), '同名的换新，还是三样，新的随话交出去');
    await d.attach(['名册.csv', '姓名,官\n丙,主事\n']);
    all(d.dock.el, (e) => e.has('ag-chip'))[0].children.find((e) => e.tagName === 'BUTTON').click();
    check(d.st.notes.join().includes('案头撤下了「名册.csv」') && clip(d) === '2', '国师见过的那份换了新、又不要了：告诉它查不到了');
    pop = await pane(d);
    all(pop, (e) => e.tagName === 'LI').find((e) => e.textContent.includes('旧志')).children.find((e) => e.tagName === 'BUTTON').click();
    check(rows(pop).length === 1 && !pop.hidden && /撤下了「旧志\.txt」/.test(status(d)), '撤下：小页上当场少一行');
    shut(d);
    model.play([[{ name: 'readAttachment', input: { name: '旧志.txt' } }], done()]);
    await d.say('旧志怎么说');
    check(J(asked[asked.length - 2]).includes('案头撤下了「旧志.txt」') && heard().includes('案头没有「旧志.txt」') && !(await kept('sc-shelf')).includes('旧志.txt'), '国师知道撤了，也翻不到了');

    // ———— 拖进来、粘贴 ————
    const leaf = (name, body) => ({ name, isFile: true, isDirectory: false, file: (ok) => ok(new File([body], name)) });
    const nest = (name, kids) => ({ name, isFile: false, isDirectory: true, createReader: () => { let left = [...kids]; return { readEntries: (ok) => ok(left.splice(0, 1)) }; } });
    const root = nest('方志', [leaf('序.txt', '序言。'), nest('卷上', [leaf('一.txt', '第一篇。')]), leaf('Thumbs.db', 'x')]);
    d.dock.el.fire('drop', { dataTransfer: { types: ['Files'], files: [new File([], '方志')], items: [{ kind: 'file', webkitGetAsEntry: () => root }] } });
    await until(() => d.st.books.some((b) => b.dir === '方志'), '拖进来的收下了');
    await settled(d);
    check(J(d.st.books.filter((b) => b.dir === '方志').map((b) => b.name).sort()) === J(['方志/卷上/一.txt', '方志/序.txt']), '拖一个文件夹进来，里头一层层都收，杂碎不要');
    const paste = (files, text = '') => { let held = false; find(d, 'ag-in').fire('paste', { clipboardData: { files, getData: () => text }, preventDefault() { held = true; } }); return held; };
    check(paste([new File(['一张条子'], '条子.md')]) && !paste([new File(['x'], 'x.txt')], '连字带文件'), '粘贴复制来的文件；带着字的照常粘字');
    await settled(d);
    await until(() => d.st.books.some((b) => b.name === '条子.md'), '粘贴的收下了');
    d.dock.el.fire('drop', { dataTransfer: { types: ['Files'], files: [Object.assign(pictureFile(20, 10), { name: '截图.png' })], items: [] } });
    await until(() => d.st.att.images.length === 1 && !d.st.att.images[0].loading, '图附上了');
    check(!d.st.books.some((b) => /png/.test(b.name)) && all(d.dock.el, (e) => e.has('img') && e.has('ag-chip')).length === 1, '图片随这一句，不上案头');

    // ———— 不附了、收不了、收到一半 ————
    const last = all(d.dock.el, (e) => e.has('ag-chip')).find((e) => e.textContent.includes('条子'));
    last.children.find((e) => e.tagName === 'BUTTON').click();
    await tick(20);
    check(!d.st.books.some((b) => b.name === '条子.md') && !(await kept('sc-shelf')).includes('条子.md') && !d.st.notes.length, '还没交出去就不要了的，不必告诉国师');
    await d.attach(['扫描.pdf', '%PDF-1.4']);
    check(/「扫描\.pdf」没附上：国师读不了 \.pdf，另存成 Word/.test(status(d)) && !d.st.books.some((b) => /pdf/.test(b.name)), '收不了的说得出怎么办：' + status(d));
    const slow = (name) => { const f = new File(['慢'.repeat(9)], name); f.slice = () => ({ arrayBuffer: () => new Promise((ok) => setTimeout(() => ok(new ArrayBuffer(0)), 60)) }); return f; };
    const box = d.dock.el.find((e) => e.tagName === 'INPUT' && e.attrs.get('type') === 'file');
    box.files = [slow('慢的.txt')];
    box.fire('change');
    await tick(5);
    find(d, 'ag-in').value = '先呈一句';
    const n = asked.length;
    find(d, 'ag-in').send('keydown', { key: 'Enter' });
    check(asked.length === n && /资料还在收/.test(status(d)), '还没收完，不让呈');
    const wet = find(d, 'wet');
    check(/^慢的\.txt收着/.test(wet.textContent), '正收着的，写着收到哪儿了：' + wet.textContent);
    wet.children.find((e) => e.tagName === 'BUTTON').click();
    await tick(200);
    check(!d.st.books.some((b) => b.name === '慢的.txt') && !(await kept('sc-shelf')).includes('慢的.txt'), '收到一半不要了，不留尾巴');
    find(d, 'ag-in').value = '';
    const crowd = Array.from({ length: 50 }, (_, i) => (i < 45 ? inFolder('大部头/卷' + i + '.txt', '第' + i + '卷。') : slow('卷' + i + '.txt')));
    crowd.slice(45).forEach((f) => Object.defineProperty(f, 'webkitRelativePath', { value: '大部头/' + f.name }));
    const into = d.dock.el.find((e) => e.tagName === 'INPUT' && e.attrs.has('webkitdirectory'));
    into.files = crowd;
    into.fire('change');
    await until(() => d.st.books.some((b) => b.dir === '大部头'), '头一批收下了');
    check(/^大部头收着 4\d\/50/.test(find(d, 'wet').textContent), '大部头一批批收，写着到第几份：' + find(d, 'wet').textContent);
    find(d, 'wet').children.find((e) => e.tagName === 'BUTTON').click();
    await until(() => !d.st.books.some((b) => b.dir === '大部头'), '收了一半不要了，已经收下的也撤');
    check(!(await kept('sc-shelf')).some((n) => n.startsWith('大部头')), '库里也不留');

    // ———— 国师忙着的时候附上的 ————
    model.play([[{ hold: 400 }, { name: 'getField', input: { path: 'name' } }], done()]);
    const from = asked.length;
    d.dock.say('慢慢来', { send: true });
    await until(() => asked.length > from, '去问模型');
    await d.attach(['急件.txt', '边报：某城告急。']);
    find(d, 'ag-in').value = '先看这份急件';
    find(d, 'ag-in').send('keydown', { key: 'Enter' });
    await d.settled();
    check(heard().includes('先看这份急件') && heard().includes('边报：某城告急') && !chips(d).some((s) => s.includes('急件')), '插的话带着新附的资料，国师听得到');
    model.play([done()]);
    await d.say('接着说');
    check(heard().split('【附件 · 急件.txt').length === 2 && !/【案头资料】[^（]*急件/.test(heard()), '递过一回，不再说第二遍');

    // ———— 存不进本机的 ————
    hand.spoil = (table) => table === 'bodies';
    await d.attach(['存不下.txt', '只用这一回。']);
    hand.spoil = null;
    pop = await pane(d);
    check(rows(pop).some((s) => s.includes('存不下.txt') && s.includes('没存进本机，只用这一回')), '存不进本机的，说明白');
    shut(d);
    model.play([[{ name: 'readAttachment', input: { name: '存不下.txt' } }], done()]);
    await d.say('读那一份');
    check(heard().split('只用这一回。').length > 2, '这一回里照样翻得到');

    // ———— 收着的工夫换了卷；卷删了 ————
    box.files = [new File([LONG], '迟到.txt')];
    box.fire('change');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    d.session.book = 'sc-third';
    d.dock.setDoc(createDoc(BOOK('sc-third')));
    await tick(120);
    check(!d.st.books.length && !chips(d).length && !(await kept('sc-shelf')).includes('迟到.txt'), '收着的工夫换了卷：作罢');
    const paper = [new File(['半路。'], '半路.txt')];
    hand.spoil = () => { hand.spoil = null; d.session.book = 'sc-fourth'; d.dock.setDoc(createDoc(BOOK('sc-fourth'))); return false; };   // 正往库里写的当口换了卷
    box.files = paper;
    box.fire('change');
    await tick(120);
    check(!d.st.books.length && !hand.spoil, '写库的工夫换了卷，不摆到别的卷上');
    const store = await load('ui/adapter/workshop-books.js');
    await store.sweepBooks(new Set());
    check((await kept('sc-shelf')).length > 0, '卷不在、资料还新的，先留着');
    const age = Date.now;
    Date.now = () => age() + 2 * 864e5;
    await store.sweepBooks(new Set(['sc-shelf']));
    check((await kept('sc-shelf')).length > 0, '卷还在的不清');
    await store.sweepBooks(new Set(['sc-else']));
    Date.now = age;
    check(!(await kept('sc-shelf')).length, '卷没了、隔了一天的，清掉');
    d.session.book = 'wsp-one';
    d.dock.setDoc(createDoc(BOOK('wsp-one')));
    await d.attach(['随卷.txt', '跟着这一卷。']);
    const src = await load('ui/adapter/workshop.js'), draft = src.DRAFT + 'wsp-one';
    for (const id of ['wsp-one', draft]) await src.saveProject({ id, scenario: BOOK('wsp-one') });
    await src.deleteProject(draft);
    check((await kept('wsp-one')).length === 1, '弃了暂存，存好的卷还在：资料不动');
    await src.deleteProject('wsp-one');
    check(!(await kept('wsp-one')).length, '卷删了，它的资料跟着删');
    d.dock.dispose();

    console.log('[smoke-workshop-newui-shelf] PASS ' + passed + ' 项');
  } finally {
    console.warn = warn;
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => { console.error(err && err.stack || err); process.exit(1); });
