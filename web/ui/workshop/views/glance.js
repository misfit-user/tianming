// 剧本工坊 · 总览：开卷先落在这一页。卷面、下一步、开局要件、主角、运行体检、开场试读。
// 认主角、算是不是一方之主照运行时的开局契约（适配层 workshop-start.js）；体检是国师内核的 preflight
// （免模型，只读一份草稿副本，与国师席「体检」同一套）；试读用开局仪典的同一份数据、同一套样子（screens.css 的 .opening）。
// ctx：{ doc, ui, notice, navigate({chapter,key}), say(text)（交国师席，可空）, explain()（请国师讲解，可空）, play()（试玩，可空）, confirm }
import { h, append, replaceChildren as put } from '../../core/dom.js';
import { juan, zhou } from '../../kit/index.js';
import { essentials, nextStep, entryFacts, roleKindLabel, protagonistPlan, currentIndex, findPeople, factionOf, hasLeader, PLAYER_ROLES } from '../model/glance.js';
import { newEntity, entityTitle } from '../model/catalog.js';
import * as start from '../../adapter/workshop-start.js';
import * as agent from '../../adapter/workshop-agent.js';
import { idNames, readable } from '../agent/steps.js';
import { openingBrief } from '../model/asks.js';
import { badge, colorOf } from './face.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const msg = (err) => String((err && err.message) || err || '未知错误');
const add = (el, ...kids) => append(el, kids);   // 略过空的子节点
const SHOWN = 3;    // 体检的建议每类先列这么多条，其余折起

// 体检挂在稿子上：同一修订号只跑一回（大卷取副本要一秒上下），稿子改了再到总览来才重跑
const checks = new WeakMap();

// 卷名「甲——乙」：甲是题，乙是副题
const splitName = (name) => { const [a, ...b] = String(name || '').split(/——|—/); return [a.trim(), b.join('—').trim()]; };

export function glanceView(ctx) {
  const { doc } = ctx;
  const sc = doc.scenario;
  const el = h('div.ws-glance.ws-scroll', { dataset: { sk: 'glance' } });

  // 开局契约头一回要装脚本（开发页）；装好了重画
  let entry = null;
  if (start.loaded()) {
    try { entry = start.inspect(sc); } catch (err) { entry = { mode: 'invalid', valid: false, errors: [{ code: 'inspect', message: '开局契约核不了：' + msg(err) }], profiles: [] }; }
  } else {
    start.ensure().then(() => { if (el.isConnected) (ctx.refresh || ctx.ui.rerender)(); }, (err) => ctx.notice('开局契约没载入：' + msg(err), 'warn'));
  }
  const items = essentials(sc, entry);
  const facts = entryFacts(sc, entry);

  el.append(head(ctx, sc), nextLine(ctx, items, entry), h('div.ws-g-grid', listCard(ctx, items, entry), whoCard(ctx, facts, entry)),
    checkCard(ctx), readCard(ctx, entry));
  return { el, where: () => ({ segs: null }) };
}

// ---------- 卷面 ----------
function head(ctx, sc) {
  const [title, sub] = splitName(sc.name);
  const seal = [...String(sc.dynasty || sc.name || '卷')][0];
  const evs = Array.isArray(sc.events) ? sc.events.length : isPlain(sc.events) ? Object.values(sc.events).reduce((n, x) => n + arr(x).length, 0) : 0;
  const stat = (label, n) => h('div', h('dt', label), h('dd', cnt(n)));
  const meta = [sc.dynasty, sc.era].filter((x) => typeof x === 'string' && x.trim()).join(' · ');
  return h('header.ws-g-head',
    h('div.ws-g-seal', seal),
    h('div.ws-g-title', h('h2', title || '未命名剧本'), sub ? h('p.sub', sub) : null, meta ? h('p.meta', meta) : null,
      ctx.explain ? h('button.ws-pb.bare.ws-g-explain', { type: 'button', title: '只读：玩家处境、核心矛盾、关键人物、上手建议，讲在国师席上', onclick: () => ctx.explain() }, '请国师讲讲这一卷') : null),
    h('dl.ws-g-stats', stat('人物', arr(sc.characters).length), stat('势力', arr(sc.factions).length), stat('事件', evs)));
}

