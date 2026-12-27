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

// 一棵区划树是哪一方的。各卷写法不一：写 factionName 的、写 name 的、只写势力编号的；玩家那一棵记在 player 下，什么都没写就照主角那一方算
export function treeName(sc, key) {
  const root = (sc && obj(sc.adminHierarchy) && obj(sc.adminHierarchy[key]) && sc.adminHierarchy[key]) || {}, id = root.factionId || key;
  const listed = () => ((Array.isArray(sc && sc.factions) ? sc.factions : []).find((f) => obj(f) && f.id === id) || {}).name;
  return String(root.factionName || root.name || listed() || (key === 'player' && obj(sc && sc.playerInfo) && sc.playerInfo.factionName) || key);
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
    trees.push({ key, path: base, factionId: root.factionId || '', factionName: treeName(sc, key), nodes: walkDivisions(root, base, 0) });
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

// 给游戏的那一份区划。运行时凡写在 player 名下的都当玩家的地，不问它是哪一方的；工坊里换过主角、照势力编号立的树，出门前换到该在的名下：
// 玩家这一方的挪到 player（排在最前），占着 player 的别家挪回自己的编号。本来就对的、认不出玩家是哪一方的，原样交回
export function seatedTrees(sc) {
  const ah = sc && sc.adminHierarchy, facs = (Array.isArray(sc && sc.factions) ? sc.factions : []).filter((f) => obj(f) && f.name), pi = (sc && sc.playerInfo) || {};
  if (!obj(ah)) return ah;
  const pick = (id, name) => facs.find((f) => id && f.id === id) || facs.find((f) => name && f.name === name) || null;
  const lord = pick(pi.factionId, pi.factionName), keys = Object.keys(ah).filter((k) => obj(ah[k]));
  const whose = (k) => pick(ah[k].factionId, ah[k].factionName) || (k === 'player' ? null : pick(k, k));
  const held = keys.includes('player'), guest = held ? whose('player') : null, home = keys.find((k) => k !== 'player' && whose(k) === lord);
  if (!lord || (held && (!guest || guest === lord)) || (!held && !home)) return ah;
  const out = {}, named = (root, f) => Object.assign({}, root, { factionId: f.id || f.name, factionName: f.name });
  if (home) out.player = named(ah[home], lord);
  for (const k of Object.keys(ah)) if (k !== home && k !== 'player') out[k] = ah[k];
  if (guest) {
    const key = String(guest.id || guest.name), twin = out[key];   // 它在自己的编号下另有一棵：并作一棵
    out[key] = named(obj(twin) ? Object.assign({}, twin, ah.player, { divisions: [ah.player, twin].flatMap((r) => (Array.isArray(r.divisions) ? r.divisions : [])) }) : ah.player, guest);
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

// 图上有几处州县（map、mapData 都写着的，算画图的那一份）
export const mapCells = (sc) => [sc.map, sc.mapData].map((m) => (obj(m) && Array.isArray(m.regions) ? m.regions.length : 0)).find(Boolean) || 0;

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
