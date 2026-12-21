#!/usr/bin/env node
// scripts/smoke-ai-conversation-multiturn.js — 多轮调法 callAIConversation（推演两分·推1a）
//
// 三家各起一个本地桩服务器，照各家接口的规矩查收到的整条对话（工具调用和结果配不配、思考内容带没带回），
// 再照各家的格式回答。游戏的接口层原样装进 vm，用真 fetch 走真 HTTP 跑多轮；另测中转不认工具时的文字协议、
// 截断、拒答、空回答、HTTP 错误、429 重试、缓存标记被拒后自愈。
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const assert = require('assert/strict');

const WEB = path.resolve(__dirname, '..');
const FILES = ['tm-ai-request-options.js', 'tm-ai-infra-json.js', 'tm-ai-infra-retry.js', 'tm-ai-infra.js', 'tm-ai-infra-conversation.js'];
const SOURCES = FILES.map((f) => [f, fs.readFileSync(path.join(WEB, f), 'utf8')]);

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

function boot(ai) {
  const c = {
    console: { log() {}, warn() {}, error() {}, info() {} },
    AbortController, AbortSignal, TextDecoder, TextEncoder, Response, Headers, URL, performance, fetch,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem() { return null; }, setItem() {} },
    P: { ai: Object.assign({ key: 'synthetic-key', temp: 0.6 }, ai), conf: {} },
    GM: { turn: 3, _campaignId: 'camp', _timelineId: 'tl' }
  };
  c.window = c; c.globalThis = c;
  vm.createContext(c);
  for (const [name, src] of SOURCES) vm.runInContext(src, c, { filename: name });
  return c;
}

// ─── 桩服务器：按脚本回答，收到的请求逐个记下；违规就回 400 并记下违规原因 ───
function stub(handler) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => { raw += d; });
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(raw); } catch (_) { body = null; }
      const row = { url: req.url, headers: req.headers, body };
      seen.push(row);
      let out;
      try { out = handler(row, seen.length); }
      catch (violation) { row.violation = String(violation && violation.message || violation); out = { status: 400, json: { error: { message: 'stub-violation: ' + row.violation } } }; }
      res.writeHead(out.status || 200, Object.assign({ 'Content-Type': 'application/json' }, out.headers || {}));
      res.end(typeof out.text === 'string' ? out.text : JSON.stringify(out.json));
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    resolve({ seen, base: 'http://127.0.0.1:' + server.address().port, close: () => new Promise((r) => server.close(r)) });
  }));
}
function need(cond, msg) { if (!cond) throw new Error(msg); }
// vm 里出来的对象原型属于另一个 realm，按 JSON 比
function eq(actual, expected, msg) { assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, msg); }

// Anthropic 的规矩：一问一答交替；带 tool_use 的下一条必须以对应的 tool_result 开头、一个不多一个不少；
// 发出去的 thinking 块（带 signature）回来时一字不改
function anthropicRules(body, issued) {
  need(body && Array.isArray(body.messages) && body.messages.length, '缺 messages');
  need(typeof body.max_tokens === 'number', '缺 max_tokens');
  need(!body.tool_choice || body.tool_choice.type === 'auto', '不该强制调工具');
  const ms = body.messages;
  ms.forEach((m, i) => {
    need(m.role === (i % 2 === 0 ? 'user' : 'assistant'), '第 ' + i + ' 条角色不交替');
    need(Array.isArray(m.content) && m.content.length, '第 ' + i + ' 条 content 为空');
    const uses = m.role === 'assistant' ? m.content.filter((b) => b.type === 'tool_use') : [];
    const prevUses = i > 0 && ms[i - 1].role === 'assistant' ? ms[i - 1].content.filter((b) => b.type === 'tool_use') : [];
    if (m.role === 'user') {
      const results = m.content.filter((b) => b.type === 'tool_result');
      const firstOther = m.content.findIndex((b) => b.type !== 'tool_result');
      need(firstOther < 0 || firstOther === results.length, '第 ' + i + ' 条 tool_result 没排在最前');
      need(results.length === prevUses.length, '第 ' + i + ' 条 tool_result 个数和上一条 tool_use 不符');
      prevUses.forEach((u) => need(results.some((r) => r.tool_use_id === u.id), 'tool_use ' + u.id + ' 没有结果'));
    }
    if (m.role === 'assistant') {
      const k = (i - 1) / 2;
      if (issued[k]) assert.deepEqual(m.content.filter((b) => b.type === 'thinking' || b.type === 'redacted_thinking'), issued[k], '第 ' + k + ' 轮的 thinking 块没有原样带回');
      if (issued[k] && issued[k].length) need(m.content[0].type === 'thinking' || m.content[0].type === 'redacted_thinking', '带工具调用的回答要以 thinking 块开头');
      uses.forEach((u) => need(u.id && u.name && u.input && typeof u.input === 'object', 'tool_use 缺字段'));
      m.content.forEach((b) => need(!(b.type === 'text' && !String(b.text).trim()), '第 ' + i + ' 条有只含空白的 text 块（接口不收）'));
    }
  });
  need(ms[ms.length - 1].role === 'user', '末条不是 user');
}

// OpenAI 兼容的规矩：带 tool_calls 的助手消息后面紧跟每个调用一条 tool 消息；reasoning_content 原样带回
function openaiRules(body, issuedReasoning) {
  need(body && Array.isArray(body.messages), '缺 messages');
  need(body.tool_choice === undefined, '不该发 tool_choice');
  const ms = body.messages;
  let asst = 0;
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i];
    if (m.role === 'tool') need(false, '第 ' + i + ' 条 tool 消息前面没有对应的 tool_calls');
    if (m.role !== 'assistant') continue;
    if (issuedReasoning[asst] !== undefined) need(m.reasoning_content === issuedReasoning[asst], '第 ' + asst + ' 轮的 reasoning_content 没有原样带回');
    asst++;
    const calls = m.tool_calls || [];
    calls.forEach((tc) => need(tc.id && tc.type === 'function' && typeof tc.function.arguments === 'string', 'tool_calls 格式不对'));
    const ids = calls.map((tc) => tc.id);
    let j = i + 1;
    const got = [];
    while (j < ms.length && ms[j].role === 'tool') { got.push(ms[j].tool_call_id); j++; }
    need(got.length === ids.length && ids.every((id) => got.includes(id)), '第 ' + i + ' 条的工具调用和 tool 消息对不上');
    i = j - 1;
  }
}

