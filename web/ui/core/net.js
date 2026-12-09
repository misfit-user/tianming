// 网页端资源健壮加载：对 http(s) 静态资源（贴图、3D 模型、光照图、矢量脚本、样式、史料 JSON）统一提供
// 分块停滞超时、退避重试、重试去缓存与并发限流；本地 file:// 或桌面端保持零开销直连。

export function isRemoteUrl(url) {
  return /^https?:/i.test(String(url || ''));
}

export function retryUrl(url, attempt) {
  const s = String(url || '');
  if (!attempt || attempt <= 0 || !isRemoteUrl(s)) return s;
  const sep = s.includes('?') ? '&' : '?';
  return `${s}${sep}tmr=${attempt}-${Date.now()}`;
}

export async function mapLimit(items, limit, fn) {
  const list = Array.from(items || []);
  if (!list.length) return [];
  const cap = Math.max(1, Math.min(limit || list.length, list.length));
  const out = new Array(list.length);
  let cursor = 0;
  async function worker() {
    while (cursor < list.length) {
      const idx = cursor++;
      out[idx] = await fn(list[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: cap }, worker));
  return out;
}

export async function fetchWithRetry(url, {
  attempts = 3,
  stallMs = 25000,
  responseType = 'blob',
  onProgress,
  retryDelayMs = 900
} = {}) {
  let lastErr = null;
  const tries = Math.max(1, isRemoteUrl(url) ? attempts : 1);
  for (let attempt = 0; attempt < tries; attempt++) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = null;
    const bump = () => {
      if (!ctrl || !(stallMs > 0)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => ctrl.abort(), stallMs);
    };
    try {
      bump();
      const target = retryUrl(url, attempt);
      const init = {};
      if (ctrl) init.signal = ctrl.signal;
      if (attempt > 0) init.cache = 'reload';
      const res = await fetch(target, init);
      if (!res.ok) {
        const err = new Error('HTTP ' + res.status);
        err.status = res.status;
        throw err;
      }
      const total = Number(res.headers && res.headers.get && res.headers.get('content-length')) || 0;
      let result;
      if (res.body && typeof res.body.getReader === 'function' && (typeof onProgress === 'function' || responseType === 'blob' || responseType === 'arrayBuffer')) {
        const reader = res.body.getReader();
        const chunks = [];
        let loaded = 0;
        for (;;) {
          bump();
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.byteLength;
          if (typeof onProgress === 'function') onProgress(loaded, total);
        }
        if (responseType === 'json') {
          const text = await new Blob(chunks).text();
          result = JSON.parse(text);
        } else if (responseType === 'arrayBuffer') {
          result = await new Blob(chunks).arrayBuffer();
        } else {
          result = new Blob(chunks, { type: (res.headers && res.headers.get && res.headers.get('content-type')) || 'application/octet-stream' });
        }
      } else if (responseType === 'json') {
        result = await res.json();
      } else if (responseType === 'arrayBuffer') {
        result = await res.arrayBuffer();
        if (typeof onProgress === 'function') onProgress(result.byteLength, total || result.byteLength);
      } else {
        result = await res.blob();
        if (typeof onProgress === 'function') onProgress(result.size, total || result.size);
      }
      if (timer) clearTimeout(timer);
      return result;
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastErr = err;
      if (err && err.status === 404) break;
      if (attempt + 1 < tries && retryDelayMs > 0) {
        await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
      }
    }
  }
  throw lastErr || new Error('资源载入失败：' + url);
}

export function loadImageResilient(url, { attempts = 3, stallMs = 25000, onProgress, retryDelayMs = 900 } = {}) {
  const direct = (src) => new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图载入失败：' + url));
    img.src = src;
  });
  if (typeof fetch !== 'function' || !isRemoteUrl(url)) return direct(url);
  return (async () => {
    const blob = await fetchWithRetry(url, { attempts, stallMs, responseType: 'blob', onProgress, retryDelayMs });
    const objUrl = URL.createObjectURL(blob);
    try { return await direct(objUrl); } finally { URL.revokeObjectURL(objUrl); }
  })().catch((err) => {
    throw new Error('图载入失败：' + url + (err && err.message ? '（' + err.message + '）' : ''));
  });
}

export async function loadScriptResilient(url, { attempts = 3, timeoutMs = 35000, readyCheck, retryDelayMs = 1000 } = {}) {
  if (typeof readyCheck === 'function') {
    const existing = readyCheck();
    if (existing) return existing;
  }
  let lastErr = null;
  const tries = Math.max(1, isRemoteUrl(url) ? attempts : 1);
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const value = await new Promise((resolve, reject) => {
        let settled = false;
        const s = document.createElement('script');
        let timer = null;
        const cleanup = (remove) => {
          if (timer) clearTimeout(timer);
          s.onload = null;
          s.onerror = null;
          if (remove) s.remove();
        };
        const fail = (err) => {
          if (settled) return;
          settled = true;
          cleanup(true);
          reject(err);
        };
        s.src = retryUrl(url, attempt);
        s.onload = () => {
          if (settled) return;
          const got = typeof readyCheck === 'function' ? readyCheck() : true;
          if (got) {
            settled = true;
            cleanup(false);
            resolve(got);
          } else {
            fail(new Error('脚本未注册预期数据：' + url));
          }
        };
        s.onerror = () => fail(new Error('脚本载入失败：' + url));
        if (timeoutMs > 0) timer = setTimeout(() => fail(new Error('脚本载入超时：' + url)), timeoutMs);
        document.head.append(s);
      });
      return value;
    } catch (err) {
      lastErr = err;
      if (attempt + 1 < tries && retryDelayMs > 0) {
        await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
      }
    }
  }
  throw lastErr || new Error('脚本载入失败：' + url);
}
