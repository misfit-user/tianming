#!/usr/bin/env node
'use strict';
// Reproduce a player-edict agenda entry via official startup and the real input collector.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('node:assert/strict');
const helper = require('./smoke-start-game-data-integrity');

(async () => {
  const c = helper.loadGame(null);
  c.__scenario = JSON.parse(fs.readFileSync(path.join(__dirname, '../../scenarios/天启七年·九月（官方）.json'), 'utf8'));
  vm.runInContext("P.scenarios=P.scenarios.filter(s=>s.id!==__scenario.id);P.scenarios.push(__scenario);P.ai.key='';P.ai.url='';P.ai.model='';doActualStart(__scenario.id);", c, {timeout:60000});
  await new Promise(resolve => setTimeout(resolve, 250));

  const officer = c.GM.chars.find(ch => ch.name === '武之望');
  assert(officer && officer.officialTitle.includes('三边总督'), '实际天启开局已加载这个在任人物');
  const duty = '命三边总督武之望督办赈务。';
  c.document.getElementById('edict-pol').value = duty;
  const input = c._endTurn_collectInput();
  assert.equal(input.edicts.political, duty, '传给推演的政令正文不变');
  assert.equal(input.edictActions.appointments.length, 0,
    '督办赈务不是新任官：' + JSON.stringify(input.edictActions.appointments));
  assert(!c.GM.evtLog.some(row => row.type === '诏令意图' && row.text.startsWith('欲任命三边总')),
    '不把误摘的任命意图送到廷议待议事项');

  function appointments(text) {
    return Array.from(c.extractEdictActions(text).appointments, a => [a.character, a.position, !!a.concurrent]);
  }
  const cases = [
    ['命三边总督武之望为陕西巡抚。', [['武之望', '陕西巡抚', false]]],
    ['命三边总督武之望改任陕西巡抚。', [['武之望', '陕西巡抚', false]]],
    ['命三边总督武之望兼任陕西巡抚。', [['武之望', '陕西巡抚', true]]],
    ['命三边总督叔卿出任陕西巡抚。', [['武之望', '陕西巡抚', false]]],
    ['命三边总督武之望督陕西巡抚。', [['武之望', '陕西巡抚', false]]],
    ['命武之望为三边总督。', [['武之望', '三边总督', false]]],
    ['命武之望督陕西巡抚。', [['武之望', '陕西巡抚', false]]],
    ['命未入册者为新设督赈总理。', [['未入册者', '新设督赈总理', false]]],
    ['命未入册者督名册整理。', [['未入册者', '名册整理', false]]],
    ['命三边总督武之望任新设督赈总理。', [['武之望', '新设督赈总理', false]]],
    ['命三边总督武之望督办赈务；命徐光启为工部尚书。', [['徐光启', '工部尚书', false]]],
    ['命三边总督武之望掌赈务。', []],
  ];
  for (const [text, expected] of cases) assert.deepEqual(appointments(text), expected, text);

  // Legacy text appointments carry only a name through apply. A matching title
  // does not make that route safe when another character has the same name.
  const risky = '命三边总督武之望任新设督赈总理。';
  const beforeNamesake = c.extractEdictActions(risky);
  assert.equal(beforeNamesake.appointments.length, 1, '未出现同名者时确属机械任命候选');
  const namesake = {...officer, id:'fixture-same-name', title:'无异议旧职', officialTitle:'无异议旧职',
    position:'无异议旧职', officialTitles:['无异议旧职'], concurrentTitles:[], zi:'', aliases:[], careerHistory:[]};
  c.GM.chars.push(namesake);
  c.buildIndices();
  assert.equal(c.findCharByName(officer.name).id, namesake.id, '确实覆盖了旧按名写口选错人的情况');
  const beforeTitle = officer.officialTitle;
  c.document.getElementById('edict-pol').value = risky;
  const ambiguous = c._endTurn_collectInput();
  c.applyEdictActions(ambiguous.edictActions);
  assert.equal(namesake.officialTitle, '无异议旧职', '按名写回不得误授同名角色');
  assert.equal(officer.officialTitle, beforeTitle, '不能用头衔猜测同名者，再通过按名写口授官');
  assert.equal(ambiguous.edicts.political, risky, '同名时仅暂停机械任命，保留玩家原文');
  assert.equal(ambiguous.edictActions.appointments.length, 0, '不能把同名任命意图交给后处理');
  for (const text of ['命三边总督武之望兼任陕西巡抚。','命三边总督武之望出任陕西巡抚。',
    '命三边总督叔卿调任陕西巡抚。','命武之望为陕西巡抚。']) {
    assert.deepEqual(appointments(text), [], '其他匹配式不得重新输出同名者：' + text);
  }
  assert.deepEqual(appointments('命三边总督武之望兼任陕西巡抚；命徐光启为工部尚书。'),
    [['徐光启', '工部尚书', false]], '同名只挡本项，其他明确的任命照常');
  c.applyEdictActions(beforeNamesake);
  assert.equal(namesake.officialTitle, '无异议旧职', '解析后才出现同名者，写回仍拒绝误授');
  console.log('[smoke-edict-titled-officer] PASS ' + (16 + cases.length) + ' assertions');
})().catch(error => { console.error(error.stack); process.exitCode = 1; }).finally(() => helper.stop());
