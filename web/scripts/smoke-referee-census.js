#!/usr/bin/env node
// scripts/smoke-referee-census.js — 普查表成测试（推演两分·推2b-1）
//
// AI 推演输出的每个字段，到了裁判那边都要有去处（规划稿第三章「盖全」：普查表每个字段都有去处，才翻缺省）。
// 普查表在 scripts/lib/referee-census.js。这支把它对着三样真东西核：
//   · 过回合回写实际按名读了哪些键：把游戏页的脚本全装进 vm（同 headless-smoke），跑真的 writeBack 两遍——
//     主推演输出一份空的、一份写回金样的夹具——输出对象挂探针记下来（整份克隆不算按名读）；
//   · 字段登记表 TM_AI_SCHEMA.listFields()；
//   · 登记了的写口 TM.Referee.Writes.kinds()。
// 回写多读一个键、登记表多一个字段、写口多登记一个，普查表没跟上就红；表里留着没人认的，也红。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROWS, WRITE_GROUPS, OTHER } = require('./lib/referee-census');
const golden = require('./verify-writeback-golden');

const WEB = path.resolve(__dirname, '..');
const HEADLESS = path.join(__dirname, 'headless-smoke.js');

function loadHeadlessHelpers() {
  const source = fs.readFileSync(HEADLESS, 'utf8')
    .replace(/^#![^\n]*\n/, '')
    .replace(/\nmain\(\);\s*$/, '\nreturn { makeStubs, parseIndexHtmlScripts };');
  const factory = new Function('require', 'process', '__dirname', '__filename', 'module', 'exports', source);
  return factory(require, process, __dirname, HEADLESS, { exports: {} }, {});
}
const helpers = loadHeadlessHelpers();

// 游戏页的脚本按 index.html 的次序装起来（测试套件那支不装）
function boot() {
  const env = helpers.makeStubs();
  env.win.console = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const sandbox = vm.createContext(env.win);
  const scripts = helpers.parseIndexHtmlScripts({ includeLazyScenarios: false });
  const cutoff = scripts.findIndex((src) => path.basename(src) === 'tm-test-harness.js');
  const errors = [];
  for (const src of (cutoff >= 0 ? scripts.slice(0, cutoff) : scripts)) {
    const abs = path.join(WEB, src);
    if (!fs.existsSync(abs)) { errors.push(src + '：文件不在'); continue; }
    sandbox.document.currentScript = { src: 'http://127.0.0.1/' + String(src).replace(/\\/g, '/') };
    try { vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: src, timeout: 20000 }); }
    catch (e) { errors.push(src + '：' + (e && e.message)); }
    finally { sandbox.document.currentScript = null; }
  }
  if (errors.length) throw new Error('游戏页脚本没装全：\n  ' + errors.join('\n  '));
  vm.runInContext('Math.random = function () { return 0.42; };', sandbox);
  return sandbox;
}

// 跑一遍真回写，回它按名读了主推演输出的哪些键
async function readsOf(sc1) {
  const sandbox = boot();
  const seen = new Set();
  const note = (k) => { if (typeof k === 'string') seen.add(k); };
  const watch = (o) => new Proxy(o, {
    // 整份克隆（JSON.stringify）直接交出原物，不逐键过探针——那不是按名读
    get(t, k) { if (k === 'toJSON') return function () { return t; }; note(k); return t[k]; },
    has(t, k) { note(k); return k in t; },
    getOwnPropertyDescriptor(t, k) { note(k); return Object.getOwnPropertyDescriptor(t, k); }
  });
  sandbox.GM = Object.assign(golden.makeBaseGM(), { evtLog: [], rels: {} });
  vm.runInContext('if (typeof P === "undefined" || !P) P = {}; P.playerInfo = P.playerInfo || { characterName: "崇祯" }; GM = this.GM;', sandbox);
  // 严格预检原样放行（同写回金样）：普查要的是回写读哪些键，预检另有 smoke；预检交回的那份也挂探针，回写后半程读的是它
  sandbox.validateAIWriteBackBatch = function (batch) {
    return { ok: true, output: watch(JSON.parse(JSON.stringify(batch))), failures: [] };
  };
  const ctx = {
    input: {}, prompt: { sc: {} }, subcalls: {}, results: { sc1: watch(sc1) }, apply: {}, followup: {}, record: {},
    meta: { errors: [], warnings: [], timing: {}, retries: {} }
  };
  await sandbox.TM.Endturn.AI.apply.writeBack(ctx);
  return { seen, sandbox };
}

