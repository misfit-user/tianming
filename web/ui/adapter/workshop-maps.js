// 剧本工坊 · 图库：国师借看别卷的舆图——官方的几卷，玩家架上自己的几卷。只看，不改。
// 交出去的只有舆图、势力、区划三样。官方那几卷交的是运行中的模板原件：经手的只许读，要用的另抄。
import { officialList, officialMaster, listProjects, loadProject, bookOf, DRAFT } from './workshop.js';

// 架上的一卷：存着的那份，没存过的是暂存；眼下开着的这一卷不算
async function shelf(except) {
  const all = await listProjects(), saved = new Set(all.map((p) => p.id));
  return all.filter((p) => bookOf(p.id) !== except && !(String(p.id).startsWith(DRAFT) && saved.has(bookOf(p.id))) && !(p.counts && p.counts.places === 0));
}
async function rows(except) {
  const [ours, mine] = await Promise.all([officialList().catch(() => []), shelf(except).catch(() => [])]);
  return [
    ...ours.map((e) => ({ name: e.name, key: 'o' + e.id, own: false, places: e.counts.regions || 0, year: yearOf(e.id), read: () => officialMaster(e.id) })),
    ...mine.map((p) => ({ name: p.name || '未命名剧本', key: p.id + p.updatedAt, own: true, places: p.counts ? p.counts.places : 0, year: null, read: async () => (await loadProject(p.id)).scenario }))
  ];
}
// 官方卷的编号里带着开局那年；没带的当不知道
const yearOf = (id) => { const m = /-(\d{3,4})(?!\d)/.exec(id); return m ? Number(m[1]) : null; };
// 卷名写全了的先认，写了几个字的要只有一卷对得上；同名的几卷，认最近动过的那一卷（官方的排在前头）
export function pickMap(list, q) {
  const said = String(q || '').replace(/[《》\s]/g, ''), plain = (r) => r.name.replace(/\s/g, '');
  const same = list.find((r) => plain(r) === said);
  if (same) return same;
  const near = said ? list.filter((r) => plain(r).includes(said)) : [];
  if (new Set(near.map(plain)).size === 1) return near[0];
  const names = (near.length ? near : list).map((r) => '《' + r.name + '》').join('、');
  throw new Error(near.length ? '「' + q + '」对得上好几卷：' + names + '。请写全卷名' : '没有找到「' + q + '」这一卷' + (names ? '；能看的有 ' + names : ''));
}

// 铺图不说拿哪一幅当底的，用官方这一卷的：东到日本、西到葱岭都有地，州界匀净，自带投影
const GROUND = '晚唐';

// 交给国师的图库；except()：眼下开着的是哪一卷。架上的一卷要整卷读出来才拿得到图，手里留着最近看的那一幅，接着看不必再读
export function mapLibrary(except) {
  let held = null;
  async function take(row) {
    if (!held || held.key !== row.key) {
      const sc = await row.read();
      if (!['map', 'mapData'].some((k) => sc[k] && Array.isArray(sc[k].regions) && sc[k].regions.length)) throw new Error('《' + row.name + '》还没有舆图');
      const only = {};
      for (const k of ['map', 'mapData', 'factions', 'playerInfo', 'adminHierarchy']) if (sc[k] !== undefined) only[k] = sc[k];
      held = { key: row.key, name: row.name, scenario: only };
    }
    return held;
  }
  return {
    list: async () => [...new Set((await rows(except())).map((r) => r.name))],
    async open(q) {
      const all = await rows(except());
      return take(q ? pickMap(all, q) : all.find((r) => r.name.includes(GROUND)) || pickMap(all, ''));
    },
    // 给人挑的一列：[{ key, name, own, places, year }]；凭 key 展开
    shelf: async () => (await rows(except())).map(({ key, name, own, places, year }) => ({ key, name, own, places, year })),
    async take(key) {
      const row = (await rows(except())).find((r) => r.key === key);
      if (!row) throw new Error('这一卷已不在架上');
      return take(row);
    }
  };
}
// 这一年开局的卷，拿哪一卷当底最近；不知道哪一年的，用寻常那一幅
export function nearest(list, year) {
  const dated = list.filter((r) => r.year != null);
  if (Number.isFinite(year) && dated.length) return dated.reduce((a, b) => (Math.abs(b.year - year) < Math.abs(a.year - year) ? b : a));
  return list.find((r) => !r.own && r.name.includes(GROUND)) || list[0] || null;
}
