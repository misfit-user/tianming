#!/usr/bin/env node
// 新界面剧本工坊 · 舆图命令落进工作本：数据层（web/workshop-atlas/scroll-atlas-model.js）算出「新稿 + 路径清单」，
// 工作本（web/ui/workshop/model/doc.js）的 applyPaths 照清单写成一笔。
//   天启官方舆图上改一块州县的名、归属、地形 → 工作本与新稿逐字相同，记一笔「舆图」；撤销回原卷，重做回新稿；
//   空白卷上绘两块地、分设、并入、撤除（清单里整块重写与逐项写混着）→ 每一步都与新稿逐字相同，一路撤到底回空白卷。
// 舆图章的选区与检索（web/ui/workshop/atlas/pick.js）对改过的稿子重新索引：
//   易主后选区跟着州县换到新的一方；改名后用旧名检索仍找得到它；州县撤除后选区退到它原先的道。
// 工作本是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
const M = require(path.join(WEB, 'workshop-atlas', 'scroll-atlas-model.js'));
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-atlas] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-atlas-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const rel of ['ui/workshop/model/path.js', 'ui/workshop/model/doc.js', 'ui/workshop/atlas/pick.js']) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const { createDoc } = await import(pathToFileURL(path.join(dir, 'ui/workshop/model/doc.js')).href);
    const { relocate, search } = await import(pathToFileURL(path.join(dir, 'ui/workshop/atlas/pick.js')).href);
    const commit = (doc, edit) => {
      const p = M.plan(doc.scenario, edit);
      doc.applyPaths(p.next, p.paths, '舆图：' + p.detail);
      check(J(doc.scenario) === J(p.next), edit.kind + '：工作本与数据层算出的新稿逐字相同（' + p.detail + '）');
      return p;
    };

    // ———— 天启官方舆图：一块州县改名、易主、改地形 ————
    const file = fs.readdirSync(path.join(ROOT, 'scenarios')).find((f) => f.startsWith('天启') && f.includes('官方') && f.endsWith('.json'));
    const text = fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8');
    const doc = createDoc(JSON.parse(text));
    const original = J(doc.scenario);
    const idx = M.index(doc.scenario);
    const cell = idx.cells[1];
    const target = [...idx.factions.values()].find((f) => f.id !== cell.owner && idx.realms.has(f.id));
    const p = commit(doc, { kind: 'cell', id: cell.id, values: { name: cell.label + '勘校', ownerId: target.id, terrain: 'forest' } });
    check(p.paths.length > 3, '改归属牵动的不止地块本身（区划、图例等）：' + p.paths.length + ' 条路径');
    const moved = M.index(doc.scenario).byId.get(cell.id)[0];
    check(moved.owner === target.id && moved.label === cell.label + '勘校', '工作本里重新索引：' + cell.label + ' 已归「' + target.name + '」并改名');
    const last = doc.history().done.slice(-1)[0];
    check(doc.editCount() === 1 && last.kind === 'atlas' && last.label.startsWith('舆图：'), '记一笔舆图改动：' + last.label);
    doc.undo();
    check(J(doc.scenario) === original, '撤销：与原卷逐字相同');
    doc.redo();
    check(J(doc.scenario) === J(p.next), '重做：回到新稿');
    const again = M.index(doc.scenario);
    const kept = relocate(again, { realm: cell.realm, slice: cell.slice, cell });
    check(kept.cell && kept.cell.id === cell.id && kept.realm.key === target.id && kept.slice === kept.cell.slice,
      '选区跟着州县走：易主后落在「' + (kept.realm && kept.realm.label) + '」');
    commit(doc, { kind: 'cell', id: cell.id, values: { name: '试改之名' } });
    const byOld = search(M.index(doc.scenario), cell.label).find((x) => x.kind === 'cell' && x.cell.id === cell.id);
    check(byOld && byOld.label === '试改之名' && byOld.alias === cell.label, '旧名「' + cell.label + '」检索得到改名后的「' + (byOld && byOld.label) + '」');

    // ———— 空白卷：绘地、分设、并入、撤除 ————
    const blank = { id: 'atlas-smoke', factions: [{ id: 'one', name: '南庭', color: '#983827' }] };
    const d = createDoc(JSON.parse(J(blank)));
    commit(d, { kind: 'draw', id: '', name: '京城', circuitName: '京畿', ownerId: 'one', points: [[40, 40], [120, 40], [120, 90], [40, 90]] });
    const circuit = M.index(d.scenario).cells[0].slice.id;
    commit(d, { kind: 'draw', id: '', name: '郊县', circuitId: circuit, ownerId: 'one', points: [[120, 40], [200, 40], [200, 90], [120, 90]] });
    const [capital, county] = M.index(d.scenario).cells;
    commit(d, { kind: 'split', id: capital.id, name: '西郊' });
    const three = M.index(d.scenario).cells;
    check(three.length === 3 && three[2].label === '西郊', '分设后三块：' + three.map((c) => c.label).join('、'));
    commit(d, { kind: 'merge', id: three[2].id, into: capital.id });
    const gone = M.index(d.scenario).byId.get(county.id)[0];
    commit(d, { kind: 'remove', id: county.id });
    const back = relocate(M.index(d.scenario), { realm: gone.realm, slice: gone.slice, cell: gone });
    check(!back.cell && back.slice && back.slice.key === gone.slice.key && back.realm.key === 'one', '州县撤除：选区退到它原先的道「' + (back.slice && back.slice.label) + '」');
    check(J(M.index(d.scenario).cells.map((c) => c.label)) === J(['京城']), '并入、撤除后只剩京城');
    check(d.editCount() === 5, '五条命令五笔：' + d.editCount());
    while (d.canUndo()) d.undo();
    check(J(d.scenario) === J(blank), '一路撤到底：回到空白卷');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-atlas] PASS ' + passed + ' 项');
})().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
