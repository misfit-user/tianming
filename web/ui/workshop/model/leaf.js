// 翻书用的几样算法（摆在席面上的见 agent/paper.js、agent/handscroll.js）：长文裁成一张张纸、一张纸上有哪些行、行里圈哪几个字，表怎么分栏。
import { lastUpTo } from './tome.js';

export const SHEET = 2400;   // 一张纸至多几个字
const LINES = 160;           // 又至多几行
const STOP = /[。！？；!?][」』”’）)]*/g;
const low = (s, i) => { const c = s.charCodeAt(i); return c >= 0xDC00 && c <= 0xDFFF; };   // 一个字的后半个
const lastStop = (s) => { let at = 0; for (const m of s.matchAll(STOP)) at = m.index + m[0].length; return at; };

// 书名：明史/列傳/卷二百五十九.txt → 明史·列傳·卷二百五十九
export const titleOf = (name) => String(name || '').replace(/\.[^./]{1,9}$/, '').replace(/\//g, '·').replace(/\s+/g, ' ');

// 往后续一张：text 从这张纸的头一个字起，多取一个字（取不足的，是到了书尾）→ 裁几个字。断在行末；一行长过一张纸的，断在句末
export function cutAfter(text) {
  const end = Math.min(text.length, SHEET);
  let n = 0;
  for (let nl = text.indexOf('\n'); nl >= 0 && nl < end; nl = text.indexOf('\n', nl + 1)) if (++n === LINES) return nl + 1;
  if (text.length <= SHEET) return text.length;
  const nl = text.lastIndexOf('\n', end - 1);
  if (nl > SHEET / 3) return nl + 1;
  const stop = lastStop(text.slice(0, end));
  return stop > SHEET / 3 ? stop : low(text, end) ? end - 1 : end;
}
// 往前续一张：text 的末一个字紧挨着已经铺着的；first：text 就是从书头起的 → 从 text 的哪个字起
export function cutBefore(text, first) {
  let n = 0;
  for (let nl = text.lastIndexOf('\n', text.length - 2); nl >= 0; nl = nl ? text.lastIndexOf('\n', nl - 1) : -1) if (++n === LINES) return nl + 1;
  if (first) return 0;
  const nl = text.indexOf('\n');
  if (nl >= 0 && nl < text.length * 2 / 3) return nl + 1;
  const m = /[。！？；!?][」』”’）)]*/.exec(text);
  return m && m.index < text.length * 2 / 3 ? m.index + m[0].length : low(text, 0) ? 1 : 0;
}
// 要翻到的那个字前头一截 → 从哪个字铺起：它那一行的行首；行太长，就从上一句末了
export function headOf(back, first) {
  const nl = back.lastIndexOf('\n');
  return nl >= 0 ? nl + 1 : first ? 0 : lastStop(back) || back.length;
}

// 一张纸上的行，text 的头一个字是全书第 at 个字；连着几行空的只留一行 → [{ at, text }]
export function rowsOf(text, at) {
  const out = [];
  for (let from = 0; from < text.length;) {
    const nl = text.indexOf('\n', from), end = nl < 0 ? text.length : nl, s = text.slice(from, end).trimEnd();
    if (s || !out.length || out[out.length - 1].text) out.push({ at: at + from, text: s });
    from = end + 1;
  }
  return out;
}
// 一行里要圈的字。marks：[[从第几个字起, 几个字]……]，从前到后 → [[字, 圈的是第几处 | -1]……]
export function pieces({ at, text }, marks) {
  const out = [], end = at + text.length;
  let from = at;
  for (let i = Math.max(0, lastUpTo(marks, 0, at)); i < marks.length && marks[i][0] < end; i++) {
    const a = Math.max(from, marks[i][0]), b = marks[i][0] + marks[i][1];
    if (b <= a) continue;
    if (a > from) out.push([text.slice(from - at, a - at), -1]);
    out.push([text.slice(a - at, b - at), i]);
    from = b;
  }
  if (from < end) out.push([text.slice(from - at), -1]);
  return out;
}
// 几段并成不重的：[[从, 到]……]
export function union(spans) {
  const out = [];
  for (const [a, b] of spans.slice().sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

// ---------- 表 ----------
// 一行拿什么隔开
export const sepOf = (line) => ['\t', ',', ';', '，', '|'].map((c) => [line.split(c).length, c]).sort((a, b) => b[0] - a[0])[0][1];
// 一行 → [[一格的字, 从这一行第几个字起]……]；引号括着的，里头的逗号不算
export function cells(line, sep) {
  const out = [];
  for (let i = 0; i <= line.length;) {
    const quoted = sep !== '\t' && line[i] === '"' && /^"((?:[^"]|"")*)"/.exec(line.slice(i));
    let end = line.indexOf(sep, quoted ? i + quoted[0].length : i);
    if (end < 0) end = line.length;
    out.push(quoted ? [quoted[1].replace(/""/g, '"'), i + 1] : [line.slice(i, end), i]);
    i = end + 1;
  }
  return out;
}
const wide = (s) => { let n = 0; for (const w of s.match(/\d+|[^\d]/g) || []) n += /\d/.test(w) ? (w.length > 2 ? w.length * .9 : 1) : w.charCodeAt(0) < 256 ? .55 : 1; return n; };   // 竖着写占多长：数一个个立着，西文倒着
// 每一栏留几个字：照头些行里多数长短，太长的折行。rows：[[一格的字]……] → [几个字……]
export function bands(rows) {
  return Array.from({ length: Math.max(0, ...rows.map((r) => r.length)) }, (_x, k) => {
    const all = rows.map((r) => wide(r[k] || '')).sort((a, b) => a - b), most = all[Math.ceil((all.length - 1) * .9)], head = wide((rows[0] || [])[k] || '');
    return Math.round(Math.min(16, Math.max(2, most, Math.min(head, 6))) * 10) / 10;
  });
}
