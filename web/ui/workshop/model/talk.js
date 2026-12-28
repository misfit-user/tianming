// 国师的一段话怎么装进库里：席上记着的各样写成一页页文字（一轮一页，换过的才重写）。
// 图的本文另放，页里只留个号，同一张只存一份；接模型的钥匙一概不入库。
import { fold } from '../../core/hanzi.js';

const PIC = '\uE0A0图';   // 私用区的一个字打头：稿子里、话里都不会有
const KEY = '〔密钥〕';
const HEAVY = 1000;       // 图的本文短于这么多字的，就留在页里

// 图凭内容得号（cyrb53，连同长短）
export function hashOf(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36) + '-' + s.length.toString(36);
}

// 一段话用着的图：号 → 本文
export function createShots(known = []) {
  const all = new Map(known), seen = new Map([...all].map(([k, src]) => [src, k]));
  return { all, get: (k) => all.get(k), add(src) { let k = seen.get(src); if (!k) { k = hashOf(src); seen.set(src, k); all.set(k, src); } return k; } };
}

// 一样 → 一页文字。used：收下用着的图号
export function pack(v, shots, used) {
  const plain = JSON.stringify(v);
  if (!plain.includes('"data:image/')) return plain;
  return JSON.stringify(v, (_k, x) => {
    if (typeof x !== 'string' || x.length < HEAVY || !x.startsWith('data:image/')) return x;
    const k = shots.add(x);
    used?.add(k);
    return PIC + k;
  });
}
// 图找不着的，那一处空着
export const unpack = (text, shots) => (text.includes(PIC) ? JSON.parse(text, (_k, x) => (typeof x === 'string' && x.startsWith(PIC) ? shots.get(x.slice(PIC.length)) || '' : x)) : JSON.parse(text));
// 一页里用着哪几张
export const shotsIn = (text) => new Set([...text.matchAll(new RegExp(PIC + '([\\w-]+)', 'g'))].map((m) => m[1]));

// 抹去钥匙：接着的几把（keys），再是一眼看得出是钥匙的
export function scrub(text, keys = []) {
  for (const k of keys) if (k && k.length > 7) text = text.split(JSON.stringify(k).slice(1, -1)).join(KEY);
  return text.replace(/\bsk-[\w-]{20,}/g, KEY);
}

// ---------- 摘要 ----------
const WORDS = 40000;
// 一样里写着的话（改动只取动了谁）
function saidIn(x) {
  if (x.k === 'landed') return x.who.map((w) => w.name);
  if (x.k === 'shelved') return [x.text].concat(((x.row && x.row.names) || []).map((n) => n.name));
  if (x.k === 'jury') return x.by.flatMap((b) => [b.summary, ...b.notes.flatMap((n) => [n.issue, n.suggestion])]);
  const out = [];
  (function walk(v, key) {
    if (typeof v === 'string') { if (key !== 'k' && key !== 'src' && !v.startsWith(PIC)) out.push(v); }
    else if (Array.isArray(v)) for (const y of v) walk(y);
    else if (v && typeof v === 'object') for (const k in v) if (k !== 'ask' && k !== 'f') walk(v[k], k);
  })(x);
  return out;
}
// 一段话的记录 → { turns 说了几轮（你开口几回）, landed 落了几处, said 末一句什么时候说的, words 供检索的字（你说的在前） }
export function gistOf(rows) {
  const mine = [], theirs = [];
  let turns = 0, landed = 0;
  for (const r of rows) {
    if (r.t === 'u') { mine.push(r.text); turns++; continue; }
    for (const s of r.steps) if (s.k === 'you') mine.push(s.text); else if (s.k === 'say') theirs.push(s.text);
    for (const x of r.res) { if (x.k === 'landed') landed += x.n; theirs.push(...saidIn(x)); }
  }
  const last = rows[rows.length - 1];
  return { turns, landed, said: last ? last.at + (last.spent || 0) : 0, words: mine.concat(theirs).join('\n').replace(/[^\S\n]+/g, ' ').slice(0, WORDS).toLowerCase() };
}
// 停在哪一步，怎么说（desk.js 的 standingOf 记下的）→ [谁的, 什么]；没停在哪儿，都空着
const OWES = { folio: ['国师的', '折子等你取舍'], plan: ['国师的', '计划等你批'], ask: ['国师', '等你回话'], run: ['国师', '还没做完'], left: ['国师', '还没做完'] };
export function oweOf(m) {
  const [who, what] = (m && OWES[m.state]) || ['', ''];
  return [who, what + (what && m.wait ? ' · ' + m.wait + ' 处' : '')];
}
// 说过的话里寻着的那一截：几个词都有的那一行优先，前后各留几个字。排版的记号（**、行首的 # - 1.）不摆
const AROUND = 14, MARKS = /^\s*(?:#+|[-*>]|\d+[.、])\s+|\*\*|`/gm;
export function quoteOf(text, words) {
  const lines = text.replace(MARKS, '').split('\n'), line = lines.find((l) => words.every((w) => fold(l).includes(w))) || lines.find((l) => words.some((w) => fold(l).includes(w))) || '';
  const from = Math.max(0, Math.min(...words.map((w) => fold(line).indexOf(w)).filter((i) => i >= 0), line.length) - AROUND);
  return (from ? '…' : '') + line.slice(from, from + AROUND + 40);
}
