#!/usr/bin/env node
// smoke-turn-result-social-political-signals.js - AI turn results should enter the social/political signal ledger.

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function assert(cond, msg) {
  if (!cond) throw new Error('[assert] ' + msg);
}

const sandbox = {
  console,
  Math, Date, JSON, RegExp, Error,
  Array, Object, String, Number, Boolean,
  parseInt, parseFloat, isNaN, isFinite,
  window: {},
  scriptData: {},
  P: {}
};
sandbox.window = sandbox;
sandbox.global = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

function load(file) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, { filename: file });
}

load('tm-engine-constants.js');
load('tm-class-engine.js');
load('tm-party-goals.js');
load('tm-social-political-signals.js');

const SPS = sandbox.TM && sandbox.TM.SocialPoliticalSignals;
assert(SPS && typeof SPS.recordTurnResult === 'function', 'SocialPoliticalSignals.recordTurnResult should exist');

const root = {
  turn: 31,
  partyState: {},
  classes: [
    {
      name: 'Canal Tenants',
      tags: ['tenant', 'tax', 'land', 'peasant'],
      satisfaction: 52,
      influence: 48,
      demands: 'reduce levy arrears',
      unrestLevels: { grievance: 55, petition: 46 }
    },
    {
      name: 'Border Soldiers',
      tags: ['soldier', 'military', 'wage', 'arrears'],
      satisfaction: 57,
      influence: 50,
      demands: 'pay wage arrears',
      unrestLevels: { grievance: 58, revolt: 48 }
    },
    {
      name: 'Exam Scholars',
      tags: ['scholar', 'keju', 'exam', 'office'],
      satisfaction: 61,
      influence: 54,
      demands: 'fair exam access',
      unrestLevels: { grievance: 42, petition: 53 }
    }
  ],
  parties: [
    {
      name: 'Relief League',
      tags: ['relief', 'tax', 'land'],
      currentAgenda: 'carry tenant levy relief',
      socialBase: ['Canal Tenants'],
      influence: 50,
      cohesion: 50
    },
    {
      name: 'Border Pay Bloc',
      tags: ['military', 'wage'],
      currentAgenda: 'pay border wage arrears',
      socialBase: ['Border Soldiers'],
      influence: 46,
      cohesion: 52
    },
    {
      name: 'Clean Exam Party',
      tags: ['keju', 'exam', 'office'],
      currentAgenda: 'restore fair exam access',
      socialBase: ['Exam Scholars'],
      influence: 48,
      cohesion: 55
    }
  ],
  turnChanges: {
    classes: [
      {
        name: 'Canal Tenants',
        changes: [
          { field: 'mood', oldValue: 'quiet', newValue: 'angry', reason: 'AI result: emergency levy arrears tightened' }
        ]
      }
    ],
    parties: [
      {
        name: 'Relief League',
        changes: [
          { field: 'currentAgenda', oldValue: 'watch tax court', newValue: 'attack emergency levy', reason: 'AI result: tenant pressure rose' }
        ]
      }
    ]
  }
};
sandbox.GM = root;

const prose = {
  turnSummary: 'Emergency levy collection caused tenant unrest along the canal.',
  shizhengji: 'Border wage arrears spread through the garrisons; Keju admission fraud angered Exam Scholars. 加派辽饷，欠饷哗变，科场舞弊，贪墨成风，民变四起，流民遍野，兼并侵占。',
  zhengwen: 'Local officials pressed arrears and new levy quotas while soldiers complained of unpaid wages.',
  shiluText: 'The Clean Exam Party demanded a review of exam admissions.'
};
const result = SPS.recordTurnResult(root, prose, { source: 'smoke-turn-result', turn: 31 });

assert(result && result.recorded === 2, '只记真落了账的两笔：一个阶层、一个党派');
assert(result.kinds.join() === 'turn-result-class-evidence,turn-result-party-evidence', '正文写满税饷科场贪腐民变的字眼，不多记一笔');

let snap = SPS.snapshot(root, { limit: 10 });
assert(snap.pending === result.recorded, 'new turn-result signals should be pending before bridge apply');
assert(snap.recent.some(s => s && s.kind === 'turn-result-class-evidence' && s.affectedClasses.some(c => c.name === 'Canal Tenants' && c.satisfactionDelta == null)), 'turnChanges class evidence should not add a second numeric impact');

const before = JSON.stringify([root.classes.map(c => [c.satisfaction, c.influence, c.demands, c.unrestLevels]), root.parties.map(p => [p.influence, p.cohesion, p.currentAgenda, p.shortGoal || ''])]);
const applied = SPS.applyPending(root, { turn: 31, source: 'smoke-turn-result-apply' });
assert(applied.signals === result.recorded, 'turn-result signals should be consumable through the standard bridge');
assert(JSON.stringify([root.classes.map(c => [c.satisfaction, c.influence, c.demands, c.unrestLevels]), root.parties.map(p => [p.influence, p.cohesion, p.currentAgenda, p.shortGoal || ''])]) === before, '阶层满意、影响、诉求，党派影响、凝聚、议程，一样不动');
assert(Object.values((root.partyClassRelations || {}).edges || {}).every(e => !e.history.length && e.evidence.every(x => x.source === 'party-socialBase')), '阶层和党派的线只照剧本写的社会基础牵，不凭正文的字眼');

const duplicate = SPS.recordTurnResult(root, {
  turnSummary: 'Emergency levy collection caused tenant unrest along the canal.',
  shizhengji: 'Border wage arrears spread through the garrisons; Keju admission fraud angered Exam Scholars.'
}, {
  source: 'smoke-turn-result',
  turn: 31
});
assert(duplicate.recorded === 0, 'turn-result adapter should avoid duplicate records for the same source and turn');

snap = SPS.snapshot(root, { limit: 10 });
const prompt = SPS.formatForPrompt(root, { limit: 10 });
assert(/turn-result/.test(prompt), 'turn-result signals should enter the endturn prompt evidence formatter');

console.log('[smoke-turn-result-social-political-signals] PASS turn-result social political signals');
