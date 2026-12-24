// 国师席 · 正写到哪：国师调一样工具时，参数是一小截一小截到的。这里边收边读（不等写完，也不回头重读），
// 认出眼下写到哪一格、写了什么、拟到第几个叫什么，席上据此边写边给人看。
import { TOOL_CN, whereOf, nounOf } from './steps.js';
import { labelAt, contextOf } from '../model/catalog.js';
import { parse } from '../model/path.js';

const ESC = { n: '\n', t: '\t', r: '', b: '', f: '' };

// → { feed(一截), at: { path, text, open }（眼下、或刚写完的那一串字在参数里的位置）, last: Map（各键最近写完的字）,
//     named: { at, name } | null（最近起了名的那一条：at 是它在参数里的位置） }
export function createReader() {
  const stack = [];                          // 套到第几层：{ list, i, key }
  let str = null, esc = '', isKey = false, wantKey = false;
  const r = { at: { path: [], text: '', open: false }, last: new Map(), named: null };
  const here = () => stack.map((f) => (f.list ? f.i : f.key));
  function close() {
    const f = stack[stack.length - 1];
    if (isKey) f.key = str;
    else {
      r.at.open = false;
      if (f && !f.list) {
        r.last.set(f.key, str);
        if (f.key === 'name') r.named = { at: here().slice(0, -1).join('.'), name: str };
      }
    }
    str = null;
  }
  function inString(c) {
    if (esc) {
      esc += c;
      if (esc === '\\u' || (esc[1] === 'u' && esc.length < 6)) return;
      str += esc[1] === 'u' ? String.fromCharCode(parseInt(esc.slice(2), 16) || 0xfffd) : ESC[c] === undefined ? c : ESC[c];
      esc = '';
    } else if (c === '\\') { esc = c; return; }
    else if (c === '"') { close(); return; }
    else str += c;
    if (!isKey) r.at.text = str;
  }
  function one(c) {
    if (str !== null) { inString(c); return; }
    const f = stack[stack.length - 1];
    if (c === '"') {
      str = '';
      isKey = !!f && !f.list && wantKey;
      if (!isKey) r.at = { path: here(), text: '', open: true };
    } else if (c === '{' || c === '[') { stack.push({ list: c === '[', i: 0, key: null }); wantKey = c === '{'; }
    else if (c === '}' || c === ']') { stack.pop(); wantKey = false; }
    else if (c === ':') wantKey = false;
    else if (c === ',' && f) { if (f.list) f.i++; else wantKey = true; }
  }
  r.feed = (chunk) => { for (const c of String(chunk == null ? '' : chunk)) one(c); return r; };
  return r;
}

// 交上来就是给人看的几样：写到哪显到哪。[怎么说, 哪些键是正文]
const SAYS = {
  submitAnswer: ['正在作答', ['answer']],
  submitExplanation: ['正在讲解', ['summary', 'detail']],
  submitReview: ['正在写审阅', ['summary', 'issue', 'suggestion']],
  proposePlan: ['正在拟计划', ['summary', 'steps']],
  askClarification: ['有几点要先问你', ['questions']],
  remonstrate: ['有话要说', ['concern', 'suggestion']],
  finish: ['正在收尾', ['summary']],
  todoWrite: ['正在列任务', ['content']],
  note: ['正在记一笔', ['text']]
};
const TAIL = 110, ENOUGH = 12;
const tail = (s) => { s = s.replace(/\s+/g, ' ').trim(); return s.length > TAIL ? '……' + s.slice(-TAIL) : s; };

// 正在拟的这一步怎么说：{ head：在做哪一样、哪一条；field：写到哪一格；text：那一格写到哪的字（短的、编号一类不摆） }
export function writingOf(tool, r, sc) {
  const get = (k) => r.last.get(k) || '';
  const p = r.at.path, key = [...p].reverse().find((s) => typeof s === 'string') || '';
  if (Object.hasOwn(SAYS, tool)) {
    const [head, keys] = SAYS[tool], n = tool === 'submitReview' && p[0] === 'findings' ? '，第 ' + (p[1] + 1) + ' 条' : '';
    return { head: head + n, field: tool === 'submitExplanation' ? get('topic') : '', text: keys.includes(key) ? tail(r.at.text) : '' };
  }
  // 画图：写着的、画着的都摆出画法来
  if (tool === 'generateImage') return { head: '画' + (get('path') ? ' ' + whereOf(sc, get('path')) : '图'), field: '', text: tail(key === 'prompt' ? r.at.text : get('prompt')) };
  // 铺图：报到哪一道、哪一处
  if (tool === 'layAtlas') { const n = p[0] === 'circuits' ? p[1] : -1; return { head: '铺图' + (n >= 0 && r.named && r.named.at === 'circuits.' + n ? '「' + r.named.name + '」（第 ' + (n + 1) + ' 道）' : ''), field: '', text: key === 'places' || key === 'take' ? tail(r.at.text) : '' }; }
  // 新添的一条叫什么：正写着的那一条起了名才算（前一条的名不挪给后一条）
  const mine = (at) => (r.named && r.named.at === at ? '「' + r.named.name + '」' : '');
  let head = '', segs = null;
  if (tool === 'applyPush') {
    head = '添' + nounOf(get('path')) + mine('value');
    if (p[0] === 'value') segs = parse(get('path')).concat(0, p.slice(1));
  } else if (tool === 'bulkAdd') {
    const n = p[0] === 'items' && typeof p[1] === 'number' ? p[1] : -1;
    head = '添' + nounOf(get('collection')) + mine('items.' + n) + (n > 0 ? '（第 ' + (n + 1) + ' 个）' : '');
    if (n >= 0) segs = parse(get('collection')).concat(p.slice(1));
  } else if (tool === 'applyEdit' || tool === 'multiEdit') {
    const v = p.indexOf('value');
    head = get('path') ? '改 ' + whereOf(sc, get('path')) : TOOL_CN[tool];
    if (v >= 0) segs = v + 1 < p.length ? parse(get('path')).concat(p.slice(v + 1)) : [];
  } else {
    const path = get('path'), aim = path ? whereOf(sc, path) : get('collection') ? nounOf(get('collection')) : get('query') || get('name') || get('url');
    return { head: (Object.hasOwn(TOOL_CN, tool) ? TOOL_CN[tool] : String(tool || '')) + (aim ? ' ' + aim : ''), field: '', text: '' };
  }
  const text = segs && r.at.text.length >= ENOUGH && !/^\s*[[{]|^[\w.:/-]*$/.test(r.at.text) ? tail(r.at.text) : '';
  return { head, field: text && segs.length > 1 ? labelAt(sc, segs, contextOf(segs[0])) : '', text };
}
