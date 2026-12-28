// 国师席 · 写得多快、用了多少。国师边写席上边收：一截截字估着合几个 token，看得出眼下快慢；这一问写完，服务商报了实数就按实数说，往后的估数也照它校。
// 等头一个字的工夫不算在快慢里，另记着。没报的不编：估的一律带「约」，没报过的用量、缓存，席上不提。
const HAN = /[㐀-鿿豈-﫿　-〿＀-￯]/g;
// 几个字合几个 token：汉字、全角的一个约 .8，字母、数字、引号括号约三个合一个。各家不一，报过实数就校准了
export const guess = (s) => { const han = (s.match(HAN) || []).length; return han * .8 + (s.length - han) * .3; };

const NEAR = 5000;     // 眼下的快慢：看近来五秒
const LULL = 3000;     // 三秒没来字，就不算正写着：等着
const LEAST = 800;     // 看了不到这么久的，不作数

// → { begin(模型名)（一轮起头）, hear(ev)（provider 旁听到的，见 onDelta）, told(用量)（服务商报的这一问的实数）, read() → 眼下怎样 | null（还看不出） }
//   眼下怎样：{ tps 每秒几个, about 估的, live 正写着（不然是这一轮的平均）, wait 平均等头一个字几毫秒, idle 问出去了没开口、或写到一半停了，已等了几毫秒 }，说不上的不列
export function createPulse(now = () => performance.now()) {
  let who = null, est = 0, out = 0;       // 这个模型：估过的、与之相当的实数，一共各多少
  let ask = null;                         // 这一问：{ at 几时问的, from、to 头一截与末一截几时到的, n 几截, head 头一截、sum 一共估得多少, told 实数, marks 近来各截到时已有多少 }
  let turn = { ms: 0, tok: 0, sure: true, wait: 0, asks: 0 };   // 这一轮写完了的几问
  const scale = () => (est ? out / est : 1);

  function close() {
    const a = ask;
    ask = null;
    if (!a || !a.n) return;
    turn.wait += a.from - a.at;
    turn.asks++;
    if (a.to - a.from < 50) return;       // 一口气到齐的，看不出快慢
    turn.ms += a.to - a.from;
    turn.tok += (a.told || a.sum * scale()) * (a.sum - a.head) / a.sum;   // 头一截是等着的工夫里写的，不算
    turn.sure = turn.sure && a.told > 0;
  }
  return {
    begin(model) {
      if (model !== who) { who = model; est = out = 0; }
      ask = null;
      turn = { ms: 0, tok: 0, sure: true, wait: 0, asks: 0 };
    },
    hear(ev) {
      const t = now();
      if (ev.kind === 'reset') { ask = { at: t, from: 0, to: 0, n: 0, head: 0, sum: 0, told: 0, marks: [] }; return; }   // 问出去了（重取的，前半截作废）
      if (ev.kind === 'done') { close(); return; }
      const s = ev.text || (ev.kind === 'tool' && ev.name) || '';
      if (!s || !ask) return;
      const k = guess(s);
      if (!ask.n++) { ask.from = t; ask.head = k; }
      ask.sum += k;
      ask.to = t;
      ask.marks.push([t, ask.sum]);
      while (ask.marks.length > 2 && t - ask.marks[1][0] > NEAR) ask.marks.shift();
    },
    // 实数不到估数一半、或多出一倍去的（想的那些没给看、中转记错了账），不拿来算快慢
    told(u) {
      const n = u && u.outputTokens;
      if (!ask || !(n > ask.sum / 2 && n < ask.sum * 2)) return;
      ask.told = n;
      est += ask.sum;
      out += n;
    },
    read() {
      const t = now(), idle = ask ? t - (ask.n ? ask.to : ask.at) : 0, on = turn.asks ? { wait: turn.wait / turn.asks } : ask && ask.n ? { wait: ask.from - ask.at } : {};
      if (idle >= LULL) on.idle = idle;
      else if (ask && ask.n > 1 && t - ask.marks[0][0] >= LEAST) return { ...on, tps: (ask.sum - ask.marks[0][1]) * scale() * 1000 / (t - ask.marks[0][0]), about: true, live: true };
      if (turn.ms >= LEAST) return { ...on, tps: turn.tok * 1000 / turn.ms, about: !turn.sure };
      return on.idle ? on : null;
    }
  };
}

// ———— 用量 ————
// 一问问加起来：{ sent 送去（连走缓存的）, back 回来, hit 走了缓存的, of 报了缓存的那几问一共送去多少, mum 没报用量的有几问 }
const num = (v) => (v > 0 ? v : 0);
export function tallied(sum, u) {
  const s = { sent: 0, back: 0, hit: 0, of: 0, mum: 0, ...sum };
  if (!u) return { ...s, mum: s.mum + 1 };
  const read = num(u.cacheReadTokens), write = num(u.cacheWriteTokens), said = u.cacheReadTokens !== undefined || u.cacheWriteTokens !== undefined;
  const sent = u.inputIncludesCache ? Math.max(num(u.inputTokens), read) : num(u.inputTokens) + read + write;
  return { sent: s.sent + sent, back: s.back + num(u.outputTokens), hit: s.hit + read, of: s.of + (said ? sent : 0), mum: s.mum };
}
export const kTok = (n) => (n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? Math.round(n / 100) / 10 + 'k' : String(Math.max(0, Math.round(n || 0))));
export const hitOf = (c) => (c && c.of ? Math.round(c.hit * 100 / c.of) + '%' : '');
export const speedOf = (sp) => (sp ? (sp.about ? '约 ' : '') + (sp.tps < 10 ? Math.max(.1, sp.tps).toFixed(1) : Math.round(sp.tps)) : '');
export const perSec = (sp) => (sp ? '每秒' + (sp.about ? '' : ' ') + speedOf(sp) : '');
// 一轮用了多少，说成一句
export function costLine(c) {
  if (!c) return '';
  const hit = hitOf(c), sp = perSec(c.speed);
  return [c.sent ? '送去 ' + kTok(c.sent) + ' token' + (hit ? '（缓存 ' + hit + '）' : '') : '', c.back ? '回来 ' + kTok(c.back) + (c.sent ? '' : ' token') : '', sp && sp + (c.sent || c.back ? '' : ' token')].filter(Boolean).join('，');
}
