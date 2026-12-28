#!/usr/bin/env node
// 新界面的度支册（web/ui/screens/fiscal.js 连同取数的 ui/adapter/fiscal.js），底下装真的国库引擎、财计报表与老面板的条陈：
// 四柱合得拢；墨晕同一把尺子；翻开就圈着最大又有细目的一目；卷上说得多少、每月还多少，引擎就给多少、扣多少；统一账的局借贷、改铸不给办。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-fiscal] FAIL ' + msg);
  passed++;
}
const WEB = path.resolve(__dirname, '..');
const clone = (v) => JSON.parse(JSON.stringify(v));

(async () => {
  installFakeDom();
  const say = console.log;
  console.log = () => {};          // 引擎装好时各打一行
  Math.random = () => 0.999;       // 走月不出意外之事
  let days = 30, unified = false, reported = null, opening = null;
  const calendar = { year: 1627, month: 8 };
  Object.assign(globalThis, {
    TM: { PublicTreasury: { getOpeningAllocations: () => opening } }, P: { time: { daysPerTurn: 30 } },
    _getDaysPerTurn: () => days, turnsForMonths: (m) => Math.ceil((m * 30) / days),
    calcDateFromTurn: (t) => { const n = calendar.month - 1 + t - 1; return { eraInfo: { era: '天启', ry: 7 + Math.floor(n / 12), month: (n % 12) + 1, day: 1 } }; },
    getEraDisplay: (y) => ({ era: '天启', ry: y - 1620 }),
    _barReported: (key, v, dir) => (reported ? { shown: v * (dir === 'good' ? 1.25 : 0.8), distorted: true } : { shown: v, distorted: false }),
    CascadeTax: { isUnified: () => unified, previewRevenue: () => ({ regions: [] }) }, FixedExpense: { preview: () => ({}) }
  });
  for (const f of ['tm-minxin-ledger.js', 'tm-fiscal-statements.js', 'tm-guoku-engine.js', 'tm-guoku-panel.js']) vm.runInThisContext(fs.readFileSync(path.join(WEB, f), 'utf8'), { filename: f });
  const edicts = [];
  globalThis._guoku_draftFiscalEdict = (t) => { edicts.push(t); };

  // 一局：帑廪结过一回账，内帑还没有
  const leaf = (name, mouths, minxin, corrupt, fugitives) => ({ name, populationDetail: { households: mouths / 5, mouths, ding: mouths / 4, fugitives }, minxinLocal: minxin, corruptionLocal: corrupt });
  const fresh = () => {
    globalThis.GM = { turn: 2, sid: 'x', facs: [], huangquan: { index: 70 }, huangwei: { index: 58 }, minxin: { trueIndex: 50 }, population: { national: { households: 600, mouths: 3000, ding: 750 }, meta: { registrationAccuracy: 0.85 } },
      adminHierarchy: { player: { divisions: [{ name: '甲布政使司', children: [leaf('甲府', 1000, 70, 20, 0), leaf('甲州', 1000, 50, 20, 40)] }, { name: '乙布政使司', children: [leaf('乙府', 1000, 30, 70, 10)] }] } } };
    GuokuEngine.ensureModel();
    const g = GM.guoku;
    Object.assign(g, { balance: 504000, monthlyIncome: 480000 });
    Object.assign(g.ledgers.money, { stock: 504000, thisTurnIn: 535000, thisTurnOut: 881000, sources: { tianfu: 300000, 外部调整: 35000, yanlizhuan: 200000 },
      sinks: { 俸禄: 150000, 军饷: 700000, 军饷_欠: 99, 其他: 31000 }, sinkDetails: { junxiang: [{ name: '军饷·甲军', amount: 400000 }, { name: '军饷·乙军', amount: 300000 }] },
      deficit: 900, deficitDetails: { junxiang: [{ name: '甲军既欠军饷', amount: 500 }, { name: '甲军欠饷', amount: 300 }], zhenzi: [{ name: '欠发赈济', amount: 100 }] } });
    Object.assign(g.ledgers.grain, { stock: 9000, thisTurnIn: 3000, thisTurnOut: 1000, sources: { caoliang: 3000 }, sinks: { 其他: 1000 } });
    g.history.monthly = [{ turn: 2, income: 520000, expense: 860000 }];
    g.history.yearly = [{ year: 1626, totalIncome: 6e6, totalExpense: 7e6, netChange: -1e6, finalBalance: 850000, bankruptcyMonths: 2 }];
    GM.neitang = { balance: 300000, monthlyIncome: 40000, monthlyExpense: 30000, ledgers: { money: { stock: 300000 }, grain: { stock: 0 }, cloth: { stock: 0 } } };
  };
  fresh();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-fi-'));
  try {
    const load = copyModules(dir, ['ui/screens/fiscal.js', 'ui/adapter/fiscal.js']);
    const F = await load('ui/adapter/fiscal.js');
    const { createFiscal } = await load('ui/screens/fiscal.js');
    const { openScrolls } = await load('ui/kit/components/juan.js');
    const { bus } = await load('ui/core/bus.js');
    const toasts = [], went = [];
    bus.on('kernel:toast', (t) => toasts.push(t.text));
    globalThis.TMMapLocations = { placeRegionIds: (name) => (name === '乙府' ? ['r9'] : []) };
    const root = document.createElement('div');
    document.body.append(root);
    const book = createFiscal({ root, game: { fiscal: F, on: (t, fn) => bus.on(t, fn) }, onCircuit: (id) => went.push(id) });
    const all = (cls, from = root) => { const out = []; (function walk(el) { for (const c of el.children) { if (c.has(cls)) out.push(c); walk(c); } })(from); return out; };
    const one = (cls, from) => all(cls, from)[0] || { textContent: '', children: [] };
    const text = (cls, from) => all(cls, from).map((x) => x.textContent);
    const plaques = () => all('q-yapai', one('ce-foot'));
    const act = (label) => plaques().find((b) => b.textContent === label);
    const scroll = () => all('q-juan', document.body).pop();
    const lot = (label) => scroll().find((b) => b.tagName === 'BUTTON' && b.textContent === label).click();
    const says = () => one('fi-hou', scroll()).textContent;
    const order = (label) => all('q-yapai', scroll()).find((b) => b.textContent === label).click();
    const col = (key) => all('fi-kuan').find((c) => c.dataset.k === key);
    const whole = (a) => a.res.every((r) => Math.abs(r.old + r.inn - r.out - r.held - r.now) < 1);

    // ---------- 结了账的一页 ----------
    book.show('guoku');
    check(whole(F.account('guoku')) && one('jiu').textContent === '舊管八十五萬' && one('shi').textContent.startsWith('實在五十萬四千兩'), '旧管＋新收－开除＝实在：结了账，库存是实在，旧管倒推');
    check(one('shi').textContent.includes('虧三十四萬六千') && one('shi').textContent.endsWith('結訖'), '实在底下记盈亏，钤「结讫」');
    check(one('fi-ti').textContent.includes('天啓七年八月'), '题的是刚结的那一月（回合二结的是回合一）');
    check(text('fi-kuan').join('|') === '田賦三十萬|鹽鐵專賣二十萬|額外所入三萬五千|軍餉七十萬|俸祿十五萬|其他三萬一千', '一目一列，多的在前；「军饷_欠」是记号，不列');
    check(col('out:军饷')['--k'] === undefined && col('out:军饷').style['--k'] === 1 && Math.abs(col('in:tianfu').style['--k'] - 3 / 7) < 1e-9, '收支两半的墨晕同一把尺子，最大的一目顶格');
    check(col('out:军饷').has('on') && one('fi-xi').textContent.includes('七十万两，占开除七成九') && text('fi-dots', one('fi-xi')).join() === '甲军四十万乙军三十万', '翻开就圈着最大又有细目的一目，细目共有的「军饷·」不重复写');
    col('in:外部调整').click();
    check(all('fi-kuan').filter((c) => c.has('on')).length === 1 && one('fi-xi').textContent.includes('借贷、改铸所得'), '另圈一目，底下跟着换，额外所入写明来由');
    col('in:外部调整').click();
    check(!all('fi-kuan').some((c) => c.has('on')) && one('fi-xi').textContent === '', '再点放开');
    check(one('fi-owed').textContent.startsWith('历欠九百两军饷八百，赈济一百') && text('fi-dots', one('fi-owed')).join() === '甲军八百赈济一百', '一处的旧欠、新欠并成一笔');
    check(one('fi-pi').textContent === '入不敷出，本月亏三十四万六千两，库存可支一月' && one('bad', one('fi-pi')).textContent !== '', '眉批：亏多少、撑几时，要紧的朱书');
    check(one('fi-liu').textContent.includes('八月') && one('fi-liu').textContent.includes('天启六年亏一百万') && one('fi-liu').textContent.includes('结存八十五万两，库空二月'), '左叶逐月收支与年度决算，年份写年号');
    all('fi-ben')[1].click();
    check(one('fi-pi').textContent === '本月收有余，盈二千石' && one('jiu').textContent === '舊管七千' && !one('ce-foot').textContent.includes('undefined'), '换看粮账');
    check(all('fi-kuan').length === 1 && one('fi-wei').textContent === '細目未具', '只有一条「其他」的半页写细目未具，不画一条到顶的墨');
    all('fi-ben')[0].click();

    // ---------- 借贷、改铸：卷上说的，照引擎真走一遍 ----------
    const bare = clone(GM);
    act('借贷').click();
    check(openScrolls() === 1 && text('q-qianzi', scroll()).join('|') === '两淮盐商山陕钱商外邦借银|九万两十五万两三十万两|六月十二月二十四月三十六月', '借贷一卷三问：向谁、多少、几时还清');
    lot('外邦借银');
    check(says().includes('借定，皇威减五，民心减三，外邦观感减十'), '各家的后果写成话');
    lot('山陕钱商');
    check(says().includes('每月还五万一千七百两'), '换一家，原先择的款数他也借得出就留着');
    lot('二十五万两');
    lot('六月');
    check(says().startsWith('月息二分，每月还四万六千七百两') && !says().includes('减'), '换款数、换期限，底下的话跟着换');
    order('借定');
    check(GM.guoku.balance === 504000 + 250000 && toasts.pop().includes('借得银二十五万两') && openScrolls() === 0, '借定：引擎里到了手');
    check(one('fi-pi').textContent.includes('另有二十五万两已到手而未入册，下次结账记作额外所入'), '到手未入册的写明');
    check(one('fi-dai').textContent.includes('一笔，每月共还四万六千七百两') && one('fi-dai').textContent.includes('山陕钱商本二十五万两，月息二分，每月还四万六千七百两，余六月'), '在借列出来，款数与借前所说一样');
    // 结一个月的账，库里还有多少。本金要到收税那一步才对进账本，这里没走那一步，所以借与没借的两局只差还款；旧欠先抹去，免得搅进来
    const month = (world) => {
      const keep = GM, err = console.error;
      globalThis.GM = clone(world);
      GM.guoku.ledgers.money.deficit = 0;
      console.error = () => {};
      try { GuokuEngine.tick({ _monthRatio: 1 }); return GM.guoku.balance; } finally { console.error = err; globalThis.GM = keep; }
    };
    check(Math.abs(month(bare) - month(GM) - F.loans().list[0].monthly) < 1, '引擎每月扣去的，正是所说的每月还');

    act('改铸').click();
    lot('减重四成');
    check(act('改铸').has('danger') && says().includes('约可得银五十七万六千两') && says().includes('皇威减六，民心减三点二'), '改铸：说得多少、折损多少');
    const before = { cash: GM.guoku.balance, wei: GM.huangwei.index, min: GM.minxin.trueIndex };
    order('即行改铸');
    check(Math.abs(GM.guoku.balance - before.cash - 576000) < 1 && Math.abs(before.wei - GM.huangwei.index - 6) < 1e-9 && Math.abs(before.min - GM.minxin.trueIndex - 3.2) < 1e-9, '引擎给的、扣的，与卷上说的一样');

    act('加派').click();
    lot('加派十成');
    check(says().startsWith('民心减十五，腐败加十'), '加派的后果写成话');
    order('拟入清册');
    act('开仓').click();
    check(says().startsWith('支赈款约五万两，民心至多加三'), '赈济的档位照老面板的话');
    order('拟入清册');
    check(edicts.length === 2 && edicts[1].includes('开仓赈济州县') && GM.guoku.balance > before.cash && toasts.pop() === '已拟入议事清册，下旨方行', '加派、开仓只拟入清册，不当场动账');

    act('改制').click();
    check(text('fi-zhi1', scroll()).length === 4 && !scroll().textContent.includes('推行'), '改制一制一条，圈了才有推行');
    all('fi-zhi1', scroll()).find((x) => x.textContent.startsWith('两税法')).click();
    check(scroll().textContent.includes('成后：田赋加三成，丁税尽免，税司贪腐减五，地方贪腐减三，民心加三，皇威加五') && all('off', scroll()).length === 0, '所得写成话');
    all('fi-zhi1', scroll()).find((x) => x.textContent.startsWith('摊丁入亩')).click();
    check(one('fi-zhi-foot', scroll()).textContent.includes('今皇威不足') && one('off', scroll()).textContent === '推行摊丁入亩', '不够格的灰着，写明缺哪一样');
    all('fi-zhi1', scroll()).find((x) => x.textContent.startsWith('两税法')).click();
    order('推行两税法');
    check(GM.guoku.ongoingReforms[0].id === 'twoTax' && F.reforms()[0].state === 'going' && F.reforms()[0].left === 12, '推行：引擎里立了项，余十二月');
    days = 10;
    globalThis.TM.Clock = { getState: () => ({ enabled: true, monthlyDays: 30 }) };
    check(F.reforms().find((r) => r.id === 'oneWhip').months === 72 && F.account('guoku').period === '月', '剧本十日一回合而时钟三十日一结：引擎折成七十二回合，就是七十二月');
    days = 30;

    // ---------- 开局预估、拨存、失真、统一账 ----------
    fresh();
    GM.turn = 1;
    Object.assign(GM.guoku, { monthlyIncome: 60000, monthlyExpense: 40000 });
    for (const l of Object.values(GM.guoku.ledgers)) { delete l.thisTurnIn; delete l.thisTurnOut; l.sources = {}; l.sinks = {}; l.sinkDetails = {}; }
    opening = { declared: true, turn: null, rows: [{ from: 'guoku', name: '甲库', done: false }, { from: 'guoku', name: '乙库', done: false }], pending: { guoku: { money: 100000, grain: 0, cloth: 0 } }, settled: { guoku: {} } };
    book.show('guoku');
    let m = F.account('guoku').res[0];
    check(m.old === 504000 && m.now === 504000 + 20000 - 100000 && whole(F.account('guoku')), '没结账：库存是旧管，实在照预估推，拨存另减');
    check(one('cun').textContent === '將撥十萬' && one('shi').textContent.startsWith('實在約四十二萬四千兩') && !one('shi').textContent.includes('結訖') && one('fi-ti').textContent.includes('預估'), '拨存自成一柱，预估的不钤印');
    check(one('fi-pi').textContent.startsWith('本月约盈二万两，拨存之后库中之数仍减结账时将从库中拨存甲库等二处待支钱物十万两'), '盈余而库中之数仍减的，说清楚');
    fresh();
    opening = { declared: true, turn: 1, rows: [{ from: 'guoku', name: '甲库', done: true }], pending: { guoku: {} }, settled: { guoku: { money: 100000, grain: 0, cloth: 0 } } };
    book.show('guoku');
    m = F.account('guoku').res[0];
    check(m.now === 504000 && m.old === 850000 + 100000 && whole(F.account('guoku')) && one('cun').textContent === '撥存十萬', '拨存的那一期结了账：库存里已减去，旧管把它加回来');
    opening = null;

    fresh();
    reported = true;
    book.show('guoku');
    m = F.account('guoku').res[0];
    check(m.now === 504000 * 1.25 && whole(F.account('guoku')) && Math.abs(m.sinks.reduce((n, x) => n + x.amount, 0) - m.out) < 1 && m.sinks[0].details[0].amount === 400000 * 0.8, '据奏之数：四柱仍合得拢，分目、细目一同缩放，露不出真数');
    check(one('fi-pi').textContent.includes('据有司所奏，未经核实'), '据奏的写明');
    reported = null;

    unified = true;
    book.show('guoku');
    check(act('借贷').has('off') && act('改铸').has('off') && !act('加派').has('off'), '统一账的局：借来的钱入不了库，借贷、改铸灰着');
    act('借贷').click();
    check(openScrolls() === 0 && toasts.pop().includes('入不了库') && GM.guoku.balance === 504000, '点了只说缘由');
    unified = false;

    // ---------- 内帑 ----------
    book.show('neitang');
    check(plaques().map((b) => b.textContent).join() === '互拨,大典' && one('fi-liu').textContent.startsWith('帑廪今存银五十万四千两'), '内帑只办互拨、大典，左叶列帑廪今存');
    act('互拨').click();
    lot('五十万两');
    check(says().includes('帑廪存银由五十万四千变作四千') && !says().includes('不足'), '互拨之前先说两边各剩多少');
    lot('内帑济国用');
    check(says().includes('内帑不足此数') && says().includes('拟：发内帑银五十万两充国用'), '不足的说明，拟的话摆出来');
    order('拟入清册');
    check(edicts.pop() === F.transferText('toState', 500000), '拟入的就是摆出来的那句');
    act('大典').click();
    lot('大飨群臣');
    check(says().startsWith('约费十五万两，内帑今存三十万两'), '大典写明约费与内帑所存');
    order('拟入清册');

    // ---------- 户口 ----------
    book.show('census');
    const rows = () => all('row').map((r) => r.children[0].textContent);
    check(rows().join() === '甲,乙' && one('fi-min').textContent.includes('逃户五十') && one('fi-min').textContent.includes('每户约五口；黄册所载，约当实数八成五'), '各省按下辖府州合计，全国没记逃户的照各省合');
    check(one('fi-liu').textContent.includes('民心最低乙三十') && one('fi-liu').textContent.includes('吏治最浊乙三十') && one('fi-liu').textContent.includes('逃户最多甲四十'), '左叶列告急之省');
    all('k-minxin')[0].click();
    check(rows().join() === '乙,甲', '点民心：低的在前');
    all('n')[0].click();
    check(went.join() === 'r9' && !book.opened, '点省名，合上册子翻到这一省');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  say(`[smoke-newui-fiscal] pass assertions=${passed}`);
  process.exit(0);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
