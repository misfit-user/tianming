#!/usr/bin/env node
// 新界面剧本工坊 · 开卷页（web/ui/workshop/views/launch.js、views/idea.js 连同外壳 shell.js）。
//   一句话起一卷：国师（真的内核与提供方，只把网络换成假的流式回话）照一张卷面把各格填回来。自己动过手的那格，再请国师拟一回也不许盖掉；
//   填齐了起稿：开成一卷没存的稿，体检不挡，分步的交代呈给国师。
//   没存过的稿各留各的暂存。原先只留一份：头一卷没存、掩卷，再起一卷没存，前一卷就悄悄没了。
// 在一份够用的假文档、假本机库上开工作台（同 smoke-workshop-newui-rail.js）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-launch] FAIL ' + msg);
  passed++;
}
async function until(fn, what) {
  for (let i = 0; i < 400; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 5)); }
  throw new Error('[smoke-workshop-newui-launch] 等不到：' + what);
}

// 假的模型：把一张卷面切碎了一截一截流回来；收到的请求记着
const asked = [];
let cover = {};
function answer(input) {
  const args = JSON.stringify(input), frame = (d) => 'data: ' + JSON.stringify({ choices: [{ index: 0, delta: d }] }) + '\n\n';
  let text = frame({ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'draftCover', arguments: '' } }] });
  for (let at = 0; at < args.length; at += 7) text += frame({ tool_calls: [{ index: 0, function: { arguments: args.slice(at, at + 7) } }] });
  text += 'data: ' + JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }) + '\n\ndata: [DONE]\n\n';
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new Response(new ReadableStream({ pull(c) { if (at >= bytes.length) return c.close(); c.enqueue(bytes.slice(at, at + 300)); at += 300; } }), { headers: { 'Content-Type': 'text/event-stream' } });
}

