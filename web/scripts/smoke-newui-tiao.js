#!/usr/bin/env node
// 新界面签条（web/ui/kit/components/tiao.js）：挂签条的那个从页面上撤了，浏览器不会再报「移出」——指针底下换了别的，签条要收；还没到露面的时候就撤了的，不再露面。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-tiao] FAIL ' + msg);
  passed++;
}
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tiao-'));
  try {
    const { tiao, installTiao } = await copyModules(dir, ['ui/kit/components/tiao.js'])('ui/kit/components/tiao.js');
    const root = document.createElement('div'), row = document.createElement('p'), next = document.createElement('p');
    document.body.append(root);
    root.append(row, next);
    tiao(row, { text: '这一件的全文' });
    installTiao(root);
    const over = (target) => root.fire('pointerover', { target, clientX: 10, clientY: 10 });
    const slip = () => document.body.find((e) => e.has('q-tiao'));
    const shown = () => !!slip() && slip().has('on');

    over(row);
    await wait(420);
    check(shown() && slip().textContent === '这一件的全文', '悬停露面');
    row.remove();
    over(next);
    check(!shown(), '那一行撤了，指针底下换了别的：签条收');

    root.append(row);
    over(row);
    row.remove();
    await wait(420);
    check(!shown(), '还没露面就撤了：不再露面');

    // 一排钮：头一枚等一等才露；露过了，移到同一排的下一枚立刻接着露；换一排、或隔得久了，又从头等起；人像大笺不接着露
    const bar = document.createElement('nav'), other = document.createElement('nav');
    root.append(bar, other);
    const [a, b, c, card] = ['甲', '乙', '丙', '像'].map((name) => { const n = document.createElement('button'); (name === '丙' ? other : bar).append(n); tiao(n, name === '像' ? { node: document.createElement('figure') } : { title: name }); return n; });
    const leave = (from, to) => { root.fire('pointerout', { target: from, relatedTarget: to || null }); if (to) over(to); };
    over(a);
    check(!shown(), '头一枚不立刻露');
    await wait(420);
    check(shown() && slip().textContent === '甲', '等过了，头一枚露');
    leave(a, b);
    check(shown() && slip().textContent === '乙', '移到同一排的下一枚：立刻接着露');
    leave(b, c);
    check(!shown(), '换到另一排：从头等');
    await wait(420);
    check(shown() && slip().textContent === '丙', '另一排的等过了也露');
    leave(c);
    over(a);
    await wait(420);
    leave(a);
    await wait(450);
    over(b);
    check(!shown(), '收了好一会儿才移到下一枚：从头等');
    leave(b, card);
    await wait(420);
    check(shown() && slip().has('card'), '人像大笺露');
    leave(card, a);
    check(!shown(), '大笺之后不接着露');

    // 里头的一件自有说明，不说外头整组的；外头的说明撤空了，不冒一张空签
    const group = document.createElement('div'), inner = document.createElement('button'), gap = document.createElement('i');
    group.dataset.tiao = '整组的说明';
    gap.dataset.tiao = '';                       // 说明撤空了的一件，当它没有
    group.append(inner, gap);
    root.append(group);
    tiao(inner, { title: '这一支', text: '这一支的说明' });
    leave(card);
    over(inner);
    await wait(420);
    check(shown() && slip().textContent === '这一支这一支的说明', '指着里头那一件：说它自己的');
    leave(inner);
    over(gap);
    await wait(420);
    check(shown() && slip().textContent === '整组的说明', '指着组里的空处：说整组的');
    leave(gap);
    group.dataset.tiao = '';
    over(gap);
    await wait(420);
    check(!shown(), '整组的说明撤空了：不露');

    // 摆在哪儿：小件让到下沿之外，屏底的翻到上沿之外，都不盖住那一件；高的一大块照旧跟着指针
    const box = (top, height) => () => ({ left: 100, top, width: 48, height, right: 148, bottom: top + height });
    Object.assign(window, { innerWidth: 1000, innerHeight: 800 });
    slip().getBoundingClientRect = () => ({ width: 200, height: 60 });
    const at = async (rect, x, y) => { leave(inner); inner.getBoundingClientRect = rect; root.fire('pointerover', { target: inner, clientX: x, clientY: y }); await wait(420); return [parseFloat(slip().style.left), parseFloat(slip().style.top)]; };
    let [x, y] = await at(box(300, 48), 120, 310);
    check(y >= 348 && x > 120, '小件：签条在它下沿之外：' + y);
    [x, y] = await at(box(740, 48), 120, 760);
    check(y + 60 <= 740, '贴着屏底的小件：翻到它上沿之外：' + y);
    [x, y] = await at(box(100, 500), 120, 200);
    check(y > 200 && y < 240, '高的一大块：跟着指针：' + y);
    console.log('[smoke-newui-tiao] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
