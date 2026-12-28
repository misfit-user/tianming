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

let acorn = null;
try {
  acorn = require('acorn');
} catch (_acornErr) {
  acorn = null;
}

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

const GLOBAL_ROOTS = new Set(['window', 'global', 'globalThis', 'root']);
const LEDGER_KEYS = new Set(['news', 'knows']);
const FORBIDDEN_INTERNAL_KEYS = new Set(['actors', 'standingRules', 'actingThought', 'actorHandoff', 'actorLogs']);
const FORBIDDEN_BARE_IDS = new Set(['standingRules', 'actingThought', 'actorHandoff', 'actorLogs']);
const RESERVED_ALIAS = new Set(['GM', 'P', 'TM', 'window', 'global', 'globalThis', 'root', 'self', 'this']);

const GM_READ_RE = /(?<![\w$.])(?:(?:window|global|globalThis|root)\s*(?:\?\.)?\s*(?:\.\s*GM\b|\[\s*['"`]GM['"`]\s*\])|GM\b)|\bgetGame\s*(?:\?\.)?\s*\(/;
const DIRECT_LEDGER_PROP_SRC = '(?:(?:\\?\\.)?\\s*\\.\\s*(?:news|knows)\\b|(?:\\?\\.)?\\s*\\[\\s*[\'"`](?:news|knows)[\'"`]\\s*\\])';
const DIRECT_LEDGER_RE = new RegExp('(?<![\\w$.])(?:(?:window|global|globalThis|root)\\s*(?:\\?\\.)?\\s*(?:\\.\\s*GM|\\[\\s*[\'"`]GM[\'"`]\\s*\\])|GM|getGame\\s*(?:\\?\\.)?\\s*\\([^)]*\\))\\s*' + DIRECT_LEDGER_PROP_SRC);
const DIRECT_LEDGER_DESTRUCT_RE = /\{[^}]*(?:\b(?:news|knows)\b|['"`](?:news|knows)['"`])[^}]*\}\s*=\s*(?:(?:window|global|globalThis|root)\s*(?:\?\.)?\s*(?:\.\s*GM\b|\[\s*['"`]GM['"`]\s*\])|GM\b|getGame\s*(?:\?\.)?\s*\()/;
const GM_ALIAS_DECL_RE = /\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:(?:(?:window|global|globalThis|root)\s*(?:\?\.)?\s*(?:\.\s*GM\b|\[\s*['"`]GM['"`]\s*\]))|GM\b(?!\s*(?:\?\.)?[.\[])|getGame\s*(?:\?\.)?\s*\()/g;
const FORBIDDEN_KNOWING_INTERNAL_RE = /(?:(?:\?\.)?\s*\.\s*actors\b|(?:\?\.)?\s*\[\s*['"`](?:actors|standingRules|actingThought|actorHandoff|actorLogs)['"`]\s*\]|\b(?:standingRules|actingThought|actorHandoff|actorLogs)\b|\{[^}]*\bactors\b[^}]*\}\s*=)/;

function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseAst(text) {
  if (!acorn) return null;
  const opts = {
    ecmaVersion: 'latest',
    locations: true,
    allowHashBang: true,
    allowReturnOutsideFunction: true,
    allowAwaitOutsideFunction: true
  };
  try {
    return acorn.parse(text, Object.assign({ sourceType: 'script' }, opts));
  } catch (_e1) {
    try {
      return acorn.parse(text, Object.assign({ sourceType: 'module' }, opts));
    } catch (_e2) {
      return null;
    }
  }
}

function walkAst(node, visit, parent) {
  if (!node || typeof node !== 'object') return;
  visit(node, parent || null);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'range') continue;
    const child = node[key];
    if (Array.isArray(child)) {
      for (let i = 0; i < child.length; i++) {
        if (child[i] && typeof child[i].type === 'string') walkAst(child[i], visit, node);
      }
    } else if (child && typeof child.type === 'string') {
      walkAst(child, visit, node);
    }
  }
}

function unwrapExpr(node) {
  let cur = node;
  while (cur) {
    if (cur.type === 'ChainExpression' || cur.type === 'ParenthesizedExpression') cur = cur.expression;
    else if (cur.type === 'TSAsExpression' || cur.type === 'TSTypeAssertion') cur = cur.expression;
    else break;
  }
  return cur;
}

function staticStringValue(node, stringConsts) {
  const n = unwrapExpr(node);
  if (!n) return null;
  if (n.type === 'Literal' && typeof n.value === 'string') return n.value;
  if (n.type === 'TemplateLiteral' && n.expressions.length === 0 && n.quasis.length === 1) {
    return n.quasis[0].value.cooked != null ? n.quasis[0].value.cooked : n.quasis[0].value.raw;
  }
  if (n.type === 'Identifier' && stringConsts && Object.prototype.hasOwnProperty.call(stringConsts, n.name)) {
    return stringConsts[n.name];
  }
  return null;
}

function memberKeyName(memberNode, stringConsts) {
  if (!memberNode || memberNode.type !== 'MemberExpression') return null;
  if (!memberNode.computed) {
    return memberNode.property && memberNode.property.type === 'Identifier' ? memberNode.property.name : null;
  }
  return staticStringValue(memberNode.property, stringConsts);
}

function propKeyName(propNode, stringConsts) {
  if (!propNode || propNode.type !== 'Property') return null;
  if (!propNode.computed) {
    if (propNode.key.type === 'Identifier') return propNode.key.name;
    if (propNode.key.type === 'Literal' && typeof propNode.key.value === 'string') return propNode.key.value;
    return null;
  }
  return staticStringValue(propNode.key, stringConsts);
}

function isGlobalRootExpr(node) {
  const n = unwrapExpr(node);
  return !!(n && n.type === 'Identifier' && GLOBAL_ROOTS.has(n.name));
}

function isDirectGmExpr(node, gmAliases, stringConsts) {
  const n = unwrapExpr(node);
  if (!n) return false;
  if (n.type === 'Identifier') {
    return n.name === 'GM' || !!(gmAliases && gmAliases.has(n.name));
  }
  if (n.type === 'MemberExpression') {
    const key = memberKeyName(n, stringConsts);
    return key === 'GM' && isGlobalRootExpr(n.object);
  }
  if (n.type === 'CallExpression') {
    const callee = unwrapExpr(n.callee);
    if (callee && callee.type === 'Identifier' && callee.name === 'getGame') return true;
    if (callee && callee.type === 'MemberExpression' && memberKeyName(callee, stringConsts) === 'getGame' && isGlobalRootExpr(callee.object)) {
      return true;
    }
  }
  return false;
}

function scanTextRegex(lines) {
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
    ? new RegExp('(?<![\\w$.])(?:' + gmAliases.map(escRe).join('|') + ')\\s*' + DIRECT_LEDGER_PROP_SRC)
    : null;
  const aliasDestructRe = gmAliases.length
    ? new RegExp('\\{[^}]*(?:\\b(?:news|knows)\\b|[\'"`](?:news|knows)[\'"`])[^}]*\\}\\s*=\\s*(?:' + gmAliases.map(escRe).join('|') + ')\\b')
    : null;

  let gmReads = 0;
  const directLedger = [];
  const forbiddenInternal = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (lib.isCommentLine(raw)) continue;
    const okMark = raw.indexOf('knowing-ok') !== -1;
    const code = lib.stripLineComment(raw);
    if (!okMark && GM_READ_RE.test(code)) gmReads++;
    if (!okMark && (DIRECT_LEDGER_RE.test(code) || DIRECT_LEDGER_DESTRUCT_RE.test(code) ||
        (aliasLedgerRe && aliasLedgerRe.test(code)) || (aliasDestructRe && aliasDestructRe.test(code)))) {
      directLedger.push(i + 1);
    }
    if (FORBIDDEN_KNOWING_INTERNAL_RE.test(code)) forbiddenInternal.push(i + 1);
  }
  return { gmReads, directLedger, forbiddenInternal };
}

function scanText(text) {
  const src = String(text || '');
  const lines = src.split(/\r?\n/);
  const okLines = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].indexOf('knowing-ok') !== -1) okLines.add(i + 1);
  }

  const ast = parseAst(src);
  if (!ast) return scanTextRegex(lines);

  // 第 1 遍：采集简单静态字符串常量（如 const k = 'news'）与指向 GM 的局部变量别名（含解构、可选链、括号访问）
  const stringConsts = Object.create(null);
  const gmAliases = new Set();
  walkAst(ast, (node) => {
    if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier' && node.init) {
      const sv = staticStringValue(node.init, null);
      if (sv != null && !Object.prototype.hasOwnProperty.call(stringConsts, node.id.name)) {
        stringConsts[node.id.name] = sv;
      }
    }
  });
  // 两轮不动点展开别名链（如 const a = window['GM']; const b = a;）
  for (let pass = 0; pass < 3; pass++) {
    let added = false;
    walkAst(ast, (node) => {
      if (node.type === 'VariableDeclarator' && node.init) {
        if (node.id && node.id.type === 'Identifier' && isDirectGmExpr(node.init, gmAliases, stringConsts)) {
          if (!RESERVED_ALIAS.has(node.id.name) && !gmAliases.has(node.id.name)) {
            gmAliases.add(node.id.name);
            added = true;
          }
        } else if (node.id && node.id.type === 'ObjectPattern' && isGlobalRootExpr(node.init)) {
          node.id.properties.forEach((p) => {
            if (p.type === 'Property' && propKeyName(p, stringConsts) === 'GM' && p.value && p.value.type === 'Identifier') {
              if (!RESERVED_ALIAS.has(p.value.name) && !gmAliases.has(p.value.name)) {
                gmAliases.add(p.value.name);
                added = true;
              }
            }
          });
        }
      } else if (node.type === 'AssignmentExpression' && node.operator === '=') {
        if (node.left && node.left.type === 'Identifier' && isDirectGmExpr(node.right, gmAliases, stringConsts)) {
          if (!RESERVED_ALIAS.has(node.left.name) && !gmAliases.has(node.left.name)) {
            gmAliases.add(node.left.name);
            added = true;
          }
        }
      }
    });
    if (!added) break;
  }

  // 第 2 遍：按 AST 精准检测直接读 GM、绕过 TM.Knowing 读 GM.news/knows、以及 tm-knowing 内部禁区
  const gmReadLineSet = new Set();
  const directLedgerSet = new Set();
  const forbiddenInternalSet = new Set();

  // 保持行级 GM_READ_RE 计数兼容既有棘轮基线，同时叠加 AST 捕获的括号/解构/可选链 GM 读取
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (lib.isCommentLine(raw) || okLines.has(i + 1)) continue;
    if (GM_READ_RE.test(lib.stripLineComment(raw))) gmReadLineSet.add(i + 1);
  }

  function recordObjectPatternKeys(pat, sourceExpr, line) {
    if (!pat || pat.type !== 'ObjectPattern') return;
    const srcIsGlobal = isGlobalRootExpr(sourceExpr);
    const srcIsGm = isDirectGmExpr(sourceExpr, gmAliases, stringConsts);
    pat.properties.forEach((p) => {
      if (p.type !== 'Property') return;
      const k = propKeyName(p, stringConsts);
      const pLine = (p.loc && p.loc.start && p.loc.start.line) || line;
      if (srcIsGlobal && k === 'GM' && !okLines.has(pLine)) {
        gmReadLineSet.add(pLine);
        if (p.value && p.value.type === 'ObjectPattern') {
          recordObjectPatternKeys(p.value, { type: 'Identifier', name: 'GM' }, pLine);
        }
      }
      if (srcIsGm && k && LEDGER_KEYS.has(k) && !okLines.has(pLine)) directLedgerSet.add(pLine);
      if (k && FORBIDDEN_INTERNAL_KEYS.has(k)) forbiddenInternalSet.add(pLine);
    });
  }

  walkAst(ast, (node, parent) => {
    const line = node.loc && node.loc.start ? node.loc.start.line : 0;
    if (!line) return;

    // 1. 成员访问（含点号、括号、模板字面量、可选链、静态常量键）
    if (node.type === 'MemberExpression') {
      const k = memberKeyName(node, stringConsts);
      if (k === 'GM' && isGlobalRootExpr(node.object) && !okLines.has(line)) {
        gmReadLineSet.add(line);
      }
      if (k && LEDGER_KEYS.has(k) && isDirectGmExpr(node.object, gmAliases, stringConsts) && !okLines.has(line)) {
        directLedgerSet.add(line);
      }
      if (k && FORBIDDEN_INTERNAL_KEYS.has(k)) {
        forbiddenInternalSet.add(line);
      }
      return;
    }

    // 2. 解构声明 / 解构赋值（含 const { news } = GM / const { ['knows']: k } = g / ({ actors } = row) / const { GM } = window）
    if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'ObjectPattern') {
      recordObjectPatternKeys(node.id, node.init, line);
      return;
    }
    if (node.type === 'AssignmentExpression' && node.left && node.left.type === 'ObjectPattern') {
      recordObjectPatternKeys(node.left, node.right, line);
      return;
    }

    // 3. 参数解构（如 function f({ standingRules }) {} 或 ({ actors }) => ...）
    if (node.type === 'ObjectPattern' && parent &&
        (parent.type === 'FunctionDeclaration' || parent.type === 'FunctionExpression' || parent.type === 'ArrowFunctionExpression')) {
      recordObjectPatternKeys(node, null, line);
      return;
    }

    // 4. 裸标识符引用（standingRules / actingThought / actorHandoff / actorLogs）
    if (node.type === 'Identifier' && FORBIDDEN_BARE_IDS.has(node.name)) {
      const isNonComputedPropKey = parent && parent.type === 'Property' && parent.key === node && !parent.computed;
      const isNonComputedMemberProp = parent && parent.type === 'MemberExpression' && parent.property === node && !parent.computed;
      if (!isNonComputedPropKey && !isNonComputedMemberProp) {
        forbiddenInternalSet.add(line);
      }
    }
  });

  return {
    gmReads: gmReadLineSet.size,
    directLedger: Array.from(directLedgerSet).sort((a, b) => a - b),
    forbiddenInternal: Array.from(forbiddenInternalSet).sort((a, b) => a - b)
  };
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
