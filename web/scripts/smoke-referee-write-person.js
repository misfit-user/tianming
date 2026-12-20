#!/usr/bin/env node
// scripts/smoke-referee-write-person.js — 裁判的写口：人物（推演两分·推2b-3 人物一）
//
// 真落账代码（写回入口的打包、回写里抽出的落法、忠诚那本、压力那本）和裁判的循环一起装进 vm，桩模型照脚本调写口。
// 断言世界真的变了、回执写的是落账以后的实数、落了的那笔记在它办的那件下；心性照轻重折成增减，到 0、100 为止，一笔照落账的上限，
// 同件同向先不落；认不出、已殁、没编号又同名、玩家所扮的人的忠诚正统、压力那本没装上、写错写漏的都不落，世界原样。
// 同名而各有编号的照编号落到那一位身上（落账不照名字模糊找）。立场（人物二）照写，写口不过来源闸，过回合的回写照旧过。
// 行止（人物三）照行路那本落：两头都在舆图上的上路、约几日到，同一块地里的直接到；已在那里、已在途中的没有改动；
// 玩家所扮的人、舆图上认不出的去处、赴任与约见途中的、在途而去处就在脚下的都不落。
// 改投（人物四）经落账器 allegiance_changes 那段落，写口这条路不过来源闸、过回合的回写照旧过；对新主的忠诚照怎么改投的重置；
// 别方树上还挂着的官位、掌的军、被俘下狱不跟着动，回执列出来。玩家所扮的人、一方之主不落。
// 爵位（人物五）经落账器 title_changes 那段落：封、晋、夺、袭；晋爵只去写明的那个旧爵；外方封的、夺的和玩家所扮的人忠诚不动；
// 袭爵先看出处那人，出处在世、没有那个爵、那个爵已有人从同一人袭了的不落，不世袭的照集权定。
// 功名（人物六）经落账器 gongming_grants、merit_changes 那两段落：授出身、加衔改出身那本记的出身，记功进近期功绩，记过照失职表减功名；
// 出身只升不降、原有的荣衔照留；功名已是 0 的记过没有改动；玩家所扮的人照落（过回合的回写照旧不改他）。
// 目标（人物七）经落账器 goal_updates 那段落（写口这条路另走一段）：立志、进展、遂志、弃志；编号照回合和回执号起；旧档只记一句的先记成
// 目标 goal_0、不抹；满三个的不立；同号的照长志原话认；成了不记记忆；玩家所扮的人不落。
// 俘还（人物八）经落账器 captive_release 那段落（写口这条路另走一段，落账只走放还那本）：赎还、放还、逃归、救回；赎金从国库或内帑出、
// 入执者的库；别方的人要写去处、别方出钱赎人的不落；执者对不上、认不出、是玩家那一方的不赎；已殁的不放；不记记忆；玩家所扮的人被放还照落。
'use strict';
const { need, plain, eq, boot, model, stub, fixture, noViolations } = require('./lib-referee-stub');

const BEFORE = ['tm-utils.js', 'tm-map-route-days.js', 'tm-map-locations.js', 'tm-dynamic-systems.js', 'tm-office-system.js', 'tm-start-contracts.js', 'tm-start-world.js', 'tm-change-queue.js', 'tm-indices.js', 'tm-player-possess.js', 'tm-relations.js', 'tm-faction-perspective.js', 'tm-faction-membership.js',
  'tm-ai-change-pathutils.js', 'tm-ai-change-army.js',
  'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js', 'tm-ai-apply-deaths.js', 'tm-endturn-apply.js', 'tm-hongyan-office.js',
  'tm-faction-books.js', 'tm-office-holder-state.js', 'tm-faction-offices.js',
  // 功名（人物六）：升迁那本、出身那本、人物经济那本
  'tm-promotion.js', 'tm-gongming.js', 'tm-char-economy-engine.js',
  // 俘还（人物八）：放还那本、财政那本（赎金从国库、内帑出）
  'tm-captive-court.js', 'tm-fiscal-engine.js'];
// 压力那本（tm-mechanics.js 的 StressSystem）照游戏里的先后装在接口层（tm-ai-infra.js：结算步骤）之后
const AFTER = ['tm-mechanics.js', 'tm-referee-writes.js', 'tm-referee-write-person.js'];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

// 照官方剧本开出来的局的样子：势力、人都有编号，人照势力名记归属；旧档人物没编号
function world() {
  return {
    turn: 5, _campaignId: 'camp', _timelineId: 'tl',
    chars: [
      { id: 'c-zyj', name: '朱由检', isPlayer: true, alive: true, officialTitle: '皇帝', faction: '明', ambition: 60, legitimacy: 80 },
      { id: 'c-ycw', name: '袁崇焕', alive: true, officialTitle: '蓟辽督师', faction: '明', loyalty: 70, ambition: 55, intelligence: 80, valor: 98, stress: 40, stance: '主战·守辽' },
      { id: 'c-wz1', name: '王忠', alive: true, officialTitle: '知县', faction: '明', loyalty: 50 },
      { id: 'c-wz2', name: '王忠', alive: true, title: '牛录额真', faction: '后金', loyalty: 50 },
      { id: 'c-htj', name: '皇太极', alive: true, title: '大汗', faction: '后金', ambition: 90, legitimacy: 60 },
      { id: 'c-nhc', name: '努尔哈赤', alive: false, dead: true, title: '天命汗', faction: '后金', loyalty: 50 },
      { id: 'c-wzy', name: '魏忠贤', alive: false, _fakeDeath: true, officialTitle: '司礼监秉笔', faction: '明', loyalty: 40 },
      // 旧档人物：没编号，同名两位
      { name: '李三', alive: true, faction: '明', loyalty: 30 },
      { name: '李三', alive: true, faction: '后金', loyalty: 30 },
      { name: '赵五', alive: true, faction: '明', loyalty: 30 }
    ],
    facs: [
      { id: 'f-ming', name: '明', leader: '朱由检', leaderId: 'c-zyj', isPlayer: true, strength: 80 },
      { id: 'f-hj', name: '后金', leader: '皇太极', leaderId: 'c-htj', strength: 60 }
    ],
    armies: [], parties: [], classes: [], activeWars: [], evtLog: [], _aiMemory: [],
    _turnReport: [], turnChanges: { variables: [], characters: [] }
  };
}
function load(url) {
  const c = boot(url || 'http://127.0.0.1:9/v1/messages', {
    before: BEFORE, after: AFTER,
    globals: { addEB() {}, _dbg() {}, getTSText: () => '', escHtml: String, toast() {} }
  });
  c.GM = world();
  c.P = Object.assign(c.P, { playerInfo: { characterName: '朱由检' } });
  c.buildIndices();
  return c;
}
const person = (c, id) => c.GM.chars.find((ch) => ch.id === id);
// 行止的舆图（同行路那支的样子，加一块沈阳）：沈阳—顺天—保定—开封—应天—广州一条线；「东南」是粗区（应天、广州）
const lineMap = () => ({
  locationBindingContract: { schema: 'source-text-location-v2', revision: 1, courtCharacterId: 'c-zyj', courtFactionId: 'f-ming', courtStartRegionId: 'r-bj', exactAreaPriority: true },
  regions: [
    { id: 'r-sy', name: '沈阳', geographicCenter: [123.43, 41.8], neighbors: ['r-bj'] },
    { id: 'r-bj', name: '顺天府', geographicCenter: [116.4, 39.9], neighbors: ['r-sy', 'r-bd'] },
    { id: 'r-bd', name: '保定府', geographicCenter: [115.47, 38.87], neighbors: ['r-bj', 'r-kf'] },
    { id: 'r-kf', name: '开封府', geographicCenter: [114.3, 34.8], neighbors: ['r-bd', 'r-nj'] },
    { id: 'r-nj', name: '应天府', geographicCenter: [118.78, 32.06], neighbors: ['r-kf', 'r-gz'] },
    { id: 'r-gz', name: '广州府', geographicCenter: [113.26, 23.13], neighbors: ['r-nj'] }
  ],
  locationAreas: [{ text: '东南', regionIds: ['r-nj', 'r-gz'] }],
  locationAliases: []
});
function withMap(c) {
  c.GM.mapData = lineMap();
  const at = { 'c-zyj': '顺天府', 'c-ycw': '保定府', 'c-wz1': '开封府', 'c-wz2': '沈阳', 'c-htj': '沈阳', 'c-nhc': '沈阳', 'c-wzy': '顺天府' };
  c.GM.chars.forEach((ch) => { ch.location = at[ch.id] || '顺天府'; });
  return c;
}
const mind = (items) => items.map(([what, dir, degree]) => ({ what, dir, degree }));
// 测试自备的「查」（正式的查的工具是推3 的事）：给模型看一样东西的现值，记进这条对话看过的
function peek(c) {
  return {
    name: 'peek', description: '查', effect: 'read', parameters: { type: 'object', properties: { ref: { type: 'string' } }, required: ['ref'] },
    handler: (input, ctx) => { const n = c.TM.Referee.Writes.show(ctx, input.ref); return n ? { ok: true, text: n.text } : { ok: false, reason: '认不出「' + input.ref + '」' }; }
  };
}
// 不走循环、直接调写口：开一件，按调用先后编回执号。写之前先把名册上的人的心性看一遍
// blind：不替模型先看（测写前闸照哪一类先看后写）
function direct(c, blind) {
  const R = c.TM.Referee, w = R.Writes.create();
  const docket = R.Docket.create([{ title: '甲' }]);
  docket.activate('m1');
  const book = R.seenBook(() => true);
  let seq = 0, round = 0;
  const lookAll = () => {
    if (blind) return;
    const ctx = { seen: book.bind('look' + (++round), round) };
    c.GM.chars.forEach((ch) => ['char:', 'mind:', 'where:', 'merit:', 'goal:'].forEach((k) => R.Writes.show(ctx, k + (ch.id || ch.name))));
  };
  const call = (input) => {
    const tool = w.tools.find((t) => t.name === 'person');
    lookAll();
    const rid = 'x' + (++seq); round++;
    return plain(tool.handler(input, { docket, round, receiptId: rid, seen: book.bind(rid, round) }));
  };
  const said = (input) => { const r = call(Object.assign({ kind: '心性', reason: '这回合的遭遇' }, input)); return [r.ok, r.changed, r.reason || r.text]; };
  const now = (ref) => { const n = R.Writes.show({ seen: book.bind('now' + (++round), round) }, ref); return n && n.text; };
  return { w, said, now };
}
// 世界的快照：键排了序比
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = sorted(v[k]); return o; }, {}) : v;
const snap = (c) => JSON.stringify(sorted(plain(c.GM)));

