#!/usr/bin/env node
// 新界面剧本工坊 · 翻书（web/ui/workshop/agent/handscroll.js、paper.js，算法在 model/leaf.js）：真的国师席、真的案头资料、照本子念的模型；假文档里另补一套竖排的宽窄与卷动。
//   裁纸：哪里断开，拼回去一字不差；一行里圈字；表怎么分栏。
//   纸：几万字的书一路滚下去、滚回来、跳到当中，摆着的总是几张，行接得上，看着的那一行不跳；窗口高矮变了，还在原处；表的栏头卷过去了，右首替它摆着。
//   翻：点一份就翻开，章目多的先摆目录；找字繁简通认，一份找完接着找下一份；JSON 一层层点进去；国师读过的几段画朱线，读到哪跟到哪；
//   步子点了翻到那里，旧话翻出来也一样；选中一段抄到笺上；撤下、换新、换卷；卷起来键盘归位；正收着又翻开，倒回去展。
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-handscroll] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const BOOK = (id = 'sc-scroll') => ({ id, name: '翻书卷', dynasty: '某朝', era: '某年', startYear: 1000, characters: [{ id: 'c1', name: '甲', title: '尚书', faction: '朝廷', alive: true, loyalty: 50, wuchangOverride: WC }], factions: [{ id: 'f1', name: '朝廷', leader: '甲' }] });
const done = () => [{ name: 'finish', input: { status: 'completed', summary: '看过了。' } }];

// 竖排的一幅：一行 ROW 像素宽，写满 page.tall 个字换一行；眼前 VIEW 像素宽。纸从右往左排，scrollLeft 从 0 往左为负
const ROW = 30, VIEW = 900, page = { tall: 20, watch: [] };
const wide = (e) => (e.has('ag-zhi') ? e.children.reduce((n, r) => n + wide(r), 0) : ROW * Math.max(1, Math.ceil(e.textContent.length / page.tall)));
function layOutPaper() {
  const P = Object.getPrototypeOf(document.createElement('p')), rect = (right, width) => ({ left: right - width, right, width, top: 0, bottom: 600, height: 600 });
  const old = P.getBoundingClientRect, xiOf = (e) => { let x = e; while (x && !x.has('ag-sj-xi')) x = x.parentNode; return x; }, up = (e) => e.parentNode.children.slice(0, e.parentNode.children.indexOf(e)).reduce((n, x) => n + wide(x), 0);
  P.getBoundingClientRect = function () {
    const xi = xiOf(this);
    if (!xi) return old.call(this);
    if (xi === this) return rect(VIEW, VIEW);
    const zhi = this.parentNode === xi;
    return rect(VIEW - xi.scrollLeft - (zhi ? up(this) : up(this.parentNode) + up(this)), wide(this));
  };
  Object.defineProperty(P, 'offsetWidth', { configurable: true, get() { return this.has('ag-zhi') ? wide(this) : 0; } });
  globalThis.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe(el) { page.watch.push([el, this.fn]); } disconnect() {} };
}
const measured = (xi) => page.watch.filter(([el]) => el === xi).forEach(([, fn]) => fn());   // 量到它的宽窄高矮变了
function wind(xi) {
  let x = 0;
  Object.defineProperties(xi, {
    clientWidth: { get: () => VIEW }, clientHeight: { get: () => page.tall * 30 }, scrollWidth: { get: () => Math.max(VIEW, wide(Object.assign(document.createElement('div'), { className: 'ag-zhi', childNodes: xi.children.flatMap((s) => (s.has('ag-zhi') ? s.children : [s])) }))) },
    scrollLeft: { get: () => x, set(v) { const to = Math.min(0, Math.max(VIEW - xi.scrollWidth, v)); if (to !== x) { x = to; setTimeout(() => xi.fire('scroll')); } } }
  });
  measured(xi);
}

