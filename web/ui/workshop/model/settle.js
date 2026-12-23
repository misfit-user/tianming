// 剧本工坊 · 定版。
// 一卷少则几百万字、多则几千万字，九成是舆图的坐标。底本、草稿、改动史、待取舍的折子要是各抄一整份，
// 国师每起一轮、每写一步，机器都得停下来等它抄。所以立一条规矩：
//   冻住的（Object.isFrozen）是定了版的，里里外外都不再变，几份稿子共用一份；
//   要写，先从根往下把路上各层各誊一份，写在誊出来的那份上，别的照旧共用。
// 谁忘了誊、就地去改，当场报错，不会悄悄串到别的稿子里。
// 内核的草稿（editor-authoring-agent.js 的 makeDraft(…, { shared: true })）守同一条规矩，两边各写各的，只认「冻没冻住」。

// 里里外外冻住，回它自己。冻过的不再往里走：一处小改之后重定一遍，只走新誊的那几层
export function settle(v) {
  if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return v;
  if (Array.isArray(v)) for (let i = 0; i < v.length; i++) settle(v[i]);
  else for (const k in v) settle(v[k]);
  return Object.freeze(v);
}

// 誊一层：底下的照旧共用
export const layer = (v) => (Array.isArray(v) ? v.slice() : Object.assign({}, v));

// 一份稿子眼下的样子：各区段就此定版，那份稿子往后再写，这里不跟着变。只抄根那一层，不费什么
export function snapshot(sc) {
  const out = {};
  for (const k of Object.keys(sc)) out[k] = settle(sc[k]);
  return out;
}
