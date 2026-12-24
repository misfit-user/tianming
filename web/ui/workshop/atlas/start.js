// 剧本工坊 · 舆图章的「照旧图起」：空图上借一卷现成的州县起头，不劳国师。
// 摊开一卷有图的（官方的几卷，或架上自己的别卷），替各方在图上点一处治所，旧地当场归离得最近的一方；远近合意了，铺上——一笔写进，撤得回来。
// 看的是底图，写的是本卷：没铺上之前，稿子一个字也没动。认都城、分地、编名单都由引擎算（adapter 的 borrow()）。
import { h } from '../../core/dom.js';
import * as eng from '../../adapter/workshop-atlas.js';
import { mapLibrary, nearest } from '../../adapter/workshop-maps.js';
import { startDate } from '../model/glance.js';
import { cnInt } from '../model/idea.js';
import { splitName } from '../views/cover.js';
import { wan } from '../views/fields.js';
import { field, noteIn, fromRoster } from './form.js';
import { HEART } from './land.js';

const NEAR = 100, FAR = 2000;   // 每方管得到多远，尺子的两头（千米）
const STEP_MS = 70;             // 拉着尺子：停一停再重分
const msg = (err) => String((err && err.message) || err || '未知的错');
const book = (row) => splitName(row.name)[0] || row.name;
// 写着的口数：30000000、3000万、1.2亿、三千二百万都认。空着是 0，念不出是 NaN
const readPeople = (t) => { const s = t.replace(/[,，\s口]/g, ''), m = /^(\d+(?:\.\d+)?)(万|亿)?$/.exec(s); return !s ? 0 : m ? Math.round(Number(m[1]) * ({ 万: 1e4, 亿: 1e8 }[m[2]] || 1)) : cnInt(s); };

