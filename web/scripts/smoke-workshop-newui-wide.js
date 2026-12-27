#!/usr/bin/env node
// 新界面剧本工坊 · 满案（web/ui/workshop/agent/wide.js，连同席上的几处）：手札铺到书案当中，旧话、差事单、案头的书摆在两旁。
//   铺开、收回：「展」「收」、Alt+Enter、Esc、办事的单子都行；键盘原在哪一格还在哪一格，眼前读到哪一行还在原处；
//   摊开折子、翻开书，手札先让到右手，收了再铺回来；自己要去看哪一处，就收回右手，国师落了笔主案自己翻动的不算；
//   钉着的旧话随说随变，不打扰正改着的名；钉着的差事单总摊着，先前留下的不随话交出去，写过、改过的才交；换卷、掩卷都收回。
// 工作台、席、国师核心都是真的，模型照本子念，本机库是假的；版面照「一行多少字」排个大概。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, inFolder, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-wide] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const person = (id, name, title) => ({ id, name, title, faction: '朝廷', alive: true, loyalty: 50, wuchangOverride: { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 } });
const BOOK = (id = 'sc-smoke-wide') => ({ id, name: '满案卷', dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲君', '尚书'), person('c2', '乙君', '侍郎'), person('c3', '丙君', '主事')], factions: [{ id: 'f1', name: '朝廷', leader: '甲君' }] });
const edit = (at, value) => ({ name: 'applyEdit', input: { path: at, value } }), finish = (summary) => ({ name: 'finish', input: { status: 'completed', summary } }), reply = (text) => ({ name: 'submitAnswer', input: { answer: text } });

(async () => {
  installFakeDom();
  const hand = installFakeIdb(), model = installFakeModel(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-wide-'));
  const warn = console.warn;
  console.warn = (...a) => { if (!/舆图引擎没借给国师|人物字段规格没载入|目录/.test(a.join(' '))) warn(...a); };   // 假文档里装不了这几样脚本
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js'), { createDoc } = await load('ui/workshop/model/doc.js'), { createDock } = await load('ui/workshop/agent/dock.js');
    const session = { doc: createDoc(BOOK()), book: 'sc-smoke-wide', ui: newUiState(), project: { id: 'sc-smoke-wide' } };
    let shell = createShell({ session, extensions: { dock: createDock } });
    document.body.append(shell.el);
    await until(() => session.agent && session.agent.dock && !session.agent.waking, '国师席');
    const st = session.agent, seat = st.dock.el;
    const find = (cls, from = seat) => from.find((e) => e.has(cls)), pen = () => find('ag-in'), under = (box, x) => box.contains(x);
    const zuo = () => find('ag-zuo'), you = () => find('ag-you'), dan = () => find('ag-dan'), logBox = () => find('ag-logbox');
    const olds = () => all(seat, (e) => e.has('ag-lg')).find((e) => e.attrs.get('aria-label') === '旧话'), ledger = () => all(seat, (e) => e.has('ag-lg')).find((e) => e.attrs.get('aria-label') === '改动账'), jobs = () => find('ag-job');
    const talks = () => all(olds(), (e) => e.has('ag-jiu')), face = (x) => x.find((e) => e.tagName === 'BUTTON'), note = (x) => x.find((e) => e.tagName === 'SMALL').textContent;
    const wide = () => [shell.el.has('man'), seat.has('man'), !zuo().hidden, !you().hidden, under(zuo(), olds()), under(dan(), jobs())];
    const man = () => { const w = wide(); if (w.some((x) => x !== w[0])) throw new Error('半铺不铺：' + J(w)); return w[0]; };
    const key = (init, from = document.activeElement || document.body) => from.send('keydown', init), alt = () => key({ key: 'Enter', altKey: true }), esc = (from) => key({ key: 'Escape' }, from);
    const idle = () => until(() => !st.run && !find('stop'), '停下来', 2000);
    const say = async (text) => { const n = model.asked.length; st.dock.say(text, { send: true }); await until(() => model.asked.length > n, '话交到模型手里'); await idle(); };
    const kept = async () => { document.body.send('pagehide'); for (let n = -1; n !== hand.wrote.length;) { n = hand.wrote.length; await tick(40); } await tick(30); };   // 当场记进库里，旧话跟着重摆
    // 席换了几回摆法
    let cls = seat.className;
    const turns = [];
    Object.defineProperty(seat, 'className', { get: () => cls, set(v) { const on = /\bman\b/.test(v); if (on !== /\bman\b/.test(cls)) turns.push(on); cls = v; } });

    // ———— 铺开、收回 ————
    check(!man() && olds().hidden && under(logBox(), olds()) && jobs().hidden, '平日：两旁都不在，旧话收着，没有单子');
    const [spreadBtn, awayBtn] = [button(seat, '展'), button(seat, '收')];
    spreadBtn.click();
    check(man() && !olds().hidden && !logBox().has('lg') && !under(logBox(), olds()), '按「展」：旧话钉在左边，不盖着对话');
    check(!jobs().hidden && find('ag-jin').placeholder.includes('头一件') && you().textContent.includes('拖到案上'), '右边摆出差事单，等着写头一件；没有资料的，说拖来就成');
    check(spreadBtn.hidden && document.activeElement === pen(), '「展」收了；键盘原不在席上，落到笺上');
    check(find('ag-ti').disabled && !all(olds(), (e) => e.tagName === 'BUTTON' && !e.hidden && e.textContent === '回到对话').length, '旧话总在旁边：席头不必再点开它，它也不带「回到对话」');
    awayBtn.click();
    check(!man() && olds().hidden && jobs().hidden && !spreadBtn.hidden && !shell.el.has('no-dock'), '按「收」：先收回右手，席还在');
    awayBtn.click();
    check(shell.el.has('no-dock'), '再按一下，席才收起来');
    check(alt().prevented && man() && !shell.el.has('no-dock'), 'Alt+Enter：席收着的，请出来就铺满');
    key({ key: 'Enter', altKey: true, repeat: true });
    check(man(), '按着不放，不来回地翻');
    find('ag-perm').click();
    alt();
    check(!man() && find('ag-pop').hidden, '再按一下，收回右手；开着的小页跟着收');
    pen().value = '/满案';
    pen().send('input');
    pen().send('keydown', { key: 'Enter' });
    check(man() && pen().value === '', '笺上打「/满案」也行');
    pen().value = '/';
    pen().send('input');
    check(all(find('ag-pop'), (e) => e.textContent.startsWith('收回右手')).length && !all(find('ag-pop'), (e) => e.textContent.startsWith('满案')).length, '铺着的时候，单子上写的是「收回右手」');

    // ———— Esc：开着的先收，末了才收回右手 ————
    pen().value = '';
    pen().send('input');
    find('ag-perm').click();
    esc(pen());
    check(man() && find('ag-pop').hidden, '小页开着：Esc 只收小页');
    button(seat, '改动账').click();
    check(man() && !ledger().hidden && logBox().has('lg'), '改动账在手札里翻开，旧话还钉在旁边');
    esc(ledger());
    check(man() && ledger().hidden && !olds().hidden, 'Esc 收了改动账，旧话不动');
    check(esc(pen()).prevented && !man(), '没有别的开着了：Esc 收回右手');
    check(!esc(pen()).prevented, '在右手时，Esc 不归它管');

    // ———— 旧话随说随变 ————
    model.play([[reply('甲君是一朝的首辅。')]]);
    await say('/问 甲君是谁');
    await kept();
    find('ag-ti').click();
    check(!olds().hidden && logBox().has('lg'), '在右手时，旧话盖着对话翻开');
    alt();
    await until(() => talks().length, '旧话');
    check(man() && !logBox().has('lg'), '这时铺开：旧话挪到旁边，对话露出来');
    pen().focus();
    pen().value = '/旧话';
    pen().send('input');
    pen().send('keydown', { key: 'Enter' });
    check(!olds().hidden && document.activeElement === olds(), '铺着时再要旧话：键盘落到那一册上，不关它');
    check(talks().length === 1 && /^眼下这段 · 1 轮$/.test(note(talks()[0])), '说过一句，旁边那一册就添上一段：' + J(talks().map(note)));
    button(seat, '新话').click();
    model.play([[edit('characters.1.title', '左仆射'), edit('characters.2.loyalty', 80), edit('characters.0.title', '太傅'), edit('overview', '南北相持。'), edit('characters.2.age', 40), { hold: 400 }], [finish('改了乙君的官、丙君的忠诚。')]]);
    const n = model.asked.length;
    st.dock.say('给乙君升官，丙君也安抚一下', { send: true });
    await until(() => model.asked.length > n, '话交到模型手里');
    await kept();
    check(st.run && talks().length === 2 && /^眼下这段 · 国师正办着 · 1 轮$/.test(note(talks()[0])), '国师还忙着：眼下这一段写着「国师正办着」：' + J(talks().map(note)));
    await idle();
    await kept();
    check(man() && /^眼下这段 · 5 处等你取舍 · 1 轮$/.test(note(talks()[0])) && talks()[0].has('on') && !talks()[1].has('on'), '折子上来，还铺着；旧话跟着变：' + J(talks().map(note)));

    // 正改着名、键盘正停在哪一行上：重摆也不打扰
    const names = () => talks().map((x) => (x.find((e) => e.tagName === 'B') || { textContent: '改着' }).textContent), retitle = async (title) => { st.title = title; seat.send('click'); await kept(); };
    face(talks()[1]).focus();
    await retitle('升官与安抚');
    check(names()[0] === '升官与安抚' && document.activeElement === face(talks()[1]), '重摆了，键盘还在原来那一行：' + J(names()));
    button(talks()[1], '改名').click();
    const name = document.activeElement;
    name.value = '问问甲君';
    await retitle('再起个名');
    check(document.activeElement === name && name.isConnected && name.value === '问问甲君' && names().join() === '升官与安抚,改着', '正改着名：先不重摆：' + J(names()));
    name.send('keydown', { key: 'Enter' });
    await kept();
    check(J(names()) === J(['再起个名', '问问甲君']), '改完了，攒着的一并摆上：' + J(names()));
    face(talks()[0]).click();
    check(man() && document.activeElement === pen(), '点眼下这一段：没有可翻的，键盘落到笺上');
    face(talks()[1]).focus();
    face(talks()[1]).click();
    await until(() => !st.waking && st.title === '问问甲君', '翻到旧的一段');
    await kept();
    check(man() && document.activeElement === pen() && talks()[1].has('on') && /^5 处等你取舍/.test(note(talks()[0])), '翻到旧的一段：还铺着，键盘落到笺上，册子上换了一段标着：' + J(talks().map(note)));
    face(talks()[0]).click();
    await until(() => !st.waking && !st.owed && st.folio, '翻回来，折子也回来了');

    // ———— 摊开折子、翻开书：手札先让到右手，收了再铺回来 ————
    const lay = () => button(st.folio.box, '摊开'), tan = () => find('ag-tan'), sj = () => find('ag-sj');
    check(lay() && !lay().hidden, '折子上有「摊开」');
    turns.length = 0;
    lay().click();
    check(!man() && !tan().hidden, '摊开折子：手札让到右手');
    esc(tan());
    check(man() && tan().hidden && J(turns) === '[false,true]', '收了折子，再铺回来：' + J(turns));
    lay().click();
    spreadBtn.click();
    check(man() && tan().hidden, '折子摊着时按「展」：收了折子就铺开');
    const pick = async (box, files) => { box.files = files; box.fire('change'); await until(() => !find('wet'), '资料收完'); };
    await pick(seat.find((e) => e.tagName === 'INPUT' && e.attrs.has('webkitdirectory')), [inFolder('旧史/本纪.txt', '本纪第一\n某年某月。\n'), inFolder('旧史/列传.txt', '列传第一\n甲君，北地人。\n')]);
    await pick(seat.find((e) => e.tagName === 'INPUT' && e.attrs.get('type') === 'file'), [new File(['官,人\n尚书,甲君\n'], '百官名册总录.csv')]);
    const books = () => all(find('ag-bens'), (e) => e.has('ag-ben')), book = (t) => books().find((e) => e.textContent.includes(t)), slip = (t) => book(t).find((e) => e.has('ws-cover'));
    check(books().length === 2 && slip('旧史').dataset.kind === 'case' && slip('百官名册').dataset.kind === 'table' && slip('百官名册').find((e) => e.tagName === 'B').textContent === '百官名册' && books().every((b) => b.textContent.includes('待交')), '附来的摆上书案：文件夹一函，文件一本，还没交的夹着签：' + J(books().map((b) => b.textContent)));
    face(book('百官名册')).click();
    await until(() => !sj().hidden, '翻书');
    check(!man(), '翻开书：手札让到右手');
    turns.length = 0;
    button(st.folio.box, '摊开').click();
    check(!man() && !tan().hidden && sj().hidden && !turns.length, '书摊着时摊开折子：直接换过去，手札不来回跳：' + J(turns));
    st.dock.el.find((e) => e.has('ag-clip')).click();
    all(find('ag-pop'), (e) => e.has('ag-tm')).find((e) => e.textContent.includes('百官名册')).click();
    await until(() => !sj().hidden, '折子上再翻书');
    esc(sj().find((e) => e.has('ag-sj-xi')));
    check(!man() && sj().hidden && !tan().hidden, '卷了书，底下的折子还摊着：先不铺');
    esc(tan());
    check(man() && tan().hidden, '折子也收了，才铺回来');
    face(book('百官名册')).click();
    await until(() => !sj().hidden, '再翻开书');
    awayBtn.click();
    check(shell.el.has('no-dock') && !man(), '书摊着时按「收」：收起这一席');
    alt();
    check(man() && sj().hidden && !shell.el.has('no-dock'), 'Alt+Enter：请出来，卷了书，铺满');
    button(book('旧史'), '×').click();
    check(books().length === 1 && !st.books.some((b) => b.dir), '从案上撤下一函，几份一并撤了');

    // ———— 自己要去看哪一处，就收回右手；落了笔主案自己翻的不算 ————
    const see = () => st.folio.box.find((e) => e.has('ag-see'));
    see().click();
    check(!man() && session.ui.chapter === 'scenarioOpening', '折子上点「看」：收回右手，稿本翻到那一处');
    shell.navigate({ chapter: 'glance' });
    alt();
    all(st.folio.acts, (e) => e.tagName === 'BUTTON')[0].click();
    await until(() => !st.folio, '落笔');
    check(man() && session.ui.chapter === 'scenarioOpening' && session.doc.scenario.characters[1].title === '左仆射', '落了笔：稿本在底下翻到改到的一处，手札还铺着');
    key({ key: 'ArrowDown', altKey: true }, document.body);
    check(!man(), 'Alt+↓ 翻到下一条：要看稿本，收回右手');

    // ———— 差事单：先留下的不随话交出去，写过、改过的才交 ————
    const adder = () => find('ag-jadd').find((e) => e.tagName === 'TEXTAREA'), write = (text) => { adder().value = text; adder().send('keydown', { key: 'Enter' }); }, along = () => jobs().has('along');
    const ways = () => all(jobs().find((e) => e.tagName === 'HEADER'), (e) => e.has('ag-link') && !e.hidden).map((e) => e.textContent).join();
    alt();
    write('给丙君派个差事');
    write('写一段开场白');
    check(along() && ways() === '照单办,作罢' && pen().placeholder.startsWith('呈上就照单子'), '在单子上写了两件：跟着笺上的话走，「照单办」「作罢」都在：' + ways() + ' ' + pen().placeholder);
    alt();
    check(under(find('ag-box'), jobs()) && !jobs().hidden, '收回右手：单子回到书写笺里头');
    pen().focus();
    find('ag-jh').click();   // 收成一行
    alt();
    check(!along() && all(jobs(), (e) => e.tagName === 'LI').length === 2 && ways() === '照单办,作罢' && !pen().placeholder.startsWith('呈上就照单子'), '收着的单子铺开来看：摆着，不随话交：' + pen().placeholder);
    model.play([[reply('东江镇在海上。')], [reply('答过了。')]]);
    let sent = model.asked.length;
    await say('/问 东江镇在哪儿');
    model.play([[finish('没有可改的。')]]);
    sent = model.asked.length;
    await say('看看还有什么要改的');
    check(model.asked.length > sent && !model.asked[sent].includes('给丙君派个差事'), '先留下的两件，没有跟着这句话交出去');
    check(books().length === 1 && !books()[0].textContent.includes('待交'), '书随话交过去了，签子抽走');
    const row = all(jobs(), (e) => e.has('ag-jin') && e.value === '写一段开场白')[0];
    row.focus();
    row.value = '写一段开场白，要短';
    row.fire('blur');
    check(along(), '改了一件：这张单子又跟着话走了');
    find('ag-jh').click();
    check(along() && document.activeElement === adder(), '点单子的题头：不收它，光标落在「再添一件」');
    model.play([[{ name: 'todoWrite', input: { todos: [{ content: '给丙君派个差事', status: 'completed' }, { content: '写一段开场白，要短', status: 'in_progress' }] } }, { hold: 400 }], [finish('办了。')]]);
    sent = model.asked.length;
    button(jobs(), '照单办').click();
    await until(() => jobs().has('busy'), '照单办');
    check(model.asked[sent].includes('给丙君派个差事') && man() && jobs().has('busy') && ways() === '', '按「照单办」：单子交出去，正办着时两枚钮收了');
    await idle();
    const list = st.charges.length, drop = () => button(jobs(), '作罢') || button(jobs(), '再点一下');
    drop().click();
    check(st.charges.length === list && drop().textContent === '再点一下', '「作罢」点一下先问');
    drop().click();
    check(!st.charges.length && !all(jobs(), (e) => e.tagName === 'LI').length && !jobs().hidden && !along() && ways() === '', '再点一下，单子空了；还摆着，等写头一件');
    adder().blur = function () { this.fire('blur'); document.activeElement = null; };
    adder().focus();
    adder().value = '再查一遍年号';
    alt();
    check(st.charges.some((c) => c.text === '再查一遍年号') && adder().value === '' && document.activeElement === adder(), '一件写到一半就收回：先记上单子，键盘还在那一格');

    // ———— 眼前读到哪一行，铺开、收回都还在原处 ————
    // 版面照一行多少字排个大概：右手窄、满案宽；行里的名字落在它那一行
    const LINE = 20, TOP = 100, VIEW = 300, log = st.log, cols = () => (seat.has('man') ? 36 : 12), solid = (e) => e.childNodes.length > 0 && e.childNodes.every((c) => c.nodeType === 1);
    const inline = (e) => e !== log && !solid(e.parentNode), before = (e) => { let n = 0; for (const c of e.parentNode.childNodes) { if (c === e) return n; n += c.textContent.length; } };
    const tall = (e) => (e.hidden ? 0 : inline(e) ? LINE : solid(e) ? e.children.reduce((n, c) => n + tall(c), 0) : Math.ceil(e.textContent.length / cols()) * LINE);
    const topOf = (e) => { if (e === log) return TOP; const p = e.parentNode; let y = topOf(p) - (p === log ? log.scrollTop : 0); if (solid(p)) for (const c of p.children) { if (c === e) break; y += tall(c); } else y += Math.floor(before(e) / cols()) * LINE; return y; };
    const flat = Object.getPrototypeOf(log).getBoundingClientRect;
    Object.getPrototypeOf(log).getBoundingClientRect = function () { if (!log.contains(this)) return flat.call(this); const top = topOf(this), height = this === log ? VIEW : tall(this); return { left: 0, right: 0, width: 0, top, height, bottom: top + height }; };
    let y = 0;
    const most = () => tall(log) - VIEW;
    Object.defineProperties(log, { scrollHeight: { get: () => tall(log) }, clientHeight: { get: () => VIEW }, scrollTop: { get: () => y, set(v) { y = Math.max(0, Math.min(v, most())); } } });
    if (man()) alt();
    for (let i = 0; i < 6; i++) { model.play([[reply('第' + i + '答。' + '边镇的粮饷由太仓支给，欠了几个月。'.repeat(6) + '\n\n' + '一处一处说来：' + '某镇驻军若干，由某将节制；'.repeat(9))]]); await say('/问 第' + i + '问'); }
    // 这一段从第几个字露起（离顶还空着的，空多少）；顶头露着的是哪一段
    const spot = (at) => { const r = at.getBoundingClientRect(); return { at, char: Math.max(0, TOP - r.top) / LINE * cols(), gap: Math.max(0, r.top - TOP) }; };
    const front = () => { let at = log, next = log; while (next) { next = solid(at) ? at.children.find((x) => x.getBoundingClientRect().bottom > TOP + 1) : null; at = next || at; } return spot(at); };
    let tried = 0;
    const off = [];
    for (let v = 0; v < most() - 80; v += 97) {
      if (man()) alt();
      log.scrollTop = v;
      log.fire('scroll');
      for (const what of ['铺开', '收回']) {
        const was = front();
        alt();
        if (y >= most()) break;   // 到底了：后头不够一屏，停不到那一行
        const now = spot(was.at);   // 只认原先那一段。它只露着一丝时，重新找顶头会找到下一段去，其实没挪
        tried++;
        if (Math.abs(now.char - was.char) > 40 || Math.abs(now.gap - was.gap) > 1) off.push([v, what, was.at.textContent.slice(0, 9), was.char, now.char, now.gap]);
        log.fire('scroll');
      }
    }
    check(tried > 40 && !off.length, '读到哪一行，铺开、收回都还是那一行（试了 ' + tried + ' 回）：' + J(off.slice(0, 4)));
    if (man()) alt();
    log.scrollTop = 1e9;
    log.fire('scroll');
    alt();
    const atEnd = y === most();
    alt();
    check(atEnd && y === most() && y > 0, '原本跟到末尾的，铺开、收回都还在末尾');

    // ———— 换卷、掩卷 ————
    alt();
    session.book = 'sc-smoke-wide-2';
    st.dock.setDoc(createDoc(BOOK('sc-smoke-wide-2')));
    check(!man() && under(logBox(), olds()) && olds().hidden, '换了一卷：先收回右手');
    await until(() => !st.waking, '翻开另一卷');
    alt();
    check(man(), '新的一卷上照样铺得开');
    shell.el.remove();
    st.dock.dispose();
    check(!seat.has('man') && zuo().hidden && you().hidden, '掩卷：席收拾回原样');
    shell = createShell({ session: Object.assign(session, { doc: createDoc(BOOK()), book: 'sc-smoke-wide' }), extensions: { dock: createDock } });
    document.body.append(shell.el);
    await until(() => under(shell.el, st.dock.el) && !st.waking, '再开工坊');
    check(st.dock.el === seat && !man(), '再开工坊：还是这一席，在右手');
    alt();
    check(man(), '新开的工坊里照样铺得开');
    shell.el.remove();
    st.dock.dispose();
    shell = createShell({ session: Object.assign(session, { doc: null, book: '' }), extensions: { dock: createDock } });
    document.body.append(shell.el);
    await until(() => under(shell.el, st.dock.el), '开卷页');
    check(!alt().prevented && !man(), '还没开卷：没有手札可铺');
    console.warn = warn;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-wide] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => {
  console.error((err && err.stack) || err);
  process.exit(1);
});
