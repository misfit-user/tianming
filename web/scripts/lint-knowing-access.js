#!/usr/bin/env node
// scripts/lint-knowing-access.js — 三层所知「一个读法」棘轮守卫（推演两分·消1，6.4 / 5.12）
//
// 纪律：
//   1. 演员拼提示词的模块里不许直接读 GM，只许经 TM.Knowing、TM.Person、getMemoryContext（零容忍）。
//   2. tm-knowing.js 自身绝不读取演员交接（handoff/actorHandoff）、常例（standingRules）、扮演想法（actingThought）或 GM.actors。
//   3. 除唯一写主 tm-knowing.js、存读 tm-save-lifecycle.js、全知裁判防泄/查工具（tm-referee-casebook.js、tm-referee-read-tools.js）外，
//      任何运行时文件不得绕过 TM.Knowing 直接触碰 GM.news 或 GM.knows（零容忍）。
//   4. 现存人物提示词拼装文件直接读 GM 的行数纳入棘轮基线（scripts/arch-baselines/knowing-access.json），
//      只许降不许升；后续演3/演5 逐块迁移到 TM.Knowing.of 后跑 --update 收紧基线。
//
// 用法：
//   node scripts/lint-knowing-access.js            # 对比基线
//   node scripts/lint-knowing-access.js --update   # 重写基线

'use strict';

const fs = require('fs');
const path = require('path');
const lib = require('./lib-arch-guard.js');

const WEB = path.resolve(__dirname, '..');
const BASELINE_FILE = path.join(lib.BASELINE_DIR, 'knowing-access.json');
const UPDATE = process.argv.includes('--update');

const STRICT_ACTOR_PROMPT_RE = /^tm-actors?-(?:prompt|context|brief)/i;
const DIRECT_NEWS_KNOWS_EXEMPT = new Set([
  'tm-knowing.js',
  'tm-save-lifecycle.js',
  'tm-referee-casebook.js',
  'tm-referee-read-tools.js'
]);
const TRACKED_PERSON_PROMPT_FILES = new Set([
  'tm-wendui.js',
  'tm-wendui-persona-views.js',
  'tm-chaoyi.js',
  'tm-chaoyi-changchao.js',
  'tm-chaoyi-tinyi.js',
  'tm-chaoyi-yuqian.js',
  'tm-tinyi-v3-persona.js',
  'tm-memorials.js',
  'tm-hongyan-office.js',
  'tm-npc-decision-ai-driven.js',
  'tm-faction-npc-llm-decision.js',
  'tm-faction-npc-llm-enrich.js'
]);

const GM_READ_RE = /(?<![\w$.])(?:(?:window|global|globalThis|root)\.)?GM\b|\bgetGame\s*\(/;
const DIRECT_LEDGER_RE = /(?<![\w$.])(?:(?:window|global|globalThis|root)\.)?GM\.(?:news|knows)\b/;
const GM_ALIAS_DECL_RE = /\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:(?:(?:window|global|globalThis|root)\.)?GM\b(?!\s*[.\[])|getGame\s*\()/g;
const FORBIDDEN_KNOWING_INTERNAL_RE = /\.actors\b|\bstandingRules\b|\bactingThought\b|\bactorHandoff\b|\bactorLogs\b/;
const RESERVED_ALIAS = new Set(['GM', 'P', 'TM', 'window', 'global', 'globalThis', 'root', 'self', 'this']);

function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scanText(text) {
  const lines = String(text || '').split(/\r?\n/);
  const gmAliases = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (lib.isCommentLine(raw)) continue;
    const code = lib.stripLineComment(raw);
    let m;
    GM_ALIAS_DECL_RE.lastIndex = 0;
    while ((m = GM_ALIAS_DECL_RE.exec(code))) {
      if (!RESERVED_ALIAS.has(m[1]) && gmAliases.indexOf(m[1]) < 0) gmAliases.push(m[1]);
    }
  }
  const aliasLedgerRe = gmAliases.length
    ? new RegExp('(?<![\\w$.])(?:' + gmAliases.map(escRe).join('|') + ')\\.(?:news|knows)\\b')
    : null;

  let gmReads = 0;
  let directLedger = [];
  let forbiddenInternal = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (lib.isCommentLine(raw)) continue;
    const okMark = raw.indexOf('knowing-ok') !== -1;
    const code = lib.stripLineComment(raw);
    if (!okMark && GM_READ_RE.test(code)) gmReads++;
    if (!okMark && (DIRECT_LEDGER_RE.test(code) || (aliasLedgerRe && aliasLedgerRe.test(code)))) directLedger.push(i + 1);
    if (FORBIDDEN_KNOWING_INTERNAL_RE.test(code)) forbiddenInternal.push(i + 1);
  }
  return { gmReads, directLedger, forbiddenInternal };
}

