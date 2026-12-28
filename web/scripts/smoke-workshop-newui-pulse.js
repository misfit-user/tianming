#!/usr/bin/env node
'use strict';
// 国师写得多快、用了多少（web/ui/workshop/agent/pulse.js，席上怎么摆见 dock.js、context.js）：
//   快慢只算写着的工夫，等头一个字的不算；估的带「约」，服务商报了实数改按实数、往后照它校；报得离谱的不信；
//   重取作废的半截、一口气到齐的，不拿来充数；几秒没来字的，报的是等了多久。没报用量的，席上不提缓存，也不写零。
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until } = require('./lib/workshop-fake-model.js');

const J = JSON.stringify;
let passed = 0;
const check = (ok, name) => { if (!ok) throw new Error('[smoke-workshop-newui-pulse] FAIL ' + name); passed++; };
const near = (a, b, off = .03) => Math.abs(a - b) <= Math.abs(b) * off;
const [NOW, DONE] = ['in_progress', 'completed'];
const BOOK = (id = 'k') => ({ id, name: '甲朝', overview: '甲朝初年。', playerInfo: { characterName: '甲', factionId: 'f1', factionName: '甲朝' }, factions: [{ id: 'f1', name: '甲朝' }],
  characters: [{ id: 'c1', name: '甲', faction: '甲朝', factionId: 'f1', title: '君' }, { id: 'c2', name: '乙', faction: '甲朝', factionId: 'f1', title: '主事' }] });