(async () => {
  await test('真实换席后，两处人物写口都以本位编号区分原角色与同名 NPC，保留本位保护边界', async () => {
    const c = withMap(load()), g = c.GM;
    const a = person(c, 'c-zyj'), b = person(c, 'c-ycw');
    g.playerCharacterId = a.id;
    g.playerInfo = { characterId: a.id, characterName: a.name };
    const npc = { id: 'same-name-npc', name: a.name, alive: true, faction:'明', loyalty: 40, legitimacy: 55, location:'顺天府' };
    g.chars.push(npc);
    c.buildIndices();
    const api = c.TM.Endturn.AI.apply, player = c.TM.Player;
    const ordinary = row => api.landCharUpdate({ reason:'角色经历', ...row }, { batch:{} });
    const d = direct(c);
    eq([player.getCharacter(g).id, api.isRefereeGoalPlayer(a), api.isRefereeGoalPlayer(npc)], [a.id, true, false]);
    eq(ordinary({ name:a.name, legitimacy_delta:4 }), '同名，须给人物编号');
    eq(ordinary({ name:a.name, characterId:a.id, charId:npc.id, legitimacy_delta:4 }), '认不出人');
    eq(ordinary({ name:a.name, characterId:'wrong-id', legitimacy_delta:4 }), '认不出人');
    eq(ordinary({ name:a.name, charId:npc.id, legitimacy_delta:4 }), true);
    eq([a.legitimacy, npc.legitimacy], [80, 59]);
    eq(d.said({ who:npc.id, items:mind([['忠诚','升','中']]) }).slice(0,2), [true,true]);
    eq(npc.loyalty,45);

    need(player.possess(b.id).ok, '真附身切到袁崇焕');
    eq([g.playerCharacterId,g.playerInfo.characterName,c.P.playerInfo.characterName], [b.id,b.name,a.name]);
    // A stale legacy flag cannot outweigh the exact current-world ID.
    a.isPlayer = true;
    eq(ordinary({ name:a.name, characterId:a.id, legitimacy_delta:4 }), true);
    eq([a.legitimacy,npc.legitimacy], [84,59]);
    delete a.isPlayer;
    eq(d.said({ who:a.id,items:mind([['正统','升','轻']]) }).slice(0,2), [true,true]);
    eq(d.said({ who:a.id,kind:'立场',stance:'留守' }).slice(0,2), [true,true]);
    eq(d.said({ who:a.id,kind:'行止',to:'保定府' }).slice(0,2), [true,true]);
    eq([a.legitimacy,a.stance,a._travelTo], [86,'留守','保定府']);

    const oldB = [b.loyalty,b.legitimacy,b.location,b.stance,b.party,b.traits];
    eq(ordinary({ name:b.name, characterId:b.id, legitimacy_delta:7, loyalty_delta:6,
      new_stance:'变更',new_location:'应天府',new_party:'不应变',add_traits:['不应变'],ambition_delta:3 }),true);
    eq([b.loyalty,b.legitimacy,b.location,b.stance,b.party,b.traits],plain(oldB));
    eq(b.ambition,58);need(!b._travelTo,'current player did not start moving');
    for (const row of [
      { items:mind([['忠诚','升','轻']]) }, { kind:'立场',stance:'外出' }, { kind:'行止',to:'广州府' },
      { kind:'立志',aim:'积功',sort:'权位' }
    ]) need(/玩家所扮的人/.test(d.said({ who:b.id,...row })[2]), '本位保护：'+JSON.stringify(row));
    eq(d.said({ who:b.id,items:mind([['野心','升','轻']]) }).slice(0,2),[true,true]);
    eq(b.ambition,60);
    need(player.possess(a.id).ok, '真附身回到朱由检（按编号）');
    eq([player.getCharacter(g).id,api.isRefereeGoalPlayer(a),api.isRefereeGoalPlayer(b)],[a.id,true,false]);
    eq(d.said({ who:a.id,kind:'立场',stance:'不应变' }).slice(0,2),[false,false]);
  });

  await test('旧档依次认运行镜像、唯一标记、唯一模板名；没有编号的过渡档仍保留同样的玩家保护', async () => {
    const c=load(), g=c.GM, a=person(c,'c-zyj'), b=person(c,'c-ycw');
    const check=c.TM.Player.isCurrentCharacter, api=c.TM.Endturn.AI.apply;
    delete g.playerCharacterId;
    g.playerInfo={characterId:b.id,characterName:a.name};
    eq([check(a,g),check(b,g)],[false,true]);
    delete g.playerInfo;
    eq([check(a,g),check(b,g)],[true,false]);
    delete a.isPlayer;
    delete a.id;
    c.buildIndices();
    eq([check(a,g),check(b,g)],[true,false]);
    eq(api.landCharUpdate({name:a.name,legitimacy_delta:4,reason:'旧档保护'}),true);
    eq(a.legitimacy,80);
    need(/玩家所扮的人/.test(direct(c).said({who:a.name,items:mind([['正统','升','轻']])})[2]),'无号旧档原玩家仍保护');
  });

  await test('心性经写口落账：查过这人的心性再写；几样各照轻重折成增减，回执写前后实数（没记的写未记）；账簿记在那件下，现值跟着变', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { ref: 'mind:c-ycw' }]]),
      m.use([['person', { who: '袁崇焕', kind: '心性', items: mind([['忠诚', '降', '中'], ['压力', '升', '重'], ['军事', '升', '轻']]), reason: '朝议以擅杀毛文龙责之，督师忧惧，然整饬关宁有得' }]]),
      m.use([['close', { id: 'm1', account: '袁崇焕遭责，忠诚稍减、忧惧日深' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url);
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '辽东人事' }], firstMessage: '这次推演的案单：\n- m1「辽东人事」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const peeks = plain(f.run.receipts()).filter((x) => x.tool === 'peek').map((x) => x.content);
    need(peeks[0].endsWith('袁崇焕（明·蓟辽督师）〔c-ycw〕心性：忠诚 70，野心 55，压力 40，智力 80，武勇 98，军事未记，政务未记，管理未记，魅力未记，外交未记，仁厚未记，正统未记；立场：主战·守辽'), peeks[0]);
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'person');
    eq(rows.map((x) => x.tag), ['已落']);
    need(rows[0].content === '【回执 r3·已落】袁崇焕（明·蓟辽督师）〔c-ycw〕·忠诚 70 → 65（降·中）；压力 40 → 50（升·重）；军事 未记 → 52（升·轻）。\n记在 m1「辽东人事」下。', rows[0].content);
    const ycw = person(c, 'c-ycw');
    eq([ycw.loyalty, ycw.stress, ycw.military], [65, 50, 52]);
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.who, e.kind, e.items, e.unchanged, e.row, e.moves.map((x) => [x.what, x.dir]), e.receipt]),
      [['person', 'char_updates', { id: 'c-ycw', name: '袁崇焕', side: '明' }, '心性',
        [{ what: '忠诚', dir: '降', degree: '中', from: 70, to: 65 }, { what: '压力', dir: '升', degree: '重', from: 40, to: 50 }, { what: '军事', dir: '升', degree: '轻', from: null, to: 52 }], [],
        { name: '袁崇焕', reason: '朝议以擅杀毛文龙责之，督师忧惧，然整饬关宁有得', characterId: 'c-ycw', loyalty_delta: -5, stress_delta: 10, military_delta: 2 },
        [['mind:c-ycw·忠诚', -1], ['mind:c-ycw·压力', 1], ['mind:c-ycw·军事', 1]], 'r3']]);
    const d = direct(c);
    eq(d.now('mind:c-ycw'), '袁崇焕（明·蓟辽督师）〔c-ycw〕心性：忠诚 65，野心 55，压力 50，智力 80，武勇 98，军事 52，政务未记，管理未记，魅力未记，外交未记，仁厚未记，正统未记；立场：主战·守辽');
  });

  await test('各方的人一样落；同名而各有编号的照编号落到那一位；诈死的照落；玩家所扮的人别的几样照落', async () => {
    const c = load();
    const d = direct(c);
    eq(d.said({ who: '皇太极', items: mind([['正统', '升', '重'], ['野心', '降', '轻']]) }),
      [true, true, '皇太极（后金·大汗）〔c-htj〕·正统 60 → 70（升·重）；野心 90 → 88（降·轻）。\n记在 m1「甲」下。']);
    eq(d.said({ who: 'c-wz2', items: mind([['忠诚', '升', '重']]) }),
      [true, true, '王忠（后金·牛录额真）〔c-wz2〕·忠诚 50 → 60（升·重）。\n记在 m1「甲」下。']);
    eq([person(c, 'c-wz1').loyalty, person(c, 'c-wz2').loyalty], [50, 60]);
    eq(d.said({ who: '王忠', side: '明', items: mind([['忠诚', '降', '轻']]) }),
      [true, true, '王忠（明·知县）〔c-wz1〕·忠诚 50 → 48（降·轻）。\n记在 m1「甲」下。']);
    eq([person(c, 'c-wz1').loyalty, person(c, 'c-wz2').loyalty], [48, 60]);
    eq(d.said({ who: '魏忠贤', items: mind([['野心', '升', '中']]) })[1], true);
    eq(d.said({ who: '朱由检', items: mind([['压力', '升', '中'], ['野心', '升', '轻']]) }),
      [true, true, '朱由检（明·皇帝）〔c-zyj〕·压力 未记 → 5（升·中）；野心 60 → 62（升·轻）。\n记在 m1「甲」下。']);
  });

  await test('到 0、100 为止，已到顶、到底的那一样没有改动；一笔照落账的上限（忠诚看推演模式）', async () => {
    const c = load();
    c.P.conf.gameMode = 'strict_hist';
    const d = direct(c);
    eq(d.said({ who: '袁崇焕', items: mind([['武勇', '升', '中'], ['智力', '升', '极'], ['忠诚', '升', '极']]) }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·武勇 98 → 100（升·中，到 100 为止）；智力 80 → 95（升·极，落账一笔最多动 15）；忠诚 70 → 80（升·极，落账一笔最多动 10）。\n记在 m1「甲」下。']);
    eq(d.said({ who: '袁崇焕', items: mind([['武勇', '升', '轻'], ['压力', '降', '轻']]), again: '又一笔' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·压力 40 → 38（降·轻）。武勇已是 100，这一样没有改动。\n记在 m1「甲」下。']);
    person(c, 'c-ycw').stress = 0;
    const before = snap(c);
    eq(d.said({ who: '袁崇焕', items: mind([['武勇', '升', '轻'], ['压力', '降', '轻']]), again: '再一笔' }),
      [true, false, '袁崇焕（明·蓟辽督师）〔c-ycw〕武勇已是 100，压力已是 0，没有改动']);
    need(snap(c) === before, '没有改动的世界不动');
  });

  await test('心性落账记 0 的照 0 起算（原先 0 当成没记，照 50 算）：升的从 0 起；回写那段往下压的到 0 为止，不反倒升到 45', async () => {
    const c = load();
    Object.assign(person(c, 'c-ycw'), { ambition: 0, diplomacy: 0, legitimacy: 0, charisma: 0 });
    const d = direct(c);
    eq(d.said({ who: '袁崇焕', items: mind([['野心', '升', '轻'], ['外交', '升', '中'], ['正统', '升', '重']]) }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·野心 0 → 2（升·轻）；外交 0 → 5（升·中）；正统 0 → 10（升·重）。\n记在 m1「甲」下。']);
    // 已是 0 还往下压的写口不写（没有改动）；过回合的回写照写，落法是同一条
    eq(c.TM.Endturn.AI.apply.landCharUpdate({ name: '袁崇焕', charisma_delta: -5, reason: '失言于朝' }), true);
    eq(person(c, 'c-ycw').charisma, 0);
  });

  await test('同件同向先不落，写明另一笔才落；反向的不算重复', async () => {
    const c = load();
    const d = direct(c);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '轻']]) })[1], true);
    const before = snap(c);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '重']]) }),
      [false, false, '疑似重复，这笔先不落：m1 下已落过同一样、同一方向的——x1 person：袁崇焕忠诚升（轻）。是同一笔就不用再写；真是另一笔，在 again 写明缘由再调']);
    need(snap(c) === before, '先不落的世界不动');
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '降', '轻']]) })[1], true);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '重']]), again: '又受一次赏' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·忠诚 70 → 80（升·重）。\n记在 m1「甲」下。']);
  });

  await test('不落的：认不出、已殁、没编号又同名、玩家所扮的人的忠诚正统、压力那本没装上、写错写漏的，世界原样', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ who: '袁崇焕焕', items: mind([['忠诚', '升', '轻']]) }), [false, false, '未找到「袁崇焕焕」；近似：袁崇焕（明·蓟辽督师）。这笔不落']);
    eq(d.said({ who: '努尔哈赤', items: mind([['忠诚', '升', '轻']]) }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，心性不落']);
    eq(d.said({ who: '李三', side: '明', items: mind([['忠诚', '升', '轻']]) }),
      [false, false, '李三（明）没有编号，名册里还有同名的 李三（后金）。落账照编号认人，没编号的照全名认，分不清是哪一位，这笔不落']);
    eq(d.said({ who: '朱由检', items: mind([['野心', '升', '轻'], ['忠诚', '升', '轻']]) }),
      [false, false, '朱由检（明·皇帝）〔c-zyj〕是玩家所扮的人，忠诚、正统落账不改（回写的规矩），这笔不落；别的几样另写一笔']);
    eq(d.said({ who: '朱由检', items: mind([['正统', '降', '轻']]) })[0], false);
    const stress = c.StressSystem;
    c.StressSystem = undefined;
    eq(d.said({ who: '袁崇焕', items: mind([['压力', '升', '轻']]) }), [false, false, '压力那本没装上，落账不改压力，这笔不落']);
    c.StressSystem = stress;
    eq(d.said({ who: '袁崇焕' }), [false, false, '心性要写 items：哪几样（忠诚、野心、压力、智力、武勇、军事、政务、管理、魅力、外交、仁厚、正统）往哪边动、动多少。这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['健康', '升', '轻']]) }), [false, false, 'items 第 1 样写的是「健康」：心性只写忠诚、野心、压力、智力、武勇、军事、政务、管理、魅力、外交、仁厚、正统，这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '轻'], ['忠诚', '降', '轻']]) }), [false, false, '忠诚写了两样，一样只写一回，这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '涨', '轻']]) }), [false, false, '忠诚往哪边动写「升」或「降」，这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '大']]) }), [false, false, '写了忠诚升，要写动多少：轻、中、重、极之一，这笔不落']);
    eq(d.said({ who: '袁崇焕', kind: '性情', items: mind([['忠诚', '升', '轻']]) }), [false, false, '哪种要写心性、立场、行止、改投、封爵、夺爵、晋爵、袭爵、授出身、加衔、记功、记过、立志、进展、遂志、弃志、俘还之一，这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '轻']]), reason: ' ' }), [false, false, '缺缘由，这笔不落']);
    need(snap(c) === before, '不落的世界不动');
    // 没编号、只一位叫这个的旧档人物照全名落
    eq(d.said({ who: '赵五', items: mind([['忠诚', '升', '轻']]) }), [true, true, '赵五（明）·忠诚 30 → 32（升·轻）。\n记在 m1「甲」下。']);
    eq(d.now('mind:赵五').startsWith('赵五（明）心性：忠诚 32，'), true);
  });

  await test('立场经写口落账：各方的人都认，回执写前后，现值跟着变；这回合没有诏令、朝议这些出处也照落（写口不过来源闸），过回合的回写照旧过闸', async () => {
    const c = load();
    const d = direct(c);
    eq(d.said({ who: '袁崇焕', kind: '立场', stance: '主款·以和为守', reason: '欲以议款缓兵，修筑宁锦' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·立场 主战·守辽 → 主款·以和为守。\n记在 m1「甲」下。']);
    eq(d.said({ who: '皇太极', kind: '立场', stance: '图南' }), [true, true, '皇太极（后金·大汗）〔c-htj〕·立场 未记 → 图南。\n记在 m1「甲」下。']);
    eq(plain(d.w.book.of('m1')).map((e) => [e.who.id, e.kind, e.from, e.to, e.row]),
      [['c-ycw', '立场', '主战·守辽', '主款·以和为守', { name: '袁崇焕', reason: '欲以议款缓兵，修筑宁锦', characterId: 'c-ycw', new_stance: '主款·以和为守' }],
        ['c-htj', '立场', '', '图南', { name: '皇太极', reason: '这回合的遭遇', characterId: 'c-htj', new_stance: '图南' }]]);
    need(d.now('mind:c-ycw').endsWith('；立场：主款·以和为守'), d.now('mind:c-ycw'));
    eq(d.said({ who: '袁崇焕', kind: '立场', stance: '主款·以和为守' }), [true, false, '袁崇焕（明·蓟辽督师）〔c-ycw〕立场已是「主款·以和为守」，没有改动']);
    // 过回合的回写（落法同一条）照旧过来源闸：没出处的不落，留一张无源纸条
    eq(c.TM.Endturn.AI.apply.landCharUpdate({ name: '皇太极', new_stance: '议和', reason: '传闻' }, { batch: {} }), true);
    eq(person(c, 'c-htj').stance, '图南');
    eq((c.GM._aiWeakWriteHints || []).map((h) => [h.label, h.itemName]), [['无源敏感字段', '皇太极']]);
  });

  await test('立场不落的：玩家所扮的人、没写、写得太长、写了别种的参数，世界原样', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ who: '朱由检', kind: '立场', stance: '倚重阉党' }), [false, false, '朱由检（明·皇帝）〔c-zyj〕是玩家所扮的人，立场落账不改（回写的规矩：玩家自己定），这笔不落']);
    eq(d.said({ who: '袁崇焕', kind: '立场', stance: ' ' }), [false, false, '立场要写 stance：改成什么立场（一句短的称谓或主张，30 字以内）。这笔不落']);
    eq(d.said({ who: '袁崇焕', kind: '立场', stance: '主款'.repeat(16) }), [false, false, '立场写一句短的称谓或主张（30 字以内），前因后果写进缘由。这笔不落']);
    eq(d.said({ who: '袁崇焕', kind: '立场', stance: '主款', items: mind([['忠诚', '升', '轻']]) }), [false, false, '立场不写 items（items 是心性写的），这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '轻']]), stance: '主款' }), [false, false, '心性不写 stance（stance 是立场写的），这笔不落']);
    need(snap(c) === before, '不落的世界不动');
  });

  await test('行止经写口落账：两头都在舆图上的上路，约几日到照行路那本算；同一块地里的直接到；在途的改道；各方的人一样落，现值、账簿跟着变', async () => {
    const c = withMap(load());
    const d = direct(c);
    const days = c.calcLetterDays('保定府', '广州府', 'normal');
    need(days > 10, '保定到广州要走些日子：' + days);
    eq(d.now('where:c-ycw'), '袁崇焕（明·蓟辽督师）〔c-ycw〕：在保定府');
    eq(d.said({ who: '袁崇焕', kind: '行止', to: '广州府', reason: '奉诏南下督粤' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·自保定府动身赴广州府，约 ' + days + ' 日到；路上逐日走，到了另有播报。\n记在 m1「甲」下。']);
    const y = person(c, 'c-ycw');
    eq([y.location, y._travelTo, y._travelFrom, y._travelRemainingDays], ['保定府', '广州府', '保定府', days]);
    eq(d.now('where:c-ycw'), '袁崇焕（明·蓟辽督师）〔c-ycw〕：在保定府，正往广州府，约剩 ' + days + ' 日');
    // 后金的人在同一块地里挪：直接到
    eq(d.said({ who: '皇太极', kind: '行止', to: '沈阳·汗宫', reason: '升殿' }),
      [true, true, '皇太极（后金·大汗）〔c-htj〕·自沈阳即刻到沈阳·汗宫（同在一块地，不算路程）。\n记在 m1「甲」下。']);
    eq(person(c, 'c-htj').location, '沈阳·汗宫');
    need(!('_travelTo' in person(c, 'c-htj')), '同一块地里挪动不上路');
    // 在途的改道：从现在所在重走，原来那一程作罢
    c._tmMoveCharToward(person(c, 'c-wz1'), '广州府', '');
    const back = c.calcLetterDays('开封府', '顺天府', 'normal');
    eq(d.said({ who: 'c-wz1', kind: '行止', to: '顺天府', reason: '召还' }),
      [true, true, '王忠（明·知县）〔c-wz1〕·自开封府动身赴顺天府，约 ' + back + ' 日到（原往广州府那一程作罢）；路上逐日走，到了另有播报。\n记在 m1「甲」下。']);
    eq(plain(d.w.book.of('m1')).map((e) => [e.who.id, e.kind, e.from, e.to, e.row]), [
      ['c-ycw', '行止', { at: '保定府', go: '' }, { at: '保定府', go: '广州府', days: days }, { name: '袁崇焕', reason: '奉诏南下督粤', characterId: 'c-ycw', new_location: '广州府' }],
      ['c-htj', '行止', { at: '沈阳', go: '' }, { at: '沈阳·汗宫', go: '', days: null }, { name: '皇太极', reason: '升殿', characterId: 'c-htj', new_location: '沈阳·汗宫' }],
      ['c-wz1', '行止', { at: '开封府', go: '广州府' }, { at: '开封府', go: '顺天府', days: back }, { name: '王忠', reason: '召还', characterId: 'c-wz1', new_location: '顺天府' }]]);
    // 下狱的人押送照写，现值写着下狱
    person(c, 'c-wz2')._imprisoned = true;
    eq(d.now('where:c-wz2'), '王忠（后金·牛录额真）〔c-wz2〕：在沈阳；下狱');
    eq(d.said({ who: 'c-wz2', kind: '行止', to: '顺天府', reason: '押赴京师' })[1], true);
    eq(person(c, 'c-wz2')._travelTo, '顺天府');
  });

  await test('行止没有改动的：已在那里、已在粗区里、已在赴那里途中，世界原样', async () => {
    const c = withMap(load());
    const d = direct(c);
    person(c, 'c-wz1').location = '应天府';
    c._tmMoveCharToward(person(c, 'c-htj'), '保定府', '');
    const left = person(c, 'c-htj')._travelRemainingDays;
    const before = snap(c);
    eq(d.said({ who: '袁崇焕', kind: '行止', to: '保定府' }), [true, false, '袁崇焕（明·蓟辽督师）〔c-ycw〕已在保定府，没有改动']);
    eq(d.said({ who: 'c-wz1', kind: '行止', to: '东南' }), [true, false, '王忠（明·知县）〔c-wz1〕已在应天府，没有改动']);
    eq(d.said({ who: '皇太极', kind: '行止', to: '保定府' }), [true, false, '皇太极（后金·大汗）〔c-htj〕已在赴保定府途中（约剩 ' + left + ' 日），没有改动']);
    need(snap(c) === before, '没有改动的世界不动');
  });

  await test('行止不落的：玩家所扮的人、舆图上认不出、赴任与约见途中、在途而去处就在脚下、已殁、没写去处、写得太长、写了别种的参数，世界原样', async () => {
    const c = withMap(load());
    const d = direct(c);
    Object.assign(person(c, 'c-wz2'), { _travelTo: '顺天府', _travelFrom: '沈阳', _travelAssignPost: '兵部/尚书', _travelRemainingDays: 5 });
    Object.assign(person(c, 'c-wz1'), { _travelTo: '应天府', _travelFrom: '开封府', _travelRemainingDays: 6, _localTravelRef: { planId: 'p1', journeyId: 'j1', role: 'actor' } });
    c._tmMoveCharToward(person(c, 'c-htj'), '保定府', '');
    const before = snap(c);
    const go = (input) => d.said(Object.assign({ kind: '行止' }, input));
    eq(go({ who: '朱由检', to: '保定府' }), [false, false, '朱由检（明·皇帝）〔c-zyj〕是玩家所扮的人，所在由玩家自己定（回写的规矩），这笔不落']);
    eq(go({ who: '袁崇焕', to: '太行山·忠义寨' }), [false, false, '舆图上认不出「太行山·忠义寨」：写舆图上的地名（府、州、县、关隘……）。认不出的落账即刻到、不走路，这笔不落']);
    eq(go({ who: 'c-wz2', to: '保定府' }), [false, false, '王忠（后金·牛录额真）〔c-wz2〕正赴任兵部尚书（往顺天府），这一程归任官那本管，到了就任；改任、召回归人事。这笔不落']);
    eq(go({ who: 'c-wz1', to: '保定府' }), [false, false, '王忠（明·知县）〔c-wz1〕正往应天府（赴约见），这一程归约见、任官那本管。这笔不落']);
    eq(go({ who: '皇太极', to: '沈阳' }), [false, false, '皇太极（后金·大汗）〔c-htj〕正往保定府，「沈阳」就在脚下：落账只改所在、止不住往保定府那一程，止步还没有写法。这笔不落']);
    eq(go({ who: '努尔哈赤', to: '顺天府' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，行止不落']);
    eq(go({ who: '袁崇焕', to: ' ' }), [false, false, '行止要写 to：去哪（舆图上的地名）。这笔不落']);
    eq(go({ who: '袁崇焕', to: '保定府'.repeat(11) }), [false, false, '去处写地名（30 字以内），为什么去写进缘由。这笔不落']);
    eq(go({ who: '袁崇焕', to: '开封府', stance: '主战' }), [false, false, '行止不写 stance（stance 是立场写的），这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '轻']]), to: '开封府' }), [false, false, '心性不写 to（to 是行止、俘还写的），这笔不落']);
    need(snap(c) === before, '不落的世界不动');
  });

  await test('行止直接到的照实说为什么不走路：玩家定了调动即刻抵达、此局没有舆图（没有舆图的不查去处认不认得）', async () => {
    const c = withMap(load());
    c.GM._playerDirectives = [{ type: 'rule', content: '人事调动即刻抵达' }];
    eq(direct(c).said({ who: '袁崇焕', kind: '行止', to: '广州府' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·自保定府即刻到广州府（玩家定了调动即刻抵达）。\n记在 m1「甲」下。']);
    const bare = load();
    person(bare, 'c-ycw').location = '宁远';
    eq(direct(bare).said({ who: '袁崇焕', kind: '行止', to: '太行山·忠义寨' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·自宁远即刻到太行山·忠义寨（此局没有舆图，不算路程）。\n记在 m1「甲」下。']);
    eq(person(bare, 'c-ycw').location, '太行山·忠义寨');
  });

  await test('改投经写口落账：落账器那段改所属，对新主的忠诚照怎么改投的重置；写口不过来源闸，过回合的回写照旧过；没跟着动的官位、军、被俘回执列出', async () => {
    const c = load();
    c.GM.officeTree = [{ id: 'd-bing', name: '兵部', positions: [{ id: 'p-jl', name: '蓟辽督师', holderId: 'c-ycw', holder: '袁崇焕' }] }];
    c.GM.armies = [{ id: 'a-ny', name: '宁远军', faction: '明', commanderId: 'c-ycw', commander: '袁崇焕', soldiers: 20000 }];
    // 过回合的回写：缘由里没有战败、策反这些字眼、又查不到出处的，来源闸不落
    const gated = c.applyAITurnChanges({ _strictValidation: true, narrative: '', allegiance_changes: [{ character: 'c-ycw', newFaction: 'f-hj', reason: '久受猜忌，心灰意冷', type: 'defect' }] });
    need(gated.ok !== true && person(c, 'c-ycw').faction === '明', '过回合的回写照旧过来源闸');
    const d = direct(c);
    eq(d.now('char:c-ycw'), '袁崇焕（明·蓟辽督师）〔c-ycw〕：在世');
    eq(d.said({ who: '袁崇焕', kind: '改投', join: '后金', how: '投奔', reason: '久受猜忌，心灰意冷' }),
      [true, true, '袁崇焕（后金·蓟辽督师）〔c-ycw〕·自明〔f-ming〕改投后金〔f-hj〕（投奔），忠诚 70 → 42（对新主初投待考）。' +
        '没跟着动的：还挂着明的蓟辽督师（离任归各方的官那本，写口还没有写法）；掌的宁远军（明·主帅袁崇焕）〔a-ny〕还归原来那一方' +
        '（带兵投过去的写 army 改隶，独自走的写换帅）。\n记在 m1「甲」下。']);
    const y = person(c, 'c-ycw');
    eq([y.faction, y.factionId, y.loyalty, y._allegianceHistory.length], ['后金', 'f-hj', 42, 1]);
    eq(d.now('char:c-ycw'), '袁崇焕（后金·蓟辽督师）〔c-ycw〕：在世');
    // 别方的人一样落：被明俘了的王忠（后金）降明，对新主的忠诚照被俘降算；还记着被俘
    Object.assign(person(c, 'c-wz2'), { _captured: true, _capturedBy: '明' });
    eq(d.said({ who: 'c-wz2', kind: '改投', join: 'f-ming', how: '被俘降', reason: '城破被执，乞降' }),
      [true, true, '王忠（明·牛录额真）〔c-wz2〕·自后金〔f-hj〕改投明〔f-ming〕（被俘降），忠诚 50 → 30（对新主初投待考）。' +
        '没跟着动的：还记着被俘（执于明）（被俘的回来写俘还，出狱的写法还没有）。\n记在 m1「甲」下。']);
    // 反正归旧的，忠诚照 62
    eq(d.said({ who: '袁崇焕', kind: '改投', join: '明', how: '反正', reason: '悔投敌营，率部来归' })[2].split('（对新主')[0],
      '袁崇焕（明·蓟辽督师）〔c-ycw〕·自后金〔f-hj〕改投明〔f-ming〕（反正），忠诚 42 → 62');
    eq(plain(d.w.book.of('m1')).map((e) => [e.who.id, e.kind, e.from, e.to, e.row]), [
      ['c-ycw', '改投', { side: '明', loyalty: 70 }, { side: '后金', loyalty: 42 }, { character: 'c-ycw', newFaction: 'f-hj', reason: '久受猜忌，心灰意冷', type: 'defect' }],
      ['c-wz2', '改投', { side: '后金', loyalty: 50 }, { side: '明', loyalty: 30 }, { character: 'c-wz2', newFaction: 'f-ming', reason: '城破被执，乞降', type: 'capture' }],
      ['c-ycw', '改投', { side: '后金', loyalty: 42 }, { side: '明', loyalty: 62 }, { character: 'c-ycw', newFaction: 'f-ming', reason: '悔投敌营，率部来归', type: 'return' }]]);
  });

  await test('改投先看他现属哪一方（「人」那类）：只看过心性就写改投，写前闸先不落，回执给现值；照现值再写一次就落', async () => {
    const c = load();
    const d = direct(c, true);
    d.now('mind:c-wz1');
    const go = { who: 'c-wz1', kind: '改投', join: '后金', how: '投奔', reason: '久不得志' };
    eq(d.said(go), [false, false, '写前先看，这笔先不落。现值：王忠（明·知县）〔c-wz1〕：在世（这次对话里你还没看过）。照现值再写一次就落']);
    eq(person(c, 'c-wz1').faction, '明');
    eq(d.said(go).slice(0, 2), [true, true]);
    eq(person(c, 'c-wz1').faction, '后金');
  });

  await test('改投不落的：玩家所扮的人、一方之主、已殁、认不出的势力、没写投哪一方或怎么改投、写了别种的参数；已是那一方的人没有改动；世界原样', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    const go = (input) => d.said(Object.assign({ kind: '改投', reason: '大势已去' }, input));
    eq(go({ who: '朱由检', join: '后金', how: '兵败降' }), [false, false, '朱由检（明·皇帝）〔c-zyj〕是玩家所扮的人，改投由玩家自己定，这笔不落']);
    eq(go({ who: '皇太极', join: '明', how: '投奔' }), [false, false, '皇太极（后金·大汗）〔c-htj〕是后金〔f-hj〕之主：一方之主改投，先写继承（succession）立新主；举国归附的写称臣或灭亡。这笔不落']);
    eq(go({ who: '努尔哈赤', join: '明', how: '投奔' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，改投不落']);
    eq(go({ who: '袁崇焕', join: '后金', how: '投奔' }).slice(0, 2), [true, true]);
    eq(go({ who: '袁崇焕', join: '后金', how: '投奔' }), [true, false, '袁崇焕（后金·蓟辽督师）〔c-ycw〕已是后金〔f-hj〕的人，没有改动']);
    const after = snap(c);
    eq(go({ who: '王忠', side: '明', join: '大顺', how: '投奔' }), [false, false, '未找到势力「大顺」；各势力里没有相近的名字。这笔不落']);
    eq(go({ who: 'c-wz1', how: '投奔' }), [false, false, '改投要写 join：投哪一方（势力编号或全名）。这笔不落']);
    eq(go({ who: 'c-wz1', join: '后金' }), [false, false, '改投要写 how：怎么改投的（投奔、兵败降、被俘降、胁从、反正、获救之一），落账照它定对新主的忠诚。这笔不落']);
    eq(go({ who: 'c-wz1', join: '后金', how: '投奔', to: '沈阳' }), [false, false, '改投不写 to（to 是行止、俘还写的），这笔不落']);
    eq(d.said({ who: 'c-wz1', items: mind([['忠诚', '降', '轻']]), join: '后金', how: '投奔' }), [false, false, '心性不写 join、how（join 是改投写的，how 是改投、俘还写的），这笔不落']);
    need(snap(c) === after && after !== before, '不落的、没有改动的世界不动（只落了那一笔）');
  });

  // 爵位：照剧本里记的样子
  const title = (name, hereditary, grantedBy) => ({ name, level: 3, hereditary, grantedTurn: 1, grantedBy, privileges: [], _suppressed: [] });
  const jue = (ch) => (ch.titles || []).map((t) => [t.name, t.hereditary, t.grantedBy, t.grantedTurn]);

  await test('爵位经写口落账：封、晋、夺、袭各一笔，回执写落了以后的爵和忠诚、压力；晋爵只去写明的那个旧爵；现值「人」那类带上身上的爵；账簿记在那件下', async () => {
    const c = load();
    person(c, 'c-nhc').titles = [title('龙虎将军', true, '明')];
    const d = direct(c);
    const go = (input) => d.said(Object.assign({ reason: '论功行赏' }, input));
    eq(go({ who: '袁崇焕', kind: '封爵', title: '宁远伯', hereditary: '世袭' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·明封宁远伯（世袭）；忠诚 70 → 75。身上的爵：宁远伯（世袭）。\n记在 m1「甲」下。']);
    eq(go({ who: '袁崇焕', kind: '封爵', title: '太子太保', hereditary: '不世袭' })[2].split('。身上')[0], '袁崇焕（明·蓟辽督师）〔c-ycw〕·明封太子太保（不世袭）；忠诚 75 → 80');
    eq(d.now('char:c-ycw'), '袁崇焕（明·蓟辽督师）〔c-ycw〕：在世；爵：宁远伯（世袭）、太子太保（不世袭）');
    // 晋爵不写世袭不世袭的照原来那个爵；只去宁远伯，太子太保还在（过回合的回写照等第把低的一概去掉）
    eq(go({ who: '袁崇焕', kind: '晋爵', was: '宁远伯', title: '宁远侯' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·明晋「宁远伯」为宁远侯（世袭）；忠诚 80 → 83。身上的爵：太子太保（不世袭）、宁远侯（世袭）。\n记在 m1「甲」下。']);
    eq(go({ who: '袁崇焕', kind: '夺爵', title: '太子太保', reason: '擅杀毛文龙' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·明夺「太子太保」；忠诚 83 → 68，压力 40 → 50。身上的爵：宁远侯（世袭）。\n记在 m1「甲」下。']);
    eq(jue(person(c, 'c-ycw')), [['宁远侯', true, '明', 5]]);
    // 同名而各有编号的照编号落到那一位（落账不照名字模糊找）
    eq(go({ who: 'c-wz1', kind: '封爵', title: '承事郎', hereditary: '不世袭' })[2].split('；')[0], '王忠（明·知县）〔c-wz1〕·明封承事郎（不世袭）');
    eq([jue(person(c, 'c-wz1')), jue(person(c, 'c-wz2'))], [[['承事郎', false, '明', 5]], []]);
    // 别方的人一样落：袭已殁的努尔哈赤身上的世袭爵，照原样记上，出处那人身上的不去
    eq(go({ who: '皇太极', kind: '袭爵', from: '努尔哈赤', title: '龙虎将军', reason: '父死子继' }),
      [true, true, '皇太极（后金·大汗）〔c-htj〕·袭努尔哈赤的龙虎将军（世袭）。身上的爵：龙虎将军（世袭）。\n记在 m1「甲」下。']);
    eq(jue(person(c, 'c-htj')), [['龙虎将军', true, '努尔哈赤(继承)', 5]]);
    eq(jue(person(c, 'c-nhc')), [['龙虎将军', true, '明', 1]]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.who.id, e.kind, e.row]), [
      ['c-ycw', '封爵', { action: 'grant', character: '袁崇焕', titleName: '宁远伯', reason: '论功行赏', characterId: 'c-ycw', hereditary: true, grantedBy: '明' }],
      ['c-ycw', '封爵', { action: 'grant', character: '袁崇焕', titleName: '太子太保', reason: '论功行赏', characterId: 'c-ycw', hereditary: false, grantedBy: '明' }],
      ['c-ycw', '晋爵', { action: 'promote', character: '袁崇焕', titleName: '宁远侯', reason: '论功行赏', characterId: 'c-ycw', fromTitle: '宁远伯', hereditary: true, grantedBy: '明' }],
      ['c-ycw', '夺爵', { action: 'revoke', character: '袁崇焕', titleName: '太子太保', reason: '擅杀毛文龙', characterId: 'c-ycw' }],
      ['c-wz1', '封爵', { action: 'grant', character: '王忠', titleName: '承事郎', reason: '论功行赏', characterId: 'c-wz1', hereditary: false, grantedBy: '明' }],
      ['c-htj', '袭爵', { action: 'inherit', character: '皇太极', titleName: '龙虎将军', reason: '父死子继', characterId: 'c-htj', from: '努尔哈赤', fromId: 'c-nhc' }]]);
  });

  await test('爵位忠诚不动的：外方封的、夺的（by 写的不是他所在的那一方），玩家所扮的人；改投以后身上的爵照旧，回执列出，旧主再夺照外方算', async () => {
    const c = load();
    person(c, 'c-zyj').loyalty = 90;
    const d = direct(c);
    const go = (input) => d.said(Object.assign({ reason: '羁縻' }, input));
    eq(go({ who: 'c-wz2', kind: '封爵', title: '顺义伯', hereditary: '不世袭', by: '明' }),
      [true, true, '王忠（后金·牛录额真）〔c-wz2〕·明封顺义伯（不世袭）；外方封的，忠诚不动。身上的爵：顺义伯（不世袭）。\n记在 m1「甲」下。']);
    eq(person(c, 'c-wz2').loyalty, 50);
    eq(go({ who: '朱由检', kind: '封爵', title: '太上皇', hereditary: '不世袭' })[2].split('。身上')[0], '朱由检（明·皇帝）〔c-zyj〕·明封太上皇（不世袭）；玩家所扮的人，忠诚不动');
    eq(person(c, 'c-zyj').loyalty, 90);
    eq(go({ who: '袁崇焕', kind: '封爵', title: '宁远伯', hereditary: '世袭' })[0], true);
    eq(go({ who: '袁崇焕', kind: '改投', join: '后金', how: '投奔', reason: '久受猜忌' })[2].split('没跟着动的：')[1],
      '身上的爵照旧记着：宁远伯（世袭）（原来那一方夺不夺另写夺爵，by 写那一方）。\n记在 m1「甲」下。');
    eq(go({ who: '袁崇焕', kind: '夺爵', title: '宁远伯', by: '明', reason: '叛降' }),
      [true, true, '袁崇焕（后金·蓟辽督师）〔c-ycw〕·明夺「宁远伯」；外方夺的，忠诚不动，压力 40 → 50。身上的爵：没有了。\n记在 m1「甲」下。']);
    eq(person(c, 'c-ycw').loyalty, 42);
  });

  await test('袭爵先看出处那人：只看过袭的那人就写，写前闸先不落，回执给出处的现值；照现值再写一次就落', async () => {
    const c = load();
    person(c, 'c-nhc').titles = [title('龙虎将军', true, '明')];
    const d = direct(c, true);
    d.now('char:c-htj');
    const go = { who: '皇太极', kind: '袭爵', from: 'c-nhc', title: '龙虎将军', reason: '父死子继' };
    eq(d.said(go), [false, false, '写前先看，这笔先不落。现值：努尔哈赤（后金·天命汗）〔c-nhc〕：已殁；爵：龙虎将军（世袭）（这次对话里你还没看过）。照现值再写一次就落']);
    eq(jue(person(c, 'c-htj')), []);
    eq(d.said(go).slice(0, 2), [true, true]);
    eq(jue(person(c, 'c-htj')).map((t) => t[0]), ['龙虎将军']);
  });

  await test('爵位不落的：已殁、没写爵名或写得太长、封爵没写世袭不世袭、夺没有的爵、晋爵没写或没有原来那个爵、晋前晋后同名、已有新爵、无所属没写 by、认不出 by、写了别种的参数；已有这个爵的没有改动；世界原样', async () => {
    const c = load();
    c.GM.chars.push({ id: 'c-hm', name: '何某', alive: true, loyalty: 50 });
    c.buildIndices();
    const d = direct(c);
    eq(d.said({ who: '袁崇焕', kind: '封爵', title: '宁远伯', hereditary: '世袭', reason: '宁远大捷' }).slice(0, 2), [true, true]);
    const before = snap(c);
    const go = (input) => d.said(Object.assign({ reason: '论功' }, input));
    const ycw = '袁崇焕（明·蓟辽督师）〔c-ycw〕';
    eq(go({ who: '努尔哈赤', kind: '封爵', title: '龙虎将军', hereditary: '世袭' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，封爵不落']);
    eq(go({ who: '袁崇焕', kind: '封爵', title: ' ', hereditary: '世袭' }), [false, false, '封爵要写 title：哪个爵（爵名，20 字以内）。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '封爵', title: '宁远'.repeat(11), hereditary: '世袭' }), [false, false, '爵名写名字（20 字以内），前因后果写进缘由。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '封爵', title: '太子太保' }), [false, false, '封爵要写 hereditary：世袭还是不世袭。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '封爵', title: '宁远伯', hereditary: '世袭' }), [true, false, ycw + '已有「宁远伯」，没有改动']);
    eq(go({ who: '袁崇焕', kind: '夺爵', title: '太子太保' }), [false, false, ycw + '没有「太子太保」这个爵（身上的爵：宁远伯（世袭））。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '晋爵', title: '宁远侯' }), [false, false, '晋爵要写 was：原来那个爵（晋了以后去掉它）。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '晋爵', was: '宁远子', title: '宁远侯' }), [false, false, ycw + '没有「宁远子」这个爵（身上的爵：宁远伯（世袭））。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '晋爵', was: '宁远伯', title: '宁远伯' }), [false, false, '晋前晋后都是「宁远伯」，这笔不落']);
    eq(go({ who: 'c-wz1', kind: '夺爵', title: '宁远伯' }), [false, false, '王忠（明·知县）〔c-wz1〕没有「宁远伯」这个爵（身上没有爵）。这笔不落']);
    eq(go({ who: '何某', kind: '封爵', title: '义士', hereditary: '不世袭' }), [false, false, '何某（无所属）〔c-hm〕无所属，封爵要写 by：哪一方封的。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '封爵', title: '太子太保', hereditary: '不世袭', by: '大顺' }), [false, false, '未找到势力「大顺」；各势力里没有相近的名字。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '夺爵', title: '宁远伯', hereditary: '世袭' }), [false, false, '夺爵不写 hereditary（hereditary 是封爵、晋爵写的），这笔不落']);
    eq(go({ who: '袁崇焕', kind: '封爵', title: '太子太保', hereditary: '不世袭', from: '努尔哈赤' }), [false, false, '封爵不写 from（from 是袭爵写的），这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '轻']]), title: '宁远伯' }), [false, false, '心性不写 title（title 是封爵、夺爵、晋爵、袭爵写的），这笔不落']);
    person(c, 'c-ycw').titles.push(title('宁远侯', true, '明'));
    const two = snap(c);
    eq(go({ who: '袁崇焕', kind: '晋爵', was: '宁远伯', title: '宁远侯' }), [false, false, ycw + '已有「宁远侯」（身上的爵：宁远伯（世袭）、宁远侯（世袭）），晋爵不落；要去掉「宁远伯」写夺爵']);
    need(snap(c) === two, '不落的世界不动');
    person(c, 'c-ycw').titles.pop();
    need(snap(c) === before, '不落的、没有改动的世界不动');
  });

  await test('袭爵不落的：没写出处、认不出、出处是自己、出处在世、出处没有那个爵、那个爵已有人从同一人袭了（死时自动袭的也算）；已有的没有改动；不世袭的照集权定，集权不低于一半落账不收', async () => {
    const c = load();
    person(c, 'c-nhc').titles = [title('龙虎将军', true, '明'), title('建州都督', false, '明')];
    person(c, 'c-wzy').titles = [title('肃宁伯', true, '明')];
    const d = direct(c);
    const before = snap(c);
    const go = (input) => d.said(Object.assign({ kind: '袭爵', reason: '父死子继' }, input));
    eq(go({ who: '皇太极', title: '龙虎将军' }), [false, false, '袭爵要写 from：袭谁的爵（已殁的那人，编号或全名）。这笔不落']);
    eq(go({ who: '皇太极', from: '舒尔哈齐', title: '龙虎将军' }), [false, false, '未找到「舒尔哈齐」；名册里没有相近的名字。这笔不落']);
    eq(go({ who: '皇太极', from: '皇太极', title: '龙虎将军' }), [false, false, '袭爵的出处写的是皇太极（后金·大汗）〔c-htj〕本人，这笔不落']);
    eq(go({ who: '皇太极', from: '袁崇焕', title: '龙虎将军' }), [false, false, '袁崇焕（明·蓟辽督师）〔c-ycw〕在世：袭爵袭的是已殁的人的爵；生前让爵的写夺爵、封爵。这笔不落']);
    eq(go({ who: '皇太极', from: '努尔哈赤', title: '天命汗' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕身上没有「天命汗」（身上的爵：龙虎将军（世袭）、建州都督（不世袭））。这笔不落']);
    need(snap(c) === before, '不落的世界不动');
    // 不世袭的：集权不低于一半（没记的照一半算）落账不收；集权不到一半照袭
    eq(go({ who: '皇太极', from: '努尔哈赤', title: '建州都督' }), [false, false, '落账没收，整笔没落：爵位没落下（这个爵不世袭（集权不低于一半，流爵收回））']);
    need(snap(c) === before, '落账不收的世界不动');
    c.GM.eraState = { centralControl: 0.3 };
    eq(go({ who: '皇太极', from: '努尔哈赤', title: '建州都督' })[2].split('。身上')[0], '皇太极（后金·大汗）〔c-htj〕·袭努尔哈赤的建州都督（不世袭）');
    // 死时照家里定的继承人自动袭了的（记「某某(继承)」），别人再袭不落；已有的没有改动
    person(c, 'c-wz1').titles = [{ name: '龙虎将军', level: 3, hereditary: true, grantedTurn: 4, grantedBy: '努尔哈赤(继承)', privileges: [], _suppressed: [] }];
    eq(go({ who: '皇太极', from: '努尔哈赤', title: '龙虎将军' }), [false, false, '「龙虎将军」已由王忠（明·知县）〔c-wz1〕从努尔哈赤那里袭了（一个爵一人袭），这笔不落']);
    eq(go({ who: 'c-wz1', from: '努尔哈赤', title: '龙虎将军' }), [true, false, '王忠（明·知县）〔c-wz1〕已有「龙虎将军」，没有改动']);
    // 诈死的人身上的爵：明面上已殁，照袭
    eq(go({ who: '赵五', from: '魏忠贤', title: '肃宁伯' })[2].split('。身上')[0], '赵五（明）·袭魏忠贤的肃宁伯（世袭）');
  });

  await test('功名经写口落账：授出身照阶梯升、原有的荣衔照留，加衔改清浊；记功进近期功绩，记过照失职表减功名；同名而各有编号的照编号落，各方的人一样落；看现值不给没记出身的人补记；账簿、现值跟着变', async () => {
    const c = load();
    person(c, 'c-wz1').learning = '举人（解元）';
    Object.assign(person(c, 'c-ycw'), { learning: '进士', resources: { virtueMerit: 3000 } });
    const d = direct(c);
    eq(d.now('merit:c-wz1'), '王忠（明·知县）〔c-wz1〕功名：出身 科举·举人（解元）·正途·中流·仕至正四品；功名 未记');
    eq(d.said({ who: 'c-wz1', kind: '授出身', via: '特赐', reason: '以守城功特赐进士出身' }),
      [true, true, '王忠（明·知县）〔c-wz1〕·由特赐授进士：出身 科举·举人（解元）·正途·中流·仕至正四品 → 科举·进士（解元）·正途·中流·仕至正一品。原有的荣衔解元照留。\n记在 m1「甲」下。']);
    const g = person(c, 'c-wz1').resources.gongming;
    eq([g.path, g.tier, g.honors, g.ceiling], ['keju', '进士', ['解元'], 1]);
    // 后金的那位王忠：照编号落到他身上，明的那位原样
    eq(d.said({ who: 'c-wz2', kind: '授出身', via: '军功', reason: '攻克大凌河有功' }),
      [true, true, '王忠（后金·牛录额真）〔c-wz2〕·由军功授武举：出身 科举·生员·正途·中流·仕至正七品（推定） → 军功·武举·正途·武班·仕至正三品。\n记在 m1「甲」下。']);
    eq(d.said({ who: 'c-wz2', kind: '记功', degree: '中', reason: '破喀尔喀' }),
      [true, true, '王忠（后金·牛录额真）〔c-wz2〕·记功（中）：近期功绩 0 → 5，往后按月化进功名（功名现 0（未识））。\n记在 m1「甲」下。']);
    eq(d.said({ who: 'c-wz1', kind: '记功', degree: '轻', reason: '守城' }),
      [true, true, '王忠（明·知县）〔c-wz1〕·记功（轻）：近期功绩 0 → 2，往后按月化进功名（功名现 0（未识））。\n记在 m1「甲」下。']);
    eq([person(c, 'c-wz1').resources.gongming.tier, person(c, 'c-wz1')._recentAchievements, person(c, 'c-wz2').resources.gongming.tier, person(c, 'c-wz2')._recentAchievements],
      ['进士', 2, '武举', 5]);
    eq(d.said({ who: '袁崇焕', kind: '加衔', honor: '庶吉士', reason: '馆选' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·加衔「庶吉士」：出身 科举·进士·正途·中流·仕至正一品 → 科举·进士（庶吉士）·正途·清流·仕至正一品。\n记在 m1「甲」下。']);
    eq(d.said({ who: '袁崇焕', kind: '记功', degree: '重', reason: '宁远大捷' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·记功（重）：近期功绩 0 → 10，往后按月化进功名（功名现 3000（清誉））。\n记在 m1「甲」下。']);
    eq(d.said({ who: '袁崇焕', kind: '记过', fault: '丧师', reason: '大凌河之败' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·记过（丧师，失职表 -1000）：功名 3000（清誉） → 2000（有闻）。\n记在 m1「甲」下。']);
    const y = person(c, 'c-ycw');
    eq([y._recentAchievements, y.resources.virtueMerit, y.resources.gongming.liupin], [10, 2000, 'qing']);
    eq(d.now('merit:c-ycw'), '袁崇焕（明·蓟辽督师）〔c-ycw〕功名：出身 科举·进士（庶吉士）·正途·清流·仕至正一品；功名 2000（有闻）；近期功绩 10');
    // 每写一笔之前把名册上的人的功名都看了一遍：没记出身的照旧没记（现值照副本推，不补记）
    need(c.GM.chars.find((ch) => ch.name === '赵五').resources === undefined, '看功名不给没记出身的人补记出身');
    eq(plain(d.w.book.of('m1')).map((e) => [e.who.id, e.kind, e.from, e.to, e.row]), [
      ['c-wz1', '授出身', { gongming: '科举·举人（解元）·正途·中流·仕至正四品' }, { gongming: '科举·进士（解元）·正途·中流·仕至正一品' },
        { name: '王忠', reason: '以守城功特赐进士出身', characterId: 'c-wz1', action: 'enci', tier: '进士' }],
      ['c-wz2', '授出身', { gongming: '科举·生员·正途·中流·仕至正七品（推定）' }, { gongming: '军功·武举·正途·武班·仕至正三品' },
        { name: '王忠', reason: '攻克大凌河有功', characterId: 'c-wz2', action: 'junggong', tier: '武举' }],
      ['c-wz2', '记功', { merit: null, buffer: null }, { merit: 0, buffer: 5 },
        { name: '王忠', reason: '破喀尔喀', characterId: 'c-wz2', kind: 'achievement', amount: 5, eventId: 'referee:5:m1:x3' }],
      ['c-wz1', '记功', { merit: null, buffer: null }, { merit: 0, buffer: 2 },
        { name: '王忠', reason: '守城', characterId: 'c-wz1', kind: 'achievement', amount: 2, eventId: 'referee:5:m1:x4' }],
      ['c-ycw', '加衔', { gongming: '科举·进士·正途·中流·仕至正一品' }, { gongming: '科举·进士（庶吉士）·正途·清流·仕至正一品' },
        { name: '袁崇焕', reason: '馆选', characterId: 'c-ycw', action: 'honor', honor: '庶吉士' }],
      ['c-ycw', '记功', { merit: 3000, buffer: null }, { merit: 3000, buffer: 10 },
        { name: '袁崇焕', reason: '宁远大捷', characterId: 'c-ycw', kind: 'achievement', amount: 10, eventId: 'referee:5:m1:x6' }],
      ['c-ycw', '记过', { merit: 3000, buffer: 10 }, { merit: 2000, buffer: 10 },
        { name: '袁崇焕', reason: '大凌河之败', characterId: 'c-ycw', kind: 'failure', failureType: 'military_rout' }]]);
  });

  await test('功名玩家所扮的人照落（出身是别人授的、功过是别人评的；过回合的回写照旧不改他）；记过到 0 为止、记功到近期功绩的上限为止，已到的没有改动；同件同向先不落，写明另一笔的同缘由同轻重照落', async () => {
    const c = load();
    person(c, 'c-zyj').resources = { virtueMerit: 100 };
    const d = direct(c);
    // 过回合的回写（落法同一条）照旧不改玩家所扮的人
    eq(c.TM.Endturn.AI.apply.landMeritChange({ name: '朱由检', kind: 'achievement', amount: 5, reason: '亲征' }), '玩家所扮的人，过回合不改');
    eq(c.TM.Endturn.AI.apply.landGongmingGrant({ name: '朱由检', action: 'enci', reason: '特赐' }), '玩家所扮的人，过回合不改');
    eq(d.said({ who: '朱由检', kind: '记功', degree: '轻', reason: '平定内乱' }),
      [true, true, '朱由检（明·皇帝）〔c-zyj〕·记功（轻）：近期功绩 0 → 2，往后按月化进功名（功名现 100（未识））。\n记在 m1「甲」下。']);
    eq(d.said({ who: '朱由检', kind: '记过', fault: '办砸', reason: '用人失当' }),
      [true, true, '朱由检（明·皇帝）〔c-zyj〕·记过（办砸，失职表 -60）：功名 100（未识） → 40（未识）。\n记在 m1「甲」下。']);
    const before = snap(c);
    eq(d.said({ who: '朱由检', kind: '记过', fault: '冤案', reason: '冤杀大臣' }),
      [false, false, '疑似重复，这笔先不落：m1 下已落过同一样、同一方向的——x2 person：朱由检记过（办砸）。是同一笔就不用再写；真是另一笔，在 again 写明缘由再调']);
    need(snap(c) === before, '先不落的世界不动');
    eq(d.said({ who: '朱由检', kind: '记过', fault: '冤案', reason: '冤杀大臣', again: '又一桩' }),
      [true, true, '朱由检（明·皇帝）〔c-zyj〕·记过（冤案，失职表 -300）：功名 40（未识） → 0（未识），到 0 为止。\n记在 m1「甲」下。']);
    const zero = snap(c);
    eq(d.said({ who: '朱由检', kind: '记过', fault: '冤案', reason: '再冤杀', again: '又一桩' }), [true, false, '朱由检（明·皇帝）〔c-zyj〕功名已是 0，记过没有改动（到 0 为止）']);
    need(snap(c) === zero, '没有改动的世界不动（不记一笔减了没减的账）');
    // 同一人、同缘由、同轻重的另一笔：落账照这笔的出处号收，不当成同一笔
    eq(d.said({ who: '袁崇焕', kind: '记功', degree: '中', reason: '宁远大捷' })[1], true);
    eq(d.said({ who: '袁崇焕', kind: '记功', degree: '中', reason: '宁远大捷' })[0], false);
    eq(d.said({ who: '袁崇焕', kind: '记功', degree: '中', reason: '宁远大捷', again: '又守住了锦州' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·记功（中）：近期功绩 5 → 10，往后按月化进功名（功名现 0（未识））。\n记在 m1「甲」下。']);
    // 近期功绩有上限（人物经济那本防滚雪球）：到上限为止；已满的再记，落账照收、一分不涨——写口不落
    person(c, 'c-ycw')._recentAchievements = 35;
    eq(d.said({ who: '袁崇焕', kind: '记功', degree: '重', reason: '复锦州', again: '又一功' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·记功（重）：近期功绩 35 → 40（到上限为止），往后按月化进功名（功名现 0（未识））。\n记在 m1「甲」下。']);
    const full = snap(c);
    eq(d.said({ who: '袁崇焕', kind: '记功', degree: '轻', reason: '筑城', again: '又一功' }),
      [true, false, '袁崇焕（明·蓟辽督师）〔c-ycw〕近期功绩已是 40（上限），记功没有改动（往后按月化进功名，化掉一些再记）']);
    need(snap(c) === full, '已满的世界不动');
  });

  await test('功名先看「功名」那类：只看过他的「人」就写记过，写前闸先不落，回执给功名的现值；照现值再写一次就落', async () => {
    const c = load();
    person(c, 'c-ycw').resources = { virtueMerit: 3000 };
    const d = direct(c, true);
    d.now('char:c-ycw');
    const go = { who: '袁崇焕', kind: '记过', fault: '败绩', reason: '大凌河之败' };
    eq(d.said(go), [false, false, '写前先看，这笔先不落。现值：袁崇焕（明·蓟辽督师）〔c-ycw〕功名：出身 科举·进士·正途·中流·仕至正一品（推定）；功名 3000（清誉）（这次对话里你还没看过）。照现值再写一次就落']);
    eq(person(c, 'c-ycw').resources.virtueMerit, 3000);
    eq(d.said(go), [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·记过（败绩，失职表 -600）：功名 3000（清誉） → 2400（清誉）。\n记在 m1「甲」下。']);
  });

  await test('功名不落的：授出身没写路、等第不在那条路上、出身只升不降；加衔没写或不在那几种；记功没写多大、记过没写哪种过；已殁；写了别种的参数；几本没装上；出身那本出错照实说；已是那个出身、已有那个荣衔、功名已是 0 的没有改动；世界原样', async () => {
    const c = load();
    Object.assign(person(c, 'c-ycw'), { learning: '进士（翰林）', resources: { virtueMerit: 3000 } });
    person(c, 'c-wz1').resources = { virtueMerit: 0 };
    const d = direct(c);
    const before = snap(c);
    const go = (input) => d.said(Object.assign({ reason: '论功' }, input));
    const ycw = '袁崇焕（明·蓟辽督师）〔c-ycw〕';
    eq(go({ who: '袁崇焕', kind: '授出身' }), [false, false, '授出身要写 via：由哪条路（门荫、纳赀、军功、吏进、特赐之一）。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '授出身', via: '军功', tier: '进士' }), [false, false, '军功授的等第写武进士、武举之一（不写是武举），这笔不落']);
    eq(go({ who: '袁崇焕', kind: '授出身', via: '门荫' }),
      [false, false, ycw + '出身是科举·进士（翰林）·正途·清流·仕至正一品，门荫授荫生不比它高：出身只升不降（革去功名还没有写法）。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '授出身', via: '特赐' }), [true, false, ycw + '出身已是科举·进士（翰林）·正途·清流·仕至正一品，没有改动']);
    eq(go({ who: '袁崇焕', kind: '加衔' }), [false, false, '加衔要写 honor：庶吉士、翰林、科道之一（状元、榜眼这些科名归科举，不在这里加）。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '加衔', honor: '大学士' })[2], '加衔要写 honor：庶吉士、翰林、科道之一（状元、榜眼这些科名归科举，不在这里加）。这笔不落');
    eq(go({ who: '袁崇焕', kind: '加衔', honor: '翰林' }), [true, false, ycw + '已有荣衔「翰林」（出身 科举·进士（翰林）·正途·清流·仕至正一品），没有改动']);
    eq(go({ who: '袁崇焕', kind: '记功' }), [false, false, '记功要写 degree：功有多大（轻、中、重、极之一，折成近期功绩 2、5、10、18）。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '记过' }),
      [false, false, '记过要写 fault：哪种过（办砸、地方失政、救灾不力、改革失败、冤案、贻误军机、败绩、丧师、贪腐案发之一，减多少照失职表）。这笔不落']);
    eq(go({ who: 'c-wz1', kind: '记过', fault: '办砸' }), [true, false, '王忠（明·知县）〔c-wz1〕功名已是 0，记过没有改动（到 0 为止）']);
    eq(go({ who: '努尔哈赤', kind: '记功', degree: '轻' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，记功不落']);
    eq(go({ who: '袁崇焕', kind: '记功', degree: '轻', fault: '办砸' }), [false, false, '记功不写 fault（fault 是记过写的），这笔不落']);
    eq(go({ who: '袁崇焕', kind: '授出身', via: '特赐', honor: '翰林' }), [false, false, '授出身不写 honor（honor 是加衔写的），这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '轻']]), degree: '轻' }), [false, false, '心性不写 degree（degree 是记功、进展写的），这笔不落']);
    const GG = c.TMGongming, E = c.CharEconEngine, T = c.TMPromotion;
    c.TMGongming = undefined;
    eq(go({ who: '袁崇焕', kind: '加衔', honor: '科道' }), [false, false, '出身那本没装上，加衔不落']);
    c.TMGongming = GG; c.CharEconEngine = undefined;
    eq(go({ who: '袁崇焕', kind: '记功', degree: '轻' }), [false, false, '人物经济那本没装上，记功不落']);
    c.CharEconEngine = E; c.TMPromotion = undefined;
    eq(go({ who: '袁崇焕', kind: '记过', fault: '办砸' }), [false, false, '人物经济那本、升迁那本没装上，记过不落']);
    c.TMPromotion = T;
    need(snap(c) === before, '不落的、没有改动的世界不动');
    // 出身那本出错：照实说没落（回写那段原先一声不响），一次原子写整笔退回
    const grant = GG.grantPreset;
    GG.grantPreset = () => { throw new Error('阶梯坏了'); };
    eq(go({ who: 'c-wz2', kind: '授出身', via: '特赐' }), [false, false, '落账没收，整笔没落：出身没落下（出身那本出错：阶梯坏了）']);
    GG.grantPreset = grant;
    need(snap(c) === before, '落账没收的世界不动');
  });

  // 目标的夹具：袁崇焕一个目标；明的王忠只记一句（旧档）；后金的王忠没记；皇太极两个目标同号（旧档的毛病，同天启剧本的魏忠贤）
  const goals = (c) => {
    Object.assign(person(c, 'c-ycw'), { personalGoals: [{ id: 'goal_1', type: 'protect', longTerm: '守住关宁', shortTerm: '修宁远城', progress: 40, priority: 8 }], personalGoal: '守住关宁' });
    person(c, 'c-wz1').personalGoal = '升任知府';
    Object.assign(person(c, 'c-htj'), { personalGoals: [{ id: 'goal_1', type: 'power', longTerm: '入主中原', shortTerm: '', progress: 20, priority: 9 },
      { id: 'goal_1', type: 'protect', longTerm: '整合八旗', shortTerm: '收服蒙古诸部', progress: 50, priority: 7 }], personalGoal: '入主中原' });
    const eb = [], memo = [];
    c.addEB = (k, t) => { eb.push([k, t]); };
    c.NpcMemorySystem = { remember: (who, what) => { memo.push([who, what]); } };
    return { eb, memo };
  };

  await test('目标经写口落账：立志编号照回合和回执号起；旧档只记一句的先记成目标 goal_0、不抹；进展照轻重折、近步要紧照写；同号的照长志原话认；遂志、弃志去掉那一个、记大事记，不记记忆；同名而各有编号的照编号落；账簿、现值跟着变', async () => {
    const c = load();
    const { eb, memo } = goals(c);
    const d = direct(c);
    const ycw = '袁崇焕（明·蓟辽督师）〔c-ycw〕', wz = '王忠（明·知县）〔c-wz1〕', htj = '皇太极（后金·大汗）〔c-htj〕';
    eq(d.now('goal:c-ycw'), ycw + '目标：〔goal_1〕守护「守住关宁」，近步「修宁远城」，进展 40，要紧 8');
    eq(d.now('goal:c-wz1'), wz + '目标：〔goal_0〕「升任知府」（旧档只记了这一句：没分类，没记近步、进展、要紧）');
    eq(d.now('goal:c-wz2'), '王忠（后金·牛录额真）〔c-wz2〕目标：未记');
    eq(d.said({ who: '袁崇焕', kind: '立志', aim: '收复辽东', sort: '其他', step: '整训关宁铁骑', priority: 9, reason: '宁远大捷后志在恢复' }),
      [true, true, ycw + '·立志〔goal_5_x1〕其他「收复辽东」，近步「整训关宁铁骑」，进展 0，要紧 9。现有目标 2 个（至多 3 个）。\n记在 m1「甲」下。']);
    eq(plain(person(c, 'c-ycw').personalGoals[1]), { id: 'goal_5_x1', type: 'custom', longTerm: '收复辽东', shortTerm: '整训关宁铁骑', progress: 0, priority: 9, context: '', createdTurn: 5, dynamic: true });
    eq(person(c, 'c-ycw').personalGoal, '守住关宁');
    // 明的王忠只记一句：那一句先记成目标 goal_0 照留；后金的王忠原样
    eq(d.said({ who: 'c-wz1', kind: '立志', aim: '保境安民', sort: '守护', reason: '流寇将至' }),
      [true, true, wz + '·立志〔goal_5_x2〕守护「保境安民」，进展 0，要紧 5。旧档只记的那一句照留，记成了目标〔goal_0〕。现有目标 2 个（至多 3 个）。\n记在 m1「甲」下。']);
    eq(plain(person(c, 'c-wz1').personalGoals).map((g) => [g.id, g.type, g.longTerm, g.progress, g.priority]), [['goal_0', 'custom', '升任知府', 0, 5], ['goal_5_x2', 'protect', '保境安民', 0, 5]]);
    eq(person(c, 'c-wz1').personalGoal, '升任知府');
    need(person(c, 'c-wz2').personalGoals === undefined && person(c, 'c-wz2').personalGoal === undefined, '后金的王忠原样');
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_1', way: '进', degree: '重', step: '筑锦州', priority: 9, reason: '宁远城成' }),
      [true, true, ycw + '·〔goal_1〕「守住关宁」：进展 40 → 50（进·重）；近步「修宁远城」→「筑锦州」；要紧 8 → 9。\n记在 m1「甲」下。']);
    // 同号的两个：照长志原话认，落到那一个上
    eq(d.said({ who: '皇太极', kind: '进展', goal: 'goal_1', way: '进', degree: '轻', reason: '收服察哈尔' }),
      [false, false, htj + '的目标里编号「goal_1」有 2 个（旧档的毛病），写长志原话。现有：〔goal_1〕权位「入主中原」，进展 20，要紧 9；〔goal_1〕守护「整合八旗」，近步「收服蒙古诸部」，进展 50，要紧 7。这笔不落']);
    eq(d.said({ who: '皇太极', kind: '进展', goal: '整合八旗', way: '进', degree: '轻', reason: '收服察哈尔' }),
      [true, true, htj + '·〔goal_1〕「整合八旗」：进展 50 → 52（进·轻）。\n记在 m1「甲」下。']);
    eq(plain(person(c, 'c-htj').personalGoals).map((g) => [g.longTerm, g.progress]), [['入主中原', 20], ['整合八旗', 52]]);
    // 遂志、弃志：去掉那一个，记大事记；记忆不记
    eq(d.said({ who: 'c-wz1', kind: '遂志', goal: '升任知府', reason: '擢升开封知府' }),
      [true, true, wz + '·遂志〔goal_0〕「升任知府」：去掉了，记了一条大事记（他自己的记忆裁判不写）。现有目标 1 个（至多 3 个）。\n记在 m1「甲」下。']);
    eq([plain(person(c, 'c-wz1').personalGoals).map((g) => g.id), person(c, 'c-wz1').personalGoal], [['goal_5_x2'], '保境安民']);
    eq(d.said({ who: '袁崇焕', kind: '弃志', goal: 'goal_5_x1', reason: '朝议主守，恢复之议作罢' }),
      [true, true, ycw + '·弃志〔goal_5_x1〕「收复辽东」：去掉了，记了一条大事记。现有目标 1 个（至多 3 个）。\n记在 m1「甲」下。']);
    eq(eb, [['目标', '王忠达成：升任知府'], ['目标', '袁崇焕放弃：收复辽东']]);
    // 只记一句的旧档直接写进展：那一句先记成目标再改，照留
    c.GM.chars.find((ch) => ch.name === '赵五').personalGoal = '回乡奉母';
    eq(d.said({ who: '赵五', kind: '进展', goal: 'goal_0', way: '进', degree: '轻', step: '请假', reason: '母病' }),
      [true, true, '赵五（明）·〔goal_0〕「回乡奉母」（旧档只记的那一句，先记成了目标）：进展 0 → 2（进·轻）；近步「未记」→「请假」。\n记在 m1「甲」下。']);
    const zw = c.GM.chars.find((ch) => ch.name === '赵五');
    eq([plain(zw.personalGoals), zw.personalGoal], [[{ id: 'goal_0', type: 'custom', longTerm: '回乡奉母', shortTerm: '请假', progress: 2, priority: 5, context: '', dynamic: false }], '回乡奉母']);
    // 后金的王忠：照编号落到他身上，明的那位原样
    eq(d.said({ who: 'c-wz2', kind: '立志', aim: '升甲喇章京', sort: '权位', reason: '大凌河有功' })[2].split('。')[0], '王忠（后金·牛录额真）〔c-wz2〕·立志〔goal_5_x9〕权位「升甲喇章京」，进展 0，要紧 5');
    eq([plain(person(c, 'c-wz2').personalGoals).map((g) => g.longTerm), plain(person(c, 'c-wz1').personalGoals).map((g) => g.longTerm)], [['升甲喇章京'], ['保境安民']]);
    eq(memo, []);
    eq(d.now('goal:c-ycw'), ycw + '目标：〔goal_1〕守护「守住关宁」，近步「筑锦州」，进展 50，要紧 9');
    eq(plain(d.w.book.of('m1')).map((e) => [e.who.id, e.kind, e.goal, e.from, e.to, e.row]), [
      ['c-ycw', '立志', { id: 'goal_5_x1', aim: '收复辽东' }, null, { sort: '其他', step: '整训关宁铁骑', priority: 9, progress: 0 },
        { name: '袁崇焕', action: 'add', reason: '宁远大捷后志在恢复', characterId: 'c-ycw', goalId: 'goal_5_x1', type: 'custom', longTerm: '收复辽东', priority: 9, shortTerm: '整训关宁铁骑' }],
      ['c-wz1', '立志', { id: 'goal_5_x2', aim: '保境安民' }, null, { sort: '守护', step: '', priority: 5, progress: 0 },
        { name: '王忠', action: 'add', reason: '流寇将至', characterId: 'c-wz1', goalId: 'goal_5_x2', type: 'protect', longTerm: '保境安民', priority: 5 }],
      ['c-ycw', '进展', { id: 'goal_1', aim: '守住关宁' }, { progress: 40, step: '修宁远城', priority: 8 }, { progress: 50, step: '筑锦州', priority: 9 },
        { name: '袁崇焕', action: 'update', reason: '宁远城成', characterId: 'c-ycw', goalId: 'goal_1', goalText: '守住关宁', progress: 50, shortTerm: '筑锦州', priority: 9 }],
      ['c-htj', '进展', { id: 'goal_1', aim: '整合八旗' }, { progress: 50, step: '收服蒙古诸部', priority: 7 }, { progress: 52, step: '收服蒙古诸部', priority: 7 },
        { name: '皇太极', action: 'update', reason: '收服察哈尔', characterId: 'c-htj', goalId: 'goal_1', goalText: '整合八旗', progress: 52 }],
      ['c-wz1', '遂志', { id: 'goal_0', aim: '升任知府' }, { progress: 0, step: '', priority: 5 }, null,
        { name: '王忠', action: 'complete', reason: '擢升开封知府', characterId: 'c-wz1', goalId: 'goal_0', goalText: '升任知府' }],
      ['c-ycw', '弃志', { id: 'goal_5_x1', aim: '收复辽东' }, { progress: 0, step: '整训关宁铁骑', priority: 9 }, null,
        { name: '袁崇焕', action: 'abandon', reason: '朝议主守，恢复之议作罢', characterId: 'c-ycw', goalId: 'goal_5_x1', goalText: '收复辽东' }],
      [null, '进展', { id: 'goal_0', aim: '回乡奉母' }, { progress: 0, step: '', priority: 5 }, { progress: 2, step: '请假', priority: 5 },
        { name: '赵五', action: 'update', reason: '母病', goalId: 'goal_0', goalText: '回乡奉母', progress: 2, shortTerm: '请假' }],
      ['c-wz2', '立志', { id: 'goal_5_x9', aim: '升甲喇章京' }, null, { sort: '权位', step: '', priority: 5, progress: 0 },
        { name: '王忠', action: 'add', reason: '大凌河有功', characterId: 'c-wz2', goalId: 'goal_5_x9', type: 'power', longTerm: '升甲喇章京', priority: 5 }]]);
    // 过回合的回写（落法同一条）成了照旧记一条记忆
    eq(c.TM.Endturn.AI.apply.landGoalUpdate({ name: '袁崇焕', action: 'complete', goalId: 'goal_1' }), true);
    eq(memo, [['袁崇焕', '达成目标：守住关宁']]);
  });

  await test('目标：玩家所扮的人不落（写口、落账那条路都拦）；满三个的不立（不截）；已有的长志没有改动；进展到 0、100 为止，已到的、没变的没有改动；同件同向先不落，写明另一笔才落', async () => {
    const c = load();
    goals(c);
    person(c, 'c-zyj').personalGoals = [{ id: 'goal_1', type: 'protect', longTerm: '中兴大明', shortTerm: '', progress: 10, priority: 10 }];
    const d = direct(c);
    const ycw = '袁崇焕（明·蓟辽督师）〔c-ycw〕', zyj = '朱由检（明·皇帝）〔c-zyj〕';
    const before = snap(c);
    eq(d.said({ who: '朱由检', kind: '立志', aim: '诛除阉党', sort: '权位', reason: '即位' }), [false, false, zyj + '是玩家所扮的人，目标由玩家自己定，这笔不落']);
    eq(d.said({ who: '朱由检', kind: '进展', goal: 'goal_1', way: '进', degree: '轻', reason: '即位' }), [false, false, zyj + '是玩家所扮的人，目标由玩家自己定，这笔不落']);
    eq(c.TM.Endturn.AI.apply.landGoalUpdate({ name: '朱由检', characterId: 'c-zyj', action: 'add', goalId: 'g-x', longTerm: '诛除阉党' }, { referee: true }), '玩家所扮的人，目标由他自己定');
    need(snap(c) === before, '玩家所扮的人的目标不动');
    eq(d.said({ who: '袁崇焕', kind: '立志', aim: '守住关宁', sort: '守护', reason: '再申' }),
      [true, false, ycw + '已有这个目标〔goal_1〕守护「守住关宁」，近步「修宁远城」，进展 40，要紧 8，没有改动']);
    eq(d.said({ who: '袁崇焕', kind: '立志', aim: '恢复全辽', sort: '其他', reason: '大捷' })[1], true);
    eq(d.said({ who: '袁崇焕', kind: '立志', aim: '保全身家', sort: '守护', priority: 3, reason: '朝议汹汹' })[1], true);
    const three = snap(c);
    eq(d.said({ who: '袁崇焕', kind: '立志', aim: '入阁', sort: '权位', reason: '圣眷' }),
      [false, false, ycw + '已有 3 个目标（至多 3 个），先写遂志或弃志去掉一个再立。现有：〔goal_1〕守护「守住关宁」，近步「修宁远城」，进展 40，要紧 8；' +
        '〔goal_5_x4〕其他「恢复全辽」，进展 0，要紧 5；〔goal_5_x5〕守护「保全身家」，进展 0，要紧 3。这笔不落']);
    eq(c.TM.Endturn.AI.apply.landGoalUpdate({ name: '袁崇焕', characterId: 'c-ycw', action: 'add', goalId: 'g-x', longTerm: '入阁' }, { referee: true }), '已有三个目标（至多三个）');
    need(snap(c) === three, '满三个的不立、不截');
    // 进展到 100 为止；已到 100 的再进没有改动（成了的写遂志）；退到 0 为止
    person(c, 'c-ycw').personalGoals[0].progress = 95;
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_1', way: '进', degree: '重', reason: '宁远城成' }),
      [true, true, ycw + '·〔goal_1〕「守住关宁」：进展 95 → 100（进·重，到 100 为止）。进展到了 100：成了的写遂志。\n记在 m1「甲」下。']);
    const full = snap(c);
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_1', way: '进', degree: '轻', reason: '又成', again: '又一功' }),
      [true, false, ycw + '的目标〔goal_1〕守护「守住关宁」，近步「修宁远城」，进展 100，要紧 8：进展已是 100，没有改动（成了的写遂志）']);
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_1', step: '修宁远城', priority: 8, reason: '照旧' }),
      [true, false, ycw + '的目标〔goal_1〕守护「守住关宁」，近步「修宁远城」，进展 100，要紧 8：近步已是「修宁远城」，要紧已是 8，没有改动']);
    need(snap(c) === full, '没有改动的世界不动');
    // 同件同向先不落：同一个目标同方向已落过一笔；写明另一笔才落；反向的不算重复；别的目标不算
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_5_x4', way: '进', degree: '中', reason: '收复锦州' })[1], true);
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_5_x4', way: '进', degree: '中', reason: '收复锦州' }),
      [false, false, '疑似重复，这笔先不落：m1 下已落过同一样、同一方向的——x10 person：袁崇焕「恢复全辽」进（中）。是同一笔就不用再写；真是另一笔，在 again 写明缘由再调']);
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_5_x5', way: '进', degree: '中', reason: '结好内廷' })[1], true);
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_5_x4', way: '进', degree: '中', reason: '收复大凌河', again: '又复一城' }),
      [true, true, ycw + '·〔goal_5_x4〕「恢复全辽」：进展 5 → 10（进·中）。\n记在 m1「甲」下。']);
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_5_x4', way: '退', degree: '极', priority: 4, reason: '大凌河复失' }),
      [true, true, ycw + '·〔goal_5_x4〕「恢复全辽」：进展 10 → 0（退·极，到 0 为止）；要紧 5 → 4。\n记在 m1「甲」下。']);
    // 近步照写；要紧没变的那一样另说没有改动
    eq(d.said({ who: '袁崇焕', kind: '进展', goal: 'goal_5_x5', step: '结好内廷', priority: 3, reason: '朝议汹汹' }),
      [true, true, ycw + '·〔goal_5_x5〕「保全身家」：近步「未记」→「结好内廷」。要紧已是 3，没有改动。\n记在 m1「甲」下。']);
  });

  await test('目标先看「目标」那类：只看过他的心性就写进展，写前闸先不落，回执给目标的现值；照现值再写一次就落', async () => {
    const c = load();
    goals(c);
    const d = direct(c, true);
    d.now('mind:c-ycw');
    const go = { who: '袁崇焕', kind: '进展', goal: 'goal_1', way: '进', degree: '中', reason: '宁远城成' };
    eq(d.said(go), [false, false, '写前先看，这笔先不落。现值：袁崇焕（明·蓟辽督师）〔c-ycw〕目标：〔goal_1〕守护「守住关宁」，近步「修宁远城」，进展 40，要紧 8（这次对话里你还没看过）。照现值再写一次就落']);
    eq(person(c, 'c-ycw').personalGoals[0].progress, 40);
    eq(d.said(go), [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·〔goal_1〕「守住关宁」：进展 40 → 45（进·中）。\n记在 m1「甲」下。']);
  });

  await test('目标不落的：立志没写长志、太长、没写哪类、要紧不对；进展、遂志、弃志没写哪个、认不出、两个一模一样；进展没写要改什么、往哪边、多少；已殁；写了别种的参数；落账没装上；世界原样', async () => {
    const c = load();
    goals(c);
    // 两个一模一样的目标；进展、要紧都没记（现值照读的地方的缺省写 0、5）
    person(c, 'c-wz2').personalGoals = [{ id: 'g1', type: 'power', longTerm: '升甲喇章京' }, { id: 'g1', type: 'power', longTerm: '升甲喇章京' }];
    const d = direct(c);
    const before = snap(c);
    const go = (input) => d.said(Object.assign({ reason: '这回合的遭遇' }, input));
    const ycw = '袁崇焕（明·蓟辽督师）〔c-ycw〕';
    eq(go({ who: '袁崇焕', kind: '立志', sort: '其他' }), [false, false, '立志要写 aim：长远要的是什么（一句话，40 字以内）。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '立志', aim: '辽'.repeat(41), sort: '其他' }), [false, false, '长志、近步各写一句话（40 字以内），前因后果写进缘由。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '立志', aim: '恢复全辽' }), [false, false, '立志要写 sort：哪类（权位、财货、复仇、守护、学问、信仰、其他之一）。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '立志', aim: '恢复全辽', sort: '征战' })[2], '立志要写 sort：哪类（权位、财货、复仇、守护、学问、信仰、其他之一）。这笔不落');
    eq(go({ who: '袁崇焕', kind: '立志', aim: '恢复全辽', sort: '其他', priority: 11 }), [false, false, '要紧写 1～10 的整数（不写是 5），这笔不落']);
    eq(go({ who: '袁崇焕', kind: '立志', aim: '恢复全辽', sort: '其他', priority: 2.5 })[2], '要紧写 1～10 的整数（不写是 5），这笔不落');
    const all = '现有：〔goal_1〕守护「守住关宁」，近步「修宁远城」，进展 40，要紧 8';
    eq(go({ who: '袁崇焕', kind: '遂志' }), [false, false, '遂志要写 goal：哪个目标（写编号；有同号的写长志原话）。' + all + '。这笔不落']);
    eq(go({ who: '袁崇焕', kind: '弃志', goal: 'goal_2' }), [false, false, ycw + '没有「goal_2」这个目标。' + all + '。这笔不落']);
    eq(go({ who: '赵五', kind: '遂志', goal: 'goal_1' }), [false, false, '赵五（明）没有「goal_1」这个目标。赵五（明）没有记着的目标。这笔不落']);
    eq(go({ who: 'c-wz2', kind: '弃志', goal: '升甲喇章京' }),
      [false, false, '王忠（后金·牛录额真）〔c-wz2〕有 2 个一模一样的目标〔g1〕权位「升甲喇章京」，进展 0，要紧 5（旧档的毛病），落账分不清是哪一个，这笔不落']);
    eq(go({ who: 'c-wz2', kind: '弃志', goal: 'g1' })[2], '王忠（后金·牛录额真）〔c-wz2〕有 2 个一模一样的目标〔g1〕权位「升甲喇章京」，进展 0，要紧 5（旧档的毛病），落账分不清是哪一个，这笔不落');
    eq(go({ who: '袁崇焕', kind: '进展', goal: 'goal_1' }), [false, false, '进展要写进退（way、degree）、近步（step）、要紧（priority）至少一样，这笔不落']);
    eq(go({ who: '袁崇焕', kind: '进展', goal: 'goal_1', degree: '轻' }), [false, false, '进展往哪边写 way：进或退，这笔不落']);
    eq(go({ who: '袁崇焕', kind: '进展', goal: 'goal_1', way: '进' }), [false, false, '写了进，要写进退多少 degree：轻、中、重、极之一（折成进展 2、5、10、18），这笔不落']);
    eq(go({ who: '袁崇焕', kind: '进展', goal: 'goal_1', step: '辽'.repeat(41) }), [false, false, '近步写一句话（40 字以内），这笔不落']);
    eq(go({ who: '袁崇焕', kind: '进展', goal: 'goal_1', priority: 0 }), [false, false, '要紧写 1～10 的整数，这笔不落']);
    eq(go({ who: '努尔哈赤', kind: '立志', aim: '七大恨', sort: '复仇' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，立志不落']);
    eq(go({ who: '袁崇焕', kind: '立志', aim: '恢复全辽', sort: '其他', goal: 'goal_1' }), [false, false, '立志不写 goal（goal 是进展、遂志、弃志写的），这笔不落']);
    eq(go({ who: '袁崇焕', kind: '遂志', goal: 'goal_1', way: '进' }), [false, false, '遂志不写 way（way 是进展写的），这笔不落']);
    eq(d.said({ who: '袁崇焕', items: mind([['忠诚', '升', '轻']]), aim: '恢复全辽' }), [false, false, '心性不写 aim（aim 是立志写的），这笔不落']);
    need(snap(c) === before, '不落的世界不动');
    const land = c.TM.Endturn.AI.apply.landGoalUpdate;
    delete c.TM.Endturn.AI.apply.landGoalUpdate;
    eq(go({ who: '袁崇焕', kind: '遂志', goal: 'goal_1' }), [false, false, '落账没收，整笔没落：目标落账没装上']);
    c.TM.Endturn.AI.apply.landGoalUpdate = land;
    need(snap(c) === before, '落账没收的世界不动');
  });

  await test('目标认运行态本人：同名 NPC 按编号能立，漏玩家标记且模板过时也不能改玩家；读取和落账都要拦', async () => {
    const c = load(), goal = { kind: '立志', aim: '晋升', sort: '权位' };
    c.GM.playerCharacterId = 'c-wz1';
    c.GM.playerInfo = c.P.playerInfo = { characterId: 'c-wz1', characterName: '王忠' };
    c.buildIndices();
    const d = direct(c);
    eq(d.said({ ...goal, who: '王忠' }).slice(0, 2), [false, false]);
    eq(d.said({ ...goal, who: 'c-wz2' }).slice(0, 2), [true, true]);
    eq(person(c, 'c-wz2').personalGoal, goal.aim);
    c.GM = plain(c.GM); c.buildIndices();
    delete person(c, 'c-wz1').isPlayer;
    c.P.playerInfo = { characterName: '朱由检' };
    const before = snap(c);
    eq(d.said({ ...goal, who: 'c-wz1' }).slice(0, 2), [false, false]);
    const row = { name: '王忠', characterId: 'c-wz1', action: 'add', longTerm: goal.aim, goalId: 'g1' };
    eq(c.TM.Endturn.AI.apply.landGoalUpdate(row, { referee: true }), '玩家所扮的人，目标由他自己定');
    need(snap(c) === before, '写前、落账都不能改本人');
  });

  await test('功过认旧档数值：字符串按数算，扣到零、涨到上限只记实数；回读后重复功绩不记第二次', async () => {
    const c = load(), d = direct(c), eb = [], who = 'c-ycw';
    c.addEB = (k, text) => eb.push(text);
    Object.assign(person(c, who), { resources: { virtueMerit: '100' }, _recentAchievements: '5' });
    const fault = { who, kind: '记过', fault: '办砸' }, award = { who, kind: '记功', degree: '重' };
    eq(d.said(fault).slice(0, 2), [true, true]);
    eq(d.said(award).slice(0, 2), [true, true]);
    c.GM = plain(c.GM); c.buildIndices();
    const ch = person(c, who);
    eq([ch.resources.virtueMerit, ch._recentAchievements], [40, 15]);
    const firstAward = plain(d.w.book.of('m1'))[1].row, saved = snap(c);
    need(c.TM.Endturn.AI.apply.landMeritChange(firstAward, { referee: true }) !== true && snap(c) === saved, '读档重放要认原出处');
    eq(d.said({ ...fault, again: '另案' }).slice(0, 2), [true, true]);
    eq([ch.resources.virtueMerit, ch._meritLog.at(-1).delta, c.GM._meritLedger.at(-1).delta], [0, -40, -40]);
    need(eb.at(-1).endsWith('失功名 40'), '大事记应记实扣');
    ch._recentAchievements = '35';
    eq(d.said({ ...award, again: '另功' }).slice(0, 2), [true, true]);
    eq([ch._recentAchievements, ch._achievementEvidence.at(-1).amount, ch._meritLog.at(-1).amount], [40, 5, 5]);
    const full = snap(c);
    eq(d.said({ ...award, again: '又一功' }).slice(0, 2), [true, false]);
    eq(d.said({ ...fault, again: '又一过' }).slice(0, 2), [true, false]);
    need(snap(c) === full && eb.length === 4, '到边界不再记一笔');
  });

  await test('满额新功：裁判不写，正式过回合留任期凭证但不虚增；面板显示事由、考课照认、跨回合重报不再加', async () => {
    const c = load(), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
    const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    c.SettlementPipeline = { register() {} }; c.turnsForDuration = () => 12;
    for (const f of ['tm-office-action-evidence.js', 'tm-endturn-helpers.js']) vm.runInContext(read(f), c, { filename: f });
    const ch = { name: '杜洪', id: 'county', alive: true, officialTitle: '知县', intelligence: 83, administration: 83, loyalty: 83, virtue: 83,
      wuchang: { ren: 83, yi: 83, li: 83, zhi: 83, xin: 83 }, resources: { virtueMerit: 230 }, _recentAchievements: 40 };
    const holder = { name: ch.name, characterId: ch.id, appointedTurn: 9, appointmentId: 'term9' };
    Object.assign(c.GM, { turn: 24, chars: [ch], officeTree: [{ id: 'dept', positions: [{ id: 'judge', actualHolders: [holder] }] }] });
    c.buildIndices();
    const events = [], d = direct(c), land = c.TM.Endturn.AI.apply.landMeritChange;
    c.addEB = (k, text) => { if (k === '功名') events.push(text); };
    const row = { name: ch.name, characterId: ch.id, kind: 'achievement', positionId: 'judge', amount: 10, eventId: 'water100', reason: '疏浚沟渠' };
    const before = snap(c);
    eq(d.said({ who: ch.id, kind: '记功', degree: '重' }).slice(0, 2), [true, false]);
    need(land(row, { referee: true }) !== true && snap(c) === before && !events.length, '裁判满额两道闸均不落');
    eq(land(row), true);
    const proof = ch._achievementEvidence[0], log = ch._meritLog[0];
    eq([proof.eventId, proof.appointmentId, proof.turn, proof.requestedAmount, proof.amount], [row.eventId, 'term9', 24, 10, 0]);
    eq([ch.resources.virtueMerit, ch._recentAchievements, log.delta, log.amount, c.GM._meritLedger[0].delta], [230, 40, 0, 0, 0]);
    need(events.length === 1 && events[0].includes('已满，未增加'), '大事记不报虚增');
    // 走人物图志的公开入口，面板和适配器用真代码，DOM 只接收渲染结果。
    const els = new Map();
    function byId(id) {
      if (!els.has(id)) els.set(id, { id, innerHTML: '', textContent: '', value: '', style: {}, classList: { add() {}, remove() {} },
        querySelector: (q) => byId(q.replace(/^#/, '')), querySelectorAll: () => [], focus() {}, appendChild() {}, remove() {} });
      return els.get(id);
    }
    c.document = { getElementById: byId, head: byId('head'), body: byId('body'), documentElement: byId('html'),
      querySelector: (q) => byId(q.replace(/^#/, '')), querySelectorAll: () => [], addEventListener() {}, createElement: (x) => byId('temp' + x) };
    Object.assign(c, { clearTimeout() {}, setTimeout: (fn) => { fn(); return 1; }, setInterval() {}, clearInterval() {}, localStorage: { getItem: () => null, setItem() {} } });
    vm.runInContext(read('tm-renwu-tuzhi.js'), c, { filename: 'tm-renwu-tuzhi.js' });
    c.TMZhiOpen(ch.name);
    const html = byId('tm-zhi-main').innerHTML;
    need(html.includes('>功绩</b>') && html.split(row.reason).length === 2 && !html.includes('+10'), '人物图志只显示一次功绩及缘由，不显示加十分');
    eq(c.TM.OfficeActionEvidence.tenureAchievements(c.GM, ch), 3);
    eq([c.runAnnualReview().excellent.length, ch.loyalty], [1, 88]);
    c.GM = plain(c.GM); c.GM.turn++; c.buildIndices();
    const later = person(c, ch.id);
    later._recentAchievements = 30;
    const saved = snap(c);
    need(land(row) !== true && snap(c) === saved && events.length === 1, '跨回合读档再报同一事件应整笔不动');
    eq([later._recentAchievements, later._achievementEvidence.length, later._achievementEvidence[0].turn], [30, 1, 24]);
  });

  await test('非法旧值不擅当 0、不记成功，不向存档或大事记写坏数', async () => {
    const c = load(), d = direct(c), events = [], who = 'c-ycw', ch = person(c, who);
    c.addEB = (...row) => events.push(row);
    for (const bad of [null, '', '  ', '未知', '1e999', [], false, -1, NaN, Infinity]) {
      ch.resources = { virtueMerit: bad }; ch._recentAchievements = bad;
      const before = snap(c);
      eq(d.said({ who, kind: '记过', fault: '办砸' }).slice(0, 2), [false, false]);
      eq(d.said({ who, kind: '记功', degree: '重' }).slice(0, 2), [false, false]);
      need(snap(c) === before && Object.is(ch.resources.virtueMerit, bad) && Object.is(ch._recentAchievements, bad), '失败必须不动原值');
    }
    need(events.length === 0 && d.w.book.of('m1').length === 0, '拒绝的功过都不记账');
  });

  await test('首次缺功名只在旧过回合保留原近账；已知值、共用底层和裁判不套用旧例', async () => {
    const c = load(), d = direct(c), who = 'c-ycw', ch = person(c, who), eb = [];
    c.addEB = (k, text) => eb.push(text);
    const land = c.TM.Endturn.AI.apply.landMeritChange;
    const row = { name: ch.name, characterId: who, kind: 'failure', failureType: 'grave_injustice' };
    for (const val of [0, '0', null]) {
      ch.resources = { virtueMerit: val };
      const before = snap(c);
      need(land(row, { legacyFirstFailure: true }) !== true && snap(c) === before, '已知零值或空值不记账');
    }
    delete ch.resources;
    delete ch.officialTitle;
    const before = snap(c);
    eq(d.said({ who, kind: '记过', fault: '办砸' }).slice(0, 2), [true, false]);
    need(land(row, { referee: true, legacyFirstFailure: true }) !== true && c.CharEconEngine.adjustVirtueMerit(ch, -300) === 0, '缺字段不代表可实扣');
    need(snap(c) === before && !eb.length, '裁判和共用底层均无账');
    eq(land(row, { legacyFirstFailure: true }), true);
    eq([ch.resources.virtueMerit, ch._meritLog.at(-1).delta], [0, -300]);
    need(land(row, { legacyFirstFailure: true }) !== true && eb.length === 1, '原例只限首次');
    delete ch.resources; ch.virtueMeritInit = 0.25;
    eq(d.said({ who, kind: '记过', fault: '办砸' }).slice(0, 2), [true, true]);
    eq([plain(d.w.book.of('m1'))[0].from.merit, ch.resources.virtueMerit, ch._meritLog.at(-1).delta, c.GM._meritLedger.at(-1).delta], [0.25, 0, -0.25, -0.25]);
    need(eb.at(-1).endsWith('失功名 0.25'), '小数实扣不舍掉');
  });

  await test('特赐不同等第，大事记照实际授出的出身写', async () => {
    const c = load(), d = direct(c), eb = [];
    c.addEB = (k, text) => eb.push(text);
    for (const [who, tier] of [['c-wz1', '举人'], ['c-wz2', '生员'], ['c-ycw', '进士']]) {
      person(c, who).learning = '吏员';
      eq(d.said({ who, kind: '授出身', via: '特赐', tier }).slice(0, 2), [true, true]);
      eq(person(c, who).resources.gongming.tier, tier);
      need(eb.at(-1).includes('特赐' + tier + '出身'), '大事记与出身不符');
    }
  });

  await test('旧目标坏数：看时标明，改、成、弃、同名立志和直接落账都不写，不出成功回执', async () => {
    const c = load(), d = direct(c), who = 'c-ycw', ch = person(c, who), events = [];
    c.addEB = (...row) => events.push(row);
    const land = c.TM.Endturn.AI.apply.landGoalUpdate;
    for (const k of ['progress', 'priority']) {
      const bad = [null, '', '  ', false, ['5'], {}, '45%', '0x5', '1e999', Infinity, NaN, -1, 101];
      if (k === 'priority') bad.push(0, 11, '3.5');
      for (const v of bad) {
        ch.personalGoals = [{ id: 'g1', longTerm: '治水', progress: 45, priority: 5, [k]: v }];
        const before = snap(c), now = d.now('goal:' + who);
        need(now.includes('无效') && !/Infinity|NaN/.test(now), '不把坏数当作实际读数：' + k);
        for (const kind of ['进展', '遂志', '弃志']) {
          const opt = kind === '进展' ? { way: '退', degree: '中' } : {};
          eq(d.said({ who, kind, goal: 'g1', ...opt })[0], false);
        }
        eq(d.said({ who, kind: '立志', aim: '治水', sort: '其他' })[0], false);
        need(land({ name: ch.name, characterId: who, action: 'update', goalId: 'g1', progress: 22, shortTerm: '筑堤' }, { referee: true }) !== true, '坏旧数不改');
        need(snap(c) === before && Object.is(ch.personalGoals[0][k], v) && !events.length && !d.w.book.size(), '目标、记事、回执均应不变');
      }
    }
  });

  await test('新目标读写：拒绝错类型和越界，不从同一笔偷落近步；旧数字串、缺省和自然到顶照常办', async () => {
    const c = load(), d = direct(c), who = 'c-ycw', ch = person(c, who), land = c.TM.Endturn.AI.apply.landGoalUpdate;
    ch.personalGoals = [{ id: 'g1', longTerm: '治水', progress: 45, priority: 5 }];
    const before = snap(c);
    for (const k of ['progress', 'priority']) {
      const bad = [null, '', true, [3], {}, '5', '1e999', Infinity, NaN, -1, 101];
      if (k === 'priority') bad.push(0, 11, 2.5);
      for (const v of bad) {
        eq(d.said({ who, kind: '进展', goal: 'g1', step: '筑堤', [k]: v })[0], false);
        eq(d.said({ who, kind: '立志', aim: '兴学', sort: '其他', [k]: v })[0], false);
        need(land({ name: ch.name, characterId: who, action: 'update', goalId: 'g1', shortTerm: '筑堤', [k]: v }, { referee: true }) !== true, '坏新数整笔不落');
        need(snap(c) === before && !d.w.book.size(), '不能改一半');
      }
    }
    for (const [src, from, to, pri] of [[{}, 0, 5, 5], [{ progress: '4.55e1', priority: '06' }, 45.5, 50.5, 6], [{ progress: '99', priority: 10 }, 99, 100, 10]]) {
      ch.personalGoals = [{ id: 'bad', longTerm: '兴学', priority: '未知' }, { id: 'g1', longTerm: '治水', ...src }];
      eq(d.said({ who, kind: '进展', goal: 'g1', way: '进', degree: '中', again: '又一笔' }).slice(0, 2), [true, true]);
      const e = plain(d.w.book.of('m1')).at(-1);
      eq([e.from.progress, e.to.progress, e.to.priority, person(c, who).personalGoals[1].progress], [from, to, pri, to]);
    }
  });

  await test('旧档带空格的目标编号：按显示编号找，落账和回执保留原号；同显示编号不猜，照唯一长志区分', async () => {
    for (const end of ['遂志', '弃志']) {
      const c = load(), d = direct(c), who = 'c-ycw', raw = ' goal_1 ';
      person(c, who).personalGoals = [{ id: raw, longTerm: '兴学', progress: 25, priority: 6 }];
      c.GM = plain(c.GM); c.buildIndices();
      need(d.now('goal:' + who).includes('〔goal_1〕'), '界面编号去空格');
      const go = { who, kind: '进展', goal: 'goal_1', way: '进', degree: '中' };
      eq(d.said(go).slice(0, 2), [true, true]);
      const get = () => person(c, who).personalGoals, entry = () => plain(d.w.book.of('m1')).at(-1);
      const e = entry();
      need(!e.slip && e.to && e.to.progress === 30, '真落了也要读回进展，不能只留下坏回执');
      eq([get()[0].id, get()[0].progress, e.row.goalId, e.from.progress], [raw, 30, raw, 25]);
      eq(d.said({ who, kind: end, goal: go.goal }).slice(0, 2), [true, true]);
      eq([get().length, entry().row.goalId, entry().from.progress], [0, raw, 30]);

      person(c, who).personalGoals = [{ id: raw, longTerm: '修堤', progress: 20 }, { id: 'goal_1', longTerm: 'goal_1', progress: 60 }];
      const before = snap(c);
      eq(d.said({ ...go, again: '另一笔' })[0], false);
      eq(d.said({ who, kind: end, goal: go.goal })[0], false);
      need(snap(c) === before && d.w.book.size() === 2, '显示重号时即便有同名长志也不任选一个');
      eq(d.said({ ...go, goal: '修堤' }).slice(0, 2), [true, true]);
      eq([entry().row.goalId, entry().to.progress, get()[1].progress], [raw, 25, 60]);
      eq(d.said({ who, kind: end, goal: '修堤' }).slice(0, 2), [true, true]);
      eq([get().length, get()[0].id, get()[0].progress], [1, 'goal_1', 60]);
    }
  });

  // 俘还的夹具（人物八）：明的袁崇焕为后金所执（记了执者名号）；后金的王忠为明所执（记的是明的编号，同御驾亲征被俘那样）；明的王忠被俘
  // 没记执者（开局北狩那样只记了在哪，在场状态记「被俘」）；朝廷在顺天府，国库银一千、粮一百，内帑银三百；大事记、记忆照记下
  const captives = (c) => {
    withMap(c);
    c.GM._capital = '顺天府';
    c.GM.guoku = { money: 1000, grain: 100, cloth: 0 };
    c.GM.neitang = { money: 300 };
    Object.assign(person(c, 'c-ycw'), { location: '沈阳', _captured: true, _capturedBy: '后金', _capturedLocation: '沈阳', _capturedTurn: 3 });
    Object.assign(person(c, 'c-wz2'), { location: '顺天府', _captured: true, _capturedBy: 'f-ming', _capturedLocation: '顺天府', _capturedTurn: 4 });
    Object.assign(person(c, 'c-wz1'), { location: '沈阳', _captured: true, _capturedLocation: '辽东', _capturedTurn: 2, presenceState: '被俘' });
    const eb = [], memo = [];
    c.addEB = (k, t) => { eb.push([k, t]); };
    c.NpcMemorySystem = { addMemory: (who, what) => { memo.push([who, what]); } };
    return { eb, memo };
  };

  await test('俘还经写口落账：赎还从国库出、入执者的库，回朝廷所在；别方的人放还到写明的去处（执者记的是编号的照名号认）；没记执者的照 by 记；照编号认人；解除被俘、记进被俘的经历，不记记忆；账簿、现值跟着变', async () => {
    const c = load();
    const { eb, memo } = captives(c);
    const d = direct(c);
    const ycw = '袁崇焕（明·蓟辽督师）〔c-ycw〕', hj = '王忠（后金·牛录额真）〔c-wz2〕', wz = '王忠（明·知县）〔c-wz1〕';
    eq(d.now('where:c-ycw'), ycw + '：在沈阳；被俘（执于后金）');
    eq(d.now('where:c-wz2'), hj + '：在顺天府；被俘（执于明）');
    eq(d.now('where:c-wz1'), wz + '：在沈阳；被俘');
    eq(d.said({ who: '袁崇焕', kind: '俘还', how: '赎还', ransom: { money: 400, grain: 30 }, reason: '遣使议赎' }),
      [true, true, ycw + '·自「后金」处赎还（赎金银 400 两、粮 30 石，出国库，入「后金」的库）；自沈阳即刻到顺天府（放还那本不走路）。\n记在 m1「甲」下。']);
    eq([c.GM.guoku.money, c.GM.guoku.grain, plain(c.GM.facs[1].treasury)], [600, 70, { money: 400, grain: 30, cloth: 0 }]);
    const y = person(c, 'c-ycw');
    need(!('_captured' in y) && !('_capturedBy' in y) && y.location === '顺天府' && y._releasedTurn === 5, '袁崇焕解除被俘、回朝廷所在');
    eq(plain(y._captivityHistory), [{ by: '后金', place: '沈阳', how: 'ransom', ransom: { money: 400, grain: 30, cloth: 0 }, ransomFrom: 'guoku', ransomTo: '后金', toTurn: 5, fromTurn: 3 }]);
    eq(d.said({ who: 'c-wz2', kind: '俘还', how: '放还', by: '明', to: '沈阳', reason: '以俘易俘' }),
      [true, true, hj + '·「明」放还；自顺天府即刻到沈阳（放还那本不走路）。\n记在 m1「甲」下。']);
    eq(d.said({ who: 'c-wz1', kind: '俘还', how: '逃归', by: '后金', reason: '夜遁' }),
      [true, true, wz + '·自「后金」处逃归；自沈阳即刻到顺天府（放还那本不走路）。\n记在 m1「甲」下。']);
    const w1 = person(c, 'c-wz1'), w2 = person(c, 'c-wz2');
    eq([w1.location, w1.presenceState, w1._captivityHistory[0].by, w1._captivityHistory[0].place], ['顺天府', 'present', '后金', '辽东']);
    need(w2.location === '沈阳' && !('_captured' in w2), '后金的王忠照编号落，回沈阳');
    eq(eb, [['人事', '朝廷以银 400 两、粮 30 石自「后金」处赎还袁崇焕·归于顺天府'], ['人事', '「明」放还王忠·归于沈阳'], ['人事', '王忠自「后金」处逃归·归于顺天府']]);
    eq(memo, []);
    eq(d.now('where:c-ycw'), ycw + '：在顺天府');
    eq(plain(d.w.book.of('m1')).map((e) => [e.who.id, e.kind, e.from, e.to, e.row]), [
      ['c-ycw', '俘还', { at: '沈阳', captive: true, by: '后金', place: '沈阳' }, { at: '顺天府', captive: false, ransomTo: '后金' },
        { name: '袁崇焕', how: 'ransom', reason: '遣使议赎', characterId: 'c-ycw', ransom: { money: 400, grain: 30 }, from: 'guoku' }],
      ['c-wz2', '俘还', { at: '顺天府', captive: true, by: '明', place: '顺天府' }, { at: '沈阳', captive: false, ransomTo: null },
        { name: '王忠', how: 'release', reason: '以俘易俘', characterId: 'c-wz2', by: '明', to: '沈阳' }],
      ['c-wz1', '俘还', { at: '沈阳', captive: true, by: '后金', place: '辽东' }, { at: '顺天府', captive: false, ransomTo: null },
        { name: '王忠', how: 'escape', reason: '夜遁', characterId: 'c-wz1', by: '后金' }]]);
    // 过回合的回写（落法同一条）照旧给他记一条记忆
    Object.assign(person(c, 'c-htj'), { _captured: true, _capturedBy: '明', _capturedLocation: '顺天府' });
    eq(c.TM.Endturn.AI.apply.landCaptiveRelease({ name: '皇太极', how: 'release', to: '沈阳' }), true);
    eq(memo, [['皇太极', '陷于明，放还归来']]);
  });

  await test('俘还：别方的人不写去处、出钱赎他的不落（回执叫写放还）；执者对不上、没记也没写、是玩家那一方的不赎；落账那条路照样拦（已殁的不放）；国库付不起的落账不收，世界原样；内帑出赎金；玩家所扮的人被放还照落，监国撤；已立新君的回执说一朝二主', async () => {
    const c = load();
    const { eb } = captives(c);
    Object.assign(person(c, 'c-zyj'), { location: '沈阳', _captured: true, _capturedBy: 'f-hj', _capturedLocation: '沈阳', _capturedTurn: 4 });
    Object.assign(person(c, 'c-nhc'), { _captured: true, _capturedBy: 'f-ming', _capturedLocation: '顺天府' });
    c.GM._regent = { name: '袁崇焕', sinceTurn: 4 };
    person(c, 'c-ycw')._regent = true;
    const d = direct(c);
    const go = (input) => d.said(Object.assign({ kind: '俘还', reason: '这回合的遭遇' }, input));
    const hj = '王忠（后金·牛录额真）〔c-wz2〕', before = snap(c);
    eq(go({ who: 'c-wz2', how: '放还' }), [false, false, hj + '不是玩家那一方的人：俘还要写 to，回哪（舆图上的地名）——不写的，放还那本送回玩家那一方的朝廷所在。这笔不落']);
    eq(go({ who: 'c-wz2', how: '赎还', ransom: { money: 100 }, to: '沈阳' }),
      [false, false, hj + '不是玩家那一方的人：别的方出钱赎人还没有写法（钱归各方的账）。人真放回来了写放还，赎金那一笔先不记。这笔不落']);
    eq(go({ who: 'c-wz2', how: '放还', by: '后金', to: '沈阳' }), [false, false, '执者对不上：档里记的是明〔f-ming〕，不是后金〔f-hj〕。这笔不落']);
    eq(go({ who: 'c-wz1', how: '赎还', ransom: { money: 100 } }), [false, false, '执者档里没记，by 也没写：赎金没处入账，赎还不落（by 写执者是哪一方）。这笔不落']);
    eq(go({ who: 'c-wz1', how: '赎还', by: '明', ransom: { money: 100 } }), [false, false, '执者明〔f-ming〕是玩家那一方：赎金没处入账，赎还不落。这笔不落']);
    // 落账那条路照样拦（写口查过的到不了这里，直接调）
    const L = c.TM.Endturn.AI.apply.landCaptiveRelease;
    eq(L({ name: '王忠', characterId: 'c-wz2', how: 'ransom', ransom: { money: 10 }, to: '沈阳' }, { referee: true }), '被俘那人不是玩家那一方的，赎还不落');
    eq(L({ name: '王忠', characterId: 'c-wz2', how: 'release' }, { referee: true }), '缺去处');
    eq(L({ name: '王忠', characterId: 'c-wz1', how: 'ransom', ransom: { money: 10 } }, { referee: true }), '执者认不出是哪一方，赎金没处入账');
    eq(L({ name: '王忠', how: 'release', to: '沈阳' }, { referee: true }), '认不出人');
    eq(L({ name: '努尔哈赤', characterId: 'c-nhc', how: 'release', to: '沈阳' }, { referee: true }), '档里没有这个在世的人');
    eq(go({ who: '袁崇焕', how: '赎还', ransom: { money: 5000 } }), [false, false, '落账没收，整笔没落：俘还没落下（国库付不起赎金（要银 5000 两；库存银 1000 两））']);
    need(snap(c) === before, '不落的世界不动');
    eq(go({ who: '袁崇焕', how: '赎还', ransom: { money: 200 }, purse: '内帑' }),
      [true, true, '袁崇焕（明·蓟辽督师）〔c-ycw〕·自「后金」处赎还（赎金银 200 两，出内帑，入「后金」的库）；自沈阳即刻到顺天府（放还那本不走路）。\n记在 m1「甲」下。']);
    eq([c.GM.neitang.money, c.GM.guoku.money, plain(c.GM.facs[1].treasury)], [100, 1000, { money: 200, grain: 0, cloth: 0 }]);
    // 玩家所扮的人：被放还照落（是别人放的），监国撤
    eq(go({ who: '朱由检', how: '放还', to: '顺天府' }), [true, true, '朱由检（明·皇帝）〔c-zyj〕·「后金」放还；自沈阳即刻到顺天府（放还那本不走路）；监国袁崇焕撤。\n记在 m1「甲」下。']);
    need(c.GM._regent === null && !('_regent' in person(c, 'c-ycw')), '监国撤');
    eq(eb[eb.length - 1], ['国变', '★乘舆还朝！「后金」放还朱由检·归于顺天府·监国撤，君上复亲政']);
    // 又被俘、朝中已立新君，再回来：回执说一朝二主
    Object.assign(person(c, 'c-zyj'), { location: '沈阳', _captured: true, _capturedBy: 'f-hj', _capturedLocation: '沈阳', _capturedTurn: 5 });
    c.GM._rivalEmperor = { name: '赵五', sinceTurn: 5 };
    eq(go({ who: '朱由检', how: '放还', to: '顺天府' }),
      [true, true, '朱由检（明·皇帝）〔c-zyj〕·「后金」放还；自沈阳即刻到顺天府（放还那本不走路）；新君赵五在位，一朝二主。\n记在 m1「甲」下。']);
    // 玩家扮的是明的王忠，新君仍在位；放还的是后金那位同名的王忠：放还那本只认玩家所扮的那一个（isPlayer），回执也不说一朝二主
    person(c, 'c-zyj').isPlayer = false;
    person(c, 'c-wz1').isPlayer = true;
    c.P.playerInfo = { characterName: '王忠' };
    eq(go({ who: 'c-wz2', how: '放还', to: '沈阳' }),
      [true, true, '王忠（后金·牛录额真）〔c-wz2〕·「明」放还；自顺天府即刻到沈阳（放还那本不走路）。\n记在 m1「甲」下。']);
    eq(eb[eb.length - 1], ['人事', '「明」放还王忠·归于沈阳']);
  });

  await test('俘还先看「所在」那类：只看过他的「人」就写俘还，写前闸先不落，回执给所在的现值；照现值再写一次就落', async () => {
    const c = load();
    captives(c);
    const d = direct(c, true);
    d.now('char:c-ycw');
    const go = { who: '袁崇焕', kind: '俘还', how: '放还', reason: '议和放还' };
    eq(d.said(go), [false, false, '写前先看，这笔先不落。现值：袁崇焕（明·蓟辽督师）〔c-ycw〕：在沈阳；被俘（执于后金）（这次对话里你还没看过）。照现值再写一次就落']);
    need(person(c, 'c-ycw')._captured === true, '先不落');
    eq(d.said(go)[0], true);
    need(!('_captured' in person(c, 'c-ycw')), '照现值再写就落');
  });

  await test('俘还不落的：阵上被俘只记了为谁所俘、并未被俘、已殁；how 不对；赎金没写、多写了、负数、小数、全是 0，purse 不对，放还写了赎金；去处认不出、太长；写了别种的参数、别种写了俘还的参数；落账没装上；世界原样', async () => {
    const c = load();
    captives(c);
    person(c, 'c-htj').capturedBy = 'f-ming';
    const d = direct(c);
    const before = snap(c);
    const go = (input) => d.said(Object.assign({ kind: '俘还', reason: '这回合的遭遇' }, input));
    eq(go({ who: '皇太极', how: '放还', to: '沈阳' }),
      [false, false, '皇太极（后金·大汗）〔c-htj〕只在交战那本记了为「明」所俘（capturedBy），放还那本认的是另一处（_captured）：两处记归一交军的旧账，归一以前不落。这笔不落']);
    eq(go({ who: '赵五', how: '放还' }), [false, false, '赵五（明）并未被俘，没有可放还的。这笔不落']);
    eq(go({ who: '努尔哈赤', how: '放还' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，俘还不落']);
    eq(go({ who: '袁崇焕', how: '飞走' }), [false, false, '俘还要写 how：怎么回来的（赎还、放还、逃归、救回之一）。这笔不落']);
    eq(go({ who: '袁崇焕', how: '投奔' })[2], '俘还要写 how：怎么回来的（赎还、放还、逃归、救回之一）。这笔不落');
    eq(go({ who: '袁崇焕', how: '赎还' }), [false, false, '赎还要写 ransom：赎金几样（money 银两、grain 粮石、cloth 布匹）。这笔不落']);
    eq(go({ who: '袁崇焕', how: '赎还', ransom: { gold: 3 } }), [false, false, 'ransom 只写 money、grain、cloth（写了 gold），这笔不落']);
    eq(go({ who: '袁崇焕', how: '赎还', ransom: { money: -3 } }), [false, false, 'ransom 的 money 写不小于 0 的整数，这笔不落']);
    eq(go({ who: '袁崇焕', how: '赎还', ransom: { grain: 1.5 } })[2], 'ransom 的 grain 写不小于 0 的整数，这笔不落');
    eq(go({ who: '袁崇焕', how: '赎还', ransom: { money: 0 } }), [false, false, '赎金一样都没写（都是 0）：不出赎金的写放还。这笔不落']);
    eq(go({ who: '袁崇焕', how: '赎还', ransom: { money: 10 }, purse: '私囊' }), [false, false, 'purse 写国库或内帑，这笔不落']);
    eq(go({ who: '袁崇焕', how: '放还', ransom: { money: 1 } }), [false, false, '只有赎还写 ransom（放还不出赎金），这笔不落']);
    eq(go({ who: '袁崇焕', how: '救回', purse: '国库' }), [false, false, '只有赎还写 purse（救回不出赎金），这笔不落']);
    eq(go({ who: '袁崇焕', how: '放还', to: '火星' }), [false, false, '舆图上认不出「火星」：写舆图上的地名（府、州、县、关隘……）。这笔不落']);
    eq(go({ who: '袁崇焕', how: '放还', to: '辽'.repeat(31) }), [false, false, '去处写地名（30 字以内），怎么回来的写进缘由。这笔不落']);
    eq(go({ who: '袁崇焕', how: '放还', items: mind([['忠诚', '升', '轻']]) }), [false, false, '俘还不写 items（items 是心性写的），这笔不落']);
    eq(d.said({ who: '袁崇焕', kind: '行止', to: '沈阳', how: '放还', reason: '押回' }), [false, false, '行止不写 how（how 是改投、俘还写的），这笔不落']);
    eq(d.said({ who: '袁崇焕', kind: '封爵', title: '宁远伯', hereditary: '世袭', ransom: { money: 1 }, reason: '大捷' }), [false, false, '封爵不写 ransom（ransom 是俘还写的），这笔不落']);
    eq(d.said({ who: '袁崇焕', kind: '改投', join: '后金', how: '放还', reason: '降' })[2], '改投要写 how：怎么改投的（投奔、兵败降、被俘降、胁从、反正、获救之一），落账照它定对新主的忠诚。这笔不落');
    need(snap(c) === before, '不落的世界不动');
    const A = c.TM.Endturn.AI.apply, land = A.landCaptiveRelease, CC = c.TM.CaptiveCourt;
    delete A.landCaptiveRelease;
    eq(go({ who: '袁崇焕', how: '放还' }), [false, false, '落账没收，整笔没落：俘还落账没装上']);
    A.landCaptiveRelease = land;
    delete c.TM.CaptiveCourt;
    eq(go({ who: '袁崇焕', how: '放还' }), [false, false, '落账没收，整笔没落：俘还没落下（放还被俘之人那本没装）']);
    c.TM.CaptiveCourt = CC;
    need(snap(c) === before, '落账没收的世界不动');
  });

  console.log('[smoke-referee-write-person] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
