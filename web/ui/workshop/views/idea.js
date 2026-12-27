// 剧本工坊 · 立意起稿：一句话说想写什么，国师替你把卷面各格填好；过目、改过，得一副能开局的骨架
// （model/idea.js，纯函数）。不用国师，几格自己填也一样起稿。
// 照手卷铺开，自右往左：给国师的一张笺（你的话写墨字，国师在笺尾批朱字）、一张刻印的卷面、一叶边填边写出来的内封，内封底下是差事单。
// 国师填的是朱字，动过手的换成墨字、归你：再请国师拟一回，动过手的不改，他照着你的来。
// 差事单上勾了的几样，起稿后把分步的交代呈给国师（没接模型时话留在国师笺上，席上示接模型）。
// ctx：{ open(source, loader, { unsaved, then })，say(text, { send })（交国师席，可空），guoshi：国师席在不在，memo：{ line }（起了稿就清掉），notice(text) }
import { h, replaceChildren as put } from '../../core/dom.js';
import { unroll } from './scroll.js';
import * as src from '../../adapter/workshop.js';
import * as agent from '../../adapter/workshop-agent.js';
import { PLAYER_ROLES } from '../model/glance.js';
import { IDEA_TASKS, COVER_TOOL, COVER_SYSTEM, coverAsk, coverFields, coverSoFar, normIdea, checkIdea, ideaScenario, ideaBrief, autoName, eraLabel, yearLabel } from '../model/idea.js';
import { ringOf } from '../model/layout.js';
import { modelChip } from '../agent/connect.js';
import { press, yin } from '../agent/seals.js';
import { coverFace } from './cover.js';
import { letterPad } from './letter.js';
import { lots } from './choice.js';
import { slip } from './slip.js';

// 立意起稿不替人选「按是否一方之主推」：这里的主角是新立的，身份照勾的来
const ROLES = PLAYER_ROLES.filter(([k]) => k !== '');
const msg = (err) => String((err && err.message) || err || '未知的错');
// 交给国师时，作者自己填的几格各叫什么
const KEPT = { dynasty: '朝代', year: '开局年（公元）', month: '月', day: '日', era: '年号纪年', heroName: '主角姓名', heroTitle: '主角头衔', faction: '主角所属势力', leader: '这一方的首领', rivals: '别的势力', name: '卷名', pitch: '设想' };
const ASIDE = 90;   // 国师拿不准的话，笺尾至多抄这么多字，全文搁在签上

