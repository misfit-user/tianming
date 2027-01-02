// 读模型：从内核取数，返回纯数据快照（不带内核对象引用）。界面上显示的一律是「据奏」口径——
// 奏报失真层开着时玩家看到的是有司上报的数，这里调内核自己的 _barReported / _barFlipToPerceived，与老顶栏同源。
import { money } from './currency.js';
const w = window;
const G = () => w.GM || {};
const fn = (name) => (typeof w[name] === 'function' ? w[name] : null);
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function reported(key, val, dir, domain) {
  const f = fn('_barReported');
  return f ? f(key, val, dir, domain).shown : val;
}
function stock(account, res) {
  const f = fn('_barAccountStock');
  if (f) return f(account, res);
  return num(account && account.ledgers && account.ledgers[res] && account.ledgers[res].stock);
}

// 日期：年号纪年（年号、在位第几年）、公历年、月日（剧本历法：农历剧本取农历月日）、干支、季、回合。
// 取内核 calcDateFromTurn：eraInfo = { era 年号, ry 年数, month, day }；gzYearStr / gzDayStr 年日干支
export function date() {
  const g = G();
  const turn = num(g.turn, 1);
  const out = { turn, running: !!g.running, busy: !!(g.busy || g._clockMonthlyBusy) };
  const calc = fn('calcDateFromTurn');
  try {
    const c = calc ? calc(turn) : null;
    if (c) {
      const e = c.eraInfo || {};
      out.year = c.adYear;
      out.era = e.era || g.eraName || '';
      out.reignYear = num(e.ry, 0) || null;
      out.month = num(e.month, 0) || (c.calendar === 'lunar' ? c.lunarMonth : c.solarMonth);
      out.day = num(e.day, 0) || (c.calendar === 'lunar' ? c.lunarDay : c.solarDay);
      out.ganzhi = c.gzYearStr || '';
      out.dayGanzhi = c.gzDayStr || '';
      out.season = c.season || '';
    }
  } catch (err) {
    console.warn('[newui] 取日期出错', err);
  }
  const txt = fn('getTSText');
  out.text = txt ? String(txt(turn)) : '';
  // 节气、物候（内核按日期推，与老顶栏同源）；天象取首个在发的灾异
  try {
    const sf = fn('_tmSeasonFromDate');
    const w8 = sf && calc ? sf(calc(turn)) : null;
    if (w8) { out.term = w8.name || ''; out.phenology = w8.description || ''; }
  } catch (_e) { /* 推不出就不写 */ }
  const dis = Array.isArray(g.activeDisasters) && g.activeDisasters[0];
  out.omen = dis ? dis.name || dis.type || '' : '';
  out.daysPerTurn = num(w.P && w.P.time && w.P.time.daysPerTurn, 30);
  return out;
}

// 玩家身份（GM.playerCharacterId 为唯一真源，playerInfo / isPlayer 兜底）
export function player() {
  const g = G();
  const pi = g.playerInfo || {};
  const ch = playerChar(g);
  const id = (ch && ch.id) || g.playerCharacterId || pi.characterId || null;
  return {
    id,
    name: (ch && ch.name) || pi.characterName || '',
    title: (ch && (ch.officialTitle || ch.title)) || pi.characterTitle || '',
    faction: (ch && ch.faction) || pi.factionName || '',
    portrait: (ch && ch.portrait) || '',
    location: (ch && ch.location) || ''
  };
}

// ---------- 视角人物：界面按谁的身份长出来（官本位设计稿第九章「案头即身份」） ----------
// 身份现算，不看头衔文字：
//   元首：玩家看剧本的玩家定位（君主／emperor）或「玩家即势力之主」；别人看是不是某势力的首领
//   官职：官制在任记录（TM.OfficeHolderState.activeAssignments），差使、出缺、丁忧不算
//   辖区：区划上主官是此人的那几块（GM.adminHierarchy 的 governorId／governor）
// 档：sovereign 元首、minister 京官、provincial 地方官、gentry 不在官。
// as：开发用「借视角」，给人名或 id；不给就是玩家本人。
const LOCAL_POST = /督抚|总督|巡抚|经略|督师|布政|按察|都指挥|总兵|知府|知州|知县|府尹|节度|观察|刺史|安抚|转运|提刑|道$/;

function charById(g, ref) {
  const chars = g.chars || [];
  return chars.find((c) => c && c.id != null && String(c.id) === String(ref)) || chars.find((c) => c && c.name === ref) || null;
}
function playerChar(g) {
  const pi = g.playerInfo || {};
  const chars = g.chars || [];
  const id = g.playerCharacterId || pi.characterId;
  return (id != null && chars.find((c) => c && String(c.id) === String(id))) || chars.find((c) => c && c.isPlayer) ||
    chars.find((c) => c && pi.characterName && c.name === pi.characterName) || null;
}
function postsOf(g, ch) {
  const ohs = w.TM && w.TM.OfficeHolderState;
  if (!ch || !ohs || typeof ohs.activeAssignments !== 'function') return [];
  try {
    return ohs.activeAssignments(g, ch).map((a) => ({
      dept: a.dept || '', title: (a.pos && a.pos.name) || '', rank: (a.pos && a.pos.rank) || '',
      organizationId: a.organizationId || '', local: (a.pos && a.pos.bindingHint) === 'region', delegated: !!a.delegated
    }));
  } catch (err) {
    console.warn('[newui] 取官职出错', err);
    return [];
  }
}
function governedBy(g, ch) {
  const out = [];
  if (!ch) return out;
  const ah = g.adminHierarchy || {};
  const walk = (list, depth) => {
    for (const d of list || []) {
      if (!d) continue;
      const mine = d.governorId != null && d.governorId !== '' ? String(d.governorId) === String(ch.id) : !!d.governor && d.governor === ch.name;
      if (mine) out.push({ d, depth });
      walk(d.children || d.divisions, depth + 1);
    }
  };
  for (const k of Object.keys(ah)) walk(ah[k] && ah[k].divisions, 0);
  return out;
}

// 内核席位唯一读法（总纲 §2.3 换2）：未载入 tm-seat.js 时返回 null，调用方自然退回适配层兜底
export function seat(as) {
  const g = G();
  const s = w.TM && w.TM.Seat;
  if (!s || typeof s.of !== 'function') return null;
  try { return s.of(as || undefined, g); } catch (_e) { return null; }
}

export function perspective(as) {
  const g = G();
  // 运行态的玩家信息为准；开局途中（开场白时）它还空着，缺的项退回剧本模板
  const gpi = g.playerInfo || {};
  const pi = { ...((w.P && w.P.playerInfo) || {}), ...Object.fromEntries(Object.entries(gpi).filter(([, v]) => v !== '' && v != null)) };
  const kernelSeat = seat(as);
  if (kernelSeat) {
    const facs = g.facs || [];
    const fac = facs.find((f) => f && ((kernelSeat.faction.id && f.id === kernelSeat.faction.id) || f.name === kernelSeat.faction.name)) || null;
    const isPlayer = !!kernelSeat.isPlayer;
    const observing = !!as && !isPlayer;
    return {
      id: kernelSeat.character.id || null,
      name: kernelSeat.character.name || '',
      title: kernelSeat.character.officialTitle || kernelSeat.character.title || '',
      portrait: kernelSeat.character.portrait || '',
      faction: kernelSeat.faction.name || pi.factionName || '',
      role: kernelSeat.character.role || (isPlayer ? String(pi.playerRole || '') : ''),
      ruler: !!kernelSeat.ruler,
      tier: kernelSeat.uiTier,
      seatTier: kernelSeat.tier,
      posts: kernelSeat.offices.map((o) => ({
        dept: o.dept, title: o.title, rank: o.rank,
        organizationId: o.organizationId, local: o.local, delegated: o.delegated,
        powers: o.powers, positionId: o.positionId, offBook: o.offBook
      })),
      governs: kernelSeat.charges.regions.map((r) => ({
        id: r.id, name: r.name, level: r.level, mapRegionId: r.mapRegionId, regionIds: r.regionIds.slice()
      })),
      location: kernelSeat.location.text || '',
      capital: pi.capital || (fac && fac.capital) || '',
      isPlayer,
      previewing: observing,
      observing,
      observable: kernelSeat.observable !== false,
      playable: kernelSeat.playable,
      channels: kernelSeat.channels,
      constraints: kernelSeat.constraints,
      specialRoles: kernelSeat.specialRoles,
      deskSources: kernelSeat.deskSources,
      vision: kernelSeat.vision,
      accountability: kernelSeat.accountability,
      origin: kernelSeat.origin,
      seat: kernelSeat
    };
  }
  const me = playerChar(g);
  const ch = as ? charById(g, as) : me;
  const isPlayer = !!ch && ch === me;
  const facs = g.facs || [];
  const fac = ch ? facs.find((f) => f && ((ch.factionId && f.id === ch.factionId) || f.name === ch.faction)) || null : null;
  const pfac = facs.find((f) => f && ((pi.factionId && f.id === pi.factionId) || f.name === pi.factionName)) || null;
  const role = isPlayer || !ch ? String(pi.playerRole || '') : '';
  const leads = (f) => !!f && !!ch && (f.leader === ch.name || (f.leaderId != null && String(f.leaderId) === String(ch.id)));
  const ruler = isPlayer || !ch
    ? /^(emperor|君主)$/i.test(role) || (!role && pi.leaderIsPlayer === true) || leads(pfac) || leads(fac)
    : facs.some(leads);
  const posts = postsOf(g, ch);
  const governs = governedBy(g, ch).sort((a, b) => a.depth - b.depth).map(({ d }) => ({
    id: d.id, name: d.name || '', level: d.level || '', mapRegionId: d.mapRegionId || d.regionId || '',
    regionIds: Array.isArray(d.mappedRegions) ? d.mappedRegions.slice() : []
  }));
  const tier = tierOf(ruler, posts, governs);
  return {
    id: ch ? ch.id : pi.characterId || null,
    name: ch ? ch.name : pi.characterName || '',
    title: ch ? ch.officialTitle || ch.title || '' : pi.characterTitle || '',
    portrait: (ch && ch.portrait) || '',
    faction: (fac && fac.name) || (ch && ch.faction) || pi.factionName || '',
    role, ruler, tier, posts, governs,
    location: (ch && ch.location) || '',
    capital: pi.capital || (fac && fac.capital) || '',
    isPlayer, previewing: !!as && !isPlayer, observing: !!as && !isPlayer
  };
}

