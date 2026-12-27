// 剧本工坊 · 外壳：卷首横栏、目录、主案、国师席；键盘；开卷、存卷、写回、试玩、导出。
// 稿子（工作本）由 session 持有：掩卷不丢，试玩回来、再点「著卷」原样在。
import { h, replaceChildren as put } from '../../core/dom.js';
import { qianzi, openScrolls } from '../../kit/index.js';
import { createDoc } from '../model/doc.js';
import { GLANCE, chapterById, pathLabel, entityTitle, placeOf } from '../model/catalog.js';
import { createTrail } from '../model/trail.js';
import * as schema from '../../adapter/workshop-schema.js';
import { format, parse } from '../model/path.js';
import * as src from '../../adapter/workshop.js';
import { chapterView, pagesOf, pageAt } from './chapter.js';
import { launchView } from './launch.js';
import { openIdea } from './idea.js';
import { glanceView } from './glance.js';
import { createFinder } from './finder.js';
import { createNotice } from './notice.js';
import { spot } from './spot.js';
import { createScratch } from './scratch.js';
import { unfold } from './blocks.js';
import { createCrib } from './crib.js';
import { createTopbar } from './topbar.js';
import { createRail } from './rail.js';
import { createGrip } from './grip.js';
import { unroll } from './scroll.js';
import { toneOf } from './cover.js';
import { hangShi } from '../agent/seals.js';

const DRAFT = src.DRAFT;         // 暂存在卷宗里的编号都以它打头，一卷一份
const AUTOSAVE_MS = 30000;
const NO_KERNEL = '这里没有游戏内核：从游戏启幕的「著卷」进来才能写回、试玩';
const msg = (err) => String((err && err.message) || err || '未知的错');
// 字段怎么显：用途都摆在字段下面、英文原键跟在名后（改模组、对照代码的人打开）；各记在本机
const SHOWN = { notes: ['tm.workshop.showNotes', 'show-notes'], keys: ['tm.workshop.showKeys', 'show-keys'] };
const loadShown = (k) => { try { return localStorage.getItem(SHOWN[k][0]) === '1'; } catch (_err) { return false; } };
const hhmm = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : ''; };

export function newUiState() {
  return { chapter: GLANCE.id, key: new Map(), sub: new Map(), sel: new Map(), filter: new Map(), raw: new Set(), shown: new Map(), open: new Set(), trail: createTrail() };
}

