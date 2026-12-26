// 剧本工坊 · 一枚钮带一张小单：点开列几件事（名 + 一句小字），一行一圈点；↑↓ 挑、回车定。开合照 slip.js。
import { h } from '../../core/dom.js';
import { entryAsks } from '../model/asks.js';
import { format } from '../model/path.js';
import { pathLabel } from '../model/catalog.js';
import { slip } from './slip.js';

// items：[{ label, hint, onpick, danger（删去之类，朱字）, on（开着没有：圈点填实）, off（做不了的缘由：灰着，点了不动） }]，
// 或一个点开时现取的函数；base：钮的样子（纸上的 ws-pb、横栏的 ws-key）；zhu：国师的单子，朱栏；start：与钮的左缘对齐（钮在左端的）
export function menuButton(label, items, { title = '', cls = '', base = 'ws-pb', zhu = false, start = false } = {}) {
  const btn = h('button.' + base + cls, { type: 'button', title: title || null, 'aria-haspopup': 'menu' }, label);
  return slip(btn, (close) => { const body = menuBody(typeof items === 'function' ? items() : items, close); return { body, focus: body.children[0] }; }, { cls: zhu ? '.zhu' : '', end: !start }).el;
}
// 那几行。挑了一行先收单子（close）再办；stay：办完单子还开着的（换像的单子，换了就在原处看）
export function menuBody(items, close) {
  const rows = items.map((it) => h('button' + (it.danger ? '.danger' : '') + (it.off ? '.off' : '') + (it.on ? '.on' : ''), {
    type: 'button', role: it.on === undefined ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': it.on === undefined ? null : String(!!it.on), 'aria-disabled': it.off ? 'true' : null,
    onclick: () => { if (it.off) return; if (!it.stay) close(true); it.onpick(); } }, h('b', it.label), it.off || it.hint ? h('small', it.off || it.hint) : null));
  return h('div.ws-menu', { role: 'menu', onkeydown: (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    rows[(rows.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length].focus();
  } }, rows);
}

// 条目头的「请国师」：补全此条、核史实、润色文字（照这一条说话），末一项圈定了自己说。
// 前几项写好话就呈（改动照常成折子，看过再落）；没接国师席时不给
export function guoshiMenu(ctx, segs, { label = '' } = {}) {
  if (!ctx.say && !ctx.ask) return null;
  const sc = ctx.doc.scenario;
  const items = ctx.say ? entryAsks(sc, segs).map((a) => ({ label: a.label, hint: a.hint, onpick: () => ctx.say(a.text, { send: true, pin: a.pin }) })) : [];
  if (ctx.ask) items.push({ label: '自己说…', hint: '圈定这一条，话自己写', onpick: () => ctx.ask({ path: format(segs), label: label || pathLabel(sc, segs) }) });
  return menuButton('请国师', items, { title: '把这一条交国师：补全、核史实、润色，或自己说', cls: '.shi', zhu: true });
}
