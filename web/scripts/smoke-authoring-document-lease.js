#!/usr/bin/env node
'use strict';
// Function-level fault injection into actual host implementations. DOM/storage adapters
// are controlled here; the companion Electron gate tests full host and real IndexedDB.
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm'), acorn = require('acorn');
const source = fs.readFileSync(path.join(__dirname, '../preview/scenario-editor-reset-app.js'), 'utf8');
const nodes = acorn.parse(source, { ecmaVersion: 'latest' }).body[0].expression.callee.body.body;
// Include the real save finalizer, cancellation and copy helpers used by both views.
const names = ['finishProjectSave', 'checkScrollAction', 'pendingMatches', 'detachScenario',
  'authoringToken', 'validAuthoringToken', 'freshAuthoringWork', 'tidyAuthoringWork', 'authoringWorkCopy',
  'confirmAuthoringWork', 'restoreAuthoringWork', 'bumpAuthoringWork', 'getAuthoringSessionScope', 'installProjectSnapshot',
  'hasAuthoringApplication', 'prepareReviewedScenarioCommit', 'sameCheckpoint',
  'copyScenarioNode', 'isObject', 'clone', 'stableString', 'uniqueId', 'beginEditorDocument', 'captureDocumentLease', 'isDocumentLeaseCurrent', 'recordHistory', 'pushHistoryLog', 'resetEditTimeline', 'commitScenarioEdit', 'applyImportedScenario', 'buildProjectSnapshot', 'saveProjectSnapshot', 'loadProjectSnapshot'];
