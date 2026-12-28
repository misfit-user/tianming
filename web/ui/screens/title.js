// 启幕：一幅望远的山川（scene/vista.js），绢色的天头上题「天命」，旁边几行是卷目；官方诸卷各有一方榜题，立在开场的那座城上。
// 開卷：选卷 → 开场白 → 落座（按身份：臨朝、视事……；内核开局）。續卷：选存档 → 读档 → 落座。落座时在墨幕后面把舆图还给局里，换上书房。
import { h } from '../core/dom.js';
import { rand } from '../core/rand.js';
import { juan, qianzi, zhou, loadFonts, sealCanvas, tiao } from '../kit/index.js';
import { profileOf } from '../model/identity.js';
import { openSettings } from './settings.js';
import { openSaves } from './saves.js';
import { demoBuild, switchUiMode, fullscreenSupported, isBrowserFullscreen, toggleBrowserFullscreen, onFullscreenChange } from '../core/settings.js';
import { cover } from './loading.js';
import { plainError } from '../core/plain.js';

const TI = '天命', KUAN = '奉天承運 治亂由人';
const BOARD = [
  { key: 'new', label: '開卷', note: '另起新篇', primary: true },
  { key: 'load', label: '續卷', note: '接续前篇' },
  { key: 'author', label: '著卷', note: '自撰史卷' },
  { key: 'rules', label: '典章', note: '规制条例' }
];

// 题字的墨色：笔画边沿微微起伏（挪过的边再磨圆），里头浓淡不匀，外头洇开一点
const MO = `<svg width="0" height="0"><filter id="tt-mo" x="-6%" y="-6%" width="112%" height="112%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="2" seed="4" result="mao"/><feDisplacementMap in="SourceGraphic" in2="mao" scale="1.8" xChannelSelector="R" yChannelSelector="G"/>
<feGaussianBlur stdDeviation=".8"/><feComponentTransfer result="zi"><feFuncA type="linear" slope="3.4" intercept="-1.2"/></feComponentTransfer>
<feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="4" seed="21"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .9 0 0 0 .5" result="nong"/><feComposite in="zi" in2="nong" operator="in" result="mo"/>
<feGaussianBlur in="zi" stdDeviation="1.4"/><feComponentTransfer result="yun"><feFuncA type="linear" slope=".3"/></feComponentTransfer><feMerge><feMergeNode in="yun"/><feMergeNode in="mo"/></feMerge></filter></svg>`;

// 一阵雁，飞成个「人」字，自山后往南（画的左边）去
function geese() {
  const r = rand(9), at = [[14, 40]];
  for (let i = 1; i <= 6; i++) at.push([14 + i * 29 + r() * 5, 40 - i * 4.6 + r() * 3]);
  for (let i = 1; i <= 5; i++) at.push([14 + i * 23 + r() * 5, 40 + i * 12.5 + r() * 3]);
  return `<svg viewBox="0 0 200 112">${at.map(([x, y], i) => `<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(1 - i * 0.012).toFixed(3)})" style="animation-delay:${(-r() * 1.1).toFixed(2)}s"/>`).join('')}</svg>`;
}

