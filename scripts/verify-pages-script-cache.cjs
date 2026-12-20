#!/usr/bin/env node
// Exercise the staged Pages CLI with two successive releases.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const build = path.join(__dirname, 'bundle-pages-scripts.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-pages-cache-'));
function assemble(home) {
  for (const [n, code] of Object.entries({'tm-home-ui.js':home,'pair-a.js':'window.cacheA = 1;','pair-b.js':'window.cacheB = 2;','same.js':'window.cacheSame = 3;','special.js':'window.cacheSpecial = 4;'}))
    fs.writeFileSync(path.join(dir,n),code);
  fs.writeFileSync(path.join(dir,'index.html'),[
    '<script src="tm-home-ui.js?v=old&other=keep#anchor" id="home"></script>',
    '<script>window.cachePhase = true;</script>',
    '<script src="pair-a.js"></script>',
    '<script src="pair-b.js"></script>',
    '<script>window.cachePhase = false;</script>',
    '<script defer src="same.js"></script>',
    '<script async src="./special.js?k=retained"></script>',
    '<script src="https://example.com/untouched.js?v=external"></script>',
  ].join('\n'));
  execFileSync(process.execPath,[build, '--target',dir]);
  const html = fs.readFileSync(path.join(dir,'index.html'),'utf8');
  const urls = Array.from(html.matchAll(/<script([^>]+)src="([^"]+)"/g),m=>m[2].replaceAll('&amp;','&'));
  return {html,urls};
}
try {
  const old = assemble('window.cacheHome = "prior";');
  const next = assemble('window.cacheHome = "current";');
  assert.notEqual(next.urls[0],old.urls[0],'a changed standalone script needs a new browser cache key');
  assert.equal(new URL(next.urls[0], 'http://localhost/').searchParams.get('other'),'keep');
  assert.equal(new URL(next.urls[0], 'http://localhost/').hash,'#anchor');
  assert.match(next.html, /id="home"/);
  assert.match(next.urls[1],/^tm-pages-bundle-1\.[a-f0-9]+\.js$/);
  assert.equal(next.urls[1],old.urls[1],'the unchanged bundle remains cacheable');
  assert.match(next.urls[2],/^same\.js\?v=[a-f0-9]+$/);
  assert.equal(next.urls[2],old.urls[2],'the unchanged standalone script remains cacheable');
  assert.match(next.urls[3],/^\.\/special\.js\?k=retained&v=[a-f0-9]+$/);
  assert.equal(next.urls[4],'https://example.com/untouched.js?v=external');
  assert.match(next.html,/<script defer/);
  assert.match(next.html,/<script async/);
  assert.equal(fs.readFileSync(path.join(dir,'tm-home-ui.js'),'utf8'),'window.cacheHome = "current";');
  console.log('Pages standalone and bundled script cache contract PASS');
} finally {
  fs.rmSync(dir,{recursive:true});
}
