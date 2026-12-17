'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { TextDecoder } = require('node:util');

const PAGE_BYTES = 8 * 1024;
const CHUNK_BYTES = 64 * 1024;
const WINDOW_BYTES = 1024 * 1024;
const HIT_LIMIT = 128;
const QUERY_BYTES = 1024;
const REPLACEMENT_BYTES = 4 * 1024;
const FLAGS = fs.constants;
const FILE_FLAGS = FLAGS.O_RDONLY | (FLAGS.O_NOFOLLOW || 0) | (FLAGS.O_NONBLOCK || 0);
const DIR_FLAGS = FLAGS.O_RDONLY | (FLAGS.O_DIRECTORY || 0) | (FLAGS.O_NOFOLLOW || 0);
const BAD_TEXT = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u;
const BAD_NAME = /[<>:"\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\ufffd]|[. ]$/u;
const DOS_NAME = /^(?:CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])(?:\.|$)/iu;
const PRIVATE_NAME = /^(?:private|secrets?|credentials?|passwords?|passkeys?|keychains?|appdata|node_modules|id_(?:rsa|ed25519|ecdsa)|token|tokens)(?:\.|$)/iu;
const TEXT_EXT = /\.(?:txt|text|md|markdown|rst|csv|tsv|json|jsonl|ndjson|log|xml|yaml|yml)$/iu;

const ERRORS = {
  CLOSED: '本机资料未选择或已断开。',
  BUSY: '正在处理另一项本机资料操作，请稍后重试。',
  PATH: '请输入所选文件夹内的文本相对路径，目录之间用 / 分隔。',
  ROOT: '请选择本机的普通资料文件夹，不能使用卷根、快捷方式或网络路径。',
  TYPE: '仅支持常见 UTF-8 文本资料，不支持快捷方式、多重硬链接或特殊文件。',
  TEXT: '只能读取有效的 UTF-8 纯文本。',
  OFFSET: '读取位置无效，请重新打开资料。',
  STALE: '资料或文件夹已经变化，请重新打开后再操作。',
  COLLISION: '目标路径已存在，不会覆盖。',
  DEVICE: '源和目标必须位于同一个支持安全链接的本机文件系统。',
  QUERY: '查找或替换文字无效，或超出长度限制。',
  NO_MATCH: '当前页没有找到要替换的文字。',
  AMBIGUOUS: '当前页有多处相同文字，请选用更长的原文以定位一处。',
  TOKEN: '预览已失效，请重新预览。',
  UNSAFE: '无法确认文件或文件夹仍在授权范围内，已停止操作。',
  NOT_FOUND: '所选文件夹中找不到这个资料或目标目录。',
  DENIED: '本机文件系统不允许此操作，资料未被覆盖。',
  IO: '本机资料操作未完成，请检查文件和目录后重试。'
};

