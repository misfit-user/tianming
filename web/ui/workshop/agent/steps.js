// 国师席 · 人话：国师每一步做了什么（工具签）、国师写的短文排成段落。校验提示怎么说见 model/checkup.js。
// 纯函数（短文排版只用 h 造节点，不拼 HTML）；词与旧栏同一套，元首专属词换中立词。
import { h } from '../../core/dom.js';
import { pathLabel, entityNoun, topTitle, labelAt, contextOf } from '../model/catalog.js';
import { valueName } from '../model/naming.js';
import { parse, resolve } from '../model/path.js';
import { isPicture, pictureWords } from '../model/pictures.js';
import { titleOf } from '../model/leaf.js';
import { splitName } from '../views/cover.js';

export const TOOL_CN = {
  getField: '查看', getFields: '查看', searchEntities: '搜索', globalSearch: '全文检索', findReferences: '查引用', listCollection: '浏览',
  describeSchema: '查字段形状', listGaps: '查缺口', fieldContract: '查运行契约', genReference: '查生成范式', readSource: '读源码', listSource: '列源码',
  grepSource: '搜源码', listAttachments: '看案头目录', readAttachment: '读资料', searchAttachment: '查资料', readAttachmentJson: '看资料里的字段', mapOverview: '看舆图概况',
  statsAggregate: '统计', readQuickTestReport: '读快测报告', validateDraft: '校验', preflight: '运行时体检', checkHistory: '核对史实', webFetch: '读网页',
  listCheckpoints: '看检查点', rollbackCheckpoint: '回滚检查点', applyEdit: '修改', applyPush: '新增', removeEntity: '删除', renameEntity: '改名',
  multiEdit: '批量修改', bulkAdd: '批量新增', bulkUpdate: '按条件批改', applyAttachmentField: '从资料搬来', copyField: '复制字段',
  editAtlas: '改舆图', layAtlas: '铺图', mapAssignOwner: '改归属', renameRegion: '改地名', generateImage: '画图', viewImage: '看图', note: '记一笔', todoWrite: '列任务', askClarification: '有几点要请教',
  remonstrate: '有话要说', flagUncertain: '标记待核', recordConvention: '记下约定', saveMemory: '记下记忆', useSkill: '照技能做', saveSkill: '存技能',
  requestTools: '取工具', finish: '收尾', proposePlan: '拟计划', submitReview: '写审阅', submitAnswer: '作答', submitExplanation: '写讲解', macroCompact: '压缩前情'
};

// 步子分四样：动稿子的、核对的、记事的，其余是查看
const WRITES = new Set(['applyEdit', 'applyPush', 'removeEntity', 'renameEntity', 'multiEdit', 'bulkAdd', 'bulkUpdate', 'applyAttachmentField', 'copyField', 'editAtlas', 'layAtlas', 'mapAssignOwner', 'renameRegion', 'generateImage', 'rollbackCheckpoint']);
const CHECKS = new Set(['validateDraft', 'preflight', 'checkHistory', 'readQuickTestReport']);
const NOTED = new Set(['note', 'flagUncertain', 'recordConvention', 'saveMemory', 'saveSkill', 'useSkill', 'macroCompact']);
export const stepKind = (name) => (WRITES.has(name) ? 'write' : CHECKS.has(name) ? 'check' : NOTED.has(name) ? 'note' : 'read');
// 这几样不列在步子里：交上来就是结果的（席上另画一张卡）、任务单（另有一张单子跟着走）、国师自己取用工具
export const SILENT = new Set(['askClarification', 'remonstrate', 'proposePlan', 'submitReview', 'submitAnswer', 'submitExplanation', 'todoWrite', 'requestTools', 'listCheckpoints']);
// 内核在国师的话里插的几句（正在重试、压缩前情……）：整句套在圆括号里、以省略号收尾。不是国师说的，席上小一号淡着写
export const isAside = (text) => /^（[^]*…）$/.test(String(text || '').trim());
// 一轮的步子合成一句：查看 3 · 动笔 4 · 核对 1
const KIND_CN = [['read', '查看'], ['write', '动笔'], ['check', '核对'], ['note', '记事']];
export const tallyOf = (kinds) => KIND_CN.map(([k, label]) => [label, kinds.filter((x) => x === k).length]).filter(([, n]) => n).map(([label, n]) => label + ' ' + n).join(' · ');

