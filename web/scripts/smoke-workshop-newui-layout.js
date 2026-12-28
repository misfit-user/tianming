#!/usr/bin/env node
// 新界面剧本工坊 · 字段版式（web/ui/workshop/views/fields.js、blocks.js，摆法照 model/layout.js、groups.js）：
//   三卷官方剧本的条目与配置，逐条铺开、折着的全点开——里头每一个数、每一段字、每一个是否，都得有且只有一处落笔
//     （分了组、并成表、折进「编号与注记」，一样都不许漏，也不许一处两见）；
//   在落笔处动手，写进工作本的是该写的那个值：拖尺、点词改字、空格里退格去掉末一个、一行一条的回车与退格、表里填空格、空着的一格直接写、按中文名添字段、空单子添头一条。
// 工坊的模块是 ES 模块：拷进临时目录再 import；界面开在一份假文档里（lib/workshop-fake-dom.js）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

const ROOT = path.resolve(__dirname, '..', '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-layout] FAIL ' + msg);
  passed++;
}
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const all = (root, fn, out = []) => { for (const c of root.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-layout-'));
  try {
    installFakeDom();
    const load = copyModules(dir, ['ui/workshop/views/fields.js', 'ui/workshop/views/blocks.js', 'ui/workshop/model/doc.js', 'ui/workshop/model/catalog.js']);
    const F = await load('ui/workshop/views/fields.js');
    const B = await load('ui/workshop/views/blocks.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const { contextOf, labelAt } = await load('ui/workshop/model/catalog.js');
    const { h } = await load('ui/core/dom.js');
    const ctxOf = (doc, top) => ({ doc, top, context: contextOf(top), ui: { open: new Set() }, depth: 0, focus() {}, notice() {} });

    // 一处里的每一样落笔处该在的路径：数、字、是否各是一处；一串字（数）合用一处；空着的单子、空着的一层、空值不算
    const leaves = (v, segs, out = []) => {
      if (Array.isArray(v)) {
        if (v.length && v.every((x) => typeof x === 'string' || typeof x === 'number')) out.push(F.format(segs)); else v.forEach((x, i) => leaves(x, segs.concat(i), out));
      } else if (isPlain(v)) for (const k of Object.keys(v)) leaves(v[k], segs.concat(k), out);
      else if (v != null) out.push(F.format(segs));
      return out;
    };
    // 折着的全点开：小条目（details）、一块一块的题、没列完的「再列」；点开又会露出新的，直到没有
    const unfold = (root) => {
      const done = new Set();
      for (;;) {
        const next = all(root, (e) => !done.has(e) && ((e.tagName === 'DETAILS' && !e.open) || (e.has('ws-bt') && e.getAttribute('aria-expanded') === 'false')
          || (e.tagName === 'BUTTON' && e.textContent.startsWith('再列 '))));
        if (!next.length) return;
        for (const e of next) { if (!e.textContent.startsWith('再列 ')) done.add(e); if (e.tagName === 'DETAILS') { e.open = true; e.fire('toggle'); } else e.click(); }
      }
    };
    // 眼下摆着的落笔处：fk 是它写的那一处；一串字拆成一行一条的（fk 带末尾的序数）归到那一串；看原文的一块，底下的都算在内
    const spots = (root, isRun) => {
      const at = new Map(), raw = [];
      const lists = new Set();
      for (const e of all(root, (x) => !!x.dataset.fk || x.has('ws-raw'))) {
        if (e.has('ws-raw')) { let p = e; while (p && !p.dataset.path) p = p.parentNode; raw.push(p ? p.dataset.path : ''); continue; }
        let fk = e.dataset.fk.split('#')[0];
        const m = /^(.*)\.\d+$/.exec(fk);
        if (m && isRun(m[1])) { if (lists.has(m[1])) continue; lists.add(m[1]); fk = m[1]; }
        at.set(fk, (at.get(fk) || 0) + 1);
      }
      return { at, raw };
    };

    const files = fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json'));
    check(files.length >= 3, '官方剧本都在');
    const TOPS = { characters: 14, factions: 6, parties: 12, classes: 12, families: 6, events: 12, items: 8, relations: 6, factionRelations: 6, goals: 8, officeTree: 8, cities: 6, openingLetters: 4, variables: 6 };
    let entries = 0, places = 0;
    for (const file of files) {
      const doc = createDoc(JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8')));
      const sc = doc.scenario;
      const tag = file.slice(0, 2);
      const whole = (name, segs, nodes, value) => {
        const root = h('div', nodes);
        unfold(root);
        const isRun = (p) => { const v = doc.get(p); return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' || typeof x === 'number'); };
        const { at, raw } = spots(root, isRun);
        const want = leaves(value, segs);
        const inRaw = (p) => raw.some((r) => r && (p === r || p.startsWith(r + '.')));
        const lost = want.filter((p) => !at.has(p) && !inRaw(p));
        const twice = [...at].filter(([, n]) => n > 1).map(([p]) => p);
        check(!lost.length, tag + ' ' + name + '：每一处都有落笔的地方；漏了 ' + lost.length + ' 处：' + lost.slice(0, 4).join('、'));
        check(!twice.length, tag + ' ' + name + '：同一处只摆一回；重了：' + twice.slice(0, 4).join('、'));
        entries++;
        places += want.length;
      };
      // 条目：照名录里的头几条与末一条（写法多半前后不一）
      for (const [top, n] of Object.entries(TOPS)) {
        const list = Array.isArray(sc[top]) ? sc[top] : [];
        const pick = [...new Set(list.map((_x, i) => i).filter((i) => i < n || i === list.length - 1))].filter((i) => isPlain(list[i]));
        for (const i of pick) whole(top + '.' + i, [top, i], B.entityForm(ctxOf(doc, top), [top, i], list[i], { groupKey: top, siblings: list }), list[i]);
      }
      // 区划：每一方的头一道与它的头一处下辖
      for (const [fac, tree] of Object.entries(sc.adminHierarchy || {}).slice(0, 6)) {
        const key = Array.isArray(tree.divisions) ? 'divisions' : 'children';
        const node = (tree[key] || [])[0];
        if (!isPlain(node)) continue;
        const cut = Object.fromEntries(Object.entries(node).filter(([k]) => k !== 'children' && k !== 'divisions'));   // 下辖在左边的树里
        whole('区划 ' + fac, ['adminHierarchy', fac, key, 0], B.entityForm(ctxOf(doc, 'adminHierarchy'), ['adminHierarchy', fac, key, 0], cut, { groupKey: 'adminDivision' }), cut);
      }
      // 成套的配置：整块铺开
      for (const top of ['gameSettings', 'playerInfo', 'authorityConfig', 'guoku', 'neitang', 'fiscalConfig', 'keju', 'palaceSystem', 'postSystem', 'titleSystem', 'vassalSystem', 'militaryConfig', 'culturalConfig', 'eraState', 'rules', 'techTree', 'mechanics']) {
        const v = sc[top];
        if (!isPlain(v) || F.sizeOf(v) > F.BIG_CHARS) continue;
        whole(top, [top], [F.fieldGrid(ctxOf(doc, top), [top], v)], v);
      }
    }
    check(entries > 250 && places > 8000, '摆了 ' + entries + ' 条、' + places + ' 处');

    // ---- 在落笔处动手 ----
    const doc = createDoc(JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', files.find((f) => f.startsWith('天启')) || files[0]), 'utf8')));
    const sc = doc.scenario;
    const row = (segs) => { const root = h('div', F.fieldRow(ctxOf(doc, segs[0]), segs, segs[segs.length - 1], doc.get(segs))); unfold(root); return root; };
    const spot = (root, fk) => root.find((e) => e.dataset.fk === fk);

    // 尺：0–100 的分数旁边有，拖到哪写哪，一回拖动是一笔；起始月有上下限（1–12）却不是高低，不给
    const wit = ['parties', 0, 'influence'], old = doc.get(wit);
    const ruled = row(wit), ruler = ruled.find((e) => e.has('ws-ruler'));
    for (const v of ['60', '45', '30']) { ruler.value = v; ruler.fire('input'); }
    check(doc.get(wit) === 30 && spot(ruled, F.format(wit)).value === '30', '拖尺：数跟着改');
    doc.undo();
    check(doc.get(wit) === old, '拖了一路，撤一次就回到原数');
    const month = row(['gameSettings', 'startMonth']);
    check(!month.find((e) => e.has('ws-ruler')) && month.find((e) => e.has('ws-hint')).textContent === '1–12', '起始月不给尺，只注上下限');

    // 成串的字：点一个词改它；清空了等于去掉；末尾那一格空着时退格去掉末一个，写着字、按住不放的都不算
    const chipAt = ['tags'];
    const n0 = doc.get(chipAt).length;
    const edit = (text) => {
      const root = h('div', F.chipsEditor(ctxOf(doc, chipAt[0]), chipAt, doc.get(chipAt), chipAt[chipAt.length - 1]));
      document.body.append(root);
      root.find((e) => e.has('ws-chip')).children[0].click();
      const box = root.find((e) => e.has('ws-chip-in'));
      box.value = text;
      box.fire('keydown', { key: 'Enter' });
      root.remove();
    };
    edit('试写');
    check(doc.get(chipAt)[0] === '试写' && doc.get(chipAt).length === n0, '点词改字，只动这一个');
    edit('');
    check(doc.get(chipAt).length === n0 - 1 && doc.get(chipAt)[0] !== '试写', '清空了，等于去掉');
    const last = doc.get(chipAt)[n0 - 2];
    const back = (text, init) => {
      const root = h('div', F.chipsEditor(ctxOf(doc, chipAt[0]), chipAt, doc.get(chipAt), chipAt[chipAt.length - 1]));
      const box = spot(root, F.format(chipAt) + '#chip');
      box.value = text;
      box.fire('keydown', Object.assign({ key: 'Backspace' }, init));
    };
    back('试', {});
    back('', { repeat: true });
    check(doc.get(chipAt).length === n0 - 1, '写着字、按住不放：退格不动已有的词');
    back('', {});
    check(doc.get(chipAt).length === n0 - 2 && !doc.get(chipAt).includes(last), '空格里退格：去掉末一个');

    // 一行一条：回车在下面添一行，空行里退格去掉这一行
    const who = sc.characters.findIndex((c) => Array.isArray(c.historicalSources) && c.historicalSources.length > 1);
    const src = ['characters', who, 'historicalSources'], before = JSON.stringify(doc.get(src));
    spot(row(src), F.format(src.concat(0))).fire('keydown', { key: 'Enter' });
    check(doc.get(src)[1] === '' && doc.get(src).length === JSON.parse(before).length + 1, '回车：紧接着添一行');
    spot(row(src), F.format(src.concat(1))).fire('keydown', { key: 'Backspace' });
    check(JSON.stringify(doc.get(src)) === before, '空行里退格：去掉这一行，别的不动');

    // 表：别的行有、这一行没有的格子，点一下照那一列的形给空值；编号列在而不显眼
    const routes = ['postSystem', 'mainRoutes'];
    const rows = doc.get(routes), gapRow = rows.findIndex((r) => !('note' in r));
    check(gapRow >= 0, '干线里有一行没写备注');
    spot(row(routes), F.format(routes.concat(gapRow, 'note'))).click();
    check(doc.get(routes)[gapRow].note === '', '点空格：填上空字，可接着写');
    const taxes = row(['fiscalConfig', 'customTaxes']);
    const idCell = spot(taxes, 'fiscalConfig.customTaxes.0.id');
    check(idCell && idCell.parentNode.has('meta') || (idCell && idCell.parentNode.parentNode.has('meta')), '编号一列收着（开了原键才显），仍在表里');
    // 末行（添一行）跨满看得见的几列：多算了收着的编号列，表就给撑出一截空栏
    const span = (root) => { const t = root.find((e) => e.tagName === 'TABLE'), cells = all(t, (e) => e.tagName === 'THEAD')[0].children[0].children; return [Number(all(t, (e) => e.tagName === 'TFOOT')[0].children[0].children[0].getAttribute('colspan')), cells.filter((c) => !c.has('meta')).length, cells.length]; };
    const shut = span(taxes), open = span(h('div', F.fieldRow(Object.assign(ctxOf(doc, 'fiscalConfig'), { ui: { open: new Set(['fiscalConfig.customTaxes']), keys: true } }), ['fiscalConfig', 'customTaxes'], 'customTaxes', doc.get(['fiscalConfig', 'customTaxes']))));
    check(shut[1] < shut[2] && shut[0] === shut[1] && open[0] === open[2], '添一行那一格跨满看得见的几列（' + shut + '；显着原键 ' + open + '）');

    // 添字段：写中文名，落下的是它的键，值照同列别的条目的形
    const key = ['skills', 'redLines', 'stressSources', 'dialogues', 'traits'].find((k) => sc.characters.some((c) => Array.isArray(c[k]) && c[k].length));
    const giver = sc.characters.find((c) => Array.isArray(c[key]) && c[key].length);
    const at = ['characters', 1];
    if (doc.has(at.concat(key))) doc.remove(at.concat(key), '腾出一格');
    const adder = h('div', B.addField(ctxOf(doc, 'characters'), at, doc.get(at), { suggest: [key], sample: { [key]: giver[key] } }));
    adder.find((e) => e.tagName === 'BUTTON').click();
    const input = adder.find((e) => e.tagName === 'INPUT');
    input.value = labelAt(sc, at.concat(key), contextOf('characters'));
    check(/[\u4e00-\u9fff]/.test(input.value), '单子里给的是中文名：' + input.value);
    input.fire('input');
    input.fire('keydown', { key: 'Enter' });
    check(JSON.stringify(doc.get(at.concat(key))) === '[]', '按中文名添上的是 ' + key + '，成串的给空单子');

    const blankRow = (segs, v) => { doc.set(segs, v, '备一处'); return row(segs); };
    // 空着的一格直接写：别处同一位置写的是数，记成数；是字，记成字；处处空着的，写了什么算什么。删空了还是空着
    const blank = (segs) => { const root = row(segs), box = spot(root, F.format(segs)); return { box, write: (t) => { box.value = t; box.fire('input'); return doc.get(segs); } }; };
    const heart = blank(['characters', sc.characters.findIndex((c) => c.wuchangOverride && c.wuchangOverride.仁 === null), 'wuchangOverride', '仁']);
    check(heart.box.value === '' && heart.write('62') === 62 && heart.write('') === null, '没定的五常：写 62 记成数，删空了还是没定');
    const lone = Object.keys(sc.adminHierarchy).find((k) => (sc.adminHierarchy[k].divisions || []).every((d) => d.governorOffice === null));
    check(!!lone && blank(['adminHierarchy', lone, 'divisions', 0, 'governorOffice']).write('1616') === '1616', '一方的区划都没写主官：照别方写的是字，记成字');
    doc.set(['gameSettings', '另记'], null, '备一处');
    const odd = blank(['gameSettings', '另记']);
    check(odd.write('12') === 12 && odd.write('007') === '007' && odd.write('甲') === '甲' && odd.write('') === null, '看不出该写什么的：整是数目的记成数，别的记成字');

    // 一句半句的：折得了行，回车却不换行；这一条自己的编号照写，指着别人的编号称那一位的名
    const line = spot(blankRow(['characters', 0, 'motto'], '宁为玉碎，不为瓦全，至死不改'), 'characters.0.motto'), key2 = (o) => { let held = false; line.fire('keydown', Object.assign({ key: 'Enter', preventDefault() { held = true; } }, o)); return held; };
    check(line.tagName === 'TEXTAREA' && key2({}) && !key2({ shiftKey: true }) && !key2({ isComposing: true }), '十来个字的一格折得了行，回车不换行（选字的回车、按着 Shift 的不拦）');
    // 短的一格写着写着长了：换成折得了行的，光标还在原处；拼着字的等拼完
    const seat = blankRow(['characters', 0, 'motto'], '慎独'), cell = () => spot(seat, 'characters.0.motto'), pen = cell();
    const put = (v, o) => { const f = cell(); f.value = v; f.fire('input', o); return cell(); };
    pen.focus();
    check(pen.tagName === 'INPUT' && put('慎独而后能安') === pen, '短的还是一行的格子');
    check(put('慎独而后能安，能安而后能虑', { isComposing: true }) === pen, '正拼着字：不换');
    pen.setSelectionRange(4);
    pen.fire('compositionend');
    check(cell().tagName === 'TEXTAREA' && document.activeElement === cell() && cell().selectionStart === 4 && doc.get(['characters', 0, 'motto']) === cell().value, '拼完了：换成折得了行的，光标还在第 4 个字后');
    check(put('慎独') === cell() && cell().tagName === 'TEXTAREA' && doc.get(['characters', 0, 'motto']) === '慎独', '再删短了：不换回去，写的照样进稿');
    const me = sc.characters[0], said = (segs, v) => { const b = blankRow(segs, v).find((e) => e.has('ws-named')); return b ? b.textContent : ''; };
    check(said(['characters', 0, 'id'], me.id) === '' && said(['characters', 0, 'historicalSourceKey'], me.id) === '' && said(['characters', 1, 'historicalSourceKey'], me.id) === me.name, '自己的编号露着编号，别处写着它的称「' + me.name + '」');

    // 空单子：别的人物的履历写的是一条条的，就照那个样起头一条
    const like = sc.characters.find((c) => Array.isArray(c.career) && isPlain(c.career[0]));
    doc.set(['characters', 2, 'career'], [], '清空履历');
    const empty = row(['characters', 2, 'career']);
    const adds = all(empty, (e) => e.tagName === 'BUTTON' && /添|一行字|一条目/.test(e.textContent));
    check(adds.length === 1, '看得出该添条目，只给一枚钮：' + adds.map((e) => e.textContent).join('、'));
    adds[0].click();
    check(JSON.stringify(Object.keys(doc.get(['characters', 2, 'career'])[0])) === JSON.stringify(Object.keys(like.career[0])), '头一条的字段照别人履历的样');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-layout] PASS ' + passed);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
