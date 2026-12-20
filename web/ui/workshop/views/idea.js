// 剧本工坊 · 立意起稿：开卷台「新起」里答几句——朝代、开局时日、主角是谁、归哪一方、想写什么——
// 得一副能开局的骨架（model/idea.js，纯函数）；勾了要国师铺开的几样，起稿后把分步的交代呈给国师
// （没接模型时话留在国师笺上，席上示接模型）。
// ctx：{ open(source, loader, { unsaved, then })，say(text, { send })（交国师席，可空），notice(text) }
import { h, append, replaceChildren as put } from '../../core/dom.js';
import { juan } from '../../kit/index.js';
import * as src from '../../adapter/workshop.js';
import { PLAYER_ROLES } from '../model/glance.js';
import { IDEA_TASKS, normIdea, checkIdea, ideaScenario, ideaBrief, autoName, dateLine, eraLabel, yearLabel } from '../model/idea.js';

const add = (el, ...kids) => append(el, kids);   // 略过空的子节点
// 立意起稿不替人选「按是否一方之主推」：这里的主角是新立的，身份照勾的来
const ROLES = PLAYER_ROLES.filter(([k]) => k !== '');

export function openIdea(ctx) {
  const f = {};   // 表单上的各格
  const inp = (key, attrs = {}) => (f[key] = h('input.ws-in', Object.assign({ name: key, spellcheck: 'false', autocomplete: 'off', oninput: () => paint() }, attrs)));
  const field = (label, el, note) => h('label.ws-i-field', h('span', label), el, note ? h('small', note) : null);
  let touched = false;   // 按过一回「起稿」才把没填的标红

  inp('name', { placeholder: '不写就照朝代与纪年拟', maxlength: '60' });
  inp('dynasty', { placeholder: '国号或朝代名', maxlength: '24' });
  inp('year', { placeholder: '如 1627', inputmode: 'numeric', maxlength: '6' });
  inp('month', { placeholder: '1', inputmode: 'numeric', maxlength: '2' });
  inp('day', { placeholder: '1', inputmode: 'numeric', maxlength: '2' });
  inp('era', { placeholder: '年号＋第几年，如「某某元年」；可空', maxlength: '16' });
  inp('heroName', { placeholder: '玩家扮演的那一位', maxlength: '24' });
  inp('heroTitle', { placeholder: '头衔或官职；可空', maxlength: '24' });
  inp('faction', { placeholder: '主角这一方的名号', maxlength: '24' });
  inp('leader', { placeholder: '这一方的首领；可空', maxlength: '24' });
  inp('custom', { placeholder: '一句话说玩家是谁', maxlength: '24' });
  inp('rivals', { placeholder: '顿号隔开；可空', maxlength: '200' });
  f.role = h('select.ws-in', { onchange: () => paint() }, ROLES.map(([v, label]) => h('option', { value: v, selected: v === 'emperor' }, label)));
  f.lead = h('input', { type: 'checkbox', checked: true, onchange: () => paint() });
  f.pitch = h('textarea.ws-in.long', { placeholder: '这一局写什么：时势、主要矛盾、玩家的处境与难处。国师照这段铺开；可空。', maxlength: '4000', oninput: () => paint() });
  const tasks = IDEA_TASKS.map((t) => ({ t, box: h('input', { type: 'checkbox', checked: t.id !== 'offices', onchange: () => paint() }) }));

  const eraNote = h('small');
  const leaderRow = field('这一方的首领', f.leader, '主角不是一方之主时写；写了就立这一位。');
  const customRow = field('自定的身份', f.custom);
  const form = h('div.ws-i-form.ws-scroll',
    h('section', h('h4', '卷面'), h('div.ws-i-two', field('卷名', f.name), field('朝代', f.dynasty, '史实的、架空的都行。'))),
    h('section', h('h4', '开局'),
      h('div.ws-i-date', field('年', f.year), field('月', f.month), field('日', f.day)),
      h('p.ws-hint.ws-i-under', '年写公元纪年，公元前写负数（如 -221）；月、日不写就是 1 月 1 日。'),
      h('label.ws-i-field', h('span', '年号纪年'), f.era, eraNote)),
    h('section', h('h4', '主角'),
      h('div.ws-i-two', field('姓名', f.heroName), field('头衔', f.heroTitle)),
      field('所属势力', f.faction),
      h('label.ws-g-check1', f.lead, h('span', '主角是这一方之主')),
      leaderRow,
      field('玩家身份', f.role, '决定 AI 怎么称呼玩家、从哪个角度叙事。'),
      customRow),
    h('section', h('h4', '别的势力'), field('名号', f.rivals, '对手、邻邦、内里的几股力量；只立名号，余下由你或国师补。')),
    h('section', h('h4', '设想'), f.pitch));

  const preview = h('div.ws-i-preview');
  const side = h('div.ws-i-side.ws-scroll',
    h('section', h('h4', '请国师铺开'),
      h('ul.ws-i-tasks', tasks.map(({ t, box }) => h('li', h('label', box, h('b', t.label), h('small', t.note))))),
      h('p.ws-hint', '起稿后国师照勾的几样起手，改动先成折子给你过目；没接模型也能起稿，交代留在笺上。')),
    h('section', h('h4', '起稿之后'), preview));

  function read() {
    return {
      name: f.name.value, dynasty: f.dynasty.value, year: f.year.value, month: f.month.value, day: f.day.value, era: f.era.value,
      hero: { name: f.heroName.value, title: f.heroTitle.value, role: f.role.value, custom: f.custom.value },
      faction: { name: f.faction.value, lead: f.lead.checked, leader: f.leader.value },
      rivals: f.rivals.value, pitch: f.pitch.value,
      tasks: tasks.filter((x) => x.box.checked).map((x) => x.t.id)
    };
  }

  let go = null;   // 卷脚的「起稿」牙牌（卷展开后才有）
  function paint() {
    const raw = read();
    const it = normIdea(raw);
    const probs = checkIdea(it);
    const badAt = new Set(probs.map((p) => p.field));
    // 没按过「起稿」时只标填错了的格；按过之后没填的也标
    for (const k of ['heroName', 'faction', 'year', 'month', 'day', 'era', 'leader', 'custom']) f[k].classList.toggle('bad', badAt.has(k) && (touched || f[k].value.trim() !== ''));
    f.faction.placeholder = it.dynasty ? '不写就是「' + it.dynasty + '」' : '主角这一方的名号';
    leaderRow.hidden = it.faction.lead;
    customRow.hidden = it.hero.role !== 'custom';
    // 年号纪年：认出来了说元年是哪年，认不出说怎么写
    const eraBad = probs.find((p) => p.field === 'era');
    eraNote.textContent = eraBad ? eraBad.text
      : !it.era ? '不用年号就空着。'
        : Number.isInteger(it.year) ? '年号「' + it.era.name + '」，元年是' + yearLabel(it.year - (it.era.n - 1)) + '；开局那年是' + eraLabel(it.era) + '。'
          : '年号「' + it.era.name + '」第 ' + it.era.n + ' 年；填了开局年份就推得出元年。';
    eraNote.classList.toggle('bad', !!eraBad);

    const n = it.tasks.length;
    if (go) go.textContent = n ? '起稿，请国师铺开' : '起稿';
    const title = it.name || autoName(it);
    const home = it.faction.name;
    const none = () => h('i', '未填');   // 每处各要一个节点
    const heroLine = it.hero.name
      ? it.hero.name + (it.hero.title ? '（' + it.hero.title + '）' : '') + (home ? '，属「' + home + '」' : '') + (it.faction.lead ? '，一方之主' : it.faction.leader ? '；首领' + it.faction.leader : '')
      : none();
    const facs = (home ? [home + '（主角一方）'] : []).concat(it.rivals);
    put(preview,
      h('header.ws-g-head', h('div.ws-g-seal', [...(it.dynasty || title)][0] || '新'),
        h('div.ws-g-title', h('h2', title), h('p.meta', dateLine(it) || '开局年份未填'))),
      h('ul.ws-i-sum',
        h('li', h('b', '主角'), h('span', heroLine)),
        h('li', h('b', '势力'), h('span', facs.length ? facs.join('、') : none())),
        h('li', h('b', '人物'), h('span', (it.faction.lead || !it.faction.leader ? '1' : '2') + ' 位，余下另添或请国师拟'))),
      probs.length && touched
        ? h('p.ws-hint.bad', '还差：' + probs[0].text)
        : h('p.ws-hint', probs.length ? '填齐主角姓名、所属势力、开局年份就能起稿。' : '能开局。起稿后落在「总览」' + (n ? '，国师接着铺开勾的 ' + n + ' 样。' : '。')));
  }

  function submit(close) {
    touched = true;
    const raw = read();
    const it = normIdea(raw);
    const probs = checkIdea(it);
    paint();
    if (probs.length) { f[probs[0].field]?.focus(); return; }
    let sc;
    try { sc = ideaScenario(raw, src.blankScenario()); }
    catch (err) { add(preview, h('p.ws-hint.bad', String((err && err.message) || err))); return; }
    const brief = ideaBrief(raw, sc);
    close('ok');
    const then = !brief ? null : ctx.say ? () => ctx.say(brief, { send: true }) : () => ctx.notice?.('国师席没起来：铺开的交代没呈上');
    ctx.open({ kind: 'idea', ref: '', label: '立意起稿' }, async () => sc, { unsaved: true, then });
  }

  const j = juan({ title: '立意起稿', note: '答几句，得一副能开局的骨架', width: 'min(66rem, 92vw)', height: 'min(44rem, 88vh)',
    content: h('div.ws-idea', form, side),
    actions: [{ label: '起稿', onclick: ({ close }) => submit(close) }] });
  go = j.body.querySelector('footer .q-yapai');
  paint();
  setTimeout(() => f.dynasty.focus(), 60);
  return j;
}
