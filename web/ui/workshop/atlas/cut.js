// 剧本工坊 · 舆图章的分设、划地、并入：哪一幅图都做得——官方的、国师铺的、自己绘的。
// 先看后落：朱笔描着的那一片就是要动的地，占几成、多少口，签上写着；合意了才落笔，一笔写进，撤得回来。
// 看着的与落下的是同一刀：每动一下都请引擎（adapter 的 plan）当真算一遍，只是不写稿子；割不成的，照引擎说的缘故讲。
import { h, replaceChildren as put } from '../../core/dom.js';
import * as eng from '../../adapter/workshop-atlas.js';
import { wan } from '../views/fields.js';
import { matesOf } from './sketch.js';
import { field, noteIn, fromRoster, fromLots } from './form.js';

const LEAST = 5, MOST = 80, NOTCH = 5;              // 尺子的两头与一格（百分之几）
const WINDS = ['东', '东南', '南', '西南', '西', '西北', '北', '东北'];
const PAUSE = { size: 80, name: 260 };              // 拉着尺子、写着名字：停一停再割
const DOES = { split: '分设', annex: '划地', merge: '并入' };
const msg = (err) => String((err && err.message) || err || '未知的错');
const mouths = (n) => (n >= 1e4 ? wan(n) : String(n)) + '口';

