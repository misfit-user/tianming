#!/usr/bin/env node
// 新界面剧本工坊 · 国师席的书写笺（web/ui/workshop/agent/compose.js）交到真国师内核手里的几样：
//   附一份长文本资料 → 话里带着它的开头，国师用 readAttachment 读得到后文；附一张图 → 随这一句交给模型；
//   先前附过的资料在新一段对话里只报名目，照样读得到；
//   关了「伤筋动骨」的开关 → 国师删条目被内核拦下，草稿不动；开着 → 删得掉；
//   世界类型选虚构 → 内核照虚构世界拟提示；
//   权限档 Shift+Tab 轮换；附件收不收（图片超限、同名、读不了的类型）。
// 脚本化的模型（caller）替真模型出招；模块是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-compose] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, title) => ({ id, name, title, faction: '朝廷', alive: true, wuchangOverride: Object.assign({}, WC) });
const BASE = {
  id: 'sc-smoke-compose', name: '冒烟卷', dynasty: '某朝', era: '某年', startYear: 1000,
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎')],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }]
};
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  globalThis.window = globalThis;
  require(path.join(WEB, 'editor-authoring-agent.js'));
  const AA = globalThis.TM && globalThis.TM.AuthoringAgent;
  check(AA && typeof AA.runAuthoringLoop === 'function', '国师内核装上了');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-compose-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    const rel = 'ui/workshop/agent/compose.js';
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    const C = await import(pathToFileURL(path.join(dir, rel)).href);

    // 让脚本化的模型跑一轮：每回出一组招；记下头一回模型收到的对话与提示、每一步的结果
    async function turn(request, opts, script) {
      const draft = AA.makeDraft(BASE);
      const seen = { conv: null, system: null, steps: [] };
      let round = 0;
      const res = await AA.runAuthoringLoop(draft, request, Object.assign({}, opts, {
        noMemoryRecall: true, maxIterations: 5,
        caller: (conv, _tools, call) => {
          if (!seen.conv) { seen.conv = JSON.parse(J(conv)); seen.system = String((call && call.system) || ''); }
          return Promise.resolve({ toolCalls: script[Math.min(round++, script.length - 1)] });
        },
        onStep: (s) => seen.steps.push(s)
      }));
      return { draft, res, seen, step: (name) => seen.steps.find((s) => s.name === name) };
    }
    const finish = [{ name: 'finish', input: { summary: '好了' } }];

    // ———— 附件：长文本资料的开头随话交出，后文国师自己读；图片随这一句 ————
    const tail = '【后文要点】乙于某年迁某官。';
    const doc = { name: '史料.txt', text: '史料开头。' + '甲'.repeat(C.ATT.inlineChars + 500) + tail };
    const request = C.withAttachments('照附件补乙的履历', [doc], []);
    const opts = C.composeOpts({ destructive: true, worldKind: 'historical', files: [doc], images: [{ name: '截图.png', url: PIC }] });
    const a = await turn(request, opts, [[{ name: 'readAttachment', input: { name: '史料.txt', offset: C.ATT.inlineChars } }], finish]);
    const user = (a.seen.conv || []).find((m) => m && m.role === 'user') || {};
    const said = String(user.text || '');
    check(said.includes('照附件补乙的履历') && said.includes('【附件 · 史料.txt') && said.includes('史料开头。'), '话里带着附件的开头：' + said.slice(0, 80));
    check(!said.includes(tail), '附件后文没塞进话里（留给国师自己读）');
    check(J(user.images) === J([PIC]), '图随这一句交给了模型：' + J(user.images));
    const read = a.step('readAttachment');
    check(read && read.result && read.result.ok && String(read.result.content).includes(tail), '国师用 readAttachment 读到了后文：' + J(read && read.result && read.result.ok));

    // 新一段对话：先前附过的只报名目，照样读得到
    const again = C.withAttachments('再核一遍乙的官职', [], [doc]);
    check(again.includes('史料.txt') && !again.includes('史料开头。'), '先前附过的只报名目，不再塞开头：' + again.slice(0, 60));
    const b = await turn(again, C.composeOpts({ files: [doc] }), [[{ name: 'searchAttachment', input: { name: '史料.txt', query: '后文要点' } }], finish]);
    const hit = b.step('searchAttachment');
    check(hit && hit.result && hit.result.ok && J(hit.result).includes('后文要点'), '国师按名目查得到先前附过的资料：' + J(hit && hit.result).slice(0, 120));

    // ———— 伤筋动骨的写入：开关关着拦下，开着放行 ————
    const rm = [[{ name: 'removeEntity', input: { path: 'characters.1' } }], finish];
    const off = await turn('删掉乙', C.composeOpts({ destructive: false }), rm);
    const blocked = off.step('removeEntity');
    check(blocked && blocked.result && blocked.result.ok === false && /危险操作/.test(String(blocked.result.reason || '')), '开关关着：删条目被内核拦下：' + J(blocked && blocked.result));
    check(off.draft.characters.length === 2, '拦下后草稿没少人');
    const on = await turn('删掉乙', C.composeOpts({ destructive: true }), rm);
    check(on.draft.characters.length === 1 && on.draft.characters[0].name === '甲', '开关开着：删得掉');

    // ———— 世界类型：选虚构，内核照虚构世界拟提示；史实不是 ————
    const fic = await turn('添一位谋士', C.composeOpts({ worldKind: 'fictional' }), [finish]);
    const his = await turn('添一位谋士', C.composeOpts({ worldKind: 'historical' }), [finish]);
    check(/虚构\/架空/.test(fic.seen.system) && !/虚构\/架空/.test(his.seen.system), '虚构与史实，交给模型的提示不同');
    check(C.worldKindOf({ worldKind: 'fictional' }) === 'fictional' && C.worldKindOf({}) === 'historical', '卷上没写世界类型的当史实');

    // ———— 权限档轮换、附件收不收 ————
    check(J(['plan', 'review', 'auto'].map(C.nextPerm)) === J(['review', 'auto', 'plan']), 'Shift+Tab：问策 → 共审 → 放行 → 问策');
    const att = { files: [], images: [] };
    check(C.admit(att, [], { name: 'a.png', type: 'image/png', size: 10 }).kind === 'image', '图片收');
    check(!C.admit(att, [], { name: 'big.png', type: 'image/png', size: C.ATT.maxImageBytes + 1 }).ok, '图片太大不收');
    check(C.admit(att, [], { name: '设定.md', type: '', size: 10 }).kind === 'text', '没有类型的 .md 按文本收');
    check(!C.admit(att, [], { name: 'x.exe', type: 'application/octet-stream', size: 10 }).ok, '读不了的类型不收');
    check(!C.admit(att, [doc], { name: '史料.txt', type: 'text/plain', size: 10 }).ok, '这段对话里已附过同名的，不收');
    check(J(C.composeOpts({ images: [{ url: 'http://x/y.png' }] }).images) === undefined, '不是内嵌图片数据的不交');

    console.log('[smoke-workshop-newui-compose] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
