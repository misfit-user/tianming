// 剧本工坊 · 分页：库里一页一页地存。
// 一卷几千万字，改一个字也整卷重写，界面要停几秒，硬盘要写上百兆。定了版的几层（settle.js）认得出换没换，所以：
// 大块拆开，接连的几项装一页，一页不过几十万字；目录记着哪几项在哪一页。
// 再存时，一页里的几项要是一项没换，就还用那一页，换过的才另写。读回来也是一页一页，界面不必等。
// 目录的一节是 { k: 键名（列没有）, l: 各段 }；一段或是 [页号, 几项]，或是拆开的一大块自己的目录。
import { settle } from './settle.js';

const PAGE = 400000;   // 一页约这么些字；一项就超过的，拆开来装
const boxed = (v) => v !== null && typeof v === 'object';

// 约有几个字。数过了 room 就不再数
function weigh(v, room) {
  if (typeof v === 'string') return v.length + 2;
  if (!boxed(v)) return 6;
  let n = 2;
  if (Array.isArray(v)) for (let i = 0; i < v.length && n <= room; i++) n += weigh(v[i], room - n) + 1;
  else for (const k in v) { if (n > room) break; n += k.length + 4 + weigh(v[k], room - n); }
  return n;
}

// 装订：v 的各项装成页，put(一页的 JSON) 回页号。last 是上回装成的样子（没有就全装）。
// 装成的一节：{ keys, segs: 各段 { items: 接连的几项, page | node } }
export async function bind(v, last, put) {
  // 装过的各段按打头的那一项记着：一页的几项挪到了别处（列里挪了一位、舆图的另一份），也认得出是那一页
  const heads = new Map();
  const note = (s) => { const k = s.items[0]; if (heads.has(k)) heads.get(k).push(s); else heads.set(k, [s]); };
  (function known(node) { for (const s of node.segs) { note(s); if (s.node) known(s.node); } })(last || { segs: [] });

  return (async function sew(v) {
    // 没有值的键不算：写成 JSON 也没有它
    const keys = Array.isArray(v) ? null : Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function');
    const vals = keys ? keys.map((k) => v[k]) : v, segs = [];
    // 装过的哪一段，正是从第 i 项起的这几项
    const same = (i) => (heads.get(vals[i]) || []).find((s) => i + s.items.length <= vals.length && s.items.every((x, k) => vals[i + k] === x));
    const add = (s) => { segs.push(s); note(s); };
    let run = 0, room = PAGE;   // 正攒着的一页：几项了、还装得下多少
    const cut = async (i) => {
      const items = vals.slice(i - run, i);
      if (run) add({ items, page: await put(JSON.stringify(items)) });
      run = 0; room = PAGE;
    };
    for (let i = 0; i < vals.length;) {
      const s = same(i);
      if (s) { await cut(i); segs.push(s); i += s.items.length; continue; }
      const w = weigh(vals[i], PAGE);
      if (w > room) await cut(i);
      if (w > PAGE && boxed(vals[i])) { add({ items: [vals[i]], node: await sew(vals[i]) }); i++; continue; }
      run++; room -= w; i++;
    }
    await cut(vals.length);
    return { keys, segs };
  })(v);
}

// 装成的样子 → 存进库里的目录
export const contents = (node) => Object.assign(node.keys ? { k: node.keys } : {}, { l: node.segs.map((s) => (s.node ? contents(s.node) : [s.page, s.items.length])) });
// 一份目录用到的页号
export const pagesIn = (toc) => toc.l.flatMap((s) => (Array.isArray(s) ? [s[0]] : pagesIn(s)));

// 照目录读回来，get(页号) 回那一页的各项；几页并着读，读到一页定版一页。whole 是读成的那一块
export async function unbind(toc, get) {
  const got = new Map(), made = new Map();
  await Promise.all([...new Set(pagesIn(toc))].map(async (p) => { const list = await get(p); if (Array.isArray(list)) list.forEach(settle); got.set(p, list); }));
  const join = (t) => {
    const segs = t.l.map((s) => {
      if (!Array.isArray(s)) {
        // 目录一样的两节（舆图的两份）读成同一块
        const sign = JSON.stringify(s), node = made.get(sign) || join(s);
        made.set(sign, node);
        return { items: [node.whole], node };
      }
      const items = got.get(s[0]);
      if (!Array.isArray(items) || items.length !== s[1]) throw new Error('这一卷存得不全，少了一页');
      return { items, page: s[0] };
    });
    const vals = [].concat(...segs.map((s) => s.items));
    let whole = vals;
    if (t.k) { whole = {}; t.k.forEach((k, i) => { whole[k] = vals[i]; }); }
    return { keys: t.k || null, segs, whole: Object.freeze(whole) };
  };
  return join(toc);
}