function scanLines(abs) {
  return scanText(fs.readFileSync(abs, 'utf8'));
}

function checkFileContent(srcName, text) {
  const res = scanText(text);
  const errs = [];
  if (srcName === 'tm-knowing.js' && res.forbiddenInternal.length) {
    errs.push(
      'tm-knowing.js 禁止读取演员交接/常例/扮演想法/GM.actors（5.12 & 6.4），命中行：' +
      res.forbiddenInternal.join(', ')
    );
  }
  if (STRICT_ACTOR_PROMPT_RE.test(srcName) && res.gmReads > 0) {
    errs.push(
      srcName + ' 属演员提示词模块，禁止直接读 GM（当前 ' + res.gmReads + ' 行）；请改走 TM.Knowing.of / TM.Person / getMemoryContext'
    );
  }
  if (!DIRECT_NEWS_KNOWS_EXEMPT.has(srcName) && res.directLedger.length) {
    errs.push(
      srcName + ' 绕过 TM.Knowing 直接访问 GM.news / GM.knows（行 ' + res.directLedger.slice(0, 6).join(', ') + '）'
    );
  }
  return { ok: errs.length === 0, violations: errs, stats: res };
}

module.exports = { scanText, checkFileContent };

if (require.main === module) {
  const runtimeFiles = lib.runtimeCodeFiles(path.join(WEB, 'index.html'));
  const currentTracked = {};
  const violations = [];

  for (const file of runtimeFiles) {
    const checked = checkFileContent(file.src, fs.readFileSync(file.abs, 'utf8'));
    if (!checked.ok) violations.push(...checked.violations);
    if (TRACKED_PERSON_PROMPT_FILES.has(file.src) && checked.stats.gmReads > 0) {
      currentTracked[file.src] = checked.stats.gmReads;
    }
  }

  const totalTracked = Object.keys(currentTracked).reduce((s, k) => s + currentTracked[k], 0);
  console.log(
    '[lint-knowing-access] 运行时代码 ' + runtimeFiles.length + ' 文件 · 受盯人物提示词文件直读 GM ' +
    totalTracked + ' 行 / ' + Object.keys(currentTracked).length + ' 文件'
  );

  if (UPDATE) {
    if (violations.length) {
      console.error('[lint-knowing-access] FAIL — 存在硬红线违例，拒绝更新基线：');
      violations.forEach((v) => console.error('  ' + v));
      process.exit(1);
    }
    lib.saveJSON(BASELINE_FILE, {
      generatedAt: new Date().toISOString(),
      note: '现存人物请求/提示词模块直接读 GM 的行数棘轮（只降不升）；未来演员提示词模块（tm-actor*-prompt/context/brief*）零容忍直读 GM，且非豁免文件零容忍直碰 GM.news/GM.knows。',
      files: currentTracked
    });
    console.log('[lint-knowing-access] 基线已重写 → ' + lib.rel(BASELINE_FILE));
    process.exit(0);
  }

  const baseline = lib.loadJSON(BASELINE_FILE, null);
  if (!baseline || !baseline.files) {
    console.error('[lint-knowing-access] FAIL — 缺少基线 ' + lib.rel(BASELINE_FILE) + '（首次请跑 --update）');
    process.exit(1);
  }

  const repaid = [];
  Object.keys(currentTracked).forEach((src) => {
    const was = baseline.files[src] || 0;
    if (currentTracked[src] > was) {
      violations.push(src + '：直接读 GM 行数超基线 ' + was + ' → ' + currentTracked[src] + '（+' + (currentTracked[src] - was) + '）');
    }
  });
  Object.keys(baseline.files).forEach((src) => {
    if ((currentTracked[src] || 0) < baseline.files[src]) repaid.push(src);
  });

  if (violations.length) {
    console.error('\n[lint-knowing-access] FAIL — ' + violations.length + ' 处违例（三层所知一个读法）：');
    violations.forEach((v) => console.error('  ' + v));
    console.error('\n处置：① 改走 TM.Knowing.of / TM.Person / getMemoryContext ② 非提示词用途确须豁免 → 该行加 // knowing-ok 注释。');
    process.exit(1);
  }

  console.log('[lint-knowing-access] PASS' + (repaid.length ? '（' + repaid.length + ' 个文件已还账，可跑 --update 收紧基线）' : ''));
}
