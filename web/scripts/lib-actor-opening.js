// scripts/lib-actor-opening.js — 人物线测试共用：官方剧本真开局，钟照真的走（推演两分·演0、演1）
//
// 世界、人物、舆图路程、日拍、月结、存读档都是游戏本来的，只有网络、界面、存盘和模型的回答是夹具。
'use strict';
const fs = require('fs');
const path = require('path');
const B = require('./smoke-start-game-data-integrity');

const SCENARIOS = path.resolve(__dirname, '../../scenarios');
const OPENINGS = { 天启: 'sc-tianqi7-1627', 绍宋: 'sc-jianyan1-1127-shaosong', 晚唐: 'sc-tang840-840' };
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

/** 开局并进即时制。opts.mode：游戏模式（缺省照剧本；strict_hist 才有截获） */
async function open(name, opts) {
  const sid = OPENINGS[name], c = B.loadGame(sid);
  Object.assign(c.P.ai, { key: '', url: '', model: '' });
  c.fetch = async () => { throw Error('不联网'); };
  if (c.TM_SaveDB) { c.TM_SaveDB.save = async () => true; c.TM_SaveDB.listChronicleRecords = async () => []; }
  const file = fs.readdirSync(SCENARIOS).find((x) => x.startsWith(name) && x.endsWith('（官方）.json'));
  const sc = JSON.parse(fs.readFileSync(path.join(SCENARIOS, file), 'utf8'));
  Object.assign(c.findScenarioById(sid), { map: sc.map || sc.mapData, mapData: sc.mapData || sc.map });
  c.doActualStart(sid);
  for (let i = 0; i < 400 && !c.__entered; i++) await delay(30);
  if (!c.__entered) throw new Error('没开成局：' + name);
  if (opts && opts.mode) c.P.conf.gameMode = opts.mode;
  c.openGenericModal = () => {};                       // 弹窗是界面，夹具不画（史事弹窗要点按钮）
  c.TM.Clock.enable(c.GM, { autoPause: { monthly: false } });
  return c;
}

/** 名册里唯一的那位 */
function who(c, name) {
  const hits = c.GM.chars.filter((x) => x && x.name === name);
  if (hits.length !== 1) throw new Error('名册里「' + name + '」有 ' + hits.length + ' 位');
  return hits[0];
}
const day = (c) => c.TM.SimTime.now(c.GM);
const player = (c) => c.TM.Player.getCharacter(c.GM);

/** 走 n 日：真日拍，满 30 日真月结。each(日序, 日拍结果) 每日回一次；call 是模型桩 */
async function walk(c, n, opts) {
  opts = opts || {};
  for (let i = 0; i < n; i++) {
    const r = await c.TM.Clock.stepDay(c.GM, { silent: true, enforceMaxInterval: false, call: opts.call });
    if (!r || !r.ok) throw new Error('第 ' + day(c) + ' 日没走成：' + JSON.stringify(r && r.reason));
    if (opts.settle !== false) await c.TM.CourierLetters.whenDecisionsIdle(c.GM);
    if (opts.each) opts.each(day(c), r);
  }
}

/** 真存档、真读档，回到同一个窗口里 */
async function reload(c) {
  const state = JSON.parse(JSON.stringify(c._buildSaveState({ format: 'idb', detach: true })));
  await c.fullLoadGame({ gameState: state }, { source: 'actor-smoke' });
  await delay(300);
  if (!c.TM.Clock.getState(c.GM).enabled) c.TM.Clock.enable(c.GM, { autoPause: { monthly: false } });
}

const letter = (c, to, content, more) => {
  const before = new Set(c.GM.letters.map((l) => l.id));
  const list = [].concat(to);
  c.sendLetter(Object.assign({ targets: list.map((x) => x.name), targetIds: list.map((x) => String(x.id)), content, letterType: 'personal', urgency: 'urgent' }, more));
  return c.GM.letters.filter((l) => !before.has(l.id));
};

module.exports = { OPENINGS, open, who, day, player, walk, reload, letter, delay };
