// 剧本工坊 · 立意起稿：一句话说想写什么，国师替你把卷面各格填好；过目、改过，得一副能开局的骨架
// （model/idea.js，纯函数）。不用国师，几格自己填也一样起稿。
// 国师填的各格名目旁点一点朱，动过手的就归你：再请国师拟一回，动过手的不改，他照着你的来。
// 勾了要国师铺开的几样，起稿后把分步的交代呈给国师（没接模型时话留在国师笺上，席上示接模型）。
// ctx：{ open(source, loader, { unsaved, then })，say(text, { send })（交国师席，可空），guoshi：国师席在不在，memo：{ line }（起了稿就清掉），notice(text) }
import { h, replaceChildren as put } from '../../core/dom.js';
import { juan, qianzi } from '../../kit/index.js';
import * as src from '../../adapter/workshop.js';
import * as agent from '../../adapter/workshop-agent.js';
import { PLAYER_ROLES } from '../model/glance.js';
import { IDEA_TASKS, COVER_TOOL, COVER_SYSTEM, coverAsk, coverFields, coverSoFar, normIdea, checkIdea, ideaScenario, ideaBrief, autoName, dateLine, eraLabel, yearLabel } from '../model/idea.js';
import { modelChip } from '../agent/connect.js';
import { cover } from './cover.js';

// 立意起稿不替人选「按是否一方之主推」：这里的主角是新立的，身份照勾的来
const ROLES = PLAYER_ROLES.filter(([k]) => k !== '');
const msg = (err) => String((err && err.message) || err || '未知的错');
// 交给国师时，作者自己填的几格各叫什么
const KEPT = { dynasty: '朝代', year: '开局年（公元）', month: '月', day: '日', era: '年号纪年', heroName: '主角姓名', heroTitle: '主角头衔', faction: '主角所属势力', leader: '这一方的首领', rivals: '别的势力', name: '卷名', pitch: '设想' };

