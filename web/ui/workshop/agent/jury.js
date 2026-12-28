// 国师席 · 会审：折子落笔之前，另请两位各从头看一遍——史官考史实，谏官看平衡。只读；批语记在席上，也挂回折子上说到的那几件，
// 勾上的交给国师照批修订。两位各用一色墨，旧时几家批点套印在一本书上，也是凭墨色分的。请人、跑起来在 dock.js 的 convene。
// 记着的一场：{ k: 'jury', by: [{ who, state 'busy' 在看 | 'done' 批完 | 'fail' 没批成 | 'cut' 停在半路, last 眼下看到哪, summary 总评, why 没批成的缘故, notes 批语（model/critique.js） }], landed 那份折子落了, shut 那份折子作废了 }
// 批语的 did：'' 还没交办 | 'sent' 交国师了 | 'moved' 说到的几处后来动过 | 'still' 原样没动
import { h, replaceChildren as put } from '../../core/dom.js';
import { tiao } from '../../kit/index.js';
import { yin } from './seals.js';
import { prose } from './steps.js';
import { btn, clip, footOf, findingRow } from './results.js';
import { signOf } from './mapwork.js';
import { ring } from '../views/spot.js';
import { hashOf } from '../model/talk.js';
import { reviseText } from '../model/critique.js';

// packs：各用得着的几样查证的工具（内核的工具包）
export const OFFICIALS = Object.freeze({
  history: Object.freeze({ name: '史官', yin: '史', paste: 'qing', packs: ['history', 'map'] }),
  balance: Object.freeze({ name: '谏官', yin: '谏', paste: 'zhe', packs: ['bulk', 'map'] })
});
const DID = { sent: '已交国师', moved: '动过了', still: '没动' };
export const marksOf = (work) => work.entries.map((d) => hashOf(signOf(d)));   // 折子上一处一处的记认
const notesIn = (x) => x.by.flatMap((b) => b.notes);
const open = (n) => !n.did || n.did === 'still';     // 还能交办的

