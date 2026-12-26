#!/usr/bin/env node
'use strict';
// 会审（web/ui/workshop/model/critique.js、agent/jury.js，agent/dock.js 的 convene）：折子落笔之前，请史官、谏官各从头看一遍。
//   看的是照眼下取舍落下去的那一卷，只审这一批；两位互不通气，稿子、折子、国师的对话都不动。
//   批语凭编号认回折子上哪几件，编号写串了的认名字；挂在那几件底下，两头翻得到。勾上的照批修订，动没动照新折子说。
//   一位没批成、停在半路、批着的时候落了笔、折子放弃了，都不误别的；关了再翻开还是那样。
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick, outline, unlike } = require('./lib/workshop-fake-model.js');

const J = JSON.stringify;
let passed = 0;
const check = (ok, name) => { if (!ok) throw new Error('[smoke-workshop-newui-jury] FAIL ' + name); passed++; };
const five = { 仁: 50, 义: 50, 礼: 50, 智: 50, 信: 50 };
const man = (id, name, loyalty, more) => Object.assign({ id, name, faction: '甲朝', factionId: 'f1', loyalty, title: '卿', isHistorical: false, wuchangOverride: five }, more);
const BOOK = (id = 'j') => ({ id, name: '甲朝', overview: '甲朝初年，边事未宁。', playerInfo: { characterName: '甲君', factionId: 'f1', factionName: '甲朝' }, factions: [{ id: 'f1', name: '甲朝' }, { id: 'f2', name: '乙部' }],
  characters: [man('c1', '甲君', 100, { title: '君' }), man('c2', '乙生', 60), man('c3', '丙生', 70), man('c4', '丁生', 80), man('c5', '戊生', 40, { bio: '戊生，字子安。' }), man('c6', '己生', 55)] });
const PIC = 'data:image/png;base64,' + 'A'.repeat(4000);
const end = (summary) => ({ name: 'finish', input: { status: 'completed', summary } }), edit = (p, value) => ({ name: 'applyEdit', input: { path: p, value, reason: '照作者的话' } });
const report = (summary, findings = []) => ({ name: 'submitReview', input: { summary, findings } }), look = (p) => ({ name: 'getField', input: { path: p } });

