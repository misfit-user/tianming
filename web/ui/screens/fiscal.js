// 财：度支册，照四柱清册的旧式。右叶一页账，自右往左读：旧管（上期结存）｜新收、开除（上收下付，一目一列）｜实在（本期结存），
// 四柱合得拢；收支两半以当中一线为界，墨晕往上往下长，同一把尺子。点一目，圈出来，底下列它的细目；再下是欠项、在借。
// 左叶择银、粮、布，帑廪另有逐月收支与年终决算，内帑另列帑廪今存（互拨之前先看两边）。能办的事钉在叶脚，各开一卷：
// 帑廪有借贷、加派、开仓、改铸、改制，内帑有互拨、大典。加派、开仓、互拨、大典拟入议事清册，下旨方行；余下当场施行。
// 户口：左叶全国与告急之省，右叶各省（汇总叶子）户口、民心、吏治，可排序，点省名翻通志。经 game.fiscal。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num, numDot, numText, cheng, fenli, roundSig, yearNum, reignYear, monthName, dayName } from '../core/numerals.js';
import { hant } from '../core/hant.js';
import { provinceShort } from '../core/places.js';
import { ce, qianzi, juan, yapai, yapaiOff, tiao } from '../kit/index.js';
import { xiaoyin } from '../kit/components/zhangbu.js';

const toast = (text) => bus.emit('kernel:toast', { text });
const amt = (v, n = 3) => (v ? num(roundSig(Math.abs(v), n)) : '无');
const signed = (v) => (v ? (v < 0 ? '亏' : '盈') + amt(v) : '平');
const stockAmt = (v) => (v < 0 ? '亏空' : '') + amt(v);   // 库空了还得付，库存会是负数
const exact = (v) => num(Math.round(Math.abs(v)));
const sum = (list) => list.reduce((n, x) => n + x.amount, 0);
// 后果写成话：[['民心', -3], ['腐败', 2]] → 民心减三，腐败加二
const words = (list) => list.map(([name, v]) => `${name}${v < 0 ? '减' : '加'}${numDot(v)}`).join('，');
// 内核写好的「支赈款约五万两 · 民心至多 +3」也改成话
const spell = (t) => String(t).split(/\s*·\s*/).map((s) => s.replace(/\s*([+-])\s*(\d+(?:\.\d+)?)/g, (m, s2, n) => (s2 === '-' ? '减' : '加') + numDot(Number(n)))).join('，');

const TABS = [['guoku', '帑廪'], ['neitang', '内帑'], ['census', '户口']];
const NAME = { guoku: '帑廪', neitang: '内帑' };
const CENSUS_COLS = [['name', '省'], ['mouths', '口'], ['households', '户'], ['ding', '丁'], ['fugitives', '逃'], ['minxin', '民心'], ['lizhi', '吏治']];
const FEW = 12;   // 细目、欠项先列这么多，余下的点开
// 够支几期：两年以内按期说，再长的说几年
const PER_YEAR = { 日: 360, 旬: 36, 月: 12, 季: 4 };
const lasting = (n, per) => (n >= 2 * (PER_YEAR[per] || Infinity) ? `${num(Math.floor(n / PER_YEAR[per]))}年` : num(n) + per);
// 按亏空算：库存够再支几期；不亏或库已空的另说。开局还没拨存的，先从库里减掉
const runwayOf = (r) => {
  const net = r.inn - r.out, stock = r.stock - (r.heldPending ? r.held : 0);
  return net < 0 && stock > 0 ? Math.floor(stock / -net) : null;
};
// 拨存给谁：一处写名字，多处写「某某等几处」
const heldWho = (r) => (r.heldNames.length > 1 ? `${r.heldNames[0]}等${num(r.heldNames.length)}处` : r.heldNames[0] || '各署');
// 只有一条「其他」等于没分目：画一条到顶的墨晕是假装有细目
const itemized = (list) => list.length > 1 || (list.length === 1 && !/^(其他|qita|other)$/.test(list[0].label));
// 期的写法：结月账的写「八月」，别的写到日「八月十一」；要年号的写在前头
const dateText = (d, period, era = false) => (d && d.month ? `${era && d.year ? reignYear(d.era, d.year) : ''}${monthName(d.month)}${period === '月' || period === '季' || period === '年' ? '' : dayName(d.day || 1)}` : '');