export function createTitle({ root, stage, vista, study, game, onEnter }) {
  const drawn = (tag, svg) => { const n = h(tag); n.innerHTML = svg; return n; };
  const board = h('nav.tt-mu.board', { 'aria-label': '卷目' }), extra = h('nav.tt-yu', { 'aria-label': '别项' });
  const bang = h('nav.tt-bang.pe-none', { 'aria-label': '传世诸卷' }), seal = h('i.yin');
  const preview = game.refereeTrial?.isWorld() === true;
  const demoNote = preview ? h('p.demo-note', '隔离的离线预演窗。存档与普通游戏分开，读回不恢复预演资格。') : demoBuild() ? h('p.demo-note', '新界面试看版。只为看看界面，不是正式更新，存档与正式版各归各。') : null;
  const el = h('section.scr.scr-title', h('i.tt-juan.pe-none'), drawn('div.tt-yan.pe-none', geese()), bang,
    h('header.tt-ti.pe-none', drawn('i', MO), h('h1', { 'aria-label': TI }, [...TI].map((c) => h('span', c))), h('div.kuan', h('p', KUAN), seal)), board, extra, demoNote);
  root.append(el);
  let busy = false;
  const lettered = Promise.resolve(loadFonts({ 'TM-Syuku': TI + KUAN + BOARD.map((b) => b.label).join(''), 'TM-Seal': '奉天承運' }))
    .then(() => { seal.append(sealCanvas({ chars: [...'奉天承運'], style: 'bai', w: 132, seed: 8 })); })
    .catch(() => { /* 字没到齐：先用垫底的字写着 */ });

  // 卷目四行；全屏、旧版、掩卷是小项，写在另一头
  let recall = null;
  for (const b of BOARD) {
    if ((preview || demoBuild()) && b.key === 'author' || preview && b.key === 'rules') continue;
    const note = h('small', preview && b.key === 'load' ? '读本窗存档，不恢复预演' : b.note);
    board.append(h('button' + (b.primary ? '.primary' : ''), { type: 'button', '--i': board.children.length, onclick: () => act(b.key) }, h('b', b.label), note));
    // 续卷旁边写明接的是哪一卷；一卷没有也说一声
    if (b.key === 'load' && !preview) recall = async () => { const last = await latest(); note.textContent = last || '尚无旧卷'; };
  }
  if (fullscreenSupported()) {
    const btn = h('button', { type: 'button', dataset: { fullscreenToggle: '1' }, onclick: () => act('fullscreen') });
    const sync = (on) => { btn.textContent = on ? '退出全屏' : '全屏'; btn.setAttribute('aria-pressed', on ? 'true' : 'false'); };
    sync(isBrowserFullscreen());
    onFullscreenChange(sync);
    extra.append(btn);
  }
  if (!preview) extra.append(h('button', { type: 'button', onclick: () => act('classic') }, '旧版界面'));
  if (game.config.canQuit()) extra.append(h('button', { type: 'button', onclick: () => act('quit') }, '掩卷离去'));

  async function latest() {
    const L = await game.saves.list(), at = (s) => new Date(s.modified || 0).getTime() || 0;
    const [s] = [...L.slots, ...L.desktop].sort((a, b) => at(b) - at(a));
    return s ? s.time || shortName(s.scenario || s.name) : '';
  }

  // 榜题：官方诸卷各立在自家开场的那一处（舆图世界坐标 seat，从剧本派生在目录里）；镜头动着，每帧照着摆
  let stands = [];
  const fill = () => {
    stands = game.scenarios().filter((s) => s.official && s.seat).map((s) => {
      const [realm, when] = String(s.era).includes('·') ? s.era.split('·') : [shortName(s.name), s.era], [head, tail] = s.name.split('——');
      return { seat: s.seat, el: tiao(h('button', { type: 'button', 'aria-label': s.name, onclick: () => pickScenario(s.id) }, h('span.tt-qian', h('b', realm), when ? h('small', when) : null), h('i.cheng')),
        { title: head, text: [tail, s.role].filter(Boolean).join('。') }) };
    });
    bang.replaceChildren(...stands.map((s) => s.el));
  };
  vista.onFrame(() => {
    for (const s of stands) {
      const [x, y] = vista.spot(...s.seat);
      s.el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`;
    }
  });

  // 亮相：雾里出山，再落字、钤印、立榜题（次第在 title.css 的 .kai）
  let settled = 0;
  function rise() {
    vista.open();
    vista.lift();
    stage.show('map');
    root.classList.add('sky');
    el.classList.add('on', 'kai');
    clearTimeout(settled);
    settled = setTimeout(() => el.classList.remove('kai'), 6000);
  }
  // 回到启幕（开卷没成、从工坊回来）：山川还在就只把字请回来
  function back() {
    busy = false;
    fill();
    if (vista.opened) el.classList.add('on'); else rise();
  }

  function act(key) {
    if (busy) return;
    if (key === 'new') pickScenario();
    else if (key === 'load') pickSave();
    else if (key === 'rules') openSettings();
    else if (key === 'classic') switchUiMode('old');
    else if (key === 'fullscreen') toggleBrowserFullscreen();
    else if (key === 'quit') game.config.quit();
    else if (key === 'author') openAuthoring();
  }

  // ---------- 著卷：剧本工坊（全屏一幕，用时才载；试玩把那一卷交回开卷流程） ----------
  async function openAuthoring() {
    busy = true;
    el.classList.remove('on');
    try {
      const { openWorkshop } = await import('../workshop/index.js');
      await openWorkshop({
        stage,
        onPlaytest: (sid, mode) => { busy = false; startNew(sid, mode); },
        onClose: (why) => { if (why !== 'playtest') back(); }
      });
    } catch (err) {
      back();
      juan({ title: '著卷', note: '剧本工坊', width: '30rem', content: h('p', { style: { margin: 0, lineHeight: 2 } }, '剧本工坊没能打开：' + plainError(String(err && err.message || err))) });
    }
  }

  // ---------- 開卷：选卷 ----------
  function pickScenario(preset) {
    const all = game.scenarios();
    const list = preview ? all.filter(s => s.official && (!preset || preset === s.id) && game.refereeTrial.offered(s.id)) : all;
    if (preview && !list.length) {
      return juan({ title: '開卷', note: '本窗暂无开卷许可', width: '34rem',
        content: h('p', '这里不能开普通新局。可从「續卷」读本窗已有存档，读回不会恢复预演资格。开启新的离线预演须另有官方卷许可。') });
    }
    let chosen = preset || (list.find((s) => s.official) || list[0])?.id;
    let mode = 'yanyi';
    const items = list.map((s) => {
      const item = h('button.pick-item' + (s.id === chosen ? '.on' : ''), { type: 'button', onclick: () => { chosen = s.id; items.forEach((x) => x.classList.toggle('on', x === item)); } },
        h('div.ce', h('b', shortName(s.name))),
        h('div', h('h4', s.name), h('div.era', [s.era, s.role].filter(Boolean).join(' · ')), s.background ? h('p', s.background.slice(0, 120) + (s.background.length > 120 ? '……' : '')) : null));
      return item;
    });
    const modes = qianzi([{ value: 'yanyi', label: '演义' }, { value: 'strict_hist', label: '史实' }], { value: mode, onchange: (v) => { mode = v; } });
    const j = juan({
      title: '開卷', note: '择一段时日入其世', width: '52rem', height: 'min(44rem, 80vh)',
      content: h('div', h('div.pick-list', items), h('div.pick-opts', h('span', '推演之法'), modes,
        h('small', { style: { color: 'var(--ink-faint)' } }, preview ? '本窗只用离线固定答复，不连模型。' : '演义任 AI 铺陈；史实依史料约束推演'))),
      actions: preview ? [{ label:'隔离的离线裁判预演', onclick:({close})=>{
        if(j.closing)return;
        if(!game.refereeTrial.offered(chosen)){
          close('expired');pickScenario(chosen);
          return;
        }
        close('ok');startNew(chosen,mode,true);
      }}] : [{ label: '展卷', onclick: ({ close }) => { close('ok'); startNew(chosen, mode); } }]
    });
    return j;
  }

  // 开新局：开场白由内核在开局途中交来（game:opening），演完调 begin() 继续
  async function startNew(sid, gameMode, rehearsal = false) {
    if (!sid || busy) return;
    busy = true;
    el.classList.remove('on');
    let cov = cover(root, game, '展 卷');
    await cov.painted;
    const off = game.once('game:opening', (o) => { cov.done(); showOpening(o, (v) => { cov = v; }); });
    try {
      await game.newGame(sid, { gameMode, rehearsal });
      await enterDesk(cov);
    } catch (err) {
      off();
      cov.done();
      back();
      juan({ title: '未能開卷', width: '30rem', content: h('p', { style: { margin: 0, lineHeight: 2 } }, plainError(String(err && err.message || err))) });
    }
  }

  // onVeil：落座那一下换上新的墨幕，交回开局流程在进书房前撤
  async function showOpening(o, onVeil) {
    await loadFonts({ 'TM-WenKai': o.opening + (o.player && o.player.bio || ''), 'TM-MaShanZheng': o.name + (o.player && o.player.clean || '') });
    const who = h('div.who',
      zhou({ name: o.player.clean || o.player.name, src: o.player.portrait || '' }),
      h('h4', o.player.clean || o.player.name), o.player.title ? h('small', o.player.title) : null,
      o.player.bio ? h('small', { style: { textAlign: 'left', lineHeight: 1.7 } }, o.player.bio) : null,
      o.eyes && o.eyes.length ? h('ul.eyes', o.eyes.map((e) => h('li', h('b', e.ti), e.ds ? h('div', e.ds) : null))) : null);
    const enter = profileOf(o.perspective || game.perspective()).enter;
    juan({
      title: o.name.split(/——|—/)[0] || o.name, note: o.name.split(/——|—/)[1] || '', width: '58rem', height: 'min(40rem, 80vh)', closable: false,
      content: h('div.opening', h('div.text', o.opening), who),
      actions: [{ label: enter, onclick: async ({ close }) => {
        close('ok');
        const v = cover(root, game, [...enter].join(' '));
        onVeil(v);
        await v.painted;
        o.begin();
      } }]
    });
  }

  // ---------- 續卷：案卷目录 ----------
  function pickSave() {
    openSaves({ game, inGame: false, onLoaded: (cov) => { busy = true; el.classList.remove('on'); enterDesk(cov); } });
  }

  // 落座：墨幕还铺着，在幕后把舆图还给局里、换上书房，等书案（连舆图）摆好再撤幕。
  // 先撤幕再摆，摆的那一阵主线程僵住，屋里空着十来秒像卡死
  async function enterDesk(cov) {
    vista.close();
    stage.show('study');
    study.setShot('desk');
    root.classList.remove('sky');
    busy = false;
    try { await onEnter(); } finally { await cov.done(); }
  }

  // 离局：绢色的幕铺过来，幕后换上望远的山川，再撤幕、出山
  const veil = h('div.tt-veil');
  root.append(veil);
  const dim = (on, ms) => new Promise((r) => { veil.classList.toggle('on', on); setTimeout(r, ms); });

  return {
    // leaving：离局——绢色的幕先铺上，等书案那边收完（一个 Promise）再换
    async show({ leaving } = {}) {
      fill();
      recall?.().catch(() => { /* 案卷目录读不出：旁注照旧 */ });
      if (leaving) await Promise.all([dim(true, 520), leaving]);
      else await Promise.race([lettered, new Promise((r) => setTimeout(r, 1200))]);      // 字到齐了再落笔，久等不来就不等
      rise();
      if (leaving) await dim(false, 700);
    },
    hide() { el.classList.remove('on'); }
  };
}

// 题签上写简名：「天启七年·九月——君王初立，权阉当国」→「天启七年」
function shortName(name) {
  return String(name || '').split(/[·—（(]/)[0].slice(0, 6);
}
