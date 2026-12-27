// 官：职官志。左叶照缙绅录列目：外朝、内朝、地方各一枚书口签，廷内按类分节，一署一行，行末写缺几员；
// 右叶照百官图排班：所选衙署品级相同的并作一班，班头立一座品级山，一席一人——榜题写官名，像装裱着，底下姓名、忠诚与党派；
// 空席是一方朱书「缺」字的虚框，在任而名册未载的画一个没勾完的影子；员额多的（御史、给事中）余下的人各作一个小人形，几人在任、几人缺一眼看清。
// 点一席，叶脚写这一席的职掌、此人的底细与能办的事（任命、改换、廷推、罢免、弹劾、荫子、荐贤），本回合新授的在这里撤。
// 任命择人一卷（胜任度、忠诚门槛、标签、警示），已有官职者另问辞旧就新或兼任。经 game.offices（adapter/offices.js）。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num } from '../core/numerals.js';
import { ce, qianzi, juan, yapaiOff } from '../kit/index.js';

const toast = (text) => bus.emit('kernel:toast', { text });
const TAGS = { vacant: '无官', civil: '文', military: '武', loyal: '忠', remote: '外地' };
const FILTERS = [['all', '全部'], ['civil', '文'], ['military', '武'], ['loyal', '忠'], ['vacant', '无官'], ['remote', '外地']];
const CROWD = 3;      // 一职里没有姓名可写的席位（在任未详的、空着的）到了几个，就合成一群小人形
const HEADS = 200;    // 人形画到这么多为止，再多便一形当十人

// 名字里括着的话拆出来：「（编制外）寺监杂职」「太师(虚职)」「石柱宣抚使(正三品袭)·勤王总兵官」→ 正名与注
function parts(name) {
  const notes = [];
  const main = String(name || '').replace(/\s*[（(]([^（()）]*)[)）]\s*/g, (_m, x) => { if (x.trim()) notes.push(x.trim()); return ''; }).trim();
  return main ? { main, note: notes.join('，') } : { main: String(name || '').replace(/[（()）]/g, '').trim(), note: '' };
}
// 官名开头就是本衙门名的，席上省去：「光禄寺少卿」在光禄寺里写「少卿」。省到只剩一个字还说得通的只有「卿」
function short(post, dept) {
  const a = parts(post).main, d = parts(dept).main;
  const rest = d && a.startsWith(d) ? a.slice(d.length).replace(/^[·\s]+/, '') : '';
  return rest.length > 1 || rest === '卿' ? rest : a;
}
// 几席排成几列：每列至多 cap 席，几排匀着分（五席排三加二，不排四加一）
const balance = (n, cap) => Math.ceil(n / Math.max(1, Math.ceil(n / cap)));