class LocalReferenceError extends Error {
  constructor(reason) {
    super(ERRORS[reason]);
    this.name = 'LocalReferenceError';
    this.publicMessage = this.message;
    this.code = 'LOCAL_REFERENCE_' + reason;
  }
}
const fail = reason => { throw new LocalReferenceError(reason); };
const safeError = error => {
  if (error instanceof LocalReferenceError) return error;
  const code = error && error.code;
  if (code === 'EEXIST') return new LocalReferenceError('COLLISION');
  if (['EXDEV', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EMLINK'].includes(code)) return new LocalReferenceError('DEVICE');
  if (['ELOOP', 'ENOTDIR', 'EISDIR'].includes(code)) return new LocalReferenceError('UNSAFE');
  if (code === 'ENOENT') return new LocalReferenceError('NOT_FOUND');
  if (['EPERM', 'EACCES', 'EROFS'].includes(code)) return new LocalReferenceError('DENIED');
  return new LocalReferenceError('IO');
};
const lstat = p => fs.lstatSync(p, { bigint: true });
const statHandle = h => h.stat({ bigint: true });
// Reject aliases such as Windows short names (which would otherwise bypass
// the relative-path name rules), while accepting native case/Unicode spelling.
function verifyNativePath(p) {
  if (process.platform !== 'win32') return;
  const normalized = candidate => path.normalize(candidate).normalize('NFC').toLowerCase();
  if (normalized(fs.realpathSync.native(p)) !== normalized(p)) fail('UNSAFE');
}

const sameNode = (a, b) => a.dev === b.dev && a.ino > 0n && a.ino === b.ino;
const sameData = (a, b) => sameNode(a, b) && a.mode === b.mode && a.size === b.size && a.mtimeNs === b.mtimeNs;
const sameSnapshot = (a, b) => sameData(a, b) && a.nlink === b.nlink && a.ctimeNs === b.ctimeNs;
const dirGood = s => s.isDirectory() && !s.isSymbolicLink() && s.ino > 0n;
const plainFile = s => s.isFile() && !s.isSymbolicLink() && s.ino > 0n &&
  s.nlink === 1n && s.size <= BigInt(Number.MAX_SAFE_INTEGER);
const decode = () => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function textOf(decoder, buffer, streaming) {
  let text;
  try { text = decoder.decode(buffer, { stream: streaming }); }
  catch { fail('TEXT'); }
  if (BAD_TEXT.test(text)) fail('TEXT');
  return text;
}

function inputBytes(value, max) {
  if (typeof value !== 'string' || !value || value.length > max || BAD_TEXT.test(value)) fail('QUERY');
  const buffer = Buffer.from(value, 'utf8');
  if (buffer.length > max || buffer.toString('utf8') !== value) fail('QUERY');
  return buffer;
}

function relativeParts(value) {
  if (typeof value !== 'string' || !value || value.length > 1024 ||
      value.normalize('NFC') !== value || Buffer.from(value, 'utf8').toString('utf8') !== value ||
      path.isAbsolute(value) || path.win32.isAbsolute(value)) fail('PATH');
  const parts = value.split('/');
  if (parts.length > 32 || parts.some(part => {
    const compatible = part.normalize('NFKC');
    return !part || Buffer.byteLength(part) > 255 || compatible.startsWith('.') ||
      compatible.startsWith(' ') || compatible.includes('/') || BAD_NAME.test(compatible) ||
      DOS_NAME.test(compatible) || DOS_NAME.test(compatible.split('.')[0].trimEnd()) || PRIVATE_NAME.test(compatible);
  })) fail('PATH');
  if (!TEXT_EXT.test(parts.at(-1))) fail('TYPE');
  return parts;
}

function chosenRoot(value) {
  if (typeof value !== 'string' || !value || value.includes('\0') ||
      !path.isAbsolute(value) || value.startsWith('//') || value.startsWith('\\\\')) fail('ROOT');
  if (process.platform === 'win32' && !/^[a-z]:[\\/]/iu.test(value)) fail('ROOT');
  const absolute = path.resolve(value);
  const parsed = path.parse(absolute);
  if (absolute === parsed.root || value.split(/[\\/]/u).some(part => part === '.' || part === '..')) fail('ROOT');
  const chain = [];
  let p = parsed.root;
  for (const part of ['', ...absolute.slice(parsed.root.length).split(path.sep)]) {
    if (part) p = path.join(p, part);
    const stat = lstat(p);
    if (!dirGood(stat)) fail('ROOT');
    verifyNativePath(p);
    chain.push({ p, stat });
  }
  return { absolute, chain, dev: chain.at(-1).stat.dev };
}

function verifyChain(chain) {
  for (const item of chain) {
    const stat = lstat(item.p);
    if (!dirGood(stat) || !sameNode(item.stat, stat)) fail('UNSAFE');
    verifyNativePath(item.p);
  }
}

function locate(root, value) {
  const parts = relativeParts(value);
  verifyChain(root.chain);
  const chain = root.chain.slice();
  let parent = root.absolute;
  for (const part of parts.slice(0, -1)) {
    parent = path.join(parent, part);
    const stat = lstat(parent);
    if (!dirGood(stat)) fail('UNSAFE');
    if (stat.dev !== root.dev) fail('DEVICE');
    verifyNativePath(parent);
    chain.push({ p: parent, stat });
  }
  return { chain, parent, p: path.join(parent, parts.at(-1)), base: parts.at(-1), value };
}

function sourceStat(location) {
  const stat = lstat(location.p);
  if (!plainFile(stat)) fail('TYPE');
  if (stat.dev !== location.chain.at(-1).stat.dev) fail('DEVICE');
  verifyNativePath(location.p);
  return stat;
}

function verifySource(location, expected) {
  verifyChain(location.chain);
  const actual = sourceStat(location);
  if (!sameSnapshot(expected, actual)) fail('STALE');
}

function absent(location) {
  try { lstat(location.p); }
  catch (error) {
    if (error && error.code === 'ENOENT') return;
    throw error;
  }
  fail('COLLISION');
}

function offsetWithin(offset, size) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > size) fail('OFFSET');
}

