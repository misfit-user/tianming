// 剧本工坊 · 色谱：代表色从颜料里挑，不开系统的调色盘。上两排是游戏舆图用的十六色，下三排是别的颜料，要细调的再拖三道尺、写色值。
// 指着哪一样（没指着就说眼下这一色），底下说它叫什么、与哪几方相近。
// 改一方的色，舆图自带的那几份一并改，算一笔（model/pigments.js tintOps）。
import { h } from '../../core/dom.js';
import { format } from '../model/path.js';
import { INKS, MORE, hexOf, toneOf, hexFrom, isDark, apart, SAME, pigmentName, others, alike, tintOps, flagColor } from '../model/pigments.js';
import { slip } from './slip.js';
import { say, originId } from './fields.js';

const PER = 8;         // 一排几样
const FALLBACK = '#8a6d3b';
const RULERS = [['色相', 360], ['浓淡', 100], ['明暗', 100]];

// 三道尺的底：别的两样不动，单这一样从头到尾是什么色
const track = (k, [a, b, c]) => 'linear-gradient(90deg, ' + (k === 0 ? [0, 60, 120, 180, 240, 300, 360].map((x) => hexFrom([x, b, c])) : k === 1 ? [hexFrom([a, 0, c]), hexFrom([a, 100, c])] : [hexFrom([a, b, 0]), hexFrom([a, b, 50]), hexFrom([a, b, 100])]).join(', ') + ')';

// 贴着 face 开一张色谱，改的是 segs 那一处。paint(色)：挑了、拖着的时候叫一声，那一格好跟着变
export function colorSlip(ctx, face, segs, paint) {
  const doc = ctx.doc, sc = () => doc.scenario;
  const at = segs.length === 3 && segs[0] === 'factions' && segs[2] === 'color' ? segs[1] : -1;   // 改的是哪一方的旗色
  return slip(face, () => {
    const origin = originId(), label = say(ctx, segs, '改');
    const rest = at < 0 ? [] : others(sc(), at);
    const lead = at >= 0 && !!(sc().playerInfo && sc().factions[at].name && sc().playerInfo.factionName === sc().factions[at].name);
    let hex = (at < 0 ? hexOf(doc.get(segs)) : flagColor(sc(), sc().factions[at])) || FALLBACK, tone = toneOf(hex);

    const commit = () => {
      if (hexOf(doc.get(segs)) === hex) return;
      const ops = at < 0 ? [{ segs, value: hex }] : tintOps(sc(), at, hex);
      doc.transact(label, (tx) => { for (const o of ops) tx.set(o.segs, o.value); }, { origin });
    };
    const patches = INKS.concat(MORE).map(([name, c], n) => {
      const tell = () => remark(c);
      return h('button.ws-se-p' + (isDark(c) ? '.dk' : '') + (alike(c, rest).length ? '.used' : ''), { type: 'button', role: 'option', '--c': c, 'aria-label': name, onclick: () => { hex = c; tone = toneOf(c); show(); commit(); },
        onpointerenter: tell, onfocus: tell, onpointerleave: () => remark(), onblur: () => remark() }, h('span', name));
    });
    const hue = RULERS.map(([name, max], k) => {
      const input = h('input.ws-se-r', { type: 'range', min: 0, max, 'aria-label': name, oninput: () => { tone[k] = Number(input.value); hex = hexFrom(tone); show(); }, onchange: commit });
      return h('label', h('span', name), input);
    });
    const code = h('input.ws-in', { spellcheck: 'false', maxlength: 7, 'aria-label': '色值', oninput: () => {
      const v = hexOf(code.value);
      code.classList.toggle('bad', !v);
      if (v) { hex = v; tone = toneOf(v); show(true); commit(); }
    }, onblur: () => { code.value = hex; code.classList.remove('bad'); } });
    const now = h('i.ws-se-c'), name = h('b'), note = h('small');
    function remark(c = hex) {
      const like = alike(c, rest);
      now.style.setProperty('--c', c);
      name.textContent = pigmentName(c);
      note.classList.toggle('warn', like.length > 0);
      note.textContent = like.length ? '与' + like.slice(0, 2).join('、') + (like.length > 2 ? '等' + like.length + '方' : '') + '相近'
        : lead ? '玩家这一方，图上总画缃黄' : '';
    }
    function show(typing) {
      if (!typing) code.value = hex;
      hue.forEach((el, k) => { const input = el.children[1]; input.value = String(tone[k]); input.style.setProperty('--g', track(k, tone)); });
      patches.forEach((b, n) => { const on = apart(hex, INKS.concat(MORE)[n][1]) < SAME; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      remark();
      paint(hex);
    }
    const step = (e) => {
      const i = patches.indexOf(document.activeElement);
      const to = i < 0 ? undefined : { ArrowLeft: i - 1, ArrowRight: i + 1, ArrowUp: i - PER, ArrowDown: i + PER, Home: 0, End: patches.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      if (patches[to]) patches[to].focus();
    };
    show();
    const sheet = (title, note2, list) => [h('p.ws-se-t', title, note2 ? h('small', note2) : null), h('div.ws-se-g', { role: 'listbox', 'aria-label': title, onkeydown: step }, list)];
    const body = h('div.ws-se', at < 0 ? sheet('常用', '', patches.slice(0, INKS.length)) : sheet('舆图十六色', '图上只用这些，邻国错开', patches.slice(0, INKS.length)), sheet('别的颜料', '', patches.slice(INKS.length)),
      h('div.ws-se-h', hue, h('label', h('span', '色值'), code)), h('footer', now, name, note));
    return { body, focus: patches.find((b) => b.classList.contains('on')) || patches[0], ready: () => remark() };   // 刚开：先说眼下这一色，不说光标落着的那样
  }, { cls: '.se' });
}

// 字段那一格：一块色、它的名
export function colorEditor(ctx, segs, value) {
  const path = format(segs), keys = !!(ctx.ui && ctx.ui.keys);
  const patch = h('i.ws-se-c'), name = h('span'), code = keys ? h('code') : null;
  const paint = (v) => {
    const hex = hexOf(v);
    patch.classList.toggle('none', !hex);
    if (hex) patch.style.setProperty('--c', hex);
    name.textContent = pigmentName(v) || (v ? String(v) : '未定');
    if (code) code.textContent = hex || String(v || '');
  };
  const face = h('button.ws-in.ws-link.ws-sel.ws-se-f', { type: 'button', 'aria-haspopup': 'dialog', dataset: { fk: path, live: '' } }, patch, name, code);
  face.repaint = () => paint(ctx.doc.get(segs));   // 别处改了这一色（点题头的旗子换的）：名录那边叫一声
  paint(value);
  return colorSlip(ctx, face, segs, paint).el;
}
