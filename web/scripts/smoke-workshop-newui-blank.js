#!/usr/bin/env node
// 新界面剧本工坊 · 还空着的一页（web/ui/workshop/views/collection.js、tree.js，连同 model/dialect.js 的 bareRoots、model/asks.js 的 emptyAsk）。
//   空卷开出来，哪一页都得有一枚能按的钮：添一条；区划按势力分树，给名录里的几方各起一棵空树，后来添的势力也补得上；
//   键照舆图引擎的写法——玩家这一方记在 player 下，别的记在势力编号下，两边才认得是同一棵。
// 在假文档上开整个工作台（同 smoke-workshop-newui-rail.js），真点那几枚钮，看稿子里多出了什么。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-blank] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  require(path.join(WEB, 'tm-char-full-schema.js'));   // 人物字段规格先装上，工作台不去另载
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-blank-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const { emptyAsk } = await load('ui/workshop/model/asks.js');

    const doc = createDoc({ name: '新稿', playerInfo: { factionName: '甲方' }, characters: [], families: [], factions: [], relations: [], adminHierarchy: {} });
    const shell = createShell({ session: { doc, ui: newUiState(), project: {} } });
    const main = shell.el.find((e) => e.has('ws-main'));
    const buttons = () => { const out = []; (function walk(e) { for (const c of e.children) { if (c.tagName === 'BUTTON') out.push(c); walk(c); } })(main.find((e) => e.has('ws-empty')) || main.find((e) => e.has('ws-dir-tools'))); return out; };
    const press = (word) => { const b = buttons().find((x) => x.textContent.includes(word)); check(b, '有「' + word + '」这枚钮（' + buttons().map((x) => x.textContent).join('、') + '）'); b.click(); };

    // 一列还空着
    shell.navigate({ chapter: 'peopleLineages', key: 'characters' });
    press('添人物');
    check(doc.get(['characters']).length === 1 && !main.find((e) => e.has('ws-empty')), '添了一位，空页换成了他的案头');
    const at = document.activeElement && document.activeElement.dataset.fk;
    check(at === 'characters.0.name', '光标就在他的名字上（' + at + '）');

    // 区划：没有势力时先指去立势力
    shell.navigate({ chapter: 'adminMap', key: 'adminHierarchy' });
    press('先去立势力');
    check(main.find((e) => e.has('ws-head')).textContent.includes('势力'), '到了势力那一页');

    doc.set(['factions'], [{ id: 'fac_a', name: '甲方' }, { id: 'fac_b', name: '乙方' }], '立两方');
    shell.navigate({ chapter: 'adminMap', key: 'adminHierarchy' });
    press('给 2 方各起一树');
    const trees = doc.get(['adminHierarchy']);
    check(Object.keys(trees).join() === 'player,fac_b' && trees.player.factionId === 'fac_a' && trees.fac_b.factionName === '乙方' && trees.fac_b.divisions.length === 0,
      '玩家一方记在 player 下，另一方记在它的编号下（' + JSON.stringify(trees) + '）');
    check(!buttons().some((b) => b.textContent.includes('一方')), '都有了树，不再给「＋ 一方」');

    doc.insert(['factions'], 2, { id: 'fac_c', name: '丙方' }, '再立一方');
    press('一方');
    main.find((e) => e.has('ws-menu')).children[0].click();
    check(doc.get(['adminHierarchy', 'fac_c', 'factionName']) === '丙方' && main.find((e) => e.has('ws-dname')).textContent.startsWith('丙方'), '后来添的丙方也补上一棵，眼下就在看它');
    doc.undo();
    check(!doc.has(['adminHierarchy', 'fac_c']), '起树是一笔，可撤销');

    // 请国师起个头：人物有现成的一句，别的列照时代拟、圈定那一列
    check(emptyAsk({ characters: [] }, ['characters'], '人物').label === '请国师添几位要角', '人物空着，用这一章起手的那一句');
    const fam = emptyAsk({ families: [] }, ['families'], '家族');
    check(fam.pin.join() === 'families' && fam.text.includes('家族'), '别的列圈定了那一列说话（' + fam.text.slice(0, 40) + '……）');

    console.log('[smoke-workshop-newui-blank] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);   // 工作台的暂存计时器不必等它
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
