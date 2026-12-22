// 剧本工坊 · 总览：开卷先落在这一页。卷面；九样大数（开局要件缺哪样，那一格是红的）；还可以办的事（体检、各章的缺漏归成一张单子，
// 每件写清是什么、怎么办，能交国师的一点就把话拟好）；主角；开场试读。
// 认主角、算是不是一方之主照运行时的开局契约（适配层 workshop-start.js）；体检是国师内核的 preflight
// （免模型，只读一份草稿副本，与国师席「体检」同一套），话怎么说见 model/checkup.js；试读用开局仪典的同一份数据、同一套样子（screens.css 的 .opening）。
// ctx：{ doc, ui, notice, navigate(去哪一页), say(text, { pin })（交国师席，可空）, explain()（请国师讲解，可空）, idea(line)（立意起稿）, play()（试玩，可空）, confirm }
import { h, append, replaceChildren as put } from '../../core/dom.js';
import { juan, zhou } from '../../kit/index.js';
import { essentials, startDate, entryFacts, roleKindLabel, protagonistPlan, currentIndex, findPeople, rulersOf, factionOf, hasLeader, workList, PLAYER_ROLES } from '../model/glance.js';
import { CHAPTERS, chapterById, chapterFill, newEntity, entityTitle, labelAt, placeOf, topTitle } from '../model/catalog.js';
import { readIssues } from '../model/checkup.js';
import { chapterAsks, entryAsks, openingBrief, officeFacts, countEvents } from '../model/asks.js';
import * as start from '../../adapter/workshop-start.js';
import * as agent from '../../adapter/workshop-agent.js';
import { icon } from '../agent/icons.js';
import { badge, colorOf } from './face.js';
import { cover, splitName } from './cover.js';
import { MISSING } from './chapter.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const msg = (err) => String((err && err.message) || err || '未知错误');
const add = (el, ...kids) => append(el, kids);   // 略过空的子节点
const FIRST = 7;    // 单子先列这么多件，余下收着

// 体检挂在稿子上：同一修订号只跑一回（大卷取副本要一秒上下），稿子改了再到总览来才重跑
const checks = new WeakMap();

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

  const bare = !arr(sc.factions).length && !arr(sc.characters).length;   // 还是一卷空白
  const read = readCard(ctx), written = !!text(sc.opening);
  el.append(head(ctx, sc, bare), strip(ctx, items, facts, entry),
    h('div.ws-g-cols', workCard(ctx, items, entry, bare), h('div.ws-g-aside', whoCard(ctx, facts, entry), written ? null : read)));
  if (written) el.append(read);
  return { el, where: () => ({ segs: null }) };
}

// ---------- 卷面 ----------
function head(ctx, sc, bare) {
  const [title, sub] = splitName(sc.name);
  const d = startDate(sc);
  const meta = [text(sc.dynasty), text(sc.era), d.ok ? d.text + '开局' : '', Number.isFinite(d.perTurn) ? '每回合 ' + d.perTurn + ' 日' : ''].filter(Boolean).join(' · ');
  const from = text(sc.overview) ? 'overview' : text(sc.background) ? 'background' : '';
  return h('header.ws-g-head', cover(sc.name),
    h('div.ws-g-title', h('h2', title || '未命名剧本'), sub ? h('p.sub', sub) : null, meta ? h('p.meta', meta) : null,
      from ? h('button.ws-g-gist', { type: 'button', title: '翻到「' + topTitle(from) + '」', onclick: () => ctx.navigate({ chapter: 'scenarioOpening', key: from }) }, text(sc[from]).slice(0, 240)) : null),
    h('div.ws-g-do', ctx.explain && !bare ? h('button.ws-pb.zhu', { type: 'button', title: '只读：玩家处境、核心矛盾、关键人物、上手建议，讲在国师席上', onclick: () => ctx.explain() }, icon('book'), '请国师讲讲这一卷') : null,
      h('button.ws-pb.bare', { type: 'button', title: '剧本名、朝代、年号、难度……都在卷首的「要目」一页', onclick: () => ctx.navigate({ chapter: 'scenarioOpening', key: 'name' }) }, icon('pen'), '改卷面')));
}

