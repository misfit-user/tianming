// 新前端入口：index.html 在开关开着（?ui=new 或 localStorage tm_ui=new）时动态载入这里。
// 老内核照旧由 index.html 载入；这里挂上新前端自己的样式与根节点，再按模式起步。
//   默认：应用壳（启幕 → 御案 …）
//   ?bench=kernel：适配层台（开天启、读数、存读档），开发自检用
import { installViewport } from './core/viewport.js';
import { installSettings } from './core/settings.js';
import { installOrnaments, installTiao } from './kit/index.js';
import { isRemoteUrl, retryUrl, mapLimit } from './core/net.js';

const base = new URL('./', import.meta.url).href;

async function addStyle(href) {
  const full = base + href;
  const attempts = isRemoteUrl(full) ? 3 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const ok = await new Promise((resolve) => {
      let settled = false;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = retryUrl(full, attempt);
      link.dataset.newui = '1';                     // 停用老样式表时认得出自己的
      const timer = isRemoteUrl(full) ? setTimeout(() => {
        if (settled) return;
        settled = true;
        link.remove();
        resolve(false);
      }, 15000) : null;
      link.onload = () => { if (!settled) { settled = true; if (timer) clearTimeout(timer); resolve(true); } };
      link.onerror = () => { if (!settled) { settled = true; if (timer) clearTimeout(timer); link.remove(); resolve(false); } };
      document.head.append(link);
    });
    if (ok) return true;
    if (attempt + 1 < attempts) await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
  }
  console.warn('[newui] 样式表重试后仍载入失败：', href);
  return false;
}

const STYLES = ['kit/tokens.css', 'kit/fonts.css', 'kit/fonts-print.css', 'kit/qi.css', 'kit/readout.css', 'kit/zhangbu.css', 'kit/ce.css', 'kit/xiang.css', 'kit/juanshen.css', 'kit/jing.css', 'scene/scene.css', 'screens/screens.css', 'screens/title.css', 'screens/changjuan.css', 'screens/feng.css', 'screens/xuanjuan.css', 'screens/anjian.css', 'screens/kaichang.css', 'screens/docket.css', 'screens/issues.css', 'screens/atlas.css', 'screens/edict.css', 'screens/letters.css', 'screens/audience.css', 'screens/offices.css', 'screens/fiscal.css', 'screens/court.css', 'screens/army.css', 'screens/guoshi.css', 'screens/realm.css', 'screens/archive.css', 'screens/bio.css', 'screens/mizhao.css', 'screens/prison.css', 'screens/endgame.css', 'screens/fangzhi.css', 'screens/wenyuan.css', 'screens/keju.css', 'screens/gaizhi.css', 'screens/turnveil.css', 'screens/battle.css', 'screens/keyi.css', 'screens/wentian.css', 'screens/gongwei.css', 'screens/help.css', 'screens/world.css', 'screens/mapmarks.css', 'screens/mapslips.css', 'screens/renwu.css'];

async function start() {
  await mapLimit(STYLES, isRemoteUrl(base) ? 6 : STYLES.length, addStyle);
  const root = document.createElement('div');
  root.id = 'tm-newui-root';
  root.className = 'q-root';
  document.body.append(root);
  installViewport();
  installSettings();
  installOrnaments();
  installTiao();
  const mode = new URLSearchParams(location.search).get('bench');
  if (mode === 'kernel') {
    const { runKernelBench } = await import('./dev/kernel-bench.js');
    await runKernelBench(root);
    return;
  }
  const { startApp } = await import('./app.js');
  await startApp(root);
}

start().catch((err) => {
  console.error('[newui] 启动失败', err);
  const msg = String(err && err.message || err);
  document.body.dataset.newuiError = msg;
  const splash = document.getElementById('tm-boot-splash');
  if (splash && window.__tmBootSplash && typeof window.__tmBootSplash.fail === 'function') {
    window.__tmBootSplash.fail('新界面启动失败：' + msg);
    return;
  }
  const host = document.getElementById('tm-newui-root') || document.body;
  const box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483640;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;background:rgba(18,10,6,.96);color:#f0dfb0;font-family:"STKaiti","KaiTi",serif;text-align:center;';
  const title = document.createElement('div');
  title.style.cssText = 'font-size:22px;letter-spacing:.2em;';
  title.textContent = '新界面启动失败';
  const detail = document.createElement('div');
  detail.style.cssText = 'max-width:520px;font-size:14px;line-height:1.7;color:#f3b0a2;word-break:break-all;';
  detail.textContent = msg;
  const acts = document.createElement('div');
  acts.style.cssText = 'display:flex;gap:12px;margin-top:6px;';
  const mkBtn = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'padding:8px 18px;border:1px solid rgba(219,187,111,.55);border-radius:3px;background:rgba(24,15,9,.9);color:#f3ddb0;font:inherit;font-size:14px;letter-spacing:.12em;cursor:pointer;';
    b.onclick = fn;
    return b;
  };
  acts.append(
    mkBtn('刷新重试', () => location.reload()),
    mkBtn('切回旧界面', () => {
      try { localStorage.removeItem('tm_ui'); } catch (_e) { /* ignore */ }
      try { const u = new URL(location.href); u.searchParams.delete('ui'); location.href = u.toString(); } catch (_e) { location.search = ''; }
    })
  );
  box.append(title, detail, acts);
  host.append(box);
});
