#!/usr/bin/env node
'use strict';
// 一段话装得下多少、装满了怎么办（web/ui/workshop/agent/{compose,context,dock}.js，adapter/workshop-agent.js 的 windowOf）：
//   模型装得下多少，只认设置里填的、服务商报的；小的照它收紧，国师到那时候自己把前情压成摘要。
//   「会话上下文」里也可以当场压：人说过的话逐字留着，稿子不动；没压成、停在半路，前头的来往一个字不少。
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until } = require('./lib/workshop-fake-model.js');

const J = JSON.stringify;
let passed = 0;
const check = (ok, name) => { if (!ok) throw new Error('[smoke-workshop-newui-pack] FAIL ' + name); passed++; };
const BOOK = (id = 'k') => ({ id, name: '甲朝', overview: '甲朝初年。', playerInfo: { characterName: '甲', factionId: 'f1', factionName: '甲朝' }, factions: [{ id: 'f1', name: '甲朝' }],
  characters: [{ id: 'c1', name: '甲', faction: '甲朝', factionId: 'f1', title: '君' }] });
const LONG = '辽东诸城的来历、兵额、粮道，一样一样说来。'.repeat(700), SUM = '① 作者要细说辽东来历，没有动稿子。' + '② 查明辽东诸城的兵额与粮道，都记在这里。'.repeat(14);
const PAPER = '辽东诸城，来历不一。'.repeat(900), paper = (n) => Array.from({ length: n }, (_, i) => ({ name: '辽事志略' + (i + 1) + '.txt', text: PAPER }));
const look = { name: 'getField', input: { path: 'overview' } }, end = (summary) => ({ name: 'finish', input: { status: 'completed', summary } });

