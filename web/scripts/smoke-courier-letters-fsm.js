#!/usr/bin/env node
// scripts/smoke-courier-letters-fsm.js — 驿递私信通用状态机行为回归（按日投递、真送达不编回信、收件人独立决断、实程回邮、附身双向回信、亡故/受限/断网不伪造）
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const WEB = path.resolve(__dirname, '..');
const { fixture } = require('./lib-npc-action-fixture');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}

function makeClockWorld() {
  const c = fixture();
  c.console = { ...console, log() {}, warn() {}, error() {} };
  c.localStorage = { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } };
  c.document = { readyState: 'complete', addEventListener() {}, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  c.addEventListener = () => {};
  c._$ = () => null;
  c.toast = () => {};
  c.deepClone = (v) => (v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v)));
  c.GameEventBus = { emit() {} };
  c.GameHooks = { on() {}, emit() {} };
  c.P.ai = { key: '' };
  c.P.conf = { gameMode: 'yanyi' };
  c.P.time = { year: 1200, startMonth: 1, startDay: 1, daysPerTurn: 30 };

  ['tm-sim-time.js', 'tm-utils.js', 'tm-change-queue.js', 'tm-indices.js', 'tm-courier-letters.js', 'tm-hongyan-office.js', 'tm-player-possess.js', 'tm-clock.js'].forEach(c.load);

  // Use deterministic travel distance: 4 days between different cities, 1 day same city
  c.calcLetterDays = (a, b, urg) => {
    if (!a || !b || a === b) return 1;
    if (urg === 'extreme') return 1;
    if (urg === 'urgent') return 2;
    return 4;
  };
  c.getCurrentGameDay = () => c.TM.SimTime.now(c.GM);
  c.GM.running = true;
  c.GM._capital = '中京';
  c.GM.turn = 1;
  c.GM.evtLog = [];
  c.GM.qijuHistory = [];
  c.GM.letters = [];
  c.GM._pendingNpcLetters = [];
  c.GM._courierStatus = {};
  c.TM.SimTime.ensure(c.GM);
  c.TM.Clock.enable(c.GM, { autoPause: { monthly: false, interaction: true } });

  const player = c.actor('p-main', '甲主', { location: '中京', isPlayer: true, officialTitle: '中书令' });
  const rcvA = c.actor('npc-a', '周同', { location: '东州', officialTitle: '节度使', loyalty: 80 });
  const rcvB = c.actor('npc-b', '周同', { location: '西州', officialTitle: '刺史', loyalty: 75 });
  const rcvDead = c.actor('npc-dead', '已故将', { location: '北州', alive: false });
  const rcvJail = c.actor('npc-jail', '系狱官', { location: '南州', alive: true, _imprisoned: true });
  c.GM.playerCharacterId = player.id;
  c.GM.playerInfo = { characterId: player.id, characterName: player.name, playerRole: 'character' };
  c.P.playerInfo = { characterId: player.id, characterName: player.name, factionName: '本朝' };
  c.buildIndices();
  return { c, player, rcvA, rcvB, rcvDead, rcvJail };
}

