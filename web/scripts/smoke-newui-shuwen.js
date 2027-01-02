'use strict';
// 竖排的长文（web/ui/kit/components/shuwen.js）：数目写成汉字（年份逐位、带量词的照数），引号用「」，括注写成双行小注。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

const check = (cond, msg) => { if (!cond) throw new Error('[smoke-newui-shuwen] FAIL ' + msg); };

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shuwen-'));
  try {
    const { shuwen, shuzi } = await copyModules(dir, ['ui/kit/components/shuwen.js'])('ui/kit/components/shuwen.js');
    const text = (n) => (typeof n === 'string' ? n : n.children.length ? n.children.map(text).join('') : n.textContent);
    // 小注写成〔右行｜左行〕，不分行的长注写成〈……〉
    const seen = (t) => shuwen(t).map((n) => (typeof n === 'string' ? n : n.has('jia') ? `〔${n.children.map(text).join('｜')}〕` : `〈${text(n)}〉`)).join('');
    for (const [from, to] of [
      ['1127年5月1日', '一一二七年五月一日'], ['从者12人，粮1500石，银300万两', '从者十二人，粮一千五百石，银三百万两'], ['十停去了3.5停，约12%', '十停去了三点五停，约百分之十二'],
      ['有旨："速行"，又曰“‘可’”', '有旨：「速行」，又曰「『可』」']
    ]) check(shuzi(from) === to, `${from} 该写成 ${to}：${shuzi(from)}`);
    for (const [from, to] of [
      ['神宗（1067-1085）变法', '神宗〔一〇六七至｜一〇八五〕变法'], ['赵佶(1100—1125在位)宠用', '赵佶〔一一〇〇至｜一一二五在位〕宠用'], ['生于十二月（公历1611年2月6日），', '生于十二月〔公历一六一一年｜二月六日〕，'],
      ['客氏（先帝乳母）用事', '客氏〔先帝｜乳母〕用事'], ['有注（某）', '有注〔某｜〕'], ['没有注', '没有注'], ['（甲（乙丙）丁', '（甲〔乙｜丙〕丁'], ['空的（）', '空的（）'],
      [`此事（${'某'.repeat(30)}）`, `此事〈（${'某'.repeat(30)}）〉`]
    ]) check(seen(from) === to, `${from} 该写成 ${to}：${seen(from)}`);
    check(shuwen('客氏（先帝乳母）')[1].getAttribute('aria-label') === '（先帝乳母）', '读屏、摘字时小注仍是括注');
    console.log('[smoke-newui-shuwen] PASS');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
