'use strict';
// 新界面剧本工坊几支冒烟共用：国师席真开起来——席是真的，国师核心是真的，只有模型是照本子念的假模型（走流式，参数断断续续地到）。
// 先装好假文档（workshop-fake-dom.js 的 installFakeDom）再用。
const path = require('path');

const WEB = path.resolve(__dirname, '..', '..');
const J = (v) => JSON.stringify(v);
const tick = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

// → { asked, gone, play(rounds) }：asked 是每回交到模型手里的话；gone 不走流的那几问里，那头半路不等了的是第几问；rounds 一轮一轮念，每轮几样：{ think } 思索、{ say } 说话、
// { name, input } 调工具、{ fail: 码, message } 出错、{ usage } 末了报的用量；前三样可带 slow：一截截地到，隔几毫秒一截；{ hold } 先停这么久。本子念完了就收尾。
// 几处同时来问的（会审），本子写成一个函数：(这一问的 messages, 第几问) → 这一轮
function installFakeModel() {
  const asked = [], gone = [];
  let script = [];
  function reply(url, init) {
    const body = JSON.parse(init.body), items = (typeof script === 'function' ? script(body.messages, asked.length) : script.shift()) || [{ name: 'finish', input: { status: 'completed', summary: '好了' } }];
    asked.push(J(body.messages));
    const bad = items.find((x) => x.fail);
    if (bad) return new Response(J({ error: { message: bad.message } }), { status: bad.fail, headers: { 'content-type': 'application/json' } });
    if (!body.stream) {   // 不走流的（压前情）：等够了，一份整的交回；那头不等了就作罢
      const calls = items.filter((x) => x.name).map((x, i) => ({ id: 'c' + asked.length + '_' + i, type: 'function', function: { name: x.name, arguments: J(x.input) } }));
      const whole = () => new Response(J({ id: 'm', choices: [{ index: 0, message: { role: 'assistant', content: items.map((x) => x.say || '').join(''), tool_calls: calls }, finish_reason: calls.length ? 'tool_calls' : 'stop' }], usage: (items.find((x) => x.usage) || {}).usage }), { status: 200, headers: { 'content-type': 'application/json' } });
      return Promise.race([tick(items.reduce((n, x) => n + (x.hold || 0), 0)).then(whole), new Promise((_, no) => init.signal && init.signal.addEventListener('abort', () => { gone.push(asked.length); no(new DOMException('不等了', 'AbortError')); }))]);
    }
    const frame = (delta, end) => 'data: ' + J({ id: 'm', object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: end || null }] }) + '\n\n';
    const out = [[frame({ role: 'assistant', content: '' }), 0]], told = items.find((x) => x.usage);
    let n = -1;
    const cut = (s, size) => s.match(new RegExp('[^]{1,' + size + '}', 'g')) || [];
    for (const x of items) {
      const add = (delta) => out.push([frame(delta), x.slow || 0]);
      if (x.hold) out.push(['', x.hold]);
      if (x.think) for (const s of cut(x.think, 5)) add({ reasoning_content: s });
      if (x.say) for (const s of cut(x.say, 5)) add({ content: s });
      if (x.name) {
        n++;
        add({ tool_calls: [{ index: n, id: 'c' + asked.length + '_' + n, type: 'function', function: { name: x.name, arguments: '' } }] });
        for (const s of cut(J(x.input), 7)) add({ tool_calls: [{ index: n, function: { arguments: s } }] });
      }
    }
    out.push([frame({}, items.some((x) => x.name) ? 'tool_calls' : 'stop') + (told ? 'data: ' + J({ id: 'm', choices: [], usage: told.usage }) + '\n\n' : '') + 'data: [DONE]\n\n', 0]);
    const slow = out.some((x) => x[1]) && new ReadableStream({ async start(c) {
      try { for (const [s, ms] of out) { if (ms) await tick(ms); c.enqueue(new TextEncoder().encode(s)); } c.close(); } catch (_err) { /* 那头不听了 */ }
    } });
    return new Response(slow || out.map((x) => x[0]).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }
  localStorage.setItem('tm_api', J({ url: 'http://model.test/v1', key: 'k', model: 'm' }));
  globalThis.fetch = async (url, init) => reply(url, init);
  // 国师的几件脚本先装好（浏览器里由内核桥按需装）；舆图引擎装不上，要动舆图的自己先装好（见 smoke-workshop-newui-marks.js）；没有本机库，改动账记在内存里
  for (const f of ['tm-agent-kernel.js', 'tm-ai-request-options.js', 'tm-authoring-extensions.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js', 'editor-authoring-agent-ledger.js', 'editor-authoring-agent-web.js']) require(path.join(WEB, f));
  return { asked, gone, play(rounds) { script = rounds; } };
}

// 选文件夹时浏览器给的那种文件：带着它在夹里的路
const inFolder = (at, body) => { const f = new File([body], at.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: at }); return f; };

