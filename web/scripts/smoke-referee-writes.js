#!/usr/bin/env node
// scripts/smoke-referee-writes.js — 裁判的写口：架子与「生死」（推演两分·推2-1）
//
// 真落账代码（写回入口的打包、唯一的死亡落账、官制、原生开局的认人）和裁判的循环一起装进 vm，桩模型照脚本调写口。
// 断言世界真的变了、回执写的是落账以后的实数、落了的那笔记在它办的那件下；认不出、同名、无源、半路出错的都不落，世界原样。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { need, plain, eq, boot, model, stub, fixture, noViolations } = require('./lib-referee-stub');
const { functionSource } = require('./lib-perf-round1');

const WEB = path.resolve(__dirname, '..');
const BEFORE = ['tm-office-system.js', 'tm-start-contracts.js', 'tm-start-world.js', 'tm-ai-change-pathutils.js', 'tm-ai-change-army.js',
  'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js', 'tm-ai-apply-deaths.js'];
const AFTER = ['tm-referee-writes.js', 'tm-referee-write-death.js'];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

function rest() {
  return { parties: [], classes: [], activeProjects: [], activeWars: [], activeDisasters: [], activeEdicts: [], omens: [], religions: [],
    minxin: { trueIndex: 50, revolts: [] }, corruption: { trueIndex: 20 }, guoku: { money: 1000 }, neitang: { money: 500 },
    adminHierarchy: {}, _turnReport: [], turnChanges: { variables: [], characters: [] }, memorials: [], currentIssues: [], evtLog: [], _aiMemory: [] };
}
// 旧式开局：势力按名字认；人有稳定编号（旧档读入时补的），死亡落账按名字认人
function legacyWorld() {
  return Object.assign({
    turn: 5, _campaignId: 'camp', _timelineId: 'tl',
    chars: [
      { id: 'c-zyj', name: '朱由检', isPlayer: true, alive: true, officialTitle: '皇帝', faction: '明' },
      { id: 'c-mwl', name: '毛文龙', alive: true, officialTitle: '东江总兵', faction: '明' },
      { id: 'c-ycw', name: '袁崇焕', alive: true, officialTitle: '蓟辽督师', faction: '明', zi: '元素' },
      { id: 'c-htj', name: '皇太极', alive: true, title: '大汗', faction: '后金' },
      { id: 'c-am', name: '阿敏', alive: true, title: '二贝勒', faction: '后金' },
      { id: 'c-wz1', name: '王忠', alive: true, officialTitle: '知县', faction: '明' },
      { id: 'c-wz2', name: '王忠', alive: true, title: '牛录额真', faction: '后金' },
      { id: 'c-lxz', name: '刘兴祚', alive: true, faction: '后金' },
      { id: 'c-lz', name: '李倧', alive: true, title: '国王', faction: '朝鲜' },
      { id: 'c-lh', name: '李淏', alive: true, title: '世子', faction: '朝鲜', father: '李倧' }
    ],
    facs: [{ name: '明', leader: '朱由检' }, { name: '后金', leader: '皇太极', strength: 60 }, { name: '朝鲜', leader: '李倧', liege: '明' }],
    armies: [{ name: '东江军', commander: '毛文龙', morale: 70 }],
    officeTree: [{ name: '辽东', positions: [
      { name: '东江总兵', holder: '毛文龙', holderId: 'c-mwl', establishedCount: 1, actualHolders: [{ characterId: 'c-mwl', name: '毛文龙', generated: true }] },
      { name: '蓟辽督师', holder: '袁崇焕', holderId: 'c-ycw', establishedCount: 1, actualHolders: [{ characterId: 'c-ycw', name: '袁崇焕', generated: true }] }] }]
  }, rest());
}
// 原生开局：人、势力按编号认，各方的官制分开登记
function nativeWorld() {
  const tree = [{ name: '辽东', positions: [{ name: '东江总兵', holder: '毛文龙', holderId: 'mw1', establishedCount: 1, actualHolders: [{ characterId: 'mw1', name: '毛文龙', generated: true }] }] }];
  return Object.assign({
    turn: 2, _campaignId: 'camp', _timelineId: 'tl',
    startContext: { schemaVersion: 'tm-start-context/1', playerFactionId: 'ming', currentPlayerCharacterId: 'p1' },
    chars: [
      { id: 'p1', name: '朱由检', isPlayer: true, alive: true, factionId: 'ming', officialTitle: '皇帝' },
      { id: 'mw1', name: '毛文龙', alive: true, factionId: 'ming', officialTitle: '东江总兵' },
      { id: 'hj1', name: '皇太极', alive: true, factionId: 'houjin', title: '大汗' },
      { id: 'w1', name: '王忠', alive: true, factionId: 'ming', officialTitle: '知县' },
      { id: 'w2', name: '王忠', alive: true, factionId: 'houjin', title: '牛录额真' }
    ],
    facs: [{ id: 'ming', name: '明', leaderId: 'p1' }, { id: 'houjin', name: '后金', leaderId: 'hj1', strength: 60 }],
    armies: [{ name: '东江军', commanderId: 'mw1', morale: 70 }],
    officeTree: tree,
    nativeWorld: { offices: { ming: tree }, baseOfficeTree: [], ruleset: { config: { government: {} } }, rulesets: [] }
  }, rest());
}

