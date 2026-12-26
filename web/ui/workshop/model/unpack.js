// 拆开 Word、Excel、电子书、存下来的网页，只取文字：章目写成「# 某某」一行（tome.js 照它认章目），表格一行一行、格与格之间隔一个制表符。
// 前三样都是 zip 包着的 XML，浏览器自己解得开，不另带库。
import { bytesOf } from './encoding.js';

const no = (why) => Object.assign(new Error(why), { code: 'unpack' });
const utf8 = new TextDecoder('utf-8');
const HUGE = 160 * 1024 * 1024;   // 一件解出来大过这个数的不解：多半是坏的，或是存心撑人

// ---------- zip ----------
export async function openZip(blob) {
  const tail = await bytesOf(blob, Math.max(0, blob.size - 66000), blob.size), v = new DataView(tail.buffer, tail.byteOffset, tail.length);
  let e = tail.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw no('打不开，文件不完整');
  const count = v.getUint16(e + 10, true), size = v.getUint32(e + 12, true), at = v.getUint32(e + 16, true), dir = await bytesOf(blob, at, at + size), d = new DataView(dir.buffer, dir.byteOffset, dir.length), files = new Map();
  for (let i = 0, p = 0; i < count && p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50; i++) {
    const n = d.getUint16(p + 28, true);
    files.set(utf8.decode(dir.subarray(p + 46, p + 46 + n)), { way: d.getUint16(p + 10, true), locked: d.getUint16(p + 8, true) & 1, packed: d.getUint32(p + 20, true), full: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true) });
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return {
    names: [...files.keys()],
    async text(name) {
      const f = files.get(name);
      if (!f) return '';
      if (f.locked) throw no('加了密，打不开');
      if (f.full > HUGE) throw no('里头太大，解不开');
      const head = await bytesOf(blob, f.at, f.at + 30), h = new DataView(head.buffer, head.byteOffset, head.length), from = f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), body = blob.slice(from, from + f.packed);
      if (f.way && f.way !== 8) throw no('压缩的法子不认得');
      return utf8.decode(await new Response(f.way ? body.stream().pipeThrough(new DecompressionStream('deflate-raw')) : body).arrayBuffer());
    }
  };
}

// ---------- XML ----------
const NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: '　', mdash: '—', ndash: '–', hellip: '…', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', middot: '·', bull: '·', laquo: '«', raquo: '»', copy: '©', times: '×', deg: '°' };
export const plain = (s) => (s.includes('&') ? s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, k) => {
  if (k[0] !== '#') return NAMED[k] || NAMED[k.toLowerCase()] || all;
  const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1);
  return n > 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : '';
}) : s);
const attr = (tag, name) => { const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(tag); return m ? plain(m[1] !== undefined ? m[1] : m[2]) : ''; };
// 一个个标签、一截截字走过去：on(名, 是收尾的, 属性, 自己收了的)，say(字)
function stroll(xml, on, say) {
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[!?][^>]*>|<(\/?)([\w:.-]+)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)|</g;
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    if (m[3]) on(m[3], !!m[2], m[4], !!m[5]);
    else if (m[1] || m[6]) say(m[1] || plain(m[6]));
  }
}
const flat = (s) => s.replace(/[\t\r\n]+/g, ' ').trim();

