// 剧本工坊 · 卷里自有的名：凭编号认人、认地、认库、认税目。
// 剧本里别处多写编号（疆域 xr-khotan、驻地 xr-kucha、经手的库 region:jp-yamato、各税加派 salt_iron），照这里注上它叫什么。
// 各区段各排一份索引。稿子底下都定了版（settle.js）：哪个区段改过，它就不是原来那一份了，下回查时只重排它。

const arr = (v) => (Array.isArray(v) ? v : []);
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const nameOf = (o) => { for (const k of ['name', 'title', 'label', 'factionName']) if (typeof o[k] === 'string' && o[k].trim()) return o[k].trim(); return ''; };

// 像不像编号：英文起头、不含空格，中间有连字号、下划线、冒号或数字；前头带着类、后头写中文的（region:同州）也是
export const looksLikeId = (s) => typeof s === 'string' && s.length < 90 && ((/^[A-Za-z][\w:.-]*$/.test(s) && /[-_:\d]/.test(s)) || /^[a-z]+:[\w·\u3400-\u9fff-]+$/.test(s));

const TOP_LISTS = ['characters', 'factions', 'parties', 'classes', 'families', 'items', 'cities', 'events', 'rigidHistoryEvents', 'variables', 'goals', 'techTree', 'civicTree',
  'traitDefinitions', 'culturalWorks', 'memorials', 'openingLetters', 'openingRumors', 'openingAudiences', 'currentIssues', 'timeline', 'externalForces'];

// 一个区段里带编号的各条：put 收一条，flat 收一列，kinded 收一列、或分了几段的列（变量的基础与其他、事件的五类）
function gather(v, walk) {
  const map = new Map();
  const put = (o) => { if (isPlain(o) && typeof o.id === 'string' && o.id && !map.has(o.id)) map.set(o.id, o); };
  const flat = (list) => { for (const o of arr(list)) put(o); };
  if (v != null) walk(v, { put, flat, kinded: (x) => (isPlain(x) ? Object.values(x).forEach(flat) : flat(x)) });
  return map;
}
const divisions = (list, to) => { for (const d of arr(list)) if (isPlain(d)) { to.put(d); divisions(d.divisions, to); divisions(d.children, to); divisions(d.prefectures, to); } };
const offices = (list, to) => { for (const o of arr(list)) if (isPlain(o)) { to.put(o); to.flat(o.positions); offices(o.subs, to); } };
const cells = (m, to) => { to.flat(m.regions); to.flat(m.circuitRegistry); to.flat(m.localityLayer); };
// 同一个编号几处都有的，认排在前头的
const SOURCES = [
  ...TOP_LISTS.map((k) => [k, (v, to) => to.kinded(v)]),
  ['officeTree', offices],
  ['factions', (v, to) => { for (const f of arr(v)) if (isPlain(f)) offices(f.officeTree, to); }],
  ['adminHierarchy', (v, to) => { for (const t of Object.values(v)) if (isPlain(t)) divisions(t.divisions, to); }],
  ['map', cells], ['mapData', cells],
  ['military', (v, to) => Object.values(v).forEach(to.flat)],
  ['publicTreasuryConfig', (v, to) => to.flat(v.accounts)],
  ['characterEconomyConfig', (v, to) => to.flat(v.assets)],
  ['palaceSystem', (v, to) => to.flat(v.palaces)],
  ['buildingSystem', (v, to) => to.flat(v.buildingTypes)]
];

const memo = new WeakMap();   // 剧本 → 各区段的 { of（排的是哪一份）, map }
function find(sc, id) {
  if (!memo.has(sc)) memo.set(sc, []);
  const parts = memo.get(sc);
  for (let i = 0; i < SOURCES.length; i++) {
    const v = sc[SOURCES[i][0]];
    if (!parts[i] || parts[i].of !== v) parts[i] = { of: v, map: gather(v, SOURCES[i][1]) };
    const hit = parts[i].map.get(id);
    if (hit) return hit;
  }
  return null;
}

// 编号叫什么：查不着的返回 ''。库的编号带着类（region: 某处的库、institution: 某衙门的库），库名没有就称那一处。
// sure：已知是编号（按区划分列的键），不必看像不像
export function nameOfId(sc, id, sure = false) {
  if (!isPlain(sc) || typeof id !== 'string' || !(sure || looksLikeId(id))) return '';
  const bare = id.replace(/^[a-z]+:/, ''), hit = find(sc, id) || (bare !== id ? find(sc, bare) : null);
  return hit ? nameOf(hit) : '';
}

// 某处钱粮设置里的税目名。byTag：起运存留（perTax）那几处，运行时除了税目编号也认入账科目（splitCascadeAmount），一科好几样的称头一样「等几样」。运行时的税目表取 taxList（旧卷 taxes），另并上 customTaxes（tm-fiscal-engine.js taxPolicyCatalog）；
// 一方势力有自己的钱粮设置就先看它的。哪里都没写税目表的，运行时用内置税目，这里不认（返回 null）；写了而查不到返回 ''
export function taxNameAt(sc, segs, id, byTag = false) {
  const at = segs.indexOf('fiscalConfig');
  const near = at > 0 ? segs.slice(0, at + 1).reduce((o, s) => (o == null ? o : o[s]), sc) : null;
  let listed = false;
  const tagged = [];
  for (const fc of [near, sc && sc.fiscalConfig]) {
    if (!isPlain(fc)) continue;
    for (const list of [fc.taxList, fc.taxes, fc.customTaxes]) {
      if (!Array.isArray(list)) continue;
      listed = true;
      for (const t of list) {
        if (t && String(t.id) === String(id)) return String(t.name || t.id);
        if (t && byTag && t.sourceTag === id) tagged.push(String(t.name || t.id));
      }
    }
    if (tagged.length) return tagged[0] + (tagged.length > 1 ? '等 ' + tagged.length + ' 样' : '');
  }
  return listed ? '' : null;
}
