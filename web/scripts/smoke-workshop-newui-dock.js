#!/usr/bin/env node
// 新界面剧本工坊 · 国师席（web/ui/workshop/agent/dock.js）掩卷再开。
//   席上的对话、没落笔的折子挂在工坊 session 上，再开工作台时原样还在；记事里那些钮（折子的落笔、请教的快答……）
//   是开它的那一席的。再开时若另起一席，那些钮就把话写进扔下的旧笺、提示落在旧席上——人看着点了没反应。
//   在一份够用的假文档上把席开两回（同一个 session）：头一回那一席的 say（记事里的钮握着的就是这类）写一句，
//   要落在眼前这一席的笺上与状态行里；眼前这一席的钮要找新开的工作台，不找掩掉的那个。
// 模块是 ES 模块：把 dock.js 连同它一路 import 的文件拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-dock] FAIL ' + msg);
  passed++;
}

// 只够国师席开起来的假文档：元素、文字、类名、属性、事件；样式表一挂上就算载好，脚本一律载不上（国师内核不在这里装）
function installFakeDom() {
  class Node {}
  class Text extends Node {
    constructor(t) { super(); this.data = String(t); this.parentNode = null; }
    get textContent() { return this.data; }
    remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((x) => x !== this); this.parentNode = null; }
  }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: String(tag).toUpperCase(), childNodes: [], parentNode: null, attrs: new Map(), dataset: {}, className: '', listeners: {}, value: '' });
      this.style = { setProperty() {} };
    }
    get classList() {
      const el = this;
      const list = () => el.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { el.className = [...new Set(list().concat(c))].join(' '); },
        remove: (...c) => { el.className = list().filter((x) => !c.includes(x)).join(' '); },
        contains: (c) => list().includes(c),
        toggle(c, on) { const want = on === undefined ? !list().includes(c) : !!on; if (want) this.add(c); else this.remove(c); return want; }
      };
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); }
    append(...ns) {
      for (const n of ns) { const c = n instanceof Node ? n : new Text(n); if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); }
      if (this === document.head) for (const n of ns) setTimeout(() => (n.tagName === 'LINK' ? n.onload?.() : n.onerror?.(new Error('假文档里不装脚本'))));
    }
    replaceChildren(...ns) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...ns); }
    remove() { Text.prototype.remove.call(this); }
    get children() { return this.childNodes.filter((c) => c instanceof Element); }
    get childElementCount() { return this.children.length; }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(t) { this.replaceChildren(String(t)); }
    get isConnected() { let x = this; while (x.parentNode) x = x.parentNode; return x === document.documentElement; }
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
    removeEventListener() {}
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    focus() { document.activeElement = this; }
    setSelectionRange() {}
    click() { for (const fn of this.listeners.click || []) fn({ type: 'click', target: this, preventDefault() {}, stopPropagation() {} }); }
    find(fn) { for (const c of this.children) { if (fn(c)) return c; const d = c.find(fn); if (d) return d; } return null; }
  }
  const document = {
    createElement: (t) => new Element(t), createElementNS: (_ns, t) => new Element(t), createTextNode: (t) => new Text(t),
    addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, activeElement: null,
    fonts: { load: () => new Promise(() => {}) }   // 字体不来，印就不画（假文档里没有画布）
  };
  document.documentElement = new Element('html');
  document.head = new Element('head');
  document.body = new Element('body');
  document.documentElement.append(document.head, document.body);
  globalThis.Node = Node;
  globalThis.document = document;
  globalThis.window = globalThis;
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
  globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
}

// dock.js 一路 import（静态）到的文件
function importClosure(entry) {
  const seen = new Set();
  (function walk(rel) {
    if (seen.has(rel)) return;
    seen.add(rel);
    const src = fs.readFileSync(path.join(WEB, rel), 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+'(\.[^']+)'|(?:^|\n)\s*import\s+'(\.[^']+)'/g)) walk(path.join(path.dirname(rel), m[1] || m[2]));
  })(entry);
  return [...seen];
}

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-dock-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const rel of importClosure('ui/workshop/agent/dock.js')) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const { createDock } = await import(pathToFileURL(path.join(dir, 'ui/workshop/agent/dock.js')).href);

    // 工坊 session 只一份（掩卷不丢）；每开一回工作台就是一个新的 shell，各记各收到的提示与开合
    const session = { doc: null, ui: { chapter: '' } };
    const shell = () => { const s = { session, notices: [], toggled: 0, notice: (t) => s.notices.push(t), confirm: async () => true, navigate() {}, focus() {} }; s.toggleDock = () => { s.toggled++; }; return s; };
    const first = shell();
    const a = await createDock(first);
    a.setDoc(null);
    a.dispose();   // 掩卷
    const second = shell();
    const b = await createDock(second);
    b.setDoc(null);
    const shown = b.el;   // 再开的工作台挂上的就是这一席
    const input = shown.find((e) => e.tagName === 'TEXTAREA' && e.className.includes('ag-in'));
    const status = shown.find((e) => e.className.includes('ag-status'));
    check(input && status, '眼前这一席有笺、有状态行');

    a.say('给主角一方补两位文臣');   // 掩卷前那一席留下的钮
    check(input.value === '给主角一方补两位文臣', '记事里留下的钮把话写在眼前的笺上（笺上：' + JSON.stringify(input.value) + '）');
    check(status.textContent.includes('话拟在笺上了'), '提示落在眼前这一席的状态行（状态行：' + JSON.stringify(status.textContent) + '）');

    const fold = shown.find((e) => e.tagName === 'BUTTON' && e.textContent === '收');
    check(fold, '席头有「收」');
    fold.click();
    check(second.toggled === 1 && first.toggled === 0, '席上的钮找新开的工作台（新 ' + second.toggled + '，旧 ' + first.toggled + '）');

    console.log('[smoke-workshop-newui-dock] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
