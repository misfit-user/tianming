// 剧本工坊的展卷（kit 的 juan）。卷挂在工作台外头，工作台的样式够不着：记一笔 .ws-juan，键盘焦点、选字、减少动效都凭它（workshop.css）；
// 一问一答的小卷（内容是 .ws-form 的）再记 .ask，卷脚当先那枚牙牌朱底。
// 不用「卷里有没有 .ws- 开头的东西」来认：那样写，页上随便改一个类名，浏览器都要把整页的样式重算一遍
import { juan } from '../../kit/index.js';

export function unroll(o) {
  const j = juan(o);
  j.el.classList.add('ws-juan');
  if (o.content.classList.contains('ws-form')) j.el.classList.add('ask');
  return j;
}
