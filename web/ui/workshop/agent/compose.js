// 国师席的书写笺：权限三档、图片、世界类型——随话交给国师核心的几样东西，在这里算成 runAuthoringLoop 的 opts。
// 三档是「国师能动到哪一步」，不是三页：同一张笺，档位只定这一句话怎么跑、改完要不要你点头。
// 图片只随附上的那一句；文件、文件夹是案头资料，另有一处管（shelf.js）。

import { kTok } from './pulse.js';

export const PERMS = Object.freeze([
  Object.freeze({ id: 'plan', label: '问策', brief: '先拟计划，你批了才动', tip: '只看不动，先拟一份计划；你批了才动稿子。' }),
  Object.freeze({ id: 'review', label: '共审', brief: '先成折子，逐条取舍再落笔', tip: '改动先成折子，你逐条取舍再落笔。（默认）' }),
  Object.freeze({ id: 'auto', label: '放行', brief: '没带来新毛病就直接落笔', tip: '做完了、没带来新毛病，就直接落笔；照样一笔，Ctrl+Z 可撤回。' })
]);
export const permOf = (id) => PERMS.find((p) => p.id === id) || PERMS[1];
// Shift+Tab：问策 → 共审 → 放行 → 问策
export const nextPerm = (id) => PERMS[(PERMS.indexOf(permOf(id)) + 1) % PERMS.length].id;

// 想多深：照常（典章里设的；没设的，由模型自己定）、细想、快写。只管国师席上办的差，典章里的思考开关不动
export const DEPTHS = Object.freeze([
  Object.freeze({ id: '', label: '照常', key: 'zhao', brief: '照典章里设的；没设的随模型', tip: '照典章里设的来；没设过的，由模型自己拿主意。' }),
  Object.freeze({ id: 'deep', label: '细想', key: 'xi', brief: '先想透再动笔，慢些也贵些', tip: '先想透再动笔。大修、考据、牵动多处的活稳当些；慢，也费些。' }),
  Object.freeze({ id: 'quick', label: '快写', key: 'kuai', brief: '少想，提笔就写，又快又省', tip: '少想，提笔就写。润色、补格子这样的活，又快又省。' })
]);

// 世界类型：剧本上的 worldKind（国师核心与校验都认它）；没写的当史实
export const worldKindOf = (sc) => (sc && sc.worldKind === 'fictional' ? 'fictional' : 'historical');

const PICS = 4, HEAVY = 24 * 1024 * 1024;
export const isImage = (file) => /^image\//.test(String((file && file.type) || ''));
// 这张图收不收（笺上已有 n 张待发的）→ 不收的缘由，收得就是空的
export const refuse = (n, file) => (n >= PICS ? '图片一句最多附 ' + PICS + ' 张，「' + file.name + '」没附上' : file.size > HEAVY ? '「' + file.name + '」太大（超过 24MB），截小一点再附' : '');

// 交给 runAuthoringLoop 的几项：危险写入开关、世界类型、想多深、这一句的图片
export function composeOpts({ destructive = true, worldKind = 'historical', depth = '', images = [], win = null } = {}) {
  const opts = { allowDestructive: destructive !== false, worldKind: worldKind === 'fictional' ? 'fictional' : 'historical' };
  if (win) opts.maxTokens = budgetOf(win);
  if (depth) opts.depth = depth;
  const pics = images.map((i) => (typeof i === 'string' ? i : i && i.url)).filter((u) => /^data:image\//.test(String(u || ''))).slice(0, PICS);
  if (pics.length) opts.images = pics;
  return opts;
}

// 一段话至多用到多少 token，满了国师就把前情压成摘要。照例 26 万；模型装不下这么多的（win：adapter 的 windowOf），留出回话的，剩多少算多少。
// 再少就连国师的说明与工具也摆不开（tight），不往下减
const CEILING = 260000, SPARE = 16000, FLOOR = 64000;
export const budgetOf = (win) => Math.max(FLOOR, Math.min(CEILING, win.k * 1000 - SPARE));
export const tight = (win) => !!win && win.k * 1000 - SPARE < FLOOR;

// 上下文用量：{ used, budget } → 「12k / 200k」、百分比（不知上限时为 null）与圈旁的字（用了一点点的写「<1%」）
export function ctxMeter(used, budget) {
  if (!(used >= 0)) return null;
  const text = kTok(used) + (budget > 0 ? ' / ' + kTok(budget) : '');
  if (!(budget > 0)) return { text, pct: null, label: text };
  const raw = used * 100 / budget;
  const pct = Math.min(100, Math.round(raw));
  return { text, pct, label: raw > 0 && raw < 1 ? '<1%' : pct + '%' };
}
