#!/usr/bin/env node
// smoke-character-class-action-signals.js - character actions become class signals.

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

load('tm-social-political-signals.js');
load('tm-player-action-signals.js');
load('tm-class-character-relations.js');

const root = {
  turn: 18,
  classes: [
    {
      name: '\u7f16\u6237\u519c\u6c11',
      satisfaction: 36,
      influence: 64,
      demands: '\u51cf\u514d\u52a0\u6d3e\u4e0e\u5fAD\u5f79',
      tags: ['peasant', 'tax', 'corvee']
    },
    {
      name: '\u58eb\u7ec5',
      satisfaction: 58,
      influence: 72,
      demands: '\u4fdd\u62a4\u4f18\u514d\u4e0e\u79d1\u4e3e',
      tags: ['gentry', 'keju']
    }
  ],
  parties: [
    { name: '\u6e05\u6d41', socialBase: [{ class: '\u7f16\u6237\u519c\u6c11', affinity: 0.4 }], currentAgenda: '\u51cf\u514d\u52a0\u6d3e' }
  ],
  characters: [
    {
      id: 'char-bi',
      name: '\u6bd5\u81ea\u4e25',
      office: '\u6237\u90e8\u5c1a\u4e66',
      officialTitle: '\u6237\u90e8\u5c1a\u4e66',
      stance: '\u51cf\u514d\u52a0\u6d3e',
      administration: 84,
      management: 88,
      loyalty: 80
    }
  ]
};

sandbox.GM = root;

const PAS = sandbox.TM.PlayerActionSignals;
const SPS = sandbox.TM.SocialPoliticalSignals;
const CCR = sandbox.TM.ClassCharacterRelations;
assert(PAS && typeof PAS.record === 'function', 'PlayerActionSignals.record should exist');
assert(SPS && typeof SPS.applyPending === 'function', 'SocialPoliticalSignals.applyPending should exist');
assert(CCR && typeof CCR.run === 'function', 'ClassCharacterRelations.run should exist');

const beforeSat = root.classes[0].satisfaction;
const playerSignal = PAS.record(root, {
  source: 'phase8-formal-module',
  action: 'memorial-decision',
  actor: '\u6bd5\u81ea\u4e25',
  characterName: '\u6bd5\u81ea\u4e25',
  characterId: 'char-bi',
  target: '\u6bd5\u81ea\u4e25',
  topic: '\u51cf\u514d\u52a0\u6d3e\u4e0e\u5fAD\u5f79',
  text: '\u6bd5\u81ea\u4e25\u4e0a\u4e66\u51cf\u514d\u52a0\u6d3e\uff0c\u8BF7\u4EE5\u6237\u90E8\u6838\u5B9E\u6C11\u56F0\u3002',
  decision: 'approved',
  intensity: 0.75
});
assert(playerSignal.characterName === '\u6bd5\u81ea\u4e25', 'player action signal should preserve characterName');

assert(playerSignal.characterId === 'char-bi', '认人只看编号和名字对得上');
assert(!root._socialPoliticalSignals && root.classes[0].satisfaction === beforeSat, '玩家批了什么话，程序不从字眼里替阶层加减满意');

const explicit = SPS.record(root, {
  sourceSystem: 'office',
  kind: 'appointment',
  characterName: '\u6bd5\u81ea\u4e25',
  characterId: 'char-bi',
  affectedClasses: [{ name: '\u7f16\u6237\u519c\u6c11', satisfactionDelta: 1, reason: '\u4efb\u6237\u90e8\u4e13\u7406\u52a0\u6d3e' }],
  reason: '\u4efb\u6bd5\u81ea\u4e25\u627f\u529e\u52a0\u6d3e\u6e05\u6838'
});
assert(explicit.characterName === '\u6bd5\u81ea\u4e25', 'direct SocialPoliticalSignals.record should retain characterName');
assert(explicit.characterId === 'char-bi', 'direct SocialPoliticalSignals.record should retain characterId');

SPS.applyPending(root, { turn: 18, source: 'smoke-character-class-action' });
assert(root.classes[0].satisfaction > beforeSat, '写明了加减的信号照数落到阶层');
CCR.run(root, { turn: 18, source: 'smoke-character-class-action' });
const edges = Object.values(root.classCharacterRelations.edges || {});
const biPeasant = edges.find(e => e.className === '\u7f16\u6237\u519c\u6c11' && e.characterName === '\u6bd5\u81ea\u4e25');
assert(biPeasant && biPeasant.source.indexOf('signal') >= 0, 'class-character edge should cite the standard signal');
assert(biPeasant.trust > 0.5 && biPeasant.role !== 'suppressor', '记的是加，办事的人就得信；看数，不看事由里的「加派」二字');
SPS.record(root, { sourceSystem: 'office', kind: 'appointment', characterName: '\u6bd5\u81ea\u4e25', characterId: 'char-bi', affectedClasses: [{ name: '\u58eb\u7ec5', satisfactionDelta: -3 }], reason: '\u8832\u514d\u8d48\u6d4e' });
CCR.run(root, { turn: 18, source: 'smoke-character-class-action' });
assert(Object.values(root.classCharacterRelations.edges).find(e => e.className === '\u58eb\u7ec5' && e.characterName === '\u6bd5\u81ea\u4e25').role === 'suppressor', '记的是减，事由写「蠲免赈济」也照减算');

console.log('[smoke-character-class-action-signals] PASS character actions affect classes and backing edges');
