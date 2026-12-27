// 长文翻检：资料留在盘上（一份 UTF-8 的 Blob），不整份读进来。先从头过一遍（survey），记下每一截从第几个字、第几行起，有哪些章目；
// 往后要看哪一段就读哪一截（read），要找一句话就一截一截过（seek）。字位照 JS 字符串数，与国师看到的、回话里写的是同一把尺。
import { BLOCK, bytesOf } from './encoding.js';
import { isFan, isJian, kinds } from '../../core/hanzi.js';

// 末尾断在半个字上的，那半个字留给下一截
function whole(b) {
  let i = b.length - 1;
  while (i > 0 && b.length - i < 4 && (b[i] & 0xC0) === 0x80) i--;
  const need = b[i] >= 0xF0 ? 4 : b[i] >= 0xE0 ? 3 : b[i] >= 0xC0 ? 2 : 1;
  return i >= 0 && b.length - i < need ? i : b.length;
}

// ---------- 章目 ----------
const NUM = '[〇○零一二三四五六七八九十百千两\\d]{1,9}', END = '(?=$|[\\s　:：·、.．—-])';
const HEADS = [
  [new RegExp('^第' + NUM + '([编編部卷集])' + END), 1],
  [new RegExp('^第' + NUM + '([篇章回幕出折])' + END), 2],
  [new RegExp('^第' + NUM + '([节節])' + END), 3],
  [new RegExp('^\\S{0,8}?卷[第之]?(?:' + NUM + '|[上中下])' + END), 1],
  [new RegExp('^(?:本纪|本紀|列传|列傳|世家|载记|載記|志|表|书|書)第' + NUM + END), 2]
];
const FULLSTOP = /[。！？；，,;]$/;
// 一行是不是章目 → [章名, 第几层]；不是 → null
function headingOf(line) {
  const s = line.trim();
  if (!s || s.length > 60) return null;
  const md = /^(#{1,6})\s+(\S.*)$/.exec(s);
  if (md) return [md[2].replace(/\s+#+$/, ''), md[1].length];
  if (/^【[^【】]{1,24}】$/.test(s)) return [s.slice(1, -1), 4];
  if (FULLSTOP.test(s)) return null;
  const hit = HEADS.find(([re]) => re.test(s));
  return hit ? [s.replace(/[\s　]+/g, ' '), hit[1]] : null;
}
// 书前的总目与正文里的章名重出：总目上的一条挨一条，底下没有正文，去掉
function tidy(toc) {
  const last = new Map(toc.map(([title], i) => [title, i]));
  return toc.filter(([title, at], i) => last.get(title) === i || !(i + 1 < toc.length && toc[i + 1][1] - at - title.length < 24));
}

// ---------- 从头过一遍 ----------
const MOST_HEADS = 6000;
// → { chars, lines, marks: [[从第几个字节, 第几个字, 第几行 起]……], toc: [[章名, 字位, 层]……], script: '繁'|'简'|'' }。
// strict：照规矩的 UTF-8 读，遇着不成字的就抛（编码认错了）。hear（过到几成）；gone() 不要了，趁早停
export async function survey(blob, { strict = false, hear = () => {}, gone = () => false } = {}) {
  const dec = new TextDecoder('utf-8', { fatal: strict }), marks = [], toc = [];
  let at = 0, chars = 0, lines = 1, rest = '', restAt = 0, fan = 0, jian = 0;
  const heading = (line, from) => { const h = toc.length < MOST_HEADS && headingOf(line); if (h) toc.push([h[0], from + line.length - line.trimStart().length, h[1]]); };
  while (at < blob.size) {
    if (gone()) return null;
    const bytes = await bytesOf(blob, at, at + BLOCK), n = at + bytes.length < blob.size ? whole(bytes) : bytes.length, text = dec.decode(bytes.subarray(0, n));
    marks.push([at, chars, lines]);
    let from = 0;
    for (let nl = text.indexOf('\n'); nl >= 0; nl = text.indexOf('\n', from)) {
      if (rest || nl - from <= 80) heading(rest + text.slice(from, Math.min(nl, from + 80)), rest ? restAt : chars + from);
      rest = '';
      from = nl + 1;
      lines++;
    }
    if (rest) rest += text.slice(from, from + 80); else { rest = text.slice(from, from + 80); restAt = chars + from; }
    for (let i = 0; i < Math.min(text.length, 60000) && fan + jian < 4000; i++) if (isFan(text[i])) fan++; else if (isJian(text[i])) jian++;
    at += n;
    chars += text.length;
    hear(at / blob.size);
  }
  heading(rest, restAt);
  return { chars, lines, marks, toc: tidy(toc), script: fan > 4 * jian ? '繁' : jian > 4 * fan ? '简' : '' };
}

// ---------- 读一段 ----------
const kept = new WeakMap();   // 新近读过的几截留着：接着往下读、找到了再看，不必重读
async function page(blob, marks, i) {
  const have = kept.get(blob) || new Map();
  kept.set(blob, have);
  let text = have.get(i);
  if (text === undefined) text = new TextDecoder('utf-8').decode(await bytesOf(blob, marks[i][0], i + 1 < marks.length ? marks[i + 1][0] : blob.size));
  have.delete(i);
  have.set(i, text);
  if (have.size > 3) have.delete(have.keys().next().value);
  return text;
}
// 第 k 列不大于 v 的末一行（marks、toc 都是从小到大排的）
export function lastUpTo(rows, k, v) {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid][k] <= v) lo = mid + 1; else hi = mid; }
  return lo - 1;
}
// 从第 from 个字起读 n 个
export async function read(blob, index, from, n) {
  let out = '';
  const at = Math.max(0, Math.min(index.chars, Math.floor(from) || 0));
  for (let i = Math.max(0, lastUpTo(index.marks, 1, at)); i < index.marks.length && out.length < n; i++) {
    const text = await page(blob, index.marks, i), skip = at + out.length - index.marks[i][1];
    out += text.slice(skip, skip + n - out.length);
  }
  return out;
}
// 第几个字 → 第几个字节
export async function byteAt(blob, index, at) {
  const i = Math.max(0, lastUpTo(index.marks, 1, at)), bom = i ? 0 : (await bytesOf(blob, 0, 3)).join() === '239,187,191' ? 3 : 0;
  return index.marks[i][0] + bom + new TextEncoder().encode((await page(blob, index.marks, i)).slice(0, at - index.marks[i][1])).length;
}
// 某处在哪一章：→ toc 里的第几条，-1 是章目之前
export const chapterAt = (index, at) => lastUpTo(index.toc, 1, at);
// 一章到哪里为止：下一条同层或更高层的章目
export function chapterEnd(index, i) {
  const next = index.toc.findIndex((h, j) => j > i && h[2] <= index.toc[i][2]);
  return next < 0 ? index.chars : index.toc[next][1];
}

