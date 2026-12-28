// 剧本工坊 · 画师：接生图模型。国师从头画一张、照旧图改一张，都从这里出去。
// 地址、模型、Key 与游戏的生图 API 记在一处（本机 tm_api_image，「典章」里也改得），Key 空着就用对话模型的。
// 各家的规矩不一样：走哪个口、尺寸怎么写、图放在回话的哪儿。先照最通行的发，人家说哪样不合就换那样再发；
// 试通了的记在本机（WAYS），下回直接照它来。只有被退回的（没出图、不计费）才换个法子重发；等得太久、断在半路的不重发，免得付两回钱。
import { imageConfig, saveImage } from './config.js';
import { print } from './workshop-pictures.js';

const w = window;
const WAYS = 'tm_ws_image_ways';
const PATIENCE = 300000;    // 一张最多等五分钟
const MOST = 9;             // 换法子最多试这几回
const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);

// ---------- 接的是哪一家 ----------
// 填基址、填整条地址都收 → { base, chat（填的就是对话的口） } | null
export function doorOf(url) {
  let u = String(url || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!u) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u = 'https://' + u;
  const tail = /\/(?:images(?:\/(?:generations|edits|variations))?|chat\/completions|models)$/i.exec(u);
  if (tail) return { base: u.slice(0, tail.index), chat: /chat/i.test(tail[0]) };
  return { base: /\/(?:v\d+(?:beta)?|openai)$/i.test(u) ? u : u + '/v1', chat: false };
}
const hostOf = (url) => { try { return new URL(url).host; } catch (_err) { return ''; } };
function mainApi() {
  try { const c = w.TM.AuthoringAgent.loadEditorApiConfig(); return { key: c.key || '', base: (doorOf(c.url) || { base: '' }).base }; } catch (_err) { return { key: '', base: '' }; }
}

// → { ready, url（基址）, model, host, own（Key 是单填的） }
export function painterState() {
  const c = imageConfig(), d = doorOf(c.url);
  return { ready: !!(d && (c.key || mainApi().key)), url: d ? d.base : '', model: d ? c.model : '', host: d ? hostOf(d.base) : '', own: !!c.key };
}
// 还没接时，地址先垫上对话模型那一家的：中转多半两样都有。明摆着不画图的几家不垫
export function painterHint() {
  const { base } = mainApi();
  if (/generativelanguage\.googleapis\.com/i.test(base)) return 'https://generativelanguage.googleapis.com/v1beta/openai';
  return /anthropic\.com|deepseek\.com/i.test(base) ? '' : base;
}

// Key 空着：地址没换家就照用原来的；与对话模型同一家的，用对话模型的；换了一家，须填那一家的（别家的 Key 不往外送）
function keyFor(base, key) {
  const k = String(key || '').trim(), c = imageConfig(), was = doorOf(c.url), host = hostOf(base);
  if (k) return { key: k, own: k };
  if (c.key && was && hostOf(was.base) === host) return { key: c.key, own: c.key };
  const m = mainApi();
  return m.key && host && hostOf(m.base) === host ? { key: m.key, own: '' } : null;
}
// Key 空着行不行：'own' 照用原来单填的，'main' 用对话模型的，'' 要填
export function spareKey(url) { const d = doorOf(url), k = d && keyFor(d.base, ''); return k ? (k.own ? 'own' : 'main') : ''; }
// 接上：{ ok } | { ok: false, lack（缺哪一样）, why }
export function connectPainter({ url, key, model }) {
  const d = doorOf(url), name = String(model || '').trim();
  if (!d || !hostOf(d.base)) return { ok: false, lack: 'url', why: '地址要填：服务商给的接口地址' };
  const k = keyFor(d.base, key);
  if (!k) return { ok: false, lack: 'key', why: '这一家的 Key 要填：对话模型接的不是这一家' };
  if (!name) return { ok: false, lack: 'model', why: '模型名要填；不知道叫什么，点「看看有哪些」' };
  const r = saveImage({ url: d.base + '/images/generations', key: k.own, model: name });   // 存整条地址：游戏里读它的几处都认得
  if (!r.ok) return { ok: false, why: r.error };
  if (d.chat) for (const deed of ['画', '改']) remember(d.base, name, deed, { way: 'chat' });
  return { ok: true };
}

