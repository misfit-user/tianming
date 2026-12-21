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
  assert.equal(remembers(sender,'江防正文'),true,'sender remembers the actual dispatched content');
  assert.equal(remembers(first,'江防正文'),false,'namesake sender is not given this memory');
  assert.equal(remembers(player,'江防正文'),false,'the recipient has not received the in-transit letter');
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

function exactMemoryMirrorAndMailBoundary() {
  const { c, player, first, sender } = setup();
  c.NpcMemorySystem.remember(sender.name,'面会商议屯田','平',5,player.name,{characterRef:sender});
  const count = (ch, text) => (ch._memory || []).filter(m => m.event.includes(text)).length;
  assert.equal(count(sender,'面会商议屯田'),1,'the mirror is not a second copy for the original owner');
  assert.equal(count(player,'面会商议屯田'),1,'a normally mirrored event is stored for the other person');
  assert.equal(count(first,'面会商议屯田'),0,'the sender’s namesake is not substituted');

  const title = '驿递途中不得先知';
  const unrelated = c.actor('recipient-namesake',player.name);
  assert.equal(c.execute(sender,'send_letter',{target:player.name,targetId:player.id,content:title,intent:title}),true);
  assert.equal(count(sender,title),1,'posting records one memory, not a self-mirrored copy');
  assert.equal(count(player,title),0,'the exact recipient has not received the letter');
  assert.equal(count(unrelated,title),0,'a namesake receives no premature memory either');
  c._settleLettersAndTravel();
  const inTransit = c.GM.letters.find(l => l.content === title);
  assert.equal(inTransit.status,'traveling');
  assert.equal(inTransit.toId,player.id);
  assert.equal(count(sender,title),1,'queue settlement does not remember the same posting twice');
  assert.equal(count(player,title),0,'an in-transit letter is not yet known to the recipient');
  assert.equal(count(unrelated,title),0);
}


function playerLetterReceipt(withNamesake) {
  const c = fixture();
  c.console = { ...console, log() {}, warn() {} };
  ['tm-ai-infra.js','tm-change-queue.js','tm-indices.js','tm-hongyan-office.js','tm-player-possess.js'].forEach(c.load);
  c._$ = () => null;
  c.toast = () => {};
  c.P.ai.key = '';
  const player = c.actor('player-sender', '写信人', { isPlayer:true });
  c.GM.playerCharacterId = player.id;
  c.GM.playerInfo = { characterId:player.id, characterName:player.name };
  const recipient = c.actor('player-letter-recipient', '异地收信人', { location:'吴州' });
  const content = '请回信告知仓册页数';
  let day = 30;
  c.getCurrentGameDay = () => day;
  function settle() {
    const step = c.SettlementPipeline.runBySchedule('perturn', { turn:c.GM.turn }).find(s => s.id === 'letters');
    assert.equal(step?.ok, true, step?.error || 'registered letters settlement must run');
  }

  c.sendLetter({ targets:[recipient.name], content, letterType:'personal' });
  assert.equal(c.GM.letters.length, 1, 'normal composer posts exactly one letter');
  const letter = c.GM.letters[0];
  assert.equal(letter.fromId, player.id);
  assert.equal(letter.toId, recipient.id);
  // The letter retains its original destination even if the name index changes while it travels.
  const namesake = withNamesake && c.actor('player-letter-namesake', recipient.name, { location:'蜀州' });
  if (namesake) {
    c.buildIndices();
    assert.equal(c.findCharByName(recipient.name), namesake, 'fixture must make a name lookup pick the other person');
  }
  const records = ch => (ch?._memory || []).filter(m => m.event.includes(content));
  day = letter._deliveryDay - 1;
  settle();
  assert.equal(letter.status, 'traveling');
  assert.equal(records(player).length, 1, 'the sender already has their own dispatch memory');
  assert.equal(records(recipient).length, 0, 'recipient cannot remember a letter that has not arrived');
  assert.equal(records(namesake).length, 0);

  day = letter._deliveryDay;
  c.GM.turn++;
  settle();
  assert.equal(letter.status, 'replying');
  assert.equal(records(recipient).length, 1, 'arrival belongs to the recipient ID, not a name match');
  assert.equal(records(namesake).length, 0, 'receipt must not be written to the namesake');
  assert.equal(records(player).length, 1, 'receipt must not mirror a second memory to the sender');
  const receipt = records(recipient)[0];
  assert.equal(receipt.actorId, recipient.id);
  assert.equal(receipt.who, player.name);
  assert.equal(receipt.emotion, '喜');
  assert.equal(receipt.credibility, 100);
  assert.equal(recipient._impressions[player.name].favor, 4, 'receiving a personal letter still changes the recipient’s impression of the sender');
  settle();
  assert.equal(records(recipient).length, 1, 'repeated settlement does not record the same arrival twice');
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
  const ledger = c.TM.NPC.ActionLedger;
  const playerPlan = c.GM._npcPlans.find(p => p.targetId === player.id);
  const oldPlan = c.GM._npcPlans.find(p => p.targetId === old.id);
  assert.equal(ledger.playerRespond(oldPlan.id,'defer','不能代回').outcome,'blocked');
  assert.equal(oldPlan.messages.length,1,'an obsolete player flag does not authorize a response');
  const reply = ledger.playerRespond(playerPlan.id,'defer','稍候');
  assert.equal(reply.outcome,'submitted','the exact recipient can answer their delivered request');
  const response = playerPlan.messages.find(m => m.id === reply.operationRefs[0].id);
  assert.equal(response.fromId,player.id);
  assert.equal(response.toId,sender.id);
}

let failed = 0;
for (const [label, test] of [
  ['NPC mail and petition memory follow the exact sender; explicit addressee follows possession', sendAndPetition],
  ['Saved ID-only queue and recovery retain sender; bad/ambiguous identity writes no memory', savedQueues],
  ['Exact mirrored memory belongs to the other person and mail is private before delivery', exactMemoryMirrorAndMailBoundary],
  ['Ordinary player mail gives no mirrored receipt to the sender', () => playerLetterReceipt(false)],
  ['Ordinary player mail receipt follows the persisted recipient ID after a namesake appears', () => playerLetterReceipt(true)],
  ['NPC plan delivery and replies use the currently possessed character', deliver]
]) {
  try { test(); console.log('PASS ' + label); }
  catch (e) { failed++; console.error('FAIL ' + label + '\n' + e.stack); }
}
if (failed) process.exitCode = 1;
