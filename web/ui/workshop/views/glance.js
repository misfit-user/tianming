// 剧本工坊 · 总览：一卷的头一叶。天头写能不能开局；版框里先是卷前一折，照书的次序自右往左——内封（题名、年号、开局年月，点它改卷面，体检过了钤一方「可」）、
// 绣像（主角）、开篇（开场白竖着排，点「试读」看开局时演的样子），底下一行记这一卷的大数，再往下是还可以办的事
// （体检、各章的缺漏归成一张单子，每件写清是什么、怎么办，能交国师的一点就把话拟好）。
// 认主角、算是不是一方之主照运行时的开局契约（适配层 workshop-start.js）；体检是国师内核的 preflight
// （免模型，只读一份草稿副本，与国师席「体检」同一套），话怎么说见 model/checkup.js；试读用开局仪典的同一份数据、同一套样子（screens.css 的 .opening）。
// ctx：{ doc, ui, notice, navigate(去哪一页), say(text, { pin })（交国师席，可空）, explain()（请国师讲解，可空）, idea(line)（立意起稿）, play()（试玩，可空）, confirm }
import { h, replaceChildren as put } from '../../core/dom.js';
import { juan, zhou } from '../../kit/index.js';
import { essentials, startDate, entryFacts, roleKindLabel, protagonistPlan, currentIndex, findPeople, rulersOf, factionOf, hasLeader, workList, PLAYER_ROLES } from '../model/glance.js';
import { CHAPTERS, GLANCE, chapterById, chapterFill, newEntity, entityTitle, labelAt, placeOf, topTitle } from '../model/catalog.js';
import { readIssues } from '../model/checkup.js';
import { ABILITIES } from '../model/digest.js';
import { chapterAsks, entryAsks, openingBrief, officeFacts, countEvents } from '../model/asks.js';
import * as start from '../../adapter/workshop-start.js';
import * as agent from '../../adapter/workshop-agent.js';
import { yin } from '../agent/seals.js';
import { rosterOf, searchRoster } from '../model/links.js';
import { badge, colorOf } from './face.js';
import { splitName } from './cover.js';
import { upright } from './upright.js';
import { slip } from './slip.js';
import { roster } from './roster.js';
import { lots } from './choice.js';
import { rosterRow } from './fields.js';
import { MISSING, pageSpine } from './chapter.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
const msg = (err) => String((err && err.message) || err || '未知错误');
const FIRST = 7;    // 单子先列这么多件，余下收着
const SEATS = 8;    // 原生开局的身份先列这么多位

// 体检挂在稿子上：同一修订号只跑一回（大卷取副本要一秒上下），稿子改了再到总览来才重跑
const checks = new WeakMap();

export function glanceView(ctx) {
  const { doc } = ctx;
  const sc = doc.scenario;
  const el = h('div.ws-chapter');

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
  const face = coverLeaf(ctx, sc), board = workBoard(ctx, items, entry, bare, face);
  const spine = pageSpine(ctx, GLANCE, [], null);
  el.append(board.head, h('div.ws-page', spine.el, h('div.ws-pane.ws-scroll', { dataset: { sk: 'glance' } },
    h('div.ws-g-fold', face, whoLeaf(ctx, facts, entry), bare && ctx.idea ? seedLeaf(ctx) : openingLeaf(ctx)),
    sumLine(ctx, sc), board.list)));
  return { el, where: () => ({ segs: null }), turn: spine.turn };
}

// 一折里各面的题头：一道竖栏，上头是题，底下是几件可做的事
const rubric = (title, note, ...acts) => h('header', h('h3', title), note ? h('small', upright(note)) : null, h('i'), acts);
const act = (label, onclick, title = null, cls = '') => h('button' + cls, { type: 'button', title, onclick }, label);

