// 启幕：窗前低机位，西墙中堂「奉天承運 治亂由人」；左侧黑漆描金卷目（開卷、續卷、著卷、典章），右下传世诸卷。
// 開卷：选卷 → 开场白 → 落座（按身份：臨朝、视事……；内核开局）→ 镜头走到案后落座。續卷：选存档 → 读档 → 落座。
import { h } from '../core/dom.js';
import { juan, yapai, qianzi, zhou, loadFonts } from '../kit/index.js';
import { num } from '../core/numerals.js';
import { SHOTS, TITLE_TO_DESK } from '../scene/study/shots.js';
import { profileOf } from '../model/identity.js';
import { openSettings } from './settings.js';
import { openSaves } from './saves.js';
import { demoBuild, switchUiMode, fullscreenSupported, isBrowserFullscreen, toggleBrowserFullscreen, onFullscreenChange } from '../core/settings.js';
import { cover } from './loading.js';
import { plainError } from '../core/plain.js';

const BOARD = [
  { key: 'new', label: '開卷', note: '另起新篇', primary: true },
  { key: 'load', label: '續卷', note: '接续前篇' },
  { key: 'author', label: '著卷', note: '自撰史卷' },
  { key: 'rules', label: '典章', note: '规制条例' }
];

export function createTitle({ root, stage, study, game, onEnter }) {
  const board = h('nav.q-qi.board', { 'aria-label': '卷目' });
  const foot = h('div.foot', h('span', '传世诸卷'));
  const preview = game.refereeTrial?.isWorld() === true;
  const demoNote = preview ? h('p.demo-note', '隔离的离线预演窗。存档与普通游戏分开，读回不恢复预演资格。') : demoBuild() ? h('p.demo-note', '新界面试看版。只为看看界面，不是正式更新，存档与正式版各归各。') : null;
  const el = h('section.scr.scr-title', h('div.shade'), board, foot, demoNote);
  root.append(el);
  let busy = false;

  const items = BOARD.filter((b) => !((preview||demoBuild()) && b.key === 'author') && !(preview && b.key === 'rules'));
  if (!preview) items.push({ key: 'classic', label: '舊版', note: '切回旧界面' });
  if (fullscreenSupported()) items.push({ key: 'fullscreen', label: '全屏', note: '全屏显示' });
  if (game.config.canQuit()) items.push({ key: 'quit', label: '掩卷', note: '退出游戏' });
  let fsLabel = null;
  let fsNote = null;
  let fsBtn = null;
  for (const b of items) {
    const lbl = h('b.q-gold', b.label);
    const note = h('small', preview && b.key === 'load' ? '读本窗存档，不恢复预演' : b.note);
    const btn = h('button' + (b.primary ? '.primary' : ''), { type: 'button', dataset: b.key === 'fullscreen' ? { fullscreenToggle: '1' } : null, onclick: () => act(b.key) }, lbl, note);
    if (b.key === 'fullscreen') { fsBtn = btn; fsLabel = lbl; fsNote = note; }
    board.append(btn);
  }
  if (fsBtn) {
    const syncFs = (on) => {
      fsLabel.textContent = on ? '退屏' : '全屏';
      fsNote.textContent = on ? '退出全屏' : '进入全屏';
      fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    };
    syncFs(isBrowserFullscreen());
    onFullscreenChange(syncFs);
  }
  const fill = () => {
    const list = game.scenarios().filter((s) => s.official);
    foot.replaceChildren(h('span', list.length === 3 ? '传世三卷' : '传世诸卷'),
      ...list.map((s) => h('button.ce', { type: 'button', title: s.name, onclick: () => pickScenario(s.id) }, h('b', shortName(s.name)))));
  };

  // 镜头极慢地往里推、微微抬头
  let drift = true;
  study.onFrame((t, camera) => {
    if (!drift || study.flightProgress != null) return;
    const base = SHOTS.title;
    const k = Math.min(1, t / 70), e = k * k * (3 - 2 * k);
    camera.position.set(base.pos[0] - e * 220, base.pos[1] - e * 30, base.pos[2] - e * 260);
    camera.lookAt(...base.look);
  });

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
    drift = false;
    el.classList.remove('on');
    const back = () => { busy = false; drift = true; fill(); el.classList.add('on'); };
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
      busy = false;
      el.classList.add('on');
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

  async function startLoad(key) {
    if (busy) return;
    busy = true;
    el.classList.remove('on');
    const cov = cover(root, game, '启 封', '史官正在抄录副本');
    await cov.painted;
    try {
      await game.saves.load(key);
      await enterDesk(cov);
    } catch (err) {
      cov.done();
      busy = false;
      el.classList.add('on');
      juan({ title: '未能启封', width: '30rem', content: h('p', { style: { margin: 0, lineHeight: 2 } }, plainError(String(err && err.message || err))) });
    }
  }

  // 从窗前走到案后、落座俯看。cov：开局、启封的墨幕还铺着——幕后飞镜头也看不见，径直落座，等书案（连舆图）摆好再撤幕。
  // 原先先撤幕、再飞镜头、再摆书案，摆书案那一阵主线程又僵住，书房空着十来秒（绍宋近十秒）像卡死
  async function enterDesk(cov = null) {
    drift = false;
    if (!cov) for (const leg of TITLE_TO_DESK) await study.flyTo({ pos: leg.pos, look: leg.look, fov: leg.fov }, leg.duration);
    study.setShot('desk');
    busy = false;
    try { await onEnter(); } finally { if (cov) await cov.done(); }
  }

  // 离局回启幕：从案后起身、拉高（走开卷那段机位的反程），暗场里换回窗前的陈设与机位，再亮起启幕
  const veil = h('div.tt-veil');
  root.append(veil);
  const dim = (on, ms) => new Promise((r) => { veil.classList.toggle('on', on); setTimeout(r, ms); });
  async function riseFromDesk(inDark) {
    await study.flyTo({ pos: TITLE_TO_DESK[0].pos, look: TITLE_TO_DESK[0].look, fov: TITLE_TO_DESK[0].fov }, 1.3);
    await dim(true, 520);
    study.setShot('title');
    await inDark?.();
  }

  return {
    // from: 'desk' 时走离局的转场；inDark 在暗场里调（换陈设）
    async show({ from, inDark } = {}) {
      fill();
      if (from === 'desk') await riseFromDesk(inDark);
      else study.setShot('title');
      drift = true;
      el.classList.add('on');
      if (from === 'desk') await dim(false, 700);
    },
    hide() { el.classList.remove('on'); drift = false; }
  };
}

// 题签上写简名：「天启七年·九月——君王初立，权阉当国」→「天启七年」
function shortName(name) {
  return String(name || '').split(/[·—（(]/)[0].slice(0, 6);
}