// host：land.js 的 host，这里用 { st, view, edit(command), fail(text), paint(refit), redraw()（只重画图与图下那一条）, focus(fk)（光标落到签上那一格）, focusMap(), go(…), cellById(id), notice(…), dissolve(), circuitIn(…) }
// 开着时 st.cut：{ kind, id（动哪一处）, name、spot（图上点的新治所）、side（指明哪一面）、circuitId、circuitName（分设）, give（划出还是划来）、into（邻州）, share（尺子定的几成，0 由引擎择）,
//   mates（可选的四邻）, p（算成了的那一刀）, piece（图上描着的那一片）, why（割不成的缘故） }
export function createCut(host, done) {
  const { st, view } = host;
  let timer = 0, live = {};   // live：签上那一行话、落笔的钮、尺子——边写边拉时当场改，签不重写

  function open(kind) {
    const c = st.cell;
    st.cut = { kind, id: c.id, name: '', spot: null, side: '', circuitId: c.slice.id, circuitName: '', give: true, into: '', share: 0, mates: matesOf(eng.around(st.idx, c), c, kind), p: null, piece: null, why: '' };
    if (st.cut.mates.length === 1) st.cut.into = st.cut.mates[0].cell.id;   // 只挨着一处，不必再点
    think();
    if (kind === 'split') view.fit([c]); else view.fit([c], st.cut.mates.map((r) => r.cell));   // 在它里头点的，凑近些；要点四邻的，四邻也框进来
  }
  function drop() { clearTimeout(timer); st.cut = null; live = {}; }
  // 稿子变了（撤销、国师落笔）：那一处还在的照新稿重割，不在了的作罢
  function follow() {
    const q = st.cut, c = st.cell;
    if (!q) return;
    if (!c || c.id !== q.id) { done(); return; }
    q.mates = matesOf(eng.around(st.idx, c), c, q.kind);
    if (!q.mates.some((r) => r.cell.id === q.into)) q.into = '';
    q.piece = null;
    think();
  }

  // ---------- 割 ----------
  // 还没起名的先叫「未名」，好让引擎算得了
  function nameless() { let n = '未名'; while (st.idx.byName.has(n) || st.idx.byId.has(n)) n += '某'; return n; }
  function command() {
    const q = st.cut, share = q.share ? { share: q.share } : null;
    if (q.kind === 'split') {
      return Object.assign({ kind: 'split', id: q.id, name: q.name.trim() || nameless() }, share, q.spot && { spot: q.spot }, q.side && { side: q.side },
        q.circuitName ? { circuitName: q.circuitName } : q.circuitId && q.circuitId !== st.cell.slice.id ? { circuitId: q.circuitId } : null);
    }
    if (!q.into) return null;
    if (q.kind === 'merge') return { kind: 'merge', id: q.id, into: q.into };
    return Object.assign({ kind: 'annex', id: q.give ? q.id : q.into, into: q.give ? q.into : q.id }, share);
  }
  function think() {
    clearTimeout(timer);
    const q = st.cut, cmd = command();
    Object.assign(q, { p: null, why: '' });
    if (!cmd) return;
    try { q.p = eng.plan(st.doc.scenario, cmd); q.piece = q.p.piece; } catch (err) { q.why = msg(err); }
  }
  // 换了哪一处、哪一面：从头割，签与图一齐重写
  function turn(change) {
    Object.assign(st.cut, change, { piece: null });
    host.fail('');
    think();
    host.paint(false);
    aim();
  }
  // 挑完一样，光标不留在那一格上：没起名的去起名，别的回到图上，回车就落笔
  function aim() { if (st.cut.kind === 'split' && !st.cut.name.trim()) host.focus('cut-name'); else host.focusMap(); }
  // 写着名字、拉着尺子：停一停再割，割好了只改图与那一行话
  function soon(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!st.cut) return;
      think();
      host.redraw();
      tellLive();
    }, ms);
  }
  function rename(text, _input, composing) {
    st.cut.name = text;
    host.fail('');
    if (!composing) soon(PAUSE.name);
  }

  // 图上点一处：分设是新治所落在哪儿，划地、并入是邻州挑哪一处。回：是不是这里的事
  function choose(c, spot) {
    const q = st.cut, mine = c.id === q.id;
    if (q.kind === 'split') {
      if (!mine) { host.notice('点在「' + st.cell.label + '」里头，才是给新治所定地方', 'warn'); return; }
      turn({ spot, side: '' });
    } else if (q.mates.some((r) => r.cell.id === c.id)) turn({ into: c.id });
    else if (!mine) host.notice(far(c), 'warn');
  }
  // 点了挑不得的一处：说为什么
  function far(c) {
    const r = eng.around(st.idx, st.cell).find((x) => x.cell.id === c.id), it = '「' + c.label + '」', here = '「' + st.cell.label + '」';
    return !r ? it + '不挨着' + here : c.why ? it + c.why : st.cut.kind === 'merge' && c.owner !== st.cell.owner ? it + '属' + c.realm.label + '：先改归一方，再并'
      : r.loose ? it + '没登记作' + here + '的邻州' : it + '与' + here + '没有共界，划不过去';
  }

  // ---------- 落笔 ----------
  function commit() {
    const q = st.cut, tool = st.tool;
    if (q.kind === 'split' && !q.name.trim()) { host.fail('先给分出来的那一处起个名。'); host.focus('cut-name'); return; }
    const cmd = command();   // 划地、并入的钮与回车，指了邻州、算得成才开
    clearTimeout(timer);
    host.dissolve();
    Object.assign(st, { cut: null, tool: '' });   // 稿子一变，图与签就照新稿重写：手上的先放下
    const p = host.edit(cmd);
    if (!p) { Object.assign(st, { cut: q, tool }); think(); host.paint(false); return; }
    live = {};
    const c = host.cellById(q.kind === 'annex' ? q.id : p.id);
    if (c) host.go(2, c.realm, c.slice, c, false); else host.go(1, st.realm);
    host.notice(p.detail, 'ok', { back: true });
  }

  // ---------- 怎么说 ----------
  // 眼下这一刀：成了是多大一片、多少口、归谁；不成是缘故；还没指邻州的，空着
  function verdict() {
    const q = st.cut, x = q.p && q.p.piece;
    if (q.why) return ['bad', q.why];
    if (!x) return ['', ''];
    if (q.kind === 'merge') return ['ok', ['「' + st.cell.label + '」' + (x.people ? mouths(x.people) : '') + '并过去' + (x.sum ? '，合起来' + mouths(x.sum) : '')].concat(x.notes).join('；') + '。'];
    const near = host.cellById(q.into), [from, to] = q.give ? [st.cell, near] : [near, st.cell];
    return ['ok', (q.kind === 'annex' && !q.give ? '「' + from.label + '」' : '') + x.side + '面' + eng.part(x.share) + (x.people ? '，' + mouths(x.people) : '')
      + (q.kind === 'annex' ? '，归「' + to.label + '」' + (to.owner !== from.owner ? '（' + to.realm.label + '）' : '') : '') + '。' + (x.known ? '「' + q.name.trim() + '」图上记着，新治所就落在旧址。' : '')];
  }
  function tellLive() {
    const q = st.cut, [tone, text] = verdict();
    if (live.say) { live.say.className = 'wa-say' + (tone ? ' ' + tone : ''); put(live.say, text); }
    if (live.go) live.go.disabled = !q.p;
    if (live.size && q.piece && !q.share) live.size(q.piece.share);   // 没动过尺子的，跟着引擎割的那么大
  }
  function ruler() {
    const q = st.cut, text = h('small'), pct = (v) => Math.max(LEAST, Math.min(MOST, Math.round((v * 100) / NOTCH) * NOTCH));
    const show = (n) => { r.style.setProperty('--at', String((n - LEAST) / (MOST - LEAST))); text.textContent = eng.part(n / 100); };
    const r = h('input.ws-ruler', { type: 'range', min: LEAST, max: MOST, step: NOTCH, 'aria-label': '割多大：占' + (q.kind === 'annex' && !q.give ? '邻州' : '原处') + '几成', dataset: { fk: 'cut-size' },
      oninput: () => { q.share = Number(r.value) / 100; show(Number(r.value)); soon(PAUSE.size); } });
    live.size = (v) => { r.value = String(pct(v)); show(pct(v)); };
    live.size(q.share || (q.piece ? q.piece.share : .4));
    return field('大小', h('span.wa-far', r, text));
  }
  // 邻州：朝哪一面、是不是同属一方一道
  const mate = (r) => ({ v: r.cell.id, name: r.cell.label, dot: view.realmPaint(r.cell.realm.color, r.cell.realm.key),
    note: (r.wind === '四面' ? r.wind : r.wind + '面') + (r.cell.owner !== st.cell.owner ? ' · ' + r.cell.realm.label : r.cell.slice !== st.cell.slice ? ' · ' + r.cell.slice.label : '') });
  function mateIn(label) {
    const q = st.cut, to = host.cellById(q.into);
    return field(label, fromRoster({ fk: 'cut-into', cur: q.into || null, text: to ? to.label : '', dot: to ? view.realmPaint(to.realm.color, to.realm.key) : '', ph: '图上点，或寻名', rows: q.mates.map(mate), hint: '寻一处邻州', pick: (id) => turn({ into: id }) }));
  }
  function form() {
    const q = st.cut, c = st.cell, name = '「' + c.label + '」', [tone, text] = verdict();
    live = { say: h('p.wa-say' + (tone ? '.' + tone : ''), text), go: h('button.ws-pb.solid', { type: 'button', disabled: !q.p, title: '一笔写进稿子（回车）；Ctrl Z 撤得回来', onclick: commit }, DOES[q.kind]) };
    let intro, fields;
    if (q.kind === 'split') {
      intro = '从' + name + '里割出一片，另立一处州县。在它里头点一处，新治所就设在那儿。';
      fields = [field('新名', noteIn(q.name, rename, commit, { fk: 'cut-name', ph: '分出那一处的名字' })),
        field('位置', fromLots({ fk: 'cut-side', cur: q.spot ? null : q.side, text: q.spot ? '图上点的那一处' : q.side ? q.side + '面' : '随地势', options: [['', '随地势']].concat(WINDS.map((w) => [w, w + '面'])), pick: (v) => turn({ side: v, spot: null }) })),
        ruler(), field('隶属', host.circuitIn('cut-circuit', c.owner, q, (o) => { Object.assign(q, o); think(); host.redraw(); aim(); }, c.slice))];
    } else if (!q.mates.length) {
      intro = q.kind === 'merge' ? '四邻里没有同属「' + c.realm.label + '」的州县可并。' : name + '四面都没有共界的州县。';
      fields = [];
    } else if (q.kind === 'merge') {
      intro = '把' + name + '并进相邻的一处：图上点是哪一处。两块合成一块，名与隶属用对方的。';
      fields = [mateIn('并进')];
    } else {
      const way = (give, label, title) => h('button' + (q.give === give ? '.on' : ''), { type: 'button', title: q.give === give ? null : title, 'aria-pressed': String(q.give === give), dataset: { fk: give ? 'cut-give' : 'cut-take' }, onclick: () => { if (q.give !== give) turn({ give, share: 0 }); } }, label);
      intro = q.give ? '割' + name + '的一片给邻州：图上点是哪一处。' : '从邻州割一片归' + name + '：图上点是哪一处。';
      fields = [field('往来', h('span.ws-tg', way(true, '划出', '割这一处的地给邻州'), way(false, '划来', '割邻州的地过来'))), mateIn('邻州'), q.into ? ruler() : null];
    }
    return { body: [h('p.wa-say', intro), h('div.wa-form', fields), live.say], foot: [fields.length ? live.go : null] };
  }
  // 图下缘那一条
  function hint() {
    const q = st.cut, x = q.p && q.p.piece, k = (t) => h('kbd', t), near = q.into && host.cellById(q.into);
    const how = q.why ? { split: '这样割不成', annex: '这样划不成', merge: '并不进「' + (near && near.label) + '」' }[q.kind] : !x ? '点一处邻州'
      : q.kind === 'merge' ? '并进「' + near.label + '」' : q.kind === 'annex' ? (q.give ? '划给「' : '划来「') + near.label + '」' + x.side + '面' + eng.part(x.share) : x.side + '面' + eng.part(x.share) + '；点里头一处，挪新治所';
    return [h('b', DOES[q.kind]), h('span', '「' + st.cell.label + '」'), h('span' + (q.why ? '.bad' : ''), how), x ? h('span', k('回车'), DOES[q.kind]) : null, h('span', k('Esc'), '收起')];
  }
  // 指着图上一处：点下去会怎样
  function tell(c) {
    const q = st.cut, mine = c.id === q.id, near = q.mates.some((r) => r.cell.id === c.id);
    const does = q.kind === 'split' ? (mine ? '点一下，新治所设在这里' : '') : !near ? '' : q.kind === 'merge' ? '点一下，并进它' : q.give ? '点一下，划给它' : '点一下，从它划来';
    return [h('b', c.label), h('small', c.slice.label + (c.owner !== st.cell.owner ? ' · ' + c.realm.label : '')), does ? h('small', does) : null];
  }
  function scene() {
    const q = st.cut, x = q.piece, to = q.into && host.cellById(q.into), from = q.kind === 'annex' && !q.give ? to : q.kind !== 'merge' && st.cell;
    const at = q.kind === 'split' && (q.spot || (q.p && x.seat));   // 割地的，两头的治所都标出来：割多了、割不成，一看就明白
    return { realm: null, slice: null, litTerrain: '',   // 四邻也看得清：别方别道不退淡
      marks: q.kind === 'split' ? null : { pick: true, on: new Map(to ? [[to.i, 1]] : []), off: new Map(), at: new Set(), named: new Set(q.mates.map((r) => r.cell.i)), lines: [], hot: new Set() },
      patch: x ? { polys: x.polys, faint: !q.p } : null,
      seats: [at && { at, name: q.name.trim() || '未名', fresh: true }, from && { at: eng.seatOf(from), name: from.label, i: from.i }].filter(Boolean) };
  }
  function key(e) {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || (e.target && e.target.tagName === 'BUTTON')) return false;
    e.preventDefault();
    if (st.cut.p) commit();
    return true;
  }
  return { open, drop, follow, choose, form, hint, tell, scene, key, does: (tool) => !!DOES[tool], dispose: () => clearTimeout(timer) };
}
