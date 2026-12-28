#!/usr/bin/env node
// 新界面剧本工坊 · 国师的改动带来新问题、落不成笔时（web/ui/workshop/agent/{commit,sheet,dock}.js）：
//   折子底下那一块照眼下的取舍说：勾去惹事的一处，它当场改口；没落成，翻到那一块去，不把同一番话再说一遍，键盘还在「落笔」上；
//   「替我舍掉惹事的几处」：找得准（问题里没点名的也找得出，只因靠着别处才收不下的不冤枉），试的回数不多，中途改了主意就停手；
//   舍掉以后，余下的真落得下。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-weed] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, more) => Object.assign({ id, name, title: '郎中', faction: '朝廷', alive: true, loyalty: 60, age: 40, wuchangOverride: Object.assign({}, WC) }, more);
const NAMES = '子丑寅卯辰巳午未申酉戌亥'.split('').map((n) => n + '生');
const BOOK = () => ({
  id: 'sc-smoke-weed', name: '冒烟卷', dynasty: '某朝', era: '某年', startYear: 1000, gameSettings: { startYear: 1000, startMonth: 1 }, overview: '旧的概述。',
  characters: NAMES.map((n, i) => person('c' + i, n, { loyalty: 40 + i })), factions: [{ id: 'f1', name: '朝廷', leader: '子生' }],
  adminHierarchy: { player: { factionId: 'f1', divisions: [{ id: 'd1', name: '河东', level: 'province', population: 5000, children: [{ id: 'd2', name: '晋阳', level: 'prefecture', population: 1000 }] }] } }
});