// ---------- 下一步：只提一件 ----------
const STEP_TEXT = {
  factions: '立一方势力：开局至少要有一方。',
  characters: '添一位人物：开局至少要有一人。',
  protagonist: '定主角：玩家扮演谁。',
  date: '定开局的年、月。',
  opening: '写开场白：开局时玩家头一眼读到的那段话。'
};
function nextLine(ctx, items, entry) {
  const step = nextStep(items);
  if (!step) {
    return h('section.ws-g-next.done', h('b', '要件齐了'), h('span', '这一卷能开局。'),
      h('span.ws-spacer'), ctx.play ? h('button.ws-pb.solid', { type: 'button', onclick: () => ctx.play() }, '试玩') : null);
  }
  const text = step.id === 'protagonist' && step.ok === false ? '定主角：' + step.detail : STEP_TEXT[step.id] || step.label;
  return h('section.ws-g-next', h('b', '下一步'), h('span', text), h('span.ws-spacer'), actionsOf(ctx, step, entry, true));
}

// ---------- 开局要件 ----------
const MARK = { must: '必', should: '宜', may: '可' };
function listCard(ctx, items, entry) {
  return h('section.ws-g-card.ws-g-list', h('h3', '开局要件', h('small', '必：缺了开不了局 · 宜：缺了能开、玩家看着空 · 可：可有可无')),
    h('ol', items.map((it) => h('li' + (it.ok === true ? '.ok' : it.ok === false ? '.' + it.need : '.wait'),
      h('i', { title: it.ok === true ? '齐了' : it.ok === false ? '缺' : '核对中' }, it.ok === true ? '✓' : MARK[it.need]),
      h('b', it.label), h('span', it.detail), h('span.acts', actionsOf(ctx, it, entry, false))))));
}

function actionsOf(ctx, it, entry, primary) {
  const b = (label, fn, solid) => h('button.ws-pb' + (solid ? '.solid' : primary ? '.zhu' : '.bare'), { type: 'button', onclick: fn }, label);
  const go = (chapter, key) => () => ctx.navigate({ chapter, key });
  switch (it.id) {
    case 'factions': return it.ok ? b('去势力', go('factionsSociety', 'factions')) : b('立一方势力', () => addFirst(ctx, 'factions', 'factionsSociety'), primary);
    case 'characters': return it.ok ? b('去人物', go('peopleLineages', 'characters')) : b('添一位人物', () => addFirst(ctx, 'characters', 'peopleLineages'), primary);
    case 'protagonist': {
      if (it.ok === null) return null;
      const facts = entryFacts(ctx.doc.scenario, entry);
      if (facts.native) return b('看原生开局', go('misc', 'nativeStart'));
      if (!arr(ctx.doc.scenario.characters).length) return null;
      return b(it.ok ? '换主角' : '定主角', () => pickProtagonist(ctx), primary && !it.ok);
    }
    case 'date': return b(it.ok ? '去改' : '去定', go('scenarioOpening', 'gameSettings' in ctx.doc.scenario ? 'gameSettings' : '#missing'), primary && !it.ok);
    case 'opening': return [
      b(it.ok ? '去改' : '去写', () => writeOpening(ctx), primary && !it.ok),
      !it.ok && ctx.say ? b('请国师拟', () => ctx.say(openingBrief(ctx.doc.scenario), { pin: ['opening'] })) : null];
    case 'atlas': return b(it.ok ? '看舆图' : '去舆图章', go('adminMap', null));
    default: return null;
  }
}

// 名录是空的：添头一条（带编号——开局契约认人认势力凭编号），选中它，翻到那一章
function addFirst(ctx, top, chapter) {
  const { doc, ui } = ctx;
  const list = Array.isArray(doc.scenario[top]) ? doc.scenario[top] : null;
  const item = newEntity(top, list || [], doc.scenario);
  const noun = top === 'factions' ? '势力' : '人物';
  ui.key.set(chapter, top);
  ui.sel.set(top, list ? list.length : 0);
  if (list) doc.insert([top], list.length, item, '添' + noun + '「' + entityTitle(top, item, 0) + '」');
  else doc.set([top], [item], '添' + noun + '「' + entityTitle(top, item, 0) + '」');
  ctx.navigate({ chapter, key: top });
}