// session：{ doc, book（这一卷的编号）, project:{ id（存过才有，就是 book）, name, source, gameId }, ui, unsaved, savedAt, autosavedRev, drafted（库里有它的一份暂存）,
//   yi（国师等着取舍的那份折子，朱笔写在稿本上：agent/onpage.js；没有是 null） }
// extensions：{ dock(shellApi) → { el, dispose … }, atlas(shellApi) → { mount, light, where, dispose } }（国师席、舆图，可无）
export function createShell({ session, stage = null, onPlaytest = null, onClose = null, extensions = {} }) {
  const el = h('div.ws.no-dock', { role: 'application', 'aria-label': '剧本工坊' });
  hangShi();
  const noPlay = src.env.kernel() && onPlaytest ? '' : NO_KERNEL;
  const finder = createFinder({ sc: () => session.doc.scenario, page: () => pageAt(session.doc.scenario, session.ui, session.ui.chapter), recent: () => trail().recent(8).map((p) => ({ kind: '近来', text: p.label, run: () => navigate(whereNow(p)) })), acts: () => acts(), go: (to) => navigate(to), say: () => viewSay() });
  const bar = createTopbar({ on: {
    home: () => goHome(), back: () => stroll(-1), forward: () => stroll(1), undo: () => undo(), redo: () => redo(),
    save: () => save(), play: () => playtest(), dock: () => toggleDock(), close: () => close(),
    title: () => { pendingFocus = 'name'; navigate({ chapter: 'scenarioOpening', key: 'name' }); }
  }, seek: finder.el, doc: () => session.doc, menu: () => moreItems(), noPlay });
  const rail = createRail({ go: (to) => navigate(to) });
  const main = h('main.ws-main');
  const grip = createGrip(el);
  const dockSlot = h('aside.ws-dock-slot', grip.el);
  const told = createNotice({ undo: () => undo() });
  el.append(bar.el, h('div.ws-body', rail.el, main, told.el, dockSlot));
  const host = document.getElementById('tm-newui-root') || document.body;
  host.append(el);

  const crib = createCrib({ main, session, say: () => viewSay() });
  const viewSay = () => (dock && dock.say ? (text, o) => { openDock(); dock.say(text, o); } : null);

  let view = null;          // 主案上的当前视图（{ el, light }）
  let pendingFocus = null;
  let saving = null;        // 正存着卷的那一趟
  let closed = false;
  let docOffs = [];
  let dock = null;
  let strolling = false;    // 这一回重画是退、进过来的
  let atlas = null, atlasLoad = null;
  let spelling = null, owed = false;   // 正拼着音的那一格；拼着时不重画（一画字就断了），拼完了补上
  main.addEventListener('compositionstart', (e) => { spelling = e.target; });
  main.addEventListener('compositionend', () => { spelling = null; if (owed) renderMain(); });

  const isDirty = () => !!session.doc && (session.doc.dirty() || session.unsaved);

  // ---------- 告示、确认 ----------
  const notice = (text, tone, o) => told.say(text, tone, o);
  function confirm({ title, text, ok = '好' }) {
    return new Promise((resolve) => {
      let yes = false;
      unroll({ title, width: '32rem', content: h('div.ws-form', [].concat(text).map((t) => (typeof t === 'string' ? h('p', t) : t))),
        actions: [{ label: ok, onclick: ({ close }) => { yes = true; close('ok'); } }],
        onClosing: () => resolve(yes) });
    });
  }
  function askUnsaved() {
    return new Promise((resolve) => {
      let r = null;
      const name = (session.doc && session.doc.scenario.name) || '这一卷';
      unroll({ title: '未存的改动', width: '32rem',
        content: h('div.ws-form', h('p', '「' + name + '」还有改动没存进卷宗。'), h('p', { style: { color: 'var(--ink-faint)', fontSize: 'var(--fs-2)' } }, '不存就换卷，这些改动便没了' + (!session.project.id && dock?.talking?.() ? '，跟国师说过的话也一并丢掉。' : '。'))),
        actions: [{ label: '存卷', onclick: ({ close }) => { r = 'save'; close('ok'); } }, { label: '不存', onclick: ({ close }) => { r = 'discard'; close('ok'); } }],
        onClosing: () => resolve(r) });
    });
  }

  // ---------- 字段怎么显、⋯ 里的几条 ----------
  const shown = { notes: false, keys: false };
  function show(k, on, { quiet = false } = {}) {
    shown[k] = !!on;
    el.classList.toggle(SHOWN[k][1], shown[k]);
    if (quiet) return;
    try { localStorage.setItem(SHOWN[k][0], shown[k] ? '1' : '0'); } catch (_err) { /* 记不下就只这一回 */ }
    if (session.doc) renderMain();
  }
  for (const k of Object.keys(SHOWN)) show(k, loadShown(k), { quiet: true });
  const moreItems = () => [
    { label: '写回游戏', hint: '装进开卷目录，开局时就能选', off: src.env.kernel() ? '' : NO_KERNEL, onpick: () => writeBack() },
    { label: '导出文件', hint: '这一卷的全部内容，一份 JSON', onpick: () => exportDialog() },
    { label: '换一卷', hint: '回到卷源；没存的先问你', onpick: () => goHome() },
    { label: '字段说明都摆出来', hint: '每一项底下写着它做什么用', on: shown.notes, onpick: () => show('notes', !shown.notes) },
    { label: '显出英文原键', hint: '对照代码、改模组时用', on: shown.keys, onpick: () => show('keys', !shown.keys) }
  ];

  // 检索里也寻得着的几件事：横栏上的、⋯ 里的（find：另认这几个词）
  const acts = () => [
    { text: '存卷', sub: '存进工坊卷宗（Ctrl S）', find: '保存 save', run: () => save() },
    { text: '试玩', sub: '以此稿开一局', find: '开局 测试 play', off: noPlay, run: () => playtest() },
    { text: '体检', sub: '能否开局、哪里不合', find: '检查 报错 check', run: () => navigate({ chapter: GLANCE.id }) },
    { text: '改动史', sub: '点哪一笔就回到哪一笔', find: '撤销 重做 撤回 恢复 历史 undo redo', run: () => bar.history.open() },
    dock ? { text: '国师', sub: '展开右手那一席', find: 'ai 助手', run: () => { openDock(); dock.wake?.(); } } : null
  ].filter(Boolean).concat(moreItems().map((m) => ({ text: m.label, sub: m.hint, off: m.off, run: m.onpick })));

  // ---------- 主案 ----------
  function viewCtx() {
    return {
      doc: session.doc,
      ui: Object.assign(session.ui, { rerender: renderMain, keys: shown.keys }),
      notice,
      focus: (fk) => { pendingFocus = fk; },   // 一处，或几处（落在头一处在的上头）
      ask: dock && dock.ask ? (what) => { openDock(); dock.ask(what); } : null,
      say: viewSay(),
      explain: dock && dock.explain ? (focus) => { openDock(); dock.explain(focus); } : null,
      navigate,
      confirm,
      chrome: paintChrome,
      refresh: () => { paintChrome(); renderMain(); },
      idea: (line) => openIdea({ open: openSource, notice, confirm, say: viewSay(), guoshi: !!dock }, { line, read: !!line }),
      play: src.env.kernel() && onPlaytest ? () => playtest() : null,
      atlas: extensions.atlas ? atlasPort : null,
      yi: session.yi ? session.yi.face() : null
    };
  }

  function renderMain() {
    if (closed) return;
    const active = document.activeElement;
    owed = !!spelling && spelling === active;
    if (owed) return;
    let fk = pendingFocus, a = null, b = null;
    const explicit = !!pendingFocus;
    if (!fk && active && main.contains(active) && active.dataset && active.dataset.fk) {
      fk = active.dataset.fk;
      try { a = active.selectionStart; b = active.selectionEnd; } catch (_err) { a = b = null; }
    }
    pendingFocus = null;
    const scrolls = new Map();
    for (const n of main.querySelectorAll('[data-sk]')) scrolls.set(n.dataset.sk, n.scrollTop);
    if (!session.doc) {
      view = launchView({ open: openSource, notice, confirm, refresh: async () => { await loadDrafts(); renderMain(); }, drafts: session.drafts || [], say: viewSay(), guoshi: !!dock,
        memo: session.launch || (session.launch = { line: '', seed: 0, all: false }) });
    } else if (session.ui.chapter === GLANCE.id) {
      view = glanceView(viewCtx());
    } else {
      view = chapterView(viewCtx(), session.ui.chapter);
    }
    put(main, view.el, session.doc ? crib.sync(view.el) : null);
    if (session.doc) { trail().visit(placeNow(), { moved: strolling }); paintBar(); }
    dock?.refreshFocus?.();
    for (const n of main.querySelectorAll('[data-sk]')) if (scrolls.has(n.dataset.sk)) n.scrollTop = scrolls.get(n.dataset.sk);
    if (fk) {
      const t = [].concat(fk).reduce((got, k) => got || main.querySelector('[data-fk="' + CSS.escape(k) + '"]'), null);
      if (t) {
        t.focus({ preventScroll: !explicit });
        if (explicit && t.tagName === 'TEXTAREA') t.setSelectionRange(t.value.length, t.value.length);   // 成段的字不全选：一敲就没了
        else if (explicit && t.select) t.select();
        else if (a != null && t.setSelectionRange) { try { t.setSelectionRange(a, b); } catch (_err) { /* 数字框不认选区 */ } }
      }
    }
    circleNow();
  }

  function busy(text) {
    main.replaceChildren(h('div.ws-busy', h('i'), text, h('i')));
  }

  function paintBar() {
    const s = session;
    if (!s.doc) { bar.paint({ sc: null, dock: false, docked: false }); return; }
    const prev = trail().peek(-1), next = trail().peek(1);
    bar.paint({ sc: s.doc.scenario, project: s.project, doc: s.doc, saving: !!saving, dirty: isDirty(), savedAt: s.savedAt ? hhmm(s.savedAt) : '',
      prev: prev && prev.label, next: next && next.label, dock: !!dock, docked: docked() });
  }
  function paintChrome() {
    paintBar();
    el.classList.toggle('no-rail', !session.doc);
    el.classList.toggle('no-doc', !session.doc);   // 没开卷：国师席收着（席上的话要有一卷才说得），正中那一格就是跟国师说话的地方
    rail.paint(session.doc ? session.doc.scenario : null, session.ui, session.yi);
  }

  // ---------- 开卷、换卷 ----------
  function bindDoc(doc) {
    for (const off of docOffs) off();
    el.dataset.tone = String(toneOf(doc.scenario.name));   // 书衣的布色：开卷时定下，写着卷名时不跟着变
    docOffs = [
      doc.on('change', (e) => {
        if (e.more) return;   // 改动史里一退几十笔：走完了只重画一回
        told.moved();
        paintChrome();
        if (e.origin && e.kind === 'edit') {
          if (view && view.light) view.light(e);
          for (const f of main.querySelectorAll('[data-live]')) f.repaint?.();   // 旗色、立绘、请国师的小签：值变了自己重画
          session.yi?.touch();
          return;
        }
        renderMain();
      }),
      doc.on('saved', () => paintChrome())
    ];
  }

  // draftId：续写暂存的一份时是那一份的编号，往后还暂存在原处
  function setDoc(sc, { source, projectId = null, gameId = '', unsaved = false, draftId = '', keep = {} }) {
    const doc = createDoc(sc, { source });
    session.doc = doc;
    // 开卷时就定下，头一次存卷、续写暂存都还是它：改动账、暂存都认它
    session.book = projectId || draftId.slice(DRAFT.length) || src.newProjectId();
    session.project = { id: projectId, name: sc.name || '', source, gameId: gameId || '' };
    session.ui = newUiState();
    session.unsaved = unsaved;
    session.savedAt = null;
    session.autosavedRev = -1;
    session.draftId = draftId || DRAFT + session.book;
    session.drafted = !!draftId;
    session.keep = keep;   // 库里眼下装成什么样：没动过的页，再存时不必重写
    session.drafts = session.yi = null;
    bindDoc(doc);
    dock?.setDoc?.(doc);
    paintChrome();
    renderMain();
  }

  // unsaved：读进来就算没存（立意起稿起的稿没有底本可回）；then：开好卷之后接着做的事（如把交代呈给国师）
  async function openSource(source, loader, { slow = false, unsaved = false, then = null } = {}) {
    if (!(await letGo())) return;
    busy(slow ? '展卷中……这一卷大，稍候' : '展卷中……');
    try {
      const got = await loader();
      const isRecord = got && typeof got === 'object' && 'scenario' in got && 'meta' in got;
      const sc = isRecord ? got.scenario : got;
      const meta = isRecord ? got.meta || {} : {}, keep = isRecord ? got.keep : {};
      if (!sc || typeof sc !== 'object' || Array.isArray(sc)) throw new Error('读到的不是一份剧本');
      if (source.kind === 'resume') {
        const orig = meta.source || {};
        setDoc(sc, { source: orig, projectId: orig.projectId || null, gameId: meta.gameId || '', unsaved: !meta.idle, draftId: source.ref, keep });
        notice(meta.idle ? '接着上回的话说' : '接着上回的稿子写', 'ok');
      } else {
        setDoc(sc, { source, projectId: source.kind === 'project' ? source.ref : null, gameId: source.gameId || meta.gameId || '', unsaved, keep });
      }
    } catch (err) {
      notice('开卷失败：' + msg(err));
      renderMain();
      return;
    }
    try { then?.(); } catch (err) { console.warn('[workshop] 开卷之后的事没做成', err); }
  }

  // 要放下眼下这一卷：没存的先问；说不存，暂存的那一份也一并去掉（从没存过的，跟国师说的话也不留）。回 false：不放
  async function letGo() {
    if (saving) await saving;
    if (!isDirty()) { await autosave(); return true; }
    const r = await askUnsaved();
    if (!r) return false;
    if (r === 'save') return save();
    session.autosavedRev = session.doc.revision;   // 不要的稿子，换卷的当口别又替它暂存一份
    if (!session.project.id) await dock?.forget?.();
    await dropDraft(session.draftId);
    return true;
  }

  async function goHome() {
    if (!session.doc) return;
    if (!(await letGo())) return;
    for (const off of docOffs) off();
    docOffs = [];
    session.doc = session.yi = null;
    session.project = null;
    session.unsaved = false;
    bar.history.close();
    dock?.setDoc?.(null);
    delete el.dataset.tone;
    await loadDrafts();
    paintChrome();
    renderMain();
  }

  async function loadDrafts() {
    try { session.drafts = (await src.listProjects()).filter((r) => String(r.id).startsWith(DRAFT)); }
    catch (_err) { session.drafts = null; }
  }

  // ---------- 存卷、暂存 ----------
  // 一趟一趟来：卷与暂存合用一套页，前一趟记好了哪几页写过，后一趟才省得下来
  let line = Promise.resolve();
  const inTurn = (fn) => (line = line.then(fn, fn));
  const dropDraft = (id) => inTurn(() => src.deleteProject(id).catch(() => {}));

  // 正存着又要存：等那一趟好了，其间又写过的再存一趟
  function save({ quiet = false } = {}) {
    if (!session.doc) return Promise.resolve(false);
    if (saving) return saving.then(() => (isDirty() ? save({ quiet }) : true));
    saving = inTurn(() => putAway(quiet)).finally(() => { saving = null; paintChrome(); });
    paintBar();
    return saving;
  }
  async function putAway(quiet) {
    const s = session, doc = s.doc, p = s.project, draft = s.draftId, at = doc.mark();
    try {
      const id = p.id || s.book;
      const meta = await src.saveProject({ id, name: doc.scenario.name || p.name, source: p.source, scenario: doc.scenario, gameId: p.gameId, keep: s.keep });
      p.id = id;
      s.drafted = false;
      doc.markSaved(at);   // 存着的时候又写了的，还算没存
      if (s.doc === doc) { s.unsaved = false; s.savedAt = meta.updatedAt; }
      dropDraft(draft);
      if (!quiet) notice('已存进工坊卷宗', 'ok');
      return true;
    } catch (err) {
      notice('存卷失败：' + msg(err));
      return false;
    }
  }

  // 没存的稿子每半分钟、窗子收起时、掩卷时、试玩前悄悄暂存一份（一卷留一份，下回开卷可续写）。
  // 从没存过的卷，一字没动、却跟国师说过话的，也留一份：下回翻开，话才有着落
  const autosave = () => inTurn(async () => {
    const s = session, doc = s.doc, dirty = isDirty();
    if (!doc || (dirty ? s.autosavedRev === doc.revision : s.project.id || s.drafted || !dock?.talking?.())) return;
    const rev = doc.revision;
    try {
      await src.saveProject({ id: s.draftId, name: doc.scenario.name || '未命名剧本', source: Object.assign({}, s.project.source, { projectId: s.project.id || '' }), scenario: doc.scenario, gameId: s.project.gameId, idle: !dirty, keep: s.keep });
      if (s.doc === doc) { s.autosavedRev = rev; s.drafted = true; }
    } catch (err) { console.warn('[workshop] 暂存失败', err); }
  });
  const autosaveTimer = setInterval(autosave, AUTOSAVE_MS);
  const onHide = () => { if (document.visibilityState === 'hidden') autosave(); };
  document.addEventListener('visibilitychange', onHide);

  // ---------- 撤销、重做、改动史 ----------
  function undo() { const e = session.doc && session.doc.undo(); if (e) notice('撤销：' + e.label); }
  function redo() { const e = session.doc && session.doc.redo(); if (e) notice('重做：' + e.label); }

  // ---------- 跳转 ----------
  // 眼下这一处：退回来、检索框里再点，都照它走。item：那一条本身（前面增删过了，凭它认出挪到第几）
  const trail = () => session.ui.trail || (session.ui.trail = createTrail());
  function placeNow() {
    const doc = session.doc, ui = session.ui, chapter = ui.chapter;
    if (chapter === GLANCE.id) return { go: { chapter }, label: GLANCE.short, item: null };
    const sc = doc.scenario, short = chapterById(chapter).short;
    const key = pageAt(sc, ui, chapter);
    let w = null;
    try { w = view && view.where ? view.where() : null; } catch (_err) { w = null; }
    const segs = (w && w.segs) || [];
    if (segs[0] === key && key === 'adminHierarchy' && segs.length > 1) return { go: { chapter, key, node: format(segs) }, label: pathLabel(sc, segs), item: null };
    if (segs[0] === key && w.index != null && doc.has(segs)) {
      const go = { chapter, key, sel: [w.list, w.index] };
      if (w.list.length === 2 && ui.sub.has(key)) go.sub = w.list[1];
      return { go, label: pathLabel(sc, segs), item: doc.get(segs) };
    }
    const page = pagesOf(sc, chapter).find((p) => p.id === key);
    return { go: Object.assign({ chapter, key }, ui.sub.has(key) ? { sub: ui.sub.get(key) } : null), label: page && page.title !== short ? short + ' · ' + page.title : short, item: null };
  }
  // 走过的一处如今在哪儿：那一条前头增删过了，凭它自己认出挪到第几
  function whereNow(p) {
    const list = p.go.sel && p.item ? session.doc.get(p.go.sel[0]) : null, i = Array.isArray(list) ? list.indexOf(p.item) : -1;
    return i < 0 ? p.go : Object.assign({}, p.go, { sel: [p.go.sel[0], i] });
  }
  function stroll(by) {
    const p = session.doc && trail().step(by);
    if (!p) return;
    strolling = true;
    try { navigate(whereNow(p)); } finally { strolling = false; }
  }

  // go：{ chapter, key, sub, sel:[listPath, index | '+n'（国师要添的一条）], node, at（翻到了，再寻到这一格）, word（那一格里要选中的字）,
  //   touched（名录里只列国师这一轮动到的） }
  function navigate(go) {
    if (!session.doc) return;
    const ui = session.ui;
    circling = null;
    dock?.giveWay?.();   // 折子正摊在主案上的，先收了
    if (go.chapter) ui.chapter = go.chapter;
    if (go.key) ui.key.set(ui.chapter, go.key);
    if (go.sub) ui.sub.set(go.key, go.sub);
    if (go.node) {
      ui.sel.set('adminHierarchy', go.node);
      const parts = go.node.split('.');
      for (let i = 4; i < parts.length; i += 2) ui.open.add('t:' + parts.slice(0, i).join('.'));
    }
    if (go.sel) {
      const list = format(go.sel[0]);
      ui.sel.set(list, go.sel[1]);
      ui.filter.delete(list);
      ui.facet?.delete(list);
      if (go.touched) (ui.touched || (ui.touched = new Set())).add(list);
    }
    if (go.at) unfold(ui, parse(go.at));
    paintChrome();
    rail.reveal();
    renderMain();
    const on = main.querySelector('.ws-row.on, .ws-tnode.on');
    if (on) on.scrollIntoView({ block: 'center' });
    if (go.at) spot(main, go.at, go.word);
    takeKeys(go);
  }
  // 键盘没着落的（从检索来，写字的那一格收了），就落在翻到的那一处：那一格里，不然名录的那一行，再不然图上。
  // 正在别处写字、按钮的，不抢
  function takeKeys(go) {
    if (document.activeElement && document.activeElement !== document.body) return;
    const keys = [go.at, go.sel && format(go.sel[0]) + '#' + go.sel[1], go.node && 'adminHierarchy#' + go.node, '#tu'].filter(Boolean);
    const at = keys.reduce((got, k) => got || main.querySelector('[data-fk="' + CSS.escape(k) + '"]'), null);
    if (at) at.focus({ preventScroll: true });
  }

  // ---------- 写回、试玩、导出 ----------
  async function writeBack() {
    if (!session.doc) return;
    if (!src.env.kernel()) { notice(NO_KERNEL); return; }
    const sc = session.doc.scenario;
    const official = await src.isOfficialId(sc.id);
    const how = session.project.gameId ? '盖掉上回写回的那一份。'
      : official ? '另起一份自撰剧本；官方卷原样不动。'
      : '以编号「' + (sc.id || '（无）') + '」装进去；目录里已有这个编号的，换成这一份。';
    const ok = await confirm({ title: '写回游戏', ok: '写回', text: ['把「' + String(sc.name || '未命名剧本').replace(/（官方）/g, '') + '」装进开卷目录，' + how, '写回后稿子也一并存进工坊卷宗。'] });
    if (!ok) return;
    try {
      const r = await src.installToGame(sc, { gameId: session.project.gameId });
      session.project.gameId = r.id;
      await save({ quiet: true });
      notice('已写回：开卷目录里有「' + r.name + '」' + (r.persisted ? '' : '（这一回有效；没能落盘）'), 'ok');
    } catch (err) {
      notice('写回失败：' + msg(err));
    }
  }

  function playtest() {
    if (!session.doc) return;
    if (!src.env.kernel() || !onPlaytest) { notice(NO_KERNEL); return; }
    let mode = 'yanyi';
    const modes = qianzi([{ value: 'yanyi', label: '演义' }, { value: 'strict_hist', label: '史实' }], { value: mode, onchange: (v) => { mode = v; } });
    unroll({ title: '试玩', note: '以此稿开一局', width: '36rem',
      content: h('div.ws-form', h('p', '照这份稿子抄一卷，拿抄本开一局。抄本名后标着「试玩」，只在这一窗口里有，不存盘；稿子不动。'),
        h('p', '玩罢回启幕，再点「著卷」，稿子原样还在。'),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '1rem' } }, h('span', '推演之法'), modes)),
      actions: [{ label: '开局试玩', onclick: ({ close: shut }) => { shut('ok'); startPlay(mode); } }] });
  }
  async function startPlay(mode) {
    try {
      await autosave();
      const r = await src.installToGame(session.doc.scenario, { sandbox: true });
      await close({ quiet: true, why: 'playtest' });
      onPlaytest(r.id, mode);
    } catch (err) {
      notice('试玩开不了：' + msg(err));
    }
  }

  function exportDialog() {
    if (!session.doc) return;
    const sc = session.doc.scenario;
    const name = String(sc.name || 'scenario');
    const actions = [{ label: '下载文件', onclick: ({ close: shut }) => { shut('ok'); try { src.exportFile(sc, name); notice('已导出「' + name + '.json」', 'ok'); } catch (err) { notice('导出失败：' + msg(err)); } } }];
    if (src.env.desktop()) actions.push({ label: '存进剧本目录', onclick: async ({ close: shut }) => { shut('ok'); try { await src.saveDesktop(sc, name); notice('已存进剧本目录', 'ok'); } catch (err) { notice('存不进：' + msg(err)); } } });
    unroll({ title: '导出', note: '剧本文件', width: '32rem',
      content: h('div.ws-form', h('p', '导出这一卷此刻的全部内容（JSON）。游戏的「导入剧本」与旧工坊都认。'),
        h('p', { style: { color: 'var(--ink-faint)', fontSize: 'var(--fs-2)' } }, '编辑器不认识的字段原样带出，键序不动。')),
      actions });
  }

  // ---------- 国师席、舆图（扩展） ----------
  // 眼下在看哪一处：国师席随话带给国师（写法与旧栏同：当前模块、当前集合/字段、选中第几项）
  function focus() {
    const doc = session.doc;
    if (!doc || !view || typeof view.where !== 'function') return null;
    const ch = chapterById(session.ui.chapter);
    const mod = ch ? ch.short : '';
    let w = null;
    try { w = view.where(); } catch (_err) { w = null; }
    if (!w || !w.segs) return { text: '当前模块：' + mod, label: mod, path: '' };
    const sc = doc.scenario;
    const segs = w.segs;
    const list = w.list || segs.slice(0, 1);
    let text = '当前模块：' + mod + '，当前集合/字段：' + format(list);
    if (w.index != null) text += '，选中第 ' + w.index + ' 项「' + entityTitle(segs[0], doc.get(segs), w.index) + '」';
    else if (segs.length > list.length) text += '，选中 ' + format(segs) + '（' + pathLabel(sc, segs) + '）';
    return { text, label: pathLabel(sc, segs), path: format(segs), fresh: w.fresh || '' };
  }
  const docked = () => !!dock && !el.classList.contains('no-dock');
  // 收了，光标到横栏那方印上（再按一下又请回来）；开了，光标到笺上，接着就能说
  function toggleDock() {
    if (!dock) return;
    el.classList.toggle('no-dock');
    paintBar();
    if (docked()) dock.wake?.(); else bar.dock.focus();
  }
  function openDock() { if (!dock || docked()) return; el.classList.remove('no-dock'); paintBar(); }
  // 舆图：头一回进有州县的地图一目才载引擎与画幅；此后同一幅画在章页间挪来挪去，镜头与选区不丢
  const atlasPort = {
    mount(slot, key, ctx) {
      if (atlas) { atlas.mount(slot, key, ctx); return; }
      slot.append(h('div.ws-busy', h('i'), '展开舆图……', h('i')));
      if (!atlasLoad) {
        atlasLoad = extensions.atlas(api).then((a) => { if (closed) a.dispose?.(); else atlas = a; },
          (err) => { atlasLoad = null; throw err; });
      }
      atlasLoad.then(() => { if (!closed && slot.isConnected) { renderMain(); takeKeys({}); } },
        (err) => { console.warn('[workshop] 舆图没展开', err); if (slot.isConnected) put(slot, h('div.ws-empty', h('b', '舆图没展开'), h('small', msg(err)))); });
    },
    light: (e) => atlas?.light(e),
    turn: (by) => atlas?.turn(by),
    where: () => (atlas ? atlas.where() : null)
  };
  // 一份改动动过的几处，在舆图上圈出来看（s 见 atlas/marks.js）。不在那幅图上的先翻过去；图头一回展开要载一会儿，摆好了再圈
  let circling = null;
  function circle(...what) {
    const { field } = what[0];
    if (!atlas || !atlas.marks.here(field)) navigate(placeOf([field])); else dock?.giveWay?.();
    circling = what;
    circleNow();
  }
  function circleNow() {
    if (!circling || !atlas || !atlas.marks.here(circling[0].field)) return;
    const what = circling;
    circling = null;
    atlas.marks.show(...what);
  }
  const map = extensions.atlas ? { show: circle, shows: (id) => !!atlas && atlas.marks.shows(id), free: (field) => !!atlas && atlas.marks.free(field), busy: () => !!atlas && atlas.marks.busy(),
    point: (id, keys) => atlas?.marks.point(id, keys), retake: (id) => atlas?.marks.retake(id), recheck: () => atlas?.marks.recheck(), hide: (id) => atlas?.marks.hide(id), settle: (id) => atlas?.marks.settle(id) } : null;

  // ---------- 键盘 ----------
  const scratch = createScratch(() => (session.doc ? session.doc.revision : 0));
  function onKey(e) {
    if (closed) return;
    const mod = e.ctrlKey || e.metaKey;
    const t = e.target, k = String(e.key).toLowerCase(), veiled = openScrolls() > 0;   // 正收着的不算
    // 撤、重做：先撤这一格里没进稿子的字，再轮到稿子。展卷开着的只撤字；正绘着地的，撤的是落下的点，舆图自己管
    if (mod && !e.altKey && (k === 'z' || k === 'y')) {
      const again = k === 'y' || e.shiftKey, mine = !veiled && !!session.doc && !t.closest?.('.ws-own-undo');
      if (!mine && !scratch.isText(t)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!scratch.back(t, again) && mine) { if (again) redo(); else undo(); }
      return;
    }
    if (veiled) return;
    // Alt ←→：退回、再往前（写字的地方不抢：那是逐词挪光标）
    if (e.altKey && !mod && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !(t && t.closest && t.closest('input, textarea, select'))) {
      e.preventDefault();
      stroll(e.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    // Alt ↑↓：翻到上一条、下一条（没有名录的翻页），正写着哪一格还在哪一格。下拉的单子不抢（Alt ↓ 是展开它）
    if (e.altKey && !mod && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && session.doc && view && view.turn && !(t && t.closest && t.closest('select, .ws-pick, .ws-seek, .ws-own-alt'))) {
      e.preventDefault();
      e.stopPropagation();
      dock?.giveWay?.();
      view.turn(e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    // Alt+Enter：国师的手札铺满书案、收回右手
    if (e.altKey && !mod && !e.shiftKey && e.key === 'Enter' && !e.repeat && session.doc && dock?.widen) { e.preventDefault(); e.stopPropagation(); openDock(); dock.widen(); return; }
    if (!mod || e.altKey) return;
    if (k === 's') { e.preventDefault(); e.stopPropagation(); save(); }
    else if (k === 'k') { e.preventDefault(); e.stopPropagation(); if (session.doc) finder.focus(); }
  }
  window.addEventListener('keydown', onKey, true);

  // ---------- 掩卷 ----------
  async function close({ quiet = false, why } = {}) {
    if (closed) return;
    closed = true;
    const kept = autosave();   // 不等它：大卷头一回暂存要一两秒，掩卷照掩
    clearInterval(autosaveTimer);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('keydown', onKey, true);
    scratch.dispose();
    for (const off of docOffs) off();
    docOffs = [];
    grip.dispose();
    dock?.dispose?.();
    atlas?.dispose?.();
    atlas = null;
    try { stage?.thaw?.(); } catch (_err) { /* 舞台不在 */ }
    el.classList.remove('on');
    const ms = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t-3')) || 420;
    await new Promise((r) => setTimeout(r, ms));
    el.remove();
    if (!quiet && session.doc && isDirty()) console.info('[workshop] 稿子暂存着，再点「著卷」回来');
    onClose?.(why);
    await kept;
  }

  // keep：悄悄暂存一份；refreshFocus：主案里的视图自己换了选区（不经重绘，如舆图）时，叫国师席重读「眼下」
  // map：舆图上圈几处来看（没有舆图的，null）
  const api = { el, session, notice, confirm, navigate, map, renderMain, paintChrome, close, save, keep: autosave, focus, toggleDock, openDock, refreshFocus: () => dock?.refreshFocus?.(), get doc() { return session.doc; } };

  // ---------- 起 ----------
  // 人物字段的说明、选项与范围照内核的人物字段规格：开发页没有内核，按需载入，载好重画一遍
  if (!schema.loaded()) schema.ensure().then(() => { if (!closed && session.doc) renderMain(); }, (err) => console.warn('[workshop] 人物字段规格没载入', err));
  (async () => {
    if (extensions.dock) {
      try {
        dock = await extensions.dock(api);
        if (dock && dock.el) { dockSlot.append(dock.el); el.classList.remove('no-dock'); }
      } catch (err) { console.warn('[workshop] 国师席没起来', err); dock = null; }
    }
    if (!session.doc) await loadDrafts();
    else bindDoc(session.doc);
    dock?.setDoc?.(session.doc || null);
    paintChrome();
    renderMain();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.classList.add('on');
      setTimeout(() => { if (!closed) try { stage?.freeze?.(); } catch (_err) { /* 舞台不在 */ } }, 450);
    }));
  })();

  return api;
}
