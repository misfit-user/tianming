// 国师席 · 人话：国师每一步做了什么（工具签）、校验提示里的编号换成名字、国师写的短文排成段落。
// 纯函数（短文排版只用 h 造节点，不拼 HTML）；词与旧栏同一套，元首专属词换中立词。
import { h } from '../../core/dom.js';
import { pathLabel } from '../model/catalog.js';
import { resolve } from '../model/path.js';

export const TOOL_CN = {
  getField: '查看', getFields: '查看', searchEntities: '搜索', globalSearch: '全文检索', findReferences: '查引用', listCollection: '浏览',
  describeSchema: '查字段形状', listGaps: '查缺口', fieldContract: '查运行契约', genReference: '查生成范式', readSource: '读源码', listSource: '列源码',
  grepSource: '搜源码', readAttachment: '读附件', searchAttachment: '搜附件', readAttachmentJson: '读附件字段', mapOverview: '看舆图概况',
  statsAggregate: '统计', readQuickTestReport: '读快测报告', validateDraft: '校验', preflight: '运行时体检', checkHistory: '核对史实', webFetch: '读网页',
  listCheckpoints: '看检查点', rollbackCheckpoint: '回滚检查点', applyEdit: '修改', applyPush: '新增', removeEntity: '删除', renameEntity: '改名',
  multiEdit: '批量修改', bulkAdd: '批量新增', bulkUpdate: '按条件批改', applyAttachmentField: '从附件取字段', copyField: '复制字段',
  editAtlas: '改舆图', mapAssignOwner: '改归属', renameRegion: '改地名', generateImage: '生成图像', note: '记一笔', todoWrite: '任务清单', askClarification: '请教你',
  remonstrate: '进谏', flagUncertain: '标记待核', recordConvention: '记下约定', saveMemory: '记下记忆', useSkill: '展开技能', saveSkill: '存技能',
  requestTools: '申请工具', finish: '收尾', proposePlan: '拟计划', submitReview: '交审阅', submitAnswer: '作答', submitExplanation: '讲解', macroCompact: '压缩前情'
};

// 写剧本的工具（步子前点朱）
export const WRITES = new Set(['applyEdit', 'applyPush', 'removeEntity', 'renameEntity', 'multiEdit', 'bulkAdd', 'bulkUpdate', 'applyAttachmentField', 'copyField', 'editAtlas', 'mapAssignOwner', 'renameRegion', 'generateImage', 'rollbackCheckpoint']);

const COLL_CN = {
  characters: '人物', factions: '势力', parties: '党派', classes: '阶层', items: '物品', events: '事件', rigidHistoryEvents: '史实事件', timeline: '编年',
  families: '家族', cities: '城市', traitDefinitions: '特质', adminHierarchy: '行政区划', military: '军务', variables: '变量', relations: '关系',
  factionRelations: '势力关系', openingLetters: '开场书信', government: '官制', officeTree: '官职树', goals: '目标', playerInfo: '玩家设定',
  gameSettings: '开局设置', worldSettings: '世界设定', map: '舆图', mapData: '舆图数据'
};
const coll = (c) => COLL_CN[c] || String(c || '');

export function shortVal(v, max = 48) {
  if (v == null || v === '') return '空';
  if (typeof v === 'boolean') return v ? '是' : '否';
  if (Array.isArray(v)) {
    if (!v.length) return '空';
    if (v.every((x) => x == null || typeof x !== 'object')) { const s = v.join('、'); return s.length > max ? s.slice(0, max) + '…' : s; }
    return v.length + ' 项';
  }
  if (typeof v === 'object') { const n = v.name || v.title || v.label || v.id; return n ? '「' + String(n).slice(0, max) + '」' : Object.keys(v).length + ' 个字段'; }
  const s = String(v).replace(/\s+/g, ' ');
  return s.length > max ? s.slice(0, max) + '…' : s;
}

// 国师给的路径说成人话，认不出照原样
export function friendlyPath(sc, path) {
  const p = String(path || '');
  if (!p) return '剧本';
  try {
    return pathLabel(sc, resolve(sc, p)) || p;
  } catch (_err) {
    return p;
  }
}

// 舆图上几笔改了什么：引擎逐笔回的话，头一笔与笔数
const mapSteps = (r, i) => { const done = r.changes || [], n = done.length || (Array.isArray(i.operations) ? i.operations.length : 0); return done.length ? '：' + shortVal(done[0], 40) + (n > 1 ? ' 等 ' + n + ' 笔' : '') : n ? ' ' + n + ' 笔' : ''; };
const entName = (o) => (o && typeof o === 'object' ? String(o.name || o.title || o.label || o.displayName || o.id || '') : '');

