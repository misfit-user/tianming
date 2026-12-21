// 书札（「书」一渠道）：远方人物名册、往来书札、截获密函、驿路告急、拟稿与遣使、信上诸动作。
// 往来书札都在 GM.letters（tm-hongyan-office.js）；遣使走内核 sendLetter 的参数接缝（不读老面板的输入框），
// 信上动作（追回、改用密旨、重发、存疑、遣使核实、摘入、标记）直接调老面板同名函数——它们不读 DOM。
// 名册不照老面板的地名正则分组（那套只认得明代地名），改按人物所在地的上级区划分；外方人物按所属势力分。
import { turnTag, num } from '../core/numerals.js';
const w = window;
const G = () => w.GM || {};
const fn = (name) => (typeof w[name] === 'function' ? w[name] : null);
const dict = (name) => (w[name] && typeof w[name] === 'object' ? w[name] : {});

export const URGENCY = [['normal', '驿递', '日行五十里'], ['urgent', '加急', '日行三百里'], ['extreme', '八百里加急', '日行八百里']];
export const SEND_MODES = [['multi_courier', '多路信使', '数路并发，截获者难尽'], ['secret_agent', '密使', '不走驿站，慢而稳']];

const label = (table, key) => (dict(table)[key] || {}).label || '';
export function typeLabel(key) { return label('LETTER_TYPES', key) || '书札'; }
export function ciphers() {
  return Object.entries(dict('LETTER_CIPHERS')).map(([key, c]) => ({ key, label: c.label || key, note: c.desc || '' }));
}
// 文书种类：只列身份档许可的几种（keys），名目取内核字典
export function types(keys) {
  const T = dict('LETTER_TYPES');
  return keys.filter((k) => T[k]).map((k) => {
    const t = T[k];
    const token = typeof t.needsToken === 'string' ? t.needsToken : '';
    return { key: k, label: t.label || k, formal: !!t.formal, token, tokenLabel: token ? label('LETTER_TOKENS', token) : '', tokenHeld: token ? holds(token) : true };
  });
}
function holds(token) {
  const name = label('LETTER_TOKENS', token);
  return (G().items || []).some((it) => it && (it.type === token || it.name === name));
}

