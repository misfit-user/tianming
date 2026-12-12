/**
 * 天命（Tianming）网页端 AI API 跨域（CORS）无日志透传中转 · Cloudflare Worker 单文件
 *
 * 用途：
 *   部分 OpenAI / Anthropic 兼容接口（如 token.sensenova.cn 等）虽响应正常，但对浏览器
 *   发出的 OPTIONS 预检请求返回 404 或缺少 Access-Control-Allow-Methods / Allow-Headers，
 *   导致 GitHub Pages 网页版被浏览器 CORS 拦截。
 *   部署本 Worker 后，将其 HTTPS 地址填入天命「典章 / 设置 → 网页跨域中转」（或写入
 *   web/tm-ai-infra-retry.js 的 _tmDefaultWebCorsProxyUrl 作为默认内置地址），网页端
 *   在直连遇 CORS 拦截时将自动切换至此中转，支持 SSE 流式与长思考模型，不留存任何密钥或正文。
 *
 * 1 分钟免费部署步骤（Cloudflare Workers 免费额度：100,000 次/天）：
 *   1. 登录 https://dash.cloudflare.com → Workers & Pages → Create Worker。
 *   2. 粘贴本文件全部内容，点击 Deploy。
 *   3. （可选）如需额外放行自定义域名，在 Worker Settings → Variables 中设置：
 *      ALLOWED_ORIGINS = https://misfit-user.github.io,https://your-domain.example
 *   4. 将生成的 https://<worker-name>.<subdomain>.workers.dev 地址填入天命网页端设置即可。
 *
 * 安全设计：
 *   - 仅放行白名单 Origin（默认 https://misfit-user.github.io 与本机调试 localhost/127.0.0.1）
 *   - 仅允许 GET / POST / OPTIONS，目标地址通过 X-TM-Target-URL 请求头传入（密钥绝不出现在 URL）
 *   - 严格防 SSRF：仅允许公网 HTTPS（默认 443 端口），拒绝裸 IP、localhost、.local/.internal、
 *     内嵌凭据、以及任何 3xx 跳转跟随（redirect: 'manual'）
 *   - 零日志、不落盘密钥与请求体，透传上游响应流（支持 SSE 逐块输出与长响应等待）
 */

const DEFAULT_ALLOWED_ORIGINS = ['https://misfit-user.github.io'];
const ALLOWED_METHODS = new Set(['GET', 'POST', 'OPTIONS']);
const FORWARD_REQUEST_HEADERS = [
  'authorization',
  'content-type',
  'accept',
  'x-api-key',
  'anthropic-version',
  'anthropic-beta',
  'x-goog-api-key',
  'http-referer',
  'x-title'
];
const EXPOSE_RESPONSE_HEADERS = 'content-type, x-request-id, retry-after, x-ratelimit-remaining-requests, x-ratelimit-remaining-tokens, x-ratelimit-reset-requests, x-ratelimit-reset-tokens';

function parseAllowedOrigins(env) {
  const raw = env && typeof env.ALLOWED_ORIGINS === 'string' ? env.ALLOWED_ORIGINS.trim() : '';
  if (!raw) return DEFAULT_ALLOWED_ORIGINS;
  return raw.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
}

export function isOriginAllowed(origin, env) {
  if (!origin) return false;
  const clean = String(origin).trim().replace(/\/+$/, '');
  if (/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(clean)) return true;
  const allow = parseAllowedOrigins(env);
  if (allow.includes('*')) return true;
  return allow.includes(clean);
}

function isDisallowedHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home.arpa')) {
    return true;
  }
  // Reject bare IPv4 / IPv6 literals (prevents loopback, RFC1918, CGNAT, cloud metadata 169.254.169.254, IPv6 ULA/mapped)
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || /^[0-9a-f:]+$/i.test(host) && host.includes(':')) {
    return true;
  }
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return true;
  if (!host.includes('.')) return true;
  return false;
}

export function validateTargetUrl(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 2048) return { ok: false, error: 'Missing or oversized X-TM-Target-URL' };
  let u;
  try { u = new URL(text); } catch (_e) { return { ok: false, error: 'Invalid X-TM-Target-URL' }; }
  if (u.protocol !== 'https:') return { ok: false, error: 'Only HTTPS upstream targets are permitted' };
  if (u.username || u.password) return { ok: false, error: 'Credentials in target URL are not permitted' };
  if (u.port && u.port !== '443') return { ok: false, error: 'Only standard HTTPS port 443 is permitted' };
  if (isDisallowedHost(u.hostname)) return { ok: false, error: 'Upstream host is not permitted' };
  return { ok: true, url: u };
}

function corsHeaders(origin, reqHeaders) {
  const h = new Headers();
  if (origin) h.set('Access-Control-Allow-Origin', origin);
  h.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  h.set('Access-Control-Allow-Headers', reqHeaders || 'Authorization, Content-Type, Accept, X-API-Key, anthropic-version, anthropic-beta, x-goog-api-key, X-TM-Target-URL');
  h.set('Access-Control-Expose-Headers', EXPOSE_RESPONSE_HEADERS);
  h.set('Access-Control-Max-Age', '86400');
  h.set('Vary', 'Origin, Access-Control-Request-Headers');
  return h;
}

function jsonError(status, message, origin) {
  const headers = corsHeaders(origin);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify({ error: { message, relay: true } }), { status, headers });
}

export async function handleRelayRequest(request, env, fetchImpl = fetch) {
  const origin = request.headers.get('Origin') || '';
  const url = new URL(request.url);

  if (request.method === 'GET' && !request.headers.get('X-TM-Target-URL') && (url.pathname === '/' || url.pathname === '/health')) {
    const h = corsHeaders(isOriginAllowed(origin, env) ? origin : '');
    h.set('Content-Type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify({ ok: true, service: 'tianming-web-cors-relay' }), { status: 200, headers: h });
  }

  if (!isOriginAllowed(origin, env)) {
    return jsonError(403, 'Origin not allowed by relay', '');
  }

  if (request.method === 'OPTIONS') {
    const reqHdrs = request.headers.get('Access-Control-Request-Headers') || '';
    return new Response(null, { status: 204, headers: corsHeaders(origin, reqHdrs) });
  }

  if (!ALLOWED_METHODS.has(request.method)) {
    return jsonError(405, 'Method not allowed', origin);
  }

  const targetRaw = request.headers.get('X-TM-Target-URL') || '';
  const checked = validateTargetUrl(targetRaw);
  if (!checked.ok) {
    return jsonError(400, checked.error, origin);
  }

  const outHeaders = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const val = request.headers.get(name);
    if (val !== null) outHeaders.set(name, val);
  }

  const init = {
    method: request.method,
    headers: outHeaders,
    redirect: 'manual'
  };
  if (request.method === 'POST') init.body = request.body;

  let upstream;
  try {
    upstream = await fetchImpl(checked.url.href, init);
  } catch (err) {
    return jsonError(502, 'Upstream request failed: ' + ((err && err.message) || String(err)), origin);
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    return jsonError(502, 'Upstream redirect blocked by relay policy (HTTP ' + upstream.status + ')', origin);
  }

  const respHeaders = new Headers(upstream.headers);
  const cors = corsHeaders(origin);
  cors.forEach((v, k) => respHeaders.set(k, v));
  respHeaders.delete('set-cookie');
  respHeaders.set('Cache-Control', 'no-store');

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: respHeaders
  });
}

export default {
  fetch(request, env) {
    return handleRelayRequest(request, env);
  }
};