(async () => {
  installFakeDom();
  installFakeIdb();
  document.addEventListener = () => {};
  const model = installFakeModel(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-pack-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const { windowOf } = await load('ui/adapter/workshop-agent.js'), { budgetOf, tight } = await load('ui/workshop/agent/compose.js'), { createDoc } = await load('ui/workshop/model/doc.js'), { kTok } = await load('ui/workshop/agent/pulse.js');

    // ———— 模型装得下多少 ————
    const known = (conf) => { window.P = { conf }; const got = windowOf(); delete window.P; return got; };
    window._CTX_DETECTION_VERSION = 2;
    const told = (layer, more) => known(Object.assign({ _detectedContextK: 128, _ctxDetectLayer: layer, _ctxCacheKey: 'm@http://model.test/v1/', _ctxDetectionVersion: 2 }, more));
    check(windowOf() === null && known({}) === null, '没人说过：不知道');
    check(J(known({ contextSizeK: 32, _detectedContextK: 128 })) === J({ k: 32, by: 'hand' }), '设置里填的最算数');
    check(J(told('L1 API(/models/m)')) === J({ k: 128, by: 'told' }) && J(told('L2 响应model_info')) === J({ k: 128, by: 'told' }), '服务商报过的，算数');
    check([told('L0白名单'), told('L3 AI自报'), told('未测定'), told('L1b API列表', { _ctxCacheKey: 'n@http://model.test/v1' }), told('L1b API列表', { _ctxDetectionVersion: 1 })].every((x) => x === null), '照型号名估的、模型自己说的、别的模型的、旧法子问来的，都不作数');
    check(budgetOf({ k: 128 }) === 112000 && budgetOf({ k: 977 }) === 260000 && budgetOf({ k: 32 }) === 64000 && tight({ k: 32 }) && !tight({ k: 128 }) && !tight(null), '留出回话的，至多照例，再小也不往下减');

    // ———— 当场压 ————
    const seat = await seatDock(load, model, BOOK()), { st, dock, say } = seat;
    const ring = dock.el.find((e) => e.has('ag-ring')), pane = dock.el.find((e) => e.has('ag-pop')), pen = dock.el.find((e) => e.has('ag-in')), status = () => dock.el.find((e) => e.has('ag-status')).textContent;
    const open = async () => { ring.click(); await until(() => !pane.hidden, '会话上下文翻开'); return button(pane, '压成摘要'); }, shut = () => ring.click();
    const last = () => all(st.log, (e) => e.has('ag-t')).pop(), asked = () => model.asked[model.asked.length - 1];
    const pack = async (rounds) => { const n = model.asked.length; model.play(rounds); (await open()).click(); await until(() => model.asked.length > n, '去问模型'); };
    check((await open()).hidden, '还没说过话：不提压');
    shut();
    model.play([[{ say: '甲朝初年。' }, look], [end('说完了')]]);
    await say('先说两句');
    check((await open()).hidden, '来往还短：不提压');
    shut();
    st.att.files = paper(1);
    model.play([[{ say: LONG }, look], [end('细说过了')]]);
    await say('把辽东的来历细说一遍，别动稿子');
    check(st.ctxParts.conversation >= 16000 && asked().includes('来历不一'), '这一段长了，附的一份念过开头');
    await new Promise((ok) => setTimeout(ok, 800));   // 先存过一回：压过以后要另存
    const was = st.conversation, used = st.ctx.used, sent = st.usage.sent;
    check(!(await open()).hidden && !button(pane, '压成摘要').disabled, '长了：可以当场压');
    shut();
    await pack([[{ hold: 200 }, { name: 'submitSummary', input: { summary: SUM } }, { usage: { prompt_tokens: 9000, completion_tokens: 300, total_tokens: 9300 } }]]);
    check(pane.hidden && pen.placeholder.includes('压前情') && (await open()).disabled && button(pane, '另起话头').disabled, '压着的时候：小页收起，再翻开也按不动');
    shut();
    pen.value = '再细些';
    pen.send('keydown', { key: 'Enter' });
    await until(() => status().includes('等它压完'), '压着的时候插不进话');
    check(pen.value === '再细些' && st.run, '插不进的话还在笺上');
    pen.value = '';
    await seat.settled();
    const mind = J(st.conversation), row = st.rows[st.rows.length - 1];
    check(mind.includes('查明辽东诸城的兵额') && mind.includes('把辽东的来历细说一遍，别动稿子') && mind.includes('先说两句') && !mind.includes(LONG), '前头的来往换成摘要，人说过的话逐字留着');
    const got = row.res[0], shown = last().textContent;
    check(got.to < got.from && used - st.ctx.used === got.from - got.to && st.ctxParts.conversation === got.to && shown.includes('约 ' + kTok(got.from) + ' 减到 ' + kTok(got.to)) && shown.includes('查明辽东诸城的兵额'), '省下多少，照实说；摘要看得到：' + shown.slice(0, 80));
    check(row.cost.sent === 9000 && st.usage.sent === sent + 9000, '压这一回的用量也记账');
    check(J(seat.doc.scenario) === J(createDoc(BOOK()).scenario) && !st.folio, '稿子没动，不出折子');
    await new Promise((ok) => setTimeout(ok, 800));
    const again = await seatDock(load, model, BOOK());
    await until(() => J(again.st.conversation) === mind && all(again.st.log, (e) => e.has('ag-packed')).length === 1, '关了再翻开：带着的还是摘要，那一轮也在');
    model.play([[end('好')]]);
    await say('接着说粮道');
    check(asked().includes('查明辽东诸城的兵额') && asked().includes('先说两句') && asked().includes('辽事志略1.txt') && !asked().includes('来历不一') && !asked().includes(LONG), '下一句带着摘要去；附过的资料还报得出名目，正文不跟着留');

    // ———— 没压成的，一个字不少 ————
    model.play([[{ say: LONG }, look], [end('又说了一遍')]]);
    await say('再细说一遍');
    const full = st.conversation, same = (why) => check(last().textContent.includes(why) && st.conversation === full && J(full).includes(LONG), why + '：前头的来往原样留着：' + last().textContent.slice(-60));
    await pack([[{ name: 'submitSummary', input: { summary: '说了辽东。' } }]]);
    await seat.settled();
    same('太简略');
    await pack([[{ fail: 402, message: 'Insufficient Balance' }]]);
    await seat.settled();
    same('没钱');
    await pack([[{ hold: 60000 }]]);
    dock.el.find((e) => e.has('ag-go')).click();
    await seat.settled();
    same('停下了');
    check(model.gone.length === 1 && st.ctxParts.conversation > 16000 && was !== full, '停下了就不再等；没压成，别的也不改');
    model.play([[{ hold: 60000 }]]);
    let n = model.asked.length;
    dock.say('再说', { send: true });
    await until(() => model.asked.length > n, '又问');
    dock.el.find((e) => e.has('ag-go')).click();
    await seat.settled();
    check(st.recovery && (await open()).hidden, '停在半路、等着接的：不提压');
    shut();
    st.recovery = null;
    await pack([[{ hold: 60000 }]]);
    const half = last();
    dock.setDoc(createDoc(BOOK('k2')));
    check(half.textContent.includes('没压完') && !st.run && !st.owed && model.gone.length === 2, '压到一半换了卷：作罢，不留尾巴');

    // ———— 模型装得下的少：早早收紧，到时候国师自己压 ————
    window.P = { conf: { contextSizeK: 80 } };
    const small = await seatDock(load, model, BOOK('k3')), s3 = small.st;
    s3.att.files = paper(4);
    model.play([[{ say: LONG.repeat(3) }, look], [{ name: 'submitSummary', input: { summary: SUM } }], [end('说完了')]]);
    await small.say('把辽东的来历细说三遍');
    check(s3.ctx.budget === 64000 && J(s3.conversation).includes('查明辽东诸城的兵额') && !J(s3.conversation).includes(LONG), '照设置里填的收紧：快满时国师自己压了');
    check(!J(s3.conversation).includes('来历不一') && J(s3.conversation).includes('辽事志略4.txt'), '附了四份长的，照样压得动：只留名目');
    const look3 = async () => { const r = small.dock.el.find((e) => e.has('ag-ring')), p = small.dock.el.find((e) => e.has('ag-pop')); r.click(); await until(() => !p.hidden, '翻开'); const s = p.textContent, by = p.find((e) => e.has('ag-cxsum')).children[0].title; r.click(); return s + by; };
    const calm = await look3();
    check(/ \/ 64k token/.test(calm) && calm.includes('约 80k token（设置里填的）') && calm.includes('快满时国师会把前情压成摘要') && !calm.includes('快装满了'), '上限照实写，说得出凭什么：' + calm.slice(0, 120));
    const hint = () => small.dock.el.find((e) => e.has('ag-ring'))._tiao().text;
    check(!hint().includes('装满'), '还宽裕：圈上不催');
    s3.ctx.used = 50000;
    check((await look3()).includes('快装满了') && /快装满了：点开另起话头/.test(hint()), '快装满了，先说一声；没什么可压的，只说另起话头');
    s3.ctxParts.conversation = 40000;
    check(hint().includes('先把前情压成摘要，或者另起话头'), '有得压的，两条路都说');
    window.P.conf.contextSizeK = 32;
    check((await look3()).includes('约 32k，国师的说明与工具就占去大半'), '装不下国师的，直说');
    console.log('[smoke-workshop-newui-pack] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
