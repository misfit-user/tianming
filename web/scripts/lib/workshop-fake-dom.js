'use strict';
// 新界面剧本工坊几支冒烟共用：一份只够工坊的界面（国师席、舆图章）开起来的假文档；把一个 ES 模块连同它一路 import 的文件找出来。
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..', '..');

// 假文档：元素、文字、类名、属性、事件，写字的格子有光标（换了字光标到末尾）；样式表一挂上就算载好，脚本一律载不上（要用的内核各支冒烟自己先装好）
function installFakeDom() {
  const onWindow = {};
  class Node {}
  class Text extends Node {
    constructor(t) { super(); this.data = String(t); this.parentNode = null; }
    get nodeType() { return 3; }
    get textContent() { return this.data; }
    replaceWith(...ns) { Element.prototype.replaceWith.apply(this, ns); }
    remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((x) => x !== this); this.parentNode = null; }
  }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: String(tag).toUpperCase(), childNodes: [], parentNode: null, attrs: new Map(), dataset: {}, className: '', listeners: {}, selectionStart: 0, selectionEnd: 0 });
      this.style = { setProperty(k, v) { if (k.startsWith('--')) this[k] = v; }, removeProperty(k) { delete this[k]; } };
    }
    get nodeType() { return 1; }
    get value() { return this.written ?? ''; }
    set value(v) { this.written = v; this.setSelectionRange(String(v).length); }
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
    replaceChildren(...ns) { if (this !== document.activeElement && this.contains(document.activeElement)) document.activeElement = null; for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...ns); }
    remove() { if (this.contains(document.activeElement)) document.activeElement = null; Text.prototype.remove.call(this); }   // 键盘在里头的，挪开、撤下就丢了，同浏览器一样
    insertBefore(n, at) { if (n.parentNode) n.remove(); this.childNodes.splice(at ? this.childNodes.indexOf(at) : this.childNodes.length, 0, n); n.parentNode = this; return n; }
    before(...list) { const p = this.parentNode; if (p) for (const n of list) p.insertBefore(n instanceof Node ? n : new Text(n), this); }
    after(n) { const p = this.parentNode; if (!p) return; if (n.parentNode) n.remove(); p.childNodes.splice(p.childNodes.indexOf(this) + 1, 0, n); n.parentNode = p; }
    get nextSibling() { const p = this.parentNode; return (p && p.childNodes[p.childNodes.indexOf(this) + 1]) || null; }
    replaceWith(...list) { const p = this.parentNode, ns = list.map((n) => (n instanceof Node ? n : new Text(n))); if (!p) return; for (const n of ns) if (n.parentNode) n.remove(); p.childNodes.splice(p.childNodes.indexOf(this), 1, ...ns); for (const n of ns) n.parentNode = p; this.parentNode = null; }
    get open() { return this.attrs.has('open'); }
    set open(v) { if (v) this.attrs.set('open', ''); else this.attrs.delete('open'); }
    get children() { return this.childNodes.filter((c) => c instanceof Element); }
    get childElementCount() { return this.children.length; }
    get lastElementChild() { return this.children.pop() || null; }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(t) { this.replaceChildren(String(t)); }
    get isConnected() { let x = this; while (x.parentNode) x = x.parentNode; return x === document.documentElement; }
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
    removeEventListener() {}
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    // 只认两种选择器：[data-某="值"]（工作台重画之后凭它把光标送回去）、[data-某]（一笔之后叫各格自己重画），别的一律当作没有
    querySelector(sel) { const m = /^\[data-([a-z]+)="(.*)"\]$/.exec(sel); return m ? this.find((e) => String(e.dataset[m[1]]) === m[2]) : null; }
    querySelectorAll(sel) { const m = /^\[data-([a-z]+)\]$/.exec(sel), out = []; if (m) (function walk(el) { for (const c of el.children) { if (m[1] in c.dataset) out.push(c); walk(c); } })(this); return out; }
    closest() { return null; }
    focus() { document.activeElement = this; }
    blur() { if (document.activeElement === this) document.activeElement = null; }
    setSelectionRange(a, b = a) { this.selectionStart = a; this.selectionEnd = b; }
    setRangeText(t, a, b) { this.value = this.value.slice(0, a) + t + this.value.slice(b); this.setSelectionRange(a + t.length); }
    scrollIntoView() {}
    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
    get offsetWidth() { return 0; }
    select() {}
    fire(t, init) { for (const fn of this.listeners[t] || []) fn(Object.assign({ type: t, target: this, preventDefault() {}, stopPropagation() {} }, init)); }
    // 走全程：窗口上抢先听的 → 自己 → 一层层往外 → 窗口（fire 只叫自己听见）
    send(t, init) {
      const e = Object.assign({ type: t, target: this, stopped: false, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = this.halted = true; } }, init);
      const heard = (first) => { if (!e.stopped) for (const x of [...(onWindow[t] || [])]) if (x.first === first && !e.halted) x.fn(e); };   // 拦了往下传，同在窗口上听的仍听得见
      heard(true);
      for (let n = this; n && !e.stopped; n = n.parentNode) for (const fn of n.listeners[t] || []) if (!e.halted) fn(e);
      heard(false);
      return e;
    }
    dispatchEvent(e) { return !this.send(e.type).prevented; }
    click() { this.fire('click'); }
    has(cls) { return this.classList.contains(cls); }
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
  globalThis.addEventListener = (t, fn, first = false) => { (onWindow[t] = onWindow[t] || []).push({ fn, first: first === true }); };
  globalThis.removeEventListener = (t, fn) => { onWindow[t] = (onWindow[t] || []).filter((x) => x.fn !== fn); };
  globalThis.CSS = { escape: (s) => String(s) };
  globalThis.innerWidth = 1920;
  globalThis.innerHeight = 1080;
  globalThis.getComputedStyle = () => ({ fontSize: '16px', getPropertyValue: () => '' });
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
  globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
}

