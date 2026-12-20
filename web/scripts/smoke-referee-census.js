#!/usr/bin/env node
// scripts/smoke-referee-census.js — 普查表成测试（推演两分·推2b-1）
//
// AI 推演输出的每个字段，到了裁判那边都要有去处（规划稿第三章「盖全」：普查表每个字段都有去处，才翻缺省）。
// 普查表在 scripts/lib/referee-census.js。这支把它对着这几样真东西核：
//   · 过回合回写实际按名读了哪些键：把游戏页的脚本全装进 vm（同 headless-smoke），跑真的 writeBack 两遍——
//     主推演输出一份空的、一份写回金样的夹具——输出对象挂探针记下来（整份克隆不算按名读）；
//   · 推演阶段（runMain）实际按名读了哪些键：借 runmain 金样的罐装世界、上下文、调用桩跑一遍真的推演阶段，
//     主推演和并进来的三支专项（sc1b 书信、sc1c 势力、sc1d 成史）的解析结果挂探针（12-07 补）；
//   · post-ai-edict 实际交时间线落账的字段（主名和旧名都实跑一遍）；
//   · 字段登记表 TM_AI_SCHEMA.listFields()；
//   · 模型被要求出的字段：严格模式的三份字段表和主推演分档字段（12-07 补）；
//   · 登记了的写口 TM.Referee.Writes.kinds()。
// 回写、推演阶段多读一个键，登记表、字段表多一个字段，写口多登记一个，普查表没跟上就红；表里留着没人认的，也红。
// 「回写不读」的说明（why）只看回写：推演阶段会把几样重字段逐个数一遍看空不空，那不算有人落。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ROWS, WRITE_GROUPS, OTHER } = require('./lib/referee-census');
const golden = require('./verify-writeback-golden');
const runmain = require('./verify-runmain-golden');

const WEB = path.resolve(__dirname, '..');
const HEADLESS = path.join(__dirname, 'headless-smoke.js');
// 推演阶段里要挂探针的几支：主推演，和并进主推演的书信、势力、成史三支专项
const WATCHED_CALLS = ['sc1', 'sc1b', 'sc1c', 'sc1d'];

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

// 探针：按名读一次记一次。下划线开头的是管线自己打的标记（如 _sc1dSeedFallback），不是模型出的字段，不记
// 逐键枚举（Object.keys、for-in、展开）会把每个键都碰一遍，分不清按名读了哪些——碰上就记下在哪，main 里报红
const ENUMERATED = [];
function makeWatch(seen) {
  const note = (k) => { if (typeof k === 'string' && k.charAt(0) !== '_') seen.add(k); };
  return (o) => new Proxy(o, {
    // 整份克隆（JSON.stringify）直接交出原物，不逐键过探针——那不是按名读
    get(t, k) { if (k === 'toJSON') return function () { return t; }; note(k); return t[k]; },
    has(t, k) { note(k); return k in t; },
    getOwnPropertyDescriptor(t, k) { note(k); return Object.getOwnPropertyDescriptor(t, k); },
    ownKeys(t) {
      ENUMERATED.push(String(new Error().stack).split('\n').slice(2, 4).map((s) => s.trim()).join(' ← '));
      return Reflect.ownKeys(t);
    }
  });
}

