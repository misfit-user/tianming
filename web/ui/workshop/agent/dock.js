// 国师席：工坊右侧常驻的一栏。说要怎么改，国师在草稿上动手；干活的每一步成签，改动成折子，
// 逐条取舍后整笔落进工作本（一笔「国师」事务，Ctrl+Z 可撤回），并记进改动账。
// 还没说话时，席心一方印、一句问候、一簇起手的事：随所在的章换的两三样在前（照稿子说话：缺的劝补、齐全的劝核），
// 再是常备的体检、补缺、添人、立绘、审阅、讲解。
// 书写笺：上一行「眼下在哪」（小旗管带不带，可固定）；框里一条栏全用小图：＋（问、讲解、审阅、体检，附上资料）、
// 权限档（盾上一点色：问策青、共审金、放行朱。是国师能动到哪一步，不是三页；笺上 Shift+Tab 轮换）、附件、史实/虚构、模型、呈。
// 框下一行：说到哪了、待审几处；右边三枚小图——生成快慢、缓存命中、上下文一圈，点开都是「会话上下文」：
// 每回交给国师的是哪几样（系统提示、工具说明、对话），连同约定、记忆、技能，都在这一张里看、改、删。
// 运行中可停、可插话；对话接着上一轮说；请教、进谏、计划、未完成、出错各有去处。
// 只经 adapter/workshop-agent.js 碰国师核心；稿子只经工作本改。
import { h, replaceChildren as put } from '../../core/dom.js';
import { sealButton } from '../../kit/index.js';
import * as agent from '../../adapter/workshop-agent.js';
import { env } from '../../adapter/workshop.js';
import { diff, relocate } from '../model/align.js';
import { groupDiffs, countByType, doubtOf, preview, textDiff, clipped, CLIP_BEFORE, CLIP_AFTER } from '../model/folio.js';
import { verdictOf, planCommit, ledgerEntry, planRevert, mergeEffects, effectRows, landEffects, MEMORY_KIND } from './commit.js';
import { chapterOf, pathLabel } from '../model/catalog.js';
import { chapterAsks } from '../model/asks.js';
import { READ_ONLY, runFlags, answerOf, explanationOf } from './kinds.js';
import { PERMS, permOf, nextPerm, worldKindOf, admit, withAttachments, composeOpts, ctxMeter } from './compose.js';
import { format } from '../model/path.js';
import { stepLabel, WRITES, TOOL_CN, prose, readable, idNames } from './steps.js';
import { icon } from './icons.js';

const MODE_KEY = 'tm_ws_agent_mode';
const DESTRUCTIVE_KEY = 'tm_ws_agent_destructive';
// 笺上的提示：Enter 呈上、Shift+Enter 换行（写在呈钮的悬停里）
const PH = {
  plan: '问策：说要做什么，国师先拟计划给你批',
  review: '跟国师说要改什么，比如：给主角一方补两位文臣，要有籍贯和派系',
  auto: '放行：说要怎么改，做完没带来新问题就直接落笔',
  run: '插一句：国师做完手头这一步就看'
};
const CONTINUE = '继续完成上面尚未完成的改动，全部完成后再调用 finish，不要重复已做的。';
const EXECUTE = '按上面的计划执行这些改动；改完用 validateDraft 自查后调用 finish。';
const STOP_CN = { answered: '答了', explained: '讲完了', finish: '完成', maxIterations: '轮数用完', tokenBudget: '上下文超限', outputLimit: '单次输出超限', finishBlocked: '校验未过', noToolCalls: '国师没再动手', aborted: '停下了', planned: '已出计划', needsClarification: '要请教', needsConfirmation: '要你定夺', noProgress: '没有进展', taskBudget: '预算用完' };
// 收尾被拦：按内核给的缘由说人话（原话留在悬停里）
const FINISH_BLOCKED = { 'quality-gate-worse': '改动带来了新问题', 'unresolved-writes': '还有写入没成', 'todos-pending': '任务清单还没做完', 'steer-pending': '先看你插的话', 'invalid-completion-status': '收尾的写法不对' };
const uniq = (arr) => [...new Set(arr)];
const STEPS_SHOWN = 8;

let cssReady = null;
function ensureCss() {
  if (!cssReady) {
    cssReady = new Promise((resolve) => {
      const href = new URL('./dock.css', import.meta.url).href;
      if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href)) { resolve(); return; }
      const link = h('link', { rel: 'stylesheet', href });
      link.onload = () => resolve();
      link.onerror = () => { console.warn('[workshop] 国师席样式表没载入'); resolve(); };
      document.head.append(link);
    });
  }
  return cssReady;
}

const loadMode = () => { try { const m = localStorage.getItem(MODE_KEY); return PERMS.some((x) => x.id === m) ? m : 'review'; } catch (_err) { return 'review'; } };
const loadDestructive = () => { try { return localStorage.getItem(DESTRUCTIVE_KEY) !== '0'; } catch (_err) { return true; } };
const hm = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
const msg = (err) => String((err && err.message) || err || '未知错误');
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const kTok = (n) => (n >= 1000 ? Math.round(n / 1000) + 'k' : String(n || 0));
const sizeOf = (n) => (n >= 10000 ? Math.round(n / 1000) / 10 + ' 万字' : n + ' 字');
// 上下文一圈：随用量走（别的小图在 icons.js）
const SVG = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs, ...kids) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}
const RING = 2 * Math.PI * 6.5;
const ringIcon = () => svgEl('svg', { viewBox: '0 0 18 18', 'aria-hidden': 'true' },
  svgEl('circle', { class: 'bg', cx: '9', cy: '9', r: '6.5' }),
  svgEl('circle', { class: 'fg', cx: '9', cy: '9', r: '6.5', 'stroke-dasharray': RING.toFixed(2), 'stroke-dashoffset': RING.toFixed(2) }));

// 席上的状态挂在工坊 session 上：掩卷再开，对话、没落笔的折子都还在（换了一卷就重来）
function stateOf(session) {
  if (!session.agent) session.agent = { mode: loadMode(), doc: null, log: null, conversation: null, draft: null, base: null, baseIssues: null, lease: null, diffs: null, rejected: new Set(), folio: null, pendingPlan: null, recovery: null, request: '', autoCont: 0, notes: [], run: null, offDoc: null,
    destructive: loadDestructive(), att: { files: [], images: [] }, carry: [], told: new Set(), ctx: null, ctxParts: null, usage: null, speed: null, fx: [], fxOff: new Set(), dock: null };
  return session.agent;
}

