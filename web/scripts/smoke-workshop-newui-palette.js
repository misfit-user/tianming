#!/usr/bin/env node
// 新界面剧本工坊 · 色谱（web/ui/workshop/model/pigments.js、views/palette.js，落笔一头在 agent/mapwork.js）：
//   头十六样与游戏舆图的十六色一一对得上名，四十样两两分得清；
//   给一方换旗色，势力自己的、舆图自带的几份（图例、名下每块地）一并换，别家的不动，算一笔、撤得回——三卷官方剧本的舆图三种记法都试；
//   底下那句说得准：与哪几方相近、玩家这一方图上总画缃黄；
//   国师只改势力条目那一处的，落笔时图上也跟着换，改动账上仍是一条，撤回一字不差。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

const ROOT = path.resolve(__dirname, '..', '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-palette] FAIL ' + msg);
  passed++;
}
const all = (root, fn, out = []) => { for (const c of root.children) { if (fn(c)) out.push(c); all(c, fn, out); } return out; };
const J = JSON.stringify;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-palette-'));
  try {
    installFakeDom();
    const load = copyModules(dir, ['ui/workshop/views/fields.js', 'ui/workshop/views/palette.js', 'ui/workshop/model/doc.js', 'ui/workshop/agent/commit.js']);
    const P = await load('ui/workshop/model/pigments.js');
    const { REALM_INKS } = await load('ui/scene/map/politics.js');
    const { colorSlip } = await load('ui/workshop/views/palette.js');
    const F = await load('ui/workshop/views/fields.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const { layOut, land, workOf, groupsOf } = await load('ui/workshop/agent/mapwork.js');
    const { ledgerEntry, planRevert } = await load('ui/workshop/agent/commit.js');
    const { h } = await load('ui/core/dom.js');

    // ---- 颜料 ----
    const every = P.INKS.concat(P.MORE);
    check(P.INKS.length === REALM_INKS.length && P.INKS.every(([name], i) => name && P.INKS[i][1] === REALM_INKS[i]), '舆图的十六色个个有名');
    check(new Set(every.map(([name]) => name)).size === every.length, '四十样不重名');
    const near = every.flatMap(([a, x], i) => every.slice(i + 1).filter(([, y]) => P.apart(x, y) < P.SAME).map(([b]) => a + '与' + b));
    check(!near.length, '两两分得清：' + near);
    check(every.every(([name, c]) => P.pigmentName(c) === name && P.pigmentName(P.hexFrom(P.toneOf(c))) === name), '拆成色相、浓淡、明暗再合起来，还认得是它');
    check(P.pigmentName('#8b4513') === '近赭石' && P.pigmentName('8b4513') === '近赭石' && P.pigmentName('红') === '', '别的色称近某某，读不懂的不称');

    // ---- 换旗色 ----
    const dirS = path.join(ROOT, 'scenarios');
    const green = P.INKS[3][1];
    for (const file of fs.readdirSync(dirS).filter((f) => f.endsWith('（官方）.json'))) {
      const doc = createDoc(JSON.parse(fs.readFileSync(path.join(dirS, file), 'utf8'))), sc = doc.scenario, was = J(sc), title = file.slice(0, 2);
      const i = 1, f = sc.factions[i], ids = [f.id, f.name];
      const mine = (r) => ids.includes(r.owner);
      const legend = () => Object.entries(sc.map.factions).find(([k, v]) => ids.includes(k) || ids.includes(v.scenarioFactionId))[1];
      const land0 = sc.map.regions.filter(mine).length, rest0 = J([sc.factions.filter((_x, n) => n !== i), sc.map.regions.filter((r) => !mine(r)), Object.values(sc.map.factions).filter((v) => v !== legend())]);
      const face = h('button'), shown = [];
      document.body.append(face);
      const ctx = { doc, top: 'factions', ui: { open: new Set() }, depth: 0, focus() {}, notice() {} };
      const s = colorSlip(ctx, face, ['factions', i, 'color'], (c) => shown.push(c)), n = doc.editCount();
      s.open();
      const patch = (name) => all(s.el, (e) => e.has('ws-se-p')).find((e) => e.textContent === name), foot = () => all(s.el, (e) => e.tagName === 'FOOTER')[0].textContent;
      patch('石绿').click();
      const own = () => sc.factions[i];
      check(own().color === green && legend().color === green && land0 > 0 && sc.map.regions.filter(mine).every((r) => r.color === green && (r.factionColor === undefined || r.factionColor === green)) && shown[shown.length - 1] === green,
        title + '：' + f.name + '换作石绿，图例与名下 ' + land0 + ' 块地跟着换');
      check(J([sc.factions.filter((_x, k) => k !== i), sc.map.regions.filter((r) => !mine(r)), Object.values(sc.map.factions).filter((v) => v !== legend())]) === rest0, title + '：别家的一处没动');
      check(patch('石绿').has('on') && foot().startsWith('石绿'), title + '：取的那样圈着，底下说的是它（' + foot() + '）');
      // 拖尺：拖着只看，松手才写
      const ruler = all(s.el, (e) => e.has('ws-se-r'))[0], k = doc.editCount();
      for (const v of ['30', '20', '12']) { ruler.value = v; ruler.fire('input'); }
      check(doc.editCount() === k && own().color === green, title + '：拖着的时候还没落笔');
      ruler.fire('change');
      check(doc.editCount() === k + 1 && own().color !== green && legend().color === own().color, title + '：松手才落，算一笔');
      doc.undo();
      doc.undo();
      check(J(sc) === was && doc.editCount() === n, title + '：撤两回，整卷一字不差');
      s.close();
    }

    // ---- 底下那句 ----
    const small = { playerInfo: { factionName: '甲' }, factions: [{ id: 'a', name: '甲', color: '#5f88a8' }, { id: 'b', name: '乙', color: '#c62828' }, { id: 'c', name: '丙', color: '#bf2a2f' }, { id: 'd', name: '丁' }] };
    const told = (i) => {
      const root = h('div', F.fieldRow({ doc: createDoc(JSON.parse(J(small))), top: 'factions', ui: { open: new Set() }, depth: 0, focus() {}, notice() {} }, ['factions', i, 'color'], 'color', small.factions[i].color));
      document.body.append(root);
      const face = all(root, (e) => e.has('ws-se-f'))[0];
      face.click();
      return [face.textContent, all(root, (e) => e.tagName === 'FOOTER')[0].textContent];
    };
    check(told(0)[0] === '石青' && told(0)[1].includes('总画缃黄'), '玩家这一方：说明图上总画缃黄（' + told(0) + '）');
    check(told(1)[1].includes('与丙相近'), '两方的色相近，点出是谁（' + told(1)[1] + '）');

    // ---- 国师换的旗色 ----
    const base = JSON.parse(fs.readFileSync(path.join(dirS, fs.readdirSync(dirS).find((f) => f.startsWith('天启') && f.endsWith('（官方）.json'))), 'utf8')), was = J(base);
    const draft = JSON.parse(was);
    draft.factions[1].color = '#c62828';
    const work = layOut(base, draft, []), taken = new Set(work.entries), r = land(base, work, taken);
    const key = base.factions[1].id, his = (m) => m.regions.filter((x) => x.owner === key);
    check(work.entries.length === 1 && !r.conflicts.length && r.next.map.factions[key].color === '#c62828' && his(r.next.map).every((x) => x.color === '#c62828') && J(base) === was, '折子上一条，落下来图上 ' + his(r.next.map).length + ' 块地也换了，原稿没动');
    check(r.tops.has('map') && r.tops.has('factions'), '换进工作本的枝里有舆图');
    const row = ledgerEntry(base, r.next, work, [...taken]), groups = groupsOf(workOf(row, base, r.next));
    check(row.diffs.length > 40 && row.total === 1 && groups.length === 1 && groups[0].rows.length === 1, '账上记全了 ' + row.diffs.length + ' 处，摊开看还是一条');
    check(J(planRevert(r.next, [row]).next) === was, '撤回：连图上的一并回原样');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-palette] PASS ' + passed + ' 项');
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