// 这一家有哪些会画图的 → { names, all（一共列了几个） }
const DRAWS = /image|dall-?e|flux|seedream|seededit|kolors|cogview|imagen|diffusion|sdxl|\bsd-?3|ideogram|recraft|midjourney|banana|kontext|wanx|t2i|playground/i;
const OTHER = /embed|rerank|caption|moderation|understand|vision|video|i2v|t2v|upscal|ocr/i;
export async function painterModels({ url, key }) {
  const d = doorOf(url);
  if (!d || !hostOf(d.base)) throw new Error('先把地址填上');
  const k = keyFor(d.base, key);
  if (!k) throw new Error('先把这一家的 Key 填上');
  let data;
  try { data = await ask(d.base + (/openrouter\.ai/i.test(d.base) ? '/images/models' : '/models'), { headers: { Authorization: 'Bearer ' + k.key } }, AbortSignal.timeout(30000)); }
  catch (err) { throw err.kind === 'stop' ? err : new Error('这一家不列名单：模型名照服务商的说明填'); }
  const rows = [].concat(data.data || data.models || []).map((x) => (typeof x === 'string' ? { id: x } : { id: x.id || x.name, out: (x.architecture || x).output_modalities })).filter((x) => x.id);
  return { names: rows.filter((x) => (Array.isArray(x.out) ? x.out.includes('image') : DRAWS.test(x.id) && !OTHER.test(x.id))).map((x) => String(x.id)).sort(), all: rows.length };
}

// ---------- 退回来的话 ----------
// kind：door 这个口不对、size 尺寸不合、field 有一样它不认得、busy 太快了、stop 换法子也没用
class Refused extends Error {
  constructor(kind, text, said = '', extra = null) { super(text + (said ? '。服务商的原话：' + clip(said, 160) : '')); this.kind = kind; this.said = said; Object.assign(this, extra); }
}
const RULES = /safety|content[_ ]?policy|content[_ ]?filter|policy[_ ]violation|moderation|prohibited|inappropriate|sensitive|敏感|违规|审核|不合规|内容安全/i;
const MONEY = /quota|balance|insufficient[_ ](?:funds?|credits?)|billing|payment|余额|欠费|额度/i;
const NO_MODEL = /model_not_found|(?:unknown|invalid|no such) model|model[^\n]{0,80}?(?:does not exist|not (?:be )?found|not exist)|no available channel|无可用渠道|模型[^\n]{0,40}?(?:不存在|未找到|找不到)/i;
const UNMADE = /not implemented|convert_request_failed|unsupported (?:endpoint|path|operation)|不支持(?:该|此|这个)?(?:接口|端点|路径)/i;
const SIZE = /\bsize\b|aspect|resolution|dimension|pixel|尺寸|分辨率|像素|宽高/i;
const NEEDED = new Set(['model', 'prompt', 'messages', 'image', 'images', 'image[]', 'input_references']);

function judge(status, said, sent, model, after) {
  if (RULES.test(said)) return new Refused('stop', '画师不肯画这一幅：说是不合它的规矩', said);
  if (status === 402 || MONEY.test(said)) return new Refused('stop', '生图接口说钱不够了', said);
  if (status === 429) return new Refused('busy', '画得太快，被限住了', said, { after });
  if (status === 401 || status === 403) return new Refused('stop', 'Key 不对，或这把 Key 不能生图', said);
  if (NO_MODEL.test(said)) return new Refused('stop', '这一家没有叫「' + model + '」的模型', said);
  if (status >= 500 && !UNMADE.test(said)) return new Refused('stop', '生图接口出了岔子（' + status + '）', said);
  const field = sent.find((k) => !NEEDED.has(k) && said.includes(k));
  if (/size/.test(field || '') || !field && SIZE.test(said)) return new Refused('size', '画幅的尺寸它不认', said);
  if (field) return new Refused('field', '有一样它不认得', said, { field });
  return new Refused('door', '这个地址不会画图', said);
}

