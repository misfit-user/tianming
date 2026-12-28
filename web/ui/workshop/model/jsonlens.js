// 大 JSON 只翻要看的那一层：几十、几百兆的（别家的地图、整卷剧本）不整份解析。要看哪一层，就把那一层各项从哪儿到哪儿记下来（inside），
// 要哪一项再进去；到了要紧的那一小块，才照 JSON 读出来（load）。文件须是 UTF-8 的 Blob：结构上的符号都是单字节，照字节走就行。
import { BLOCK, bytesOf } from './encoding.js';

// 一个字节是什么：1 空白 2 开括号 3 收括号 4 引号 5 逗号 6 冒号，别的 0
const KIND = new Uint8Array(256);
for (const [k, codes] of [[1, [9, 10, 13, 32]], [2, [91, 123]], [3, [93, 125]], [4, [34]], [5, [44]], [6, [58]]]) for (const c of codes) KIND[c] = k;
const TYPE = { 123: 'object', 91: 'array', 34: 'string', 116: 'boolean', 102: 'boolean', 110: 'null' };
for (const c of '-0123456789') TYPE[c.charCodeAt(0)] = 'number';
const utf8 = new TextDecoder('utf-8');
const bad = (why) => Object.assign(new Error(why), { code: 'json' });
const NAMES = ['name', 'NAME', 'title', 'label', 'id', 'sid'];
export const bytes = (n) => (n < 1024 ? n + 'B' : n < 1048576 ? Math.round(n / 1024) + 'KB' : (n / 1048576).toFixed(1) + 'MB');

