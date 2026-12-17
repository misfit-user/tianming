#!/usr/bin/env node
'use strict';
/* Offline UI recovery contract: 1,616 edits survive pause, continuation,
 * full application, and an external edit conflict. */
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const AA = require(path.join(__dirname, '..', 'editor-authoring-agent.js'));
// Restore a version-2 scoped review, not an approval. Retain both alternatives
// independently of the declined row, and reuse only verified frozen rails.
function pendingWorkshopReview() {
  const memory = require('../preview/scroll-atlas-memory.js');
  global.TM.ScrollAtlasMemory = memory;
  const regions = Array.from({length: 101}, (_, i) => ({
    id: 'p' + i, name: '州' + i, points: Array.from({length: 200}, (_, x) => [x, i])
  }));
  const live = memory.compact({
    characters: [{name:'甲', faction:'旧称'}], factions:[{name:'宋', leader:'旧名'}],
    map: {regions}, mapData: {regions: structuredClone(regions)}
  });
  const patch = [
    {type:'changed',path:'characters.0.faction',before:'旧称',after:'宋'},
    {type:'changed',path:'factions.0.leader',before:'旧名',after:'甲'}
  ];
  const scoped = {mode:'orchestrate', roots:['characters','factions']};
  const copy = p => AA.applySelectedDiffs(live, null, p, null, {restoreWorkshopBrief:scoped});
  const draft = copy(patch);
  const rail = live.map.regions[0].points;
  assert(Object.isFrozen(rail) && Object.isFrozen(rail[0]));
  assert.equal(draft.map.regions[0].points, rail);
  assert.equal(draft.mapData.regions[0].points, rail);
  assert.deepEqual(AA.computeDiff(live, draft), patch);
  assert.equal(AA.getReviewedApplyRoots(draft, live), null, '恢复不是一次已核准的投影');
  assert.notEqual(draft.map.regions[0], live.map.regions[0]);
  assert.notEqual(draft.mapData.regions[0], live.mapData.regions[0]);
  assert.notEqual(draft.characters[0], live.characters[0]);
  draft.map.regions[0].name = '试改';
  assert.equal(live.map.regions[0].name, '州0');
  assert.equal(draft.mapData.regions[0].name, '州0');
  assert.throws(() => { draft.map.regions[0].points[0][0] = 999; }, TypeError);
  assert.equal(rail[0][0], 0);
  const approved = AA.applySelectedDiffs(live, draft, patch, d => d.path === patch[0].path, {reviewedReferences:true});
  assert.deepEqual(AA.getReviewedApplyRoots(approved, live), ['characters']);
  assert.equal(approved.characters[0].faction, '宋');
  assert.equal(approved.factions[0].leader, '旧名');
  assert.equal(approved.map.regions[0].name, '州0');
  assert.equal(live.characters[0].faction, '旧称');
  assert.equal(copy([]).map.regions[0].points, rail);
  const manuscript = {...live, overview:'旧篇'};
  const brief = {mode:'orchestrate', roots:['overview'], manuscriptPath:'overview',
    binding:{path:'overview', record:null, allowedDraftRoots:['overview']}};
  const text = [{type:'changed', path:'overview', before:'旧篇', after:'新篇'}];
  const restoreText = changes => AA.applySelectedDiffs(manuscript, null, changes, null,
    {restoreWorkshopBrief:brief});
  const restored = restoreText(text);
  assert.equal(restored.overview, '新篇');
  assert.equal(manuscript.overview, '旧篇');
  assert.equal(restored.map.regions[0].points, rail);
  assert.throws(() => restoreText([...text, ...patch]), /本篇核稿候选/);
  const ordinary = AA.applySelectedDiffs(live, null, patch);
  assert.notEqual(ordinary.map.regions[0].points, rail);
  const map = copy([{type:'changed',path:'map.regions.0.points.0.0',before:0,after:2}]);
  assert.equal(map.map.regions[0].points[0][0], 2);
  assert.equal(rail[0][0], 0);
  assert.throws(() => copy(Object.assign([], {truncated:true})), {code:'diff-truncated'});
  live.characters[0].faction = '另改';
  assert.throws(() => copy(patch), {code:'edit-conflict'});
  assert.equal(live.characters[0].faction, '另改');
}

pendingWorkshopReview();
const N = 1616;
const base = { name: '大档', items: Array.from({ length: N }, (_, i) => ({ id: 'item-' + i, value: 'old-' + i })) };
const draft = AA.makeDraft(base);
const edits = Array.from({ length: N }, (_, i) => ({ path: 'items.' + i + '.value', value: 'new-' + i }));
(async function () {
  let calls = 0, failed;
  try {
    await AA.runAuthoringLoop(draft, '批量修改后暂停', { maxIterations: 4, maxTokens: 1000000, blockingChecks: [], qualityGate: false, caller: function () {
      calls++;
      if (calls === 1) return Promise.resolve({ toolCalls: [{ name: 'multiEdit', input: { edits: edits } }] });
      return Promise.reject(new Error('controlled-pause'));
    } });
  } catch (e) { failed = e; }
  assert(failed && failed.partial && failed.partial.resumeState);
  assert.equal(draft.items.length, N);
  assert(draft.items.every((x, i) => x.value === 'new-' + i));
  const continued = await AA.runAuthoringLoop(draft, '继续未完成部分', { resumeState: failed.partial.resumeState, maxIterations: 2, maxTokens: 1000000, blockingChecks: [], qualityGate: false, caller: () => Promise.resolve({ toolCalls: [{ name: 'finish', input: { summary: '续接完成' } }] }) });
  assert(continued.finished && continued.resumed);
  const diffs = AA.computeDiff(base, draft);
  assert.equal(diffs.length, N);
  const applied = AA.applySelectedDiffs(AA.makeDraft(base), draft, diffs, () => true);
  assert(applied.items.every((x, i) => x.value === 'new-' + i));
  const conflictLive = AA.makeDraft(base); conflictLive.items[700].value = 'human-edit';
  let conflict; try { AA.applySelectedDiffs(conflictLive, draft, diffs, () => true); } catch (e) { conflict = e; }
  assert(conflict && conflict.code === 'edit-conflict');
  assert.equal(conflictLive.items[700].value, 'human-edit');
  assert(draft.items.every((x, i) => x.value === 'new-' + i));
  console.log('[smoke-authoring-ui-recovery] PASS pending workshop review and 1,616-edit pause/continue/apply/conflict');
})().catch(e => { console.error(e.stack || e); process.exit(1); });