// 装好真落账代码和裁判；world 是这次的世界
function load(url, world) {
  const events = [];
  const c = boot(url || 'http://127.0.0.1:9/v1/messages', {
    before: BEFORE, after: AFTER,
    globals: { addEB(kind, text) { events.push(kind + '：' + text); }, _dbg() {}, getTSText: () => '', escHtml: String }
  });
  // 旧式开局的死亡落账用游戏里的认人函数（tm-utils.js 的那个，原样取出）
  vm.runInContext(functionSource(fs.readFileSync(path.join(WEB, 'tm-utils.js'), 'utf8'), '_fuzzyFindChar'), c, { filename: 'tm-utils.js:_fuzzyFindChar' });
  c.GM = world;
  c.P = Object.assign(c.P, { playerInfo: { characterName: '朱由检' } });
  c.events = events;
  return c;
}
function person(c, name) { return c.GM.chars.find((ch) => ch.name === name); }
// 不走循环、直接调写口：开一件，按调用先后编回执号
function direct(c, titles) {
  const w = c.TM.Referee.Writes.create();
  const docket = c.TM.Referee.Docket.create((titles || ['甲']).map((title) => ({ title })));
  docket.activate('m1');
  const tool = w.tools.find((t) => t.name === 'death');
  let seq = 0;
  return { w, docket, call: (input) => plain(tool.handler(input, { docket, round: 1, receiptId: 'x' + (++seq) })) };
}

