// 剧本工坊 · 竖排的一行：里头的阿拉伯数字不倒下来——一两位的横着并成一格，再长的一个个立着。
import { h } from '../../core/dom.js';

export const upright = (text) => String(text == null ? '' : text).split(/(\d+)/).map((s, i) => (i % 2 ? h(s.length > 2 ? 'span.ws-upr' : 'span.ws-tcy', s) : s)).filter((x) => x !== '');