(async () => {
  installFakeDom();
  const model = installFakeModel();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-weed-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const { planCommit, seekTrouble } = await load('ui/workshop/agent/commit.js'), { layOut } = await load('ui/workshop/agent/mapwork.js');

    // ———— 找得准 ————
    const base = BOOK(), draft = BOOK();
    for (let i = 4; i < 12; i++) draft.characters[i].loyalty = 90;
    draft.characters[3].faction = '新朝';                     // 靠着新添的势力：单收它，它就引用了没有的势力
    draft.characters.push(person('c90', '子生'));             // 重名
    draft.startYear = 1200;                                  // 与开局设定里那一份不合；问题里说的是键名，没点到折子上的叫法
    draft.overview = '新的概述。';
    draft.factions.push({ id: 'f2', name: '新朝', leader: '卯生' });
    const work = layOut(base, draft, []), at = (p) => work.entries.findIndex((d) => (d.path || '').startsWith(p)), every = () => true;
    const full = planCommit(base, work, every), bad = [at('startYear'), at('characters.12')].sort((a, b) => a - b);
    check(!full.ok && full.fresh.length === 2 && bad.every((i) => i >= 0) && work.entries.length === 13, '全取落不下，两样新问题：' + J(full.fresh));
    const got = await seekTrouble(base, work, every, full.fresh, async () => true), sure = planCommit(base, work, (_d, i) => got.kept.includes(i));
    check(J(got.drop.flat().sort((a, b) => a - b)) === J(bad), '惹事的正是重名的一位、开局年份：' + J(got.drop.map((u) => work.entries[u[0]].path)));
    check(got.kept.length === 11 && got.kept.includes(at('characters.3.faction')) && sure.ok, '余下的合起来落得下；靠着新势力的那一处也在内');
    check(bad.every((b) => !planCommit(base, work, (_d, i) => i === b || got.kept.includes(i)).ok), '舍掉的两处，哪一处添回来都落不下');
    const less = await seekTrouble(base, work, (_d, i) => i !== at('overview') && i !== at('startYear'), full.fresh, async () => true);
    check(J(less.drop) === J([[at('characters.12')]]) && less.kept.length === 10 && !less.kept.includes(at('overview')), '本就没勾着的两处不在找的里头');
    // 两百来处里混着三处：一处在头上，一处在末了（口数多过上一级，问题里点的是上一级的名），一处点了名
    const crowd = (sc, by) => { for (let i = 0; i < 200; i++) sc.characters.push(person('m' + i, '民' + i, { loyalty: 30 + by })); return sc; }, many = crowd(BOOK(), 0), most = crowd(BOOK(), 9);
    most.startYear = 1200;
    most.characters.push(person('c90', '子生'));
    most.adminHierarchy.player.divisions[0].children[0].population = 9000;
    const heap = layOut(many, most, []), fresh = planCommit(many, heap, every).fresh;
    let tries = 0;
    const found = await seekTrouble(many, heap, every, fresh, async () => { tries++; return true; });
    check(heap.entries.length === 203 && fresh.length === 3 && found.kept.length === 200 && found.drop.length === 3 && tries <= 26, '两百零三处里找出三处，试了 ' + tries + ' 回');
    // 问题里点了名的先疑着：五位重名的散在两百处当中，十来回就找齐
    const twins = crowd(BOOK(), 9);
    ['子生', '丑生', '寅生', '辰生', '巳生'].forEach((n, i) => twins.characters.splice(200 - i * 40, 0, person('c8' + i, n)));
    const mixed = layOut(many, twins, []);
    tries = 0;
    const five = await seekTrouble(many, mixed, every, planCommit(many, mixed, every).fresh, async () => { tries++; return true; });
    check(five.drop.length === 5 && five.kept.length === 200 && tries <= 12, '五位重名的找齐，试了 ' + tries + ' 回');
    const twice = layOut(base, Object.assign(BOOK(), { startYear: 1200, characters: draft.characters.slice(0, 3).concat(BOOK().characters.slice(3), person('c90', '子生')) }), []);
    const none = await seekTrouble(base, twice, every, planCommit(base, twice, every).fresh, async () => true);
    check(twice.entries.length === 2 && !none.kept.length && none.drop.length === 2, '哪一处都收不下的：一处不留，照实说');
    tries = 0;
    check(await seekTrouble(base, work, every, full.fresh, async () => ++tries < 3) === null && tries === 3, '中途说不找了：当即停手');

    // ———— 折子上 ————
    const { dock, doc, st, say } = await seatDock(load, model, BOOK());
    const edit = (p, value) => ({ name: 'applyEdit', input: { path: p, value } }), dup = { name: 'applyPush', input: { path: 'characters', value: person('c90', '子生') } }, done = [{ name: 'finish', input: { status: 'partial', summary: '改了几处。' } }];
    model.play([[...[4, 5, 6, 7].map((i) => edit('characters.' + i + '.loyalty', 90)), edit('overview', '新的概述。'), edit('startYear', 1200), dup], done]);
    const turn = await say('改几处'), f = st.folio;
    const box = () => all(turn, (e) => e.has('ag-val')), go = () => all(turn, (e) => e.has('ag-acts')).pop().find((e) => e.tagName === 'BUTTON'), status = () => dock.el.find((e) => e.has('ag-status')).textContent;
    const tickOf = (word) => all(turn, (e) => e.has('ag-it') && e.textContent.includes(word)).pop().find((e) => e.tagName === 'INPUT'), click = (b) => { b.checked = !b.checked; b.click(); };
    const lines = () => all(box()[0], (e) => e.tagName === 'LI').map((e) => e.textContent), whole = J(doc.scenario);
    check(box().length === 1 && box()[0].has('bad') && lines().length === 2, '折子底下写着两样新问题：' + J(lines()));
    // 没落成
    const pressed = go();
    pressed.focus();
    pressed.click();
    check(!pressed.isConnected, '正在落笔：钮撤下');
    pressed.blur();   // 真浏览器里，撤下的钮留不住键盘
    await until(() => status().startsWith('没落'), '没落成');
    check(J(doc.scenario) === whole && st.folio === f && box().length === 1 && lines().length === 2, '没落成：稿子没动，同一番话只说一遍');
    check(document.activeElement === go(), '键盘还在「落笔」上');
    // 手勾
    click(tickOf('开局年份'));
    await tick(80);
    check(lines().length === 2, '刚勾去，先不急着算');
    await until(() => lines().length === 1, '改口');
    check(lines()[0].includes('子生') && status().includes('1 样'), '勾去一处，那一块当场改口：' + J([lines(), status()]));
    click(tickOf('开局年份'));
    await until(() => lines().length === 2, '勾回来又是两样');
    // 找的当口改了主意
    button(turn, '替我舍掉').click();
    check(turn.textContent.includes('正在一处处试'), '在找：说一声');
    click(tickOf('概述'));
    await until(() => button(turn, '替我舍掉'), '停手');
    check(f.off.size === 1 && !tickOf('概述').checked && tickOf('开局年份').checked, '找的当口改了取舍：不找了，别的一处不动');
    click(tickOf('概述'));
    await tick(400);
    // 找到底
    button(turn, '替我舍掉').click();
    await until(() => f.off.size === 2, '舍掉两处');
    check(!tickOf('开局年份').checked && box().length === 1 && box()[0].has('ok'), '惹事的两处替人勾去，那一块说没有新问题了：' + box().map((e) => e.className + e.textContent));
    check(/替你舍掉了.*开局年份.*余下 5 处/.test(all(turn, (e) => e.has('ag-note'))[0].textContent), '舍了哪两处、余下几处，都说了：' + all(turn, (e) => e.has('ag-note'))[0].textContent);
    go().click();
    await until(() => !st.folio, '落笔');
    check(doc.scenario.overview === '新的概述。' && doc.scenario.characters[4].loyalty === 90 && doc.scenario.startYear === 1000 && doc.scenario.characters.length === 12, '余下的落了，舍掉的没落');

    // 哪一处都收不下的
    model.play([[edit('startYear', 1300), dup], done]);
    const two = await say('再改两处');
    button(two, '替我舍掉').click();
    await until(() => two.textContent.includes('单拎哪一处都落不下'), '找不出一处能留的');
    check(!st.folio.off.size && button(two, '替我舍掉') && button(two, '让国师修掉这些'), '哪一处都落不下：取舍不动，话照实说，两条出路还在');
    button(two, '放弃').click();

    // 只有一处的，没得找
    model.play([[edit('startYear', 1300)], done]);
    const one = await say('改开局年份');
    check(button(one, '让国师修掉这些') && !button(one, '替我舍掉'), '只改了一处的，没有「替我舍掉」');

    console.log('[smoke-workshop-newui-weed] PASS ' + passed + ' 项');
    process.exit(0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
