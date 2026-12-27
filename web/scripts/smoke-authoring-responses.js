#!/usr/bin/env node
'use strict';
// 国师走 OpenAI 的新接口（/v1/responses）：真请求层、真循环，对面是一个照 OpenAI 开发包里的类型、社区里贴出来的报错行事的假接口，新旧两个都在。
//   老接口：不收 max_tokens 与温度；带着工具又没写明不思考的，退回，话里写着该去哪一路；有的模型老接口上干脆没有。
//   新接口：没见过的格子不收；每件调用都要有回话；思考的回执须是它发的那一段，后头紧跟着的也须是当初那一样。
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const sources = ['tm-ai-request-options.js', 'tm-agent-kernel.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js'].map((f) => [f, fs.readFileSync(path.join(__dirname, '..', f), 'utf8')]);
const HOST = 'https://api.openai.com/v1', gpt = { url: HOST, key: 'synthetic-only', model: 'gpt-5.6-sol', temp: .7 };
const no = (message, status = 400) => new Response(JSON.stringify({ error: { message, type: 'invalid_request_error', param: null, code: null } }), { status });
const KNOWN = ['model', 'input', 'instructions', 'max_output_tokens', 'temperature', 'tools', 'tool_choice', 'store', 'include', 'reasoning', 'stream'];