// ---------- 九样大数 ----------
// 头六样是开局要件：齐了的带一枚勾，缺的整格是朱色（点它就去补）；后三样只报数。点哪一格去哪一页
function strip(ctx, items, facts, entry) {
  const sc = ctx.doc.scenario;
  const by = Object.fromEntries(items.map((it) => [it.id, it]));
  const d = startDate(sc);
  const troops = arr(isPlain(sc.military) ? sc.military.initialTroops : null).length;
  const cell = (label, value, unit, to, it) => {
    const lost = it && it.ok === false;
    return h('button.ws-g-cell' + (it ? (it.ok ? '.ok' : lost ? '.' + it.need : '.wait') : value === '0' ? '.nil' : ''), { type: 'button',
      title: lost ? it.detail : '翻到「' + label + '」', onclick: lost ? () => fillItem(ctx, it, entry) : () => ctx.navigate(to) },
    h('small', label, it && it.ok ? icon('check') : null), h('b' + (value.length > 4 ? '.long' : ''), value, unit ? h('i', unit) : null));
  };
  const who = by.protagonist, name = facts.native ? cnt(facts.profiles.filter((p) => p.enabled).length) : (facts.who && facts.who.characterName) || '';
  const cells = isPlain(sc.map) || !isPlain(sc.mapData) ? 'map' : 'mapData';
  const count = (it) => (/^\d+/.exec(it.detail) || ['0'])[0];
  return h('nav.ws-g-strip', { 'aria-label': '这一卷的大数' },
    cell('主角', who.ok ? name : who.ok === null ? '……' : '未定', facts.native ? '个身份' : '', facts.native ? { chapter: 'misc', key: 'nativeStart' } : placeOf(['characters', Math.max(0, currentIndex(sc, entry))]), who),
    cell('开局', by.date.ok ? (d.year < 0 ? '前' + -d.year : cnt(d.year)) : '未定', by.date.ok ? '年' + d.month + '月' : '', { chapter: 'scenarioOpening', key: 'gameSettings' }, by.date),
    cell('开场白', by.opening.ok ? count(by.opening) : '未写', by.opening.ok ? '字' : '', { chapter: 'scenarioOpening', key: 'opening' }, by.opening),
    cell('势力', count(by.factions), '方', { chapter: 'factionsSociety', key: 'factions' }, by.factions),
    cell('人物', count(by.characters), '人', { chapter: 'peopleLineages', key: 'characters' }, by.characters),
    cell('州县', count(by.atlas), '处', { chapter: 'adminMap', key: cells }, by.atlas),
    cell('官职', cnt(officeFacts(sc).positions), '职', { chapter: 'courtInstitutions', key: 'officeTree' }),
    cell('兵马', cnt(troops), '支', { chapter: 'militaryFrontier', key: 'military', sub: 'initialTroops' }),
    cell('事件', cnt(countEvents(sc.events)), '件', { chapter: 'eventsChronicle', key: 'events' }));
}

// 缺的那一样自己动手怎么补 → { label, run }；这会儿没法补的（还没有人物时定主角）回 null
function fillItem0(ctx, it, entry) {
  const go = (chapter, key) => () => ctx.navigate({ chapter, key });
  switch (it.id) {
    case 'factions': return { label: '立一方势力', run: () => addFirst(ctx, 'factions', 'factionsSociety') };
    case 'characters': return { label: '添一位人物', run: () => addFirst(ctx, 'characters', 'peopleLineages') };
    case 'protagonist':
      if (entryFacts(ctx.doc.scenario, entry).native) return { label: '看原生开局', run: go('misc', 'nativeStart') };
      return arr(ctx.doc.scenario.characters).length ? { label: '定主角', run: () => pickProtagonist(ctx) } : null;
    case 'date': return { label: '去定', run: go('scenarioOpening', 'gameSettings' in ctx.doc.scenario ? 'gameSettings' : MISSING) };
    case 'opening': return { label: '去写', run: () => writeOpening(ctx) };
    case 'atlas': return { label: '去舆图章', run: go('adminMap', null) };
    default: return null;
  }
}
function fillItem(ctx, it, entry) {
  const f = fillItem0(ctx, it, entry);
  if (f) f.run();
  else ctx.notice('先添一位人物，再从名录里定主角');
}

