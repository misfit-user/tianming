// 国师席 · 会话上下文：每回交给国师的是哪几样、多大——系统提示、工具说明、对话，连同约定（每回都带上）、
// 记忆（挑相关的带上）、技能（只带名目，用到才展开），都在这一张里看、改、删；案头资料报个数，摆在它自己那一张里（shelf.js）。约定、记忆、技能存在本机，各卷通用。
import { h } from '../../core/dom.js';
import * as agent from '../../adapter/workshop-agent.js';
import { shelves } from '../model/library.js';
import { MEMORY_KIND } from './commit.js';
import { ctxMeter, tight } from './compose.js';
import { kTok, hitOf, perSec } from './pulse.js';
import { spell } from './turn.js';

const msg = (err) => String((err && err.message) || err || '未知错误');
export const sizeOf = (n) => (n >= 10000 ? Math.round(n / 1000) / 10 + ' 万字' : n + ' 字');
const note = (...kids) => h('p.ag-pnote', kids);

// 用量：一轴手卷，写到哪了（卷长是这个模型装得下的量）。总数随服务商回报的走；三样各占多少是照字数估的，只看比例。
// 底下一行细账：送去、回来、走了缓存的，只写服务商报过的；快慢是席上照边写边收的字量的
function gauge(st) {
  const m = st.ctx && ctxMeter(st.ctx.used, st.ctx.budget), p = st.ctxParts;
  if (!m) return note('还没跑过：国师答过一回，这里就有这段对话的用量。');
  const parts = p ? [['系统提示', p.system, 'sys'], ['工具说明', p.tools, 'tool'], ['对话', p.conversation, 'conv']].filter((x) => x[1] > 0) : [];
  const sum = parts.reduce((a, x) => a + x[1], 0) || 1;
  const pct = (n) => { const v = n * 100 / sum; return v < 1 ? '<1%' : Math.round(v) + '%'; };
  const full = m.pct != null ? m.pct : 100;   // 卷长不明：只看三样的比例
  const win = agent.windowOf(), cap = win ? '模型一回装得下约 ' + win.k + 'k token（' + (win.by === 'hand' ? '设置里填的' : '服务商报的') + '），留一截给它回话' : '国师给一段话定的上限';
  const u = st.usage, sp = st.speed, hit = hitOf(u);
  const tally = [u && u.sent ? ['累计送去', kTok(u.sent)] : null, hit ? ['走缓存的', hit] : null, u && u.back ? ['回来', kTok(u.back)] : null,
    sp && sp.tps ? ['生成', perSec(sp)] : null, sp && sp.wait >= 1000 ? ['等回话', '约 ' + spell(sp.wait)] : null].filter(Boolean);
  return h('section.ag-cx', h('div.ag-cxsum', h('b', { title: cap }, '约 ' + m.text, h('i', ' token')), m.pct != null ? h('small', '占上下文 ' + m.label) : null),
    parts.length ? h('div.ag-cxbar', { role: 'img', 'aria-label': '占上下文 ' + (m.label || '多少说不上') + '，其中' + parts.map((x) => x[0] + pct(x[1])).join('、') },
      parts.map((x) => h('i.' + x[2], { style: { width: (x[1] * full / sum).toFixed(2) + '%' }, title: x[0] + '：估约 ' + kTok(x[1]) + ' token' }))) : null,
    parts.length ? h('ul.ag-cxkey', parts.map((x) => h('li', { title: '估约 ' + kTok(x[1]) + ' token' }, h('i.' + x[2]), x[0], h('small', pct(x[1]))))) : null,
    tally.length ? h('dl.ag-cxtally', tally.map(([k, v]) => h('div', h('dt', k), h('dd', v)))) : null,
    note((parts.length ? (p.contextSource === 'api' ? '总数是服务商回报的，三样各占多少是估的。' : '总数、三样都是照字数估的。') : '')
      + (tight(win) ? '这个模型一回只装得下约 ' + win.k + 'k，国师的说明与工具就占去大半，多半跑不动：换个装得下的。'
        : m.pct >= 70 ? '快装满了：再说几句，国师会自己把前情压成摘要。接着说的是另一件事，不如另起话头。' : '快满时国师会把前情压成摘要。')));
}

// 删：点两下才删（存在本机，删了 Ctrl+Z 撤不回）
function dropBtn(what, run, { done, status }) {
  let armed = false;
  const b = h('button.ag-link', { type: 'button', onclick: () => {
    if (!armed) { armed = true; b.textContent = '再点一下删掉'; b.classList.add('warn'); return; }
    let r;
    try { r = run(); } catch (err) { r = { ok: false, error: msg(err) }; }
    if (r && r.ok !== false) { done(); status('删掉了' + what); return; }
    b.textContent = '没删成：' + ((r && r.error) || '不明');
    b.disabled = true;
  } }, '删');
  return b;
}

