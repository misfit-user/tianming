// 国师席：工坊右侧常驻的一栏。说要怎么改，国师在草稿上动手；一轮话怎么摆在 turn.js（步子、正写着的字），
// 结果的各张卡在 results.js，改动折子在 sheet.js；席上摆着的样样有一份数据（st.rows），各样怎么照数据画在 replies.js——
// 当场摆的与翻出来重画的（recall）走的是同一条路；逐条取舍后整笔落进工作本（一笔「国师」事务，Ctrl+Z 可撤回），并记进改动账。
// 席的样子是国师的一张手札：国师的话写在纸上，你的话是贴上去的小笺，凡你定夺的地方钤一方印（seals.js）。
// 还没说话时，席心一封八行笺：竖题「国师在此」，问候一行，起手的事一行一件——随所在的章换的两三样在前（照稿子说话：缺的劝补、
// 齐全的劝核），再是常备的体检、补缺、添人、立绘、审阅、讲解。
// 书写笺：一圈文武边的版框（问策是青格，共审、放行是朱格），不另垫白底。头一格是差事单（charges.js：要办的几件先列清，国师逐件办，
// 办讫一件盖一方「讫」；没有就不占地方），再是「眼下在哪」（带不带、可固定），中间写字——写到的人、方、地，稿子里有的名下一道朱线，
// 「@」从单子里挑名字，「/」列出会办的几样（calling.js）；记事里说到的名字也画线，按下去主案翻到那一条（named.js）。
// 底下一栏：＋（差事单、问、讲解、审阅、体检，附上资料）、权限档（策、审、行一方小印。是国师能动到哪一步，不是三页；笺上 Shift+Tab 轮换）、
// 附资料、史实/虚构、模型、上下文一圈（悬停看快慢与缓存，点开是「会话上下文」，context.js）；「呈」印压在框角。
// 点开的小页从版框上沿翻开一折。框下一行：说到哪了、待审几处。
// 运行中可停、可插话；对话接着上一轮说；请教、进谏、计划、未完成、出错各有去处。折子落笔之前，可以另请史官、谏官会审（jury.js）。
// 长活儿、长话可以「展」成满案（wide.js）：手札铺到书案当中，旧话、差事单、案头的书摆在两旁。
// 只经 adapter/workshop-agent.js 碰国师核心；稿子只经工作本改。
import { h, replaceChildren as put } from '../../core/dom.js';
import { tiao } from '../../kit/index.js';
import * as agent from '../../adapter/workshop-agent.js';
import * as atlas from '../../adapter/workshop-atlas.js';
import { mapLibrary } from '../../adapter/workshop-maps.js';
import { posOf, relocate } from '../model/align.js';
import { snapshot } from '../model/settle.js';
import { doubtsOf } from '../model/folio.js';
import { chaptersOf } from '../model/bundles.js';
import { changesOf, notesOf } from '../model/critique.js';
import { layOut, labelOf, spotsOf, touchedBy, groupsOf, signOf } from './mapwork.js';
import { createSheet, createVerdict, fixBrief, dueLine } from './sheet.js';
import { createSpread } from './spread.js';
import { createHandscroll } from './handscroll.js';
import { createWide } from './wide.js';
import { pendingMarks, landedMarks } from './onmap.js';
import { createOnPage } from './onpage.js';
import { landedCard, shelved } from './landed.js';
import { createStrokes, createLedger } from './ledger.js';
import { createByHand } from './byhand.js';
import { verdictOf, foretell, planCommit, seekTrouble, ledgerEntry, mergeEffects, effectRows, landEffects } from './commit.js';
import { CHAPTERS, placeOf, pathLabel } from '../model/catalog.js';
import * as C from '../model/charges.js';
import { scale } from '../model/proof.js';
import { readIssues, issueLine } from '../model/checkup.js';
import { chapterAsks, nextAsks } from '../model/asks.js';
import { register, locate } from '../model/register.js';
import { nameBook, calledNote } from '../model/names.js';
import { DOES, READ_ONLY, runFlags, answerOf, explanationOf } from './kinds.js';
import { PERMS, permOf, nextPerm, DEPTHS, worldKindOf, isImage, refuse, composeOpts, ctxMeter } from './compose.js';
import { createShelf, picked, dropped, amount } from './shelf.js';
import { introduce, shelves } from '../model/library.js';
import { titleOf } from '../model/leaf.js';
import { noteWhys, annotate, tracesIn, citer } from '../model/why.js';
import { format } from '../model/path.js';
import { missedOf, stepKind, stepLabel, SILENT } from './steps.js';
import { createTurn, freshTurn, spell } from './turn.js';
import { createReplies } from './replies.js';
import { createJuries, marksOf, OFFICIALS } from './jury.js';
import { createCharges, loadCharges, saveCharges } from './charges.js';
import { createCalling } from './calling.js';
import { createNamed } from './named.js';
import { clip, askOf, planOf, reviewOf, webCard, userSlip } from './results.js';
import { faultOf } from './faults.js';
import { contextPane } from './context.js';
import { createPulse, tallied, speedOf, perSec, hitOf, kTok } from './pulse.js';
import { icon } from './icons.js';
import { yin, press, MODE_YIN } from './seals.js';
import { upright } from '../views/upright.js';
import { ring, dry } from '../views/spot.js';
import { typeIn } from '../views/scratch.js';
import { modelState, connectPane } from './connect.js';
import { painterPane } from './painter.js';
import { createEasel, createPictures } from './pictures.js';
import { createTalks } from './talks.js';
import { createOlds } from './olds.js';
import { deskOf, filesOf, mindOf, picsOf, draftOf, standingOf, seatDesk, refill } from './desk.js';
import { hashOf } from '../model/talk.js';
import { dayOf, whenText } from '../model/days.js';

const MODE_KEY = 'tm_ws_agent_mode';
const DESTRUCTIVE_KEY = 'tm_ws_agent_destructive';
const DEPTH_KEY = 'tm_ws_agent_think';
// 笺上的提示：Enter 呈上、Shift+Enter 换行（写在呈钮的悬停里）
const PH = {
  plan: '问策：说要做什么，国师先拟计划给你批',
  review: '跟国师说要改什么，比如：给主角一方补两位文臣，要有籍贯和派系',
  auto: '放行：说要怎么改，做完没带来新问题就直接落笔',
  run: '插一句：国师做完手头这一步就看',
  list: '呈上就照单子逐件办；要多嘱咐几句，写在这里',
  listPlan: '呈上，国师先照单子拟一份计划给你批'
};
const CONTINUE = '继续完成上面尚未完成的改动，全部完成后再调用 finish，不要重复已做的。';
const EXECUTE = '按上面的计划执行这些改动；改完用 validateDraft 自查后调用 finish。';
const LANDED = '已落笔。接着说，就在同一段对话里';
const LATER = '这段话是隔了一阵又翻出来接着说的，其间稿子可能改过：要动的地方，先照眼下的稿子读过再改';
const CLOSED = { stopReason: 'closed', completion: { status: 'cancelled' } };   // 做到一半席就关了的：一轮的结果只有这些
const NOPACK = { 'too-small': '来往还短，压了也省不下多少', 'no-reduction': '压了也省不下多少', thin: '国师写回来的摘要太简略，信不过', 'instruction-retention-limit': '你说过的话太长，要逐字留着就压不小；另起话头更合适' };
const UNPACKED = '前头的来往原样留着。';
const RECENT = 12;   // 翻出来的旧话先画末了几条，再往前的点了才画
const STOP_CN = { answered: '答了', explained: '讲完了', finish: '完成', maxIterations: '轮数用完', tokenBudget: '上下文超限', outputLimit: '单次输出超限', finishBlocked: '校验未过', noToolCalls: '国师没再动手', aborted: '停下了', closed: '关上的时候还没完', planned: '已出计划', needsClarification: '要请教', needsConfirmation: '要你定夺', noProgress: '没有进展', taskBudget: '预算用完' };

let cssReady = null;
function ensureCss() {
  if (!cssReady) {
    cssReady = Promise.all(['./dock.css', './handscroll.css', './wide.css'].map((file) => new Promise((resolve) => {
      const href = new URL(file, import.meta.url).href;
      if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href)) { resolve(); return; }
      const link = h('link', { rel: 'stylesheet', href });
      link.onload = () => resolve();
      link.onerror = () => { console.warn('[workshop] 国师席样式表没载入', file); resolve(); };
      document.head.append(link);
    })));
  }
  return cssReady;
}

const loadMode = () => { try { const m = localStorage.getItem(MODE_KEY); return PERMS.some((x) => x.id === m) ? m : 'review'; } catch (_err) { return 'review'; } };
const loadDepth = () => { try { const d = localStorage.getItem(DEPTH_KEY); return DEPTHS.some((x) => x.id === d) ? d : ''; } catch (_err) { return ''; } };
const loadDestructive = () => { try { return localStorage.getItem(DESTRUCTIVE_KEY) !== '0'; } catch (_err) { return true; } };
const msg = (err) => String((err && err.message) || err || '未知错误');
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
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

// 一段话起头时的样子：换卷、另起话头，都从这里起
const afresh = () => ({ log: null, met: [], rows: [], ways: [], conversation: null, title: '', request: '', subject: '', asking: null, pendingPlan: null, going: null, autoCont: 0, notes: [], landed: null, recovery: null, owed: null,
  draft: null, base: null, baseIssues: null, lease: null, work: null, atlasLog: [], atlasAt: 0, folio: null, rejected: new Set(), refused: new Set(), fx: [], fxOff: new Set(), doubts: [], whys: [], checked: false,
  told: new Set(), pics: createPictures(), ctx: null, ctxParts: null, usage: null, speed: null });
