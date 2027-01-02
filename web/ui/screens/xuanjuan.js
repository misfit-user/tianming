// 选卷：一个剧本一卷手卷，一排搁在案上，合着看题签，展开就是那一年的天下——卷首题名与所入之身，当中舆图，卷尾一篇跋。
// 总有一卷展着，点别的一卷（或按左右键）就换；回车入卷，Esc 回启幕（案面与启幕那一长卷在 changjuan.js）。
// 入卷以后都还在这一卷里：开场白接在画后头展（kaichang.js），看过的画收进右头，点右头又收回来，另挑一卷；落座时回到画上。案边那张笺（anjian.js）说办到哪一步。
// 舆图借活舆图现画（scene/juantu.js），画好以前是素绢。
import { h } from '../core/dom.js';
import { hant } from '../core/hant.js';
import { cnNum } from '../core/numerals.js';
import { quality } from '../core/quality.js';
import { seedOf } from '../core/rand.js';
import { onViewport, rem } from '../core/viewport.js';
import { juanshen, loadFonts, openScrolls, quanxuan, tiao, xiang, zhibei } from '../kit/index.js';
import { profileOf } from '../model/identity.js';
import { juantu } from '../scene/juantu.js';
import { createAnjian, liang } from './anjian.js';
import { kaichang } from './kaichang.js';
import { inWorld } from './loading.js';
import { openSettings } from './settings.js';

const MODES = [
  { value: 'yanyi', label: '演义', note: '放手铺陈，枝叶可以出史；主角不会无故暴毙' },
  { value: 'strict_hist', label: '史实', note: '依史料收着写，数目起落小；主角也会病故' }
];
const REHEARSE = '隔离的离线裁判预演';
const NONE = [['本窗暂无开卷许可', '这里不能开普通新局。可从「續卷」读本窗已有存档，读回不会恢复预演资格。开启新的离线预演须另有官方卷许可。'], ['案上还没有卷', '官方诸卷没能载入，重开一次多半就好；也可以回启幕，从「著卷」自撰一卷。']];
// 包首的染色：前三样给官方诸卷按次序用，后几样给自家的卷
const DYES = ['#8c2f22', '#2f5a6b', '#4c6b46', '#6b4a2c', '#5a4468', '#3e5170', '#7a3b46', '#5c5a34'];

