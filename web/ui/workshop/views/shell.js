// 剧本工坊 · 外壳：卷首横栏、章签、主案、国师席、案脚；键盘；开卷、存卷、写回、试玩、导出。
// 稿子（工作本）由 session 持有：掩卷不丢，试玩回来、再点「著卷」原样在。
import { h, replaceChildren as put } from '../../core/dom.js';
import { juan, yapai, sealButton, qianzi } from '../../kit/index.js';
import { createDoc } from '../model/doc.js';
import { CHAPTERS, MISC, GLANCE, chapterKeys, chapterById, pathLabel, entityTitle } from '../model/catalog.js';
import { essentials } from '../model/glance.js';
import * as start from '../../adapter/workshop-start.js';
import * as schema from '../../adapter/workshop-schema.js';
import { adminTrees, flattenTree } from '../model/dialect.js';
import { format } from '../model/path.js';
import * as src from '../../adapter/workshop.js';
import { chapterView, countOf, chapterFill } from './chapter.js';
import { launchView } from './launch.js';
import { glanceView } from './glance.js';
import { openFinder } from './finder.js';
import { createCrib } from './crib.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

const AUTOSAVE = '__autosave__';
const AUTOSAVE_MS = 120000;
const NO_KERNEL = '这里没有游戏内核：从游戏启幕的「著卷」进来才能写回、试玩';
const msg = (err) => String((err && err.message) || err || '未知的错');
// 「原键」：字段的英文键显不显（改模组、对照代码的人打开；记在本机）
const KEYS_PREF = 'tm.workshop.showKeys';
const loadKeys = () => { try { return localStorage.getItem(KEYS_PREF) === '1'; } catch (_err) { return false; } };
const hhmm = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : ''; };

export function newUiState() {
  return { chapter: GLANCE.id, key: new Map(), sub: new Map(), sel: new Map(), filter: new Map(), raw: new Set(), shown: new Map(), open: new Set() };
}

