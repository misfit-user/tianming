'use strict';
// 行军线的墨箭（web/ui/screens/mojian.js）：由细而粗、头上撇开；图平移时形不变；受阻的收在横杠上；太短的不画
const fs = require('fs'), os = require('os'), path = require('path');
const { copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
const check = (cond, msg) => { if (!cond) throw new Error('FAIL ' + msg); passed++; };
// path 的 d → 各段里的点
const parts = (d) => d.split('M').filter(Boolean).map((s) => (s.match(/-?[\d.]+,-?[\d.]+/g) || []).map((t) => t.split(',').map(Number)));
const area = (p) => Math.abs(p.reduce((t, a, i) => { const b = p[(i + 1) % p.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-mojian-'));
  try {
    const { walk, stroke } = await copyModules(dir, ['ui/screens/mojian.js'])('ui/screens/mojian.js');
    // 某一段路（x 从 a 到 b）上墨的宽
    const wide = (ink, a, b) => { const ys = parts(ink)[0].filter((p) => p[0] >= a && p[0] <= b).map((p) => p[1]); return Math.max(...ys) - Math.min(...ys); };

    // 走法：两点直、弧往左手偏；多点的过各段中点，不在中间那块治所上折角
    const line = walk([[0, 0], [300, 0]], false);
    check(line[0].join() === '0,0' && line[line.length - 1].join() === '300,0' && line.every((p) => p[1] === 0), '两点：一条直路');
    const bow = walk([[0, 0], [300, 0]], true);
    check(bow.every((p) => p[1] >= 0) && Math.max(...bow.map((p) => p[1])) > 20, '旧令：往左手弯');
    const road = walk([[0, 0], [100, 100], [200, 0], [300, 100]], false);
    const near = (q) => Math.min(...road.map((p) => Math.hypot(p[0] - q[0], p[1] - q[1])));
    check(near([150, 50]) < 1 && near([250, 50]) < 1 && near([100, 100]) > 15 && road[road.length - 1].join() === '300,100', '沿路：过两块的交界，不在治所上折角');

    // 形：头是最宽处，笔身由细而粗，尖停在治所跟前
    const one = stroke(line, { u: 16, seed: 'a' });
    const tip = Math.max(...parts(one.ink)[0].map((p) => p[0]));
    check(tip > 290 && tip < 300, '箭尖停在治所跟前，不压上去：' + tip);
    check(wide(one.ink, 200, 270) > wide(one.ink, 60, 120) * 1.2, '笔身由细而粗');
    check(wide(one.ink, 270, 300) > wide(one.ink, 200, 262) * 1.8, '头上撇开');
    check(parts(one.ink).length === 3 && parts(one.ink).slice(1).every((p) => p.every((q) => q[0] < 120)), '起笔处两丝飞白');
    const way = parts(one.way)[0];
    check(way.every((p, i) => !i || p[0] > way[i - 1][0]) && way[way.length - 1][0] < tip - 10, '人马沿笔心走，走到箭头跟前');

    // 图怎么移，形不变（手抖按路上的成数取）；换一支军，抖得两样
    const moved = stroke(line.map(([x, y]) => [x + 137, y - 52]), { u: 16, seed: 'a' });
    const A = parts(one.ink).flat(), B = parts(moved.ink).flat();
    check(A.length === B.length && A.every((p, i) => Math.abs(B[i][0] - p[0] - 137) < 0.11 && Math.abs(B[i][1] - p[1] + 52) < 0.11), '平移以后还是这一笔');
    check(stroke(line, { u: 16, seed: 'b' }).ink !== one.ink, '两支军的笔不一样');

    // 受阻：不撇箭头，收在一道横杠上
    const halt = stroke(line, { u: 16, seed: 'a', stop: true });
    const end = parts(halt.ink)[0].filter((p) => p[0] > 290);
    check(end.length >= 6 && Math.max(...end.map((p) => p[1])) - Math.min(...end.map((p) => p[1])) > 18 && wide(halt.ink, 255, 288) < 12, '受阻：线头一道横杠，前头没有箭头');

    // 短路：箭头缩着画，墨不比长的多；短得只剩旌脚那点地方的不画
    const near2 = stroke(walk([[0, 0], [40, 0]], false), { u: 16, seed: 'a' });
    check(near2.ink && area(parts(near2.ink)[0]) < area(parts(one.ink)[0]) / 4, '短路：整笔缩小');
    check(stroke(walk([[0, 0], [20, 0]], false), { u: 16, seed: 'a' }).ink === '', '太短：不画');
    check(!/NaN/.test(stroke(walk([[5, 5], [5, 5]], true), { u: 16 }).ink + stroke(walk([[5, 5], [5, 5], [80, 5]], false), { u: 16 }).ink), '两点重合也不出错');
    console.log(`[smoke-newui-mojian] PASS ${passed} 项`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error('[smoke-newui-mojian]', e.message); process.exit(1); });
