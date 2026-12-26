// 剧本工坊 · 内核的人物字段规格。字段说人话（ui/workshop/model/help.js）的人物一类照这里给的提示、选项与取值范围：
// 内核 tm-char-full-schema.js 的 CharFullSchema.SCHEMA——游戏里人物编辑与 AI 都认的同一份。
// 游戏页里内核早已装上；开发页按需装这一支脚本（它只定义 CharFullSchema，载入时不碰 GM/P）。
const w = window;
const WEB = new URL('../../', import.meta.url);
const S = () => (w.CharFullSchema && Array.isArray(w.CharFullSchema.SCHEMA) ? w.CharFullSchema.SCHEMA : null);

function inject(file) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL(file, WEB).href;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('人物字段规格的脚本没载入：' + file));
    document.head.append(s);
  });
}

let ready = null;
export function ensure() {
  if (S()) return Promise.resolve(true);
  if (!ready) {
    ready = inject('tm-char-full-schema.js')
      .then(() => { if (!S()) throw new Error('人物字段规格没载入'); return true; })
      .catch((err) => { ready = null; throw err; });
  }
  return ready;
}
export const loaded = () => !!S();

// 照抄成工坊自己的形：{ key, label, hint, options:[[值, 名]], min, max }；没载入给空列
let cache = null, cacheOf = null;
export function characterFields() {
  const list = S();
  if (!list) return [];
  if (cacheOf === list) return cache;
  cache = Object.freeze(list.filter((f) => f && typeof f.key === 'string').map((f) => Object.freeze({
    key: f.key,
    label: typeof f.label === 'string' ? f.label : '',
    hint: typeof f.hint === 'string' ? f.hint : '',
    options: Array.isArray(f.options) ? Object.freeze(f.options.filter((o) => o && typeof o.v === 'string').map((o) => Object.freeze([o.v, typeof o.l === 'string' ? o.l : o.v]))) : null,
    min: Number.isFinite(f.min) ? f.min : null,
    max: Number.isFinite(f.max) ? f.max : null
  })));
  cacheOf = list;
  return cache;
}