function tierOf(ruler, posts, governs) {
  if (ruler) return 'sovereign';
  if (!posts.length && !governs.length) return 'gentry';
  return governs.length > 0 || posts.some((p) => p.local || LOCAL_POST.test(p.dept + p.title)) ? 'provincial' : 'minister';
}

// 开局途中（开场白时）内核还没装好人物与官制，身份按剧本本身算（同一套规则，只读剧本数据）
export function scenarioPerspective(sc) {
  const pi = (sc && sc.playerInfo) || {};
  const name = pi.characterName || '';
  const role = String(pi.playerRole || '');
  const ruler = /^(emperor|君主)$/i.test(role) || (!role && pi.leaderIsPlayer === true) ||
    ((sc && sc.factions) || []).some((f) => f && name && f.leader === name && (f.name === pi.factionName || (pi.factionId && f.id === pi.factionId)));
  const posts = [];
  const walkOffice = (nodes) => {
    for (const n of nodes || []) {
      if (!n) continue;
      for (const p of n.positions || []) {
        const holders = Array.isArray(p.actualHolders) ? p.actualHolders.map((x) => x && x.name) : [p.holder];
        if (p && name && holders.includes(name)) posts.push({ dept: n.name || '', title: p.name || '', rank: p.rank || '', local: p.bindingHint === 'region' });
      }
      walkOffice((n.subs || []).concat(n.children || []));
    }
  };
  walkOffice(sc && sc.officeTree);
  const governs = [];
  const walkDiv = (list) => { for (const d of list || []) { if (!d) continue; if (name && d.governor === name) governs.push({ id: d.id, name: d.name || '' }); walkDiv(d.children || d.divisions); } };
  const ah = (sc && sc.adminHierarchy) || {};
  for (const k of Object.keys(ah)) walkDiv(ah[k] && ah[k].divisions);
  return { id: pi.characterId || null, name, title: pi.characterTitle || '', role, ruler, tier: tierOf(ruler, posts, governs), posts, governs, isPlayer: true, previewing: false };
}

// 名望：内核 resources.fame，正负一百（零是寂寂无名，负是恶声）；等第照老人物卡 renderFameSeal（tm-char-economy-ui.js），
// 顶栏只容两字，全称放提示里。刻度把 −100…100 摊到九品上，零落在中中
const FAME_RANKS = [[70, '盛名', '名重天下'], [40, '有名', '有名望'], [10, '微名', '略有声望'], [-10, '无闻', '寂寂无名'], [-40, '訾议', '薄有恶声'], [-70, '狼藉', '声名狼藉'], [-Infinity, '骂名', '万世骂名']];
export function fameRank(v) {
  const f = num(v);
  const [, short, full] = FAME_RANKS.find(([min]) => f >= min);
  return { value: Math.round(f), meter: Math.max(0, Math.min(100, (f + 100) / 2)), text: short, full };
}
// 贤能：内核 resources.virtueMerit，六阶（tm-char-economy-engine.js VIRTUE_STAGES：未识 0、有闻 50、清誉 150、儒望 300、朝宗 500、师表 800）；
// 刻度按阶摊开，阶内按进度
const VIRTUE_STAGES = [[0, '未识'], [50, '有闻'], [150, '清誉'], [300, '儒望'], [500, '朝宗'], [800, '师表']];
export function virtueRank(v) {
  const m = num(v);
  const stages = ((w.CharEconEngine && w.CharEconEngine.VIRTUE_STAGES) || []).map((s) => [num(s.min), String(s.name || '')]).filter((s) => s[1]);
  const list = stages.length ? stages : VIRTUE_STAGES;
  let i = 0;
  while (i + 1 < list.length && m >= list[i + 1][0]) i++;
  const next = list[i + 1];
  const within = next ? Math.max(0, Math.min(1, (m - list[i][0]) / (next[0] - list[i][0]))) : 1;
  return { value: Math.round(m), meter: ((i + within) / list.length) * 100, text: list[i][1], stage: i + 1, full: list[i][1], next: next ? next[0] : null };
}

// 人物自身的读数：名望、贤能、康健、心绪（100−压力）；家产（私财）与公费（所掌公库）
export function person(ref) {
  const g = G();
  const ch = ref ? charById(g, ref) : playerChar(g);
  const r = (ch && ch.resources) || {};
  const pw = r.privateWealth || {}, pp = r.publicPurse || r.publicTreasury || {};
  const fame = fameRank(r.fame != null ? r.fame : ch && ch.fame);
  const virtue = virtueRank(r.virtueMerit != null ? r.virtueMerit : r.virtue);
  return {
    gauges: [
      { key: 'fame', label: '名望', value: fame.meter, text: fame.text, note: `${fame.full}（${fame.value}）` },
      { key: 'xianneng', label: '贤能', value: virtue.meter, text: virtue.text, note: `${virtue.full}（${virtue.value}${virtue.next != null ? `，升阶需${virtue.next}` : ''}）` },
      { key: 'health', label: '康健', value: Math.round(num(r.health, num(ch && ch.health, 80))) },
      { key: 'mood', label: '心绪', value: Math.round(100 - num(r.stress, num(ch && ch.stress, 0))) }
    ],
    wealth: [{ k: money().noun, v: num(pw.money), unit: money().unit }, { k: '粮', v: num(pw.grain), unit: '石' }, { k: '布', v: num(pw.cloth), unit: '匹' }],
    purse: [{ k: money().noun, v: num(pp.money), unit: money().unit }, { k: '粮', v: num(pp.grain), unit: '石' }, { k: '布', v: num(pp.cloth), unit: '匹' }]
  };
}

// 辖区读数：所辖首块区划的户口（据册）、民心、吏治（100−地方浊度）
export function jurisdiction(divisionId) {
  const ah = G().adminHierarchy || {};
  let hit = null;
  const walk = (list) => { for (const d of list || []) { if (hit) return; if (d && d.id === divisionId) hit = d; else if (d) walk(d.children || d.divisions); } };
  for (const k of Object.keys(ah)) walk(ah[k] && ah[k].divisions);
  if (!hit) return null;
  const pd = hit.populationDetail || {};
  const pop = typeof hit.population === 'object' && hit.population ? hit.population : {};
  const corr = typeof hit.corruptionLocal === 'object' && hit.corruptionLocal ? num(hit.corruptionLocal.value, num(hit.corruptionLocal.index)) : num(hit.corruptionLocal);
  const mx = typeof hit.minxinLocal === 'object' && hit.minxinLocal ? num(hit.minxinLocal.value, num(hit.minxinLocal.index)) : num(hit.minxinLocal);
  return {
    id: hit.id, name: hit.name || '',
    rows: [{ k: '口', v: num(pd.mouths, num(pop.mouths, typeof hit.population === 'number' ? hit.population : 0)) }, { k: '丁', v: num(pd.ding, num(pop.ding)) }],
    minxin: Math.round(mx), lizhi: Math.round(100 - corr)
  };
}

// 帑廪（国库）与内帑：库存（据奏）、本期增减、单位、状态；老顶栏的视图模型（_renderGuoku/_renderNeitang）提供增减与状态
function ledger(kind) {
  const g = G();
  const account = kind === 'guoku' ? g.guoku || {} : g.neitang || {};
  const view = (() => {
    const f = fn(kind === 'guoku' ? '_renderGuoku' : '_renderNeitang');
    try { return f ? f() : null; } catch (err) { console.warn(`[newui] ${kind} 视图模型出错`, err); return null; }
  })();
  const rows = ['money', 'grain', 'cloth'].map((res, i) => {
    const raw = stock(account, res);
    const shown = kind === 'guoku' ? reported(`guoku.${res}`, raw, 'good') : raw;
    const sub = view && view.subItems && view.subItems[i];
    const st = view && view.tip && view.tip.stocks && view.tip.stocks[i];
    return { key: res, label: sub ? sub.k : [money().noun, '粮', '布'][i], value: shown, delta: sub && typeof sub.d === 'number' ? sub.d : 0, unit: (st && st.unit) || [money().unit, '石', '匹'][i] };
  });
  return {
    rows,
    state: view && view.tip && view.tip.state ? { ...view.tip.state } : null,
    flows: view && view.tip && view.tip.flows ? view.tip.flows.map((f) => ({ label: f.label, text: f.val, unit: f.unit })) : [],
    distorted: !!(view && view.tip && /据奏/.test(view.tip.subtitle || ''))
  };
}
export const treasury = () => ledger('guoku');
export const privy = () => ledger('neitang');

// 户口（据奏：黄册口算历来少报）
export function census() {
  const g = G();
  let pop = (g.population && g.population.national) || {};
  const hj = w.HujiEngine;
  try { if (hj && typeof hj.getPopulationView === 'function') pop = hj.getPopulationView({ root: g }); } catch (_e) { pop = (g.population && g.population.national) || {}; }
  const legacy = g.hukou || {};
  const mouths = pop.displayBasis === 'registered' ? pop.mouths : (pop.mouths || legacy.registeredTotal || 0);
  return {
    mouths: reported('national.mouths', num(mouths), 'bad', 'renli'),
    households: reported('national.households', num(pop.households), 'bad', 'renli'),
    ding: reported('national.ding', num(pop.ding), 'bad', 'renli'),
    fugitives: reported('national.fugitives', num(g.population && g.population.fugitives), 'bad', 'renli'),
    registered: pop.displayBasis === 'registered'
  };
}