async function main() {
  await test('1. 时钟日拍先于时间线按日投信：在途严格限知、送达停在 delivered 不替人编回信、只记真收件人记忆', async () => {
    const { c, player, rcvA, rcvB } = makeClockWorld();
    const order = [];
    const origStep = c.TM.CourierLetters.stepDay;
    c.TM.CourierLetters.stepDay = function (...args) {
      order.push('courier');
      return origStep.apply(this, args);
    };
    c.TM.Timeline = {
      ensure() {},
      stats() { return { pending: 0, pendingPublic: 0, pendingReview: 0, history: 0 }; },
      advanceToDay() {
        order.push('timeline');
        return { dueCount: 0, executed: [], arrivals: [], deadlines: [], invalidated: [] };
      }
    };

    const body = '核查东州常平仓实储，请酌情具复';
    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: body, letterType: 'personal', urgency: 'normal' });
    assert.equal(c.GM.letters.length, 1);
    const lt = c.GM.letters[0];
    assert.equal(lt.toId, rcvA.id, 'targetIds resolves exact recipient despite namesake');
    assert.equal(lt.status, 'traveling');
    assert.equal(lt._courierMode, 'authentic');
    assert.equal(lt._courierPhase, 'in_transit');
    assert.equal(lt._deliveryDay, 4);

    // Days 1..3: still in transit, zero leak, cannot reply
    for (let d = 1; d <= 3; d++) {
      const r = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(r.ok, true);
      assert.equal(lt.status, 'traveling', `day ${d} must remain traveling`);
      assert.equal((rcvA._memory || []).length, 0, `day ${d} recipient must know nothing`);
      assert.equal((rcvB._memory || []).length, 0, `day ${d} namesake must know nothing`);
      assert.equal(c.TM.CourierLetters.canReply(c.GM, lt, rcvA), false, 'cannot reply before delivery');
      assert.equal(c.TM.CourierLetters.submitReply(c.GM, lt.id, { actorId: rcvA.id, content: '提前偷回' }).ok, false);
    }
    assert.deepEqual(order.slice(0, 2), ['courier', 'timeline'], 'courier step runs strictly before timeline on day tick');

    // Day 4: true delivery on exact day, NO forged reply!
    const r4 = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(r4.ok, true);
    assert.equal(lt.status, 'delivered', 'authentic delivery stops at delivered (never forged replying/returned)');
    assert.equal(lt._courierPhase, 'delivered_awaiting_decision');
    assert.equal(lt.reply, '', 'must NEVER fabricate canned reply text on delivery');
    assert.equal(lt._deliveredDay, 4);
    assert.equal((rcvA._memory || []).filter((m) => m.event.includes(body)).length, 1, 'exact recipient gets 1 receipt memory');
    assert.equal((rcvB._memory || []).filter((m) => m.event.includes(body)).length, 0, 'namesake gets 0 memory');
    assert.equal((player._memory || []).filter((m) => m.event.includes(body)).length, 1, 'sender gets no mirrored receipt');
    assert.equal(c.TM.CourierLetters.pendingRecipientInbox(c.GM, rcvA.id).length, 1);
    assert.equal(c.TM.CourierLetters.pendingRecipientInbox(c.GM, rcvB.id).length, 0);

    // Day 5: repeated day ticks remain idempotent (still delivered, no forged reply, memory still 1)
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(lt.status, 'delivered');
    assert.equal(lt.reply, '');
    assert.equal((rcvA._memory || []).filter((m) => m.event.includes(body)).length, 1);
  });

  await test('2. 收件人独立回信走真实回程并触发时钟交互自动暂停', async () => {
    const { c, player, rcvA } = makeClockWorld();
    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: '询东州粮储', letterType: 'personal', urgency: 'urgent' });
    const orig = c.GM.letters[0];
    // Urgent = 2 days
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(orig.status, 'delivered');

    // Recipient independently submits reply (urgent = 2 days return)
    const sub = c.TM.CourierLetters.submitReply(c.GM, orig.id, {
      actorId: rcvA.id,
      content: '东州实存仓粮六万石，账册另附。',
      urgency: 'urgent'
    });
    assert.equal(sub.ok, true);
    const ret = sub.replyLetter;
    assert.equal(ret.status, 'traveling');
    assert.equal(ret.fromId, rcvA.id);
    assert.equal(ret.toId, player.id);
    assert.equal(ret._replyingTo, orig.id);
    assert.equal(ret._deliveryDay, 4);
    assert.equal(orig._courierPhase, 'reply_in_transit');
    assert.equal(orig._replyLetterId, ret.id);

    // Turn on clock speed 1 to verify auto-pause triggers ONLY on arrival day (day 4), not day 3
    c.TM.Clock.setSpeed(1);
    try {
      const d3 = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(ret.status, 'traveling');
      assert.equal(d3.pauseReasons.length, 0, 'no pause while return letter is still in transit');
      assert.equal(c.TM.Clock.getState(c.GM).paused, false);

      const d4 = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(ret.status, 'returned', 'return letter arrives at player inbox');
      assert.equal(ret._playerRead, false);
      assert.equal(orig._courierPhase, 'replied');
      assert.equal(orig._repliedByLetterId, ret.id);
      assert.ok(d4.pauseReasons.some((r) => r.kind === 'interaction' && r.detail === 'new-letter'), 'arrival triggers interaction auto-pause');
      assert.equal(c.TM.Clock.getState(c.GM).paused, true, 'clock paused on return letter arrival');
    } finally {
      c.TM.Clock.pause('test-done');
    }
  });

  await test('3. 拒复、亡故、系狱与异步模型失败均绝不编造假回信', async () => {
    const { c, rcvA, rcvDead, rcvJail } = makeClockWorld();
    const d1 = c.TM.CourierLetters.dispatch(c.GM, { toChar: rcvA, content: '请表态', urgency: 'extreme' });
    const d2 = c.TM.CourierLetters.dispatch(c.GM, { toChar: rcvDead, content: '寄给亡故者', urgency: 'extreme' });
    const d3 = c.TM.CourierLetters.dispatch(c.GM, { toChar: rcvJail, content: '寄给系狱者', urgency: 'extreme' });
    assert.ok(d1.ok && !d2.ok && d3.ok, 'dispatch rejects dead recipient directly');

    // Simulate recipient dying while letter is in transit
    const dMid = c.TM.CourierLetters.dispatch(c.GM, { toChar: rcvA, content: '在途亡故测试', urgency: 'urgent' });
    const lDecline = d1.letter;
    const lJail = d3.letter;
    const lMid = dMid.letter;
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });

    // lJail delivered on day 1 -> recipient constrained -> no_reply, no forged reply
    assert.equal(lJail.status, 'delivered');
    assert.equal(lJail._courierPhase, 'no_reply');
    assert.equal(lJail._deliveryOutcome, 'recipient_constrained');
    assert.equal(lJail.reply, '');
    assert.equal(c.TM.CourierLetters.canReply(c.GM, lJail, rcvJail), false);

    // lDecline delivered on day 1 -> requestNpcReply fails on bad model output -> stays delivered_awaiting_decision!
    const badRes = await c.TM.CourierLetters.requestNpcReply(c.GM, lDecline.id, {
      call: async () => '这不是合法 JSON'
    });
    assert.equal(badRes.ok, false);
    assert.equal(lDecline._courierPhase, 'delivered_awaiting_decision', 'model error must not forge reply');
    assert.equal(lDecline.reply, '');

    // Model explicitly declines -> no_reply, zero forged text
    const decRes = await c.TM.CourierLetters.requestNpcReply(c.GM, lDecline.id, {
      call: async () => JSON.stringify({ action: 'decline', reason: '事涉敏感，暂不具复' })
    });
    assert.equal(decRes.ok, true);
    assert.equal(lDecline._courierPhase, 'no_reply');
    assert.equal(lDecline._replyDeclined, true);
    assert.equal(lDecline.reply, '');
    assert.equal(c.GM.letters.some((x) => x._replyingTo === lDecline.id), false);

    // Now rcvA dies before lMid arrives on day 2
    rcvA.alive = false;
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(lMid._courierPhase, 'no_reply');
    assert.equal(lMid._deliveryOutcome, 'recipient_unavailable');
    assert.equal(lMid.reply, '');
    assert.equal((rcvA._memory || []).filter((m) => m.event.includes('在途亡故测试')).length, 0, 'dead recipient gets 0 memory');
  });

  await test('4. 换角附身双向私信闭环：玩家A致信B → 送达 → 附身B见新信可回 → 真实回程抵达A信箱', async () => {
    const { c, player, rcvA } = makeClockWorld();
    const prevWin = global.window;
    global.window = c;
    try {
      const L = await import(pathToFileURL(path.join(WEB, 'ui', 'adapter', 'letters.js')).href);
      c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: '请密报东州边情', letterType: 'personal', urgency: 'extreme' });
      const orig = c.GM.letters[0];
      assert.equal(L.letter(orig.id).out, true);
      assert.equal(L.letter(orig.id).status, 'traveling');

      await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(orig.status, 'delivered');
      assert.equal(L.letter(orig.id).phase, 'delivered_awaiting_decision');
      assert.match(L.letter(orig.id).statusText, /待对方酌覆/);

      // Switch player perspective to recipient B (rcvA)
      player.isPlayer = false;
      rcvA.isPlayer = true;
      c.GM.playerCharacterId = rcvA.id;
      c.GM.playerInfo = { characterId: rcvA.id, characterName: rcvA.name, playerRole: 'character' };

      const boxB = L.inbox();
      const seenByB = boxB.fresh.find((x) => x.id === orig.id);
      assert.ok(seenByB, 'possessed recipient sees delivered letter in fresh inbox');
      assert.equal(seenByB.out, false);
      assert.equal(seenByB.can.reply, true, 'possessed recipient CAN reply to delivered letter even when originally player-sent');

      // B replies via NewUI adapter send()
      const sentReply = L.send({
        targets: [player.name],
        targetIds: [player.id],
        replyingTo: orig.id,
        content: '东州边备已固，详册附呈。',
        urgency: 'extreme',
        letterType: 'personal'
      });
      assert.equal(sentReply.ok, true);
      assert.equal(orig._playerReplied, true);
      assert.equal(orig._courierPhase, 'reply_in_transit');
      const retLetter = c.GM.letters.find((x) => x._replyingTo === orig.id);
      assert.ok(retLetter && retLetter.status === 'traveling' && retLetter.fromId === rcvA.id && retLetter.toId === player.id);

      // Switch back to A -> return letter is still in transit (content veiled)
      rcvA.isPlayer = false;
      player.isPlayer = true;
      c.GM.playerCharacterId = player.id;
      c.GM.playerInfo = { characterId: player.id, characterName: player.name, playerRole: 'character' };
      assert.equal(L.letter(retLetter.id).inFlight, true);
      assert.equal(L.letter(retLetter.id).content, '', 'return letter content stays hidden while in transit');

      // Advance 1 day -> return letter arrives in A's fresh inbox!
      await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      const arrived = L.letter(retLetter.id);
      assert.equal(arrived.inFlight, false);
      assert.equal(arrived.unread, true);
      assert.equal(arrived.content, '东州边备已固，详册附呈。');
      assert.equal(orig._courierPhase, 'replied');
      assert.equal(orig._repliedByLetterId, retLetter.id);
    } finally {
      global.window = prevWin;
    }
  });

  await test('5. 日拍自动触发 NPC 酌覆闭环：发信后只推日钟（不手调决策口）即自动调模型、实程回邮并停钟提醒', async () => {
    const { c, player, rcvA } = makeClockWorld();
    c.P.ai = { key: 'stub-live-key' };
    let aiCalls = 0;
    c.callAI = async (prompt) => {
      aiCalls++;
      assert.match(prompt, /核查东州军饷/);
      return JSON.stringify({ action: 'reply', content: '东州实存军饷四万两，谨此实报。', urgency: 'urgent' });
    };

    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: '核查东州军饷实存', letterType: 'personal', urgency: 'normal' });
    const orig = c.GM.letters[0];
    assert.equal(orig._deliveryDay, 4);

    // Days 1..3: in transit -> 0 model calls
    for (let d = 1; d <= 3; d++) {
      await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(aiCalls, 0, `day ${d} must not call AI before delivery`);
    }

    // Day 4: delivered -> clock automatically invokes NPC decision once -> dispatches real return leg (urgent = 2 days -> day 6)
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(aiCalls, 1, 'delivery day automatically invokes NPC decision exactly once');
    assert.equal(orig._courierPhase, 'reply_in_transit');
    const ret = c.GM.letters.find((x) => x._replyingTo === orig.id);
    assert.ok(ret && ret.status === 'traveling' && ret.fromId === rcvA.id && ret.toId === player.id);
    assert.equal(ret._deliveryDay, 6);

    // Day 5: still in transit, no duplicate AI call
    c.TM.Clock.setSpeed(1);
    try {
      const r5 = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(aiCalls, 1, 'no duplicate NPC decision calls');
      assert.equal(ret.status, 'traveling');
      assert.equal(r5.pauseReasons.length, 0);

      // Day 6: return letter arrives at player inbox and triggers interaction pause
      const r6 = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(ret.status, 'returned');
      assert.equal(ret.content, '东州实存军饷四万两，谨此实报。');
      assert.equal(orig._courierPhase, 'replied');
      assert.equal(orig._repliedByLetterId, ret.id);
      assert.ok(r6.pauseReasons.some((p) => p.kind === 'interaction' && p.detail === 'new-letter'));
    } finally {
      c.TM.Clock.pause('test-done');
    }
  });

  await test('6. 反向路径一致性：玩家回函抵 NPC 后原信改标已复；换角后原寄件人亡故绝不标已回', async () => {
    const { c, player, rcvA } = makeClockWorld();

    // 6A: NPC initiates incoming letter -> arrives at player -> player replies -> reply arrives at NPC -> parent becomes replied!
    c.GM._pendingNpcLetters.push({ from: rcvA.name, fromId: rcvA.id, to: player.name, toId: player.id, content: '请示东州屯田章程', urgency: 'extreme' });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true }); // day 1 flushed (deliveryDay = 2)
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true }); // day 2 delivered to player
    const incoming = c.GM.letters[0];
    assert.equal(incoming.status, 'returned');
    assert.equal(incoming.fromId, rcvA.id);

    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], replyingTo: incoming.id, content: '准按旧例屯田，速办。', urgency: 'extreme' });
    assert.equal(incoming._courierPhase, 'reply_in_transit');
    const playerReply = c.GM.letters.find((x) => x._replyingTo === incoming.id);
    assert.ok(playerReply && playerReply.status === 'traveling' && playerReply._replyExpected === false);

    // Day 3: player reply reaches NPC -> parent transitions cleanly from reply_in_transit -> replied!
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(playerReply.status, 'delivered');
    assert.equal(incoming._courierPhase, 'replied', 'parent incoming letter must update from reply_in_transit to replied on NPC delivery');
    assert.equal(incoming._repliedByLetterId, playerReply.id);
    assert.equal(c.TM.CourierLetters.phaseOf(incoming, c.GM), 'replied');
    assert.match(c.TM.CourierLetters.statusText(incoming, 'in', c.GM), /已复/);

    // 6B: Player A sends letter to B -> delivered -> switch to B -> B replies -> A dies in transit -> parent MUST NOT be marked replied!
    const { c: c2, player: pA, rcvA: pB } = makeClockWorld();
    c2.sendLetter({ targets: [pB.name], targetIds: [pB.id], content: '速赴中京议事', urgency: 'extreme' });
    const origAB = c2.GM.letters[0];
    await c2.TM.Clock.stepDay(c2.GM, { silent: true, skipMonthly: true }); // day 1 delivered to B

    // Possess B and reply to A (urgent = 2 days -> arrives day 3)
    pA.isPlayer = false; pB.isPlayer = true;
    c2.GM.playerCharacterId = pB.id;
    c2.GM.playerInfo = { characterId: pB.id, characterName: pB.name, playerRole: 'character' };
    c2.sendLetter({ targets: [pA.name], targetIds: [pA.id], replyingTo: origAB.id, content: '遵命即刻启程', urgency: 'urgent' });
    const replyBA = c2.GM.letters.find((x) => x._replyingTo === origAB.id);
    assert.equal(origAB._courierPhase, 'reply_in_transit');

    // Original sender A dies before replyBA arrives!
    pA.alive = false;
    await c2.TM.Clock.stepDay(c2.GM, { silent: true, skipMonthly: true }); // day 2
    await c2.TM.Clock.stepDay(c2.GM, { silent: true, skipMonthly: true }); // day 3 arrival attempt
    assert.equal(replyBA._deliveryOutcome, 'recipient_unavailable');
    assert.notEqual(origAB._courierPhase, 'replied', 'undeliverable reply to dead sender must NEVER mark original replied');
    assert.equal(origAB._courierPhase, 'no_reply');
    assert.equal(origAB._deliveryOutcome, 'reply_recipient_unavailable');
    assert.equal(c2.TM.CourierLetters.phaseOf(origAB, c2.GM), 'no_reply');
    assert.match(c2.TM.CourierLetters.statusText(origAB, 'out', c2.GM), /已故|未能交付/);
  });

  await test('7. 同名人物回复：不误投、不假报成功，新旧 UI 均按稳定 fromId 准确投给第二个同名人物', async () => {
    const { c, player, rcvA, rcvB } = makeClockWorld();
    const toasts = [];
    c.toast = (m) => toasts.push(String(m));
    c.GM._pendingNpcLetters.push({ from: rcvB.name, fromId: rcvB.id, to: player.name, toId: player.id, content: '西州周同呈报边情', urgency: 'extreme' });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    const letterFromB = c.GM.letters[0];
    assert.equal(letterFromB.from, '周同');
    assert.equal(letterFromB.fromId, rcvB.id);

    // 7A: Submitting wrong namesake ID (rcvA.id) against letterFromB MUST reject with 0 added letters AND must NOT toast success!
    const beforeCount = c.GM.letters.length;
    const beforeMem = (player._memory || []).length;
    const beforeQiju = (c.GM.qijuHistory || []).length;
    toasts.length = 0;
    c.sendLetter({ targets: ['周同'], targetIds: [rcvA.id], replyingTo: letterFromB.id, content: '错投给第一个同名周同', urgency: 'normal' });
    assert.equal(c.GM.letters.length, beforeCount, 'wrong namesake ID adds 0 letters');
    assert.equal((player._memory || []).length, beforeMem, 'rejected send writes 0 player memory');
    assert.equal((c.GM.qijuHistory || []).length, beforeQiju, 'rejected send writes 0 Qiju');
    assert.equal(toasts.some((t) => t.includes('信函已发出')), false, 'rejected send must NEVER falsely toast success');
    assert.equal(toasts.some((t) => /不符|未发出/.test(t)), true, 'rejected send surfaces honest failure toast');

    // 7B: New UI adapter person(from, fromId) & thread(from, fromId) & send() accurately target second namesake rcvB
    const prevWin = global.window;
    global.window = c;
    try {
      const L = await import(pathToFileURL(path.join(WEB, 'ui', 'adapter', 'letters.js')).href + '?suite=7');
      const viewB = L.letter(letterFromB.id);
      assert.equal(viewB.fromId, rcvB.id);
      const resolvedP = L.person(viewB.from, viewB.fromId);
      assert.equal(resolvedP.id, rcvB.id, 'L.person(name, id) must select second namesake by stable ID');
      assert.equal(resolvedP.location, '西州');
      assert.equal(L.thread(resolvedP.name, resolvedP.id).length, 1);
      assert.equal(L.thread(rcvA.name, rcvA.id).length, 0, 'first namesake thread must not mix second namesake letters');

      toasts.length = 0;
      const sentOk = L.send({ targets: [resolvedP.name], targetIds: [resolvedP.id], replyingTo: letterFromB.id, content: '准西州周同所请', urgency: 'normal', letterType: 'personal' });
      assert.equal(sentOk.ok, true);
      assert.equal(sentOk.count, 1);
      const outB = c.GM.letters.find((x) => x._replyingTo === letterFromB.id);
      assert.ok(outB && outB.toId === rcvB.id && outB.toLocation === '西州', 'reply lands on exact second namesake');
      assert.equal(toasts.some((t) => t.includes('信函已发出')), true);
    } finally {
      global.window = prevWin;
    }

    // 7C: Old UI _ltReplyToNpc records _pendingLetterToId so sendLetter() targets exact second namesake
    c.GM._pendingNpcLetters.push({ from: rcvB.name, fromId: rcvB.id, to: player.name, toId: player.id, content: '西州周同再报', urgency: 'extreme' });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    const letterFromB2 = c.GM.letters.find((x) => x.content === '西州周同再报');
    c._ltReplyToNpc(letterFromB2.id);
    assert.equal(c.GM._pendingLetterToId, rcvB.id);
    const fakeTa = { value: '旧面板回复西州周同', focus() {}, placeholder: '' };
    c._$ = (id) => (id === 'letter-textarea' ? fakeTa : null);
    c.renderLetterPanel = () => {};
    c.sendLetter();
    const outB2 = c.GM.letters.find((x) => x._replyingTo === letterFromB2.id);
    assert.ok(outB2 && outB2.toId === rcvB.id && outB2.toLocation === '西州', 'Old UI reply targets exact second namesake');
  });

  await test('8. 旧档回函兼容：尚无正文旧回函不空返且必走原有验伪分支，无旧结算器时不提前吞掉', async () => {
    const { c, player, rcvA } = makeClockWorld();
    // Legacy save with forged original letter + legacy verification letter in status='replying' with empty reply body
    const origForged = {
      id: 'leg-forged', from: '玩家', fromId: player.id, to: rcvA.name, toId: rcvA.id,
      content: '旧档密令', reply: '伪造回信', status: 'returned', _isForged: true, _forgedRevealed: false
    };
    const verifyLegacy = {
      id: 'leg-verify', from: '玩家', fromId: player.id, to: rcvA.name, toId: rcvA.id,
      content: '遣使核实前函真伪', reply: '', status: 'replying', _verifyTarget: origForged.id,
      _sentDay: 0, _deliveryDay: 1, _replyDay: 2, sentTurn: 1, deliveryTurn: 1, replyTurn: 1
    };
    const emptyLegacy = {
      id: 'leg-empty', from: '玩家', fromId: player.id, to: rcvA.name, toId: rcvA.id,
      content: '旧档寻常问候', reply: '', status: 'replying',
      _sentDay: 0, _deliveryDay: 1, _replyDay: 2, sentTurn: 1, deliveryTurn: 1, replyTurn: 1
    };
    c.GM.letters.push(origForged, verifyLegacy, emptyLegacy);

    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true }); // day 1
    assert.equal(verifyLegacy.status, 'replying');
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true }); // day 2 arrival
    assert.equal(verifyLegacy.status, 'returned');
    assert.equal(origForged._forgedRevealed, true, 'legacy verification branch MUST reveal forged letter');
    assert.match(verifyLegacy.reply, /伪造/, 'legacy verification reply must contain forgery disclosure');
    assert.equal(emptyLegacy.status, 'returned');
    assert.ok(emptyLegacy.reply.trim().length > 0 && emptyLegacy._fallbackReply === true, 'empty legacy reply receives fallback body instead of blank returned');

    // Without legacy settler loaded, empty-body or _verifyTarget legacy replying letter must NOT be marked returned
    const { c: cIso, player: pIso, rcvA: rIso } = makeClockWorld();
    cIso._ltSettleLegacyReplyArrival = undefined;
    const isoVerify = {
      id: 'iso-v', from: '玩家', fromId: pIso.id, to: rIso.name, toId: rIso.id,
      content: '核实', reply: '', status: 'replying', _verifyTarget: 'x', _replyDay: 1
    };
    cIso.GM.letters.push(isoVerify);
    await cIso.TM.Clock.stepDay(cIso.GM, { silent: true, skipMonthly: true });
    assert.equal(isoVerify.status, 'replying', 'without legacy settler, empty/verify legacy reply stays replying instead of bypassing verification');
  });

  await test('9. 传统回合入口闭环：开新裁判、关日钟，经正式 SettlementPipeline 回合结算推进日期即可自动送达、触发 NPC 酌覆并收真回函', async () => {
    const { c, player, rcvA } = makeClockWorld();
    const savedCalcDays = c.calcLetterDays;
    const registeredSteps = [];
    c.SettlementPipeline = {
      register(id, label, fn) { registeredSteps.push({ id, label, fn }); },
      runAll() { registeredSteps.forEach((s) => s.fn()); }
    };
    c.load('tm-hongyan-office.js');
    c.calcLetterDays = savedCalcDays;
    c.load('tm-referee-harness.js');
    assert.ok(registeredSteps.some((s) => s.id === 'letters'), 'formal letters step registered into SettlementPipeline');
    c.TM.Clock.disable(c.GM);
    assert.equal(c.GM.clock.enabled, false, 'clock must be OFF for traditional turn regression');
    c.P.conf.refereeModeEnabled = true;
    c.P.ai = { key: 'stub-traditional-key' };

    let aiCalls = 0;
    c.callAI = async (prompt) => {
      aiCalls++;
      assert.match(prompt, /查报东州秋粮/);
      return JSON.stringify({ action: 'reply', content: '东州秋粮已足数入仓，特此具复。', urgency: 'urgent' });
    };

    // Start at day 2 via real TM.SimTime, send letter -> _deliveryDay = 6 (4 days normal)
    c.TM.SimTime.advanceDay(c.GM, 2);
    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: '查报东州秋粮实收', letterType: 'personal', urgency: 'normal' });
    const orig = c.GM.letters[0];
    assert.equal(orig._courierMode, 'authentic');
    assert.equal(orig._deliveryDay, 6);

    // Traditional turn 1 at day 2 -> still traveling, 0 model calls; advance to day 32
    c.SettlementPipeline.runAll();
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    assert.equal(orig.status, 'traveling');
    assert.equal(aiCalls, 0);

    // Traditional turn 2 at day 32 -> delivered + auto-triggers NPC decision -> dispatches return leg (_sentDay=32, _deliveryDay=34)
    const iv1 = c.TM.SimTime.prepare(c.GM);
    c.GM.turn++;
    c.TM.SimTime.commit(c.GM, iv1);
    assert.equal(c.TM.SimTime.now(c.GM), 32);
    c.SettlementPipeline.runAll();
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    assert.equal(orig.status, 'delivered');
    assert.equal(aiCalls, 1, 'traditional turn settlement must automatically invoke NPC decision once');
    assert.equal(orig._courierPhase, 'reply_in_transit');
    const ret = c.GM.letters.find((x) => x._replyingTo === orig.id);
    assert.ok(ret && ret.status === 'traveling' && ret.fromId === rcvA.id && ret.toId === player.id);
    assert.equal(ret._sentDay, 32);
    assert.equal(ret._deliveryDay, 34);

    // Traditional turn 3 at day 62 -> return leg arrives in player inbox, parent becomes replied, no duplicate model call
    const iv2 = c.TM.SimTime.prepare(c.GM);
    c.GM.turn++;
    c.TM.SimTime.commit(c.GM, iv2);
    assert.equal(c.TM.SimTime.now(c.GM), 62);
    c.SettlementPipeline.runAll();
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    assert.equal(aiCalls, 1, 'no duplicate NPC decision calls on later turns');
    assert.equal(ret.status, 'returned');
    assert.equal(ret.content, '东州秋粮已足数入仓，特此具复。');
    assert.equal(orig._courierPhase, 'replied');
    assert.equal(orig._repliedByLetterId, ret.id);

    // Advance to day 92 -> remains idempotent
    const iv3 = c.TM.SimTime.prepare(c.GM);
    c.GM.turn++;
    c.TM.SimTime.commit(c.GM, iv3);
    c.SettlementPipeline.runAll();
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    assert.equal(c.TM.SimTime.now(c.GM), 92);
    assert.equal(aiCalls, 1);
  });

  await test('10. 回程终态核验：回函追回/被截不再停在「回函在途」；原寄件人已故且仍为当前视角时不误报送达或停钟', async () => {
    // 10A: Reply recalled in clock mode -> parent reverts from reply_in_transit to delivered_awaiting_decision & can reply again
    const { c, player, rcvA } = makeClockWorld();
    c.GM._pendingNpcLetters.push({ from: rcvA.name, fromId: rcvA.id, to: player.name, toId: player.id, content: '请示边仓调拨', urgency: 'extreme' });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    const inc = c.GM.letters[0];
    assert.equal(inc.status, 'returned');

    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], replyingTo: inc.id, content: '先发一函再追回', urgency: 'normal' });
    const rep = c.GM.letters.find((x) => x._replyingTo === inc.id);
    assert.equal(inc._courierPhase, 'reply_in_transit');
    c.renderLetterPanel = () => {};
    c._ltRecall(rep.id);
    rep._recallChance = 1;
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(rep.status, 'recalled');
    assert.equal(inc._courierPhase, 'delivered_awaiting_decision', 'recalled reply must clear parent reply_in_transit');
    assert.equal(c.TM.CourierLetters.phaseOf(inc, c.GM), 'delivered_awaiting_decision');
    assert.doesNotMatch(c.TM.CourierLetters.statusText(inc, 'in', c.GM), /回函在途/);
    assert.doesNotMatch(c._ltGetStatusText(inc, 'in'), /回函在途/);
    assert.equal(c.TM.CourierLetters.canReply(c.GM, inc, player), true, 'player can send a new reply after recalling previous reply');

    // 10B: Reply recalled in traditional turn settlement -> same parent state cleanup
    const { c: cTrad, player: pTrad, rcvA: rTrad } = makeClockWorld();
    cTrad.TM.Clock.disable(cTrad.GM);
    cTrad.P.conf.authenticCourierLetters = true;
    const incT = {
      id: 'inc-t', from: rTrad.name, fromId: rTrad.id, to: pTrad.name, toId: pTrad.id,
      content: '传统回合来函', status: 'returned', _npcInitiated: true, _courierMode: 'authentic',
      _courierPhase: 'delivered_awaiting_decision', _playerRead: true
    };
    cTrad.GM.letters.push(incT);
    cTrad.sendLetter({ targets: [rTrad.name], targetIds: [rTrad.id], replyingTo: incT.id, content: '传统回函将追回', urgency: 'normal' });
    const repT = cTrad.GM.letters.find((x) => x._replyingTo === incT.id);
    repT._recallSent = true;
    repT._recallChance = 1;
    cTrad._settleLettersAndTravel();
    assert.equal(repT.status, 'recalled');
    assert.equal(incT._courierPhase, 'delivered_awaiting_decision');
    assert.doesNotMatch(cTrad.TM.CourierLetters.statusText(incT, 'in', cTrad.GM), /回函在途/);

    // 10C: Reply intercepted -> parent moves from reply_in_transit to no_reply (reply_intercepted)
    const { c: cInt, player: pInt, rcvA: rInt } = makeClockWorld();
    cInt.P.conf.gameMode = 'strict_hist';
    cInt._ltCalcInterceptRate = () => 1;
    cInt._ltDoIntercept = (l) => { l.status = 'intercepted'; l.interceptedBy = '敌骑'; };
    const incI = {
      id: 'inc-i', from: rInt.name, fromId: rInt.id, to: pInt.name, toId: pInt.id,
      content: '请报军情', status: 'returned', _npcInitiated: true, _courierMode: 'authentic',
      _courierPhase: 'delivered_awaiting_decision', _playerRead: true
    };
    cInt.GM.letters.push(incI);
    cInt.sendLetter({ targets: [rInt.name], targetIds: [rInt.id], replyingTo: incI.id, content: '机密回函', urgency: 'extreme' });
    assert.equal(incI._courierPhase, 'reply_in_transit');
    await cInt.TM.Clock.stepDay(cInt.GM, { silent: true, skipMonthly: true });
    assert.equal(incI._courierPhase, 'no_reply');
    assert.equal(incI._deliveryOutcome, 'reply_intercepted');
    assert.doesNotMatch(cInt.TM.CourierLetters.statusText(incI, 'in', cInt.GM), /回函在途/);

    // 10C-2: Real _ltDoIntercept with forced Math.random=0 (hits <0.3 intercepted_forging branch) in BOTH Clock & Traditional modes!
    for (const clockOn of [true, false]) {
      const { c: cFg, player: pFg, rcvA: rFg } = makeClockWorld();
      if (!clockOn) {
        cFg.TM.Clock.disable(cFg.GM);
        cFg.P.conf.authenticCourierLetters = true;
      }
      cFg.P.conf.gameMode = 'strict_hist';
      cFg.TM.Factions = { relationTo: (f) => (f && f.playerRelation) || 0 };
      cFg.GM.facs = [{ id: 'f-hostile', name: '北虏', isPlayer: false, playerRelation: -90 }];
      cFg._ltCalcInterceptRate = () => 1;
      const origRand = cFg.Math.random;
      cFg.Math.random = () => 0; // guarantees both intercept (<1) AND _ltDoIntercept's <0.3 forge roll
      try {
        const incF = {
          id: 'inc-fg', from: rFg.name, fromId: rFg.id, to: pFg.name, toId: pFg.id,
          content: '急问边军调动', status: 'returned', _npcInitiated: true, _courierMode: 'authentic',
          _courierPhase: 'delivered_awaiting_decision', _playerRead: true
        };
        cFg.GM.letters.push(incF);
        cFg.sendLetter({ targets: [rFg.name], targetIds: [rFg.id], replyingTo: incF.id, content: '密复调兵方略', urgency: 'extreme' });
        const repF = cFg.GM.letters.find((x) => x._replyingTo === incF.id);
        assert.equal(incF._courierPhase, 'reply_in_transit');
        if (clockOn) {
          await cFg.TM.Clock.stepDay(cFg.GM, { silent: true, skipMonthly: true });
        } else {
          cFg.TM.SimTime.advanceDay(cFg.GM, 5);
          cFg._settleLettersAndTravel();
        }
        assert.equal(repF.status, 'intercepted', `real _ltDoIntercept on authentic reply (${clockOn ? 'clock' : 'trad'}) must not leave intercepted_forging`);
        assert.equal(incF._courierPhase, 'no_reply', `parent must leave reply_in_transit (${clockOn ? 'clock' : 'trad'})`);
        assert.equal(incF._deliveryOutcome, 'reply_intercepted');
        assert.equal(cFg.TM.CourierLetters.phaseOf(incF, cFg.GM), 'no_reply');
        assert.doesNotMatch(cFg.TM.CourierLetters.statusText(incF, 'in', cFg.GM), /回函在途/);
      } finally {
        cFg.Math.random = origRand;
      }
    }

    // 10C-3: Custom/legacy interceptor setting intercepted_forging on reply leg STILL resolves parent out of reply_in_transit!
    {
      const { c: cLegF, player: pLegF, rcvA: rLegF } = makeClockWorld();
      cLegF.P.conf.gameMode = 'strict_hist';
      cLegF._ltCalcInterceptRate = () => 1;
      cLegF._ltDoIntercept = (l) => { l.status = 'intercepted_forging'; l._forgedReply = true; l.interceptedBy = '敌骑'; };
      const incLF = {
        id: 'inc-lf', from: rLegF.name, fromId: rLegF.id, to: pLegF.name, toId: pLegF.id,
        content: '问询', status: 'returned', _npcInitiated: true, _courierMode: 'authentic',
        _courierPhase: 'delivered_awaiting_decision', _playerRead: true
      };
      cLegF.GM.letters.push(incLF);
      cLegF.sendLetter({ targets: [rLegF.name], targetIds: [rLegF.id], replyingTo: incLF.id, content: '回函', urgency: 'extreme' });
      await cLegF.TM.Clock.stepDay(cLegF.GM, { silent: true, skipMonthly: true });
      assert.equal(incLF._courierPhase, 'no_reply');
      assert.equal(incLF._deliveryOutcome, 'reply_intercepted');
      assert.doesNotMatch(cLegF.TM.CourierLetters.statusText(incLF, 'in', cLegF.GM), /回函在途/);
    }

    // 10D: Dead original sender STILL current player perspective (dir === 'in') -> MUST NOT mark arrived, replied, readable, or pause clock!
    const { c: cDead, player: pDead, rcvA: rDead } = makeClockWorld();
    cDead.sendLetter({ targets: [rDead.name], targetIds: [rDead.id], content: '请速复', urgency: 'extreme' });
    const origD = cDead.GM.letters[0];
    await cDead.TM.Clock.stepDay(cDead.GM, { silent: true, skipMonthly: true }); // day 1 delivered to rDead
    const subD = cDead.TM.CourierLetters.submitReply(cDead.GM, origD.id, {
      actorId: rDead.id, content: '已遵办·机密正文不得泄露给已故视角', urgency: 'extreme'
    });
    assert.equal(subD.ok, true);
    const retD = subD.replyLetter;
    // Original sender dies while STILL remaining current player perspective!
    pDead.alive = false;
    assert.equal(cDead.GM.playerCharacterId, pDead.id);
    cDead.TM.Clock.setSpeed(1);
    const prevWinDead = global.window;
    global.window = cDead;
    try {
      const rDay = await cDead.TM.Clock.stepDay(cDead.GM, { silent: true, skipMonthly: true }); // day 2 arrival attempt
      assert.equal(retD.status, 'undelivered', 'dead current-player perspective must mark reply undelivered');
      assert.equal(retD._deliveryOutcome, 'recipient_unavailable');
      assert.equal(retD._courierPhase, 'no_reply');
      assert.equal(retD._arrivalAnnounced, undefined, 'must not announce arrival for dead recipient');
      assert.equal(origD._courierPhase, 'no_reply', 'parent must transition to no_reply instead of replied');
      assert.equal(origD._deliveryOutcome, 'reply_recipient_unavailable');
      assert.equal(rDay.pauseReasons.some((p) => p.detail === 'new-letter'), false, 'undeliverable reply must not trigger new-letter pause');
      // Inbox route & NewUI adapter MUST NOT expose undelivered body as readable!
      const rtDead = cDead._ltPlayerRoute(cDead.GM);
      assert.equal(rtDead(retD), '', 'undelivered reply must not route into dead perspective inbox');
      assert.equal(rtDead.readable(retD), '', 'undelivered reply body must NOT be readable in inbox');
      const LDead = await import(pathToFileURL(path.join(WEB, 'ui', 'adapter', 'letters.js')).href + '?suite=dead10d');
      assert.equal(LDead.letter(retD.id), null, 'NewUI adapter must not expose undelivered reply body');
      assert.equal(LDead.inbox().fresh.some((x) => x.id === retD.id), false);
      assert.equal(LDead.unreadTotal(), 0);
    } finally {
      global.window = prevWinDead;
      cDead.TM.Clock.pause('test-done');
    }

    // Also verify traditional _settleLettersAndTravel Section 3 does NOT revive dead dir==='in' reply!
    const { c: cDeadT, player: pDeadT, rcvA: rDeadT } = makeClockWorld();
    cDeadT.TM.Clock.disable(cDeadT.GM);
    cDeadT.P.conf.authenticCourierLetters = true;
    const origDT = {
      id: 'orig-dt', from: pDeadT.name, fromId: pDeadT.id, to: rDeadT.name, toId: rDeadT.id,
      content: '传统问讯', status: 'delivered', _courierMode: 'authentic', _courierPhase: 'reply_in_transit'
    };
    const retDT = {
      id: 'ret-dt', from: rDeadT.name, fromId: rDeadT.id, to: pDeadT.name, toId: pDeadT.id,
      content: '传统回函', status: 'traveling', _npcInitiated: true, _replyingTo: origDT.id,
      _courierMode: 'authentic', _courierPhase: 'in_transit', _deliveryDay: 1, _playerRead: false
    };
    origDT._replyLetterId = retDT.id;
    cDeadT.GM.letters.push(origDT, retDT);
    pDeadT.alive = false;
    cDeadT.TM.SimTime.advanceDay(cDeadT.GM, 5);
    cDeadT._settleLettersAndTravel();
    assert.equal(retDT.status, 'undelivered', 'traditional settlement must mark dead recipient_unavailable as undelivered');
    assert.equal(retDT._deliveryOutcome, 'recipient_unavailable');
    assert.equal(origDT._courierPhase, 'no_reply');
    assert.equal(cDeadT._ltPlayerRoute(cDeadT.GM).readable(retDT), '', 'traditional dead perspective inbox must not mark undelivered readable');
  });

  await test('11. 挂起模型不阻塞当日时间线，也不导致下一日拍返回 busy 或重复发包', async () => {
    const { c, rcvA } = makeClockWorld();
    c.P.ai = { key: 'stub-hanging-key' };
    let hangCalls = 0;
    c.callAI = () => {
      hangCalls++;
      return new Promise(() => {}); // intentionally never resolves
    };
    const timelineDays = [];
    c.TM.Timeline = {
      ensure() {},
      stats() { return { pending: 0, pendingPublic: 0, pendingReview: 0, history: 0 }; },
      advanceToDay(_G, day) {
        timelineDays.push(day);
        return { dueCount: 0, executed: [], arrivals: [], deadlines: [], invalidated: [] };
      }
    };

    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: '测试挂起模型不卡日钟', urgency: 'extreme' });
    const orig = c.GM.letters[0];
    assert.equal(orig._deliveryDay, 1);

    // Day 1: letter delivers and kicks hanging model asynchronously -> stepDay resolves immediately & timeline runs!
    const d1 = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(d1.ok, true, 'stepDay must resolve immediately even when NPC decision model hangs');
    assert.deepEqual(timelineDays, [1], 'today timeline must execute without waiting for remote model');
    assert.equal(hangCalls, 1, 'hanging model kicked once');

    // Day 2: next stepDay must NOT return busy, must advance timeline to day 2, and must NOT duplicate the in-flight call!
    const d2 = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(d2.ok, true, 'next stepDay must NOT return busy while NPC decision is hanging');
    assert.notEqual(d2.reason, 'busy');
    assert.deepEqual(timelineDays, [1, 2], 'day 2 timeline runs normally');
    assert.equal(hangCalls, 1, 'in-flight hanging letter must not be called twice');
  });

  await test('12. 异步延迟回信日期：第 1 日发起决策、第 5 日才生成回信时，按第 5 日起程而非倒填第 1 日跳过回程', async () => {
    const { c, rcvA } = makeClockWorld();
    c.P.ai = { key: 'stub-delayed-key' };
    let resolveModel = null;
    c.callAI = () => new Promise((resolve) => { resolveModel = resolve; });

    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: '请核实边关库存', urgency: 'extreme' });
    const orig = c.GM.letters[0];
    assert.equal(orig._deliveryDay, 1);

    // Day 1: delivered and decision kicked, model stays pending while clock advances to day 5
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(typeof resolveModel, 'function');
    for (let d = 2; d <= 5; d++) {
      const r = await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(r.ok, true);
    }
    assert.equal(c.TM.SimTime.now(c.GM), 5);

    // Resolve on Day 5 with extreme urgency (1 day travel) -> MUST dispatch on day 5 and arrive on day 6, NOT backdated to day 1/2!
    resolveModel(JSON.stringify({ action: 'reply', content: '第五日方核清库册，谨此具复。', urgency: 'extreme' }));
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    const ret = c.GM.letters.find((x) => x._replyingTo === orig.id);
    assert.ok(ret, 'delayed reply letter created');
    assert.equal(ret._sentDay, 5, 'delayed async reply must record live dispatch day (5), not stale kick day (1)');
    assert.equal(ret._deliveryDay, 6, 'delayed async reply must travel full return distance (5 + 1 = 6)');
    assert.equal(ret.status, 'traveling', 'reply must still be in transit on day 5');
    assert.equal(orig._courierPhase, 'reply_in_transit');

    // Day 6: return leg arrives cleanly
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(ret.status, 'returned');
    assert.equal(orig._courierPhase, 'replied');
  });

  await test('13. 两封信交叠决策队列：前封挂起至次日且后封已被次日拍试过失败时，后封绝不同日重发或倒写重试日', async () => {
    const { c, rcvA, rcvB } = makeClockWorld();
    c.P.ai = { key: 'stub-overlap-key' };
    let resolveL1 = null;
    let callsL1 = 0;
    let callsL2 = 0;
    let failL2 = true;
    c.callAI = (prompt) => {
      if (prompt.includes('信一正文')) {
        callsL1++;
        return new Promise((resolve) => { resolveL1 = resolve; });
      }
      if (prompt.includes('信二正文')) {
        callsL2++;
        if (failL2) return Promise.resolve('非 JSON 触发首次失败');
        return Promise.resolve(JSON.stringify({ action: 'decline', reason: '冷却满后复核暂不具复' }));
      }
      return Promise.resolve('unexpected');
    };

    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: '信一正文', urgency: 'extreme' });
    c.sendLetter({ targets: [rcvB.name], targetIds: [rcvB.id], content: '信二正文', urgency: 'extreme' });
    const l1 = c.GM.letters[0];
    const l2 = c.GM.letters[1];

    // Day 1: both delivered; Day 1 batch starts L1 (pending), L2 waits behind L1
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(callsL1, 1);
    assert.equal(callsL2, 0);
    assert.equal(typeof resolveL1, 'function');

    // Day 2: L1 still pending -> Day 2 kick picks up L2 -> L2 fails once on Day 2 (attempts=1, lastDay=2)
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(callsL2, 1, 'Day 2 invokes L2 once');
    assert.equal(l2._npcDecisionAttempts, 1);
    assert.equal(l2._npcDecisionLastDay, 2);

    // Still Day 2: now L1 resolves -> Day 1 batch resumes to item #2 (L2) and MUST skip L2 instead of double-calling or backdating!
    resolveL1(JSON.stringify({ action: 'decline', reason: '信一暂不具复' }));
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    assert.equal(callsL1, 1);
    assert.equal(callsL2, 1, 'overlapping Day 1 batch MUST NOT call L2 a second time on Day 2');
    assert.equal(l2._npcDecisionAttempts, 1, 'L2 must retain its second retry attempt instead of burning both on Day 2');
    assert.equal(l2._npcDecisionLastDay, 2, 'L2 retry date must NEVER roll backward from 2 to 1');

    // Day 3 & Day 4: cooldown (< 2 + 3) still holds -> 0 calls
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(callsL2, 1);

    // Day 5 (2 + 3): cooldown elapsed -> L2 cleanly uses its 2nd attempt and settles
    failL2 = false;
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    assert.equal(callsL2, 2);
    assert.equal(l2._npcDecisionAttempts, 2);
    assert.equal(l2._npcDecisionLastDay, 5);
    assert.equal(l2._courierPhase, 'no_reply');
  });

  await test('14. 被截真实回函推进 65 日绝不被旧版 60 日自愈误转为已回或可读', async () => {
    const { c, player, rcvA } = makeClockWorld();
    c.TM.Clock.disable(c.GM);
    c.P.conf.authenticCourierLetters = true;
    c.P.conf.gameMode = 'strict_hist';
    c.TM.Factions = { relationTo: (f) => (f && f.playerRelation) || 0 };
    c.GM.facs = [{ id: 'f-enemy', name: '敌部', isPlayer: false, playerRelation: -90 }];
    c._ltCalcInterceptRate = () => 1;
    const origRand = c.Math.random;
    c.Math.random = () => 0;
    try {
      const inc = {
        id: 'inc-65', from: rcvA.name, fromId: rcvA.id, to: player.name, toId: player.id,
        content: '东州军情急报', status: 'returned', _npcInitiated: true, _courierMode: 'authentic',
        _courierPhase: 'delivered_awaiting_decision', _playerRead: true
      };
      c.GM.letters.push(inc);
      c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], replyingTo: inc.id, content: '密复东州方略', urgency: 'extreme' });
      const rep = c.GM.letters.find((x) => x._replyingTo === inc.id);
      assert.equal(rep._deliveryDay, 1);

      // Day 2: intercepted during traditional settlement
      c.TM.SimTime.advanceDay(c.GM, 2);
      c._settleLettersAndTravel();
      assert.equal(rep.status, 'intercepted');
      assert.equal(inc._courierPhase, 'no_reply');
      assert.equal(inc._deliveryOutcome, 'reply_intercepted');

      // Advance to Day 65 (> _deliveryDay + 60): legacy 60-day auto-heal MUST NOT flip authentic intercepted reply to returned/replied!
      c.TM.SimTime.advanceDay(c.GM, 63);
      assert.equal(c.TM.SimTime.now(c.GM), 65);
      c._settleLettersAndTravel();
      assert.equal(rep.status, 'intercepted', 'authentic intercepted reply must stay intercepted past 60 days');
      assert.equal(rep._autoHealed, undefined);
      assert.equal(rep.reply, '');
      assert.equal(inc._courierPhase, 'no_reply');
      assert.equal(c.TM.CourierLetters.phaseOf(inc, c.GM), 'no_reply', 'parent must stay no_reply and never flip to replied');
      assert.equal((rcvA._memory || []).filter((m) => m.event.includes('密复东州方略')).length, 0);

      // Switch perspective to recipient rcvA -> intercepted reply body MUST NOT be readable!
      player.isPlayer = false; rcvA.isPlayer = true;
      c.GM.playerCharacterId = rcvA.id;
      c.GM.playerInfo = { characterId: rcvA.id, characterName: rcvA.name, playerRole: 'character' };
      assert.equal(c._ltPlayerRoute(c.GM).readable(rep), '', 'intercepted reply must not become readable to recipient after 65 days');
    } finally {
      c.Math.random = origRand;
    }
  });

  await test('15. 界面重发被截回函：保留原信关联与 _replyExpected=false，送达后原信改标已回且不触发多余 NPC 酌覆', async () => {
    const { c, player, rcvA } = makeClockWorld();
    c.P.conf.gameMode = 'strict_hist';
    c.P.ai = { key: 'stub-resend-key' };
    c.TM.Factions = { relationTo: (f) => (f && f.playerRelation) || 0 };
    c.GM.facs = [{ id: 'f-enemy', name: '敌部', isPlayer: false, playerRelation: -90 }];
    let npcCalls = 0;
    c.callAI = async () => {
      npcCalls++;
      return JSON.stringify({ action: 'reply', content: '不应被回函重发触发', urgency: 'extreme' });
    };
    c._ltCalcInterceptRate = () => 1;
    c.renderLetterPanel = () => {};
    const origRand = c.Math.random;
    c.Math.random = () => 0;
    try {
      const inc = {
        id: 'inc-rs', from: rcvA.name, fromId: rcvA.id, to: player.name, toId: player.id,
        content: '请示边防调度', status: 'returned', _npcInitiated: true, _courierMode: 'authentic',
        _courierPhase: 'delivered_awaiting_decision', _playerRead: true
      };
      c.GM.letters.push(inc);
      c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], replyingTo: inc.id, content: '准依原议布防', urgency: 'extreme' });
      const rep1 = c.GM.letters.find((x) => x._replyingTo === inc.id);

      // Day 1: rep1 intercepted -> parent is no_reply (reply_intercepted)
      await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      assert.equal(rep1.status, 'intercepted');
      assert.equal(inc._courierPhase, 'no_reply');
      assert.equal(inc._deliveryOutcome, 'reply_intercepted');

      // Resend via UI entry _ltResend (shared by NewUI L.action.resend)
      c._ltCalcInterceptRate = () => 0;
      c._ltResend(rep1.id, 'multi_courier');
      const rep2 = c.GM.letters.find((x) => x._resentFrom === rep1.id);
      assert.ok(rep2, 'resend created a new in-transit letter');
      assert.equal(rep2._replyingTo, inc.id, 'resent reply must preserve _replyingTo');
      assert.equal(rep2._replyExpected, false, 'resent reply must preserve _replyExpected=false');
      assert.equal(rep2._courierMode, 'authentic');
      assert.equal(rep2.toId, rcvA.id);
      assert.equal(inc._courierPhase, 'reply_in_transit', 'parent re-enters reply_in_transit upon resend');
      assert.equal(inc._replyLetterId, rep2.id);
      assert.equal(inc._deliveryOutcome, undefined);

      // Day 2: rep2 arrives at rcvA -> parent transitions cleanly to replied, ZERO unwanted NPC reply decisions!
      await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
      await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
      assert.equal(rep2.status, 'delivered');
      assert.equal(rep2._courierPhase, 'replied');
      assert.equal(inc._courierPhase, 'replied', 'parent must mark replied once resent reply arrives');
      assert.equal(inc._repliedByLetterId, rep2.id);
      assert.equal(c.TM.CourierLetters.phaseOf(inc, c.GM), 'replied');
      assert.equal(npcCalls, 0, 'resent reply must NOT be treated as a new letter awaiting NPC reply');
    } finally {
      c.Math.random = origRand;
    }
  });

  await test('16. 思考型模型驿递酌覆：默认输出预算≥2048，仅剥离外层思考块与单围栏，不误发示例、不截断正文内字面 <think>', async () => {
    const { c, rcvA } = makeClockWorld();
    c.P.ai = { key: 'stub-reasoning-key' };
    const capturedMaxToks = [];
    c.callAI = async (_prompt, maxTok) => {
      capturedMaxToks.push(maxTok);
      return '<think>先斟酌措辞，若写成 {"action":"decline","reason":"推托"} 未免失礼，还是据实具复。</think>\n```json\n{"action":"reply","content":"东州常平仓实存新谷五万石，账册另驿呈报。","urgency":"urgent"}\n```';
    };

    c.sendLetter({ targets: [rcvA.name], targetIds: [rcvA.id], content: '密核东州常平仓实存', letterType: 'personal', urgency: 'extreme' });
    const orig = c.GM.letters[0];
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    await c.TM.CourierLetters.whenDecisionsIdle(c.GM);

    assert.equal(capturedMaxToks.length, 1);
    assert.ok(capturedMaxToks[0] >= 2048, `NPC decision maxTokens must reserve headroom for reasoning models (got ${capturedMaxToks[0]})`);
    assert.equal(orig._courierPhase, 'reply_in_transit');
    const ret = c.GM.letters.find((x) => x._replyingTo === orig.id);
    assert.ok(ret, 'reply created after stripping outer <think> block and single fence');
    assert.equal(ret.content, '东州常平仓实存新谷五万石，账册另驿呈报。');
    assert.equal(ret.urgency, 'urgent');

    // 16B: Example fenced JSON + final decision, multiple fenced blocks, unclosed <think>, or empty body must NEVER be guessed/sent!
    c.P.ai = { key: '' }; // disable auto-decision during delivery stepDay so we can drive requestNpcReply explicitly
    const d2 = c.TM.CourierLetters.dispatch(c.GM, { toChar: rcvA, content: '再询西陲兵粮', urgency: 'extreme' });
    const orig2 = d2.letter;
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    assert.equal(orig2.status, 'delivered');
    assert.equal(orig2._courierPhase, 'delivered_awaiting_decision');

    const badSamples = [
      '示例，不要发送：\n```json\n{"action":"reply","content":"这是示例正文，绝对不要寄出","urgency":"normal"}\n```\n最终正式决定：\n```json\n{"action":"decline","reason":"事涉敏感，暂不作复"}\n```',
      '```json\n{"action":"reply","content":"第一份示例"}\n```\n\n```json\n{"action":"decline","reason":"第二份决定"}\n```',
      '{"action":"reply","content":"第一份"}\n{"action":"decline","reason":"第二份"}',
      '<think>尚未想完，草拟 {"action":"reply","content":"草稿绝不可发出"}',
      ''
    ];
    for (const sample of badSamples) {
      const bad = await c.TM.CourierLetters.requestNpcReply(c.GM, orig2.id, { call: async () => sample });
      assert.equal(bad.ok, false, 'ambiguous/unclosed/empty decision must be rejected');
      assert.equal(bad.reason, 'invalid_decision_json');
      assert.equal(orig2._courierPhase, 'delivered_awaiting_decision', 'original letter must stay delivered_awaiting_decision');
    }
    assert.equal(c.GM.letters.some((x) => x._replyingTo === orig2.id), false, 'rejected outputs must create 0 reply letters');

    // 16C: Valid JSON whose content literally mentions "<think>" (directly or after an outer <think>...</think>) must parse intact!
    const literalRes = await c.TM.CourierLetters.requestNpcReply(c.GM, orig2.id, {
      call: async () => JSON.stringify({ action: 'reply', content: '来函所载<think>字样颇奇，臣已核实无误。', urgency: 'normal' })
    });
    assert.equal(literalRes.ok, true, 'valid JSON containing literal <think> in content must NOT be truncated');
    const retLiteral = c.GM.letters.find((x) => x._replyingTo === orig2.id);
    assert.ok(retLiteral && retLiteral.content === '来函所载<think>字样颇奇，臣已核实无误。');

    const d3 = c.TM.CourierLetters.dispatch(c.GM, { toChar: rcvA, content: '三询北镇粮储', urgency: 'extreme' });
    const orig3 = d3.letter;
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    const outerPlusLiteralRes = await c.TM.CourierLetters.requestNpcReply(c.GM, orig3.id, {
      call: async () => '<think>先思索片刻</think>\n' + JSON.stringify({ action: 'reply', content: '正文亦含<think>字样，原样呈报。', urgency: 'extreme' })
    });
    assert.equal(outerPlusLiteralRes.ok, true);
    const ret3 = c.GM.letters.find((x) => x._replyingTo === orig3.id);
    assert.ok(ret3 && ret3.content === '正文亦含<think>字样，原样呈报。');

    // Fenced valid JSON whose content quotes triple backticks must also parse intact (while two fenced blocks above stay rejected)
    const d4 = c.TM.CourierLetters.dispatch(c.GM, { toChar: rcvA, content: '四询旧例原文', urgency: 'extreme' });
    const orig4 = d4.letter;
    await c.TM.Clock.stepDay(c.GM, { silent: true, skipMonthly: true });
    const fencedBackticksRes = await c.TM.CourierLetters.requestNpcReply(c.GM, orig4.id, {
      call: async () => '```json\n' + JSON.stringify({ action: 'reply', content: '来函附```旧例```三字，臣已核清。', urgency: 'normal' }) + '\n```'
    });
    assert.equal(fencedBackticksRes.ok, true, 'fenced valid JSON quoting triple backticks in content must parse intact');
    const ret4 = c.GM.letters.find((x) => x._replyingTo === orig4.id);
    assert.ok(ret4 && ret4.content === '来函附```旧例```三字，臣已核清。');
  });

  console.log(`\n[smoke-courier-letters-fsm] PASS ${passed} suites`);
}

main().catch((err) => {
  console.error(err && err.stack || err);
  process.exitCode = 1;
});