(async () => {
  installFakeDom();
  installFakeIdb();
  document.addEventListener = () => {};
  const model = installFakeModel(), M = require('../workshop-atlas/scroll-atlas-model.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-jury-'));
  Object.assign(window.TM, { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {}, ScrollAtlasView: {} });
  window.TMMapRealmLayout = {};
  window.TMAtlasTitleCore = {};
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const { changesOf, notesOf, reviseText } = await load('ui/workshop/model/critique.js'), { layOut, groupsOf } = await load('ui/workshop/agent/mapwork.js'), { chaptersOf } = await load('ui/workshop/model/bundles.js');

    // ———— 折子怎么写给两位官看 ————
    const was = BOOK(), now = BOOK();
    for (const i of [1, 2, 3]) now.characters[i].loyalty = 15;
    was.characters[0].allies = ['乙生']; now.characters[0].allies = ['乙生', '丙生', '丁生'];
    Object.assign(now.characters[4], { bio: '戊生，字子安，永平三年进士，与庚生同年。\n' + '长'.repeat(900), portrait: PIC, traits: ['刚直', '寡言'] });
    now.characters.push(man('c7', '庚生', 66, { bio: '庚生新到。', portrait: PIC, note: '', _why: '程序记的' }));
    now.characters.splice(5, 1);
    const list = (a, b, o = {}) => changesOf(chaptersOf(groupsOf(layOut(a, b, []))), Object.assign({ take: () => true, at: (pos) => (pos ? pos.segs.join('.') : ''), sign: (i) => 's' + i }, o));
    const { text, items } = list(was, now, { doubts: (hunk) => (String(hunk.path || '').endsWith('bio') || hunk.to.segs.join('.').endsWith('bio') ? [{ label: '小传', reason: '年号记不准' }] : []) }), lines = text.split('\n');
    const at = (n) => lines.findIndex((l) => l.startsWith(n + '. '));
    check(items.map((x) => x.name).join('/') === '己生/甲君/忠诚（3 人）/戊生/庚生' && at(1) === 0 && lines[at(3)] === '3. 人物 忠诚 一律改为 15，3 人：乙生（原 60）、丙生（原 70）、丁生（原 80）', '一件一个编号，成批的写作一行，各人原是多少');
    check(lines[at(2)] === '2. 人物「甲君」（characters.0） 盟友：添 丙生、丁生', '名单里添的几样并作一句');
    check(lines[at(4)] === '4. 人物「戊生」（characters.4）' && lines[at(4) + 1].startsWith('   小传：戊生，字子安。 → 戊生，字子安，永平三年进士，与庚生同年。 长长') && lines[at(4) + 1].endsWith('长……') && lines[at(4) + 1].length < 560, '一个人的几处各写一行，太长的截住');
    check(text.includes('   特质：添上 刚直、寡言') && text.includes('   立绘：添上 图，3 KB') && text.includes('   国师自己标了待核：小传 年号记不准') && !text.includes('AAAA'), '国师自己没把握的写明；图只写是图');
    const added = lines[at(5)];
    check(added.startsWith('5. 新增 人物「庚生」（characters.5）：{') && added.includes('"bio":"庚生新到。"') && !/_why|"note"/.test(added) && lines[0].startsWith('1. 删去 人物「己生」，原先是：{'), '新添的整条写出，空着的、程序自记的不写；删去的写原先是什么');
    check(J(items.map((x) => x.signs.length)) === J([1, 1, 3, 3, 1]) && items[0].to === null && items[4].to.segs.join('.') === 'characters.5', '各件是折子上哪几处、在稿上哪儿');
    const half = list(was, now, { take: (n) => n !== 1 && n !== 7 });
    check(half.items.length === 4 && half.text.includes('\n2. 人物 忠诚 一律改为 15，2 人：丙生（原 70）、丁生（原 80）\n') && J(half.items[1].signs) === J(['s2', 's3']), '舍掉的不列，编号跟着挪');
    const crowd = BOOK(), after = BOOK();
    for (let n = 0; n < 260; n++) { crowd.characters.push(man('x' + n, '路人' + n, 50)); after.characters.push(man('x' + n, '路人' + n, 50, { bio: '其人其事' + n + '。' + '细'.repeat(120), title: '客' + n })); }
    const long = list(crowd, after);
    check(long.items.length === 200 && long.text.length < 21000 && long.text.includes('199. 人物「路人198」（细处自己查）') && long.text.endsWith('另有 60 件没列，要看的自己查。'), '太多的：后头只列名目，再多的只说还有几件：' + long.text.length);

    // ———— 批语说的是哪几件 ————
    const where = (location, pathOf) => notesOf({ findings: [{ location, issue: '有误' }] }, items, pathOf).map((n) => n.where + '|' + n.signs.join())[0];
    const three = '忠诚（3 人）|s1,s2,s3', wu = '戊生|s4,s5,s6';
    check(['3', '第3条', '（3）', '3. 忠诚', '第三条：丁生', '3 忠诚一栏'].every((x) => where(x) === three), '照编号认');
    check(where('3、4') === '忠诚（3 人） 等 2 件|s1,s2,s3,s4,s5,s6' && where('第四、五条') === '戊生 等 2 件|s4,s5,s6,s8', '说到几件的，几件都算');
    check(['1. 戊生的小传', '5 戊生', '戊生', '小传里的「戊生」一段'].every((x) => where(x) === wu), '没写编号的、编号写串了的，认名字');
    check(where('4 与庚生同年一句') === wu && where('3 戊生提到的丁生') === three && where('4 己生也在场') === '己生|s7' && where('1，丙生') === three, '名字是编号那一件里提到的，还是照编号');
    check(where('characters.4.bio', (x) => x) === wu && where('5（characters.4.bio）', (x) => (/characters[.\d\w]*/.exec(x) || [''])[0]) === wu && where('1587 年') === '1587 年|' && where('三处边镇') === '三处边镇|' && where('9') === '9|', '写路径的照路径；年份、名目里的数不是编号；认不出的，原话留着');
    const notes = notesOf({ findings: [{ severity: '低', location: '1', issue: '小事' }, null, { severity: '高', location: '3', issue: ' 大事 ', suggestion: '改' }, { location: '4', suggestion: '没说轻重' }, { issue: ' ' }, { severity: '中', issue: '不知说谁' }] }, items);
    check(notes.map((n) => n.issue || n.suggestion).join() === '大事,不知说谁,小事,没说轻重' && notes.map((n) => n.on).join() === 'true,true,false,true' && notes.every((n) => n.did === '') && !notesOf(null, items).length && !notesOf({ findings: '无' }, items).length, '重的在前；小事不替人勾；空的不算');
    const words = reviseText([{ who: '史官', note: notes[0] }, { who: '谏官', note: notes[1] }]);
    check(words.startsWith('【会审·修订】史官、谏官看过你这一批改动') && words.includes('\n1. 史官〔高〕忠诚（3 人）：大事　改法：改\n2. 谏官〔中〕不知说谁'), '勾上的合成一句交代');

    // ———— 请来看 ————
    const went = [], seat = await seatDock(load, model, BOOK(), { navigate: (g) => went.push(g) }), { st, dock, say, doc } = seat;
    const pen = dock.el.find((e) => e.has('ag-in')), status = () => dock.el.find((e) => e.has('ag-status')).textContent, by = (cls) => all(st.log, (e) => e.has(cls)), juryCards = () => by('ag-jury'), jury = () => juryCards().pop(), meis = () => all(st.folio.box, (e) => e.has('ag-mei'));
    const hear = (ms) => (ms[0].role === 'system' && /【史官】/.test(J(ms[0])) ? 'history' : ms[0].role === 'system' && /【谏官】/.test(J(ms[0])) ? 'balance' : 'guoshi');
    let heard = [];
    // 各念各的本子：{ history, balance, guoshi }，每人几轮
    const play = (parts) => { const left = {}; for (const k in parts) left[k] = parts[k].slice(); heard = []; model.play((ms) => { const k = hear(ms); heard.push({ k, ms, last: J(ms[ms.length - 1]) }); return left[k] ? left[k].shift() : null; }); };
    const press = async (el) => { const n = model.asked.length; el.click(); await until(() => model.asked.length > n, '去问模型'); };
    const work = () => [[edit('characters.1.loyalty', 15), edit('characters.2.loyalty', 15), edit('characters.3.loyalty', 15), edit('characters.4.bio', '戊生，字子安，永平三年进士。'), edit('characters.5.title', '尚书'),
      { name: 'checkHistory', input: { facts: [{ claim: '永平是本朝年号', verdict: '存疑', note: '记不准' }, { claim: '尚书正二品', verdict: '确信' }] } }], [end('改好了')]];
    const ASK = '三个人忠诚都改低，戊生添出身，己生升尚书';
    dock.say('/会审', { send: true });
    check(status().includes('没有等你取舍的折子') && !model.asked.length, '没有折子：说一声，不问模型');
    model.play(work());
    await say(ASK);
    const LATE = { severity: '高', dimension: '年号', location: '2', issue: '永平是汉明帝的年号', suggestion: '改作本朝年号' }, SAG = { severity: '中', dimension: '平衡性', location: '第1条', issue: '三人忠诚一齐压到 15，开局就叛', suggestion: '分出高低' };
    st.folio.sheet.take([0], false);   // 乙生那一处不要
    const mind = J(st.conversation), draft = J(st.draft), scroll = J(doc.scenario);
    play({ history: [[look('characters.4.bio'), look('characters.1.loyalty')], [{ hold: 120 }, report('大体合于史。', [LATE]), { usage: { prompt_tokens: 9000, completion_tokens: 200, total_tokens: 9200 } }]], balance: [[look('characters.1')], [report('还算平衡。', [SAG, { severity: '低', location: '己生', issue: '升得太快' }]), { usage: { prompt_tokens: 7000, completion_tokens: 100, total_tokens: 7100 } }]] });
    await press(button(st.folio.acts, '会审'));
    check(pen.placeholder === '史官、谏官在看折子，批完再说' && status().includes('史官、谏官在看折子') && by('ag-jury').length === 1, '看着的时候，席上写明');
    pen.value = '快些';
    pen.send('keydown', { key: 'Enter' });
    check(status().includes('等批完再呈') && pen.value === '快些', '插不进话，写着的还在');
    pen.value = '';
    await until(() => jury().children[1].textContent.includes('升得太快'), '谏官先批完');
    const [shi, jian] = jury().children;
    check(shi.textContent.includes('查看') && shi.textContent.includes('乙生') && meis().length === 2 && jury().children[2].hidden, '史官还在看：看到哪一处摆着；谏官批的先挂上折子；两位都批完才交办：' + shi.textContent);
    await seat.settled();
    const first = Object.fromEntries(['history', 'balance'].map((k) => [k, heard.filter((x) => x.k === k)]));
    check(first.history.length === 2 && first.balance.length === 2 && heard.length === 4, '两位各问各的');
    const order = first.history[0].last, other = first.balance[0].last;
    check([order, other].every((x) => x.includes('1. 人物 忠诚 一律改为 15，2 人：丙生（原 70）、丁生（原 80）') && !x.includes('乙生（') && x.includes(ASK)) && first.history[0].ms.length === 2, '看的是取着的几处和你的原话，不带国师的来往');
    check(order.includes('永平是本朝年号（记不准）') && !order.includes('尚书正二品') && !other.includes('永平是本朝年号'), '国师自己没把握的史实，交给史官着重查');
    const read = first.history[1].ms.filter((m) => m.role === 'tool').map((m) => J(m));
    check(read.length === 2 && read[0].includes('永平三年') && /\D60\D/.test(read[1]) && !/\D15\D/.test(read[1]), '他们读到的是照眼下取舍落下去的那一卷，舍掉的那处还是原样：' + read[1]);
    check(J(st.conversation) === mind && J(st.draft) === draft && J(doc.scenario) === scroll && st.folio.off.has(0), '稿子、草稿、取舍、国师的对话都没动');
    check(status().includes('批了 3 条') && button(jury(), '照批修订 2 条') && all(shi, (e) => e.tagName === 'LI').length === 1 && all(jian, (e) => e.tagName === 'LI').length === 2, '批语照轻重排开，小事不替你勾');
    const spent = st.rows[st.rows.length - 1].cost;
    check(spent.sent === 16000 && spent.back === 300 && by('ag-t').pop().children[0].children[2].title.includes('送去 16k token'), '两位用的合起来记在这一轮上：' + J(spent));

    // ———— 批语与折子两头翻得到 ————
    const places = () => meis().map((e) => e.dataset.who[0] + [0, 1, 2, 3, 4].filter((n) => st.folio.sheet.seat([n])[0].find((y) => y === e)).join()), ringed = (el) => !!el && el.has('ws-here');
    check(J(places()) === J(['b0,1,2', 'h3', 'b4']) && meis()[1].textContent === '永平是汉明帝的年号', '说到哪一件，就挂在那一件底下：' + J(places()));
    const tip = meis()[0]._tiao();
    check(tip.title === '谏官 · 中' && tip.text === '三人忠诚一齐压到 15，开局就叛\n改法：分出高低', '指着看得到全文');
    meis()[1].click();
    check(ringed(all(jury(), (e) => e.tagName === 'LI')[0]), '点折子上的，翻到席上那一条');
    all(jury(), (e) => e.has('ag-link'))[0].click();
    check(ringed(st.folio.sheet.seat([3])[0]) && !went.length, '点席上的，翻到折子上那一件');

    // ———— 照批修订 ————
    const mark = (el, on) => { el.checked = on; el.fire('change'); }, small = () => all(jury().children[1], (e) => e.tagName === 'INPUT')[1];
    mark(small(), true);
    check(button(jury(), '照批修订 3 条') && status() === '批了 3 条：要改的勾着，交给国师', '小事也勾得上');
    mark(small(), false);
    st.mode = 'plan';
    play({ guoshi: [[{ hold: 60 }, edit('characters.2.loyalty', 55)], [{ name: 'todoWrite', input: { todos: [{ content: '改作本朝年号', status: 'completed' }, { content: '分出高低', status: 'completed' }] } }, end('照批改了')]] });
    const old = st.folio;
    await press(button(jury(), '照批修订 2 条'));
    check(all(jury(), (e) => e.has('sent')).length === 2 && jury().children[2].hidden === false && button(jury(), '照批修订').disabled, '交出去的两条记着，不能再交一遍');
    await seat.settled();
    st.mode = 'review';
    const said = heard[0].last;
    check(said.includes('【会审·修订】史官、谏官看过你这一批改动') && said.includes('史官〔高〕戊生：永平是汉明帝的年号　改法：改作本朝年号') && said.includes('谏官〔中〕忠诚（2 人）：三人忠诚') && !said.includes('升得太快') && heard[0].ms.length > 4, '交给国师的只有勾上的两条，接着原来的话说');
    check(said.includes('「改作本朝年号」「分出高低」'), '一条一件差事');
    check(st.folio && st.folio !== old && st.folio.work.entries.length === 5 && J(st.draft.characters.map((c) => c.loyalty)) === J([100, 15, 55, 15, 40, 55]), '问策档里也是在这份折子上接着改，不另拟计划，先前的改动都在');
    check(st.folio.off.size === 1 && J([...jury().children[0].children[2].children, ...jury().children[1].children[2].children].map((li) => (['sent', 'moved', 'still'].find((k) => li.find((e) => e.has(k))) || '-') + (li.find((e) => e.tagName === 'INPUT').checked ? '✓' : ''))) === J(['still', 'moved✓', '-']), '新折子上来，照着说动没动：' + jury().textContent);
    check(J(places().sort()) === J(['b4', 'h3']) && !button(jury(), '照批修订').textContent.includes('条'), '动过了的不再挂；没动的、没交办的还挂着：' + J(places()));

    // ———— 关了再翻开 ————
    await tick(800);
    const face = (x) => [...all(x.log, (e) => e.has('ag-jury')), ...all(x.folio.box, (e) => e.has('ag-mei'))].flatMap((e) => outline(e)), kept = face(st), again = await seatDock(load, model, BOOK()), n0 = model.asked.length;
    await until(() => again.st.folio, '折子摆回来');
    const no = unlike(kept, face(again.st));
    check(!no && kept.length > 40 && model.asked.length === n0, '批语、下落、挂在折子上的都还在：' + no);
    all(again.st.folio.box, (e) => e.has('ag-mei'))[0].click();
    check(all(again.st.log, (e) => e.has('ag-jury') && e.find((x) => x.has('ws-here'))).length === 1, '重开的也翻得到');
    const { gistOf } = await load('ui/workshop/model/talk.js');
    check(['三人忠诚一齐压到 15', '改作本朝年号', '大体合于史'].every((w) => gistOf(again.st.rows).words.includes(w)), '旧话里检索得到批语');
    again.dock.setDoc(null);

    // ———— 没跑成、停在半路 ————
    const broke = [{ fail: 402, message: 'Insufficient Balance' }];
    mark(all(jury().children[0], (e) => e.tagName === 'INPUT')[0], true);
    play({ guoshi: [broke] });
    await press(button(jury(), '照批修订 1 条'));
    await seat.settled();
    check(st.folio && st.folio.work.entries.length === 5 && button(st.folio.acts, '只落已有的 4 处') && by('ag-t').pop().textContent.includes('模型账户没钱了'), '修订没跑成：先前那份折子照样摆着，舍掉的还舍着');
    check(jury().find((e) => e.has('still')) && !all(jury().children[0], (e) => e.tagName === 'INPUT')[0].disabled, '那一条还能再交');
    const calls = (k) => heard.filter((x) => x.k === k).length, blocks = () => jury().children.slice(0, -1);
    play({ history: [broke], balance: [[report('还好。', [SAG])]] });
    await press(button(st.folio.acts, '会审'));
    await seat.settled();
    check(blocks()[0].textContent.includes('没批成：模型账户没钱了。再请史官') && blocks()[1].textContent.includes('1 条') && button(jury(), '照批修订 1 条') && status() === '', '一位没批成，另一位的照旧用得上');
    check(J(places().sort()) === J(['b1', 'h3']), '折子上换成各人新近批完的一回：' + J(places()));
    play({ history: [[report('合于史。')]] });
    await press(button(jury(), '再请史官'));
    await seat.settled();
    check(calls('history') === 1 && calls('balance') === 0 && blocks().length === 1 && blocks()[0].textContent.includes('没有要改的') && blocks()[0].textContent.includes('合于史。') && jury().children[1].hidden && status() === '史官看过了，没有要改的', '单请那一位；没有要批的照实说');
    check(J(places()) === J(['b1']), '史官这回没有话说，先前挂的收掉');
    play({ history: [[look('characters.1')], [{ hold: 4000 }, report('慢')]], balance: [[report('还好。', [SAG])]] });
    await press(button(st.folio.acts, '会审'));
    await until(() => blocks().length === 2 && blocks()[1].textContent.includes('1 条') && calls('history') === 2, '谏官批完、史官还在看');
    dock.el.find((e) => e.has('ag-go')).click();
    await seat.settled();
    check(blocks()[0].textContent.includes('停在半路，没批完。再请史官') && blocks()[1].textContent.includes('1 条') && button(jury(), '照批修订 1 条'), '停下：批完的留着，没批完的说明白');

    // ———— 批着的时候落了笔 ————
    play({ history: [[{ hold: 150 }, report('有一处。', [{ ...LATE, location: '3' }])]], balance: [[{ hold: 60 }, report('还好。', [{ severity: '低', location: '己生', issue: '升得太快' }])]] });
    await press(button(st.folio.acts, '会审'));
    button(st.folio.acts, '只落已有的').click();
    await until(() => st.landed && !st.folio, '落笔');
    await seat.settled();
    check(J(doc.scenario.characters.map((c) => c.loyalty)) === J([100, 60, 55, 15, 40, 55]) && blocks()[0].textContent.includes('永平是汉明帝的年号'), '批着的时候也落得了笔，批语照旧送到');
    went.length = 0;
    all(jury(), (e) => e.has('ag-link'))[0].click();
    check(went.length === 1 && went[0].key === 'characters' && went[0].sel[1] === 4, '折子落了，点了翻到稿子上那一位：' + J(went));
    play({ guoshi: [[edit('characters.4.bio', '戊生，字子安，建元三年进士。')], [end('改了')]] });
    await press(button(jury(), '照批修订 1 条'));
    await seat.settled();
    check(st.folio.work.entries.length === 1 && jury().find((e) => e.has('sent')) && !meis().length, '落过了再照批改：另起一份折子；没有原来那几处可比，不说动没动');

    // ———— 折子放弃了 ————
    play({ history: [[report('有一处。', [{ ...LATE, location: '1' }])]], balance: [[report('还好。', [])]] });
    await press(button(st.folio.acts, '会审'));
    await seat.settled();
    button(st.folio.acts, '放弃').click();
    await until(() => !st.folio, '放弃');
    check(jury().children[2].textContent.includes('那份折子没落笔') && !button(jury(), '照批修订') && all(jury(), (e) => e.tagName === 'INPUT').every((e) => e.disabled), '折子放弃了：批语留着看，不再交办');
    all(jury(), (e) => e.has('ag-link'))[0].click();
    check(went.length === 2, '说的那一位在稿上：照样翻得到');
    check(all(juryCards()[juryCards().length - 2], (e) => e.tagName === 'INPUT').some((e) => !e.disabled), '先前落了的那一份，批语照旧使得上');

    // ———— 没落成 ————
    model.play([[edit('characters.1.faction', '新朝'), edit('characters.1.factionId', 'fx')], [end('改了')], [end('改了')], [end('改了')]]);
    await say('乙生改投新朝');
    button(st.folio.acts, '只落已有的').click();
    await until(() => /没落/.test(status()), '带着新问题，落不下');
    check(['只落已有的', '会审', '放弃'].every((x) => button(st.folio.acts, x)), '没落成：几枚钮都摆回来');
    button(st.folio.acts, '放弃').click();
    await until(() => !st.folio, '放弃');

    // ———— 一处都没取；批到一半关了席；另说了别的 ————
    model.play(work());
    await say(ASK);
    st.folio.sheet.all(false);
    const n1 = model.asked.length;
    button(st.folio.acts, '会审').click();
    await until(() => status().includes('一处都没取'), '没有可审的');
    st.folio.sheet.all(true);
    play({ history: [[{ hold: 5000 }, report('慢')]], balance: [[report('还好。', [SAG])]] });
    await press(button(st.folio.acts, '会审'));
    await until(() => blocks()[1].textContent.includes('1 条'), '谏官批完');
    check(model.asked.length === n1 + 2, '一处都没取的那回不去问');
    dock.setDoc(null);
    await tick(20);
    const back = await seatDock(load, model, BOOK()), card = () => all(back.st.log, (e) => e.has('ag-jury')).pop();
    await until(() => back.st.folio && card(), '重开');
    check(!back.st.run && card().children[0].textContent.includes('停在半路，没批完。再请史官') && card().children[1].textContent.includes('1 条') && button(card(), '照批修订 1 条'), '批到一半关了席：批完的还在，没批完的可以再请');
    back.st.mode = 'plan';
    play({ guoshi: [[{ name: 'proposePlan', input: { summary: '先想想', steps: ['添一位宰相'] } }]] });
    await back.say('改主意了，先拟个计划');
    check(!back.st.folio && card().textContent.includes('那份折子没落笔') && !button(card(), '再请史官'), '从现在的稿子起手，折子作废：批语也只留着看');

    // ———— 舆图上的改动 ————
    let land = Object.assign(BOOK('m'), { map: { width: 400, height: 300, regions: [] } });
    for (const [name, x] of [['甲州', 0], ['乙州', 1], ['丙州', 2]]) {
      const known = M.index(land).slices ? [...M.index(land).slices.values()][0] : null;
      land = M.plan(land, Object.assign({ kind: 'draw', id: '', name, ownerId: 'f1', points: [[0, 0], [80, 0], [80, 60], [0, 60]].map(([a, b]) => [40 + x * 80 + a, 40 + b]) }, known ? { circuitId: known.id } : { circuitName: '北道' })).next;
    }
    const map = await seatDock(load, model, land);
    model.play([[{ name: 'requestTools', input: { names: ['editAtlas'] } }], [{ name: 'editAtlas', input: { operations: ['甲州', '乙州'].map((x) => ({ kind: 'cell', id: x, ownerId: '乙部' })) } }], [end('划过去了')]]);
    await map.say('甲州、乙州划给乙部');
    play({ history: [[report('合。')]], balance: [[report('要紧。', [{ severity: '高', location: '1', issue: '一下少了两州', suggestion: '只划乙州' }])]] });
    await press(button(map.st.folio.acts, '会审'));
    await map.settled();
    check(heard[0].last.includes('1. 舆图「甲州」 归属：甲朝 → 乙部\\n2. 舆图「乙州」 归属：甲朝 → 乙部') && map.st.folio.sheet.seat([0])[0].find((e) => e.has('ag-mei'))?.textContent === '一下少了两州' && all(map.st.folio.box, (e) => e.has('ag-mei')).length === 1, '舆图上的几笔也写得清、挂得上');
    console.log('[smoke-workshop-newui-jury] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