// ---------- 名册 ----------
const capital = () => G()._capital || '京城';
const same = (a, b) => { const f = fn('_isSameLocation'); return f ? !!f(a, b) : a === b; };
// 近在身边：与玩家同地，不是在京。绍宋开局玩家在亳州，行在的臣子正该写信（内核 sendLetter 同样按它剔人）
const herePlace = () => { const f = fn('_ltHerePlace'); return (f && f()) || capital(); };
const isNear = (c, here = herePlace()) => !c.location || same(c.location, here);
function player(g) {
  const pc = w.TM && w.TM.Player && typeof w.TM.Player.getCharacter === 'function' ? w.TM.Player.getCharacter(g) : null;
  return pc || (g.chars || []).find((c) => c && c.isPlayer) || null;
}
// 人物该归哪一片：地图块的简称（circuitName，如「广东」）优先，其次区划树的顶层名（省、路、道……）；
// 没绑地图块的，按所在地的地名去区划名里找（长名先配）。按剧本与读档代次缓存
let placeCache = { key: '', byRegion: null, names: null };
function places() {
  const g = G();
  const key = `${g.sid || ''}@${g._campaignId || ''}@${w._tmLoadGen || 0}`;
  if (placeCache.key === key && placeCache.byRegion) return placeCache;
  const circuit = new Map();                       // 地图块 id → 简称
  const map = (typeof w.peekMapSource === 'function' && w.peekMapSource()) || g.mapData || (w.P && (w.P.mapData || w.P.map)) || null;
  for (const r of (map && map.regions) || []) if (r && r.id && r.circuitName) circuit.set(String(r.id), r.circuitName);
  // 区划树：每个节点记下顶层名；顶层若有地图块能给出简称，就用简称
  const ah = g.adminHierarchy || {};
  const nodes = [];
  const short = new Map();
  const walk = (list, top) => {
    for (const d of list || []) {
      if (!d) continue;
      const t = top || d.name || '';
      const ids = [d.id, d.mapRegionId, ...(Array.isArray(d.mappedRegions) ? d.mappedRegions : [])].filter(Boolean).map(String);
      for (const id of ids) if (circuit.has(id) && !short.has(t)) short.set(t, circuit.get(id));
      nodes.push([ids, d.name || '', t]);
      walk(d.children || d.divisions, t);
    }
  };
  for (const k of Object.keys(ah)) walk(ah[k] && ah[k].divisions, '');
  const byRegion = new Map(circuit);
  const names = [];
  for (const [ids, name, t] of nodes) {
    const label = short.get(t) || t;
    for (const id of ids) if (!byRegion.has(id)) byRegion.set(id, label);
    const bare = name.replace(/(府|州|县|厅|卫|所|司|道|路|军)$/, '');
    if (bare.length >= 2) names.push([bare, label]);
  }
  names.sort((x, y) => y[0].length - x[0].length);
  placeCache = { key, byRegion, names };
  return placeCache;
}
function placeOf(c) {
  const P = places();
  const hit = P.byRegion.get(String(c.mapRegionId || c.regionId || ''));
  if (hit) return hit;
  const loc = String(c.location || '');
  const m = loc ? P.names.find(([n]) => loc.includes(n)) : null;
  return m ? m[1] : '';
}
// 驿路告急：内核记在 GM._routeDisruptions，未平者
export function routeAlerts() {
  return (G()._routeDisruptions || []).filter((d) => d && !d.resolved).map((d) => ({ route: d.route || [d.from, d.to].filter(Boolean).join('—'), reason: d.reason || '' }));
}
const routeBlocked = (loc) => { const f = fn('_ltIsRouteBlocked'); return f ? !!f(herePlace(), loc) : false; };
const lateTurns = () => { const f = fn('_hyTurnsForMonths'); return f ? f(1) : 1; };

// 名册、各摞、往来、直达与已读共用一次按当前人物判定的收发方向，不能只在新到列表遮住私信。
function* correspondence(g = G()) {
  const classify = fn('_ltPlayerRoute');
  if (!classify) return;
  const route = classify(g);
  for (const l of g.letters || []) {
    const dir = route(l);
    if (!dir) continue;
    if (dir === 'in' && (['blocked', 'intercepted', 'intercepted_forging', 'recalled', 'undelivered'].includes(l.status) || l._deliveryOutcome === 'recipient_unavailable')) continue;
    yield { l, out: dir === 'out' };
  }
}
function byId(id) {
  for (const row of correspondence()) if (row.l.id === id) return row;
  return null;
}

