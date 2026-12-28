// 剧本工坊 · 版式：一项占半栏还是整行、一组字段先排哪几样、套着的东西摆成表还是一条条列。
// 只看值的形与长短，不碰界面；落笔处（views/fields.js、views/blocks.js）照着摆。长短以汉字的格数计，表的列宽也是（即 em）：
// 字号有下限、窗口小时字相对地大，照格数算才不截字。
import { shapeOf } from './catalog.js';
import { isMetaKey, isPairedId } from './groups.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isPrim = (v) => v == null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

// 这些键的字即便短也给整行（传记、提示词、条文……）：往下写长是常事
const LONG_KEYS = new Set(['bio', 'desc', 'description', 'background', 'overview', 'opening', 'openingText', 'persona', 'aiPersonaText', 'innerThought',
  'personalGoal', 'appearance', 'history', 'strategy', 'longTermStrategy', 'text', 'content', 'note', 'notes', 'summary', 'prompt', 'customPrompt',
  'globalRules', 'refText', 'masterScript', 'scnStyleRule', 'effect', 'effects', 'trigger', 'condition', 'narrative', 'secret', 'speechStyle', 'diction',
  'historicalFallNote', 'dynastyPhaseHint', 'openingHook', 'winCond', 'loseCond', 'refFilesContent', 'mainstream', 'ideology', 'reason', 'detail']);
const CELL = 15;        // 半栏一格里一行放得下的字数
const CHIP = 14;        // 牙签一枚最多这么长；一串里有更长的（一句句话）就一行一条
const INLINE_MAX = 6;   // 不过这么几样、又都短的一小组，并在一行里
const TABLE_MAX_KEYS = 8, TABLE_MAX_TEXT = 120, TABLE_WIDTH = 54;

// 字的宽窄：汉字与全角标点一格，西文、数字半格
export function wideOf(s) {
  let n = 0;
  for (const c of String(s)) n += c > '\u2000' || c === '·' ? 1 : 0.55;
  return n;
}

// 圈选的词，三个字往上的用长圆的圈
export const ringOf = (text) => (wideOf(text) >= 3 ? '.chang' : '');

// 一段字排开实占几格（列宽照它给）：楷体的西文字母比半格宽
const inkOf = (s) => { let n = 0; for (const c of String(s)) n += c > '\u2000' || c === '·' ? 1.04 : /[A-Za-z]/.test(c) ? 0.66 : 0.58; return n; };

// 成串的字里一样样怎么并在一格：甲、乙、丙
export const JOINT = '、';
const isWords = (v) => Array.isArray(v) && v.length <= 8 && v.every((x) => typeof x === 'string' && wideOf(x) <= 10 && !x.includes(JOINT));
const isCode = (v) => typeof v === 'string' && /^[\w:./-]+$/.test(v);   // 编号、代号：界面上写的是它的名，不看它多长

export const isLong = (key, text) => LONG_KEYS.has(key) || text.includes('\n') || wideOf(text) > CELL * 2;

// ---------- 成列的摆法 ----------
// empty 空着 · chips 牙签（短的字、数）· lines 一行一条（一句句话）· table 小表 · items 一条条折着 · raw 原文
export function listForm(list, optionsOf) {
  if (!list.length) return 'empty';
  if (list.every((v) => typeof v === 'string' || typeof v === 'number')) return list.some((v) => v === '' || (wideOf(v) > CHIP && !isCode(v))) ? 'lines' : 'chips';
  if (list.every(isPlain)) return columnsOf(list, optionsOf) ? 'table' : 'items';
  return 'raw';
}

// ---------- 套着的一层的摆法 ----------
// empty 空着 · inline 并在一行（钱、粮、布帛）· table 每键一行（各州的分成、各部的浊度）· fields 一格格铺开
export function mapForm(map, optionsOf) {
  const vals = Object.values(map);
  if (!vals.length) return 'empty';
  if (vals.length <= INLINE_MAX && vals.every((v) => typeof v === 'number' || typeof v === 'boolean' || (typeof v === 'string' && v && wideOf(v) <= 6))) return 'inline';
  if (vals.every((v) => isPlain(v) && Object.keys(v).length) && columnsOf(vals, optionsOf, 8)) return 'table';
  return 'fields';
}

