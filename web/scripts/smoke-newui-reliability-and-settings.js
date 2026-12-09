#!/usr/bin/env node
'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const ESM_STAGE = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-rel-esm-'));
fs.writeFileSync(path.join(ESM_STAGE, 'package.json'), '{"type":"module"}');
function importEsm(files, entryRel) {
  for (const [srcAbs, relDst] of files) {
    const dst = path.join(ESM_STAGE, relDst);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(srcAbs, dst);
  }
  return import(pathToFileURL(path.join(ESM_STAGE, entryRel)).href);
}
let pass = 0;
let fail = 0;

async function test(name, fn) {
  try {
    await fn();
    pass++;
    console.log('PASS ' + name);
  } catch (e) {
    fail++;
    console.error('FAIL ' + name + ': ' + (e && e.stack || e));
  }
}

function makeFakeDom() {
  class FakeClassList {
    constructor() { this._set = new Set(); }
    add(...xs) { xs.forEach((x) => { if (x) this._set.add(x); }); }
    remove(...xs) { xs.forEach((x) => this._set.delete(x)); }
    contains(x) { return this._set.has(x); }
    toggle(x, f) { if (f === undefined) { if (this._set.has(x)) this._set.delete(x); else this._set.add(x); } else if (f) this._set.add(x); else this._set.delete(x); }
  }
  class FakeEl {
    constructor(tag) {
      this.tagName = String(tag || 'div').toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.classList = new FakeClassList();
      this.dataset = {};
      this.style = {};
      this.attributes = {};
      this.listeners = {};
      this.textContent = '';
    }
    set className(v) {
      this.classList = new FakeClassList();
      String(v || '').split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
    }
    get className() { return [...this.classList._set].join(' '); }
    get firstChild() { return this.children[0] || null; }
    setAttribute(k, v) { this.attributes[k] = String(v); }
    getAttribute(k) { return this.attributes[k] ?? null; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    dispatch(type) {
      if (typeof this['on' + type] === 'function') this['on' + type]({ target: this, stopPropagation() {} });
      for (const fn of this.listeners[type] || []) fn({ target: this, stopPropagation() {} });
    }
    append(...nodes) {
      for (const n of nodes) {
        if (n == null || n === false) continue;
        if (typeof n === 'string' || typeof n === 'number') {
          this.textContent += String(n);
        } else {
          n.parentNode = this;
          this.children.push(n);
        }
      }
    }
    appendChild(n) { this.append(n); return n; }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx >= 0) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
    }
  }
  const head = new FakeEl('head');
  const body = new FakeEl('body');
  const doc = {
    head,
    body,
    documentElement: new FakeEl('html'),
    createElement(tag) { return new FakeEl(tag); },
    createTextNode(t) { return String(t); }
  };
  return { doc, FakeEl };
}

