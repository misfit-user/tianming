#!/usr/bin/env node
// 新界面剧本工坊 · 检索与告示（web/ui/workshop/views/finder.js、notice.js，连同 model/register.js、shell.js 的 navigate）：
//   在一份够用的假文档上开工作台，真的往横栏那一格里写字、按键，看列出什么、翻到了哪里：
//   · 一类一组、只写一回名，哪一类先列照最合的那一条；空格隔开的几个字都得合着，其中一个可以是类名；多的先列几条，点「还有 N 条」再列；
//   · 官署底下的职、下辖署里的职也寻得着，回车翻到那一署、那一职展开着；
//   · 文中写着的稍停再寻，等不及就回车的照样到；地图里的、程序自记的不寻；
//   · 图上一块、区划一条同名的，平常到区划，正翻着舆图就到图上那一处；
//   · 输入法选字时的回车不算；什么也没寻到，回车就交国师；
//   · 走了再点进来，上回寻的字还在；Esc 罢了的不记，光标回到原来那一格；
//   · 删一条，告示上带「撤回」，按了就回来；稿子又动了一笔，那枚「撤回」就收了（免得撤错）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-finder] FAIL ' + msg);
  passed++;
}
const all = (root, fn, out = []) => { for (const c of root.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const SCROLL = {
  name: '试卷',
  characters: [
    { id: 'c1', name: '李甲', faction: '朝鲜', bio: '生于汉城，幼习弓马，后入义兵，屡却来敌。' },
    { id: 'c2', name: '王乙', faction: '后金', bio: '辽阳人，降将之子，通三国言语。', _memo: '程序自记：此人幼习骑射，后来补的。' }
  ].concat(Array.from({ length: 20 }, (_, i) => ({ id: 'z' + i, name: '赵' + (i + 1), faction: '后金' }))),
  factions: [{ id: 'f1', name: '朝鲜' }, { id: 'f2', name: '后金' }],
  relations: [],
  events: [{ name: '朝鲜来使', type: 'historical' }],
  officeTree: [{ name: '礼部', positions: [{ name: '尚书', holder: '王乙' }], subs: [{ name: '仪制司', positions: [{ name: '郎中', authority: 'decision', desc: '掌嘉礼、军礼，'.repeat(20) }] }] }],
  military: { initialTroops: [{ name: '朝鲜水师', soldiers: 3000 }, { name: '后金前锋', soldiers: 5000 }] },
  map: { regions: [{ name: '汉城', desc: '此地的人幼习弓马，多入行伍之中。' }] },
  adminHierarchy: { player: { name: '朝鲜', divisions: [{ name: '汉城', level: 'prefecture' }] } }
};

(async () => {
  installFakeDom();
  require(path.join(WEB, 'tm-char-full-schema.js'));   // 人物字段规格先装上，工作台不去另载
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-finder-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');

    const doc = createDoc(SCROLL), session = { doc, ui: newUiState(), project: {} }, said = [];
    const shell = createShell({ session, extensions: { dock: async () => ({ el: document.createElement('div'), say: (text) => said.push(text) }) } });
    await wait(0);
    const seek = shell.el.find((e) => e.has('ws-seek')), box = seek.find((e) => e.tagName === 'INPUT');
    const enter = (from = null) => { box.focus(); box.fire('focus', { relatedTarget: from }); };
    const type = (text) => { box.value = text; box.fire('input'); };
    const key = (k, init) => box.fire('keydown', Object.assign({ key: k }, init));
    const groups = () => all(shell.el, (e) => e.tagName === 'SECTION' && e.parentNode.has('ws-hits')).map((s) => ({ kind: s.children[0].textContent, rows: s.children[1].children }));
    const shows = () => groups().map((g) => g.kind + '：' + g.rows.map((r) => r.children[0]?.textContent || r.textContent).join('、')).join(' / ');
    const on = () => all(shell.el, (e) => e.has('ws-pick-row') && e.has('on'))[0];
    const open = () => !!shell.el.find((e) => e.has('find'));

    // 列什么
    enter();
    type('朝鲜');
    check(groups()[0].kind === '势力' && new Set(groups().map((g) => g.kind)).size === groups().length && ['人物', '事件', '兵马'].every((k) => groups().some((g) => g.kind === k)), '一类一组，名字整合的「朝鲜」那一类在前：' + shows());
    check(on().textContent.startsWith('朝鲜') && all(on(), (e) => e.tagName === 'MARK').map((e) => e.textContent).join() === '朝鲜', '指着头一条，寻着的字点出来');
    type('朝鲜 兵马');
    check(shows() === '兵马：朝鲜水师', '再写一个类名，只剩那一类：' + shows());
    type('后金');
    const people = () => groups().find((g) => g.kind === '人物').rows;
    const few = people().length, more = people()[few - 1];
    check(few === 4 && more.textContent === '还有 18 条', '一类多的先列三条，余下的写着几条（' + shows() + '）');
    more.click();
    check(people().length === 21, '点了就在原处列全');

    // 走到哪
    type('郎中');
    check(shows() === '官职：郎中' && on().textContent.includes('仪制司'), '下辖署里的职也寻得着，写着是哪一署的：' + shows());
    key('Enter', { isComposing: true });
    check(open() && session.ui.chapter === 'glance', '输入法选字时的回车不算');
    session.ui.open.add('!officeTree.0.subs');   // 「下辖」那一块先前亲手合上过，也要打开
    key('Enter');
    const post = shell.el.find((e) => e.dataset.path === 'officeTree.0.subs.0.positions.0');
    check(!open() && session.ui.chapter === 'courtInstitutions' && session.ui.sel.get('officeTree') === 0 && post && post.open, '回车翻到礼部，仪制司底下的郎中展开着');
    check(document.activeElement && document.activeElement.dataset.fk === 'officeTree#0', '键盘跟着落在名录的「礼部」上，↑↓ 接着翻');

    // 文中
    enter();
    check(box.value === '郎中', '再点进来，上回寻的字还在');
    type('幼习');
    check(!groups().length, '文中的先不列');
    await wait(220);
    check(shows().startsWith('文中：') && groups()[0].rows.length === 1 && groups()[0].rows[0].textContent.includes('人物「李甲」'), '稍停列出来，地图里的、程序自记的不算：' + shows());
    type('降将之子');
    key('Enter');
    check(session.ui.chapter === 'peopleLineages' && session.ui.sel.get('characters') === 1, '等不及就回车，照样到王乙');

    // 图上一块、区划一条同名
    const seoul = () => { enter(); type('汉城'); key('Enter'); return [session.ui.chapter, session.ui.key.get('adminMap')].join(); };
    check(seoul() === 'adminMap,adminHierarchy', '在人物章寻汉城：到行政区划那一条');
    shell.navigate({ chapter: 'adminMap', key: 'map' });
    check(seoul() === 'adminMap,map' && session.ui.sel.get('map.regions') === 0, '正翻着舆图寻汉城：到图上那一处');
    shell.navigate({ chapter: 'peopleLineages', key: 'characters', sel: [['characters'], 1] });

    // 没寻到、罢了
    enter();
    type('蒸汽机车');
    key('Enter');
    check(said.join() === '蒸汽机车' && !open(), '什么也没寻到，回车就把话交国师（' + said + '）');
    const field = shell.el.find((e) => e.dataset.fk === 'characters.1.name');
    field.focus();
    enter(field);
    type('李甲');
    key('Escape');
    check(!open() && document.activeElement === field && session.ui.sel.get('characters') === 1, 'Esc 罢了：哪也没去，光标回到原来那一格');
    enter(field);
    check(box.value === '', '罢了的不记');
    key('Escape');

    // 告示上的「撤回」
    const told = shell.el.find((e) => e.has('ws-told')), back = () => told.has('on') && told.find((e) => e.tagName === 'BUTTON');
    const drop = () => {
      shell.el.find((e) => e.tagName === 'BUTTON' && e.textContent === '更多').click();
      all(shell.el, (e) => e.tagName === 'BUTTON' && e.has('danger'))[0].click();
    };
    drop();
    check(!doc.get(['characters']).some((c) => c.name === '王乙') && back(), '删了王乙，告示上带「撤回」：' + told.textContent);
    back().click();
    check(doc.get(['characters', 1, 'name']) === '王乙' && !back(), '按了就回来，告示收了');
    shell.navigate({ chapter: 'peopleLineages', key: 'characters', sel: [['characters'], 1] });
    drop();
    doc.set(['factions', 0, 'name'], '高丽', '改名');
    check(!back(), '稿子又动了一笔，「撤回」就不给按了');

    console.log('[smoke-workshop-newui-finder] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);   // 工作台的暂存计时器不必等它
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
