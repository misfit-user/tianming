// 剧本工坊 · 底册（纯逻辑）：一卷里有名有姓的，一处一行——章、字段、条目、官职、兵马、变量、年表、区划、舆图上的州县与省道。
// 检索（Ctrl K）照它寻（seek），文中写到的另寻（inText）；国师的话里提到谁、写到哪一处，也照它认（locate）。
import { GLANCE, CHAPTERS, MISC, chapterKeys, topTitle, topNote, entityTitle, entitySub, entityNoun, pathLabel, placeOf } from './catalog.js';
import { valueName } from './naming.js';
import { adminTrees, variableRows, timelineRows } from './dialect.js';
import { parse, format, resolve, has } from './path.js';
import { isPicture } from './pictures.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const levelName = (v) => (v ? valueName(null, ['adminHierarchy', 'divisions', 0, 'level'], String(v)) || String(v) : '');

// → [{ kind, text, sub, find, segs, go, id, tie }]：sub 显在名后；find 只供检索（编号、原键）；segs 在卷里的路径（章没有）；go 交给 navigate；
// id 图上州县、省道的编号；tie 图上哪一块：州县与绑着它的那条区划，这一项相同
export function register(sc) {
  const rows = [];
  const put = (kind, segs, text, sub, find, more) => rows.push(Object.assign({ kind, text, sub, find, segs, go: placeOf(segs) }, more));
  for (const c of [GLANCE].concat(CHAPTERS, MISC)) {
    rows.push({ kind: '章', text: c.short, sub: c.title, segs: null, go: { chapter: c.id } });
    const { present } = chapterKeys(sc, c.id);
    for (const k of present) put('字段', [k], topTitle(k), c.short, k + ' ' + topNote(k));
  }
  const list = (segs, top, kind) => segs.reduce((o, k) => (o ? o[k] : null), sc).forEach((it, i) => {
    if (isPlain(it)) put(kind, segs.concat(i), entityTitle(top, it, i, sc), entitySub(top, it, sc), String(it.id || ''));
  });
  // 官署底下的各职，与它下辖的各署
  const offices = (tree, segs, above) => (Array.isArray(tree) ? tree : []).forEach((d, i) => {
    if (!isPlain(d)) return;
    const at = segs.concat(i), name = entityTitle('officeTree', d, i, sc);
    if (above) put('官署', at, name, above, String(d.id || ''));
    (Array.isArray(d.positions) ? d.positions : []).forEach((p, n) => { if (isPlain(p)) put('官职', at.concat('positions', n), entityTitle('positions', p, n, sc), [name, p.holder].filter((x) => typeof x === 'string' && x).join(' · '), String(p.id || '')); });
    offices(d.subs, at.concat('subs'), name);
  });
  for (const k of Object.keys(sc)) if (Array.isArray(sc[k]) && sc[k].some(isPlain)) list([k], k, entityNoun(k));
  offices(sc.officeTree, ['officeTree'], '');
  if (isPlain(sc.military) && Array.isArray(sc.military.initialTroops)) list(['military', 'initialTroops'], 'initialTroops', '兵马');
  if (isPlain(sc.variables)) for (const r of variableRows(sc)) { const segs = parse(r.path); put('变量', segs, entityTitle('variables', r.item, segs[2]), r.kindLabel, ''); }
  if (isPlain(sc.timeline)) for (const r of timelineRows(sc)) { const segs = parse(r.path); put('年表', segs, entityTitle('timeline', r.item, segs[2]), ({ past: '过去', future: '将来' })[segs[1]] || String(segs[1]), ''); }
  // 写着是哪一方、哪一道底下的：两处太平府，一处南直隶、一处广西
  const divisions = (nodes, lord, above) => nodes.forEach((n) => {
    if (!isPlain(n.node)) return;
    const name = String(n.node.name || n.node.id || '');
    put('区划', parse(n.path), name, [lord, above, levelName(n.node.level)].filter(Boolean).join(' · '), String(n.node.id || ''), n.node.mapRegionId ? { tie: String(n.node.mapRegionId) } : null);
    divisions(n.children, lord, name);
  });
  for (const t of adminTrees(sc)) divisions(t.nodes, t.factionName, '');
  mapRows(sc, put);
  return rows;
}

// 舆图上的州县与省道（两份地图各存一套的，认画在图上的那一份）：翻过去就停在图上那一处。改过名的，旧名也寻得到
function mapRows(sc, put) {
  const field = ['map', 'mapData'].find((k) => isPlain(sc[k]) && Array.isArray(sc[k].regions) && sc[k].regions.length);
  if (!field) return;
  const said = (v) => (typeof v === 'string' ? v : ''), circuits = Array.isArray(sc[field].circuitRegistry) ? sc[field].circuitRegistry : [];
  const lords = new Map((Array.isArray(sc.factions) ? sc.factions : []).filter(isPlain).map((f) => [f.id, said(f.name)]));
  const lord = (x) => lords.get(x.factionId) || lords.get(x.owner) || said(x.factionName) || said(x.ownerName) || said(x.faction);
  circuits.forEach((c, i) => { if (isPlain(c) && said(c.name)) put('舆图', [field, 'circuitRegistry', i], c.name, ['省道', lord(c)].filter(Boolean).join(' · '), said(c.key || c.id), { id: said(c.key || c.id) }); });
  sc[field].regions.forEach((r, i) => {
    if (!isPlain(r) || !said(r.name || r.title)) return;
    const old = (Array.isArray(r.aliases) ? r.aliases : []).filter((a) => a && a !== r.name).join(' '), id = String(r.id ?? r.mapRegionId ?? '');
    put('舆图', [field, 'regions', i], r.name || r.title, ['州县', said(r.circuitName), lord(r)].filter(Boolean).join(' · '), [id, old].join(' ').trim(), id ? { id, tie: id } : null);
  });
}

