#!/usr/bin/env node
'use strict';
// 国师的「细想」「快写」：真请求层、真循环，对面是照各家规矩收、照各家说法退的假接口。
//   同一句「细想」，各家各有各的写法；接口不收的当场去掉、记住、说一声；半路才开始思考的，前头几步缺的那一格补得上。
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const sources = ['tm-ai-request-options.js', 'tm-agent-kernel.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js'].map((f) => [f, fs.readFileSync(path.join(__dirname, '..', f), 'utf8')]);
const no = (message, status = 400, param) => new Response(JSON.stringify({ error: { message, param } }), { status });
const args = { summary: '办完了' };
// 三路接口各自的回话：calls 是 [名, 参数]，think 是给看的思索
const reply = {
  chat: (calls, more = {}) => ({ choices: [{ message: { content: '', tool_calls: calls.map(([name, input], i) => ({ id: name + i, type: 'function', function: { name, arguments: JSON.stringify(input) } })), ...more }, finish_reason: 'tool_calls' }] }),
  claude: (calls) => ({ content: calls.map(([name, input], i) => ({ type: 'tool_use', id: name + i, name, input })), stop_reason: 'tool_use' }),
  gemini: (calls) => ({ candidates: [{ content: { parts: calls.map(([name, input]) => ({ functionCall: { name, args: input } })) }, finishReason: 'STOP' }] }),
  fresh: (calls) => ({ object: 'response', status: 'completed', output: calls.map(([name, input], i) => ({ type: 'function_call', id: 'f' + i, call_id: name + i, name, arguments: JSON.stringify(input) })) })
};
const wireOf = (url) => (/anthropic/.test(url) ? 'claude' : /generativelanguage.*:generateContent/.test(url) ? 'gemini' : /\/responses$/.test(url) ? 'fresh' : 'chat');

