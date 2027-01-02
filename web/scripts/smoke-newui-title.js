#!/usr/bin/env node
'use strict';
// 启幕（web/ui/screens/title.js、changjuan.js）：案上合拢的一长卷展开来是启幕；開卷时卷起来，案上诸卷露出来，入了哪一卷就开哪一局；
// 续卷旁边写着接的是哪一卷；落座前把舆图还给局里、换上书房，案面留到局里铺排好了才揭；开卷没成、看完开场白又合上，都回到原处，离局再借一回。界面用真的，内核与三维的那几样给个记事的替身。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installBrush, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-title] FAIL ' + msg);
  passed++;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  installFakeDom();
  installBrush();
  Object.getPrototypeOf(document.body).animate = () => ({ finished: Promise.resolve(), cancel() {} });      // 案上的风另有一支测（smoke-newui-feng.js）
  globalThis.location = new URL('file:///game/index.html?ui=new');
  document.fonts.load = async () => [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-title-'));
  try {
    const load = copyModules(dir, ['ui/screens/title.js']);
    const { createTitle } = await load('ui/screens/title.js');
    const root = document.createElement('div');
    document.body.append(root);

    const log = [];
    let slots = [], desktop = [], fail = null, broke = null, told = null, opening = null;
    const vista = { opened: false, open() { if (!this.opened) log.push('借图'); this.opened = true; }, close() { log.push('还图'); this.opened = false; }, lift() { log.push('出山'); } };
    const stage = { show: (n) => log.push('台上 ' + n), freeze() { this.still = true; }, thaw() { this.still = false; } };
    const game = {
      config: { canQuit: () => true, quit: () => log.push('掩卷'), aiConfig: () => ({ configured: true }) }, on: () => () => {}, once: (name, fn) => { told = fn; return () => { told = null; }; }, perspective: () => null,
      saves: { list: async () => ({ slots, desktop, pre: null }) }, volume: () => null, fitFor: () => null,
      scenarios: () => [
        { id: 'a', name: '甲朝·初年——新君嗣位', era: '甲朝·初年秋', role: '甲朝之君·某', background: '', official: true },
        { id: 'b', name: '乙朝·末年——诸侯并起', era: '乙朝末年', role: '乙朝之君·某', background: '', official: true }],
      newGame: async (id, o) => { log.push('开局 ' + id + ' ' + o.gameMode); if (fail) throw new Error(fail); return opening ? new Promise((r) => told({ ...opening, begin: () => r({}), leave: () => r(false) })) : {}; }
    };
    const title = createTitle({ root, stage, map: {}, vista, study: { setShot: (n) => log.push('机位 ' + n) }, game, onEnter: async ({ ready, near, lift }) => {
      title.hide();
      log.push(`落座 ${vista.opened} ${stage.still} ${shelf.has('on')} ${long.has('on')}`);
      await ready();
      near({ z: 2, x: -300, y: -200, a: 0.5 });       // 俯身俯到一半
      if (broke) throw new Error(broke);
      lift();
    } });
    const el = root.children.find((x) => x.has('scr-title')), shelf = root.find((x) => x.has('jz')), nav = (cls) => el.children.find((x) => x.has(cls));
    const long = root.children.find((x) => x.has('cj')), gun = long.find((x) => x.has('cj-gun'));
    const words = (n) => n.textContent, entry = (t) => [...nav('tt-mu').children, ...nav('tt-yu').children].find((b) => words(b).includes(t));
    const rolls = () => shelf.find((x) => x.has('jz-an')).children.map((x) => x.find((y) => y.has('jz-gun'))), ru = () => shelf.find((x) => x.has('aj-zi')), enter = () => ru().click();
    const scroll = () => document.body.children.filter((x) => x.has('q-juan-veil')).pop();

    // ———— 亮相 ————
    await title.show();
    check(log.join() === '借图,台上 map,出山' && el.has('on') && root.has('sky'), '借来舆图、台上换成山川，字才亮出来：' + log);
    check(long.has('on') && long.has('he'), '先是案上合拢的一卷');
    await wait(500);
    check(!long.has('he') && gun.tabIndex === -1, '接着展开来；卷目里已有「開卷」，键盘不必再停在卷身上');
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
    await wait(500);

    // ———— 開卷：长卷卷起来，露出案上诸卷 ————
    log.length = 0;
    entry('開卷').click();
    const [first] = rolls();
    entry('開卷').click();
    check(stage.still && long.has('he') && el.has('on') && shelf.has('on') && rolls().length === 2 && rolls()[0] === first, '山川歇了，卷身走起来，诸卷已经摆在底下，画还没收；手快多点一下也只摆一回');
    await wait(200);
    gun.click();
    await wait(1300);
    check(el.has('on') && !long.has('he'), '半路改主意，先前那一趟到了时辰也不算数');
    await wait(200);
    check(!stage.still && !shelf.has('on') && !rolls().length, '盖住了，山川醒着，诸卷撤下');

    entry('開卷').click();
    await wait(1500);
    check(!el.has('on') && gun.getAttribute('aria-label') === '回启幕' && gun.tabIndex === 0, '卷到头了，画才撤；收好的那一卷就是回启幕的钮');
    gun.click();
    await wait(100);
    check(!stage.still && !long.has('he') && el.has('on') && rolls().length === 2, '点它：山川先醒，画铺回来，诸卷盖住以前不动');
    entry('開卷').click();
    await wait(1500);
    check(!el.has('on') && shelf.has('on') && rolls().length === 2 && !log.length, '盖到一半又开卷：先前那一趟到了时辰，不许把诸卷撤了：' + log);

    document.documentElement.dataset.motion = 'less';    // 往后动静调少了走：一步到位
    gun.click();
    await wait(30);
    let arrive = null;
    gun.getAnimations = () => [{ finished: new Promise((r) => { arrive = r; }) }];
    entry('開卷').click();
    await wait(60);
    check(el.has('on'), '别处正忙，卷身起步晚了：时辰到了画也不撤');
    arrive();
    await wait(0);
    check(!el.has('on'), '卷身真走到头，画才撤');
    gun.getAnimations = () => [];
    gun.click();
    await wait(30);
    entry('開卷').click();
    await wait(30);
    check(long.has('he') && !el.has('on') && rolls()[0].getAttribute('aria-expanded') === 'true', '动静少的，一下就到，头一卷也展好了');
    rolls()[1].click();
    enter();
    await wait(1200);
    check(log.join() === '开局 b yanyi,还图,台上 study,机位 desk,落座 false true true true' && !root.has('sky'), '落座之前舆图已经还了、台上是书房，案面与诸卷严严实实盖在上头，舞台先歇着：' + log);
    const flat = () => !long.style.transform && !long.style.opacity;
    check(![el, shelf, long].some((x) => x.has('on')) && flat(), '俯身入了图，案面与诸卷撤下，下回拿出来还是平的');

    // ———— 离局 ————
    log.length = 0;
    let put = null;
    const back = title.show({ leaving: new Promise((r) => { put = r; }) });
    await wait(700);
    check(!log.length && long.has('on') && long.has('he') && !el.has('on'), '书案那边还没收完，案面先铺着，不去动舆图');
    put();
    await back;
    check(log.join() === '借图,台上 map,出山' && el.has('on') && root.has('sky') && !long.has('he'), '收完了再借一回，长卷展开：' + log);

    // ———— 开卷没成 ————
    log.length = 0;
    fail = '库里没有这一卷';
    entry('開卷').click();
    await wait(30);
    enter();
    await wait(1200);
    check(log.join() === '开局 a yanyi' && shelf.has('on') && long.has('he') && !el.has('on') && vista.opened && words(scroll()).includes('库里没有这一卷'), '没开成：山川没动过，卷还展在案上，缘故写明白：' + log);
    fail = null;
    const esc = () => document.body.send('keydown', { key: 'Escape' });
    esc();
    check(shelf.has('on'), 'Esc 先收那张告示，案上照旧');

    // ———— 俯身俯到半路出了岔子 ————
    log.length = 0;
    broke = '舆图没起来';
    enter();
    await wait(1200);
    check(vista.opened && stage.still && long.has('on') && flat() && shelf.has('on') && !shelf.inert && words(scroll()).includes('舆图没起来'), '退回案上：案面放平、诸卷还在，舆图又借了回来，缘故写明白：' + log);
    broke = null;
    esc();

    // ———— 看完开场白又合上 ————
    opening = { opening: '甲朝初年，新君嗣位，百废待兴。', player: { name: '某' } };
    log.length = 0;
    enter();
    await wait(900);
    check(shelf.dataset.step === 'open' && log.join() === '开局 a yanyi' && gun.inert, '开场白就在那一卷里展，山川没动；开卷的当口，回启幕的卷身也不应声：' + log);
    esc();
    await wait(200);
    check(shelf.dataset.step === 'pick' && log.join() === '开局 a yanyi' && [shelf, long].every((x) => x.has('on')) && !gun.inert, '又合上：还在案上，接着挑：' + log);
    enter();
    await wait(900);
    enter();
    await wait(1200);
    check(log.join().startsWith('开局 a yanyi,开局 a yanyi,还图') && !shelf.has('on'), '再入一回，看完落座，开成了：' + log);
    opening = { opening: '甲朝初年。', player: { get name() { throw new Error('这一段坏了'); } } };
    await title.show();
    await wait(30);
    entry('開卷').click();
    await wait(30);
    log.length = 0;
    enter();
    await wait(1200);
    check(log.join().startsWith('开局 a yanyi,还图') && !shelf.has('on'), '开场白摆不出来，不耽误入局：' + log);
    await title.show();
    await wait(30);
    entry('掩卷').click();
    check(log.pop() === '掩卷', '末了别的照样点得动');
    console.log(`[smoke-newui-title] PASS ${passed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
