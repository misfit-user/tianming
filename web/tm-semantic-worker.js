// ============================================================
// tm-semantic-worker.js — 语义检索专用 Worker（2026-06-10 perf round5）
//
// 支持两代运行时：
//   · v2（@xenova/transformers@2.17.2）：bge-small-zh-v1.5 / bge-base-zh-v1.5（cls 池化，离线 WASM）
//   · v3（@huggingface/transformers@3）：Qwen3-Embedding-0.6B-ONNX（last_token 池化 + MRL 截断 + WebGPU/WASM）
//
// 协议（postMessage）：
//   主→worker: {cmd:'init', id, opts:{modelName, runtime, dtype, pooling, mrlDim, maxChars, hasLocalModel, localModelRoot, remoteFallbackAllowed}}
//              {cmd:'embedBatch', id, texts:[...], pooling, mrlDim, maxChars}
//              {cmd:'ping', id}
//   worker→主: {kind:'alive'}                          — worker 脚本就绪
//              {kind:'progress', progress, file}        — 模型下载进度
//              {id, ok:true, ...} / {id, ok:false, err} — RPC 应答
// ============================================================

'use strict';

var _pipe = null;
var _loadSource = '';
var _pooling = 'cls';
var _mrlDim = 0;
var _maxChars = 512;

function _post(o) { try { self.postMessage(o); } catch (_) {} }

function _finalizeVec(data, mrlDim) {
  var arr = Array.from(data);
  if (mrlDim > 0 && mrlDim < arr.length) {
    arr = arr.slice(0, mrlDim);
    var norm = 0;
    for (var i = 0; i < arr.length; i++) norm += arr[i] * arr[i];
    norm = Math.sqrt(norm);
    if (norm > 1e-12) {
      for (var j = 0; j < arr.length; j++) arr[j] = arr[j] / norm;
    }
  }
  return arr;
}