// play：一问一轮，每轮挨着写：'想' 是一段思考，别的字是它说的话，[名, 参数] 是一件调用。
// how：only 只开在新接口；none 中转没有新接口；always 不思考也不行；sour 回执解不开；plain 不是推理模型；cut 写到一半：full 篇幅满了 fail 出了错 off 断了 bare 少了末一件就说完了；thin 末一件里不写内容；open 说完了不挂断
function open(play, how = {}) {
  const sent = [], sealed = new Map(), rounds = [...play];
  let n = 0;
  const round = () => rounds.shift() || ['想', ['finish', { summary: '办完了' }]];
  const usage = { input_tokens: 900, input_tokens_details: { cached_tokens: 600, cache_write_tokens: 200 }, output_tokens: 50, output_tokens_details: { reasoning_tokens: 30 }, total_tokens: 950 };
  function old(b) {
    if (how.only) return no('This model is only supported in v1/responses and not in v1/chat/completions.', 404);
    if (b.max_tokens != null) return no("Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.");
    if (b.temperature != null) return no("Unsupported value: 'temperature' does not support 0.7 with this model. Only the default (1) value is supported.");
    if (b.tools && (how.always || b.reasoning_effort !== 'none')) return no(`Function tools with reasoning_effort are not supported for ${b.model} in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.`);
    const calls = round().filter((x) => Array.isArray(x)).map(([name, input]) => ({ id: 'call_' + (++n), type: 'function', function: { name, arguments: JSON.stringify(input) } }));
    const message = b.tools ? { role: 'assistant', content: null, tool_calls: calls } : { role: 'assistant', content: JSON.stringify({ tool_calls: calls.map((c) => ({ name: c.function.name, input: JSON.parse(c.function.arguments) })) }) };
    return new Response(JSON.stringify({ choices: [{ index: 0, message, finish_reason: 'stop' }] }));
  }
  function wrong(b) {
    const odd = Object.keys(b).find((k) => !KNOWN.includes(k)), given = new Set(b.input.filter((x) => x.type === 'function_call_output').map((x) => x.call_id)), asked = new Set();
    if (odd) return `Unknown parameter: '${odd}'.`;
    if (b.temperature != null) return "Unsupported parameter: 'temperature' is not supported with this model.";
    if (b.store !== false) return '存了';
    if ((b.tools || []).some((t) => t.type !== 'function' || t.strict !== false || !t.name || !t.parameters)) return "Missing required parameter: 'tools[0].name'.";
    if (how.plain && b.reasoning?.summary) return "Unsupported parameter: 'reasoning.summary' is not supported with this model.";
    if (how.plain && b.include?.length) return 'Encrypted content is not supported with this model.';
    for (const [i, x] of b.input.entries()) {
      if (x.type === 'reasoning') {
        const next = b.input[i + 1] || {}, mine = sealed.get(x.encrypted_content);
        if (how.sour || !mine) return `The encrypted content ${x.encrypted_content.slice(0, 6)}... could not be verified. Reason: Encrypted content could not be decrypted or parsed.`;
        if (mine !== (next.call_id || next.phase)) return `Item '${x.id}' of type 'reasoning' was provided without its required following item.`;
      } else if (x.type === 'function_call') { asked.add(x.call_id); JSON.parse(x.arguments); if (!given.has(x.call_id)) return `No tool output found for function call ${x.call_id}.`; }
      else if (x.type === 'function_call_output') { if (!asked.has(x.call_id) || typeof x.output !== 'string') return `No tool call found for function call output with call_id ${x.call_id}.`; }
      else if (!['user', 'assistant'].includes(x.role)) return `Invalid value: '${x.type}'.`;
    }
    return '';
  }
  function fresh(b) {
    if (how.none) return no('Invalid URL (POST /v1/responses)', 404);
    const bad = wrong(b);
    if (bad) return no(bad);
    const output = round().map((x) => Array.isArray(x) ? { type: 'function_call', id: 'fc_' + (++n), call_id: 'call_' + n, name: x[0], arguments: JSON.stringify(x[1]), status: 'completed' }
      : x === '想' ? { type: 'reasoning', id: 'rs_' + (++n), summary: [{ type: 'summary_text', text: '掂量一番' }], encrypted_content: 'gAAAA' + n } : { type: 'message', id: 'msg_' + (++n), role: 'assistant', phase: 'commentary', status: 'completed', content: [{ type: 'output_text', text: x, annotations: [] }] });
    output.forEach((x, i) => { if (x.type === 'reasoning') sealed.set(x.encrypted_content, output[i + 1].call_id || output[i + 1].phase); });
    const whole = { id: 'resp_' + n, object: 'response', status: 'completed', error: null, incomplete_details: null, output, usage };
    if (how.cut === 'full') Object.assign(whole, { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } });
    if (!b.stream) return new Response(JSON.stringify(whole));
    const frames = [{ type: 'response.created', response: { ...whole, status: 'in_progress', output: [] } }];
    output.forEach((item, output_index) => {
      const at = { item_id: item.id, output_index }, two = (type, s, more = {}) => [s.slice(0, 7), s.slice(7)].forEach((delta) => frames.push({ type, ...at, ...more, delta }));
      frames.push({ type: 'response.output_item.added', output_index, item: { ...item, ...(item.arguments ? { arguments: '', status: 'in_progress' } : {}) } });
      if (item.type === 'reasoning') two('response.reasoning_summary_text.delta', item.summary[0].text, { summary_index: 0 });
      if (item.type === 'message') two('response.output_text.delta', item.content[0].text, { content_index: 0 });
      if (item.type === 'function_call') { two('response.function_call_arguments.delta', item.arguments); frames.push({ type: 'response.function_call_arguments.done', ...at, arguments: item.arguments }); }
      frames.push({ type: 'response.output_item.done', output_index, item });
    });
    frames.push({ type: how.cut === 'full' ? 'response.incomplete' : how.cut === 'fail' ? 'response.failed' : 'response.completed', response: how.thin ? { ...whole, output: [] } : whole });
    if (how.cut === 'off' || how.cut === 'bare') frames.pop();
    const raw = new TextEncoder().encode(frames.map((f, i) => `event: ${f.type}\ndata: ${JSON.stringify({ sequence_number: i, ...f })}\n\n`).join('') + (how.cut === 'bare' ? 'data: [DONE]\n\n' : ''));
    let i = 0;
    return new Response(new ReadableStream({ pull(c) { if (i < raw.length) c.enqueue(raw.slice(i, i += 611)); else if (!how.open) c.close(); else return new Promise(() => {}); } }), { headers: { 'content-type': 'text/event-stream' } });
  }
  const c = { console: { log() {}, warn() {}, error() {} }, URL, Date, Math, JSON, Promise, Map, Set, WeakMap, AbortController, TextDecoder, TextEncoder, Uint8Array, Response, ReadableStream, Headers,
    setTimeout: (fn, ms) => setTimeout(fn, ms <= 30000 ? 0 : 4000), clearTimeout,   // 等不来收尾的，四秒就算超时
    fetch: async (url, init) => {
      const b = JSON.parse(init.body); assert(sent.push({ way: url.replace(/^.*\/v1\//, ''), b }) < 60, '没完没了地问');
      assert.equal(init.headers.Authorization, 'Bearer ' + gpt.key);
      return url === HOST + '/chat/completions' ? old(b) : url === HOST + '/responses' ? fresh(b) : no('Not Found', 404);
    } };
  c.window = c;
  vm.createContext(c);
  for (const [f, s] of sources) vm.runInContext(s, c, { filename: f });
  const aa = c.TM.AuthoringAgent;
  return { aa, sent, ways: () => sent.map((s) => s.way).join(' '), run: (opts = {}, cfg = gpt) => aa.runAuthoringLoop(aa.makeDraft({ name: '原名', characters: [{ id: 'c1', name: '甲' }] }), '改个名', { cfg, noMemoryRecall: true, conventions: '', maxTokens: 1e6, maxNoToolNudges: 0, blockingChecks: [], ...opts }) };
}
const long = '一段长长的话。'.repeat(500);
const steps = [['想', '先把名字改了', ['applyEdit', { path: 'name', value: '新名' }], '想', ['applyEdit', { path: 'overview', value: long }]], [['listGaps', {}]], ['想', ['applyEdit', { path: 'characters.0.name', value: '乙' }]]];
const done = (r) => [r.finished, r.draft.name, r.draft.overview, r.draft.characters[0].name], DONE = [true, '新名', long, '乙'];
const live = { stream: true, onDelta() {} }, ask = [{ name: 'finish', description: '收尾', parameters: { type: 'object', properties: { summary: { type: 'string' } } } }];

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.error('FAIL ' + name + '\n' + e.stack); } }
(async () => {
  for (const [way, opts] of [['边写边看', live], ['整段地取', {}]]) await test(way + '：老接口不许边想边用工具，照它说的换到新接口办完；往后一开头就走新的，回执也都对得上', async () => {
    const f = open(steps), r = await f.run(opts);
    assert.deepEqual(done(r), DONE); assert.equal(f.ways(), 'chat/completions '.repeat(3) + 'responses responses responses responses');
    const last = f.sent.at(-1).b.input;
    assert.deepEqual(Array.from(last.slice(1), (x) => x.type || x.role + ':' + x.content), ['reasoning', 'assistant:先把名字改了', 'function_call', 'reasoning', 'function_call', 'function_call_output', 'function_call_output', 'function_call', 'function_call_output', 'reasoning', 'function_call', 'function_call_output']);
    f.sent.length = 0;
    const more = await f.run({ ...opts, priorConversation: JSON.parse(JSON.stringify(r.conversation)) });   // 存过、再取出来的那一席话，接着说
    assert(more.finished); assert.equal(f.ways(), 'responses');
  });
  await test('边写边看：思索、说的话、哪一件工具、写到哪里，一样样报出来', async () => {
    const f = open(steps), seen = [], args = {};
    await f.aa.callWithTools([{ role: 'user', text: '办' }], ask, { cfg: gpt, stream: true, onDelta: (d) => { if (d.kind === 'reset') seen.length = 0; else if (d.kind === 'args') args[d.index] = (args[d.index] || '') + d.text; else seen.push(d.kind + (d.kind === 'tool' ? d.index + d.name : d.text)); } });
    assert.deepEqual(seen, ['think掂量一番', 'text先把名字改了', 'tool2applyEdit', 'think掂量一番', 'tool4applyEdit']);
    assert.deepEqual(Object.entries(args).map(([i, s]) => [i, JSON.parse(s).value]), [['2', '新名'], ['4', long]]);
  });
  await test('用量照报：读缓存、写缓存各是多少，发过去的总数里已经含着它们', async () => {
    const r = await open(steps).aa.callWithTools([{ role: 'user', text: '办' }], ask, { cfg: gpt }), u = r.usage;
    assert.deepEqual([u.inputTokens, u.outputTokens, u.cacheReadTokens, u.cacheWriteTokens, u.inputIncludesCache], [900, 50, 600, 200, true]);
  });
  await test('老接口上没有这个模型：也照它说的换过去；试接口试得通', async () => {
    const f = open(steps, { only: true }), r = await f.run(live);
    assert.deepEqual(done(r), DONE); assert.equal(f.ways(), 'chat/completions' + ' responses'.repeat(4 + 1));   // 头一回还带着温度，退一次
    const t = await open([[['ping', { ok: true }]]], { only: true }).aa.testConnection({ cfg: gpt });
    assert.equal(t.ok, true, t.detail); assert(t.detail.includes('原生'));
  });
  await test('中转没有新接口：回老接口，不思考地办完；往后不再两头碰壁', async () => {
    const f = open(steps, { none: true }), r = await f.run(live);
    assert.deepEqual(done(r), DONE); assert.equal(f.ways(), 'chat/completions '.repeat(3) + 'responses' + ' chat/completions'.repeat(4)); assert(f.sent.slice(-4).every((s) => s.b.reasoning_effort === 'none'));
    f.sent.length = 0; await f.run(live); assert.equal(f.ways(), 'chat/completions');
  });
  await test('新接口没有，不思考也不行：退到把调用写成文字，照样办完', async () => {
    const f = open(steps, { none: true, always: true }), r = await f.run(live);
    assert.deepEqual(done(r), DONE); assert(f.sent.at(-1).b.reasoning_effort === undefined && !f.sent.at(-1).b.tools);
  });
  await test('回执解不开（换过钥匙）：这一段不带了，接着办', async () => {
    const f = open(steps, { sour: true }), r = await f.run(live);
    assert.deepEqual(done(r), DONE); const { b } = f.sent.at(-1);
    assert(!b.include && !b.input.some((x) => x.type === 'reasoning') && b.input.some((x) => x.content === '先把名字改了'));
  });
  await test('地址写明了 …/responses、不是推理模型的：直接走新的，它不收的两样各退一回就记住', async () => {
    const f = open(steps.map((s) => s.filter((x) => x !== '想')).concat([[['finish', { summary: '好了' }]]]), { plain: true }), r = await f.run(live, { ...gpt, url: HOST + '/responses' });
    assert.deepEqual(done(r), DONE); assert.equal(f.ways(), Array(4 + 3).fill('responses').join(' '));   // 温度也退一回
  });
  await test('写到一半篇幅满了：算没写完，一件也不办；出了错、断在半路，照实说', async () => {
    for (const opts of [live, {}]) { const r = await open(steps, { cut: 'full' }).aa.callWithTools([{ role: 'user', text: '办' }], ask, { cfg: gpt, ...opts }); assert.deepEqual([r.truncated, r.toolCalls.length], [true, 0]); }
    await assert.rejects(open(steps, { cut: 'fail' }).aa.callWithTools([{ role: 'user', text: '办' }], ask, { cfg: gpt, ...live }), (e) => e.code === 'authoring-response-provider-error');
    for (const cut of ['off', 'bare']) await assert.rejects(open([...steps, ...steps], { cut }).aa.callWithTools([{ role: 'user', text: '办' }], ask, { cfg: gpt, ...live }), (e) => e.code === 'authoring-response-incomplete-stream', cut);
  });
  await test('末一件里不写内容的、说完了不挂断的，都收得齐', async () => {
    for (const how of [{ thin: true }, { open: true }, { thin: true, open: true }]) { const f = open(steps, how), r = await f.run(live); assert.deepEqual(done(r), DONE, JSON.stringify(how)); assert.equal(f.ways().split(' ').filter((w) => w === 'responses').length, 4, '一回没有白取'); }
  });
  await test('中转转来的 Claude，正文里打着缓存的记号：话照样是一句话', async () => {
    const f = open([]), claude = { ...gpt, url: HOST + '/responses', model: 'claude-sonnet-5-6' }, turn = (text) => [{ role: 'user', text }, { role: 'assistant', text: '答' + text }];
    await f.aa.callWithTools([...turn('一'.repeat(300)), { role: 'user', text: '' }], ask, { cfg: claude, system: '规矩'.repeat(900) });
    const { b } = f.sent.at(-1);
    assert.equal(b.instructions, '规矩'.repeat(900)); assert.equal(b.input[1].content, '答' + '一'.repeat(300));
  });
  await test('图照着新接口的写法送；典章里说了要思考的，这一路上也照说', async () => {
    const f = open([]), pic = 'data:image/png;base64,iVBORw0KGgo=';
    await f.aa.callWithTools([{ role: 'user', text: '看图', images: [pic] }], ask, { cfg: { ...gpt, thinking: true } });
    const { b } = f.sent.at(-1);
    assert.deepEqual(JSON.parse(JSON.stringify(b.input[0].content)), [{ type: 'input_text', text: '看图' }, { type: 'input_image', image_url: pic, detail: 'auto' }]);
    assert.deepEqual([b.reasoning.effort, b.max_output_tokens], ['high', 3000]);
  });
  console.log(`authoring responses: ${pass} PASS, ${fail} FAIL`); process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