// Gemini 的规矩：user/model 交替；functionCall 的下一条是同样个数、同样名字（按序）的 functionResponse；
// 发出去的 part（带 thoughtSignature）回来时原样
function geminiRules(body, issuedParts) {
  need(body && Array.isArray(body.contents) && body.contents.length, '缺 contents');
  need(body.toolConfig === undefined, '不该发 toolConfig（缺省 AUTO）');
  const cs = body.contents;
  cs.forEach((c, i) => {
    need(c.role === (i % 2 === 0 ? 'user' : 'model'), '第 ' + i + ' 条角色不交替');
    if (c.role === 'model') {
      const k = (i - 1) / 2;
      if (issuedParts[k]) assert.deepEqual(c.parts, issuedParts[k], '第 ' + k + ' 轮的 parts（含 thoughtSignature）没有原样带回');
      const calls = c.parts.filter((p) => p.functionCall);
      const next = cs[i + 1];
      if (calls.length) {
        need(next, 'functionCall 后面没有回应');
        const resp = next.parts.filter((p) => p.functionResponse);
        need(resp.length === calls.length, 'Please ensure that the number of function response parts is equal to the number of function call parts');
        calls.forEach((p, n) => need(resp[n].functionResponse.name === p.functionCall.name, '第 ' + n + ' 个回应的名字不对'));
      }
    }
  });
}

const TOOLS = [
  { name: '查人', description: '查一个人的现状', parameters: { type: 'object', properties: { 名: { type: 'string' } }, required: ['名'] } },
  { name: '查地', description: '查一地的现状', parameters: { type: 'object', properties: { 地: { type: 'string' } }, required: ['地'] } }
];
function conversation(extra) {
  return Object.assign({ system: '你是裁判。先查后写。', tools: TOOLS, messages: [{ role: 'user', text: '本次推演：陕西大旱，延安府饥。' }] }, extra);
}
function receipt(r, contentOf) {
  return { role: 'tool', results: r.toolCalls.map((c) => ({ id: c.id, name: c.name, content: contentOf(c), isError: !!c.invalid })) };
}

