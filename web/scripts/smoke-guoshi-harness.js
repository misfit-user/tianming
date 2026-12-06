#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const webDir = path.join(root, 'web');

function loadFixture() {
  const ctx = {
    console, JSON, Date, Math, Promise, Map, Set, WeakMap, AbortController,
    setTimeout, clearTimeout, TextEncoder, TextDecoder, Response: global.Response
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['tm-agent-kernel.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js']) {
    vm.runInContext(fs.readFileSync(path.join(webDir, f), 'utf8'), ctx, { filename: 'web/' + f });
  }
  return ctx.TM.AuthoringAgent;
}

let pass = 0, fail = 0;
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

(async () => {
  const AA = loadFixture();

  await test('1. _partitionToolBatches groups consecutive read-only calls and isolates writes', async () => {
    const calls = [
      { id: 'c1', name: 'getField', input: { path: 'name' } },
      { id: 'c2', name: 'searchEntities', input: { collection: 'characters', query: '甲' } },
      { id: 'c3', name: 'applyEdit', input: { path: 'name', value: '新' } },
      { id: 'c4', name: 'getField', input: { path: 'year' } },
      { id: 'c5', name: 'listCollection', input: { collection: 'factions' } }
    ];
    const readSet = { getField: 1, searchEntities: 1, listCollection: 1 };
    const batches = AA._partitionToolBatches(calls, c => !!readSet[c.name]);
    assert.equal(batches.length, 3);
    assert.equal(batches[0].parallel, true);
    assert.deepEqual(batches[0].items.map(i => i.call.id), ['c1', 'c2']);
    assert.equal(batches[1].parallel, false);
    assert.deepEqual(batches[1].items.map(i => i.call.id), ['c3']);
    assert.equal(batches[2].parallel, true);
    assert.deepEqual(batches[2].items.map(i => i.call.id), ['c4', 'c5']);
  });

  await test('2. runAuthoringLoop preserves exact tool_result order and records durationMs', async () => {
    const draft = AA.makeDraft({ name: '天命测试', year: 1628, factions: [{ id: 'ming', name: '大明' }], characters: [{ id: 'c1', name: '袁崇焕', factionId: 'ming', faction: '大明' }] });
    let turn = 0;
    const stepDurations = [];
    const r = await AA.runAuthoringLoop(draft, '查信息后改名', {
      noMemoryRecall: true,
      onStep: (s) => { if (typeof s.durationMs === 'number') stepDurations.push(s.durationMs); },
      caller: async () => {
        turn++;
        if (turn === 1) {
          return {
            text: '',
            toolCalls: [
              { id: 'r1', name: 'getField', input: { path: 'name' } },
              { id: 'r2', name: 'getField', input: { path: 'year' } },
              { id: 'r3', name: 'listCollection', input: { collection: 'factions' } }
            ],
            usage: { inputTokens: 1200, outputTokens: 80, totalTokens: 1280, cacheReadTokens: 900, cacheWriteTokens: 0, inputIncludesCache: true }
          };
        }
        return {
          text: '',
          toolCalls: [{ id: 'f1', name: 'finish', input: { summary: '只读核验完成' } }],
          usage: { inputTokens: 1400, outputTokens: 60, totalTokens: 1460, cacheReadTokens: 1120, cacheWriteTokens: 0, inputIncludesCache: true }
        };
      }
    });
    assert.equal(r.finished, true);
    const toolMsg = r.conversation.find(m => m.role === 'tool');
    assert.deepEqual(toolMsg.toolResults.map(t => t.id), ['r1', 'r2', 'r3']);
    assert(stepDurations.length >= 3, 'expected durationMs on steps');
    assert(r.toolReceipts.every(rc => typeof rc.durationMs === 'number'), 'expected durationMs on receipts');
  });

  await test('3. post-edit lightweight diagnostics immediately reports newly introduced faction-ref violation', async () => {
    const draft = AA.makeDraft({
      name: '诊断测试', year: 1628,
      factions: [{ id: 'ming', name: '大明' }],
      characters: [{ id: 'c1', name: '袁崇焕', factionId: 'ming', faction: '大明' }]
    });
    let turn = 0;
    const r = await AA.runAuthoringLoop(draft, '新增一个角色并修复', {
      noMemoryRecall: true,
      caller: async (conv) => {
        turn++;
        if (turn === 1) {
          return {
            toolCalls: [{ id: 'w1', name: 'applyPush', input: { path: 'characters', value: { id: 'c2', name: '孤魂', factionId: 'nonexistent_fac', faction: '不存在势力' } } }]
          };
        }
        if (turn === 2) {
          // Verify previous tool result already included <系统诊断>
          const lastTool = conv[conv.length - 1];
          assert(lastTool && lastTool.role === 'tool');
          assert(lastTool.toolResults[0].content.includes('<系统诊断>'), 'expected <系统诊断> immediately after bad edit');
          return {
            toolCalls: [{ id: 'w2', name: 'applyEdit', input: { path: 'characters.1.factionId', value: 'ming' } }]
          };
        }
        if (turn === 3) {
          return {
            toolCalls: [{ id: 'w3', name: 'applyEdit', input: { path: 'characters.1.faction', value: '大明' } }]
          };
        }
        return { toolCalls: [{ id: 'f1', name: 'finish', input: { summary: '已修复并完成' } }] };
      }
    });
    assert.equal(r.finished, true);
    assert(r.diagnosticsCount >= 1, 'expected diagnosticsCount >= 1');
    assert(Array.isArray(r.transcript[0].result.diagnostics) && r.transcript[0].result.diagnostics.length >= 1);
  });

  await test('4. in-loop per-round checkpoints: listCheckpoints & rollbackCheckpoint cascade rollback', async () => {
    const draft = AA.makeDraft({ name: '原名', year: 1628, factions: [{ id: 'ming', name: '大明' }], characters: [{ id: 'c1', name: '甲', factionId: 'ming', faction: '大明' }] });
    let turn = 0;
    let firstCpId = '';
    const r = await AA.runAuthoringLoop(draft, '改两轮后回滚到第一轮之前', {
      noMemoryRecall: true,
      caller: async (conv) => {
        turn++;
        if (turn === 1) return { toolCalls: [{ id: 'e1', name: 'applyEdit', input: { path: 'name', value: '一改名' } }] };
        if (turn === 2) return { toolCalls: [{ id: 'e2', name: 'applyEdit', input: { path: 'year', value: 1644 } }] };
        if (turn === 3) return { toolCalls: [{ id: 'l1', name: 'listCheckpoints', input: {} }] };
        if (turn === 4) {
          const lastTool = conv[conv.length - 1];
          const parsed = JSON.parse(lastTool.toolResults[0].content);
          assert.equal(parsed.activeCount, 2);
          firstCpId = parsed.checkpoints[0].id;
          return { toolCalls: [{ id: 'rb1', name: 'rollbackCheckpoint', input: { id: firstCpId, reason: '撤销两轮测试改动' } }] };
        }
        return { toolCalls: [{ id: 'f1', name: 'finish', input: { summary: '已回滚验证' } }] };
      }
    });
    assert.equal(r.finished, true);
    assert.equal(draft.name, '原名', 'round 1 mutation should be rolled back');
    assert.equal(draft.year, 1628, 'round 2 mutation should be cascade rolled back');
    assert(Array.isArray(r.checkpoints) && r.checkpoints.length === 2);
    assert(r.checkpoints.every(c => c.undone === true));
  });

  await test('5. _validateToolInput catches missing required params and type mismatches', async () => {
    const getFieldsSpec = AA.AGENT_TOOLS.find(t => t.name === 'getFields');
    const errMissing = AA._validateToolInput(getFieldsSpec, {});
    assert(errMissing && errMissing.errorCode === 'input-validation-error');
    const errType = AA._validateToolInput(getFieldsSpec, { paths: 'not-an-array' });
    assert(errType && errType.errorCode === 'input-validation-error');
    assert.equal(AA._validateToolInput(getFieldsSpec, { paths: ['name'] }), null);
  });

  await test('6. real-API-anchored context estimation & cacheHitRate telemetry', async () => {
    const draft = AA.makeDraft({ name: '缓存测试', year: 1628 });
    let turn = 0;
    const r = await AA.runAuthoringLoop(draft, '测缓存统计', {
      noMemoryRecall: true,
      caller: async () => {
        turn++;
        if (turn === 1) {
          return {
            toolCalls: [{ id: 'g1', name: 'getField', input: { path: 'name' } }],
            usage: { inputTokens: 1000, outputTokens: 100, totalTokens: 1100, cacheReadTokens: 4000, cacheWriteTokens: 0, inputIncludesCache: false }
          };
        }
        return {
          toolCalls: [{ id: 'f1', name: 'finish', input: { summary: '缓存统计完成' } }],
          usage: { inputTokens: 500, outputTokens: 50, totalTokens: 550, cacheReadTokens: 4500, cacheWriteTokens: 0, inputIncludesCache: false }
        };
      }
    });
    assert.equal(r.finished, true);
    assert.equal(r.metrics.cacheReports, 2);
    assert.equal(r.metrics.cacheReadTokens, 8500);
    assert.equal(r.metrics.cacheHitRate, 0.85);
    assert.equal(r.tokensBreakdown.contextSource, 'api');
    assert(r.tokensUsed >= 5050, 'tokensUsed should be anchored to last API context (5050 + delta), got ' + r.tokensUsed);
  });

  await test('7. cache-friendly micro-compaction head+tail preview and minTotalSavingsChars gate', async () => {
    const bulky = 'HEAD_MARKER_' + 'x'.repeat(1000) + '_TAIL_MARKER';
    const conv = [
      { role: 'user', text: 'start' },
      { role: 'assistant', text: '', toolCalls: [{ id: 't1', name: 'getField', input: { path: 'a' } }] },
      { role: 'tool', toolResults: [{ id: 't1', name: 'getField', content: bulky }] },
      { role: 'assistant', text: '', toolCalls: [{ id: 't2', name: 'getField', input: { path: 'b' } }] },
      { role: 'tool', toolResults: [{ id: 't2', name: 'getField', content: 'recent' }] }
    ];
    // Gate too high → does not mutate (preserves prompt cache)
    const skipped = AA._compactOldToolResults(conv, 1, 200, { minTotalSavingsChars: 5000 });
    assert.equal(skipped.folded, 0);
    assert.equal(conv[2].toolResults[0].content, bulky);
    // Gate satisfied → folds with [已省略 prefix + head/tail preserved
    const did = AA._compactOldToolResults(conv, 1, 200, { minTotalSavingsChars: 500 });
    assert.equal(did.folded, 1);
    assert(conv[2].toolResults[0].content.startsWith('[已省略'));
    assert(conv[2].toolResults[0].content.includes('HEAD_MARKER_'));
    assert(conv[2].toolResults[0].content.includes('_TAIL_MARKER'));
  });

  console.log(JSON.stringify({ pass, fail }));
  process.exit(fail ? 1 : 0);
})();
