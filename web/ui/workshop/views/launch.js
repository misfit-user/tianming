// 剧本工坊 · 开卷：从哪一卷起手。
// 上头一张给国师的长笺，照信的次序自右往左：题目与国师的名章、一行小引、几句样例，余下是竖着写话的朱丝栏，末了钤「呈」。
// 说一句想写什么，国师替你把卷面拟好（立意起稿，见 idea.js），过目、改过再起稿；不用国师就自己填，也可以从空白卷、剧本文件起。
// 底下一叶书目，一架一栏：接着写（上回没存的、工坊卷宗里的）；官方底本（取的是深拷贝：改的是自己的一份，官方卷原样不动）；
// 别处的稿（开卷目录里自撰的、桌面版剧本目录、旧工坊的卷宗）——没有的不列。
import { h, replaceChildren as put } from '../../core/dom.js';
import * as src from '../../adapter/workshop.js';
import { lastTalks } from '../../adapter/workshop-talks.js';
import { sweepBooks } from '../../adapter/workshop-books.js';
import { IDEA_SEEDS } from '../model/idea.js';
import { modelChip } from '../agent/connect.js';
import { press, yin } from '../agent/seals.js';
import { openIdea } from './idea.js';
import { cover, splitName } from './cover.js';
import { letterPad } from './letter.js';
import { whenText } from '../model/days.js';
import { oweOf } from '../model/talk.js';
import { upright } from './upright.js';

const SEEDS = 4;        // 样例一回摆几句
const MINE = 6;         // 自己的稿先列几卷，余下收着
const msg = (err) => String((err && err.message) || err || '未知的错');

// ctx：{ open(source, loader, opts)，notice(text)，confirm({ title, text, ok }) → Promise<bool>，refresh()，drafts：没存过的几份暂存，
//        say(text, { send })：交国师席（立意起稿起完稿把铺开的交代呈上，可空），guoshi：国师席在不在，
//        memo：{ line, seed, all } 重画时还在的几样（写了一半的话、样例翻到哪、稿列全了没有） }
export function launchView(ctx) {
  const mine = shelf('接着写', '存在本机', '你的稿，存在这台机器上');
  const books = shelf('官方底本', '取副本来改', '取一份副本来改，原卷不动');
  const others = shelf('别处的稿', '读进来是副本', '开卷读进来，原处的不动');
  const el = h('div.ws-launch.ws-scroll', { dataset: { sk: 'launch' } }, h('div.ws-lpage', letter(ctx), h('div.ws-mulu', mine.el, books.el, others.el)));
  mine.el.hidden = true;
  others.el.hidden = true;
  paintMine(ctx, mine);
  paintOfficial(ctx, books);
  paintOthers(ctx, others);
  return { el };
}

// 一架书：题头竖在左边，小注排得下才写；more：底下那一钮「还有几卷」，有它就不写小注
function shelf(title, note, whole) {
  const head = h('header', { title: whole }), body = h('div.ws-shelf-body');
  const more = (btn) => put(head, h('h3', title), btn ? null : h('small', note), h('i'), btn);
  more(null);
  return { el: h('section.ws-shelf', head, body), body, more };
}

// ---------- 跟国师说一句 ----------
function letter(ctx) {
  const { memo } = ctx;
  const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const f = fileIn.files && fileIn.files[0];
    if (!f) return;
    fileIn.value = '';
    ctx.open({ kind: 'file', ref: f.name, label: f.name }, async () => src.parseImport(await f.text()));
  } });
  const lot = (label, tip, run) => h('button', { type: 'button', title: tip, onclick: run }, h('span', label));
  // 不用国师的几条路
  const ways = [lot('自己填卷面', '朝代、年月、主角、势力，逐格自己填；得一副能开局的骨架', () => openIdea(ctx, { line: memo.line.trim() })),
    lot('空白卷', '只有几张空表：人物、势力、区划都自己添', () => ctx.open({ kind: 'blank', ref: '', label: '空白卷' }, async () => src.blankScenario())),
    lot('导入剧本文件', '一份 .json，旧工坊导出的也认；读进来是一份新稿，原文件不动', () => fileIn.click())];
  if (!ctx.guoshi) {
    return h('section.ws-qi', h('div.ws-jian.zong.chang.mo', h('header', h('h2', '起一卷')),
      h('p', h('span', '国师席没起来，'), h('span', '自己填几格也能起稿。')), h('div.ws-seeds', ways), fileIn));
  }

  const go = () => {
    const line = input.value.trim();
    if (!line) { input.focus(); ctx.notice('先说一句想写什么；不用国师，就点「自己填卷面」'); return; }
    openIdea(ctx, { line, read: true });
  };
  const input = letterPad({ value: memo.line, label: '跟国师说一句想写什么', fk: 'launch-line', placeholder: '什么年月，我是谁，眼前什么难处……', oninput: (v) => { memo.line = v; }, send: go });
  const seeds = h('div.ws-seeds');
  const paintSeeds = () => {
    const at = memo.seed || 0;
    put(seeds, h('header', h('span', '比如'), h('button', { type: 'button', onclick: () => { memo.seed = (at + SEEDS) % IDEA_SEEDS.length; paintSeeds(); } }, '换一批')),
      Array.from({ length: SEEDS }, (_, i) => IDEA_SEEDS[(at + i) % IDEA_SEEDS.length]).map((s) => lot(s.label.replace(/\s*·\s*/g, '·'), s.text, () => { input.value = memo.line = s.text; input.focus(); })));
  };
  paintSeeds();
  return h('section.ws-qi',
    h('div.ws-jian.zong.chang', h('header', h('h2', h('span', '一句话'), h('span', '起一卷')), yin('国师')),
      h('p', h('span', '说一句想写什么，'), h('span', '国师替你拟好卷面。')), seeds, input,
      press(h('button.ws-cheng', { type: 'button', title: '呈给国师，照这句拟卷面', 'aria-label': '呈给国师，照这句拟卷面', onclick: go }), '呈')),
    h('footer', modelChip({ notice: ctx.notice }).el, h('small', 'Enter 呈上 · Shift+Enter 换行'), h('i'), h('span', '不用国师'), ways, fileIn));
}

