// 军：军籍册。左叶是名册，一军一行：行首就是舆图上那面旌（主将之姓；缺帅的写番号首字、褪色），底下写主将与驻地，行末记兵数与告急、欠饷、在途。
//   三样排法：照兵种、照道里（名写在纸边，管着底下几行）、照多寡；上头「告急几支」几个词点一下只看那几支。
// 右叶是所选一军：主将之像，营阵图（yingzhen.js）与编伍，临阵可当几人、最欠哪一样，月支与旧欠，器械、军情、军令；地脚是能下的处置。
// 补饷先摊开看欠哪几样、出自哪个库、清了军心回多少；易将是人选横卷；移防能在舆图上点就在图上点，不能的按地名择。
// 「战事」一卷：正在交锋的、各处民变（墨旗）、战录。经 game.army（adapter/army.js）。
// 通用一套（非元首坐下）只看所统之兵：scope() 交回统帅名，诸军只列其人所统，册题写「所统」（所知之律：他军之数非其所能知）。
import { h, soft, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num, numText, numeralStyle, roundSig, cheng } from '../core/numerals.js';
import { seeker } from '../core/hanzi.js';
import { ce, qianzi, quanxuan, jing, juan, renxuan, tierOf, xiang, pin, tiao, yapaiOff } from '../kit/index.js';
import { markOf, shortCount } from './mapmarks.js';
import { yingzhen, campOf, orderOf } from './yingzhen.js';

const toast = (text) => bus.emit('kernel:toast', { text });
const amt = (v) => num(roundSig(Math.abs(v || 0), 3));
// 一军详情须能当场加总，避免约数把分队的尾数抹掉
const people = (n) => (numeralStyle() === 'arabic' ? String(n) : num(n));
const TABS = [['armies', '诸军'], ['war', '战事']].map(([value, label]) => ({ value, label }));
const SORTS = [['type', '兵种'], ['circuit', '道里'], ['men', '多寡']].map(([value, label]) => ({ value, label }));
const SIFTS = [['hot', '告急', (r) => r.hot], ['arrears', '欠饷', (r) => r.arrears], ['march', '在途', (r) => r.march]];
// 最欠哪一样，补足了怎么说
const LACK = { 训练: '最欠操练，练足', 士气: '最欠士气，鼓足', 补给: '最欠粮草，供足', 器械: '最欠器械，修缮齐整', 主将: '最欠主将，得一良将' };
const more = (v) => (v >= 1 ? '一倍有余' : cheng(v));
// 番号里括着的话拆出来作小注：「步兵(长矛刀牌)」
const parts = (name) => { const notes = []; const main = name.replace(/\s*[（(]([^）)]*)[）)]/g, (_m, x) => { notes.push(x); return ''; }).trim(); return main ? { main, note: notes.join('，') } : { main: name, note: '' }; };
// 与舆图上同一面旌；big 卷首与中军的大一号
const flagOf = (r, big = false) => jing({ mark: r.band ? '寇' : markOf(r), tier: tierOf(r.soldiers), cls: [big && 'big', r.band && 'band', r.naval && 'navy', r.vacant && 'vacant', r.hot && 'hot'].filter(Boolean).join(' ') });
const dotted = (k, v, cls = '') => h('p' + cls, h('span', k), h('i'), h('b', v));
// 月支由谁承付
function payer({ rows, self, account }) {
  if (self) return '屯田自给，不领月饷';
  if (!rows.length) return '月支未录';
  const by = account ? `（${account}）` : '', names = (test) => rows.filter(test).map((r) => r.label).join('、');
  if (rows.every((r) => r.local >= 1)) return `由地方支给${by}`;
  if (rows.every((r) => r.local <= 0)) return `由国库支给${by}`;
  if (rows.every((r) => r.local >= 1 || r.local <= 0)) return `${names((r) => r.local <= 0)}由国库支给，${names((r) => r.local >= 1)}由地方支给${by}`;
  return `地方出${cheng(rows.find((r) => r.local > 0).local)}，余由国库支给${by}`;
}
// 书里的一幅插图：竖题在右，竖注在左
const plate = (title, sub, notes, picture) => h('figure.ar-tu', h('h4', title, h('small', sub)), picture, h('figcaption', notes.filter(Boolean).map((t) => h('span', t))));
const goods = (rows) => rows.map((r) => `${r.label}${amt(r.amount)}${r.unit}`).join('、');

