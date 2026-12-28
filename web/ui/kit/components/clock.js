// 日内只更新时辰。普通钟面、紧凑钟面与舆图历牌共用同一时刻。
import { h } from '../../core/dom.js';
import { hant } from '../../core/hant.js';
import { ganzhi, monthName, season, dayName, yearNum } from '../../core/numerals.js';
import { tiao } from './tiao.js';

const SPEEDS = [
  [0, '停', '暂停', '时间停住（空格）'],
  [1, '一', '一速', '细察 · 二十四秒一日（数字键 1）'],
  [2, '二', '二速', '从容 · 十二秒一日（数字键 2）'],
  [3, '三', '三速', '常速 · 六秒一日（数字键 3）'],
  [4, '四', '四速', '疾行 · 三秒一日（数字键 4）'],
  [5, '五', '五速', '飞逝 · 一秒一日（数字键 5）']
];

export function clock({ onSettle, onSpeed } = {}) {
  const era = h('b.q-gold');
  const sub = h('span');
  const hour = h('span.q-shichen');
  const speed = h('div.speed', { role: 'radiogroup', 'aria-label': '时速' },
    SPEEDS.map(([v, ch, name, tip]) => tiao(h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', 'aria-label': name, dataset: { v }, onclick: () => onSpeed?.(v) }, ch), { title: name, text: tip })));
  const go = h('button.tuiyan', { type: 'button', onclick: () => onSettle?.() }, '推演');
  const el = h('div.q-clock', h('div.date', era, sub, hour), speed, go);
  el.updateHour = (text) => {
    hour.textContent = text || '';
    hour.hidden = !text;
  };
  el.update = ({ era: e, year, month, day, shichenName, waiting = false, speed: sp = 0, speedEnabled = false, settling = false, monthlySettling = false, label = '推演' } = {}) => {
    era.textContent = e || '';
    el.updateHour(shichenName);
    const parts = [];
    if (year) parts.push(ganzhi(year));
    if (month) parts.push(season(month), monthName(month) + (day ? dayName(day) : ''));
    sub.textContent = parts.join(' · ');
    const busy = !!(settling || monthlySettling);
    for (const b of speed.children) {
      const v = +b.dataset.v;
      b.disabled = !speedEnabled || busy;
      b.classList.toggle('on', speedEnabled && v === sp);
      b.classList.toggle('lit', speedEnabled && v > 0 && v <= sp);       // 更筹：抽出几支就是几速
      b.setAttribute('aria-checked', speedEnabled && v === sp ? 'true' : 'false');
    }
    speed.dataset.tiaoTitle = speedEnabled ? '' : '时速';
    speed.dataset.tiao = speedEnabled ? '' : '眼下按回合推演，不分时速；点「推演」即过一回合';
    go.disabled = busy || waiting;
    go.textContent = waiting && !busy ? '思量中' : monthlySettling ? '月结中' : settling ? '推演中' : label;
    go.style.setProperty('--n', String([...go.textContent].length || 1));   // 字数：舆图为家时它是右下的大朱印，竖排两三个字，样式里按字数缩字
  };
  return el;
}

// 历牌：一面立牌，深漆画框（与左下立像同一副），里一张刻本纸，竖排字，自右而左——年号纪年、月日（大字）、岁次、月令（朱框）与物候。
// 字一律转刻本繁体；缺哪项就不排哪项（无年号的剧本，年号一栏写公元）。
export function lipai() {
  const era = h('span.li-era');
  const md = h('span.li-md');
  const gz = h('span.li-gz');
  const term = h('span.li-term');
  const ph = h('span.li-ph');
  const lc = h('span.li-lc', term, ph);
  const left = h('div.li-left', gz, lc);
  const el = h('div.q-lipai', { role: 'group', 'aria-label': '时历' }, h('div.li-page', era, md, left));
  // 竖排的字多了就缩字（--n 是字数，样式里按它缩）：「十一月廿三」「大中祥符二十五年」都排得下
  const put = (node, text) => {
    if (node.textContent !== text) { node.textContent = text; node.style.setProperty('--n', String([...text].length || 1)); }   // 没变就不动（refresh 常来）
    node.hidden = !text;
  };
  let yearLabel = '';
  el.updateHour = (text) => put(gz, yearLabel + (text ? hant((yearLabel ? '·' : '') + text) : ''));
  el.update = ({ era: e, year, month, day, shichenName, term: t, phenology: p } = {}) => {
    const was = md.textContent;
    put(era, hant(e || (year ? `公元${year < 0 ? '前' : ''}${yearNum(year)}年` : '')));
    put(md, month ? hant(monthName(month) + (day ? dayName(day) : '')) : '');
    // 过了一回合，新日期的字淡入（首回不动；典章「减少动效」时样式里关掉）
    if (was && md.textContent && was !== md.textContent) { el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip'); }
    yearLabel = year ? hant(ganzhi(year) + '岁') : '';
    el.updateHour(shichenName);
    put(term, hant(t || ''));
    put(ph, hant(p || ''));
    lc.hidden = !t && !p;
    left.hidden = !year && !t && !p;
  };
  return el;
}
