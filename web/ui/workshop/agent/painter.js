// 国师 · 接生图模型：接的是哪个、怎么接、试画一张。国师席「模型」那张浮页的下半截是它；国师要画而还没接时，一轮话里就地等着的那张卡也用它。
// 与「典章」里的生图 API 记在一处：在哪头改，另一头都跟着。
import { h, replaceChildren as put } from '../../core/dom.js';
import { roster } from '../views/roster.js';
import { picture, wetPicture, showPictures } from '../views/picture.js';
import { painterState, painterHint, spareKey, connectPainter, painterModels, paint } from '../../adapter/workshop-painter.js';

const msg = (err) => String((err && err.message) || err || '未知错误');
const btn = (label, run, cls = '', title = null) => h('button.ws-pb' + cls, { type: 'button', title, onclick: run }, label);

// 过了几秒：自己走，撤下来就停
export function seconds(since) {
  const el = h('span.ag-sec'), show = () => { el.textContent = Math.round((Date.now() - since) / 1000) + ' 秒'; };
  const t = setInterval(() => { if (el.isConnected) show(); else clearInterval(t); }, 1000);
  show();
  return el;
}

// 三格一张单：地址、Key、模型名。go：那枚钮上的字；done()：接上了；more：旁边另摆的钮 → { nodes, focus() }
export function painterForm({ go = '接上', done, more = [] }) {
  const cur = painterState(), word = h('p.ag-pnote', { hidden: true, role: 'status' });
  const say = (text, tone = '') => { word.hidden = !text; word.className = 'ag-pnote ' + tone; put(word, text); };
  let names = [], every = true;   // 问来的名单；every：还没写字，全列
  const enter = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } };
  const box = (attrs) => h('input.ws-in', Object.assign({ spellcheck: 'false', autocomplete: 'off', onkeydown: enter }, attrs));
  const url = box({ value: cur.url || painterHint(), placeholder: 'https://api.example.com/v1', oninput: () => { names = []; hint(); } });
  const key = box({ type: 'password' });
  const model = box({ value: cur.model, placeholder: '服务商给的模型名', onkeydown: (e) => { if (!list.onkey(e)) enter(e); }, oninput: () => { every = false; if (names.length) { list.open(); list.paint(); } } });
  const list = roster(model, { box: model, find: (q) => names.filter((n) => every || n.toLowerCase().includes(q.toLowerCase())), row: (n) => h('b', n), none: () => '名单里没有这样的，照写也行', pick: (n) => { model.value = n; list.close(true); } });
  const hint = () => { key.placeholder = { own: '不改就留空', main: '与对话模型同一家，可以空着' }[spareKey(url.value)] || 'sk-……'; };
  const ask = btn('看看有哪些', async () => {
    ask.disabled = true;
    say('问着……');
    try {
      const r = await painterModels({ url: url.value, key: key.value });
      if (!word.isConnected) return;
      names = r.names;
      every = true;
      say(names.length ? '' : r.all ? '列了 ' + r.all + ' 个模型，看不出哪个会画图：模型名照服务商的说明填' : '名单是空的：模型名照服务商的说明填');
      model.focus();
      if (names.length) list.open();
    } catch (err) { say(msg(err), 'bad'); }
    ask.disabled = false;
  }, '', '问这一家：有哪些会画图的模型');
  function submit() {
    const r = connectPainter({ url: url.value, key: key.value, model: model.value });
    if (r.ok) { done(); return; }
    say(r.why, 'bad');
    ({ url, key, model })[r.lack]?.focus();
  }
  hint();
  const line = (label, el) => h('label', h('span', label), el);
  return { nodes: [h('div.ag-form', line('地址', url), line('Key', key), h('div', h('span', '模型名'), list.el)), h('div.ag-acts', btn(go, submit, '.solid'), ask, more), word],
    focus: () => (!url.value ? url : !spareKey(url.value) ? key : model).focus() };
}

// 试画的那一张：收起单子再打开，画着的、画好的都还在；换了一家、换了模型就不作数
const TRIAL = '一枝墨梅，水墨写意，宣纸底，四周留白。画面里不要文字、印章和水印。';
let trial = null;   // { of, since, halt, out, bad, took, show }
const ofNow = (s) => s.url + '|' + s.model;
async function tryOut(s, show) {
  const t = trial = { of: ofNow(s), since: Date.now(), halt: new AbortController(), show };
  show();
  try { t.out = await paint({ prompt: TRIAL, shape: '竖' }, { signal: t.halt.signal }); }
  catch (err) { t.bad = t.halt.signal.aborted ? new Error('停下了') : err; }
  t.took = Math.round((Date.now() - t.since) / 1000);
  t.show();
}
function trialView() {
  const t = trial;
  if (t.bad) return [h('p.ag-pnote.bad', '没画成：' + msg(t.bad)), t.bad.link ? h('a.ag-link', { href: t.bad.link, target: '_blank', rel: 'noopener noreferrer' }, '去看那张图 ↗') : null];
  if (!t.out) return h('div.ag-try', wetPicture(), h('div', h('b', '画着'), h('small', seconds(t.since)), btn('停', () => t.halt.abort(), '.bare')));
  return h('div.ag-try', picture(t.out.src, { name: '梅', open: () => showPictures([{ src: t.out.src }], { title: '试画', note: '看通不通' }) }),
    h('div', h('b', '通了'), h('small', t.out.width + ' × ' + t.out.height + ' · 用了 ' + t.took + ' 秒')));
}

// 浮页的下半截：{ nodes }。接着的说是哪个、可以试画；没接的一枚钮，点开才是那三格
export function painterPane() {
  const name = h('small'), el = h('div.ag-hua');
  let filling = false;
  function rest(focus) {
    filling = false;
    const s = painterState(), show = () => { if (el.isConnected && !filling) rest(); };
    if (trial && trial.of !== ofNow(s)) { trial.halt.abort(); trial = null; }
    if (trial) trial.show = show;
    name.textContent = s.ready ? s.model : '还没接';
    const first = !s.ready ? btn('接生图模型', fill) : btn(trial ? '再试一张' : '试画一张', () => tryOut(s, show), '', '真画一小幅，看通不通；按一张计费');
    first.disabled = !!trial && !trial.out && !trial.bad;
    put(el, h('p.ag-pnote', s.ready ? '接在 ' + s.host + '。画像、改像时请它动笔，按张计费。' : '接上了，国师能从头画像、照旧像改。与「典章」里的生图 API 是同一处。'),
      trial ? trialView() : null, h('div.ag-acts', first, s.ready ? btn('换一个', fill, '.bare') : null));
    if (focus) first.focus();
  }
  function fill() {
    filling = true;
    const f = painterForm({ done: () => rest(true), more: btn(painterState().ready ? '不换了' : '先不接', () => rest(true), '.bare') });
    put(el, f.nodes);
    f.focus();
  }
  rest();
  return { nodes: [h('header', h('b', '生图模型'), name), el] };
}