function writeOpening(ctx) {
  const { doc } = ctx;
  if (typeof doc.scenario.opening !== 'string') {
    ctx.ui.key.set('scenarioOpening', 'opening');
    doc.set(['opening'], '', '补上「开场白」');
  }
  ctx.navigate({ chapter: 'scenarioOpening', key: 'opening' });
}

// ---------- 主角 ----------
function whoCard(ctx, facts, entry) {
  const sc = ctx.doc.scenario;
  const card = h('section.ws-g-card.ws-g-who', h('h3', '主角', h('small', '玩家扮演的那一位')));
  if (facts.state === 'pending') { add(card, h('p.ws-hint', '核对中……')); return card; }
  if (facts.native) {
    add(card, h('p.ws-g-note', '这一卷用原生开局（nativeStart）：开局身份在那里登记，可有几个。'),
      h('ul.ws-g-profiles', facts.profiles.map((p) => h('li' + (p.enabled && p.valid ? '' : '.off'), h('b', p.characterName || p.characterId || '？'), h('small', [p.factionName, roleKindLabel(p.roleKind)].filter(Boolean).join(' · '))))),
      facts.problems.length ? h('ul.ws-g-probs', facts.problems.map((t) => h('li', t))) : null,
      h('div.acts', h('button.ws-pb', { type: 'button', onclick: () => ctx.navigate({ chapter: 'misc', key: 'nativeStart' }) }, '看原生开局')));
    return card;
  }
  const ci = currentIndex(sc, entry);
  const c = ci >= 0 ? sc.characters[ci] : null;
  const pi = isPlain(sc.playerInfo) ? sc.playerInfo : {};
  if (c) {
    const fi = factionOf(sc, c);
    const fac = fi >= 0 ? sc.factions[fi] : null;
    const role = PLAYER_ROLES.find(([v]) => v === String(pi.playerRole || ''));
    add(card, h('div.ws-g-person',
      zhou({ name: String(c.name || ''), src: start.portrait(c.portrait) }),
      h('div',
        h('h4', String(c.name || '')), c.officialTitle || c.title ? h('p', String(c.officialTitle || c.title)) : null,
        h('p', [fac ? String(fac.name || '') : String(c.faction || ''), roleKindLabel(facts.who && facts.who.roleKind)].filter(Boolean).join(' · ')),
        h('p.ws-hint', '玩家身份：' + (role ? role[1] : String(pi.playerRole) === '君主' ? '一方之主' : String(pi.playerRole || '未指定'))))));
  } else {
    add(card, h('p.ws-g-note', facts.problems[0] || '还没定主角。'));
  }
  if (facts.problems.length > 1) add(card, h('ul.ws-g-probs', facts.problems.slice(1).map((t) => h('li', t))));
  const acts = h('div.acts');
  if (arr(sc.characters).length) add(acts, h('button.ws-pb' + (c ? '' : '.solid'), { type: 'button', onclick: () => pickProtagonist(ctx) }, c ? '换主角' : '从名录里选主角'));
  else add(acts, h('button.ws-pb.solid', { type: 'button', onclick: () => addFirst(ctx, 'characters', 'peopleLineages') }, '先添一位人物'));
  if (c) add(acts, h('button.ws-pb.bare', { type: 'button', onclick: () => { ctx.ui.sel.set('characters', ci); ctx.navigate({ chapter: 'peopleLineages', key: 'characters' }); } }, '看此人'));
  add(card, acts);
  return card;
}

