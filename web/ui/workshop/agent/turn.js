// 国师席 · 一轮话怎么摆：题头、步子（办哪一件差事、查看、动笔、国师的话、你的插话，依先后）、正写着的那一格、结果。
// 跑着的时候步子摊开、正写的字跟着走；停了就把步子折成一行（做了几步、用了多久），把地方让给结果，要看再展开。
// 摆着的一行行、一样样都记成数据（rec），席上是照它画的：日后把这段话翻出来，照样画一遍，就还是原来那样。
import { h, replaceChildren as put } from '../../core/dom.js';
import { yin } from './seals.js';
import { icon } from './icons.js';
import { nameOf } from '../model/charges.js';
import { stepLabel, stepKind, spotOf, tallyOf, SILENT, isAside, prose } from './steps.js';
import { union } from '../model/leaf.js';
import { costLine } from './pulse.js';
import { createReader, writingOf } from './writing.js';

const STEPS_SHOWN = 8;      // 跑着时只留末尾这几步，前面的折着
const SLOW = new Set(['webFetch', 'generateImage', 'layAtlas']);   // 办起来要等的几样：参数写完了还摆着，到有了结果为止
const THINK_MAX = 40000;
// 收尾被拦：按内核给的缘由说人话（原话留在悬停里）
const FINISH_BLOCKED = { 'quality-gate-worse': '改动带来了新问题', 'unresolved-writes': '还有写入没成', 'todos-pending': '差事单还没办完', 'steer-pending': '先看你插的话', 'invalid-completion-status': '收尾的写法不对' };
const hm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
export const spell = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? s + ' 秒' : Math.floor(s / 60) + ' 分' + (s % 60 ? ' ' + s % 60 + ' 秒' : ''); };

// 一轮话的数据：{ t: 'g', kind 哪一类（edit、plan、review……）, label 题头, at 几时开的, steps 步子, think 思索（留开头一截）, mused 思索一共多少字, res 结果的一样样（见 replies.js）, spent 用了多久（还没停的为 null）, cost 用了多少（pulse.js 的 tallied，另带 speed）, mark 折子落了、扔了、没跑成 }
export const freshTurn = (kind, label) => ({ t: 'g', kind, label, at: Date.now(), steps: [], think: '', mused: 0, res: [], spent: null, mark: '' });

// 国师在这段话里读过这份资料的哪几段：[[从第几个字, 到第几个]……]
export const passagesIn = (rows, name) => union(rows.flatMap((r) => (r.steps || []).filter((x) => x.at && x.at.name === name && x.at.to > x.at.from).map((x) => [x.at.from, x.at.to])));