// ---------- 一卷 ----------
// name：封上题的卷名；small：小册；tag：贴在封上的一枚浮签（没存）；owe：国师那头等着你的；drop：删去这一稿
function book({ name, small = false, tag, title, sub, lines = [], owe, text, tip, open, drop, dropTip }) {
  const face = cover(name, { small });
  if (tag) face.append(h('i', tag));
  return h('div.ws-book' + (small ? '.small' : '') + (tag ? '.tagged' : ''),
    h('button.ws-book-main', { type: 'button', title: tip, onclick: open }, face,
      h('span.ws-book-txt', h('b', title), sub ? h('em', sub) : null, lines.filter(Boolean).map((t) => h('small', t)), owe ? h('small.owe', owe) : null, text ? h('span.p', text) : null)),
    drop ? h('button.ws-x', { type: 'button', title: dropTip, 'aria-label': dropTip, onclick: drop }, '×') : null);
}
const tally = (c, more) => [c.characters ? c.characters + ' 人' : '', c.factions ? c.factions + ' 方势力' : '', c.events ? c.events + ' 件事' : ''].concat(more || []).filter(Boolean).join(' · ');

// ---------- 接着写 ----------
function paintMine(ctx, s) {
  const lay = (projects, talks) => {
    // 一卷又有没存的一份的，国师那头等着什么，写在没存的那一份上
    const saved = new Set(projects.map((p) => p.id)), wet = new Set(ctx.drafts.map((r) => src.bookOf(r.id)));
    const drafts = ctx.drafts.map((r) => { const id = src.bookOf(r.id); return draftBook(ctx, r, talks.get(id), saved.has(id)); });
    const shown = ctx.memo.all ? projects : projects.slice(0, Math.max(0, MINE - drafts.length));
    s.el.hidden = !drafts.length && !projects.length;
    put(s.body, drafts, shown.map((p) => mineBook(ctx, p, wet.has(p.id) ? null : talks.get(p.id))));
    s.more(projects.length > shown.length ? h('button', { type: 'button', onclick: () => { ctx.memo.all = true; ctx.refresh(); } }, upright('还有 ' + (projects.length - shown.length) + ' 卷')) : null);
  };
  lay([], new Map());
  src.listProjects().then(async (all) => {
    const books = new Set(all.map((x) => src.bookOf(x.id)));
    let talks = new Map();
    try { talks = await lastTalks(books); } catch (err) { console.warn('[workshop] 各卷说到哪儿读不出', err); }
    lay(all.filter((x) => !String(x.id).startsWith('__')), talks);
    sweepBooks(books).catch((err) => console.warn('[workshop] 没主的资料没清掉', err));
  }).catch((err) => { s.el.hidden = false; s.body.append(h('p.ws-none', '卷宗读不出：' + msg(err))); });
}
// 国师那头停在哪一步（m：那一卷末了一段话的摘要，见 agent/desk.js 的 standingOf）
const saidOf = (m) => (m && m.turns ? '跟国师说过 ' + m.turns + ' 轮' : '');
// 弃稿、删稿：这一卷一份也不剩了，跟国师说过的话也随着去
const alsoTalk = (m) => (saidOf(m) ? '跟国师说过的话也一并丢掉，' : '');
// saved：卷宗里另有存好的一份
function draftBook(ctx, r, m, saved) {
  return book({ name: r.name, small: true, tag: r.idle ? '' : '没存', title: splitName(r.name)[0] || '未命名剧本', sub: r.era, lines: [r.idle ? [whenText(r.updatedAt), saidOf(m)].filter(Boolean).join(' · ') : '暂存于 ' + whenText(r.updatedAt), baseOf(r)], owe: oweOf(m).join(''),
    tip: r.idle ? '接着上回跟国师说的话' : '接着上回没存的稿子写', open: () => ctx.open({ kind: 'resume', ref: r.id, label: (r.source && r.source.label) || '暂存' }, () => src.loadProject(r.id)),
    dropTip: '弃去这份暂存', drop: async () => {
      if (!(await ctx.confirm({ title: '弃稿', text: '弃去' + (r.idle ? '' : '上回没存的') + '「' + (r.name || '未命名剧本') + '」？' + alsoTalk(saved ? null : m) + '弃了找不回。', ok: '弃去' }))) return;
      await src.deleteProject(r.id);
      ctx.refresh();
    } });
}
const NO_BASE = new Set(['blank', 'idea', 'project']);   // 从空白、立意起的，没有底本可说
const baseOf = (p) => (p.source && p.source.label && !NO_BASE.has(p.source.kind) && p.source.label !== p.name ? '底本：' + splitName(p.source.label)[0] : '');
function mineBook(ctx, p, m) {
  const [title, sub] = splitName(p.name);
  return book({ name: p.name, small: true, title: title || '未命名剧本', sub: p.era || sub,
    lines: [[whenText(p.updatedAt), p.counts ? tally({ characters: p.counts.characters, factions: p.counts.factions }) : ''].filter(Boolean).join(' · '), baseOf(p)], owe: oweOf(m).join(''),
    tip: '接着写「' + (p.name || '未命名剧本') + '」', open: () => ctx.open({ kind: 'project', ref: p.id, label: p.name }, () => src.loadProject(p.id)),
    dropTip: '从卷宗里删去这一稿', drop: async () => {
      if (!(await ctx.confirm({ title: '删稿', text: '从工坊卷宗里删去「' + (p.name || '未命名剧本') + '」？' + alsoTalk(m) + '删了找不回。', ok: '删去' }))) return;
      await src.deleteProject(p.id);
      ctx.refresh();
    } });
}

