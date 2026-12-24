#!/usr/bin/env node
// 新界面剧本工坊 · 存卷（web/ui/adapter/workshop.js 的卷宗、model/pages.js 的分页、外壳里存与暂存的次序）。
//   整卷存进去、读回来一字不差，键的先后也在；改一处只重写那一页，别的页照用；
//   几百下随机的改动，存一回读一回，回回与稿子一样；
//   一卷与它的暂存合用一套页，删哪头都不伤另一头，两头都删就一页不剩；
//   舆图一模一样地存着两份的（官方剧本都是），内存、库里都只留一份，改了哪份哪份自己誊出去；
//   别的窗口其间存过、写到一半写不进、早先整卷存的：都不丢不串；
//   存着的时候接着写，后写的还算没存。
// 在假文档、假本机库上跑真的适配层与外壳。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');

const ROOT = path.resolve(__dirname, '..', '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-store] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

(async () => {
  installFakeDom();
  const hand = installFakeIdb(), pages = () => [...hand.db('tm-workshop').get('body').keys()].filter((k) => k.includes('\n'));
  // 做一件事，回它写了几页
  const wrote = async (fn) => { hand.wrote = []; await fn(); return hand.wrote.filter((k) => k.includes('\n')).length; };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-store-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js']);
    const src = await load('ui/adapter/workshop.js'), { createDoc } = await load('ui/workshop/model/doc.js');
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js');
    const read = async (id) => J((await src.loadProject(id)).scenario);

    // ———— 天启整卷 ————
    const file = fs.readdirSync(path.join(ROOT, 'scenarios')).find((f) => f.startsWith('天启') && f.endsWith('（官方）.json'));
    const full = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
    full.mapData = JSON.parse(J(full.map));   // 开卷用的官方脚本里，舆图是一模一样的两份
    const text = J(full), doc = createDoc(full), id = 'wsp-one', draft = src.DRAFT + id, keep = {};
    check(doc.scenario.map === doc.scenario.mapData && J(doc.scenario) === text, '一模一样的两份舆图并作一份，稿子一字不差');
    const put = (to, more) => src.saveProject(Object.assign({ id: to, scenario: doc.scenario, keep }, more));
    await put(id, { source: { kind: 'official', ref: 'x', label: '底本' } });
    const all = pages().length, long = Math.max(...pages().map((k) => hand.db('tm-workshop').get('body').get(k).json.length));
    check(all > 15 && all * 400000 < text.length && long < 700000, '整卷装成 ' + all + ' 页（两份舆图只装一份），最长的一页 ' + long + ' 字');
    const back = (await src.loadProject(id)).scenario;
    check(J(back) === text && back.map === back.mapData, '读回来一字不差，键的先后也在；两份舆图还是共用的一份');
    const at = doc.scenario.map.regions.length >> 1;
    doc.set(['map', 'regions', at, 'name'], '新名');
    check((await wrote(() => put(id))) === 1, '改一处地名，只重写它那一页');
    const now = (await src.loadProject(id)).scenario;
    check(J(now) === J(doc.scenario) && pages().length === all + 1, '另一份舆图还是原来的名：旧的那页它还用着，别的页两份照样共用');
    check(now.mapData.regions[at].name !== '新名' && now.map.regions[0] === now.mapData.regions[0], '读回来，没改过的地块两份舆图仍是同一块');
    doc.set(['mapData', 'regions', at, 'name'], '新名');
    check((await wrote(() => put(id))) === 1 && pages().length === all + 1 && (await read(id)) === J(doc.scenario), '另一份也改了：旧的那页谁都不用，删了');
    doc.insert(['characters'], 0, { name: '新添的人' });
    doc.set(['overview'], '改了概述');
    check((await wrote(() => put(id))) <= 3 && (await read(id)) === J(doc.scenario), '列首添一个人、改一段概述：后头的页不必跟着挪');
    // 开卷读来的，头一回存就省得下来
    const again = await src.loadProject(id), book = createDoc(again.scenario);
    book.set(['characters', 1, 'title'], '换了职');
    check((await wrote(() => src.saveProject({ id, scenario: book.scenario, keep: again.keep }))) === 1 && (await read(id)) === J(book.scenario), '重开的一卷，头一回存也只写改过的');

    // 开卷就改、改了才头一回存：两份舆图各是各的了，没改过的地块还是装一回
    const raw = createDoc(JSON.parse(text));
    raw.set(['map', 'regions', at, 'name'], '新名');
    check((await wrote(() => src.saveProject({ id: 'wsp-raw', scenario: raw.scenario }))) === all + 1 && (await read('wsp-raw')) === J(raw.scenario), '改了一份舆图才头一回存：只比一份多装一页');
    await src.deleteProject('wsp-raw');
    // 列尾是个没有值的空位，后来去掉了
    const gap = {}, odd = { list: ['甲'.repeat(300000), '乙'.repeat(300000), undefined] };
    await src.saveProject({ id: 'wsp-odd', scenario: odd, keep: gap });
    await src.saveProject({ id: 'wsp-odd', scenario: { list: odd.list.slice(0, 2) }, keep: gap });
    check(JSON.parse(await read('wsp-odd')).list.length === 2, '列短了一截：长的那一页不照用');
    await src.deleteProject('wsp-odd');

    // ———— 别的窗口其间存过：前面那一份的页有的已经删了，不能照用 ————
    doc.set(['overview'], '这个窗口又改');
    check((await wrote(() => put(id))) >= all && (await read(id)) === J(doc.scenario), '别的窗口存过一回：这边整卷重装，读回来是这边的');

    // ———— 与暂存合用一套页 ————
    doc.set(['characters', 0, 'title'], '暂存里改的');
    check((await wrote(() => put(draft, { source: { projectId: id } }))) === 1 && (await read(draft)) === J(doc.scenario), '存过的一卷再暂存，只多写改过的那一页');
    const saved = await read(id), n = pages().length;
    check(saved !== J(doc.scenario), '暂存不动存好的那一份');
    check((await wrote(() => put(id))) === 0 && (await read(id)) === J(doc.scenario), '暂存过的再存卷，一页都不必写');
    await src.deleteProject(draft);
    check((await read(id)) === J(doc.scenario) && pages().length < n, '弃去暂存：存好的那一卷一页不缺，用不着的页收走了');
    check((await wrote(() => put(draft))) === 0, '存好之后又暂存，照用存好的页');
    await src.deleteProject(id);
    check((await read(draft)) === J(doc.scenario) && (await src.listProjects()).length === 1, '删了存的那一卷，暂存还读得全');

    // ———— 写到一半写不进 ————
    const before = await read(draft), held = pages().sort().join();
    doc.transact('大改', (tx) => { for (let i = 0; i < doc.scenario.map.regions.length; i += 9) tx.set(['map', 'regions', i, 'name'], '第' + i); });
    let left = 3;
    hand.spoil = (table, row) => table === 'body' && row.id.includes('\n') && --left < 0;
    let err = null;
    await put(draft).catch((e) => { err = e; });
    hand.spoil = null;
    check(err && (await read(draft)) === before && pages().sort().join() === held, '写到第四页写不进：报出来，库里还是上回那一份，不留半截');
    // 稿子里混进写不成 JSON 的东西：前头几页写了，后头写不成
    err = null;
    await src.saveProject({ id: draft, scenario: Object.assign({}, doc.scenario, { overview: '又改', zz: 10n }), keep }).catch((e) => { err = e; });
    check(err && (await read(draft)) === before && pages().sort().join() === held, '稿子写到一半写不成：也整个作罢');
    await put(draft);
    check((await read(draft)) === J(doc.scenario), '再存一回就好了');
    hand.db('tm-workshop').get('body').delete(pages()[3]);
    err = null;
    await src.loadProject(draft).catch((e) => { err = e; });
    check(err && /少了一页/.test(err.message), '库里真缺了一页：说出来，不拿残卷充数');
    await src.deleteProject(draft);
    check(!pages().length && !(await src.listProjects()).length, '两头都删了，一页不剩');

    // ———— 早先整卷存的 ————
    hand.db('tm-workshop').get('meta').set('old', { id: 'old', name: '旧稿', updatedAt: '2026-12-01', source: { kind: 'blank' }, createdAt: '2026-11-01' });
    hand.db('tm-workshop').get('body').set('old', { id: 'old', scenario: { name: '旧稿', characters: [{ name: '甲' }] } });
    const old = await src.loadProject('old');
    const meta = await src.saveProject({ id: 'old', scenario: Object.assign({}, old.scenario, { era: '某年' }), keep: old.keep });
    check(J(old.scenario) === '{"name":"旧稿","characters":[{"name":"甲"}]}' && meta.createdAt === '2026-11-01' && meta.source.kind === 'blank' && (await read('old')) === '{"name":"旧稿","characters":[{"name":"甲"}],"era":"某年"}', '早先整卷存的照样打开，存过一回就换成分页的');
    await src.deleteProject('old');

    // ———— 随机改几百下 ————
    let seed = 73;
    const rand = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); };
    const bulk = (k) => String.fromCharCode(0x4e00 + rand(900)).repeat(k), row = () => ({ id: rand(1e6), note: bulk(rand(4) ? 9000 : 130000), at: [rand(9), null] });
    const wild = createDoc({ id: 'w', list: Array.from({ length: 12 }, row), deep: { big: { 甲: { rows: Array.from({ length: 5 }, row) }, 乙: 1, 丙: bulk(420000) }, note: '' }, tail: 0, none: undefined }), kept = {};
    let total = 0;
    for (let turn = 0; turn < 36; turn++) {
      for (let k = rand(4); k >= 0; k--) {
        const list = rand(2) ? ['list'] : ['deep', 'big', '甲', 'rows'], len = wild.get(list).length, how = rand(8);
        if (how < 2) wild.insert(list, rand(len + 1), row()); else if (how < 4 && len) wild.remove(list.concat(rand(len))); else if (how === 4 && len > 1) wild.move(list, rand(len), rand(len));
        else if (how === 5) wild.undo(); else if (how === 6) wild.set(['tail'], rand(9)); else if (len) wild.set(list.concat(rand(len), 'at', rand(2)), rand(99));
      }
      total += await wrote(() => src.saveProject({ id: turn % 5 ? 'wild' : src.DRAFT + 'wild', scenario: wild.scenario, keep: kept }));
      const back = await read(turn % 5 ? 'wild' : src.DRAFT + 'wild');
      if (back !== J(wild.scenario)) throw new Error('[smoke-workshop-newui-store] FAIL 第 ' + turn + ' 回存了再读，与稿子不一样');
    }
    check(total < 36 * 4, '随机改几百下，存 36 回，回回读来一样；一共才写 ' + total + ' 页');
    for (const x of ['wild', src.DRAFT + 'wild']) await src.deleteProject(x);

    // ———— 写回游戏：游戏把 player 名下的地认作主角的，不管记的是谁 ————
    {
      const land = (f, n) => ({ factionId: f, factionName: { fa: '甲方', fb: '乙方', fc: '丙方' }[f], divisions: [{ id: 'd-' + f + n, name: f + n }] });
      const facs = [{ id: 'fa', name: '甲方' }, { id: 'fb', name: '乙方' }, { id: 'fc', name: '丙方' }];
      window.P = { scenarios: [] }; window.startGame = () => {};
      const sent = async (tree, who) => { const sc = createDoc({ id: 'mine', name: '小卷', factions: facs, playerInfo: who, adminHierarchy: tree }).scenario, was = J(sc); await src.installToGame(sc); check(J(sc) === was, '写回游戏，稿子不动'); return window.P.scenarios[0].adminHierarchy; };
      const roots = (t) => J(Object.entries(t).map(([k, r]) => [k, r.factionId, r.divisions.map((d) => d.id)]));
      const tree = { player: land('fa', 1), fb: land('fb', 1), fc: land('fc', 1) }, was = J(tree);
      check(J(await sent(tree, { factionId: 'fa', factionName: '甲方' })) === was, '本来就对的，一字不改');
      check(roots(await sent(tree, { factionId: 'fb' })) === J([['player', 'fb', ['d-fb1']], ['fc', 'fc', ['d-fc1']], ['fa', 'fa', ['d-fa1']]]), '换玩乙方：乙方的地归到 player 名下，甲方的挪回自己的编号');
      check(roots(await sent({ 甲方: { divisions: [{ id: 'x' }] }, 乙方: { divisions: [{ id: 'y' }] } }, { factionName: '乙方' })) === J([['player', 'fb', ['y']], ['甲方', undefined, ['x']]]), '区划按势力的名字立着的：照样认得出');
      check(roots(await sent({ player: land('fa', 1), fa: land('fa', 2) }, { factionId: 'fc' })) === J([['fa', 'fa', ['d-fa1', 'd-fa2']]]), '主角一方没有地：player 名下空着，原主的两棵并作一棵');
      check(roots(await sent(tree, {})) === roots(tree), '没定主角的：不动');
      delete window.P; delete window.startGame;
    }

    // ———— 外壳：存着的时候接着写 ————
    await src.saveProject({ id: 'wsp-two', name: '小卷', scenario: { name: '小卷', overview: '起', characters: [], factions: [] }, source: { kind: 'blank' } });
    const shell = createShell({ session: { doc: null, ui: newUiState() }, extensions: {} });
    const mine = await (async () => { for (let i = 0; i < 400; i++) { const b = shell.el.find((e) => e.tagName === 'BUTTON' && /小卷/.test(e.textContent)); if (b) return b; await new Promise((r) => setTimeout(r, 5)); } throw new Error('书架上没有这一卷'); })();
    mine.click();
    for (let i = 0; i < 400 && !shell.doc; i++) await new Promise((r) => setTimeout(r, 5));
    const typed = (t) => shell.doc.set(['overview'], t, '写概述', { coalesce: 'overview', origin: {} });
    typed('起头');
    const one = shell.save({ quiet: true });
    await Promise.resolve();
    typed('起头又写');   // 接着打字：同一格、同一口气
    await one;
    check(JSON.parse(await read('wsp-two')).overview === '起头' && shell.doc.dirty(), '存的是动手那一刻的样子，其间写的还算没存');
    await Promise.all([shell.save({ quiet: true }), shell.save({ quiet: true })]);
    check(JSON.parse(await read('wsp-two')).overview === '起头又写' && !shell.doc.dirty(), '再存一回就都存了');
    typed('掩卷前写的');
    await shell.close({ quiet: true });
    check(JSON.parse(await read(src.DRAFT + 'wsp-two')).overview === '掩卷前写的' && JSON.parse(await read('wsp-two')).overview === '起头又写', '掩卷时暂存一份，存好的那份不动');

    console.log('[smoke-workshop-newui-store] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
