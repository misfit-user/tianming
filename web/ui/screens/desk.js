import { openRehearsalTurn } from './referee-rehearsal.js';
// 书案：俯看案面。顶栏一条账簿、四品读数、时间件与推演；左列案前诸人、舆图签、邸报刻本；右列瓦当书目；
// 案底五渠道漆牌（令、批、书、见、行）与本档的印；案上器物各系牙牌。点案上绢图俯身入图（立体青绿舆图）。
// 案上陈设、名目、读数、舆图视野一律从身份档取（ui/model/identity.js）：同一副骨架，看书案就知道你是谁。
// 数据一律经 game（适配层）取；动作未接上的牌子先展一卷「在建」说明。
// 主画面两种（典章「主画面」，?home=map|desk 开发时临时改）：御案为家（入图要俯身）；舆图为家（同志 10-10 定：舆图铺满为家，
// 御案作升华——落座后入图，批阅、撰写、传书、召对这些案上之事一片云过升起书房，事毕回图）。舆图为家的格局照 CK3：
// 左下立像与一圈圆钮（五渠道、回案），左上待办与邸报，右上读数，右缘书目，右下时钟与舆图看法。
import { h, replaceChildren } from '../core/dom.js';
import { homeMode } from '../core/settings.js';
import { bus } from '../core/bus.js';
import { num, numText, yearNum, grade, reignYear } from '../core/numerals.js';
import { pinned, pinnedFirst, togglePin } from '../core/pins.js';
import { juan, openScrolls, closeSideScrolls, openBooks, qianzi, wadang, pai, sealButton, zhou, keben, btn, clock, lipai, qiPanel, tag, tiao, kaiguan, kewei } from '../kit/index.js';
import { LOOK_QINGLV_AGED } from '../scene/map/looks.js';
import { realmTitle } from '../scene/map/labels.js';
import { createDive } from '../scene/transitions.js';
import { profileOf } from '../model/identity.js';
import { placeIndex } from '../model/place.js';
import { openSettings } from './settings.js';
import { renderReadout, readoutStyle, markChanges, quietChanges, rememberReadout } from './readout.js';
import { createDocket } from './docket.js';
import { createEdict } from './edict.js';
import { createLetters } from './letters.js';
import { createAudience } from './audience.js';
import { openSatchel } from './satchel.js';
import { createOffices } from './offices.js';
import { createFiscal } from './fiscal.js';
import { createArmy } from './army.js';
import { createGuoshi } from './guoshi.js';
import { createRealm } from './realm.js';
import { createArchive } from './archive.js';
import { createWenyuan } from './wenyuan.js';
import { createKeju } from './keju.js';
import { createGaizhi } from './gaizhi.js';
import { createTurnVeil } from './turnveil.js';
import { createBattle } from './battle.js';
import { createKeyi } from './keyi.js';
import { createWentian } from './wentian.js';
import { createGongwei } from './gongwei.js';
import { createHelp } from './help.js';
import { createBio } from './bio.js';
import { createMizhao } from './mizhao.js';
import { createPrison } from './prison.js';
import { createEndgame } from './endgame.js';
import { createFangzhi } from './fangzhi.js';
import { createCourt } from './court.js';
import { createIssues } from './issues.js';
import { createRenwu } from './renwu.js';
import { createXunren } from './xunren.js';
import { openAllVars } from './allvars.js';
import { openGazette } from './gazette.js';
import { openAnnals } from './annals.js';
import { settlementOf, villageFactor } from '../model/settlement.js';
import { fold } from '../core/hanzi.js';
import { openSaves } from './saves.js';
import { createMapMarks, markOf } from './mapmarks.js';

const LAYERS = ['民情', '阶层', '财赋', '军务', '官守', '役政', '势力'];
// 七种看法对应老舆图的计分（adapter mapLayer）；势力即本色，不另染
const LAYER_MODE = { 民情: 'mood', 阶层: 'classPressure', 财赋: 'tax', 军务: 'army', 官守: 'office', 役政: 'yizheng', 势力: 'owner' };

const sig4 = (v) => { const n = Number(v) || 0; if (Math.abs(n) < 1e4) return n; const p = 10 ** (Math.floor(Math.log10(Math.abs(n))) - 3); return Math.round(n / p) * p; };
// 帑廪、内帑悬停签条的附注：状态药丸、月入月支年入、据奏提醒（内核账的视图模型，适配层 select.js ledger 带出）
const fiscalNote = (a) => [a.state && `状态　${a.state.label}`,
  (a.flows || []).length && a.flows.map((f) => `${f.label}${numText(f.text)}${f.text === '待核' ? '' : f.unit || ''}`).join('　'),
  a.distorted && '（据奏口径，实情须核）'].filter(Boolean);
// 顶栏账簿：身份档的 ledger 列哪几本，这里就按键取一本账的数（{ title, rows, lines, name }）；画成哪一式（竖排账簿、横排账格、横披）归 screens/readout.js
// 开局的库存是整数，结账后带零头（一千二百五十万九千六百八十七），顶栏放不下也不必，取四位有效数字
// key 定行首配哪枚线刻小图（内核账的键 money/grain/cloth，口、丁）；raw 是未取整的原数，悬停签条里写精确数
const row = (r) => ({ k: r.label || r.k, v: sig4(r.value ?? r.v), d: r.delta ?? r.d, unit: r.unit, key: r.key, raw: r.value ?? r.v });
// 公费、私财三行的次序同内核账：钱、粮、布
const MGC = ['money', 'grain', 'cloth'];
const keyed = (rows) => rows.map((r, i) => ({ ...r, key: r.key || MGC[i] }));
const LEDGERS = {
  treasury: (s) => { const t = s.treasury(); return { title: '帑廪', rows: t.rows.map(row), lines: fiscalNote(t) }; },
  privy: (s) => { const t = s.privy(); return { title: '内帑', rows: t.rows.map(row), lines: fiscalNote(t) }; },
  // 户口在顶栏只看个大数：取四位有效数字（二千四百六十三万八千六百 → 二千四百六十四万），细数在度支册
  census: (s) => { const c = s.census(); return { title: '户口', rows: [{ k: '口', v: sig4(c.mouths), key: 'mouths', raw: c.mouths }, { k: '丁', v: sig4(c.ding), key: 'ding', raw: c.ding }] }; },
  jurisdiction: (s, p) => {
    const j = p.governs[0] && s.jurisdiction(p.governs[0].id);
    if (!j) return null;
    return { title: '辖区', rows: j.rows.map((r) => ({ ...r, key: r.k === '口' ? 'mouths' : r.k === '丁' ? 'ding' : undefined })), name: j.name };
  },
  purse: (s, p, st) => { const rows = st ? st.purse : s.person(p.id).purse; return rows.some((r) => r.v) ? { title: '公费', rows: keyed(rows) } : null; },
  wealth: (s, p, st) => ({ title: '私财', rows: keyed(st ? st.wealth : s.person(p.id).wealth) }),
  // 所掌之账（通用一套）：辖区读户口、实征、驻军（据奏口径同方志）；本镇读兵与欠饷；本衙门读在任与缺员
  charge: (s, p, st) => {
    const c = st && st.charges.find((x) => x.kind !== 'household');
    if (!c) return null;
    let rows = [];
    if (c.kind === 'region' || c.kind === 'circuit') {
      const b = (k) => (c.band || []).find((x) => x.k === k);
      rows = [['口', '户口'], ['征', '实征'], ['兵', '驻军']].map(([k, key]) => b(key) && { k, v: sig4(b(key).v), key: k === '口' ? 'mouths' : undefined }).filter(Boolean);
    } else if (c.kind === 'army') rows = [{ k: '兵', v: c.soldiers }, { k: '欠饷', text: c.arrears ? `${num(c.arrears)}月` : '无' }];
    else if (c.kind === 'office' && c.staff != null) rows = [{ k: '在任', v: c.staff }, { k: '缺员', v: c.vacant }];   // 编制外的衙门不知员额
    if (!rows.length) return null;
    // 账名竖写只容三字：辖区去「布政使司」，本镇写「所统」，衙门名过三字写「本署」
    const short = c.kind === 'army' ? '所统' : c.kind === 'office' ? (c.name.length <= 3 ? c.name : '本署') : c.name.replace(/布政使司$|承宣布政使司$/, '').slice(0, 3);
    return { title: short, rows, name: `所掌：${c.name}` };
  }
};
// 帑廪、内帑、户口点开即翻到度支册的那一叶
const FISCAL_TAB = { treasury: 'guoku', privy: 'neitang', census: 'census' };

