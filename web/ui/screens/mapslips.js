// 舆图上的纸——旧时舆图上贴着一条条小签（贴说），写地名、隶属与要紧的数。这里照那样子做四件：
//   浮签 .map-tip       指针停在一处上片刻即出，跟着指针走，不接点击。竖写：地名一行，隶属、看法读数、人数各一行；签头一段是其国在图上的颜色
//   图说 .map-card      点一处，那条签就地往左展成一叶：右首竖题地名，往左一栏一项（户口、实征、驻军、民心、吏治），其下谁在治理、此地几人，
//                       末一行翻哪本志、此地能办什么。镜头挪动时跟着那一处走，那一处出了画面就收起
//   可为单              右键一处：观、令两栏（kit 的 kewei）
//   点选条 .map-pickbar 为一支军在图上择去处时，写明在做什么、怎么作罢
// 所知之律（knows、opens）、身份（role）、翻哪扇窗（open）由书案定（desk.js）。类名 map-tip、map-card、map-pickbar 与 .hide 工具走查在认，别改。
import { h, replaceChildren } from '../core/dom.js';
import { num, numeralStyle, about, roundSig } from '../core/numerals.js';
import { hant } from '../core/hant.js';
import { kewei } from '../kit/index.js';
import { BAND_VOL } from './fangzhi.js';

// 竖行里的阿拉伯数字（记数设成阿拉伯数字时才有）：横着写成一小截，不一位一位往下摞
const up = (s) => String(s ?? '').split(/([−\d.,%]+)/).map((t, i) => (i % 2 ? h('span.ts-d', t) : t));
const T = (s) => up(s ? hant(String(s)) : '');
// 带正负的数：负九十五；阿拉伯记数写 −95
export const signed = (v) => `${v < 0 ? (numeralStyle() === 'arabic' ? '−' : '负') : ''}${num(Math.abs(v))}`;
const big = (v) => num(Math.abs(v) >= 1e4 ? roundSig(v, 3) : Math.round(v));   // 只看个大数：三位有效

// 方志读数带的一格 → 图说的一栏 { k, v, note, warn, nil }。民心、吏治大字写等第、小字写数（吏治那个数是浊度，越高越差，写明「浊」）；
// rough：所掌之外只知大略，数冠「约」、等第照写（与方志窗同一条律）
export function lanOf(x, rough = false) {
  const graded = (x.k === '民心' || x.k === '吏治') && x.sub;
  if (rough) return { k: x.k, v: graded ? x.sub : about(x.v), note: '大略' };
  const told = x.reported ? '据奏' : '';
  if (graded) return { k: x.k, v: x.sub, note: told || (x.k === '吏治' ? `浊${num(x.v)}` : num(x.v)), warn: !!x.warn };
  return x.v ? { k: x.k, v: big(x.v), note: told, warn: !!x.warn } : { k: x.k, v: '无', note: told, nil: true };
}

// 主键按下、原处松开，才算点了一下：拖着走的是挪图；右键另出可为单（有的系统按下就出单，松手那一下若也算点，图说就垫在单子底下）
export function onTap(el, fn) {
  let down = null;
  el.addEventListener('pointerdown', (ev) => { down = ev.button ? null : [ev.clientX, ev.clientY]; });
  el.addEventListener('pointerup', (ev) => { const d = down; down = null; if (d && Math.hypot(ev.clientX - d[0], ev.clientY - d[1]) <= 5) fn(ev); });
}

const ACT_NOTE = { 安民: '拟一条安民之策入议事清册', 巡按: '拟遣员巡按此地入议事清册', 调粮: '拟调粮接济入议事清册', 拟诏: '就此地拟一条入议事清册' };
const EDGE = 12, FAR = 160;   // 离画面边至少十二像素；那一处出画面过一百六十像素，图说收起