const wordsOf = (data, text) => {
  const e = data && (data.error || data), m = e && (typeof e === 'string' ? e : e.message || e.msg || e.detail || e.code);
  const s = m ? (typeof m === 'string' ? m : JSON.stringify(m)) : /^\s*</.test(text) ? '' : text;
  return String(s || '').replace(/\s+/g, ' ').replace(/\b(?:sk|key)-[\w*-]{6,}/g, '……').trim();   // 有的把 Key 抄在原话里：不往外带
};
// 有的不管要不要都一段一段地回：并成一整段
function streamed(text) {
  const rows = [...text.matchAll(/^data:\s*(\{.*\})\s*$/gm)].map((m) => { try { return JSON.parse(m[1]); } catch (_err) { return {}; } });
  if (!rows.length) return null;
  const bits = rows.map((r) => (((r.choices || [])[0] || {}).delta) || {});
  return { error: (rows.find((r) => r.error) || {}).error, data: rows.filter((r) => r.b64_json && !/partial/.test(r.type || '')), choices: [{ message: { content: bits.map((d) => (typeof d.content === 'string' ? d.content : '')).join(''), images: bits.flatMap((d) => d.images || []) } }] };
}
async function ask(url, init, signal, sent = [], model = '') {
  let res, text;
  try {
    res = await (typeof w._tmAIFetch === 'function' ? w._tmAIFetch : fetch)(url, Object.assign({ timeoutMs: PATIENCE }, init, { signal }));
    text = await res.text();
  } catch (err) {
    if (signal && signal.aborted && signal.reason && signal.reason.name === 'TimeoutError') throw new Refused('stop', '等了太久还没回话，不等了');
    if (signal && signal.aborted) throw err;
    throw new Refused('stop', '连不上生图接口：网不通、地址不对，或它不让网页来取', String((err && err.message) || ''));
  }
  let data = null;
  try { data = JSON.parse(text); } catch (_err) { data = streamed(text); }
  if (res.ok && data && !data.error) return data;
  if (res.ok && !data && !/^\s*</.test(text)) throw new Refused('stop', '生图接口的回话读不懂', clip(text, 80));   // 多半已经画了：不换法子重发
  throw judge(res.ok ? 400 : res.status, wordsOf(data, text), sent, model, Number(res.headers && res.headers.get && res.headers.get('retry-after')) || 0);
}

// ---------- 尺寸 ----------
const RATIO = { 竖: 2 / 3, 方: 1, 横: 3 / 2 };
const SIZES = {
  竖: ['1024x1536', '1728x2304', '1024x1792', '960x1280', '768x1344', '1024x1024'],
  方: ['1024x1024', '2048x2048'],
  横: ['1536x1024', '2304x1728', '1792x1024', '1280x960', '1344x768', '1024x1024']
};
// 几家自己常用的，先拿来试，少退一回
const FAVOURED = [
  [/seedream|seededit/i, { 竖: '1728x2304', 方: '2048x2048', 横: '2304x1728' }], [/qwen/i, { 竖: '1056x1584', 方: '1328x1328', 横: '1584x1056' }],
  [/dall-?e-?3/i, { 竖: '1024x1792', 横: '1792x1024' }], [/kolors/i, { 竖: '960x1280' }], [/cogview|glm-image/i, { 竖: '864x1152', 横: '1152x864' }]
];
const wh = (s) => s.split('x').map(Number);
const firstSize = (job) => ((FAVOURED.find(([re]) => re.test(job.model)) || [])[1] || {})[job.shape] || SIZES[job.shape][0];
// 退回来的话里列了许用哪几种的，挑长宽比最近、最大的；没列就照单子往下试（头一个嫌小，第二个就够大）；都试过了就不写尺寸，由它定
function nextSize(shape, tried, said) {
  const near = (s) => { const [a, b] = wh(s); return Math.abs(Math.log(a / b / RATIO[shape])); }, area = (s) => { const [a, b] = wh(s); return a * b; };
  const told = [...said.matchAll(/(\d{3,4})\s*[x×*]\s*(\d{3,4})/gi)].map((m) => m[1] + 'x' + m[2]).filter((s) => !tried.has(s) && near(s) < 0.45 && area(s) < 4.5e6);
  if (told.length) return told.sort((a, b) => near(a) - near(b) || area(b) - area(a))[0];
  return SIZES[shape].find((s) => !tried.has(s)) || '';
}