// 从名录里选主角：左一列人（可检索），右边是选中那位成为主角后的样子；定了照清单落一笔（可撤销）
function pickProtagonist(ctx) {
  const { doc } = ctx;
  if (!start.loaded()) { ctx.notice('开局契约还没载入，稍候再点', 'warn'); return; }
  const sc = doc.scenario;
  const chars = arr(sc.characters);
  const facs = arr(sc.factions);
  let chosen = currentIndex(sc, start.inspect(sc));
  let role;          // undefined：按契约推
  let assign;        // 此人还没归哪一方时，归到势力表第几方
  let lead = true;   // 那一方还没有首领时，立此人为首领
  const list = h('div.ws-g-plist.ws-scroll');
  const side = h('div.ws-g-pside');
  const search = h('input.ws-search', { placeholder: '寻人：名、字号、头衔', spellcheck: 'false', oninput: () => paintList() });
  const box = h('div.ws-g-pick', h('div.ws-g-pleft', search, list), side);

  function paintList() {
    const hits = findPeople(sc, search.value, 300);
    put(list, hits.map((i) => {
      const c = chars[i];
      const dead = !start.isAlive(c);
      return h('button.ws-row' + (i === chosen ? '.on' : '') + (dead ? '.dead' : ''), { type: 'button', disabled: dead, title: dead ? '已故：不能做主角' : null,
        onclick: () => { chosen = i; role = undefined; assign = undefined; lead = true; paintList(); paintSide(); } },
        badge('characters', c, colorOf('characters', c, sc)), h('span', h('b', String(c.name || '（未名）')), h('small', [c.officialTitle || c.title, c.faction].filter(Boolean).map(String).join(' · ') || ' ')));
    }), hits.length >= 300 ? h('p.ws-hint', '只列前 300 位，再输几个字缩小范围。') : null);
  }
  let plan = null;
  function paintSide() {
    put(side);
    plan = null;
    if (chosen < 0 || !isPlain(chars[chosen])) { put(side, h('p.ws-hint', '在左边点一位。')); return; }
    const own = factionOf(sc, chars[chosen]);
    if (own < 0 && facs.length && assign === undefined) assign = 0;
    try { plan = protagonistPlan(sc, chosen, { inspect: start.inspect, role, assignFaction: own < 0 ? assign : undefined, lead }); }
    catch (err) { put(side, h('p.ws-hint.bad', msg(err))); return; }
    const c = plan.person;
    const fIdx = own >= 0 ? own : assign;
    const bare = Number.isInteger(fIdx) && isPlain(facs[fIdx]) && !hasLeader(facs[fIdx]) ? facs[fIdx] : null;   // 还没有首领的那一方
    const facSel = own >= 0 ? null : facs.length
      ? h('label.ws-g-field', h('span', '所属势力'),
        h('select.ws-in', { onchange: (e) => { assign = Number(e.target.value); paintSide(); } }, facs.map((f, i) => h('option', { value: String(i), selected: i === assign }, String((f && f.name) || '（未名势力）')))),
        h('small', '此人还没归哪一方：归了才开得了局。'))
      : h('p.ws-hint.bad', '势力表是空的：先立一方势力，再定主角。');
    const leadBox = bare ? h('label.ws-g-check1', h('input', { type: 'checkbox', checked: lead, onchange: (e) => { lead = e.target.checked; role = undefined; paintSide(); } }),
      h('span', '立为「' + String(bare.name || '这一方') + '」之主（这一方还没有首领）')) : null;
    const sel = h('select.ws-in', { onchange: () => { role = sel.value; paintSide(); } },
      PLAYER_ROLES.map(([v, label]) => h('option', { value: v, selected: v === plan.role }, label)),
      PLAYER_ROLES.some(([v]) => v === plan.role) ? null : h('option', { value: plan.role, selected: true }, plan.role));
    put(side,
      h('div.ws-g-person', zhou({ name: String(c.name || ''), src: start.portrait(c.portrait) }),
        h('div', h('h4', String(c.name || '（未名）')), c.officialTitle || c.title ? h('p', String(c.officialTitle || c.title)) : null,
          h('p', [plan.faction ? String(plan.faction.name || '') : String(c.faction || '（无所属势力）'), roleKindLabel(plan.roleKind)].filter(Boolean).join(' · ')))),
      facSel, leadBox,
      h('label.ws-g-field', h('span', '玩家身份'), sel, h('small', '决定 AI 怎么称呼玩家、从哪个角度叙事。')),
      plan.dropped.length ? h('p.ws-g-note', '玩家档案里照' + (plan.samePerson ? '旧势力' : '旧主角') + '另写的 ' + cnt(plan.dropped.length) + ' 项（'
        + plan.dropped.slice(0, 5).map(piLabel).join('、') + (plan.dropped.length > 5 ? '……' : '') + '）会去掉，开局照'
        + (plan.samePerson ? '新势力' : '新主角') + '的档案。可撤销。') : null,
      plan.ops.length ? null : h('p.ws-hint', '已经是这样了，不必改。'));
  }
  paintList();
  paintSide();
  juan({ title: '定主角', note: '玩家扮演谁', width: '46rem', height: 'min(34rem, 82vh)', content: box,
    actions: [{ label: '定为主角', onclick: ({ close }) => {
      if (!plan || !plan.ops.length) { close('ok'); return; }
      const name = String(plan.person.name || '');
      doc.transact('定主角「' + name + '」', (tx) => { for (const o of plan.ops) { if (o.op === 'set') tx.set(o.segs, o.value); else tx.remove(o.segs); } });
      close('ok');
      ctx.notice('主角定为「' + name + '」' + (plan.dropped.length ? '；玩家档案去掉了 ' + plan.dropped.length + ' 项旧的' : ''), 'ok');
    } }] });
  setTimeout(() => search.focus(), 60);
}

