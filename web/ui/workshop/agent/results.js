// 国师席 · 一轮的结果怎么摆：请教、进谏、计划、审阅、体检、答话、讲解、没做完、没跑成、想上网查。
// 这里只管画与收答；答了之后怎么办（呈给国师、写上笺、翻到主案）由席上（dock.js）给的几样动作去做。
// 要等人定夺的几张交回 { el, settle(话) }：定了，或人另说了别的，钮换成一句话，不可再点。
import { h, replaceChildren as put } from '../../core/dom.js';
import { icon } from './icons.js';
import { yin } from './seals.js';
import { prose } from './steps.js';
import { chapterById } from '../model/catalog.js';

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };
export const btn = (label, run, cls = '', title = null) => h('button.ws-pb' + cls, { type: 'button', title, onclick: run }, label);
export const card = (cls, title, note, ...body) => h('section.ag-card' + cls, h('h4', title, note ? h('small', note) : null), body);
export const footOf = (...kids) => h('div.ag-acts', kids);
// boxes：卡上的格子、勾，定了就不再收。seal：准了的，盖一方印
function settler(el, foot, boxes = []) {
  let done = false;
  return (note, seal) => {
    if (done) return;
    done = true;
    for (const x of boxes) x.disabled = true;
    el.classList.add('settled');
    put(foot, h('small.ag-dim', note));
    if (seal) el.append(yin(seal, { cls: '.stamp' }));
  };
}

// ---------- 请教 ----------
// 一问一格：答哪几问都行，空着的由国师定。send(交给国师的话, 笺上显的话)
export function askCard(c, { send }) {
  const qs = ((c && c.questions) || []).map((q) => (typeof q === 'string' ? q : (q && (q.question || q.text)) || '')).filter(Boolean);
  const fields = qs.map((q, i) => h('textarea.ws-in', { rows: 1, spellcheck: 'false', 'aria-label': q, placeholder: '空着就由国师定',
    onkeydown: (e) => { if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return; e.preventDefault(); if (fields[i + 1]) fields[i + 1].focus(); else answer(); } }));
  const answer = () => {
    const said = fields.map((f) => f.value.trim());
    if (!said.some(Boolean)) { const f = fields[0]; if (f) f.focus(); return; }
    send('你问的几点，答如下：\n' + qs.map((q, i) => (i + 1) + '. ' + q + '\n   ' + (said[i] ? '答：' + said[i] : '（你来定）')).join('\n'), qs.map((q, i) => (said[i] ? clip(q, 24) + ' → ' + said[i] : '')).filter(Boolean).join('\n'));
  };
  const foot = footOf(fields.length ? btn('答好了', answer, '.solid', '照答的接着做') : null,
    btn('你来定', () => send('按你的判断选最合理的做法，直接改。', '你来定'), '', '不逐条答：国师挑最合理的做法直接改'),
    btn('先列几种做法', () => send('先别改，把几种做法各自的利弊列给我。', '先列几种做法'), '.bare'));
  const el = card('.ask', '要改得准，先弄清几点', '', h('ol', qs.map((q, i) => h('li', h('p', q), fields[i]))), foot);
  return { el, settle: settler(el, foot, fields) };
}

// ---------- 进谏 ----------
export function remonCard(r, { send, fill }) {
  r = r || {};
  const kind = { 史实: '史实存疑', 平衡: '数值失衡', 机制: '不合朝代' }[r.severity] || r.severity || '';
  const foot = footOf(r.suggestion ? btn('照建议改', () => send('采纳你的建议，照建议改。', '照你的建议改'), '.solid') : null, btn('仍照我说的', () => fill('仍照我原来说的做，因为：'), '', '写下缘由再呈：国师照你说的做'));
  const el = card('.remon', '国师有话要说', kind, h('div.ag-sum', prose(r.concern || '这样改恐怕不妥。')), r.suggestion ? h('div.ag-sug', h('b', '建议'), h('span', r.suggestion)) : null, foot);
  return { el, settle: settler(el, foot) };
}