// 四项国势：吏治（清明度＝100−浊度）、民心、皇权、皇威。与老顶栏 powerSealData 同一取法：
// 失真层开着且未揭真时显示朝廷所见（perceived），否则真值；seen 是朝廷所见，供「真伪双值」用
export function gauges() {
  const g = G();
  const flip = fn('_barFlipToPerceived');
  const c = g.corruption || {};
  const ct = num(c.trueIndex, num(c.overall));
  const cp = c.perceivedIndex !== undefined ? c.perceivedIndex : ct;
  const lz = flip && flip('corruption', 'index') ? cp : ct;
  const m = g.minxin || {};
  const mt = num(m.trueIndex, num(m.index, num(m.value)));
  const mp = m.perceivedIndex !== undefined ? m.perceivedIndex : mt;
  const mx = flip && flip('minxin', 'index') ? mp : mt;
  const h = g.huangquan || {};
  const hi = num(h.index);
  const wv = g.huangwei || {};
  const wi = num(wv.index);
  return [
    { key: 'lizhi', label: '吏治', value: Math.round(100 - lz), seen: Math.round(100 - cp) },
    { key: 'minxin', label: '民心', value: Math.round(mx), seen: Math.round(mp) },
    { key: 'huangquan', label: '皇权', value: Math.round(hi), seen: Math.round(h.perceivedIndex !== undefined ? h.perceivedIndex : hi) },
    { key: 'huangwei', label: '皇威', value: Math.round(wi), seen: Math.round(wv.perceivedIndex !== undefined ? wv.perceivedIndex : wi) }
  ];
}

// 待批和留中可以跨回合，但未到的折子不该提前进入折目。
const pendingMemorial = (m, turn) => (m.status === 'pending' || m.status === 'pending_review') && (m.turn == null || m.turn <= turn);
export function memorials() {
  const g = G();
  const turn = num(g.turn, 1);
  return (g.memorials || []).filter((m) => m && pendingMemorial(m, turn)).map((m) => ({
    id: m.id, from: m.from || '', title: m.title || m.subjectLine || '', body: String(m.content || m.body || ''),
    priority: m.priority || m.urgency || '', turn: m.turn, status: m.status, reply: m.reply || ''
  }));
}

// 案头待批（元首一档即奏疏）：本回合的与未结的，与老奏疏面板同口径（tm-memorials.js renderMemorials）。
// 分四组：urgent 急奏待批、pending 百官启奏、held 留中之折、done 已批（本回合可再改）
const MEM_TYPE = { minxin: '民情', pressure: '积压', impeachment: '弹劾', minxin_accountability: '民情问责', report: '题本', intelligence: '密折', warning: '军务', policy: '政务', personnel: '人事', local: '地方', accountability: '问责' };
const MEM_DONE = ['approved', 'rejected', 'annotated', 'referred', 'court_debate'];
const memType = (v) => {
  if (v == null || v === '') return '';
  const s = String(v);
  return MEM_TYPE[s] || MEM_TYPE[s.toLowerCase()] || (/^[A-Za-z_ ]+$/.test(s) ? '' : s);
};
export function docket() {
  const g = G();
  const turn = num(g.turn, 1);
  const illegal = fn('_memMarkIllegalPresenter');
  const yanyi = !!(w.P && w.P.conf && w.P.conf.gameMode === 'yanyi');
  const ts = fn('getTSText');
  const list = g.memorials || [];
  return list.filter((m) => {
    if (!m || (illegal && illegal(m, 'render'))) return false;
    // 当回合已批仍可改；临时生成的联名上书等旧格式只有回合、没有状态。
    return pendingMemorial(m, turn) || (m.turn === turn && (MEM_DONE.includes(m.status) || (!m.status && !m._sid)));
  }).map((m) => {
    if (!m.id) m.id = typeof w.uid === 'function' ? w.uid() : 'mem_' + list.indexOf(m);   // 与老面板一样：没有 id 的补一个稳定 id
    const system = !m.from || m.from === '有司';
    const ch = system ? null : charById(g, m.from);
    const type = memType(m.type);
    return {
      id: m.id, from: m.from || '有司', system,
      fromTitle: ch ? ch.officialTitle || ch.title || '' : '', portrait: (ch && ch.portrait) || '',
      location: (ch && ch.location) || '', party: (ch && ch.party) || '', loyalty: ch && typeof ch.loyalty === 'number' ? ch.loyalty : null,
      title: m.title || m.subjectLine || '', body: String(m.content || m.body || ''),
      type: type + (m.subtype ? '·' + (memType(m.subtype) || m.subtype) : ''),
      urgent: m.priority === 'urgent', reliability: yanyi ? m.reliability || '' : '',
      remoteFrom: m._remoteFrom || '', replySent: !!m._replyLetterSent, replyArrived: !!(m._replyDeliveryTurn && turn >= m._replyDeliveryTurn),
      status: m.status || 'pending', reply: m.reply || '', referredTo: m._referredTo || '',
      qiaozhi: m._qiaozhiTarget && (g._lostTerritories || {})[m._qiaozhiTarget] ? String(m._qiaozhiTarget) : '',   // 失地待定侨置
      group: m.status === 'pending_review' ? 'held' : MEM_DONE.includes(m.status) ? 'done' : m.priority === 'urgent' ? 'urgent' : 'pending',
      turn: m.turn, date: ts && m.turn != null ? String(ts(m.turn)) : ''
    };
  });
}

// 交部议：可批转之人——在侧的本朝臣工，按品级。筛法同老面板 _referMemorial，另加一条：须是官制上在任之人
// （老面板只看头衔，后妃、白身也会列进来；头衔≠官职）
function officeHolders(g) {
  const ohs = w.TM && w.TM.OfficeHolderState;
  if (!ohs || typeof ohs.positions !== 'function') return null;
  const out = new Set();
  try {
    // read() 交回的人物对象未必就是 GM.chars 里那一个，按 id 与名字认
    for (const row of ohs.positions(g)) for (const c of ohs.read(g, row.pos).characters) { if (c.id != null) out.add('id:' + c.id); if (c.name) out.add('name:' + c.name); }
  } catch (err) {
    console.warn('[newui] 取在任官员出错', err);
    return null;
  }
  return out;
}
export function referCandidates(id) {
  const g = G();
  const m = (g.memorials || []).find((x) => x && x.id === id);
  if (!m) return [];
  const here = fn('_getPlayerLocation') ? fn('_getPlayerLocation')() : g._capital || '京城';
  const same = fn('_isSameLocation'), foreign = fn('_tmIsForeignCourtChar'), rank = fn('getRankLevel');
  const lv = (c) => (rank ? rank(c.officialTitle || '') : 99);
  const holders = officeHolders(g);
  const holds = (c) => !holders || holders.has('id:' + c.id) || holders.has('name:' + c.name);
  return (g.chars || []).filter((c) => c && holds(c) && !(foreign && foreign(c)) && c.alive !== false && !c.isPlayer && c.name !== m.from && (!c.location || !same || same(c.location, here)))
    .sort((a, b) => lv(a) - lv(b)).slice(0, 15)
    .map((c) => ({ id: c.id, name: c.name, title: c.officialTitle || c.title || '', portrait: c.portrait || '' }));
}

// 退位继承人候选：同势力在世者，储君、皇嗣置顶，余按官阶资望；取前十。排法照内核 openAbdication（tm-player-core.js）
export function heirs() {
  const g = G();
  const pc = w.TM && w.TM.Player && typeof w.TM.Player.getCharacter === 'function' ? w.TM.Player.getCharacter(g) : (g.chars || []).find((c) => c && c.isPlayer === true);
  if (!pc) return [];
  const cpRef = pc.designatedHeirId || (g.harem && (g.harem.crownPrinceId || g.harem.crownPrince)) || '';
  const byId = (g.chars || []).filter((c) => c && c.id != null && String(c.id) === String(cpRef));
  const byName = byId.length ? [] : (g.chars || []).filter((c) => c && c.name === cpRef);
  const cp = byId.length === 1 ? byId[0] : byName.length === 1 ? byName[0] : null;
  const kids = new Set((pc.childrenIds || []).map(String));
  const kin = (c) => (cp && c.name === cp.name ? 2 : kids.has(String(c.id)) || kids.has(c.name) || c._royalChild ? 1 : 0);
  const senior = fn('getRankSeniorityScore');
  const fin = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  return (g.chars || []).filter((c) => c && c.alive !== false && !c.isPlayer && c.faction === pc.faction)
    .sort((a, b) => (kin(b) - kin(a)) || (senior ? senior(b) - senior(a) : fin(a.rankLevel, 99) - fin(b.rankLevel, 99)))
    .slice(0, 10)
    .map((c) => ({ id: c.id, name: c.name, title: c.officialTitle || c.title || '', age: c.age, kin: ['', 'heir-blood', 'heir'][kin(c)],
      intelligence: fin(c.intelligence, 50), administration: fin(c.administration, 50), portrait: c.portrait || '' }));
}

// 历史条目沿用所属回合。旧档里写死的「本回合」仅在展示时换成绝对期号，不改原档。
export function historicalChronicleText(entry, text = String(entry.text)) {
  const turn = Number(entry.turn);
  return entry.type === '御批回听' && Number.isInteger(turn) && turn > 0
    ? text.replace(/^本回合(?=\s+\d+\s*条诏令)/, '第' + turn + '回合')
    : text;
}