function isContinuation(byte) { return (byte & 0xc0) === 0x80; }
function appendBounded(offset, increment, max) { return offset + Math.min(increment, max - offset); }

async function readExact(handle, buffer, length, offset, check) {
  let count = 0;
  while (count < length) {
    check();
    const result = await handle.read(buffer, count, length - count, offset + count);
    check();
    if (!result.bytesRead) fail('STALE');
    count += result.bytesRead;
  }
  return buffer.subarray(0, length);
}

async function writeExact(handle, data, check) {
  let count = 0;
  while (count < data.length) {
    check();
    const { bytesWritten } = await handle.write(data, count, data.length - count);
    check();
    if (!bytesWritten) fail('IO');
    count += bytesWritten;
  }
}

async function usingSource(file, check, use) {
  const { loc, stat } = file;
  check();
  verifySource(loc, stat);
  const pinned = pin(loc);
  let handle;
  try {
    handle = await fsp.open(pinned.at(loc.base), FILE_FLAGS);
    check();
    if (!sameSnapshot(stat, await statHandle(handle))) fail('STALE');
    check();
    verifySource(loc, stat);
    const result = await use(handle);
    check();
    if (!sameSnapshot(stat, await statHandle(handle))) fail('STALE');
    check();
    verifySource(loc, stat);
    return result;
  } finally {
    if (handle) await handle.close().catch(() => {});
    pinned.close();
  }
}

async function readPage(handle, fileSize, offset, check) {
  offsetWithin(offset, fileSize);
  if (offset === fileSize) return { text: '', start: offset, next: null, end: offset };
  const from = Math.max(0, offset - 3);
  const to = appendBounded(offset, PAGE_BYTES + 1, fileSize);
  const buffer = await readExact(handle, Buffer.alloc(to - from), to - from, from, check);
  let start = offset - from;
  while (start > 0 && isContinuation(buffer[start])) start--;
  let end = Math.min(start + PAGE_BYTES, fileSize - from);
  if (from + end < fileSize) {
    // One lookahead byte distinguishes a complete final code point from a split one.
    while (end > start && isContinuation(buffer[end])) end--;
  }
  const next = from + end < fileSize ? from + end : null;
  return { text: textOf(decode(), buffer.subarray(start, end), false), start: from + start, next, end: from + end };
}

async function streamFile(handle, size, check, visit) {
  const hash = createHash('sha256');
  const decoder = decode();
  const buffer = Buffer.alloc(CHUNK_BYTES);
  for (let offset = 0; offset < size;) {
    const length = Math.min(buffer.length, size - offset);
    const data = await readExact(handle, buffer, length, offset, check);
    hash.update(data);
    textOf(decoder, data, true);
    if (visit) await visit(data, offset);
    offset += length;
  }
  textOf(decoder, undefined, false);
  return hash.digest('hex');
}

