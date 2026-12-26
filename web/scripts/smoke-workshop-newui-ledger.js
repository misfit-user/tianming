#!/usr/bin/env node
// 新界面剧本工坊 · 改动账（web/ui/workshop/agent/ledger.js 的那一栏，连同外壳、国师席真开起来）：
//   落过的一笔一条，摊开看改了什么；账上撤、账上落回，稿子与那一条当下就跟着变；
//   头一次存卷前后、续写暂存的一份，账都还在。原先存卷时另发一个编号，存之前落的几笔就从账上看不见了。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-ledger] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  installFakeIdb();
  const model = installFakeModel();
  require(path.resolve(__dirname, '..', 'tm-char-full-schema.js'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-ledger-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js'), { createDock } = await load('ui/workshop/agent/dock.js');
    const open = async () => { const s = createShell({ session: { doc: null, ui: newUiState() }, extensions: { dock: createDock } }); document.body.append(s.el); await until(() => button(s.el, '空白卷'), '开卷页'); return s; };
    let shell = await open();
    button(shell.el, '空白卷').click();
    await until(() => shell.session.doc && shell.session.agent, '开了一卷');
    shell.session.doc.set(['name'], '试账卷', '改名');

    const pane = () => shell.el.find((e) => e.has('ag-lg')), rows = () => all(pane(), (e) => e.tagName === 'LI');
    // 收起再打开：照眼下的账重画
    const ledger = async (n) => { if (!pane().hidden) button(shell.el, '改动账').click(); button(shell.el, '改动账').click(); await until(() => rows().length || pane().find((e) => e.has('ag-lgnone')), '改动账'); if (n) await until(() => rows().length === n, n + ' 笔'); return rows(); };
    async function stroke(text, edit) {
      model.play([[edit], [{ name: 'finish', input: { status: 'completed', summary: '好了。' } }]]);
      const n = model.asked.length, st = shell.session.agent;
      st.dock.say(text, { send: true });
      await until(() => model.asked.length > n && !st.run && button(st.log, '落笔'), '折子');
      all(st.log, (e) => e.tagName === 'BUTTON' && e.textContent.startsWith('落笔')).pop().click();
      await until(() => !st.draft, '落笔');
    }
    check(!(await ledger()).length && /还没落过笔/.test(pane().textContent), '还没落过笔时说一声');

    await stroke('添一件器物', { name: 'applyPush', input: { path: 'items', value: { id: 'i1', name: '断剑', desc: '先主旧物，断处犹有血痕。' } } });
    check(pane().hidden, '国师动了手，改动账收起，让出对话来');
    await stroke('写个开场白', { name: 'applyEdit', input: { path: 'opening', value: '雪落无声，边书一夜三至。' } });
    let list = await ledger(2);
    check(list[0].textContent.includes('写个开场白') && list[1].textContent.includes('添一件器物') && /新增\s1\s条/.test(list[1].textContent), '一笔一条，新的在前：' + list.map((x) => x.textContent).join(' / '));
    const past = list[1].find((e) => e.tagName === 'DETAILS');
    past.open = true;
    past.fire('toggle');
    check(/断剑/.test(past.textContent) && /犹有血痕/.test(past.textContent) && !past.find((e) => e.tagName === 'INPUT'), '摊开看改了什么，只看不勾：' + past.textContent);

    // 账上撤、账上落回
    const sc = () => shell.session.doc.scenario;
    button(list[0], '撤回').click();
    await until(() => !sc().opening, '撤回');
    await until(() => rows()[0].has('undone') && button(rows()[0], '落回去'), '那一条当下就说撤了');
    button(rows()[0], '落回去').click();
    await until(() => sc().opening && !rows()[0].has('undone'), '落回去');
    check(!rows()[1].has('undone') && sc().items.some((x) => x.name === '断剑'), '前一笔不受牵连');

    // 存卷前后、续写暂存：账还是那本账
    check(await shell.save(), '存了卷');
    check((await ledger()).length === 2, '头一次存卷之后，存之前落的两笔还在账上：' + pane().textContent);
    await stroke('改开场白', { name: 'applyEdit', input: { path: 'opening', value: '雪霁，城头角声三起。' } });
    await tick(20);
    await shell.close();
    shell.el.remove();
    shell = await open();
    const book = () => shell.el.find((e) => e.has('ws-book-main') && e.textContent.includes('试账卷') && e.textContent.includes('没存'));
    await until(book, '接着写里有这一卷');
    book().click();
    await until(() => shell.session.doc && shell.session.agent, '续写');
    check((await ledger()).length === 3, '续写暂存的那一份：三笔都在：' + pane().textContent);

    console.log('[smoke-workshop-newui-ledger] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