// line：写在上头的那一句；read：一展开就请国师照它拟
export function openIdea(ctx, { line = '', read = false } = {}) {
  const f = {};              // 表单上的各格
  const mine = new Set();    // 自己动过手的
  const byHim = new Set();   // 国师填的
  let touched = false;       // 按过一回「起稿」才把没填的标红
  let reading = null;        // 国师正在拟（AbortController）
  let saidOnce = false;      // 拟成过一回：钮上改叫「重拟」

  // ---------- 各格 ----------
  const box = {};            // 各格连着名目的那一框：国师填的在名目旁点朱
  const mark = (key) => box[key].classList.toggle('by', byHim.has(key));
  const hand = (key) => { mine.add(key); byHim.delete(key); mark(key); paint(); };
  const inp = (key, attrs = {}) => (f[key] = h('input.ws-in', Object.assign({ name: key, spellcheck: 'false', autocomplete: 'off', oninput: () => hand(key) }, attrs)));
  const field = (key, label, ...rest) => (box[key] = h('label.ws-i-field', label ? h('span', label) : null, f[key], rest));

  inp('name', { placeholder: '不写就照朝代与纪年拟', maxlength: '60' });
  inp('dynasty', { placeholder: '国号或朝代名', maxlength: '24' });
  inp('year', { placeholder: '如 1627、-221', title: '公元纪年；公元前写负数，如 -221', inputmode: 'numeric', maxlength: '6' });
  inp('month', { placeholder: '1', inputmode: 'numeric', maxlength: '2' });
  inp('day', { placeholder: '1', inputmode: 'numeric', maxlength: '2' });
  inp('era', { placeholder: '如「某某元年」；可空', maxlength: '16' });
  inp('heroName', { placeholder: '玩家扮演的那一位', maxlength: '24' });
  inp('heroTitle', { placeholder: '可空', maxlength: '24' });
  inp('faction', { placeholder: '主角这一方的名号', maxlength: '24' });
  inp('leader', { placeholder: '可空', maxlength: '24' });
  inp('custom', { placeholder: '一句话说玩家是谁', maxlength: '24' });
  inp('rivals', { placeholder: '对手、邻邦、内里的几股力量，顿号隔开；可空', maxlength: '200' });
  f.role = h('select.ws-in', { onchange: () => hand('role') }, ROLES.map(([v, label]) => h('option', { value: v, selected: v === 'emperor' }, label)));
  f.lead = h('input.ws-ck', { type: 'checkbox', checked: true, onchange: () => hand('lead') });
  f.pitch = h('textarea.ws-in.long', { placeholder: '这一局写什么：时势、主要的矛盾、玩家的处境与难处。国师照这段铺开；可空。', maxlength: '4000', oninput: () => hand('pitch') });
  f.fictional = qianzi([{ value: 'no', label: '史实', title: '依托真实历史：国师照史料考据人物、年代' }, { value: 'yes', label: '虚构', title: '架空：不拿正史卡人物与年代' }], { value: 'no', onchange: () => hand('fictional') });
  const setField = (key, v) => {
    if (key === 'lead') f.lead.checked = !!v;
    else if (key === 'fictional') f.fictional.setValue(v ? 'yes' : 'no');
    else f[key].value = v;
  };

  const eraNote = h('small');
  field('leader', '这一方的首领');
  field('custom', '自定的身份');
  box.lead = h('label.ws-g-check1', f.lead, h('span', '主角是这一方之主'));
  box.fictional = h('div.ws-i-field', h('span', '写史实还是虚构'), f.fictional);
  const form = h('div.ws-i-form.ws-scroll',
    h('section', h('h4', '开局'),
      h('div.ws-i-row.a', field('dynasty', '朝代'), field('year', '年（公元）'), field('month', '月'), field('day', '日')),
      h('div.ws-i-row.b', field('era', '年号纪年', eraNote), field('name', '卷名'), box.fictional)),
    h('section', h('h4', '主角'),
      h('div.ws-i-row.c', field('heroName', '姓名'), field('heroTitle', '头衔'), field('faction', '所属势力')),
      h('div.ws-i-row.c', box.lead, box.leader, h('div.ws-i-row.who', field('role', '玩家身份'), box.custom))),
    h('section', h('h4', '别的势力'), field('rivals', '名号')),
    h('section.grow', h('h4', '设想'), field('pitch', '')));

  // ---------- 右边：起稿之后的样子、请国师接着铺开 ----------
  const tasks = IDEA_TASKS.map((t) => ({ t, tick: h('input.ws-ck', { type: 'checkbox', checked: t.id !== 'offices', onchange: () => paint() }) }));
  const preview = h('div.ws-i-preview');
  const side = h('div.ws-i-side.ws-scroll', h('h4', '起稿之后'), preview,
    ctx.say ? h('section', h('h4', '请国师接着铺开'),
      h('ul.ws-i-tasks', tasks.map(({ t, tick }) => h('li', h('label', tick, h('b', t.label), h('small', t.note))))),
      h('p.ws-hint', '照勾的几样依次写，改动先成折子给你过目。')) : null);

  // ---------- 上头：一句话，请国师拟 ----------
  f.line = h('textarea.ws-ask-in', { rows: 2, maxlength: '2000', spellcheck: 'false', value: line, 'aria-label': '一句话说想写什么', placeholder: '一句话：什么年月、玩家是谁、眼前什么难处。',
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); readLine(); } } });
  const chip = ctx.guoshi ? modelChip({ notice: ctx.notice, saved: () => sayNow('') }) : null;
  const ask = h('button.ws-ask-go', { type: 'button', onclick: () => (reading ? stopReading() : readLine()) });
  const told = h('p.ws-i-told', { role: 'status' });
  const top = ctx.guoshi ? h('div.ws-i-top', h('div.ws-ask-box', f.line, h('div.ws-ask-bar', told, h('span.ws-spacer'), chip.el, ask))) : null;

  // full：接口报的错往往一大段，先说头一句，全文搁在签上
  function sayNow(text, tone = '', full = '') {
    told.className = 'ws-i-told' + (tone ? ' ' + tone : '');
    told.dataset.tiao = full;
    put(told, tone === 'busy' ? h('i.ws-i-ink') : null, text || (agent.loaded() && !agent.apiState().ready ? '还没接模型：接上了，国师照这句替你填；不接就自己填底下几格。' : '国师读这一句，把底下各格替你填好。'));
    ask.textContent = reading ? '停' : saidOnce ? '重拟' : '请国师拟';
    ask.classList.toggle('stop', !!reading);
  }
  const stopReading = () => { if (!reading) return; const ac = reading; reading = null; ac.abort(); sayNow('停下了：填到的几格都留着，余下自己补，或再请国师拟。'); paint(); };

  // 国师填：自己动过手的不改
  function fillIn(fields) {
    let any = false;
    for (const [k, v] of Object.entries(fields)) {
      if (mine.has(k)) continue;
      if (!byHim.has(k)) { byHim.add(k); any = true; }
      setField(k, v);
      mark(k);
    }
    paint();
    return any;
  }
  async function readLine() {
    const said = f.line.value.trim();
    if (reading) return;
    if (!said) { f.line.focus(); sayNow('先在上头说一句想写什么。', 'bad'); return; }
    const ac = reading = new AbortController();
    sayNow('请国师就座……', 'busy');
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
    sayNow('国师在拟卷面……', 'busy');
    paint();
    const kept = {};
    for (const [k, label] of Object.entries(KEPT)) if (mine.has(k) && f[k].value.trim()) kept[label] = f[k].value;
    if (mine.has('fictional')) kept['史实还是虚构'] = f.fictional.getValue() === 'yes' ? '虚构' : '史实';
    try {
      const got = await agent.fillForm(COVER_TOOL, { system: COVER_SYSTEM, text: coverAsk(said, kept), signal: ac.signal,
        onArgs: (soFar) => { if (reading === ac) fillIn(coverFields(coverSoFar(soFar, agent.partialString)).fields); } });
      if (reading !== ac) return;
      const { fields, doubt } = coverFields(got);
      fillIn(fields);
      reading = null;
      saidOnce = true;
      const lack = checkIdea(normIdea(raw()));
      sayNow(lack.length ? '国师没填齐：' + lack[0].text : '国师拟好了，点朱的是他填的，逐格都能改。' + (doubt ? '拿不准：' + doubt : ''), lack.length ? 'bad' : 'ok');
      paint();
    } catch (err) {
      if (reading !== ac) return;
      reading = null;
      const why = msg(err);
      sayNow('没拟成：' + why.split(/[：。；（]/)[0] + '。再拟一回，或自己填底下几格。', 'bad', why);
      paint();
    }
  }

  // ---------- 读、画 ----------
  function raw() {
    return {
      name: f.name.value, dynasty: f.dynasty.value, year: f.year.value, month: f.month.value, day: f.day.value, era: f.era.value,
      hero: { name: f.heroName.value, title: f.heroTitle.value, role: f.role.value, custom: f.custom.value },
      faction: { name: f.faction.value, lead: f.lead.checked, leader: f.leader.value },
      rivals: f.rivals.value, pitch: f.pitch.value, fictional: f.fictional.getValue() === 'yes',
      tasks: ctx.say ? tasks.filter((x) => x.tick.checked).map((x) => x.t.id) : []
    };
  }

  let go = null;   // 卷脚的「起稿」牙牌（卷展开后才有）
  function paint() {
    const it = normIdea(raw());
    const probs = checkIdea(it);
    const badAt = new Set(probs.map((p) => p.field));
    // 没按过「起稿」时只标填错了的格；按过之后没填的也标
    for (const k of ['heroName', 'faction', 'year', 'month', 'day', 'era', 'leader', 'custom']) f[k].classList.toggle('bad', badAt.has(k) && (touched || f[k].value.trim() !== ''));
    f.faction.placeholder = it.dynasty ? '不写就是「' + it.dynasty + '」' : '主角这一方的名号';
    box.leader.classList.toggle('off', it.faction.lead);
    f.leader.disabled = it.faction.lead;
    f.leader.placeholder = it.faction.lead ? '就是主角' : '可空；写了就立这一位';
    box.custom.hidden = it.hero.role !== 'custom';
    // 年号纪年：认出来了说元年是哪年，认不出说怎么写
    const eraBad = probs.find((p) => p.field === 'era');
    eraNote.textContent = eraBad ? eraBad.text
      : !it.era ? '不用年号就空着。'
        : Number.isInteger(it.year) ? '「' + it.era.name + '」的元年是' + yearLabel(it.year - (it.era.n - 1)) + '。'
          : '填了开局年份就推得出元年。';
    eraNote.classList.toggle('bad', !!eraBad);

    const n = it.tasks.length;
    if (go) { go.textContent = n ? '起稿，请国师铺开' : '起稿'; go.classList.toggle('wait', !!reading); }
    const title = it.name || autoName(it);
    const home = it.faction.name;
    const heroLine = it.hero.name ? it.hero.name + (it.hero.title ? '（' + it.hero.title + '）' : '') : null;
    const sits = !it.hero.name || !home ? null : it.faction.lead ? '「' + home + '」之主' : '属「' + home + '」' + (it.faction.leader ? '，首领' + it.faction.leader : '');
    const day = dateLine(it).split(' · ').pop();
    const when = [[it.dynasty, eraLabel(it.era)].filter(Boolean).join(' · '), day].filter(Boolean);
    const li = (label, v) => h('li' + (v ? '' : '.none'), h('b', label), h('span', v || '未填'));
    put(preview, h('header', cover(title === '新剧本' ? '' : title, { tone: 0 }), h('div', h('h2', title), h('p', when.length ? when.map((t) => h('span', t)) : '开局年份未填'))),
      h('ul.ws-i-sum', li('主角', heroLine), sits ? li('归属', sits) : null, li('各方', [home].concat(it.rivals).filter(Boolean).join('、'))),
      h('p.ws-hint' + (probs.length && touched ? '.bad' : ''), probs.length ? (touched ? '还差：' + probs[0].text : '主角姓名、所属势力、开局年份，填齐这三样就能起稿。') : '能开局了。起稿后落在「总览」' + (n ? '，国师接着写勾的 ' + n + ' 样。' : '。')));
  }

  function submit(close) {
    if (reading) { sayNow('国师还在拟，拟完再起稿；等不及就按「停」。', 'busy'); return; }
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

  const j = juan({ title: '立意起稿', note: '一副能开局的骨架', width: 'min(80rem, 92vw)', height: 'min(60rem, 89vh)',
    content: h('div.ws-idea' + (top ? '' : '.bare'), top, form, side),
    actions: [{ label: '起稿', onclick: ({ close }) => submit(close) }],
    onClosing: () => { if (reading) { const ac = reading; reading = null; ac.abort(); } } });
  go = j.body.querySelector('footer .q-yapai');
  go?.classList.add('ws-go');
  if (!read && line && !f.pitch.value) f.pitch.value = line;
  sayNow('');
  paint();
  if (read) readLine();
  else setTimeout(() => f.dynasty.focus(), 60);
  return j;
}