// 跑一遍真回写，回它按名读了主推演输出的哪些键
async function readsOf(sc1) {
  const sandbox = boot();
  const seen = new Set();
  const watch = makeWatch(seen);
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

// 跑一遍真的推演阶段（runmain 金样那套罐装世界、上下文、调用桩），回它按名读了哪几支的解析结果里哪些键
async function aiPhaseReads() {
  const sandbox = boot();
  const per = {};
  WATCHED_CALLS.forEach((id) => { per[id] = new Set(); });
  const ns = sandbox.TM.Endturn.AI.subcalls;
  runmain.setupCannedWorld(sandbox);
  // 输出校验器拿 Object.keys 逐键看类型，结果推演阶段不用，只记日志；逐键看不算按名读，用它自带的开关关掉
  sandbox.TM_VALIDATOR_OFF = true;
  const calls = [];
  runmain.installCallStub(ns, runmain.makeCallStub(calls, function (id, parsed) {
    return per[id] ? makeWatch(per[id])(parsed) : parsed;
  }));
  const ctx = runmain.makeCtx();
  await ns.runMain(ctx, async function () {});
  const seen = new Set();
  WATCHED_CALLS.forEach((id) => per[id].forEach((k) => seen.add(k)));
  return { seen, per, calls: calls.map((c) => c.id), errors: ctx.meta.errors };
}

// 不从测试样本写死读名：让既有 post-ai-edict 实际读取输出并排下两条普通期限。
async function postTimelineReads(sandbox) {
  const step = sandbox.TM.Endturn.PipelineSteps.list.find((s) => s.name === 'post-ai-edict');
  if (!step) throw new Error('未来排期的 post-ai-edict 未装上');
  const seen = new Set(), watch = makeWatch(seen);
  for (const [key, bucket] of [['timeline_schedules', 'sc1'], ['scheduled_events', 'aiResult']]) {
    const id = 'census-probe-' + key;
    const ctx = {
      meta: { clockDriven: true },
      input: { edictActions: null, tyrantActivities: [] },
      results: { sc1: {}, aiResult: {} }
    };
    ctx.results[bucket] = watch({ [key]: [{ id, afterDays: 2, kind: 'deadline', title: '未来排期普查' }] });
    await step.fn(ctx);
    const landed = (ctx.results.timelineDirectives && ctx.results.timelineDirectives.applied || [])
      .some((r) => r.id === id);
    if (!landed || !seen.has(key)) throw new Error('时间线管线未实读并落下 ' + key);
  }
  return seen;
}

// 模型被要求出的字段：严格模式的三份字段表（主推演、书信、势力），主推演分档字段
function askedOf(sandbox) {
  const ns = sandbox.TM.Endturn.AI.subcalls;
  const asked = new Set();
  [ns._buildSc1JsonSchema, ns._buildSc1bJsonSchema, ns._buildSc1cJsonSchema].forEach(function (build) {
    Object.keys(build().schema.properties).forEach((k) => asked.add(k));
  });
  Object.keys(ns.SC1_SCHEMA_TIERS).forEach(function (tier) {
    ns.SC1_SCHEMA_TIERS[tier].forEach((k) => asked.add(k));
  });
  return asked;
}

// 普查表对这几样真东西，回所有对不上的
function audit(rows, src) {
  const { reads, aiReads, schema, asked, kinds } = src;
  const problems = [];
  const census = new Map();
  rows.forEach(function (row) {
    const field = row[0], to = row[1], extra = row[2] || {};
    if (census.has(field)) problems.push(field + '：普查表里写了两行');
    census.set(field, Object.assign({ to: to }, extra));
  });
  const all = new Set([...schema, ...asked, ...reads, ...aiReads]);
  const whence = (f) => reads.has(f) ? '过回合回写读它' : aiReads.has(f) ? '推演阶段读它'
    : schema.has(f) ? '字段登记表里有' : '模型被要求出它（严格模式的字段表或主推演分档）';
  [...all].sort().forEach(function (f) {
    if (!census.has(f)) problems.push(f + '：' + whence(f) + '，普查表里没有——加一行写明去处');
  });
  for (const [f, e] of census) {
    if (!all.has(f)) problems.push(f + '：回写、推演阶段都不读，登记表、字段表里也没有了——从普查表删掉');
    if (!WRITE_GROUPS.includes(e.to) && !OTHER.includes(e.to) && e.to !== '别名' && e.to !== '不要了') problems.push(f + '：去处「' + e.to + '」不在规定的那几样里');
    if (e.to === '别名') {
      const target = census.get(e.of);
      if (!target) problems.push(f + '：别名指向的「' + e.of + '」普查表里没有');
      else if (target.to === '别名') problems.push(f + '：别名指向的「' + e.of + '」自己也是别名，指到正名');
    } else if (e.of) problems.push(f + '：只有别名才写 of');
    if (e.to === '不要了') {
      if (!e.why) problems.push(f + '：标了不要了，写明为什么（why）');
      if (reads.has(f)) problems.push(f + '：标了不要了，过回合回写却读它');
      if (aiReads.has(f)) problems.push(f + '：标了不要了，推演阶段却读它');
    }
    if ((schema.has(f) || asked.has(f)) && !reads.has(f) && !e.why) {
      problems.push(f + '：' + (schema.has(f) ? '字段登记表里有' : '模型被要求出') + '、过回合回写不读——写明为什么（why）');
    }
    if (reads.has(f) && e.why && e.to !== '不要了') problems.push(f + '：过回合回写现在读它了，「回写不读」的说明（why）该删了');
    const listedKinds = Array.isArray(e.kind) ? e.kind : (e.kind ? [e.kind] : []);
    if (listedKinds.length) {
      listedKinds.forEach(function (name) {
        const k = kinds.find((x) => x.name === name);
        if (!k) problems.push(f + '：标的写口「' + name + '」没有登记');
        else if (k.field !== f) problems.push(f + '：写口「' + name + '」折成的是 ' + k.field + '，不是这个字段');
      });
      if (!WRITE_GROUPS.includes(e.to)) problems.push(f + '：有写口的字段，去处要是写口那一组');
    }
  }
  kinds.forEach(function (k) {
    const e = census.get(k.field);
    const listed = e ? (Array.isArray(e.kind) ? e.kind : (e.kind ? [e.kind] : [])) : [];
    if (!e) problems.push('写口「' + k.name + '」折成的 ' + k.field + '，普查表里没有');
    else if (!listed.includes(k.name)) problems.push(k.field + '：已经有写口「' + k.name + '」了，这一行标上 kind');
  });
  return { problems, census };
}

(async function main() {
  const empty = await readsOf({});
  const fixture = await readsOf(golden.makeP1());
  const reads = new Set([...empty.seen, ...fixture.seen]);
  const ai = await aiPhaseReads();
  const sandbox = fixture.sandbox;
  const postTimeline = await postTimelineReads(sandbox);
  postTimeline.forEach((k) => reads.add(k));
  const schema = new Set(sandbox.TM_AI_SCHEMA.listFields());
  const asked = askedOf(sandbox);
  const kinds = sandbox.TM.Referee.Writes.kinds();

  // 探针本身得真起了作用：两遍回写都读到了主推演最常用的那几样；推演阶段四支都调了、各自的输出都有人读；
  // 登记表、字段表、写口都在；没人对这几份输出逐键枚举
  if (ENUMERATED.length) {
    throw new Error('回写或推演阶段对模型的输出逐键枚举了，普查分不清按名读了哪些（' + [...new Set(ENUMERATED)].join('；') +
      '）。这处若只是校验、克隆，照推演阶段关输出校验器那样在探针外放行；若是真按字段落账，改成按名读');
  }
  ['shizhengji', 'char_updates', 'character_deaths', 'fiscal_adjustments', 'office_changes'].forEach(function (k) {
    if (!empty.seen.has(k) || !fixture.seen.has(k)) throw new Error('探针没记到回写读 ' + k + '，回写多半没跑完');
  });
  WATCHED_CALLS.forEach(function (id) {
    if (!ai.calls.includes(id) || !ai.per[id].size) {
      throw new Error('推演阶段没调 ' + id + '、或没读它的输出，推演阶段多半没跑完' + (ai.errors.length ? '：' + JSON.stringify(ai.errors).slice(0, 300) : ''));
    }
  });
  if (!ai.per.sc1.has('char_updates') || !ai.per.sc1d.has('shilu_text')) throw new Error('推演阶段没读主推演的 char_updates 或成史的 shilu_text，探针没挂上');
  ['turn_summary', 'cultural_works', 'faction_events', 'economic_advice'].forEach(function (k) {
    if (!asked.has(k)) throw new Error('模型被要求出的字段里没有 ' + k + '，严格模式字段表或分档没取全');
  });
  if (schema.size < 50) throw new Error('字段登记表只列出 ' + schema.size + ' 个字段，没装好');
  if (!kinds.length) throw new Error('一个写口都没登记，写口没装好');

  const { problems, census } = audit(ROWS, { reads, aiReads: ai.seen, schema, asked, kinds });
  if (problems.length) {
    console.error('FAIL 普查表跟回写、推演阶段、字段登记表、字段表、写口对不上（' + problems.length + ' 处）：');
    problems.forEach((p) => console.error('  - ' + p));
    process.exit(1);
  }
  const count = {};
  for (const e of census.values()) count[e.to] = (count[e.to] || 0) + 1;
  const withKind = [...census.values()].filter((e) => e.kind).length;
  const unread = [...census.entries()].filter(([f, e]) => (schema.has(f) || asked.has(f)) && !reads.has(f) && e.to !== '不要了').length;
  console.log('PASS 普查 ' + census.size + ' 个字段（回写/后置排期读 ' + reads.size + '、推演阶段读 ' + ai.seen.size + '、登记表 ' + schema.size +
    '、模型被要求出 ' + asked.size + '）：已有写口 ' + withKind +
    '；写口' + WRITE_GROUPS.filter((g) => count[g]).map((g) => g + ' ' + count[g]).join('、') +
    '；' + OTHER.map((g) => g + ' ' + (count[g] || 0)).join('、') + '；别名 ' + (count['别名'] || 0) + '；不要了 ' + (count['不要了'] || 0) +
    '；登记表有或模型被要求出、回写不读的 ' + unread + ' 个各写明了缘由');
  process.exit(0);
})().catch((err) => {
  console.error('FAIL ' + (err && err.stack || err));
  process.exit(1);
});