// map：舆图；game：取数。regionAt(下标)、realmName(势力)、isSeat(地名) 查舆图上那份名册；lensOf(府州) 是当前看法在此的读数 { label, mark, score, color }；
// knows({ region | circuit }) → 'full' | 'rough'，opens(门类) 按衙门所司可见；role() 见 desk.js；open 是翻窗、挪镜头的那几下；onShut 图说自己收起时知会一声
export function createMapSlips({ map, game, regionAt, realmName, isSeat, lensOf, knows, opens, role, channel, open, toast, onShut = () => {} }) {
  const tip = h('div.map-tip.hide');
  const card = h('div.map-card.hide', { role: 'dialog' });
  const bar = h('div.map-pickbar.hide');

  // ==================== 写什么 ====================
  const seen = (fn) => { try { return fn(); } catch (_e) { return null; } };   // 一时取不到（刚易主、册子未备）就少写几栏
  const hueOf = (r) => (r.faction && map.realmColorOf(r.faction)) || 'transparent';
  const folkOf = (r) => seen(() => game.fangzhi.folkCount(r.id)) || 0;
  const spread = (g) => `${num(g.regions.length)}府州`;
  const daoOf = (g) => (g.tier === 'realm' && g.circuits > 1 ? `${num(g.circuits)}道` : '');
  // 隶属，一层层往上：上隶之府、省道、国。与地名相同的不重写；省道名里已带着国名的（「后金（盛京辽沈）」）不再写国
  const under = (r) => { const c = r.circuit || '', f = realmName(r.faction) || '无主之地'; return [r.parent, c, c.startsWith(f) ? '' : f].filter((s, i, a) => s && s !== r.name && a.indexOf(s) === i); };
  const stance = (f) => (!f || f.mine ? '' : f.score == null ? f.attitude : `亲疏${signed(f.score)}`);
  const act = (name, run) => (k) => { try { if (run(k)) toast(`${name}·${k}，已拟入议事清册`); } catch (e) { toast(String((e && e.message) || e)); } };

  // 指着的那一处：府州写隶属、看法读数、此地几人；省道写首府；一国写首领、亲疏。一行里几截的写成数组
  function tipOf(r) {
    const g = r.group;
    if (g && g.tier === 'realm') {
      const f = seen(() => game.realm.brief(g.faction));
      return { name: g.name, lines: [f && f.leader && ['首领', f.leader], daoOf(g) + spread(g), stance(f)] };
    }
    if (g && g.tier === 'circuit') {
      const seat = g.regions.map(regionAt).find((x) => x && isSeat(x.name));
      return { name: g.name, lines: [realmName(r.faction), seat && ['首府', seat.name], spread(g)] };
    }
    const n = folkOf(r);
    return { name: r.name, lines: [under(r)], lens: lensOf(r), folk: n ? `此地${num(n)}人` : '' };
  }

  // 点开的一叶。cols：一栏一项；news：灾、事（朱字的是坏事）；people：谁在治理；folk：此地几人；books：翻哪本志；acts：能办什么
  function leafOf(r) {
    const g = r.group, R = role();
    const actsOf = (list, run) => (R.sovereign && !R.ro ? (list || []).map((k) => ({ label: k, note: ACT_NOTE[k], run: () => run(k) })) : []);
    if (g && g.tier === 'realm') {
      const f = seen(() => game.realm.brief(g.faction));
      return {
        name: g.name, of: [f && f.type],
        cols: [{ k: '疆域', v: spread(g), note: daoOf(g) }, ...(f ? [f.soldiers ? { k: '总兵', v: big(f.soldiers) } : null, f.folk ? { k: '户口', v: big(f.folk) } : null, f.strength ? { k: '实力', v: num(f.strength), note: `天下第${num(f.rank)}` } : null,
          f.mine ? null : f.score == null ? (f.attitude ? { k: '态度', v: f.attitude, warn: f.hostile } : null) : { k: '亲疏', v: signed(f.score), warn: f.hostile }] : [])],
        people: f && f.leader ? [{ label: '首领', name: f.leader, run: f.known ? () => open.person(f.leader) : null }] : [],
        books: [{ label: '势力', run: () => open.realm(g.faction) }, { label: '推近', title: '镜头推近，看省道', run: () => open.near(r, 1000) }]
      };
    }
    if (g && g.tier === 'circuit') {
      const c = seen(() => game.fangzhi.circuit(r.id)), o = c && c.official, rough = !!c && knows({ circuit: c.key }) === 'rough';
      return {
        name: g.name, of: [realmName(r.faction), spread(g)], cols: c ? c.band.map((x) => lanOf(x, rough)) : [],
        people: [o ? { label: o.role, name: o.who, run: o.isChar ? () => open.person(o.who) : null } : null, c && c.capital ? { label: '治所', name: c.capital.name, place: true, run: () => open.region(c.capital.id) } : null],
        books: [{ label: '通志', run: () => open.circuit(r.id) }, { label: '推近', title: '镜头推近，看府州', run: () => open.near(r, 430) }],
        acts: actsOf(c && c.acts, act(g.name, (k) => game.fangzhi.circuitAct(c.key, k)))
      };
    }
    const d = seen(() => game.fangzhi.region(r.id)), hd = (d && d.head) || {}, rough = knows({ region: r.id }) === 'rough', n = folkOf(r), gov = hd.governor, sup = hd.superior;
    return {
      name: r.name, of: [...under(r), hd.terrain || r.terrain], lens: lensOf(r),
      cols: d ? d.band.map((x) => lanOf(x, rough && !opens(BAND_VOL[x.k]))) : [],
      news: (hd.status || []).slice(0, 3).map((s) => ({ text: s.name + (s.left == null ? '' : `余${num(s.left)}${s.unit || '回合'}`), bad: s.tone === 'bad', title: [s.desc, ...(s.effects || [])].filter(Boolean).join('，') })),
      people: [gov && (gov.isChar || gov.vacant) ? { label: gov.office, name: gov.isChar ? gov.name : '出缺', bad: gov.vacant, run: gov.isChar ? () => open.person(gov.name) : null } : null,
        sup ? { label: sup.role, name: sup.who, run: sup.isChar ? () => open.person(sup.who) : null } : null],
      folk: n ? { text: `此地${num(n)}人`, run: () => open.people(r.id) } : null,
      books: [{ label: '方志', run: () => open.region(r.id) }, r.circuit ? { label: '通志', title: r.circuit, run: () => open.circuit(r.id) } : null],
      acts: actsOf(d && d.acts, act(r.name, (k) => game.fangzhi.act(r.id, k)))
    };
  }

  // 右键一处
  function menu(r, x, y) {
    const R = role();
    const groups = [{ label: '观', items: [{ label: '展方志', onclick: () => open.region(r.id) }, r.circuit ? { label: '展通志', note: r.circuit, onclick: () => open.circuit(r.id) } : null, { label: '镜头移至此地', onclick: () => open.near(r) }].filter(Boolean) }];
    if (R.sovereign) {
      const d = seen(() => game.fangzhi.region(r.id)), own = !!d && d.acts.length > 0, run = act(r.name, (k) => game.fangzhi.act(r.id, k));
      groups.push({ label: channel('ling'), items: (own ? d.acts : Object.keys(ACT_NOTE)).map((k) => ({ label: k, note: ACT_NOTE[k], off: R.ro || (own ? '' : '非本方州县'), onclick: () => run(k) })) });
    } else if (R.own(r.id)) {
      // 所掌之外与身份无涉，不列
      groups.push({ label: channel('ling'), items: (R.acts.own || []).map(([label, note]) => ({ label, note, off: R.off, onclick: () => {} })) });
      if (R.acts.tour) groups.push({ label: channel('xing'), items: [{ label: R.acts.tour[0], note: R.acts.tour[1], off: R.off, onclick: () => {} }] });
    }
    kewei({ title: r.name, sub: under(r).join(' · '), x, y, groups });
  }

  // ==================== 怎么摆 ====================
  // 浮签、图说都落在指针左下，右缘挨着那一处：点下去，签在原地往左展开；左边放不下才换到右边
  const beside = (x, w) => (x - 16 - w < 8 ? x + 22 : x - 16 - w);
  const title = (name) => h('b', { '--n': [...name].length }, up(name));
  const parts = (s) => [s].flat().filter(Boolean).map((t) => h('span', up(t)));
  let ptr = [0, 0];
  const put = (spec, l = spec.lens) => {
    tip.style.setProperty('--hue', spec.hue);
    replaceChildren(tip, title(spec.name), spec.lines.filter((s) => s && s.length).map((s) => h('small', parts(s))),
      l ? h('small.ts-lens', h('i', { style: { background: l.color || 'transparent' } }), parts([l.label, l.mark, l.score == null ? '' : num(l.score)])) : null,
      spec.folk ? h('small.tip-folk', up(spec.folk)) : null);
    tip.classList.remove('hide');
    moveTip();
  };
  const showTip = (r) => put({ ...tipOf(r), hue: hueOf(r) });
  // 为一支军择去处时：往哪儿、走几程、几日到；走不到的写缘由
  const showWay = (r, p) => put({ name: `往${r.name}`, hue: hueOf(r), lines: !p ? [] : p.ok ? [`经${num(p.path.length - 1)}程`, `${num(p.km)}公里`, `约${num(p.days)}日（${num(p.turns)}回合）`] : [p.here ? '此军已驻于此' : p.reason] });
  function moveTip(x = ptr[0], y = ptr[1]) {
    ptr = [x, y];
    if (tip.classList.contains('hide')) return;
    const b = tip.getBoundingClientRect(), y0 = Math.max(8, Math.min(map.size.h - b.height - 8, y + 18));
    tip.style.transform = `translate(${beside(x, b.width).toFixed(0)}px, ${y0.toFixed(0)}px)`;
  }
  const hideTip = () => tip.classList.add('hide');

  let at = null, last = '';
  const lan = (c) => h('p.ts-lan' + (c.warn ? '.warn' : '') + (c.nil ? '.nil' : ''), h('em', T(c.k)), h('span', T(c.v)), c.note ? h('small', T(c.note)) : null);
  // 写上去；字没变就不重写（函数不进签名），免得正要点的钮被换掉
  function draw(r) {
    const s = leafOf(r), sig = JSON.stringify(s);
    if (at && at.sig === sig) return sig;
    const list = (a) => (a || []).filter(Boolean), l = s.lens;
    const cols = list(s.cols).filter((c) => !l || c.v !== l.mark || c.note !== num(l.score));   // 民情一法与民心一栏说的是同一个数：只写看法那一栏
    const go = (fn) => (e) => { e.stopPropagation(); hideCard(); fn(); };
    const news = list(s.news).map((n) => h('span.ts-news' + (n.bad ? '.bad' : ''), { title: n.title || null }, n.text));
    const people = list(s.people).map((p) => h('span' + (p.bad ? '.bad' : ''), h('small', p.label), p.run ? h('a', { dataset: p.place ? {} : { person: p.name }, onclick: go(p.run) }, p.name) : h('i', p.name)));
    const folk = s.folk ? h('a.card-folk', { title: '翻到此地人物', onclick: go(s.folk.run) }, s.folk.text) : null;
    const books = list(s.books).map((b) => h('button.q-yapai', { type: 'button', title: b.title || null, onclick: go(b.run) }, b.label));
    const acts = list(s.acts).map((a) => h('button', { type: 'button', title: a.note || null, onclick: go(a.run) }, a.label));
    card.style.setProperty('--hue', hueOf(r));
    card.setAttribute('aria-label', s.name);
    replaceChildren(card,
      h('div.ts-ye', h('p.ts-ti', title(s.name)), h('p.ts-of', parts(s.of)),
        l ? h('p.ts-lan.lens', { '--dye': l.color || 'transparent' }, h('em', T(l.label)), h('span', T(l.mark)), l.score == null ? null : h('small', T(num(l.score)))) : null, cols.map(lan)),
      news.length || people.length || folk ? h('div.ts-ren', news, people, folk) : null,
      h('footer', books, acts.length ? h('span.ts-acts', h('small', '拟议'), acts) : null));
    return sig;
  }
  // r：图上那一处（map.pickScreen 给的；group 是它所在的省道、一国，spot 是指着的那一点）；(x, y) 指针在哪儿
  function showCard(r, x, y) {
    hideTip();
    hideCard();
    const sig = draw(r), spot = r.spot || r.center;
    void card.offsetWidth;                       // 换了一处：再展一回
    card.classList.remove('hide');
    const b = card.getBoundingClientRect(), [sx, sy] = map.worldToScreen(spot[0], spot[1]);
    at = { r, sig, spot, dx: beside(x, b.width) - sx, dy: y + 18 - sy, w: b.width, h: b.height };
    follow();
    // 省道分组是懒建的：没建好时读数先空着，建好了补上
    if (r.group && r.group.tier === 'circuit' && !game.fangzhi.circuitsReady()) game.fangzhi.ensureCircuits().then((ok) => ok && at && at.r === r && again(), () => {});
  }
  // 时日走着，那一处的数变了：原处重写，不再展一回
  function again() {
    if (!at) return;
    at.sig = draw(at.r);
    const b = card.getBoundingClientRect();
    at.w = b.width; at.h = b.height;
    follow();
  }
  // 每帧：指着的那一点在画面上挪到哪儿，图说跟到哪儿；挪到边上就贴着边，那一点走远了便收起
  function follow() {
    if (!at) return;
    const { w: W, h: H } = map.size, [sx, sy, behind] = map.worldToScreen(at.spot[0], at.spot[1]);
    if (behind || sx < -FAR || sy < -FAR || sx > W + FAR || sy > H + FAR) { hideCard(); onShut(); return; }
    const x = Math.max(EDGE, Math.min(W - at.w - EDGE, sx + at.dx)), y = Math.max(EDGE, Math.min(H - at.h - EDGE, sy + at.dy));
    const t = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    if (t !== last) card.style.transform = last = t;
  }
  function hideCard() {
    at = null;
    card.classList.add('hide');
  }
  map.onFrame(follow);

  // 点选条：{ head, note, acts: [{ label, run }] }，给 null 收起；两边的窗之间露着 [左, 右] 那一段，条子摆在它正中
  function pick(spec, [l, r] = [0, map.size.w]) {
    bar.classList.toggle('hide', !spec);
    if (!spec) return;
    replaceChildren(bar, h('b', spec.head), h('span', spec.note), spec.acts.map((a) => h('button.q-yapai', { type: 'button', onclick: a.run }, a.label)));
    bar.style.left = `${Math.round((l + r) / 2)}px`;
    bar.style.maxWidth = `${Math.round(r - l - 2 * EDGE)}px`;
  }

  return {
    els: [card, tip, bar], showTip, showWay, moveTip, hideTip, showCard, again, hideCard, menu, pick,
    get tipShown() { return !tip.classList.contains('hide'); },
    get cardShown() { return !!at; }
  };
}