// answer(b 送来的, 第几问, 走的哪一路) → 回话 | 空的：照样办完
function open(answer = () => null) {
  const sent = [];
  const c = { console: { log() {}, warn() {}, error() {} }, URL, Date, Math, JSON, Promise, Map, Set, WeakMap, AbortController, TextDecoder, TextEncoder, Uint8Array, Response, ReadableStream, Headers,
    setTimeout: (fn, ms) => setTimeout(fn, ms <= 30000 ? 0 : 4000), clearTimeout,
    fetch: async (url, init) => {
      const b = JSON.parse(init.body), wire = wireOf(url);
      assert(sent.push(b) < 60, '没完没了地问');
      return answer(b, sent.length, wire) || new Response(JSON.stringify(reply[wire]([['finish', args]])));
    } };
  c.window = c;
  vm.createContext(c);
  for (const [f, s] of sources) vm.runInContext(s, c, { filename: f });
  const aa = c.TM.AuthoringAgent, said = [];
  return { aa, sent, said,
    call: (cfg, opts) => aa.callWithTools([{ role: 'user', text: '办' }], [{ name: 'finish', description: '收尾', parameters: { type: 'object', properties: { summary: { type: 'string' } } } }], { cfg: { key: 'k', temp: .7, ...cfg }, ...opts }),
    run: (cfg, opts = {}) => aa.runAuthoringLoop(aa.makeDraft({ name: '原名', labels: [] }), '改个名', { cfg: { key: 'k', temp: .7, ...cfg }, noMemoryRecall: true, conventions: '', maxTokens: 1e6, blockingChecks: [], onText: (t) => said.push(t), ...opts }) };
}
// 送去的里头，管思考的那几样
const mind = (b) => JSON.parse(JSON.stringify({ thinking: b.thinking, output_config: b.output_config, effort: b.reasoning_effort, reasoning: b.reasoning, enable: b.enable_thinking, google: b.generationConfig && b.generationConfig.thinkingConfig }));
const RELAY = 'https://relay.invalid/v1', CLAUDE = 'https://api.anthropic.com', GOOGLE = 'https://generativelanguage.googleapis.com/v1beta';
const flip = (t) => ({ thinking: { type: t } }), show = { type: 'adaptive', display: 'summarized' };

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.error('FAIL ' + name + '\n' + e.stack); } }
(async () => {
  // [接口, 模型, 细想送什么, 快写送什么]；写着一句话的，是说不通的缘由里的几个字
  const HOUSES = [
    [CLAUDE, 'claude-opus-5-6', { thinking: show, output_config: { effort: 'high' } }, { output_config: { effort: 'low' } }],
    [CLAUDE, 'claude-sonnet-4-6', { thinking: { type: 'adaptive' }, output_config: { effort: 'high' } }, { output_config: { effort: 'low' } }],
    [CLAUDE, 'claude-haiku-4-5-20251001', '接不了', {}], [CLAUDE, 'claude-opus-4-20250514', '接不了', {}],
    [GOOGLE, 'gemini-3.8-flash', { google: { thinkingLevel: 'high' } }, { google: { thinkingLevel: 'low' } }],
    [GOOGLE, 'gemini-2.5-flash', { google: { thinkingBudget: -1 } }, { google: { thinkingBudget: 0 } }], [GOOGLE, 'gemini-2.5-pro', { google: { thinkingBudget: -1 } }, { google: { thinkingBudget: 128 } }],
    [GOOGLE, 'gemini-2.0-flash', '不先想', {}], [GOOGLE + '/openai', 'gemini-3.8-flash', { effort: 'high' }, { effort: 'low' }],
    ['https://api.openai.com/v1', 'gpt-6-sol', { effort: 'high' }, { effort: 'low' }], ['https://api.openai.com/v1', 'gpt-4o', '不先想', {}], ['https://api.openai.com/v1', 'gpt-5-chat-latest', '不先想', {}],
    ['https://api.deepseek.com/v1', 'deepseek-chat', flip('enabled'), flip('disabled')], [RELAY, 'deepseek-ai/DeepSeek-V4', flip('enabled'), flip('disabled')], [RELAY, 'deepseek-r1', {}, '省不掉'],
    ['https://ark.cn-beijing.volces.com/api/v3', 'ep-20260101-abcde', flip('enabled'), flip('disabled')], [RELAY, 'doubao-seed-2-pro', flip('enabled'), flip('disabled')],
    ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3.6-plus', { enable: true }, { enable: false }], ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'glm-5', { enable: true }, { enable: false }],
    [RELAY, 'qwen3-max', { enable: true }, { enable: false }], [RELAY, 'qwen2.5-72b-instruct', '不先想', {}], [RELAY, 'qwen3-235b-a22b-thinking-2507', {}, '省不掉'],
    ['https://api.siliconflow.cn/v1', 'Pro/deepseek-ai/DeepSeek-V4', { enable: true }, { enable: false }],
    ['https://open.bigmodel.cn/api/paas/v4', 'glm-4.7', flip('enabled'), flip('disabled')], ['https://open.bigmodel.cn/api/paas/v4', 'glm-5.4', { effort: 'high' }, { effort: 'low' }], ['https://open.bigmodel.cn/api/paas/v4', 'glm-4-plus', '不先想', {}],
    ['https://api.moonshot.cn/v1', 'kimi-k2.6', flip('enabled'), flip('disabled')], ['https://api.moonshot.cn/v1', 'kimi-k3', { effort: 'high' }, { effort: 'low' }], ['https://api.moonshot.cn/v1', 'moonshot-v1-128k', '不先想', {}],
    ['https://openrouter.ai/api/v1', 'anthropic/claude-opus-5.6', { reasoning: { effort: 'high' } }, { reasoning: { effort: 'low' } }], [RELAY, 'claude-opus-5-6', { effort: 'high' }, { effort: 'low' }], [RELAY, 'claude-sonnet-4-5', '接不了', {}],
    [RELAY, '自家起的名', { effort: 'high' }, { effort: 'low' }]
  ];
  await test('同一句「细想」「快写」，照接口和模型各说各的；说不通的不送，讲得出缘由', async () => {
    for (const [url, model, deep, quick] of HOUSES) for (const [depth, want] of [['deep', deep], ['quick', quick]]) {
      const f = open(), at = model + ' ' + depth, why = f.aa.depths({ url, model })[depth], r = await f.call({ url, model }, { depth });
      assert.equal(r.toolCalls[0].name, 'finish', at); assert.equal(f.sent.length, 1, at);
      assert.deepEqual(mind(f.sent[0]), typeof want === 'string' ? {} : want, at);
      if (typeof want === 'string') {
        const plain = open(); await plain.call({ url, model });
        assert.deepEqual(f.sent, plain.sent, at + '：一样也不多送'); assert(why.includes(want) && r.depthOff === why, at + '：' + why);
      } else assert(!why && !r.depthOff, at + '：' + why);
    }
  });
  await test('典章里点明了协议的，照那一种说', async () => {
    for (const [thinkingProtocol, want] of [['deepseek', flip('enabled')], ['qwen', { enable: true }], ['openrouter', { reasoning: { effort: 'high' } }], ['openai', { effort: 'high' }]]) {
      const f = open(); await f.call({ url: RELAY, model: 'qwen3-max', thinkingProtocol }, { depth: 'deep' });
      assert.deepEqual(mind(f.sent[0]), want, thinkingProtocol);
    }
  });
  await test('没说「细想」「快写」：典章里的思考开关照旧；说了，就只照这一句，不叠着', async () => {
    const f = open(), cfg = { url: RELAY, model: 'gemini-3.8-flash', thinking: true };
    await f.call(cfg); await f.call(cfg, { depth: 'quick' });
    assert.deepEqual([f.sent[0].extra_body.google.thinking_config, mind(f.sent[0])], [{ thinking_level: 'high' }, {}]);
    assert.deepEqual([f.sent[1].extra_body, mind(f.sent[1])], [undefined, { effort: 'low' }]);
  });
  await test('接口点名不收：当场去掉接着办，说一声，只说一遍；记住了，另一档不受牵连', async () => {
    const f = open((b, n) => (b.enable_thinking === true ? no('Value error, current model does not support parameter `enable_thinking`. (code: 20015)') : n < 4 ? new Response(JSON.stringify(reply.chat([['applyPush', { path: 'labels', value: { name: '第' + n } }]]))) : null));
    const cfg = { url: 'https://api.siliconflow.cn/v1', model: 'some-model' }, r = await f.run(cfg, { depth: 'deep' });
    assert(r.finished && r.draft.labels.length === 2); assert.deepEqual(f.sent.map((b) => [b.enable_thinking, !!b.tools]), [[true, true], [undefined, true], [undefined, true], [undefined, true]]);
    assert.deepEqual(f.said.filter((t) => t.includes('细想')), ['（「细想」没用上：接口退回过，不收这一样。照模型自己的来…）']);
    assert.deepEqual({ ...f.aa.depths({ ...cfg }) }, { deep: '接口退回过，不收这一样', quick: '' });
  });
  await test('试接口带着这一档去试：接口通不通是一回事，这一档收不收，试过就知道', async () => {
    const f = open((b, _n, wire) => (b.reasoning_effort ? no('unknown field', 422) : new Response(JSON.stringify(reply[wire]([['ping', { ok: true }]])))));
    const cfg = { key: 'k', url: RELAY, model: '自家起的名' }, t = await f.aa.testConnection({ cfg, depth: 'deep' });
    assert(t.ok, t.detail); assert.deepEqual(f.sent.map((b) => b.reasoning_effort), ['high', undefined]); assert(f.aa.depths(cfg).deep.includes('接口退回过'));
  });
  await test('没说清为什么退的：先疑到它头上，去掉就通；不是它，照样退到把调用写成文字；本就没添什么的，不白问一回', async () => {
    const f = open((b) => (b.reasoning_effort ? no('Bad Request') : null)), r = await f.run({ url: RELAY, model: 'm' }, { depth: 'quick' });
    assert(r.finished); assert.deepEqual(f.sent.map((b) => [b.reasoning_effort, !!b.tools]), [['low', true], [undefined, true]]);
    for (const [model, tries] of [['m', [true, true, false]], ['gpt-4o', [true, false]]]) {
      const g = open((b) => (b.tools ? no('Bad Request') : new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ tool_calls: [{ name: 'finish', input: args }] }) }, finish_reason: 'stop' }] })))), s = await g.run({ url: RELAY, model }, { depth: 'quick' });
      assert(s.finished); assert.deepEqual(g.sent.map((b) => !!b.tools), tries, model);
    }
  });
  await test('OpenAI：带着工具细想要走新接口，过去了照样细想；中转没有新的一路，细想用不上，快写不提', async () => {
    const strict = (has) => (b, _n, wire) => (wire === 'fresh' ? (has ? null : no('Not Found', 404)) : b.tools && b.reasoning_effort !== 'none' ? no("Function tools with reasoning_effort are not supported for gpt-6-sol in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.") : null);
    const f = open(strict(true)), cfg = { url: RELAY, model: 'gpt-6-sol' };
    assert((await f.run(cfg, { depth: 'deep' })).finished); assert.deepEqual(f.sent.map((b) => b.reasoning_effort || b.reasoning.effort), ['high', 'high']); assert.equal(f.said.filter((t) => t.includes('没用上')).length, 0);
    for (const [depth, told] of [['deep', 1], ['quick', 0]]) {
      const g = open(strict(false)), r = await g.run(cfg, { depth });
      assert(r.finished); assert.equal(g.sent.at(-1).reasoning_effort, 'none'); assert(g.sent.at(-1).tools); assert.equal(g.said.filter((t) => t.includes('一边想一边用工具')).length, told);
    }
  });
  await test('新接口点名不收这一档：只去掉这一样，新接口照走', async () => {
    const f = open((b, _n, wire) => (wire === 'chat' ? no('This model is only supported in v1/responses and not in v1/chat/completions.', 404) : b.reasoning.effort ? no("Unsupported value: 'low' is not supported with the 'gpt-5.4-pro' model. Supported values are: 'medium', 'high', and 'xhigh'.", 400, 'reasoning.effort') : null));
    const r = await f.run({ url: RELAY, model: 'gpt-5.4-pro' }, { depth: 'quick' });
    assert(r.finished); assert.deepEqual(f.sent.map((b) => (b.input ? '新 ' + (b.reasoning.effort || '') : '老')), ['老', '新 low', '新 ']); assert.equal(f.said.filter((t) => t.includes('「快写」没用上')).length, 1);
  });
  await test('话说到一半才要它细想：前头几步没有思考可带，补上一格，不退到老办法；有的原样带着', async () => {
    const f = open((b, n) => {
      const on = b.thinking && b.thinking.type === 'enabled', steps = (b.messages || []).filter((m) => m.tool_calls);
      if (on && steps.some((m) => !m.reasoning_content)) return no('The `reasoning_content` in the thinking mode must be passed back to the API.');
      return new Response(JSON.stringify(reply.chat(n === 1 || n === 4 ? [['applyPush', { path: 'labels', value: { name: '第' + n } }]] : [['finish', args]], on ? { reasoning_content: '想过' + n } : {})));
    }), cfg = { url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' };
    const a = await f.run(cfg, { depth: 'quick' }), b = await f.run(cfg, { depth: 'deep', priorConversation: JSON.parse(JSON.stringify(a.conversation)) });
    assert(a.finished && b.finished); assert(f.sent.every((x) => x.tools)); assert.equal(f.sent.length, 5);
    assert.deepEqual(f.sent.at(-1).messages.filter((m) => m.tool_calls).map((m) => m.reasoning_content), [' ', ' ', '想过4']);
  });
  await test('细想的，想的也占篇幅：起头八千，写不下放到一万六、三万二；平常照旧', async () => {
    const cut = () => new Response(JSON.stringify({ choices: [{ message: { content: '……' }, finish_reason: 'length' }] }));
    for (const [depth, rooms] of [['deep', [8000, 16000, 32000]], [undefined, [3000, 6000, 16000]]]) {
      const f = open(cut), r = await f.run({ url: RELAY, model: 'm' }, { depth });
      assert.equal(r.stopReason, 'outputLimit'); assert.deepEqual(f.sent.map((b) => b.max_tokens), rooms);
    }
  });
  console.log(`authoring depth: ${pass} PASS, ${fail} FAIL`); process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