// ---------- 计划 ----------
// 一步一勾：勾去的不做。approve(留着的几步, 勾去的几步)，每步 { n, text }
export function planCard(plan, { approve, drop }) {
  const steps = ((plan && plan.steps) || []).map((s) => (typeof s === 'string' ? s : (s && (s.text || s.step)) || JSON.stringify(s)));
  const ticks = steps.map(() => h('input.ws-ck', { type: 'checkbox', checked: true, onchange: () => sync() }));
  const picked = (on) => steps.map((text, i) => ({ n: i + 1, text })).filter((_x, i) => ticks[i].checked === on);
  const go = btn('', () => approve(picked(true), picked(false)), '.solid');
  const sync = () => { const n = ticks.filter((t) => t.checked).length; go.textContent = '照此动手' + (n < steps.length ? ' · ' + n + ' 步' : ''); go.disabled = !n && steps.length > 0; };
  const foot = footOf(go, btn('不要了', drop, '', '这份计划作罢，稿子没动'));
  const el = card('.plan', '改动计划', steps.length + ' 步', plan && plan.summary ? h('div.ag-sum', prose(plan.summary)) : null,
    h('ol', steps.map((s, i) => h('li', h('label', ticks[i], h('span', s))))), h('p.ag-dim', '不要的步子勾去；想改就在下面直接说。'), foot);
  sync();
  return { el, settle: settler(el, foot, ticks) };
}

// ---------- 审阅 ----------
const RANK = { 高: 0, 中: 1, 低: 2 };
// find(国师写的定位) → { label, go } | null；send(交给国师的话, 笺上显的话, { goals }（勾上的几条，一条一件差事）)
export function reviewCard(rv, { find, send }) {
  const rows = ((rv && rv.findings) || []).filter((f) => f && (f.issue || f.suggestion)).sort((a, b) => (RANK[a.severity] ?? 3) - (RANK[b.severity] ?? 3));
  const ticks = rows.map((f) => h('input.ws-ck', { type: 'checkbox', checked: f.severity !== '低', onchange: () => sync() }));
  const go = btn('', () => {
    const list = rows.filter((_f, i) => ticks[i].checked);
    send('照审阅里的这几条改：\n' + list.map((f, i) => (i + 1) + '. ' + (f.location ? f.location + '：' : '') + [f.issue, f.suggestion].filter(Boolean).join('　改法：')).join('\n'), '照审阅的 ' + list.length + ' 条改：\n' + list.slice(0, 4).map((f) => '· ' + clip(f.suggestion || f.issue, 36)).join('\n') + (list.length > 4 ? '\n……' : ''), { goals: list.map((f) => f.suggestion || f.issue) });
  }, '.solid');
  const sync = () => { const n = ticks.filter((t) => t.checked).length; go.textContent = '照勾上的 ' + n + ' 条去改'; go.disabled = !n; };
  const tally = ['高', '中', '低'].map((k) => [k, rows.filter((f) => f.severity === k).length]).filter((x) => x[1]).map((x) => x[0] + ' ' + x[1]).join(' · ');
  sync();
  return card('.review', '审阅', tally || (rows.length ? rows.length + ' 条' : ''), rv && rv.summary ? h('div.ag-sum', prose(rv.summary)) : null,
    rows.length ? h('ul', rows.map((f, i) => {
      const at = f.location ? find(f.location) : null;
      return h('li' + (f.severity === '高' ? '.hi' : f.severity === '中' ? '.mid' : ''), h('label', ticks[i], h('span', h('b', f.issue || f.suggestion), f.issue && f.suggestion ? h('span.ag-fix', f.suggestion) : null)),
        h('small', h('em', f.severity || '提示'), f.dimension || '', at ? h('button.ag-link', { type: 'button', title: '在主案上翻到：' + at.label, onclick: at.go }, clip(/[A-Za-z_]{3}/.test(f.location) ? at.label : f.location, 26)) : f.location ? h('span', clip(f.location, 26)) : null));
    })) : h('p.ag-dim', '没发现明显的问题。'),
    rows.length ? footOf(go) : null);
}

