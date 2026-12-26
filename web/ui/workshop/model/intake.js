// 收一份资料：认它是什么、换成一份 UTF-8 的文字、从头过一遍。什么都收，收不了的说得出缘故。
import { sniff, recode, bytesOf, BLOCK } from './encoding.js';
import { survey, read } from './tome.js';
import { UNPACK, pageText } from './unpack.js';
import { createLens } from './jsonlens.js';

export const WHOLE = 8000;   // 短到这样的，随话附上全文
const SAVE_AS = { pdf: 'Word（.docx）或纯文本', doc: '.docx', wps: '.docx', rtf: '.docx', odt: '.docx', pages: '.docx', xls: '.xlsx', et: '.xlsx', ods: '.xlsx', numbers: '.xlsx', ppt: '.docx', pptx: '.docx', mobi: '.epub', azw3: '.epub', caj: 'Word 或纯文本' };
const PACKED = /^(?:zip|rar|7z|gz|tar)$/, TABLE = /^(?:csv|tsv|xlsx)$/, JSONISH = /^(?:json|geojson|topojson|jsonl|ndjson)$/, PAGE = /^(?:html?|xhtml)$/;
const JUNK = /(?:^|\/)(?:\.[^/]*|Thumbs\.db|desktop\.ini|__MACOSX|node_modules)(?:\/|$)/i;
export const extOf = (name) => { const m = /\.([^./\\]{1,9})$/.exec(name); return m ? m[1].toLowerCase() : ''; };
export const isJunk = (path) => JUNK.test(path);

// 开头是规矩的 UTF-8、后头却不是：再往后找一截不成字的，照它认（表头是英文、正文是国标的表格常是这样）
async function second(file) {
  for (let at = 0; at < file.size; at += BLOCK) {
    const b = await bytesOf(file, at, at + BLOCK), nl = at ? b.indexOf(10) + 1 : 0, enc = sniff(b.subarray(nl));
    if (enc !== 'utf-8') return enc;
  }
  return 'utf-8';
}

// file：带 name 的 Blob。→ { kind 'text'|'table'|'json'|'word'|'book'|'page', enc 原先的编码, size, chars, lines, marks, toc, script（见 tome.js 的 survey）,
// opening 开头一截（大 JSON：最外一层有哪些）, body UTF-8 的 Blob }；收不了 → { why }；半路不要了 → null。hear（几成）、gone() 见 survey
export async function takeIn(file, { hear = () => {}, gone = () => false } = {}) {
  const ext = extOf(file.name);
  if (SAVE_AS[ext]) return { why: '国师读不了 .' + ext + '，另存成 ' + SAVE_AS[ext] + (/\w$/.test(SAVE_AS[ext]) ? ' ' : '') + '再附' };
  if (PACKED.test(ext)) return { why: '压缩包要先解开：把里头的文件、文件夹拖进来' };
  if (!file.size) return { why: '里头是空的' };
  let kind = TABLE.test(ext) ? 'table' : ext === 'docx' ? 'word' : ext === 'epub' ? 'book' : 'text', enc = 'utf-8', body = file, index = null;
  try {
    if (UNPACK[ext]) body = new Blob([await UNPACK[ext](file)]);
    else {
      enc = sniff(await bytesOf(file, 0, 1 << 16));
      if (enc && enc !== 'utf-8') body = await recode(file, enc, hear);
      if (enc === 'utf-8') {
        try { index = await survey(file, { strict: true, hear, gone }); } catch (err) {
          if (!(err instanceof TypeError)) throw err;
          enc = await second(file);
          if (enc && enc !== 'utf-8') body = await recode(file, enc, hear);
        }
      }
      if (!enc) return { why: '不是文字，国师读不了' };
      if (PAGE.test(ext)) { kind = 'page'; index = null; body = new Blob([pageText(await new Response(body).text())]); }
    }
    if (gone()) return null;
    index = index || await survey(body, { hear, gone });
  } catch (err) {
    return { why: err && err.code === 'unpack' ? err.message : /NotReadable|NotFound/.test(String(err && err.name)) ? '读不出来：文件动过，或是挪走了' : '读不出来：' + String((err && err.message) || err) };
  }
  if (!index) return null;
  if (!(await bytesOf(body, 0, 4096)).some((c) => c > 32)) return { why: '里头是空的' };
  let opening = await read(body, index, 0, WHOLE);
  if (JSONISH.test(ext) || (kind === 'text' && /^[\uFEFF\s]*[[{]/.test(opening))) try {
    const lens = createLens(body), top = await lens.root();
    if (index.chars > WHOLE) opening = (await lens.outline(top, 0, 60)).rows.join('；'); else await lens.load(top);   // 短的整份验过
    kind = 'json';
    index.toc = [];
  } catch (err) { if (err.code !== 'json') throw err; }   // 没写完整的，当文字读
  return Object.assign({ kind, enc, size: body.size, opening, body }, index);
}
