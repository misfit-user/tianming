#!/usr/bin/env node
// scripts/smoke-referee-delegate.js — 分办与子裁判（推演两分·推1e）
//
// tuiyan-liangfen.md 3.10 与第九章推1e 的验收。子裁判是同一个循环、同一份系统词和工具清单，案单只有分给它的那几件；
// 不能再分；交回每件的着落、结案摘要、落账几条、它增补的件、它末了的话；上限、用量和主裁判共用；喊停连带。
// 桩模型、桩世界见 lib-referee-stub.js：主裁判和子裁判发到同一个桩服务器，一位一位办时请求的先后是定的，照脚本排。
'use strict';
const { need, plain, eq, model, lastText, lastResults, noViolations, session, closeBoth, firstText, routed } = require('./lib-referee-stub');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const textOf = (r) => typeof r.content === 'string' ? r.content : r.content.map((b) => b.text).join('');
const resultOf = (row, i) => { const r = lastResults(row)[i]; return { text: textOf(r), error: !!r.is_error }; };

const three = [{ title: '赈济河南' }, { title: '议和' }, { title: '修河' }];
const sub = (m, id, a, b) => [m.use([['grain', { delta: a }]]), m.use([['grain', { delta: b }], ['close', { id, account: '办了' }]]), m.say(id + ' 办完。')];
// 分办的事件：开 sN、回 sN；requests 为真时也记各位发请求（sN请），看得出轮次的先后
const events = (list, requests) => list.map((e) => e.type === 'delegate' ? '开' + e.data.sub : e.type === 'delegated' ? '回' + e.data.sub
  : requests && e.type === 'sub' && e.data.type === 'request' ? e.data.sub + '请' : '').filter(Boolean);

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
    // 子裁判照分办那张回执的编号起名：r7 分出去的叫 s7
    eq(main.slice(1).map((x) => x.reason), ['案单里没有 m9', 'm1 写了两遍', '参数不对：「items」应为列表，收到的是文字，没有执行', '没写分哪几件（items 是件的编号，如 ["m3"]）', 'm2「议和」已结，不用再分', '', 'm1 这一轮已分给子裁判 s7，一件只分给一位']);
    // 回执照调用先后接回对话，配对不乱
    eq(lastResults(t.s.seen[2]).map((x) => textOf(x).match(/^【回执 ([^·】]+)/)[1]), ['s7.r1', 's7.r2', 's7.r3', 's7.r4']);
    need(resultOf(t.s.seen[2], 3).text.includes('m1 已结，不能再改'), resultOf(t.s.seen[2], 3).text); // 不是「已已结」
    const back = lastResults(t.s.seen[3]).map((x) => textOf(x).match(/^【回执 (r\d+)/)[1]);
    eq(back, ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
    const sub = resultOf(t.s.seen[2], 0), deeper = resultOf(t.s.seen[2], 1);
    need(sub.error && sub.text.includes('m2 不归你办：分给你的只有 m1') && firstText(t.s.seen[1]).includes('你是子裁判 s7'), sub.text);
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

  await test('上限共用：子裁判的调用算进这次推演的总数，到了上限子裁判停在半路、主裁判跟着停；没结的照旧没结，子裁判开的件不算主裁判开着的；玩家调高上限再接着办，之后开的子裁判照调高的算', async () => {
    const m = model();
    const steps = [m.use([['delegate', { items: ['m1'] }]]), m.use([['open', { id: 'm1' }], ['grain', { delta: -10 }]]), m.use([['grain', { delta: -10 }]]),
      // 调高上限以后：再分给 s2 结了 m1，主裁判结 m2 收工
      m.use([['delegate', { items: ['m1'] }]]), m.use([['close', { id: 'm1', account: '拨粮二十' }]]), m.say('m1 办完。'), m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')];
    const t = await session(steps, { delegate: true, limits: { calls: 3 } });
    const r = await t.run.go();
    need(r.stop.reason === 'limit' && t.s.seen.length === 3, JSON.stringify([r.stop, t.s.seen.length]));
    eq([r.total.calls, t.w.grain], [3, 80]);
    const rc = plain(t.run.receipts())[0];
    eq([rc.ok, rc.content], [false, '【回执 r1】子裁判 s1 停在半路（到了设置里的上限（调用 3 次，上限 3 次），这一轮已办完），落账：已落 2；没结的照旧没结：\n- m1「赈济河南」〔在办〕']);
    // 子裁判调卷开的件：主案单上是「在办」，但主案单「调卷开着的那件」不跟着换（回来时不算到它开的那件上）
    eq([t.run.docket.get('m1').status, t.run.docket.active()], ['active', null]);

    t.run.limits.calls = 10;
    const r2 = await t.run.go();
    noViolations(t.s);
    need(r2.stop.reason === 'done' && t.s.seen.length === 8, JSON.stringify([r2.stop, t.s.seen.length]));
    eq(t.run.status().subs.map((x) => [x.name, x.stopped.reason]), [['s1', 'limit'], ['s2', 'done']]);
    eq([r2.total.calls, t.w.grain], [8, 80]);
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
    const t = await session(steps, { delegate: { limit: 1 } }); // 一次只开一位：第二位还排着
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

  await test('喊停在分办之前：这一轮后面的分办一位也不开，回执写「未办」；继续时再分照常，名字照分办那张回执的编号', async () => {
    const m = model();
    const steps = [m.use([['halt', {}], ['delegate', { items: ['m1'] }]]), m.use([['delegate', { items: ['m1'] }]]), m.use([['close', { id: 'm1', account: '拨粮' }]]), m.say('办完。'),
      m.use([['close', { id: 'm2', account: '遣使议和' }]]), m.say('收工。')];
    const t = await session(steps, { delegate: true });
    need((await t.run.go()).stop.reason === 'aborted' && t.s.seen.length === 1, '停下');
    const d = plain(t.run.receipts())[1];
    need(d.tag === '未办' && d.paused && !t.run.status().subs.length, JSON.stringify(d));
    need((await t.run.go()).stop.reason === 'done', '接着办');
    eq(t.run.status().subs.map((x) => x.name), ['s3']);
    need(resultOf(t.s.seen[3], 0).text.startsWith('【回执 s3.r1】'), resultOf(t.s.seen[3], 0).text);
    noViolations(t.s);
    await t.s.close();
  });

  await test('并着办：同时至多几位照「回合并发档位」；回答先到的也等轮到才落账，落账先后只看轮次；照录制重放，先后、账、对话原样复现', async () => {
    const m = model();
    const scripts = {
      main: [m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }], ['delegate', { items: ['m3'] }]]), m.say('收工。')],
      s1: sub(m, 'm1', -1, -10), s2: sub(m, 'm2', -2, -20), s3: sub(m, 'm3', -3, -30)
    };
    const r = routed(scripts, { s1: 90, s2: 5, s3: 5 }); // s1 的回答总是最晚到
    const seen = [];
    const t = await session([], { delegate: true, items: three, onEvent: (e) => seen.push(e) }, { route: r.route });
    t.c.P.conf.aiSubcallConcurrency = 2;
    const R = t.c.TM.TurnRecorder;
    R.begin({ transactionId: 'par' });
    const out = await t.run.go();
    R.finish('committed', { transactionId: 'par' });
    need(out.stop.reason === 'done', JSON.stringify(out.stop));
    noViolations(t.s);
    eq(r.peak(), 2); // 两位的请求同时压在桩上，第三位等前面退了才开
    // 轮次：s1、s2 一轮一轮轮着来；s1 办完在自己的轮次里交回、开 s3、退，接着轮 s2（它的回答早到了），s3 排在最后
    eq(events(seen, true), ['开s1', '开s2', 's1请', 's2请', 's1请', 's2请', 's1请', 's2请', '回s1', '开s3', '回s2', 's3请', 's3请', 's3请', '回s3']);
    // 落账：s1、s2 一轮一轮轮着来（s2 的回答先到也等 s1），s3 接在 s1 退的位置上
    eq(t.w.log, [-1, -2, -10, -20, -3, -30]);
    eq(plain(t.run.receipts()).map((x) => [x.id, x.sub, x.ok]), [['r1', 's1', true], ['r2', 's2', true], ['r3', 's3', true]]);
    eq(t.run.docket.items().map((i) => i.status), ['closed', 'closed', 'closed']);
    const tape = plain(R.last());
    await t.s.close();

    const d = await session([], { delegate: true, items: three });
    d.c.P.conf.aiSubcallConcurrency = 2;
    const D = d.c.TM.TurnRecorder;
    D.replay(tape);
    D.begin({ transactionId: 'dev' });
    const rd = await d.run.go();
    D.finish('committed', { transactionId: 'dev' });
    need(rd.stop.reason === 'done' && d.s.seen.length === 0, JSON.stringify([rd.stop, d.s.seen.length]));
    eq(d.w.log, t.w.log);
    eq(plain(d.run.conversation()), plain(t.run.conversation()));
    eq(plain(d.run.receipts()).map((x) => x.content), plain(t.run.receipts()).map((x) => x.content));
    const rep = plain(D.replayReport());
    need(rep.hits === tape.calls.length && !rep.miss.length && !rep.changed.length, JSON.stringify(rep));
    await d.s.close();
  });

  await test('并着办时子裁判没开成（规矩包出错）：交回停在半路，也等轮到它才交回；别位照办', async () => {
    const m = model();
    const scripts = {
      main: [m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'], rules: ['fiscal'] }], ['delegate', { items: ['m3'] }]]), m.use([['close', { id: 'm2', account: '自己办了' }]]), m.say('收工。')],
      s1: sub(m, 'm1', -1, -10), s3: sub(m, 'm3', -3, -30)
    };
    const r = routed(scripts, { s1: 5, s3: 5 });
    const seen = [];
    const rules = (names) => { if (names[0] === 'fiscal') throw new Error('规矩包坏了'); return ''; };
    const t = await session([], { delegate: { rules }, items: three, onEvent: (e) => seen.push(e) }, { route: r.route });
    const out = await t.run.go();
    need(out.stop.reason === 'done', JSON.stringify(out.stop));
    noViolations(t.s);
    eq(events(seen, true), ['开s1', '开s3', 's1请', '回s2', 's3请', 's1请', 's3请', 's1请', 's3请', '回s1', '回s3']);
    const rc = plain(t.run.receipts());
    eq(rc.slice(0, 3).map((x) => [x.id, x.sub, x.ok]), [['r1', 's1', true], ['r2', 's2', false], ['r3', 's3', true]]);
    eq(rc[1].content, '【回执 r2】子裁判 s2 停在半路（子裁判没开成：规矩包坏了），没有写账；没结的照旧没结：\n- m2「议和」〔未办〕');
    eq([t.w.log, t.run.status().subs.map((x) => x.name)], [[-1, -3, -10, -30], ['s1', 's3']]);
    eq(t.run.docket.items().map((i) => i.status), ['closed', 'closed', 'closed']);
    await t.s.close();
  });

  await test('并着办到了上限：查上限也在轮次里，谁的回答先到都一样——各花几次、总数、账都相同', async () => {
    const m = model();
    const once = async (delay) => {
      const steps = (a) => [m.use([['grain', { delta: a }]]), m.use([['grain', { delta: a * 10 }]]), m.use([['grain', { delta: a * 100 }]])];
      const scripts = { main: [m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }]])], s1: steps(-1), s2: steps(-2) };
      const r = routed(scripts, delay);
      const t = await session([], { delegate: true, limits: { calls: 5 } }, { route: r.route });
      const out = await t.run.go();
      noViolations(t.s);
      await t.s.close();
      return [out.stop.reason, out.total.calls, t.run.status().subs.map((s) => [s.name, s.rounds, s.stopped.reason]), t.w.log];
    };
    const slowFirst = await once({ s1: 30, s2: 2 }), slowSecond = await once({ s1: 2, s2: 30 });
    eq(slowFirst, plain(slowSecond));
    // 主裁判 1 次；s1 第二轮办完时总数 4，还能发；s2 第二轮办完时到了 5，停；s1 在路上的那次照办，总数 6
    eq(slowFirst, ['limit', 6, [['s1', 3, 'limit'], ['s2', 2, 'limit']], [-1, -2, -10, -20, -100]]);
  });

  await test('碰同一样东西的不同时办：件的 keys 和正在办的、或排在前面还没开的相交，就等前面那位办完；不相交的照并着办', async () => {
    const m = model();
    const items = [{ title: '赈济河南', keys: ['河南'] }, { title: '漕运', keys: ['河南', '漕运'] }, { title: '辽东', keys: ['辽东'] }, { title: '漕粮折色', keys: ['漕运'] }];
    const scripts = {
      main: [m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }], ['delegate', { items: ['m3'] }], ['delegate', { items: ['m4'] }]]), m.say('收工。')],
      s1: sub(m, 'm1', -1, -10), s2: sub(m, 'm2', -2, -20), s3: sub(m, 'm3', -3, -30), s4: sub(m, 'm4', -4, -40)
    };
    const r = routed(scripts, { s1: 20, s2: 5, s3: 60, s4: 5 });
    const seen = [];
    const t = await session([], { delegate: true, items, onEvent: (e) => seen.push(e) }, { route: r.route });
    const out = await t.run.go();
    need(out.stop.reason === 'done', JSON.stringify(out.stop));
    noViolations(t.s);
    // s2 碰着 s1（河南）等 s1；s4 没碰正在办的，可碰着排在前面的 s2（漕运），也等；s3 不相交，和 s1 一起开
    eq(events(seen), ['开s1', '开s3', '回s1', '开s2', '回s3', '回s2', '开s4', '回s4']);
    eq(t.run.docket.items().map((i) => i.status), ['closed', 'closed', 'closed', 'closed']);
    await t.s.close();
  });

  await test('并着办几位：玩家调了「回合并发档位」照设置；没调安卓照串行护栏一次一位；调用方给的只顶替桌面缺省的 3 位', async () => {
    const m = model();
    const run = async (setup, extra) => {
      const scripts = { main: [m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }]]), m.say('收工。')], s1: sub(m, 'm1', -1, -10), s2: sub(m, 'm2', -2, -20) };
      const r = routed(scripts, { s1: 30, s2: 30 });
      const t = await session([], Object.assign({ delegate: true }, extra), { route: r.route });
      setup(t.c);
      const out = await t.run.go();
      need(out.stop.reason === 'done', JSON.stringify(out.stop));
      await t.s.close();
      return [r.peak(), t.c.TM.Referee.Delegate.concurrency(extra && extra.delegate === true ? {} : extra)];
    };
    // 照游戏里 tm-platform.js 的判定装成安卓；不装 window.Capacitor（那会让请求改走原生 HTTP 插件，桩收不到）
    const android = (c) => { c.TM.platform = { kind: 'capacitor' }; };
    eq(await run(android), [1, 1]);
    eq(await run((c) => { android(c); c.P.conf.aiSubcallConcurrency = 2; }), [2, 2]);
    eq(await run(() => {}), [2, 3]); // 桌面缺省 3 位（这批只有两位）
    eq(await run(() => {}, { delegate: { limit: 1 } }), [1, 1]);
    eq(await run(android, { delegate: { limit: 2 } }), [1, 1]); // 调用方绕不过安卓的护栏
    eq(await run((c) => { c.P.conf.aiSubcallConcurrency = 2; }, { delegate: { limit: 1 } }), [2, 2]);
  });

  await test('并着办时玩家喊停：正在办的几位都停在半路，交回各自的；继续时主裁判接着办', async () => {
    const m = model();
    const scripts = {
      main: [m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }]]), closeBoth(m), m.say('收工。')],
      s1: [m.use([['grain', { delta: -1 }], ['halt', {}], ['grain', { delta: -9 }]])], s2: [m.use([['grain', { delta: -2 }]])]
    };
    const r = routed(scripts, { s1: 5, s2: 60 });
    const t = await session([], { delegate: true }, { route: r.route });
    const out = await t.run.go();
    need(out.stop.reason === 'aborted', JSON.stringify(out.stop));
    eq(t.w.log, [-1]); // s2 的回答到时已喊停：不再落账
    eq(plain(t.run.receipts()).map((x) => [x.sub, x.ok, /停在半路（已叫停/.test(x.content)]), [['s1', false, true], ['s2', false, true]]);
    const again = await t.run.go();
    need(again.stop.reason === 'done', JSON.stringify(again.stop));
    noViolations(t.s);
    await t.s.close();
  });

  await test('拒答单办：许了分办，拒的那件交一位子裁判（j1）另开一条只有这一件的对话再办，交回的接在主裁判下一轮；它再被拒就留案；子裁判自己拒答不再分，照旧提示只办这一件', async () => {
    const m = model();
    const seen = [];
    const t = await session([m.use([['open', { id: 'm1' }]]), m.refuse(), m.use([['grain', { delta: -10 }], ['close', { id: 'm1', account: '拨粮' }]]), m.say('m1 办完。'),
      m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')], { delegate: true, onEvent: (e) => seen.push(e) });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && t.s.seen.length === 6, JSON.stringify([r.stop, t.s.seen.length]));
    const [main1, , j1a, j1b, main3] = t.s.seen;
    eq([j1a.body.system, j1a.body.tools], plain([main1.body.system, main1.body.tools]));
    const first = firstText(j1a);
    ['子裁判 j1', '- m1「赈济河南」〔在办〕（拒答 1 次）', '交代：这件在主裁判那里办的时候回答被拒了'].forEach((s) => need(first.includes(s), '缺「' + s + '」：\n' + first));
    need(!first.includes('m2「议和」〔'), '别的件不在它的案单上');
    need(resultOf(j1b, 0).text.startsWith('【回执 j1.r1·已落】粮 100 → 90'), resultOf(j1b, 0).text);
    need(lastText(main3).includes('【拒答】上一轮的回答被拒了，没办成。已把 m1「赈济河南」单独拿出来，另开一条只有这一件的对话，交给子裁判 j1 办；它交回的：\n' +
      '子裁判 j1 办完了，落账：已落 1：\n- m1「赈济河南」〔已结〕结案：拨粮\n它末了的话：m1 办完。'), lastText(main3));
    // 单办不占主裁判的回执编号
    eq(plain(t.run.receipts()).map((x) => x.id), ['r1', 'r2']);
    eq(t.run.status().subs.map((x) => [x.name, x.stopped.reason]), [['j1', 'done']]);
    eq(seen.filter((e) => e.type === 'refused').map((e) => e.data), [{ id: 'm1', count: 1, deferred: false, sub: 'j1' }]);
    eq([t.run.docket.get('m1').status, t.run.docket.get('m1').refusals, t.w.grain, r.total.calls], ['closed', 1, 90, 6]);
    await t.s.close();

    // 单办的那位再被拒：这件拒答 2 次，留案；交回主裁判
    const m2 = model();
    const u = await session([m2.refuse(), m2.refuse(), m2.say('m1 办不了。'), m2.use([['close', { id: 'm2', account: '议和' }]]), m2.say('收工。')], { delegate: true });
    const ru = await u.run.go();
    noViolations(u.s);
    need(ru.stop.reason === 'done' && u.s.seen.length === 5, JSON.stringify([ru.stop, u.s.seen.length]));
    need(/【拒答】m1「赈济河南」拒答 2 次，已留案/.test(lastText(u.s.seen[2])), lastText(u.s.seen[2]));
    need(lastText(u.s.seen[3]).includes('交给子裁判 j1 办；它交回的：\n子裁判 j1 办完了，没有写账：\n- m1「赈济河南」〔留案〕缘由：拒答 2 次'), lastText(u.s.seen[3]));
    const m1 = u.run.docket.get('m1');
    eq([m1.status, m1.by, m1.refusals, u.run.status().subs.map((x) => x.name)], ['deferred', 'refusal', 2, ['j1']]);
    await u.s.close();

    // 子裁判自己拒答：不能再分，提示这一轮只办这一件
    const m3 = model();
    const v = await session([m3.use([['delegate', { items: ['m1'] }]]), m3.refuse(), m3.use([['close', { id: 'm1', account: '拨粮' }]]), m3.say('m1 办完。'),
      m3.use([['close', { id: 'm2', account: '议和' }]]), m3.say('收工。')], { delegate: true });
    const rv = await v.run.go();
    noViolations(v.s);
    need(rv.stop.reason === 'done' && v.s.seen.length === 6, JSON.stringify([rv.stop, v.s.seen.length]));
    need(/【拒答】上一轮的回答被拒了。先把 m1「赈济河南」单独拿出来办：这一轮只办这一件/.test(lastText(v.s.seen[2])), lastText(v.s.seen[2]));
    eq([v.run.status().subs.map((x) => [x.name, x.stopped.reason]), v.run.docket.get('m1').refusals], [[['s1', 'done']], 1]);
    await v.s.close();
  });

  await test('拒答单办：拒答一到玩家就喊停，那位还没开，接着办时再开；到了上限停着不开，调高了再开；那位停在半路、件没结，主裁判再被拒就留案，不再开第二位', async () => {
    const steps = (m) => [m.use([['open', { id: 'm1' }]]), m.refuse(), m.use([['close', { id: 'm1', account: '拨粮' }]]), m.say('m1 办完。'),
      m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')];
    let t = null;
    t = await session(steps(model()), { delegate: true, onEvent: (e) => { if (e.type === 'refused') t.run.stop(); } });
    const r = await t.run.go();
    need(r.stop.reason === 'aborted' && t.s.seen.length === 2 && !t.run.status().subs.length, JSON.stringify([r.stop, t.s.seen.length]));
    const again = await t.run.go();
    noViolations(t.s);
    need(again.stop.reason === 'done' && t.s.seen.length === 6 && firstText(t.s.seen[2]).includes('子裁判 j1'), JSON.stringify([again.stop, t.s.seen.length]));
    eq([t.run.status().subs.map((x) => [x.name, x.stopped.reason]), t.run.docket.get('m1').status], [[['j1', 'done']], 'closed']);
    await t.s.close();

    const u = await session(steps(model()), { delegate: true, limits: { calls: 2 } });
    const ru = await u.run.go();
    need(ru.stop.reason === 'limit' && u.s.seen.length === 2 && !u.run.status().subs.length, JSON.stringify([ru.stop, u.s.seen.length]));
    u.run.limits.calls = 10;
    const ru2 = await u.run.go();
    noViolations(u.s);
    need(ru2.stop.reason === 'done' && u.s.seen.length === 6, JSON.stringify([ru2.stop, u.s.seen.length]));
    eq([u.run.status().subs.map((x) => [x.name, x.stopped.reason]), u.run.docket.get('m1').status], [[['j1', 'done']], 'closed']);
    await u.s.close();

    // j1 办到一半玩家喊停（halt），m1 没结；接着办，主裁判又被拒：m1 拒答 2 次留案，不再开 j2
    const m = model();
    const seen = [];
    const v = await session([m.refuse(), m.use([['halt', {}]]), m.refuse(), m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')], { delegate: true, onEvent: (e) => seen.push(e) });
    const rv = await v.run.go();
    need(rv.stop.reason === 'aborted' && v.s.seen.length === 2, JSON.stringify([rv.stop, v.s.seen.length]));
    eq(seen.filter((e) => e.type === 'request').length, 1, '喊停以后主裁判不再发请求');
    const rv2 = await v.run.go();
    noViolations(v.s);
    need(rv2.stop.reason === 'done' && v.s.seen.length === 5, JSON.stringify([rv2.stop, v.s.seen.length]));
    need(lastText(v.s.seen[2]).includes('子裁判 j1 停在半路（已叫停'), lastText(v.s.seen[2]));
    eq(seen.filter((e) => e.type === 'refused').map((e) => e.data), [{ id: 'm1', count: 1, deferred: false, sub: 'j1' }, { id: 'm1', count: 2, deferred: true, sub: null }]);
    const m1 = v.run.docket.get('m1');
    eq([m1.status, m1.by, v.run.status().subs.map((x) => [x.name, x.stopped.reason])], ['deferred', 'refusal', [['j1', 'aborted']]]);
    await v.s.close();
  });

  console.log('[smoke-referee-delegate] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