export async function createDock(shellApi) {
  await ensureCss();
  const st = stateOf(shellApi.session);
  // 掩卷再开、试玩回来：席还是那一席。记事里的钮（折子的落笔、请教的快答……）认的是它，
  // 另起一席的话，它们就把话写进扔下的旧笺、提示落在旧席上；这里只换上新开的工作台
  if (st.dock) { st.dock.revive(shellApi); return st.dock; }
  let api = shellApi;
  let disposed = false;

  // ---------- 骨架 ----------
  const docName = h('small');
  const tool = (label, ic, title, run) => h('button', { type: 'button', title, onclick: run }, icon(ic), h('span', label));
  const head = h('header.ag-head',
    h('div.ag-ti', h('b', '国师'), docName),
    h('div.ag-tools',
      tool('改动账', 'list', '改动账：国师落过的每一笔，可撤回', () => openLedger()),
      tool('新话', 'chat', '另起话头：前面的对话与附过的资料不再带上', () => newThread()),
      tool('收', 'fold', '收起国师席', () => api.toggleDock?.())));
  const logBox = h('div.ag-logbox');
  // 书写笺：眼下在哪；框里是附件、笺、一条栏；框下一行状态与三枚计量
  const focusChip = h('div.ag-focus', { hidden: true });
  const attRow = h('div.ag-att', { hidden: true });
  const input = h('textarea.ag-in.ws-native-undo', { rows: 2, spellcheck: 'false', placeholder: PH.review,
    onkeydown: (e) => {
      if (e.key === 'Tab' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); cyclePerm(); return; }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    },
    // 粘贴截图：只有图、没有字时才收作附件（连字带图的照常粘字）
    onpaste: (e) => {
      const cd = e.clipboardData;
      const pics = [...((cd && cd.files) || [])].filter((f) => /^image\//.test(f.type));
      if (pics.length && !String(cd.getData('text/plain') || '').trim()) { e.preventDefault(); ingest(pics); }
    } });
  const plusBtn = h('button.ag-ib.ag-plus', { type: 'button', 'aria-label': '更多', title: '更多：问、讲解、审阅、体检，附上资料', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => togglePop('plus', plusBtn) }, icon('plus'));
  const permBtn = h('button.ag-ib.ag-perm', { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => togglePop('perm', permBtn) });
  const fileIn = h('input', { type: 'file', multiple: true, hidden: true, accept: 'image/*,.txt,.md,.markdown,.json,.jsonl,.ndjson,.csv,.tsv,.yml,.yaml,.xml,.html,.htm,.log,.ini',
    onchange: () => { ingest(fileIn.files); fileIn.value = ''; } });
  const attBtn = h('button.ag-ib', { type: 'button', 'aria-label': '附上资料', title: '附上资料：史料、设定（文本）或截图、地图（图片），国师可以查阅、看图；也能直接拖进来、粘贴截图', onclick: () => fileIn.click() }, icon('clip'));
  const worldBtns = [['historical', '史实', 'doc', '史实剧本：国师照史料考据，人物、年代要合史实'], ['fictional', '虚构', 'spark', '虚构、架空：不拿正史卡人物与年代，校验也不要史实人物的五常']]
    .map(([v, label, ic, tip]) => h('button', { type: 'button', role: 'radio', 'aria-label': label, title: tip, dataset: { v }, onclick: () => setWorldKind(v) }, icon(ic)));
  const worldSeg = h('div.ag-seg', { role: 'radiogroup', 'aria-label': '世界类型' }, worldBtns);
  const modelTag = h('button.ag-ib.ag-model', { type: 'button', hidden: true, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => togglePop('model', modelTag) }, icon('chip'), h('i.ag-mdot'));
  const goBtn = h('button.ag-go', { type: 'button', 'aria-label': '呈给国师', title: '呈给国师（Enter；Shift+Enter 换行）', onclick: () => (st.run ? stop() : submit()) }, icon('up'));
  const bar = h('div.ag-cbar', plusBtn, permBtn, attBtn, worldSeg, h('span.ag-sp'), modelTag, goBtn);
  const pop = h('div.ag-pop', { hidden: true, tabindex: '-1' });
  const box = h('div.ag-box', pop, attRow, input, bar);
  const status = h('span.ag-status', { 'aria-live': 'polite' });
  const pendBtn = h('button.ag-pendbtn', { type: 'button', hidden: true, title: '翻到等你取舍的折子', onclick: () => { if (st.folio && st.folio.box) reveal(st.folio.box); } });
  // 三枚计量：生成快慢、缓存命中、上下文一圈；点哪一枚都开「会话上下文」
  const metric = (cls, ic, label) => { const b = h('button.ag-mt' + cls, { type: 'button', hidden: true, 'aria-label': label, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => openCtx(b) }, ic); return b; };
  const speedBtn = metric('', icon('gauge'), '生成快慢');
  const cacheBtn = metric('', icon('db'), '缓存命中');
  const meter = metric('.ag-ring', ringIcon(), '会话上下文');
  const srow = h('div.ag-srow', status, pendBtn, h('div.ag-mts', speedBtn, cacheBtn, meter));
  const compose = h('div.ag-compose', focusChip, box, srow, fileIn);
  const el = h('section.ag', { 'aria-label': '国师席' }, head, logBox, compose);

  // 资料也能直接拖到席上
  el.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); el.classList.add('drag'); } });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('drag'); });
  el.addEventListener('drop', (e) => {
    el.classList.remove('drag');
    if (!(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length)) return;
    e.preventDefault();
    ingest(e.dataTransfer.files);
  });

  function setStatus(text, tone = '') {
    status.className = 'ag-status' + (tone ? ' ' + tone : '');
    status.title = text || '';
    put(status, text ? [tone === 'busy' ? h('i.ag-ink') : null, text] : []);
  }
  function setRunning(on) {
    put(goBtn, icon(on ? 'stop' : 'up'));
    goBtn.classList.toggle('stop', !!on);
    goBtn.setAttribute('aria-label', on ? '停' : '呈给国师');
    goBtn.title = on ? '让国师停下（没落笔的改动不会落下）' : '呈给国师（Enter；Shift+Enter 换行）';
    for (const b of worldBtns) b.disabled = !!on;
    if (on && popKind === 'plus') closePop();
    paintPerm();
    paintChips();
  }
  // 栏右：接的是哪个模型（没接时小图朱色、一点闪着；点开就地接上，接了的可换、可试连）
  function paintModel() {
    if (!agent.loaded()) { modelTag.hidden = true; return; }
    const s = agent.apiState();
    let host = '';
    try { host = s.url ? new URL(s.url).host : ''; } catch (_err) { host = ''; }
    modelTag.hidden = false;
    modelTag.classList.toggle('warn', !s.ready);
    modelTag.setAttribute('aria-label', s.ready ? '对话模型：' + (s.model || '已接') : '未接模型');
    modelTag.title = s.ready ? '对话模型：' + (s.model || '没写模型名') + (host ? ' · ' + host : '') + '（点开可换、可试连）' : '国师要连一个对话模型才能动手：点此接上';
  }
  // 席上换了一卷、重开了席：各处照现状重画
  function paintAll() {
    docName.textContent = st.doc ? clip(st.doc.scenario.name || '', 24) : '';
    paintPerm();
    paintWorld();
    paintAtt();
    paintMeter();
    paintPend();
    paintModel();
  }

  // ---------- 权限档：国师能动到哪一步 ----------
  function paintPerm() {
    const p = permOf(st.mode);
    put(permBtn, icon('shield'), h('i.ag-dot.' + p.id));
    permBtn.setAttribute('aria-label', '权限档：' + p.label);
    permBtn.title = '国师能动到哪一步：「' + p.label + '」' + p.tip + '（点开可换；笺上按 Shift+Tab 轮换）';
    input.placeholder = st.run ? PH.run : PH[p.id];
  }
  function setMode(m) {
    st.mode = permOf(m).id;
    try { localStorage.setItem(MODE_KEY, st.mode); } catch (_err) { /* 记不下就只这一回 */ }
    paintPerm();
    if (popKind === 'perm') put(pop, permPane());
  }
  function cyclePerm() {
    setMode(nextPerm(st.mode));
    const p = permOf(st.mode);
    setStatus('换到「' + p.label + '」：' + p.tip);
  }
  function setDestructive(on) {
    st.destructive = !!on;
    try { localStorage.setItem(DESTRUCTIVE_KEY, on ? '1' : '0'); } catch (_err) { /* 记不下就只这一回 */ }
  }
  function permPane() {
    const rows = PERMS.map((p) => h('button.ag-prow' + (p.id === st.mode ? '.on' : ''), { type: 'button', role: 'menuitemradio', 'aria-checked': String(p.id === st.mode),
      onclick: () => { setMode(p.id); closePop(); input.focus(); } }, h('i.ag-dot.' + p.id), h('b', p.label), h('small', p.tip)));
    const chk = h('input', { type: 'checkbox', checked: st.destructive, onchange: () => setDestructive(chk.checked) });
    return [h('header', h('b', '国师能动到哪一步'), h('small', 'Shift+Tab 轮换')), rows,
      h('label.ag-pchk', chk, h('span', '允许删掉条目、改名并连带改引用这类伤筋动骨的写入')),
      h('p.ag-pnote', '档位和开关都会记住。关了开关，国师要删条目、改名时会被拦下，只能另想办法或先问你。')];
  }

  // ---------- 世界类型：史实 / 虚构（写在剧本上，国师与校验都照它） ----------
  function paintWorld() {
    const wk = st.doc ? worldKindOf(st.doc.scenario) : 'historical';
    for (const b of worldBtns) { const on = b.dataset.v === wk; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
    worldSeg.hidden = !st.doc;
  }
  function setWorldKind(v) {
    if (!st.doc || st.run || worldKindOf(st.doc.scenario) === v) return;
    st.doc.set(['worldKind'], v, '世界类型：' + (v === 'fictional' ? '虚构' : '史实'));
    // 没落笔的草稿是开工时的副本：一并改上，免得这一处算成国师的改动
    for (const d of [st.base, st.draft]) if (d) d.worldKind = v;
    st.baseIssues = null;
    paintWorld();
    setStatus(v === 'fictional' ? '这一卷按虚构写：国师不拿正史卡人物与年代（Ctrl+Z 可撤回）' : '这一卷按史实写：国师照史料考据（Ctrl+Z 可撤回）');
  }

  // ---------- 附件 ----------
  // 笺上待发的（st.att）随下一句交出去；文本资料交出去后随这段对话附着（st.carry），图片只随那一句
  function ingest(list) {
    const files = [...(list || [])];
    if (!files.length) return;
    if (!st.doc) { setStatus('开卷之后才能附资料', 'warn'); return; }
    let added = 0, refused = '';
    for (const f of files) {
      const a = admit(st.att, st.carry, f);
      if (!a.ok) { refused = a.why; continue; }
      const item = { name: String(f.name || '附件'), loading: true };
      const att = st.att;
      (a.kind === 'image' ? att.images : att.files).push(item);
      added++;
      const rd = new FileReader();
      rd.onload = () => { if (a.kind === 'image') item.url = String(rd.result || ''); else item.text = String(rd.result || ''); };
      rd.onerror = () => setStatus('「' + item.name + '」没读出来', 'warn');
      rd.onloadend = () => {
        item.loading = false;
        if (item.url == null && item.text == null) { att.files = att.files.filter((x) => x !== item); att.images = att.images.filter((x) => x !== item); }
        paintAtt();
      };
      if (a.kind === 'image') rd.readAsDataURL(f); else rd.readAsText(f);
    }
    if (refused) setStatus(refused, 'warn');
    else if (added) setStatus('附上了：说一句要国师拿它做什么，再按 ↑ 呈上');
    paintAtt();
  }
  function paintAtt() {
    const x = (title, drop) => h('button', { type: 'button', title, onclick: () => { drop(); paintAtt(); } }, '×');
    const chips = [];
    for (const f of st.carry) {
      chips.push(h('span.ag-chip.carried', { title: '「' + f.name + '」随这段对话附着，国师随时可查（另起话头就卸下）' }, h('span', f.name), h('small', sizeOf(f.text.length)),
        x('卸下：国师之后读不到它', () => { st.carry = st.carry.filter((c) => c !== f); st.told.delete(f.name); })));
    }
    for (const f of st.att.files) {
      chips.push(h('span.ag-chip', { title: '「' + f.name + '」随下一句交给国师' }, h('span', f.name), h('small', f.loading ? '读取中' : sizeOf((f.text || '').length)),
        x('不附了', () => { st.att.files = st.att.files.filter((c) => c !== f); })));
    }
    for (const im of st.att.images) {
      chips.push(h('span.ag-chip.img', { title: '「' + im.name + '」随下一句交给国师看' }, im.url ? h('img', { src: im.url, alt: im.name }) : h('small', '读取中'),
        x('不附了', () => { st.att.images = st.att.images.filter((c) => c !== im); })));
    }
    put(attRow, chips);
    attRow.hidden = !chips.length;
  }
  const attLoading = () => st.att.files.some((f) => f.loading) || st.att.images.some((i) => i.loading);
  // 交出笺上待发的附件：文本并进这段对话的附件（同名的换新），图片只随这一句
  function takeAtt() {
    const files = st.att.files.filter((f) => typeof f.text === 'string').map((f) => ({ name: f.name, text: f.text }));
    const images = st.att.images.filter((i) => i.url).map((i) => ({ name: i.name, url: i.url }));
    st.carry = st.carry.filter((c) => !files.some((f) => f.name === c.name)).concat(files);
    for (const f of files) st.told.delete(f.name);
    st.att = { files: [], images: [] };
    paintAtt();
    return { files, images };
  }

  // ---------- 栏下：待审几处；三枚计量（生成快慢、缓存命中、上下文一圈） ----------
  function paintPend() {
    const n = st.diffs ? st.diffs.length : 0;
    const m = st.fx.length;
    const show = !!(st.folio && st.draft && (n || m));
    pendBtn.hidden = !show;
    if (!show) return;
    const fxOn = st.fx.filter((f) => !st.fxOff.has(f.id)).length;
    pendBtn.textContent = n ? '待审 ' + (n - st.rejected.size) + ' 处' + (fxOn ? ' · 记 ' + fxOn + ' 条' : '') : '待记 ' + fxOn + ' 条';
  }
  function paintMeter() {
    const show = !!st.doc;
    for (const b of [speedBtn, cacheBtn, meter]) b.hidden = !show;
    if (!show) return;
    const m = st.ctx && ctxMeter(st.ctx.used, st.ctx.budget);
    const fg = meter.querySelector('circle.fg');
    if (fg) fg.setAttribute('stroke-dashoffset', (RING * (m && m.pct != null ? 1 - m.pct / 100 : 1)).toFixed(2));
    meter.classList.toggle('warn', !!m && m.pct != null && m.pct >= 70 && m.pct < 85);
    meter.classList.toggle('bad', !!m && m.pct != null && m.pct >= 85);
    meter.title = (m ? '会话上下文约 ' + m.text + (m.pct != null ? '（' + m.label + '）' : '') : '会话上下文：这段对话还没跑过') + '。点开看每回交给国师的是哪几样，约定、记忆、技能也在里头';
    const sp = st.speed, u = st.usage;
    speedBtn.classList.toggle('dim', !sp);
    speedBtn.title = '生成快慢：' + (sp ? '约 ' + sp.tps.toFixed(1) + ' token/秒（上一轮的请求均速，含等着回话的工夫）' : '还没跑过');
    const hit = u && u.cache != null;
    cacheBtn.classList.toggle('dim', !hit);
    cacheBtn.title = '缓存命中：' + (hit ? Math.round(u.cache * 100) + '%（服务商回报的）' : u && (u.input || u.output) ? '服务商没回报' : '还没跑过');
  }
  function addUsage(m) {
    if (!m) return;
    const u = st.usage || (st.usage = { input: 0, output: 0, cache: null });
    u.input += Number(m.inputTokens) || 0;
    u.output += Number(m.outputTokens) || 0;
    if (typeof m.cacheHitRate === 'number') u.cache = m.cacheHitRate;
    // 生成快慢：这一轮回来的量 ÷ 这一轮各次请求的总耗时（含等着回话的工夫，不是模型纯生成的速度）
    const out = Number(m.outputTokens) || 0, ms = Number(m.requestElapsedMs) || 0;
    if (out > 0 && ms > 0) st.speed = { tps: out * 1000 / ms };
  }

  // ---------- 浮出的小页：权限档、＋、模型、会话上下文（一次只开一张，开在笺的上面） ----------
  let popKind = '', popOwner = null;   // 哪一枚钮开的：亮着它，收了回到它
  const POP_OWNER = { plus: plusBtn, perm: permBtn, model: modelTag, ctx: meter };
  const popBtns = () => [plusBtn, permBtn, modelTag, speedBtn, cacheBtn, meter];
  const onDocDown = (e) => { if (!pop.contains(e.target) && !bar.contains(e.target) && !srow.contains(e.target)) closePop(); };
  function closePop(refocus) {
    if (!popKind) return;
    const owner = popOwner;
    popKind = '';
    popOwner = null;
    pop.hidden = true;
    put(pop);
    for (const b of popBtns()) { b.classList.remove('on'); b.setAttribute('aria-expanded', 'false'); }
    document.removeEventListener('pointerdown', onDocDown, true);
    if (refocus) (owner && !owner.hidden ? owner : input).focus();
  }
  function togglePop(kind, owner) { if (popKind === kind) closePop(true); else openPop(kind, owner); }
  function openPop(kind, owner) {
    const content = kind === 'perm' ? permPane() : kind === 'plus' ? plusPane() : kind === 'model' ? modelPane() : kind === 'ctx' ? ctxPane() : null;
    if (!content) return;
    if (!popKind) document.addEventListener('pointerdown', onDocDown, true);
    if (owner) popOwner = owner;
    else if (popKind !== kind || !popOwner) popOwner = POP_OWNER[kind] || null;   // 同一张重画（删了一条）时仍亮原来那一枚
    popKind = kind;
    for (const b of popBtns()) { const on = b === popOwner; b.classList.toggle('on', on); b.setAttribute('aria-expanded', String(on)); }
    pop.dataset.kind = kind;
    put(pop, content);
    pop.hidden = false;
    if (kind === 'perm' || kind === 'plus') (pop.querySelector('.ag-prow.on') || pop.querySelector('.ag-prow:not([disabled])'))?.focus();
    else if (kind === 'ctx' && !pop.contains(document.activeElement)) pop.focus();
  }
  // 会话上下文要读国师核心里的约定、记忆、技能：还没就座就先请它就座
  async function openCtx(owner) {
    if (popKind === 'ctx') { closePop(true); return; }
    if (!agent.loaded()) {
      try { await agent.ensure(); } catch (err) { setStatus('国师没就座：' + msg(err), 'warn'); return; }
    }
    if (!disposed && st.doc) openPop('ctx', owner);
  }
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...pop.querySelectorAll('.ag-prow:not([disabled])')];
    if (!rows.length) return;
    e.preventDefault();
    const i = rows.indexOf(document.activeElement), n = rows.length;
    rows[i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n].focus();
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && popKind) { e.preventDefault(); e.stopPropagation(); closePop(true); } });
  // ＋：只读的几样（笺上的字作问题或侧重）、附上资料
  function plusPane() {
    const idle = !st.run && !!st.doc;
    const row = (label, hint, run, can = idle) => h('button.ag-prow', { type: 'button', role: 'menuitem', disabled: !can, onclick: () => { closePop(); run(); } }, h('b', label), h('small', hint));
    return [h('header', h('b', '只读，不动稿子'), h('small', '笺上的字作问题或侧重')),
      row('问', '把笺上的话当问题问国师，查清了作答', () => runAsk()),
      row('讲解', '请国师把这一卷讲一遍：处境、矛盾、人物、上手', () => runExplain()),
      row('审阅', '只读巡查，出一份审阅报告', () => runReview()),
      row('体检', '不连模型：看这一卷能不能开局', () => runPreflight()),
      h('header', h('b', '资料')),
      row('附上资料', '史料、设定（文本）或截图、地图（图片）；也能拖进来、粘贴截图', () => fileIn.click(), !!st.doc)];
  }
  // 会话上下文：每回交给国师的是哪几样、多大；约定（每回都带上）、记忆（挑相关的带上）、技能（只带名目，用到才展开）
  // 也在这一张里看、改、删——它们存在本机，各卷通用
  function ctxPane() {
    const out = [h('header', h('b', '会话上下文'), h('small', '每回交给国师的，都在这里'))];
    const m = st.ctx && ctxMeter(st.ctx.used, st.ctx.budget);
    const p = st.ctxParts;
    if (m) {
      // 总数随服务商回报的用量走；三样各占多少是照字数估的，只看比例
      const parts = p ? [['系统提示', p.system, 'sys'], ['工具说明', p.tools, 'tool'], ['对话', p.conversation, 'conv']].filter((x) => x[1] > 0) : [];
      const sum = parts.reduce((a, x) => a + x[1], 0) || 1;
      const pct = (n) => { const v = n * 100 / sum; return v < 1 ? '<1%' : Math.round(v) + '%'; };
      out.push(h('section.ag-cx',
        h('div.ag-cxsum', h('b', '约 ' + m.text + ' token'), m.pct != null ? h('small', '占上下文 ' + m.label) : null),
        parts.length ? h('div.ag-cxbar', { role: 'img', 'aria-label': parts.map((x) => x[0] + pct(x[1])).join('、') },
          parts.map((x) => h('i.' + x[2], { style: { width: (x[1] * 100 / sum).toFixed(2) + '%' }, title: x[0] + '：估约 ' + kTok(x[1]) + ' token' }))) : null,
        parts.length ? h('ul.ag-cxkey', parts.map((x) => h('li', { title: '估约 ' + kTok(x[1]) + ' token' }, h('i.' + x[2]), x[0], h('small', pct(x[1]))))) : null,
        h('p.ag-pnote', (p && p.contextSource === 'api' ? '总数照服务商回报的用量，三样各占多少是估的。' : '都是估算的。') + '系统提示里含约定、挑中的记忆与技能名目；快满时国师会把前情压成摘要，想轻装上阵就另起话头。')));
    } else {
      out.push(h('p.ag-pnote', '这段对话还没跑过：跑过一轮，这里就是实际交出去的量，分系统提示、工具说明、对话三样。'));
    }
    const u = st.usage, sp = st.speed;
    const tally = [];
    if (u && (u.input || u.output)) tally.push('这段对话累计送去约 ' + kTok(u.input) + '、回来约 ' + kTok(u.output) + ' token');
    if (u && u.cache != null) tally.push('缓存命中 ' + Math.round(u.cache * 100) + '%');
    if (sp) tally.push('生成约 ' + sp.tps.toFixed(1) + ' token/秒');
    if (tally.length) out.push(h('p.ag-pnote', tally.join('；') + '。'));
    return out.concat(keptPane(), st.carry.length ? [h('section.ag-mem', h('h4', '附着的资料 · ' + st.carry.length + ' 份', h('small', '随这段对话附着，国师随时可查')),
      h('p.ag-pnote', st.carry.map((f) => f.name + '（' + sizeOf(f.text.length) + '）').join('、')))] : [],
      h('div.ag-acts', h('button.ws-pb', { type: 'button', disabled: !!st.run, title: '前面的对话与附过的资料不再带上', onclick: () => { closePop(); newThread(); } }, '另起话头')));
  }
  // 约定、记忆、技能：国师记着的三样（存在本机，各卷通用）
  function keptPane() {
    const conv = h('textarea.ag-convin', { rows: 4, spellcheck: false, 'aria-label': '约定', placeholder: '一行一条，比如：人名照正史写法；人物小传一百五十字上下', value: agent.conventions() });
    const convNote = h('small.ag-dim', '改了就存，下回动手照着做');
    let timer = 0;
    const saveNow = () => { clearTimeout(timer); timer = 0; convNote.textContent = agent.saveConventions(conv.value) ? '存好了，下回动手照着做' : '没存上（本机存储满了？）'; };
    conv.addEventListener('input', () => { clearTimeout(timer); convNote.textContent = '……'; timer = setTimeout(saveNow, 500); });
    conv.addEventListener('blur', () => { if (timer) saveNow(); });
    // 删：点两下才删（存在本机，删了 Ctrl+Z 撤不回）
    const del = (what, run) => {
      let armed = false;
      const b = h('button.ag-link', { type: 'button', onclick: () => {
        if (!armed) { armed = true; b.textContent = '再点一下删掉'; b.classList.add('warn'); return; }
        let r;
        try { r = run(); } catch (err) { r = { ok: false, error: msg(err) }; }
        if (r && r.ok !== false) { openPop('ctx'); setStatus('删掉了' + what); return; }
        b.textContent = '没删成：' + ((r && r.error) || '不明');
        b.disabled = true;
      } }, '删');
      return b;
    };
    const item = (name, tag, note, body, delBtn) => h('li.ag-mrow', h('div', h('b', name), tag ? h('em', tag) : null, h('span.ag-sp'), delBtn),
      note ? h('small', note) : null, body ? h('details', h('summary', '正文'), h('p', body)) : null);
    const SRC = { builtin: '内置', pack: '能力包', mine: '存下的' };
    const mems = agent.memoryList();
    const skills = agent.skillList();
    const lines = agent.conventions().split('\n').filter((l) => l.trim()).length;
    return [
      h('section.ag-mem', h('h4', '约定' + (lines ? ' · ' + lines + ' 行' : ''), h('small', '每回都带上')), conv, convNote),
      h('section.ag-mem', h('h4', '记忆 · ' + mems.length + ' 条', h('small', mems.length > 3 ? '每回挑最相关的，至多五条' : '每回都带上')),
        mems.length ? h('ul', mems.map((m) => item(m.name, MEMORY_KIND[m.type] || MEMORY_KIND.project, m.description, m.body, del('记忆「' + m.name + '」', () => agent.removeMemory(m.name)))))
          : h('p.ag-pnote', '还没有。国师碰到从稿子里推不出的背景（你的偏好、反馈、未尽之事）会想记下，随折子给你过目。')),
      h('section.ag-mem', h('h4', '技能 · ' + skills.length + ' 项', h('small', '只带名目，用到才展开全文')),
        h('ul', skills.map((x) => item(x.name, SRC[x.source] + (x.pack ? ' · ' + x.pack : ''), x.whenToUse || x.description, x.body,
          x.source === 'mine' ? del('技能「' + x.name + '」', () => agent.removeSkill(x.name)) : null))))];
  }
  // 模型：游戏页去典章设；开发页就地填。接了的可「试一下」（真发一次工具调用，看国师能不能用）
  function modelPane() {
    const cur = agent.apiState();
    const res = h('p.ag-pnote', { hidden: true });
    const test = h('button.ws-pb', { type: 'button', title: '发一次最小的调用：看能不能连上、模型能不能用工具', onclick: async () => {
      test.disabled = true;
      res.hidden = false;
      res.className = 'ag-pnote';
      put(res, h('i.ag-ink'), '试连中……');
      let r;
      try { r = await agent.testConnection(); } catch (err) { r = { ok: false, detail: msg(err) }; }
      if (!res.isConnected) return;
      test.disabled = false;
      res.className = 'ag-pnote ' + (r.ok ? 'ok' : 'bad');
      put(res, (r.ok ? '连上了：' : '没连上：') + (r.detail || ''));
    } }, '试一下');
    const out = [h('header', h('b', cur.ready ? '对话模型' : '还没接模型'), cur.ready ? h('small', clip(cur.model || '没写模型名', 30)) : null)];
    if (env.kernel()) {
      out.push(h('p.ag-pnote', '国师用游戏的主 API：在启幕「典章」里设好，国师就用同一个。'),
        h('div.ag-acts', h('button.ws-pb.solid', { type: 'button', onclick: () => { closePop(); import('../../screens/settings.js').then((m) => m.openSettings({ tab: 'ai' })).catch((err) => setStatus('典章打不开：' + msg(err), 'warn')); } }, '去典章设置'),
          cur.ready ? test : null), res);
      return out;
    }
    const url = h('input.ws-in', { placeholder: '地址，如 https://api.example.com/v1', spellcheck: 'false' });
    const key = h('input.ws-in', { placeholder: cur.ready ? 'Key（不改就留空）' : 'Key', type: 'password', spellcheck: 'false' });
    const model = h('input.ws-in', { placeholder: '模型名', spellcheck: 'false' });
    url.value = cur.url; model.value = cur.model;
    out.push(h('p.ag-pnote', '开发页没有游戏内核：填一个 OpenAI 兼容（或 Anthropic、Gemini）的接口，存在本机。'),
      h('div.ag-form', url, key, model),
      h('div.ag-acts', h('button.ws-pb.solid', { type: 'button', onclick: () => {
        const s = agent.saveDevApi({ url: url.value, key: key.value, model: model.value });
        paintModel();
        if (!s.ready) { setStatus('地址和 Key 都要填', 'warn'); return; }
        closePop();
        setStatus('接上了：' + (s.model || '模型') + (input.value.trim() ? '。再按 ↑ 呈上' : ''));
        input.focus();
      } }, '接上'), cur.ready ? test : null), res);
    return out;
  }
  // ---------- 卷与对话流 ----------
  function attachLog() {
    if (!st.log) st.log = h('div.ag-log');
    put(logBox, st.log);
    // 席心照现状重画：问候随时辰，起手的事随稿子
    st.log.querySelector(':scope > .ag-empty')?.remove();
    if (!st.log.childElementCount) welcome();
    st.log.scrollTop = st.log.scrollHeight;
  }
  function setDoc(doc) {
    if (doc === st.doc && st.log) { attachLog(); paintAll(); paintFocus(); return; }
    if (st.run) stop(true);
    st.offDoc?.();
    Object.assign(st, { doc, log: null, conversation: null, draft: null, base: null, baseIssues: null, lease: null, diffs: null, folio: null, pendingPlan: null, recovery: null, request: '', autoCont: 0, notes: [], run: null, offDoc: null,
      att: { files: [], images: [] }, carry: [], told: new Set(), ctx: null, ctxParts: null, usage: null, speed: null, fx: [], fxOff: new Set() });
    st.rejected = new Set();
    if (doc) {
      // 你撤销、重做国师的那几笔：下一句告诉国师（以当前稿为准，别当撤掉的还在）
      st.offDoc = doc.on('change', (c) => {
        if (c.entry && c.entry.kind === 'guoshi' && (c.kind === 'undo' || c.kind === 'redo')) st.notes.push((c.kind === 'undo' ? '撤销了「' : '又恢复了「') + c.entry.label + '」那一笔');
        paintFocus();
        paintWorld();
      });
    }
    attachLog();
    paintAll();
    paintFocus();
    setRunning(false);
    setStatus(doc ? '' : '开卷之后，国师才能动手。');
  }
  const follow = () => st.log && st.log.scrollHeight - st.log.scrollTop - st.log.clientHeight < 80;
  const toEnd = (force) => { if (st.log && (force || follow())) st.log.scrollTop = st.log.scrollHeight; };
  // 一轮收尾：把结果的开头翻到眼前（折子的落笔一栏贴在席底，不必往下找）
  const reveal = (node) => {
    if (!st.log || !node || !node.isConnected) return;
    const top = node.getBoundingClientRect().top - st.log.getBoundingClientRect().top + st.log.scrollTop - 10;
    st.log.scrollTop = Math.max(0, Math.min(top, st.log.scrollHeight));
  };

  // ---------- 席心：还没说话时一方印、一句问候、一簇起手的事 ----------
  const greeting = () => { const hr = new Date().getHours(); return hr < 5 ? '夜深了' : hr < 9 ? '早' : hr < 11 ? '上午好' : hr < 13 ? '午安' : hr < 18 ? '下午好' : '晚上好'; };
  let startsBox = null, startsKey = '';
  function welcome() {
    const sc = st.doc && st.doc.scenario;
    const seal = sealButton({ chars: ['師'], size: '2.75rem', rotate: -3, title: '国师' });
    seal.tabIndex = -1;
    seal.setAttribute('aria-hidden', 'true');
    startsBox = sc ? h('div.ag-starts') : null;
    startsKey = '';
    st.log.append(h('div.ag-empty', seal, h('h3', '国师在此'),
      h('p', sc ? greeting() + '。想查什么、改什么？' : '开卷之后，国师才能动手。'), startsBox));
    paintChips();
  }
  // 头一句话（或头一轮回话）上席，席心的问候就收起
  const clearEmpty = () => { const e = st.log && st.log.querySelector(':scope > .ag-empty'); if (e) { e.remove(); startsBox = null; } };
  function fill(text, append) {
    input.value = append && input.value ? input.value.replace(/\s+$/, '') + '\n' + text : text;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
  // ---------- 起手的事：随所在的章换的两三样在前，再是常备的几样 ----------
  // 要模型动手的先把话拟在笺上（看过、改过再呈）；体检、审阅、讲解直接做
  const STOCK = [
    { label: '体检', ic: 'pulse', tip: '不连模型：看这一卷能不能开局', run: () => runPreflight() },
    { label: '补齐缺失字段', ic: 'pen', text: '找出游戏运行时必需、这一卷却缺着的字段，逐一补齐，让它完整可玩；改完自查一遍。' },
    { label: '加 3 个人物', ic: 'people', text: '给主角所在的一方添 3 个人物：要有籍贯、官职、派系与小传，合乎这一卷的年代。' },
    { label: '生成人物立绘', ic: 'image', text: '照「人物立绘生成规范」给主角与两三名核心人物生成立绘：先读各自的人设再生成，已有立绘的不动；没接生图接口，就把相貌写丰满。' },
    { label: '审阅出报告', ic: 'search', tip: '只读巡查：平衡、史实、可玩性、缺口（笺上的字作侧重）', run: () => runReview() },
    { label: '讲解剧本', ic: 'book', tip: '请国师把这一卷讲一遍：处境、矛盾、人物、上手', run: () => runExplain() }
  ];
  // 章里给的与常备的意思相同时，常备的那枚不再出
  const SAME = { '讲讲这一卷': '讲解剧本', '看看还缺什么': '补齐缺失字段' };
  const askIcon = (a) => (a.kind === 'explain' ? 'book' : /^核/.test(a.label) ? 'scale' : /^(理|认清)/.test(a.label) ? 'target' : /^看看/.test(a.label) ? 'search' : 'pen');
  function paintChips() {
    if (!startsBox || !startsBox.isConnected || !st.doc) return;
    const chapter = (api.session && api.session.ui && api.session.ui.chapter) || '';
    const key = st.doc.revision + '|' + chapter + '|' + (st.run ? 1 : 0);
    if (key === startsKey) return;
    startsKey = key;
    const asks = chapterAsks(st.doc.scenario, chapter);
    const told = new Set(asks.map((a) => SAME[a.label] || a.label));
    const chip = (ic, label, tip, run) => h('button', { type: 'button', title: tip, disabled: !!st.run, onclick: run }, icon(ic), h('span', label));
    put(startsBox,
      asks.map((a) => chip(askIcon(a), a.label, a.tip || a.text, () => pickSugg(a))),
      STOCK.filter((x) => !told.has(x.label)).map((x) => chip(x.ic, x.label, x.tip || x.text, () => (x.run ? x.run() : pickStock(x)))));
  }
  function pickStock(x) {
    fill(x.text, false);
    setStatus('话拟在笺上了：看过、改过再按 ↑ 呈上');
  }
  function pickSugg(a) {
    if (a.kind === 'explain') { runExplain(); return; }
    if (a.pin && st.doc) { pinned = { path: format(a.pin), label: pathLabel(st.doc.scenario, a.pin) }; focusOff = false; }
    fill(a.text, false);
    paintFocus();
    setStatus('话拟在笺上了：看过、改过再按 ↑ 呈上');
  }
  function userSlip(text, o) {
    const files = (o && o.fresh) || [], pics = (o && o.images) || [];
    const att = files.length || pics.length
      ? h('div.ag-uatt', files.map((f) => h('span', { title: sizeOf(f.text.length) }, '附 · ' + f.name)), pics.map((p) => h('img', { src: p.url, alt: p.name, title: p.name })))
      : null;
    clearEmpty();
    st.log.append(h('div.ag-u', h('div', text, att)));
    toEnd(true);
  }

  // ---------- 焦点（眼下在看哪一处，随话带给国师） ----------
  let pinned = null;   // ask() 圈定的条目：{ path, label }
  let focusOff = false;
  function focusNow() {
    if (pinned) return { text: '用户圈定：' + pinned.label + '（' + pinned.path + '）', label: pinned.label };
    const f = api.focus ? api.focus() : null;
    return f && f.text ? f : null;
  }
  function paintFocus() {
    paintChips();
    const f = focusNow();
    if (!f || !st.doc) { put(focusChip); focusChip.hidden = true; return; }
    focusChip.hidden = false;
    focusChip.classList.toggle('off', focusOff);
    // 小旗：这一句带不带眼下所在；固定：翻到别处也带着这一处；松开：回到随主案走
    const flag = h('button.ag-flag', { type: 'button', 'aria-pressed': String(!focusOff), 'aria-label': '随话带上眼下所在',
      title: focusOff ? '这一句不带眼下所在：点一下再带上' : '随话带上眼下所在：点一下，这一句不带',
      onclick: () => { focusOff = !focusOff; if (focusOff) pinned = null; paintFocus(); } }, icon('flag'));
    const pin = focusOff ? null : pinned
      ? h('button', { type: 'button', title: '松开：随主案翻到哪就带哪', onclick: () => { pinned = null; paintFocus(); } }, '松开')
      : f.path ? h('button', { type: 'button', title: '固定：翻到别处也带着这一处', onclick: () => { pinned = { path: f.path, label: f.label }; paintFocus(); } }, '固定') : null;
    put(focusChip, flag, h('span', { title: f.label }, focusOff ? '这一句不带眼下所在' : (pinned ? '固定在 ' : '眼下在 ') + f.label), pin);
  }
  function editorContext() {
    if (focusOff) return '';
    const f = focusNow();
    return f ? f.text : '';
  }

  // ---------- 一轮国师的回话 ----------
  function newTurn(label) {
    const t = { label, steps: 0, hidden: 0 };
    t.thinkText = '';
    t.think = h('div.ag-think-t');
    t.thinkSum = h('summary', '思索');
    t.thinkBox = h('details.ag-think', { hidden: true }, t.thinkSum, t.think);
    t.more = h('button.ag-more', { type: 'button', hidden: true, onclick: () => { t.stepsBox.classList.toggle('all'); t.more.textContent = t.stepsBox.classList.contains('all') ? '收起前面的步子' : '前面还有 ' + t.hidden + ' 步'; } });
    t.pending = h('li.ag-pend', { hidden: true });   // 正在拟的那一步：总在末尾
    t.stepsBox = h('ol.ag-steps', t.pending);
    t.live = h('div.ag-live');
    t.res = h('div.ag-res');
    t.el = h('article.ag-t', h('header', h('b', '国师'), h('small', label), h('time', hm())), t.thinkBox, t.more, t.stepsBox, t.live, t.res);
    clearEmpty();
    st.log.append(t.el);
    toEnd(true);
    return t;
  }
  function addStep(t, step) {
    const r = step.result || {};
    let label;
    if (step.name === 'finish') label = r.ok === false ? '想收尾，被拦下：' + (FINISH_BLOCKED[r.errorCode] || (r.violations ? '草稿还有必修的问题' : '没过收尾检查')) : '收尾';
    else { try { label = stepLabel(step, st.draft || (st.doc && st.doc.scenario)); } catch (_err) { label = step.name; } }
    const write = WRITES.has(step.name);
    const failed = (write || step.name === 'finish') && r.ok === false;   // 只读的步子（校验、体检）报出问题不算失败
    const tip = r.ok === false && r.reason ? String(r.reason) : null;
    // 同一句接连出现（国师几次想收尾都被拦）：只记一行，后面标次数
    const prev = t.pending.previousElementSibling;
    if (prev && prev.classList.contains('st') && prev.dataset.label === label) {
      const n = Number(prev.dataset.n || 1) + 1;
      prev.dataset.n = String(n);
      prev.textContent = label + ' ×' + n;
      toEnd();
      return;
    }
    t.steps++;
    t.stepsBox.insertBefore(h('li.st' + (write ? '.w' : '') + (failed ? '.bad' : ''), { title: tip, dataset: { label } }, label), t.pending);
    t.hidden = Math.max(0, t.steps - STEPS_SHOWN);   // 折起较早的步子（旁白照留）
    t.more.hidden = !t.hidden;
    if (!t.stepsBox.classList.contains('all')) t.more.textContent = '前面还有 ' + t.hidden + ' 步';
    toEnd();
  }
  function onDelta(t, ev) {
    if (!ev) return;
    if (ev.kind === 'think') {
      t.thinkText += ev.text;
      if (t.thinkText.length < 40000) t.think.textContent = t.thinkText;
      t.thinkBox.hidden = false;
      t.thinkSum.textContent = '思索 · ' + t.thinkText.length + ' 字';
    } else if (ev.kind === 'text') {
      t.live.textContent += ev.text;
    } else if (ev.kind === 'tool') {
      t.tool = { name: ev.name, args: '' };
      paintPending(t);
    } else if (ev.kind === 'args' && t.tool) {
      t.tool.args += ev.text || '';
      paintPending(t);
    } else if (ev.kind === 'reset' || ev.kind === 'done') {
      t.live.textContent = '';
      t.tool = null;
      paintPending(t);
    }
    toEnd();
  }
  function paintPending(t) {
    if (!t.tool) { t.pending.hidden = true; return; }
    const pick = (k) => { const v = agent.partialString(t.tool.args, k); return v && v.text ? v.text : ''; };
    const target = pick('path') || pick('collection') || pick('query') || pick('name') || pick('url');
    t.pending.textContent = '正在拟：' + (TOOL_CN[t.tool.name] || t.tool.name || '') + (target ? ' ' + clip(target, 40) : '');
    t.pending.hidden = false;
  }

  // ---------- 跑一轮 ----------
  // o：{ kind: 'edit'|'plan'|'execute'|'continue'|'resume'|'review'|'qa'|'explain', request, shown（用户笺上的字，空则不出笺） }
  async function runTurn(o) {
    const doc = st.doc;
    if (!doc || st.run) return;
    if (!(await ready())) return;
    if (st.doc !== doc || disposed) return;
    const planOnly = o.kind === 'plan';
    const ro = READ_ONLY[o.kind] || null;   // 审阅、问、讲解：新取一份草稿只读，不接对话、不出折子
    const chain = o.kind === 'execute' || o.kind === 'continue' || o.kind === 'resume';
    // 接着上一轮说：有对话线程就带上；计划等批时另说一句，就是在改计划
    const continuing = !ro && (chain || !!(st.conversation && st.conversation.length && (!st.pendingPlan || planOnly)));
    if (o.shown) userSlip(o.shown, o);
    if (!ro) {
      // 接着上一轮的草稿改。问策只读，从现在的稿子看起；批了计划也从现在的稿子动手（问策那份草稿没动过，作者其间可能改了稿）
      const reuse = continuing && !!st.draft && !planOnly && o.kind !== 'execute';
      if (st.folio && st.draft) supersede(st.folio, reuse ? '这份折子没落笔，国师接着在它上面改' : '这份折子没落笔，作废了：这一轮从现在的稿子起手');
      if (st.pendingPlan) dropPlan(planOnly ? '计划改过了，见下一份' : '计划没批，作罢');
      if (!continuing) { st.conversation = null; st.recovery = null; st.told = new Set(); st.ctx = null; st.ctxParts = null; paintMeter(); }
      if (!reuse) await startDraft();
    }
    if (o.kind !== 'continue' && o.kind !== 'resume') st.autoCont = 0;
    if (o.kind === 'edit' || o.kind === 'plan') st.request = o.request;
    const draft = ro ? agent.makeDraft(doc.scenario) : st.draft;
    // 附件：新附的把开头一段跟在话后；先前附过、这段对话里国师还没见过名目的报个名目（只读的几样各自一段，名目都报）
    const told = ro ? new Set() : st.told;
    const fresh = o.fresh || [];
    const known = st.carry.filter((f) => !told.has(f.name) && !fresh.some((x) => x.name === f.name));
    const request = withAttachments(o.request, fresh, known);
    if (!ro) for (const f of st.carry) st.told.add(f.name);
    const t = newTurn(ro ? ro.label : planOnly ? '问策' : o.kind === 'execute' ? '按计划执行' : o.kind === 'continue' || o.kind === 'resume' ? '接着做' : '动手');
    const run = { t, doc };
    st.run = run;
    setRunning(true);
    setStatus(ro ? ro.busy : planOnly ? '国师在拟计划……只读，不动稿子' : '国师在动手……', 'busy');
    const live = () => st.run === run && st.doc === doc && !disposed;
    const opts = Object.assign(runFlags(o.kind), composeOpts({ destructive: st.destructive, worldKind: worldKindOf(doc.scenario), files: st.carry, images: o.images || [] }), {
      editorContext: o.context != null ? o.context : editorContext(),
      exemplars: ro || planOnly ? '' : agent.exemplars(doc.scenario),
      stream: true,
      onDelta: (ev) => { if (live()) onDelta(t, ev); },
      onStep: (step) => {
        if (!live()) { agent.abort(); return; }
        addStep(t, step);
        if (!ro && step.tokensUsed) { st.ctx = { used: step.tokensUsed, budget: step.budget || 0 }; paintMeter(); }
        setStatus('第 ' + (step.iteration || 1) + ' 轮 · ' + stepLabel(step, draft).slice(0, 24) + (step.tokensUsed ? ' · 上下文 ' + kTok(step.tokensUsed) + (step.budget ? ' / ' + kTok(step.budget) : '') : ''), 'busy');
      },
      onText: (text) => { if (live() && text) { t.stepsBox.insertBefore(h('li.say', prose(text)), t.pending); toEnd(); } }
    });
    if (continuing && st.conversation) opts.priorConversation = st.conversation;
    if (st.notes.length) { opts.stateNotes = st.notes.slice(); st.notes = []; }
    if (agent.webReady()) opts.webAsk = (req) => (live() ? askWeb(t, req) : Promise.resolve(false));
    if (o.kind === 'resume' && st.recovery && agent.canResume(st.recovery.state, draft)) opts.resumeState = st.recovery.state;
    let res = null, error = null;
    try { res = await agent.run(draft, request, opts); }
    catch (err) { error = err; res = err && err.partial ? err.partial : null; }
    if (st.run !== run) return;    // 停掉、换卷：这一轮作罢
    st.run = null;
    setRunning(false);
    t.live.textContent = '';
    t.tool = null;
    paintPending(t);
    if (disposed || st.doc !== doc) return;
    if (!ro && res) {
      if (Array.isArray(res.conversation) && res.conversation.length) st.conversation = res.conversation;
      st.recovery = res.resumeState ? { state: res.resumeState, request: o.request } : null;
      if (st.draft) st.fx = mergeEffects(st.fx, res.sideEffects);   // 想记下的跟着这份草稿：落笔才存，放弃就不存
      if (res.tokensBreakdown) st.ctxParts = res.tokensBreakdown;
      if (typeof res.tokensUsed === 'number' && res.tokensUsed > 0) st.ctx = { used: res.tokensUsed, budget: (st.ctx && st.ctx.budget) || 0 };
    }
    addUsage(res && res.metrics);
    paintMeter();
    if (error) { renderError(t, error, o); return; }
    // 轮数用完而这一轮确有实改：自动接着做，至多三回
    if (!planOnly && !ro && !res.finished && res.stopReason === 'maxIterations' && res.progress && res.progress.changedWrites > 0 && st.autoCont < 3) {
      st.autoCont++;
      t.res.append(h('p.ag-dim', '这一轮的轮数用完了，已有实改，接着做（第 ' + st.autoCont + '/3 回）……'));
      setTimeout(() => runTurn({ kind: 'continue', request: CONTINUE }), 60);
      return;
    }
    settle(t, res, o);
  }

  function settle(t, res, o) {
    settleInner(t, res, o);
    reveal(t.res.firstElementChild ? t.res : t.el);
  }
  function settleInner(t, res, o) {
    const why = STOP_CN[res.stopReason] || res.stopReason || '';
    if (o.kind === 'review') { renderReview(t, res); return; }
    if (o.kind === 'qa') { renderAnswer(t, res, why); return; }
    if (o.kind === 'explain') { renderExplain(t, res, why); return; }
    if (res.clarification) { renderClarify(t, res.clarification); setStatus('国师有几点想先问清楚：在下面作答，发出去就接着干'); return; }
    if (res.remonstrance) { renderRemonstrance(t, res.remonstrance); setStatus('国师有异议：采纳、坚持（说说理由），或换个要求'); return; }
    if (res.plan) { renderPlan(t, res.plan); setStatus('计划拟好了：批了就照着做；想改就直接说哪里不对'); return; }
    if (o.kind === 'plan') { t.res.append(h('p.ag-dim', '问策停下了（' + why + '），没拟出可批的计划，稿子没动。')); setStatus(''); return; }
    if (!res.finished) { renderIncomplete(t, res, o); return; }
    renderFinished(t, res);
  }

  async function ready() {
    try { await agent.ensure(); }
    catch (err) { setStatus('国师没就座：' + msg(err), 'warn'); return false; }
    paintModel();
    if (agent.apiState().ready) return true;
    setStatus('还没接模型：先接上，再按 ↑ 呈上', 'warn');
    openPop('model');
    return false;
  }

  // ---------- 草稿 ----------
  async function startDraft() {
    setStatus('取一份草稿……', 'busy');
    await frame();
    st.base = agent.makeDraft(st.doc.scenario);
    st.draft = agent.makeDraft(st.base);
    st.baseIssues = null;
    st.lease = st.doc.lease();
    st.diffs = null;
    st.rejected = new Set();
    st.folio = null;
    st.recovery = null;
    st.fx = [];
    st.fxOff = new Set();
  }
  // 等批的计划作罢：那张计划的钮换成一句话
  function dropPlan(note) {
    const p = st.pendingPlan;
    st.pendingPlan = null;
    if (p && p.acts) put(p.acts, h('small.ag-dim', note));
  }
  function clearDraft() {
    st.draft = null; st.base = null; st.baseIssues = null; st.lease = null; st.diffs = null; st.folio = null; st.recovery = null;
    st.rejected = new Set();
    st.fx = []; st.fxOff = new Set();
    paintPend();
  }
  function baseIssues() {
    if (!st.baseIssues && st.base) st.baseIssues = agent.issuesOf(st.base);
    return st.baseIssues;
  }

  // ---------- 结果 ----------
  function summaryBlock(t, res) {
    if (res.summary) t.res.append(h('div.ag-sum', prose(res.summary)));
    if (Array.isArray(res.notes) && res.notes.length) t.res.append(h('p.ag-dim', '思路：' + res.notes.slice(0, 4).map((n) => clip(n, 160)).join('；')));
    const sug = (res.suggestedConventions || []).filter(Boolean).slice(0, 5);
    if (sug.length) {
      t.res.append(h('div.ag-conv', h('b', '建议记住的约定'), sug.map((c) => {
        const b = h('button.ws-pb', { type: 'button', onclick: () => { const ok = agent.rememberConvention(c); b.textContent = ok ? '记住了' : '没记下'; b.disabled = true; } }, '记住');
        return h('div', h('span', clip(c, 160)), b);
      })));
    }
  }

  function renderFinished(t, res) {
    summaryBlock(t, res);
    const diffs = diff(st.base, st.draft);
    if (!diffs.length) {
      t.res.append(h('p.ag-dim', res.completion && res.completion.status === 'unchanged' ? '看过了，稿子不用动。' : '这一轮没改稿子。'));
      if (st.fx.length) {
        folio(t, [], res.uncertainties, null, '');
        setStatus('国师想记下 ' + st.fx.length + ' 条，记不记你定');
        return;
      }
      clearDraft();
      setStatus('');
      return;
    }
    const v = verdictNow();
    folio(t, diffs, res.uncertainties, v, '');
    setStatus(v.blocking.length ? '改动 ' + diffs.length + ' 处，其中带来 ' + v.blocking.length + ' 处新问题，会拦住落笔' : '改动 ' + diffs.length + ' 处，等你取舍');
    if (st.mode === 'auto' && res.completion && /^(completed|unchanged)$/.test(res.completion.status)) {
      // 记下的记忆、技能存在本机，Ctrl+Z 撤不回：放行只替你落稿子，碰到要记下的就停下等你过目
      if (st.fx.length) put(st.folio.note, h('p.ag-dim', '放行没自动落笔：国师还想记下 ' + st.fx.length + ' 条记忆或技能，这类存下了 Ctrl+Z 撤不回，等你过目。'));
      else if (v.clean) commit(t);
      else put(st.folio.note, h('p.ag-dim', '放行没自动落笔：这次改动带来了新问题，草稿留着等你看。'));
    }
  }

  // 这份草稿带来的问题（与落笔时的拦截同一口径，见 commit.js）
  const verdictNow = () => verdictOf(st.base, st.draft, baseIssues());

  // 改动折子：按条目归组，逐条取舍；国师想记下的记忆、技能另成一组，也逐条取舍（v 为空：稿子没改，只有要记下的）
  function folio(t, diffs, uncertainties, v, applyLabel) {
    st.diffs = diffs;
    st.rejected = new Set();   // 舍掉的：在 diffs 里的第几处
    st.fxOff = new Set();
    const doubt = doubtOf(uncertainties, st.draft);
    const groups = groupDiffs(diffs, st.base, st.draft);
    const c = countByType(diffs);
    const box = h('section.ag-folio');
    const goBtn = h('button.ws-pb.zhu', { type: 'button', onclick: () => commit(t) });
    const dropBtn = h('button.ws-pb', { type: 'button', onclick: () => discard(t) }, '放弃');
    const fxRows = effectRows(st.fx);
    const paintGo = () => {
      const n = diffs.length - st.rejected.size;
      const m = fxRows.length - st.fxOff.size;
      goBtn.textContent = n ? (applyLabel || '落笔') + ' ' + n + ' 处' + (m ? ' · 记下 ' + m + ' 条' : '') : m ? '记下 ' + m + ' 条' + (diffs.length ? '（稿子不动）' : '') : (applyLabel || '落笔') + ' 0 处';
      goBtn.disabled = !n && !m;
      paintPend();
    };
    const rowsOf = new Map();
    const syncGroup = (g) => {
      const rows = rowsOf.get(g.key) || [];
      const on = g.rows.filter((r) => !st.rejected.has(r.idx)).length;
      g.box.checked = on === g.rows.length;
      g.box.indeterminate = on > 0 && on < g.rows.length;
      for (const r of rows) r.input.checked = !st.rejected.has(r.idx);
      paintGo();
    };
    const groupEls = groups.map((g) => {
      g.box = h('input', { type: 'checkbox', checked: true, title: '这一组全取／全舍', onclick: (e) => { e.stopPropagation(); const take = g.box.checked; for (const r of g.rows) (take ? st.rejected.delete(r.idx) : st.rejected.add(r.idx)); syncGroup(g); } });
      const body = h('div.ag-rows');
      const shaky = g.rows.filter((r) => doubt(diffs[r.idx])).length;
      const det = h('details.ag-g', { open: groups.length <= 3 },
        h('summary', g.box, h('span.ag-gt', g.title), h('small', (g.status === 'added' ? '新增' : g.status === 'removed' ? '删去' : g.rows.length + ' 处') + (shaky ? ' · 待核' + (g.rows.length > 1 ? ' ' + shaky : '') : '')), jump(g)),
        body);
      const fillRows = () => {
        if (body.childElementCount) return;
        const rows = g.rows.map((r) => {
          const input = h('input', { type: 'checkbox', checked: !st.rejected.has(r.idx), onchange: () => { (input.checked ? st.rejected.delete(r.idx) : st.rejected.add(r.idx)); syncGroup(g); } });
          // 名目列（派系、特性一类）只列去了的、添了的；列里换了先后的说一句
          const rv = h('span.ag-rv', r.note ? h('span', r.note) : null,
            r.note || r.type === 'added' || (r.list && !r.before) ? null : h('s', preview(r.before, CLIP_BEFORE)),
            r.note || r.type === 'removed' || (r.list && !r.after) ? null : h('ins', preview(r.after, CLIP_AFTER)));
          // 长文（润色、续写）截短了看不出改在哪：「全文」摊开，逐字对照，删的划掉、添的衬绿
          const full = clipped(r.before, r.after) ? h('button.ag-link.ag-fullbtn', { type: 'button', onclick: (e) => {
            e.preventDefault();
            const on = !el.classList.contains('full');
            el.classList.toggle('full', on);
            full.textContent = on ? '收起' : '全文';
            if (on && !rv.dataset.full) {
              const d = textDiff(r.type === 'added' ? '' : r.before, r.type === 'removed' ? '' : r.after);
              rv.dataset.full = '1';
              rv.append(h('span.ag-full', d.map((x) => (x.op === '=' ? x.s : h(x.op === '-' ? 'del' : 'ins', x.s)))));
            }
          } }, '全文') : null;
          const u = doubt(diffs[r.idx]);
          const el = h('label.ag-row.' + r.type + (r.list ? '.list' : ''), input,
            h('span.ag-rl', r.label, u ? h('em', { title: u.reason || '国师自己标了没把握' }, '待核') : null, full),
            rv);
          return { idx: r.idx, input, el };
        });
        rowsOf.set(g.key, rows);
        put(body, rows.map((r) => r.el));
      };
      if (det.open) fillRows();
      det.addEventListener('toggle', () => { if (det.open) fillRows(); });
      return det;
    });
    // 想记下的：一条一行，勾去的不存；正文点开看
    const fxInputs = fxRows.map((r) => h('input', { type: 'checkbox', checked: true, onchange: (e) => { (e.target.checked ? st.fxOff.delete(r.id) : st.fxOff.add(r.id)); syncFx(); } }));
    const fxAll = fxRows.length ? h('input', { type: 'checkbox', checked: true, title: '这一组全取／全舍', onclick: (e) => { e.stopPropagation(); for (const r of fxRows) (fxAll.checked ? st.fxOff.delete(r.id) : st.fxOff.add(r.id)); syncFx(); } }) : null;
    const syncFx = () => {
      if (!fxAll) return;
      const on = fxRows.filter((r) => !st.fxOff.has(r.id)).length;
      fxAll.checked = on === fxRows.length;
      fxAll.indeterminate = on > 0 && on < fxRows.length;
      fxRows.forEach((r, i) => { fxInputs[i].checked = !st.fxOff.has(r.id); });
      paintGo();
    };
    const fxEl = fxRows.length ? h('details.ag-g.ag-fx', { open: true },
      h('summary', fxAll, h('span.ag-gt', '国师想记下'), h('small', fxRows.length + ' 条')),
      h('div.ag-rows', fxRows.map((r, i) => h('div.ag-row.fx', h('label', fxInputs[i], h('span.ag-rl', r.name, h('em', r.tag))),
        r.note ? h('span.ag-rv', r.note) : null,
        r.body ? h('details.ag-fxbody', h('summary', '正文'), h('p', r.body)) : null))),
      h('p.ag-dim', '存在本机，往后共事国师按需想起；随这份折子落下才存，放弃就不存。存下了 Ctrl+Z 撤不回；不要了，点笺下右边那一圈，在「会话上下文」里删。')) : null;
    const all = (take) => {
      diffs.forEach((_d, i) => (take ? st.rejected.delete(i) : st.rejected.add(i)));
      for (const r of fxRows) (take ? st.fxOff.delete(r.id) : st.fxOff.add(r.id));
      for (const g of groups) syncGroup(g);
      syncFx();
    };
    box.append(h('header', h('b', diffs.length ? '改动折子' : '折子'), h('small', [c.added ? '新增 ' + c.added : '', c.changed ? '修改 ' + c.changed : '', c.removed ? '删去 ' + c.removed : '', fxRows.length ? '记下 ' + fxRows.length : '', diffs.length ? '' : '稿子不动'].filter(Boolean).join(' · ')),
      h('button.ag-link', { type: 'button', onclick: () => all(true) }, '全取'), h('button.ag-link', { type: 'button', onclick: () => all(false) }, '全舍')),
      ...groupEls, ...(fxEl ? [fxEl] : []));
    const note = h('div.ag-note');
    const acts = h('div.ag-acts.stick', goBtn, dropBtn);
    const vEl = v ? verdict(v) : null;
    t.res.append(...[box, vEl, note, acts].filter(Boolean));   // 原生 append 会把 null 写成字
    paintGo();
    // 落了或放弃了：折子与校验定下来，不再可勾
    const settle = () => { for (const i of box.querySelectorAll('input')) i.disabled = true; box.classList.add('settled'); vEl?.classList.add('settled'); for (const b of box.querySelectorAll('header .ag-link')) b.hidden = true; };
    st.folio = { t, box, acts, note, settle, reset: () => { put(acts, goBtn, dropBtn); paintGo(); } };
    paintPend();
    toEnd();
  }

  // 折子上的一组在主案上是哪一处：凭它是谁在现稿里找（其间增删过别的条目也翻得对）；新添的还没落，没得看
  function jump(g) {
    const find = () => { const segs = st.doc && g.pos ? relocate(st.doc.scenario, g.pos) : []; return g.pos && segs.length === g.pos.segs.length ? segs : null; };
    if (!find()) return null;
    return h('button.ag-link', { type: 'button', title: '在主案上翻到这一处', onclick: (e) => { e.preventDefault(); e.stopPropagation(); const segs = find(); if (segs) go(segs); } }, '看');
  }
  function go(segs) {
    const top = segs[0];
    const chapter = chapterOf(top);
    if (top === 'adminHierarchy' && segs.length > 1) { api.navigate({ chapter, key: top, node: format(segs) }); return; }
    if (segs.length >= 3 && typeof segs[2] === 'number') { api.navigate({ chapter, key: top, sub: segs[1], sel: [segs.slice(0, 2), segs[2]] }); return; }
    if (segs.length >= 2 && typeof segs[1] === 'number') { api.navigate({ chapter, key: top, sel: [segs.slice(0, 1), segs[1]] }); return; }
    api.navigate({ chapter, key: top });
  }

  // 校验差量：只认这次新带来的问题；剧本原有的折起来
  function verdict(v) {
    const names = idNames(st.draft || (st.doc && st.doc.scenario));
    const said = (arr) => uniq(arr.map((x) => readable(x, names)));
    const list = (arr, n) => { const all = said(arr); return [h('ul', all.slice(0, n).map((x) => h('li', x))), all.length > n ? h('small', '还有 ' + (all.length - n) + ' 处') : null]; };
    const oldList = v.old.length ? h('details.ag-old', h('summary', '剧本原有 ' + v.old.length + ' 处提示，与这次改动无关'), list(v.old, 60)) : null;
    const fixChip = (arr) => h('div.ag-chips', h('button', { type: 'button', onclick: () => fill('把这次改动带来的这些问题修掉：\n' + said(arr).slice(0, 12).map((x) => '- ' + x).join('\n')) }, '让国师修掉这些'));
    const parts = [];
    if (v.blocking.length) {
      parts.push(h('div.ag-val.bad', h('b', '这次改动带来 ' + said(v.blocking).length + ' 处新问题，会拦住落笔'), list(v.blocking, 8),
        h('p.ag-dim', '去掉惹出问题的那几条再落，或让国师接着修。'), fixChip(v.blocking.concat(v.warn))));
    }
    if (v.warn.length) {
      parts.push(h('div.ag-val.warn', h('b', (v.blocking.length ? '另有 ' : '带来 ') + said(v.warn).length + ' 处新提示，不拦落笔'), list(v.warn, 6), v.blocking.length ? null : fixChip(v.warn)));
    }
    if (!parts.length) parts.push(h('div.ag-val.ok', h('span', v.old.length ? '没有带来新问题' : '校验通过')));
    return h('div.ag-vals', parts, oldList);
  }

  function supersede(f, text) {
    if (!f || !f.acts) return;
    put(f.acts, h('small.ag-dim', text));
    f.settle?.();
    if (st.folio === f) st.folio = null;
    paintPend();
  }

  // ---------- 落笔 ----------
  const CLASH = { changed: '手改过', gone: '不在了', taken: '已有同一条', unsafe: '键名不收' };
  // 没落成、没撤成的几处怎么说：人物「甲」· 头衔（手改过）
  const clashes = (list, label) => list.slice(0, 4).map(({ hunk, why }) => label(hunk) + '（' + CLASH[why] + '）').join('、') + (list.length > 4 ? ' 等 ' + list.length + ' 处' : '');
  async function commit(t) {
    const doc = st.doc;
    const f = st.folio;
    if (!doc || !st.draft || !st.diffs || !f || f.t !== t) return;
    if (!doc.isLeaseCurrent(st.lease)) { setStatus('卷已经换了，这份草稿落不下去', 'warn'); return; }
    const take = (_d, i) => !st.rejected.has(i);
    const fx = st.fx.filter((x) => !st.fxOff.has(x.id));
    const restore = (note) => { f.reset(); put(f.note, note || null); reveal(f.note); };
    if (!st.diffs.some(take)) {
      if (!fx.length) { setStatus('一处都没取，没落笔'); return; }
      // 稿子一处不动，只存要记下的
      const r = landEffects(fx);
      if (!r.ok) { restore(h('p.ag-dim', '没存上：' + r.error + '（一条都没存，本机原样）')); return; }
      put(f.note);
      f.settle();
      put(f.acts, h('div.ag-done', h('b', '记下了 ' + r.committed + ' 条'), h('small', '稿子没动')));
      t.el.classList.add('applied');
      clearDraft();
      api.notice('国师记下了 ' + r.committed + ' 条', 'ok');
      setStatus('记下了。接着说，就在同一段对话里');
      return;
    }
    put(f.acts, h('small.ag-dim', h('i.ag-ink'), '正在落笔……'));
    await frame();
    let plan;
    try { plan = planCommit(doc.scenario, st.diffs, take); } catch (err) { restore(h('p.ag-dim', '没落成：' + msg(err))); return; }
    if (!plan.ok) {
      if (plan.reason === 'conflict') {
        const where = clashes(plan.conflicts, (d) => (d.type === 'added' ? pathLabel(st.draft, d.to.segs) : pathLabel(st.base, d.at.segs)));
        restore(h('div.ag-val.bad', h('b', '和你的手改冲突：国师干活期间这几处被改过，一处都没落'), h('p', where),
          h('div.ag-chips', h('button', { type: 'button', onclick: () => { clearDraft(); supersede(f, '按现在的稿子重做'); runTurn({ kind: 'edit', request: st.request || CONTINUE, shown: '（按现在的稿子重做）' + clip(st.request, 40) }); } }, '按现在的稿子重做'))));
      } else if (plan.reason === 'issues') {
        const names = idNames(st.draft);
        const said = uniq(plan.fresh.map((x) => readable(x, names)));
        restore(h('div.ag-val.bad', h('b', '照这样取舍，落笔后会多出 ' + said.length + ' 处新问题，没落'), h('ul', said.slice(0, 6).map((x) => h('li', x))),
          h('p.ag-dim', '去掉惹出问题的那几条再落，或让国师接着修。')));
      } else restore(null);
      return;
    }
    const { next, accepted, fix } = plan;
    const label = '国师：' + clip(st.request || '改动', 24);
    const before = Object.assign({}, doc.scenario);   // 整键换掉之前的那一份：记账要拿它比
    try {
      doc.replaceKeys(next, plan.keys, label, { kind: 'guoshi' });
    } catch (err) {
      restore(h('p.ag-dim', '没落成：' + msg(err)));
      return;
    }
    const skipped = st.diffs.length - accepted.length;
    put(f.note);
    f.settle();
    // 稿子落下了，再存要记下的；存不上不回退稿子，说清楚，可再存一次
    const fxr = fx.length ? landEffects(fx) : null;
    put(f.acts, h('div.ag-done', h('b', '已落笔 ' + accepted.length + ' 处'), skipped ? h('small', '没要的 ' + skipped + ' 处留在外面') : null,
      (fix.fixed || fix.dropped) ? h('small', '顺手修好 ' + fix.fixed + ' 条格式不对的条目' + (fix.dropped ? '，丢了 ' + fix.dropped + ' 条读不懂的' : '')) : null,
      fxr ? (fxr.ok ? h('small', '另记下 ' + fxr.committed + ' 条') : fxFail(fx, fxr)) : null,
      h('small', fxr && fxr.ok ? 'Ctrl+Z 可撤回（只撤稿子，记下的留着）' : 'Ctrl+Z 可撤回')));
    t.el.classList.add('applied');
    record(before, label);
    clearDraft();
    api.notice('国师的改动已落笔 ' + accepted.length + ' 处', 'ok');
    setStatus('已落笔。接着说，就在同一段对话里');
    const { to, type, item } = accepted[0], n = to.segs.length - (type === 'removed' && item ? 1 : 0);   // 删掉的那一项没处可翻，翻到它那一列
    try { go(relocate(doc.scenario, { segs: to.segs.slice(0, n), keys: to.keys.slice(0, n) }).slice(0, 3)); } catch (_err) { /* 翻不过去不碍事 */ }
  }
  // 稿子落了、要记下的没存上：说缘由，给「再存一次」（稿子不回退）
  function fxFail(fx, r) {
    const box = h('small.ag-fxfail');
    const again = h('button.ag-link', { type: 'button', onclick: () => {
      const r2 = landEffects(fx);
      box.classList.toggle('ag-fxfail', !r2.ok);
      put(box, r2.ok ? '另记下 ' + r2.committed + ' 条' : [fx.length + ' 条还是没存上：' + r2.error + ' ', again]);
    } }, '再存一次');
    put(box, fx.length + ' 条记忆或技能没存上：' + r.error + ' ', again);
    return box;
  }
  function discard(t) {
    const f = st.folio;
    if (!f || f.t !== t) return;
    put(f.acts, h('small.ag-dim', '这一轮的改动放弃了'));
    f.settle();
    t.el.classList.add('dropped');
    clearDraft();
    setStatus('放弃了。接着说，国师从现在的稿子起手');
  }

  function fileKey() {
    const p = api.session.project;
    return 'ws:' + ((p && p.id) || (st.doc && st.doc.id) || 'draft');
  }
  function record(before, label) {
    if (!agent.ledger.available()) return;
    try {
      agent.ledger.record(Object.assign({ fileKey: fileKey(), fileLabel: String(st.doc.scenario.name || ''), request: st.request || '', title: label }, ledgerEntry(before, st.doc.scenario)))
        .catch((err) => console.warn('[workshop] 改动账没记上', err));
    } catch (err) { console.warn('[workshop] 改动账没记上', err); }
  }

  // ---------- 请教、进谏、计划、未完成、出错、审阅 ----------
  function renderClarify(t, c) {
    const qs = (c && c.questions) || [];
    t.res.append(h('div.ag-ask', h('b', '要改得准，先弄清几点'),
      h('ol', (qs.length ? qs : ['（没列出具体问题）']).map((q) => h('li', typeof q === 'string' ? q : (q && (q.question || q.text)) || JSON.stringify(q)))),
      h('div.ag-chips', h('button', { type: 'button', onclick: () => fill('按你的判断选最合理的做法，直接改。') }, '按你的判断来'), h('button', { type: 'button', onclick: () => fill('先别改，把几种做法各自的利弊列给我。') }, '先列几种做法')),
      h('p.ag-dim', '在下面作答，发出去就接着干。')));
    toEnd(true);
  }
  function renderRemonstrance(t, r) {
    r = r || {};
    const sev = { 史实: '史实存疑', 平衡: '数值失衡', 机制: '跨朝代机制' }[r.severity] || r.severity || '谏';
    t.res.append(h('div.ag-ask.remon', h('b', '进谏 · ' + sev), h('p', r.concern || '此举恐有不妥。'), r.suggestion ? h('p.ag-sug', '建议：' + r.suggestion) : null,
      h('div.ag-chips', h('button', { type: 'button', onclick: () => fill('采纳你的建议，照建议改。') }, '采纳建议'), h('button', { type: 'button', onclick: () => fill('我坚持原来的要求，因为：') }, '我坚持'))));
    toEnd(true);
  }
  function renderPlan(t, plan) {
    const steps = (plan && plan.steps) || [];
    const mine = () => st.pendingPlan && st.pendingPlan.t === t && !st.run;
    const acts = h('div.ag-acts',
      h('button.ws-pb.zhu', { type: 'button', onclick: () => { if (!mine()) return; st.pendingPlan = null; put(acts, h('small.ag-dim', '批了，照着做')); runTurn({ kind: 'execute', request: EXECUTE }); } }, '批准并执行'),
      h('button.ws-pb', { type: 'button', onclick: () => { if (!mine()) return; dropPlan('这个计划不要了'); clearDraft(); setStatus('计划作罢。接着说就另起'); } }, '不要这个计划'));
    st.pendingPlan = { t, acts };
    t.res.append(h('section.ag-plan', h('b', '改动计划 · ' + steps.length + ' 步'), plan && plan.summary ? prose(plan.summary) : null,
      h('ol', steps.map((s) => h('li', typeof s === 'string' ? s : (s && (s.text || s.step)) || JSON.stringify(s))))), acts);
    toEnd(true);
  }
  function renderIncomplete(t, res, o) {
    const status = (res.completion && res.completion.status) || 'blocked';
    const label = status === 'cancelled' ? '停下了，任务没做完' : status === 'partial' ? '只做完了一部分' : '任务没做完';
    const remaining = ((res.completion && res.completion.unresolved) || []).map((f) => f.tool + '：' + (f.targets || []).join('、')).concat((res.completion && res.completion.pendingTodos) || []);
    const detail = res.summary || ({
      tokenBudget: '上下文超过这一回的上限，已停下自动续做。已做的草稿留着；可另起话头把剩下的拆开再做。',
      finishBlocked: '国师几次想收尾都被拦下：这次的改动让校验比开工时更糟（问题列在折子下面）。可以让国师接着修，或去掉惹出问题的那几条，只落其余的。',
      maxIterations: '这一回的轮数用完了。已做的草稿留着，可以接着做。',
      aborted: '你让国师停下了。已做的草稿留着，要的话可以只落其中几处。'
    })[res.stopReason] || '';
    const why = res.stopReason === 'aborted' ? '' : STOP_CN[res.stopReason] || '';
    t.res.append(h('div.ag-inc', h('b', label + (why ? '（' + why + '）' : '')), detail ? prose(detail) : null,
      remaining.length ? h('div', h('small', '还差：'), h('ul', remaining.slice(0, 8).map((r) => h('li', String(r))))) : null));
    if (res.clarification) renderClarify(t, res.clarification);
    else if (res.remonstrance) renderRemonstrance(t, res.remonstrance);
    const diffs = st.draft ? diff(st.base, st.draft) : [];
    let restartArmed = false;
    const restart = h('button.ws-pb', { type: 'button', onclick: () => {
      if (st.run) return;
      if (!restartArmed) { restartArmed = true; restart.textContent = '再点一下：扔掉没落笔的草稿，重来'; return; }
      clearDraft(); st.conversation = null;
      runTurn({ kind: 'edit', request: o.request === CONTINUE || o.request === EXECUTE ? st.request : o.request, shown: '（从现在的稿子重来）' });
    } }, '从现在的稿子重来');
    const goOn = h('button.ws-pb.solid', { type: 'button', onclick: () => { if (st.run) return; runTurn({ kind: st.recovery ? 'resume' : 'continue', request: st.recovery ? st.recovery.request : CONTINUE, shown: '（接着做没做完的）' }); } }, '接着做没做完的');
    t.res.append(h('div.ag-acts', goOn, restart));
    if (diffs.length || st.fx.length) folio(t, diffs, res.uncertainties, diffs.length ? verdictNow() : null, '只落已有的');
    setStatus(label + '：草稿留着没落笔，可以接着做，或从现在的稿子重来');
  }
  function renderError(t, err, o) {
    t.el.classList.add('err');
    const again = h('button.ws-pb.solid', { type: 'button', onclick: () => { if (st.run) return; again.disabled = true; runTurn(Object.assign({}, o, { shown: '' , kind: st.recovery ? 'resume' : o.kind === 'review' ? 'review' : o.kind, request: st.recovery ? st.recovery.request : o.request })); } }, '再试一次');
    t.res.append(h('div.ag-inc', h('b', '这一轮没跑成'), h('p', msg(err))), h('div.ag-acts', again));
    setStatus('没跑成：' + clip(msg(err), 40), 'warn');
    toEnd(true);
  }
  function renderReview(t, res) {
    const rv = res.review;
    if (!rv) { t.res.append(h('p.ag-dim', '审阅停下了，没出报告，可以再试一次。')); setStatus(''); return; }
    const RANK = { 高: 0, 中: 1, 低: 2 };
    const findings = (rv.findings || []).slice().sort((a, b) => (RANK[a && a.severity] ?? 3) - (RANK[b && b.severity] ?? 3));
    t.res.append(h('section.ag-review', h('b', '审阅'), prose(rv.summary || '（没有总评）'),
      findings.length ? h('ul', findings.map((f) => h('li', h('em.sev' + (f.severity === '高' ? '.hi' : f.severity === '中' ? '.mid' : ''), f.severity || '提示'), h('b', f.dimension || ''), f.location ? h('small', clip(f.location, 60)) : null,
        h('div', f.issue || ''), f.suggestion ? h('div.ag-sug', '→ ' + f.suggestion) : null))) : h('p.ag-dim', '没发现明显问题。'),
      findings.length ? h('div.ag-chips', h('button', { type: 'button', onclick: () => fill('照审阅里的建议改，先改「高」「中」两档：\n' + findings.filter((f) => f.severity !== '低').slice(0, 10).map((f) => '- ' + (f.location ? f.location + '：' : '') + (f.suggestion || f.issue)).join('\n')) }, '照审阅去改')) : null));
    setStatus('审阅完了，只看不改');
    toEnd(true);
  }
  // 问：一段答话
  function renderAnswer(t, res, why) {
    const a = answerOf(res);
    if (!a) { t.res.append(h('p.ag-dim', '国师没答上来（' + (why || '停下了') + '），稿子没动；换个问法再问。')); setStatus(''); return; }
    t.res.append(h('div.ag-sum', prose(a)));
    setStatus('答了，只看不改');
  }
  // 讲解：总览一段，逐题一节；讲完给两条接着走的路
  function renderExplain(t, res, why) {
    const e = explanationOf(res);
    if (!e) { t.res.append(h('p.ag-dim', '讲解停下了（' + (why || '没讲出东西') + '），稿子没动，可以再试一次。')); setStatus(''); return; }
    t.res.append(h('section.ag-explain',
      e.summary ? h('div.ag-sum', prose(e.summary)) : null,
      e.points.map((p) => h('section', h('h5', p.topic), h('div.ag-sum', prose(p.detail)))),
      h('div.ag-chips',
        h('button', { type: 'button', title: '写下想问的，再到「＋」里点「问」', onclick: () => { input.focus(); setStatus('写下想问的，再到「＋」里点「问」'); } }, '接着问'),
        h('button', { type: 'button', onclick: () => fill('看看这一卷离「能开局、好玩」还差什么：先查运行所需的缺口，再挑最要紧的几处补上。') }, '看看还缺什么'))));
    setStatus('讲完了，只看不改');
  }

  // ---------- 读网页：每个网站先问一回 ----------
  function askWeb(t, req) {
    const site = String((req && req.site) || '').toLowerCase();
    if (!site) return Promise.resolve(false);
    if (agent.webAllowed(site)) return Promise.resolve('always');
    return new Promise((resolve) => {
      let done = false;
      const finish = (v, note) => { if (done) return; done = true; put(card, h('small.ag-dim', note)); resolve(v); };
      const card = h('div.ag-ask', h('b', '国师想上网查'), h('p', '想读 ' + site + ' 上的网页：'), h('p.ag-url', clip(req.url, 90)),
        h('p.ag-dim', '只读公开页面，不登录、不带你的账号；读到的只当资料。'),
        h('div.ag-acts',
          h('button.ws-pb.solid', { type: 'button', onclick: () => finish('once', '这次任务里允许读 ' + site) }, '这次允许'),
          h('button.ws-pb', { type: 'button', onclick: () => { agent.webRemember(site); finish('always', '总是允许读 ' + site); } }, '总是允许这个网站'),
          h('button.ws-pb.bare', { type: 'button', onclick: () => finish(false, '没许读 ' + site) }, '不许')));
      t.res.append(card);
      toEnd(true);
      if (req && req.signal) req.signal.addEventListener('abort', () => finish(false, '这一问作罢了'), { once: true });
    });
  }

  // ---------- 呈、停、插话 ----------
  let starting = false;
  async function submit() {
    const text = input.value.trim();
    if (starting) return;
    if (st.run) {
      if (!text) return;
      if (agent.steer(text)) {
        // 插话记在这一轮的步子里：前后的步子照时间排
        const t = st.run.t;
        t.stepsBox.insertBefore(h('li.you', h('span', text)), t.pending);
        toEnd(true);
        input.value = '';
        setStatus('插了一句：国师做完手头这一步就看', 'busy');
      }
      else setStatus('这句没插进去（这一轮正收尾），等它停了再说', 'warn');
      return;
    }
    if (!text) { input.focus(); if (st.att.files.length || st.att.images.length) setStatus('写一句要国师拿这些资料做什么，再按 ↑ 呈上', 'warn'); return; }
    if (!st.doc) { setStatus('开卷之后，国师才能动手。', 'warn'); return; }
    if (attLoading()) { setStatus('附件还在读，稍等一下再呈', 'warn'); return; }
    starting = true;
    let ok = false;
    try { ok = await ready(); } finally { starting = false; }
    if (!ok || st.run || !st.doc) return;   // 没接模型：话留在笺上，接上了再呈
    const context = editorContext();   // 圈定的那一条随这一句带走，再松开
    const sent = takeAtt();
    input.value = '';
    pinned = null;
    paintFocus();
    runTurn({ kind: st.mode === 'plan' ? 'plan' : 'edit', request: text, shown: text, context, fresh: sent.files, images: sent.images });
  }
  function stop(silent) {
    if (!st.run) return;
    const stopped = agent.abort();
    if (silent) { st.run = null; setRunning(false); return; }
    setStatus(stopped ? '正在停下……没做完的改动不会落下' : '眼下没有在跑的', 'busy');
  }
  async function runReview() {
    if (st.run || !st.doc || starting) return;
    if (attLoading()) { setStatus('附件还在读，稍等一下', 'warn'); return; }
    starting = true;
    let ok = false;
    try { ok = await ready(); } finally { starting = false; }
    if (!ok || st.run) return;
    const focus = input.value.trim();
    const sent = takeAtt();
    input.value = '';
    runTurn({ kind: 'review', request: focus, shown: focus ? '审阅：' + focus : '审阅这一卷', fresh: sent.files, images: sent.images });
  }
  // 问、讲解：笺上的字（连同圈定的那一处）随这一句带走
  async function readOnlyTurn(kind, request, shown) {
    if (st.run || !st.doc || starting) return;
    if (attLoading()) { setStatus('附件还在读，稍等一下', 'warn'); return; }
    starting = true;
    let ok = false;
    try { ok = await ready(); } finally { starting = false; }
    if (!ok || st.run || !st.doc) return;
    const context = editorContext();
    const sent = takeAtt();
    input.value = '';
    pinned = null;
    paintFocus();
    runTurn({ kind, request, shown, context, fresh: sent.files, images: sent.images });
  }
  function runAsk() {
    const q = input.value.trim();
    if (!q) { input.focus(); setStatus('先在笺上写下要问的，再到「＋」里点「问」', 'warn'); return; }
    readOnlyTurn('qa', q, '问：' + q);
  }
  function runExplain(focus) {
    const f = focus != null ? String(focus).trim() : input.value.trim();
    readOnlyTurn('explain', f, f ? '讲解：' + f : '讲讲这一卷');
  }
  async function runPreflight() {
    if (st.run || !st.doc) return;
    try { await agent.ensure(); } catch (err) { setStatus('国师没就座：' + msg(err), 'warn'); return; }
    setStatus('体检中……', 'busy');
    await frame();
    let pf;
    try { pf = agent.preflight(st.doc.scenario); } catch (err) { setStatus('体检没跑完：' + msg(err), 'warn'); return; }
    const names = idNames(st.doc.scenario);
    const t = newTurn('体检');
    const blockers = pf.blockers || [], warnings = pf.warnings || [];
    t.res.append(h('section.ag-review',
      h('b', pf.bootable ? (warnings.length ? '能正常开局，另有 ' + warnings.length + ' 条建议' : '能正常开局，没发现问题') : blockers.length + ' 处会挡住开局'),
      h('ul', blockers.map((b) => h('li', h('em.sev.hi', '挡开局'), readable(b, names))), warnings.slice(0, 30).map((x) => h('li', h('em.sev', '建议'), readable(x, names)))),
      warnings.length > 30 ? h('small', '还有 ' + (warnings.length - 30) + ' 条建议') : null,
      blockers.length ? h('div.ag-chips', h('button', { type: 'button', onclick: () => fill('修掉这些会挡住开局的问题：\n' + blockers.slice(0, 12).map((b) => '- ' + readable(b, names)).join('\n')) }, '让国师修掉')) : null));
    setStatus(pf.bootable ? '体检：能开局' : '体检：' + blockers.length + ' 处会挡住开局');
    toEnd(true);
  }

  function newThread() {
    if (st.run) { setStatus('国师还在忙，先停下再另起', 'warn'); return; }
    const go = () => {
      clearDraft();
      st.conversation = null; st.pendingPlan = null; st.autoCont = 0; st.notes = [];
      st.carry = []; st.told = new Set(); st.ctx = null; st.ctxParts = null; st.usage = null; st.speed = null;
      st.log = null;
      attachLog();
      paintAtt();
      paintMeter();
      setStatus('另起话头了');
    };
    if (st.folio && st.draft) {
      api.confirm({ title: '另起话头', text: '还有一份折子没落笔，另起话头就扔掉它。', ok: '扔掉，另起' }).then((ok) => { if (ok) go(); });
      return;
    }
    go();
  }

  // ---------- 改动账 ----------
  async function openLedger() {
    if (!st.doc) return;
    try { await agent.ensure(); } catch (err) { setStatus('改动账打不开：' + msg(err), 'warn'); return; }
    if (!agent.ledger.available()) { setStatus('改动账不在', 'warn'); return; }
    const box = h('div.ag-ledger', h('p.ag-dim', '取账……'));
    const t = newTurn('改动账');
    t.res.append(box);
    let list;
    try { list = await agent.ledger.list(fileKey(), String(st.doc.scenario.name || '')); } catch (err) { put(box, h('p.ag-dim', '账读不出：' + msg(err))); return; }
    const rows = (list.mine || []).slice(0, 40);
    if (!rows.length) { put(box, h('p.ag-dim', '这一卷还没落过国师的改动。')); return; }
    const when = (ts) => { const d = new Date(ts); return (d.getMonth() + 1) + '-' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const paint = () => put(box, h('ol', rows.map((e) => {
      const c = e.counts || {};
      const btn = e.undone ? h('small.ag-dim', '已撤回') : h('button.ag-link', { type: 'button', onclick: () => revert(e, list.mine, paint) }, '撤回');
      const who = (e.names || []).filter((n) => n.name).map((n) => ({ add: '添 ', rm: '删 ' }[n.op] || '') + n.name);
      return h('li', h('b', clip(e.title || e.request || '国师改动', 30)),
        h('small', [when(e.ts), (e.total || (e.diffs || []).length) + ' 处', c.add ? '新增 ' + c.add : '', c.chg ? '修改 ' + c.chg : '', c.rm ? '删去 ' + c.rm : ''].filter(Boolean).join(' · ')),
        who.length ? h('small', { title: who.join('、') }, who.slice(0, 5).join('、') + (who.length > 5 ? '……' : '')) : null, btn);
    })), h('p.ag-dim', '撤回一笔会连带它之后的几笔（从新到旧依次撤）；那几处后来又被手改过的不覆盖。这一回里落的，Ctrl+Z 也能撤。'));
    paint();
    toEnd(true);
  }
  async function revert(entry, all, repaint) {
    const doc = st.doc;
    if (!doc || st.run) return;
    const chain = agent.ledger.chainFor(all, entry);
    const ok = await api.confirm({ title: '撤回国师改动', ok: '撤回', text: chain.length > 1 ? '撤回这一笔，会连带它之后的 ' + (chain.length - 1) + ' 笔一起撤。' : '撤回这一笔国师改动。' });
    if (!ok) return;
    let r;
    try { r = planRevert(doc.scenario, chain); } catch (err) { setStatus('撤不回：' + msg(err), 'warn'); return; }
    if (!r.ok) { setStatus('撤不回：这几处后来又动过，' + clip(clashes(r.conflicts, (d) => pathLabel(doc.scenario, relocate(doc.scenario, d.at))), 90), 'warn'); return; }
    doc.replaceKeys(r.next, r.keys, '撤回国师：' + clip(entry.title || entry.request, 20), { kind: 'guoshi' });
    for (const e of chain) { e.undone = true; agent.ledger.update(e.id, { undone: true }).catch(() => {}); }
    st.notes.push('撤回了国师此前落下的 ' + chain.length + ' 笔改动');
    repaint();
    setStatus('');
    api.notice('已撤回国师的 ' + chain.length + ' 笔改动', 'ok');
  }

  // ---------- 对外 ----------
  // 主案上「问国师」：圈定那一条，输入框起个头
  function ask(what) {
    if (!what) return;
    pinned = { path: what.path, label: what.label || what.path };
    focusOff = false;
    paintFocus();
    fill('关于' + (what.label || what.path) + '：', false);
  }
  // 主案上「请国师……」：话写在笺上，人看过、改过再呈。send：人在别处已点了头（立意起稿勾了要国师铺开的），
  // 写上就呈；没接模型时 submit 照常示接模型，话留在笺上
  // pin：圈定的那一处（路径），话里点名的就是它
  function say(text, { send = false, pin = null } = {}) {
    if (!text) return;
    if (st.run) { setStatus('国师还在忙：等这一轮停了再请', 'warn'); return; }   // 运行中笺上的话是插话，不往里塞
    if (Array.isArray(pin) && pin.length && st.doc) { pinned = { path: format(pin), label: pathLabel(st.doc.scenario, pin) }; focusOff = false; paintFocus(); }
    fill(text, false);
    // 分了行的长交代从头看起（光标仍在末尾，接着写不受影响）
    if (text.includes('\n')) input.scrollTop = 0;
    if (send) { submit(); return; }
    setStatus('话拟在笺上了：看过、改过再按 ↑ 呈上');
  }
  // 主案上「请国师讲讲这一卷」
  function explain(focus = '') {
    if (st.run) { setStatus('国师还在忙：等这一轮停了再请', 'warn'); return; }
    runExplain(focus);
  }
  // 去典章设好再回来、换了窗口再回来：席头的模型跟着改
  const onBack = () => paintModel();
  el.addEventListener('pointerenter', onBack);
  window.addEventListener('focus', onBack);
  function dispose() {
    disposed = true;
    closePop();
    window.removeEventListener('focus', onBack);
    if (st.run) stop(true);
  }
  // 工作台重开：席上的钮从此找新的那一个（翻主案、收席、提示、问你）
  function revive(next) {
    api = next;
    if (!disposed) return;
    disposed = false;
    window.addEventListener('focus', onBack);
    paintAll();
  }

  paintAll();
  setRunning(false);
  agent.ensure().then(() => { if (!disposed) paintModel(); }, () => {});   // 先在背后把国师的脚本装上，头一句不必等
  st.dock = { el, setDoc, ask, say, explain, dispose, revive, refreshFocus: paintFocus };
  return st.dock;
}
