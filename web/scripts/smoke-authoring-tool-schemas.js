#!/usr/bin/env node
// 国师的工具说明，各家接口都得收得下。有一件写得不合哪一家的规矩，那一家就把整单退回来，国师便一件工具也用不上，只能退到「把调用写成文字」的老办法。
// 各家退回时的原话里说过的规矩（真服务在这里试不了，照原话搭一个样样都挑剔的接口）：
//   OpenAI：array 要写明里头装什么，写在一串类型里的也算
//   Gemini：类型只许写一个；anyOf 旁边不许再写别的；没见过的字眼不收；必填的得是列出来的；几选一只能是文字
//   Kimi：每一格都要有类型；不收 null 那一支
// 国师办事、审阅、答问、讲解、定计划、压前情、想起旧事、试接口，工坊带来的看图、翻书、差事验收、缘由，立意起稿的那张单子：凡交给模型的，都到这个接口上过一遍。
'use strict';
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { copyModules } = require('./lib/workshop-fake-dom.js');
const WEB = path.resolve(__dirname, '..');
globalThis.window = globalThis;
const kept = {};   // 存着的记忆：多过三条，国师开工前才要挑一挑
globalThis.localStorage = { getItem: (k) => kept[k] || null, setItem() {}, removeItem() {} };
for (const f of ['tm-agent-kernel.js', 'editor-authoring-agent.js']) require(path.join(WEB, f));
const A = globalThis.TM.AuthoringAgent;