// 邸报：近事编年（GM._chronicle）由新到旧，取标题（首个【…】或前二十余字）；重要者标「急」，要务标「议」，余为「闻」
export function news(limit = 8) {
  const list = (G()._chronicle || []).filter((e) => e && e.text && !/paradigm|scenario|^system/i.test(String(e.type || '')));
  return list.slice(-limit * 2).reverse().slice(0, limit).map((e) => {
    const text = historicalChronicleText(e);
    const m = text.match(/【([^】]{2,24})】/);
    const tags = Array.isArray(e.tags) ? e.tags : [];
    return {
      turn: e.turn, type: e.type || '',
      tag: tags.includes('重要') || /急|变|乱/.test(e.type || '') ? '急' : /要务|议/.test(e.type || '') ? '议' : '闻',
      text: m ? m[1] : text.replace(/\s+/g, ' ').slice(0, 22)
    };
  });
}

// 时局要务（案头花笺）：未结的几件，题与摘要
export function issues(limit = 3) {
  return (G().currentIssues || []).filter((i) => i && i.status !== 'resolved').slice(0, limit).map((i) => ({
    id: i.id, title: i.title || '', summary: String(i.description || '').replace(/【[^】]*】/g, '').replace(/\s+/g, ' ').slice(0, 60)
  }));
}

