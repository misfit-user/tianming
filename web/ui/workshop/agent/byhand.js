// 国师席 · 作者亲手动过的几笔：国师上回看过稿子以后，作者自己写的、撤的、重做的。
// 下一句交办时说给它听——不说，它还当先前读到的是现值，容易照旧的写回去。国师落的笔不算，撤销它的另有话说。
const ROOM = 150;   // 一条附言至多两百字（内核截），前后各还有一句

export function createByHand() {
  let had = new Map();   // 笔的编号 → { label, undone }；写了又撤、撤了又重做的，两相抵销，不算动过
  return {
    follow(c) {
      const e = c.entry;
      if (!e || e.kind === 'guoshi') return;
      const was = had.get(e.id), undone = c.kind === 'undo';
      if (was && was.undone !== undone) had.delete(e.id);
      else had.set(e.id, { label: e.label, undone });
    },
    // 说给国师的那一句，新近的在前；没动过就是空的。说过就不再说。apart：国师手上那份草稿是先前起的，里头还没有这几笔
    tell(apart) {
      const all = [...had.values()].reverse().map((x) => (x.undone ? '撤回自己的' : '') + '「' + x.label + '」');
      had = new Map();
      if (!all.length) return '';
      let said = all[0], n = 1;
      while (n < all.length && said.length + all[n].length < ROOM) said += '、' + all[n++];
      return '作者亲手动过 ' + all.length + ' 处：' + said + (n < all.length ? '……' : '') + (apart ? '。你手上的草稿里还是旧的，这几处别动' : '');
    },
    reset() { had = new Map(); }
  };
}
