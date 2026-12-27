// 剧本工坊 · 国师的内核桥。国师席（ui/workshop/agent/）只经这里碰 TM.*：
// 按需装国师的经典脚本（共用的工具底座、请求选项、提供方、国师核心、改动账、读网页），
// 再把「跑一轮 / 停 / 插话 / 比对 / 选用 / 校验 / 体检 / 记账」转交过去。
// 稿子一律由工坊的工作本掌管：国师只在深拷贝的草稿上动手，落不落笔、落哪几处由席上决定。
import { FIELD_SURFACES } from './workshop-fields.js';
import { ensureData as atlasData } from './workshop-atlas.js';

const w = window;
const WEB = new URL('../../', import.meta.url);

// 装载序与旧工坊页一致（provider 须在国师核心之前；改动账、读网页在后）。游戏页里前两件已由 index.html 装好。
// 能力边界（AuthoringExtensions）在国师核心之前：舆图引擎经它登记给国师
const SCRIPTS = [
  ['tm-agent-kernel.js', () => !!(w.TM && w.TM.AgentKernel)],
  ['tm-ai-request-options.js', () => !!(w.TM && w.TM.AIOptions)],
  ['tm-authoring-extensions.js', () => !!(w.TM && w.TM.AuthoringExtensions)],
  ['editor-authoring-agent-provider.js', () => !!(w.TM && w.TM.__aaParts && w.TM.__aaParts.callWithTools)],
  ['editor-authoring-agent.js', () => !!(w.TM && w.TM.AuthoringAgent)],
  ['editor-authoring-agent-ledger.js', () => !!(w.TM && w.TM.AuthoringLedger)],
  ['editor-authoring-agent-web.js', () => !!(w.TM && w.TM.AuthoringWeb)]
];

function inject(file) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL(file, WEB).href;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('国师的脚本没载入：' + file));
    document.head.append(s);
  });
}

let ready = null;
export function ensure() {
  if (!ready) {
    ready = (async () => {
      for (const [file, loaded] of SCRIPTS) if (!loaded()) await inject(file);
      if (!AA() || typeof AA().runAuthoringLoop !== 'function') throw new Error('国师核心没载入');
      await lendAtlas();
      return true;
    })().catch((err) => { ready = null; throw err; });
  }
  return ready;
}
export const loaded = () => !!(AA() && typeof AA().runAuthoringLoop === 'function');

// 把「舆图」章那套引擎借给国师：登记了，国师才有 editAtlas，归属、改名也照引擎的规矩改（区划账目、驻地名随之同步）。
// 引擎装不上不拦国师——只是这一回没有改舆图的工具
async function lendAtlas() {
  try {
    const X = w.TM && w.TM.AuthoringExtensions;
    if (!X || typeof X.registerAtlas !== 'function') return;
    const engine = await atlasData();
    if (X.getAtlas() !== engine) X.registerAtlas(engine);
  } catch (err) {
    console.warn('[剧本工坊] 舆图引擎没借给国师：', err);
  }
}

const AA = () => w.TM && w.TM.AuthoringAgent;
const LEDGER = () => w.TM && w.TM.AuthoringLedger;