// ── 挑剔的接口 ──
const KNOWN = new Set(['type', 'description', 'title', 'format', 'nullable', 'enum', 'items', 'minItems', 'maxItems', 'properties', 'required', 'minLength', 'maxLength', 'minimum', 'maximum', 'pattern', 'anyOf', 'example', 'default']);
const TYPES = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array']);
function flaws(s, at) {
  const bad = [], say = (what) => bad.push(at + '：' + what);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return [at + '：不是一格说明'];
  for (const k of Object.keys(s)) if (!KNOWN.has(k)) say('Unknown name "' + k + '"');
  if (s.anyOf) {
    if (Object.keys(s).length > 1) say('schema specified other fields alongside any_of. When using any_of, it must be the only field set');
    s.anyOf.forEach((b, i) => bad.push(...flaws(b, at + '|' + i)));
    return bad;
  }
  if (Array.isArray(s.type)) {
    say('Proto field is not repeating, cannot start list');
    if (s.type.includes('array') && !s.items) say('array schema missing items');
    return bad;
  }
  if (!TYPES.has(s.type)) say('type must be specified, got ' + s.type);
  if (s.type === 'array') { if (!s.items) say('array schema missing items'); else bad.push(...flaws(s.items, at + '[]')); }
  if (s.enum && s.type !== 'string') say('enum: only allowed for STRING type');
  for (const [k, v] of Object.entries(s.properties || {})) bad.push(...flaws(v, at + '.' + k));
  for (const k of s.required || []) if (s.properties && !s.properties[k]) say('required: property ' + k + ' is not defined');
  return bad;
}
const cfg = { url: 'https://picky.invalid/v1', key: 'isolated-regression-only', model: 'controlled', temp: 0.2 };
const seen = new Map(), refused = [];
let answer = () => ({ name: 'finish', input: { summary: '办完了' } });
globalThis.fetch = async (_url, init) => {
  const body = JSON.parse(init.body), given = (body.tools || []).map((t) => t.function);
  if (!given.length) throw new Error('退到把调用写成文字的老办法了，因为 ' + refused.join('；'));
  const bad = given.flatMap((f) => flaws(f.parameters, f.name));
  given.forEach((f) => seen.set(f.name, f));
  if (bad.length) { refused.push(...bad); return new Response(JSON.stringify({ error: { message: 'Invalid schema for function: ' + bad.join('; ') } }), { status: 400 }); }
  const c = answer(given.map((f) => f.name));
  return new Response(JSON.stringify({ choices: [{ message: { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } }] }, finish_reason: 'tool_calls' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
let pass = 0; const errs = [];
async function test(name, fn) {
  seen.clear(); refused.length = 0;
  try { await fn(); assert.deepEqual(refused, [], '接口退回来的'); pass++; console.log('PASS ' + name); } catch (e) { errs.push(name); console.error('FAIL ' + name + '\n' + e.stack); }
}
const once = { cfg, noMemoryRecall: true, conventions: '', maxIterations: 2, maxTokens: 1e6, maxNoToolNudges: 0 };
const loop = (more) => A.runAuthoringLoop(A.makeDraft({ name: '小卷', characters: [{ id: 'c1', name: '甲' }] }), '看看', Object.assign({}, once, more));

(async () => {
  await test('内核里的每一件工具', async () => {
    const r = await A.callWithTools('看看', A.TOOL_SPECS, { cfg, maxRetries: 0 });
    assert.equal(r.toolCalls[0].name, 'finish'); assert(!r.fallback); assert.equal(seen.size, A.TOOL_SPECS.length);
  });
  await test('工坊带来的：看图、翻书、差事验收、写明缘由', async () => {
    const none = async () => ({ ok: true }), port = { seal: (t) => t, open: (v) => ({ value: v }), src: () => null, draw: none, view: none };
    const r = await loop({ toolPacks: false, pictures: port, whys: true, books: { list: none, read: none, search: none, json: none, take: none },
      goals: { report: (todos) => ({ todos, back: [], notes: [] }), recheck: () => [] } });
    assert(r.finished); assert(['viewImage', 'listAttachments', 'todoWrite', 'applyEdit'].every((n) => seen.has(n)));
    assert(seen.get('todoWrite').parameters.properties.todos.items.properties.accept, '差事带着验收');
    assert(seen.get('removeEntity').parameters.properties.reason, '缘由也要了');
  });
  await test('只看不动的几样：审阅、答问、讲解、定计划', async () => {
    for (const [mode, name, input] of [['reviewOnly', 'submitReview', { summary: '好', findings: [] }], ['qaOnly', 'submitAnswer', { answer: '是' }],
      ['explainOnly', 'submitExplanation', { explanation: '如此' }], ['planOnly', 'proposePlan', { steps: ['一'], summary: '如此办' }]]) {
      answer = () => ({ name, input });
      await loop({ [mode]: true });
      assert(seen.has(name), mode + ' 交了差');
    }
    answer = () => ({ name: 'finish', input: { summary: '办完了' } });
  });
  await test('想起旧事、压前情、试接口', async () => {
    kept.tm_aa_memdir = JSON.stringify([1, 2, 3, 4].map((i) => ({ id: 'm' + i, name: 'note-' + i, type: 'user', description: '旧事' + i, body: '第' + i + '桩旧事' })));
    answer = (names) => (names[0] === 'selectMemories' ? { name: names[0], input: { names: ['note-2'] } } : { name: 'finish', input: { summary: '办完了' } });
    const r = await loop({ noMemoryRecall: false }); delete kept.tm_aa_memdir;
    assert(seen.has('selectMemories')); assert.match(JSON.stringify(r.conversation), /第2桩旧事/);
    answer = (names) => ({ name: names[0], input: { summary: '前情如此这般。'.repeat(30), ok: true, reply: 'pong' } });
    const long = [{ role: 'user', text: '补人物' }];
    for (let i = 0; i < 9; i++) long.push({ role: 'assistant', text: '第' + i + '步' + '细说'.repeat(300), toolCalls: [] }, { role: 'user', text: '接着' });
    const packed = await A.compactConversation(long, A.makeDraft({ name: '小卷' }), { cfg, conventions: '' });
    assert(packed.ok, packed.reason + '：' + packed.detail); assert(seen.has('submitSummary'));
    seen.clear();
    const tried = await A.testConnection({ cfg }); assert(tried.ok, tried.error); assert.equal(seen.size, 1);
  });
  await test('立意起稿的那张单子', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-cover-tool-'));
    try {
      const { COVER_TOOL } = await copyModules(dir, ['ui/workshop/model/idea.js'])('ui/workshop/model/idea.js');
      answer = (names) => ({ name: names[0], input: {} });
      await A.callWithTools('写明末', [COVER_TOOL], { cfg, maxRetries: 0 }); assert(seen.has(COVER_TOOL.name));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  console.log(pass + ' PASS, ' + errs.length + ' FAIL' + (errs.length ? '：' + errs.join('、') : ''));
  process.exit(errs.length ? 1 : 0);
})();
