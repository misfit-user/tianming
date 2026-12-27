#!/usr/bin/env node
// 新界面剧本工坊 · 体检的话说成人话（web/ui/workshop/model/checkup.js）与总览的单子（model/glance.js 的 workList）：
//   一份干净的小卷，国师内核的体检（preflight，原样载入）查不出毛病；一样一样弄坏它，真跑体检，读出来恰是那一种毛病：
//   一句中文，不带代号、内部编号、英文键名；几处、是谁、落在卷里哪一条都对；附了「照补」的，照它落笔再体检，那一样就没了，撤销回原样。
//   认不出的话不丢，编号换成名字。官方天启卷二十几行同类的话并成一条。
//   单子照轻重排，同一样毛病几处都说到的只列一回；每一件都有去处或办法。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-checkup] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

// 一份干净的小卷：两方势力、四个人、两级区划、三块地、一支兵、一个官职
function small() {
  const wc = { ren: 60, yi: 60, li: 60, zhi: 60, xin: 60 };
  const person = (id, name, fac, more) => Object.assign({ id, name, faction: fac === 'fac_jia01' ? '甲国' : '乙国', factionId: fac, alive: true, intelligence: 60, bio: name + '少有大志。', wuchangOverride: wc }, more);
  return {
    id: 'sc_small1', name: '小卷', dynasty: '某朝', startYear: 1500, startMonth: 3, gameSettings: { startYear: 1500, startMonth: 3, startDay: 1 },
    playerInfo: { characterId: 'chr_jia001', characterName: '赵甲', factionId: 'fac_jia01', factionName: '甲国' },
    factions: [{ id: 'fac_jia01', name: '甲国', leader: '赵甲' }, { id: 'fac_yi002', name: '乙国', leader: '钱乙' }],
    characters: [person('chr_jia001', '赵甲', 'fac_jia01', { isPlayer: true }), person('chr_yi0001', '钱乙', 'fac_yi002'), person('chr_bing01', '孙丙', 'fac_jia01'), person('chr_ding01', '李丁', 'fac_jia01')],
    relations: [{ from: '赵甲', to: '孙丙', type: '君臣' }],
    officeTree: [{ name: '政府', positions: [{ name: '首辅', holder: '孙丙' }], subs: [{ name: '兵部', positions: [{ name: '尚书', holder: '李丁' }], subs: [] }] }],
    military: { initialTroops: [{ id: 'army_00001', name: '甲字营', faction: '甲国' }] },
    adminHierarchy: { player: { factionId: 'fac_jia01', factionName: '甲国', divisions: [{ id: 'div_dong01', name: '东道', population: 300, mapRegionId: 'cell_dong1', children: [{ id: 'div_dong02', name: '东州', population: 100, mapRegionId: 'cell_dong1' }, { id: 'div_xi0001', name: '西州', population: 200, mapRegionId: 'cell_xi001' }] }] } },
    map: { regions: [{ id: 'cell_dong1', name: '东州' }, { id: 'cell_xi001', name: '西州' }, { id: 'cell_nan01', name: '南州' }] },
    openingLetters: [{ title: '家书', content: '一切安好。' }], currentIssues: [{ title: '开海', description: '议开海禁。' }], memorials: [{ title: '请粮', content: '边军缺粮。' }], events: [{ name: '大旱', triggerTurn: 0, description: '去岁大旱。' }]
  };
}
const east = (sc) => sc.adminHierarchy.player.divisions[0];

