// 可点的器物：漆牌、牙牌、小方钮、墨点钮、签子、书根、印、开关、镇尺、书写笺、朱签角标。
import { h } from '../../core/dom.js';
import { num } from '../../core/numerals.js';
import { sealCanvas } from '../brush.js';
import { seedOf } from '../../core/rand.js';
import { bus } from '../../core/bus.js';
import { tiao } from './tiao.js';

// 朱签角标：竖写数目；n 为 0 或空时不出
export function qian(n) {
  if (!n) return null;
  return h('span.q-qian', typeof n === 'number' ? num(n) : n);
}

// 漆牌按钮：pai({ title: '百官奏疏', sub: '今日十三件', badge: 13, onclick, aside, disabled })
export function pai({ title, sub, badge = 0, onclick, aside = false, disabled = false, className = '' }) {
  return h('button.q-qi.q-pai' + (aside ? '.aside' : ''), {
    type: 'button', class: className, onclick: disabled ? null : onclick, 'aria-disabled': disabled ? 'true' : null
  }, h('b.q-gold', title), sub ? h('small', sub) : null, qian(badge));
}

// 牙牌：小签按钮或标签
export function yapai(text, { onclick, title } = {}) {
  return h(onclick ? 'button.q-yapai' : 'span.q-yapai', { type: onclick ? 'button' : null, onclick, title }, text);
}

// 做不了的牙牌：灰着，悬停写缘由，点了也只把缘由报一声（照 CK3：做不了的事不藏，写明差什么）
export function yapaiOff(text, reason, { note = '' } = {}) {
  return h('button.q-yapai.off', { type: 'button', 'aria-disabled': 'true', title: [note, reason].filter(Boolean).join('　'),
    onclick: () => bus.emit('kernel:toast', { text: `${text}：${reason}` }) }, text);
}

// 系在器物上的牙牌小签（一截红绳一个盘长结），场景层按锚点定位
export function tag(text) {
  return h('div.q-tag', h('i'), h('span.q-yapai', text));
}

// 小方钮：顶栏的「总」「问」「典」
export function btn(ch, { title, onclick } = {}) {
  return h('button.q-btn', { type: 'button', title, 'aria-label': title, onclick }, h('b.q-gold', ch));
}

// 墨点钮：舆图上的钮是一点墨，字写在墨上；指到、当前的（.on）那一点蘸朱。名目与用处都在签条里说，墨旁不另写小字。
// off：做不了的——淡墨，指到也不蘸朱，tip 写缘故
export function modian(face, name, { tip = '', onclick, off = false, cls = '', value } = {}) {
  return tiao(h('button.q-dian' + cls + (off ? '.off' : ''), { type: 'button', 'aria-label': name, 'aria-disabled': off ? 'true' : null, dataset: value ? { value } : {}, onclick }, h('b', face)), { title: name, text: tip });
}

// 签子：一排竖签，选中的那枝朱红。qianzi(['民情','阶层',…], { value, onchange, big })
export function qianzi(items, { value, onchange, big = false } = {}) {
  const el = h('div.q-qianzi' + (big ? '.big' : ''), { role: 'tablist' });
  const opts = items.map((it) => (typeof it === 'string' ? { value: it, label: it } : it));
  const set = (v, fire) => {
    value = v;
    [...el.children].forEach((b) => {
      const on = b.dataset.value === String(v);
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (fire && onchange) onchange(v);
  };
  for (const o of opts) {
    el.append(h('button', { type: 'button', role: 'tab', dataset: { value: o.value }, title: o.title, onclick: () => set(o.value, true) }, o.label));
  }
  set(value ?? opts[0]?.value, false);
  el.setValue = (v) => set(v, false);
  el.getValue = () => value;
  return el;
}

// 圈选：几个词写成一行，朱笔圈着当前那个（排法、口径这类几选一的小事，不必挂一排签子）。quanxuan([{ value, label, title }], { value, onchange, label })
export function quanxuan(items, { value, onchange, label } = {}) {
  const el = h('span.q-quanxuan', { role: 'radiogroup', 'aria-label': label });
  const set = (v) => {
    value = v;
    for (const b of el.children) { const on = b.dataset.value === String(v); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
  };
  for (const it of items) {
    el.append(h('button', { type: 'button', role: 'radio', dataset: { value: it.value }, title: it.title, onclick: () => { if (value !== it.value) { set(it.value); onchange?.(it.value); } } }, it.label));
  }
  set(value);
  el.setValue = set;
  return el;
}

// 书根：平摞着的一册书，题名写在朝外的那一头（只容两个字）。shugen({ name: '官制', key, on, onclick })；翻开的那一册抽出半截（.on）
export function shugen({ name, key = '', on = false, onclick }) {
  return h('button.q-shugen' + (on ? '.on' : ''), { type: 'button', onclick, dataset: { name, key } }, name);
}

// 印按钮：sealButton({ chars: ['诏','付','有','司'], size: '6.75rem', title, onclick })
export function sealButton({ chars, style = 'bai', size = '6.75rem', title, onclick, family = 'TM-MaShanZheng', rotate = -3 }) {
  const el = h('button.q-seal', { type: 'button', title, 'aria-label': title || chars.join(''), onclick,
    style: { width: size, height: size, border: '0', padding: '0', background: 'none', rotate: `${rotate}deg` } });
  const paint = () => {
    const c = sealCanvas({ chars, style, w: 216, seed: seedOf(chars.join('')), family });
    el.style.backgroundImage = `url(${c.toDataURL()})`;
    el.style.backgroundSize = '100% 100%';
  };
  document.fonts.load(`100px "${family}"`, chars.join('')).then(paint, paint);
  return el;
}

// 开关：kaiguan('自动存档', { checked, onchange })
export function kaiguan(label, { checked = false, onchange } = {}) {
  const input = h('input', { type: 'checkbox', checked, onchange: () => onchange?.(input.checked) });
  return h('label.q-kaiguan', input, h('span.cao', h('i')), label ? h('span', label) : null);
}

// 镇尺：chi({ min, max, step, value, format, onchange })
export function chi({ min = 0, max = 1, step = 0.01, value = 0, format = (v) => Math.round(v * 100) + '%', oninput, onchange } = {}) {
  const out = h('output', format(value));
  const input = h('input', { type: 'range', min, max, step, value,
    oninput: () => { out.textContent = format(+input.value); oninput?.(+input.value); },
    onchange: () => onchange?.(+input.value) });
  return h('label.q-chi', input, out);
}

// 书写笺：shu({ placeholder, vertical, value, oninput })
export function shu({ placeholder = '', vertical = false, value = '', oninput, rows } = {}) {
  return h('textarea.q-shu' + (vertical ? '.v' : ''), { placeholder, value, rows, oninput: (e) => oninput?.(e.target.value), spellcheck: 'false' });
}