// ---------- 可以办的事 ----------
// 左栏一张单子：能不能开局、还有哪几件可办；底下是例行的「核一核」。体检跑完（一秒上下）单子上再添它说的那几件
function workCard(ctx, items, entry, bare) {
  const { doc } = ctx, sc = doc.scenario;
  const asks = CHAPTERS.flatMap((ch) => chapterAsks(sc, ch.id).map((x) => Object.assign({ chapter: ch.id }, x)));
  const lacks = CHAPTERS.flatMap((ch) => chapterFill(sc, ch.id).missing.map((key) => ({ chapter: ch.id, key, title: topTitle(key) })));
  const routine = asks.filter((x, i) => !x.found && asks.findIndex((y) => y.label === x.label) === i).sort((x, y) => /^看看/.test(y.label) - /^看看/.test(x.label));
  const card = h('section.ws-g-card.ws-g-work');
  const first = bare ? 3 : FIRST;
  let all = false;

  const paint = () => {
    const c = checks.get(doc), pf = c && c.pf;
    const rows = workList(sc, { items, asks, lacks, issues: pf ? [...readIssues(sc, pf.blockers, 'block'), ...readIssues(sc, pf.warnings)] : [] });
    const must = rows.filter((r) => r.level === 'must').length, block = rows.filter((r) => r.level === 'block').length;
    const running = !c || c.running;
    const [cls, verdict, note] = must ? ['.bad', '还开不了局', '缺 ' + must + ' 样要紧的，从头一件办起']
      : block ? ['.bad', '还开不了局', block + ' 样毛病挡着']
        : running && !pf ? ['', '体检中', '不连模型，查开局会不会被挡住']
          : c.err ? ['.bad', '体检没跑完', msg(c.err)] : ['.ok', '能开局', rows.length ? '下面 ' + rows.length + ' 件办了更好' : '没查出毛病'];
    const shown = all || rows.length <= first + 1 ? rows : rows.slice(0, first);
    const blocks = rows.filter((r) => r.level === 'block');
    put(card,
      h('h3' + cls, verdict, h('small', note), running ? h('i.ag-ink', { title: '体检中' }) : null, h('span.ws-spacer'),
        running ? null : h('button.ws-pb.bare', { type: 'button', title: '不连模型，把这一卷再查一遍', onclick: () => run(true) }, '重查'),
        ctx.say && blocks.length > 1 ? h('button.ws-pb.zhu', { type: 'button', onclick: () => ctx.say('修掉这些会挡住开局的毛病：\n' + blocks.map((r) => '- ' + (r.ask || r.text)).join('\n')) }, '一并请国师修') : null,
        ctx.play && !must ? h('button.ws-pb.solid', { type: 'button', title: '拿眼下这份稿子开一局试试，不影响存档', onclick: () => ctx.play() }, icon('play'), '试玩') : null),
      bare && ctx.idea ? seedBox(ctx) : null,
      rows.length ? h('ol', shown.map((r, i) => workRow(ctx, r, entry, { first: i === 0 && r.level === 'must' && !bare, hand: !bare }))) : null,
      shown.length < rows.length ? h('button.ws-pb.bare.ws-g-more', { type: 'button', onclick: () => { all = true; paint(); } }, '还有 ' + cnt(rows.length - shown.length) + ' 件') : null,
      ctx.say && routine.length && !bare ? h('footer', h('span', '再请国师'), routine.map((x) => h('button', { type: 'button', title: x.text, onclick: () => ctx.say(x.text, { pin: x.pin }) }, x.label))) : null);
  };
  const run = (again) => {
    let c = checks.get(doc);
    if (!c || again || (!c.running && c.rev !== doc.revision)) {
      c = { rev: doc.revision, pf: c && !again ? c.pf : null, err: null, running: true, cards: new Set() };   // 重跑的工夫先照上一回的列着，免得单子一缩一伸
      checks.set(doc, c);
      const done = () => { c.running = false; for (const k of c.cards) if (k.isConnected) k.paint(); c.cards.clear(); };
      agent.ensure().then(() => new Promise((r) => setTimeout(r, 40))).then(() => {
        if (checks.get(doc) !== c) return;
        c.rev = doc.revision;
        try { c.pf = agent.preflight(doc.scenario); } catch (err) { c.pf = null; c.err = err; }
        done();
      }, (err) => { c.pf = null; c.err = err; done(); });
    }
    if (c.running) { card.paint = paint; c.cards.add(card); }
    paint();
  };
  run(false);
  return card;
}