// role()：此身份能做什么（screens/desk.js）——核饷、补饷、整训、调防、易将、付廷议只元首一档有；统兵之人对本部只列身份相符的，灰着写缘由
// locate(驻地)：册页靠右、舆图露着时，点一支军镜头即飞到其驻地（照 CK3 军队列表点一支即看其所在）；不给或返回假则不飞
// pickOnMap(军)：移防时先问能不能在舆图上点选去处（逐块行军的剧本、舆图露着时由书案接手，返回真）；不能就按地名择
export function createArmy({ root, game, onCourt, onFiscal, onPerson, scope = () => null, role = () => ({ sovereign: true, ro: '' }), locate = null, pickOnMap = null }) {
  const A = game.army;
  let tab = 'armies', sort = 'type', sift = '', q = '';
  let sel = '', drawn = '', war = '';
  let R = null, rows = [];          // 名册此刻的数与各行：[军, 元素]

  const tabs = qianzi(TABS, { value: tab, onchange: (v) => { tab = v; render(); } });
  const note = h('small', '军籍'), sum = h('p.ar-sum'), list = h('div.ce-mu.ar-mu');
  const search = h('input.ce-search', { type: 'search', placeholder: '检军、人、地', title: '军名、主将、驻地、兵种都认', oninput: () => { q = search.value; renderList(); } });
  const sorts = quanxuan(SORTS, { value: sort, label: '排法', onchange: (v) => { sort = v; renderList(); } });
  const tools = h('div.ar-tools', search, sorts);
  const bk = ce({ root, id: 'ar', label: '军籍册', kou: '军籍', tabs, left: [h('header.ce-head', h('h2', '军务'), note), sum, tools, list] });
  const right = bk.right;

  function run(f) { try { return f(); } catch (e) { toast(e.message); return null; } }
  // 所统口径：只留此人所统诸军，合计照留下的重算
  function scoped(all) {
    const who = scope();
    note.textContent = who ? '所统' : '军籍';
    if (!who) return all;
    const groups = all.groups.map((g) => ({ ...g, rows: g.rows.filter((r) => r.commander === who) })).filter((g) => g.rows.length);
    const mine = groups.flatMap((g) => g.rows);
    return { groups, count: mine.length, total: mine.reduce((s, r) => s + r.soldiers, 0) };
  }
  function render() {
    R = scoped(A.roster());
    const all = R.groups.flatMap((g) => g.rows);
    tools.hidden = tab === 'war' || all.length < 5;   // 三五支一眼看得完，用不着检索与排法
    if (tools.hidden) q = search.value = '';
    if (tab === 'war') return renderWar();
    if (sift && !all.some(SIFTS.find(([k]) => k === sift)[2])) sift = '';
    const lost = !all.some((r) => r.key === sel);     // 头一回翻开、看着的那支没了：有告急的看告急的；筛着的，看列出来的头一支
    if (lost) sel = (all.find((r) => r.hot) || all[0] || {}).key || '';
    renderList();
    if (lost && sift && rows.length) { sel = rows[0][0].key; mark(); }
    renderArmy();
  }

  // ---------- 左叶：名册 ----------
  function renderList() {
    const all = R.groups.flatMap((g) => g.rows), hit = seeker(q), kind = new Map(R.groups.flatMap((g) => g.rows.map((r) => [r.key, g.type])));
    const keep = (r) => (!sift || SIFTS.find(([k]) => k === sift)[2](r)) && hit(r.name, r.commander, r.location, kind.get(r.key));
    replaceChildren(sum, `在册${num(R.count)}支，兵${amt(R.total)}。`, h('span', SIFTS.map(([k, label, test]) => {
      const n = all.filter(test).length;
      return n ? h('button' + (sift === k ? '.on' : '') + '.' + k, { type: 'button', 'aria-pressed': String(sift === k), title: sift === k ? '再点一下，全都列出' : `只看${label}的`, onclick: () => { sift = sift === k ? '' : k; renderList(); } }, `${label}${num(n)}`) : null;
    })));
    rows = [];
    const byMen = (l) => [...l].sort((a, b) => b.soldiers - a.soldiers);
    const groups = (sort === 'men' ? [['', byMen(all)]] : sort === 'circuit' ? circuits(all) : R.groups.map((g) => [g.type, g.rows])).map(([name, l]) => [name, l.filter(keep)]).filter(([, l]) => l.length);
    replaceChildren(list, groups.length ? groups.map(([name, l]) => h('section.ar-dui' + (name ? '' : '.bare'), name ? h('h4', { title: `${name}　${num(l.length)}支` }, h('span', name)) : null, h('div', l.map(rowOf))))
      : h('p.ce-unk', all.length ? '没有合此的' : scope() ? '麾下无兵' : '本朝无兵在册'));
    mark();
  }
  const rowOf = (r) => {
    const el = h('button.ar-jun', { type: 'button', onclick: () => pick(r) }, flagOf(r), h('b', soft(r.name)), h('em', shortCount(r.soldiers)),
      h('span', r.vacant ? h('u', '缺帅') : soft(r.commander), r.site && r.site.dispersed ? ' · 散驻' : r.location ? [' · ', soft(r.location)] : ''),
      h('small', r.hot ? h('u', '急') : null, r.arrears ? h('i', `欠${num(r.arrears)}月`) : null, r.march ? h('i.go', '在途') : null));
    rows.push([r, el]);
    return el;
  };
  const mark = () => rows.forEach(([r, el]) => { el.classList.toggle('on', r.key === sel); el.setAttribute('aria-current', String(r.key === sel)); });
  function pick(r) { sel = r.key; mark(); renderArmy(); if (locate && r.location) locate(r.location); }
  // 照道里：驻地落在哪一路就归哪一路，多的在前；散驻的、认不出的归在末尾
  function circuits(all) {
    const F = game.fangzhi;
    if (!F || !F.circuitsOf) return [['', all]];
    if (!F.circuitsReady()) { F.ensureCircuits().then(() => { if (bk.opened && tab === 'armies' && sort === 'circuit') renderList(); }, () => {}); return [['', all]]; }
    const at = (r) => (r.site && r.site.ids[0]) || '';
    const of = run(() => F.circuitsOf([...new Set(all.map(at).filter(Boolean))])) || new Map();
    const by = new Map();
    for (const r of all) {
      const c = of.get(at(r)), name = c ? c.label.replace(/[（(].*$/, '') : r.site && r.site.dispersed ? '散驻' : '未详';
      if (!by.has(name)) by.set(name, []);
      by.get(name).push(r);
    }
    const last = (name) => (name === '散驻' || name === '未详' ? 1 : 0);
    return [...by].sort((a, b) => last(a[0]) - last(b[0]) || b[1].length - a[1].length);
  }

  // ---------- 右叶：一军 ----------
  function renderArmy() {
    const fresh = drawn !== sel;
    const d = sel ? run(() => A.detail(sel)) : null;
    drawn = d ? sel : '';
    if (!d) { replaceChildren(right, h('div.ce-none', h('b', scope() ? '麾下无兵' : '无军在册'))); return; }
    const all = scope() ? { sovereign: false } : role(), can = all.sovereign && d.own;
    const loose = !!(d.site && d.site.dispersed);
    replaceChildren(right, head(d, can && !all.ro, loose), fight(d, can, all.ro), camp(d, loose, fresh), purse(d),
      d.equipment.condition || d.equipment.list.length ? h('section', h('h4', '器械', d.equipment.condition ? h('small', numText(d.equipment.condition)) : null),
        d.equipment.list.length ? h('div.ar-dots', d.equipment.list.map((e) => dotted(e.name, [e.count ? amt(e.count) : '', e.condition].filter(Boolean).join('　') || '在册'))) : null) : null,
      d.desc ? h('section', h('h4', '军情'), h('p.ar-wen', d.desc)) : null,
      d.command ? h('section', h('h4', '军令'), h('p.ar-wen', d.command)) : null,
      actions(d));
    if (fresh) right.scrollTop = 0;
  }
  function head(d, can, loose) {
    const p = d.lead, dead = d.commanderState === 'dead';
    const why = [d.routed ? '此军已溃' : '', ...d.alarms, d.march && d.march.blocked ? `为${d.march.blocked.army}所阻，停在${d.march.blocked.at}外` : '', d.arrears ? `欠饷${num(d.arrears)}月` : '',
      dead ? `主将${p ? p.name : d.commander}已殁` : d.vacant ? '主将出缺' : ''].filter(Boolean);
    const basis = A.rollBasis(d.key), says = d.commander.replace(/^[（(](.*)[）)]$/, '$1');
    // 衔短的写在榜题上，长的榜题只写「主将」、衔写进正文
    const title = d.commanderTitle && d.commanderTitle !== d.commander ? d.commanderTitle : p ? p.title : '', brief = title.length <= 6;
    // 主将：点像看此人；出缺的一方虚框，点它择将
    const lead = d.vacant && !p ? h('button.q-xiang' + (can ? '' : '.idle'), { type: 'button', disabled: !can, title: can ? '择将' : '主将出缺', onclick: () => pickCommander(d) }, xiang({ tie: ['主将'], empty: '缺' }))
      : h('button.q-xiang' + (dead ? '.dead' : ''), { type: 'button', ...(p ? { 'data-person': p.name, 'data-hint': '点开看此人', onclick: () => onPerson && onPerson(p.name) } : { disabled: true }) },
        xiang(p ? { name: p.name, portrait: p.portrait, tie: [brief && title || '主将'], seal: dead ? '已殁' : '' } : { tie: ['主将'], blank: true }),
        h('b', p ? p.name : says), p ? h('small', `武${num(p.mil)} 智${num(p.intel)}`) : null);
    const word = d.vacant && !p ? d.commanderTitle.replace(/[（(]空?缺[）)]/, '') : p ? [says !== p.name && says !== title ? says : '', brief ? '' : title].filter(Boolean).join('，') : '';
    return h('header.ar-tou', flagOf(d, true),
      h('div', h('h3', soft(d.name)), h('p', `${d.type} · ${basis === 'reported' ? '据奏' : basis === 'revealed' ? '点验' : ''}${people(d.soldiers)}人 · `, loose ? '散在各地' : d.location ? ['驻', soft(d.location)] : '驻地未置'),
        h('p', d.march ? `行军：趋${d.march.to || '某地'}，${d.march.days != null ? `还须${num(d.march.days)}日` : `余${num(Math.max(0, d.march.total - d.march.progress))}回合`}` : soft(numText(d.activity))),
        word ? h('p', d.vacant && !p ? `额设${word}` : `主将：${word}`) : null,
        why.length ? h('p.hot', `${why.join('，')}。`) : null),
      lead);
  }
  // 营阵与编伍：指着底下一行，图上那几枚印亮着、别的淡去；指着印也一样
  function camp(d, loose, fresh) {
    if (!d.units.length) return null;
    const o = orderOf(d), per = campOf(d.units, d.soldiers).per;
    const box = h('section.ar-ying' + (fresh ? '.fresh' : ''),
      plate('营阵图', loose && !d.routed ? '散在各地' : `行伍${o.word}`, [`一印当${num(per)}人`, d.reported ? '照奏报之数' : ''],
        yingzhen({ units: d.units, men: d.soldiers, key: d.key, training: d.training, morale: d.morale, routed: d.routed, loose: loose || d.routed, flag: flagOf(d, true) })),
      h('div.ar-wu', d.units.map((u, i) => {
        const { main, note: small } = parts(u.name), men = u.sizes.reduce((s, n) => s + n, 0);
        // 尾队可能并入前队，一千人与一千一百人不能合写成两队各一千
        const sizes = new Map();
        for (const n of u.sizes) sizes.set(n, (sizes.get(n) || 0) + 1);
        return tiao(h('p', { dataset: { i } }, h('i.zhen-zi.' + u.rank + (u.mark === '水' ? '.water' : '') + (u.elite ? '.elite' : ''), u.mark), h('span', main, small ? h('small', small) : null), h('i'), h('b', people(men)), h('em', `${num(u.sizes.length)}队`)),
          { title: u.name, text: `${u.tac}${u.elite ? '，精锐' : ''}　历练${num(u.vet)}\n${[...sizes].map(([n, c]) => (c > 1 ? `${num(c)}队各${num(n)}人` : `一队${num(n)}人`)).join('，')}` });
      })));
    const lit = (i) => { for (const el of box.querySelectorAll('[data-i]')) el.classList.toggle('dim', i != null && el.dataset.i !== i); };
    box.addEventListener('pointerover', (e) => { const el = e.target.closest?.('[data-i]'); lit(el ? el.dataset.i : null); });
    box.addEventListener('pointerleave', () => lit(null));
    return box;
  }
  function fight(d, can, ro) {
    const fit = Math.round(d.soldiers * d.strength.ratio), lack = d.strength.lack;
    const six = [['士气', d.morale, d.morale < 45], ['训练', d.training, d.training < 35], ['忠诚', d.loyalty, d.loyalty < 40], ['控制', d.control, d.control < 40], ['补给', d.supply, d.supply < 35], ['兵变', d.mutiny, d.mutiny >= 55]];
    return h('section', h('h4', '临阵', d.quality ? h('small', numText(d.quality)) : null),
      h('div.ar-six', six.map(([label, v, bad]) => { const el = pin(label, v, { text: num(Math.round(v)) }); if (bad) el.classList.add('bad'); return el; })),
      fit ? h('p.ar-wen', `${people(d.soldiers)}人，临阵可当`, h('b', `${num(roundSig(fit, 2))}人`), '。', lack ? `${LACK[lack.key]}可添${more(lack.gain)}。` : '') : null,
      can ? h('p.ar-wen.ar-yu', '若接战：', ro ? h('b', A.STANCES.find(([v]) => v === d.stance)[1])
        : quanxuan(A.STANCES.map(([value, label, title]) => ({ value, label, title })), { value: d.stance, label: '若接战', onchange: (v) => run(() => A.setStance(d.key, v)) })) : null);
  }
  const purse = (d) => h('section', h('h4', '饷给', h('small', payer(d.pay))),
    d.pay.rows.length || d.owed.length || d.arrears ? h('div.ar-dots', !d.pay.self && d.pay.rows.map((r) => dotted(`月支${r.label}`, amt(r.amount) + r.unit)),
      d.arrears ? dotted(`旧欠${num(d.arrears)}月`, goods(d.owed) || '屯粮未足', '.hot') : null) : null);

  // ---------- 处置 ----------
  function actions(d) {
    const can = role();
    if (!can.sovereign) {
      const own = d.commander === can.self ? (can.acts.army || []).filter(([label]) => label !== '具详请饷' || d.arrears) : [];
      return own.length ? h('footer.ce-foot', h('h4', '处置'), h('div', own.map(([label, text]) => yapaiOff(label, can.off, { note: text })))) : null;
    }
    const act = (label, title, f) => (can.ro ? yapaiOff(label, can.ro) : h('button.q-yapai', { type: 'button', title, onclick: f }, label));
    const go = (f) => () => { const r = run(f); if (typeof r === 'string' && r) toast(r); render(); };
    return h('footer.ce-foot', h('h4', '处置'), h('div',
      act('核饷点验', '点验名册，掀出实额', () => inspect(d)),
      d.arrears ? act('补饷', `欠饷${num(d.arrears)}月，看清了再付`, () => settle(d)) : null,
      act('整训', '拟入议事清册', go(() => A.train(d.key))),
      run(() => A.marchable(d.key)) ? act('移防', '下军令移防，沿途行军', () => { if (!(pickOnMap && pickOnMap(d))) marchTo(d); }) : act('调防', '拟入议事清册', go(() => A.redeploy(d.key))),
      d.own ? act('易将', '择人代统此军', () => pickCommander(d)) : null,
      onCourt ? act('付廷议', '以此军军务为题开朝议', () => { const t = run(() => A.courtTopic(d.key)); if (t) { bk.close(); onCourt(t); } }) : null));
  }
  // 核饷：失真层开着则当场掀出实额、留在本册；没开就去度支册看饷
  function inspect(d) {
    const r = run(() => A.inspect(d.key));
    if (!r) return;
    if (r.revealed) { toast(r.text); render(); return; }
    if (onFiscal) { bk.close(); onFiscal(); }
  }
  // 补饷：欠哪几样，出自哪个库，付了库里还剩多少，军心回多少
  function settle(d) {
    const o = run(() => A.arrearsOf(d.key));
    if (!o) return;
    if (o.off || !o.rows.length) { toast(`${d.name}：${o.off || '所欠无从查考'}`); return; }
    juan({
      title: '补饷', note: d.name, width: 'max(36rem, 470px)',
      content: h('div.ar-bu', h('p', `欠饷${num(o.months)}月${o.guess ? '，照月支估得' : ''}，由${[...new Set(o.rows.map((r) => r.store))].join('、')}代补。`),
        h('div.ar-zhang', h('p', h('i'), h('i', '旧欠'), h('i', '库存'), h('i', '付后')),
          o.rows.map((r) => h('p' + (r.have < r.owe ? '.hot' : ''), h('span', r.label, h('small', r.unit)), h('b', amt(r.owe)), h('b', amt(r.have)), h('b', r.have < r.owe ? '不足' : amt(r.have - r.owe))))),
        h('p', o.empty ? '库中空虚，一文也付不出。' : o.full ? `清讫之后：士气添${num(o.heals.morale)}，忠诚添${num(o.heals.loyalty)}，兵变之险减${num(o.heals.mutiny)}。` : '库存不足，有多少付多少，余下的仍记作旧欠；补清几月，军心便回几月。')),
      actions: o.empty ? [] : [{ label: o.full ? '实付' : '先付所有', onclick: ({ close }) => { close('ok'); run(() => A.settle(d.key)); render(); } }]
    });
  }
  // 移防：按地名择去处（可检可填），下确定性军令。写的字恰是一处、或只剩一处合得上，就算认定；册里没有的照写
  function marchTo(d) {
    const names = run(() => A.destinations()) || [];
    let to = '';
    const inp = h('input.ce-search', { type: 'search', placeholder: '去处之名', 'aria-label': '移防去处', oninput: () => draw() });
    const places = h('div.ar-di');
    const line = h('p', `现驻${d.location || '不明'}。`);
    const draw = () => {
      const text = inp.value.trim(), hit = seeker(text), some = names.filter((n) => hit(n));
      to = !text || names.includes(text) ? text : some.length > 1 ? '' : some[0] || text;
      replaceChildren(places, some.length ? some.slice(0, 80).map((n) => h('button' + (n === to ? '.on' : ''), { type: 'button', onclick: () => { inp.value = n; draw(); } }, h('span', n))) : h('p.ce-unk', '舆地册里没有此地，仍可照写下令'));
      line.textContent = `现驻${d.location || '不明'}${to ? `，移防${to}` : ''}。`;
    };
    draw();
    const j = juan({ title: '移防', note: d.name, width: '34rem', content: h('div.ar-bu', line, inp, places),
      actions: [{ label: '发军令', onclick: ({ close }) => { if (!to && inp.value.trim()) return toast('合得上的不止一处，点定一处'); const r = run(() => A.march(d.key, to)); if (r) { toast(r); close('ok'); render(); } } }] });
    setTimeout(() => inp.focus(), 60);
    return j;
  }
  // 易将：人选横卷
  function pickCommander(d) {
    const all = run(() => A.candidates(d.key)) || [];
    if (!all.length) { toast('暂无可调遣的在世将才'); return; }
    const fit = (ratio) => num(roundSig(Math.round(d.soldiers * ratio), 2));
    renxuan({
      title: '易将', note: d.name, hint: '点选圈定',
      lots: [{ value: 'mil', label: '武略' }, { value: 'intel', label: '智略' }, { value: 'free', label: '未领兵', title: '眼下不统别军的' }],
      view: (lot, text) => {
        const hit = seeker(text), l = all.filter((c) => (lot !== 'free' || !c.now.length) && hit(c.name, c.title, c.location));
        if (lot === 'intel') l.sort((a, b) => b.intel - a.intel);
        return { lead: d.vacant ? '此军无人统御，得人即可理事。' : `现由${d.lead ? d.lead.name : d.commander}统御。`,
          people: l.map((c) => ({ ...c, tie: c.now.length ? ['统兵'] : [], sub: c.title || (c.same ? '' : c.faction || '无属'), lines: [['武', c.mil], ['智', c.intel]], notes: c.now.length ? [[`现统${c.now[0]}${c.now.length > 1 ? `等${num(c.now.length)}军` : ''}`]] : c.location ? [[`在${c.location}`]] : [] })) };
      },
      say: (c) => ({
        line: ['以', h('b', c.name), `统${d.name}`],
        notes: [d.strength.ratio && c.ratio ? [fit(c.ratio) === fit(d.strength.ratio) ? `换将后临阵仍约当${fit(c.ratio)}人` : `临阵可当${fit(d.strength.ratio)}人，换将后${fit(c.ratio)}人`, c.ratio < d.strength.ratio && fit(c.ratio) !== fit(d.strength.ratio)] : null, c.now.length ? [`仍兼统${c.now.join('、')}`] : null,
          [d.relayed ? '此军须经交接：任命发出，候其回报才算数' : '换将当场生效，军中忠诚减十', !d.relayed && !d.vacant]].filter(Boolean),
        acts: [{ label: '拜将', main: true, run: () => { run(() => A.appoint(d.key, c.name)); render(); } }]
      })
    });
  }

  // ---------- 战事 ----------
  function renderWar() {
    const B = run(() => A.battles()) || { active: [], history: [] }, bands = run(() => A.rebels()) || [];
    const all = [...B.active.map((b, i) => ({ id: 'b' + (b.id || i), b })), ...bands.map((r) => ({ id: 'r' + r.id, r }))];
    if (!all.some((x) => x.id === war)) war = '';
    rows = [];
    drawn = '';
    replaceChildren(sum, all.length ? [B.active.length ? `交锋${num(B.active.length)}处。` : '', bands.length ? `民变${num(bands.length)}股，众${amt(bands.reduce((s, r) => s + r.followers, 0))}。` : ''] : '四境无警。');
    const row = (x, flag, ...kids) => { const el = h('button.ar-jun', { type: 'button', onclick: () => { war = war === x.id ? '' : x.id; renderWar(); const at = x.r ? x.r.region : x.b.location; if (war && locate && at) locate(at); }, 'aria-current': String(war === x.id) }, flag, kids); if (war === x.id) el.classList.add('on'); return el; };
    const part = (name, l) => (l.length ? h('section.ar-dui', h('h4', h('span', name)), h('div', l)) : null);
    replaceChildren(list,
      part('交锋', all.filter((x) => x.b).map((x) => row(x, h('i.ar-zhan', '战'), h('b', `${x.b.attacker} 对 ${x.b.defender}`), h('em'), h('span', [x.b.location, x.b.phase].filter(Boolean).join(' · '))))),
      part('民变', all.filter((x) => x.r).map((x) => row(x, flagOf({ band: true, soldiers: x.r.followers }), h('b', x.r.leader), h('em', shortCount(x.r.followers)), h('span', x.r.place), h('small', x.r.routed ? '已溃' : '')))));
    const on = all.find((x) => x.id === war);
    replaceChildren(right, on && on.r ? band(on.r) : on ? h('header.ar-tou', h('i.ar-zhan.big', '战'), h('div', h('h3', h('span', on.b.attacker), h('small', '对'), h('span', on.b.defender)), h('p', [on.b.location, on.b.phase].filter(Boolean).join(' · ')))) : null,
      B.history.length ? h('section', h('h4', '战录', h('small', '新者在前')), h('ol.ar-lu', B.history.map((r) => h('li', h('small', r.when), h('span', `${r.attacker}攻${r.defender}${r.location ? `于${r.location}` : ''}`, r.winner ? ['，', h('b', `${r.winner}胜`)] : ''),
        r.attackerLoss || r.defenderLoss ? h('small', `折损：攻${amt(r.attackerLoss)}，守${amt(r.defenderLoss)}`) : null))))
        : on ? null : h('div.ce-none', h('b', all.length ? '尚无战录' : '四境无警'), h('small', '两军交锋之后，攻守、胜负与折损逐条记在此处')));
  }
  const band = (r) => [
    h('header.ar-tou', flagOf({ band: true, soldiers: r.followers }, true), h('div', h('h3', r.leader), h('p', `民变 · 聚众${people(r.followers)}人 · 在${r.place}`),
      r.army ? h('p', `能战的${people(r.soldiers)}人，号${r.army}`) : null, r.routed ? h('p.hot', '其军已溃。') : null)),
    r.followers ? h('section.ar-ying', plate('啸聚图', r.routed ? '其军已溃' : '不成营伍', [`一印当${num(campOf([{ mark: '众', rank: 'aux', sizes: [r.followers] }], r.followers).per)}人`],
      yingzhen({ units: [...(r.soldiers ? [{ mark: '兵', rank: 'horse', sizes: [r.soldiers] }] : []), { mark: '众', rank: 'aux', sizes: [Math.max(1, r.followers - r.soldiers)] }], men: r.followers, key: r.id, training: 40, morale: 40, routed: r.routed, loose: true, flag: flagOf({ band: true, soldiers: r.followers }, true) }))) : null,
    r.since || r.cause ? h('section', h('h4', '始末'), h('p.ar-wen', [r.since ? `起于${r.since}` : '', r.cause ? `起因${r.cause}` : ''].filter(Boolean).join('，'), '。或剿或抚或赈，须下令行之。')) : null
  ];

  // 翻到某一支；或带着筛翻开（want：hot 告急、arrears 欠饷、march 在途），先看筛出来的头一支
  function show(key, want = '') {
    if (key || want) { sel = key || ''; tab = 'armies'; sift = want; q = search.value = ''; tabs.setValue('armies'); }
    render();
    bk.open();
    rows.find(([r]) => r.key === sel)?.[1].scrollIntoView?.({ block: 'nearest' });
  }
  // 舆图上点墨旗：直开「战事」，翻到那一股
  function showBand(id) { tab = 'war'; war = 'r' + id; tabs.setValue('war'); render(); bk.open(); }
  game.on('game:changed', () => { if (bk.opened) render(); });
  // 图上点选时改按地名择（书案提示条上的「按地名」）
  function typeIn(key) { const d = run(() => A.detail(key)); if (d) marchTo(d); }
  return { show, showBand, hide: bk.close, typeIn, get opened() { return bk.opened; } };
}
