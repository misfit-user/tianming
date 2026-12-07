// scripts/lib-referee-stub.js — 裁判测试共用的桩（推演两分·推1b、推1c）
//
// 游戏的接口层（推1a 的多轮调法）、回合录制、TM.AgentKernel、案单、上下文和循环原样装进 vm；桩模型是一个本地 HTTP 服务器，
// 照 Anthropic 的格式按脚本回答（第几次请求回什么），先照 Anthropic 的规矩查整条对话，违规回 400 并记下。
// 桩世界与工具是测试自备的（正式的案单工具、写口是推2、推3 的事）。smoke-referee-loop.js、smoke-referee-context.js、
// smoke-referee-resume.js、smoke-referee-delegate.js、smoke-referee-writes.js 共用；routed 是并着办时按「谁发的」分脚本的桩。
// boot 的第二个参数给各支测试另装游戏文件（写口那支装真落账代码）。
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const assert = require('assert/strict');

const WEB = path.resolve(__dirname, '..');
const FILES = ['tm-ai-request-options.js', 'tm-ai-infra-json.js', 'tm-ai-infra-retry.js', 'tm-ai-infra.js', 'tm-ai-infra-conversation.js', 'tm-turn-recorder.js', 'tm-agent-kernel.js', 'tm-referee-docket.js', 'tm-referee-context.js', 'tm-referee-journal.js', 'tm-referee-delegate.js', 'tm-referee-loop.js'];
const SOURCES = FILES.map((f) => [f, fs.readFileSync(path.join(WEB, f), 'utf8')]);

function need(cond, msg) { if (!cond) throw new Error(msg); }
// vm 里出来的对象原型属于另一个 realm，按 JSON 比
function plain(v) { return JSON.parse(JSON.stringify(v)); }
function eq(actual, expected, msg) { assert.deepEqual(plain(actual), expected, msg); }

// more（可缺）：各支测试另装的游戏文件，before 在裁判的文件之前装、after 在之后装；globals 是另给的全局
function boot(url, more) {
  more = more || {};
  const c = Object.assign({
    console: { log() {}, warn() {}, error() {}, info() {} },
    AbortController, AbortSignal, TextDecoder, TextEncoder, Response, Headers, URL, performance, fetch,
    setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: { getItem() { return null; }, setItem() {} },
    P: { ai: { key: 'synthetic-key', url: url, model: 'stub-model', temp: 0.6, minInterval: 1 }, conf: {} }, // 排队的请求间隔缺省 300ms，测试里不等
    GM: { turn: 3, _campaignId: 'camp', _timelineId: 'tl' }
  }, more.globals || {});
  c.window = c; c.globalThis = c;
  vm.createContext(c);
  const load = (name) => vm.runInContext(fs.readFileSync(path.join(WEB, name), 'utf8'), c, { filename: name });
  (more.before || []).forEach(load);
  for (const [name, src] of SOURCES) vm.runInContext(src, c, { filename: name });
  (more.after || []).forEach(load);
  return c;
}

