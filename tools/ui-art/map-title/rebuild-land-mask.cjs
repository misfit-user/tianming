'use strict';

// Rebuild the workshop lettering mask from the exact public editable inputs
// linked in README.md. This only uses the official Canvas2D mask routine.
// Usage: node rebuild-land-mask.cjs environment.js terrain.js output.js
// Provide CHROMIUM_EXECUTABLE when Playwright's Chromium is not installed.
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function main() {
  const [environmentPath, terrainPath, outputPath] = process.argv.slice(2);
  assert(environmentPath && terrainPath && outputPath, 'supply source and output paths');
  const env = fs.readFileSync(environmentPath);
  const terrain = fs.readFileSync(terrainPath);
  assert.equal(sha256(env), '7a9f5ff7d4c2e53cdb067a43e3018b24092f411d7c8980cf114c2b3c7fe00b19');
  assert.equal(sha256(terrain), 'bb441b281cd72ea8648f49e08963cc39fbe441ce660b1a5ebcf05f1567765328');
  const moduleBody = terrain.toString('utf8');
  const w = moduleBody.match(/^export const W = ([0-9]+);$/m);
  const h = moduleBody.match(/^export const H = ([0-9]+);$/m);
  const routine = moduleBody.match(/^export (function waterMask\(env, scale = 2\) \{[\s\S]*?^\})$/m);
  assert(w && h && routine, 'input source is not the expected module');
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
    headless: true, args: ['--disable-gpu', '--disable-background-networking'],
  });
  try {
    const context = await browser.newContext({ deviceScaleFactor: 1, serviceWorkers: 'block' });
    await context.route('**/*', request => request.abort());
    const page = await context.newPage();
    await page.addScriptTag({ content: env.toString('utf8') });
    await page.addScriptTag({ content: 'const W=' + w[1] + ',H=' + h[1] + ';\n' + routine[1] + '\nwindow.buildLandMask=waterMask;' });
    const result = await page.evaluate(async () => {
      const { data, width, height } = window.buildLandMask(window.TM_SHANHE_ENV, 2);
      const bits = new Uint8Array(Math.ceil(width * height / 8));
      for (let i = 0; i < width * height; i++) if (data[i * 2] >= 128) bits[i >> 3] |= 1 << (i & 7);
      const reader = new Blob([bits]).stream().pipeThrough(new CompressionStream('gzip'));
      const binary = new Uint8Array(await new Response(reader).arrayBuffer());
      let str = '';
      for (let i = 0; i < binary.length; i += 32768) str += String.fromCharCode(...binary.subarray(i, i + 32768));
      return { width, height, base64: btoa(str) };
    });
    assert.deepEqual([result.width, result.height], [4200, 3080]);
    const raw = gunzipSync(Buffer.from(result.base64, 'base64'));
    assert.equal(sha256(raw), 'c186a014736e58e6b5f41bfaf76d1f947e78bfc69ff12e2bd5e828ff5d69488a');
    const header = '/* Exact >.5 R-channel mask from the formal 4200x3080 Canvas2D waterMask(env,2).\n * gzip bitset, row-major LSB-first; only used for letters, never drawn. */\n';
    fs.writeFileSync(outputPath, header + 'self.TMAtlasLetterMask="' + result.base64 + '";\n');
  } finally {
    await browser.close();
  }
}

main().catch(err => { console.error(err.message); process.exitCode = 1; });