// Electron's bundled Node has no portable unlinkat/linkat. On Linux an open
// directory descriptor also anchors the parent used by each namespace operation;
// elsewhere the checked native paths are used, with synchronous checks bordering
// each mutation. Never rely on a path-only check before a user's approval await.
function pin(location) {
  verifyChain(location.chain);
  if (process.platform !== 'linux') return { at: name => path.join(location.parent, name), close() {} };
  const fd = fs.openSync(location.parent, DIR_FLAGS);
  try {
    const s = fs.fstatSync(fd, { bigint: true });
    if (!dirGood(s) || !sameNode(s, location.chain.at(-1).stat)) fail('UNSAFE');
    const fdPath = '/proc/self/fd/' + fd;
    const viaProc = fs.statSync(fdPath, { bigint: true });
    if (!sameNode(s, viaProc)) fail('UNSAFE');
    return { at: name => path.join(fdPath, name), close() { try { fs.closeSync(fd); } catch {} } };
  } catch (error) {
    try { fs.closeSync(fd); } catch {}
    throw error;
  }
}

function removeTemp(location, pinned, name, expected) {
  if (!expected) return false;
  try {
    if (process.platform !== 'linux') verifyChain(location.chain);
    const p = pinned.at(name);
    const actual = lstat(p);
    if (!actual.isFile() || actual.isSymbolicLink() || !sameNode(expected, actual)) return false;
    fs.unlinkSync(p);
    return true;
  } catch { return false; }
}

function linkExclusive(from, to) {
  try { fs.linkSync(from, to); }
  catch (error) {
    // Some local filesystems report EPERM when hard links are unsupported.
    if (error && error.code === 'EPERM') fail('DEVICE');
    throw error;
  }
}