// ---------- Word ----------
// 段落、表格、脚注。哪几样算标题，看样式表里的名目（heading 1、标题 1）与段落自带的大纲级别
function wordText(xml, level) {
  const out = [], cells = [];   // cells：正走着的表，一层一张（表里还能套表）
  let line = '', depth = 0, inP = 0, mute = 0;
  const put = (s) => { line += s; };
  stroll(xml, (tag, shut, a, self) => {
    const t = tag.replace(/^\w+:/, '');
    if (t === 'p') {
      if (!shut) { if (!self) { inP++; line = ''; depth = 0; } return; }
      inP--;
      const s = line.trim(), table = cells[cells.length - 1];
      line = '';
      if (table) { if (s) table.cell.push(s); } else out.push(s && depth ? '#'.repeat(Math.min(6, depth)) + ' ' + flat(s) : s);
    } else if (t === 'pStyle') depth = level.get(attr(a, 'w:val')) || depth;
    else if (t === 'outlineLvl' && inP) { const n = +attr(a, 'w:val'); if (n < 9) depth = depth || n + 1; }
    else if (t === 'tab' && self) put('\t');
    else if ((t === 'br' || t === 'cr') && self) put('\n');
    else if (t === 'tbl') { if (!shut) cells.push({ row: [], cell: [] }); else { cells.pop(); if (!cells.length) out.push(''); } }
    else if (t === 'tc' && shut) { const c = cells[cells.length - 1]; if (c) { c.row.push(flat(c.cell.join(' '))); c.cell = []; } }
    else if (t === 'tr' && shut) {
      const c = cells[cells.length - 1], row = c ? c.row.join('\t').trimEnd() : '';
      if (c) c.row = [];
      if (row) { if (cells.length > 1) cells[cells.length - 2].cell.push(flat(row)); else out.push(row); }
    } else if (t === 'delText' || t === 'instrText') mute += shut ? -1 : self ? 0 : 1;
  }, (s) => { if (inP && !mute && !/^\s*\n\s*$/.test(s)) put(s); });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
async function word(blob) {
  const zip = await openZip(blob), body = await zip.text('word/document.xml');
  if (!body) throw no('不是 Word 文档');
  const level = new Map();
  let id = '';
  stroll(await zip.text('word/styles.xml'), (tag, shut, a) => {
    if (shut) return;
    if (tag === 'w:style') id = attr(a, 'w:styleId');
    else if (tag === 'w:name') { const m = /^(?:heading|标题|標題)\s*(\d)$/i.exec(attr(a, 'w:val')); if (m) level.set(id, +m[1]); else if (/^(?:title|标题|標題)$/i.test(attr(a, 'w:val'))) level.set(id, 1); }
    else if (tag === 'w:outlineLvl' && id && !level.has(id) && +attr(a, 'w:val') < 9) level.set(id, +attr(a, 'w:val') + 1);
  }, () => {});
  const notes = wordText(await zip.text('word/footnotes.xml'), new Map());
  return wordText(body, level) + (notes ? '\n\n# 脚注\n' + notes : '');
}

// ---------- Excel ----------
const column = (ref) => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n - 1; };
async function sheets(blob) {
  const zip = await openZip(blob), book = await zip.text('xl/workbook.xml');
  if (!book) throw no('不是 Excel 表格');
  const at = new Map(), list = [], words = [], out = [];
  stroll(await zip.text('xl/_rels/workbook.xml.rels'), (tag, shut, a) => { if (tag === 'Relationship') at.set(attr(a, 'Id'), attr(a, 'Target').replace(/^\/?(?:xl\/)?/, 'xl/')); }, () => {});
  stroll(book, (tag, shut, a) => { if (tag === 'sheet' && !shut) list.push([attr(a, 'name'), at.get(attr(a, 'r:id'))]); }, () => {});
  let hush = 0;   // 注音不算
  stroll(await zip.text('xl/sharedStrings.xml'), (tag, shut, _a, self) => { if (tag === 'si' && !shut) words.push(''); else if (tag === 'rPh') hush += shut ? -1 : self ? 0 : 1; }, (s) => { if (words.length && !hush) words[words.length - 1] += s; });
  for (const [name, path] of list) {
    const rows = [];
    let row = [], kind = '', ref = '', val = '', on = false;
    stroll(path ? await zip.text(path) : '', (tag, shut, a, self) => {
      if (tag === 'row') { if (!shut) row = []; if (shut) { const s = row.map((x) => x || '').join('\t').trimEnd(); if (s) rows.push(s); } }
      else if (tag === 'c') { if (!shut) { kind = attr(a, 't'); ref = attr(a, 'r'); val = ''; } if (shut) row[ref ? column(ref) : row.length] = flat(kind === 's' ? words[+val] || '' : kind === 'b' ? (val === '1' ? '是' : '否') : val); }
      else if (tag === 'v' || tag === 't') on = !shut && !self;
    }, (s) => { if (on) val += s; });
    if (rows.length) out.push('# ' + name + '\n' + rows.join('\n'));
  }
  return out.join('\n\n');
}

