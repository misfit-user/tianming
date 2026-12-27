// 剧本工坊 · 图：稿子里的图照图摆，不摆那一长串编码。小的一幅（picture）立绘那一格、朱字、折子、改动账都用，点开看大的（showPictures）；
// 立绘那一格与题头的像点开同一张单子（pictureSlip）：换一张、请国师画、去掉，或写网址。改了就在原处看，单子不收
import { h, replaceChildren as put } from '../../core/dom.js';
import { portrait } from '../../adapter/workshop-start.js';
import { print } from '../../adapter/workshop-pictures.js';
import { isPortrait, pictureNote, framing } from '../model/pictures.js';
import { portraitAsks } from '../model/asks.js';
import { format, get } from '../model/path.js';
import { labelAt } from '../model/catalog.js';
import { say, originId } from './fields.js';
import { unroll } from './scroll.js';
import { slip } from './slip.js';
import { menuBody } from './menu.js';

const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// 这张图在谁名下：离得最近、有名字的那一条
export function ownerOf(sc, segs) {
  for (let n = segs.length - 1; n > 0; n--) {
    const v = get(sc, segs.slice(0, n)), name = isPlain(v) ? str(v.name) || str(v.title) : '';
    if (name) return name;
  }
  return '';
}

// 装裱过的一小幅：底下垫着名字的头一个字，图没载到就露出它。open：点了做什么（多半是看大的），不给就只是一幅画
export function picture(src, { name = '', cls = '', tip = '看大图', open = null, onbad = null } = {}) {
  const url = portrait(src), img = url ? h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' }) : null;
  if (img) img.addEventListener('error', () => { img.remove(); onbad?.(); }, { once: true });
  const face = [h('span', [...(name || '图')][0]), img];
  return open ? h('button.ws-tu' + cls, { type: 'button', title: tip, 'aria-label': tip + (name ? '：' + name : ''), onclick: (e) => { e.preventDefault(); e.stopPropagation(); open(); } }, face) : h('i.ws-tu' + cls, face);
}

// 正画着的一幅：空着的纸上，墨一点点洇开
export const wetPicture = (cls = '') => h('i.ws-tu.wet' + cls, { role: 'img', 'aria-label': '正画着' }, h('b'), h('b'), h('b'));

// 稿子里某一处的图，看大的时候怎么题：在谁名下、是哪一格；立绘的画出游戏里露出来的那一块
export const atPlace = (sc, segs) => ({ title: ownerOf(sc, segs), note: labelAt(sc, segs) || format(segs), framed: isPortrait(segs) });
const WIDE = [0, '34rem', '56rem', '68rem', '80rem'];   // 几幅并着看，展卷多宽
// 看大的：一幅，或几幅（至多四幅）并着看（改前改后、几张里挑一张），整幅都露出来。list：[{ src, label, foot（底下另摆的钮） }]；where：{ title, note, framed }；actions：卷脚的牙牌
export function showPictures(list, { title = '', note = '', framed = false, actions = [] } = {}) {
  const told = h('small.ws-hint', { hidden: true }, '朱框里是游戏里露出来的一块。');
  const leaf = ({ src, label, foot }) => {
    const img = h('img', { alt: label || '', decoding: 'async' }), box = h('div', img), size = h('small');
    img.addEventListener('load', () => {
      const f = framed && framing(img.naturalWidth, img.naturalHeight), at = (v) => (v * 100).toFixed(2) + '%';
      size.textContent = img.naturalWidth + ' × ' + img.naturalHeight;
      if (f) { box.append(h('i', { style: { left: at(f.left), top: at(f.top), width: at(f.width), height: at(f.height) } })); told.hidden = false; }
    });
    img.addEventListener('error', () => put(box, h('p', '这张图没取到')), { once: true });
    img.src = portrait(src);
    return h('figure', box, h('figcaption', label ? h('b', label) : null, size), foot);
  };
  return unroll({ title: title || '看图', note, actions, content: h('div.ws-tus', { dataset: { n: list.length } }, h('div', list.map(leaf)), told), width: WIDE[list.length] });
}

