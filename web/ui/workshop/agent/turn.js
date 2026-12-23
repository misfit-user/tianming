// 国师席 · 一轮话怎么摆：题头、步子（办哪一件差事、查看、动笔、国师的话、你的插话，依先后）、正写着的那一格、结果。
// 跑着的时候步子摊开、正写的字跟着走；停了就把步子折成一行（做了几步、用了多久），把地方让给结果，要看再展开。
import { h, replaceChildren as put } from '../../core/dom.js';
import { yin } from './seals.js';
import { nameOf } from '../model/charges.js';
import { stepLabel, stepKind, tallyOf, SILENT, isAside, prose } from './steps.js';
import { createReader, writingOf } from './writing.js';

const STEPS_SHOWN = 8;      // 跑着时只留末尾这几步，前面的折着
const SLOW = new Set(['webFetch', 'generateImage']);   // 办起来要等的几样：参数写完了还摆着，到有了结果为止
const THINK_MAX = 40000;
// 收尾被拦：按内核给的缘由说人话（原话留在悬停里）
const FINISH_BLOCKED = { 'quality-gate-worse': '改动带来了新问题', 'unresolved-writes': '还有写入没成', 'todos-pending': '差事单还没办完', 'steer-pending': '先看你插的话', 'invalid-completion-status': '收尾的写法不对' };
const hm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
export const spell = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? s + ' 秒' : Math.floor(s / 60) + ' 分' + (s % 60 ? ' ' + s % 60 + ' 秒' : ''); };

