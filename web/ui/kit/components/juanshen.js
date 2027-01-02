// 卷身：手卷合着的样子——锦做的包首（染色 --se、纹样 --jin），贴一方题签、系一道丝带；卷着走的时候露的是纸背（.bei）。
// 放进一个钮里用（button.q-shen，--c 合着多粗、--r 卷着走时多粗）；何时露锦、何时露纸背，由用的地方调 .jin 的浓淡。样子在 kit/juanshen.css
import { h } from '../../core/dom.js';
import { hant } from '../../core/hant.js';

const tou = () => [h('i.tou'), h('i.tou')];

// 只露纸背的一截（展着的卷，两头都是它）。mark：画在纸背上的记号（没有就不给）
export const zhibei = (mark) => h('span.bei', tou(), mark);
// big、small：题签上的一大行、一小行
export const juanshen = (big, small, mark) => [
  zhibei(mark),
  h('span.jin', tou(), h('i.gan'), h('span.qian', h('b', hant(big)), small ? h('small', hant(small)) : null), h('i.dai'))
];
