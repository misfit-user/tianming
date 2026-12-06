#!/usr/bin/env node
// scripts/smoke-referee-delegate.js — 分办与子裁判（推演两分·推1e）
//
// tuiyan-liangfen.md 3.10 与第九章推1e 的验收。子裁判是同一个循环、同一份系统词和工具清单，案单只有分给它的那几件；
// 不能再分；交回每件的着落、结案摘要、落账几条、它增补的件、它末了的话；上限、用量和主裁判共用；喊停连带。
// 桩模型、桩世界见 lib-referee-stub.js：主裁判和子裁判发到同一个桩服务器，一位一位办时请求的先后是定的，照脚本排。
'use strict';
const { need, plain, eq, model, lastResults, noViolations, session, closeBoth } = require('./lib-referee-stub');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const firstText = (row) => row.body.messages[0].content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
const textOf = (r) => typeof r.content === 'string' ? r.content : r.content.map((b) => b.text).join('');
const resultOf = (row, i) => { const r = lastResults(row)[i]; return { text: textOf(r), error: !!r.is_error }; };

(async () => {
  await test('分办一位：子裁判同一份系统词和工具清单、另开对话只办分给它的；交回着落、结案摘要、落账几条、末了的话；用量算进总数；照录制重放原样复现', async () => {
    const m = model();
    const steps = [
      m.use([['delegate', { items: ['m1'], brief: '先查粮储再拨' }]]),
      m.use([['grain', { delta: -30 }], ['close', { id: 'm1', account: '拨粮三十赈济' }]]),
      m.say('m1 办完了，拨了三十。'),
      m.use([['close', { id: 'm2', account: '遣使议和' }]]),
      m.say('收工。')
    ];
    const events = [];
    const t = await session(steps, { delegate: true, onEvent: (e) => events.push(e) });
    const R = t.c.TM.TurnRecorder;
    R.begin({ transactionId: 'delegate' });
    const r = await t.run.go();
    R.finish('committed', { transactionId: 'delegate' });
    need(r.stop.reason === 'done' && t.s.seen.length === 5, JSON.stringify([r.stop, t.s.seen.length]));
    noViolations(t.s);
    const [main1, sub1, sub2, main2] = t.s.seen;
    // 前缀一字不差：系统词、工具清单（分办这个工具子裁判也有）
    eq(sub1.body.system, plain(main1.body.system));
    eq(sub1.body.tools, plain(main1.body.tools));
    need(main1.body.tools.some((x) => x.name === 'delegate'), '主裁判有分办工具');
    const first = firstText(sub1);
    ['【分办】', '子裁判 s1', '- m1「赈济河南」〔未办〕', '交代：先查粮储再拨', '不能再分办', '〔第一条消息（原文）〕', '这次推演的案单：'].forEach((s) => need(first.includes(s), '子裁判第一条消息缺「' + s + '」：\n' + first));
    need(!first.includes('m2「议和」〔'), '别的件不在子裁判的案单上');
    // 子裁判的回执编号带它的名字
    need(resultOf(sub2, 0).text.startsWith('【回执 s1.r1·已落】粮 100 → 70'), resultOf(sub2, 0).text);
    // 交回主裁判的那张回执
    const back = resultOf(main2, 0);
    eq(back, { error: false, text: '【回执 r1】子裁判 s1 办完了，落账：已落 1：\n- m1「赈济河南」〔已结〕结案：拨粮三十赈济\n它末了的话：m1 办完了，拨了三十。' });
    eq(t.run.docket.items().map((i) => [i.id, i.status, i.account]), [['m1', 'closed', '拨粮三十赈济'], ['m2', 'closed', '遣使议和']]);
    eq([t.w.grain, t.w.log], [70, [-30]]);
    const rc = plain(t.run.receipts())[0];
    eq([rc.id, rc.tool, rc.ok, rc.matters, rc.sub, rc.cost.calls], ['r1', 'delegate', true, ['m1'], 's1', 2]);
    // 用量：调用 3 + 2，用字照桩的 usage（每次 110）
    eq([r.total, t.run.status().total, t.run.meter()], [{ calls: 5, tokens: 550 }, { calls: 5, tokens: 550 }, { calls: 3, tokens: 330 }]);
    eq(t.run.status().subs.map((s) => [s.name, s.rounds, s.stopped.reason]), [['s1', 2, 'done']]);
    const kinds = events.map((e) => e.type === 'sub' ? 'sub:' + e.data.type : e.type);
    need(kinds.indexOf('delegate') < kinds.indexOf('sub:request') && kinds.indexOf('sub:stop') < kinds.indexOf('delegated'), kinds.join(','));
    // 录制：主裁判、子裁判各按自己的编号记
    const tape = plain(R.last());
    eq(tape.calls.map((x) => x.id + '#' + x.n), ['referee#1', 'referee.s1#1', 'referee.s1#2', 'referee#2', 'referee#3']);
    await t.s.close();

    const d = await session([], { delegate: true });
    const D = d.c.TM.TurnRecorder;
    D.replay(tape);
    D.begin({ transactionId: 'dev' });
    const rd = await d.run.go();
    D.finish('committed', { transactionId: 'dev' });
    need(rd.stop.reason === 'done' && d.s.seen.length === 0, JSON.stringify([rd.stop, d.s.seen.length]));
    eq(plain(d.run.conversation()), plain(t.run.conversation()));
    eq(plain(d.run.receipts()).map((x) => [x.id, x.content]), plain(t.run.receipts()).map((x) => [x.id, x.content]));
    eq([d.w.grain, d.w.log], [70, [-30]]);
    await d.s.close();
  });

  await test('分办查参数：件不在、已结、写两遍、这一批已分给别位的都不分，回执照调用先后；子裁判动不了不归它的件，也不能再分', async () => {
    const m = model();
    const steps = [
      m.use([['close', { id: 'm2', account: '先结了' }], ['delegate', { items: ['m9'] }], ['delegate', { items: ['m1', 'm1'] }], ['delegate', { items: 'm1' }],
        ['delegate', { items: [] }], ['delegate', { items: ['m2'] }], ['delegate', { items: ['m1'] }], ['delegate', { items: ['m1'] }]]),
      m.use([['close', { id: 'm2', account: '越权' }], ['delegate', { items: ['m1'] }], ['close', { id: 'm1', account: '结了' }], ['close', { id: 'm1', account: '再结一次' }]]),
      m.say('办完。'),
      m.say('收工。')
    ];
    const t = await session(steps, { delegate: true });
    const r = await t.run.go();
    need(r.stop.reason === 'done' && t.s.seen.length === 4, JSON.stringify([r.stop, t.s.seen.length]));
    noViolations(t.s);
    const main = plain(t.run.receipts());
    eq(main.map((x) => [x.id, x.tool, x.ok]), [['r1', 'close', true], ['r2', 'delegate', false], ['r3', 'delegate', false], ['r4', 'delegate', false], ['r5', 'delegate', false], ['r6', 'delegate', false], ['r7', 'delegate', true], ['r8', 'delegate', false]]);
    eq(main.slice(1).map((x) => x.reason), ['案单里没有 m9', 'm1 写了两遍', '参数不对：「items」应为列表，收到的是文字，没有执行', '没写分哪几件（items 是件的编号，如 ["m3"]）', 'm2「议和」已结，不用再分', '', 'm1 这一轮已分给子裁判 s1，一件只分给一位']);
    // 回执照调用先后接回对话，配对不乱
    eq(lastResults(t.s.seen[2]).map((x) => textOf(x).match(/^【回执 ([^·】]+)/)[1]), ['s1.r1', 's1.r2', 's1.r3', 's1.r4']);
    need(resultOf(t.s.seen[2], 3).text.includes('m1 已结，不能再改'), resultOf(t.s.seen[2], 3).text); // 不是「已已结」
    const back = lastResults(t.s.seen[3]).map((x) => textOf(x).match(/^【回执 (r\d+)/)[1]);
    eq(back, ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
    const sub = resultOf(t.s.seen[2], 0), deeper = resultOf(t.s.seen[2], 1);
    need(sub.error && sub.text.includes('m2 不归你办：分给你的只有 m1'), sub.text);
    need(deeper.error && deeper.text.includes('子裁判不能再分'), deeper.text);
    eq(t.run.docket.items().map((i) => [i.id, i.status, i.account]), [['m1', 'closed', '结了'], ['m2', 'closed', '先结了']]);
    await t.s.close();
  });

  await test('子裁判增补的件：编号带它的名字，它收工时没结的不替它留案，交回主裁判；主裁判收工时照增补留案；没落的写口逐条交回缘由', async () => {
    const m = model();
    const steps = [
      m.use([['delegate', { items: ['m1'] }]]),
      m.use([['add', { title: '查盐课' }], ['explode', {}], ['close', { id: 'm1', account: '拨粮' }]]),
      m.say('m1 结了，盐课的事交回。'),
      m.use([['close', { id: 'm2', account: '遣使议和' }]]),
      m.say('收工。')
    ];
    const t = await session(steps, { delegate: true });
    const r = await t.run.go();
    need(r.stop.reason === 'done', JSON.stringify(r.stop));
    noViolations(t.s);
    const back = resultOf(t.s.seen[3], 0).text;
    eq(back, '【回执 r1】子裁判 s1 办完了，落账：未落 1：\n- m1「赈济河南」〔已结〕结案：拨粮\n没落的：\n- s1.r2（explode）执行出错：账本锁住了\n它增补的（没结的交回你，办或留案由你定）：\n- s1-1「查盐课」〔未办〕\n它末了的话：m1 结了，盐课的事交回。');
    eq(plain(t.run.receipts())[0].matters, ['m1', 's1-1']);
    eq(t.run.docket.items().map((i) => [i.id, i.status, i.optional, i.reason]), [['m1', 'closed', false, ''], ['m2', 'closed', false, ''], ['s1-1', 'deferred', true, '增补，留待下次推演']]);
    await t.s.close();
  });

  await test('上限共用：子裁判的调用算进这次推演的总数，到了上限子裁判停在半路、主裁判跟着停；没结的照旧没结，子裁判开的件不算主裁判开着的', async () => {
    const m = model();
    const steps = [m.use([['delegate', { items: ['m1'] }]]), m.use([['open', { id: 'm1' }], ['grain', { delta: -10 }]]), m.use([['grain', { delta: -10 }]]), m.say('不该发到这里')];
    const t = await session(steps, { delegate: true, limits: { calls: 3 } });
    const r = await t.run.go();
    need(r.stop.reason === 'limit' && t.s.seen.length === 3, JSON.stringify([r.stop, t.s.seen.length]));
    eq([r.total.calls, t.w.grain], [3, 80]);
    const rc = plain(t.run.receipts())[0];
    eq([rc.ok, rc.content], [false, '【回执 r1】子裁判 s1 停在半路（到了设置里的上限（调用 3/3），这一轮已办完），落账：已落 2；没结的照旧没结：\n- m1「赈济河南」〔在办〕']);
    // 子裁判调卷开的件：主案单上是「在办」，但主案单「调卷开着的那件」不跟着换（回来时不算到它开的那件上）
    eq([t.run.docket.get('m1').status, t.run.docket.active()], ['active', null]);
    await t.s.close();
  });

  await test('玩家喊停连带子裁判：子裁判没办的照样回「未办」，交回停在半路；同一批还没开的子裁判不开、主裁判这一轮后面的调用都不办；继续时主裁判接着办', async () => {
    const m = model();
    const steps = [
      m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }], ['grain', { delta: -5 }]]),
      m.use([['grain', { delta: -10 }], ['halt', {}], ['grain', { delta: -7 }]]),
      closeBoth(m),
      m.say('收工。')
    ];
    const t = await session(steps, { delegate: true });
    const r = await t.run.go();
    need(r.stop.reason === 'aborted' && t.s.seen.length === 2, JSON.stringify([r.stop, t.s.seen.length]));
    eq([t.w.grain, t.w.log], [90, [-10]]);
    const [d, d2, g] = plain(t.run.receipts());
    need(d2.tag === '未办' && d2.paused && t.run.status().subs.length === 1, '同一批后面那位还没开就不开：' + JSON.stringify(d2));
    eq([d.ok, d.content], [false, '【回执 r1】子裁判 s1 停在半路（已叫停；已办的保留，可以继续），落账：已落 1、未办 1；没结的照旧没结：\n- m1「赈济河南」〔未办〕']);
    need(g.tag === '未办' && g.paused, JSON.stringify(g));
    const again = await t.run.go();
    need(again.stop.reason === 'done' && t.s.seen.length === 4, JSON.stringify([again.stop, t.s.seen.length]));
    noViolations(t.s);
    await t.s.close();
  });

  await test('子裁判出错停下：交回标不成（is_error），它写落了的算主裁判这一轮有进展，主裁判接着办；分办没许就没有这个工具，工具名和分办重了不认', async () => {
    const m = model();
    // 无进展 1 轮就留案：子裁判写落了、没结案，主裁判这一轮不算「只查不写不结」
    const steps = [m.use([['delegate', { items: ['m1'] }]]), m.use([['grain', { delta: -10 }]]), m.fail(401, 'bad key'), closeBoth(m), m.say('收工。')];
    const t = await session(steps, { delegate: true, rules: { noProgress: 1 } });
    const r = await t.run.go();
    need(r.stop.reason === 'done' && t.s.seen.length === 5, JSON.stringify([r.stop, t.s.seen.length]));
    const back = resultOf(t.s.seen[3], 0);
    need(back.error && /^【回执 r1】子裁判 s1 停在半路（.+），落账：已落 1；没结的照旧没结：\n- m1「赈济河南」〔未办〕$/.test(back.text), back.text);
    eq(t.run.docket.items().map((i) => i.status), ['closed', 'closed']);
    noViolations(t.s);
    await t.s.close();

    const u = await session([m.say('收工。')]);
    need(!u.run.registry.get('delegate'), '没许分办就没有分办工具');
    await u.s.close();
    let e = null;
    try { await session([], { delegate: true, addTools: () => [{ name: 'delegate', description: '重名', effect: 'read', parameters: { type: 'object', properties: {} }, handler: () => ({ ok: true }) }] }); }
    catch (err) { e = err; }
    need(e && /工具名和分办重了/.test(e.message), String(e && e.message));
  });

  await test('喊停在分办之前：这一轮后面的分办一位也不开，回执写「未办」，子裁判的名字不占；继续时再分照常', async () => {
    const m = model();
    const steps = [m.use([['halt', {}], ['delegate', { items: ['m1'] }]]), m.use([['delegate', { items: ['m1'] }]]), m.use([['close', { id: 'm1', account: '拨粮' }]]), m.say('办完。'),
      m.use([['close', { id: 'm2', account: '遣使议和' }]]), m.say('收工。')];
    const t = await session(steps, { delegate: true });
    need((await t.run.go()).stop.reason === 'aborted' && t.s.seen.length === 1, '停下');
    const d = plain(t.run.receipts())[1];
    need(d.tag === '未办' && d.paused && !t.run.status().subs.length, JSON.stringify(d));
    need((await t.run.go()).stop.reason === 'done', '接着办');
    eq(t.run.status().subs.map((x) => x.name), ['s1']);
    need(resultOf(t.s.seen[3], 0).text.startsWith('【回执 s1.r1】'), resultOf(t.s.seen[3], 0).text);
    noViolations(t.s);
    await t.s.close();
  });

  console.log('[smoke-referee-delegate] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
