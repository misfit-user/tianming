#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
// Run the actual archive screen with a minimal DOM and capture its download.
class ArchiveNode {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  append(...children) { this.children.push(...children); }
  replaceChildren() { this.children = []; }
  setAttribute() {}
  addEventListener(type, listener) { this.listeners[type] = listener; }
  remove() {}
  click() { this.listeners.click?.(); }
  scrollIntoView() {}
  set textContent(text) { this.children = [String(text)]; }
  get textContent() { return this.children.map(c => typeof c === 'string' ? c : c.textContent).join(''); }
  querySelectorAll(selector) {
    const result = [];
    const walk = node => {
      if (typeof node === 'string') return;
      if (selector.startsWith('.') && (node.className || '').split(' ').includes(selector.slice(1))) result.push(node);
      else if (selector.startsWith('[data-id=') && node.dataset.id === selector.split('"')[1]) result.push(node);
      node.children.forEach(walk);
    };
    walk(this);
    return result;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

(async () => {
  const old = [
    { type:'御批回听', turn:3, text:'本回合 1 条诏令·完全执行 0' },
    { type:'御批回听', turn:4, text:'本回合 2 条诏令·完全执行 0' },
    { type:'百官奏疏', turn:4, text:'本回合 3 条诏令供校对，不是回听' }
  ];
  globalThis.window = { GM:{ turn:5, _chronicle:old } };
  const ui = await import(pathToFileURL(path.join(__dirname, '../ui/adapter/select.js')).href);
  const raw = JSON.stringify(old);
  for (const select of [ui.gazette, ui.news]) {
    const rows = select(8);
    assert.match(rows[0].text, /^本回合 3 条/, 'unrelated chronicle prose is left intact');
    assert.match(rows[1].text, /^第4回合 2 条诏令/);
    assert.match(rows[2].text, /^第3回合 1 条诏令/);
  }
  const archive = await import(pathToFileURL(path.join(__dirname, '../ui/adapter/archive.js')).href);
  const rows = archive.catalog();
  for (const [id, turn, count] of [['chron-0', 3, 1], ['chron-1', 4, 2]]) {
    const row = rows.find(entry => entry.id === id);
    const expected = `第${turn}回合 ${count} 条诏令`;
    assert.ok(row, 'historical audit appears in New UI archive');
    for (const field of ['title', 'body', 'text']) {
      assert.ok(row[field].startsWith(expected), `archive ${field} starts with ${expected}, got ${row[field]}`);
    }
    assert.ok(row.needle.includes(expected), 'the displayed turn is searchable');
    assert.ok(!row.needle.includes('本回合'), 'the old prefix is absent from this search entry');
  }
  const unrelated = rows.find(entry => entry.id === 'chron-2');
  assert.equal(unrelated.body, old[2].text, 'archive keeps unrelated text');
  assert.equal(unrelated.text, old[2].text, 'export keeps unrelated text');

  globalThis.Node = ArchiveNode;
  globalThis.document = { createElement: tag => new ArchiveNode(tag), body: new ArchiveNode('body') };
  window.addEventListener = () => {};
  const screen = await import(pathToFileURL(path.join(__dirname, '../ui/screens/archive.js')).href);
  const root = new ArchiveNode('div');
  screen.createArchive({
    root,
    game: { archive, on() {} },
    profile: () => ({ annals: { archive: '史馆' } })
  }).show('chron-0');
  assert.match(root.querySelector('[data-id="chron-0"]').textContent, /第3回合 1 条诏令/);
  assert.match(root.querySelector('.sg-text').textContent, /^第3回合 1 条诏令/);
  const search = root.querySelector('.ce-search');
  search.listeners.input({ target: { value: '第3回合' } });
  assert.equal(root.querySelectorAll('.sg-item').length, 1, 'search uses the corrected turn');
  let download;
  const createObjectURL = URL.createObjectURL;
  const setTimeoutOriginal = globalThis.setTimeout;
  try {
    URL.createObjectURL = blob => { download = blob; return 'blob:archive-test'; };
    globalThis.setTimeout = () => 0;
    root.querySelector('.sg-acts').children[0].click();
  } finally {
    URL.createObjectURL = createObjectURL;
    globalThis.setTimeout = setTimeoutOriginal;
  }
  const copied = await download.text();
  assert.match(copied, /\n第3回合 1 条诏令/);
  assert.doesNotMatch(copied, /本回合|第4回合/, 'download follows the corrected visible search');

  const bridge = {
    _state: {}, _esc: String, _attr: String, _getTurnText: turn => 'T' + turn,
    _firstArray: (...values) => values.find(Array.isArray) || [],
    _actionBtn: () => '', _actionChip: () => '', _renderActionStats: () => '',
    _collectRecentEvents: () => []
  };
  const legacy = { GM: window.GM, TMPhase8FormalBridge: bridge };
  legacy.window = legacy;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../phase8-formal-records.js'), 'utf8'), legacy);
  const html = bridge.records.renderFormalRecordBiannian();
  assert.match(html, /第3回合 1 条诏令/);
  assert.match(html, /第4回合 2 条诏令/);
  assert.match(html, /本回合 3 条诏令供校对/);
  assert.equal(JSON.stringify(old), raw, 'old saves and their actual events stay unchanged');
  console.log('PASS historical decree audit entries retain the right turn in gazettes and New UI archive search and download');
})().catch(err => { console.error(err.stack); process.exitCode=1; });
