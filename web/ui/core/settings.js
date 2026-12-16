// 新前端自己的设置（画质分档、记数写法、动效、音量等）。游戏本身的设置（AI、存档等）仍归内核，经适配层读写。
// 存在 localStorage 的 tm_ui_settings 一项里；读写失败（隐私模式、配额满）就只在内存里生效。
import { bus } from './bus.js';
import { setNumeralStyle } from './numerals.js';
import { applyCursor } from './cursor.js';

const KEY = 'tm_ui_settings';
const DEFAULTS = {
  quality: 'auto',        // auto | high | medium | low
  numerals: 'cn',         // cn 汉字记数 | arabic 阿拉伯数字
  motion: 'full',         // full | less（少动效：只留淡入淡出）
  textSize: 'std',        // std 标准 | large 大 | xlarge 特大（正文四阶字号的倍数，见 kit/tokens.css --fs-k）
  cursor: 'own',          // own 本作（全游戏一只鎏金铜镞，见 core/cursor.js）| system 系统光标
  home: 'map',            // map 舆图为家（舆图铺满为主画面，御案只在案上之事时升起，见 docs/newui-foundation-20261005/universal-view.md）| desk 御案为家
  readout: 'ledger',      // 舆图为家右上的读数：ledger 竖排账簿 | sheet 横排账格 | scroll 横披（screens/readout.js；同志 11-29 定三式都留、默认竖排）
  v: 2,                   // 设置的版本：1 → 2 时主画面迁成舆图为家（同志 10-10 定「舆图为家，御案只是升华」；原默认书案为家，存下的设置里都写着它）
  musicVolume: 0.6,
  soundVolume: 0.8
};

const TEXT_K = { std: 1, large: 1.12, xlarge: 1.25 };

let values = { ...DEFAULTS };

function load() {
  let raw = null;
  try {
    raw = (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem(KEY);
  } catch (_e) {
    raw = null;
  }
  if (!raw) return;
  try {
    const saved = JSON.parse(raw);
    for (const k of Object.keys(DEFAULTS)) if (k in saved) values[k] = saved[k];
    // 旧版设置：主画面迁成舆图为家，只迁这一回（之后再切回书案为家照选的）
    if (!(Number(saved.v) >= 2)) { values.home = 'map'; values.v = 2; save(); }
  } catch (_e) {
    values = { ...DEFAULTS };
  }
}

function save() {
  try {
    (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem(KEY, JSON.stringify(values));
  } catch (_e) {
    // 存不下也照样生效，只是下次启动回到默认
  }
}

function applySideEffects() {
  setNumeralStyle(values.numerals);
  const reduce = values.motion === 'less' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.dataset.motion = reduce ? 'less' : 'full';
  document.documentElement.style.setProperty('--fs-k', String(TEXT_K[values.textSize] || 1));
  applyCursor(values.cursor);
}

export function installSettings() {
  load();
  applySideEffects();
  return { ...values };
}

export function getSetting(key) {
  return values[key];
}

// 新界面试看包：打包时主进程带 ?demo=1 开页（tools/newui/build-demo.cjs），启幕不列工坊、写一行说明
export function demoBuild() {
  return new URLSearchParams(location.search).has('demo');
}

// 主画面：?home=map|desk 开发时临时改，余者照典章「主画面」
export function homeMode() {
  const q = new URLSearchParams(location.search).get('home');
  return q === 'map' || q === 'desk' ? q : values.home;
}

export function setSetting(key, value) {
  if (!(key in DEFAULTS) || values[key] === value) return;
  values[key] = value;
  save();
  applySideEffects();
  bus.emit('settings:changed', { key, value });
}

export function allSettings() {
  return { ...values };
}

// 新/旧界面双向切换：读写 localStorage.tm_ui 并同步 URL 的 ?ui=new 参数后刷新页面
export function switchUiMode(mode) {
  const toNew = mode === 'new';
  try {
    if (toNew) (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem('tm_ui', 'new');
    else (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).removeItem('tm_ui');
  } catch (_e) { /* 隐私模式等写不了时只靠 URL 参数生效 */ }
  try {
    const u = new URL(location.href);
    if (toNew) u.searchParams.set('ui', 'new');
    else u.searchParams.delete('ui');
    location.href = u.toString();
  } catch (_e) {
    location.search = toNew ? '?ui=new' : '';
  }
}

// 浏览器全屏开关：新旧界面整页跳转后浏览器会退出全屏，供启幕页与典章随时切回全屏；移动端同时尝试锁定横屏
export function fullscreenSupported() {
  if (typeof document === 'undefined') return false;
  if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) return false;
  const root = document.documentElement;
  if (!root) return false;
  const hasFn = !!(root.requestFullscreen || root.webkitRequestFullscreen || root.msRequestFullscreen);
  if (!hasFn) return false;
  if (document.fullscreenEnabled === false || document.webkitFullscreenEnabled === false) return false;
  return true;
}

export function isBrowserFullscreen() {
  if (typeof document === 'undefined') return false;
  return !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
}

export function toggleBrowserFullscreen() {
  if (!fullscreenSupported()) return Promise.resolve(false);
  if (isBrowserFullscreen()) {
    window.__tmUserExitedFullscreen = true;
    const exitFn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (!exitFn) return Promise.resolve(false);
    try {
      return Promise.resolve(exitFn.call(document)).then(() => true, () => false);
    } catch (_e) {
      return Promise.resolve(false);
    }
  }
  window.__tmUserExitedFullscreen = false;
  if (typeof window.__tmRequestMobileLandscapeFullscreen === 'function') {
    return Promise.resolve(window.__tmRequestMobileLandscapeFullscreen()).then(() => true, () => false);
  }
  const root = document.documentElement;
  const reqFn = root.requestFullscreen || root.webkitRequestFullscreen || root.msRequestFullscreen;
  if (!reqFn) return Promise.resolve(false);
  let p;
  try {
    p = Promise.resolve(reqFn.call(root, { navigationUI: 'hide' })).catch(() => {
      try { return Promise.resolve(reqFn.call(root)).catch(() => false); } catch (_e2) { return false; }
    });
  } catch (_e) {
    p = Promise.resolve(false);
  }
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|HarmonyOS/i.test(navigator.userAgent || '');
  return p.then(() => {
    if ((coarse || uaMobile) && screen.orientation && typeof screen.orientation.lock === 'function') {
      try { return Promise.resolve(screen.orientation.lock('landscape')).catch(() => false); } catch (_e) { /* ignore */ }
    }
    return true;
  });
}

export function onFullscreenChange(fn) {
  if (typeof document === 'undefined' || typeof fn !== 'function') return () => {};
  const handler = () => fn(isBrowserFullscreen());
  document.addEventListener('fullscreenchange', handler);
  document.addEventListener('webkitfullscreenchange', handler);
  document.addEventListener('msfullscreenchange', handler);
  return () => {
    document.removeEventListener('fullscreenchange', handler);
    document.removeEventListener('webkitfullscreenchange', handler);
    document.removeEventListener('msfullscreenchange', handler);
  };
}