(async () => {
  installFakeDom();
  installFakeIdb();
  layOutPaper();
  const model = installFakeModel(), { asked } = model;
  const warn = console.warn, warned = [];
  console.warn = (...a) => { if (/这一份没找成/.test(a.join(' '))) warned.push(a); else if (!/舆图引擎没借给国师|人物字段规格没载入|目录/.test(a.join(' '))) warn(...a); };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-scroll-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const L = await load('ui/workshop/model/leaf.js'), sheet = L.SHEET;

    // ———— 裁纸 ————
    const book = (n, each) => Array.from({ length: n }, (_x, i) => each(i)).join('\n');
    const texts = {
      短行: book(900, (i) => '第' + i + '行，天启七年八月。'), 长段: book(30, (i) => '卷' + i + '。' + '帝崩，信王即位。'.repeat(120)), 一整段: '不分段的一篇。'.repeat(1500), 没有标点: '甲' + '𠮷'.repeat(4000) + '乙', 空行: '\n\n甲\n\n\n乙\n' + '丙'.repeat(300) + '\n'
    };
    for (const [name, text] of Object.entries(texts)) {
      const cut = []; let from = 0;
      while (from < text.length) { const n = L.cutAfter(text.slice(from, from + sheet + 1)); cut.push(text.slice(from, from += n)); if (!n) break; }
      check(cut.join('') === text && cut.every((s) => s.length <= sheet && s.split('\n').length <= 161), name + '：往后一张张裁，拼回去一字不差，哪张都不过长');
      const back = []; let to = text.length;
      while (to > 0) { const at = Math.max(0, to - sheet), s = text.slice(at, to), n = L.cutBefore(s, !at); back.unshift(s.slice(n)); to = at + n; if (n >= s.length) break; }
      check(back.join('') === text && back.every((s) => s.length <= sheet && s.split('\n').length <= 162), name + '：往前裁也一样');
      check([...cut, ...back].every((s) => !/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(s)), name + '：不把一个字劈成两半');
      check(L.rowsOf(text, 70).every((r) => text.startsWith(r.text, r.at - 70)) && L.rowsOf(text, 0).every((r, i, a) => r.text || !i || a[i - 1].text), name + '：每一行记着从第几个字起；几行空的只留一行');
    }
    check(texts.长段[L.cutAfter(texts.长段.slice(0, sheet + 1)) - 1] === '\n' && texts.一整段[L.cutAfter(texts.一整段.slice(0, sheet + 1)) - 1] === '。', '能断在行末就断在行末；一段长过一张纸，断在句末');
    check(L.headOf('上一行\n这一行的头一截', false) === 4 && L.headOf('前一句。后一句的头一截', false) === 4 && L.headOf('没有头', true) === 0, '从哪个字铺起：行首；行太长就从上一句末了；书头');
    check(J(L.rowsOf('甲\n\n\n乙', 5)) === J([{ at: 5, text: '甲' }, { at: 7, text: '' }, { at: 9, text: '乙' }]), '两段之间空着的，留一行空');
    check(J(L.pieces({ at: 10, text: '袁崇煥，東莞人' }, [[2, 3], [10, 3], [15, 4]])) === J([['袁崇煥', 1], ['，東', -1], ['莞人', 2]]), '一行里圈的字：断在行外的只圈行里的');
    check(J(L.union([[50, 60], [0, 10], [10, 20], [55, 58]])) === J([[0, 20], [50, 60]]), '接着的、叠着的几段并成一段');
    const line = '甲,"乙,丙",,"说""好"""', cut = L.cells(line, L.sepOf('姓名,官,籍贯,话'));
    check(J(cut.map((x) => x[0])) === J(['甲', '乙,丙', '', '说"好"']) && cut.slice(0, 3).every(([s, at]) => line.startsWith(s, at)), '引号括着的逗号不算一格：' + J(cut));
    check(L.sepOf('姓名\t官,职\t籍贯') === '\t', '拿什么隔：看哪一样隔出来的多');
    const bands = L.bands([['名', '小传', '年'], ...Array.from({ length: 20 }, (_x, i) => ['某甲', '传'.repeat(i ? 30 : 400), '1627'])]);
    check(bands.length === 3 && bands[0] === 2 && bands[1] === 16 && bands[2] > 2 && bands[2] < 5, '栏宽：窄的留两个字，长的至多十六个字：' + J(bands));
    check(L.bands([['官'], ...Array.from({ length: 20 }, (_x, i) => [i ? '知县' : '总督两江等处地方'])])[0] === 2, '偶有一格特别长，不照它留，让它折行');
    check(L.titleOf('明史/列傳/卷二百五十九.txt') === '明史·列傳·卷二百五十九' && L.titleOf('设定 v1.2.docx') === '设定 v1.2', '书名');

    // ———— 席 ————
    const open = async (sc) => { const d = await seatDock(load, model, sc); await until(() => !d.st.waking, '翻开'); d.xi = d.dock.el.find((e) => e.has('ag-sj-xi')); wind(d.xi); return d; };
    let d = await open(BOOK());
    const find = (cls, from = d.dock.el) => from.find((e) => e.has(cls)), sj = () => find('ag-sj'), view = () => (sj().hidden ? '卷着' : sj().dataset.view), where = () => find('ag-sj-at').textContent, tally = () => find('ag-sj-hits').textContent, status = () => find('ag-status').textContent;
    const rest = async (ms = 60) => { let was = ''; for (let n = 0; n < 4;) { await tick(ms / 6); const now = find('ag-sj-xi').scrollLeft + '/' + d.xi.children.length + view(); n = now === was ? n + 1 : 0; was = now; } };
    const fan = async (name) => { if (find('ag-pop').hidden) find('ag-clip').click(); await until(() => !find('ag-pop').hidden, '案头翻开'); all(find('ag-pop'), (e) => e.has('ag-tm')).find((e) => e.textContent.includes(name)).click(); await rest(); };
    const rows = () => d.xi.children.filter((s) => s.has('ag-zhi')).flatMap((s) => s.children), zhi = () => d.xi.children.filter((s) => s.has('ag-zhi')).length;
    const front = () => rows().find((r) => { const b = r.getBoundingClientRect(); return b.left < VIEW * .94 - 2 && b.right >= VIEW * .94 - 2; });   // 正读着的那一行
    const seek = async (text, key = true) => { find('ag-sj-find').value = text; if (key) find('ag-sj-find').fire('keydown', { key: 'Enter' }); else find('ag-sj-find').fire('input'); await until(() => /处|\d\/|没有|^$/.test(tally()) && !/找着/.test(tally()), '找完'); await rest(); };
    const next = async (shiftKey = false) => { find('ag-sj-find').fire('keydown', { key: 'Enter', shiftKey }); await rest(); };

    // ———— 纸：长书 ————
    const long = book(5000, (i) => '第' + i + '行，天启七年。') + '\n';
    await d.attach(['长编.txt', long]);
    await fan('长编');
    check(view() === 'wen' && find('ag-pop').hidden && document.activeElement === d.xi, '点一份就翻开，小页收起，键盘到了书上');
    check(rows()[0].textContent === '第0行，天启七年。' && zhi() < 6 && where() === '长编 · 0%' && !find('ag-sj-zhong'), '从头铺起，只铺眼前几张：' + zhi() + ' ' + where());
    const joined = () => rows().map((r) => r.textContent).join('\n'), nth = (r) => Number(/^第(\d+)行/.exec(r.textContent)[1]);
    let far = 0, most = 0;
    document.documentElement.dataset.motion = 'less';
    for (let i = 0; i < 60; i++) {
      d.xi.fire('wheel', { deltaX: 0, deltaY: 840 });
      far += 840;
      await rest(12);
      most = Math.max(most, zhi());
      if (nth(front()) !== Math.floor((far + VIEW * .06 + 2) / ROW)) throw new Error('滚到第 ' + i + ' 回对不上：' + front().textContent + ' 该在 ' + Math.floor((far + VIEW * .06 + 2) / ROW));
    }
    check(most <= 6 && long.includes(joined()), '一路滚下去六十回：每回都正好停在该停的那一行，摆着的至多 ' + most + ' 张，行接得上');
    for (let i = 0; i < 40; i++) { d.xi.fire('wheel', { deltaX: 0, deltaY: -840 }); far -= 840; await rest(12); if (nth(front()) !== Math.floor((far + VIEW * .06 + 2) / ROW)) throw new Error('滚回来第 ' + i + ' 回对不上：' + front().textContent); }
    check(long.includes(joined()) && zhi() <= 6, '滚回来也一样：前头续上纸，看着的那一行不跳');
    delete document.documentElement.dataset.motion;
    const was = nth(front());
    for (let i = 0; i < 8; i++) d.xi.fire('wheel', { deltaX: 0, deltaY: 300 });
    await rest();
    check(nth(front()) === was + 80, '连着拨几格滚轮，顺着滑过去，一格不少：' + (nth(front()) - was));
    for (let n = 1; n <= 7; n++) {
      for (let i = 0; i < 8; i++) d.xi.fire('wheel', { deltaX: 0, deltaY: -300 });
      await rest();
      if (nth(front()) !== was + 80 - 80 * n) throw new Error('往回滑第 ' + n + ' 回，差了：' + (was + 80 - 80 * n - nth(front())));
    }
    for (let i = 0; i < 4; i++) { for (let k = 0; k < 8; k++) d.xi.fire('wheel', { deltaX: 0, deltaY: 300 }); await rest(); }
    check(nth(front()) === was - 160, '往回滑，滑到半路前头续上纸，停的还是该停的那一行');
    d.xi.fire('wheel', { deltaX: 0, deltaY: 300, ctrlKey: true });
    d.xi.fire('wheel', { deltaX: 90, deltaY: 10 });
    await rest();
    check(nth(front()) === was - 160, '按着 Ctrl 的、横着拨的，不归它管');
    const chi = find('ag-sj-chi');
    chi.value = String(long.indexOf('第3000行'));
    chi.fire('input');
    check(where() === '长编 · ' + Math.round(long.indexOf('第3000行') / (long.length - 1) * 100) + '%', '拖着尺，先报到了哪');
    chi.fire('change');
    await rest();
    check(front().textContent.startsWith('第3000行') && long.includes(joined()), '放手，跳到那一行：' + front().textContent);
    const resize = async (tall) => { page.tall = tall; d.xi.fire('scroll'); await tick(5); measured(d.xi); await rest(); };   // 卷动的信儿先到，量宽窄的后到
    await resize(7);   // 窗口矮了：一行写不下的折成两行
    check(front().textContent.startsWith('第3000行'), '窗口高矮变了，还在原处：' + front().textContent);
    await resize(20);
    check(front().textContent.startsWith('第3000行'), '变回来，也在原处：' + front().textContent);
    const key = (k, extra) => d.xi.send('keydown', Object.assign({ key: k }, extra));
    key('End');
    await rest();
    check(rows().filter((r) => r.textContent).pop().textContent === '第4999行，天启七年。' && find('ag-sj-zhong').textContent.startsWith('完') && where() === '长编 · 100%', 'End 到书尾：' + where());
    key('Home');
    await rest();
    check(nth(front()) <= 1 && where() === '长编 · 0%', 'Home 回书头');
    key('PageDown');
    await rest();
    check(nth(front()) >= 24 && nth(front()) <= 28, 'PageDown 翻一屏少一点：' + nth(front()));
    key(' ', { shiftKey: true });
    await rest();
    check(nth(front()) <= 1, 'Shift 加空格翻回去');
    key('ArrowLeft');
    await rest();
    check(nth(front()) === 4 && !key('ArrowLeft', { shiftKey: true }).prevented, '方向键一回走三行；按着 Shift 的留给选字：' + nth(front()));
    key('Home');
    await rest();
    await seek('第2500行');
    check(tally().startsWith('1/1') && rows().some((r) => r.find((e) => e.has('now')) && r.textContent.startsWith('第2500行')), '找着了就翻过去、圈着：' + tally());
    await seek('不会有的话');
    check(tally() === '没有' && find('ag-sj-jiao').has('miss') && !all(d.xi, (e) => e.tagName === 'MARK').length, '找不着，说没有，先前圈的去掉');
    find('ag-sj-find').send('keydown', { key: 'Escape' });
    check(view() === 'wen' && find('ag-sj-find').value === '' && tally() === '', '找字的格里按 Esc，先清了要找的字');
    find('ag-sj-find').send('keydown', { key: 'Escape' });
    check(view() === '卷着' && document.activeElement !== d.xi && document.activeElement !== null, '再按一回，卷起来，键盘归位');
    await fan('长编');
    check(nth(front()) >= 2480 && nth(front()) <= 2520, '再翻开，还在上回翻到的地方：' + front().textContent);

    // ———— 一函书：目录、找字、接着下一份 ————
    const ji = '卷一　太祖\n太祖開國。\n' + '洪武初年。\n'.repeat(6), zhuan = '卷二　列傳\n【熊廷弼】\n熊廷弼，江夏人。袁崇煥嘗從之。\n' + '經略遼東。\n'.repeat(60) + '【袁崇煥】\n袁崇煥，字元素，東莞人。\n' + '守寧遠，城完。\n'.repeat(60) + '崇煥復起。袁崇\n煥入都。\n【毛文龍】\n毛文龍，仁和人。\n', san = '卷三　逆案\n言袁崇煥者甚眾。\n';
    await d.folder(['旧史/本紀/卷一.txt', ji], ['旧史/列傳/卷二.txt', zhuan], ['旧史/列傳/卷三.txt', san], ['旧史/數.json', J({ people: [{ name: '袁崇焕', bio: '东莞人。' }] })]);
    await fan('旧史');
    const mu = () => find('ag-sj-mu'), entries = () => all(mu(), (e) => e.tagName === 'BUTTON'), item = (s) => entries().find((e) => e.textContent.startsWith(s));
    check(view() === 'mu' && J(entries().map((e) => e.textContent)) === J(['卷一 太祖', '卷二 列傳', '熊廷弼', '袁崇煥', '毛文龍', '卷三 逆案', '數']) && document.activeElement === mu(), '一函书先摆目录：' + J(entries().map((e) => e.textContent)));
    check(all(mu(), (e) => e.tagName === 'H4').map((e) => e.textContent).join() === '本紀,列傳,散篇', '夹里再分的，各起一行');
    item('袁崇煥').focus();
    item('袁崇煥').click();
    await rest();
    check(view() === 'wen' && front().textContent === '【袁崇煥】' && front().has('tou') && where().startsWith('袁崇煥') && document.activeElement === d.xi, '点一章翻到那里，键盘跟过去：' + where());
    check(find('ag-sj-zhi').has('fan') && find('ag-sj-bao').dataset.kind === 'case' && find('ag-sj-qian').textContent === '旧史·列傳·卷二', '繁体的用刻本字；题签上写着是哪一份');
    await seek('袁崇焕');
    check(tally() === '2/4，一共 6' && find('now', d.xi).textContent === '袁崇煥' && find('now', d.xi).parentNode.has('tou'), '简体的词找得着繁体的字，从眼前往后找起：' + tally());
    await next();
    await next();
    const broken = all(d.xi, (e) => e.tagName === 'MARK' && e.has('now')).map((e) => e.textContent);
    check(tally().startsWith('4/4') && J(broken) === J(['袁崇', '煥']), '名字断在两行的也认得，两截都圈着：' + J(broken));
    await next();
    check(tally().startsWith('1/1') && find('ag-sj-qian').textContent.endsWith('卷三'), '这一份找完，接着到下一份');
    await next();
    check(view() === 'shu' && tally() === '1 处，一共 6' && !find('ag-sj-go').hidden && find('ag-sj-shu').textContent.includes('people.0.name'), '再下一份是 JSON：找着的都列着：' + tally());
    await next();
    check(tally().startsWith('1/4') && find('ag-sj-qian').textContent.endsWith('卷二'), '到底了从头来：' + tally());
    await next();
    check(front().textContent === '經略遼東。' && where().startsWith('袁崇煥'), '停在一章的头上，右首露着的还是前一章，报的是停着的这一章：' + where());
    d.xi.scrollLeft = 0;
    await rest();
    check(where().startsWith('卷二'), '卷开了，看不见那一处了，报眼前读着的：' + where());
    await next(true);
    await next(true);
    check(view() === 'shu', 'Shift 加回车往回找');
    await next(true);
    check(tally().startsWith('1/1') && find('ag-sj-qian').textContent.endsWith('卷三'), '往回找，停在上一份');
    await next(true);
    check(tally().startsWith('4/4') && find('ag-sj-qian').textContent.endsWith('卷二'), '往回找到再上一份，停在它的末一处：' + tally());
    await next();
    find('ag-sj-tab').click();
    check(view() === 'mu' && item('袁崇煥').textContent === '袁崇煥3' && item('毛文龍').has('none') && !item('卷三').has('none') && J(entries().filter((e) => e.has('now')).map((e) => e.textContent)) === J(['卷三 逆案1']), '目录上注着各有几处，没有的淡下去，眼前这一份点朱');
    find('ag-sj-tab').click();
    await rest();
    check(view() === 'wen' && find('ag-sj-qian').textContent.endsWith('卷三'), '再点一回目录，回到正文');
    item('卷一').click();
    await rest();
    const more = find('ag-sj-zhong').children.find((e) => e.tagName === 'BUTTON');
    check(more && more.textContent === '接着：卷二' && find('ag-sj-jiao').has('whole'), '一份读到头，底下接着下一份；一屏就摆完的，尺不必露：' + (more && more.textContent));
    find('ag-sj-tab').click();
    check(item('卷一').has('now'), '没滚过的短篇，目录上也记得翻到的是它');
    find('ag-sj-tab').click();
    await rest();
    find('ag-sj-zhong').children.find((e) => e.tagName === 'BUTTON').click();
    await rest();
    check(find('ag-sj-qian').textContent.endsWith('卷二') && !d.xi.scrollLeft && rows()[0].textContent.startsWith('卷二'), '点了就从它的头一行翻起');

    // ———— 国师读过的 ————
    const f = '旧史/列傳/卷二.txt', at = zhuan.indexOf('【袁崇煥】');
    model.play([
      [{ name: 'listAttachments', input: { name: '旧史' } }, { name: 'readAttachment', input: { name: f, section: '袁崇煥', limit: 30 } }],
      [{ name: 'readAttachment', input: { name: f, section: '袁崇煥', offset: at + 30, limit: 30 } }, { name: 'searchAttachment', input: { query: '毛文龙' } }, { name: 'searchAttachment', input: { name: '旧史', query: '言袁崇焕者' } }],
      [{ name: 'readAttachmentJson', input: { name: '旧史/數.json', path: 'people.0.bio' } }, { name: 'readAttachment', input: { name: '没有这份' } }], done()]);
    let t = await d.say('查一查袁崇焕');
    const t0 = t, steps = () => all(t, (e) => e.tagName === 'LI' && e.has('st')), step = (s) => steps().find((e) => e.textContent.includes(s)), shu = (s) => step(s).find((e) => e.has('ag-shu'));
    check(J(steps().map((e) => !!e.find((x) => x.has('ag-shu')))) === J([true, true, true, true, true, false]) && step('· 袁崇煥').textContent.endsWith(' ×2'), '翻资料的步子点得开，没翻着的点不开；接着读下去的并成一行：' + J(steps().map((e) => e.textContent)));
    const du = () => rows().filter((r) => r.has('du')), qi = () => rows().filter((r) => r.has('qi'));
    check(du().length && qi().length === 1 && qi()[0].textContent === '【袁崇煥】', '纸正摊着，国师读过的当场画上朱线，起头处注一句');
    const zhu = L.rowsOf(zhuan, 0).filter((r) => r.at < at + 60 && r.at + r.text.length > at).map((r) => r.text);
    check(J(du().map((r) => r.textContent)) === J(zhu), '画的正是它读过的几行，两回接着读的连成一段：' + J(du().map((r) => r.textContent)));
    shu('· 袁崇煥').click();
    await rest();
    check(front().textContent === '【袁崇煥】' && du().some((r) => r.has('liang')), '点那一步，翻到它读的地方，亮一亮');
    find('ag-sj-tab').click();
    check(item('袁崇煥').has('du') && !item('熊廷弼').has('du'), '目录上，读过的画圈');
    shu('毛文龙').click();
    await until(() => /\//.test(tally()), '找完');
    await rest();
    check(find('ag-sj-find').value === '毛文龙' && tally() === '1/2' && view() === 'wen', '点「找」的那一步，照样找一遍：' + tally());
    shu('言袁崇焕者').click();
    await until(() => /\//.test(tally()), '找完');
    await rest();
    check(tally() === '1/1' && find('ag-sj-qian').textContent.endsWith('卷三'), '在一函里找的，停到有它的那一份：' + tally());
    shu('數').click();
    await rest();
    check(view() === 'shu' && find('ag-sj-shu').children.length && all(find('ag-sj-shu'), (e) => e.tagName === 'LI' && e.has('now')).map((e) => e.textContent).join() === 'bio东莞人。', '点看 JSON 的那一步，停在那一项：' + find('ag-sj-shu').textContent);
    shu('目录').click();
    await rest();
    check(view() === 'mu', '点「看目录」的那一步，摆目录');

    // ———— 跑着的时候 ————
    item('熊廷弼').click();
    await rest();
    model.play([[{ name: 'readAttachment', input: { name: f, section: '毛文龍' } }, { name: 'readAttachment', input: { name: f, offset: at + 200, limit: 10 } }, { name: 'readAttachment', input: { name: f, offset: at + 400, limit: 10 } }], [{ hold: 260 }, { name: 'getField', input: { path: 'name' } }], done()]);
    const n0 = asked.length;
    d.dock.say('再看看毛文龙', { send: true });
    await until(() => asked.length > n0 + 1, '国师读了一段');
    check(find('ag-sj-tab') && !sj().hidden && view() === 'wen', '国师忙着，书照样摊着');
    find('ag-sj-tab').click();
    check(item('毛文龍').has('du'), '它刚读过的，目录上就有了圈');
    find('ag-sj-tab').click();
    await rest();
    const line2 = rows().find((r) => r.textContent.startsWith('熊廷弼，')), box = { left: 400, right: 430, bottom: 300 };
    globalThis.getSelection = () => ({ isCollapsed: false, anchorNode: line2.childNodes[0], focusNode: line2.childNodes[0], toString: () => '熊廷弼，\n江夏人。', getRangeAt: () => ({ startContainer: line2.childNodes[0], getClientRects: () => [box] }) });
    d.xi.fire('pointerup');
    await tick(5);
    const zhao = find('ag-sj-zhao'), pen = find('ag-in');
    check(!zhao.hidden, '选中几个字，旁边冒出「照这一段」');
    zhao.click();
    check(pen.value === '' && /还在忙/.test(status()) && zhao.hidden, '国师忙着，不往笺上抄：' + status());
    await d.settled();
    t = all(d.st.log, (e) => e.has('ag-t')).pop();
    check(steps().filter((e) => e.textContent.endsWith('· 袁崇煥')).length === 2, '同一章里隔着读的两段，分开记：' + J(steps().map((e) => e.textContent)));
    d.xi.fire('pointerup');
    await tick(5);
    zhao.click();
    check(pen.value === '《旧史·列傳·卷二》「熊廷弼」写着：「熊廷弼，江夏人。」\n' && document.activeElement === pen, '停下来了，抄到笺上，写明哪一份、哪一章：' + pen.value);
    globalThis.getSelection = () => ({ isCollapsed: true });
    d.xi.fire('pointerup');
    await tick(5);
    check(zhao.hidden, '没选着字，不冒');
    pen.value = '';

    // ———— Esc 的先后，点了章目 ————
    find('ag-clip').click();
    await until(() => !find('ag-pop').hidden, '小页');
    d.xi.send('keydown', { key: 'Escape' });
    check(find('ag-pop').hidden && !sj().hidden, 'Esc 先收小页');
    d.xi.send('keydown', { key: 'Escape' });
    check(sj().hidden && !rows().length, '再收手卷，纸也撤了');
    await fan('旧史');
    d.dock.giveWay();
    check(sj().hidden, '主案上翻去别处，手卷让开');

    // ———— JSON ————
    const nums = Array.from({ length: 130 }, (_x, i) => i * 7), big = { name: '某卷', on: true, none: null, blank: '', years: 17, people: Array.from({ length: 130 }, (_x, i) => ({ name: '某' + i, bio: i === 120 ? '守宁远，' + '城高池深。'.repeat(30) + '\n第二段说袁崇焕。袁崇焕又说。' : '无事' })) };
    await d.attach(['大数.json', J(big)]);
    await fan('大数');
    const leaf = () => find('ag-sj-shu'), li = () => all(leaf(), (e) => e.tagName === 'LI'), press = async (s) => { all(leaf(), (e) => e.tagName === 'BUTTON').find((e) => e.textContent.startsWith(s)).click(); await rest(); };
    check(view() === 'shu' && leaf().textContent.includes('共 6 项') && J(li().map((e) => e.textContent).slice(0, 5)) === J(['name某卷', 'on是', 'none空着', 'blank（空的）', 'years17']) && li()[5].textContent.startsWith('people一列 · '), 'JSON 先看最外一层，短的写出来：' + J(li().map((e) => e.textContent)));
    check(find('ag-sj-tab').hidden, '只有一层的，没有目录');
    await press('people');
    check(li().length === 100 && li()[7].textContent.startsWith('7某7') && leaf().textContent.includes('列着第 1 到 100 项'), '点进去：各条写着叫什么，一回列一百条');
    await press('往后');
    check(li().length === 30 && leaf().textContent.includes('列着第 101 到 130 项'), '往后翻');
    await press('120');
    await press('bio');
    check(leaf().find((e) => e.has('wen')) && all(leaf().find((e) => e.has('wen')), (e) => e.tagName === 'P').length === 2, '长的一段字，另摆一页，分段照旧');
    all(leaf(), (e) => e.tagName === 'BUTTON')[1].focus();
    await press('people');
    check(li().length === 100 && document.activeElement === leaf(), '上头那一行点哪层回哪层，键盘还在书上');
    await seek('袁崇焕');
    check(find('ag-sj-go').hidden, '独一份 JSON，没有下一处可走');
    check(leaf().textContent.includes('「袁崇焕」2 处，在 1 个字段里') && li().length === 1 && li()[0].textContent.startsWith('people.120.bio2 处') && all(li()[0], (e) => e.tagName === 'MARK').length === 2, '找着的照字段并成一条：' + J(li().map((e) => e.textContent)));
    await press('people.120.bio');
    check(all(leaf(), (e) => e.tagName === 'MARK').length === 2, '点进去，圈着');
    await press('回到找着的');
    check(li().length === 1, '再回到找着的那几处');
    await seek('');
    check(leaf().textContent.includes('共 6 项') && tally() === '', '清了要找的字，回到最外层');
    await d.attach(['数目.json', J({ nums, people: big.people })]);
    model.play([[{ name: 'readAttachmentJson', input: { name: '数目.json', path: 'nums.120' } }, { name: 'readAttachmentJson', input: { name: '数目.json', path: 'people.120.bio' } }], done()]);
    t = await d.say('看两处');
    shu('nums.120').click();
    await rest();
    check(li()[0].textContent === '117819' && li()[3].has('now') && li()[3].textContent === '120840', '几百条里的一条：从它前头几条列起，圈着它');
    await d.attach(['数目.json', J({ nums, people: big.people.slice(0, 2) })]);
    shu('people.120.bio').click();
    await rest();
    check(li().length === 2 && leaf().textContent.includes('「people」有 2 项'), '换过的一份里没有那一处了，停在还有的那一层：' + leaf().textContent);

    // ———— 表 ————
    await d.attach(['名册.csv', '姓名,官,备注\n' + book(700, (i) => '某' + i + ',"知县,某县",' + (i === 690 ? '独此一人' : i % 9 ? '' : '在任')) + '\n']);
    await fan('名册');
    const brow = find('ag-sj-brow');
    check(rows()[0].has('biao') && rows()[1].has('lan') && J(rows()[1].children.map((e) => e.textContent)) === J(['某0', '知县,某县', '在任']) && brow.hidden && rows()[1].style['--lan'] === rows()[0].style['--lan'], '表一条一行，各栏对齐，头一行是栏头');
    document.documentElement.dataset.motion = 'less';
    d.xi.fire('wheel', { deltaX: 0, deltaY: 1500 });
    await rest();
    check(!brow.hidden && J(brow.children[0].children.map((e) => e.textContent)) === J(['姓名', '官', '备注']), '栏头卷过去了，右首替它摆着');
    d.xi.fire('wheel', { deltaX: 0, deltaY: -1500 });
    await rest();
    check(brow.hidden, '滚回来，自己的栏头在，不必替');
    await seek('独此一人');
    const cell = find('now', d.xi).parentNode;
    check(cell.textContent === '独此一人' && J(cell.parentNode.children.map((e) => e.textContent)) === J(['某690', '知县,某县', '独此一人']), '表里找着的，圈在那一格里');
    delete document.documentElement.dataset.motion;

    // ———— 撤下、换新、读不出来 ————
    await d.attach(['名册.csv', '姓名,官\n新甲,尚书\n']);
    await rest();
    check(!sj().hidden && rows()[1].textContent === '新甲尚书' && find('ag-sj-find').value === '' && tally() === '', '换了新的，当场照新的翻');
    find('ag-clip').click();
    await until(() => !find('ag-pop').hidden, '小页');
    button(all(find('ag-pop'), (e) => e.tagName === 'LI').find((e) => e.textContent.includes('名册')), '撤下').click();
    check(sj().hidden, '眼前这一份撤了，手卷跟着卷起来');
    find('ag-clip').click();
    t = t0;
    shu('· 袁崇煥').click();
    await rest();
    const story = d.st.books.find((b) => b.name === f), body = story.body;
    find('ag-sj-xi').send('keydown', { key: 'Escape' });
    story.body = async () => { throw Object.assign(new Error('x'), { name: 'NotReadableError' }); };
    await fan('旧史');
    item('熊廷弼').click();
    await rest();
    check(/重新附上再翻/.test(d.xi.textContent), '文件动过、读不出来的，说得出怎么办：' + d.xi.textContent);
    await seek('袁崇焕');
    check(warned.length === 1 && tally() === '2 处' , '一份读不出，别的照找：' + tally());
    story.body = body;
    find('ag-sj-tab').click();
    item('熊廷弼').click();
    await rest();
    check(front().textContent === '【熊廷弼】', '读得出来了，再点一回就好');
    d.xi.send('keydown', { key: 'Escape' });
    const annals = Array.from({ length: 14 }, (_x, i) => '第' + '一二三四五六七八九十'[i % 10] + (i > 9 ? '编' : '章') + ' 某年' + i + '\n' + '事。\n'.repeat(9)).join('');
    await d.attach(['纪年.txt', annals]);
    await fan('纪年');
    check(view() === 'mu' && entries().length === 14, '章目多的一份，头一回翻开先摆目录：' + view() + ' ' + entries().length);
    const third = entries()[3].textContent;
    entries()[3].click();
    await rest();
    d.xi.send('keydown', { key: 'Escape' });
    await fan('纪年');
    check(view() === 'wen' && where().startsWith(third), '翻过了的，再翻开直接到原处：' + where());
    d.xi.send('keydown', { key: 'Escape' });

    // ———— 开合的动静 ————
    const P = Object.getPrototypeOf(document.createElement('p')), acts = [];
    P.animate = function (frames, how) { const a = { el: this, frames, how, playbackRate: 1, play() { this.played = (this.played || 0) + 1; }, cancel() { this.gone = true; }, onfinish: null }; acts.push(a); return a; };
    await fan('旧史');
    const [open1, axis] = acts.filter((a) => a.el.has('ag-sj-juan') || a.el.has('ag-sj-zhou'));
    check(open1 && axis && /inset/.test(open1.frames[0].clipPath) && open1.playbackRate === 1 && !sj().hidden, '往左展开，轴跟着走');
    mu().send('keydown', { key: 'Escape' });
    check(!sj().hidden && open1.playbackRate < 0 && axis.playbackRate < 0, '卷起来是倒着放，没放完还看得见');
    await fan('长编');
    check(open1.playbackRate === 1 && !sj().hidden && !open1.gone, '正收着又翻开，从那儿倒回去展');
    open1.onfinish();
    check(open1.gone && axis.gone && !sj().hidden && view() === 'wen', '展完了，动静撤掉，书摊着');
    d.xi.send('keydown', { key: 'Escape' });
    const shut = acts.filter((a) => a.el.has('ag-sj-juan')).pop();
    check(shut !== open1 && !sj().hidden, '又收');
    shut.onfinish();
    check(sj().hidden, '收完了才藏起来');
    delete P.animate;

    // ———— 换卷、旧话 ————
    await fan('旧史');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    d.dock.dispose();
    check(sj().hidden, '掩卷，手卷也收');
    d.dock.el.remove();
    d = await open(BOOK());
    await until(() => d.st.books.length && d.st.rows.length, '旧话翻开');
    t = all(d.st.log, (e) => e.has('ag-t')).find((e) => e.textContent.includes('· 袁崇煥'));
    shu('· 袁崇煥').click();
    await rest();
    check(front().textContent === '【袁崇煥】' && J(qi().map((r) => r.textContent)) === J(['【袁崇煥】', '守寧遠，城完。', '守寧遠，城完。', '【毛文龍】']), '旧话翻出来，步子照样点得开，几段朱线都还在：' + J(qi().map((r) => r.textContent)));
    d.session.book = 'sc-else';
    d.dock.setDoc(createDoc(BOOK('sc-else')));
    await until(() => !d.st.waking, '换卷');
    check(sj().hidden && !d.st.books.length, '换了一卷，手卷收起');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-handscroll] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
