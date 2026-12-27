// 国师席 · 没跑成是怎么回事（纯逻辑）：国师核心抛出来的错，说成人话，给出往下的几条路。
// → { title, why, ways, raw }。ways 依先后：'retry' 再试一次、'model' 换个模型或改设置、'thread' 另起话头；raw：服务商的原话，折起来备查
const NO_MONEY = /insufficient[\s_-]*(?:balance|quota|credit|fund)|exceeded your current quota|billing|余额|欠费|额度(?:不足|已)/i;
const NO_MODEL = /model\b.{0,80}?(?:not[\s_-]*(?:found|exist)|not a valid model)|(?:no such|unknown|invalid) model|模型.{0,40}?不存在|无此模型/i;
const NO_TOOLS = /(?:tool|function)[^.]{0,60}(?:not|n't|un)[^.]{0,8}support|(?:not|n't|un)[^.]{0,4}support[^.]{0,40}(?:tool|function)|不支持.{0,12}(?:工具|函数)|(?:工具|函数).{0,12}不支持/i;

const BUSY = /rate[\s_-]?limit|too many requests|限流|请求(?:太|过于)频繁/i;

// 服务商的原话多是一段 JSON：只取说话的那一句
function sentence(said) {
  try { const d = JSON.parse(said), x = d.error || d; return String(x.message || (typeof x === 'string' ? x : said)); } catch (_err) { return said; }
}

export function faultOf(err) {
  const e = err || {}, cause = e.cause || {};
  const said = String(e.message || e || ''), raw = cause.said ? sentence(cause.said).slice(0, 600) : String(cause.message || said), all = said + '\n' + raw;
  const status = Number(e.status || cause.status) || 0, code = String(e.code || cause.code || '');
  const tried = e.attempts > 1 ? '已经试了 ' + e.attempts + ' 次。' : '';
  const out = (title, why, ...ways) => ({ title, why: tried + why, ways, raw });
  if (e.overflow) return out('这段对话太长，模型装不下了', '另起话头，把剩下的事拆小一些再说。没落笔的草稿先落下，或让国师重做。', 'thread', 'model');
  if (code === 'instruction-retention-limit') return out('这一句太长了', '拆成几句，一件一件交代；大段的资料用附件附上，不要贴在话里。', 'thread');
  if (/^authoring-resume/.test(code)) return out('接不上先前那一轮了', '草稿或模式变过，断处续不上。照现在的稿子重来一遍就好。', 'retry');
  if (status === 402 || NO_MONEY.test(all)) return out('模型账户没钱了', '服务商说余额或额度不足：充值之后再试，或先换一个模型。', 'model', 'retry');
  if (status === 401 || status === 403) return out('Key 不对，或没有权限', '核一核 Key 有没有贴全、过没过期，这个 Key 能不能用这个模型。', 'model', 'retry');
  if (NO_MODEL.test(all)) return out('没有这个模型', '服务商不认得这个模型名：核一核写法，或换一个。', 'model');
  if (status === 404) return out('接口地址不对', '这个地址没人应。多半是少写了 /v1，或写多了一截。', 'model', 'retry');
  if (NO_TOOLS.test(raw)) return out('这个模型不会用工具', '国师查稿、改稿都靠调用工具，要换一个支持工具调用的模型。', 'model');
  if (status === 429 || BUSY.test(raw)) return out('调用太密，被限流了', '等上一两分钟再试；常常如此的话，换一个模型或服务商。', 'retry', 'model');
  if (status >= 500) return out('模型服务那边出了毛病', '不是稿子的事。过一会儿再试，或先换一个模型。', 'retry', 'model');
  if (status >= 400) return out('模型没收下这次的请求', '多半是模型名、接口地址或它不支持的参数。下面是服务商的原话。', 'model', 'retry');
  if (e.name === 'TimeoutError' || cause.name === 'TimeoutError' || /超时|time(?:d)?[\s-]?out/i.test(all)) return out('等了很久，没等到回话', '模型太忙，或网络不稳。再试一次多半就好。', 'retry', 'model');
  if (code === 'authoring-response-provider-error') return out('模型服务报了错', '缘故在它的原话里。这一步没有动稿子，再试一次；还不行，就换个模型。', 'retry', 'model');
  if (/^authoring-response/.test(code)) return out('模型的回话没收全', '中转把回话截断或改了样，这一步没有动稿子。再试一次；总这样就换个中转或模型。', 'retry', 'model');
  if (/API Key 未配置|地址未配置/.test(said)) return out('还没接模型', '先把接口地址和 Key 填上。', 'model');
  if (cause.name === 'TypeError' || /failed to fetch|networkerror|load failed|未收到完整 API 响应/i.test(all)) return out('连不上模型', '网络断了，或接口地址、跨域设置不对。', 'retry', 'model');
  return out('这一轮没跑成', '下面是原话。再试一次；还不行，就换个说法或换个模型。', 'retry', 'model');
}
