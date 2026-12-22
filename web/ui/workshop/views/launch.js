// 剧本工坊 · 开卷：从哪一卷起手。
// 正中一格：跟国师说一句想写什么，国师替你把卷面拟好（立意起稿，见 idea.js），过目、改过再起稿；
// 不用国师就自己填，也可以从空白卷、剧本文件起。
// 底下三架：接着写（上回没存的、工坊卷宗里的）；官方底本（取的是深拷贝：改的是自己的一份，官方卷原样不动）；
// 别处的稿（开卷目录里自撰的、桌面版剧本目录、旧工坊的卷宗）——没有的不列。
import { h, replaceChildren as put } from '../../core/dom.js';
import { sealButton } from '../../kit/index.js';
import * as src from '../../adapter/workshop.js';
import { IDEA_SEEDS } from '../model/idea.js';
import { modelChip } from '../agent/connect.js';
import { icon } from '../agent/icons.js';
import { openIdea } from './idea.js';
import { cover, splitName } from './cover.js';

const SEEDS = 4;        // 样例一回摆几句
const MINE = 6;         // 自己的稿先列几卷，余下收着
const msg = (err) => String((err && err.message) || err || '未知的错');

// 今天、昨天的写几点几分，今年的写月日，再早的写年月日
export function whenText(iso, now = new Date()) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return String(iso || '');
  const pad = (n) => String(n).padStart(2, '0');
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(now) - day(d)) / 86400000);
  if (ago === 0) return '今天 ' + hm;
  if (ago === 1) return '昨天 ' + hm;
  return (d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + ' 年 ') + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日' + (ago > 1 && ago < 30 ? ' ' + hm : '');
}

// ctx：{ open(source, loader, opts)，notice(text)，confirm({ title, text, ok }) → Promise<bool>，refresh()，drafts：没存过的几份暂存，
//        say(text, { send })：交国师席（立意起稿起完稿把铺开的交代呈上，可空），guoshi：国师席在不在，
//        memo：{ line, seed, all } 重画时还在的几样（写了一半的话、样例翻到哪、稿列全了没有） }
export function launchView(ctx) {
  const mine = shelf('接着写', '你的稿，存在这台机器上');
  const books = shelf('官方底本', '取一份副本来改，原卷不动');
  const others = shelf('别处的稿', '开卷读进来，原处的不动');
  const el = h('div.ws-launch.ws-scroll', { dataset: { sk: 'launch' } }, h('div.ws-lpage', askBox(ctx), mine.el, books.el, others.el));
  mine.el.hidden = true;
  others.el.hidden = true;
  paintMine(ctx, mine);
  paintOfficial(ctx, books);
  paintOthers(ctx, others);
  return { el };
}

function shelf(title, note) {
  const act = h('span.ws-shelf-act');
  const body = h('div.ws-shelf-body');
  return { el: h('section.ws-shelf', h('h3', title, h('small', note), act), body), act, body };
}

