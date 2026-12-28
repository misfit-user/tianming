#!/usr/bin/env node
// 新界面剧本工坊 · 稿上见改（web/ui/workshop/agent/onpage.js）：折子等着取舍时，国师动到的几处先用朱笔写在稿本原处。
//   外壳、国师席都真开起来，国师核心也是真的，只有模型照本子念。
//   稿子一个字没动，改成什么写在那一格底下；原来没有的一项、要添的一条、要删的一条、表里的一行、区划树上的一处、尚缺的一样，各有各的写法。
//   稿上的勾与折子上的是同一枚，章名旁的数跟着走；手改过的那一格说会撞上，改成了一样的朱字就撤；前头插了一条，朱字跟着人走，不跟着第几位走。
//   落了笔、放弃了、另起话头，朱字都抹去；看着国师要添的一条落笔，落下去还看着它。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-onpage] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, title, more) => Object.assign({ id, name, title, faction: '朝廷', alive: true, loyalty: 60, bio: name + '，江左人，少孤贫，读书不辍；某年登第，累官至' + title + '，清正有声。', wuchangOverride: Object.assign({}, WC) }, more);
const BOOK = () => ({
  id: 'sc-smoke-onpage', name: '试朱卷', dynasty: '某朝', era: '某年', startYear: 1000, overview: '某年春，天下初定。',
  characters: [person('c1', '甲', '尚书'), person('c2', '乙', '侍郎'), person('c3', '丙', '郎中'), person('c5', '己', '给事中')],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲' }], parties: [{ id: 'p1', name: '清议党' }],
  military: { initialTroops: [{ id: 't1', name: '前军', faction: '朝廷', soldiers: 300, composition: [{ type: '步兵', count: 200 }, { type: '骑兵', count: 100 }] }] },
  adminHierarchy: { player: { name: '朝廷', divisions: [{ id: 'd1', name: '北道', level: 'province', children: [{ id: 'd11', name: '甲州', level: 'prefecture' }, { id: 'd12', name: '乙州', level: 'prefecture' }] }] } }
});
const NEW = person('c4', '丁', '主事'), BIO = '北地旧族，起于行伍，三十年不离鞍马，边人呼为铁面；入朝以后寡言笑，独好夜坐读律。';
const put = (path, value) => ({ name: 'applyEdit', input: { path, value, reason: '试' } }), push = (path, value) => ({ name: 'applyPush', input: { path, value, reason: '门下缺一个掌文书的' } }), drop = (path) => ({ name: 'removeEntity', input: { path, reason: '试' } });

