#!/usr/bin/env node
// 新界面剧本工坊 · 折子按条目认人（web/ui/workshop/model/align.js，经 folio.js 归组、agent/commit.js 落笔）。
//   原先按下标比对：天启卷里国师删掉魏忠贤一人，折子报「22115 处、254 组」，只取其中一组落笔，会落出两个崔呈秀、丢掉客氏。
//   这里拿真官方剧本实跑：删中间一人只有一处一组；任取几组，名册不多一人不少一人；
//   作者其间增删过别的条目，国师的改动仍落在原来那一条上，没有编号、名字的条目（兵种构成）也是；
//   两人动了同一处、那一条其间删了、两边各添了同号的一条：判冲突，说得出缘由，一处不落；
//   记进改动账的一笔撤得回，别处的手改留着；旧工坊按路径撤，碰到这种账不动稿子。
//   末了一段随机压：全取等于草稿，撤回等于原稿，任取一部分不冲突、不串人。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import；校验用真国师内核（window 指向全局）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-align] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const clone = (v) => JSON.parse(J(v));
const names = (list) => list.map((x) => x.name);

(async () => {
  globalThis.window = globalThis;
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  require(path.join(WEB, 'editor-authoring-agent.js'));
  const oldLedger = require(path.join(WEB, 'editor-authoring-agent-ledger.js'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-align-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const rel of ['path', 'labels', 'catalog', 'align', 'folio'].map((f) => 'ui/workshop/model/' + f + '.js')
      .concat(['ui/adapter/workshop-fields.js', 'ui/adapter/workshop-agent.js', 'ui/adapter/workshop-atlas.js', 'ui/workshop/agent/mapwork.js', 'ui/workshop/agent/commit.js'])) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const load = (rel) => import(pathToFileURL(path.join(dir, rel)).href);
    const { diff, merge, invert, sameValue } = await load('ui/workshop/model/align.js');
    const { groupDiffs } = await load('ui/workshop/model/folio.js');
    const { planCommit, ledgerEntry, planRevert } = await load('ui/workshop/agent/commit.js');
    const { layOut } = await load('ui/workshop/agent/mapwork.js');

    // ———— 天启卷：删中间一人 ————
    const base = JSON.parse(fs.readFileSync(path.join(WEB, '..', 'scenarios', '天启七年·九月（官方）.json'), 'utf8'));
    const roster = names(base.characters), text = J(base);
    // 删谁：排在中间、别处没点到他名字的（点到的，删了会留下没主的官职一类，落笔本来就拦）；后面隔几个的那一人改官职
    const gone = roster.findIndex((n, i) => i > 4 && text.split('"' + n + '"').length === 2), changed = gone + 3;
    check(gone > 4 && changed < roster.length - 5, '挑出中间一人：' + roster[gone] + '（第 ' + gone + ' 个，共 ' + roster.length + ' 人）');
    const draft = clone(base);
    draft.characters.splice(gone, 1);
    draft.characters.find((c) => c.name === roster[changed]).title = '试职';
    const hs = diff(base, draft), gs = groupDiffs(hs, base, draft);
    check(hs.length === 2 && gs.length === 2 && gs[0].status === 'removed' && gs[0].title === '人物 · ' + roster[gone] && gs[1].title === '人物 · ' + roster[changed],
      '删一人、改一人：两处两组，点的是这两个人：' + J(gs.map((g) => [g.title, g.status, g.rows.length])));
    // 只取改职的那一组：名册一人不多一人不少
    const plan = planCommit(clone(base), layOut(base, draft), (d) => d.type === 'changed');
    check(plan.ok && J(names(plan.next.characters)) === J(roster) && plan.next.characters[changed].title === '试职', '只取改职那一组：名册原样，职改在他身上');

    // ———— 作者其间手改：别的条目增删过，仍落在原来那一条上 ————
    const live = clone(base);
    live.characters.splice(gone - 1, 1);                                       // 作者删了紧挨着的前一人
    live.characters[0].bio = '作者手改';
    const army = live.military.initialTroops.findIndex((t) => t.composition.length > 2);
    const troop = base.military.initialTroops[army];
    live.military.initialTroops[army].composition.splice(0, 1);                // 作者删了一种兵
    draft.military.initialTroops[army].composition[1].count = 777;             // 国师改的是第二种兵
    const work = layOut(base, draft), both = planCommit(live, work, () => true);
    check(both.ok && J(names(both.next.characters)) === J(roster.filter((_n, i) => i !== gone - 1 && i !== gone)) && both.next.characters.find((c) => c.name === roster[changed]).title === '试职' && both.next.characters[0].bio === '作者手改',
      '作者其间删了前面一人：国师删的、改的仍是原来那两人，作者的手改留着');
    const comp = both.next.military.initialTroops[army].composition;
    check(comp.length === troop.composition.length - 1 && comp[0].type === troop.composition[1].type && comp[0].count === 777 && comp.slice(1).every((x, i) => sameValue(x, troop.composition[i + 2])),
      '兵种构成没有编号、名字：作者删了上一行，国师的改动仍落在原来那种兵上：' + J(comp));

    // ———— 冲突：说得出缘由，一处不落 ————
    const small = { characters: [{ id: 'a', name: '甲', title: '尚书' }, { id: 'b', name: '乙', title: '侍郎' }, { id: 'c', name: '丙', title: '主事' }] };
    const asked = clone(small);
    asked.characters[1].title = '郎中';
    asked.characters.push({ id: 'd', name: '丁', title: '主簿' });
    const why = (edit) => { const l = clone(small); edit(l.characters); const was = J(l); const r = planCommit(l, layOut(small, asked), () => true); return !r.ok && r.reason === 'conflict' && J(l) === was ? r.conflicts.map((c) => c.why).join() : '没判冲突'; };
    check(why((l) => { l[1].title = '太尉'; }) === 'changed', '同一处被手改');
    check(why((l) => { l.splice(1, 1); }) === 'gone', '要改的那一条作者删了');
    check(why((l) => { l.push({ id: 'd', name: '作者的丁', title: '' }); }) === 'taken', '两边各添了同号的一条');

    // ———— 改动账：撤得回，别处的手改留着；旧工坊不撤这种账 ————
    const landed = planCommit(clone(base), work, () => true);
    const entry = clone(ledgerEntry(base, landed.next, work, landed.accepted)); // 账存在库里，取出来是另一份
    check(entry.counts.rm === 1 && entry.counts.chg === 2 && entry.names.some((n) => n.op === 'rm' && n.name === roster[gone]), '账上记着删一条改两条、名字：' + J([entry.counts, entry.names]));
    const later = clone(landed.next);
    later.characters.splice(0, 1);
    later.characters[3].bio = '后来手改';
    const back = planRevert(later, [entry]);
    const wantBack = roster.slice(1);
    check(back.ok && J(names(back.next.characters)) === J(wantBack) && back.next.characters.find((c) => c.name === later.characters[3].name).bio === '后来手改' && !back.next.characters.some((c) => c.title === '试职'),
      '后来又删了一人、手改一处，再撤回国师那一笔：删去的人回到原位，手改的留着');
    const clash = clone(landed.next);
    clash.characters.find((c) => c.title === '试职').title = '又改了';
    const refused = planRevert(clash, [entry]);
    check(!refused.ok && refused.conflicts.length === 1 && refused.conflicts[0].why === 'changed', '国师改的那一处后来又被手改：不撤，点出那一处');
    const untouched = J(later.characters);
    let said = '';
    try { oldLedger.applyChain(later, [entry], { force: true }); } catch (err) { said = err.message; }
    check(/新工坊/.test(said) && J(later.characters) === untouched, '旧工坊碰到这种账：说到新工坊撤，稿子不动：' + said);

    // ———— 随机压：各种条目（有编号、只有名字、有标题、什么都没有），增删挪改 ————
    let s = 20;
    const rnd = (n) => { s = (Math.imul(s, 48271) >>> 0) % 2147483647; return s % n; };
    let uid = 0;
    const make = (kind, depth) => Object.assign(kind === 'id' ? { id: 'x' + (++uid), name: '名' + rnd(4) } : kind === 'name' ? { name: '名' + (++uid) } : kind === 'title' ? { title: '题' + (++uid) } : { event: '事' + rnd(5) },
      { v: rnd(4), tags: ['一', '二', '三'].slice(rnd(3)) }, depth ? { sub: Array.from({ length: rnd(4) }, () => make(['id', 'name', 'title', ''][rnd(4)], depth - 1)) } : null);
    let hunks = 0;
    for (let round = 0; round < 1500; round++) {
      const a = {};
      for (const k of ['id', 'name', 'title', 'none']) a[k] = Array.from({ length: rnd(7) }, () => make(k === 'none' ? '' : k, 1));
      const b = clone(a), lists = Object.keys(b).map((k) => b[k]);
      for (const l of lists.slice()) for (const x of l) if (x.sub) lists.push(x.sub);
      for (let n = 1 + rnd(5); n > 0; n--) {
        const l = lists[rnd(lists.length)], op = rnd(5), i = rnd(l.length || 1);
        if (op === 0 && l.length) l.splice(i, 1);
        else if (op === 1) l.splice(rnd(l.length + 1), 0, make(l[0] && l[0].id ? 'id' : l[0] && l[0].name ? 'name' : 'title', 0));
        else if (op === 2 && l.length > 1) l.splice(rnd(l.length), 0, l.splice(i, 1)[0]);
        else if (l[i]) { if (op === 3) l[i].v = 10 + rnd(9); else l[i].tags = ['改']; }
      }
      const d = diff(a, b), all = merge(a, d), undone = merge(b, invert(d));
      hunks += d.length;
      if (all.conflicts.length || !sameValue(all.next, b)) check(false, '第 ' + round + ' 例：全取还不出草稿：' + J([a, b]));
      if (undone.conflicts.length || !sameValue(undone.next, a)) check(false, '第 ' + round + ' 例：撤回还不出原稿：' + J([a, b]));
      const some = d.filter(() => rnd(2)), part = merge(a, some);
      const ids = (l) => l.map((x) => x.id || x.name || x.title);
      for (const k of ['id', 'name', 'title']) {
        const top = some.filter((h) => h.item && h.at.segs.length === 2 && h.at.segs[0] === k);
        const want = new Set(ids(a[k]));
        for (const h of top) { if (h.type === 'removed') want.delete(ids([h.before])[0]); else want.add(ids([h.after])[0]); }
        const got = ids(part.next[k]);
        if (part.conflicts.length || got.length !== want.size || got.some((x) => !want.has(x))) check(false, '第 ' + round + ' 例：取一部分串了人：' + J([a, b, got, [...want]]));
      }
    }
    check(hunks > 2000, '随机 1500 例、' + hunks + ' 处改动：全取等于草稿，撤回等于原稿，任取一部分名册都对');

    console.log('[smoke-workshop-newui-align] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
