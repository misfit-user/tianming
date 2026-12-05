// 即时时钟与统一 30 日月结适配层：唯一触碰内核 TM.Clock / GM / P 的新前端入口。
// 界面层一律经 game.clock 读写时速、自动暂停开关与时钟事件。
const w = window;
const G = () => w.GM || null;
const C = () => (w.TM && w.TM.Clock) || null;

const DEFAULT_AUTO_PAUSE = { battle: true, interaction: true, monthly: true, modal: true };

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
  return {
    battle: pref && typeof pref.battle === 'boolean' ? pref.battle : true,
    interaction: pref && typeof pref.interaction === 'boolean' ? pref.interaction : true,
    monthly: pref && typeof pref.monthly === 'boolean' ? pref.monthly : true,
    modal: pref && typeof pref.modal === 'boolean' ? pref.modal : true
  };
}

export function setAutoPause(patch) {
  if (!patch || typeof patch !== 'object') return autoPause();
  if (w.P) {
    w.P.conf = w.P.conf || {};
    const cur = autoPause();
    const next = { ...cur };
    for (const k of ['battle', 'interaction', 'monthly', 'modal']) {
      if (typeof patch[k] === 'boolean') next[k] = patch[k];
    }
    w.P.conf.clockAutoPause = next;
    try {
      if (typeof w.saveP === 'function') w.saveP({ light: true });
    } catch (_e) { /* 偏好落盘失败不阻断本局生效 */ }
  }
  const clk = C();
  if (clk && typeof clk.setAutoPause === 'function') return clk.setAutoPause(patch, G());
  return autoPause();
}

export function enable(opts = {}) {
  const clk = C();
  const g = G();
  if (!clk || !g) return state();
  const pref = w.P && w.P.conf && w.P.conf.clockAutoPause;
  clk.enable(g, { ...opts, ...(pref && typeof pref === 'object' ? { autoPause: pref } : {}) });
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

let bridged = false;
export function installClockBridge(bus) {
  if (bridged || !bus) return;
  const clk = C();
  if (!clk || typeof clk.on !== 'function') return;
  bridged = true;
  for (const ev of ['clock:day', 'clock:month', 'clock:monthly:start', 'clock:state', 'clock:pause', 'clock:error']) {
    clk.on(ev, (payload) => bus.emit(ev, payload || {}));
  }
}