const split = (t, by) => String(t || '').split(by);
// 卷名：「天启七年·九月——君王初立，权阉当国」→ 天启七年／九月／君王初立、权阉当国
function named(name) {
  const [head, tail = ''] = split(name, /——|—/), [big, when = ''] = split(head, '·');
  return { big, when, tail: split(tail, /[，,]/).filter(Boolean) };
}
// 题签两行：官方的写朝号、年号；自家的写卷名、年号（几卷同一朝的才认得开）
function slip(s) {
  const [realm, when] = split(s.era, '·');
  return s.official && when ? [realm, when] : [named(s.name).big.slice(0, 7), when || realm];
}
// 跋里的直引号换成「」，括注写小些
const prose = (t) => t.replace(/["“]([^"”]*)["”]/g, '「$1」').split(/([（(][^）)]*[）)])/).filter(Boolean).map((x) => (/^[（(]/.test(x) ? h('small', x) : x));
const drawn = (tag, attrs) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const painted = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
// n 身上的动静走完（没有动静就当下）
const still = (n) => Promise.all((n.getAnimations?.() || []).map((a) => a.finished.catch(() => { /* 半路改了主意 */ })));

// onStart(哪一卷, 推演之法, 是否预演)：入卷；onBusy(忙不忙)：入卷以后到收摊，别的都别应声
export function createXuanjuan({ root, map, game, onStart, onBack, onBusy }) {
  const preview = game.refereeTrial?.isWorld() === true;
  const an = h('div.jz-an'), none = h('div'), said = h('p');
  const que = tiao(h('div.jz-que'), () => (fits.length ? { title: '接得住这一卷的', text: fits.join('、') } : null));
  const jian = createAnjian(() => act());
  const modes = quanxuan(MODES, { value: MODES[0].value, label: '推演之法', onchange: (v) => { mode = v; say(); } }), fa = h('div.jz-fa', modes, said);
  const el = h('section.scr.jz', { role: 'dialog', 'aria-modal': 'true', 'aria-label': '開卷' },
    an, h('div.jz-none', none), h('footer.jz-wei', que, jian.el));
  root.append(el);
  let vols = [], k = -1, opened = false, mode = MODES[0].value, resized = 0, fits = [];
  // 到哪一步了：挑着（pick）→ 内核读卷（read）→ 看开场白（open）→ 落座（sit）；opening 是内核交来的那一场
  let step = 'pick', opening = null;
  const to = (s) => { const was = step; step = el.dataset.step = s; if ((was === 'pick') !== (s === 'pick')) onBusy?.(s !== 'pick'); };
  const say = () => { said.textContent = preview ? '本窗只用离线固定答复，不连模型。' : MODES.find((m) => m.value === mode).note; };

  // ---------- 卷 ----------
  function make(s, i) {
    const n = seedOf(s.id), [big, small] = slip(s), v = { s, kai: h('div.jz-kai') };
    v.gun = tiao(h('button.jz-gun.q-shen', { type: 'button', 'aria-label': s.name, onclick: () => (i === k ? v.mian.turn() : unroll(i)) }, juanshen(big, small, h('i.fan'))),
    () => (i !== k ? { title: s.name, text: s.role } : v.mian.over() > 4 ? { text: v.mian.dao() ? '回到起头' : '后头还有，点一下接着展' } : null));
    v.el = h('article.jz-juan', { '--i': i, '--se': DYES[s.official ? i % 3 : 3 + n % 5], '--jin': `var(--jin-${(s.official ? i : n) % 3 + 1})` }, h('div.jz-chuang', v.kai), v.gun);
    return v;
  }

  // 一段卷面。摆不下的，没露的还卷在卷身那头，点卷身（或滚轮）接着展，到头了再点回起头；v.mian 是眼下露着的那一段
  function duan(v, ...inside) {
    const wen = h('div.jz-wen', inside), mian = h('div.jz-mian', { onwheel: (e) => { if (!e.deltaX) mian.scrollLeft -= e.deltaY; }, onscroll: () => look() }, wen);
    const over = () => mian.scrollWidth - mian.clientWidth, dao = () => -mian.scrollLeft > over() - 4, turn = (by) => mian.scrollTo({ left: by ? mian.scrollLeft - by * mian.clientWidth * .8 : dao() ? 0 : -over(), behavior: 'smooth' });
    const look = () => { if (v.mian !== me) return; const more = over() > 4; v.el.classList.toggle('chang', more); v.el.classList.toggle('dao', more && dao()); };
    const me = { el: h('div.jz-duan', mian), wen, over, dao, look, turn };
    return me;
  }

  // 头一回展开才写里头的字
  function write(v) {
    const { s } = v, { big, when, tail } = named(s.name), { hero, realms } = v.vol = game.volume(s.id) || { realms: [] };
    const [rank, who] = split(s.role, '·'), tie = who ? rank : hero?.title;
    v.tu = h('div.jz-tu' + (realms.length ? '' : '.wu'), h('p', realms.length ? '舆图正在设色' : '此卷没有舆图'));
    v.ba = s.background.trim() ? h('section.jz-ba', s.background.split(/\n+/).filter((t) => t.trim()).map((t) => h('p', prose(t.trim())))) : null;
    v.hua = v.mian = duan(v, v.tu,
      h('section.jz-yin', h('h2', { '--n': [...big].length, '--m': [...when].length }, h('span', hant(big)), when ? h('small', hant(when)) : null),
        h('div', tail.length ? h('p', tail.map((t) => h('span', hant(t)))) : null, hero ? h('div.q-xiang', xiang({ name: hero.name, portrait: hero.portrait, tie: tie ? [tie] : [] }), h('b', hero.name)) : null)),
      h('i.jz-kong'), v.ba);
    v.wen = v.hua.wen;
    v.fu = h('div.jz-fu', v.hua.el);
    v.kai.append(h('div.jz-lu', v.fu));
  }

  // 展开第 i 卷，原先那一卷合上；左邻右舍跟着让（怎么走在 xuanjuan.css）
  function unroll(i) {
    const v = vols[i];
    if (!v || i === k || step !== 'pick') return;
    k = i;
    if (!v.wen) write(v);
    an.style.setProperty('--k', i);
    vols.forEach((x, j) => { x.el.classList.toggle('kai', j === i); x.el.classList.toggle('hou', j > i); x.gun.setAttribute('aria-expanded', String(j === i)); });
    lacking();
    jian.ru.focus({ preventScroll: true });
    setTimeout(() => paint(v), 60);          // 卷先动起来：铺图要独占主线程一阵，动着的不受它的累
  }

  // 铺图：一次一卷，轮到时这卷已经合上了就不画；字占了多宽先量好，画在字底下化进绢里
  let queue = Promise.resolve();
  function paint(v) {
    queue = queue.then(async () => {
      if (!opened || step === 'sit' || vols[k] !== v || !v.vol.realms.length) return;      // 落座以后舆图归局里
      const box = v.wen.getBoundingClientRect(), ba = v.ba ? v.ba.getBoundingClientRect().right - box.left : -rem(11), left = Math.max(0, ba - rem(20)), w = box.width - left, tall = box.height;
      v.wen.style.setProperty('--ba', `${ba}px`);
      v.mian.look();
      if (!(w > 0) || v.size === `${w}×${tall}`) return;
      v.size = `${w}×${tall}`;
      const pic = await juantu(map, v.vol, { w, h: tall, dpr: Math.min(quality().maxPixelRatio, window.devicePixelRatio || 1), clear: [Math.max(0, ba - left + rem(7)) / w, 1 - rem(19) / w] });
      const guo = drawn('svg', { viewBox: `0 0 ${w} ${tall}` });
      guo.append(...v.vol.realms.map((r) => tiao(drawn('path', { d: pic.edge(r) }), { title: r.name, text: about(r) })));
      v.shot = pic.shot;
      v.tu.replaceChildren(pic.canvas, guo);
      v.tu.classList.remove('wu');
      v.tu.classList.add('hua');
    }).catch((err) => { console.warn('[newui] 卷里的舆图没画成', err); v.size = ''; v.shot = null; v.tu.classList.add('wu'); v.tu.replaceChildren(h('p', '舆图没能画出来')); });   // 下回展开再试
  }
  const about = (r) => [r.leader && !/^[（(]/.test(r.leader) ? `其主${r.leader}` : '', r.rank ? `国势天下第${cnNum(r.rank)}` : ''].filter(Boolean).join('，');

  // ---------- 卷下 ----------
  // 眼下的推演之器接不接得住这一卷，先在这里说，不等开了局才报；合用的有哪几样，手指过去看
  function lacking() {
    const s = vols[k]?.s, fit = s && !preview && game.fitFor(s.id), bare = !preview && !game.config.aiConfig('primary').configured;
    const [head, body, go] = bare ? ['推演之器还没配', '照常理政、走日、月结都行，只是推演不了。', '去典章配']
      : fit ? ['眼下的模型怕接不住这一卷', [h('i', fit.model), ` 一次只${fit.lacks.map((x) => `${x.what === 'reads' ? '读得进' : '写得出'} ${x.has}K`).join('、')} 词元，此卷要 ${fit.lacks.map((x) => `${x.wants}K`).join('、')}。`], '去典章换'] : [];
    fits = (!bare && fit?.models) || [];
    que.replaceChildren(...(head ? [h('b', head), h('p', body, h('button', { type: 'button', onclick: () => openSettings({ tab: 'ai' }).closed.then(lacking) }, go))] : []));
  }

  // ---------- 入卷 ----------
  const act = () => (step === 'pick' ? enter() : step === 'open' ? down() : null);
  game.on('kernel:loading', ({ text, pct }) => { if (step === 'read' || step === 'sit') jian.step(inWorld(text), pct ? pct / 100 * (step === 'sit' ? .8 : 1) : 0); });

  // 内核读卷要独占主线程：画铺完了、卷展到位了、圈也擦了，再交给它
  async function enter(m = mode) {
    const v = vols[k];
    if (!v || step !== 'pick') return;
    if (preview && !game.refereeTrial.offered(v.s.id)) { open(v.s.id); return; }
    to('read');
    jian.work();
    paint(v);
    await queue;
    await still(v.gun);
    await painted();
    onStart(v.s.id, m, preview);
  }

  // 开场白接在画后头：卷面往右走一程，看过的画收进右头的卷身。can：看完能不能又合上、另挑一卷
  async function read(o, can = true) {
    const v = vols[k], { el: kc, ready } = kaichang(o), who = o.player?.clean || o.player?.name, word = hant(profileOf(o.perspective || game.perspective()).enter);
    await Promise.all([ready, loadFonts({ 'TM-Syuku': word }), jian.done()]);
    opening = { begin: o.begin, leave: can && o.leave };
    v.bai?.el.remove();
    v.you?.remove();
    v.bai = duan(v, kc);
    v.you = opening.leave ? tiao(h('button.jz-you.q-shen', { type: 'button', 'aria-label': '收回来，另挑一卷', onclick: shut }, zhibei(h('i.fan'))), { text: '收回来，另挑一卷' }) : h('div.jz-you.q-shen', zhibei());
    v.fu.append(v.bai.el);
    v.el.append(v.you);
    await painted();
    v.mian = v.bai;
    v.el.classList.add('bai');
    v.mian.look();
    to('open');
    jian.ask(word, liang(who ? `以${who}之身入局` : '就此入局', '往后的史书，从这一日写起。'), 500);
  }
  // 卷面走回画上
  function huahui() {
    const v = vols[k];
    opening = null;
    v.el.classList.remove('bai');
    v.mian = v.hua;
    v.mian.look();
  }
  function shut() {
    if (step !== 'open' || !opening.leave) return;
    const { leave } = opening;
    resume();
    leave();
  }
  // 落座：先回到画上，再把主线程交给内核
  async function down() {
    const { begin } = opening;
    huahui();
    jian.work();
    await sit();
    begin();
  }
  // 往后舆图归局里：正铺着的画铺完，不再铺新的；案上诸物也不再应声
  async function sit() {
    if (step !== 'sit') to('sit');
    el.inert = true;
    await queue;
    await painted();
  }
  // 局里都摆好了：圈合上，等卷面走回画上。回话是那幅画：在屏上占着的框、渲它的那一镜（没有画的不给）
  async function done() {
    const v = vols[k];
    await Promise.all([jian.done(), still(v.fu)]);
    return v.shot ? { box: v.tu.getBoundingClientRect(), shot: v.shot } : null;
  }
  // 没开成，或是看完开场白又合上：卷还展在案上，接着挑
  function resume() {
    el.inert = false;
    if (opening) huahui();
    to('pick');
    jian.ask(preview ? REHEARSE : '入卷', fa);
    jian.ru.focus({ preventScroll: true });
  }

  // 摆卷：sid 先展开哪一卷；预演窗里只摆许了的那一卷
  function lay(sid) {
    const all = game.scenarios(), list = preview ? all.filter((s) => s.official && (!sid || s.id === sid) && game.refereeTrial.offered(s.id)) : all;
    vols = list.map(make);
    k = -1;
    an.style.setProperty('--n', list.length);
    an.replaceChildren(...vols.map((v) => v.el));
    el.classList.toggle('wu', !list.length);
    none.replaceChildren(...(list.length ? [] : NONE[preview ? 0 : 1].map((t, i) => h(i ? 'p' : 'b', t))));
    say();
    loadFonts({ 'TM-Syuku': '入卷' + list.map((s) => hant(s.name + slip(s).join(''))).join('') }).catch(() => { /* 字没到齐：先用垫底的字写着 */ });
    return Math.max(0, list.findIndex((s) => s.id === sid));
  }

  function onKey(e) {
    if (openScrolls()) return;
    if (step === 'sit') { e.stopImmediatePropagation(); return; }          // 底下的书案已经摆着了，还盖着，键别漏下去
    const dir = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
    if (dir) step === 'open' ? vols[k].mian.turn(dir) : unroll(k + dir);
    else if (e.key === 'Escape') step === 'open' ? shut() : leave();
    else if (e.key === 'Enter' && !el.contains(document.activeElement)) act();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  onViewport(() => { clearTimeout(resized); if (opened) resized = setTimeout(() => vols[k] && paint(vols[k]), 260); });

  // 收摊：按键不再管用；等 covered（启幕那一长卷盖过来，一个 Promise）了再撤，连画带字一起放掉
  function close(covered) {
    if (!opened) return;
    opened = false;
    opening = null;
    to('pick');
    window.removeEventListener('keydown', onKey, true);
    const gone = vols;
    vols = [];
    Promise.resolve(covered).then(() => { gone.forEach((v) => v.el.remove()); if (!opened) el.classList.remove('on'); });
  }
  const leave = () => { if (step === 'pick') close(onBack()); };

  // sid：先展开哪一卷；after：等多久才展（启幕那一长卷卷过去，这一卷接着往回展）
  function open(sid, after = 420) {
    const first = lay(sid);
    el.inert = false;
    to('pick');
    jian.ask(preview ? REHEARSE : '入卷', fa, after);
    if (!opened) {
      opened = true;
      window.addEventListener('keydown', onKey, true);
      el.classList.add('on');
    }
    return new Promise((r) => setTimeout(() => { if (k < 0) unroll(first); r(); }, after));   // 手快的已经点了别的卷，就依他
  }

  return {
    get opened() { return opened; },
    open,
    close,
    leave,
    enter,
    read,
    sit,
    done,
    resume
  };
}
