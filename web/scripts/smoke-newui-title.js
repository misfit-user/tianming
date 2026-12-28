#!/usr/bin/env node
'use strict';
// 启幕（web/ui/screens/title.js）：續卷旁边写着接的是哪一卷；開卷摆开诸卷，入了哪一卷就开哪一局；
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

    const log = [];
    let slots = [], desktop = [], fail = null;
    const vista = { opened: false, open() { if (!this.opened) log.push('借图'); this.opened = true; }, close() { log.push('还图'); this.opened = false; }, lift() { log.push('出山'); } };
    const stage = { show: (n) => log.push('台上 ' + n), freeze() { this.still = true; }, thaw() { this.still = false; } };
    const game = {
      config: { canQuit: () => true, quit: () => log.push('掩卷'), aiConfig: () => ({ configured: true }) }, on: () => () => {}, once: () => () => {},
      saves: { list: async () => ({ slots, desktop, pre: null }) }, volume: () => null, fitFor: () => null,
      scenarios: () => [
        { id: 'a', name: '甲朝·初年——新君嗣位', era: '甲朝·初年秋', role: '甲朝之君·某', background: '', official: true },
        { id: 'b', name: '乙朝·末年——诸侯并起', era: '乙朝末年', role: '乙朝之君·某', background: '', official: true }],
      newGame: async (id, o) => { log.push('开局 ' + id + ' ' + o.gameMode); if (fail) throw new Error(fail); }
    };
    const title = createTitle({ root, stage, map: {}, vista, study: { setShot: (n) => log.push('机位 ' + n) }, game, onEnter: async () => { log.push(`落座 ${vista.opened} ${stage.still}`); title.hide(); } });
    const el = root.children.find((x) => x.has('scr-title')), shelf = root.children.find((x) => x.has('jz')), nav = (cls) => el.children.find((x) => x.has(cls));
    const words = (n) => n.textContent, entry = (t) => [...nav('tt-mu').children, ...nav('tt-yu').children].find((b) => words(b).includes(t));
    const rolls = () => shelf.find((x) => x.has('jz-an')).children.map((x) => x.find((y) => y.has('jz-gun'))), enter = () => shelf.find((x) => x.has('jz-ru')).click();
    const scroll = () => document.body.children.filter((x) => x.has('q-juan-veil')).pop();

    // ———— 亮相 ————
    await title.show();
    await wait(0);
    check(log.join() === '借图,出山,台上 map' && el.has('on') && root.has('sky'), '借来舆图、台上换成山川，字才亮出来：' + log);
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

    // ———— 開卷 ————
    log.length = 0;
    entry('開卷').click();
    check(!el.has('on') && shelf.has('on') && rolls().length === 2, '字收起来，案上摆开诸卷');
    await wait(1000);
    check(stage.still, '案上铺满了，山川歇着');
    rolls()[1].click();
    enter();
    await wait(1200);
    check(log.join() === '开局 b yanyi,还图,台上 study,机位 desk,落座 false false' && !el.has('on') && !shelf.has('on') && !root.has('sky'), '落座之前卷已收了、舆图已经还了、台上是书房且醒着：' + log);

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
    await wait(500);
    enter();
    await wait(1200);
    check(log.join() === '开局 a yanyi' && shelf.has('on') && !el.has('on') && vista.opened && words(scroll()).includes('库里没有这一卷'), '没开成：山川没动过，卷还展在案上，缘故写明白：' + log);
    fail = null;
    enter();
    await wait(1200);
    check(log.join().startsWith('开局 a yanyi,开局 a yanyi,还图'), '再入一回，开成了：' + log);
    await title.show();
    entry('掩卷').click();
    check(log.pop() === '掩卷', '没开成之后，别的照样点得动');
    console.log(`[smoke-newui-title] PASS ${passed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