// 远方人物：在世、非玩家、不在京（在京者内核会剔除，宜召对面陈）；附各人的未读、来函、在途、失踪之数
export function contacts() {
  const g = G();
  const me = player(g);
  const myFaction = me ? me.faction : '';
  const here = herePlace();
  const late = lateTurns();
  const cntById = Object.create(null);
  const cntByName = Object.create(null);
  const bump = (map, key) => map[key] || (map[key] = { unread: 0, fresh: 0, transit: 0, lost: 0 });
  for (const { l, out } of correspondence(g)) {
    if (l.from && !out && !l._playerRead && l.status !== 'traveling' && l._deliveryOutcome !== 'recipient_unavailable') {
      const c = l.fromId ? bump(cntById, String(l.fromId)) : bump(cntByName, l.from);
      c.unread++; c.fresh++;
    }
    if (l.to && out) {
      const c = l.toId ? bump(cntById, String(l.toId)) : bump(cntByName, l.to);
      if (replyNew(l)) c.fresh++;
      if (l.status === 'traveling' || l.status === 'replying') c.transit++;
      if (l.status === 'intercepted' || (l.status === 'traveling' && g.turn > l.deliveryTurn + late)) c.lost++;
    }
  }
  const out = [];
  for (const c of g.chars || []) {
    if (!c || c.alive === false || c.dead === true || c.isPlayer || !c.name) continue;
    if (isNear(c, here) && !c._travelTo) continue;
    const foreign = !!(myFaction && c.faction && c.faction !== myFaction);
    const region = foreign ? c.faction : placeOf(c);
    const travel = c._travelTo ? (typeof c._travelTo === 'string' ? c._travelTo : c._travelTo.toLocation || '') : '';
    const byIdCnt = c.id != null ? cntById[String(c.id)] : null;
    const byNameCnt = cntByName[c.name] || null;
    const counts = {
      unread: (byIdCnt ? byIdCnt.unread : 0) + (byNameCnt ? byNameCnt.unread : 0),
      fresh: (byIdCnt ? byIdCnt.fresh : 0) + (byNameCnt ? byNameCnt.fresh : 0),
      transit: (byIdCnt ? byIdCnt.transit : 0) + (byNameCnt ? byNameCnt.transit : 0),
      lost: (byIdCnt ? byIdCnt.lost : 0) + (byNameCnt ? byNameCnt.lost : 0)
    };
    out.push({
      id: c.id, name: c.name, title: c.officialTitle || c.title || c.role || '', location: c.location || '', portrait: c.portrait || '',
      group: region || (foreign ? '外方' : '四方'), foreign, travel, travelDays: c._travelRemainingDays > 0 ? c._travelRemainingDays : 0,
      blocked: routeBlocked(c.location), ...counts
    });
  }
  return out;
}
// 密使人选：在京、在世、非玩家
export function agents() {
  const here = herePlace();
  return (G().chars || []).filter((c) => c && c.alive !== false && !c.isPlayer && isNear(c, here))
    .map((c) => ({ name: c.name, title: c.officialTitle || c.title || '' }));
}

// 一个写过信的人：有稳定 id 时优先按 id 精确匹配（防同名人物串人）；回了京、故去的不在名册，信照样要读得到
export function person(name, id) {
  const wantId = id != null && String(id).trim() ? String(id).trim() : '';
  const all = contacts();
  const hit = wantId
    ? all.find((c) => c.id != null && String(c.id) === wantId)
    : all.find((c) => c.name === name);
  if (hit) return hit;
  const chars = G().chars || [];
  const c = wantId
    ? chars.find((x) => x && x.id != null && String(x.id) === wantId)
    : chars.find((x) => x && x.name === name);
  return { id: c ? c.id : wantId, name: (c && c.name) || name, title: c ? c.officialTitle || c.title || c.role || '' : '', location: c ? c.location || '' : '', portrait: c ? c.portrait || '' : '',
    group: '', foreign: false, travel: '', travelDays: 0, blocked: false, unread: 0, fresh: 0, transit: 0, lost: 0, away: !c ? 'unknown' : c.alive === false || c.dead === true ? 'dead' : 'near' };
}