// 几条同形的平条目排得成一张表么：给出各列（key、kind、w 列宽几格；w 为 0 的是伸缩的长字列）；键太多、字太长、排不下的返回 null。
// kind：num 数 · bool 是否 · words 成串的短字（一格里「甲、乙」）· text 字
// meta：编号、与名作伴的编号（id、capitalId）——有名目可看的表里平时收着，开了「原键」才显；不计入列数与宽
// optionsOf(key)：那一列有定数的几种 [[值, 名]]，按名的长短给宽；lead：前头另占的一列（字典的键）
export function columnsOf(rows, optionsOf = () => null, lead = 0) {
  const cols = new Map();
  let shown = 0;
  for (const row of rows) {
    for (const [key, v] of Object.entries(row)) {
      const words = isWords(v);
      if (!isPrim(v) && !words) return null;
      let c = cols.get(key);
      if (!c) {
        const meta = isMetaKey(key) || isPairedId(key, row);
        if (!meta && ++shown > TABLE_MAX_KEYS) return null;
        cols.set(key, c = { key, meta, nums: 0, bools: 0, texts: 0, words: 0, len: 0, ink: 0 });
      }
      if (v == null) continue;
      if (words) c.words++;
      else if (typeof v === 'number') c.nums++;
      else if (typeof v === 'boolean') c.bools++;
      else { c.texts++; if (v.includes('\n')) return null; }
      const s = words ? v.join(JOINT) : v;
      c.len = Math.max(c.len, wideOf(s)); c.ink = Math.max(c.ink, inkOf(s));
    }
  }
  if (!cols.size) return null;
  const named = lead > 0 || [...cols.values()].some((c) => !c.meta && c.texts);
  let sum = lead;
  const out = [];
  for (const c of cols.values()) {
    if (c.len > TABLE_MAX_TEXT) return null;
    if (c.words && (c.nums || c.bools || c.texts)) return null;   // 有的写成一串、有的写成一句：不成列
    const opts = c.texts && !c.nums ? optionsOf(c.key) : null;
    const kind = c.words ? 'words' : c.texts ? 'text' : c.bools && !c.nums ? 'bool' : 'num';
    let w;
    if (opts) w = Math.min(11, Math.max(...opts.map(([, name]) => wideOf(name))) * 1.04 + 2.25);
    else if (kind === 'num') w = Math.min(9, Math.max(4, c.ink + 1.75));
    else if (kind === 'bool') w = 5;
    else w = c.len > 12 ? 0 : Math.max(4, c.ink + 1.25);
    const meta = named && c.meta;
    if (!meta) sum += w || (c.len > 40 ? 17 : 12);
    out.push(meta ? { key: c.key, kind, w: w || 12, meta } : { key: c.key, kind, w });
  }
  return sum <= TABLE_WIDTH ? out : null;
}

// ---------- 占地与次序 ----------
// cell 半栏一格 · wide 整行（名目在左）· block 自成一块（题在上，内容在下）
export function spanOf(key, value, { optionsOf, linked = false } = {}) {
  const shape = shapeOf(value);
  if (shape === 'text') return isLong(key, value) || wideOf(value) > CELL ? 'wide' : 'cell';
  if (shape === 'list') {
    const form = listForm(value, optionsOf);
    return form === 'empty' ? (linked ? 'wide' : 'cell') : form === 'chips' ? 'wide' : 'block';
  }
  if (shape === 'map') {
    const form = mapForm(value, optionsOf);
    return form === 'empty' ? 'cell' : form === 'inline' ? 'wide' : 'block';
  }
  return 'cell';
}

// 一组里先排名，再排半栏的，再整行的，套着的在后；同一样照原来的先后。落笔处的 Tab 次序也就跟着看到的次序
const HEAD = new Set(['name', 'subject', 'subjectLine']);
const ORDER = { cell: 1, wide: 2, block: 3 };
export function arrange(items) {
  const rank = (it) => (HEAD.has(it.key) ? 0 : ORDER[it.span]);
  return items.map((it, i) => [it, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([it]) => it);
}

// 铺开来约占几行：太长的先折着，题旁给一句概要
export function rowsOf(value) {
  if (isPrim(value)) return Math.max(1, Math.ceil(wideOf(value == null ? '' : value) / 42));
  if (Array.isArray(value)) {
    const form = listForm(value);
    if (form === 'chips') return Math.ceil(value.reduce((n, v) => n + wideOf(v) + 2, 0) / 42);
    return form === 'lines' ? value.reduce((n, v) => n + rowsOf(v), 0) : value.length;
  }
  if (!isPlain(value)) return 1;
  const form = mapForm(value);
  if (form === 'empty' || form === 'inline') return 1;
  if (form === 'table') return Object.keys(value).length;
  let half = 0, n = 0;
  for (const [k, v] of Object.entries(value)) { const span = spanOf(k, v); if (span === 'cell') half++; else n += rowsOf(v) + (span === 'block' ? 1 : 0); }
  return n + Math.ceil(half / 2);
}