// 天下大势（开局一览）：势力格局、显著矛盾、本人处境。与老界面 _showSituationOverview 同取法
export function situation() {
  const g = G();
  const gpi = g.playerInfo || {};
  const pi = { ...((w.P && w.P.playerInfo) || {}), ...Object.fromEntries(Object.entries(gpi).filter(([, v]) => v !== '' && v != null)) };
  return {
    factions: (g.facs || []).filter(Boolean).map((f) => ({ name: f.name || '', strength: Math.round(num(f.strength, 50)), leader: String(f.leader || '').split(/[（(]/)[0].trim().slice(0, 16), isPlayer: !!f.isPlayer }))
      .sort((a, b) => (b.isPlayer - a.isPlayer) || (b.strength - a.strength)),
    contradictions: (Array.isArray(pi.coreContradictions) ? pi.coreContradictions : []).filter(Boolean).map((c) => ({ title: c.title || '', parties: c.parties || '', dimension: c.dimension || '' })),
    player: { name: pi.characterName || '', title: pi.characterTitle || '', faction: pi.factionName || '', goal: pi.factionGoal || '' }
  };
}

// 史官实录：回合史记（GM.shijiHistory，每回合一条）。目录与单条全文
const txt = (v) => (v == null ? '' : typeof v === 'string' ? v : String(v));
// 卷里与前面某卷一字不差的不另列一页（旧档的后人戏说多是拿正文顶的，正文也有与时政记同文的）
export function distinctVol(v, ...before) {
  const t = txt(v).trim();
  return t && !before.some((b) => txt(b).trim() === t) ? txt(v) : '';
}
function lineOf(x) {
  if (x == null) return '';
  if (typeof x === 'string') return x;
  if (typeof x !== 'object') return String(x);
  const who = x.name || x.character || x.who || x.target || '';
  const what = x.change || x.action || x.desc || x.description || x.content || x.text || x.summary || x.result || '';
  const tail = x.status || x.outcome || x.feedback || '';
  return [who, what, tail].filter(Boolean).join('　') || '';
}
const PUBLIC_DEFER_ALLOWED_FIXED = new Set([
  '尚无回奏，留待下期续办',
  '玩家就此收束，留待下期续办',
  '本期尚未核结，留待下期续办',
  '本期暂未成裁，留待下期续办',
  '尚待排期兑现，留待下期续办',
  '前事未决，留待下期续办',
  '尚待覆核，留待下期续办',
  '已记公开排期回案，留待下期续办'
]);
const PUBLIC_DEFER_SCHEDULE_RE = /^待第\s*\d+\s*日公开排期兑现后继办$/;
const PUBLIC_DEFER_RECEIPT_RE = /^已记公开回执（(?:[sj]\d+\.)?r[1-9]\d*），留待下期续办$/;
function sanitizeDeferReason(rawReason) {
  const s = txt(rawReason).trim();
  if (!s) return '';
  if (PUBLIC_DEFER_ALLOWED_FIXED.has(s) || PUBLIC_DEFER_SCHEDULE_RE.test(s) || PUBLIC_DEFER_RECEIPT_RE.test(s)) return s;
  return '尚无回奏，留待下期续办';
}
export function refereeCloseoutOf(s) {
  if (!s || typeof s !== 'object' || s.generatedBy === 'endturn.referee-receipts') return null;
  const raw = s.refereeCloseout;
  if (!raw || typeof raw !== 'object') return null;
  const sanitize = w.TM && w.TM.Referee && w.TM.Referee.Harness && typeof w.TM.Referee.Harness.sanitizePublicCloseout === 'function'
    ? w.TM.Referee.Harness.sanitizePublicCloseout : null;
  if (sanitize) return sanitize(raw);
  const ds = raw.docketSummary && typeof raw.docketSummary === 'object' ? raw.docketSummary : {};
  const docketSummary = {
    total: Number(ds.total) || 0,
    closed: Number(ds.closed) || 0,
    failed: Number(ds.failed) || 0,
    deferred: Number(ds.deferred) || 0
  };
  const rawFacets = Array.isArray(raw.unverifiedFacetDetails) ? raw.unverifiedFacetDetails
    : (Array.isArray(raw.unverifiedFacets) ? raw.unverifiedFacets : []);
  const unverifiedFacets = rawFacets.map((f) => {
    if (typeof f === 'string') { const id = f.trim(); return id ? { id, title: id } : null; }
    if (!f || typeof f !== 'object') return null;
    const id = txt(f.id).trim();
    const title = txt(f.title).trim() || id;
    return title ? { id: id || title, title: title.slice(0, 60) } : null;
  }).filter(Boolean);
  const deferredVisible = (Array.isArray(raw.deferredVisible) ? raw.deferredVisible : [])
    .filter((d) => d && typeof d === 'object' && d.known !== false && txt(d.title).trim())
    .map((d) => ({ title: txt(d.title).trim().slice(0, 80), reason: sanitizeDeferReason(d.reason) }));
  const badge = txt(raw.badge).trim() || (docketSummary.total
    ? `已核结 ${docketSummary.closed}/${docketSummary.total} 件，落账 ${Number(raw.landedCount) || 0} 条`
      + (docketSummary.failed ? `，未成 ${docketSummary.failed} 条` : '')
      + (docketSummary.deferred ? `，留案 ${docketSummary.deferred} 件` : '')
      + (Number(raw.gapCount) > 0 ? `，缺口 ${Number(raw.gapCount)} 条` : '')
    : '');
  if (!badge && !unverifiedFacets.length && !deferredVisible.length) return null;
  return {
    badge,
    docketSummary,
    landedCount: Number(raw.landedCount) || 0,
    landedUnclosedCount: Number(raw.landedUnclosedCount) || 0,
    gapCount: Number(raw.gapCount) || 0,
    deferredCount: Number(raw.deferredCount) || 0,
    unverifiedFacets,
    deferredVisible,
    wrapped: !!raw.wrapped,
    resumedFromJournal: !!raw.resumedFromJournal,
    historianFallback: !!raw.historianFallback
  };
}
export function annals() {
  return (G().shijiHistory || []).map((row, i) => {
    const s=w.TM?.Referee?.PublicHistory?.publicTurn(row)||row;
    const rc = refereeCloseoutOf(s);
    return { idx: i, turn: s.turn, time: txt(s.time), title: txt(s.szjTitle), summary: txt(s.turnSummary), refereeBadge: rc ? rc.badge : '' };
  });
}
export function annal(idx) {
  const list = G().shijiHistory || [];
  const i = idx == null ? list.length - 1 : idx;
  const s = w.TM?.Referee?.PublicHistory?.publicTurn(list[i])||list[i];
  if (!s) return null;
  return {
    idx: i, total: list.length, turn: s.turn, time: txt(s.time), title: txt(s.szjTitle), summary: txt(s.turnSummary), szjSummary: txt(s.szjSummary),
    shilu: txt(s.shilu), shizhengji: txt(s.shizhengji), zhengwen: distinctVol(s.zhengwen, s.shizhengji), houren: distinctVol(s.houren, s.zhengwen, s.shizhengji),
    playerStatus: txt(s.playerStatus), playerInner: txt(s.playerInner),
    personnel: (Array.isArray(s.personnel) ? s.personnel : []).map(lineOf).filter(Boolean),
    edicts: s.edicts && typeof s.edicts === 'object' ? Object.entries(s.edicts).filter(([, v]) => v && typeof v === 'string' && v.trim()).map(([k, v]) => [k, v]) : [],
    edictReports: (Array.isArray(s.edictReports) ? s.edictReports : []).map(lineOf).filter(Boolean),
    suggestions: (Array.isArray(s.suggestions) ? s.suggestions : []).map(lineOf).filter(Boolean),
    refereeCloseout: refereeCloseoutOf(s)
  };
}

// 外间所知（通用一套看邸报、风闻，守所知之律）：禁中之事外间只闻其目。
// 元首案头待决的要务、密奏密议、对元首的陈奏只留题目，sealed 写缘由；问元首「当何以决」的那一句删去。诏令本是颁行天下的，照录。
const INNER = /密奏|密疏|密揭|密议|密谕|密札|密陈|陛下|朕/;
const ASK = /何以决|如何处之|宜如何|当如何|圣裁|宸断/;
const DECREE = /诏|谕|edict|邸报|明发|朝廷粗办/i;
function outerText(type, text, tags) {
  if (/要务/.test(type)) return { text: '', sealed: '廷中待决之事，邸抄只录其目' };
  const isGazette = Array.isArray(tags) && (tags.includes('邸报') || tags.includes('朝廷粗办') || tags.includes('公开'));
  if (!isGazette && !DECREE.test(type) && INNER.test(text)) return { text: '', sealed: '事涉禁中，外间只闻其目' };
  return { text: text.split(/(?<=[。！？])/).filter((s) => !ASK.test(s)).join('').trim(), sealed: '' };
}

// 邸报全卷：编年（GM._chronicle）由新到旧，按日期分；标题取首个【…】，正文去掉标题。系统记账类（paradigm、scenario、system）不列
// outer：外间所知（见上）
export function gazette(limit = 160, { outer = false } = {}) {
  const ts = fn('getTSText');
  const list = (G()._chronicle || []).filter((e) => e && e.text && !/paradigm|scenario|^system/i.test(String(e.type || '')));
  return list.slice(-limit).reverse().map((e) => {
    const text = historicalChronicleText(e);
    const m = text.match(/【([^】]{1,30})】/);
    const tags = Array.isArray(e.tags) ? e.tags : [];
    const body = (m ? text.replace(m[0], '') : text).replace(/^【[^】]{1,12}】/, '').trim();
    return {
      turn: e.turn, date: e.date || (ts && e.turn != null ? String(ts(e.turn)) : ''), type: e.type || '', tags,
      tag: tags.includes('重要') || tags.includes('关键') || /急|变|乱/.test(e.type || '') ? '急' : /要务|议/.test(e.type || '') ? '议' : '闻',
      title: m ? m[1] : '', ...(outer ? outerText(String(e.type || ''), body, tags) : { text: body, sealed: '' })
    };
  });
}

// 侨置：失地之名→原人口、繁荣、失于谁、第几回合，及可作宿主的本方行政区（照内核 openQiaozhiPanel 取法）
export function qiaozhi(name) {
  const g = G();
  const lost = (g._lostTerritories || {})[name];
  if (!lost) return null;
  const node = lost.node || {};
  const ah = g.adminHierarchy;   // 区划只留游戏里那份（GM），剧本库那份只给开局与编辑器（2026-11-15）
  const key = ah ? (ah.player ? 'player' : Object.keys(ah)[0]) : null;
  const divs = key && ah[key] && Array.isArray(ah[key].divisions) ? ah[key].divisions : [];
  return { name, population: Number(node.population) || 0, prosperity: Number(node.prosperity) || 0, lostTo: lost.lostTo || '敌方', turn: lost.turn,
    hosts: divs.map((d) => d && d.name).filter((n) => n && n !== '未定行政区') };
}

// 精力：玩家本人的（GM._energy／_energyMax），召对、批阅、狱中问对等皆耗；各档皆有
export function energy() {
  const g = G();
  const v = Number(g._energy);
  if (!Number.isFinite(v)) return null;
  const max = Number(g._energyMax) > 0 ? Number(g._energyMax) : 100;
  return { value: Math.round(v), max: Math.round(max) };
}

// 风闻：老右栏「风闻情报」与左侧邸报流的同一份汇集（TMPhase8FormalBridge._collectRecentEvents：GM.evtLog——addEB 的唯一落点，
// 成就、继位、里程碑、史事临御案都只播在这里——以及势力动态、回合人物动向、人物经历、承诺、心绪等），回合倒序、最多一百二十条。
// lookback 为回看几回合（999 即全部）；hot 照老面板：题、类、文里有危乱叛灾兵饷腐急警者为「待察」
// outer：外间所知——御案线索（元首案头的时政）、人物承诺（臣下对元首许的事）不列，人物心绪只列本人（self）的；余者照外间所知删封
const HOT = /危|乱|叛|灾|兵|饷|腐|急|警/;
const PALACE_ONLY = /^(御案线索|人物承诺)$/;
export function rumors(lookback = 3, { outer = false, self = '' } = {}) {
  const B = w.TMPhase8FormalBridge;
  if (!B || typeof B._collectRecentEvents !== 'function') return [];
  let rows = [];
  try { rows = B._collectRecentEvents(lookback) || []; } catch (_e) { rows = []; }
  if (outer) rows = rows.filter((r) => !PALACE_ONLY.test(String(r.type || '')) && (r.type !== '人物心绪' || (self && String(r.title || '').startsWith(self))));
  return rows.map((r) => {
    const raw = String(r.text || r.detail || '').trim();
    const title = String(r.title || '').trim();
    const type = String(r.type || '近事');
    const { text, sealed } = outer ? outerText(type, raw) : { text: raw, sealed: '' };
    return { turn: r.turn, time: String(r.time || ''), type, title: title && title !== raw ? title : '', text, sealed,
      meta: (r.meta || []).map(String).filter((x) => x && !/^[a-z_]+$/i.test(x)).slice(0, 3),
      hot: HOT.test(`${title}${r.type || ''}${raw}`) };
  });
}

// 时政（御案时政／案头要事）全账：待决、省览（信息卡，无须拍板）、已决。与老面板 openShizhengTasks 同口径
const SEVERITY = { urgent: '紧急', high: '重要', warn: '警戒', info: '平常' };
export function issueList() {
  const g = G();
  const ts = fn('getTSText');
  const norm = fn('_tmNormIssueChoices');
  const when = (turn, date) => date || (ts ? String(ts(turn || 1)) : `第${turn || 1}回合`);
  return (g.currentIssues || []).filter(Boolean).map((i) => {
    if (norm && Array.isArray(i.choices)) { try { norm(i); } catch (_e) { /* 归一失败照原样显示 */ } }
    const resolved = i.status === 'resolved';
    return {
      id: i.id, title: i.title || '（未详）', description: String(i.description || ''), narrative: i.narrative && i.narrative !== i.description ? String(i.narrative) : '',
      category: i.category || '', severity: SEVERITY[i.severity] || i.severity || '', region: i.affectedRegion || '',
      group: resolved ? 'done' : i._info ? 'info' : 'open', resolving: !!i._resolving,
      raised: when(i.raisedTurn, i.raisedDate), raisedTurn: i.raisedTurn || 1, resolvedOn: resolved && i.resolvedTurn ? when(i.resolvedTurn, i.resolvedDate) : '',
      chars: Array.isArray(i.linkedChars) ? i.linkedChars.slice() : [], factions: Array.isArray(i.linkedFactions) ? i.linkedFactions.slice() : [],
      consequences: i.longTermConsequences && typeof i.longTermConsequences === 'object' ? Object.entries(i.longTermConsequences).map(([k, v]) => [k, String(v)]) : [],
      history: i.historicalNote || '', chosen: i.chosenText || '',
      choices: Array.isArray(i.choices) ? i.choices.map((c, k) => ({ index: k, text: (c && (c.text || c.label)) || `选项${k + 1}`, desc: (c && (c.desc || c.consequence)) || '' })) : [],
      legacyRelief: !!(i.relief && i.relief.version === 1)
    };
  });
}

// 人物（在世），供图志与小立轴
export function characters({ limit = 0 } = {}) {
  const list = (G().chars || []).filter((c) => c && c.alive !== false && !c.dead).map((c) => ({
    id: c.id, name: c.name, title: c.officialTitle || c.title || '', faction: c.faction || '', party: c.party || '',
    portrait: c.portrait || '', age: c.age, location: c.location || '', isPlayer: !!c.isPlayer
  }));
  return limit ? list.slice(0, limit) : list;
}

// 全部变量：剧本所定（剧本 variables 里定义的，取本局运行时值）与推演所生（GM.vars 里剧本没定的）。与老面板 _renderAllVarsBody 同取法，另有三处：
// · 顶栏已列的七项不重出，连内核视同的别名「国库」「腐败」（tm-edict-effects.js CORE）。剧本里这七项写的是开局设定，
//   开局后真数在国库、户口诸账，GM.vars 那份不跟着走：绍宋这里一直是一百万贯，顶栏已是四百万贯
// · 剧本库照开局 _tmStartLoadVars 按 sid 筛；数组与编辑器 {base, other} 两种存法都认（旧档读进来可能是后者）
// · 数与单位分开给，由界面按记数设置写数；单位是英文字母的（作者写的 index 之类）对玩家没有意思，不给
const TOPBAR_VARS = new Set(['帑廪', '国库', '内帑', '户口', '吏治', '腐败', '民心', '皇权', '皇威']);
function varRows(vs) {
  if (Array.isArray(vs)) return vs;
  return vs && typeof vs === 'object' ? [].concat(Array.isArray(vs.base) ? vs.base : [], Array.isArray(vs.other) ? vs.other : []) : [];
}
function varReading(v) {
  if (v == null) return { value: '—', unit: '' };
  if (typeof v !== 'object') return { value: v, unit: '' };
  const inner = v.value !== undefined ? v.value : v.current !== undefined ? v.current : v.amount;
  if (inner === undefined) return { value: v.name ? String(v.name) : '—', unit: '' };
  const r = varReading(inner);
  const unit = v.unit == null || /^[\sA-Za-z_]*$/.test(String(v.unit)) ? '' : String(v.unit);
  return { value: r.value, unit: r.unit || unit };
}
function varHidden(v) {
  return !!(v && typeof v === 'object' && (v.hidden || v.private || v.secret || v.visibility === 'hidden' || v.visibility === 'secret'));
}
function isRefereeMeasureKey(k) {
  const api = w.TM && w.TM.Referee && w.TM.Referee.Measures;
  if (api && typeof api.isMeasureKey === 'function') return api.isMeasureKey(k);
  return typeof k === 'string' && k.startsWith('裁判量·') && k.length > 4;
}
function isRefereeMeasureVar(k, v) {
  if (isRefereeMeasureKey(k)) return true;
  return !!(v && typeof v === 'object' && v.originKind === 'referee-register');
}
function isPublicRefereeMeasure(k, v) {
  if (!isRefereeMeasureKey(k) || !v || typeof v !== 'object' || v.originKind !== 'referee-register') return false;
  const api = w.TM && w.TM.Referee && w.TM.Referee.Measures;
  if (api && typeof api.isPublicVisible === 'function') return api.isPublicVisible(v);
  if (varHidden(v)) return false;
  if (v.visibility !== 'public' || v.sourceVisibility === 'hidden') return false;
  const b = v.publicBasis;
  if (!b || typeof b !== 'object' || !b.kind || !b.ref || !b.label) return false;
  return !!txt(v.publicDescription).trim();
}
function measureOwnerName(g, owner) {
  const raw = txt(owner).trim();
  if (!raw || raw === '全局') return '全局';
  const hit = (Array.isArray(g.facs) ? g.facs : []).find((f) => f && f.id != null && String(f.id) === raw && f.name);
  return hit ? String(hit.name) : raw;
}
export function allVariables() {
  const g = G();
  const live = g.vars || {};
  const defs = varRows(w.P && w.P.variables).filter((v) => v && typeof v === 'object' && v.name && (!v.sid || v.sid === g.sid));
  const descOf = (v) => (v && (v.description || v.desc || v.note || v.summary)) || '';
  const shown = (name) => !TOPBAR_VARS.has(name);
  const scenario = defs.filter((v) => {
    if (!shown(v.name)) return false;
    const liveV = live[v.name];
    if (varHidden(v) || varHidden(liveV)) return false;
    if (isRefereeMeasureVar(v.name, liveV) && !isPublicRefereeMeasure(v.name, liveV)) return false;
    return true;
  }).map((v) => ({
    key: v.name, label: v.displayName || v.label || v.name, desc: descOf(v),
    ...varReading(live[v.name] !== undefined ? live[v.name] : { value: v.value !== undefined ? v.value : v.initial, unit: v.unit })
  }));
  const known = new Set(defs.map((v) => v.name));
  const measures = [];
  const runtime = [];
  Object.keys(live).filter((k) => !known.has(k) && shown(k)).forEach((k) => {
    const v = live[k];
    if (varHidden(v)) return;
    if (isRefereeMeasureVar(k, v)) {
      if (!isPublicRefereeMeasure(k, v)) return;
      const bare = k.startsWith('裁判量·') ? k.slice(4) : k;
      measures.push({
        key: k,
        bare,
        label: bare,
        desc: txt(v.publicDescription).trim(),
        basisLabel: txt(v.publicBasis && v.publicBasis.label).trim(),
        owner: measureOwnerName(g, v.owner),
        min: typeof v.min === 'number' && Number.isFinite(v.min) ? v.min : null,
        max: typeof v.max === 'number' && Number.isFinite(v.max) ? v.max : null,
        createdTurn: typeof v.createdTurn === 'number' && Number.isFinite(v.createdTurn) ? v.createdTurn : null,
        updatedTurn: typeof v.updatedTurn === 'number' && Number.isFinite(v.updatedTurn) ? v.updatedTurn : null,
        ...varReading(v)
      });
    } else {
      runtime.push({ key: k, label: (v && v.displayName) || k, desc: descOf(v), ...varReading(v) });
    }
  });
  const mApi = w.TM && w.TM.Referee && w.TM.Referee.Measures;
  // 裁判自立的册子（名册、清单）：公开了的才列，条目已写成一行行的字
  const lApi = w.TM && w.TM.Referee && w.TM.Referee.Ledgers;
  const ledgers = (lApi ? lApi.listPublic(g) : []).map((l) => ({ ...l, key: l.name, label: l.name, desc: l.description, owner: measureOwnerName(g, l.owner) }));
  const measureCap = mApi && typeof mApi.capOf === 'function' ? mApi.capOf(g, w.P) : 100;
  return { scenario, runtime, measures, measureCap, ledgers };
}

// 人物志（图志册页）：每人一条小传所需——身份、才具、五常、名望、特质、关系、处境。与老人物志卡片同取法（tm-renwu-ui.js）
// 品级：正一品=1、从一品=2 … 从九品=18；解不出为 99
const RANK_RE = /([正从])([一二三四五六七八九])品/;
const rankLevel = (s) => { const m = RANK_RE.exec(String(s || '')); return m ? '一二三四五六七八九'.indexOf(m[2]) * 2 + (m[1] === '正' ? 1 : 2) : 99; };
// 在任者的最高品级：官制上走一遍，按人记下所任职位里最高的品
function postRanks(g) {
  const ohs = w.TM && w.TM.OfficeHolderState;
  const out = new Map();
  if (!ohs || typeof ohs.positions !== 'function') return out;
  try {
    for (const row of ohs.positions(g)) {
      const lv = rankLevel(row.pos.rank);
      if (lv >= 99) continue;
      const label = RANK_RE.exec(row.pos.rank)[0];
      for (const c of ohs.read(g, row.pos).characters) {
        const k = c.id != null ? 'id:' + c.id : 'name:' + c.name;
        const had = out.get(k);
        if (!had || lv < had.level) out.set(k, { level: lv, label, title: row.pos.name || '' });
      }
    }
  } catch (err) {
    console.warn('[newui] 取品级出错', err);
  }
  return out;
}
function rankOf(c, posts) {
  const held = posts && (posts.get('id:' + c.id) || posts.get('name:' + c.name));
  if (held) return { level: held.level, label: held.label };
  const lvFn = fn('getRankLevel');
  let level = 99, label = '';
  if (c.rank) { label = c.rank; if (lvFn) level = lvFn(c.rank); }
  else if ((c.officialTitle || c.title) && lvFn) level = lvFn(c.officialTitle || c.title);
  const H = w.RANK_HIERARCHY;
  if (!label && level < 99 && Array.isArray(H)) { const r = H.find((x) => x.level === level); if (r) label = r.label; }
  return { level, label };
}
function traitsOf(c) {
  const lib = w.TRAIT_LIBRARY || {};
  return (Array.isArray(c.traits) ? c.traits : []).map((t) => {
    const id = typeof t === 'string' ? t : (t && (t.id || t.name)) || '';
    const def = lib[id];
    const sum = def && def.effects ? Object.values(def.effects).reduce((a, v) => a + (Number(v) || 0), 0) : 0;
    // 特质库里没有的英文 id（剧本写了库里未收的特质）不列；「shanzhou_守」这种前头带代号的只留中文
    return { id, name: (def && def.name) || (/^[A-Za-z][A-Za-z0-9_\-]*$/.test(id) ? '' : id.replace(/^[A-Za-z0-9_\-]+_(?=[\u4e00-\u9fff])/, '')), tone: sum >= 3 ? 'pos' : sum <= -3 ? 'neg' : 'neu' };
  }).filter((t) => t.name);
}
function relationsOf(c, limit = 6) {
  const out = [];
  for (const [other, rels] of Object.entries(c._relationships || {})) {
    for (const r of rels || []) out.push({ name: other, type: r.type || 'friend', strength: Number(r.strength) || 0 });
  }
  return out.sort((a, b) => Math.abs(b.strength) - Math.abs(a.strength)).slice(0, limit)
    .map((r) => ({ ...r, tone: r.type === 'foe' || r.type === 'rival' || r.type === 'enemy' || r.strength < -30 ? 'foe' : r.type === 'spouse' || r.type === 'lover' ? 'spouse' : 'friend' }));
}
// 同地之人：与某地视为同地者（内核 _isSameLocation：取地名首段查别名，同城、同宫室都算——谒见可登门的那一圈），按品秩由高到低
export function nearby(location, { except = '' } = {}) {
  const same = fn('_isSameLocation');
  if (!location || !same) return [];
  return people().filter((c) => c.name !== except && c.location && same(c.location, location)).sort((a, b) => a.rank.level - b.rank.level);
}

// 名册缓存：仅在 game.boot() 挂好总线失效回调后启用（单测直调 select.people 不受影响）。
// 人物窗、志窗、寻人、势力窗同回合内接连读名册时复用同一份结果，返回浅拷贝防调用方 sort 改脏缓存。
let peopleCacheArmed = false;
let peopleCache = null;
export function invalidatePeopleCache() { peopleCache = null; }
export function armPeopleCache(subscribe) {
  if (peopleCacheArmed) return;
  peopleCacheArmed = true;
  if (typeof subscribe === 'function') subscribe(invalidatePeopleCache);
}

export function people({ dead = false } = {}) {
  const g = G();
  const turn = num(g.turn, 1);
  const here = fn('_getPlayerLocation') ? fn('_getPlayerLocation')() : g._capital || '京城';
  const chars = g.chars || [];
  const loadGen = w._tmLoadGen || 0;
  if (peopleCacheArmed && peopleCache && peopleCache.g === g && peopleCache.turn === turn
      && peopleCache.len === chars.length && peopleCache.here === here && peopleCache.loadGen === loadGen) {
    return (dead ? peopleCache.all : peopleCache.alive).slice();
  }
  const same = fn('_isSameLocation');
  // 判后妃的玩家名单整份名册只取一回（内核逐人现取要扫全体人物，几千人就是几百万次；见 tm-utils _tmPlayerConsortNames）
  const consortOf = fn('_tmIsPlayerConsort');
  const consortNames = consortOf && fn('_tmPlayerConsortNames') ? fn('_tmPlayerConsortNames')() : null;
  const consort = consortOf && ((c) => consortOf(c, consortNames || undefined));
  const newJoin = fn('turnsForMonths') ? fn('turnsForMonths')(5) : 5;
  const posts = postRanks(g);
  const list = chars.filter((c) => c && (peopleCacheArmed || dead || c.alive !== false)).map((c) => {
    const states = [];
    if (c._imprisoned || c.imprisoned) states.push('诏狱');
    if (c._exiled || c.exiled) states.push('流放');
    if (c._fled || c._missing) states.push('逃亡');
    if (c._mourning) states.push('丁忧');
    if (c._retired) states.push('致仕');
    if ((c.stress || 0) > 70) states.push('重压');
    if (c._travelTo) states.push(c._travelAssignPost || /赴任/.test(String(c._travelReason || '')) ? '赴任' : '在途');
    if (c._scheming) states.push('密谋');
    if (c.joinTurn && turn - c.joinTurn < newJoin) states.push('新晋');
    else if (c.age >= 60) states.push('老成');
    const wc = c.wuchang || {};
    const isConsort = (() => { try { return consort ? !!consort(c) : c.spouse === true; } catch (_e) { return false; } })();
    return {
      id: c.id, name: c.name || '', zi: c.zi || c.courtesy || '', hao: c.haoName || '', age: c.age || null, gender: c.gender || '',
      office: c.officialTitle || c.title || c.role || c.occupation || (isConsort ? '后宫' : '布衣'), rank: rankOf(c, posts),
      faction: c.faction || '', party: c.party || '', partyRank: c.partyRank || '', family: typeof c.family === 'string' ? c.family : (c.family && c.family.name) || '',   // 内核有时把 family 升级成对象
      portrait: c.portrait || '', location: c.location || '', travelTo: (typeof c._travelTo === 'string' ? c._travelTo : (c._travelTo && c._travelTo.toLocation)) || '',
      away: !!(c.location && same && !same(c.location, here)), alive: c.alive !== false, dead: c.alive === false,
      deathReason: c.deathReason || '', isPlayer: !!c.isPlayer, consort: isConsort, states,
      loyalty: Math.round(num(c.loyalty, 50)), ambition: Math.round(num(c.ambition, 50)),
      stats: [['智', num(c.intelligence)], ['政', num(c.administration)], ['军', num(c.military)], ['交', num(c.diplomacy)], ['魅', num(c.charisma)], ['勇', num(c.valor)]],
      wuchang: ['仁', '义', '礼', '智', '信'].map((k) => [k, wc[k] != null ? num(wc[k]) : null]),
      // 名望、贤能的真源在 resources（fame 可负、virtueMerit 分六阶）；mingwang、reputation 是旧字段，剧本里恒空
      fame: c.resources && c.resources.fame != null ? Math.round(num(c.resources.fame)) : c.mingwang != null ? Math.round(num(c.mingwang)) : null,
      merit: c.resources && c.resources.virtueMerit != null ? Math.round(num(c.resources.virtueMerit)) : null, integrity: c.integrity != null ? Math.round(num(c.integrity)) : null,
      traits: traitsOf(c), relations: relationsOf(c),
      personality: c.personality || '', goal: c.personalGoal || '', bio: String(c.bio || ''), appearance: c.appearance || ''
    };
  });
  if (peopleCacheArmed) {
    const alive = list.filter((x) => x.alive);
    peopleCache = { g, turn, len: chars.length, here, loadGen, all: list, alive };
    return (dead ? list : alive).slice();
  }
  return list;
}

// ---------- 舆图的看法：势力之外六种按地块打分着色（取老舆图 phase8-formal-map 的同一套计分与分档） ----------
// mode：mood 民情、classPressure 阶层、tax 财赋、army 军务、office 官守、yizheng 役政。
// 有几种逐块算要近一秒，分批让出主线程；同一回合内按看法缓存
const LAYER_NOTE = { mood: '按民情冷暖着色', classPressure: '按阶层民心着色', tax: '按财赋盈欠着色', army: '按军务缓急着色', office: '按官守清浊着色', yizheng: '按役政轻重着色' };
const layerCache = new Map();
export async function mapLayer(mode) {
  const parts = w.TMPhase8FormalBridge && w.TMPhase8FormalBridge.__p8MapParts;
  if (!parts || typeof parts.modeScore !== 'function' || typeof parts.gradeOf !== 'function') return null;
  const g = G();
  const stamp = `${g.sid || ''}@${g._campaignId || ''}@${g.turn || 0}@${w._tmLoadGen || 0}`;
  const key = `${mode}@${stamp}`;
  if (layerCache.has(key)) return layerCache.get(key);
  const map = typeof parts.getMapData === 'function' ? parts.getMapData() : null;
  const regions = (map && map.regions) || [];
  const byId = {};
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    let score = null;
    try { score = parts.modeScore(r, mode); } catch (_e) { score = null; }
    const gr = parts.gradeOf(mode, score);
    byId[r.id] = { score: score === '' ? null : score, color: gr ? gr.color : null, mark: gr ? gr.mark : '' };
    if (i % 40 === 39) await new Promise((res) => setTimeout(res, 0));
  }
  const band = (parts.GRADE_BANDS || {})[mode];
  const out = {
    mode, note: LAYER_NOTE[mode] || '', byId,
    legend: band ? band.bands.map(([, , color, mark]) => ({ color, mark })).concat(band.nullMark ? [{ color: band.nullColor, mark: band.nullMark }] : []) : []
  };
  for (const k of layerCache.keys()) if (!k.endsWith(`@${stamp}`)) layerCache.delete(k);
  layerCache.set(key, out);
  return out;
}

