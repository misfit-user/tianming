// 剧本工坊 · 点名（纯逻辑）：一句话里写到的人、方、地、官、兵，哪几个是这一卷里有的，各在哪一处。
// 笺上写着的、国师说着的，认得出就画一道专名线；话交给国师时连去处一道交（calledNote）：不必再寻，同名的也不会认错。
import { register, seek } from './register.js';
import { posOf, relocate } from './align.js';
import { format } from './path.js';
import { fold } from '../../core/hanzi.js';

// 章、字段、特质的名字多是平常用的词（「人物」「规则」「勤政」），话里写到不算点名；要点它们，从「@」的单子里挑
const PLAIN = new Set(['章', '字段', '特质']);
// 写着「甲·乙」的，说半截也认（「唐·魏博镇」说「魏博镇」）。人名、家族的半截不认（「斐理伯·罗保」「顾氏·无锡·东林」）
const HALVES = new Set(['势力', '舆图', '区划', '城池', '官署', '官职', '兵马', '事件']);
const RANK = ['人物', '势力', '舆图', '区划', '官署', '官职', '兵马', '事件'];   // 一个名字好几处都有，先当它是哪一样
const TWINS = 4;     // 一类里同名的多过这么多（各部都有的「左侍郎」），单说名字分不清是哪一个，不认
const TOLD = 24;     // 一句话至多交代这么多个名字

const rank = (r) => { const i = RANK.indexOf(r.kind); return i < 0 ? RANK.length : i; };
const push = (map, k, v) => { const l = map.get(k); if (!l) map.set(k, [v]); else if (!l.includes(v)) l.push(v); };

// 一个条目怎么称呼：全名；去掉括注的（「萨尔浒之战(1619)」）；带书名号的那一截；「甲·乙」的半截
function formsOf(r) {
  const whole = r.text.trim(), bare = whole.replace(/\s*[（(][^（）()]*[）)]\s*/g, '').trim(), book = /《([^》]+)》/.exec(bare);
  const out = [whole, bare].concat(book ? [book[0], book[1]] : [], HALVES.has(r.kind) && /[·・]/.test(bare) ? bare.split(/\s*[·・]\s*/) : []);
  return [...new Set(out)].filter((t) => t.length > 1);
}

// 图上一块与绑着它的那条区划是一处：放在一起，{ text, kind, sub, rows }。两条同名时，小字用图上那条的（写着哪一道、哪一方）
function placesOf(rows) {
  const out = [], byTie = new Map();
  for (const r of rows) {
    const p = r.tie && byTie.get(r.tie);
    if (p) { p.rows.push(r); if (r.kind === '舆图' && r.text === p.text) Object.assign(p, faceOf(r)); continue; }
    const fresh = Object.assign(faceOf(r), { rows: [r] });
    out.push(fresh);
    if (r.tie) byTie.set(r.tie, fresh);
  }
  return out;
}
const isLand = (r) => r.kind === '舆图' || r.kind === '区划';
const faceOf = (r) => ({ text: r.text, kind: isLand(r) ? '地方' : r.kind, sub: r.kind === '舆图' ? r.sub.replace(/^州县 · /, '') : r.sub });

// 一卷的名册。find(话, 挑过的) → [{ at, text, places }]：从左到右，同一处开头的取最长的名字
export function nameBook(sc) {
  const rows = register(sc).filter((r) => r.segs), whole = new Map(), short = new Map(), ties = new Map(), heads = new Map(), known = new Map();
  for (const r of rows) {
    if (r.tie) push(ties, r.tie, r);
    if (PLAIN.has(r.kind)) continue;
    const forms = formsOf(r), full = r.text.trim();
    for (const f of forms) push(f === full ? whole : short, f, r);
  }
  // 半截、去了括注的，已是别的条目的全名，就归那一个
  for (const [f, l] of short) if (!whole.has(f)) whole.set(f, l);
  for (const [f, l] of whole) {
    const n = {};
    if (l.some((r) => (n[r.kind] = (n[r.kind] || 0) + 1) > TWINS)) continue;
    const low = fold(f);   // 拿繁体写的也认
    push(heads, low[0], [low, f]);
  }
  for (const l of heads.values()) l.sort((a, b) => b[0].length - a[0].length);
  // 图上那一块、绑着它的那条区划，名字不同也是一处：各处补全了，图上的在前
  const places = (list) => placesOf(list).map((p) => {
    for (const r of p.rows.slice()) for (const x of (r.tie && ties.get(r.tie)) || []) if (!p.rows.includes(x)) p.rows.push(x);
    p.rows.sort((a, b) => rank(a) - rank(b));
    return p;
  });
  const of = (name) => { if (!known.has(name)) known.set(name, places((whole.get(name) || []).slice().sort((a, b) => rank(a) - rank(b)))); return known.get(name); };

  function find(text, picks = []) {
    const s = String(text || ''), low = fold(s), out = [], own = [...new Set(picks.map((p) => p.text))].sort((a, b) => b.length - a.length);
    for (let i = 0; i < s.length;) {
      const mine = own.find((t) => s.startsWith(t, i)), [, name] = (heads.get(low[i]) || []).find(([t]) => low.startsWith(t, i)) || [];
      const hit = mine && mine.length >= (name || '').length ? mine : name;
      if (!hit) { i++; continue; }
      const chosen = hit === mine ? picks.filter((p) => p.text === hit) : [], told = chosen.filter((p) => p.apart && s.startsWith('（' + p.apart + '）', i + hit.length));
      const back = (told.length ? told : chosen).flatMap((p) => backTo(sc, p));
      const found = back.length ? back : name === hit ? of(hit) : [];
      if (found.length) out.push({ at: i, text: s.slice(i, i + hit.length), places: found });
      i += hit.length;
    }
    return out;
  }
  // 同类里还有同名的：小字里哪几个字分得开（「广西布政使司」「礼部」）；独一份的为空
  function apart(place) {
    const r = place.rows.find((x) => x.text === place.text) || place.rows[0], bits = (x) => x.sub.split(' · ').filter(Boolean);
    const alike = rows.filter((x) => x.kind === r.kind && x.text === r.text && !place.rows.includes(x)).map(bits);
    return (alike.length && bits(r).find((b) => alike.every((l) => !l.includes(b)))) || '';
  }
  return { rows, find, places, apart };
}