// 席上的状态挂在工坊 session 上：掩卷再开，对话、没落笔的折子都还在（换了一卷就换那一卷的，见 talks.js）
function stateOf(session) {
  if (!session.agent) session.agent = Object.assign({ mode: loadMode(), destructive: loadDestructive(), depth: loadDepth(), doc: null, book: '', run: null, offDoc: null, charges: [], att: { images: [] }, books: [], fresh: new Set(), talk: null, waking: null, mute: false, dock: null }, afresh());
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
  // 这段对话说的是什么：头一句话。点开是这一卷的旧话；还没说起的，写着有几段旧话（一段也没有就空着，名章已是「国师」）
  const topicText = h('span'), topic = h('button.ag-ti', { type: 'button', onclick: () => { ledger.close(); olds.toggle(); } }, topicText);
  tiao(topic, () => ({ title: st.title || '旧话', text: '这一卷上跟国师说过的，都在里头：翻得出来，接得下去' }));
  const tool = (label, title, run) => h('button', { type: 'button', title, onclick: run }, label);
  const ledgerBtn = tool('改动账', '改动账：国师落过的每一笔，可撤回', () => { olds.close(); ledger.toggle(); });
  // 展：铺满书案；收：铺着的收回右手，在右手的收起来
  const widen = tool('展', '手札铺满书案：旧话、差事单、案头的书摆在两旁（Alt+Enter）', () => wide.toggle());
  const away = tool('收', null, () => { if (!wide.leave()) api.toggleDock?.(); });
  tiao(away, () => (wide.on() ? '手札收回右手，稿本再露出来（Esc）' : '收起国师席'));
  const head = h('header.ag-head', yin('国师', { cls: '.name' }), topic,
    h('div.ag-tools',
      ledgerBtn,
      tool('新话', '另起话头：前面的对话不再带上；案头资料还在', () => newThread()),
      widen, away));
  const latest = h('button.ag-latest', { type: 'button', hidden: true, title: '翻到最末，跟着看', onclick: () => toEnd(true) }, '到最新');
  const logBox = h('div.ag-logbox');
  // 书写笺：版框里头一行眼下在哪，再是附件、笺、一栏家什；框下一行状态
  const focusChip = h('div.ag-focus', { hidden: true });
  const attRow = h('div.ag-att', { hidden: true });
  const input = h('textarea.ag-in', { rows: 2, spellcheck: 'false', placeholder: PH.review,
    oninput: (e) => { calling.typed(e); paintGo(); talks.soon('desk'); },
    oncompositionend: () => calling.typed(),
    onkeydown: (e) => {
      if (calling.onkey(e)) return;
      if (e.key === 'Tab' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); cyclePerm(); return; }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
    },
    // 粘贴截图、复制来的文件：没带着字的才收作附件（连字带图的照常粘字）
    onpaste: (e) => {
      const cd = e.clipboardData, files = picked(cd && cd.files);
      if (files.length && !String(cd.getData('text/plain') || '').trim()) { e.preventDefault(); ingest(files); }
    } });
  // 差事单：要国师办的几件。记在席上，也随卷记在本机
  const jobs = createCharges({ list: () => st.charges, running: () => !!(st.run && st.run.led), goOn: () => goOn(), can: () => !st.run && !st.asking && !st.pendingPlan, mid: () => !!st.recovery,
    keep: (list) => keepCharges(list),
    now: () => scaleNow(), met: (list) => { st.met = st.met.concat(list); }, start: () => (st.run.scale = st.run.scale || scale(st.run.start, atlas)),
    tell: (text, shown) => { const got = agent.steer(text); if (got) { st.run.t.you(shown); toEnd(); } else setStatus('这一句没递进去（这一轮正收尾），等它停了再改单子', 'warn'); return got; },
    send: () => { if (!st.run) submit(); }, leave: () => input.focus(), hints: () => gapsNow(), painted: () => { paintGo(); paintHint(); } });
  const plusBtn = h('button.ag-ib.ag-plus', { type: 'button', 'aria-label': '更多', title: '更多：差事单，问、讲解、审阅、体检，附上资料', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => togglePop('plus', plusBtn) }, icon('plus'));
  const permBtn = h('button.ag-ib.ag-perm', { type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => togglePop('perm', permBtn) });
  const fileIn = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { ingest(picked(fileIn.files)); fileIn.value = ''; } });
  const folderIn = h('input', { type: 'file', webkitdirectory: '', hidden: true, onchange: () => { ingest(picked(folderIn.files)); folderIn.value = ''; } });
  // 附资料的钮，旁边记着案头有几样
  const shelfNum = h('small'), attBtn = h('button.ag-ib.ag-clip', { type: 'button', 'aria-label': '案头资料', title: '案头资料：史书、设定集、地图数据，附上一回，国师随时翻检。文件、文件夹也能直接拖进来，截图能粘贴', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => togglePop('books', attBtn) }, icon('clip'), shelfNum);
  const worldBtns = [['historical', '史实', '史实剧本：国师照史料考据，人物、年代要合史实'], ['fictional', '虚构', '虚构、架空：不拿正史卡人物与年代，校验也不要史实人物的五常']]
    .map(([v, label, tip]) => h('button', { type: 'button', role: 'radio', title: tip, dataset: { v }, onclick: () => setWorldKind(v) }, label));
  const worldSeg = h('div.ag-seg', { role: 'radiogroup', 'aria-label': '世界类型' }, worldBtns);
  const modelTag = h('button.ag-ib.ag-model', { type: 'button', hidden: true, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => togglePop('model', modelTag) }, icon('compass'), h('span', '接模型'));
  const goBtn = h('button.ag-go', { type: 'button', onclick: () => (st.run ? stop() : submit()) });
  // 上下文一圈：悬停说用量、快慢、缓存，点开是「会话上下文」
  const meter = h('button.ag-ib.ag-ring', { type: 'button', hidden: true, 'aria-label': '会话上下文', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => openCtx(meter) }, ringIcon());
  const bar = h('div.ag-cbar', plusBtn, permBtn, attBtn, worldSeg, h('span.ag-sp'), modelTag, meter, goBtn);
  const pop = h('div.ag-pop', { hidden: true, tabindex: '-1' });
  // 名册：笺上照等着落笔的那份草稿（国师刚添的人，接着说起也认得），没有就照眼下的稿子；记事里照眼下的稿子（按下去要翻得到）。动过才重造
  const books = new WeakMap();
  const bookOf = (sc, mark) => { let b = books.get(sc); if (!b || b.mark !== mark) books.set(sc, b = { mark, book: nameBook(sc) }); return b.book; };
  const docBook = () => (st.doc ? bookOf(st.doc.scenario, st.doc.revision) : null);
  const waiting = () => !st.run && !!st.folio && !!st.draft;
  const wetBook = () => (waiting() ? bookOf(st.draft, st.folio) : docBook());
  const calling = createCalling({ input, book: wetBook, sc: () => (waiting() ? st.draft : st.doc.scenario),
    recent: () => visited(), page: () => (api.session && api.session.ui && api.session.ui.key ? api.session.ui.key.get(api.session.ui.chapter) || '' : ''), acts: () => acts(),
    pane: { show: (nodes) => openPop('call', null, nodes), hide: () => { if (popKind === 'call') closePop(); }, shown: () => popKind === 'call' } });
  const easel = createEasel({ st, fill: (text) => fill(text), notice: (...a) => api.notice(...a), moved: (force) => { toEnd(force); talks.soon(); },
    shelve: (said) => { if (st.folio && !spotsOf(st.work, st.rejected) && !st.fx.length) discard(st.folio.t, said); } });
  const maps = mapLibrary(() => (api.session && api.session.book) || '');
  const named = createNamed({ book: docBook, go: (segs) => go(segs), gone: (name) => setStatus(waiting() && wetBook().find(name).some((f) => f.text === name) ? '「' + name + '」还在折子上，落了笔才翻得到' : '稿子里没有「' + name + '」了', 'warn') });
  const pen = (text) => { if (input.value !== text) input.value = text; calling.paint(); paintGo(); talks.soon('desk'); };   // 笺上换成这几个字
  const box = h('div.ag-box', pop, jobs.el, focusChip, attRow, h('div.ag-pad', calling.layer, input), bar);
  const status = h('span.ag-status', { 'aria-live': 'polite' });
  // 没话说的时候，状态那一行写着两样快法，按下去就替人打上
  const keys = h('span.ag-keys', h('button', { type: 'button', title: '点名：从这一卷里挑一个人、一方、一地写上，国师就知道说的是哪一处', onclick: () => calling.open('@') }, h('kbd', '@'), '点名'),
    h('button', { type: 'button', title: '办事：差事单、问、讲解、审阅、体检……写在后面的字归它', onclick: () => calling.open('/') }, h('kbd', '/'), '办事'));
  const pendBtn = h('button.ag-pendbtn', { type: 'button', hidden: true, title: '翻到等你取舍的折子', onclick: () => { uncover(); if (st.folio && st.folio.box) reveal(st.folio.box); } });
  // 跑着的时候，栏下右边小字报着国师写得多快、缓存命中几成；它没来字，就报等了几秒。停了收起，细账在会话上下文里
  const pulse = createPulse();
  const pulseBtn = h('button.ag-pulse', { type: 'button', hidden: true, 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => openCtx(pulseBtn) });
  const srow = h('div.ag-srow', status, keys, pendBtn, pulseBtn);
  const compose = h('div.ag-compose', box, srow, fileIn, folderIn);
  // 平日这一席就是一张手札；满案时左边一册旧话，右边差事单与案上的书
  const zha = h('div.ag-zha', head, logBox, compose), zuo = h('aside.ag-zuo', { hidden: true }), dan = h('div.ag-dan'), bens = h('div.ag-bens', { role: 'group', 'aria-label': '案头的书' }), you = h('aside.ag-you', { hidden: true }, dan, bens);
  const el = h('section.ag', { 'aria-label': '国师席' }, zuo, zha, you);
  const wide = createWide({ el, zha, sides: [zuo, you], root: () => api.el, place, clear() { reader.stow(true); spread.stow(true); },
    seat(on) {
      closePop();
      if (on) { zuo.append(olds.el); dan.append(jobs.el); } else { logBox.append(olds.el); pop.after(jobs.el); }
      olds.pin(on);
      jobs.pin(on);
      if (on) layBooks();
      widen.hidden = topic.disabled = on;
    } });
  const layBooks = () => put(bens, st.books.length ? shelf.tomes() : h('p', '史书、设定、地图数据，拖到案上就成'));
  // 主案自己翻动的（落了笔翻到头一处、折子上来圈出几处）：手札铺着就还铺着
  let quietly = 0;
  const behind = (fn) => { quietly++; try { return fn(); } finally { quietly--; } };
  const spread = createSpread(el, (up) => wide.lay('zhe', up));
  // 翻书：案头的资料在主案上展开，盖着摊开的折子
  const reader = createHandscroll(el, { laid: (up) => wide.lay('shu', up), books: () => st.books, reads: (name) => (tracesIn(st.rows).get(name) || { spans: [] }).spans, status: (...a) => setStatus(...a), home: () => input.focus(),
    quote(name, chapter, text) { if (st.run) { setStatus('国师还在忙：等这一轮停了再请', 'warn'); return; } fill('《' + titleOf(name) + '》' + (chapter && !titleOf(name).endsWith(chapter) ? '「' + chapter + '」' : '') + '写着：「' + text + '」\n', true); setStatus('抄到笺上了：接着写要国师照它做什么'); } });

  const turnTo = (spot, words) => reader.open(spot.name, { ...spot, words });   // 缘由里说的出处：翻到那一段

  let listed = '';
  // 话头存取：随手记进本机，再翻开这一卷就照样摆回来（talks.js 管几时存取，desk.js 管每页装什么）
  const talks = createTalks({ st, mind: () => mindOf(st), pics: () => picsOf(st), draft: () => draftOf(st), files: (left) => filesOf(st, left), standing: () => standingOf(st),
    desk: (left) => deskOf(st, { words: input.value, picks: calling.picks(), pinned, focusOff }, left),
    worth: (left) => st.rows.some((r) => !left || r.t === 'u') || (!left && !!(input.value.trim() || st.fresh.size || st.att.images.length)),
    trouble: (what) => setStatus(what + '（稿子不受牵连）', 'warn'),
    // 旧话那一栏开着的，单子上写着的有变才重摆
    saved: (m) => { const now = [m.id, m.title, m.turns, m.landed, m.state, m.wait].join('\n'); if (now !== listed) { listed = now; olds.refresh(); } } });
  // 卡上按过、写过的都记在那一轮里，跟着存一回
  for (const type of ['click', 'input']) el.addEventListener(type, (e) => { if (e.target !== input) talks.soon('rows', 'desk'); });
  const onAway = () => { if (document.visibilityState === 'hidden') talks.now(); };
  document.addEventListener('visibilitychange', onAway);
  window.addEventListener('pagehide', () => talks.now());

  // 案头资料：附给这一卷的文件、文件夹
  const shelf = createShelf({ st, status: (...a) => setStatus(...a), changed: () => { paintAtt(); if (wide.on()) layBooks(); reader.refresh(); if (popKind === 'books') openPop('books'); }, look: (name) => { closePop(); reader.open(name); },
    laid: () => api.keep?.() });   // 从没存过的卷，附了资料就先留一份：下回翻开，资料才有着落
  // 也能直接拖到席上
  el.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); el.classList.add('drag'); } });
  el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('drag'); });
  el.addEventListener('drop', (e) => {
    el.classList.remove('drag');
    if (!(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length)) return;
    e.preventDefault();
    dropped(e.dataTransfer).then(ingest, (err) => setStatus('拖进来的读不出：' + msg(err), 'warn'));
  });

  let said = '';
  function setStatus(text, tone = '') {
    said = text;
    status.className = 'ag-status' + (tone ? ' ' + tone : '');
    status.title = text || '';
    put(status, text ? [tone === 'busy' ? h('i.ag-ink') : null, h('span', text), tone === 'busy' && st.run ? clock : null] : []);
  }
  // 跑了多久：每秒走一格（读屏不念）
  const clock = h('small.ag-clock', { 'aria-hidden': 'true' });
  let ticking = 0;
  function runClock(on) {
    clearInterval(ticking);
    clock.textContent = '';
    pulseBtn.hidden = true;
    if (!on) return;
    const from = Date.now();
    ticking = setInterval(() => { clock.textContent = ' · ' + spell(Date.now() - from); paintPulse(); }, 1000);
  }
  // 呈印：笺上没字是朱文（空着的框），有字、或单子写好了，是白文（蘸饱了泥）；跑着的时候换成墨色的「停」
  function paintGo() {
    const on = !!st.run, list = jobs.ready();
    press(goBtn, on ? '停' : '呈', on ? { paste: 'mo' } : { style: input.value.trim() || list ? 'bai' : 'zhu' });
    goBtn.classList.toggle('stop', on);
    goBtn.setAttribute('aria-label', on ? '停' : '呈给国师');
    goBtn.title = on ? '让国师停下（没落笔的改动不会落下）' : (list ? '呈给国师：照差事单逐件办' : '呈给国师') + '（Enter；Shift+Enter 换行）';
  }
  const scaleNow = () => scale(st.draft ? snapshot(st.draft) : st.doc.scenario, atlas);   // 差事的验收照眼下这份稿子核
  // 说起别的事了：没办完的搁到一边；办讫、没落笔的，单子上不再写着，草稿里还是它们办的，另记着，落笔时照旧要核
  function aside() {
    st.met = st.met.concat(st.charges.filter(C.unsure));
    return C.setAside(st.charges);
  }
  function keepCharges(list) { if (list !== st.charges) { st.charges = list; saveCharges(fileKey(), list); } jobs.paint(); }
  function paintHint() { input.placeholder = st.run ? (st.run.deaf ? st.run.deaf.join('，') + '再说' : PH.run) : jobs.ready() ? (st.mode === 'plan' ? PH.listPlan : PH.list) : PH[st.mode]; }
  function setRunning(on) {
    el.classList.toggle('running', !!on);
    api.el.classList.toggle('busy', !!on);   // 手札收着的时候，横栏上那方「国师」印照它一明一暗
    paintGo();
    for (const b of worldBtns) b.disabled = !!on;
    runClock(on);
    if (on && popKind === 'plus') closePop();
    paintPerm();
    paintChips();
    if (on) jobs.paint();   // 停下来时不在这里画：自动接着跑的那一回，单子不该闪一下
  }
  // 栏右：接的是哪个模型（没接时写着「接模型」；点开就地接上，接了的可换、可试连）
  function paintModel() {
    const s = modelState();
    modelTag.hidden = !s.loaded;
    if (!s.loaded) return;
    modelTag.classList.toggle('warn', !s.ready);
    modelTag.setAttribute('aria-label', s.label);
    modelTag.title = (depthNow() ? depthOf(st.depth).label + ' · ' : '') + s.tip;
  }
  function paintTopic() {
    topicText.textContent = st.title ? clip(st.title, 40) : '旧话 ' + st.olds + ' 段';
    topic.classList.toggle('none', !st.title);
    topic.hidden = !st.title && !st.olds;
  }
  // 席上换了一卷、重开了席：各处照现状重画
  function paintAll() {
    paintTopic();
    paintPerm();
    paintWorld();
    paintAtt();
    paintMeter();
    paintPend();
    paintModel();
    paintGo();
  }

  // ---------- 权限档：国师能动到哪一步 ----------
  function paintPerm() {
    const p = permOf(st.mode);
    el.dataset.mode = p.id;
    put(permBtn, yin(...MODE_YIN[p.id]), h('span', p.label));
    permBtn.setAttribute('aria-label', '权限档：' + p.label);
    permBtn.title = '国师能动到哪一步：「' + p.label + '」' + p.tip + '（点开可换；笺上按 Shift+Tab 轮换）';
    paintHint();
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
      onclick: () => { setMode(p.id); closePop(); input.focus(); } }, yin(...MODE_YIN[p.id]), h('b', p.label), h('small', p.tip)));
    const chk = h('input.ws-ck', { type: 'checkbox', checked: st.destructive, onchange: () => setDestructive(chk.checked) });
    return [h('header', h('b', '国师能动到哪一步'), h('small', 'Shift+Tab 轮换')), rows,
      h('label.ag-pchk', chk, h('span', '允许删条目、改名（连带改掉引用它的各处）')),
      h('p.ag-pnote', '关着的时候，国师要删、要改名会先来问你。档位与开关都记在本机。')];
  }

  // ---------- 想多深 ----------
  const depthOf = (id) => DEPTHS.find((d) => d.id === id);
  // 选过「细想」，换了个说不通的模型：照常；换回来还是「细想」
  const depthNow = (can = agent.depths()) => (st.depth && !can[st.depth] ? st.depth : '');
  function setDepth(id) {
    st.depth = id;
    try { localStorage.setItem(DEPTH_KEY, id); } catch (_err) { /* 记不下就只这一回 */ }
    paintModel();
  }
  // 模型浮页里的一栏：圈一个。这个模型说不通的圈不了，底下写着缘由
  function depthRow() {
    const words = h('span.ws-tg', { role: 'group', 'aria-label': '国师想多深' }), note = h('p.ag-pnote');
    let was = depthNow();
    function paint() {
      const can = agent.depths(), cur = depthNow(can);
      put(words, DEPTHS.map((d) => h('button' + (d.id === cur ? '.on' + (cur !== was ? '.now' : '') : ''), { type: 'button', 'aria-pressed': String(d.id === cur), disabled: !!can[d.id],
        onclick: () => { setDepth(d.id); paint(); [...words.children].find((b) => b.classList.contains('on')).focus(); } }, d.label)));
      note.textContent = [depthOf(cur).tip, ...DEPTHS.filter((d) => can[d.id]).map((d) => '「' + d.label + '」用不上：' + can[d.id] + '。')].join('');
      was = cur;
    }
    paint();
    return { nodes: [h('header.ag-si', h('b', '思考'), words), note], paint };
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

  // ---------- 附件：图片随下一句交出去就完；文件、文件夹归案头（shelf.js），跟着这一卷 ----------
  function ingest(items) {
    if (!items.length) return;
    if (!st.doc) { setStatus('开卷之后才能附资料', 'warn'); return; }
    if (popKind === 'books') closePop();
    input.focus();   // 附上了，接着写要拿它做什么
    const pics = items.filter((x) => isImage(x.file) && !x.path.includes('/'));
    if (pics.length) hang(pics.map((x) => x.file));
    if (pics.length < items.length) shelf.take(items.filter((x) => !pics.includes(x)));
  }
  function hang(files) {
    const { att } = st;
    let why = '';
    for (const f of files) {
      const no = refuse(att.images.length, f);
      if (no) { why = no; continue; }
      const item = { name: String(f.name || '附件'), loading: true };
      att.images.push(item);
      easel.wash(f).then((r) => Object.assign(item, r), (err) => {
        setStatus('「' + item.name + '」没附上：' + msg(err), 'warn');
        att.images = att.images.filter((x) => x !== item);
      }).then(() => { item.loading = false; paintAtt(); });
    }
    setStatus(why || '附上了：说一句要国师拿它做什么，再呈上', why ? 'warn' : '');
    paintAtt();
  }
  function paintAtt() {
    const pics = st.att.images.map((im) => h('span.ag-chip.img', { title: '「' + im.name + '」随下一句交给国师看' }, im.url ? h('img', { src: im.url, alt: im.name }) : h('small', '读取中'),
      h('button', { type: 'button', title: '不附了', onclick: () => { st.att.images = st.att.images.filter((c) => c !== im); paintAtt(); } }, '×')));
    const chips = shelf.chips().concat(pics), n = shelf.count();
    put(attRow, chips);
    attRow.hidden = !chips.length;
    shelfNum.textContent = n || '';
    attBtn.classList.toggle('has', n > 0);
    talks.soon('desk', 'files');
  }
  const attLoading = () => shelf.busy() || st.att.images.some((i) => i.loading);
  // 交出笺上待发的：新附的资料、图片
  function takeAtt() {
    const images = easel.keep(st.att.images.filter((i) => i.url).map((i) => ({ name: i.name, url: i.url, src: i.src })));
    st.att = { images: [] };
    return { files: shelf.give(), images };
  }

  // ---------- 栏下：待审几处；栏右：上下文一圈（连同生成快慢、缓存命中） ----------
  function paintPend() {
    const n = st.work ? spotsOf(st.work) : 0;
    const m = st.fx.length;
    const show = !!(st.folio && st.draft && (n || m));
    pendBtn.hidden = !show;
    if (!show) return;
    const fxOn = st.fx.filter((f) => !st.fxOff.has(f.id)).length;
    pendBtn.textContent = n ? '待审 ' + spotsOf(st.work, st.rejected) + ' 处' + (fxOn ? ' · 记 ' + fxOn + ' 条' : '') : '待记 ' + fxOn + ' 条';
  }
  function paintMeter() {
    meter.hidden = !st.doc;
    const m = st.ctx && ctxMeter(st.ctx.used, st.ctx.budget), pct = m && m.pct;
    const fg = meter.querySelector('circle.fg');
    if (fg) fg.setAttribute('stroke-dashoffset', (RING * (pct != null ? 1 - pct / 100 : 1)).toFixed(2));
    meter.classList.toggle('warn', pct >= 70 && pct < 85);
    meter.classList.toggle('bad', pct >= 85);
    paintUse();
  }
  // 快慢说成一句：正写着的照收到的字估；写完了的照服务商回报的算；不是边写边收的，只有整次请求的平均
  const speedLine = (sp) => (sp && sp.tps ? (sp.live ? '眼下' : st.run ? '这一轮写着的时候，平均' : '上一轮') + perSec(sp) + ' token' + (sp.whole ? '（整次请求平均下来的，连等着的工夫在内）' : sp.about ? '（照收到的字估的）' : '') : '');
  const cacheLine = (c) => (hitOf(c) ? (c.hit ? '缓存命中 ' + hitOf(c) + '：送去的 ' + kTok(c.of) + ' 里，有 ' + kTok(c.hit) + ' 服务商存着，不必从头读，通常也便宜些' : '缓存还没用上：送去的 ' + kTok(c.of) + ' 都是从头读的') : c && (c.sent || c.mum) ? '缓存：服务商没回报' : '');
  tiao(meter, () => {
    const m = st.ctx && ctxMeter(st.ctx.used, st.ctx.budget);
    return { title: '会话上下文', text: [m ? '用了约 ' + m.text + (m.pct != null ? '（' + m.label + '）' : '') : '这段对话还没跑过', speedLine(st.speed), cacheLine(st.usage),
      m && m.pct >= 70 ? '快装满了：点开' + (worth() ? '可以先把前情压成摘要，或者' : '') + '另起话头' : '点开看每回交给国师的是哪几样；约定、记忆、技能也在里头'].filter(Boolean).join('\n') };
  });
  tiao(pulseBtn, () => {
    const sp = pulse.read(), c = st.run && st.run.cost;
    return { title: sp && sp.idle ? '等服务商回话' : '国师写得多快', text: [sp && sp.idle ? '已有 ' + spell(sp.idle) + '没来字' : '', speedLine(sp), sp && sp.wait >= 1000 ? '每问一回，等头一个字约 ' + spell(sp.wait) : '', cacheLine(c), '点开看这段对话的细账'].filter(Boolean).join('\n') };
  });
  // 跑着的时候：栏下右边那一行小字，与开着的会话上下文，跟着走。头一个字还没来，等了多久左边就写着，不说两遍
  function paintPulse() {
    const run = st.run, now = run && pulse.read(), sp = now && now.wait >= 0 ? now : null, hit = run && hitOf(run.cost);
    if (sp && sp.tps) st.speed = sp;
    pulseBtn.hidden = !sp && !hit;
    put(pulseBtn, sp ? h('span', sp.idle ? '等回话 ' + spell(sp.idle) : [speedOf(sp), h('i', ' token'), '/秒']) : null, hit ? h('span.hit', '缓存 ' + hit) : null);
    if (run) paintUse();
  }
  const paintUse = () => { if (popKind === 'ctx' && using) using.paint(); };

  // ---------- 翻开的小页：权限档、＋、模型、会话上下文（一次只开一张，从版框上沿翻开一折） ----------
  let popKind = '', popOwner = null, using = null;   // popOwner 哪一枚钮开的：亮着它，收了回到它；using 开着的会话上下文
  const POP_OWNER = { plus: plusBtn, perm: permBtn, books: attBtn, model: modelTag, ctx: meter };
  const popBtns = () => [plusBtn, permBtn, attBtn, modelTag, meter, pulseBtn];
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
  // 小页往上长，顶多长到手札的顶：笺高了（差事单摊着、话写得长），留给它的就矮些，里头自己翻
  function fitPop() { const room = box.getBoundingClientRect().top - el.getBoundingClientRect().top; if (room > 0) pop.style.setProperty('--room', Math.floor(room) + 'px'); }
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(() => { if (popKind) fitPop(); }); ro.observe(box); ro.observe(el); }
  // nodes：点名、办事的单子（calling.js 自己摆好的）；光标留在笺上，不亮哪一枚钮
  function openPop(kind, owner, nodes = null) {
    const again = popKind === kind, content = nodes || (kind === 'perm' ? permPane() : kind === 'plus' ? plusPane() : kind === 'books' ? shelf.pane({ file: () => fileIn.click(), folder: () => folderIn.click() }) : kind === 'model' ? modelPane() : kind === 'ctx' ? ctxPane() : null);
    if (!content) return;
    if (!popKind) document.addEventListener('pointerdown', onDocDown, true);
    if (owner || nodes) popOwner = owner;
    else if (popKind !== kind || !popOwner) popOwner = POP_OWNER[kind] || null;   // 同一张重画（删了一条）时仍亮原来那一枚
    popKind = kind;
    for (const b of popBtns()) { const on = b === popOwner; b.classList.toggle('on', on); b.setAttribute('aria-expanded', String(on)); }
    pop.dataset.kind = kind;
    put(pop, content);
    fitPop();
    pop.hidden = false;
    if (!again) pop.scrollTop = 0;   // 从另一张翻过来的，不接着那一张卷到的地方
    if (!again && (kind === 'perm' || kind === 'plus' || kind === 'books')) (pop.querySelector('.ag-prow.on') || pop.querySelector('.ag-prow:not([disabled])'))?.focus();
    else if ((kind === 'ctx' || kind === 'books') && !pop.contains(document.activeElement)) pop.focus();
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
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (popKind) closePop(true); else if (!(reader.holds(e.target) && reader.stow()) && !uncover() && !reader.stow() && !spread.stow() && !wide.leave()) return;   // 键盘在书上的先卷书，开着的账不动
    e.preventDefault(); e.stopPropagation();
  });
  // 席上会办的几样：笺上打「/」全列着，「＋」里列前几样（plus）。写在「/审阅」后面的、按「＋」时笺上写着的，都作它的话（run(话)）。
  // need：没写上话办不了；more：后面可以接着写；off：眼下办不了的缘由
  const words = () => { const a = calling.acting(); return a ? a.words : input.value.trim(); };
  const onFolio = () => (st.folio && st.folio.work.entries.length ? st.folio : null);   // 等着取舍的折子，上头有稿子的改动
  function acts() {
    const none = st.doc ? '' : '先开一卷', off = none || (st.run ? '国师正忙着' : '');
    const quiet = (run) => (w) => { if (w !== input.value.trim()) pen(w); run(); };   // 用不着话的：写着的留在笺上
    const can = agent.depths(), cur = depthNow(can), mute = agent.apiState().ready ? '' : '还没接上模型';
    return [
      { group: '办差', label: '差事单', key: 'chai', brief: '先列清几件，国师逐件办，办讫销一件', plus: true, off, run: quiet(() => jobs.write()) },
      { group: '只读', label: '问', key: 'wen', brief: '把写下的当问题问，查清了作答', plus: true, need: true, more: true, off, run: (w) => runAsk(w) },
      { group: '只读', label: '讲解', key: 'jiang', brief: '处境、矛盾、人物、怎么上手', plus: true, more: true, off, run: (w) => runExplain(w) },
      { group: '只读', label: '审阅', key: 'shen', brief: '挑毛病：平衡、史实、死局、缺口', plus: true, more: true, off, run: (w) => runReview(w) },
      { group: '只读', label: '会审', key: 'hui', brief: '史官、谏官各看一遍这份折子', plus: !!onFolio(), off: off || (onFolio() ? '' : '眼下没有等你取舍的折子'), run: quiet(() => convene()) },
      { group: '只读', label: '体检', key: 'ti', brief: '能不能开局；不连模型，立时就有', plus: true, off, run: quiet(() => runPreflight()) },
      ...PERMS.map((p) => ({ group: '权限', label: p.label, key: { plan: 'ce', review: 'gong', auto: 'fang' }[p.id], brief: p.id === st.mode ? '眼下就是这一档' : p.brief, more: true,
        run: (w) => { setMode(p.id); pen(w); if (w) submit(); else { input.focus(); setStatus('换到「' + p.label + '」：' + p.tip); } } })),
      ...DEPTHS.map((d) => ({ group: '思考', label: d.label, key: d.key, brief: d.id === cur ? '眼下就是这样' : d.brief, more: true, off: mute || can[d.id],
        run: (w) => { setDepth(d.id); pen(w); if (w) submit(); else { input.focus(); setStatus('换到「' + d.label + '」：' + d.tip); } } })),
      ...(agent.loaded() ? agent.skillList() : []).map((x) => ({ group: '技能', label: x.name, key: '', brief: x.whenToUse || x.description, need: true, more: true, off,
        run: (w) => { if (w) { pen('照技能「' + x.name + '」办：' + w); submit(); } else setStatus('写上要办什么，回车就照这套做法办'); } })),
      { group: '席上', label: '案头资料', key: 'zi', brief: '附上文件、文件夹、截图；国师随时翻检', plus: true, off: none, run: quiet(() => openPop('books')) },
      { group: '席上', label: '改动账', key: 'gai', brief: '国师落过的每一笔，可撤回', run: quiet(() => { olds.close(); ledger.toggle(); }) },
      { group: '席上', label: '旧话', key: 'jiu', brief: '这一卷上说过的，翻得出来、接得下去', off: none, run: quiet(() => { ledger.close(); olds.toggle(); }) },
      { group: '席上', label: '会话上下文', key: 'shang', brief: '用了多少；约定、记忆、技能', off: none, run: quiet(() => openCtx(meter)) },
      { group: '席上', label: wide.on() ? '收回右手' : '满案', key: wide.on() ? 'shou' : 'man', brief: wide.on() ? '稿本再露出来' : '手札铺满书案，旧话、差事单、书摆在两旁', off: none, run: quiet(() => wide.toggle()) },
      { group: '席上', label: '新话', key: 'xin', brief: '另起话头，前面的不再带上', off: st.run ? '国师正忙着' : '', run: quiet(() => newThread()) }
    ];
  }
  // ＋：差事单、只读的几样、案头资料
  function plusPane() {
    const rows = (group) => acts().filter((a) => a.plus && a.group === group).map((a) => h('button.ag-prow.dot', { type: 'button', role: 'menuitem', disabled: !!a.off, onclick: () => { const w = words(); closePop(); a.run(w); } }, h('i'), h('b', a.label), h('small', a.brief)));
    return [rows('办差'), h('header', h('b', '只读，不动稿子'), h('small', '笺上的字作问题或侧重')), rows('只读'), h('header', h('b', '资料')), rows('席上')];
  }
  function ctxPane() {
    using = contextPane(st, { done: () => openPop('ctx'), status: setStatus, thread: () => { closePop(); newThread(); }, books: () => openPop('books'), pack, worth });
    return using.nodes;
  }
  // 模型：对话的（agent/connect.js）、画图的（agent/painter.js），接的是哪个、换一个、试一下
  function modelPane() {
    paintModel();   // 典章里刚换过的，钮上也跟着换
    const deep = depthRow();
    const pane = connectPane({ leave: () => closePop(), say: setStatus, depth: depthNow, tried: deep.paint, saved: (s) => {
      paintModel();
      closePop();
      setStatus('接上了：' + (s.model || '模型') + (input.value.trim() ? '。再按「呈」就交出去' : ''));
      input.focus();
    } });
    return [h('header', h('b', pane.title), pane.note ? h('small', clip(pane.note, 30)) : null), ...pane.nodes, agent.apiState().ready ? deep.nodes : null, ...painterPane().nodes];
  }
  // ---------- 卷与对话流 ----------
  function attachLog() {
    if (!st.log) st.log = h('div.ag-log', { onscroll: () => { riding = follow(); latest.hidden = riding || !st.run; } });
    put(logBox, st.log, latest, ledger.el, wide.on() ? null : olds.el);
    // 席心照现状重画：问候随时辰，起手的事随稿子
    st.log.querySelector(':scope > .ag-empty')?.remove();
    if (!st.log.childElementCount) welcome();
    st.log.scrollTop = st.log.scrollHeight;
  }
  function setDoc(doc) {
    if (doc === st.doc && st.log) { attachLog(); paintAll(); paintFocus(); if (st.owed) waked = rouse(); return; }
    cut();
    talks.leave();   // 原来那一卷说到哪儿、笺上写了什么，记下
    wide.leave(true);
    reader.forget();
    spread.stow(true);
    st.offDoc?.();
    easel.halt();
    pinned = null;
    focusOff = false;
    Object.assign(st, afresh(), { doc, book: doc ? api.session.book || doc.id : '', offDoc: null, att: { images: [] }, waking: null, mute: false, olds: 0 });
    shelf.open();
    st.charges = doc ? loadCharges(fileKey()) : [];
    jobs.reset();
    calling.keep([]);
    pen('');
    strokes.reset();
    byHand.reset();
    if (doc) {
      // 你撤销、重做国师的那几笔：下一句告诉国师（以当前稿为准，别当撤掉的还在）
      st.offDoc = doc.on('change', (c) => {
        if (c.entry && c.entry.kind === 'guoshi' && (c.kind === 'undo' || c.kind === 'redo')) {
          st.notes.push((c.kind === 'undo' ? '撤销了「' : '又恢复了「') + c.entry.label + '」那一笔');
          talks.soon('desk');
          if (said === LANDED) setStatus('');
        }
        strokes.follow(c);
        byHand.follow(c);
        easel.follow();
        paintFocus();
        paintWorld();
      });
    }
    attachLog();
    paintAll();
    paintFocus();
    setRunning(false);
    setStatus(doc ? '' : '开卷之后，国师才能动手。');
    uncover();
    if (doc) waked = wake();
  }
  const follow = () => st.log && st.log.scrollHeight - st.log.scrollTop - st.log.clientHeight < 80;
  let riding = true;   // 跟着往下滚：人往上翻着看，就不拽回来
  const toEnd = (force) => { if (st.log && (force || riding)) { st.log.scrollTop = st.log.scrollHeight; riding = true; latest.hidden = true; } };
  // 席换了宽窄：眼前看着的那一行还在原处，键盘在哪一格还在哪一格。铺开时键盘原不在席上的，落到笺上
  function place(on) {
    const { log } = st, had = document.activeElement, held = had && el.contains(had) ? had : null, end = !log || riding, rect = (x) => x.getBoundingClientRect(), top = log ? rect(log).top : 0;
    if (held && jobs.el.contains(held)) held.blur();   // 正写着的一件，先记下
    let at = log, next = log;
    while (!end && next && (at === log || rect(at).top < top)) { next = [...at.children].find((x) => rect(x).bottom > top + 1); at = next || at; }   // 顶头那一样，层层往里找到露着的那一行
    const box = !end && rect(at), cut = box && top - box.top;   // 这一样在顶上露出、或离顶还有多少
    return () => {
      if (end) toEnd(true); else { const b = rect(at); log.scrollTop += b.top - rect(log).top + (cut > 0 ? b.height * cut / box.height : cut); }
      if (held) held.focus({ preventScroll: true });
      if (held ? document.activeElement !== held : on) input.focus({ preventScroll: true });
    };
  }
  // 书写笺长高、缩回（单子翻开、字写多了）：原本跟到末尾的，还停在末尾
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (st.log && !st.log.querySelector(':scope > .ag-empty')) toEnd(); }).observe(logBox);
  // 一轮收尾：把结果的开头翻到眼前（折子的落笔一栏贴在席底，不必往下找）
  const reveal = (node) => {
    if (!st.log || !node || !node.isConnected) return;
    const top = node.getBoundingClientRect().top - st.log.getBoundingClientRect().top + st.log.scrollTop - 10;
    st.log.scrollTop = Math.max(0, Math.min(top, st.log.scrollHeight));
  };

  // 点开一样叠着的，底下露不全：往上让一让，点的那一行不出席顶
  el.addEventListener('click', (e) => {
    const d = e.target.closest && e.target.closest('summary') && e.target.closest('summary').parentElement;
    if (d && st.log && st.log.contains(d)) requestAnimationFrame(() => {
      const a = d.getBoundingClientRect(), b = st.log.getBoundingClientRect();
      if (d.open && a.bottom > b.bottom - 8) st.log.scrollTop += Math.min(a.bottom - b.bottom, a.top - b.top) + 8;
    });
  });

  // ---------- 席心：还没说话时一封八行笺 ----------
  const greeting = () => { const hr = new Date().getHours(); return hr < 5 ? '夜深了' : hr < 9 ? '早' : hr < 11 ? '上午好' : hr < 13 ? '午安' : hr < 18 ? '下午好' : '晚上好'; };
  let startsBox = null, startsKey = '', startsText = '';
  function welcome() {
    const sc = st.doc && st.doc.scenario;
    startsBox = sc ? h('div.ag-starts') : null;
    startsKey = startsText = '';
    st.log.append(h('div.ag-empty', h('section.ag-letter', h('header', h('h3', '国师在此'), yin('天命', { style: 'zhu' })),
      h('p', h('span', sc ? greeting() + '，想查什么、改什么？' : '开卷之后，国师才能动手。')), startsBox)));
    paintChips();
  }
  // 头一句话（或头一轮回话）上席，席心的问候就收起
  const clearEmpty = () => { const e = st.log && st.log.querySelector(':scope > .ag-empty'); if (e) { e.remove(); startsBox = null; } };
  // 按过的钮跟着折子收走了，键盘没有着落：落回笺上，接着就能说。正拿着别处的不抢
  const home = () => { if (!document.activeElement || document.activeElement === document.body) input.focus({ preventScroll: true }); };
  // 替人把话拟在笺上。笺上原有的字换掉了，Ctrl+Z 找得回来
  function fill(text, append) {
    input.focus();
    typeIn(input, append && input.value ? input.value.replace(/\s+$/, '') + '\n' + text : text);
  }
  // ---------- 起手的事：随所在的章换的两三样在前，再是常备的几样（一共至多七行，别的在 ＋ 里） ----------
  // 要模型动手的先把话拟在笺上（看过、改过再呈）；体检、审阅、讲解直接做
  const STOCK = [
    { label: '列一张差事单', tip: '要办的几件一行写一件，国师照单逐件办，办讫一件销一件', run: () => jobs.write() },
    { label: '体检', tip: '不连模型：看这一卷能不能开局', run: () => runPreflight() },
    { label: '补齐缺失字段', text: '找出游戏运行时必需、这一卷却缺着的字段，逐一补齐，让它完整可玩；改完自查一遍。' },
    { label: '添三位人物', text: '给主角所在的一方添 3 个人物：要有籍贯、官职、派系与小传，合乎这一卷的年代。' },
    { label: '生成人物立绘', text: '照「人物立绘生成规范」给主角与两三位核心人物画立绘：先读各自的人设再画，已有立绘的不动。' },
    { label: '审阅出报告', tip: '只读巡查：平衡、史实、可玩性、缺口（笺上的字作侧重）', run: () => runReview(words()) },
    { label: '讲解剧本', tip: '请国师把这一卷讲一遍：处境、矛盾、人物、上手', run: () => runExplain(words()) }
  ];
  // 章里给的与常备的意思相同时，常备的那枚不再出
  const SAME = { '讲讲这一卷': '讲解剧本', '看看还缺什么': '补齐缺失字段' };
  const STARTS = 7;
  function paintChips() {
    if (!startsBox || !startsBox.isConnected || !st.doc) return;
    const chapter = (api.session && api.session.ui && api.session.ui.chapter) || '';
    const key = st.doc.revision + '|' + chapter + '|' + (st.run ? 1 : 0);
    if (key === startsKey) return;
    startsKey = key;
    const asks = chapterAsks(st.doc.scenario, chapter);
    const told = new Set(asks.map((a) => SAME[a.label] || a.label));
    const lines = asks.map((a) => [a, () => pickSugg(a)]).concat(STOCK.filter((x) => !told.has(x.label)).map((x) => [x, () => (x.run ? x.run() : pickStock(x))])).slice(0, STARTS);
    // 稿子动了、话没变的，原样不动：重写一遍，每改一笔席心就闪一下
    const text = JSON.stringify([!!st.run, lines]);
    if (text === startsText) return;
    startsText = text;
    put(startsBox, lines.map(([x, run]) => h('button', { type: 'button', title: x.tip || x.text, disabled: !!st.run, onclick: run }, h('span', upright(x.label)))));
  }
  // 这一卷还缺着的（各章查出来的），写单子时好往上添；稿子动过才重查
  let gaps = { doc: null, rev: 0, list: [] };
  function gapsNow() {
    const d = st.doc;
    if (d && (gaps.doc !== d || gaps.rev !== d.revision)) gaps = { doc: d, rev: d.revision, list: CHAPTERS.flatMap((ch) => chapterAsks(d.scenario, ch.id)).filter((a) => a.found) };
    return d ? gaps.list : [];
  }
  function pickStock(x) {
    fill(x.text, false);
    setStatus('话拟在笺上了：看过、改过再呈');
  }
  function pickSugg(a) {
    if (a.kind === 'explain') { runExplain(words()); return; }
    if (a.pin && st.doc) { pinned = { path: format(a.pin), label: pathLabel(st.doc.scenario, a.pin) }; focusOff = false; }
    fill(a.text, false);
    paintFocus();
    setStatus('话拟在笺上了：看过、改过再呈');
  }
  // ---------- 记着的话 ----------
  // 这段话说过什么，依先后记在 st.rows：你的一句 { t: 'u', at, text, picks 点名挑过的几处, files: [{ name, size }], pics 附的是图几 }，
  // 国师的一轮见 turn.js。席上都是照它画的——当场说的，日后翻出来的，走同一条路。
  const slipOf = (r) => userSlip(named.dress(r.text, r.picks), { files: r.files, pics: r.pics.map((n) => easel.face(n)),
    again: () => { if (st.run) { setStatus('国师还在忙：等这一轮停了再请', 'warn'); return; } calling.keep(r.picks); fill(r.text, false); } });
  const turnOf = (rec, scene, charge) => createTurn(rec, { scene: () => scene || (st.doc && st.doc.scenario), moved: () => toEnd(), named, draw, charge, look: (at) => reader.open(at.name, at) });
  function slip(o) {
    clearEmpty();
    if (st.landed) { st.landed.quiet(); st.landed = null; }   // 上一笔落下时给的「接下来」，接着说了就收掉
    if (!st.title) { st.title = clip(o.title || o.shown, 120); paintTopic(); }
    const rec = { t: 'u', at: Date.now(), text: o.shown, picks: o.picks || [], files: shelves(o.fresh || []).map((x) => ({ name: x.name, size: amount(x) })), pics: (o.images || []).map((im) => im.n) };
    st.rows.push(rec);
    st.log.append(slipOf(rec));
    toEnd(true);
  }
  // 把记着的一段话照样画出来 → 记着的一轮 → 画它的那一头（turn.js）。换了一天的隔一道日子，末了一道写着上回说到什么时候。
  // 话长的先画末了一截，要看前头的再画（还等着人定夺的，总在画出来的里头）
  const dayMark = (text) => h('div.ag-day', h('span', text));
  const waits = (x) => x.k === 'folio' || (!x.over && /^(?:plan|ask|remon)$/.test(x.k));
  function recall(rows) {
    const turns = new Map();
    st.rows = rows;
    if (!rows.length) return turns;
    clearEmpty();
    const held = rows.findIndex((r) => r.t === 'g' && r.res.some(waits)), last = rows[rows.length - 1];
    let top = Math.max(0, Math.min(rows.length - RECENT, held < 0 ? rows.length : held));
    if (top && rows[top].t === 'g') top--;   // 一问一答不拆开
    const lay = (r, i) => {
      const t = r.t === 'g' ? turnOf(r) : null, el = t ? t.el : slipOf(r), day = dayOf(r.at);
      if (t) turns.set(r, t);
      el.classList.add('past');
      return (i ? dayOf(rows[i - 1].at) !== day : day !== '今天') ? [dayMark(day), el] : [el];
    };
    const more = h('button.ag-earlier', { type: 'button', onclick: () => {
      const from = Math.max(0, top - RECENT), at = more.nextSibling, y = at.getBoundingClientRect().top;
      for (let i = from; i < top; i++) for (const x of lay(rows[i], i)) at.before(x);
      top = from;
      label();
      st.log.scrollTop += at.getBoundingClientRect().top - y;   // 眼前看着的还在原处
    } });
    const label = () => { more.hidden = !top; more.textContent = '前面还有 ' + Math.max(1, rows.slice(0, top).filter((r) => r.t === 'u').length) + ' 轮话'; };
    label();
    st.log.append(more, ...rows.slice(top).flatMap((r, i) => lay(r, top + i)), dayMark(whenText(last.at + (last.spent || 0)) + ' 说到这里'));
    return turns;
  }

  // ---------- 翻开一卷：上回说到一半的话，照原样摆回来 ----------
  // 只是摆回来：不问模型，也不动稿子一个字
  let waked = Promise.resolve();
  // which：旧话里挑的那一段；不说，就是这一卷末了说的那一段
  async function wake(which = '') {
    const me = st.waking = {}, bad = (what, err) => { console.warn('[workshop] ' + what, err); setStatus(what + '：' + msg(err), 'warn'); };
    let got = null;
    el.classList.add('waking');
    try { got = await (which ? talks.read(which) : talks.last(st.book)); }
    catch (err) { if (st.waking === me) bad('上回说的话没翻出来', err); }
    if (st.waking === me) { st.waking = null; if (which && !got) setStatus('这一段话已不在了', 'warn'); } else got = null;   // 其间换了卷、另起了话头，就不必摆了
    if (!st.waking) el.classList.remove('waking');
    try { if (got) await seat(got); }
    catch (err) { bad('上回说的话没摆全', err); }
    talks.soon('desk');
    tally();
  }
  async function seat(got) {
    const { talk, meta, rows, desk, draft } = got, last = rows[rows.length - 1];
    st.talk = talk;
    seatDesk(st, got);
    if (last && last.spent === null) last.spent = Math.max(0, meta.at - last.at);   // 做到一半就断了的
    if (desk.pen) {   // 笺上已写着字的，接在它后头
      calling.keep(desk.pen.picks.concat(calling.picks()));
      pen([desk.pen.words, input.value].filter(Boolean).join('\n'));
      ({ pinned, focusOff } = desk.pen);
    }
    if (desk.done && desk.done.length) keepCharges(C.redo(st.charges, desk.done));
    if (got.mind && !st.notes.includes(LATER)) st.notes.push(LATER);
    const turns = recall(rows), own = [...turns.values()].filter((t) => DOES.test(t.rec.kind));
    let folio = null;
    for (const t of turns.values()) for (const x of t.rec.res.filter(waits)) {
      if (x.k === 'folio') folio = { t, x };
      else if (x.k === 'plan') st.pendingPlan = { t, listed: desk.listed, card: t.at(x) };
      else st.asking = t.at(x);
    }
    paintAll();
    paintFocus();
    jobs.paint();
    toEnd(true);
    if (!draft && !desk.run) return;
    st.owed = { draft, folio, run: desk.run, turn: desk.run ? turns.get(last) : own[own.length - 1] };
    await rouse();
  }
  // 草稿要等国师就了座才重做得出来；没就座的，先照原样存着，下回呈话时再来
  async function rouse() {
    try { await agent.ensure(); } catch (err) { setStatus('国师没就座，上回没落的改动先存着：' + msg(err), 'warn'); return; }
    await shelf.ready();   // 缘由里说的是案头哪一份，得先摆上案才认得
    await frame();
    remake();
  }
  // 上回的草稿照记着的重做出来，并在眼下的稿子上。等着取舍的，折子摆回原处；做到一半就断了的，照「没做完」收拾
  function remake() {
    if (!st.owed || !st.doc) return;
    const { draft: d, folio: was, run, turn } = st.owed;
    let lost = '';
    st.owed = null;
    if (d) {
      startDraft();
      const clash = refill(st, d), sc = st.doc.scenario, name = (x) => (x.type === 'atlas' ? labelOf(null, x) : pathLabel(sc, relocate(sc, x.at)));
      if (!clash) lost = '没落的改动没带回来：舆图上的几笔与别的缠在一处，其中有你后来动过的。';
      else if (clash.length) lost = '有 ' + clash.length + ' 处你后来动过，没带回来：' + clashes(clash, name) + '。';
      if (lost) st.notes.push('你的草稿里，' + (clash ? '有 ' + clash.length + ' 处作者后来动过，没并进来：' + clashes(clash, name) : '先前的改动都没并进来') + '。以当前稿为准');
    }
    if (was) {
      const work = layOut(st.base, snapshot(st.draft), st.atlasLog);
      if (work.entries.length || st.fx.length) {
        const v = work.entries.length ? verdictNow() : null;
        folio(was.t, work, v, d.folio.label, { x: was.x, off: new Set(d.folio.off), fxOff: d.folio.fxOff, note: lost });
        setStatus(standing(v));
        showNew();
        reveal(was.t.el);
      } else { was.t.swap(was.x, { k: 'dim', text: lost || '这份折子上的改动，稿子上都已经有了。' }); clearDraft(); }
    } else if (lost) { if (turn) turn.show({ k: 'dim', text: lost }); else setStatus(lost, 'warn'); }
    if (run && turn) settle(turn, CLOSED, run);
    talks.soon();
  }
  // 记着的一处（align.js 的 posOf）→ 翻过去的动作。末一格还空着的，翻到它该在的地方；那一条已不在稿上了 → null
  // 席头：还没说起的，写着有几段旧话
  async function tally() {
    const { book } = st, n = await talks.olds().then((list) => list.length, () => 0);
    if (st.book === book) { st.olds = n; paintTopic(); }
  }
  function seek(pos, name) {
    const find = () => { const segs = relocate(st.doc.scenario, pos), k = pos.segs[segs.length]; return segs.length === pos.segs.length ? segs : segs.length === pos.segs.length - 1 && typeof k === 'string' ? segs.concat(k) : null; };
    return find() ? () => { const segs = find(); if (segs) go(segs); else setStatus('「' + name + '」不在稿上了', 'warn'); } : null;
  }
  // 「没做完」「没跑成」的卡上给的几枚钮，那份折子放弃了、或接着动手做别的了，就过了时：席上的收掉，旧话里的不给
  const stale = (t) => t.rec.mark === 'dropped' || st.rows.slice(st.rows.indexOf(t.rec) + 1).some((r) => r.t === 'g' && DOES.test(r.kind));
  const offer = (c) => { st.ways.push(c); return c; };
  function hush() { for (const c of st.ways) c.quiet(); st.ways = []; }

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
    // 头一个圈：这一句带不带眼下所在；固定：翻到别处也带着这一处；松开：回到随主案走
    const carry = h('button.ag-here', { type: 'button', 'aria-pressed': String(!focusOff),
      title: focusOff ? '这一句不带眼下所在：点一下再带上' : '随话带上「' + f.label + '」，国师就知道你说的是哪儿：点一下，这一句不带',
      onclick: () => { focusOff = !focusOff; if (focusOff) pinned = null; paintFocus(); } }, h('i'), h('span', focusOff ? '这一句不带眼下所在' : (pinned ? '固定在 ' : '眼下在 ') + f.label));
    const pin = focusOff ? null : pinned
      ? h('button', { type: 'button', title: '松开：随主案翻到哪就带哪', onclick: () => { pinned = null; paintFocus(); } }, '松开')
      : f.path ? h('button', { type: 'button', title: '固定：翻到别处也带着这一处', onclick: () => { pinned = { path: f.path, label: f.label }; paintFocus(); } }, '固定') : null;
    put(focusChip, carry, pin);
  }
  function editorContext() {
    if (focusOff) return '';
    const f = focusNow();
    return f ? f.text : '';
  }

  // 开一轮：题头、步子、正写着的字、结果（怎么摆见 turn.js）。scene：步子里提到的东西照哪一份稿子称呼；led：照差事单走的一轮
  function newTurn(kind, label, scene, led) {
    uncover();
    clearEmpty();
    let own = [];   // 只读的几样、拟计划，国师自己列的步骤不上单子，只在步子里起题头
    const rec = freshTurn(kind, label), t = turnOf(rec, scene, led ? jobs.follow : (todos) => { const r = C.follow(own, todos); own = r.list; return r; });
    st.rows.push(rec);
    st.log.append(t.el);
    toEnd(true);
    return t;
  }

  // ---------- 跑一轮 ----------
  // o：{ kind: 'edit'|'plan'|'execute'|'continue'|'resume'|'review'|'qa'|'explain', request, shown（用户笺上的字，空则不出笺）,
  //      title（话题、账上的名目，缺省取原话）,
  //      charge：这一回照差事单办（'all' 连先前搁下的一并捡起） }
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
    const asked = !ro && !!st.asking, led = !ro && !planOnly;
    if (asked) { st.asking.settle('接着说了'); st.asking = null; }
    if (o.shown) slip(o);
    if (!ro) {
      hush();
      // 接着上一轮的草稿改。问策只读，从现在的稿子看起；批了计划也从现在的稿子动手（问策那份草稿没动过，作者其间可能改了稿）
      const reuse = continuing && !!st.draft && !planOnly && o.kind !== 'execute';
      if (st.folio && st.draft) supersede(st.folio, reuse ? '这份折子没落笔，国师接着在它上面改' : '这份折子没落笔，作废了：这一轮从现在的稿子起手', reuse);
      if (st.pendingPlan) dropPlan(planOnly ? '计划改过了，见下一份' : '计划没批，作罢');
      if (!continuing) { st.conversation = null; st.recovery = null; st.told = new Set(); st.pics.told = new Set(); st.ctx = null; st.ctxParts = null; paintMeter(); }
      if (!reuse) {   // 从现在的稿子起手：先前那份草稿里办讫的，不算数了
        if (st.charges.some(C.unsure)) keepCharges(C.again(st.charges));
        startDraft();
      }
    }
    if (o.kind !== 'continue' && o.kind !== 'resume') st.autoCont = 0;
    if (o.kind === 'edit' || o.kind === 'plan') { st.request = o.request; st.subject = o.title || ''; }
    const draft = ro ? agent.makeDraft(doc.scenario) : st.draft;
    // 案头资料：新附的把开头、章目跟在话后；早就有、这段对话里国师还没见过名目的报个名目（只读的几样各自一段，名目都报）
    const told = ro ? new Set() : st.told;
    const fresh = o.fresh || [];
    const known = st.books.filter((b) => !told.has(b.name) && !fresh.includes(b));
    // 差事单：照单办的、接着上一轮办的、答它请教的，算这一回的；说的是别的事，没办完的先搁着
    const charges = led ? (o.charge || chain || asked ? C.takeUp(st.charges, o.charge === 'all') : aside()) : null;
    const seeds = led ? C.seedsOf(charges) : [];
    const order = o.request + (seeds.length && o.kind !== 'resume' ? '\n' + C.orderNote(charges, scaleNow()) : '');
    const words = order + calledIn(order, draft, o.picks), news = easel.news(o.images || [], ro ? new Set() : st.pics.told), request = introduce(words, fresh, known) + news;
    if (!ro) for (const b of st.books) st.told.add(b.name);
    const t = newTurn(o.kind, ro ? ro.label : planOnly ? '问策' : o.kind === 'execute' ? '按计划执行' : o.kind === 'continue' || o.kind === 'resume' ? '接着做' : '动手', draft, led);
    const run = { t, doc, led, draft, start: led ? snapshot(draft) : null, asked: askedOf(o), cost: null }, why = led ? noteWhys(st.whys, run.start, st.request) : null;
    pulse.begin(agent.apiState().model);
    t.ask = o;
    st.run = run;
    st.going = null;
    setRunning(true);
    if (led) jobs.begin(charges, o.kind === 'resume');
    if (seeds.length) t.charged({ began: [C.nowOf(C.liveOf(charges))] });
    if (o.begun) o.begun();
    const doing = ro ? ro.busy : planOnly ? '国师在拟计划，不动稿子' : '国师在动手';
    setStatus(doing, 'busy');
    t.wait();
    talks.soon();
    api.keep?.();   // 从没存过的卷，说上话就先留一份：下回翻开，话才有着落
    const live = () => st.run === run && st.doc === doc && !disposed;
    const opts = Object.assign(runFlags(o.kind), composeOpts({ destructive: st.destructive, worldKind: worldKindOf(doc.scenario), depth: depthNow(), images: o.images || [], win: agent.windowOf() }), {
      userWords: introduce(words, [], known.concat(fresh)) + news,   // 压前情时逐字留的：说过的话、附了哪几份。附件的正文不跟着留，要用再查
      editorContext: o.context != null ? o.context : editorContext(),
      exemplars: ro || planOnly ? '' : agent.exemplars(doc.scenario),
      stream: true,
      onDelta: (ev) => { if (live()) { pulse.hear(ev); t.delta(ev); } },
      onUsage: (u) => {
        if (!live()) return;
        run.cost = tallied(run.cost, u);
        st.usage = tallied(st.usage, u);
        pulse.told(u);
        paintPulse();
      },
      onStep: (step) => {
        if (!live()) { agent.abort(); return; }
        t.step(step);
        if (step.name === 'readAttachment') reader.heard();
        if (led && stepKind(step.name) === 'write') { st.whys = why(step, snapshot(draft)); jobs.look(); }   // 动了稿子：为什么动的，记着；验收到哪了，跟着数
        talks.soon('tail');
        if (!ro && step.name === 'flagUncertain' && step.input) st.doubts = st.doubts.filter((u) => u.path !== step.input.path).concat({ path: step.input.path, reason: step.input.reason });
        if (!ro && step.tokensUsed) { st.ctx = { used: step.tokensUsed, budget: step.budget || 0 }; paintMeter(); }
        if (said !== doing) setStatus(doing, 'busy');
      },
      onText: (text) => { if (live()) { t.say(text); talks.soon('tail'); } }
    });
    if (continuing && st.conversation) opts.priorConversation = st.conversation;
    if (seeds.length) opts.initialTodos = seeds;
    if (!ro) {   // 问一句、审阅不接对话，听不到；留着给下一句
      const notes = [byHand.tell(!doc.isLeaseCurrent(st.lease, true))].concat(st.notes, easel.used()).filter(Boolean);
      st.notes = [];
      if (notes.length) opts.stateNotes = notes;
    }
    if (agent.webReady()) opts.webAsk = (req) => (live() ? askWeb(t, req) : Promise.resolve(false));
    opts.pictures = easel.port(t, { draft, auto: st.mode === 'auto' });
    opts.maps = maps;
    opts.books = shelf.port;
    opts.whys = true;   // 每一笔为什么这样改，折子上写着
    if (led) opts.goals = { report: (todos) => (live() ? jobs.report(todos) : { todos, back: [], notes: [] }), recheck: () => (live() ? jobs.recheck() : []) };   // 说办讫了的，照草稿核过才算
    if (o.kind === 'resume' && st.recovery && agent.canResume(st.recovery.state, draft)) opts.resumeState = st.recovery.state;
    // 一步做完，对话与草稿正对得齐：抄下这时候的样子。断在半路的（关了席、关了程序），从这里接着
    const from = opts.resumeState ? st.atlasAt : st.atlasLog.length;
    if (!ro) opts.onRound = (r) => {
      if (!live()) return;
      Object.assign(run, { mind: r.conversation.slice(), at: snapshot(draft), log: st.atlasLog.slice(0, from).concat(r.atlasWrites), fx: mergeEffects(st.fx, r.sideEffects) });
      talks.soon('tail', 'mind', 'desk', 'pics', 'draft');
    };
    let res = null, error = null;
    try { res = await agent.run(draft, request, opts); }
    catch (err) { error = err; res = err && err.partial ? err.partial : null; }
    if (st.run !== run) return;    // 掩卷、换卷：这一轮作罢
    const m = (res && res.metrics) || {}, sp = pulse.read();
    if (sp && sp.tps) st.speed = { ...sp, live: false };
    else if (m.outputTokens > 0 && m.requestElapsedMs > 0) st.speed = { tps: m.outputTokens * 1000 / m.requestElapsedMs, about: true, whole: true };
    st.run = null;
    talks.soon();
    setRunning(false);
    latest.hidden = true;
    t.close(run.cost && { ...run.cost, speed: st.speed });   // 这一轮自己的账，跟着这一轮存
    if (disposed || st.doc !== doc) return;
    if (!ro && res) {
      if (Array.isArray(res.conversation) && res.conversation.length) st.conversation = res.conversation;
      st.recovery = res.resumeState ? { state: res.resumeState, request: o.request } : null;
      // 这份草稿上经舆图引擎写过哪几批：各轮首尾相接；从断处续上的一轮，内核把前半截也一并交回，换掉前半截
      if (!opts.resumeState) st.atlasAt = st.atlasLog.length;
      st.atlasLog = st.atlasLog.slice(0, st.atlasAt).concat(res.atlasWrites || []);
      if (st.draft) st.fx = mergeEffects(st.fx, res.sideEffects);   // 想记下的跟着这份草稿：落笔才存，放弃就不存
      if ((res.historyChecks || []).length) st.checked = true;
      if (res.tokensBreakdown) st.ctxParts = res.tokensBreakdown;
      if (typeof res.tokensUsed === 'number' && res.tokensUsed > 0) st.ctx = { used: res.tokensUsed, budget: (st.ctx && st.ctx.budget) || 0 };
    }
    paintMeter();
    if (!error && led && goesOn(t, res)) return;
    if (led) jobs.end(); else jobs.paint();
    if (led && st.met.length && st.draft) st.met = recheck(scaleNow(), []).met.filter(C.unsure);   // 后来照你的话又改过、不再合的，是改了主意，不算差着
    if (error) { renderError(t, error, o); reveal(t.el); return; }
    settle(t, res, o);
  }

  // 压前情：前头的来往压成一篇摘要，人说过的话逐字留着，往后每一问少送许多。草稿、折子都不动。对话还短的、停在半路等着接的，不必压
  const worth = () => !!st.conversation && !st.recovery && !!st.ctxParts && st.ctxParts.conversation >= 16000;
  async function pack() {
    const doc = st.doc;
    if (!doc || st.run || !(await ready()) || st.doc !== doc || st.run || disposed) return;
    closePop(true);
    const ctl = new AbortController(), draft = st.draft || snapshot(doc.scenario), t = newTurn('pack', '压前情', draft, false);
    const run = { t, doc, draft, cost: null, halt: () => { ctl.abort(); return true; }, deaf: ['国师在压前情', '压完'], torn: '没压完。' + UNPACKED };
    pulse.begin(agent.apiState().model);
    st.run = run;
    setRunning(true);
    setStatus('国师在压前情', 'busy');
    t.wait();
    toEnd(true);
    let got;
    try { got = await agent.pack(st.conversation, draft, { signal: ctl.signal, onUsage: (u) => { run.cost = tallied(run.cost, u); st.usage = tallied(st.usage, u); } }); }
    catch (err) { got = { detail: ctl.signal.aborted ? '' : faultOf(err).title }; }
    if (st.run !== run) return;
    st.run = null;
    setRunning(false);
    t.close(run.cost);
    if (got.ok) {
      const spared = got.tokensBefore - got.tokensAfter;
      Object.assign(st, { conversation: got.conversation, ctx: { ...st.ctx, used: Math.max(0, st.ctx.used - spared) }, ctxParts: { ...st.ctxParts, conversation: got.tokensAfter, contextSource: 'estimate' } });
      t.show({ k: 'packed', from: got.tokensBefore, to: got.tokensAfter, text: got.summary });
    } else t.show({ k: 'dim', text: (ctl.signal.aborted ? '停下了，没压。' : '没压成：' + (NOPACK[got.reason] || got.detail) + '。') + UNPACKED });
    setStatus(st.folio ? '等你取舍' : '');
    paintMeter();
    jobs.paint();
    talks.soon();
    reveal(t.el);
  }

  // 会审：另请史官、谏官，各从头看一遍折子上取着的几处，照这样落下以后的稿子看。两位互不通气，也不接国师的对话；只读，稿子、折子都不动。
  // who：请哪几位（一位没批成的，单请那一位）
  async function convene(who = Object.keys(OFFICIALS)) {
    const doc = st.doc, f = onFolio();
    if (busy('等这一轮停了再请') || !doc || !f || !(await ready())) return;
    if (st.doc !== doc || st.folio !== f || st.run || disposed) return;
    const take = (i) => !f.off.has(i), signs = marksOf(f.work), plan = tryLand(f), sc = plan.next ? snapshot(plan.next) : snapshot(st.draft);
    const seat = (pos) => { const segs = pos ? relocate(sc, pos) : []; return pos && segs.length === pos.segs.length ? format(segs) : ''; };
    const { text, cited, items } = changesOf(chaptersOf(groupsOf(f.work)), { take, at: seat, sign: (i) => signs[i], doubts: doubtsOf(st.doubts, st.draft) });
    if (!items.length) { setStatus('一处都没取，没有可审的', 'warn'); return; }
    closePop();
    const facts = f.t.rec.res.find((x) => x.k === 'facts'), shaky = facts ? facts.list.filter((y) => y.verdict && y.verdict !== '确信') : [];
    const x = { k: 'jury', by: who.map((id) => ({ who: id, state: 'busy', last: '', summary: '', why: '', notes: [] })), landed: false, shut: false };
    const names = who.map((id) => OFFICIALS[id].name).join('、'), t = newTurn('jury', '会审', sc, false), card = t.show(x);
    const run = { t, doc, draft: sc, cost: null, stopped: false, halt: () => { run.stopped = true; return agent.abort(); }, deaf: [names + '在看折子', '批完'] };
    st.run = run;
    pulse.begin(agent.apiState().model);
    setRunning(true);
    setStatus(names + '在看折子', 'busy');
    toEnd(true);
    const live = () => st.run === run && st.doc === doc && !disposed, rows = register(sc);
    const pathOf = (said) => { const segs = locate(sc, said, rows); return segs ? format(segs) : ''; };
    const spend = (u) => { if (!live()) return; run.cost = tallied(run.cost, u); st.usage = tallied(st.usage, u); paintPulse(); };
    async function read(b) {
      const O = OFFICIALS[b.who], history = b.who === 'history';
      const asked = st.request + (history && cited ? '\n\n【国师写明了出处的】翻到那一处对一对：原文是不是这样说的，有没有看错、引错、张冠李戴' : '') + (history && shaky.length ? '\n\n【国师自己核过、把握不足的史实，请着重查证】\n' + shaky.map((y) => '· ' + y.claim + (y.note ? '（' + y.note + '）' : '')).join('\n') : '');
      const opts = Object.assign(composeOpts({ worldKind: worldKindOf(sc), depth: depthNow(), win: agent.windowOf() }), { reviewOnly: true, reviewFocus: b.who, reviewChanges: text, toolPacks: O.packs, stream: true, maxIterations: 24, maps, books: shelf.port, onUsage: spend,
        onStep: (step) => { if (!live()) return; if (stepKind(step.name) !== 'note' && !SILENT.has(step.name)) { b.last = stepLabel(step, sc); card.paint(b); } } });
      if (history && agent.webReady()) opts.webAsk = (req) => (live() ? askWeb(t, req) : Promise.resolve(false));
      let res = null, err = null;
      try { res = await agent.run(agent.makeDraft(sc), introduce(asked, [], st.books), opts); } catch (e) { err = e; }
      if (!live()) return;
      if (res && res.review) Object.assign(b, { state: 'done', summary: res.review.summary, notes: notesOf(res.review, items, pathOf) });
      else Object.assign(b, { state: run.stopped ? 'cut' : 'fail', why: err ? faultOf(err).title : '没交批语就停了（' + (STOP_CN[res.stopReason] || res.stopReason) + '）' });
      card.paint(b);
      hangNotes();
      talks.soon('tail');
    }
    await Promise.all(x.by.map(read));
    if (st.run !== run) return;
    st.run = null;
    setRunning(false);
    t.close(run.cost);
    const n = x.by.reduce((a, b) => a + b.notes.length, 0), over = x.by.every((b) => b.state === 'done');
    setStatus(!over ? '' : n ? '批了 ' + n + ' 条：要改的勾着，交给国师' : names + '看过了，没有要改的');
    jobs.paint();
    talks.soon();
    reveal(t.el);
  }
  // 批语挂到折子上说到的那几件底下
  const hangNotes = () => { if (st.folio) st.folio.sheet.hang(juries.marks(st.folio.work)); };

  // 没做完而这一轮确有实改的，自动接着做：轮数用完了就接着跑；单子没办完而这段话装满了，另起一段，草稿照旧，把余下的几件重新交代。
  // 至多三回；单子长的，至多一件一回
  function goesOn(t, res) {
    const live = C.liveOf(st.charges), left = C.openOf(live), most = Math.max(3, live.length);
    const full = res.stopReason === 'tokenBudget' && left.length > 0;
    if (res.finished || !(full || res.stopReason === 'maxIterations') || !(res.progress && res.progress.changedWrites > 0) || st.autoCont >= most) return false;
    st.autoCont++;
    t.show({ k: 'dim', text: (full ? '这段话装满了，另起一段接着办' : '这一回的轮数用完了，已有实改，接着' + (left.length ? '办' : '做')) + (left.length ? '余下的 ' + left.length + ' 件' : '') + '（第 ' + st.autoCont + ' 回，至多 ' + most + ' 回）……' });
    if (full) { st.conversation = null; st.recovery = null; st.told = new Set(); st.pics.told = new Set(); }
    const request = full ? '前一段话装满了，这是接着办的后半截：草稿里已有前面做好的改动，不必重做。原话是：\n' + st.request + '\n\n' + C.orderText(st.charges) : CONTINUE;
    const next = st.going = { t, led: true, asked: { kind: 'continue', request } };
    setTimeout(() => { if (st.going === next) runTurn(next.asked); }, 60);
    return true;
  }
  function settle(t, res, o) {
    settleInner(t, res, o);
    easel.rest(t);
    named.walk(t.res, wetBook());
    reveal(t.el);
  }
  // 等人定夺的一张卡：定了，或人另说了别的，就不再能点
  function hold(t, x) { st.asking = t.show(x); jobs.paint(); }
  const heldOf = (res) => (res.clarification ? askOf(res.clarification) : res.remonstrance ? { k: 'remon', concern: res.remonstrance.concern, severity: res.remonstrance.severity, suggestion: res.remonstrance.suggestion } : null);
  function settleInner(t, res, o) {
    const why = STOP_CN[res.stopReason] || res.stopReason || '';
    if (o.kind === 'review') { renderReview(t, res); return; }
    if (o.kind === 'qa') { renderAnswer(t, res, why); return; }
    if (o.kind === 'explain') { renderExplain(t, res, why); return; }
    const held = heldOf(res);
    if (held) { hold(t, held); setStatus(held.k === 'ask' ? '国师有几点想先问清楚' : '国师有话要说：照建议改、仍照原来的，或换个要求'); return; }
    if (res.plan) { renderPlan(t, res.plan, !!o.charge); setStatus('计划拟好了：批了就照着做，想改就直接说'); return; }
    if (o.kind === 'plan') { t.show({ k: 'dim', text: '问策停下了（' + why + '），没拟出可批的计划，稿子没动。' }); setStatus(''); return; }
    if (!res.finished) { renderIncomplete(t, res, o); return; }
    renderFinished(t, res);
  }

  async function ready() {
    await waked;
    await shelf.ready();
    try { await agent.ensure(); }
    catch (err) { setStatus('国师没就座：' + msg(err), 'warn'); return false; }
    remake();
    paintModel();
    if (agent.apiState().ready) return true;
    setStatus('还没接模型：先接上，再呈', 'warn');
    openPop('model');
    return false;
  }

  // ---------- 草稿 ----------
  // 底本是稿子此刻的样子，草稿与它共页（model/settle.js）：国师写到哪一层才誊哪一层，多大的卷都是当场就有
  function startDraft() {
    st.base = st.doc.snapshot();
    st.draft = agent.makeDraft(st.base);
    st.baseIssues = null;
    st.lease = st.doc.lease();
    st.work = null;
    st.atlasLog = []; st.atlasAt = 0;
    st.rejected = new Set();
    st.folio = null;
    st.recovery = null;
    st.fx = [];
    st.fxOff = new Set();
    st.doubts = [];
    st.whys = [];
    st.checked = false;
    st.met = [];
  }
  // 等批的计划作罢：那张计划的钮换成一句话
  function dropPlan(note) {
    const p = st.pendingPlan;
    st.pendingPlan = null;
    if (p) { p.card.settle(note); jobs.paint(); }
  }
  function clearDraft() {
    unmark(st.folio);
    st.draft = null; st.base = null; st.baseIssues = null; st.lease = null; st.work = null; st.folio = null; st.recovery = null;
    st.atlasLog = []; st.atlasAt = 0;
    st.rejected = new Set(); st.refused = new Set();
    st.fx = []; st.fxOff = new Set();
    st.doubts = []; st.checked = false; st.met = [];
    paintPend();
    jobs.paint();
    talks.soon();
  }
  function baseIssues() {
    if (!st.baseIssues && st.base) st.baseIssues = agent.issuesOf(st.base);
    return st.baseIssues;
  }

  // ---------- 结果 ----------
  function summaryBlock(t, res) {
    if (res.summary) t.show({ k: 'sum', text: res.summary });
    const facts = (res.historyChecks || []).filter((f) => f && f.claim), sug = (res.suggestedConventions || []).filter(Boolean).slice(0, 5);
    if (facts.length) t.show({ k: 'facts', list: facts.map(({ claim, verdict, note }) => ({ claim, verdict, note })) });
    if (sug.length) t.show({ k: 'conv', list: sug, kept: [] });
  }

  function renderFinished(t, res) {
    summaryBlock(t, res);
    const work = layOut(st.base, snapshot(st.draft), st.atlasLog), n = spotsOf(work);
    if (!n) {
      t.show({ k: 'dim', text: easel.loose(t) ? '中意' + (easel.loose(t) > 1 ? '哪张' : '的话') + '，点一下就放进稿子。' : res.completion && res.completion.status === 'unchanged' ? '看过了，稿子不用动。' : '这一轮没改稿子。' });
      if (st.fx.length) {
        folio(t, work, null, '');
        setStatus('国师想记下 ' + st.fx.length + ' 条，记不记你定');
        return;
      }
      clearDraft();
      setStatus('');
      return;
    }
    const v = verdictNow();
    folio(t, work, v, '');
    setStatus(standing(v));   // 几处，右边「待审」写着
    if (st.mode === 'auto' && res.completion && /^(completed|unchanged)$/.test(res.completion.status)) {
      // 记下的记忆、技能存在本机，Ctrl+Z 撤不回：放行只替你落稿子，碰到要记下的就停下等你过目
      if (st.fx.length) put(st.folio.note, h('p.ag-dim', '放行没自动落笔：国师还想记下 ' + st.fx.length + ' 条记忆或技能，这类存下了 Ctrl+Z 撤不回，等你过目。'));
      else if (v.clean) { commit(t); return; }
      else put(st.folio.note, h('p.ag-dim', '放行没自动落笔：这次改动带来了新问题，草稿留着等你看。'));
    }
    showNew();
  }

  // 这份草稿带来的问题（与落笔时的拦截同一口径，见 commit.js）
  const verdictNow = () => verdictOf(st.base, st.draft, baseIssues());
  const standing = (v) => (v && v.blocking.length ? '带来 ' + v.blocking.length + ' 样新问题，会拦住落笔' : '等你取舍');
  // 取舍变了：照眼下这样落会带来什么，重说一遍。攒一攒再算，别跟着每一枚勾算
  const choiceOf = (f) => [...f.off].sort((a, b) => a - b).join();
  const tryLand = (f) => planCommit(st.doc.scenario, f.work, (_d, i) => !f.off.has(i));
  function rejudge(f) {
    clearTimeout(f.wait);
    if (f.v && f.judged !== choiceOf(f)) f.wait = setTimeout(() => { if (st.folio === f && !f.landing && !disposed) judge(f, tryLand(f)); }, 300);
  }
  function judge(f, plan) {
    if (plan.reason === 'conflict') return;
    const n = f.v.blocking.length;
    f.judged = choiceOf(f);
    f.v = Object.assign(foretell(plan, st.doc.isLeaseCurrent(st.lease, true) ? baseIssues() : agent.issuesOf(st.doc.scenario)),   // 你手改过的，那几处的提示不算在国师头上
      { due: plan.next ? recheck(scale(plan.next, atlas)).back : [] });
    f.verdict.paint(f.v, spotsOf(f.work, f.off) > 1);
    if (f.v.blocking.length !== n && !st.run) setStatus(standing(f.v));
  }
  // 这份草稿里办讫了的差事，照一份稿子的秤（proof.js scale）再核一遍：取舍过、手改过的，未必还办得足。→ { list 单子, met 单子收了的, back 差着的几件 }
  function recheck(on, list = st.charges) {
    const a = C.recheck(list, on, C.unsure), b = C.recheck(st.met, on, C.unsure);
    return { list: a.list, met: b.list, back: b.back.concat(a.back) };
  }
  // 落下以后没办足、单子已收了的几件：捡回单子上接着办
  function makeUp(short) {
    if (st.run) return;
    keepCharges(C.halt(short.filter((x) => !st.charges.some((y) => y.id === x.id))).concat(st.charges));
    goOn();
  }
  // 替人找出惹事的几处舍掉。找的当口改了取舍、另说了话、落了笔，就不找了
  async function weed(f) {
    const was = choiceOf(f), still = () => st.folio === f && !st.run && !f.landing && !disposed && choiceOf(f) === was;
    let at = 0;
    f.verdict.busy();
    const got = await seekTrouble(st.doc.scenario, f.work, (_d, i) => !f.off.has(i), f.v.blocking, async () => { if (performance.now() - at > 60) { await frame(); at = performance.now(); } return still(); });
    if (!got || !got.kept.length) f.verdict.paint(f.v, true);
    if (!got) return;
    if (got.kept.length) {
      f.sheet.drop(got.drop.flat());
      judge(f, tryLand(f));
    }
    const names = got.drop.slice(0, 4).map((u) => labelOf(f.work, f.work.entries[u[0]])).join('、') + (got.drop.length > 4 ? ' 等 ' + got.drop.length + ' 处' : '');
    put(f.note, h('p.ag-dim', got.kept.length ? '替你舍掉了 ' + names + '，余下 ' + spotsOf(f.work, f.off) + ' 处。' : '取着的几处，单拎哪一处都落不下：请国师修吧。'));
    reveal(f.note);
  }

  let folios = 0;   // 上过几份折子：图上圈着的是哪一份，凭这个认
  // 改动折子：一处一处取舍（怎么画见 sheet.js）；v 为空：稿子没改，只有国师想记下的。
  // 接着上一份草稿改的，折子是两轮合在一处的：上一份里舍掉的，还是老样子的仍旧舍着。
  // was：翻回来的旧话里那一份 { x 摆在哪一样上, off 舍掉的（记认，见 desk.js）, fxOff, note 有几处没带回来 }
  function folio(t, work, v, label, was = null) {
    st.work = annotate(work, st.whys, { cite: citer(st.books, tracesIn(st.rows)), asked: st.request });
    const refused = work.whole ? new Set() : st.refused, out = was ? (x) => was.off.has(hashOf(signOf(x))) : (x) => refused.has(signOf(x));
    st.rejected = new Set((was ? was.off : refused).size ? work.entries.flatMap((x, i) => (out(x) ? [i] : [])) : []);   // 舍掉的：在 work.entries 里的第几处
    st.refused = new Set();
    st.fxOff = new Set(was ? was.fxOff : []);
    const kept = spotsOf(work) - spotsOf(work, st.rejected), note = was ? was.note : kept ? '上一份折子里舍掉的 ' + kept + ' 处还在，仍旧替你舍着。' : '';
    const verdict = v && createVerdict(v, spotsOf(work, st.rejected) > 1, { sc: st.draft || st.doc.scenario, onfix: (text) => fill(text), onweed: work.whole ? null : () => weed(f) });
    // 舆图上的几笔：点「看」，图上一齐圈出来（没落的比「现在｜落下后」；落了的 f.see 换成「落前｜落后」，见 commit）
    const f = { t, item: was ? was.x : { k: 'folio' }, work, id: 'folio:' + (++folios), v, verdict, judged: '', label, checked: st.checked, off: st.rejected, find: (key) => ring(f.sheet.find(key)) };
    const doubts = doubtsOf(st.doubts, st.draft), live = () => st.work === work && !!st.doc && st.doc.isLeaseCurrent(st.lease);
    const marks = api.map ? pendingMarks({ id: f.id, work, off: f.off, lease: st.lease, doc: () => st.doc, live,
      clash: (c) => c.note || CLASH[c.why] || '', find: f.find, take: (key, on) => f.sheet.take([key], on) }) : null;
    // 稿本上的几处：朱笔写在各自那一格底下，勾与折子上的是同一枚
    if (work.entries.length) f.yi = createOnPage({ work, off: f.off, doubts, turn: turnTo, doc: () => st.doc, live, take: (idxs, on) => f.sheet.take(idxs, on) });
    if (marks) Object.assign(f, { field: marks.field, see: (keys, quiet) => onMap(marks, keys, quiet) });
    const sheet = f.sheet = createSheet({ work, fx: effectRows(st.fx), off: f.off, fxOff: st.fxOff, doubts, turn: turnTo, verdict: verdict && verdict.el, applyLabel: label, look: (row, many) => look(f, row, many), spread: Object.assign({}, spread, { open: (leaf) => wide.hold(() => { reader.stow(true); spread.open(leaf); }) }),
      circle: marks && ((idxs) => f.see(idxs)), point: marks && ((idxs) => api.map.point(f.id, idxs)), onpaint: () => { paintPend(); talks.soon('draft'); rejudge(f); if (marks) api.map.retake(f.id); if (f.yi && api.session.yi === f.yi) { f.yi.touch(); api.paintChrome(); } }, oncommit: () => commit(t), onjury: () => convene(), ondiscard: () => discard(t) });
    if (was) t.swap(f.item, { k: 'folio' }, () => ({ el: sheet.el })); else t.show(f.item, sheet.el);
    Object.assign(f, { box: sheet.el, acts: sheet.acts, note: sheet.note, reset: sheet.reset });
    st.folio = f;
    juries.weigh(work);
    hangNotes();
    if (note) put(sheet.note, h('p.ag-dim', note));
    paintPend();
    toEnd();
  }
  const onMap = (marks, keys, quiet) => { const show = () => api.map.show(marks, keys, quiet); return quiet ? behind(show) : show(); };
  // 折子上来：稿本上的几处写上朱字；舆图正摆着、手上没在画没在写的，改到的几处当场圈出来
  function showNew() {
    const f = st.folio;
    if (f && f.yi) onPage(f.yi);
    if (f && f.see && api.map.free(f.field)) f.see(null, true);
  }
  // 稿本上的朱字换成这一份（null：抹去）。quiet：跟着就要重画的，这里不画
  function onPage(yi, quiet = false) {
    if ((api.session.yi || null) === yi) return;
    api.session.yi = yi;
    if (quiet || disposed) return;
    api.paintChrome();
    api.renderMain();
    if (yi) { api.el.classList.add('ws-xie'); setTimeout(() => api.el.classList.remove('ws-xie'), 900); }   // 头一回写上去的：一笔笔现出来；往后翻页就不演了
  }

  // 折子不作数了：图上的圈、稿上的朱字都抹去
  function unmark(f) {
    if (f && f.see) api.map.hide(f.id);
    if (f && f.yi && api.session.yi === f.yi) onPage(null);
  }

  // 折子上的一处在主案上是哪儿 → 翻过去的动作；找不着 → null。没落的，翻到稿本上朱笔写着它的那一格；
  // 落了的凭它是谁在现稿里找（其间增删过别的条目也翻得对）
  function look(f, row, many = false) {
    const find = () => {
      const seat = f.yi && f.yi.seat(row.idx), pos = row.type === 'removed' ? row.hunk.at : row.hunk.to;
      if (seat || !st.doc) return seat || null;
      const segs = relocate(st.doc.scenario, pos);
      return segs.length === pos.segs.length ? placeOf(segs) : null;
    };
    return find() ? () => { const to = find(); if (to) api.navigate(many ? Object.assign(to, { touched: true }) : to); else setStatus('「' + row.label + '」不在稿上', 'warn'); } : null;
  }
  const go = (segs) => api.navigate(placeOf(segs));

  // 折子定了（落了、放弃了、作废了）：原处换成 next 这一样，折子折在它底下（make(那份折子) → { el, … }）
  function fold(f, next, make) {
    f.sheet.settle();
    unmark(f);
    return f.t.swap(f.item, next, make);
  }
  // 没落的收成一行话。改了些什么另记一份（记法同改动账）：日后翻出来，那份折子还点得开
  const shelve = (f, text) => fold(f, { k: 'shelved', text, row: f.work.entries.length ? ledgerEntry(f.work.base, f.work.draft, f.work, f.work.entries) : null }, (box) => ({ el: shelved(text, box) }));
  // keep：国师接着在这份草稿上改，舍掉的几处记着
  function supersede(f, text, keep = false) {
    if (!f) return;
    st.refused = new Set(keep && st.work ? [...st.rejected].map((i) => signOf(st.work.entries[i])) : []);
    if (!keep) juries.shut();
    shelve(f, text);
    if (st.folio === f) st.folio = null;
    paintPend();
  }

  // ---------- 落笔 ----------
  const CLASH = { changed: '手改过', gone: '不在了', taken: '已有同一条', unsafe: '键名不收' };
  // 没落成、没撤成的几处怎么说：人物「甲」· 头衔（手改过）
  const clashes = (list, label) => list.slice(0, 4).map(({ hunk, why, note }) => label(hunk) + (note || CLASH[why] ? '（' + (note || CLASH[why]) + '）' : '')).join('、') + (list.length > 4 ? ' 等 ' + list.length + ' 处' : '');
  // 有几处落不下：和手改冲突的、离不开没取的那几处的、舆图不收的，各说各的缘故，各给出路
  function clashBox(t, f, conflicts) {
    const work = st.work, name = (d) => labelOf(work, d), chips = [];
    const part = (whys, title) => { const list = conflicts.filter((c) => whys.includes(c.why)); return list.length ? [h('b', title), h('p', clashes(list, name))] : null; };
    const has = (...whys) => conflicts.some((c) => whys.includes(c.why));
    const chip = (label, title, run) => chips.push(h('button', { type: 'button', title, onclick: () => { if (!st.run && st.folio === f) run(); } }, label));
    const more = spotsOf(work, new Set([...st.rejected, ...conflicts.map((c) => work.entries.indexOf(c.hunk))]));   // 除开这几处，还有几处要落
    if (has('tied')) chip('连同没取的一起取', '折子上的每一处都取，再落', () => { f.sheet.all(true); commit(t); });
    if (more > 0 && !work.whole) chip('舍掉这几处，落其余 ' + more + ' 处', '这几处不要了，别的照落', () => { f.sheet.drop(conflicts.map((c) => work.entries.indexOf(c.hunk))); commit(t); });
    if (has('changed', 'gone', 'taken', 'unsafe', 'atlas')) {
      chip('按现在的稿子重做', '这份折子作废，国师照现在的稿子重来', () => { clearDraft(); supersede(f, '按现在的稿子重做'); runTurn({ kind: 'edit', request: st.request || CONTINUE, shown: '（按现在的稿子重做）' + clip(st.request, 40) }); });
    }
    return h('div.ag-val.bad', part(['changed', 'gone', 'taken', 'unsafe'], '和你的手改冲突：国师干活期间这几处被改过，一处都没落'),
      part(['tied'], '这几处离不开没取的那几处，一处都没落'), part(['atlas'], '舆图不收这几笔，一处都没落'), h('div.ag-chips', chips));
  }
  async function commit(t) {
    const doc = st.doc;
    const f = st.folio;
    if (!doc || !st.draft || !st.work || !f || f.t !== t) return;
    if (!doc.isLeaseCurrent(st.lease)) { setStatus('卷已经换了，这份草稿落不下去', 'warn'); return; }
    const take = (_d, i) => !st.rejected.has(i);
    const fx = st.fx.filter((x) => !st.fxOff.has(x.id));
    const restore = (note) => { f.landing = false; f.reset(); put(f.note, note || null); reveal(f.note); };
    if (!st.work.entries.some(take)) {
      if (!fx.length) { setStatus('一处都没取，没落笔'); return; }
      // 稿子一处不动，只存要记下的
      const r = landEffects(fx);
      if (!r.ok) { restore(h('p.ag-dim', '没存上：' + r.error + '（一条都没存，本机原样）')); return; }
      shelve(f, '记下了 ' + r.committed + ' 条，稿子没动');
      t.mark('applied');
      clearDraft();
      api.notice('国师记下了 ' + r.committed + ' 条', 'ok');
      setStatus('记下了。接着说，就在同一段对话里');
      home();
      return;
    }
    f.landing = true;
    put(f.acts, h('small.ag-dim', h('i.ag-ink'), '正在落笔……'));
    await frame();
    let plan;
    try { plan = planCommit(doc.scenario, st.work, take); } catch (err) { restore(h('p.ag-dim', '没落成：' + msg(err))); return; }
    if (plan.reason === 'conflict') { restore(clashBox(t, f, plan.conflicts)); return; }
    if (!plan.ok || f.judged !== choiceOf(f)) judge(f, plan);
    if (!plan.ok) {   // 缘故折子底下写着，翻到那儿，不重说
      restore(null);
      ring(f.verdict.el);
      setStatus('没落：这 ' + f.v.blocking.length + ' 样新问题还在', 'warn');
      return;
    }
    const { next, accepted, fix } = plan, work = st.work;
    const label = '国师：' + clip(st.subject || st.request || '改动', 24);
    const before = doc.snapshot();   // 落笔之前的那一份：记账要拿它比
    // 主案上正看着国师要添的一条：落下去，还看着它
    const now = (api.focus && api.focus()) || {}, held = now.fresh ? accepted.find((d) => '+' + work.entries.indexOf(d) === now.fresh) : null;
    let entry;
    onPage(null, true);
    try {
      entry = doc.replaceKeys(next, plan.keys, label, { kind: 'guoshi' });
    } catch (err) {
      onPage(f.yi, true);
      restore(h('p.ag-dim', '没落成：' + msg(err)));
      return;
    }
    const n = spotsOf(work, st.rejected), skipped = spotsOf(work) - n;
    // 动过舆图的：「看」从此比的是落笔前后。图上正圈着这份折子的，圈抹去，图停在原处——已是落下后的样子
    const seen = !!f.see && api.map.shows(f.id), mapped = !!f.see && accepted.some((d) => d.type === 'atlas');
    if (seen) api.map.settle(f.id);
    if (f.see) f.see = async (keys, quiet) => {
      const at = await strokes.facesAt(entry.id);
      if (at) onMap(landedMarks({ id: f.id, work, keep: (key) => !f.off.has(key), undone: at.undone, faces: at.faces, find: f.find }), keys, quiet);
      else if (!quiet) setStatus('这一笔没记上账，图上摆不出它落笔前的样子', 'warn');
    };
    // 稿子落下了，再存要记下的；存不上不回退稿子，说清楚，可再存一次
    const fxr = fx.length ? landEffects(fx) : null;
    // 动了谁、各在哪儿：点名翻得过去
    const seat = (x) => { const segs = x.to ? relocate(doc.scenario, x.to) : []; return segs.length && segs.length === x.to.segs.length ? segs : null; };
    const who = touchedBy(work, take).map((x) => Object.assign(x, { segs: seat(x), run: ledger.goer(x.to, x.name) }));
    const warn = f.v ? readIssues(st.draft, f.v.warn).map((x) => issueLine(x)) : [];
    const next3 = nextAsks(doc.scenario, who, { historical: worldKindOf(doc.scenario) !== 'fictional', checked: f.checked });
    const { list: left, met, back: due } = recheck(scale(doc.scenario, atlas)), short = C.openOf(met);
    const steps = (short.length ? [{ label: '补足差着的 ' + short.length + ' 件', tip: due.map(dueLine).join('\n'), run: () => makeUp(short) }] : []).concat(warn.length ? [{ label: '修掉带来的 ' + warn.length + ' 条提示', tip: warn.slice(0, 6).join('\n'), run: () => fill(fixBrief(warn)) }] : []).concat(next3.map((a) => ({ label: a.label, tip: a.found || a.text, run: () => pickSugg(a) }))).slice(0, 3);
    const item = { k: 'landed', id: null, n, maps: mapped, due: due.map(dueLine), who: who.map(({ op, name, noun, to }) => ({ op, name, noun, to })),
      extras: [skipped ? '没要的 ' + skipped + ' 处留在外面' : '', fix.fixed || fix.dropped ? '顺手修好 ' + fix.fixed + ' 条格式不对的条目' + (fix.dropped ? '，丢了 ' + fix.dropped + ' 条读不懂的' : '') : ''].filter(Boolean),
      fx: !fxr ? '' : fxr.ok ? '另记下 ' + fxr.committed + ' 条，撤回稿子时它们留着' : fx.length + ' 条记忆或技能没存上：' + fxr.error };
    const row = Object.assign({ fileKey: fileKey(), fileLabel: String(doc.scenario.name || ''), request: st.request || '', title: label }, ledgerEntry(before, doc.scenario, work, accepted));
    st.landed = strokes.land(entry.id, row, (onback, onagain) => fold(f, item, (box) => landedOf(f.item, onback, onagain, { who, folio: box, onmap: mapped ? () => f.see(null) : null, next: steps, tail: fxr && !fxr.ok ? fxFail(fx, f.item) : null })),
      (id) => { f.item.id = id; talks.soon('rows'); });
    t.mark('applied');
    juries.landed();
    keepCharges(C.sure(C.halt(left), entry.id));   // 没办足的退回待办
    clearDraft();
    api.notice('国师的改动已落笔 ' + n + ' 处', 'ok');
    setStatus(LANDED);
    // 主案翻到折子上头一处；眼下开着的正是动到的一处，就不挪；人正在图上绘着、染着，也不挪。头一处在图上的、图正摆着的，改到的几处一齐圈出来
    const here = ((api.focus && api.focus()) || {}).path, there = who.filter((x) => x.segs), kept = held ? relocate(doc.scenario, held.to) : [];
    try {
      behind(() => {
        if (kept.length && kept.length === held.to.segs.length) go(kept);
        else if (seen || api.map?.busy()) { /* 图停在原处 */ }
        else if (mapped && (api.map.free(f.field) || (there[0] || {}).top === f.field)) f.see(null, true);
        else if (!there.length) go(accepted[0].at.segs.slice(0, 1));
        else if (!there.some((x) => format(x.segs) === here)) go(there[0].segs);
      });
    } catch (_err) { /* 翻不过去不碍事 */ }
    if (f.yi) dry(api.el, accepted.filter((d) => d.type !== 'atlas' && d.type !== 'removed').map((d) => ({ path: format(relocate(doc.scenario, d.to)), item: !!d.item })));
    home();
    talks.now();
    api.keep?.();   // 落了的随手暂存一份：话里写着落了，稿子上就得有
  }
  // 落了的短笺：x 是记着的那一份（见 commit 的 item），o：当场的几样（动了谁、折子、图上看、接下来……）
  const landedOf = (x, onback, onagain, o) => landedCard(Object.assign({ n: x.n, due: x.due, extras: x.extras, onback: () => { if (!busy()) onback(); }, onagain: () => { if (!busy()) onagain(); } }, o, { tail: o.tail || (x.fx ? h('small', x.fx) : null) }));
  // 旧话里落过的一笔：动了谁照眼下的稿子认；撤没撤、撤不撤得回，照账
  function landedPast(x) {
    const make = (onback, onagain) => landedOf(x, onback, onagain, { who: x.who.map((w) => Object.assign({ run: ledger.goer(w.to, w.name) }, w)), folio: x.id ? (box) => ledger.unfold(box, x.id) : null,
      onmap: x.id && x.maps && api.map ? async (fold) => { const see = await fold.draw(); if (see) see(); else fold.open = true; } : null });
    if (x.id) return strokes.adopt(x.id, make);
    const card = make(() => {}, () => {});
    card.set({ undone: false, lost: true });
    return card;
  }
  // 稿子落了、要记下的没存上：说缘由，给「再存一次」（稿子不回退）。x：记着这一笔的那一份，存上了跟着改口
  function fxFail(fx, x) {
    const box = h('small.ag-fxfail');
    const again = h('button.ag-link', { type: 'button', onclick: () => {
      const r = landEffects(fx);
      x.fx = r.ok ? '另记下 ' + r.committed + ' 条' : fx.length + ' 条还是没存上：' + r.error;
      box.classList.toggle('ag-fxfail', !r.ok);
      put(box, r.ok ? x.fx : [x.fx + ' ', again]);
    } }, '再存一次');
    put(box, x.fx + ' ', again);
    return box;
  }
  // instead：不是不要，是你另拿了主意（换用别的一张图）
  function discard(t, instead = '') {
    const f = st.folio;
    if (!f || f.t !== t) return;
    if (!instead) keepCharges(C.again(st.charges));   // 单子上还有没办完的：这一份里办讫的那几件也一并没了，都重新算
    shelve(f, instead || '这一轮的改动放弃了，稿子没动');
    juries.shut();
    t.mark('dropped');
    hush();
    clearDraft();
    setStatus(instead ? '' : '放弃了。接着说，国师从现在的稿子起手');
    home();
  }

  function fileKey() {
    return 'ws:' + (api.session.book || (st.doc && st.doc.id) || 'draft');
  }
  const byHand = createByHand();
  const strokes = createStrokes({ doc: () => st.doc, fileKey, label: () => String((st.doc && st.doc.scenario.name) || ''), status: setStatus, confirm: (x) => api.confirm(x), notice: (...a) => api.notice(...a), told: (text) => st.notes.push(text), onchange: () => { ledger.refresh(); api.map?.recheck(); keepCharges(C.stand(st.charges, strokes.undone)); },
    said: (conflicts) => clip(clashes(conflicts, (x) => pathLabel(st.doc.scenario, relocate(st.doc.scenario, x.at))), 90) });

  const busy = (then = '等这一轮停了再撤、再落') => { if (st.run) setStatus('国师还在忙：' + then, 'warn'); return !!st.run; };
  // 盖在对话上头的两栏，改动账、旧话：一回开一栏；另起一轮、翻去看折子，就收起，让出对话来
  const covers = (btn) => { btn.setAttribute('aria-expanded', 'false'); return (on) => { logBox.classList.toggle('lg', on); btn.classList.toggle('on', on); btn.setAttribute('aria-expanded', String(on)); if (!on) input.focus(); }; };
  const ledger = createLedger({ strokes, doc: () => st.doc, go, turn: turnTo, map: api.map, status: setStatus, busy, onshow: covers(ledgerBtn) });
  const olds = createOlds({ ready: () => !!st.doc, onshow: covers(topic), here: () => st.talk && st.talk.id, list: () => talks.olds(), words: () => talks.words(),
    open: (id) => putDown(() => { waked = wake(id); input.focus(); }, '翻旧话'), rename: (id, name) => { talks.rename(id, name).then(tally); paintTopic(); },
    drop(id) { const mine = !!st.talk && st.talk.id === id, done = talks.drop(id); if (mine) blank(); return done.then(tally); },
    busy: () => { if (st.run) setStatus('国师还在忙，先停下再删', 'warn'); return !!st.run; }, home: () => input.focus() });
  const uncover = () => { const a = ledger.close(), b = olds.close(); return a || b; };

  // ---------- 计划、未完成、出错、审阅、问、讲解 ----------
  // listed：这份计划是照差事单拟的
  function renderPlan(t, plan, listed) {
    st.pendingPlan = { t, listed, card: t.show(planOf(plan)) };
    jobs.paint();
  }
  const planned = (t) => !!st.pendingPlan && st.pendingPlan.t === t && !st.run;
  function approve(t, steps, skips) {
    if (!planned(t)) return;
    const { card, listed } = st.pendingPlan, old = listed ? [] : C.setAside(st.charges);   // 照单子拟的计划：步子替下那张单子
    st.pendingPlan = null;
    card.settle(skips.length ? '批了 ' + steps.length + ' 步，照着做' : '批了，照着做', '可');
    keepCharges(steps.length > 1 ? C.add(old, steps, { mine: false }) : old);
    runTurn({ kind: 'execute', charge: steps.length > 1, request: EXECUTE + (skips.length ? '\n其中这几步不做：\n' + skips.map((s) => '- 第 ' + s.n + ' 步：' + s.text).join('\n') : '') });
  }
  function dropNow(t) {
    if (!planned(t)) return;
    dropPlan('计划作罢');
    clearDraft();
    setStatus('计划作罢，稿子没动');
  }
  function renderIncomplete(t, res, o) {
    const status = (res.completion && res.completion.status) || 'blocked';
    const title = res === CLOSED ? '关上的时候还没做完' : status === 'cancelled' ? '停下了，还没做完' : status === 'partial' ? '只做完了一部分' : '还没做完';
    const lost = (res.completion && res.completion.unresolved) || [], todo = (res.completion && res.completion.pendingTodos) || [];
    const work = st.draft ? layOut(st.base, snapshot(st.draft), st.atlasLog) : null, some = !!work && work.entries.length > 0;
    // 几次想收尾都被拦下：缘故有三样
    const held = lost.length ? '有 ' + lost.length + ' 笔没写成，列在下面。让它接着补' + (some ? '，或只落已有的' : '，或换个说法') + '。'
      : todo.length ? '单子上还有 ' + todo.length + ' 件没办完。让它接着办' + (some ? '，或只落已有的' : '') + '。'
      : '这次的改动带来了新问题（列在折子下面）。让国师接着修，或去掉惹出问题的那几条，只落其余的。';
    const detail = ({
      tokenBudget: '这段对话装满了，已停下。做好的都在草稿里；可以另起话头，把剩下的拆开再做。',
      finishBlocked: '国师几次想收尾都被拦下：' + held,
      maxIterations: '这一回的轮数用完了，可以接着做。',
      aborted: '你让国师停下的。做好的都在草稿里，要的话可以只落其中几处。',
      closed: some ? '做好的都在草稿里：让它接着做，或只落其中几处。' : '还没动到稿子：让它接着做，或重来。',
      noToolCalls: '国师只说了话，没有动手。让它接着做，或把要改的说得更具体些。',
      outputLimit: '国师这一口气写得太长，断在半截。让它接着做，或拆成几句交代。',
      noProgress: '国师来回了好几轮都没有新的改动，先停下了。换个说法，或让它接着做。'
    })[res.stopReason] || res.summary || '';
    // 光说话、没动手就停了的：它最后说的话要摆出来
    if (res.stopReason === 'noToolCalls' && t.spoken()) t.show({ k: 'sum', text: t.spoken() });
    // 还有几件差事没办，单子上写着，这里不重说
    t.show({ k: 'left', title, note: /^(?:aborted|closed)$/.test(res.stopReason) || (res.stopReason === 'finishBlocked' && (lost.length || todo.length)) ? '' : STOP_CN[res.stopReason] || '', detail,
      remaining: lost.map((f) => missedOf(st.draft, f)), some, ask: askedOf(o) });
    const asks = heldOf(res);
    if (asks) hold(t, asks);
    if (some || (work && st.fx.length)) { folio(t, work, some ? verdictNow() : null, '只落已有的'); showNew(); }
    setStatus(title + (some ? '：草稿留着，可以接着做' : ''));
  }
  // 交办的是什么：记在卡上，日后翻出来还接得上（附件里的字不记）
  const askedOf = ({ kind, request, title, charge }) => ({ kind, request, title, charge });
  function leftWays(x, t) {
    if (stale(t)) return [];
    let armed = false;
    const restart = (e) => {
      if (st.run) return;
      if (x.some && !armed) { armed = true; e.currentTarget.textContent = '再点一下：扔掉草稿，重来'; return; }
      clearDraft(); st.conversation = null;
      const list = C.again(st.charges).filter((c) => c.held || c.mine), live = C.liveOf(list), fresh = jobs.touched() && live.length > 0;   // 国师自己列的，让它重列
      keepCharges(list);
      runTurn({ kind: 'edit', request: fresh ? C.orderText(list) : x.ask.kind === 'edit' ? x.ask.request : st.request, title: live.length ? C.titleOf(live) : st.subject, shown: '（从现在的稿子重来）', charge: live.length > 0 });
    };
    return [['接着做', () => goOn(), '.solid'], ['重来', restart, '', '扔掉这份草稿，照现在的稿子从头做']];
  }
  // 接着做：断处还续得上的从断处续；单子改过的、隔了一阵再回来的，另起一轮。单子上还有没办的，说清余下哪几件
  function goOn() {
    if (st.run || !st.doc) return;
    const list = C.takeUp(st.charges, true), n = C.openOf(list).length, resume = !!st.recovery && !jobs.touched();
    runTurn({ kind: resume ? 'resume' : st.draft ? 'continue' : st.mode === 'plan' ? 'plan' : 'edit', request: n ? C.orderText(list) : resume ? st.recovery.request : CONTINUE,
      shown: n ? '接着办单子上余下的 ' + n + ' 件' : '接着做', title: C.titleOf(list), charge: n > 0 && 'all' });
  }
  function renderError(t, err, o) {
    const f = faultOf(err), kept = err && err.partial && err.partial.progress && err.partial.progress.changedWrites > 0;
    t.mark('err');
    t.show({ k: 'fault', f, kept: kept ? '做到一半的草稿留着，再试就接着往下做。' : '', ask: askedOf(o) });
    const work = !st.folio && st.draft ? layOut(st.base, snapshot(st.draft), st.atlasLog) : null;   // 先前那份折子交给这一轮接着改，已收起了：做好的照样摆出来取舍
    if (work && work.entries.length) { folio(t, work, verdictNow(), '只落已有的'); showNew(); }
    setStatus('没跑成：' + f.title, 'warn');
  }
  function faultWays(x, t) {
    if (stale(t)) return [];
    const o = t.ask || x.ask, back = st.recovery && !READ_ONLY[o.kind] ? { kind: 'resume', request: st.recovery.request } : null;   // 问一句、审阅没跑成的，再试的还是它
    const WAYS = {
      retry: ['再试一次', () => { if (!st.run) runTurn(Object.assign({}, o, { shown: '', charge: o.charge || C.liveOf(st.charges).length > 0 }, back)); }],
      model: ['换模型、改设置', () => openPop('model')],
      thread: ['另起话头', () => newThread()]
    };
    return x.f.ways.map((k, i) => [WAYS[k][0], WAYS[k][1], i ? '' : '.solid']);
  }
  function renderReview(t, res) {
    if (!res.review) { t.show({ k: 'dim', text: '审阅停下了，没出报告，可以再试一次。' }); setStatus(''); return; }
    const sc = st.doc.scenario, rows = register(sc);
    t.show(reviewOf(res.review, (said) => { const segs = locate(sc, said, rows); return segs ? { pos: posOf(sc, segs), label: pathLabel(sc, segs) } : null; }));
    setStatus('审阅完了，稿子没动');
  }
  // 问：一段答话
  function renderAnswer(t, res, why) {
    const a = answerOf(res) || (res.stopReason === 'noToolCalls' ? t.spoken() : '');
    if (!a) { t.show({ k: 'dim', text: '国师没答上来（' + (why || '停下了') + '），稿子没动；' + (res === CLOSED ? '再问一回就是' : '换个问法再问') + '。' }); setStatus(''); return; }
    t.show({ k: 'sum', text: a });
    setStatus('答了，稿子没动');
  }
  // 讲解：总览一段，逐题一节；讲完给两条接着走的路
  function renderExplain(t, res, why) {
    const e = explanationOf(res);
    if (!e) { t.show({ k: 'dim', text: '讲解停下了（' + (why || '没讲出东西') + '），稿子没动，可以再试一次。' }); setStatus(''); return; }
    t.show(Object.assign({ k: 'explain' }, e));
    setStatus('讲完了，稿子没动');
  }
  const explainWays = [['接着问', '写下想问的，回车就问', () => toAsk()],
    ['看看还缺什么', '查这一卷离能开局、好玩还差什么', () => fill('看看这一卷离「能开局、好玩」还差什么：先查运行所需的缺口，再挑最要紧的几处补上。')]];

  // ---------- 读网页：每个网站先问一回 ----------
  function askWeb(t, req) {
    const site = String((req && req.site) || '').toLowerCase();
    if (!site) return Promise.resolve(false);
    if (agent.webAllowed(site)) return Promise.resolve('always');
    return new Promise((resolve) => {
      const x = { k: 'web', site, url: String(req.url || '') }, card = webCard(x, { done: (v) => { if (v === 'always') agent.webRemember(site); resolve(v); } });
      t.show(x, card.el);
      toEnd(true);
      if (req.signal) req.signal.addEventListener('abort', () => { card.settle('这一问作罢了'); resolve(false); }, { once: true });
    });
  }

  // ---------- 点名 ----------
  // 话里点到的各在草稿里哪一处：跟在话后，国师不必再寻
  const calledIn = (text, sc, picks = []) => (text && sc ? calledNote(nameBook(sc).find(text, picks)) : '');
  // 近来看过的几处（眼下这一处在前）的路径：打「@」还没写字时先列它们
  function visited() {
    const f = api.focus ? api.focus() : null, trail = api.session && api.session.ui && api.session.ui.trail;
    const back = trail ? trail.recent(12).map(({ go: g }) => (g.node ? g.node : g.sel ? format([].concat(...g.sel)) : g.at || '')) : [];
    return [...new Set([f && f.path].concat(back).filter(Boolean))].slice(0, 5);
  }

  // ---------- 呈、停、插话 ----------
  let starting = false;
  async function submit() {
    const text = input.value.trim();
    if (starting) return;
    const deed = calling.acting();   // 打头写着「/ 某一样」：办它，后面的字归它
    if (deed) { const a = deed.act; if (a.off) setStatus(a.label + '：' + a.off, 'warn'); else a.run(deed.words); return; }
    if (st.run) {
      if (!text) return;
      if (st.run.deaf) { setStatus(st.run.deaf.join('：等') + '再呈', 'warn'); return; }   // 插不进话的（压前情、会审）
      const more = shelf.fresh(), kind = st.run.t.rec.kind;   // 这工夫附的资料，一道递进去
      if (agent.steer(introduce(text + calledIn(text, st.run.draft, calling.picks()), more, []))) {
        if (more.length) shelf.give();
        if (!READ_ONLY[kind]) for (const b of more) st.told.add(b.name);
        st.run.t.you(text + (more.length ? '（附 ' + shelves(more).map((x) => x.name).join('、') + '）' : ''), taken());   // 记在这一轮的步子里：前后的步子照时间排
        toEnd(true);
        pen('');
        setStatus('插了一句：国师做完手头这一步就看', 'busy');
      }
      else setStatus('这句没插进去（这一轮正收尾），等它停了再说', 'warn');
      return;
    }
    const listed = jobs.ready();   // 单子翻开着、写好了：跟笺上的话一道交出去
    if (!listed && /^(?:继续|接着|接着办|接着做|继续办|继续做)[。！!.～~]*$/.test(text) && C.openOf(st.charges).length && !st.asking && !st.pendingPlan) { pen(''); goOn(); return; }
    if (!text && !listed) { input.focus(); if (st.fresh.size || st.att.images.length) setStatus('写一句要国师拿这些资料做什么，再呈上', 'warn'); return; }
    if (!st.doc) { setStatus('开卷之后，国师才能动手。', 'warn'); return; }
    if (attLoading()) { setStatus('资料还在收，稍等一下再呈', 'warn'); return; }
    starting = true;
    let ok = false;
    try { ok = await ready(); } finally { starting = false; }
    if (!ok || st.run || !st.doc) return;   // 没接模型：话留在笺上，接上了再呈
    pen('');
    send(text, text, { goals: st.asking ? [] : C.readList(text), listed });   // 照着它问的编号作答，不是在列差事
  }
  // 交给国师的一句：笺上写的，或卡片上点的（请教的答、照建议改……）。圈定的那一条、待发的附件随它带走。
  // goals：话里分了条的、卡片上勾了几条的，一条列作一件差事；listed：差事单翻开着，连它一道交；begun()：真跑起来了，说一声；
  // mending：改的就是等着取舍的那份折子（照批修订），问策档里也不另拟计划——另拟就得从现在的稿子看起，折子便作废了
  function send(text, shown, { goals = [], listed = false, begun = null, mending = false } = {}) {
    if (st.run) { setStatus('国师还在忙：等这一轮停了再请', 'warn'); return; }
    if (!st.doc) return;
    const context = editorContext();
    const sent = takeAtt();
    pinned = null;
    paintFocus();
    const plan = st.mode === 'plan' && !(mending && onFolio()), own = listed ? C.openOf(st.charges) : [];
    let charge = false, title = '';
    if (own.length === 1 && st.charges.length === 1 && goals.length < 2) {   // 只写了一件：就是一句话，不必列单子
      text = shown = [own[0].text, text].filter(Boolean).join('\n');
      if (!plan) keepCharges([]);
    } else {
      if (goals.length > 1 && !plan) { st.charges = C.add(listed ? st.charges : aside(), goals); charge = true; }
      if (listed) {
        text = C.orderText(C.takeUp(st.charges, true)) + (text ? '\n另外嘱咐：' + text : '');
        shown = '照差事单办：\n' + C.openOf(st.charges).map((x) => '· ' + C.nameOf(x)).join('\n') + (shown ? '\n' + shown : '');
        charge = 'all';
      }
      if (charge) title = C.titleOf(charge === 'all' ? st.charges : C.liveOf(st.charges));
    }
    if (plan) jobs.fold();   // 先拟计划：单子收起，等批
    runTurn({ kind: plan ? 'plan' : 'edit', request: text, shown, title, context, fresh: sent.files, images: sent.images, charge, begun, picks: taken() });
  }
  const taken = () => { const p = calling.picks(); calling.keep([]); return p; };   // 从单子里挑过的几处，随这一句带走
  const halt = () => (st.run.halt ? st.run.halt() : agent.abort());
  function stop() {
    if (!st.run) return;
    setStatus(halt() ? '正在停下……没做完的改动不会落下' : '眼下没有在跑的', 'busy');
  }
  // 席关在半路（掩卷、换卷）：手上这一步作罢，退到上一步做完的时候。怎么收拾，等再翻开时（remake）
  function cut() {
    const cur = st.run || st.going;
    if (!cur) return;
    if (st.run) halt();
    st.run = st.going = null;
    if (cur.torn) cur.t.show({ k: 'dim', text: cur.torn });
    cur.t.close();
    setRunning(false);
    if (cur.led) jobs.end(); else jobs.paint();
    if (cur.mind) Object.assign(st, { conversation: cur.mind, draft: agent.makeDraft(cur.at), atlasLog: cur.log, atlasAt: cur.log.length, fx: cur.fx, recovery: null });
    st.owed = { run: cur.asked, turn: cur.t };
  }
  async function runReview(focus = '') {
    if (st.run || !st.doc || starting) return;
    if (attLoading()) { setStatus('资料还在收，稍等一下', 'warn'); return; }
    starting = true;
    let ok = false;
    try { ok = await ready(); } finally { starting = false; }
    if (!ok || st.run) return;
    const sent = takeAtt();
    pen('');
    runTurn({ kind: 'review', request: focus, shown: focus ? '审阅：' + focus : '审阅这一卷', fresh: sent.files, images: sent.images, picks: taken() });
  }
  // 问、讲解：笺上的字（连同圈定的那一处）随这一句带走
  async function readOnlyTurn(kind, request, shown) {
    if (st.run || !st.doc || starting) return;
    if (attLoading()) { setStatus('资料还在收，稍等一下', 'warn'); return; }
    starting = true;
    let ok = false;
    try { ok = await ready(); } finally { starting = false; }
    if (!ok || st.run || !st.doc) return;
    const context = editorContext();
    const sent = takeAtt();
    pen('');
    pinned = null;
    paintFocus();
    runTurn({ kind, request, shown, context, fresh: sent.files, images: sent.images, picks: taken() });
  }
  function runAsk(q = '') {
    if (!q) { toAsk(); return; }
    readOnlyTurn('qa', q, '问：' + q);
  }
  // 还没写要问什么：替他打上「/问」，写了回车就问（笺上已有的字留着）
  function toAsk() {
    fill('/问 ' + words(), false);
    setStatus('写上要问的，回车就问');
  }
  function runExplain(focus = '') {
    readOnlyTurn('explain', focus, focus ? '讲解：' + focus : '讲讲这一卷');
  }
  async function runPreflight() {
    if (st.run || !st.doc) return;
    try { await agent.ensure(); } catch (err) { setStatus('国师没就座：' + msg(err), 'warn'); return; }
    setStatus('体检中……', 'busy');
    await frame();
    let found;
    try { found = checkNow(); } catch (err) { setStatus('体检没跑完：' + msg(err), 'warn'); return; }
    const t = newTurn('check', '体检'), { blocks } = found;
    t.show(Object.assign({ k: 'check' }, found));
    named.walk(t.res);
    t.close();
    setStatus(blocks.length ? '体检：' + blocks.length + ' 样毛病会挡住开局' : '体检：能开局');
    toEnd(true);
  }

  function checkNow() {
    const sc = st.doc.scenario, pf = agent.preflight(sc), read = (lines, level) => readIssues(sc, lines, level).map((x) => Object.assign(x, { pos: x.at && posOf(sc, x.at) }));
    return { blocks: read(pf.blockers, 'block'), hints: read(pf.warnings) };
  }
  // 照补一样毛病：单子出了以后稿子可能又改过，照眼下的重认一遍，还有的才补 → 怎么说（没补成的为空）
  async function mend(x) {
    let now;
    try { await agent.ensure(); const { blocks, hints } = checkNow(); now = blocks.concat(hints).find((y) => y.key === x.key && y.fix); } catch (err) { setStatus('没补成：' + msg(err), 'warn'); return ''; }
    if (!now) return '已经不用补了';
    st.doc.transact('补正：' + now.text, (tx) => { for (const o of now.fix.ops) tx.set(o.segs, o.value); });
    api.notice('补上了', 'ok', { back: true });
    talks.soon('rows');
    return '补上了';
  }
  const hand = (text) => { fill(text, false); setStatus('话拟在笺上了：看过、改过再呈'); };
  // 一轮底下的各样怎么画（replies.js），席上给它的几样动作
  const draw = createReplies({ send, fill, hand, seek, mend, remember: (c) => agent.rememberConvention(c), approve, drop: dropNow, leftWays, faultWays, offer, explainWays, unfold: ledger.unfoldRow, landed: landedPast, more: { ...easel.draws, jury: (x, t) => juries.draw(x, t) } });
  // 折子上说到的那一件：等着取舍的那份里，记认对得上的头一处
  const juries = createJuries({ rows: () => st.rows, seek, status: setStatus, busy: () => busy('等这一轮停了再交'), send, again: (who) => { if (onFolio()) convene(who); else setStatus('那份折子已经不在等着了', 'warn'); }, kept: () => talks.soon('rows'),
    spot: (signs) => { const f = onFolio(), own = new Set(signs), idxs = f ? marksOf(f.work).flatMap((s, i) => (own.has(s) ? [i] : [])) : []; return idxs.length ? f.sheet.seat(idxs)[0] || null : null; } });

  // 席上腾空，等着说新的一段（笺上没发的字、待发的附件还在，跟着人走）
  function blank() {
    if (st.folio && st.draft) keepCharges(C.again(st.charges));   // 折子没落：里头办讫的几件，在稿子上还不算数
    spread.stow(true);
    clearDraft();
    easel.halt();
    Object.assign(st, afresh(), { waking: null });
    reader.heard();
    attachLog();
    paintTopic();
    paintAtt();
    paintMeter();
    jobs.paint();
  }
  // 放下眼下这一段，再办 then。没落的折子随它存着，下回翻出来照旧等着取舍；机器上存不住的，才要问一声
  function putDown(then, what) {
    if (st.run) { setStatus('国师还在忙，先停下再' + what, 'warn'); return; }
    const held = !!(st.folio && st.draft), go = () => { talks.leave(true); blank(); uncover(); setStatus(''); then(held); };
    if (!held || talks.well()) { go(); return; }
    api.confirm({ title: '折子留不住', text: '这台机器上眼下存不进东西：' + what + '的话，没落笔的这份折子就没了。', ok: '扔掉，' + what }).then((ok) => { if (ok) go(); });
  }
  const newThread = () => putDown((held) => { tally(); setStatus(held ? '另起话头了；折子留在旧话里' : '另起话头了'); }, '另起话头');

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
    setStatus('话拟在笺上了：看过、改过再呈');
  }
  // 主案上「请国师讲讲这一卷」
  function explain(focus = '') {
    if (st.run) { setStatus('国师还在忙：等这一轮停了再请', 'warn'); return; }
    runExplain(String(focus || '').trim());
  }
  // 去典章设好再回来、换了窗口再回来：席头的模型跟着改
  const onBack = () => paintModel();
  el.addEventListener('pointerenter', onBack);
  window.addEventListener('focus', onBack);
  function dispose() {
    disposed = true;
    closePop();
    wide.leave(true);
    reader.forget();
    spread.stow(true);
    window.removeEventListener('focus', onBack);
    cut();
    talks.soon();
    talks.now();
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
  st.dock = { el, setDoc, recall, ask, say, explain, dispose, revive, talking: () => st.rows.some((r) => r.t === 'u'), forget: () => talks.forget(), refreshFocus: paintFocus, wake: () => input.focus(), widen: () => wide.toggle(),
    giveWay() { if (!quietly) wide.leave(); reader.stow(); spread.stow(); } };   // 主案要翻去哪一处看：盖着它的都让开
  return st.dock;
}
