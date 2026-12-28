// 剧本工坊 · 竖着写的笺心：自右往左，一行排满往左起一行；写长了滚轮往左翻。Enter 呈上，Shift+Enter 换行。
// 开卷页的起稿笺（launch.js）、立意起稿右首那张笺（idea.js）同用；笺框是样式里的 .ws-jian.zong。
import { h } from '../../core/dom.js';

export function letterPad({ value, placeholder, label, fk = null, oninput = null, send }) {
  const pad = h('textarea', { maxlength: '2000', spellcheck: 'false', value, placeholder, 'aria-label': label, dataset: fk ? { fk } : null, oninput: () => oninput?.(pad.value),
    onwheel: (e) => { const was = pad.scrollLeft; pad.scrollLeft -= e.deltaY; if (pad.scrollLeft !== was) e.preventDefault(); },   // 翻到头了，滚轮还给整页
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } } });
  return pad;
}