function loadAiSandbox(extra = {}) {
  const timers = new Set();
  const c = {
    console: { log() {}, warn() {}, error() {} },
    URL,
    AbortController,
    TextDecoder,
    TextEncoder,
    Response,
    Headers,
    performance,
    Date,
    P: { ai: { key: 'sk-test', url: 'https://token.sensenova.cn/v1', model: 'sensenova-6.8-flash' }, conf: {} },
    GM: { turn: 1, running: true },
    localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
    setTimeout(fn, ms) { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; },
    clearTimeout(t) { timers.delete(t); clearTimeout(t); },
    ...extra
  };
  c.window = c;
  c.globalThis = c;
  vm.createContext(c);
  for (const file of ['tm-call-retry-policy.js', 'tm-ai-infra-json.js', 'tm-ai-infra-retry.js', 'tm-ai-infra.js', 'tm-api-models.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), c, { filename: file });
  }
  return {
    c,
    dispose() { for (const t of timers) clearTimeout(t); }
  };
}

async function main() {
  // ── 1. Toast duration, hover-pause, close button, and error protection ──
  await test('toast extends error duration, pauses on hover, supports close button, and preserves errors on trim', async () => {
    const { doc, FakeEl } = makeFakeDom();
    let now = 1000;
    let seq = 0;
    const scheduled = new Map();
    const prevDoc = global.document;
    const prevNode = global.Node;
    const prevPerf = global.performance;
    const prevSet = global.setTimeout;
    const prevClr = global.clearTimeout;
    const prevStorage = global.localStorage;
    const prevWin = global.window;

    global.document = doc;
    global.Node = FakeEl;
    global.window = { localStorage: { getItem() { return null; } } };
    global.localStorage = global.window.localStorage;
    global.performance = { now: () => now };
    global.setTimeout = (fn, ms) => { const id = ++seq; scheduled.set(id, { fn, at: now + ms }); return id; };
    global.clearTimeout = (id) => { scheduled.delete(id); };

    const advance = (ms) => {
      const target = now + ms;
      while (true) {
        const next = [...scheduled.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > target) break;
        now = next[1].at;
        scheduled.delete(next[0]);
        next[1].fn();
      }
      now = target;
    };

    try {
      const mod = await importEsm([
        [path.join(ROOT, 'ui/core/dom.js'), 'ui/core/dom.js'],
        [path.join(ROOT, 'ui/core/numerals.js'), 'ui/core/numerals.js'],
        [path.join(ROOT, 'ui/core/plain.js'), 'ui/core/plain.js'],
        [path.join(ROOT, 'ui/screens/toast.js'), 'ui/screens/toast.js']
      ], 'ui/screens/toast.js');
      const listeners = [];
      const fakeGame = { on(ev, fn) { if (ev === 'kernel:toast') listeners.push(fn); } };
      const emit = (text) => listeners.forEach((fn) => fn({ text }));
      const root = doc.createElement('div');
      mod.installToasts(root, fakeGame);
      const box = root.children[0];

      // Normal short toast
      emit('已保存');
      assert.equal(box.children.length, 1);
      assert.equal(box.children[0].classList.contains('err'), false);
      advance(4500);
      assert.equal(box.children.length, 0, 'normal short toast should dismiss around 4.2s + fade');

      // Long API failure toast
      const apiErr = '回合中断 · AI 请求在等待响应头时超过 150 秒期限，未收到完整结果；这不能单凭日志判断为模型故障，可检查诊断后重试。；当前页面保留了 5 份完整响应，重试时严格校验后复用；本地持久候选状态见耗时诊断。';
      emit(apiErr);
      assert.equal(box.children.length, 1);
      const slip = box.children[0];
      assert.equal(slip.classList.contains('err'), true, 'API failure toast must carry .err class');
      assert.equal(slip.attributes.role, 'alert');
      const closeBtn = slip.children.find((ch) => ch.classList.contains('toast-close'));
      assert(closeBtn, 'error toast must provide a close button');

      // Still visible well after old 4.3s timeout!
      advance(6000);
      assert.equal(box.children.length, 1, 'error toast must remain visible at 6s');

      // Hovering pauses countdown indefinitely
      slip.dispatch('mouseenter');
      advance(60000);
      assert.equal(box.children.length, 1, 'hovered error toast must stay pinned');

      // Leaving resumes remaining time and later dismisses
      slip.dispatch('mouseleave');
      advance(5000);
      assert.equal(box.children.length, 1, 'unhovered error toast should still have remaining time');

      // Close button dismisses immediately (after fade)
      closeBtn.dispatch('click');
      assert.equal(slip.classList.contains('out'), true);
      advance(300);
      assert.equal(box.children.length, 0);

      // Trimming evicts normal toasts before error toasts
      now += 3000;
      emit('普通消息一');
      emit('回合中断 · 必要错误不可被挤掉');
      emit('普通消息二');
      emit('普通消息三');
      emit('普通消息四');
      assert.equal(box.children.length, 4);
      assert(box.children.some((el) => el.classList.contains('err')), 'error toast must survive normal toast overflow');
    } finally {
      global.document = prevDoc;
      global.Node = prevNode;
      global.performance = prevPerf;
      global.setTimeout = prevSet;
      global.clearTimeout = prevClr;
      global.localStorage = prevStorage;
      global.window = prevWin;
    }
  });

  // ── 2. AI reliability improvements (408, Safari Load failed, broken 200 JSON, response_format 400, 429 throttle/backoff, thinking header timeout) ──
  await test('AI retry recovers from HTTP 408, broken 200 JSON, response_format 400, and backs off queue on 429', async () => {
    const sb = loadAiSandbox();
    const { c } = sb;
    try {
      // 408 retry
      c._aiRetryDelay = () => 1;
      c._aiQueue.enqueue = (fn) => fn();
      let calls408 = 0;
      c.fetch = async () => ++calls408 === 1
        ? { ok: false, status: 408, headers: { get() { return null; } }, text: async () => 'request timeout' }
        : { ok: true, status: 200, headers: { get() { return 'application/json'; } }, json: async () => ({ choices: [{ message: { content: 'ok-408' } }] }) };
      const r408 = await c._aiFetchWithRetryInner('https://fixture.invalid/v1/chat/completions', { messages: [{ role: 'user', content: 'hi' }], max_tokens: 100 }, null, { apiKey: 'k', maxRetries: 1, timeoutMs: 5000 });
      assert.equal(calls408, 2);
      assert.equal(r408.choices[0].message.content, 'ok-408');

      // Broken 200 JSON body retry (even with _configuredRetries)
      let callsJson = 0;
      c.fetch = async () => ++callsJson === 1
        ? { ok: true, status: 200, headers: { get() { return 'application/json'; } }, json: async () => { throw new SyntaxError('Unexpected end of JSON input'); } }
        : { ok: true, status: 200, headers: { get() { return 'application/json'; } }, json: async () => ({ choices: [{ message: { content: 'ok-json' } }] }) };
      const rJson = await c._aiFetchWithRetryInner('https://fixture.invalid/v1/chat/completions', { messages: [{ role: 'user', content: 'hi' }], max_tokens: 100 }, null, { apiKey: 'k', maxRetries: 1, _configuredRetries: true, timeoutMs: 5000 });
      assert.equal(callsJson, 2);
      assert.equal(rJson.choices[0].message.content, 'ok-json');

      // Safari Load failed retryability
      assert.equal(c.TM.CallRetryPolicy.retryable(new TypeError('Load failed')), true);
      assert.equal(c._isAINetworkError(new TypeError('Load failed')), true);
      assert.equal(c.TM.CallRetryPolicy.retryable({ status: 408 }), true);
      assert.equal(c.TM.CallRetryPolicy.retryable({ code: 'AI_RESPONSE_PARSE' }), true);

      // 400 rejecting response_format(json_object) strips field once without mutating caller body
      const origBody = { model: 'm', messages: [{ role: 'user', content: 'hi' }], response_format: { type: 'json_object' }, max_tokens: 100 };
      const sentBodies = [];
      c.fetch = async (_u, init) => {
        sentBodies.push(JSON.parse(init.body));
        if (sentBodies.length === 1) {
          return { ok: false, status: 400, headers: { get() { return null; } }, text: async () => '{"error":"response_format json_object is not supported"}' };
        }
        return { ok: true, status: 200, headers: { get() { return 'application/json'; } }, json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }) };
      };
      const rRf = await c._aiFetchWithRetryInner('https://fixture.invalid/v1/chat/completions', origBody, null, { apiKey: 'k', maxRetries: 0, timeoutMs: 5000 });
      assert.equal(sentBodies.length, 2);
      assert.deepEqual(sentBodies[0].response_format, { type: 'json_object' });
      assert.equal(sentBodies[1].response_format, undefined);
      assert.deepEqual(origBody.response_format, { type: 'json_object' }, 'caller body must not be mutated');
      assert.equal(rRf.choices[0].message.content, '{"ok":true}');

      // 429 triggers _aiQueue throttle cooldown (dropping adaptive concurrency from 8 back to 3)
      c._aiQueue.noteThrottle(429);
      const qStats = c._aiQueue.stats();
      assert.equal(qStats.conf.maxConcurrent, 3, '429 throttle must drop adaptive concurrency to base 3');
      assert(qStats.health.cooldownUntil > Date.now());
    } finally {
      sb.dispose();
    }
  });

  await test('429 backoff floor without Retry-After and thinking-mode header timeout floor work as designed', async () => {
    const sb = loadAiSandbox();
    const { c } = sb;
    try {
      // 429 without Retry-After: base 2500ms -> range [1250, 2500]
      for (let i = 0; i < 10; i++) {
        const d = c._aiRetryDelay({ status: 429, headers: { get() { return null; } } }, 0);
        assert(d >= 1250 && d <= 2500, `429 delay ${d} out of [1250,2500]`);
      }
      // Thinking mode unset: keeps exact 150s
      c.P.ai.thinking = undefined;
      assert.equal(c._aiFirstResponseTimeout(10000, { timeoutMs: 150000 }), 150000);
      // Thinking mode enabled: raises auto header floor to 240s
      c.P.ai.thinking = true;
      assert.equal(c._aiFirstResponseTimeout(10000, { timeoutMs: 150000 }), 240000);
      // Explicit firstResponseTimeoutMs always wins
      c.P.ai.firstResponseTimeoutMs = 300000;
      assert.equal(c._aiFirstResponseTimeout(10000, { timeoutMs: 150000 }), 300000);
    } finally {
      sb.dispose();
    }
  });

  // ── 3. Web CORS preflight diagnostic accuracy ──
  await test('Web CORS diagnostic triggers on cross-origin browser fetch failure and stays off on Electron/Android/offline', async () => {
    const webSb = loadAiSandbox({
      location: { protocol: 'https:', origin: 'https://misfit-user.github.io', href: 'https://misfit-user.github.io/tianming/web/?ui=new' },
      navigator: { onLine: true }
    });
    try {
      const err = new TypeError('Failed to fetch');
      assert.equal(webSb.c._tmAiLikelyWebCors('https://token.sensenova.cn/v1/chat/completions', err), true);
      assert.equal(webSb.c._tmAiLikelyWebCors('https://misfit-user.github.io/api', err), false, 'same-origin is not CORS');
      const human = webSb.c._tmAiErrHuman(err);
      assert(human && human.includes('CORS') && human.includes('OPTIONS') && human.includes('桌面端'), 'human error must explain CORS preflight');

      await assert.rejects(
        webSb.c.TM.APIModels.list({ url: 'https://token.sensenova.cn/v1', key: 'sk-test' }, { fetch: async () => { throw new TypeError('Failed to fetch'); } }),
        (e) => e.message.includes('CORS') && e.message.includes('OPTIONS')
      );

      // Electron desktop: must NOT report Web CORS
      webSb.c.tianming = { isDesktop: true };
      assert.equal(webSb.c._tmAiLikelyWebCors('https://token.sensenova.cn/v1/chat/completions', err), false);
      delete webSb.c.tianming;

      // Capacitor Android: must NOT report Web CORS
      webSb.c.Capacitor = { isNativePlatform: () => true };
      assert.equal(webSb.c._tmAiLikelyWebCors('https://token.sensenova.cn/v1/chat/completions', err), false);
      delete webSb.c.Capacitor;

      // Offline: must NOT report Web CORS
      webSb.c.navigator = { onLine: false };
      assert.equal(webSb.c._tmAiLikelyWebCors('https://token.sensenova.cn/v1/chat/completions', err), false);
    } finally {
      webSb.dispose();
    }
  });

  // ── 3b. Web CORS automatic relay fallback + origin cache + Worker security ──
  await test('Web CORS auto-relay transparently routes preflight-blocked APIs, caches origin, stays off on desktop, and validates Worker SSRF/CORS', async () => {
    const webSb = loadAiSandbox({
      location: { protocol: 'https:', origin: 'https://misfit-user.github.io', href: 'https://misfit-user.github.io/tianming/?ui=new' },
      navigator: { onLine: true }
    });
    try {
      const { c } = webSb;
      // Reject insecure/invalid proxy URLs
      assert.equal(c._tmSetWebCorsProxyUrl('http://evil.example/relay').ok, false);
      assert.equal(c._tmSetWebCorsProxyUrl('https://user:pass@relay.example').ok, false);
      assert.equal(c._tmSetWebCorsProxyUrl('not-a-url').ok, false);
      assert.equal(c._tmSetWebCorsProxyUrl('https://tm-relay.example.workers.dev/').ok, true);
      assert.equal(c._tmGetWebCorsProxyUrl(), 'https://tm-relay.example.workers.dev');

      const seen = [];
      c.fetch = async (url, init) => {
        seen.push({ url: String(url), headers: init && init.headers, method: init && init.method });
        if (String(url).startsWith('https://token.sensenova.cn/')) {
          throw new TypeError('Failed to fetch');
        }
        if (String(url) === 'https://tm-relay.example.workers.dev') {
          assert.equal(init.headers['X-TM-Target-URL'], 'https://token.sensenova.cn/v1/chat/completions');
          assert.equal(init.headers.Authorization, 'Bearer sk-live');
          return new Response(JSON.stringify({ choices: [{ message: { content: 'relayed-ok' } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        throw new Error('unexpected url: ' + url);
      };

      // 1st call: tries direct -> CORS error -> retries via relay -> caches origin
      const r1 = await c._tmAIFetch('https://token.sensenova.cn/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sk-live' },
        body: JSON.stringify({ model: 'sensenova-6.8-flash', messages: [] })
      });
      assert.equal(r1.status, 200);
      assert.equal((await r1.json()).choices[0].message.content, 'relayed-ok');
      assert.equal(seen.length, 2, 'first call tries direct then relay');
      assert.equal(seen[0].url, 'https://token.sensenova.cn/v1/chat/completions');
      assert.equal(seen[1].url, 'https://tm-relay.example.workers.dev');

      // 2nd call to same origin: goes straight to relay without wasting a failed direct preflight
      const r2 = await c._tmAIFetch('https://token.sensenova.cn/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sk-live' },
        body: '{}'
      });
      assert.equal(r2.status, 200);
      assert.equal(seen.length, 3, 'cached origin skips failing direct attempt');
      assert.equal(seen[2].url, 'https://tm-relay.example.workers.dev');

      // Relay unreachable tags error and produces distinct diagnostic message
      c._tmSetWebCorsProxyUrl('https://dead-relay.example.workers.dev');
      c.fetch = async () => { throw new TypeError('Failed to fetch'); };
      let relayErr = null;
      try {
        await c._tmAIFetch('https://token.sensenova.cn/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer sk-live' }, body: '{}' });
      } catch (e) { relayErr = e; }
      assert(relayErr && relayErr._tmCorsRelayFailed === true, 'relay failure must be tagged');
      const relayMsg = c._tmAiWebCorsMessage('https://token.sensenova.cn/v1/chat/completions', relayErr);
      assert(relayMsg.includes('网页跨域中转') && relayMsg.includes('未连通'), 'relay failure message must distinguish relay error');

      // Electron desktop never uses web CORS relay
      c.tianming = { isDesktop: true };
      const desktopSeen = [];
      c.fetch = async (url) => { desktopSeen.push(String(url)); return new Response('{}', { status: 200 }); };
      await c._tmAIFetch('https://token.sensenova.cn/v1/chat/completions', { method: 'POST', headers: {} });
      assert.deepEqual(desktopSeen, ['https://token.sensenova.cn/v1/chat/completions']);
      delete c.tianming;
    } finally {
      webSb.dispose();
    }

    // Verify Cloudflare Worker script (scripts/web-cors-relay-worker.js) directly in Node
    const workerMod = await importEsm([
      [path.resolve(ROOT, '..', 'scripts/web-cors-relay-worker.js'), 'scripts/web-cors-relay-worker.js']
    ], 'scripts/web-cors-relay-worker.js');
    const makeReq = (method, hdrs = {}, body = null) => new Request('https://relay.example.workers.dev/', { method, headers: hdrs, body });

    // OPTIONS preflight from GitHub Pages -> 204 with full CORS headers
    const pre = await workerMod.handleRelayRequest(makeReq('OPTIONS', {
      Origin: 'https://misfit-user.github.io',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization, content-type, x-tm-target-url'
    }), {});
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get('access-control-allow-origin'), 'https://misfit-user.github.io');
    assert(pre.headers.get('access-control-allow-methods').includes('POST'));
    assert(pre.headers.get('access-control-allow-headers').includes('x-tm-target-url'));

    // Untrusted Origin blocked -> 403
    const badOrigin = await workerMod.handleRelayRequest(makeReq('POST', { Origin: 'https://evil.example', 'X-TM-Target-URL': 'https://token.sensenova.cn/v1/chat/completions' }, '{}'), {});
    assert.equal(badOrigin.status, 403);

    // SSRF targets blocked -> 400
    for (const badTarget of [
      'http://token.sensenova.cn/v1/chat/completions',
      'https://127.0.0.1/admin',
      'https://169.254.169.254/latest/meta-data/',
      'https://[::1]/secret',
      'https://localhost/v1',
      'https://internal.local/v1',
      'https://user:pass@token.sensenova.cn/v1',
      'https://token.sensenova.cn:8443/v1'
    ]) {
      const r = await workerMod.handleRelayRequest(makeReq('POST', { Origin: 'https://misfit-user.github.io', 'X-TM-Target-URL': badTarget }, '{}'), {});
      assert.equal(r.status, 400, 'SSRF target must be rejected: ' + badTarget);
    }

    // Valid upstream POST forwarded with redirect:'manual', Auth preserved, cookies stripped, CORS headers attached
    let forwarded = null;
    const okRes = await workerMod.handleRelayRequest(
      makeReq('POST', { Origin: 'https://misfit-user.github.io', Authorization: 'Bearer sk-ok', 'Content-Type': 'application/json', 'X-TM-Target-URL': 'https://token.sensenova.cn/v1/chat/completions' }, '{"model":"m"}'),
      {},
      async (u, init) => {
        forwarded = { u, method: init.method, redirect: init.redirect, auth: init.headers.get('authorization'), hasTargetHdr: init.headers.has('x-tm-target-url') };
        return new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'sid=bad' } });
      }
    );
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), '{"ok":true}');
    assert.equal(okRes.headers.get('access-control-allow-origin'), 'https://misfit-user.github.io');
    assert.equal(okRes.headers.get('set-cookie'), null, 'upstream set-cookie must be stripped');
    assert.equal(forwarded.u, 'https://token.sensenova.cn/v1/chat/completions');
    assert.equal(forwarded.redirect, 'manual');
    assert.equal(forwarded.auth, 'Bearer sk-ok');
    assert.equal(forwarded.hasTargetHdr, false, 'X-TM-Target-URL must not leak upstream');

    // Upstream 3xx redirect blocked -> 502
    const redirRes = await workerMod.handleRelayRequest(
      makeReq('POST', { Origin: 'https://misfit-user.github.io', 'X-TM-Target-URL': 'https://token.sensenova.cn/v1/chat/completions' }, '{}'),
      {},
      async () => new Response(null, { status: 302, headers: { Location: 'http://127.0.0.1/' } })
    );
    assert.equal(redirRes.status, 502);
  });

  // ── 4. Web resource loader resilience (net.js, scenario loader, startup contract) ──
  await test('net.js fetchWithRetry, mapLimit, and loadScriptResilient recover from transient errors and cap concurrency', async () => {
    const net = await importEsm([
      [path.join(ROOT, 'ui/core/net.js'), 'ui/core/net.js']
    ], 'ui/core/net.js');

    // mapLimit concurrency cap & order preservation
    let active = 0;
    let peak = 0;
    const mapped = await net.mapLimit([1, 2, 3, 4, 5, 6, 7, 8], 3, async (x) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return x * 10;
    });
    assert.deepEqual(mapped, [10, 20, 30, 40, 50, 60, 70, 80]);
    assert(peak <= 3, `mapLimit exceeded cap: peak=${peak}`);

    // fetchWithRetry: 1 network error + 1 HTTP 503 + 1 success with cache-busting
    const prevFetch = global.fetch;
    const seen = [];
    try {
      global.fetch = async (url, init) => {
        seen.push({ url, cache: init && init.cache });
        if (seen.length === 1) throw new TypeError('Failed to fetch');
        if (seen.length === 2) return { ok: false, status: 503, headers: { get() { return null; } } };
        return { ok: true, status: 200, headers: { get() { return 'application/json'; } }, json: async () => ({ loaded: true }) };
      };
      const got = await net.fetchWithRetry('https://example.test/data.json', { attempts: 3, retryDelayMs: 5, responseType: 'json' });
      assert.deepEqual(got, { loaded: true });
      assert.equal(seen.length, 3);
      assert.equal(seen[0].url, 'https://example.test/data.json');
      assert(seen[1].url.includes('tmr=1-'), 'retry 1 must cache-bust');
      assert.equal(seen[1].cache, 'reload');
      assert(seen[2].url.includes('tmr=2-'), 'retry 2 must cache-bust');

      // 404 stops immediately without wasting retries
      let calls404 = 0;
      global.fetch = async () => { calls404++; return { ok: false, status: 404, headers: { get() { return null; } } }; };
      await assert.rejects(net.fetchWithRetry('https://example.test/missing.json', { attempts: 3, retryDelayMs: 5, responseType: 'json' }), /HTTP 404/);
      assert.equal(calls404, 1);
    } finally {
      global.fetch = prevFetch;
    }

    // loadScriptResilient: removes failed script and succeeds on retry
    const prevDoc = global.document;
    const { doc } = makeFakeDom();
    let scriptAttempts = 0;
    let readyVal = null;
    const origAppend = doc.head.append.bind(doc.head);
    doc.head.append = (...nodes) => {
      origAppend(...nodes);
      const s = nodes[0];
      scriptAttempts++;
      setTimeout(() => {
        if (scriptAttempts === 1) s.onerror();
        else { readyVal = { ok: true }; s.onload(); }
      }, 5);
    };
    global.document = doc;
    try {
      const env = await net.loadScriptResilient('https://example.test/env.js', { attempts: 3, timeoutMs: 2000, retryDelayMs: 5, readyCheck: () => readyVal });
      assert.deepEqual(env, { ok: true });
      assert.equal(scriptAttempts, 2);
      assert.equal(doc.head.children.length, 1, 'failed first script element must be removed');
    } finally {
      global.document = prevDoc;
    }
  });

  await test('startup contract catches failed classic web scripts and renders refresh button', async () => {
    const { doc } = makeFakeDom();
    let reloaded = false;
    const c = {
      TM: { platform: {} },
      startGame() {}, enterGame() {}, fullLoadGame() {}, endTurn() {}, renderGameState() {}, callAISmart() {},
      TMNumberParser: { parseNumber() {} },
      TMWorldEra: { resolve() {} },
      TM_SaveDB: {}, HujiEngine: {}, EnvCapacityEngine: {}, TimeUtils: {},
      __tmFailedScripts: ['tm-battle-turn.js', 'tm-keju.js'],
      location: { reload() { reloaded = true; } },
      document: doc,
      console: { error() {} }
    };
    c.window = c;
    c.globalThis = c;
    vm.createContext(c);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-startup-contract.js'), 'utf8'), c, { filename: 'tm-startup-contract.js' });
    assert.equal(c.__tmStartupContract.ok, false);
    assert.deepEqual(c.__tmStartupContract.failedScripts, ['tm-battle-turn.js', 'tm-keju.js']);
    assert.equal(doc.body.children.length, 1);
    const panel = doc.body.children[0];
    assert(panel.textContent.includes('tm-battle-turn.js'), 'failure panel must name failed script');
    const btn = panel.children.find((ch) => ch.tagName === 'BUTTON');
    assert(btn, 'failure panel must include refresh retry button');
    btn.dispatch('click');
    assert.equal(reloaded, true);
  });

  // ── 5. Battle toggles visible & persistent on Title Screen AND In-Game ──
  await test('御驾亲征 and 他方战事旁观 are visible on title screen, persist new-game defaults, and isolate in-game state', async () => {
    const prevWin = global.window;
    const prevDoc = global.document;
    const prevLS = global.localStorage;
    const toasts = [];
    let savePCount = 0;

    const fakeWin = {
      P: { ai: {}, conf: {} },
      GM: { running: false, _yujiaQinzheng: false, _yujiaObserve: false },
      toast(msg) { toasts.push(msg); },
      saveP() { savePCount++; },
      localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
      addEventListener() {}
    };
    const fakeDoc = { addEventListener() {} };
    global.window = fakeWin;
    global.document = fakeDoc;
    global.localStorage = fakeWin.localStorage;

    try {
      // Load tm-battle-turn.js into fakeWin
      const btCtx = Object.assign({ console, document: fakeDoc }, { window: fakeWin });
      vm.createContext(btCtx);
      vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-battle-turn.js'), 'utf8'), btCtx, { filename: 'tm-battle-turn.js' });
      assert.equal(typeof fakeWin._tmSetYujiaQinzheng, 'function');
      assert.equal(typeof fakeWin._tmSetYujiaObserve, 'function');

      const cfg = await importEsm([
        [path.join(ROOT, 'ui/core/bus.js'), 'ui/core/bus.js'],
        [path.join(ROOT, 'ui/core/numerals.js'), 'ui/core/numerals.js'],
        [path.join(ROOT, 'ui/core/settings.js'), 'ui/core/settings.js'],
        [path.join(ROOT, 'ui/adapter/clock.js'), 'ui/adapter/clock.js'],
        [path.join(ROOT, 'ui/adapter/config.js'), 'ui/adapter/config.js']
      ], 'ui/adapter/config.js');

      // 1) Title screen (GM.running === false): battle group MUST be present at top!
      let groups = cfg.toggles();
      assert.equal(groups[0].group, '战事（新局默认）');
      assert.deepEqual(groups[0].rows.map((r) => r.key), ['game:_yujiaQinzheng', 'game:_yujiaObserve']);
      assert.equal(groups[0].rows[0].on, false);

      // 2) Toggling on Title Screen persists to P.conf default & saves P
      cfg.setToggle('game:_yujiaQinzheng', true);
      assert.equal(fakeWin.P.conf.yujiaQinzhengDefault, true);
      assert.equal(savePCount, 1);
      assert(toasts[0].includes('开新局时自动生效'));
      groups = cfg.toggles();
      assert.equal(groups[0].rows[0].on, true);

      // 3) Entering an existing save with GM._yujiaQinzheng === false keeps per-save value and shows 战事（本局）
      fakeWin.GM = { running: true, _yujiaQinzheng: false, _yujiaObserve: true };
      groups = cfg.toggles();
      assert.equal(groups[0].group, '战事（本局）');
      assert.equal(groups[0].rows[0].on, false, 'in-game must reflect save GM._yujiaQinzheng');
      assert.equal(groups[0].rows[1].on, true, 'in-game must reflect save GM._yujiaObserve');

      // 4) Toggling in-game updates GM without clobbering P.conf default
      cfg.setToggle('game:_yujiaQinzheng', true);
      assert.equal(fakeWin.GM._yujiaQinzheng, true);
      cfg.setToggle('game:_yujiaQinzheng', false);
      assert.equal(fakeWin.GM._yujiaQinzheng, false);
      assert.equal(fakeWin.P.conf.yujiaQinzhengDefault, true, 'in-game toggle must not clobber title-screen new-game default');

      // 5) New UI firstResponseTimeoutSec round-trip in saveAi / aiConfig
      const saved = cfg.saveAi('primary', { url: 'https://api.example/v1', key: 'sk-1', model: 'm1', firstResponseTimeoutSec: '240' });
      assert.equal(saved.ok, true);
      assert.equal(fakeWin.P.ai.firstResponseTimeoutMs, 240000);
      assert.equal(cfg.aiConfig('primary').firstResponseTimeoutSec, 240);
    } finally {
      global.window = prevWin;
      global.document = prevDoc;
      global.localStorage = prevLS;
    }
  });

  console.log(`\nSUMMARY: ${pass} PASS / ${fail} FAIL`);
  fs.rmSync(ESM_STAGE, { recursive: true, force: true });
  if (fail) process.exitCode = 1;
}

main().catch((err) => {
  fs.rmSync(ESM_STAGE, { recursive: true, force: true });
  console.error(err);
  process.exitCode = 1;
});