// 普查表对三样真东西，回所有对不上的
function audit(rows, reads, schema, kinds) {
  const problems = [];
  const census = new Map();
  rows.forEach(function (row) {
    const field = row[0], to = row[1], extra = row[2] || {};
    if (census.has(field)) problems.push(field + '：普查表里写了两行');
    census.set(field, Object.assign({ to: to }, extra));
  });
  const all = new Set([...schema, ...reads]);
  [...all].sort().forEach(function (f) {
    if (!census.has(f)) problems.push(f + '：' + (reads.has(f) ? '过回合回写读它' : '字段登记表里有') + '，普查表里没有——加一行写明去处');
  });
  for (const [f, e] of census) {
    if (!all.has(f)) problems.push(f + '：回写不读、登记表里也没有了——从普查表删掉');
    if (!WRITE_GROUPS.includes(e.to) && !OTHER.includes(e.to) && e.to !== '别名' && e.to !== '不要了') problems.push(f + '：去处「' + e.to + '」不在规定的那几样里');
    if (e.to === '别名') {
      const target = census.get(e.of);
      if (!target) problems.push(f + '：别名指向的「' + e.of + '」普查表里没有');
      else if (target.to === '别名') problems.push(f + '：别名指向的「' + e.of + '」自己也是别名，指到正名');
    } else if (e.of) problems.push(f + '：只有别名才写 of');
    if (e.to === '不要了') {
      if (!e.why) problems.push(f + '：标了不要了，写明为什么（why）');
      if (reads.has(f)) problems.push(f + '：标了不要了，过回合回写却读它');
    }
    if (schema.has(f) && !reads.has(f) && !e.why) problems.push(f + '：字段登记表里有、过回合回写不读——写明为什么（why）');
    if (reads.has(f) && e.why && e.to !== '不要了') problems.push(f + '：过回合回写现在读它了，「回写不读」的说明（why）该删了');
    if (e.kind) {
      const k = kinds.find((x) => x.name === e.kind);
      if (!k) problems.push(f + '：标的写口「' + e.kind + '」没有登记');
      else if (k.field !== f) problems.push(f + '：写口「' + e.kind + '」折成的是 ' + k.field + '，不是这个字段');
      if (!WRITE_GROUPS.includes(e.to)) problems.push(f + '：有写口的字段，去处要是写口那一组');
    }
  }
  kinds.forEach(function (k) {
    const e = census.get(k.field);
    if (!e) problems.push('写口「' + k.name + '」折成的 ' + k.field + '，普查表里没有');
    else if (e.kind !== k.name) problems.push(k.field + '：已经有写口「' + k.name + '」了，这一行标上 kind');
  });
  return { problems, census };
}

(async function main() {
  const empty = await readsOf({});
  const fixture = await readsOf(golden.makeP1());
  const reads = new Set([...empty.seen, ...fixture.seen]);
  const sandbox = fixture.sandbox;
  const schema = new Set(sandbox.TM_AI_SCHEMA.listFields());
  const kinds = sandbox.TM.Referee.Writes.kinds();

  // 探针本身得真起了作用：两遍都读到了主推演最常用的那几样，登记表、写口都在
  ['shizhengji', 'char_updates', 'character_deaths', 'fiscal_adjustments', 'office_changes'].forEach(function (k) {
    if (!empty.seen.has(k) || !fixture.seen.has(k)) throw new Error('探针没记到回写读 ' + k + '，回写多半没跑完');
  });
  if (schema.size < 50) throw new Error('字段登记表只列出 ' + schema.size + ' 个字段，没装好');
  if (!kinds.length) throw new Error('一个写口都没登记，写口没装好');

  const { problems, census } = audit(ROWS, reads, schema, kinds);
  if (problems.length) {
    console.error('FAIL 普查表跟回写、字段登记表、写口对不上（' + problems.length + ' 处）：');
    problems.forEach((p) => console.error('  - ' + p));
    process.exit(1);
  }
  const count = {};
  for (const e of census.values()) count[e.to] = (count[e.to] || 0) + 1;
  const withKind = [...census.values()].filter((e) => e.kind).length;
  const unread = [...census.entries()].filter(([f, e]) => schema.has(f) && !reads.has(f) && e.to !== '不要了').length;
  console.log('PASS 普查 ' + census.size + ' 个字段（回写读 ' + reads.size + '、登记表 ' + schema.size + '）：已有写口 ' + withKind +
    '；写口' + WRITE_GROUPS.filter((g) => count[g]).map((g) => g + ' ' + count[g]).join('、') +
    '；' + OTHER.map((g) => g + ' ' + (count[g] || 0)).join('、') + '；别名 ' + (count['别名'] || 0) + '；不要了 ' + (count['不要了'] || 0) +
    '；登记表有、回写不读的 ' + unread + ' 个各写明了缘由');
  process.exit(0);
})().catch((err) => {
  console.error('FAIL ' + (err && err.stack || err));
  process.exit(1);
});
