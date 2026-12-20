#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const { fixture } = require('./lib-npc-action-fixture');

function setup() {
  const c = fixture();
  c.console = { ...console, log() {}, warn() {} };
  for (const name of ['tm-indices.js', 'tm-ai-apply-deaths.js', 'tm-endturn-apply.js', 'tm-endturn-apply-stages.js']) c.load(name);
  c._enforceFormulas = () => {};
  delete c.callAI;
  const first = c.actor('first', '同名', { location:'东城', isPlayer:true });
  const second = c.actor('second', '同名', { location:'西城', isPlayer:false });
  return { c, first, second };
}

function checkRegicide(fallback) {
  const { c, first, second } = setup();
  c.GM.playerCharacterId = second.id;
  c.GM.playerInfo = { characterId:second.id, characterName:second.name };
  c.P.playerInfo = { characterId:first.id, characterName:first.name };
  c.GM.huangquan = { index:20 };
  c.GM.huangwei = { index:20 };
  c.GM.turnChanges = { variables:[] };
  const heard = [];
  c.adjudicatePlayerDeath = (actual) => { heard.push(actual.id); };
  // Exercise the public stages fallback with the same canonical single-death sink.
  if (fallback) {
    const sink = c.applyOneDeath;
    c.applyOneDeath = undefined;
    c.applyCharacterDeaths = (p1) => p1.character_deaths.forEach(sink);
  }
  c.TM.Endturn.AI.apply._applyOneConspiracyEvent({
    action:'regicide', outcome:'succeeded', instigator:'虚构主谋'
  });
  assert.equal(first.alive, true);
  assert.equal(second.alive, false);
  assert.deepEqual(heard, [second.id]);
}

async function checkDismissal() {
  const { c, first, second } = setup();
  first.isPlayer = false;
  const player = c.actor('player', '皇帝', { isPlayer:true });
  c.GM.playerCharacterId = player.id;
  c.P.playerInfo = { characterId:player.id, characterName:player.name };
  c.GM._playerDirectives = [{ content:'奉旨赐死同名。' }];
  const ctx = {
    results:{ sc1:{ personnel_changes:[{characterId:second.id, name:second.name, change:'赐死', reason:'奉旨赐死'}] } },
    record:{}, prompt:{sc:''}, input:{}, meta:{timing:{}}, apply:{applied:{}}
  };
  await c.TM.Endturn.AI.apply.writeBack(ctx);
  assert.equal(first.alive, true);
  assert.equal(second.alive, false);
}

(async () => {
  checkRegicide(false);
  checkRegicide(true);
  await checkDismissal();
  console.log('PASS internal death routes: same-name dismissal and current sovereign with direct and fallback sinks');
})().catch(err => { console.error(err.stack); process.exitCode = 1; });
