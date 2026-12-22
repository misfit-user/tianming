// 剧本工坊 · 卷里自有的名：凭编号认人、认地、认库、认税目。
// 剧本里别处多写编号（疆域 xr-khotan、驻地 xr-kucha、经手的库 region:jp-yamato、各税加派 salt_iron），照这里注上它叫什么。
// 工作本是就地改的（doc.js），所以索引只记「编号 → 那一条」，名字用时才读；列的条数变了、或查不着时重排（至多隔一会儿一次）。

const arr = (v) => (Array.isArray(v) ? v : []);
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const nameOf = (o) => { for (const k of ['name', 'title', 'label', 'factionName']) if (typeof o[k] === 'string' && o[k].trim()) return o[k].trim(); return ''; };

// 像不像编号：英文起头、不含空格，中间有连字号、下划线、冒号或数字
export const looksLikeId = (s) => typeof s === 'string' && s.length < 90 && /^[A-Za-z][\w:.-]*$/.test(s) && /[-_:\d]/.test(s);

const TOP_LISTS = ['characters', 'factions', 'parties', 'classes', 'families', 'items', 'cities', 'events', 'rigidHistoryEvents', 'variables', 'goals', 'techTree', 'civicTree',
  'traitDefinitions', 'culturalWorks', 'memorials', 'openingLetters', 'openingRumors', 'openingAudiences', 'currentIssues', 'timeline', 'externalForces'];

function build(sc) {
  const map = new Map();
  const put = (o) => { if (isPlain(o) && typeof o.id === 'string' && o.id && !map.has(o.id)) map.set(o.id, o); };
  const flat = (v) => { for (const o of arr(v)) put(o); };
  // 列，或分了几段的列（变量的基础与其他、事件的五类）
  const kinded = (v) => { if (isPlain(v)) Object.values(v).forEach(flat); else flat(v); };
  const divisions = (list) => { for (const d of arr(list)) if (isPlain(d)) { put(d); divisions(d.divisions); divisions(d.children); divisions(d.prefectures); } };
  const offices = (list) => { for (const o of arr(list)) if (isPlain(o)) { put(o); flat(o.positions); offices(o.subs); } };
  for (const k of TOP_LISTS) kinded(sc[k]);
  offices(sc.officeTree);
  for (const f of arr(sc.factions)) if (isPlain(f)) offices(f.officeTree);
  if (isPlain(sc.adminHierarchy)) for (const t of Object.values(sc.adminHierarchy)) if (isPlain(t)) divisions(t.divisions);
  for (const m of [sc.map, sc.mapData]) if (isPlain(m)) { flat(m.regions); flat(m.circuitRegistry); flat(m.localityLayer); }
  if (isPlain(sc.military)) Object.values(sc.military).forEach(flat);
  if (isPlain(sc.publicTreasuryConfig)) flat(sc.publicTreasuryConfig.accounts);
  if (isPlain(sc.characterEconomyConfig)) flat(sc.characterEconomyConfig.assets);
  if (isPlain(sc.palaceSystem)) flat(sc.palaceSystem.palaces);
  if (isPlain(sc.buildingSystem)) flat(sc.buildingSystem.buildingTypes);
  return map;
}

const count = (v) => (Array.isArray(v) ? v.length : isPlain(v) ? Object.keys(v).length : 0);
const sizeOf = (sc) => TOP_LISTS.concat('officeTree', 'adminHierarchy').map((k) => count(sc[k])).join() + ',' + count(sc.map && sc.map.regions);
const memo = new WeakMap();
const AGAIN = 1500;   // 查不着时，隔这么久才再排一回
function indexOf(sc, missed) {
  let m = memo.get(sc);
  const now = Date.now();
  if (!m || (missed ? now - m.at > AGAIN : m.size !== sizeOf(sc))) { m = { map: build(sc), size: sizeOf(sc), at: now }; memo.set(sc, m); }
  return m.map;
}

// 编号叫什么：查不着的返回 ''。库的编号带着类（region: 某处的库、institution: 某衙门的库），库名没有就称那一处。
// sure：已知是编号（按区划分列的键），不必看像不像
export function nameOfId(sc, id, sure = false) {
  if (!isPlain(sc) || typeof id !== 'string' || !(sure || looksLikeId(id))) return '';
  const bare = id.replace(/^[a-z]+:/, '');
  for (const missed of [false, true]) {
    const map = indexOf(sc, missed);
    const hit = map.get(id) || (bare !== id ? map.get(bare) : null);
    if (hit) return nameOf(hit);
  }
  return '';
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