// role()：此身份能做什么（screens/desk.js）——任命、廷推、罢免、荫子、荐贤只元首一档有；余者对在任官只列身份相符的（劾奏），灰着写缘由。
// beside()：册子是不是靠右开着、左边放得下人物窗（舆图为家）。放得下，点像便把此人摊在旁边；放不下（书房里册子居中）点像只选这一席，要看人点叶脚的名字
export function createOffices({ root, game, profile, onPerson, role = () => ({ sovereign: true, ro: '' }), beside = () => false }) {
  const O = game.offices;
  let court = 'central';
  let picked = null;           // 选中的衙署路径
  let seat = '';               // 选中的那一席
  let rows = [];               // 左叶目录里的各行：[路径, 元素]
  let seats = new Map();       // 右叶的各席：键 → { el, s }
  let receiptAsk = null;

  const sum = h('small');
  const courts = qianzi(O.COURTS.map(([value, label]) => ({ value, label })), { value: court, onchange: (v) => { court = v; picked = null; seat = ''; renderLeft(); } });
  const deptList = h('div.ce-mu.of-mu');
  // Shared button/tab CSS sets its own display, overriding the browser's
  // default [hidden] rule. Apply the hidden state on these nodes themselves.
  const setVisible = (el, show) => { el.hidden = !show; el.style.display = show ? '' : 'none'; };
  const requestCount = h('small', { role: 'status' });
  setVisible(requestCount,false);
  const readiness = h('small', { role: 'status' });
  const prep = h('div.of-prep', h('button', { type:'button', onclick: checkPreparation }, '核对公库请示'), readiness);
  setVisible(prep,false);
  const acknowledge = h('button.of-ack', { type:'button', onclick: confirmReceipt }, '确认收到实付回执');
  setVisible(acknowledge,false);
  const foot = h('footer.ce-foot.of-foot');
  const bk = ce({ root, id: 'of', label: '职官志', kou: '职官志', tabs: courts, onclose: () => renderRequests(false),
    left: [h('header.ce-head', h('h2', '职官志'), sum), requestCount, acknowledge, deptList, prep] });
  const right = bk.right;

  function prepareHere() {
    return game.perspective?.()?.previewing === false && !game.refereeTrial?.isWorld?.();
  }
  function checkPreparation() {
    if (!bk.opened || !prepareHere()) return;
    const status = O.checkPublicTransferPreparation?.();
    const notes = {
      'no-material':'本位没有可引用的原材料。',
      'no-matter':'本位有材料，但未找到带正式用途和指向的公库事项。',
      'missing-terms':'事项缺明确用途、两库、金额或所属；不能按正文猜。',
      'unverified-material':'事项与原材料、版本或实体两库未能互证。',
      'no-recipient':'尚未核见在任并有对应辖权的承办席。',
      'recipient-matter-unavailable':'原事项尚未证实可由承办人查阅；本人可读或附件公开不算送达。',
      'several-matters':'已有不止一件可能事项，应先明确哪一件。',
      'several-recipients':'有多个可能的承办席，不能代选。',
      'check-ready':'核得一件材料、两库及承办席；这不是送达或付款授权。',
    };
    readiness.textContent = Object.hasOwn(notes,status) ? notes[status] : '当前本位或账册不能核对。';
  }
  function confirmReceipt() {
    if (!bk.opened || !prepareHere() || receiptAsk || acknowledge.hidden) return;
    const token = game.act?.offerOfficeReceiptAcknowledgement?.();
    if (!token) { renderRequests(true); return; }
    const body = h('p', '只告诉原承办人，这张实付回执已经收到。不确认足额或满意，也不会再拨款。');
    const ask = juan({ title:'确认收悉？', width:'30rem', content:body,
      onClosing() { receiptAsk = null; replaceChildren(body); },
      actions:[{label:'确认收悉',onclick:({close})=>{
        if (receiptAsk !== ask || ask.closing || !bk.opened || !prepareHere()) return;
        close('ok');
        if (game.act?.acknowledgeOfficeReceipt?.(token) === 'sent' && bk.opened && prepareHere()) toast('收悉回复已递出。');
      }}] });
    receiptAsk = ask;
  }
  function renderRequests(show) {
    if (receiptAsk) receiptAsk.close('changed');
    setVisible(prep,show && prepareHere());
    readiness.textContent = '';
    const data = show && game.perspective?.()?.previewing === false ? O.ownPublicTransferRequests?.() : null;
    const n = data?.submitted;
    setVisible(acknowledge,show && prepareHere() && data?.canAcknowledge === 1);
    setVisible(requestCount,!!n);
    const replies = data ? [['accepted','受理'],['conditional','有条件'],['deferred','暂缓'],['rejected','退回']]
      .flatMap(([key,label]) => data[key] ? [`${label}${num(data[key])}件`] : []) : [];
    const received = replies.length ? `已收回函：${replies.join('、')}。` : '';
    const paid = data?.paidReceipts ? `其中${num(data.paidReceipts)}件已收可核实付凭据，可能只拨了部分。` : '';
    requestCount.textContent = n ? `本位已提出${num(n)}件公库请示。${received}提出与回函不代表准拨或实付。${paid}` : '';
  }

  // ---------- 左叶：目录 ----------
  function renderLeft() {
    renderRequests(true);
    const ds = O.departments(court, 'all');
    const t = ds.reduce((a, d) => ({ head: a.head + d.total.head, vacant: a.vacant + d.total.vacant }), { head: 0, vacant: 0 });
    replaceChildren(sum, ...[`${num(ds.length)}署`, `员${num(t.head)}`, `缺${num(t.vacant)}`].map((x) => h('span', x)));
    if (!picked || !ds.some((d) => d.path[0] === picked[0])) { picked = ds[0] ? ds[0].path : null; seat = ''; }
    rows = [];
    const kinds = O.groups(court).filter((g) => g.key !== 'all');
    const known = new Set(kinds.map((g) => g.key));
    const rest = ds.filter((d) => !known.has(d.group));
    replaceChildren(deptList, ds.length ? [
      ...kinds.map((g) => section(g.name, g.note, ds.filter((d) => d.group === g.key))),
      section(kinds.length && rest.length ? '其余' : '', '', rest)
    ] : [h('p.ce-unk', '此廷未设衙署')]);
    renderRight();
  }
  function section(name, note, ds) {
    if (!ds.length) return null;
    let head = '';
    return h('section', name ? h('h4', { title: note }, name) : null, ds.map((d) => {
      const { main, note: aside } = parts(d.name);
      const under = !!head && main.startsWith(head + '·');   // 「吏部·考功司」列在「吏部」之下，只写「考功司」
      if (!under) head = main;
      const el = h('button.of-dept' + (under ? '.under' : '') + (picked && d.path[0] === picked[0] ? '.on' : ''),
        { type: 'button', title: [aside, d.desc].filter(Boolean).join('　'), onclick: () => pick(d.path) },
        h('b', under ? main.slice(head.length + 1) : main), h('i'), d.total.vacant ? h('em', `缺${num(d.total.vacant)}`) : h('span', `${num(d.total.head)}员`));
      rows.push([d.path[0], el]);
      return el;
    }));
  }
  function pick(path) {
    picked = path;
    seat = '';
    for (const [i, el] of rows) { if (i === path[0]) el.classList.add('on'); else el.classList.remove('on'); }
    renderRight();
    right.scrollTop = 0;
  }

  // ---------- 右叶：排班 ----------
  function renderRight() {
    const d = picked && O.department(picked);
    seats = new Map();
    if (!d) { replaceChildren(right, h('p.ce-unk', '未择衙署')); return; }
    const { main, note } = parts(d.name);
    const body = deptBody(d);
    const n = [...seats.values()].filter((x) => !x.s.crowd).length;
    replaceChildren(right,
      h('header.of-title', h('h3', main, note ? h('small', note) : null),
        h('p', `员额${num(d.total.head)}`, h('span', `在任${num(d.total.actual)}`), d.total.vacant ? h('em', `缺${num(d.total.vacant)}`) : null)),
      d.desc ? h('p.of-desc', d.desc) : null,
      h('div.of-tu' + (n === 1 && seats.size === 1 ? '.solo' : n <= 6 ? '.few' : n > 12 ? '.many' : ''), body), foot);
    if (!seats.has(seat)) seat = seats.size ? seats.keys().next().value : '';
    select(seat);
  }
  function deptBody(d) {
    const bans = [];   // 品级相同的并作一班；班次照剧本里先后（一署之长写在头里）
    for (const p of d.positions) {
      const rank = p.rank && p.rank !== '—' ? parts(p.rank).main : '';
      let b = bans.find((x) => x.rank === rank);
      if (!b) bans.push(b = { rank, list: [] });
      b.list.push(...slotsOf(p));
    }
    return [
      bans.map((b) => {
        const one = b.list.filter((s) => !s.crowd).length || 1;
        return h('section.of-ban' + (b.rank ? '' : '.bare'), b.rank ? h('span.of-shan', h('b', b.rank)) : null,
          h('div.of-xis' + (b.list.some((s) => s.crowd) ? '.wide' : ''), Object.fromEntries([3, 4, 5, 6, 7].map((cap) => ['--n' + cap, balance(one, cap)])), b.list.map((s) => (s.crowd ? crowdEl(s) : seatEl(s)))));
      }),
      !d.positions.length && !d.subs.length ? h('p.ce-unk', '此署未列职位') : null,
      d.subs.map((s) => h('section.of-sub', h('h4', parts(s.name).main, h('small', `员额${num(s.total.head)}`, s.total.vacant ? h('em', `缺${num(s.total.vacant)}`) : null)),
        s.desc ? h('p.of-desc', s.desc) : null, deptBody(s)))
    ];
  }
  // 一职化作几席：有姓名的一人一席；余下的，少则一席一框，多则合成一群
  function slotsOf(p) {
    const id = p.path.join('.');
    const out = p.holders.map((x) => ({ p, x, key: id + '#' + x.name }));
    if (p.unnamed + p.vacant >= CROWD) out.push({ p, crowd: true, key: id + '#' });
    else {
      for (let i = 0; i < p.unnamed; i++) out.push({ p, blank: true, key: `${id}#?${i}` });
      for (let i = 0; i < p.vacant; i++) out.push({ p, empty: true, key: `${id}#!${i}` });
      if (!out.length) out.push({ p, empty: true, rule: p.byRule, key: id + '#!' });
    }
    return out;
  }
  // 能不能往这一职里放人（编制外的一堆随人而设，内核不认除授）
  const canFill = (p, R = role()) => R.sovereign && !R.ro && !p.dyn;
  const initial = (name) => h('i', [...String(name || '')][0] || '');
  // 榜题：官名里用「·」隔开的各成一行（「首辅·建极殿大学士」）
  const tie = (p) => h('span.of-tie', short(p.name, p.dept).split('·').map((x) => h('span', x)));
  function seatEl(s) {
    const { p, x } = s;
    const R = role();
    const heart = x && (R.sovereign || x.name === R.self) ? x.loyalty : null;   // 忠诚是人心：元首见、本人见，余者不列（所知之律，同列传）
    const el = h('button.of-xi' + (x ? (x.dead ? '.dead' : '') : s.blank ? '.blank' : '.empty'),
      { type: 'button', 'data-person': x ? x.name : null, 'data-hint': x && !beside() ? '点选此席' : null, title: x ? null : p.name, onclick: () => tap(s) },
      tie(p),
      h('span.of-face', x ? (x.portrait ? h('img', { src: x.portrait, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', onerror: (e) => e.target.replaceWith(initial(x.name)) }) : initial(x.name)) : s.blank ? null : h('i', s.rule ? '不除' : '缺'),
        x && p.pending && p.pending.to === x.name ? h('em.new', '新授') : null, x && x.travel ? h('em.way', '赴任') : null),
      h('b', x ? x.name : s.blank ? '姓名未详' : ''),
      x ? h('small', heart == null ? null : h('span' + (heart < 40 ? '.low' : ''), `忠${num(heart)}`), x.party ? h('span', parts(x.party).main) : null) : null);
    seats.set(s.key, { el, s });
    return el;
  }
  function crowdEl(s) {
    const { p } = s;
    const all = p.unnamed + p.vacant, per = all > HEADS ? 10 : 1;
    const men = (n, cls) => Array.from({ length: Math.round(n / per) }, () => h('i' + cls));
    const el = h('button.of-qun', { type: 'button', title: p.name, onclick: () => tap(s) }, tie(p),
      h('span.of-men', men(p.unnamed, ''), men(p.vacant, '.que')),
      h('small', p.unnamed ? h('span', `${p.holders.length ? '另有' : '在任'}${num(p.unnamed)}人，姓名未详`) : null, p.vacant ? h('em', `缺${num(p.vacant)}`) : null, per > 1 ? h('span', '一形当十人') : null));
    seats.set(s.key, { el, s });
    return el;
  }
  // 点一席：选中；有人的，左边放得下就把人物窗摊开；空着的直接择人
  function tap(s) {
    select(s.key);
    if (s.x) { if (beside() && onPerson) onPerson(s.x.name); } else if (s.empty && !s.rule && canFill(s.p)) openPicker(s.p);
  }
  function select(key) {
    seat = key;
    for (const [k, v] of seats) { if (k === key) v.el.classList.add('on'); else v.el.classList.remove('on'); }
    renderFoot(seats.has(key) ? seats.get(key).s : null);
  }

  // ---------- 叶脚：这一席 ----------
  function renderFoot(s) {
    if (!s) { replaceChildren(foot); return; }
    const { p, x } = s;
    const R = role();
    const { main, note } = parts(p.name);
    const sees = x && (R.sovereign || x.name === R.self);
    replaceChildren(foot,
      h('h4', { title: p.duties || null }, main, h('small', [note, p.rank && p.rank !== '—' ? p.rank.replace('(', '（').replace(')', '）') : '', p.head > 1 ? `额${num(p.head)}` : ''].filter(Boolean).join('　'))),
      h('div', actsOf(s, R)),
      p.duties ? h('p.of-duty', p.duties) : null,
      x ? h('p.of-who', h('button', { type: 'button', 'data-person': x.name, onclick: () => onPerson && onPerson(x.name) }, x.name),
        [x.age ? `${num(x.age)}岁` : '', parts(x.party).main, x.location ? (x.travel ? `在${x.location}，赴任途中` : `在${x.location}`) : ''].filter(Boolean).map((t) => h('span', t)),
        [sees ? `忠${num(x.loyalty)}` : '', `智${num(x.int)}`, `政${num(x.adm)}`, `军${num(x.mil)}`].filter(Boolean).map((t) => h('span.n', t)))
        : p.byRule ? h('p', '此职按制不除人，空着不算缺官。') : null,
      p.pending ? h('p.of-pending', h('span', `待下${profile().annals.decree}`), p.pending.line, R.sovereign && !R.ro ? h('button', { type: 'button', onclick: () => run(() => O.undo(p)) }, '撤销') : null) : null);
  }
  function actsOf(s, R) {
    const { p, x } = s;
    const b = (label, onclick, o = {}) => (R.ro ? yapaiOff(label, R.ro) : h('button.q-yapai' + (o.cls || ''), { type: 'button', title: o.title, onclick }, label));
    if (!R.sovereign) return x && x.name !== R.self ? ((R.acts && R.acts.office) || []).map(([label, note]) => yapaiOff(label, R.off, { note })) : [];
    // 一职多人的，内核改换只认头一位；编制外的不能除授
    const seatable = !p.dyn && !s.rule && (!x || x === p.holders[0]);
    return [
      seatable ? b(x ? '改换' : '任命', () => openPicker(p, x), { cls: x ? '' : '.main' }) : null,
      seatable && p.level <= 6 ? b('廷推', () => openTingtui(p)) : null,
      x ? b('罢免', () => run(() => O.dismiss(p, x.name))) : null,
      x ? b('弹劾', () => openImpeach(p, x.name), { cls: '.danger' }) : null,
      x && p.level <= 6 ? b('荫子', () => run(() => O.menyin(x.name)), { title: '三品以上荫一子入仕（候选）' }) : null,
      x && p.level <= 8 ? b('荐贤', () => run(() => O.jianbi(x.name)), { title: '五品以上荐一布衣贤才（候选）' }) : null
    ];
  }
  function run(f) {
    try { f(); } catch (e) { toast(e.message); }
    renderLeft();
  }

  // ---------- 任命择人 ----------
  // old：要换下的那一位；不给就是补空席。本职另有在任者时，内核一授便把那人换下，所以补空席只录入议事清册，下旨方定
  function openPicker(p, old = null) {
    const listed = !old && p.holders.length > 0;
    let data;
    try { data = O.candidates(p); } catch (e) { toast(e.message); return; }
    let filter = 'all', q = '';
    const list = h('div.of-cands');
    const need = data.need;
    const draw = () => {
      const rows = data.list.filter((c) => (filter === 'all' || c.tags.includes(filter)) && (!q || `${c.name}${c.title}${c.party}${c.location}`.includes(q))).slice(0, 80);
      replaceChildren(list, rows.length ? rows.map((c) => h('button.of-cand', { type: 'button', onclick: () => choose(c) },
        h('span.medal' + (c.top ? '.m' + c.top : ''), c.top ? ['', '甲', '乙', '丙'][c.top] : ''),
        h('span.who', h('b', c.name), h('small', [c.title || '无官', c.age ? `${num(c.age)}岁` : '', c.location].filter(Boolean).join(' · '))),
        h('span.match', h('i', { style: { width: `${c.match}%` } }), h('small', `胜任${num(c.match)}`)),
        h('span.stats', `忠${num(c.loyalty)} 智${num(c.int)} 政${num(c.adm)} 军${num(c.mil)}`),
        h('span.tags', c.tags.map((t) => h('em', TAGS[t] || t)), c.warnings.map((t) => h('em.warn', t)), c.travelDays ? h('em', `赴任约${num(c.travelDays)}日`) : null)))
        : [h('p.ce-unk', '无人合此')]);
    };
    const search = h('input.ce-search', { type: 'search', placeholder: '检人名、官职、党派、地点', oninput: () => { q = search.value.trim(); draw(); } });
    const fq = qianzi(FILTERS.map(([value, label]) => ({ value, label })), { value: 'all', onchange: (v) => { filter = v; draw(); } });
    let j = null;
    const choose = (c) => {
      if (listed) { j.close('ok'); run(() => O.nominate(p, c.name)); return; }
      const go = (mode) => { j.close('ok'); run(() => O.appoint(p, c.name, mode)); };
      if (c.holdsPost && c.holdsPost !== p.name) {
        const k = juan({ title: '一身两职', note: c.name, width: '28rem', content: h('div.au-pick',
          h('p.of-ask', `${c.name}现任${c.holdsPost}，新授${p.dept}${p.name}。`),
          h('button.au-pick-row', { type: 'button', onclick: () => { k.close('ok'); go('resign'); } }, h('b', '辞旧就新'), h('small', `免去原职${c.holdsPost}，全力赴任新职`)),
          h('button.au-pick-row', { type: 'button', onclick: () => { k.close('ok'); go('concurrent'); } }, h('b', '兼任两职'), h('small', '原职依旧，新职兼管；精力分散，效率打折'))) });
        return;
      }
      go('resign');
    };
    draw();
    j = juan({
      title: old ? '改换' : '任命', note: `${p.dept}·${p.name}`, width: '56rem', height: 'min(42rem, 86vh)',
      content: h('div.of-picker',
        listed ? h('p.of-need', `此职已有${p.holders.map((x) => x.name).join('、')}在任，补这一席先录入议事清册，下旨方定。`) : null,
        h('p.of-need', [need.label, need.primary ? `主${need.primary}` : '', need.secondary ? `次${need.secondary}` : '', need.loyalty ? `忠诚须${num(need.loyalty)}` : ''].filter(Boolean).join('　·　')),
        h('div.of-ptools', search, fq), list)
    });
  }
  function openTingtui(p) {
    const list = O.tingtui(p);
    const j = juan({
      title: '廷推', note: `${p.dept}·${p.name}${p.rank ? '（' + p.rank + '）' : ''}`, width: '34rem',
      content: list.length ? h('div.au-pick', h('p.of-ask', '在京四品以上诸臣各举一人；点所举者录入议事清册，下旨方定。'),
        list.map((c, i) => h('button.au-pick-row' + (i === 0 ? '.top' : ''), { type: 'button', onclick: () => { j.close('ok'); run(() => O.nominate(p, c.name)); } },
          h('b', c.name, h('small', ` ${c.title}`)), h('small', `${num(c.votes)}票 · ${c.from.join('、')}　智${num(c.int)} 政${num(c.adm)} 军${num(c.mil)}`))))
        : h('p.of-ask', '无合适人选。')
    });
  }
  function openImpeach(p, name) {
    const odds = O.impeachOdds(name);
    juan({
      title: '弹劾', note: `${name}·${p.dept}${p.name}`, width: '30rem',
      content: h('div.of-impeach', h('p', `预计成算 ${num(odds)}%（${odds >= 60 ? '易下' : odds >= 35 ? '可试' : '难图'}）`),
        h('p.of-ask', `弹章并入${profile().annals.decree}，本回合推演判定成败：成则其职空出待补；败则威望受损，被劾者怀恨。`)),
      actions: [{ label: '递上弹章', onclick: ({ close }) => { close('ok'); run(() => O.impeach(p, name)); } }]
    });
  }

  // ---------- 开合 ----------
  // show(衙署名)：翻到那一署（各廷各组里找同名的；通用一套「所掌」翻本衙门用）
  function show(dept) {
    if (dept) {
      const all = O.COURTS.flatMap(([k]) => { try { return O.departments(k, 'all').map((d) => ({ k, d })); } catch (_e) { return []; } });
      const hit = all.find(({ d }) => d.name === dept) || all.find(({ d }) => d.name.startsWith(dept) || dept.endsWith(d.name));   // 有同名的先取同名：「翰林院」不落到「翰林院·詹事府」
      if (hit) { court = hit.k; picked = hit.d.path; seat = ''; courts.setValue(court); }
    }
    renderLeft();
    right.scrollTop = 0;
    bk.open();
    const row = dept && picked && rows.find(([i]) => i === picked[0]);
    if (row) row[1].scrollIntoView?.({ block: 'center' });
  }
  game.on('game:changed', (x) => { if (bk.opened && (!x || x.what !== 'office')) renderLeft(); });
  game.on('view:changed', () => renderRequests(bk.opened));
  game.on('game:entered', () => renderRequests(false));
  game.on('game:left', () => renderRequests(false));
  return { show, hide: bk.close, get opened() { return bk.opened; } };
}
