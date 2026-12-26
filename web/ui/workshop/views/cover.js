// 剧本工坊 · 书的两面。书封：线装书的一面——布面、订线、一贴题签，开卷页的各卷用它；内封：翻开头一叶黄纸，总览、立意起稿用它。
import { h } from '../../core/dom.js';
import { startDate } from '../model/glance.js';
import { upright } from './upright.js';

// 卷名「甲——乙」：甲是题，乙是副题；「（官方）」一类尾注不上封面
export function splitName(name) {
  const [a, ...b] = String(name || '').replace(/（官方）/g, '').split(/——|—/);
  return [a.trim(), b.join('—').trim()];
}

// 题签竖着写：题（「甲·乙」的甲）写大字，乙写小些接在底下；小的一面只写甲，四个字
function slipText(name) {
  const [main, ...rest] = splitName(name)[0].split('·').map((x) => x.replace(/\s+/g, '')).filter(Boolean);
  return [main || '', rest.join('·')];
}

// 布色随题走（副题、尾注不算）：开卷页的书、工作台左边那一摞，同一卷到哪儿都是同一色
const TONES = 5;
export function toneOf(name) {
  let n = 0;
  for (const c of splitName(name)[0]) n = (n * 183 + c.codePointAt(0)) >>> 0;
  return n % TONES;
}

export function cover(name, { tone = toneOf(name), small = false } = {}) {
  const [main, tail] = slipText(name), big = [...(main || '新稿')], n = big.length + (small ? 0 : [...tail].length * .55 + (tail ? .3 : 0));   // 题有几个字长：字号照它放缩
  return h('span.ws-cover' + (small ? '.small' : ''), { 'aria-hidden': 'true', dataset: { tone: String(tone) } },
    h('b', { '--n': String(small ? Math.min(n, 4) : n) }, small ? big.slice(0, 4).join('') : big.join(''), tail && !small ? h('small', tail) : null));
}

// 内封上的几行：横额开局年月，当中题名，右年号，左副题 → [字号照题长放缩的两个量, 几行字]
export function coverFace(sc) {
  const flat = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  const [title, sub] = splitName(sc.name);
  const [main, ...rest] = title.split('·').map((x) => x.trim()).filter(Boolean), tail = rest.join('·');
  const d = startDate(sc), era = flat(sc.era), dynasty = flat(sc.dynasty);
  const long = [...(main || '未命名')].length + [...tail].length * .45 + (tail ? .4 : 0);   // 题有几个字长：字号照它放缩，太长的分两行
  return [{ '--n': String(long > 10 ? long / 2 : long), '--m': String([...sub].length || 1) }, [
    h('span.top' + (d.ok ? '' : '.none'), d.ok ? d.text + '开局' : '还没定开局的年月'),
    h('span.sub', h('span', upright(sub))),
    h('span.name' + (main ? '' : '.none'), h('b', upright(main || '未命名')), tail ? h('small', upright(tail)) : null),
    h('span.era', h('span', upright(era.includes(dynasty) ? era : [dynasty, era].filter(Boolean).join('·'))), Number.isFinite(d.perTurn) ? h('small', upright('每回合 ' + d.perTurn + ' 日')) : null)]];
}
