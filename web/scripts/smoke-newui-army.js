#!/usr/bin/env node
// 新界面的军籍册（web/ui/screens/army.js、yingzhen.js 连同取数的 ui/adapter/army.js），底下装真的编伍、战力、军饷、国库、军令交接与易将：
// 册上说临阵可当几人、最欠哪样补足添几成、补饷付多少回多少、换将之后如何，引擎真走一遍就是那样；看一眼不改军上一字；不该办的说明缘由。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-army] FAIL ' + msg);
  passed++;
}
const WEB = path.resolve(__dirname, '..');
const clone = (v) => JSON.parse(JSON.stringify(v));

(async () => {
  installFakeDom();
  const say = console.log;
  console.log = () => {};
  const sent = [];
  let picked = '';
  Object.assign(globalThis, {
    GM: {}, P: { conf: {}, time: { daysPerTurn: 30 } }, TM: { RevoltBand: { bandArmy: () => null } }, Option: function Option(_t, v) { const o = document.createElement('option'); o.value = v; picked = v; return o; },
    _getDaysPerTurn: () => 30, getTimeRatio: () => 1 / 12, toast: (t) => sent.push(t), addEB() {}, _dbg() {},
    findCharByName: (n) => GM.chars.find((c) => c.name === n) || null,
    SettlementPipeline: { register() {} }, EndTurnHooks: { register() {} }, GameHooks: { on() {}, register() {} },
    TMMapLocations: { read: (a) => (a.name.includes('总览') ? { status: 'dispersed' } : a.location ? { regionId: a.location, precision: 'exact' } : null), placeRegionIds: () => [] }
  });
  document.getElementById = (id) => (id === 'ts_appoint_sel' ? { value: picked } : null);   // 内核从这个下拉里取人名
  const marched = [];
  for (const f of ['tm-engine-constants.js', 'tm-faction-membership.js', 'tm-field-pipelines.js', 'tm-fiscal-statements.js', 'tm-public-treasury.js', 'tm-fiscal-engine.js', 'tm-fiscal-army-pay.js', 'tm-fiscal-local-expense.js',
    'tm-military-arrears.js', 'tm-military.js', 'tm-army-units.js', 'tm-battle-contract.js', 'tm-command-authority.js', 'tm-three-systems-ui.js', 'tm-reported-view.js']) vm.runInThisContext(fs.readFileSync(path.join(WEB, f), 'utf8'), { filename: f });
  globalThis.MarchSystem = { _getConfig: () => ({ enabled: true }), orderMarch: (id, to) => { marched.push([id, to]); return { ok: true, order: { totalTurns: 2 } }; } };

  const pay = { monthlyMoneyPayPerSoldier: 1, monthlyGrainPayPerSoldier: 0.5, monthlyClothPayPerSoldier: 0 };
  const store = (n) => ({ stock: n, available: n, deficit: 0 });
  const fresh = () => {
    globalThis.GM = {
      sid: 'x', turn: 2, playerInfo: { factionName: '大梁' }, facs: [{ id: 'f1', name: '大梁', isPlayer: true }, { id: 'f2', name: '北朔' }],
      guoku: { balance: 900000, money: 900000, grain: 900000, cloth: 900, ledgers: { money: store(900000), grain: store(900000), cloth: store(900) } },
      adminHierarchy: { player: { divisions: [{ name: '甲省', children: [{ name: '甲城' }, { name: '乙城' }, { name: '丙关' }] }] } },
      chars: [{ name: '梁主', isPlayer: true, faction: '大梁', military: 99 }, { name: '张甲', faction: '大梁', military: 80, intelligence: 60, officialTitle: '甲镇总兵' }, { name: '李乙', faction: '大梁', military: 70, intelligence: 90, location: '乙城' },
        { name: '王丙', faction: '大梁', military: 75, alive: false }, { name: '周戊', faction: '大梁', military: 95, intelligence: 40 }, { name: '赫连丁', faction: '北朔', military: 99 }],
      minxin: { revolts: [{ id: 'r1', status: 'ongoing', leaderName: '陈胜', province: '甲省', region: '丙关', followers: 9000, cause: '连岁大旱' }, { id: 'r0', status: 'pacified', leaderName: '已平' }] },
      armies: [
        { id: 'a1', name: '甲镇·前军', armyType: '边军', commander: '张甲', soldiers: 20000, morale: 60, training: 45, loyalty: 70, supply: 80, mutinyRisk: 30, location: '甲城', payArrearsMonths: 2, funding: { account: '边饷', localShare: 0 }, ...pay,
          composition: [{ type: '精锐骑兵', count: 4000 }, { type: '长枪步兵', count: 9000 }, { type: '炮兵', count: 1000 }, { type: '辅兵·民夫', count: 6000 }] },
        { id: 'a2', name: '乙营', armyType: '禁军', soldiers: 3000, morale: 30, training: 80, supply: 70, location: '乙城', commanderTitle: '乙营都督(空缺)', funding: { localShare: 0 }, ...pay, composition: [{ type: '弓兵', count: 3000 }] },
        { id: 'a3', name: '诸卫屯军·总览', armyType: '屯军', commander: '(各卫指挥)', soldiers: 50000, morale: 50, training: 20, payArrearsMonths: 1, funding: { selfSupplied: true }, ...pay },
        { id: 'a4', name: '左营水师', armyType: '水师', commander: '王丙', soldiers: 1200, morale: 70, training: 60, location: '丙关', funding: { localShare: 0 }, ...pay },
        { id: 'a5', name: '河东牙军', armyType: '边军', commander: '李乙', commanderTitle: '河东节度使兼观察处置', soldiers: 8000, morale: 70, training: 70, location: '甲城', funding: { localShare: 0 }, ...pay, commandChain: { mode: 'receipt', custodians: [{ name: '李乙' }] } },
        { id: 'e1', name: '北朔铁骑', faction: '北朔', soldiers: 30000 }
      ]
    };
    for (const a of GM.armies) a.faction ||= '大梁';
    GM.engineConstants = TM.EngineConstants.getTemplate('generic');
    MilitarySystems.initializeArmyArrears({ game: GM });
  };
  fresh();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ar-'));
  try {
    const load = copyModules(dir, ['ui/screens/army.js', 'ui/adapter/army.js']);
    const A = await load('ui/adapter/army.js');
    const { createArmy } = await load('ui/screens/army.js');
    const { campOf, orderOf } = await load('ui/screens/yingzhen.js');
    const { num, cheng, roundSig } = await load('ui/core/numerals.js');
    const { openScrolls } = await load('ui/kit/components/juan.js');
    const { bus } = await load('ui/core/bus.js');
    const toasts = [], flown = [], seen = [];
    bus.on('kernel:toast', (t) => toasts.push(t.text));
    let who = { sovereign: true, ro: '', acts: {} }, only = null, onMap = false;
    const CIRCUIT = { 甲城: { key: 'c1', label: '甲布政使司（旧称）' }, 乙城: { key: 'c2', label: '乙府' }, 丙关: { key: 'c1', label: '甲布政使司（旧称）' } };
    const root = document.createElement('div');
    document.body.append(root);
    const book = createArmy({ root, game: { army: A, fangzhi: { circuitsReady: () => true, circuitsOf: (ids) => new Map(ids.map((id) => [id, CIRCUIT[id]])) }, on: (t, fn) => bus.on(t, fn) },
      onCourt: (t) => seen.push(t), onFiscal: () => seen.push('度支'), onPerson: (n) => seen.push(n), scope: () => only, role: () => who, locate: (at) => flown.push(at), pickOnMap: () => onMap });
    const all = (cls, from = root) => { const out = []; (function walk(el) { for (const c of el.children) { if (c.has(cls)) out.push(c); walk(c); } })(from); return out; };
    const one = (cls, from) => all(cls, from)[0] || { textContent: '', children: [], style: {} };
    const text = (cls, from) => all(cls, from).map((x) => x.textContent);
    const names = () => all('ar-jun').map((r) => r.children[1].textContent);
    const row = (name) => all('ar-jun').find((r) => r.children[1].textContent === name);
    const button = (label, from = root) => { let hit = null; (function walk(el) { for (const c of el.children) { if (c.tagName === 'BUTTON' && c.textContent === label) hit = c; walk(c); } })(from); return hit; };
    const act = (label) => button(label, one('ce-foot'));
    const scroll = () => all('q-juan', document.body).pop();
    const section = (title) => one('ar-right').children.find((s) => s.children[0] && s.children[0].textContent.startsWith(title));
    const army = (id) => GM.armies.find((a) => a.id === id);
    const bare = (l) => JSON.stringify(l.map(({ units, _unitsSig, _unitsStale, ...a }) => a));   // 内核自存的编伍缓存不算改动

    // ---------- 名册 ----------
    const before = bare(GM.armies);
    book.show();
    check(names().join('|') === '甲镇·前军|河东牙军|乙营|诸卫屯军·总览|左营水师' && all('ar-dui').map((d) => d.children[0].textContent).join() === '边军,禁军,屯军,水师', '只列本朝之军，照兵种分队');
    check(one('ar-sum').textContent === `在册五支，兵${num(roundSig(82200, 3))}。告急一欠饷二`, '合计与告急、欠饷几支');
    check(row('乙营').has('on') && one('ar-tou').textContent.includes('乙营'), '翻开先看告急的一支');
    button('欠饷二').click();
    check(names().join('|') === '甲镇·前军|诸卫屯军·总览', '点「欠饷」只看欠饷的');
    button('欠饷二').click();
    check(names().length === 5, '再点一下全都列出');
    button('道里').click();
    check(all('ar-dui').map((d) => `${d.children[0].textContent}${d.children[1].children.length}`).join() === '甲布政使司3,乙府1,散驻1', '照道里：驻地在哪一路归哪一路，散驻的在末尾');
    button('多寡').click();
    check(names()[0] === '诸卫屯军·总览' && names()[4] === '左营水师', '照多寡：多的在前');
    const search = one('ce-search');
    const seek = (t) => { search.value = t; search.fire('input'); return names().join('|'); };
    check(seek('張甲') === '甲镇·前军' && seek('禁军') === '乙营' && seek('乙城') === '乙营' && seek('无此军') === '' && one('ar-mu').textContent === '没有合此的', '检军名、主将、驻地、兵种，不论繁简');
    book.show('a2');
    check(names().length === 5 && search.value === '' && row('乙营').has('on'), '点名要看某军（舆图上点军旗）：检索的字收掉，册上翻到那一支');
    seek('甲镇');
    book.show('', 'arrears');
    check(names().join('|') === '诸卫屯军·总览|甲镇·前军' && row('诸卫屯军·总览').has('on') && button('欠饷二').has('on'), '带着筛翻开（提纲上「余几支」）：只列欠饷的，看着头一支');
    book.show('a2');
    check(names().length === 5 && row('乙营').has('on'), '再点名要看某军，筛也收掉');
    button('兵种').click();

    // ---------- 一军：旗、主将、营阵、临阵 ----------
    row('甲镇·前军').click();
    check(flown.join() === '甲城' && row('甲镇·前军').has('on') && !row('乙营').has('on'), '点一支：圈定此军，舆图飞到驻地');
    const a1 = army('a1');
    check(one('ar-tou').textContent.includes('边军 · 二万人 · 驻甲城') && one('ar-tou').textContent.includes('欠饷二月。') && one('q-tie', one('ar-tou')).textContent === '甲镇总兵' && one('ar-tou').textContent.includes('张甲武八十 智六十'), '卷首：兵种、兵数、驻地、欠饷、主将');
    one('q-xiang', one('ar-tou')).click();
    check(seen.pop() === '张甲', '点像看此人');
    const camp = one('zhen'), tiles = (el) => all('zhen-zi', el).map((t) => t.textContent).join('');
    check(tiles(one('front', camp)) === '枪'.repeat(18) && tiles(one('l', camp)) + tiles(one('r', camp)) === '骑'.repeat(8) && tiles(one('rear', camp)) === '辅'.repeat(12) && text('ar-tu')[0].includes('一印当五百人'), '营阵：步卒在前、马队两翼、辅卒在后，一印当五百人');
    check(all('ar-wu')[0].children.map((p) => p.children[3].textContent).join() === '四千,九千,一千,六千' && one('ar-tu').textContent.includes('行伍参差'), '编伍一样一行，合起来就是全军；操练四十五，行伍参差');
    const strong = (a) => calculateArmyStrength(a), fit = (n) => `临阵可当${num(roundSig(Math.round(n), 2))}人`;
    check(section('临阵').textContent.includes(fit(strong(a1))), '临阵可当几人，就是引擎接仗时折的战力');
    const promise = section('临阵').textContent.match(/最欠操练，练足可添(.+?)。/);
    check(promise && promise[1] === cheng(strong({ ...a1, training: 100 }) / strong(a1) - 1), '最欠操练，练足了真添这么多');
    const due = TM.MilitaryArrears.monthlyAmounts(a1, GM, false);
    const dues = section('饷给').textContent;
    check(due.money === 20000 && dues.startsWith('饷给由国库支给（边饷）') && [due.money, due.grain, due.money * 2, due.grain * 2].every((n) => dues.includes(num(n))) && dues.includes('旧欠二月'), '月支照引擎真发的数，旧欠照旧欠的账');
    button('亲征').click();
    check(a1._battleStance === 'always' && button('亲征').has('on'), '若接战：圈定就记在军上');
    delete a1._battleStance;
    bus.emit('game:changed', {});

    row('左营水师').click();
    check(one('q-face', one('ar-tou')).textContent.includes('已殁') && one('ar-tou').textContent.includes('主将王丙已殁') && one('q-jing', one('ar-tou')).has('navy') && one('q-jing', one('ar-tou')).has('vacant'), '主将已殁：像上钤「已殁」，旗褪色；水师的旗另一样');
    row('河东牙军').click();
    check(one('q-tie', one('ar-tou')).textContent === '主将' && one('ar-tou').textContent.includes('主将：河东节度使兼观察处置'), '衔太长的不挤在榜题上，写进正文');
    row('诸卫屯军·总览').click();
    check(one('ar-tou').textContent.includes('散在各地') && one('zhen').has('loose') && !all('zhen-men').length && section('饷给').textContent.includes('屯田自给，不领月饷'), '散驻的不画营墙；屯田自给的不列月支');
    check(bare(GM.armies) === before, '看遍诸军，军上一字未改');

    // ---------- 补饷 ----------
    act('补饷').click();
    check(openScrolls() === 0 && toasts.pop() === '诸卫屯军·总览：屯军自给，所欠不由国库支给', '国库补不得的，说明缘由，不开卷');
    row('甲镇·前军').click();
    act('补饷').click();
    const says = () => scroll().textContent, cash = () => GM.guoku.ledgers.money.stock, grain = () => GM.guoku.ledgers.grain.stock;
    check(openScrolls() === 1 && text('ar-zhang', scroll())[0].includes(num(40000) + num(900000) + num(860000)) && says().includes('士气添八，忠诚添四，兵变之险减二十'), '补饷：旧欠、库存、付后逐样列明，军心回多少也说在前头');
    let was = { cash: cash(), grain: grain(), morale: a1.morale, loyalty: a1.loyalty, mutiny: a1.mutinyRisk };
    button('实付', scroll()).click();
    check(was.cash - cash() === 40000 && was.grain - grain() === 20000 && a1.payArrearsMonths === 0, '引擎真付的正是所列的数，旧欠清讫');
    check(a1.morale - was.morale === 8 && a1.loyalty - was.loyalty === 4 && was.mutiny - a1.mutinyRisk === 20, '军心回的正是所说的数');
    check(!act('补饷'), '不欠了就没有补饷');
    fresh();
    Object.assign(GM.guoku.ledgers.money, { stock: 30000, available: 30000 });
    Object.assign(GM.guoku, { balance: 30000, money: 30000 });
    book.show('a1');
    act('补饷').click();
    check(says().includes('不足') && says().includes('库存不足，有多少付多少') && button('先付所有', scroll()), '库里不够：标出不足的那样，话也换了');
    button('先付所有', scroll()).click();
    check(cash() === 0 && army('a1').payArrearsMonths > 0, '有多少付多少，余下的仍欠着');
    fresh();
    army('a2').payArrearsMonths = 2;
    book.show('a2');
    act('补饷').click();
    check(says().includes('照月支估得') && says().includes(num(6000)), '欠了还没立账的，照月支估');
    was = { cash: cash() };
    button('实付', scroll()).click();
    check(was.cash - cash() === 6000 && army('a2').payArrearsMonths === 0, '估的与引擎真付的一样');

    // ---------- 易将 ----------
    fresh();
    book.show('a1');
    act('易将').click();
    const people = () => all('q-rx-ren', scroll()).map((c) => c['data-person'] || c.getAttribute?.('data-person') || c.children[2].textContent);
    check(people().join() === '周戊,李乙', '人选：在世的本朝将才，不列主君、现任、已殁的与别家的');
    check(says().includes(`换将后临阵仍约当${num(roundSig(Math.round(strong({ ...army('a1'), commander: '周戊' })), 2))}人`), '换了也差不多的，直说差不多');
    all('q-rx-ren', scroll())[1].click();
    check(says().includes('仍兼统河东牙军'), '现统别军的，说明仍兼着');
    button('未领兵', scroll()).click();
    check(people().join() === '周戊', '未领兵的只剩一人');
    army('a1').commander = '';
    const alone = strong(army('a1'));
    army('a1').commander = '张甲';
    was = army('a1').loyalty;
    button('拜将', scroll()).click();
    check(army('a1').commander === '周戊' && was - army('a1').loyalty === 10 && strong(army('a1')) > alone, '拜将：引擎当场换了人，忠诚减十');
    check(one('ar-tou').textContent.includes('周戊') && one('q-jing', one('ar-tou')).textContent === '周', '换了将，像与旗跟着换');
    book.show('a5');
    act('易将').click();
    check(says().includes('任命发出，候其回报才算数') && !says().includes('忠诚减十'), '军令须经交接的，先说明白');
    button('拜将', scroll()).click();
    check(army('a5').commander === '李乙' && GM.commandOrders.length === 1 && sent.pop() === '任命已发，候交接回报', '只发了令，主将还没换');
    book.show('a2');
    check(one('empty', one('ar-tou')).textContent === '缺' && one('ar-tou').textContent.includes('额设乙营都督') && one('ar-tou').textContent.includes('主将出缺'), '缺帅：虚席朱书一个「缺」，写明额设何职');
    one('q-xiang', one('ar-tou')).click();
    const line = says().match(/临阵可当(.+?)人，换将后(.+?)人/);
    check(openScrolls() === 1 && says().includes('此军无人统御') && says().includes('以周戊统乙营'), '点虚席就择将');
    button('拜将', scroll()).click();
    check(army('a2').commander === '周戊' && line[2] === num(roundSig(Math.round(strong(army('a2'))), 2)), '得人之后临阵当几人，正是卷上说的');

    // ---------- 移防、付廷议、核饷 ----------
    book.show('a1');
    onMap = true;
    act('移防').click();
    check(openScrolls() === 0, '舆图上能点选的，就在舆图上点');
    onMap = false;
    act('移防').click();
    const goal = () => all('ce-search', scroll())[0], write = (t) => { goal().value = t; goal().fire('input'); }, order = () => button('发军令', scroll()).click();
    write('城');
    order();
    check(!marched.length && openScrolls() === 1 && toasts.pop() === '合得上的不止一处，点定一处' && !says().includes('移防城'), '合得上几处的，不替人作主');
    write('丙');
    check(says().includes('现驻甲城，移防丙关。'), '只合得上一处，就认定那处');
    order();
    check(marched.pop().join() === 'a1,丙关' && openScrolls() === 0 && toasts.pop().includes('移防丙关'), '发的正是所写的那处');
    act('移防').click();
    write('无名堡');
    order();
    check(marched.pop().join() === 'a1,无名堡', '册里没有的地名照写');
    act('付廷议').click();
    check(seen.pop() === '甲镇·前军 军务处置' && !book.opened, '付廷议：合册，带上议题');

    P.conf.gameMode = 'strict_hist';
    GM.corruption = { trueIndex: 90 };
    delete army('a1').units;
    book.show('a1');
    const shown = A.detail('a1').soldiers;
    check(shown > 20000 && one('ar-tou').textContent.includes(`据奏${num(shown)}人`) && one('ar-tu').textContent.includes('照奏报之数') && army('a1').units === undefined, '奏报失真时写据奏之数，营阵照奏报估编，不写进实兵');
    act('核饷点验').click();
    check(one('ar-tou').textContent.includes('点验二万人') && !one('ar-tu').textContent.includes('照奏报之数') && toasts.pop().includes('实额已掀见') && book.opened, '核饷点验：掀出实额，册子还开着');
    P.conf.gameMode = '';
    act('核饷点验').click();
    check(seen.pop() === '度支' && !book.opened, '本就是实数的，核饷是去看度支');

    // ---------- 战事 ----------
    GM.battleHistory = [{ turn: 1, attacker: '北朔', defender: '甲镇·前军', winner: '甲镇·前军', attackerLoss: 3000, defenderLoss: 800, location: '甲城' }];
    book.showBand('r1');
    check(names().join() === '陈胜' && one('ar-tou').textContent.includes('聚众九千人') && one('ar-sum').textContent === '民变一股，众九千。' && tiles(one('zhen')) === '众'.repeat(45), '点墨旗直开那一股：首领、所在、众多少；平了的不列');
    check(one('ar-lu').textContent.includes('北朔攻甲镇·前军于甲城，甲镇·前军胜折损：攻三千，守八百'), '战录写明攻守、胜负与折损');
    row('陈胜').click();
    check(!row('陈胜').has('on') && !one('ar-right').textContent.includes('聚众'), '再点放开，只看战录');
    GM.minxin.revolts = [];
    GM.battleHistory = [];
    bus.emit('game:changed', {});
    check(one('ar-sum').textContent === '四境无警。' && one('ce-none').textContent.startsWith('四境无警'), '无事时照说无事');

    // ---------- 观中只读、别的身份 ----------
    fresh();
    who = { sovereign: true, ro: '观中只读', acts: {} };
    book.show('a2');
    check(one('ce-foot').children[1].children.every((b) => b.has('off')) && !all('q-quanxuan', one('ar-right')).length && one('q-xiang', one('ar-tou')).disabled, '观中只读：处置全灰，不能择将、不能改接战办法');
    who = { sovereign: false, self: '张甲', ro: '', off: '尚未接上', acts: { army: [['整饬营伍', '操练'], ['具详请饷', '请饷']] } };
    only = '张甲';
    book.show('a1');
    check(names().join() === '甲镇·前军' && one('ar-sum').textContent.startsWith('在册一支，兵二万。') && one('ar-tools').hidden && one('ce-head').textContent === '军务所统' && one('ce-foot').textContent === '处置整饬营伍具详请饷' && !all('q-quanxuan', one('ar-right')).length, '统兵之人只看所统，只列身份相符的几样');
    army('a1').payArrearsMonths = 0;
    bus.emit('game:changed', {});
    check(one('ce-foot').textContent === '处置整饬营伍', '不欠饷就不必请饷');

    // ---------- 营阵图 ----------
    const u = (rank, men, elite) => ({ mark: rank[0], rank, sizes: [men], elite });
    let c = campOf([u('shoot', 1000), u('horse', 1000, true), u('horse', 1000)], 3000);
    check(c.per === 100 && c.front.length === 10 && !c.second.length && c.wings.map((x) => x.length).join() === '10,10' && c.wings[0].every((t) => t.elite), '没有步卒的，弓弩上前；精锐的先排');
    c = campOf([u('horse', 2000)], 2000);
    check(c.front.length === 20 && c.wings.map((x) => x.length).join() === '10,10', '只有马队的，一半当前、一半分作两翼');
    check(['整肃', '尚整', '参差', '散乱'].join() === [90, 60, 40, 10].map((v) => orderOf({ training: v, morale: 99 }).word).join() && orderOf({ training: 99, morale: 99, routed: true }).word === '溃散', '行伍齐不齐看低的那样，溃了的另说');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  say(`[smoke-newui-army] PASS ${passed}`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