export function shortVal(v, max = 48) {
  if (v == null || v === '') return '空';
  if (typeof v === 'boolean') return v ? '是' : '否';
  if (Array.isArray(v)) {
    if (!v.length) return '空';
    if (v.every((x) => x == null || typeof x !== 'object')) { const s = v.map((x) => (isPicture(x) ? pictureWords(x) : x)).join('、'); return s.length > max ? s.slice(0, max) + '…' : s; }
    return v.length + ' 项';
  }
  if (typeof v === 'object') { const n = v.name || v.title || v.label || v.id; return n ? '「' + String(n).slice(0, max) + '」' : Object.keys(v).length + ' 样'; }
  if (isPicture(v)) return pictureWords(v);
  const s = String(v).replace(/\s+/g, ' ');
  return s.length > max ? s.slice(0, max) + '…' : s;
}

// 国师给的路径说成人话，认不出照原样
export function whereOf(sc, path) {
  const p = String(path || '');
  if (!p) return '整卷';
  try {
    return pathLabel(sc, resolve(sc, p)) || p;
  } catch (_err) {
    return p;
  }
}
// 一张表里的一条叫什么：人物、势力、兵马……（看路径末了那一列）
const LIST_NOUN = { initialTroops: '兵马', armies: '兵马', positions: '职位', divisions: '区划', children: '区划', regions: '州县' };
export function nounOf(path) {
  const segs = parse(path), key = segs.filter((s) => typeof s === 'string').pop() || '';
  const noun = LIST_NOUN[key] || entityNoun(key);
  if (noun !== '条目') return noun;
  const t = segs.length > 1 ? labelAt(null, segs, contextOf(segs[0])) : topTitle(key);
  return t && t !== key ? t : '条目';
}

// 没写成的一笔 → [改的是哪儿, 为什么]。哪儿：内核记的是一串记号（field:路径、append:名录、atlas、saveMemory:名……）；
// 为什么：内核那句话多半是说给模型听的，带着工具名、路径的不摆给人看
export function missedOf(sc, f) {
  const at = [...new Set((f.targets || []).map((t) => {
    const [, kind, rest] = /^(\w*):?([^]*)$/.exec(String(t));
    if (kind === 'field') return whereOf(sc, rest);
    if (kind === 'append') return '新增' + nounOf(rest);
    if (kind === 'atlas') return '舆图';
    return (TOOL_CN[f.tool] || f.tool) + (kind === 'saveMemory' || kind === 'saveSkill' ? '「' + rest + '」' : '');
  }))];
  const why = String(f.reason || '');
  return [at.slice(0, 3).join('、') + (at.length > 3 ? ' 等 ' + at.length + ' 处' : '') || TOOL_CN[f.tool] || f.tool,
    /[\u4e00-\u9fff]/.test(why) && why !== '写入失败' && !/[a-z][A-Z]|\w\.\w/.test(why) ? why : ''];
}

// 舆图上几笔改了什么：引擎逐笔回的话，头一笔与笔数
const mapSteps = (r, i) => { const done = r.changes || [], n = done.length || (Array.isArray(i.operations) ? i.operations.length : 0); return done.length ? '：' + shortVal(done[0], 40) + (n > 1 ? ' 等 ' + n + ' 笔' : '') : n ? ' ' + n + ' 笔' : ''; };
const entName = (o) => (o && typeof o === 'object' ? String(o.name || o.title || o.label || o.displayName || o.id || '') : '');
const total = (n, unit) => (n == null ? '' : n === 0 ? '：没有' : '（' + n + ' ' + unit + '）');
// 资料怎么称呼：明史/列传/卷二五九.txt → 《明史·列传·卷二五九》
const tome = (name) => '《' + titleOf(name) + '》';
// 读到了哪里：读全了的不必说；从头读的说开头；半截起读的说大约几成处
const whereIn = (r) => (!r.totalChars || (!r.from && r.done) ? '' : !r.from ? '的开头' : '，约' + '一二三四五六七八九十'[Math.min(9, Math.floor(r.from * 10 / r.totalChars))] + '成处');
const none = (r) => (r.ok === false ? '：没找着' : '');
// 指着哪张图：编号（图3）照说，写的是字段路径就说是哪儿
const picAt = (sc, ref) => { const m = /^\s*〔?图\s?(\d+)/.exec(String(ref)); return m ? '图' + m[1] : whereOf(sc, ref); };
// 写进去的值：英文代号照位置称中文，编号称它在卷里的名
const valued = (sc, path, v, max) => { const s = typeof v === 'string' ? valueName(sc, resolve(sc, path), v) : ''; return s || shortVal(v, max); };

// 翻资料的一步翻到了哪：席上点它，就在旁边翻开到那里（handscroll.js 的 open）→ { name, from, to } | { name, query } | { name, path } | { name } | null
export function spotOf({ name, input, result }) {
  const i = input || {}, r = result || {};
  if (r.ok === false) return null;
  if (name === 'readAttachment') return { name: r.name, from: r.from, to: r.to };
  if (name === 'searchAttachment') { const at = r.name || (r.hits && r.hits[0] ? r.hits[0].name : ''); return at ? { name: at, query: String(i.query) } : null; }
  if (name === 'readAttachmentJson') return { name: r.name, path: r.path || '' };
  if (name === 'applyAttachmentField') return { name: r.name, path: String(i.attachmentPath || '') };
  return name === 'listAttachments' && r.name ? { name: r.name } : null;
}

