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

const WEB = path.resolve(__dirname, '..');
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

// 假模型：照本子一轮轮念。每轮几样：{ think } 思索、{ say } 说话、{ name, input } 调工具、{ fail: 码, message } 出错
const asked = [];   // 每回交到模型手里的话
let script = [];
function reply(url, init) {
  const body = JSON.parse(init.body), items = script.shift() || [{ name: 'finish', input: { status: 'completed', summary: '好了' } }];
  asked.push(J(body.messages));
  const bad = items.find((x) => x.fail);
  if (bad) return new Response(J({ error: { message: bad.message } }), { status: bad.fail, headers: { 'content-type': 'application/json' } });
  const frame = (delta, end) => 'data: ' + J({ id: 'm', object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: end || null }] }) + '\n\n';
  let out = frame({ role: 'assistant', content: '' }), n = -1;
  const cut = (s, size) => s.match(new RegExp('[^]{1,' + size + '}', 'g')) || [];
  for (const x of items) {
    if (x.think) for (const s of cut(x.think, 5)) out += frame({ reasoning_content: s });
    if (x.say) for (const s of cut(x.say, 5)) out += frame({ content: s });
    if (x.name) {
      n++;
      out += frame({ tool_calls: [{ index: n, id: 'c' + asked.length + '_' + n, type: 'function', function: { name: x.name, arguments: '' } }] });
      for (const s of cut(J(x.input), 7)) out += frame({ tool_calls: [{ index: n, function: { arguments: s } }] });
    }
  }
  out += frame({}, items.some((x) => x.name) ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n';
  return new Response(out, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

(async () => {
  installFakeDom();
  localStorage.setItem('tm_api', J({ url: 'http://model.test/v1', key: 'k', model: 'm' }));
  globalThis.fetch = async (url, init) => reply(url, init);
  // 国师的几件脚本先装好（浏览器里由内核桥按需装）；舆图引擎装不上，这一支不动舆图；没有本机库，改动账记在内存里
  for (const f of ['tm-agent-kernel.js', 'tm-ai-request-options.js', 'tm-authoring-extensions.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js', 'editor-authoring-agent-ledger.js', 'editor-authoring-agent-web.js']) require(path.join(WEB, f));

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
    check(faultOf(null).ways.length > 0 && faultOf('怪事').raw === '怪事', '没见过的错也有话说、有路走');

    // ———— 开席 ————
    const { createDock } = await load('ui/workshop/agent/dock.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const doc = createDoc(BOOK());
    const api = { session: { doc, ui: { chapter: 'glance', key: new Map(), sub: new Map(), sel: new Map() } }, notice() {}, confirm: async () => true, navigate() {}, focus() {}, toggleDock() {} };
    const dock = await createDock(api);
    document.body.append(dock.el);
    dock.setDoc(doc);
    const st = api.session.agent, all = (el, fn, out = []) => { for (const c of el.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };
    const settled = async () => { for (let i = 0; i < 600; i++) { await new Promise((ok) => setTimeout(ok, 5)); if (!st.run && !dock.el.find((e) => e.has('stop'))) return; } throw new Error('一轮没停下来'); };
    const say = async (text) => { const n = asked.length; dock.say(text, { send: true }); for (let i = 0; i < 600 && asked.length === n; i++) await new Promise((ok) => setTimeout(ok, 5)); await settled(); return all(st.log, (e) => e.has('ag-t')).pop(); };
    const button = (el, label) => el.find((e) => e.tagName === 'BUTTON' && e.textContent.startsWith(label));

    // ———— 一轮做完 ————
    script = [
      [{ think: '先看看名录。' }, { say: '先查一查。' }, { name: 'searchEntities', input: { collection: 'characters', query: '乙' } }],
      [{ name: 'todoWrite', input: { todos: [{ content: '改乙的头衔', status: 'in_progress' }] } }, { name: 'applyEdit', input: { path: 'characters.1.title', value: '尚书右仆射' } }],
      [{ name: 'todoWrite', input: { todos: [{ content: '改乙的头衔', status: 'completed' }] } }, { name: 'finish', input: { status: 'completed', summary: '乙升了一级。' } }]
    ];
    let t = await say('把乙升一级');
    const trail = t.find((e) => e.has('ag-trail')), steps = all(trail, (e) => e.has('st')).map((e) => e.textContent);
    check(!trail.open && !trail.hidden && /做了 2 步/.test(trail.textContent), '做完了，步子折成一行：' + trail.children[0].textContent);
    check(steps.length === 2 && /查看|搜/.test(steps[0]) && /乙.*头衔.*尚书右仆射/.test(steps[1]), '任务单、收尾不算步子，步子说的是人话：' + J(steps));
    check(t.find((e) => e.has('ag-sum')).textContent.includes('乙升了一级'), '国师的收尾话摆在外面');
    check(doc.scenario.characters[1].title === '侍郎', '没落笔，稿子不动');
    button(t, '落笔').click();
    for (let i = 0; i < 100 && doc.scenario.characters[1].title === '侍郎'; i++) await new Promise((ok) => setTimeout(ok, 5));
    check(doc.scenario.characters[1].title === '尚书右仆射', '落了笔，稿子就变了');
    doc.undo();
    check(doc.scenario.characters[1].title === '侍郎', '一笔撤得回');

    // ———— 请教，作答，接着做 ————
    script = [[{ name: 'askClarification', input: { questions: ['放在朝中还是外放？', '要不要有党派？'] } }]];
    t = await say('添一个人');
    const card = t.find((e) => e.has('ask')), boxes = all(card, (e) => e.tagName === 'TEXTAREA');
    check(boxes.length === 2, '一问一格');
    boxes[1].value = '归清议党';
    const n = asked.length;
    script = [[{ name: 'applyPush', input: { path: 'characters', value: person('c3', '丙', '主事') } }], [{ name: 'finish', input: { status: 'completed', summary: '添了丙。' } }]];
    button(card, '答好了').click();
    for (let i = 0; i < 600 && asked.length === n; i++) await new Promise((ok) => setTimeout(ok, 5));
    await settled();
    check(asked[n].includes('要不要有党派？') && asked[n].includes('归清议党'), '答的话交到了模型手里');
    check(card.has('settled') && boxes.every((b) => b.disabled) && !button(card, '答好了'), '答过的那张卡不能再点');
    check(st.work && st.work.entries.some((d) => J(d).includes('丙')), '接着做出来的改动在折子里');

    // ———— 余额不足 ————
    script = [[{ fail: 402, message: 'Insufficient Balance' }]];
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