// 单子上的一件：哪一章、是什么、牵到谁；右边是办法——照补的、自己去的、请国师的（一卷空白时国师无从照起，走上头那一句话）
function workRow(ctx, r, entry, { first, hand }) {
  const { doc } = ctx;
  const b = (label, run, cls = '.bare', title = null) => h('button.ws-pb' + cls, { type: 'button', title, onclick: run }, label);
  const own = r.item ? fillItem0(ctx, r.item, entry) : null;
  const names = r.names.slice(0, 6).join('、') + (r.names.length > 6 || r.more ? '……' : '');
  return h('li.' + r.level, h('i', (chapterById(r.chapter) || {}).short === '总览' ? '体检' : chapterById(r.chapter).short),
    h('div', h('b', r.text), names ? h('small', { title: names }, names) : null),
    h('span.acts',
      r.fix ? b(r.fix.label, () => { doc.transact('补正：' + r.text, (tx) => { for (const o of r.fix.ops) tx.set(o.segs, o.value); }); ctx.notice('补上了，可撤销', 'ok'); }, '.zhu') : null,
      own ? b(own.label, own.run, first ? '.solid' : '') : r.key === 'lacks' ? b('去看', () => ctx.navigate({ chapter: r.chapter, key: MISSING })) : r.at ? b(r.go || '去看', () => ctx.navigate(placeOf(r.at))) : null,
      hand && ctx.say && r.ask ? b('请国师', () => ctx.say(r.ask, { pin: r.pin }), '.zhu', '把这件事拟成话放到国师席的笺上，看过再呈：' + r.ask) : null));
}