// ─── 桩模型：Anthropic 格式，按第几次请求照脚本回；先照 Anthropic 的规矩查整条对话，违规回 400 并记下 ───
function anthropicRules(body) {
  need(body && Array.isArray(body.messages) && body.messages.length, '缺 messages');
  need(!body.tool_choice, '不该发 tool_choice');
  const ms = body.messages;
  ms.forEach((m, i) => {
    need(m.role === (i % 2 === 0 ? 'user' : 'assistant'), '第 ' + i + ' 条角色不交替');
    need(Array.isArray(m.content) && m.content.length, '第 ' + i + ' 条 content 为空');
    if (m.role !== 'user') return;
    const prevUses = i > 0 ? ms[i - 1].content.filter((b) => b.type === 'tool_use') : [];
    const results = m.content.filter((b) => b.type === 'tool_result');
    const firstOther = m.content.findIndex((b) => b.type !== 'tool_result');
    need(firstOther < 0 || firstOther === results.length, '第 ' + i + ' 条 tool_result 没排在最前');
    need(results.length === prevUses.length, '第 ' + i + ' 条 tool_result 个数和上一条 tool_use 不符');
    prevUses.forEach((u) => need(results.some((r) => r.tool_use_id === u.id), 'tool_use ' + u.id + ' 没有结果'));
  });
  need(ms[ms.length - 1].role === 'user', '末条不是 user');
}
function model() {
  let seq = 0;
  const usage = { input_tokens: 100, output_tokens: 10 };
  const msg = (content, stop) => ({ json: { id: 'msg_' + (++seq), type: 'message', role: 'assistant', model: 'stub-model', content, stop_reason: stop, usage } });
  return {
    use: (calls, text) => msg([...(text ? [{ type: 'text', text }] : []), ...calls.map(([name, input]) => ({ type: 'tool_use', id: 'toolu_' + (++seq), name, input }))], 'tool_use'),
    say: (text) => msg([{ type: 'text', text }], 'end_turn'),
    empty: () => msg([], 'end_turn'),
    thinkOnly: () => msg([{ type: 'thinking', thinking: '想了想', signature: 'sig-' + (++seq) }], 'end_turn'),
    cut: (calls) => { const r = msg(calls.map(([name, input]) => ({ type: 'tool_use', id: 'toolu_' + (++seq), name, input })), 'max_tokens'); return r; },
    refuse: () => msg([], 'refusal'),
    stopReason: (stop) => msg([{ type: 'text', text: '……' }], stop),
    fail: (status, message, headers) => ({ status, headers, json: { type: 'error', error: { type: 'api_error', message } } })
  };
}
function stub(steps, opts) {
  opts = opts || {};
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
      try {
        anthropicRules(body);
        const step = opts.route ? opts.route(row, seen.length) : steps[seen.length - 1];
        need(step, '脚本没有第 ' + seen.length + ' 次请求');
        out = typeof step === 'function' ? step(row, seen.length) : step;
        // 按收到的请求报用量（opts.usage(row) → Anthropic 的 usage），测上下文的估算、校准和水位
        if (opts.usage && out && out.json && out.json.type === 'message') out = Object.assign({}, out, { json: Object.assign({}, out.json, { usage: opts.usage(row) }) });
      } catch (violation) {
        row.violation = String(violation && violation.message || violation);
        out = { status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'stub-violation: ' + row.violation } } };
      }
      const send = () => {
        if (res.destroyed || res.writableEnded) return;
        if (out.breakBody) {
          // 回答头先到，正文写一半就断：断流
          res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '4096' });
          res.flushHeaders();
          res.write('{"id":"msg_x","type":"message","content":[');
          setTimeout(() => res.destroy(), 20);
          return;
        }
        res.writeHead(out.status || 200, Object.assign({ 'Content-Type': 'application/json' }, out.headers || {}));
        res.end(JSON.stringify(out.json));
      };
      if (out.delayMs) setTimeout(send, out.delayMs); else send();
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    resolve({ seen, url: 'http://127.0.0.1:' + server.address().port + '/v1/messages', close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(r); }) });
  }));
}
function lastText(row) {
  const m = row.body.messages[row.body.messages.length - 1];
  return m.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}
function lastResults(row) {
  const m = row.body.messages[row.body.messages.length - 1];
  return m.content.filter((b) => b.type === 'tool_result');
}
function noViolations(s) { s.seen.forEach((r, i) => need(!r.violation, '第 ' + (i + 1) + ' 次请求违规：' + r.violation)); }

