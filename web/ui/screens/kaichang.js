// 开场白：接在画后头的一段题跋。自右往左——头一句写大，正文一段一段往下说，段头点一点朱；再往左是所入之身的名字、小传，底下记着眼前等着的几件事，朱笔圈点过；末了是他的像，画在绢上，钤一方印。
// 展在哪儿由用的地方定（选卷那一卷，xuanjuan.js）；内核交来的 o = { opening, player: { name, clean, title, portrait, bio }, eyes: [{ ti }] }
import { h } from '../core/dom.js';
import { hant, hantName } from '../core/hant.js';
import { cnNum } from '../core/numerals.js';
import { loadFonts, sealCanvas } from '../kit/index.js';

const YIN = ['奉', '天', '承', '運'];
// 一整段的长文，照句子分开写；句子还太长，照分号再分
const LONG = 90;
function parts(text) {
  const own = text.split(/\n+/).map((t) => t.trim()).filter(Boolean);
  if (own.length !== 1 || text.length < LONG) return own;
  return own[0].match(/[^。！？]+(?:[。！？]+[”」』）]*|$)/g).flatMap((s) => (s.length > LONG ? s.match(/[^；]+(?:；|$)/g) : [s]));
}
// 竖写的字里没有横躺着的洋数字：三位以上多是年份，逐位写
const shu = (t) => t.replace(/\d+/g, (d) => (d.length > 2 ? [...d].map((c) => '〇一二三四五六七八九'[c]).join('') : cnNum(Number(d)))).replace(/\(/g, '（').replace(/\)/g, '）');
// 小传只留整句（内核截在第六十四字上，末了常是半句）
const whole = (t) => { const s = String(t || '').trim(), i = Math.max(...[...'。！？'].map((c) => s.lastIndexOf(c))); return i > 0 ? s.slice(0, i + 1) : s && s + '……'; };

// → { el, ready（字到齐了，印也刻好了） }。次第在 kaichang.css：插进去就接着展、点、钤，--i 是第几下
export function kaichang(o) {
  const text = String(o.opening || '').trim(), p = o.player || {}, name = p.clean || p.name || '', bio = whole(p.bio), eyes = (o.eyes || []).map((e) => e.ti.split('·')), seal = h('i.yin');
  const [, head, rest] = /^([^，。；：、“”「」（）\s]{4,12})[，。]([\s\S]+)$/.exec(text) || [0, '', text], wen = parts(rest), n = wen.length;
  const el = h('section.kc', { '--n': n + eyes.length },
    head ? h('h3', { '--z': head.length }, hant(head)) : null,
    h('div.kc-wen', wen.map((t, i) => h('p', { '--i': i }, shu(t)))),
    name ? h('div.kc-ren', h('div', h('h3', { '--z': name.length }, p.title ? h('small', p.title) : null, hantName(name)), bio ? h('p', shu(bio)) : null),
      eyes.length ? h('ol', h('small', '眼前之事'), eyes.map(([big, ...small], i) => h('li', { '--i': n + i }, h('b', hant(big)), small.length ? h('span', small.join('·')) : null))) : null) : null,
    h('div.kc-xiang' + (p.portrait ? '' : '.wu'), p.portrait ? h('img', { src: p.portrait, alt: '', draggable: 'false' }) : null, seal));
  const ready = loadFonts({ 'TM-Syuku': hant(head) + hantName(name) + eyes.map((x) => hant(x[0])).join(''), 'TM-WenKai': el.textContent, 'TM-Seal': YIN.join('') })
    .catch(() => { /* 字没到齐：先用垫底的字写着 */ }).then(() => { seal.append(sealCanvas({ chars: YIN, style: 'bai', w: 132, seed: 8 })); })
    .catch((err) => { console.warn('[newui] 印没刻成', err); });
  return { el, ready };
}
