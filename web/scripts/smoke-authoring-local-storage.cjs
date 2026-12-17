'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createLocalReference } = require('../../main-local-reference.cjs');

const code = label => ({ code: 'LOCAL_REFERENCE_' + label });
const sample = '本机史料🙂：先帝遗诏\n次日复核，另存一份。\n';
const put = (p, content = sample) => fsp.writeFile(p, content);
const get = p => fsp.readFile(p, 'utf8');
const exists = async p => Boolean(await fsp.lstat(p).catch(e => {
  if (e.code === 'ENOENT') return null;
  throw e;
}));

async function fixture(t) {
  // Resolve macOS's native temporary-directory alias before selecting it.
  const parent = await fsp.mkdtemp(path.join(await fsp.realpath(os.tmpdir()), 'guoshi-local-reference-'));
  const root = path.join(parent, '资料');
  const neighboring = path.join(parent, 'sibling');
  await fsp.mkdir(root);
  await fsp.mkdir(neighboring);
  const ref = createLocalReference();
  const p = value => path.join(root, ...value.split('/'));
  t.after(async () => {
    ref.close();
    await fsp.rm(parent, { recursive: true, force: true });
  });
  assert.deepEqual(await ref.useRoot(root), { rootName: '资料' });
  return { ref, root, parent, neighboring, p };
}

async function edit(ref, destination = '修订.txt') {
  const first = await ref.page(0);
  return ref.planEdit({ pageToken: first.token, find: '遗诏', replacement: '手诏', destination });
}

test('8 KiB bounded pages preserve UTF-8 across byte edges and BOM', async t => {
  const { ref, p } = await fixture(t);
  const text = '\ufeff' + 'a'.repeat(8192 - 4) + '界🙂𠮷e\u0301\n' + 'z'.repeat(9000);
  const bytes = Buffer.from(text);
  await put(p('utf8.txt'), text);
  assert.deepEqual(await ref.open('utf8.txt'), { path: 'utf8.txt', name: 'utf8.txt', size: bytes.length });
  let cursor = 0;
  let joined = '';
  while (cursor !== null) {
    const page = await ref.page(cursor);
    assert.equal(page.start, cursor);
    assert.ok(Buffer.byteLength(page.text) <= 8192);
    if (page.next !== null) assert.equal(page.next, page.start + Buffer.byteLength(page.text));
    assert.ok(!page.text.includes('\ufffd'));
    joined += page.text;
    cursor = page.next;
  }
  assert.equal(joined, text);
  const offsetInsideIdeograph = 8192;
  const p2 = await ref.page(offsetInsideIdeograph);
  assert.equal(p2.start, 8191);
  assert.ok(p2.text.startsWith('界🙂𠮷'));
  assert.deepEqual((await ref.page(bytes.length)).text, '');
  await assert.rejects(ref.page(bytes.length + 1), code('OFFSET'));
});

test('large synthetic file opens and byte search crosses both chunk and window boundaries', async t => {
  const { ref, p } = await fixture(t);
  const marker = '国史🙂';
  const markerBytes = Buffer.from(marker);
  const text = Buffer.alloc(6 * 1024 * 1024 + 51, 'a');
  const offsets = [65536 - 2, 1024 * 1024 - 3, 4312367];
  for (const o of offsets) markerBytes.copy(text, o);
  await put(p('large.txt'), text);
  assert.equal((await ref.open('large.txt')).size, text.length);
  const initial = await ref.find(marker, 0);
  assert.deepEqual(initial, { hits: offsets.slice(0, 2).map(offset => ({ offset })), next: 1024 * 1024 });
  let result = initial;
  const remaining = [];
  while (result.next !== null) {
    result = await ref.find(marker, result.next);
    remaining.push(...result.hits);
  }
  assert.deepEqual(remaining, [{ offset: offsets[2] }]);
  await assert.rejects(ref.find('', 0), code('QUERY'));
  await assert.rejects(ref.find('a'.repeat(1025), 0), code('QUERY'));
});

test('find limits hits and resumes without repeating byte offsets', async t => {
  const { ref, p } = await fixture(t);
  await put(p('many.txt'), 'a'.repeat(300));
  await ref.open('many.txt');
  let result = await ref.find('aa', 0);
  assert.equal(result.hits.length, 128);
  const hits = [...result.hits];
  while (result.next !== null) {
    result = await ref.find('aa', result.next);
    hits.push(...result.hits);
  }
  assert.deepEqual(hits.map(x => x.offset), Array.from({ length: 299 }, (_, n) => n));
});

