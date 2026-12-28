#!/usr/bin/env node
// 新界面剧本工坊 · 总览（web/ui/workshop/model/glance.js、views/glance.js）：
//   换主角的落笔清单落进工作本后，运行时的开局契约（web/tm-start-contracts.js，原样载入）认得新主角。
//   三卷官方剧本：同一位再定一回不动稿子；换成同势力的另一位、换到别的势力的首领，契约的结论随之换，
//   名录里只留一个主角标记（晚唐势力表上的标记随主角的势力走）；换了人，玩家档案里照旧主角另写的几项去掉
//   （开局仪典先读档案里的头衔、小传，留着会安到新主角头上）；撤销回原卷。
//   新起的空白卷：头一方势力、头一位人物带编号（复现：空列添的头一条原先没有 id，契约认不得主角）；
//   人还没归哪一方时定主角顺手归到那一方、立为首领，契约认他是一方之主；开局要件齐了，国师内核的体检（preflight）不再挡。
//   页面（在一份够用的假文档上开工作台，国师内核是真的）：空白卷照单子一件件办——立势力、添人物、定主角（点开名录单挑势力、
//   点开竖签挑身份）——天头从「还开不了局」变成「能开局」，内封上钤一方「可」；重查还是一方；撤回主角，印也没了；版心翻得到卷首。
// 工作本与总览是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, all, button, until } = require('./lib/workshop-fake-model.js');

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
    const load = copyModules(dir, ['ui/workshop/model/glance.js', 'ui/workshop/model/doc.js', 'ui/workshop/model/catalog.js', 'ui/adapter/workshop.js', 'ui/workshop/views/shell.js']);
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
    check(G.workList(b, { items })[0].key === 'factions', '空白卷：头一件是立势力');
    check(items.filter((it) => it.need === 'must' && it.ok === false).length === 3, '空白卷：势力、人物、主角三件都缺');
    check(A.preflight(A.makeDraft(b)).blockers.length > 0, '空白卷：体检挡开局');
    const fac = newEntity('factions', b.factions, b);
    check(typeof fac.id === 'string' && fac.id.length > 0, '空列添的头一方势力带编号（' + fac.id + '）');
    blank.insert(['factions'], 0, fac, '立势力');
    const person = newEntity('characters', b.characters, b);
    check(typeof person.id === 'string' && person.id.length > 0, '空列添的头一位人物带编号（' + person.id + '）');
    person.name = '甲';
    blank.insert(['characters'], 0, person, '添人物');
    check(G.workList(b, { items: G.essentials(b, SC.inspect(b)) })[0].key === 'protagonist', '有了势力与人物：下一步定主角');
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
    check(G.workList(b, { items })[0].key === 'opening', '空白卷：剩下的头一件是写开场白');

    // 开场白太短的，内核开局时不演：拿后备的顶上，后备也短就直接入局
    const op = () => G.essentials(b, SC.inspect(b)).find((it) => it.id === 'opening');
    blank.set(['overview'], '', '概述'); blank.set(['background'], '', '背景'); blank.set(['opening'], '建安十三年秋七月，丞相南征。', '开场白');
    check(op().ok === false && /只有 14 字.*直接入局/.test(op().detail), '开场白只有十四个字：说明开局时不演、直接入局（' + op().detail + '）');
    check(/^开场白只有 14 字/.test(G.workList(b, { items: G.essentials(b, SC.inspect(b)) })[0].text), '单子上也照实说只有几字，不说「还没写」');
    blank.set(['overview'], '曹操南征。', '概述');
    check(/直接入局/.test(op().detail), '概述也只有几个字：顶不上，照说直接入局（' + op().detail + '）');
    blank.set(['overview'], '建安十三年秋，曹操已定河北，南指荆襄；刘琮新立，孙权观望江东。', '概述');
    check(/拿「剧本概述」顶上/.test(op().detail), '概述够长：开局时拿它顶上（' + op().detail + '）');
    blank.set(['opening'], '建安十三年秋七月，丞相南征，刘表病笃，荆襄震动，孙权按兵柴桑以待。', '开场白');
    check(op().ok === true, '写够了：不再提');
    blank.set(['opening'], '', '开场白'); check(/^还没写.*眼下拿「剧本概述」顶上/.test(op().detail), '一字没写而概述够长：说眼下拿概述顶上（' + op().detail + '）');

    // 页面
    installFakeDom();
    installFakeModel();   // 国师内核的几件脚本都装上，体检就能跑
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js');
    const book = createDoc(blankScenario()), v = book.scenario, ui = newUiState();
    const shell = createShell({ session: { doc: book, ui, project: {} } });
    document.body.append(shell.el);
    const el = (cls) => shell.el.find((e) => e.has(cls));
    const checked = () => until(() => button(shell.el, '重查') && !button(shell.el, '重查').disabled, '体检跑完');
    const verdict = () => el('ws-head').children[0].textContent;
    const seals = () => all(el('ws-g-cover'), (e) => e.has('ag-yin')).length;
    await checked();
    const slip = () => el('ws-slip').textContent;   // 左栏头一枚书签
    check(slip() === '总览缺 2 件' && verdict() === '还开不了局' && seals() === 0 && el('ws-g-seed'), '空白卷：天头写着还开不了局，内封上没有印，开篇那一面是起稿的一句话');
    for (const label of ['立一方势力', '添一位人物']) { button(el('ws-g-work'), label).click(); shell.navigate({ chapter: 'glance' }); }
    check(v.factions.length === 1 && v.characters.length === 1, '照单子立了一方势力、添了一位人物');
    book.set(['characters', 0, 'name'], '甲');
    book.insert(['factions'], 1, Object.assign(newEntity('factions', v.factions, v), { name: '乙方' }), '立势力');
    button(el('ws-g-work'), '定主角').click();
    const dlg = document.body.find((e) => e.has('q-juan-veil')), pick = (fk, label) => { dlg.querySelector('[data-fk="' + fk + '"]').click(); button(dlg.find((e) => e.has('ws-pick')), label).click(); };
    dlg.find((e) => e.has('ws-row')).click();
    pick('home', '乙方');
    pick('as', '将帅');
    check(!dlg.find((e) => e.has('ws-pick')) && dlg.querySelector('[data-fk="as"]').textContent === '将帅', '挑完单子收了，格里写着挑的那一样');
    dlg.find((e) => e.has('q-yapai')).click();
    check(v.playerInfo.characterName === '甲' && v.playerInfo.factionName === '乙方' && v.playerInfo.playerRole === 'general' && v.factions[1].leader === '甲', '定为主角：归乙方、立为首领、身份是将帅（' + J(v.playerInfo) + '）');
    await checked();
    check(verdict() === '能开局' && seals() === 1 && slip() === '总览可开局', '主角定了，体检过了：能开局，内封上钤一方「可」，书签上也这么说（' + verdict() + '；' + slip() + '）');
    book.set(['characters', 0, 'isPlayer'], false);
    await checked();
    check(verdict() === '还开不了局' && slip() === '总览挡 1 样', '名录里主角那一位没标上：体检说挡着，书签上不再写可开局（' + slip() + '）');
    button(el('ws-g-work'), '标上').click();
    await checked();
    check(v.characters[0].isPlayer === true && verdict() === '能开局' && slip() === '总览可开局', '照补一笔「标上」：又能开局（' + slip() + '）');
    button(shell.el, '重查').click();
    check(verdict() === '体检中', '重查的工夫写着体检中（' + verdict() + '）');
    await checked();
    const rows = el('ws-g-work').children.length;
    button(el('ws-g-work'), '还有').click();
    check(verdict() === '能开局' && seals() === 1 && el('ws-g-work').children.length > rows, '查完还是能开局；把余下几件也列出来，印还是一方');
    book.undo();
    await checked();
    check(verdict() === '还开不了局' && seals() === 0, '撤回主角：又开不了局，印没了');
    all(el('ws-xin'), (e) => e.tagName === 'BUTTON').pop().click();
    check(ui.chapter === 'scenarioOpening', '版心底下的鱼尾从总览翻到卷首');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-glance] PASS ' + passed);
})().then(() => process.exit(0), (err) => { console.error(err && err.stack || err); process.exit(1); });
