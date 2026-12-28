// 剧本工坊 · 取值怎么称、有哪几种可选：英文代号照位置给中文名（codes.js），编号给它在卷里的名（known.js），
// 特质、常见的取值照旧词典。落笔处、名录、折子、整条预览都从这里问，免得同一个值各处叫法不一。
import { TRAITS, VALUES } from './labels.js';
import { CHOICES, CODE_NAMES, ALSO, RANGE_AT } from './codes.js';
import { placesOf, own, pick } from './words.js';
import { nameOfId, taxNameAt, looksLikeId } from './known.js';
import { pigmentName } from './pigments.js';

const HAN = /[㐀-鿿]/;
export const isHan = (s) => HAN.test(String(s));

// 这一处有哪几种可选（[[值, 名], …]）。更细的位置只给了代号的名（CODE_NAMES）的，不算定数
export function choicesAt(segs) {
  for (const p of placesOf(segs)) {
    if (own(CODE_NAMES, p)) return null;
    if (own(CHOICES, p)) return CHOICES[p];
  }
  return null;
}

// 这一处的分数有没有上下限：[下限, 上限]，没有的返回 null
export const rangeAt = (segs) => pick(RANGE_AT, segs) || null;

const TRAIT_KEYS = new Set(['traits', 'traitIds', 'opposite']);
const TAX_LISTS = new Set(['fromTaxes', 'taxIds']);
const ID_KEYS = new Set(['territories', 'garrison', 'location', 'province', 'naturalAllies', 'members']);   // 这几处写的多是编号，不必看像不像
// 一个值叫什么：查不到、或本就写着中文的，返回 ''。色值称它近哪一样颜料
export function valueName(sc, segs, v) {
  if (typeof v !== 'string' || !v || (isHan(v) && !looksLikeId(v))) return '';
  if (v[0] === '#') return pigmentName(v);
  for (const p of placesOf(segs)) {
    const list = own(CHOICES, p), codes = own(CODE_NAMES, p), also = own(ALSO, p);
    const hit = list && list.find(([x]) => x === v);
    if (hit) return hit[1];
    if (codes && own(codes, v)) return codes[v];
    if (also && own(also, v)) return also[v];
  }
  const key = segs.filter((s) => typeof s === 'string').pop();
  if (TRAIT_KEYS.has(key) && own(TRAITS, v)) return TRAITS[v];
  if (TAX_LISTS.has(key)) { const t = taxNameAt(sc, segs, v); if (t) return t; }
  return nameOfId(sc, v, ID_KEYS.has(key)) || own(VALUES, v) || '';
}