// ---------- 官方底本 ----------
function paintOfficial(ctx, s) {
  put(s.body, h('div.ws-busy', h('i'), '取目录', h('i')));
  src.officialList().then((list) => put(s.body, list.length ? list.map((e, i) => {
    const [title, sub] = splitName(e.name);
    return book({ name: e.name, title, sub, lines: [[e.era, e.role].filter(Boolean).join(' · '), tally(e.counts || {})], text: e.background,
      tip: '以「' + e.name + '」为底本起一卷', open: () => ctx.open({ kind: 'official', ref: e.id, label: e.name }, () => src.openOfficial(e.id), { slow: e.bytes > 8e6 }) });
  }) : h('p.ws-none', '没有找到官方剧本目录。')), (err) => put(s.body, h('p.ws-none', '官方剧本目录读不出：' + msg(err))));
}

// ---------- 别处的稿 ----------
// 每处各取各的，取到才列；读不出的说一声在哪一处
function paintOthers(ctx, s) {
  const slots = ['game', 'desk', 'old'].map(() => h('div.ws-lrows', { hidden: true }));
  put(s.body, slots);
  const fill = (slot, rows) => { if (!rows.length) return; put(slot, rows); slot.hidden = false; s.el.hidden = false; };
  const row = (from, name, note, verb, open) => h('button.ws-lrow', { type: 'button', onclick: open }, h('i', from), h('span', h('b', name), note ? h('small', note) : null), h('em', verb));
  const failed = (from) => (err) => [h('p.ws-lrow', h('i', from), h('small', '读不出：' + msg(err)))];
  if (src.env.kernel()) {
    src.gameList().then((rows) => rows.map((r) => row('开卷目录', r.name, [r.era, r.role].filter(Boolean).join(' · '), '开卷',
      () => ctx.open({ kind: 'game', ref: r.id, label: r.name, gameId: r.id }, async () => src.openGame(r.id)))), failed('开卷目录')).then((rows) => fill(slots[0], rows));
  }
  if (src.env.desktop()) {
    src.desktopList().then((rows) => (rows || []).map((r) => row('剧本目录', r.name, r.modified, '开卷',
      () => ctx.open({ kind: 'desktop', ref: r.name, label: r.name }, () => src.openDesktop(r.name)))), failed('剧本目录')).then((rows) => fill(slots[1], rows));
  }
  src.legacyList().then((rows) => rows.map((r) => row('旧工坊', r.name, whenText(r.updatedAt), '搬来',
    () => ctx.open({ kind: 'legacy', ref: r.id, label: r.name }, () => src.openLegacy(r.id)))), () => []).then((rows) => fill(slots[2], rows));
}