// ---------- 模型连接 ----------
// 游戏页：主 API 由「典章」配置（本机 tm_api）；开发页另给一个简表，写法同旧工坊
export function apiState() {
  try {
    const c = AA().loadEditorApiConfig();
    return { ready: !!c.key, url: c.url || '', model: c.model || '' };
  } catch (_err) {
    return { ready: false, url: '', model: '' };
  }
}
// 模型一回装得下多少（k 千 token）：设置里自己填的最算数，没填就用服务商报过的（「典章」试连时问来的）。照型号名估的、模型自己说的，作不得数 → null
export function windowOf() {
  const c = (w.P && w.P.conf) || {}, hand = Number(c.contextSizeK), { model, url } = apiState();
  if (hand > 0) return { k: hand, by: 'hand' };
  const told = c._ctxDetectionVersion === w._CTX_DETECTION_VERSION && String(c._ctxCacheKey || '').replace(/\/+$/, '') === model + '@' + url && /^L[12]/.test(c._ctxDetectLayer || '');
  return told && c._detectedContextK > 0 ? { k: Number(c._detectedContextK), by: 'told' } : null;
}
export function saveDevApi({ url, key, model }) {
  let cur = {};
  try { cur = JSON.parse(w.localStorage.getItem('tm_api') || '{}') || {}; } catch (_err) { cur = {}; }
  cur.url = String(url || '').trim();
  if (String(key || '').trim() || !cur.key) cur.key = String(key || '').trim();   // 只换地址、模型时 Key 留空：照用原来的
  if (model) cur.model = String(model).trim();
  w.localStorage.setItem('tm_api', JSON.stringify(cur));
  return apiState();
}
// 本机记着的几把钥匙（对话的主、次两路，生图的）：记话之前先抹掉它们，库里不留
export function secrets() {
  const keys = new Set();
  const look = (v) => { if (v && typeof v === 'object') for (const k in v) if (k === 'key') keys.add(v[k]); else look(v[k]); };
  for (const at of ['tm_api', 'tm_api_image']) try { look(JSON.parse(w.localStorage.getItem(at))); } catch (_err) { /* 读不出，就没有可抹的 */ }
  look({ ai: w.P && w.P.ai });
  return [...keys].filter((k) => typeof k === 'string' && k);
}
// 试连：真发一次最小的工具调用（聊得通不等于国师能用工具），带着席上选的「细想」「快写」去试 → { ok, detail }
export function testConnection(depth) {
  return AA().testConnection({ depth });
}
// 眼下接的这个模型，「细想」「快写」说不说得通 → { deep, quick }：说不通的是一句缘由，说得通是空的
export const depths = () => (AA() ? AA().depths() : { deep: '', quick: '' });
// 国师一轮里想记下的记忆、技能：运行时内核只暂存（结果的 sideEffects），草稿落进稿子后才由这里存进本机；
// 内核先逐条核过再存，一条存不上就把本机恢复原样 → { ok, committed, error }
export function commitEffects(effects) {
  return AA().commitSideEffects(effects);
}

// ---------- 国师记着的：约定、记忆、技能（都存在本机，各卷通用） ----------
// 约定：内核每回动手都读来带上
export function saveConventions(text) {
  try { return AA().saveConventions(String(text == null ? '' : text)) !== false; } catch (_err) { return false; }
}
export function memoryList() {
  try { return (AA().memories.list() || []).filter((m) => m && m.name); } catch (_err) { return []; }
}
export const removeMemory = (name) => AA().memories.remove(name);
// 技能三处来：内置、启用的能力包、存下的（只有存下的能删）
// → [{ name, description, whenToUse, body, source: 'builtin'|'pack'|'mine', pack }]
export function skillList() {
  const A = AA();
  const builtin = new Set((A.skills.builtin || []).map((s) => s && s.name));
  const packOf = new Map();
  for (const p of (A.packs && A.packs.list ? A.packs.list() : []).filter((x) => x && x.enabled)) {
    let skills = [];
    try { skills = JSON.parse(A.packs.exportJSON(p.name) || '{}').skills || []; } catch (_err) { skills = []; }
    for (const s of skills) if (s && s.name && !packOf.has(s.name)) packOf.set(s.name, p.name);
  }
  return (A.skills.list() || []).filter((s) => s && s.name).map((s) => ({
    name: s.name, description: s.description || '', whenToUse: s.whenToUse || '', body: s.body || '',
    source: builtin.has(s.name) ? 'builtin' : packOf.has(s.name) ? 'pack' : 'mine', pack: packOf.get(s.name) || ''
  }));
}
export const removeSkill = (name) => AA().skills.remove(name);

// ---------- 跑 ----------
// 起一份草稿：与给它的那份稿子共页（没动过的几层用同一份，写到哪一层才誊哪一层），多大的卷都不用等
export const makeDraft = (scenario) => AA().makeDraft(scenario, { shared: true });

// opts 原样转交 runAuthoringLoop；运行时字段规格总是带上（国师据此懂「游戏要什么」）
export function run(draft, request, opts = {}) {
  return AA().runAuthoringLoop(draft, request, Object.assign({ fieldSurfaces: FIELD_SURFACES }, opts));
}
// 把一段对话前头的来往压成摘要（末几条原样，人说过的话逐字留着；草稿不动）→ { ok, conversation, summary, tokensBefore, tokensAfter, reason, detail }
export const pack = (conversation, draft, opts) => AA().compactConversation(conversation, draft, opts);
export const abort = () => !!(AA() && AA().abort && AA().abort());
export const steer = (text) => !!(AA() && AA().steer && AA().steer(text));
export const canResume = (state, draft) => !!(AA() && AA().canResume && AA().canResume(state, draft));
export const partialString = (src, key) => (AA() && AA().partialJsonString ? AA().partialJsonString(src, key) : null);

