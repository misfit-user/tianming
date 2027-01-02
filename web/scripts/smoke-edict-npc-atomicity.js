#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const edictSource = fs.readFileSync(path.join(ROOT, 'tm-endturn-edict.js'), 'utf8');
const followupSource = fs.readFileSync(path.join(ROOT, 'tm-endturn-followup.js'), 'utf8');
const pipelineSource = fs.readFileSync(path.join(ROOT, 'tm-endturn-pipeline-steps.js'), 'utf8');
let assertions = 0;

function check(value, label) {
  if (!value) throw new Error('[smoke-edict-npc-atomicity] ' + label);
  assertions += 1;
}
function snapshot(value) { return JSON.stringify(value); }

const ctx = {
  console,
  Math, Date, JSON, Object, Array, Number, String, Boolean, Promise,
  parseInt, parseFloat, isFinite, isNaN,
  deepClone(value) { return JSON.parse(JSON.stringify(value)); },
  clamp(value, min, max) { return Math.max(min, Math.min(max, value)); },
  GM: {
    turn: 9,
    marker: 'clean',
    chars: [{ name: '甲', loyalty: 50, officialTitle: '', position: '', careerHistory: [] }],
    officeTree: [{ name: '中枢', positions: [{ name: '尚书', holder: '' }] }],
    armies: [],
    evtLog: [],
    _turnAiResults: { subcall15: { immutable: true } }
  },
  P: { marker: 'template', playerInfo: { characterName: '天子', factionName: '朝廷' } },
  addEB(type, text) { ctx.GM.evtLog.push({ type, text }); },
  findCharByName(name) { return ctx.GM.chars.find((char) => char.name === name) || null; },
  TM: {
    errors: { capture() {} },
    AIChange: {
      Army: {}
    },
    Endturn: { AI: { followup: {} } }
  }
};
ctx.window = ctx;
ctx.global = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(edictSource, ctx, { filename: 'tm-endturn-edict.js' });

// 官制树点的任命，推演后补连带：感念和主帅是一笔，后一步出错，前一步也退回
const picked = { appointments: [{ source: 'office-tree', edictId: 'e1', character: '甲', position: '尚书' }] };
ctx._offPlayerAppointmentPlan = () => ({ postEdict: (rows) => rows });
ctx.adjustCharacterLoyalty = function(ch, delta) { ch.loyalty += delta; ctx.P.marker = 'partial'; };
ctx.TM.AIChange.Army.bindCommanderFromAppointment = function() { throw new Error('forced-commander-failure'); };
const beforeGM = snapshot(ctx.GM);
const beforeP = snapshot(ctx.P);
let edictError = null;
try { ctx.applyEdictActions(picked); } catch (error) { edictError = error; }
check(edictError && /forced-commander-failure/.test(edictError.message), 'a later appointment effect failure is surfaced');
check(snapshot(ctx.GM) === beforeGM && snapshot(ctx.P) === beforeP,
  'loyalty and commander writes all roll back when the picked appointment batch fails');

ctx.TM.AIChange.Army.bindCommanderFromAppointment = function(name) { ctx.GM.armies.push({ name: '本军', commander: name }); };
const success = ctx.applyEdictActions(picked);
check(success && success.ok && success.applied && ctx.GM.chars[0].loyalty === 53 && ctx.GM.armies[0].commander === '甲',
  'a fully valid picked appointment commits all of its effects together');

vm.runInContext(followupSource, ctx, { filename: 'tm-endturn-followup.js' });
const atomicApply = ctx.TM.Endturn.AI.followup._applyNpcDeepResultAtomic;
check(typeof atomicApply === 'function', 'NPC deep-result atomic helper is exported for the shared sc15/sc15n path');

ctx.GM = {
  turn: 10,
  chars: [{ name: '乙', loyalty: 60, nested: { mood: '平' } }],
  relations: { '乙/丙': 5 },
  _turnAiResults: { subcall15: { parsed: 'immutable-result' } }
};
ctx.P = { marker: 'npc-template' };
const npcBeforeGM = snapshot(ctx.GM);
const npcBeforeP = snapshot(ctx.P);
const charRef = ctx.GM.chars[0];
let applyCalls = 0;
const npcOutcome = atomicApply(function() {
  applyCalls += 1;
  ctx.GM.chars[0].loyalty = 1;
  ctx.GM.chars[0].nested.mood = '怒';
  ctx.GM.relations['乙/丙'] = -100;
  ctx.P.marker = 'partial-npc';
  throw new Error('forced-npc-apply-failure');
}, { mood_shifts: [] });
check(!npcOutcome.ok && applyCalls === 1, 'NPC apply failure is returned without a second model/application attempt');
check(snapshot(ctx.GM) === npcBeforeGM && snapshot(ctx.P) === npcBeforeP,
  'NPC mood, relationship, parsed result and P state return to the pre-apply snapshot');
check(ctx.GM.chars[0] === charRef, 'recursive rollback preserves existing nested object identity for concurrent readers');

const postStart = pipelineSource.indexOf("name: 'post-ai-edict'");
const postEnd = pipelineSource.indexOf("name: 'systems'", postStart);
const postSlice = pipelineSource.slice(postStart, postEnd);
check(postStart >= 0 && postEnd > postStart && /onError:\s*'abort'/.test(postSlice) && !/catch\s*\(/.test(postSlice),
  'post-ai-edict no longer converts state-mutating failures into a successful pipeline step');

console.log('[smoke-edict-npc-atomicity] PASS assertions=' + assertions);
