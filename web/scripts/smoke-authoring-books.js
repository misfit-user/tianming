#!/usr/bin/env node
// 国师内核 · 案头资料的口子（opts.books：宿主管着作者附上的文件，剧本工坊用；真的那一头在 ui/workshop/model/library.js，见 smoke-workshop-newui-books.js）。
//   宿主带了它：工具换成翻检案头的说法，添一样「看目录」；国师要翻什么一字不改交给宿主，宿主回的（等得着的也算）到得了国师耳朵里；
//   从资料里整块搬进草稿：值不经过国师，写不写得进照内核的规矩；只读的问法也翻得了；
//   宿主没带（旧编辑器页）：还是原来那几样，没有「看目录」。
// 宿主把缘由摆给作者看的（opts.whys）：动稿子的几样工具都说得出为什么，不强求；没要的，工具一样不变。
'use strict';
const assert = require('assert/strict'), path = require('path');
const WEB = path.resolve(__dirname, '..');
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
for (const f of ['tm-agent-kernel.js', 'editor-authoring-agent.js']) require(path.join(WEB, f));
const A = globalThis.TM.AuthoringAgent, J = (v) => JSON.stringify(v);

const call = (name, input = {}) => ({ id: name + Math.random(), name, input }), finish = call('finish', { summary: '办完了' });
// 照本子念的模型，一回念一轮；记下每一回交到它手里的话与工具
async function run(rounds, more) {
  const heard = [], given = [], draft = A.makeDraft({ name: '小卷', characters: [{ id: 'c1', name: '甲' }] });
  let n = 0;
  const caller = (conversation, tools) => { heard.push(J(conversation)); given.push(tools); return Promise.resolve({ toolCalls: rounds[n++] || [finish] }); };
  const r = await A.runAuthoringLoop(draft, '照资料写', Object.assign({ noMemoryRecall: true, conventions: '', toolPacks: false, maxIterations: 9, maxTokens: 1e6, maxNoToolNudges: 0, caller }, more));
  return { r, heard, tools: given[0], tool: (name) => given[0].find((t) => t.name === name), result: (name) => (r.transcript.find((t) => t.name === name) || {}).result };
}
// 宿主那一头：来问什么都记下，隔一会儿才答
const BIG = Array.from({ length: 3000 }, (_, i) => ({ id: 'r' + i, name: '某州' + i }));
function host() {
  const asked = [], later = (what, answer) => (input, ctx) => { asked.push([what, input, !!(ctx && 'signal' in ctx)]); return new Promise((ok) => setTimeout(() => ok(typeof answer === 'function' ? answer(input) : answer), 1)); };
  return { asked, port: {
    list: later('list', { ok: true, items: ['旧志.txt（共 90 字）'], total: 1 }), read: later('read', { ok: true, content: '某年某人自岭南来。' }),
    search: later('search', { ok: true, total: 0, hits: [] }), json: later('json', { ok: true, items: ['regions：array 90KB'] }),
    take: later('take', (q) => (q.path === '没有' ? { ok: false, reason: '没有「没有」' } : { ok: true, name: q.name, value: q.path === 'name' ? '搬来的卷名' : BIG, type: 'array', size: 90000 }))
  } };
}
let pass = 0;
async function test(name, fn) { await fn(); pass++; }