// 从「@」的单子里挑定的一处：记着它是谁，稿子前后增删过也认得回来。apart：名字后头括着的那几个字，同名的几处凭它分
export const pickOf = (sc, place, apart = '') => ({ text: place.text, apart, kind: place.kind, sub: place.sub, marks: place.rows.map((r) => ({ kind: r.kind, id: r.id, pos: posOf(sc, r.segs) })) });
function backTo(sc, pick) {
  const rows = pick.marks.map((m) => ({ kind: m.kind, id: m.id, segs: relocate(sc, m.pos), all: m.pos.segs.length })).filter((r) => r.segs.length === r.all);
  return rows.length ? [{ text: pick.text, kind: pick.kind, sub: pick.sub, rows }] : [];
}

// 「@」的单子：照写着的字寻 → [{ kind, places }]，一类一组，图上一块与它的区划并成一行。
// recent：近来看过的几处的路径，还没写字时列它们，再列打头的几位人物、几方势力
export function suggest(book, q, { recent = [], page = '' } = {}) {
  const pickable = (r) => !r.text.includes(' — ') && r.text;   // 「甲 — 乙」是两人的关系，不是名字
  if (!q) {
    const at = new Map(book.rows.map((r) => [format(r.segs), r]));
    const seen = book.places(recent.map((p) => at.get(p)).filter((r) => r && r.kind !== '字段' && pickable(r)));
    const told = new Set(seen.map((p) => p.text)), lead = (kind, n) => ({ kind, places: book.places(book.rows.filter((r) => r.kind === kind && !told.has(r.text)).slice(0, n)) });
    return [{ kind: '近来', places: seen }, lead('人物', 6), lead('势力', 4)].filter((g) => g.places.length);
  }
  const groups = new Map();
  for (const g of seek(book.rows, q, page)) for (const r of g.rows) if (pickable(r)) push(groups, isLand(r) ? '地方' : r.kind, r);
  return [...groups].map(([kind, rows]) => ({ kind, places: book.places(rows) }));
}

// 随话交给国师的一段：点到的各在哪一处。finds：find 寻得的；一个也没有就是空串
export function calledNote(finds) {
  const told = new Map();
  for (const f of finds) { const l = told.get(f.text) || []; told.set(f.text, l.concat(f.places.filter((p) => !l.some((x) => format(x.rows[0].segs) === format(p.rows[0].segs))))); }
  if (!told.size) return '';
  const where = (p) => p.rows.map((r) => (r.kind === '舆图' ? '舆图 ' : '') + format(r.segs) + (r.id ? '（id ' + r.id + '）' : '')).join('、');
  let vague = false;
  const lines = [...told].slice(0, TOLD).map(([name, places]) => {
    const alike = places.filter((p) => p.kind === places[0].kind);
    if (alike.length < 2) return '· ' + name + '：' + places.map((p) => p.kind + ' ' + where(p)).join('；');
    vague = true;
    return '· ' + name + '：' + alike[0].kind + '有 ' + alike.length + ' 处——' + alike.map((p) => (p.sub ? p.sub + '：' : '') + where(p)).join('；');
  });
  return '\n\n【话里点到的】就是草稿里这几处（路径照眼下的序号，前头增删过会挪动' + (vague ? '；一个名字有几处的，话里分不清是哪一处就先问' : '') + '）：\n' + lines.join('\n');
}
