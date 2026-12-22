// 剧本工坊 · 两种写法的读法。
// 官方剧本并存几种形状：变量有「数组」（天启、晚唐）与「分类对象」（绍宋：base / other / formulas），
// globalRules 有「整段文字」与「条文数组」，区划有扁平与递归两路（divisions / children）。
// 工坊不互转，只提供按原样逐条列出的读法；写回仍是原路径。

const obj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

const VARIABLE_KIND = { base: '基础', other: '其他', formulas: '公式' };

export function describe(sc) {
  const vars = sc && sc.variables;
  const rules = sc && sc.globalRules;
  return {
    variables: Array.isArray(vars) ? 'list' : obj(vars) ? 'kinded' : 'none',
    globalRules: typeof rules === 'string' ? 'text' : Array.isArray(rules) ? 'list' : rules == null ? 'none' : 'other',
    timeline: Array.isArray(sc && sc.timeline) ? 'list' : obj(sc && sc.timeline) ? 'pastFuture' : 'none'
  };
}

// 变量逐条：{ path, item, kind, kindLabel }
export function variableRows(sc) {
  const vars = sc && sc.variables;
  if (Array.isArray(vars)) return vars.map((item, i) => ({ path: 'variables.' + i, item, kind: '', kindLabel: '' }));
  if (!obj(vars)) return [];
  const rows = [];
  for (const kind of Object.keys(vars)) {
    const list = vars[kind];
    if (!Array.isArray(list)) continue;
    list.forEach((item, i) => rows.push({ path: 'variables.' + kind + '.' + i, item, kind, kindLabel: VARIABLE_KIND[kind] || kind }));
  }
  return rows;
}

export function variableKindLabel(kind) {
  return VARIABLE_KIND[kind] || kind;
}

// 区划：每个势力一棵树。节点 { path, node, depth, childKey, children }
export function adminTrees(sc) {
  const ah = sc && sc.adminHierarchy;
  if (!obj(ah)) return [];
  const trees = [];
  for (const key of Object.keys(ah)) {
    const root = ah[key];
    if (!obj(root)) continue;
    const base = 'adminHierarchy.' + key;
    trees.push({ key, path: base, factionId: root.factionId || '', factionName: root.factionName || key, nodes: walkDivisions(root, base, 0) });
  }
  return trees;
}

// 势力名录里有、区划里还没有树的几方，各给一个空根。写法同舆图引擎落新地时一样：玩家这一方记在 player 下，别的记在势力编号下
export function bareRoots(sc) {
  const trees = adminTrees(sc), pi = (sc && sc.playerInfo) || {}, taken = new Set(trees.map((t) => t.key)), out = [];
  for (const f of Array.isArray(sc && sc.factions) ? sc.factions : []) {
    if (!obj(f) || !f.name) continue;
    const id = f.id || f.name, mine = pi.factionId === id || pi.factionName === f.name;
    const key = mine ? 'player' : String(id);
    if (key.includes('.') || taken.has(key) || trees.some((t) => t.factionId === id || t.factionName === f.name || t.key === f.name)) continue;
    taken.add(key);
    out.push({ key, name: f.name, root: { factionId: id, factionName: f.name, divisions: [] } });
  }
  return out;
}

function childKeyOf(node) {
  if (Array.isArray(node.divisions)) return 'divisions';
  if (Array.isArray(node.children)) return 'children';
  return '';
}

function walkDivisions(node, path, depth) {
  const ck = childKeyOf(node);
  if (!ck) return [];
  return node[ck].map((child, i) => {
    const p = path + '.' + ck + '.' + i;
    return { path: p, node: child, depth, childKey: obj(child) ? childKeyOf(child) : '', children: obj(child) ? walkDivisions(child, p, depth + 1) : [] };
  });
}

// 树压平（目录用）
export function flattenTree(nodes, out = []) {
  for (const n of nodes) {
    out.push(n);
    flattenTree(n.children, out);
  }
  return out;
}

// 时间线：past / future 两段或一列
export function timelineRows(sc) {
  const t = sc && sc.timeline;
  if (Array.isArray(t)) return t.map((item, i) => ({ path: 'timeline.' + i, item, part: '' }));
  if (!obj(t)) return [];
  const rows = [];
  for (const part of Object.keys(t)) {
    if (!Array.isArray(t[part])) continue;
    t[part].forEach((item, i) => rows.push({ path: 'timeline.' + part + '.' + i, item, part }));
  }
  return rows;
}