const PI_LABEL = { characterTitle: '头衔', characterAge: '年龄', characterGender: '性别', characterPersonality: '性格', characterFaith: '信仰', characterCulture: '文化',
  characterBio: '小传', characterDesc: '简述', characterAppearance: '外貌', characterCharisma: '魅力', loyalty: '忠诚', ambition: '野心', intelligence: '智谋', valor: '武勇',
  military: '军事', benevolence: '仁德', administration: '政务', management: '管理', integrity: '廉节', diplomacy: '外交',
  factionType: '势力类型', factionLeader: '首领', factionLeaderTitle: '首领头衔', factionTerritory: '疆域', factionStrength: '实力', factionCulture: '势力文化',
  factionGoal: '势力目标', factionResources: '资源', factionDesc: '势力简述' };
const piLabel = (k) => PI_LABEL[k] || k;

// ---------- 运行体检（免模型） ----------
function checkCard(ctx) {
  const { doc } = ctx;
  const card = h('section.ws-g-card.ws-g-check');
  const paint = () => {
    const c = checks.get(doc);
    const head = h('h3', '运行体检', h('small', '不连模型，查这一卷开局会不会被挡住；与国师席的「体检」同一套'));
    const again = h('button.ws-pb.bare', { type: 'button', onclick: () => { checks.delete(doc); run(); } }, '重查');
    if (!c || c.running) { put(card, head, h('p.ws-hint', '体检中……')); return; }
    if (c.err) { put(card, head, h('p.ws-hint.bad', '体检没跑完：' + msg(c.err)), h('div.acts', again)); return; }
    const pf = c.pf;
    const names = idNames(doc.scenario);
    const blockers = arr(pf.blockers), warnings = arr(pf.warnings);
    const stale = c.rev !== doc.revision;
    put(card, head,
      h('p.ws-g-verdict' + (blockers.length ? '.bad' : '.ok'), blockers.length ? blockers.length + ' 处会挡住开局' : warnings.length ? '能开局；另有 ' + warnings.length + ' 条建议' : '能开局，没查出问题',
        stale ? h('small', '（稿子此后又改过）') : null),
      blockers.length || warnings.length ? h('ul.ws-g-issues',
        blockers.map((x) => h('li', h('em.sev.hi', '挡开局'), readable(x, names))),
        groupsOf(warnings).map(([group, rows]) => warnGroup(group, rows, names))) : null,
      h('div.acts', again, blockers.length && ctx.say ? h('button.ws-pb.zhu', { type: 'button', onclick: () => ctx.say('修掉这些会挡住开局的问题：\n' + blockers.slice(0, 12).map((b) => '- ' + readable(b, names)).join('\n')) }, '请国师修掉') : null));
  };
  const run = () => {
    let c = checks.get(doc);
    if (!c || (!c.running && c.rev !== doc.revision)) {
      c = { rev: doc.revision, pf: null, err: null, running: true, cards: new Set() };
      checks.set(doc, c);
      const done = () => { c.running = false; for (const k of c.cards) if (k.isConnected) k.paint(); c.cards.clear(); };
      agent.ensure().then(() => new Promise((r) => setTimeout(r, 40))).then(() => {
        if (checks.get(doc) !== c) return;
        c.rev = doc.revision;
        try { c.pf = agent.preflight(doc.scenario); } catch (err) { c.err = err; }
        done();
      }, (err) => { c.err = err; done(); });
    }
    if (c.running) { card.paint = paint; c.cards.add(card); }
    paint();
  };
  run();
  return card;
}