// host：{ st, view, edit(command, label), fail(text), paint(refit), sheet(), go(…), factions(), dye(f), notice(text, tone), dissolve(), focusMap(), path(label, back, note), except()（眼下是哪一卷） }
// 开着时 st.start：{ list（能借的几卷）, row（借着哪一卷）, base、from（那一卷与它的索引）, souls（各处多少口）, places（寻地名的单子）,
//   seats（势力编号 → 底图地块编号）, spots（势力编号 → 人点的那一处的经纬，说了不给地的是 null）, at（正替谁点）, reach（人定的远近，0 照疏密定）, got（眼下用的远近）, people（全图共多少口，0 照底图）,
//   owners（底图地块下标 → 势力编号）, tally（势力编号 → { n, people }）, sc、idx（没写时的样子）, busy（展开、铺上：正忙着什么）, err, want（正展开哪一卷）, past（一步一步怎么点过来的） }
export function createStart(host) {
  const { st, view } = host;
  const maps = mapLibrary(() => host.except());
  let timer = 0, escAt = 0, notes = new Map();   // notes：签上各方那一格「几处、多少口」，拉尺子时当场改

  const facOf = (id) => (id ? host.factions().find((f) => f.id === id) || null : null);
  const cellOf = (id) => (st.start.from.byId.get(id) || [])[0] || null;
  const holder = (id) => ([...st.start.seats].find(([, v]) => v === id) || [''])[0];
  const placed = () => [...st.start.seats].map(([ownerId, id]) => ({ ownerId, id }));
  // 还没点的：没有治所，也没说过不给它地
  const waits = (f) => !st.start.seats.has(f.id) && st.start.spots.get(f.id) !== null;
  // 下一个还没点的：从这一方往后寻，寻到头再从头来
  function next(from = '') {
    const list = host.factions(), i = list.findIndex((f) => f.id === from);
    const f = list.slice(i + 1).concat(list.slice(0, i + 1)).find(waits);
    return f ? f.id : '';
  }

  // ---------- 展开、收起 ----------
  function open() {
    st.start = { list: null, row: null, want: null, base: null, from: null, souls: null, places: [], seats: new Map(), spots: new Map(), at: '', reach: 0, got: 0, people: 0, owners: new Map(), tally: new Map(), sc: null, idx: null, busy: '', err: '', past: [] };
    st.layer = 'land';
    host.fail('');
    host.focusMap();
    return spread('');
  }
  // 展开哪一卷作底（key 空着：挑开局的年份最近的一卷）。人点过的治所跟着经纬走，看着哪儿还看着哪儿；没点过的，底图上认得出它写着的都城，就先摆在那儿
  async function spread(key) {
    const s = st.start, tag = s.tag = {}, live = () => st.start === s && s.tag === tag;
    Object.assign(s, { busy: '正在展开底图……', err: '' });
    host.paint(false);
    try {
      if (!s.list) s.list = await maps.shelf();
      if (!live()) return;
      const row = key ? s.list.find((r) => r.key === key) : nearest(s.list, startDate(st.doc.scenario).year);
      if (!row) throw new Error('架上没有带舆图的剧本可借');
      Object.assign(s, { want: row, busy: '正在展开《' + book(row) + '》的图……' });
      host.sheet();
      await new Promise((r) => { setTimeout(r, 30); });   // 先让这句话显出来
      const base = (await maps.take(row.key)).scenario;
      if (!live()) return;
      const b = eng.borrow(), from = eng.index(base), seats = new Map(), taken = new Set();
      const sit = (id, c) => { if (c && !seats.has(id) && !taken.has(c.id)) { seats.set(id, c.id); taken.add(c.id); } };
      b.divide(from, []);   // 没有经纬的图借不了：这一步就说出来，手上那幅不丢
      for (const [id, at] of s.spots) if (at) sit(id, b.seatAt(from, at));
      for (const f of host.factions()) if (!s.spots.has(f.id)) sit(f.id, b.seatOf(from, b.capitalOf(f.f)));
      const [l, t, r, d] = (s.from && view.sight()) || [], eye = s.from ? [eng.lonLatAt(s.from, [l, t]), eng.lonLatAt(s.from, [r, d])] : null;
      Object.assign(s, { row, base, from, seats, souls: b.peopleOf(base, from), busy: '', past: [],
        places: from.cells.map((c) => ({ v: c.id, name: c.label, note: c.slice.label, more: (Array.isArray(c.r.aliases) ? c.r.aliases : []).join(' ') })) });
      s.at = next();
      recount();
      host.paint(true);
      const far = [...seats.values()].map((id) => b.lonLatOf(from, cellOf(id))).some(([x, y]) => x < HEART[0][0] || x > HEART[1][0] || y > HEART[0][1] || y < HEART[1][1]);
      if (!eye && far && seats.size > 1) view.fit([...seats.values()].map((id) => s.idx.byId.get(id)[0]));   // 几方的都城远在别处：照它们摆
      else view.look((eye || HEART).flatMap((p) => eng.pointAt(s.idx, p)));
    } catch (err) {
      if (!live()) return;
      Object.assign(s, { busy: '', err: msg(err) });
      host.paint(false);
    }
  }
  function drop() { clearTimeout(timer); st.start = null; notes = new Map(); }
  function close() { drop(); host.fail(''); host.paint(true); }
  // 稿子变了：图上有了地（国师铺了一幅、撤销撤回来一幅），这份草稿作废；势力添了、去了，跟着改
  function follow() {
    const s = st.start;
    if (!s) return;
    if (st.idx.cells.length) { drop(); return; }
    const live = new Set(host.factions().map((f) => f.id));
    for (const id of [...s.seats.keys()]) if (!live.has(id)) { s.seats.delete(id); s.spots.delete(id); }
    if (!s.from) return;
    if (!live.has(s.at)) s.at = next();
    recount();
  }

  // ---------- 点治所、定远近 ----------
  const keep = () => { const s = st.start; s.past.push({ seats: new Map(s.seats), spots: new Map(s.spots), at: s.at, reach: s.reach, people: s.people }); };
  function back() {
    const was = st.start.past.pop();
    if (!was) return;
    Object.assign(st.start, was);
    recount();
    host.paint(false);
  }
  // 照眼下的治所与远近，把底图的地分一遍；看着的那幅图跟着换
  function recount() {
    const s = st.start, b = eng.borrow(), got = b.divide(s.from, placed(), { reach: s.reach || undefined });
    Object.assign(s, { owners: got.owners, got: got.reach, tally: new Map(), sc: b.mock(st.doc.scenario, s.from, got.owners) });
    s.idx = eng.index(s.sc, 'map');
    for (const [i, id] of got.owners) {
      const t = s.tally.get(id) || { n: 0, people: 0 };
      t.n++;
      t.people += s.souls.get(i) || 0;
      s.tally.set(id, t);
    }
  }
  const total = () => [...st.start.tally.values()].reduce((n, t) => n + t.people, 0);
  // 这一方分得几处、多少口（说了全图共多少的，照那个数摊）
  function share(id) {
    const s = st.start, t = s.tally.get(id), all = total();
    return t ? t.n + ' 处' + (t.people ? ' · ' + wan(s.people ? (t.people * s.people) / all : t.people) + '口' : '') : '没有地';
  }
  function seat(id, cell) {
    const s = st.start, held = holder(cell);
    if (held && held !== id) { host.notice('「' + cellOf(cell).label + '」已是「' + facOf(held).name + '」的治所', 'warn'); return; }
    if (!held) { keep(); s.seats.set(id, cell); s.spots.set(id, eng.borrow().lonLatOf(s.from, cellOf(cell))); }
    s.at = next(id);
    if (!held) recount();
    host.paint(false);
  }
  function clear(id) { keep(); st.start.seats.delete(id); st.start.spots.set(id, null); recount(); host.paint(false); }
  // 点名替谁点：已有治所的，把那一处挪进眼里
  function take(id) {
    const s = st.start, c = s.seats.has(id) && s.idx && s.idx.byId.get(s.seats.get(id))[0];
    s.at = s.at === id && c ? '' : id;
    host.paint(false);
    if (c && s.at) view.reveal(c);
  }
  // 图上点一处：正替谁点，就作谁的治所；没有正点着的，点哪一方的地，就搬哪一方
  function choose(c) {
    const s = st.start;
    if (!s.idx || s.busy) return;
    if (s.at) seat(s.at, c.id);
    else if (facOf(c.owner)) take(c.owner);
    else host.notice('这一处还没归哪一方：先在签上点一方，再点它的治所');
  }
  function reach(km) {
    const s = st.start;
    if (!s.ruling) { keep(); s.ruling = true; }   // 拉一回尺子算一步
    s.reach = km;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!st.start) return;
      recount();
      host.paint(false);
      for (const [id, small] of notes) small.textContent = share(id);
    }, STEP_MS);
  }
  function settle() { if (st.start) { st.start.ruling = false; setTimeout(() => { if (st.start) host.sheet(); }, STEP_MS + 10); } }

  // ---------- 铺上 ----------
  function lay() {
    const s = st.start, seats = placed();
    if (!seats.length || s.busy) return;
    s.busy = '正在铺……';
    host.sheet();
    setTimeout(() => {
      if (st.start !== s) return;
      const stay = (why) => { st.start = Object.assign(s, { busy: '' }); host.paint(false); if (why) host.fail(why); };
      let op = null;
      try { ({ op } = eng.borrow().compose(st.doc.scenario, s.base, { ground: s.row.name, seats, reach: s.reach || undefined, people: s.people || undefined })); } catch (err) { stay(msg(err)); return; }
      st.start = null;
      host.dissolve();
      if (!host.edit(op, '舆图：照《' + book(s.row) + '》铺图 · ' + op.places.length + ' 处')) { stay(); return; }
      drop();
      host.go(0);
      host.notice('铺好了：' + op.places.length + ' 处，归 ' + seats.length + ' 方。地名还是底图的，要换成本卷的叫法，可请国师照年代改', 'ok');
    }, 40);
  }
  // Ctrl Z 退一步；Esc 作罢（动过手的，要连按两回）
  function key(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); back(); return true; }
    if (mod || e.altKey || e.key !== 'Escape') return false;
    e.preventDefault();
    const now = Date.now();
    if (!st.start.past.length || now - escAt < 2500) { escAt = 0; close(); } else { escAt = now; host.notice('再按一次 Esc 作罢：点好的治所就不留了'); }
    return true;
  }

  // ---------- 图 ----------
  function scene() {
    const s = st.start, on = new Map(), at = new Set();
    for (const [id, cell] of s.idx ? s.seats : []) {
      const c = s.idx.byId.get(cell)[0];
      on.set(c.i, id);
      if (id === s.at) at.add(c.i);
    }
    return { level: st.level, realm: null, slice: null, selected: null, roads: null, layer: 'land', litTerrain: '', multi: null, boundary: false, drawing: null,
      marks: s.idx ? { pick: true, on, off: new Map(), at, named: new Set(on.keys()), lines: [], hot: new Set() } : null };
  }

  // ---------- 怎么说 ----------
  function hint() {
    const s = st.start, k = (t) => h('kbd', t), cur = facOf(s.at), left = host.factions().filter(waits).length;
    return [h('b', '照旧图起'),
      h('span', s.busy || s.err || (cur ? '点一处，' + (s.seats.has(cur.id) ? '搬「' : '作「') + cur.name + '」的治所' : left ? '签上点一方，再点它的治所' : '各方都点过了；要搬哪一方，点它的地')),
      left && s.idx ? h('small', '还有 ' + left + ' 方没点') : null, s.past.length ? h('span', k('Ctrl Z'), '退一步') : null, h('span', k('Esc'), '作罢')];
  }
  // 指着图上一处：点下去会怎样
  function tell(c) {
    const s = st.start, cur = facOf(s.at), who = facOf(c.owner), held = facOf(holder(c.id));
    const does = held && cur && held !== cur ? '已是「' + held.name + '」的治所' : cur ? (held ? '就在这里' : '点一下，作「' + cur.name + '」的治所') : who ? '点一下，搬「' + who.name + '」的治所' : '';
    return [h('b', c.label), h('small', c.slice.label + (who ? ' · ' + who.name : '')), does ? h('small', does) : null];
  }
  // 签上：借哪一卷、管多远、共多少口，再是各方坐在哪里
  function page() {
    const s = st.start, facs = host.factions(), cur = facOf(s.at), n = s.owners.size, all = total();
    notes = new Map();
    return {
      key: 'start', name: '照旧图起', kind: n ? s.tally.size + ' 方 ' + n + ' 处' : '还没分地', tone: cur ? host.dye(cur) : '', path: host.path('起头', close, '借现成的州县'),
      body: [h('div.wa-form',
        field('底图', fromRoster({ fk: 'qi-ground', off: !s.list || !!s.busy, cur: s.row ? s.row.key : null, text: s.busy && s.want ? book(s.want) : s.row ? book(s.row) : '', ph: s.busy ? '正在看有哪几卷' : '挑一卷',
          rows: (s.list || []).map((r) => ({ v: r.key, name: book(r), note: (r.own ? '自撰 ' : '') + (r.places ? r.places + ' 处' : ''), more: r.name })), hint: '寻一卷', pick: spread })),
        s.idx ? field('远近', ruler(), '离治所这么远以内的地，归最近的一方') : null,
        s.idx ? field('口数', noteIn(s.people ? wan(s.people) : '', people, () => host.sheet(), { fk: 'qi-people', ph: all ? '照底图，' + wan(all) : '照底图' })) : null),
      s.busy && !s.idx ? h('p.wa-say', s.busy) : s.err ? h('p.wa-say.bad', s.err) : null,
      s.idx ? h('div.wa-rows', facs.map(row)) : null],
      foot: [h('button.ws-pb.solid', { type: 'button', disabled: !n || !!s.busy, title: '一笔写进稿子；Ctrl Z 撤得回来', onclick: lay }, s.busy && s.idx ? s.busy : '铺上'),
        h('button.ws-pb.bare', { type: 'button', title: '不借了（Esc）', onclick: close }, '作罢')]
    };
  }
  function people(t, input) {
    const n = readPeople(t), ok = !Number.isNaN(n);
    input.classList.toggle('bad', !ok);
    if (!ok || n === st.start.people) return;
    keep();
    st.start.people = n;
    for (const [id, small] of notes) small.textContent = share(id);
  }
  function ruler() {
    const s = st.start, km = Math.max(NEAR, Math.min(FAR, s.reach || s.got)), text = h('small', km + ' 千米');
    const show = (v) => { r.style.setProperty('--at', String((v - NEAR) / (FAR - NEAR))); text.textContent = v + ' 千米'; };
    const r = h('input.ws-ruler', { type: 'range', min: NEAR, max: FAR, step: 20, value: String(km), 'aria-label': '每方管得到多远（千米）', dataset: { fk: 'qi-reach' },
      oninput: () => { show(Number(r.value)); reach(Number(r.value)); }, onchange: settle, onpointerup: settle });
    show(km);
    return h('span.wa-far', r, text);
  }
  function row(f) {
    const s = st.start, c = s.seats.has(f.id) ? s.idx.byId.get(s.seats.get(f.id))[0] : null, on = s.at === f.id, small = h('small', share(f.id));
    notes.set(f.id, small);
    return h('div.wa-zuo' + (on ? '.on' : ''), { onpointerenter: () => view.light(c), onpointerleave: () => view.light(null) },
      h('button.wa-row' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(on), dataset: { fk: 'qi:' + f.id }, title: on ? null : c ? '搬它的治所' : '替它点一处治所', onclick: () => take(f.id) },
        h('i.ws-se-c', { '--c': host.dye(f) }), h('b', f.name), h('u'), small),
      h('div', fromRoster({ fk: 'qi-seat:' + f.id, off: !!s.busy, cur: c ? c.id : null, text: c ? c.label : '', ph: on ? '点图上一处，或寻个地名' : waits(f) ? '还没有治所' : '不给它地', rows: s.places, hint: '寻个地名', pick: (id) => seat(f.id, id) }),
        c ? h('button.ws-x', { type: 'button', title: '不给它地', 'aria-label': '去掉「' + f.name + '」的治所', dataset: { fk: 'qi-off:' + f.id }, onclick: () => clear(f.id) }, '×') : null));
  }

  return { open, close, drop, follow, choose, key, scene, hint, tell, page, idx: () => st.start.idx || st.idx, scenario: () => st.start.sc || st.doc.scenario, dispose: () => clearTimeout(timer) };
}