// ---------- 内封 ----------
// 横额记开局年月，当中题名（「甲·乙」乙写小些接在底下），右边年号、左边副题。整张是一枚钮：点它去改卷面
function coverLeaf(ctx, sc) {
  const [title, sub] = splitName(sc.name);
  const [main, ...rest] = title.split('·').map((x) => x.trim()).filter(Boolean), tail = rest.join('·');
  const d = startDate(sc), era = text(sc.era), dynasty = text(sc.dynasty);
  const long = [...(main || '未命名')].length + [...tail].length * .45 + (tail ? .4 : 0);   // 题有几个字长：字号照它放缩，太长的分两行
  return h('button.ws-g-cover', { type: 'button', title: '改卷面：剧本名、朝代、年号、难度……都在卷首的「要目」一页', '--n': String(long > 10 ? long / 2 : long), '--m': String([...sub].length || 1),
    onclick: () => ctx.navigate({ chapter: 'scenarioOpening', key: 'name' }) },
  h('span.top' + (d.ok ? '' : '.none'), d.ok ? d.text + '开局' : '还没定开局的年月'),
  h('span.sub', h('span', upright(sub))),
  h('span.name', h('b', upright(main || '未命名')), tail ? h('small', upright(tail)) : null),
  h('span.era', h('span', upright(era.includes(dynasty) ? era : [dynasty, era].filter(Boolean).join('·'))), Number.isFinite(d.perTurn) ? h('small', upright('每回合 ' + d.perTurn + ' 日')) : null));
}

// ---------- 这一卷的大数 ----------
// 「凡」几方、几人、几处……点哪一样去哪一页；一样都没有的卷不写这一行
function sumLine(ctx, sc) {
  const troops = arr(isPlain(sc.military) ? sc.military.initialTroops : null).length;
  const cells = Math.max(...['map', 'mapData'].map((k) => (isPlain(sc[k]) ? arr(sc[k].regions).length : 0)));
  const all = [['势力', arr(sc.factions).length, '方', 'factionsSociety', 'factions'], ['人物', arr(sc.characters).length, '人', 'peopleLineages', 'characters'],
    ['州县', cells, '处', 'adminMap', isPlain(sc.map) || !isPlain(sc.mapData) ? 'map' : 'mapData'], ['官职', officeFacts(sc).positions, '职', 'courtInstitutions', 'officeTree'],
    ['兵马', troops, '支', 'militaryFrontier', 'military', 'initialTroops'], ['事件', countEvents(sc.events), '件', 'eventsChronicle', 'events']].filter(([, n]) => n);
  if (!all.length) return null;
  return h('p.ws-g-sum', h('b', '凡'), all.map(([label, n, unit, chapter, key, sub]) => act([label, h('b', cnt(n)), unit], () => ctx.navigate({ chapter, key, sub }), '翻到「' + label + '」')));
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
// 天头：能不能开局；单子：还有哪几件可办，末一行是例行请国师核的几样。体检跑完（一秒上下）单子上再添它说的那几件；过了，内封上钤「可」
function workBoard(ctx, items, entry, bare, face) {
  const { doc } = ctx, sc = doc.scenario;
  const asks = CHAPTERS.flatMap((ch) => chapterAsks(sc, ch.id).map((x) => Object.assign({ chapter: ch.id }, x)));
  const lacks = CHAPTERS.flatMap((ch) => chapterFill(sc, ch.id).missing.map((key) => ({ chapter: ch.id, key, title: topTitle(key) })));
  const routine = asks.filter((x, i) => !x.found && asks.findIndex((y) => y.label === x.label) === i).sort((x, y) => /^看看/.test(y.label) - /^看看/.test(x.label));
  const pb = (cls, label, onclick, title) => act(label, onclick, title, '.ws-pb' + cls);
  const verdict = h('h2'), note = h('p');
  const again = pb('.bare', '重查', () => run(true), '不连模型，把这一卷再查一遍');
  const mend = pb('.shi', '一并请国师修', () => mend.ask());
  const head = h('header.ws-head', verdict, note, again, mend, ctx.explain && !bare ? pb('.shi', '讲讲这一卷', () => ctx.explain(), '只读：玩家处境、核心矛盾、关键人物、上手建议，讲在国师席上') : null);
  const list = h('ol.ws-g-work');
  const first = bare ? 3 : FIRST;
  let all = false, ok = null;   // ok：钤着「可」没有

  const paint = () => {
    const c = checks.get(doc), pf = c && c.pf;
    const rows = workList(sc, { items, asks, lacks, issues: pf ? [...readIssues(sc, pf.blockers, 'block'), ...readIssues(sc, pf.warnings)] : [] });
    const must = rows.filter((r) => r.level === 'must').length, blocks = rows.filter((r) => r.level === 'block');
    const running = !c || c.running;
    const [bad, word, line] = must ? [true, '还开不了局', '缺 ' + must + ' 样要紧的，从头一件办起']
      : blocks.length ? [true, '还开不了局', blocks.length + ' 样毛病挡着']
        : running && !pf ? [false, '体检中', '不连模型，查开局会不会被挡住']
          : c.err ? [true, '体检没跑完', msg(c.err)] : [false, '能开局', rows.length ? '下面 ' + rows.length + ' 件办了更好' : '没查出毛病'];
    verdict.className = bad ? 'bad' : '';
    verdict.textContent = word;
    put(note, line, running && pf ? h('i.ag-ink', { title: '体检中' }) : null);
    again.disabled = running;
    mend.hidden = !ctx.say || blocks.length < 2;
    mend.ask = () => ctx.say('修掉这些会挡住开局的毛病：\n' + blocks.map((r) => '- ' + (r.ask || r.text)).join('\n'));
    const pass = !!pf && !bad;
    if (pass && !ok) face.append(ok = yin('可', { cls: running ? '' : '.stamp' }));
    else if (!pass && ok) { ok.remove(); ok = null; }
    const shown = all || rows.length <= first + 1 ? rows : rows.slice(0, first);
    put(list, shown.map((r, i) => workRow(ctx, r, entry, { first: i === 0 && r.level === 'must' && !bare, hand: !bare })),
      shown.length < rows.length ? h('li.more', h('i'), act('还有 ' + cnt(rows.length - shown.length) + ' 件', () => { all = true; paint(); }, null, '.ws-pb.bare')) : null,
      ctx.say && routine.length && !bare ? h('li.ask', h('i'), h('div', routine.map((x) => act(x.label, () => ctx.say(x.text, { pin: x.pin }), x.text)))) : null);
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
    if (c.running) { list.paint = paint; c.cards.add(list); }
    paint();
  };
  run(false);
  return { head, list };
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
      r.fix ? b(r.fix.label, () => { doc.transact('补正：' + r.text, (tx) => { for (const o of r.fix.ops) tx.set(o.segs, o.value); }); ctx.notice('补上了', 'ok', { back: true }); }, '.zhu') : null,
      own ? b(own.label, own.run, first ? '.solid' : '') : r.key === 'lacks' ? b('去看', () => ctx.navigate({ chapter: r.chapter, key: MISSING })) : r.at ? b(r.go || '去看', () => ctx.navigate(placeOf(r.at))) : null,
      hand && ctx.say && r.ask ? b('请国师', () => ctx.say(r.ask, { pin: r.pin }), '.zhu', '把这件事拟成话放到国师席的笺上，看过再呈：' + r.ask) : null));
}