(async () => {
  await test('宿主带了案头', async () => {
    const { asked, port } = host(), q = { name: '旧志.txt', section: '卷三', offset: 5 };
    const { r, heard, tool, tools } = await run([[call('listAttachments'), call('readAttachment', q)], [call('searchAttachment', { query: '岭南|嶺南' }), call('readAttachmentJson', { name: '图.json', path: 'map' })], [finish]], { books: port });
    assert(tool('listAttachments') && tool('readAttachment').parameters.properties.section && tools.filter((t) => t.name === 'readAttachment').length === 1, '添了看目录，读资料的说法换成能按章的');
    assert(J(asked) === J([['list', {}, true], ['read', q, true], ['search', { query: '岭南|嶺南' }, true], ['json', { name: '图.json', path: 'map' }, true]]), '要翻什么原样交给宿主：' + J(asked));
    assert(heard[1].includes('旧志.txt（共 90 字）') && heard[1].includes('某年某人自岭南来') && heard[2].includes('regions：array 90KB'), '宿主答的国师听得到');
    assert(r.finished && !r.completion.changedWrites, '光翻资料不算动了稿子');
  });
  await test('整块搬进草稿', async () => {
    const { port } = host();
    const move = (attachmentPath, draftPath, more) => call('applyAttachmentField', Object.assign({ name: '图.json', attachmentPath, draftPath }, more));
    const { r, heard, result } = await run([[move('map.regions', 'refRegions')], [move('name', 'name', { reason: '照原图' })], [finish]], { books: port });
    assert(J(r.draft.refRegions) === J(BIG) && r.draft.name === '搬来的卷名', '搬到了');
    assert(result('applyAttachmentField').ok && !heard.join('').includes('某州2999'), '三千条不经过国师的耳朵');
    const bad = await run([[move('没有', 'name')], [move('name', 'name.x')], [call('finish', { status: 'blocked', summary: '搬不动' })]], { books: host().port }), said = bad.r.transcript.filter((t) => t.name === 'applyAttachmentField').map((t) => t.result);
    assert(said[0].ok === false && /没有「没有」/.test(said[0].reason) && said[1].ok === false && bad.r.draft.name === '小卷', '资料里没有的、不许写的地方，都搬不成，说得出缘故：' + J(said));
  });
  await test('只读的问法也翻得了', async () => {
    const { asked, port } = host();
    const { tool } = await run([[call('searchAttachment', { query: '甲' })], [call('submitAnswer', { answer: '资料里没有' })]], { books: port, qaOnly: true });
    assert(tool('listAttachments') && tool('searchAttachment') && !tool('applyAttachmentField') && asked.length === 1, '翻得了，搬不了');
  });
  await test('宿主没带', async () => {
    const { tool, result } = await run([[call('readAttachment', { name: '旧志.txt' })], [finish]], { attachments: [{ name: '旧志.txt', text: '老规矩：全文在这里。' }] });
    assert(!tool('listAttachments') && !tool('readAttachment').parameters.properties.section && /全文在这里/.test(result('readAttachment').content), '照旧从带来的全文里读');
  });
  await test('宿主把缘由摆给作者看', async () => {
    const plain = (await run([[finish]], {})).tools, asked = (await run([[finish]], { whys: true })).tools, spec = (list, name) => list.find((t) => t.name === name).parameters;
    const less = (p) => ({ ...p, properties: Object.fromEntries(Object.entries(p.properties || {}).filter(([k]) => k !== 'reason')) }), changed = asked.filter((t, i) => J(t) !== J(plain[i])).map((t) => t.name);
    assert(['applyEdit', 'applyPush', 'bulkAdd', 'bulkUpdate', 'multiEdit', 'removeEntity', 'copyField', 'applyAttachmentField'].every((name) => changed.includes(name) && /哪一份、哪一章/.test(spec(asked, name).properties.reason.description) && !(spec(asked, name).required || []).includes('reason')), '动稿子的几样都说得出为什么，不说也行：' + changed.join());
    assert(asked.length === plain.length && asked.every((t, i) => t.name === plain[i].name && J(less(t.parameters)) === J(less(plain[i].parameters))) && !changed.some((name) => /^(get|list|read|search|finish|todo)/.test(name)), '别的一字不改');
    const { r } = await run([[call('applyPush', { path: 'characters', value: { id: 'c2', name: '乙' }, reason: '缺一位史官' })], [finish]], { whys: true });
    assert(r.draft.characters.length === 2 && r.draft.characters[1].reason === undefined, '说的为什么不写进稿子');
  });
  console.log('[smoke-authoring-books] PASS ' + pass + ' 项');
})().then(() => process.exit(0), (err) => { console.error('[smoke-authoring-books] FAIL ' + (err && err.stack ? err.stack : err)); process.exit(1); });
