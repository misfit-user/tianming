#!/usr/bin/env node
// scripts/smoke-referee-context.js — 裁判的上下文（推演两分·推1c）
//
// tuiyan-liangfen.md 3.9 与第九章推1c 的验收：每轮前缀逐字相同；到水位才压；压完玩家的令原文还在。
// 桩模型照 Anthropic 的格式回答（lib-referee-stub.js），按收到的请求报用量：用的是另一种「分词」
// （整个请求体，中文一字 0.6、其余 0.15），和循环自己的粗估差着倍数，循环得照报的实数校准。
// 水位不在测试里另算：先用同一脚本、不设窗口跑一遍，取循环自己报的各轮估值，把窗口摆在两轮之间，
// 再跑一遍，看是不是恰好在那一轮折、压。
'use strict';
const { need, plain, eq, model, lastText, noViolations, session, closeBoth } = require('./lib-referee-stub');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

const ORDERS = '玩家的令：开仓赈济河南，拨粮三十；遣使北上议和，许岁币而不割地。';
const FIRST = '这次推演的案单：\n- m1「赈济河南」\n- m2「议和」\n\n' + ORDERS;
const SUMMARY = '【摘要】m1：河南旱情已查明，拨粮三十已落，尚待结案；m2 未动。';
const PIECE = '河南大旱，赤地千里，饥民流徙，府库空虚。';
// 读案卷：给了 id 就由工具说明是哪件（matter）；没给就算调卷开着的那件。times 定多长
const reader = () => [{
  name: 'read', description: '读案卷', effect: 'read',
  parameters: { type: 'object', properties: { id: { type: 'string' }, times: { type: 'integer' } } },
  handler: (input, ctx) => {
    const id = input.id || (ctx.docket.active() || {}).id || '?';
    return Object.assign({ ok: true, text: '案卷（' + id + '）：' + PIECE.repeat(input.times || 200) }, input.id ? { matter: input.id } : {});
  }
}];
// 桩模型报的用量
function usage(row) {
  const s = JSON.stringify(row.body), cjk = (s.match(/[\u3400-\u9fff]/g) || []).length;
  return { input_tokens: Math.ceil(cjk * 0.6 + (s.length - cjk) * 0.15), output_tokens: 10 };
}
function strip(v) { return JSON.parse(JSON.stringify(v, (k, x) => (k === 'cache_control' ? undefined : x))); }
// 后一次请求是前一次的接续：系统词、工具清单一字不差；前一次发过的每条、每块逐字还在，前一次的最后一条后面只许多出后补的块
function grows(prev, cur, label) {
  const a = strip(prev.body), b = strip(cur.body), n = a.messages.length;
  need(JSON.stringify(a.system) === JSON.stringify(b.system), label + '：系统词变了');
  need(JSON.stringify(a.tools) === JSON.stringify(b.tools), label + '：工具清单变了');
  need(b.messages.length >= n, label + '：对话变短了');
  for (let i = 0; i < n - 1; i++) need(JSON.stringify(a.messages[i]) === JSON.stringify(b.messages[i]), label + '：第 ' + (i + 1) + ' 条变了');
  const x = a.messages[n - 1].content, y = b.messages[n - 1].content;
  need(JSON.stringify(y.slice(0, x.length)) === JSON.stringify(x), label + '：最后一条发过的块变了');
}
const estimates = (t) => plain(t.run.trace()).filter((e) => e.type === 'request').map((e) => e.data.estimate);
const compacts = (t) => plain(t.run.trace()).filter((e) => e.type === 'compact').map((e) => e.data);
const firstText = (row) => row.body.messages[0].content.map((b) => b.text).join('\n');
const opts = (extra) => Object.assign({ firstMessage: FIRST, keep: ORDERS, addTools: reader }, extra || {});
// 不设窗口先跑一遍，取循环自己报的各轮估值和规矩
async function probe(steps) {
  const t = await session(steps, opts(), { usage });
  await t.run.go();
  const out = { est: estimates(t), rules: t.c.TM.Referee.Context.RULES };
  await t.s.close();
  return out;
}
// 把窗口摆在第 k 次和第 k+1 次请求的估值中间（不留给回答的，预算就是窗口）：第 k+1 次发之前恰好过八成五
async function windowBefore(steps, k) {
  const p = await probe(steps);
  return { W: Math.round((p.est[k - 1] + p.est[k]) / 2 / p.rules.compactAt), rules: p.rules };
}

