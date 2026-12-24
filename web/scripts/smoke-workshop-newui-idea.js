#!/usr/bin/env node
// 新界面剧本工坊 · 立意起稿（web/ui/workshop/model/idea.js）：
//   几句立意起出的骨架：运行时的开局契约（web/tm-start-contracts.js，原样载入）认得主角与势力，
//   国师内核的体检（preflight）不挡，总览的开局要件「必」项齐、找得到主角；
//   一方之主写进势力的首领；主角不是一方之主时，写了的首领另立一位，没写就空着，契约照样认；
//   年号纪年「某某七年」起出的年号表，运行时的 getEraDisplay（tm-ai-infra.js 里那一段原样载入）在开局那天读成第七年；
//   勾了要国师铺开的几样才拟交代，交代按勾的分步；表单上没填、填错的几样认得出，起不了稿；
//   国师照卷面填回来的（写得不规整、越了界、整个不对的都有）只收认得出的几格；参数写到哪一半都读得，写全了与整份读的一样。
// 立意起稿是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const acorn = require('acorn');
const { copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-idea] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

// 运行时算年号第几年的那一段（tm-ai-infra.js 的 getEraDisplay）：照语法树取出这一个函数，原样放进沙箱跑
function runtimeEra(eraNames) {
  const src = fs.readFileSync(path.join(WEB, 'tm-ai-infra.js'), 'utf8');
  const node = acorn.parse(src, { ecmaVersion: 'latest' }).body.find((n) => n.type === 'FunctionDeclaration' && n.id && n.id.name === 'getEraDisplay');
  if (!node) throw new Error('tm-ai-infra.js 里找不到 getEraDisplay');
  const ctx = { GM: { eraNames }, toChineseReignYear: (n) => String(n) };
  vm.createContext(ctx);
  vm.runInContext(src.slice(node.start, node.end), ctx, { filename: 'tm-ai-infra.js#getEraDisplay' });
  return ctx.getEraDisplay;
}

