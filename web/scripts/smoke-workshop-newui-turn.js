#!/usr/bin/env node
// 新界面剧本工坊 · 国师的一轮话，从笺上呈到落笔，真跑（席是真的，国师核心是真的，只有模型是照本子念的假模型，走流式）。
//   一轮做完：步子折成一行、交上来就是结果的那几样不列；改动折子在，落笔后稿子变了、一笔可撤；
//   请教：在问题底下作答，点「答好了」就接着做，答的话真交到了模型手里，那张卡不能再点；
//   余额不足：席上说的是人话，给得出下一步，不是一串代号。
// 连同三样纯的：正写着的字怎么读出来（参数断断续续地到）、各种报错怎么说、国师随口写的一处在卷里是哪儿。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-turn] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, title) => ({ id, name, title, faction: '朝廷', alive: true, wuchangOverride: Object.assign({}, WC) });
const BOOK = () => ({
  id: 'sc-smoke-turn', name: '冒烟卷', dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎')],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }], parties: [{ id: 'p1', name: '清议党' }]
});

(async () => {
  installFakeDom();
  const model = installFakeModel(), { asked } = model;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-turn-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const { createReader, writingOf } = await load('ui/workshop/agent/writing.js');
    const { faultOf } = await load('ui/workshop/agent/faults.js');
    const { locate } = await load('ui/workshop/model/register.js');

    // ———— 正写着的字：参数七个字一截地到，读得出写的是谁、哪一格、写到哪 ————
    const r = createReader();
    const args = J({ path: 'characters', value: { id: 'c9', name: '丙', bio: '江左人，少孤贫，读书不辍；某年登第，累官至侍郎。', loyalty: 70 } });
    const at = args.indexOf('累官');
    for (let i = 0; i < at; i += 7) r.feed(args.slice(i, Math.min(i + 7, at)));
    const w = writingOf('applyPush', r, BOOK());
    check(/人物/.test(w.head) && w.head.includes('丙'), '看得出添的是人物「丙」：' + J(w));
    check(w.field === '小传' && w.text.endsWith('某年登第，'), '看得出写到小传哪几个字：' + J(w));

    // ———— 国师随口写的一处 ————
    const book = BOOK();
    check(J(locate(book, 'characters[1].title')) === J(['characters', 1, 'title']), '写着路径的照路径');
    check(J(locate(book, '党派·清议党')) === J(['parties', 0]), '写着名字的照名字：' + J(locate(book, '党派·清议党')));
    check(J(locate(book, 'characters[9].title')) === J(['characters']), '走不到底的退到走得到的那一层');
    check(locate(book, '说不清') === null, '认不出就是认不出');

    // ———— 报错怎么说（几家服务商的原话） ————
    const says = (status, message, extra) => faultOf(Object.assign(new Error(message), { status }, extra)).title;
    check(says(402, 'HTTP 402: {"error":{"message":"Insufficient Balance"}}') === '模型账户没钱了', '402');
    check(says(429, 'You exceeded your current quota, please check your plan and billing details.') === '模型账户没钱了', '429 而说的是额度：还是没钱');
    check(says(429, 'Rate limit reached for requests') === '调用太密，被限流了', '429');
    check(says(401, 'Incorrect API key provided') === 'Key 不对，或没有权限', '401');
    check(says(404, 'The model `x` does not exist or you do not have access to it.') === '没有这个模型', '404 而说的是模型');
    check(says(400, 'This model does not support function calling') === '这个模型不会用工具', '400 而说的是工具');
    check(says(503, 'Service Unavailable') === '模型服务那边出了毛病', '503');
    check(says(0, 'fetch failed', { cause: new TypeError('Failed to fetch') }) === '连不上模型', '断网');
    // 接口的原话（provider 挂在 cause.said 上）：只取说话的那一句，藏得再深也认得出说的是什么
    const told = (said, extra) => faultOf(Object.assign(new Error('API 流中返回错误'), { code: 'authoring-response-provider-error', cause: Object.assign(new Error('API 流中返回错误'), { said }) }, extra));
    const poor = told(J({ error: { message: '上游回话：' + '渠道一二三。'.repeat(40) + 'Insufficient balance', type: 'x' } }), { status: 400 });
    check(poor.title === '模型账户没钱了' && poor.raw.startsWith('上游回话：') && poor.raw.endsWith('balance'), '两百字开外才说没钱：' + J(poor));
    check(told('当前分组请求过于频繁').title === '调用太密，被限流了' && told('Overloaded', { status: 529 }).title === '模型服务那边出了毛病', '流里报的忙');
    check(told('内容审核未通过').title === '模型服务报了错' && told('内容审核未通过').raw === '内容审核未通过', '流里报的别的错：原话给看');
    check(faultOf(null).ways.length > 0 && faultOf('怪事').raw === '怪事', '没见过的错也有话说、有路走');

    // ———— 开席 ————
    const { dock, doc, st, say, settled, ui } = await seatDock(load, model, BOOK());

    // ———— 席心几行起手的话：改了稿子，话没变的原样不动（重写一遍，每改一笔都闪一下），变了的跟着变 ————
    const box = st.log.find((e) => e.has('ag-starts')), lines = () => box.children.map((b) => b.textContent);
    ui.chapter = 'peopleLineages';
    dock.refreshFocus();
    const was = box.children.slice();
    doc.set(['characters', 0, 'title'], '丞相');
    dock.refreshFocus();
    check(was.length > 3 && box.children.length === was.length && box.children.every((b, i) => b === was[i]), '改了一处官职，席心几行还是原来那几枚：' + J(lines()));
    doc.set(['characters', 0, 'bio'], '江左人，少孤贫，读书不辍，某年登第，累官至尚书，清正有声。');
    dock.refreshFocus();
    check(lines().includes('给 1 位补小传') && !lines().includes('给 2 位补小传'), '写好一篇小传，「给 2 位补小传」跟着改成一位：' + J(lines()));
    doc.undo(); doc.undo();
    ui.chapter = 'glance';

    // ———— 一轮做完 ————
    model.play([
      [{ think: '先看看名录。' }, { say: '先查一查。' }, { name: 'searchEntities', input: { collection: 'characters', query: '乙' } }],
      [{ name: 'todoWrite', input: { todos: [{ content: '改乙的头衔', status: 'in_progress' }] } }, { name: 'applyEdit', input: { path: 'characters.1.title', value: '尚书右仆射' } }],
      [{ name: 'todoWrite', input: { todos: [{ content: '改乙的头衔', status: 'completed' }] } }, { name: 'finish', input: { status: 'completed', summary: '乙升了一级。' } }]
    ]);
    let t = await say('把乙升一级');
    const trail = t.find((e) => e.has('ag-trail')), steps = all(trail, (e) => e.has('st')).map((e) => e.textContent);
    check(!trail.open && !trail.hidden && /做了 2 步/.test(trail.textContent), '做完了，步子折成一行：' + trail.children[0].textContent);
    check(steps.length === 2 && /查看|搜/.test(steps[0]) && /乙.*头衔.*尚书右仆射/.test(steps[1]), '任务单、收尾不算步子，步子说的是人话：' + J(steps));
    check(t.find((e) => e.has('ag-sum')).textContent.includes('乙升了一级'), '国师的收尾话摆在外面');
    check(doc.scenario.characters[1].title === '侍郎', '没落笔，稿子不动');
    button(t, '落笔').click();
    await until(() => doc.scenario.characters[1].title !== '侍郎', '落笔');
    check(doc.scenario.characters[1].title === '尚书右仆射', '落了笔，稿子就变了');
    doc.undo();
    check(doc.scenario.characters[1].title === '侍郎', '一笔撤得回');

    // ———— 请教，作答，接着做 ————
    model.play([[{ name: 'askClarification', input: { questions: ['放在朝中还是外放？', '要不要有党派？'] } }]]);
    t = await say('添一个人');
    const card = t.find((e) => e.has('ask')), boxes = all(card, (e) => e.tagName === 'TEXTAREA');
    check(boxes.length === 2, '一问一格');
    boxes[1].value = '归清议党';
    const n = asked.length;
    model.play([[{ name: 'applyPush', input: { path: 'characters', value: person('c3', '丙', '主事') } }], [{ name: 'finish', input: { status: 'completed', summary: '添了丙。' } }]]);
    button(card, '答好了').click();
    await until(() => asked.length > n, '答的话交出去');
    await settled();
    check(asked[n].includes('要不要有党派？') && asked[n].includes('归清议党'), '答的话交到了模型手里');
    check(card.has('settled') && boxes.every((b) => b.disabled) && !button(card, '答好了'), '答过的那张卡不能再点');
    check(st.work && st.work.entries.some((d) => J(d).includes('丙')), '接着做出来的改动在折子里');

    // ———— 余额不足 ————
    model.play([[{ fail: 402, message: 'Insufficient Balance' }]]);
    t = await say('再添一个');
    check(t.has('err') && /模型账户没钱了/.test(t.textContent) && button(t, '再试一次') && button(t, '换模型'), '说的是人话，给得出下一步：' + t.find((e) => e.has('fault'))?.textContent);

    console.log('[smoke-workshop-newui-turn] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