// 空白卷：一句话起稿，与开卷页正中那一格同一条路
function seedBox(ctx) {
  const go = () => ctx.idea(input.value.trim());
  const input = h('input.ws-in', { type: 'text', maxlength: '2000', spellcheck: 'false', 'aria-label': '写一句想写什么', placeholder: '比如：建安元年，我是刚被迎到许都的汉献帝',
    onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } } });
  return h('div.ws-g-seed', h('p', '还是空白的一卷。写一句想写什么，国师替你把朝代、年月、主角、各方势力拟好，过目再起稿；也可以照下面一样一样自己添。'),
    h('div', input, h('button.ws-pb.solid', { type: 'button', onclick: go }, '起稿')));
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
const GAUGES = ['intelligence', 'administration', 'military', 'valor', 'charisma', 'diplomacy', 'management', 'benevolence', 'integrity'];
// 一个人的样子：画像、名、年岁、身份、性格与所求、能力、小传（主角卡、定主角的右边同用）。of：身份那一行；at：在名录里第几位
function portrait(sc, c, at, of) {
  const label = (key) => labelAt(sc, ['characters', at, key]) || key;
  const line = (key) => (text(c[key]) ? h('p', h('i', label(key)), h('span', { title: text(c[key]) }, text(c[key]))) : null);
  const bars = GAUGES.filter((k) => typeof c[k] === 'number' && c[k] >= 0 && c[k] <= 100);
  return [h('div.ws-g-person', zhou({ name: String(c.name || ''), src: start.portrait(c.portrait) }),
    h('div', h('h4', String(c.name || '（未名）'), h('small', [Number.isFinite(c.age) ? c.age + ' 岁' : '', text(c.gender)].filter(Boolean).join(' · '))),
      h('p.of', of.filter(Boolean).join(' · ')), line('personality'), line('personalGoal'))),
  bars.length ? h('div.ws-g-bars', bars.map((k) => h('span', { '--at': c[k] / 100 }, h('i', label(k)), h('b', cnt(c[k]))))) : null,
  text(c.bio) ? h('p.ws-g-bio', text(c.bio)) : null];
}
function whoCard(ctx, facts, entry) {
  const sc = ctx.doc.scenario;
  const card = h('section.ws-g-card.ws-g-who');
  const title = (...acts) => h('h3', '主角', h('small', '玩家扮演的那一位'), h('span.ws-spacer'), acts);
  if (facts.state === 'pending') { add(card, title(), h('p.ws-hint', '核对中……')); return card; }
  if (facts.native) {
    add(card, title(), h('p.ws-g-note', '这一卷用原生开局（nativeStart）：开局身份在那里登记，可有几个。'),
      h('ul.ws-g-profiles', facts.profiles.map((p) => h('li' + (p.enabled && p.valid ? '' : '.off'), h('b', p.characterName || p.characterId || '？'), h('small', [p.factionName, roleKindLabel(p.roleKind)].filter(Boolean).join(' · '))))),
      facts.problems.length ? h('ul.ws-g-probs', facts.problems.map((t) => h('li', t))) : null,
      h('div.acts', h('button.ws-pb', { type: 'button', onclick: () => ctx.navigate({ chapter: 'misc', key: 'nativeStart' }) }, '看原生开局')));
    return card;
  }
  const ci = currentIndex(sc, entry);
  const c = ci >= 0 ? sc.characters[ci] : null;
  const pi = isPlain(sc.playerInfo) ? sc.playerInfo : {};
  const pick = (label, cls = '.bare') => h('button.ws-pb' + cls, { type: 'button', onclick: () => pickProtagonist(ctx) }, label);
  if (!c) {
    add(card, title(), h('p.ws-g-note', facts.problems[0] || '还没定主角。'), facts.problems.length > 1 ? h('ul.ws-g-probs', facts.problems.slice(1).map((t) => h('li', t))) : null,
      h('div.acts', arr(sc.characters).length ? pick('从名录里选主角', '.solid') : h('button.ws-pb', { type: 'button', onclick: () => addFirst(ctx, 'characters', 'peopleLineages') }, '先添一位人物')));
    return card;
  }
  const fi = factionOf(sc, c);
  const fac = fi >= 0 ? text(sc.factions[fi].name) : text(c.faction);
  const kind = roleKindLabel(facts.who && facts.who.roleKind);
  const role = PLAYER_ROLES.find(([v]) => v && v === String(pi.playerRole || ''));
  const as = role ? role[1] : /^君主$/.test(pi.playerRole || '') ? '一方之主' : text(pi.playerRole);
  const thin = [text(c.bio) ? '' : '小传', GAUGES.some((k) => typeof c[k] === 'number') ? '' : '能力'].filter(Boolean);
  const fill = ctx.say && thin.length ? entryAsks(sc, ['characters', ci])[0] : null;   // 只有个名字的：请国师补全这一条
  add(card, title(h('button.ws-pb.bare', { type: 'button', onclick: () => ctx.navigate(placeOf(['characters', ci])) }, '看此人'), pick('换主角')),
    portrait(sc, c, ci, [text(c.officialTitle) || text(c.title), fac, kind && kind !== '臣属身份' ? kind : '', as && as !== kind ? '玩家身份：' + as : '']),
    fill ? h('div.ws-g-bare', h('span', thin.join('、') + '还空着'), h('button.ws-pb.zhu', { type: 'button', title: fill.text, onclick: () => ctx.say(fill.text, { pin: fill.pin }) }, '请国师补全')) : null,
    facts.problems.length > 1 ? h('ul.ws-g-probs', facts.problems.slice(1).map((t) => h('li', t))) : null);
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
  const rulers = rulersOf(sc);   // 没在寻人时先列各方之主：最常做主角的就是他们
  const list = h('div.ws-g-plist.ws-scroll');
  const side = h('div.ws-g-pside');
  const search = h('input.ws-search', { placeholder: '寻人：名、字号、头衔', spellcheck: 'false', oninput: () => paintList() });
  const box = h('div.ws-g-pick', h('div.ws-g-pleft', search, list), side);

  function paintList() {
    const q = search.value.trim(), hits = findPeople(sc, q, 300);
    const row = (i) => {
      const c = chars[i];
      const dead = !start.isAlive(c);
      return h('button.ws-row' + (i === chosen ? '.on' : '') + (dead ? '.dead' : ''), { type: 'button', disabled: dead, title: dead ? '已故：不能做主角' : null,
        onclick: () => { chosen = i; role = undefined; assign = undefined; lead = true; paintList(); paintSide(); } },
        badge('characters', c, colorOf('characters', c, sc)), h('span', h('b', String(c.name || '（未名）')), h('small', [c.officialTitle || c.title, c.faction].filter(Boolean).map(String).join(' · ') || ' ')));
    };
    const rest = q ? hits : hits.filter((i) => !rulers.includes(i));
    put(list, !q && rulers.length ? [h('h5', '各方之主'), rulers.map(row), rest.length ? h('h5', '其余人物') : null] : null, rest.map(row),
      hits.length ? null : h('p.ws-hint', '名录里没有这样的人。'), hits.length >= 300 ? h('p.ws-hint', '只列前 300 位，再输几个字缩小范围。') : null);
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
      portrait(sc, c, chosen, [text(c.officialTitle) || text(c.title), plan.faction ? text(plan.faction.name) : text(c.faction) || '（无所属势力）', roleKindLabel(plan.roleKind)]),
      facSel, leadBox,
      h('label.ws-g-field', h('span', '玩家身份'), sel, h('small', '决定 AI 怎么称呼玩家、从哪个角度叙事。')),
      plan.dropped.length ? h('p.ws-g-note', '玩家档案里照' + (plan.samePerson ? '旧势力' : '旧主角') + '另写的 ' + cnt(plan.dropped.length) + ' 项（'
        + plan.dropped.slice(0, 5).map(piLabel).join('、') + (plan.dropped.length > 5 ? '……' : '') + '）会去掉，开局照'
        + (plan.samePerson ? '新势力' : '新主角') + '的档案。可撤销。') : null,
      plan.ops.length ? null : h('p.ws-hint', '已经是这样了，不必改。'));
  }
  paintList();
  paintSide();
  const dlg = juan({ title: '定主角', note: '玩家扮演谁', width: 'min(58rem, 92vw)', height: 'min(44rem, 84vh)', content: box,
    actions: [{ label: '定为主角', onclick: ({ close }) => {
      if (!plan || !plan.ops.length) { close('ok'); return; }
      const name = String(plan.person.name || '');
      doc.transact('定主角「' + name + '」', (tx) => { for (const o of plan.ops) { if (o.op === 'set') tx.set(o.segs, o.value); else tx.remove(o.segs); } });
      close('ok');
      ctx.notice('主角定为「' + name + '」' + (plan.dropped.length ? '；玩家档案去掉了 ' + plan.dropped.length + ' 项旧的' : ''), 'ok');
    } }] });
  dlg.el.querySelector('.q-yapai')?.classList.add('ws-go');
  setTimeout(() => search.focus(), 60);
}