// ---------- 舆图聚落：各府州治所画几等城郭（定档在 model/settlement.js）要的数 ----------
// 户口、繁荣、商贸不受奏报失真遮盖（方志里照列真数；遮的是丁口、民心、吏治），外地方志也只给等第——城郭的档本就是等第，各处照画。
// 营造也不遮（方志营造志外地照列）。返回 { 府州 id: { prosperity, commerce, mouths, damage, kind, terrain, factionType, dejure, regionType, divisionType, name, year,
// buildings: [{ name, category, status }] } }。
// 全图读一遍约六百毫秒（天启三百余块），分批让出主线程；同一回合内缓存
const settleCache = new Map();
export async function settlements() {
  const parts = w.TMPhase8FormalBridge && w.TMPhase8FormalBridge.__p8MapParts;
  if (!parts || typeof parts.regionBundle !== 'function' || typeof parts.getMapData !== 'function') return null;
  const g = G();
  const key = `${g.sid || ''}@${g._campaignId || ''}@${g.turn || 0}@${w._tmLoadGen || 0}`;
  if (settleCache.has(key)) return settleCache.get(key);
  const map = parts.getMapData();
  const regions = (map && map.regions) || [];
  const facs = (g.facs || []).filter(Boolean);
  const facType = (r) => {
    const k = parts.ownerKey ? String(parts.ownerKey(r) || '') : '', n = parts.ownerName ? String(parts.ownerName(r) || '') : '';
    const f = facs.find((x) => String(x.id || x.name) === k || (n && x.name === n));
    return f ? String(f.type || f.factionType || '') : '';
  };
  // 定地域（城郭照哪里的样子画，model/settlement.js cultureOf）：法理所属、政区类别各块自带；年份全图一个（日本以安土城为界分有没有天守）。
  // 有的势力（天启的日本、大越）区划树里同一块记两份：prefectures 平列只有名与类别，children 树里那份才带法理所属、政区类别；
  // 舆图取到的若是平列那份，按 id 找带全的那份
  const year = Number(date().year) || Number((w.P && w.P.time && w.P.time.year) || 0);
  const fullDiv = new Map();
  (function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 12) return;
    if (Array.isArray(o)) { o.forEach((x) => walk(x, depth + 1)); return; }
    if (o.id && (o.dejureOwner || o.regionType) && !fullDiv.has(String(o.id))) fullDiv.set(String(o.id), o);
    for (const kk of ['divisions', 'children', 'prefectures']) if (o[kk]) walk(o[kk], depth + 1);
  })(Object.values(g.adminHierarchy || {}), 0);
  const divOf = (live) => (live && !live.dejureOwner && !live.regionType && live.id != null && fullDiv.get(String(live.id))) || live;
  // 营造（画地标用）：在册建筑一回合只取一次，按所在府州名分好——内核 getAllBuildingsCompat 每调一回要走一遍整棵区划树。
  // 一处府州的建筑照方志营造志（fangzhi.js worksOf）的取法：区划自己的 buildings 在前，再按区划名、府州名、全名找，按「所在|类型或名」去重
  const byPlace = new Map();
  if (typeof w.getAllBuildingsCompat === 'function') {
    try {
      for (const bld of w.getAllBuildingsCompat() || []) {
        const t = bld && String(bld.territory || bld._territory || '');
        if (!t) continue;
        if (!byPlace.has(t)) byPlace.set(t, []);
        byPlace.get(t).push(bld);
      }
    } catch (_e) { /* 无工籍：各处不画地标，城郭照画 */ }
  }
  const bw = w.TM && w.TM.BuildingWorks;
  const worksAt = (r, live) => {
    const divName = String((live && live.name) || r.name || '');
    const seen = new Set(), list = [];
    const add = (bld) => {
      if (!bld) return;
      const k = `${bld.territory || bld._territory || divName}|${bld.type || bld.name}`;
      if (seen.has(k)) return;
      seen.add(k);
      const td = bw && bw.typeDefFor ? bw.typeDefFor(bld.name, w.P || {}) : null;
      list.push({ name: String(bld.name || bld.type || ''), category: String((td && td.category) || bld.category || ''), status: String(bld.status || '') });
    };
    if (live && Array.isArray(live.buildings)) live.buildings.forEach(add);
    [...new Set([divName, r.name, r.title, r.officialName].filter(Boolean).map(String))].forEach((nm) => (byPlace.get(nm) || []).forEach(add));
    return list;
  };
  const out = {};
  const readOne = (r) => {
    try {
      const b = parts.regionBundle(r);
      const d = b.data || {}, eb = d.economyBase || {}, live = b.liveDivision || null;
      const der = live && live._disasterEconomyReduce;
      out[r.id] = {
        prosperity: Number(d.prosperity), commerce: Number(eb.commerceVolume),
        mouths: Number(d.population != null && d.population !== '' ? d.population : b.pop && b.pop.mouths),
        damage: der ? Math.max(Number(der.farmland) || 0, Number(der.commerceVolume) || 0) : 0,
        kind: String(parts.regionLevel ? parts.regionLevel(r) || '' : '').split(' · ')[0],
        terrain: String(d.terrain || r.terrain || ''), factionType: facType(r),
        dejure: String((divOf(live) && divOf(live).dejureOwner) || ''), regionType: String((divOf(live) && divOf(live).regionType) || ''),
        divisionType: String((live && live.divisionType) || ''), name: String((live && live.name) || r.name || ''), year,
        buildings: worksAt(r, live)
      };
    } catch (_e) { /* 这一块读不到就不给分档，舆图照旧画府城 */ }
  };
  // 一批批读，批与批之间让出主线程。批内套内核的开册渲染批次（withRenderBatch，通志一道各州也这样读）：
  // 同一块地的 regionBundle（regionLevel 里还要再取一回）、全图军队索引、户籍叶子分组一批只算一次——不套时一块要八毫秒上下
  const batch = typeof parts.withRenderBatch === 'function' ? parts.withRenderBatch : (f) => f();
  for (let i0 = 0; i0 < regions.length; i0 += 24) {
    batch(() => { for (let i = i0; i < Math.min(regions.length, i0 + 24); i++) readOne(regions[i]); });
    await new Promise((res) => setTimeout(res, 0));
  }
  for (const k of settleCache.keys()) if (k !== key) settleCache.delete(k);
  settleCache.set(key, out);
  return out;
}

