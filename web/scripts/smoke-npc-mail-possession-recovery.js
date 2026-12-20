#!/usr/bin/env node
'use strict';

const assert = require('assert/strict');
const { fixture } = require('./lib-npc-action-fixture');

function setup() {
  const c = fixture();
  c.console = { ...console, log() {}, warn() {} };
  c.load('tm-indices.js');
  c.load('tm-hongyan-office.js');
  const old = c.actor('old-player', '开局视角', { isPlayer:true });
  const player = c.actor('current-player', '现在视角', { isPlayer:false });
  c.GM.playerCharacterId = player.id;
  c.GM.playerInfo = { characterId:player.id, characterName:player.name };
  c.P.playerInfo = { characterId:old.id, characterName:old.name, factionName:'朝廷' };
  const first = c.actor('sender-a', '同名信使', { location:'蜀州' });
  const sender = c.actor('sender-b', '同名信使', { location:'吴州' });
  return { c, old, player, first, sender };
}
const remembers = (ch, text) => (ch._memory || []).some(m => m.event.includes(text));

function sendAndPetition() {
  const { c, old, player, first, sender } = setup();
  assert.equal(c.execute(sender,'send_letter',{target:player.name,targetId:player.id,content:'江防正文',intent:'江防原信'}),true);
  const letter = c.GM._pendingNpcLetters.find(l => l.content === '江防正文');
  assert.equal(letter.toId,player.id,'the actual possessed character gets ordinary incoming mail');
  assert.equal(letter.fromId,sender.id);
  assert.equal(remembers(sender,'江防原信'),true);
  assert.equal(remembers(first,'江防原信'),false);
  assert.equal(c.execute(sender,'petition',{title:'赈济事宜',intent:'赈济事宜',content:'赈济奏疏'}),true);
  assert.equal(c.GM.memorials.find(m => m.content === '赈济奏疏').fromId,sender.id);
  assert.equal(remembers(sender,'赈济事宜'),true);
  assert.equal(remembers(first,'赈济事宜'),false);

  assert.equal(c.execute(sender,'send_letter',{target:old.name,targetId:old.id,content:'写给旧视角',intent:'给原先人物的约定'}),true);
  assert.equal(c.GM._pendingNpcLetters.some(l => l.toId === old.id),false,'a stale player flag cannot route old persona through the player-mail queue');
  assert.equal(c.GM._npcPlans.some(p => p.targetId === old.id),true,'old persona still receives NPC correspondence under its own ID');
  const unresolved = c.executeSendLetterBehavior(sender, player.name, {target:player.name,targetId:'bad-stable-recipient',content:'不得猜收件人'});
  assert.equal(unresolved.outcome,'blocked','bad explicit recipient ID cannot become mail to the current player');
}

function savedQueues() {
  const { c, player, first, sender } = setup();
  // Legacy renderer path must work without the NPC action ledger.
  delete c.TM.NPC.ActionLedger;
  c.GM._pendingNpcLetters = [
    {fromId:sender.id,toId:player.id,content:'旧档仅编号'},
    {from:first.name,toId:player.id,content:'旧档同名不归人'},
    {from:first.name,fromId:'wrong-id',toId:player.id,content:'旧档错编号不归人'}
  ];
  c._settleLettersAndTravel();
  const routed = c.GM.letters.find(l => l.content === '旧档仅编号');
  assert.equal(routed.from, sender.name);
  assert.equal(routed.fromId, sender.id);
  assert.equal(routed.fromLocation,'吴州');
  assert.equal(routed.toId,player.id);
  assert.equal(remembers(sender,'旧档仅编号'),true);
  assert.equal(remembers(first,'旧档仅编号'),false);
  for (const text of ['旧档同名不归人','旧档错编号不归人']) {
    assert.equal(c.GM.letters.find(l => l.content === text).fromLocation,'远方','retain legacy message without guessing its sender');
    assert.equal(remembers(first,text),false);
    assert.equal(remembers(sender,text),false);
  }
  c.GM._pendingNpcLetters = [{fromId:sender.id,toId:player.id,content:'旧档修复仅编号'}];
  assert.equal(c.letterDoctor().pendingFlushed,1);
  const recovered = c.GM.letters.find(l => l.content === '旧档修复仅编号');
  assert.equal(recovered.fromId,sender.id);
  assert.equal(recovered.from,sender.name);
  assert.equal(recovered.fromLocation,'吴州');
}

function deliver() {
  const { c, old, player, sender } = setup();
  for (const person of [old, player]) {
    assert.equal(c.execute(sender,'private_correspondence',{target:person.name,targetId:person.id,intent:'查军册'+person.name}),true);
  }
  c.GM.turn += 10;
  c.TM.NPC.ActionLedger.advance(c.GM);
  assert.equal(c.GM._npcPlans.find(p => p.targetId === old.id).status,'awaiting_response');
  assert.equal(c.GM._npcPlans.find(p => p.targetId === player.id).status,'awaiting_response');
  assert.equal(c.GM.letters.some(l => l.toId === old.id),false,'old template persona receives no human inbox projection');
  assert.equal(c.GM.letters.some(l => l.toId === player.id && l.npcPlanId),true,'only currently controlled stable ID receives an inbox projection');
}

let failed = 0;
for (const [label, test] of [
  ['NPC mail and petition memory follow the exact sender; explicit addressee follows possession', sendAndPetition],
  ['Saved ID-only queue and recovery retain sender; bad/ambiguous identity writes no memory', savedQueues],
  ['Actual NPC plan delivery projects letters only to the currently possessed character', deliver]
]) {
  try { test(); console.log('PASS ' + label); }
  catch (e) { failed++; console.error('FAIL ' + label + '\n' + e.stack); }
}
if (failed) process.exitCode = 1;