// ---------- 找一句话 ----------
const HAN = /[㐀-鿿豈-﫿]/, esc = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), any = (c) => { const all = kinds(c); return all.length > 1 ? '[' + all.join('') + ']' : esc(c); };
// 要找的字 → 式子：几种写法用 | 隔开；繁简通认，不分大小写；旧书逐行硬折，名字断在两行的也认得
export function patternOf(query) {
  const words = String(query == null ? '' : query).split(/[|｜]/).map((s) => s.trim().slice(0, 80)).filter(Boolean);
  if (!words.length) return null;
  const one = (w) => [...w].map((c, i, all) => (/\s/.test(c) ? (/\s/.test(all[i - 1]) ? '' : '\\s+') : any(c) + (HAN.test(c) && HAN.test(all[i + 1] || '') ? '\\s*' : ''))).join('');
  return new RegExp(words.map(one).join('|'), 'giu');
}
const LAP = 400;   // 两截接缝处重看这么多字，跨在缝上的也找得到
// → { total 一共几处（多过 9999 就不往下数）, hits: [{ at, line, len, text 前后文 }……] 从 from 起的头 most 处, next 再往后从哪儿接着列 | null, chapters: [[toc 第几条, 几处]……] 多的在前 }
export async function seek(blob, index, re, { from = 0, most = 20, before = 60, after = 140, gone = () => false } = {}) {
  const hits = [], tally = new Map();
  let total = 0, next = null, tail = '', seen = 0;
  const enough = () => total > 9999 && next !== null;
  for (let i = 0; i < index.marks.length && !enough(); i++) {
    if (gone()) break;
    const text = await page(blob, index.marks, i), hay = tail + text, base = index.marks[i][1] - tail.length;
    let line = index.marks[i][2] - (tail.split('\n').length - 1), counted = 0;
    re.lastIndex = Math.max(0, seen - base);
    for (let m = re.exec(hay); m && !enough(); m = re.exec(hay)) {
      if (!m[0]) { re.lastIndex++; continue; }
      const at = base + m.index, ch = chapterAt(index, at);
      total++;
      seen = at + m[0].length;
      tally.set(ch, (tally.get(ch) || 0) + 1);
      if (at < from) continue;
      if (hits.length === most) { if (next === null) next = at; continue; }
      for (let nl = hay.indexOf('\n', counted); nl >= 0 && nl < m.index; nl = hay.indexOf('\n', nl + 1)) line++;
      counted = m.index;
      hits.push({ at, line, len: m[0].length, text: hay.slice(Math.max(0, m.index - before), m.index + m[0].length + after) });
    }
    tail = hay.slice(-LAP);
  }
  return { total, hits, next, chapters: [...tally].sort((a, b) => b[1] - a[1]) };
}