export function createLens(blob) {
  const layers = new Map(), blocks = new Map();
  let top = null;
  async function block(i) {
    const b = blocks.get(i) || await bytesOf(blob, i * BLOCK, (i + 1) * BLOCK);
    blocks.delete(i);
    blocks.set(i, b);
    if (blocks.size > 4) blocks.delete(blocks.keys().next().value);
    return b;
  }
  const text = async (a, b) => utf8.decode(await bytesOf(blob, a, b));

  // 从 from 起把一层里的各项走一遍 → { items: [{ k 键（数组没有）, a, b 从哪到哪, t 是什么 }], end 这一层收在哪儿 }。
  // bare：没有括号的最外头，几份 JSON 接着写的（JSONL）
  async function walk(from, bare) {
    const items = [], late = [], object = !bare && (await block(Math.floor(from / BLOCK)))[from % BLOCK] === 123;
    let at = bare ? from : from + 1, depth = 0, quote = -1, slashes = 0, item = null, key = null, want = object ? 'key' : 'value', last = -1;
    const shut = () => { if (item) { item.b = last + 1; items.push(item); item = null; } };
    const done = async (end) => { shut(); for (const [k, a, b] of late) k.k = JSON.parse(await text(a, b)); return { items, end }; };
    for (;;) {
      if (at >= blob.size) { if (!bare || depth || quote >= 0) throw bad('写到一半断了，' + (quote >= 0 ? '引号' : '括号') + '没有收'); return done(at); }
      const no = Math.floor(at / BLOCK), b = await block(no), base = no * BLOCK, n = b.length;
      let i = at - base;
      while (i < n) {
        if (quote >= 0) {   // 引号里头：径直跳到下一个引号，数数前面有几道反斜杠
          const j = b.indexOf(34, i), stop = j < 0 ? n : j;
          let k = stop;
          while (k > i && b[k - 1] === 92) k--;
          slashes = stop - k + (k === i ? slashes : 0);
          i = stop;
          if (j < 0) break;
          i++;
          const cut = slashes % 2 === 0;
          slashes = 0;
          if (!cut) continue;
          if (!depth) {
            last = base + j;
            if (want === 'key') {
              key = {};
              if (quote >= base) key.k = JSON.parse(utf8.decode(b.subarray(quote - base, j + 1))); else late.push([key, quote, last + 1]);
              want = 'colon';
            }
          }
          quote = -1;
          continue;
        }
        if (depth) {   // 更里头的：只数括号、跳引号
          let k = 0;
          while (i < n && (k = KIND[b[i]]) !== 4 && !(k === 3 && depth === 1)) { if (k === 2) depth++; else if (k === 3) depth--; i++; }
          if (i === n) break;
          if (k === 4) quote = base + i; else { depth = 0; last = base + i; }
          i++;
          continue;
        }
        const c = b[i], k = KIND[c];
        if (k === 1) { i++; continue; }
        if (k === 3) { if (bare) throw bad('多出一个收尾的括号'); return done((shut(), base + i + 1)); }
        if (k === 5) { shut(); key = null; want = object ? 'key' : 'value'; i++; continue; }
        if (k === 6 && want === 'colon') { want = 'value'; i++; continue; }
        if (bare && item && last < base + i - 1) shut();   // 上一份写完了，隔开又起一份
        if (want === 'colon' || (want === 'key' ? k !== 4 : !item && !TYPE[c])) throw bad('第 ' + (base + i + 1) + ' 个字节起，写得不合规矩');
        if (want === 'value' && !item) { item = Object.assign(key || {}, { a: base + i, b: 0, t: TYPE[c] }); key = null; }
        if (k === 4) quote = base + i; else if (k === 2) depth = 1; else last = base + i;
        i++;
      }
      at = base + i;
    }
  }
  const layer = (from, bare) => {
    const id = bare ? 'top' : from;
    if (!layers.has(id)) layers.set(id, walk(from, bare));
    return layers.get(id);
  };
  // 最外头：就一份 JSON 的是它；几份接着写的，当一个数组
  async function root() {
    if (top) return top;
    const head = await block(0);
    let a = head[0] === 0xEF && head[1] === 0xBB ? 3 : 0;
    while (a < head.length && KIND[head[a]] === 1) a++;
    if (a >= head.length) throw bad('里头是空的');
    if (KIND[head[a]] === 2) {
      const { end } = await layer(a, false), rest = await bytesOf(blob, end, end + 4096);
      if (rest.every((c) => KIND[c] === 1)) return top = { a, b: end, t: TYPE[head[a]] };
    }
    const { items } = await layer(a, true);
    return top = items.length === 1 ? items[0] : { a, b: blob.size, t: 'array', bare: true };
  }
  const inside = async (n) => (n.t === 'object' || n.t === 'array' ? (await layer(n.a, !!n.bare)).items : []);
  const size = (n) => n.b - n.a;
  async function load(n) {
    if (n.bare) return Promise.all((await inside(n)).map(load));
    try { return JSON.parse(await text(n.a, n.b)); } catch (e) { throw bad('这一段不是规矩的 JSON：' + ((e && e.message) || e)); }
  }
  // 一条自己的名字、编号
  async function calls(n) {
    if (n.t !== 'object') return [];
    const own = (await inside(n)).filter((x) => NAMES.includes(x.k) && (x.t === 'string' || x.t === 'number') && size(x) < 400).sort((x, y) => NAMES.indexOf(x.k) - NAMES.indexOf(y.k));
    return Promise.all(own.map(async (x) => String(await load(x))));
  }
  // 给人看的名字：自己没有的（地图要素），看 properties 里的
  async function nameOf(n) {
    const own = (await calls(n))[0];
    if (own) return own;
    const props = n.t === 'object' && (await inside(n)).find((x) => x.k === 'properties');
    return (props && (await calls(props))[0]) || '';
  }
  // 一层里有哪些 → { count, rows: [{ key 键、第几条, type, size, text 短的照写, name 这一条叫什么 }] }
  async function rows(n, from, most) {
    const list = await inside(n), deep = (x) => x.t === 'object' || x.t === 'array';
    return { count: list.length, rows: await Promise.all(list.slice(from, from + most).map(async (x, i) => ({ key: n.t === 'object' ? x.k : from + i, type: x.t, size: size(x),
      text: !deep(x) && size(x) <= 80 ? JSON.stringify(await load(x)) : '', name: n.t === 'object' ? '' : await nameOf(x) }))) };
  }
  // 说给国师的，一条一句：短的写出来，长的说是什么、多大
  async function outline(n, from, most) {
    const { count, rows: list } = await rows(n, from, most);
    return { count, rows: list.map((x) => x.key + (n.t === 'object' ? '：' : ' ') + (x.text || (x.name || x.type) + ' ' + bytes(x.size))) };
  }
  // 照路径找：a.b[3].c；数组里也可写名字、编号。→ 那一处；没有 → { missing: 走到哪一段断的, near: 那里有哪些键, count: 几项 }
  async function find(path) {
    let n = await root(), way = '';
    for (const seg of String(path == null ? '' : path).replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)) {
      const list = await inside(n);
      let next = n.t === 'object' ? list.find((x) => x.k === seg) : /^\d+$/.test(seg) ? list[+seg] : null;
      if (!next && n.t === 'array' && list.length <= 5000) for (const x of list) if ((await calls(x)).includes(seg)) { next = x; break; }
      if (!next) return { missing: way + seg, near: n.t === 'object' ? list.slice(0, 60).map((x) => x.k) : [], count: list.length };
      way += seg + '.';
      n = next;
    }
    return n;
  }
  // 第几个字节落在哪一处 → 路径
  async function pathAt(byte) {
    const way = [];
    for (let n = await root(); ;) {
      const list = await inside(n), i = list.findIndex((x) => x.a <= byte && byte < x.b);
      if (i < 0) return way.join('.');
      way.push(n.t === 'object' ? list[i].k : i);
      n = list[i];
    }
  }
  return { root, find, inside, load, nameOf, rows, outline, pathAt, size };
}
