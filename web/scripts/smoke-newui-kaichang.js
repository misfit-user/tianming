#!/usr/bin/env node
'use strict';
// 开场白（web/ui/screens/kaichang.js）与案上的笺（screens/anjian.js、kit/components/huaquan.js）：
// 头一句写大，长文照句子分开、一字不丢，竖写里没有洋数字，小传只留整句；笺上写正办的一步、勾办完了的几步，朱圈只往前画，办成了才合上。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installBrush, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-kaichang] FAIL ' + msg);
  passed++;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  installFakeDom();
  installBrush();
  globalThis.location = new URL('file:///game/index.html?ui=new');
  document.fonts.load = async () => [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-kaichang-'));
  try {
    const load = copyModules(dir, ['ui/screens/kaichang.js', 'ui/screens/anjian.js']);
    const { kaichang } = await load('ui/screens/kaichang.js');
    const { createAnjian, liang } = await load('ui/screens/anjian.js');
    const { huaquan } = await load('ui/kit/components/huaquan.js');
    const all = (n, tag) => n.children.flatMap((c) => [...(c.tagName === tag ? [c] : []), ...all(c, tag)]), text = (n) => n.textContent;
    const open = (o) => { const { el, ready } = kaichang(o); const at = (cls) => el.find((x) => x.has(cls)); return { el, ready, at, head: el.children.find((x) => x.tagName === 'H3'), wen: at('kc-wen').children.map(text) }; };

    // ———— 正文 ————
    const some = (n, end) => '某'.repeat(n) + end, cut = [some(30, '。'), some(60, '；'), some(50, '。'), '「' + some(20, '！') + '」'];
    let k = open({ opening: '甲子年三月十二日，' + cut.join('') });
    check(text(k.head) === '甲子年三月十二日' && k.wen.join('|') === cut.join('|'), '头一句写大；长文照句子分，句子太长照分号再分，引号不落到下一段：' + k.wen.map((t) => t.length));
    k = open({ opening: '  甲子年三月，兵起。\n\n' + some(120, '。') + '\n' + some(8, '。') });
    check(k.wen.length === 3 && k.wen[0] === '兵起。', '自己分了段的照它的段：' + k.wen.map((t) => t.length));
    k = open({ opening: '秋，有兵自北来。众皆惧。' });
    check(!k.head && k.wen.join() === '秋，有兵自北来。众皆惧。', '头一句太短，不拎出来写大，一字不少：' + k.wen);
    k = open({ opening: '大乱之后，1127年5月1日(改元)，从者12人。' });
    check(text(k.head) === '大亂之後' && k.wen.join() === '一一二七年五月一日（改元），从者十二人。', '竖写里没有洋数字、半边括号：' + k.wen);
    check(!open({}).wen.length, '没写开场白，也不出错');

    // ———— 人与事 ————
    const who = (bio) => open({ opening: '秋风起。', player: { name: '某甲（某王）', clean: '某甲', title: '节度使', bio, portrait: 'a.png' }, eyes: [{ ti: '北边告急·三镇兵饷' }, { ti: '储位未定' }] });
    k = who('幼聪慧。长而好学，尝');
    check(text(k.at('kc-ren').find((x) => x.tagName === 'H3')) === '节度使某甲' && all(k.at('kc-ren'), 'P').map(text).join() === '幼聪慧。', '小传截在半句上，只留整句：' + all(k.at('kc-ren'), 'P').map(text));
    check(all(k.el, 'LI').map((n) => n.children.map(text).join('／')).join('|') === '北邊告急／三镇兵饷|儲位未定', '眼前之事：题目刻大，缘由小写：' + all(k.el, 'LI').map((n) => n.children.map(text).join('／')));
    check(all(who('尝从军于河朔').el, 'P').some((n) => text(n) === '尝从军于河朔……') && !all(who('').at('kc-ren'), 'P').length, '一整句都凑不出来的，末了点明还有');
    await k.ready;
    check(!k.at('kc-xiang').has('wu') && k.at('yin').children.length === 1, '有像画像，印钤上了');
    k = open({ opening: '秋风起。' });
    check(!k.at('kc-ren') && k.at('kc-xiang').has('wu') && !all(k.el, 'IMG').length, '没有定下是谁，不留空名字、空画框');

    // ———— 朱圈 ————
    const q = huaquan(), inked = () => q.el.children.filter((s) => +s.style.opacity === 1).length, n = q.el.children.length;
    check(q.done === 1 && inked() === n, '等人点的时候圈是满的');
    q.clear();
    check(q.done === 0 && !inked(), '擦了');
    q.go([.5, 0]);
    q.go([.25, 0]);
    check(q.done === .5 && inked() === n / 2, '画过的不往回擦：' + q.done);
    q.go([1, 120]);
    check(q.done < 1, '余下的一段一段画');
    await wait(160);
    check(q.done === 1, '到时候画满');

    // ———— 笺 ————
    let pressed = 0;
    const jian = createAnjian(() => pressed++), page = () => jian.el.find((x) => x.has('aj-ye')).children.filter((x) => !x.has('qu')), lines = () => page()[0].children.map((x) => (x.tagName === 'P' ? x.children.map(text).join('、') : text(x)));
    jian.ask('入卷', liang('某法', '一句说明'));
    jian.ru.click();
    check(pressed === 1 && text(jian.ru) === '入卷' && lines()[0] === '某法' && jian.ru.getAttribute('aria-busy') === null, '大字点得动，右头说点了会怎样');
    jian.work();
    for (const [t, at] of [['检阅卷宗', .1], ['检阅卷宗', .2], ['', .25]]) jian.step(t, at);
    check(jian.ru.getAttribute('aria-busy') === 'true' && lines().join('|') === '检阅卷宗|', '正办的写大；同一步不写两遍，说不出名目的不写：' + lines().join('|'));
    for (const [t, at] of [['勘定州县', .3], ['清点府库', .4], ['编次名册', .5]]) jian.step(t, at);
    check(lines().join('|') === '编次名册|检阅卷宗、勘定州县、清点府库', '办完的打勾：' + lines().join('|'));
    jian.step('诸事就绪', .9);
    check(lines()[1] === '勘定州县、清点府库、编次名册', '只留最近办完的三步');
    jian.work();
    jian.step('检阅卷宗');
    check(lines().join('|') === '检阅卷宗|', '另起一件事，从头记');
    console.log(`[smoke-newui-kaichang] PASS ${passed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