// ─── 桩世界与工具（测试自备；正式的案单工具、写口是推2、推3 的事） ───
function fixture(c, extra) {
  const w = { grain: 100, log: [] };
  const holder = {};
  const tools = [
    { name: 'look', description: '看案单', effect: 'read', parameters: { type: 'object', properties: {} }, handler: (input, ctx) => ({ ok: true, text: ctx.docket.render() }) },
    { name: 'open', description: '调卷', effect: 'read', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      handler: (input, ctx) => { const r = ctx.docket.activate(input.id); return r.ok ? { ok: true, text: '案卷：' + r.item.title } : { ok: false, reason: r.reason }; } },
    { name: 'grain', description: '改粮', effect: 'runtime-write', parameters: { type: 'object', properties: { delta: { type: 'integer' } }, required: ['delta'], additionalProperties: false },
      handler: (input) => { const before = w.grain; w.grain += input.delta; w.log.push(input.delta); return { ok: true, changed: input.delta !== 0, text: '粮 ' + before + ' → ' + w.grain }; } },
    { name: 'close', description: '结案', effect: 'control', parameters: { type: 'object', properties: { id: { type: 'string' }, account: { type: 'string' } }, required: ['id', 'account'] },
      handler: (input, ctx) => { const r = ctx.docket.close(input.id, { account: input.account }); return r.ok ? { ok: true, text: input.id + ' 已结' } : { ok: false, reason: r.reason }; } },
    { name: 'add', description: '增补', effect: 'control', parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
      handler: (input, ctx) => { const r = ctx.docket.add({ title: input.title }); return r.ok ? { ok: true, text: '立了 ' + r.item.id } : { ok: false, reason: r.reason }; } },
    { name: 'halt', description: '（测试用：模拟玩家在工具执行中途点了停）', effect: 'read', parameters: { type: 'object', properties: {} }, handler: () => { holder.run.stop(); return { ok: true, text: '记下了' }; } },
    { name: 'explode', description: '（测试用：执行出错）', effect: 'runtime-write', parameters: { type: 'object', properties: {} }, handler: () => { throw new Error('账本锁住了'); } }
  ].concat(typeof (extra && extra.addTools) === 'function' ? extra.addTools(w) : []); // 各支测试另加的桩工具
  const sleeps = [];
  const opts = Object.assign({
    system: '你是裁判。', firstMessage: '这次推演的案单：\n- m1「赈济河南」\n- m2「议和」', tools, items: [{ title: '赈济河南' }, { title: '议和' }],
    callOptions: { maxRetries: 0 }, sleep: (ms) => { sleeps.push(ms); return Promise.resolve(); }
  }, extra || {});
  delete opts.addTools;
  const run = c.TM.Referee.createRun(opts);
  holder.run = run;
  return { run, w, sleeps };
}
async function session(steps, extra, stubOpts) {
  const s = await stub(steps, stubOpts);
  const c = boot(s.url);
  const f = fixture(c, extra);
  return Object.assign(f, { s, c });
}
const closeBoth = (m) => m.use([['close', { id: 'm1', account: '拨粮赈济' }], ['close', { id: 'm2', account: '遣使议和' }]]);

// 请求里的第一条消息（主裁判的开场，或子裁判的【分办】）
const firstText = (row) => row.body.messages[0].content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
// 并着办时几位的请求交错到桩上：按请求里的第一条消息认是谁（主裁判，或子裁判 sN、拒答单办的 jN），各照各的脚本（stub 的 route）。
// delay[谁] 是桩回答前等多久（毫秒），造「谁的回答先到」；peak 是同一时刻桩上压着几个没回的请求
function routed(scripts, delay) {
  const count = {}, arrived = [];
  let open = 0, peak = 0;
  const who = (row) => { const m = firstText(row).match(/你是子裁判 ([sj]\d+)/); return m ? m[1] : 'main'; };
  return {
    arrived, peak: () => peak,
    route: (row) => {
      const w = who(row);
      count[w] = (count[w] || 0) + 1;
      arrived.push(w + '#' + count[w]);
      const step = (scripts[w] || [])[count[w] - 1];
      if (!step) return null;
      const ms = (delay && delay[w]) || 0;
      open++; peak = Math.max(peak, open);
      setTimeout(() => { open--; }, ms);
      return Object.assign({}, step, { delayMs: ms });
    }
  };
}

module.exports = { FILES, need, plain, eq, boot, anthropicRules, model, stub, lastText, lastResults, noViolations, fixture, session, closeBoth, firstText, routed };
