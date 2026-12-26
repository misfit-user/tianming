// 剧本工坊 · 走过的路：看过哪几处，可退回、可再往前；检索框空着时列近来看过的几处。
// 一处：{ go（navigate 认的去处）, label（人话）, item（那一条本身，前面增删过了也认得出它挪到第几）}。
// 停在原处打字、重画，不重记；退回以后另走一处，前头那一段就断了。
const MAX = 60;
const markOf = (p) => JSON.stringify(p.go);

export function createTrail() {
  let list = [], at = -1;
  return {
    // moved：这回是退、进过来的，只把眼下这一处对上，不断前头
    visit(place, { moved = false } = {}) {
      if (at >= 0 && (moved || markOf(list[at]) === markOf(place))) { list[at] = place; return; }
      list = list.slice(Math.max(0, at + 2 - MAX), at + 1);
      list.push(place);
      at = list.length - 1;
    },
    peek: (step) => list[at + step] || null,
    step(by) { if (!list[at + by]) return null; at += by; return list[at]; },
    // 近来看过的几处：新的在前，同一处只列一回，眼下这一处不列
    recent(n) {
      const seen = new Set(at >= 0 ? [markOf(list[at])] : []);
      const out = [];
      for (let i = list.length - 1; i >= 0 && out.length < n; i--) {
        const m = markOf(list[i]);
        if (!seen.has(m)) { seen.add(m); out.push(list[i]); }
      }
      return out;
    }
  };
}