// 名字整合的最前，打头的次之，含着的再次，只在注里的最后；同分时人物、势力在先
const KIND_FIRST = { 人物: 0, 势力: 0.1, 章: 0.2, 字段: 0.3, 官职: 0.35, 区划: 0.4, 舆图: 0.45, 事件: 0.5 };
const biasOf = (row) => KIND_FIRST[row.kind] ?? 0.8;
export function score(row, q, bias = biasOf(row)) {
  const t = row.text.toLowerCase();
  if (t === q) return 0 + bias;
  if (t.startsWith(q)) return 1 + bias;
  if (t.includes(q)) return 2 + bias;
  if (row.sub && row.sub.toLowerCase().includes(q)) return 3 + bias;
  if (row.find && row.find.toLowerCase().includes(q)) return 4 + bias;
  return -1;
}

// 照写着的字寻：→ [{ kind, rows }]，一类一组，哪一类先列照它里头最合的那一条。空格隔开的几个字都得合着；其中有一个可以是类名（「朝鲜 兵马」）。
// page：眼下翻开的是哪一页（顶层键）；一样合的，这一页上的先列——在舆图上寻「武昌」，先到图上那一处
export function seek(rows, text, page = '') {
  const words = wordsOf(text), hits = [], groups = new Map();
  if (!words.length) return [];
  for (const row of rows) {
    const each = words.map((w) => (words.length > 1 && row.kind.includes(w) ? 0 : score(row, w, page && row.go && row.go.key === page ? 0 : biasOf(row))));
    if (each.every((s) => s >= 0)) hits.push([each.reduce((a, b) => a + b), row]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  for (const [, row] of hits) { if (!groups.has(row.kind)) groups.set(row.kind, []); groups.get(row.kind).push(row); }
  return [...groups].map(([kind, list]) => ({ kind, rows: list }));
}
export const wordsOf = (text) => String(text || '').trim().toLowerCase().split(/\s+/).filter(Boolean);

// 文中写到的：小传、描述、规则这些成句的话里含着它的 → 同上的一行行，sub 是那一截话，go.word 是到了那一格要点出来的字。
// 地图里的、图的编码不寻（没有成句的话，又极大），程序与修史的自记（_ 打头的键）不寻；一条里两格写着同一截话的只列头一格（简述、详述）
const PROSE = 12, AROUND = 14, HAN = /[\u4e00-\u9fff]/;
export function inText(sc, text, most = 200) {
  const words = wordsOf(text), rows = [], told = new Set();
  if (words.join('').length < 2) return rows;
  const walk = (v, segs) => {
    if (rows.length >= most) return;
    if (typeof v === 'string') {
      const low = v.length < PROSE || v.startsWith('data:') ? '' : v.toLowerCase(), i = low.indexOf(words[0]);
      if (i < 0 || !words.every((w) => low.includes(w)) || !HAN.test(v) || isPicture(v)) return;
      const from = Math.max(0, i - AROUND), sub = (from ? '…' : '') + v.slice(from, i + 40).replace(/\s+/g, ' '), mark = format(segs.slice(0, -1)) + '|' + sub;
      if (told.has(mark)) return;
      told.add(mark);
      rows.push({ kind: '文中', text: pathLabel(sc, segs), sub, segs, go: Object.assign(placeOf(segs), { word: words[0] }) });
    } else if (v && typeof v === 'object') for (const k of Object.keys(v)) if (k[0] !== '_') walk(v[k], segs.concat(Array.isArray(v) ? Number(k) : k));
  };
  for (const k of Object.keys(sc)) if (k !== 'map' && k !== 'mapData' && k[0] !== '_') walk(sc[k], [k]);
  return rows;
}

// 国师随口写的一处（「characters[3].aiPersona」「势力·东林党」「主角的开场白」）在卷里是哪儿 → 路径各段；认不出 → null。
// 写着路径的照路径（走不到底的退到走得到的那一层）；写着名字的照底册，名字长的优先，条目先于官职、先于字段。rows：先前取过的底册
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
    const weigh = (x) => (x.kind === '字段' ? 0 : x.kind === '官职' ? 50 : 100) + x.text.length - biasOf(x) / 2;
    if (!best || weigh(r) > weigh(best)) best = r;
  }
  return best ? best.segs : null;
}
