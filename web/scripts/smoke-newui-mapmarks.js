#!/usr/bin/env node
// 新界面舆图上的旌（web/ui/screens/mapmarks.js）怎么挂：
// 杆脚先认治所，幡先挂右；右手压着地名、撞着先摆的幡就挂左，两边都不成才离开治所挪一格（hang）。
// 同处几面都摆得开；镜头一点点挪，不左右来回翻。又（11-29 让国名）盖住国名单字几成（nameCover）、让与复原的两道门槛（yieldStep）。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块），照仓里的相对位置摆；界面器物（kit）一载入就要 window，只留用得着的几样。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-mapmarks] FAIL ' + msg);
  passed++;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-mapmarks-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const f of ['screens/mapmarks.js', 'screens/mojian.js', 'kit/components/jing.js', 'core/dom.js', 'core/rand.js', 'core/numerals.js', 'scene/map/politics.js', 'scene/map/looks.js']) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      fs.copyFileSync(path.join(WEB, 'ui', f), path.join(dir, f));
    }
    fs.writeFileSync(path.join(dir, 'kit', 'index.js'), "export const tiao = () => {};\nexport { jing, menOn, tierOf } from './components/jing.js';\n");
    const { jingParts, hang, nameCover, yieldStep, YIELD_ON, YIELD_OFF } = await import(pathToFileURL(path.join(dir, 'screens', 'mapmarks.js')).href);
    const { menOn } = await import(pathToFileURL(path.join(dir, 'kit', 'components', 'jing.js')).href);

    // 幡上的兵数：竖着一格一字，只留两位，细数归签条
    const men = (n) => menOn(n).join('');
    check([35210, 176000, 2480, 820, 9960, 30000, 99700, 0].map(men).join('、') === '三万五、十八万、二千五、八百、一万、三万、十万、零', `幡上的兵数（得「${[35210, 176000, 2480, 820, 9960, 30000, 99700, 0].map(men).join('、')}」）`);

    // 一面中旌：杆脚在 (500, 300)，1600×900 的根字号、天下一档的远近比例
    const R = 900 / 1080 * 16, far = { rem: R, s: 0.72 }, wide = (b) => b[2] - b[0], tall = (b) => b[3] - b[1];
    const [pole, cloth] = jingParts(500, 300, { ...far, tier: 't2', men: 3 });
    check(pole[3] === 300 && pole[1] < cloth[1] && cloth[0] === 500 && cloth[3] < 300, '杆脚落在治所，枪头高过幡；幡在杆右、不拖到脚');
    const left = jingParts(500, 300, { ...far, tier: 't2', men: 3, side: -1 })[1];
    check(left[2] === 500 && Math.abs(wide(left) - wide(cloth)) < 1e-9, '挂在杆左的，左右对调');
    const of = (o) => jingParts(500, 300, { rem: R, s: 1, men: 3, ...o })[1];
    check(wide(of({ tier: 't3' })) > wide(of({ tier: 't2' })) && wide(of({ tier: 't2' })) > wide(of({ tier: 't1' })), '幡随三等由小到大');
    check(tall(of({ men: 4 })) > tall(of({ men: 3 })) && tall(of({ men: 0 })) > 12 && tall(of({ men: 0, mark: false })) === tall(of({ men: 0 })), '兵数多一行就长一截；没有字的也是一整幅，不缩成一道短杠');
    check(wide(of({ behind: 2 })) > wide(of({ behind: 1 })), '身后露旗影的连影一起算');

    // 挂法：空处挂右；右手有地名挂左；两边都有先摆的才挪开
    const size = { ...far, tier: 't2', men: 3 };
    const over = (p, q) => Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1]));
    const word = (b) => [b[0] + 1, b[1] + 6, b[2] - 1, b[1] + 6 + wide(b)];
    const plain = hang(500, 300, size, [], []);
    check(plain.side === 1 && plain.x === 500, '左右都空：杆脚在治所，幡挂右');
    const aside = hang(500, 300, size, [], [word(cloth)]);
    check(aside.side === -1 && aside.x === 500 && nameCover(aside.parts, [word(cloth)]) < 0.1, '右手压着一个字：换到左手，字露出来');
    const crowd = [];
    for (let i = 0; i < 4; i++) crowd.push(hang(500, 300, size, crowd.map((w) => w.parts[1]), []));
    check(crowd.slice(0, 2).every((w) => w.x === 500) && crowd.slice(2).every((w) => w.x !== 500), '同处四面旌：先摆的两面一左一右立在治所，后两面才挪开');
    check(crowd.every((w, i) => crowd.slice(i + 1).every((v) => over(w.parts[1], v.parts[1]) < 1e-6)), '同处四面旌：彼此都不盖住');

    // 镜头一点点挪：旌与地名一齐走，挂法不变；地名慢慢移过来时，只换一回边，不来回翻
    let was = 0, turns = 0;
    for (let i = 0; i < 4000; i++) {
      const x = 150 + i * 0.137, next = hang(x, 300, size, [], [[x - 9, 262, x + 9, 280]], was).way;
      if (i && next !== was) turns++;
      was = next;
    }
    check(turns === 0, `地名正骑在杆上、左右压得差不多：镜头怎么挪都不换边（换了 ${turns} 回）`);
    let steady = 0, naive = 0, a = 0, b = 0;
    for (let i = 0; i < 4000; i++) {
      const slide = i * 0.004 + 0.8 * Math.sin(i * 0.9), names = [[500 - 14 + slide, 262, 500 + 4 + slide, 280]];
      const keep = hang(500, 300, size, [], names, a).way, fresh = hang(500, 300, size, [], names, -1).way;
      if (i && keep !== a) steady++;
      if (i && fresh !== b) naive++;
      a = keep; b = fresh;
    }
    check(steady === 1 && naive > 10, `地名晃着移过来：只换 ${steady} 回边（不记上一帧的话换 ${naive} 回）`);

    // 让国名：盖住一个单字几成
    const under = [cloth[0], cloth[1], cloth[0] + 2 * wide(cloth), cloth[1] + 2 * wide(cloth)], cov = nameCover([pole, cloth], [under]);
    check(cov > 0.4 && cov < 0.75, `一个比幡宽一倍的字被幡盖住半边（${(cov * 100).toFixed(0)}%）`);
    check(nameCover([pole, cloth], [[900, 600, 940, 640]]) === 0 && nameCover([pole, cloth], []) === 0 && nameCover([pole, cloth], [[500, 262, 500, 280]]) === 0, '远处的字、没有字、零宽的框：不盖');
    check(nameCover([pole, cloth], [[900, 600, 940, 640], under]) === cov && nameCover([pole, cloth], [under, [900, 600, 940, 640]]) === cov, '几个字里取盖得最多的那个（先后不论）');
    // 两道门槛：过两成才让，退到一成二以下才复原；盖的成数在两成上下晃三分，只换一回
    check(!yieldStep(false, YIELD_ON - 0.01) && yieldStep(false, YIELD_ON) && yieldStep(true, YIELD_OFF + 0.01) && !yieldStep(true, YIELD_OFF - 0.01), '过两成才让，退到一成二以下才复原');
    let yielded = false, flips = 0;
    for (let i = 0; i < 2000; i++) { const next = yieldStep(yielded, YIELD_ON + 0.03 * Math.sin(i * 0.7)); if (next !== yielded) flips++; yielded = next; }
    check(flips === 1, `盖的成数在两成上下晃：让与不让只换 ${flips} 回`);
    console.log(`[smoke-newui-mapmarks] PASS ${passed} 项`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
