// 提纲：舆图右缘一笔笔刷进来的墨痕，一事一笔。元首看告急、行军的军与钉选之人；余者看所掌、所统、钉选与左近之人。
// 空的段不写，一段都没有就什么也不画。每段一笔题头，点了收起、再点展开（收着哪几段记在本机）；只有「告急」那一笔用朱。
// 一行里要紧的先说（朱字）：告急的由头、受阻、拖欠、人在诏狱；其后才是兵数、驻地、去处。舆图日日重画，没变的行不动，新到的才刷出来。
//   const t = createTigang({ onArmy(军键), onArmies(筛), onPerson(名), onCharge(所掌), point(军键 | '') 指到、离开一支军 });
//   t.el；t.paint({ self 本人之名（元首给空）, armies 本方诸军, people 钉选之人, hearts 见不见人心, charges 所掌, near 左近之人 })
import { h, replaceChildren } from '../core/dom.js';
import { num } from '../core/numerals.js';
import { markOf } from './mapmarks.js';

const KEY = 'tm_ui_tigang';
const MARK = { region: '地', circuit: '道', army: '兵', office: '署', household: '家' };
const PLIGHT = new Set(['诏狱', '流放', '逃亡', '密谋']), AWAY = new Set(['赴任', '在途', '丁忧', '致仕']);
const dot = (list) => list.filter(Boolean).join(' · ');

// 行军这一句：受阻的说停在哪；逐块走的说还须几日，旧令说余几回合
function road(m) {
  if (!m) return '';
  if (m.blocked) return `停在${m.blocked.at}外`;
  const left = m.days != null ? (m.days > 0 ? `还须${num(Math.ceil(m.days))}日` : '今日可到') : m.total > m.progress ? `余${num(m.total - m.progress)}回合` : '';
  return [`趋${m.to || '他处'}`, left].filter(Boolean).join('，');
}
const plightOf = (a) => [...(a.alarms || []), a.march && a.march.blocked ? `为${a.march.blocked.army}所阻` : '', a.arrears >= 3 ? `欠饷${num(a.arrears)}月` : ''].filter(Boolean);