// 一样一样弄坏：[毛病, 怎么坏, 句子里该有的话, 是谁, 落在哪一条（路径）]
const BREAK = [
  ['name', (s) => { s.name = ''; }, /没有名字/, [], ['name']],
  ['factions', (s) => { s.factions = []; }, /还没有势力/, [], ['factions']],
  ['characters', (s) => { s.characters = []; }, /还没有人物/, [], ['characters']],
  ['protagonist', (s) => { s.characters[0].isPlayer = false; delete s.playerInfo; }, /还没定主角/, [], ['characters']],
  ['protagonist', (s) => { s.characters[1].isPlayer = false; s.characters[0].isPlayer = false; s.playerInfo = { characterName: '钱乙' }; }, /主角「钱乙」在人物名录里还没标上/, [], ['characters', 1]],
  ['year', (s) => { delete s.gameSettings.startYear; }, /只在卷首写了/, [], ['gameSettings']],
  ['year', (s) => { delete s.gameSettings.startYear; delete s.startYear; }, /没定开局的年份/, [], ['gameSettings']],
  ['year-differ', (s) => { s.startYear = 1501; }, /卷首 1501.*开局设置 1500/, [], ['gameSettings']],
  ['time-sync', (s) => { s.startYear = ''; }, /只写了一处/, [], ['gameSettings']],
  ['person-noname', (s) => { s.characters[2].name = ''; s.characters[3].name = ''; s.officeTree = []; s.relations = []; }, /^2 位人物没有名字/, [], ['characters', 2]],
  ['person-dup', (s) => { s.characters[3].name = '钱乙'; s.officeTree = []; }, /重名/, ['钱乙'], ['characters', 1]],
  ['person-faction', (s) => { s.characters[1].factionId = 'fac_gone99'; }, /^1 位人物的所属势力/, ['钱乙'], ['characters', 1]],
  ['person-faction', (s) => { for (const i of [2, 3]) { delete s.characters[i].factionId; s.characters[i].faction = '丙国'; } }, /^2 位人物的所属势力/, ['孙丙', '李丁'], ['characters', 2]],
  ['person-faction-differ', (s) => { s.characters[3].faction = '乙国'; }, /^1 位人物的所属势力，写的名与编号/, [], ['characters']],
  ['person-faction-id', (s) => { delete s.characters[3].factionId; delete s.characters[2].factionId; }, /^2 位人物的所属势力只写了名/, [], ['characters']],
  ['wuchang', (s) => { delete s.characters[2].wuchangOverride; }, /^1 位史实人物没定五常/, ['孙丙'], ['characters', 2]],
  ['ability', (s) => { s.characters[3].valor = 160; }, /^1 处能力值不在 0 到 100/, ['李丁的武勇写了 160'], ['characters', 3]],
  ['late-person', (s) => { s.characters[1].bio = '1530 年卒，谥某。'; s.characters[2].career = ['1520 年入阁']; }, /^2 位人物的生平写到了开局（1500 年）之后/, ['钱乙（小传里有 1530）', '孙丙（履历里有 1520）'], ['characters', 1]],
  ['relation-ends', (s) => { s.relations.push({ from: '赵甲', to: '周戊', type: '旧识', strictRefs: true }); }, /^1 条人物关系牵到名录里没有的人/, ['周戊'], ['relations', 1]],
  ['relation-self', (s) => { s.relations.push({ from: '孙丙', to: '孙丙', type: '旧识' }); }, /^1 条人物关系的两头是同一个人/, [], ['relations', 1]],
  ['relation-dup', (s) => { s.relations.push({ from: '赵甲', to: '孙丙', type: '君臣' }); }, /^1 条人物关系与别的一条重了/, [], ['relations']],
  ['holder', (s) => { s.officeTree[0].subs[0].positions[0].holder = '周戊'; }, /^1 个职位的任职者，人物名录里没有/, ['周戊'], ['officeTree', 0, 'subs', 0, 'positions', 0]],
  ['holder-dead', (s) => { s.characters[2].alive = false; }, /^1 个职位的任职者已经过世/, ['孙丙'], ['officeTree', 0, 'positions', 0]],
  ['troop-faction', (s) => { s.military.initialTroops[0].faction = '丙国'; }, /^1 支兵马的所属势力/, ['甲字营'], ['military', 'initialTroops', 0]],
  ['place-faction', (s) => { s.map.items = [{ name: '某关', owner: '丙国', controller: '丙国' }]; }, /^舆图上 1 处地点归的势力/, ['某关'], ['map']],
  ['division-people', (s) => { east(s).population = 250; }, /^甲国的 1 处区划的人口/, ['东道'], ['adminHierarchy', 'player', 'divisions', 0]],
  ['division-cell', (s) => { for (const c of east(s).children) c.mapRegionId = 'cell_gone1'; }, /^甲国的 2 处区划绑着的地块，舆图里没有/, ['东州', '西州'], ['adminHierarchy', 'player', 'divisions', 0, 'children', 0]],
  ['division-cell', (s) => { delete east(s).mapRegionId; for (const c of east(s).children) delete c.mapRegionId; east(s).children[1].name = '北州'; }, /^甲国的 1 处区划在舆图上找不到/, ['北州'], ['adminHierarchy', 'player', 'divisions', 0, 'children', 1]],
  ['cell-division', (s) => { s.map.regions[2].adminBinding = 'div_gone01'; }, /^舆图上 1 处地块绑着的区划/, ['南州'], ['map']],
  ['late-paper', (s) => { s.openingLetters[0].content = '1510 年事。'; s.events[0].description = '1511 年事。'; }, /^2 处开局文书、事件写到了开局（1500 年）之后/, ['家书（写到 1510）', '大旱（写到 1511）'], ['openingLetters', 0]],
  ['broken', (s) => { s.military.initialTroops = {}; }, /^体检有 1 项没查成/, null, null]
];