// ---------- 网页、电子书 ----------
const BREAK = /^(?:p|div|br|h[1-6]|li|tr|section|article|blockquote|dt|dd|pre|hr|figure|figcaption|table|ul|ol|header|footer)$/, SKIP = /^(?:head|style|script|noscript|svg|template|rt|rp)$/;
export function pageText(html, title = '') {
  let out = '', skip = 0, head = 0, saw = false;
  const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; };
  // 脚本、样式里的尖括号不是标签，先拿掉
  stroll(html.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ''), (raw, shut, _a, self) => {
    const t = raw.toLowerCase().replace(/^\w+:/, '');
    if (SKIP.test(t)) { if (!self) skip = Math.max(0, skip + (shut ? -1 : 1)); return; }
    if (t === 'body') skip = 0;
    if (skip) return;
    if (t === 'td' || t === 'th') { if (shut) out += '\t'; return; }
    if (!BREAK.test(t)) return;
    nl();
    const h = /^h([1-6])$/.exec(t);
    if (h) { head = shut ? 0 : +h[1]; if (!shut) { out += '#'.repeat(head) + ' '; saw = true; } }
  }, (s) => { if (!skip) { const x = s.replace(/[\t\r\n ]+/g, ' '); out += out.endsWith('\n') || !out || out.endsWith(' ') ? x.trimStart() : x; } });
  const body = out.split('\n').map((s) => s.trimEnd()).filter((s) => !/^#* *$/.test(s) || !s).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return (title && body && !saw ? '# ' + title + '\n' : '') + body;
}
const beside = (base, href) => { const way = base.split('/').slice(0, -1); for (const s of decodeURI(href.split('#')[0]).split('/')) if (s === '..') way.pop(); else if (s && s !== '.') way.push(s); return way.join('/'); };
async function ebook(blob) {
  const zip = await openZip(blob);
  let opf = '';
  stroll(await zip.text('META-INF/container.xml'), (tag, _s, a) => { if (/(?:^|:)rootfile$/.test(tag)) opf = opf || attr(a, 'full-path'); }, () => {});
  if (!opf) throw no('不是电子书');
  const items = new Map(), spine = [], names = new Map(), out = [];
  stroll(await zip.text(opf), (tag, shut, a) => {
    const t = tag.replace(/^\w+:/, '');
    if (t === 'item' && !shut) items.set(attr(a, 'id'), { path: beside(opf, attr(a, 'href')), type: attr(a, 'media-type') });
    else if (t === 'itemref' && !shut) spine.push(attr(a, 'idref'));
  }, () => {});
  const ncx = [...items.values()].find((x) => x.type === 'application/x-dtbncx+xml');
  if (ncx) {   // 目录里的章名：正文里没有标题的那几页，拿它顶上
    let label = '', on = false;
    stroll(await zip.text(ncx.path), (tag, shut, a) => {
      const t = tag.replace(/^\w+:/, '');
      if (t === 'navPoint' && !shut) label = ''; else if (t === 'text') on = !shut;
      else if (t === 'content') { const p = beside(ncx.path, attr(a, 'src')); if (label && !names.has(p)) names.set(p, flat(label)); }
    }, (s) => { if (on) label += s; });
  }
  for (const id of spine) {
    const f = items.get(id);
    if (!f || !/html|xml/.test(f.type)) continue;
    const s = pageText(await zip.text(f.path), names.get(f.path) || '');
    if (s) out.push(s);
  }
  return out.join('\n\n');
}

export const UNPACK = { docx: word, xlsx: sheets, epub: ebook };