// 底下所有合意的元素
const all = (el, fn, out = []) => { for (const c of el.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };
const button = (el, label) => el.find((e) => e.tagName === 'BUTTON' && e.textContent.startsWith(label));
async function until(fn, what, tries = 600) {
  for (let i = 0; i < tries; i++) { if (fn()) return; await tick(); }
  throw new Error('等不到：' + what);
}

// 席上说过的各样，依先后。旧话没排全的，先把前头的都翻出来；问候、隔开日子的线不算
function spoken(log) {
  const more = () => log.children.find((e) => e.has('ag-earlier') && !e.hidden);
  while (more()) more().click();
  return log.children.filter((e) => !['ag-empty', 'ag-day', 'ag-earlier'].some((c) => e.has(c)));
}

// 开一席。load：workshop-fake-dom.js 的 copyModules 给的；book：一卷稿子；shell：外壳上要替换的几样
// → { dock, doc, st（席上的状态）, say(话) → 这一轮的那一格, attach(…一份份资料), folder(…一个文件夹里的各份), settled() }
async function seatDock(load, model, book, shell = {}) {
  const { createDock } = await load('ui/workshop/agent/dock.js'), { createDoc } = await load('ui/workshop/model/doc.js');
  const doc = createDoc(book);
  const api = Object.assign({ session: { doc, book: book.id, ui: { chapter: 'glance', key: new Map(), sub: new Map(), sel: new Map() } }, el: document.createElement('div'), notice() {}, confirm: async () => true, navigate() {}, focus() {}, toggleDock() {}, paintChrome() {}, renderMain() {} }, shell);
  const dock = await createDock(api);
  document.body.append(dock.el);
  dock.setDoc(doc);
  const st = api.session.agent;
  const settled = () => until(() => !st.run && !dock.el.find((e) => e.has('stop')), '一轮停下来', 2000);
  async function say(text) {
    const n = model.asked.length;
    dock.say(text, { send: true });
    await until(() => model.asked.length > n, '话交到模型手里');
    await settled();
    return all(st.log, (e) => e.has('ag-t')).pop();
  }
  // 从附资料的钮上选几份进来（[名, 字或字节, 类型]），等收完；folder：选一个文件夹，一份一份 [夹里的路, 字或字节]
  async function pick(box, files) { box.files = files; box.fire('change'); await until(() => !dock.el.find((e) => e.has('wet')), '资料收完'); }
  const attach = (...files) => pick(dock.el.find((e) => e.tagName === 'INPUT' && e.attrs.get('type') === 'file'), files.map(([name, body, type = '']) => new File([body], name, { type })));
  const folder = (...files) => pick(dock.el.find((e) => e.tagName === 'INPUT' && e.attrs.has('webkitdirectory')), files.map(([at, body]) => inFolder(at, body)));
  return { dock, doc, st, say, attach, folder, settled, session: api.session, ui: api.session.ui };
}

// 一块摆成什么样，一行一层：标签、类名、字，藏没藏、开没开、勾没勾、能不能按。两处画的是不是一个样，比它就知道。
// 藏着的不往里看；折着的旧折子点开才画，只看折着的那一行；专名底下的线不算（认名照的是眼下的稿子）；.past 只管免去盖印的动静
function outline(el, depth = 0, out = []) {
  const pad = '  '.repeat(depth), src = el.getAttribute('src');
  out.push(pad + el.tagName.toLowerCase() + el.className.split(/\s+/).filter((c) => c && c !== 'past').sort().map((c) => '.' + c).join('') + ['hidden', 'disabled', 'checked', 'open'].filter((k) => el[k]).map((k) => '[' + k + ']').join('')
    + (el.value ? ' = ' + el.value : '') + (el.title ? ' ~ ' + el.title : '') + (src ? ' @ ' + src.length + src.slice(-12) : ''));
  if (el.hidden) return out;
  let words = '';
  const say = () => { if (words) out.push(pad + '  「' + words + '」'); words = ''; };
  for (const c of el.has('ag-past') ? el.childNodes.slice(0, 1) : el.childNodes) {
    if (c.nodeType === 3 || c.has('ag-ming')) words += c.textContent; else { say(); outline(c, depth + 1, out); }
  }
  say();
  return out;
}
// 两份样子头一处不同在哪儿；一样 → ''
function unlike(a, b) { const i = a.findIndex((x, n) => x !== b[n]); return i < 0 && a.length === b.length ? '' : '第 ' + (i < 0 ? a.length : i) + ' 行：' + J(a.slice(Math.max(0, i - 2), i + 2)) + ' ≠ ' + J(b.slice(Math.max(0, i - 2), i + 2)); }

module.exports = { installFakeModel, seatDock, inFolder, all, button, until, tick, spoken, outline, unlike };