// ---------- 几个口 ----------
const blobOf = (src) => {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(src), raw = atob(m[2]), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
};
const silicon = (job) => /siliconflow/i.test(job.base);
// 出图那几个口共用的几样。GPT 图像模型一律回图的本文、不认 response_format；豆包的不说一声就在右下角盖水印
function wants(job, o) {
  const b = { model: job.model, prompt: job.prompt };
  if (o.size) b[o.sizeKey] = o.size;
  if (!/gpt-image|chatgpt-image/i.test(job.model) && !silicon(job)) b.response_format = 'b64_json';
  if (/seedream|seededit/i.test(job.model)) b.watermark = false;
  return b;
}
const DOORS = {
  // 从头画的口；照旧图改时把图放在 image 里（豆包、千问、FLUX、硅基流动这样收）
  gen(job, o) {
    const b = wants(job, o);
    if (silicon(job)) job.from.forEach((u, i) => { b['image' + (i ? i + 1 : '')] = u; });
    else if (job.from.length) b.image = job.from.length > 1 ? job.from : job.from[0];
    return ['/images/generations', b];
  },
  // 改图的口：表单，或 JSON
  form(job, o) {
    const f = new FormData(), b = wants(job, o);
    for (const k of o.drop) delete b[k];
    for (const [k, v] of Object.entries(b)) f.append(k, String(v));
    job.from.forEach((u, i) => { const x = blobOf(u); f.append(job.from.length > 1 ? 'image[]' : 'image', x, 'image-' + (i + 1) + (x.type === 'image/png' ? '.png' : '.jpg')); });
    return ['/images/edits', f, Object.keys(b)];
  },
  json: (job, o) => ['/images/edits', Object.assign(wants(job, o), { images: job.from.map((u) => ({ image_url: u })) })],
  // OpenRouter 自己的一口
  router: (job) => ['/images', Object.assign({ model: job.model, prompt: job.prompt, aspect_ratio: ASPECT[job.shape] }, job.from.length ? { input_references: job.from.map(imagePart) } : {})],
  // 对话里出图：画幅写进话里，再照通行的写法说一声
  chat(job) {
    const said = job.prompt + '\n（画幅：' + job.shape + '，宽高比 ' + ASPECT[job.shape] + '。只出图。）';
    return ['/chat/completions', { model: job.model, stream: false, modalities: ['image', 'text'], image_config: { aspect_ratio: ASPECT[job.shape] },
      messages: [{ role: 'user', content: job.from.length ? [{ type: 'text', text: said }, ...job.from.map(imagePart)] : said }] }];
  }
};
const ASPECT = { 竖: '2:3', 方: '1:1', 横: '3:2' };
const imagePart = (url) => ({ type: 'image_url', image_url: { url } });
const native = () => !!(w.Capacitor && w.Capacitor.isNativePlatform && w.Capacitor.isNativePlatform());   // 手机端只发得出 JSON
function waysOf(job, known) {
  const edit = job.from.length > 0, m = job.model;
  const list = /openrouter\.ai/i.test(job.base) ? ['router', 'chat']
    : /gemini|banana/i.test(m) && !/googleapis/i.test(job.base) ? ['chat', 'gen', 'form']
      : !edit ? ['gen', 'chat']
        : silicon(job) || /seedream|seededit|qwen|kontext|flux|kolors/i.test(m) ? ['gen', 'form', 'chat'] : ['form', 'json', 'chat'];   // 别的不在画图的口上带旧图：有的不吭声就丢开，画出不相干的一张
  return [...new Set([known, ...list])].filter((k) => k && DOORS[k] && (edit || k !== 'form' && k !== 'json') && !(k === 'form' && native()));
}

// ---------- 回话里的图 ----------
const KINDS = [['iVBOR', 'png'], ['/9j/', 'jpeg'], ['UklGR', 'webp'], ['R0lGOD', 'gif'], ['PHN2Zy', 'svg+xml'], ['PD94bW', 'svg+xml']];
const asData = (b) => (/^data:/i.test(b) ? b : 'data:image/' + ((KINDS.find(([head]) => b.startsWith(head)) || [])[1] || 'png') + ';base64,' + b);
// 各家放的地方不一样 → 图的本文或网址；没有图 → { said: 它说了什么 }
function pictureIn(data) {
  const msg = (((data.choices || [])[0] || {}).message) || {}, parts = Array.isArray(msg.content) ? msg.content : [];
  for (const x of [].concat(data.data || [], data.images || [], msg.images || [], parts)) {
    if (!x) continue;
    if (typeof x === 'string') return /^(?:data|https?):/i.test(x) ? x : asData(x);
    const b = x.b64_json || x.b64 || x.base64, u = x.url || (x.image_url && (x.image_url.url || x.image_url));
    if (b || typeof u === 'string' && u) return b ? asData(b) : u;
  }
  const text = typeof msg.content === 'string' ? msg.content : parts.map((x) => x.text || '').join(' ');
  const m = /(data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+)/i.exec(text) || /!\[[^\]]*\]\(\s*(https?:[^)\s]+)/i.exec(text) || /(https?:\S+?\.(?:png|jpe?g|webp)(?:\?[^\s"')\]]*)?)/i.exec(text);
  return m ? m[1] : { said: text.replace(/\s+/g, ' ').trim() };
}

// ---------- 试通了的法子 ----------
const readWays = () => { try { return JSON.parse(w.localStorage.getItem(WAYS) || '{}') || {}; } catch (_err) { return {}; } };
const recall = (base, model, deed) => readWays()[base + '|' + model + '|' + deed] || {};
function remember(base, model, deed, how) {
  try {
    const all = readWays(), k = base + '|' + model + '|' + deed;
    delete all[k];
    w.localStorage.setItem(WAYS, JSON.stringify(Object.fromEntries([...Object.entries(all).slice(-19), [k, how]])));
  } catch (_err) { /* 记不下就下回再试 */ }
}
const pause = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
});

