#!/usr/bin/env node
'use strict';
// 国师接 Gemini：真请求层、真循环，对面是一个照 Google 文档与社区里贴出来的原话行事的假接口，两条路都走——
// OpenAI 兼容的那一路（典章里的预设就是它，末尾没有斜杠），原生的 generateContent。
//   每一步头一件工具调用都要带着思路签名回来：缺了退回，不是它签的也退回，那一句免验的照收；
//   原生的 parameters 不收「没说有哪几样」的格子；回话有几件、各是哪一件的，都要对得上；
//   兼容的那一路边写边送时不写序号，编号也可能是空的，一片就是完整的一件。
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const sources = ['tm-ai-request-options.js', 'tm-agent-kernel.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js'].map((f) => [f, fs.readFileSync(path.join(__dirname, '..', f), 'utf8')]);
const HOST = 'https://generativelanguage.googleapis.com/v1beta', SKIP = 'skip_thought_signature_validator';
const flash = { url: HOST + '/openai', key: 'synthetic-only', model: 'gemini-3.5-flash', temp: .7 }, native = { ...flash, url: HOST };
const no = (message, status = 400) => new Response(JSON.stringify([{ error: { code: status, message, status: 'INVALID_ARGUMENT' } }]), { status });
const hollow = (s) => !!s && typeof s === 'object' && ((s.type === 'object' && !Object.keys(s.properties || {}).length) || Object.values(s).some(hollow));

// play：一问一轮，每轮是要调的几件 [[名, 参数], …]。how.odd：blank 编号空着、一件一片，same 几件都写同一个序号；how.sour：连自己签的也不认；how.deaf：怎么都不认
function open(play, how = {}) {
  const sent = [], signed = new Map(), rounds = [...play];
  let n = 0;
  const owed = (calls, at, ids) => {   // 这一步的几件调用，签名对不对；ids：编号也要是当初发的那个
    const [head] = calls, sign = head.sign, mine = signed.get(sign);
    if (!sign) return `Function call is missing a thought_signature in functionCall parts. This is required for tools to work correctly, and missing thought_signature may lead to degraded model performance. Additional data, function call \`default_api:${head.name}\` , position ${at}. Please refer to https://ai.google.dev/gemini-api/docs/thought-signatures for more details.`;
    return how.deaf || (sign !== SKIP && (how.sour || !mine || mine.name !== head.name || (ids && mine.id !== head.id))) ? 'Corrupted thought signature.' : '';
  };
  const next = () => (rounds.shift() || [['finish', { summary: '办完了' }]]).map(([name, input], i) => {
    const c = { id: how.odd === 'blank' ? '' : 'function-call-' + (++n), name, input };
    if (!i) { c.sign = 'EsMC+' + sent.length + '/=='; signed.set(c.sign, c); }   // 一齐调几件的，只签头一件
    return c;
  });
  function compatible(b) {
    for (const [i, m] of b.messages.entries()) if (m.tool_calls) {
      const bad = owed(m.tool_calls.map((t) => ({ name: t.function.name, sign: t.extra_content?.google?.thought_signature })), i);
      if (bad) return no(bad);
      if (m.tool_calls.some((t, k) => !t.id || b.messages[i + 1 + k]?.tool_call_id !== t.id)) return no(`Invalid value at 'contents[${i + 1}].parts[0].function_response.name': Name cannot be empty.`);
    }
    const calls = next().map((c) => ({ extra_content: c.sign ? { google: { thought_signature: c.sign } } : undefined, function: { arguments: JSON.stringify(c.input), name: c.name }, id: c.id, type: 'function' }));
    if (!b.stream) return new Response(JSON.stringify({ choices: [{ finish_reason: 'tool_calls', index: 0, message: { role: 'assistant', tool_calls: calls } }] }));
    const frames = (how.odd === 'blank' ? calls.map((c) => [c]) : [calls]).map((tool_calls) => ({ choices: [{ delta: { role: 'assistant', content: null, tool_calls: how.odd === 'same' ? tool_calls.map((c) => ({ index: 0, ...c })) : tool_calls }, finish_reason: 'tool_calls', index: 0 }], object: 'chat.completion.chunk' }));
    return new Response(frames.concat({ choices: [], usage: { prompt_tokens: 90, completion_tokens: 9, total_tokens: 99 } }).map((f) => 'data: ' + JSON.stringify(f) + '\n\n').join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
  }
  function own(b) {
    for (const d of b.tools[0].functionDeclarations) if (hollow(d.parameters)) return no(`* GenerateContentRequest.tools[0].function_declarations[0].parameters.properties: should be non-empty for OBJECT type`);
    for (const [i, c] of b.contents.entries()) {
      const calls = c.role === 'model' ? c.parts.filter((p) => p.functionCall) : [];
      if (!calls.length) continue;
      const bad = owed(calls.map((p) => ({ name: p.functionCall.name, id: p.functionCall.id, sign: p.thoughtSignature })), i, true), back = (b.contents[i + 1]?.parts || []).filter((p) => p.functionResponse);
      if (bad) return no(bad);
      if (back.length !== calls.length) return no('Please ensure that the number of function response parts is equal to the number of function call parts of the function call turn.');
      if (calls.some((p, k) => !p.functionCall.id || back[k].functionResponse.id !== p.functionCall.id || back[k].functionResponse.name !== p.functionCall.name)) return no('function response does not match a function call');
    }
    const parts = next().map((c) => ({ functionCall: { id: c.id, name: c.name, args: c.input }, thoughtSignature: c.sign }));
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: '先掂量掂量', thought: true }, ...parts] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 90, candidatesTokenCount: 9, totalTokenCount: 99 } }));
  }
  const c = { console: { log() {}, warn() {}, error() {} }, URL, Date, Math, JSON, Promise, Map, Set, WeakMap, AbortController, TextDecoder, TextEncoder, Uint8Array, Response, ReadableStream, Headers,
    setTimeout: (fn, ms) => setTimeout(fn, ms <= 30000 ? 0 : ms), clearTimeout,
    fetch: async (url, init) => {
      const b = JSON.parse(init.body); assert(sent.push({ url, b, headers: init.headers }) < 60, '没完没了地问');
      if (how.other) return how.other(b);
      if (url === HOST + '/openai/chat/completions' && init.headers.Authorization === 'Bearer ' + flash.key) return b.tools ? compatible(b) : no('退到把调用写成文字的老办法了');
      if (url === HOST + '/models/' + native.model + ':generateContent' && init.headers['x-goog-api-key'] === native.key) return b.tools ? own(b) : no('退到把调用写成文字的老办法了');
      return no('Not Found', 404);
    } };
  c.window = c;
  vm.createContext(c);
  for (const [f, s] of sources) vm.runInContext(s, c, { filename: f });
  const aa = c.TM.AuthoringAgent;
  return { aa, sent, run: (cfg, opts = {}) => aa.runAuthoringLoop(aa.makeDraft({ name: '原名', characters: [{ id: 'c1', name: '甲' }] }), '改个名', { cfg, noMemoryRecall: true, conventions: '', maxTokens: 1e6, maxNoToolNudges: 0, blockingChecks: [], ...opts }) };
}
const steps = [[['applyEdit', { path: 'name', value: '新名' }], ['applyEdit', { path: 'overview', value: '一段话' }]], [['listGaps', {}]], [['applyEdit', { path: 'characters.0.name', value: '乙' }]]];
const talk = (more = {}) => [{ role: 'user', text: '改个名' }, { role: 'assistant', text: '', toolCalls: [{ id: 'call_a', name: 'applyEdit', input: { path: 'name', value: '某' }, ...more }] }, { role: 'tool', toolResults: [{ id: 'call_a', name: 'applyEdit', content: '{"ok":true}' }] }, { role: 'user', text: '接着办' }];
const finish = [{ name: 'finish', parameters: { type: 'object', properties: { summary: { type: 'string' } } } }];

