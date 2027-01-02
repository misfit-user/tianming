// 卷中舆图：给一卷剧本画一幅开场时的天下——列国设色、国名写在地上，就是局里那张舆图，设色用案上旧绢那一套。
// 借活舆图铺上这一卷的列国、渲一张静图；此后哪一国在画上占着哪一块（edge），照着渲图的那一镜自己算，不再劳动活舆图。
// 一卷 = { own 本方名, heart 本方府州的重心 [x, y]|null, realms: [{ name, color, rings: [[[x, y]…]…] }] }，坐标是山河境的世界坐标
import { LOOK_QINGLV_AGED } from './map/looks.js';

const FOV = 18, POLAR = 0.42, TAN = Math.tan(FOV * Math.PI / 360);
const LEAST = 380, MOST = 1040;                       // 画面上下至少、至多收进多大一片（世界像素；二十为一度）

const boxOf = (rings) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const ring of rings) for (const [x, y] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
};
const areaOf = (ring) => { let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; return Math.abs(a / 2); };

// 取景：画心对着本方府州最密的那一带（疆域的正中常偏到人烟稀的一头去），略往上抬，北边多露一截——图是斜着看的，远处缩得短。
// 阔窄照本方放宽到四邻都看得见；本方小的，也至少画出这么大一片。
// clear：中间从几成到几成是画，两头的几成留给字，那里画都化进绢里
export function framing({ realms, own, heart }, aspect, clear = [0, 1]) {
  const mine = realms.find((r) => r.name === own), box = boxOf(mine ? mine.rings : realms.flatMap((r) => r.rings));
  const tall = Math.min(MOST, Math.max(LEAST, (box.y1 - box.y0) * 1.75, (box.x1 - box.x0) * 1.25 / aspect / (clear[1] - clear[0])));
  const [x, y] = heart || [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
  return { target: [x + (1 - clear[0] - clear[1]) / 2 * tall * aspect, y - tall * 0.07], dist: tall / 2 / TAN };
}

// 铺给活舆图的列国：一方一块，不分省道、府州
function worldOf({ realms, own }) {
  const factions = {}, regions = [];
  for (const r of realms) {
    const rings = [...r.rings].sort((a, b) => areaOf(b) - areaOf(a));
    factions[r.name] = { name: r.name, color: r.color || '#999999', short: '' };
    regions.push({ id: r.name, name: r.name, circuit: '', faction: r.name, terrain: '', neighbors: [], parent: '', poly: rings[0], rings, center: rings[0][0] });
  }
  return { regions: { regions, factions, primary: own } };
}

// 画一幅：宽 w、高 h（屏上像素），dpr 倍细。→ { canvas, edge(realm) 那一国在画上的外廓（svg 路径）, shot 渲它的那一镜（入图时从这一镜接着俯下去，见 rutu.js） }
export async function juantu(map, vol, { w, h, dpr = 1, clear }) {
  const { target, dist } = framing(vol, w / h, clear);
  await map.setWorld(worldOf(vol));
  const canvas = await map.renderView({ width: Math.round(w * dpr), height: Math.round(h * dpr), target, dist, polar: POLAR, fov: FOV, look: LOOK_QINGLV_AGED });
  const sin = Math.sin(POLAR), cos = Math.cos(POLAR), k = h / 2 / TAN;
  const spot = ([x, y]) => {
    const dz = y - target[1], deep = dist - dz * sin;
    return `${(w / 2 + (x - target[0]) / deep * k).toFixed(1)} ${(h / 2 + dz * cos / deep * k).toFixed(1)}`;
  };
  return { canvas, edge: (realm) => realm.rings.map((ring) => 'M' + ring.map(spot).join('L') + 'Z').join(''), shot: { target, dist, polar: POLAR, az: 0, fov: FOV } };
}
