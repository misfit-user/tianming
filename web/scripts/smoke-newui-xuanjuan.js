#!/usr/bin/env node
'use strict';
// 选卷（web/ui/screens/xuanjuan.js）：一个剧本一卷手卷。总有一卷展着，点别的、按左右键就换；舆图只给展着的那一卷画，画过不再画；
// 眼下的模型接不住这一卷，入卷之前先说。入了卷，开场白接在画后头展，看完落座，或是合上另挑一卷。界面用真的，内核与舆图给个记事的替身。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installBrush, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-xuanjuan] FAIL ' + msg);
  passed++;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  installFakeDom();
  installBrush();
  globalThis.location = new URL('file:///game/index.html?ui=new');
  document.fonts.load = async () => [];
  const El = Object.getPrototypeOf(document.body);
  El.constructor.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 700, width: 1500, height: 700 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-xuanjuan-'));
  try {
    const load = copyModules(dir, ['ui/screens/xuanjuan.js']);
    const { createXuanjuan } = await load('ui/screens/xuanjuan.js');
    const root = document.createElement('div');
    document.body.append(root);

    const log = [], box = (x) => [[x, 0], [x + 90, 0], [x + 90, 90], [x, 90]];
    const world = (own) => ({ own, heart: [100, 50], needs: null, hero: { name: own + '君', title: own + '皇帝', portrait: '' }, realms: [{ name: own, color: '#d6b25e', leader: own + '君', rank: 3, rings: [box(0)] }, { name: '邻邦', color: '#446688', leader: '（无主）', rank: 0, rings: [box(200)] }] });
    let books = [
      { id: 'a', name: '天启七年·九月——君王初立，权阉当国', era: '大明·天启七年秋', role: '大明皇帝·朱由检', background: '帝命"九千岁"辅政。\n\n关宁防线（宁远以西）无主。', official: true },
      { id: 'b', name: '绍宋', era: '大宋·建炎初', role: '', background: '', official: true },
      { id: 'c', name: '我的一卷·初稿', era: '大明·天启八年', role: '', background: '', official: false }];
    const vols = { a: world('明'), b: world('宋'), c: { own: '', heart: null, needs: null, hero: null, realms: [] } };
    let key = true, fit = null, broken = false, slow = 0;
    const ears = new Set();
    const game = {
      on: (name, fn) => { ears.add([name, fn]); }, emit: (name, x) => ears.forEach(([n, fn]) => { if (n === name) fn(x); }), perspective: () => null,
      scenarios: () => books, volume: (id) => vols[id], fitFor: (id) => (fit && fit.id === id ? fit : null), config: { aiConfig: () => ({ configured: key }) }
    };
    const map = {
      setWorld: async (o) => { log.push('铺 ' + o.regions.primary); if (slow) await wait(slow); if (broken) throw new Error('显卡没响应'); },
      renderView: async () => document.createElement('canvas')
    };
    let covered = null;
    const shelf = createXuanjuan({ root, map, game, onStart: (id, mode, rehearsal) => log.push(`开 ${id} ${mode} ${rehearsal}`), onBack: () => { log.push('回'); return new Promise((r) => { covered = r; }); } });
    const el = root.children.find((x) => x.has('jz')), words = (n) => n.textContent, all = (n, fn, out = []) => { for (const c of n.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };
    const juans = () => all(el, (x) => x.has('jz-juan')), rolls = () => all(el, (x) => x.has('jz-gun')), open = () => juans().filter((x) => x.has('kai')), inside = (cls) => open()[0].find((x) => x.has(cls));
    const press = (k) => document.body.send('keydown', { key: k });
    const tip = (n) => (typeof n._tiao === 'function' ? n._tiao() : n._tiao);

    // ———— 摆开 ————
    shelf.open();
    check(el.has('on') && juans().length === 3 && !open().length, '先摆出一排合着的卷');
    check(all(el, (x) => x.has('qian')).map((q) => q.children.map(words).join('／')).join() === '大明／天啓七年秋,大宋／建炎初,我的一卷／天啓八年', '题签：官方的写朝号、年号，自家的写卷名、年号，都是刻本的字：' + all(el, (x) => x.has('qian')).map((q) => q.children.map(words).join('／')));
    check(tip(rolls()[0]).title === books[0].name, '合着的卷，指着说全名');
    await wait(520);
    check(open().length === 1 && open()[0] === juans()[0] && rolls().map((r) => r.getAttribute('aria-expanded')).join() === 'true,false,false', '头一卷自己展开');
    check(words(inside('jz-yin').find((x) => x.tagName === 'H2')) === '天啓七年九月' && words(inside('jz-yin').find((x) => x.tagName === 'P')) === '君王初立權閹當國', '卷首题名：' + words(inside('jz-yin')));
    check(words(inside('q-xiang')).includes('大明皇帝') && words(inside('q-xiang')).endsWith('明君'), '所入之身：榜题照剧本写的名位');
    check(inside('jz-ba').children.map(words).join('|') === '帝命「九千岁」辅政。|关宁防线宁远以西无主。', '卷尾的跋：一段一段，直引号换成「」，括注写成小注：' + inside('jz-ba').children.map(words).join('|'));
    await wait(120);
    check(log.join() === '铺 明' && inside('jz-tu').has('hua') && inside('jz-tu').find((x) => x.tagName === 'CANVAS'), '展开的这一卷画上舆图：' + log);
    const land = all(inside('jz-tu'), (x) => x.tagName === 'PATH').map(tip);
    check(land.map((t) => t.title).join() === '明,邻邦' && land[0].text === '其主明君，国势天下第三' && land[1].text === '', '指着一国说一国：没写国势的不排名，「（无主）」不当人名：' + JSON.stringify(land));

    // ———— 换卷 ————
    log.length = 0;
    slow = 60;
    press('ArrowLeft');
    press('ArrowRight');
    await wait(120);
    check(!log.length && open()[0] === juans()[0], '路过的一卷不画：' + log);
    press('ArrowLeft');
    check(open()[0] === juans()[1] && !juans()[0].has('kai') && juans().map((x) => x.has('hou')).join() === 'false,false,true', '按左键展开左边那一卷，原先的合上，再左边的让开');
    await wait(90);                                     // 第二卷正画着，又换第三卷，再换回来
    press('ArrowLeft');
    rolls()[0].click();
    rolls()[1].click();
    await wait(260);
    check(log.join() === '铺 宋' && open()[0] === juans()[1], '画过的不再画：' + log);
    press('ArrowRight');
    press('ArrowRight');
    check(open()[0] === juans()[0], '到头了就停在那一卷');
    rolls()[2].click();
    await wait(90);
    check(inside('jz-tu').has('wu') && words(inside('jz-tu')) === '此卷没有舆图' && !inside('jz-ba') && !inside('q-xiang') && log.length === 1, '没有舆图、没有主角、没写背景的一卷，展开也是一卷：' + log);

    // ———— 摆不下的长卷：点卷身接着展 ————
    const mian = inside('jz-mian'), went = [];
    Object.assign(mian, { scrollWidth: 900, clientWidth: 600, scrollLeft: 0, scrollTo: ({ left }) => { went.push(left); mian.scrollLeft = left; mian.fire('scroll'); } });
    mian.fire('scroll');
    check(open()[0].has('chang') && !open()[0].has('dao') && /接着展/.test(tip(rolls()[2]).text), '后头还有，卷身上画着折角');
    rolls()[2].click();
    check(went.join() === '-300' && open()[0].has('dao') && open()[0] === juans()[2], '点它往后展到头');
    rolls()[2].click();
    check(went.join() === '-300,0' && !open()[0].has('dao'), '到头了再点，回到卷首');

    // ———— 模型接不接得住 ————
    const que = el.find((x) => x.has('jz-que'));
    check(words(que) === '' && !que._tiao(), '接得住就不啰唆');
    fit = { id: 'a', model: '小模型', lacks: [{ what: 'reads', has: 4, wants: 32 }, { what: 'writes', has: 2, wants: 8 }], models: ['甲', '乙'] };
    rolls()[0].click();
    check(words(que).includes('小模型 一次只读得进 4K、写得出 2K 词元，此卷要 32K、8K。') && que._tiao().text === '甲、乙', '不够的写明差在哪里，合用的有哪几样写在签条上：' + words(que));
    key = false;
    rolls()[1].click();
    check(words(que).startsWith('推演之器还没配'), '没配的先说没配');
    key = true;
    rolls()[2].click();
    check(words(que) === '', '换到要求不高的一卷，话就收了');

    // ———— 入卷 ————
    log.length = 0;
    const mode = (t) => all(el, (x) => x.getAttribute('role') === 'radio').find((x) => words(x) === t), ru = el.find((x) => x.has('aj-zi')), jian = el.find((x) => x.has('aj-ye'));
    mode('史实').click();
    ru.click();
    ru.click();
    rolls()[0].click();
    press('Escape');
    await wait(30);
    check(log.join() === '开 c strict_hist false' && open()[0] === juans()[2] && shelf.opened, '入的是展着的那一卷，照圈着的推演之法；一卷只开一回，开的当口别的都不动：' + log);
    shelf.resume();
    document.activeElement = null;
    press('Enter');
    await wait(30);
    check(log.length === 2 && log[1] === log[0], '没开成，卷还展着，能再入');
    shelf.resume();

    // ———— 开场白接在画后头 ————
    log.length = 0;
    rolls()[1].click();
    await wait(200);
    const scene = (o) => ({ opening: '建炎元年八月初，秋风起。黄河以北尽失。', perspective: { tier: 'official', posts: [{ name: '枢密使' }] }, player: { clean: '韩某', title: '枢密使', portrait: '', bio: '' }, eyes: [{ ti: '南幸扬州·还都东京之争' }], begin: () => log.push('落座'), leave: () => log.push('不开了'), ...o });
    ru.click();
    game.emit('kernel:loading', { text: '读取官方剧本...', pct: 5 });
    check(words(jian).includes('检阅卷宗'), '读着卷，笺上写着办到哪一步：' + words(jian));
    await wait(30);
    await shelf.read(scene());
    check(open()[0].has('bai') && words(inside('kc')).includes('秋风起') && words(ru) === '視事' && words(jian).includes('以韩某之身入局'), '画后头接着展出开场白，笺上的大字照所入之身换：' + words(ru) + words(jian));
    rolls()[0].click();
    check(open()[0] === juans()[1], '看着开场白，别的卷点不动');
    press('Escape');
    await wait(30);
    check(log.join() === '开 b strict_hist false,不开了' && !open()[0].has('bai') && shelf.opened && words(ru) === '入卷' && mode('史实').getAttribute('aria-checked') === 'true', '合上：回到画上，这一局作废，笺上照旧是入卷，推演之法还圈着原先那个：' + log);
    rolls()[0].click();
    rolls()[1].click();
    check(open()[0] === juans()[1], '又能换卷了');

    log.length = 0;
    ru.click();
    await wait(30);
    await shelf.read(scene());
    await wait(30);
    check(all(open()[0], (x) => x.has('kc')).length === 1, '再入一回，开场白不会接着两段');
    all(open()[0], (x) => x.has('jz-you'))[0].click();
    check(log.pop() === '不开了', '点右头收着的画，也是合上');
    ru.click();
    await wait(30);
    await shelf.read(scene(), false);
    press('Escape');
    check(el.dataset.step === 'open' && !all(open()[0], (x) => x.has('jz-you') && x.tagName === 'BUTTON').length, '只许开一回的那种，看了开场白就不能合上');
    log.length = 0;
    ru.click();
    check(!open()[0].has('bai') && !log.length, '落座：先走回画上');
    await wait(30);
    check(log.join() === '落座', '画面换过了，才把主线程交给内核');
    game.emit('kernel:loading', { text: '初始化地方区划...', pct: 20 });
    game.emit('kernel:loading', { text: '[NPC] cache', pct: 30 });
    check(words(jian).endsWith('勘定州县'), '内核的开发口吻不上笺：' + words(jian));
    let leaked = 0;
    window.addEventListener('keydown', () => { leaked++; });
    for (const k of ['Escape', ' ', '1']) press(k);
    check(log.join() === '落座' && shelf.opened && !leaked, '落着座，按键不管用，也漏不到底下已经摆开的书案去');
    await shelf.sit();
    const pic = await shelf.done();
    check(el.inert && pic.box.width === 1500 && pic.shot.target.length === 2 && pic.shot.dist > 0, '都停当了：画在屏上占着哪里、照哪一镜渲的，交给入图那边');
    rolls()[0].click();
    shelf.resume();
    check(!el.inert, '没开成，案上诸物又应声了');
    log.length = 0;
    press('Escape');
    press('Escape');
    await wait(30);
    check(log.join() === '回' && !shelf.opened && el.has('on') && juans().length === 3, 'Esc 回启幕，只回一次；启幕那一长卷盖过来以前，案上照旧：' + log);
    covered();
    await wait(0);
    check(!el.has('on') && !juans().length, '盖住了才撤，卷与画都放掉');

    shelf.open('', 60);
    rolls()[1].click();
    await wait(100);
    check(open().length === 1 && open()[0] === juans()[1], '头一卷还没自己展开就点了别的，依点的那一卷');
    shelf.close();
    await wait(0);
    check(!el.has('on') && !juans().length, '落了座，案面已经淡去，当下就撤');

    // ———— 画不成、没有卷 ————
    broken = true;
    shelf.open('b');
    await wait(620);
    check(open()[0] === juans()[1] && inside('jz-tu').has('wu') && words(inside('jz-tu')) === '舆图没能画出来', '点名要的那一卷先展开；舆图画不成，写明白，卷照样能入：' + words(inside('jz-tu')));
    ru.click();
    await wait(120);
    check(log.pop() === '开 b strict_hist false' && await shelf.done() === null, '照样入得；没有画，也就没有那一镜可交');
    shelf.resume();
    broken = false;
    rolls()[2].click();
    rolls()[1].click();
    await wait(200);
    check(inside('jz-tu').has('hua') && !inside('jz-tu').has('wu'), '合上再展开，重画一回');
    broken = true;
    El.constructor.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 500, width: 1100, height: 500 });
    rolls()[2].click();
    rolls()[1].click();
    await wait(200);
    check(inside('jz-tu').has('wu') && await shelf.done() === null, '窗口变了重画，这回没画成：旧的那一镜不作数');
    broken = false;
    shelf.close();
    books = [];
    shelf.open('', 0);
    await wait(30);
    check(el.has('wu') && words(el.find((x) => x.has('jz-none'))).startsWith('案上还没有卷'), '一卷没有，说清怎么办');
    shelf.close();
    console.log(`[smoke-newui-xuanjuan] PASS ${passed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
