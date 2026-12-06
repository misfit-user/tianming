#!/usr/bin/env node
// scripts/smoke-referee-resume.js — 裁判的录、撤、续（推演两分·推1d）
//
// tuiyan-liangfen.md 3.12「撤、续、录」与第九章推1d 的验收：中途掐断再重放，账不重复落；同一份录制重放逐条相同；
// v2 的录制明确拒绝，v3 有金样（金样在 smoke-turn-recorder.js）。桩模型、桩世界见 lib-referee-stub.js。
//
// 「中途关了游戏」这样造：桩工具 nap 在掐断的那一盘里一直不回，世界停在那一步；重开是另起一盘（世界回到按键之前），
// 带上推演日志续办，桩模型只备接着真办的那几次回答。对照是同一份脚本一口气办完的那一盘。
'use strict';
const { need, plain, eq, boot, model, lastText, noViolations, stub, fixture, session, closeBoth } = require('./lib-referee-stub');
const { database } = require('./lib-recovery-vault-fixture');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
// 回执里只有落下的时刻每次不同
const receipts = (run) => plain(run.receipts()).map((r) => { delete r.at; return r; });

// 推演日志：内存存处（另起一盘拿它的 Journal，不发请求）；世界指纹、世界由调用方算，这里给定
const J = boot('http://127.0.0.1:9/v1/messages').TM.Referee.Journal;
const FP = { fingerprint: 'fp-turn-3', world: 'camp|tl' };
// nap：在掐断的那一盘里一直不回（当游戏关了），别的盘里照常回
const napTool = (hang, onHang) => [{ name: 'nap', description: '（测试用：办到这里游戏关了）', effect: 'read', parameters: { type: 'object', properties: {} },
  handler: () => { if (!hang) return { ok: true, text: '记下了' }; onHang(); return new Promise(() => {}); } }];
const tools = (hang, onHang, more) => (w) => napTool(hang, onHang).concat(more ? more(w) : []);
// 一口气办完的对照
async function straight(steps, extra, stubOpts) {
  extra = extra || {};
  const t = await session(steps, Object.assign({}, extra, { addTools: tools(false, null, extra.addTools) }), stubOpts);
  return t;
}
// 写着日志办，办到 nap 掐断；回存处和掐断的那一盘
async function crash(steps, extra, stubOpts) {
  extra = extra || {};
  const store = J.memoryStore();
  let hung = null;
  const hanging = new Promise((r) => { hung = r; });
  const t = await session(steps, Object.assign({}, extra, { addTools: tools(true, () => hung(), extra.addTools), journal: Object.assign({ store }, FP) }), stubOpts);
  if (extra.before) await extra.before(t);
  t.run.go(); // 不等：办到 nap 就一直挂着
  await hanging;
  await t.s.close();
  return { t, store };
}
// 重开：另起一盘（世界回到按键之前），找回日志续办
async function reopen(store, steps, extra, stubOpts) {
  extra = extra || {};
  const row = await J.find(store, FP);
  need(row, '找不到能续办的日志');
  const t = await session(steps, Object.assign({}, extra, { addTools: tools(false, null, extra.addTools), journal: Object.assign({ store: extra.journalStore || store }, FP), resume: row }), stubOpts);
  return { t, row };
}

