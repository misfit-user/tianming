// 军：军籍册。左叶「诸军」按兵种分组列各军（兵额为奏报之数），标出告急、欠饷、在途、缺帅；「战事」列进行中的战事与民变各股。
// 右叶为所选一军的全貌：统帅、驻地、军质、器械、动态，士气训练忠诚控制补给与兵变之险，兵种构成、编制、饷给、军令；
// 案底：核饷点验、补饷、整训、调防、易将、付廷议、接战预勾。「战事」页右叶为近来战录。经 game.army。
// 通用一套（非元首坐下）只看所统之兵：scope() 交回统帅名，诸军只列其人所统，册题写「所统」（所知之律：他军之数非其所能知）。
import { h, replaceChildren } from '../core/dom.js';
import { bus } from '../core/bus.js';
import { num, numeralStyle, roundSig } from '../core/numerals.js';
import { qianzi, juan, yapaiOff } from '../kit/index.js';

const toast = (text) => bus.emit('kernel:toast', { text });
const amt = (v) => num(roundSig(Math.abs(v || 0), 3));
// 一军详情须能当场加总，避免约数把分队的尾数抹掉。
const people = n => numeralStyle() === 'arabic' ? String(n) : num(n);
const TABS = [['armies', '诸军'], ['war', '战事']];

