#!/usr/bin/env node
// 新界面剧本工坊 · 国师席的书写笺（web/ui/workshop/agent/compose.js）交到真国师内核手里的几样：
//   附一张图 → 随这一句交给模型（文件、文件夹是案头资料，见 smoke-workshop-newui-books.js）；
//   关了「伤筋动骨」的开关 → 国师删条目被内核拦下，草稿不动；开着 → 删得掉；
//   世界类型选虚构 → 内核照虚构世界拟提示；
//   权限档 Shift+Tab 轮换；图片收不收。
// 脚本化的模型（caller）替真模型出招；模块是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyModules } = require('./lib/workshop-fake-dom.js');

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
    const rel = 'ui/workshop/agent/compose.js', C = await copyModules(dir, [rel])(rel);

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

    // ———— 图片随这一句 ————
    const a = await turn('照这张图补乙的履历', C.composeOpts({ destructive: true, worldKind: 'historical', images: [{ name: '截图.png', url: PIC }] }), [finish]);
    check(J((a.seen.conv.find((m) => m && m.role === 'user') || {}).images) === J([PIC]), '图随这一句交给了模型');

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

    // ———— 权限档轮换、图片收不收 ————
    check(J(['plan', 'review', 'auto'].map(C.nextPerm)) === J(['review', 'auto', 'plan']), 'Shift+Tab：问策 → 共审 → 放行 → 问策');
    const pic = (size) => ({ name: 'a.png', type: 'image/png', size });
    check(C.isImage(pic(1)) && !C.isImage({ name: 'a.txt', type: '' }) && !C.isImage(null), '认得图片');
    check(!C.refuse(3, pic(10)) && /最多附 4 张/.test(C.refuse(4, pic(10))) && /太大/.test(C.refuse(0, pic(25 * 1048576))), '一句至多四张，太大的不收');
    check(J(C.composeOpts({ images: [{ url: 'http://x/y.png' }] }).images) === undefined, '不是内嵌图片数据的不交');

    console.log('[smoke-workshop-newui-compose] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
