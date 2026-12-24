// 剧本工坊 · 舆图章动地界的几样：绘地（在图上一点一点勾出新州县），空图上铺起始图，一处的分设、并入、勘界、撤除。
// 只有工坊自绘的图（引擎认得出、肯让动地界的）才开；正式的大图只改名目，不动地界。
// 这里管手上那块草图、选着的界点与签上的写法；走动、写进稿子由舆图页（atlas.js，即 host）管。
import { h } from '../../core/dom.js';
import * as eng from '../../adapter/workshop-atlas.js';
import { seedPlan, circuitChoices, mergeTargets } from './sketch.js';
import { field, noteIn, fromRoster, fromLots } from './form.js';

const MAX_CORNERS = 160;   // 引擎一块地最多认这么多界点
const TOOLS = [
  { key: 'split', label: '分设', title: '从这一处划出一块，另立一处州县' },
  { key: 'merge', label: '并入', title: '把这一处并进相邻的同一方州县' },
  { key: 'boundary', label: '勘界', title: '挪动这一处的界点；共界的邻地跟着动' },
  { key: 'remove', label: '撤除', title: '把这一处从图上、区划里撤掉' }
];
const msg = (err) => String((err && err.message) || err || '未知的错');

// host：{ st, view, edit(command, label), fail(text), paint(refit), sheet()（只重写签与图上的提示）, go(…), caps(), cellById(id), factions(), dye(f)（一方在图上的色）, notice(text), focusMap() }
// 用到的 st：idx、doc、cell、draft { id（补绘时是那一处的编号）, points, name, ownerId, circuitId, circuitName, terrain, why }、tool（开着哪一样）、form（填着什么）、pt（选着的界点 { from, to, why }）
export function createLand(host) {
  const { st, view } = host;
  let escAt = 0, timer = 0;

  // ---------- 绘地 ----------
  // 起笔：归属、省道先按眼下选着的一方一道；补绘（id）沿用那一处的名与归属
  function start({ id = '', ownerId = '', circuitId = '' } = {}) {
    const idx = st.idx, facs = host.factions(), src = id ? host.cellById(id) : null;
    const owner = facs.some((f) => f.id === ownerId) ? ownerId : facs.length ? facs[0].id : '';
    const choices = circuitChoices(idx, owner), terrains = eng.terrainOptions(idx);
    st.draft = { id: src ? src.id : '', points: [], name: '', ownerId: owner, circuitId: choices.some((s) => s.id === circuitId) ? circuitId : choices.length ? choices[0].id : '', circuitName: '',
      terrain: src && terrains.includes(src.r.terrain) ? src.r.terrain : terrains[0] || '', why: '' };
    Object.assign(st, { checking: false, tool: '', form: {}, pt: null });
    if (!src) st.cell = null;
    host.fail('');
    host.paint(true);   // 绘地时镜头框住整张图幅（虚线框）
    host.focusMap();
  }
  function addCorner(xy) {
    const d = st.draft;
    if (!d) return;
    const pts = d.points;
    // 点回首点：收笔（容差按眼下的远近，约十二个屏上像素）
    if (pts.length >= 3 && Math.hypot(xy[0] - pts[0][0], xy[1] - pts[0][1]) <= 12 * (view.selection().step || 0)) { finish(); return; }
    const last = pts[pts.length - 1];
    if (last && last[0] === xy[0] && last[1] === xy[1]) return;   // 同一处连点两下
    if (pts.length >= MAX_CORNERS) { host.fail('一块地最多 ' + MAX_CORNERS + ' 个界点：先收笔，再分设。'); return; }
    pts.push(xy.slice());
    trial();
  }
  function undoCorner() { if (st.draft && st.draft.points.length) { st.draft.points.pop(); trial(); } }
  // 每落一点试一试：眼下收笔成不成（交叉、重叠、穿过邻地……），不成就在签上点明
  function trial() {
    const d = st.draft;
    d.why = d.points.length >= 3 ? eng.ringProblem(st.idx, d.points) : '';
    host.fail('');
    host.paint(false);
  }
  function lack(d) {
    if (d.points.length < 3) return '至少落三点，才成一块地。';
    if (!d.id && !d.name.trim()) return '先给这一处起个名。';
    if (!d.ownerId) return '先定它归哪一方。';
    return d.circuitId || d.circuitName.trim() ? '' : '先定它隶属哪一道，或新设一道。';
  }
  function finish() {
    const d = st.draft, why = d && lack(d);
    if (!d) return;
    if (why) { host.fail(why); return; }
    const cmd = { kind: 'draw', id: d.id, points: d.points.map((p) => p.slice()), ownerId: d.ownerId, terrain: d.terrain || undefined };
    if (!d.id) cmd.name = d.name.trim();
    if (d.circuitId) cmd.circuitId = d.circuitId; else cmd.circuitName = d.circuitName.trim();
    const p = host.edit(cmd);
    if (!p) return;
    st.draft = null;
    const c = host.cellById(p.id);
    if (c) host.go(2, c.realm, c.slice, c); else host.go(st.level, st.realm, st.slice);
  }
  function cancel() {
    st.draft = null;
    host.fail('');
    host.paint(true);
  }
  // 绘地时的键：回车收笔，Ctrl Z / 退格撤一点，Esc 作罢（落了三点以上，要连按两回）
  function draftKey(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undoCorner(); return true; }
    if (mod || e.altKey) return false;
    if (e.key === 'Enter') { e.preventDefault(); finish(); return true; }
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); undoCorner(); return true; }
    if (e.key !== 'Escape') return false;
    e.preventDefault();
    const now = Date.now();
    if (st.draft.points.length < 3 || now - escAt < 2500) { escAt = 0; cancel(); } else { escAt = now; host.notice('再按一次 Esc 作罢这块地（已落 ' + st.draft.points.length + ' 点）'); }
    return true;
  }
  // 铺起始图：每个势力一块，一笔写进
  function seed() {
    const plan = seedPlan(st.idx);
    if (plan.why) { host.fail(plan.why); return; }
    if (host.edit({ kind: 'atlasBatch', origin: 'manual', operations: plan.operations }, '舆图：铺起始图 · ' + plan.operations.length + ' 块')) host.go(0);
  }

  // 省道：挑一道已有的，或写个新名就新设一道。o：{ circuitId, circuitName }，set(两样里改了哪一样)
  function circuitIn(fk, ownerId, o, set, same = null) {
    const list = circuitChoices(st.idx, ownerId), cur = list.find((s) => s.id === o.circuitId);
    return fromRoster({ fk, cur: cur ? cur.id : null, text: cur ? cur.label : o.circuitName ? o.circuitName + '（新设）' : '', ph: '选一道，或写个新名',
      rows: list.map((s) => ({ v: s.id, name: s.label, note: (s === same ? '同属 · ' : '') + s.cells.length + ' 处' })), hint: list.length ? '寻一道，或写个新道名' : '这一方还没有道，写个道名', none: '没有这一道：照写就新设',
      pick: (id) => { set({ circuitId: id, circuitName: '' }); host.sheet(); }, write: (name) => { set({ circuitId: '', circuitName: name }); host.sheet(); } });
  }

  // 绘地的签：落了几点、眼下收笔成不成，再填名、归属、隶属、地形
  function page() {
    const d = st.draft, idx = st.idx, src = d.id ? host.cellById(d.id) : null, facs = host.factions(), n = d.points.length;
    const terrains = eng.terrainOptions(idx), owner = facs.find((f) => f.id === d.ownerId);
    const state = n < 3 ? (n ? '还差 ' + (3 - n) + ' 点成形。' : '') + '在图上的虚线框里点出轮廓；点在已有的界点旁会吸上去，要与邻地接壤，就沿着共界把它的界点挨个点过去。' : d.why ? '眼下收笔会被拦下：' + d.why : '成形了：点回首点，或按回车收笔。';
    return {
      key: 'draw', name: src ? '补绘 ' + src.label : '绘地', kind: n ? '已落 ' + n + ' 点' : '还没落点', tone: owner ? host.dye(owner) : '',
      path: h('span', src ? '给这一处补上轮廓' : '新立一处州县'),
      body: [h('p.wa-say' + (n >= 3 ? (d.why ? '.bad' : '.ok') : ''), state),
        h('div.wa-form',
          field('名称', src ? h('span.ws-ro', src.label) : noteIn(d.name, (v) => { d.name = v; }, finish, { fk: 'draw-name', ph: '这一处的名字' })),
          field('归属', fromRoster({ fk: 'draw-owner', cur: d.ownerId, text: owner ? owner.name : '', dot: owner ? host.dye(owner) : '', off: !facs.length, rows: facs.map((f) => ({ v: f.id, name: f.name, dot: host.dye(f) })), hint: '寻一方势力',
            pick: (id) => { const list = circuitChoices(idx, id); Object.assign(d, { ownerId: id, circuitId: list.length ? list[0].id : '' }); host.sheet(); } }), facs.length ? '' : '这一卷还没有可用的势力'),
          field('隶属', circuitIn('draw-circuit', d.ownerId, d, (o) => Object.assign(d, o))),
          field('地形', fromLots({ fk: 'draw-terrain', cur: d.terrain, text: eng.terrainLabel(d.terrain), options: terrains.map((t) => [t, eng.terrainLabel(t)]), pick: (t) => { d.terrain = t; host.sheet(); } })))],
      foot: [h('button.ws-pb.solid', { type: 'button', disabled: n < 3, title: '收笔（回车）', onclick: finish }, '收笔'),
        h('button.ws-pb.bare', { type: 'button', disabled: !n, title: '撤掉最后一点（Ctrl Z）', onclick: undoCorner }, '撤一点'),
        h('button.ws-pb.bare', { type: 'button', disabled: !n, title: '落下的点全撤了，从头点', onclick: () => { d.points = []; trial(); } }, '清空'),
        h('button.ws-pb.bare', { type: 'button', title: '不绘了（Esc）', onclick: cancel }, '作罢')]
    };
  }

  // 空图：几样起法——请国师照名单铺一整幅（lay：{ hint, run }，这会儿请不了的不给），各方各铺一块示意的，自己一点一点绘。
  // 还没有势力的先去立；区划、地图另有来历的不开绘地
  function blank(toFactions, lay) {
    const { draw } = host.caps(), facs = host.factions(), plan = seedPlan(st.idx);
    const way = (cls, label, run, note, off = false) => h('div', h('button.ws-pb' + cls, { type: 'button', disabled: off, onclick: run }, label), h('p', note));
    const ways = [lay && way('.shi', '请国师铺图', lay.run, lay.hint)].concat(!draw ? [] : !facs.length ? way('.zhu', '去立势力', toFactions, '州县要有归属：先到「势力」章立一方，再回来铺图。')
      : [way(lay ? '.zhu' : '.solid', '铺起始图', seed, plan.why || '本卷 ' + facs.length + ' 方势力各铺一块示意的地' + (facs.length > 1 ? '，相邻的接上界' : '') + '；之后再分设、改名、勘界。', !!plan.why),
        way('.zhu', '绘地', () => start(), '自己在图上一点一点勾出第一块。')]).filter(Boolean);
    return [h('p.wa-say', '图上还没有州县' + (ways.length > 1 ? '，有' + ['两', '三'][ways.length - 2] + '样起法。' : '。') + (draw ? '' : '这一卷的区划或地图另有来历（多层的行政树、分账合同、外来的地图），自己动手起图会把两边弄乱，所以不开绘地。')),
      ways.length ? h('div.wa-ways', ways) : null];
  }

  // ---------- 地界：分设、并入、勘界、撤除 ----------
  function drop() {
    if (st.tool === 'boundary') view.clearPoint();
    Object.assign(st, { tool: '', form: {}, pt: null });
  }
  function close() { drop(); host.fail(''); host.paint(false); }
  function openTool(key) {
    if (st.tool === key) { close(); return; }
    drop();
    st.tool = key;
    host.fail('');
    host.paint(false);
    host.reveal();
  }
  // 勘界的阶段：0 没选点，1 选着一点，2 挪了（why：引擎试算的结论，null 是还没试完）
  const phase = () => (!st.pt ? 0 : !st.pt.to ? 1 : 2);
  function onPoint(from, to) {
    const was = phase(), told = st.pt ? st.pt.why : null;
    st.pt = from ? { from: from.slice(), to: to ? to.slice() : null, why: null } : null;
    if (st.tool !== 'boundary') return;
    clearTimeout(timer);
    if (st.pt && st.pt.to) timer = setTimeout(tryMove, 120);   // 拖动时每一挪都报：停一停再试算
    if (phase() !== was || told) host.sheet();
  }
  // 挪到这里成不成，让引擎照真的算一遍（只算不写）：一回只许微挪、不许穿过别的轮廓、不许越过治所……都以它为准
  function tryMove() {
    const c = st.cell, pt = st.pt;
    if (!c || !pt || !pt.to || st.tool !== 'boundary') return;
    try { eng.plan(st.doc.scenario, { kind: 'boundary', id: c.id, from: pt.from, to: pt.to }); pt.why = ''; } catch (err) { pt.why = msg(err); }
    host.sheet();
  }
  function commitMove() {
    const c = st.cell, pt = st.pt;
    if (c && pt && pt.to && host.edit({ kind: 'boundary', id: c.id, from: pt.from, to: pt.to })) view.clearPoint();
  }
  // 勘界时的键：方向键挪选着的界点（Shift 大步），回车落定，Esc 先放回、再收起
  function boundaryKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir && st.pt) { e.preventDefault(); const k = e.shiftKey ? 5 : 1; view.nudge(dir[0] * k, dir[1] * k); return true; }
    if (e.key === 'Enter' && st.pt && st.pt.to && !st.pt.why) { e.preventDefault(); commitMove(); return true; }
    if (e.key === 'Escape' && st.pt) { e.preventDefault(); view.clearPoint(); return true; }
    return false;
  }
  function split(c) {
    const f = st.form, name = String(f.name || '').trim();
    if (!name) { host.fail('先给新分出的一处起个名。'); return; }
    const cmd = { kind: 'split', id: c.id, name };
    if (f.circuitName) cmd.circuitName = f.circuitName; else if (f.circuitId && f.circuitId !== c.slice.id) cmd.circuitId = f.circuitId;
    const p = host.edit(cmd), made = p && host.cellById(p.id);
    if (!p) return;
    if (made) host.go(2, made.realm, made.slice, made, false); else close();
  }
  function merge(c, into) {
    const p = host.edit({ kind: 'merge', id: c.id, into }), kept = p && host.cellById(p.id || into);
    if (!p) return;
    if (kept) host.go(2, kept.realm, kept.slice, kept); else host.go(1, st.realm);
  }
  function remove(c) {
    if (host.edit({ kind: 'remove', id: c.id })) host.go(st.slice ? 2 : st.realm ? 1 : 0, st.realm, st.slice);   // 选区已退到原先的道（道也撤了就退到那一方）
  }

  // 一处州县的「地界」：没有轮廓的先补绘；有的，四样写成一行词，圈哪样做哪样（分设、并入、撤除只在引擎肯拆合的图上）
  function tools(c) {
    const cap = host.caps();
    if (c.why || !cap.draw) return null;
    if (!view.hasShape(c)) {
      return h('section.ws-grp', h('h4', '地界'), h('p.wa-say', '这一处还没有轮廓：补绘一圈，它就上图了。'),
        h('div.ws-pbs', h('button.ws-pb.zhu', { type: 'button', onclick: () => start({ id: c.id, ownerId: c.owner, circuitId: c.slice.id }) }, '补绘轮廓')));
    }
    const list = TOOLS.filter((t) => t.key === 'boundary' || cap.reshape);
    return h('section.ws-grp', h('h4', '地界'),
      h('span.ws-tg', list.map((t) => h('button' + (st.tool === t.key ? '.on' : ''), { type: 'button', title: st.tool === t.key ? null : t.title, 'aria-pressed': String(st.tool === t.key), dataset: { fk: 'tool-' + t.key }, onclick: () => openTool(t.key) }, t.label))),
      list.some((t) => t.key === st.tool) ? h('div.wa-tool', form(c)) : null);
  }
  function form(c) {
    const f = st.form, shut = h('button.ws-pb.bare', { type: 'button', title: '收起（Esc）', onclick: close }, '收起');
    const does = (label, fn, off = false, title = '') => h('button.ws-pb.solid', { type: 'button', disabled: off, title, onclick: fn }, label);
    if (st.tool === 'split') {
      if (!f.circuitId && !f.circuitName && circuitChoices(st.idx, c.owner).some((s) => s.id === c.slice.id)) f.circuitId = c.slice.id;
      return [h('p', '从「' + c.label + '」划出一块，另立一处州县。界线由引擎找：留住原治所，不穿过邻地。'),
        h('div.wa-form', field('新名', noteIn(f.name, (v) => { f.name = v; }, () => split(c), { fk: 'split-name', ph: '分出那一处的名字' })),
          field('隶属', circuitIn('split-circuit', c.owner, f, (o) => Object.assign(f, o), c.slice))),
        h('div.ws-pbs', does('分设', () => split(c)), shut)];
    }
    if (st.tool === 'merge') {
      const targets = mergeTargets(st.idx, c), into = targets.find((t) => t.id === f.into) || targets[0];
      if (!into) return [h('p', '四邻里没有同属「' + c.realm.label + '」的州县可并。'), h('div.ws-pbs', shut)];
      return [h('p', '把「' + c.label + '」并进相邻的一处：两块合成一块，名与隶属用对方的。'),
        h('div.wa-form', field('并进', fromRoster({ fk: 'merge-into', cur: into.id, text: into.label, rows: targets.map((t) => ({ v: t.id, name: t.label, note: t.slice === c.slice ? '' : t.slice.label })), hint: '寻一处邻地', pick: (id) => { f.into = id; host.sheet(); } }))),
        h('div.ws-pbs', does('并入', () => merge(c, into.id)), shut)];
    }
    if (st.tool === 'boundary') {
      const at = phase(), why = at === 2 ? st.pt.why : '';
      return [h('p', '图上的白点是它的界点：点一个选中，拖过去，或点到新处；方向键微挪，按住 Shift 大五倍。一回只许挪一点，共界的邻地跟着动。'),
        h('p.wa-say' + (why ? '.bad' : at === 2 ? '.ok' : ''), why ? '这样挪不成：' + why : ['还没选界点。', '选着一个界点：拖过去，或点到新处。', '挪好了：落定，或放回原处。'][at]),
        h('div.ws-pbs', does('落定', commitMove, at < 2 || !!why, '落定（回车）'), h('button.ws-pb.bare', { type: 'button', disabled: !at, onclick: () => view.clearPoint() }, '放回'), shut)];
    }
    const last = c.realm.cells.length < 2;
    return [h('p', last ? '「' + c.label + '」是「' + c.realm.label + '」最后一块辖地，撤不得。'
      : '撤去「' + c.label + '」：图上抹掉这一块（留出空白），区划里删掉这一条，四邻的接壤重算。剧本别处还提到它，或它记着治所、驻军、户口的，撤不得——会说是哪里。'),
    h('div.ws-pbs', does('撤除「' + c.label + '」', () => remove(c), last), shut)];
  }

  // 图下缘那一条：在做什么、怎么收。没在动地界就没有
  function hint() {
    const k = (t) => h('kbd', t);
    if (st.draft) {
      const n = st.draft.points.length;
      return [h('b', st.draft.id ? '补绘' : '绘地'), h('span', '已落 ' + n + ' 点'), n >= 3 ? h('span', '点回首点或按', k('回车'), '收笔') : h('span', '在虚线框里点出轮廓'), h('span', k('Ctrl Z'), '撤一点'), h('span', k('Esc'), '作罢')];
    }
    if (st.tool !== 'boundary' || !st.cell) return null;
    const at = phase();
    return [h('b', '勘界'), h('span', '「' + st.cell.label + '」'),
      at === 2 && st.pt.why ? h('span', '挪不成：往回收一些，或换个方向') : at === 2 ? h('span', k('回车'), '落定 · ', k('Esc'), '放回') : at ? h('span', '拖过去，或点图上新处；方向键微挪') : h('span', '点一个白点，选中界点')];
  }

  return { start, addCorner, onPoint, page, blank, tools, hint, drop, close, dispose: () => clearTimeout(timer),
    key: (e) => (st.draft ? draftKey(e) : st.tool === 'boundary' && boundaryKey(e)) };
}