const extracted = nodes.filter(n => n.type === 'FunctionDeclaration' && names.includes(n.id.name) || n.type === 'VariableDeclaration' && n.declarations.some(d => ['editorDocument', 'activeAuthoringWork', 'openingAuthoringVolume', 'DRAFT_DB_ID', 'draftAtlasMemo', 'scrollView', 'pendingScrollReceipt', 'draftWriteGeneration', 'draftWriteTimer'].includes(d.id.name)));
assert.equal(extracted.filter(n => n.type === 'FunctionDeclaration').length, names.length, 'actual host functions are present');
function fixture() {
  const bodies = new Map(), pending = {}, cancelledTimers=[], c = { console, Math, Date, JSON, Promise, Object,
    clearTimeout: timer => cancelledTimers.push(timer),
    state: { scenario: { id: 'A', name: '同名', fiscalConfig: { treasury: 100 } }, original: { id: 'A', name: '同名', fiscalConfig: { treasury: 100 } }, projectLibrary: [], modules: [{ id: 'opening', topLevelKeys: ['name'] }], selectedModuleId: 'opening', selectedField: 'name', history: [], undoStack: [], redoStack: [], drafts: [{ text: '草稿保留' }] },
    DATA: {}, AI_REFERENCES_PERSIST_MAX: 20, projectStats: () => ({}), compactProjectMeta: s => ({ id: s.id, name: s.name }),
    putProjectBody: async s => { bodies.set(s.id, JSON.parse(JSON.stringify(s))); if (pending.write) await pending.write; return true; },
    getProjectBody: async id => { if (pending[id]) await pending[id]; return bodies.get(id); },
    healScalarCorruptedMilitary: () => '', firstAgentEditableField: keys => keys[0], isAgentEditableFieldKey: () => true,
    findModule: () => ({ id: 'opening', topLevelKeys: ['name'] }), moduleHomeForField: () => 'opening' };
  for (const k of ['absorbOrphanScenarioKeys', 'ensureModulesPopulated', 'writeStoredDraft', 'writeProjectLibrary', 'renderWorkspaceMeta', 'renderEditHistory', 'renderReleaseNotes', 'renderProjectLibrary', 'renderDiffInspector', 'renderAll', 'setStatus', 'markAgentTouched']) c[k] = () => {};
  c.window = c.global = c;
  vm.createContext(c); vm.runInContext(extracted.map(n => source.slice(n.start, n.end)).join('\n'), c, { filename: 'actual-host-excerpts.js' });
  c.resetEditTimeline(); return { c, bodies, pending, cancelledTimers };
}
let pass = 0, fail = 0;
async function test(name, fn) { try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.error('FAIL ' + name + '\n' + e.stack); } }
(async () => {
  await test('edit preserves project, original, manual drafts; history captures real before/after; detached input', () => {
    const { c } = fixture(); c.state.currentProjectId = 'saved-A'; const before = JSON.stringify(c.state.original), draft = c.clone(c.state.scenario); draft.fiscalConfig.treasury = 450;
    c.commitScenarioEdit(draft, '应用', c.captureDocumentLease()); draft.fiscalConfig.treasury = 999;
    assert.equal(c.state.currentProjectId, 'saved-A'); assert.equal(JSON.stringify(c.state.original), before); assert.equal(c.state.drafts[0].text, '草稿保留');
    assert.equal(c.state.scenario.fiscalConfig.treasury, 450); assert.equal(c.state.undoStack[0].before.fiscalConfig.treasury, 100); assert.equal(c.state.undoStack[0].after.fiscalConfig.treasury, 450); assert(c.state.dirty);
  });
  await test('same-name reimport rejects stale lease without modifying either input', () => {
    const { c } = fixture(), lease = c.captureDocumentLease(), draft = c.clone(c.state.scenario);
    c.applyImportedScenario({ id: 'A', name: '同名', fiscalConfig: { treasury: 777 } }, '另一个加载'); const before = JSON.stringify(c.state.scenario);
    assert.throws(() => c.commitScenarioEdit(draft, '旧草稿', lease), e => e.code === 'editor-document-changed'); assert.equal(JSON.stringify(c.state.scenario), before); assert.equal(c.state.currentProjectId, null);
  });
  await test('changing document invalidates existing scheduled draft without writing it', () => {
    const { c, cancelledTimers } = fixture(); const oldGeneration = c.draftWriteGeneration;
    c.draftWriteTimer = 930;
    c.applyImportedScenario({name:'换卷'}, '另一个加载');
    assert.equal(c.draftWriteGeneration, oldGeneration + 1);
    assert.deepEqual(cancelledTimers,[930]);
  });
  await test('ordinary first save retains lease; explicit save-as copy starts another document', async () => {
    const { c } = fixture(), lease = c.captureDocumentLease(); const first = await c.saveProjectSnapshot('A');
    assert(c.isDocumentLeaseCurrent(lease)); assert.equal(c.state.currentProjectId, first.id);
    const second = await c.saveProjectSnapshot('copy', { newCopy: true }); assert.notEqual(first.id, second.id); assert.equal(c.isDocumentLeaseCurrent(lease), false);
  });
  await test('late persisted A snapshot never adopts identity or clears dirty on B', async () => {
    const { c, pending, bodies } = fixture(); let release; pending.write = new Promise(r => { release = r; });
    const save = c.saveProjectSnapshot('A'); c.applyImportedScenario({ id: 'B', name: 'B', fiscalConfig: { treasury: 777 } }, 'B'); const original = JSON.stringify(c.state.original);
    release(); const saved = await save;
    assert.equal(bodies.get(saved.id).scenario.id, 'A'); assert.equal(c.state.scenario.id, 'B'); assert.equal(c.state.currentProjectId, null); assert(c.state.dirty); assert.equal(JSON.stringify(c.state.original), original);
  });
  await test('same-document edit during disk write keeps new dirty state and old comparison baseline', async () => {
    const { c, pending } = fixture(); let release; pending.write = new Promise(r => { release = r; }); const save = c.saveProjectSnapshot('A');
    c.state.scenario.fiscalConfig.treasury = 555; c.recordHistory('手工修改', '财政'); release(); const saved = await save;
    assert.equal(saved.scenario.fiscalConfig.treasury, 100); assert.equal(c.state.scenario.fiscalConfig.treasury, 555); assert(c.state.dirty); assert.equal(c.state.original.fiscalConfig.treasury, 100);
  });
  await test('storage rejection does not report success or change project identity', async () => {
    const { c } = fixture(); c.putProjectBody = async () => { throw Error('controlled-store-failure'); }; const before = JSON.stringify(c.state);
    await assert.rejects(c.saveProjectSnapshot('A'), /controlled-store-failure/); assert.equal(JSON.stringify(c.state), before);
  });
  await test('two loads returning in reverse order honor latest open intent', async () => {
    const { c, bodies, pending } = fixture(); bodies.set('A', { id: 'A', scenario: { name: 'A' } }); bodies.set('B', { id: 'B', scenario: { name: 'B' } }); let release;
    pending.A = new Promise(r => { release = r; }); const first = c.loadProjectSnapshot('A'); await c.loadProjectSnapshot('B'); release(); assert.equal(await first, null);
    assert.equal(c.state.currentProjectId, 'B'); assert.equal(c.state.scenario.name, 'B');
  });
  await test('new import wins over earlier in-flight library load, while missing load preserves current document', async () => {
    const { c, bodies, pending } = fixture(); bodies.set('A', { id: 'A', scenario: { name: 'A' } }); let release; pending.A = new Promise(r => { release = r; });
    const first = c.loadProjectSnapshot('A'); c.applyImportedScenario({ name: 'B' }, 'B'); const lease = c.captureDocumentLease(); release(); assert.equal(await first, null);
    assert.equal(await c.loadProjectSnapshot('missing'), null); assert.equal(c.state.scenario.name, 'B'); assert(c.isDocumentLeaseCurrent(lease));
  });
  await test('cancelled save or read cannot claim the document or publish stale content', async () => {
    const { c, bodies } = fixture(), lease = c.captureDocumentLease(), before = JSON.stringify(c.state);
    bodies.set('late', { id: 'late', scenario: { name: 'late' } });
    const cancelled = { scrollReceipt: true, signal: { aborted: true } };
    await assert.rejects(c.saveProjectSnapshot('A', cancelled), e => e.code === 'project-cancelled');
    await assert.rejects(c.loadProjectSnapshot('late', cancelled), e => e.code === 'project-cancelled');
    assert.equal(bodies.size, 1); assert.equal(JSON.stringify(c.state), before); assert(c.isDocumentLeaseCurrent(lease));
  });
  await test('unapplied review has no receipt; acceptance survives save/reload but never migrates to a copy', async () => {
    const { c } = fixture(), agent = require('../editor-authoring-agent.js');
    c.TM = { AuthoringAgent: agent };
    c.scrollView = { canPatch: key => key === 'characters' };
    const live = c.state.scenario;
    live.characters = [{ name:'甲', faction:'旧称' }];
    live.factions = [{ name:'宋', leader:'旧名' }];
    c.resetEditTimeline();
    const before = c.getAuthoringSessionScope();
    const patch = [
      {type:'changed', path:'characters.0.faction', before:'旧称', after:'宋'},
      {type:'changed', path:'factions.0.leader', before:'旧名', after:'甲'}
    ];
    const work = { workKey:before.key, applicationId:'review-acceptance-001' };
    const proposed = agent.applySelectedDiffs(live, null, patch, null, {
      restoreWorkshopBrief:{ mode:'orchestrate', roots:['characters','factions'] }
    });
    assert.equal(agent.getReviewedApplyRoots(proposed, live), null);
    assert.equal(c.hasAuthoringApplication(work.applicationId), false);
    assert.equal(c.state.undoStack.length, 0);
    const picked = agent.applySelectedDiffs(live, proposed, patch, d => d.path === patch[0].path, {reviewedReferences:true});
    const receipt = c.commitScenarioEdit(picked, '只收人物', c.captureDocumentLease(), null, work);
    // The stubbed draft writer is intentionally not durable; only a successful project save confirms the receipt.
    assert.equal(await receipt.durable, false);
    assert.equal(c.state.scenario.characters[0].faction, '宋');
    assert.equal(c.state.scenario.factions[0].leader, '旧名');
    assert.equal(c.state.undoStack.length, 1);
    assert.deepEqual(Array.from(c.state.undoStack[0].changedRoot.roots), ['characters']);
    assert.notEqual(c.getAuthoringSessionScope().revision, before.revision);
    const saved = await c.saveProjectSnapshot('同名');
    assert(c.hasAuthoringApplication(work.applicationId));
    assert.equal(c.getAuthoringSessionScope().key, before.key);
    const second = await c.saveProjectSnapshot('同名', {newCopy:true});
    assert.notEqual(second.id, saved.id);
    assert.notEqual(c.getAuthoringSessionScope().key, before.key);
    assert.equal(c.hasAuthoringApplication(work.applicationId), false);
    assert.throws(() => c.commitScenarioEdit(proposed, '旧卷重放', c.captureDocumentLease(), null, work), /回执与当前案卷不符/);
    await c.loadProjectSnapshot(saved.id);
    assert.equal(c.getAuthoringSessionScope().key, before.key);
    assert(c.hasAuthoringApplication(work.applicationId));
    assert.throws(() => c.commitScenarioEdit(proposed, '同卷重放', c.captureDocumentLease(), null, work),
      e => e.code === 'authoring-application-duplicate');
    assert.equal(c.state.scenario.factions[0].leader, '旧名');
    assert.equal(c.state.undoStack.length, 0);
  });
  console.log(JSON.stringify({ pass, fail, skip: 0, waived: 0 })); process.exitCode = fail ? 1 : 0;
})();