function createLocalReference() {
  let epoch = 0;
  let root = null;
  let file = null;
  let pageCache = null;
  let pending = null;
  let busy = false;

  function close() {
    epoch++;
    root = file = pageCache = pending = null;
  }

  async function operation(use) {
    if (busy) fail('BUSY');
    busy = true;
    const stamp = epoch;
    const check = () => { if (stamp !== epoch) fail('CLOSED'); };
    try {
      const result = await use(check);
      check();
      return result;
    }
    catch (error) { throw safeError(error); }
    finally { busy = false; }
  }

  function current() {
    if (!root || !file) fail('CLOSED');
    return file;
  }

  async function useRoot(selected) {
    return operation(async check => {
      root = file = pageCache = pending = null;
      const next = chosenRoot(selected);
      check();
      root = next;
      return { rootName: path.basename(root.absolute) };
    });
  }

  async function open(relativePath) {
    return operation(async check => {
      if (!root) fail('CLOSED');
      file = pageCache = pending = null;
      const loc = locate(root, relativePath);
      const stat = sourceStat(loc);
      const candidate = { loc, stat, size: Number(stat.size) };
      await usingSource(candidate, check, h => readPage(h, candidate.size, 0, check));
      check();
      file = candidate;
      return { path: loc.value, name: loc.base, size: candidate.size };
    });
  }

  async function page(offset) {
    return operation(async check => {
      const source = current();
      pageCache = pending = null;
      const p = await usingSource(source, check, h => readPage(h, source.size, offset, check));
      const token = randomUUID();
      check();
      pageCache = { ...p, token };
      return { text: p.text, start: p.start, next: p.next, token, size: source.size };
    });
  }

  async function find(query, offset) {
    return operation(async check => {
      const source = current();
      const needle = inputBytes(query, QUERY_BYTES);
      offsetWithin(offset, source.size);
      return usingSource(source, check, async handle => {
        const limit = appendBounded(offset, WINDOW_BYTES, source.size);
        const stop = appendBounded(limit, needle.length - 1, source.size);
        const hits = [];
        const block = Buffer.alloc(CHUNK_BYTES);
        let carry = Buffer.alloc(0);
        let resume = offset;
        for (let cursor = offset; cursor < stop;) {
          const length = Math.min(block.length, stop - cursor);
          const data = await readExact(handle, block, length, cursor, check);
          const scan = Buffer.concat([carry, data]);
          const base = cursor - carry.length;
          let search = Math.max(0, resume - base);
          for (let at = scan.indexOf(needle, search); at !== -1; at = scan.indexOf(needle, search)) {
            const pos = base + at;
            if (pos >= limit) break;
            hits.push({ offset: pos });
            resume = pos + 1;
            if (hits.length >= HIT_LIMIT) {
              return { hits, next: resume < source.size ? resume : null };
            }
            search = at + 1;
          }
          const tail = Math.min(needle.length - 1, scan.length);
          carry = scan.subarray(scan.length - tail);
          cursor += length;
        }
        return { hits, next: limit < source.size ? limit : null };
      });
    });
  }

  function destinationFor(source, relative) {
    const dst = locate(root, relative);
    if (dst.value.normalize('NFKC').toLowerCase() === source.loc.value.normalize('NFKC').toLowerCase()) fail('COLLISION');
    if (dst.chain.at(-1).stat.dev !== source.stat.dev) fail('DEVICE');
    absent(dst);
    return dst;
  }

  async function planEdit(args) {
    return operation(async check => {
      const source = current();
      pending = null;
      if (!args || !pageCache || args.pageToken !== pageCache.token) fail('TOKEN');
      const needle = inputBytes(args.find, QUERY_BYTES);
      const replacement = inputBytes(args.replacement, REPLACEMENT_BYTES);
      if (needle.equals(replacement)) fail('QUERY');
      const needleText = needle.toString('utf8');
      const replacementText = replacement.toString('utf8');
      const loc = destinationFor(source, args.destination);
      const p = pageCache;
      const position = p.text.indexOf(needleText);
      if (position < 0) fail('NO_MATCH');
      if (p.text.indexOf(needleText, position + 1) !== -1) fail('AMBIGUOUS');
      const offset = p.start + Buffer.byteLength(p.text.slice(0, position), 'utf8');
      const newSize = source.size - needle.length + replacement.length;
      if (!Number.isSafeInteger(newSize)) fail('QUERY');
      const digest = await usingSource(source, check, async h => {
        const actual = await readPage(h, source.size, p.start, check);
        if (actual.start !== p.start || actual.text !== p.text) fail('STALE');
        return streamFile(h, source.size, check);
      });
      check();
      const preview = Object.freeze({
        kind: 'edit', token: randomUUID(), source: source.loc.value, destination: loc.value,
        before: needleText, after: replacementText, offset, size: source.size, newSize
      });
      pending = { preview, source, loc, digest, needle, replacement };
      return { ...preview };
    });
  }

  async function planMove(args) {
    return operation(async check => {
      const source = current();
      pending = null;
      const loc = destinationFor(source, args && args.destination);
      const digest = await usingSource(source, check, h => streamFile(h, source.size, check));
      check();
      const preview = Object.freeze({
        kind: 'move', token: randomUUID(), source: source.loc.value, destination: loc.value, size: source.size
      });
      pending = { preview, source, loc, digest };
      return { ...preview };
    });
  }

  function beforeMutation(plan, check) {
    check();
    verifySource(plan.source.loc, plan.source.stat);
    verifyChain(plan.loc.chain);
    absent(plan.loc);
  }

  async function edited(plan, check) {
    const { source, loc, digest, needle, replacement, preview } = plan;
    const { offset, newSize } = preview;
    const pinned = pin(loc);
    const temporary = '.tianming-local-' + randomUUID() + '.tmp';
    let tempHandle;
    let tempStat;
    let published = false;
    let cleaned = false;
    try {
      // Verify approved source bytes before the first write, which creates only
      // a private, exclusive staging file. Verify them again during the copy.
      const fresh = await usingSource(source, check, h => streamFile(h, source.size, check));
      if (fresh !== digest) fail('STALE');
      beforeMutation(plan, check);
      tempHandle = await fsp.open(pinned.at(temporary), 'wx', 0o600);
      tempStat = await statHandle(tempHandle);
      check();
      if (!plainFile(tempStat) || tempStat.dev !== source.stat.dev) fail('DEVICE');
      const copyDigest = await usingSource(source, check, async h => {
        const actual = await readExact(h, Buffer.alloc(needle.length), needle.length, offset, check);
        if (!actual.equals(needle)) fail('STALE');
        const after = offset + needle.length;
        return streamFile(h, source.size, check, async (data, from) => {
          const end = from + data.length;
          if (from < offset) await writeExact(tempHandle, data.subarray(0, Math.min(data.length, offset - from)), check);
          if (from <= offset && offset < end) await writeExact(tempHandle, replacement, check);
          if (end > after) await writeExact(tempHandle, data.subarray(Math.max(0, after - from)), check);
        });
      });
      if (copyDigest !== digest) fail('STALE');
      await tempHandle.sync();
      check();
      const written = await statHandle(tempHandle);
      check();
      if (!sameNode(written, tempStat) || written.size !== BigInt(newSize) || !plainFile(written)) fail('IO');
      await tempHandle.close();
      tempHandle = undefined;
      beforeMutation(plan, check);
      if (!sameSnapshot(lstat(pinned.at(temporary)), written)) fail('UNSAFE');
      linkExclusive(pinned.at(temporary), pinned.at(loc.base));
      published = true;
    } finally {
      if (tempHandle) await tempHandle.close().catch(() => {});
      cleaned = removeTemp(loc, pinned, temporary, tempStat);
      pinned.close();
    }
    return { applied: published, kind: 'edit', path: loc.value, size: newSize, ...(cleaned ? {} : { cleanupPending: true }) };
  }

  async function moved(plan, check) {
    const { source, loc, digest } = plan;
    const fresh = await usingSource(source, check, h => streamFile(h, source.size, check));
    if (fresh !== digest) fail('STALE');
    const from = pin(source.loc);
    try {
      const to = pin(loc);
      try {
        beforeMutation(plan, check);
        const src = from.at(source.loc.base);
        const dst = to.at(loc.base);
        if (!sameSnapshot(lstat(src), source.stat)) fail('STALE');
        linkExclusive(src, dst);
        // Do not remove any name unless both names still refer to the exact
        // approved file, and both parent chains are still the approved ones.
        try {
          check();
          verifyChain(source.loc.chain);
          verifyChain(loc.chain);
          const actualDestination = lstat(dst);
          const actualSource = lstat(src);
          if (!actualSource.isFile() || !actualDestination.isFile() ||
              !sameData(source.stat, actualSource) || !sameData(source.stat, actualDestination) ||
              actualSource.nlink !== 2n || actualDestination.nlink !== 2n) fail('UNSAFE');
          fs.unlinkSync(src);
        } catch {
          // Unlink is synchronous: a failed unlink cannot be retried here.
          // No fallback rename, overwrite, copy, or deletion is permitted.
          // Report only a verified duplicate of the approved inode.
          let a, b;
          try {
            verifyChain(source.loc.chain);
            verifyChain(loc.chain);
            a = lstat(src);
            b = lstat(dst);
          } catch { fail('UNSAFE'); }
          if (!a.isFile() || !b.isFile() || !sameData(source.stat, a) || !sameData(source.stat, b)) fail('UNSAFE');
          return { applied: false, partial: true, kind: 'move', path: loc.value, size: source.size };
        }
        return { applied: true, kind: 'move', path: loc.value, size: source.size };
      } finally { to.close(); }
    } finally { from.close(); }
  }

  async function confirm(token, previewConfirmation) {
    return operation(async check => {
      const chosen = pending;
      if (!chosen || chosen.preview.token !== token || typeof previewConfirmation !== 'function') fail('TOKEN');
      pending = null; // Single-use even if the dialog is dismissed or validation fails.
      const approved = await previewConfirmation({ ...chosen.preview });
      check();
      if (approved !== true) return { applied: false, kind: chosen.preview.kind, path: chosen.source.loc.value, size: chosen.source.size };
      beforeMutation(chosen, check);
      const result = await (chosen.preview.kind === 'move' ? moved(chosen, check) : edited(chosen, check));
      if (result.kind === 'move' && (result.applied || result.partial)) file = pageCache = null;
      return result;
    });
  }

  return Object.freeze({ useRoot, close, open, page, find, planEdit, planMove, confirm });
}

module.exports = { createLocalReference };
