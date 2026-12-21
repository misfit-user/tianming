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

  console.log(`\n[smoke-courier-letters-fsm] PASS ${passed} suites`);
}

main().catch((err) => {
  console.error(err && err.stack || err);
  process.exitCode = 1;
});
