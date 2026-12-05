#!/usr/bin/env node
// smoke-shell-right-char-batches.js — 右侧「紧要之臣」人物卡分批显示（2026-12-05 补测）
//
// 背景：12-02 的内存优化（1b3a51e0）把右侧栏「紧要之臣」从一次画出全部人物卡，改成先画 40 张，
//   底下一个「展开其余 N 位臣工」按钮，每点一次再画 80 张，画完按钮就去掉。这是看得见的改动，当时没配测试。
// 本测：vm 装真的 tm-shell-extras.js，给一个最小的假 DOM（按钮的插入、改字、移除直接改所在面板的 HTML），
//   摆 132 位在世的臣子（另有玩家本人与一位已故者，都不该上榜），真跑 _renderShellExtrasRight：
//   ① 先画 40 张，按重要度从高到低；面板角标仍是总数 132；按钮写「展开其余 92 位臣工」
//   ② 点一次：再画 80 张，接着上次往下排，不重不漏；按钮改成「展开其余 12 位臣工」
//   ③ 再点：画完余下 12 张，按钮去掉；132 位全在、各一张、次序与重要度一致
//   ④ 不到 40 位时一次画完、不出按钮
// 运行：node web/scripts/smoke-shell-right-char-batches.js
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
let checks = 0;
function ok(cond, msg) { if (!cond) throw new Error(msg); checks++; }

const BTN = /<button type="button" class="gs-cd-more-btn"[^>]*>([^<]*)<\/button>/;
function makeEl() {
  const el = {
    _html: '', id: '', className: '', style: { cssText: '' }, attrs: {}, children: [],
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    remove() {},
    // 只认「展开其余」按钮：拿到的按钮对象直接改所在面板的 HTML
    querySelector(sel) {
      if (sel !== '.gs-cd-more-btn' || !BTN.test(el._html)) return null;
      const listeners = [];
      const btn = {
        addEventListener(type, fn) { if (type === 'click') listeners.push(fn); },
        click() { listeners.forEach((fn) => fn({})); },
        insertAdjacentHTML(pos, html) { if (pos !== 'beforebegin') throw new Error('只认 beforebegin：' + pos); el._html = el._html.replace(BTN, (m) => html + m); },
        remove() { el._html = el._html.replace(BTN, ''); },
        get textContent() { const m = BTN.exec(el._html); return m ? m[1] : null; },
        set textContent(t) { el._html = el._html.replace(BTN, (m, old) => m.replace('>' + old + '<', '>' + t + '<')); }
      };
      el.moreButton = btn;
      return btn;
    }
  };
  Object.defineProperty(el, 'innerHTML', { get() { return el._html; }, set(v) { el._html = String(v); } });
  return el;
}

function render(chars) {
  const gr = makeEl();
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    document: { createElement: makeEl, getElementById: (id) => (id === 'gr' ? gr : null) },
    GM: { running: true, turn: 3, currentDay: 0.5, chars, currentIssues: [] },
    P: { conf: {}, playerInfo: { name: '玩家' } }
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-shell-extras.js'), 'utf8'), ctx, { filename: 'tm-shell-extras.js' });
  ctx._renderShellExtrasRight();
  const wrap = gr.children.find((c) => c.id === '_shell_extras_right');
  return wrap && wrap.children.find((c) => c.attrs['data-panel-key'] === 'char');
}
// 面板里各张人物卡（按出现先后）的名字：卡上 onclick 里写着 openCharDetail('名字')
const shown = (panel) => [...panel.innerHTML.matchAll(/class="gs-cd" onclick="[^"]*openCharDetail\('([^']*)'\)/g)].map((m) => m[1]);

const people = [];
for (let i = 1; i <= 132; i++) people.push({ name: '臣' + String(i).padStart(3, '0'), importance: 200 - i, loyalty: 50, age: 40, alive: true });
const shuffled = people.slice().reverse(); // 给进去的次序与重要度相反，看它自己排
shuffled.push({ name: '玩家', isPlayer: true, importance: 999, alive: true }, { name: '故臣', importance: 998, alive: false });
const byImportance = people.map((c) => c.name);

const panel = render(shuffled);
ok(panel, '右侧栏画出了「紧要之臣」面板');
// ① 先画 40 张
ok(JSON.stringify(shown(panel)) === JSON.stringify(byImportance.slice(0, 40)), '先画重要度最高的 40 张 ' + JSON.stringify(shown(panel).slice(0, 3)) + '… 共 ' + shown(panel).length);
ok(panel.innerHTML.includes('<span class="gs-panel-cnt">132</span>'), '面板角标是在世臣子总数 132（玩家本人与已故者不算）');
ok(panel.moreButton && panel.moreButton.textContent === '展开其余 92 位臣工', '按钮写明还有 92 位 ' + (panel.moreButton && panel.moreButton.textContent));
// ② 点一次
panel.moreButton.click();
ok(JSON.stringify(shown(panel)) === JSON.stringify(byImportance.slice(0, 120)), '点一次再画 80 张，接着往下排、不重不漏（现有 ' + shown(panel).length + ' 张）');
ok(panel.moreButton.textContent === '展开其余 12 位臣工', '按钮改成还有 12 位 ' + panel.moreButton.textContent);
// ③ 再点
panel.moreButton.click();
ok(JSON.stringify(shown(panel)) === JSON.stringify(byImportance), '再点画完余下 12 张：132 位全在、各一张、按重要度排');
ok(!BTN.test(panel.innerHTML), '画完了按钮去掉');
// ④ 不到 40 位
const few = render(people.slice(0, 7).reverse());
ok(shown(few).length === 7 && !few.moreButton && !BTN.test(few.innerHTML), '不到 40 位时一次画完，不出按钮');

console.log('[smoke-shell-right-char-batches] PASS ' + checks + ' 项：紧要之臣先画 40 张，按钮每点再画 80 张，接着往下排、不重不漏，画完按钮去掉');
