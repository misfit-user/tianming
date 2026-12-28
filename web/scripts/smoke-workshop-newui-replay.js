#!/usr/bin/env node
// 新界面剧本工坊 · 旧话重画（web/ui/workshop/agent/{turn,replies,results,landed,ledger}.js 与席上的 recall）：
// 席上摆着的一行行、一样样都记成数据，存成文字再读回来照着画，还是原来那样。
//   各样都走一遍：落了的、放弃的、接着改就作废的、批了几步的计划、答了一半的请教、进谏、想上网查、审阅、问、讲解、体检、没做完、没跑成；
//   一层层的样子、字、勾了什么、写了什么都不差，早盖过的印不再盖一遍；过了时的钮，席上收掉了的，旧话里也没有；
//   重画的还使得上：撤得回、落得回，没落成的折子点得开，翻得到的地方照眼下的稿子翻，末一轮的「再试一次」接得上。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick, spoken, outline, unlike } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-replay] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, title) => ({ id, name, title, faction: '朝廷', alive: true, loyalty: 50, wuchangOverride: Object.assign({}, WC) });
const BOOK = () => ({
  id: 'sc-smoke-replay', name: '旧话卷', dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎'), person('c3', '丙', '主事')],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }]
});
const edit = (at, value) => ({ name: 'applyEdit', input: { path: at, value } });
const done = (summary) => [{ name: 'finish', input: { status: 'completed', summary } }];