// 建议按内核标的类（[region-coverage] 之类）归组：同一类常一连几十条，只先列几条
function groupsOf(lines) {
  const m = new Map();
  for (const x of lines) {
    const g = (/^\s*\[([a-z][a-z0-9-]*)\]/i.exec(String(x)) || [])[1] || '';
    if (!m.has(g)) m.set(g, []);
    m.get(g).push(x);
  }
  return [...m];
}
function warnGroup(group, rows, names) {
  const li = (x) => h('li', h('em.sev', '建议'), readable(x, names));
  if (rows.length <= SHOWN + 1) return rows.map(li);
  const more = h('li.more', h('button.ws-pb.bare', { type: 'button', onclick: () => more.replaceWith(...rows.slice(SHOWN).map(li)) },
    '同类还有 ' + cnt(rows.length - SHOWN) + ' 条'));
  return rows.slice(0, SHOWN).map(li).concat(more);
}

// ---------- 开场试读 ----------
function readCard(ctx, entry) {
  const { doc } = ctx;
  const o = start.opening(doc.scenario);
  const card = h('section.ws-g-card.ws-g-read', h('h3', '开场试读', h('small', o.full ? '与开新局时演的同一份' : '开发页没有游戏内核：从简，只有开场白与主角名')));
  if (!String(o.opening || '').trim()) {
    add(card, h('p.ws-g-note', '还没写开场白。开新局时，玩家头一眼读到的就是它。'),
      h('div.acts', h('button.ws-pb', { type: 'button', onclick: () => writeOpening(ctx) }, '去写'),
        ctx.say ? h('button.ws-pb.bare', { type: 'button', onclick: () => ctx.say(openingBrief(doc.scenario), { pin: ['opening'] }) }, '请国师拟') : null));
    return card;
  }
  add(card, openingBody(o, true), h('div.acts',
    h('button.ws-pb', { type: 'button', onclick: () => showOpening(o) }, '展卷试读'),
    h('button.ws-pb.bare', { type: 'button', onclick: () => writeOpening(ctx) }, '去改')));
  return card;
}

// 与 screens/title.js 开新局时演的同一副样子：左开场白，右主角与开局戏眼
function openingBody(o, clip) {
  const p = o.player || {};
  const who = h('div.who',
    zhou({ name: p.clean || p.name || '？', src: start.portrait(p.portrait) }),
    h('h4', p.clean || p.name || '（未定主角）'), p.title ? h('small', p.title) : null,
    p.bio ? h('small', { style: { textAlign: 'left', lineHeight: 1.7 } }, p.bio) : null,
    o.eyes && o.eyes.length ? h('ul.eyes', o.eyes.map((e) => h('li', h('b', e.ti), e.ds ? h('div', e.ds) : null))) : null);
  return h('div.opening' + (clip ? '.ws-g-clip' : ''), h('div.text', o.opening), who);
}

function showOpening(o) {
  const [title, note] = splitName(o.name);
  juan({ title: title || o.name || '开场', note: note || '', width: '58rem', height: 'min(40rem, 80vh)', content: openingBody(o, false) });
}
