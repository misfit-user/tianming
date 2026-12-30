#!/usr/bin/env node
// scripts/smoke-referee-loop.js — 裁判的循环与停法（推演两分·推1b）
//
// 游戏的接口层（推1a 的多轮调法）、TM.AgentKernel、案单和循环原样装进 vm，桩模型是一个本地 HTTP 服务器，
// 照 Anthropic 的格式按脚本回答（第几次请求回什么）。真 fetch、真 HTTP：超时、断流、连不上、429、401 这些
// 错误都从接口层真实地分类出来，再交给循环。tuiyan-liangfen.md 3.12 表每行至少一个用例；另测想早收工被
// 收工闸拦下、空转到上限留案换件、回执与参数检查、文字协议、同一脚本两次对话逐条相同。
'use strict';
const { need, plain, eq, boot, model, lastText, lastResults, noViolations, session, closeBoth } = require('./lib-referee-stub');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

(async () => {
  await test('案单：五种状态、调卷不算动、退回到上限标未成、拦满留案、增补有上限', async () => {
    const c = boot('http://127.0.0.1:9/v1/messages');
    const d = c.TM.Referee.Docket.create([{ title: '甲' }, { title: '乙' }, { id: 'x9', title: '丙' }], { limits: { added: 1 } });
    eq(d.items().map((i) => i.id), ['m1', 'm2', 'x9']);
    need(d.activate('m1').ok && d.moves() === 0 && d.get('m1').status === 'active' && d.current().id === 'm1', '调卷开一件不算动');
    need(d.current().id === 'm1' && d.close('m1', { account: '办了' }).ok && d.moves() === 1 && d.current().id === 'm2', '结了以后当前件换到下一件');
    need(!d.close('m1', {}).ok, '已结的不能再结');
    need(d.ret('x9', '经过与账不符').count === 1 && d.ret('x9', '还不符').count === 2, '退回两次');
    const f = d.ret('x9', '第三次');
    need(f.failed && d.get('x9').status === 'failed' && /退回 2 次/.test(d.get('x9').reason), '退回满了标未成');
    need(!d.block('m2').deferred && !d.block('m2').deferred && d.block('m2').deferred && d.get('m2').status === 'deferred' && d.get('m2').by === 'gate', '拦满 3 次留案');
    need(d.add({ title: '丁' }).ok && !d.add({ title: '戊' }).ok, '增补有上限');
    need(d.remaining().length === 0 && d.unfinished().length === 1, '增补的不算必办');
    eq(d.finishOptional().map((i) => i.id), ['m4']);
    eq(plain(d.summary()), { total: 4, open: 0, active: 0, closed: 1, failed: 1, deferred: 2 });
    need(/m1「甲」〔已结〕/.test(d.render()) && /m4「丁」〔留案〕（增补；增补，留待下次推演）/.test(d.render()), d.render());
  });

  await test('案单全结：发、收、办、记，回执按 AgentKernel 出，编号连着', async () => {
    const m = model();
    const t = await session([
      m.use([['look', {}], ['open', { id: 'm1' }]], '先通盘看一遍。'),
      m.use([['grain', { delta: -30 }], ['close', { id: 'm1', account: '拨粮三十赈济' }]]),
      m.use([['open', { id: 'm2' }], ['close', { id: 'm2', account: '遣使议和' }]]),
      m.say('案单办完，收工。')
    ]);
    const r = await t.run.go();
    noViolations(t.s);
    eq(plain(r.stop), { reason: 'done', message: '案单已办完', round: 4 });
    need(r.requests === 4 && r.rounds === 4 && t.w.grain === 70, JSON.stringify(r));
    eq(plain(r.docket), { total: 2, open: 0, active: 0, closed: 2, failed: 0, deferred: 0 });
    eq(plain(r.usage), { input: 400, output: 40, cacheRead: 0, cacheWrite: 0 });
    const res2 = lastResults(t.s.seen[1]);
    eq(res2.map((b) => b.content.slice(0, 7)), ['【回执 r1】', '【回执 r2】']);
    need(res2[1].content === '【回执 r2】案卷：赈济河南', res2[1].content);
    const res3 = lastResults(t.s.seen[2]);
    eq(res3.map((b) => b.content), ['【回执 r3·已落】粮 100 → 70', '【回执 r4】m1 已结']);
    const recs = plain(t.run.receipts());
    eq(recs.map((x) => [x.id, x.tool, x.effect, x.ok, x.changed, x.round]), [['r1', 'look', 'read', true, false, 1], ['r2', 'open', 'read', true, false, 1], ['r3', 'grain', 'runtime-write', true, true, 2], ['r4', 'close', 'control', true, false, 2], ['r5', 'open', 'read', true, false, 3], ['r6', 'close', 'control', true, false, 3]]);
    need(recs[2].provenance === 'referee' && recs[2].call.input.delta === -30, '回执记下了调用');
    await t.s.close();
  });

  await test('收工闸：想早收工被拦下，列回没结的接着办；增补的不拦、收工时留案', async () => {
    const m = model();
    const t = await session([
      m.use([['close', { id: 'm1', account: '拨粮' }], ['add', { title: '查盐引' }]]),
      m.say('都办完了，收工。'),
      m.use([['open', { id: 'm2' }], ['close', { id: 'm2', account: '议和' }]]),
      m.say('这回真办完了。')
    ]);
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.requests === 4, JSON.stringify(r));
    const gate = lastText(t.s.seen[2]);
    need(/^【收工闸】案单还有 1 件没结，还不能收工：/.test(gate) && /m2「议和」〔未办〕（拦过 1 次）/.test(gate) && !/查盐引/.test(gate), gate);
    need(t.run.docket.get('m2').status === 'closed' && t.run.docket.get('m2').blocks === 1, '拦过一次后结了');
    const added = t.run.docket.get('m3');
    need(added.optional && added.status === 'deferred' && added.by === 'finish' && added.blocks === 0, JSON.stringify(added));
    await t.s.close();
  });

  await test('收工闸：同一件拦满 3 次替它留案，收工', async () => {
    const m = model();
    const t = await session([m.use([['close', { id: 'm1', account: '拨粮' }]]), m.say('收工。'), m.say('收工。'), m.say('收工。')]);
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.requests === 4 && /m2 收工闸拦满 3 次，已留案/.test(r.stop.message), JSON.stringify(r));
    need(/【收工闸】/.test(lastText(t.s.seen[2])) && /【收工闸】/.test(lastText(t.s.seen[3])) && /拦过 2 次/.test(lastText(t.s.seen[3])), '拦了两次、第三次留案');
    const m2 = t.run.docket.get('m2');
    need(m2.status === 'deferred' && m2.by === 'gate' && m2.blocks === 3 && /收工闸拦了 3 次仍没结/.test(m2.reason), JSON.stringify(m2));
    await t.s.close();
  });

  await test('空回答、只有思考：提醒一次，再空重发；计次', async () => {
    const m = model();
    let seenAt3 = null;
    const t = await session([m.empty(), m.thinkOnly(), (row) => { seenAt3 = plain(t.run.status()); return closeBoth(m); }, m.say('收工。')]);
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.rounds === 4 && r.requests === 4, JSON.stringify(r));
    const count = (row) => (lastText(row).match(/【空回答】/g) || []).length;
    eq([0, 1, 1].map((_, i) => count(t.s.seen[i])), [0, 1, 1]);
    need(seenAt3.noProgress === 2 && seenAt3.rounds === 2, JSON.stringify(seenAt3));
    await t.s.close();
  });

  await test('输出截断：半截的调用一个不执行，已执行的回执算数，这一轮重发；计次', async () => {
    const m = model();
    let seenAt3 = null;
    const t = await session([m.use([['grain', { delta: -10 }]]), m.cut([['grain', { delta: -50 }]]), (row) => { seenAt3 = plain(t.run.status()); return closeBoth(m); }, m.say('收工。')]);
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.rounds === 4, JSON.stringify(r));
    eq(t.w.log, [-10]);
    need(t.w.grain === 90, '已执行的那笔照旧在账上');
    need(/【截断】/.test(lastText(t.s.seen[2])) && lastResults(t.s.seen[2])[0].content === '【回执 r1·已落】粮 100 → 90', lastText(t.s.seen[2]));
    need(seenAt3.noProgress === 1, JSON.stringify(seenAt3));
    await t.s.close();
  });

  await test('超时、断流：计一轮调用，不算模型没进展；等一等原样重发，对话一字不丢', async () => {
    const m = model();
    let seenAt3 = null;
    const t = await session([Object.assign(m.say('迟到的回答'), { delayMs: 400 }), { breakBody: true }, (row) => { seenAt3 = plain(t.run.status()); return closeBoth(m); }, m.say('收工。')],
      { callOptions: { maxRetries: 0, firstResponseTimeoutMs: 150 } });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.requests === 4 && r.rounds === 4, JSON.stringify(r));
    eq(t.sleeps, [2000, 5000]);
    eq(plain(t.run.trace().filter((e) => e.type === 'wait').map((e) => e.data.reason)), ['timeout', 'broken']);
    need(seenAt3.noProgress === 0, JSON.stringify(seenAt3));
    const last = t.s.seen[t.s.seen.length - 2];
    need(/【断流】上两轮的回答都没收全/.test(lastText(last)), lastText(last));
    await t.s.close();
  });

  await test('连着 8 次没把回答收全（断流、网关过时都算）：停下来问，不留案；说继续就从停的地方接着办', async () => {
    const m = model(), broken = { breakBody: true };
    const t = await session([m.use([['grain', { delta: 1 }]]), broken, { status: 504 }, broken, { status: 524 }, broken, broken, broken, broken, closeBoth(m), m.say('收工。')], { callOptions: { maxRetries: 0 } });
    const r = await t.run.go();
    need(r.stop.reason === 'dropped' && r.requests === 9 && /连着 8 次没把回答收全/.test(r.stop.message), JSON.stringify(r));
    eq([r.docket.deferred, r.docket.closed, t.sleeps.length, t.w.log.length], [0, 0, 7, 1]);
    const again = await t.run.go();
    noViolations(t.s);
    need(again.stop.reason === 'done' && again.requests === 11 && again.docket.closed === 2 && t.w.log.length === 1, JSON.stringify(again));
    await t.s.close();
  });

  await test('连不上（一个字没收到）：不计，定时再探', async () => {
    const m = model();
    let seenAt1 = null;
    const t = await session([(row) => { seenAt1 = plain(t.run.status()); return closeBoth(m); }, m.say('收工。')]);
    let down = 2;
    const realFetch = t.c.fetch;
    t.c.fetch = (...args) => (down-- > 0 ? Promise.reject(new TypeError('fetch failed')) : realFetch(...args));
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.requests === 4 && r.rounds === 2, JSON.stringify(r));
    eq(t.sleeps, [2000, 5000]);
    eq(plain(t.run.trace().filter((e) => e.type === 'wait').map((e) => e.data.reason)), ['network', 'network']);
    need(seenAt1.noProgress === 0 && seenAt1.rounds === 0, JSON.stringify(seenAt1));
    await t.s.close();
  });

  await test('429、5xx：按对方给的时间等，不计', async () => {
    const m = model();
    const t = await session([m.fail(429, 'rate limited', { 'Retry-After': '7' }), m.fail(503, 'overloaded'), closeBoth(m), m.say('收工。')]);
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.requests === 4 && r.rounds === 2, JSON.stringify(r));
    eq(t.sleeps, [7000, 5000]);
    eq(plain(t.run.trace().filter((e) => e.type === 'wait').map((e) => e.data.reason)), ['http-429', 'http-503']);
    await t.s.close();
  });

  await test('上下文超长：代码拼前情（令原文、案单、近尾一轮）重发这一轮，不计；再撞一轮也不留；关了压前情或压两次还装不下就停', async () => {
    const orders = '玩家的令：开仓赈济河南；遣使与北边议和。';
    const m = model();
    const t = await session([m.use([['open', { id: 'm1' }]]), m.fail(400, 'prompt is too long: 250000 tokens > 200000 maximum'), closeBoth(m), m.say('收工。')], { keep: orders });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.requests === 4 && r.rounds === 3, JSON.stringify(r));
    const retry = t.s.seen[2].body.messages;
    const head = retry[0].content.map((b) => b.text).join('\n');
    need(head.startsWith('【前情】') && head.includes('〔玩家的令（原文）〕\n' + orders) && head.includes('- m1「赈济河南」〔在办〕：r1 open'), head);
    need(!head.includes('〔办案摘要〕') && t.s.seen.length === 4, '装不下了不另调模型写摘要');
    need(retry.length === 3 && retry[1].content.some((b) => b.type === 'tool_use' && b.name === 'open') && lastResults(t.s.seen[2])[0].content === '【回执 r1】案卷：赈济河南', '近尾一轮原样接在前情后面');
    eq(plain(t.run.trace().filter((e) => e.type === 'compact' && e.data.kind === 'recap').map((e) => [e.data.reason, e.data.rounds, e.data.summary])), [['context-length', 1, false]]);
    await t.s.close();

    const m2 = model();
    const u = await session([m2.fail(400, 'prompt is too long')], { compact: false });
    const r2 = await u.run.go();
    need(r2.stop.reason === 'context-full' && r2.rounds === 0 && u.s.seen.length === 1, JSON.stringify(r2));
    await u.s.close();

    const m3 = model();
    const full = () => m3.stopReason('model_context_window_exceeded');
    const v = await session([m3.use([['open', { id: 'm1' }]]), full(), full(), full()], { keep: orders });
    const r3 = await v.run.go();
    need(r3.stop.reason === 'context-full' && /压了 2 次/.test(r3.stop.message) && v.s.seen.length === 4, JSON.stringify(r3));
    need(v.s.seen[2].body.messages.length === 3 && /已压过 1 次/.test(v.s.seen[2].body.messages[0].content[0].text), '头一次压：近尾留一轮');
    const last = v.s.seen[3].body.messages;
    need(last.length === 1 && /已压过 2 次/.test(last[0].content[0].text) && last[0].content[0].text.includes('〔上一轮的回执〕\n- open：【回执 r1】案卷：赈济河南') && last[0].content[0].text.includes(orders), '再撞一次：一轮不留，上一轮的回执列进前情，令原文还在');
    await v.s.close();
  });

  await test('拒答：这一件单独拿出来再试一次，再拒就留案；计这一件', async () => {
    const m = model();
    const t = await session([m.use([['open', { id: 'm1' }]]), m.refuse(), m.refuse(), m.use([['open', { id: 'm2' }], ['close', { id: 'm2', account: '议和' }]]), m.say('收工。')]);
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.rounds === 5, JSON.stringify(r));
    need(/【拒答】上一轮的回答被拒了。先把 m1「赈济河南」单独拿出来办/.test(lastText(t.s.seen[2])), lastText(t.s.seen[2]));
    need(/【拒答】m1「赈济河南」拒答 2 次，已留案/.test(lastText(t.s.seen[3])), lastText(t.s.seen[3]));
    const m1 = t.run.docket.get('m1');
    need(m1.status === 'deferred' && m1.by === 'refusal' && m1.refusals === 2, JSON.stringify(m1));
    await t.s.close();
  });

  await test('401、402、403、404：立刻停，已办的保留；修好后继续', async () => {
    for (const status of [401, 402, 403, 404]) {
      const m = model();
      const t = await session([m.use([['grain', { delta: -10 }], ['close', { id: 'm1', account: '拨粮' }]]), m.fail(status, 'nope synthetic-key'), m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')]);
      const r = await t.run.go();
      noViolations(t.s);
      need(r.stop.reason === 'http' && r.stop.status === status && r.requests === 2, status + ' ' + JSON.stringify(r));
      need(/已办的保留/.test(r.stop.message) && !/synthetic-key/.test(r.stop.message), r.stop.message);
      need(t.w.grain === 90 && t.run.docket.get('m1').status === 'closed', '已办的保留');
      if (status === 401) {
        const again = await t.run.go();
        need(again.stop.reason === 'done' && again.requests === 4 && t.run.docket.get('m2').status === 'closed', JSON.stringify(again));
      }
      await t.s.close();
    }
    // 明确欠费的 429（insufficient_quota）同样立刻停、不退避空转；充值/恢复后可续办
    {
      const m = model();
      const t = await session([m.use([['grain', { delta: -10 }], ['close', { id: 'm1', account: '拨粮' }]]), m.fail(429, 'insufficient_quota balance ¥0.01'), m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')]);
      const r = await t.run.go();
      noViolations(t.s);
      need(r.stop.reason === 'http' && r.stop.status === 429 && r.requests === 2 && t.s.seen.length === 2, JSON.stringify(r));
      need(/额度不足|欠费/.test(r.stop.message) && !/0\.01/.test(r.stop.message), r.stop.message);
      const again = await t.run.go();
      need(again.stop.reason === 'done' && again.requests === 4 && t.run.docket.get('m2').status === 'closed', JSON.stringify(again));
      await t.s.close();
    }
  });

  await test('只查不写不结：3 轮提醒，8 轮把当前件留案换下一件', async () => {
    const m = model();
    const steps = [];
    for (let i = 0; i < 16; i++) steps.push(m.use([['look', {}]]));
    steps.push(m.say('收工。'));
    const t = await session(steps);
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.rounds === 17, JSON.stringify(r));
    need(/【提醒】案单已经 3 轮没动了/.test(lastText(t.s.seen[3])), '第 3 轮后提醒');
    // 一段不动只提醒一次：第 3 轮后一次；第 8 轮留案后重新数，第 11 轮后再一次
    eq(t.s.seen.map((row, i) => (/【提醒】/.test(lastText(row)) ? i : -1)).filter((i) => i >= 0), [3, 11]);
    need(/【留案】m1「赈济河南」连着 8 轮只查不写不结，已留案/.test(lastText(t.s.seen[8])) && /接着办别的：\n- m2「议和」〔未办〕/.test(lastText(t.s.seen[8])), lastText(t.s.seen[8]));
    need(!/【留案】/.test(lastText(t.s.seen[7])), '第 7 轮还没留案');
    need(/【留案】m2「议和」连着 8 轮只查不写不结，已留案，下次推演再办。必办的件都有了着落，可以收工。/.test(lastText(t.s.seen[16])), lastText(t.s.seen[16]));
    eq([t.run.docket.get('m1').by, t.run.docket.get('m2').by], ['idle', 'idle']);
    await t.s.close();
  });

  await test('写了但案单不动：写落了不算无进展，到 24 轮才留当前件', async () => {
    const m = model();
    const steps = [];
    for (let i = 0; i < 24; i++) steps.push(m.use([['grain', { delta: 1 }]]));
    steps.push(m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。'));
    const t = await session(steps);
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.rounds === 26, JSON.stringify(r));
    need(t.s.seen.slice(0, 24).every((row) => !/【留案】/.test(lastText(row))), '24 轮以前不留案');
    need(/【留案】m1「赈济河南」案单连着 24 轮没动，已留案/.test(lastText(t.s.seen[24])), lastText(t.s.seen[24]));
    need(t.w.log.length === 24, '每笔都落了');
    await t.s.close();
  });

  await test('玩家喊停：请求中途停；工具办到一半停，没办的回「未办」；再 go 接着办', async () => {
    const m = model();
    const t = await session([Object.assign(m.say('迟到'), { delayMs: 400 }), closeBoth(m), m.say('收工。')]);
    const p = t.run.go();
    setTimeout(() => t.run.stop(), 60);
    const r = await p;
    need(r.stop.reason === 'aborted' && r.rounds === 0, JSON.stringify(r));
    const again = await t.run.go();
    noViolations(t.s);
    need(again.stop.reason === 'done' && t.s.seen.length === 3, JSON.stringify(again));
    await t.s.close();

    const m2 = model();
    const u = await session([m2.use([['grain', { delta: -5 }], ['halt', {}], ['grain', { delta: -7 }]]), m2.use([['grain', { delta: -7 }], ['close', { id: 'm1', account: '拨粮' }], ['close', { id: 'm2', account: '议和' }]]), m2.say('收工。')]);
    const r2 = await u.run.go();
    need(r2.stop.reason === 'aborted' && r2.rounds === 1, JSON.stringify(r2));
    eq(u.w.log, [-5]);
    const r3 = await u.run.go();
    noViolations(u.s);
    need(r3.stop.reason === 'done', JSON.stringify(r3));
    eq(lastResults(u.s.seen[1]).map((b) => [b.content.match(/^【[^】]+】/)[0], !!b.is_error]), [['【回执 r1·已落】', false], ['【回执 r2】', false], ['【回执 r3·未办】', true]]);
    need(/推演中途暂停，这一条没有执行/.test(lastResults(u.s.seen[1])[2].content), '没办的那条说明了');
    eq(u.w.log, [-5, -7]);
    await u.s.close();
  });

  await test('设置里的上限：过七成、九成各提醒一次，到了这一轮办完就停；调高再接着办', async () => {
    const m = model();
    const steps = [];
    for (let i = 0; i < 10; i++) steps.push(m.use([['grain', { delta: 1 }]]));
    steps.push(closeBoth(m), m.say('收工。'));
    const t = await session(steps, { limits: { calls: 10 } });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'limit' && r.requests === 10 && r.stop.limit.kind === 'calls' && t.w.log.length === 10, JSON.stringify(r));
    const hits = t.s.seen.map((row) => (/【用量】调用已过七成/.test(lastText(row)) ? '七' : '') + (/【用量】调用已过九成/.test(lastText(row)) ? '九' : ''));
    eq(hits, ['', '', '', '', '', '', '', '七', '', '九']);
    t.run.limits.calls = 12;
    const again = await t.run.go();
    need(again.stop.reason === 'done' && again.requests === 12, JSON.stringify(again));
    await t.s.close();

    const m2 = model();
    const u = await session([m2.use([['grain', { delta: 1 }]]), m2.use([['grain', { delta: 1 }]]), m2.use([['grain', { delta: 1 }]])], { limits: { tokens: 250 } });
    const r2 = await u.run.go();
    need(r2.stop.reason === 'limit' && r2.stop.limit.kind === 'tokens' && r2.requests === 3, JSON.stringify(r2));
    need(/【用量】用字已过七成（220 字，上限 250 字）/.test(lastText(u.s.seen[2])), lastText(u.s.seen[2]));
    await u.s.close();

    // 每一轮整段对话再发一遍：接口报了走缓存的，那部分只按一成算
    const m3 = model(), cached = (step) => ({ json: Object.assign({}, step.json, { usage: { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 40000, cache_creation_input_tokens: 0 } }) });
    const v = await session([cached(m3.use([['grain', { delta: 1 }]])), cached(m3.use([['grain', { delta: 1 }]])), cached(closeBoth(m3)), cached(m3.say('收工。'))], { limits: { tokens: 20000 } });
    const r3 = await v.run.go();
    need(r3.stop.reason === 'done' && r3.requests === 4, JSON.stringify(r3));
    eq(plain(v.run.spent()).tokens, 4 * (110 + 4000));
    await v.s.close();
  });

  await test('回执回错不执行：没有的工具、参数不对、闸拦下、执行出错', async () => {
    const m = model();
    const gated = [];
    const t = await session([
      m.use([['nope', {}], ['grain', { delta: '许多' }], ['grain', {}], ['grain', { delta: 1, extra: 2 }], ['explode', {}], ['grain', { delta: 2 }]]),
      closeBoth(m), m.say('收工。')
    ], { gate: (call, spec, ctx) => { gated.push([call.name, ctx.receiptId]); return call.name === 'grain' && call.input.delta === 2 ? '这一笔先不许写：没查过粮仓' : null; } });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done', JSON.stringify(r));
    const res = lastResults(t.s.seen[1]);
    eq(res.map((b) => [b.content, !!b.is_error]), [
      ['【回执 r1·未办】没有这个工具「nope」。可用的工具：look、open、grain、close、add、halt、explode', true],
      ['【回执 r2·未办】参数不对：「delta」应为整数，收到的是文字，没有执行', true],
      ['【回执 r3·未办】参数不对：缺「delta」，没有执行', true],
      ['【回执 r4·未办】参数不对：多了「extra」，这个工具没有这个参数，没有执行', true],
      ['【回执 r5·未落】执行出错：账本锁住了', true],
      ['【回执 r6·未办】这一笔先不许写：没查过粮仓', true]
    ]);
    eq(t.w.log, []);
    eq(gated, [['explode', 'r5'], ['grain', 'r6'], ['close', 'r7'], ['close', 'r8']]); // 参数不对、没有的工具先回掉，不到闸
    const recs = plain(t.run.receipts());
    eq(recs.slice(0, 6).map((x) => [x.attempted, x.ok]), [[false, false], [false, false], [false, false], [false, false], [true, false], [false, false]]);
    await t.s.close();
  });

  await test('中转不认工具：改走文字协议且之后一直走文字；坏调用回错、写坏的块让它重写', async () => {
    const m = model();
    const textSteps = [
      m.say('先结赈济。\n<tool_calls>\n[{"name":"close","input":{"id":"m1","account":"拨粮"}},{"name":"grain","input":"不是JSON"}]\n</tool_calls>'),
      m.say('<tool_calls>\n"随便写的"\n</tool_calls>'),
      m.say('<tool_calls>[{"name":"close","input":{"id":"m2","account":"议和"}}]</tool_calls>'),
      m.say('办完了。')
    ];
    let k = 0;
    const t = await session(null, null, { route: (row) => (row.body.tools ? m.fail(400, 'tools are not supported here') : textSteps[k++]) });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && t.run.status().transport === 'text', JSON.stringify(r));
    // 头一次 400 先疑心缓存标记，脱掉重发一次（和旧调法同一个做法），还是 400 才改走文字
    need(t.s.seen[0].body.tools && t.s.seen[1].body.tools && t.s.seen.slice(2).every((row) => !row.body.tools && /【调用工具的写法】/.test(row.body.system[0].text)), '被拒以后一直走文字');
    need(t.s.seen.length === 6, '两次原生、四次文字');
    const results = lastText(t.s.seen[3]);
    need(/<result id="t1_1" name="close">\n【回执 r1】m1 已结\n<\/result>/.test(results) && /<result id="t1_2" name="grain" error="true">\n【回执 r2·未办】参数不是 JSON 对象，没有执行/.test(results), results);
    need(/【调用的写法不对】<tool_calls> 块里不是 JSON 数组/.test(lastText(t.s.seen[4])), lastText(t.s.seen[4]));
    eq(t.w.log, []);
    await t.s.close();
  });

  await test('同一份脚本跑两次：对话和回执逐条相同', async () => {
    async function once() {
      const m = model();
      const t = await session([m.use([['open', { id: 'm1' }], ['grain', { delta: -30 }]], '先办赈济。'), m.empty(), m.use([['close', { id: 'm1', account: '拨粮' }]]), m.say('收工。'), closeBoth(m), m.say('收工。')]);
      const r = await t.run.go();
      await t.s.close();
      return { r: plain(r), conv: plain(t.run.conversation()), recs: plain(t.run.receipts()).map((x) => [x.id, x.tool, x.ok, x.changed, x.content]) };
    }
    const a = await once(), b = await once();
    eq(a.conv, b.conv);
    eq(a.recs, b.recs);
    eq(a.r, b.r);
    need(a.conv.messages.length === 10 && a.r.stop.reason === 'done', JSON.stringify(a.r));
  });

  await test('进度：已结几件（未成、留案也算）共几件、正在办的；玩家不知道的件不露标题，写「诸方动向」，增补的一律不算玩家知道；变了才报；子裁判动的一并算', async () => {
    const texts = (list) => list.filter((e) => e.type === 'progress').map((e) => e.data.text);
    const m = model();
    const seen = [];
    // 桩增补工具把 known 原样往案单上传：增补的照样不算玩家知道
    const leaky = () => [{ name: 'addKnown', description: '（测试用：增补时自称玩家知道）', effect: 'control', parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
      handler: (input, ctx) => { const r = ctx.docket.add({ title: input.title, known: true }); return { ok: r.ok, text: '立了 ' + r.item.id }; } }];
    const t = await session([
      m.use([['open', { id: 'm1' }]]),
      m.use([['close', { id: 'm1', account: '拨粮' }], ['open', { id: 'm2' }]]),
      m.use([['close', { id: 'm2', account: '查无实据' }], ['addKnown', { title: '查盐课' }]]),
      m.use([['open', { id: 'm3' }], ['open', { id: 'm4' }]]),
      m.use([['close', { id: 'm3', account: '议和' }]]),
      m.say('收工。')
    ], { items: [{ title: '赈济河南', known: true }, { title: '某藩密谋' }, { title: '议和', known: true }], addTools: leaky, onEvent: (e) => seen.push(e) });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done', JSON.stringify(r.stop));
    eq(texts(seen), ['已结 0/3 件', '已结 0/3 件；正在办：赈济河南', '已结 1/3 件', '已结 1/3 件；正在办：诸方动向', '已结 2/3 件', '已结 2/4 件',
      '已结 2/4 件；正在办：议和', '已结 2/4 件；正在办：议和、诸方动向', '已结 3/4 件；正在办：诸方动向', '已结 4/4 件']);
    const shown = JSON.stringify(plain(seen.filter((e) => e.type === 'progress')));
    need(!shown.includes('某藩密谋') && !shown.includes('查盐课'), shown);
    eq(t.run.progress(), { settled: 4, total: 4, doing: [], text: '已结 4/4 件' });
    eq(t.run.docket.items().map((i) => [i.id, i.status]), [['m1', 'closed'], ['m2', 'closed'], ['m3', 'closed'], ['m4', 'deferred']]);
    await t.s.close();

    // 子裁判开的、结的，主裁判的进度跟着报
    const m2 = model();
    const seen2 = [];
    const u = await session([m2.use([['delegate', { items: ['m1'] }]]), m2.use([['open', { id: 'm1' }]]), m2.use([['close', { id: 'm1', account: '拨粮' }]]), m2.say('m1 办完。'),
      m2.use([['close', { id: 'm2', account: '议和' }]]), m2.say('收工。')], { delegate: true, items: [{ title: '赈济河南', known: true }, { title: '议和', known: true }], onEvent: (e) => seen2.push(e) });
    need((await u.run.go()).stop.reason === 'done', '办完');
    noViolations(u.s);
    eq(texts(seen2), ['已结 0/2 件', '已结 0/2 件；正在办：赈济河南', '已结 1/2 件', '已结 2/2 件']);
    need(!seen2.some((e) => e.type === 'sub' && e.data.type === 'progress'), '进度只由主裁判报，子裁判不另报');
    await u.s.close();

    // 未成也算已结
    const v = await session([], { items: [{ title: '赈济河南', known: true }, { title: '议和', known: true }] });
    v.run.docket.fail('m1', '对不上');
    eq(v.run.progress().text, '已结 1/2 件');
    await v.s.close();
  });

  console.log('[smoke-referee-loop] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();