test('denies whole-volume and ambiguous paths, siblings, private entries, links and non-text', async t => {
  const { ref, root, neighboring, p } = await fixture(t);
  const sibling = path.join(neighboring, 'note.txt');
  await put(sibling);
  await fsp.mkdir(p('private'));
  await put(p('private/note.txt'));
  await put(p('.hidden.txt'));
  await put(p('good.txt'));
  await put(p('binary.txt'), Buffer.from([0xff, 0xfe, 0x41, 0]));
  await put(p('no-extension'));
  const excluded = ['../sibling/note.txt', 'private/note.txt', '.hidden.txt', 'private\\note.txt', 'C:note.txt',
    'C:/note.txt', '//host/share/note.txt', 'C：note.txt', 'good.txt:secret', 'a/../good.txt',
    'a//good.txt', ' good.txt', 'good.txt ', 'a\\/good.txt', 'good.txt\0', 'LPT1.txt', sibling];
  for (const value of excluded) {
    await assert.rejects(ref.open(value), error =>
      error.code === 'LOCAL_REFERENCE_PATH' && !error.message.includes(root) && !error.message.includes(neighboring), value);
  }
  await assert.rejects(ref.open('no-extension'), code('TYPE'));
  await assert.rejects(ref.open('binary.txt'), code('TEXT'));

  try { await fsp.symlink(sibling, p('link.txt')); }
  catch (error) { if (process.platform !== 'win32' || error.code !== 'EPERM') throw error; }
  if (await exists(p('link.txt'))) await assert.rejects(ref.open('link.txt'), code('TYPE'));
  await fsp.symlink(neighboring, p('redirect'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(ref.open('redirect/note.txt'), code('UNSAFE'));
  await assert.rejects(ref.useRoot(p('redirect')), code('ROOT'));
  await assert.rejects(ref.useRoot(path.parse(root).root), code('ROOT'));
  await ref.useRoot(root);
  await fsp.link(sibling, p('hardlink.txt'));
  await assert.rejects(ref.open('hardlink.txt'), code('TYPE'));
  await ref.open('good.txt');
  await assert.rejects(ref.planMove({ destination: '../sibling/other.txt' }), code('PATH'));
  await assert.rejects(ref.planMove({ destination: 'private/new.txt' }), code('PATH'));
  await assert.rejects(ref.planMove({ destination: 'redirect/new.txt' }), code('UNSAFE'));
  await assert.rejects(ref.planMove({ destination: 'GOOD.txt' }), code('COLLISION'));
});

test('edit is single-use, preserves original and only writes approved copy', async t => {
  const { ref, p } = await fixture(t);
  await put(p('original.txt'));
  await fsp.mkdir(p('输出'));
  await ref.open('original.txt');
  const preview = await edit(ref, '输出/修订.txt');
  assert.deepEqual({ ...preview, token: 'ignored' }, {
    kind: 'edit', token: 'ignored', source: 'original.txt', destination: '输出/修订.txt',
    before: '遗诏', after: '手诏', offset: Buffer.byteLength('本机史料🙂：先帝'),
    size: Buffer.byteLength(sample), newSize: Buffer.byteLength(sample)
  });
  assert.deepEqual(await fsp.readdir(p('输出')), []);
  assert.deepEqual(await ref.confirm(preview.token, async ui => {
    assert.deepEqual(ui, preview);
    ui.destination = 'not-authorized.txt';
    return false;
  }), { applied: false, kind: 'edit', path: 'original.txt', size: Buffer.byteLength(sample) });
  assert.deepEqual(await fsp.readdir(p('输出')), []);
  await assert.rejects(ref.confirm(preview.token, async () => true), code('TOKEN'));

  const approved = await edit(ref, '输出/修订.txt');
  assert.deepEqual(await ref.confirm(approved.token, async () => true), {
    applied: true, kind: 'edit', path: '输出/修订.txt', size: Buffer.byteLength(sample)
  });
  assert.deepEqual(await fsp.readdir(p('输出')), ['修订.txt']);
  assert.equal(await get(p('original.txt')), sample);
  const revised = sample.replace('遗诏', '手诏');
  assert.equal(await get(p('输出/修订.txt')), revised);
  await ref.open('输出/修订.txt');
  assert.equal((await ref.page(0)).text, revised);
});

test('edited copy replaces text spanning two I/O chunks without shifting unrelated bytes', async t => {
  const { ref, p } = await fixture(t);
  const source = 'a'.repeat(65535) + '交界文字' + 'b'.repeat(165000);
  await put(p('large.txt'), source);
  await ref.open('large.txt');
  const pg = await ref.page(65000);
  const req = { pageToken: pg.token, find: '交界文字', replacement: '边界🙂测试后/通过', destination: 'copy.txt' };
  const plan = await ref.planEdit(req);
  assert.equal(plan.offset, 65535);
  const updated = source.replace(req.find, req.replacement);
  assert.equal((await ref.confirm(plan.token, async () => true)).size, Buffer.byteLength(updated));
  assert.equal(await get(p('copy.txt')), updated);
  assert.equal(await get(p('large.txt')), source);
});

test('page and preview tokens cannot select stale or ambiguous edits', async t => {
  const { ref, p } = await fixture(t);
  await put(p('ambiguous.txt'), '甲甲甲');
  await ref.open('ambiguous.txt');
  const first = await ref.page(0);
  const second = await ref.page(0);
  const data = { find: '甲甲', replacement: '乙', destination: 'copy.txt' };
  await assert.rejects(ref.planEdit({ pageToken: first.token, ...data }), code('TOKEN'));
  await assert.rejects(ref.planEdit({ pageToken: second.token, ...data }), code('AMBIGUOUS'));
  await assert.rejects(ref.planEdit({ pageToken: second.token, ...data, find: '不存在' }), code('NO_MATCH'));
  await assert.rejects(ref.planEdit({ pageToken: second.token, ...data, replacement: '' }), code('QUERY'));
  assert.equal(await exists(p('copy.txt')), false);
});

test('revalidates same-size changed source and destination collision after approval', async t => {
  const { ref, p } = await fixture(t);
  await put(p('original.txt'));
  await ref.open('original.txt');
  const preview = await edit(ref);
  await assert.rejects(ref.confirm(preview.token, async () => {
    await put(p('original.txt'), sample.replace('遗诏', '手诏'));
    return true;
  }), code('STALE'));
  assert.equal(await exists(p('修订.txt')), false);
  assert.equal(await get(p('original.txt')), sample.replace('遗诏', '手诏'));
  await put(p('original.txt'));
  await ref.open('original.txt');
  const collision = await edit(ref);
  await assert.rejects(ref.confirm(collision.token, async () => {
    await put(p('修订.txt'), 'preexisting content');
    return true;
  }), code('COLLISION'));
  assert.equal(await get(p('修订.txt')), 'preexisting content');
  assert.equal(await get(p('original.txt')), sample);
});

test('rejects parent directory replacement even with an ordinary new directory', async t => {
  const { ref, p } = await fixture(t);
  await put(p('original.txt'));
  await ref.open('original.txt');
  await fsp.mkdir(p('destination'));
  const plan = await ref.planMove({ destination: 'destination/moved.txt' });
  await assert.rejects(ref.confirm(plan.token, async () => {
    await fsp.rename(p('destination'), p('previous'));
    await fsp.mkdir(p('destination'));
    return true;
  }), code('UNSAFE'));
  assert.equal(await get(p('original.txt')), sample);
  assert.deepEqual(await fsp.readdir(p('destination')), []);
  assert.deepEqual(await fsp.readdir(p('previous')), []);
});

test('moves only on approval using no-clobber; successful move retains same file', async t => {
  const { ref, p } = await fixture(t);
  await put(p('original.txt'));
  const original = await fsp.lstat(p('original.txt'), { bigint: true });
  await fsp.mkdir(p('dest'));
  await ref.open('original.txt');
  const plan = await ref.planMove({ destination: 'dest/moved.txt' });
  assert.deepEqual(await fsp.readdir(p('dest')), []);
  const cancel = await ref.confirm(plan.token, async () => 1);
  assert.equal(cancel.applied, false);
  assert.equal(await get(p('original.txt')), sample);
  const blocked = await ref.planMove({ destination: 'dest/moved.txt' });
  await assert.rejects(ref.confirm(blocked.token, async () => {
    await put(p('dest/moved.txt'), 'existing');
    return true;
  }), code('COLLISION'));
  assert.equal(await get(p('dest/moved.txt')), 'existing');
  const approved = await ref.planMove({ destination: 'dest/final.txt' });
  assert.deepEqual(await ref.confirm(approved.token, async () => true), {
    applied: true, kind: 'move', path: 'dest/final.txt', size: Buffer.byteLength(sample)
  });
  assert.equal(await exists(p('original.txt')), false);
  const destination = await fsp.lstat(p('dest/final.txt'), { bigint: true });
  assert.equal(destination.ino, original.ino);
  assert.equal(destination.dev, original.dev);
  assert.equal(destination.nlink, 1n);
  await assert.rejects(ref.page(0), code('CLOSED'));
  await ref.open('dest/final.txt');
  assert.equal((await ref.page(0)).text, sample);
});

test('publishes a safe duplicate and says original was not moved if unlink fails', async t => {
  const { ref, p } = await fixture(t);
  await put(p('original.txt'));
  await ref.open('original.txt');
  const planned = await ref.planMove({ destination: 'other.txt' });
  const unlink = fs.unlinkSync;
  fs.unlinkSync = function (file) {
    if (path.basename(file) === 'original.txt') throw Object.assign(new Error('fixture absolute path ' + p('original.txt')), { code: 'EACCES' });
    return unlink.apply(this, arguments);
  };
  try {
    assert.deepEqual(await ref.confirm(planned.token, async () => true), {
      applied: false, partial: true, kind: 'move', path: 'other.txt', size: Buffer.byteLength(sample)
    });
  } finally { fs.unlinkSync = unlink; }
  assert.equal(await get(p('original.txt')), sample);
  assert.equal(await get(p('other.txt')), sample);
  assert.equal((await fsp.lstat(p('other.txt'))).nlink, 2);
});

test('filesystem without safe links fails closed for edit and move', async t => {
  const { ref, p, root } = await fixture(t);
  await put(p('original.txt'));
  await ref.open('original.txt');
  const link = fs.linkSync;
  fs.linkSync = function () { throw Object.assign(new Error(root), { code: 'EXDEV' }); };
  try {
    const first = await ref.planMove({ destination: 'move.txt' });
    await assert.rejects(ref.confirm(first.token, async () => true), code('DEVICE'));
    const second = await edit(ref);
    await assert.rejects(ref.confirm(second.token, async () => true), code('DEVICE'));
  } finally { fs.linkSync = link; }
  assert.deepEqual(await fsp.readdir(root), ['original.txt']);
  assert.equal(await get(p('original.txt')), sample);
});

test('pending native approval, queued opens and instance teardown are invalidated', async t => {
  const { ref, root, p } = await fixture(t);
  await put(p('original.txt'));
  await ref.open('original.txt');
  const plan = await edit(ref);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const unfinished = ref.confirm(plan.token, async () => gate);
  await assert.rejects(ref.find('遗诏', 0), code('BUSY'));
  ref.close();
  await assert.rejects(ref.useRoot(root), code('BUSY'));
  release(true);
  await assert.rejects(unfinished, code('CLOSED'));
  assert.deepEqual(await fsp.readdir(root), ['original.txt']);
  await ref.useRoot(root);
  await ref.open('original.txt');
  await assert.rejects(ref.confirm(plan.token, async () => true), code('TOKEN'));

  const unrelated = createLocalReference();
  try {
    await assert.rejects(unrelated.open('original.txt'), code('CLOSED'));
    await unrelated.useRoot(root);
    await unrelated.open('original.txt');
    await assert.rejects(unrelated.confirm(plan.token, async () => true), code('TOKEN'));
  } finally { unrelated.close(); }
});


test('close invalidates a real read racing an outstanding open', async t => {
  const { ref, root, p } = await fixture(t);
  await put(p('original.txt'));
  await ref.open('original.txt');
  const open = fsp.open;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let start;
  const started = new Promise(resolve => { start = resolve; });
  fsp.open = async function (name) {
    if (path.basename(name) === 'original.txt') {
      start();
      await gate;
    }
    return open.apply(this, arguments);
  };
  try {
    const reading = ref.page(0);
    await started;
    ref.close();
    await assert.rejects(ref.useRoot(root), code('BUSY'));
    release();
    await assert.rejects(reading, code('CLOSED'));
  } finally { release(); fsp.open = open; }
  await ref.useRoot(root);
  await ref.open('original.txt');
  assert.equal((await ref.page(0)).text, sample);
});

test('unknown filesystem and native-dialog errors never expose native paths', async t => {
  const { ref, root, p } = await fixture(t);
  await put(p('original.txt'));
  await ref.open('original.txt');
  const plan = await edit(ref);
  const noLeak = error => error.code === 'LOCAL_REFERENCE_IO' &&
    error.publicMessage === error.message && !error.publicMessage.includes(root);
  await assert.rejects(ref.confirm(plan.token, async () => { throw new Error(root); }), noLeak);
  const open = fsp.open;
  fsp.open = async () => { throw new Error(root); };
  try { await assert.rejects(ref.page(0), noLeak); }
  finally { fsp.open = open; }
  assert.deepEqual(await fsp.readdir(root), ['original.txt']);
});
