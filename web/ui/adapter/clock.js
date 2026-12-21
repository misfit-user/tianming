// 即时时钟与统一 30 日月结适配层：唯一触碰内核 TM.Clock / GM / P 的新前端入口。
// 界面层一律经 game.clock 读写时速、自动暂停开关与时钟事件。
const w = window;
const G = () => w.GM || null;
const C = () => (w.TM && w.TM.Clock) || null;

const AUTO_PAUSE_KEYS = ['battle', 'interaction', 'monthly', 'modal', 'deadline', 'invalidated'];
const DEFAULT_AUTO_PAUSE = { battle: true, interaction: true, monthly: true, modal: true, deadline: true, invalidated: true };

function fallbackState() {
  return {
    enabled: false,
    speed: 0,
    paused: true,
    busy: !!(G() && G().busy),
    settling: false,
    modalSuspended: false,
    day: 0,
    turn: (G() && Number(G().turn)) || 1,
    monthlyDays: 30,
    daysSinceMonthly: 0,
    daysUntilMonthly: 30,
    monthlySeq: 0,
    daysSinceInference: 0,
    inferenceSeq: 0,
    totalDaysWalked: 0,
    timelinePending: 0,
    timelinePendingPublic: 0,
    timelineReview: 0,
    monthlyMode: 'pause',
    inferenceScale: { elapsedDays: 0, monthlySinceInference: 0, pendingReviews: 0, pendingTimeline: 0, activeMarches: 0, scale: 'light', label: '轻推', estCalls: 4 },
    maxIntervalReached: false,
    autoPause: { ...DEFAULT_AUTO_PAUSE },
    lastPauseReason: null
  };
}

export function state() {
  const clk = C();
  return clk && typeof clk.getState === 'function' ? clk.getState(G()) : fallbackState();
}

export function autoPause() {
  const clk = C();
  if (clk && typeof clk.getAutoPause === 'function') return clk.getAutoPause(G());
  const pref = w.P && w.P.conf && w.P.conf.clockAutoPause;
  const out = {};
  for (const k of AUTO_PAUSE_KEYS) {
    out[k] = pref && typeof pref[k] === 'boolean' ? pref[k] : DEFAULT_AUTO_PAUSE[k];
  }
  return out;
}

export function setAutoPause(patch) {
  if (!patch || typeof patch !== 'object') return autoPause();
  if (w.P) {
    w.P.conf = w.P.conf || {};
    const cur = autoPause();
    const next = { ...cur };
    for (const k of AUTO_PAUSE_KEYS) {
      if (typeof patch[k] === 'boolean') next[k] = patch[k];
    }
    w.P.conf.clockAutoPause = next;
    if (typeof patch.monthly === 'boolean') {
      if (!patch.monthly) w.P.conf.clockMonthlyMode = 'continue';
      else if (w.P.conf.clockMonthlyMode === 'continue') w.P.conf.clockMonthlyMode = 'pause';
    }
    try {
      if (typeof w.saveP === 'function') w.saveP({ light: true });
    } catch (_e) { /* 偏好落盘失败不阻断本局生效 */ }
  }
  const clk = C();
  if (clk && typeof clk.setAutoPause === 'function') return clk.setAutoPause(patch, G());
  return autoPause();
}

export function monthlyMode() {
  const clk = C();
  if (clk && typeof clk.getMonthlyMode === 'function') return clk.getMonthlyMode(G());
  const m = w.P && w.P.conf && w.P.conf.clockMonthlyMode;
  return ['pause', 'continue', 'auto_infer'].includes(m) ? m : (autoPause().monthly ? 'pause' : 'continue');
}

export function setMonthlyMode(mode) {
  const m = String(mode || '').trim();
  if (!['pause', 'continue', 'auto_infer'].includes(m)) return monthlyMode();
  if (w.P) {
    w.P.conf = w.P.conf || {};
    w.P.conf.clockMonthlyMode = m;
    const ap = autoPause();
    w.P.conf.clockAutoPause = { ...ap, monthly: m !== 'continue' };
    try {
      if (typeof w.saveP === 'function') w.saveP({ light: true });
    } catch (_e) { /* 偏好落盘失败不阻断本局生效 */ }
  }
  const clk = C();
  if (clk && typeof clk.setMonthlyMode === 'function') return clk.setMonthlyMode(m, G());
  return m;
}

export function enable(opts = {}) {
  const clk = C();
  const g = G();
  if (!clk || !g) return state();
  const pref = w.P && w.P.conf && w.P.conf.clockAutoPause;
  const prefMode = w.P && w.P.conf && w.P.conf.clockMonthlyMode;
  clk.enable(g, {
    ...opts,
    ...(pref && typeof pref === 'object' ? { autoPause: pref } : {}),
    ...(prefMode ? { monthlyMode: prefMode } : {})
  });
  return clk.getState(g);
}

export function disable() {
  const clk = C();
  if (clk && typeof clk.disable === 'function') clk.disable(G());
  return state();
}

export function setSpeed(speed, reason) {
  const clk = C();
  if (!clk || typeof clk.setSpeed !== 'function') return state();
  return clk.setSpeed(speed, reason);
}

export function pause(reason) {
  const clk = C();
  if (!clk || typeof clk.pause !== 'function') return state();
  return clk.pause(reason);
}

export function togglePause() {
  const clk = C();
  if (!clk || typeof clk.togglePause !== 'function') return state();
  return clk.togglePause();
}

export function suspendForModal(key) {
  const clk = C();
  return !!(clk && typeof clk.suspendForModal === 'function' && clk.suspendForModal(key));
}

export function resumeFromModal(key) {
  const clk = C();
  if (clk && typeof clk.resumeFromModal === 'function') clk.resumeFromModal(key);
}

export async function stepDay(opts) {
  const clk = C();
  if (!clk || typeof clk.stepDay !== 'function') return { ok: false, reason: 'clock-missing' };
  return clk.stepDay(G(), opts);
}

export function setMonthlyPaint(fn) {
  C()?.setMonthlyPaint?.(fn);
}

let bridged = false;
export function installClockBridge(bus) {
  if (bridged || !bus) return;
  const clk = C();
  if (!clk || typeof clk.on !== 'function') return;
  bridged = true;
  // 历史事件等旧弹窗被接到新界面根下，不经过展卷栈。最后一层收起才释放自己的暂停。
  const root = w.document?.getElementById('tm-newui-root');
  if (root && w.MutationObserver) {
    const syncLegacy = () => {
      if (root.querySelector(':scope > .generic-modal-overlay.tm-legacy-pass')) suspendForModal('legacy-dialog');
      else resumeFromModal('legacy-dialog');
    };
    new w.MutationObserver(syncLegacy).observe(root, { childList: true });
    bus.on?.('game:entered', syncLegacy);
    syncLegacy();
  }
  for (const ev of ['clock:shichen', 'clock:day', 'clock:month', 'clock:monthly:start', 'clock:state', 'clock:pause', 'clock:reminder', 'clock:auto-infer', 'clock:error']) {
    clk.on(ev, (payload) => bus.emit(ev, payload || {}));
  }
}
