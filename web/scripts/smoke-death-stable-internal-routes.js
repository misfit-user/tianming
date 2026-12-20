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
  const submit = async (sc1) => {
    const ctx = { results:{sc1}, record:{}, prompt:{sc:''}, input:{}, meta:{timing:{}}, apply:{applied:{}} };
    await c.TM.Endturn.AI.apply.writeBack(ctx);
    return ctx.results.sc1;
  };
  return { c, first, second, submit };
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
  const { c, first, second, submit } = setup();
  first.isPlayer = false;
  const player = c.actor('player', '皇帝', { isPlayer:true });
  c.GM.playerCharacterId = player.id;
  c.P.playerInfo = { characterId:player.id, characterName:player.name };
  c.GM._playerDirectives = [{ content:'奉旨赐死同名。' }];
  await submit({ personnel_changes:[{characterId:second.id, name:second.name, change:'赐死', reason:'奉旨赐死'}] });
  assert.equal(first.alive, true);
  assert.equal(second.alive, false);
}

async function checkSynthesizedDeathEvidence() {
  const { c, submit } = setup();
  const target = c.actor('death-target', '赵远');
  const survivor = c.actor('survivor', '钱医');
  const patch = () => ({ name:target.name, characterId:target.id, updates:{alive:false, deathReason:'病故'} });
  await submit({ char_updates:[patch(), {characterId:survivor.id, updates:{stress:28}}] });
  assert.equal(target.alive, true, 'the synthesized row cannot authorize its own bare cause');
  assert.equal(survivor.stress, 28, 'independent updates still land');
  assert((c.GM._unappliedChanges || []).some(row => row.field === 'character_deaths'));

  target._imprisoned = true;
  await submit({ char_updates:[patch()] });
  assert.equal(target.alive, false, 'existing judicial state independently supports the same cause');
}

function checkDeathNoticeRecipients() {
  const { c, first, second } = setup();
  first.isPlayer = false;
  const player = c.actor('player', '新主', {isPlayer:true, faction:'别国', party:'别党'});
  c.GM.playerCharacterId = player.id;
  c.P.playerInfo = {characterId:player.id, characterName:player.name};
  first.family = second.family = '沈氏';
  const unrelated = c.actor('other-family', '同僚', {faction:'别国', party:'别党'});
  const colleague = c.actor('colleague', '同僚', {faction:second.faction, party:'本党'});
  c.applyOneDeath({ characterId:second.id, name:second.name, reason:'阵亡' });
  assert.equal(first.alive, true);
  assert(first._memory.some(item => item.event.includes('离世')));
  assert(first._memory.some(item => item.event.includes('族人同名去世')));
  assert(colleague._memory.some(item => item.event.includes('离世')));
  assert.equal((unrelated._memory || []).length, 0, 'namesake not in the deceased’s circle gains no memory');
}

function checkGovernorDeathIdentity() {
  const { c, first } = setup();
  c.load('tm-dynamic-systems.js');
  const deceased = c.actor('governor-who-died', '故郡守');
  const live = c.actor('governor-still-serving', '今郡守');
  const reassigned = { name:'甲州', governor:deceased.name, governorId:live.id };
  const current = { name:'乙州', governor:'旧署名', governorId:deceased.id };
  const legacy = { name:'丙县', governor:deceased.name };
  const untouched = { name:'丁县', governor:first.name };
  const child = { name:'戊县', governor:deceased.name, governorId:deceased.id };
  current.divisions = [child];
  c.GM.adminHierarchy = { division: { divisions:[reassigned,current,legacy,untouched] } };
  c.GM.provinceStats = { 甲州:{governor:live.name,corruption:40}, 乙州:{governor:deceased.name,corruption:20},
    丙县:{governor:deceased.name,corruption:30} };
  c.applyOneDeath({ name:deceased.name, characterId:deceased.id, reason:'阵亡' });
  assert.equal(deceased.alive,false);
  assert.equal(live.alive,true);
  assert.equal(reassigned.governor,deceased.name,'the legacy display mismatch must not trigger vacancy when the stable governor is alive');
  assert.equal(reassigned.governorId,live.id);
  assert.equal(c.GM.provinceStats.甲州.governor,live.name);
  assert.equal(c.GM.provinceStats.甲州.corruption,40);
  assert.equal(current.governor,'','the stable deceased governor is removed despite a stale label');
  assert.equal(current.governorId,null);
  assert.equal(c.GM.provinceStats.乙州.governor,'');
  assert.equal(c.GM.provinceStats.乙州.corruption,30);
  assert.equal(legacy.governor,'','unique-name legacy governor is also removed');
  assert.equal(c.GM.provinceStats.丙县.governor,'');
  assert.equal(c.GM.provinceStats.丙县.corruption,40);
  assert.equal(untouched.governor,first.name);
  assert.equal(child.governor,'','nested legacy divisions are also traversed');
  assert.equal(child.governorId,null);
  c.applyOneDeath({ characterId:deceased.id, reason:'阵亡' });
  assert.equal(c.GM.provinceStats.乙州.corruption,30,'repeat notices must not apply the corruption change twice');
}

(async () => {
  checkGovernorDeathIdentity();
  checkRegicide(false);
  checkRegicide(true);
  await checkDismissal();
  await checkSynthesizedDeathEvidence();
  checkDeathNoticeRecipients();
  console.log('PASS internal death routes: same-name dismissal, current sovereign, evidence and death-notice recipients');
})().catch(err => { console.error(err.stack); process.exitCode = 1; });