// 空白卷：开篇那一面先是一句话起稿，与开卷页正中那一格同一条路
function seedLeaf(ctx) {
  const go = () => ctx.idea(input.value.trim());
  const input = h('textarea', { rows: '4', maxlength: '2000', spellcheck: 'false', 'aria-label': '写一句想写什么', placeholder: '比如：建安元年，我是刚被迎到许都的汉献帝',
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } } });
  return h('section.ws-g-seed', rubric('起稿'), h('div', h('p', '还是空白的一卷。写一句想写什么，国师替你把朝代、年月、主角、各方势力拟好，过目再起稿；也可以照下面一样一样自己添。'),
    h('div.ws-jian', input, h('footer', act('起稿', go, null, '.ws-pb.solid')))));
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
// 一个人的样子：画像、名、年岁、身份、性格与所求、能力、小传（主角卡、定主角的右边同用）。of：身份那一行；at：在名录里第几位
function portrait(sc, c, at, of) {
  const label = (key) => labelAt(sc, ['characters', at, key]) || key;
  const line = (key) => (text(c[key]) ? h('p', h('i', label(key)), h('span', { title: text(c[key]) }, text(c[key]))) : null);
  const bars = ABILITIES.filter((k) => typeof c[k] === 'number' && c[k] >= 0 && c[k] <= 100);
  return [h('div.ws-g-person', zhou({ name: String(c.name || ''), src: start.portrait(c.portrait) }),
    h('div', h('h4', String(c.name || '（未名）'), h('small', [Number.isFinite(c.age) ? c.age + ' 岁' : '', text(c.gender)].filter(Boolean).join(' · '))),
      h('p.of', of.filter(Boolean).join(' · ')), line('personality'), line('personalGoal'))),
  bars.length ? h('div.ws-g-bars', bars.map((k) => h('span', { '--at': c[k] / 100 }, h('i', label(k)), h('b', cnt(c[k]))))) : null,
  text(c.bio) ? h('p.ws-g-bio', text(c.bio)) : null];
}
// 绣像：立像在前，往左一行行写是谁、什么性情、志在何处
function whoLeaf(ctx, facts, entry) {
  const sc = ctx.doc.scenario;
  const leaf = (cls, acts, ...body) => h('section.ws-g-who' + cls, rubric('主角', '', acts), body);
  const nobody = (line, ...acts) => leaf('.none', acts, h('div.ws-g-xiang', zhou({ name: '', src: '' })), h('div.ws-g-lines', h('p', line)));
  if (facts.state === 'pending') return nobody('核对中……');
  if (facts.native) {
    const go = () => ctx.navigate({ chapter: 'misc', key: 'nativeStart' });
    const seats = facts.profiles;
    return leaf('.none', act('原生开局', go, '这一卷用原生开局（nativeStart）：开局身份在那里登记，可有几个'), h('div.ws-g-lines', h('p', '开局时从这几位里挑：'),
      seats.slice(0, SEATS).map((p) => h('p' + (p.enabled && p.valid ? '' : '.off'), h('b', p.characterName || p.characterId || '？'), [p.factionName, roleKindLabel(p.roleKind)].filter(Boolean).join('·'))),
      seats.length > SEATS ? h('p', upright('……共 ' + seats.length + ' 位')) : null,
      facts.problems.map((t) => h('p.bad', upright(t)))));
  }
  const ci = currentIndex(sc, entry);
  const c = ci >= 0 ? sc.characters[ci] : null;
  if (!c) {
    return nobody(facts.problems[0] || '还没定主角。', arr(sc.characters).length ? act('定主角', () => pickProtagonist(ctx), '从名录里选一位', '.zhu') : act('先添一位人物', () => addFirst(ctx, 'characters', 'peopleLineages'), null, '.zhu'));
  }
  const pi = isPlain(sc.playerInfo) ? sc.playerInfo : {};
  const fi = factionOf(sc, c), fac = fi >= 0 ? text(sc.factions[fi].name) : text(c.faction);
  const kind = roleKindLabel(facts.who && facts.who.roleKind);
  const role = PLAYER_ROLES.find(([v]) => v && v === String(pi.playerRole || ''));
  const as = role ? role[1] : /^君主$/.test(pi.playerRole || '') ? '一方之主' : text(pi.playerRole);
  const thin = [text(c.bio) ? '' : '小传', ABILITIES.some((k) => typeof c[k] === 'number') ? '' : '能力'].filter(Boolean);
  const fill = ctx.say && thin.length ? entryAsks(sc, ['characters', ci])[0] : null;   // 只有个名字的：请国师补全这一条
  const labelOf = (key) => labelAt(sc, ['characters', ci, key]) || key;
  const line = (key) => (text(c[key]) ? h('p', h('i', labelOf(key)), upright(text(c[key]))) : null);
  const stats = ABILITIES.filter((k) => Number.isFinite(c[k]));
  return leaf('', [act('看此人', () => ctx.navigate(placeOf(['characters', ci]))), act('换主角', () => pickProtagonist(ctx))],
    h('div.ws-g-xiang', zhou({ name: String(c.name || ''), src: start.portrait(c.portrait) }), stats.length ? h('div.ws-g-stats', stats.map((k) => h('p', labelOf(k), upright(cnt(c[k]))))) : null),
    h('div.ws-g-lines', h('h4', String(c.name || '（未名）'), h('small', upright([Number.isFinite(c.age) ? c.age + ' 岁' : '', text(c.gender)].filter(Boolean).join('·')))),
      h('p.of', [text(c.officialTitle) || text(c.title), fac, kind && kind !== '臣属身份' ? kind : '', as && as !== kind ? '玩家身份：' + as : ''].filter(Boolean).join('·')),
      line('personality'), line('personalGoal'), facts.problems.slice(1).map((t) => h('p.bad', upright(t))),
      fill ? act(thin.join('、') + '还空着，请国师补全', () => ctx.say(fill.text, { pin: fill.pin }), fill.text, '.shi') : null));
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
  // 点开挑的两格：写着眼下是哪一样，点开是名录单、竖签；挑完重画右边，键盘落回这一格
  const homes = rosterOf(sc, 'faction');
  const face = (fk, label) => h('button.ws-in.ws-link.ws-sel', { type: 'button', 'aria-haspopup': 'listbox', dataset: { fk } }, h('span', label));
  const repaint = (fk) => { paintSide(); side.querySelector('[data-fk="' + fk + '"]')?.focus(); };
  const field = (name, el, note) => h('div.ws-g-field', h('span', name), el, h('small', note));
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
    const home = own >= 0 || !facs.length ? null : roster(face('home', String((facs[assign] && facs[assign].name) || '（未名势力）')), { hint: () => '寻势力：名、编号', find: (q) => searchRoster(homes, q), row: rosterRow(ctx, 'faction'),
      start: () => Math.max(0, homes.findIndex((r) => r.index === assign)), pick: (r) => { home.close(); assign = r.index; repaint('home'); } });
    const leadBox = bare ? h('label.ws-g-check1', h('input.ws-ck', { type: 'checkbox', checked: lead, onchange: (e) => { lead = e.target.checked; role = undefined; paintSide(); } }),
      h('span', '立为「' + String(bare.name || '这一方') + '」之主（这一方还没有首领）')) : null;
    const cur = plan.role === '君主' ? 'emperor' : plan.role, listed = PLAYER_ROLES.some(([v]) => v === cur);
    const as = slip(face('as', listed ? PLAYER_ROLES.find(([v]) => v === cur)[1] : cur), (close) => lots(listed ? PLAYER_ROLES : [[cur, cur]].concat(PLAYER_ROLES), cur,
      (v) => { close(true); if (v !== cur) { role = v; repaint('as'); } }), { cls: '.rack' });
    put(side,
      portrait(sc, c, chosen, [text(c.officialTitle) || text(c.title), plan.faction ? text(plan.faction.name) : text(c.faction) || '（无所属势力）', roleKindLabel(plan.roleKind)]),
      home ? field('所属势力', home.el, '此人还没归哪一方：归了才开得了局。') : own < 0 ? h('p.ws-hint.bad', '势力表是空的：先立一方势力，再定主角。') : null, leadBox,
      field('玩家身份', as.el, '决定 AI 怎么称呼玩家、从哪个角度叙事。未指定的，按是不是一方之主推。'),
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
      ctx.notice('主角定为「' + name + '」' + (plan.dropped.length ? '；玩家档案去掉了 ' + plan.dropped.length + ' 项旧的' : ''), 'ok', { back: true });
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

// ---------- 开篇 ----------
function openingLeaf(ctx) {
  const o = start.opening(ctx.doc.scenario), body = String(o.opening || '').trim();
  const page = h('div.ws-g-text' + (body ? '' : '.none'), (body || '还没写。开新局时，玩家头一眼读到的就是这段话。').split(/\n+/).map((p) => h('p', upright(p.trim()))));
  // 一面排不下的，末了淡下去
  if (globalThis.ResizeObserver) new ResizeObserver(() => page.classList.toggle('more', page.scrollWidth > page.clientWidth + 2)).observe(page);
  return h('section.ws-g-open', rubric('开场白', body ? [...body].length + ' 字' : '', body ? [
    act('试读', () => showOpening(o), o.full ? '照开新局时演的样子看一遍' : '开发页没有游戏内核：从简，只有开场白与主角名'), act('去改', () => writeOpening(ctx))]
    : [act('去写', () => writeOpening(ctx), null, '.zhu'), ctx.say ? act('请国师拟', () => ctx.say(openingBrief(ctx.doc.scenario), { pin: ['opening'] }), null, '.zhu') : null]), page);
}

// 与 screens/title.js 开新局时演的同一副样子：左开场白，右主角与开局戏眼
function openingBody(o) {
  const p = o.player || {};
  const who = h('div.who',
    zhou({ name: p.clean || p.name || '？', src: start.portrait(p.portrait) }),
    h('h4', p.clean || p.name || '（未定主角）'), p.title ? h('small', p.title) : null,
    p.bio ? h('small', { style: { textAlign: 'left', lineHeight: 1.7 } }, p.bio) : null,
    o.eyes && o.eyes.length ? h('ul.eyes', o.eyes.map((e) => h('li', h('b', e.ti), e.ds ? h('div', e.ds) : null))) : null);
  return h('div.opening', h('div.text', o.opening), who);
}

function showOpening(o) {
  const [title, note] = splitName(o.name);
  juan({ title: title || o.name || '开场', note: note || '', width: '58rem', content: openingBody(o) });
}
