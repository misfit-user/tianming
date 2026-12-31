#!/usr/bin/env node
// smoke-endturn-policy-bridges.js - Endturn settlement guard.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
  passed += 1;
}

function fn() {}

function makeEndturnContext(overrides) {
  const calls = {
    huji: 0,
    hujiDeep: 0,
    currency: 0,
    paperAtomic: 0,
    grainAtomic: 0
  };
  const ctx = {
    console: console,
    window: null,
    globalThis: null,
    Date: Date,
    Math: Math,
    setTimeout: fn,
    showLoading: fn,
    _dbg: fn,
    _getDaysPerTurn: function() { return 30; },
    processBiannian: fn,
    processChangeQueue: fn,
    decayConflictLevels: fn,
    inheritBloodFeuds: fn,
    updateProvinceEconomy: fn,
    evaluateThresholdTriggers: fn,
    updatePositions: fn,
    GM: {
      turn: 7,
      month: 1,
      vars: {},
      culturalWorks: [],
      _energy: 10,
      _energyMax: 100
    },
    P: {
      npcEngine: { enabled: false },
      territoryProductionSystem: { enabled: false },
      centralizationSystem: { enabled: false },
      vacantPositionReminder: { enabled: false },
      naturalDeath: { enabled: false }
    },
    TM: {
      errors: {
        capture: function(e) { throw e; },
        captureSilent: fn
      },
      Endturn: { Timing: { mark: fn } },
      HujiGovernanceLoop: { tick: fn },
      HujiRuntimeBridge: { maintain: fn, enforceAfterFiscalTick: fn }
    },
    SubTickRunner: { run: fn },
    StateCouplingSystem: { processCouplings: fn },
    OffendGroupsSystem: { applyDecay: fn },
    AutoReboundSystem: { applyRebounds: fn, checkReforms: fn },
    ChangeQueue: {
      length: function() { return 0; },
      getStats: function() { return {}; },
      applyAll: function() { return { ok: true, appliedCount: 0, failedCount: 0 }; },
      clear: fn
    },
    HujiEngine: { tick: function() { calls.huji += 1; } },
    HujiDeepFill: { tick: function() { calls.hujiDeep += 1; } },
    CurrencyEngine: {
      tick: function() { calls.currency += 1; },
      _updatePaperStateAtomic: function() { calls.paperAtomic += 1; },
      _updateGrainPriceAtomic: function() { calls.grainAtomic += 1; }
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  [
    'CorruptionEngine', 'GuokuEngine', 'NeitangEngine', 'CharEconEngine',
    'EconomyLinkage', 'CentralLocalEngine', 'EconomyGapFill',
    'EnvCapacityEngine', 'EdictParser', 'EdictComplete', 'EnvRecoveryFill',
    'AuthorityEngines', 'AuthorityComplete', 'HistoricalPresets',
    'PhaseD', 'PhaseB', 'PhaseA', 'PhaseE',
    'PhaseF1', 'PhaseF2', 'PhaseF3', 'PhaseF4', 'PhaseF5', 'PhaseF6',
    'PhaseG1', 'PhaseG2', 'PhaseG3', 'PhaseG4',
    'FiscalEngine', 'FeudalCore', 'NpcMemorials', 'IntegrationBridge',
    'CharFullSchema', 'WorldHelper'
  ].forEach(function(name) {
    ctx[name] = { tick: fn };
  });
  ctx.StateCouplingSystem.updateSnapshot = fn;
  ctx.FiscalEngine._tickTransferOrders = fn;
  ctx.FeudalCore._tickFeudalHoldings = fn;
  ctx.EdictComplete._checkProjectCompletion = fn;
  ctx.EdictComplete._checkHuangceCycle = fn;
  ctx.EdictComplete._checkGaituEscalation = fn;
  ctx.CharFullSchema.ensureFullFields = fn;
  ctx.CharFullSchema.evolveTick = fn;
  ctx.WorldHelper.clearCache = fn;

  Object.assign(ctx, overrides || {});
  return { ctx: ctx, calls: calls };
}

async function runEndturn(ctx) {
  vm.createContext(ctx);
  const file = path.join(ROOT, 'tm-endturn-systems.js');
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  assert(typeof ctx._endTurn_updateSystems === 'function',
    'tm-endturn-systems should expose _endTurn_updateSystems in the runtime context');
  await ctx._endTurn_updateSystems(1, '');
}

(async function main() {
  const first = makeEndturnContext();
  await runEndturn(first.ctx);
  assert(first.calls.huji === 1, 'HujiEngine should tick once when early tick is enabled');
  assert(first.calls.hujiDeep === 1, 'HujiDeepFill should tick once when early tick is enabled');
  assert(first.calls.currency === 1, 'CurrencyEngine.tick should run once per endturn');
  assert(first.calls.paperAtomic === 0,
    'legacy paper atomic update should not run after full CurrencyEngine.tick in the same endturn');
  assert(first.calls.grainAtomic === 0,
    'legacy grain atomic update should not run after full CurrencyEngine.tick in the same endturn');

  const legacy = makeEndturnContext({
    CurrencyEngine: {
      _updatePaperStateAtomic: function() { legacy.calls.paperAtomic += 1; },
      _updateGrainPriceAtomic: function() { legacy.calls.grainAtomic += 1; }
    }
  });
  await runEndturn(legacy.ctx);
  assert(legacy.calls.currency === 0, 'legacy currency context should not call missing CurrencyEngine.tick');
  assert(legacy.calls.paperAtomic === 1,
    'legacy paper atomic update should still run when full CurrencyEngine.tick is unavailable');
  assert(legacy.calls.grainAtomic === 1,
    'legacy grain atomic update should still run when full CurrencyEngine.tick is unavailable');

  console.log('smoke-endturn-policy-bridges OK: ' + passed + ' assertions');
})().catch(function(err) {
  console.error(err && err.stack || err);
  process.exit(1);
});