// scene()：照哪一份稿子称呼（草稿，或工作本）；moved()：长高了，席上跟着滚；named：话里的专名画线（named.js）；
// charge(国师报的整张任务表) → { began, done }：对进差事单（charges.js），这一报里新开办、新办讫的几件
export function createTurn(label, { scene, moved, charge, named }) {
  const began = Date.now();
  const kinds = [];                       // 各步是哪一样
  const readers = new Map();              // 一回调几样工具，各收各的参数
  let stage = 'wait';                     // 眼下：'wait' 等模型回话、'think' 在想、'text' 在说、'tool' 在写某一步（now）
  let now = null, shown = null, queued = false, thought = '', musing = '', spoken = '', done = false;   // musing：这一步之前想的

  const thinkText = h('div.ag-think-t'), thinkSum = h('summary', '思索');
  const think = h('details.ag-think', { hidden: true }, thinkSum, thinkText);
  const steps = h('ol.ag-steps');
  const more = h('button.ag-more', { type: 'button', hidden: true, onclick: () => { steps.classList.toggle('all'); paintMore(); } });
  const gist = h('span'), tally = h('small');
  const trail = h('details.ag-trail', { open: true, hidden: true }, h('summary', gist, tally), h('div', think, more, steps));
  const live = h('div.ag-live');
  const pend = h('div.ag-pend', { hidden: true });
  const res = h('div.ag-res');
  const el = h('article.ag-t', { 'aria-label': '国师：' + label }, h('header', yin('师'), h('b', label), h('time', hm(new Date(began)))), trail, live, pend, res);

  // ---------- 步子 ----------
  function paintMore() {
    const hidden = Math.max(0, kinds.length - STEPS_SHOWN);
    more.hidden = done || !hidden;
    more.textContent = steps.classList.contains('all') ? '只看近来几步' : '前面还有 ' + hidden + ' 步';
  }
  // 折起来的那一行：做了几步、用了多久，各样几步。只在想、还没动的时候不摆（正想着的字在下面那一格里）
  function paintGist() {
    trail.hidden = !steps.childElementCount && (think.hidden || !done);
    const over = [...heads.values()].filter((x) => x.classList.contains('done')).length;
    gist.textContent = [kinds.length ? (done ? '做了 ' : '第 ') + kinds.length + ' 步' : steps.childElementCount ? '国师的话' : '思索', done && over ? '办讫 ' + over + ' 件' : '', done ? spell(Date.now() - began) : ''].filter(Boolean).join(' · ');
    tally.textContent = tally.title = tallyOf(kinds);
    paintMore();
  }
  let last = null;   // 末尾那一步：同一句接连出现（几次想收尾都被拦）只记一行，后面标次数
  function step(s) {
    if (now && now.name === s.name) quiet();
    const r = s.result || {}, bad = r.ok === false;
    if (s.name === 'steer') { for (const el of unread.splice(0)) el.classList.add('seen'); return; }   // 插的话国师看到了
    if (s.name === 'todoWrite') { if (!bad) charged(charge(s.input && s.input.todos)); return; }
    if (SILENT.has(s.name) || (s.name === 'finish' && !bad)) return;
    const kind = s.name === 'finish' ? 'check' : stepKind(s.name);
    let text;
    if (s.name === 'finish') text = '想收尾，被拦下：' + (FINISH_BLOCKED[r.errorCode] || (r.violations ? '草稿还有必修的问题' : '没过收尾检查'));
    else { try { text = stepLabel(s, scene()); } catch (_err) { text = s.name; } }
    kinds.push(kind);
    if (last && last.text === text && steps.children[steps.childElementCount - 1] === last.el) {
      last.n++;
      last.el.textContent = text + ' ×' + last.n;
    } else {
      const failed = bad && (kind === 'write' || s.name === 'finish');   // 查看、校验报出问题不算失败
      last = { text, n: 1, el: h('li.st.' + kind + (failed ? '.bad' : ''), { title: bad && r.reason ? String(r.reason) : null }, text) };
      steps.append(last.el);
    }
    paintGist();
    moved();
  }

  // ---------- 差事 ----------
  // 开办一件，步子里起一行题头；办讫了盖上「讫」。没见它开办就办讫的，补一行；起了头一步没走就换了别件的，那行撤掉
  const heads = new Map();
  function charged({ began = [], done: over = [] }) {
    const at = (x) => { if (!heads.has(x.id)) { const el = h('li.job', nameOf(x)); heads.set(x.id, el); steps.append(el); } return heads.get(x.id); };
    for (const x of over) { const el = at(x); if (el.classList.contains('done')) continue; el.classList.add('done'); el.append(yin('讫', { cls: '.stamp' })); }
    const idle = steps.lastElementChild;
    if (began.length) for (const [id, el] of heads) if (el === idle && !el.classList.contains('done') && !began.some((x) => x.id === id)) { el.remove(); heads.delete(id); }
    for (const x of began) at(x);
    if (!began.length && !over.length) return;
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
  function delta(ev) {
    if (!ev || done) return;
    if (ev.kind === 'think') {
      thought += ev.text;
      musing += ev.text;
      if (thought.length < THINK_MAX) thinkText.textContent = thought;
      thinkSum.textContent = '思索 · ' + thought.length + ' 字';
      think.hidden = false;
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
    steps.append(aside ? h('li.aside', String(text).trim().slice(1, -1)) : named.walk(h('li.say', prose(text))));
    if (!aside) spoken = String(text);
    paintGist();
    moved();
  }
  const unread = [];   // 插了、国师还没看到的几句
  function you(text, picks) { const el = h('li.you', h('span', named.dress(text, picks))); unread.push(el); steps.append(el); paintGist(); }

  // ---------- 停了 ----------
  // 步子折成一行。step 之外国师最后说的话由席上看要不要摆出来（spoken）
  function close() {
    if (done) return;
    done = true;
    think.open = !steps.childElementCount;   // 只想没做：展开就是想的那些
    quiet();
    steps.classList.add('all');
    trail.open = false;
    paintGist();
  }

  // wait()：话交出去了，等着——模型头一个字没到之前也看得出没停
  return { label, el, res, step, charged, delta, say, you, close, wait: paintPend, spoken: () => spoken };
}