// ---------- 舆图府州：剧本地图坐标 → 舆图世界坐标（用内核山河境的同一套投影） ----------
export function mapRegions() {
  const g = G();
  const P = w.P || {};
  const sheet = regionsOf((typeof w.peekMapSource === 'function' && w.peekMapSource()) || g.mapData || g.map || P.mapData || P.map);
  // 主势力（玩家所属）：舆图上着缃黄（politics.js REALM_INKS[0]），不只天启的明朝廷
  const pi = { ...(P.playerInfo || {}), ...(g.playerInfo || {}) };
  return sheet && { ...sheet, primary: pi.factionName || '' };
}

// 一张剧本地图 → { mapId, regions, factions }；没有府州、没有经纬的给 null
export function regionsOf(map) {
  if (!map || !Array.isArray(map.regions) || !map.regions.length) return null;
  const rt = w.TMShanheRuntime;
  const prof = rt && typeof rt.projection === 'function' ? (() => { try { return rt.projection(map); } catch (err) { console.warn('[newui] 地图投影不可用', err); return null; } })() : null;
  if (!prof) return null;
  const m = prof.world;                         // DOMMatrix：地图坐标 → 世界坐标
  const toWorld = (p) => {
    const q = Array.isArray(p) ? { x: p[0], y: p[1] } : p;
    const r = m.transformPoint(new DOMPoint(q.x, q.y));
    return [Math.round(r.x * 100) / 100, Math.round(r.y * 100) / 100];
  };
  // 主环：points（剧本给的主块外廓）；全部环：geometry（多块的府州——建州三卫连着辉发乌拉故地、沿海带岛的、
  // 绍宋晚唐带飞地与湖心的——只取主环就漏掉其余各块，图上成了无主的窟窿）
  const ringOf = (r) => {
    if (Array.isArray(r.points) && r.points.length >= 3) return r.points;
    const geo = r.geometry;
    if (geo && geo.type === 'Polygon' && geo.coordinates && geo.coordinates[0]) return geo.coordinates[0];
    if (geo && geo.type === 'MultiPolygon' && geo.coordinates && geo.coordinates[0]) return geo.coordinates[0][0];
    return null;
  };
  const allRings = (r) => {
    const geo = r.geometry;
    const list = geo && Array.isArray(geo.coordinates)
      ? (geo.type === 'Polygon' ? geo.coordinates : geo.type === 'MultiPolygon' ? geo.coordinates.flat() : [])
      : [];
    return list.filter((ring) => Array.isArray(ring) && ring.length >= 3);
  };
  const factions = {};
  const ownerOf = (r) => r.factionId || r.owner || '';
  const facInfo = map.factions || {};
  const regions = [];
  // 上级：府州的 parentId 多半就是所属省道（circuitId），那已在省道名里；真有上级府州的才取其名（不露内部 id）
  const nameById = new Map(map.regions.map((x) => [x.id, x.name]));
  // 四邻：剧本按编号记（天启、绍宋），也有按名记的（晚唐「凤翔府」「华州」），一律换成编号（别家之军的所知之律按此数程）
  const idSet = new Set(map.regions.map((x) => String(x.id)));
  const idByName = new Map(map.regions.filter((x) => x && x.name).map((x) => [String(x.name), String(x.id)]));
  const neighborsOf = (r) => (Array.isArray(r.neighbors) ? r.neighbors : []).map((x) => {
    const v = String(x && typeof x === 'object' ? x.id || x.target || '' : x == null ? '' : x);
    return idSet.has(v) ? v : idByName.get(v) || '';
  }).filter(Boolean);
  for (const r of map.regions) {
    const ring = ringOf(r);
    if (!ring || ring.length < 3) continue;
    const fid = ownerOf(r);
    if (fid && !factions[fid]) {
      const f = facInfo[fid] || {};
      factions[fid] = { name: f.name || r.factionName || r.ownerName || fid, color: f.color || r.factionColor || r.color || '#999999', short: f.shortName || f.short || '' };
    }
    const center = r.referenceSeat || r.center || r.centroid;
    const rings = allRings(r);
    regions.push({
      id: r.id, name: r.name || '', circuit: r.circuitName || '', faction: fid, terrain: r.terrain || '', neighbors: neighborsOf(r),
      parent: r.parentName || (r.parentId && r.parentId !== r.circuitId ? nameById.get(r.parentId) || '' : ''),
      poly: ring.map(toWorld), center: center ? toWorld(center) : toWorld(ring[0]),
      ...(rings.length > 1 ? { rings: rings.map((x) => x.map(toWorld)) } : {})
    });
  }
  return { mapId: map.id, regions, factions };
}

