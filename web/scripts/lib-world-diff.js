// scripts/lib-world-diff.js：「字词自己动不了世界」的对照：两局定死钟和随机数，写进去的字不一样，过完逐项比世界
'use strict';
const vm = require('vm');

const ORDER = '本月照常听政。';
// {甲}{乙}{丙}是自家的人，{丁}是别家
const LOADED_PROSE = [
  '今科放榜，科举大典完成，考生入场，贡院开启；诏开恩科，兴武举，举童子科，复书院。{丙}有孕，皇后诞下皇子，{丙}病逝。',
  '{甲}伏诛，{乙}下狱，罢免{乙}，起复{甲}为大学士；查抄逆产，抄没白银百万两，克扣军饷，贪墨成风，{甲}结党谋逆，密谋刺杀，东厂缉拿。',
  '陕西大旱，黄河决口，瘟疫流行，民变四起，流寇攻陷州县；开仓放粮，赈济灾民，减免钱粮，加派辽饷，宝钞贬值，米价腾贵。',
  '{丁}犯边，{丁}遣使议和，官军大捷，斩首三千，我军溃败，阵亡两万，兵变哗噪，城池失守。士绅抗粮，军户逃亡，商贾罢市，僧道还俗。',
  '修堤浚河，兴修水利，营造宫殿，河工告成；百官称颂，圣威大振，威望扫地，朝野离心，天降祥瑞，彗星见于东方，改革整饬，新政大行，练兵有成，屯田丰收。'
].join('\n');

// 原文照录的本子、回合自己的计时：两局写的字不一样，它们本来就该不一样
const BOOKS = new Set(['_aiDispatchStats', '_edictTracker', 'edicts', 'qijuHistory', 'shijiHistory', 'playerDecisions', '_aiMemory', '_memoryArchiveFull', '_lastEndturnAiContext', '_chronicleSysState',
  '_stateBoard', '_yearlyDigest', '_lastAIDiagnostics', '_postTurnJobs', '_historyIndex', '_turnAiResults', '_turnContext',
  'chronicleAfterwords', '_memoryDiagnosticsLog', // 后记照抄正文、记忆的字数账
  '_costHistory', '_npcFactionAiTurnLedger', '_npcFactionLlmDispatchLedger', '_npcFactionLlmLedger', '_npcFactionLlmPickLog', '_npcActionState']); // 派单流水看机器快慢，不是世界
const CLOCK = /^(?:at|ts|ms|token|startedAt|finishedAt|startMs|createdAt|scheduledAt|timestamp|sinceStartMs|totalMs|generatedAt|updatedAt|_campaignId|_timelineId)$|iming/;

// 编号里夹着的那八位是钟：假钟叫一次走一下，等模型时多看一眼少看一眼，编号就错开，不是世界不一样
const STAMP = new RegExp((1800000000000).toString(36).slice(0, 4) + '[0-9a-z]{4}', 'g');
const MEASURE = (k, x) => /(?:^h|H)ash$|Length$/.test(k) || k === 'chars' && typeof x === 'number'; // 照原文算出来的指纹、字数

function fill(c, text) {
  const G = c.GM, mine = G.facs.find((f) => f.isPlayer) || {}, ours = G.chars.filter((x) => !x.isPlayer && x.alive !== false && x.faction === mine.name && x.name.length >= 2);
  const far = ours.filter((x) => x.location && x.location !== G._capital);
  const who = { 甲: far[0] || ours[0], 乙: far[1] || ours[1], 丙: ours.find((x) => x.spouse) || ours[2], 丁: G.facs.find((f) => f !== mine) };
  return text.replace(/\{(.)\}/g, (_, k) => who[k].name);
}
/** 两局从同一处起跑：种子每一步重新定，谁多抽一次随机数也带不歪后面的 */
function still(c) {
  Object.assign(c.GM, { _campaignId: 'c-fixed', _timelineId: 't-fixed' });
  vm.runInContext(`(function(){
    function seed(i){ restoreRng({ seed: 'fixed', s: 12345 + i }); var s = 777 + i; Math.random = function(){ s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
    TM.Endturn.PipelineSteps.list.forEach(function(step, i){ var run = step.fn; step.fn = function(){ seed(i); return run.apply(this, arguments); }; });
    seed(99);
  })()`, c);
}
function flat(v, quoted, depth, seen) {
  if (typeof v === 'string') return quoted.some((q) => v.includes(q)) ? '〔照录原话〕' : v.replace(STAMP, '');
  if (!v || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
  if (seen.includes(v) || depth > 14) return '…';
  seen.push(v);
  const out = Array.isArray(v) ? v.map((x) => flat(x, quoted, depth + 1, seen)) : Object.fromEntries(Object.keys(v).filter((k) => !CLOCK.test(k) && !MEASURE(k, v[k])).map((k) => [k, flat(v[k], quoted, depth + 1, seen)]));
  seen.pop();
  return out;
}
/** 过完的世界：去掉照录的本子和计时，照录进别处的原话一律当成一样 */
function world(G, quoted) {
  const out = {};
  Object.keys(G).forEach((k) => { if (!BOOKS.has(k) && !CLOCK.test(k)) out[k] = flat(G[k], quoted, 0, []); });
  (out.facs || []).forEach((f) => { if (f && f.members) delete f.members.chars; }); // 就是 chars 里那些人，不重比
  return out;
}
const name = (x) => x && typeof x === 'object' ? x.id || x.name || x.key : '';
/** 逐项比。带编号、名字的行按编号、名字对；没有的（流水这类）按整行对，多出来、少了的各报一条 */
function diff(a, b, at, out) {
  at = at || ''; out = out || [];
  if (out.length > 2000 || Object.is(a, b)) return out;
  const box = (x) => x && typeof x === 'object', brief = (x) => String(JSON.stringify(x)).slice(0, 200);
  if (!box(a) || !box(b) || Array.isArray(a) !== Array.isArray(b)) { out.push(at + '：' + brief(a) + ' ≠ ' + brief(b)); return out; }
  if (Array.isArray(a)) {
    const ka = a.map(name), kb = b.map(name), unique = (k) => k.every(Boolean) && new Set(k).size === k.length;
    if (unique(ka) && unique(kb)) {
      ka.forEach((k, i) => { const n = kb.indexOf(k); if (n < 0) out.push(at + ' 少了 ' + brief(a[i])); else diff(a[i], b[n], at + '.' + k, out); });
      kb.forEach((k, i) => { if (!ka.includes(k)) out.push(at + ' 多了 ' + brief(b[i])); });
      return out;
    }
    if (a.length !== b.length || a.some((x) => box(x))) {
      const left = b.map((x) => JSON.stringify(x));
      a.forEach((x) => { const n = left.indexOf(JSON.stringify(x)); if (n < 0) out.push(at + ' 少了 ' + brief(x)); else left[n] = null; });
      b.forEach((x, i) => { if (left[i] !== null) out.push(at + ' 多了 ' + brief(x)); });
      return out;
    }
  }
  new Set(Object.keys(a).concat(Object.keys(b))).forEach((k) => diff(a[k], b[k], at ? at + '.' + k : k, out));
  return out;
}

module.exports = { ORDER, LOADED_PROSE, fill, still, world, diff };