// role()：此身份能做什么（screens/desk.js）——核饷、补饷、整训、调防、易将、付廷议只元首一档有；统兵之人对本部只列身份相符的，灰着写缘由
// locate(驻地)：册页靠右、舆图露着时，点一支军镜头即飞到其驻地（照 CK3 军队列表点一支即看其所在）；不给或返回假则不飞
// pickOnMap(军)：移防时先问能不能在舆图上点选去处（逐块行军的剧本、舆图露着时由书案接手，返回真）；不能就照旧弹窗择地名
export function createArmy({ root, game, onCourt, onFiscal, scope = () => null, role = () => ({ sovereign: true, ro: '' }), locate = null, pickOnMap = null }) {
  const A = game.army;
  let tab = 'armies';
  let sel = '';
  let opened = false;

  const tabs = qianzi(TABS.map(([value, label]) => ({ value, label })), { value: tab, onchange: (v) => { tab = v; render(); } });
  const sumEl = h('p.ar-sum');
  const leftBody = h('div.ar-lbody');
  const left = h('section.ce-leaf.left.ar-left', h('header.ce-head', h('h2', '军务'), h('small', '军籍')), h('div.fi-tabs', tabs), sumEl, leftBody);
  const right = h('section.ce-leaf.right.ar-right');
  const shut = h('button.ce-close.q-yapai', { type: 'button', onclick: () => hide() }, '合册');
  const book = h('div.ce-book', h('div.ce-ling'), left, h('div.ce-gutter'), right, shut);
  const ov = h('div.ce-ov.ar-ov', { role: 'dialog', 'aria-label': '军籍册' }, book);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) hide(); });
  root.append(ov);

  function run(f) { try { return f(); } catch (e) { toast(e.message); return null; } }
  // 所统口径：只留此人所统诸军，合计照留下的重算
  function scoped(R) {
    const who = scope();
    left.querySelector('.ce-head small').textContent = who ? '所统' : '军籍';
    if (!who) return R;
    const groups = R.groups.map((g) => ({ ...g, rows: g.rows.filter((r) => r.commander === who) })).filter((g) => g.rows.length).map((g) => ({ ...g, soldiers: g.rows.reduce((s, r) => s + r.soldiers, 0) }));
    const rows = groups.flatMap((g) => g.rows);
    return { groups, count: rows.length, total: rows.reduce((s, r) => s + r.soldiers, 0), hot: rows.filter((r) => r.hot).length, arrears: rows.filter((r) => r.arrears).length, marching: rows.filter((r) => r.march).length };
  }
  function render() {
    const R = scoped(A.roster());
    replaceChildren(sumEl, `在册${num(R.count)}支 · 兵${amt(R.total)}`,
      R.hot ? h('em.hot', `告急${num(R.hot)}`) : null, R.arrears ? h('em', `欠饷${num(R.arrears)}`) : null, R.marching ? h('em.go', `在途${num(R.marching)}`) : null);
    if (tab === 'war') return renderWar();
    const all = R.groups.flatMap((g) => g.rows);
    if (!all.some((r) => r.key === sel)) sel = (all.find((r) => r.hot) || all[0] || {}).key || '';
    replaceChildren(leftBody, R.groups.length ? R.groups.map((g) => h('section.ar-grp',
      h('h4', h('span', g.type), h('small', `${num(g.rows.length)}支 · ${amt(g.soldiers)}`)),
      g.rows.map((r) => h('button.ar-row' + (r.key === sel ? '.on' : '') + (r.hot ? '.hot' : ''), { type: 'button', onclick: () => { sel = r.key; render(); if (locate && r.location) locate(r.location); } },
        h('b', r.name),
        h('span.who', [r.vacant ? h('em', '缺帅') : r.commander, r.location].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x]))),
        h('span.n', amt(r.soldiers)),
        h('span.marks', r.march ? h('i.go', '行') : null, r.arrears ? h('i', '欠') : null, r.hot ? h('i.hot', '急') : null)))))
      : [h('p.ce-unk', scope() ? '麾下无兵' : '本朝无兵在册')]);
    if (sel) renderArmy(sel); else replaceChildren(right, h('p.ce-unk', '择一军观之'));
  }

  // ---------- 右叶：一军全貌 ----------
  function renderArmy(key) {
    const d = run(() => A.detail(key));
    if (!d) { replaceChildren(right); return; }
    const cmd = d.commanderState === 'vacant' ? h('b.warn', '空缺') : d.commanderState === 'dead' ? h('b.warn', `${d.commander}（已殁）`) : h('b', d.commander, d.commanderTitle ? h('small', d.commanderTitle) : null);
    const act = d.march ? `行军 · 趋${d.march.to || '？'} ${num(d.march.progress)}/${num(d.march.total)}回合 · 余${num(Math.max(0, d.march.total - d.march.progress))}` : d.activity;
    const bar = (label, v, bad) => h('div.ar-bar' + (bad ? '.bad' : ''), h('span', label), h('i', h('b', { style: { width: `${v}%` } })), h('em', num(Math.round(v))));
    const compMax = Math.max(1, ...d.composition.map((c) => c.count));
    replaceChildren(right,
      h('header.ar-title', h('h3', d.name), h('small', `${d.type} · ${d.reported ? '据奏' : ''}${people(d.soldiers)}兵`), d.hot ? h('em.hot', '军情告急') : null),
      h('div.ar-grid',
        h('div', h('span', '统帅'), cmd), h('div', h('span', '驻地'), h('b', d.location || '未置')),
        h('div', h('span', '军质'), h('b', d.quality || '未录')), h('div', h('span', '器械'), h('b', d.equipment.condition || '未录'))),
      h('div.ar-lines',
        h('p', h('span', '动态'), act),
        d.faction ? h('p', h('span', '所属'), d.faction) : null,
        d.desc ? h('p.desc', h('span', '军情'), d.desc) : null),
      h('div.ar-bars',
        bar('士气', d.morale, d.morale < 45), bar('训练', d.training), bar('忠诚', d.loyalty), bar('控制', d.control),
        bar('补给', d.supply, d.supply < 35), bar('兵变之险', d.mutiny, d.mutiny >= 55)),
      h('div.ar-cols',
        d.composition.length ? h('section.fi-sec', h('h4', d.reported ? '兵种 · 按奏额估算' : '兵种现员'), d.composition.map((c) => h('div.fi-bar.in', h('span.k', c.type), h('span.v', h('i', { style: { width: `${(c.count / compMax) * 100}%` } })), h('span.n', people(c.count)), h('small')))) : null,
        d.units.length ? h('section.fi-sec', h('h4', d.reported ? '分队 · 按奏额估编' : '分队编制'), d.units.map((u) => {
          // 尾队可能并入前队，一千人与一千一百人不能合写成两队各一千。
          const sizes = new Map();
          for (const n of u.sizes) sizes.set(n, (sizes.get(n) || 0) + 1);
          const text = Array.from(sizes, ([n, count]) => (count > 1 ? `${num(count)}队×` : '') + num(n)).join(' ＋ ');
          return h('p.ar-unit', h('b', { title: u.name }, u.name), h('em', u.tac), h('span', text), h('small', `历练${num(u.vet)}`));
        })) : null),
      h('div.ar-cols',
        d.equipment.list.length ? h('section.fi-sec', h('h4', '器械'), d.equipment.list.map((e) => h('p.ar-kv', h('span', e.name), h('b', e.count ? amt(e.count) : ''), e.condition ? h('small', e.condition) : null))) : null,
        h('section.fi-sec', h('h4', '饷给'), d.pay.length ? d.pay.map((p) => h('p.ar-kv', h('span', p.label), h('b', amt(p.amount)), h('small', [p.unit, p.period].filter(Boolean).join('／')))) : h('p.ce-unk', '未录'),
          d.arrears ? h('p.ar-arrears', `欠饷${num(d.arrears)}月`) : null,
          d.logistics ? h('p.ar-kv', h('span', '军需'), h('b', d.logistics)) : null)),
      d.command ? h('section.fi-sec', h('h4', '军令'), h('div.ar-command', d.command)) : null,
      actions(d));
  }
  function actions(d) {
    const R = role();
    if (!R.sovereign) {
      const own = d.commander === R.self ? (R.acts.army || []).filter(([label]) => label !== '具详请饷' || d.arrears) : [];
      return own.length ? h('section.fi-sec.ar-acts', h('h4', '处置'), h('div.fi-btns', own.map(([label, note]) => yapaiOff(label, R.off, { note })))) : null;
    }
    const go = (f) => () => { const r = run(f); if (typeof r === 'string' && r) toast(r); render(); };
    const sec = h('section.fi-sec.ar-acts', h('h4', '处置'),
      h('div.fi-btns',
        h('button.q-yapai', { type: 'button', title: '点验名册，掀出实额', onclick: () => inspect(d) }, '核饷点验'),
        d.arrears ? h('button.q-yapai', { type: 'button', title: `欠饷${num(d.arrears)}月，自国库实付`, onclick: go(() => A.settle(d.key)) }, '补饷') : null,
        h('button.q-yapai', { type: 'button', title: '拟入议事清册', onclick: go(() => A.train(d.key)) }, '整训'),
        run(() => A.marchable(d.key))
          ? h('button.q-yapai', { type: 'button', title: '下军令移防，沿途行军', onclick: () => { if (!(pickOnMap && pickOnMap(d))) marchTo(d); } }, '移防')
          : h('button.q-yapai', { type: 'button', title: '拟入议事清册', onclick: go(() => A.redeploy(d.key)) }, '调防'),
        d.own && A.fieldBook ? h('button.q-yapai', { type: 'button', onclick: () => fieldBook(d) }, '边令与哨报') : null,
        d.own ? h('button.q-yapai', { type: 'button', onclick: () => pickCommander(d) }, '易将') : null,
        onCourt ? h('button.q-yapai', { type: 'button', onclick: () => { const t = run(() => A.courtTopic(d.key)); if (t) { hide(); onCourt(t); } } }, '付廷议') : null,
        d.own ? h('button.q-yapai' + (d.stance !== 'ask' ? '.on' : ''), { type: 'button', onclick: go(() => A.cycleStance(d.key)) }, A.STANCES[d.stance]) : null));
    if (R.ro) for (const b of [...sec.querySelectorAll('.fi-btns > button')]) b.replaceWith(yapaiOff(b.textContent, R.ro));
    return sec;
  }
  // 常令与复核用同一册。这里仅收集玩家明确填写的数字，角色、地块与行军入口由内核复核。
  function fieldBook(d) {
    if (!role().sovereign || role().ro) return;
    const doc = run(() => A.fieldBook(d.key));
    if (!doc) return;
    const box = h('div.ar-orders'), editor = h('div.ar-orders-body');
    let modal;
    const hint = h('p.ar-order-note', { role: 'status', 'aria-live': 'polite' });
    const label = (text, input) => h('label', h('span', text), input);
    const pick = (name, rows) => h('select.st-in', { 'aria-label': name }, rows.map(([value, text]) => h('option', { value }, text)));
    const quantity = (name, value, min, max) => h('input.st-in', { type: 'number', inputmode: 'numeric', 'aria-label': name, min, max, step: 1, value });
    const dest = (name, rows) => pick(name, [['', '请择一地'], ...rows.map(t => [t.id, t.name])]);
    const save = (input) => {
      if (!role().sovereign || role().ro) { hint.textContent = '身份已变，请重新查阅。'; return; }
      const r = run(() => A.issueFieldOrder(doc.token, input));
      if (!r?.ok) { hint.textContent = r?.reason || '未能发令，请重新查阅。'; return; }
      modal.close('ok'); toast(r.reason); render();
    };
    const button = (text, go) => h('button.q-yapai', { type: 'button', onclick: go }, text);
    function orders() {
      const job = pick('边令种类', [['relief', '临警增援'], ['inspect', '复核边报'], ['display', '虚张旗鼓'], ['conceal', '收旗隐势']]);
      const form = h('div.ar-order-form');
      const history = doc.history.map(o => h('section.ar-order-record',
        h('h5', h('b', o.kind, o.target ? ' · ' + o.target : ''), h('em', o.status)),
        h('small', '第' + num(o.sent) + '日发令', o.limits ? '　至第' + num(o.until) + '日前有效' : ''),
        o.limits ? h('p', (o.limits.trigger === 'siege' ? '被围' : '告急') + '时可出兵，至多' + people(o.limits.max) + '人，留守至少' + people(o.limits.keep) + '人，限行' + num(o.limits.maxDays) + '日。') : null,
        h('p', o.note)));
      function compose() {
        const kind = job.value;
        hint.textContent = '';
        if (kind === 'relief') {
          const to = dest('接应地', doc.ally);
          const trigger = pick('何时出兵', [['siege', '城被围时'], ['danger', '被围或边情告急时']]);
          const cap = quantity('出兵上限', Math.max(1, Math.round(d.soldiers)), 1, 10000000);
          const keep = quantity('至少留守', 1000, 0, 10000000);
          const days = quantity('最多行军日数', 5, 1, 60);
          const term = pick('令到后有效期', [30, 60, 90, 180].map(n => [n, num(n) + ' 日']));
          const preview = h('p.ar-order-note');
          to.addEventListener('change', () => {
            const p = to.value && run(() => A.planMarch(d.key, to.value));
            preview.textContent = p?.ok ? '现行路线约' + num(p.km) + '公里，需' + num(p.days) + '日，不含传令时间。' : p?.reason || '';
          });
          replaceChildren(form,
            h('div.ar-order-fields', label('接应地', to), label('何时出兵', trigger), label('出兵上限（人）', cap),
              label('至少留守（人）', keep), label('最多行军日数', days), label('令到后有效期', term)),
            preview, h('p', '仅授权本军出援一次。全军须在限额内，不能拆兵。军中仍须核实守期、余粮和道路。'),
            button('颁下常令', () => save({ kind, targetId: to.value, maxSoldiers: cap.valueAsNumber, keep: keep.valueAsNumber,
              maxDays: days.valueAsNumber, term: Number(term.value), trigger: trigger.value })));
        } else if (kind === 'inspect') {
          const to = dest('查探地', doc.border);
          replaceChildren(form, doc.border.length ? label('查探地', to) : null,
            h('p', doc.border.length ? '到令后须原地观察两日，再递回所见。只能核实相邻地块的外露兵力，行军或改隶会中断查探。' : '本军驻地没有可供查探的外方邻地。'),
            doc.border.length ? button('遣哨复核', () => save({ kind, targetId: to.value })) : null);
        } else {
          replaceChildren(form,
            h('p', (kind === 'display' ? '多设旗鼓，诱使敌哨高估本军规模。' : '收束旗鼓，掩饰本军规模。') + '部署占用本军五日，离营即止。对方另派人员复核时可能识破。'),
            button('发令部署', () => save({ kind })));
        }
      }
      job.addEventListener('change', compose);
      replaceChildren(editor, doc.reason ? h('p.ar-order-note', doc.reason) : label('边令种类', job),
        doc.reason ? null : form, hint,
        doc.revoke ? button('撤销此令', () => save({ kind: 'revoke' })) : null,
        history.length ? h('h4', '近令与覆报') : null, history);
      if (!doc.reason) compose();
    }
    function reports() {
      replaceChildren(editor, h('p', '只录本方已收的边报。所见人数可能受旗鼓迷惑，留意各报的来源与时日。'),
        doc.reports.length ? doc.reports.map(r => h('section.ar-order-record',
          h('h5', h('b', r.name), h('em', r.how)), h('p', r.what),
          h('small', '第' + num(r.observed) + '日观察，' + '第' + num(r.delivered) + '日送达，距观察已过' + num(r.age) + '日。')))
          : h('p.ce-unk', '尚无在有效期内的边报。'));
    }
    const pages = qianzi([{ value: 'order', label: '边令' }, { value: 'reports', label: '边报' }],
      { value: 'order', onchange: v => v === 'reports' ? reports() : orders() });
    box.append(h('div.ar-order-head', pages, h('small', '驻 ' + (doc.post || '未明') + '　掌兵 ' + (doc.commander || '待核'))), editor);
    orders();
    modal = juan({ title: '边令与哨报', note: d.name, content: box, width: '40rem', height: 'min(42rem, 85vh)', onClosing: () => replaceChildren(box) });
  }
  // 移防：择目的地（可输可选），下确定性军令
  function marchTo(d) {
    const list = run(() => A.destinations()) || [];
    const id = 'ar-march-dests';
    const inp = h('input.st-in', { type: 'text', placeholder: '目的地', list: id, style: { width: '100%' } });
    const j = juan({
      title: '移防', note: d.name, width: '30rem',
      content: h('div', { style: { lineHeight: 2 } },
        h('p', { style: { margin: '0 0 .5rem' } }, `现驻：${d.location || '不明'}。指定目的地：`), inp,
        h('datalist', { id }, list.map((n) => h('option', { value: n })))),
      actions: [{ label: '发军令', onclick: ({ close }) => { const r = run(() => A.march(d.key, inp.value)); if (r) { toast(r); close('ok'); render(); } } }]
    });
    setTimeout(() => inp.focus(), 60);
    return j;
  }
  // 核饷：失真层开着则当场掀出实额、留在本册；没开就去度支册看饷
  function inspect(d) {
    const r = run(() => A.inspect(d.key));
    if (!r) return;
    if (r.revealed) { toast(r.text); render(); return; }
    if (onFiscal) { hide(); onFiscal(); }
  }
  function pickCommander(d) {
    const list = run(() => A.candidates(d.key)) || [];
    let j = null;
    j = juan({
      title: '易将', note: d.name, width: '34rem', height: 'min(38rem, 80vh)',
      content: h('div.ar-pick',
        h('p.fi-note', d.commanderState === 'vacant' ? '现主帅空缺，此军无人统御。' : d.commanderState === 'dead' ? `现主帅${d.commander}已殁，亟待补任。` : `现主帅${d.commander}。拜将后此军忠诚略降。`),
        list.length ? h('div.au-pick', list.map((c) => h('button.au-pick-row', { type: 'button', onclick: () => {
          j.close('ok');
          run(() => A.appoint(d.key, c.name));
          render();
        } }, h('b', c.name), h('small', [`武${num(c.mil)} 智${num(c.intel)}`, c.title, c.same ? '' : c.faction || '无属'].filter(Boolean).join(' · ')))))
          : h('p.ce-unk', '暂无可调遣之在世将才'))
    });
  }

  // ---------- 战事 ----------
  function renderWar() {
    const B = A.battles();
    const R = A.rebels();
    replaceChildren(leftBody,
      h('section.ar-grp', h('h4', h('span', '进行中'), h('small', `${num(B.active.length)}处`)),
        B.active.length ? B.active.map((b) => h('div.ar-war', h('b', `${b.attacker} 对 ${b.defender}`), h('span', [b.location, b.phase].filter(Boolean).join(' · '))))
          : h('p.ce-unk', '四境暂无交锋')),
      h('section.ar-grp', h('h4', h('span', '民变'), h('small', R.length ? `${num(R.length)}股 · 众${amt(R.reduce((s, r) => s + r.followers, 0))}` : '')),
        R.length ? R.map((r) => h('div.ar-war.hot', h('b', r.leader, h('em', r.place)),
          h('span', [`众${amt(r.followers)}`, r.army ? `能战${amt(r.soldiers)}（${r.army}${r.routed ? '·已溃' : ''}）` : '', r.since ? `起于${r.since}` : ''].filter(Boolean).join(' · '))))
          : h('p.ce-unk', '境内无民变')));
    replaceChildren(right, h('header.ar-title', h('h3', '战录'), h('small', '近来交锋，新者在前')),
      B.history.length ? h('div.ar-history', B.history.map((r) => h('p',
        h('span.when', r.when),
        h('b', `${r.attacker} 对 ${r.defender}`),
        h('span', r.winner ? `${r.winner}胜` : ''),
        h('small', r.attackerLoss || r.defenderLoss ? `折损 攻${amt(r.attackerLoss)} · 守${amt(r.defenderLoss)}` : ''))))
        : h('div.ar-none', h('b', '尚无战录'), h('small', '两军交锋之后，攻守、胜负与折损逐条记在此处')));
  }

  function show(key) {
    if (key) { sel = key; tab = 'armies'; tabs.setValue('armies'); }
    render();
    ov.classList.add('on');
    opened = true;
  }
  function hide() {
    ov.classList.remove('on');
    opened = false;
  }
  window.addEventListener('keydown', (e) => {
    if (!opened || document.querySelector('.q-juan-veil')) return;
    if (e.key === 'Escape') { e.stopPropagation(); hide(); }
  }, true);
  game.on('game:changed', () => { if (opened) render(); });
  // 图上点选时改按地名择（书案提示条上的「按地名」）
  function typeIn(key) { const d = run(() => A.detail(key)); if (d) marchTo(d); }
  return { show, hide, typeIn, get opened() { return opened; } };
}
