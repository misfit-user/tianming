#!/usr/bin/env node
// 新界面剧本工坊 · 草字（web/ui/workshop/views/scratch.js）：Ctrl+Z 撤的是哪儿的字。外壳、国师席都真开起来，照人的手脚写字、按键。
//   进了稿子的归稿子撤；没进稿子的（笺上的话、检索的词、没写完的数）哪一格写的归哪一格撤，撤完了再轮到稿子——
//   交错着写也不串：在空笺上按一下，不会撤到主案那一格里去，光标也不走。
//   拼字拼得再慢也是一步；替人拟的话盖掉了自己写的，撤得回来；交出去的话不再撤回笺上。
//   落了笔、放弃了，光标回到笺上，在那里按 Ctrl+Z 撤的就是刚落的那一笔，Alt ↓ 照样往下翻。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, all, button, until } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-scratch] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const person = (id, name, title) => ({ id, name, title, age: 40, faction: '朝廷', alive: true, wuchangOverride: { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 } });
const BOOK = () => ({
  id: 'sc-smoke-scratch', name: '试字卷', dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎'), person('c3', '丙', '郎中')],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }], parties: [{ id: 'p1', name: '清议党' }]
});

(async () => {
  installFakeDom();
  installFakeIdb();
  const model = installFakeModel();
  let clock = 1e12;
  Date.now = () => clock;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-scratch-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js'), { createDoc } = await load('ui/workshop/model/doc.js'), { createDock } = await load('ui/workshop/agent/dock.js');
    const doc = createDoc(BOOK()), session = { doc, book: 'scratch', ui: newUiState(), project: {} };
    const shell = createShell({ session, extensions: { dock: createDock } });
    document.body.append(shell.el);
    await until(() => session.agent && session.agent.dock, '国师席');
    const st = session.agent, pad = st.dock.el.find((e) => e.has('ag-in')), main = shell.el.find((e) => e.has('ws-main'));
    const cell = (fk) => main.find((e) => e.dataset.fk === fk), rows = () => all(main, (e) => e.has('ws-row')).length, title = () => doc.get('characters.0.title');

    // 照人的手脚：将写、字换了、写了；拼着字的带上 isComposing
    const write = (f, v, how = 'insertText', init) => { f.focus(); f.send('beforeinput', { inputType: how }); f.value = v; f.send('input', Object.assign({ inputType: how, isComposing: false }, init)); };
    const spell = (f, ...list) => { for (const v of list) { write(f, v, 'insertCompositionText', { isComposing: true }); clock += 4000; } f.send('compositionend'); };
    const press = (key, init) => document.activeElement.send('keydown', Object.assign({ key, ctrlKey: true }, init)), Z = () => press('z'), Y = () => press('y');
    shell.navigate({ chapter: 'peopleLineages', key: 'characters', sel: [['characters'], 0] });

    // ———— 空笺上：撤的是稿子，光标不走 ————
    write(cell('characters.0.title'), '尚书令');
    check(title() === '尚书令', '主案上的字随写随进稿子');
    pad.focus();
    const e = Z();
    check(title() === '尚书' && e.prevented, '在空笺上按 Ctrl+Z，撤的是稿子最后一笔，不交给浏览器：' + title());
    check(document.activeElement === pad && pad.value === '', '光标还在笺上');
    Y();
    check(title() === '尚书令', 'Ctrl+Y 照样重做');
    Z();
    write(cell('characters.0.title'), '尚书令');
    Z();
    check(title() === '尚书' && doc.canRedo(), '就在那一格里撤，撤的也是稿子那一笔，不是另记一笔改回来');

    // ———— 交错着写：各格各撤各的 ————
    write(pad, '先');
    write(pad, '先写');
    write(cell('characters.0.title'), '中书令');
    pad.focus();
    Z();
    check(pad.value === '' && title() === '中书令', '笺上先写、主案后写：在笺上撤，撤的是笺上那一步：' + J([pad.value, title()]));
    Z();
    check(title() === '尚书', '笺上没得撤了，再轮到稿子');

    // ———— 一步一步，撤得回也重做得来 ————
    write(pad, '好的');
    write(pad, '', 'deleteContentBackward');
    Z();
    check(pad.value === '好的', '删空了撤得回来');
    Z();
    check(pad.value === '', '再撤到动笔以前');
    Y();
    check(pad.value === '好的', '重做一步');
    Y();
    check(pad.value === '', '再重做，又删空了');
    Z();
    Z();
    spell(pad, 'c', 'ce', '测');
    spell(pad, '测s', '测试');
    Z();
    check(pad.value === '测', '一回一回拼的字各算一步，拼得再慢也不把拼音撤出来：' + pad.value);
    Z();
    check(pad.value === '' && title() === '尚书', '拼的字撤完了，稿子没动');

    // ———— 检索的词、没写完的数 ————
    write(cell('characters#search'), '乙');
    check(rows() === 1, '名录里只剩寻得的一位');
    Z();
    check(rows() === 3 && cell('characters#search').value === '', '撤的是检索的词，名录跟着放开：' + rows());
    const was = doc.revision, age = cell('characters.0.age');
    write(age, '40岁');
    Z();
    check(age.value === '40' && doc.revision === was, '写了不成数的，没进稿子，也撤得回来：' + age.value);

    // ———— 替人拟的话 ————
    write(pad, '我的话');
    st.dock.say('核一核各人的官职', { send: false });
    check(pad.value === '核一核各人的官职', '话拟在笺上');
    Z();
    check(pad.value === '我的话', '盖掉的那句撤得回来：' + pad.value);
    Z();

    // ———— 展卷开着、正绘着地的，不动稿子 ————
    write(cell('characters.0.title'), '太师');
    const { unroll } = await load('ui/workshop/views/scroll.js'), ask = unroll({ title: '问一句', content: document.createElement('div') });
    pad.focus();
    check(Z().prevented && title() === '太师', '展卷里空着的格子按 Ctrl+Z，不动底下的稿子');
    ask.close();
    pad.blur();
    const old = title();
    check(ask.el.isConnected && Z().prevented && title() !== old, '卷正收着（还没收完），按下的已算数');
    Y();
    check(title() === old, '重做回来');
    const map = document.createElement('canvas');
    map.closest = (s) => (s === '.ws-own-undo' ? map : null);
    map.focus();
    check(!Z().prevented && title() === '太师', '正绘着地：这一下留给舆图，撤落下的点');

    // ———— 落笔、放弃以后 ————
    const round = async () => {
      model.play([[{ name: 'applyEdit', input: { path: 'characters.0.title', value: '丞相', reason: '试' } }], [{ name: 'finish', input: { status: 'completed', summary: '改好了。' } }]]);
      const seen = st.folio;
      st.dock.say('改甲的官职', { send: true });
      await until(() => !st.run && st.folio && st.folio !== seen, '折子');
      document.activeElement = document.body;   // 按过的钮跟着折子收走了，键盘没有着落
    };
    const status = () => st.dock.el.find((x) => x.has('ag-status')).textContent;
    await round();
    button(st.folio.box, '落笔 1 处').click();
    await until(() => title() === '丞相' && document.activeElement !== document.body, '落笔');
    check(document.activeElement === pad && /已落笔/.test(status()), '落了笔，光标回到笺上，接着就能说：' + status());
    Z();
    check(title() === '太师' && pad.value === '', '在笺上按 Ctrl+Z，撤的是刚落的那一笔，不是交出去的话：' + J([title(), pad.value]));
    check(status() === '', '撤了，就不再说「已落笔」：' + status());
    press('ArrowDown', { ctrlKey: false, altKey: true });
    check(session.ui.sel.get('characters') === 1 && document.activeElement === pad, '在笺上按 Alt ↓，主案翻到下一位，光标还在笺上');

    await round();
    button(st.folio.box, '放弃').click();
    check(document.activeElement === pad, '放弃了，光标也回到笺上');
    await round();
    cell('characters.1.title').focus();
    button(st.folio.box, '放弃').click();
    check(document.activeElement === cell('characters.1.title'), '正在主案上写着的，不抢');

    console.log('[smoke-workshop-newui-scratch] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
