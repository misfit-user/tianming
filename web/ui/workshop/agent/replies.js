// 国师席 · 一轮话底下摆着的各样怎么画。每一样是一份数据（{ k 是哪一样, … }），记在那一轮的 res 里（turn.js）：
// 当场摆的、日后把这段话翻出来重画的，照的是同一份。跟着眼下走的（翻得到哪儿、撤不撤得回），画的时候才去认。
import { h } from '../../core/dom.js';
import { prose } from './steps.js';
import { clip, askCard, remonCard, planCard, reviewCard, checkCard, explainCard, leftCard, faultCard, webCard } from './results.js';
import { shelved } from './landed.js';
import { kTok } from './pulse.js';

// 国师写入前自核过的史实：拿不准的在前
function facts({ list }) {
  const sure = (f) => !f.verdict || f.verdict === '确信', shaky = list.filter((f) => !sure(f));
  return h('details.ag-facts' + (shaky.length ? '.warn' : ''), { open: shaky.length > 0 && shaky.length <= 3 },
    h('summary', '核过 ' + list.length + ' 条史实' + (shaky.length ? '，' + shaky.length + ' 条拿不准' : '，都有把握')),
    h('ul', shaky.concat(list.filter(sure)).map((f) => h('li' + (sure(f) ? '' : '.no'), f.claim, sure(f) ? null : h('em', f.verdict), f.note ? h('small', f.note) : null))));
}
const conv = (x, remember) => h('div.ag-conv', h('b', '国师建议记作约定，往后都照着做'), x.list.map((c, i) => {
  const kept = x.kept.includes(i);
  const b = h('button.ws-pb', { type: 'button', disabled: kept, onclick: () => { const ok = remember(c); if (ok) x.kept.push(i); b.textContent = ok ? '记住了' : '没记下'; b.disabled = true; } }, kept ? '记住了' : '记住');
  return h('div', h('span', clip(c, 160)), b);
}));

// o：席上给的几样动作 { send, fill, hand（写上笺，看过再呈）, seek(记着的一处, 名目)（见 reviewCard）, mend(毛病)（见 checkCard）, remember(约定) → 记下没有,
//      approve(这一轮, 留着的几步, 勾去的几步), drop(这一轮)（计划作罢）, leftWays(x, 这一轮)、faultWays(x, 这一轮) → 几枚钮（旧话里过了时的不给）,
//      offer(卡) → 卡：上头有钮，往后过了时要收的,
//      explainWays, unfold(格子, 记着的折子)（旧折子点开才画）, landed(x)（落了的短笺）, more：别处来的几样（画案） }
// → draw(x, 这一轮) → { el, … }
export function createReplies(o) {
  const kinds = {
    dim: (x) => h('p.ag-dim', x.text),
    sum: (x) => h('div.ag-sum', prose(x.text)),
    packed: (x) => h('div.ag-packed', h('p', '前头的来往压成了摘要：约 ' + kTok(x.from) + ' 减到 ' + kTok(x.to) + ' token。你说过的话逐字留着，草稿、折子都没动。'),
      h('details', h('summary', '看摘要'), h('div', prose(x.text.replace(/\n+(?=[①-⑨])/g, '\n\n'))))),
    facts,
    conv: (x) => conv(x, o.remember),
    ask: (x) => askCard(x, o),
    remon: (x) => remonCard(x, o),
    plan: (x, t) => planCard(x, { approve: (steps, skips) => o.approve(t, steps, skips), drop: () => o.drop(t) }),
    review: (x) => reviewCard(x, o),
    check: (x) => checkCard(x, o),
    explain: (x) => explainCard(x, o.explainWays),
    left: (x, t) => o.offer(leftCard(x, o.leftWays(x, t))),
    fault: (x, t) => o.offer(faultCard(x.f, x.kept, o.faultWays(x, t))),
    web: (x) => { const c = webCard(x, { done: () => {} }); c.settle('这一问作罢了'); return c; },   // 问到一半就停了的，那一问早不等着了
    folio: () => h('div', { hidden: true }),   // 等人取舍的折子：席上随后把它摆在这里
    shelved: (x) => shelved(x.text, x.row ? (box) => o.unfold(box, x.row) : null),
    landed: (x) => o.landed(x),
    ...o.more
  };
  return (x, t) => { const got = kinds[x.k] ? kinds[x.k](x, t) : h('div', { hidden: true }); return got.el ? got : { el: got }; };
}