// ---------- 跟国师说一句 ----------
function askBox(ctx) {
  const { memo } = ctx;
  const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const f = fileIn.files && fileIn.files[0];
    if (!f) return;
    fileIn.value = '';
    ctx.open({ kind: 'file', ref: f.name, label: f.name }, async () => src.parseImport(await f.text()));
  } });
  const plain = (ic, label, tip, run) => h('button.ws-pb.bare', { type: 'button', title: tip, onclick: run }, icon(ic), label);
  const byHand = () => openIdea(ctx, { line: memo.line.trim() });
  const ways = h('div.ws-ways',
    ctx.guoshi ? plain('pen', '自己填卷面', '朝代、年月、主角、势力，逐格自己填；得一副能开局的骨架', byHand) : null,
    plain('doc', '空白卷', '只有几张空表：人物、势力、区划都自己添', () => ctx.open({ kind: 'blank', ref: '', label: '空白卷' }, async () => src.blankScenario())),
    plain('clip', '导入剧本文件', '一份 .json，旧工坊导出的也认；读进来是一份新稿，原文件不动', () => fileIn.click()), fileIn);

  const seal = sealButton({ chars: ['師'], size: '3rem', rotate: -4, title: '国师' });
  seal.tabIndex = -1;
  seal.setAttribute('aria-hidden', 'true');
  if (!ctx.guoshi) {
    return h('section.ws-ask', h('header', seal, h('h2', '起一卷')), h('p', '国师席没起来。自己填卷面也能起稿：朝代、年月、主角、势力，几格就够开局。'),
      h('div.ws-ways', h('button.ws-pb.solid', { type: 'button', onclick: byHand }, '填卷面')), ways);
  }

  const go = () => {
    const line = input.value.trim();
    if (!line) { input.focus(); ctx.notice('先说一句想写什么；不用国师，就点「自己填卷面」'); return; }
    openIdea(ctx, { line, read: true });
  };
  const input = h('textarea.ws-ask-in', { rows: 3, maxlength: '2000', spellcheck: 'false', value: memo.line, 'aria-label': '跟国师说一句想写什么', dataset: { fk: 'launch-line' },
    placeholder: '想写哪一段？比如：建安元年，我是刚被迎到许都的汉献帝，名分在我，兵权不在我。',
    oninput: () => { memo.line = input.value; },
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } } });
  const chip = modelChip({ notice: ctx.notice });
  const seeds = h('div.ws-seeds');
  const paintSeeds = () => {
    const at = memo.seed || 0;
    put(seeds, h('span', '比如'), Array.from({ length: SEEDS }, (_, i) => IDEA_SEEDS[(at + i) % IDEA_SEEDS.length]).map((s) =>
      h('button', { type: 'button', title: s.text, onclick: () => { input.value = memo.line = s.text; input.focus(); } }, s.label)),
    h('button.turn', { type: 'button', onclick: () => { memo.seed = (at + SEEDS) % IDEA_SEEDS.length; paintSeeds(); } }, '换一批'));
  };
  paintSeeds();
  return h('section.ws-ask',
    h('header', seal, h('h2', '一句话，起一卷')),
    h('p', '什么年月、玩家是谁、眼前什么难处，说一句就行。国师替你把卷面拟好，你过目、改过再起稿。'),
    h('div.ws-ask-box', input, h('div.ws-ask-bar', h('small', 'Enter 呈上 · Shift+Enter 换行'), h('span.ws-spacer'), chip.el,
      h('button.ws-ask-go', { type: 'button', onclick: go }, '起稿', icon('up')))),
    seeds, ways);
}

// ---------- 一卷 ----------
// tag：贴在封上的一签（没存）；drop：删去这一稿
function book({ face, tag, title, sub, lines = [], text, tip, open, drop, dropTip }) {
  return h('div.ws-book' + (tag ? '.tagged' : ''),
    h('button.ws-book-main', { type: 'button', title: tip, onclick: open }, face,
      h('span.ws-book-txt', h('b', title, tag ? h('i', tag) : null), sub ? h('em', sub) : null, lines.filter(Boolean).map((t) => h('small', t)), text ? h('span.p', text) : null)),
    drop ? h('button.ws-book-x', { type: 'button', title: dropTip, 'aria-label': dropTip, onclick: drop }, '×') : null);
}
const tally = (c, more) => [c.characters ? c.characters + ' 人' : '', c.factions ? c.factions + ' 方势力' : '', c.events ? c.events + ' 件事' : ''].concat(more || []).filter(Boolean).join(' · ');