async function _loadTransformers(runtime) {
  var e0, e1;
  if (runtime === 'v3') {
    try {
      return { mod: await import('./vendor/transformers-v3/transformers.esm.js'), src: 'local-vendor-v3' };
    } catch (errLocal3) { e0 = errLocal3; }
    try {
      return { mod: await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/+esm'), src: 'jsdelivr-v3' };
    } catch (errJsd3) { e1 = errJsd3; }
    try {
      return { mod: await import('https://esm.sh/@huggingface/transformers@3'), src: 'esm.sh-v3' };
    } catch (e2) {
      throw new Error('transformers v3 加载失败·本地 + 两个 CDN 全部失败：' + (e0 && e0.message) + ' / ' + (e1 && e1.message) + ' / ' + (e2 && e2.message));
    }
  }
  // v2 加载顺序与 tm-semantic-recall.js 主线程路径一致：本地 vendor → jsdelivr → esm.sh
  try {
    return { mod: await import('./vendor/transformers/transformers.esm.js'), src: 'local-vendor' };
  } catch (errLocal) { e0 = errLocal; }
  try {
    return { mod: await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/+esm'), src: 'jsdelivr' };
  } catch (errJsd) { e1 = errJsd; }
  try {
    return { mod: await import('https://esm.sh/@xenova/transformers@2.17.2'), src: 'esm.sh' };
  } catch (e2) {
    throw new Error('transformers.js 加载失败·本地 + 两个 CDN 全部失败：' + (e0 && e0.message) + ' / ' + (e1 && e1.message) + ' / ' + (e2 && e2.message));
  }
}

async function _init(opts) {
  opts = opts || {};
  var runtime = opts.runtime === 'v3' ? 'v3' : 'v2';
  var loaded = await _loadTransformers(runtime);
  var transformers = loaded.mod;
  _loadSource = loaded.src;
  // Cache API 的 put 仅支持 http/https 请求·file:///capacitor:// 等非 http 协议下启用会反复抛错并拖住线程·仅 http(s) 启用(2026-06-14)
  var _tmCacheOk = (typeof location !== 'undefined' && location && (location.protocol === 'http:' || location.protocol === 'https:'));
  transformers.env.useBrowserCache = _tmCacheOk;
  var wasm = transformers.env.backends && transformers.env.backends.onnx && transformers.env.backends.onnx.wasm;
  if (runtime === 'v2') {
    if (!wasm) throw new Error('bundled ONNX WASM configuration unavailable');
    var localWasmRoot = './vendor/transformers/';
    try { if (self.location && self.location.href) localWasmRoot = new URL(localWasmRoot, self.location.href).href; } catch (_) {}
    wasm.wasmPaths = localWasmRoot;
  } else if (wasm && loaded.src === 'local-vendor-v3') {
    var localWasmRoot3 = './vendor/transformers-v3/';
    try { if (self.location && self.location.href) localWasmRoot3 = new URL(localWasmRoot3, self.location.href).href; } catch (_) {}
    wasm.wasmPaths = localWasmRoot3;
  }
  if (opts.hasLocalModel) {
    transformers.env.localModelPath = opts.localModelRoot || './vendor/models/';
    transformers.env.allowLocalModels = true;
    transformers.env.allowRemoteModels = false;
  } else {
    transformers.env.allowLocalModels = false;
    if (!opts.remoteFallbackAllowed) throw new Error('local semantic model assets not reachable; remote fallback disabled');
    transformers.env.allowRemoteModels = true;
    transformers.env.remoteHost = 'https://hf-mirror.com';
    _loadSource = 'hf-mirror';
  }
  var pipeOpts = {
    progress_callback: function (p) {
      if (p && typeof p.progress === 'number') _post({ kind: 'progress', progress: p.progress, file: p.file || '' });
      else if (p && p.status === 'done') _post({ kind: 'progress', progress: 100, file: p.file || '' });
    }
  };
  if (runtime === 'v3') {
    pipeOpts.dtype = opts.dtype || 'q4f16';
    var hasWebGPU = !!(typeof navigator !== 'undefined' && navigator && navigator.gpu);
    if (hasWebGPU && opts.preferWebGPU !== false) pipeOpts.device = 'webgpu';
  } else {
    pipeOpts.quantized = true;
  }
  var modelName = opts.modelName || 'Xenova/bge-small-zh-v1.5';
  _pooling = opts.pooling || (runtime === 'v3' ? 'last_token' : 'cls');
  _mrlDim = Number(opts.mrlDim) > 0 ? Number(opts.mrlDim) : 0;
  _maxChars = Number(opts.maxChars) > 0 ? Number(opts.maxChars) : 512;

  async function _buildPipe(pOpts) {
    try {
      return await transformers.pipeline('feature-extraction', modelName, pOpts);
    } catch (gpuErr) {
      if (runtime === 'v3' && pOpts.device === 'webgpu') {
        var wasmOpts = Object.assign({}, pOpts, { device: 'wasm' });
        return await transformers.pipeline('feature-extraction', modelName, wasmOpts);
      }
      throw gpuErr;
    }
  }

  try {
    _pipe = await _buildPipe(pipeOpts);
  } catch (mirrorErr) {
    if (!opts.hasLocalModel) {
      _loadSource = 'hf-fallback';
      transformers.env.remoteHost = 'https://huggingface.co';
      try {
        _pipe = await _buildPipe(pipeOpts);
      } catch (hfErr) {
        throw new Error('模型加载失败·hf-mirror: ' + mirrorErr.message + ' / huggingface.co: ' + hfErr.message);
      }
    } else {
      throw mirrorErr;
    }
  }
  return _loadSource;
}

self.onmessage = async function (ev) {
  var m = ev.data || {};
  try {
    if (m.cmd === 'init') {
      var src = await _init(m.opts);
      _post({ id: m.id, ok: true, loadSource: src });
    } else if (m.cmd === 'embedBatch') {
      if (!_pipe) { _post({ id: m.id, ok: false, err: 'pipeline not ready' }); return; }
      var texts = Array.isArray(m.texts) ? m.texts : [];
      var vecs = [];
      var pooling = m.pooling || _pooling || 'cls';
      var mrlDim = Number(m.mrlDim) > 0 ? Number(m.mrlDim) : _mrlDim;
      var maxChars = Number(m.maxChars) > 0 ? Number(m.maxChars) : _maxChars;
      for (var i = 0; i < texts.length; i++) {
        var t = String(texts[i] || '').slice(0, maxChars);
        var out = await _pipe(t, { pooling: pooling, normalize: true });
        vecs.push(_finalizeVec(out.data, mrlDim));
      }
      _post({ id: m.id, ok: true, vecs: vecs });
    } else if (m.cmd === 'ping') {
      _post({ id: m.id, ok: true, pong: true });
    }
  } catch (e) {
    _post({ id: m.id, ok: false, err: String(e && e.message || e) });
  }
};

_post({ kind: 'alive' });
