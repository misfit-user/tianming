#!/usr/bin/env node
'use strict';
// 国师等模型回话：真请求层，对面的假接口按钟点一截截地送，钟由测试拨着走。
//   想得久、写得长的，只要还有动静就等下去；没了动静的才算断，只再问一回；流里夹着认不得的事件不碍事；流里报的错分得出是忙、还是不收，原话带得回来。
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const sources = ['tm-agent-kernel.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js'].map((f) => [f, fs.readFileSync(path.join(__dirname, '..', f), 'utf8')]);
const MIN = 60000, OPENAI = 'https://relay.invalid/v1', CLAUDE = 'https://api.anthropic.com/v1/messages', NEW = 'https://relay.invalid/v1/responses';
const frame = (d) => (d.type ? `event: ${d.type}\n` : '') + `data: ${JSON.stringify(d)}\n\n`;
const args = JSON.stringify({ summary: '办完了' });
// 三种写法，各写成五截：头一截、想、参数两截、收尾
const chat = [frame({ choices: [{ index: 0, delta: { role: 'assistant', reasoning_content: '掂量' } }] }), frame({ choices: [{ index: 0, delta: { reasoning_content: '一番' } }] }),
  frame({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'finish', arguments: args.slice(0, 6) } }] } }] }),
  frame({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: args.slice(6) } }] } }] }), frame({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }) + 'data: [DONE]\n\n'];
const claude = [frame({ type: 'message_start', message: { content: [] } }) + frame({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'c1', name: 'finish', input: {} } }), frame({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: args.slice(0, 6) } }),
  frame({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: args.slice(6) } }), frame({ type: 'content_block_stop', index: 0 }), frame({ type: 'message_delta', delta: { stop_reason: 'tool_use' } }) + frame({ type: 'message_stop' })];
const item = { type: 'function_call', id: 'fc1', call_id: 'c1', name: 'finish', arguments: args, status: 'completed' };
const fresh = [frame({ type: 'response.created', response: { status: 'in_progress' } }), frame({ type: 'response.output_item.added', output_index: 0, item: { ...item, arguments: '' } }), frame({ type: 'response.function_call_arguments.delta', output_index: 0, delta: args }),
  frame({ type: 'response.output_item.done', output_index: 0, item }), frame({ type: 'response.completed', response: { object: 'response', status: 'completed', output: [item] } })];