// session：{ doc, project:{ id, name, source, gameId }, ui, unsaved, savedAt, autosavedRev }
// extensions：{ dock(shellApi) → { el, dispose … }, atlas(shellApi) → { mount, light, where, dispose } }（国师席、舆图，可无）
export function createShell({ session, stage = null, onPlaytest = null, onClose = null, extensions = {} }) {
  const el = h('div.ws.no-dock', { role: 'application', 'aria-label': '剧本工坊' });
  const bar = h('header.ws-bar');
  const rail = h('nav.ws-rail', { 'aria-label': '章' });
  const main = h('main.ws-main');
  const dockSlot = h('aside.ws-dock-slot', { style: { minHeight: 0, display: 'flex' } });
  const foot = h('footer.ws-foot');
  el.append(bar, h('div.ws-body', rail, main, dockSlot), foot);
  const host = document.getElementById('tm-newui-root') || document.body;
  host.append(el);

  const crib = createCrib({ main, session, say: () => viewSay() });
  const viewSay = () => (dock && dock.say ? (text, o) => { openDock(); dock.say(text, o); } : null);

  let view = null;          // 主案上的当前视图（{ el, light }）
  let pendingFocus = null;
  let saving = false;
  let closed = false;
  let docOffs = [];
  let dock = null;
  let histBox = null;
  let finder = null;
  let atlas = null, atlasLoad = null;

  const isDirty = () => !!session.doc && (session.doc.dirty() || session.unsaved);

  // ---------- 告示、确认 ----------
  let noticeEl = null, noticeTimer = 0;
  function notice(text, tone = '') {
    if (!noticeEl) { noticeEl = h('div.ws-notice', { role: 'status' }); el.append(noticeEl); }
    noticeEl.textContent = text;
    noticeEl.className = 'ws-notice on' + (tone === 'ok' ? ' ok' : '');
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => noticeEl && noticeEl.classList.remove('on'), 3600);
  }
  function confirm({ title, text, ok = '好' }) {
    return new Promise((resolve) => {
      let yes = false;
      juan({ title, width: '32rem', content: h('div.ws-form', [].concat(text).map((t) => (typeof t === 'string' ? h('p', t) : t))),
        actions: [{ label: ok, onclick: ({ close }) => { yes = true; close('ok'); } }],
        onClosing: () => resolve(yes) });
    });
  }
  function askUnsaved() {
    return new Promise((resolve) => {
      let r = null;
      const name = (session.doc && session.doc.scenario.name) || '这一卷';
      juan({ title: '未存的改动', width: '32rem',
        content: h('div.ws-form', h('p', '「' + name + '」还有改动没存进卷宗。'), h('p', { style: { color: 'var(--ink-faint)', fontSize: 'var(--fs-2)' } }, '不存就换卷，这些改动便没了。')),
        actions: [{ label: '存卷', onclick: ({ close }) => { r = 'save'; close('ok'); } }, { label: '不存', onclick: ({ close }) => { r = 'discard'; close('ok'); } }],
        onClosing: () => resolve(r) });
    });
  }

  // ---------- 卷首横栏 ----------
  const home = sealButton({ chars: ['著', '卷'], size: '2.5rem', title: '卷源：换一卷', rotate: -4, onclick: () => goHome() });
  home.classList.add('ws-home');
  const nameB = h('b'), nameS = h('small');
  const offBtn = (label, reason) => h('button.q-yapai.off', { type: 'button', 'aria-disabled': 'true', title: reason, onclick: () => notice(label + '：' + reason) }, label);
  const bSave = yapai('存卷', { onclick: () => save(), title: '存进工坊卷宗（Ctrl S）' });
  const bPlay = src.env.kernel() && onPlaytest ? yapai('试玩', { onclick: () => playtest(), title: '以此稿开一局试玩' }) : offBtn('试玩', NO_KERNEL);
  const bBack = src.env.kernel() ? yapai('写回', { onclick: () => writeBack(), title: '装进游戏的开卷目录' }) : offBtn('写回', NO_KERNEL);
  const bExport = yapai('导出', { onclick: () => exportDialog(), title: '导出剧本文件' });
  const acts = h('div.ws-acts', bSave, bPlay, bBack, bExport);
  const kUndo = h('button.ws-key', { type: 'button', title: '撤销（Ctrl Z）', onclick: () => undo() }, '撤销');
  const kRedo = h('button.ws-key', { type: 'button', title: '重做（Ctrl Shift Z）', onclick: () => redo() }, '重做');
  const kFind = h('button.ws-key', { type: 'button', title: '检索（Ctrl K）', onclick: () => find() }, '检索', h('kbd', 'Ctrl K'));
  const kRaw = h('button.ws-key', { type: 'button', title: '显出字段的英文原键（对照代码、改模组时用）', onclick: () => setKeys(!showKeys) }, '原键');
  const kDock = h('button.ws-key', { type: 'button', title: '国师席：开合', hidden: true, onclick: () => toggleDock() }, '国师');
  const keys = h('div.ws-keys', kUndo, kRedo, kFind, kRaw, kDock);
  let showKeys = false;
  function setKeys(on, { quiet = false } = {}) {
    showKeys = !!on;
    el.classList.toggle('show-keys', showKeys);
    kRaw.classList.toggle('on', showKeys);
    kRaw.setAttribute('aria-pressed', String(showKeys));
    if (quiet) return;
    try { localStorage.setItem(KEYS_PREF, showKeys ? '1' : '0'); } catch (_err) { /* 记不下就只这一回 */ }
    if (session.doc) renderMain();
  }
  setKeys(loadKeys(), { quiet: true });
  const bClose = yapai('掩卷', { onclick: () => close(), title: '收起工坊（稿子留着，再点「著卷」回来）' });
  bar.append(home, h('div.ws-name', nameB, nameS), h('span.ws-spacer'), acts, keys, h('div.ws-acts', bClose));

  // ---------- 章签 ----------
  function gist(sc, c) {
    if (c.id === 'glance') {
      let entry = null;
      try { entry = start.loaded() ? start.inspect(sc) : null; } catch (_err) { entry = null; }
      const lack = essentials(sc, entry).filter((it) => it.need === 'must' && it.ok === false).length;
      return lack ? '缺 ' + cnt(lack) + ' 件' : entry ? '可开局' : '……';
    }
    if (c.id === 'peopleLineages' && Array.isArray(sc.characters)) return cnt(sc.characters.length) + ' 人';
    if (c.id === 'factionsSociety' && Array.isArray(sc.factions)) return cnt(sc.factions.length) + ' 方';
    if (c.id === 'eventsChronicle' && Array.isArray(sc.events)) return cnt(sc.events.length) + ' 事';
    if (c.id === 'adminMap') {
      let n = 0;
      for (const t of adminTrees(sc)) n += flattenTree(t.nodes).length;
      if (n) return cnt(n) + ' 处';
    }
    return cnt(chapterKeys(sc, c.id).present.length) + ' 项';
  }
  // 一章一枚签，重绘只改签上的字与样子，不换签：换了签，刚点过的那一枚底下指针没动，悬停提示又冒出来
  const railSlips = new Map();
  function renderRail() {
    const sc = session.doc && session.doc.scenario;
    if (!sc) { rail.replaceChildren(); railSlips.clear(); el.classList.add('no-rail'); return; }
    el.classList.remove('no-rail');
    const list = [GLANCE].concat(CHAPTERS);
    if (chapterKeys(sc, 'misc').present.length) list.push(MISC);
    const slips = list.map((c) => {
      const fill = c.id === 'misc' || c.id === 'glance' ? { missing: [] } : chapterFill(sc, c.id);
      let slip = railSlips.get(c.id);
      if (!slip) {
        const g = h('small');
        slip = { b: h('button', { type: 'button', onclick: () => navigate({ chapter: c.id }) }, h('b', c.short), g), g };
        railSlips.set(c.id, slip);
      }
      const { b } = slip;
      b.className = 'ws-slip' + (c.id === 'glance' ? ' glance' : '') + (session.ui.chapter === c.id ? ' on' : '') + (fill.missing.length ? ' gap' : '');
      // 悬停提示收编过 title（挪进 data-tiao）的，话没变就不再写回去
      const tip = c.title + (fill.missing.length ? '（规格尚缺 ' + fill.missing.length + ' 项）' : '');
      if (b.dataset.tiao === tip) b.removeAttribute('title');
      else if (b.getAttribute('title') !== tip) b.setAttribute('title', tip);
      const g = gist(sc, c);
      if (slip.g.textContent !== g) slip.g.textContent = g;
      return b;
    });
    if (slips.length !== rail.children.length || slips.some((b, i) => rail.children[i] !== b)) rail.replaceChildren(...slips);
  }

  // ---------- 主案 ----------
  function viewCtx() {
    return {
      doc: session.doc,
      ui: Object.assign(session.ui, { rerender: renderMain, keys: showKeys }),
      notice,
      focus: (fk) => { pendingFocus = fk; },
      ask: dock && dock.ask ? (what) => { openDock(); dock.ask(what); } : null,
      say: viewSay(),
      explain: dock && dock.explain ? (focus) => { openDock(); dock.explain(focus); } : null,
      navigate,
      confirm,
      refresh: () => { paintChrome(); renderMain(); },
      play: src.env.kernel() && onPlaytest ? () => playtest() : null,
      atlas: extensions.atlas ? atlasPort : null,
      openRaw: null
    };
  }

  function renderMain() {
    if (closed) return;
    const active = document.activeElement;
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
      view = launchView({ open: openSource, notice, confirm, refresh: () => renderMain(), resume: session.resume || null, say: viewSay() });
    } else if (session.ui.chapter === GLANCE.id) {
      view = glanceView(viewCtx());
    } else {
      view = chapterView(viewCtx(), session.ui.chapter);
    }
    put(main, view.el, session.doc ? crib.sync(view.el) : null);
    dock?.refreshFocus?.();
    for (const n of main.querySelectorAll('[data-sk]')) if (scrolls.has(n.dataset.sk)) n.scrollTop = scrolls.get(n.dataset.sk);
    if (fk) {
      const t = main.querySelector('[data-fk="' + CSS.escape(fk) + '"]');
      if (t) {
        t.focus({ preventScroll: !explicit });
        if (explicit && t.select) t.select();
        else if (a != null && t.setSelectionRange) { try { t.setSelectionRange(a, b); } catch (_err) { /* 数字框不认选区 */ } }
      }
    }
  }

  function busy(text) {
    main.replaceChildren(h('div.ws-busy', h('i'), text, h('i')));
  }

  // ---------- 案脚 ----------
  function renderFoot() {
    const s = session;
    if (!s.doc) { put(foot, h('span', '剧本工坊'), h('span', '择一卷起手')); return; }
    const n = s.doc.editCount();
    const dirty = isDirty();
    const srcLabel = s.project.source && s.project.source.label ? s.project.source.label : '';
    put(foot, 
      srcLabel ? h('span', '底本 ', h('b', srcLabel)) : null,
      h('span', '改动 ', h('b', cnt(n)), ' 笔'),
      saving ? h('span', '存卷中……') : dirty ? h('span.warn', '未存') : h('span.ok', s.savedAt ? '已存 · ' + hhmm(s.savedAt) : '未改'),
      s.project.gameId ? h('span', '已写回游戏') : null,
      h('span.ws-spacer'),
      h('button', { type: 'button', onclick: () => toggleHistory() }, '改动史'),
      h('button', { type: 'button', onclick: () => find() }, '检索 · Ctrl K'));
  }

  function paintChrome() {
    const s = session;
    const sc = s.doc && s.doc.scenario;
    nameB.textContent = sc ? (sc.name || '未命名剧本') : '剧本工坊';
    nameS.replaceChildren();
    if (sc) {
      nameS.append([sc.dynasty, sc.era, sc.role].filter(Boolean).join(' · ') || '（时代未填）');
      if (s.project.source && s.project.source.kind === 'official') nameS.append(h('i', '官方底本的副本'));
      else if (!s.project.id) nameS.append(h('i', '新稿 · 未入卷宗'));
    } else nameS.append('著卷：改一卷，或另起一卷');
    acts.hidden = !sc;
    keys.hidden = !sc;
    kUndo.disabled = !(sc && s.doc.canUndo());
    kRedo.disabled = !(sc && s.doc.canRedo());
    bSave.classList.toggle('dirty', isDirty());
    kDock.hidden = !dock;
    renderRail();
    renderFoot();
    if (histBox) paintHistory();
  }

  // ---------- 开卷、换卷 ----------
  function bindDoc(doc) {
    for (const off of docOffs) off();
    docOffs = [
      doc.on('change', (e) => {
        paintChrome();
        if (e.origin && e.kind === 'edit') { if (view && view.light) view.light(e); return; }
        renderMain();
      }),
      doc.on('saved', () => paintChrome())
    ];
  }

  function setDoc(sc, { source, projectId = null, gameId = '', unsaved = false }) {
    const doc = createDoc(sc, { source });
    session.doc = doc;
    session.project = { id: projectId, name: sc.name || '', source, gameId: gameId || '' };
    session.ui = newUiState();
    session.unsaved = unsaved;
    session.savedAt = null;
    session.autosavedRev = -1;
    session.resume = null;
    bindDoc(doc);
    dock?.setDoc?.(doc);
    paintChrome();
    renderMain();
  }

  // unsaved：读进来就算没存（立意起稿起的稿没有底本可回）；then：开好卷之后接着做的事（如把交代呈给国师）
  async function openSource(source, loader, { slow = false, unsaved = false, then = null } = {}) {
    if (isDirty()) {
      const r = await askUnsaved();
      if (!r) return;
      if (r === 'save') await save();
    }
    busy(slow ? '展卷中……这一卷大，稍候' : '展卷中……');
    try {
      const got = await loader();
      const isRecord = got && typeof got === 'object' && 'scenario' in got && 'meta' in got;
      const sc = isRecord ? got.scenario : got;
      const meta = isRecord ? got.meta || {} : {};
      if (!sc || typeof sc !== 'object' || Array.isArray(sc)) throw new Error('读到的不是一份剧本');
      if (source.kind === 'resume') {
        const orig = meta.source || {};
        setDoc(sc, { source: orig, projectId: orig.projectId || null, gameId: meta.gameId || '', unsaved: true });
        notice('接着上回的稿子写', 'ok');
      } else {
        setDoc(sc, { source, projectId: source.kind === 'project' ? source.ref : null, gameId: source.gameId || meta.gameId || '', unsaved });
      }
    } catch (err) {
      notice('开卷失败：' + msg(err));
      renderMain();
      return;
    }
    try { then?.(); } catch (err) { console.warn('[workshop] 开卷之后的事没做成', err); }
  }

  async function goHome() {
    if (!session.doc) return;
    if (isDirty()) {
      const r = await askUnsaved();
      if (!r) return;
      if (r === 'save') await save();
    }
    for (const off of docOffs) off();
    docOffs = [];
    session.doc = null;
    session.project = null;
    session.unsaved = false;
    dock?.setDoc?.(null);
    await loadResume();
    paintChrome();
    renderMain();
  }

  async function loadResume() {
    try {
      const rows = await src.listProjects();
      session.resume = rows.find((r) => r.id === AUTOSAVE) || null;
    } catch (_err) { session.resume = null; }
  }

  // ---------- 存卷、暂存 ----------
  async function save({ quiet = false } = {}) {
    const s = session;
    if (!s.doc || saving) return false;
    saving = true;
    renderFoot();
    try {
      if (!s.project.id) s.project.id = src.newProjectId();
      const meta = await src.saveProject({ id: s.project.id, name: s.doc.scenario.name || s.project.name, source: s.project.source, scenario: s.doc.scenario, gameId: s.project.gameId });
      s.doc.markSaved();
      s.unsaved = false;
      s.savedAt = meta.updatedAt;
      src.deleteProject(AUTOSAVE).catch(() => {});
      if (!quiet) notice('已存进工坊卷宗', 'ok');
      return true;
    } catch (err) {
      notice('存卷失败：' + msg(err));
      return false;
    } finally {
      saving = false;
      paintChrome();
    }
  }

  // 没存的稿子每两分钟、掩卷时、试玩前悄悄暂存一份（只留一份，下回开卷可续写）
  async function autosave() {
    const s = session;
    if (!s.doc || !isDirty() || s.autosavedRev === s.doc.revision) return;
    try {
      await src.saveProject({ id: AUTOSAVE, name: s.doc.scenario.name || '未命名剧本', source: Object.assign({}, s.project.source, { projectId: s.project.id || '' }), scenario: s.doc.scenario, gameId: s.project.gameId });
      s.autosavedRev = s.doc.revision;
    } catch (err) { console.warn('[workshop] 暂存失败', err); }
  }
  const autosaveTimer = setInterval(autosave, AUTOSAVE_MS);

  // ---------- 撤销、重做、改动史 ----------
  function undo() { const e = session.doc && session.doc.undo(); if (e) notice('撤销：' + e.label); }
  function redo() { const e = session.doc && session.doc.redo(); if (e) notice('重做：' + e.label); }

  function toggleHistory() {
    if (histBox) { histBox.remove(); histBox = null; return; }
    if (!session.doc) return;
    histBox = h('div.ws-float.ws-hist', { role: 'dialog', 'aria-label': '改动史' });
    el.append(histBox);
    paintHistory();
  }
  function paintHistory() {
    if (!histBox || !session.doc) return;
    const { done, undone } = session.doc.history();
    const t = (at) => { const d = new Date(at); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const rows = [];
    undone.slice().reverse().forEach((e, k) => {
      const steps = undone.length - k;
      rows.push(h('li.undone.k-' + e.kind, { title: '点了重做到这一笔' }, h('i', t(e.at)), h('span', e.label), h('button.ws-pb.bare', { type: 'button', onclick: () => { for (let i = 0; i < steps; i++) session.doc.redo(); } }, '重做')));
    });
    done.slice().reverse().forEach((e) => {
      rows.push(h('li.k-' + e.kind, h('i', t(e.at)), h('span', e.label), h('button.ws-pb.bare', { type: 'button', title: '撤回到这一笔之前', onclick: () => session.doc.undoTo(e.id) }, '撤回')));
    });
    histBox.replaceChildren(h('h4', '改动史', h('small', '新的在上 · 撤回了的灰着，可重做')),
      h('ol.ws-scroll', rows.length ? rows : h('li', h('span', { style: { color: 'var(--ink-faint)' } }, '还没有改动'))));
  }

  // ---------- 检索、跳转 ----------
  function find() {
    if (!session.doc || finder) return;
    finder = openFinder({ host: el, doc: session.doc, navigate, onClose: () => { finder = null; } });
  }

  // go：{ chapter, key, sub, sel:[listPath, index], node }
  function navigate(go) {
    if (!session.doc) return;
    const ui = session.ui;
    if (go.chapter) ui.chapter = go.chapter;
    if (go.key) ui.key.set(ui.chapter, go.key);
    if (go.sub) ui.sub.set(go.key, go.sub);
    if (go.sel) { ui.sel.set(format(go.sel[0]), go.sel[1]); ui.filter.delete(format(go.sel[0])); }
    if (go.node) {
      ui.sel.set('adminHierarchy', go.node);
      const parts = go.node.split('.');
      for (let i = 4; i < parts.length; i += 2) ui.open.add('t:' + parts.slice(0, i).join('.'));
    }
    paintChrome();
    renderMain();
    const on = main.querySelector('.ws-row.on, .ws-tnode.on');
    if (on) on.scrollIntoView({ block: 'center' });
  }

  // ---------- 写回、试玩、导出 ----------
  async function writeBack() {
    if (!session.doc) return;
    if (!src.env.kernel()) { notice(NO_KERNEL); return; }
    const sc = session.doc.scenario;
    const official = await src.isOfficialId(sc.id);
    const how = session.project.gameId ? '覆盖上回写回的那一份（同一 id）。'
      : official ? '另起一份自撰剧本；官方卷原样不动。'
      : '按剧本 id「' + (sc.id || '（无）') + '」装入，同 id 的旧稿被替换。';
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
    juan({ title: '试玩', note: '以此稿开一局', width: '36rem',
      content: h('div.ws-form', h('p', '以这份稿子开一局试玩。试玩卷另起 id、名后标「试玩」，只在这一窗口里有，不落盘，也不改卷宗。'),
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
    juan({ title: '导出', note: '剧本文件', width: '32rem',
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
    return { text, label: pathLabel(sc, segs), path: format(segs) };
  }
  function toggleDock() { if (!dock) return; el.classList.toggle('no-dock'); }
  function openDock() { el.classList.remove('no-dock'); }
  // 舆图：头一回进有州县的地图一目才载引擎与画幅；此后同一幅画在章页间挪来挪去，镜头与选区不丢
  const atlasPort = {
    mount(slot, key, ctx) {
      if (atlas) { atlas.mount(slot, key, ctx); return; }
      slot.append(h('div.ws-busy', h('i'), '展开舆图……', h('i')));
      if (!atlasLoad) {
        atlasLoad = extensions.atlas(api).then((a) => { if (closed) a.dispose?.(); else atlas = a; },
          (err) => { atlasLoad = null; throw err; });
      }
      atlasLoad.then(() => { if (!closed && slot.isConnected) renderMain(); },
        (err) => { console.warn('[workshop] 舆图没展开', err); if (slot.isConnected) put(slot, h('div.ws-empty', h('b', '舆图没展开'), h('small', msg(err)))); });
    },
    light: (e) => atlas?.light(e),
    where: () => (atlas ? atlas.where() : null)
  };

  // ---------- 键盘 ----------
  function onKey(e) {
    if (closed || document.querySelector('.q-juan-veil')) return;
    if (e.key === 'Escape' && histBox) { histBox.remove(); histBox = null; return; }
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || e.altKey) return;
    const k = e.key.toLowerCase();
    const t = e.target;
    const native = t && t.closest && t.closest('.ws-raw, .ws-native-undo');
    if (k === 's') { e.preventDefault(); e.stopPropagation(); save(); }
    else if (k === 'k') { e.preventDefault(); e.stopPropagation(); find(); }
    else if (k === 'z' && !native && session.doc) { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) redo(); else undo(); }
    else if (k === 'y' && !native && session.doc) { e.preventDefault(); e.stopPropagation(); redo(); }
  }
  window.addEventListener('keydown', onKey, true);

  // ---------- 掩卷 ----------
  async function close({ quiet = false, why } = {}) {
    if (closed) return;
    await autosave();
    closed = true;
    clearInterval(autosaveTimer);
    window.removeEventListener('keydown', onKey, true);
    for (const off of docOffs) off();
    docOffs = [];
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
  }

  // refreshFocus：主案里的视图自己换了选区（不经重绘，如舆图）时，叫国师席重读「眼下」
  const api = { el, session, notice, confirm, navigate, renderMain, paintChrome, close, save, focus, toggleDock, openDock, refreshFocus: () => dock?.refreshFocus?.(), get doc() { return session.doc; } };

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
    if (!session.doc) await loadResume();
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