// rec：上面那份数据。停了的（翻出来的旧话）照它画全，不再走动。
// scene()：照哪一份稿子称呼（草稿，或工作本）；moved()：长高了，席上跟着滚；named：话里的专名画线（named.js）；
// charge(国师报的整张任务表) → { began, done, back, turned }：对进差事单（model/charges.js report），这一报里新开办、新办讫的，说办讫了、稿子上还没到的，改了验收的；draw(一样结果, 这一轮, …) → { el, … }（replies.js）；
// look(翻到哪)：翻资料的一步，点了就在旁边翻开（handscroll.js）
export function createTurn(rec, { scene, moved, charge, named, draw, look }) {
  const past = rec.spent !== null;
  const readers = new Map();              // 一回调几样工具，各收各的参数
  let stage = 'wait';                     // 眼下：'wait' 等模型回话、'think' 在想、'text' 在说、'tool' 在写某一步（now）
  let now = null, shown = null, queued = false, musing = '', done = false;   // musing：这一步之前想的

  const thinkText = h('div.ag-think-t'), thinkSum = h('summary', '思索');
  const think = h('details.ag-think', { hidden: true }, thinkSum, thinkText);
  const steps = h('ol.ag-steps');
  const more = h('button.ag-more', { type: 'button', hidden: true, onclick: () => { steps.classList.toggle('all'); paintMore(); } });
  const gist = h('span'), tally = h('small');
  const trail = h('details.ag-trail', { open: true, hidden: true }, h('summary', gist, tally), h('div', think, more, steps));
  const live = h('div.ag-live');
  const pend = h('div.ag-pend', { hidden: true });
  const res = h('div.ag-res');
  const hour = h('time', hm(new Date(rec.at)));
  const el = h('article.ag-t' + (past ? '.past' : '') + (rec.mark ? '.' + rec.mark : ''), { 'aria-label': '国师：' + rec.label }, h('header', yin(rec.kind === 'jury' ? '会' : '师'), h('b', rec.label), hour), trail, live, pend, res);

  // ---------- 步子 ----------
  // 一行：{ k: 'st', kind, text, n 接连几回, bad, why 原话, at 翻资料的，翻到哪（steps.js 的 spotOf） }、{ k: 'job', name, done, word 只是国师说的，没有可核的, how 照稿子核出来的数；只是国师说的，写动过几回笔 }、{ k: 'yan', text, n, bad, why }（照稿子核出来的话，不算步子）、{ k: 'say' | 'aside', text }、{ k: 'you', text, picks, seen 国师看到了 }
  const faces = new Map();   // 一行 → 席上那一条
  const faceOf = (x) => {
    if (x.k === 'st') {
      const say = x.text + (x.n > 1 ? ' ×' + x.n : ''), [, lead, book, rest] = (x.at && /^([^《]*?)(《[^》]*》|案头资料)([^]*)$/.exec(say)) || [];
      return h('li.st.' + x.kind + (x.bad ? '.bad' : ''), { title: x.why || null }, book ? h('button.ag-shu', { type: 'button', title: '在旁边翻开', onclick: () => look(x.at) }, lead, h('u', book), rest) : say);
    }
    if (x.k === 'job') return h('li.job' + (x.done ? '.done' : ''), h('span', x.name), x.how ? h('small', x.how) : null, x.done ? (x.word ? icon('check') : yin('讫', { cls: '.stamp' })) : null);
    if (x.k === 'yan') return h('li.yan' + (x.bad ? '.short' : ''), { title: x.why || null }, x.text + (x.n > 1 ? ' ×' + x.n : ''));
    if (x.k === 'you') return h('li.you' + (x.seen ? '.seen' : ''), h('span', named.dress(x.text, x.picks)));
    return x.k === 'aside' ? h('li.aside', x.text) : named.walk(h('li.say', prose(x.text)));
  };
  const lay = (x) => { const li = faceOf(x); faces.set(x, li); steps.append(li); };
  const add = (x) => { rec.steps.push(x); lay(x); return x; };
  const redo = (x) => { const li = faceOf(x); faces.get(x).replaceWith(li); faces.set(x, li); };
  const kinds = () => rec.steps.flatMap((x) => (x.k === 'st' ? Array(x.n).fill(x.kind) : []));

  function paintMore() {
    const hidden = Math.max(0, kinds().length - STEPS_SHOWN);
    more.hidden = done || !hidden;
    more.textContent = steps.classList.contains('all') ? '只看近来几步' : '前面还有 ' + hidden + ' 步';
  }
  // 折起来的那一行：做了几步、用了多久，各样几步。只在想、还没动的时候不摆（正想着的字在下面那一格里）
  function paintGist() {
    trail.hidden = !rec.steps.length && (think.hidden || !done);
    const all = kinds(), over = rec.steps.filter((x) => x.k === 'job' && x.done), word = over.some((x) => x.word);
    gist.textContent = [all.length ? (done ? '做了 ' : '第 ') + all.length + ' 步' : rec.steps.length ? '国师的话' : '思索', done && over.length ? (word ? '办了 ' : '办讫 ') + over.length + ' 件' : '', done ? spell(rec.spent) : ''].filter(Boolean).join(' · ');
    (trail.hidden ? hour : gist).title = done ? costLine(rec.cost) : '';
    tally.textContent = tally.title = tallyOf(all);
    paintMore();
  }
  function step(s) {
    if (now && now.name === s.name) quiet();
    const r = s.result || {}, bad = r.ok === false;
    if (s.name === 'steer') { for (const x of rec.steps) if (x.k === 'you' && !x.seen) { x.seen = true; faces.get(x).classList.add('seen'); } return; }   // 插的话国师看到了
    if (s.name === 'todoWrite') { if (!bad) charged(charge(s.input && s.input.todos)); return; }
    if (SILENT.has(s.name) || (s.name === 'finish' && !bad)) return;
    const kind = s.name === 'finish' ? 'check' : stepKind(s.name);
    let text;
    if (s.name === 'finish') text = '想收尾，被拦下：' + (FINISH_BLOCKED[r.errorCode] || (r.violations ? '草稿还有必修的问题' : '没过收尾检查'));
    else { try { text = stepLabel(s, scene()); } catch (_err) { text = s.name; } }
    const last = rec.steps[rec.steps.length - 1], at = spotOf(s), on = at && last && last.at;
    if (last && last.k === 'st' && last.text === text && (!on || on.to === at.from)) { last.n++; if (on && at.to) on.to = at.to; redo(last); }   // 同一句接连出现（几次想收尾都被拦、一章分几回读下去）只记一行，后面标次数
    else add(Object.assign({ k: 'st', kind, text, n: 1, bad: bad && (kind === 'write' || s.name === 'finish'), why: bad && r.reason ? String(r.reason) : '' }, at ? { at } : null));   // 查看、校验报出问题不算失败
    paintGist();
    moved();
  }

  // ---------- 差事 ----------
  // 开办一件，步子里起一行题头；办讫了盖上「讫」。没见它开办就办讫的，补一行；起了头一步没走就换了别件的，那行撤掉
  const heads = new Map();
  // 只是国师说办了的：这一件底下动过几回笔，照实写上
  function moves(r) {
    const own = rec.steps.slice(rec.steps.indexOf(r) + 1), end = own.findIndex((x) => x.k === 'job'), l = end < 0 ? own : own.slice(0, end), n = l.reduce((a, x) => a + (x.k === 'st' && x.kind === 'write' && !x.bad ? x.n : 0), 0);
    return n ? '动笔 ' + n : l.length ? '没动稿子' : '';
  }
  function charged({ began = [], done: over = [], back = [], turned = [] }) {
    const at = (x) => { if (!heads.has(x.id)) heads.set(x.id, add({ k: 'job', name: nameOf(x), done: false })); return heads.get(x.id); };
    for (const x of over) { const r = at(x); if (r.done) continue; r.done = true; if (!x.proven) r.word = true; r.how = x.proven ? x.how : moves(r); redo(r); }
    for (const x of turned) add({ k: 'yan', text: '「' + x.name + '」' + (x.now ? '改了验收：' + x.now : '不验了'), why: '原先：' + x.was });
    const last = rec.steps.filter((x) => x.k === 'job').pop();
    for (const x of back) {   // 国师说办讫了，稿子上没到
      const text = (last && heads.get(x.id) === last ? '照稿子核过，还没办成：' : '照稿子核过，「' + x.name + '」还没办成：') + (x.gap || '验收没到'), r = rec.steps[rec.steps.length - 1];
      if (r && r.k === 'yan' && r.text === text) { r.n = (r.n || 1) + 1; redo(r); } else add({ k: 'yan', text, bad: true, why: x.lack });
    }
    const idle = rec.steps[rec.steps.length - 1];
    if (began.length) for (const [id, r] of heads) if (r === idle && !r.done && !began.some((x) => x.id === id)) { rec.steps.pop(); faces.get(r).remove(); heads.delete(id); }
    for (const x of began) at(x);
    if (!began.length && !over.length && !back.length && !turned.length) return;
    paintGist();
    moved();
  }

  // ---------- 正写着的 ----------
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; paintPend(); moved(); }); };
  function paintPend() {
    if (done || stage === 'text') { pend.hidden = true; return; }
    let w = { head: '等模型回话', field: '', text: '' };
    if (stage === 'think') w = { head: '在想', field: '', text: musing.slice(-90).replace(/\s+/g, ' ').trim() };
    else if (stage === 'tool') { try { w = writingOf(now.name, now.r, scene()); } catch (_err) { w.head = now.name; } }
    // 换到短的一格（编号、数）时，先前那段长的还留着看，不一闪一闪
    if (!w.text && shown && shown.tool === now) { w.field = shown.field; w.text = shown.text; }
    shown = { tool: now, field: w.field, text: w.text };
    put(pend, h('p', h('i.ag-ink'), h('b', w.head), w.field ? h('small', w.field) : null), w.text ? h('q', w.text) : null);
    pend.hidden = false;
  }
  function paintThink() {
    thinkText.textContent = rec.think;
    thinkSum.textContent = '思索 · ' + rec.mused + ' 字';
    think.hidden = !rec.mused;
  }
  function delta(ev) {
    if (!ev || done) return;
    if (ev.kind === 'think') {
      if (rec.think.length < THINK_MAX) rec.think = (rec.think + ev.text).slice(0, THINK_MAX);
      rec.mused += ev.text.length;
      musing += ev.text;
      paintThink();
      stage = 'think';
    } else if (ev.kind === 'text') { live.textContent += ev.text; stage = 'text'; musing = ''; }
    else if (ev.kind === 'tool') { now = { name: ev.name, r: createReader() }; readers.set(ev.index || 0, now); stage = 'tool'; }
    else if (ev.kind === 'args') { const t = readers.get(ev.index || 0); if (!t) return; now = t; t.r.feed(ev.text); stage = 'tool'; }
    else if (ev.kind === 'reset') { quiet(); return; }
    else if (ev.kind === 'done') { quiet([...readers.values()].find((t) => SLOW.has(t.name))); return; }
    else return;
    later();
  }
  // 这一口气说完了（或作废重来）：清空；still：还在办着的那一样
  function quiet(still = null) {
    readers.clear();
    now = still; shown = null; musing = '';
    stage = still ? 'tool' : 'wait';
    live.textContent = '';
    paintPend();
  }

  // ---------- 说的话 ----------
  function say(text) {
    if (!text) return;
    const aside = isAside(text);
    add(aside ? { k: 'aside', text: String(text).trim().slice(1, -1) } : { k: 'say', text: String(text) });
    paintGist();
    moved();
  }
  function you(text, picks = []) { add({ k: 'you', text, picks, seen: false }); paintGist(); }

  // ---------- 结果 ----------
  const spots = new Map();   // 一样 → 画它的那一头交回来的
  // 摆上一样 → 画它的那一头交回来的（{ el, … }）。own：别处画好的一块（折子、画案）
  function show(x, own = null) {
    const d = own ? { el: own } : draw(x, turn);
    rec.res.push(x);
    spots.set(x, d);
    res.append(d.el);
    return d;
  }
  // 摆着的一样换成另一样（折子落了、收起了），还在原处。make(原来那一块) → { el, … }：把它折在里头也行
  function swap(x, next, make = () => draw(x, turn)) {
    const old = spots.get(x).el, at = h('div');
    for (const k of Object.keys(x)) delete x[k];
    Object.assign(x, next);
    old.replaceWith(at);
    const d = make(old);
    spots.set(x, d);
    at.replaceWith(d.el);
    return d;
  }
  function mark(how) { rec.mark = how; el.classList.add(how); }

  // ---------- 停了 ----------
  // 步子折成一行，用了多少写在悬停里。step 之外国师最后说的话由席上看要不要摆出来（spoken）
  function close(cost) {
    if (done) return;
    done = true;
    if (cost) rec.cost = cost;
    if (rec.spent === null) rec.spent = Date.now() - rec.at;
    think.open = !rec.steps.length;   // 只想没做：展开就是想的那些
    quiet();
    steps.classList.add('all');
    trail.open = false;
    paintGist();
  }

  // wait()：话交出去了，等着——模型头一个字没到之前也看得出没停
  const turn = { rec, el, res, step, charged, delta, say, you, show, swap, at: (x) => spots.get(x), mark, close, wait: paintPend, spoken: () => (rec.steps.filter((x) => x.k === 'say').pop() || { text: '' }).text };
  if (past) {
    rec.steps.forEach(lay);
    paintThink();
    close();
    for (const x of rec.res) { const d = draw(x, turn); spots.set(x, d); res.append(d.el); }
    named.walk(res);
  }
  return turn;
}
