#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const WEB = path.resolve(__dirname, '..');
const RECALL_SRC = fs.readFileSync(path.join(WEB, 'tm-semantic-recall.js'), 'utf8');

function makeFakeIDB() {
  const rows = new Map();
  return {
    open() {
      const req = {};
      setImmediate(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          transaction() {
            const tx = {
              objectStore() {
                return {
                  put(v) { rows.set(v.id, v); },
                  delete(k) { rows.delete(k); },
                  getAll() {
                    const r = {};
                    setImmediate(() => { r.result = Array.from(rows.values()); if (r.onsuccess) r.onsuccess({ target: r }); });
                    return r;
                  }
                };
              }
            };
            setImmediate(() => { if (tx.oncomplete) tx.oncomplete(); });
            return tx;
          }
        };
        req.result = db;
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    }
  };
}

// missing: URL fragments served as 404 even inside a listed model dir (simulates a half-delivered package).
function bootContext({ localModels = ['Xenova/bge-small-zh-v1.5'], missing = [], conf = {} } = {}) {
  const workerEvents = { initOpts: [], embedBatches: [] };
  const fakeWorker = class FakeWorker {
    constructor() {
      setImmediate(() => { if (this.onmessage) this.onmessage({ data: { kind: 'alive' } }); });
    }
    postMessage(m) {
      if (m.cmd === 'init') {
        workerEvents.initOpts.push(m.opts);
        setImmediate(() => { if (this.onmessage) this.onmessage({ data: { id: m.id, ok: true, loadSource: 'local-vendor' } }); });
      } else if (m.cmd === 'embedBatch') {
        workerEvents.embedBatches.push({ texts: m.texts.slice(), pooling: m.pooling });
        const vecs = m.texts.map(() => [0.6, 0.8]);
        setImmediate(() => { if (this.onmessage) this.onmessage({ data: { id: m.id, ok: true, vecs } }); });
      }
    }
    terminate() {}
  };

  const ctx = {
    console,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval() {},
    URL,
    addEventListener() {},
    Worker: fakeWorker,
    indexedDB: makeFakeIDB(),
    location: { href: 'http://127.0.0.1/index.html', protocol: 'http:' },
    document: { baseURI: 'http://127.0.0.1/index.html' },
    P: { id: 'sc-test', conf: Object.assign({}, conf) },
    GM: {
      running: true,
      turn: 1,
      _campaignId: 'camp-1',
      _timelineId: 'tl-1',
      shijiHistory: [{ turn: 1, shizhengji: '延安府大旱，知府张允登开仓放粮赈济流民。' }],
      _chronicle: [],
      _foreshadows: []
    },
    fetch: async (url) => {
      const u = String(url);
      const hit = localModels.some((m) => u.includes('/vendor/models/' + m + '/'))
        && !missing.some((part) => u.includes(part));
      return { ok: hit };
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(RECALL_SRC, ctx, { filename: 'tm-semantic-recall.js' });
  return { ctx, workerEvents };
}

(async function main() {
  // 1. Default profile uses cls pooling + v3 version + query instruction on query side only
  const r1 = bootContext({ localModels: ['Xenova/bge-small-zh-v1.5'] });
  const sr1 = r1.ctx.SemanticRecall;
  assert.strictEqual(sr1.status().modelProfile, 'bge-small-zh-v1.5');
  assert.strictEqual(sr1.status().modelVersion, 'bge-small-zh-v1.5:cls-qinst-v3');
  assert.strictEqual(sr1.status().pooling, 'cls');

  sr1.enable();
  assert.strictEqual(await sr1.ensureModel(), true);
  assert.strictEqual(r1.workerEvents.initOpts[0].pooling, 'cls');
  assert.strictEqual(r1.workerEvents.initOpts[0].modelName, 'Xenova/bge-small-zh-v1.5');

  const built = await sr1.buildIndex();
  assert.strictEqual(built.ok, true);
  assert.ok(r1.workerEvents.embedBatches.length >= 1, 'document embedding ran');
  const docBatch = r1.workerEvents.embedBatches[0];
  assert.strictEqual(docBatch.pooling, 'cls');
  assert.ok(!docBatch.texts[0].startsWith('为这个句子生成表示以用于检索相关文章：'), 'document text must NOT carry query instruction');

  const hits = await sr1.search('延安赈灾', { topK: 3 });
  assert.ok(hits.length >= 1, 'search returned hit');
  const qBatch = r1.workerEvents.embedBatches[r1.workerEvents.embedBatches.length - 1];
  assert.strictEqual(qBatch.pooling, 'cls');
  assert.strictEqual(qBatch.texts[0], '为这个句子生成表示以用于检索相关文章：延安赈灾');

  // 2. Auto-upgrade to bge-base-zh-v1.5 when local vendor/models/Xenova/bge-base-zh-v1.5 exists
  const r2 = bootContext({ localModels: ['Xenova/bge-small-zh-v1.5', 'Xenova/bge-base-zh-v1.5'] });
  const sr2 = r2.ctx.SemanticRecall;
  sr2.enable();
  assert.strictEqual(await sr2.ensureModel(), true);
  assert.strictEqual(sr2.status().modelProfile, 'bge-base-zh-v1.5');
  assert.strictEqual(sr2.status().modelName, 'Xenova/bge-base-zh-v1.5');
  assert.strictEqual(sr2.status().modelVersion, 'bge-base-zh-v1.5:cls-qinst-v3');
  assert.strictEqual(r2.workerEvents.initOpts[0].modelName, 'Xenova/bge-base-zh-v1.5');

  // 3. Explicit P.conf.semanticRecallModel='bge-base-zh-v1.5' & setModelProfile switch
  const r3 = bootContext({ localModels: ['Xenova/bge-base-zh-v1.5'], conf: { semanticRecallModel: 'bge-base-zh-v1.5' } });
  const sr3 = r3.ctx.SemanticRecall;
  sr3.enable();
  assert.strictEqual(await sr3.ensureModel(), true);
  assert.strictEqual(sr3.status().modelProfile, 'bge-base-zh-v1.5');
  const switched = sr3.setModelProfile('bge-small-zh-v1.5');
  assert.strictEqual(switched.changed, true);
  assert.strictEqual(sr3.status().modelProfile, 'bge-small-zh-v1.5');
  assert.strictEqual(sr3.status().modelReady, false);

  // 4. Qwen3-Embedding-0.6B auto-priority (qwen3 > bge-base > bge-small), last_token pooling, v3 runtime, MRL 512, Instruct/Query format
  const r4 = bootContext({
    localModels: ['Xenova/bge-small-zh-v1.5', 'Xenova/bge-base-zh-v1.5', 'onnx-community/Qwen3-Embedding-0.6B-ONNX']
  });
  const sr4 = r4.ctx.SemanticRecall;
  sr4.enable();
  assert.strictEqual(await sr4.ensureModel(), true);
  assert.strictEqual(sr4.status().modelProfile, 'qwen3-embedding-0.6b');
  assert.strictEqual(sr4.status().modelName, 'onnx-community/Qwen3-Embedding-0.6B-ONNX');
  assert.strictEqual(sr4.status().runtime, 'v3');
  assert.strictEqual(sr4.status().dtype, 'q4f16');
  assert.strictEqual(sr4.status().pooling, 'last_token');
  assert.strictEqual(sr4.status().mrlDim, 512);
  assert.strictEqual(r4.workerEvents.initOpts[0].runtime, 'v3');
  assert.strictEqual(r4.workerEvents.initOpts[0].pooling, 'last_token');
  assert.strictEqual(r4.workerEvents.initOpts[0].dtype, 'q4f16');
  assert.strictEqual(r4.workerEvents.initOpts[0].mrlDim, 512);
  await sr4.buildIndex();
  const q4Hits = await sr4.search('辽饷加派', { topK: 3 });
  assert.ok(q4Hits.length >= 1, 'qwen3 search returned hit');
  const q4Batch = r4.workerEvents.embedBatches[r4.workerEvents.embedBatches.length - 1];
  assert.strictEqual(q4Batch.pooling, 'last_token');
  assert.ok(q4Batch.texts[0].startsWith('Instruct: ') && q4Batch.texts[0].includes('\nQuery:辽饷加派'), 'qwen3 query uses Instruct/Query format');

  // 5. Half package (config.json + tokenizer.json delivered, ONNX weights missing) is never taken as a local model
  const r5 = bootContext({ localModels: ['Xenova/bge-small-zh-v1.5'], missing: ['/onnx/'] });
  const sr5 = r5.ctx.SemanticRecall;
  sr5.enable();
  assert.strictEqual(await sr5.ensureModel(), false, 'half package must not load as a local model');
  assert.strictEqual(sr5.status().loadSource, 'unavailable');
  assert.strictEqual(r5.workerEvents.initOpts.length, 0, 'worker must not be initialised from a half package');

  // 6. A half-delivered higher tier must not win auto-selection: the complete bge-small is used instead
  const r6 = bootContext({
    localModels: ['Xenova/bge-small-zh-v1.5', 'onnx-community/Qwen3-Embedding-0.6B-ONNX'],
    missing: ['/onnx-community/Qwen3-Embedding-0.6B-ONNX/onnx/']
  });
  const sr6 = r6.ctx.SemanticRecall;
  sr6.enable();
  assert.strictEqual(await sr6.ensureModel(), true);
  assert.strictEqual(sr6.status().modelProfile, 'bge-small-zh-v1.5');
  assert.strictEqual(r6.workerEvents.initOpts[0].modelName, 'Xenova/bge-small-zh-v1.5');

  console.log('[smoke-semantic-bge-upgrade] PASS (all checks)');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
