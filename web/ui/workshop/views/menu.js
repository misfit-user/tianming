// 剧本工坊 · 一枚钮带一张小单：点开列几条（名 + 一句小字），↑↓ 挑、回车定、Esc 罢，点别处或 Tab 走开就收起。
// 单子贴着钮的右缘往下开；下面放不下（滚动的那一栏里）就往上开。
import { h } from '../../core/dom.js';
import { entryAsks } from '../model/asks.js';
import { format } from '../model/path.js';
import { pathLabel } from '../model/catalog.js';
import { icon } from '../agent/icons.js';

// items：[{ label, hint, onpick, danger（删去之类，朱字）, on（开着没有：前面打勾）, off（做不了的缘由：灰着，点了不动） }]，
// 或一个点开时现取的函数；base：钮的样子（纸上的 ws-pb、横栏的 ws-key）
export function menuButton(label, items, { title = '', cls = '', base = 'ws-pb' } = {}) {
  const btn = h('button.' + base + cls, { type: 'button', title: title || null, 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, label);
  const wrap = h('span.ws-mn', btn);
  let pop = null;
  const onDoc = (e) => { if (pop && !wrap.contains(e.target)) close(false); };
  function close(refocus) {
    if (!pop) return;
    pop.remove();
    pop = null;
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onDoc, true);
    if (refocus) btn.focus();
  }
  function open() {
    const rows = (typeof items === 'function' ? items() : items).map((it) => h('button.ws-pick-row' + (it.danger ? '.danger' : '') + (it.off ? '.off' : '') + (it.on ? '.on1' : ''), {
      type: 'button', role: it.on === undefined ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': it.on === undefined ? null : String(!!it.on), 'aria-disabled': it.off ? 'true' : null, title: it.title || null,
      onclick: () => { if (it.off) return; close(true); it.onpick(); } }, it.on ? icon('check') : null, h('b', it.label), it.off || it.hint ? h('small', it.off || it.hint) : null));
    pop = h('div.ws-pick.ws-menu', { role: 'menu' }, h('div.ws-pick-list', rows));
    pop.addEventListener('keydown', (e) => {
      const i = rows.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        rows[(i + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length].focus();
      } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    });
    wrap.append(pop);
    btn.setAttribute('aria-expanded', 'true');
    // 下面放不下就往上开
    const pane = wrap.closest('[data-sk]') || document.body;
    const room = pane.getBoundingClientRect().bottom - btn.getBoundingClientRect().bottom;
    pop.classList.toggle('up', room < pop.offsetHeight + 8 && btn.getBoundingClientRect().top - pane.getBoundingClientRect().top > room);
    document.addEventListener('pointerdown', onDoc, true);
    if (rows[0]) rows[0].focus();
  }
  // Tab 走出单子也收起（窗口失焦那种没有去处的不算）
  wrap.addEventListener('focusout', (e) => { if (pop && e.relatedTarget && !wrap.contains(e.relatedTarget)) close(false); });
  btn.addEventListener('click', () => (pop ? close(true) : open()));
  btn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !pop) { e.preventDefault(); open(); } });
  return wrap;
}

// 条目头的「请国师」：补全此条、核史实、润色文字（照这一条说话），末一项圈定了自己说。
// 前几项写好话就呈（改动照常成折子，看过再落）；没接国师席时不给
export function guoshiMenu(ctx, segs, { label = '' } = {}) {
  if (!ctx.say && !ctx.ask) return null;
  const sc = ctx.doc.scenario;
  const items = ctx.say ? entryAsks(sc, segs).map((a) => ({ label: a.label, hint: a.hint, title: a.text, onpick: () => ctx.say(a.text, { send: true, pin: a.pin }) })) : [];
  if (ctx.ask) items.push({ label: '自己说…', hint: '圈定这一条，话自己写', onpick: () => ctx.ask({ path: format(segs), label: label || pathLabel(sc, segs) }) });
  return menuButton('请国师', items, { title: '把这一条交国师：补全、核史实、润色，或自己说', cls: '.ws-mn-btn' });
}
