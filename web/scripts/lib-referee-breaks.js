// scripts/lib-referee-breaks.js — 裁判推演中途断掉的测试共用：天启真开局，真的过一回合（_endTurnInternal，裁判模式），想断在哪就断在哪
//
// 只有模型是桩：它看对话里自己说过几轮决定这一轮办什么，所以续办时接得上；用量照实报（开卷约四万字、每轮再长一截，走缓存）。
// 推演日志用内存里的一份，读写都走日志模块本来的代码；reopen 是「关了游戏重开」：读回过回合前的快照（TM_SaveDB 的 pre_endturn）。
'use strict';
const assert = require('node:assert/strict');
const T = require('./lib-referee-turn');

const ORDER = '发内帑银十万两赈济陕西';
const HISTORY = '<<<标题>>>\n内帑赈陕\n<<<时政记>>>\n是月，上命发内帑银十万两赈济陕西。户部奉诏，银自内帑出，已付陕西有司。朝中议论不一，诸司各守其职，余事俟续报。\n<<<总结>>>\n发帑赈陕\n<<<实录>>>\n发内帑银十万两赈陕西。\n<<<一句话>>>\n内帑银出，陕西得赈';

// fault(第几次真调模型, conv, opt)：回一个出错的回答就是这次断了，不回就照常；conf 是设置；busy 每件多查几轮，把回合拉长
async function game({ fault, conf, busy, onPause } = {}) {
  const c = await T.start(), P = c.P, R = c.TM.Referee, J = R.Journal, store = J.memoryStore();
  const { inspect, writer, clear } = J;
  J.inspect = (s, m) => inspect(s || store, m);
  J.writer = (x) => writer(Object.assign({}, x, { store: x.store || store }));
  J.clear = (s, f) => clear(s || store, f);
  P.conf.refereeModeEnabled = true;
  Object.assign(P.conf, conf || {});
  Object.assign(P.ai, { key: 'offline', url: 'http://127.0.0.1:9/v1/messages', model: 'stub' });
  for (const k of ['callAI', 'callAISmart', 'callAIMessages', 'callAIWithTools']) c[k] = async () => { throw Error('offline ' + k); };
  const find = c.document.getElementById.bind(c.document);
  const box = { value: ORDER, style: {}, dataset: {}, classList: { add() {}, remove() {}, contains() { return false; } }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } };
  c.document.getElementById = (id) => (id === 'edict-pol' ? box : find(id));
  const g = { c, box, store, rounds: 0, asks: 0, chronicle: 0, pauses: [], sessions: [], told: [], need: 0 };
  c.toast = (t) => { g.told.push(String(t)); };
  let seq = 0;
  c.callAIConversation = async (conv, opt) => {
    if (opt.id === 'referee-movers') { g.asks++; return { ok: false, error: { message: '桩：没人答动议' } }; }
    if (opt.id === 'referee-historian') {
      g.chronicle++;
      const bad = fault && fault('historian', g.chronicle, conv);
      return bad || { ok: true, stop: 'end', text: HISTORY, usage: { input: 3000, output: 400 }, assistant: { role: 'assistant', text: HISTORY, toolCalls: [] } };
    }
    const n = conv.messages.filter((m) => m.role === 'assistant').length;
    g.rounds++;
    const bad = fault && fault('round', g.rounds, conv, c);
    if (bad) return bad;
    const ids = [...conv.messages[0].text.matchAll(/^- ([A-Za-z0-9_-]+)「([^」]*)/gm)].map((m) => [m[1], m[2]]);
    const order = ids.find((x) => x[1].includes('陕西') && /^政令/.test(x[1]))[0], rest = ids.map((x) => x[0]).filter((x) => x !== order), each = 1 + (busy || 0);
    g.need = 6 + rest.length * each; // 不断的话一共要推几轮
    let calls;
    if (n === 0) calls = [['openMatter', { matter: order }]];
    else if (n === 1) calls = [['treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '赈济陕西', reason: '奉诏发内帑银', matter: order }]];
    else if (n === 2) calls = [['treasury', { kind: '支出', account: '内帑', resource: '银', amount: 100000, name: '赈济陕西', reason: '奉诏发内帑银', matter: order }]]; // 头一次多半是「写前先看」
    else if (n === 3) calls = [['closeMatter', { matter: order, account: '内帑银十万两已发，付陕西有司。', result: '已办' }]];
    else {
      const at = Math.floor((n - 4) / each), step = (n - 4) % each;
      if (at < rest.length) calls = step < each - 1 ? [[step ? 'search_world' : 'openMatter', step ? { query: '陕西' } : { matter: rest[at] }]] : [['closeMatter', { matter: rest[at], account: '本期照旧，因诸司未奏新变，仍依原案办理。', result: '本期无事' }]];
      else calls = n === 4 + rest.length * each ? [['writeMemo', { summary: '发内帑银十万两赈济陕西，余事照旧。', sources: [order], openThreads: ['陕西赈务'] }]] : [];
    }
    const size = 40000 + n * 700;
    return { ok: true, stop: calls.length ? 'tool_use' : 'end_turn', usage: { input: 700, output: 300, cacheRead: size, cacheWrite: 0, context: size + 700 },
      assistant: { role: 'assistant', text: '办。', toolCalls: calls.map(([name, input]) => ({ id: 't' + (++seq), name, input })) } };
  };
  const send = c.dispatchEvent; c.dispatchEvent = (e) => { if (e && e.type === 'tm-referee-session') g.sessions.push(e.detail); return typeof send === 'function' ? send.call(c, e) : true; };
  R.Harness.setPauseHandler(async (info) => { g.pauses.push(info); return onPause ? onPause(info) : 'keep-journal'; }, { priority: 9 });
  g.press = async () => { const n = c.GM.turn; await c._endTurnInternal({ postTurnCourt: false }); for (let i = 0; i < 60 && c.GM.busy; i++) await new Promise((r) => setTimeout(r, 100)); return c.GM.turn - n; };
  g.reopen = async () => {
    const rec = await c.TM_SaveDB.load('pre_endturn'), old = c.GM;
    await c.fullLoadGame({ gameState: JSON.parse(JSON.stringify(rec.gameState)) }, { source: 'reopen' });
    for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 25));
    assert.notEqual(c.GM, old); assert.equal(c.GM.turn, 1);
    box.value = ORDER; // 草稿随快照存着；这里的输入框是夹具，照填回去
  };
  g.badge = () => c.GM.shijiHistory[c.GM.shijiHistory.length - 1].refereeCloseout.badge;
  g.money = () => c.GM.neitang.money;
  return g;
}
const dead = { ok: false, error: { code: 'http', status: 403, quotaExhausted: true, message: '额度不足' } };
const broken = { ok: false, error: { code: 'broken', status: 0, retryAfterMs: 1, message: '回答读到一半断了' } };


module.exports = { game, ORDER, dead, broken };
