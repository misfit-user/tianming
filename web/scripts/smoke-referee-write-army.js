#!/usr/bin/env node
// scripts/smoke-referee-write-army.js — 裁判的写口：军（推演两分·推2b-3 军务一）
//
// 真落账代码（写回入口的打包、改军那本、行军那本、舆图认地、军令承接）和裁判的循环一起装进 vm，桩模型照脚本调写口。
// 假舆图：甲城—乙城 255 公里、乙城—丙城 300、丙城—丁城 255；戊城不通路（同 smoke-army-region-march.js）。
// 断言世界真的变了、回执写的是落账以后的实数、落了的那笔记在它办的那件下；认不出、同名、已殁、下狱、已覆灭、没了的军都不落，
// 世界原样。整顿（军务三）照轻重折成增减、到 0、100 为止，同件同向先不落。要经军令的军（军令回报）调往、换帅、改隶立候复的令、
// 不调不换，回报经军令承接那本落：请缓仍候复、拒绝记作未奉行、奉行照令办，令发出以后军情变了的作废；回不了的不落。
// 亲自下令：要经军令的军调往、换帅、改隶要写下令的人；掌兵的人只一位、他本人下令的调往、换帅照办、不立令，改隶、掌兵的不止一位的
// 照样立令；落账那段没照办的报写口的毛病。
'use strict';
const { need, plain, eq, boot, model, stub, fixture, noViolations } = require('./lib-referee-stub');

const BEFORE = ['tm-utils.js', 'tm-dynamic-systems.js', 'tm-office-system.js', 'tm-start-contracts.js', 'tm-start-world.js', 'tm-change-queue.js', 'tm-indices.js', 'tm-relations.js', 'tm-faction-perspective.js', 'tm-faction-membership.js',
  'tm-map-route-days.js', 'tm-map-locations.js', 'tm-army-march.js', 'tm-command-authority.js',
  'tm-ai-change-pathutils.js', 'tm-ai-change-army.js',
  'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js', 'tm-ai-apply-deaths.js', 'tm-endturn-apply.js'];
const AFTER = ['tm-referee-writes.js', 'tm-referee-write-army.js'];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

const edge = (to, km) => ({ to, km });
const region = (id, name, lon, owner, edges) => ({ id, name, center: [lon * 10, 0], geographicCenter: [100 + lon, 30], owner, currentOwner: owner,
  routeEdges: edges, neighbors: edges.map((e) => e.to), aliases: [] });
const foot = (n) => [{ type: '步兵', count: n }];
// 照官方剧本开出来的局的样子：势力、人、军都有编号，人、军照势力名记归属
function world(opts) {
  opts = opts || {};
  return {
    turn: 5, _campaignId: 'camp', _timelineId: 'tl',
    chars: [
      { id: 'c-zyj', name: '朱由检', isPlayer: true, alive: true, officialTitle: '皇帝', faction: '明' },
      { id: 'c-ycw', name: '袁崇焕', alive: true, officialTitle: '蓟辽督师', faction: '明' },
      { id: 'c-scz', name: '孙承宗', alive: true, officialTitle: '大学士', faction: '明' },
      { id: 'c-mwl', name: '毛文龙', alive: true, officialTitle: '东江总兵', faction: '明' },
      { id: 'c-qlx', name: '钱龙锡', alive: true, officialTitle: '大学士', faction: '明', imprisoned: true },
      { id: 'c-wz1', name: '王忠', alive: true, officialTitle: '知县', faction: '明' },
      { id: 'c-wz2', name: '王忠', alive: true, title: '牛录额真', faction: '后金' },
      { id: 'c-htj', name: '皇太极', alive: true, title: '大汗', faction: '后金' },
      { id: 'c-ds', name: '代善', alive: true, title: '大贝勒', faction: '后金' },
      { id: 'c-nhc', name: '努尔哈赤', alive: false, dead: true, title: '天命汗', faction: '后金' },
      { id: 'c-zmz', name: '朱梅', alive: true, officialTitle: '节度使', faction: '明' }
    ],
    facs: [
      { id: 'f-ming', name: '明', leader: '朱由检', leaderId: 'c-zyj', isPlayer: true, strength: 80 },
      { id: 'f-hj', name: '后金', leader: '皇太极', leaderId: 'c-htj', strength: 60 },
      { id: 'f-cg1', name: '察哈尔', strength: 30 },
      { id: 'f-cg2', name: '察哈尔', strength: 20 },
      { id: 'f-tmt', name: '土默特', destroyed: true },
      { id: 'f-kq', name: '科尔沁', strength: 0 }
    ],
    armies: [
      // 照官方剧本：士气、训练、军心多半记了，补给多半没记
      { id: 'a-gn', name: '关宁军', faction: '明', commander: '袁崇焕', commanderId: 'c-ycw', soldiers: 20000, composition: foot(20000), garrison: '甲城', location: '甲城', morale: 70, training: 65, loyalty: 75 },
      { id: 'a-dj', name: '东江军', faction: '明', commander: '毛文龙', commanderId: 'c-mwl', soldiers: 15000, composition: foot(15000), garrison: '乙城', location: '乙城', morale: 55, training: 50, loyalty: 60 },
      { id: 'a-hq', name: '两红旗', faction: '后金', commander: '代善', commanderId: 'c-ds', soldiers: 12000, composition: [{ type: '骑兵', count: 12000 }], garrison: '丁城', location: '丁城' },
      { id: 'a-ws', name: '卫所', faction: '明', soldiers: 90000, dispersed: true, garrison: '各地卫所', location: '各地卫所' },
      { id: 'a-fm', name: '覆没之师', faction: '明', soldiers: 0, destroyed: true, garrison: '丙城', location: '丙城' },
      // 晚唐那样要经军令承接的军：调兵、换帅、改隶要发令、候军中回报
      { id: 'a-zy', name: '昭义军', faction: '明', commander: '朱梅', commanderId: 'c-zmz', soldiers: 30000, composition: foot(30000), garrison: '丙城', location: '丙城',
        commandChain: { mode: 'receipt', custodians: [{ characterId: 'c-zmz', title: '节度使' }] } },
      // 两支同名的新军（各一方）；落账照名、编号一起认，名字写成别支编号的，照编号认不准
      { id: 'a-xj1', name: '新军', faction: '明', soldiers: 3000, composition: foot(3000), garrison: '甲城', location: '甲城' },
      { id: 'a-xj2', name: '新军', faction: '后金', soldiers: 3000, composition: foot(3000), garrison: '丁城', location: '丁城' },
      { id: 'a-b1', name: 'X9', faction: '明', soldiers: 2000, composition: foot(2000), garrison: '甲城', location: '甲城' },
      { id: 'x9', name: '甲营', faction: '明', soldiers: 2000, composition: foot(2000), garrison: '甲城', location: '甲城' }
    ],
    marchOrders: [],
    mapData: opts.noMap ? { regions: [] } : {
      regions: [
        region('r-a', '甲城', 0, 'f-ming', [edge('r-b', 255)]),
        region('r-b', '乙城', 1, 'f-ming', [edge('r-a', 255), edge('r-c', 300)]),
        region('r-c', '丙城', 2, 'f-ming', [edge('r-b', 300), edge('r-d', 255)]),
        region('r-d', '丁城', 3, 'f-hj', [edge('r-c', 255)]),
        region('r-e', '戊城', 9, 'f-ming', [])
      ],
      locationAreas: [], locationAliases: []
    },
    // 各方区划（没有地块的剧本，调往照它认去处）：辽阳两方各有一处
    adminHierarchy: {
      'f-ming': { factionId: 'f-ming', divisions: [{ id: 'd-bz', name: '北直隶', children: [{ id: 'd-shg', name: '山海关' }] }, { id: 'd-ly1', name: '辽阳' }] },
      'f-hj': { factionId: 'f-hj', divisions: [{ id: 'd-ly2', name: '辽阳' }, { id: 'd-sy', name: '沈阳' }] }
    },
    parties: [], classes: [], activeProjects: [], activeWars: [], activeDisasters: [], activeEdicts: [], omens: [], religions: [],
    minxin: { trueIndex: 50, revolts: [] }, guoku: { money: 1000 }, neitang: { money: 500 },
    _turnReport: [], turnChanges: { variables: [], characters: [] }, memorials: [], currentIssues: [], evtLog: [], _aiMemory: []
  };
}
function load(url, opts) {
  const events = [];
  const c = boot(url || 'http://127.0.0.1:9/v1/messages', {
    before: BEFORE, after: AFTER,
    globals: { addEB(kind, text) { events.push(kind + '：' + text); }, _dbg() {}, getTSText: () => '', escHtml: String, toast() {} }
  });
  c.GM = world(opts);
  c.P = Object.assign(c.P, { playerInfo: { characterName: '朱由检' } });
  c.buildIndices();
  if (!(opts && opts.noMap)) c.GM.armies.forEach((a) => c.TMMapLocations.sync(a, 'army', c.GM)); // 开局照舆图认好各军驻在哪块
  c.events = events;
  return c;
}
const army = (c, id) => c.GM.armies.find((a) => a.id === id);
const person = (c, name) => c.GM.chars.find((ch) => ch.name === name);
const marching = (c) => (c.GM.marchOrders || []).filter((o) => o.status === 'marching').map((o) => [o.armyId, o.toName, o.path.join('→'), o.totalDays, o.totalTurns]);
// 测试自备的「查」（正式的查的工具是推3 的事）：给模型看一样东西的现值，记进这条对话看过的
function peek(c) {
  return {
    name: 'peek', description: '查', effect: 'read', parameters: { type: 'object', properties: { ref: { type: 'string' } }, required: ['ref'] },
    handler: (input, ctx) => { const n = c.TM.Referee.Writes.show(ctx, input.ref); return n ? { ok: true, text: n.text } : { ok: false, reason: '认不出「' + input.ref + '」' }; }
  };
}
// 不走循环、直接调写口：开一件，按调用先后编回执号。写之前先把各军、名册上的人看一遍（look: false 不看）
function direct(c) {
  const R = c.TM.Referee, w = R.Writes.create();
  const docket = R.Docket.create([{ title: '甲' }]);
  docket.activate('m1');
  const book = R.seenBook(() => true);
  let seq = 0, round = 0;
  const lookAll = () => {
    const ctx = { seen: book.bind('look' + (++round), round) };
    c.GM.armies.forEach((a) => R.Writes.show(ctx, 'army:' + a.id));
    c.GM.chars.forEach((ch) => R.Writes.show(ctx, 'char:' + ch.id));
  };
  const call = (input, opts) => {
    const tool = w.tools.find((t) => t.name === 'army');
    if (!(opts && opts.look === false)) lookAll();
    const rid = 'x' + (++seq); round++;
    return plain(tool.handler(input, { docket, round, receiptId: rid, seen: book.bind(rid, round) }));
  };
  const said = (input, opts) => { const r = call(Object.assign({ reason: '军情' }, input), opts); return [r.ok, r.changed, r.reason || r.text]; };
  const now = (ref) => { const n = R.Writes.show({ seen: book.bind('now' + (++round), round) }, ref); return n && n.text; };
  return { w, call, said, now };
}
// 世界的快照：键排了序比
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = sorted(v[k]); return o; }, {}) : v;
const snap = (c) => JSON.stringify(sorted(plain(c.GM)));