(async () => {
  installFakeDom();
  installFakeIdb();
  const model = installFakeModel();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-onpage-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js'), { createDoc } = await load('ui/workshop/model/doc.js'), { createDock } = await load('ui/workshop/agent/dock.js');
    // 开一卷，请国师照本子改一轮
    async function open(...edits) {
      const doc = createDoc(BOOK()), session = { doc, book: 'onpage-' + passed, ui: newUiState(), project: {} };
      const shell = createShell({ session, extensions: { dock: createDock } });
      document.body.append(shell.el);
      await until(() => session.agent && session.agent.dock, '国师席');
      const st = session.agent, one = { doc, session, shell, st };
      one.say = async (...list) => {
        model.play([list, [{ name: 'finish', input: { status: 'completed', summary: '改好了。' } }]]);
        const n = model.asked.length, was = st.folio, ask = globalThis.fetch;
        let left = 0;   // 话交到模型手里的时候，稿上还留着几处朱字
        globalThis.fetch = (...a) => { left += all(shell.el, (e) => e.has('ws-yi') || e.has('ws-yn') && !e.hidden).length; return ask(...a); };
        st.dock.say('照本子改', { send: true });
        await until(() => model.asked.length > n && !st.run && st.folio && st.folio !== was, '折子');
        globalThis.fetch = ask;
        return left;
      };
      await one.say(...edits);
      const main = () => shell.el.find((e) => e.has('ws-main')), items = () => all(all(st.log, (e) => e.has('ag-folio')).pop(), (e) => e.has('ag-it'));
      return Object.assign(one, { main, items,
        page: (fn) => all(main(), fn),
        // 主案上标着这一处路径的一格；写在它里头的朱字
        at: (p) => all(main(), (e) => e.dataset.path === p).pop(),
        yi: (p) => { const box = one.at(p); return box ? all(box, (e) => e.has('ws-yi')).find((e) => !e.hidden) : null; },
        item: (name) => items().find((it) => { const b = it.find((e) => e.tagName === 'B'); return b && b.textContent === name; }),
        see: (name) => one.item(name).find((e) => e.has('ag-see')).click(),
        rail: () => all(shell.el.find((e) => e.has('ws-rail')), (e) => e.has('ws-yn') && !e.hidden).map((e) => e.textContent).join(),
        rows: () => all(main(), (e) => e.has('ws-row')).map((e) => e.find((x) => x.tagName === 'B').textContent).join(),
        close: () => { shell.el.remove(); } });
    }
    const box = (el) => el.find((e) => e.has('ws-ck')), flip = (el) => { el.checked = !el.checked; el.click(); };

    const w = await open(put('characters.0.title', '丞相'), put('characters.0.stress', 35), put('characters.0.bio', BIO), push('characters', NEW), drop('characters[2]'),
      put('military.initialTroops.0.composition.0.count', 180), drop('military.initialTroops[0].composition[1]'), push('military.initialTroops.0.composition', { type: '车兵', count: 120 }),
      push('adminHierarchy.player.divisions.0.children', { id: 'd13', name: '丙州', level: 'prefecture' }), drop('adminHierarchy.player.divisions[0].children[1]'), put('openingHook', '山雨欲来。'));
    const { doc, session, shell, st } = w, before = J(doc.scenario);

    // ———— 改过的一格：墨字不动，朱字写在底下 ————
    w.see('甲');
    const title = w.at('characters.0.title'), ink = title.find((e) => e.dataset.fk === 'characters.0.title');
    check(ink.value === '尚书' && w.yi('characters.0.title').textContent.includes('丞相'), '「头衔」墨字还是尚书，朱字写着丞相：' + title.textContent);
    check(title.has('qu') && !title.has('dan'), '短的，墨字上划一道');
    check(w.at('characters.0.bio').has('dan') && w.yi('characters.0.bio').textContent.includes('起于行伍'), '成段重写的，墨色淡下去，朱字接着写');
    check(w.at('characters.0.stress') && /35/.test(w.yi('characters.0.stress').textContent), '原来没有的一项，也有一格写朱字');
    check(!w.page((e) => e.has('ws-yi')).some((e) => e.textContent.includes('撞上') && !e.hidden && e.find((x) => x.has('ws-yi-no') && !x.hidden)), '没人动过，不说撞上');
    check(J(doc.scenario) === before, '看归看，稿子一个字没动');

    // ———— 一枚勾，两头同步 ————
    const tally = () => ({ rail: w.rail(), land: st.folio.acts.find((e) => e.tagName === 'BUTTON').textContent });
    const full = tally();
    check(full.rail === '改 1,改 5,改 5,改 2,改 3', '卷首一处、人物（连同那一页）五处、舆图两处、兵事三处：' + full.rail);
    flip(box(w.yi('characters.0.title')));
    check(!title.has('qu') && w.yi('characters.0.title').has('off'), '稿上去了勾：墨字上那一道没了，朱字淡下去');
    check(!box(w.item('甲')).checked && tally().rail === '改 1,改 4,改 4,改 2,改 3' && tally().land !== full.land, '折子跟着，章名旁的数、「落笔」的数也跟着：' + J([full, tally()]));
    flip(box(w.item('甲')));
    check(title.has('qu') && box(w.yi('characters.0.title')).checked && !w.yi('characters.0.title').has('off') && J(tally()) === J(full), '折子上整件勾回来，稿上跟着：' + J(tally()));

    // ———— 手改过的，会撞上；改成一样的，朱字撤下 ————
    doc.set(['characters', 0, 'title'], '太尉', '手改', { origin: 'characters.0.title' });
    const no = (p) => { const y = w.yi(p); return !!y && !y.find((e) => e.has('ws-yi-no')).hidden; };
    check(no('characters.0.title') && !w.at('characters.0.title').has('qu'), '手改成了太尉：说照落会撞上，墨字上不再划');
    doc.set(['characters', 0, 'title'], '丞相', '手改', { origin: 'characters.0.title' });
    check(!w.yi('characters.0.title'), '手改成了与国师一样的：没有可改的了，朱字撤下');
    doc.undo();
    doc.undo();
    check(!no('characters.0.title') && w.at('characters.0.title').has('qu') && J(doc.scenario) === before, '撤回来，还是原先的样子');

    // ———— 认人不认座：前头插进一位 ————
    doc.insert(['characters'], 0, person('c0', '戊', '御史'), '添人物');
    check(!w.yi('characters.0.title'), '前头插进一位：他名下没有朱字');
    w.see('甲');
    check(w.at('characters.1.title') && w.yi('characters.1.title').textContent.includes('丞相'), '点「看」翻到的还是甲，朱字在他名下');
    doc.undo();

    // ———— 要添的一条、要删的一条 ————
    check(w.rows() === '丁,甲,乙,丙,己', '要添的一位排在名录最前头：' + w.rows());
    w.see('丁');
    const read = w.page((e) => e.has('ws-read')).map((e) => e.textContent).join();
    check(read.includes('主事') && w.page((e) => e.has('ag-why'))[0].textContent.startsWith('按门下缺一个掌文书的') && w.page((e) => e.has('ws-dhead'))[0].textContent.includes('拟添') && !w.page((e) => e.tagName === 'TEXTAREA' && e.value === NEW.bio).length, '新人物整页是朱字，只看不写，打头是为什么添：' + read);
    w.see('丙');
    check(w.page((e) => e.has('ws-dhead'))[0].has('qu') && w.page((e) => e.has('ws-yi')).some((e) => e.textContent.includes('删去这一条')), '要删的一位：名上划一道，写着删去这一条');

    // ———— 只列动到的 ————
    const only = () => w.page((e) => e.has('ws-yi-only'))[0];
    check(only().textContent.includes('3'), '名录顶上记着动到几位：' + only().textContent);
    only().click();
    check(w.rows() === '丁,甲,丙', '点一下，名录里只剩动到的：' + w.rows());
    only().click();

    // ———— 小表：改的写在格里，删的、添的写在行首 ————
    w.see('前军');
    const trs = w.page((e) => e.tagName === 'TR' && e.dataset.path && e.dataset.path.startsWith('military.initialTroops.0.composition.'));
    check(trs.length === 3 && trs[1].has('qu') && trs[2].has('xin'), '两行原来的、一行要添的；要删的划了一道：' + trs.map((e) => e.className).join());
    const lead = (tr) => tr.children[0].find((e) => e.has('ws-yi'));
    check(/180/.test(trs[0].children[1].textContent) && lead(trs[1]).textContent.includes('删去') && lead(trs[2]).textContent.includes('车兵'), '数目写在那一格底下，删的、添的勾在行首');

    // ———— 区划树 ————
    w.see('丙州');
    const nodes = w.page((e) => e.has('ws-tnode'));
    check(nodes.find((e) => e.textContent.includes('丙州')).has('xin') && nodes.find((e) => e.textContent.includes('乙州')).has('qu'), '树上：要添的一处朱字，要删的一处划一道');
    check(w.page((e) => e.has('ws-dhead'))[0].textContent.includes('丙州'), '点「看」就翻到要添的那一处');

    // ———— 尚缺的一样 ————
    w.see('开场引子');
    check(w.yi('openingHook') && w.yi('openingHook').textContent.includes('山雨欲来'), '卷里原来没有的一项，写在「尚缺」那一行底下');

    // ———— 看着要添的一位落笔 ————
    w.see('丁');
    only().click();
    button(st.folio.acts, '落笔').click();
    await until(() => !st.folio, '落笔');
    const sc = doc.scenario;
    check(sc.characters.map((c) => c.name).join() === '甲,乙,己,丁' && sc.characters[0].title === '丞相' && sc.characters[0].stress === 35 && sc.openingHook === '山雨欲来。', '落下去的正是朱字写着的那几样');
    check(J(sc.military.initialTroops[0].composition.map((c) => c.count)) === '[180,120]' && sc.adminHierarchy.player.divisions[0].children.map((d) => d.name).join() === '甲州,丙州', '小表与区划也是');
    check(!w.page((e) => e.has('ws-yi') || e.has('xin')).length && !w.rail() && w.rows() === '甲,乙,己,丁', '落了笔，朱字都抹去，名录照旧列全：' + w.rows());
    check(session.ui.chapter === 'peopleLineages' && w.page((e) => e.has('ws-dhead'))[0].textContent.includes('丁') && w.page((e) => e.tagName === 'TEXTAREA' && e.value === NEW.bio).length === 1, '落下去还看着丁，这回写得动了');

    // ———— 几位一样的一处并作一条：点「看」，名录里只列这几位 ————
    await w.say(...[0, 1, 3].map((i) => put('characters.' + i + '.loyalty', 72)));
    check(w.rows() === '甲,乙,己,丁', '新一份折子上来，名录不接着上回收窄：' + w.rows());
    w.items().find((it) => it.has('bundle')).find((e) => e.has('ag-see')).click();
    check(w.rows() === '甲,乙,丁' && /72/.test(w.yi('characters.0.loyalty').textContent), '一条条翻着看的就是这几位：' + w.rows());

    // ———— 套在里头的一行：点「看」要圈的正是它 ————
    await w.say(push('military.initialTroops.0.composition', { type: '水手', count: 40 }));
    const go = shell.navigate;
    let to = null;
    shell.navigate = (x) => { to = x; go(x); };
    w.see('前军');
    shell.navigate = go;
    check(w.at(to.at) && w.at(to.at).tagName === 'TR' && w.at(to.at).textContent.includes('水手'), '翻过去，要圈的正是那一行：' + J(to));

    // ———— 接着再说一句：国师动着手，上一份的朱字先抹去；放弃、另起话头，也抹去 ————
    check(await w.say(put('characters.1.title', '尚书左丞')) === 0, '国师又动手了，上一份折子的朱字先抹去');
    for (const [how, act] of [['放弃', () => button(st.folio.acts, '放弃').click()], ['另起话头', () => button(shell.el.find((e) => e.has('ag-head')), '新话').click()]]) {
      await w.say(put('characters.1.title', '尚书左丞' + how));
      w.see('乙');
      check(w.yi('characters.1.title').textContent.includes('尚书左丞'), how + '之前，朱字在');
      act();
      await until(() => !st.folio || (all(document.body, (e) => e.has('q-juan')).length && (button(document.body, '扔掉') || { click() {} }).click(), !st.folio), how);
      await tick(20);
      check(!w.page((e) => e.has('ws-yi')).length && !w.rail(), how + '以后，稿上一处朱字不留：' + w.rail());
    }
    w.close();
    console.log('[smoke-workshop-newui-onpage] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