// 拣一张图放进 segs 那一处：先缩好再写；不成说明缘由，稿子不动
async function takePicture(ctx, segs, file, origin = originId()) {
  let made;
  try { made = await print(file); } catch (err) { ctx.notice((err && err.message) || '这张图放不进来', 'warn'); return; }
  ctx.doc.set(segs, made.src, say(ctx, segs, '换'), { origin });
}
const pictureIn = (list) => [...(list || [])].find((f) => /^image\//.test(f.type));
// 图直接拖到这一处来
function dropPicture(el, take) {
  const has = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  el.addEventListener('dragover', (e) => { if (has(e)) { e.preventDefault(); el.classList.add('drag'); } });
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', (e) => {
    if (!has(e)) return;
    e.preventDefault();
    e.stopPropagation();   // 单子连着那一格：拖在单子上的，那一格不再接一回
    el.classList.remove('drag');
    const f = pictureIn(e.dataTransfer.files);
    if (f) take(f);
  });
  return el;
}

// 贴着 face 开的单子，改的是 segs 那一处。face 自己跟着变（data-live：外壳在每笔之后叫它重画）
export function pictureSlip(ctx, face, segs) {
  const doc = ctx.doc, now = () => str(doc.get(segs));
  const own = slip(face, (close) => {
    const origin = originId(), left = h('div'), note = h('p'), acts = h('div'), at = h('textarea.ws-in.one', { rows: 1, spellcheck: 'false', 'aria-label': '网址或站内路径', dataset: { fk: format(segs) + '#at' } });
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => { const f = file.files[0]; file.value = ''; if (f) take(f); } });
    const write = (v) => { if (now() !== v) doc.set(segs, v, say(ctx, segs, v ? '换' : '去'), { origin }); show(); };
    async function take(f) {
      note.textContent = '正在缩印……';
      await takePicture(ctx, segs, f, origin);
      if (left.isConnected) show();
    }
    function show() {
      const v = now(), sc = doc.scenario, has = !!v, said = pictureNote(v), name = ownerOf(sc, segs), hand = acts.contains(document.activeElement);
      put(left, picture(v, { name, cls: '.da', open: has ? () => { close(true); showPictures([{ src: v }], atPlace(sc, segs)); } : null, onbad: () => { note.textContent = said.text + '。没取到，路径写对了么'; } }));
      note.textContent = said.text + (said.heavy ? '，偏大；拣原图重放一次会缩好' : '');
      at.value = said.kind === 'own' ? '' : v;
      at.placeholder = said.kind === 'own' ? '图存在稿子里；也可改写成网址' : '或写网址、站内路径';
      const asks = ctx.say && isPortrait(segs) ? portraitAsks(sc, segs, v) : [];
      put(acts, menuBody([
        { label: has ? '换一张' : '拣一张', hint: '从电脑里拣，拖来、贴来也行', stay: true, onpick: () => file.click() },
        ...asks.map((a) => ({ label: a.label, hint: a.hint, onpick: () => ctx.say(a.text, { send: !a.open, pin: a.pin }) })),   // open：话只起了头，等人写完
        has ? { label: '去掉', hint: '可撤销', stay: true, danger: true, onpick: () => write('') } : null].filter(Boolean), close));
      if (hand) acts.querySelector('button')?.focus({ preventScroll: true });
    }
    const moved = () => { const v = at.value.trim(); if (v || pictureNote(now()).kind !== 'own') write(v); };
    at.addEventListener('change', moved);
    at.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); moved(); } });
    show();
    const body = dropPicture(h('div.ws-tu-s', { onpaste: (e) => { const f = e.clipboardData && pictureIn(e.clipboardData.files); if (f) { e.preventDefault(); take(f); } } }, left, h('div', note, acts, at, file)), take);
    return { body, focus: acts.querySelector('button') };
  }, { cls: '.tu' });
  dropPicture(own.el, (f) => takePicture(ctx, segs, f));
  return own;
}

// 立绘那一格：一小幅、一句话（存在稿子里、站内的、网上的）
export function pictureEditor(ctx, segs) {
  const face = h('button.ws-in.ws-link.ws-sel.ws-tu-f', { type: 'button', 'aria-haspopup': 'dialog', dataset: { fk: format(segs), live: '' } });
  face.repaint = () => { const v = ctx.doc.get(segs), said = pictureNote(v); face.title = said.kind === 'site' ? v : ''; put(face, picture(v, { name: ownerOf(ctx.doc.scenario, segs) }), h('span' + (said.kind === 'none' ? '.ws-ph' : ''), said.text)); };
  face.repaint();
  return pictureSlip(ctx, face, segs).el;
}