(async () => {
  await test('调往经写口落账：查过这支军再写；立行军令从现在所在逐块走，回执写路线、约几日到；账簿记在那件下，现值写在途', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { ref: 'army:a-gn' }]]),
      m.use([['army', { army: '关宁军', kind: '调往', destination: '丁城', reason: '后金屯兵丁城，督师请移师进逼' }]]),
      m.use([['close', { id: 'm1', account: '关宁军开拔往丁城' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url);
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '辽东军情' }], firstMessage: '这次推演的案单：\n- m1「辽东军情」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const peeks = plain(f.run.receipts()).filter((x) => x.tool === 'peek').map((x) => x.content);
    need(peeks[0].endsWith('关宁军（明·主帅袁崇焕）〔a-gn〕：驻甲城；士气 70，训练 65，补给未记，军心 75'), peeks[0]);
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'army');
    eq(rows.map((x) => x.tag), ['已落']);
    // 810 公里，日行 17 公里，约 47.6 日，照整日记 48 日；一回合 30 日，两回合
    need(rows[0].content === '【回执 r3·已落】关宁军（明·主帅袁崇焕）〔a-gn〕自甲城开拔，往丁城，经甲城→乙城→丙城→丁城，约 48 日（2 回合）到。\n记在 m1「辽东军情」下。', rows[0].content);
    eq(marching(c), [['a-gn', '丁城', '甲城→乙城→丙城→丁城', 48, 2]]);
    eq([army(c, 'a-gn').destination, army(c, 'a-gn').state], ['丁城', 'marching']);
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.army, e.kind, e.to, e.days, e.path, e.row, e.receipt]),
      [['army', 'army_changes', { id: 'a-gn', name: '关宁军' }, '调往', '丁城', 48, ['甲城', '乙城', '丙城', '丁城'], { name: 'a-gn', reason: '后金屯兵丁城，督师请移师进逼', destination: '丁城' }, 'r3']]);
    const d = direct(c);
    eq(d.now('army:a-gn'), '关宁军（明·主帅袁崇焕）〔a-gn〕：驻甲城，正往丁城，约 48 日到；士气 70，训练 65，补给未记，军心 75');
  });

  await test('调往：已在开往那里的、已驻那里的没有改动；改往别处的原令作废，从现在所在重走；各方的军一样调（后金的骑军日行加倍）', async () => {
    const c = load();
    const d = direct(c);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '丁城' })[0], true);
    const before = snap(c);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '丁城' }), [true, false, '关宁军（明·主帅袁崇焕）〔a-gn〕已在开往丁城途中（约 48 日到），没有改动']);
    eq(d.said({ army: '东江军', kind: '调往', destination: '乙城' }), [true, false, '东江军（明·主帅毛文龙）〔a-dj〕已驻乙城，没有改动']);
    need(snap(c) === before, '没有改动的世界不动');
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '乙城' }),
      [true, true, '关宁军（明·主帅袁崇焕）〔a-gn〕自甲城开拔，往乙城，经甲城→乙城，约 15 日（1 回合）到；原往丁城的令作废。\n记在 m1「甲」下。']);
    eq(d.said({ army: '两红旗', side: '后金', kind: '调往', destination: '丙城' }),
      [true, true, '两红旗（后金·主帅代善）〔a-hq〕自丁城开拔，往丙城，经丁城→丙城，约 8 日（1 回合）到。\n记在 m1「甲」下。']);
    eq(marching(c), [['a-gn', '乙城', '甲城→乙城', 15, 1], ['a-hq', '丙城', '丁城→丙城', 8, 1]]);
  });

  await test('调往不落的：去处认不出、无路可达、散驻各地的照行军那本的话说；没写去处、写了别种的参数、缺缘由的不落，世界原样', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '海外仙山' }), [false, false, '关宁军（明·主帅袁崇焕）〔a-gn〕调往「海外仙山」不成：去处「海外仙山」在舆图上认不出是哪块地。这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '戊城' }), [false, false, '关宁军（明·主帅袁崇焕）〔a-gn〕调往「戊城」不成：无路可达戊城。这笔不落']);
    eq(d.said({ army: '卫所', kind: '调往', destination: '乙城' }), [false, false, '卫所（明）〔a-ws〕调往「乙城」不成：此军散驻各地，不能整军调动。这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '调往' }), [false, false, '调往要写 destination：去处（舆图上的地名）。这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '乙城', commander: '孙承宗' }),
      [false, false, '调往不写 commander（commander 是换帅写的），这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '乙城', reason: ' ' }), [false, false, '缺缘由，这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '移防', destination: '乙城' }), [false, false, '哪种要写调往、换帅、改隶、整顿、回报之一，这笔不落']);
    need(snap(c) === before, '不落的世界不动');
  });

  await test('哪支军认不准、没了的不落：同名的列候选，写明哪一方的照那一方认；名字写成别支编号的分不清；覆没的不落，世界原样', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ army: '新军', kind: '调往', destination: '乙城' }), [false, false, '各军里有2支「新军」：新军（明）〔a-xj1〕；新军（后金）〔a-xj2〕。这笔不落']);
    eq(d.said({ army: '镇虏军', kind: '调往', destination: '乙城' }), [false, false, '未找到军「镇虏军」；各军里没有相近的名字。这笔不落']);
    eq(d.said({ army: 'x9', kind: '调往', destination: '乙城' }),
      [false, false, '甲营（明）〔x9〕改军落账照名、编号一起认军，照「x9」认到的是X9（明）〔a-b1〕，分不清，这笔不落']);
    eq(d.said({ army: '覆没之师', kind: '调往', destination: '乙城' }), [false, false, '覆没之师（明）〔a-fm〕已覆没，调往不落']);
    need(snap(c) === before, '不落的世界不动');
    eq(d.said({ army: '新军', side: '后金', kind: '调往', destination: '丙城' })[0], true);
    eq(marching(c), [['a-xj2', '丙城', '丁城→丙城', 15, 1]]);
  });

  await test('换帅经写口落账：主帅连编号换了；别的方的人也认，归属不动，回执写明；他原已统领的照旧兼领，回执写明', async () => {
    const c = load();
    const d = direct(c);
    eq(d.said({ army: '关宁军', kind: '换帅', commander: '孙承宗', reason: '督师入朝，孙阁老督师' }),
      [true, true, '关宁军（明·主帅袁崇焕）〔a-gn〕：主帅 袁崇焕 → 孙承宗。\n记在 m1「甲」下。']);
    eq([army(c, 'a-gn').commander, army(c, 'a-gn').commanderId], ['孙承宗', 'c-scz']);
    eq(d.said({ army: '东江军', kind: '换帅', commander: 'c-ds', reason: '东江降虏，代善领之' }),
      [true, true, '东江军（明·主帅毛文龙）〔a-dj〕：主帅 毛文龙 → 代善。代善是后金那一方的人，落账只改主帅、不动他归哪一方。' +
        '代善原已统领两红旗（后金·主帅代善）〔a-hq〕，照旧兼领。\n记在 m1「甲」下。']);
    eq([army(c, 'a-dj').commander, army(c, 'a-dj').commanderId, person(c, '代善').faction, army(c, 'a-hq').commander], ['代善', 'c-ds', '后金', '代善']);
    eq(plain(d.w.book.of('m1')).map((e) => [e.kind, e.from, e.to, e.row]),
      [['换帅', '袁崇焕', { id: 'c-scz', name: '孙承宗' }, { name: 'a-gn', reason: '督师入朝，孙阁老督师', commander: '孙承宗' }],
        ['换帅', '毛文龙', { id: 'c-ds', name: '代善' }, { name: 'a-dj', reason: '东江降虏，代善领之', commander: '代善' }]]);
    eq(d.now('army:a-gn'), '关宁军（明·主帅孙承宗）〔a-gn〕：驻甲城；士气 70，训练 65，补给未记，军心 75');
  });

  await test('换帅不落的：同名的、已殁的、下狱的、认不出的不落；已是主帅的没有改动，世界原样', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ army: 'a-gn', kind: '换帅', commander: '王忠' }), [false, false, '新主帅：名册里有2位「王忠」：王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕。这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '换帅', commander: '王中' }), [false, false, '新主帅：未找到「王中」；近似：王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕。这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '换帅', commander: 'c-wz1' }),
      [false, false, '名册里还有同名的 王忠（后金·牛录额真）〔c-wz2〕。改军落账照名字认人，分不清是哪一位，这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '换帅', commander: '努尔哈赤' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕，统不了军。这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '换帅', commander: '钱龙锡' }), [false, false, '钱龙锡（明·大学士）〔c-qlx〕下狱、被俘，到不了军。这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '换帅', commander: '袁崇焕' }), [true, false, '关宁军（明·主帅袁崇焕）〔a-gn〕的主帅已是袁崇焕，没有改动']);
    eq(d.said({ army: 'a-gn', kind: '换帅' }), [false, false, '换帅要写 commander：新主帅（编号或全名）。这笔不落']);
    need(snap(c) === before, '不落的世界不动');
  });

  await test('改隶经写口落账：归属连编号改了，主帅照旧记原来那一方，回执写明；改隶不落的：同名的、已覆灭的、实力已是 0 的，已归那一方的没有改动', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ army: '东江军', kind: '改隶', to: '察哈尔' }), [false, false, '改归的势力：各势力里有2个「察哈尔」：察哈尔〔f-cg1〕；察哈尔〔f-cg2〕。这笔不落']);
    eq(d.said({ army: '东江军', kind: '改隶', to: 'f-cg1' }), [false, false, '势力册里还有同名的 察哈尔〔f-cg2〕。改隶落账照名号认势力，分不清是哪一个，这笔不落']);
    eq(d.said({ army: '东江军', kind: '改隶', to: '土默特' }), [false, false, '土默特〔f-tmt〕已覆灭，改隶不落']);
    eq(d.said({ army: '东江军', kind: '改隶', to: '科尔沁' }), [false, false, '科尔沁〔f-kq〕实力已是 0，照规矩算已覆灭，改隶不落']);
    eq(d.said({ army: '东江军', kind: '改隶', to: '明' }), [true, false, '东江军（明·主帅毛文龙）〔a-dj〕已归明，没有改动']);
    need(snap(c) === before, '不落的世界不动');
    eq(d.said({ army: '东江军', kind: '改隶', to: '后金', reason: '毛文龙以东江降后金' }),
      [true, true, '东江军（明·主帅毛文龙）〔a-dj〕：由明改隶后金。主帅毛文龙仍记明那一方（人归哪一方另写）。\n记在 m1「甲」下。']);
    eq([army(c, 'a-dj').faction, army(c, 'a-dj').factionId, person(c, '毛文龙').faction], ['后金', 'f-hj', '明']);
    eq(plain(d.w.book.of('m1')).map((e) => [e.kind, e.from, e.to, e.row]), [['改隶', '明', '后金', { name: 'a-dj', reason: '毛文龙以东江降后金', faction: '后金' }]]);
    eq(d.now('army:a-dj'), '东江军（后金·主帅毛文龙）〔a-dj〕：驻乙城；士气 55，训练 50，补给未记，军心 60');
    // 玩家那一方实力记成 0 的不当已灭（同势力那几个写口）
    c.GM.facs.find((f) => f.name === '明').strength = 0;
    eq(d.said({ army: '两红旗', kind: '改隶', to: '明', reason: '代善率两红旗来归' })[1], true);
    eq([army(c, 'a-hq').faction, army(c, 'a-hq').factionId], ['明', 'f-ming']);
  });

  await test('先看后写：没看过这支军的不落，回执给现值，照现值再写就落', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '乙城' }, { look: false }),
      [false, false, '写前先看，这笔先不落。现值：关宁军（明·主帅袁崇焕）〔a-gn〕：驻甲城；士气 70，训练 65，补给未记，军心 75（这次对话里你还没看过）。照现值再写一次就落']);
    need(snap(c) === before, '先不落的世界不动');
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '乙城' }, { look: false })[1], true);
    eq(d.said({ army: 'a-gn', kind: '换帅', commander: '孙承宗' }, { look: false }),
      [false, false, '写前先看，这笔先不落。现值：孙承宗（明·大学士）〔c-scz〕：在世（这次对话里你还没看过）。照现值再写一次就落']);
  });

  await test('没有地块的剧本：调往照各方区划认去处，落账只记去处的字；两方都有的地名分不清不落；已在开往的没有改动；现值写去处', async () => {
    const c = load(null, { noMap: true });
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '辽阳' }), [false, false, '去处：各方区划里有2处「辽阳」：辽阳（明）〔d-ly1〕；辽阳（后金）〔d-ly2〕。这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: 'd-ly1' }),
      [false, false, '各方区划里叫「辽阳」的不止一处，此局舆图没有地块，落账只记去处的字，分不清是哪一处，这笔不落']);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '宁远' }).slice(0, 2), [false, false]);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '甲城' }).slice(0, 2), [false, false]);
    need(snap(c) === before, '不落的世界不动');
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '山海关' }),
      [true, true, '关宁军（明·主帅袁崇焕）〔a-gn〕接令调往山海关（此局舆图没有地块，不逐块行军，只记去处）。\n记在 m1「甲」下。']);
    eq([army(c, 'a-gn').destination, (c.GM.marchOrders || []).length], ['山海关', 0]);
    eq(d.said({ army: 'a-gn', kind: '调往', destination: '山海关' }), [true, false, '关宁军（明·主帅袁崇焕）〔a-gn〕已在开往山海关途中，没有改动']);
    eq(d.now('army:a-gn'), '关宁军（明·主帅袁崇焕）〔a-gn〕：驻甲城，正往山海关；士气 70，训练 65，补给未记，军心 75');
  });

  await test('整顿经写口落账：几样各照轻重折成增减，回执写前后实数（没记的写未记，落账照它的缺省起算）；现值跟着变；各方的军、军令承接的军都照落', async () => {
    const c = load();
    const d = direct(c);
    const drill = (items) => items.map(([what, dir, degree]) => ({ what, dir, degree }));
    eq(d.said({ army: '关宁军', kind: '整顿', items: drill([['士气', '升', '中'], ['补给', '升', '轻'], ['军心', '降', '重']]), reason: '犒赏三军、粮秣齐备，然欠饷未清' }),
      [true, true, '关宁军（明·主帅袁崇焕）〔a-gn〕·士气 70 → 75（升·中）；补给 未记 → 77（升·轻）；军心 75 → 65（降·重）。\n记在 m1「甲」下。']);
    eq([army(c, 'a-gn').morale, army(c, 'a-gn').training, army(c, 'a-gn').supply, army(c, 'a-gn').loyalty], [75, 65, 77, 65]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.kind, e.items, e.unchanged, e.row, e.moves.map((m) => [m.what, m.dir])]),
      [['整顿', [{ what: '士气', dir: '升', degree: '中', from: 70, to: 75 }, { what: '补给', dir: '升', degree: '轻', from: null, to: 77 }, { what: '军心', dir: '降', degree: '重', from: 75, to: 65 }], [],
        { name: 'a-gn', reason: '犒赏三军、粮秣齐备，然欠饷未清', morale_delta: 5, supply_delta: 2, loyalty_delta: -10 },
        [['army:a-gn·士气', 1], ['army:a-gn·补给', 1], ['army:a-gn·军心', -1]]]]);
    eq(d.now('army:a-gn'), '关宁军（明·主帅袁崇焕）〔a-gn〕：驻甲城；士气 75，训练 65，补给 77，军心 65');
    eq(d.said({ army: '两红旗', kind: '整顿', items: drill([['训练', '升', '极']]) }),
      [true, true, '两红旗（后金·主帅代善）〔a-hq〕·训练 未记 → 68（升·极）。\n记在 m1「甲」下。']);
    eq(d.said({ army: '昭义军', kind: '整顿', items: drill([['士气', '降', '轻']]) }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕·士气 未记 → 58（降·轻）。\n记在 m1「甲」下。']);
    eq((c.GM.commandOrders || []).length, 0);
  });

  await test('整顿：同件同向先不落，写明另一笔才落；到 0、100 为止，已到顶的那一样没有改动；写错写漏的不落，世界原样', async () => {
    const c = load();
    const d = direct(c);
    const drill = (items) => items.map(([what, dir, degree]) => ({ what, dir, degree }));
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['士气', '升', '轻']]) })[1], true);
    const before = snap(c);
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['士气', '升', '重']]) }),
      [false, false, '疑似重复，这笔先不落：m1 下已落过同一样、同一方向的——x1 army：东江军士气升（轻）。是同一笔就不用再写；真是另一笔，在 again 写明缘由再调']);
    need(snap(c) === before, '先不落的世界不动');
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['士气', '降', '轻']]) })[1], true); // 反向的不算重复
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['士气', '升', '重']]), again: '再犒一次' }),
      [true, true, '东江军（明·主帅毛文龙）〔a-dj〕·士气 55 → 65（升·重）。\n记在 m1「甲」下。']);
    army(c, 'a-dj').training = 98;
    army(c, 'a-dj').loyalty = 100;
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['训练', '升', '中'], ['军心', '升', '轻']]) }),
      [true, true, '东江军（明·主帅毛文龙）〔a-dj〕·训练 98 → 100（升·中，到 100 为止）。军心已是 100，这一样没有改动。\n记在 m1「甲」下。']);
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['军心', '升', '轻']]), again: '又一笔' }), [true, false, '东江军（明·主帅毛文龙）〔a-dj〕军心已是 100，没有改动']);
    const after = snap(c);
    eq(d.said({ army: '东江军', kind: '整顿' }), [false, false, '整顿要写 items：哪几样（士气、训练、补给、军心）往哪边动、动多少。这笔不落']);
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['掌控', '升', '轻']]) }), [false, false, 'items 第 1 样写的是「掌控」：整顿只写士气、训练、补给、军心，这笔不落']);
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['士气', '升', '轻'], ['士气', '降', '轻']]) }), [false, false, '士气写了两样，一样只写一回，这笔不落']);
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['士气', '涨', '轻']]) }), [false, false, '士气往哪边动写「升」或「降」，这笔不落']);
    eq(d.said({ army: '东江军', kind: '整顿', items: drill([['士气', '升', '大']]) }), [false, false, '写了士气升，要写动多少：轻、中、重、极之一，这笔不落']);
    eq(d.said({ army: '东江军', kind: '调往', destination: '甲城', items: drill([['士气', '升', '轻']]), again: '又一笔' }),
      [false, false, '调往不写 items、again（items 是整顿写的，again 是整顿写的），这笔不落']);
    need(snap(c) === after, '不落的世界不动');
  });

  // 军令回报：要经军令的军（晚唐那样）。令号照军令承接那本编（command:局号:序号），测试给局号 s1
  await test('要经军令的军：调往立候复的令、不调；同样的令没有改动；回书之期没到的回报不落，到了请缓仍候复、奉行照令开拔，令记作已奉行；现值写传令经谁、候复的令', async () => {
    const c = load();
    c.GM.sid = 's1';
    army(c, 'a-zy').commandChain.dispatchDays = 14; // 一回合 30 日：第 5 回合发的令第 6 回合起才有回书
    const d = direct(c);
    const stats = '士气未记，训练未记，补给未记，军心未记';
    eq(d.now('army:a-zy'), '昭义军（明·主帅朱梅）〔a-zy〕：驻丙城；' + stats + '；要经军令：传令掌兵 朱梅（节度使）');
    eq(d.said({ army: '昭义军', kind: '调往', destination: '甲城', by: '朱由检', reason: '援甲城' }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕：朱由检发令〔command:s1:1〕，拟调往甲城。军令经朱梅（节度使）传达，使程约 14 日，第 6 回合起才有回书；' +
        '军中回了写 kind 回报（奉行、请缓、拒绝）。\n记在 m1「甲」下。']);
    eq(marching(c), []);
    eq(c.GM.commandOrders.map((o) => [o.id, o.status, o.requested, o.replyNotBeforeTurn]), [['command:s1:1', 'pending', { destination: '甲城' }, 6]]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.kind, e.by, e.order, e.requested, e.replyFrom, e.via]), [['调往', { id: 'c-zyj', name: '朱由检' }, 'command:s1:1', { destination: '甲城' }, 6, ['朱梅']]]);
    eq(d.now('army:a-zy'), '昭义军（明·主帅朱梅）〔a-zy〕：驻丙城；' + stats + '；要经军令：传令掌兵 朱梅（节度使）；候复的令 〔command:s1:1〕拟调往甲城（使者在途，第 6 回合起才有回书）');
    const issued = snap(c);
    eq(d.said({ army: '昭义军', kind: '调往', destination: '甲城', by: '朱由检' }),
      [true, false, '昭义军（明·主帅朱梅）〔a-zy〕已发过同样的令〔command:s1:1〕拟调往甲城（使者在途，第 6 回合起才有回书），没有改动']);
    eq(d.said({ army: '昭义军', kind: '回报', decision: '奉行', report: '已点军三万，即日开拔' }),
      [false, false, '〔command:s1:1〕使者尚在途中，第 6 回合起才有回书（眼下第 5 回合）。这笔不落']);
    need(snap(c) === issued, '没有改动、不落的世界不动');
    c.GM.turn = 6;
    eq(d.said({ army: '昭义军', kind: '回报', decision: '请缓', report: '秋粮未至，请缓旬日', reason: '朱梅惜兵，不欲远出' }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕：〔command:s1:1〕拟调往甲城，军中请缓：「秋粮未至，请缓旬日」。令仍候复，可再回报。\n记在 m1「甲」下。']);
    eq(marching(c), []);
    eq(d.now('army:a-zy'), '昭义军（明·主帅朱梅）〔a-zy〕：驻丙城；' + stats + '；要经军令：传令掌兵 朱梅（节度使）；候复的令 〔command:s1:1〕拟调往甲城（军中请缓：「秋粮未至，请缓旬日」）');
    const delayed = snap(c);
    eq(d.said({ army: '昭义军', kind: '回报', decision: '请缓', report: '秋粮未至，请缓旬日' }), [true, false, '〔command:s1:1〕军中已这样回过：「秋粮未至，请缓旬日」，没有改动']);
    need(snap(c) === delayed, '没有改动的世界不动');
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '奉行', report: '粮已到，点军三万开拔', reason: '再催之下朱梅奉诏' }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕自丙城开拔，往甲城，经丙城→乙城→甲城，约 33 日（2 回合）到。奉令〔command:s1:1〕，军中回报：「粮已到，点军三万开拔」。\n记在 m1「甲」下。']);
    eq(marching(c), [['a-zy', '甲城', '丙城→乙城→甲城', 33, 2]]);
    eq(c.GM.commandOrders.map((o) => [o.id, o.status, o.report, o.executedTurn]), [['command:s1:1', 'executed', '粮已到，点军三万开拔', 6]]);
    eq(plain(d.w.book.of('m1')).slice(1).map((e) => [e.kind, e.order, e.decision, e.status, e.report, e.act ? e.act.to : '']),
      [['回报', 'command:s1:1', '请缓', 'delayed', '秋粮未至，请缓旬日', ''], ['回报', 'command:s1:1', '奉行', 'executed', '粮已到，点军三万开拔', '甲城']]);
    eq(plain(d.w.book.of('m1'))[2].row, { name: 'a-zy', reason: '再催之下朱梅奉诏', destination: '甲城',
      commandReceipt: { orderId: 'command:s1:1', decision: 'accepted', by: ['c-zmz'], report: '粮已到，点军三万开拔' } });
    eq(d.now('army:a-zy'), '昭义军（明·主帅朱梅）〔a-zy〕：驻丙城，正往甲城，约 33 日到；' + stats + '；要经军令：传令掌兵 朱梅（节度使）');
    const done = snap(c);
    eq(d.said({ army: '昭义军', kind: '回报', decision: '奉行', report: '已点军三万，即日开拔' }),
      [false, false, '昭义军（明·主帅朱梅）〔a-zy〕眼下没有候复的令，回报不落（先发令：调往、换帅、改隶）']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '奉行', report: '已点军三万，即日开拔' }),
      [false, false, '〔command:s1:1〕已奉行（第 6 回合），回报不落']);
    need(snap(c) === done, '不落的世界不动');
    // 别的军的令不算这支军的
    army(c, 'a-dj').commandChain = { mode: 'receipt', custodians: [{ characterId: 'c-mwl', title: '东江总兵' }] };
    eq(/^东江军（明·主帅毛文龙）〔a-dj〕：朱由检发令〔command:s1:2〕，拟调往甲城。/.test(d.said({ army: '东江军', kind: '调往', destination: '甲城', by: '朱由检', reason: '移师甲城' })[2]), true);
    eq(d.now('army:a-zy'), '昭义军（明·主帅朱梅）〔a-zy〕：驻丙城，正往甲城，约 33 日到；' + stats + '；要经军令：传令掌兵 朱梅（节度使）');
    eq(d.said({ army: '昭义军', kind: '回报', decision: '奉行', report: '已点军三万，即日开拔' }),
      [false, false, '昭义军（明·主帅朱梅）〔a-zy〕眼下没有候复的令，回报不落（先发令：调往、换帅、改隶）']);
  });

  await test('换帅、改隶也经军令：几道候复的要写回哪道；拒绝记作未奉行，回心转意再回报照办；令发出以后军情变了的，回报时作废', async () => {
    const c = load();
    c.GM.sid = 's1';
    const d = direct(c); // 使程没记：本回合就能回书
    const stats = '士气未记，训练未记，补给未记，军心未记';
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '孙承宗', by: '朱由检', reason: '朝廷欲以孙承宗代朱梅' }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕：朱由检发令〔command:s1:1〕，拟以孙承宗领军。军令经朱梅（节度使）传达，本回合就能回书；军中回了写 kind 回报（奉行、请缓、拒绝）。\n记在 m1「甲」下。']);
    eq(d.said({ army: '昭义军', kind: '改隶', to: '后金', by: '朱由检', reason: '朝议以昭义军畀后金' }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕：朱由检发令〔command:s1:2〕，拟改隶后金。军令经朱梅（节度使）传达，本回合就能回书；军中回了写 kind 回报（奉行、请缓、拒绝）。' +
        '此军另有候复的令：〔command:s1:1〕拟以孙承宗领军（候军中回报）（各道照各自的回报办）。\n记在 m1「甲」下。']);
    eq([army(c, 'a-zy').commander, army(c, 'a-zy').faction], ['朱梅', '明']);
    const issued = snap(c);
    eq(d.said({ army: '昭义军', kind: '回报', decision: '拒绝', report: '朱梅不肯交印' }),
      [false, false, '昭义军（明·主帅朱梅）〔a-zy〕有 2 道候复的令：〔command:s1:1〕拟以孙承宗领军（候军中回报）；〔command:s1:2〕拟改隶后金（候军中回报）。order 写回的是哪一道，这笔不落']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:9', decision: '拒绝', report: '朱梅不肯交印' }),
      [false, false, '昭义军（明·主帅朱梅）〔a-zy〕没有〔command:s1:9〕这道令；候复的令：〔command:s1:1〕拟以孙承宗领军（候军中回报）；〔command:s1:2〕拟改隶后金（候军中回报）。这笔不落']);
    need(snap(c) === issued, '不落的世界不动');
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '拒绝', report: '朱梅不肯交印，称军心未附', reason: '朱梅恋栈' }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕：〔command:s1:1〕拟以孙承宗领军，军中拒不奉行：「朱梅不肯交印，称军心未附」。令记作未奉行（回心转意可再回报）。\n记在 m1「甲」下。']);
    eq([army(c, 'a-zy').commander, c.GM.commandOrders[0].status], ['朱梅', 'refused']);
    eq(d.now('army:a-zy'), '昭义军（明·主帅朱梅）〔a-zy〕：驻丙城；' + stats + '；要经军令：传令掌兵 朱梅（节度使）；' +
      '候复的令 〔command:s1:1〕拟以孙承宗领军（军中拒不奉行：「朱梅不肯交印，称军心未附」）；〔command:s1:2〕拟改隶后金（候军中回报）');
    // 奉行换帅：新主帅也要先看过（他看过以后变了的先不落）
    person(c, '孙承宗').officialTitle = '兵部尚书';
    const unseen = d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '奉行', report: '朱梅交印，孙承宗到营' }, { look: false });
    eq([unseen[0], unseen[1], /^写前先看，这笔先不落。现值：孙承宗（明·兵部尚书）〔c-scz〕/.test(unseen[2])], [false, false, true]);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '奉行', report: '朱梅交印，孙承宗到营', reason: '严旨再下，朱梅不敢违' }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕：主帅 朱梅 → 孙承宗。奉令〔command:s1:1〕，军中回报：「朱梅交印，孙承宗到营」。\n记在 m1「甲」下。']);
    eq([army(c, 'a-zy').commander, army(c, 'a-zy').commanderId, c.GM.commandOrders[0].status], ['孙承宗', 'c-scz', 'executed']);
    // 换了帅，改隶那道令发令时记的主帅已不是这位：回报时作废，所属不动
    eq(d.now('army:a-zy'), '昭义军（明·主帅孙承宗）〔a-zy〕：驻丙城；' + stats + '；要经军令：传令掌兵 朱梅（节度使）；' +
      '候复的令 〔command:s1:2〕拟改隶后金（候军中回报；发令以后掌兵的人、主帅、去处、驻地或所属有变，回报即作废）');
    // 照现状重发同样的令：旧的那道不合现状，另立一道
    eq(d.said({ army: '昭义军', kind: '改隶', to: '后金', by: '朱由检', reason: '朝议再申前命' }),
      [true, true, '昭义军（明·主帅孙承宗）〔a-zy〕：朱由检发令〔command:s1:3〕，拟改隶后金。军令经朱梅（节度使）传达，本回合就能回书；军中回了写 kind 回报（奉行、请缓、拒绝）。' +
        '此军另有候复的令：〔command:s1:2〕拟改隶后金（候军中回报；发令以后掌兵的人、主帅、去处、驻地或所属有变，回报即作废）（各道照各自的回报办）。\n记在 m1「甲」下。']);
    // 不合现状的令回报即作废，不再照现状认（后金灭了也一样作废）
    c.GM.facs.find((f) => f.id === 'f-hj').destroyed = true;
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:2', decision: '奉行', report: '全军改隶后金', reason: '朱梅从命' }),
      [true, true, '昭义军（明·主帅孙承宗）〔a-zy〕：〔command:s1:2〕拟改隶后金作废了：发令以后掌兵的人、主帅、去处、驻地或所属有变，旧令不能照办（军令承接的规矩）；要办就照现状重发。\n记在 m1「甲」下。']);
    eq([army(c, 'a-zy').faction, c.GM.commandOrders[1].status, c.GM.commandOrders[2].status], ['明', 'superseded', 'pending']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:2', decision: '奉行', report: '全军改隶后金' }),
      [false, false, '〔command:s1:2〕已作废（军中掌兵或驻防已有变动，旧回报不能径行援用），回报不落；要办就照现状重发']);
    eq(plain(d.w.book.of('m1')).map((e) => [e.kind, e.order, e.status || '']),
      [['换帅', 'command:s1:1', ''], ['改隶', 'command:s1:2', ''], ['回报', 'command:s1:1', 'refused'], ['回报', 'command:s1:1', 'executed'], ['改隶', 'command:s1:3', ''],
        ['回报', 'command:s1:2', 'superseded']]);
  });

  await test('回报回不了的不落：没写明的令先照下一道定明；几样并一道的、拟任的主将已殁的、照现状办不成的、记的已是那样的、掌兵的人都不在的、写错写漏的不落，世界原样', async () => {
    const c = load();
    c.GM.sid = 's1';
    const d = direct(c);
    const CA = c.TM.CommandAuthority;
    CA.request(army(c, 'a-zy'), {}, { text: '调昭义军出营' }); // 旧档里只说调某军、没说去哪的令：军令承接那本记着一道没写明的
    let before = snap(c);
    eq(d.said({ army: '昭义军', kind: '回报', decision: '奉行', report: '已点军出营' }),
      [false, false, '〔command:s1:1〕没写明要办什么（调昭义军出营）：先照它发一道写明的令（调往、换帅、改隶，落账那段照它定明这道令），再回报。这笔不落']);
    need(snap(c) === before, '回不了的世界不动');
    eq(d.said({ army: '昭义军', kind: '调往', destination: '乙城', by: '朱由检', reason: '诏调昭义军出营赴乙城' }),
      [true, true, '昭义军（明·主帅朱梅）〔a-zy〕：候复的令〔command:s1:1〕原没写明要办什么，照朱由检这道令定明：拟调往乙城。军令经朱梅（节度使）传达，本回合就能回书；' +
        '军中回了写 kind 回报（奉行、请缓、拒绝）。\n记在 m1「甲」下。']);
    eq(c.GM.commandOrders.map((o) => [o.id, o.status, o.requested]), [['command:s1:1', 'pending', { destination: '乙城' }]]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.order, e.filled]), [['command:s1:1', true]]);
    CA.request(army(c, 'a-zy'), { destination: '丁城', commandHandoverTo: '孙承宗' }, { text: '调昭义军赴丁城，交兵予孙承宗' }); // 旧档里一道令又调又交兵
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '毛文龙', by: '朱由检', reason: '以毛文龙代朱梅' })[1], true);
    eq(d.said({ army: '昭义军', kind: '改隶', to: '后金', by: '朱由检', reason: '朝议以昭义军畀后金' })[1], true);
    // 旧回写给要经军令的军写改驻、另员领军（主帅写成空的），落账那段也立候复的令
    c.applyAITurnChanges({ _strictValidation: true, narrative: '', army_changes: [{ name: '昭义军', location: '乙城', reason: '移驻乙城' }] });
    c.applyAITurnChanges({ _strictValidation: true, narrative: '', army_changes: [{ name: '昭义军', commander: '', reason: '另派主将' }] });
    eq(c.GM.commandOrders.slice(4).map((o) => [o.id, o.requested]), [['command:s1:5', { location: '乙城' }], ['command:s1:6', { commander: '' }]]);
    c.GM.commandOrders[5].status = 'archived'; // 认不得的记法
    Object.assign(person(c, '毛文龙'), { alive: false, dead: true });
    c.GM.facs.find((f) => f.id === 'f-hj').destroyed = true;
    before = snap(c);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:2', decision: '奉行', report: '交兵孙承宗，移师丁城' }),
      [false, false, '〔command:s1:2〕拟调往丁城，拟向孙承宗交出军令、籍簿：写口眼下只回写明了的调往、换帅、改隶（一道令一样），这笔不落']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:3', decision: '拒绝', report: '毛文龙已殁，无从交印' }),
      [false, false, '〔command:s1:3〕拟以毛文龙领军，毛文龙（明·东江总兵·已殁）〔c-mwl〕，这道令办不成；军令承接那本眼下怎么回都落不下、也作废不了它（军的旧账），回报不落']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:4', decision: '奉行', report: '全军改隶后金' }),
      [false, false, '〔command:s1:4〕拟改隶后金，照现状办不成：后金〔f-hj〕已覆灭，改隶不落。军中不办就回拒绝']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:5', decision: '奉行', report: '移驻乙城讫' }),
      [false, false, '〔command:s1:5〕拟改驻乙城：写口眼下只回写明了的调往、换帅、改隶（一道令一样），这笔不落']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:6', decision: '拒绝', report: '不知另派何人' }),
      [false, false, '〔command:s1:6〕记的是「archived」，认不得，回报不落']);
    need(snap(c) === before, '回不了的世界不动');
    c.GM.commandOrders[5].status = 'pending';
    before = snap(c);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:6', decision: '拒绝', report: '不知另派何人' }),
      [false, false, '〔command:s1:6〕拟以另员领军：写口眼下只回写明了的调往、换帅、改隶（一道令一样），这笔不落']);
    eq(d.said({ army: '关宁军', kind: '回报', decision: '奉行', report: '已点军出营' }), [false, false, '关宁军（明·主帅袁崇焕）〔a-gn〕不经军令承接，没有候复的令，回报不落']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '遵旨', report: '已点军出营' }), [false, false, '回报要写 decision：奉行、请缓、拒绝之一，这笔不落']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '奉行', report: '遵命' }), [false, false, '回报要写 report：军中回书的话（四个字以上），这笔不落']);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '奉行', report: '已点军出营', destination: '乙城' }),
      [false, false, '回报不写 destination（destination 是调往写的），这笔不落']);
    eq(d.said({ army: '关宁军', kind: '调往', destination: '乙城', decision: '奉行' }), [false, false, '调往不写 decision（decision 是回报写的），这笔不落']);
    need(snap(c) === before, '回不了的世界不动');
    // 拒绝不用照现状再认：后金灭了，军中照样可以回拒绝
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:4', decision: '拒绝', report: '后金已亡，无可改隶' })[1], true);
    // 记的去处已是那里的（落账那段照记的去处认作没有改动）：奉行落不下，不落
    army(c, 'a-zy').destination = '甲城'; // 记的去处已是甲城、却不在途中（旧档、旧路子留下的），诏书又调它赴甲城
    CA.request(army(c, 'a-zy'), { destination: '甲城' }, { text: '调昭义军赴甲城' });
    before = snap(c);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:7', decision: '奉行', report: '即日开拔赴甲城' }),
      [false, false, '〔command:s1:7〕拟调往甲城：记的已是甲城，没有可办的；军中不办就回拒绝']);
    need(snap(c) === before, '不落的世界不动');
    Object.assign(person(c, '朱梅'), { alive: false, dead: true }); // 掌兵的节度使殁了，主帅也是他：军令传不到
    before = snap(c);
    const gone = '昭义军（明·主帅朱梅）〔a-zy〕掌兵的人都已不在（殁、被俘或改投别方），军令传不到、也没人回报；要先另定承命之人（写口眼下还不办），这笔不落';
    eq(d.said({ army: '昭义军', kind: '调往', destination: '乙城' }), [false, false, gone]);
    eq(d.said({ army: '昭义军', kind: '回报', order: 'command:s1:1', decision: '奉行', report: '已点军出营' }), [false, false, gone]);
    need(snap(c) === before, '不落的世界不动');
    eq(/；要经军令：掌兵的人都已不在，军令传不到；候复的令 〔command:s1:1〕拟调往乙城/.test(d.now('army:a-zy')), true);
  });


  // 亲自下令：要经军令的军，下令的人要写；掌兵的人只一位、他本人下令的调往、换帅照办（军令承接那本「掌兵的人独掌、亲自下令」那条路）
  await test('亲自下令：要经军令的军要写下令的人，认不准、已殁、下狱、别方的不落；掌兵的人只一位、他本人下令的换帅、调往照办、不立令，改隶、掌兵的不止一位的照样立令', async () => {
    const c = load();
    c.GM.sid = 's1';
    army(c, 'a-zy').factionId = 'f-ming'; // 势力编号和名号都记了：军令承接那本照 faction 先比，写口照此军记的原样传
    const d = direct(c);
    const stats = '士气未记，训练未记，补给未记，军心未记', stale = '（候军中回报；发令以后掌兵的人、主帅、去处、驻地或所属有变，回报即作废）';
    let before = snap(c);
    eq(d.said({ army: '昭义军', kind: '调往', destination: '甲城' }),
      [false, false, '昭义军（明·主帅朱梅）〔a-zy〕要经军令，调往要写 by：下令的人（编号或全名）——掌兵的人只一位、他本人下令的照办，别人下令的立候复的令。这笔不落']);
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '孙承宗', by: '王忠' }), [false, false, '下令的人：名册里有2位「王忠」：王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕。这笔不落']);
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '孙承宗', by: '努尔哈赤' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕，下不了令。这笔不落']);
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '孙承宗', by: '钱龙锡' }), [false, false, '钱龙锡（明·大学士）〔c-qlx〕下狱、被俘，下不了令。这笔不落']);
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '孙承宗', by: '皇太极' }), [false, false, '皇太极（后金·大汗）〔c-htj〕不是明那一方的人，下不了昭义军（明·主帅朱梅）〔a-zy〕的令（别方要动这支军，写此军那一方自己的人下令）。这笔不落']);
    eq(d.said({ army: '昭义军', kind: '整顿', items: [{ what: '士气', dir: '升', degree: '轻' }], by: '朱梅' }), [false, false, '整顿不写 by（by 是调往、换帅、改隶写的），这笔不落']);
    need(snap(c) === before, '不落的世界不动');
    // 朝廷下的令照旧立令候复
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '孙承宗', by: '朱由检', reason: '朝廷欲以孙承宗代朱梅' })[2].startsWith('昭义军（明·主帅朱梅）〔a-zy〕：朱由检发令〔command:s1:1〕，拟以孙承宗领军。'), true);
    eq(army(c, 'a-zy').commander, '朱梅');
    // 朱梅本人下令交兵孙承宗：照办，不立令；朝廷那道令发令时记的主帅已不是这位，回报即作废
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '孙承宗', by: '朱梅', reason: '朱梅奉朝议，自请交印' }), [true, true, '昭义军（明·主帅朱梅）〔a-zy〕：主帅 朱梅 → 孙承宗。朱梅掌兵（只他一位），亲自下令，照办，不立候复的令。' +
      '此军另有候复的令：〔command:s1:1〕拟以孙承宗领军' + stale + '。\n记在 m1「甲」下。']);
    eq([army(c, 'a-zy').commander, army(c, 'a-zy').commanderId, c.GM.commandOrders.length], ['孙承宗', 'c-scz', 1]);
    // 朱梅本人下令调往甲城：照办，开拔
    eq(d.said({ army: '昭义军', kind: '调往', destination: '甲城', by: 'c-zmz', reason: '朱梅移师援甲城' }), [true, true, '昭义军（明·主帅孙承宗）〔a-zy〕自丙城开拔，往甲城，经丙城→乙城→甲城，约 33 日（2 回合）到。朱梅掌兵（只他一位），亲自下令，照办，不立候复的令。' +
      '此军另有候复的令：〔command:s1:1〕拟以孙承宗领军' + stale + '。\n记在 m1「甲」下。']);
    eq(marching(c), [['a-zy', '甲城', '丙城→乙城→甲城', 33, 2]]);
    eq(c.GM.commandOrders.length, 1);
    // 改隶不走亲自下令那条路：朱梅本人下令也立令候回报
    eq(d.said({ army: '昭义军', kind: '改隶', to: '后金', by: '朱梅', reason: '朱梅欲以昭义军投后金' }), [true, true, '昭义军（明·主帅孙承宗）〔a-zy〕：朱梅发令〔command:s1:2〕，拟改隶后金。军令经朱梅（节度使）传达，本回合就能回书；军中回了写 kind 回报（奉行、请缓、拒绝）。' +
      '改归别方不走亲自下令那条路（军令承接的规矩），朱梅本人掌兵也照样立令、候回报。此军另有候复的令：〔command:s1:1〕拟以孙承宗领军' + stale + '（各道照各自的回报办）。\n记在 m1「甲」下。']);
    eq([army(c, 'a-zy').faction, c.GM.commandOrders.length], ['明', 2]);
    // 掌兵的不止一位（另有监军）：朱梅本人下令也立令、候众人回报
    army(c, 'a-zy').commandChain.custodians.push({ characterId: 'c-ycw', title: '监军' });
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '朱梅', by: '朱梅', reason: '朱梅欲复掌军' }), [true, true, '昭义军（明·主帅孙承宗）〔a-zy〕：朱梅发令〔command:s1:3〕，拟以朱梅领军。军令经朱梅（节度使）、袁崇焕（监军）传达，本回合就能回书；军中回了写 kind 回报（奉行、请缓、拒绝）。' +
      '朱梅虽掌兵，此军掌兵的不止他一位，照样立令、候众人回报。此军另有候复的令：〔command:s1:1〕拟以孙承宗领军' + stale + '；〔command:s1:2〕拟改隶后金' + stale + '（各道照各自的回报办）。\n记在 m1「甲」下。']);
    eq([army(c, 'a-zy').commander, c.GM.commandOrders.length], ['孙承宗', 3]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.kind, e.by && e.by.name, !!e.acting, e.order || '']),
      [['换帅', '朱由检', false, 'command:s1:1'], ['换帅', '朱梅', true, ''], ['调往', '朱梅', true, ''], ['改隶', '朱梅', false, 'command:s1:2'], ['换帅', '朱梅', false, 'command:s1:3']]);
    eq(d.now('army:a-zy'), '昭义军（明·主帅孙承宗）〔a-zy〕：驻丙城，正往甲城，约 33 日到；' + stats + '；要经军令：传令掌兵 朱梅（节度使）、袁崇焕（监军）；' +
      '候复的令 〔command:s1:1〕拟以孙承宗领军' + stale + '；〔command:s1:2〕拟改隶后金' + stale + '；〔command:s1:3〕拟以朱梅领军（候军中回报）');
  });

  await test('下令的人：不经军令的军可缺，写了记进明细、回执写谁下令，同名的带编号；别方的人下不了令；落账那段没照亲自下令办的，报写口的毛病', async () => {
    const c = load();
    c.GM.sid = 's1';
    const d = direct(c);
    eq(d.said({ army: '关宁军', kind: '调往', destination: '乙城', by: '袁崇焕', reason: '移师乙城' }), [true, true, '关宁军（明·主帅袁崇焕）〔a-gn〕自甲城开拔，往乙城，经甲城→乙城，约 15 日（1 回合）到。袁崇焕下令。\n记在 m1「甲」下。']);
    eq(d.said({ army: '东江军', kind: '换帅', commander: '孙承宗', by: 'c-wz1', reason: '以孙承宗代毛文龙' }), [true, true, '东江军（明·主帅毛文龙）〔a-dj〕：主帅 毛文龙 → 孙承宗。王忠〔c-wz1〕下令。\n记在 m1「甲」下。']);
    eq(plain(d.w.book.of('m1')).map((e) => [e.kind, e.by]), [['调往', { id: 'c-ycw', name: '袁崇焕' }], ['换帅', { id: 'c-wz1', name: '王忠' }]]);
    const before = snap(c);
    eq(d.said({ army: '两红旗', kind: '调往', destination: '丙城', by: '朱由检', reason: '移师' }), [false, false, '朱由检（明·皇帝）〔c-zyj〕不是后金那一方的人，下不了两红旗（后金·主帅代善）〔a-hq〕的令（别方要动这支军，写此军那一方自己的人下令）。这笔不落']);
    need(snap(c) === before, '不落的世界不动');
    // 军令承接那本没走亲自下令那条路（这里拿掉下令的人模拟）：立了候复的令，写口报毛病，账上记了、叫模型别再写
    const CA = c.TM.CommandAuthority, prepare = CA.prepare;
    CA.prepare = (a, change, opts) => prepare(a, change, Object.assign({}, opts, { actorId: '' }));
    eq(d.said({ army: '昭义军', kind: '调往', destination: '甲城', by: '朱梅', reason: '朱梅移师援甲城' }), [true, true, '记在 m1「甲」下。\n这笔已落，账上记了；写口的回执出了毛病（写口报没落，落账器已落；写口说：朱梅是昭义军（明·主帅朱梅）〔a-zy〕掌兵的人、只他一位，' +
      '亲自下令，落账那段却没照办，立了候复的令〔command:s1:1〕拟调往甲城（候军中回报）（以账为准）），别再写一次。']);
    eq(d.said({ army: '昭义军', kind: '换帅', commander: '孙承宗', by: '朱梅', reason: '朱梅自请交印' }), [true, true, '记在 m1「甲」下。\n这笔已落，账上记了；写口的回执出了毛病（写口报没落，落账器已落；写口说：朱梅是昭义军（明·主帅朱梅）〔a-zy〕掌兵的人、只他一位，' +
      '亲自下令，落账那段却没照办，立了候复的令〔command:s1:2〕拟以孙承宗领军（候军中回报）（以账为准）），别再写一次。']);
    CA.prepare = prepare;
    eq(c.GM.commandOrders.map((o) => [o.id, o.requested]), [['command:s1:1', { destination: '甲城' }], ['command:s1:2', { commander: '孙承宗' }]]);
    eq(plain(d.w.book.of('m1')).slice(2).map((e) => [e.kind, !!e.acting, !!e.slip, (e.landed || []).length]), [['调往', true, true, 1], ['换帅', true, true, 1]]);
  });

  await test('没有地块的剧本：掌兵的人本人下令调往照办，去处照各方区划认、只记去处的字；此军所属记的是势力编号也认得上', async () => {
    const c = load(undefined, { noMap: true });
    c.GM.sid = 's1';
    army(c, 'a-zy').faction = 'f-ming';
    const d = direct(c);
    eq(d.said({ army: '昭义军', kind: '调往', destination: '山海关', by: '朱梅', reason: '朱梅移师山海关' }), [true, true, '昭义军（明·主帅朱梅）〔a-zy〕接令调往山海关（此局舆图没有地块，不逐块行军，只记去处）。朱梅掌兵（只他一位），亲自下令，照办，不立候复的令。\n记在 m1「甲」下。']);
    eq([army(c, 'a-zy').destination, (c.GM.commandOrders || []).length], ['山海关', 0]);
  });

  console.log('[smoke-referee-write-army] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
