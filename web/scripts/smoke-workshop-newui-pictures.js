#!/usr/bin/env node
// 新界面剧本工坊 · 稿子里的图（web/ui/workshop/model/pictures.js、adapter/workshop-pictures.js、views/picture.js，与折子、朱字、改动账上的图）。
//   哪些值是图、怎么说它、立轴上露出来的是哪一块；图册：编号不变，整的、嵌在话里的、截断了的都认得，换回来一字不差；
//   暗房：只缩不放，洗不出 WebP 的衬白洗 JPEG，打不开、取不到的说得出缘由；
//   外壳、国师席都真开起来（只有模型照本子念）：立绘那一格与题头的像点开同一张单子，拣一张、去掉、写网址各算一笔、撤得回，拣坏的不动稿子；
//   国师换了像，折子、稿上、改动账都照图摆，几位一齐换的排成一捆、各有各的勾；看原文时图是编号，照此改还原。哪儿都不摆那一长串编码。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-pictures] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const near = (a, b) => Math.abs(a - b) < 0.0005;
// 一张图的本文：认得出是哪一张，长得像真的
const pic = (word, kind = 'webp') => 'data:image/' + kind + ';base64,' + Buffer.from(word.repeat(900)).toString('base64');
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, more) => Object.assign({ id, name, title: '尚书', faction: '朝廷', alive: true, age: 40, portrait: 'assets/portraits/某朝/' + name + '.png', bio: name + '，江左人，少孤贫，读书不辍；某年登第，累官至尚书，清正有声。', wuchangOverride: Object.assign({}, WC) }, more);
const BOOK = () => ({
  id: 'sc-smoke-pictures', name: '试像卷', dynasty: '某朝', era: '某年', startYear: 1000, overview: '某年春，天下初定。',
  characters: [person('c1', '甲'), person('c2', '乙', { portrait: '像/乙.png' }), person('c3', '丙'), person('c4', '丁', { portrait: '' })],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲', images: ['像/旧旗.png'] }]
});

// 暗房要用的三样，假文档里没有：图（照 sizes 报大小，没登记的打不开）、画布（记下画了什么）、别处的文件（shelf）
const sizes = new Map(), shelf = new Map(), drawn = [];
let webp = true;
function installDarkroom() {
  let seq = 0;
  URL.createObjectURL = (b) => { const u = 'blob:' + (++seq); if (b.size0) sizes.set(u, b.size0); return u; };
  URL.revokeObjectURL = (u) => sizes.delete(u);
  globalThis.Image = class {
    set src(u) { const s = sizes.get(u); setTimeout(() => { if (!s) return this.onerror(); [this.naturalWidth, this.naturalHeight] = s; this.onload(); }); }
  };
  const make = document.createElement;
  document.createElement = (t) => {
    const el = make(t);
    if (t !== 'canvas') return el;
    const log = [];
    drawn.push(log);
    el.getContext = () => ({ drawImage: (_i, x, y, w, h) => log.push(['图', w, h]), fillRect() { log.push([this.globalCompositeOperation, this.fillStyle]); } });
    el.toBlob = (done, type, quality) => { const got = type === 'image/webp' && !webp ? 'image/png' : type; log.push([type, quality]); done(new Blob([got + ' ' + el.width + 'x' + el.height + ' ' + drawn.length], { type: got })); };
    return el;
  };
  const ask = globalThis.fetch;
  globalThis.fetch = async (url, init) => { const f = shelf.get(String(url)); return f === undefined ? ask(url, init) : f(); };
}
const file = (w, h, type = 'image/png') => Object.assign(new Blob([w + 'x' + h], { type }), w ? { size0: [w, h] } : null);