// ---------- 体检 ----------
// blocks、hints：model/checkup.js 的 readIssues；go(路径)、mend(毛病)：照补、hand(话)：写上笺
export function checkCard({ blocks, hints }, { go, mend, hand }) {
  const b = (label, title, run, cls = '') => btn(label, run, '.bare' + cls, title);
  const row = (x) => {
    const names = x.names.slice(0, 6).join('、') + (x.names.length > 6 || x.cut ? '……' : '');
    const fix = x.fix ? b(x.fix.label, '确定无疑的，照着补上（可撤销）', () => { mend(x); fix.replaceWith(h('small.ag-ok', '补上了')); }, '.zhu') : null;
    return h('li' + (x.level === 'block' ? '.hi' : ''), h('i', (chapterById(x.chapter) || { short: '体检' }).short === '总览' ? '体检' : (chapterById(x.chapter) || { short: '体检' }).short),
      h('div', h('b', x.text), names ? h('small', { title: names }, names) : null,
        h('span.ag-acts', fix, x.at ? b('去看', '在主案上翻到这一处', () => go(x.at)) : null, x.ask ? b('请国师', '把这件事拟成话放到笺上，看过再呈：' + x.ask, () => hand(x.ask)) : null)));
  };
  const all = blocks.concat(hints), most = blocks.length ? blocks : hints;
  const lead = blocks.length ? '修掉这些会挡住开局的毛病：\n' : '体检提了这几条，逐条办了：\n';
  return card('.check', blocks.length ? '还开不了局' : '能开局', blocks.length ? blocks.length + ' 样毛病挡着' + (hints.length ? '，另有 ' + hints.length + ' 条建议' : '') : hints.length ? hints.length + ' 件办了更好' : '没查出毛病',
    all.length ? h('ul', all.map(row)) : null,
    most.length > 1 ? footOf(btn(blocks.length ? '一并请国师修' : '一并请国师办', () => hand(lead + most.map((x) => '- ' + (x.ask || x.text)).join('\n')), '.zhu')) : null);
}

// ---------- 答话、讲解 ----------
export const answerCard = (text) => h('div.ag-sum', prose(text));
export function explainCard(e, chips) {
  return h('section.ag-explain', e.summary ? h('div.ag-sum', prose(e.summary)) : null,
    e.points.map((p) => h('section', h('h5', p.topic), h('div.ag-sum', prose(p.detail)))),
    h('div.ag-chips', chips.map(([label, title, run]) => h('button', { type: 'button', title, onclick: run }, label))));
}

// ---------- 没做完、没跑成 ----------
// ways：[[话, 做什么, 主次, 悬停], …]
const waysOf = (ways) => footOf(ways.filter(Boolean).map(([label, run, cls, title]) => btn(label, run, cls || '', title || null)));
// remaining：没写成的几笔，[改的是哪儿, 为什么]
export function leftCard({ title, note, detail, remaining }, ways) {
  return card('.left', title, note, detail ? h('div.ag-sum', prose(detail)) : null,
    remaining.length ? h('ul', remaining.slice(0, 8).map(([at, why]) => h('li', { title: why || null }, '没写成：' + at, why ? h('small', why) : null)), remaining.length > 8 ? h('li.more', '还有 ' + (remaining.length - 8) + ' 件') : null) : null, waysOf(ways));
}
// f：faults.js 的 faultOf
export function faultCard(f, kept, ways) {
  return card('.fault', f.title, '', h('p', f.why), kept ? h('p.ag-dim', kept) : null, waysOf(ways),
    f.raw && f.raw !== f.why ? h('details.ag-raw', h('summary', '服务商的原话'), h('p', f.raw)) : null);
}

// ---------- 想上网查 ----------
// done('once' | 'always' | false)
export function webCard(site, url, done) {
  const foot = footOf();
  const el = card('.web', '国师想上网查', site, h('p.ag-url', clip(url, 90)), h('p.ag-dim', '只读公开页面，不登录、不带你的账号；读到的只当资料。'), foot);
  const settle = settler(el, foot);
  const pick = (v, note) => () => { settle(note); done(v); };
  put(foot, btn('这次允许', pick('once', '这一回里允许读 ' + site), '.solid'), btn('总是允许', pick('always', '总是允许读 ' + site), '', '往后读 ' + site + ' 不再问'), btn('不许', pick(false, '没许读 ' + site), '.bare'));
  return { el, settle };
}

// ---------- 你的话 ----------
// 右边一张小笺：长的先露六行；悬停时有一枚钮，把这句话再放回笺上。text：字，或画过专名线的几段
export function userSlip(text, { files = [], pics = [], again }) {
  const body = h('p', text);
  const more = h('button.ag-link', { type: 'button', hidden: true, onclick: () => { const on = el.classList.toggle('all'); more.textContent = on ? '收起' : '展开'; } }, '展开');
  const el = h('div.ag-u', h('button.ag-again', { type: 'button', 'aria-label': '再放到笺上', title: '把这句话再放到笺上，改改再呈', onclick: again }, icon('redo')),
    h('div', yin('呈', { cls: '.stamp' }), body, more, files.length || pics.length ? h('div.ag-uatt', files.map((f) => h('span', { title: f.size }, '附 · ' + f.name)), pics.map((p) => h('button', { type: 'button', title: p.name, onclick: p.open }, h('img', { src: p.url, alt: p.name }), '图' + p.n))) : null));
  requestAnimationFrame(() => { more.hidden = body.scrollHeight <= body.clientHeight + 4; });
  return el;
}
