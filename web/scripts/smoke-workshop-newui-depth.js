#!/usr/bin/env node
'use strict';
// 国师想多深（web/ui/workshop/agent/{dock,compose,connect}.js）：模型浮页里圈一个，或在笺上「/细想」「/快写」。
//   圈了哪一样，这一席往后的话、会审、试接口都带着它去；记在本机；这个模型说不通的圈不了、讲明缘由，换回来还是原先那一样。
// 席、核心、请求层都是真的，只有模型是照本子念的（一样样参数看它收没收到）。
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until } = require('./lib/workshop-fake-model.js');

const J = JSON.stringify;
let passed = 0;
const check = (ok, name) => { if (!ok) throw new Error('[smoke-workshop-newui-depth] FAIL ' + name); passed++; };
const BOOK = (id) => ({ id, name: '甲朝', overview: '甲朝初年。', playerInfo: { characterName: '甲', factionId: 'f1', factionName: '甲朝' }, factions: [{ id: 'f1', name: '甲朝' }],
  characters: [{ id: 'c1', name: '甲', faction: '甲朝', factionId: 'f1', title: '君' }] });
const end = (summary) => ({ name: 'finish', input: { status: 'completed', summary } }), edit = { name: 'applyEdit', input: { path: 'overview', value: '甲朝初年，百废待兴。', reason: '补一句' } };

(async () => {
  installFakeDom();
  installFakeIdb();
  document.addEventListener = () => {};
  const model = installFakeModel(), sent = [], reply = globalThis.fetch, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-depth-'));
  globalThis.fetch = (url, init) => { sent.push(JSON.parse(init.body)); return reply(url, init); };
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const seat = await seatDock(load, model, BOOK('k')), { st, dock, say } = seat, find = (cls) => dock.el.find((e) => e.has(cls));
    const tag = find('ag-model'), pane = find('ag-pop'), pen = find('ag-in'), status = () => find('ag-status').textContent;
    const minds = () => sent.splice(0).map((b) => b.reasoning_effort || '');
    const connect = (name) => localStorage.setItem('tm_api', J({ url: 'http://model.test/v1', key: 'k', model: name }));
    const row = () => { if (!pane.hidden) tag.click(); tag.click(); const box = pane.find((e) => e.has('ag-si')); return { box, words: all(box, (e) => e.tagName === 'BUTTON'), note: pane.children[pane.children.indexOf(box) + 1].textContent }; };
    const ringed = () => row().words.filter((b) => b.has('on')).map((b) => b.textContent).join();
    await until(() => !tag.hidden, '国师就座');

    // ———— 圈一个，往后都带着 ————
    check(row().words.map((b) => b.textContent).join() === '照常,细想,快写' && ringed() === '照常' && row().note.includes('典章'), '起头照常');
    await say('先看看');
    check(minds().join() === '', '照常：一样也不多说');
    row().words[1].click();
    const now = pane.find((e) => e.has('ag-si'));
    check(all(now, (e) => e.has('on')).map((b) => b.textContent).join() === '细想' && document.activeElement === all(now, (e) => e.has('on'))[0] && !pane.hidden && row().note.includes('想透') && tag.title.startsWith('细想 · '), '圈「细想」：圈挪过去，底下的话跟着换，光标还在这一栏');
    await say('再看看');
    check(minds().join() === 'high', '这一问请它细想');
    button(pane.hidden ? (tag.click(), pane) : pane, '试一下').click();
    await until(() => sent.length, '去试');
    check(minds().join() === 'high', '「试一下」试的就是这一样');

    // ———— 笺上说 ————
    pen.value = '/快写 润色概述';
    pen.send('input');
    model.play([[edit], [end('改好了')]]);
    const n = model.asked.length;
    pen.send('keydown', { key: 'Enter' });
    await until(() => model.asked.length > n, '话交到模型手里');
    await seat.settled();
    check(model.asked[n].includes('润色概述') && !model.asked[n].includes('/快写') && minds().join() === 'low,low' && ringed() === '快写', '「/快写 …」：换过去，后面的话当场办');
    model.play(() => [{ name: 'submitReview', input: { summary: '没有大毛病', findings: [] } }]);
    button(st.folio.acts, '会审').click();
    await until(() => sent.length > 1, '两位都请来');
    await seat.settled();
    check(minds().join() === 'low,low', '会审的两位也照这一样');
    button(st.folio.acts, '放弃').click();
    model.play([]);

    // ———— 换了个说不通的模型 ————
    connect('deepseek-r1');
    const cant = row();
    check(ringed() === '照常' && cant.words[2].disabled && !cant.words[1].disabled && cant.note.includes('「快写」用不上：这个模型回回都要先想') && !tag.title.includes('快写'), '省不掉思考的模型：「快写」圈不了，讲明缘由，眼下照常');
    await say('接着看');
    check(minds().join() === '', '说不通的不送');
    pen.value = '/快写 ';
    pen.send('input');
    pen.send('keydown', { key: 'Enter' });
    check(!sent.length && pen.value === '/快写 ' && status().includes('省不掉'), '笺上写「/快写」也换不过去，说一声：' + status());
    pen.value = '';
    connect('m');
    check(ringed() === '快写', '换回来还是「快写」');

    // ———— 接口不收 ————
    connect('n');
    model.play([[{ fail: 400, message: 'Unrecognized request argument supplied: reasoning_effort' }], [end('看过了')]]);
    const t = await say('再办一件');
    check(minds().join() === 'low,' && t.textContent.includes('「快写」没用上：接口退回过') && t.textContent.includes('看过了'), '接口不收：去掉接着办，说一声');
    check(ringed() === '照常' && row().words[2].disabled && row().note.includes('接口退回过') && !row().words[1].disabled, '往后圈不了它，「细想」不受牵连');

    // ———— 记在本机 ————
    connect('m');
    const next = await seatDock(load, model, BOOK('l'));
    await next.say('换一卷');
    check(minds().join() === 'low' && next.st.depth === 'quick', '换一卷、下回再来，还是这一样');
    localStorage.setItem('tm_api', '{}');
    pen.value = '/细想';
    pen.send('input');
    check(pane.textContent.includes('还没接上模型'), '没接模型：单子上说明白');
    pen.value = '';
    pen.send('input');
    tag.click();
    check(pane.textContent.includes('还没接模型') && !pane.find((e) => e.has('ag-si')), '浮页里先接模型，不摆这一栏');
    console.log('[smoke-workshop-newui-depth] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
