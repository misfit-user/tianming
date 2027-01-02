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

// 演员（演2、演3）：打开裁判模式和「人物自己动」，换上想事情的桩。桩回 plain(…) 那样的一份主意
function actors(c, think) {
  c.P.conf.refereeModeEnabled = true;
  c.P.conf.actorsEnabled = true;
  if (think !== undefined) c.TM.Actors.setThinker(think);
  return c.TM.Actors;
}
const plain = (more) => Object.assign({ ok: true, acts: [], toward: [], standing: [], note: '记下了', inner: '且看', handoff: '等下文', thought: '照他的性子演' }, more);
/** 走 n 日，钟停下来等人的时候就等他想完；不等的（wait:false）碰上钟停就回来，回走成的日数 */
async function go(c, n, opts) {
  opts = opts || {};
  const call = opts.call === undefined ? async () => '' : opts.call;
  for (let i = 0; i < n; i++) {
    const r = await c.TM.Clock.stepDay(c.GM, { silent: true, enforceMaxInterval: false, call });
    if (r && r.reason === 'decision-pending') {
      if (opts.wait === false) return i;
      await c.TM.Actors.whenIdle(c.GM);
      i--;
      continue;
    }
    if (!r || !r.ok) throw new Error('第 ' + day(c) + ' 日没走成：' + JSON.stringify(r && r.reason));
    if (opts.wait !== false) await c.TM.Actors.whenIdle(c.GM);
    if (opts.each) opts.each(day(c), r);
  }
  return n;
}

// 真的调模型（演3）：拼请求、多轮调法、解析都是游戏自己的，只有接口那头的回答是夹具。
// answer(名字, 请求, 第几次) 回一整块「人」的文字；回对象 {text, finish} 能装被截断；抛错当网断。收到的请求都记在回来的数组里
// minutes(请求) 答整理纪要的那一次（演4），请求记在 seen.minutes
function model(c, answer, minutes) {
  const seen = [];
  seen.minutes = [];
  Object.assign(c.P.ai, { key: 'smoke', url: 'https://smoke.invalid/v1', model: 'smoke-model' });
  c.fetch = async (url, init) => {
    const body = JSON.parse(init.body), text = body.messages.map((m) => (typeof m.content === 'string' ? m.content : m.content.map((x) => x.text || '').join(''))), all = text.join('\n');
    const hit = /扮([^，\n]+)，交回 <<<人 \1 到 人毕>>>/.exec(all);
    const reply = (o) => new Response(JSON.stringify({ choices: [{ index: 0, finish_reason: o.finish || 'stop', message: { role: 'assistant', content: o.text, reasoning_content: o.think } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (!hit && /交回 <<<纪要 到 纪要毕>>>/.test(all)) { seen.minutes.push(all); return reply({ text: minutes ? await minutes(all) : '{}' }); }
    if (!hit) return reply({ text: '{}' });                // 月结里别的 AI，不归这里管
    const row = { who: hit[1], day: c.TM.SimTime.now(c.GM), system: text[0], user: text.slice(1).join('\n'), all };
    seen.push(row);
    let out = await answer(row.who, row, seen.filter((x) => x.who === row.who).length);
    if (typeof out === 'string') out = { text: out };
    return reply(out);
  };
  c.P.conf.refereeModeEnabled = true;
  c.P.conf.actorsEnabled = true;
  return seen;
}
/** 一整块「人」；行是对象的写成 JSON，是字串的原样（好写坏行） */
function block(name, more) {
  const m = Object.assign({ thought: '照他的性子演', inner: '且看', acts: [], toward: [], will: [], standing: [], note: '记下了', handoff: '等下文' }, more), list = (x) => x.map((r) => '\n' + (typeof r === 'string' ? r : JSON.stringify(r))).join('');
  const line = (head, v) => (v == null ? '' : head + '：' + v + '\n');
  return '<<<人 ' + name + '\n' + line('扮演想法', m.thought) + line('心里想', m.inner) + '做：' + list(m.acts) + '\n对人：' + list(m.toward) + '\n志向：' + list(m.will) + '\n常例：' + list(m.standing) + '\n' + line('记', m.note) + line('交接', m.handoff) + '人毕>>>';
}

module.exports = { OPENINGS, open, who, day, player, walk, reload, letter, delay, actors, plain, go, model, block };
