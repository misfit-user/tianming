// 诏书（「令」一渠道，元首档）：草稿、议事清册、帝王私行、已颁之诏、往期诏令档案、有司润色。
// 内核过回合时从老界面五个诏令框（#edict-pol/mil/dip/eco/oth）与行止框（#xinglu-pub）读诏令（tm-endturn-prep.js _endTurn_collectInput），
// 读之前还会先把「正式草稿」同步进这些框。老界面每次重绘都整个重建这些框，所以新前端不拿它们当存稿处：
// 草稿存于本页内存与本机（按剧本、战役、读档代次隔离），并通过 _tmNewUiEdictBridge 接入内核存读档（GM._savedEdictDrafts）
// 与附身换人，推演前一刻写进老框（inject）并清掉旧正式草稿免得回灌。
const w = window;
const G = () => w.GM || {};

export const CATS = [['political', 'edict-pol', '政令'], ['military', 'edict-mil', '军令'], ['diplomatic', 'edict-dip', '外交'], ['economic', 'edict-eco', '经济'], ['other', 'edict-oth', '其他']];
const ALL_FIELDS = [...CATS.map(([key, id]) => [key, id]), ['xinglu', 'xinglu-pub']];
const KEY = 'tm_ui_edict_draft';
const baseStamp = (g = G()) => `${(g && g.sid) || ''}@${(g && g._campaignId) || ''}@${w._tmLoadGen || 0}`;
const charKey = (g = G()) => {
  const cur = g || {};
  const pi = cur.playerInfo || {};
  const id = cur.playerCharacterId || pi.characterId || '';
  return String(id || '_default');
};
const empty = () => ({ political: '', military: '', diplomatic: '', economic: '', other: '', xinglu: '' });
let memStore = null;