(async () => {
  globalThis.window = globalThis;
  const SC = require(path.join(WEB, 'tm-start-contracts.js'));
  require(path.join(WEB, 'editor-authoring-agent.js'));
  const A = globalThis.TM.AuthoringAgent;
  const preflight = (sc) => A.preflight(A.makeDraft(sc));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-checkup-'));
  try {
    const load = copyModules(dir, ['ui/workshop/model/checkup.js', 'ui/workshop/model/glance.js', 'ui/workshop/model/asks.js', 'ui/workshop/model/idea.js', 'ui/workshop/model/doc.js', 'ui/workshop/model/catalog.js', 'ui/adapter/workshop.js']);
    const { readIssues, issueLine } = await load('ui/workshop/model/checkup.js');
    const G = await load('ui/workshop/model/glance.js');
    const { chapterAsks } = await load('ui/workshop/model/asks.js');
    const { ideaScenario } = await load('ui/workshop/model/idea.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const { CHAPTERS, chapterById, chapterFill, placeOf, topTitle } = await load('ui/workshop/model/catalog.js');
    const { blankScenario } = await load('ui/adapter/workshop.js');
    const read = (sc) => { const pf = preflight(sc); return readIssues(sc, pf.blockers, 'block').concat(readIssues(sc, pf.warnings)); };

    check(read(small()).length === 0, '干净的小卷：体检查不出毛病（' + J(read(small()).map((x) => x.text)) + '）');

    for (const [key, spoil, says, names, at] of BREAK) {
      const spoilt = small();
      spoil(spoilt);
      const doc = createDoc(spoilt), sc = doc.scenario;
      const before = J(sc);
      const all = read(sc), hits = all.filter((x) => x.key === key), it = hits[0];
      const tag = key + '「' + (it ? it.text : J(all.map((x) => x.key))) + '」';
      check(hits.length === 1 && !all.some((x) => x.key === 'other'), '弄坏一处，读得出是哪一种，且只列一条：' + tag);
      check(says.test(it.text), tag + ' 说得对');
      check(key === 'broken' || all.every((x) => !/[A-Za-z_]{2,}/.test(issueLine(x))), tag + ' 不带代号、编号、英文键（' + J(all.map((x) => issueLine(x))) + '）');
      if (names) check(J(it.names) === J(names), tag + ' 说清是谁（' + J(it.names) + '）');
      if (at) {
        check(J(it.at) === J(at), tag + ' 落在卷里那一处（' + J(it.at) + '）');
        const go = placeOf(it.at);
        check(!!chapterById(go.chapter) && go.chapter !== 'glance', tag + ' 翻得到那一章（' + go.chapter + '）');
      }
      check(!/undefined|NaN|null|\[object/.test(it.text + it.names.join() + it.ask), tag + ' 交代国师的话没有空洞');
      if (it.fix) {
        doc.transact('补正', (tx) => { for (const o of it.fix.ops) tx.set(o.segs, o.value); });
        check(!read(sc).some((x) => x.key === key), tag + ' 照补一笔（' + it.fix.label + '），再体检就没有了');
        doc.undo();
        check(J(sc) === before, tag + ' 照补的一笔可撤销');
      }
    }
    const fixable = BREAK.filter(([key, spoil]) => { const s = small(); spoil(s); return (read(s).find((x) => x.key === key) || {}).fix; }).map(([key]) => key);
    check(J(fixable) === J(['protagonist', 'year', 'year-differ', 'time-sync', 'person-faction-id']), '附照补的只有确定无疑的几样（' + fixable.join('、') + '）');

    // 认不出的话：不丢；编号认得的换成名字，检查的代号换成中文
    const odd = readIssues(small(), ['[numbers] 势力 fac_jia01 的国库是负数', '[numbers] 势力 fac_jia01 的国库是负数', '[made-up] 从没见过的话']);
    check(odd.length === 2 && odd[0].text === '数值：势力 「甲国」 的国库是负数' && odd[1].text === '从没见过的话', '认不出的话照原话列，编号换成名字（' + J(odd.map((x) => x.text)) + '）');

    // ———— 总览的单子 ————
    const LEVELS = ['must', 'block', 'should', 'thin', 'hint', 'may'];
    const rowsOf = (sc) => {
      const items = G.essentials(sc, SC.inspect(sc));
      const rows = G.workList(sc, {
        items, issues: read(sc),
        asks: CHAPTERS.flatMap((ch) => chapterAsks(sc, ch.id).map((a) => Object.assign({ chapter: ch.id }, a))),
        lacks: CHAPTERS.flatMap((ch) => chapterFill(sc, ch.id).missing.map((k) => ({ chapter: ch.id, key: k, title: topTitle(k) })))
      });
      return { items, rows };
    };
    const sound = (tag, { items, rows }) => {
      const at = rows.map((r) => LEVELS.indexOf(r.level));
      check(at.every((x, i) => x >= 0 && (!i || at[i - 1] <= x)), tag + '：单子照轻重排');
      check(new Set(rows.map((r) => r.key)).size === rows.length && new Set(rows.map((r) => r.text)).size === rows.length, tag + '：同一样只列一回（' + rows.map((r) => r.key).join('、') + '）');
      check(rows.every((r) => chapterById(r.chapter) && (r.item || r.at || r.fix) && (r.ask || r.item)), tag + '：每一件都有去处与办法');
      check(rows.filter((r) => r.level === 'must').length === G.lackMust(items).length, tag + '：缺几样要紧的，与目录上的数一致');
    };
    const blank = rowsOf(blankScenario());
    sound('空白卷', blank);
    check(J(blank.rows.slice(0, 3).map((r) => r.key)) === J(['factions', 'characters', 'opening']), '空白卷：先立势力、添人物，再写开场白（主角要有了人才定）');
    const lacks = blank.rows.find((r) => r.key === 'lacks');
    check(lacks && !lacks.names.some((n) => ['时代背景', '剧本概述', '官职', '行政区划', '事件'].includes(n)), '空白卷：已经单列的，不再算进「没备的几项」（' + (lacks && lacks.names.join('、')) + '）');

    const idea = ideaScenario({ dynasty: '东汉', year: '196', month: '8', hero: { name: '刘协', role: 'emperor' }, faction: { name: '东汉朝廷', lead: true }, rivals: '曹操、袁绍', pitch: '名分在我，兵权不在我。' }, blankScenario());
    const born = rowsOf(idea);
    sound('立意起稿的骨架', born);
    check(born.rows[0].key === 'opening' && !born.rows.some((r) => r.level === 'must' || r.level === 'block'), '立意起稿的骨架：能开局，头一件是写开场白');

    const official = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', fs.readdirSync(path.join(ROOT, 'scenarios')).find((f) => /^天启.*（官方）\.json$/.test(f))), 'utf8'));
    const ming = rowsOf(official);
    sound('天启卷', ming);
    check(!ming.rows.some((r) => ['must', 'block', 'should'].includes(r.level)), '天启卷：没有挡开局的');
    const lines = preflight(official).warnings.filter((x) => /绑定的地图地块/.test(x)).length;
    const cell = ming.rows.find((r) => r.key === 'division-cell');
    check(lines > 4 ? cell && cell.text.includes(lines + ' 处区划') : true, '天启卷：' + lines + ' 行同类的话并成一条（' + (cell && cell.text) + '）');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-checkup] PASS ' + passed);
})().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
