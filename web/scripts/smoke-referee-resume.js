#!/usr/bin/env node
// scripts/smoke-referee-resume.js — 裁判的录、撤、续（推演两分·推1d）
//
// tuiyan-liangfen.md 3.12「撤、续、录」与第九章推1d 的验收：中途掐断再重放，账不重复落；同一份录制重放逐条相同；
// v2 的录制明确拒绝，v3 有金样（金样在 smoke-turn-recorder.js）。桩模型、桩世界见 lib-referee-stub.js。
//
// 「中途关了游戏」这样造：桩工具 nap 在掐断的那一盘里一直不回，世界停在那一步；重开是另起一盘（世界回到按键之前），
// 带上推演日志续办，桩模型只备接着真办的那几次回答。对照是同一份脚本一口气办完的那一盘。
'use strict';
const { need, plain, eq, boot, model, lastText, noViolations, stub, fixture, session, closeBoth, routed, firstText } = require('./lib-referee-stub');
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

  await test('续办（分办）：两位并着办、一位一位办，办到一半关了游戏，主裁判和各位子裁判照日志放——不调模型、账不重复落、落账先后照旧，接口出错停下的那位照样停；还有排着没开的、谁还没放完时不写日志；放完各自接着真办，与一口气办完的逐条相同', async () => {
    const m = model();
    const scripts = {
      main: [m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }], ['delegate', { items: ['m3'] }]]), m.use([['close', { id: 'm2', account: '主裁判自己议和' }]]), m.say('收工。')],
      s1: [m.use([['grain', { delta: -1 }]]), m.use([['grain', { delta: -10 }], ['close', { id: 'm1', account: '拨粮' }]]), m.say('m1 办完。')],
      s2: [m.use([['grain', { delta: -2 }]]), m.fail(401, 'nope')], // 接口出错：s2 停在半路，m2 交回主裁判
      s3: [m.use([['grain', { delta: -3 }]]), m.use([['nap', {}], ['grain', { delta: -30 }], ['close', { id: 'm3', account: '修河' }]]), m.say('m3 办完。')]
    };
    const items = [{ title: '赈济河南' }, { title: '议和' }, { title: '修河' }];
    // 两位并着办：轮次 s1、s2 轮着来，s2 停了 s3 补上；一位一位办（安卓）：s1 办完才开 s2
    for (const [limit, order] of [[2, [-1, -2, -10, -3, -30]], [1, [-1, -10, -2, -3, -30]]]) {
      const extra = { delegate: { limit }, items };
      const ref = await straight([], extra, { route: routed(scripts).route });
      need((await ref.run.go()).stop.reason === 'done', '对照办完');
      eq(ref.w.log, order);
      eq(ref.run.status().subs.map((x) => [x.name, x.stopped.reason]), [['s1', 'done'], ['s2', 'http'], ['s3', 'done']]);
      const { t: a, store } = await crash([], extra, { route: routed(scripts).route });
      eq(a.w.log, order.slice(0, 4));
      const row = await J.find(store, FP);
      // 日志：主裁判 1 次；s1 办完、s2 接口出错（末了各记一笔停在哪）；s3 两次，第二次办到 nap 掐断。主裁判这一批的回执还没出
      eq(row.entries.map((e) => (e.sub || 'main') + (e.end ? ':' + e.end.reason : '#' + e.req)), ['main#1', 's1#1', 's1#2', 's1#3', 's1:done', 's2#1', 's2#2', 's2:http', 's3#1', 's3#2']);
      eq(row.receipts.map((r) => r.id), ['s1.r1', 's1.r2', 's1.r3', 's2.r1', 's3.r1']);

      // 重开：桩上只备接着真办的那三次（s3 的第三次、主裁判的第二、三次）；盯着每次写进日志的有几条：
      // 放日志当中一次不写（谁还没放完、还有排着没开的）；s3 放完最后一轮、办完那一轮的工具才头一次写（整份 10 条，
      // 补上原来掐断时没记下的回执），往后每次真答、每位停下都即刻写
      const wrote = [];
      const spy = { load: () => store.load(), save: (r) => { wrote.push(JSON.parse(r.data).entries.length); return store.save(r); }, clear: (f) => store.clear(f) };
      const r = routed({ main: scripts.main.slice(1), s3: [scripts.s3[2]] });
      const { t: b } = await reopen(store, [], Object.assign({ journalStore: spy }, extra), { route: r.route });
      const rb = await b.run.go();
      noViolations(b.s);
      need(rb.stop.reason === 'done', JSON.stringify(rb.stop));
      eq(r.arrived, ['s3#1', 'main#1', 'main#2']);
      eq(b.w.log, ref.w.log);
      eq(wrote, [10, 11, 12, 12, 13, 13, 14], 'limit ' + limit);
      eq(b.run.status().subs.map((x) => [x.name, x.stopped.reason]), [['s1', 'done'], ['s2', 'http'], ['s3', 'done']]);
      eq(plain(b.run.conversation()), plain(ref.run.conversation()));
      eq(receipts(b.run), receipts(ref.run));
      need(await J.find(store, FP) === null, '办完日志清掉');
      await ref.s.close(); await b.s.close();
    }
  });

  await test('续办（分办）：并着办时喊停、接着办又关了游戏，续办照原样停——停在半路的子裁判照样停、没办的照样不办，这一批没开的照样不开；喊停时回答已到、还在等轮次的那位，那次照样进日志；接着办与一口气的逐条相同', async () => {
    const m = model();
    let stopper = null;
    const pause = () => [{ name: 'pause', description: '（测试用：办到这里玩家点了停）', effect: 'read', parameters: { type: 'object', properties: {} },
      handler: () => { if (stopper) stopper(); return { ok: true, text: '记下了' }; } }];
    const scripts = {
      main: [m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }], ['delegate', { items: ['m3'] }]]),
        m.use([['nap', {}], ['close', { id: 'm1', account: '拨粮赈济' }], ['close', { id: 'm2', account: '遣使议和' }], ['close', { id: 'm3', account: '修河' }]]), m.say('收工。')],
      s1: [m.use([['grain', { delta: -1 }], ['pause', {}], ['grain', { delta: -9 }]])],
      s2: [m.use([['grain', { delta: -2 }]])]
    };
    // 两位并着办，s3 排着；s1 的回答晚到：s2 的先到了，等 s1 办完这一轮才轮到它——s1 办到一半玩家喊停
    const extra = { delegate: { limit: 2 }, addTools: pause, items: [{ title: '赈济河南' }, { title: '议和' }, { title: '修河' }] };
    const late = { s1: 30 };
    const halted = async (t) => { stopper = () => t.run.stop(); const reason = (await t.run.go()).stop.reason; stopper = null; return reason; };
    const ref = await straight([], extra, { route: routed(scripts, late).route });
    eq(await halted(ref), 'aborted');
    need((await ref.run.go()).stop.reason === 'done', '对照接着办完');
    const { store } = await crash([], Object.assign({ before: async (t) => { eq(await halted(t), 'aborted'); } }, extra), { route: routed(scripts, late).route });
    const row = await J.find(store, FP);
    eq(row.entries.map((e) => (e.sub || 'main') + (e.end ? ':' + e.end.reason : '#' + e.req)), ['main#1', 'main#2', 's1#1', 's1:aborted', 's2#1', 's2:aborted']);
    eq(row.receipts.filter((x) => x.paused).map((x) => x.id), ['r3', 's1.r3', 's2.r1']);

    const r = routed({ main: [scripts.main[2]] });
    const { t: b } = await reopen(store, [], extra, { route: r.route });
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'done', JSON.stringify(rb.stop));
    eq(r.arrived, ['main#1']);
    eq([b.w.grain, b.w.log], [99, [-1]]);
    eq(b.run.status().subs.map((x) => [x.name, x.stopped.reason]), [['s1', 'aborted'], ['s2', 'aborted']]);
    eq(plain(b.run.conversation()), plain(ref.run.conversation()));
    eq(receipts(b.run), receipts(ref.run));
    await ref.s.close(); await b.s.close();
  });

  await test('续办（分办）：子裁判原来停在压前情前后——读完长卷宗就喊停（没写摘要）、写完摘要就到了上限（这一轮没再发）——续办照原样停在那儿：不多写摘要、不多办一轮', async () => {
    const m = model();
    let stopper = null;
    // 桩模型照请求体报用量（中文一字 0.6、其余 0.15），循环照它校准估值；读案卷回得长，好把子裁判的前情撑过水位
    const usage = (row) => {
      const s = JSON.stringify(row.body), cjk = (s.match(/[㐀-鿿]/g) || []).length;
      return { input_tokens: Math.ceil(cjk * 0.6 + (s.length - cjk) * 0.15), output_tokens: 10 };
    };
    const more = () => [
      { name: 'pause', description: '（测试用：办到这里玩家点了停）', effect: 'read', parameters: { type: 'object', properties: {} },
        handler: () => { if (stopper) stopper(); return { ok: true, text: '记下了' }; } },
      { name: 'read', description: '读案卷', effect: 'read', parameters: { type: 'object', properties: {} },
        handler: () => ({ ok: true, text: '案卷：' + '河南大旱，赤地千里，饥民流徙，府库空虚。'.repeat(200) }) }];
    const scripts = {
      main: [m.use([['delegate', { items: ['m1'] }]]), m.use([['delegate', { items: ['m1'] }]]),
        m.use([['nap', {}], ['close', { id: 'm1', account: '拨粮赈济' }], ['close', { id: 'm2', account: '遣使议和' }]]), m.say('收工。')],
      s1: [m.use([['read', {}], ['pause', {}]])], // 读完就喊停
      s2: [m.use([['read', {}]]), m.say('【摘要】读了案卷，m1 待办。')] // 读完过了水位，写摘要；写完到了上限
    };
    const halted = async (t) => { stopper = () => t.run.stop(); const reason = (await t.run.go()).stop.reason; stopper = null; return reason; };
    const subStops = (t) => t.run.status().subs.map((x) => [x.name, x.stopped.reason]);
    const summaries = (t) => plain(t.run.trace()).filter((e) => e.type === 'sub' && e.data.type === 'summary').map((e) => e.data.sub);

    // 先量：窗口摆在「读卷宗以前」各次请求和「读完以后」之间；用量上限摆在 s2 写摘要以前和以后之间
    let before = null;
    const probe = await straight([], { addTools: more, delegate: true, onEvent: (e) => {
      if (e.type === 'sub' && e.data.sub === 's2' && e.data.type === 'request' && e.data.data.round === 2) before = probe.run.status().total.tokens;
    } }, { route: routed(scripts).route, usage });
    eq(await halted(probe), 'aborted');
    await probe.run.go();
    const sent = plain(probe.run.trace()).flatMap((e) => e.type === 'request' ? [['main', e.data.round, e.data.estimate]]
      : e.type === 'sub' && e.data.type === 'request' ? [[e.data.sub, e.data.data.round, e.data.data.estimate]] : []);
    const hi = sent.find((x) => x[0] === 's2' && x[1] === 2)[2];
    const lo = Math.max(...sent.filter((x) => x[0] === 'main' || x[1] === 1).map((x) => x[2]));
    need(lo < hi && before > 0, JSON.stringify([sent, before]));
    const W = Math.round((lo + hi) / 2 / probe.c.TM.Referee.Context.RULES.compactAt);
    await probe.s.close();

    const extra = { addTools: more, delegate: true, context: { window: W, reserve: 0 } };
    const limits = { tokens: before + 1 };
    // 一盘里：s1 读完喊停；接着办，s2 读完写摘要就到了上限，主裁判也停；调高上限再接着办
    const twoStops = async (t) => { eq(await halted(t), 'aborted'); eq((await t.run.go()).stop.reason, 'limit'); t.run.limits.tokens = 1e9; };
    const ref = await straight([], Object.assign({ limits }, extra), { route: routed(scripts).route, usage });
    await twoStops(ref);
    need((await ref.run.go()).stop.reason === 'done', '对照办完');
    eq([subStops(ref), summaries(ref)], [[['s1', 'aborted'], ['s2', 'limit']], ['s2']]);
    const { store } = await crash([], Object.assign({ limits, before: twoStops }, extra), { route: routed(scripts).route, usage });
    const row = await J.find(store, FP);
    eq(row.entries.map((e) => (e.sub || 'main') + (e.end ? ':' + e.end.reason : '#' + e.req + (e.purpose === 'summary' ? '摘要' : ''))),
      ['main#1', 'main#2', 'main#3', 's1#1', 's1:aborted', 's2#1', 's2#2摘要', 's2:limit']);

    // 重开（上限已调高）：s1 放完那一轮停在压前情之前，s2 放完摘要停在发这一轮之前；只有主裁判收工那次真调
    const r = routed({ main: [scripts.main[3]] });
    const { t: b } = await reopen(store, [], Object.assign({ limits: { tokens: 1e9 } }, extra), { route: r.route, usage });
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'done', JSON.stringify(rb.stop));
    eq(r.arrived, ['main#1']);
    eq([subStops(b), summaries(b)], [[['s1', 'aborted'], ['s2', 'limit']], ['s2']]);
    eq(plain(b.run.conversation()), plain(ref.run.conversation()));
    eq(receipts(b.run), receipts(ref.run));
    await ref.s.close(); await b.s.close();
  });

  await test('续办（分办）：放日志时玩家又喊停，日志里还有排着没开的子裁判——这回先不写（存着的仍是上回整份，这时关了再开照上回的续）；接着办才写这回的，与一口气同样喊停的逐条相同', async () => {
    const m = model();
    let stopper = null;
    const pause = () => [{ name: 'pause', description: '（测试用：办到这里玩家点了停）', effect: 'read', parameters: { type: 'object', properties: {} },
      handler: () => { if (stopper) stopper(); return { ok: true, text: '记下了' }; } }];
    const batch = m.use([['delegate', { items: ['m1'] }], ['delegate', { items: ['m2'] }]]);
    const s1 = m.use([['grain', { delta: -1 }], ['pause', {}], ['close', { id: 'm1', account: '拨粮' }]]);
    const extra = { delegate: { limit: 1 }, addTools: pause }; // 一位一位办：s1 办完才开 s2
    const halted = async (t) => { stopper = () => t.run.stop(); const reason = (await t.run.go()).stop.reason; stopper = null; return reason; };
    // 上回：没喊停，s1 办完，s2 办到第二次掐断
    const { store } = await crash([], extra, { route: routed({ main: [batch], s1: [s1, m.say('m1 办完。')], s2: [m.use([['grain', { delta: -2 }]]), m.use([['nap', {}]])] }).route });
    eq((await J.find(store, FP)).entries.map((e) => (e.sub || 'main') + (e.end ? ':' + e.end.reason : '#' + e.req)), ['main#1', 's1#1', 's1#2', 's1:done', 's2#1', 's2#2']);
    // 对照：一口气办，s1 办到 pause 喊停（结案没办、s2 没开），接着办由主裁判自己结
    const after = [closeBoth(m), m.say('收工。')];
    const ref = await straight([], extra, { route: routed({ main: [batch].concat(after), s1: [s1] }).route });
    eq(await halted(ref), 'aborted');
    need((await ref.run.go()).stop.reason === 'done', '对照接着办完');

    // 这回：放 s1 那一次时玩家喊停（s2 还排着没开），日志一次不写；接着办，日志里没开到的那份不放了，写这回的
    const wrote = [];
    const spy = { load: () => store.load(), save: (r) => { wrote.push(JSON.parse(r.data).entries.length); return store.save(r); }, clear: (f) => store.clear(f) };
    const r = routed({ main: after });
    const { t: b } = await reopen(store, [], Object.assign({ journalStore: spy }, extra), { route: r.route });
    eq(await halted(b), 'aborted');
    eq(wrote, []);
    eq((await J.find(store, FP)).entries.length, 6, '存着的仍是上回整份');
    eq(b.run.status().subs.map((x) => [x.name, x.stopped.reason]), [['s1', 'aborted']]);
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'done', JSON.stringify(rb.stop));
    eq(r.arrived, ['main#1', 'main#2']);
    eq(wrote, [4, 4, 5]); // 主裁判两次 + s1 一次 + s1 停在哪
    eq([b.w.grain, b.w.log], [99, [-1]]);
    eq(plain(b.run.conversation()), plain(ref.run.conversation()));
    eq(receipts(b.run), receipts(ref.run));
    await ref.s.close(); await b.s.close();
  });

  await test('续办（拒答单办）：单办的那位办到一半关了游戏，重开照日志放——主裁判放到拒答那一轮就开它、它照它那份放，不调模型、账不重复落；拒答一到就喊停、那位还没开的，关了重开和接着办一样开它', async () => {
    const m = model();
    const steps = [m.use([['open', { id: 'm1' }]]), m.refuse(), m.use([['grain', { delta: -10 }]]), m.use([['nap', {}], ['close', { id: 'm1', account: '拨粮' }]]), m.say('m1 办完。'),
      m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')];
    const ref = await straight(steps, { delegate: true });
    need((await ref.run.go()).stop.reason === 'done', '对照办完');
    const { t: a, store } = await crash(steps, { delegate: true });
    eq(a.w.log, [-10]);
    const row = await J.find(store, FP);
    eq(row.entries.map((e) => (e.sub || 'main') + (e.end ? ':' + e.end.reason : '#' + e.req)), ['main#1', 'main#2', 'j1#1', 'j1#2']);
    const { t: b } = await reopen(store, steps.slice(4), { delegate: true });
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'done' && b.s.seen.length === 3, JSON.stringify([rb.stop, b.s.seen.length]));
    eq([b.w.log, b.run.status().subs.map((x) => [x.name, x.stopped.reason])], [ref.w.log, [['j1', 'done']]]);
    eq(plain(b.run.conversation()), plain(ref.run.conversation()));
    eq(receipts(b.run), receipts(ref.run));
    await ref.s.close(); await b.s.close();

    // 拒答一到就喊停：接着办的对照；写着日志的那盘喊停后关了，重开续办
    const halted = (m2) => [m2.refuse(), m2.use([['close', { id: 'm1', account: '拨粮' }]]), m2.say('m1 办完。'), m2.use([['close', { id: 'm2', account: '议和' }]]), m2.say('收工。')];
    let x = null, y = null;
    x = await straight(halted(model()), { delegate: true, onEvent: (e) => { if (e.type === 'refused') x.run.stop(); } });
    eq((await x.run.go()).stop.reason, 'aborted');
    need((await x.run.go()).stop.reason === 'done', '对照接着办完');
    const store2 = J.memoryStore();
    y = await straight(halted(model()), { delegate: true, journal: Object.assign({ store: store2 }, FP), onEvent: (e) => { if (e.type === 'refused') y.run.stop(); } });
    eq((await y.run.go()).stop.reason, 'aborted');
    eq((await J.find(store2, FP)).entries.map((e) => (e.sub || 'main') + '#' + e.req), ['main#1']);
    const { t: z } = await reopen(store2, halted(model()).slice(1), { delegate: true });
    const rz = await z.run.go();
    noViolations(z.s);
    need(rz.stop.reason === 'done' && z.s.seen.length === 4 && firstText(z.s.seen[0]).includes('子裁判 j1'), JSON.stringify([rz.stop, z.s.seen.length]));
    eq(plain(z.run.conversation()), plain(x.run.conversation()));
    eq(receipts(z.run), receipts(x.run));
    await x.s.close(); await y.s.close(); await z.s.close();
  });

  await test('续办（分办）：主裁判的日志放完、子裁判接着真办的那段，时长接着上次存下的、照真走的钟加上（放日志时重办工具花的不再算）——到了时长上限照样停，存下的时长不多不少', async () => {
    const m = model();
    const scripts = {
      main: [m.use([['slow', {}]]), m.use([['delegate', { items: ['m1'] }]]), m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')],
      s2: [m.use([['grain', { delta: -1 }]]), m.use([['nap', {}], ['grain', { delta: -10 }], ['close', { id: 'm1', account: '拨粮' }]]), m.say('m1 办完。')]
    };
    // 假钟：每真调一次模型走 30 秒；工具 slow 走 10 秒（放日志时也重办，照样走）；放日志不调模型。时长上限 150 秒
    const clocked = (only) => {
      const clock = { t: 0 };
      const r = routed(only || scripts);
      return { clock, route: (row) => { clock.t += 30000; return r.route(row); } };
    };
    const slow = (clock) => () => [{ name: 'slow', description: '（测试用：慢的工具）', effect: 'read', parameters: { type: 'object', properties: {} },
      handler: () => { clock.t += 10000; return { ok: true, text: '查完了' }; } }];
    const extra = (clock) => ({ delegate: true, limits: { ms: 150000 }, now: () => clock.t, addTools: slow(clock) });
    // 一口气：主裁判 30 秒、slow 到 40 秒、主裁判 70 秒（分办是第 2 张回执，开的是 s2），s2 三次到 160 秒；s2 办完回到主裁判，到了上限停
    const ref = clocked();
    const t = await straight([], extra(ref.clock), { route: ref.route });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'limit' && r.stop.limit.kind === 'ms' && r.stop.limit.used === 160000, JSON.stringify(r.stop));
    eq(t.w.log, [-1, -10]);
    // 办到 s2 第二次（130 秒）关了游戏
    const cr = clocked();
    const { store } = await crash([], extra(cr.clock), { route: cr.route });
    const row = await J.find(store, FP);
    eq([row.entries.map((e) => (e.sub || 'main') + '#' + e.req), row.elapsed], [['main#1', 'main#2', 's2#1', 's2#2'], 130000]);
    // 重开：放日志时重办 slow 走的 10 秒是旧账，不算；s2 接着真办第三次走 30 秒：上次的 130 秒加这 30 秒，到了上限，主裁判不再发
    const re = clocked({ s2: [scripts.s2[2]] });
    const { t: b } = await reopen(store, [], extra(re.clock), { route: re.route });
    const rb = await b.run.go();
    noViolations(b.s);
    need(rb.stop.reason === 'limit' && rb.stop.limit.kind === 'ms' && rb.stop.limit.used === 160000 && b.s.seen.length === 1, JSON.stringify([rb.stop, b.s.seen.length]));
    eq((await J.find(store, FP)).elapsed, 160000, '存下的时长连这回真走的、不连放日志时花的');
    eq(b.w.log, t.w.log);
    eq(plain(b.run.conversation()), plain(t.run.conversation()));
    await t.s.close(); await b.s.close();
  });

  await test('续办：放日志时用量提醒照原来那一轮的落（时长照那一轮记下的，用字照放出来的），放完了照这次推演的总数接着落——主裁判的、子裁判的都和一口气办完的逐条相同', async () => {
    const m = model();
    const big = (step, input) => ({ json: Object.assign({}, step.json, { usage: { input_tokens: input, output_tokens: 10 } }) }); // 这次回答报的用字多
    const scripts = {
      main: [m.use([['grain', { delta: -1 }]]), m.use([['delegate', { items: ['m1'] }]]), m.use([['close', { id: 'm2', account: '议和' }]]), m.say('收工。')],
      s2: [big(m.use([['grain', { delta: -2 }]]), 1300), m.use([['nap', {}], ['grain', { delta: -10 }]]), m.use([['close', { id: 'm1', account: '拨粮' }]]), m.say('m1 办完。')]
    };
    // 假钟：每真调一次走的时长照表（各自第几次）；放日志不调模型，钟不走。时长上限 100 秒：主裁判第一轮到 72 秒（过七成），
    // 分办到 75 秒开 s2；s2 第一轮到 80 秒（过七成），第二轮 82 秒办到 nap 关了游戏。一口气的接着：s2 第三轮 92 秒（过九成），
    // 93 秒办完；主裁判分办那一轮过九成，95、97 秒收工。用字上限 2000：每次回答 110，s2 第一轮 1310，到那儿共 1530（过七成），
    // s2 办完共 1860，主裁判分办那一轮过九成
    const clocked = (only, cost) => {
      const clock = { t: 0 };
      const r = routed(only);
      return { clock, route: (row) => { const step = r.route(row); const [w, n] = r.arrived[r.arrived.length - 1].split('#'); clock.t += cost[w][n - 1]; return step; } };
    };
    const extra = (clock) => ({ delegate: true, limits: { ms: 100000, tokens: 2000 }, now: () => clock.t });
    const asked = (s, name) => s.seen.filter((row) => firstText(row).includes('你是子裁判 ' + name)).map((row) => plain(row.body.messages));
    const ref = clocked(scripts, { main: [72000, 3000, 2000, 2000], s2: [5000, 2000, 10000, 1000] });
    const t = await straight([], extra(ref.clock), { route: ref.route });
    need((await t.run.go()).stop.reason === 'done', '对照办完');
    noViolations(t.s);
    const said = JSON.stringify(plain(t.run.conversation())), s2Said = JSON.stringify(asked(t.s, 's2')[3]);
    need(said.includes('已过七成（1.2 分钟，上限 1.7 分钟）') && said.includes('已过九成（1.6 分钟，上限 1.7 分钟）') && said.includes('已过九成（1860 字，上限 2000 字）') &&
      s2Said.includes('已过七成（1.3 分钟，上限 1.7 分钟）') && s2Said.includes('已过九成（1.5 分钟，上限 1.7 分钟）') && s2Said.includes('已过七成（1530 字，上限 2000 字）'), '一口气的那盘提醒落在这几轮');
    const cr = clocked(scripts, { main: [72000, 3000], s2: [5000, 2000] });
    const { store } = await crash([], extra(cr.clock), { route: cr.route });
    const row = await J.find(store, FP);
    eq([row.entries.map((e) => (e.sub || 'main') + '#' + e.req + '@' + e.ms), row.elapsed], [['main#1@72000', 'main#2@75000', 's2#1@80000', 's2#2@82000'], 82000], '子裁判记的也是这次推演的总时长');
    // 重开：主裁判、s2 照日志放（钟不走），提醒照各自那一轮记下的时长落；s2 接着真办两次、主裁判两次，提醒照总时长落
    const re = clocked({ main: scripts.main.slice(2), s2: scripts.s2.slice(2) }, { main: [2000, 2000], s2: [10000, 1000] });
    const { t: b } = await reopen(store, [], extra(re.clock), { route: re.route });
    need((await b.run.go()).stop.reason === 'done', '续办办完');
    noViolations(b.s);
    eq(asked(b.s, 's2'), asked(t.s, 's2').slice(2));
    eq(plain(b.run.conversation()), plain(t.run.conversation()));
    eq(receipts(b.run), receipts(t.run));
    eq(b.w.log, t.w.log);
    await t.s.close(); await b.s.close();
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

  await test('续办：压前情的时机对不上日志（这回该写摘要日志里是办案，或者反过来），从那里起真办，后面的日志不放；放过的账只落一次；回执变了的提醒照样带到；日志停在写完摘要的，放完接着真办的头一次就带上', async () => {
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

    // ③ 上次第 4 次前写了摘要，第 4 次发出去还没回来就喊停了（没回来的那次不进日志）：日志末一条是摘要。
    // 这回窗口一样，放到摘要日志就放完了，往后真办：回执变了的提醒接在头一次真发的后面
    const store3 = J.memoryStore();
    const x = await session(head.concat([summary, Object.assign({}, tail, { delayMs: 400 })]),
      { addTools: tools(false, null, reader), context: { window: W, reserve: 0 }, journal: Object.assign({ store: store3 }, FP) }, { usage });
    const going = x.run.go();
    while (x.s.seen.length < 5) await new Promise((r) => setTimeout(r, 5));
    x.run.stop();
    need((await going).stop.reason === 'aborted', '第 4 次没回来就喊停');
    await x.s.close();
    eq((await J.find(store3, FP)).entries.map((e) => e.purpose), ['round', 'round', 'round', 'summary']);
    const { t: d } = await reopen(store3, [tail, closeBoth(m), m.say('收工。')], { addTools: reader, context: { window: W, reserve: 0 } }, { usage });
    d.w.grain = 90;
    const rd = await d.run.go();
    noViolations(d.s);
    need(rd.stop.reason === 'done' && d.s.seen.length === 3, JSON.stringify([rd, d.s.seen.length]));
    eq(resumes(d), [[4, 0, false]]);
    eq([d.w.grain, d.w.log], [60, [-30]]);
    need(lastText(d.s.seen[0]).includes(NOTE), '提醒接在头一次真发的后面：' + lastText(d.s.seen[0]));
    await d.s.close();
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
    need(raw && raw.format === 'tm-referee-journal' && raw.version === 2 && raw.fingerprint === FP.fingerprint && raw.world === FP.world, JSON.stringify(raw && Object.keys(raw)));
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
    // v1（推1d，没有子裁判的条目）不认；子裁判的条目缺名字、停的那条缺停因也不认
    const withEntries = (entries) => ({ data: JSON.stringify({ entries, receipts: [] }) });
    for (const broken of [{ data: '{坏了' }, { version: 1 }, withEntries([{ req: 1, purpose: 'round' }]), withEntries([{ end: { reason: 'aborted' } }]),
      withEntries([{ sub: 's1', end: {} }]), withEntries([{ sub: 3, req: 1, purpose: 'round', res: {} }])]) {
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
