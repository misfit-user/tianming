#!/usr/bin/env node
// 新界面光标（web/ui/core/cursor.js）：全游戏一只鎏金铜镞，系统画；典章「光标：本作／系统」（web/ui/core/settings.js 的 cursor 一项）。
// 实跑造图、造样式、挂样式，再连设置一起跑：默认本作、改系统即撤、存下的下次照用、旧存档没有这一项的照默认。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块）；页面上的 document、localStorage 用桩。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-cursor] FAIL ' + msg);
  passed++;
}

// SVG 标签成对、引用的渐变都有定义
function svgProblems(svg) {
  const stack = [];
  for (const [tag] of svg.matchAll(/<[^>]+>/g)) {
    if (tag.startsWith('</')) {
      const name = tag.slice(2, -1).trim();
      if (stack.pop() !== name) return `收尾的 ${tag} 对不上`;
    } else if (!tag.endsWith('/>')) {
      stack.push(tag.slice(1).split(/[\s>]/)[0]);
    }
  }
  if (stack.length) return `没收尾：${stack.join('、')}`;
  const ids = new Set([...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const missing = [...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]).filter((id) => !ids.has(id));
  return missing.length ? `引用了没定义的 ${missing.join('、')}` : '';
}

// 假页面：只有挂样式、记 data-cursor 用到的几样
function fakeDoc() {
  const head = [];
  return {
    head: { appendChild: (el) => { head.push(el); return el; } },
    documentElement: { dataset: {}, style: { setProperty() {} } },
    createElement: (tag) => ({ tag, id: '', textContent: '', dataset: {} }),
    getElementById: (id) => head.find((el) => el.id === id) || null,
    styles: head
  };
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-cursor-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    fs.mkdirSync(path.join(dir, 'core'));
    for (const f of ['core/cursor.js', 'core/settings.js', 'core/bus.js', 'core/numerals.js']) fs.copyFileSync(path.join(WEB, 'ui', f), path.join(dir, f));
    const url = (f) => pathToFileURL(path.join(dir, f)).href;
    const { cursorSvg, cursorValues, cursorCss, applyCursor } = await import(url('core/cursor.js'));

    // ———— 图 ————
    const one = cursorSvg(32), two = cursorSvg(64);
    check(svgProblems(one) === '', '一倍图是完整的 SVG：' + svgProblems(one));
    check(/^<svg [^>]*width="32" height="32" viewBox="0 0 32 32"/.test(one), '一倍图 32 像素见方，画在 32 格里');
    check(/^<svg [^>]*width="64" height="64" viewBox="0 0 32 32"/.test(two), '二倍图 64 像素见方，同一张画');
    check(two.replace('width="64" height="64"', 'width="32" height="32"') === one, '一倍、二倍只差图的大小');

    // ———— cursor 的三种写法 ————
    const values = cursorValues();
    const uris = (v) => [...v.matchAll(/url\("data:image\/svg\+xml,([^"]*)"\)/g)].map((m) => decodeURIComponent(m[1]));
    check(values.length === 3, '三种写法');
    check(values.every((v) => v.endsWith(' 2 2, default')), '三种都是热点在镞尖 (2,2)、图载不出时退回系统箭头');
    check(values[0].startsWith('url(') && uris(values[0]).join() === one, '头一种只用一倍图');
    check(values[1].startsWith('-webkit-image-set(') && values[2].startsWith('image-set('), '后两种是带前缀、不带前缀的 image-set');
    for (const v of values.slice(1)) {
      const [a, b] = uris(v);
      check(a === one && b === two && v.includes('") 1x, url("') && v.includes('") 2x)'), 'image-set 里一倍图标 1x、二倍图标 2x');
    }

    // ———— 样式：盖住各处，打字的地方仍是竖线 ————
    const css = cursorCss();
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), decls: m[2].split(';').map((d) => d.trim()).filter(Boolean) }));
    check(rules.length === 2, '两条样式');
    check(rules[0].sel === 'html[data-cursor="own"], html[data-cursor="own"] *', '头一条管整页每个元素，只在本作时');
    check(rules[0].decls.join('|') === values.map((v) => `cursor: ${v} !important`).join('|'), '头一条依次写三种，都带 !important（盖得住各处原写的、脚本写在元素上的）');
    check(rules[1].sel.startsWith('html[data-cursor="own"] :is(') && /\binput\[type="text"\]/.test(rules[1].sel) && /\btextarea\b/.test(rules[1].sel) && rules[1].sel.includes('input:not([type])'),
      '第二条管输入框、多行输入、没写类型的输入框');
    check(!/checkbox|range|button|select/.test(rules[1].sel), '勾选、拖条、按钮、下拉不算打字的地方');
    check(rules[1].decls.join('|') === 'cursor: text !important', '打字的地方是系统竖线');

    // ———— 挂样式 ————
    const doc = fakeDoc();
    applyCursor('system', doc);
    check(doc.documentElement.dataset.cursor === 'system' && doc.styles.length === 0, '系统：只记 data-cursor，不挂样式');
    applyCursor('own', doc);
    check(doc.documentElement.dataset.cursor === 'own' && doc.styles.length === 1 && doc.styles[0].id === 'tm-cursor' && doc.styles[0].textContent === css, '本作：挂上 #tm-cursor 那条样式');
    check(!!doc.styles[0].dataset.ui, '样式带新前端的 data-ui 记号（不带就被当老界面样式停用）');
    applyCursor('own', doc);
    applyCursor(undefined, doc);
    check(doc.styles.length === 1 && doc.documentElement.dataset.cursor === 'own', '再挂不重复；没给就当本作');
    applyCursor('system', doc);
    check(doc.documentElement.dataset.cursor === 'system', '切回系统：data-cursor 换成 system，样式只认 own，不再生效');

    // ———— 连设置一起：默认本作、改了即用且存下、下次照存的、旧存档照默认 ————
    const store = new Map();
    globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
    globalThis.window = { matchMedia: () => ({ matches: false }) };
    let n = 0;
    const fresh = async () => { globalThis.document = fakeDoc(); return import(url('core/settings.js') + '?n=' + (++n)); };

    let s = await fresh();
    s.installSettings();
    check(s.getSetting('cursor') === 'own' && document.documentElement.dataset.cursor === 'own' && document.styles.length === 1, '头一回开：默认本作，样式挂上');
    const { bus } = await import(url('core/bus.js'));
    const heard = [];
    const off = bus.on('settings:changed', (p) => heard.push(p));
    s.setSetting('cursor', 'system');
    off();
    check(document.documentElement.dataset.cursor === 'system', '典章改系统：即刻撤');
    check(JSON.parse(store.get('tm_ui_settings')).cursor === 'system', '改了存下');
    check(heard.length === 1 && heard[0].key === 'cursor' && heard[0].value === 'system', '照常发 settings:changed');

    s = await fresh();
    s.installSettings();
    check(s.getSetting('cursor') === 'system' && document.documentElement.dataset.cursor === 'system' && document.styles.length === 0, '下次开：照存的系统，不挂样式');
    s.setSetting('cursor', 'own');
    check(document.documentElement.dataset.cursor === 'own' && document.styles.length === 1, '再改回本作：样式挂上');

    store.set('tm_ui_settings', JSON.stringify({ quality: 'low', home: 'desk', v: 2 }));
    s = await fresh();
    s.installSettings();
    check(s.getSetting('cursor') === 'own' && s.getSetting('home') === 'desk' && document.documentElement.dataset.cursor === 'own', '旧存的设置没有光标一项：照默认本作，别的照存的');

    console.log(`[smoke-newui-cursor] PASS ${passed} 项`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
