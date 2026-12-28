#!/usr/bin/env node
// 新界面剧本工坊 · 点开的单子（web/ui/workshop/views/slip.js、choice.js、roster.js、menu.js，用在 fields.js、blocks.js）：
//   选一个词——短的几样写着圈，多的抽竖签，单子以外的自填；能取好几样的全写着，圈上去圈；
//   引用别的表的从名录里挑，名与编号一并写上；
//   成串的字列别处用过的词，看见的是名、落笔是代号；做一件事的小单点一条办一回；添字段列的是同列别的条目写过的。
//   每样都在假文档里真的点、真的写，看工作本里落下的是什么。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-slips] FAIL ' + msg);
  passed++;
}
const all = (root, fn, out = []) => { for (const c of root.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };
const tick = () => new Promise((r) => setTimeout(r, 0));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-slips-'));
  try {
    installFakeDom();
    const load = copyModules(dir, ['ui/workshop/views/fields.js', 'ui/workshop/views/blocks.js', 'ui/workshop/views/menu.js', 'ui/workshop/model/doc.js', 'ui/workshop/model/catalog.js']);
    const F = await load('ui/workshop/views/fields.js');
    const B = await load('ui/workshop/views/blocks.js');
    const { menuButton } = await load('ui/workshop/views/menu.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const { contextOf } = await load('ui/workshop/model/catalog.js');
    const { h } = await load('ui/core/dom.js');

    const doc = createDoc({
      factions: [{ id: 'f1', name: '甲国' }, { id: 'f2', name: '乙国' }],
      characters: [
        { id: 'c1', name: '赵一', faction: '甲国', factionId: 'f1', traits: ['brave', '好饮'], alive: true },
        { id: 'c2', name: '钱二', traits: ['diligent', 'brave'], hobby: '弈棋', _memo: 1 }
      ],
      officeTree: [{ name: '中枢', positions: [{ name: '首辅', authority: 'decision', succession: 'custom-way' }] }]
    });
    const said = [];
    const ctx = (top) => ({ doc, top, context: contextOf(top), ui: { open: new Set() }, depth: 0, focus() {}, notice: (t) => said.push(t) });
    const row = (...segs) => { const el = h('div', F.fieldRow(ctx(segs[0]), segs, segs[segs.length - 1], doc.get(segs))); document.body.append(el); return el; };
    const by = (root, cls) => all(root, (e) => e.has(cls));
    const texts = (list) => list.map((e) => e.textContent).join();
    const edits = doc.editCount;

    // 圈选
    const power = ['officeTree', 0, 'positions', 0, 'authority'];
    let r = row(...power), words = by(r, 'ws-tg')[0].children;
    check(texts(words) === '决策,执行,咨询,纠察' && words[0].has('on') && !words[1].has('on'), '四样都写着，取的那个圈着（' + texts(words) + '）');
    words[1].click();
    check(doc.get(power) === 'execution', '圈到「执行」，写进去的是代号');
    let n = edits();
    by(row(...power), 'ws-tg')[0].children[1].click();
    by(row('characters', 0, 'alive'), 'ws-tg')[0].children[0].click();
    check(edits() === n, '再点圈着的，不算一笔');

    // 圈几样：全写着，圈上的按单子的次序站进去，再点去圈；单子以外原写着的照留。圈了不重画这一页（发起的是它自己）
    doc.set(['chaoyi'], { openingRites: ['shanhu', '献俘'] }, '备一处');
    const rites = ['chaoyi', 'openingRites'], from = [];
    const off = doc.on('change', (c) => from.push(c.origin));
    r = row(...rites);
    words = by(r, 'ws-tg')[0].children;
    const on = () => words.filter((b) => b.has('on')).map((b) => b.textContent).join();
    check(words.length > 4 && on() === '山呼,献俘', '有定数的都写着，取了的圈着（' + texts(words) + '；圈着 ' + on() + '）');
    words[0].click();
    check(doc.get(rites).length === 3 && doc.get(rites)[1] === 'shanhu' && doc.get(rites)[2] === '献俘' && on() === words[0].textContent + ',山呼,献俘', '圈上的站在单子里它该在的位置：' + doc.get(rites));
    words.find((b) => b.textContent === '山呼').click();
    check(!doc.get(rites).includes('shanhu') && doc.get(rites).length === 2 && !on().includes('山呼'), '再点去圈：' + doc.get(rites));
    check(from.length === 2 && from.every(Boolean), '两回都记着是谁发起的，这一页不重画');
    off();
    // 表格里那一格写着它们的名，点开小单再圈，格里的字跟着改
    const inst = ['corruption', 'supervision', 'institutions'];
    doc.set(['corruption'], { supervision: { institutions: [{ name: '察院', coverage: ['central', 'provincial'] }, { name: '科道', coverage: ['central'] }] } }, '备一处');
    r = row(...inst);
    const cell = by(r, 'many')[0], was = cell.textContent;
    cell.click();
    by(r, 'ws-tg')[0].children[1].click();
    check(was === '中央、地方' && doc.get(inst.concat(0, 'coverage')).join() === 'central' && cell.textContent === '中央', '格里原写 ' + was + '，去掉一样后写 ' + cell.textContent);

    // 竖签：原写着单子以外的照留作头一支；抽一支写它的值；自填换成写字的一格
    const how = ['officeTree', 0, 'positions', 0, 'succession'];
    r = row(...how);
    const face = by(r, 'ws-sel')[0];
    face.click();
    let lots = by(r, 'ws-lot');
    check(lots.length > 4 && lots[0].has('on') && lots[0].textContent.startsWith('custom-way') && lots[lots.length - 1].textContent === '自填', '签：头一支是原写着的，末一支自填（' + texts(lots) + '）');
    face.click();
    check(!by(r, 'ws-pick').length, '再点那一格就收');
    face.click();
    by(r, 'ws-lot').find((e) => e.textContent === '科举').click();
    check(!by(r, 'ws-pick').length && doc.get(how) !== 'custom-way' && by(row(...how), 'ws-sel')[0].textContent === '科举', '抽了就收，写的是「科举」那一样的值：' + doc.get(how));
    r = row(...how);
    by(r, 'ws-sel')[0].click();
    by(r, 'ws-lot').pop().click();
    const own = r.find((e) => e.tagName === 'INPUT');
    own.value = '公推';
    own.fire('input');
    check(doc.get(how) === '公推' && !by(r, 'ws-pick').length, '自填：写什么是什么');

    // 别的写法、同一回事（官方卷的「君主」即「一方之主」）：照原写的称，单子上圈着同义的那一支，抽它不算改
    doc.set(['playerInfo'], { playerRole: '君主' }, '备一处');
    r = row('playerInfo', 'playerRole');
    check(by(r, 'ws-sel')[0].textContent === '君主', '格里照原写的称');
    by(r, 'ws-sel')[0].click();
    lots = by(r, 'ws-lot');
    check(lots.filter((e) => e.has('on')).map((e) => e.textContent).join() === '一方之主' && !lots.some((e) => e.textContent.startsWith('君主')), '圈着「一方之主」，不另列一支（' + texts(lots) + '）');
    check(lots.some((e) => e.textContent === '自定') && !lots.some((e) => e.has('own')), '单子上有「自定」的（另有一格写），不再给「自填」');
    n = edits();
    lots.find((e) => e.has('on')).click();
    check(edits() === n && doc.get(['playerInfo', 'playerRole']) === '君主', '抽圈着的那一支：没改');
    by(r, 'ws-sel')[0].click();
    by(r, 'ws-lot').find((e) => !e.has('on')).click();
    check(edits() === n + 1 && doc.get(['playerInfo', 'playerRole']) !== '君主', '抽别的一支：写它的值');

    // 名录：写字寻，回车定；名与编号一笔写上；名录里没有的照写；还没选定的字母不当回车
    r = row('characters', 0, 'faction');
    by(r, 'ws-link')[0].click();
    let q = r.find((e) => e.tagName === 'INPUT');
    q.value = '乙';
    q.fire('input');
    check(by(r, 'ws-pick-row').length === 1, '写「乙」只剩乙国');
    n = edits();
    q.fire('keydown', { key: 'Enter', isComposing: true });
    check(edits() === n, '输入法选字时的回车不算');
    q.fire('keydown', { key: 'Enter' });
    check(doc.get(['characters', 0, 'faction']) === '乙国' && doc.get(['characters', 0, 'factionId']) === 'f2' && edits() === n + 1, '名与编号一笔写上');

    // 成串的字：列别处用过的，看见的是名、写进去的是代号；写着名也认得；没见过的照写
    const list = ['characters', 0, 'traits'];
    r = row(...list);
    let box = by(r, 'ws-chip-in')[0];
    box.click();
    const cand = by(r, 'ws-pick-row').map((e) => e.children[0].textContent);
    check(cand.join() === '勤勉', '已写着的不列，只剩钱二用过的那个，列的是中文名（' + cand + '）');
    by(r, 'ws-pick-row')[0].click();
    check(doc.get(list).join() === 'brave,好饮,diligent', '点了写进代号（' + doc.get(list) + '）');
    r = row(...list);
    await tick();
    check(!by(r, 'ws-pick').length, '词都用尽了，单子不再开着');
    doc.set(['characters', 1, 'traits'], [], '清空');
    r = row('characters', 1, 'traits');
    box = by(r, 'ws-chip-in')[0];
    box.value = '勤勉、贪杯';
    box.fire('keydown', { key: 'Enter' });
    check(doc.get(['characters', 1, 'traits']).join() === 'diligent,贪杯', '写着名也落成同一个代号，没见过的照写（' + doc.get(['characters', 1, 'traits']) + '）');

    // 添字段：列同列别的条目写过的；内部的键不列
    const adder = h('div', B.addField(ctx('characters'), ['characters', 0], doc.get(['characters', 0])));
    adder.find((e) => e.tagName === 'BUTTON').click();
    const kinds = by(adder, 'ws-pick-row').map((e) => e.children[0].textContent);
    check(kinds.length === 1 && doc.get(['characters', 0]).hobby === undefined, '钱二写过、赵一没有的只有一项（' + kinds + '）');
    q = adder.find((e) => e.tagName === 'INPUT');
    q.value = '没有的一项';
    q.fire('input');
    q.fire('keydown', { key: 'Enter' });
    check(said.length === 1 && Object.keys(doc.get(['characters', 0])).every((k) => k !== '没有的一项'), '认不得的中文名不当键写');
    q.value = '';
    q.fire('input');
    q.fire('keydown', { key: 'Enter' });
    check(doc.get(['characters', 0]).hobby === '', '挑上：添一项空的');

    // 小单：点一条办一回，办完就收；做不了的点了不动
    const did = [];
    const menu = h('div', menuButton('更多', [{ label: '上移', onpick: () => did.push('上移') }, { label: '写回', off: '这里没有游戏', onpick: () => did.push('写回') }]));
    const btn = menu.find((e) => e.tagName === 'BUTTON');
    btn.click();
    by(menu, 'ws-menu')[0].children[1].click();
    check(!did.length && by(menu, 'ws-menu').length === 1, '灰着的点了不动');
    by(menu, 'ws-menu')[0].children[0].click();
    check(did.join() === '上移' && !by(menu, 'ws-menu').length, '点一条办一回，单子收了');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-slips] PASS ' + passed + ' 项');
})().catch((err) => { console.error((err && err.stack) || err); process.exit(1); });