export function stepLabel(step, sc) {
  const n = step.name, i = step.input || {}, r = step.result || {};
  const fp = (p) => friendlyPath(sc, p);
  switch (n) {
    case 'applyEdit': return '修改 ' + fp(i.path) + ' ＝ ' + shortVal(i.value, 36);
    case 'getFields': return '查看 ' + ((i.paths || []).slice(0, 3).map(fp).join('、') || '多处') + ((i.paths || []).length > 3 ? ' 等 ' + i.paths.length + ' 处' : '');
    case 'getField': return '查看 ' + fp(i.path);
    case 'applyPush': return '新增 ' + coll(i.path) + '「' + (entName(i.value) || shortVal(i.value, 24)) + '」';
    case 'removeEntity': return '删除 ' + fp(i.path);
    case 'searchEntities': return '在' + coll(i.collection) + '里搜' + (i.query ? '「' + i.query + '」' : '') + (r.total != null ? '（' + r.total + ' 条）' : r.count != null ? '（' + r.count + ' 条）' : '');
    case 'globalSearch': return '全文检索「' + (i.query || '') + '」' + (r.total != null ? '（' + r.total + ' 处）' : '');
    case 'findReferences': return '查「' + (i.name || '') + '」被谁引用' + (r.exactCount != null ? '（' + r.exactCount + ' 处）' : '');
    case 'renameEntity': return '改名「' + (i.oldName || '') + '」→「' + (i.newName || '') + '」' + (r.changed != null ? '（连带 ' + r.changed + ' 处）' : '');
    case 'listCollection': return '浏览' + coll(i.collection) + (r.count != null ? '（共 ' + r.count + '）' : '');
    case 'describeSchema': return '查字段形状 ' + (i.kind ? coll(i.kind) : '');
    case 'fieldContract': return '查「' + coll(i.field) + '」在游戏里怎么用';
    case 'listGaps': return '查缺口' + (r.requiredMissing ? '：运行所需缺 ' + r.requiredMissing.length + ' 处' : '');
    case 'validateDraft': return '校验' + (r.ok === false ? '：' + (r.violations || []).length + ' 处问题' : r.ok === true ? '：通过' : '');
    case 'preflight': return '运行时体检' + (r.bootable === false ? '：' + (r.blockers || []).length + ' 处会挡住开局' : r.bootable === true ? '：能开局' : '');
    case 'bulkAdd': return '批量新增 ' + (r.added != null ? r.added + ' 个' : '') + coll(i.collection);
    case 'bulkUpdate': return '按条件批改' + coll(i.collection) + (r.updated != null ? ' ' + r.updated + ' 条' : '');
    case 'multiEdit': return '一次改 ' + (r.applied != null ? r.applied : (i.edits || []).length) + ' 处';
    case 'copyField': return '复制 ' + fp(i.from) + ' → ' + fp(i.to);
    case 'statsAggregate': return '统计' + coll(i.collection);
    case 'editAtlas': return '改舆图' + mapSteps(r, i);
    case 'mapOverview': return '看舆图' + (r.filter ? '：' + shortVal(r.filter, 30) : '') + (r.count != null ? '（' + r.count + ' 处）' : '');
    case 'mapAssignOwner': return r.changes ? '改归属' + mapSteps(r, i) : '把「' + (i.region || i.regionId || '') + '」划归「' + (i.owner || i.faction || '') + '」';
    case 'renameRegion': return r.changes ? '改地名' + mapSteps(r, i) : '地名「' + (i.region || i.regionId || '') + '」改作「' + (i.name || i.newName || '') + '」';
    case 'webFetch': return '读网页 ' + site(i.url) + (r.title ? '「' + shortVal(r.title, 24) + '」' : '') + (r.ok === false && r.reason ? '：' + shortVal(r.reason, 40) : '');
    case 'checkHistory': return '核对史实 ' + ((i.facts || []).length || '') + ' 条' + (r.lowConfidence ? '，' + r.lowConfidence + ' 条存疑' : '');
    case 'note': return '记一笔：' + shortVal(i.text, 60);
    case 'todoWrite': {
      const todos = i.todos || [];
      const done = todos.filter((t) => t && t.status === 'completed').length;
      return '任务清单 ' + todos.length + ' 项' + (done ? '，已完成 ' + done : '');
    }
    case 'flagUncertain': return '标记待核 ' + fp(i.path) + (i.reason ? '：' + shortVal(i.reason, 40) : '');
    case 'recordConvention': return '建议记下约定：' + shortVal(i.convention, 50);
    case 'requestTools': return '申请工具 ' + (i.tools || i.names || []).join('、');
    case 'askClarification': return '请教你 ' + ((i.questions || []).length || '') + ' 个问题';
    case 'remonstrate': return '进谏：' + shortVal(i.concern, 40);
    case 'finish': return '收尾：' + shortVal(String(i.summary || '').replace(/\*\*|__|`|^#+\s*|^\s*[-*]\s+/gm, ''), 60);
    default: {
      const k = i && typeof i === 'object' ? Object.keys(i)[0] : null;
      return (TOOL_CN[n] || n) + (k ? ' ' + shortVal(i[k], 40) : '');
    }
  }
}

function site(u) {
  try { return new URL(u).hostname; } catch (_err) { return String(u || '').slice(0, 40); }
}

// ---------- 校验提示 ----------
const VGROUP_CN = {
  'admin-population': '区划人口', 'faction-refs': '势力引用', 'region-coverage': '区划覆盖', 'timeline-compliance': '时间线', 'char-completeness': '人物完整',
  'relation-consistency': '关系一致', 'runtime-chars': '人物运行', 'runtime-office': '官制运行', 'runtime-boot': '开局运行', history: '史实', numbers: '数值'
};

export function idNames(sc) {
  const map = new Map();
  for (const k of Object.keys(sc || {})) {
    const v = sc[k];
    if (!Array.isArray(v)) continue;
    for (const o of v) if (o && typeof o === 'object' && o.id != null && (o.name || o.title) && !map.has(String(o.id))) map.set(String(o.id), String(o.name || o.title));
  }
  return map;
}

export function readable(text, names) {
  let t = String(text || '');
  t = t.replace(/^\s*\[([a-z][a-z0-9-]*)\]\s*/i, (_m, g) => (VGROUP_CN[g] ? VGROUP_CN[g] + '：' : ''));
  if (names && names.size) t = t.replace(/[「[]?\b([A-Za-z]+_[A-Za-z0-9_-]{4,})\b[」\]]?/g, (m, id) => (names.has(id) ? '「' + names.get(id) + '」' : m));
  return t;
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
