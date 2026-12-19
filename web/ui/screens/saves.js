// 案卷目录：自动、手存诸卷、过回合前快照、桌面卷宗与桌面自动存档。每卷一枚书衣卷签：启封、重新封缄、抄送副本、付之丙火（过回合前快照录到了这一回合的，另有导出录制）；
// 卷末封存此卷、调入外卷。启幕「續卷」与书案「存」都开此卷（启幕时不能封存）。存读经 game.saves。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num } from '../core/numerals.js';
import { juan } from '../kit/index.js';
import { cover } from './loading.js';

const toast = (text) => bus.emit('kernel:toast', { text });
const when = (t) => (t ? new Date(t).toLocaleString('zh-CN', { hour12: false }) : '');
const short = (name) => String(name || '').split(/[·—（(\s]/)[0].slice(0, 6) || '案卷';

function confirmScroll({ title, text, ok, danger, onShow, current, requireCurrent = false }) {
  return new Promise((resolve) => {
    let yes = false;
    const j = juan({ title, width: '30rem', content: h('p', { style: { margin: 0, lineHeight: 2, color: danger ? '#8a2a1c' : '' } }, text),
      actions: [{ label: ok, onclick: ({ close }) => {
        if (requireCurrent && j.closing || current && !current()) return;
        yes = true; close('ok');
      } }] });
    onShow?.(j);
    // Isolated loads require acceptance of this scroll, not a button
    // callback from the animation after it has already been dismissed.
    j.closed.then(reason => resolve(yes && (!requireCurrent || reason === 'ok') && (!current || current())));
  });
}
function askName(defaultName, current, onShow) {
  return new Promise((resolve) => {
    let name = null;
    const input = h('input.st-in', { type: 'text', value: defaultName, style: { width: '100%' } });
    const choose = close => {
      if (j.closing || !current()) return;
      name = input.value.trim() || defaultName; close('ok');
    };
    const j = juan({ title: '为此卷命名', width: '30rem', content: input,
      actions: [{ label: '封存', onclick: ({ close }) => choose(close) }] });
    onShow(j);
    setTimeout(() => { if (!j.closing && current()) { input.focus(); input.select(); } }, 400);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') choose(reason => j.close(reason)); });
    j.closed.then(reason => resolve(reason === 'ok' && current() ? name : null));
  });
}

export function openSaves({ game, inGame = false, onLoaded }) {
  const body = h('div.sv');
  let j = null;
  let busy = false, revoked = false, loadAsk = null, ownsEntry = null, off = [];
  const rehearsal = game.refereeTrial?.isWorld() === true;
  const canReadHere = () => !rehearsal || !revoked && !j?.closing;
  // A sheet and its write intent have separate lifetimes from the latest
  // world. A file picker or confirmation must not hand an old click to the
  // adapter as though it were made in whichever view is current later.
  const screenWrite = game.saves.captureMutation?.();
  const cleanupWrites = new Set();
  let writesRetired = false, writeOff = [];
  function releaseWrites() {
    if (writesRetired) return;
    writesRetired = true;
    writeOff.splice(0).forEach(unsub => unsub());
    for (const cancel of cleanupWrites) cancel();
    cleanupWrites.clear();
  }
  function beginMutation() {
    const current = () => !busy && !writesRetired && !j?.closing && (!screenWrite || screenWrite());
    if (!current()) return null;
    const intent = game.saves.captureMutation?.();
    return !intent || intent() ? () => current() && (!intent || intent()) : null;
  }
  function trackDialog(dialog) {
    const cancel = () => dialog.close('changed');
    cleanupWrites.add(cancel);
    dialog.closed.then(() => cleanupWrites.delete(cancel));
  }
  const releaseView = () => {
    revoked = true;
    replaceChildren(body);
    if (loadAsk) loadAsk.close('changed');
    off.splice(0).forEach(unsub => unsub());
  };

  async function render() {
    replaceChildren(body, h('p.sv-none', '检阅案卷……'));
    const L = await game.saves.list();
    if (!canReadHere() || j?.closing) return;
    const card = (s, opts = {}) => h('div.sv-card' + (s.auto ? '.auto' : ''),
      h('div.ce', h('b', s.auto ? '自动' : short(s.name))),
      h('div.sv-info',
        h('h4', s.name || '无名之卷'),
        h('div.sv-meta', [s.scenario, s.time, s.turn ? `第${num(s.turn)}回合` : ''].filter(Boolean).join(' · ')),
        s.modified ? h('small', `封存于 ${when(s.modified)}`) : null,
        s.mirrorOnly ? h('small', '旧式自动存档，只供启封。') : null),
      h('div.sv-acts',
        h('button.q-yapai', { type: 'button', onclick: () => load(s) }, rehearsal && s.key === 'pre' ? '读恢复点' : '启封'),
        rehearsal && s.auto && s.slot === 0 && game.refereeTrial?.canReopenArchive?.()
          ? h('button.q-yapai', { type: 'button', onclick: () => load(s, true) }, '续离线预演') : null,
        rehearsal && s.key === 'pre' && game.refereeTrial?.canReopenArchive?.('initial')
          ? h('button.q-yapai', { type: 'button', onclick: () => load(s, 'initial') }, '恢复首回预演') : null,
        rehearsal && s.key === 'pre' && game.refereeTrial?.canReopenArchive?.('next')
          ? h('button.q-yapai', { type: 'button', onclick: () => load(s, 'next') }, '恢复本回合预演') : null,
        inGame && s.slot != null ? h('button.q-yapai', { type: 'button', onclick: () => resave(s) }, '重新封缄') : null,
        s.slot != null ? h('button.q-yapai', { type: 'button', onclick: () => exportSlot(s) }, '抄送副本') : null,
        s.slot != null && !s.auto ? h('button.q-yapai.danger', { type: 'button', onclick: () => burn(s) }, '付之丙火') : null,
        opts.extra || null));
    const autos = L.slots.filter((s) => s.auto), manual = L.slots.filter((s) => !s.auto);
    replaceChildren(body,
      rehearsal ? h('p.sv-note','本窗案卷与普通游戏分开。普通启封不恢复裁判预演资格；可续原档须另选「续离线预演」，两者都不会自动推演。') : null,
      !L.slots.length && !L.pre && !L.desktop.length ? h('div.sv-none', h('b', '尚无封存之卷'), h('small', inGame ? '点卷底「封存此卷」，本局此刻便落一卷在此；别处抄出的副本，可「调入外卷」' : '别处抄出的副本，可「调入外卷」')) : null,
      autos.length ? h('section', h('h5', '自动封存'), autos.map((s) => card(s))) : null,
      manual.length ? h('section', h('h5', `手存诸卷 · ${num(manual.length)}`), manual.map((s) => card(s))) : null,
      L.pre ? h('section', h('h5', '过回合前快照'), h('p.sv-note', rehearsal
        ? '这是过回合点击前的恢复点，不表示该回合已经提交。'
        : '回到本回合推演开始前：所拟所批、对话调动都在，推演须重来。'),
        card({ ...L.pre, slot: null }, { extra: L.pre.recording ? h('button.q-yapai', { type: 'button', title: '把这一回合点「过回合」那一刻的存档、这一回合 AI 的回答与随机数打成一个文件，报问题时发给开发者（不含 API 密钥）', onclick: () => exportRecording() }, '导出录制') : null })) : null,
      L.desktop.length || L.desktopAuto ? h('section', h('h5', '桌面卷宗'),
        L.desktopAuto ? h('div.sv-row', h('button.q-yapai', { type: 'button', onclick: () => load({ key: 'deskauto', name: '桌面自动存档' }) }, '读取桌面自动存档'), h('small', '最近一次桌面定时备份，读取不删原档')) : null,
        L.desktop.map((s) => card({ ...s, slot: null }))) : null);
  }

  async function load(s, resume = false) {
    if (busy || !canReadHere()) return;
    if (rehearsal) busy = true;
    if (inGame || resume) {
      const initial = resume === 'initial', later = resume === 'next';
      const approved = await confirmScroll({ title: initial ? '恢复首回开工前？' : later ? '恢复本回合开工前？' : resume ? '续离线预演？' : '启封此卷？', text: initial
        ? '首回没有封盘。只读回原开工前的世界，不接旧答复；仍须亲自确认才开办。' : later
        ? '只读回本回合开工前的原件，上期的封盘结果保留。旧答复不续用，仍须亲自确认才开办。' : resume
        ? '放弃未封存的进度，回到本窗最近一次完整封存。启封后仍须另行确认下一回合。' : rehearsal
        ? '启封会放弃未封存的进度，回到所存世界。读回不恢复本窗的裁判预演资格。'
        : '一经启封，当前推演进度将被覆盖（若未封存）。', ok: initial || later ? '读回开工前' : resume ? '续原档' : '启封', requireCurrent: rehearsal,
        onShow: rehearsal ? dialog => { loadAsk = dialog; } : undefined });
      loadAsk = null;
      if (!approved || !canReadHere()) { if (rehearsal) busy = false; return; }
    }
    busy = true;
    const cov = cover(document.getElementById('tm-newui-root') || document.body, game, '启 封', '史官正在抄录副本');
    await cov.painted;
    if (!canReadHere()) { cov.done(); busy = false; return; }
    // 局内启封时，等新局 loadWorld（合并建模+预编译+小景预热）全部落定后再撤墨幕
    let cancelWait = () => {};
    const waitWorld = !onLoaded ? new Promise((resolve) => {
      let off = () => {};
      const t = setTimeout(() => { off(); resolve(); }, 15000);
      cancelWait = () => { clearTimeout(t); off(); resolve(); };
      off = bus.on('world:ready', () => { clearTimeout(t); off(); resolve(); });
    }) : null;
    try {
      if (rehearsal) await game.saves.load(s.key, { current: canReadHere, resume, watch: owns => { ownsEntry = owns; } });
      else await game.saves.load(s.key);
      if (!canReadHere()) { cancelWait(); cov.done(); return; }
      j && j.close('ok');
      // 从启幕调卷：墨幕交给进书房那一程，书案摆好再撤
      if (onLoaded) onLoaded(cov);
      else { await waitWorld; cov.done(); }
    } catch (err) {
      cancelWait();
      cov.done();
      if (canReadHere()) toast(String(err && err.message || err));
    } finally { ownsEntry = null; busy = false; }
  }
  async function resave(s) {
    const current = beginMutation();
    if (!current) return;
    const name = await askName(s.name || '案卷',current,trackDialog);
    if (name == null || !current()) return;
    const ok = await game.saves.save(name, { slot: s.slot, current });
    if (!current()) return;
    toast(ok ? '已封存' : '封存未成');
    render();
  }
  function exportSlot(s) {
    try { game.saves.exportSlot(s.slot); toast('副本已抄出'); } catch (err) { toast(String(err && err.message || err)); }
  }
  // 成败由内核 toast；这里只接住意外抛出的
  async function exportRecording() {
    try { await game.saves.exportRecording(); } catch (err) { toast(String(err && err.message || err)); }
  }
  async function burn(s) {
    const current = beginMutation();
    if (!current) return;
    const approved = await confirmScroll({ title: '付之丙火？', text: '此举不可逆。卷成灰烬，再难追寻。',
      ok: '付之丙火', danger: true, requireCurrent: true, current, onShow:trackDialog });
    if (!approved || !current()) return;
    const ok = await game.saves.remove(s.slot,current);
    if (!current()) return;
    toast(ok ? '已焚' : '未能焚毁');
    render();
  }
  async function saveNew() {
    const current = beginMutation();
    if (!current) return;
    const d = game.select.date();
    const name = await askName(`${d.text || '案卷'} 纪要`,current,trackDialog);
    if (name == null || !current()) return;
    const ok = await game.saves.save(name,{current});
    if (!current()) return;
    toast(ok ? '已封存' : '封存未成');
    render();
  }
  function importFile() {
    const current = beginMutation();
    if (!current) return;
    const input = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
    const discard = () => { cleanupWrites.delete(discard); input.remove(); };
    cleanupWrites.add(discard);
    input.addEventListener('cancel',discard,{once:true});
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      discard();
      if (!file || !current()) return;
      const { slots } = await game.saves.list();
      if (!current()) return;
      const used = new Set(slots.map((s) => s.slot));
      let slot = 1;
      while (used.has(slot) && slot < 9) slot++;
      const ok = await game.saves.importFile(file, slot,current);
      if (!current()) return;
      toast(ok ? `外卷已归入第${num(slot)}槽` : '外卷未能调入');
      render();
    },{once:true});
    document.body.append(input);
    input.click();
  }

  render();
  j = juan({
    title: '案卷目录', note: rehearsal ? '隔离预演档架' : inGame ? '封存与启封' : '启封旧卷，承续前局', width: '54rem', height: 'min(42rem, 84vh)', content: body,
    onClosing: () => { releaseWrites(); if (rehearsal) releaseView(); },
    actions: [...(inGame ? [{ label: '封存此卷', onclick: () => saveNew() }] : []), { label: '调入外卷', onclick: () => importFile() }]
  });
  const transitions = ['view:changed','game:entered','game:left'];
  writeOff = transitions.map(e=>game.on(e,releaseWrites));
  if (rehearsal) off = transitions.map(e=>game.on(e,()=>{
    // While bytes are still loading, another original reader can supersede
    // this one. Only this selection's own applying lease may keep it open.
    if (e !== 'game:entered' || !ownsEntry?.()) j.close('changed');
  }));
  return j;
}