// 都写着，圈一个。words：[[值, 词, 签上的话]…]
function circle(label, words, cur, onpick) {
  const all = words.map(([v, text, title]) => h('button' + ringOf(text), { type: 'button', title, onclick: () => { if (v !== cur) { set(v); onpick(); } } }, text));
  const set = (v) => { cur = v; all.forEach((b, i) => { const on = words[i][0] === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); };
  set(cur);
  return { el: h('span.ws-tg', { role: 'group', 'aria-label': label }, all), get value() { return cur; }, set value(v) { set(v); } };
}

// line：写在笺上的那一句；read：一展开就请国师照它拟
export function openIdea(ctx, { line = '', read = false } = {}) {
  const f = {};              // 卷面上的各格
  const box = {};            // 各格连着名目的那一框：国师填的写朱字
  const why = {};            // 各格末一行小注：填错了哪里、元年是哪年
  const mine = new Set();    // 自己动过手的
  const byHim = new Set();   // 国师填的
  let touched = false;       // 按过一回「起稿」才说没填的
  let reading = null;        // 国师正在拟（AbortController）
  let saidOnce = false;      // 拟成过一回：再呈就是重拟

  // ---------- 卷面：一格一问，名目在上，字写在底下 ----------
  const mark = (key) => box[key].classList.toggle('by', byHim.has(key));
  const hand = (key) => { mine.add(key); byHim.delete(key); mark(key); paint(); };
  const typed = (key) => ({ name: key, spellcheck: 'false', autocomplete: 'off', oninput: () => hand(key) });
  const inp = (key, attrs) => (f[key] = h('input.ws-in', { ...typed(key), ...attrs }));
  const cell = (key, label, wide, ...body) => (box[key] = h('label.ws-i-ge', { '--k': String(wide) }, h('span', label), body, why[key] = h('small')));
  const group = (key, label, wide, ...body) => (box[key] = h('div.ws-i-ge', { '--k': String(wide) }, h('span', label), h('div.ws-i-hang', body), why[key] = h('small')));   // 一格里有好几样要填、要圈的
  const blank = (key, unit) => (box[key] = h('label.ws-i-kong', f[key], h('span', unit)));   // 夹在字句里的空
  const more = (key) => (box[key] = h('span.ws-i-more', f[key]));                            // 圈了某一样才要写的

  inp('name', { maxlength: '60' });
  inp('dynasty', { placeholder: '国号或朝代名', maxlength: '24' });
  inp('year', { 'aria-label': '开局那一年（公元）', inputmode: 'numeric', maxlength: '6' });
  inp('month', { 'aria-label': '开局的月份', placeholder: '1', inputmode: 'numeric', maxlength: '2' });
  inp('day', { 'aria-label': '开局的日子', placeholder: '1', inputmode: 'numeric', maxlength: '2' });
  inp('era', { placeholder: '某某元年', maxlength: '16' });
  inp('heroName', { placeholder: '玩家扮演的那一位', maxlength: '24' });
  inp('heroTitle', { placeholder: '可空', maxlength: '24' });
  inp('faction', { maxlength: '24' });
  inp('leader', { 'aria-label': '这一方的首领', placeholder: '姓名，可空', maxlength: '24' });
  inp('custom', { 'aria-label': '自定的身份', placeholder: '一句话说玩家是谁', maxlength: '24' });
  f.rivals = h('textarea.ws-in', { ...typed('rivals'), rows: 1, placeholder: '对手、邻邦、内里的几股力量，顿号隔开；可空', maxlength: '200' });
  f.pitch = h('textarea.ws-in', { ...typed('pitch'), placeholder: '时势、主要的矛盾、玩家的处境与难处。国师照这段铺开；可空。', maxlength: '4000' });
  f.fictional = circle('写史实还是虚构', [['no', '史实', '依托真实历史：国师照史料考据人物、年代'], ['yes', '虚构', '架空：不拿正史卡人物与年代']], 'no', () => hand('fictional'));
  f.lead = circle('这一方之主是谁', [['me', '主角自己'], ['other', '另有其人']], 'me', () => { hand('lead'); if (f.lead.value === 'other') f.leader.focus(); });
  // 玩家身份：点开一排竖签，抽一支
  const roleName = h('span');
  const roleSlip = slip(h('button.ws-in.ws-link.ws-sel', { type: 'button', 'aria-haspopup': 'listbox', 'aria-label': '玩家身份' }, roleName),
    (close) => lots(ROLES, f.role.value, (v) => { close(true); f.role.value = v; hand('role'); if (v === 'custom') f.custom.focus(); }), { cls: '.rack' });
  let role = '';
  f.role = { get value() { return role; }, set value(v) { role = v; roleName.textContent = ROLES.find(([k]) => k === v)[1]; } };
  f.role.value = 'emperor';
  const setField = (key, v) => { f[key].value = key === 'lead' ? (v ? 'me' : 'other') : key === 'fictional' ? (v ? 'yes' : 'no') : v; };

  const part = (title, ...cells) => h('section', h('h4', title), h('div', cells));
  const form = h('div.ws-i-biao.ws-scroll',
    part('开局', cell('dynasty', '朝代', 4, f.dynasty), cell('era', '年号纪年', 4, f.era), group('fictional', '写史实还是虚构', 4, f.fictional.el),
      group('date', '开局之日', 7, '公元', blank('year', '年'), blank('month', '月'), blank('day', '日')), cell('name', '卷名', 5, f.name)),
    part('主角', cell('heroName', '姓名', 4, f.heroName), cell('heroTitle', '头衔', 4, f.heroTitle), group('role', '玩家身份', 4, roleSlip.el, more('custom')),
      cell('faction', '所属势力', 4, f.faction), group('lead', '这一方之主', 8, f.lead.el, more('leader'))),
    part('各方', cell('rivals', '别的势力', 12, f.rivals)),
    part('设想', cell('pitch', '这一局写什么', 12, f.pitch)));

  // ---------- 左边：写出来的内封；差事单 ----------
  const tasks = IDEA_TASKS.map((t) => ({ t, tick: h('input.ws-ck', { type: 'checkbox', checked: t.id !== 'offices', onchange: () => paint() }) }));
  const leaf = h('div.ws-i-ye');
  const side = h('div.ws-i-side.ws-scroll', leaf,
    ctx.say ? h('section', h('h4', '差事单', h('small', '起稿后国师照单办')),
      h('ul', tasks.map(({ t, tick }) => h('li', h('label', tick, h('b', t.label), h('small', t.note)))))) : null);
  const word = h('p.ws-i-word');   // 卷脚「起稿」旁边：还差哪几样

  // ---------- 右首：给国师的笺 ----------
  f.line = letterPad({ value: line, label: '一句话说想写什么', placeholder: '什么年月，我是谁，眼前什么难处……', send: () => readLine() });
  const chip = ctx.guoshi ? modelChip({ notice: ctx.notice, saved: () => sayNow('') }) : null;
  const seal = h('button.ws-cheng', { type: 'button', onclick: () => (reading ? stopReading() : readLine()) });
  const told = h('p.ws-i-told', { role: 'status' });
  const letter = ctx.guoshi ? h('div.ws-i-han', h('div.ws-jian.zong', f.line, told, seal), chip.el) : null;

  // 笺尾国师的话。full：接口报的错、拿不准的话往往一大段，先抄头一截，全文搁在签上
  function sayNow(text, tone = '', full = '') {
    told.className = 'ws-i-told' + (tone ? ' ' + tone : '');
    told.dataset.tiao = full;
    put(told, text || (agent.loaded() && !agent.apiState().ready ? '还没接模型。接上了，国师照这句替你填；不接，就自己填左边几格。' : '写完呈上，国师照这句把左边各格填好。'), tone === 'busy' ? h('i.ws-i-ink') : tone ? h('span.shi') : null);
    const tip = reading ? '停下' : saidOnce ? '照这句再拟一回：你动过手的几格不改' : '呈给国师，照这句拟卷面';
    press(seal, reading ? '停' : '呈', reading ? { paste: 'mo' } : {});
    seal.dataset.tiao = tip;
    seal.setAttribute('aria-label', tip);
  }
  const stopReading = () => { if (!reading) return; const ac = reading; reading = null; ac.abort(); sayNow('停了笔。填到的几格都留着，余下自己补，或再呈一回。', 'bad'); paint(); };

  // 国师填：自己动过手的不改
  function fillIn(fields) {
    for (const [k, v] of Object.entries(fields)) {
      if (mine.has(k)) continue;
      byHim.add(k);
      setField(k, v);
      mark(k);
    }
    paint();
  }
  async function readLine() {
    const said = f.line.value.trim();
    if (reading) return;
    if (!said) { f.line.focus(); sayNow('先写一句：什么年月、我是谁、眼前什么难处。', 'bad'); return; }
    const ac = reading = new AbortController();
    sayNow('国师就座', 'busy');
    try { await agent.ensure(); } catch (err) { if (reading === ac) { reading = null; sayNow('国师没就座：' + msg(err), 'bad'); } return; }
    if (reading !== ac) return;
    if (!agent.apiState().ready) {
      reading = null;
      chip.paint();
      if (!mine.has('pitch') && !f.pitch.value.trim()) { f.pitch.value = said; paint(); }   // 话先搁进设想：自己填齐几格也起得了稿
      sayNow('');
      return;
    }
    // 上一回拟的先撤下来，免得新旧掺着
    for (const k of [...byHim]) { byHim.delete(k); mark(k); if (k !== 'lead' && k !== 'role' && k !== 'fictional') f[k].value = ''; }
    sayNow('正在拟，边写边到', 'busy');
    paint();
    const kept = {};
    for (const [k, label] of Object.entries(KEPT)) if (mine.has(k) && f[k].value.trim()) kept[label] = f[k].value;
    if (mine.has('fictional')) kept['史实还是虚构'] = f.fictional.value === 'yes' ? '虚构' : '史实';
    try {
      const got = await agent.fillForm(COVER_TOOL, { system: COVER_SYSTEM, text: coverAsk(said, kept), signal: ac.signal,
        onArgs: (soFar) => { if (reading === ac) fillIn(coverFields(coverSoFar(soFar, agent.partialString)).fields); } });
      if (reading !== ac) return;
      const { fields, doubt } = coverFields(got);
      fillIn(fields);
      reading = null;
      saidOnce = true;
      const lack = checkIdea(normIdea(raw())), long = doubt.length > ASIDE;
      sayNow(lack.length ? '拟到这里，还差一样：' + lack[0].text : '拟好了。朱字是我填的，逐格都能改。' + (doubt ? '拿不准的：' + (long ? doubt.slice(0, ASIDE) + '……' : doubt) : ''), lack.length ? 'bad' : 'ok', long ? doubt : '');
      paint();
    } catch (err) {
      if (reading !== ac) return;
      reading = null;
      const full = msg(err);
      sayNow('没拟成：' + full.split(/[：。；（]/)[0] + '。再呈一回，或自己填左边几格。', 'bad', full);
      paint();
    }
  }

  // ---------- 读、画 ----------
  function raw() {
    return {
      name: f.name.value, dynasty: f.dynasty.value, year: f.year.value, month: f.month.value, day: f.day.value, era: f.era.value,
      hero: { name: f.heroName.value, title: f.heroTitle.value, role: f.role.value, custom: f.custom.value },
      faction: { name: f.faction.value, lead: f.lead.value === 'me', leader: f.leader.value },
      rivals: f.rivals.value, pitch: f.pitch.value, fictional: f.fictional.value === 'yes',
      tasks: ctx.say ? tasks.filter((x) => x.tick.checked).map((x) => x.t.id) : []
    };
  }

  let go = null;        // 卷脚的「起稿」牙牌（卷展开后才有）
  let stamped = false;  // 「可」钤上了：填齐的那一下才盖
  function paint() {
    const it = normIdea(raw()), probs = checkIdea(it), n = it.tasks.length;
    // 没按过「起稿」时只说填错了的格；按过之后没填的也说
    const wrong = (k) => { const p = probs.find((x) => x.field === k); return p && (touched || f[k].value.trim() !== '') ? p.text : ''; };
    const note = (at, bad, text = '') => { why[at].textContent = bad || text; box[at].classList.toggle('bad', !!bad); };
    note('heroName', wrong('heroName'));
    note('faction', wrong('faction'));
    note('date', wrong('year') || wrong('month') || wrong('day'), it.year == null ? '公元前写负数，如 -221' : '');
    // 年号纪年：认出来了说元年是哪年，认不出说怎么写
    note('era', wrong('era'), !it.era || it.era.bad ? '不用年号就空着' : Number.isInteger(it.year) ? '元年是' + yearLabel(it.year - (it.era.n - 1)) : '');
    note('role', wrong('custom'));
    note('lead', wrong('leader'));
    const named = autoName(it), title = it.name || (named === '新剧本' ? '' : named);
    f.name.placeholder = named === '新剧本' ? '不写就照朝代与纪年拟' : '不写就叫「' + named + '」';
    f.faction.placeholder = it.dynasty ? '不写就是「' + it.dynasty + '」' : '这一方的名号';
    box.leader.hidden = it.faction.lead;
    box.custom.hidden = it.hero.role !== 'custom';

    const bad = new Set(probs.map((p) => p.field)), day = (k, v) => (bad.has(k) ? null : v);
    const [size, words] = coverFace({ name: title, dynasty: it.dynasty, era: eraLabel(it.era), gameSettings: { startYear: day('year', it.year), startMonth: day('month', it.month), startDay: day('day', it.day) } });
    put(leaf, h('div.ws-g-cover', size, words, probs.length ? null : yin('可', { cls: stamped ? '' : '.stamp' })));
    stamped = !probs.length;
    if (go) { go.textContent = n ? '起稿，请国师铺开' : '起稿'; go.classList.toggle('wait', !!reading); }
    word.textContent = !probs.length ? '' : touched ? '还差：' + probs[0].text : '主角姓名、所属势力、开局年份，填齐这三样就能起稿。';
    word.classList.toggle('bad', touched);
  }

  function submit(close) {
    if (reading) { sayNow('还在拟，拟完再起稿；等不及，按「停」。', 'busy'); return; }
    touched = true;
    const it = raw();
    const probs = checkIdea(normIdea(it));
    paint();
    if (probs.length) { f[probs[0].field]?.focus(); return; }
    let sc;
    try { sc = ideaScenario(it, src.blankScenario()); }
    catch (err) { ctx.notice('起不了稿：' + msg(err)); return; }
    const brief = ideaBrief(it, sc);
    if (ctx.memo) ctx.memo.line = '';
    close('ok');
    ctx.open({ kind: 'idea', ref: '', label: '立意起稿' }, async () => sc, { unsaved: true, then: brief ? () => ctx.say(brief, { send: true }) : null });
  }

  const j = unroll({ title: '立意起稿', note: '一副能开局的骨架', width: 'min(96rem, 94vw)', height: 'min(60rem, 89vh)',
    content: h('div.ws-idea', letter, form, side),
    actions: [{ label: '起稿', onclick: ({ close }) => submit(close) }],
    onClosing: () => { if (reading) { const ac = reading; reading = null; ac.abort(); } } });
  go = j.body.querySelector('footer .q-yapai');
  go?.classList.add('ws-go');
  go?.after(word);
  if (!read && line && !f.pitch.value) f.pitch.value = line;
  sayNow('');
  paint();
  if (read) readLine();
  else setTimeout(() => f.dynasty.focus(), 60);
  return j;
}