// play：一问一段，每段是 { after 过多久才有响应头, code, body: [[又过多久, 一截字]…], hang 送完了不挂断 }。末一段一直用下去
function open(play) {
  let now = 0, seq = 0, sent = 0;
  const timers = new Map(), at = (ms, fn) => { timers.set(++seq, { due: now + ms, fn }); return seq; };
  const c = { console: { log() {}, warn() {}, error() {} }, URL, Math, JSON, Promise, Map, Set, WeakMap, AbortController, TextDecoder, TextEncoder, Uint8Array, Response, ReadableStream, Headers, Date,
    setTimeout: (fn, ms) => at(Number(ms) || 0, fn), clearTimeout: (id) => timers.delete(id),
    fetch: (url, init) => new Promise((yes, no) => {
      const s = play[Math.min(sent++, play.length - 1)], gone = () => init.signal.aborted;
      init.signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      at(s.after || 0, () => yes(new Response(new ReadableStream({ start(pipe) {
        const next = (i) => { if (i === s.body.length) { if (!s.hang) pipe.close(); } else at(s.body[i][0], () => { if (gone()) return; pipe.enqueue(new TextEncoder().encode(s.body[i][1])); next(i + 1); }); };
        next(0);
      } }), { status: s.code || 200 })));
    }) };
  c.window = c;
  vm.createContext(c);
  for (const [f, s] of sources) vm.runInContext(s, c, { filename: f });
  const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  // 问一句，把钟一格格拨到有结果为止 → { r | e, took 过了多久, sent 问了几回, left 还挂着几只表 }
  async function ask(url, more = {}, cfg = {}) {
    const out = { }, t0 = now;
    c.TM.AuthoringAgent.callWithTools([{ role: 'user', text: '办' }], [{ name: 'finish', description: '收尾', parameters: { type: 'object', properties: { summary: { type: 'string' } } } }], { cfg: { url, key: 'k', model: 'm', temp: .7, ...cfg }, stream: true, onDelta() {}, ...more })
      .then((r) => { out.r = r; }, (e) => { out.e = e; });
    for (let i = 0; i < 400 && !out.r && !out.e; i++) {
      await settle();
      const next = [...timers].sort((a, b) => a[1].due - b[1].due)[0];
      if (out.r || out.e || !next) continue;
      timers.delete(next[0]); now = next[1].due; next[1].fn();
    }
    await settle();
    return Object.assign(out, { took: (now - t0) / MIN, sent, left: timers.size });
  }
  return { ask, api: c };
}
const pace = (parts, ms) => parts.map((s) => [ms, s]);
const good = (x) => { assert(x.r, x.e && x.e.stack); assert.deepEqual([x.r.toolCalls.length, x.r.toolCalls[0].name, x.r.toolCalls[0].input.summary], [1, 'finish', '办完了']); };

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.error('FAIL ' + name + '\n' + e.stack); } }
(async () => {
  for (const [who, url, parts] of [['老接口', OPENAI, chat], ['Claude', CLAUDE, claude], ['新接口', NEW, fresh]]) await test(who + '：前后写了二十几分钟，一直有动静，就一直等，一回收全', async () => {
    const x = await open([{ after: 4 * MIN, body: pace(parts, 4 * MIN) }]).ask(url);
    good(x); assert.equal(x.sent, 1); assert.equal(x.r.streamOff, undefined); assert(x.took > 20, '真等了这么久：' + x.took); assert.equal(x.left, 0, '表都收了');
  });
  await test('想的时候只报「我还在」：认不得的事件、注释行都算动静，也不碍着收全', async () => {
    for (const [url, parts, alive] of [[NEW, fresh, frame({ type: 'keepalive', sequence_number: 3 })], [CLAUDE, claude, frame({ type: 'ping' })], [CLAUDE, claude, frame({ type: 'message_heartbeat' })], [OPENAI, chat, ': keep-alive\n\n'], [OPENAI, chat, frame({ type: 'billing', cost: 1 })]]) {
      const x = await open([{ body: [[0, alive], ...pace([alive, alive, alive], 4.9 * MIN), [4 * MIN, parts[0]], [1000, alive], ...pace(parts.slice(1), 1000)] }]).ask(url);
      good(x); assert.equal(x.sent, 1, alive);
    }
  });
  await test('写着写着没了动静：五分钟算断，只再问一回；还不行就说清问了几回', async () => {
    const cut = { body: pace(chat.slice(0, 3), 1000), hang: true };
    const x = await open([cut, { body: pace(chat, 1000) }]).ask(OPENAI);
    good(x); assert.equal(x.sent, 2);
    const y = await open([cut]).ask(OPENAI);
    assert.equal(y.sent, 2); assert(/超时/.test(y.e.message) && y.e.attempts === 2 && y.e.retriesExhausted, y.e && y.e.message); assert(y.took > 10 && y.took < 11, String(y.took)); assert.equal(y.left, 0);
  });
  await test('一直不开口：先等五分钟，请它细想的十分钟；典章里明说了等多久的，照它', async () => {
    const x = await open([{ after: 1e9, body: [] }]).ask(OPENAI);
    assert.equal(x.sent, 2); assert(x.took > 10 && x.took < 11, String(x.took));
    const d = await open([{ after: 9 * MIN, body: pace(chat, 9 * MIN) }]).ask(OPENAI, { depth: 'deep' });   // 请它细想的，等得更久
    good(d); assert.equal(d.sent, 1);
    const f = open([{ after: 6 * MIN, body: pace(chat, 1000) }]);
    f.api.localStorage = { getItem: (k) => k === 'tm_P_lite' ? JSON.stringify({ ai: { key: 'k', url: OPENAI, model: 'm', firstResponseTimeoutMs: 7 * MIN } }) : null };
    const y = await f.ask(OPENAI, { cfg: undefined });
    good(y); assert.equal(y.sent, 1);
    const z = await open([{ after: 1e9, body: [] }]).ask(OPENAI, { timeoutMs: 45000, maxRetries: 0 });   // 试接口的，自己定了等多久
    assert.equal(z.sent, 1); assert(z.took < 1);
  });
  await test('流里报的错：说是忙的、限流的、它自己出了毛病的，过一会儿再问就好了', async () => {
    for (const [url, parts, e] of [[CLAUDE, claude, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }], [NEW, fresh, { type: 'response.failed', response: { status: 'failed', error: { code: 'server_error', message: 'An error occurred' } } }],
      [NEW, fresh, { type: 'error', code: 'rate_limit_exceeded', message: 'Rate limit reached' }], [OPENAI, chat, { error: { type: 'rate_limit_error', message: 'busy' } }]]) {
      const x = await open([{ body: [[1000, parts[0]], [1000, frame(e)]] }, { body: pace(parts, 1000) }]).ask(url);
      good(x); assert.equal(x.sent, 2);
    }
  });
  await test('别的错只问一回，原话带得回来；整段回的也一样', async () => {
    for (const body of [frame({ error: { message: 'Your key has no quota left' } }), JSON.stringify({ error: { message: 'Your key has no quota left', code: 'upstream_error' } }), frame({ type: 'error', message: 'Your key has no quota left' })]) {
      const x = await open([{ body: [[1000, body]] }]).ask(OPENAI);
      assert.equal(x.sent, 1); assert.equal(x.e.cause.said, 'Your key has no quota left'); assert(!x.e.message.includes('quota'));
    }
  });
  await test('通篇没有一件认得的：不是断了，关掉边写边看，整段再取', async () => {
    const x = await open([{ body: [[1000, frame({ type: 'alien', x: 1 })]] }, { body: [[1000, JSON.stringify({ choices: [{ message: { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'finish', arguments: args } }] }, finish_reason: 'tool_calls' }] })]] }]).ask(OPENAI);
    good(x); assert.equal(x.sent, 2); assert.equal(x.r.streamOff, true);
  });
  console.log(`authoring long wait: ${pass} PASS, ${fail} FAIL`); process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