(async () => {
  globalThis.window = globalThis;
  const SC = require(path.join(WEB, 'tm-start-contracts.js'));
  require(path.join(WEB, 'editor-authoring-agent.js'));
  const A = globalThis.TM.AuthoringAgent;
  check(typeof SC.inspect === 'function' && A && typeof A.preflight === 'function', '开局契约与国师内核都装上了');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-idea-'));
  try {
    const load = copyModules(dir, ['ui/workshop/model/idea.js', 'ui/workshop/model/glance.js', 'ui/adapter/workshop.js']);
    const I = await load('ui/workshop/model/idea.js');
    const G = await load('ui/workshop/model/glance.js');
    const { blankScenario } = await load('ui/adapter/workshop.js');

    const who = (sc) => { const r = SC.inspect(sc); return { valid: r.valid, s: (r.profiles[0] || {}).summary || {}, r }; };
    const boots = (sc) => A.preflight(A.makeDraft(sc));
    const musts = (sc) => G.essentials(sc, SC.inspect(sc)).filter((it) => it.need === 'must');

    // ---- 汉字数与年号纪年 ----
    let round = true;
    for (let n = 1; n <= 99; n++) if (I.cnInt(I.cnOrdinal(n)) !== n) round = false;
    check(round, '第几年写成汉字再读回来，1 到 99 都对得上');
    check(J(['三千二百万', '一亿两千万', '五万零三百', '四百二十'].map(I.cnInt)) === J([3.2e7, 1.2e8, 50300, 420]) && Number.isNaN(I.cnInt('')), '汉字的大数：千、万、亿都念得出');
    check(I.cnInt('廿三') === 23 && I.cnInt('一百零三') === 103 && I.cnInt('12') === 12 && Number.isNaN(I.cnInt('七月')), '汉字数：廿三、一百零三、阿拉伯数字都认，夹了别的字不认');
    const eras = { 天启七年: ['天启', 7], 建元元年: ['建元', 1], 至元二十三年: ['至元', 23], 五凤三年: ['五凤', 3], '太平兴国 8 年': ['太平兴国', 8], 贞观十: ['贞观', 10] };
    for (const [t, [name, n]] of Object.entries(eras)) {
      const e = I.parseEra(t);
      check(e && e.name === name && e.n === n, '年号纪年「' + t + '」读成 ' + name + ' 第 ' + n + ' 年（' + J(e) + '）');
    }
    check(I.eraLabel(I.parseEra('至德二载')) === '至德二载' && I.parseEra('天宝十四载').n === 14, '纪年称「载」的照认，写回去还是「载」');
    check(I.parseEra('') === null && I.parseEra('天启').bad && I.parseEra('十年').bad && I.parseEra('天启七年九月').bad, '年号纪年：空着不算错；只有年号、只有数、带了月份都认不出');

    // ---- 一方之主，带年号 ----
    const base = blankScenario();
    const baseText = J(base);
    const ideaA = {
      name: '', dynasty: '甲朝', year: '1627', month: '9', day: '1', era: '某启七年',
      hero: { name: '主角甲', title: '国君', role: 'emperor' },
      faction: { name: '甲朝廷', lead: true },
      rivals: '北部、流民军、北部、甲朝廷',
      pitch: '内有权臣、外有强邻，新君初立。',
      tasks: ['prose', 'people', 'nope']
    };
    const a = I.ideaScenario(ideaA, base);
    check(J(base) === baseText, '起稿不动传进来的空白卷');
    const wa = who(a);
    check(wa.valid && wa.s.characterName === '主角甲' && wa.s.factionName === '甲朝廷', '一方之主：契约认得主角与势力（' + J(wa.r.errors) + '）');
    check(wa.s.roleKind === 'headOfState' && a.factions[0].leader === '主角甲' && a.playerInfo.playerRole === 'emperor', '一方之主：写进势力的首领，契约认他是一方之主');
    check(a.characters.length === 1 && a.characters[0].isPlayer === true && a.characters[0].factionId === a.factions[0].id && a.characters[0].title === '国君', '主角带编号、头衔，所属势力写名连编号');
    check(J(a.factions.map((f) => f.name)) === J(['甲朝廷', '北部', '流民军']) && a.factions.every((f) => f.id), '别的势力去了重、去了主角一方，各带编号');
    const pa = boots(a);
    check(pa.bootable && pa.blockers.length === 0, '一方之主：国师内核的体检不挡开局（' + J(pa.blockers) + '）');
    check(musts(a).every((it) => it.ok === true) && G.currentIndex(a, SC.inspect(a)) === 0, '总览：开局要件「必」项齐，找得到主角');
    check(G.workList(a, { items: G.essentials(a, SC.inspect(a)) })[0].key === 'opening', '总览：头一件是写开场白');
    check(a.name === '甲朝·某启七年' && a.era === '某启七年' && a.dynasty === '甲朝' && a.background === ideaA.pitch && a.emperor === '国君 主角甲', '卷名不写照朝代与纪年拟；时代一栏只写纪年（朝代另有一栏）；设想进背景（' + a.name + ' / ' + a.era + '）');
    const eraAt = runtimeEra(a.gameSettings.eraNames);
    const shown = eraAt(1627, 9, 1);
    check(shown && shown.era === '某启' && shown.ry === 7 && a.gameSettings.eraName === '某启', '运行时在开局那天把年号读成「某启」第 7 年（' + J(shown) + '）');
    check(a.gameSettings.startYear === 1627 && a.gameSettings.startMonth === 9 && a.gameSettings.startDay === 1 && G.startDate(a).ok, '开局时日写进 gameSettings，总览读得出');

    const brief = I.ideaBrief(ideaA, a);
    const steps = brief.split('\n').filter((l) => /^\d+\. /.test(l));
    check(steps.length === 2 && steps[0].startsWith('1. 卷首文字') && steps[1].startsWith('2. 人物'), '交代按勾的两样分两步（' + J(steps.map((l) => l.slice(0, 6))) + '）');
    check(brief.includes('主角甲（国君）') && brief.includes(ideaA.pitch) && brief.includes('甲朝廷（主角一方）、北部、流民军'), '交代里有主角、设想、各方势力');
    check(I.ideaBrief(Object.assign({}, ideaA, { tasks: [] }), a) === '', '一样没勾：不拟交代');

    // ---- 不是一方之主：写了首领另立一位；公元前；不用年号 ----
    const ideaB = { year: '-221', hero: { name: '乙', role: 'general' }, faction: { name: '某国', lead: false, leader: '丙' } };
    const b = I.ideaScenario(ideaB, blankScenario());
    const wb = who(b);
    check(wb.valid && wb.s.characterName === '乙' && wb.s.roleKind !== 'headOfState', '主角不是一方之主：契约认得他，不当一方之主（' + J(wb.s.roleKind) + '）');
    check(b.characters.length === 2 && b.factions[0].leader === '丙' && b.characters[1].name === '丙' && b.characters[1].isPlayer !== true && b.characters[1].factionId === b.factions[0].id, '写了的首领另立一位，归同一方、不标主角');
    check(b.playerInfo.playerRole === 'general' && b.emperor === '丙' && b.gameSettings.startYear === -221 && b.gameSettings.startMonth === 1 && !(b.gameSettings.eraNames && b.gameSettings.eraNames.length) && !b.gameSettings.eraName, '玩家身份照选的；公元前年份、月日缺省 1 月 1 日、不用年号');
    check(b.name === '公元前221年' && boots(b).bootable, '卷名照公元前纪年拟；体检不挡');
    const c = I.ideaScenario({ year: '960', dynasty: '丁', hero: { name: '戊', role: 'minister' }, faction: { lead: false } }, blankScenario());
    const wc = who(c);
    check(wc.valid && c.factions[0].name === '丁' && !c.factions[0].leader && c.characters.length === 1 && boots(c).bootable, '势力名不写照朝代名；首领没写就空着，契约照样认、体检不挡（' + J(wc.r.errors) + '）');
    check(I.ideaScenario({ year: '1', hero: { name: '己', role: 'custom', custom: '一县之令' }, faction: { name: '庚' } }, blankScenario()).playerInfo.playerRoleCustom === '一县之令', '自定的玩家身份写进 playerRoleCustom');

    // ---- 起不了稿的几样 ----
    const fields = (raw) => I.checkIdea(I.normIdea(raw)).map((p) => p.field).sort();
    check(J(fields({})) === J(['faction', 'heroName', 'year']), '什么都没填：缺主角姓名、所属势力、开局年份');
    check(J(fields({ dynasty: '辛', year: '1000', hero: { name: '壬' } })) === '[]', '只填朝代、年份、主角姓名就够（势力照朝代名）');
    const ok = { dynasty: '辛', year: '1000', hero: { name: '壬' } };
    const bad = (patch) => fields(Object.assign({}, ok, patch));
    check(J(bad({ year: '0' })) === J(['year']) && J(bad({ year: '一千' })) === J(['year']) && J(bad({ month: '13' })) === J(['month']) && J(bad({ day: '31' })) === J(['day']),
      '公元 0 年、汉字年份、13 月、31 日都认出是错的');
    check(J(bad({ era: '天启' })) === J(['era']) && J(bad({ hero: { name: '壬', role: 'custom' } })) === J(['custom']) && J(bad({ faction: { lead: false, leader: '壬' } })) === J(['leader']),
      '年号没写第几年、自定身份没写、首领与主角同一人都认出是错的');
    check(I.normIdea({ year: '１６２７', month: '０９' }).year === 1627 && I.normIdea({ year: '−221' }).year === -221, '全角数字、全角负号也认');
    let threw = false;
    try { I.ideaScenario({}, blankScenario()); } catch (_e) { threw = true; }
    check(threw, '没填齐就起稿：报错，不起半副骨架');
    check(I.ideaScenario(Object.assign({ fictional: true }, ok), blankScenario()).worldKind === 'fictional' && !('worldKind' in I.ideaScenario(ok, blankScenario())), '架空的记在稿上，史实的不另记');

    // ---- 国师填回来的卷面 ----
    const got = (input) => I.coverFields(input).fields;
    const neat = { fictional: false, dynasty: '东甲', year: 196, month: 8, day: 1, era: '某安元年', hero: '子', heroTitle: '国君', heroRole: 'emperor', faction: '东甲', leads: true, rivals: ['丑', '寅', '丑'], title: '某安元年·某都', pitch: '名分在我，兵权不在我。\n一步走错便是祸。', doubt: '月份有两说。' };
    const full = I.coverFields(neat);
    check(J(full.fields) === J({ fictional: false, dynasty: '东甲', year: '196', month: '8', day: '1', era: '某安元年', heroName: '子', heroTitle: '国君', faction: '东甲', lead: true, role: 'emperor', rivals: '丑、寅', name: '某安元年·某都', pitch: neat.pitch }) && full.doubt === '月份有两说。',
      '填得规整的一张：一格一格对上（' + J(full) + '）');
    const loose = got({ dynasty: ' 秦 ', year: '公元前210年', month: '0', day: 31, era: '无', hero: '卯', faction: '秦', leads: '否', leader: '卯', heroRole: '将军', rivals: '辰、巳', fictional: '是' });
    check(loose.year === '-210' && !('month' in loose) && !('day' in loose) && !('era' in loose) && loose.lead === true && loose.role === 'emperor' && loose.rivals === '辰、巳' && loose.fictional === true && loose.dynasty === '秦',
      '写得随意的：公元前的年认得，越界的月日、认不出的年号丢开，首领就是主角的照一方之主算（' + J(loose) + '）');
    check(got({ heroRole: 'custom' }).role === undefined && got({ heroRole: 'custom', heroCustom: '一县之令' }).custom === '一县之令', '自定身份没写是谁的不收');
    for (const junk of [null, 'x', [], { year: {}, rivals: 7, pitch: null, leads: 'maybe' }]) check(J(got(junk)) === '{}', '整个不对的一格不收（' + J(junk) + '）');

    // 写到哪一半都读得，读到的都是写完了的；写全了与整份读的一样
    const src = J(neat);
    let sound = true, seen = 0;
    for (let i = 0; i <= src.length; i++) {
      const f = got(I.coverSoFar(src.slice(0, i), A.partialJsonString));
      seen = Math.max(seen, Object.keys(f).length);
      for (const [k, v] of Object.entries(f)) if (k === 'pitch' ? !neat.pitch.startsWith(v) : k !== 'role' && v !== full.fields[k]) sound = false;
    }
    check(sound && seen === Object.keys(full.fields).length, '半截参数读出的各格都不走样');
    check(J(I.coverFields(I.coverSoFar(src, A.partialJsonString))) === J(full), '写全了，与整份读的一样');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-idea] PASS ' + passed);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
