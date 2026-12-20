#!/usr/bin/env node
// 新界面剧本工坊 · 总览（web/ui/workshop/model/glance.js）：
//   换主角的落笔清单落进工作本后，运行时的开局契约（web/tm-start-contracts.js，原样载入）认得新主角。
//   三卷官方剧本：同一位再定一回不动稿子；换成同势力的另一位、换到别的势力的首领，契约的结论随之换，
//   名录里只留一个主角标记（晚唐势力表上的标记随主角的势力走）；换了人，玩家档案里照旧主角另写的几项去掉
//   （开局仪典先读档案里的头衔、小传，留着会安到新主角头上）；撤销回原卷。
//   新起的空白卷：头一方势力、头一位人物带编号（复现：空列添的头一条原先没有 id，契约认不得主角）；
//   人还没归哪一方时定主角顺手归到那一方、立为首领，契约认他是一方之主；开局要件齐了，国师内核的体检（preflight）不再挡。
// 工作本与总览是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-glance] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

(async () => {
  globalThis.window = globalThis;
  const SC = require(path.join(WEB, 'tm-start-contracts.js'));
  require(path.join(WEB, 'editor-authoring-agent.js'));
  const A = globalThis.TM.AuthoringAgent;
  check(typeof SC.inspect === 'function' && A && typeof A.preflight === 'function', '开局契约与国师内核都装上了');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-glance-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    const files = ['path', 'labels', 'catalog', 'doc', 'glance'].map((f) => 'ui/workshop/model/' + f + '.js')
      .concat(['ui/adapter/workshop-fields.js', 'ui/adapter/workshop.js']);
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const load = (rel) => import(pathToFileURL(path.join(dir, rel)).href);
    const G = await load('ui/workshop/model/glance.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const { newEntity } = await load('ui/workshop/model/catalog.js');
    const { blankScenario } = await load('ui/adapter/workshop.js');

    const apply = (doc, plan, label) => doc.transact(label, (tx) => { for (const o of plan.ops) { if (o.op === 'set') tx.set(o.segs, o.value); else tx.remove(o.segs); } });
    const who = (sc) => { const r = SC.inspect(sc); return { valid: r.valid, s: (r.profiles[0] || {}).summary || {}, r }; };
    const flagged = (rows) => rows.filter((x) => x && x.isPlayer === true);
    const musts = (sc) => G.essentials(sc, SC.inspect(sc)).filter((it) => it.need === 'must');

    for (const file of fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json')).sort()) {
      const tag = file.split('（')[0];
      const doc = createDoc(JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8')));
      const sc = doc.scenario;
      const original = J(sc);
      const before = who(sc);
      check(before.valid, tag + '：原卷的开局入口契约认得（' + before.s.characterName + ' · ' + before.s.factionName + '）');
      check(musts(sc).every((it) => it.ok === true), tag + '：开局要件的「必」项都齐');
      check(G.startDate(sc).ok, tag + '：开局时日读得出（' + G.startDate(sc).text + '）');
      const cur = G.currentIndex(sc, SC.inspect(sc));
      check(cur >= 0 && sc.characters[cur].id === before.s.characterId, tag + '：总览找得到契约认定的主角在名录里的那一位');

      // 同一位再定一回：一笔不落
      const same = G.protagonistPlan(sc, cur, { inspect: SC.inspect });
      check(same.ops.length === 0, tag + '：同一位主角再定一回不动稿子（' + J(same.ops.slice(0, 3)) + '）');

      // 换成同势力、活着、不是首领的另一位
      const facIdx = G.factionOf(sc, sc.characters[cur]);
      const mate = sc.characters.findIndex((c, i) => i !== cur && c && SC.isAlive(c) && c.id && G.factionOf(sc, c) === facIdx);
      check(mate >= 0, tag + '：找得到同势力的另一位');
      const p1 = G.protagonistPlan(sc, mate, { inspect: SC.inspect });
      apply(doc, p1, '定主角');
      const after1 = who(sc);
      check(after1.valid && after1.s.characterId === sc.characters[mate].id, tag + '：换成「' + sc.characters[mate].name + '」后契约认的是他（' + after1.s.characterName + '）');
      check(flagged(sc.characters).length === 1 && flagged(sc.characters)[0] === sc.characters[mate], tag + '：名录里只留一个主角标记');
      check(after1.s.roleKind !== 'headOfState' && !/^(emperor|君主)$/i.test(String(sc.playerInfo.playerRole || '')), tag + '：新主角不是一方之主，玩家身份不再写成君主（' + J(sc.playerInfo.playerRole) + '）');
      check(G.PERSON_COPIES.every((k) => !(k in sc.playerInfo)), tag + '：玩家档案里照旧主角另写的几项去掉了（' + p1.dropped.length + ' 项）');
      check(p1.sameFaction && G.FACTION_COPIES.every((k) => !p1.dropped.includes(k)), tag + '：同一势力：势力那几项不动');
      check(musts(sc).every((it) => it.ok === true), tag + '：换人后开局要件的「必」项仍齐');
      doc.undo();
      check(J(sc) === original, tag + '：撤销回原卷，逐字相同');

      // 换到别的势力的首领（有的话）
      const otherHead = sc.characters.findIndex((c, i) => {
        if (i === cur || !c || !c.id || !SC.isAlive(c)) return false;
        const fi = G.factionOf(sc, c);
        if (fi < 0 || fi === facIdx) return false;
        const f = sc.factions[fi];
        return f.leaderCharacterId === c.id || f.leader === c.id || f.leader === c.name;
      });
      if (otherHead >= 0) {
        const p2 = G.protagonistPlan(sc, otherHead, { inspect: SC.inspect });
        apply(doc, p2, '定主角');
        const after2 = who(sc);
        const f2 = sc.factions[G.factionOf(sc, sc.characters[otherHead])];
        check(after2.valid && after2.s.characterId === sc.characters[otherHead].id && after2.s.factionId === f2.id,
          tag + '：换成别家首领「' + sc.characters[otherHead].name + '」，契约认到他和「' + f2.name + '」');
        check(after2.s.roleKind === 'headOfState' && /^(emperor|君主)$/i.test(String(sc.playerInfo.playerRole)), tag + '：一方之主：玩家身份是君主（' + sc.playerInfo.playerRole + '）');
        check(sc.playerInfo.factionName === f2.name && G.FACTION_COPIES.every((k) => !(k in sc.playerInfo)), tag + '：换了势力：势力名跟着换，照旧势力另写的几项去掉');
        if (JSON.parse(original).factions.some((f) => f && f.isPlayer === true)) {
          check(flagged(sc.factions).length === 1 && flagged(sc.factions)[0] === f2, tag + '：势力表上的主角标记随主角的势力走');
        }
        doc.undo();
        check(J(sc) === original, tag + '：再撤销，回原卷');
      }
    }

    // ———— 空白卷：从无到能开局 ————
    const blank = createDoc(blankScenario());
    const b = blank.scenario;
    let items = G.essentials(b, SC.inspect(b));
    check(G.nextStep(items).id === 'factions', '空白卷：下一步先立势力');
    check(items.filter((it) => it.need === 'must' && it.ok === false).length === 3, '空白卷：势力、人物、主角三件都缺');
    check(A.preflight(A.makeDraft(b)).blockers.length > 0, '空白卷：体检挡开局');
    const fac = newEntity('factions', b.factions, b);
    check(typeof fac.id === 'string' && fac.id.length > 0, '空列添的头一方势力带编号（' + fac.id + '）');
    blank.insert(['factions'], 0, fac, '立势力');
    const person = newEntity('characters', b.characters, b);
    check(typeof person.id === 'string' && person.id.length > 0, '空列添的头一位人物带编号（' + person.id + '）');
    person.name = '甲';
    blank.insert(['characters'], 0, person, '添人物');
    check(G.nextStep(G.essentials(b, SC.inspect(b))).id === 'protagonist', '有了势力与人物：下一步定主角');
    check(G.factionOf(b, b.characters[0]) < 0 && !G.protagonistPlan(b, 0, { inspect: SC.inspect }).faction, '人还没归哪一方：不归就认不出势力');
    const p3 = G.protagonistPlan(b, 0, { inspect: SC.inspect, assignFaction: 0, lead: true });
    apply(blank, p3, '定主角');
    const got = who(b);
    check(got.valid && got.s.characterId === person.id && got.s.factionId === fac.id, '空白卷定了主角：归到那一方，契约认得人与势力（' + J(got.r.errors) + '）');
    check(b.characters[0].faction === fac.name && b.characters[0].factionId === fac.id && b.factions[0].leader === '甲', '同一笔里此人归了势力（连编号）、立为首领');
    check(got.s.roleKind === 'headOfState' && b.playerInfo.playerRole === 'emperor', '契约认他是一方之主，玩家身份随之是一方之主（emperor）');
    items = G.essentials(b, SC.inspect(b));
    check(items.filter((it) => it.need === 'must').every((it) => it.ok === true), '空白卷：开局要件的「必」项齐了');
    const pf = A.preflight(A.makeDraft(b));
    check(pf.bootable && pf.blockers.length === 0, '空白卷：体检不再挡开局（' + J(pf.blockers) + '）');
    check(G.nextStep(items) && G.nextStep(items).id === 'opening', '空白卷：剩下的下一步是写开场白');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-glance] PASS ' + passed);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
