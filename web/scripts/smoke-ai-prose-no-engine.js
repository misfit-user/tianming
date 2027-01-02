#!/usr/bin/env node
// scripts/smoke-ai-prose-no-engine.js：没开裁判时，推演写的正文里的字眼也不动世界（规划稿第〇章）
//
// 官方剧本真开局、真过一回合（_endTurnInternal，传统模式），钟和随机数定死，过两局：推演每一次答的结构化字段两局一样，
//   只有散文不一样，一局平平淡淡，一局塞满旧引擎认得的字眼（放榜、有孕、民变、克扣、伏诛……）。
//   两局过完的世界就该逐项一样；不一样的，就是有哪一步照散文的字面动了世界。原文照录的本子不比。
// 用法：node smoke-ai-prose-no-engine.js [剧本]；不写就跑天启
'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fork } = require('child_process');
const T = require('./lib-referee-turn');
const W = require('./lib-world-diff');

const scenario = process.argv[2] || '天启'; // 后两个参数是给自己开的进程用的
const PLAIN = '本月朝中照常听政，诸司各守其职，四方奏报按期而至，别无可记之事。';

/** 推演每一次都答这一份：各次按自己要的键取，结构化的两局一样，散文用 say */
function reply(G, say) {
  const mine = G.facs.find((f) => f.isPlayer) || {}, one = G.chars.find((x) => !x.isPlayer && x.alive !== false && x.faction === mine.name), away = G.facs.find((f) => f !== mine);
  return {
    shizhengji: say, zhengwen: say, shilu_text: say, shiluText: say, szj_title: '本月时政', szj_summary: say, turn_summary: say, player_status: say, player_inner: say, houren_xishuo: say, hourenXishuo: say, summary: say, narrative: say,
    npc_actions: [{ name: one.name, action: say, result: say, behaviorType: 'none', publicReason: say, privateMotiv: say }],
    faction_events: [{ actor: away.name, target: '', action: say, result: say, impact: say }],
    edict_feedback: [{ content: W.ORDER, status: 'executing', feedback: say, progressPercent: 10, assignee: '' }],
    events: [{ title: '本月', category: '杂', text: say, linkedChars: [] }],
    personnel_changes: [], char_updates: [], faction_changes: [], fiscal_adjustments: [], office_changes: [], character_deaths: [], suggestions: []
  };
}

async function pass(loaded) {
  const c = await T.start(scenario, true), G = c.GM, P = c.P;
  P.conf.refereeModeEnabled = false; P.conf.agentModeEnabled = false; P.conf.npcAiPrecision = false; P.conf.npcInTurnMaxPerTurn = 1; // 别家一回合只问一家：问法一样，多问几家只是慢
  Object.assign(P.ai, { key: 'offline', url: 'http://127.0.0.1:9/v1/chat/completions', model: 'stub', minInterval: 1 }); // 桩不怕叫得密
  W.still(c);
  // 桩立刻就答，各处等模型、等界面的钟不必真等；几秒以上的多是写存档的时限，留三秒；收尾存档时把真钟还回去
  const wait = c.setTimeout, finish = c.TM.Endturn.PipelineSteps.list.slice(-1)[0], commit = finish.fn;
  c.setTimeout = (fn, ms, ...rest) => wait(fn, ms >= 5000 ? 3000 : Math.min(Number(ms) || 0, 400) / 20, ...rest);
  finish.fn = function () { c.setTimeout = wait; return commit.apply(this, arguments); };
  const say = loaded ? W.fill(c, W.LOADED_PROSE) : PLAIN, asked = [];
  const body = JSON.stringify(reply(G, say));
  c.fetch = async (url, opt) => {
    asked.push(String(opt && opt.body || '').length);
    const data = { choices: [{ message: { role: 'assistant', content: body }, finish_reason: 'stop' }], usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 } };
    return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const find = c.document.getElementById.bind(c.document);
  c.document.getElementById = (id) => (id === 'edict-pol' ? Object.assign(find(id), { value: W.ORDER }) : find(id));
  const n = G.turn;
  await c._endTurnInternal({ postTurnCourt: false });
  for (let i = 0; i < 40 && G.busy; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(G.turn, n + 1, '回合没过去');
  return { world: W.world(G, [say.slice(0, 6)]), asked: asked.length, last: G.shijiHistory[G.shijiHistory.length - 1], conf: W.world({ keju: P.keju, variables: P.variables }, [say.slice(0, 6)]) };
}

/** 两局各开一个进程，一起跑 */
function run(loaded, dir) {
  const file = path.join(dir, loaded ? 'loaded.json' : 'plain.json');
  return new Promise((done, fail) => fork(__filename, [scenario, file, loaded ? 'loaded' : 'plain'], { stdio: 'inherit' }).on('exit', (code) => (code ? fail(Error('这一局没过完')) : done(JSON.parse(fs.readFileSync(file, 'utf8'))))));
}

(async () => {
  if (process.argv[3]) {
    try { fs.writeFileSync(process.argv[3], JSON.stringify(await pass(process.argv[4] === 'loaded'))); process.exit(0); } catch (e) { console.error(e && e.stack || e); process.exit(1); }
  }
  const dir = fs.mkdtempSync(path.join(process.env.PROSE_DIR || os.tmpdir(), 'prose-'));
  try {
    const [a, b] = await Promise.all([run(false, dir), run(true, dir)]);
    assert(a.asked > 3 && b.asked > 3, '推演没问到模型');
    assert(JSON.stringify(b.last).includes('今科放榜'), '散文没有送到这回合的史书里，等于没查');
    const out = W.diff(a.world, b.world).concat(W.diff(a.conf, b.conf, 'P'));
    assert(!out.length, '有 ' + out.length + ' 处不一样，照散文的字面动了世界：\n  ' + out.slice(0, Number(process.env.SHOW) || 60).join('\n  '));
    console.log('PASS ' + scenario + '：推演的散文写满字眼，世界和平平淡淡那一局逐项一样（问了模型 ' + a.asked + ' 次）');
    process.exit(0);
  } catch (e) { console.error('FAIL ' + scenario + '\n' + (e && e.message || e)); process.exit(1); }
})();