export function stepLabel(step, sc) {
  const n = step.name, i = step.input || {}, r = step.result || {};
  const fp = (p) => whereOf(sc, p);
  switch (n) {
    case 'applyEdit': return '改 ' + fp(i.path) + '：' + valued(sc, i.path, i.value, 36);
    case 'getFields': return '查看 ' + ((i.paths || []).slice(0, 3).map(fp).join('、') || '几处') + ((i.paths || []).length > 3 ? ' 等 ' + i.paths.length + ' 处' : '');
    case 'getField': return '查看 ' + fp(i.path) + none(r);
    case 'applyPush': return '添' + nounOf(i.path) + '「' + (entName(i.value) || valued(sc, i.path, i.value, 24)) + '」';
    case 'removeEntity': return '删 ' + fp(i.path);
    case 'searchEntities': return (i.collection ? '在' + nounOf(i.collection) + '里搜' : '搜') + (i.query ? '「' + i.query + '」' : '') + total(r.count, '条') + none(r);
    case 'globalSearch': return '通卷搜「' + (i.query || '') + '」' + total(r.total, '处');
    case 'findReferences': return '查「' + (i.name || '') + '」被谁引用' + total(r.exactCount, '处');
    case 'renameEntity': return '改名「' + (i.oldName || '') + '」→「' + (i.newName || '') + '」' + (r.changed != null ? '（连带 ' + r.changed + ' 处）' : '');
    case 'listCollection': return '翻看' + nounOf(i.collection) + '名录' + total(r.count, '条') + none(r);
    case 'describeSchema': return '查' + (i.kind ? nounOf(i.kind) : '') + '有哪些字段';
    case 'fieldContract': return '查「' + (topTitle(String(i.field || '')) || i.field || '') + '」在游戏里怎么用';
    case 'listGaps': return '查缺口' + (r.requiredMissing ? '：运行所需缺 ' + r.requiredMissing.length + ' 处' : '');
    case 'validateDraft': return '校验' + (r.ok === false ? '：' + (r.violations || []).length + ' 处问题' : r.ok === true ? '：通过' : '');
    case 'preflight': return '运行时体检' + (r.bootable === false ? '：' + (r.blockers || []).length + ' 处会挡住开局' : r.bootable === true ? '：能开局' : '');
    case 'bulkAdd': return '添' + (r.added != null ? ' ' + r.added + ' 条' : '') + nounOf(i.collection);
    case 'bulkUpdate': return '按条件批改' + nounOf(i.collection) + (r.changed != null ? ' ' + r.changed + ' 条' : '');
    case 'multiEdit': return '一次改 ' + (r.applied != null ? r.applied : (i.edits || []).length) + ' 处';
    case 'copyField': { const at = picAt(sc, i.from); return /^图\d+$/.test(at) ? '把' + at + '放到 ' + fp(i.to) : '照 ' + at + ' 抄到 ' + fp(i.to); }
    case 'generateImage': return '画' + (i.path ? ' ' + fp(i.path) : '图') + ((i.from || []).length ? '，照' + i.from.map((x) => picAt(sc, x)).join('、') + '改' : '') + (r.pictures ? '：' + r.pictures.length + ' 张给你挑' : r.declined ? '：你说不画' : r.aborted ? '：停下了' : r.ok === false ? '：没画成' : '');
    case 'viewImage': return '看图：' + (i.pictures || []).map((x) => picAt(sc, x)).join('、') + none(r);
    case 'statsAggregate': return '统计' + nounOf(i.collection);
    case 'editAtlas': return '改舆图' + mapSteps(r, i);
    case 'layAtlas': return '铺图' + (r.changes ? '：' + r.changes[0].replace(/^铺图：/, '') + '，底图《' + splitName(r.base || '')[0] + '》' : (i.circuits || []).length ? ' ' + i.circuits.length + ' 道' : '');
    case 'mapOverview': return '看' + (r.scroll || i.map ? '《' + splitName(r.scroll || i.map)[0] + '》的' : '') + '舆图' + (r.filter ? '：' + shortVal(r.filter, 30) : '') + total(r.count, '处') + none(r);
    case 'mapAssignOwner': return r.changes ? '改归属' + mapSteps(r, i) : '把「' + (i.region || i.regionId || '') + '」划归「' + (i.owner || i.faction || '') + '」';
    case 'renameRegion': return r.changes ? '改地名' + mapSteps(r, i) : '地名「' + (i.region || i.regionId || '') + '」改作「' + (i.name || i.newName || '') + '」';
    case 'listAttachments': return r.name || i.name ? '看' + tome(r.name || i.name) + '的目录' + total(r.total, '条') + none(r) : '看案头有哪些资料' + total(r.total, '样');
    case 'readAttachment': return '读' + tome(r.name || i.name) + (r.section || i.section ? '· ' + shortVal(r.section || i.section, 24) : whereIn(r)) + none(r);
    case 'searchAttachment': return '在' + (i.name || r.name ? tome(r.name || i.name) : '案头资料') + '里找「' + shortVal(String(i.query || '').split(/[|｜]/).map((s) => s.trim()).filter(Boolean).join('、'), 24) + '」' + total(r.total, '处') + none(r);
    case 'readAttachmentJson': return '看' + tome(r.name || i.name) + (i.path ? '的「' + shortVal(i.path, 36) + '」' : '有哪些内容') + none(r);
    case 'applyAttachmentField': return '从' + tome(r.name || i.name) + '搬「' + shortVal(i.attachmentPath, 30) + '」到 ' + fp(i.draftPath);
    case 'webFetch': return '读网页 ' + site(i.url) + (r.title ? '「' + shortVal(r.title, 24) + '」' : '') + (r.ok === false && r.reason ? '：' + shortVal(r.reason, 40) : '');
    case 'checkHistory': return '核对史实' + ((i.facts || []).length ? ' ' + i.facts.length + ' 条' : '') + (r.lowConfidence ? '，' + r.lowConfidence + ' 条存疑' : '');
    case 'note': return '记一笔：' + shortVal(i.text, 60);
    case 'flagUncertain': return '标记待核 ' + fp(i.path) + (i.reason ? '：' + shortVal(i.reason, 40) : '');
    case 'recordConvention': return '想记下约定：' + shortVal(i.convention, 50);
    case 'saveMemory': return '想记下「' + shortVal(i.name, 30) + '」';
    case 'saveSkill': return '想存下技能「' + shortVal(i.name, 30) + '」';
    case 'useSkill': return '照技能「' + shortVal(i.name, 30) + '」做';
    default: {
      const k = i && typeof i === 'object' ? Object.keys(i)[0] : null;
      return (TOOL_CN[n] || n) + (k ? ' ' + shortVal(i[k], 40) : '');
    }
  }
}

