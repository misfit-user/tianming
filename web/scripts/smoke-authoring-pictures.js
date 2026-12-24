#!/usr/bin/env node
// 国师内核 · 图（opts.pictures：宿主带来的图匣，剧本工坊用）。
//   国师只见图的编号，见不到图那几万字的编码；写回来的编号换回真图，没有的编号整笔不写；
//   画图：写得进去的才动笔（画一张都要花钱）；给了路径的写稿，没给的摆给玩家挑，玩家说不画的不拦收尾；
//   看图：图摆在工具结果后头，隔几轮收起；估长度时一张图按一千来个词元算；
//   图送不进去：去掉图照样往下走。模型读不了图的记住它，接口不收这一张的只去掉这一张，说给玩家听一回。
'use strict';
const assert = require('assert/strict'), path = require('path');
const WEB = path.resolve(__dirname, '..');
globalThis.window = globalThis;
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
for (const f of ['tm-agent-kernel.js', 'editor-authoring-agent.js']) require(path.join(WEB, f));
const A = globalThis.TM.AuthoringAgent;
const J = (v) => JSON.stringify(v), clone = (v) => JSON.parse(J(v));

const pic = (c, kb = 300) => 'data:image/webp;base64,' + c.repeat(kb * 1024);
const five = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, more) => Object.assign({ id, name, title: '主事', faction: '东国', alive: true, wuchangOverride: Object.assign({}, five) }, more);
const scroll = () => ({ id: 'pictures-smoke', name: '图卷', worldKind: 'fictional', overview: '一卷小稿。',
  characters: [person('c1', '赵甲', { portrait: pic('A') }), person('c2', '钱乙'), person('c3', '孙丙')], factions: [{ id: 'f1', name: '东国', leader: '赵甲' }] });
const call = (name, input = {}) => ({ id: name, name, input });
const END = [call('finish', { summary: '办完了' })];
const opts = (more) => Object.assign({ noMemoryRecall: true, conventions: '', maxIterations: 16, maxTokens: 4000000, maxNoToolNudges: 0 }, more);

// 顶替的图匣：照约定应答，记下内核怎么用它（真的那一只在 ui/workshop/agent/pictures.js）
function chest(more = {}) {
  const list = [], log = [];
  const no = (u) => '图' + (list.indexOf(u) + 1 || list.push(u));
  const at = (ref) => { const m = /^〔?图(\d+)〕?$/.exec(String(ref)); return m ? list[m[1] - 1] || '' : null; };
  return { list, log, seal: (t) => t.replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, (u) => '〔' + no(u) + '〕'), src: (ref) => at(ref) || null,
    open(v) {
      let missing = '';
      const walk = (x) => { const u = typeof x === 'string' ? at(x) : null; if (u === '') missing = missing || x;
        return u || (Array.isArray(x) ? x.map(walk) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)])) : x); };
      return { value: walk(v), missing };
    },
    ahead: (inputs) => { log.push('先画 ' + inputs.map((i) => i.prompt).join('、')); },
    draw: async (input) => { log.push('画 ' + input.prompt); const src = pic(String.fromCharCode(66 + list.length)); return { ok: true, picture: no(src), src }; },
    view: async (input, how) => { log.push('看 ' + input.pictures.join('、') + (how.blind ? '（读不了）' : '')); const all = input.pictures.map((p) => at(p) || how.read(p)); return Object.assign({ ok: true, pictures: all.map(no) }, how.blind ? {} : { images: all, legend: '（要看的：' + all.map(no).join('、') + '）' }); }, ...more };
}
// 照单子答话的模型：每一问看到的对话、工具都留一份（对话后来会被收短，所以另抄）
function model(rounds) {
  const asked = [];
  return { asked, caller: (conversation, tools) => { asked.push({ said: clone(conversation), tools }); return Promise.resolve({ toolCalls: clone(rounds[Math.min(asked.length - 1, rounds.length - 1)]) }); } };
}
async function run(rounds, more = {}, draft = A.makeDraft(scroll())) {
  const m = model(rounds.concat([END])), steps = [];
  const res = await A.runAuthoringLoop(draft, more.request || '照单办', opts({ caller: m.caller, onStep: (s) => steps.push(s), ...more }));
  return { res, draft, asked: m.asked, steps, step: (name, n = 0) => steps.filter((s) => s.name === name)[n].result };
}
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, '[smoke-authoring-pictures] FAIL ' + msg); passed++; };
const bare = (conv) => J(conv.map((t) => Object.assign({}, t, { images: undefined })));   // 除了摆到眼前的图，对话里不该再有图的本文