function readStore(g = G()) {
  const stamp = baseStamp(g);
  if (memStore && memStore.stamp === stamp && memStore.byChar && typeof memStore.byChar === 'object') {
    return memStore;
  }
  try {
    const raw = JSON.parse((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem(KEY) || 'null');
    if (raw && raw.stamp === stamp) {
      if (raw.byChar && typeof raw.byChar === 'object') {
        memStore = raw;
        return raw;
      }
      if (raw.text && typeof raw.text === 'object') {
        memStore = { stamp: raw.stamp, byChar: { [charKey(g)]: raw.text } };
        return memStore;
      }
    }
  } catch (_e) { /* 读不出就当空稿 */ }
  memStore = { stamp, byChar: {} };
  return memStore;
}

function writeStore(store) {
  memStore = store;
  try {
    if (!store.byChar || Object.keys(store.byChar).length === 0) (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).removeItem(KEY);
    else (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem(KEY, JSON.stringify(store));
  } catch (_e) { /* 本机存不下：留在 memStore 内存里 */ }
}

function toKernelMap(d) {
  const out = {};
  if (!d || typeof d !== 'object') return out;
  for (const [key, id] of ALL_FIELDS) {
    const v = d[key];
    if (typeof v === 'string' && v.trim()) out[id] = v;
  }
  return out;
}

function firstNonEmpty(obj, keys) {
  if (!obj || typeof obj !== 'object') return '';
  for (const k of keys) {
    if (typeof obj[k] === 'string' && obj[k].trim()) return obj[k];
  }
  return '';
}

function fromKernelMap(map, phase8Store) {
  const d = empty();
  if (map && typeof map === 'object') {
    for (const [key, id] of ALL_FIELDS) {
      if (typeof map[id] === 'string' && map[id].trim()) d[key] = map[id];
      else if (typeof map[key] === 'string' && map[key].trim()) d[key] = map[key];
    }
  }
  if (phase8Store && typeof phase8Store === 'object') {
    const p8 = phase8Store.edictDrafts && typeof phase8Store.edictDrafts === 'object' ? phase8Store.edictDrafts : null;
    if (!d.political) {
      d.political = firstNonEmpty(p8, ['policy', 'political'])
        || (Array.isArray(phase8Store.edictDraft) && phase8Store.edictDraft.length ? phase8Store.edictDraft.join('\n').trim() : '');
    }
    if (!d.military) d.military = firstNonEmpty(p8, ['military']);
    if (!d.diplomatic) d.diplomatic = firstNonEmpty(p8, ['diplomatic', 'diplomacy']);
    if (!d.economic) d.economic = firstNonEmpty(p8, ['finance', 'economic', 'economy']);
    if (!d.other) d.other = firstNonEmpty(p8, ['other', 'private']);
    if (!d.xinglu && typeof phase8Store.playerAction === 'string' && phase8Store.playerAction.trim()) {
      d.xinglu = phase8Store.playerAction;
    }
  }
  return d;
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

// 同步写入 detached 快照上的 _phase8FormalDrafts（绝不改活 GM）：
// 让新前端存的档切回老御案也能见草稿，同时清掉旧御案残稿免得读档兜底复活。
function mirrorToPhase8Snapshot(targetGM, d) {
  if (!targetGM || targetGM === w.GM) return;
  const store = targetGM._phase8FormalDrafts;
  if (!store || typeof store !== 'object' || Array.isArray(store)) return;
  const next = {};
  if (d.political && d.political.trim()) { next.policy = d.political; next.political = d.political; }
  if (d.military && d.military.trim()) next.military = d.military;
  if (d.diplomatic && d.diplomatic.trim()) next.diplomatic = d.diplomatic;
  if (d.economic && d.economic.trim()) { next.finance = d.economic; next.economic = d.economic; }
  if (d.other && d.other.trim()) { next.other = d.other; next.private = d.other; }
  store.edictDraft = [];
  store.edictDrafts = next;
  store.playerAction = (d.xinglu && d.xinglu.trim()) ? d.xinglu : '';
}

export function draft() {
  const store = readStore();
  const cur = store.byChar[charKey()];
  return cur && typeof cur === 'object' ? { ...empty(), ...cur } : empty();
}
export function setDraft(patch) {
  const store = readStore();
  const key = charKey();
  const next = { ...empty(), ...(store.byChar[key] || {}), ...patch };
  if (Object.values(next).some((v) => String(v || ''))) store.byChar[key] = next;
  else delete store.byChar[key];
  writeStore(store);
  return next;
}
export function clearDraft() {
  const store = readStore();
  delete store.byChar[charKey()];
  writeStore(store);
}
export function hasAny(d = draft()) {
  return Object.values(d).some((v) => String(v || '').trim());
}

// 供内核存档准备（_prepareGMForSave）与附身封存（TM.Player.possess）读取新前端现行草稿。
// 返回 null 表示目标快照不是当前活局（例如新建未切入的世界），内核按原逻辑处理不串稿。
export function exportForSave(targetGM) {
  if (!matchesLive(targetGM)) return null;
  const d = draft();
  mirrorToPhase8Snapshot(targetGM, d);
  return toKernelMap(d);
}

// 供内核读档恢复（_restoreSavedFields）与读档回滚同步写入新前端草稿存储。
export function restoreFromLoad(savedMap, targetGM, opts) {
  const g = targetGM || G();
  const store = { stamp: baseStamp(g), byChar: {} };
  const skipP8 = !!(opts && opts.skipPhase8Fallback);
  const p8 = !skipP8 && g && g._phase8FormalDrafts && typeof g._phase8FormalDrafts === 'object' ? g._phase8FormalDrafts : null;
  const active = fromKernelMap(savedMap, p8);
  if (hasAny(active)) store.byChar[charKey(g)] = active;
  const pd = g && g._personDrafts && typeof g._personDrafts === 'object' ? g._personDrafts : null;
  if (pd) {
    for (const [cid, bundle] of Object.entries(pd)) {
      if (!bundle || !bundle.edicts || typeof bundle.edicts !== 'object') continue;
      const cd = fromKernelMap(bundle.edicts, null);
      if (hasAny(cd)) store.byChar[String(cid)] = cd;
    }
  }
  writeStore(store);
  return active;
}

// 附身换人后按内核落到当前角色的草稿同步回来（无草稿则清当前角色槽位）
export function syncFromPossess(targetGM) {
  const g = targetGM || G();
  const store = readStore(g);
  const key = charKey(g);
  const restored = fromKernelMap(g && g._savedEdictDrafts, null);
  if (hasAny(restored)) store.byChar[key] = restored;
  else delete store.byChar[key];
  writeStore(store);
  return draft();
}

export function installBridge() {
  w._tmNewUiEdictBridge = {
    exportForSave,
    restoreFromLoad,
    clearCommitted: clearDraft
  };
}

// 老界面的框不在（还没重绘出来）就补一个隐形的，内核照样读得到（官制任命等也经此读写政令框）
export function legacyInput(id) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('textarea');
    el.id = id;
    el.dataset.newuiEdict = '1';
    el.style.display = 'none';
    document.body.append(el);
  }
  return el;
}
export function inject() {
  const d = draft();
  const bridge = w.TMPhase8FormalBridge;
  try { if (bridge && typeof bridge.clearEdictDrafts === 'function') bridge.clearEdictDrafts(); } catch (_e) { /* 清不掉不碍：正式草稿为空时不会回灌 */ }
  for (const [key, id] of CATS) legacyInput(id).value = d[key] || '';
  legacyInput('xinglu-pub').value = d.xinglu || '';
  return d;
}

// 诏书起首：按剧本朝代——明清「奉天承运 皇帝诏曰」，唐宋制书「门下」，其余「诏曰」
export function header() {
  const P = w.P || {};
  const sc = typeof w.findScenarioById === 'function' ? w.findScenarioById(G().sid) : null;
  const dyn = String((sc && (sc.dynasty || sc.era)) || P.dynasty || '');
  if (/明|清/.test(dyn)) return ['奉天承運', '皇帝詔曰'];
  if (/唐|宋/.test(dyn)) return ['門下'];
  return ['詔曰'];
}

// 议事清册：奏疏、问对、朝议等处摘来、尚未用过的建言
// 特科、书院诸建议可先问本部（恩科、童子科问礼部，武举问兵部，书院问学政）：同老御案清册条上那枚小钮
const ASK = [['_enkeSubtype', '_kjG2OpenLibuEnkeWendui', '问礼部'], ['_wujuSubtype', '_kjG3OpenBingbuWujuWendui', '问兵部'],
  ['_schoolSubtype', '_kjpHOpenLibuSchoolWendui', ''], ['_tongziSubtype', '_kjG5OpenLibuTongziWendui', '问礼部']];
function askOf(s) {
  const a = ASK.find(([k, f]) => s[k] && typeof w[f] === 'function');
  if (!a) return null;
  let label = a[2];
  if (!label) { try { label = typeof w._kjpHGetXuezhengLabel === 'function' ? String(w._kjpHGetXuezhengLabel()).slice(0, 4) : '问学政'; } catch (_e) { label = '问学政'; } }
  return { fn: a[1], label };
}
function suggestionRows() {
  const g = G();
  return w._ltSuggestionRows ? w._ltSuggestionRows(g) : (g._edictSuggestions || []).map(s => s && s.source !== '鸿雁' ? s : null);
}
export function askDept(i) {
  const s = suggestionRows()[i];
  const a = s && askOf(s);
  if (!a) throw new Error('此条无部可问');
  return w[a.fn]() !== false;
}
export function suggestions() {
  return suggestionRows().map((s, i) => s && ({ i, source: s.source || '', from: s.from || '', content: String(s.content || s.text || ''), turn: s.turn, used: !!s.used, topic: s.topic || '',
    ask: (s && askOf(s) || {}).label || '' }))
    .filter((s) => s && !s.used && s.content);
}
export function useSuggestion(i, content) {
  const s = suggestionRows()[i];
  if (!s || s.used || (content != null && content !== String(s.content || s.text || ''))) return false;
  s.used = true;
  return true;
}
// 摘一条进议事清册（同现行右栏 rightAddEdictSuggestion 的形状）
export function suggest(source, from, topic, content) {
  const g = w.GM;
  if (!g || !content) return false;
  if (!g._edictSuggestions) g._edictSuggestions = [];
  g._edictSuggestions.push({ source: source || '', from: from || '', topic: topic || '', content, turn: g.turn || 1, used: false });
  try { if (typeof w._renderEdictSuggestions === 'function') w._renderEdictSuggestions(); } catch (_e) { /* 老界面没开着也无妨 */ }
  return true;
}

// 帝王私行：至多三项（TyrantActivitySystem 自己管上限并提示）
export function privateActs() {
  const defs = w.TYRANT_ACTIVITIES || [];
  const sel = (w.TyrantActivitySystem && w.TyrantActivitySystem.selectedActivities) || [];
  return defs.map((a) => ({ id: a.id, name: a.name || a.id, category: a.category || '', desc: a.desc || '', on: sel.includes(a.id) }));
}
export function togglePrivate(id) {
  if (w.TM?.Referee?.Rehearsal?.partition?.() && !privateCraft()?.active) throw new Error('此卷的私行只供查阅');
  if (!w.TyrantActivitySystem || typeof w.TyrantActivitySystem.toggle !== 'function') throw new Error('内核缺 TyrantActivitySystem');
  w.TyrantActivitySystem.toggle(id);
}

export function privateCraft(){ return w.TM?.Referee?.Rehearsal?.craftView?.(); }
export function preparePrivateCraft(){ return w.TM?.Referee?.Rehearsal?.prepareCraft?.(); }
export function doPrivateCraft(ticket){ return w.TM?.Referee?.Rehearsal?.confirmCraft?.(ticket); }

// 本回合已颁行的整篇诏书（有司润色后「颁行天下」者），会整体并入推演
export function promulgated() {
  const turn = G().turn;
  return (Array.isArray(G().edicts) ? G().edicts : []).filter((e) => e && e.turn === turn && e.status === 'promulgated').map((e) => ({ id: e.id, text: String(e.text || ''), style: e.styleLabel || '' }));
}

// 往期诏令档案：已下诏令的执行情况
const STATUS = { pending: '待办', executing: '施行中', partial: '部分施行', obstructed: '受阻', completed: '已成', failed: '未成', pending_delivery: '驿递中', cancelled: '已罢' };
export function archive(limit = 80) {
  const turn = G().turn;
  return (G()._edictTracker || []).filter((e) => e && e.turn < turn).slice(-limit).reverse().map((e) => ({
    turn: e.turn, category: e.category || '', content: String(e.content || ''), status: STATUS[e.status] || e.status || '', feedback: String(e.feedback || ''),
    progress: typeof e.progressPercent === 'number' ? e.progressPercent : null, assignee: e.assignee || ''
  }));
}

// 有司润色：借老面板的流程（它从诏令框取字、等 AI、把结果写进 #edict-polished-text），取回润色稿给新前端改；
// 颁行或入档时把改定的字放回去再调它的 _applyPolishedEdict。没有密钥时内核直接把合并稿当润色稿
export const STYLES = [['elegant', '典雅骈文'], ['concise', '简洁明快'], ['ornate', '华丽文藻'], ['plain', '白话文言']];
const orderFields = (d) => Object.fromEntries(CATS.map(([key]) => [key, d[key]]));
const rehearsal = () => w.TM?.Referee?.Rehearsal;
let currentPolish;
function livePublication(p, g = G()) {
  if (!p || p !== currentPolish || p.g !== g || p.p !== w.P || p.stamp !== baseStamp(g) || p.turn !== g.turn ||
      p.actor !== charKey(g) || g.busy || g._endTurnBusy || g._endTurnCommitPending || !rehearsal()?.ownsView?.(g, w.P)) return false;
  const live = draft();
  return CATS.every(([key]) => live[key] === p.orders[key]);
}
export async function polish(style = 'elegant') {
  if (typeof w._polishEdicts !== 'function') throw new Error('内核缺 _polishEdicts');
  const g = G(), trial = rehearsal()?.partition();
  let publication = null;
  const old = document.getElementById('edict-polished-text');
  if (trial) {
    // In the isolated preview the older form is only a temporary carrier for
    // these five fields. It must not clear unrelated drafts or mirror 行止.
    publication = currentPolish = Object.freeze({ g, p: w.P, stamp: baseStamp(g), turn: g.turn, actor: charKey(g), orders: Object.freeze(orderFields(draft())) });
    if (!livePublication(publication, g)) throw new Error('当前案前不可润色，请回本位再定稿');
    for (const [key, id] of CATS) legacyInput(id).value = publication.orders[key] || '';
  } else inject();
  const sel = document.getElementById('edict-polish-style');
  if (sel) sel.value = style;
  await w._polishEdicts();
  const ta = document.getElementById('edict-polished-text');
  if (trial && (!livePublication(publication) || !ta || ta === old)) return { text: '', publication: null };
  return { text: ta ? String(ta.value || '') : '', publication };
}
export function applyPolished(text, mode, publication) {
  const trial = rehearsal()?.partition(), g = G();
  if ((trial || publication) && !livePublication(publication, g)) throw new Error('案上的原稿或所扮已变，请重新定稿');
  const ta = document.getElementById('edict-polished-text');
  if (!ta || typeof w._applyPolishedEdict !== 'function') throw new Error('润色稿已失，请重新润色');
  const prior = trial ? new Set((Array.isArray(g.edicts) ? g.edicts : []).map(e => e?.id)) : null;
  if (trial && !text.trim()) throw new Error('诏书内容为空，尚未颁行或入档');
  ta.value = text;
  w._applyPolishedEdict(mode === 'keep' ? 'keep' : 'replace');
  if (!trial) return;
  const record = g.edicts?.at(-1);
  if (!livePublication(publication, g) || !record?.id || prior.has(record.id) ||
      record.turn !== g.turn || record.source !== 'polish' || record.text !== text.trim() ||
      record.status !== (mode === 'keep' ? 'draft' : 'promulgated')) throw new Error('原诏未颁行或入档，案上草稿仍保留');
  currentPolish = null;
  if (mode !== 'keep') setDraft(orderFields(empty()));
}
