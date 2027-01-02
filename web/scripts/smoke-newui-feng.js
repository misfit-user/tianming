#!/usr/bin/env node
'use strict';
// 案上的风（web/ui/screens/feng.js）：竹影两层一样的枝叶、一样的快慢；隔一阵来一口风，两层一道弯；
// 案面露着才落梅，落定的下一口风吹走；离了这张案不留钟点；动静调少了的、机器吃力的，影子在而不摇不落。钟拨着走，不真等。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installBrush, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-feng] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  installBrush();
  document.head.appendChild = (n) => document.head.append(n);
  globalThis.innerWidth = 1600;
  globalThis.innerHeight = 900;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-feng-'));
  const keep = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, performance: globalThis.performance };
  try {
    const load = copyModules(dir, ['ui/screens/feng.js']);
    const { createFeng, zhuying } = await load('ui/screens/feng.js'), { setSetting } = await load('ui/core/settings.js'), { resolveQuality } = await load('ui/core/quality.js');
    setSetting('quality', 'high');
    resolveQuality();

    // 一只拨得动的钟
    let now = 0, due = [];
    globalThis.performance = { now: () => now };
    globalThis.setTimeout = (fn, ms) => { const t = { fn, at: now + ms }; due.push(t); return t; };
    globalThis.clearTimeout = (t) => { due = due.filter((x) => x !== t); };
    const go = (ms) => { const end = now + ms; for (;;) { const t = due.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!t) break; due = due.filter((x) => x !== t); now = t.at; t.fn(); } now = end; };
    const moves = [], proto = Object.getPrototypeOf(document.body).constructor.prototype;
    let ended = [];
    proto.animate = function (frames, opt) { const a = { el: this, frames, opt }; a.finished = new Promise((r) => { ended.push(r); }); moves.push(a); return a; };

    // ———— 两层竹影 ————
    const a = zhuying('nong'), b = zhuying('dan');
    const beat = (l) => { const out = []; const walk = (n) => { if (n.tagName === 'IMG') out.push(['--s', '--d', '--a'].map((k) => n.style[k]).concat(n.style.left, n.style.top).join()); n.children.forEach(walk); }; walk(l.el); return out; };
    check(beat(a).length > 12 && beat(a).join('|') === beat(b).join('|') && new Set(beat(a)).size === beat(a).length, '两层一样的枝叶、一样的快慢，叶子各摇各的');

    // ———— 起风 ————
    const an = document.createElement('div');
    let bare = false;
    const feng = createFeng({ root: an, layers: [a, b], open: () => bare }), petals = () => an.children[0].children;
    feng.begin();
    feng.begin();
    check(due.length === 1, '起一回风只走一只钟');
    go(6000);
    const bent = moves.filter((m) => [...a.zhen, ...b.zhen].includes(m.el));
    const how = (n) => JSON.stringify(bent.filter((m) => m.el === n).map((m) => [m.frames, m.opt]));
    check(bent.length === a.zhen.length + b.zhen.length && a.zhen.every((n, i) => how(n) === how(b.zhen[i])), '来了一口风，两层的枝子一道弯、弯得一样');
    check(!petals().length, '画还铺着，瓣不往画上落');

    bare = true;
    go(25000);
    const first = [...petals()];
    check(first.length >= 1 && first.length <= 2, '案面露着，落下一两瓣');
    const home = moves.filter((m) => first.includes(m.el)).map((m) => m.frames.at(-1).transform.match(/-?[\d.]+/g).map(Number));
    check(home.every(([x, y]) => x > 0 && x < 1600 && (y < 90 || y > 800) && y > 0 && y < 900), '落在案边空处，不在当中的卷上：' + JSON.stringify(home));
    go(25000);
    check(first.every((p) => moves.filter((m) => m.el === p).length === 2), '落定了的，下一口风吹走');
    ended.forEach((r) => r());
    await new Promise((r) => setImmediate(r));
    check(first.every((p) => !petals().includes(p)), '吹出去的就撤了');

    // ———— 风停 ————
    feng.stop();
    check(!due.length && !petals().length, '离了这张案：不留钟点，也不留落瓣');
    moves.length = 0;
    document.documentElement.dataset.motion = 'less';
    feng.begin();
    go(60000);
    check(!moves.length, '动静调少了，不摇也不落');
    feng.stop();
    document.documentElement.dataset.motion = 'full';
    setSetting('quality', 'low');
    resolveQuality();
    due = [];
    feng.begin();
    go(60000);
    check(!moves.length && !due.length && a.el.has('jing') && b.el.has('jing'), '机器吃力：影子停着，也没有钟在走');
    console.log(`[smoke-newui-feng] PASS ${passed}`);
  } finally {
    Object.assign(globalThis, keep);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