// 出一张 → 图的本文，或网址
async function draw(job, signal) {
  const deed = job.from.length ? '改' : '画', known = recall(job.base, job.model, deed);
  let left = MOST, waits = 2, last = null;
  for (const way of waysOf(job, known.way)) {
    const mine = known.way === way ? known : {}, told = (mine.sizes || {})[job.shape];
    const o = { size: way === 'chat' || way === 'router' ? '' : told != null ? told : firstSize(job), sizeKey: mine.sizeKey || (silicon(job) ? 'image_size' : 'size'), drop: new Set(mine.drop), tried: new Set() };
    while (left-- > 0) {
      const [path, body, keys] = DOORS[way](job, o), json = !keys;
      if (json) for (const k of o.drop) delete body[k];
      try {
        const data = await ask(job.base + path, { method: 'POST', headers: Object.assign({ Authorization: 'Bearer ' + job.key }, json ? { 'Content-Type': 'application/json' } : {}), body: json ? JSON.stringify(body) : body },
          signal, keys || Object.keys(body), job.model);
        const got = pictureIn(data);
        if (typeof got !== 'string') throw RULES.test(got.said) ? new Refused('stop', '画师不肯画这一幅', got.said) : new Refused('door', '画师没给图', got.said);
        remember(job.base, job.model, deed, { way, sizeKey: o.sizeKey, drop: [...o.drop], sizes: Object.assign({}, mine.sizes, { [job.shape]: o.size }) });
        return got;
      } catch (err) {
        if (!(err instanceof Refused) || err.kind === 'stop') throw err;
        last = err;
        if (err.kind === 'busy' && waits-- > 0) { left++; await pause(Math.min(err.after || 8, 30) * 1000, signal); continue; }
        if (err.kind === 'size' && o.sizeKey === 'size' && err.said.includes('image_size')) { o.sizeKey = 'image_size'; continue; }
        if (err.kind === 'size' && o.size) { o.tried.add(o.size); o.size = nextSize(job.shape, o.tried, err.said); continue; }
        if (err.kind === 'field' && !o.drop.has(err.field)) { o.drop.add(err.field); continue; }
        break;   // 这个口不对：换下一个
      }
    }
  }
  throw last || new Refused('door', '这个地址不会画图');
}

// 画一张，或照 from（图的本文）改一张 → { src（缩好的，存进稿子的就是它）, width, height }。shape：竖、方、横。
// 画好了却取不下来的（它把图放在不让别处取的网址），错误上带着 link
export async function paint({ prompt, shape, from = [] }, { signal } = {}) {
  const c = imageConfig(), d = doorOf(c.url), key = c.key || mainApi().key;
  if (!d || !key) throw new Error('还没接生图模型');
  const late = AbortSignal.timeout(PATIENCE), both = signal ? AbortSignal.any([signal, late]) : late;
  const raw = await draw({ base: d.base, key, model: c.model, prompt: String(prompt), shape: RATIO[shape] ? shape : '竖', from }, both);
  try { return await print(raw, { signal: both }); }
  catch (err) {
    if (signal && signal.aborted || /^data:/i.test(raw)) throw err;
    throw Object.assign(new Error('图画好了，却取不下来：它放在一个不让别处取的网址'), { link: raw });
  }
}