// 假本机库：只够工坊的卷宗（一库几张表，按编号存取整条）。存进去、读出来的都是拷贝，同真库一样；
// 事务也照真库的脾气：一个库里先开的先办，前一个收了才轮到下一个；手上没活了自己收；半路作罢（abort、哪一笔写不进），写过的全退回去。
// 回一个把手：db(名) 看库里的表；spoil(表, 条) 回 true，那一笔就写不进；lag(库名) 每办一件慢多少毫秒；wrote 记着写过的条的编号
function installFakeIdb() {
  const dbs = new Map(), lines = new Map(), hand = { db: (name) => dbs.get(name), spoil: null, lag: null, wrote: [] };
  const later = (fn, ms = 0) => setTimeout(fn, ms);
  const copy = (v) => (v === undefined ? v : structuredClone(v));
  globalThis.IDBKeyRange = { bound: (lo, hi) => ({ lo, hi }) };
  const keysIn = (table, r) => [...table.keys()].filter((k) => (r === undefined ? true : typeof r === 'object' ? k >= r.lo && k <= r.hi : k === r)).sort();
  const transaction = (db) => {
    const tables = dbs.get(db), line = lines.get(db), jobs = [], back = [];   // line：这个库排着的事务，头一个正办着；各库各排各的
    const step = () => { const tx = line[0]; if (tx) tx.go(); };
    let shut = false;
    const end = (how) => { shut = true; line.splice(line.indexOf(tx), 1); if (how === 'abort') while (back.length) back.pop()(); tx['on' + (how === 'abort' ? 'abort' : 'complete')]?.(); later(step); };
    const ask = (run) => { if (shut) throw new Error('事务已经收了'); const r = {}; jobs.push({ r, run }); return r; };
    const write = (t, k, row) => {
      const had = t.has(k), was = t.get(k);
      back.push(() => { if (had) t.set(k, was); else t.delete(k); });
      if (row === undefined) t.delete(k); else t.set(k, row);
    };
    const tx = {
      go: () => later(() => {
        if (shut) return;
        const job = jobs.shift();
        if (!job) { end('done'); return; }
        try { job.r.result = job.run(); } catch (err) { job.r.error = tx.error = err; job.r.onerror?.(); later(() => { if (!shut) end('abort'); }); return; }
        job.r.onsuccess?.();
        later(step);
      }, hand.lag?.(db)),
      abort() { if (shut) throw new Error('事务已经收了'); end('abort'); },
      objectStore: (name) => {
        const t = tables.get(name);
        return {
          get: (id) => ask(() => copy(t.get(id))), getAll: (r) => ask(() => keysIn(t, r).map((k) => copy(t.get(k)))), getAllKeys: (r) => ask(() => keysIn(t, r)),
          put: (row) => { const kept = copy(row); return ask(() => { if (hand.spoil?.(name, kept)) throw new Error('库满了'); write(t, kept.id, kept); hand.wrote.push(kept.id); return kept.id; }); },
          delete: (r) => ask(() => { for (const k of keysIn(t, r)) write(t, k); })
        };
      }
    };
    line.push(tx);
    if (line.length === 1) step();
    return tx;
  };
  globalThis.indexedDB = {
    open(name) {
      const req = {};
      later(() => {
        const fresh = !dbs.has(name);
        if (fresh) { dbs.set(name, new Map()); lines.set(name, []); }
        const tables = dbs.get(name);
        req.result = {
          objectStoreNames: { contains: (t) => tables.has(t) }, createObjectStore: (t) => { tables.set(t, new Map()); return { createIndex() {} }; }, close() {},
          transaction: () => transaction(name)
        };
        if (fresh) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    }
  };
  return hand;
}

// 一个模块一路 import（静态）到的文件（相对 web 根）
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

// 工坊是 ES 模块，仓里没有 type:module：把几处入口连同它们一路引用的文件拷进临时目录，返回 load(rel)。目录用完自己删
function copyModules(dir, entries) {
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  for (const rel of new Set(entries.flatMap(importClosure))) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
  }
  return (rel) => import(pathToFileURL(path.join(dir, rel)).href);
}

// 暗房（adapter/workshop-pictures.js）要用的三样，假文档里没有：图（照 sizes 报大小；本文里写着「宽x高」的照那个；别的打不开）、
// 画布（drawn 记下画了什么；webp 关上就洗不出 WebP）、别处的文件（shelf：网址 → 回话）
function installDarkroom() {
  const sizes = new Map(), shelf = new Map(), drawn = [], room = { sizes, shelf, drawn, webp: true };
  const told = (u) => { const m = /^data:image\/[^,]+;base64,(.*)$/s.exec(u), wh = m && /(\d+)x(\d+)/.exec(Buffer.from(m[1], 'base64').toString('latin1')); return wh ? [Number(wh[1]), Number(wh[2])] : null; };
  let seq = 0;
  URL.createObjectURL = (b) => { const u = 'blob:' + (++seq); if (b.size0) sizes.set(u, b.size0); return u; };
  URL.revokeObjectURL = (u) => sizes.delete(u);
  globalThis.Image = class {
    set src(u) { this.from = u; const s = sizes.get(u) || told(u); setTimeout(() => { if (!s) return this.onerror(); [this.naturalWidth, this.naturalHeight] = s; this.onload(); }); }
  };
  const make = document.createElement;
  document.createElement = (t) => {
    const el = make(t);
    if (t !== 'canvas') return el;
    const log = [];
    drawn.push(log);
    el.getContext = () => ({ drawImage: (i, x, y, w, h) => log.push(['图', w, h, i.from]), fillRect() { log.push([this.globalCompositeOperation, this.fillStyle]); } });
    el.toBlob = (done, type, quality) => { const got = type === 'image/webp' && !room.webp ? 'image/png' : type; log.push([type, quality]); done(new Blob([got + ' ' + el.width + 'x' + el.height + ' ' + drawn.length + ' ' + '像'.repeat(900)], { type: got })); };
    return el;
  };
  const ask = globalThis.fetch;
  globalThis.fetch = async (url, init) => { const f = shelf.get(String(url)); return f === undefined ? ask(url, init) : f(); };
  return room;
}
// 一支笔：画布上写写画画的都应着，画成什么样不管（只要界面把该画的画得完）
function installBrush() {
  const make = document.createElement;
  document.createElement = (t) => {
    const el = make(t);
    if (t !== 'canvas') return el;
    // 量字给个十见方，调渐变给个接得住颜色的，别的动作应一声就是
    const reply = { width: 10, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 0, addColorStop() {} };
    const pen = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => reply), set: (o, k, v) => { o[k] = v; return true; } });
    el.getContext = (kind) => (kind === '2d' ? pen : null);
    el.toDataURL = () => 'data:image/png;base64,';
    return el;
  };
}
// 一份图文件：报得出大小（0 就是打不开的）
const pictureFile = (w, h, type = 'image/png') => Object.assign(new Blob([w + 'x' + h], { type }), w ? { size0: [w, h] } : null);

module.exports = { installFakeDom, installFakeIdb, installDarkroom, installBrush, pictureFile, importClosure, copyModules };
