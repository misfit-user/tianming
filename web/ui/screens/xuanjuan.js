// 选卷：一个剧本一卷手卷，一排搁在案上，合着看题签，展开就是那一年的天下——卷首题名与所入之身，当中舆图，卷尾一篇跋。
// 总有一卷展着，点别的一卷（或按左右键）就换；回车入卷，Esc 回启幕。
// 舆图借活舆图现画（scene/juantu.js），画好以前是素绢；案上铺满了，底下的山川看不见，让它歇着。
import { h } from '../core/dom.js';
import { hant } from '../core/hant.js';
import { cnNum } from '../core/numerals.js';
import { quality } from '../core/quality.js';
import { seedOf } from '../core/rand.js';
import { onViewport, rem } from '../core/viewport.js';
import { loadFonts, openScrolls, quanxuan, tiao, xiang } from '../kit/index.js';
import { juantu } from '../scene/juantu.js';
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

export function createXuanjuan({ root, stage, map, game, onStart, onBack }) {
  const preview = game.refereeTrial?.isWorld() === true;
  const an = h('div.jz-an'), none = h('div.jz-none'), que = h('div.jz-que'), said = h('p');
  const ru = h('button.jz-ru', { type: 'button', onclick: () => enter() }, h('b', preview ? REHEARSE : '入卷'));
  const modes = quanxuan(MODES, { value: MODES[0].value, label: '推演之法', onchange: (v) => { mode = v; say(); } });
  const el = h('section.scr.jz', { role: 'dialog', 'aria-modal': 'true', 'aria-label': '開卷' },
    h('h1', '開卷'), h('button.jz-hui', { type: 'button', onclick: () => leave() }, '回启幕'), an, none, h('footer.jz-wei', que, ru, h('div.jz-fa', modes, said)));
  root.append(el);
  let vols = [], k = -1, opened = false, starting = false, mode = MODES[0].value, rest = 0, resized = 0;
  const say = () => { said.textContent = preview ? '本窗只用离线固定答复，不连模型。' : MODES.find((m) => m.value === mode).note; };

  // ---------- 卷 ----------
  function make(s, i) {
    const n = seedOf(s.id), [big, small] = slip(s), v = { s, kai: h('div.jz-kai') };
    const tou = () => [h('i.tou'), h('i.tou')];
    v.gun = tiao(h('button.jz-gun', { type: 'button', 'aria-label': s.name, onclick: () => (i === k ? v.turn() : unroll(i)) },
      h('span.bei', tou(), h('i.fan')), h('span.jin', tou(), h('i.gan'), h('span.qian', h('b', hant(big)), small ? h('small', hant(small)) : null), h('i.dai'))),
    () => (i !== k ? { title: s.name, text: s.role } : v.over() > 4 ? { text: v.dao() ? '回到卷首' : '后头还有，点一下接着展' } : null));
    v.el = h('article.jz-juan', { '--i': i, '--se': DYES[s.official ? i % 3 : 3 + n % 5], '--jin': `var(--jin-${(s.official ? i : n) % 3 + 1})` }, h('div.jz-chuang', v.kai), v.gun);
    return v;
  }

  // 头一回展开才写里头的字
  function write(v) {
    const { s } = v, { big, when, tail } = named(s.name), { hero, realms } = v.vol = game.volume(s.id) || { realms: [] };
    const [rank, who] = split(s.role, '·'), tie = who ? rank : hero?.title;
    v.tu = h('div.jz-tu' + (realms.length ? '' : '.wu'), h('p', realms.length ? '舆图正在设色' : '此卷没有舆图'));
    v.ba = s.background.trim() ? h('section.jz-ba', s.background.split(/\n+/).filter((t) => t.trim()).map((t) => h('p', prose(t.trim())))) : null;
    v.wen = h('div.jz-wen', v.tu,
      h('section.jz-yin', h('h2', { '--n': [...big].length, '--m': [...when].length }, h('span', hant(big)), when ? h('small', hant(when)) : null),
        h('div', tail.length ? h('p', tail.map((t) => h('span', hant(t)))) : null, hero ? h('div.q-xiang', xiang({ name: hero.name, portrait: hero.portrait, tie: tie ? [tie] : [] }), h('b', hero.name)) : null)),
      h('i.jz-kong'), v.ba);
    // 摆不下的长卷：没露的还卷在卷身那头，点卷身（或滚轮）接着展，到头了再点回卷首
    const mian = h('div.jz-mian', { onwheel: (e) => { if (!e.deltaX) mian.scrollLeft -= e.deltaY; }, onscroll: () => v.look() }, v.wen);
    v.over = () => mian.scrollWidth - mian.clientWidth;
    v.dao = () => -mian.scrollLeft > v.over() - 4;
    v.look = () => { const more = v.over() > 4; v.el.classList.toggle('chang', more); v.el.classList.toggle('dao', more && v.dao()); };
    v.turn = () => mian.scrollTo({ left: v.dao() ? 0 : -v.over(), behavior: 'smooth' });
    v.kai.append(mian);
  }

  // 展开第 i 卷，原先那一卷合上；左邻右舍跟着让（怎么走在 xuanjuan.css）
  function unroll(i) {
    const v = vols[i];
    if (!v || i === k || starting) return;
    k = i;
    if (!v.wen) write(v);
    an.style.setProperty('--k', i);
    vols.forEach((x, j) => { x.el.classList.toggle('kai', j === i); x.el.classList.toggle('hou', j > i); x.gun.setAttribute('aria-expanded', String(j === i)); });
    lacking();
    ru.focus({ preventScroll: true });
    setTimeout(() => paint(v), 60);          // 卷先动起来：铺图要独占主线程一阵，动着的不受它的累
  }

  // 铺图：一次一卷，轮到时这卷已经合上了就不画；字占了多宽先量好，画在字底下化进绢里
  let queue = Promise.resolve();
  function paint(v) {
    queue = queue.then(async () => {
      if (!opened || starting || vols[k] !== v || !v.vol.realms.length) return;
      const box = v.wen.getBoundingClientRect(), ba = v.ba ? v.ba.getBoundingClientRect().right - box.left : -rem(11), left = Math.max(0, ba - rem(20)), w = box.width - left, tall = box.height;
      v.wen.style.setProperty('--ba', `${ba}px`);
      v.look();
      if (!(w > 0) || v.size === `${w}×${tall}`) return;
      v.size = `${w}×${tall}`;
      const pic = await juantu(map, v.vol, { w, h: tall, dpr: Math.min(quality().maxPixelRatio, window.devicePixelRatio || 1), clear: [Math.max(0, ba - left + rem(7)) / w, 1 - rem(19) / w] });
      const guo = drawn('svg', { viewBox: `0 0 ${w} ${tall}` });
      guo.append(...v.vol.realms.map((r) => tiao(drawn('path', { d: pic.edge(r) }), { title: r.name, text: about(r) })));
      v.tu.replaceChildren(pic.canvas, guo);
      v.tu.classList.remove('wu');
      v.tu.classList.add('hua');
    }).catch((err) => { console.warn('[newui] 卷里的舆图没画成', err); v.size = ''; v.tu.classList.add('wu'); v.tu.replaceChildren(h('p', '舆图没能画出来')); });   // 下回展开再试
  }
  const about = (r) => [r.leader && !/^[（(]/.test(r.leader) ? `其主${r.leader}` : '', r.rank ? `国势天下第${cnNum(r.rank)}` : ''].filter(Boolean).join('，');

  // ---------- 卷下 ----------
  // 眼下的推演之器接不接得住这一卷，先在这里说，不等开了局才报
  function lacking() {
    const s = vols[k]?.s, fit = s && !preview && game.fitFor(s.id), bare = !preview && !game.config.aiConfig('primary').configured;
    const [head, body, go] = bare ? ['推演之器还没配', '照常理政、走日、月结都行，只是推演不了。', '去典章配']
      : fit ? ['眼下的模型怕接不住这一卷', [h('i', fit.model), ` 一次只${fit.lacks.map((x) => `${x.what === 'reads' ? '读得进' : '写得出'} ${x.has}K`).join('、')} 词元，此卷要 ${fit.lacks.map((x) => `${x.wants}K`).join('、')}。`,
        fit.models.length ? h('span', '合用的有', fit.models.slice(0, 4).map((m, i) => [i ? '、' : ' ', h('i', m)]), '。') : null], '去典章换'] : [];
    que.replaceChildren(...(head ? [h('b', head), h('p', body, h('button', { type: 'button', onclick: () => openSettings({ tab: 'ai' }).closed.then(lacking) }, go))] : []));
  }

  function enter() {
    const v = vols[k];
    if (!v || starting) return;
    if (preview && !game.refereeTrial.offered(v.s.id)) { open(v.s.id); return; }
    starting = true;
    onStart(v.s.id, mode, preview);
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
    loadFonts({ 'TM-Syuku': '開卷入' + list.map((s) => hant(s.name + slip(s).join(''))).join('') }).catch(() => { /* 字没到齐：先用垫底的字写着 */ });
    return Math.max(0, list.findIndex((s) => s.id === sid));
  }

  function onKey(e) {
    if (openScrolls()) return;
    const step = { ArrowLeft: 1, ArrowRight: -1 }[e.key];
    if (step) unroll(k + step);
    else if (e.key === 'Escape') leave();
    else if (e.key === 'Enter' && !el.contains(document.activeElement)) enter();
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  onViewport(() => { clearTimeout(resized); if (opened) resized = setTimeout(() => vols[k] && paint(vols[k]), 260); });

  function close() {
    if (!opened) return;
    opened = false;
    clearTimeout(rest);
    stage.thaw();
    window.removeEventListener('keydown', onKey, true);
    el.classList.remove('on');
    const gone = vols;
    vols = [];
    setTimeout(() => gone.forEach((v) => v.el.remove()), 900);       // 淡出了再撤，连画带字一起放掉
  }
  const leave = () => { if (!starting) { close(); onBack(); } };

  function open(sid) {
    const first = lay(sid);
    starting = false;
    if (!opened) {
      opened = true;
      window.addEventListener('keydown', onKey, true);
      el.classList.add('on');
      rest = setTimeout(() => stage.freeze(), 900);
    }
    setTimeout(() => { if (k < 0) unroll(first); }, 420);   // 手快的已经点了别的卷，就依他
  }

  return {
    get opened() { return opened; },
    open,
    close,
    resume() { starting = false; }           // 没开成：卷还展在案上，接着挑
  };
}
