'use strict';
// 只替换页面、计时器、外部调用和与用例无关的界面钩子。预检、写回、关系、约、战、封臣、成员、注销均装真文件。
const fs = require('fs'), path = require('path'), vm = require('vm');
const { boot } = require('./lib-referee-stub');
const before = [
  'tm-utils.js', 'tm-dynamic-systems.js', 'tm-office-system.js', 'tm-start-contracts.js', 'tm-start-world.js',
  'tm-change-queue.js', 'tm-indices.js', 'tm-relations.js', 'tm-faction-perspective.js', 'tm-faction-membership.js', 'tm-ai-change-pathutils.js',
  'tm-ai-change-army.js', 'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js',
  'tm-ai-apply-deaths.js', 'tm-faction-war-events.js', 'tm-endturn-apply.js', 'tm-endturn-apply-stages.js', 'tm-npc-action-ledger.js',
  'tm-office-holder-state.js'
];
const after = ['tm-political-actions.js','tm-vassal-ledger.js', 'tm-feudal.js','tm-feudal-warfare.js','tm-faction-diplomacy.js'];
const fac = (c, ref) => c.GM.facs.find(f => f.id === ref || f.name === ref);
const person = (c, ref) => c.GM.chars.find(p => p.id === ref || p.name === ref);
const land = c => c.TM.Endturn.AI.apply;
function world() {
  const events = [], memories = [];
  function offline() { throw Error('离线验收不允许任何模型或网络请求'); }
  const c = boot('http://127.0.0.1:9/local-only', { before, after, globals: {
    fetch: offline, addEB(kind, message) { events.push(kind + '：' + message); },
    _dbg() {}, escHtml: String, getTSText: () => '', _enforceFormulas() {}, _offMaterializedCount: () => 0,
    setTimeout() {}, setInterval() {}, addEventListener() {}, NpcMemorySystem: { remember(...args) { memories.push(args); } }
  } });
  c.callAI = c.callAIWithTools = offline;
  c.events = events; c.memories = memories; c.toast = () => {};
  c.GM = {
    turn: 5, _campaignId: 'case', _timelineId: 'root', vars: {},
    chars: [
      { id: 'p', name: '甲君', isPlayer: true, alive: true, faction: '甲', factionId: 'A' },
      { id: 'q', name: '乙君', faction: '乙', factionId: 'B', alive: true, loyalty: 80 },
      { id: 'r', name: '乙使', faction: '乙', factionId: 'B', alive: true, loyalty: 70 },
      { id: 's', name: '丙君', faction: '丙', factionId: 'C', alive: true, loyalty: 75 },
      { id: 't', name: '甲使', faction: '甲', factionId: 'A', alive: true, loyalty: 60 },
      { id: 'u', name: '故人', faction: '乙', factionId: 'B', alive: false, dead: true, loyalty: 50 }
    ],
    facs: [
      { id: 'A', name: '甲', leader: '甲君', leaderId: 'p', isPlayer: true, strength: 70, economy: 67 },
      { id: 'B', name: '乙', leader: '乙君', leaderId: 'q', strength: 50, economy: 25 },
      { id: 'C', name: '丙', leaderCharacterId: 's', strength: 30, economy: 35 },
      { id: 'D', name: '丁', strength: 20, economy: 45 }
    ],
    armies: [], parties: [], classes: [], activeProjects: [], activeWars: [], treaties: [],
    activeDisasters: [], activeEdicts: [], omens: [], religions: [], minxin: { trueIndex: 50, revolts: [] },
    guoku: { money: 1000 }, neitang: { money: 500 }, adminHierarchy: {}, _turnReport: [],
    turnChanges: { variables: [], characters: [] }, memorials: [], currentIssues: [], evtLog: [], _aiMemory: []
  };
  c.P.playerInfo = { characterName: '甲君', factionName: '甲' };
  c.buildIndices();
  return c;
}
async function write(c, payload) {
  const ctx = { input: {}, prompt: { sc: {} }, subcalls: {}, results: { sc1: payload }, apply: {},
    followup: {}, record: {}, meta: { errors: [], warnings: [], timing: {}, retries: {} } };
  await land(c).writeBack(ctx);
  return ctx;
}
function load(c, file) {
  return vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), c, { filename: file });
}
module.exports = { world, land, fac, person, write, load };
