#!/usr/bin/env node
// 国师内核 · 差事的验收（opts.goals：宿主照草稿核差事，剧本工坊用；真的那一头在 ui/workshop/agent/charges.js，见 smoke-workshop-newui-proof.js）。
//   宿主带了它：任务表多一栏 accept，国师报上来的一字不少交给宿主，宿主退回的算没办完，差在哪、还要说的话都到得了国师耳朵里；
//   收尾前再请宿主核一遍，又不合了的不放行；
//   宿主没带（旧编辑器页）：任务表、回话、收尾都是原来的样子。
'use strict';
const assert = require('assert/strict'), path = require('path');
const WEB = path.resolve(__dirname, '..');
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['tm-agent-kernel.js', 'editor-authoring-agent.js']) require(path.join(WEB, f));
const A = globalThis.TM.AuthoringAgent, J = (v) => JSON.stringify(v);

const call = (name, input = {}) => ({ id: name + Math.random(), name, input }), finish = call('finish', { summary: '办完了' });
const todos = (...rows) => call('todoWrite', { todos: rows.map(([content, status, more]) => Object.assign({ content, status }, more)) });
const accept = [{ in: 'characters', more: 1 }], long = '把旧都的几位老臣一一写实：' + '籍贯、出身、行事、与主角的旧交都要有。'.repeat(8);
// 照本子念的模型，一回念一轮；记下每一回交到它手里的话与工具
async function run(rounds, more = {}, readOnly = {}) {
  const heard = [], given = [];
  let n = 0;
  const caller = (conversation, tools) => { heard.push(J(conversation)); given.push(tools); return Promise.resolve({ toolCalls: rounds[n++] || [finish] }); };
  const r = await A.runAuthoringLoop(A.makeDraft({ name: '小卷', characters: [{ id: 'c1', name: '甲' }] }), '照单子办', Object.assign({ noMemoryRecall: true, conventions: '', toolPacks: false, maxIterations: 9, maxTokens: 1e6, maxNoToolNudges: 0, caller }, more, readOnly));
  return { r, heard, given, spec: given[0].find((t) => t.name === 'todoWrite'), results: (name) => r.transcript.filter((t) => t.name === name).map((t) => t.result) };
}
let pass = 0;
async function test(name, fn) { await fn(); pass++; }

(async () => {
  await test('宿主带了验收', async () => {
    const got = [];
    const port = {
      // 头一回说办完的退回来，说差在哪；再报就认
      report(rows) {
        got.push(rows);
        const back = got.length === 2 ? [{ content: rows[0].content, lack: '眼下多 0 条' }] : [];
        return { todos: rows.map((t, i) => ({ content: t.content, status: back.length && !i ? 'in_progress' : t.status, activeForm: '' })), back, notes: got.length === 1 ? ['第二件还没写 accept'] : [] };
      },
      recheck: () => (got.length === 3 ? [{ content: long, lack: '眼下多 0 条，刚才又删了' }] : [])
    };
    const { r, heard, spec, results } = await run([
      [todos([long, 'in_progress', { accept, activeForm: '正在写' }], ['核年号', 'pending'])],
      [todos([long, 'completed'], ['核年号', 'completed']), finish],
      [todos([long, 'completed'], ['核年号', 'completed']), finish],
      [todos([long, 'completed'], ['核年号', 'completed']), finish]
    ], { goals: port });
    assert(spec.parameters.properties.todos.items.properties.accept, '任务表多一栏 accept');
    assert(got[0][0].content === long && got[0][0].accept === accept && got[0][0].activeForm === '正在写', '报上来的原样交给宿主，写得长的不截');
    assert(heard[1].includes('第二件还没写 accept'), '宿主要说的话国师听得到');
    const two = results('todoWrite')[1], ends = results('finish');
    assert(two.todos === 2 && two.notYet.length === 1 && two.notYet[0].endsWith('眼下多 0 条') && !/已自动清空/.test(two.message), '退回了一件：表没清空，差什么说得明白：' + J(two));
    assert(ends[0].errorCode === 'todos-pending' && ends.length === 3, '退回的算没办完，收不了尾');
    assert(ends[1].errorCode === 'todos-pending' && /刚才又删了/.test(ends[1].reason) && heard[3].includes('刚才又删了'), '收尾前再核一遍，又不合了的不放行，缘故告诉它：' + J(ends[1]));
    assert(r.finished && r.completion.status !== 'blocked' && !r.todos.length, '补上了就收得了尾');
  });
  await test('收尾时又不合了的，退回单子上', async () => {
    const { r } = await run([[todos(['甲事', 'completed']), finish], [finish], [finish]], { goals: { report: (rows) => ({ todos: rows, back: [], notes: [] }), recheck: () => [{ content: '甲事', lack: '没了' }] } });
    assert(!r.finished && r.stopReason === 'finishBlocked' && J(r.todos.map((t) => [t.content, t.status])) === J([['甲事', 'in_progress']]), '一直不合就停下，单子上写着没办完：' + J(r.todos));
  });
  await test('宿主没带', async () => {
    const { r, spec, results } = await run([[todos(['甲事', 'in_progress', { accept }])], [todos(['甲事', 'completed']), finish]]);
    assert(!('accept' in spec.parameters.properties.todos.items.properties) && !/accept/.test(J(spec)), '任务表还是原来那张');
    const said = results('todoWrite')[1];
    assert(!('notYet' in said) && !('notes' in said) && /已自动清空/.test(said.message) && r.finished, '说办完就办完：' + J(said));
  });
  console.log('[smoke-authoring-goals] PASS ' + pass + ' 项');
})().then(() => process.exit(0), (err) => { console.error('[smoke-authoring-goals] FAIL ' + (err && err.stack ? err.stack : err)); process.exit(1); });