(async () => {
  installFakeDom();
  const model = installFakeModel(), { asked } = model;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-replay-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const went = [], { dock, doc, st, say, settled } = await seatDock(load, model, BOOK(), { navigate: (to) => went.push(to) });
    const who = (i) => doc.scenario.characters[i], click = (box) => { box.checked = !box.checked; box.fire('change'); box.click(); };
    const land = async (t) => { button(t, '落笔').click(); await until(() => !st.folio, '落笔'); };
    // 按一枚钮，等国师把这一回做完
    const press = async (b) => { const n = asked.length; b.click(); await until(() => asked.length > n, '话交到模型手里'); await settled(); return all(st.log, (e) => e.has('ag-t')).pop(); };

    // ———— 各样都走一遍 ————
    model.play([
      [{ think: '先看看名录。' }, { say: '先查一查 **乙**。' }, { name: 'searchEntities', input: { collection: 'characters', query: '乙' } }],
      [{ name: 'todoWrite', input: { todos: [{ content: '改乙的头衔', status: 'in_progress' }] } }, { name: 'checkHistory', input: { facts: [{ claim: '甲某年登第', verdict: '确信' }, { claim: '乙官至尚书', verdict: '存疑', note: '史料不一' }] } }],
      [edit('characters.1.title', '尚书右仆射'), edit('characters.2.loyalty', 80), { name: 'recordConvention', input: { convention: '官名用旧称' } }],
      [{ name: 'todoWrite', input: { todos: [{ content: '改乙的头衔', status: 'completed' }] } }, ...done('乙升了一级，丙更忠心。')]
    ]);
    let t = await say('把乙升一级');
    click(all(t, (e) => e.has('ag-it')).find((e) => e.textContent.includes('丙')).find((e) => e.tagName === 'INPUT'));
    button(t, '记住').click();
    check(t.find((e) => e.has('job') && e.has('done')).textContent.startsWith('改乙的头衔'), '办讫的一件盖了讫');
    await land(t);
    model.play([[edit('characters.0.title', '太师')], done('甲做了太师。')]);
    t = await say('甲升太师');
    button(t, '放弃').click();
    model.play([[edit('characters.0.title', '太傅')], done('甲做了太傅。')]);
    await say('那就太傅');
    model.play([[edit('characters.2.title', '郎中')], done('丙也升了。')]);
    await land(await say('丙也升一级'));
    st.mode = 'plan';
    model.play([[{ name: 'proposePlan', input: { summary: '分三步。', steps: ['改甲的忠诚', '改乙的忠诚', '改丙的忠诚'] } }]]);
    t = await say('三位都改改');
    st.mode = 'review';
    click(all(t, (e) => e.tagName === 'INPUT')[1]);
    model.play([[edit('characters.0.loyalty', 60), edit('characters.2.loyalty', 70)], [{ name: 'todoWrite', input: { todos: ['改甲的忠诚', '改丙的忠诚'].map((content) => ({ content, status: 'completed' })) } }, ...done('改了两位。')]]);
    await land(await press(button(t, '照此动手')));
    model.play([[{ name: 'askClarification', input: { questions: ['放在朝中还是外放？', '要不要有党派？'] } }]]);
    t = await say('添一个人');
    const cell = all(t, (e) => e.tagName === 'TEXTAREA')[0];
    cell.value = '外放';
    cell.fire('input');
    model.play([[{ name: 'remonstrate', input: { concern: '年代不合。', severity: '史实', suggestion: '改作侍郎' } }]]);
    t = await say('先不添了，把乙改作宰相');
    model.play([[{ name: 'webFetch', input: { url: 'https://example.org/yi' } }], [edit('characters.1.title', '侍郎')], done('照建议改了。')]);
    const n = asked.length;
    button(t, '照建议改').click();
    await until(() => asked.length > n && all(st.log, (e) => e.has('web')).length, '问许不许上网');
    const pen = dock.el.find((e) => e.has('ag-in'));
    pen.value = '侍郎前头要带「权」字';
    pen.send('keydown', { key: 'Enter' });
    button(all(st.log, (e) => e.has('web')).pop(), '不许').click();
    await settled();
    t = all(st.log, (e) => e.has('ag-t')).pop();
    check(t.find((e) => e.has('you') && e.has('seen')).textContent.includes('权'), '半路插的话，国师看到了');
    await land(t);
    button(t, '撤回').click();
    await until(() => who(1).title === '尚书右仆射', '撤回');
    model.play([[{ name: 'submitReview', input: { summary: '尚可。', findings: [{ dimension: '史实', severity: '低', location: '说不清', issue: '年号含混', suggestion: '写明' }, { dimension: '平衡', severity: '高', location: 'characters[2]', issue: '丙太忠心', suggestion: '降一些' }] } }]]);
    t = await say('/审阅 看看人物');
    click(all(t, (e) => e.tagName === 'INPUT')[1]);
    model.play([[{ name: 'submitAnswer', input: { answer: '丙最忠心。' } }]]);
    await say('/问 谁最忠心');
    model.play([[{ name: 'submitExplanation', input: { summary: '一卷小书。', points: [{ topic: '处境', detail: '朝中三人。' }] } }]]);
    await say('/讲解');
    dock.say('/体检', { send: true });
    const checkups = () => all(st.log, (e) => e.has('ag-card') && e.has('check')), year = () => all(checkups().pop(), (e) => e.tagName === 'LI').find((e) => e.textContent.includes('开局年份'));
    await until(() => checkups().length === 1, '体检');
    button(year(), '补上').click();
    await until(() => /补上了/.test(year().textContent), '照补');
    check(doc.scenario.gameSettings.startYear === 1000, '照补：开局设置里写上了年份');
    model.play([[edit('characters.丁.title', '主事')], done('好了'), done('好了'), done('好了')]);
    t = await say('丁也升一级');
    check(button(t, '接着做') && button(t, '重来') && /没写成/.test(t.textContent) && /想收尾，被拦下.*×3/.test(t.textContent), '没做完的卡上说得出哪一笔没写成，给得出两条路：' + t.find((e) => e.has('left'))?.textContent);
    model.play([[edit('characters.0.title', '少保'), edit('characters.丁.title', '主事')], done('好了'), done('好了'), done('好了')]);
    t = await say('甲、丁都升一级');
    button(t, '放弃').click();
    check(!button(t, '接着做') && !button(t, '重来'), '折子都放弃了，「接着做」也收掉');
    model.play([[{ fail: 402, message: 'Insufficient Balance' }]]);
    await say('再改一回');
    check(!button(st.log, '接着做'), '另交办了一件，先前「没做完」的钮就收掉');

    // ———— 照记着的重画 ————
    const shown = () => spoken(st.log), faces = () => shown().map((e) => outline(e)), was = faces(), kinds = st.rows.flatMap((r) => (r.res || []).map((x) => x.k));
    const want = ['sum', 'facts', 'conv', 'landed', 'shelved', 'plan', 'ask', 'remon', 'web', 'review', 'explain', 'check', 'left', 'fault'];
    check(want.every((k) => kinds.includes(k)), '各样都走到了：还差 ' + J(want.filter((k) => !kinds.includes(k))));
    const rows = JSON.parse(JSON.stringify(st.rows));
    button(dock.el, '新话').click();
    await until(() => !st.rows.length, '新话');
    dock.recall(rows);
    spoken(st.log);
    await tick(20);
    const now = faces();
    check(now.length === was.length, '一句不多，一轮不少：' + now.length + ' / ' + was.length);
    was.forEach((a, i) => { const no = unlike(a, now[i]); check(!no, '第 ' + (i + 1) + ' 样重画得不一样，' + no); });
    check(all(st.log, (e) => e.has('stamp')).length > 0 && shown().every((e) => e.has('past')), '印还在，不再盖一遍');

    // ———— 重画的还使得上 ————
    const cards = (cls) => all(st.log, (e) => e.has(cls)), notes = () => cards('ag-landed').map((e) => e.children[0].textContent.replace(/\s/g, ''));
    check(J(notes().map((x) => x.slice(0, 2))) === J(['已落', '已落', '已落', '撤回']) && cards('ag-landed')[0].textContent.includes('没要的 1 处留在外面'), '落了的四笔都在，撤了的那笔还是撤了的：' + J(notes()));
    const fold = (e) => { const d = e.find((x) => x.has('ag-past')); d.open = true; d.fire('toggle'); return d; };
    const shelf = cards('ag-shelved').map(fold);
    check(shelf.length === 3 && cards('ag-shelved')[0].textContent.includes('放弃了') && /头衔/.test(shelf[0].textContent) && /尚书.*太师/.test(shelf[0].textContent) && /太傅/.test(shelf[1].textContent), '放弃的、作废的，折子还点得开：' + J(shelf.map((d) => d.textContent)));
    const first = fold(cards('ag-landed')[0]);
    await until(() => first.children[1].children.length, '账上那一笔');
    check(/乙.*头衔/.test(first.textContent) && !/忠诚/.test(first.textContent), '落了的照账上那一笔画，没要的不在里头：' + first.textContent);
    button(cards('ag-landed')[2], '撤回').click();
    await until(() => who(0).loyalty === 50, '撤回');
    check(who(2).loyalty === 50 && notes()[2].startsWith('撤回了'), '旧话里的一笔撤得回：' + J([who(2).loyalty, notes()[2]]));
    button(cards('ag-landed')[2], '落回去').click();
    await until(() => who(0).loyalty === 60, '落回去');
    check(who(2).loyalty === 70 && notes()[2].startsWith('已落笔'), '撤了又落得回：' + J([who(2).loyalty, notes()[2]]));
    went.length = 0;
    doc.remove(['characters', 0], '删去甲');
    button(cards('review')[0], '人物')?.click();
    check(went.length === 1 && went[0].sel[1] === 1, '说的是丙：前头删了一位，仍翻到丙那里：' + J(went));
    doc.remove(['gameSettings'], '删去开局设置');
    dock.say('/体检', { send: true });
    await until(() => checkups().length === 2, '再体检');
    doc.set(['gameSettings'], { startYear: 1001 }, '自己写上');
    doc.set(['startYear'], 1001, '卷首也改了');
    const edits = doc.editCount();
    button(year(), '补上').click();
    await until(() => /已经不用补了/.test(year().textContent), '照补');
    check(doc.editCount() === edits && doc.scenario.gameSettings.startYear === 1001, '单子出了以后你自己改过的，不拿旧单子上的盖回去');
    const ask = cards('ask')[0];
    check(ask.has('settled') && all(ask, (e) => e.tagName === 'TEXTAREA')[0].value === '外放' && !button(ask, '答好了'), '答了一半又另说了别的：写着的字还在，不再收');
    model.play([[edit('characters.0.title', '侍中')], done('改了。')]);
    t = await press(button(cards('fault')[0], '再试一次'));
    check(asked[asked.length - 1].includes('再改一回') && button(t, '落笔') && !button(cards('fault')[0], '再试一次'), '末一轮没跑成的，「再试一次」交的还是那句话；试过了，旧的钮就收掉');

    // ———— 审阅没跑成：再试的还是审阅，不去续前头那件没做完的 ————
    const broke = [{ fail: 402, message: 'Insufficient Balance' }];
    model.play([[edit('characters.0.title', '中书令')], broke]);
    await say('再改一回头衔');
    check(st.recovery, '改到一半没跑成，接得上');
    model.play([broke]);
    t = await say('/审阅 再看看人物');
    model.play([[{ name: 'submitReview', input: { summary: '没什么。', findings: [] } }]]);
    await press(button(t, '再试一次'));
    check(asked[asked.length - 1].includes('再看看人物') && cards('review').length === 2, '再试的还是那一回审阅');

    // ———— 过些日子重开这一卷再翻：人没了、账也清了一笔 ————
    model.play([[edit('characters.0.title', '少师'), edit('characters.丁.title', '主事')], done('好了'), done('好了'), done('好了')]);
    t = await say('最后改一回');
    button(t, '放弃').click();
    const late = JSON.parse(JSON.stringify(st.rows));
    late.flatMap((r) => r.res || []).find((x) => x.k === 'landed').id = '清掉了的';
    const { createDoc } = await load('ui/workshop/model/doc.js'), sheet = JSON.parse(JSON.stringify(doc.scenario));
    sheet.characters = sheet.characters.filter((c) => c.name !== '丙');
    dock.setDoc(createDoc(sheet));
    dock.recall(late);
    spoken(st.log);
    await until(() => notes()[3].startsWith('撤回了'), '照账认出撤了的那一笔');
    check(notes().slice(0, 3).every((x) => x.startsWith('已落笔')), '落着的、撤了的，都照账上说：' + J(notes()));
    check(!button(st.log, '接着做'), '末一轮的折子当时就放弃了：「接着做」不再冒出来');
    check(!button(cards('review')[0], '人物') && /丙太忠心/.test(cards('review')[0].textContent), '说的那个人已不在稿上：话还在，不给翻');
    check(!cards('ag-landed')[0].find((e) => e.has('ag-back') && !e.hidden) && cards('ag-landed')[1].find((e) => e.has('ag-back') && !e.hidden), '账上清掉了的那一笔，不说撤得回；别的照旧');
    console.log('[smoke-workshop-newui-replay] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