(async () => {
  await test('录了再放：同一份录制重放，模型一次不调，对话、回执、账逐条相同；v2 的录制不认', async () => {
    const m = model();
    const steps = [m.use([['look', {}], ['open', { id: 'm1' }]], '先看案单。'), m.use([['grain', { delta: -30 }]]), m.empty(), closeBoth(m), m.say('收工。')];
    const a = await session(steps);
    const R = a.c.TM.TurnRecorder;
    R.begin({ transactionId: 'rec' });
    const ra = await a.run.go();
    R.finish('committed', { transactionId: 'rec' });
    noViolations(a.s);
    const tape = JSON.parse(JSON.stringify(R.last()));
    need(ra.stop.reason === 'done' && tape.version === 3, JSON.stringify([ra.stop, tape.version]));
    eq(tape.calls.map((x) => x.kind + '|' + x.id + '#' + x.n), ['conversation|referee#1', 'conversation|referee#2', 'conversation|referee#3', 'conversation|referee#4', 'conversation|referee#5']);
    await a.s.close();

    // 换一台：桩模型一条脚本都没有，真发出去就是违规
    const b = await session([]);
    const B = b.c.TM.TurnRecorder;
    B.replay(tape);
    B.begin({ transactionId: 'replay' });
    const rb = await b.run.go();
    B.finish('committed', { transactionId: 'replay' });
    need(b.s.seen.length === 0, '重放时调到了模型：' + b.s.seen.length + ' 次');
    eq(plain(rb), plain(ra));
    eq(plain(b.run.conversation()), plain(a.run.conversation()));
    eq(receipts(b.run), receipts(a.run));
    eq([b.w.grain, b.w.log], [a.w.grain, a.w.log]);
    const rep = plain(B.replayReport());
    need(rep.hits === 5 && !rep.miss.length && !rep.changed.length && !rep.unused.length, JSON.stringify(rep));
    let stale = null;
    try { B.replay(Object.assign({}, tape, { version: 2 })); } catch (e) { stale = e; }
    need(stale && stale.message.includes('这一盘是 v2'), String(stale && stale.message));
    await b.s.close();
  });

  await test('撤回整次：照开工前快照回到按键之前；撤回了再 go、再收束都不调模型', async () => {
    const m = model();
    let t = null, restores = 0, release = null;
    const held = new Promise((r) => { release = r; });
    t = await session([m.use([['grain', { delta: -30 }], ['halt', {}], ['grain', { delta: -7 }]]), closeBoth(m), m.say('收工。')],
      { rollback: async () => { restores++; await held; Object.assign(t.w, JSON.parse(before)); return true; } });
    const before = JSON.stringify(t.w);
    const r = await t.run.go();
    need(r.stop.reason === 'aborted' && t.w.grain === 70, JSON.stringify(r));
    // 回滚当中再 go 不认
    const pending = t.run.undo();
    let mid = null;
    try { await t.run.go(); } catch (err) { mid = err; }
    release();
    const u = await pending;
    need(mid && /已在办/.test(mid.message), String(mid && mid.message));
    need(u.stop.reason === 'undone' && restores === 1 && t.run.closed, JSON.stringify(u));
    eq([t.w.grain, t.w.log], [100, []]);
    const again = await t.run.go(), wrapped = await t.run.wrapUp(), twice = await t.run.undo();
    need([again, wrapped, twice].every((x) => x.stop.reason === 'undone') && restores === 1 && t.s.seen.length === 1, JSON.stringify([again.stop, wrapped.stop, twice.stop, restores, t.s.seen.length]));
    noViolations(t.s);
    await t.s.close();
  });

  await test('就此收束：没结的留案（增补的也一样），已结的照旧；收束了再 go 不调模型', async () => {
    const m = model();
    const t = await session([m.use([['close', { id: 'm1', account: '拨粮赈济' }], ['add', { title: '查盐课' }], ['halt', {}]]), m.say('不该发到这里')]);
    const r = await t.run.go();
    need(r.stop.reason === 'aborted', JSON.stringify(r));
    const w = await t.run.wrapUp();
    need(w.stop.reason === 'wrapped' && /没结的 2 件已留案/.test(w.stop.message) && t.run.closed, JSON.stringify(w));
    eq(t.run.docket.items().map((i) => [i.id, i.status, i.reason, i.by]), [['m1', 'closed', '', ''], ['m2', 'deferred', '玩家就此收束', 'player'], ['m3', 'deferred', '玩家就此收束', 'player']]);
    eq(w.docket, { total: 3, open: 0, active: 0, closed: 1, failed: 0, deferred: 2 });
    const again = await t.run.go();
    need(again.stop.reason === 'wrapped' && t.s.seen.length === 1, JSON.stringify([again.stop, t.s.seen.length]));
    let e = null;
    try { await t.run.undo(); } catch (err) { e = err; }
    need(e && /没有开工前快照/.test(e.message), String(e && e.message));
    await t.s.close();
  });

  await test('撤、收束：推演还在办时不认；办完了再 go 不调模型，还能撤；存档换了撤不了', async () => {
    const m = model();
    let restores = 0;
    const t = await session([Object.assign(m.say('迟到'), { delayMs: 300 }), closeBoth(m), m.say('收工。')], { rollback: () => { restores++; return true; } });
    const p = t.run.go();
    await new Promise((r) => setTimeout(r, 40));
    const errs = [];
    for (const act of ['undo', 'wrapUp']) { try { await t.run[act](); errs.push(null); } catch (err) { errs.push(err.message); } }
    need(errs.every((x) => /还在办/.test(x)) && restores === 0, JSON.stringify(errs));
    t.run.stop();
    need((await p).stop.reason === 'aborted', '停下');
    const done = await t.run.go();
    need(done.stop.reason === 'done' && t.run.closed, JSON.stringify(done));
    const seen = t.s.seen.length, more = await t.run.go();
    need(more.stop.reason === 'done' && t.s.seen.length === seen, JSON.stringify([more.stop, seen, t.s.seen.length]));
    // 办完了快照还在就还能撤（成史落盘以后给不给撤，推3 定）
    const back = await t.run.undo();
    need(back.stop.reason === 'undone' && restores === 1 && t.s.seen.length === seen, JSON.stringify([back.stop, restores]));
    noViolations(t.s);
    await t.s.close();

    // 撤回没成（回 false、抛错）：推演照旧停着，没了结，可以接着办
    const m2 = model();
    let answer = false;
    const u = await session([m2.use([['grain', { delta: -5 }], ['halt', {}]]), closeBoth(m2), m2.say('收工。')], { rollback: () => { if (answer === 'throw') throw new Error('快照坏了'); return answer; } });
    need((await u.run.go()).stop.reason === 'aborted', '停下');
    const fails = [];
    for (const a of [false, 'throw']) { answer = a; try { await u.run.undo(); fails.push(null); } catch (err) { fails.push(err.message); } }
    eq(fails, ['撤回没成：开工前快照回不去', '撤回没成：快照坏了']);
    need(!u.run.closed && !u.run.running && (await u.run.go()).stop.reason === 'done', '撤回没成照旧能接着办');
    await u.s.close();

    let stale = 0;
    const v = await session([], { call: async () => ({ ok: false, error: { code: 'stale-world', message: '存档已换' } }), rollback: () => { stale++; return true; } });
    need((await v.run.go()).stop.reason === 'stale-world', 'stale');
    let e = null;
    try { await v.run.undo(); } catch (err) { e = err; }
    need(e && /存档已换，撤回不了/.test(e.message) && stale === 0, String(e && e.message));
    await v.s.close();
  });

  await test('续办：中途关了游戏，读回按键前的世界照日志重放——模型不再调、账不重复落；放完接着真办，对话、回执与一口气办完的逐条相同；办完日志清掉', async () => {
    const m = model();
    const steps = [
      m.use([['look', {}], ['open', { id: 'm1' }]], '先看案单。'),
      m.use([['grain', { delta: -30 }]]),
      m.use([['close', { id: 'm1', account: '拨粮赈济' }], ['nap', {}]]),
      m.use([['close', { id: 'm2', account: '遣使议和' }]]),
      m.say('收工。')
    ];
    const ref = await straight(steps);
    need((await ref.run.go()).stop.reason === 'done', '对照办完');
    const { t: a, store } = await crash(steps);
    need(a.w.grain === 70 && a.s.seen.length === 3, '掐断时办到第 3 轮');
    const row = await J.find(store, FP);
    // 存的是第 3 次回答到手那一刻：回答 3 次、回执记到上一轮（第 3 轮的工具没办完）；案单 0/2 结
    need(row.entries.length === 3 && row.receipts.length === 3 && row.entries.every((e, i) => e.req === i + 1 && e.purpose === 'round'), JSON.stringify(row.entries.map((e) => [e.req, e.purpose])));
    eq(row.docket, { total: 2, open: 1, active: 1, closed: 0, failed: 0, deferred: 0 });
    need(await J.find(store, Object.assign({}, FP, { fingerprint: 'fp-other' })) === null && await J.find(store, Object.assign({}, FP, { world: 'camp|tl2' })) === null, '世界指纹或世界不同不认');

    // 盯着续办时每次写进日志的有几次回答：放日志当中不写，免得拿半截盖了存着的整份
    const wrote = [];
    const spy = { load: () => store.load(), save: (r) => { wrote.push(JSON.parse(r.data).entries.length); return store.save(r); }, clear: (f) => store.clear(f) };
    const { t: b } = await reopen(store, steps.slice(3), { journalStore: spy });
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'done' && b.s.seen.length === 2 && rb.requests === 5, JSON.stringify([rb, b.s.seen.length]));
    need(wrote.length && Math.min(...wrote) >= 3, '放日志当中写了半截：' + wrote);
    eq([b.w.grain, b.w.log], [70, [-30]]);
    eq(plain(b.run.conversation()), plain(ref.run.conversation()));
    eq(receipts(b.run), receipts(ref.run));
    eq(b.s.seen[0].body, ref.s.seen[3].body, '接着真办的头一次与一口气办完的第 4 次一字不差');
    eq(plain(b.run.status()).resume, { total: 3, used: 3, pending: 0, ended: true, diverged: false, diffs: [] });
    need(await J.find(store, FP) === null && plain(b.run.status()).journal.state === 'cleared', '办完日志清掉');
    await ref.s.close(); await b.s.close();
  });

  await test('续办：重办出的回执和上次不一样，以现在的为准，记一笔；接着真办时告诉模型', async () => {
    const m = model();
    const steps = [m.use([['grain', { delta: -30 }]]), m.use([['close', { id: 'm1', account: '拨粮赈济' }], ['nap', {}]]), m.use([['close', { id: 'm2', account: '遣使议和' }]]), m.say('收工。')];
    const { store } = await crash(steps);
    const { t: b } = await reopen(store, steps.slice(2));
    b.w.grain = 90; // 世界和上次不完全一样（比如掷骰不同）：同一笔账重办出的回执变了
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'done' && b.s.seen.length === 2, JSON.stringify(rb));
    eq([b.w.grain, b.w.log], [60, [-30]]);
    eq(plain(b.run.status()).resume.diffs, [{ id: 'r1', tool: 'grain', was: '粮 100 → 70', now: '粮 90 → 60' }]);
    need(plain(b.run.trace()).some((e) => e.type === 'resume-diff' && e.data.id === 'r1'), '记了一笔');
    const sent = JSON.stringify(b.s.seen[0].body.messages);
    need(sent.includes('粮 90 → 60') && !sent.includes('粮 100 → 70。'), '对话里是重办出的回执');
    const tail = lastText(b.s.seen[0]);
    need(/^【续办】/.test(tail) && tail.includes('- r1（grain）上次：粮 100 → 70；这次：粮 90 → 60'), tail);
    need(!lastText(b.s.seen[1]).includes('【续办】'), '只提醒一次');
    await b.s.close();
  });

  await test('续办：原来请求中途喊停、工具办到一半喊停、接口出错又接着办的，放的时候都不停；喊停没办的照样不办；调用编号接着原来的', async () => {
    const m = model();
    let stopper = null;
    const pause = () => [{ name: 'pause', description: '（测试用：办到这里玩家点了停）', effect: 'read', parameters: { type: 'object', properties: {} },
      handler: () => { if (stopper) stopper(); return { ok: true, text: '记下了' }; } }];
    const steps = [
      Object.assign(m.say('迟到'), { delayMs: 400 }),
      m.use([['grain', { delta: -5 }], ['pause', {}], ['grain', { delta: -7 }]]),
      m.fail(401, 'nope'),
      m.use([['grain', { delta: -7 }], ['nap', {}]]),
      closeBoth(m),
      m.say('收工。')
    ];
    const deny = m.fail(401, 'again');
    // 一盘里喊停两次、接口出错一次，每次停下都接着办
    const drive = async (t) => {
      stopper = () => t.run.stop();
      const p = t.run.go();
      setTimeout(() => t.run.stop(), 60);
      const stops = [(await p).stop.reason, (await t.run.go()).stop.reason, (await t.run.go()).stop.reason];
      stopper = null;
      return stops;
    };
    const ref = await straight(steps, { addTools: pause });
    eq(await drive(ref), ['aborted', 'aborted', 'http']);
    need((await ref.run.go()).stop.reason === 'done', '对照办完');
    const { store } = await crash(steps, { addTools: pause, before: async (t) => { eq(await drive(t), ['aborted', 'aborted', 'http']); } });
    const row = await J.find(store, FP);
    eq(row.entries.map((e) => e.req), [2, 3, 4], '请求中途喊停的那次不进日志');
    const rounds = [], h = {};
    // 放完了真办：头一次又碰上接口出错，这回照停（这一次不是放的）；再接着办到收工
    const { t: b } = await reopen(store, [deny].concat(steps.slice(4)), { addTools: pause, call: (conv, o) => { rounds.push(o.round); return h.c.callAIConversation(conv, o); } });
    h.c = b.c;
    const r0 = await b.run.go();
    need(r0.stop.reason === 'http' && b.s.seen.length === 1, '放完了真办碰上的停照停：' + JSON.stringify(r0));
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'done' && b.s.seen.length === 3, JSON.stringify(rb));
    eq(rounds, [5, 6, 7], '接着真办的调用编号接着原来的');
    eq([b.w.grain, b.w.log], [88, [-5, -7]]);
    const r3 = receipts(b.run).find((r) => r.id === 'r3');
    need(r3.attempted === false && r3.paused && r3.tag === '未办' && /推演中途暂停/.test(r3.content), JSON.stringify(r3));
    eq(plain(b.run.conversation()), plain(ref.run.conversation()));
    eq(b.s.seen[1].body, ref.s.seen[4].body);
    await ref.s.close(); await b.s.close();
  });

  await test('续办：放日志的几轮不按上限拦、不等；放完了上限照算，调高再接着办；时长接着上次的算', async () => {
    const m = model();
    const steps = [m.use([['grain', { delta: 1 }]]), m.fail(503, 'busy'), m.use([['grain', { delta: 1 }]]), m.use([['grain', { delta: 1 }]]),
      m.use([['close', { id: 'm1', account: '拨粮' }], ['nap', {}]]), m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')];
    const { t: a, store } = await crash(steps, { limits: { calls: 3 }, before: async (t) => {
      const r = await t.run.go();
      need(r.stop.reason === 'limit' && r.requests === 4 && t.sleeps.length === 1, JSON.stringify([r, t.sleeps]));
      t.run.limits.calls = 10;
    } });
    need(a.s.seen.length === 5, '掐断时办到第 5 次');
    const { t: b } = await reopen(store, steps.slice(5), { limits: { calls: 3 } });
    const r1 = await b.run.go();
    need(r1.stop.reason === 'limit' && r1.requests === 5 && r1.rounds === 4 && b.s.seen.length === 0 && b.sleeps.length === 0, JSON.stringify([r1, b.s.seen.length, b.sleeps]));
    eq(b.w.log, [1, 1, 1]);
    eq((await J.find(store, FP)).entries.map((e) => e.req), [1, 2, 3, 4, 5], '放完了存下的日志连放过的几次一起');
    b.run.limits.calls = 10;
    const r2 = await b.run.go();
    noViolations(b.s);
    need(r2.stop.reason === 'done' && b.s.seen.length === 2, JSON.stringify(r2));
    await b.s.close();

    // 上次办了一分半，这回时长上限一分钟：日志一放完就到上限，不再调模型
    const c = await session([], { journal: Object.assign({ store: J.memoryStore() }, FP), resume: { entries: [], receipts: [], elapsed: 90000, at: 1 }, limits: { ms: 60000 } });
    const r3 = await c.run.go();
    need(r3.stop.reason === 'limit' && r3.stop.limit.kind === 'ms' && r3.stop.limit.used >= 90000 && c.s.seen.length === 0, JSON.stringify(r3));
    await c.s.close();
  });

  await test('续办：压前情的时机对不上日志（这回该写摘要日志里是办案，或者反过来），从那里起真办，后面的日志不放；放过的账只落一次；回执变了的提醒照样带到', async () => {
    // 桩模型照请求体报用量（中文一字 0.6、其余 0.15），循环照它校准估值；读案卷回得长，好把对话撑到水位
    const usage = (row) => {
      const s = JSON.stringify(row.body), cjk = (s.match(/[\u3400-\u9fff]/g) || []).length;
      return { input_tokens: Math.ceil(cjk * 0.6 + (s.length - cjk) * 0.15), output_tokens: 10 };
    };
    const reader = () => [{ name: 'read', description: '读案卷', effect: 'read', parameters: { type: 'object', properties: {} },
      handler: (input, ctx) => ({ ok: true, text: '案卷（' + ((ctx.docket.active() || {}).id || '?') + '）：' + '河南大旱，赤地千里，饥民流徙，府库空虚。'.repeat(200) }) }];
    const m = model();
    const head = [m.use([['open', { id: 'm1' }]]), m.use([['grain', { delta: -30 }]]), m.use([['read', {}]])];
    const tail = m.use([['close', { id: 'm1', account: '拨粮赈济' }], ['nap', {}]]);
    const summary = m.say('【摘要】m1 拨粮三十已落，待结。');
    const resumes = (t) => plain(t.run.trace()).filter((e) => e.type === 'resume').map((e) => [e.data.used, e.data.dropped, e.data.diverged]);
    const NOTE = '- r2（grain）上次：粮 100 → 70；这次：粮 90 → 60';

    // ① 上次没压过；这回窗口小了，第 4 次发之前要先写摘要，日志里第 4 次却是办案
    const { t: a, store } = await crash(head.concat([tail]), { addTools: reader }, { usage });
    const est = plain(a.run.trace()).filter((e) => e.type === 'request').map((e) => e.data.estimate);
    const rules = a.c.TM.Referee.Context.RULES;
    // 窗口摆在前三次估值的最大者和第 4 次之间（估值跟着校准走，不一定一轮比一轮大）：第 4 次发之前才过水位，没有结了的件可折
    const W = Math.round((Math.max(est[0], est[1], est[2]) + est[3]) / 2 / rules.compactAt);
    need(W * rules.compactAt < est[3], '第 4 次要过水位：' + est);
    const { t: b } = await reopen(store, [summary, closeBoth(m), m.say('收工。')], { addTools: reader, context: { window: W, reserve: 0 } }, { usage });
    b.w.grain = 90;
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'done' && b.s.seen.length === 3, JSON.stringify([rb, b.s.seen.length]));
    need(lastText(b.s.seen[0]).includes('【压前情】'), '头一次真调的是写摘要');
    eq(plain(b.run.status()).resume.diverged, true);
    eq(resumes(b), [[3, 1, true]]);
    eq([b.w.grain, b.w.log], [60, [-30]]);
    eq(plain(b.run.trace()).filter((e) => e.type === 'compact').slice(0, 1).map((e) => [e.data.kind, e.data.summary]), [['recap', true]], '头一回是写了摘要的压前情');
    need(lastText(b.s.seen[1]).includes(NOTE), '回执变了的提醒带到压完以后那一轮：' + lastText(b.s.seen[1]));
    await b.s.close();

    // ② 上次在第 4 次写过摘要；这回窗口大了，不用写，日志里第 4 次却是摘要：这一轮就真办，提醒接在这一次后面
    const { store: store2 } = await crash(head.concat([summary, tail]), { addTools: reader, context: { window: W, reserve: 0 } }, { usage });
    eq((await J.find(store2, FP)).entries.map((e) => e.purpose), ['round', 'round', 'round', 'summary', 'round']);
    const { t: c } = await reopen(store2, [closeBoth(m), m.say('收工。')], { addTools: reader }, { usage });
    c.w.grain = 90;
    const rc = await c.run.go();
    noViolations(c.s);
    need(rc.stop.reason === 'done' && c.s.seen.length === 2, JSON.stringify([rc, c.s.seen.length]));
    eq(resumes(c), [[3, 2, true]]);
    eq([c.w.grain, c.w.log], [60, [-30]]);
    need(lastText(c.s.seen[0]).includes(NOTE), '提醒接在对不上的这一次后面：' + lastText(c.s.seen[0]));
    await c.s.close();
  });

  await test('推演日志：只存回答和回执，不存系统词、玩家的令、工具清单、密钥；本机存储重开读得回，对不上、拆不开的不认，只清自己那份；写不进、太大都不碍推演', async () => {
    const m = model();
    const steps = [m.use([['grain', { delta: -30 }]], '先拨粮。'), m.use([['close', { id: 'm1', account: '拨粮赈济' }], ['nap', {}]])];
    const db = database();
    const s = await stub(steps);
    const c = boot(s.url);
    c.indexedDB = db.api;
    let hung = null;
    const hanging = new Promise((r) => { hung = r; });
    const f = fixture(c, { addTools: tools(true, () => hung()), journal: FP }); // 不给存处：用本机 IndexedDB
    f.run.go();
    await hanging;
    await s.close();
    const raw = db.disk.get('latest');
    need(raw && raw.format === 'tm-referee-journal' && raw.version === 1 && raw.fingerprint === FP.fingerprint && raw.world === FP.world, JSON.stringify(raw && Object.keys(raw)));
    const text = JSON.stringify(raw);
    need(text.includes('先拨粮。') && text.includes('粮 100 → 70'), '回答和回执在');
    for (const secret of ['你是裁判。', '这次推演的案单', '改粮', 'synthetic-key']) need(!text.includes(secret), '日志里不该有：' + secret);

    // 重开：另起一盘读同一个本机存储
    const c2 = boot(s.url);
    c2.indexedDB = db.api;
    const J2 = c2.TM.Referee.Journal;
    const row = await J2.find(null, FP);
    need(row && row.entries.length === 2 && row.receipts.length === 1, JSON.stringify(row && [row.entries.length, row.receipts.length]));
    need(await J2.find(null, Object.assign({}, FP, { fingerprint: 'fp-other' })) === null, '指纹不同不认');
    for (const broken of [{ data: '{坏了' }, { version: 2 }, { data: JSON.stringify({ entries: [{ req: 1, purpose: 'round' }], receipts: [] }) }]) {
      db.disk.set('latest', Object.assign({}, raw, broken));
      need(await J2.find(null, FP) === null, '不认：' + JSON.stringify(broken).slice(0, 60));
    }
    db.disk.set('latest', raw);
    need(await J2.clear(null, 'fp-other') === true && db.disk.has('latest'), '别的推演的那份不清');
    need(await J2.clear(null, FP.fingerprint) === true && !db.disk.has('latest'), '清掉自己那份');

    // 写不进：推演照办，写不进一次就不再写，状态上记着
    let saves = 0;
    const bad = { load: async () => null, save: async () => { saves++; throw new Error('磁盘满了'); }, clear: async () => { throw new Error('磁盘满了'); } };
    const m2 = model();
    const t = await session([m2.use([['grain', { delta: -5 }]]), closeBoth(m2), m2.say('收工。')], { journal: Object.assign({ store: bad }, FP) });
    const r = await t.run.go();
    need(r.stop.reason === 'done' && t.w.grain === 95 && saves === 1, JSON.stringify([r.stop, t.w.grain, saves]));
    eq(plain(t.run.status()).journal, { state: 'unavailable', error: '磁盘满了' });
    await t.s.close();

    // 太大：这次不再往里写，已存的不动
    const store = J.memoryStore();
    const w = J.writer(Object.assign({ store }, FP));
    await w.save({ entries: [{ req: 1, purpose: 'round', res: { ok: true } }], receipts: [] });
    await w.save({ entries: [{ req: 1, purpose: 'round', res: { text: 'x'.repeat(J.LIMIT) } }], receipts: [] });
    need(w.status().state === 'too-large' && (await J.find(store, FP)).entries.length === 1, JSON.stringify(w.status()));
  });

  await test('续办的那一回合照录制重放：放日志的几轮也进录制，开发这边没有日志也原样复现', async () => {
    const m = model();
    const steps = [m.use([['grain', { delta: -30 }]]), m.use([['close', { id: 'm1', account: '拨粮赈济' }], ['nap', {}]]), m.use([['close', { id: 'm2', account: '遣使议和' }]]), m.say('收工。')];
    const { store } = await crash(steps);
    const { t: b } = await reopen(store, steps.slice(2));
    const R = b.c.TM.TurnRecorder;
    R.begin({ transactionId: 'resume' });
    const rb = await b.run.go();
    R.finish('committed', { transactionId: 'resume' });
    need(rb.stop.reason === 'done' && b.s.seen.length === 2, JSON.stringify(rb));
    const tape = plain(R.last());
    eq(tape.calls.map((x) => x.kind + '|' + x.id + '#' + x.n), ['conversation|referee#1', 'conversation|referee#2', 'conversation|referee#3', 'conversation|referee#4']);
    await b.s.close();

    const d = await session([], { addTools: tools(false) });
    const D = d.c.TM.TurnRecorder;
    D.replay(tape);
    D.begin({ transactionId: 'dev' });
    const rd = await d.run.go();
    D.finish('committed', { transactionId: 'dev' });
    need(rd.stop.reason === 'done' && d.s.seen.length === 0, JSON.stringify([rd.stop, d.s.seen.length]));
    eq(plain(d.run.conversation()), plain(b.run.conversation()));
    eq([d.w.grain, d.w.log], [b.w.grain, b.w.log]);
    const rep = plain(D.replayReport());
    need(rep.hits === 4 && !rep.miss.length && !rep.changed.length && !rep.unused.length, JSON.stringify(rep));
    await d.s.close();
  });

  console.log('[smoke-referee-resume] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
