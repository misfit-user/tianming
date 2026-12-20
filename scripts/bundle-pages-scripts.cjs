#!/usr/bin/env node
// Pages-only classic-script bundler: merges consecutive blocking <script src="..."> tags in staged
// index.html into a handful of minified bundles (preserving exact execution order and inline phase
// markers) so GitHub Pages loads ~500 scripts in a few requests instead of 500 sequential round-trips.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const esbuild = require('esbuild');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const KEEP_SEPARATE = new Set([
  'bundled-scenarios/manifest.js',
  'tm-official-scenario-loader.js',
  'tm-startup-contract.js'
]);

const targetRoot = path.resolve(arg('target', ''));
if (!targetRoot || !fs.existsSync(path.join(targetRoot, 'index.html'))) {
  console.error('[bundle-pages] FAIL missing --target with index.html');
  process.exit(1);
}

const indexPath = path.join(targetRoot, 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');

// Tokenize HTML by script tags and comments so we only merge consecutive blocking <script src="...">
const SRC_ATTR_RE = /(\s+src\s*=\s*)(["'])([^"']+)\2/i;
const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const tokens = [];
let last = 0;
let m;
while ((m = SCRIPT_RE.exec(html)) !== null) {
  if (m.index > last) tokens.push({ type: 'text', raw: html.slice(last, m.index) });
  const attrs = m[1] || '';
  const body = m[2] || '';
  const srcMatch = SRC_ATTR_RE.exec(attrs);
  const src = srcMatch ? srcMatch[3] : '';
  const cleanPath = src.split(/[?#]/)[0].replace(/^\.\//, '');
  const isExternal = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(src);
  const localPath = !isExternal && cleanPath && !cleanPath.startsWith('/')
    && !cleanPath.split('/').includes('..') && path.join(targetRoot, cleanPath);
  const localFile = localPath && fs.statSync(localPath, { throwIfNoEntry: false })?.isFile() ? localPath : '';
  const isSpecial = /\b(defer|async|nomodule)\b/i.test(attrs) || /\btype\s*=\s*["'](?!text\/javascript|application\/javascript)/i.test(attrs);
  const bundleable = !!localFile && !body.trim() && !isSpecial && !KEEP_SEPARATE.has(cleanPath);
  tokens.push({ type: 'script', raw: m[0], src, cleanPath, localFile, bundleable });
  last = m.index + m[0].length;
}
if (last < html.length) tokens.push({ type: 'text', raw: html.slice(last) });

// Only whitespace and HTML comments may sit between merged scripts
const GAP_ONLY_RE = /^(?:\s|<!--[\s\S]*?-->)*$/;

// Some local scripts must remain separate to preserve loading order and attributes.
// Give those the same content-based invalidation as bundles, only in the staged Pages HTML.
function standaloneScript(token) {
  if (!token.localFile) return token.raw;
  const hash = crypto.createHash('sha256').update(fs.readFileSync(token.localFile)).digest('hex').slice(0, 16);
  const fragmentAt = token.src.indexOf('#');
  const base = fragmentAt < 0 ? token.src : token.src.slice(0, fragmentAt);
  const fragment = fragmentAt < 0 ? '' : token.src.slice(fragmentAt);
  const queryAt = base.indexOf('?');
  const src = queryAt < 0 ? base : base.slice(0, queryAt);
  const query = queryAt < 0 ? [] : base.slice(queryAt + 1).split(/&(?:amp;)?/);
  const kept = query.filter(part => part && !/^v(?:=|$)/.test(part));
  kept.push('v=' + hash);
  const suffix = src + '?' + kept.join('&amp;') + fragment;
  const openEnd = token.raw.indexOf('>');
  if (openEnd < 0) return token.raw;
  const startTag = token.raw.slice(0, openEnd).replace(SRC_ATTR_RE, (_match, prefix, quote) => prefix + quote + suffix + quote);
  return startTag + token.raw.slice(openEnd);
}

let bundleIdx = 0;
let mergedScripts = 0;
let rawBytes = 0;
let minBytes = 0;
const outParts = [];

let i = 0;
while (i < tokens.length) {
  if (tokens[i].type !== 'script' || !tokens[i].bundleable) {
    outParts.push(standaloneScript(tokens[i]));
    i++;
    continue;
  }
  // Collect maximal consecutive run of bundleable scripts separated only by whitespace/comments
  const run = [tokens[i]];
  let j = i + 1;
  while (j < tokens.length) {
    if (tokens[j].type === 'text' && GAP_ONLY_RE.test(tokens[j].raw) && j + 1 < tokens.length && tokens[j + 1].type === 'script' && tokens[j + 1].bundleable) {
      run.push(tokens[j + 1]);
      j += 2;
    } else if (tokens[j].type === 'script' && tokens[j].bundleable) {
      run.push(tokens[j]);
      j += 1;
    } else {
      break;
    }
  }
  if (run.length < 2) {
    outParts.push(standaloneScript(tokens[i]));
    i++;
    continue;
  }
  bundleIdx++;
  const chunks = [];
  for (const s of run) {
    const code = fs.readFileSync(path.join(targetRoot, s.cleanPath), 'utf8').replace(/^\uFEFF/, '');
    rawBytes += Buffer.byteLength(code, 'utf8');
    chunks.push(';/* ' + s.cleanPath + ' */\n' + code);
  }
  const joined = chunks.join('\n');
  const transformed = esbuild.transformSync(joined, {
    loader: 'js',
    minify: true,
    legalComments: 'none',
    target: 'es2020'
  });
  const codeOut = transformed.code;
  const hash = crypto.createHash('sha256').update(codeOut).digest('hex').slice(0, 8);
  const bundleName = 'tm-pages-bundle-' + bundleIdx + '.' + hash + '.js';
  fs.writeFileSync(path.join(targetRoot, bundleName), codeOut, 'utf8');
  minBytes += Buffer.byteLength(codeOut, 'utf8');
  mergedScripts += run.length;
  outParts.push('<script src="' + bundleName + '"></script>');
  i = j;
}

let finalHtml = outParts.join('');

async function bundleNewUi(rootDir, htmlText) {
  const uiDir = path.join(rootDir, 'ui');
  const bootPath = path.join(uiDir, 'boot.js');
  if (!fs.existsSync(bootPath)) return htmlText;

  const bootSrc = fs.readFileSync(bootPath, 'utf8');
  const cssConstRe = /(const\s+STYLES\s*=\s*)(\[[\s\S]*?\])/;
  const cssLegacyRe = /await\s+Promise\.all\(\s*(\[[\s\S]*?\])\.map\(addStyle\)\s*\)/;
  const cssConstMatch = cssConstRe.exec(bootSrc);
  const cssLegacyMatch = cssConstMatch ? null : cssLegacyRe.exec(bootSrc);
  const cssListText = cssConstMatch ? cssConstMatch[2] : (cssLegacyMatch ? cssLegacyMatch[1] : null);
  let cssBundleName = null;
  let cssFileCount = 0;
  let cssMinBytes = 0;

  if (cssListText) {
    const cssFiles = [];
    const strRe = /['"]([^'"]+\.css)['"]/g;
    let sm;
    while ((sm = strRe.exec(cssListText)) !== null) cssFiles.push(sm[1]);

    if (cssFiles.length > 0) {
      const cssParts = [];
      for (const relCss of cssFiles) {
        const absCss = path.join(uiDir, relCss);
        if (!fs.existsSync(absCss)) continue;
        const cssDir = path.posix.dirname(relCss.replace(/\\/g, '/'));
        const rawCss = fs.readFileSync(absCss, 'utf8').replace(/^\uFEFF/, '');
        const rewritten = rawCss.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (full, quote, rawUrl) => {
          const u = rawUrl.trim();
          if (!u || /^(data:|https?:|\/\/|#|blob:)/i.test(u)) return full;
          const resolved = path.posix.normalize(path.posix.join(cssDir, u));
          return 'url(' + quote + resolved + quote + ')';
        });
        cssParts.push('/* ' + relCss + ' */\n' + rewritten);
        cssFileCount++;
      }
      if (cssParts.length > 0) {
        const transformedCss = esbuild.transformSync(cssParts.join('\n'), {
          loader: 'css',
          minify: true,
          legalComments: 'none'
        });
        const cssHash = crypto.createHash('sha256').update(transformedCss.code).digest('hex').slice(0, 8);
        cssBundleName = 'ui-bundle.' + cssHash + '.css';
        fs.writeFileSync(path.join(uiDir, cssBundleName), transformedCss.code, 'utf8');
        cssMinBytes = Buffer.byteLength(transformedCss.code, 'utf8');
      }
    }
  }

  const uiDirResolved = path.resolve(uiDir);
  const bootPathResolved = path.resolve(bootPath);
  const normCmp = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  const uiPrefixCmp = normCmp(uiDirResolved + path.sep);
  const bootCmp = normCmp(bootPathResolved);

  const buildRes = await esbuild.build({
    entryPoints: [bootPathResolved],
    bundle: true,
    format: 'esm',
    splitting: false,
    minify: true,
    legalComments: 'none',
    target: 'es2020',
    write: false,
    plugins: [
      {
        name: 'tm-pages-newui-resolve',
        setup(build) {
          build.onResolve({ filter: /^three$/ }, () => {
            const p = path.join(rootDir, 'vendor', 'three', 'three.module.js');
            return fs.existsSync(p) ? { path: p } : null;
          });
          build.onResolve({ filter: /^three\/addons\// }, (args) => {
            const p = path.join(rootDir, 'vendor', 'three', 'addons', args.path.slice('three/addons/'.length));
            return fs.existsSync(p) ? { path: p } : null;
          });
          build.onResolve({ filter: /kernel-bench\.js$/ }, () => ({
            path: './dev/kernel-bench.js',
            external: true
          }));
        }
      },
      {
        name: 'tm-pages-newui-rewrite',
        setup(build) {
          build.onLoad({ filter: /\.js$/ }, (args) => {
            const abs = path.resolve(args.path);
            const absCmp = normCmp(abs);
            if (!absCmp.startsWith(uiPrefixCmp)) return null;
            let contents = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
            if (absCmp === bootCmp && cssBundleName) {
              if (cssConstMatch) {
                contents = contents.replace(cssConstRe, "$1['" + cssBundleName + "']");
              } else {
                contents = contents.replace(
                  cssLegacyRe,
                  "await Promise.all(['" + cssBundleName + "'].map(addStyle))"
                );
              }
            }
            if (contents.includes('import.meta.url')) {
              const relFromUi = path.relative(uiDirResolved, abs).split(path.sep).join('/');
              contents = contents.replace(
                /\bimport\.meta\.url\b/g,
                '(new URL(' + JSON.stringify('./' + relFromUi) + ', import.meta.url).href)'
              );
            }
            return { contents, loader: 'js' };
          });
        }
      }
    ]
  });

  const outFile = buildRes.outputFiles && buildRes.outputFiles[0];
  if (!outFile) throw new Error('esbuild produced no output for ui/boot.js');
  const jsCode = outFile.text;
  const jsHash = crypto.createHash('sha256').update(jsCode).digest('hex').slice(0, 8);
  const jsBundleName = 'boot.' + jsHash + '.js';
  fs.writeFileSync(path.join(uiDir, jsBundleName), jsCode, 'utf8');
  const jsMinBytes = Buffer.byteLength(jsCode, 'utf8');

  const updatedHtml = htmlText
    .replace(/import\((['"])\.\/ui\/boot\.js\1\)/, "import('./ui/" + jsBundleName + "')")
    .replace(/(\bbootEntry\s*=\s*)(['"])\.\/ui\/boot\.js\2/, "$1'./ui/" + jsBundleName + "'");
  if (/\.\/ui\/boot\.js\b/.test(htmlText) && !updatedHtml.includes('./ui/' + jsBundleName)) {
    throw new Error('failed to rewrite ./ui/boot.js entry in index.html');
  }
  if (cssFileCount === 0) {
    throw new Error('failed to locate CSS list in ui/boot.js for Pages bundling');
  }
  console.log(
    '[bundle-pages] newui PASS · cssFiles=' + cssFileCount
    + ' uiCssKB=' + (cssMinBytes / 1024).toFixed(1)
    + ' uiJsKB=' + (jsMinBytes / 1024).toFixed(1)
    + ' boot=ui/' + jsBundleName
  );
  return updatedHtml;
}

(async () => {
  finalHtml = await bundleNewUi(targetRoot, finalHtml);
  fs.writeFileSync(indexPath, finalHtml, 'utf8');
  console.log(
    '[bundle-pages] PASS · bundles=' + bundleIdx
    + ' mergedScripts=' + mergedScripts
    + ' rawMB=' + (rawBytes / 1048576).toFixed(2)
    + ' minMB=' + (minBytes / 1048576).toFixed(2)
  );
})().catch((err) => {
  console.error('[bundle-pages] FAIL', err);
  process.exit(1);
});