// 舆图上的京城与省会（名）。省会：行政区划树里各省（区划根下一级）的首府 capitalChildId。
// 京城：每个势力一组候选名，前面是势力 capital 字段拆出的各段（「沈阳（盛京·……）」拆成沈阳、盛京……），
// 末一个是其区划第一省的首府（剧本 capital 写成「北京·紫禁城」这类对不上府州名时，靠它落到顺天府）。由舆图那边取第一个对得上的
export function mapSeats() {
  const g = G();
  const P = w.P || {};
  const pi = { ...(P.playerInfo || {}), ...(g.playerInfo || {}) };
  const kids = (n) => [].concat(n.prefectures || [], n.children || [], n.divisions || []).filter((x) => x && typeof x === 'object');
  const capOf = (n) => { const id = n && n.capitalChildId; const c = id ? kids(n).find((x) => String(x.id) === String(id)) : null; return c && c.name ? String(c.name) : ''; };
  const segs = (t) => String(t || '').split(/[·・（）()\/\s，,、]+/).filter((x) => x && /[一-鿿]/.test(x) && !/^今/.test(x));
  const seats = new Set(), capitals = [];
  const roots = g.adminHierarchy || {};
  const facs = g.facs || [];
  for (const k of Object.keys(roots)) {
    const root = roots[k];
    if (!root || typeof root !== 'object') continue;
    const provs = kids(root);
    for (const prov of provs) { const c = capOf(prov); if (c) seats.add(c); }
    const fid = root.factionId || (k === 'player' ? pi.factionId : k);
    const f = facs.find((x) => x && (x.id === fid || x.name === root.factionName)) || null;
    const alts = [...segs(f && f.capital), ...(k === 'player' ? segs(pi.capital) : []), capOf(provs[0])].filter(Boolean);
    if (alts.length) capitals.push(alts);
  }
  return { capitals, seats: [...seats] };
}

// 告示：内核的通知史（NotificationSystem 留最近五十条——急报、驻留提示、提示条），新的在前。
// 新前端把驻留提示改成数秒即逝的纸签、急报收卷即去，错过了可在邸报全卷「告示」页翻回
export function notices() {
  const ns = w.NotificationSystem;
  let list = [];
  try { list = ns && typeof ns.getHistory === 'function' ? ns.getHistory() || [] : []; } catch (_e) { list = []; }
  return list.slice().reverse().filter((x) => x && x.msg).map((x) => {
    return { level: x.level === 'urgent' ? 'urgent' : x.level === 'persist' ? 'persist' : 'flash', text: String(x.msg), turn: num(x.turn) };
  });
}

// 本人年谱（换3）：非元首视角推演所记（严格经内核限知过滤，只含传到本人处与亲历之事）
export function personalAnnals(charRef = null) {
  const g = G();
  const pi = w.TM && w.TM.PerspectiveInfer;
  let rows;
  if (pi && typeof pi.getPersonalAnnals === 'function') rows = pi.getPersonalAnnals(g, charRef);
  else {
    const store = g._personalAnnals && typeof g._personalAnnals === 'object' ? g._personalAnnals : null;
    const key = charRef && typeof charRef === 'object' ? String(charRef.id || '') : String(charRef || g.playerCharacterId || '');
    rows = store && key && Array.isArray(store[key]) ? store[key].slice() : [];
  }
  return (rows || []).map((a) => (a && typeof a === 'object' && a.refereeCloseout ? { ...a, refereeCloseout: refereeCloseoutOf(a) } : a));
}

// 朝廷粗办回执（换3）：玩家非元首时由 AI 元首在中枢处置题奏、明发邸报的回执记录
export function courtCoarseReceipts(limit = 40) {
  const g = G();
  const pi = w.TM && w.TM.PerspectiveInfer;
  if (pi && typeof pi.getCourtCoarseReceipts === 'function') return pi.getCourtCoarseReceipts(g, limit);
  const list = Array.isArray(g._courtCoarseReceipts) ? g._courtCoarseReceipts : [];
  return limit > 0 ? list.slice(-limit) : list.slice();
}
