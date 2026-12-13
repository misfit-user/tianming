#!/usr/bin/env node
// scripts/smoke-referee-writes.js — 裁判的写口：架子与「生死」（推演两分·推2-1）
//
// 真落账代码（写回入口的打包、唯一的死亡落账、官制、原生开局的认人）和裁判的循环一起装进 vm，桩模型照脚本调写口。
// 断言世界真的变了、回执写的是落账以后的实数、落了的那笔记在它办的那件下；认不出、同名、无源、半路出错的都不落，世界原样。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { need, plain, eq, boot, model, stub, fixture, noViolations, lastResults } = require('./lib-referee-stub');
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
  // 认玩家那一方的势力也用游戏里的那个（tm-utils.js，原样取出）：党派、阶层只记玩家那一方的，地块的 player 那棵树是玩家那一方的
  ['_tmPlayerFaction', '_tmIsPlayerFaction'].forEach((fn) => vm.runInContext(functionSource(fs.readFileSync(path.join(WEB, 'tm-utils.js'), 'utf8'), fn), c, { filename: 'tm-utils.js:' + fn }));
  c.GM = world;
  c.P = Object.assign(c.P, { playerInfo: { characterName: '朱由检' } });
  c.events = events;
  return c;
}
function person(c, name) { return c.GM.chars.find((ch) => ch.name === name); }
// 桩收到的一条回执（tool_result）的正文
function text(r) { return typeof r.content === 'string' ? r.content : (r.content || []).map((b) => b.text || '').join(''); }
// 测试用的写口（登记要在 Writes.create 之前）：retitle 改人的官职，tally 记一串数。直接改世界（写法登记成自己报），只为测写前闸本身
function defineTestKinds(c) {
  const W = c.TM.Referee.Writes;
  W.define({
    name: 'retitle', field: 'test', writes: 'self', description: '（测试用）改官职',
    parameters: { type: 'object', properties: { who: { type: 'string' }, title: { type: 'string' }, matter: { type: 'string' } }, required: ['who', 'title'], additionalProperties: false },
    look: (input, kit) => { const found = kit.find('char', input.who); return found.it ? { keys: [kit.keyOf(found.it)], ch: found.it } : { stop: { ok: false, reason: kit.missText('char', input.who, found) } }; },
    run: (input, kit, how) => { const was = how.look.ch.officialTitle; how.look.ch.officialTitle = input.title; return { ok: true, changed: true, text: was + ' → ' + input.title, entry: { title: input.title } }; }
  });
  W.define({
    name: 'tally', field: 'test', writes: 'self', description: '（测试用）记一串数',
    parameters: { type: 'object', properties: { items: { type: 'array' }, matter: { type: 'string' } }, required: ['items'], additionalProperties: false },
    look: () => ({ keys: [] }),
    run: (input) => { c.GM._tally = (c.GM._tally || []).concat(input.items.map((x) => x.amount)); return { ok: true, changed: true, text: '记了 ' + input.items.length + ' 个数', entry: {} }; }
  });
}
// 测试自备的「查人」（正式的查的工具是推3 的事）：给模型看一个人的现值，记进这条对话看过的
function peek(c) {
  return {
    name: 'peek', description: '查人', effect: 'read', parameters: { type: 'object', properties: { who: { type: 'string' } }, required: ['who'] },
    handler: (input, ctx) => { const n = c.TM.Referee.Writes.show(ctx, 'char:' + input.who); return n ? { ok: true, text: n.text } : { ok: false, reason: '认不出「' + input.who + '」' }; }
  };
}
// 不走循环、直接调写口：开一件，按调用先后编回执号。先看后写另有专测：这里每写一笔，上一轮先把名册上的人都看一遍
// opts：items（案单的件，缺省一件「甲」）、closed（写前闸关的）
function direct(c, opts) {
  opts = opts || {};
  const R = c.TM.Referee, w = R.Writes.create({ closed: opts.closed });
  const docket = R.Docket.create(opts.items || [{ title: '甲' }]);
  docket.activate('m1');
  const book = R.seenBook(() => true);
  let seq = 0, round = 0;
  const lookAll = () => { const ctx = { seen: book.bind('look' + (++round), round) }; c.GM.chars.forEach((ch) => R.Writes.show(ctx, 'char:' + ch.id)); };
  return {
    w, docket,
    // name：调哪个写口，缺省「生死」
    call: (input, name) => {
      const tool = w.tools.find((t) => t.name === (name || 'death'));
      lookAll(); const rid = 'x' + (++seq); round++;
      return plain(tool.handler(input, { docket, round, receiptId: rid, seen: book.bind(rid, round) }));
    },
    // 结一件：照结案的工具（推3）那样调 closeMatter
    close: (id, account) => plain(w.closeMatter({ docket }, id, { account }))
  };
}
// 测试自备的「结案」（正式的结案工具是推3 的事）：参数照桩工具 close，办法是写口那份 closeMatter（先过结案核）
function conclude(w) {
  return {
    name: 'conclude', description: '结案（过结案核）', effect: 'control',
    parameters: { type: 'object', properties: { id: { type: 'string' }, account: { type: 'string' } }, required: ['id', 'account'] },
    handler: (input, ctx) => w.closeMatter(ctx, input.id, { account: input.account })
  };
}

