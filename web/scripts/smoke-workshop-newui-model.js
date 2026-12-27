#!/usr/bin/env node
// 新界面剧本工坊 · 模型层（web/ui/workshop/model/）：拿真官方剧本实跑。
//   工作本：改值 / 增删挪 / 删键后撤销键序复原 / 打字合并成一笔 / 事务出错整笔回滚 / 撤销到底与原卷逐字相同 / 租约 / 存卷标记；
//   国师整笔（replaceKeys）与舆图路径清单（applyPaths）可撤销；
//   分章与 editor-reset-inventory.js 同一份分法（逐键对照），每个顶层键恰归一章；
//   随机改几百下（撤销、重做、跳转都在内）与笨办法的抄本步步一致，其间取的快照不跟着变；
//   两种写法（天启数组变量、绍宋分类变量、递归区划、timeline 两种形状）逐条读出且路径可回读；
//   改动折子归组、配中文字段名；集合整形不改方言（timeline {past,future} 不动）。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-model] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const readScenario = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', name), 'utf8'));

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-model-'));
  try {
    const loadAt = copyModules(dir, ['ui/workshop/model/doc.js', 'ui/workshop/model/catalog.js', 'ui/workshop/model/dialect.js', 'ui/workshop/model/folio.js', 'ui/workshop/model/align.js', 'ui/workshop/model/path.js']);
    const load = (f) => loadAt('ui/workshop/model/' + f + '.js');
    const { createDoc } = await load('doc');
    const catalog = await load('catalog');
    const dialect = await load('dialect');
    const folio = await load('folio');
    const { diff, merge } = await load('align');
    const { copy, transcribe } = await load('settle');
    const P = await load('path');

    // ———— 工作本：天启官方剧本 ————
    const tianqi = readScenario('天启七年·九月（官方）.json');
    const originalText = J(tianqi);
    const work = JSON.parse(originalText);
    work._workshopOrphanNote = '编辑器不认识的键';
    const withOrphan = J(work);
    const doc = createDoc(work, { name: tianqi.name });
    const changes = [];
    doc.on('change', (c) => changes.push(c));

    const name0 = doc.get('characters.0.name');
    doc.set('characters.0.name', name0 + '·改', '改名');
    check(doc.get('characters.0.name') === name0 + '·改' && doc.scenario.characters[0].name === name0 + '·改', '改值落在工作本的那条路径上');
    check(changes.length === 1 && changes[0].kind === 'edit' && changes[0].paths[0] === 'characters.0.name', '改值发一次变更，带路径：' + J(changes[0] && changes[0].paths));

    const facCount = doc.scenario.factions.length;
    const fresh = catalog.newEntity('factions', doc.scenario.factions, doc.scenario);
    check(fresh.name === '新势力' && /^fac_/.test(fresh.id) && fresh.sid === tianqi.id && !doc.scenario.factions.some((f) => f.id === fresh.id), '新势力照同列骨架：名、fac_ 前缀新 id、sid 随卷：' + fresh.id);
    check(Object.keys(fresh).length === Object.keys(doc.scenario.factions[0]).length, '新条目与同列首条键数相同');
    doc.insert('factions', null, fresh, '新增势力');
    check(doc.scenario.factions.length === facCount + 1 && doc.scenario.factions[facCount] === fresh, '新增挂到列尾');

    const evCount = doc.scenario.events.length;
    const ev2 = doc.scenario.events[2];
    doc.remove('events.1', '删事件');
    check(doc.scenario.events.length === evCount - 1 && doc.scenario.events[1] === ev2, '删数组项：后面的顶上来');

    const c3 = doc.scenario.characters[3];
    doc.move('characters', 3, 0, '挪人物');
    check(doc.scenario.characters[0] === c3, '挪动：第四个到最前');

    const govKeys = Object.keys(doc.scenario.government);
    doc.remove('government.selectionSystem', '删键');
    check(!('selectionSystem' in doc.scenario.government), '删对象键');

    doc.set('playerInfo.workshopNote', '新键', '加键');
    check(doc.get('playerInfo.workshopNote') === '新键', '加新键');

    let threw = false;
    try {
      doc.transact('半截', (tx) => { tx.set('name', '半截改名'); tx.set('no.such.parent', 1); });
    } catch (_err) { threw = true; }
    check(threw && doc.scenario.name === tianqi.name, '事务中途出错：已做的那步整笔回滚，剧本名没变');
    check(doc.editCount() === 6, '六笔编辑记入撤销栈：' + doc.editCount());

    // 打字合并：同一处、同一合并键、短时内只记一笔
    const before = doc.editCount();
    doc.set('background', 'a', '改背景', { coalesce: 'bg' });
    doc.set('background', 'ab', '改背景', { coalesce: 'bg' });
    doc.set('background', 'abc', '改背景', { coalesce: 'bg' });
    check(doc.editCount() === before + 1 && doc.get('background') === 'abc', '连打三次只记一笔');
    doc.undo();
    check(doc.get('background') === tianqi.background, '撤这一笔回到打字前的原文');

    // 开场白存着两份（一份开局时玩家读，一份给推演）：一字不差时改了头一份，后一份在同一笔里跟着改；写得不一样了，各管各的
    const pair = { name: '卷', opening: '风起', openingText: '风起' }, two = createDoc(copy(pair)), both = () => two.get('opening') + '｜' + two.get('openingText');
    two.set('opening', '风起云', '改', { coalesce: 'o' });
    two.set('opening', '风起云涌', '改', { coalesce: 'o' });
    check(both() === '风起云涌｜风起云涌' && two.editCount() === 1, '连打几次，两份一齐改，仍记一笔：' + both());
    two.undo();
    check(J(two.scenario) === J(pair), '撤回：两份一齐回去');
    two.redo();
    two.replaceKeys(Object.assign(copy(two.scenario), { opening: '国师写的' }), ['opening'], '国师：开场白');
    check(both() === '国师写的｜国师写的', '国师改的也跟：' + both());
    two.set('openingText', '给推演的', '另写');
    two.set('opening', '又改', '改');
    check(both() === '又改｜给推演的', '另写了一份的，不再跟：' + both());

    // 租约
    const lease = doc.lease();
    check(doc.isLeaseCurrent(lease) && doc.isLeaseCurrent(lease, true), '刚取的租约：同卷、未改');
    doc.set('era', doc.get('era') + '·', '改时代');
    check(doc.isLeaseCurrent(lease) && !doc.isLeaseCurrent(lease, true), '改过之后：仍是同卷，但不再「未改」');
    check(!doc.isLeaseCurrent({ doc: 'other', revision: lease.revision }), '别的卷的租约不认');
    doc.undo();

    // 存卷标记
    check(doc.dirty(), '有改动：未存');
    doc.markSaved();
    check(!doc.dirty(), '存过：干净');
    doc.undo();
    check(doc.dirty(), '撤一笔：又和存的不一样');
    doc.redo();
    check(!doc.dirty(), '重做回来：又是存的那样');

    // 撤销到底：与带孤键的原卷逐字相同（键序、孤键都在）
    while (doc.canUndo()) doc.undo();
    check(J(doc.scenario) === withOrphan, '撤销到底：与原卷逐字相同');
    check(J(Object.keys(doc.scenario.government)) === J(govKeys), '删键撤回：键序复原');
    check(doc.scenario._workshopOrphanNote === '编辑器不认识的键', '孤键始终随档');
    while (doc.canRedo()) doc.redo();
    check(doc.get('characters.0') === c3 && doc.get('characters.1.name') === name0 + '·改' && doc.scenario.factions.length === facCount + 1 && doc.get('playerInfo.workshopNote') === '新键', '全部重做回来（改名的那位因挪动排到第二）');
    const exported = JSON.parse(doc.toJSON());
    check(J(Object.keys(exported)) === J(Object.keys(work)), '导出：顶层键序与原卷一致');
    check(exported._workshopOrphanNote === '编辑器不认识的键' && J(exported.map) === J(tianqi.map), '导出：孤键与没动的地图原样');

    // 国师整笔：只换列出的顶层键，可一笔撤回
    const doc2 = createDoc(JSON.parse(originalText));
    const charsRef = doc2.scenario.characters;
    const next = JSON.parse(originalText);
    next.characters[0].bio = '国师改的小传';
    next.characters.push({ name: '国师新增' });
    doc2.replaceKeys(next, ['characters'], '国师：补小传', { meta: { request: '补小传' } });
    check(doc2.scenario.characters === next.characters && doc2.scenario.factions !== next.factions, '国师整笔：只换列出的键，其余仍是原对象');
    check(doc2.history().done[0].kind === 'guoshi' && doc2.history().done[0].label === '国师：补小传', '记作一笔国师改动');
    doc2.undo();
    check(doc2.scenario.characters === charsRef && J(doc2.scenario) === originalText, '撤回国师整笔：回到原来那个对象');

    // 舆图路径清单
    const region0 = doc2.get('map.regions.0');
    const mapNext = { map: { regions: [Object.assign({}, region0, { name: '新名' })] } };
    doc2.applyPaths(mapNext, ['map.regions.0.name'], '改地名');
    check(doc2.get('map.regions.0.name') === '新名' && doc2.history().done[0].kind === 'atlas', '舆图路径清单：只写那条路径，记作舆图改动');
    doc2.undo();
    check(J(doc2.scenario) === originalText, '撤回舆图改动');
    // 清单里删同一列的末几项（清单按前后排）：先删的会挪动后删的下标——照前后删，会删掉 3 而留下 4
    const doc3 = createDoc({ id: 'x', list: [1, 2, 3, 4] });
    doc3.applyPaths({ id: 'x', list: [1, 2] }, [['list', 2], ['list', 3]], '删末两项');
    check(J(doc3.scenario.list) === '[1,2]', '路径清单删同一列末两项：删的正是 3、4：' + J(doc3.scenario.list));
    doc3.undo();
    check(J(doc3.scenario.list) === '[1,2,3,4]', '撤回：四项复原');
    // 清单在列尾添项（绘地新设一道、新添一处）：撤回要把列缩回去——留个空位，读图时 new Map 当场出错
    const doc4 = createDoc({ id: 'y', list: [1] });
    doc4.applyPaths({ id: 'y', list: [1, 2, 3] }, [['list', 1], ['list', 2]], '添两项');
    check(J(doc4.scenario.list) === '[1,2,3]', '路径清单在列尾添两项');
    doc4.undo();
    check(doc4.scenario.list.length === 1, '撤回列尾添项：列缩回一项，不留空位（长 ' + doc4.scenario.list.length + '）');
    doc4.redo();
    check(J(doc4.scenario.list) === '[1,2,3]', '重做：两项又添上');

    // ———— 分章：与盘点脚本同一份分法 ————
    const inv = require(path.join(WEB, 'scripts', 'editor-reset-inventory.js'));
    check(inv.RESET_BLUEPRINT_MODULES.length === catalog.CHAPTERS.length, '九章：章数一致');
    for (const m of inv.RESET_BLUEPRINT_MODULES) {
      const c = catalog.chapterById(m.id);
      check(c && J(c.keys) === J(m.topLevelKeys), '章「' + m.id + '」的顶层键与盘点脚本逐个相同');
    }
    const shaosong = readScenario('绍宋·建炎元年八月（官方）.json');
    const tang = readScenario('晚唐·开成五年（官方）.json');
    for (const [label, sc] of [['天启', tianqi], ['绍宋', shaosong], ['晚唐', tang]]) {
      const seen = [];
      for (const c of catalog.CHAPTERS.concat([catalog.MISC])) seen.push(...catalog.chapterKeys(sc, c.id).present);
      check(seen.length === Object.keys(sc).length && new Set(seen).size === seen.length, label + '：每个顶层键恰归一章（' + seen.length + ' 键）');
    }
    check(catalog.chapterKeys(tianqi, 'misc').present.length === 0, '天启的键全在九章里');
    const miscS = catalog.chapterKeys(shaosong, 'misc').present;
    check(miscS.includes('_adminNote') && miscS.includes('memorials') && miscS.every((k) => catalog.chapterOf(k) === 'misc'), '绍宋九章外的键归杂项（不藏）：' + miscS.slice(0, 6).join('、'));
    check(catalog.topTitle('playerInfo') === '主角' && catalog.topTitle('memorials') === '开局章奏', '顶层中文名：主角、开局章奏');
    check(catalog.fieldLabel('loyalty', 'character') === '忠诚' && catalog.fieldLabel('leader', 'faction') === '首领' && catalog.fieldLabel(2, 'event') === '第3项', '字段中文名按语境取');
    check(catalog.entityTitle('relations', { from: '甲', to: '乙' }) === '甲 — 乙' && catalog.entityTitle('x', {}, 4) === '第5项', '条目名：关系两端、无名按序');
    check(catalog.entityTitle('personalGoals', { id: 'goal_1', type: 'protect', longTerm: '守住祖宗江山' }) === '守住祖宗江山' && catalog.entityTitle('politicalRules', { id: 'x-council', kind: 'treaty', status: 'active' }, 1) === '第2项', '没有名目的：取它写着的话；只有编号、代号的说第几项');

    // ———— 两种写法 ————
    const tRows = dialect.variableRows(tianqi);
    check(tRows.length === tianqi.variables.length && tRows.every((r) => P.get(tianqi, r.path) === r.item), '天启数组变量逐条，路径可回读');
    const sRows = dialect.variableRows(shaosong);
    const sCount = Object.values(shaosong.variables).filter(Array.isArray).reduce((n, l) => n + l.length, 0);
    check(sRows.length === sCount && sRows.every((r) => P.get(shaosong, r.path) === r.item) && sRows[0].kindLabel === '基础', '绍宋分类变量逐条（' + sCount + '），带分类名，路径可回读');
    check(J(dialect.describe(tianqi)) === J({ variables: 'list', globalRules: 'text', timeline: 'pastFuture' }) && J(dialect.describe(shaosong)) === J({ variables: 'kinded', globalRules: 'list', timeline: 'pastFuture' }) && dialect.describe(tang).timeline === 'list', '写法识别：天启、绍宋、晚唐');
    const trees = dialect.adminTrees(shaosong);
    const flat = trees.flatMap((t) => dialect.flattenTree(t.nodes));
    check(trees.length === Object.keys(shaosong.adminHierarchy).length && flat.length > 100 && flat.every((n) => P.get(shaosong, n.path) === n.node), '绍宋区划逐棵逐层（' + flat.length + ' 节点），路径可回读');
    check(flat.some((n) => n.depth > 0), '递归区划有下级');
    // 是哪一方的树，各卷写法不一；认不出时原来把 player、势力编号露在页上
    const ways = { playerInfo: { factionName: '甲朝' }, factions: [{ id: 'f2', name: '乙国' }], adminHierarchy: { player: { divisions: [{ name: '京畿' }] }, f2: { divisions: [] }, x: { name: '丙部', divisions: [] }, y: { factionName: '丁镇', name: '旧名', divisions: [] } } };
    check(J(dialect.adminTrees(ways).map((t) => t.factionName)) === J(['甲朝', '乙国', '丙部', '丁镇']) && catalog.pathLabel(ways, 'adminHierarchy.player.divisions.0') === '行政区划 · 甲朝「京畿」', '区划的一棵树说得出是哪一方：写 name 的、只有编号的、只记在 player 下的都认得');
    const tl = dialect.timelineRows(tianqi);
    check(tl.length === tianqi.timeline.past.length + tianqi.timeline.future.length && tl.every((r) => P.get(tianqi, r.path) === r.item), '天启 timeline 两段逐条');

    // ———— 改动折子 ————
    const base = JSON.parse(originalText);
    const draft = JSON.parse(originalText);
    draft.characters[5].loyalty = 1;
    draft.characters[5].career = (draft.characters[5].career || []).concat([{ title: '新职' }]);
    draft.characters.push({ name: '新人', faction: '明朝廷' });
    draft.government.name = '新政体名';
    draft.factions.splice(1, 1);
    const diffs = diff(base, draft);
    const groups = folio.groupDiffs(diffs, base, draft);
    const g5 = groups.find((g) => g.key === 'characters.5');
    check(g5 && g5.entity && g5.title === '人物 · ' + base.characters[5].name, '同一人物的改动归一组，组名带人名：' + (g5 && g5.title));
    check(g5.rows.some((r) => r.label === '忠诚' && r.before === base.characters[5].loyalty && r.after === 1), '字段中文名：忠诚，前后值');
    check(g5.rows.some((r) => /^仕途履历 › /.test(r.label)), '嵌套字段：仕途履历 › …');
    const gNew = groups.find((g) => g.top === 'characters' && g.status === 'added');
    check(gNew && gNew.title === '人物 · 新人' && gNew.rows.length === 1, '新增整条：组状态为新增');
    const gFac = groups.filter((g) => g.top === 'factions');
    check(gFac.length === 1 && gFac[0].status === 'removed' && gFac[0].title === '势力 · ' + base.factions[1].name, '删去中间一方势力：只有这一方一组，后面的不算改过：' + J(gFac.map((g) => g.title)));
    const gGov = groups.find((g) => g.key === 'government');
    check(gGov && !gGov.entity && gGov.rows[0].label === '政体名', '配置类按顶层键归组，字段名：政体名');
    check(groups.reduce((n, g) => n + g.rows.length, 0) === diffs.length, '每条改动都在折子里');
    // 国师标了没把握的，照工具说明写成 characters[5].loyalty，也有按名字写的：都要落到那一行上（原先只认点号，「待核」从不亮）
    const doubts = folio.doubtsOf([{ path: 'characters[5].loyalty', reason: '史无明文' }, { path: 'characters.新人.birthYear', reason: '生年待考' }], draft);
    const marked = diffs.filter((d) => doubts(d).length);
    check(marked.length === 2 && marked[0].path === 'characters.5.loyalty' && J(doubts(marked[0])) === J([{ label: '', reason: '史无明文' }])
      && marked[1].type === 'added' && marked[1].after.name === '新人' && J(doubts(marked[1])) === J([{ label: '生年', reason: '生年待考' }]),
      '「待核」落在那两行上，带着缘由；整条新添的，说清是哪一项：' + J(marked.map((d) => [d.path, doubts(d)])));
    // 一方势力自己官署树里的改动：字段名链照官制称呼，官署、职位称名字（不是「第1项」）
    const fi = tang.factions.findIndex((f) => f && Array.isArray(f.officeTree) && f.officeTree[0] && Array.isArray(f.officeTree[0].positions) && f.officeTree[0].positions.length);
    const tDraft = JSON.parse(J(tang));
    tDraft.factions[fi].officeTree[0].positions[0].desc = '改过的简述';
    tDraft.factions[fi].officeTree[0].positions[0].monthlyPay = { money: 9, grain: 1, cloth: 0 };
    const tGroup = folio.groupDiffs(diff(tang, tDraft), tang, tDraft).find((g) => g.key === 'factions.' + fi);
    const dept = tang.factions[fi].officeTree[0], seat = dept.positions[0];
    const want = '本方官署 › ' + dept.name + ' › 职位 › ' + seat.name + ' › ';
    check(tGroup && tGroup.rows.length >= 2 && tGroup.rows.every((r) => r.label.startsWith(want) && !/[a-z]{3,}|第\d+项/i.test(r.label)) && tGroup.rows.some((r) => r.label === want + '简述'),
      '一方势力官署里的改动，字段名链：' + (tGroup ? tGroup.rows.map((r) => r.label).join('；') : '（没归到那一方）'));
    const live = merge(base, diffs.filter((d) => d.path !== 'government.name')).next;
    check(live.government.name === base.government.name && live.characters[5].loyalty === 1, '取舍：舍掉的那条不落');

    // ———— 定版：取走的快照往后不变 ————
    // 几百笔随机的改、添、删、挪、撤销、重做、跳转，对着一份笨办法改的抄本比，步步一字不差；其间取的快照一份都不许跟着变
    let seed = 20261223;
    const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const any = (deep = 2) => [() => rand(99), () => '字' + rand(99), () => (deep ? { n: rand(9), in: any(deep - 1) } : null), () => (deep ? [any(deep - 1), rand(9)] : true)][rand(4)]();
    const plot = () => ({ rows: Array.from({ length: 6 }, (_x, i) => ({ id: 'r' + i, tags: ['甲', '乙'], at: { x: i, ring: [[0, i], [i, 9]] } })), dict: { 东: { n: 1 }, 西: { n: 2 } }, note: '起' });
    const cold = (v) => v === null || typeof v !== 'object' || (Object.isFrozen(v) && Object.values(v).every(cold));
    const wild = createDoc(plot()), root = wild.scenario, states = [J(plot())], taken = [];
    let pos = 0, wrote = 0, plain = plot();
    for (let step = 0; step < 340; step++) {
      const turn = rand(10);
      if (turn < 2 && pos) { wild.undo(); pos--; } else if (turn === 2 && pos < states.length - 1) { wild.redo(); pos++; }
      else if (turn === 3 && rand(3) === 0) { pos = rand(states.length); const { done, undone } = wild.history(), all = done.concat(undone); wild.goTo(pos ? all[pos - 1].id : 'base'); }
      else {
        const segs = [];
        let box = plain;
        for (;;) { const kids = Object.keys(box).filter((k) => box[k] !== null && typeof box[k] === 'object'); if (!kids.length || (segs.length && !rand(3))) break; const k = kids[rand(kids.length)]; segs.push(Array.isArray(box) ? Number(k) : k); box = box[k]; }
        const n = wild.editCount(), v = any(), keys = Object.keys(box), k = keys[rand(keys.length)];
        if (Array.isArray(box)) {
          const i = rand(box.length), to = rand(box.length);
          if (!box.length || !rand(3)) { box.splice(i, 0, JSON.parse(J(v))); wild.insert(segs, i, v, '添'); }
          else if (!rand(3)) { box.splice(i, 1); wild.remove(segs.concat(i), '删'); }
          else if (i !== to) { box.splice(to, 0, box.splice(i, 1)[0]); wild.move(segs, i, to, '挪'); }
        } else if (k && !rand(4)) { delete box[k]; wild.remove(segs.concat(k), '去'); }
        else { const key = k && rand(2) ? k : '新' + rand(20); box[key] = JSON.parse(J(v)); wild.set(segs.concat(key), v, '改'); }
        if (wild.editCount() !== n) { wrote++; states.length = ++pos; states.push(J(plain)); }
      }
      if (J(root) !== states[pos]) throw new Error('[smoke-workshop-newui-model] FAIL 第 ' + step + ' 步与笨办法的抄本不一样：' + J(root).slice(0, 300) + ' / ' + states[pos].slice(0, 300));
      // 交进稿子的、改过的，底下处处定了版：谁就地去改，当场报错
      if (!Object.values(root).every(cold)) throw new Error('[smoke-workshop-newui-model] FAIL 第 ' + step + ' 步之后，稿子里有没定版的一层');
      plain = JSON.parse(states[pos]);
      if (step % 7 === 0) taken.push([wild.snapshot(), states[pos]]);
    }
    check(wild.scenario === root && wrote > 150, '改 ' + wrote + ' 笔，夹着撤销、重做、跳转，步步对得上');
    check(taken.every(([snap, text]) => J(snap) === text), '其间取的 ' + taken.length + ' 份快照，往后再改、撤、跳，一份都没跟着变');
    const keep = wild.snapshot();
    wild.set(['note'], '收', '改');
    check(wild.scenario.rows === keep.rows && wild.scenario.dict === keep.dict && keep.note !== '收', '没动到的几块，快照与工作本用的就是同一份');

    // ———— 集合整形：不改方言 ————
    const shaped = JSON.parse(originalText);
    shaped.characters.push(JSON.stringify({ name: '双编码' }));
    shaped.characters.push('读不懂');
    shaped.goals = { 0: { name: 'g0' }, 1: { name: 'g1' } };
    const r = folio.coerceCollections(shaped, tianqi);
    check(r.fixed === 1 && r.dropped === 1 && shaped.characters[shaped.characters.length - 1].name === '双编码', '数组里的 JSON 串解析回条目、读不懂的丢掉');
    check(Array.isArray(shaped.goals) && shaped.goals.length === 2 && r.touched.has('goals'), '数字键对象还原成列表');
    check(!Array.isArray(shaped.timeline) && Array.isArray(shaped.timeline.past) && !r.touched.has('timeline'), '天启 timeline {past,future} 原样不动');

    // 太大的一块怎么铺：成列的条目各开一目。兵事一块原先整块只给原文，部队与它们的统帅在界面上点不到
    for (const file of fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json')).sort()) {
      const mil = readScenario(file).military;
      const lay = catalog.bigLayout(mil);
      check(lay.mode === 'parts' && lay.parts.includes('initialTroops') && lay.parts.every((k) => Array.isArray(mil[k]) && mil[k].length),
        file.split('（')[0] + '：兵事里的部队（' + mil.initialTroops.length + ' 支）单开一目，' + lay.parts.length + ' 目');
    }
    check(catalog.bigLayout({ note: 'x'.repeat(10), nested: { a: 1 }, tags: ['甲', '乙'] }).mode === 'rows', '大块里没有成列的条目：逐项铺开，各看各的大小');
    const dict = {};
    for (let i = 0; i <= catalog.BIG_MAP_KEYS; i++) dict['k' + i] = i;
    check(catalog.bigLayout(dict).mode === 'raw', '键成百上千的对照表：只给原文');

    // 另抄一卷：底本一个字不动，也不冻它；抄来的根能写，底下定了版；两份舆图只差一个字，也各抄各的
    {
      const src = { id: 'x', map: { regions: [{ name: '甲', at: [1, null] }] }, mapData: { regions: [{ name: '甲', at: [1, null] }] }, tail: undefined }, was = JSON.stringify(src);
      const taken = transcribe(src), loose = copy(src);
      check(JSON.stringify(taken) === was && taken.map === taken.mapData && Object.keys(taken).join() === 'id,map,mapData,tail' && Object.isFrozen(taken.map.regions[0].at) && !Object.isFrozen(taken), '照底本抄一卷：字、键的先后都一样，一样的两份舆图只抄一份，抄好就定版');
      loose.map.regions[0].at[0] = 9;
      check(JSON.stringify(src) === was && loose.mapData.regions[0].at[0] === 1 && !Object.isFrozen(src.map), '另抄来随便改的一份：各是各的，底本不动');
      src.mapData.regions[0].name = '乙';
      const two = transcribe(src);
      check(two.map.regions[0].name === '甲' && two.mapData.regions[0].name === '乙', '两份舆图差一个字，就是两份');
    }

    console.log('[smoke-workshop-newui-model] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