export function createTigang({ onArmy, onArmies, onPerson, onCharge, point = () => {} }) {
  const el = h('aside.hm-outline', { 'aria-label': '提纲' });
  let folded = new Set(), data = {}, all = '';   // all：「余几人」点开、全列着的那一段
  try { folded = new Set((localStorage.getItem(KEY) || '').split(',').filter(Boolean)); } catch (_e) { /* 读不出就都展着 */ }

  // ---------- 一行一事 ----------
  // 军：番号左边小字写主将（写成一句说明的，如「诸路帅臣」「某某节制」，去掉括号照写；本人自己带的不写）
  const armyRow = (a, brief = false) => ({ key: `军${a.key}`, mark: markOf(a), vacant: a.vacant, name: a.name, of: a.vacant ? '缺帅' : a.commander === data.self ? '' : a.commander.replace(/^[（(](.*)[）)]$/, '$1'), plight: plightOf(a),
    rest: brief && a.march && !a.march.blocked ? road(a.march) : dot([`${num(a.soldiers)}人`, a.march ? road(a.march) : a.location]), army: a.key, go: () => onArmy(a.key) });
  const office = (p) => (p.office || '').replace(/[（(][^（()）]{7,}[）)]/g, '');      // 职名后头长长一段括注（谁实掌其印之类）归人物窗说
  const personRow = (p, rest) => ({ key: `人${p.id ?? p.name}`, face: p, name: p.name, plight: (p.states || []).filter((s) => PLIGHT.has(s)), rest, person: p.name, go: () => onPerson(p.name) });
  function chargeRow(c) {
    const row = { key: `掌${c.kind}${c.key || c.name}`, mark: MARK[c.kind] || '掌', name: c.name.replace(/(承宣)?布政使司$/, ''), plight: [], rest: '', go: () => onCharge(c) };
    const a = c.kind === 'army' && data.armies.find((x) => x.key === c.key);
    if (a) return { ...armyRow(a), key: row.key, go: row.go };
    const band = c.band || [], folk = band.find((b) => b.k === '户口');
    return { ...row, plight: band.filter((b) => b.warn).map((b) => b.k + (b.sub || '')),
      rest: c.kind === 'army' ? `${num(c.soldiers)}人` : c.kind === 'office' ? (c.staff != null ? `在任${num(c.staff)}人` : c.title || '') : folk && folk.v ? `户口${num(folk.v)}` : '' };
  }

  // ---------- 几段：键、题、几行、至多列几行、列不下的归谁 ----------
  function sections() {
    const { self = '', armies = [], people = [], charges = [], near = [], hearts = false } = data;
    const heavy = (a, b) => (b.grave || 0) - (a.grave || 0) || b.soldiers - a.soldiers;
    const pins = { key: 'pins', title: '钉选', most: 8, rows: people.map((p) => personRow(p, dot([(p.states || []).find((s) => AWAY.has(s)), office(p), hearts && p.loyalty != null ? `忠${num(p.loyalty)}` : '']))) };
    if (!self) return [
      { key: 'hot', title: '告急', zhu: true, most: 4, sift: 'hot', rows: armies.filter((a) => a.hot).sort(heavy).map((a) => armyRow(a)) },
      { key: 'march', title: '行军', most: 4, sift: 'march', rows: armies.filter((a) => a.march && !a.hot).map((a) => armyRow(a, true)) },
      pins];
    return [
      { key: 'charge', title: '所掌', most: 8, rows: charges.map(chargeRow) },
      { key: 'own', title: '所统', most: 5, rows: charges.some((c) => c.kind === 'army') ? [] : armies.filter((a) => a.commander === self).sort(heavy).map((a) => armyRow(a)) },
      pins,
      { key: 'near', title: '左近', most: 5, rows: near.map((p) => personRow(p, dot([office(p), p.rank && p.rank.label]))) }];
  }

  // ---------- 画 ----------
  let kept = new Map(), fresh = 0, pointed = '';
  function keep(next, key, make) {
    let r = kept.get(key);
    if (!r) {
      r = make();
      r.el.classList.add('xin');                 // 新到的一笔刷出来，刷完就静
      r.el.style.setProperty('--i', String(fresh++));
      r.el.addEventListener('animationend', () => r.el.classList.remove('xin'), { once: true });
    }
    next.set(key, r);
    return r;
  }
  const faceOf = (p) => h('i.tg-face', p.portrait ? h('img', { src: p.portrait, alt: '', decoding: 'async', onerror: (e) => e.target.remove() }) : null, [...(p.name || '？')][0]);
  function rowOf(next, sec, it) {
    const r = keep(next, `${sec}·${it.key}`, () => {            // 键带上段：一个人可以既钉选、又在左近
      const s = {};
      s.el = h('button.tg-r', { type: 'button', onclick: () => s.it.go(), onpointerenter: () => aim(s), onpointerleave: () => aim(null), onfocus: () => aim(s), onblur: () => aim(null) });
      return s;
    });
    r.it = it;
    const sig = JSON.stringify([it.name, it.of, it.mark, it.vacant, it.plight, it.rest, it.face && it.face.portrait]);
    if (sig !== r.sig) {
      r.sig = sig;
      if (it.person) r.el.dataset.person = it.person;
      replaceChildren(r.el, h('b', it.of ? h('span', it.of) : null, it.name), h('small', it.plight.map((t) => h('em', t)), it.rest), it.face ? faceOf(it.face) : h('i.tg-z' + (it.vacant ? '.vacant' : ''), it.mark));
    }
    return r.el;
  }
  function aim(s) {
    const key = (s && s.it.army) || '';
    if (key !== pointed) { pointed = key; point(key); }
  }
  // 挪到该在的位置：本来就在的不动（挪动会丢了悬停、焦点）
  const seat = (box, els) => {
    els.forEach((e, i) => { if (box.children[i] !== e) box.insertBefore(e, box.children[i] || null); });
    while (box.children.length > els.length) box.children[els.length].remove();
  };
  function draw() {
    const next = new Map();
    fresh = 0;
    seat(el, sections().filter((s) => s.rows.length).map((s) => {
      const shut = folded.has(s.key), n = s.rows.length;
      const box = kept.get(s.key) || { el: h('section.tg' + (s.zhu ? '.zhu' : ''), { dataset: { key: s.key } }) };
      next.set(s.key, box);
      const head = keep(next, `${s.key}题`, () => { const b = h('b', s.title), span = h('span'); return { span, el: h('button.tg-t', { type: 'button', onclick: () => fold(s.key) }, h('i', { 'aria-hidden': 'true' }), b, span) }; });
      if (head.span.textContent !== num(n)) head.span.textContent = num(n);
      head.el.setAttribute('aria-expanded', String(!shut));
      // 只多一行就索性列上：写「余一」也占一行
      const some = all === s.key || n <= s.most + 1 ? s.rows : s.rows.slice(0, s.most);
      const more = !shut && (n > some.length || all === s.key) && keep(next, `${s.key}余`, () => ({ el: h('button.tg-m', { type: 'button', onclick: () => (s.sift ? onArmies(s.sift) : spread(s.key)) }) })).el;
      if (more) more.textContent = all === s.key ? '收起' : `余${num(n - some.length)}${s.sift || s.key === 'own' ? '支' : s.key === 'charge' ? '处' : '人'}`;
      seat(box.el, [head.el, ...(shut ? [] : some.map((it) => rowOf(next, s.key, it))), ...(more ? [more] : [])]);
      return box.el;
    }));
    kept = next;
    if (pointed && ![...next.values()].some((r) => r.it && r.it.army === pointed)) aim(null);   // 指着的那一行撤了
  }
  function fold(key) {
    if (!folded.delete(key)) folded.add(key);
    try { localStorage.setItem(KEY, [...folded].join(',')); } catch (_e) { /* 存不下就只这一回 */ }
    draw();
  }
  function spread(key) { all = all === key ? '' : key; draw(); }
  return { el, paint(d) { data = d; draw(); } };
}