// 一问一答：不开国师一轮、不动稿子，给它一张表要它照着填回来（立意起稿读那句话用）→ 填回来的参数。
// onArgs(写到哪的原文)：边写边到；中转不认流式的，末了整段到。没照着填就抛
export async function fillForm(tool, { system = '', text, signal, onArgs } = {}) {
  await ensure();
  let buf = '';
  const onDelta = (ev) => {
    if (ev.kind === 'reset') buf = '';
    else if (ev.kind === 'args' && ev.text) { buf += ev.text; onArgs(buf); }
  };
  const r = await AA().callWithTools([{ role: 'user', text }], [tool], Object.assign({ system, signal, maxTok: 6000, maxRetries: 1 }, onArgs ? { stream: true, onDelta } : {}));
  const call = ((r && r.toolCalls) || []).find((c) => c && c.name === tool.name && c.input && typeof c.input === 'object');
  if (call) return call.input;
  const said = String((r && r.text) || '').replace(/\s+/g, ' ').trim();
  throw new Error(r && r.truncated ? '回话太长，断在半截' : said ? '国师没照卷面填，只说了：' + said.slice(0, 60) : '国师没照卷面填回来');
}

// 范例里不带图：几万字的编码占满篇幅，国师也看不懂
const noPictures = (x) => JSON.parse(JSON.stringify(x, (_k, v) => (typeof v === 'string' && /^data:image\//.test(v) ? '' : v)));
export function exemplars(scenario) {
  const collections = ['characters', 'factions', 'events'];
  try { return AA().buildExemplars(Object.fromEntries(collections.map((k) => [k, noPictures((scenario[k] || []).slice(0, 4))])), { perColl: 2, capEach: 1100, collections }) || ''; } catch (_err) { return ''; }
}
export function conventions() {
  try { return AA().loadConventions() || ''; } catch (_err) { return ''; }
}
// 建议记住的约定：添进全局约定（与旧工坊同一处），已有的不重复
export function rememberConvention(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  const cur = conventions();
  if (cur.split('\n').some((l) => l.replace(/^[-·\s]+/, '').trim() === t)) return true;
  return AA().saveConventions((cur ? cur.replace(/\s+$/, '') + '\n' : '') + '- ' + t);
}

// ---------- 校验 ----------
// 落笔前复核的那几组（与旧栏同一口径）：只认「这次新带来的」问题，剧本原有的不拦
const GROUPS = ['admin-population', 'faction-refs', 'region-coverage', 'timeline-compliance', 'char-completeness', 'relation-consistency', 'runtime-chars', 'runtime-office', 'runtime-boot'];

export function issuesOf(scenario) {
  try { return new Set((AA().validateDraft(scenario).violations || []).map(String)); } catch (_err) { return null; }
}

export function newIssues(live, candidate) {
  const A = AA(), fresh = [];
  for (const g of GROUPS) {
    const before = new Set((A.validateDraft(live, g).violations || []).map(String));
    for (const v of A.validateDraft(candidate, g).violations || []) if (!before.has(String(v))) fresh.push(String(v));
  }
  if (A.preflight) {
    const known = new Set((A.preflight(live).blockers || []).map(String));
    for (const v of A.preflight(candidate).blockers || []) if (!known.has(String(v))) fresh.push(String(v));
  }
  return { ok: !fresh.length, fresh };
}

// 体检（不连模型）：在草稿上跑全部检查
export const preflight = (scenario) => AA().preflight(makeDraft(scenario));

// ---------- 改动账（库 tm-guoshi，与旧工坊共用：同一卷两边的记录都在；撤回各撤各的，这边按条目，见 agent/commit.js） ----------
export const ledger = {
  available: () => !!LEDGER(),
  record: (entry) => LEDGER().record(entry),
  list: (fileKey, fileLabel) => LEDGER().list(fileKey, fileLabel),
  update: (id, patch) => LEDGER().update(id, patch),
  chainFor: (entries, target) => LEDGER().chainFor(entries, target)
};

// ---------- 读网页：每个网站先问一次（「总是允许」与旧工坊记在同一处） ----------
const SITES_KEY = 'tm_aa_web_sites';
export function webAllowed(site) {
  try { const m = JSON.parse(w.localStorage.getItem(SITES_KEY) || '{}') || {}; return Object.prototype.hasOwnProperty.call(m, site); } catch (_err) { return false; }
}
export function webRemember(site) {
  try {
    const m = JSON.parse(w.localStorage.getItem(SITES_KEY) || '{}') || {};
    m[site] = Date.now();
    w.localStorage.setItem(SITES_KEY, JSON.stringify(m));
  } catch (_err) { /* 记不下就下回再问 */ }
}
export const webReady = () => !!(w.TM && w.TM.AuthoringWeb);