// ---------- 往来书札 ----------
const URG = Object.fromEntries(URGENCY.map(([k, l]) => [k, l]));
const dateOf = (turn) => { const f = fn('getTSText'); return f && turn != null ? f(turn) : turnTag(turn); };
// 日子：内核的到达、回书都按累计天数算，旧档只有回合数的按回合折
const today = () => { const f = fn('getCurrentGameDay'); return f ? f() : 0; };
const perTurn = () => { const f = fn('_getDaysPerTurn'); return f ? f() : 30; };
const dayOf = (own, turn) => (typeof own === 'number' ? own : typeof turn === 'number' ? (turn - 1) * perTurn() : null);
// 回书到了：同老面板显示回书的条件。内核只记来函已读、不记回书，这里记在信上（_replySeen）；
// 旧档第一次读到时以当时回合为界，免得从前的回书全算成新到
const replyIn = (l) => !!l.reply && (l.status === 'returned' || l.status === 'intercepted_forging');
function replyNew(l) {
  if (!replyIn(l) || l._replySeen || l._replyRead) return false;
  const g = G();
  if (typeof g._ltReplyBaseTurn !== 'number') g._ltReplyBaseTurn = g.turn || 0;
  return (typeof l.replyTurn === 'number' ? l.replyTurn : g.turn || 0) >= g._ltReplyBaseTurn;
}
// 内核的状态字带警示符、阿拉伯数字；界面上一律写成本作的数字
const plain = (s) => String(s || '').replace(/⚠\s*/g, '').replace(/\s*(\d+)\s*/g, (_m, d) => num(Number(d)));
const snippet = (s) => String(s || '').replace(/\s+/g, '').slice(0, 40);
// 还要多久：在途一行写这个（内核的状态字带日期，太长）
function etaOf(l) {
  if (l.status === 'traveling') {
    if (l._recallSent) return '追回信使已派出';
    const at = dayOf(l._deliveryDay, l.deliveryTurn);
    if (at == null) return '信使在途';
    const d = Math.ceil(at - today());
    return d < 0 ? `逾期${num(-d)}日` : d === 0 ? '即将送达' : `约${num(d)}日后送达`;
  }
  if (l.status === 'replying') {
    const at = dayOf(l._replyDay, l.replyTurn);
    if (at == null) return '回函在途';
    const d = Math.ceil(at - today());
    return d <= 0 ? '回函将至' : `回函约${num(d)}日后到`;
  }
  return '';
}
const isReplyCandidate = ({l,out}) => !out && (l.status === 'returned' || l.status === 'delivered') &&
  (!!l._npcInitiated || l._courierMode === 'authentic' || !!l._courierPhase) &&
  l._deliveryOutcome !== 'recipient_unavailable' &&
  !l._playerReplied && !l._repliedByLetterId && !l._replyLetterId && !l._replyDeclined && !l._localActivity;