(async () => {
  // ———— 带了图匣才有的本事 ————
  const has = (tools, name) => tools.find((t) => t.name === name);
  for (const mode of ['', 'planOnly', 'reviewOnly', 'qaOnly', 'explainOnly']) {
    const how = mode ? { [mode]: true } : {}, on = await run([], { pictures: chest(), ...how }), off = await run([], how);
    ok(has(on.asked[0].tools, 'viewImage') && !has(off.asked[0].tools, 'viewImage'), '看图：带了图匣才给' + (mode && '（' + mode + '）'));
    if (!mode) ok(has(on.asked[0].tools, 'generateImage').parameters.properties.from && !has(off.asked[0].tools, 'generateImage').parameters.properties.from
      && J(off.asked[0].tools) === J(A.AGENT_TOOLS.filter((t) => !['webFetch', 'editAtlas', 'layAtlas'].includes(t.name))), '没带的，工具与从前一字不差');
  }

  // ———— 只见编号，写回来换回真图 ————
  const box = chest(), whole = (n) => Object.assign(person('c1', '赵甲'), { title: '尚书', portrait: n });
  const a = await run([[call('getField', { path: 'characters.0' })], [call('applyEdit', { path: 'characters.0', value: whole('图9') })], [call('applyEdit', { path: 'characters.0', value: whole('〔图1〕') })]], { pictures: box, request: '照这张改：' + pic('Z') });
  ok(a.asked.every((q) => !bare(q.said).includes('base64')) && a.asked[0].said[0].text.includes('照这张改：〔图1〕') && bare(a.asked[1].said).includes('〔图2〕'), '对话里只有编号，玩家话里带的图也一样');
  ok(a.step('applyEdit').errorCode === 'no-such-picture' && a.step('applyEdit').reason.includes('图9'), '没有的编号：整笔不写，说清是哪一个');
  ok(a.draft.characters[0].title === '尚书' && a.draft.characters[0].portrait === pic('Z') && a.res.finished, '编号换回真图写进稿子');
  ok(J(a.asked[3].said).includes('〔图1〕"') && !bare(a.res.conversation).includes('base64'), '国师写过的那一笔，对话里留的仍是编号');

  // ———— 画图 ————
  const paint = (input) => call('generateImage', input);
  const b = await run([[paint({ path: 'characters.1.portrait', prompt: '钱乙半身像' }), paint({ prompt: '挑一张' })], [call('copyField', { from: '图2', to: 'characters.2.portrait' })]], { pictures: chest() });
  ok(b.draft.characters[1].portrait === pic('B') && b.draft.characters[2].portrait === pic('C') && b.res.finished, '给了路径的写稿；没给的不写，国师凭编号再放到该放的位置');
  ok(b.step('generateImage').path === 'characters.1.portrait' && b.step('generateImage', 1).picture === '图2' && !J(b.steps.filter((s) => s.name === 'generateImage')).includes('base64'), '回话里只报编号与写到哪');
  ok(b.res.metrics && b.asked.length === 3 && b.steps.every((s) => s.result.ok !== false), '画给玩家挑的不写稿，也算办了事，收尾不拦');

  const wrong = chest(), c = await run([['可画|characters.1.portrait', '|characters.1.portrait', '内部的|_cover', '没这个人|characters.周甲.portrait', '名字上|characters.0.name', '一整列|characters'].map((s) => { const [prompt, path] = s.split('|'); return paint({ path, prompt }); }),
    [call('finish', { status: 'partial', summary: '停' })]], { pictures: wrong });
  ok(J(wrong.log) === J(['先画 可画', '画 可画']) && c.steps.filter((s) => s.name === 'generateImage' && s.result.ok === false && s.result.reason).length === 5, '没说画什么的、写不进去的、不是放图的，都不动笔，各说了为什么：' + J(wrong.log));
  const fence = chest();
  await run([[paint({ path: 'factions.0.leaderPortrait', prompt: '范围外' }), paint({ path: 'characters.2.portrait', prompt: '范围里' })], [call('finish', { status: 'partial', summary: '停' })]], { pictures: fence, allowedCollections: ['characters'] });
  ok(J(fence.log) === J(['先画 范围里', '画 范围里']), '只许动人物的，画到别处的不动笔：' + J(fence.log));

  // 照着稿子里的图画：写路径就取得到那一格；前头还有别的写入的不抢跑，等它写完再读
  const eyes = chest(), at = (how, i) => i.prompt + (i.from || []).map((r) => String(eyes.src(r) || how.read(r)).slice(-1)).join('');
  eyes.seal(pic('Y'));
  await run([[paint({ prompt: '甲', from: ['characters.0.portrait'] }), call('copyField', { from: 'characters.0.portrait', to: 'characters.2.portrait' }), paint({ prompt: '丙', from: ['characters.2.portrait'] }), paint({ prompt: '号', from: ['图1'] })]],
    { pictures: Object.assign(eyes, { ahead: (inputs, how) => { eyes.log.push('先画 ' + inputs.map((i) => at(how, i)).join('、')); }, draw: async (input, how) => { eyes.log.push(at(how, input)); return { ok: true, pictures: [] }; } }) });
  ok(J(eyes.log) === J(['先画 甲A、号Y', '甲A', '丙A', '号Y']), '照着某一格画的，读得到那一格眼下的图；那一格正要换的，等换好了再读：' + J(eyes.log));

  const no = await run([[paint({ path: 'characters.1.portrait', prompt: '钱乙' })]], { pictures: chest({ draw: async () => ({ ok: false, declined: true, reason: '玩家说这回不画。' }) }) });
  ok(no.res.finished && no.res.finishAttempts <= 1 && !no.res.completion.unresolved.length, '玩家说不画：不算没办成，收尾不拦');
  const sick = await run([[paint({ path: 'characters.1.portrait', prompt: '钱乙' })], [call('finish', { summary: '好了' })], [call('finish', { status: 'partial', summary: '图没画成' })]], { pictures: chest({ draw: async () => ({ ok: false, reason: '接口报错' }) }) });
  ok(sick.steps.some((s) => s.name === 'finish' && s.result.errorCode === 'unresolved-writes') && sick.res.completion.unresolved.length === 1, '真没画成的，不许说成办完了');
  const thin = A.makeDraft(scroll()), late = await run([[paint({ path: 'characters.1.portrait', prompt: '钱乙' })], [call('finish', { status: 'partial', summary: '停' })]],
    { pictures: chest({ draw: async () => { thin.characters = thin.characters.slice(0, 1); return { ok: true, picture: '图5', src: pic('Q') }; } }) }, thin);   // 画着的工夫，这一条没了
  ok(late.step('generateImage').ok === false && late.step('generateImage').reason.includes('图5') && late.step('generateImage').reason.includes('copyField'), '画好了却写不进去：报出编号，不必重画');

  // ———— 看图 ————
  const eye = chest(), d = await run([[call('viewImage', { pictures: ['characters.0.portrait'] })], [call('viewImage', { pictures: ['characters.0.portrait'] })]].concat(Array.from({ length: 7 }, (_, i) => [call('note', { text: '记' + i })])), { pictures: eye });
  const tail = d.asked[1].said.slice(-2);
  ok(tail[0].role === 'tool' && tail[1].role === 'user' && J(tail[1].images) === J([pic('A')]) && tail[1].text.includes('图1') && !J(tail[0]).includes('base64'), '图摆在工具结果后头');
  ok(!d.step('viewImage').images && d.step('viewImage').pictures[0] === '图1', '回话里只报编号');
  ok(eye.log.length === 2 && d.asked[2].said.filter((t) => t.images).length === 2, '同一张再看一回，照样真摆上来');
  const used = d.steps.filter((s) => s.name === 'viewImage' || s.name === 'note').map((s) => s.tokensUsed), grew = used[1] - used[0];
  ok(grew > 1000 && grew < 2600, '一张三十万字的图按一千来个词元算：' + grew);
  const end = d.asked[d.asked.length - 1].said;
  A._compactOldToolResults(end, 6, 200, { minTotalSavingsChars: 8000 });   // 用量过了大半，内核自会收一回
  ok(!end.some((t) => t.images) && J(end).split('这几张已经收起').length === 3, '隔了几轮的图收起来，留一句看过哪几张');
  const cost = (said) => A.estimateRun(d.draft, '接着', { conventions: '', priorConversation: said }).perCallInput, heavy = cost(d.asked[2].said) - cost(d.asked[2].said.map((t) => ({ ...t, images: undefined })));
  ok(heavy > 2000 && heavy < 3000, '估一轮用量也不照编码的字数算：两张 ' + heavy);

  // ———— 图送不进去 ————
  const cfg = (model) => ({ url: 'https://pictures.invalid/v1', key: 'synthetic-only', model }), sent = [];
  let refuse = () => null;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body), no = refuse(body), n = (init.body.match(/data:image/g) || []).length;
    sent.push({ model: body.model, n, tools: !!body.tools });
    return no ? new Response(no[1], { status: no[0] }) : new Response(J({ choices: [{ message: { content: '', tool_calls: [{ id: 'x', type: 'function', function: { name: 'finish', arguments: '{"summary":"好"}' } }] }, finish_reason: 'tool_calls' }] }), { headers: { 'Content-Type': 'application/json' } });
  };
  const seen = [{ role: 'user', text: '看看', images: [pic('A', 1)] }], ask = (model, conv = seen) => A.callWithTools(conv, A.AGENT_TOOLS.filter((t) => t.name === 'finish'), { cfg: cfg(model), maxRetries: 0 });
  const withPic = (body) => J(body).includes('data:image');
  refuse = (b) => (withPic(b) ? [400, '{"error":{"message":"This model does not support image input"}}'] : null);
  const r1 = await ask('瞎'), n1 = sent.length, r2 = await ask('瞎');
  ok(r1.imagesOff === 'blind' && r1.toolCalls.length === 1 && J(sent.slice(0, n1).map((s) => s.n)) === '[1,0]', '模型读不了图：去掉图重发一次，照样办事');
  ok(r2.imagesOff === 'blind' && sent.length === n1 + 1 && sent[n1].n === 0, '记住了：往后不再先碰一次壁');
  refuse = () => null; sent.length = 0;
  ok(!(await ask('亮')).imagesOff && sent[0].n === 1, '别的模型照样送图');
  refuse = (b) => (withPic(b) ? [400, '{"error":{"message":"image exceeds 5 MB maximum"}}'] : null); sent.length = 0;
  const r3 = await ask('挑'); refuse = () => null; await ask('挑');
  ok(r3.imagesOff === 'bad' && J(sent.map((s) => s.n)) === '[1,0,1]', '嫌这一张太大：只去掉这一回的，换一张照送');
  refuse = (b) => (withPic(b) ? [413, 'Payload Too Large'] : null); sent.length = 0;
  ok((await ask('窄')).imagesOff === 'bad' && sent.length === 2, '整个请求太大的也一样');
  refuse = (b) => (withPic(b) ? [400, '{"error":{"message":"bad request"}}'] : null); sent.length = 0;
  const r4 = await ask('闷');
  ok(r4.toolCalls.length === 1 && r4.imagesOff === 'blind' && sent[sent.length - 1].n === 0 && sent[sent.length - 1].tools, '没说明白的 400：文本兜底也不成，再试去掉图，仍用原来的工具格式');
  refuse = () => [400, '{"error":{"message":"image model not found"}}']; sent.length = 0;
  await assert.rejects(ask('坏')); passed++;
  ok(sent.length <= 5, '去了图还不成的，报错了事，不来回试：' + sent.length);

  // 一轮活里：说给玩家听一回，往后看图不再送图
  refuse = (b) => (withPic(b) ? [400, '{"error":{"message":"model does not support vision"}}'] : null);
  let turn = 0; const told = [], late1 = chest(), rounds = [[call('viewImage', { pictures: ['characters.0.portrait'] })], [call('viewImage', { pictures: ['characters.0.portrait'] })], END];
  const e = await A.runAuthoringLoop(A.makeDraft(scroll()), '看看赵甲', opts({ pictures: late1, onText: (t) => told.push(t),
    caller: async (conv, tools, o) => { const r = await A.callWithTools(conv, tools, Object.assign({}, o, { cfg: cfg('远') })); return Object.assign(r, { toolCalls: clone(rounds[turn++]) }); } }));
  ok(e.finished && told.filter((t) => t.includes('读不了图')).length === 1, '说给玩家听一回：' + J(told));
  ok(J(late1.log) === J(['看 characters.0.portrait', '看 characters.0.portrait（读不了）']), '往后看图只摆给玩家看');

  // 没带图匣的：照旧画一张写进字段（老编辑器）
  store.set('tm_api_image', J({ url: 'https://pictures.invalid/v1', key: 'k', model: 'm' }));
  globalThis.fetch = async () => new Response(J({ data: [{ b64_json: 'QUJD' }] }), { headers: { 'Content-Type': 'application/json' } });
  const old = await run([[paint({ path: 'characters.1.portrait', prompt: '钱乙' })]]);
  ok(old.draft.characters[1].portrait === 'data:image/png;base64,QUJD', '没带图匣：照旧画一张写进字段');

  console.log('[smoke-authoring-pictures] PASS ' + passed + ' 项');
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
