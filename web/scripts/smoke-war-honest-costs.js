'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert').strict;
const root = path.resolve(__dirname, '../..');
const clone = x => JSON.parse(JSON.stringify(x));
const load = (c, file) => vm.runInContext(fs.readFileSync(path.join(root, 'web', file), 'utf8'), c, { filename: file });
let passed = 0, failed = 0;
function test(label, f) {
  try { f(); passed++; }
  catch (e) { console.error('FAIL ' + label + ': ' + e.message); failed++; }
}
function finish() {
  console.log(path.basename(__filename) + ': ' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exitCode = 1;
}

function world(config = {}) {
  let seq = 0;
  const c = {
    GM: { turn: 3, chars: [], facs: [{ name: '甲', strength: 80 }, { name: '乙', strength: 20 }],
      activeWars: [], treaties: [], stateTreasury: 20000, eraState: { dynastyPhase: 'collapse' } },
    P: Object.assign({ playerInfo: { characterName: '甲' }, economyConfig: { dualTreasury: true } }, clone(config)),
    console, generateMemorials() {}, setInterval() {}, setTimeout() {}, addEventListener() {}, addEB() {}, _dbg() {}, uid: () => 'w' + (++seq),
    turnsForMonths: n => n, SettlementPipeline: { register() {} }, deepClone: clone
  };
  c.window = c;
  vm.createContext(c);
  load(c, 'tm-feudal-warfare.js');
  return c;
}
const obsolete = /威望[-－]|最高惩罚|prestigeCost|legitimacyCost|breakPenalty/;
function checkWar(config) {
  const c = world(config), original = JSON.stringify(c.P);
  const { CasusBelliSystem: cb, TreatySystem: treaty } = c;
  const prompt = cb.getPromptInjection();
  assert.doesNotMatch(prompt, obsolete);
  assert.match(prompt, /无端开衅/);
  for (const reason of cb.types()) assert.ok(prompt.includes(reason.name));
  const result = cb.declareWar('甲', '乙', 'border');
  assert.equal(result.success, true);
  assert.equal(result.war.casusBelliName, cb.findCB('border').name);
  assert.equal(c.GM.stateTreasury, 20000);
  assert.doesNotMatch(JSON.stringify([cb.types(), result.cbUsed, treaty.types()]), obsolete);
  assert.equal(JSON.stringify(c.P), original);
}
const files = fs.readdirSync(path.join(root, 'scenarios')).filter(name => name.endsWith('（官方）.json'));
assert.ok(files.length >= 3);
for (const file of files) {
  const s = JSON.parse(fs.readFileSync(path.join(root, 'scenarios', file), 'utf8'));
  test('B6 官方/' + file, () => checkWar({ warConfig: s.warConfig, diplomacyConfig: s.diplomacyConfig }));
}
test('B6 内置六种', () => checkWar({}));
test('B6 纯名字', () => checkWar({ warConfig: { casusBelliTypes: ['边境争端', '剿海寇'] } }));
test('B6 旧剧本自定义数值', () => checkWar({ warConfig: { casusBelliTypes: [
  { id: 'border', name: '清边', prestigeCost: 55, legitimacyCost: 11, truceMonths: 8 }
] } }));
test('B6 约保留条款、共同防御与违约人，不伪造扣款', () => {
  const c = world({ diplomacyConfig: { treatyTypes: [
    { id: 'aid', name: '互援', durationMonths: 9, breakPenalty: { prestige: -50 }, mutual_defense: true }
  ] } });
  const old = JSON.stringify(c.P);
  const t = c.TreatySystem.createTreaty('aid', '甲', '乙', { text: '共援' });
  assert.equal(t.mutual_defense, true);
  assert.equal(t.terms.text, '共援');
  assert.equal(t.expiryTurn, 12);
  c.TreatySystem.breakTreaty(t.id, '乙');
  assert.equal(t.active, false);
  assert.equal(t.brokenBy, '乙');
  assert.equal(JSON.stringify(c.P), old);
  assert.ok(!('breakPenalty' in t));
});
for (const mirror of [true, false]) test('B6 已签旧约迁移/镜像 ' + mirror, () => {
  const c = world();
  const t = { id: 'old', type: 'trade', parties: ['甲','乙'], active: true, breakPenalty: { prestige: -50 } };
  const expected = clone(t); delete expected.breakPenalty;
  c.GM[mirror ? '_savedTreaties' : 'treaties'] = [t];
  load(c, 'tm-save-lifecycle.js');
  c._restoreSavedFields();
  assert.deepEqual(clone(c.GM.treaties), [expected]);
  const once = JSON.stringify(c.GM.treaties);
  c._restoreSavedFields();
  assert.equal(JSON.stringify(c.GM.treaties), once);
});
for (const dual of [false, true]) test('B6 称帝与免费决策/双库 ' + dual, () => {
  const c = world({ economyConfig: { dualTreasury: dual } });
  const p = c.DecisionSystem.getPromptInjection();
  assert.match(p, /称帝/);
  assert.match(p, /废黜头衔/);
  assert.doesNotMatch(p, obsolete);
  assert.equal(c.DecisionSystem.execute('destroy_title', '甲').success, true);
  assert.equal(c.GM.stateTreasury, 20000);
  assert.equal(c.DecisionSystem.execute('create_emperor', '甲').success, true);
  assert.equal(c.GM.stateTreasury, dual ? 10000 : 20000);
});
test('B6 自定义决策不把旧威望当作代价', () => {
  const c = world({ decisionConfig: { decisions: [{ id: 'abc', name: '会盟', cost: { prestige: 31, money: 20 } }] } });
  assert.doesNotMatch(c.DecisionSystem.getPromptInjection(), obsolete);
  assert.equal(c.DecisionSystem.execute('abc', '甲').success, true);
  assert.equal(c.GM.stateTreasury, 19980);
});
finish();
