'use strict';
// 新界面剧本工坊几支冒烟共用：国师席真开起来——席是真的，国师核心是真的，只有模型是照本子念的假模型（走流式，参数断断续续地到）。
// 先装好假文档（workshop-fake-dom.js 的 installFakeDom）再用。
const path = require('path');

const WEB = path.resolve(__dirname, '..', '..');
const J = (v) => JSON.stringify(v);
const tick = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

// → { asked, play(rounds) }：asked 是每回交到模型手里的话；rounds 一轮一轮念，每轮几样：{ think } 思索、{ say } 说话、
// { name, input } 调工具、{ fail: 码, message } 出错。本子念完了就收尾
function installFakeModel() {
  const asked = [];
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
  localStorage.setItem('tm_api', J({ url: 'http://model.test/v1', key: 'k', model: 'm' }));
  globalThis.fetch = async (url, init) => reply(url, init);
  // 国师的几件脚本先装好（浏览器里由内核桥按需装）；舆图引擎装不上，要动舆图的自己先装好（见 smoke-workshop-newui-marks.js）；没有本机库，改动账记在内存里
  for (const f of ['tm-agent-kernel.js', 'tm-ai-request-options.js', 'tm-authoring-extensions.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js', 'editor-authoring-agent-ledger.js', 'editor-authoring-agent-web.js']) require(path.join(WEB, f));
  return { asked, play(rounds) { script = rounds; } };
}

// 底下所有合意的元素
const all = (el, fn, out = []) => { for (const c of el.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };
const button = (el, label) => el.find((e) => e.tagName === 'BUTTON' && e.textContent.startsWith(label));
async function until(fn, what) {
  for (let i = 0; i < 600; i++) { if (fn()) return; await tick(); }
  throw new Error('等不到：' + what);
}

// 开一席。load：workshop-fake-dom.js 的 copyModules 给的；book：一卷稿子；shell：外壳上要替换的几样
// → { dock, doc, st（席上的状态）, say(话) → 这一轮的那一格, settled() }
async function seatDock(load, model, book, shell = {}) {
  const { createDock } = await load('ui/workshop/agent/dock.js'), { createDoc } = await load('ui/workshop/model/doc.js');
  const doc = createDoc(book);
  const api = Object.assign({ session: { doc, book: book.id, ui: { chapter: 'glance', key: new Map(), sub: new Map(), sel: new Map() } }, el: document.createElement('div'), notice() {}, confirm: async () => true, navigate() {}, focus() {}, toggleDock() {}, paintChrome() {}, renderMain() {} }, shell);
  const dock = await createDock(api);
  document.body.append(dock.el);
  dock.setDoc(doc);
  const st = api.session.agent;
  const settled = () => until(() => !st.run && !dock.el.find((e) => e.has('stop')), '一轮停下来');
  async function say(text) {
    const n = model.asked.length;
    dock.say(text, { send: true });
    await until(() => model.asked.length > n, '话交到模型手里');
    await settled();
    return all(st.log, (e) => e.has('ag-t')).pop();
  }
  return { dock, doc, st, say, settled, ui: api.session.ui };
}

module.exports = { installFakeModel, seatDock, all, button, until, tick };
