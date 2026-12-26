// 国师席的书写笺：权限三档、附件、世界类型——随话交给国师核心的几样东西，在这里算成 runAuthoringLoop 的 opts。
// 三档是「国师能动到哪一步」，不是三页：同一张笺，档位只定这一句话怎么跑、改完要不要你点头。
// 附件：文本资料随这段对话附着（新附的把开头一段写进话里，全文由国师用 readAttachment 分段读）；图片只随附上的那一句。

import { kTok } from './pulse.js';

export const PERMS = Object.freeze([
  Object.freeze({ id: 'plan', label: '问策', brief: '先拟计划，你批了才动', tip: '只看不动，先拟一份计划；你批了才动稿子。' }),
  Object.freeze({ id: 'review', label: '共审', brief: '先成折子，逐条取舍再落笔', tip: '改动先成折子，你逐条取舍再落笔。（默认）' }),
  Object.freeze({ id: 'auto', label: '放行', brief: '没带来新毛病就直接落笔', tip: '做完了、没带来新毛病，就直接落笔；照样一笔，Ctrl+Z 可撤回。' })
]);
export const permOf = (id) => PERMS.find((p) => p.id === id) || PERMS[1];
// Shift+Tab：问策 → 共审 → 放行 → 问策
export const nextPerm = (id) => PERMS[(PERMS.indexOf(permOf(id)) + 1) % PERMS.length].id;

// 世界类型：剧本上的 worldKind（国师核心与校验都认它）；没写的当史实
export const worldKindOf = (sc) => (sc && sc.worldKind === 'fictional' ? 'fictional' : 'historical');

export const ATT = Object.freeze({ maxImages: 4, maxImageBytes: 24 * 1024 * 1024, maxFiles: 4, maxTextBytes: 32 * 1024 * 1024, inlineChars: 8000 });
const TEXT_RE = /\.(txt|md|markdown|json|jsonl|ndjson|csv|tsv|ya?ml|xml|html?|log|ini)$/i;

// 认得的附件：图片、文本；别的不收
export function kindOf(file) {
  if (!file) return null;
  const type = String(file.type || '');
  if (/^image\//.test(type)) return 'image';
  if (TEXT_RE.test(String(file.name || '')) || /^text\//.test(type) || type === 'application/json') return 'text';
  return null;
}

// 收不收这一份：att 是笺上待发的 { files, images }，carry 是这段对话里已附过的文本
// 回 { ok: true, kind } 或 { ok: false, why }（why 直接摆在状态行）
export function admit(att, carry, file) {
  const kind = kindOf(file);
  const name = String((file && file.name) || '');
  if (!kind) return { ok: false, why: '「' + name + '」不是图片或文本，国师读不了' };
  if (kind === 'image') {
    if (att.images.length >= ATT.maxImages) return { ok: false, why: '图片一句最多附 ' + ATT.maxImages + ' 张，「' + name + '」没附上' };
    if (file.size > ATT.maxImageBytes) return { ok: false, why: '「' + name + '」太大（超过 24MB），截小一点再附' };
    return { ok: true, kind };
  }
  const names = new Set(att.files.map((f) => f.name).concat(carry.map((f) => f.name)));
  if (names.has(name)) return { ok: false, why: '已经附过同名的「' + name + '」' };
  if (att.files.length >= ATT.maxFiles) return { ok: false, why: '文本资料一句最多附 ' + ATT.maxFiles + ' 份，「' + name + '」没附上' };
  if (file.size > ATT.maxTextBytes) return { ok: false, why: '「' + name + '」太大（超过 32MB）' };
  return { ok: true, kind };
}

// 这一句的话：新附的（fresh）把开头一段跟在话后，全文另交国师分段读；
// 先前附过、这段对话里国师还没见过名目的（known）只报名目
const okFile = (f) => f && f.name && typeof f.text === 'string';
export function withAttachments(text, fresh, known) {
  const files = (fresh || []).filter(okFile);
  const named = (known || []).filter(okFile);
  if (!files.length && !named.length) return text;
  const parts = files.map((f) => {
    const head = f.text.slice(0, ATT.inlineChars);
    const rest = f.text.length > head.length
      ? '\n（后面还有 ' + (f.text.length - head.length) + ' 字：用 readAttachment(name="' + f.name + '", offset=' + head.length + ') 接着读，或 searchAttachment 查找）'
      : '';
    return '【附件 · ' + f.name + ' · 共 ' + f.text.length + ' 字】\n' + head + rest;
  });
  if (files.length) parts.push('（以上是我附上的参考资料；要照它改，读完要用的部分再动手。）');
  if (named.length) parts.push('【先前附过的资料】' + named.map((f) => f.name + '（' + f.text.length + ' 字）').join('、') + '\n（要用就按名字 readAttachment 分段读，或 searchAttachment 查找）');
  return text + '\n\n' + parts.join('\n\n');
}

// 交给 runAuthoringLoop 的几项：危险写入开关、世界类型、这段对话的全部文本附件、这一句的图片
export function composeOpts({ destructive = true, worldKind = 'historical', files = [], images = [], win = null } = {}) {
  const opts = { allowDestructive: destructive !== false, worldKind: worldKind === 'fictional' ? 'fictional' : 'historical' };
  if (win) opts.maxTokens = budgetOf(win);
  const docs = files.filter((f) => f && f.name && typeof f.text === 'string').map((f) => ({ name: String(f.name), text: f.text }));
  if (docs.length) opts.attachments = docs;
  const pics = images.map((i) => (typeof i === 'string' ? i : i && i.url)).filter((u) => /^data:image\//.test(String(u || ''))).slice(0, ATT.maxImages);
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