(async () => {
  await test('「斩毛文龙」经写口落账：世界真变了，回执写前后实数；一轮里一笔坏一笔好，好的照落；别的势力的人、诈死照样落', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }]]),
      m.use([['death', { who: '毛文竜', kind: '死', cause: '被斩' }], ['death', { who: '毛文龙', kind: '死', cause: '被斩' }]]),
      m.use([['close', { id: 'm1', account: '毛文龙被斩' }], ['open', { id: 'm2' }]]),
      m.use([['death', { who: '皇太极', kind: '死', cause: '战殁' }], ['death', { who: '阿敏', kind: '诈死', cause: '诈死脱身' }]]),
      m.use([['close', { id: 'm2', account: '皇太极战殁，阿敏诈死' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url, legacyWorld());
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools, items: [{ title: '处置东江' }, { title: '后金动向' }], firstMessage: '这次推演的案单：\n- m1「处置东江」\n- m2「后金动向」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'death');
    eq(rows.map((x) => x.tag), ['未落', '已落', '已落', '已落']);
    need(rows[0].content === '【回执 r2·未落】未找到「毛文竜」；近似：毛文龙（明·东江总兵）。这笔不落', rows[0].content);
    eq(rows[0].matters, ['m1']);
    need(rows[1].content === '【回执 r3·已落】毛文龙（明·东江总兵）·生死：存 → 殁，死因「被斩」。原任东江总兵，已出缺。东江军主帅出缺，士气 70 → 55。\n记在 m1「处置东江」下。', rows[1].content);
    need(rows[2].content === '【回执 r6·已落】皇太极（后金·大汗）·生死：存 → 殁，死因「战殁」。原任大汗，已出缺。后金首领出缺。\n记在 m2「后金动向」下。', rows[2].content);
    need(rows[3].content === '【回执 r7·已落】阿敏（后金·二贝勒）·生死：存 → 诈死（明面上殁，实则藏匿），死因「诈死脱身」。原任二贝勒，已出缺。\n记在 m2「后金动向」下。', rows[3].content);
    const mao = person(c, '毛文龙'), hj = person(c, '皇太极'), am = person(c, '阿敏');
    need(mao.alive === false && mao.dead === true && mao.deathReason === '被斩' && mao.positionAtDeath === '东江总兵' && !mao.officialTitle, '毛文龙真死，官衔清了');
    need(!c.GM.officeTree[0].positions[0].actualHolders.some((h) => h && h.characterId === 'c-mwl'), '东江总兵的席位腾出来了');
    need(c.GM.armies[0].commander === '' && c.GM.armies[0].morale === 55, '东江军主帅出缺、士气降了');
    need(hj.alive === false && c.GM.facs[1].leader === '' && c.GM.facs[1].strength === 50, '后金首领死，后金首领出缺');
    need(am.alive === false && am._fakeDeath === true && c.GM._fakeDeathHolding['阿敏'], '阿敏诈死：明面上死，记着诈死');
    eq(c.GM._epitaphs.map((e) => e.name || e.charName || e.char), ['毛文龙', '皇太极']);
    need(c.events.some((e) => e === '死亡：毛文龙：被斩'), '死讯进了事件簿');
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.who.name, e.who.side, e.kind, e.cause, e.receipt, e.round]), [['death', 'character_deaths', '毛文龙', '明', '死', '被斩', 'r3', 2]]);
    eq(plain(w.book.of('m2')).map((e) => [e.who.name, e.who.side, e.kind, e.row]), [['皇太极', '后金', '死', { name: '皇太极', reason: '战殁', characterId: 'c-htj' }], ['阿敏', '后金', '诈死', { name: '阿敏', reason: '诈死脱身', type: 'fake', characterId: 'c-am' }]]);
    need(w.book.size() === 3, '账簿只记落了的三笔');
  });

  await test('分办：子裁判拿的是同一份写口，落的账记进同一本账簿，归在它办的那件下', async () => {
    const m = model();
    const s = await stub([
      m.use([['delegate', { items: ['m2'], brief: '后金那边' }]]),
      m.use([['open', { id: 'm2' }], ['death', { who: '皇太极', kind: '死', cause: '战殁' }]]),
      m.use([['close', { id: 'm2', account: '皇太极战殁' }]]),
      m.say('m2 办完了。'),
      m.use([['open', { id: 'm1' }], ['death', { who: '毛文龙', kind: '死', cause: '被斩' }], ['close', { id: 'm1', account: '毛文龙被斩' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url, legacyWorld());
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { delegate: true, addTools: () => w.tools, items: [{ title: '处置东江' }, { title: '后金动向' }], firstMessage: '这次推演的案单：\n- m1「处置东江」\n- m2「后金动向」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    need(person(c, '皇太极').alive === false && person(c, '毛文龙').alive === false, '两笔都落了');
    eq(plain(w.book.list()).map((e) => [e.matter, e.who.name, e.receipt]), [['m2', '皇太极', 's1.r2'], ['m1', '毛文龙', 'r3']]);
  });

  await test('同名的不落：照全名报几位，照编号也不落（现有的死亡落账按名字认人）；两位都活着', async () => {
    const c = load(null, legacyWorld());
    const d = direct(c);
    const a = d.call({ who: '王忠', kind: '死', cause: '被斩' });
    need(!a.ok && a.reason === '名册里有2位「王忠」：王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕。这笔不落', a.reason);
    const b = d.call({ who: 'c-wz2', kind: '死', cause: '被斩' });
    need(!b.ok && /^名册里还有同名的 王忠（明·知县）〔c-wz1〕。现有的死亡落账按名字认人，分不清是哪一位，这笔不落$/.test(b.reason), b.reason);
    need(c.GM.chars.filter((ch) => ch.name === '王忠').every((ch) => ch.alive === true), '两位王忠都活着');
    need(d.w.book.size() === 0, '没落的不进账簿');
  });

  await test('认不出的给近似候选：又名排在最前、只有又名对上也不猜；差一个字、互相包含（去了空格标点）的算近；至多 5 个，同名的带编号、死了的标已殁；没写是谁的直说', async () => {
    const c = load(null, legacyWorld());
    const d = direct(c);
    const a = d.call({ who: '元素', kind: '死', cause: '被斩' });
    need(!a.ok && a.reason === '未找到「元素」；近似：袁崇焕（明·蓟辽督师），又名「元素」。这笔不落', a.reason);
    const b = d.call({ who: '刘兴', kind: '死', cause: '被斩' });
    need(!b.ok && /^未找到「刘兴」；近似：刘兴祚（后金）。/.test(b.reason), b.reason);
    const one = d.call({ who: '王文龙', kind: '死', cause: '被斩' });
    need(!one.ok && one.reason === '未找到「王文龙」；近似：毛文龙（明·东江总兵）。这笔不落', one.reason);
    const spaced = d.call({ who: '袁 崇焕', kind: '死', cause: '被斩' });
    need(!spaced.ok && spaced.reason === '未找到「袁 崇焕」；近似：袁崇焕（明·蓟辽督师）。这笔不落', spaced.reason);
    const longer = d.call({ who: '东江毛文龙', kind: '死', cause: '被斩' });
    need(!longer.ok && longer.reason === '未找到「东江毛文龙」；近似：毛文龙（明·东江总兵）。这笔不落', longer.reason);
    const nobody = d.call({ who: ' ', kind: '死', cause: '被斩' });
    need(!nobody.ok && nobody.reason === '没写是谁。这笔不落', nobody.reason);
    const n = d.call({ who: '某某某', kind: '死', cause: '被斩' });
    ['王甲', '王乙', '王丙', '王丁', '王戊'].forEach((name, i) => c.GM.chars.push({ id: 'c-w' + i, name, alive: i > 0, faction: '明' }));
    person(c, '王戊').aliases = ['王辛'];
    const many = d.call({ who: '王辛', kind: '死', cause: '被斩' });
    need(!many.ok && many.reason === '未找到「王辛」；近似：王戊（明），又名「王辛」；王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕；王甲（明·已殁）；王乙（明）。这笔不落', many.reason);
    need(!n.ok && /名册里没有相近的名字/.test(n.reason), n.reason);
    need(person(c, '袁崇焕').alive === true, '袁崇焕活着');
  });

  await test('已殁、已诈死的再写一次：未变；缺死因、无源的病故不落，世界原样；下了狱的病故有出处，照落；属国之主死由世子继，回执照实写', async () => {
    const c = load(null, legacyWorld());
    const d = direct(c);
    need(d.call({ who: '毛文龙', kind: '死', cause: '被斩' }).changed === true, '先斩了');
    const again = d.call({ who: '毛文龙', kind: '死', cause: '被斩' });
    need(again.ok && again.changed === false && again.text === '毛文龙（明）早已殁（第 5 回合，被斩），没有改动', again.text);
    const blank = d.call({ who: '刘兴祚', kind: '死', cause: '  ' });
    need(!blank.ok && blank.reason === '缺死因，这笔不落', blank.reason);
    const epitaphs = c.GM._epitaphs.length;
    const sick = d.call({ who: '刘兴祚', kind: '死', cause: '病故' });
    need(!sick.ok && /^死因「病故」是没有这回合起因的那类/.test(sick.reason), sick.reason);
    need(person(c, '刘兴祚').alive === true && c.GM._epitaphs.length === epitaphs, '无源的病故没落，墓志铭也没多');
    person(c, '刘兴祚')._imprisoned = true;
    const jailed = d.call({ who: '刘兴祚', kind: '死', cause: '病故' });
    need(jailed.ok && jailed.changed && person(c, '刘兴祚').alive === false, '下了狱的病故有出处，照落');
    const am = d.call({ who: '阿敏', kind: '诈死', cause: '诈死脱身' });
    need(am.ok && am.changed, am.reason);
    const amAgain = d.call({ who: '阿敏', kind: '死', cause: '被斩' });
    need(amAgain.ok && !amAgain.changed && amAgain.text === '阿敏（后金）已诈死（第 5 回合，诈死脱身），没有改动', amAgain.text);
    const king = d.call({ who: '李倧', kind: '死', cause: '被弑' });
    need(king.ok && king.text === '李倧（朝鲜·国王）·生死：存 → 殁，死因「被弑」。原任国王，已出缺。朝鲜首领由李淏继。\n记在 m1「甲」下。', king.text);
    need(c.GM.facs[2].leader === '李淏', '朝鲜由世子继');
    eq(plain(d.w.book.list()).map((e) => e.who.name), ['毛文龙', '刘兴祚', '阿敏', '李倧']);
  });

  await test('归哪一件：没开卷、没写件号的不落；件号不在案单上、已结的不落；写明件号的记在那件下', async () => {
    const c = load(null, legacyWorld());
    const w = c.TM.Referee.Writes.create();
    const docket = c.TM.Referee.Docket.create([{ title: '甲' }, { title: '乙' }]);
    const h = (input) => plain(w.tools[0].handler(input, { docket, round: 1, receiptId: 'x1' }));
    const none = h({ who: '毛文龙', kind: '死', cause: '被斩' });
    need(!none.ok && none.reason === '这笔不知归哪一件：先调卷开一件，或写明件号（matter）', none.reason);
    need(!h({ who: '毛文龙', kind: '死', cause: '被斩', matter: 'm9' }).ok, '件号不在案单上');
    docket.close('m1', { account: '办了' });
    const closed = h({ who: '毛文龙', kind: '死', cause: '被斩', matter: 'm1' });
    need(!closed.ok && closed.reason === 'm1 已结，不能再往里记账', closed.reason);
    need(person(c, '毛文龙').alive === true, '都没落');
    const ok = h({ who: '毛文龙', kind: '死', cause: '被斩', matter: 'm2' });
    need(ok.ok && ok.changed && /记在 m2「乙」下。$/.test(ok.text), ok.text);
    eq(plain(ok.matters), ['m2']);
    eq(plain(w.book.of('m2')).map((e) => e.who.name), ['毛文龙']);
  });

  await test('半路出错整笔回滚：死亡落账抛错、认人对不上，人、官、墓志铭都原样，账簿不记', async () => {
    const c = load(null, legacyWorld());
    c.GameEventBus = { emit() { throw new Error('总线坏了'); } };
    const d = direct(c);
    const r = d.call({ who: '袁崇焕', kind: '死', cause: '被斩' });
    need(!r.ok && r.reason === '落账没收，整笔没落：总线坏了', r.reason);
    const yuan = person(c, '袁崇焕');
    need(yuan.alive === true && !yuan.dead && yuan.officialTitle === '蓟辽督师', '人原样');
    need(c.GM.officeTree[0].positions[1].actualHolders.some((h) => h && h.characterId === 'c-ycw'), '席位原样');
    need(!(c.GM._epitaphs || []).some((e) => JSON.stringify(e).indexOf('袁崇焕') >= 0), '没留墓志铭');
    // 死亡落账认人和写口对不上（人没真死）：也整笔回滚
    delete c.GameEventBus;
    const find = c._fuzzyFindChar;
    c._fuzzyFindChar = () => null;
    c.findCharByName = () => null;
    const lost = d.call({ who: '袁崇焕', kind: '死', cause: '被斩' });
    need(!lost.ok && lost.reason === '落账没收，整笔没落：死亡落账没有落下', lost.reason);
    need(person(c, '袁崇焕').alive === true && !(c.GM._epitaphs || []).some((e) => JSON.stringify(e).indexOf('袁崇焕') >= 0), '认人对不上：墓志铭也回滚了');
    c._fuzzyFindChar = find;
    delete c.findCharByName;
    need(d.w.book.size() === 0, '账簿不记');
    need(d.call({ who: '袁崇焕', kind: '死', cause: '被斩' }).changed === true, '修好了就落');
  });

  await test('原生开局：按编号、全名认，别的势力的人照样落；同名的照样不落', async () => {
    const c = load(null, nativeWorld());
    const d = direct(c);
    const hj = d.call({ who: 'hj1', kind: '死', cause: '战殁' });
    need(hj.ok && hj.changed && hj.text === '皇太极（后金·大汗）·生死：存 → 殁，死因「战殁」。原任大汗，已出缺。后金首领出缺。\n记在 m1「甲」下。', hj.text);
    const houjin = c.GM.facs[1];
    need(person(c, '皇太极').alive === false && houjin.leaderId == null, '后金首领出缺（编号清了）');
    const mao = d.call({ who: '毛文龙', kind: '死', cause: '被斩' });
    need(mao.ok && mao.changed && mao.text === '毛文龙（明·东江总兵）·生死：存 → 殁，死因「被斩」。原任东江总兵，已出缺。东江军主帅出缺，士气 70 → 55。\n记在 m1「甲」下。', mao.reason || mao.text);
    const seat = c.GM.officeTree[0].positions[0];
    need(!(seat.actualHolders || []).some((h) => h && h.characterId === 'mw1'), '官制里按编号腾出了席位');
    need(c.GM.armies[0].commanderId == null, '东江军主帅按编号清了');
    eq(plain(d.w.book.list()).map((e) => [e.who.id, e.who.side, e.row.characterId]), [['hj1', '后金', 'hj1'], ['mw1', '明', 'mw1']]);
    const twin = d.call({ who: 'w2', kind: '死', cause: '被斩' });
    need(!twin.ok && /同名的 王忠（明·知县）〔w1〕/.test(twin.reason), twin.reason);
  });

  console.log('[smoke-referee-writes] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