(async () => {
  await test('Anthropic：多轮里 tool_use 与 tool_result 配对，thinking 带 signature 原样带回，最后可以不调工具直接说话', async () => {
    const issued = [];
    const thinking1 = [{ type: 'thinking', thinking: '延安先查知府，再查地方存粮。', signature: 'sig-r1-AAAA' }];
    const s = await stub((row, n) => {
      need(row.url === '/v1/messages', '路径应是 /v1/messages：' + row.url);
      need(row.headers['x-api-key'] === 'synthetic-key' && row.headers['anthropic-version'] === '2023-06-01' && !row.headers.authorization, '请求头不对');
      anthropicRules(row.body, issued);
      need(row.body.thinking && row.body.thinking.type === 'adaptive' && row.body.temperature === undefined, '思考设置没跟上 TM.AIOptions');
      need(row.body.system[0].cache_control, '系统词该打缓存标记');
      const last = row.body.messages[row.body.messages.length - 1].content;
      need(last[last.length - 1].cache_control, '对话末尾该打缓存标记');
      need(row.body.tools.length === 2 && row.body.tools[0].input_schema, '工具清单不对');
      if (n === 1) {
        issued.push(thinking1);
        return { json: { content: thinking1.concat([{ type: 'text', text: '先查两处。' }, { type: 'tool_use', id: 'toolu_1', name: '查人', input: { 名: '张允登' } }, { type: 'tool_use', id: 'toolu_2', name: '查地', input: { 地: '延安府' } }]), stop_reason: 'tool_use', usage: { input_tokens: 900, output_tokens: 120, cache_creation_input_tokens: 1200, cache_read_input_tokens: 0 } } };
      }
      if (n === 2) {
        const results = row.body.messages[2].content;
        need(results[0].content.includes('知府') && results[1].is_error === true, '回执内容或错误标记没带到');
        need(results[2] && results[2].type === 'text' && results[2].text === '提醒：案单第 3 件已两轮未动。', '附在回执后的话要排在 tool_result 之后');
        issued.push([{ type: 'redacted_thinking', data: 'enc-r2' }]);
        return { json: { content: [{ type: 'redacted_thinking', data: 'enc-r2' }, { type: 'text', text: '\n\n' }, { type: 'tool_use', id: 'toolu_3', name: '查人', input: { 名: '孙传庭' } }], stop_reason: 'tool_use', usage: { input_tokens: 80, output_tokens: 40, cache_read_input_tokens: 2100 } } };
      }
      issued.push([]);
      return { json: { content: [{ type: 'text', text: '两件都已查清，可以收工。' }], stop_reason: 'end_turn', usage: { input_tokens: 60, output_tokens: 30, cache_read_input_tokens: 2400 } } };
    });
    try {
      const c = boot({ url: s.base + '/v1/messages', model: 'claude-sonnet-4-6', thinking: true });
      const conv = conversation();
      const r1 = await c.callAIConversation(conv, { maxTokens: 4000 });
      assert.equal(r1.ok, true, JSON.stringify(r1.error));
      assert.equal(r1.wire, 'anthropic'); assert.equal(r1.transport, 'native'); assert.equal(r1.stop, 'tool_use');
      eq(r1.toolCalls.map((t) => [t.id, t.name, t.input]), [['toolu_1', '查人', { 名: '张允登' }], ['toolu_2', '查地', { 地: '延安府' }]]);
      assert.equal(r1.thinking, '延安先查知府，再查地方存粮。');
      assert.equal(r1.usage.context, 2100);
      conv.messages.push(r1.assistant, receipt(r1, (t) => t.name === '查人' ? '张允登，延安知府，在任。' : '查无此地'));
      conv.messages[2].results[1].isError = true;
      conv.messages[2].text = '提醒：案单第 3 件已两轮未动。';
      const r2 = await c.callAIConversation(conv, { maxTokens: 4000 });
      assert.equal(r2.ok, true, JSON.stringify(r2.error));
      assert.equal(r2.thinking, '〔思考已加密〕');
      conv.messages.push(r2.assistant, receipt(r2, () => '孙传庭，陕西巡抚。'));
      const r3 = await c.callAIConversation(conv, { maxTokens: 4000 });
      assert.equal(r3.ok, true, JSON.stringify(r3.error));
      assert.equal(r3.stop, 'end'); eq(r3.toolCalls, []); assert.equal(r3.text, '两件都已查清，可以收工。');
      assert.equal(s.seen.length, 3); assert.ok(s.seen.every((r) => !r.violation), s.seen.map((r) => r.violation).join('; '));
    } finally { await s.close(); }
  });

  await test('OpenAI 兼容：reasoning_content 原样带回；tool 消息逐个对上 tool_call_id；坏参数的调用标出来、回执照回', async () => {
    const reasoning = [];
    const s = await stub((row, n) => {
      need(row.url === '/v1/chat/completions', '路径不对：' + row.url);
      need(row.headers.authorization === 'Bearer synthetic-key', '请求头不对');
      openaiRules(row.body, reasoning);
      need(row.body.messages[0].role === 'system' && row.body.messages[0].content === '你是裁判。先查后写。', '系统词要逐字发');
      if (n === 1) {
        reasoning.push('先查人。');
        return { json: { choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, reasoning_content: '先查人。', tool_calls: [{ id: 'call_a', type: 'function', function: { name: '查人', arguments: '{"名":"张允登"}' } }] } }], usage: { prompt_tokens: 500, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 300 } } } };
      }
      if (n === 2) {
        const asst = row.body.messages[2];
        need(asst.tool_calls[0].function.arguments === '{"名":"张允登"}', '参数串没有原样带回');
        need(row.body.messages[3].role === 'tool' && row.body.messages[3].tool_call_id === 'call_a' && row.body.messages[3].content.includes('在任'), '回执没接上');
        reasoning.push('再查地，参数写坏了。');
        return { json: { choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: '', reasoning_content: '再查地，参数写坏了。', tool_calls: [{ id: 'call_b', type: 'function', function: { name: '查地', arguments: '{"地":' } }, { id: 'call_c', type: 'function', function: { name: '查天', arguments: '{}' } }] } }], usage: { prompt_tokens: 700, completion_tokens: 40 } } };
      }
      const errs = row.body.messages.filter((m) => m.role === 'tool').slice(1);
      need(errs.length === 2 && errs.every((m) => /错误/.test(m.content)), '坏调用的错误回执没接上');
      reasoning.push(undefined);
      return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '收工。' } }], usage: { prompt_tokens: 900, completion_tokens: 10 } } };
    });
    try {
      const c = boot({ url: s.base + '/v1', model: 'deepseek-chat' });
      const conv = conversation();
      const r1 = await c.callAIConversation(conv, {});
      assert.equal(r1.ok, true, JSON.stringify(r1.error)); assert.equal(r1.wire, 'openai');
      assert.equal(r1.thinking, '先查人。'); assert.equal(r1.usage.cacheRead, 300); assert.equal(r1.usage.context, 500);
      conv.messages.push(r1.assistant, receipt(r1, () => '张允登，在任。'));
      const r2 = await c.callAIConversation(conv, {});
      assert.equal(r2.ok, true, JSON.stringify(r2.error));
      eq(r2.toolCalls.map((t) => [t.id, t.invalid]), [['call_b', 'bad-input'], ['call_c', 'unknown-tool']]);
      conv.messages.push(r2.assistant, receipt(r2, (t) => '错误：' + t.invalid));
      const r3 = await c.callAIConversation(conv, {});
      assert.equal(r3.ok, true, JSON.stringify(r3.error)); assert.equal(r3.stop, 'end'); assert.equal(r3.text, '收工。');
      assert.ok(s.seen.every((r) => !r.violation), s.seen.map((r) => r.violation).join('; '));
    } finally { await s.close(); }
  });

  await test('Gemini 原生：functionResponse 与 functionCall 个数、名字按序对上，thoughtSignature 跟着原 part 带回', async () => {
    const issued = [];
    const parts1 = [{ text: '先查人再查地。', thought: true }, { functionCall: { name: '查人', args: { 名: '张允登' } }, thoughtSignature: 'gsig-1' }, { functionCall: { name: '查地', args: { 地: '延安府' } } }];
    const s = await stub((row, n) => {
      need(row.url === '/v1beta/models/gemini-3-pro:generateContent', '路径不对：' + row.url);
      need(row.headers['x-goog-api-key'] === 'synthetic-key', '请求头不对');
      geminiRules(row.body, issued);
      need(row.body.systemInstruction.parts[0].text === '你是裁判。先查后写。', '系统词要放进 systemInstruction');
      need(row.body.tools[0].functionDeclarations.length === 2, '工具清单不对');
      if (n === 1) {
        issued.push(parts1);
        return { json: { candidates: [{ content: { role: 'model', parts: parts1 }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 30, thoughtsTokenCount: 20 } } };
      }
      const resp = row.body.contents[2].parts;
      need(resp[0].functionResponse.response.output.includes('知府') && resp[1].functionResponse.response.error, '回执内容或错误没带到');
      need(resp[0].functionResponse.id === undefined, '接口没给编号的，回应里也不带编号');
      issued.push(undefined);
      return { json: { candidates: [{ content: { role: 'model', parts: [{ text: '查毕，收工。' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 600, candidatesTokenCount: 8, cachedContentTokenCount: 350 } } };
    });
    try {
      const c = boot({ url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3-pro' });
      c.fetch = (url, init) => fetch(String(url).replace('https://generativelanguage.googleapis.com', s.base), init);
      const conv = conversation();
      const r1 = await c.callAIConversation(conv, {});
      assert.equal(r1.ok, true, JSON.stringify(r1.error)); assert.equal(r1.wire, 'gemini'); assert.equal(r1.stop, 'tool_use');
      assert.equal(r1.thinking, '先查人再查地。');
      eq(r1.toolCalls.map((t) => [t.id, t.name]), [['g1_2', '查人'], ['g1_3', '查地']]);
      conv.messages.push(r1.assistant, receipt(r1, (t) => t.name === '查人' ? '张允登，延安知府。' : '查无此地'));
      conv.messages[2].results[1].isError = true;
      const r2 = await c.callAIConversation(conv, {});
      assert.equal(r2.ok, true, JSON.stringify(r2.error)); assert.equal(r2.text, '查毕，收工。'); assert.equal(r2.usage.cacheRead, 350);
      assert.ok(s.seen.every((r) => !r.violation), s.seen.map((r) => r.violation).join('; '));
    } finally { await s.close(); }
  });

  await test('中转不认工具：头一轮被 400 拒就改走文字协议，<tool_calls> 块接得上多轮；坏块标 protocolError，不带块就是直接说话', async () => {
    const s = await stub((row, n) => {
      if (row.body.tools) return { status: 400, json: { error: { message: 'tools is not supported by this relay' } } };
      need(row.body.tool_choice === undefined, '文字协议不发 tool_choice');
      const sys = row.body.messages[0].content;
      need(sys.startsWith('你是裁判。先查后写。') && sys.includes('【调用工具的写法】') && sys.includes('- 查人：查一个人的现状'), '系统词没带文字协议和工具清单');
      if (n === 2) return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '我先查人。\n<tool_calls>\n[{"name":"查人","input":{"名":"张允登"}}]\n</tool_calls>' } }] } };
      const ms = row.body.messages;
      need(ms[2].content.includes('<tool_calls>') && ms[2].content.includes('"名":"张允登"'), '上一轮的调用块要原样带回');
      need(ms[3].role === 'user' && ms[3].content.includes('<result id="t1_1" name="查人">') && ms[3].content.includes('张允登，在任。'), '回执要写成 <tool_results> 块');
      if (n === 3) return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '<tool_calls>[{"name":"查地","input":{"地":"延安府"}}' } }] } };
      return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '都查过了，收工。' } }] } };
    });
    try {
      const c = boot({ url: s.base + '/v1/chat/completions', model: 'relay-model' });
      const conv = conversation();
      const r1 = await c.callAIConversation(conv, {});
      assert.equal(r1.ok, true, JSON.stringify(r1.error));
      eq(r1.switched, { from: 'native', reason: 'http-400' }); assert.equal(r1.transport, 'text');
      assert.equal(r1.text, '我先查人。');
      eq(r1.toolCalls.map((t) => [t.id, t.name, t.input]), [['t1_1', '查人', { 名: '张允登' }]]);
      conv.transport = 'text';
      conv.messages.push(r1.assistant, receipt(r1, () => '张允登，在任。'));
      const r2 = await c.callAIConversation(conv, {});
      assert.equal(r2.ok, true, JSON.stringify(r2.error)); eq(r2.toolCalls, []);
      assert.equal(r2.protocolError, '<tool_calls> 块没有收尾');
      const r3 = await c.callAIConversation(conv, {});
      assert.equal(r3.ok, true, JSON.stringify(r3.error)); assert.equal(r3.stop, 'end'); assert.equal(r3.text, '都查过了，收工。'); assert.equal(r3.switched, null);
      assert.equal(s.seen.length, 4, '只有头一轮先撞一次 400');
      assert.ok(s.seen.every((r) => !r.violation), s.seen.map((r) => r.violation).join('; '));
    } finally { await s.close(); }
  });

  await test('中转收了工具清单却没交给模型（模型把调用写成文字）：没走通过原生的，改走文字协议重发这一轮', async () => {
    const s = await stub((row, n) => {
      if (n === 1) return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '{"tool_calls":[{"name":"查人","input":{"名":"张允登"}}]}' } }], usage: { prompt_tokens: 100, completion_tokens: 10 } } };
      need(!row.body.tools, '重发时走文字协议');
      return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '<tool_calls>[{"name":"查人","input":{"名":"张允登"}}]</tool_calls>' } }], usage: { prompt_tokens: 120, completion_tokens: 12 } } };
    });
    try {
      const c = boot({ url: s.base + '/v1', model: 'relay-model' });
      const r = await c.callAIConversation(conversation(), {});
      assert.equal(r.ok, true, JSON.stringify(r.error));
      eq(r.switched, { from: 'native', reason: 'tools-ignored' });
      assert.equal(r.toolCalls[0].name, '查人'); assert.equal(s.seen.length, 2);
      assert.equal(r.usage.input, 220, '作废的那次也花了钱'); assert.equal(r.usage.output, 22); assert.equal(r.usage.context, 120, '上下文只看最后一次');
    } finally { await s.close(); }
  });

  await test('截断、拒答、只有思考：都不算能接进对话的回答，半截的工具调用一个不交出去', async () => {
    const replies = [
      { content: [{ type: 'text', text: '先查' }, { type: 'tool_use', id: 'toolu_x', name: '查人', input: {} }], stop_reason: 'max_tokens' },
      { content: [{ type: 'text', text: '' }], stop_reason: 'refusal' },
      { content: [{ type: 'thinking', thinking: '想了想', signature: 's' }], stop_reason: 'end_turn' },
      { content: [{ type: 'text', text: '' }], stop_reason: 'model_context_window_exceeded' }
    ];
    const s = await stub((row, n) => ({ json: replies[n - 1] }));
    try {
      const c = boot({ url: s.base + '/v1/messages', model: 'claude-sonnet-4-6' });
      const r1 = await c.callAIConversation(conversation(), {});
      assert.equal(r1.ok, false); assert.equal(r1.error.code, 'ai-text-truncated'); assert.equal(r1.truncated, true);
      eq(r1.toolCalls, []); assert.equal(r1.droppedToolCalls, 1); assert.equal(r1.assistant, null);
      const r2 = await c.callAIConversation(conversation(), {});
      assert.equal(r2.error.code, 'ai-text-refused');
      const r3 = await c.callAIConversation(conversation(), {});
      assert.equal(r3.error.code, 'ai-text-reasoning-only'); assert.equal(r3.thinking, '想了想');
      const r4 = await c.callAIConversation(conversation(), {});
      assert.equal(r4.error.code, 'ai-text-truncated'); assert.equal(r4.error.contextFull, true);
    } finally { await s.close(); }
  });

  await test('HTTP 错误：401 立刻回分类和人话，不带请求原文；429 按 Retry-After 等了再发', async () => {
    let n429 = 0;
    const s = await stub((row) => {
      if (row.headers.authorization === 'Bearer bad-key') return { status: 401, json: { error: { message: 'invalid api key, request body echo: 本次推演' } } };
      if (n429++ === 0) return { status: 429, headers: { 'Retry-After': '0' }, json: { error: { message: 'slow down' } } };
      return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '好。' } }] } };
    });
    try {
      const bad = boot({ url: s.base + '/v1', model: 'm', key: 'bad-key' });
      const r1 = await bad.callAIConversation(conversation(), {});
      assert.equal(r1.ok, false); assert.equal(r1.error.code, 'http'); assert.equal(r1.error.status, 401);
      assert.match(r1.error.message, /密钥/); assert.ok(!JSON.stringify(r1).includes('本次推演'), '错误里不该带请求或接口原话');
      const c = boot({ url: s.base + '/v1', model: 'm' });
      const r2 = await c.callAIConversation(conversation(), {});
      assert.equal(r2.ok, true, JSON.stringify(r2.error)); assert.equal(r2.text, '好。'); assert.equal(n429, 2);
    } finally { await s.close(); }
  });

  await test('HTTP 403/429 额度耗尽分类：403 预扣费额度失败归入欠费且全通道不泄原文，普通 403 仍归权限拒绝，429 明确欠费不重试而限速仍重试', async () => {
    const hits = Object.create(null);
    const s = await stub((row) => {
      const auth = row.headers.authorization || '';
      hits[auth] = (hits[auth] || 0) + 1;
      if (auth === 'Bearer quota-403') {
        return {
          status: 403,
          json: { error: { message: '预扣费额度失败，用户剩余额度: ¥1.825692，需要预扣费额度: ¥2.400000 (echo: 本次推演机密)', type: 'new_api_error', code: 'insufficient_user_quota' } }
        };
      }
      if (auth === 'Bearer forbid-403') {
        return { status: 403, json: { error: { message: 'model not allowed for this token', code: 'forbidden' } } };
      }
      if (auth === 'Bearer tpm-429') {
        return { status: 429, headers: { 'Retry-After': '0' }, json: { error: { message: 'resource pool tpm exhausted, quota_exceeded_error' } } };
      }
      if (auth === 'Bearer gemini-429') {
        return { status: 429, headers: { 'Retry-After': '0' }, json: { error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details.', status: 'RESOURCE_EXHAUSTED' } } };
      }
      if (auth === 'Bearer rl-code-429') {
        return { status: 429, headers: { 'Retry-After': '0' }, json: { error: { code: 'rate_limit_exceeded', message: 'Rate limit reached, this is not an insufficient_balance error.' } } };
      }
      if (auth === 'Bearer quota-429-not-rl') {
        return { status: 429, headers: { 'Retry-After': '0' }, json: { error: { code: 'insufficient_quota', type: 'insufficient_quota', message: 'You exceeded your current quota; this is not a rate limit.' } } };
      }
      return { status: 429, headers: { 'Retry-After': '0' }, json: { error: { message: 'You exceeded your current quota (balance: ¥0.01)', type: 'insufficient_quota', code: 'insufficient_quota' } } };
    });
    try {
      // 1. callAIConversation: HTTP 403 insufficient_user_quota -> quota message, no raw body leak, status=403
      const cq = boot({ url: s.base + '/v1', model: 'm', key: 'quota-403' });
      const rq = await cq.callAIConversation(conversation(), { maxRetries: 1 });
      assert.equal(rq.ok, false);
      assert.equal(rq.error.code, 'http');
      assert.equal(rq.error.status, 403);
      assert.equal(rq.error.quotaExhausted, true);
      assert.equal(hits['Bearer quota-403'], 1, '403 quota must not retry');
      assert.match(rq.error.message, /额度不足|欠费/);
      assert.doesNotMatch(rq.error.message, /无权调用该模型|拒绝访问（403）/);
      assert.ok(!JSON.stringify(rq).includes('1.825692') && !JSON.stringify(rq).includes('本次推演机密'), '403 额度报错不得泄露接口原文或请求正文');
      assert.match(cq._tmAiErrHuman(rq.error), /额度不足|欠费/, '下游再次调用 _tmAiErrHuman(r.error) 仍归入额度不足');

      // 2. callAIConversation: ordinary HTTP 403 forbidden -> still 403 permission error
      const cf = boot({ url: s.base + '/v1', model: 'm', key: 'forbid-403' });
      const rf = await cf.callAIConversation(conversation(), { maxRetries: 1 });
      assert.equal(rf.ok, false);
      assert.equal(rf.error.code, 'http');
      assert.equal(rf.error.status, 403);
      assert.equal(rf.error.quotaExhausted, undefined);
      assert.match(rf.error.message, /拒绝访问（403）/);
      assert.ok(!JSON.stringify(rf).includes('model not allowed'), '普通 403 不得泄露接口原文');

      // 3. callAIConversation: HTTP 429 TPM / Gemini RESOURCE_EXHAUSTED / structured rate_limit_exceeded -> STILL retry when maxRetries=1 and stay 429 rate-limit!
      for (const k429 of ['tpm-429', 'gemini-429', 'rl-code-429']) {
        const before = hits['Bearer ' + k429] || 0;
        const ct = boot({ url: s.base + '/v1', model: 'm', key: k429 });
        const rt = await ct.callAIConversation(conversation(), { maxRetries: 1 });
        assert.equal(rt.ok, false);
        assert.equal(rt.error.status, 429);
        assert.equal(rt.error.quotaExhausted, undefined, k429 + ' must not trigger billing quotaExhausted');
        assert.equal(hits['Bearer ' + k429] - before, 2, k429 + ' transient rate-limit 429 must still retry once');
        assert.match(rt.error.message, /429/);
      }

      // 4. callAIConversation: HTTP 429 unambiguous insufficient_quota (even if message says "not a rate limit") with maxRetries=1 -> fails fast (1 request, 0 retries)!
      for (const kq429 of ['quota-429', 'quota-429-not-rl']) {
        const beforeQ429 = hits['Bearer ' + kq429] || 0;
        const c429qLoop = boot({ url: s.base + '/v1', model: 'm', key: kq429 });
        const r429q = await c429qLoop.callAIConversation(conversation(), { maxRetries: 1 });
        assert.equal(r429q.ok, false);
        assert.equal(r429q.error.status, 429);
        assert.equal(r429q.error.quotaExhausted, true, kq429 + ' structured insufficient_quota must take priority over prose');
        assert.equal(hits['Bearer ' + kq429] - beforeQ429, 1, kq429 + ' billing 429 must fail fast without retrying');
        assert.match(r429q.error.message, /额度不足|欠费/);
        assert.doesNotMatch(r429q.error.message, /稍后再试/);
        assert.ok(!JSON.stringify(r429q).includes('0.01') && !JSON.stringify(r429q).includes('not a rate limit'));
      }
      const c429q = boot({ url: s.base + '/v1', model: 'm', key: 'quota-429-not-rl' });

      // 5. Legacy callAI, callAIWithTools & stream transport: 403 redacts raw relay body (including balance echo); 429 billing fails fast (1 request); 429 TPM still retries!
      cq._buildAIUrl = () => s.base + '/v1/chat/completions';
      cf._buildAIUrl = () => s.base + '/v1/chat/completions';
      c429q._buildAIUrl = () => s.base + '/v1/chat/completions';
      const ctLegacy = boot({ url: s.base + '/v1', model: 'm', key: 'tpm-429' });
      ctLegacy._buildAIUrl = () => s.base + '/v1/chat/completions';

      let legacyErr = null;
      try { await cq.callAI('测试旧通道', 64, null, { maxRetries: 1 }); } catch (e) { legacyErr = e; }
      assert.ok(legacyErr && legacyErr.status === 403 && legacyErr.quotaExhausted === true, 'legacy callAI 403 quota: ' + (legacyErr && legacyErr.message));
      assert.equal(legacyErr.message, 'HTTP 403', '旧版 callAI 403 不得把中转余额/原文塞进 error.message');
      assert.ok(!JSON.stringify(legacyErr).includes('1.825692') && !JSON.stringify(legacyErr).includes('本次推演机密'), '旧版 callAI 403 lastRaw 亦不得泄余额与原文');
      assert.match(cq._tmAiErrHuman(legacyErr), /额度不足|欠费/);

      let legacyForbidErr = null;
      try { await cf.callAI('测试旧通道普通403', 64, null, { maxRetries: 1 }); } catch (e) { legacyForbidErr = e; }
      assert.ok(legacyForbidErr && legacyForbidErr.status === 403 && !legacyForbidErr.quotaExhausted);
      assert.equal(legacyForbidErr.message, 'HTTP 403', '旧版 callAI 普通 403 亦不塞原文');
      assert.match(cf._tmAiErrHuman(legacyForbidErr), /拒绝访问（403）/);

      const beforeLegacyQ429 = hits['Bearer quota-429-not-rl'] || 0;
      let legacyQ429Err = null;
      try { await c429q.callAI('测试旧通道欠费429', 64, null, { maxRetries: 1 }); } catch (e) { legacyQ429Err = e; }
      assert.ok(legacyQ429Err && legacyQ429Err.status === 429 && legacyQ429Err.quotaExhausted === true);
      assert.equal(legacyQ429Err.message, 'HTTP 429', '旧版 callAI 明确欠费 429 不塞原文');
      assert.equal(hits['Bearer quota-429-not-rl'] - beforeLegacyQ429, 1, '旧版 callAI 明确欠费 429 不退避重试');
      assert.match(c429q._tmAiErrHuman(legacyQ429Err), /额度不足|欠费/);

      const beforeToolsQ429 = hits['Bearer quota-429-not-rl'] || 0;
      const toolsQ429Res = await c429q.callAIWithTools('测试工具欠费429', TOOLS, { maxRetries: 1 });
      assert.ok(toolsQ429Res && toolsQ429Res.error && toolsQ429Res.error.status === 429 && toolsQ429Res.error.quotaExhausted === true);
      assert.equal(hits['Bearer quota-429-not-rl'] - beforeToolsQ429, 1, 'callAIWithTools 明确欠费 429 不退避重试');
      assert.match(c429q._tmAiErrHuman(toolsQ429Res.error), /额度不足|欠费/);

      const beforeLegacyTpm = hits['Bearer tpm-429'] || 0;
      let legacyTpmErr = null;
      try { await ctLegacy.callAI('测试旧通道限速429', 64, null, { maxRetries: 1 }); } catch (e) { legacyTpmErr = e; }
      assert.ok(legacyTpmErr && legacyTpmErr.status === 429 && !legacyTpmErr.quotaExhausted);
      assert.equal(hits['Bearer tpm-429'] - beforeLegacyTpm, 2, '旧版 callAI 429 TPM 限速仍退避重试一次');
      assert.match(ctLegacy._tmAiErrHuman(legacyTpmErr), /429/);

      let streamErr = null;
      try { await cq._callAIMessagesStreamDirect([{ role: 'user', content: '测试流式通道' }], 64, { maxRetries: 0 }); } catch (e) { streamErr = e; }
      assert.ok(streamErr && streamErr.status === 403 && streamErr.quotaExhausted === true, 'stream 403 quota: ' + (streamErr && streamErr.message));
      assert.equal(streamErr.message, 'HTTP 403', '流式错误原文不塞进 message');
      assert.match(cq._tmAiErrHuman(streamErr), /额度不足|欠费/);

      let streamForbidErr = null;
      try { await cf._callAIMessagesStreamDirect([{ role: 'user', content: '测试流式普通403' }], 64, { maxRetries: 0 }); } catch (e) { streamForbidErr = e; }
      assert.ok(streamForbidErr && streamForbidErr.status === 403 && !streamForbidErr.quotaExhausted);
      assert.match(cf._tmAiErrHuman(streamForbidErr), /拒绝访问（403）/);
    } finally { await s.close(); }
  });

  await test('代理不认缓存标记：撞 400 脱掉重发一次，本会话之后不再打', async () => {
    const s = await stub((row) => {
      const marked = JSON.stringify(row.body).includes('cache_control');
      if (marked) return { status: 400, json: { error: { message: 'Extra inputs are not permitted: cache_control' } } };
      return { json: { content: [{ type: 'text', text: '好。' }], stop_reason: 'end_turn', usage: { input_tokens: 5, output_tokens: 1 } } };
    });
    try {
      const c = boot({ url: s.base + '/v1/messages', model: 'claude-sonnet-4-6' });
      const r1 = await c.callAIConversation(conversation(), {});
      assert.equal(r1.ok, true, JSON.stringify(r1.error)); assert.equal(r1.transport, 'native'); assert.equal(s.seen.length, 2);
      assert.equal(vm.runInContext('_aiCacheCtrlDisabled', c), true);
      const r2 = await c.callAIConversation(conversation(), {});
      assert.equal(r2.ok, true); assert.equal(s.seen.length, 3, '会话闸置位后不再先撞 400');
    } finally { await s.close(); }
  });

  await test('对话本身对不上就不发：调用没有回执、回执没有调用、末尾是模型的话', async () => {
    let hits = 0;
    const s = await stub(() => { hits++; return { json: {} }; });
    try {
      const c = boot({ url: s.base + '/v1', model: 'm' });
      const call = { role: 'assistant', text: '', toolCalls: [{ id: 'a', name: '查人', input: {} }] };
      const cases = [
        [conversation({ messages: [{ role: 'user', text: '令' }, call, { role: 'user', text: '又一句' }] }), /没有回执/],
        [conversation({ messages: [{ role: 'user', text: '令' }, call, { role: 'tool', results: [{ id: 'b', content: 'x' }] }] }), /没有对应的工具调用/],
        [conversation({ messages: [{ role: 'user', text: '令' }, { role: 'assistant', text: '好' }] }), /末尾是模型的话/]
      ];
      for (const [conv, re] of cases) {
        const r = await c.callAIConversation(conv, {});
        assert.equal(r.ok, false); assert.equal(r.error.code, 'conversation-invalid'); assert.match(r.error.message, re);
      }
      assert.equal(hits, 0);
    } finally { await s.close(); }
  });

  await test('后补的话（notes）：发过的一字不改，Anthropic、Gemini 另起一块，OpenAI 接在原文后面，空的不发；调用编号按调用方给的轮次', async () => {
    const note = '【空回答】上一轮没说话也没调工具。';
    const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'cache_control' ? undefined : x)));
    const sa = await stub((row) => { anthropicRules(row.body, []); return { json: { content: [{ type: 'text', text: '好。' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 2 } } }; });
    try {
      const c = boot({ url: sa.base + '/v1/messages', model: 'claude-x' });
      const conv = conversation();
      assert.equal((await c.callAIConversation(conv, {})).ok, true);
      conv.messages[0].notes = [note, '  '];
      assert.equal((await c.callAIConversation(conv, {})).ok, true);
      assert.ok(sa.seen.every((r) => !r.violation), sa.seen.map((r) => r.violation).join('; '));
      const [a, b] = sa.seen.map((r) => strip(r.body.messages[0].content));
      eq(b.slice(0, a.length), a, '发过的块一字不改');
      eq(b.slice(a.length), [{ type: 'text', text: note }]);
    } finally { await sa.close(); }

    const so = await stub(() => ({ json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '好。' } }] } }));
    try {
      const c = boot({ url: so.base + '/v1', model: 'm' });
      const conv = conversation();
      await c.callAIConversation(conv, {});
      conv.messages[0].notes = [note];
      await c.callAIConversation(conv, {});
      const [a, b] = so.seen.map((r) => r.body.messages[1].content);
      assert.equal(b, a + '\n\n' + note);
    } finally { await so.close(); }

    const sg = await stub((row, n) => n === 1
      ? { json: { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: '查人', args: { 名: '张允登' } } }] }, finishReason: 'STOP' }] } }
      : { json: { candidates: [{ content: { role: 'model', parts: [{ text: '好。' }] }, finishReason: 'STOP' }] } });
    try {
      const c = boot({ url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3-pro' });
      c.fetch = (url, init) => fetch(String(url).replace('https://generativelanguage.googleapis.com', sg.base), init);
      const conv = conversation();
      const r1 = await c.callAIConversation(conv, { round: 7 });
      eq(r1.toolCalls.map((t) => t.id), ['g7_1'], '对话压过前情以后，按条数数轮次会编出重复的编号');
      conv.messages.push(r1.assistant, receipt(r1, () => '张允登，延安知府。'));
      await c.callAIConversation(conv, {});
      conv.messages[2].notes = [note];
      await c.callAIConversation(conv, {});
      const [a, b] = [sg.seen[1], sg.seen[2]].map((r) => r.body.contents[2].parts);
      eq(b.slice(0, a.length), a, '回执那条发过的部分一字不改');
      eq(b.slice(a.length), [{ text: note }]);
    } finally { await sg.close(); }
  });

  await test('Gemini 工具模式：默认发 parametersJsonSchema 保留 additionalProperties；旧中转 400 拒收时自动清洗为 parameters 重试', async () => {
    const toolsWithStrict = [{
      name: 'viewDocket',
      description: '看案单',
      parameters: { type: 'object', additionalProperties: false, properties: {} }
    }, {
      name: 'inspect_person',
      description: '查人',
      parameters: { type: 'object', additionalProperties: false, properties: { who: { type: ['string', 'number'] } }, required: ['who'] }
    }];
    const s = await stub((row, n) => {
      const decls = row.body.tools && row.body.tools[0] && row.body.tools[0].functionDeclarations;
      need(Array.isArray(decls) && decls.length === 2, '工具清单不对');
      if (n === 1) {
        need(decls[0].parametersJsonSchema && decls[0].parametersJsonSchema.additionalProperties === false, '首轮应发 parametersJsonSchema');
        need(decls[0].parameters === undefined, '首轮不应同时发 parameters');
        return { status: 400, json: { error: { message: 'Unknown name "parametersJsonSchema" at tools[0].function_declarations[0]' } } };
      }
      need(decls[0].parametersJsonSchema === undefined, '回退后应移除 parametersJsonSchema');
      need(decls[0].parameters === undefined, '空属性工具回退后应省略空 parameters');
      need(decls[1].parameters && decls[1].parameters.additionalProperties === undefined && decls[1].parameters.properties.who.type === 'string', '回退后应清洗 additionalProperties 与数组 type');
      return { json: { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'viewDocket', args: {} } }] }, finishReason: 'STOP' }] } };
    });
    try {
      const c = boot({ url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3-flash-preview' });
      c.fetch = (url, init) => fetch(String(url).replace('https://generativelanguage.googleapis.com', s.base), init);
      const r = await c.callAIConversation(conversation({ tools: toolsWithStrict }), {});
      assert.equal(r.ok, true, JSON.stringify(r.error));
      assert.equal(r.transport, 'native', '旧中转回退清洗 parameters 后应仍保持原生工具调用，不降级文字协议');
      assert.equal(r.switched, null);
      assert.equal(r.toolCalls[0].name, 'viewDocket');
      assert.equal(s.seen.length, 2);
      assert.ok(s.seen.every((x) => !x.violation), s.seen.map((x) => x.violation).join('; '));
    } finally { await s.close(); }
  });

  await test('前缀缓存优化：Anthropic 三断点（tools/静系统词/末条）、OpenAI 路径 Claude 缓存与 400 拍平自愈、OpenAI 官方 prompt_cache_key', async () => {
    // 1. Anthropic：工具末尾 + 静系统词拆分断点 + 末条消息三断点（总计 ≤3）
    const sysWithVolatile = '【你是本局的裁判】静前缀规则\n\n【层0·问天在册指令】易变规则\n\n【本局心得清单】\n· 心得一：战时';
    const sa = await stub((row) => {
      need(row.body.tools[row.body.tools.length - 1].cache_control?.type === 'ephemeral', 'Anthropic 工具清单末尾应打缓存断点');
      need(row.body.system.length === 2, '带易变尾段的系统词应拆成静前缀与动尾段两块');
      need(row.body.system[0].cache_control?.type === 'ephemeral' && !row.body.system[1].cache_control, '只有静前缀 system[0] 打断点');
      need(row.body.system[0].text === '【你是本局的裁判】静前缀规则' && row.body.system[1].text.startsWith('【层0·'), '静动切分位置不对');
      return { json: { content: [{ type: 'text', text: '好。' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 80 } } };
    });
    try {
      const ca = boot({ url: sa.base + '/v1/messages', model: 'claude-sonnet-4-6' });
      const ra = await ca.callAIConversation(conversation({ system: sysWithVolatile }), {});
      assert.equal(ra.ok, true, JSON.stringify(ra.error));
      assert.equal(ra.usage.cacheRead, 80);
    } finally { await sa.close(); }

    // 2. OpenAI 兼容接口跑 Claude：打 cache_control，遇代理 400 脱标记并拍回纯字符串自愈，且完整解析 cache_read/cache_creation
    const so = await stub((row, n) => {
      const sysMsg = row.body.messages[0];
      if (n === 1) {
        need(Array.isArray(sysMsg.content) && sysMsg.content[0].cache_control?.type === 'ephemeral', 'OpenAI 路径 Claude 应给系统词打 cache_control');
        need(row.body.prompt_cache_key === undefined, '三方中转不发 prompt_cache_key');
        return { status: 400, json: { error: { message: 'cache_control not supported on this proxy' } } };
      }
      need(typeof sysMsg.content === 'string', '400 自愈后系统词应拍回纯字符串');
      need(!JSON.stringify(row.body).includes('cache_control'), '400 自愈后不应残留 cache_control');
      return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '好。' } }], usage: { prompt_tokens: 100, completion_tokens: 5, cache_read_input_tokens: 60, cache_creation_input_tokens: 20 } } };
    });
    try {
      const co = boot({ url: so.base + '/v1', model: 'claude-sonnet-4-6' });
      const ro = await co.callAIConversation(conversation({ system: sysWithVolatile }), { cacheKey: 'tm-ref-camp1' });
      assert.equal(ro.ok, true, JSON.stringify(ro.error));
      assert.equal(ro.usage.cacheRead, 60);
      assert.equal(ro.usage.cacheWrite, 20);
      assert.equal(so.seen.length, 2);
    } finally { await so.close(); }

    // 3. OpenAI 官方地址：带 prompt_cache_key 路由到同缓存分片
    const sop = await stub((row) => {
      need(row.body.prompt_cache_key === 'tm-ref-camp1', 'OpenAI 官方地址应附带 prompt_cache_key');
      return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '好。' } }], usage: { prompt_tokens: 100, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 75 } } } };
    });
    try {
      const cop = boot({ url: 'https://api.openai.com/v1', model: 'gpt-4.1' });
      cop.fetch = (url, init) => fetch(String(url).replace('https://api.openai.com', sop.base), init);
      const rop = await cop.callAIConversation(conversation(), { cacheKey: 'tm-ref-camp1' });
      assert.equal(rop.ok, true, JSON.stringify(rop.error));
      assert.equal(rop.usage.cacheRead, 75);
    } finally { await sop.close(); }
    // 4. 中转静默丢弃大型工具清单（HTTP 200 且 prompt_tokens 远小于 tools 体积）：自动切文字协议重发；实收够大时不误触
    const bigTools = Array.from({ length: 18 }, (_, i) => ({
      name: 'tool_' + i,
      description: '用于模拟大型裁判工具清单的说明文字，确保整组工具定义序列化长度超过两千字符。',
      parameters: { type: 'object', properties: { id: { type: 'string', description: '目标编号' }, note: { type: 'string', description: '附注说明' } }, required: ['id'], additionalProperties: false }
    }));
    const ss = await stub((row, n) => {
      if (n === 1) return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '当前环境没有挂载任何工具。' } }], usage: { prompt_tokens: 180, completion_tokens: 20 } } };
      need(!row.body.tools, '静默丢工具自愈重发时应改走文字协议');
      return { json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '<tool_calls>[{"name":"tool_0","input":{"id":"m1"}}]</tool_calls>' } }], usage: { prompt_tokens: 1600, completion_tokens: 18 } } };
    });
    try {
      const cs = boot({ url: ss.base + '/v1', model: 'relay-strip-tools' });
      const rs = await cs.callAIConversation(conversation({ tools: bigTools }), {});
      assert.equal(rs.ok, true, JSON.stringify(rs.error));
      eq(rs.switched, { from: 'native', reason: 'tools-stripped' });
      assert.equal(rs.transport, 'text');
      assert.equal(rs.toolCalls[0].name, 'tool_0');
      assert.equal(ss.seen.length, 2);
    } finally { await ss.close(); }

    const sok = await stub(() => ({ json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '本期无事。' } }], usage: { prompt_tokens: 2200, completion_tokens: 8 } } }));
    try {
      const cok = boot({ url: sok.base + '/v1', model: 'real-native' });
      const rok = await cok.callAIConversation(conversation({ tools: bigTools }), {});
      assert.equal(rok.ok, true); assert.equal(rok.switched, null); assert.equal(rok.transport, 'native'); assert.equal(sok.seen.length, 1);
    } finally { await sok.close(); }

    // 漏报/零报或轻度少报 usage 的代理不得误触静默丢工具切换
    for (const usage of [undefined, { prompt_tokens: 0, completion_tokens: 8 }, { prompt_tokens: 900, completion_tokens: 8 }]) {
      const sp = await stub(() => ({ json: { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '本期无事。' } }], ...(usage ? { usage } : {}) } }));
      try {
        const cp = boot({ url: sp.base + '/v1', model: 'partial-usage-proxy' });
        const rp = await cp.callAIConversation(conversation({ tools: bigTools }), {});
        assert.equal(rp.ok, true); assert.equal(rp.switched, null); assert.equal(rp.transport, 'native'); assert.equal(sp.seen.length, 1);
      } finally { await sp.close(); }
    }
  });

  await test('端点：按地址判格式（与设置里拉模型列表同一判法）', async () => {
    const c = boot({});
    const ep = (url, model) => { const e = c.TM.AIConversation.endpoint({ url, model, key: 'k' }); return [e.wire, e.url]; };
    assert.deepEqual(ep('https://api.anthropic.com/v1', 'claude-sonnet-4-6'), ['anthropic', 'https://api.anthropic.com/v1/messages']);
    assert.deepEqual(ep('https://relay.example/claude/v1/messages', 'claude-x'), ['anthropic', 'https://relay.example/claude/v1/messages']);
    assert.deepEqual(ep('https://api.anthropic.com/v1/chat/completions', 'claude-x'), ['openai', 'https://api.anthropic.com/v1/chat/completions']);
    assert.deepEqual(ep('https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-3.5-flash'), ['openai', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions']);
    assert.deepEqual(ep('https://generativelanguage.googleapis.com/v1beta', 'models/gemini-3-pro'), ['gemini', 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro:generateContent']);
    assert.deepEqual(ep('https://api.deepseek.com', 'deepseek-chat'), ['openai', 'https://api.deepseek.com/chat/completions']);
  });

  console.log(JSON.stringify({ PASS: pass, FAIL: fail, SKIP: 0, WAIVED: 0 }));
  process.exitCode = fail ? 1 : 0;
})();
