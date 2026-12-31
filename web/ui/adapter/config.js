// 典章（设置）的内核接口：AI 连接（主、次、生图）、体检、拉取模型、玩法开关、音量。
// 存法照老面板（tm-patches.js 的 sSaveAPI、sSaveSecondaryAPI、_sSaveImgAPI、_togglePConf），但不经老 DOM：
// 直接写 P.ai／P.conf，本机 localStorage「tm_api」「tm_api_image」，再 saveP()。写前先问存储可写否（TM_SaveDB.assertWritable）。
import * as clock from './clock.js';
const w = window;
const rehearsal = () => !!w.TM?.RefereeRehearsalStorage?.name;
const offlineError = () => ({ok:false,error:'离线预演不配置或调用联网模型。'});
const Pj = () => w.P || {};
const conf = () => { const p = Pj(); p.conf = p.conf || {}; return p.conf; };

function writableError() {
  try { if (w.TM_SaveDB && typeof w.TM_SaveDB.assertWritable === 'function') w.TM_SaveDB.assertWritable(); return ''; } catch (e) { return e.message || String(e); }
}
function persistAi() {
  const text = JSON.stringify(Pj().ai);
  (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem('tm_api', text);
  if ((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem('tm_api') !== text) throw new Error('配置写后回读不一致');
  try { if (typeof w.tmApplyInsecureTlsConfig === 'function') w.tmApplyInsecureTlsConfig(); } catch (_e) { /* 放行白名单刷新失败不碍保存 */ }
  if (typeof w.saveP === 'function') w.saveP({ light: true });
}

// 服务商预设：选中只填地址（Model_ID 由玩家自填，示例仅作提示——方舟等家的 Model_ID 是接入点 ID）
export function presets() {
  if (rehearsal()) return [];
  return Object.entries(w.TM_PROVIDER_PRESETS || {}).map(([id, p]) => ({
    id, name: p.name, url: p.url || '', model: p.model || '', keyHint: p.keyHint || '', modelHint: String(p.modelHint || '').replace(/<[^>]+>/g, '')
  }));
}

export function getWebCorsProxy() {
  if (rehearsal()) return '';
  if (typeof w._tmGetWebCorsProxyUrl === 'function') return w._tmGetWebCorsProxyUrl();
  try { return String((conf().webCorsProxyUrl || (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem('tm_web_cors_proxy') || '')).trim(); }
  catch (_e) { return String(conf().webCorsProxyUrl || '').trim(); }
}

export function setWebCorsProxy(url, opts) {
  if (rehearsal()) return offlineError();
  if (typeof w._tmSetWebCorsProxyUrl === 'function') return w._tmSetWebCorsProxyUrl(url, opts);
  const v = String(url == null ? '' : url).trim();
  if (v) conf().webCorsProxyUrl = v; else delete conf().webCorsProxyUrl;
  if (!(opts && opts.transient)) {
    try { if (v) (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem('tm_web_cors_proxy', v); else (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).removeItem('tm_web_cors_proxy'); } catch (_e) {}
  }
  return { ok: true, url: v };
}

// 某一路的现值。主 API 从未配过（无 Key 且地址、模型仍是出厂 OpenAI 默认）时各栏留空
export function aiConfig(tier = 'primary') {
  if (rehearsal()) return { key:'',url:'',model:'',configured:false };
  const ai = Pj().ai || {};
  const c = tier === 'secondary' ? ai.secondary || {} : ai;
  const virgin = tier === 'primary' && typeof w._sAiVirgin === 'function' && w._sAiVirgin();
  return {
    key: virgin ? '' : c.key || '', url: virgin ? '' : c.url || '', model: virgin ? '' : c.model || '', provider: c.provider || '',
    temp: ai.temp ?? 0.8, mem: ai.mem ?? 20, contextK: conf().contextSizeK || 0,
    firstResponseTimeoutSec: Math.max(0, Math.round((Number(c.firstResponseTimeoutMs) || 0) / 1000)),
    webCorsProxyUrl: tier === 'primary' ? getWebCorsProxy() : '',
    thinking: typeof c.thinking === 'boolean' ? c.thinking : null, thinkingProtocol: c.thinkingProtocol || 'auto',
    enabled: tier === 'secondary' ? conf().secondaryEnabled !== false : true, configured: !!c.key
  };
}

// 拉取此地址、此 Key 的模型列表（不经老 DOM）
export async function listModels(d, signal) {
  if (rehearsal()) throw new Error(offlineError().error);
  if (!w.TM || !w.TM.APIModels || typeof w.TM.APIModels.list !== 'function') throw new Error('内核缺 TM.APIModels');
  const hasProxyOverride = d && d.webCorsProxyUrl !== undefined;
  const prevProxy = hasProxyOverride ? getWebCorsProxy() : null;
  if (hasProxyOverride) {
    const res = setWebCorsProxy(d.webCorsProxyUrl, { transient: true });
    if (!res.ok) throw new Error(res.error);
  }
  try {
    const r = await w.TM.APIModels.list({ url: d.url.trim(), key: d.key.trim(), model: (d.model || '').trim() }, { signal });
    return { models: (r.models || []).map((m) => m.id), partial: !!r.partial };
  } finally {
    if (hasProxyOverride) setWebCorsProxy(prevProxy, { transient: true });
  }
}

function applyThinking(target, d) {
  if (d.thinking == null) delete target.thinking; else target.thinking = !!d.thinking;
  target.thinkingProtocol = d.thinkingProtocol || 'auto';
  if (d.firstResponseTimeoutSec !== undefined && d.firstResponseTimeoutSec !== '') {
    const sec = Math.floor(Number(d.firstResponseTimeoutSec));
    if (Number.isFinite(sec) && sec >= 0 && sec <= 86400) target.firstResponseTimeoutMs = sec * 1000;
  } else if (d.firstResponseTimeoutSec === '') {
    target.firstResponseTimeoutMs = 0;
  }
}

function formatAiError(url, e) {
  if (typeof w._tmAiWebCorsMessage === 'function') {
    const corsMsg = w._tmAiWebCorsMessage(url, e);
    if (corsMsg) return corsMsg;
  }
  if (typeof w._tmAiErrHuman === 'function') {
    const human = w._tmAiErrHuman(e);
    if (human) return human;
  }
  return (e && e.message) || String(e);
}

// 保存一路。次 API 三栏全空即清除（回退主 API）
export function saveAi(tier, d) {
  if (rehearsal()) return offlineError();
  const bad = writableError();
  if (bad) return { ok: false, error: '未保存：' + bad };
  const p = Pj();
  p.ai = p.ai || {};
  if (tier === 'secondary') {
    const key = (d.key || '').trim(), url = (d.url || '').trim(), model = (d.model || '').trim();
    if (key || url || model) {
      p.ai.secondary = { ...(p.ai.secondary || {}), key, url, model, provider: d.provider || 'openai' };
      applyThinking(p.ai.secondary, d);
    } else delete p.ai.secondary;
    conf().secondaryEnabled = d.enabled !== false;
  } else {
    if (d.webCorsProxyUrl !== undefined) {
      const pr = setWebCorsProxy(d.webCorsProxyUrl);
      if (!pr.ok) return { ok: false, error: pr.error };
    }
    p.ai.key = (d.key || '').trim();
    p.ai.url = (d.url || '').trim();
    p.ai.model = (d.model || '').trim();
    const t = parseFloat(d.temp);
    p.ai.temp = Number.isFinite(t) ? t : 0.8;
    const m = parseInt(d.mem, 10);
    p.ai.mem = Number.isFinite(m) ? m : 20;
    const k = parseInt(d.contextK, 10);
    conf().contextSizeK = Number.isFinite(k) && k > 0 ? k : 0;
    applyThinking(p.ai, d);
  }
  try { persistAi(); } catch (_e) { return { ok: false, error: 'API 配置未保存，请检查本机存储' }; }
  return { ok: true };
}

// 体检：三小调用（连通、延迟、模型回声；流式；严格 JSON）＋主 API 再探上下文窗口，给评语。
// 用未保存的值临时测，测完还原（与老面板 sTestConn 同法）
export async function testAi(tier, d, onProgress = () => {}) {
  if (rehearsal()) return offlineError();
  if (typeof w.probeModelQuickCheck !== 'function') return { ok: false, error: '内核缺 probeModelQuickCheck' };
  const p = Pj();
  p.ai = p.ai || {};
  const key = (d.key || '').trim(), url = (d.url || '').trim(), model = (d.model || '').trim();
  if (!key || !url) return { ok: false, error: '先填地址与 Key' };
  const keep = tier === 'secondary' ? (p.ai.secondary ? { ...p.ai.secondary } : null) : { key: p.ai.key, url: p.ai.url, model: p.ai.model };
  const keepEnabled = conf().secondaryEnabled;
  const hasProxyOverride = tier === 'primary' && d.webCorsProxyUrl !== undefined;
  const prevProxy = hasProxyOverride ? getWebCorsProxy() : null;
  try {
    if (hasProxyOverride) {
      const pr = setWebCorsProxy(d.webCorsProxyUrl, { transient: true });
      if (!pr.ok) return { ok: false, error: pr.error };
    }
    if (tier === 'secondary') { p.ai.secondary = { ...(p.ai.secondary || {}), key, url, model }; conf().secondaryEnabled = true; }
    else Object.assign(p.ai, { key, url, model });
    const qr = await w.probeModelQuickCheck({ tier, onProgress });
    let det = 0;
    if (tier === 'primary' && typeof w.detectModelContextSize === 'function') {
      try {
        delete conf()._detectedContextK; delete conf()._ctxCacheKey; delete conf()._ctxDetectLayer;
        det = await w.detectModelContextSize({ force: true, onProgress: (m) => onProgress('连通 ✓ · ' + m) });
      } catch (_e) { det = 0; }
    }
    const wlCtx = typeof w._matchModelCtx === 'function' ? w._matchModelCtx(model) : 0;
    const ctxK = det || wlCtx || 0;
    const wlOut = (typeof w._matchModelOutput === 'function' ? w._matchModelOutput(model) : 0) * 1024;
    const c = conf();
    const outTok = c.maxOutputTokens || c._measuredMaxOutput || c._detectedMaxOutput || wlOut || 0;
    const v = typeof w._sConnVerdict === 'function' ? w._sConnVerdict(qr, ctxK, outTok) : null;
    return {
      ok: true, ctxK, ctxSource: det ? c._ctxDetectLayer || 'API 探测' : wlCtx ? '白名单' : '', outTok,
      latencyMs: qr.latencyMs, model: qr.model, responseModel: qr.responseModel, echo: qr.echo, usageSeen: qr.usageSeen,
      stream: !!(qr.stream && qr.stream.ok), json: !!(qr.json && qr.json.ok), warnings: (qr.warnings || []).map(String),
      verdict: v ? { grade: v.grade, label: v.label, notes: v.notes.slice() } : null
    };
  } catch (e) {
    return { ok: false, error: formatAiError(url, e) };
  } finally {
    if (hasProxyOverride) setWebCorsProxy(prevProxy, { transient: true });
    if (tier === 'secondary') { if (keep) p.ai.secondary = keep; else delete p.ai.secondary; conf().secondaryEnabled = keepEnabled; }
    else Object.assign(p.ai, keep);
  }
}

// ---------- 生图 API（本机 localStorage「tm_api_image」；Key 空则沿用主 API 的 Key） ----------
export function imageConfig() {
  if (rehearsal()) return {key:'',url:'',model:''};
  try { const c = JSON.parse((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem('tm_api_image') || 'null') || {}; return { key: c.key || '', url: c.url || '', model: c.model || 'dall-e-3' }; }
  catch (_e) { return { key: '', url: '', model: 'dall-e-3' }; }
}
export function saveImage(d) {
  if (rehearsal()) return offlineError();
  const key = (d.key || '').trim(), url = (d.url || '').trim(), model = (d.model || '').trim() || 'dall-e-3';
  try {
    if (key || url) (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem('tm_api_image', JSON.stringify({ key, url, model }));
    else (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).removeItem('tm_api_image');
    return { ok: true };
  } catch (_e) { return { ok: false, error: '生图配置未保存，请检查本机存储' }; }
}
// 生图体检：故意用极小尺寸请求——服务商以「尺寸不合」拒绝即证明认证、地址、模型路由全通，且不出图、不计费
export async function testImage(d) {
  const saved = saveImage(d);
  if (!saved.ok) return saved;
  const cfg = w.ImageAPI && typeof w.ImageAPI.getConfig === 'function' ? w.ImageAPI.getConfig() : null;
  if (!cfg || !cfg.supported) return { ok: false, error: '未配置生图 API（Key 或地址为空）' };
  try {
    const fetchFn = typeof w._tmAIFetch === 'function' ? w._tmAIFetch : fetch;
    const resp = await fetchFn(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
      body: JSON.stringify({ model: cfg.model || 'dall-e-3', prompt: 'test', n: 1, size: '256x256', response_format: 'url' }) });
    let msg = '';
    if (!resp.ok) { try { const j = await resp.json(); msg = (j.error && j.error.message) || ''; } catch (_e) { msg = ''; } }
    if (resp.ok) return { ok: true, text: '连接成功，生图可用' };
    if ((resp.status === 400 || resp.status === 422) && /size|pixel|resolution|width|height|尺寸|分辨率/i.test(msg)) return { ok: true, text: '连接正常：认证、地址与 Model_ID 均可达（服务商校验到尺寸参数即证明已通）' };
    return { ok: false, error: `HTTP ${resp.status}${msg ? '：' + msg.slice(0, 80) : ''}${resp.status === 404 ? '（接口路径不对？）' : resp.status === 401 || resp.status === 403 ? '（Key 无效或无权限？）' : ''}`, endpoint: cfg.url };
  } catch (e) {
    return { ok: false, error: formatAiError(cfg.url, e) };
  }
}

// ---------- 玩法开关（统一走内核 _togglePConf：写 P.conf、saveP、出提示） ----------
// 标签照录老面板原文；def 为没写过时的默认
const TOGGLES = [
  ['推演与开销', [
    ['recallGateEnabled', '启用召回节流（省 API）', false],
    ['sc1RepairUncapped', '主台账修复不设帽', false],
    ['memorySynthesisEnabled', '后台记忆固化／综合', true],
    ['semanticRecallAutoload', '本地语义检索自动加载', true],
    ['npcAiCosmeticEnrich', 'NPC 文字润色（不改数据）', true]
  ]],
  ['问天', [
    ['wentianAgentMode', '问天·先查证后裁定', true],
    ['wentianFulfillAudit', '问天·兑现对账（实验）', false],
    ['wentianUndo', '问天·直改可撤销（实验）', false]
  ]],
  ['世事', [
    ['borderInvasionEnabled', '边患·真实入侵（实验）', true],
    ['revoltRejectionEscalation', '义军拒抚·真备战', true],
    ['partyInferenceEnabled', '党争演绎·党派自主行动', true],
    ['officeActivationEnabled', '官制活化', true],
    ['rigidHistEventsOff', '演义模式·关闭注定史实事件', false]
  ]],
  ['科举', [
    ['useNewKejuD2', '特科·总开关', true],
    ['useNewKejuG2', '恩科（需总开关）', true],
    ['useNewKejuG3', '武举（需总开关）', true],
    ['useNewKejuG5', '童子科（需总开关）', true],
    ['useNewKejuH', '私学／书院', true],
    ['useNewKejuScandal', '科场弊案', true]
  ]],
  ['实验', [
    ['agentAdaptiveDeepen', '自适应深化（省调用）', true],
    ['agentSelfReflectEnabled', '自我反思·校准', false],
    ['agentQualityGateEnabled', '内容质量闸', false],
    ['agentEdictOversightEnabled', '跨回合一致·诏令督查', false],
    ['agentAnomalyEnabled', '冷门动作深查', false],
    ['agentUpgradesEnabled', '启用全部 LLM 升级', false],
    ['eventUnificationEnabled', '事件系统统一', false],
    ['talentCohortEnabled', '人才范式渗透', false]
  ]]
];
// 即时时钟自动暂停开关（全剧本统一五档时速 + 三十日统一月结）
const CLOCK_TOGGLES = ['即时时钟', [
  ['clock:monthly', '月结完成自动停钟（每满三十日结算后暂停）', 'monthly'],
  ['clock:battle', '行军遇敌自动停钟', 'battle'],
  ['clock:interaction', '来函或约见待答自动停钟', 'interaction'],
  ['clock:deadline', '事务期限到期自动停钟', 'deadline'],
  ['clock:invalidated', '排程依据失效回案自动停钟', 'invalidated'],
  ['clock:modal', '展卷或暂停时自动暂挂时速', 'modal']
]];
// 战事开关：局内读写当前档（GM），局外读写新局默认（P.conf）；走内核 tm-battle-turn.js 的设置处理器（会出提示）
const GAME_TOGGLES = ['战事（本局）', [
  ['game:_yujiaQinzheng', '御驾亲征·战术战斗（直辖军接敌可亲操此战）', '_tmSetYujiaQinzheng', 'yujiaQinzhengDefault'],
  ['game:_yujiaObserve', '他方战事旁观（回合末可遣人观之，不改战果）', '_tmSetYujiaObserve', 'yujiaObserveDefault']
]];
export function toggles() {
  const c = conf();
  const master = w.TM && w.TM.OfficeFlags && typeof w.TM.OfficeFlags.masterOn === 'function' ? () => w.TM.OfficeFlags.masterOn() : null;
  const out = TOGGLES.map(([group, rows]) => ({
    group,
    rows: rows.map(([key, label, def]) => ({ key, label, on: key === 'officeActivationEnabled' && master ? !!master() : c[key] === undefined ? def : !!c[key] }))
  }));
  const ap = clock.autoPause();
  out.unshift({ group: CLOCK_TOGGLES[0], rows: CLOCK_TOGGLES[1].map(([key, label, field]) => ({ key, label, on: !!ap[field] })) });
  const g = w.GM;
  const inGame = !!(g && g.running);
  const battleRows = GAME_TOGGLES[1]
    .filter(([, , f]) => typeof w[f] === 'function')
    .map(([key, label, , defKey]) => ({
      key,
      label,
      on: inGame ? !!g[key.slice(5)] : (c[defKey] !== undefined ? !!c[defKey] : !!(g && g[key.slice(5)]))
    }));
  if (battleRows.length) out.unshift({ group: inGame ? GAME_TOGGLES[0] : '战事（新局默认）', rows: battleRows });
  return out.filter((x) => x.rows.length);
}
export function setToggle(key, on) {
  const clk = CLOCK_TOGGLES[1].find(([k]) => k === key);
  if (clk) {
    clock.setAutoPause({ [clk[2]]: !!on });
    return;
  }
  const game = GAME_TOGGLES[1].find(([k]) => k === key);
  if (game) {
    if (typeof w[game[2]] !== 'function') throw new Error('内核缺战事开关');
    w[game[2]](!!on);
    return;
  }
  if (typeof w._togglePConf !== 'function') throw new Error('内核缺 _togglePConf');
  w._togglePConf(key, !!on);
}
export function clockMonthlyMode() {
  return clock.monthlyMode();
}
export function setClockMonthlyMode(mode) {
  return clock.setMonthlyMode(mode);
}

// ---------- 新裁判线（默认关）：模式开关、上限与本局心得管理 ----------
export function referee() {
  const p = Pj();
  const c = conf();
  const g = w.GM || null;
  const harness = w.TM && w.TM.Referee && w.TM.Referee.Harness;
  const promptMod = w.TM && w.TM.Referee && w.TM.Referee.Prompt;
  const enabled = harness && typeof harness.isEnabled === 'function' ? !!harness.isEnabled(p) : c.refereeModeEnabled === true;
  const insightCap = promptMod && typeof promptMod.insightCapOf === 'function'
    ? promptMod.insightCapOf(g, p)
    : Math.max(1, Math.min(parseInt(c.refereeInsightCap, 10) || 200, 1000));
  const measureCap = Math.max(1, Math.min(parseInt(c.refereeMeasureCap, 10) || 100, 500));
  const limits = { calls: refereeLimit(c.refereeCallCap), tokens: refereeLimit(c.refereeTokenCap), minutes: refereeLimit(c.refereeMinuteCap) };
  const insights = promptMod && typeof promptMod.listInsights === 'function'
    ? promptMod.listInsights(g)
    : (g && Array.isArray(g._refereeInsights) ? g._refereeInsights.filter((r) => r && r.name).map((r) => ({ ...r })) : []);
  return { enabled, insightCap, measureCap, limits, insights, inGame: !!(g && g.running) };
}
export function setRefereeEnabled(on) {
  if (rehearsal()) return offlineError();
  const next = !!on;
  const harness = w.TM && w.TM.Referee && w.TM.Referee.Harness;
  if (typeof w._toggleRefereeModeEnabled === 'function') w._toggleRefereeModeEnabled(next);
  else if (harness && typeof harness.setEnabled === 'function') harness.setEnabled(next, Pj());
  else {
    const p = Pj();
    conf().refereeModeEnabled = next;
    if (p.ai && typeof p.ai === 'object' && Object.prototype.hasOwnProperty.call(p.ai, 'refereeModeEnabled')) {
      p.ai.refereeModeEnabled = next;
    }
    if (typeof w.saveP === 'function') w.saveP({ light: true });
  }
  return { ok: true, enabled: referee().enabled };
}
export function setRefereeInsightCap(value) {
  if (rehearsal()) return referee().insightCap;
  const n = Math.max(1, Math.min(parseInt(value, 10) || 200, 1000));
  if (typeof w._setRefereeInsightCap === 'function') w._setRefereeInsightCap(n);
  else {
    conf().refereeInsightCap = n;
    if (typeof w.saveP === 'function') w.saveP({ light: true });
  }
  return referee().insightCap;
}
export function setRefereeMeasureCap(value) {
  if (rehearsal()) return referee().measureCap;
  const n = Math.max(1, Math.min(parseInt(value, 10) || 100, 500));
  if (typeof w._setRefereeMeasureCap === 'function') w._setRefereeMeasureCap(n);
  else {
    conf().refereeMeasureCap = n;
    if (typeof w.saveP === 'function') w.saveP({ light: true });
  }
  return referee().measureCap;
}
// 一次推演的上限（次、万字、分钟），零为不限
const REFEREE_LIMITS = { calls: 'refereeCallCap', tokens: 'refereeTokenCap', minutes: 'refereeMinuteCap' };
const refereeLimit = (v) => Math.max(0, Math.min(parseInt(v, 10) || 0, 99999));
export function setRefereeLimit(kind, value) {
  const key = REFEREE_LIMITS[kind];
  if (!key || rehearsal()) return referee().limits[kind] || 0;
  if (typeof w._setRefereeLimit === 'function') w._setRefereeLimit(key, value);
  else {
    conf()[key] = refereeLimit(value);
    if (typeof w.saveP === 'function') w.saveP({ light: true });
  }
  return referee().limits[kind];
}
export function removeRefereeInsight(idOrName) {
  const g = w.GM || null;
  const promptMod = w.TM && w.TM.Referee && w.TM.Referee.Prompt;
  let res;
  if (promptMod && typeof promptMod.removeInsight === 'function') {
    res = promptMod.removeInsight(g, idOrName);
  } else if (!g || !Array.isArray(g._refereeInsights)) {
    return { ok: false, reason: '本局尚无心得' };
  } else {
    const target = String(idOrName == null ? '' : idOrName).trim();
    if (!target) return { ok: false, reason: '须指定要删除的心得编号或名称' };
    const before = g._refereeInsights.length;
    const next = g._refereeInsights.filter((r) => !(r && (String(r.id || '').trim() === target || String(r.name || '').trim() === target)));
    if (next.length === before) return { ok: false, reason: '未找到指定心得' };
    g._refereeInsights = next;
    res = { ok: true, remaining: next.length };
  }
  if (res && res.ok && typeof w._tmPersistRefereeInsightsUpdate === 'function') {
    w._tmPersistRefereeInsightsUpdate(g, 'referee-insights-delete');
  }
  return res;
}
export function clearRefereeInsights() {
  const g = w.GM || null;
  const promptMod = w.TM && w.TM.Referee && w.TM.Referee.Prompt;
  let removed;
  if (promptMod && typeof promptMod.clearInsights === 'function') {
    removed = promptMod.clearInsights(g);
  } else if (!g || !Array.isArray(g._refereeInsights)) {
    return 0;
  } else {
    removed = g._refereeInsights.length;
    g._refereeInsights = [];
  }
  if (removed > 0 && typeof w._tmPersistRefereeInsightsUpdate === 'function') {
    w._tmPersistRefereeInsightsUpdate(g, 'referee-insights-clear');
  }
  return removed;
}

// ---------- 推演之法（老设置面板的文风、模式、AI 深度、篇幅、省道长官、记忆容量、回合读取、预算档位诸节） ----------
// 键名与取值照老「保存所有设置」与 _tmSetCircuitGovernor*：写 P.conf 后 saveP；数值照老面板的上下限收拢
export const STYLES = ['文学化', '史书体', '戏剧化', '章回体', '纪传体', '白话文'];
const NUMS = {
  qijuLookback: [5, 1, 30], shijiLookback: [5, 1, 30],
  memoryAnchorKeep: [40, 10, 200], memoryArchiveKeep: [20, 5, 100], characterArcKeep: [10, 3, 50],
  playerDecisionKeep: [30, 5, 100], chronicleKeep: [10, 3, 50], convKeep: [40, 10, 200],
  turnTokenBudget: [0, 0, 10000000], contextSizeK: [0, 0, 4096], maxOutputTokens: [0, 0, 1000000]
};
export function inference() {
  const c = conf();
  const diff = String(c.difficulty || '');
  const nums = {};
  for (const [k, [def]] of Object.entries(NUMS)) nums[k] = Number.isFinite(Number(c[k])) && c[k] !== '' ? Number(c[k]) : def;
  return {
    style: STYLES.includes(c.style) ? c.style : c.style === '戯剧化' ? '戏剧化' : (c.style || '文学化'),
    difficulty: /^(narrative|简单|叙事)$/.test(diff) ? 'narrative' : /^(hardcore|困难|地狱|硬核)$/.test(diff) ? 'hardcore' : 'standard',
    customStyle: String(c.customStyle || ''),
    gameMode: ['yanyi', 'light_hist', 'strict_hist'].includes(c.gameMode) ? c.gameMode : 'yanyi',
    aiCallDepth: ['full', 'standard', 'lite'].includes(c.aiCallDepth) ? c.aiCallDepth : 'full',
    verbosity: ['concise', 'standard', 'detailed', 'custom'].includes(c.verbosity) ? c.verbosity : 'standard',
    governor: c.circuitGovernorEffects !== false,
    governorStrength: ['light', 'normal', 'strong'].includes(c.circuitGovernorStrength) ? c.circuitGovernorStrength : 'normal',
    modelTier: ['auto', 'high', 'medium', 'low'].includes(c.modelTier) ? c.modelTier : 'auto',
    summaryRule: String(c.summaryRule || ''),
    nums
  };
}
export function setInference(key, value) {
  const P = w.P;
  if (!P) throw new Error('内核未就绪');
  if (!P.conf) P.conf = {};
  if (key === 'governor') {
    if (typeof w._togglePConf !== 'function') throw new Error('内核缺 _togglePConf');
    w._togglePConf('circuitGovernorEffects', !!value);
    return;
  }
  if (key === 'governorStrength') {
    if (typeof w._tmSetCircuitGovernorStrength !== 'function') throw new Error('内核缺省道长官力度写口');
    w._tmSetCircuitGovernorStrength(value);
    return;
  }
  if (NUMS[key]) {
    const [def, lo, hi] = NUMS[key];
    const n = Math.round(Number(value));
    P.conf[key] = Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
  } else if (['style', 'difficulty', 'customStyle', 'gameMode', 'aiCallDepth', 'verbosity', 'modelTier', 'summaryRule'].includes(key)) {
    P.conf[key] = String(value == null ? '' : value);
  } else {
    throw new Error(`未知设置：${key}`);
  }
  if (typeof w.saveP === 'function') w.saveP({ light: true });
}

// ---------- 声音（AudioSystem） ----------
export function audio() {
  const a = w.AudioSystem;
  if (!a) return null;
  return { music: a.bgmEnabled !== false, sound: a.enabled !== false, musicVolume: Math.round((a.bgmVolume ?? 0.5) * 100), soundVolume: Math.round((a.sfxVolume ?? a.volume ?? 0.5) * 100) };
}
// 走老面板的同名助手（_settingsAudio*：开关时起停殿乐、试一声、存设置），音量 0～100
export function setAudio(patch) {
  const call = (name, v) => { if (typeof w[name] === 'function') w[name](v); };
  if ('music' in patch) call('_settingsAudioToggleBgm', !!patch.music);
  if ('sound' in patch) call('_settingsAudioToggleSfx', !!patch.sound);
  if ('musicVolume' in patch) call('_settingsAudioSetBgmVolume', patch.musicVolume);
  if ('soundVolume' in patch) call('_settingsAudioSetSfxVolume', patch.soundVolume);
}

// 曲库：内置殿乐与导入之曲（AudioSystem.playlist）、当前所奏、循环之法（顺序／单曲／随机）。
// 导入走内核 importUserMusic（本会话即接入，并存本机 IndexedDB），移除只限导入之曲
export function playlist() {
  const a = w.AudioSystem;
  if (!a || typeof a.loadPlaylist !== 'function') return null;
  let list = [];
  try { list = a.loadPlaylist() || []; } catch (_e) { list = a.playlist || []; }
  return { loop: a.loopMode || 'sequence', current: String(a.currentTrackId || ''),
    tracks: list.filter(Boolean).map((t) => ({ id: String(t.id), title: String(t.title || t.id), meta: String(t.meta || ''), user: !!t.user })) };
}
export function playTrack(id) {
  const a = w.AudioSystem;
  if (a && typeof a.playTrack === 'function') a.playTrack(String(id));
}
export function setLoop(mode) {
  const a = w.AudioSystem;
  if (!a || typeof a.setLoopMode !== 'function') return;
  a.setLoopMode(mode);
  if (typeof a.saveSettings === 'function') a.saveSettings();
}
export function importMusic(files) {
  const a = w.AudioSystem;
  return new Promise((resolve) => {
    if (!a || typeof a.importUserMusic !== 'function') { resolve(false); return; }
    a.importUserMusic(files, () => resolve(true));
  });
}
export function removeTrack(id) {
  const a = w.AudioSystem;
  return !!(a && typeof a.removeUserTrack === 'function' && a.removeUserTrack(String(id)));
}
// 人物自己动（默认关；裁判推演模式下、钟走着才跑）：开关、各样产出的保底、名额用到哪了
export function actors() {
  const A = w.TM && w.TM.Actors;
  if (!A) return null;
  return { enabled: conf().actorsEnabled === true, referee: referee().enabled, floors: Object.entries(A.floors()).map(([kind, n]) => ({ kind, n })), usage: w.GM ? A.usage(w.GM) : null };
}
export function setActorsEnabled(on) {
  if (rehearsal()) return offlineError();
  w._setActorsEnabled(!!on);
  return { ok: true, enabled: conf().actorsEnabled === true };
}
export function setActorFloor(kind, value) {
  if (!rehearsal()) w._setActorFloor(kind, value);
  return w.TM.Actors.floors()[kind];
}
// 退出游戏：桌面版无边框全屏，得有个门；window.close() 走主进程的存盘握手再退。浏览器关不掉玩家自己开的页，不给这个门
export function canQuit() {
  return !!(w.tianming && w.tianming.isDesktop);
}
export function quit() {
  w.close();
}
// 显示：全屏或窗口（内核 _tmSetFullscreen：桌面版走主进程，浏览器走 Fullscreen API；偏好存本机，默认全屏）
export function fullscreen() {
  try { return localStorage.getItem('tm.fullscreen') !== '0'; } catch (_e) { return true; }
}
export function setFullscreen(on) {
  if (typeof w._tmSetFullscreen === 'function') w._tmSetFullscreen(!!on);
}