export function isAuthentic() {
  return !!(w.TM && w.TM.CourierLetters && typeof w.TM.CourierLetters.isAuthenticMode === 'function' && w.TM.CourierLetters.isAuthenticMode(G(), w.P, null));
}
function blockedReplies(rows) {
  const ledger = w.TM?.NPC?.ActionLedger;
  return ledger?.blockedPlayerOfficeLetters?.(rows.filter(isReplyCandidate).map(row => row.l));
}
function view({ l, out }, blocked) {
  const g = G();
  const inFlight = !out && (l.status === 'traveling' || l.status === 'undelivered' || l._deliveryOutcome === 'recipient_unavailable');
  const lost = l.status === 'intercepted' || (l.status === 'traveling' && g.turn > l.deliveryTurn + lateTurns());
  const suspects = g._letterSuspects || [];
  const replied = out && replyIn(l);
  const received = !out && (l.status === 'returned' || l.status === 'delivered') && l._deliveryOutcome !== 'recipient_unavailable' && (!!l._npcInitiated || l._courierMode === 'authentic' || !!l._courierPhase);
  const canReply = isReplyCandidate({l,out}) && (blocked ? !blocked.has(l) :
    w.TM?.NPC?.ActionLedger?.playerOfficeLetterReplyable?.(l) !== false);
  const st = fn('_ltGetStatusText');
  const courierPhase = w.TM?.CourierLetters?.phaseOf ? w.TM.CourierLetters.phaseOf(l, g) : (l._courierPhase || '');
  const showStatus = ['traveling', 'delivered', 'undelivered', 'replying', 'blocked', 'intercepted', 'intercepted_forging', 'recalled'].includes(l.status);
  return {
    id: l.id, out, from: l.from, to: l.to, fromId: l.fromId || '', toId: l.toId || '', typeKey: l.letterType || 'personal', type: typeLabel(l.letterType || 'personal'),
    urgency: URG[l.urgency] || '驿递', cipher: l._cipher && l._cipher !== 'none' ? label('LETTER_CIPHERS', l._cipher) || '' : '',
    token: l._tokenUsed ? label('LETTER_TOKENS', l._tokenUsed) : '',
    mode: l._sendMode === 'secret_agent' ? `密使${l._agentName ? '·' + l._agentName : ''}` : l._sendMode === 'multi_courier' ? '多路' : '',
    multi: l._multiRecipients || 0, date: dateOf(l.sentTurn), day: typeof l._sentDay === 'number' ? l._sentDay : (l.sentTurn || 0) * 1000,
    content: inFlight ? '' : String(l.content || ''), inFlight,
    excerpt: inFlight ? '信使在途，尚未送抵' : snippet(replied ? l.reply : l.content), eta: etaOf(l), hot: out ? 0 : { extreme: 2, urgent: 1 }[l.urgency] || 0,   // 急不急只看来函；去函的缓急是自己选的，回书不因此要紧
    at: (out ? dayOf(l._replyDay, l.replyTurn) : dayOf(l._deliveryDay, l.deliveryTurn)) ?? dayOf(l._sentDay, l.sentTurn) ?? 0, replyNew: out && replyNew(l),
    reply: replied ? String(l.reply) : '', replyDate: replied ? dateOf(l.replyTurn || g.turn) : '',
    suspected: replied && suspects.includes(l.id), forged: !!l._forgedRevealed,
    status: l.status || '', phase: courierPhase, authentic: l._courierMode === 'authentic',
    statusText: showStatus && st ? plain(st(l, out ? 'out' : 'in')) : '', lost,
    unread: !out && !inFlight && !l._playerRead && l._deliveryOutcome !== 'recipient_unavailable', starred: !!l._starred, plan: !!l.npcPlanId, local: !!l._localActivity,
    can: {
      bypass: l.status === 'blocked' && out,
      recall: l.status === 'traveling' && out && !l._recallSent,
      resend: (l.status === 'intercepted' || l.status === 'intercepted_forging') && out && !l._resendIssued,
      suspect: replied && !suspects.includes(l.id),
      verify: replied,
      reply: canReply,
      excerpt: received
    },
    awaiting: canReply && l._replyExpected !== false
  };
}
export function thread(name, id) {
  const wantId = id != null && String(id).trim() ? String(id).trim() : '';
  const rows = [...correspondence()].filter((row) => {
    const cid = row.out ? row.l.toId : row.l.fromId;
    if (wantId && cid != null && String(cid).trim()) return String(cid).trim() === wantId;
    return (row.out ? row.l.to : row.l.from) === name;
  });
  const blocked = blockedReplies(rows);
  return rows.map(row => view(row, blocked)).sort((a, b) => a.day - b.day);
}
export function letter(id) {
  const row = byId(id);
  return row ? view(row) : null;
}
// 截获的他人密函（内核在推演里记的 NPC 私下往来），近五个月
export function intercepted() {
  const g = G();
  const f = fn('_hyTurnsForMonths');
  const span = f ? f(5) : 5;
  return (g._npcCorrespondence || []).filter((c) => c && g.turn - c.turn <= span)
    .map((c) => ({ from: c.from || '', to: c.to || '', date: dateOf(c.turn), content: String(c.content || c.summary || ''), implication: c.implication || '' })).reverse();
}
const isFresh = ({ l, out }) => out ? replyNew(l) : !l._playerRead && l.status !== 'traveling' && l._deliveryOutcome !== 'recipient_unavailable';
export function unreadTotal() {
  let total = 0;
  for (const row of correspondence()) if (isFresh(row)) total++;
  return total;
}
// 新到的是谁写来的（书案上的菱章悬停时列名），要紧的在前
export function freshFrom() {
  const rows = [...correspondence()].filter(isFresh);
  const blocked = blockedReplies(rows);
  return [...new Set(rows.map(row => view(row, blocked)).sort(byUrgency).map((v) => (v.out ? v.to : v.from)))];
}
const byUrgency = (a, b) => (b.hot - a.hot) || (b.at - a.at);
// 以信为准的几摞（keep：这一趟进来时新到的，读过了也留在原处，不让列表跳）。每条带写信人的像与职衔
// 标记过的、近来读过的也在：原先读完就只能回名册一个个人去翻
const RECENT_MAX = 8;
export function inbox(keep = null) {
  const box = { fresh: [], waiting: [], transit: [], trouble: [], starred: [], recent: [] };
  const rest = [];
  const held = (v) => !!(keep && keep.has(v.id));
  const rows = [...correspondence()];
  const blocked = blockedReplies(rows);
  for (const entry of rows) {
    const { l } = entry;
    const v = view(entry, blocked);
    const targetId = v.out ? v.toId : v.fromId;
    const chars = G().chars || [];
    const c = targetId
      ? chars.find((x) => x && x.id != null && String(x.id) === String(targetId))
      : chars.find((x) => x && x.name === (v.out ? v.to : v.from));
    const row = { ...v, who: { id: c ? c.id : (targetId || ''), name: v.out ? v.to : v.from, title: c ? c.officialTitle || c.title || '' : '', portrait: c ? c.portrait || '' : '' } };
    let filed = false;
    if (v.out) {
      if (v.replyNew || (held(v) && v.reply)) { box.fresh.push(row); filed = true; }
      if (v.can.bypass || v.can.resend || v.lost) { box.trouble.push(row); filed = true; } else if (l.status === 'traveling' || l.status === 'replying') { box.transit.push(row); filed = true; }
    } else if (v.inFlight) { box.transit.push(row); filed = true; } else if (v.unread || held(v)) { box.fresh.push(row); filed = true; } else if (v.awaiting) { box.waiting.push(row); filed = true; }
    if (v.starred) box.starred.push(row);
    else if (!filed) rest.push(row);
  }
  box.starred.sort((a, b) => b.at - a.at);
  box.recent = rest.sort((a, b) => b.at - a.at).slice(0, RECENT_MAX);
  box.fresh.sort(byUrgency);
  box.waiting.sort((a, b) => b.at - a.at);
  box.trouble.sort((a, b) => b.at - a.at);
  box.transit.sort((a, b) => a.at - b.at);
  return box;
}
// 读过：来函一经摊开即算已读（在途者不算——信使未到）；去函摊开时回书若已到，回书算看过
function read({ l, out }) {
  if (!out) { if (l.status !== 'traveling') l._playerRead = true; }
  else if (replyIn(l)) l._replySeen = true;
}
export function markRead(id) {
  const row = byId(id);
  if (row) read(row);
}
export function markAllRead() {
  for (const row of correspondence()) if (isFresh(row)) read(row);
}
// 这封信几日能到、回书几日可望：同内核 sendLetter 的算法（密使一倍半，回书路程两倍加三日）
export function reach(name, urgency, sendMode, id) {
  const f = fn('calcLetterDays');
  const wantId = id != null && String(id).trim() ? String(id).trim() : '';
  const chars = G().chars || [];
  const c = wantId
    ? chars.find((x) => x && x.id != null && String(x.id) === wantId)
    : chars.find((x) => x && x.name === name);
  if (!f || !c) return null;
  const here = herePlace();
  const base = f(here, c.location || here, urgency);
  const days = sendMode === 'secret_agent' ? Math.ceil(base * 1.5) : base;
  return { days, back: days * 2 + 3 };
}

