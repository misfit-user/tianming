// scripts/lib-referee-opening.js — 裁判写口测试共用：官方剧本真开局，再直接调写口（推演两分·推2-2、推2-3）
//
// 世界、官册、账本、落账代码都是游戏本来的，只有网络、界面、存盘是夹具。写口照循环里那样调：先看后写的簿子、件号、回执号都给，
// 「写前先看」拦下的照现值再写一次（跟模型收到回执以后做的一样）。
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('./smoke-start-game-data-integrity');

const SCENARIOS = path.resolve(__dirname, '../../scenarios');
const OPENINGS = { 天启: 'sc-tianqi7-1627', 绍宋: 'sc-jianyan1-1127-shaosong', 晚唐: 'sc-tang840-840' };

async function open(name) {
  const sid = OPENINGS[name], c = B.loadGame(sid);
  Object.assign(c.P.ai, { key: '', url: '', model: '' });
  c.fetch = async () => { throw Error('no network'); };
  if (c.TM_SaveDB) { c.TM_SaveDB.save = async () => true; c.TM_SaveDB.listChronicleRecords = async () => []; }
  const file = fs.readdirSync(SCENARIOS).find((x) => x.startsWith(name) && x.endsWith('（官方）.json'));
  const sc = JSON.parse(fs.readFileSync(path.join(SCENARIOS, file), 'utf8'));
  Object.assign(c.findScenarioById(sid), { map: sc.map || sc.mapData, mapData: sc.mapData || sc.map });
  c.doActualStart(sid);
  for (let i = 0; i < 400 && !c.__entered; i++) await new Promise((r) => setTimeout(r, 30));
  if (!c.__entered) throw new Error('没开成局：' + name);
  return c;
}

/** 一次推演的写口，案单上一件 m1。orders 是这件下玩家诏令的原文 */
let runs = 0;
function desk(c, orders) {
  const R = c.TM.Referee, w = R.Writes.create(), docket = R.Docket.create([{ id: 'm1', title: '甲', originId: 'morg:' + (++runs), kind: orders ? 'order' : 'matter', known: true, orders: orders || [] }]);
  docket.activate('m1');
  const book = R.seenBook(() => true);
  let seq = 0, round = 0;
  const ctx = () => { const rid = 'r' + (++seq); round++; return { docket, round, receiptId: rid, seen: book.bind(rid, round) }; };
  const call = (name, input) => {
    const tool = w.tools.find((t) => t.name === name), arg = Object.assign({ reason: '奉诏' }, input);
    let r = tool.handler(arg, ctx());
    if (!r.ok && /^写前先看/.test(r.reason)) r = tool.handler(arg, ctx());
    return { ok: r.ok, changed: r.changed, text: r.reason || r.text };
  };
  const close = (account, result) => { const r = w.closeMatter(ctx(), 'm1', { account, result }); return Object.assign({ said: r.reason || r.text, ok: r.ok }, docket.get('m1')); };
  return { w, docket, call, close, rows: () => w.book.list() };
}

const who = (c, name) => { const hits = c.GM.chars.filter((x) => x && x.name === name); if (hits.length !== 1) throw new Error('名册里「' + name + '」有 ' + hits.length + ' 位'); return hits[0]; };
const seats = (c, name) => [...c.TM.Referee.Office.seatsOf(c.GM, who(c, name))];
const side = (c, name) => c.GM.facs.find((f) => f.name === name);
const stock = (c, name, code, res) => c.TM.FactionBooks.stock(c.GM, { id: side(c, name).id }, code, res || 'money');
// 官册、账本、人物、事件簿：写口不落的时候一样都不能动
const world = (c) => JSON.stringify([c.GM.officeTree, c.GM.facs, c.GM.guoku, c.GM.neitang, c.GM.chars, c.GM.adminHierarchy, c.GM.evtLog, c.GM._turnReport]);

module.exports = { open, desk, who, seats, side, stock, world };