(async () => {
  installFakeDom();
  installFakeIdb();
  const model = installFakeModel();
  installDarkroom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-pictures-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js']);
    const P = await load('ui/workshop/model/pictures.js'), { inText } = await load('ui/workshop/model/register.js'), { print } = await load('ui/adapter/workshop-pictures.js');

    // ———— 认图、说图 ————
    check(['assets/portraits/某朝/甲.png', 'https://a.test/b.webp?v=2', 'data:image/svg+xml,%3Csvg', pic('甲')].every(P.isPicture), '站内路径、网址、图的本文都认得');
    check(['', '甲', '见附图 甲.png', 'https://a.test/page', null, 5, ['a.png']].every((v) => !P.isPicture(v)), '一句话、别的网址、不是字的都不算图');
    const wide = P.framing(1600, 1000), tall = P.framing(768, 1152);
    check(near(wide.width, 0.46875) && near(wide.left, 0.265625) && wide.height === 1 && wide.top === 0, '横幅露出正中一条');
    check(tall.width === 1 && near(tall.height, 0.8889) && near(tall.top, 0.0133), '太长的露出偏上的一块');
    check(P.framing(600, 800) === null && P.framing(0, 10) === null, '本就是竖 3:4 的不画框');
    check(J([pic('甲'), 'https://a.test/x.png', 'assets/甲.png', ''].map((v) => P.pictureNote(v).kind)) === J(['own', 'web', 'site', 'none']), '存在稿子里、网上的、站内的、还没有，分得清');
    check(P.pictureNote('data:image/png;base64,' + 'A'.repeat(1024 * 1024)).heavy && !P.pictureNote(pic('甲')).heavy, '存得太大的提一句');

    // ———— 图册 ————
    const [a, b] = [pic('甲像'), pic('乙像', 'png')], book = P.createBook(), said = book.seal('甲的 ' + a + '，乙的 ' + b + '，还是甲的 ' + a);
    check(/^甲的 〔图1·webp·约\d+ KB〕，乙的 〔图2·png·约\d+ KB〕，还是甲的 〔图1·webp·约\d+ KB〕$/.test(said), '本文换成编号，同一张同一个号：' + said);
    check(book.open('图1').value === a && book.open(said.match(/〔图2[^〕]*〕/)[0]).value === b, '写号、写整个编号，都换得回来');
    const deep = book.open({ list: [{ portrait: '图2', bio: '图1的来历' }], n: 3 });
    check(deep.value.list[0].portrait === b && deep.value.list[0].bio === '图1的来历' && deep.value.n === 3 && !deep.missing, '嵌在条目里的也换；话里提到图几的不动');
    check(JSON.parse(book.open(J([{ portrait: '〔图2〕' }])).value)[0].portrait === b, '一段 JSON 文字里头的也换');
    check(book.open({ portrait: '图9' }).missing === '图9' && book.open({ portrait: '图9' }).value.portrait === '图9', '图册里没有的号，说得出是哪个');
    check(book.seal('"' + a.slice(0, 300) + '…"') === '"' + said.match(/〔图1[^〕]*〕/)[0] + '"', '别处截断了的半截，认得出是哪一张');
    check(book.seal(pic('没见过').slice(0, 300) + '…').startsWith('〔一张图') && book.list.length === 2, '没见过的半截不编号：编了也打不开');
    check(book.open({ name: '图1' }, false).value.name === '图1' && book.open({ portrait: '〔图1〕' }, false).value.portrait === a, '人自己改原文，只认框着的编号');

    // ———— 暗房 ————
    const text = (src) => Buffer.from(src.split(',')[1], 'base64').toString();
    const big = await print(file(1024, 1536));
    check(big.width === 768 && big.height === 1152 && big.src.startsWith('data:image/webp;base64,') && text(big.src).startsWith('image/webp 768x1152'), '大的缩到 768 × 1152，洗成 WebP');
    const [land, pole, small] = [await print(file(1600, 1000)), await print(file(600, 2400)), await print(file(300, 400))];
    check(J([land, pole, small].map((x) => [x.width, x.height])) === J([[768, 480], [288, 1152], [300, 400]]), '宽的、细长的都缩进框里，长宽比不动；小的不放大');
    webp = false;
    const plain = await print(file(300, 400)), log = drawn[drawn.length - 1];
    webp = true;
    check(plain.src.startsWith('data:image/jpeg') && J(log.map((x) => x[0])) === J(['图', 'image/webp', 'destination-over', 'image/jpeg']) && log[2][1] === '#fff', '洗不出 WebP 的，衬了白洗 JPEG：' + J(log));
    const why = async (src) => { try { await print(src); return ''; } catch (err) { return err.message; } };
    shelf.set('https://a.test/ok.png', async () => { const f = file(600, 800); return { ok: true, blob: async () => f }; });
    shelf.set('https://a.test/none.png', async () => ({ ok: false, status: 404 }));
    shelf.set('https://a.test/shut.png', async () => { throw new TypeError('Failed to fetch'); });
    check((await print('https://a.test/ok.png')).width === 600, '网上的取得来');
    check((await why(file(0))).includes('打不开') && (await why('https://a.test/none.png')).includes('404') && (await why('https://a.test/shut.png')).includes('不让别处取') && (await why('javascript:x')).includes('认不得'), '打不开、没有、不让取、地址不对，各有各的说法');

    // ———— 稿本上的一格、题头的像 ————
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js'), { createDoc } = await load('ui/workshop/model/doc.js'), { createDock } = await load('ui/workshop/agent/dock.js');
    const doc = createDoc(BOOK()), session = { doc, book: 'pictures', ui: newUiState(), project: {} };
    const shell = createShell({ session, extensions: { dock: createDock } });
    document.body.append(shell.el);
    await until(() => session.agent && session.agent.dock, '国师席');
    const st = session.agent, main = () => shell.el.find((e) => e.has('ws-main')), at = (p) => all(main(), (e) => e.dataset.path === p).pop();
    const goto = (i) => shell.navigate({ chapter: 'peopleLineages', key: 'characters', sel: [['characters'], i] });
    const img = (el) => { const i = el.find((e) => e.tagName === 'IMG'); return i ? i.getAttribute('src') : ''; };
    const field = (i) => at('characters.' + i + '.portrait').find((e) => e.has('ws-tu-f')), head = () => main().find((e) => e.has('ws-pic')), paper = () => all(main(), (e) => e.has('ws-tu-s')).pop();
    const now = (i) => doc.get(['characters', i, 'portrait']);
    goto(0);
    check(field(0).textContent.includes('站内的图：甲.png') && decodeURI(img(field(0))).endsWith('/assets/portraits/某朝/甲.png') && img(head()) === img(field(0)), '那一格是一幅图、一句话；题头挂着同一幅');

    const row = (label) => paper().find((e) => e.has('ws-menu')).children.find((e) => e.textContent.startsWith(label));
    const pick = async (f, was = now(0)) => { const box = paper().find((e) => e.tagName === 'INPUT' && e.getAttribute('type') === 'file'), n = shell.el.find((e) => e.has('ws-told')).textContent; box.files = [f]; box.fire('change'); await until(() => now(0) !== was || shell.el.find((e) => e.has('ws-told')).textContent !== n, '图洗好'); await tick(20); };
    head().click();
    check(J(paper().find((e) => e.has('ws-menu')).children.map((e) => e.find((x) => x.tagName === 'B').textContent)) === J(['换一张', '请国师重画', '去掉']), '单子上的几样');
    let asks = 0;
    paper().find((e) => e.getAttribute('type') === 'file').addEventListener('click', () => { asks++; });
    row('换一张').click();
    check(asks === 1 && paper(), '点换一张：去电脑里拣，单子不收');
    const n0 = doc.editCount();
    await pick(file(1024, 1536));
    check(now(0).startsWith('data:image/webp') && doc.editCount() === n0 + 1, '拣一张：缩好了写进去，一笔');
    check(paper() && paper().textContent.includes('存在稿子里') && [paper(), head(), field(0)].every((el) => img(el) === now(0)), '单子不收，单子里的、题头的、那一格的都换成了它');
    await pick(file(0));
    check(doc.editCount() === n0 + 1 && shell.el.find((e) => e.has('ws-told')).textContent.includes('打不开'), '拣坏的：说清楚，稿子不动');
    const net = paper().find((e) => e.has('ws-in'));
    net.fire('change');
    check(doc.editCount() === n0 + 1, '网址那一行空着，不去动存好的图');
    net.value = 'https://a.test/ok.png';
    net.fire('change');
    check(now(0) === 'https://a.test/ok.png' && field(0).textContent.includes('a.test'), '写网址，照写');
    row('去掉').click();
    check(now(0) === '' && field(0).textContent.includes('还没有图') && J(paper().find((e) => e.has('ws-menu')).children.map((e) => e.find((x) => x.tagName === 'B').textContent)) === J(['拣一张', '请国师画']), '去掉以后：那一格空了，单子换成拣一张、请国师画');
    const tag = at('characters.0.portrait').find((e) => e.has('ws-gs'));
    check(tag.has('blank') && tag.textContent === '请国师画', '那一格角上的小签跟着换：' + tag.textContent);
    const back = [];
    while (doc.editCount() > n0) { back.push(now(0)); doc.undo(); }
    check(back.length === 3 && now(0) === 'assets/portraits/某朝/甲.png', '拣、写、去各是一笔，一笔笔撤得回来：' + back.length);

    // 拖一张图到那一格上：单子开着时拖在单子上，也只写一回
    goto(0);
    field(0).click();
    const drop = (el) => el.send('drop', { dataTransfer: { types: ['Files'], files: [file(600, 800)] } });
    check(drop(paper()).prevented, '接住了拖来的图');
    await until(() => now(0).startsWith('data:'), '拖来的图洗好');
    await tick(30);
    check(doc.editCount() === n0 + 1 && img(head()) === now(0), '拖在单子上，只写一回；题头的像也跟着换');
    doc.undo();

    // 请国师重画：话里点明是谁、哪一格，圈着他
    const asked = model.asked.length;
    model.play([[{ name: 'finish', input: { status: 'blocked', summary: '没有生图模型。' } }]]);
    goto(0);
    field(0).click();
    row('请国师重画').click();
    await until(() => model.asked.length > asked && !st.run, '话交到');
    check(model.asked[asked].includes('重画一张立绘') && model.asked[asked].includes('characters.0.portrait') && !paper(), '话交到国师手里，单子收了');

    // ———— 国师换像 ————
    const quiet = () => { const bad = []; (function walk(el) { for (const c of el.childNodes) { if (!c.tagName) { if (/base64|UklG/.test(c.textContent)) bad.push(c.textContent.slice(0, 80)); continue; } for (const k of ['title', 'aria-label', 'data-tiao']) if (/base64/.test(String(c.getAttribute(k) || c[k] || ''))) bad.push(k); if (/base64/.test(c.value)) bad.push(c.tagName); walk(c); } })(shell.el); return bad; };
    const say = async (...list) => {
      model.play([list, [{ name: 'finish', input: { status: 'completed', summary: '改好了。' } }]]);
      const n = model.asked.length, was = st.folio;
      st.dock.say('照本子改', { send: true });
      await until(() => model.asked.length > n && !st.run && st.folio && st.folio !== was, '折子');
      return all(st.log, (e) => e.has('ag-folio')).pop();
    };
    const put = (p, value) => ({ name: 'applyEdit', input: { path: p, value, reason: '试' } }), [n1, n2, n3] = [pic('新一'), pic('新二'), pic('新三')], before = J(doc.scenario);
    let folio = await say(put('characters.0.portrait', n1), put('characters.1.portrait', n2), put('characters.3.portrait', n3), put('characters.2.age', 41));
    const hung = folio.find((e) => e.has('ag-places') && e.has('tu')), figs = hung.children;
    check(figs.length === 3 && J(figs.map((f) => f.find((e) => e.tagName === 'LABEL').textContent)) === J(['甲', '乙', '丁']) && figs.every((f, i) => all(f, (e) => e.tagName === 'IMG').pop().getAttribute('src') === [n1, n2, n3][i]), '三位一齐换像：排成一捆，一位一幅');
    check(all(figs[0], (e) => e.has('ws-tu')).length === 1 && !folio.find((e) => e.has('ag-tx')), '捆里只挂改后的，也不去逐字对照那串编码');
    check(J(doc.scenario) === before && !quiet().length, '稿子没动；页面上没有一处摆着编码：' + quiet());
    goto(1);
    const cell = at('characters.1.portrait'), yi = cell.find((e) => e.has('ws-yi'));
    check(img(field(1)).endsWith('.png') && all(yi, (e) => e.has('ws-tu')).length === 1 && img(yi) === n2 && cell.has('dan') && !cell.has('qu'), '稿上：旧像淡下去（不划一道），新的一幅挂在底下，不把旧的再摆一遍');
    const flip = (el) => { const box = el.find((e) => e.has('ws-ck')); box.checked = !box.checked; box.click(); };
    flip(figs[1]);
    check(yi.has('off') && !cell.has('dan') && folio.find((e) => e.has('stick')).textContent.includes('3'), '勾去一位：稿上跟着，还剩三处可落');

    figs[0].find((e) => e.tagName === 'BUTTON').click();
    const veil = document.body.children.find((e) => e.has('ws-juan')), shown = all(veil, (e) => e.tagName === 'FIGURE');
    check(J(shown.map((f) => f.textContent)) === J(['改前', '改后']) && shown[1].find((e) => e.tagName === 'IMG').src === n1 && veil.textContent.includes('甲'), '点一幅，改前改后并着看大的');
    const one = shown[1].find((e) => e.tagName === 'IMG');
    Object.assign(one, { naturalWidth: 768, naturalHeight: 1152 });
    one.fire('load');
    check(shown[1].textContent.includes('768 × 1152') && shown[1].find((e) => e.tagName === 'I') && veil.textContent.includes('朱框') && !shown[0].find((e) => e.tagName === 'I'), '大小写在底下；露不全的画出露的是哪一块');
    veil.remove();

    button(folio, '落笔').click();
    await until(() => !st.folio, '落笔');
    check(now(0) === n1 && now(1).endsWith('乙.png') && now(3) === n3 && doc.get(['characters', 2, 'age']) === 41, '落笔：取的三处写进去，舍的一位照旧');
    button(shell.el, '改动账').click();
    await until(() => shell.el.find((e) => e.has('ag-lg') && e.find((x) => x.has('ws-tu'))) || shell.el.find((e) => e.has('ag-lg') && e.find((x) => x.tagName === 'LI')), '改动账');
    check(!quiet().length, '落成的、账上的也没有编码：' + quiet());
    button(shell.el, '改动账').click();

    // 只换一位：一行里旧的 → 新的；添一位带像的：像挂在小传前头
    folio = await say(put('characters.0.portrait', n2), { name: 'applyPush', input: { path: 'characters', value: person('c9', '戊', { portrait: n3, attire: { 图样: n2, 色: '绯' } }), reason: '添' } });
    const pair = folio.find((e) => e.has('ag-rv') && e.has('tu'));
    check(J(all(pair, (e) => e.tagName === 'IMG').map((e) => e.getAttribute('src'))) === J([n1, n2]) && !folio.find((e) => e.has('ag-places') && e.has('tu')), '只一位换像：旧的、新的并排');
    const sheet = all(folio, (e) => e.has('ag-it')).pop(), mount = sheet.find((e) => e.has('ws-tu'));
    check(sheet.textContent.includes('戊') && mount && img(mount) === n3, '添的一位，像挂在小传前头：' + sheet.textContent);
    button(sheet, '全部').click();
    check(sheet.textContent.includes('图样') && sheet.textContent.includes('绯') && !quiet().length, '一项项摊开，套在里头的图也只说是图：' + quiet());
    sheet.find((e) => e.has('ag-see')).click();
    const reads = all(main(), (e) => e.has('ws-read') && e.find((x) => x.has('ws-tu')));
    check(reads.length === 1 && img(reads[0]) === n3 && img(head()) === n3 && !quiet().length, '稿上看他：题头、立绘那一格都是那幅像');
    button(folio, '放弃').click();

    // 三位的像一齐去掉：排开挂着的是旧的那几幅，各注着去掉；原先写着一句话的那格换上图，也照图摆
    doc.set(['characters', 2, 'portrait'], '待画：' + '照遗像补，'.repeat(9), '手写');
    folio = await say(put('characters.0.portrait', ''), put('characters.1.portrait', ''), put('characters.3.portrait', ''), put('characters.2.portrait', n2), put('factions.0.images', [n1, '像/新旗.png']));
    const off = folio.find((e) => e.has('ag-places') && e.has('tu')).children;
    check(J(off.map((f) => [f.find((e) => e.tagName === 'LABEL').textContent, f.textContent.includes('去掉')])) === J([['甲', true], ['乙', true], ['丙', false], ['丁', true]]) && img(off[0]) === n1 && img(off[1]).endsWith('.png') && all(off[2], (e) => e.tagName === 'IMG').pop().getAttribute('src') === n2, '去掉的挂着旧的那幅，换上的挂新的：' + folio.textContent);
    check(!folio.find((e) => e.has('cmp')) && folio.textContent.includes('图：新旗.png') && !quiet().length, '不去逐字对照；一列里夹着的图也只说是图：' + quiet());
    button(folio, '放弃').click();

    // ———— 看原文 ————
    goto(0);
    session.ui.raw.add('characters.0');
    shell.renderMain();
    const raw = main().find((e) => e.has('ws-raw'));
    check(/"portrait": "〔图1·webp·约\d+ KB〕"/.test(raw.value) && !raw.value.includes('base64'), '原文里图写成编号');
    raw.value = raw.value.replace('"age": 40', '"age": 44');
    raw.fire('input');
    button(main(), '照此改').click();
    check(doc.get(['characters', 0, 'age']) === 44 && now(0) === n1, '改了年岁照此改：图一字不差');

    check(inText(BOOK(), '某朝').every((r) => !r.text.includes('立绘')) && inText(BOOK(), '江左人').length === 4, '检索正文，不把图的路径当文字');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-pictures] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