// 计划来函（npcPlanId）的回应选项：随事项所处阶段而变（照老面板 _ltReplyToNpc）
export function planChoices(id) {
  const g = G();
  const row = byId(id);
  if (!row || row.out || !row.l.npcPlanId) return null;
  const { l } = row;
  const ledger = w.TM && w.TM.NPC && w.TM.NPC.ActionLedger;
  if (ledger?.playerOfficeLetterReplyable?.(l) === false) return null;
  const plan = (g._npcPlans || []).find((p) => p && p.id === l.npcPlanId);
  const me = player(g);
  const v = plan && me && ledger && typeof ledger.planView === 'function' ? ledger.planView(plan, me) : null;
  if (v && v.nextPhase === 'perform') return [['deliver', '提交文书']];
  if (v && v.nextPhase === 'feedback') return [['ack', '已收到'], ['satisfied', '有助于事项'], ['unsatisfied', '需要改进']];
  return [['accept', '接受'], ['reject', '拒绝'], ['conditions', '提出条件'], ['defer', '延期'], ['partial', '部分答应']];
}

// ---------- 拟稿（按收信人存于本页内存与本机，经 _tmNewUiLetterBridge 接入内核存读档与附身换人） ----------
const KEY = 'tm_ui_letter_draft';
const baseStamp = (g = G()) => `${(g && g.sid) || ''}@${(g && g._campaignId) || ''}@${w._tmLoadGen || 0}`;
const charKey = (g = G()) => {
  const cur = g || {};
  const pi = cur.playerInfo || {};
  const id = cur.playerCharacterId || pi.characterId || '';
  return String(id || '_default');
};
let memStore = null;

