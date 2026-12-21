#!/usr/bin/env node
'use strict';

// Drive the shipped SC1 writeBack, strict preflight, death sink and NPC action ledger.
const assert = require('assert/strict');
const { fixture } = require('./lib-npc-action-fixture');
const plain = (x) => JSON.parse(JSON.stringify(x));
const cause = '守城时中流矢身亡';

function setup() {
  const c = fixture();
  c.console = { ...console, log() {}, warn() {} };
  for (const f of ['tm-indices.js', 'tm-ai-apply-deaths.js', 'tm-endturn-apply.js', 'tm-endturn-apply-stages.js']) c.load(f);
  c._enforceFormulas = () => {};
  c._isSameLocation = (a, b) => a === b;
  delete c.callAI; // No model call; submit one fixed SC1 reply through the real dispatcher.
  const old = c.actor('old-player', '故君', { location: '蜀州', isPlayer: true });
  const player = c.actor('player-now', '今君', { isPlayer: false });
  c.GM.playerCharacterId = player.id;
  c.GM.playerInfo = { characterId: player.id, characterName: player.name };
  c.P.playerInfo = { characterId: old.id, characterName: old.name, factionName: '朝廷' };
  const submit = async (p1) => {
    const ctx = { results:{sc1:p1}, record:{}, prompt:{sc:''}, input:{}, meta:{timing:{}}, apply:{applied:{}} };
    await c.TM.Endturn.AI.apply.writeBack(ctx);
    return ctx.results.sc1;
  };
  return { c, old, player, submit };
}

async function deaths() {
  const { c, submit } = setup();
  const twinA = c.actor('twin-a', '同名', { officialTitle:'东镇' });
  const twinB = c.actor('twin-b', '同名', { officialTitle:'西镇' });
  const ordinary = c.actor('ordinary', '常某', { stress:0 });
  c.GM.armies = [
    { name:'东军', commander:twinA.name, commanderId:twinA.id, morale:80 },
    { name:'西军', commander:twinB.name, commanderId:twinB.id, morale:80 },
    { name:'旧军', commander:twinB.name, morale:80 }
  ];
  c.GM.officeTree = [{ name:'两镇', positions:[twinA,twinB].map(ch => ({
    name:ch.officialTitle, holder:ch.name, holderId:ch.id, establishedCount:1,
    actualHolders:[{name:ch.name, characterId:ch.id, generated:true}]
  })) }];
  c.GM._aiMemory = [
    { turn:1, text:'同名镇守东关', characterId:twinA.id },
    { turn:1, text:'同名退守西关', characterId:twinB.id }
  ];
  const last = await submit({
    character_deaths: [
      { characterId:'bad-id', name:twinA.name, reason:cause },
      { name:twinA.name, reason:'仅写了同一个全名' }
    ],
    char_updates: [
      { characterId:ordinary.id, updates:{ stress:35 } },
      { characterId:'bad-id', name:twinB.name, updates:{ alive:false }, reason:cause },
      { characterId:twinB.id, updates:{ alive:false }, reason:cause }
    ]
  });
  assert.equal(ordinary.stress,35,'invalid death row must not prune an earlier good character update');
  assert.equal(twinA.alive,true,'unresolved and ambiguous rows must not kill the first namesake');
  assert.equal(twinB.alive,false,'the normalized target, not the first namesake, dies');
  assert.equal(twinB.positionAtDeath,'西镇');
  assert.deepEqual(plain(last.character_deaths.map(d => [d.characterId,d.name])),[[twinB.id,twinB.name]]);
  assert.equal(c.GM._epitaphs.length,1);
  assert.equal(c.GM._epitaphs[0].characterId,twinB.id);
  assert.equal(c.GM._epitaphs[0].positionAtDeath,'西镇');
  assert.equal(twinA._epitaphed,undefined);
  assert.match(c.GM._epitaphs[0].summary,/退守西关/);
  assert.doesNotMatch(c.GM._epitaphs[0].summary,/镇守东关/);
  assert.equal(c.GM.armies[0].commanderId,twinA.id);
  assert.equal(c.GM.armies[1].commanderId,null);
  assert.equal(c.GM.armies[2].morale,80,'ambiguous old command is not detached by name');
  const positions = c.GM.officeTree[0].positions;
  assert.equal(positions[0].holderId,twinA.id);
  assert.equal(positions[1].actualHolders.some(h => h.characterId === twinB.id),false);
  assert.equal(c.applyOneDeath({characterId:'no-such-id',name:twinA.name,reason:cause}).ok,false);
  assert.equal(c.applyOneDeath({name:twinA.name,reason:cause}).ok,false);
  assert.equal(twinA.alive,true);

  const { c: d, submit: batch } = setup();
  const first = d.actor('first', '另同名');
  const second = d.actor('second', '另同名');
  const result = await batch({
    character_deaths:[{characterId:first.id, name:first.name, reason:cause}],
    char_updates:[
      {characterId:second.id, name:second.name, reason:cause, updates:{dead:true}},
      {charId:second.id, name:second.name, reason:cause, updates:{alive:false}}
    ]
  });
  assert.deepEqual(plain(result.character_deaths.map(row => row.characterId)),[first.id,second.id]);
  assert.deepEqual(plain(d.GM._epitaphs.map(row => row.characterId)),[first.id,second.id]);
  assert.equal(first.alive,false);
  assert.equal(second.alive,false);
  console.log('PASS death identity through strict prune, real sink, office/army cascades and epitaph; exact per-person deduplication');
}