(async () => {
  await test('每轮前缀逐字相同：系统词、工具清单不变；发过的一字不改，后补的提醒、空回答、截断各起一块', async () => {
    const m = model();
    const t = await session([
      m.empty(),
      m.use([['look', {}], ['open', { id: 'm1' }]]),
      m.use([['grain', { delta: -30 }]]),
      m.empty(),
      m.cut([['grain', { delta: 5 }]]),
      m.say('收工。'),
      closeBoth(m),
      m.say('案单办完，收工。')
    ], opts(), { usage });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && t.s.seen.length === 8, JSON.stringify(r));
    for (let i = 1; i < t.s.seen.length; i++) grows(t.s.seen[i - 1], t.s.seen[i], '第 ' + i + '→' + (i + 1) + ' 次');
    const first = t.s.seen[1].body.messages[0].content;
    need(first.length === 2 && first[0].text === FIRST && /^【空回答】/.test(first[1].text), '头一轮空回答：提醒另起一块，第一条原话一字不改');
    const t2 = strip(t.s.seen[5].body.messages[4].content);
    // 案单连着 3 轮没动的提醒、空回答、截断，都补在同一条回执后面，各起一块
    need(t2.length === 4 && t2[0].type === 'tool_result' && /^【提醒】/.test(t2[1].text) && /^【空回答】/.test(t2[2].text) && /^【截断】/.test(t2[3].text), JSON.stringify(t2));
    need(plain(t.run.conversation()).messages[0].text === FIRST, '对话里的第一条原话没被改');
    eq(compacts(t), []);
    await t.s.close();
  });

  await test('估值照接口报的实数校准：接口报的翻一倍，往后各轮的估值也翻一倍；头一次还没得校准，两边一样。后补的话也发出去，也算分量', async () => {
    const steps = (m) => [m.use([['open', { id: 'm1' }], ['read', {}]]), m.use([['grain', { delta: -30 }]]), closeBoth(m), m.say('收工。')];
    const runs = [];
    let C = null;
    for (const k of [1, 2]) {
      const t = await session(steps(model()), opts(), { usage: (row) => { const u = usage(row); return { input_tokens: u.input_tokens * k, output_tokens: 10 }; } });
      const r = await t.run.go();
      need(r.stop.reason === 'done' && t.s.seen.length === 4, JSON.stringify(r));
      runs.push(estimates(t));
      C = t.c.TM.Referee.Context;
      await t.s.close();
    }
    const [a, b] = runs;
    need(a.length === 4 && b[0] === a[0], a + ' / ' + b);
    for (let i = 1; i < a.length; i++) need(Math.abs(b[i] - 2 * a[i]) <= 1, '第 ' + (i + 1) + ' 次：' + a[i] + ' → ' + b[i]);
    const one = (notes) => C.weigh({ system: '你是裁判。', tools: [], messages: [{ role: 'user', text: ORDERS, notes }] });
    need(one(['【提醒】' + PIECE]) > one([]), '后补的话没算进分量');
  });

  await test('到水位才腾（差一点不到不腾）：先把有了着落的件成批折成一行（只换回执正文，结构、编号不动；落账只数写落了的），折完不到七成就不压前情', async () => {
    const steps = (m) => [
      m.use([['look', {}], ['open', { id: 'm1' }], ['read', {}], ['read', { id: 'm2', times: 40 }]]),
      m.use([['grain', { delta: -30 }], ['grain', { delta: 0 }], ['explode', {}], ['close', { id: 'm1', account: '拨粮三十赈济' }], ['look', {}]]),
      m.use([['open', { id: 'm2' }], ['read', {}]]),
      m.use([['close', { id: 'm2', account: '遣使议和' }]]),
      m.say('收工。')
    ];
    // 窗口贴着第 4 次的估值摆：差一点点不到水位，第 4 次之前不腾；刚过一点点，第 4 次之前就腾
    const p = await probe(steps(model()));
    const runAt = async (f) => {
      const W = p.est[3] / p.rules.compactAt * f;
      const t = await session(steps(model()), opts({ context: { window: W, reserve: 0 } }), { usage });
      const r = await t.run.go();
      noViolations(t.s);
      need(r.stop.reason === 'done' && t.s.seen.length === 5, JSON.stringify(r));
      return { t, W };
    };
    const shy = await runAt(1.002);
    eq(plain(shy.t.run.trace()).filter((e) => e.type === 'request' || e.type === 'compact').slice(0, 4).map((e) => e.type), ['request', 'request', 'request', 'request'], '差一点不到水位就不腾');
    await shy.t.s.close();
    const { t, W } = await runAt(0.998), rules = p.rules;
    const mark = W * rules.compactAt, seen = estimates(t);
    need(seen.slice(0, 3).every((e) => e < mark), '水位以下不腾：' + seen + ' / ' + mark);
    const cs = compacts(t);
    eq(cs.map((x) => [x.kind, x.reason, x.items, x.results]), [['fold', 'water', ['m1'], 6]]);
    need(cs[0].before >= mark && cs[0].after < W * rules.foldTarget, JSON.stringify(cs[0]));
    // 第 4 次：m1 的六张回执折了，落账只数写落了的（未变的不算，没落的另数）；
    // 通盘看的（没归哪件，m1 结了以后看的也是）和工具说了是 m2 的原样
    const ms = t.s.seen[3].body.messages;
    const r1 = strip(ms[2].content).map((b) => b.content), r2 = strip(ms[4].content).map((b) => b.content);
    need(r1[0].startsWith('【回执 r1】- m1「赈济河南」〔未办〕'), r1[0]);
    eq(r1.slice(1, 3), ['【回执 r2】（m1 已结，这条已收起）', '【回执 r3】（m1 已结，这条已收起）']);
    need(r1[3].startsWith('【回执 r4】案卷（m2）：' + PIECE), '工具说了是 m2 的，m1 结了也不折');
    eq(r2.slice(0, 4), ['【回执 r5·已落】（m1 已结，这条已收起）', '【回执 r6·未变】（m1 已结，这条已收起）', '【回执 r7·未落】（m1 已结，这条已收起）',
      '【回执 r8】m1「赈济河南」已结：拨粮三十赈济；落账 1 条、未落 1 条\n这件的案卷和查到的都已收起，要用就重新调卷。']);
    need(r2.length === 5 && r2[4].startsWith('【回执 r9】') && !r2[4].includes('收起'), 'm1 结了以后看的不归 m1：' + r2[4]);
    // 折的那一次：第一条和模型的话一字不动；其余各次照旧逐字接续
    eq(strip(ms[0]), strip(t.s.seen[2].body.messages[0]));
    eq(strip(ms[1]), strip(t.s.seen[2].body.messages[1]));
    for (let i = 1; i < t.s.seen.length; i++) if (i !== 3) grows(t.s.seen[i - 1], t.s.seen[i], '第 ' + i + '→' + (i + 1) + ' 次');
    await t.s.close();
  });

  const recapSteps = (m, summary) => [
    m.use([['open', { id: 'm1' }], ['read', {}]]),
    m.use([['grain', { delta: -30 }]]),
    m.use([['read', {}]]),
    ...(summary ? [summary] : []),
    closeBoth(m),
    m.say('收工。')
  ];

  await test('折完还在七成以上就压前情：照同一前缀请模型写摘要；令原文、案单、各件办到哪、摘要拼成一条，近尾两轮原样接上；压完照办', async () => {
    const { W, rules } = await windowBefore(recapSteps(model()), 3);
    const m = model(), rounds = [], h = {};
    const t = h.t = await session(recapSteps(m, m.say(SUMMARY)), opts({
      context: { window: W, reserve: 0 },
      call: (conv, o) => { rounds.push(o.round); return h.t.c.callAIConversation(conv, o); }
    }), { usage });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && r.requests === 6 && r.rounds === 5, JSON.stringify(r));
    eq(rounds, [1, 2, 3, 4, 5, 6], '轮次一直往上数，压前情以后调用编号不重名');
    const st = t.run.status();
    need(st.summaries === 1 && st.recaps === 1, JSON.stringify(st));
    // 第 4 次是写摘要：整条对话原样发，只在最后一条后面补一块
    grows(t.s.seen[2], t.s.seen[3], '写摘要那一次');
    need(lastText(t.s.seen[3]).includes('【压前情】') && lastText(t.s.seen[3]).includes(rules.summaryChars + ' 字以内'), lastText(t.s.seen[3]));
    // 第 5 次：一条前情接近尾两轮
    const head = firstText(t.s.seen[4]);
    need(head.startsWith('【前情】这次推演的对话太长，已压过 1 次。下面是压成的前情，近尾 2 轮原样接在后面。'), head);
    need(head.includes('〔玩家的令（原文）〕\n' + ORDERS + '\n'), '令原文逐字在');
    need(head.includes('〔案单〕\n- m1「赈济河南」〔在办〕\n- m2「议和」〔未办〕\n'), head);
    need(head.includes('〔没结的件办到哪〕\n- m1「赈济河南」〔在办〕：r1 open；r2 read；r3 grain 已落；r4 read\n- m2「议和」〔未办〕：还没动\n'), head);
    need(head.endsWith('〔办案摘要〕（压前情时裁判自己写的）\n' + SUMMARY), head);
    const tail = strip(t.s.seen[3].body.messages.slice(3));
    tail[tail.length - 1].content.pop(); // 写摘要时补的那一块不进对话
    eq(strip(t.s.seen[4].body.messages.slice(1)), tail, '近尾两轮原样');
    eq(compacts(t).map((x) => [x.kind, x.reason, x.rounds, x.summary]), [['recap', 'water', 2, true]]);
    need(compacts(t)[0].before >= W * rules.compactAt, '到水位才压');
    // 压完照办：前情之后一字不改，令原文一直在
    grows(t.s.seen[4], t.s.seen[5], '压完以后');
    need(firstText(t.s.seen[5]).includes(ORDERS), '令原文还在');
    await t.s.close();
  });

  await test('摘要没写成就不带摘要照拼前情，拒答不记在件上；写长了只留两倍；写摘要也算调用：上限只够这一轮就不另花这一次', async () => {
    const { W } = await windowBefore(recapSteps(model()), 3);
    const m = model();
    const t = await session(recapSteps(m, m.stopReason('refusal')), opts({ context: { window: W, reserve: 0 } }), { usage }); // 拒答还带了几个字，也不当摘要
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && t.s.seen.length === 6, JSON.stringify(r));
    need(firstText(t.s.seen[4]).startsWith('【前情】') && !firstText(t.s.seen[4]).includes('〔办案摘要〕'), '没写成就不带摘要');
    need(t.run.docket.get('m1').refusals === 0 && !t.s.seen.some((row) => /【拒答】/.test(JSON.stringify(row.body))), '写摘要那一次的拒答不算在件上');
    await t.s.close();

    const m2 = model();
    const u = await session(recapSteps(m2, m2.say(SUMMARY)), opts({ context: { window: W, reserve: 0, summaryChars: 5 }, limits: { calls: 5 } }), { usage });
    const r2 = await u.run.go();
    need(r2.stop.reason === 'limit' && u.s.seen.length === 5, '够两次：写摘要，接着办一轮，到上限停：' + JSON.stringify(r2.stop));
    need(lastText(u.s.seen[3]).includes('5 字以内') && firstText(u.s.seen[4]).endsWith('〔办案摘要〕（压前情时裁判自己写的）\n' + SUMMARY.slice(0, 10)), '摘要写长了只留两倍：' + firstText(u.s.seen[4]).slice(-40));
    await u.s.close();

    const m3 = model();
    const v = await session(recapSteps(m3), opts({ context: { window: W, reserve: 0 }, limits: { calls: 4 } }), { usage });
    const r3 = await v.run.go();
    need(r3.stop.reason === 'limit' && v.s.seen.length === 4 && v.run.status().summaries === 0, JSON.stringify(r3.stop));
    need(firstText(v.s.seen[3]).startsWith('【前情】') && !firstText(v.s.seen[3]).includes('〔办案摘要〕'), '只够一次：不写摘要，代码照拼前情');
    await v.s.close();
  });

  await test('压完仍在水位上（剩下的本来就大）：往后不再请模型写摘要，每轮只折新有了着落的件，折过的不再折', async () => {
    const steps = (m, summary) => [
      m.use([['open', { id: 'm1' }], ['read', { times: 40 }]]),
      m.use([['read', { times: 400 }]]),
      ...(summary ? [summary] : []),
      m.use([['close', { id: 'm2', account: '议和作罢' }]]),
      m.use([['grain', { delta: 1 }]]),
      m.use([['grain', { delta: 2 }]]),
      m.use([['close', { id: 'm1', account: '拨粮赈济' }]]),
      m.say('收工。')
    ];
    const { W, rules } = await windowBefore(steps(model()), 2);
    const m = model();
    const t = await session(steps(m, m.say(SUMMARY)), opts({ context: { window: W, reserve: 0 } }), { usage });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && t.s.seen.length === 8, JSON.stringify(r));
    const mark = W * rules.compactAt, cs = compacts(t), seen = estimates(t);
    need(t.run.status().summaries === 1 && cs[0].kind === 'recap' && cs[0].after >= mark, JSON.stringify(cs));
    need(seen.slice(2, 6).every((e) => e >= mark), '压完以后几轮都在水位上，没再请模型写摘要：' + seen + ' / ' + mark);
    eq(cs.map((x) => [x.kind, x.items || null]), [['recap', null], ['fold', ['m2']], ['fold', ['m1']]]);
    await t.s.close();
  });

  await test('开卷就过了水位（窗口设得小）：还没有前情可压，不另花一次写摘要，第一条消息原样发；真装不下，停下来说清是窗口小', async () => {
    const m = model(), steps = [m.use([['open', { id: 'm1' }]]), closeBoth(m), m.say('收工。')];
    const est = (await probe(steps)).est[0];
    const t = await session([steps[0], m.say(SUMMARY), steps[1], steps[2]], opts({ context: { window: Math.round(est * 0.6), reserve: 0 } }), { usage }); // 办过一轮以后照旧压
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done', JSON.stringify(r));
    eq([firstText(t.s.seen[0]), t.s.seen[0].body.messages.length], [FIRST, 1]);
    eq(plain(t.run.trace()).filter((e) => e.type === 'summary').map((e) => e.data.round), [1]);
    await t.s.close();
    const long = { status: 400, json: { type: 'error', error: { type: 'invalid_request_error', message: 'prompt is too long: 999999 tokens > 1000 maximum' } } };
    const u = await session([long, long, long], opts(), { usage });
    const full = await u.run.go();
    need(full.stop.reason === 'context-full' && /窗口太小（光规矩、工具和案单就约 \d+ 千字），请换窗口大些的模型/.test(full.stop.message), JSON.stringify(full.stop));
    await u.s.close();
  });

  await test('撞过「上下文超长」：预算降到那次分量的九成，往后到水位就主动压（有摘要），不必再撞', async () => {
    const m = model();
    const t = await session([
      m.use([['open', { id: 'm1' }], ['read', {}]]),
      m.use([['grain', { delta: -1 }]]),
      m.use([['read', {}]]),
      m.use([['grain', { delta: -2 }]]),
      m.fail(400, 'prompt is too long: 250000 tokens > 200000 maximum'),
      m.use([['read', {}]]),
      m.use([['read', {}]]),
      m.say(SUMMARY),
      closeBoth(m),
      m.say('收工。')
    ], opts(), { usage });
    const r = await t.run.go();
    noViolations(t.s);
    need(r.stop.reason === 'done' && t.s.seen.length === 10, JSON.stringify(r));
    const est = estimates(t), st = t.run.status(), rules = t.c.TM.Referee.Context.RULES;
    need(Math.abs(st.budget - est[4] * 0.9) <= 1, '预算 ' + st.budget + '，撞的那次估 ' + est[4]);
    const cs = compacts(t);
    eq(cs.map((x) => [x.kind, x.reason, x.summary]), [['recap', 'context-length', false], ['recap', 'water', true]]);
    // 第 7 次还在降下来的水位以下，不压；再读一次就过了水位，压在写摘要（第 8 次）之前。请求上报的估值是压完的
    const mark = st.budget * rules.compactAt;
    need(est[6] < mark && cs[1].before >= mark && est[7] < mark, '降下来的水位以下不压：' + est + ' / ' + JSON.stringify(cs[1]) + ' / ' + mark);
    need(lastText(t.s.seen[7]).includes('【压前情】'), '第 8 次是写摘要');
    need(firstText(t.s.seen[8]).includes(SUMMARY) && firstText(t.s.seen[8]).includes(ORDERS), '主动压的前情带摘要和令原文');
    await t.s.close();
  });

  console.log('[smoke-referee-context] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
