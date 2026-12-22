// 剧本工坊 · 底册（纯逻辑）：一卷里有名有姓的，一处一行——章、字段、条目、兵马、变量、年表、区划。
// 检索（Ctrl K）照它寻；国师的话里提到谁、写到哪一处，也照它认（locate）。
import { CHAPTERS, MISC, chapterKeys, chapterOf, topTitle, topNote, entityTitle, entitySub, entityNoun, placeOf } from './catalog.js';
import { valueName } from './naming.js';
import { adminTrees, flattenTree, variableRows, timelineRows } from './dialect.js';
import { parse, resolve, has } from './path.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const levelName = (v) => (v ? valueName(null, ['adminHierarchy', 'divisions', 0, 'level'], String(v)) || String(v) : '');

// → [{ kind, text, sub, find, segs, go }]：sub 显在名后；find 只供检索（编号、原键）；segs 在卷里的路径（章没有）；go 交给 navigate
export function register(sc) {
  const rows = [];
  const put = (kind, segs, text, sub, find) => rows.push({ kind, text, sub, find, segs, go: placeOf(segs) });
  for (const c of CHAPTERS.concat([MISC])) {
    rows.push({ kind: '章', text: c.short, sub: c.title, segs: null, go: { chapter: c.id } });
    const { present } = chapterKeys(sc, c.id);
    for (const k of present) put('字段', [k], topTitle(k), c.short, k + ' ' + topNote(k));
  }
  const list = (segs, top, kind) => segs.reduce((o, k) => (o ? o[k] : null), sc).forEach((it, i) => {
    if (isPlain(it)) put(kind, segs.concat(i), entityTitle(top, it, i, sc), entitySub(top, it, sc), String(it.id || ''));
  });
  for (const k of Object.keys(sc)) if (Array.isArray(sc[k]) && sc[k].some(isPlain)) list([k], k, entityNoun(k));
  if (isPlain(sc.military) && Array.isArray(sc.military.initialTroops)) list(['military', 'initialTroops'], 'initialTroops', '兵马');
  if (isPlain(sc.variables)) for (const r of variableRows(sc)) { const segs = parse(r.path); put('变量', segs, entityTitle('variables', r.item, segs[2]), r.kindLabel, ''); }
  if (isPlain(sc.timeline)) for (const r of timelineRows(sc)) { const segs = parse(r.path); put('年表', segs, entityTitle('timeline', r.item, segs[2]), ({ past: '过去', future: '将来' })[segs[1]] || String(segs[1]), ''); }
  for (const t of adminTrees(sc)) {
    for (const n of flattenTree(t.nodes)) {
      if (isPlain(n.node)) put('区划', parse(n.path), String(n.node.name || n.node.id || ''), [t.factionName, levelName(n.node.level)].filter(Boolean).join(' · '), String(n.node.id || ''));
    }
  }
  return rows;
}

// 名字整合的最前，打头的次之，含着的再次，只在注里的最后；同分时人物、势力在先
const KIND_FIRST = { 人物: 0, 势力: 0.1, 章: 0.2, 字段: 0.3, 区划: 0.4, 事件: 0.5 };
const biasOf = (row) => KIND_FIRST[row.kind] ?? 0.8;
export function score(row, q) {
  const t = row.text.toLowerCase();
  if (t === q) return 0 + biasOf(row);
  if (t.startsWith(q)) return 1 + biasOf(row);
  if (t.includes(q)) return 2 + biasOf(row);
  if (row.sub && row.sub.toLowerCase().includes(q)) return 3 + biasOf(row);
  if (row.find && row.find.toLowerCase().includes(q)) return 4 + biasOf(row);
  return -1;
}

// 国师随口写的一处（「characters[3].aiPersona」「势力·东林党」「主角的开场白」）在卷里是哪儿 → 路径各段；认不出 → null。
// 写着路径的照路径（走不到底的退到走得到的那一层）；写着名字的照底册，名字长的优先，条目先于字段。rows：先前取过的底册
export function locate(sc, text, rows = null) {
  const s = String(text || '');
  for (const [p] of s.matchAll(/[A-Za-z_]\w*(?:\.[^\s.,，。、；;:：（）()「」[\]]+|\[[^\]]+\])*/g)) {
    if (!Object.hasOwn(sc, parse(p.replace(/\[.*$/, ''))[0])) continue;
    let segs = resolve(sc, p);
    while (segs.length > 1 && !has(sc, segs)) segs = segs.slice(0, -1);
    return segs;
  }
  let best = null;
  for (const r of rows || register(sc)) {
    if (!r.segs || r.text.length < 2 || !s.includes(r.text)) continue;
    const weigh = (x) => (x.kind === '字段' ? 0 : 100) + x.text.length - biasOf(x) / 2;
    if (!best || weigh(r) > weigh(best)) best = r;
  }
  return best ? best.segs : null;
}