// ---------- 接着写 ----------
function paintMine(ctx, s) {
  const drafts = ctx.drafts.map((r) => draftBook(ctx, r));
  s.el.hidden = !drafts.length;
  put(s.body, drafts);
  src.listProjects().then((all) => {
    const rows = all.filter((x) => !String(x.id).startsWith('__'));
    const shown = ctx.memo.all ? rows : rows.slice(0, Math.max(0, MINE - drafts.length));
    s.el.hidden = !drafts.length && !rows.length;
    put(s.body, drafts, shown.map((p) => mineBook(ctx, p)));
    put(s.act, rows.length > shown.length ? h('button.ws-pb.bare', { type: 'button', onclick: () => { ctx.memo.all = true; ctx.refresh(); } }, '还有 ' + (rows.length - shown.length) + ' 卷') : null);
  }).catch((err) => { s.el.hidden = false; put(s.body, drafts, h('p.ws-none', '卷宗读不出：' + msg(err))); });
}
function draftBook(ctx, r) {
  return book({ face: cover(r.name, { small: true }), tag: '没存', title: splitName(r.name)[0] || '未命名剧本', sub: r.era, lines: ['暂存于 ' + whenText(r.updatedAt), baseOf(r)],
    tip: '接着上回没存的稿子写', open: () => ctx.open({ kind: 'resume', ref: r.id, label: (r.source && r.source.label) || '暂存' }, () => src.loadProject(r.id)),
    dropTip: '弃去这份暂存', drop: async () => {
      if (!(await ctx.confirm({ title: '弃稿', text: '弃去上回没存的「' + (r.name || '未命名剧本') + '」？弃了找不回。', ok: '弃去' }))) return;
      await src.deleteProject(r.id);
      ctx.refresh();
    } });
}
const NO_BASE = new Set(['blank', 'idea', 'project']);   // 从空白、立意起的，没有底本可说
const baseOf = (p) => (p.source && p.source.label && !NO_BASE.has(p.source.kind) && p.source.label !== p.name ? '底本：' + splitName(p.source.label)[0] : '');
function mineBook(ctx, p) {
  const [title, sub] = splitName(p.name);
  return book({ face: cover(p.name, { small: true }), title: title || '未命名剧本', sub: p.era || sub,
    lines: [whenText(p.updatedAt) + (p.counts ? ' · ' + tally({ characters: p.counts.characters, factions: p.counts.factions }) : ''), baseOf(p)],
    tip: '接着写「' + (p.name || '未命名剧本') + '」', open: () => ctx.open({ kind: 'project', ref: p.id, label: p.name }, () => src.loadProject(p.id)),
    dropTip: '从卷宗里删去这一稿', drop: async () => {
      if (!(await ctx.confirm({ title: '删稿', text: '从工坊卷宗里删去「' + (p.name || '未命名剧本') + '」？删了找不回。', ok: '删去' }))) return;
      await src.deleteProject(p.id);
      ctx.refresh();
    } });
}

// ---------- 官方底本 ----------
function paintOfficial(ctx, s) {
  put(s.body, h('div.ws-busy', h('i'), '取目录', h('i')));
  src.officialList().then((list) => put(s.body, list.length ? list.map((e, i) => {
    const [title, sub] = splitName(e.name);
    return book({ face: cover(e.name, { tone: i }), title, sub, lines: [[e.era, e.role].filter(Boolean).join(' · '), tally(e.counts || {})], text: e.background,
      tip: '以「' + e.name + '」为底本起一卷', open: () => ctx.open({ kind: 'official', ref: e.id, label: e.name }, () => src.openOfficial(e.id), { slow: e.bytes > 8e6 }) });
  }) : h('p.ws-none', '没有找到官方剧本目录。')), (err) => put(s.body, h('p.ws-none', '官方剧本目录读不出：' + msg(err))));
}

// ---------- 别处的稿 ----------
// 每处各取各的，取到才列；读不出的说一声在哪一处
function paintOthers(ctx, s) {
  const slots = ['game', 'desk', 'old'].map(() => h('div.ws-lrows', { hidden: true }));
  put(s.body, slots);
  const fill = (slot, rows) => { if (!rows.length) return; put(slot, rows); slot.hidden = false; s.el.hidden = false; };
  const row = (from, name, note, label, open) => h('div.ws-lrow', h('i', from), h('div', h('b', name), note ? h('small', note) : null), h('button.ws-pb', { type: 'button', onclick: open }, label));
  const failed = (from) => (err) => [h('div.ws-lrow', h('i', from), h('small', '读不出：' + msg(err)))];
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