function site(u) {
  try { return new URL(u).hostname; } catch (_err) { return String(u || '').slice(0, 40); }
}

// ---------- 国师写的短文：段落、列表、标题、加粗、行内码、表格（不认 HTML，一律当字） ----------
function inline(text) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m;
  const s = String(text);
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const tok = m[0];
    out.push(tok[0] === '`' ? h('code', tok.slice(1, -1)) : h('b', tok.slice(2, -2)));
    last = m.index + tok.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export function prose(src) {
  const box = h('div.ag-md');
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  let list = null, para = [];
  const flushPara = () => { if (para.length) { box.append(h('p', inline(para.join('')))); para = []; } };
  const flushList = () => { if (list) { box.append(list); list = null; } };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], line = raw.trim();
    if (!line) { flushPara(); flushList(); continue; }
    if (/^```/.test(line)) {
      flushPara(); flushList();
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i].trim()); i++) code.push(lines[i]);
      box.append(h('pre', code.join('\n')));
      continue;
    }
    if (/^\|.*\|$/.test(line) && i + 1 < lines.length && /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(lines[i + 1].trim())) {
      flushPara(); flushList();
      const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const head = cells(line);
      const body = [];
      for (i += 2; i < lines.length && /^\|.*\|$/.test(lines[i].trim()); i++) body.push(cells(lines[i]));
      i--;
      box.append(h('table', h('thead', h('tr', head.map((c) => h('th', inline(c))))), h('tbody', body.map((r) => h('tr', r.map((c) => h('td', inline(c))))))));
      continue;
    }
    const hd = line.match(/^(#{1,4})\s+(.*)$/);
    if (hd) { flushPara(); flushList(); box.append(h('h5', inline(hd[2]))); continue; }
    const li = line.match(/^(?:[-*·]|\d+[.、)])\s+(.*)$/);
    if (li) {
      flushPara();
      const ordered = /^\d/.test(line);
      if (!list || (list.tagName === 'OL') !== ordered) { flushList(); list = h(ordered ? 'ol' : 'ul'); }
      list.append(h('li', inline(li[1])));
      continue;
    }
    flushList();
    para.push((para.length ? '\n' : '') + line);
  }
  flushPara(); flushList();
  return box;
}