// o：{ rows() 席上的一行行, spot(signs) → 折子上说到的那一件画在哪儿 | null, seek(记着的一处, 名目) → 翻过去的动作 | null, status(话, 样), busy() 国师正忙着（忙着就说一声）,
//      send（交给国师的话, 笺上显的话, { goals, begun, mending }）, again([哪一位]) 再请一回, kept() 勾选变了，记下 }
export function createJuries(o) {
  const cards = new Map();   // 记着的一场 → 摆着的那一张
  const all = () => o.rows().filter((r) => r.t === 'g').flatMap((r) => r.res.filter((x) => x.k === 'jury'));

  // 说的是哪一件：折子还等着的，翻到折子上；落了的，翻到稿子上
  function go(n) {
    const at = o.spot(n.signs), run = at ? () => ring(at) : n.to && o.seek(n.to, n.where);
    if (run) run(); else o.status('「' + n.where + '」眼下不在折子上，也不在稿上', 'warn');
  }
  function draw(x, t) {
    if (t.rec.spent !== null) for (const b of x.by) if (b.state === 'busy') b.state = 'cut';
    const lis = new Map(), boxes = x.by.map((b) => h('section', { dataset: { who: b.who } }));
    const send = btn('', () => {
      const list = x.by.flatMap((b) => b.notes.filter((n) => n.on && open(n)).map((note) => ({ who: OFFICIALS[b.who].name, note })));
      if (!list.length || o.busy()) return;
      const short = (n) => clip(n.suggestion || n.issue, 36);
      o.send(reviseText(list), '照批修订：\n' + list.slice(0, 4).map(({ note }) => '· ' + short(note)).join('\n') + (list.length > 4 ? '\n……' : ''),
        { mending: true, goals: list.map(({ note }) => note.suggestion || note.issue), begun: () => { for (const { note } of list) note.did = 'sent'; paint(); } });
    }, '.solid', '勾上的几条交给国师，一条一件差事；改完折子重新送上来');
    const foot = footOf(send), el = h('div.ag-jury', boxes, foot);
    function paintFoot() {
      const n = notesIn(x).filter((y) => y.on && open(y)).length;
      foot.hidden = x.by.some((b) => b.state === 'busy') || !notesIn(x).some(open);
      send.textContent = '照批修订' + (n ? ' ' + n + ' 条' : '');
      send.disabled = !n;
      if (x.shut) put(foot, h('small.ag-dim', '那份折子没落笔，批语留着看'));
    }
    function row(n) {
      const tick = h('input.ws-ck', { type: 'checkbox', checked: n.on, disabled: !open(n) || !!x.shut, onchange: () => { n.on = tick.checked; paintFoot(); o.kept(); } });
      const li = findingRow(n, tick, [n.did ? h('i.' + n.did, DID[n.did]) : null, n.signs.length || n.to ? h('button.ag-link', { type: 'button', title: '看它说的是哪一件：' + n.where, onclick: () => go(n) }, clip(n.where, 18)) : n.where ? h('span', clip(n.where, 18)) : null]);
      lis.set(n, li);
      return li;
    }
    function block(b) {
      const O = OFFICIALS[b.who], busy = b.state === 'busy', lost = b.state === 'fail' || b.state === 'cut';
      const again = lost && !x.shut && !x.landed ? h('button.ag-link', { type: 'button', onclick: () => o.again([b.who]) }, '再请' + O.name) : null;
      return [h('header', yin(O.yin, { paste: O.paste }), h('b', O.name), busy ? h('i.ag-ink') : null, h('small', busy ? b.last || '接过折子了' : lost ? '' : b.notes.length ? b.notes.length + ' 条' : '没有要改的')),
        lost ? h('p.ag-dim', b.state === 'cut' ? '停在半路，没批完。' : '没批成：' + b.why + '。', again) : b.summary ? h('div.ag-sum', prose(b.summary)) : null,
        b.notes.length ? h('ul.ag-finds', b.notes.map(row)) : null];
    }
    function paint(only = null) {
      x.by.forEach((b, i) => { if (!only || b === only) put(boxes[i], ...block(b)); });
      paintFoot();
    }
    paint();
    const card = { el, paint, li: (n) => lis.get(n) || null };
    cards.set(x, card);
    return card;
  }

  // 挂到折子上去的 [{ idxs 哪几处, make() → 一条批语 }]：两位各取新近批完的一回；说到的几处还照当时的样子摆着的才挂
  function marks(work) {
    const at = new Map(), last = new Map();
    for (const x of all().reverse()) for (const b of x.by) if (b.state === 'done' && !x.shut && !last.has(b.who)) last.set(b.who, { x, b });
    if (!last.size) return [];
    marksOf(work).forEach((s, i) => at.set(s, (at.get(s) || []).concat(i)));
    return [...last.values()].flatMap(({ x, b }) => b.notes.filter((n) => n.did !== 'moved').map((n) => ({ idxs: n.signs.flatMap((s) => at.get(s) || []), make: () => slip(x, b.who, n) }))).filter((m) => m.idxs.length);
  }
  function slip(x, who, n) {
    const O = OFFICIALS[who], el = h('button.ag-mei', { type: 'button', dataset: { who }, onclick: (e) => { e.preventDefault(); const c = cards.get(x), li = c && c.li(n); if (li) ring(li); } }, yin(O.yin, { paste: O.paste }), h('span', n.issue || n.suggestion));
    return tiao(el, () => ({ title: O.name + (n.severity ? ' · ' + n.severity : ''), text: [n.issue, n.suggestion && '改法：' + n.suggestion].filter(Boolean).join('\n') }));
  }
  // 新折子上来了：交办过的几条，说到的那几处动没动。折子落过了再交办的，新折子里没有原来那几处可比，不说
  function weigh(work) {
    const mine = all().filter((x) => !x.landed && notesIn(x).some((n) => n.did === 'sent' && n.signs.length));
    if (!mine.length) return;
    const now = new Set(marksOf(work));
    for (const x of mine) {
      for (const n of notesIn(x)) if (n.did === 'sent' && n.signs.length) { n.did = n.signs.every((s) => now.has(s)) ? 'still' : 'moved'; n.on = n.did === 'moved'; }
      cards.get(x)?.paint();
    }
  }
  // 折子的下场：落了的，批语照旧用得上（改的是稿子了）；作废了的，就只留着看
  function landed() { for (const x of all()) if (!x.shut) x.landed = true; }
  function shut() { for (const x of all()) if (!x.shut && !x.landed) { x.shut = true; cards.get(x)?.paint(); } }
  return { draw, marks, weigh, landed, shut };
}
