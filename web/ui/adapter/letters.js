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
    if (dir === 'in' && ['blocked', 'intercepted', 'intercepted_forging', 'recalled'].includes(l.status)) continue;
    yield { l, out: dir === 'out' };
  }
}
function byId(id) {
  for (const row of correspondence()) if (row.l.id === id) return row;
  return null;
}

// 远方人物：在世、非玩家、不在京（在京者内核会剔除，宜召对面陈）；附各人的未读、来函、在途、失踪之数
export function contacts({skipLocalGreetings=false}={}) {
  const g = G();
  const me = player(g);
  const myFaction = me ? me.faction : '';
  const here = herePlace();
  const late = lateTurns();
  const cnt = Object.create(null);
  const bump = (name) => cnt[name] || (cnt[name] = { unread: 0, fresh: 0, transit: 0, lost: 0 });
  for (const { l, out } of correspondence(g)) {
    if (skipLocalGreetings && isLocalGreetingLetter(l)) continue;
    if (l.from && !out && !l._playerRead && l.status !== 'traveling') { const c = bump(l.from); c.unread++; c.fresh++; }
    if (l.to && out) {
      const c = bump(l.to);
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
    out.push({
      id: c.id, name: c.name, title: c.officialTitle || c.title || c.role || '', location: c.location || '', portrait: c.portrait || '',
      group: region || (foreign ? '外方' : '四方'), foreign, travel, travelDays: c._travelRemainingDays > 0 ? c._travelRemainingDays : 0,
      blocked: routeBlocked(c.location), ...(cnt[c.name] || { unread: 0, fresh: 0, transit: 0, lost: 0 })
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

// 一个写过信的人：在名册里就用名册那条；回了京、故去的不在名册，信照样要读得到（away 说明为何不能再传书）
export function person(name,options) {
  const hit = contacts(options).find((c) => c.name === name);
  if (hit) return hit;
  const c = (G().chars || []).find((x) => x && x.name === name);
  return { id: c ? c.id : '', name, title: c ? c.officialTitle || c.title || c.role || '' : '', location: c ? c.location || '' : '', portrait: c ? c.portrait || '' : '',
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
function replyIn(l) {
  if (!l.reply || (l.status !== 'returned' && l.status !== 'intercepted_forging')) return false;
  if (!l._refereeReplyFiled) return true;
  const g = G();
  // The new filing can be in memory while the two real slots are still open.
  return !(g._tmTime?.pending?.id === l._refereeReplyFiled.period && (g._endTurnCommitPending || g._endTurnBusy));
}
function replyNew(l) {
  if (!replyIn(l) || l._replySeen || l._replyRead) return false;
  const g = G();
  const filed = l._refereeReplyFiled;
  if (filed) {
    // The original route already limited this to the player who sent it.
    // The filing only surfaces an actual unread return; it grants no new action.
    const t = g._tmTime, p = t?.receipts?.[filed.period];
    return l.status === 'returned' && !l._isForged && filed.id === l.id &&
      !!l.fromId && filed.from === l.fromId && l.fromId === g.playerCharacterId && !!l.toId && filed.to === l.toId &&
      !!p && p.id === filed.period && p.id === 'time:' + p.fromTurn && p.toTurn === p.fromTurn + 1 &&
      Number.isFinite(l._replyDay) && l._replyDay <= p.fromDay && p.fromDay < p.toDay &&
      p.toTurn <= g.turn && p.toDay <= t.currentDay;
  }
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
const isLocalGreetingLetter=l=>l._localActivity===true && l.subjectLine==='通问与答复';
const isIntroductionLetter=l=>l._localActivity===true && l.subjectLine==='请求引见';
function view({ l, out }) {
  const g = G();
  const inFlight = !out && l.status === 'traveling';
  const lost = l.status === 'intercepted' || (l.status === 'traveling' && g.turn > l.deliveryTurn + lateTurns());
  const suspects = g._letterSuspects || [];
  const replied = out && replyIn(l);
  const received = !out && (l.status === 'returned' || l.status === 'delivered') && !!l._npcInitiated;
  const canReply = received && !l._playerReplied && !l._localActivity;
  const st = fn('_ltGetStatusText');
  const showStatus = ['traveling', 'delivered', 'replying', 'blocked', 'intercepted', 'intercepted_forging', 'recalled'].includes(l.status);
  return {
    id: l.id, out, from: l.from, to: l.to, typeKey: l.letterType || 'personal', type: typeLabel(l.letterType || 'personal'),
    urgency: URG[l.urgency] || '驿递', cipher: l._cipher && l._cipher !== 'none' ? label('LETTER_CIPHERS', l._cipher) || '' : '',
    token: l._tokenUsed ? label('LETTER_TOKENS', l._tokenUsed) : '',
    mode: l._sendMode === 'secret_agent' ? `密使${l._agentName ? '·' + l._agentName : ''}` : l._sendMode === 'multi_courier' ? '多路' : '',
    multi: l._multiRecipients || 0, date: dateOf(l.sentTurn), day: typeof l._sentDay === 'number' ? l._sentDay : (l.sentTurn || 0) * 1000,
    content: inFlight ? '' : String(l.content || ''), inFlight,
    excerpt: inFlight ? '信使在途，尚未送抵' : snippet(replied ? l.reply : l.content), eta: etaOf(l), hot: out ? 0 : { extreme: 2, urgent: 1 }[l.urgency] || 0,   // 急不急只看来函；去函的缓急是自己选的，回书不因此要紧
    at: (out ? dayOf(l._replyDay, l.replyTurn) : dayOf(l._deliveryDay, l.deliveryTurn)) ?? dayOf(l._sentDay, l.sentTurn) ?? 0, replyNew: out && replyNew(l),
    reply: replied ? String(l.reply) : '', replyDate: replied ? dateOf(l.replyTurn || g.turn) : '',
    suspected: replied && suspects.includes(l.id), forged: !!l._forgedRevealed,
    status: l.status || '', statusText: showStatus && st ? plain(st(l, out ? 'out' : 'in')) : '', lost,
    unread: !out && !inFlight && !l._playerRead, starred: !!l._starred, plan: !!l.npcPlanId, local: !!l._localActivity, localGreetingLetter:isLocalGreetingLetter(l), localIntroductionLetter:isIntroductionLetter(l),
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
export function thread(name) {
  const rows = [];
  for (const row of correspondence()) {
    if ((row.out ? row.l.to : row.l.from) === name) rows.push(view(row));
  }
  return rows.sort((a, b) => a.day - b.day);
}
// First ask and counteroffer for an ordinary private documentary plan.
// Only a real delivered paper may expose the owner's current response.
function documentReplyProof(row, g = G()) {
  if (!row || row.out || !row.l.npcPlanId || w.TM?.Referee?.Rehearsal?.partition?.()) return null;
  const l = row.l;
  const plans = Array.isArray(g._npcPlans) ? g._npcPlans.filter(p => p?.id === l.npcPlanId) : [];
  const p = plans.find(p => p.version === 2 && p.type === 'private_correspondence' &&
    p.task?.kind === 'document' && ['awaiting_response','awaiting_agreement','ready','awaiting_feedback'].includes(p.status) && !p.localActivity);
  if (!p) return null; // Legacy, official duty, and later phases retain their old path.
  const agreement = p.status === 'awaiting_agreement', delivery = p.status === 'ready', feedback = p.status === 'awaiting_feedback';
  const requesterTakingTurn = agreement || feedback;
  const recipient = requesterTakingTurn ? p.actorId : p.targetId, sender = requesterTakingTurn ? p.targetId : p.actorId;
  const kind = feedback ? 'feedback' : delivery ? 'delivery' : agreement ? 'agreement' : 'request';
  const denied = {kind,ready:false};
  const me = w.TM?.Player?.getCharacter?.(g);
  const activeIds = [g.playerCharacterId,g.playerInfo?.characterId].filter(id => id != null && id !== '');
  if (plans.length !== 1 || !me || me.isPlayer !== true || me.alive === false || me.dead ||
      me._missing || me.missing || me._captured || me.captured || me._fled || me.fled ||
      !activeIds.length || activeIds.some(id => id !== me.id) ||
      p.cancelRequested || !Number.isSafeInteger(p.nextTurn) || !Number.isSafeInteger(g.turn) ||
      p.nextTurn < 1 || (!delivery && p.nextTurn > g.turn) || recipient !== me.id || p.nextActorId !== me.id ||
      !Array.isArray(g.chars) || g.chars.filter(c => c?.isPlayer === true || c?.id === me.id).length !== 1 ||
      !Array.isArray(g.letters) || g.letters.filter(x => x?.id === l.id).length !== 1) return denied;
  const received = p.knowledge?.[me.id];
  if ((!delivery && (received?.stage !== p.status || received?.lastMessageId !== l.id)) ||
      typeof l.id !== 'string' || !l.id || l.npcMessageId !== l.id || l.toId !== me.id ||
      l.fromId !== sender || sender === me.id || l.status !== 'delivered' || l.subjectLine !== p.intent ||
      l._npcInitiated !== true || l._playerReplied) return denied;
  const senders = g.chars.filter(c => c?.id === sender);
  const messages = Array.isArray(p.messages) ? p.messages.filter(m => m?.id === l.id) : [];
  const m = messages[0];
  if (senders.length !== 1 || senders[0].alive === false || senders[0].dead ||
      !senders[0].name || senders[0].name !== l.from || !me.name || me.name !== l.to ||
      g.chars.filter(c => c?.name === l.from).length !== 1 ||
      messages.length !== 1 || (!delivery && m.kind !== (feedback?'delivery':agreement?'response':'request')) ||
      l._replyExpected !== (m.kind!=='agreement') ||
      m.sourceId !== p.id || m.status !== 'delivered' ||
      m.toId !== me.id || m.fromId !== sender || typeof m.content !== 'string' || m.content !== l.content ||
      !Number.isSafeInteger(m.sentTurn) || !Number.isSafeInteger(m.deliveredTurn) ||
      m.sentTurn < 1 || m.deliveredTurn <= m.sentTurn || m.deliveredTurn > g.turn ||
      l.sentTurn !== m.sentTurn || l.deliveryTurn !== m.deliveredTurn ||
      (!feedback && (m.data?.revision !== p.revision || m.data?.termsVersion !== p.termsVersion)) ||
      !Number.isSafeInteger(p.revision) || p.revision < 1 ||
      !Number.isSafeInteger(p.termsVersion) || p.termsVersion < 1) return denied;
  try {
    const task = JSON.stringify(p.task);
    if (feedback) {
      // The document inside the received actual envelope is the only thing
      // this feedback certifies. No funding/appointment or report by itself.
      const steps = Array.isArray(p.steps) ? p.steps : [], step = steps[0];
      const refs = step?.operationRefs;
      if (p.messages.at(-1)!==m || p.progress!==1 || steps.length!==1 || typeof step.id!=='string' || !step.id ||
          step.turn!==m.sentTurn || step.kind!=='document' || JSON.stringify(step.requestedTask)!==task ||
          !step.paid || Object.keys(step.paid).length || !Array.isArray(m.data?.operationRefs) || m.data.operationRefs.length ||
          !Array.isArray(refs) || refs.length!==1 || refs[0]?.kind!=='npc_message' || refs[0]?.id!==m.id ||
          !m.content.trim() || p.nextTurn!==m.deliveredTurn) return denied;
      return {kind,ready:true,g,l,p,m,me,task,witness:JSON.stringify([step.id,step.turn,m.deliveredTurn])};
    }
    if (delivery) {
      const witness = documentDelivery(p,m,received,task,g.turn);
      return witness ? {kind,ready:p.nextTurn<=g.turn,due:p.nextTurn,witness,g,l,p,m,me,task} : denied;
    }
    if (!agreement) {
      return JSON.stringify(m.data.task) === task ? {kind:'request',ready:true,g,l,p,m,me,task} : denied;
    }
    // The visible counteroffer may change dates/conditions but not silently
    // replace the paper's underlying task or introduce undisplayed materials.
    const offer=m.data, chain=originalDocumentThread(p,g.turn);
    if (!chain || chain.tail.length!==1 || chain.tail[0]!==m || m.sentTurn<chain.due ||
        JSON.stringify(chain.request.data.task)!==task ||
        !['conditions','partial'].includes(offer.response) || !m.content ||
        offer.terms !== m.content || p.terms !== offer.terms ||
        !Number.isSafeInteger(offer.dueTurn) || offer.dueTurn < 1 || p.agreedDueTurn !== offer.dueTurn ||
        p.proposedTask != null || p.pendingAgreement != null || p.requiresRevisedTask ||
        offer.revisedTask != null || offer.basis != null || p.proposedBasis != null ||
        (offer.sourceRefs != null && (!Array.isArray(offer.sourceRefs) || offer.sourceRefs.length))) return denied;
    return {kind:'agreement',ready:true,g,l,p,m,me,task,counter:offer.response,due:offer.dueTurn};
  } catch (_) { return denied; }
}
function documentedMessage(m,p,kind,from,to,turn) {
  return m?.kind===kind && m.sourceId===p.id &&
    typeof m.id==='string' && !!m.id && m.fromId===from && m.toId===to && m.status==='delivered' &&
    Number.isSafeInteger(m.sentTurn) && Number.isSafeInteger(m.deliveredTurn) &&
    m.sentTurn>=1 && m.deliveredTurn>m.sentTurn && m.deliveredTurn<=turn &&
    m.data?.revision===p.revision && m.data?.termsVersion===p.termsVersion;
}
const hasDocumentSources = data => data?.sourceRefs != null &&
  (!Array.isArray(data.sourceRefs) || data.sourceRefs.length > 0);
function originalDocumentThread(p,turn) {
  const messages = p.messages;
  if (!Array.isArray(messages) || messages.length<2 || new Set(messages.map(m=>m?.id)).size!==messages.length) return null;
  const {actorId,targetId}=p, request=messages[0];
  if (!documentedMessage(request,p,'request',actorId,targetId,turn) || request.data.task?.kind!=='document') return null;
  let due=request.deliveredTurn, i=1;
  const deferrals=[];
  for (;i<messages.length && messages[i]?.data?.response==='defer';i++) {
    const prior=messages[i], d=prior.data;
    if (!documentedMessage(prior,p,'response',targetId,actorId,turn) || prior.sentTurn<due ||
        !Number.isSafeInteger(d.dueTurn) || d.dueTurn<1 || d.revisedTask!=null ||
        d.basis!=null || hasDocumentSources(d)) return null;
    // This is the original deferred delivery rule, not a second clock.
    due=Math.max(prior.deliveredTurn+1,d.dueTurn);
    deferrals.push([prior.id,prior.sentTurn,prior.deliveredTurn,d.dueTurn]);
  }
  return {request,due,deferrals,tail:messages.slice(i)};
}
function documentDelivery(p, paper, knowledge, task, turn) {
  // The due performance concerns the original request, or the original
  // received agreement when the conditions were counteroffered. No other
  // old letter gets to send a document merely because the plan is ready.
  const chain=originalDocumentThread(p,turn);
  if (!chain || ![1,2].includes(chain.tail.length)) return null;
  const {actorId,targetId}=p, {request}=chain, [response,agreed]=chain.tail;
  if (!documentedMessage(response,p,'response',targetId,actorId,turn) || response.sentTurn<chain.due ||
      response.data.revisedTask!=null || response.data.basis!=null || hasDocumentSources(response.data)) return null;
  const r=response.data;
  if (!Number.isSafeInteger(r.dueTurn) || r.dueTurn<1) return null;
  if (!agreed) {
    const work=r.workTurns;
    if (paper!==request || JSON.stringify(request.data.task)!==task || r.response!=='accept' ||
        knowledge?.stage!=='responded' || knowledge?.lastMessageId!==response.id ||
        !Number.isSafeInteger(work) || work<1 || work>3 || p.nextTurn!==Math.max(response.deliveredTurn+work,r.dueTurn)) return null;
  } else {
    if (paper!==agreed || !['conditions','partial'].includes(r.response) || r.terms!==response.content ||
        !documentedMessage(agreed,p,'agreement',actorId,targetId,turn) || agreed.sentTurn<response.deliveredTurn ||
        agreed.data.response!=='accept' || agreed.data.task!=null || agreed.data.basis!=null || hasDocumentSources(agreed.data) ||
        p.terms!==r.terms || p.agreedDueTurn!==r.dueTurn || p.nextTurn!==Math.max(agreed.deliveredTurn,r.dueTurn) ||
        knowledge?.stage!=='ready' || knowledge?.lastMessageId!==agreed.id) return null;
    // The original accept writer materializes exactly an empty source list
    // on delivery, even if the initial plain request did not have a basis.
    const expected = {...request.data.task};
    if (Array.isArray(agreed.data.sourceRefs)) expected.basis = {...expected.basis,sourceRefs:[]};
    if (JSON.stringify(expected)!==task) return null;
  }
  return JSON.stringify([request.id,chain.deferrals,response.id,response.content,r.response,r.dueTurn,r.terms,r.workTurns,
    response.sentTurn,response.deliveredTurn,agreed?.id,agreed?.sentTurn,agreed?.deliveredTurn]);
}
const documentField = kind => ({request:'documentRequest',agreement:'documentAgreement',delivery:'documentDelivery',feedback:'documentFeedback'})[kind];
// Local greetings use the existing zero-model DailyActivities writer.
// A private documentary plan and an old Hongyan letter are not greetings.
function greetingWorld(g=G()) {
  const d=w.TM?.NPC?.DailyActivities,me=d?.greetingPlayer?.(g);
  if (!me) return null;
  const day=d.day(g);
  if (!Number.isFinite(day) || day<0) return null;
  return {g,d,me,p:w.P,line:g._timelineId,campaign:g._campaignId,sid:g.sid,load:w._tmLoadGen,
    turn:g.turn,day,playerInfo:g.playerInfo,possession:g._possessMeta?.activeEnergyBaseline};
}
const stableGreetingKey=value=>w.TM?.NPC?.DailyActivities?.stableGreetingKey(value) || '';
const greetingNameKey=value=>w.TM?.NPC?.DailyActivities?.greetingNameKey(value) || '';
// Read the ordinary shared day budget without initializing an action ledger.
// A blocked or absent seat must not expose anyone else's remaining starts.
function greetingBudget(s) {
  if (!s) return {reason:'unavailable'};
  const {g,d,me}=s,b=d.budget(me,g);
  if (!Number.isSafeInteger(b.starts) || b.starts<0 || !Number.isSafeInteger(b.steps) || b.steps<0)
    return {reason:'unavailable'};
  if (b.starts>=d.config.dailyStarts) return {reason:'starts'};
  if (b.steps>=d.config.dailySteps) return {reason:'steps'};
  if (!d.exactLocation(me,g)) return {reason:'location'};
  return {remaining:Math.min(d.config.dailyStarts-b.starts,d.config.dailySteps-b.steps)};
}
export function nearbyGreetingBudget() { return greetingBudget(greetingWorld()); }
function greetingTargets(s) {
  if (greetingBudget(s).reason) return [];
  const {g,d,me}=s,here=d.exactLocation(me,g);
  const known=d.knownIds(me,g),idCount=new Map(),nameCount=new Map(),previous=d.readState(g)?.cooldowns;
  d.openingGreetingIds?.(me,g).forEach(id=>known.add(id));
  const active=new Set(d.plans(g).filter(p=>p.actorId===me.id && p.localActivity.kind==='greeting' && !d.terminal(p)).map(p=>p.targetId));
  for (const c of g.chars) if (c) {
    const id=stableGreetingKey(c.id),name=greetingNameKey(c.name);
    idCount.set(id,(idCount.get(id)||0)+1);
    nameCount.set(name,(nameCount.get(name)||0)+1);
  }
  return g.chars.filter(c=>{
    if (!d.availableForGreeting(c,g) || c.id===me.id || c.isPlayer || !stableGreetingKey(c.id) ||
        c.id!==stableGreetingKey(c.id) || !greetingNameKey(c.name) || c.name!==c.name.trim() ||
        idCount.get(c.id)!==1 || nameCount.get(greetingNameKey(c.name))!==1 || !d.greetingIdentityVisible(c,g) ||
        !d.greetingLocationVisible(c) || active.has(c.id) ||
        !(known.has(c.id) || c.publicIdentity===true || c.visibility==='public')) return false;
    const last=previous?.[me.id+':'+c.id+':greeting'];
    return (!last || (last.turn!==s.turn && Number.isFinite(last.day) && s.day>=last.day+d.config.contactCooldownDays)) &&
      d.exactLocation(c,g)===here;
  }).map(target=>({target,here}));
}
export function nearbyGreetings() {
  const s=greetingWorld();
  return s ? greetingTargets(s).map(({target})=>({id:target.id,name:target.name})) : [];
}
// The welcome scroll may link to this list, never to a person or a send
// ticket. Recheck the same live seat and list after the scene transition.
export function offerOpeningGreetings() {
  const first=greetingWorld();
  if (first?.turn!==1 || !greetingTargets(first).length) return null;
  return () => {
    const now=greetingWorld();
    return !!now && Object.keys(now).every(k=>now[k]===first[k]) && greetingTargets(now).length>0;
  };
}
const greetingStarts=new WeakMap();
export function offerNearbyGreeting(displayed) {
  const s=greetingWorld();
  const found=s && greetingTargets(s).find(({target})=>target.id===displayed?.id && target.name===displayed.name);
  if (!found) return null;
  const text=s.d.greetingText?.(s.me,found.target);
  if (!text) return null;
  const token=Object.freeze({text});
  greetingStarts.set(token,{...s,...found,name:found.target.name});
  return token;
}
export function startNearbyGreeting(token) {
  const before=greetingStarts.get(token);
  greetingStarts.delete(token);
  const now=before && greetingWorld();
  if (!now || Object.keys(now).some(k=>before[k]!==now[k])) return false;
  const found=greetingTargets(now).find(({target,here})=>target===before.target && target.name===before.name && here===before.here);
  if (!found || now.d.greetingText?.(now.me,found.target)!==token.text) return false;
  const key=now.d.ticket(now.me,{activityKind:'greeting',targetId:found.target.id});
  if (!key) return false;
  const receipt=now.d.submitHuman(key);
  if (receipt?.outcome!=='submitted' || !receipt.planId) return false;
  try { w.TM?.NPC?.LocalAI?.wake?.('response',receipt); } catch (_) { /* The original plan already exists. */ }
  return true;
}
// Read the original daily player's or NPC's action and its own receipt.
function dailyStep(g,p,m,actor,phase,kind='greeting') {
  if (typeof m?.actionId!=='string' || !m.actionId || m.phase!==phase || m.sourceId!==p.id) return null;
  const steps=p.steps.filter(x=>x?.actionId===m.actionId && x.phase===phase),step=steps[0];
  const book=g._npcActionState?.receipts,key=JSON.stringify([m.actionId,phase]);
  const slot=book && Object.hasOwn(book,key) && book[key],receipt=slot?.result;
  if (steps.length!==1 || step.id!==m.actionId+':'+phase || step.actorId!==actor ||
      step.day!==m.sentDay || step.termsVersion!==m.termsVersion ||
      receipt?.schemaVersion!==2 || receipt.phase!==phase || receipt.actionId!==m.actionId ||
      receipt.planId!==p.id || receipt.actorId!==actor || receipt.turn!==m.sentTurn ||
      receipt.activityKind!==kind || receipt.outcome!=='submitted' ||
      receipt.behaviorType!=='ordinary_interaction' || receipt.operationRefs?.length!==1) return null;
  const ref=receipt.operationRefs[0];
  return ref?.kind==='daily_step' && ref.id===step.id && ref.planId===p.id ? {slot,receipt,step} : null;
}
function greetingTime(m,s) {
  return m && Number.isSafeInteger(m.sentTurn) && m.sentTurn>=1 && m.sentTurn<=s.turn &&
    Number.isFinite(m.sentDay) && m.sentDay>=0 && m.sentDay<=s.day;
}
function greetingDelivery(m,s) {
  const ref=m?.deliveryRef;
  return greetingTime(m,s) && m.status==='delivered' && Number.isSafeInteger(m.deliveredTurn) &&
    m.deliveredTurn>=m.sentTurn && m.deliveredTurn<=s.turn && Number.isFinite(m.deliveredDay) &&
    m.deliveredDay>=m.sentDay && m.deliveredDay<=s.day && ref?.id==='daily-delivery:'+m.id &&
    ref.sourceMessageId===m.id && ref.fromId===m.fromId && ref.toId===m.toId && ref.termsVersion===m.termsVersion;
}
function greetingTransport(s,p,request) {
  const key=request.id+':transport';
  const candidates=p.messages.filter(m=>m?.id===key || (m?.kind==='transport' && m.sourceMessageId===request.id));
  const m=candidates[0],turn=request.failedTurn;
  const receipt=candidates.length===1 && m.id===key && m.kind==='transport' && m.sourceId===p.id &&
    m.sourceMessageId===request.id && m.fromId==='' && m.toId===request.fromId && m.status==='delivered' &&
    m.termsVersion===request.termsVersion && Number.isSafeInteger(turn) && turn>=request.sentTurn && turn<=s.turn &&
    m.sentTurn===turn && m.deliveredTurn===turn && Number.isFinite(m.sentDay) &&
    m.sentDay>=request.sentDay && m.sentDay<=s.day && m.deliveredDay===m.sentDay;
  return {exists:candidates.length>0,receipt};
}
function sentGreeting(s,p,target) {
  const {g,d,me}=s,a=p?.localActivity;
  if (!d.isPlan(p) || a.kind!=='greeting' || a.definitionVersion!==1 || a.termsVersion!==1 ||
      p.actorId!==me.id || p.actor!==me.name || !d.greetingIdentityVisible(target,g) || target.id!==p.targetId ||
      target.name!==p.target || !Array.isArray(p.steps) || !Array.isArray(p.messages)) return null;
  const requests=p.messages.filter(m=>m?.kind==='request'),request=requests[0];
  const action=request && dailyStep(g,p,request,me.id,'execute');
  const signature=w.TM?.PoliticalActions?.signature;
  if (requests.length!==1 || !greetingTime(request,s) || request.sentTurn!==p.createdTurn ||
      typeof request.id!=='string' || !request.id || request.fromId!==me.id || request.toId!==target.id ||
      p.messages.filter(m=>m?.id===request.id).length!==1 || p.id!=='plan:'+request.actionId ||
      request.termsVersion!==a.termsVersion || action?.receipt.source!=='daily-human' ||
      action.receipt.targetId!==target.id || action.receipt.target!==target.name ||
      !signature || action.slot.signature!==signature({activityKind:'greeting',actorId:me.id,behaviorType:'ordinary_interaction',targetId:target.id}) ||
      action.step.inputHash!==signature({activityKind:'greeting',actorId:me.id,phase:'execute',targetId:target.id}) ||
      !p.knowledge?.[me.id]) return null;
  const transport=greetingTransport(s,p,request),delivered=greetingDelivery(request,s);
  // A coincident original letter is independent delivery evidence. Check it
  // without reading its prose, recipient or audience into the sender's view.
  const letters=g.letters;
  const deliveryConflict=!delivered && (request.deliveryRef || request.deliveredTurn!=null ||
    request.deliveredDay!=null || (Array.isArray(letters) ?
      letters.some(l=>l?.id===request.id || l?.npcMessageId===request.id) : letters!=null));
  if (deliveryConflict || (!delivered && request.status==='delivered') ||
      (transport.exists && (!transport.receipt || !['withdrawn','undeliverable'].includes(request.status))) ||
      (request.status==='undeliverable' && !transport.receipt)) return null;
  let status='submitted',answer=null;
  if (delivered) {
    status='arrived';
    const response=p.messages.find(m=>m?.kind==='response' && m.toId===me.id && m.fromId===target.id &&
      m.id===p.knowledge?.[me.id]?.lastMessageId);
    if (response && p.messages.filter(m=>m?.id===response.id).length===1 && response.termsVersion===a.termsVersion &&
        greetingDelivery(response,s) && response.sentDay>=request.deliveredDay && response.sentTurn>=request.deliveredTurn) {
      const reply=dailyStep(g,p,response,target.id,'respond'),choice=response.data?.response;
      const observed={activityKind:'greeting',actorId:target.id,expectedRevision:reply?.step.beforeRevision,
        planId:p.id,response:choice,termsVersion:a.termsVersion};
      if (reply && Number.isSafeInteger(observed.expectedRevision) && observed.expectedRevision>=2 &&
          ['brief','warm','accept','reject'].includes(choice) &&
          reply.slot.signature===signature({...observed,behaviorType:'ordinary_interaction'}) &&
          reply.step.inputHash===signature({...observed,phase:'respond'})) {
        if (choice==='reject' && p.status==='rejected') status='declined';
        else if (choice!=='reject' && p.status==='done') status='answered';
        if (status==='answered' || status==='declined') answer=response;
      }
    }
  } else if (request.status==='undeliverable' && transport.receipt) status='undelivered';
  if (['submitted','arrived','undelivered'].includes(status) && p.status==='expired' &&
      p.knowledge?.[me.id]?.stage==='expired' && Number.isFinite(a.expiresDay) && a.expiresDay<=s.day && p.createdTurn<s.turn) status='expired';
  const noDispatch=!Object.hasOwn(p.knowledge,target.id) && !request.deliveryRef &&
    p.messages.every(m=>m===request || (m?.kind==='transport' && m.sourceId===p.id && m.sourceMessageId===request.id));
  const canWithdraw=noDispatch && !a.cancelSenderId &&
    ((status==='submitted' && request.status==='in_transit' && p.status==='in_transit') ||
      (status==='undelivered' && p.status==='waiting_contact')) && !!d.exactLocation(me,g) &&
    d.budget(me,g).steps<d.config.dailySteps;
  if (a.cancelSenderId===me.id && !Object.hasOwn(p.knowledge,target.id) &&
      request.status==='withdrawn' && !request.deliveryRef) {
    const cancellations=p.messages.filter(m=>m?.kind==='cancel');
    const m=cancellations[0];
    if (cancellations.length===1 && m.fromId===me.id && m.toId===me.id && greetingTime(m,s) &&
        m.termsVersion===a.termsVersion && dailyStep(g,p,m,me.id,'cancel')?.receipt.source==='daily-human') {
      status=p.status==='cancelled' && greetingDelivery(m,s) ? 'withdrawn' : 'withdrawing';
    }
  }
  return {p,request,target,answer,view:{id:p.id,name:target.name,turn:request.sentTurn,day:request.sentDay,status,canWithdraw}};
}
function originalGreetingAnswer(s,fact) {
  const answer=fact.answer;
  if (!answer || !Array.isArray(s.g.letters)) return null;
  const rows=s.g.letters.filter(l=>l?.id===answer.id);
  if (rows.length!==1) return null;
  const l=rows[0],row=byId(answer.id);
  if (!row || row.out || row.l!==l || l.status!=='returned' || l._localActivity!==true ||
      l._npcInitiated!==true || l._replyExpected!==false || l.letterType!=='personal' ||
      l.npcPlanId!==fact.p.id || l.npcMessageId!==answer.id || l.fromId!==fact.target.id ||
      l.from!==fact.view.name || l.toId!==s.me.id || l.to!==s.me.name ||
      typeof answer.content!=='string' || !answer.content || l.content!==answer.content ||
      l.sentTurn!==answer.sentTurn || l.deliveryTurn!==answer.deliveredTurn ||
      l.subjectLine!==fact.p.intent) return null;
  return {l,row};
}
function sentGreetingAt(s,displayed) {
  if (!s || !displayed || !Array.isArray(s.g._npcPlans)) return null;
  const plans=s.g._npcPlans.filter(p=>p?.id===displayed.id),p=plans[0];
  if (plans.length!==1) return null;
  const people=s.g.chars.filter(c=>stableGreetingKey(c?.id)===p.targetId || greetingNameKey(c?.name)===greetingNameKey(p.target));
  const fact=people.length===1 && sentGreeting(s,p,people[0]);
  return fact && ['name','status','turn','day'].every(k=>fact.view[k]===displayed[k]) ? fact : null;
}
export function readGreetingAnswer(displayed) {
  if (!displayed?.canReadAnswer) return null;
  const s=greetingWorld(),fact=sentGreetingAt(s,displayed);
  const paper=fact && originalGreetingAnswer(s,fact);
  return paper ? view(paper.row) : null;
}
export function sentGreetings() {
  const s=greetingWorld();
  if (!s) return [];
  const people=new Map(),names=new Map(),ids=new Map();
  for (const c of s.g.chars) if (c) {
    const id=stableGreetingKey(c.id),name=greetingNameKey(c.name);
    people.set(id,people.has(id)?null:c);
    names.set(name,(names.get(name)||0)+1);
  }
  if (!Array.isArray(s.g._npcPlans)) return [];
  for (const p of s.g._npcPlans) if (p) ids.set(p.id,(ids.get(p.id)||0)+1);
  return s.d.plans(s.g).filter(p=>p.actorId===s.me.id && p.localActivity.kind==='greeting' &&
      ids.get(p.id)===1 && names.get(greetingNameKey(people.get(p.targetId)?.name))===1)
    .map(p=>sentGreeting(s,p,people.get(p.targetId))).filter(Boolean)
    .sort((a,b)=>b.view.day-a.view.day || b.view.turn-a.view.turn).slice(0,8)
    .map(fact=>({...fact.view,canReadAnswer:!!originalGreetingAnswer(s,fact)}));
}
const greetingWithdrawals=new WeakMap();
function currentWithdrawal(s,displayed) {
  const fact=sentGreetingAt(s,displayed);
  if (!fact?.view.canWithdraw) return null;
  return {...fact,revision:fact.p.localActivity.revision,status:fact.request.status,here:s.d.exactLocation(s.me,s.g)};
}
export function offerGreetingWithdrawal(displayed) {
  const world=greetingWorld(),fact=currentWithdrawal(world,displayed);
  if (!fact) return null;
  const token=Object.freeze({});
  greetingWithdrawals.set(token,{world,fact});
  return token;
}
export function withdrawGreeting(token) {
  const before=greetingWithdrawals.get(token);
  greetingWithdrawals.delete(token);
  const world=before && greetingWorld();
  if (!world || Object.keys(world).some(k=>world[k]!==before.world[k])) return false;
  const fact=currentWithdrawal(world,before.fact.view);
  if (!fact || ['p','request','target','revision','status','here'].some(k=>fact[k]!==before.fact[k])) return false;
  const key=world.d.ticket(world.me,{planId:fact.p.id,phase:'cancel'});
  if (!key) return false;
  const receipt=world.d.submitHuman(key);
  if (receipt?.outcome!=='submitted' || receipt.planId!==fact.p.id) return false;
  try { w.TM?.NPC?.LocalAI?.wake?.('response',receipt); } catch (_) { /* Original withdrawal is already filed. */ }
  return true;
}
function localGreeting(row,g=G()) {
  const world=greetingWorld(g),l=row?.l;
  if (!world || !l || row.out || l._localActivity!==true || typeof l.id!=='string' || !l.id || l.id!==l.npcMessageId ||
      l.status!=='returned' || l._npcInitiated!==true || l._replyExpected!==false || l.toId!==world.me.id ||
      l.to!==world.me.name || !Array.isArray(g.letters) || g.letters.filter(x=>x?.id===l.id).length!==1 ||
      !Array.isArray(g._npcPlans)) return null;
  const {d,me,day}=world;
  const matches=g._npcPlans.filter(x=>x?.id===l.npcPlanId),p=matches[0],a=p?.localActivity;
  if (matches.length!==1 || !d.isPlan(p) || a.kind!=='greeting' || a.cancelSenderId || p.targetId!==me.id ||
      p.status!=='awaiting_response' || p.nextActorId!==me.id || p.actorId!==l.fromId ||
      p.actorId===me.id || p.intent!==l.subjectLine) return null;
  const authors=g.chars.filter(x=>stableGreetingKey(x?.id)===p.actorId),author=authors[0];
  if (authors.length!==1 || author?.id!==p.actorId || !greetingNameKey(author.name) || author.name!==l.from ||
      author.name!==author.name.trim() || author.alive===false || author.dead ||
      g.chars.filter(x=>greetingNameKey(x?.name)===greetingNameKey(l.from)).length!==1) return null;
  if (!Array.isArray(p.messages) || p.messages.some(m=>!m || typeof m!=='object')) return null;
  const known=p.knowledge?.[me.id],v=known && d.view(p,me);
  if (v?.nextPhase!=='respond' || v.kind!=='greeting' || known?.stage!=='awaiting_response' ||
      known.lastMessageId!==l.id || !Number.isSafeInteger(v.revision) || v.revision<1 ||
      !Number.isSafeInteger(v.termsVersion) || v.termsVersion<1) return null;
  const messages=p.messages.filter(m=>m?.id===l.id),m=messages[0],proof=m?.deliveryRef;
  if (messages.length!==1 || m.kind!=='request' || m.status!=='delivered' || m.sourceId!==p.id ||
      m.fromId!==author.id || m.toId!==me.id || m.content!==l.content || !m.content ||
      m.termsVersion!==v.termsVersion || known.termsVersion!==v.termsVersion ||
      !Number.isSafeInteger(g.turn) || !Number.isSafeInteger(m.sentTurn) || !Number.isSafeInteger(m.deliveredTurn) ||
      m.sentTurn<1 || m.sentTurn>m.deliveredTurn || m.deliveredTurn>g.turn ||
      l.sentTurn!==m.sentTurn || l.deliveryTurn!==m.deliveredTurn || !Number.isFinite(day) ||
      !Number.isFinite(m.sentDay) || !Number.isFinite(m.deliveredDay) || m.sentDay>m.deliveredDay || m.deliveredDay>day ||
      proof?.id!=='daily-delivery:'+m.id || proof.sourceMessageId!==m.id || proof.fromId!==author.id ||
      proof.toId!==me.id || proof.termsVersion!==v.termsVersion) return null;
  return {...world,plan:p,m,l,author,revision:v.revision,terms:v.termsVersion,body:m.content,
    from:l.from,to:l.to,subject:l.subjectLine};
}
const greetingOffers = new WeakMap();
export function offerLocalGreeting(id,displayed) {
  const proof = localGreeting(byId(id));
  if (!proof || displayed?.localGreeting!==true || displayed.id!==id || displayed.out ||
      displayed.content!==proof.body || displayed.from!==proof.from || displayed.to!==proof.to) return null;
  const token=Object.freeze({});
  greetingOffers.set(token,proof);
  return token;
}
export function replyLocalGreeting(token,response) {
  const before=greetingOffers.get(token);
  greetingOffers.delete(token);
  if (!before || !['warm','brief','reject'].includes(response)) return false;
  const now=localGreeting(byId(before.l.id));
  if (!now || Object.keys(now).some(k=>now[k]!==before[k])) return false;
  const key=now.d.ticket(now.me,{planId:now.plan.id,phase:'respond'});
  if (!key) return false;
  const receipt=now.d.submitHuman(key,{response});
  if (!['submitted','completed'].includes(receipt?.outcome) || receipt.planId!==now.plan.id) return false;
  try { w.TM?.NPC?.LocalAI?.wake?.('response',receipt); } catch (_) { /* The received original choice is already submitted. */ }
  return true;
}
// The addressee of a first, actually forwarded introduction can answer
// only on that exact received paper. The original intermediary still has
// to relay the response; a human choice is not itself a new contact.
function localIntroduction(row,world=greetingWorld()) {
  const l=row?.l;
  if (!world || row.out || l?.subjectLine!=='请求引见' || l._localActivity!==true ||
      l._npcInitiated!==true || l._replyExpected!==false || l.letterType!=='personal' ||
      l.status!=='returned' || !l.id || l.npcMessageId!==l.id ||
      l.toId!==world.me.id || l.to!==world.me.name || !Array.isArray(world.g._npcPlans) ||
      !Array.isArray(world.g.letters) || world.g.letters.filter(x=>x?.id===l.id).length!==1) return null;
  const {g, d, me, day}=world;
  const plans=g._npcPlans.filter(p=>p?.id===l.npcPlanId), p=plans[0], a=p?.localActivity;
  if (plans.length!==1 || !d.isPlan(p) || p.type!=='ordinary_interaction' || a.kind!=='introduction' ||
      a.definitionVersion!==1 || a.contactMode!=='correspondence' || a.termsVersion!==1 ||
      a.deferrals!==0 || a.contact || a.cancelSenderId || a.thirdResponse || a.thirdPartyId!==me.id ||
      p.status!=='awaiting_third' || p.nextActorId!==me.id || p.intent!==l.subjectLine ||
      !Array.isArray(p.messages) || p.messages.length!==3 || !Array.isArray(p.steps)) return null;
  const middle=d.greetingCharacter(g,p.targetId,l.from);
  const sender=d.greetingCharacter(g,p.actorId,p.actor);
  if (!middle || !sender || new Set([me.id,middle.id,sender.id]).size!==3 ||
      l.fromId!==middle.id || middle.dead || middle.alive===false || sender.dead || sender.alive===false) return null;
  const [request,promise,offer]=p.messages;
  const proof=dailyStep(g,p,offer,middle.id,'forward','introduction');
  if (!proof || ![request,promise,offer].every(m=>m?.id && m.channel==='local' && m.sourceId===p.id &&
      m.termsVersion===1 && greetingDelivery(m,world)) ||
      new Set(p.messages.map(m=>m.id)).size!==3 ||
      request.kind!=='request' || request.fromId!==sender.id || request.toId!==middle.id ||
      promise.kind!=='response' || promise.data?.response!=='accept' || promise.fromId!==middle.id || promise.toId!==sender.id ||
      offer.kind!=='introduction_offer' || offer.id!==l.id || offer.fromId!==middle.id || offer.toId!==me.id ||
      typeof offer.content!=='string' || !offer.content.trim() || offer.content!==l.content ||
      offer.sentTurn!==l.sentTurn || offer.deliveredTurn!==l.deliveryTurn ||
      request.deliveredDay>promise.sentDay || promise.deliveredDay>offer.sentDay ||
      !Array.isArray(offer.data?.publicParticipants) || offer.data.publicParticipants.length!==1 ||
      offer.data.publicParticipants[0]?.id!==sender.id || offer.data.publicParticipants[0]?.name!==sender.name) return null;
  const known=p.knowledge?.[me.id], v=known && d.view(p,me);
  if (known?.lastMessageId!==offer.id || known.stage!=='awaiting_third' || known.termsVersion!==1 ||
      v?.nextPhase!=='respond' || !Number.isSafeInteger(v.revision) || v.revision!==proof.step.afterRevision+1 ||
      !Number.isFinite(v.expiresDay) || day>v.expiresDay) return null;
  return {...world, l, p, offer, proof:proof.receipt, revision:v.revision, content:offer.content, from:l.from, to:l.to};
}
const introductionOffers=new WeakMap();
export function offerLocalIntroduction(id,displayed) {
  const original=localIntroduction(byId(id));
  if (!original || !displayed?.localIntroduction || displayed.id!==id || displayed.out ||
      displayed.content!==original.content || displayed.from!==original.from || displayed.to!==original.to ||
      original.d.budget(original.me,original.g).steps>=original.d.config.dailySteps) return null;
  const token=Object.freeze({});
  introductionOffers.set(token,original);
  return token;
}
export function replyLocalIntroduction(token,response) {
  const before=introductionOffers.get(token);
  introductionOffers.delete(token);
  if (!before || !['accept','reject'].includes(response)) return false;
  const now=localIntroduction(byId(before.l.id));
  if (!now || Object.keys(now).some(key=>now[key]!==before[key])) return false;
  const ticket=now.d.ticket(now.me,{planId:now.p.id,phase:'respond'});
  if (!ticket) return false;
  const receipt=now.d.submitHuman(ticket,{response});
  return receipt?.outcome==='submitted' && receipt.planId===now.p.id;
}
export function letter(id) {
  const row = byId(id);
  if (!row) return null;
  const v = view(row), checked = documentReplyProof(row);
  if (v.localGreetingLetter && localGreeting(row)) v.localGreeting=true;
  if (v.localIntroductionLetter && localIntroduction(row)) v.localIntroduction=true;
  if (checked) {
    v[documentField(checked.kind)] = checked.ready ? 'ready' : checked.due ? 'waiting' : 'unverified';
    if (checked.due && checked.kind==='agreement') v.documentAgreementDue = checked.due;
    if (checked.due && checked.kind==='delivery') v.documentDeliveryDue = checked.due;
    if (!checked.ready) v.can.reply = v.awaiting = false;
  }
  return v;
}
// 截获的他人密函（内核在推演里记的 NPC 私下往来），近五个月
export function intercepted() {
  const g = G();
  const f = fn('_hyTurnsForMonths');
  const span = f ? f(5) : 5;
  return (g._npcCorrespondence || []).filter((c) => c && g.turn - c.turn <= span)
    .map((c) => ({ from: c.from || '', to: c.to || '', date: dateOf(c.turn), content: String(c.content || c.summary || ''), implication: c.implication || '' })).reverse();
}
const isFresh = ({ l, out }) => out ? replyNew(l) : !l._playerRead && l.status !== 'traveling';
export function unreadTotal() {
  let total = 0;
  for (const row of correspondence()) if (isFresh(row)) total++;
  return total;
}
// 新到的是谁写来的（书案上的菱章悬停时列名），要紧的在前
export function freshFrom() {
  const rows = [];
  for (const row of correspondence()) if (isFresh(row)) rows.push(view(row));
  return [...new Set(rows.sort(byUrgency).map((v) => (v.out ? v.to : v.from)))];
}
const byUrgency = (a, b) => (b.hot - a.hot) || (b.at - a.at);
// 以信为准的几摞（keep：这一趟进来时新到的，读过了也留在原处，不让列表跳）。每条带写信人的像与职衔
// 标记过的、近来读过的也在：原先读完就只能回名册一个个人去翻
const RECENT_MAX = 8;
// A local request has no legacy free-text reply. A read copy still belongs
// in 待复 while the original activity and receipt ask this person to answer.
const waitingGreetings=new WeakMap();
export function pendingGreetingLetter(row) {
  const before=waitingGreetings.get(row);
  if (!before || row.id!==before.l.id) return null;
  const now=localGreeting(byId(row.id));
  if (!now || Object.keys(now).some(k=>now[k]!==before[k])) return null;
  return letter(row.id);
}
export function inbox(keep = null,{skipLocalGreetings=false}={}) {
  const box = { fresh: [], waiting: [], transit: [], trouble: [], starred: [], recent: [] };
  const rest = [];
  const held = (v) => !!(keep && keep.has(v.id));
  // Discard settled history cheaply before doing any original-paper checks.
  const g=G(),pendingIds=new Set(),introductionIds=new Set();
  if (Array.isArray(g._npcPlans)) for (const p of g._npcPlans) {
    const a=p?.localActivity;
    if (!skipLocalGreetings && p?.status==='awaiting_response' && a?.kind==='greeting' &&
        p.targetId===g.playerCharacterId) pendingIds.add(p.id);
    if (p?.status==='awaiting_third' && a?.kind==='introduction' && a.thirdPartyId===g.playerCharacterId) introductionIds.add(p.id);
  }
  const introWorld=introductionIds.size ? greetingWorld(g) : null;
  for (const entry of correspondence()) {
    const { l } = entry;
    if (skipLocalGreetings && isLocalGreetingLetter(l)) continue;
    const v = view(entry);
    const c = (G().chars || []).find((x) => x && x.name === (v.out ? v.to : v.from));
    const row = { ...v, who: { name: v.out ? v.to : v.from, title: c ? c.officialTitle || c.title || '' : '', portrait: c ? c.portrait || '' : '' } };
    let filed = false;
    if (v.out) {
      if (v.replyNew || (held(v) && v.reply)) { box.fresh.push(row); filed = true; }
      if (v.can.bypass || v.can.resend || v.lost) { box.trouble.push(row); filed = true; } else if (l.status === 'traveling' || l.status === 'replying') { box.transit.push(row); filed = true; }
    } else if (v.inFlight) { box.transit.push(row); filed = true; }
    else if (v.unread || held(v)) { box.fresh.push(row); filed = true; }
    else if (v.awaiting) { box.waiting.push(row); filed = true; }
    else if (v.localGreetingLetter && pendingIds.has(l.npcPlanId)) {
      const proof=localGreeting(entry,g);
      if (proof) {
        row.localGreeting=true;
        row.awaiting=true;
        waitingGreetings.set(row,proof);
        box.waiting.push(row);
        filed=true;
      }
    }
    else if (v.localIntroductionLetter && introductionIds.has(l.npcPlanId) &&
        introWorld && localIntroduction(entry,introWorld)) {
      row.localIntroduction=true;
      row.awaiting=true;
      box.waiting.push(row);
      filed=true;
    }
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
export function markAllRead({skipLocalGreetings=false}={}) {
  for (const row of correspondence()) if (isFresh(row) && (!skipLocalGreetings || !isLocalGreetingLetter(row.l))) read(row);
}
// 这封信几日能到、回书几日可望：同内核 sendLetter 的算法（密使一倍半，回书路程两倍加三日）
export function reach(name, urgency, sendMode) {
  const f = fn('calcLetterDays');
  const c = (G().chars || []).find((x) => x && x.name === name);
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
  const checked = documentReplyProof(row,g);
  if (checked && !checked.ready) return null;
  if (checked?.kind==='agreement') return [['','请选是否改约'],['accept','接受改约'],['reject','不接受改约']];
  if (checked?.kind==='delivery') return [['deliver','提交所写文书']];
  if (checked?.kind==='feedback') return [['','请选择怎么回示'],['ack','仅确认收悉'],['satisfied','确有帮助'],['unsatisfied','还需改进']];
  const ledger = w.TM && w.TM.NPC && w.TM.NPC.ActionLedger;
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

// A first private reply is an explicit response to the paper that opened
// its composer, not to whatever currently occupies this ID or phase.
const documentReplyOffers = new WeakMap();
function replySnapshot(check) {
  if (!check?.ready) return null;
  const {g,l,p,m,me,task,kind,counter,due,witness}=check;
  return {g,l,p,m,me,task,kind,counter,due,witness,turn:g.turn,campaign:g._campaignId,line:g._timelineId,
    sid:g.sid,load:w._tmLoadGen,body:l.content,subject:l.subjectLine,sender:l.from,
    revision:p.revision,termsVersion:p.termsVersion};
}
export function offerDocumentReply(id, displayed) {
  const row = byId(id);
  const check = documentReplyProof(row);
  if (!check?.ready || !displayed || displayed.out || displayed.id !== id ||
      displayed[documentField(check.kind)] !== 'ready' || displayed.content !== row.l.content ||
      displayed.from !== row.l.from || displayed.to !== row.l.to || displayed.status !== row.l.status ||
      (check.kind==='agreement' && displayed.documentAgreementDue !== check.due) ||
      (check.kind==='delivery' && displayed.documentDeliveryDue !== check.due) ||
      !check.g._campaignId || !check.g._timelineId || check.g.busy || check.g._endTurnCommitPending) return null;
  const ticket = Object.freeze({});
  documentReplyOffers.set(ticket, replySnapshot(check));
  return ticket;
}
export function retireDocumentReply(ticket) { documentReplyOffers.delete(ticket); }
function takeDocumentReply(ticket, check) {
  const before=documentReplyOffers.get(ticket);
  retireDocumentReply(ticket);
  const now=replySnapshot(check);
  return !!before && !!now && !now.g.busy && !now.g._endTurnCommitPending &&
    Object.keys(now).every(key => now[key] === before[key]);
}

// ---------- 遣使 ----------
// opts：{ content, targets, urgency, letterType, cipher, sendMode, agent, replyingTo, planChoice }。
// 内核成败都以 toast 告知（总线 kernel:toast）；这里按 GM.letters 是否新增（计划来函则看原函是否已回应）判成败
export function send(opts, { groupDraft = false } = {}) {
  const f = fn('sendLetter');
  if (!f) throw new Error('内核缺 sendLetter');
  const g = G();
  const before = (g.letters || []).length;
  const isolatedGroup = groupDraft && w.TM?.Referee?.Rehearsal?.ownsView(g, w.P);
  const orig = opts.replyingTo ? byId(opts.replyingTo) : null;
  const check = documentReplyProof(orig,g);
  const { documentReplyTicket, ...originalOptions } = opts;
  if (check?.ready && (!Array.isArray(opts.targets) || opts.targets.length!==1 || opts.targets[0]!==check.l.from)) {
    retireDocumentReply(documentReplyTicket);
    fn('toast')?.('收件人不符，未寄；请核对原函。');
    return {ok:false,count:0};
  }
  if (check?.ready && check.kind==='agreement' && !['accept','reject'].includes(opts.planChoice)) {
    fn('toast')?.('请明确选择是否改约；尚未寄出。');
    return { ok: false, count: 0 };
  }
  if (check?.ready && check.kind==='feedback' && !['ack','satisfied','unsatisfied'].includes(opts.planChoice)) {
    fn('toast')?.('请明确选择怎样回示；尚未寄出。');
    return {ok:false,count:0};
  }
  if (check?.ready && check.kind==='delivery' &&
      (opts.planChoice!=='deliver' || typeof opts.content!=='string' || !opts.content.trim())) {
    fn('toast')?.('请写好要交付的文书；尚未寄出。');
    return {ok:false,count:0};
  }
  // A retired ticket must not fall through into another phase or older path.
  if ((documentReplyTicket || check) && !takeDocumentReply(documentReplyTicket,check)) {
    fn('toast')?.('请重新展开当前原请书再回；草稿未寄。');
    return { ok: false, count: 0 };
  }
  if (opts.replyingTo && (!orig || !view(orig).can.reply)) return { ok: false, count: 0 };
  f(originalOptions);
  const added = (G().letters || []).length - before;
  const ok = added > 0 || !!(orig && orig.l.npcPlanId && orig.l._playerReplied);
  // The screen clears its own group draft after success. The individual
  // recipients' drafts are not the text that was sent from that composer.
  if (ok && !isolatedGroup) for (const t of opts.targets || []) setDraft(t, '');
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