async function mail(useLedger) {
  const { c, old, player, submit } = setup();
  if (!useLedger) delete c.TM.NPC.ActionLedger;
  const twinA = c.actor('twin-a', '双生', {location:'蜀州'});
  const twinB = c.actor('twin-b', '双生', {location:'吴州'});
  const unique = c.actor('unique', '乡官', {location:'蜀州'});
  const dead = c.actor('dead', '已殁', {location:'蜀州', alive:false});
  const near = c.actor('near', '近臣');
  const row = (content, fields) => ({content, type:'report', ...fields});
  await submit({npc_letters:[
    row('同名拒绝',{from:twinA.name}),
    row('坏编号拒绝',{fromId:'typo',from:unique.name}),
    row('编号分歧拒绝',{fromId:twinA.id,actorId:twinB.id,from:twinA.name}),
    row('称呼冲突拒绝',{fromId:unique.id,from:twinA.name}),
    row('故者拒绝',{fromId:dead.id,from:dead.name}),
    row('玩家拒绝',{fromId:player.id,from:player.name}),
    row('精确发信',{fromId:twinB.id,from:twinB.name}),
    row('编号发信',{fromId:twinA.id}),
    row('旧名兼容',{from:unique.name}),
    row('开局旧角色如今是NPC',{fromId:old.id,from:old.name}),
    row('当面改奏疏',{fromId:near.id,from:near.name}),
    null
  ]});
  const queued = Object.fromEntries(c.GM._pendingNpcLetters.map(l => [l.content,l.fromId]));
  assert.deepEqual(queued, {
    '精确发信':twinB.id, '编号发信':twinA.id, '旧名兼容':unique.id, '开局旧角色如今是NPC':old.id
  });
  assert.equal(c.GM.memorials.find(m => m.content === '当面改奏疏').fromId,near.id);
  c.load('tm-hongyan-office.js');
  c.calcLetterDays = (origin) => ({ 吴州:2, 蜀州:10, 远方:5 })[origin];
  const copyOfQueued = plain(c.GM._pendingNpcLetters);
  c.GM._pendingNpcLetters.push({from:twinA.name,fromId:'bad-id',content:'旧档坏编号不猜来处'});
  c._settleLettersAndTravel();
  const scheduled = c.GM.letters.find(l => l.content === '精确发信');
  assert.equal(scheduled.fromId,twinB.id);
  assert.equal(scheduled.fromLocation,'吴州','scheduled courier must take the stable sender’s origin');
  assert.equal(scheduled._travelDays,2);
  const count = (ch) => (ch._memory || []).filter(m => m.event.includes('精确发信')).length;
  assert.equal(count(twinB),1,'either writeback path remembers one posting, not a second memory on dispatch');
  assert.equal(count(twinA),0,'the sender’s namesake did not send the letter');
  assert.equal(count(player),0,'the recipient has not learned what is in the traveling letter');
  assert.equal(c.GM.letters.find(l => l.content === '编号发信').fromLocation,'蜀州');
  assert.equal(c.GM.letters.find(l => l.content === '旧档坏编号不猜来处').fromLocation,'远方');
  c.GM._pendingNpcLetters = copyOfQueued;
  c.letterDoctor();
  assert.equal(c.GM.letters.find(l => l._doctorFlushed && l.content === '精确发信').fromLocation,'吴州');
  console.log('PASS mail through ' + (useLedger?'real NPC action ledger':'legacy queue') + ': stable senders, correct courier origin, unique-name compatibility and runtime player guard');
}

(async () => {
  await deaths();
  await mail(true);
  await mail(false);
})().catch((err) => { console.error(err.stack); process.exitCode=1; });