const PI_LABEL = { characterTitle: '头衔', characterAge: '年龄', characterGender: '性别', characterPersonality: '性格', characterFaith: '信仰', characterCulture: '文化',
  characterBio: '小传', characterDesc: '简述', characterAppearance: '外貌', characterCharisma: '魅力', loyalty: '忠诚', ambition: '野心', intelligence: '智谋', valor: '武勇',
  military: '军事', benevolence: '仁德', administration: '政务', management: '管理', integrity: '廉节', diplomacy: '外交',
  factionType: '势力类型', factionLeader: '首领', factionLeaderTitle: '首领头衔', factionTerritory: '疆域', factionStrength: '实力', factionCulture: '势力文化',
  factionGoal: '势力目标', factionResources: '资源', factionDesc: '势力简述' };
const piLabel = (k) => PI_LABEL[k] || k;

// ---------- 开场试读 ----------
function readCard(ctx) {
  const { doc } = ctx;
  const o = start.opening(doc.scenario);
  const written = !!String(o.opening || '').trim();
  return h('section.ws-g-card.ws-g-read', h('h3', '开场试读', h('small', !written ? '开新局时，玩家头一眼读到的那段话' : o.full ? '与开新局时演的同一份' : '开发页没有游戏内核：从简，只有开场白与主角名'), h('span.ws-spacer'),
    written ? [h('button.ws-pb.bare', { type: 'button', onclick: () => writeOpening(ctx) }, '去改'), h('button.ws-pb', { type: 'button', onclick: () => showOpening(o) }, '展卷试读')] : null),
  written ? openingBody(o, true)
    : h('div.ws-g-bare', h('span', '还没写开场白'), h('button.ws-pb', { type: 'button', onclick: () => writeOpening(ctx) }, '去写'),
      ctx.say ? h('button.ws-pb.zhu', { type: 'button', onclick: () => ctx.say(openingBrief(doc.scenario), { pin: ['opening'] }) }, '请国师拟') : null));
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
