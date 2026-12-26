// 剧本工坊（著卷）的总口：openWorkshop({ stage, onPlaytest(sid, mode), onClose(why) }) 打开全屏工作台。
// onClose 的 why：'playtest'（交去试玩，启幕不必复亮）或 undefined（掩卷）。
// 稿子留在本模块的 session 里：掩卷、试玩回来，再开还是那一卷那一处。
import { createShell, newUiState } from './views/shell.js';

const session = { doc: null, project: null, ui: newUiState(), unsaved: false, savedAt: null, autosavedRev: -1, resume: null };
let current = null;
let cssReady = null;

function ensureCss() {
  if (!cssReady) {
    cssReady = new Promise((resolve) => {
      const href = new URL('./workshop.css', import.meta.url).href;
      if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href)) { resolve(); return; }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = () => resolve();
      link.onerror = () => { console.warn('[workshop] 样式表没载入'); resolve(); };
      document.head.append(link);
    });
  }
  return cssReady;
}

// 国师席、舆图各自懒载：不开工坊不载，开了工坊不点舆图也不载
const extensions = {
  dock: (api) => import('./agent/dock.js').then((m) => m.createDock(api)),
  atlas: (api) => import('./atlas/atlas.js').then((m) => m.createAtlas(api))
};

export async function openWorkshop({ stage = null, onPlaytest = null, onClose = null } = {}) {
  if (current) return current;
  await ensureCss();
  current = createShell({ session, stage, onPlaytest, extensions,
    onClose: (why) => { current = null; onClose?.(why); } });
  return current;
}

export function workshopOpen() {
  return !!current;
}

// 开发与冒烟用：拿到当前的稿子
export function workshopSession() {
  return session;
}