// st：席上的状态；done()：重画这一张；status(话)；thread()：另起话头；books()：翻到案头资料；pack()：压前情，值不值得压问 worth()
// → { nodes 一张, paint() 只重画用量（国师跑着，数跟着走） }
export function contextPane(st, { done, status, thread, books, pack, worth }) {
  let use = gauge(st);
  const packBtn = h('button.ws-pb', { type: 'button', title: '前头的来往压成一篇摘要，往后每一问少送许多。你说过的话逐字留着，草稿、折子都不动。要问一回模型', onclick: pack }, '压成摘要');
  const newBtn = h('button.ws-pb', { type: 'button', title: '前面的对话不再带上；案头资料还在', onclick: thread }, '另起话头');
  const ways = () => { packBtn.hidden = !worth(); packBtn.disabled = newBtn.disabled = !!st.run; };
  ways();
  // 变了的那几行才换：指着看的提示不至于一秒一灭
  const face = (el) => (el.getAttribute('aria-label') || '') + el.textContent;
  const paint = () => {
    ways();
    const next = gauge(st), [old, now] = [[...use.children], [...next.children]];
    if (old.length !== now.length) { use.replaceWith(next); use = next; return; }
    old.forEach((el, i) => { if (face(el) !== face(now[i])) el.replaceWith(now[i]); });
  };
  const conv = h('textarea.ag-convin', { rows: 3, spellcheck: false, 'aria-label': '约定', placeholder: '一行一条，比如：人名照正史写法；人物小传一百五十字上下', value: agent.conventions() });
  const saved = h('small.ag-dim');
  let timer = 0;
  const saveNow = () => { clearTimeout(timer); timer = 0; saved.textContent = agent.saveConventions(conv.value) ? '存好了，下回动手照着做' : '没存上（本机存储满了？）'; };
  conv.addEventListener('input', () => { clearTimeout(timer); saved.textContent = '……'; timer = setTimeout(saveNow, 500); });
  conv.addEventListener('blur', () => { if (timer) saveNow(); });

  const item = (name, tag, line, body, del) => h('li.ag-mrow', h('div', h('b', name), tag ? h('em', tag) : null, h('span.ag-sp'), del),
    line ? h('small', line) : null, body ? h('details', h('summary', '正文'), h('p', body)) : null);
  const part = (title, hint, ...body) => h('section.ag-mem', h('h4', title, h('small', hint)), body);
  const SRC = { builtin: '内置', pack: '能力包', mine: '存下的' };
  const mems = agent.memoryList(), skills = agent.skillList();
  const lines = agent.conventions().split('\n').filter((l) => l.trim()).length;
  const nodes = [h('header', h('b', '会话上下文'), h('small', '每回交给国师的，都在这里')), use, h('div.ag-acts', packBtn, newBtn),
    part('约定' + (lines ? ' · ' + lines + ' 条' : ''), '每回都带上', conv, saved),
    part('记忆' + (mems.length ? ' · ' + mems.length + ' 条' : ''), mems.length > 3 ? '每回挑最相关的，至多五条' : '每回都带上',
      mems.length ? h('ul', mems.map((m) => item(m.name, MEMORY_KIND[m.type] || MEMORY_KIND.project, m.description, m.body, dropBtn('记忆「' + m.name + '」', () => agent.removeMemory(m.name), { done, status }))))
        : note('还没有。你的偏好、反馈、没做完的事，国师想记下时随折子给你过目。')),
    part('技能 · ' + skills.length + ' 项', '用到才展开全文',
      h('ul', skills.map((x) => item(x.name, SRC[x.source] + (x.pack ? ' · ' + x.pack : ''), x.whenToUse || x.description, x.body,
        x.source === 'mine' ? dropBtn('技能「' + x.name + '」', () => agent.removeSkill(x.name), { done, status }) : null))),
      note('国师用得着时自己会翻，笺上打「/」也点得到。想添一项，等哪件活做顺了，跟国师说「把这套做法记成技能」。')),
    st.books.length ? part('案头资料 · ' + shelves(st.books).length + ' 样', '用到哪截翻哪截', h('div.ag-acts', h('button.ws-pb', { type: 'button', onclick: books }, '翻看、撤下'))) : null];
  return { nodes, paint };
}