function cleanMap(src) {
  const out = {};
  if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
  for (const [k, v] of Object.entries(src)) {
    if (typeof v === 'string' && v.trim()) out[k] = v;
  }
  return out;
}

function readStore(g = G()) {
  const st = baseStamp(g);
  if (memStore && memStore.stamp === st && memStore.byChar && typeof memStore.byChar === 'object') {
    return memStore;
  }
  try {
    const raw = JSON.parse((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem(KEY) || 'null');
    if (raw && raw.stamp === st) {
      if (raw.byChar && typeof raw.byChar === 'object') {
        memStore = raw;
        return raw;
      }
      if (raw.by && typeof raw.by === 'object') {
        memStore = { stamp: raw.stamp, byChar: { [charKey(g)]: raw.by } };
        return memStore;
      }
    }
  } catch (_e) { /* 读不出当空 */ }
  memStore = { stamp: st, byChar: {} };
  return memStore;
}

function writeStore(store) {
  memStore = store;
  try {
    if (!store.byChar || Object.keys(store.byChar).length === 0) (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).removeItem(KEY);
    else (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem(KEY, JSON.stringify(store));
  } catch (_e) { /* 存不下就留在 memStore 内存 */ }
}

function drafts(g = G()) {
  const store = readStore(g);
  const cur = store.byChar[charKey(g)];
  return cur && typeof cur === 'object' ? { ...cur } : {};
}
export function draft(name) { return drafts()[name] || ''; }
export function setDraft(name, text) {
  const store = readStore();
  const key = charKey();
  const by = { ...(store.byChar[key] || {}) };
  if (text) by[name] = text; else delete by[name];
  if (Object.keys(by).length) store.byChar[key] = by;
  else delete store.byChar[key];
  writeStore(store);
}
export function clearDrafts() {
  const store = readStore();
  delete store.byChar[charKey()];
  writeStore(store);
}

function matchesLive(targetGM) {
  const live = w.GM;
  if (!live || typeof live !== 'object') return false;
  if (!targetGM || targetGM === live) return true;
  if (String(targetGM.sid || '') !== String(live.sid || '')) return false;
  if (String(targetGM._campaignId || '') !== String(live._campaignId || '')) return false;
  if (Number(targetGM.turn || 0) !== Number(live.turn || 0)) return false;
  if (charKey(targetGM) !== charKey(live)) return false;
  return true;
}

function mirrorToPhase8Snapshot(targetGM, map) {
  if (!targetGM || targetGM === w.GM) return;
  const store = targetGM._phase8FormalDrafts;
  if (!store || typeof store !== 'object' || Array.isArray(store)) return;
  const entries = Object.entries(map).filter(([k]) => !k.startsWith('\u0000'));
  if (entries.length === 1) {
    store.letterDraft = { ...(store.letterDraft && typeof store.letterDraft === 'object' ? store.letterDraft : {}), to: entries[0][0], body: entries[0][1] };
  } else {
    store.letterDraft = {};
  }
}

export function exportForSave(targetGM) {
  if (!matchesLive(targetGM)) return null;
  const map = cleanMap(drafts());
  mirrorToPhase8Snapshot(targetGM, map);
  return map;
}

export function restoreFromLoad(savedMap, targetGM, opts) {
  const g = targetGM || G();
  const store = { stamp: baseStamp(g), byChar: {} };
  let active = cleanMap(savedMap);
  const skipP8 = !!(opts && opts.skipPhase8Fallback);
  if (!skipP8 && Object.keys(active).length === 0) {
    const p8 = g && g._phase8FormalDrafts && g._phase8FormalDrafts.letterDraft;
    if (p8 && typeof p8 === 'object' && typeof p8.to === 'string' && p8.to.trim() && typeof p8.body === 'string' && p8.body.trim()) {
      active = { [p8.to.trim()]: p8.body };
    }
  }
  if (Object.keys(active).length) store.byChar[charKey(g)] = active;
  const pd = g && g._personDrafts && typeof g._personDrafts === 'object' ? g._personDrafts : null;
  if (pd) {
    for (const [cid, bundle] of Object.entries(pd)) {
      if (!bundle || !bundle.letterDrafts || typeof bundle.letterDrafts !== 'object') continue;
      const cd = cleanMap(bundle.letterDrafts);
      if (Object.keys(cd).length) store.byChar[String(cid)] = cd;
    }
  }
  writeStore(store);
  return active;
}

export function syncFromPossess(targetGM) {
  const g = targetGM || G();
  const store = readStore(g);
  const key = charKey(g);
  const restored = cleanMap(g && g._savedLetterDrafts);
  if (Object.keys(restored).length) store.byChar[key] = restored;
  else delete store.byChar[key];
  writeStore(store);
  return drafts(g);
}

export function installBridge() {
  w._tmNewUiLetterBridge = {
    exportForSave,
    restoreFromLoad
  };
}

// ---------- 遣使 ----------
// opts：{ content, targets, urgency, letterType, cipher, sendMode, agent, replyingTo, planChoice }。
// 内核成败都以 toast 告知（总线 kernel:toast）；这里按 GM.letters 是否新增（计划来函则看原函是否已回应）判成败
export function send(opts) {
  const f = fn('sendLetter');
  if (!f) throw new Error('内核缺 sendLetter');
  const g = G();
  const before = (g.letters || []).length;
  const orig = opts.replyingTo ? byId(opts.replyingTo) : null;
  if (opts.replyingTo && (!orig || !view(orig).can.reply)) return { ok: false, count: 0 };
  f({ ...opts });
  const added = (G().letters || []).length - before;
  const ok = added > 0 || !!(orig && orig.l.npcPlanId && orig.l._playerReplied);
  if (ok) for (const t of opts.targets || []) setDraft(t, '');
  return { ok, count: added };
}

// ---------- 信上动作（老面板同名函数，不读 DOM） ----------
function call(name, ...args) {
  const f = fn(name);
  if (!f) throw new Error('内核缺 ' + name);
  return f(...args);
}
export const act = {
  recall: (id) => call('_ltRecall', id),
  bypass: (id) => call('_ltBypassBlock', id),
  resend: (id, mode) => call('_ltResend', id, mode),
  suspect: (id) => call('_ltSuspect', id),
  verify: (id) => call('_ltVerify', id),
  star: (id) => call('_ltStar', id),
  excerpt: (id) => call('_ltExcerptToEdict', id)      // 读页面上的划选
};
