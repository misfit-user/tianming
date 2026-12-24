// 全部变量（暂停卷「诸般数目」）：剧本编辑器定义的诸般数目与运行时另起的，一卷列尽，可检。
// 顶栏已列的国势、钱粮、户口不在此重出。
import { h, replaceChildren } from '../core/dom.js';
import { num } from '../core/numerals.js';
import { juan } from '../kit/index.js';

export function openAllVars({ game }) {
  const { scenario, runtime, measures = [], measureCap = 0 } = game.select.allVariables();
  const body = h('div.av-body');
  const search = h('input.av-search', { type: 'search', placeholder: '检变量名或记量', oninput: () => render(search.value.trim()) });
  // 读数按记数设置写（默认汉字）：负数前加「−」（同人物页）；任意非整数小数均保留小数部分，免得 1.1～1.49 或 0.5 四舍五入失真；算不出的写「无考」；不是数的照原样
  const formatNum = (n) => {
    const a = Math.abs(n);
    const sign = n < 0 ? '−' : '';
    if (Number.isInteger(a)) return sign + num(a);
    const fixed = Number(a.toFixed(3));
    return sign + String(fixed === 0 && a > 0 ? a : fixed);
  };
  const reading = (r) => {
    const s = String(r.value);
    const n = typeof r.value === 'number' ? r.value : /^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : null;
    if (n === null) return s + r.unit;
    if (!Number.isFinite(n)) return '无考';
    return formatNum(n) + r.unit;
  };
  const boundText = (n) => {
    if (typeof n !== 'number' || !Number.isFinite(n)) return '';
    return formatNum(n);
  };
  const group = (title, rows) => rows.length ? h('section.av-group', h('h4', title, h('small', `${num(rows.length)}项`)),
    h('div.av-grid', rows.map((r) => h('div.av-card', h('b', r.label), h('span', reading(r)), r.desc ? h('small', r.desc) : null)))) : null;
  const measureGroup = (rows) => {
    if (!rows.length) return null;
    const capNote = measureCap ? `${num(rows.length)}项 · 上限${num(measureCap)}项` : `${num(rows.length)}项`;
    return h('section.av-group.av-measures', h('h4', '推演自定义记量', h('small', capNote)),
      h('div.av-grid', rows.map((r) => {
        const range = r.min != null && r.max != null ? `范围 ${boundText(r.min)}～${boundText(r.max)}` : '';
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
  function render(q) {
    const hit = (r) => !q || r.label.includes(q) || r.key.includes(q) || (r.desc && r.desc.includes(q)) || (r.owner && r.owner.includes(q));
    const a = scenario.filter(hit), m = measures.filter(hit), b = runtime.filter(hit);
    replaceChildren(body, a.length || m.length || b.length ? [group('剧本所定', a), measureGroup(m), group('推演所生', b)] : [h('p.av-none', q ? '无此变量' : '此卷无另设之数')]);
  }
  render('');
  return juan({ title: '诸般数目', note: '顶栏已列者不重出', width: '56rem', height: 'min(42rem, 82vh)', content: h('div.av', search, body) });
}
