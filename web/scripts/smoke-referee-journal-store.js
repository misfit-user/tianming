'use strict';
// Only the optional journal module and the repo's in-memory IndexedDB fixture.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { database } = require('./lib-recovery-vault-fixture');
const source = fs.readFileSync(path.join(__dirname, '..', 'tm-referee-journal.js'), 'utf8');
const match = { fingerprint: 'turn-3', world: 'campaign|timeline' };
const entry = { req: 1, purpose: 'round', res: { text: 'fixture' } };

function journal(getIndexedDB, partition = '') {
  // Keep a separate window: the VM's global proxy can swallow accessor errors.
  const window = { TM: { RefereeRehearsalStorage: { name: partition } }, get indexedDB() { return getIndexedDB(); } };
  vm.runInNewContext(source, { window, setTimeout, clearTimeout }, { filename: 'tm-referee-journal.js' });
  return window.TM.Referee.Journal;
}
async function unavailable(J) {
  assert.equal(J.store(), null);
  const writer = J.writer(match);
  await writer.save({ entries: [entry] });
  await writer.clear();
  assert.equal(writer.status().state, 'unavailable');
  assert.equal(await J.find(null, match), null);
  assert.equal((await J.inspect(null, match)).state, 'unavailable');
  assert.equal(await J.clear(null, match.fingerprint), false);
}

(async () => {
  await unavailable(journal(() => undefined));
  console.log('PASS missing IndexedDB is optional');
  const blocked = journal(() => { throw Object.assign(Error('browser blocked IndexedDB'), { name: 'SecurityError' }); });
  await unavailable(blocked);
  const memory = blocked.memoryStore();
  await blocked.writer({ ...match, store: memory }).save({ entries: [entry] });
  assert.equal((await blocked.find(memory, match)).entries.length, 1);
  console.log('PASS a denied browser getter degrades without disabling explicit stores');

  const db = database(), normal = journal(() => db.api);
  const writer = normal.writer(match);
  assert.equal(writer.status().state, 'idle');
  await writer.save({ entries: [entry] });
  assert.equal(writer.status().state, 'saved');
  const found = await normal.find(null, match);
  assert.equal(found.entries[0].res.text, entry.res.text);
  assert.equal(await normal.clear(null, 'different-fingerprint'), true);
  assert.ok(await normal.find(null, match));
  assert.equal(await normal.clear(null, match.fingerprint), true);
  assert.equal(await normal.find(null, match), null);
  assert.equal((await normal.inspect(null, match)).state, 'missing');
  const unreadableStore = {
    load: () => Promise.reject(new Error('transient read lock')),
    save: () => Promise.resolve(),
    clear: () => Promise.resolve()
  };
  const unreadable = await normal.inspect(unreadableStore, match);
  assert.equal(unreadable.state, 'unreadable');
  assert.equal(unreadable.row, null);
  assert.equal(unreadable.sameOwner, false);
  assert.match(unreadable.error, /transient read lock/);
  assert.equal(normal.isResumable({ entries: [{ req: 1, purpose: 'round', res: { ok: false, error: { code: 'http', status: 403 } } }], stop: { reason: 'http' } }), false);
  assert.equal(normal.isResumable({ entries: [{ req: 1, purpose: 'round', res: { ok: true, text: 'ok' } }], stop: { reason: 'http' } }), true);
  assert.equal(normal.isResumable({ entries: [], stop: { reason: 'wrapped' } }), true);
  assert.equal(normal.isResumable({ entries: [], stop: { reason: 'aborted' } }), false);
  console.log('PASS normal IndexedDB writes, reads, inspect states, isResumable and clears only the matching record');

  let consulted = 0;
  await unavailable(journal(() => { consulted++; return db.api; }, 'rehearsal-fixture'));
  assert.equal(consulted, 0);
  console.log('PASS the isolated rehearsal still does not consult the ordinary browser journal');
})().catch(error => { console.error(error); process.exitCode = 1; });
