#!/usr/bin/env node
'use strict';
// 接口不收的参数：真请求层、真循环，假接口照各家的规矩、各家的原话退回。改掉点了名的那一样重发，改了就通的往后一开头便照着来。
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const sources = ['tm-ai-request-options.js', 'tm-agent-kernel.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js'].map((f) => [f, fs.readFileSync(path.join(__dirname, '..', f), 'utf8')]);
const cfg = { url: 'https://api.vendor.invalid/v1', key: 'synthetic-only', model: 'thinks-first', temp: .7 };
const tools = [{ name: 'finish', parameters: { type: 'object' } }];
const refuse = (message, status = 400) => new Response(JSON.stringify({ error: { message, type: 'invalid_request_error' } }), { status });
const call = (name, input) => ({ id: name, type: 'function', function: { name, arguments: JSON.stringify(input) } });
const reply = (calls, reason = 'tool_calls', content = '') => new Response(JSON.stringify({ choices: [{ message: { content, tool_calls: calls }, finish_reason: reason }] }));
const sse = (o) => new Response('data: ' + JSON.stringify(o) + '\n\ndata: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
const done = () => reply([call('finish', { summary: '办完了' })]);

// 一个接口：rule(请求体, 第几问) 给得出回话就用它，给不出就算收下、调一次 finish
function open(rule) {
  const sent = [], c = { console: { log() {}, warn() {}, error() {} }, URL, Date, Math, JSON, Promise, Map, Set, WeakMap, AbortController, TextDecoder, TextEncoder, Uint8Array, Response, ReadableStream, Headers,
    setTimeout: (fn, ms) => setTimeout(fn, ms <= 30000 ? 0 : ms), clearTimeout,
    fetch: async (_url, init) => { const b = JSON.parse(init.body); assert(sent.push(b) < 60, '没完没了地问'); return (await rule(b, sent.length)) || done(); } };
  c.window = c;
  vm.createContext(c);
  for (const [f, s] of sources) vm.runInContext(s, c, { filename: f });
  const aa = c.TM.AuthoringAgent;
  return { aa, sent, ask: (opts = {}) => aa.callWithTools([{ role: 'user', text: '把话说全' }], tools, { cfg, maxTok: 4000, maxRetries: 0, retryBaseMs: 1, ...opts }),
    run: (opts = {}) => aa.runAuthoringLoop(aa.makeDraft({ name: '隔离' }), '核验', { cfg, noMemoryRecall: true, conventions: '', maxTokens: 1e6, ...opts }) };
}
// 新的推理模型：上限换了名字，温度不许动
const reasoning = (b) => (b.max_tokens != null ? refuse("Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.")
  : b.temperature != null ? refuse("Unsupported value: 'temperature' does not support 0.7 with this model. Only the default (1) value is supported.") : null);

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.error('FAIL ' + name + '\n' + e.stack); } }
(async () => {
  await test('上限换了名字、温度不许动：逐样改过来，话和工具一样不少；下一问一开头就对', async () => {
    const f = open(reasoning), r = await f.ask();
    assert.equal(r.toolCalls[0].name, 'finish');
    assert.equal(r.fallback, undefined);
    assert.equal(f.sent.length, 3);
    const [first, , last] = f.sent;
    assert.deepEqual(last, { model: first.model, messages: first.messages, tools: first.tools, tool_choice: 'auto', max_completion_tokens: 4000 });
    await f.ask();
    assert.equal(f.sent.length, 4);
    assert.deepEqual(f.sent[3], last);
  });
  await test('记的是这个接口上的这个模型：换一个模型，照原样问', async () => {
    const f = open((b) => (b.model === cfg.model ? reasoning(b) : null));
    await f.ask();
    f.sent.length = 0;
    await f.ask({ cfg: { ...cfg, model: 'plain' } });
    assert.deepEqual([f.sent.length, f.sent[0].max_tokens, f.sent[0].temperature], [1, 4000, .7]);
  });
  await test('中转层层包着的报错，点名的那一句在两百字开外，也认得', async () => {
    const f = open((b) => (b.max_tokens != null ? new Response(JSON.stringify({ error: { message: 'Provider returned error', code: 400, metadata: { provider: 'x'.repeat(160), raw: "{\"error\":{\"message\":\"Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.\"}}" } } }), { status: 400 }) : null));
    assert.equal((await f.ask()).toolCalls.length, 1);
    assert.equal(f.sent[1].max_completion_tokens, 4000);
  });
  await test('一问里碰上好几样：读不了图、不认边写边看、不许动温度——改过的不再碰，回话上都记着', async () => {
    const f = open((b) => (b.stream ? refuse('stream is not supported here') : JSON.stringify(b).includes('image_url') ? refuse('this model does not support image input') : b.temperature != null ? refuse('temperature is fixed for this model') : b.max_tokens > 8192 ? refuse('max_tokens must be at most 8192') : null));
    const look = (opts) => f.aa.callWithTools([{ role: 'user', text: '看这张图', images: ['data:image/png;base64,AAAA'] }], tools, { cfg, maxTok: 4000, maxRetries: 0, ...opts }), r = await look({ stream: true });
    assert.deepEqual([r.toolCalls.length, r.imagesOff, r.streamOff, r.fallback], [1, 'blind', true, undefined]);
    assert.equal(f.sent.length, 4);
    assert(f.sent.slice(1).every((b) => !('stream' in b)), '不认边写边看，改过一回就不再试');
    f.sent.length = 0;
    const again = await look({ maxTok: 16000 });
    assert.deepEqual([again.imagesOff, f.sent.map((b) => b.max_tokens)], ['blind', [16000, 8192]], '记得它读不了图，这回又收了上限：图没看成的话照样带回');
  });
  await test('非得明说要流式的中转：改参数时照旧明说，不从头再碰', async () => {
    const f = open((b) => (!b.stream ? sse({ choices: [] }) : b.temperature != null ? refuse('temperature is fixed for this model')
      : sse({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, ...call('finish', { summary: '办完了' }) }] }, finish_reason: 'tool_calls' }] }))), r = await f.ask();
    assert.deepEqual([r.toolCalls.length, r.explicitStream, f.sent.map((b) => !!b.stream)], [1, true, [false, true, true]]);
  });
  await test('回话收坏了只重取一次：当中改过参数，也不多给', async () => {
    const f = open((b, n) => (n !== 2 ? new Response('{"choices":[{"message"') : refuse('temperature is fixed for this model')));
    await assert.rejects(f.ask(), (e) => e.retriesExhausted === true);
    assert.equal(f.sent.length, 3);
  });
  await test('只有温度不许动的（Kimi）：上限的名字不动；边写边看照旧', async () => {
    const f = open((b) => (b.temperature != null ? refuse('invalid temperature: only 1 is allowed for this model') : null));
    const r = await f.ask({ stream: true });
    assert.equal(r.toolCalls.length, 1);
    assert.equal(r.streamOff, undefined);
    assert.deepEqual([f.sent.length, f.sent[1].max_tokens, f.sent[1].stream], [2, 4000, true]);
  });
  for (const words of [
    'Invalid max_tokens value, the valid range of max_tokens is [1, 8192]',
    '<400> InternalError.Algo.InvalidParameter: Range of max_tokens should be [1, 8192]',
    'max_tokens must be between 1 and 8192',
    'max_tokens is too large: 16000. This model supports at most 8192 completion tokens, whereas you provided 16000.',
    'max_tokens: 16000 > 8192, which is the maximum allowed number of output tokens for this model',
    '`max_tokens` must be less than or equal to `8192`, the maximum value for `max_tokens` is less than the `context_window` for this model',
    'The parameter `max_tokens` specified in the request is not valid: integer above maximum value, expected a value <= 8192, but got 16000 instead.',
    'max_tokens (16000) exceeds the limit of 8192',
    'max_tokens 参数非法：最大值为8192',
    'max_tokens 不能超过 8192'
  ]) await test('一回写不了那么长，照它报的数收一收，往后不再报大：' + words, async () => {
    const f = open((b) => (b.max_tokens > 8192 ? refuse(words) : null)), r = await f.ask({ maxTok: 16000 });
    assert.equal(r.toolCalls.length, 1);
    assert.equal(r.responseInfo.maxTokens, 8192);
    await f.ask({ maxTok: 16000 });
    await f.ask({ maxTok: 3000 });
    assert.deepEqual(f.sent.map((b) => b.max_tokens), [16000, 8192, 8192, 3000]);
  });
  await test('Gemini 自家的接口：上限写在另一处，报的数「不含」', async () => {
    const f = open((b) => (b.generationConfig.maxOutputTokens > 8192
      ? refuse('Unable to submit request because it has a maxOutputTokens value of 16000 but the supported range is from 1 (inclusive) to 8193 (exclusive). Update the value and try again.')
      : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ functionCall: { name: 'finish', args: { summary: '办完了' } } }] }, finishReason: 'STOP' }] })))), gemini = { ...cfg, url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-old' };
    assert.equal((await f.ask({ cfg: gemini, maxTok: 16000 })).toolCalls[0].name, 'finish');
    assert.deepEqual(f.sent.map((b) => b.generationConfig.maxOutputTokens), [16000, 8192]);
  });
  await test('报错里带的错误码、模型名里的数，不当成上限', async () => {
    const f = open((b) => (b.max_tokens ? refuse('code 1210, glm-4-9b: max_tokens 不合法，请查文档 2024') : null));
    await assert.rejects(f.ask({ maxTok: 16000 }));
    assert(f.sent.every((b) => b.max_tokens === 16000));
  });
  await test('422 也算；不带工具的那条退路上同样改', async () => {
    const f = open((b) => (b.temperature != null ? refuse('[{"loc":["body","temperature"],"msg":"Extra inputs are not permitted"}]', 422) : b.tools ? null : reply([], 'stop', '{"tool_calls":[{"name":"finish","input":{"summary":"办完了"}}]}')));
    const r = await f.ask({ textToolFallback: true });
    assert.equal(r.toolCalls[0].name, 'finish');
    assert.deepEqual(f.sent.map((b) => [b.temperature, 'tools' in b]), [[.7, false], [undefined, false]]);
  });
  await test('对话装不下，不是哪个参数不收：不去动上限，原样交给外头压前情', async () => {
    const f = open(() => refuse("'max_tokens' or 'max_completion_tokens' is too large: 16000. This model's maximum context length is 8192 tokens and your request has 4000 input tokens (16000 > 8192 - 4000)."));
    await assert.rejects(f.ask({ maxTok: 16000 }), (e) => e.overflow === true);
    assert.equal(f.sent.length, 1);
  });
  await test('照它报的数收了还不收：不纠缠', async () => {
    const f = open(() => refuse('max_tokens must be at most 8192'));
    await assert.rejects(f.ask({ maxTok: 16000 }));
    assert.deepEqual(f.sent.map((b) => b.max_tokens), [16000, 8192, 8192]);
  });
  await test('改了也不通：问几回就停，什么也不记', async () => {
    let shut = true;
    const f = open((b) => (shut ? refuse("'temperature' and everything else is wrong today") : null));
    await assert.rejects(f.ask(), /temperature/);
    assert(f.sent.length <= 4, '问了 ' + f.sent.length + ' 回');
    shut = false;
    f.sent.length = 0;
    await f.ask();
    assert.deepEqual([f.sent.length, f.sent[0].temperature], [1, .7]);
  });
  await test('开着思考不许带 tool_choice 的：头一问改过，一轮里往后几问都不再碰壁', async () => {
    const f = open((b, n) => (b.tool_choice !== undefined ? refuse('Thinking mode does not support this tool_choice') : n < 5 ? reply([call('listGaps', { n })]) : null));
    const r = await f.run();
    assert(r.finished);
    assert.deepEqual(f.sent.map((b) => b.tool_choice), ['auto', undefined, undefined, undefined, undefined]);
    assert(f.sent.every((b) => b.tools.length));
    assert.equal(r.metrics.httpRequests, 5);
  });
  await test('光想就用完了篇幅的模型：头一轮翻倍重问，下一轮起头就给够，再不够还留着一档', async () => {
    let need = 5000;
    const f = open((b) => (b.max_tokens < need ? reply([], 'length') : null)), starts = [];
    const once = async (opts) => { const at = f.sent.length, r = await f.run(opts); assert(r.finished); starts.push(f.sent.slice(at).map((b) => b.max_tokens)); };
    await once();
    await once();
    need = 16000;
    await once();
    await once();
    await once({ maxTok: 12000 });
    await once({ cfg: { ...cfg, model: 'another' } });
    assert.deepEqual(starts, [[3000, 6000], [6000], [6000, 12000, 16000], [8000, 16000], [12000, 16000], [3000, 6000, 16000]]);
  });
  await test('试连：先想后写的模型不再错报成「不会用工具」；真想不完的照实说', async () => {
    let need = 1500;
    const f = open((b) => (b.max_tokens < need ? reply([], 'length') : reply([call('ping', { ok: true })])));
    assert.equal((await f.aa.testConnection({ cfg })).ok, true);
    need = 1e6;
    const r = await f.aa.testConnection({ cfg });
    assert.equal(r.ok, false);
    assert.match(r.detail, /连得上.*篇幅/);
    const g = open((b) => reasoning(b) || reply([call('ping', { ok: true })]));
    assert.equal((await g.aa.testConnection({ cfg })).ok, true);
  });
  console.log(pass + ' PASS, ' + fail + ' FAIL');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e.stack); process.exitCode = 1; });
