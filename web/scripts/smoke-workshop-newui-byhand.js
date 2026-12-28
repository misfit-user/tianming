#!/usr/bin/env node
'use strict';
// 作者亲手动过的，国师下一句就知道（web/ui/workshop/agent/{byhand,dock}.js）：
//   上回看过稿子以后作者自己写的、撤的，随下一句交办一起说给它，说过不再说；写了又撤的、国师自己落的不算；
//   手上还压着没落的草稿时，讲明草稿里是旧的。问一句不接对话，留着给下一句；另起话头从头读稿，不必说。
// 席、核心都是真的，只有模型是照本子念的。
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, button, until } = require('./lib/workshop-fake-model.js');

let passed = 0;
const check = (ok, name) => { if (!ok) throw new Error('[smoke-workshop-newui-byhand] FAIL ' + name); passed++; };
const BOOK = { id: 'h', name: '甲朝', overview: '甲朝初年。', playerInfo: { characterName: '甲', factionId: 'f1', factionName: '甲朝' }, factions: [{ id: 'f1', name: '甲朝' }],
  characters: ['甲', '乙', '丙'].map((name, i) => ({ id: 'c' + i, name, faction: '甲朝', factionId: 'f1', title: '官', loyalty: 60 })) };
const end = (summary, status = 'completed') => ({ name: 'finish', input: { status, summary } }), edit = (p, value) => ({ name: 'applyEdit', input: { path: p, value, reason: '交办' } });

(async () => {
  installFakeDom();
  installFakeIdb();
  document.addEventListener = () => {};
  const model = installFakeModel(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-byhand-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const seat = await seatDock(load, model, BOOK), { st, dock, doc, say } = seat;
    // 说一句，国师听到的「作者亲手动过」那一条（没有就是空的）
    const heard = async (text, rounds) => {
      const n = model.asked.length;
      model.play(rounds || [[end('知道了')]]);
      await say(text);
      const said = JSON.parse(model.asked[n]).filter((m) => m.role === 'user').pop(), words = typeof said.content === 'string' ? said.content : said.content.map((c) => c.text || '').join('');
      return (words.match(/作者亲手动过[^\n]*/) || [''])[0];
    };
    await until(() => !st.waking, '国师就座');

    doc.set(['characters', 1, 'title'], '尚书', '改「乙」头衔');
    check(await heard('先看看') === '', '头一句：国师从头读稿，不必说');

    doc.set(['characters', 1, 'title'], '侍郎', '改「乙」头衔');
    doc.set(['characters', 2, 'loyalty'], 30, '改「丙」忠诚');
    doc.set(['overview'], '写坏了', '改剧本概述');
    doc.undo();
    let told = await heard('再看看');
    check(told === '作者亲手动过 2 处：「改「丙」忠诚」、「改「乙」头衔」', '两处都说给它，新近的在前；写了又撤的不算：' + told);
    check(await heard('还有么') === '', '说过的不再说');

    doc.undo();
    told = await heard('再看一遍');
    check(told === '作者亲手动过 1 处：撤回自己的「改「丙」忠诚」', '先前说过的又撤了，也说：' + told);

    // 国师自己落的不算；折子还压着时，讲明草稿里是旧的
    check(await heard('把概述写厚一些', [[edit('overview', '甲朝初年，百废待兴。')], [end('写好了')]]) === '' && !!st.folio, '出了折子');
    doc.set(['characters', 0, 'title'], '君', '改「甲」头衔');
    const asked = model.asked.length;
    model.play([[{ name: 'submitAnswer', input: { answer: '是。' } }]]);
    await say('/问 甲是谁');
    check(model.asked.length > asked && !model.asked[asked].includes('作者亲手动过'), '问一句不接对话，听不到');
    told = await heard('再厚一些', [[edit('overview', '甲朝初年，百废待兴，四方未定。')], [end('写好了')]]);
    check(told.startsWith('作者亲手动过 1 处：「改「甲」头衔」') && told.includes('草稿里还是旧的'), '接着没落的草稿改：说明草稿里没有这一笔：' + told);
    button(st.folio.acts, '落笔').click();
    await until(() => doc.get(['overview']).includes('四方未定') && !st.folio, '落笔');
    await seat.settled();
    check(await heard('好') === '', '国师自己落的不算作者动过');

    // 动得多：新近的几处写名，余下的报个数，一条话不超过两百字
    for (let i = 0; i < 40; i++) doc.set(['characters', i % 3, '备' + i], '一', '改「某某」的第 ' + i + ' 样事项');
    told = await heard('看看这些');
    check(told.startsWith('作者亲手动过 40 处：「改「某某」的第 39 样事项」') && told.endsWith('……') && told.length <= 200, '动得多的只举新近几处（' + told.length + ' 字）');

    doc.set(['characters', 1, 'title'], '尚书', '改「乙」头衔');
    button(dock.el, '新话').click();
    await until(() => !st.rows.length, '另起话头');
    check(await heard('从头说') === '' && (doc.set(['characters', 1, 'title'], '侍郎', '改「乙」头衔'), await heard('再说')).includes('1 处'), '另起话头：从头读稿，不必说；往后动的照说');

    // 换到别的卷再换回来，话接得上；那边动的不算到这一卷头上
    const { createDoc } = await load('ui/workshop/model/doc.js'), other = createDoc(Object.assign({}, BOOK, { id: 'o', name: '乙朝' }));
    const sit = (d, book) => { Object.assign(seat.session, { doc: d, book }); dock.setDoc(d); };
    sit(other, 'o');
    await until(() => !st.waking, '翻开乙朝');
    other.set(['overview'], '乙朝初年。', '改乙朝的概述');
    sit(doc, 'h');
    await until(() => !st.waking && st.rows.length, '翻回甲朝，上回的话摆出来');
    told = await heard('接着说');
    check(told === '', '别的卷上动的不算：' + told);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-byhand] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
