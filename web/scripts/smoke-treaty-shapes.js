#!/usr/bin/env node
'use strict';
// smoke-treaty-shapes — 约那本认三种写法记下的约
//   GM.treaties 有三处写：约那本自己（TreatySystem.createTreaty：active、expiryTurn、typeName）；议约签成（同上，再添 status、
//   expiresTurn）；势力自行结约（tm-faction-action-engine.js：title、from/to、status、expiresTurn，不记 active、expiryTurn）。
//   以前约那本只认自己那种：势力自行结约的约到了 expiresTurn、记了已止也照样算活着（宣战照它查违约、给模型的现有条约照列），
//   名字取 type（那是关系种类，常是英文），到期也不清。这里装真的 tm-feudal-warfare.js，照三种写法各记几份约，看哪些算活着、叫什么。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(WEB, 'tm-feudal-warfare.js'), 'utf8');
let passed = 0;
function ok(cond, msg) { if (!cond) throw new Error('[smoke-treaty-shapes] ' + msg); passed += 1; console.log('  ✓ ' + msg); }

function world(treaties) {
  const c = { console, Math, JSON, Date, Object, Array, String, Number, Error };
  c.GM = { turn: 10, facs: [{ id: 'f-hj', name: '后金' }, { id: 'f-ming', name: '明' }, { id: 'f-kq', name: '科尔沁' }], activeWars: [], treaties: treaties };
  c.P = {};
  c.EB = [];
  c.addEB = (kind, text) => c.EB.push(kind + '：' + text);
  let n = 0;
  c.uid = () => 'u' + (++n);
  c._dbg = () => {};
  c.turnsForMonths = (m) => m;
  c.SettlementPipeline = { register() {} };
  vm.createContext(c);
  vm.runInContext(SOURCE, c, { filename: 'tm-feudal-warfare.js' });
  return c;
}
const run = (c, code) => vm.runInContext(code, c);
const ids = (rows) => rows.map((t) => t.id).join(',');

// 势力自行结约记的样子（tm-faction-action-engine.js）：type 是关系种类，名字在 title
const npc = (id, title, extra) => Object.assign({ id: id, turn: 2, from: '后金', to: '明', title: title, type: 'alliance', status: 'active', durationTurns: 6, expiresTurn: 8, reason: '' }, extra);

{
  const c = world([
    npc('n-old', '辽沈互市之约'), // 第 8 回合到期，眼下第 10 回合
    npc('n-live', '辽东息兵之约', { expiresTurn: 20 }),
    npc('n-ended', '旧盟', { expiresTurn: null, status: 'ended' }),
    npc('n-done', '旧好', { status: 'dissolved' }), // 已解了的，到期那回合也过了：不再当到期清一遍
    npc('n-open', '永好之盟', { expiresTurn: null }),
    // 议约签成的（约那本立的再添 status、expiresTurn）
    { id: 'l-1', type: 'nonaggression', typeName: '互不侵犯', parties: [{ id: 'f-hj', name: '后金' }, { id: 'f-ming', name: '明' }], startTurn: 4, expiryTurn: 16, expiresTurn: 16, status: 'active', active: true }
  ]);
  ok(ids(run(c, 'TreatySystem.between("后金", "明")')) === 'n-live,n-open,l-1', '两方之间还在的约：到了 expiresTurn 的、记了已止的不算：' + ids(run(c, 'TreatySystem.between("后金", "明")')));
  ok(run(c, 'TreatySystem.hasTreaty("后金", "明", "alliance")') === true && run(c, 'TreatySystem.hasTreaty("明", "科尔沁")') === false, '查有没有约照同样认');
  const prompt = run(c, 'TreatySystem.getPromptInjection()');
  ok(prompt === '【现有条约】\n  后金↔明 辽东息兵之约 (剩10回合)\n  后金↔明 永好之盟 (永久)\n  后金↔明 互不侵犯 (剩6回合)', '给模型的现有条约：照 title 叫名字，剩几回合照 expiresTurn 算：\n' + prompt);
  run(c, 'TreatySystem.cleanExpired()');
  const old = c.GM.treaties.find((t) => t.id === 'n-old');
  ok(old.active === false && old.status === 'expired' && c.EB.join('|') === '外交：后金与明的辽沈互市之约到期解除', '到了 expiresTurn 的约照样清：' + c.EB.join('|'));
  ok(c.GM.treaties.filter((t) => t.status === 'expired').length === 1, '已止的、还没到期的、不限期的不清');
  run(c, 'TreatySystem.breakTreaty("n-live", "明")');
  ok(c.EB[1] === '外交：明废除了与后金的辽东息兵之约，信誉受损', '毁约照 title 叫名字：' + c.EB[1]);
  ok(run(c, 'TreatySystem.nameOf(GM.treaties[1])') === '辽东息兵之约' && run(c, 'TreatySystem.endOf(GM.treaties[1])') === 20 &&
    run(c, 'TreatySystem.nameOf(GM.treaties[5])') === '互不侵犯' && run(c, 'TreatySystem.endOf(GM.treaties[4])') === 0, '约的名字、到期回合照三种写法读（给别处用）');
}

console.log('[smoke-treaty-shapes] ' + passed + ' passed');