(async () => {
  installFakeDom();
  installFakeIdb();
  localStorage.setItem('tm_api', JSON.stringify({ url: 'https://authoring.invalid/v1', key: 'isolated-regression-only', model: 'controlled' }));
  globalThis.fetch = async (url, o) => {
    if (!String(url).startsWith('https://authoring.invalid')) throw new Error('假文档里不出网：' + url);
    asked.push(JSON.parse(o.body));
    return answer(cover);
  };
  for (const f of ['tm-char-full-schema.js', 'tm-agent-kernel.js', 'tm-ai-request-options.js', 'tm-authoring-extensions.js', 'editor-authoring-agent-provider.js', 'editor-authoring-agent.js', 'editor-authoring-agent-ledger.js', 'editor-authoring-agent-web.js']) require(path.join(WEB, f));
  const A = globalThis.TM.AuthoringAgent;
  const warn = console.warn;
  console.warn = (...a) => { if (!/舆图引擎没借给国师|目录/.test(a.join(' '))) warn(...a); };   // 假文档里装不了舆图引擎的脚本

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-launch-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js');
    const said = [];
    const dock = () => ({ el: document.createElement('div'), setDoc() {}, say: (text, o) => said.push({ text, send: !!(o && o.send) }) });
    const open = () => createShell({ session: { doc: null, ui: newUiState() }, extensions: { dock } });
    const by = (root, name) => root.find((e) => e.attrs.get('name') === name);
    const button = (root, text) => root.find((e) => e.tagName === 'BUTTON' && e.textContent === text);

    // ---- 一句话 → 国师填卷面 ----
    let shell = open();
    const line = await until(() => shell.el.find((e) => e.tagName === 'TEXTAREA' && e.dataset.fk === 'launch-line'), '开卷页');
    line.value = '孤城被围，我是守将。';
    line.fire('input');
    cover = { fictional: false, dynasty: '甲朝', year: 757, month: 13, day: 5, era: '某德二载', hero: '守将甲', heroTitle: '中丞', heroRole: 'general', faction: '甲朝', leads: false, leader: '乙', rivals: ['丙部', '丁部', '甲朝'], title: '孤城·某德二载', pitch: '粮尽援绝，城中数万人。' };
    line.fire('keydown', { key: 'Enter' });
    const dlg = await until(() => document.body.find((e) => e.has('ws-idea')), '立意起稿展开');
    const told = () => dlg.find((e) => e.has('ws-i-told'));
    await until(() => told().has('ok'), '国师拟好');
    const val = (n) => by(dlg, n).value;
    check(val('dynasty') === '甲朝' && val('year') === '757' && val('era') === '某德二载' && val('heroName') === '守将甲' && val('leader') === '乙' && val('rivals') === '丙部、丁部', '各格填上了，年号写「载」的照写「载」');
    check(val('month') === '' && val('day') === '5', '越了界的月份丢开，别的不受牵连');
    const boxOf = (n) => by(dlg, n).parentNode;
    check(boxOf('heroName').has('by') && !boxOf('month').has('by'), '国师填的写朱字，没填的不算他的');

    // ---- 动过手的不改 ----
    by(dlg, 'heroTitle').value = '河南节度';
    by(dlg, 'heroTitle').fire('input');
    check(!boxOf('heroTitle').has('by'), '自己改过，换成墨字');
    cover = Object.assign({}, cover, { heroTitle: '太守', leader: '戊', rivals: ['己部'] });
    const seal = dlg.find((e) => e.has('ws-cheng'));
    check(seal.attrs.get('aria-label').startsWith('照这句再拟一回'), '拟过一回，「呈」再按就是重拟');
    seal.click();
    await until(() => told().has('busy'), '再拟');
    await until(() => told().has('ok'), '再拟好');
    check(val('heroTitle') === '河南节度' && val('leader') === '戊' && val('rivals') === '己部', '再拟一回：动过手的不改，别的换新');
    const last = JSON.stringify(asked[asked.length - 1].messages);
    check(asked.length === 2 && last.includes('主角头衔：河南节度') && !last.includes('所属势力：甲朝'), '再拟的话里带上自己定的那几格，国师自己填的不算');

    // ---- 起稿 ----
    document.body.find((e) => e.tagName === 'BUTTON' && e.textContent.startsWith('起稿') && !shell.el.contains(e)).click();
    await until(() => shell.session.doc, '开成一卷');
    const sc = shell.session.doc.scenario;
    const pf = A.preflight(A.makeDraft(sc));
    check(pf.bootable && sc.name === '孤城·某德二载' && sc.characters.length === 2 && sc.factions[0].leader === '戊' && shell.session.unsaved === true, '起出的稿能开局、算没存（' + JSON.stringify(pf.blockers) + '）');
    await until(() => said.length, '交代呈上');
    check(said[0].send && said[0].text.includes('守将甲（河南节度）') && said[0].text.includes('粮尽援绝'), '分步的交代直接呈给国师，带着主角与设想');

    // ---- 没存过的稿各留各的 ----
    await shell.close();
    const cards = () => { const shelf = shell.el.find((e) => e.has('ws-shelf-body')); return shelf ? shelf.children.map((c) => c.textContent) : []; };   // 头一架是「接着写」
    shell = open();
    await until(() => shell.el.find((e) => e.has('tagged')), '接着写里有那一卷');
    button(shell.el, '空白卷').click();
    await until(() => shell.session.doc, '空白卷开了');
    shell.session.doc.set(['name'], '另一卷', '改名');
    await shell.close();
    shell = open();
    await until(() => shell.el.find((e) => e.has('tagged')), '接着写');
    check(cards().length === 2 && cards().some((t) => t.includes('孤城')) && cards().some((t) => t.includes('另一卷')), '两卷没存的都还在（' + cards().join(' / ') + '）');

    // 续写其中一卷，存了：它的暂存去掉，另一卷的不动
    shell.el.find((e) => e.has('ws-book-main') && e.textContent.includes('另一卷')).click();
    await until(() => shell.session.doc, '续写');
    await shell.save();
    await shell.close();
    shell = open();
    await until(() => cards().some((t) => t.includes('另一卷')), '再开');
    check(cards().filter((t) => t.includes('没存')).length === 1 && cards().find((t) => t.includes('没存')).includes('孤城') && cards().length === 2, '存过的归卷宗，没存的那一卷还在（' + cards().join(' / ') + '）');

    console.log('[smoke-workshop-newui-launch] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);   // 工作台的暂存计时器不必等它
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