let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.error('FAIL ' + name + '\n' + e.stack); } }
(async () => {
  for (const [way, cfg, opts] of [['典章里的预设地址，边写边看', flash, { stream: true, onDelta() {} }], ['典章里的预设地址，整段地取', flash, {}], ['原生的地址', native, {}]]) await test(way + '：几步连着办完，签名、编号都对得上，一回没被退', async () => {
    const f = open(steps), said = [], r = await f.run(cfg, { ...opts, onText: (t) => said.push(t) });
    assert.deepEqual([r.finished, r.draft.name, r.draft.overview, r.draft.characters[0].name], [true, '新名', '一段话', '乙']);
    assert.equal(f.sent.length, 4, '四轮四问');
    assert(!said.some((t) => t.includes('掂量')), '思路的梗概不当成它说的话');
    f.sent.length = 0;
    const more = await f.run(cfg, { ...opts, priorConversation: JSON.parse(JSON.stringify(r.conversation)) });   // 存过、再取出来的那一席话，接着说
    assert(more.finished); assert.equal(f.sent.length, 1);
  });
  for (const odd of ['blank', 'same']) await test(odd === 'blank' ? '不写序号、编号也空着的几件，一件归一件' : '几件都写着同一个序号，也一件归一件', async () => {
    const f = open(steps, { odd }), r = await f.run(flash, { stream: true });
    assert.deepEqual([r.finished, r.draft.name, r.draft.overview, r.draft.characters[0].name, f.sent.length], [true, '新名', '一段话', '乙', 4]);
  });
  for (const [way, cfg] of [['兼容的那一路', flash], ['原生', native]]) {
    await test(way + '：别家模型开的头，只在那一步补上免验的那一句，它自己签的照旧带着；往后一开头便补', async () => {
      const f = open(steps), r = await f.run(cfg, { priorConversation: talk().slice(0, 3) });
      assert.deepEqual([r.finished, r.draft.characters[0].name, f.sent.length], [true, '乙', 5], '只碰一回壁');
      const signs = JSON.stringify(f.sent.at(-1).b).match(/(?<=thought_?signature":")[^"]+/gi);
      assert.equal(signs.length, 4); assert.equal(signs[0], SKIP); assert(signs.slice(1).every((s) => s !== SKIP));
    });
    await test(way + '：连它自己签的也不认了，就都写免验的那一句', async () => {
      const f = open(steps, { sour: true }), r = await f.run(cfg);
      assert.deepEqual([r.finished, r.draft.characters[0].name, f.sent.length], [true, '乙', 5]);
    });
  }
  await test('签名只还给签它的那个模型：换一个模型接着说，不带过去', async () => {
    const f = open([], { other: () => new Response(JSON.stringify({ choices: [{ message: { content: '', tool_calls: [{ id: 'x', type: 'function', function: { name: 'finish', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] })) });
    for (const by of ['plain', 'gemini-3.5-flash']) await f.aa.callWithTools(talk({ sign: 'EsMC+7/==', by }), finish, { cfg: { ...flash, url: 'https://relay.invalid/v1', model: 'plain' }, maxRetries: 0 });
    assert.deepEqual(f.sent.map((s) => s.b.messages[1].tool_calls[0].extra_content?.google.thought_signature), ['EsMC+7/==', undefined]);
  });
  await test('不写序号的碎片，名字报一回算一件；凑不成一份完整参数的，整轮不办', async () => {
    const say = (tool_calls, finish_reason = null) => 'data: ' + JSON.stringify({ choices: [{ index: 0, delta: { tool_calls }, finish_reason }] }) + '\n\n';
    const piece = (name, args, id) => ({ type: 'function', ...(id == null ? {} : { id }), function: { ...(name ? { name } : {}), arguments: args } });
    const ask = (raw) => open([], { other: () => new Response(raw + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } }) }).aa.callWithTools([{ role: 'user', text: '办' }], finish, { cfg: flash, maxRetries: 0, stream: true });
    const two = await ask(say([piece('finish', '{"summary"', 'a')]) + say([piece('', ':"头一件"}', 'a')]) + say([piece('finish', '{"summ', 'b')]) + say([piece('', 'ary":"第二件"}')], 'tool_calls'));
    assert.deepEqual(Array.from(two.toolCalls, (t) => [t.id, t.input.summary]), [['a', '头一件'], ['b', '第二件']]);
    const muddled = (e) => e.code === 'authoring-response-changed-tool-id';
    await assert.rejects(ask(say([piece('finish', '{"summary"')]) + say([piece('finish', ':"断开的"}')], 'tool_calls')), muddled);
    await assert.rejects(ask(say([piece('finish', '{"summary":"甲"}', 'a')]) + say([piece('', '{}', 'b')], 'tool_calls')), muddled, '换了编号却没说是哪一件');
    await assert.rejects(ask(say([{ index: 0, ...piece('finish', '', 'a') }]) + say([{ index: 0, ...piece('finish', '{"summary":"甲"}', 'b') }], 'tool_calls')), muddled, '前一件一个字的参数都没有，不当成一件空的办了');
  });
  await test('补了也不认、没有可补的：照实说，不没完没了地问', async () => {
    const f = open([], { deaf: true });
    await assert.rejects(f.aa.callWithTools(talk(), finish, { cfg: flash, maxRetries: 0 }), /HTTP 400/); assert.equal(f.sent.length, 3);
    const g = open([], { other: () => no('thought_signature is required') });
    await assert.rejects(g.aa.callWithTools([{ role: 'user', text: '办' }], finish, { cfg: flash, maxRetries: 0 }), /HTTP 400/); assert.equal(g.sent.length, 2);
  });
  await test('接口试得通，说得出走的是哪一路', async () => {
    for (const [cfg, provider] of [[flash, 'openai'], [native, 'gemini']]) {
      const f = open([[['ping', { ok: true }]]]), r = await f.aa.testConnection({ cfg });
      assert.equal(r.ok, true, r.detail); assert(String(r.provider).startsWith(provider), r.provider);
    }
  });
  console.log(`authoring gemini: ${pass} PASS, ${fail} FAIL`); process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error(e); process.exitCode = 1; });