export function createFiscal({ root, game, onCircuit }) {
  const F = game.fiscal;
  let tab = 'guoku';
  let res = 'money';
  let picked = null;             // 圈着哪一目：in:tianfu；'' 是玩家放开了；null 还没择，圈开除里最大又有细目的那一笔
  const wide = new Set();        // 哪几处摊开看全
  let cols = [], under = null;   // 这一页的各目、底下列细目的一栏
  let sortKey = 'mouths';
  let sortDir = -1;

  const tabs = qianzi(TABS.map(([value, label]) => ({ value, label })), { value: tab, onchange: (v) => { tab = v; turn(); } });
  const leftBody = h('div.ce-mu.fi-mu');
  const bk = ce({ root, id: 'fi', label: '度支册', kou: '度支', tabs, left: [h('header.ce-head', h('h2', '度支'), h('small', '量入为出')), leftBody] });
  const right = bk.right;

  // 翻到另一页账：圈着的放开，墨晕从头长一遍
  function turn() {
    picked = null;
    wide.clear();
    render(true);
    right.scrollTop = 0;
  }
  const spread = (key) => { if (wide.has(key)) wide.delete(key); else wide.add(key); render(); };

  // ---------- 帑廪、内帑 ----------
  function render(fresh = false) {
    if (tab === 'census') return renderCensus();
    const a = F.account(tab);
    if (!a) { replaceChildren(leftBody, h('p.ce-unk', '此账未具')); replaceChildren(right); return; }
    const r = a.res.find((x) => x.key === res) || a.res[0];
    if (picked == null) { const first = r.sinks.find((x) => x.details.length > 1) || r.sources.find((x) => x.details.length > 1); picked = first ? `${r.sinks.includes(first) ? 'out' : 'in'}:${first.key}` : ''; }
    replaceChildren(leftBody, a.res.map((x) => bookEl(x, x === r)), tab === 'guoku' ? flowEl(a.period) : otherEl());
    cols = [];
    under = h('section.fi-xi', itemEl(r));
    replaceChildren(right, remarkEl(r, a), sheetEl(r, a, fresh), under, owedEl(r), tab === 'guoku' && r.key === 'money' ? loansEl() : null, footEl(a));
  }

  // 左叶一本账：项名小签、库存，底下收、支、盈亏、欠
  function bookEl(r, on) {
    const net = r.inn - r.out;
    return h('button.fi-ben' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': on ? 'true' : 'false', dataset: { k: r.key }, onclick: () => { if (res !== r.key) { res = r.key; turn(); } } },
      h('em', hant(r.label)), h('b' + (r.stock < 0 ? '.neg' : ''), hant(stockAmt(r.stock)), h('small', hant(r.unit))),
      h('span', h('i.in', '收'), amt(r.inn)), h('span', h('i.out', '支'), amt(r.out)), net ? h('span' + (net < 0 ? '.neg' : ''), signed(net)) : null, r.deficit ? h('span.neg', `欠${amt(r.deficit)}`) : null);
  }

  // 眉批：盈亏、还撑得了多久；要紧的朱笔。底下小字交代账是怎么来的
  function remarkEl(r, a) {
    const net = r.inn - r.out, left = runwayOf(r), per = a.period, say = `本${per}${a.forecast ? '约' : ''}`;
    let text, bad = false;
    if (!r.inn && !r.out) text = `本${per}无出入`;
    else if (net >= 0) text = r.held && net < r.held ? `${say}盈${amt(net)}${r.unit}，拨存之后库中之数仍减` : net ? `${say}收有余，盈${amt(net)}${r.unit}` : `${say}收支相抵`;
    else {
      bad = r.stock <= 0 || left <= 3;
      text = `入不敷出，${say}亏${amt(net)}${r.unit}，${r.stock <= 0 ? '库已空竭' : left ? `库存可支${lasting(left, per)}` : `库存不足支一${per}`}`;
    }
    const notes = [
      a.distorted ? `库存与${F.money().noun}之收支据有司所奏，未经核实` : '',
      r.held ? (r.heldPending ? `结账时将从库中拨存${heldWho(r)}待支钱物${amt(r.held)}${r.unit}，这是期初分割，不作支用` : `本${per}已从库中拨存${heldWho(r)}待支钱物${amt(r.held)}${r.unit}，这是期初分割，不作支用`) : '',
      r.key === 'money' && a.unbooked ? `另有${amt(a.unbooked)}${r.unit}${a.unbooked > 0 ? '已到手而未入册，下次结账记作额外所入' : '已付而未入册，下次结账记作额外所出'}` : ''
    ].filter(Boolean);
    return h('header.fi-pi', h('p' + (bad ? '.bad' : ''), text), notes.map((t) => h('small', t)));
  }

  const plate = (t) => h('b.fi-tou', hant(t));   // 柱头
  // 一页账。墨晕同一把尺子：收支各目里最大的那一笔顶格
  function sheetEl(r, a, fresh) {
    const net = r.inn - r.out, top = Math.max(1, ...r.sources.map((x) => x.amount), ...r.sinks.map((x) => x.amount)), n = Math.max(10, r.sources.length, r.sinks.length);
    const len = Math.max(0, ...[...r.sources, ...r.sinks].map((x) => x.label.length + amt(x.amount, 2).length));   // 最长的一列几个字：半页的高至少容得下
    // 不足 n 目的，余下照样画空行
    const half = (side, list, total) => {
      const cols = !total ? [] : itemized(list) ? list.map((x) => itemCol(x, side, total, r, top)) : [h('p.fi-wei', hant(a.forecast ? '细目未具，结账后分列' : '细目未具'))];
      return h('div.fi-ban' + (side === 'in' ? '.shou' : '.chu'), cols, Array.from({ length: n - cols.length }, () => h('i')));
    };
    return h('div.fi-ce' + (fresh ? '.fresh' : '') + (n > 11 ? '.many' : ''), { '--n': n, '--len': len },
      h('div.fi-ti', h('h3', hant(`${NAME[tab]}·${r.label}`)), h('small', hant(`${dateText(a.date, a.period, true)}${a.forecast ? '　预估' : ''}`))),
      h('div.fi-zhu.jiu', plate('旧管'), h('p', hant(stockAmt(r.old)))),
      h('div.fi-zhu.liang', h('div', plate('新收'), h('p', hant(amt(r.inn)))), h('div', plate('开除'), h('p', hant(amt(r.out))))),
      h('div.fi-lan', half('in', r.sources, r.inn), half('out', r.sinks, r.out)),
      r.held ? h('div.fi-zhu.cun', plate(r.heldPending ? '将拨' : '拨存'), h('p', hant(amt(r.held)))) : null,
      h('div.fi-zhu.shi', plate('实在'), h('p' + (r.now < 0 ? '.neg' : ''), a.forecast ? h('small', hant('约')) : null, hant(stockAmt(r.now)), h('small', hant(r.unit))),
        net ? h('small' + (net < 0 ? '.neg' : ''), hant(signed(net))) : null, a.forecast ? null : xiaoyin('结讫')));
  }
  // 一目一列：名在上、数在下，朱笔圈名
  function itemCol(x, side, total, r, top) {
    const key = `${side}:${x.key}`;
    const el = h('button.fi-kuan' + (picked === key ? '.on' : ''), { type: 'button', dataset: { k: key }, '--k': x.amount / top, 'aria-label': `${x.label} ${amt(x.amount)}${r.unit}`, 'aria-pressed': picked === key ? 'true' : 'false',
      onclick: () => pick(key, r) }, h('span', hant(x.label)), h('em', hant(amt(x.amount, 2))));
    cols.push(el);
    return tiao(el, () => ({ title: x.label, text: [`${exact(x.amount)}${r.unit}　占${side === 'in' ? '新收' : '开除'}${cheng(x.amount / total)}`, x.why, x.details.length > 1 ? '点开看细目' : ''].filter(Boolean).join('\n') }));
  }
  // 圈一目：只换圈与底下的细目，不重画整页
  function pick(key, r) {
    picked = picked === key ? '' : key;
    wide.delete('item');
    for (const el of cols) {
      const on = el.dataset.k === picked;
      el.classList.toggle('on', on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    replaceChildren(under, itemEl(r));
  }

  // 圈着的这一目：实数、占几成、来由，再列细目
  function itemEl(r) {
    if (!picked) return null;
    const side = picked.slice(0, picked.indexOf(':')), key = picked.slice(side.length + 1);
    const x = (side === 'in' ? r.sources : r.sinks).find((y) => y.key === key);
    if (!x) return null;
    const total = side === 'in' ? r.inn : r.out;
    return [h('h4', x.label, h('small', `${exact(x.amount)}${r.unit}，占${side === 'in' ? '新收' : '开除'}${cheng(x.amount / total)}${x.why ? `。${x.why}` : ''}`)),
      x.details.length > 1 ? dots(x.details, r.unit, 'item') : null];
  }
  // 一处一行：名目、点线、数目，分两栏。各处名目都以同一个「某某·」起头的（宫廷用度·尚食……），这一截不重复写
  function dots(list, unit, key) {
    const all = wide.has(key), rest = list.slice(FEW), lead = (/^[^·]+·/.exec(list[0].name) || [''])[0];
    const cut = list.length > 1 && list.every((d) => d.name.startsWith(lead)) ? lead.length : 0;
    return [h('div.fi-dots', (all ? list : list.slice(0, FEW)).map((d) => h('p', h('span', d.name.slice(cut)), h('i'), h('b', amt(d.amount))))),
      rest.length ? h('button.fi-more', { type: 'button', onclick: () => spread(key) }, all ? '收起' : `余${num(rest.length)}处，共${amt(sum(rest))}${unit}`) : null];
  }

  function owedEl(r) {
    if (!r.deficits.length) return null;
    const kinds = new Map();
    for (const d of r.deficits) kinds.set(d.kind, (kinds.get(d.kind) || 0) + d.amount);
    return h('section.fi-owed', h('h4', `历欠${amt(r.deficit)}${r.unit}`, h('small', [...kinds].slice(0, 4).map(([k, v]) => (kinds.size > 1 ? `${k}${amt(v, 2)}` : k)).join('，'))), dots(r.deficits, r.unit, 'owed'));
  }
  function loansEl() {
    const { list } = F.loans(), unit = F.money().unit;
    if (!list.length) return null;
    return h('section.fi-dai', h('h4', '在借', h('small', `${num(list.length)}笔，每月共还${amt(list.reduce((n, x) => n + x.monthly, 0))}${unit}`)),
      list.map((x) => h('p', h('b', x.source), `本${amt(x.principal)}${unit}，月息${fenli(x.rate)}，每月还${amt(x.monthly)}${unit}，余${num(x.left)}月`)));
  }

  // 帑廪·逐月收支：新的在上，两道墨同一把尺子；内核这份记在结账中途，只当约数
  function flowEl(period) {
    let H = null;
    try { H = F.history(); } catch (_e) { return null; }
    if (H.sealed) return h('section.fi-liu', h('h4', '往年收支'), h('small', '皆有司所奏，未经核实，不列'));
    if (!H.months.length && !H.years.length) return null;
    const unit = F.money().unit, max = Math.max(1, ...H.months.flatMap((m) => [m.inn, m.out]));
    return h('section.fi-liu', { '--kan': /^[月季年]$/.test(period) ? null : '4.25em' },
      H.months.length ? [h('h4', `逐${period}收支`, h('small', '约数')), H.months.slice().reverse().map((m) => tiao(
        h('p', h('b', dateText(m.date, period) || `第${num(m.turn)}回合`), h('span', h('i.in', { '--k': m.inn / max }), h('i.out', { '--k': m.out / max })), h('em' + (m.net < 0 ? '.neg' : ''), signed(roundSig(m.net, 2)))),
        () => ({ title: dateText(m.date, period, true) || `第${num(m.turn)}回合`, text: `收约${amt(m.inn, 2)}${unit}\n支约${amt(m.out, 2)}${unit}\n结账中途所记，末了几笔未算在内` })))] : null,
      H.years.length ? [h('h4', '年度决算'), H.years.map((y) => h('details', { open: wide.has(y.year), ontoggle: (e) => (e.currentTarget.open ? wide.add(y.year) : wide.delete(y.year)) },
        h('summary', h('b', y.era ? reignYear(y.era.era, y.era.year) : `${yearNum(y.year)}年`), h('em' + (y.net < 0 ? '.neg' : ''), signed(y.net))),
        h('small', `收${amt(y.inn)}，支${amt(y.out)}，结存${stockAmt(y.balance)}${unit}${y.bankrupt ? `，库空${num(y.bankrupt)}月` : ''}`),
        y.regions.length ? h('div.fi-dots', y.regions.map((x) => h('p', h('span', x.name), h('i'), h('b' + (x.net < 0 ? '.neg' : ''), signed(x.net))))) : null))] : null);
  }
  // 内帑：帑廪今存（失真层开着时是据奏之数，和顶栏同一口径）
  function otherEl() {
    const g = F.account('guoku');
    if (!g) return null;
    return h('section.fi-liu', h('h4', '帑廪今存'), h('div.fi-dots', g.res.map((x) => h('p', h('span', x.label), h('i'), h('b' + (x.stock < 0 ? '.neg' : ''), `${stockAmt(x.stock)}${x.unit}`)))));
  }

  // ---------- 叶脚 ----------
  function footEl(a) {
    const act = (label, title, onclick) => yapai(label, { title, onclick });
    if (tab === 'neitang') {
      return h('div.ce-foot', h('small', '拟入议事清册，下旨方行'), act('互拨', '两库之间拨银', openTransfer), act('大典', '由内帑支给', () => openCeremony(a)));
    }
    const cannot = '此局的账册尚接不上这一项，到手的钱入不了库';
    const { books, sources } = F.loans(), lend = !books ? cannot : sources.some((s) => !s.off) ? '' : '眼下无处肯借';
    const coin = books ? act('改铸', '减重改铸，当场施行', openCoin) : yapaiOff('改铸', cannot);
    coin.classList.add('danger');
    return h('div.ce-foot', h('small', '加派、开仓拟入清册，下旨方行'),
      lend ? yapaiOff('借贷', lend) : act('借贷', '当场施行', openLoan), act('加派', '加派赋税', openLevy), act('开仓', '开仓赈济', openRelief), coin, act('改制', '财政改制，当场施行', openReforms));
  }

  // 一卷几问：每问一排竖签，底下随所择写明后果，卷尾一枚牌子办。asks：[{ key, name, items(val), prefer }]；say(val) → [[话, 要紧]]
  function ask({ title, note = '', asks, say, verb, run }) {
    const val = {}, rows = asks.map(() => h('div.fi-wen')), out = h('div.fi-hou');
    const draw = (from) => {
      asks.forEach((q, i) => {
        if (i < from) return;
        const items = q.items(val);
        if (!items.some((it) => it.value === val[q.key])) val[q.key] = items[q.prefer || 0].value;
        replaceChildren(rows[i], q.name ? h('span', q.name) : null, qianzi(items, { value: val[q.key], onchange: (v) => { val[q.key] = v; draw(i + 1); } }));
      });
      replaceChildren(out, say(val).filter(Boolean).map(([text, hot]) => h('p' + (hot ? '.hot' : ''), text)));
    };
    draw(0);
    juan({ title, note, width: '40rem', content: h('div.fi-ask', rows, out), actions: [{ label: verb, onclick: ({ close }) => {
      try { run(val); } catch (e) { toast(e.message); return; }
      close('ok');
      render();
    } }] });
  }
  const DRAFTED = '已拟入议事清册，下旨方行';
  const failed = (r) => { if (r && r.success === false) throw new Error(`未成：${r.reason || '缘由未详'}`); };

  function openLoan() {
    const L = F.loans(), unit = F.money().unit, open = L.sources.filter((s) => !s.off);
    const who = (v) => open.find((s) => s.id === v.who);
    ask({
      title: '借贷', verb: '借定',
      asks: [
        { key: 'who', name: '向谁借', items: () => open.map((s) => ({ value: s.id, label: s.name })) },
        { key: 'size', name: '借多少', prefer: 1, items: (v) => [0.3, 0.5, 1].map((k) => Math.round((who(v).max * k) / 10000) * 10000).map((n) => ({ value: n, label: amt(n) + unit })) },
        { key: 'term', name: '几时还清', prefer: 1, items: () => [6, 12, 24, 36].map((n) => ({ value: n, label: `${num(n)}月` })) }
      ],
      say: (v) => {
        const s = who(v);
        return [[`月息${fenli(s.rate)}，每月还${amt(v.size * (1 / v.term + s.rate))}${unit}。`], [`${num(v.term)}月还清，连本带利共${amt(v.size * (1 + s.rate * v.term))}${unit}。`],
          s.effects.length ? [`借定，${words(s.effects)}。`, true] : null, ...L.sources.filter((x) => x.off).map((x) => [`${x.name}不肯借：${x.off}。`])];
      },
      run: (v) => { failed(F.takeLoan(v.who, v.size, v.term)); toast(`已向${who(v).name}借得${F.money().noun}${amt(v.size)}${unit}，下次结账入册`); }
    });
  }
  // 几档择一：加派、开仓、改铸
  const level = (rows) => [{ key: 'v', name: '', items: () => rows.map(([value, label]) => ({ value, label })) }];
  const chosen = (rows, v) => rows.find(([value]) => value === v.v);
  function openLevy() {
    const rows = F.MEASURES.extraTax;
    ask({ title: '加派赋税', note: '下旨方行', verb: '拟入清册', asks: level(rows),
      say: (v) => [[`${words(chosen(rows, v)[2])}。`, true], ['加派必致民怨，吏胥乘机浮收。']],
      run: (v) => { F.extraTax(v.v); toast(DRAFTED); } });
  }
  function openRelief() {
    const rows = F.MEASURES.granary;
    ask({ title: '开仓赈济', note: '下旨方行', verb: '拟入清册', asks: level(rows),
      say: (v) => [[`${spell(chosen(rows, v)[2])}。`], ['赈款由帑廪支给；并无灾情而赈，民心所加减半。']],
      run: (v) => { F.granary(v.v); toast(DRAFTED); } });
  }
  function openCoin() {
    const rows = F.MEASURES.coin, unit = F.money().unit;
    ask({ title: '减重改铸', note: '当场施行', verb: '即行改铸', asks: level(rows),
      say: (v) => [[`约可得${F.money().noun}${amt(chosen(rows, v)[2])}${unit}，下次结账入册。`], [`${words(chosen(rows, v)[3])}。`, true], ['新钱成色降，物价随之上浮。']],
      run: (v) => { failed(F.lightCoin(v.v)); toast(`已减重改铸，得${F.money().noun}${amt(chosen(rows, v)[2])}${unit}`); } });
  }
  function openTransfer() {
    const unit = F.money().unit, noun = F.money().noun;
    const of = (kind) => ((F.account(kind) || { res: [] }).res.find((x) => x.key === 'money') || { stock: 0 }).stock;
    const state = of('guoku'), palace = of('neitang');
    ask({ title: '两库互拨', note: '下旨方行', verb: '拟入清册',
      asks: [
        { key: 'way', name: '往哪边拨', items: () => [{ value: 'toPalace', label: '帑廪入内帑' }, { value: 'toState', label: '内帑济国用' }] },
        { key: 'size', name: '拨多少', prefer: 1, items: () => F.TRANSFER_AMOUNTS.map((n) => ({ value: n, label: amt(n) + unit })) }
      ],
      say: (v) => {
        const k = v.way === 'toPalace' ? 1 : -1, short = (k > 0 ? state : palace) < v.size;
        return [[`帑廪存${noun}由${stockAmt(state)}变作${stockAmt(state - k * v.size)}，`], [`内帑存${noun}由${stockAmt(palace)}变作${stockAmt(palace + k * v.size)}。`], short ? [`${k > 0 ? '帑廪' : '内帑'}不足此数。`, true] : null, [`拟：${numText(F.transferText(v.way, v.size))}`]];
      },
      run: (v) => { F.transferDraft(v.way, v.size); toast(DRAFTED); } });
  }
  function openCeremony(a) {
    const unit = F.money().unit, stock = (a.res.find((x) => x.key === 'money') || { stock: 0 }).stock, rows = F.CEREMONIES;
    ask({ title: '举行大典', note: '下旨方行', verb: '拟入清册', asks: level(rows),
      say: (v) => { const cost = chosen(rows, v)[2]; return [[`约费${amt(cost)}${unit}，内帑今存${stockAmt(stock)}${unit}。`], cost > stock ? ['内帑不足。', true] : null, [`拟：${F.ceremonyText(v.v)}`]]; },
      run: (v) => { F.ceremonyDraft(v.v); toast(DRAFTED); } });
  }

  // 改制：一制一条，圈一条看所得与所费，卷尾推行
  function openReforms() {
    const list = F.reforms(), rows = h('div.fi-zhi'), foot = h('div.fi-zhi-foot');
    let on = null, j = null;
    const gain = (r) => [
      ...r.taxes.map((t) => (t.times === 0 ? `${t.name}尽免` : `${t.name}${t.times < 1 ? '减' : '加'}${cheng(Math.abs(t.times - 1))}`)),
      r.silver ? '赋役一概征银' : '', r.hidden ? `隐户${r.hidden < 0 ? '减' : '加'}${cheng(Math.abs(r.hidden))}` : '', r.births ? '丁口滋生加快' : '', words(r.effects)
    ].filter(Boolean).join('，');
    const draw = () => {
      replaceChildren(rows, list.map((r) => h('button.fi-zhi1' + (r === on ? '.on' : '') + (r.state ? '.done' : ''), { type: 'button', 'aria-pressed': r === on ? 'true' : 'false', onclick: () => { on = r === on ? null : r; draw(); } },
        h('b', h('span', r.name)), h('em', r.state === 'done' ? '已成' : r.state === 'going' ? `施行中，余${num(r.left)}月` : `${num(r.months)}月而成`),
        h('p', r.desc), r === on ? [h('p', `成后：${gain(r)}。`), r.after ? h('p', `${r.after}。`) : null] : null)));
      const short = on && on.need.filter((n) => n.short);
      replaceChildren(foot, !on ? h('p', '圈一条，看所得与所费')
        : on.state ? h('p', on.state === 'done' ? '此制已成' : '此制正在施行')
        : [h('p', `须${on.need.map((n) => `${n.name}${num(n.value)}`).join('、')}；施行期间，每月另耗月入之${cheng(0.08)}`, short.length ? h('span.hot', `。今${short.map((n) => n.name).join('、')}不足`) : null),
          short.length ? yapaiOff(`推行${on.name}`, `${short.map((n) => n.name).join('、')}不足`) : yapai(`推行${on.name}`, { onclick: () => {
            let r = null;
            try { r = F.enactReform(on.id); } catch (e) { toast(e.message); return; }
            toast(r && r.success ? `已颁行：${on.name}` : `未成：${(r && r.reason) || '缘由未详'}`);
            j.close('ok');
            render();
          } })]);
    };
    draw();
    j = juan({ title: '财政改制', width: '40rem', content: list.length ? rows : h('p.ce-unk', '无可行之制'), foot: list.length ? foot : null });
  }

  // ---------- 户口 ----------
  function sorted(list) {
    return list.slice().sort((a, b) => {
      if (sortKey === 'name') return sortDir * String(a.name).localeCompare(String(b.name), 'zh');
      const x = a[sortKey], y = b[sortKey];
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return sortDir * (x - y);
    });
  }
  function worstOf(list, key, dir) {
    const rows = list.filter((p) => p[key] != null && (dir < 0 || p[key] > 0));
    if (rows.length < 2 || rows.every((p) => p[key] === rows[0][key])) return null;   // 各省一样就没有谁最坏
    return rows.reduce((m, p) => (dir * p[key] > dir * m[key] ? p : m));
  }
  function goCircuit(p) {
    const id = F.provinceRegion ? F.provinceRegion(p.name) : null;
    if (!id || !onCircuit) { toast('此省未隶舆图省道'); return; }
    bk.close();
    onCircuit(id);
  }
  function renderCensus() {
    const c = F.census();
    const low = worstOf(c.provinces, 'minxin', -1), dirty = worstOf(c.provinces, 'lizhi', -1), fled = worstOf(c.provinces, 'fugitives', 1);
    const alert = [low && low.minxin < 60 ? ['民心最低', low, num(low.minxin)] : null, dirty && dirty.lizhi < 60 ? ['吏治最浊', dirty, num(dirty.lizhi)] : null, fled ? ['逃户最多', fled, amt(fled.fugitives, 2)] : null].filter(Boolean);
    replaceChildren(leftBody,
      h('section.fi-min', [['户', c.households], ['口', c.mouths], ['丁', c.ding], ['逃户', c.fugitives], ['隐户', c.hidden]].filter(([, v]) => v).map(([k, v]) => h('p', h('span', k), h('i'), h('b', hant(amt(v))))),
        h('small', [c.households && c.mouths ? `每户约${numDot(c.mouths / c.households)}口` : '', c.accuracy != null ? `黄册所载，约当实数${cheng(c.accuracy)}` : ''].filter(Boolean).join('；'))),
      alert.length ? h('section.fi-liu', h('h4', '告急之省'), alert.map(([k, p, v]) => h('button', { type: 'button', title: `${p.name}　翻通志`, onclick: () => goCircuit(p) }, h('span', k), h('b', provinceShort(p.name)), h('em.neg', v)))) : null);
    const max = Math.max(1, ...c.provinces.map((p) => p.mouths));
    const th = ([key, label]) => h('button.k-' + key + (sortKey === key ? '.on' : ''), { type: 'button', onclick: () => {
      if (sortKey === key) sortDir = -sortDir;
      else { sortKey = key; sortDir = key === 'name' || key === 'minxin' || key === 'lizhi' ? 1 : -1; }
      render();
    } }, label, sortKey === key ? h('i' + (sortDir < 0 ? '.dn' : '')) : null);
    const mood = (v) => h('span' + (v == null ? '.un' : v < 40 ? '.bad' : v < 60 ? '.mid' : ''), v == null ? '未核' : num(v));
    replaceChildren(right,
      h('header.fi-title', h('h3', '各省户口'), h('small', `${num(c.provinces.length)}省，合下辖府州之数`)),
      c.distorted || c.sealedMood ? h('p.fi-note', [c.distorted ? '户口皆据有司所奏，未经核实' : '', c.sealedMood ? '各省民心、吏治未经核实，不列，据奏之数见舆图分州' : ''].filter(Boolean).join('；')) : null,
      h('div.fi-prov', h('div.hd', CENSUS_COLS.map(th)),
        sorted(c.provinces).map((p) => h('div.row',
          h('button.n', { type: 'button', title: `${p.name}　翻通志`, onclick: () => goCircuit(p) }, provinceShort(p.name)),
          h('span.kou', { '--k': p.mouths / max }, amt(p.mouths)), h('span.k-households', amt(p.households, 2)), h('span.k-ding', amt(p.ding, 2)), h('span.k-fugitives', amt(p.fugitives, 2)), mood(p.minxin), mood(p.lizhi)))));
  }

  function show(which) {
    if (which) { tab = which; tabs.setValue(which); }
    turn();
    bk.open();
  }
  game.on('game:changed', () => { if (bk.opened) render(); });
  return { show, hide: bk.close, get opened() { return bk.opened; } };
}
