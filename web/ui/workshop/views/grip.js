// 剧本工坊 · 国师席的宽窄：主案与席之间一道缝，左右拖；双击复原，←→ 也行。记在本机。
// 宽窄写进 --ws-dock-w（rem，随窗口等比）；再宽也给主案留够一张纸。
import { h } from '../../core/dom.js';

const PREF = 'tm.workshop.dockW';
export const BASE = 27, MIN = 22, MAX = 60;
const LEAVE = 54;                                // 目录与主案至少占的宽
export const fit = (w, room) => Math.max(MIN, Math.min(MAX, Math.max(MIN, room - LEAVE), w));

export function createGrip(root) {
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const room = () => window.innerWidth / rem();
  const load = () => { try { return Number(localStorage.getItem(PREF)) || BASE; } catch (_err) { return BASE; } };
  let want = load(), wide = 0;                   // want：你定的宽；wide：看折子时临时放宽到的（0 不放）
  const el = h('div.ws-grip', { role: 'separator', tabIndex: 0, 'aria-orientation': 'vertical', 'aria-label': '国师席宽窄', title: '左右拖：国师席宽窄；双击复原' });

  function apply() {
    const w = fit(wide || want, room());
    root.style.setProperty('--ws-dock-w', w.toFixed(2) + 'rem');
    el.setAttribute('aria-valuenow', String(Math.round(w)));
    return w;
  }
  function set(w, keep = true) {
    wide = 0;
    want = fit(w, room());
    apply();
    if (keep) try { localStorage.setItem(PREF, want.toFixed(2)); } catch (_err) { /* 记不下就只这一回 */ }
  }
  el.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    root.classList.add('gripping');
    const x0 = e.clientX, w0 = fit(wide || want, room()), r = rem();
    const move = (ev) => set(w0 + (x0 - ev.clientX) / r, false);
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      root.classList.remove('gripping');
      set(want);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
  el.addEventListener('dblclick', () => set(BASE));
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); set(want + (e.key === 'ArrowLeft' ? 1 : -1)); }
    else if (e.key === 'Home') { e.preventDefault(); set(BASE); }
  });
  window.addEventListener('resize', apply);
  apply();
  return {
    el,
    // 看折子、看大表时放宽到 w；再调一回复原
    widen(w) { wide = w > want ? w : 0; apply(); },
    isWide: () => !!wide,
    dispose: () => window.removeEventListener('resize', apply)
  };
}
