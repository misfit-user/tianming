#!/usr/bin/env node
'use strict';
// 启幕（web/ui/screens/title.js）：官方诸卷各有一方榜题，立在图上开场的那一处，跟着镜头走，点了就选它；續卷旁边写着接的是哪一卷；
// 落座前把舆图还给局里、换上书房，开卷没成就回到原处，离局再借一回。界面用真的，内核与三维的那几样给个记事的替身。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-title] FAIL ' + msg);
  passed++;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  installFakeDom();
  globalThis.location = new URL('file:///game/index.html?ui=new');
  document.fonts.load = async () => [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-title-'));
  try {
    const load = copyModules(dir, ['ui/screens/title.js']);
    const { createTitle } = await load('ui/screens/title.js');
    const root = document.createElement('div');
    document.body.append(root);

    const log = [], frames = [];
    let shift = 0, slots = [], desktop = [], fail = null;
    const vista = {
      opened: false, open() { if (!this.opened) log.push('借图'); this.opened = true; }, close() { log.push('还图'); this.opened = false; }, lift() { log.push('出山'); },
      onFrame(fn) { frames.push(fn); }, spot: (x, y) => [x + shift, y / 2, false]
    };
    const game = {
      config: { canQuit: () => true, quit: () => log.push('掩卷') }, on: () => () => {}, once: () => () => {},
      saves: { list: async () => ({ slots, desktop, pre: null }) },
      scenarios: () => [
        { id: 'a', name: '甲朝·初年——新君嗣位', era: '甲朝·初年秋', role: '甲朝之君·某', background: '', official: true, seat: [400, 200] },
        { id: 'b', name: '乙朝·末年——诸侯并起', era: '乙朝末年', role: '乙朝之君·某', background: '', official: true, seat: [900, 600] },
        { id: 'c', name: '丙朝——图上没有经纬', era: '丙朝', role: '', background: '', official: true, seat: null },
        { id: 'd', name: '自撰的一卷', era: '', role: '', background: '', official: false, seat: null }],
      newGame: async (id, o) => { log.push('开局 ' + id + ' ' + o.gameMode); if (fail) throw new Error(fail); }
    };
    const title = createTitle({ root, stage: { show: (n) => log.push('台上 ' + n) }, vista, study: { setShot: (n) => log.push('机位 ' + n) }, game, onEnter: async () => { log.push('落座 ' + vista.opened); title.hide(); } });
    const el = root.children.find((x) => x.has('scr-title')), nav = (cls) => el.children.find((x) => x.has(cls));
    const slips = () => nav('tt-bang').children, words = (n) => n.textContent, entry = (t) => [...nav('tt-mu').children, ...nav('tt-yu').children].find((b) => words(b).includes(t));
    const scroll = () => document.body.children.filter((x) => x.has('q-juan-veil')).pop();
    const act = (t) => scroll().find((x) => x.tagName === 'BUTTON' && words(x) === t).click();

    // ———— 亮相 ————
    await title.show();
    await wait(0);
    check(log.join() === '借图,出山,台上 map' && el.has('on') && root.has('sky'), '借来舆图、台上换成山川，字才亮出来：' + log);
    check(slips().map(words).join() === '甲朝初年秋,乙朝乙朝末年', '有落点的官方卷各立一方榜题；朝号与年号分两行，纪年里没有分界的拿卷名当朝号：' + slips().map(words));
    for (const fn of frames) fn();
    const first = slips().map((b) => b.style.transform);
    shift = 30;
    for (const fn of frames) fn();
    check(first.join('|') === 'translate(400.00px, 100.00px)|translate(900.00px, 300.00px)' && slips()[0].style.transform === 'translate(430.00px, 100.00px)', '榜题立在各自的地方，镜头动了跟着走：' + first);
    check(words(entry('續卷')).endsWith('尚无旧卷'), '一卷没有，也说一声');

    // ———— 續卷旁边写着接的是哪一卷 ————
    slots = [{ time: '乙朝元年', scenario: '乙朝·末年', modified: 200 }, { time: '甲朝二年', scenario: '甲朝·初年', modified: '2026-12-01T00:00:00Z' }];
    desktop = [{ time: '', name: '我的一卷', scenario: '丙朝——图上没有经纬', modified: 500 }];
    await title.show();
    await wait(0);
    check(words(entry('續卷')).endsWith('甲朝二年'), '最近封存的那一卷（时刻记成数、记成字的都认）：' + words(entry('續卷')));
    desktop[0].modified = Date.now();
    await title.show();
    await wait(0);
    check(words(entry('續卷')).endsWith('丙朝'), '桌面上存的也算；没记时日的写剧本的简名：' + words(entry('續卷')));

    // ———— 点榜题就是选那一卷 ————
    log.length = 0;
    slips()[1].click();
    check(scroll().find((x) => x.has('pick-item') && x.has('on')) && words(scroll().find((x) => x.has('pick-item') && x.has('on'))).includes('乙朝·末年'), '点开就选着它');
    act('展卷');
    await wait(1200);
    check(log.join() === '开局 b yanyi,还图,台上 study,机位 desk,落座 false' && !el.has('on') && !root.has('sky'), '落座之前舆图已经还了、台上是书房：' + log);

    // ———— 离局 ————
    log.length = 0;
    let put = null;
    const back = title.show({ leaving: new Promise((r) => { put = r; }) });
    await wait(700);
    check(!log.length && root.children.some((x) => x.has('tt-veil') && x.has('on')), '书案那边还没收完，绢色的幕先铺着，不去动舆图');
    put();
    await back;
    check(log.join() === '借图,出山,台上 map' && el.has('on') && root.has('sky') && !root.children.some((x) => x.has('tt-veil') && x.has('on')), '收完了再借一回，幕撤下：' + log);

    // ———— 开卷没成 ————
    log.length = 0;
    fail = '库里没有这一卷';
    entry('開卷').click();
    act('展卷');
    await wait(1200);
    check(log.join() === '开局 a yanyi' && el.has('on') && vista.opened && words(scroll()).includes('库里没有这一卷'), '没开成：山川没动过，字请回来，缘故写明白：' + log);
    entry('掩卷').click();
    check(log.pop() === '掩卷', '没开成之后，别的照样点得动');
    console.log(`[smoke-newui-title] PASS ${passed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