(async () => {
  installFakeDom();
  document.addEventListener = () => {};
  const model = installFakeModel(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-pulse-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const { createPulse, guess, tallied, hitOf, kTok, speedOf, perSec, costLine } = await load('ui/workshop/agent/pulse.js');

    // ———— 快慢：假钟走着，一截截字喂进去 ————
    let t = 0;
    const p = createPulse(() => t), TEN = '甲'.repeat(10), each = guess(TEN);
    // 等 wait 毫秒来头一截，往后每 gap 毫秒一截，共 n 截
    const write = (n, gap, wait = 2000, kind = 'text') => { p.hear({ kind: 'reset' }); t += wait; for (let i = 0; i < n; i++) { if (i) t += gap; p.hear({ kind, text: TEN }); } };
    check(near(guess('天下大势，'), 4) && near(guess('applyEdit'), 2.7), '汉字、全角的一个约 .8，字母三个合一个');
    p.begin('m');
    check(p.read() === null, '还没写：不报');
    write(3, 200);
    check(p.read() === null, '才写了不到一秒：不报');
    write(21, 100);
    let r = p.read();
    check(r.live && r.about && near(r.tps, each * 10) && r.wait === 2000 && !r.idle, '正写着：照收到的字估，等头一个字的工夫另算：' + J(r));
    t += 2900;
    check(p.read().tps < r.tps / 2, '停了笔，报出来的跟着慢下去');
    t += 200;
    r = p.read();
    check(!r.tps && !r.live && r.idle === 3100, '写到一半三秒没来字：不算正写着，报等了多久：' + J(r));
    p.hear({ kind: 'text', text: TEN });
    for (let i = 0; i < 60; i++) { t += 50; p.hear({ kind: 'text', text: TEN }); }
    check(p.read().tps < each * 20, '停过的那几秒也在近来五秒里：' + p.read().tps);
    for (let i = 0; i < 60; i++) { t += 50; p.hear({ kind: 'text', text: TEN }); }
    check(near(p.read().tps, each * 20), '往后只看近来五秒：' + p.read().tps);

    // 写完了：服务商报了实数，照实数说，不再带「约」；往后的估数照它校
    p.begin('m');
    write(41, 100);
    p.told({ outputTokens: Math.round(41 * each * 1.5) });
    p.hear({ kind: 'done' });
    r = p.read();
    check(!r.about && !r.live && near(r.tps, each * 15), '写完按实数：' + J(r));
    p.hear({ kind: 'reset' });
    t += 2500;
    check(p.read().tps === r.tps && !p.read().idle, '刚问出去：照旧报这一轮的平均');
    t += 5500;
    check(p.read().tps === r.tps && p.read().idle === 8000, '问出去八秒还没开口：报等了多久');
    write(21, 100);
    r = p.read();
    check(r.about && near(r.tps, each * 15), '下一问的估数照上一问校过：' + J(r));
    p.hear({ kind: 'done' });
    r = p.read();
    check(r.about && near(r.tps, each * 15) && r.wait === 2000, '有一问没报：这一轮的平均仍算估的');
    // 实数大得离谱（想的那些没给看）：不信，也不拿来校
    p.begin('m');
    write(41, 100);
    p.told({ outputTokens: Math.round(41 * each * 2.2) });
    p.hear({ kind: 'done' });
    check(p.read().about && near(p.read().tps, each * 15), '报得离谱的不拿来算快慢：' + J(p.read()));
    // 换了模型：不照原先那个校
    p.begin('m2');
    write(21, 100);
    check(near(p.read().tps, each * 10), '换了模型，重新估');
    // 重取：前半截作废；一口气到齐的看不出快慢；分成几大块到的，头一块是等着的时候写的
    p.begin('m2');
    write(41, 100);
    p.hear({ kind: 'reset' });
    check(p.read() === null, '重取了，前半截不算');
    p.told({ outputTokens: 5000 });
    p.hear({ kind: 'done' });
    check(p.read() === null, '没来过字的那一问，光有实数也算不出快慢');
    write(30, 0);
    p.hear({ kind: 'done' });
    check(p.read() === null, '一口气到齐的，不报');
    write(3, 1000, 5000);
    p.hear({ kind: 'done' });
    check(near(p.read().tps, each), '三大块、相隔一秒：两秒写了两块：' + J(p.read()));
    // 想的、写进参数里的，都是写出来的
    p.begin('m2');
    p.hear({ kind: 'reset' });
    for (const ev of [{ kind: 'think', text: TEN }, { kind: 'tool', index: 0, name: 'applyEdit' }, { kind: 'args', index: 0, text: TEN }, { kind: 'text', text: TEN }]) { t += 500; p.hear(ev); }
    check(near(p.read().tps, (each * 2 + guess('applyEdit')) / 1.5), '想的、参数里写的都算：' + J(p.read()));

    // ———— 用量：各家报法不一 ————
    let c = tallied(null, { inputTokens: 1000, outputTokens: 50, cacheReadTokens: 800, inputIncludesCache: true });
    check(c.sent === 1000 && c.hit === 800 && hitOf(c) === '80%', '送去的里头已含缓存的：' + J(c));
    c = tallied(c, { inputTokens: 100, outputTokens: 50, cacheReadTokens: 800, cacheWriteTokens: 100, inputIncludesCache: false });
    check(c.sent === 2000 && c.back === 100 && hitOf(c) === '80%', '送去的不含缓存的：加上：' + J(c));
    c = tallied(c, { inputTokens: 5000, outputTokens: 10 });
    check(c.sent === 7000 && hitOf(c) === '80%', '没报缓存的那几问，不算进命中几成里');
    c = tallied(tallied(null, null), null);
    check(c.mum === 2 && hitOf(c) === '' && costLine(c) === '', '一样没报：不写零');
    check(J([999, 2140, 48200].map(kTok)) === J(['999', '2.1k', '48k']) && speedOf({ tps: 3.21, about: true }) === '约 3.2' && perSec({ tps: 38.4, about: false }) === '每秒 38', '数怎么写');
    check(costLine({ sent: 48200, back: 2140, hit: 39000, of: 48200, speed: { tps: 38.2, about: true } }) === '送去 48k token（缓存 81%），回来 2.1k，每秒约 38', '一轮用了多少，一句话');

    // ———— 席上 ————
    const seat = await seatDock(load, model, BOOK()), { st, dock, say } = seat;
    const face = () => dock.el.find((e) => e.has('ag-pulse')), title = (x, v) => ({ name: 'applyEdit', input: { path: 'characters.' + x + '.title', value: v } });
    const end = (summary) => ({ name: 'finish', input: { status: DONE, summary } }), used = (prompt_tokens, completion_tokens, cached_tokens) => ({ usage: { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens, prompt_tokens_details: { cached_tokens } } });
    check(face().hidden, '没跑着：收着');
    // 钟往前拨四秒，等着的样子就看得到，不必真等
    const clock = performance.now.bind(performance); let ahead = 0;
    performance.now = () => clock() + ahead;
    model.play([[{ hold: 1150 }, { say: '先看看甲、乙两位眼下是什么官衔，再定往上升几级为好。'.repeat(3), slow: 140 }, title(0, '太傅'), used(40000, 90, 0)], [{ hold: 2300 }, title(1, '尚书'), { say: '这一位也升。'.repeat(12), slow: 130 }, used(42000, 100, 36000)], [{ say: '两位都升了。', slow: 100 }, end('升了。'), used(43000, 30, 41000)]]);
    const turn = say('给甲、乙升官'), shut = () => dock.el.find((e) => e.has('ag-clock')).textContent;
    await until(() => st.run, '跑起来');
    ahead = 4000;
    await until(() => / 1 秒/.test(shut()), '走了一秒');
    check(face().hidden, '头一个字还没来：左边写着用了多久，右边不再说一遍');
    await until(() => /^约 \d+ token\/秒$/.test(face().textContent) && !face().hidden, '写着的时候报快慢');
    // 点开细账，跟着走；只换变了的，正写着的约定不动。小页往上长，顶多长到手札的顶（笺高了，留给它的就矮）
    dock.el.getBoundingClientRect = () => ({ top: 60 });
    dock.el.find((e) => e.has('ag-box')).getBoundingClientRect = () => ({ top: 388.6 });
    face().click();
    const pane = dock.el.find((e) => e.has('ag-pop')), use = () => pane.find((e) => e.has('ag-cx')), conv = pane.find((e) => e.has('ag-convin'));
    check(pane.style['--room'] === '328px', '手札的顶到笺的顶有多高，小页顶多多高：' + pane.style['--room']);
    conv.value = '人名照正史';
    await until(() => /^(约 )?\d+ token\/秒缓存 0%$/.test(face().textContent), '头一问回来，报了缓存');
    await until(() => use() && /累计送去40k走缓存的0%回来90生成/.test(use().textContent), '细账跟着走：' + (use() || pane).textContent);
    const note = use().children[use().children.length - 1];
    await until(() => /^\d+ token\/秒缓存 0%$/.test(face().textContent), '那一问写完了：照服务商报的实数说，不带「约」：' + face().textContent);
    ahead = 8000;
    await until(() => /^等回话 [456] 秒缓存 0%$/.test(face().textContent), '问出去了还没开口：报等了几秒：' + face().textContent);
    check(st.speed.tps > 5 && /生成每秒 \d/.test(use().textContent), '等着的时候，细账里的快慢还是这一轮的：' + use().textContent);
    await until(() => /生成每秒约/.test(use().textContent), '又写起来：细账里的快慢跟着动');
    await until(() => /缓存 44%$/.test(face().textContent), '第二问回来，缓存用上了：' + face().textContent);
    check(/累计送去82k走缓存的44%回来190/.test(use().textContent) && use().children[use().children.length - 1] === note && pane.find((e) => e.has('ag-convin')) === conv && conv.value === '人名照正史', '又走了一步，没变的原样在：' + use().textContent);
    const el = await turn;
    check(face().hidden, '停了：收起');
    check(st.usage.sent === 125000 && st.usage.back === 220 && hitOf(st.usage) === '62%' && st.speed.tps > 5, '这段对话一共用了多少：' + J(st.usage) + J(st.speed));
    const gist = (el0) => el0.find((e) => e.tagName === 'SUMMARY' && /做了/.test(e.textContent)).children[0];
    check(/^送去 125k token（缓存 62%），回来 220，每秒/.test(gist(el).title), '这一轮用了多少，悬停看得到：' + gist(el).title);

    // 没报用量的：快慢照估的说，缓存不提
    model.play([[{ say: '再想一想。'.repeat(16), slow: 90 }, title(0, '太师')], [end('升了。')]]);
    const mute = await say('甲再升一级');
    check(/^每秒约 \d+ token$/.test(gist(mute).title) && st.usage.sent === 125000 && st.usage.mum === 2, '没报的不编：' + gist(mute).title + J(st.usage));

    // 停下来再接着做：前半截的账已经记过，不重记
    model.play([[title(0, '少师'), used(1000, 10, 0)], [{ hold: 9000 }]]);
    const half = say('甲改作少师');
    await until(() => st.usage.sent === 126000, '做完一步');
    await until(() => /等模型回话/.test(dock.el.textContent), '又问出去了');
    dock.el.find((e) => e.has('ag-go')).click();
    const cut = await half, n = model.asked.length;
    model.play([[end('改了。'), used(2000, 10, 0)]]);
    button(cut, '接着做').click();
    await until(() => model.asked.length > n, '接着做');
    await seat.settled();
    check(st.usage.sent === 128000 && st.usage.back === 240, '接着做：只添新问的：' + J(st.usage));
    console.log('[smoke-workshop-newui-pulse] PASS ' + passed + ' 项');
    process.exit(0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((err) => { console.error(err); process.exit(1); });