export function createDesk({ root, stage, study, map, game, labels, clouds }) {
  let per = game.perspective();
  let prof = profileOf(per);
  const homeMap = () => homeMode() === 'map';

  // ---------- 顶栏 ----------
  const dyn = h('div.q-yin.dyn', '');
  const time = clock({
    onSettle: () => confirmAdvance(),
    onSpeed: (sp) => { if (!readOnly()) game.clock.setSpeed(sp); }
  });
  const li = lipai();             // 历牌：舆图为家时立在右下角（日期的字都写在它上面）；书案为家不显，日期在顶栏的时钟里
  // 时历小笺：指到日期上展开——主历、公元、岁次、时令、日辰、月令、物候、天象、月结周期（书案为家指顶栏的日期，舆图为家指右下的历牌）
  const dateNote = () => {
    const d = game.select.date();
    const cs = game.clock.state();
    const rows = [['主历', d.text], ['公元', d.year != null ? `${d.year < 0 ? '前' : ''}${yearNum(d.year)}年` : ''], ['岁次', d.ganzhi && d.ganzhi + '年'],
      ['时令', d.season], ['日辰', d.dayGanzhi && d.dayGanzhi + '日'], ['月令', d.term], ['物候', d.phenology], ['天象', d.omen || '风调雨顺'],
      cs.enabled
        ? ['月结', `满${num(cs.monthlyDays)}日一结（距下月结${num(cs.daysUntilMonthly)}日）`]
        : ['回合', `第${num(d.turn)}回合`],
      cs.enabled ? ['推演间隔', cs.daysSinceInference ? `距上次推演已历${num(cs.daysSinceInference)}日` : '今日尚未推演或刚推演毕'] : null].filter(Boolean);
    return { title: '时历', text: rows.filter(([, v]) => v).map(([k, v]) => `${k}　${v}`).join('\n') };
  };
  tiao(time.querySelector('.date'), dateNote);
  tiao(li, dateNote);
  const inferNote = () => {
    if (!per.previewing && game.dailyMeeting?.pending()) {
      return { title: '现场待答', text: '按已到场的原约见亲自作答，无需连接 AI。' };
    }
    const cs = game.clock.state();
    if (!cs.enabled) return { title: '推演', text: '交出本期所拟，推演天下之变。' };
    const sc = cs.inferenceScale || {};
    const lines = [
      `距上次推演　${cs.daysSinceInference ? `已历${num(cs.daysSinceInference)}日` : '尚未走过新日数'}`,
      `预计规模　${sc.label || '轻推'}（约${num(sc.estCalls || 4)}次调用）`,
      cs.timelineReview ? `回案待判　${num(cs.timelineReview)}件` : '',
      cs.timelinePendingPublic ? `已排后续　${num(cs.timelinePendingPublic)}件` : ''
    ].filter(Boolean);
    return { title: '推演结算', text: lines.join('\n') };
  };
  tiao(time.querySelector('.tuiyan'), inferNote);
  // 暂停卷的门（触屏没有 Esc，暂停卷——诸般数目、帮助、退位、回启幕——要有个可点的门）：钮面是三横小图标，不写「暂」字，免得与调速的「停」看混
  // （「停」只管时间走不走；这一枚开暂停卷）
  const pauseBtn = btn('', { title: '暂停卷', onclick: () => pause() });
  pauseBtn.classList.add('ico-menu');
  // 顶栏读数：舆图为家时右上角挂一件（竖排账簿、横排账格或横披，典章「画面声音 · 读数」里选），书案为家时嵌在通栏里（screens/readout.js）
  const tools = h('div.tools',
    btn('存', { title: '案卷目录', onclick: () => { if (!readOnly()) openSaves({ game, inGame: true }); } }),
    btn('典', { title: '典章', onclick: () => openSettings() }),
    btn('问', { title: '问天', onclick: () => { if (!readOnly()) wentianPage.show({ back: dive.mode === 'map' ? '回图' : '回案' }); } }),
    pauseBtn);
  const topbar = h('header.topbar', dyn, time, tools);
  let barModel = null;            // 最近一回取的读数：换样式、换主画面照它重画（收起钮、矮窗自收在 screens/readout.js）

  // ---------- 左列 ----------
  const faces = h('div.faces');
  const facesPanel = qiPanel({ title: '案前诸人', note: '…' }, faces);
  const chips = qianzi(LAYERS, { value: '势力', onchange: (v) => setLayer(v) });
  const legendDesk = h('div.legend');
  const maptools = qiPanel({ title: '舆图', note: '七种看法' }, chips, legendDesk);
  // 邸报：元首全见；余者是外间所知（禁中之事只录其目，见 gazette.js）。舆图上在屏幕正中展开（与诸册、寻人同时只开一样）
  let gazetteScroll = null, bagScroll = null;
  const gazette = () => {
    const j = openGazette({ game, outer: per.tier !== 'sovereign', self: per.name });
    gazetteScroll = j;
    j.closed.then(() => { if (gazetteScroll === j) gazetteScroll = null; });
    return j;
  };
  const dibao = h('div.dibao', { onclick: () => onBook('gazette'), title: '展邸报全卷', style: { cursor: 'pointer' } });
  let dibaoShut = (() => { try { return localStorage.getItem('tm_ui_dibao') === '0'; } catch (_e) { return false; } })();
  const left = h('div.left', facesPanel, maptools, dibao);

  // ---------- 右列书目、案底五渠道与印、器物牙牌：按身份档摆（furnish） ----------
  const rail = h('nav.rail');
  const dock = h('section.dock');
  const tags = h('div.tags');
  let plaques = {};
  let tagEls = [];
  const ribbon = h('div.viewas.q-zhi.hide');
  const hint = h('div.hint', '点案上舆图 · 俯身入图');
  const el = h('section.scr.scr-desk', tags, topbar, left, rail, dock, hint, ribbon);

  // ---------- 舆图为家：立像与圆钮、待办、右下一角（时钟、工具） ----------
  const selfFace = h('div.hm-face');
  const selfSeal = h('div.q-yin.hm-seal');
  const selfName = h('b');
  const selfTitle = h('small');
  const selfUp = h('small.hm-up');
  const selfEnergy = h('div.hm-energy');
  const selfBadges = h('div.hm-badges');
  const ring = h('nav.hm-ring');
  const selfBox = h('section.hm-me',
    h('button.hm-xiang', { type: 'button', title: '本人', onclick: () => (renwu.isShowing({ id: per.id, name: per.name }) ? renwu.hide() : renwu.show(per.name, { id: per.id })), dataset: { person: '' } }, selfFace, selfSeal),
    h('div.hm-side', h('div.hm-plate', h('div.hm-namerow', selfName, selfBadges), selfTitle, selfUp, selfEnergy), ring));
  const alerts = h('nav.hm-alerts');
  const corner = h('div.hm-corner', { role: 'group', 'aria-label': '时钟与工具' });
  // 提纲（照 CK3 的 Outliner）：钉选之人、所掌（通用一套）、诸军；可收起，收放记在本机
  const outline = h('aside.hm-outline');
  let outlineOpen = (() => { try { return localStorage.getItem('tm_ui_outline') !== '0'; } catch (_e) { return true; } })();
  el.append(selfBox, alerts, corner, li, outline);
  // 待办菱章贴着读数匾左端，提纲、书目、邸报让开匾下：匾宽高随账目多少、窗宽变，量给 CSS（--hm-bar-w、--hm-bar-h，world.css 与 atlas.css 用）
  // 优先取 ResizeObserver 自带的 borderBoxSize 且按像素去重：不强迫同步重排，宽高未变不重写根样式变量
  let lastBarW = -1, lastBarH = -1;
  new ResizeObserver((entries) => {
    const box = entries && entries[0] && entries[0].borderBoxSize && entries[0].borderBoxSize[0];
    const w = Math.round(box ? box.inlineSize : topbar.offsetWidth);
    const h = Math.round(box ? box.blockSize : topbar.offsetHeight);
    if (w === lastBarW && h === lastBarH) return;
    const rootStyle = document.documentElement.style;
    if (w !== lastBarW) { lastBarW = w; rootStyle.setProperty('--hm-bar-w', `${w}px`); }
    if (h !== lastBarH) { lastBarH = h; rootStyle.setProperty('--hm-bar-h', `${h}px`); }
  }).observe(topbar);
  let ringBtns = {}, deskBtn = null, diveReady = false;
  // 两种主画面各自的摆法：舆图为家时时钟、工具挪到右下，顶栏只挂读数那一件
  function arrange() {
    const on = homeMap();
    el.classList.toggle('home-map', on);
    mapEl.classList.toggle('home-map', on);
    if (on) replaceChildren(corner, tools, time);
    else replaceChildren(corner);
    paintBar();
    paintDeskBtn();
  }
  // 顶栏读数：舆图为家照所选样式画一件，书案为家嵌进通栏（印、时钟之后，工具之前）。html 的 data-ro 记着样式，提纲、书目、待办、邸报、合册照它让位
  function paintBar() {
    const on = homeMap();
    const style = readoutStyle();
    document.documentElement.dataset.ro = on ? style : '';
    if (!barModel) { replaceChildren(topbar, ...(on ? [] : [dyn, time, tools])); return; }
    const hooks = { book: hookBook, gauge: hookGauge };
    if (on) replaceChildren(topbar, renderReadout(style, barModel, hooks, { live: true }));
    else replaceChildren(topbar, dyn, time, renderReadout('strip', barModel, hooks), tools);
  }
  // 账：帑廪、内帑、户口点开翻度支册那一叶；通用一套的所掌、公费、私财另有签条与去处（ledgerTip）
  function hookBook(k, bookEl) {
    if (FISCAL_TAB[k] && !per.previewing) { bookEl.classList.add('link'); bookEl.addEventListener('click', () => fiscalPage.show(FISCAL_TAB[k])); }
    if (standing) ledgerTip(k, bookEl);
  }
  // 章：国势四项点开即翻到国势册的那一项（元首档）
  function hookGauge(g, gaugeEl) {
    if (prof.gauges === 'realm' && g.key && !per.previewing) { gaugeEl.classList.add('link'); gaugeEl.addEventListener('click', () => guoshiPage.show(g.key)); }
  }

  // ---------- 舆图模式 ----------
  // 看法名牌（照 CK3 舆图右下的看法；形制取左下立像旁的人名牌）：头一行当前一法（大字）与一个小箭头，点这一行在上头展开七法（一排瓦当），再点收起；
  // 第二行天省府三枚小方印（常驻）与检府州一枚放大镜；第三行一句说明（这一法的本义 · 当前一档）。
  // 展着还是收着记在本机 tm_ui_mm（'1' 展着），并写到 <html data-mm="open|fold">，样式照它显隐七法
  const MODE_TIP = { 势力: '各方疆域', 民情: '民心冷暖', 阶层: '各阶层的民心', 财赋: '岁入盈欠', 军务: '兵备缓急', 官守: '吏治清浊', 役政: '徭役轻重' };
  const modeBtn = (ch, name, tip, onclick, value) => h('button.mm', { type: 'button', 'aria-label': name, onclick, dataset: value ? { value } : {} }, h('b', ch), h('small', h('em', name), tip));
  // 线刻小图标钮（检府州）：不带底，图在 <b> 的背景里（样式里取 --ic-seek）；悬停签与别的钮同一副
  const iconBtn = (kind, name, tip, onclick) => h(`button.mm.mm-ico.${kind}`, { type: 'button', 'aria-label': name, onclick }, h('b'), h('small', h('em', name), h('span', tip)));
  let mmOpen = false;
  try { mmOpen = localStorage.getItem('tm_ui_mm') === '1'; } catch (_e) { /* 读不出就收着 */ }
  let curLens = '势力', curTier = '';
  const curName = h('b');
  const curBtn = h('button.mm-cur', { type: 'button', 'aria-controls': 'tm-map-modes', onclick: () => setMmOpen(!mmOpen) }, h('i', { 'aria-hidden': 'true' }), curName);
  const noteEl = h('small.mm-note');
  // 名牌上的字随看法、层级、收放改：大字是当前一法，说明是这一法的本义与当前一档
  function paintBand() {
    curName.textContent = curLens;
    noteEl.textContent = [MODE_TIP[curLens], curTier].filter(Boolean).join(' · ');
    curBtn.setAttribute('aria-label', `看法：${curLens}。${mmOpen ? '收起七法' : '展开七法换看法'}`);
    curBtn.title = mmOpen ? '收起七法' : '点开换看法';
  }
  function setMmOpen(on, save = true) {
    mmOpen = !!on;
    document.documentElement.dataset.mm = mmOpen ? 'open' : 'fold';
    curBtn.setAttribute('aria-expanded', String(mmOpen));
    paintBand();
    if (save) { try { localStorage.setItem('tm_ui_mm', mmOpen ? '1' : '0'); } catch (_e) { /* 存不下就只这一回 */ } }
  }
  const mapChips = (() => {
    const order = ['势力', ...LAYERS.filter((k) => k !== '势力')];
    const btns = order.map((k, i) => {
      const b = modeBtn(k.charAt(0), k, MODE_TIP[k] || '', () => setLayer(k), k);
      b.style.setProperty('--i', String(order.length - 1 - i));   // 展开时自右向左依次淡入
      return b;
    });
    const el = h('nav.mm-modes', { id: 'tm-map-modes', role: 'tablist', 'aria-label': '舆图看法' }, btns);
    el.setValue = (v) => { curLens = v; btns.forEach((b) => { const on = b.dataset.value === v; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); }); paintBand(); };
    el.setValue('势力');
    return el;
  })();
  setMmOpen(mmOpen, false);
  const legendMap = h('div.mm-legend.hide');
  // 检府州：输入或下拉择名，镜头缓移其上（同点选出小签）
  let mapRegionList = [], capitalIdx = -1, seatNames = new Set();
  const regionDl = h('datalist', { id: 'tm-map-regions' });
  const regionSearch = h('input.map-search', { type: 'search', placeholder: '检府州', list: 'tm-map-regions', spellcheck: false, autocomplete: 'off',
    onkeydown: (e) => { if (e.key === 'Enter') seekRegion(regionSearch.value); }, onchange: () => seekRegion(regionSearch.value) });
  // 检府州：点「检」才浮出输入框；回车、择定或 Esc 收起
  const seekBox = h('div.mm-seek.hide', regionSearch, regionDl);
  const seekBtn = iconBtn('seek', '检府州', '输名，镜头移至其上', () => toggleSeek());
  seekBtn.setAttribute('aria-expanded', 'false');
  const toggleSeek = (on = seekBox.classList.contains('hide')) => { seekBox.classList.toggle('hide', !on); seekBtn.setAttribute('aria-expanded', String(on)); if (on) { regionSearch.value = ''; regionSearch.focus(); } };
  regionSearch.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); toggleSeek(false); } });
  // 层级印（照 CK3 镜头远近换层）：天下、省道、府州三枚，随镜头远近亮一枚；点之镜头推拉到那一档
  const TIER_SEALS = [['realm', '天', '天下', '诸国疆域，整片设色'], ['circuit', '省', '省道', '一国之内各省道，一族深浅'], ['pref', '府', '府州', '沙盘地形与府州治所']];
  const tierBtns = TIER_SEALS.map(([k, ch, name, tipText]) => modeBtn(ch, name, tipText, () => map.flyTier(k), k));
  const tierNav = h('nav.mm-tiers', { 'aria-label': '舆图层级' }, tierBtns);
  const paintTier = (t) => { tierBtns.forEach((b) => { const on = b.dataset.value === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); curTier = (TIER_SEALS.find(([k]) => k === t) || [])[2] || ''; paintBand(); };
  paintTier(map.tier);
  // 跨档时：题签、点选小签换一级（同一指针下的那一级变了）
  map.onTier((t) => { paintTier(t); card.classList.add('hide'); map.select(null); });
  // 名牌三行：当前一法与小箭头；天省府与检府州；一句说明。七法（展着时）在名牌之上，图例与检府州的纸签再在其上
  const mappanel = h('section.mm-panel', legendMap, seekBox, mapChips,
    h('div.mm-row', curBtn, h('div.mm-tierrow', tierNav, seekBtn), noteEl));
  const card = h('div.map-card.hide');
  // 悬停题签：指针停在府州上片刻即出，跟着指针走
  const tip = h('div.map-tip.hide');
  // 图上点选去处的提示条与所选之军（逐块行军，startPick）
  const pickBar = h('div.map-pickbar.hide');
  let picking = null;   // { key, name, hoverId, plan }
  const backLabel = h('b.q-gold', '');
  const back = h('button.q-qi.q-pai.back', { type: 'button', onclick: () => dive.rise() }, backLabel, h('small', '起身离图'));
  const mapEl = h('section.scr.scr-map', mappanel, back, card, tip, pickBar);

  root.append(el, mapEl);
  const turnVeil = createTurnVeil({ root, game });   // 推演幕：过回合时铺满全屏（screens/turnveil.js）
  createBattle({ game });                             // 战事三卷：会战阶段的请旨、战报、旁观（推演中弹出，压在推演幕上）

  function furnish() {
    replaceChildren(rail, prof.books.map(([ch, name, key], i) => { const b = wadang({ ch, name, onclick: () => onBook(key, name) }); if (i < 10) b.title = i < 5 && game.clock.state().enabled ? name : `${name}（数字键${(i + 1) % 10}）`; return b; }));
    plaques = {};
    for (const c of prof.channels) {
      const st = per.channels && per.channels[c.key];
      const closed = !!(st && !st.open);
      const p = pai({ title: c.title, sub: closed ? (st.reason || '已闭') : c.sub, onclick: () => onChannel(c), className: closed ? 'off' : '' });
      if (closed) { p.setAttribute('aria-disabled', 'true'); p.title = st.reason || '此渠道已闭'; }
      else if (st && st.level === 'limited' && st.reason) p.title = st.reason;
      plaques[c.key] = p;
    }
    const lingSt = per.channels && per.channels.ling;
    const sealClosed = !!(lingSt && !lingSt.open);
    const sealEl = sealButton({ chars: prof.seal.chars, title: sealClosed ? `${prof.seal.title}（${lingSt.reason || '已闭'}）` : prof.seal.title, onclick: () => onSeal() });
    if (sealClosed) { sealEl.classList.add('off'); sealEl.setAttribute('aria-disabled', 'true'); }
    replaceChildren(dock, ...Object.values(plaques), sealEl);
    // 立像旁一圈圆钮：五渠道各一字（字取渠道本义，不随身份），末一枚回案或入图
    const CH = { ling: '令', pi: '批', shu: '书', jian: '见', xing: '行' };
    ringBtns = {};
    for (const c of prof.channels) {
      const st = per.channels && per.channels[c.key];
      const closed = !!(st && !st.open);
      const btn = h('button.hm-btn' + (closed ? '.off' : ''), {
        type: 'button',
        'aria-label': c.title,
        'aria-disabled': closed ? 'true' : null,
        title: (st && st.reason) || c.sub || '',
        onclick: () => onChannel(c)
      }, h('b', CH[c.key]), h('small', c.title));
      ringBtns[c.key] = btn;
    }
    deskBtn = h('button.hm-btn.hm-desk', { type: 'button', onclick: () => toggleDesk() }, h('b'), h('small'));
    replaceChildren(ring, ...Object.values(ringBtns), deskBtn);
    paintDeskBtn();
    tagEls = Object.entries(prof.tags).map(([k, t]) => { const n = tag(t); n.dataset.k = k; n.dataset.label = t; return n; });
    replaceChildren(tags, tagEls);
    backLabel.textContent = '回' + prof.desk;
    ribbon.classList.toggle('hide', !per.previewing);
    const KIND = { sovereign: '元首', minister: '京官', provincial: '地方', gentry: '不在官' };
    const cTags = Array.isArray(per.constraints) && per.constraints.length ? ' · ' + per.constraints.map((x) => x.label).join('、') : '';
    replaceChildren(ribbon, h('b', '观'), `${per.name} · ${KIND[per.tier] || prof.name}${per.posts[0] ? ' · ' + per.posts[0].title : ''}${cTags}`, h('small', '观其案前，只读不动世界'), h('button.q-yapai', { type: 'button', onclick: () => game.stopObserving() }, '归本位'));
    study.dress(prof.room, prof.props);
  }
  furnish();

  // ---------- 入图 ----------
  const dive = createDive({
    stage, study, map, clouds,
    onMode: (m) => {
      // 辖区在立体舆图上慢慢浮出（起山时），起身前淡去（绢图上不描）
      if (m === 'map') fadeFocus(focus && focus.marked.length ? (prof.map === 'home' ? 0.6 : 1) : 0, 1.6);
      if (m === 'flying' && dive.mode === 'map') fadeFocus(0, 0.6);
      el.classList.toggle('flying', m === 'flying');
      if (m === 'flying') { mapEl.classList.remove('on'); card.classList.add('hide'); tip.classList.add('hide'); toggleSeek(false); }
      if (m === 'settled') { mapEl.classList.add('on'); el.classList.add('inmap'); }
      if (m === 'desk' || m === 'desk-settled') el.classList.remove('flying', 'inmap');
      paintDeskBtn();
    }
  });
  diveReady = true;
  // 舆图标记：诸军、行军、民变、交战（screens/mapmarks.js）。所知之律：元首见本方诸军与天下民变战事；余者只见本人所统与所掌辖区内的
  const marksLayer = h('div.map-marks.off');
  labels.after(marksLayer);
  const inCharge = (r) => !!focus && focus.marked.some((i) => mapRegionList[i] && mapRegionList[i].name === r.name);
  const marks = createMapMarks({
    layer: marksLayer, map, game, placeOf: (text) => { const [i] = byPlace(text); return i == null ? null : mapRegionList[i] || null; },
    regionOf: (ids, area) => { const i = pickIdx(ids, area); return i >= 0 ? mapRegionList[i] || null : null; },
    sightOfFoes: () => sightOfFoes(),
    onFoe: (key) => { if (key) realmPage.showDock(key); },
    isLive: () => dive.mode === 'map' && !dive.busy,
    // 所知之律：元首、本人所统知其确数；所掌辖区内，有官者读册籍知确数，无官之人在本籍只见其大概；此外不画
    knows: ({ army, region }) => (per.tier === 'sovereign' || (army && army.commander === per.name) ? 'exact'
      : inCharge(region) ? (prof.official || !army ? 'exact' : 'rough') : false),
    onArmy: (key) => (key ? armyPage.show(key) : armyPage.show()),
    onRebels: (id) => armyPage.showBand(id)
  });
  // 人物所在落图：人物窗开着时，此人所在的府州上落一枚团扇小像（照 CK3 看人时图上标其所在）；收了人物窗就撤。随镜头每帧摆位，只在图上显
  const wherePin = h('button.rw-where.off', { type: 'button', onclick: () => whereAt && flyMapTo(whereAt, Math.min(map.pose().dist, 520)) }, h('span.rw-where-face'), h('b'));
  marksLayer.append(wherePin);
  let whereAt = null;
  function placeWhere(name) {
    const c = name ? game.select.characters().find((p) => p.name === name) : null;
    const [i] = c && c.location ? byPlace(c.location) : [];
    const r = i == null ? null : mapRegionList[i];
    whereAt = r && r.center ? r.center : null;
    wherePin.classList.toggle('off', !whereAt);
    if (!whereAt) return;
    const initial = () => h('i', [...c.name][0]);
    replaceChildren(wherePin.firstChild, c.portrait ? h('img', { src: c.portrait, alt: '', decoding: 'async', onerror: (e) => e.target.replaceWith(initial()) }) : initial());
    wherePin.lastChild.textContent = c.name;
    wherePin.dataset.person = c.name;
    wherePin.classList.remove('land');
    void wherePin.offsetWidth;                                    // 重起落下那一下
    wherePin.classList.add('land');
  }
  bus.on('renwu:shown', ({ name }) => placeWhere(name));
  bus.on('renwu:hidden', () => placeWhere(null));
  map.onFrame(() => {
    if (!whereAt) return;
    const [sx, sy] = map.worldToScreen(whereAt[0], whereAt[1]);
    wherePin.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
  });
  // 回案钮：在图上是「回某案」，在案前是「入图」（镜头建好之前 furnish 先摆一次，那时不画）
  function paintDeskBtn() {
    if (!deskBtn || !diveReady) return;
    const inMap = dive.mode === 'map';
    deskBtn.querySelector('b').textContent = inMap ? '案' : '图';
    deskBtn.querySelector('small').textContent = inMap ? '回' + prof.desk : '入图';
  }
  // 舆图为家：主动回案的那一趟（deskVisit）不自动回图，再点「入图」才回
  let deskVisit = false;
  function toggleDesk() {
    if (dive.busy) return;
    if (dive.mode === 'map') { deskVisit = true; dive.rise(); } else { deskVisit = false; enterMap(); }
  }
  // 案上之事（批阅、撰写、传书、召对、朝议……）：在图上就快切升起书房；事毕书案重亮、别无他景接手时回图
  // 案上之事的页面看到的身份档：舆图为家、从图上来的，「回某」写回舆图
  function sceneProfile() { return homeMap() && !deskVisit ? { ...prof, desk: '舆图' } : prof; }
  // 正在回图的半途（busy）又点了案上之事：等这一程走完再升起书房，免得页面开在看不见的书房里
  async function toStudyIfHome() {
    if (!homeMap()) return;
    homeTok++;                                       // 撤掉待发的回图
    while (dive.busy) await new Promise((r) => setTimeout(r, 50));
    if (dive.mode === 'map') await dive.toStudy();
  }
  let homeTok = 0;
  function backHome() {
    if (!homeMap() || deskVisit) return;
    const tok = ++homeTok;
    setTimeout(() => { if (tok === homeTok && el.classList.contains('on') && dive.mode === 'desk' && !dive.busy) dive.toMap(); }, 250);
  }
  // 点案上：绢图俯身入图；器物即功能（奏折批阅、笔砚拟令、信匣书信、史册实录、印）
  const atDesk = () => el.classList.contains('on') && dive.mode === 'desk' && !dive.busy;
  stage.canvas.addEventListener('click', (ev) => {
    if (!atDesk()) return;
    const p = study.pickMap(ev.clientX, ev.clientY);
    if (p) return dive.dive(p);
    const prop = study.pickProp(ev.clientX, ev.clientY, Object.keys(prof.tags));
    if (prop) onProp(prop);
  });
  stage.canvas.addEventListener('pointermove', (ev) => {
    const ok = atDesk();
    const overMap = ok && !!study.pickMap(ev.clientX, ev.clientY);
    const prop = ok && !overMap ? study.pickProp(ev.clientX, ev.clientY, Object.keys(prof.tags)) : null;
    stage.canvas.style.cursor = picking ? 'crosshair' : overMap ? 'zoom-in' : prop ? 'pointer' : '';
    for (const t of tagEls) t.classList.toggle('hot', t.dataset.k === prop);
  });
  // 器物名目只在指着时浮出：鼠标移出画布（到了界面上、出了窗口）就收起
  stage.canvas.addEventListener('pointerleave', () => { for (const t of tagEls) t.classList.remove('hot'); });
  let down = null;
  stage.canvas.addEventListener('pointerdown', (ev) => { down = [ev.clientX, ev.clientY]; });
  let tipAt = [0, 0], tipRegion = null, tipTimer = 0;
  const hideTip = () => { clearTimeout(tipTimer); tip.classList.add('hide'); };
  stage.canvas.addEventListener('pointermove', (ev) => { tipAt = [ev.clientX, ev.clientY]; placeTip(); });
  stage.canvas.addEventListener('pointerdown', hideTip);
  map.onHover((r) => {
    pickHover(r);
    tipRegion = r;
    clearTimeout(tipTimer);
    if (!r) { tip.classList.add('hide'); return; }
    tipTimer = setTimeout(paintTip, tip.classList.contains('hide') ? 260 : 0);
  });
  function realmChip(fid) { return h('i.mm-chip', { style: { background: (fid && map.realmColorOf(fid)) || 'transparent' } }); }
  // 某势力在朝野势力册里的那一条（首领、态度）；册里没有就空
  function factionInfo(fid) { try { return game.realm.factions().find((f) => f.key === fid) || null; } catch (_e) { return null; } }
  // 一级（势力、省道）的读数行：辖几道几府州、首领与态度、省道的首府
  function groupRows(g) {
    const regs = g.regions.map((i) => mapRegionList[i]).filter(Boolean);
    if (g.tier === 'realm') {
      const f = factionInfo(g.faction);
      return [f && f.leader ? ['首领', f.leader] : null, f && !f.mine && f.attitude ? ['态度', f.attitude] : null,
        ['所辖', `${g.circuits > 1 ? num(g.circuits) + '道 · ' : ''}${num(regs.length)}府州`]].filter(Boolean);
    }
    const seat = regs.find((r) => seatNames.has(r.name));
    return [seat ? ['首府', seat.name] : null, ['所辖', `${num(regs.length)}府州`]].filter(Boolean);
  }
  function layerLine(r) {
    const lv = layer && layer.byId[r.id];
    return lv ? h('span.mm-lv', h('i', { style: { background: lv.color || 'transparent' } }), `${layerLabel}　${lv.mark || '—'}${typeof lv.score === 'number' ? ' · ' + num(Math.round(lv.score)) : ''}`) : null;
  }
  function paintTip() {
    const r = tipRegion;
    if (!r || dive.mode !== 'map' || dive.busy || !card.classList.contains('hide') || document.querySelector('.q-kewei')) return;
    if (picking) {
      const p = picking.plan;
      const text = !p ? '' : p.ok ? `经${num(p.path.length - 1)}程 · ${num(p.km)}公里 · 约${num(p.days)}日（${num(p.turns)}回合）` : p.here ? '此军已驻于此' : p.reason;
      replaceChildren(tip, h('b', `往${r.name}`), h('small', text));
      tip.classList.remove('hide');
      placeTip();
      return;
    }
    const fac = r.faction && factions[r.faction];
    const g = r.group;
    if (g && g.tier !== 'pref') {
      const sub = g.tier === 'circuit' ? (fac && fac.name) || '' : (factionInfo(g.faction) || {}).type || '';
      replaceChildren(tip, h('b', g.name), h('small', realmChip(r.faction), sub), h('small', groupRows(g).map(([k, v]) => `${k} ${v}`).join('　')));
    } else replaceChildren(tip, h('b', r.name), h('small', realmChip(r.faction), [r.circuit, fac && fac.name].filter(Boolean).join(' · ') || '无主之地'), layerLine(r), folkLine(r));
    tip.classList.remove('hide');
    placeTip();
  }
  function placeTip() {
    if (tip.classList.contains('hide')) return;
    const b = tip.getBoundingClientRect();
    const x = tipAt[0] + 20 + b.width > innerWidth - 8 ? tipAt[0] - b.width - 14 : tipAt[0] + 20;
    const y = Math.max(8, Math.min(innerHeight - b.height - 8, tipAt[1] + 18));
    tip.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
  }
  stage.canvas.addEventListener('pointerup', (ev) => {
    if (dive.mode !== 'map' || dive.busy || !down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 5) return;
    const r = map.pickScreen(ev.clientX, ev.clientY);
    if (picking) { pickClick(r); return; }
    if (!r) { card.classList.add('hide'); map.select(null); return; }
    map.select(r.index, r.tier);
    // 志窗开着：点府州就换成那一处的方志，点省道换通志（照 CK3 地块页开着时点别处）；天下档仍出势力小签
    // 势力窗开着也一样：府州档换方志、省道档换通志、天下档换那一国
    const docked = fangzhiPage.opened || realmPage.docked;
    if (docked && r.tier === 'pref') { card.classList.add('hide'); fangzhiPage.show(r.id); return; }
    if (docked && r.tier === 'circuit') { card.classList.add('hide'); fangzhiPage.showCircuit(r.id); return; }
    if (docked && r.tier === 'realm' && r.group) { card.classList.add('hide'); realmPage.showDock(r.group.faction); return; }
    if (r.group && r.tier !== 'pref') showGroupCard(r, ev.clientX, ev.clientY);
    else showRegionCard(r, ev.clientX, ev.clientY);
  });
  stage.canvas.addEventListener('contextmenu', (ev) => {
    if (dive.mode !== 'map' || dive.busy) return;
    ev.preventDefault();
    if (picking) { endPick(true); return; }
    const r = map.pickScreen(ev.clientX, ev.clientY);
    if (!r) return;
    map.select(r.index, 'pref');
    card.classList.add('hide');
    regionMenu(r, ev.clientX, ev.clientY);
  });
  function regionMenu(r, x, y) {
    const R = role();
    const fac = r.faction && factions[r.faction];
    const ch = (k) => (prof.channels.find((c) => c.key === k) || {}).title || k;
    const look = { label: '观', items: [
      { label: '展方志', onclick: () => fangzhiPage.show(r.id) },
      r.circuit ? { label: '展通志', note: r.circuit, onclick: () => fangzhiPage.showCircuit(r.id) } : null,
      { label: '镜头移至此地', onclick: () => flyMapTo(r.center, Math.min(map.pose().dist, 520)) }].filter(Boolean) };
    const groups = [look];
    if (R.sovereign) {
      let info = null;
      try { info = game.fangzhi.region(r.id); } catch (_e) { info = null; }
      const acts = (info && info.acts) || [];
      const NOTE = { 安民: '拟一条安民之策入议事清册', 巡按: '拟遣员巡按此地入议事清册', 调粮: '拟调粮接济入议事清册', 拟诏: '就此地拟一条入议事清册' };
      groups.push({ label: ch('ling'),
        items: (acts.length ? acts : ['安民', '巡按', '调粮', '拟诏']).map((k) => ({ label: k, note: NOTE[k], off: R.ro || (acts.length ? '' : '非本方州县'),
          onclick: () => { try { if (game.fangzhi.act(r.id, k)) bus.emit('kernel:toast', { text: `${r.name}·${k}，已拟入议事清册` }); } catch (err) { bus.emit('kernel:toast', { text: String(err && err.message || err) }); } } })) });
    } else if (R.own(r.id)) {
      // 所掌之外与身份无涉，不列
      groups.push({ label: ch('ling'), items: (R.acts.own || []).map(([label, note]) => ({ label, note, off: R.off, onclick: () => {} })) });
      if (R.acts.tour) groups.push({ label: ch('xing'), items: [{ label: R.acts.tour[0], note: R.acts.tour[1], off: R.off, onclick: () => {} }] });
    }
    kewei({ title: r.name, sub: [r.circuit, fac && fac.name].filter(Boolean).join(' · '), x, y, groups });
  }
  // 此地几人：悬停小签、府州小签都写一笔，一眼看得出哪块地上有人
  const folkCountOf = (r) => { try { return game.fangzhi.folkCount(r.id); } catch (_e) { return 0; } };
  const folkLine = (r) => { const n = folkCountOf(r); return n ? h('small.tip-folk', `此地${num(n)}人`) : null; };
  // 府州小签：点选与检府州共用
  // 府州小签（点选、检府州共用）：题名、所属与归属、上隶或地形、看法读数；方志、通志两枚牙牌，右键另有可为
  // 势力、省道小签（天下、省道两档点选）：题名、读数；势力翻朝野势力册，省道展通志；「推近」镜头推到下一档、移到其中
  function showGroupCard(r, x, y) {
    hideTip();
    const g = r.group, fac = r.faction && factions[r.faction];
    const open = (fn) => (e) => { e.stopPropagation(); card.classList.add('hide'); fn(); };
    const regs = g.regions.map((i) => mapRegionList[i]).filter((v) => v && v.center);
    const mid = regs.length ? [regs.reduce((s, v) => s + v.center[0], 0) / regs.length, regs.reduce((s, v) => s + v.center[1], 0) / regs.length] : r.center;
    const closer = () => flyMapTo(mid, g.tier === 'realm' ? 1000 : 430);
    replaceChildren(card,
      h('header', h('b', g.name), h('small', realmChip(r.faction), g.tier === 'circuit' ? (fac && fac.name) || '' : (factionInfo(g.faction) || {}).type || '')),
      h('dl', groupRows(g).map(([k, v]) => [h('dt', k), h('dd', v)])),
      h('footer',
        g.tier === 'realm' ? h('button.q-yapai', { type: 'button', onclick: open(() => realmPage.showDock(g.faction)) }, '势力') : null,
        g.tier === 'circuit' && r.circuit ? h('button.q-yapai', { type: 'button', onclick: open(() => fangzhiPage.showCircuit(r.id)) }, '通志') : null,
        h('button.q-yapai', { type: 'button', onclick: open(closer) }, '推近'),
        h('small', g.tier === 'realm' ? '推近看省道' : '推近看府州')));
    card.onclick = null;
    card.classList.remove('hide');
    const b = card.getBoundingClientRect();
    const left = x + 24 + b.width > innerWidth - 12 ? x - b.width - 18 : x + 24;
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(90, Math.min(innerHeight - b.height - 16, y - 40)))}px)`;
  }
  function showRegionCard(r, x, y) {
    hideTip();
    const fac = r.faction && factions[r.faction];
    const open = (fn) => (e) => { e.stopPropagation(); card.classList.add('hide'); fn(); };
    replaceChildren(card,
      h('header', h('b', r.name), h('small', realmChip(r.faction), [r.circuit, fac && fac.name].filter(Boolean).join(' · ') || '无主之地')),
      h('dl', r.parent ? [h('dt', '上隶'), h('dd', r.parent)] : null, r.terrain ? [h('dt', '地形'), h('dd', r.terrain)] : null,
        folkCountOf(r) ? [h('dt', '人物'), h('dd', h('a.card-folk', { title: '翻到此地人物', onclick: open(() => fangzhiPage.showPeople(r.id)) }, `此地${num(folkCountOf(r))}人`))] : null),
      layerLine(r),
      h('footer',
        h('button.q-yapai', { type: 'button', onclick: open(() => fangzhiPage.show(r.id)) }, '方志'),
        r.circuit ? h('button.q-yapai', { type: 'button', onclick: open(() => fangzhiPage.showCircuit(r.id)) }, '通志') : null,
        h('small', '右键 · 可为')));
    card.onclick = null;
    card.classList.remove('hide');
    const b = card.getBoundingClientRect();
    const left = x + 24 + b.width > innerWidth - 12 ? x - b.width - 18 : x + 24;
    card.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(90, Math.min(innerHeight - b.height - 16, y - 40)))}px)`;
  }
  // Esc 先收人物窗、再收寻人（挂在 document 的捕获段：可为单、卷、册在 window 上先收，收了就不传到这里），都收了才轮到暂停、起身
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || openScrolls()) return;
    const top = renwu.open ? renwu : xunren.open ? xunren : null;
    if (!top) return;
    e.stopPropagation();
    e.preventDefault();
    top.hide();
  }, true);
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || dive.mode !== 'map') return;
    if (!homeMap()) return dive.rise();
    if (!openScrolls()) pause();
  });
  // 有东西盖着，时钟与书目的键不应：要人回话的卷；坐在案前时，居中摊开的册、阅读卷也算
  const covered = () => (booksDocked() ? openScrolls({ asking: true }) : openScrolls() || openBooks()) > 0;
  // 空格：时钟暂停/继续；数字键 1–5 在时钟启用时切五档速度（其余数字键仍开右侧书目）
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName))) return;
    if (!el.classList.contains('on') && dive.mode !== 'map') return;
    if (covered() || game.select.date().busy || per.previewing) return;
    if (!game.clock.state().enabled) return;
    e.preventDefault();
    game.clock.togglePause();
  });
  // 数字键一至九、〇：时钟启用时 1–5 切时速，其余键开右侧书目第几册（案前、无卷无册开着、不在输入时）
  window.addEventListener('keydown', (e) => {
    if (!/^[0-9]$/.test(e.key) && e.key !== 'Home' || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (!el.classList.contains('on') && dive.mode !== 'map') return;
    if (covered() || game.select.date().busy) return;
    if (e.key === 'Home') {
      if (dive.mode !== 'map' || dive.busy || picking || openBooks() || document.querySelector('.q-kewei')) return;
      const center = focus?.center || regionList()[byPlace(per.location)[0]]?.center || regionList()[byPlace(per.capital)[0]]?.center;
      if (center) { e.preventDefault(); flyMapTo(center, 820); }
      return;
    }
    if (/^[1-5]$/.test(e.key) && !per.previewing && game.clock.state().enabled) {
      e.preventDefault();
      game.clock.setSpeed(Number(e.key));
      return;
    }
    const book = prof.books[(Number(e.key) + 9) % 10];
    if (!book) return;
    e.preventDefault();
    onBook(book[2], book[1]);
  });
  // 检府州：先全名、再包含；镜头沿当前俯角与朝向缓移到其治所上空（约 0.9 秒），落定后点亮并出小签
  function seekRegion(q) {
    const name = String(q || '').trim();
    if (!name || dive.mode !== 'map' || dive.busy) return;
    const want = fold(name), whole = mapRegionList.findIndex((r) => fold(r.name || '') === want);
    const i = whole >= 0 ? whole : mapRegionList.findIndex((r) => fold(r.name || '').includes(want));
    if (i < 0) { bus.emit('kernel:toast', { text: `舆图上无「${name}」` }); return; }
    const r = mapRegionList[i];
    flyMapTo(r.center, Math.min(map.pose().dist, 520), () => {
      map.select(i);
      const [sx, sy] = map.worldToScreen(r.center[0], r.center[1]);
      showRegionCard({ index: i, ...r }, sx, sy);
    });
    regionSearch.blur();
    toggleSeek(false);
  }
  // 舆图露着的那一块：左边人物窗、志窗、势力窗，右边诸册、寻人之间；邸报卷在屏幕正中，左右各露一块，取宽的那块
  function openSpan() {
    let l = 0, r = innerWidth;
    for (const e of document.querySelectorAll('.rw.on, .zw.on')) l = Math.max(l, e.getBoundingClientRect().right);
    for (const e of document.querySelectorAll('.ce-ov.on .ce-book, .xr.on')) r = Math.min(r, e.getBoundingClientRect().left);
    const mid = document.querySelector('.q-juan-veil.side .q-juan')?.getBoundingClientRect();
    if (mid) { const a = [l, Math.min(r, mid.left)], b = [Math.max(l, mid.right), r]; [l, r] = a[1] - a[0] >= b[1] - b[0] ? a : b; }
    return r - l > 160 ? [l, r] : [0, innerWidth];
  }
  // 镜头落点让开两边的窗：要看的那一点落在露着那一块的正中，不落在被册页挡住的屏幕正中。
  // 拿眼下的镜头量出一个世界单位合几像素（沿屏幕横向），按新远近折算，目标往横向挪过去
  function aimAt(center, dist) {
    const [l, r] = openSpan();
    const want = innerWidth / 2 - (l + r) / 2;
    if (Math.abs(want) < 8) return center;
    const p = map.pose();
    const right = [Math.cos(p.az), -Math.sin(p.az)];
    const a = map.worldToScreen(p.target[0], p.target[2]);
    const b = map.worldToScreen(p.target[0] + right[0] * 100, p.target[2] + right[1] * 100);
    const px = (Math.hypot(b[0] - a[0], b[1] - a[1]) / 100) * (p.dist / dist);
    if (!(px > 0)) return center;
    return [center[0] + right[0] * (want / px), center[1] + right[1] * (want / px)];
  }
  // 镜头沿当前俯角与朝向缓移到某处上空（约 0.9 秒）；落点让开两边开着的窗（aimAt）
  function flyMapTo(center, dist, then) {
    const from = map.pose();
    const aim = aimAt(center, dist);
    const to = { ...from, target: [aim[0], 0, aim[1]], dist };
    const t0 = performance.now();
    const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 900);
      const e = ease(k);
      map.setPose({ target: from.target.map((v, j) => v + (to.target[j] - v) * e), dist: from.dist + (to.dist - from.dist) * e, polar: from.polar, az: from.az });
      if (k < 1) { requestAnimationFrame(step); return; }
      if (then) then();
    };
    requestAnimationFrame(step);
  }

  // 舆图看法：民情、阶层、财赋、军务、官守、役政按老舆图的计分分档淡染；势力为本色。书案上的绢图随之重画
  let layer = null, layerLabel = '势力', layerTok = 0;
  function legendOf(l) {
    return l ? [h('small', l.note), h('div.sw', l.legend.map((b) => h('span', h('i', { style: { background: b.color } }), b.mark)))] : [h('small', '按势力归属着色')];
  }
  async function setLayer(label) {
    const tok = ++layerTok;
    layerLabel = label;
    chips.setValue(label);
    mapChips.setValue(label);
    const mode = LAYER_MODE[label];
    if (mode === 'owner') layer = null;
    else {
      replaceChildren(legendDesk, h('small', '勘算中……'));
      replaceChildren(legendMap, h('b', label), h('small', '勘算中……'));
      legendMap.classList.remove('hide');
      const l = await game.select.mapLayer(mode);
      if (tok !== layerTok) return;
      layer = l;
    }
    map.setLayer(layer ? (map.regions || []).map((r) => (layer.byId[r.id] || {}).color) : []);
    map.uniforms.uLayer.value = layer ? 1 : 0;
    replaceChildren(legendDesk, legendOf(layer));
    replaceChildren(legendMap, layer ? [h('b', label), ...legendOf(layer)] : []);
    legendMap.classList.toggle('hide', !layer);
    if (dive.mode === 'desk') study.setMapSheet(await map.renderSheet({ look: LOOK_QINGLV_AGED }));
  }

  // 舆图视野按身份：元首看全境；京官京师居中；地方官辖区描金边、居中；不在官本籍描边、居中。
  // 辖区要在画案上绢图之前定下（绢图与立体舆图同一套着色，俯身入图时才接得上）
  let focus = null;
  const regionList = () => map.regions || [];
  // 地块编号 → 舆图下标（舆图府州与内核绑定同一套编号）
  let idIndex = new Map(), idIndexFor = null;
  function indexOfId(id) {
    const list = regionList();
    if (idIndexFor !== list) { idIndex = new Map(list.map((r, i) => [String(r.id), i])); idIndexFor = list; }
    const i = idIndex.get(String(id));
    return i == null ? -1 : i;
  }
  // 几块候选里挑落点：一片（「福建沿海」）的落其中的京城、省会，没有就落头一块；两可（「宁远-锦州」）的落先写的那块
  function pickIdx(ids, area = true) {
    const idx = (ids || []).map(indexOfId).filter((i) => i >= 0);
    const seat = area ? idx.find((i) => seatNames.has(regionList()[i].name)) : undefined;
    return seat != null ? seat : idx.length ? idx[0] : -1;
  }
  // 所在地认府州：先问内核（剧本自带的别名表、粗区，京师、行在换成实地——绍宋的建康是江宁府，不是明朝的南京应天府）；
  //   内核认不出的再按 model/place.js 的写法认（「保定高阳」「广东东莞」）
  function byPlace(text) {
    const k = text ? pickIdx(game.fangzhi.placeIds(text)) : -1;
    if (k >= 0) return [k];
    const i = placeIndex(text, regionList(), { capital: capitalIdx, seats: seatNames });
    return i >= 0 ? [i] : [];
  }
  // 别家之军的所知之律（同志 11-22 依议）：从知情处沿四邻数程——
  //   元首（朝廷所知）：本境与接壤一程之内的，知其确数（番号、主将、兵数）；再远到四程、且离本境最近的府州治所不出千二百里的，
  //   只知大概（数千、数万）；更远不画。只数程不量远近不行：草原上一块地大，四程就到了漠北，绍宋开局斡难河的蒙兀诸部也插了旗。
  //   余者：所掌辖区内的，有官者读塘报知确数、无官之人只见大概；辖区四邻只知大概；此外不画（京官无辖区，不见别家之军）
  const FOE_EXACT = 1, FOE_ROUGH = 4;
  const FOE_REACH = 120;      // 舆图世界坐标；三部官方舆图一单位约五公里（开封至江宁 104、顺天至应天 164），120 约合千二百里
  function sightOfFoes() {
    const list = regionList(), sovereign = per.tier === 'sovereign';
    let seeds = [];
    if (sovereign) {
      let mine = [];
      try { mine = game.army.sides().mine; } catch (_e) { mine = []; /* 认不出本方：不见别家之军 */ }
      const own = new Set(mine.map(String));
      seeds = list.map((r, i) => (own.has(String(r.faction)) ? i : -1)).filter((i) => i >= 0);
    } else seeds = focus ? focus.marked : [];
    const depth = sovereign ? FOE_ROUGH : 1;
    const hops = new Map();
    let edge = [];
    for (const i of seeds) { const id = String(list[i].id); if (!hops.has(id)) { hops.set(id, 0); edge.push(id); } }
    for (let d = 1; d <= depth && edge.length; d++) {
      const next = [];
      for (const id of edge) {
        const r = list[indexOfId(id)];
        for (const n of (r && r.neighbors) || []) if (!hops.has(n)) { hops.set(n, d); next.push(n); }
      }
      edge = next;
    }
    const homes = seeds.map((i) => list[i].center).filter(Boolean);
    const near = (r) => !!r.center && homes.some((c) => Math.hypot(c[0] - r.center[0], c[1] - r.center[1]) <= FOE_REACH);
    return (r) => {
      const d = hops.get(String(r.id));
      if (d == null) return false;
      if (sovereign) return d <= FOE_EXACT ? 'exact' : near(r) ? 'rough' : false;
      return d === 0 && prof.official ? 'exact' : 'rough';
    };
  }
  function focusOf() {
    let marked = [], centerOnly = [];
    if (prof.map === 'jurisdiction') {
      for (const g of per.governs) {
        const ids = new Set([g.mapRegionId, ...g.regionIds].filter(Boolean).map(String));
        const hit = regionList().map((r, i) => (ids.has(String(r.id)) ? i : -1)).filter((i) => i >= 0);
        marked = marked.concat(hit.length ? hit : byPlace(g.name));
      }
      if (!marked.length) marked = byPlace(per.location);
    } else if (prof.map === 'charge') {
      const st = game.standing();
      const c = st && st.charges.find((x) => x.kind !== 'household');
      const ids = new Set(c && c.mapRegionIds ? c.mapRegionIds : []);
      if (ids.size) marked = regionList().map((r, i) => (ids.has(String(r.id)) ? i : -1)).filter((i) => i >= 0);
      if (!marked.length) marked = byPlace(c && c.kind === 'army' ? c.location : per.location);
    } else if (prof.map === 'home') marked = byPlace(per.location);
    else if (prof.map === 'seat') centerOnly = byPlace(per.capital).length ? byPlace(per.capital) : byPlace(per.location);
    const pts = (marked.length ? marked : centerOnly).map((i) => regionList()[i].center).filter(Boolean);
    if (!pts.length) return { marked: [], center: null };
    return { marked, center: [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] };
  }
  async function applyFocus() {
    focus = focusOf();
    map.setFocus(focus.marked);
    study.setMapSheet(await map.renderSheet({ look: LOOK_QINGLV_AGED }));
  }
  function enterMap() {
    dive.dive(focus && focus.center);
  }
  let fadeTok = 0;
  function fadeFocus(to, seconds) {
    const u = map.uniforms.uFocus, from = u.value, t0 = performance.now(), tok = ++fadeTok;
    const step = (now) => {
      if (tok !== fadeTok) return;
      const k = Math.min(1, (now - t0) / (seconds * 1000));
      u.value = from + (to - from) * k * k * (3 - 2 * k);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // 器物名目跟着器物走，字心对着锚点（器物上方）；挡在面板后面的就藏起来。平时不显，指到那件才浮出（screens.css）
  study.onFrame(() => {
    if (!el.classList.contains('on')) return;
    const covered = [left, rail, dock, topbar, selfBox, alerts, corner, outline].map((n) => n.getBoundingClientRect());
    for (const t of tagEls) {
      const a = study.anchors[t.dataset.k];
      if (!a) continue;
      const [x, y] = study.screenOf(...a);
      const hide = x < 10 || y < 80 || x > window.innerWidth - 10 || y > window.innerHeight - 10 || covered.some((r) => x > r.left && x < r.right && y > r.top && y < r.bottom);
      t.style.opacity = hide ? 0 : 1;
      t.style.transform = `translate(${(x - t.offsetWidth / 2).toFixed(1)}px, ${(y - 30).toFixed(1)}px)`;
    }
  });
  // 名目后面跟件数（金色小字，在 em 里）：奏折几件、来函几封、时政几件待决
  const countTag = (key, n) => {
    for (const t of tagEls) if (t.dataset.k === key) replaceChildren(t.querySelector('.q-yapai'), t.dataset.label, n ? h('em', num(n)) : null);
  };

  // ---------- 读数 ----------
  let factions = {};
  function paintClockTime(d) {
    const date = d || game.select.date();
    const cs = game.clock.state();
    const eraText = date.reignYear ? reignYear(date.era, date.reignYear) : date.era || '';
    const shichenName = cs.enabled ? cs.shichenName : '';
    time.update({
      shichenName, waiting: cs.waitingForDecision, era: eraText, year: date.year, month: date.month, day: date.day,
      speed: cs.speed, speedEnabled: cs.enabled && !per.previewing,
      settling: date.busy, monthlySettling: cs.settling,
      label: !per.previewing && game.dailyMeeting?.pending() ? '现场待答' : '推演'
    });
    li.update({ shichenName, era: eraText, year: date.year, month: date.month, day: date.day, term: date.term, phenology: date.phenology });
    return date;
  }
  function refreshClockDay(ev) {
    paintClockTime();
    if (!per.previewing && homeMap()) {
      const en = game.select.energy();
      replaceChildren(selfEnergy, en ? [h('span', '精力'), h('i', h('u', { style: { width: `${Math.max(0, Math.min(100, en.value / en.max * 100))}%` } })), h('b', num(en.value))] : []);
      selfEnergy.title = en ? `精力 ${num(en.value)} / ${num(en.max)}` : '';
    }
    if (ev && ev.armiesMoved) marks.refresh();
  }
  function describeClockPause(ev) {
    const r = ev && ev.reason;
    if (!r || r.kind === 'manual' || r.kind === 'inference' || r.kind === 'leave' || r.kind === 'hide') return '';
    if (r.kind === 'monthly') {
      return r.detail === 'monthly-auto-infer-nokey'
        ? '满三十日月结已毕，未配置 AI 密钥无法自动推演，时钟已暂停'
        : '满三十日，本月钱粮军政已结；时钟已暂停，可查阅案卷或续行';
    }
    if (r.kind === 'max-interval') {
      return r.keyless
        ? '已连续走满一百八十日未推演；无密钥纯数值推演可按空格继续'
        : '已连续走满一百八十日未推演，时钟已暂停，请先按「推演」收束朝政';
    }
    if (r.kind === 'auto-infer') return '满三十日月结已毕，即将自动起笔推演';
    if (r.kind === 'battle') {
      const first = Array.isArray(r.detail) && r.detail[0];
      return first ? `${first.armyName || '我军'}行至${first.regionName || '前方'}遇敌受阻，时钟已暂停` : '行军遇敌受阻，时钟已暂停';
    }
    if (r.kind === 'interaction') {
      if (r.detail === 'new-letter') return '新到远方来函，时钟已暂停';
      if (r.detail === 'timeline-arrival') {
        const first = Array.isArray(r.items) && r.items[0];
        return (first && first.visibility === 'public')
          ? `「${first.title || '要事'}」已到，时钟已暂停`
          : '要事到达，时钟已暂停';
      }
      return game.dailyMeeting?.pending()
        ? '现场约见待答，时钟已暂停。点「现场待答」处理原件，无需密钥。'
        : '现场约见待答，时钟已暂停';
    }
    if (r.kind === 'deadline') {
      const first = Array.isArray(r.detail) && r.detail[0];
      return (first && first.visibility === 'public')
        ? `「${first.title || '事务'}」期限已至，时钟已暂停`
        : '事务期限到期，时钟已暂停';
    }
    if (r.kind === 'invalidated') {
      const first = Array.isArray(r.detail) && r.detail[0];
      return (first && first.visibility === 'public')
        ? `「${first.title || '排程'}」依据失效已回案，时钟已暂停`
        : '有排程依据失效已回案，时钟已暂停';
    }
    if (r.kind === 'error') return '时钟结算出错，已完整回滚并暂停';
    return '';
  }
  function refresh() {
    const s = game.select;
    const next = game.perspective();
    const chSig = (p) => (p && p.channels ? ['ling', 'pi', 'shu', 'jian', 'xing'].map((k) => (p.channels[k] ? p.channels[k].level + ':' + (p.channels[k].reason || '') : '')).join('|') : '');
    const cSig = (p) => (Array.isArray(p && p.constraints) ? p.constraints.map((x) => x.kind + ':' + (x.detail || '')).join('|') : '');
    const postSig = (p) => (Array.isArray(p && p.posts) && p.posts[0] ? (p.posts[0].title || '') : '');
    const changed = next.id !== per.id || next.tier !== per.tier || next.previewing !== per.previewing || chSig(next) !== chSig(per) || cSig(next) !== cSig(per) || postSig(next) !== postSig(per);
    per = next;
    if (changed) { prof = profileOf(per); furnish(); applyFocus().then(() => marks.refresh()); }
    marks.refresh();
    const d = paintClockTime(s.date());
    // 左上那方印：元首是国号（明朝廷、唐朝廷去「朝廷」，大宋、大金去「大」），余者是本人的姓
    dyn.textContent = (per.tier === 'sovereign' ? realmTitle(per.faction).replace(/^大(?=.)/, '') : per.name).charAt(0) || '天';   // 国号印：唐朝廷→唐、大宋→宋、唐·魏博镇→魏
    standing = per.tier === 'sovereign' ? null : game.standing();
    // 省道分组是懒建的：所掌是一省而分组未就绪时读数带是空的（顶栏、警讯都缺），等它建好再画一遍（只等一回）
    if (standing && !circuitWait && standing.charges.some((c) => c.kind === 'circuit' && !c.key)) {
      circuitWait = Promise.resolve().then(() => game.fangzhi.ensureCircuits()).then(() => refresh(), () => {});
    }
    // 顶栏读数：身份档列的几本账、国势或身家四项；书案为家时精力居首（本人之数，召对、批阅等动作皆耗，原先只见耗费不见余量）。
    // 这几项都是越高越好（吏治已按清浊翻过）：低品转朱、高品转亮（章、印自己按品第定）。数变了的项记下，换了视角那一回只记不比
    const books = prof.ledger.map((k) => { const b = LEDGERS[k] && LEDGERS[k](s, per, standing); return b && { k, ...b }; }).filter(Boolean);
    const gs = prof.gauges === 'realm' ? s.gauges() : chargeGauges(s);
    const en = per.previewing ? null : s.energy();
    barModel = markChanges({ books, gauges: gs, energy: en && !homeMap() ? en : null }, changed);
    rememberReadout(barModel);
    paintBar();
    // 案前诸人：元首看有立像的近臣；余者先看同地之人，不够再补有立像的
    const people = s.characters();
    const me = people.find((c) => c.id === per.id) || people.find((c) => c.isPlayer);
    const place = String(per.location || '').split('·')[0];
    const near = per.tier === 'sovereign' ? [] : people.filter((c) => c !== me && place && String(c.location || '').split('·')[0] === place);
    // 钉选之人排在近臣之前（core/pins，与老正式界面同一份）
    const pins = pinnedFirst(people.filter((c) => c !== me && c.alive !== false)).filter((c) => pinned(c));
    const shown = [...new Set([me, ...pins, ...near, ...people.filter((c) => c !== me && c.portrait && !near.includes(c))].filter(Boolean))].slice(0, 4);
    replaceChildren(faces, shown.map((c) => zhou({ name: c.name, src: c.portrait, title: [c.name, c.title].filter(Boolean).join(' · '), onclick: () => renwu.show(c.name) })));
    facesPanel.querySelector('.q-ti small').textContent = `${num(people.length)}人`;
    const news = s.news ? s.news(8) : [];
    replaceChildren(dibao, keben('邸报', news.length ? news.map((n, i) => ({ tag: n.tag, text: n.text, soft: i > 2 })) : [{ tag: '闻', text: '今日无报', soft: true }]),
      // 舆图为家时邸报可收成一条（只露报头），让出舆图；收放记在本机
      h('button.hm-fold', { type: 'button', title: dibaoShut ? '展开邸报' : '收起邸报', onclick: (e) => { e.stopPropagation(); dibaoShut = !dibaoShut; try { localStorage.setItem('tm_ui_dibao', dibaoShut ? '0' : '1'); } catch (_e) { /* 只这一回 */ } refresh(); } }, dibaoShut ? '展' : '收'));
    dibao.classList.toggle('shut', dibaoShut);
    // 案头待批：眼下内核只有元首的奏疏；别的身份的案头（申文、书札）等官本位玩法接上
    const docket = per.tier === 'sovereign' && !per.previewing ? s.memorials().length : 0;
    const chan = prof.channels.find((c) => c.key === 'pi');
    replaceChildren(plaques.pi, h('b.q-gold', chan.title), h('small', docket ? `今日${num(docket)}件` : chan.sub));
    if (docket) plaques.pi.append(h('span.q-qian', num(docket)));
    countTag('memorials', docket);
    // 书札：新到来函之数记在「书」牌与信匣牙牌上
    const fresh = per.previewing ? 0 : game.letters.unreadTotal();
    const shu = prof.channels.find((c) => c.key === 'shu');
    replaceChildren(plaques.shu, h('b.q-gold', shu.title), h('small', fresh ? `来函${num(fresh)}封` : shu.sub));
    if (fresh) plaques.shu.append(h('span.q-qian', num(fresh)));
    countTag('letterbox', fresh);
    // 时政：托盘上的花笺换成此刻待决的几件；牙牌记待决之数
    const open = per.previewing ? [] : s.issueList().filter((i) => i.group === 'open');
    const custody = per.previewing ? 0 : game.custody?.count() || 0;
    countTag('tray', open.length + custody);
    const notes = open.slice(0, 3).map(noteOf);
    const sig = JSON.stringify(notes);
    if (sig !== notesSig) { notesSig = sig; study.setNotes(notes); }
    // 科举有待定夺之事（选主考、定题、拟策问、钦定三甲……）：书目「科」挂一枝签
    const kb = prof.books.find((b) => b[2] === 'keju');
    const kw = kb && [...rail.children].find((b) => b.dataset.name === kb[1]);
    if (kw) {
      const due = per.previewing ? '' : game.keju.pending();
      const tagEl = kw.querySelector('.q-qian');
      if (due && !tagEl) kw.append(h('span.q-qian', '待'));
      if (!due && tagEl) tagEl.remove();
      kw.title = due ? `${kb[1]} · ${game.keju.STAGES_NEED[due] || '待定夺'}` : '';
    }
    if (homeMap()) paintHome({ me, en, docket, fresh, open, custody, due: kw && !per.previewing ? game.keju.pending() : '' });
    gaizhiPage.inheritance();                        // 新朝承前一卷若被换场收掉而未阅，回到书案再展
  }
  let standing = null;
  let circuitWait = null;
  function chargeGauges(s) {
    const self = standing ? standing.gauges : s.person(per.id).gauges;
    const c = standing && standing.charges.find((x) => x.kind === 'region' || x.kind === 'circuit');
    const b = (k) => c && (c.band || []).find((x) => x.k === k);
    const mood = b('民心'), office = b('吏治');
    if (!mood && !office) return self;
    // 方志读数带里吏治是浊度（越高越浊），刻度按清浊翻过来；字照方志的等第
    const bandNote = (x, what) => `${x.sub}（${num(x.v)}）\n所掌${c.name}之${what}，据方志读数带（奏报口径）`;
    return [mood && { label: '民心', value: mood.v, text: mood.sub, note: bandNote(mood, '民心') }, office && { label: '吏治', value: 100 - office.v, text: office.sub, note: bandNote(office, '吏治浊度，越高越浊') }]
      .filter(Boolean).concat(self.filter((g) => g.key === 'fame' || g.key === 'xianneng'));
  }
  // 顶栏账簿的签条（通用一套，照 CK3 资源条悬停见来由）：所掌那一栏列全读数、点开翻所掌那一册；公费、私财说明分账
  function ledgerTip(k, el) {
    if (k === 'purse') return tiao(el, { title: '公费', text: '职任所领公帑，办公之用，与私财分账' });
    if (k === 'wealth') return tiao(el, { title: '私财', text: '本人与本家的私产' });
    if (k !== 'charge') return null;
    const c = standing.charges.find((x) => x.kind !== 'household');
    if (!c) return null;
    el.removeAttribute('title');
    el.classList.add('link');
    el.addEventListener('click', () => openChargeOf(c));
    return tiao(el, () => {
      let lines = [];
      if (c.kind === 'region' || c.kind === 'circuit') {
        // 大数照顶栏取四位有效数字，细数在方志
        const sub = (b) => b.sub || (b.subPre && b.subN != null ? `${b.subPre}${num(sig4(b.subN))}${b.subTag ? `（${b.subTag}）` : ''}` : '');
        lines = (c.band || []).map((b) => `${b.k}　${b.text || num(sig4(b.v))}${sub(b) ? '　' + sub(b) : ''}`);
        lines.push('', `据方志读数带（奏报口径），点开翻${c.kind === 'circuit' ? '通志' : '方志'}`);
      } else if (c.kind === 'army') {
        lines = [`兵　${num(c.soldiers)}人`, `欠饷　${c.arrears ? `${num(c.arrears)}月` : '无'}`, '', '点开翻军务'];
      } else if (c.kind === 'office') {
        lines = [c.staff != null ? `在任　${num(c.staff)}　缺员　${num(c.vacant)}` : '编制外，不知员额', '', '点开翻官制'];
      }
      return { title: `所掌 · ${c.name}`, text: lines.join('\n') };
    });
  }
  // 舆图为家：立像（本人）、印（元首是国号，余者是姓）、职衔、精力；圆钮上记待批之数、来函之数；左上待办
  function paintHome({ me, en, docket, fresh, open, custody = 0, due }) {
    const initial = () => h('i', [...(per.name || '？')][0]);
    if (selfFace.dataset.src !== String((me && me.portrait) || '')) {
      selfFace.dataset.src = String((me && me.portrait) || '');
      replaceChildren(selfFace, me && me.portrait ? h('img', { src: me.portrait, alt: per.name, decoding: 'async', onerror: () => replaceChildren(selfFace, initial()) }) : initial());
    }
    selfSeal.textContent = dyn.textContent;
    selfName.textContent = per.name || '';
    selfBox.querySelector('.hm-xiang').dataset.person = per.name || '';
    const sub = (a, b) => { let i = 0; for (const ch of b) if (ch === a[i]) i++; return i === a.length; };   // a 的字依次见于 b
    const titles = standing ? [...new Set(standing.posts.map((x) => x.title).filter(Boolean))] : [];
    const posts = titles.filter((t) => !titles.some((o) => o !== t && o.length > t.length && sub(t, o)));
    const ranks = standing ? standing.posts.map((x) => /([正从][一二三四五六七八九]品)/.exec(x.rank || '')).filter(Boolean).map((m) => m[1]) : [];
    const lv = (r) => '一二三四五六七八九'.indexOf(r[1]) * 2 + (r[0] === '正' ? 0 : 1);
    replaceChildren(selfBadges, ranks.length ? h('span', ranks.sort((x, y) => lv(x) - lv(y))[0]) : null);
    selfTitle.textContent = posts.length ? posts.join('、') : per.title || '';
    selfTitle.title = selfTitle.textContent;
    // 上：一路往上的主官、堂上官、元首，名字可点开人物窗（右键出可为单）
    const ups = standing ? standing.superiors : [];
    replaceChildren(selfUp, ups.length ? ['上：', ...ups.flatMap((u, i) => [i ? ' › ' : null,
      h('button.hm-upname', { type: 'button', title: u.title, dataset: { person: u.name }, onclick: () => renwu.show(u.name) }, u.name)]).filter(Boolean)] : []);
    replaceChildren(selfEnergy, en ? [h('span', '精力'), h('i', h('u', { style: { width: `${Math.max(0, Math.min(100, en.value / en.max * 100))}%` } })), h('b', num(en.value))] : []);
    selfEnergy.title = en ? `精力 ${num(en.value)} / ${num(en.max)}` : '';
    const badge = (btn, n) => { const old = btn && btn.querySelector('.hm-n'); if (old) old.remove(); if (btn && n) btn.append(h('span.hm-n', num(n))); };
    badge(ringBtns.pi, docket);
    badge(ringBtns.shu, fresh);
    // 待批的菱章悬停说急奏几件、谁奏的
    const pendRows = docket ? game.select.docket().filter((m) => m.group === 'urgent' || m.group === 'pending') : [];
    const urgentRows = pendRows.filter((m) => m.urgent);
    const docketTip = pendRows.length ? `${urgentRows.length ? `${prof.docket.groups.urgent}${num(urgentRows.length)}件：${[...new Set(urgentRows.map((m) => m.from))].slice(0, 3).join('、')}\n` : ''}待批${num(pendRows.length)}件，点开即办` : '';
    // 来函的菱章悬停直接列出是谁写来的，不必点开才知道
    const freshNames = fresh ? game.letters.freshFrom() : [];
    const freshTip = freshNames.length ? `${freshNames.slice(0, 4).join('、')}${freshNames.length > 4 ? `等${num(freshNames.length)}人` : ''}来函\n点开即读` : '';
    // 每枚：[字, 题, 件数, 点了做什么, 色, 说明, 签条]；说明给了就不记件数（科举待定、所掌警讯是一件事不是几件）
    const items = [
      ['批', `${prof.docket.name}待批`, docket, () => readOnly() || openDocket(), 'zhu', '', docketTip],
      ['政', prof.issues.title, open.length + custody, () => readOnly() || issues.open(), 'qing'],
      ['函', '新到来函', fresh, () => openLetters(), 'lv', '', freshTip],
      ['科', game.keju.STAGES_NEED[due] || '科举待定夺', due ? 1 : 0, () => readOnly() || kejuPage.show(), 'jin', '点开科举册定夺']
    ].filter((x) => x[2]);
    // 所掌警讯（通用一套，照 CK3 的警示）：辖区民心、吏治落到警戒档，所统之兵告急、欠饷三月以上，各出一枚菱章，点开即翻所掌那一册
    if (standing) {
      for (const c of standing.charges) {
        if (c.kind === 'region' || c.kind === 'circuit') {
          for (const b of c.band || []) if (b.warn) items.push([b.k[0], `${c.name.replace(/布政使司$/, '')}${b.k}${b.sub ? '·' + b.sub : ''}`, 1, () => openChargeOf(c), b.k === '民心' ? 'zhu' : 'qing', '所掌之地落到警戒档，点开翻其方志']);
        } else if (c.kind === 'army') {
          if (c.hot) items.push(['急', `${c.name}告急`, 1, () => openChargeOf(c), 'zhu', '所统之兵军情告急，点开翻军务']);
          if (c.arrears >= 3) items.push(['饷', `${c.name}欠饷${num(c.arrears)}月`, 1, () => openChargeOf(c), 'jin', '欠饷日久，军心易变']);
        }
      }
    }
    replaceChildren(alerts, items.slice(0, 6).map(([ch, title, n, go, tone, note, tip]) => tiao(h(`button.hm-alert.t-${tone}`, { type: 'button', 'aria-label': title, onclick: go }, h('b', ch), note ? null : h('span', num(n))),
      () => ({ title, text: note || tip || `${num(n)}件，点开即办` }))));
    paintOutline();
  }
  // 提纲：钉选之人、所掌、左近、诸军，空段不列；人可右键出可为单。钉选之人空着时，段名那一行写一句怎么添（不另占一行）。
  // 诸军分「告急」「行军」两段（元首档；通用一套是「所统之兵」一段），段名后记合这一段的总数、各列至多五部——
  // 告急、行军由段名说，不再每行挂小签（同志 11-30：红旗、红签一列一列的，像页游）。军前一枚小瓦当，写舆图上那面旗上的字
  // （mapmarks.js 的 markOf：主将之姓，缺帅写番号首字），下行写驻地（行军的写去处）与兵数
  function paintOutline() {
    const face = (c) => h('i.hm-oface', c.portrait ? h('img', { src: c.portrait, alt: '', decoding: 'async', onerror: (e) => e.target.remove() }) : null, [...(c.name || '？')][0]);
    const people = game.select.characters().filter((c) => pinned(c)).slice(0, 8).map((c) =>
      h('button.hm-row', { type: 'button', dataset: { person: c.name }, title: [c.name, c.title, c.location].filter(Boolean).join(' · '), onclick: () => renwu.show(c.name) },
        face(c), h('b', c.name), h('small', c.title || c.location || '')));
    const KIND = { region: '地', circuit: '道', army: '兵', office: '署', household: '家' };
    const charges = standing ? standing.charges.map((c) => h('button.hm-row', { type: 'button', title: c.name, onclick: () => openChargeOf(c) },
      h('i.hm-oicon', KIND[c.kind] || '掌'), h('b', c.name.replace(/布政使司$/, '')), h('small', c.kind === 'army' ? `${num(c.soldiers)}人` : c.kind === 'office' ? (c.staff != null ? `在任${num(c.staff)}` : c.title) : ''))) : [];
    let armies = [];
    try { armies = game.army.roster().groups.flatMap((g) => g.rows); } catch (_e) { armies = []; }
    const armyTip = (a) => {
      const lines = [`主将　${a.vacant ? '缺帅' : a.commander}`, `驻　${a.location || '未详'}`, `兵　${num(a.soldiers)}人`];
      if (a.march) lines.push(`行军　趋${a.march.to || '他处'}${a.march.total ? `　${num(a.march.progress)}/${num(a.march.total)}回合` : ''}`);
      if (a.hot) lines.push('军情告急');
      return { title: a.name, text: [...lines, '', '点开翻军务'].join('\n') };
    };
    // words：一段里告急、行军混在一起（所统之兵）时，小字里写明
    const armyRow = (a, words = false) => tiao(h('button.hm-row', { type: 'button', 'aria-label': a.name, onclick: () => armyPage.show(a.key) },
      h('i.hm-oicon' + (a.vacant ? '.vacant' : ''), markOf(a)), h('b', a.name),
      h('small', [words && a.hot ? '告急' : '', a.march && a.march.to ? `趋${a.march.to}` : a.location, `${num(a.soldiers)}人`].filter(Boolean).join(' · '))), () => armyTip(a));
    // 通用一套：所统之兵（所掌里已列着这支兵就不重列）；元首：告急的、行军的各一段（又告急又在行军的归告急，小字写去处）
    const own = standing && !standing.charges.some((c) => c.kind === 'army') ? armies.filter((a) => a.commander === per.name) : [];
    const hot = standing ? [] : armies.filter((a) => a.hot);
    const moving = standing ? [] : armies.filter((a) => !a.hot && a.march);
    // 左近（通用一套，照 CK3 提纲里身边之人）：与本人同城同府的人，按品秩取前六位，题头记总数——左近可登门谒见，远方才传书
    const near = standing ? nearby() : [];
    const nearRows = near.slice(0, 6).map((c) => h('button.hm-row', { type: 'button', dataset: { person: c.name }, onclick: () => renwu.show(c.name) },
      face(c), h('b', c.name), h('small', [c.office, c.rank.label].filter(Boolean).join(' · '))));
    const sec = (title, rows, empty, total = rows.length) => (rows.length || empty ? h('section' + (rows.length ? '' : '.empty'), h('h4', h('span', title), rows.length ? h('small', num(total)) : h('small.hm-ohint', empty)), rows) : null);
    const toggle = () => { outlineOpen = !outlineOpen; try { localStorage.setItem('tm_ui_outline', outlineOpen ? '1' : '0'); } catch (_e) { /* 只这一回 */ } paintOutline(); };
    outline.classList.toggle('shut', !outlineOpen);
    // 题头：「提纲」与一个小箭头（同右下看法名牌），点之收起、再点展开
    replaceChildren(outline, h('header', h('button', { type: 'button', title: outlineOpen ? '收起提纲' : '展开提纲', 'aria-expanded': String(outlineOpen), onclick: toggle }, h('i', { 'aria-hidden': 'true' }), h('b', '提纲'))),
      outlineOpen ? [sec('钉选之人', people, '右键人像可钉选'), standing ? sec('所掌', charges, '') : null, sec('左近', nearRows, '', near.length),
        standing ? sec('所统之兵', own.slice(0, 5).map((a) => armyRow(a, true)), '', own.length)
          : [sec('告急', hot.slice(0, 5).map((a) => armyRow(a)), '', hot.length), sec('行军', moving.slice(0, 5).map((a) => armyRow(a)), '', moving.length)]] : null);
  }
  // 左近之人：内核判为同地（谒见能否登门同一条），且落在舆图同一府州——两条缺一不可：
  // 内核按地名首段认，写了省名的「南直隶·桐城」与「南直隶·太仓」也算同地；舆图府州又太粗，蓟州、京师同属顺天府
  const placeMemo = new Map();
  let placeMemoFor = null;
  function placeIdx(text) {
    if (placeMemoFor !== map.regions) { placeMemo.clear(); placeMemoFor = map.regions; }
    if (!placeMemo.has(text)) placeMemo.set(text, byPlace(text)[0] ?? -1);
    return placeMemo.get(text);
  }
  function nearby() {
    const here = per.location ? placeIdx(per.location) : -1;
    return here < 0 ? [] : game.select.nearby(per.location, { except: per.name }).filter((c) => placeIdx(c.location) === here);
  }

  // 一件时政写成一张花笺：题取首句（至多六字），正文拆成三短行（每行至多八字）
  let notesSig = '';
  function noteOf(it) {
    const clauses = (t) => String(t || '').replace(/【[^】]*】/g, '').split(/[，。；、：！？,.;:!?\s]+/).filter(Boolean);
    const title = (clauses(it.title)[0] || it.title).slice(0, 6);
    const lines = clauses(it.description).filter((c) => c.length >= 2).slice(0, 3).map((c) => c.slice(0, 8));
    return [title, lines];
  }

  // 聚落：各府州治所画几等城郭、四郊村舍多密（model/settlement.js 定档）。开局、读档、每回合推演之后各算一回；
  // settleMemo 记着上回的档（回差用：月月微动的数不让城郭来回换样），换剧本、读档时清掉
  let settleGen = 0;
  const settleMemo = new Map();
  let capitalSet = new Set();
  const areaOf = (r) => (r.rings || [r.poly]).reduce((sum, ring) => {
    let a = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
    return sum + Math.abs(a / 2);
  }, 0);
  function buildSettlementList(data, list) {
    if (!data || !list.length) return null;
    return list.map((r, i) => {
      const info = data[r.id];
      if (!info) return null;
      const s = settlementOf({ ...info, capital: capitalSet.has(i) }, settleMemo.get(r.id) || null);
      settleMemo.set(r.id, s);
      return { ...s, village: villageFactor(info.mouths, areaOf(r)) };
    });
  }
  async function applySettlements() {
    const gen = ++settleGen;
    let data = null;
    try { data = await game.select.settlements(); } catch (err) { console.warn('[newui] 聚落等第读不到，舆图照旧画府城', err); return; }
    if (gen !== settleGen || !data || !mapRegionList.length) return;
    map.setSettlements(buildSettlementList(data, mapRegionList));
  }

  // 进局、读档墨幕内的一次性预热：热人物列表缓存、通志省道表、以及本国/京师/所在地 2~3 张最常点开的方志小景，
  // 换取进入游玩后首点人物窗、寻人、方志与势力窗即时响应、不卡顿。
  async function prewarmWorld() {
    try {
      game.select.people({ dead: false });
      game.select.people({ dead: true });
    } catch (_e) { /* 预热人物缓存失败不碍进局 */ }
    if (game.fangzhi && typeof game.fangzhi.circuitsReady === 'function' && !game.fangzhi.circuitsReady()) {
      try { await game.fangzhi.ensureCircuits(); } catch (_e) { /* 通志省道预热失败按需补拉 */ }
    }
    if (!mapRegionList.length || !map.renderView) return;
    const warmTasks = [];
    const seen = new Set();
    const pushRegion = (idx) => {
      if (idx == null || idx < 0 || idx >= mapRegionList.length) return;
      const r = mapRegionList[idx];
      if (!r || !r.id || seen.has('region:' + r.id)) return;
      seen.add('region:' + r.id);
      warmTasks.push({ kind: 'region', id: r.id, name: r.name });
    };
    pushRegion(capitalIdx);
    try {
      const p = game.perspective();
      if (p && p.location) pushRegion(byPlace(p.location)[0]);
      const cap = capitalIdx >= 0 ? mapRegionList[capitalIdx] : null;
      const playerFac = (cap && cap.faction) || (p && p.faction) || '';
      if (playerFac) warmTasks.push({ kind: 'realm', id: playerFac, name: (factions[playerFac] && factions[playerFac].name) || playerFac });
    } catch (_e) { /* 读取玩家所在地/本国失败跳过对应预热 */ }
    for (const item of warmTasks) {
      try { await sceneryOf(item); } catch (_e) { /* 单张小景预热失败按需补画 */ }
    }
  }

  // 开局、读档后：一次性收齐府州、京城、要府与聚落等第，只建 1 遍城郭与林木并在墨幕内等着色器预编译与常用小景预热完成
  async function loadWorld() {
    const gen = ++settleGen;
    sceneCache.clear();
    placeMemo.clear();
    const mr = game.select.mapRegions();
    const safeMr = mr || { regions: [], factions: {} };
    factions = safeMr.factions || {};
    mapRegionList = safeMr.regions || [];
    // 京城、省会：题名先占位、城郭大一号（名对府州：全名或以之开头）
    const seats = game.select.mapSeats();
    const indexOf = (n) => mapRegionList.findIndex((r) => r.name && (r.name === n || r.name.startsWith(n) || n.startsWith(r.name)));
    const caps = seats.capitals.map((alts) => alts.map(indexOf).find((i) => i >= 0));
    capitalIdx = caps[0] ?? -1;                     // 头一个是本方（区划树里 player 在前）
    const capIdxList = caps.filter((i) => i >= 0);
    capitalSet = new Set(capIdxList);
    settleMemo.clear();
    const seatIdx = seats.seats.map(indexOf).filter((i) => i >= 0);
    seatNames = new Set([...seatIdx, ...capIdxList].map((i) => mapRegionList[i].name));
    let settlementList = null;
    if (mapRegionList.length) {
      try {
        const settleData = await game.select.settlements();
        if (gen === settleGen && settleData) settlementList = buildSettlementList(settleData, mapRegionList);
      } catch (err) { console.warn('[newui] 聚落等第读不到，舆图照旧画府城', err); }
    }
    if (typeof map.setWorld === 'function') {
      await map.setWorld({ regions: safeMr, capitals: capIdxList, important: seatIdx, settlements: settlementList });
    } else {
      map.setRegions(safeMr);
      map.setCapitals(capIdxList);
      map.setImportant(seatIdx);
      if (settlementList) map.setSettlements(settlementList);
    }
    replaceChildren(regionDl, mapRegionList.map((r) => h('option', { value: r.name }, [r.circuit, r.parent].filter(Boolean).join(' · '))));
    await applyFocus();
    marks.refresh();
    await prewarmWorld();
    bus.emit('world:ready', {});
  }
  // 回合过后：府州易主就重画疆界、设色与题名（只在真有变化时；同一套府州才比，换了剧本走 loadWorld）
  function syncOwnership() {
    let mr = null;
    try { mr = game.select.mapRegions(); } catch (_e) { mr = null; }
    if (!mr || mr.regions.length !== mapRegionList.length) return;
    const changes = {};
    mr.regions.forEach((r, i) => { const old = mapRegionList[i]; if (old && old.id === r.id && old.faction !== r.faction) changes[i] = r.faction; });
    if (!Object.keys(changes).length) return;
    Object.assign(factions, mr.factions);           // 新冒出的势力补进舆图手里那份势力表（同一个对象）
    card.classList.add('hide');
    map.select(null);
    map.setOwnership(changes);
    marks.refresh();
  }

  function openLocalMeetingTurn(offer, onDone) {
    if (!offer || !offer.meeting || typeof offer.current !== 'function' || !offer.current()) return false;
    const m = offer.meeting;
    const actions = m.choices.map((c) => ({
      label: c.label,
      onclick: ({ close }) => {
        if (!offer.current()) {
          close('stale');
          bus.emit('kernel:toast', { text: '此现场约见状态已有变化，请重新查看。' });
          onDone?.();
          return;
        }
        const res = offer.submit(c.value);
        close(res && res.ok ? 'ok' : 'blocked');
        if (res && res.message) bus.emit('kernel:toast', { text: res.message });
        onDone?.();
      }
    }));
    let offs = [];
    const modal = juan({
      title: '现场约见',
      note: `${m.other} · ${m.place}`,
      width: '36rem',
      content: h('div', { style: { lineHeight: 1.9 } },
        h('p', { style: { margin: 0, font: '400 var(--fs-5) var(--f-title)', letterSpacing: '.08em' } }, m.topic),
        m.question ? h('p', { style: { margin: '.5rem 0 0' } }, m.question) : null,
        m.heard ? h('blockquote', { style: { margin: '.75rem 0 0', padding: '.5rem .75rem', borderLeft: '2px solid var(--gold-dim, var(--ink-faint))', whiteSpace: 'pre-wrap' } }, `对方现场发言：${m.heard}`) : null,
        h('p', { style: { margin: '.65rem 0 0', color: 'var(--ink-faint)', fontSize: 'var(--fs-2)' } }, '按已到场的原约见亲自作答，提交后继续按正式时间推进，无需连接 AI。')),
      actions,
      onclose: () => { offs.forEach((off) => off()); }
    });
    const checkAlive = () => { if (!modal.closing && !offer.current()) modal.close('stale'); };
    offs = ['view:changed', 'game:entered', 'game:left', 'game:changed'].map((ev) => bus.on(ev, checkAlive));
    return true;
  }

  // ---------- 推演（过回合 / 即时时钟随时推演） ----------
  function confirmAdvance() {
    if (readOnly()) return;
    if (openRehearsalTurn(game,refresh,()=>{ if (!readOnly()) issues.open(); },
      idx=>{ if (!readOnly()) annals(idx); })) return;
    const meeting = game.dailyMeeting?.offer();
    if (meeting && openLocalMeetingTurn(meeting, refresh)) return;
    const d = game.select.date();
    const cs = game.clock.state();
    const t = prof.ling;
    const E = game.edict;
    const dr = E.draft();
    const filled = E.CATS.filter(([k]) => String(dr[k] || '').trim()).map(([, , label]) => label);
    const priv = E.privateActs().filter((a) => a.on).map((a) => a.name);
    const done = E.promulgated().length;
    const docket = per.tier === 'sovereign' ? game.select.memorials().length : 0;
    const lead = filled.length || done ? t.ready : priv.length && t.idle ? t.idle : t.empty;
    const line = (text, faint) => h('p', { style: { margin: '.375rem 0 0', ...(faint ? { color: 'var(--ink-faint)', fontSize: 'var(--fs-2)' } : {}) } }, text);
    const sc = cs.inferenceScale || {};
    const spanText = cs.enabled
      ? (cs.daysSinceInference > 0
        ? `自上次推演以来已历${num(cs.daysSinceInference)}日（预计${sc.label || '中推'} · 约${num(sc.estCalls || 4)}次调用${cs.timelineReview ? `，含${num(cs.timelineReview)}件时间线回案` : ''}）；期间钱粮征支与逐日行军均已按日/月落账，本次推演按实际经过天数裁决朝政与天下事。`
        : '自上次推演尚未走过新日数；此刻推演将按当前局面裁决所拟事务，不重复结算月度钱粮。')
      : `自${d.text || '今日'}起，${num(d.daysPerTurn)}日之间天下之变，由推演落定。推演一回约需数分钟（视 AI 应答快慢）。`;
    const noteText = cs.enabled ? `${d.text || '今日'} · 距上次推演${num(cs.daysSinceInference)}日` : `第${num(d.turn)}回合`;
    // 未接 AI：推演无从起，先在这里说明、径给典章（即时时钟与月结无需密钥照常运转）
    if (!game.config.aiConfig('primary').configured) {
      juan({
        title: '推演', note: noteText, width: '32rem',
        content: h('div', { style: { lineHeight: 2 } },
          h('p', { style: { margin: 0, font: '400 var(--fs-5) var(--f-title)', letterSpacing: '.1em' } }, '推演尚无从起笔'),
          line(cs.enabled
            ? '未接 AI 密钥亦可照常调速走日、满三十日自动月结；仅「推演」叙事与朝政裁决须在典章里填好地址、密钥与模型。本回所拟都留着。'
            : `自${d.text || '今日'}起${num(d.daysPerTurn)}日之间天下之变，由 AI 推演落定。须先在典章里填好地址、密钥与模型，体检过了再来；本回所拟都留着。`, true)),
        actions: [{ label: '去典章', onclick: ({ close }) => { close('ok'); openSettings({ tab: 'ai' }); } }]
      });
      return;
    }
    let court = false;                               // 后朝：只元首档有（内核的朝会是君前之会）
    const courtRow = t.postCourt && !game.viewAs
      ? h('div', { style: { marginTop: '.75rem' } }, kaiguan(t.postCourt, { checked: false, onchange: (on) => { court = on; } }), line(t.postCourtNote, true))
      : null;
    juan({
      title: '推演', note: noteText, width: '36rem',
      content: h('div', { style: { lineHeight: 2 } },
        h('p', { style: { margin: 0, font: '400 var(--fs-5) var(--f-title)', letterSpacing: '.1em' } }, lead),
        filled.length ? line(`已拟：${filled.join('、')}`) : null,
        done ? line(`${t.done}：${num(done)}道，整篇并入`) : null,
        priv.length ? line(`${t.private}：${priv.join('、')}`) : null,
        dr.xinglu && dr.xinglu.trim() ? line(`${t.conduct}：${dr.xinglu.trim().slice(0, 40)}${dr.xinglu.trim().length > 40 ? '……' : ''}`) : null,
        docket ? line(`尚有${num(docket)}件${prof.docket.name}未批`, true) : null,
        line(spanText, true),
        courtRow),
      actions: [{ label: t.promulgate, onclick: ({ close }) => { close('ok'); runAdvance(court); } }]
    });
  }
  async function runAdvance(court = false) {
    turnVeil.begin();
    try {
      await game.advance({ court });
    } catch (err) {
      if (!(err && err.shown)) bus.emit('kernel:toast', { text: String(err && err.message || err) });
    } finally {
      turnVeil.end();
      refresh();
    }
  }

  // ---------- 牌子 ----------
  function readOnly() {
    if (!per.previewing) return false;
    bus.emit('kernel:toast', { text: '观其案前时只读，点「归本位」回自己案前' });
    return true;
  }
  function building(title, note) {
    juan({ title, note, width: '30rem', content: h('p', { style: { margin: 0, lineHeight: 2 } }, '这一卷还没有做好，这一版先不开。') });
  }
  function onBook(key, name) {
    if (key === 'satchel') {
      if (readOnly() || dive.busy || picking || game.select.date().busy) return;
      if (bagScroll && !bagScroll.closing) return bagScroll.close('dismiss');
      clearRight(null);
      const j = openSatchel({ game });
      bagScroll = j;
      j.closed.then(() => { if (bagScroll === j) bagScroll = null; });
      return;
    }
    // 寻人、诸册、邸报同时只开一样：点开一样先收其余；再点开着的那一样即收起（照 CK3 顶上诸钮再点即关）
    const page = { people: xunren, offices: officesPage, fiscal: fiscalPage, army: armyPage, realm: realmPage, wenyuan: wenyuanPage, keju: kejuPage, gongwei: gongweiPage,
      annals: per.tier === 'sovereign' ? archivePage : null }[key];
    if (page) {
      if (page === xunren ? xunren.open : page.opened) return page.hide();
      clearRight(page);
    }
    if (key === 'gazette') {
      if (gazetteScroll) return gazetteScroll.close('dismiss');
      clearRight(null);
    }
    if (key === 'people') return xunren.show(renwu.current);
    if (key === 'charge') return openCharge();
    // 家：本人人物窗的家人页（照 CK3 角色窗口的家人页：尊长、配偶、子女、同辈），舆图露着；五代家谱在详传，族谱另在朝野册「家族」
    if (key === 'family') return renwu.show(per.name, { tab: 'kin', id: per.id });
    if (key === 'gazette') return gazette();
    // 史：元首翻史馆（实录、起居注……）；通用一套是本人年谱——人物窗的履历页（履历与近事），国史非其所能翻；传稳定 id 防同名 NPC 抢占本人
    if (key === 'annals') return per.tier === 'sovereign' ? archivePage.show() : renwu.show(per.name, { tab: 'career', id: per.id });
    if (key === 'offices') return officesPage.show();
    if (key === 'fiscal') return fiscalPage.show();
    if (key === 'army') return armyPage.show();
    if (key === 'realm') return realmPage.show();
    if (key === 'wenyuan') return wenyuanPage.show();
    if (key === 'keju') return kejuPage.show();
    if (key === 'gongwei') return gongweiPage.show();
    building(name, '');
  }
  // ---------- 人像悬停小签（照 CK3 悬停人物）：凡写了 data-person 的人像、人名，悬停出一张小签——像、名与字、职衔品级、年齿势力党派、所在、
  // 与我（元首看其忠诚，余者看交游里与我的亲疏）；寻人单里一行已写全，不再出。原生 title 拿掉，免得两张签叠着
  let tipPeople = null, tipTurn = -1;
  function personTip(name, hint = '点开人物窗') {
    const turn = game.select.date().turn;
    if (!tipPeople || tipTurn !== turn) { tipPeople = new Map(game.select.people({ dead: true }).map((p) => [p.name, p])); tipTurn = turn; }
    const p = tipPeople.get(name);
    if (!p) return { title: name, text: '名册里无此人' };
    const initial = () => h('i', [...p.name][0]);
    const face = p.portrait ? h('img', { src: p.portrait, alt: '', decoding: 'async', onerror: (e) => e.target.replaceWith(initial()) }) : initial();
    const self = p.name === per.name;
    const rel = per.tier !== 'sovereign' && !self ? (p.relations || []).find((r) => r.name === per.name) : null;
    const tome = self ? '此即本人' : per.tier === 'sovereign' ? `忠诚 ${grade(p.loyalty)}` : rel ? `视我：${rel.tone === 'foe' ? '疏' : '亲'}` : '';
    return { node: h('div.q-ptip' + (p.dead ? '.dead' : ''), h('span.q-ptip-face', face),
      h('div', h('b', p.name, p.zi ? h('small', `字${p.zi}`) : null),
        h('p', [p.office, p.rank.label].filter(Boolean).join(' · ')),
        h('p', [p.age ? `${num(p.age)}岁` : '', p.faction, p.party].filter(Boolean).join(' · ')),
        p.dead ? h('p.bad', `已故${p.deathReason ? '：' + p.deathReason : ''}`) : p.location ? h('p', `在${p.location}`) : null,
        tome ? h('p.tome', tome) : null,
        h('small', `${hint} · 右键可为`))) };
  }
  root.addEventListener('pointerover', (e) => {
    const t = e.target && e.target.closest ? e.target.closest('[data-person]') : null;
    if (!t || !t.dataset.person || t._tiao || t.closest('.xr')) return;
    t.removeAttribute('title');
    tiao(t, () => (t.dataset.person ? personTip(t.dataset.person, t.dataset.hint) : null));
  }, true);
  // ---------- 可为：右键人像（立轴、图志、列传、立像）出一张交互单，照 CK3 右键人物——按五渠道分组，做不了的灰着、写明差什么 ----------
  // 老桥（phase8-formal-bridge）在 document 的捕获段抢右键：按钮文字里带人名就钉到老右栏「臣」，还把事件掐了，
  // 带 data-person 的按钮永远等不到这张单。所以这里挂在更早的 window 捕获段，新前端里凡它会抢的目标都先截下
  const LEGACY_GRABS = 'button, .rw-card, .cd, [data-renwu-id], [data-person-id]';
  const shieldRight = (e) => root.contains(e.target) && e.target.closest && !!e.target.closest(LEGACY_GRABS);
  window.addEventListener('mousedown', (e) => { if (e.button === 2 && shieldRight(e)) e.stopPropagation(); }, true);
  window.addEventListener('contextmenu', (e) => {
    if (!root.contains(e.target)) return;
    const t = e.target.closest ? e.target.closest('[data-person]') : null;
    if (t && t.dataset.person) {
      e.preventDefault();
      e.stopPropagation();
      personMenu(t.dataset.person, e.clientX, e.clientY);
    } else if (shieldRight(e)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  // 志窗卷首小景：从活舆图斜看此地（一府、或一道诸府），本块描金；同一处一局只渲一回，回合过后重渲（易主、营造会变）
  const sceneCache = new Map();
  bus.on('game:advanced', () => sceneCache.clear());
  // 势力的键：方志「展势力」给的常是势力名（明朝廷），舆图上认的是势力 id——名字就到舆图的势力表里换成 id
  function facIdOf(key) {
    const k = String(key || '');
    if (factions[k] || mapRegionList.some((r) => String(r.faction) === k)) return k;
    const hit = Object.keys(factions).find((id) => factions[id] && factions[id].name === k);
    return hit || k;
  }
  function zhiRegions(kind, id, label) {
    if (kind === 'realm') { const fid = facIdOf(id); return mapRegionList.map((r, i) => (String(r.faction) === fid ? i : -1)).filter((i) => i >= 0); }
    if (kind === 'region') { const i = mapRegionList.findIndex((r) => String(r.id) === String(id)); return i >= 0 ? [i] : []; }
    const name = String(label || '').replace(/布政使司$/, '');
    return mapRegionList.map((r, i) => (r.circuit && (r.circuit === name || name.startsWith(r.circuit) || r.circuit.startsWith(name)) ? i : -1)).filter((i) => i >= 0);
  }
  function boxOf(list) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const i of list) {
      const r = mapRegionList[i];
      for (const ring of r.rings || [r.poly || []]) for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
    return x0 < x1 ? { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 } : null;
  }
  const sceneryKey = ({ kind, id }) => (kind === 'realm' ? `realm:${facIdOf(id)}` : `${kind}:${id}`);
  async function sceneryOf({ kind, id, name }) {
    const key = sceneryKey({ kind, id });
    if (sceneCache.has(key)) return sceneCache.get(key);
    const list = zhiRegions(kind, id, name);
    const b = boxOf(list);
    if (!b || !map.renderView) return null;
    // 构图：本块落在画面右上（左下要压志名），镜头往其西南挪；斜看如登高远眺
    const size = Math.max(b.w, b.h * 1.4);
    const dist = Math.max(80, Math.min(kind === 'realm' ? 2400 : 1100, size * (kind === 'realm' ? 1.35 : 1.8)));
    const realm = kind === 'realm';            // 一国：居中、俯得深些，看全境
    const c = await map.renderView({ width: 840, height: 380, polar: realm ? 0.72 : 1.0, target: realm ? [b.cx, b.cy + b.h * 0.08] : [b.cx - dist * 0.12, b.cy + dist * 0.1], dist,
      outline: list, names: kind !== 'region', look: LOOK_QINGLV_AGED });
    sceneCache.set(key, c);
    return c;
  }
  sceneryOf.peek = ({ kind, id }) => sceneCache.get(sceneryKey({ kind, id })) || null;
  // then：镜头落定后（飞的途中会跨层级，跨层级时舆图清掉点选，要点亮须等落定）
  function locateZhi(kind, id, then) {
    const b = boxOf(zhiRegions(kind, id, kind === 'circuit' ? (game.fangzhi.circuit(id) || {}).name : ''));
    if (!b) return false;
    // 两边开着窗时露着的只是中间一块：按那一块的宽折算，远一些才看得全
    const [l, r] = openSpan();
    const narrow = innerWidth / Math.max(320, r - l);
    const dist = Math.max(260, Math.min(2400, Math.max(b.w, b.h) * (kind === 'realm' ? 1.6 : 3.2) * narrow));
    if (dive.mode === 'map' && !dive.busy) flyMapTo([b.cx, b.cy], dist, then);
    else if (dive.mode === 'desk' && !dive.busy) dive.dive([b.cx, b.cy]);
    return true;
  }
  // 此身份能做什么（方志、职官志、军务、舆图右键据此摆动作；model/identity.js 的 acts）：
  //   sovereign 元首一档照各册原有动作；ro 借视角只读的缘由；off 余档灰着的缘由；own(府州id) 是否所掌之地（无官者是本籍）；self 本人名
  const PENDING = '此身份的玩法尚未接上，官本位接上后可行';
  function role() {
    const ro = per.previewing ? '观中只读' : '';
    return {
      sovereign: prof.tier === 'sovereign', ro, off: ro || PENDING, acts: prof.acts || {}, self: per.name,
      own: (id) => !!focus && focus.marked.some((i) => mapRegionList[i] && String(mapRegionList[i].id) === String(id))
    };
  }
  // 所知之律（方志、通志）：元首册籍俱见；有官者所掌之地俱见（巡抚连其一省各州）；余者只知大略。
  // 京官按本衙门所司，天下各地那一门册籍可见：户部户役财赋与账本、兵部军备、吏部职官（opensBook）
  const DEPT_VOLS = { 户部: ['huyi', 'caifu', 'zhang'], 兵部: ['junbei'], 吏部: ['zhiguan'] };
  function knowsBook({ region, circuit }) {
    if (per.tier === 'sovereign') return 'full';
    if (!prof.official || !standing) return 'rough';
    const circuits = standing.charges.filter((c) => c.kind === 'circuit');
    if (circuit != null) return circuits.some((c) => c.key && c.key === circuit) ? 'full' : 'rough';
    if (role().own(region)) return 'full';
    const r = mapRegionList.find((x) => String(x.id) === String(region));
    const under = r && r.circuit && circuits.some((c) => c.name.startsWith(r.circuit) || r.circuit.startsWith(c.name.replace(/布政使司$/, '')));
    return under ? 'full' : 'rough';
  }
  function opensBook(vol) {
    return per.tier !== 'sovereign' && !!standing && standing.charges.some((c) => c.kind === 'office' && (DEPT_VOLS[c.name] || []).includes(vol));
  }
  // 朝议、科议开着：殿上还在议事，看人可以，召对、传书、入图这些要换场面的事得等散了
  const inHall = () => !!(courtPage.opened || keyiPage.opened || mizhaoPage.opened);
  const onPaper = () => !!(lettersPage.opened || docket.opened);
  // 对一个人能做什么（右键可为单与人物窗左缘圆钮同一份）：见、书照身份取叫法；任官只元首一档有，余者不列；做不了的写缘由
  // 召对灰着时说清人在哪：同一地块才能面对
  function farReason(name) {
    let c = null;
    try { c = game.select.people().find((p) => p.name === name); } catch (_e) { c = null; }
    if (c && c.travelTo) return `人在路上，正往${c.travelTo}，宜传书`;
    return c && c.location ? `人在${c.location}，不在一地，宜传书` : '人不在近处，宜传书';
  }
  function personCan(name) {
    // 书札、奏疏开着：看人可以（书札还能换个收信人），召对、任官这些要换场面的事先收卷
    const ro = per.previewing ? '观中只读' : inHall() ? '殿上议事，散了再说' : onPaper() ? '先收卷' : '';
    const near = (() => { try { return game.audience.canAudience(name); } catch (_e) { return false; } })();
    const far = (() => { try { return game.letters.contacts().some((p) => p.name === name); } catch (_e) { return false; } })();
    return {
      audienceTitle: prof.audience.title, letterTitle: prof.letters.compose,
      audience: ro || (near ? '' : farReason(name)),
      letter: (lettersPage.opened && !per.previewing ? '' : ro) || (far ? '' : prof.letters.atCourt),
      office: prof.tier === 'sovereign' ? ro : null
    };
  }
  // 地名 → 舆图镜头飞去（在书房就先俯身入图）；认不出返回 false
  function locatePlace(text) {
    if (inHall()) { bus.emit('kernel:toast', { text: '殿上议事，散了再看舆图' }); return true; }
    if (onPaper()) { bus.emit('kernel:toast', { text: '先收卷，再看舆图' }); return true; }
    const [i] = byPlace(text);
    const r = i == null ? null : mapRegionList[i];
    if (!r || !r.center) return false;
    if (dive.mode === 'map' && !dive.busy) flyMapTo(r.center, Math.min(map.pose().dist, 520));
    else if (dive.mode === 'desk' && !dive.busy) dive.dive(r.center);
    else return false;
    return true;
  }
  function personMenu(name, x, y) {
    const c = game.select.characters().find((p) => p.name === name);
    const self = !!c && String(c.id) === String(per.id);
    const ch = (k) => (prof.channels.find((x) => x.key === k) || {}).title || '';
    const groups = [];
    if (c && !self) {
      const can = personCan(name);
      groups.push({ label: ch('jian'), items: [{ label: can.audienceTitle, note: '择正式问对或私下叙谈', off: can.audience, onclick: () => audiencePage.summon(name) }] });
      groups.push({ label: ch('shu'), items: [{ label: can.letterTitle, off: can.letter, onclick: () => openLetters(name) }] });
      if (can.office != null) groups.push({ label: ch('ling'), items: [{ label: '任官', note: '按其才具看各职适配，点一职走官制册的任命', off: can.office, onclick: () => bioPage.show(name, 'office') }] });
    }
    groups.push({ label: '观', items: [
      { label: '人物', note: '左边展开人物窗', onclick: () => renwu.show(name) },
      { label: '详传', note: '列传全卷', onclick: () => bioPage.show(name) },
      c && !self ? { label: '观其案前', note: '只读视角入其案前，观其所掌、渠道与眼界', onclick: () => game.observe(c.id || c.name) } : null,
      per.previewing && self ? { label: '归本位', note: '退出观模式，回到本人案前', onclick: () => game.stopObserving() } : null,
      c && c.location ? { label: '图上寻其所在', note: c.location, onclick: () => { if (!locatePlace(c.location)) bus.emit('kernel:toast', { text: `舆图上认不出「${c.location}」` }); } } : null,
      c && !self ? { label: pinned(c) ? '撤钉选' : '钉选', note: '钉选之人排在提纲、寻人之首', onclick: () => togglePin(c) } : null].filter(Boolean) });
    kewei({ title: name, sub: c ? [c.title, c.location].filter(Boolean).join(' · ') : '已故', x, y, groups });
  }
  // 「辖」：所掌那一块——辖区开方志或通志，本镇开军务，本衙门开官制
  function openCharge() {
    const c = standing && standing.charges.find((x) => x.kind !== 'household');
    if (c) openChargeOf(c);
  }
  function openChargeOf(c) {
    if (c.kind === 'household') return c.key ? realmPage.show({ tab: 'families', key: c.key }) : null;
    // 通志、方志：省道分组未就绪时 key 是空的，就拿舆图府州 id 去认（showCircuit 自会等分组就绪）
    const at = c.key || (c.mapRegionIds || [])[0];
    if (c.kind === 'circuit' && at) return fangzhiPage.showCircuit(at);
    if (c.kind === 'region' && at) return fangzhiPage.show(at);
    if (c.kind === 'army') return armyPage.show(c.key);
    return officesPage.show(c.kind === 'office' && !c.offBook ? c.name : '');
  }
  function onChannel(c) {
    if (readOnly()) return;
    const chState = per.channels && per.channels[c.key];
    if (chState && !chState.open) {
      bus.emit('kernel:toast', { text: `${c.title}：${chState.reason || '此渠道已闭'}` });
      return;
    }
    if (c.key === 'pi' && per.tier === 'sovereign') return openDocket();   // 案头待批：眼下内核只有元首的奏疏
    if (c.key === 'ling' && per.tier === 'sovereign') return openEdict();   // 撰写：眼下内核只收元首的诏令
    if (c.key === 'shu') return openLetters();                             // 书札往来各档皆有（内核以玩家本人收发）
    if (c.key === 'jian') return audiencePage.openRoster();                // 召对：问对名单，常朝、廷议由此起
    if (c.key === 'xing' && per.tier === 'sovereign') return openEdict('conduct');   // 行止：与诏书同期付推演，落笔在诏书页右栏
    building(c.title, c.sub);
  }
  function onProp(name) {
    const ch = (k) => prof.channels.find((c) => c.key === k);
    if (name === 'memorials') return onChannel(ch('pi'));
    if (name === 'writing') return onChannel(ch('ling'));
    if (name === 'letterbox') return onChannel(ch('shu'));
    if (name === 'books') return archivePage.show();
    if (name === 'seal') return onSeal();
    if (name === 'tray') return readOnly() || issues.open();
  }
  // 批阅：书案让位，镜头俯到摊开的折子上；收折回来再亮书案
  // 召对、廷议两页建在后头；这里的回调用到时才取
  const leaveDeskScene = () => { el.classList.remove('on'); game.clock.suspendForModal('scene'); toStudyIfHome(); };
  const returnDeskScene = () => { el.classList.add('on'); game.clock.resumeFromModal('scene'); refresh(); backHome(); };
  const docket = createDocket({ root, study, game, profile: () => sceneProfile(), onPerson: (name) => renwu.show(name), onClose: returnDeskScene,
    onSummon: (name, papers) => { el.classList.add('on'); audiencePage.summon(name, 'pick', papers); } });
  const issues = createIssues({ game, profile: () => prof, onConvene: (id) => !readOnly() && courtPage.convene(id), onSecret: (id) => { if (!readOnly()) mizhaoPage.pick(id); } });
  // 人物：照 CK3——点人像左边展开人物窗，书目「人」右边展开寻人；舆图在中间露着（同志 10-11：人物图志不必另做册页）
  const xunren = createXunren({ root, game, current: () => renwu.current, onPick: (name) => renwu.show(name), onBio: (name) => bioPage.show(name), seesHearts: () => per.tier === 'sovereign',
    colorOf: (name) => map.realmColorOf(facIdOf(name)) || '' });
  const renwu = createRenwu({ root, game,
    viewer: () => ({ id: per.id, name: per.name, player: !per.previewing, sovereign: per.tier === 'sovereign', lord: (prof.bio && prof.bio.lord) || '主上' }),
    can: (name) => personCan(name),
    onAudience: (name) => audiencePage.summon(name), onLetter: (name) => openLetters(name), onOffice: (name) => bioPage.show(name, 'office'),
    onBio: (name) => bioPage.show(name), onFind: (name) => xunren.show(name), locate: (text) => locatePlace(text), compare: xunren.compare,
    onObserve: (ref) => game.observe(ref), onStopObserve: () => game.stopObserving(),
    onRegion: (id) => { if (inHall()) bus.emit('kernel:toast', { text: '殿上议事，散了再看' }); else if (onPaper()) bus.emit('kernel:toast', { text: '先收卷，再看' }); else fangzhiPage.showPeople(id); },
    onFaction: (key) => { if (inHall()) bus.emit('kernel:toast', { text: '殿上议事，散了再看' }); else if (onPaper()) bus.emit('kernel:toast', { text: '先收卷，再看' }); else realmPage.showDock(key); },
    sealOf: (name) => {
      let s = null;
      try { s = game.realm.factionSeal(name); } catch (_e) { return null; }
      if (!s) return null;
      const c = map.realmColorOf(facIdOf(s.key));
      return { ...s, color: Array.isArray(c) ? `rgb(${c.map((v) => Math.round(v <= 1 ? v * 255 : v)).join(',')})` : c || '' };
    } });
  // 列传：召对、传书、官制、追赠（开撰写）、寻人
  const bioPage = createBio({ root, game, profile: () => prof, onAudience: (name) => { if (!readOnly()) audiencePage.summon(name); }, onLetter: (name) => openLetters(name),
    onOffices: () => officesPage.show(), onEdict: () => { if (!readOnly() && per.tier === 'sovereign') openEdict(); }, onAtlas: (name) => xunren.show(name),
    viewer: () => ({ id: per.id, name: per.name }) });
  const edictPage = createEdict({ root, study, game, profile: () => sceneProfile(), onClose: returnDeskScene, onPromulgate: () => confirmAdvance() });
  function openEdict(at) {
    leaveDeskScene();
    edictPage.open(at);
  }
  // 书札：书案让位，镜头俯到摊开的花笺上
  const lettersPage = createLetters({ root, study, game, profile: () => sceneProfile(), onPerson: (name) => renwu.show(name), onClose: returnDeskScene });
  function openLetters(name) {
    if (readOnly()) return;
    leaveDeskScene();
    lettersPage.open(name);
  }
  // 召对：名单一卷；择人择体后，书房换景、书案让位
  const audiencePage = createAudience({ root, study, game, profile: () => prof, onClose: () => { el.classList.add('on'); game.clock.resumeFromModal('scene'); refresh(); gaizhiPage.resume(); backHome(); }, onLetter: (name) => openLetters(name), onCourt: (mode) => courtPage.begin(mode),
    onExternal: () => { kejuPage.hide(); wenyuanPage.hide(); gongweiPage.hide(); } });
  // 朝议：镜老流程；筹备卷、实录页都跟着内核的快照走
  const courtPage = createCourt({ root, study, game, profile: () => prof, onClose: returnDeskScene, onPerson: (name) => renwu.show(name) });
  game.on('court:entered', leaveDeskScene);
  // 独召密问：选人选题一卷，入对后景同朝议
  createPrison({ game, profile: () => prof });     // 狱中问对：召对下狱之人时自起，不占书案
  // 终局：一局到头时自起满屏一幅；回启幕不再问「未封存的进度将会失去」（局已终）
  createEndgame({ root, game, onSaves: () => openSaves({ game, inGame: true }),
    onLeave: () => game.leave().catch((err) => bus.emit('kernel:toast', { text: String(err && err.message || err) })) });
  const mizhaoPage = createMizhao({ root, study, game, profile: () => prof, onOpen: leaveDeskScene, onClose: returnDeskScene, onPerson: (name) => renwu.show(name) });
  game.on('audience:open', leaveDeskScene);
  // 职官志：册页浮在书案上；点任职者名字开人物窗
  const fiscalPage = createFiscal({ root, game, onCircuit: (id) => fangzhiPage.showCircuit(id) });
  // 军籍册：付廷议即开廷议、带上议题；核饷（失真层未开时）转去度支册
  // 国势册：名目里的去处（批阅、撰写、召对、朝议）交书案去开
  const guoshiPage = createGuoshi({ root, game, onGo: (k) => {
    if (readOnly()) return;
    if (k === 'docket') return openDocket();
    if (k === 'edict') return openEdict();
    return audiencePage.openRoster();
  } });
  // 朝野册：人名开人物窗；召党魁、召代表转召对；付廷议即开廷议、带上议题
  // 方志：入图后点府州小签展开；人名翻列传、势力翻朝野谱牒
  const fangzhiPage = createFangzhi({ root, game, profile: () => prof, role, knows: knowsBook, opens: opensBook, scenery: sceneryOf, locate: locateZhi,
    onPerson: (name) => renwu.show(name), onFaction: (key) => realmPage.showDock(key),
    // 窗里的列表指到哪一州，图上亮哪一州；窗换了一处，图上的描金跟过去
    peek: (id) => { if (dive.mode === 'map') map.peek(id == null ? null : zhiRegions('region', id)[0] ?? null); },
    follow: (kind, id, label) => {
      if (dive.mode !== 'map' || dive.busy) return;
      const i = zhiRegions(kind, id, label)[0];
      if (i != null) map.select(i, kind === 'circuit' ? 'circuit' : 'pref');
    } });
  // 人物窗、志窗、势力窗同占左边一扇：开一扇收另两扇
  bus.on('zhi:shown', () => { renwu.hide(); realmPage.hideDock(); });
  bus.on('renwu:shown', () => { fangzhiPage.hide(); realmPage.hideDock(); });
  bus.on('shili:shown', () => { renwu.hide(); fangzhiPage.hide(); });
  const realmPage = createRealm({ root, game, profile: () => prof, onPerson: (name) => { if (!booksDocked()) realmPage.hide(); renwu.show(name); },
    onRegion: (id) => fangzhiPage.show(id), onCircuit: (key) => fangzhiPage.showCircuit(key),
    scenery: sceneryOf, locate: locateZhi, colorOf: (key) => map.realmColorOf(facIdOf(key)),
    // 册页靠右时选中一国：镜头拉到看得全其疆域，疆域描金（照 CK3 选中一国即在图上点亮）；在书房里不飞
    follow: (key) => {
      if (!booksDocked()) return;
      const list = zhiRegions('realm', key);
      // 跨层级的通知在落定之后那一帧才到（届时清点选），描金晚两帧
      if (list.length) locateZhi('realm', key, () => setTimeout(() => map.select(list[0], 'realm'), 120));
    },
    onAudience: (name) => { if (!readOnly()) audiencePage.summon(name); }, onCourt: (topic) => { if (!readOnly()) courtPage.begin('tinyi', { topic }); } });
  // 史馆：四库旧档；一回实录卷的「入史馆」翻到这一回的史记；卷尾人名开人物窗
  const archivePage = createArchive({ root, game, profile: () => prof, onPerson: (name) => { if (!booksDocked()) archivePage.hide(); renwu.show(name); } });
  const wenyuanPage = createWenyuan({ root, game, profile: () => prof, onPerson: (name) => bioPage.show(name) });
  // 科举册；科议画在殿上，开议时收册，散议后若是从册里起的便回册
  const kejuPage = createKeju({ root, game, profile: () => prof, onPerson: (name) => bioPage.show(name), onReform: () => { if (!readOnly()) gaizhiPage.show(); } });
  // 改制册叠在科举册之上：开时收起科举册，合时（含付科议）再展开——科议开成则由科议场景收放
  // 召史策对时改制册暂收、不展科举册（召对场景接手，问毕 audiencePage 的 onClose 里 resume 复开改制册）
  const gaizhiPage = createGaizhi({ root, game, profile: () => prof, seated: () => el.classList.contains('on'), onPerson: (name) => bioPage.show(name), onOpen: () => kejuPage.hide(), onClose: (why) => { if (why !== 'cedui' && why !== 'swap') kejuPage.show(); } });
  let keyiFromBook = false;
  const keyiPage = createKeyi({ root, study, game, profile: () => prof, onPerson: (name) => renwu.show(name),
    onOpen: () => { keyiFromBook = kejuPage.opened; kejuPage.hide(); leaveDeskScene(); },
    onClose: () => { el.classList.add('on'); game.clock.resumeFromModal('scene'); refresh(); if (keyiFromBook) kejuPage.show(); backHome(); } });
  bus.on('ui:keju', () => { if (!readOnly()) kejuPage.show(); });
  const wentianPage = createWentian({ root, game });
  const helpPage = createHelp({ root, game, profile: () => prof });
  const gongweiPage = createGongwei({ root, game, profile: () => prof, onPerson: (name) => bioPage.show(name), onAudience: (name) => { if (!readOnly()) audiencePage.summon(name, 'private'); } });
  const annals = (idx) => openAnnals({ game, profile: () => prof, idx, onArchive: (id) => archivePage.show(id) });
  const armyPage = createArmy({ root, game, role, onCourt: (topic) => { if (!readOnly()) courtPage.begin('tinyi', { topic }); }, onFiscal: () => fiscalPage.show(), onPerson: (name) => { if (!booksDocked()) armyPage.hide(); renwu.show(name); },
    scope: () => (per.tier === 'sovereign' ? null : per.name), locate: (text) => booksDocked() && locatePlace(text), pickOnMap: (d) => startPick(d) });

  // ---------- 图上点选去处（逐块行军，同志 11-23 定乙·③）----------
  // 军务册点「移防」：册子收起，舆图上鼠标移到哪块就预画路线、签上写经几程约几日几回合；点下即发令（要回执的照旧等回执），
  //   右键或 Esc 作罢（册子回来）。舆图没露着（坐在书案前）或剧本不逐块行军的，照旧弹窗择地名
  const toastText =(text) => { if (text) bus.emit('kernel:toast', { text }); };
  function startPick(d) {
    if (!booksDocked() || dive.mode !== 'map' || dive.busy) return false;
    let ok = false;
    try { ok = game.army.mapPickable(d.key); } catch (_e) { ok = false; }   // 此军已不在册之类：照旧弹窗，由弹窗报缘由
    if (!ok) return false;
    picking = { key: d.key, name: d.name, hoverId: '', plan: null };
    armyPage.hide();
    card.classList.add('hide');
    map.select(null);
    replaceChildren(pickBar, h('b', `为「${d.name}」择去处`), h('span', '舆图上点一块地即发军令；右键或 Esc 作罢'),
      h('button.q-yapai', { type: 'button', onclick: () => { const k = picking && picking.key; endPick(false); if (k) armyPage.typeIn(k); } }, '按地名'),
      h('button.q-yapai', { type: 'button', onclick: () => endPick(true) }, '作罢'));
    pickBar.classList.remove('hide');
    stage.canvas.style.cursor = 'crosshair';
    return true;
  }
  function endPick(reopen) {
    if (!picking) return;
    const k = picking.key;
    picking = null;
    pickBar.classList.add('hide');
    marks.preview(null);
    stage.canvas.style.cursor = '';
    tip.classList.add('hide');
    if (reopen) armyPage.show(k);
  }
  function pickHover(r) {
    if (!picking) return;
    if (dive.mode !== 'map') { endPick(false); return; }
    const id = r ? String(r.id) : '';
    if (id === picking.hoverId) return;
    picking.hoverId = id;
    let p = null;
    try { p = id ? game.army.planMarch(picking.key, id) : null; } catch (e) { p = { ok: false, reason: e.message }; }
    picking.plan = p;
    marks.preview(p && p.ok ? p.path : null);
  }
  function pickClick(r) {
    const p = picking.plan;
    if (!r || !p || String(r.id) !== picking.hoverId) return;
    if (!p.ok) { toastText(p.here ? '此军已驻于此' : p.reason); return; }
    let msg = '';
    try { msg = game.army.march(picking.key, r.name); } catch (e) { toastText(e.message); return; }
    endPick(true);
    toastText(msg);
  }
  window.addEventListener('keydown', (e) => {
    if (!picking || e.key !== 'Escape') return;
    e.stopPropagation(); e.preventDefault();
    endPick(true);
  }, true);
  const officesPage = createOffices({ root, game, profile: () => prof, role, beside: () => booksDocked(), onPerson: (name) => { if (!booksDocked()) officesPage.hide(); renwu.show(name); } });
  // 舆图上诸册靠右展开（atlas.css）：册里点人名，左边开人物窗、册不收，两扇并看；开寻人则收起诸册（同在右边一扇）。
  // 给别的册让位的，缘由是 swap：改制合上本要回到科举，让位时不回
  function booksDocked() { return homeMap() && el.classList.contains('inmap'); }
  const BOOKS = [officesPage, fiscalPage, armyPage, realmPage, archivePage, wenyuanPage, kejuPage, gaizhiPage, gongweiPage, guoshiPage, helpPage, bioPage];
  function clearRight(keep) {
    closeSideScrolls();
    if (keep !== xunren && xunren.open) xunren.hide();
    for (const p of BOOKS) if (p !== keep && p.opened) p.hide('swap');
  }
  bus.on('xunren:shown', () => clearRight(xunren));
  function openDocket(id) {
    leaveDeskScene();
    docket.open(id);
  }
  function onSeal() {
    if (readOnly()) return;
    const lingSt = per.channels && per.channels.ling;
    if (lingSt && !lingSt.open) {
      bus.emit('kernel:toast', { text: `${prof.seal.title}：${lingSt.reason || '此刻无权行令'}` });
      return;
    }
    if (per.tier === 'sovereign') return confirmAdvance();             // 用印即交出本期所拟、付诸推演
    building(prof.seal.title, prof.seal.note);
  }


  // ---------- 暂停（Esc，或内核的暂停入口改道而来）：续、案卷、典章、实录、诸般数目、帮助、退位、回启幕 ----------
  let pausing = false;
  function pause() {
    if (pausing || !el.classList.contains('on') || (dive.mode !== 'desk' && !homeMap()) || dive.busy || docket.opened || edictPage.opened || lettersPage.opened || audiencePage.opened || courtPage.opened || mizhaoPage.opened || keyiPage.opened || openScrolls()) return;
    pausing = true;
    const item = (label, fn) => h('button.q-yapai.pz-item', { type: 'button', onclick: () => { j.close('ok'); fn(); } }, label);
    const j = juan({
      title: '天命', note: '暂停', width: '22rem',
      content: h('div.pz',
        item('续', () => {}),
        item('案卷目录', () => openSaves({ game, inGame: true })),
        item('典章', () => openSettings()),
        item(prof.annals.title, () => annals()),
        item('诸般数目', () => openAllVars({ game })),
        item('帮助', () => helpPage.show()),
        prof.abdicate && !game.viewAs ? item(prof.abdicate.name, () => openAbdicate()) : null,
        item('回启幕', () => leaveGame()),
        game.config.canQuit() ? item('退出游戏', () => quitGame()) : null)
    });
    j.closed.then(() => { pausing = false; });
  }
  function openAbdicate() {
    const ab = prof.abdicate;
    const list = game.select.heirs();
    const pick = async (c) => {
      const sure = await new Promise((resolve) => {
        let yes = false;
        const q = juan({ title: ab.name, width: '28rem', content: h('p', { style: { margin: 0, lineHeight: 2 } }, ab.ask(c.name)),
          actions: [{ label: ab.ok, onclick: ({ close }) => { yes = true; close('ok'); } }] });
        q.closed.then(() => resolve(yes));
      });
      if (!sure) return;
      let ok = false;
      try { ok = game.act.abdicate(c.id); } catch (err) { bus.emit('kernel:toast', { text: String(err && err.message || err) }); return; }
      if (ok) { j.close('ok'); bus.emit('kernel:toast', { text: ab.done(c.name) }); }
    };
    const j = juan({
      title: ab.name, note: ab.note, width: '30rem',
      content: list.length
        ? h('div.ab', list.map((c) => h('button.ab-row', { type: 'button', onclick: () => pick(c) },
            h('b', c.name, c.kin ? h('em', `【${ab.tags[c.kin]}】`) : null),
            h('small', [c.title, `智${num(c.intelligence)}`, `政${num(c.administration)}`].filter(Boolean).join(' · ')))))
        : h('p.sv-none', '无合适继承人。')
    });
  }
  // 离开此局先问一声：未封存的进度会失去（回启幕、退出游戏同此）
  function askLeave(title, text, yesLabel) {
    return new Promise((resolve) => {
      let yes = false;
      const c = juan({ title, width: '28rem', content: h('p', { style: { margin: 0, lineHeight: 2 } }, text),
        actions: [{ label: '先封存', onclick: ({ close }) => { close('ok'); openSaves({ game, inGame: true }); } }, { label: yesLabel, onclick: ({ close }) => { yes = true; close('ok'); } }] });
      c.closed.then(() => resolve(yes));
    });
  }
  async function leaveGame() {
    if (!await askLeave('回启幕', '离开此局，回到启幕。未封存的进度将会失去。', '离开')) return;
    try { await game.leave(); } catch (err) { bus.emit('kernel:toast', { text: String(err && err.message || err) }); }
  }
  async function quitGame() {
    if (await askLeave('退出游戏', '退出游戏。未封存的进度将会失去。', '退出')) game.config.quit();
  }

  // 月结跨帧时不能点击半结算的案卷，历史事件保留到收尾后再处理。
  let monthlyNotice = null;
  let previousInert = false;
  const stopMonthlyKey = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  function monthlyPaint(label) {
    if (!label) {
      if (monthlyNotice) {
        monthlyNotice.remove();
        monthlyNotice = null;
        root.inert = previousInert;
        window.removeEventListener('keydown', stopMonthlyKey, true);
      }
      return;
    }
    if (!monthlyNotice) {
      previousInert = root.inert;
      root.inert = true;
      window.addEventListener('keydown', stopMonthlyKey, true);
      monthlyNotice = h('div.q-monthly-notice', { role: 'status' });
      document.body.append(monthlyNotice);
    }
    monthlyNotice.textContent = '月结 · ' + label;
    if (document.hidden) return;
    return new Promise(resolve => {
      // 等一帧绘制提示。窗口最小化或掉帧时也能继续。
      const frame = requestAnimationFrame(() => {
        clearTimeout(limit);
        setTimeout(resolve, 0);
      });
      const limit = setTimeout(() => { cancelAnimationFrame(frame); resolve(); }, 120);
    });
  }

  const offs = [];
  return {
    async show() {
      arrange();
      deskVisit = false;
      await loadWorld();
      if (!game.refereeTrial?.isWorld()) {
        game.clock.enable();
        game.clock.setMonthlyPaint(monthlyPaint);
        offs.push(() => { game.clock.setMonthlyPaint(null); monthlyPaint(null); });
      }
      refresh();
      el.classList.add('on');
      game.setSurface(true);
      offs.push(game.on('game:changed', refresh), game.on('game:advanced', refresh), game.on('game:advanced', syncOwnership), game.on('game:advanced', () => applySettlements()), game.on('view:changed', refresh),
        game.on('clock:shichen', ({ shichenName }) => {
          time.updateHour(shichenName);
          li.updateHour(shichenName);
        }),
        game.on('clock:day', refreshClockDay),
        game.on('clock:month', () => { sceneCache.clear(); refresh(); syncOwnership(); applySettlements(); }),
        game.on('clock:monthly:start', () => paintClockTime()),
        game.on('clock:state', () => paintClockTime()),
        game.on('clock:pause', (ev) => { const msg = describeClockPause(ev); if (msg) bus.emit('kernel:toast', { text: msg }); paintClockTime(); }),
        game.on('clock:reminder', (ev) => { if (ev && ev.kind === 'three-months') bus.emit('kernel:toast', { text: `距上次推演已满${num(ev.daysSinceInference || 90)}日（三个月结），可择机按「推演」收束朝政` }); }),
        game.on('clock:auto-infer', () => { if (!readOnly() && game.config.aiConfig('primary').configured) runAdvance(false); }),
        game.on('clock:error', () => { bus.emit('kernel:toast', { text: '时钟结算出错，已完整回滚并暂停' }); paintClockTime(); }),
        bus.on('ui:modal', ({ open }) => { if (game.refereeTrial?.isWorld()) return; if (open) game.clock.suspendForModal('juan'); else game.clock.resumeFromModal('juan'); }),
        game.on('game:turn-result', (r) => annals(r && r.idx)),
        game.on('ui:pause', pause), game.on('ui:saves', () => { if (el.classList.contains('on')) openSaves({ game, inGame: true }); }),
        game.on('ui:help', () => { if (el.classList.contains('on')) helpPage.show(); }),
        bus.on('pins:changed', refresh),
        bus.on('settings:changed', ({ key }) => { if (key === 'home') { arrange(); refresh(); } else if (key === 'readout' && barModel) { quietChanges(barModel); paintBar(); } }),
        game.on('game:entered', () => { if (!game.refereeTrial?.isWorld()) game.clock.enable(); return loadWorld().then(refresh); }));
      gaizhiPage.inheritance();                      // 开局幕里就断下的新朝承前，落座后展
    },
    // 舆图为家：落座片刻后俯身入图（开局的升华：先在御案前坐定，再入天下）
    async home() {
      if (!homeMap() || dive.mode !== 'desk') return;
      await new Promise((r) => setTimeout(r, 700));
      // 元首看全境；通用一套落到所掌上空近些
      await dive.dive(focus && focus.center, prof.tier === 'sovereign' ? undefined : 460);
    },
    hide() {
      game.clock.pause('hide');
      bagScroll?.close('cancel');
      if (dive.mode === 'map') dive.toStudy();
      el.classList.remove('on');
      game.setSurface(false);
      notesSig = '';                                  // 下回落座重写花笺（离局时启幕换回了自己的）
      mapEl.classList.remove('on');
      offs.splice(0).forEach((off) => off());
    },
    refresh,
    docket,
    get profile() { return prof; }
  };
}