(async () => {
  await test('「斩毛文龙」经写口落账：世界真变了，回执写前后实数；一轮里一笔坏一笔好，好的照落；别的势力的人、诈死照样落', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { who: 'c-mwl' }]]),
      m.use([['death', { who: '毛文竜', kind: '死', cause: '被斩' }], ['death', { who: '毛文龙', kind: '死', cause: '被斩' }]]),
      m.use([['close', { id: 'm1', account: '毛文龙被斩' }], ['open', { id: 'm2' }], ['peek', { who: '皇太极' }], ['peek', { who: '阿敏' }]]),
      m.use([['death', { who: '皇太极', kind: '死', cause: '战殁' }], ['death', { who: '阿敏', kind: '诈死', cause: '诈死脱身' }]]),
      m.use([['close', { id: 'm2', account: '皇太极战殁，阿敏诈死' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url, legacyWorld());
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '处置东江' }, { title: '后金动向' }], firstMessage: '这次推演的案单：\n- m1「处置东江」\n- m2「后金动向」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'death');
    eq(rows.map((x) => x.tag), ['未落', '已落', '已落', '已落']);
    need(rows[0].content === '【回执 r3·未落】未找到「毛文竜」；近似：毛文龙（明·东江总兵）。这笔不落', rows[0].content);
    eq(rows[0].matters, ['m1']);
    need(rows[1].content === '【回执 r4·已落】毛文龙（明·东江总兵）·生死：存 → 殁，死因「被斩」。原任东江总兵，已出缺。东江军主帅出缺，士气 70 → 55。\n记在 m1「处置东江」下。', rows[1].content);
    need(rows[2].content === '【回执 r9·已落】皇太极（后金·大汗）·生死：存 → 殁，死因「战殁」。原任大汗，已出缺。后金首领出缺。\n记在 m2「后金动向」下。', rows[2].content);
    need(rows[3].content === '【回执 r10·已落】阿敏（后金·二贝勒）·生死：存 → 诈死（明面上殁，实则藏匿），死因「诈死脱身」。原任二贝勒，已出缺。\n记在 m2「后金动向」下。', rows[3].content);
    const mao = person(c, '毛文龙'), hj = person(c, '皇太极'), am = person(c, '阿敏');
    need(mao.alive === false && mao.dead === true && mao.deathReason === '被斩' && mao.positionAtDeath === '东江总兵' && !mao.officialTitle, '毛文龙真死，官衔清了');
    need(!c.GM.officeTree[0].positions[0].actualHolders.some((h) => h && h.characterId === 'c-mwl'), '东江总兵的席位腾出来了');
    need(c.GM.armies[0].commander === '' && c.GM.armies[0].morale === 55, '东江军主帅出缺、士气降了');
    need(hj.alive === false && c.GM.facs[1].leader === '' && c.GM.facs[1].strength === 50, '后金首领死，后金首领出缺');
    need(am.alive === false && am._fakeDeath === true && c.GM._fakeDeathHolding['阿敏'], '阿敏诈死：明面上死，记着诈死');
    eq(c.GM._epitaphs.map((e) => e.name || e.charName || e.char), ['毛文龙', '皇太极']);
    need(c.events.some((e) => e === '死亡：毛文龙：被斩'), '死讯进了事件簿');
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.who.name, e.who.side, e.kind, e.cause, e.receipt, e.round]), [['death', 'character_deaths', '毛文龙', '明', '死', '被斩', 'r4', 2]]);
    eq(plain(w.book.of('m2')).map((e) => [e.who.name, e.who.side, e.kind, e.row]), [['皇太极', '后金', '死', { name: '皇太极', reason: '战殁', characterId: 'c-htj' }], ['阿敏', '后金', '诈死', { name: '阿敏', reason: '诈死脱身', type: 'fake', characterId: 'c-am' }]]);
    need(w.book.size() === 3, '账簿只记落了的三笔');
  });

  await test('分办：子裁判拿的是同一份写口，落的账记进同一本账簿，归在它办的那件下；看过的各算各的（主裁判查过的，子裁判没看过照样拦）', async () => {
    const m = model();
    const s = await stub([
      m.use([['peek', { who: '皇太极' }], ['delegate', { items: ['m2'], brief: '后金那边' }]]),
      m.use([['open', { id: 'm2' }], ['death', { who: '皇太极', kind: '死', cause: '战殁' }]]),
      m.use([['death', { who: '皇太极', kind: '死', cause: '战殁' }]]),
      m.use([['close', { id: 'm2', account: '皇太极战殁' }]]),
      m.say('m2 办完了。'),
      m.use([['open', { id: 'm1' }], ['peek', { who: '毛文龙' }]]),
      m.use([['death', { who: '毛文龙', kind: '死', cause: '被斩' }], ['close', { id: 'm1', account: '毛文龙被斩' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url, legacyWorld());
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { delegate: true, addTools: () => w.tools.concat(peek(c)), items: [{ title: '处置东江' }, { title: '后金动向' }], firstMessage: '这次推演的案单：\n- m1「处置东江」\n- m2「后金动向」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    need(person(c, '皇太极').alive === false && person(c, '毛文龙').alive === false, '两笔都落了');
    eq(plain(w.book.list()).map((e) => [e.matter, e.who.name, e.receipt]), [['m2', '皇太极', 's2.r3'], ['m1', '毛文龙', 'r5']]);
    // 子裁判（r2 分出去的叫 s2）头一笔：主裁判那条对话查过皇太极，不算它看过
    const blocked = s.seen.flatMap((row) => lastResults(row)).map(text).find((t) => t.startsWith('【回执 s2.r2'));
    need(blocked === '【回执 s2.r2·未落】写前先看，这笔先不落。现值：皇太极（后金·大汗）〔c-htj〕：在世（这次对话里你还没看过）。照现值再写一次就落', blocked);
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
    const book = c.TM.Referee.seenBook(() => true);
    c.TM.Referee.Writes.show({ seen: book.bind('x0', 1) }, 'char:毛文龙'); // 上一轮查过毛文龙
    const h = (input) => plain(w.tools[0].handler(input, { docket, round: 2, receiptId: 'x1', seen: book.bind('x1', 2) }));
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

  await test('账簿的归属和毛病由运行器记：写口给的明细里写了件号、回执号、写口名、字段、轮次也盖不了，这笔照记在它办的那件下；写了毛病（slip）、落下的批（landed）也不作数，这件照常结案', async () => {
    const c = load(null, legacyWorld());
    c.TM.Referee.Writes.define({
      name: 'stamp', field: 'test', writes: 'self', description: '（测试用）明细里带了归属那几样',
      parameters: { type: 'object', properties: { matter: { type: 'string' } }, additionalProperties: false },
      look: () => ({ keys: [] }),
      run: () => { c.GM._stamp = (c.GM._stamp || 0) + 1; return { ok: true, changed: true, text: '盖了一次', entry: { n: c.GM._stamp, matter: 'm2', receipt: 'other', tool: 'another', field: 'else', round: 77, slip: '来自明细', landed: [{ field: 'other', row: { n: 900 } }],
        moves: [{ what: 'test:n', dir: 1, text: '冒充' }], again: '冒充' } }; }
    });
    const d = direct(c, { items: [{ title: '甲' }, { title: '乙' }] });
    const r = d.call({}, 'stamp');
    need(r.ok && r.changed && r.text === '盖了一次\n记在 m1「甲」下。', JSON.stringify(r));
    eq(plain(d.w.book.of('m1')), [{ matter: 'm1', tool: 'stamp', field: 'test', receipt: 'x1', round: 2, n: 1 }]);
    eq(d.w.book.of('m2').length, 0);
    const shut = d.close('m1', '盖了一次');
    need(shut.ok, JSON.stringify(shut));
    eq(d.docket.get('m1').status, 'closed');
  });

  await test('写口落了却没给明细：账照记（归属照记、标出毛病），回执说已落、别再写；这件结案时标未成，以回执为准，经过不收', async () => {
    const c = load(null, legacyWorld());
    c.TM.Referee.Writes.define({
      name: 'bare', field: 'test', writes: 'self', description: '（测试用）落了不给明细',
      parameters: { type: 'object', properties: { matter: { type: 'string' } }, additionalProperties: false },
      look: () => ({ keys: [] }),
      run: () => { c.GM._bare = (c.GM._bare || 0) + 1; return { ok: true, changed: true, text: '加了一' }; }
    });
    const d = direct(c);
    const r = d.call({}, 'bare');
    need(r.ok && r.changed && r.text === '加了一\n记在 m1「甲」下。\n这笔已落，账上记了；写口的回执出了毛病（写口没给明细），别再写一次。', r.text);
    eq(plain(d.w.book.of('m1')), [{ matter: 'm1', tool: 'bare', field: 'test', receipt: 'x1', round: 2, slip: '写口没给明细', landed: [] }]);
    const shut = d.close('m1', '加了一');
    need(!shut.ok && shut.reason === 'm1 标未成：x1 bare：写口没给明细。这几笔已落、账上记不全（写口的毛病，不是你写错了），这件结不了正常的案。以回执为准，经过不收，不用再办', shut.reason);
    const item = d.docket.get('m1');
    eq([item.status, item.account || ''], ['failed', '']);
  });

  await test('正式写口只自报落了、落账器没落下什么：照没落算，账上不记，回执说是写口的毛病，写口那句不作数（写法缺省是经落账器，登记了自己报的假写口才照它报的算）；写法写错的登记不上', async () => {
    const c = load(null, legacyWorld());
    const W = c.TM.Referee.Writes;
    const fake = (extra) => Object.assign({
      name: 'hollow', field: 'test', description: '（测试用）没经落账器，只报落了',
      parameters: { type: 'object', properties: { matter: { type: 'string' } }, additionalProperties: false },
      look: () => ({ keys: [] }),
      run: () => ({ ok: true, changed: true, text: '自报完成', entry: { n: 1 } })
    }, extra);
    let threw = '';
    try { W.define(fake({ writes: 'ledger' })); } catch (e) { threw = e.message; }
    eq(threw, '写口的写法只有缺省（经落账器）和 self（写口自己报）：hollow');
    W.define(fake());
    const d = direct(c);
    const r = d.call({}, 'hollow');
    eq([r.ok, r.changed, r.reason, r.text], [false, false, '写口报落了，落账器却没落下什么：照没落算，账上不记（写口的毛病，不是你写错了）', '']);
    eq(d.w.book.size(), 0);
  });

  await test('一个写口按种落不同的字段：账上记的字段是落账器真落下的那一批的，不是登记的那个', async () => {
    const c = load(null, legacyWorld());
    c.TM.Referee.Writes.define({
      name: 'twofold', field: 'faction_relation_shift', description: '（测试用）登记的是关系，这一种落的是死亡',
      parameters: { type: 'object', properties: { who: { type: 'string' }, matter: { type: 'string' } }, additionalProperties: false },
      look: (input, kit) => { const found = kit.find('char', input.who); return { keys: [kit.keyOf(found.it)], ch: found.it }; },
      run: (input, kit, how) => {
        const ch = how.look.ch;
        if (!kit.applyField('character_deaths', { name: ch.name, characterId: ch.id, reason: '被斩' }, { _landCharacterDeaths: true }).ok) return { ok: false, reason: '没落' };
        return { ok: true, changed: true, text: ch.name + '已殁', entry: { who: ch.name } };
      }
    });
    const d = direct(c);
    const r = d.call({ who: '阿敏' }, 'twofold');
    need(r.ok && r.changed, r.reason || r.text);
    eq(plain(d.w.book.of('m1')).map((e) => [e.tool, e.field, e.who]), [['twofold', 'character_deaths', '阿敏']]);
  });

  await test('写口经落账器落了以后出错、报没落、报没改动：照落了记（账上记下真落的那批），回执说已落、别再写，写口那句不作数；再写同一个人未变，不重落', async () => {
    const c = load(null, legacyWorld());
    c.TM.Referee.Writes.define({
      name: 'shaky', field: 'character_deaths', description: '（测试用）经落账器落了死亡，之后出错、报没落或报没改动',
      parameters: { type: 'object', properties: { who: { type: 'string' }, then: { type: 'string' }, matter: { type: 'string' } }, additionalProperties: false },
      look: (input, kit) => { const found = kit.find('char', input.who); return { keys: [kit.keyOf(found.it)], ch: found.it }; },
      run: (input, kit, how) => {
        const ch = how.look.ch;
        if (!kit.applyField('character_deaths', { name: ch.name, characterId: ch.id, reason: '被斩' }, { _landCharacterDeaths: true }).ok) return { ok: false, reason: '没落' };
        if (input.then === 'throw') throw new Error('回执拼不出来');
        if (input.then === 'quiet') return { ok: true, changed: false, text: ch.name + '没有改动' };
        return { ok: false, reason: '回执拼不出来' };
      }
    });
    const d = direct(c);
    const a = d.call({ who: '阿敏', then: 'throw' }, 'shaky');
    need(a.ok && a.changed && a.text === '记在 m1「甲」下。\n这笔已落，账上记了；写口的回执出了毛病（落账以后写口出错：回执拼不出来），别再写一次。', a.text);
    const b = d.call({ who: '刘兴祚', then: 'deny' }, 'shaky');
    need(b.ok && b.changed && b.reason === undefined && b.text === '记在 m1「甲」下。\n这笔已落，账上记了；写口的回执出了毛病（写口报没落，落账器已落；写口说：回执拼不出来），别再写一次。', JSON.stringify(b));
    const q = d.call({ who: '李淏', then: 'quiet' }, 'shaky');
    need(q.ok && q.changed && q.text === '记在 m1「甲」下。\n这笔已落，账上记了；写口的回执出了毛病（写口报没有改动，落账器已落），别再写一次。', q.text);
    eq(['阿敏', '刘兴祚', '李淏'].map((n) => person(c, n).alive), [false, false, false]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.receipt, e.tool, e.slip, e.landed.map((l) => l.field + ':' + l.row.name)]), [
      ['x1', 'shaky', '落账以后写口出错：回执拼不出来', ['character_deaths:阿敏']],
      ['x2', 'shaky', '写口报没落，落账器已落；写口说：回执拼不出来', ['character_deaths:刘兴祚']],
      ['x3', 'shaky', '写口报没有改动，落账器已落', ['character_deaths:李淏']]
    ]);
    const again = d.call({ who: '阿敏', kind: '死', cause: '被斩' });
    need(again.ok && !again.changed, again.text || again.reason);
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

  await test('认对象（推2b-2）：写了哪一方（势力名或编号），按名字只在那一方里认，各方同名的照样报出来；那一方有几个同名的列候选；那一方没有、别的方有的写明；方认不出、编号不在写明的那一方都直说；势力照同一套认', async () => {
    const legacy = load(null, legacyWorld()), W = legacy.TM.Referee.Writes;
    const say = (X, sort, ref, side) => X.missText(sort, ref, X.find(sort, ref, side));
    // 旧式开局：势力没有编号，写势力名
    const hou = W.find('char', '王忠', '后金');
    need(hou.it && hou.it.id === 'c-wz2', JSON.stringify(plain(hou)));
    eq(plain(hou.namesakes).map((x) => x.id), ['c-wz1']); // 别的方同名的照样报：按名字落账的写口（生死）要看
    let s = say(W, 'char', '王忠', '朝鲜');
    need(s === '朝鲜那一方未找到「王忠」；别的方有：王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕', s);
    s = say(W, 'char', '刘兴', '后金');
    need(s === '后金那一方未找到「刘兴」；近似：刘兴祚（后金）', s);
    s = say(W, 'char', '刘兴', '明');
    need(s === '明那一方未找到「刘兴」；那一方没有相近的名字', s);
    s = say(W, 'char', 'c-wz1', '后金');
    need(s === '「c-wz1」是王忠（明·知县）〔c-wz1〕，不在写明的后金那一方', s);
    s = say(W, 'char', '王忠', '后晋');
    need(s === '认不出写明的那一方：未找到势力「后晋」；近似：后金', s);
    need(W.find('fac', '朝鲜').it === legacy.GM.facs[2], '势力按名字认');
    s = say(W, 'fac', ' ');
    need(s === '没写是哪个势力', s);
    legacy.GM.chars.push({ id: 'c-wz3', name: '王忠', alive: true, faction: '后金' });
    s = say(W, 'char', '王忠', '后金');
    need(s === '后金那一方有2位「王忠」：王忠（后金·牛录额真）〔c-wz2〕；王忠（后金）〔c-wz3〕', s);
    // 原生开局：势力写编号也认
    const native = load(null, nativeWorld()), N = native.TM.Referee.Writes;
    const w2 = N.find('char', '王忠', 'houjin');
    need(w2.it && w2.it.id === 'w2', JSON.stringify(plain(w2)));
    need(N.find('fac', 'houjin').it === native.GM.facs[1], '势力按编号认');
  });

  await test('认对象·军：照同一套认，称呼带哪一方和主帅（主帅照编号在名册里认）；写了「某某部」的，主帅对上的那支排进近似候选最前，不猜', async () => {
    const c = load(null, legacyWorld()), W = c.TM.Referee.Writes;
    const say = (ref, side) => W.missText('army', ref, W.find('army', ref, side));
    c.GM.armies.push({ id: 'a-x1', name: '援军', faction: '明', commander: '袁崇焕' }, { id: 'a-x2', name: '援军', faction: '后金', commanderId: 'c-am' });
    need(W.find('army', '东江军').it === c.GM.armies[0], '照军名认');
    let s = say('援军');
    need(s === '各军里有2支「援军」：援军（明·主帅袁崇焕）〔a-x1〕；援军（后金·主帅阿敏）〔a-x2〕', s);
    need(W.find('army', '援军', '后金').it.id === 'a-x2', '写明哪一方就只在那一方里认');
    s = say('阿敏所部');
    need(s === '未找到军「阿敏所部」；近似：援军（后金·主帅阿敏）〔a-x2〕，主帅阿敏', s);
    s = say('代善', '后金');
    need(s === '后金那一方未找到军「代善」；那一方没有相近的名字', s);
  });

  await test('认对象·党派与阶层：局中只记玩家那一方的，剧本没写势力的就是那一方的；写了别的一方、那一方一个也没有的，直说那一方局中没有这本账；跨势力的党派照它写的势力', async () => {
    const c = load(null, legacyWorld()), W = c.TM.Referee.Writes;
    const say = (sort, ref, side) => W.missText(sort, ref, W.find(sort, ref, side));
    c.GM.facs[0].isPlayer = true;
    c.GM.parties = [{ id: 'p-dl', name: '东林党', faction: '明' }, { id: 'p-x', name: '通虏派', faction: '后金', crossFaction: true }];
    c.GM.classes = [{ id: 'k-sdf', name: '士大夫' }, { id: 'k-gj', name: '工匠', faction: '明' }];
    need(W.find('class', '士大夫', '明').it.id === 'k-sdf', '没写势力的阶层算玩家那一方的');
    let s = say('class', '大夫');
    need(s === '未找到阶层「大夫」；近似：士大夫（明）', s);
    s = say('class', '工匠', '后金');
    need(s === '后金那一方局中没有阶层的账（局中只记玩家那一方的阶层）', s);
    need(W.find('party', '通虏派', '后金').it.id === 'p-x', '跨势力的党派照它写的势力认');
    s = say('party', '通虏派', '明');
    need(s === '明那一方未找到党派「通虏派」；别的方有：通虏派（后金）〔p-x〕', s);
    s = say('party', '东林党', '朝鲜');
    need(s === '朝鲜那一方局中没有党派的账（局中只记玩家那一方的党派）', s);
    c.GM.parties = [];
    s = say('party', '东林党', '明');
    need(s === '明那一方局中没有党派的账', s);
    // 势力上没有标记的，照玩家信息里写的势力
    c.GM.facs[0].isPlayer = false; c.P.playerInfo.factionName = '后金';
    need(W.find('class', '士大夫', '后金').it.id === 'k-sdf', '照玩家信息认玩家那一方');
  });

  await test('认对象·地块：各方一棵区划树，哪一方照那棵树写的势力（写了势力、键是 player、键是势力名都认）；同名的列候选带上级和编号；写明哪一方只在那一方里认', async () => {
    const c = load(null, legacyWorld()), W = c.TM.Referee.Writes;
    const say = (ref, side) => W.missText('place', ref, W.find('place', ref, side));
    c.GM.facs[0].isPlayer = true;
    c.GM.adminHierarchy = {
      player: { divisions: [
        { id: 'd-nzl', name: '南直隶', children: [{ id: 'd-tp1', name: '太平府' }] },
        { id: 'd-gx', name: '广西', children: [{ id: 'd-tp2', name: '太平府' }] },
        { id: 'd-hd1', name: '河东', children: [] }] },
      houjin: { factionName: '后金', divisions: [{ id: 'd-hd2', name: '河东', children: [{ id: 'd-sy', name: '沈阳' }] }] },
      朝鲜: { divisions: [{ id: 'd-hs', name: '汉城' }] }
    };
    let s = say('太平府', '明');
    need(s === '明那一方有2处「太平府」：太平府（明，属南直隶）〔d-tp1〕；太平府（明，属广西）〔d-tp2〕', s);
    need(W.find('place', 'd-tp2').it === c.GM.adminHierarchy.player.divisions[1].children[0], '照编号认');
    s = say('河东');
    need(s === '各方区划里有2处「河东」：河东（明）〔d-hd1〕；河东（后金）〔d-hd2〕', s);
    need(W.find('place', '河东', '后金').it.id === 'd-hd2', '写明哪一方只在那一方里认');
    s = say('沈阳', '明');
    need(s === '明那一方未找到地块「沈阳」；别的方有：沈阳（后金，属河东）〔d-sy〕', s);
    need(W.find('place', '汉城', '朝鲜').it.id === 'd-hs', '树的键是势力名');
  });

  await test('先看后写：没看过就写，这笔先不落，回执给现值；同一轮里再写一笔也不落（写的时候还没看到）；下一轮照现值再写就落', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['death', { who: '毛文龙', kind: '死', cause: '被斩' }], ['death', { who: 'c-mwl', kind: '死', cause: '被斩' }]]),
      m.use([['death', { who: '毛文龙', kind: '死', cause: '被斩' }]]),
      m.use([['close', { id: 'm1', account: '毛文龙被斩' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url, legacyWorld());
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '处置东江' }], firstMessage: '这次推演的案单：\n- m1「处置东江」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'death');
    eq(rows.map((x) => x.tag), ['未落', '未落', '已落']);
    need(rows[0].content === '【回执 r2·未落】写前先看，这笔先不落。现值：毛文龙（明·东江总兵）〔c-mwl〕：在世（这次对话里你还没看过）。照现值再写一次就落', rows[0].content);
    need(rows[1].content === '【回执 r3·未落】写前先看，这笔先不落。现值：毛文龙（明·东江总兵）〔c-mwl〕：在世（你这一轮才看到它，同一轮的调用是一起发的）。照现值再写一次就落', rows[1].content);
    need(rows[2].content.startsWith('【回执 r4·已落】毛文龙（明·东江总兵）·生死：存 → 殁'), rows[2].content);
    need(person(c, '毛文龙').alive === false, '照现值再写的那笔落了');
    eq(plain(w.book.list()).map((e) => e.receipt), ['r4']);
  });

  await test('看过以后变了要再看：别处改了他，回执写看到的和现值；自己落了的照原来那次看过的算，同一轮接着写同一个人不用再看', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { who: 'c-mwl' }]]),
      m.use([['retitle', { who: '毛文龙', title: '辽东总兵' }], ['retitle', { who: '毛文龙', title: '左都督' }]]),
      m.use([['meddle', { title: '平辽总兵' }]]),
      m.use([['retitle', { who: '毛文龙', title: '总兵官' }]]),
      m.use([['retitle', { who: '毛文龙', title: '总兵官' }]]),
      m.use([['close', { id: 'm1', account: '改了几回官职' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url, legacyWorld());
    defineTestKinds(c);
    const w = c.TM.Referee.Writes.create();
    // 别处改了他：不经写口，直接改世界（如另一位子裁判、引擎）
    const meddle = { name: 'meddle', description: '（测试用）别处改官职', effect: 'runtime-write', parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
      handler: (input) => { person(c, '毛文龙').officialTitle = input.title; return { ok: true, changed: true, text: '改了' }; } };
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c), meddle), items: [{ title: '处置东江' }], firstMessage: '这次推演的案单：\n- m1「处置东江」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'retitle');
    eq(rows.map((x) => [x.id, x.tag]), [['r3', '已落'], ['r4', '已落'], ['r6', '未落'], ['r7', '已落']]);
    need(rows[2].content === '【回执 r6·未落】写前先看，这笔先不落。现值：毛文龙（明·平辽总兵）〔c-mwl〕：在世（你看过以后它变了，你看到的是：毛文龙（明·左都督）〔c-mwl〕：在世）。照现值再写一次就落', rows[2].content);
    need(person(c, '毛文龙').officialTitle === '总兵官', '照现值再写的落了');
  });

  await test('看过的回执不在眼前了要再看：压前情压掉的、结案收起的都不算看过', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { who: '皇太极' }]]),
      m.use([['peek', { who: '毛文龙' }], ['close', { id: 'm1', account: '查明了' }], ['open', { id: 'm2' }]]),
      m.fail(400, 'prompt is too long: 250000 tokens > 200000 maximum'),
      m.use([['death', { who: '皇太极', kind: '死', cause: '战殁' }], ['death', { who: '毛文龙', kind: '死', cause: '被斩' }]]),
      m.use([['death', { who: '皇太极', kind: '死', cause: '战殁' }], ['death', { who: '毛文龙', kind: '死', cause: '被斩' }]]),
      m.use([['close', { id: 'm2', account: '两人皆死' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url, legacyWorld());
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '查明虚实' }, { title: '处置' }], firstMessage: '这次推演的案单：\n- m1「查明虚实」\n- m2「处置」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    // 压前情时 m1 已结：它的回执先折起，再压到只留近尾一轮——查皇太极的 r2 压掉了，查毛文龙的 r3 还在对话里、已收起
    const results = plain(f.run.conversation()).messages.filter((x) => x.role === 'tool').flatMap((x) => x.results);
    need(!results.some((x) => x.receipt === 'r2'), 'r2 压掉了');
    need(results.some((x) => x.receipt === 'r3' && x.folded === true), 'r3 还在、已收起');
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'death');
    eq(rows.map((x) => [x.id, x.tag]), [['r6', '未落'], ['r7', '未落'], ['r8', '已落'], ['r9', '已落']]);
    need(rows[0].content === '【回执 r6·未落】写前先看，这笔先不落。现值：皇太极（后金·大汗）〔c-htj〕：在世（你看过的那张回执 r2 已收起或压掉了）。照现值再写一次就落', rows[0].content);
    need(rows[1].content === '【回执 r7·未落】写前先看，这笔先不落。现值：毛文龙（明·东江总兵）〔c-mwl〕：在世（你看过的那张回执 r3 已收起或压掉了）。照现值再写一次就落', rows[1].content);
  });

  await test('同件同向先不落：同一件下同一样、同一方向已落过的，没写明是另一笔先不落，回执列出已落的那笔；反向的、别的一样、别的件、写明 again 的照落；增减只由运行器记', async () => {
    const c = load(null, legacyWorld());
    c.TM.Referee.Writes.define({
      name: 'nudge', field: 'test', writes: 'self', description: '（测试用）把一样东西往上或往下推一格',
      parameters: { type: 'object', properties: { what: { type: 'string' }, dir: { type: 'string' }, again: { type: 'string' }, matter: { type: 'string' } }, additionalProperties: false },
      look: (input) => ({ keys: [], moves: [{ what: 'test:' + input.what, dir: input.dir === '升' ? 1 : -1, text: input.what + input.dir }] }),
      run: (input) => {
        const g = c.GM._nudge = c.GM._nudge || {};
        g[input.what] = (g[input.what] || 0) + (input.dir === '升' ? 1 : -1);
        return { ok: true, changed: true, text: input.what + '→' + g[input.what], entry: { what: input.what, moves: [{ what: 'test:z', dir: 1, text: '冒充' }], again: '冒充' } };
      }
    });
    c.TM.Referee.Writes.define({
      name: 'noagain', field: 'test', writes: 'self', description: '（测试用）报了增减、参数里却没有 again',
      parameters: { type: 'object', properties: { matter: { type: 'string' } }, additionalProperties: false },
      look: () => ({ keys: [], moves: [{ what: 'test:a', dir: 1, text: 'a升' }] }),
      run: () => ({ ok: true, changed: true, text: '不该到这里', entry: {} })
    });
    c.TM.Referee.Writes.define({
      name: 'badmove', field: 'test', writes: 'self', description: '（测试用）报的增减不对',
      parameters: { type: 'object', properties: { again: { type: 'string' }, matter: { type: 'string' } }, additionalProperties: false },
      look: () => ({ keys: [], moves: [{ what: 'test:a', dir: 2, text: 'a升' }] }),
      run: () => ({ ok: true, changed: true, text: '不该到这里', entry: {} })
    });
    const d = direct(c, { items: [{ title: '甲' }, { title: '乙' }] });
    const call = (input) => d.call(input, 'nudge');
    need(call({ what: 'a', dir: '升' }).changed, '头一笔照落');
    const dup = call({ what: 'a', dir: '升' });
    eq([dup.ok, dup.changed, dup.reason], [false, false, '疑似重复，这笔先不落：m1 下已落过同一样、同一方向的——x1 nudge：a升。是同一笔就不用再写；真是另一笔，在 again 写明缘由再调']);
    eq(c.GM._nudge, { a: 1 });
    need(call({ what: 'a', dir: '降' }).changed && call({ what: 'b', dir: '升' }).changed && call({ what: 'z', dir: '升' }).changed, '反向的、别的一样照落；明细里冒充的增减不作数');
    need(call({ what: 'a', dir: '升', again: '另一场仗' }).changed, '写明是另一笔照落');
    need(call({ what: 'a', dir: '升', matter: 'm2' }).changed, '别的件照落');
    eq(c.GM._nudge, { a: 2, b: 1, z: 1 });
    eq(plain(d.w.book.of('m1')).map((r) => [r.receipt, r.what, r.moves, r.again || '']), [
      ['x1', 'a', [{ what: 'test:a', dir: 1, text: 'a升' }], ''],
      ['x3', 'a', [{ what: 'test:a', dir: -1, text: 'a降' }], ''],
      ['x4', 'b', [{ what: 'test:b', dir: 1, text: 'b升' }], ''],
      ['x5', 'z', [{ what: 'test:z', dir: 1, text: 'z升' }], ''],
      ['x6', 'a', [{ what: 'test:a', dir: 1, text: 'a升' }], '另一场仗']]);
    const third = call({ what: 'a', dir: '升' });
    need(!third.changed && third.reason.includes('——x1 nudge：a升；x6 nudge：a升。'), third.reason);
    let threw = '';
    try { d.call({}, 'noagain'); } catch (e) { threw = e.message; }
    eq(threw, '写口 noagain 报了增减（moves），参数里要有 again');
    try { d.call({}, 'badmove'); } catch (e) { threw = e.message; }
    eq(threw, '写口 badmove 报的增减不对：要有 what、text，dir 是 1 或 -1');
  });

  await test('按来处开关：关了「自由」的生死，这类件调了就拦，世界不动；别的来处照落；增补的件来处是「增补」，也关得住；要关的写口没登记，当场报错', async () => {
    const c = load(null, legacyWorld());
    const d = direct(c, { items: [{ title: '议处东江', from: '令' }, { title: '后金内变', from: '自由' }], closed: { '自由': ['death'], '增补': ['death'] } });
    const no = d.call({ who: '皇太极', kind: '死', cause: '被弑', matter: 'm2' });
    need(!no.ok && no.reason === 'm2 的来处是「自由」，这类件不许用 death 写（写前闸关着），这笔不落', no.reason);
    need(person(c, '皇太极').alive === true, '皇太极活着');
    const yes = d.call({ who: '毛文龙', kind: '死', cause: '被斩', matter: 'm1' });
    need(yes.ok && yes.changed && person(c, '毛文龙').alive === false, '来处是「令」的照落');
    const added = d.docket.add({ title: '新冒出来的事', from: '令' });
    need(added.ok && added.item.from === '增补', '增补的来处由案单定，工具说了不算');
    const no2 = d.call({ who: '阿敏', kind: '死', cause: '被斩', matter: added.item.id });
    need(!no2.ok && /来处是「增补」/.test(no2.reason) && person(c, '阿敏').alive === true, no2.reason);
    eq(plain(d.w.book.list()).map((e) => e.who.name), ['毛文龙']);
    // 不给这条对话看过的，闸不让绕过：当场报错
    let bare = '';
    try { d.w.tools[0].handler({ who: '阿敏', kind: '死', cause: '被斩' }, { docket: d.docket, round: 9, receiptId: 'y1' }); } catch (e) { bare = e.message; }
    need(bare === '写口要在推演的对话里用：ctx 缺 seen（这条对话看过的）' && person(c, '阿敏').alive === true, bare);
    let thrown = '';
    try { c.TM.Referee.Writes.create({ closed: { '自由': ['deaht'] } }); } catch (e) { thrown = e.message; }
    need(thrown === '写前闸要关的写口没有登记：deaht', thrown);
  });

  await test('数得是有限数：参数里哪儿有不是有限数的（模型写 1e999，解出来是 Infinity）都不落；循环查参数时顶层的直说不是有限数', async () => {
    const c = load(null, legacyWorld());
    defineTestKinds(c);
    const d = direct(c);
    const bad = d.call({ items: [{ amount: 3 }, { amount: JSON.parse('1e999') }] }, 'tally');
    need(!bad.ok && bad.reason === '「items[1].amount」不是有限数，这笔不落', bad.reason);
    need(c.GM._tally === undefined, '一个数也没记');
    const good = d.call({ items: [{ amount: 3 }, { amount: -2.5 }] }, 'tally');
    need(good.ok && good.changed, good.reason);
    eq(plain(c.GM._tally), [3, -2.5]);
    eq(c.TM.Referee.checkInput({ type: 'object', properties: { amount: { type: 'number' } } }, { amount: -Infinity }), '「amount」不是有限数');
  });

  await test('结案核：「毛文龙被斩」写进经过而没落账，结案被退回，回执写明哪一句对不上、调哪个写口补；补了账才结得了', async () => {
    const m = model();
    const account = '毛文龙被斩于双岛，东江诸将惶惶';
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { who: '毛文龙' }]]),
      m.use([['conclude', { id: 'm1', account }]]),
      m.use([['death', { who: '毛文龙', kind: '死', cause: '被斩' }]]),
      m.use([['conclude', { id: 'm1', account }]]),
      m.say('收工。')
    ]);
    const c = load(s.url, legacyWorld());
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c), conclude(w)), items: [{ title: '处置东江' }], firstMessage: '这次推演的案单：\n- m1「处置东江」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'conclude');
    eq(rows.map((x) => [x.id, x.tag]), [['r3', '未落'], ['r5', '']]);
    need(rows[0].content === '【回执 r3·未落】m1 没结：结案核退回（第 1 次；退回 2 次后再对不上就标未成）。经过写了「毛文龙被斩」，账上没有这条死讯，世上毛文龙（明·东江总兵）仍在。补账（调 death），或者改经过', rows[0].content);
    need(rows[1].content === '【回执 r5】m1「处置东江」已结', rows[1].content);
    const item = plain(f.run.docket.get('m1'));
    eq([item.status, item.returns, item.account], ['closed', 1, account]);
    eq(plain(f.run.docket.log()).map((e) => [e.type, e.id]), [['return', 'm1'], ['close', 'm1']]);
    need(person(c, '毛文龙').alive === false, '补的那笔落了');
  });

  await test('结案核只比死：别的势力的人照样比；死了的、诈死的不比（在哪件下落的都算）；下狱归人事（推2-3），施事的「斩获甚众」不算他死；名和字各写一次只报一条', async () => {
    const c = load(null, legacyWorld());
    const d = direct(c, { items: [{ title: '处置东江' }, { title: '后金动向' }] });
    need(d.call({ who: '毛文龙', kind: '死', cause: '被斩' }).changed && d.call({ who: '阿敏', kind: '诈死', cause: '诈死脱身' }).changed, '先在 m1 下落了两笔');
    person(c, '皇太极').zi = '天聪';
    const a = d.close('m2', '毛文龙被斩以后，元素下狱，阿敏自尽，袁崇焕斩获甚众。皇太极为乱兵所杀，天聪遇害的消息传遍辽东。');
    need(!a.ok && a.reason === 'm2 没结：结案核退回（第 1 次；退回 2 次后再对不上就标未成）。经过写了「皇太极为乱兵所杀」，账上没有这条死讯，世上皇太极（后金·大汗）仍在。补账（调 death），或者改经过', a.reason);
    need(person(c, '袁崇焕').alive === true && !person(c, '袁崇焕')._imprisoned, '世界不动');
    need(d.close('m1', '毛文龙被斩，阿敏诈死遁去').ok, 'm1 的经过和世上对得上，结了');
  });

  await test('结案核退回到上限还不符，标未成，以回执为准；同名的都列出来（扫法按名字认，分不清写的是哪一位）', async () => {
    const c = load(null, legacyWorld());
    const d = direct(c);
    const say = '王忠病故于任上';
    const why = '经过写了「王忠病故」，账上没有这条死讯，世上王忠（明·知县）〔c-wz1〕、王忠（后金·牛录额真）〔c-wz2〕都仍在';
    const a = d.close('m1', say);
    need(!a.ok && a.reason === 'm1 没结：结案核退回（第 1 次；退回 2 次后再对不上就标未成）。' + why + '。补账（调 death），或者改经过', a.reason);
    const b = d.close('m1', say);
    need(!b.ok && b.reason.startsWith('m1 没结：结案核退回（第 2 次；'), b.reason);
    const f = d.close('m1', say);
    need(!f.ok && f.reason === 'm1 标未成：结案核退回 2 次仍对不上（' + why + '）。这件以回执为准，经过不收，不用再办', f.reason);
    const item = plain(d.docket.get('m1'));
    eq([item.status, item.returns, item.account, item.reason, item.by], ['failed', 2, '', '退回 2 次仍对不上：' + why, 'check']);
    const again = d.close('m1', '王忠无恙');
    need(!again.ok && again.reason === 'm1 未成，不能再结', again.reason);
  });

  // Codex 12-12：拿真写口一路走到底（落账、结案核、账簿、回执），再中途关了游戏续办。续办是读回按键前的存档、照日志重办，
  // 终态要和没断过的一样：死讯照样重落一次，不能按回执编号去重吞掉，也不能落两次
  await test('贯穿：生死经循环落账、结案核退回、补账、退回后又写一次（未变）、结了；中途关了游戏，读回按键前的存档照日志续办，世界、事件簿、账簿、回执、案单与一口气办完的逐条相同', async () => {
    const J = boot('http://127.0.0.1:9/v1/messages').TM.Referee.Journal;
    const FP = { fingerprint: 'fp-through', world: 'camp|tl' };
    const account = '毛文龙被斩于双岛，东江诸将惶惶';
    const m = model();
    const steps = [
      m.use([['open', { id: 'm1' }], ['peek', { who: '毛文龙' }]]),
      m.use([['conclude', { id: 'm1', account }]]),
      m.use([['death', { who: '毛文龙', kind: '死', cause: '被斩' }]]),
      m.use([['death', { who: '毛文龙', kind: '死', cause: '被斩' }], ['nap', {}]]),
      m.use([['conclude', { id: 'm1', account }]]),
      m.say('收工。')
    ];
    // nap：掐断的那一盘里一直不回（当游戏关了），别的盘里照常回
    const nap = (onHang) => ({ name: 'nap', description: '（测试用：办到这里游戏关了）', effect: 'read', parameters: { type: 'object', properties: {} },
      handler: () => { if (!onHang) return { ok: true, text: '记下了' }; onHang(); return new Promise(() => {}); } });
    // 开一盘：世界是按键之前的那份（每盘新造），写口和账簿也是新的
    async function begin(script, more) {
      more = more || {};
      const s = await stub(script);
      const c = load(s.url, legacyWorld());
      const w = c.TM.Referee.Writes.create();
      const f = fixture(c, Object.assign({ addTools: () => w.tools.concat(peek(c), conclude(w), nap(more.onHang)), items: [{ title: '处置东江' }], firstMessage: '这次推演的案单：\n- m1「处置东江」' }, more.run));
      return { s, c, w, f };
    }
    // 续办不录掷骰（3.12：重办的以重办为准，回执正文不同才记一笔）：腾出席位时随手掷的占位编号每次不同，比终态时不比它
    const end = (t) => ({
      world: JSON.parse(JSON.stringify(t.c.GM).replace(/"placeholderId":"ph_[0-9a-z]*"/g, '"placeholderId":"ph_*"')),
      events: t.c.events.slice(), book: plain(t.w.book.of('m1')), item: plain(t.f.run.docket.get('m1')),
      receipts: plain(t.f.run.receipts()).map((r) => { delete r.at; return r; }) // 回执里只有落下的时刻每次不同
    });

    const ref = await begin(steps);
    eq(plain((await ref.f.run.go()).stop).reason, 'done');
    noViolations(ref.s);
    await ref.s.close();
    const A = end(ref);
    eq(A.receipts.filter((r) => r.tool === 'death' || r.tool === 'conclude').map((r) => [r.id, r.tool, r.tag]),
      [['r3', 'conclude', '未落'], ['r4', 'death', '已落'], ['r5', 'death', '未变'], ['r7', 'conclude', '']]);
    need(A.receipts[3].content === '【回执 r4·已落】毛文龙（明·东江总兵）·生死：存 → 殁，死因「被斩」。原任东江总兵，已出缺。东江军主帅出缺，士气 70 → 55。\n记在 m1「处置东江」下。', A.receipts[3].content);
    const mao = A.world.chars.find((ch) => ch.name === '毛文龙');
    need(mao.alive === false && mao.deathReason === '被斩' && mao.positionAtDeath === '东江总兵', '毛文龙真死');
    need(A.world.officeTree[0].positions[0].actualHolders.some((h) => h && h.vacatedBy === '毛文龙' && h.placeholderId === 'ph_*') &&
      !A.world.officeTree[0].positions[0].actualHolders.some((h) => h && h.characterId === 'c-mwl') && A.world.armies[0].commander === '' && A.world.armies[0].morale === 55, '席位腾出留了占位、主帅出缺、士气降了');
    eq(A.world._epitaphs.map((e) => e.name || e.charName || e.char), ['毛文龙']);
    eq(A.events.filter((e) => e.startsWith('死亡：')), ['死亡：毛文龙：被斩']);
    eq(A.book.map((e) => [e.tool, e.field, e.who, e.kind, e.cause, e.receipt, e.round]), [['death', 'character_deaths', { id: 'c-mwl', name: '毛文龙', side: '明' }, '死', '被斩', 'r4', 3]]);
    eq([A.item.status, A.item.returns, A.item.account], ['closed', 1, account]);

    // 写着日志办，办到 nap 掐断：死讯已落、退回后又写的那一笔办了（未变），日志存到第 4 次回答
    const store = J.memoryStore();
    let hung = null;
    const hanging = new Promise((r) => { hung = r; });
    const a = await begin(steps, { onHang: () => hung(), run: { journal: Object.assign({ store }, FP) } });
    a.f.run.go(); // 不等：办到 nap 就一直挂着
    await hanging;
    await a.s.close();
    need(person(a.c, '毛文龙').alive === false, '掐断前死讯已落');
    const row = await J.find(store, FP);
    need(row && row.entries.length === 4 && row.receipts.length === 4, '日志存到第 4 次回答、回执记到第 3 轮');

    // 重开：读回按键前的存档（毛文龙还在），照日志重办，再接着真办
    const b = await begin(steps.slice(4), { run: { journal: Object.assign({ store }, FP), resume: row } });
    need(person(b.c, '毛文龙').alive === true, '按键前的存档里毛文龙还在');
    const rb = await b.f.run.go();
    noViolations(b.s);
    await b.s.close();
    need(plain(rb.stop).reason === 'done' && b.s.seen.length === 2, '放完日志只真调两次：' + b.s.seen.length);
    eq(plain(b.f.run.status()).resume.diffs, []);
    eq(end(b), A);
  });

  console.log('[smoke-referee-writes] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
