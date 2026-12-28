#!/usr/bin/env node
// 新界面舆图上的纸（web/ui/screens/mapslips.js：浮签、图说、右键单、点选条），一国的数取自真的 ui/adapter/realm.js：
// 右键松手、拖着挪图不算点；图说跟着所指的那一点走、贴边、走远了收起；时日走着只重写变了的字；所掌之外只写大略；非本方的地不给办事；没有军的国不拿实力充兵额。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-mapslips] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  Object.assign(globalThis, {
    P: { conf: {} }, TM: {}, findCharByName: (n) => (n === '赫连丁' ? { name: n } : null),
    GM: {
      facs: [{ id: 'f1', name: '大梁', isPlayer: true, type: '王朝', leader: '梁主', strength: 70, population: { registered: 5000000, actual: 8000000 } },
        { id: 'f2', name: '北朔', type: '汗国', leader: '赫连丁（汗）', strength: 82, attitude: '敌对', population: 900000 },
        { id: 'f3', name: '南溟诸岛', type: '部落', leader: '岛主某', strength: 26, attitude: '观望', population: 50 }],
      _facIndex: { 大梁: { metrics: { armyCount: 3, totalSoldiers: 90000 } }, 北朔: { metrics: { armyCount: 0 } }, 南溟诸岛: { metrics: {} } }
    }
  });
  globalThis.GM.facs[1].militaryStrength = 60000;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-slips-'));
  try {
    const load = copyModules(dir, ['ui/screens/mapslips.js', 'ui/adapter/realm.js']);
    const { createMapSlips, lanOf, onTap } = await load('ui/screens/mapslips.js');
    const realm = await load('ui/adapter/realm.js');
    const { num, setNumeralStyle } = await load('ui/core/numerals.js');

    // ---------- 点一下 ----------
    const canvas = document.createElement('canvas'), taps = [];
    onTap(canvas, (ev) => taps.push([ev.clientX, ev.clientY]));
    const press = (button, from, to = from) => { canvas.fire('pointerdown', { button, clientX: from[0], clientY: from[1] }); canvas.fire('pointerup', { button, clientX: to[0], clientY: to[1] }); };
    press(0, [100, 100]); press(0, [200, 80], [203, 82]);
    check(taps.length === 2, '主键点下、原处松开：算点了一下');
    press(2, [300, 100]); press(0, [100, 100], [160, 130]);
    check(taps.length === 2, '右键松手、拖着挪图：都不算点');

    // ---------- 一栏 ----------
    const line = (c) => [c.v, c.note, !!c.warn, !!c.nil].join('|');
    check(line(lanOf({ k: '户口', v: 2331234 })) === '二百三十三万||false|false' && line(lanOf({ k: '驻军', v: 0 })) === '无||false|true', '人丁只写三位有效；没有的写「无」');
    check(line(lanOf({ k: '民心', v: 30, sub: '危', warn: true })) === '危|三十|true|false' && line(lanOf({ k: '吏治', v: 96, sub: '蠹', warn: true })) === '蠹|浊九十六|true|false', '民心、吏治写等第带数；吏治那个数写明是浊度');
    check(line(lanOf({ k: '实征', v: 41000, reported: true })) === '四万一千|据奏|false|false', '据奏报来的写明据奏');
    const far = lanOf({ k: '户口', v: 2331234 }, true);
    check(far.v.startsWith('约') && !far.v.includes('三十三') && far.note === '大略' && lanOf({ k: '吏治', v: 96, sub: '蠹' }, true).note === '大略', '所掌之外只写大略：不露细数');

    // ---------- 一幅假舆图、一册假方志 ----------
    const view = { w: 1600, h: 900, pan: [0, 0], behind: false };
    let frame = null;
    const map = { get size() { return { w: view.w, h: view.h }; }, worldToScreen: (x, y) => [x + view.pan[0], y + view.pan[1], view.behind], realmColorOf: (f) => ({ f1: '#c9a14a', f2: '#6b7fa8' })[f] || null, onFrame: (fn) => { frame = fn; } };
    const REGIONS = [{ id: 'r0', name: '甲城', circuit: '东道', faction: 'f1', center: [800, 400] }, { id: 'r1', name: '朔方', circuit: '北朔（右帐）', faction: 'f2', center: [900, 300] }, { id: 'r2', name: '东道', circuit: '东道', faction: '', center: [700, 500] }];
    const band = (v) => [{ k: '户口', v }, { k: '实征', v: 163000 }, { k: '驻军', v: 0 }, { k: '民心', v: 39, sub: '忧', warn: true }, { k: '吏治', v: 56, sub: '中' }];
    const did = [], toasts = [], went = [], asked = [];
    let folk = 1234567, ready = true, build = null, who = { sovereign: true, ro: '', acts: {}, own: () => false }, lens = null, knows = 'full', shut = 0;
    const fangzhi = {
      region: (id) => ({ head: { terrain: '平原', status: id === 'r0' ? [{ name: '大旱', tone: 'bad', left: 3, unit: '回合' }] : [], governor: { office: '甲城知府', name: '张甲', isChar: true }, superior: { role: '东道巡抚', who: '出缺', isChar: false } }, band: band(folk), acts: id === 'r0' ? ['安民', '巡按', '调粮', '拟诏'] : [] }),
      circuit: () => (ready ? { key: 'c1', band: band(folk * 3), official: { role: '东道巡抚', who: '李乙', isChar: true }, capital: { id: 'r0', name: '甲城' }, acts: ['蠲免'] } : null),
      circuitsReady: () => ready, ensureCircuits: () => { asked.push(1); return new Promise((k) => { build = k; }); },
      folkCount: (id) => (id === 'r0' ? 3 : 0), act: (id, k) => { did.push(`${id}·${k}`); return true; }, circuitAct: (key, k) => { did.push(`${key}·${k}`); return true; }
    };
    const go = (k) => (...a) => went.push([k, ...a.map((x) => (x && x.name) || x)].join('·'));
    const s = createMapSlips({
      map, game: { fangzhi, realm }, regionAt: (i) => REGIONS[i], realmName: (f) => ({ f1: '大梁', f2: '北朔', f3: '南溟诸岛' })[f] || '', isSeat: (n) => n === '甲城', lensOf: () => lens, knows: () => knows, opens: () => false, role: () => who,
      channel: (k) => ({ ling: '下令', xing: '出行' })[k], open: Object.fromEntries(['region', 'people', 'circuit', 'realm', 'person', 'near'].map((k) => [k, go(k)])), toast: (t) => toasts.push(t), onShut: () => shut++
    });
    const [card, tip, bar] = s.els;
    document.body.append(...s.els);
    card.getBoundingClientRect = () => ({ width: 300, height: 240 });
    tip.getBoundingClientRect = () => ({ width: 60, height: 160 });
    const at = (i, tier = 'pref', x = REGIONS[i].center[0], y = REGIONS[i].center[1]) => ({ index: i, ...REGIONS[i], tier, spot: [x, y], group: tier === 'pref' ? { tier, regions: [i], name: REGIONS[i].name, faction: REGIONS[i].faction } : { tier, regions: [0, 2], circuits: 2, name: tier === 'realm' ? '大梁' : '东道', faction: REGIONS[i].faction } });
    const where = (el) => /translate\((-?\d+)px, (-?\d+)px\)/.exec(el.style.transform).slice(1).map(Number);
    const all = (cls, from) => { const out = []; (function walk(el) { for (const c of el.children) { if (c.has(cls)) out.push(c); walk(c); } })(from); return out; };
    const cols = () => all('ts-lan', card).map((p) => p.textContent);
    const link = (label) => { let hit = null; (function walk(el) { for (const c of el.children) { if ((c.tagName === 'BUTTON' || c.tagName === 'A') && c.textContent === label) hit = c; walk(c); } })(card); return hit; };

    // ---------- 浮签 ----------
    s.moveTip(800, 400);
    s.showTip(at(0));
    check(s.tipShown && tip.textContent === '甲城东道大梁此地三人' && where(tip).join() === '724,418', `浮签：地名、隶属、几人，挂在指针左下（得「${tip.textContent}」）`);
    s.moveTip(40, 860);
    check(where(tip).join() === '62,732', '左边放不下换到右边，底下放不下往上收');
    s.showTip(at(1));
    check(tip.textContent === '朔方北朔（右帐）', '省道名里已带着国名的，不再写一遍国名');
    s.showTip(at(2));
    check(tip.textContent === '东道无主之地', '与地名同名的省道不重写；没有归属的写无主之地');
    s.showTip(at(0, 'circuit'));
    check(tip.textContent === '东道大梁首府甲城二府州', '省道写首府、几府州');
    s.showWay(at(1), { ok: true, path: [1, 2, 3], km: 420, days: 9, turns: 1 });
    check(['往朔方', '经二程', '四百二十公里', '约九日'].every((t) => tip.textContent.includes(t)), '择去处时写往哪儿、几程、几日');
    s.showWay(at(1), { ok: false, reason: '无陆路可通' });
    check(tip.textContent === '往朔方无陆路可通', '走不到的写缘由');

    // ---------- 图说：写什么 ----------
    s.showCard(at(0), 800, 400);
    check(s.cardShown && !s.tipShown && cols().join() === '戶口一百二十三萬,實徵十六萬三千,駐軍無,民心憂三十九,吏治中濁五十六', `五栏读数（得「${cols().join()}」）`);
    check(['甲城', '东道', '大梁', '平原', '大旱余三回合', '甲城知府张甲', '东道巡抚出缺'].every((t) => card.textContent.includes(t)), '题名、隶属、地形、灾事、谁在治理');
    link('安民').click();
    check(did.join() === 'r0·安民' && toasts.join() === '甲城·安民，已拟入议事清册' && !s.cardShown, '本方的地就地办事：真办了、说一声、收起');
    for (const [label, to] of [['张甲', 'person·张甲'], ['此地三人', 'people·r0'], ['方志', 'region·r0'], ['通志', 'circuit·r0']]) {
      s.showCard(at(0), 800, 400);
      link(label).click();
      check(went.pop() === to, `点「${label}」翻到该翻的那一处`);
    }
    s.showCard(at(1), 900, 300);
    check(!link('安民') && link('方志'), '别国的地只能看，不给办事');
    who = { ...who, ro: '观中只读' };
    s.showCard(at(0), 800, 400);
    check(!link('安民'), '借别人的眼看时不给办事');
    who = { ...who, ro: '' };
    knows = 'rough';
    s.showCard(at(0), 800, 400);
    check(cols()[0].startsWith('戶口約') && !card.textContent.includes('二十三') && !card.textContent.includes('三十九'), '所掌之外：图说也只写大略');
    knows = 'full';
    lens = { label: '民情', mark: '忧', score: 39, color: '#a3281b' };
    s.showCard(at(0), 800, 400);
    check(cols()[0] === '民情憂三十九' && !cols().some((t) => t.startsWith('民心')) && cols().length === 5, '看法与民心一栏说的是同一个数：只写一栏');
    lens = { label: '财赋', mark: '中', score: 39, color: '#a3281b' };
    s.showCard(at(0), 800, 400);
    check(cols().length === 6 && cols().some((t) => t.startsWith('民心')), '看法说的是别的：各写各的');
    lens = null;

    // ---------- 图说：跟着那一点走 ----------
    s.showCard(at(0, 'pref', 820, 410), 820, 410);
    const [x0, y0] = where(card);
    check(x0 === 820 - 16 - 300 && y0 === 428, '展在指针左下，右缘挨着那一处');
    view.pan = [35, -20];
    frame();
    check(where(card).join() === [x0 + 35, y0 - 20].join(), '镜头挪多少，图说跟着挪多少');
    view.pan = [-600, 0];
    frame();
    check(where(card)[0] === 12 && s.cardShown, '挪到画面边上就贴着边');
    view.pan = [-990, 0];
    frame();
    check(!s.cardShown && shut === 1, '那一点走远了，图说收起并知会一声');
    view.pan = [0, 0];
    s.showCard(at(0), 100, 400);
    check(where(card)[0] >= 100 + 16, '左边放不下，展在右边');
    view.behind = true;
    frame();
    check(!s.cardShown, '那一点转到镜头背后：收起');
    view.behind = false;

    // ---------- 图说：时日走着 ----------
    s.showCard(at(0), 800, 400);
    const button = link('安民'), page = all('ts-ye', card)[0];
    s.again();
    check(link('安民') === button && all('ts-ye', card)[0] === page, '数没变：一个字也不重写，正要点的钮还在');
    folk = 1300000;
    s.again();
    check(cols()[0] === '戶口一百三十萬' && s.cardShown, '数变了：原处重写');
    s.hideCard();
    s.again();
    check(!s.cardShown, '收起了的不会自己再出来');

    // ---------- 省道 ----------
    s.showCard(at(0, 'circuit'), 800, 400);
    check(cols()[0] === '戶口三百九十萬' && ['李乙', '治所甲城', '二府州'].every((t) => card.textContent.includes(t)) && link('蠲免'), '省道写全道的数、主官、治所');
    link('甲城').click();
    check(went.pop() === 'region·r0', '点治所翻那一处的方志');
    ready = false;
    s.showCard(at(0, 'circuit'), 800, 400);
    check(asked.length === 1 && cols().length === 0 && card.textContent.includes('东道'), '省道分组还没建好：先写得出的，去建一回');
    ready = true;
    build(true);
    await new Promise((k) => setTimeout(k, 0));
    check(cols().length === 5, '建好了补上读数');
    ready = false;
    s.showCard(at(0, 'circuit'), 800, 400);
    build(false);
    await new Promise((k) => setTimeout(k, 0));
    check(asked.length === 2 && s.cardShown, '建不成的不来回催');
    ready = true;

    // ---------- 一国 ----------
    const land = (i, id) => { const r = at(i, 'realm'); r.group.faction = r.faction = id; r.group.name = { f1: '大梁', f2: '北朔', f3: '南溟诸岛' }[id]; return r; };
    s.showCard(land(0, 'f1'), 800, 400);
    check(cols().join() === '疆域二府州二道,總兵九萬,戶口八百萬,實力七十天下第二', `本国：不写亲疏（得「${cols().join()}」）`);
    s.showCard(land(1, 'f2'), 800, 400);
    check(cols().join() === '疆域二府州二道,總兵六萬,戶口九十萬,實力八十二天下第一,態度敵對' && all('warn', card).length === 1 && link('赫连丁'), '敌国：兵额取剧本写的，态度标朱，首领点得开');
    s.showCard(land(1, 'f3'), 800, 400);
    check(!card.textContent.includes('總兵') && !card.textContent.includes('戶口') && !link('岛主某') && card.textContent.includes('岛主某'), '没写兵额、户口的不拿实力和垫的数充；册里没有的人点不开');
    for (const f of realm.factions()) {
      const says = realm.faction(f.key).stats.find(([k]) => k === '总兵');
      check((says ? 1 : 0) === (f.soldiers ? 1 : 0) && realm.brief(f.key).soldiers === f.soldiers, `${f.name}：名录、势力窗、图说的总兵是一回事`);
    }
    globalThis.GM.factionRelationsMap = {};
    globalThis._tmIsPlayerFaction = (f) => f.id === 'f1';
    globalThis.TM.Factions = { relationTo: (f) => ({ f2: -95 })[f.id] ?? 5, observer: () => null, hostileTo: (f) => f.id === 'f2' };
    s.showCard(land(1, 'f2'), 800, 400);
    check(cols().pop() === '親疏負九十五', '开了局：写亲疏分');
    setNumeralStyle('arabic');
    s.showCard(land(1, 'f2'), 800, 400);
    check(cols().pop() === '親疏−95' && all('ts-d', card).some((e) => e.textContent === '−95'), '阿拉伯记数：数字横着写成一截');
    setNumeralStyle('cn');
    link('推近').click();
    check(went.pop().startsWith('near·朔方·'), '推近到所点的那一处');

    // ---------- 右键单 ----------
    const items = () => { const m = document.body.children.filter((c) => c.has('q-kewei')).pop(); return all('off', m).map((b) => b.textContent).join() + '/' + m.textContent; };
    s.menu(at(0), 800, 400);
    check(items().startsWith('/') && items().includes('下令安民巡按调粮拟诏') && items().includes('东道 · 大梁'), '右键本方：四件都能办');
    s.menu(at(1), 900, 300);
    check(items().startsWith('安民非本方州县,'), '右键别国：灰着，写明缘由');
    who = { sovereign: false, ro: '', off: '尚未接上', acts: { own: [['劝农', '劝课农桑']], tour: ['巡行', '到此一巡'] }, own: (id) => id === 'r0' };
    s.menu(at(0), 800, 400);
    check(items().includes('劝农') && items().includes('巡行'), '一方之官：自己辖下列本分的事');
    s.menu(at(1), 900, 300);
    check(!items().includes('劝农') && items().includes('展方志'), '辖外的地只能看');

    // ---------- 点选条 ----------
    s.pick({ head: '为「前军」择去处', note: '点一块地', acts: [{ label: '作罢', run: () => did.push('作罢') }] }, [600, 1400]);
    bar.children[2].click();
    check(!bar.has('hide') && bar.style.left === '1000px' && did.pop() === '作罢', '点选条摆在两边的窗之间正中，作罢点得动');
    s.pick(null);
    check(bar.has('hide'), '择完收起');
    check(num(0) === '零', '记数还原');
    console.log(`[smoke-newui-mapslips] PASS assertions=${passed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
