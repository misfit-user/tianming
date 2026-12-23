// 剧本工坊 · 颜料：代表色从这里挑。头十六样就是游戏舆图上用的那十六色（scene/map/politics.js），另二十四样是案头常备的矿物、植物与墨色。
// 这里只算不画：认名、比远近、拆成色相浓淡明暗、一方改了色哪几处跟着改。
import { REALM_INKS } from '../../scene/map/politics.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

export const INK_NAMES = '缃黄 朱膘 石青 石绿 藕荷 赭石 黛 秋香 胭脂 苍青 驼 檀 松花 靛紫 杏红 竹青'.split(' ');   // 次序照 REALM_INKS
export const INKS = REALM_INKS.map((hex, i) => [INK_NAMES[i], hex]);
export const MORE = [
  ['朱砂', '#b5382a'], ['丹', '#d9682f'], ['茜', '#a93a45'], ['绛', '#7e2430'], ['桃红', '#d98a94'], ['雄黄', '#d98a2b'], ['藤黄', '#e0ad2f'], ['栗', '#6e4230'],
  ['官绿', '#2f6b46'], ['铜绿', '#3f8f7f'], ['苔', '#5e6b35'], ['柳', '#8aa34a'], ['缥', '#93b9a8'], ['花青', '#24506b'], ['靛蓝', '#2a4a86'], ['天青', '#8db3c0'],
  ['紫草', '#5b3a70'], ['木槿', '#94507f'], ['丁香', '#b6a2cf'], ['月白', '#c3d3d6'], ['蛤粉', '#eadfca'], ['银灰', '#a7a59c'], ['铅灰', '#6d6f6c'], ['墨', '#2b2624']
];

// 认得的写法一律作 #rrggbb，认不得的返回 ''
export function hexOf(s) {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(s == null ? '' : s).trim());
  if (!m) return '';
  return '#' + (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]).toLowerCase();
}
export const isColor = (v) => typeof v === 'string' && v[0] === '#' && !!hexOf(v);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const put = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

// 色相 0–360、浓淡 0–100、明暗 0–100（HSL）
export function toneOf(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, Math.round(l * 100)];
  const s = d / (1 - Math.abs(2 * l - 1)), h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60) % 360, Math.round(s * 100), Math.round(l * 100)];
}
export function hexFrom([h, s, l]) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  return put([0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return 255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }));
}
export const isDark = (hex) => { const [r, g, b] = rgb(hex); return r * 0.299 + g * 0.587 + b * 0.114 < 150; };

// 两色看着差多少（CIELAB 里的距离）：不到三几乎同色，不到十摆在一处分不清
const LAB = new Map();
function lab(hex) {
  if (LAB.has(hex)) return LAB.get(hex);
  const [r, g, b] = rgb(hex).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  const out = [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  if (LAB.size > 4000) LAB.clear();
  LAB.set(hex, out);
  return out;
}
export const apart = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
export const SAME = 3;
const ALIKE = 10;

// 这一色叫什么：就是哪一样颜料的称它的名，别的称「近某某」。认名看色相，明暗只算一半——深一点的赭石还是赭石
const kin = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot((p[0] - q[0]) / 2, p[1] - q[1], p[2] - q[2]); };
export function pigmentName(v) {
  const hex = hexOf(v);
  if (!hex) return '';
  const all = INKS.concat(MORE), same = all.find(([, c]) => apart(hex, c) < SAME);
  return same ? same[0] : '近' + all.reduce((best, x) => (kin(hex, x[1]) < kin(hex, best[1]) ? x : best))[0];
}

// 一方的旗色：条目里写了的照它，没写的看舆图图例里那一份（有的卷只在图上配了色），都没有的返回 ''
export function flagColor(sc, f) {
  if (!isPlain(f)) return '';
  if (hexOf(f.color)) return hexOf(f.color);
  const legend = isPlain(sc && sc.map) ? sc.map.factions : isPlain(sc && sc.mapData) ? sc.mapData.factions : null;
  const v = isPlain(legend) ? legend[f.id] || legend[f.name] : null;
  return isPlain(v) ? hexOf(v.color) : '';
}

// 别的几方各用什么色：[[名, 色]…]
export const others = (sc, i) => (Array.isArray(sc.factions) ? sc.factions : []).map((f, n) => (n === i ? null : [String((f && f.name) || ''), flagColor(sc, f)])).filter((x) => x && x[1]);
// 与这一色看着相近的是哪几方，近的在前
export const alike = (hex, list, within = ALIKE) => list.map(([name, c]) => [name, apart(hex, c)]).filter(([, d]) => d < within).sort((a, b) => a[1] - b[1]).map(([name]) => name);

// 舆图上跟着旗色走的是哪几样
const TINTED = new Set(['color', 'factionColor', 'scenarioFactionColor', 'line']);
export const isTint = (segs) => (segs[0] === 'map' || segs[0] === 'mapData') && (segs[1] === 'factions' || segs[1] === 'regions') && segs.length === 4 && TINTED.has(segs[3]);

// 一方改了代表色，跟着改的几处：舆图自带一份势力的色（图例与每块地），游戏的舆图先读那一份，只改势力条目图上不会变。
// 还 [{ segs, value }…]，头一笔是势力自己的
export function tintOps(sc, i, hex) {
  const f = sc.factions[i], ids = new Set([f.id, f.name].filter((x) => x != null && x !== '').map(String));
  const mine = (...keys) => keys.some((k) => k != null && ids.has(String(k)));
  const ops = [{ segs: ['factions', i, 'color'], value: hex }];
  for (const top of ['map', 'mapData']) {
    const m = sc[top];
    if (!isPlain(m)) continue;
    for (const [k, v] of Object.entries(isPlain(m.factions) ? m.factions : {})) {
      if (!isPlain(v) || !mine(v.scenarioFactionId, k, v.id)) continue;
      for (const key of ['color', 'scenarioFactionColor']) if (key in v) ops.push({ segs: [top, 'factions', k, key], value: hex });
      // 边线：原本与底色一个色的仍一个色，另调浅了的照旧浅三成半
      if ('line' in v) ops.push({ segs: [top, 'factions', k, 'line'], value: hexOf(v.line) === hexOf(v.color) ? hex : put(rgb(hex).map((c) => c + (255 - c) * 0.35)) });
    }
    (Array.isArray(m.regions) ? m.regions : []).forEach((r, n) => {
      if (isPlain(r) && mine(r.owner, r.factionId)) for (const key of ['color', 'factionColor']) if (key in r) ops.push({ segs: [top, 'regions', n, key], value: hex });
    });
  }
  return ops;
}
