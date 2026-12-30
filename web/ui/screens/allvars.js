// 全部变量（暂停卷「诸般数目」）：剧本编辑器定义的诸般数目与运行时另起的，一卷列尽，可检。
// 顶栏已列的国势、钱粮、户口不在此重出。
import { h, replaceChildren } from '../core/dom.js';
import { num } from '../core/numerals.js';
import { seeker } from '../core/hanzi.js';
import { juan } from '../kit/index.js';

export function openAllVars({ game }) {
  const { scenario, runtime, measures = [], measureCap = 0, ledgers = [] } = game.select.allVariables();
  const body = h('div.av-body');
  const search = h('input.av-search', { type: 'search', placeholder: '检变量名或记量', oninput: () => render(search.value.trim()) });
  // 读数按记数设置写（默认汉字）：负数前加「−」（同人物页）；任意非整数保留小数精度（用 12 位有效数滤浮点尾噪，窄区间若仍撞等则原样输出）；算不出的写「无考」；不是数的照原样
  const formatNum = (n, exact = false) => {
    const a = Math.abs(n);
    const sign = n < 0 ? '−' : '';
    if (Number.isInteger(a)) return sign + num(a);
    if (exact) return sign + String(a);
    const cleaned = Number(a.toPrecision(12));
    return sign + String(cleaned === 0 && a > 0 ? a : cleaned);
  };
  const reading = (r) => {
    const s = String(r.value);
    const n = typeof r.value === 'number' ? r.value : /^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : null;
    if (n === null) return s + r.unit;
    if (!Number.isFinite(n)) return '无考';
    return formatNum(n) + r.unit;
  };
  const rangeText = (min, max) => {
    if (typeof min !== 'number' || !Number.isFinite(min) || typeof max !== 'number' || !Number.isFinite(max)) return '';
    let lo = formatNum(min);
    let hi = formatNum(max);
    if (min !== max && lo === hi) {
      lo = formatNum(min, true);
      hi = formatNum(max, true);
    }
    return `范围 ${lo}～${hi}`;
  };
  const group = (title, rows) => rows.length ? h('section.av-group', h('h4', title, h('small', `${num(rows.length)}项`)),
    h('div.av-grid', rows.map((r) => h('div.av-card', h('b', r.label), h('span', reading(r)), r.desc ? h('small', r.desc) : null)))) : null;
  const measureGroup = (rows) => {
    if (!rows.length) return null;
    const capNote = measureCap ? `${num(rows.length)}项 · 上限${num(measureCap)}项` : `${num(rows.length)}项`;
    return h('section.av-group.av-measures', h('h4', '推演自定义记量', h('small', capNote)),
      h('div.av-grid', rows.map((r) => {
        const range = rangeText(r.min, r.max);
        const turnNote = r.updatedTurn != null && r.updatedTurn > 0
          ? `第${num(r.updatedTurn)}回合${r.createdTurn != null && r.updatedTurn === r.createdTurn ? '登记' : '更新'}`
          : (r.createdTurn != null && r.createdTurn > 0 ? `第${num(r.createdTurn)}回合登记` : '');
        const meta = [range, turnNote].filter(Boolean).join(' · ');
        return h('div.av-card.av-measure', r.basisLabel ? { title: `公开凭据：${r.basisLabel}` } : {},
          h('div.av-mhead', h('b', r.label), r.owner ? h('em.av-owner', r.owner) : null),
          h('span', reading(r)),
          meta ? h('small.av-meta', meta) : null,
          r.desc ? h('small', r.desc) : null);
      })));
  };
  const ledgerGroup = (rows) => rows.length ? h('section.av-group.av-ledgers', h('h4', '推演自立的册子', h('small', `${num(rows.length)}本`)),
    rows.map((r) => h('div.av-card.av-measure', r.basis ? { title: `公开凭据：${r.basis}` } : {},
      h('div.av-mhead', h('b', r.label), r.owner ? h('em.av-owner', r.owner) : null),
      h('small.av-meta', [`${num(r.rows.length)}条`, r.updatedTurn > 0 ? `第${num(r.updatedTurn)}回合记到` : ''].filter(Boolean).join(' · ')),
      r.desc ? h('small', r.desc) : null,
      r.rows.length ? h('ul.av-rows', r.rows.map((t) => h('li', t))) : null))) : null;
  function render(q) {
    const seek = seeker(q), hit = (r) => seek(r.label, r.key, r.desc, r.owner, ...(r.rows || []));
    const a = scenario.filter(hit), m = measures.filter(hit), l = ledgers.filter(hit), b = runtime.filter(hit);
    replaceChildren(body, a.length || m.length || l.length || b.length ? [group('剧本所定', a), measureGroup(m), ledgerGroup(l), group('推演所生', b)] : [h('p.av-none', q ? '无此变量' : '此卷无另设之数')]);
  }
  render('');
  return juan({ title: '诸般数目', note: '顶栏已列者不重出', width: '56rem', height: 'min(42rem, 82vh)', content: h('div.av', search, body) });
}
