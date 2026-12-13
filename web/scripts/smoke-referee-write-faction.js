#!/usr/bin/env node
// scripts/smoke-referee-write-faction.js — 裁判的写口：势力（推演两分·推2b-3）
//
// 真落账代码（写回入口的打包、首领落账、势力册的写口、回写里抽出来的继统、势力新建两段）和裁判的循环一起装进 vm，桩模型照脚本调写口。
// 断言世界真的变了、回执写的是落账以后的实数、落了的那笔记在它办的那件下；认不出、同名、已殁、半路出错的都不落，世界原样。
'use strict';
const vm = require('vm');
const { need, plain, eq, boot, model, stub, fixture, noViolations } = require('./lib-referee-stub');

const BEFORE = ['tm-utils.js', 'tm-dynamic-systems.js', 'tm-office-system.js', 'tm-start-contracts.js', 'tm-start-world.js', 'tm-change-queue.js', 'tm-indices.js', 'tm-relations.js', 'tm-faction-perspective.js', 'tm-faction-membership.js',
  'tm-ai-change-pathutils.js', 'tm-ai-change-army.js',
  'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js', 'tm-ai-apply-deaths.js', 'tm-endturn-apply.js'];
// 战事那本（tm-feudal-warfare.js）照游戏里的先后装在接口层（tm-ai-infra.js：结算步骤、事件总线）之后；议约那本（tm-faction-diplomacy.js）
// 照游戏里的先后装在它后头（约那本 onChange 接到它的刷盟友：势力上记的盟友照约那本刷），认势力照政事行动那本（tm-political-actions.js）；
// 封臣那本（tm-feudal.js）照游戏里的先后装在战事那本之前
const AFTER = ['tm-political-actions.js', 'tm-vassal-ledger.js', 'tm-feudal.js', 'tm-feudal-warfare.js', 'tm-faction-diplomacy.js', 'tm-referee-writes.js', 'tm-referee-write-faction.js'];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

// 照官方剧本开出来的局的样子：势力、人都有编号，人照势力名记归属。东江镇的首领是明那一方的人（像绍宋的西军、八字军）
function world() {
  return {
    turn: 5, _campaignId: 'camp', _timelineId: 'tl',
    chars: [
      { id: 'c-zyj', name: '朱由检', isPlayer: true, alive: true, officialTitle: '皇帝', faction: '明' },
      { id: 'c-htj', name: '皇太极', alive: true, title: '大汗', faction: '后金' },
      { id: 'c-ds', name: '代善', alive: true, title: '大贝勒', faction: '后金' },
      { id: 'c-dge', name: '多尔衮', alive: true, title: '贝勒', faction: '后金' },
      { id: 'c-nhc', name: '努尔哈赤', alive: false, dead: true, title: '天命汗', faction: '后金' },
      { id: 'c-wz1', name: '王忠', alive: true, officialTitle: '知县', faction: '明' },
      { id: 'c-wz2', name: '王忠', alive: true, title: '牛录额真', faction: '后金' },
      { id: 'c-ycw', name: '袁崇焕', alive: true, officialTitle: '蓟辽督师', faction: '明' },
      { id: 'c-mwl', name: '毛文龙', alive: true, officialTitle: '东江总兵', faction: '明' },
      { id: 'c-ao', name: '奥巴', alive: true, title: '台吉', faction: '科尔沁' }
    ],
    facs: [
      { id: 'f-ming', name: '明', leader: '朱由检', leaderId: 'c-zyj', isPlayer: true, strength: 80, cohesion: { political: 50, military: 60 } },
      { id: 'f-hj', name: '后金', leader: '皇太极', leaderId: 'c-htj', strength: 60, succession: { rule: 'primogeniture', designatedHeir: '', stability: 40 }, historicalEvents: [] },
      { id: 'f-dj', name: '东江镇', leader: '毛文龙', leaderId: 'c-mwl', strength: 30 },
      // 原生开局的势力只记首领编号（leaderCharacterId）
      { id: 'f-kq', name: '科尔沁', leaderCharacterId: 'c-ao' },
      // 首领已殁、还没人继
      { id: 'f-jz', name: '建州旧部', leader: '努尔哈赤', leaderId: 'c-nhc' },
      // 晚唐开局二十六个势力没首领（首领记空串），也都没记继统稳定（绍宋也没记）
      { id: 'f-tm', name: '土默特', leader: '' }
    ],
    armies: [], parties: [], classes: [], activeProjects: [], activeWars: [], activeDisasters: [], activeEdicts: [], omens: [], religions: [],
    minxin: { trueIndex: 50, revolts: [] }, guoku: { money: 1000 }, neitang: { money: 500 },
    adminHierarchy: {}, _turnReport: [], turnChanges: { variables: [], characters: [] }, memorials: [], currentIssues: [], evtLog: [], _aiMemory: []
  };
}
function load(url) {
  const events = [], toasts = [];
  const c = boot(url || 'http://127.0.0.1:9/v1/messages', {
    before: BEFORE, after: AFTER,
    globals: { addEB(kind, text) { events.push(kind + '：' + text); }, _dbg() {}, getTSText: () => '', escHtml: String }
  });
  c.toast = (text) => toasts.push(text); // 游戏里的弹出提示（tm-utils.js 的 toast 要页面），封臣那本立、解宗藩都弹一下
  c.GM = world();
  c.P = Object.assign(c.P, { playerInfo: { characterName: '朱由检' } });
  c.buildIndices(); // 游戏里开局就建好名册索引（落账回滚后也重建），比「世界原样」从建好的样子比
  c.GameEventBus.on('war:start', (data) => events.push('〔开战〕' + JSON.stringify(data))); // 游戏里听开战的（报急）照事件总线听
  c.events = events;
  c.toasts = toasts;
  return c;
}
const fac = (c, name) => c.GM.facs.find((f) => f.name === name);
const person = (c, name) => c.GM.chars.find((ch) => ch.name === name);
// 灭亡要看的几样：兵马、忠诚、军、战事、盟约、地盘归属
function fallWorld(c) {
  Object.assign(fac(c, '后金'), { militaryStrength: 20000 });
  Object.assign(fac(c, '明'), { militaryStrength: 50000 });
  person(c, '皇太极').loyalty = 70;
  person(c, '代善').loyalty = 60;
  c.GM.armies.push({ id: 'a-bq', name: '八旗', faction: '后金', soldiers: 60000 }, { id: 'a-gn', name: '关宁军', faction: '明', soldiers: 80000 });
  c.GM.activeWars.push({ id: 'w-lz', attacker: '后金', defender: '明', since: 1 });
  c.GM.treaties = [{ id: 't-kq', parties: ['后金', '科尔沁'], type: '同盟' }];
  c.GM._provinceToFaction = { '辽东': '后金', '建州': '后金', '辽西': '明' };
}
// 测试自备的「查」（正式的查的工具是推3 的事）：给模型看一样东西的现值（「fac:后金」「char:代善」），记进这条对话看过的
function peek(c) {
  return {
    name: 'peek', description: '查', effect: 'read', parameters: { type: 'object', properties: { ref: { type: 'string' } }, required: ['ref'] },
    handler: (input, ctx) => { const n = c.TM.Referee.Writes.show(ctx, input.ref); return n ? { ok: true, text: n.text } : { ok: false, reason: '认不出「' + input.ref + '」' }; }
  };
}
// 不走循环、直接调写口（缺省是继承）：开一件，按调用先后编回执号。写之前先把名册上的人、各势力、各两方都看一遍（look: false 不看）
function direct(c, name) {
  const R = c.TM.Referee, w = R.Writes.create();
  const docket = R.Docket.create([{ title: '甲' }]);
  docket.activate('m1');
  const book = R.seenBook(() => true);
  let seq = 0, round = 0;
  const lookAll = () => {
    const ctx = { seen: book.bind('look' + (++round), round) };
    c.GM.chars.forEach((ch) => R.Writes.show(ctx, 'char:' + ch.id));
    c.GM.facs.forEach((f, i) => {
      R.Writes.show(ctx, 'fac:' + f.id);
      c.GM.facs.slice(i + 1).forEach((g) => R.Writes.show(ctx, 'pair:' + f.id + '|' + g.id));
    });
  };
  return {
    w,
    call: (input, opts) => {
      const tool = w.tools.find((t) => t.name === (name || 'succession'));
      if (!(opts && opts.look === false)) lookAll();
      const rid = 'x' + (++seq); round++;
      return plain(tool.handler(input, { docket, round, receiptId: rid, seen: book.bind(rid, round) }));
    }
  };
}
// 和战要看的：后金、明之间记着世仇（照官方剧本，开局照旧的扁平关系表补进新的关系表，tm-patches-start.js），旧档另记 -60，明确的后金→明 -40 优先
function relWorld(c) {
  c.GM.factionRelations = [{ from: '后金', to: '明', type: 'hostile', value: -40, desc: '世仇' }];
  c.syncFactionRelationsFromList(c.GM.factionRelations);
  fac(c, '后金').playerRelation = -60;
  c.TM.Factions.migratePerspective(c.GM,c.P);
  eq(fac(c,'后金').playerRelation,-40);
  need(!JSON.stringify(c.GM.facs).includes('"playerRelation":'), '不留第二本');
}
// 唯一关系账和旧读口的投影（没有明记的反向，列表不额外造行）
function rel(c, a, b) {
  const map = c.GM.factionRelationsMap || {}, list = c.GM.factionRelations || [];
  const one = (x, y) => { const r = list.find((e) => e.from === x && e.to === y); return r ? r.value : null; };
  return [map[a] && map[a][b] ? map[a][b].value : null, map[b] && map[b][a] ? map[b][a].value : null, one(a, b), one(b, a)];
}
// 世界的快照：键排了序比（回滚后重建索引，那几格删了再加，先后会变，值不变）
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = sorted(v[k]); return o; }, {}) : v;
const snap = (c) => JSON.stringify(sorted(plain(c.GM)));

(async () => {
  await test('继承经写口落账：查过势力和人再写；首领连各处镜像换了，继统稳定照轻重折算，史事、事件簿各记一笔；回执写前后实数，账簿记在那件下', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { ref: 'fac:后金' }], ['peek', { ref: 'char:代善' }]]),
      m.use([['succession', { faction: '后金', heir: '代善', how: '争立', stability: '更乱', degree: '中', reason: '皇太极暴卒，诸贝勒争立，代善以长得立' }]]),
      m.use([['close', { id: 'm1', account: '代善继位' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url);
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '后金动向' }], firstMessage: '这次推演的案单：\n- m1「后金动向」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const peeks = plain(f.run.receipts()).filter((x) => x.tool === 'peek').map((x) => x.content);
    need(peeks[0].endsWith('后金〔f-hj〕：首领皇太极，继统稳定 40，实力 60，财力未记'), peeks[0]);
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'succession');
    eq(rows.map((x) => x.tag), ['已落']);
    need(rows[0].content === '【回执 r4·已落】后金·首领：皇太极 → 代善（争立）；继统稳定 40 → 35（更乱·中）。\n记在 m1「后金动向」下。', rows[0].content);
    const hj = fac(c, '后金');
    eq([hj.leader, hj.leaderId, hj.leaderName, hj.ruler, hj.leadership.ruler, hj.leaderInfo.name, hj.leaderInfo.id], ['代善', 'c-ds', '代善', '代善', '代善', '代善', 'c-ds']);
    eq(hj.succession.stability, 35);
    eq(hj.historicalEvents, [{ turn: 5, event: 'contested_succession', impact: '皇太极→代善' }]);
    need(c.events.includes('继承：【后金】皇太极→代善(争立)：皇太极暴卒，诸贝勒争立，代善以长得立'), c.events.join('\n'));
    eq(person(c, '代善').faction, '后金');
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.faction, e.heir, e.was, e.how, e.stability, e.receipt]),
      [['succession', 'faction_succession', { id: 'f-hj', name: '后金' }, { id: 'c-ds', name: '代善', side: '后金' }, '皇太极', '争立', { from: 40, to: 35 }, 'r4']]);
  });

  await test('不落的：认不出的势力、人给候选；同名的列候选；已殁的继不了；已是首领的没有改动；怎么继的、稳不稳、轻重、缘由写错写漏的都不落，世界原样', async () => {
    const c = load();
    // 旧档里没编号的势力、人：继统落账照编号认（落账器的继统闸），认不准的不落
    c.GM.facs.push({ name: '察哈尔', leader: '林丹汗' });
    c.GM.chars.push({ name: '林丹汗', alive: true, title: '大汗', faction: '察哈尔' });
    const d = direct(c);
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '后金', heir: '代善', how: '平稳承袭', reason: '禅让' }, input)); return [r.ok, r.changed, r.reason || r.text]; };
    eq(said({ faction: '后晋' }), [false, false, '未找到势力「后晋」；近似：后金。这笔不落']);
    eq(said({ heir: '代菩' }), [false, false, '未找到「代菩」；近似：代善（后金·大贝勒）。这笔不落']);
    eq(said({ heir: '王忠' }), [false, false, '名册里有2位「王忠」：王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕。这笔不落']);
    eq(said({ heir: '努尔哈赤' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，继不了位。这笔不落']);
    eq(said({ heir: '皇太极' }), [true, false, '皇太极（后金·大汗）已是后金的首领，没有改动']);
    eq(said({ faction: '察哈尔' }), [false, false, '察哈尔在势力册里没有编号，继统落账认不准，这笔不落']);
    eq(said({ heir: '林丹汗' }), [false, false, '林丹汗（察哈尔·大汗）在名册里没有编号，继统落账认不准，这笔不落']);
    eq(said({ how: '传位' }), [false, false, '怎么继的要写平稳承袭、逼宫禅位、争立、篡位、政变夺位、摄政之一，这笔不落']);
    eq(said({ stability: '大乱', degree: '中' }), [false, false, '稳不稳写「更稳」或「更乱」，这笔不落']);
    eq(said({ stability: '更稳' }), [false, false, '写了更稳，要写动多少：轻、中、重、极之一，这笔不落']);
    eq(said({ degree: '重' }), [false, false, '写了轻重，没写往哪边动（更稳、更乱），这笔不落']);
    eq(said({ reason: ' ' }), [false, false, '缺缘由，这笔不落']);
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
  });

  await test('别的方的人也能继（剧本里本有）：归属不动，回执写明；没记继统稳定的照落账的起算，回执写未记', async () => {
    const c = load();
    const d = direct(c);
    const r = d.call({ faction: 'f-dj', heir: 'c-ycw', how: '平稳承袭', reason: '毛文龙年老，朝命袁崇焕兼领东江' });
    need(r.ok && r.changed && r.text === '东江镇·首领：毛文龙 → 袁崇焕（平稳承袭）；继统稳定 未记 → 60。袁崇焕是明那一方的人，归属不动。\n记在 m1「甲」下。', r.text);
    eq([fac(c, '东江镇').leader, fac(c, '东江镇').leaderId, person(c, '袁崇焕').faction], ['袁崇焕', 'c-ycw', '明']);
  });

  await test('势力的现值（查、先看后写给模型看的）：首领照编号认，原生开局只记 leaderCharacterId 的也认；首领已殁的标已殁，没首领的写出缺，没记继统稳定的写未记；没首领的立了首领，回执写出缺', async () => {
    const c = load();
    const now = (ref) => c.TM.Referee.Writes.now(ref).text;
    eq(now('fac:科尔沁'), '科尔沁〔f-kq〕：首领奥巴，继统稳定未记，实力未记，财力未记');
    eq(now('fac:建州旧部'), '建州旧部〔f-jz〕：首领努尔哈赤（已殁），继统稳定未记，实力未记，财力未记');
    eq(now('fac:土默特'), '土默特〔f-tm〕：首领出缺，继统稳定未记，实力未记，财力未记');
    const r = direct(c).call({ faction: '土默特', heir: '奥巴', how: '平稳承袭', reason: '土默特诸部推奥巴为长' });
    need(r.ok && r.changed && r.text.startsWith('土默特·首领：出缺 → 奥巴（平稳承袭）；继统稳定 未记 → 60。奥巴是科尔沁那一方的人，归属不动。'), r.text || r.reason);
  });

  await test('落账器没落成的整笔不落：首领落账没装上（半路出错，回滚）、回写里继统那段没装上，世界原样，账簿不记', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    c.TM.AIChange.Narrative.setFactionLeader = undefined;
    const r = d.call({ faction: '后金', heir: '代善', how: '篡位', stability: '更乱', degree: '重', reason: '代善杀皇太极自立' });
    need(!r.ok && r.reason === '落账没收，整笔没落：继统落账没有落下', r.reason);
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
    const c2 = load();
    const d2 = direct(c2);
    const before2 = snap(c2);
    delete c2.TM.Endturn.AI.apply.landFactionSuccession;
    const r2 = d2.call({ faction: '后金', heir: '代善', how: '篡位', reason: '代善杀皇太极自立' });
    need(!r2.ok && r2.reason === '落账没收，整笔没落：继统落账没装上', r2.reason);
    need(snap(c2) === before2, '世界原样');
    eq(d2.w.book.size(), 0);
  });

  await test('不设开关的批（过回合的主写回、排到日后兑现的那些）落账器照旧不落继统：过回合由回写那段落，免得各落一次', async () => {
    const c = load();
    c.applyAITurnChanges({ faction_succession: [{ factionId: 'f-hj', faction: '后金', newLeaderId: 'c-ds', newLeader: '代善', disputeType: 'peaceful', stability_delta: -5, narrative: '禅让' }] });
    const hj = fac(c, '后金');
    eq([hj.leader, hj.leaderId, hj.succession.stability, hj.historicalEvents.length], ['皇太极', 'c-htj', 40, 0]);
  });

  await test('先看后写：没看过势力就写，这笔先不落，回执给势力和人的现值；看过以后照落', async () => {
    const c = load();
    const d = direct(c);
    const input = { faction: '后金', heir: '多尔衮', how: '摄政', stability: '更稳', degree: '轻', reason: '代善让位，多尔衮摄政' };
    const a = d.call(input, { look: false });
    need(!a.ok && a.reason === '写前先看，这笔先不落。现值：后金〔f-hj〕：首领皇太极，继统稳定 40，实力 60，财力未记（这次对话里你还没看过）；多尔衮（后金·贝勒）〔c-dge〕：在世（这次对话里你还没看过）。照现值再写一次就落', a.reason);
    eq(fac(c, '后金').leader, '皇太极');
    const b = d.call(input, { look: false });
    need(b.ok && b.changed && b.text.startsWith('后金·首领：皇太极 → 多尔衮（摄政）；继统稳定 40 → 42（更稳·轻）。'), b.text || b.reason);
  });

  await test('继统稳定已压到 0 的，再继一次照 0 起算（不当成没记、照 60 算）', async () => {
    const c = load();
    fac(c, '后金').succession.stability = 0;
    const r = direct(c).call({ faction: '后金', heir: '代善', how: '平稳承袭', stability: '更稳', degree: '轻', reason: '诸贝勒推戴' });
    need(r.changed && r.text.startsWith('后金·首领：皇太极 → 代善（平稳承袭）；继统稳定 0 → 2（更稳·轻）。'), r.text || r.reason);
    eq(fac(c, '后金').succession.stability, 2);
  });

  // ─── 立国 ───
  await test('立国经写口落账：查过首领和母势力再写；新势力入册，首领入籍，母势力政治统一、实力照规矩掉，史事、事件簿各记一笔；回执写编号和前后实数，账簿记在那件下', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { ref: 'fac:明' }], ['peek', { ref: 'char:袁崇焕' }]]),
      m.use([['establish', { name: '东江国', type: '割据', leader: '袁崇焕', from: '明', reason: '袁崇焕斩毛文龙后据皮岛自立' }]]),
      m.use([['close', { id: 'm1', account: '东江国立' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url);
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '东江' }], firstMessage: '这次推演的案单：\n- m1「东江」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const dj = fac(c, '东江国');
    need(dj && /^fac_5_[0-9a-z]+$/.test(dj.id), dj && dj.id);
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'establish');
    eq(rows.map((x) => x.tag), ['已落']);
    need(rows[0].content === '【回执 r4·已落】立了东江国〔' + dj.id + '〕：割据，首领袁崇焕（原属明，入了东江国）。从明分出：明政治统一 50 → 35，实力 80 → 70。' +
      '缺省记的：实力 30、财力 40、对玩家那一方敌对（-30）；兵马照 0 记，地盘、兵马、与各方的关系不在这一笔里，另写。\n记在 m1「东江」下。', rows[0].content);
    eq([dj.type, dj.leader, dj.leaderId, dj.militaryStrength, dj.parentFaction, dj.description], ['割据', '袁崇焕', 'c-ycw', 0, '明', '袁崇焕斩毛文龙后据皮岛自立']);
    eq([person(c, '袁崇焕').faction, person(c, '袁崇焕').factionId], ['东江国', dj.id]);
    const ming = fac(c, '明');
    eq([ming.cohesion.political, ming.strength, ming.historicalEvents], [35, 70, [{ turn: 5, event: '东江国脱离', impact: '政治统一度下降' }]]);
    eq(dj.historicalEvents, [{ turn: 5, event: '立国', impact: '袁崇焕斩毛文龙后据皮岛自立' }]);
    need(c.events.includes('势力：【新势力竖起】东江国成立（割据）——脱离自明'), c.events.join('\n'));
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.faction, e.type, e.leader, e.from, e.receipt]),
      [['establish', 'faction_create', { id: dj.id, name: '东江国' }, '割据', { id: 'c-ycw', name: '袁崇焕', was: '明' },
        { id: 'f-ming', name: '明', political: { from: 50, to: 35 }, strength: { from: 80, to: 70 } }, 'r4']]);
  });

  await test('立国不落的：缺名号、类型、缘由；首领认不出、同名、已殁、眼下领着别的势力；母势力认不出；名号已被别的势力占了。世界原样，账簿不记', async () => {
    const c = load();
    const d = direct(c, 'establish');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ name: '东江国', type: '割据', leader: '袁崇焕', from: '明', reason: '据皮岛自立' }, input)); return [r.ok, r.changed, r.reason || r.text]; };
    eq(said({ name: ' ' }), [false, false, '缺名号，这笔不落']);
    eq(said({ type: ' ' }), [false, false, '缺类型（如起义军、割据、藩镇、王国、部落），这笔不落']);
    eq(said({ reason: ' ' }), [false, false, '缺缘由，这笔不落']);
    eq(said({ leader: '袁崇涣' }), [false, false, '未找到「袁崇涣」；近似：袁崇焕（明·蓟辽督师）。这笔不落']);
    eq(said({ leader: '王忠' }), [false, false, '名册里有2位「王忠」：王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕。这笔不落']);
    eq(said({ leader: 'c-wz1' }), [false, false, '名册里还有同名的 王忠（后金·牛录额真）〔c-wz2〕。立国落账照名字认首领，分不清是哪一位，这笔不落']);
    eq(said({ leader: '努尔哈赤' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，立不了国。这笔不落']);
    eq(said({ leader: '毛文龙' }), [false, false, '毛文龙（明·东江总兵）眼下是东江镇〔f-dj〕的首领，一人领不了两个势力，这笔不落。东江镇〔f-dj〕改号的不是立国；他另立门户的，先调 succession 给东江镇〔f-dj〕换了首领再立']);
    eq(said({ from: '大明' }), [false, false, '从哪一方分出：未找到势力「大明」；近似：明。这笔不落']);
    eq(said({ name: '后金' }), [false, false, '势力册里已有后金〔f-hj〕（首领皇太极），名号重了，这笔不落。要另立的换个名号']);
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
  });

  await test('没首领、不从哪一方分出的也能立，首领出缺；同一名号再写一次，首领对得上的没有改动，对不上的是名号重了', async () => {
    const c = load();
    const d = direct(c, 'establish');
    const a = d.call({ name: '闻香教', type: '教门', reason: '王好贤聚众传教' });
    const id = fac(c, '闻香教').id;
    need(a.ok && a.changed && a.text === '立了闻香教〔' + id + '〕：教门，首领出缺。缺省记的：实力 30、财力 40、对玩家那一方敌对（-30）；兵马照 0 记，地盘、兵马、与各方的关系不在这一笔里，另写。\n记在 m1「甲」下。', a.text || a.reason);
    eq(fac(c, '闻香教').leader, '');
    const again = d.call({ name: '闻香教', type: '教门', reason: '再写一次' });
    need(again.ok && !again.changed && again.text === '闻香教〔' + id + '〕（首领出缺）已立，没有改动', again.text || again.reason);
    const other = d.call({ name: '闻香教', type: '教门', leader: '袁崇焕', reason: '另一个闻香教' });
    eq([other.ok, other.reason], [false, '势力册里已有闻香教〔' + id + '〕（首领出缺），名号重了，这笔不落。要另立的换个名号']);
    eq([c.GM.facs.filter((f) => f.name === '闻香教').length, d.w.book.size()], [1, 1]);
  });

  await test('新势力的编号、颜色照回合和名号定，不掷骰：两个局各掷各的骰、钟也不同，立同一名号编号、颜色相同；编号被占了往后加序号', async () => {
    const made = (dice, now, taken) => {
      const c = load();
      vm.runInContext('Math.random = function () { return ' + dice + '; }; Date.now = function () { return ' + now + '; };', c);
      if (taken) c.GM.facs.push({ id: taken, name: '占了编号的' });
      const r = direct(c, 'establish').call({ name: '东江国', type: '割据', leader: '袁崇焕', reason: '据皮岛自立' });
      need(r.ok && r.changed, r.reason);
      const f = fac(c, '东江国');
      return [f.id, f.color];
    };
    const a = made(0.11, 1000), b = made(0.97, 99999999);
    eq(a, b);
    need(/^#[0-9a-f]{6}$/.test(a[1]), a[1]);
    eq(made(0.5, 5, a[0])[0], a[0] + '_2');
  });

  await test('立国落账器没落成的整笔不落：落法没装上；落了一半出错（事件簿记不上）整批回滚，新势力、首领入籍、母势力都原样，账簿不记', async () => {
    const c = load();
    const d = direct(c, 'establish');
    const before = snap(c);
    delete c.TM.Endturn.AI.apply.landFactionCreate;
    const r = d.call({ name: '东江国', type: '割据', leader: '袁崇焕', from: '明', reason: '据皮岛自立' });
    need(!r.ok && r.reason === '落账没收，整笔没落：立国落账没装上', r.reason);
    need(snap(c) === before, '世界原样');
    const c2 = load();
    const d2 = direct(c2, 'establish');
    const before2 = snap(c2);
    let half = null; // 出错那一刻新势力已进了册、首领已入籍：是落了一半再回滚
    c2.addEB = () => { half = [!!fac(c2, '东江国'), person(c2, '袁崇焕').faction]; throw new Error('事件簿记不上'); };
    const r2 = d2.call({ name: '东江国', type: '割据', leader: '袁崇焕', from: '明', reason: '据皮岛自立' });
    need(!r2.ok && r2.reason === '落账没收，整笔没落：事件簿记不上', r2.reason);
    eq(half, [true, '东江国']);
    need(snap(c2) === before2, '世界原样');
    eq([d.w.book.size(), d2.w.book.size()], [0, 0]);
  });

  await test('不设开关的批（过回合的主写回）落账器照旧不落立国：过回合由回写那段落，免得各落一次', async () => {
    const c = load();
    c.applyAITurnChanges({ faction_create: [{ name: '东江国', type: '割据', leader: '袁崇焕', parentFaction: '明', reason: '据皮岛自立' }] });
    need(!fac(c, '东江国'), '不设开关不落立国');
    eq([person(c, '袁崇焕').faction, fac(c, '明').strength], ['明', 80]);
  });

  await test('立国先看后写：首领、母势力没看过就写，这笔先不落，回执给两样的现值；看过以后照落', async () => {
    const c = load();
    const d = direct(c, 'establish');
    const input = { name: '东江国', type: '割据', leader: '袁崇焕', from: '明', reason: '据皮岛自立' };
    const a = d.call(input, { look: false });
    need(!a.ok && a.reason === '写前先看，这笔先不落。现值：袁崇焕（明·蓟辽督师）〔c-ycw〕：在世（这次对话里你还没看过）；明〔f-ming〕：首领朱由检，继统稳定未记，实力 80，财力未记（这次对话里你还没看过）。照现值再写一次就落', a.reason);
    need(!fac(c, '东江国'), '先不落');
    const b = d.call(input, { look: false });
    need(b.ok && b.changed && b.text.startsWith('立了东江国〔'), b.text || b.reason);
  });

  await test('从哪一方分出的：那一方政治统一、实力已压到 0 的照 0 起算（不当成没记、照 50 算），实力到不了下限 5 的不往上抬', async () => {
    const c = load();
    Object.assign(fac(c, '明'), { strength: 0, cohesion: { political: 0, military: 60 } });
    const r = direct(c, 'establish').call({ name: '东江国', type: '割据', leader: '袁崇焕', from: '明', reason: '据皮岛自立' });
    need(r.ok && r.changed && r.text.includes('从明分出：明政治统一 0 → 0，实力 0 → 0。'), r.text || r.reason);
    eq([fac(c, '明').cohesion.political, fac(c, '明').strength], [0, 0]);
  });

  await test('灭亡经写口落账：查过亡国、亡于谁、出逃的人再写；亡国出了势力册，人归了亡于的那一方、掉忠诚，出逃的记下，军、战事、盟约一并清算，地盘归过去；回执写前后实数，账簿记在那件下', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { ref: 'fac:后金' }], ['peek', { ref: 'fac:明' }], ['peek', { ref: 'char:皇太极' }]]),
      m.use([['fall', { faction: '后金', how: '被征服', by: '明', fate: '出奔漠北', fled: ['皇太极'], reason: '袁崇焕直捣沈阳，后金土崩' }]]),
      m.use([['close', { id: 'm1', account: '后金亡' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url);
    fallWorld(c);
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '辽东' }], firstMessage: '这次推演的案单：\n- m1「辽东」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'fall');
    eq(rows.map((x) => x.tag), ['已落']);
    need(rows[0].content === '【回执 r5·已落】后金〔f-hj〕亡了：被征服，亡于明。明实力 80 → 100，兵马 50000 → 56000。' +
      '后金的人归了明：皇太极（出逃，忠诚 70 → 35）、代善（忠诚 60 → 35）、多尔衮（忠诚 未记 → 25）、王忠（忠诚 未记 → 25）（4 位），归过去的照规矩掉忠诚、添压力。' +
      '已殁的 1 位也改记到了明。首领皇太极：下落记「出奔漠北」，只进事件簿（人怎样以名册为准，死了的另调生死）；眼下在世，归明。' +
      '随之除去：军 1 支（不归明）、战事 1 起、盟约 1 条。地盘 2 处归了明。\n记在 m1「辽东」下。', rows[0].content);
    need(!fac(c, '后金'), '后金出了势力册');
    const ming = fac(c, '明');
    eq([ming.strength, ming.militaryStrength, ming.historicalEvents], [100, 56000, [{ turn: 5, event: '吞并后金', impact: '国力增强' }]]);
    eq(['皇太极', '代善', '多尔衮', '努尔哈赤'].map((n) => [person(c, n).faction, person(c, n).factionId, person(c, n)._formerFaction]),
      [['明', 'f-ming', '后金'], ['明', 'f-ming', '后金'], ['明', 'f-ming', '后金'], ['明', 'f-ming', '后金']]);
    const htj = person(c, '皇太极');
    eq([htj._refugee, htj._refugeeTurn, htj.loyalty, htj.stress], [true, 5, 35, 30]);
    eq([c.GM.armies.map((a) => a.name), c.GM.activeWars, c.GM.treaties, c.GM._provinceToFaction], [['关宁军'], [], [], { '辽东': '明', '建州': '明', '辽西': '明' }]);
    need(c.events.includes('势力：【势力覆灭】后金被征服（为明所终）——首脑:出奔漠北：袁崇焕直捣沈阳，后金土崩'), c.events.join('\n'));
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.faction, e.how, e.by, e.leader, e.people.map((p) => [p.id, p.to, p.fled, p.loyalty.to]), e.dead, e.armies, e.wars, e.treaties, e.lands, e.receipt]),
      [['fall', 'faction_dissolve', { id: 'f-hj', name: '后金' }, '被征服',
        { id: 'f-ming', name: '明', taken: true, strength: { from: 80, to: 100 }, military: { from: 50000, to: 56000 } },
        { id: 'c-htj', name: '皇太极', fate: '出奔漠北', dead: false, side: '明' },
        [['c-htj', '明', true, 35], ['c-ds', '明', false, 35], ['c-dge', '明', false, 25], ['c-wz2', '明', false, 25]], 1, 1, 1, 1, 2, 'r5']]);
  });

  await test('灭亡不落的：认不出、同名的势力；玩家那一方（旧档势力上没有玩家标记的，照玩家信息里写的势力认）；没编号的；怎么亡的写错；被征服没写亡于谁、崩解写了亡于谁、亡于谁认不出、同名、是自己；出逃的人不成列、认不出、同名、已殁、不是那一方的、写两遍；缺缘由。世界原样，账簿不记', async () => {
    const c = load();
    c.GM.facs.push({ id: 'f-kq2', name: '科尔沁' }, { name: '察哈尔', leader: '林丹汗' });
    const d = direct(c, 'fall');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '后金', how: '被征服', by: '明', reason: '后金土崩' }, input)); return [r.ok, r.changed, r.reason || r.text]; };
    eq(said({ faction: '后晋' }), [false, false, '未找到势力「后晋」；近似：后金。这笔不落']);
    eq(said({ faction: '科尔沁' }), [false, false, '各势力里有2个「科尔沁」：科尔沁〔f-kq〕；科尔沁〔f-kq2〕。这笔不落']);
    eq(said({ faction: 'f-kq2' }), [false, false, '势力册里还有同名的 科尔沁〔f-kq〕。灭亡落账照名号认势力，分不清是哪一个，这笔不落']);
    eq(said({ faction: '明', by: '后金' }), [false, false, '明〔f-ming〕是玩家那一方，不许灭：玩家那一方亡了照终局办，不经写口。这笔不落']);
    delete fac(c, '明').isPlayer; c.P.playerInfo.factionName = '明';
    eq(said({ faction: '明', by: '后金' }), [false, false, '明〔f-ming〕是玩家那一方，不许灭：玩家那一方亡了照终局办，不经写口。这笔不落']);
    fac(c, '明').isPlayer = true; delete c.P.playerInfo.factionName;
    eq(said({ faction: '察哈尔' }), [false, false, '察哈尔在势力册里没有编号，灭亡落账注销不了，这笔不落']);
    eq(said({ how: '亡了' }), [false, false, '怎么亡的要写被征服、被并入、内部崩解、分崩离析、被取代之一，这笔不落']);
    eq(said({ by: ' ' }), [false, false, '被征服的要写亡于谁（编号或全名），这笔不落']);
    eq(said({ how: '内部崩解' }), [false, false, '内部崩解的不写亡于谁：被别的势力打下来的写被征服，并进去的写被并入，叫别的势力取而代之的写被取代。这笔不落']);
    eq(said({ by: '大明' }), [false, false, '亡于谁：未找到势力「大明」；近似：明。这笔不落']);
    eq(said({ by: 'f-kq' }), [false, false, '亡于谁：势力册里还有同名的 科尔沁〔f-kq2〕。灭亡落账照名号认势力，分不清是哪一个，这笔不落']);
    eq(said({ by: '后金' }), [false, false, '亡于谁写的就是后金自己，这笔不落']);
    eq(said({ fled: '皇太极' }), [false, false, '出逃的人写成一列（编号或全名），这笔不落']);
    eq(said({ fled: ['黄太极'] }), [false, false, '出逃的人：未找到「黄太极」；近似：皇太极（后金·大汗）。这笔不落']);
    eq(said({ fled: ['c-wz2'] }), [false, false, '出逃的人：名册里还有同名的 王忠（明·知县）〔c-wz1〕。落账照名字认出逃的人，分不清是哪一位，这笔不落']);
    eq(said({ fled: ['努尔哈赤'] }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁，逃不了。这笔不落']);
    eq(said({ fled: ['毛文龙'] }), [false, false, '毛文龙（明·东江总兵）不是后金的人，出逃的人写亡了的那一方的。这笔不落']);
    eq(said({ fled: ['皇太极', 'c-htj'] }), [false, false, '出逃的人里皇太极（后金·大汗）写了两遍，这笔不落']);
    eq(said({ reason: ' ' }), [false, false, '缺缘由，这笔不落']);
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
  });

  await test('内部崩解的：人归无所属，地盘空出，首领是别的方的人的归属不动；被取代的亡于谁只记进事件簿，人、地盘不随它走。亡了再写一次认不出，不会落两次', async () => {
    const c = load();
    c.GM._provinceToFaction = { '皮岛': '东江镇' };
    c.GM.chars.push({ id: 'c-kyd', name: '孔有德', alive: true, title: '参将', faction: '东江镇', loyalty: 40 });
    const d = direct(c, 'fall');
    const a = d.call({ faction: '东江镇', how: '内部崩解', fate: '被袁崇焕斩于双岛', reason: '毛文龙被斩，东江诸将星散' });
    need(a.ok && a.changed && a.text === '东江镇〔f-dj〕亡了：内部崩解。东江镇的人散了，归无所属：孔有德（1 位）。' +
      '首领毛文龙：下落记「被袁崇焕斩于双岛」，只进事件簿（人怎样以名册为准，死了的另调生死）；眼下在世，归明。地盘 1 处空出，归谁另写。\n记在 m1「甲」下。', a.text || a.reason);
    need(!fac(c, '东江镇'), '东江镇出了势力册');
    eq([person(c, '孔有德').faction, person(c, '孔有德').loyalty, person(c, '毛文龙').faction, c.GM._provinceToFaction], ['', 40, '明', {}]);
    const again = d.call({ faction: '东江镇', how: '内部崩解', reason: '再写一次' });
    eq([again.ok, again.changed, again.reason], [false, false, '未找到势力「东江镇」；各势力里没有相近的名字。这笔不落']);
    const b = d.call({ faction: '建州旧部', how: '被取代', by: '后金', reason: '旧部尽归后金' });
    need(b.ok && b.changed && b.text === '建州旧部〔f-jz〕亡了：被取代，亡于后金。后金只记进事件簿，人、地盘不随它走，要归它的另写。建州旧部名下没有在世的人。首领努尔哈赤：眼下已殁。\n记在 m1「甲」下。', b.text || b.reason);
    eq([!!fac(c, '建州旧部'), fac(c, '后金').strength], [false, 60]);
    need(c.events.includes('势力：【势力覆灭】建州旧部被取代（为后金所终）：旧部尽归后金'), c.events.join('\n'));
    eq(d.w.book.size(), 2);
  });

  await test('亡于谁、亡国的实力已压到 0 的照 0 算（不当成没记、照 50、30 算）', async () => {
    const c = load();
    fallWorld(c);
    Object.assign(fac(c, '明'), { strength: 0 });
    Object.assign(fac(c, '后金'), { strength: 0 });
    const r = direct(c, 'fall').call({ faction: '后金', how: '被征服', by: '明', reason: '后金土崩' });
    need(r.ok && r.changed && r.text.includes('明实力 0 → 0，兵马 50000 → 56000。'), r.text || r.reason);
    eq(fac(c, '明').strength, 0);
  });

  await test('消长落账（回写那段）：实力、财力记 0 的照 0 起算（不当成没记、照 50 算）；实力 0 再往下压照覆灭那条办', async () => {
    const c = load();
    Object.assign(fac(c, '东江镇'), { economy: 0 });
    Object.assign(fac(c, '后金'), { strength: 0 });
    Object.assign(fac(c, '科尔沁'), { strength: 0 });
    const land = c.TM.Endturn.AI.apply.landFactionChanges;
    eq(land({ name: '东江镇', economy_delta: 4, reason: '屯田' }), true);
    eq(land({ name: '后金', strength_delta: 5, reason: '收拾残部' }), true);
    eq([fac(c, '东江镇').economy, fac(c, '后金').strength], [4, 5]);
    eq(land({ name: '科尔沁', strength_delta: -5, reason: '再败' }), true);
    need(!fac(c, '科尔沁'), '实力 0 再往下压，照覆灭那条注销');
  });

  await test('灭亡落账器没落成的整笔不落：落法没装上；落了一半出错（事件簿记不上）整批回滚，势力、人、军、战事、地盘都原样，账簿不记', async () => {
    const c = load();
    fallWorld(c);
    const d = direct(c, 'fall');
    const before = snap(c);
    delete c.TM.Endturn.AI.apply.landFactionDissolve;
    const r = d.call({ faction: '后金', how: '被征服', by: '明', reason: '后金土崩' });
    need(!r.ok && r.reason === '落账没收，整笔没落：灭亡落账没装上', r.reason);
    need(snap(c) === before, '世界原样');
    const c2 = load();
    fallWorld(c2);
    const d2 = direct(c2, 'fall');
    const before2 = snap(c2);
    let half = null; // 出错那一刻势力已注销、人已归了明、军已除去：是落了一半再回滚
    c2.addEB = () => { half = [!!fac(c2, '后金'), person(c2, '代善').faction, c2.GM.armies.length]; throw new Error('事件簿记不上'); };
    const r2 = d2.call({ faction: '后金', how: '被征服', by: '明', reason: '后金土崩' });
    need(!r2.ok && r2.reason === '落账没收，整笔没落：事件簿记不上', r2.reason);
    eq(half, [false, '明', 1]);
    need(snap(c2) === before2, '世界原样');
    eq([d.w.book.size(), d2.w.book.size()], [0, 0]);
  });

  await test('不设开关的批（过回合的主写回）落账器照旧不落灭亡：过回合由回写那段落，免得各落一次', async () => {
    const c = load();
    c.applyAITurnChanges({ faction_dissolve: [{ name: '后金', cause: 'conquered', conqueror: '明', reason: '后金土崩' }] });
    need(!!fac(c, '后金'), '不设开关不落灭亡');
    eq([person(c, '代善').faction, fac(c, '明').strength], ['后金', 80]);
  });

  await test('灭亡先看后写：亡国、亡于谁、出逃的人没看过就写，这笔先不落，回执给几样的现值；看过以后照落', async () => {
    const c = load();
    const d = direct(c, 'fall');
    const input = { faction: '后金', how: '被征服', by: '明', fled: ['皇太极'], reason: '后金土崩' };
    const a = d.call(input, { look: false });
    need(!a.ok && a.reason === '写前先看，这笔先不落。现值：后金〔f-hj〕：首领皇太极，继统稳定 40，实力 60，财力未记（这次对话里你还没看过）；明〔f-ming〕：首领朱由检，继统稳定未记，实力 80，财力未记（这次对话里你还没看过）；' +
      '皇太极（后金·大汗）〔c-htj〕：在世（这次对话里你还没看过）。照现值再写一次就落', a.reason);
    need(!!fac(c, '后金'), '先不落');
    const b = d.call(input, { look: false });
    need(b.ok && b.changed && b.text.startsWith('后金〔f-hj〕亡了：被征服，亡于明。'), b.text || b.reason);
  });

  await test('消长经写口落账：查过势力再写；实力、财力照轻重折算，回执写前后实数（没记的写未记），实力记一笔变化；账簿记在那件下，带增减', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { ref: 'fac:后金' }]]),
      m.use([['fortune', { faction: '后金', strength: '降', strengthDegree: '中', economy: '升', economyDegree: '轻', reason: '宁远一败，退保沈阳；掠得辽东粮草' }]]),
      m.use([['close', { id: 'm1', account: '后金受挫' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url);
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '后金动向' }], firstMessage: '这次推演的案单：\n- m1「后金动向」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'fortune');
    eq(rows.map((x) => x.tag), ['已落']);
    need(rows[0].content === '【回执 r3·已落】后金·实力 60 → 55（降·中）；财力 未记 → 52（升·轻）。\n记在 m1「后金动向」下。', rows[0].content);
    eq([fac(c, '后金').strength, fac(c, '后金').economy], [55, 52]);
    eq(plain(c.GM.turnChanges.factions), [{ name: '后金', changes: [{ field: 'strength', oldValue: 60, newValue: 55, reason: '宁远一败，退保沈阳；掠得辽东粮草' }] }]);
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.faction, e.items, e.unchanged, e.moves, e.receipt]), [['fortune', 'faction_changes', { id: 'f-hj', name: '后金' },
      [{ what: '实力', dir: '降', degree: '中', from: 60, to: 55 }, { what: '财力', dir: '升', degree: '轻', from: null, to: 52 }], [],
      [{ what: 'fac:f-hj·实力', dir: -1, text: '后金实力降（中）' }, { what: 'fac:f-hj·财力', dir: 1, text: '后金财力升（轻）' }], 'r3']]);
  });

  await test('消长不落的：认不出、同名、已覆灭（实力 0 或标了覆灭）、方向轻重写错写缺、缺缘由、会战已扣过实力再往下扣、压到 0（亡国写 fall），世界原样，账簿不记；到顶的回没有改动', async () => {
    const c = load();
    Object.assign(fac(c, '土默特'), { strength: 0 });
    Object.assign(fac(c, '建州旧部'), { strength: 20, destroyed: true });
    Object.assign(fac(c, '东江镇'), { strength: 5 });
    Object.assign(fac(c, '明'), { strength: 100, economy: 0 });
    c.GM.facs.push({ id: 'f-kq2', name: '科尔沁', leader: '' });
    c.GM._battleSettledFactions = [{ faction: '后金', turn: 5, strengthDelta: -5 }];
    const d = direct(c, 'fortune');
    const before = snap(c);
    const no = (input, reason) => { const r = d.call(input); need(!r.ok && !r.changed && r.reason === reason, JSON.stringify(input) + ' → ' + r.reason); };
    no({ faction: '大清', strength: '升', strengthDegree: '轻', reason: 'x' }, '未找到势力「大清」；各势力里没有相近的名字。这笔不落');
    no({ faction: 'f-kq', strength: '升', strengthDegree: '轻', reason: 'x' }, '势力册里还有同名的 科尔沁〔f-kq2〕。消长落账照名号认势力，分不清是哪一个，这笔不落');
    no({ faction: '土默特', strength: '升', strengthDegree: '轻', reason: 'x' }, '土默特〔f-tm〕实力已是 0，照规矩算已覆灭，消长不落');
    no({ faction: '建州旧部', economy: '升', economyDegree: '轻', reason: 'x' }, '建州旧部〔f-jz〕已覆灭，消长不落');
    no({ faction: '后金', strength: '涨', strengthDegree: '轻', reason: 'x' }, '实力往哪边动写「升」或「降」，这笔不落');
    no({ faction: '后金', strength: '降', reason: 'x' }, '写了实力降，要写动多少：轻、中、重、极之一，这笔不落');
    no({ faction: '后金', economyDegree: '轻', reason: 'x' }, '写了财力的轻重，没写往哪边动（升、降），这笔不落');
    no({ faction: '后金', reason: 'x' }, '实力、财力至少写一样往哪边动，这笔不落');
    no({ faction: '后金', strength: '升', strengthDegree: '轻', reason: ' ' }, '缺缘由，这笔不落');
    no({ faction: '后金', strength: '降', strengthDegree: '轻', economy: '升', economyDegree: '轻', reason: '再败' }, '后金这回合的实力已由军务结算（会战里扣过了），再往下扣是双算，这笔不落；财力那样单写');
    no({ faction: '东江镇', strength: '降', strengthDegree: '重', reason: '孤悬海外，粮尽兵散' },
      '东江镇实力 5，降·重压下去就到 0 了：实力压到 0 就是亡了，消长不落。亡国写 fall（亡于谁，人、地盘怎么走都在那里写）；没亡的少压一点');
    const top = d.call({ faction: '明', strength: '升', strengthDegree: '轻', reason: '中兴' });
    need(top.ok && !top.changed && top.text === '明实力已是 100，没有改动', JSON.stringify(top));
    const bottom = d.call({ faction: '明', economy: '降', economyDegree: '轻', reason: '加派' });
    need(bottom.ok && !bottom.changed && bottom.text === '明财力已是 0，没有改动', JSON.stringify(bottom));
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
    const up = d.call({ faction: '后金', strength: '升', strengthDegree: '轻', economy: '降', economyDegree: '轻', reason: '收拾残部，粮道被断' });
    need(up.changed && up.text.startsWith('后金·实力 60 → 62（升·轻）；财力 未记 → 48（降·轻）。'), up.text || up.reason);
  });

  await test('消长照此局的钳制落、回执写实数；没记实力的照落账的起算；到顶的那一样不动、另一样照落；玩家那一方也照办', async () => {
    const c = load();
    c.P.conf = { gameMode: 'strict_hist' };
    Object.assign(fac(c, '东江镇'), { economy: 100 });
    Object.assign(fac(c, '后金'), { economy: 95 });
    Object.assign(fac(c, '科尔沁'), { economy: 3 });
    const d = direct(c, 'fortune');
    const a = d.call({ faction: '后金', strength: '降', strengthDegree: '极', economy: '升', economyDegree: '重', reason: '大凌河之败，掠得关内财货' });
    need(a.changed && a.text === '后金·实力 60 → 50（降·极，此局一笔至多动 10）；财力 95 → 100（升·重）。\n记在 m1「甲」下。', a.text || a.reason);
    const b = d.call({ faction: '科尔沁', strength: '升', strengthDegree: '轻', economy: '降', economyDegree: '中', reason: '诸部来附，牧场遭灾' });
    need(b.changed && b.text.startsWith('科尔沁·实力 未记 → 52（升·轻）；财力 3 → 0（降·中）。'), b.text || b.reason);
    const e = d.call({ faction: '东江镇', strength: '升', strengthDegree: '轻', economy: '升', economyDegree: '中', reason: '海上互市' });
    need(e.changed && e.text.startsWith('东江镇·实力 30 → 32（升·轻）。财力已是 100，这一样没有改动。'), e.text || e.reason);
    eq(plain(d.w.book.of('m1'))[2].unchanged, ['财力已是 100']);
    const p = d.call({ faction: '明', strength: '降', strengthDegree: '中', economy: '降', economyDegree: '重', reason: '辽饷加派，民力凋敝' });
    need(p.changed && p.text.startsWith('明·实力 80 → 75（降·中）；财力 未记 → 40（降·重）。'), p.text || p.reason);
  });

  await test('消长同件同向先不落：同一势力同一样同方向再写拦下、列出已落那笔；写明另一笔照落；别的一样、反向照落', async () => {
    const c = load();
    const d = direct(c, 'fortune');
    need(d.call({ faction: '后金', strength: '降', strengthDegree: '轻', reason: '宁远之败' }).changed, '头一笔照落');
    const dup = d.call({ faction: 'f-hj', strength: '降', strengthDegree: '中', reason: '宁远之败' });
    need(!dup.changed && dup.reason === '疑似重复，这笔先不落：m1 下已落过同一样、同一方向的——x1 fortune：后金实力降（轻）。是同一笔就不用再写；真是另一笔，在 again 写明缘由再调', dup.reason);
    eq(fac(c, '后金').strength, 58);
    need(d.call({ faction: '后金', economy: '降', economyDegree: '轻', reason: '粮道被断' }).changed, '别的一样照落');
    need(d.call({ faction: '后金', strength: '升', strengthDegree: '轻', reason: '收拾残部' }).changed, '反向照落');
    const again = d.call({ faction: '后金', strength: '降', strengthDegree: '中', reason: '锦州又败', again: '宁远之后又败于锦州，是另一仗' });
    need(again.changed, again.reason);
    eq(fac(c, '后金').strength, 55);
    eq(plain(d.w.book.of('m1')).map((e) => e.again || ''), ['', '', '', '宁远之后又败于锦州，是另一仗']);
  });

  await test('消长落账器没落成的整笔不落（落法没装上；落了一半出错整批回滚，账簿不记）；不设开关的批（过回合的主写回）落账器照旧不落消长', async () => {
    const c = load();
    const d = direct(c, 'fortune');
    const before = snap(c);
    delete c.TM.Endturn.AI.apply.landFactionChanges;
    const r = d.call({ faction: '后金', strength: '降', strengthDegree: '中', reason: '宁远之败' });
    need(!r.ok && r.reason === '落账没收，整笔没落：消长落账没装上', r.reason);
    need(snap(c) === before, '世界原样');
    const c2 = load();
    const d2 = direct(c2, 'fortune');
    const before2 = snap(c2);
    let half = null; // 出错那一刻实力已改：是落了一半再回滚
    c2.recordChange = () => { half = fac(c2, '后金').strength; throw new Error('变化记不上'); };
    const r2 = d2.call({ faction: '后金', strength: '降', strengthDegree: '中', reason: '宁远之败' });
    need(!r2.ok && r2.reason === '落账没收，整笔没落：变化记不上', r2.reason);
    eq(half, 55);
    need(snap(c2) === before2, '世界原样');
    eq([d.w.book.size(), d2.w.book.size()], [0, 0]);
    const c3 = load();
    c3.applyAITurnChanges({ faction_changes: [{ name: '后金', strength_delta: -5, reason: '宁远之败' }] });
    eq(fac(c3, '后金').strength, 60);
  });

  await test('玩家那一方不因消长覆灭（同灭亡：不得灭玩家势力）：回写那段实力压不到 0、止于 1，实力已是 0 的不注销；写口照此回话，不叫写灭亡', async () => {
    const c = load();
    const land = c.TM.Endturn.AI.apply.landFactionChanges;
    Object.assign(fac(c, '明'), { strength: 3 });
    eq(land({ name: '明', strength_delta: -10, reason: '流寇四起' }), true);
    eq([fac(c, '明').strength, !!fac(c, '明').destroyed], [1, false]);
    Object.assign(fac(c, '明'), { strength: 0 });
    eq(land({ name: '明', economy_delta: 4, reason: '开海' }), true);
    eq([fac(c, '明').strength, fac(c, '明').economy, !!fac(c, '明').destroyed], [0, 54, false]);
    eq(land({ name: '明', strength_delta: -5, reason: '又败' }), true);
    eq([fac(c, '明').strength, !!fac(c, '明').destroyed], [0, false]); // 原已不到 1 的照原数，不往上抬
    const c2 = load();
    Object.assign(fac(c2, '明'), { strength: 3 });
    const d = direct(c2, 'fortune');
    const a = d.call({ faction: '明', strength: '降', strengthDegree: '重', reason: '流寇四起' });
    need(a.changed && a.text.startsWith('明·实力 3 → 1（降·重，玩家那一方实力压不到 0，止于 1）。'), a.text || a.reason);
    const b = d.call({ faction: '明', strength: '降', strengthDegree: '轻', reason: '又失一府', again: '另一府' });
    need(b.ok && !b.changed && b.text === '明实力已是 1，玩家那一方压不到 0，没有改动', JSON.stringify(b));
    Object.assign(fac(c2, '明'), { strength: 0 });
    const e = d.call({ faction: '明', economy: '升', economyDegree: '轻', reason: '开海' });
    need(e.changed && e.text.startsWith('明·财力 未记 → 52（升·轻）。'), e.text || e.reason);
    const f = d.call({ faction: '明', strength: '升', strengthDegree: '轻', reason: '收拾人心' });
    need(f.changed && f.text.startsWith('明·实力 0 → 2（升·轻）。'), f.text || f.reason);
    need(!!fac(c2, '明') && !fac(c2, '明').destroyed, '明还在');
  });

  await test('旧档的玩家那一方（势力上没有玩家标记，只在玩家资料里记了势力编号）各处一样认（Codex 12-13 审出：消长那段只认标记，实力压到 0 就把它注销了）：回写那段实力止于 1、已是 0 的不注销，回写写灭亡的不落；写口照此回话', async () => {
    const old = (c) => { delete fac(c, '明').isPlayer; c.P.playerInfo.factionId = 'f-ming'; return c; };
    const c = old(load());
    const land = c.TM.Endturn.AI.apply.landFactionChanges;
    Object.assign(fac(c, '明'), { strength: 3 });
    eq(land({ name: '明', strength_delta: -10, reason: '流寇四起' }), true);
    eq([fac(c, '明').strength, !!fac(c, '明').destroyed], [1, false]);
    Object.assign(fac(c, '明'), { strength: 0 });
    eq(land({ name: '明', strength_delta: -5, reason: '又败' }), true);
    eq([fac(c, '明') && fac(c, '明').strength, !!(fac(c, '明') && fac(c, '明').destroyed)], [0, false]);
    need(c.TM.Endturn.AI.apply.landFactionDissolve({ name: '明', cause: 'collapsed', reason: '天下大乱' }) === undefined, '回写写灭亡的不落');
    need(!!fac(c, '明') && !fac(c, '明').destroyed && !fac(c, '明')._dissolvedTurn, '明还在');
    const c2 = old(load());
    Object.assign(fac(c2, '明'), { strength: 3 });
    const d = direct(c2, 'fortune');
    const a = d.call({ faction: '明', strength: '降', strengthDegree: '重', reason: '流寇四起' });
    need(a.changed && a.text.startsWith('明·实力 3 → 1（降·重，玩家那一方实力压不到 0，止于 1）。'), a.text || a.reason);
    const b = d.call({ faction: '明', strength: '降', strengthDegree: '轻', reason: '又失一府', again: '另一府' });
    need(b.ok && !b.changed && b.text === '明实力已是 1，玩家那一方压不到 0，没有改动', JSON.stringify(b));
  });

  await test('消长先看后写：势力没看过就写，这笔先不落，回执给现值（带实力、财力）；看过以后照落', async () => {
    const c = load();
    const d = direct(c, 'fortune');
    const input = { faction: '后金', economy: '升', economyDegree: '中', reason: '互市' };
    const a = d.call(input, { look: false });
    need(!a.ok && a.reason === '写前先看，这笔先不落。现值：后金〔f-hj〕：首领皇太极，继统稳定 40，实力 60，财力未记（这次对话里你还没看过）。照现值再写一次就落', a.reason);
    const b = d.call(input, { look: false });
    need(b.ok && b.changed && b.text.startsWith('后金·财力 未记 → 55（升·中）。'), b.text || b.reason);
  });

  await test('和战·关系经写口落账：查过两方再写；唯一关系账和列表读口一致，种类照旧，关系史、事件簿各记一笔；对玩家关系取本向，不另落消长；回执写前后实数，账簿记在那件下', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { ref: 'pair:明|后金' }]]),
      m.use([['diplomacy', { faction: '后金', other: '明', kind: '交恶', degree: '重', reason: '己巳之变，后金破关南下' }]]),
      m.use([['close', { id: 'm1', account: '后金与明交恶' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url);
    relWorld(c);
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '辽事' }], firstMessage: '这次推演的案单：\n- m1「辽事」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const peeks = plain(f.run.receipts()).filter((x) => x.tool === 'peek').map((x) => x.content);
    need(peeks[0].endsWith('后金〔f-hj〕与明〔f-ming〕：关系 -40（hostile）；后金对玩家那一方 -40'), peeks[0]);
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'diplomacy');
    eq(rows.map((x) => x.tag), ['已落']);
    need(rows[0].content === '【回执 r3·已落】后金与明·关系 -40 → -50（交恶·重）。后金对玩家那一方 -40 → -50。\n记在 m1「辽事」下。', rows[0].content);
    eq(rel(c, '后金', '明'), [-50, -50, -50, -50]);
    const map = c.GM.factionRelationsMap;
    eq([map['后金']['明'].type, map['明']['后金'].type, c.GM.factionRelations[0].type], ['hostile', 'hostile', 'hostile']);
    eq([map['后金']['明'].historicalEvents, map['明']['后金'].historicalEvents].map((h) => h[h.length - 1]),
      [{ turn: 5, event: '己巳之变，后金破关南下', delta: -10 }, { turn: 5, event: '己巳之变，后金破关南下', delta: -10 }]);
    need(c.events.includes('外交：后金↔明 恶化：己巳之变，后金破关南下'), c.events.join('\n'));
    eq([fac(c, '后金').playerRelation, fac(c, '明').playerRelation], [-50, null]);
    eq([map['后金']['明'].historicalEvents.length, map['明']['后金'].historicalEvents.length], [1,1]);
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.sides, e.kind, e.degree, e.relation, e.player, e.receipt, e.moves]),
      [['diplomacy', 'faction_relation_shift', [{ id: 'f-hj', name: '后金' }, { id: 'f-ming', name: '明' }], '交恶', '重', { from: -40, to: -50, reverse: -40 },
        { faction: { id: 'f-hj', name: '后金' }, from: -40, to: -50, row: null }, 'r3',
        [{ what: 'pair:f-hj|f-ming·关系', dir: -1, text: '后金与明交恶（重）' }]]]);
  });

  await test('和战不落的：认不出、同名的势力；两方写成同一个；已覆灭的（实力 0 或标了覆灭）；哪种、轻重写错写缺，缺缘由。世界原样', async () => {
    const c = load();
    relWorld(c);
    c.GM.facs.push({ id: 'f-dj2', name: '东江镇', strength: 10 });
    Object.assign(fac(c, '科尔沁'), { strength: 0 });
    fac(c, '建州旧部').destroyed = true;
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '后金', other: '明', kind: '交恶', degree: '中', reason: '边衅' }, input)); need(!r.ok && !r.changed, JSON.stringify(r)); return r.reason; };
    eq(said({ other: '大明' }), '另一方：未找到势力「大明」；近似：明。这笔不落');
    eq(said({ faction: 'f-dj' }), '势力册里还有同名的 东江镇〔f-dj2〕。关系落账照名号认势力，分不清是哪一个，这笔不落');
    eq(said({ other: 'f-hj' }), '两方写的都是后金〔f-hj〕，自己对自己没有和战可言，这笔不落');
    eq(said({ other: '科尔沁' }), '科尔沁〔f-kq〕实力已是 0，照规矩算已覆灭，和战不落');
    eq(said({ faction: '建州旧部' }), '建州旧部〔f-jz〕已覆灭，和战不落');
    eq(said({ kind: '结盟' }), '哪种要写交好、交恶、宣战、讲和、立约、毁约、称臣、脱离、改贡之一，这笔不落');
    eq(said({ casusBelli: '边境争端', breach: '不顾' }), '交恶不写 casusBelli、breach（casusBelli、breach 是宣战写的），这笔不落');
    eq(said({ pact: '同盟', months: 12 }), '交恶不写 pact、months（pact 是立约、毁约写的，months 是立约写的），这笔不落');
    eq(said({ degree: '' }), '写了交恶，要写动多少：轻、中、重、极之一，这笔不落');
    eq(said({ reason: ' ' }), '缺缘由，这笔不落');
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
  });

  await test('两方都不是玩家那一方的只动关系；新表没有、旧表有的照旧表那条起算（落账补进新表），都没记的照 0 起算，回执写未记；两向不一时，照本向各自起算并分别写明结果', async () => {
    const c = load();
    relWorld(c);
    c.GM.factionRelations.push({ from: '后金', to: '科尔沁', type: 'alliance', value: 30 }); // 旧表有、新表没有
    c.GM.factionRelationsMap['后金']['明'].value = -20; // 新表两向不一（只写一向的老路子留下的）
    const d = direct(c, 'diplomacy');
    const now = (ref) => c.TM.Referee.Writes.now(ref).text;
    eq([now('pair:f-kq|后金'), now('pair:东江镇|科尔沁'), now('pair:f-ming|f-hj')], ['后金〔f-hj〕与科尔沁〔f-kq〕：关系 30（alliance）', '东江镇〔f-dj〕与科尔沁〔f-kq〕：关系未记',
      '后金〔f-hj〕与明〔f-ming〕：关系 后金→明 -20（hostile），明→后金 -40（hostile）；后金对玩家那一方 -20']);
    eq(['pair:后金|f-hj', 'pair:后金', 'pair:后金|大明'].map((ref) => c.TM.Referee.Writes.now(ref)), [null, null, null]); // 两方是同一个、少一方、认不出的，认不出
    const a = d.call({ faction: '科尔沁', other: '后金', kind: '交好', degree: '轻', reason: '联姻' });
    need(a.changed && a.text.startsWith('科尔沁与后金·关系 30 → 32（交好·轻）。\n记在'), a.text || a.reason);
    eq(rel(c, '后金', '科尔沁'), [32, 32, 32, 32]);
    const b = d.call({ faction: '东江镇', other: '科尔沁', kind: '交恶', degree: '中', reason: '东江镇袭扰' });
    need(b.changed && b.text.startsWith('东江镇与科尔沁·关系 未记 → -5（交恶·中）。\n记在'), b.text || b.reason);
    eq(rel(c, '东江镇', '科尔沁'), [-5, -5, -5, -5]);
    eq([fac(c,'后金').playerRelation,fac(c,'科尔沁').playerRelation,fac(c,'东江镇').playerRelation],[-20,null,null]);
    const e = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '轻', reason: '边衅' });
    need(e.changed && e.text.startsWith('后金与明·关系 后金→明 -20 → -22，明→后金 -40 → -42（交恶·轻）。后金对玩家那一方 -20 → -22。\n记在'), e.text || e.reason);
    eq(rel(c, '后金', '明'), [-22, -42, -22, -42]);
    c.setFactionRelation('明','后金',{value:-22,type:'rival'},{mirror:false}); // 两向数一样、种类不一
    eq(now('pair:后金|明'), '后金〔f-hj〕与明〔f-ming〕：关系 后金→明 -22（hostile），明→后金 -22（rival）；后金对玩家那一方 -22');
  });

  await test('和战到头的：两向都到头不改；一向到头，另一向仍照自己的数变；旧档超界不能另开第二个值', async () => {
    const c = load();
    relWorld(c);
    const d = direct(c, 'diplomacy');
    c.setFactionRelation('后金', '明', { value: -95 }, { mirror: true });
    c.setFactionRelation('后金','明',{value:-100},{mirror:false});
    const a = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '重', reason: '屠城' });
    need(a.changed && a.text.startsWith('后金与明·关系 后金→明已是 -100，明→后金 -95 → -100（交恶·重）。后金对玩家那一方已是 -100，这一样没有改动。\n记在'), a.text || a.reason);
    eq([fac(c, '后金').playerRelation, plain(d.w.book.of('m1'))[0].player.row], [-100, null]);
    c.setFactionRelation('后金','明',{value:-85},{mirror:false});
    const b = d.call({ faction: '明', other: '后金', kind: '交恶', degree: '中', reason: '掠人口', again: '另一桩' });
    need(b.changed && b.text.startsWith('明与后金·关系 明→后金已是 -100，后金→明 -85 → -90（交恶·中）。后金对玩家那一方 -85 → -90。\n记在'), b.text || b.reason);
    eq([rel(c, '后金', '明'), fac(c, '后金').playerRelation], [[-90, -100, -90, -100], -90]);
    c.setFactionRelation('后金','明',{value:-100},{mirror:false});
    const e = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '轻', reason: '又一桩', again: '又一桩' });
    need(e.ok && !e.changed && e.text === '后金与明关系已是 -100，后金对玩家那一方已是 -100，没有改动', JSON.stringify(e));
    c.setFactionRelation('后金', '明', { value: -50 }, { mirror: true });
    Object.defineProperty(fac(c,'后金'),'playerRelation',{configurable:true,enumerable:true,value:-120}); // 旧档超界且与已有方向冲突
    c.TM.Factions.migratePerspective(c.GM,c.P);
    const g = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '轻', reason: '再一桩', again: '再一桩' });
    need(g.changed && g.text.startsWith('后金与明·关系 -50 → -52（交恶·轻）。后金对玩家那一方 -50 → -52。\n记在'), g.text || g.reason);
    eq(fac(c, '后金').playerRelation, -52);
    c.setFactionRelation('东江镇', '科尔沁', { value: 100 }, { mirror: true });
    const h = d.call({ faction: '东江镇', other: '科尔沁', kind: '交好', degree: '极', reason: '盟誓' });
    need(h.ok && !h.changed && h.text === '东江镇与科尔沁关系已是 100，没有改动', JSON.stringify(h));
    Object.assign(c.GM.factionRelationsMap['后金']['明'], { value: -100 });
    Object.assign(c.GM.factionRelationsMap['明']['后金'], { value: -80 }); // 两向不一，这一向到头了、那一向没有
    const k = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '轻', reason: '又起衅', again: '又起衅' });
    need(k.changed && k.text.startsWith('后金与明·关系 后金→明已是 -100，明→后金 -80 → -82（交恶·轻）。后金对玩家那一方已是 -100，这一样没有改动。\n记在'), k.text || k.reason);
    eq(rel(c, '后金', '明').slice(0, 2), [-100, -82]);
  });

  await test('对玩家那一方的关系记的不是数的（天启官方剧本记「未定」、旧档记成字串）照数起算：交好不再反压到 -100，也不写进 NaN（Codex 12-13 审出）', async () => {
    const c = load();
    fac(c,'后金').playerRelation = '-30';
    fac(c,'科尔沁').playerRelation = '未定';
    c.TM.Factions.migratePerspective(c.GM,c.P);
    const d = direct(c, 'diplomacy');
    const a = d.call({ faction: '后金', other: '明', kind: '交好', degree: '重', reason: '遣使议和' });
    need(a.changed && a.text.startsWith('后金与明·关系 后金→明 -30 → -20，明→后金 未记 → -20（交好·重）。后金对玩家那一方 -30 → -20。\n记在'), a.text || a.reason);
    eq(fac(c,'后金').playerRelation,-20);
    const b = d.call({ faction: '明', other: '科尔沁', kind: '交好', degree: '中', reason: '开关互市' });
    need(b.changed && b.text.startsWith('明与科尔沁·关系 未记 → 5（交好·中）。科尔沁对玩家那一方 未记 → 5。\n记在'), b.text || b.reason);
    eq(fac(c,'科尔沁').playerRelation,5);
  });

  await test('旧档的关系表只记信任、敌意没记数的，交好照扁平表那条起算（不照 0 起算把 60 压成 10）；旧档「甲->乙」键记的数，现值照它读（Codex 12-13 审出）', async () => {
    const c = load();
    c.GM.factionRelations = [{ from: '后金', to: '科尔沁', type: 'alliance', value: 60 }];
    c.GM.factionRelationsMap = { '后金': { '科尔沁': { trust: 80, hostility: 0 } }, '科尔沁': { '后金': { trust: 80, hostility: 0 } }, '东江镇->科尔沁': { value: 50 } };
    const d = direct(c, 'diplomacy');
    const now = (ref) => c.TM.Referee.Writes.now(ref).text;
    const before=snap(c);
    // 旧剧本双向标签不等于正式盟约。两向只有信任的格不应吞掉平表的类型。
    eq([now('pair:后金|科尔沁'), now('pair:东江镇|科尔沁')], ['后金〔f-hj〕与科尔沁〔f-kq〕：关系 60（alliance）', '东江镇〔f-dj〕与科尔沁〔f-kq〕：关系 东江镇→科尔沁 50，科尔沁→东江镇未记']);
    eq(snap(c),before);
    eq(c.TreatySystem.between('后金','科尔沁'),[]);
    const a = d.call({ faction: '科尔沁', other: '后金', kind: '交好', degree: '重', reason: '联姻' });
    need(a.changed && a.text.startsWith('科尔沁与后金·关系 60 → 70（交好·重）。\n记在'), a.text || a.reason);
    eq(rel(c, '后金', '科尔沁'), [70, 70, 70, 70]);
    eq([c.getFactionRelation('后金','科尔沁').type,c.getFactionRelation('科尔沁','后金').type],['alliance','alliance']);
    eq(c.TreatySystem.between('后金','科尔沁'),[]);
    eq(c.TreatySystem.alliesOf(c.GM.facs[1],c.GM),[]);
    const b = d.call({ faction: '东江镇', other: '科尔沁', kind: '交好', degree: '轻', reason: '互市' });
    need(b.changed && b.text.startsWith('东江镇与科尔沁·关系 东江镇→科尔沁 50 → 52，科尔沁→东江镇 未记 → 52（交好·轻）。\n记在'), b.text || b.reason);
    eq(rel(c, '东江镇', '科尔沁'), [52, 52, 52, 52]);
  });

  await test('两方现值的种类与同向读口一致：旧平键不丢、宗藩不反抄、先看不迁档', async () => {
    const c=load();
    c.GM.factionRelationsMap={'东江镇->科尔沁':{value:50,type:'rival'}};
    c.GM.factionRelations=[{from:'后金',to:'科尔沁',type:'suzerain',value:60}];
    const before=snap(c);
    const list=()=>['pair:后金|科尔沁','pair:东江镇|科尔沁'].map(ref=>c.TM.Referee.Writes.now(ref).text);
    const expected=['后金〔f-hj〕与科尔沁〔f-kq〕：关系 后金→科尔沁 60（suzerain），科尔沁→后金 60',
      '东江镇〔f-dj〕与科尔沁〔f-kq〕：关系 东江镇→科尔沁 50（rival），科尔沁→东江镇未记'];
    eq(list(),expected);
    eq(snap(c),before);
    c.syncFactionRelationsFromList(c.GM.factionRelations);
    eq(list(),expected);
  });

  await test('种类不虚构反向：单向敌对，或只在正向称藩且反向明写零，迁档前后现值同形',async()=>{
    for (const mode of [{mirror:false},{directional:true},{reverseValue:0}]) {
      const c=load(), zero=mode.reverseValue===0;
      c.GM.factionRelations=[{from:'后金',to:'科尔沁',type:zero?'vassal':'hostile',value:zero?60:-15,...mode}];
      const now=()=>c.TM.Referee.Writes.now('pair:后金|科尔沁').text;
      const expected='后金〔f-hj〕与科尔沁〔f-kq〕：关系 后金→科尔沁 '+(zero?'60（vassal），科尔沁→后金 0':'-15（hostile），科尔沁→后金未记');
      const before=snap(c);
      eq(now(),expected);
      eq(snap(c),before);
      c.syncFactionRelationsFromList(c.GM.factionRelations);
      eq(now(),expected);
      eq([c.GM.facs[1].liege||null,c.GM.facs[3].liege||null],[null,null]);
    }
  });

  await test('旧档同向信任格与扁平键相补，查、先看、交好按同一个数，旧列表 100 不得误判已满', async () => {
    for (const value of [10,100]) {
      const c=load();
      c.GM.factionRelationsMap={后金:{科尔沁:{trust:13}},'后金->科尔沁':{value:60},科尔沁:{后金:{value:100,trust:77}}};
      c.GM.factionRelations=[{from:'后金',to:'科尔沁',value},{from:'科尔沁',to:'后金',value:100}];
      const d=direct(c,'diplomacy'), now=()=>c.TM.Referee.Writes.now('pair:后金|科尔沁').text;
      need(now().includes('后金→科尔沁 60'),now());
      const a=d.call({faction:'后金',other:'科尔沁',kind:'交好',degree:'中',reason:'互遣使者'});
      need(a.changed && a.text.includes('后金→科尔沁 60 → 65'),a.text || a.reason);
      eq(rel(c,'后金','科尔沁'),[65,100,65,100]);
      const forward=c.getFactionRelation('后金','科尔沁'), reverse=c.getFactionRelation('科尔沁','后金');
      eq([forward.trust,forward.historicalEvents.length,reverse.trust,reverse.historicalEvents.length],[15.5,1,77,0]);
    }
  });

  await test('和战同件同向先不落：同两方同方向再写拦下（两方写反了也算同两方），列出已落那笔；写明另一笔照落；反方向照落', async () => {
    const c = load();
    relWorld(c);
    const d = direct(c, 'diplomacy');
    const a = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '中', reason: '边衅' });
    need(a.changed, a.reason);
    const b = d.call({ faction: '明', other: '后金', kind: '交恶', degree: '轻', reason: '边衅' });
    need(!b.ok && b.reason === '疑似重复，这笔先不落：m1 下已落过同一样、同一方向的——x1 diplomacy：后金与明交恶（中）。是同一笔就不用再写；真是另一笔，在 again 写明缘由再调', b.reason);
    const e = d.call({ faction: '明', other: '后金', kind: '交恶', degree: '轻', reason: '毛文龙袭镇江', again: '另一桩：袭镇江' });
    need(e.changed && e.text.startsWith('明与后金·关系 -45 → -47（交恶·轻）。'), e.text || e.reason);
    const g = d.call({ faction: '后金', other: '明', kind: '交好', degree: '轻', reason: '议和使至' });
    need(g.changed && g.text.startsWith('后金与明·关系 -47 → -45（交好·轻）。'), g.text || g.reason);
    eq([rel(c, '后金', '明')[0], fac(c, '后金').playerRelation], [-45, -45]);
  });

  await test('和战落账器没落成的整笔不落：两方关系落下后出错，同一本账与对己视图一并回滚（一次原子写）；落法没装上；不设开关的批（过回合的主写回）落账器照旧不落关系', async () => {
    const c = load();
    relWorld(c);
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    let half = null; // 故意在真落账之后、提交之前抛错，才能验到回滚
    const real = c.setFactionRelation;
    c.setFactionRelation = (...args) => { real(...args); half = fac(c, '后金').playerRelation; throw new Error('关系表坏了'); };
    const r = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '中', reason: '边衅' });
    need(!r.ok && r.reason === '落账没收，整笔没落：关系表坏了', r.reason);
    eq(half, -45);
    eq(fac(c,"后金").playerRelation,-40);
    c.setFactionRelation = real;
    need(snap(c) === before, '世界原样');
    delete c.TM.Endturn.AI.apply.landFactionRelationShift;
    const r2 = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '中', reason: '边衅' });
    need(!r2.ok && r2.reason === '落账没收，整笔没落：关系落账没装上', r2.reason);
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
    const c3 = load();
    relWorld(c3);
    c3.applyAITurnChanges({ faction_relation_shift: [{ from: '后金', to: '明', relation_delta: -10, event: '边衅' }] });
    eq(rel(c3, '后金', '明'), [-40, -40, -40, null]);
  });

  await test('旧调用的连带字段仍可追溯：关系位移和消长别名只落一次，之后写口出错，账上 landed 两条输入都在；连带的字段和主字段重了的抛错', async () => {
    const c = load();
    relWorld(c);
    let dup = '';
    c.TM.Referee.Writes.define({
      name: 'shakypair', field: 'faction_relation_shift', description: '（测试用）落了两方关系连带对玩家的关系，之后出错',
      parameters: { type: 'object', properties: { matter: { type: 'string' } }, additionalProperties: false },
      look: () => ({ keys: [] }),
      run: (input, kit) => {
        try { kit.applyField('faction_changes', { name: '后金' }, {}, { faction_changes: { name: '明' } }); } catch (e) { dup = e.message; }
        kit.applyField('faction_relation_shift', { from: '后金', to: '明', relation_delta: -5, event: '试' }, { _landFactionRelationShift: true, _landFactionChanges: true },
          { faction_changes: { name: '后金', playerRelation_delta: -5, reason: '试' } });
        throw new Error('回执拼不出来');
      }
    });
    const d = direct(c, 'shakypair');
    const r = d.call({});
    need(r.ok && r.changed, JSON.stringify(r));
    eq(dup, '连带落的字段和主字段重了：faction_changes');
    eq([rel(c, '后金', '明')[0], fac(c, '后金').playerRelation], [-45, -45]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.slip, e.landed.map((l) => l.field + ':' + (l.row.name || l.row.from + '→' + l.row.to))]),
      [['落账以后写口出错：回执拼不出来', ['faction_relation_shift:后金→明', 'faction_changes:后金']]]);
  });

  await test('和战先看后写：两方没看过就写，这笔先不落，回执给两方的现值（关系、对玩家那一方的关系）；看过以后照落；看过以后对玩家那一方的关系变了的，再看一次', async () => {
    const c = load();
    relWorld(c);
    const d = direct(c, 'diplomacy');
    const input = { faction: '后金', other: '明', kind: '交恶', degree: '中', reason: '边衅' };
    const a = d.call(input, { look: false });
    need(!a.ok && a.reason === '写前先看，这笔先不落。现值：后金〔f-hj〕与明〔f-ming〕：关系 -40（hostile）；后金对玩家那一方 -40（这次对话里你还没看过）。照现值再写一次就落', a.reason);
    c.setFactionRelation('后金','明',{value:-65},{mirror:false});
    const b = d.call(input, { look: false });
    need(!b.ok && b.reason === '写前先看，这笔先不落。现值：后金〔f-hj〕与明〔f-ming〕：关系 后金→明 -65（hostile），明→后金 -40（hostile）；后金对玩家那一方 -65（你看过以后它变了，你看到的是：后金〔f-hj〕与明〔f-ming〕：关系 -40（hostile）；后金对玩家那一方 -40）。照现值再写一次就落', b.reason);
    const e = d.call(input, { look: false });
    need(e.ok && e.changed && e.text.startsWith('后金与明·关系 后金→明 -65 → -70，明→后金 -40 → -45（交恶·中）。后金对玩家那一方 -65 → -70。'), e.text || e.reason);
  });

  // ─── 和战·宣战、讲和（战事那本：tm-feudal-warfare.js 的 CasusBelliSystem、WarWeightSystem、TreatySystem，真代码） ───
  const wars = (c) => c.GM.activeWars.map((w) => [w.attacker, w.defender, w.casusBelli, w.casusBelliName, w.startTurn, w.truceMonths, !!w._alliedWar]);
  const pairNow = (c, ref) => c.TM.Referee.Writes.now(ref).text;

  await test('和战·宣战经写口落账：由头照本局的理由表认（名字、编号都认，不写照无端开衅）；战事入册、事件簿记一笔、报开战；守方的同盟应约参战，回执写明；不动关系；账簿记在那件下，字段记宣战落账；各方一样，玩家那一方也照办', async () => {
    const c = load();
    relWorld(c);
    c.TreatySystem.createTreaty('alliance', { id: 'f-ming', name: '明' }, { id: 'f-kq', name: '科尔沁' }); // 明与科尔沁有盟（共同防御）
    c.events.length = 0;
    const d = direct(c, 'diplomacy');
    const a = d.call({ faction: '后金', other: 'f-ming', kind: '宣战', casusBelli: '边境争端', reason: '己巳之变，后金破关南下' });
    need(a.changed && a.text === '后金向明宣战，由头「边境争端」。明的同盟应约参战：科尔沁，各与后金开战。\n记在 m1「甲」下。', a.text || a.reason);
    eq(wars(c), [['后金', '明', 'border', '边境争端', 5, 12, false], ['后金', '科尔沁', 'mutual_defense', '应盟参战', 5, 12, true]]);
    eq(c.events, ['外交：后金以"边境争端"为由向明宣战', '外交：科尔沁应明之盟·对后金宣战',
      '〔开战〕{"attacker":"后金","defender":"明","reason":"己巳之变，后金破关南下"}']);
    eq([rel(c, '后金', '明'), fac(c, '后金').playerRelation], [[-40, -40, -40, null], -40]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.tool, e.field, e.sides, e.kind, e.casusBelli, e.war, e.allies, e.breach, e.broke, e.row]),
      [['diplomacy', 'faction_war_declare', [{ id: 'f-hj', name: '后金' }, { id: 'f-ming', name: '明' }], '宣战', { id: 'border', name: '边境争端' },
        { attacker: '后金', defender: '明', startTurn: 5, truceMonths: 12 }, ['科尔沁'], '', null,
        { attacker: '后金', defender: '明', casusBelli: 'border', reason: '己巳之变，后金破关南下' }]]);
    // 现值（先看后写看的）写交战：攻方、由头、起于哪回合；应盟参战的照实写
    eq([pairNow(c, 'pair:明|后金'), pairNow(c, 'pair:科尔沁|后金')], ['后金〔f-hj〕与明〔f-ming〕：关系 -40（hostile）；后金对玩家那一方 -40；交战：后金以「边境争端」为由向明宣战（第5回合起）',
      '后金〔f-hj〕与科尔沁〔f-kq〕：关系未记；交战：科尔沁应盟与后金开战（第5回合起）']);
    // 照编号认由头；不写照无端开衅；玩家那一方也能宣战
    const b = d.call({ faction: '明', other: '东江镇', kind: '宣战', casusBelli: 'rebellion', reason: '毛文龙跋扈' });
    need(b.changed && b.text.startsWith('明向东江镇宣战，由头「平叛讨逆」。\n'), b.text || b.reason);
    const e = d.call({ faction: '土默特', other: '东江镇', kind: '宣战', reason: '争牧地' });
    need(e.changed && e.text.startsWith('土默特向东江镇宣战，由头「无端开衅」（没写由头，照无端开衅）。\n'), e.text || e.reason);
    eq(wars(c).slice(2), [['明', '东江镇', 'rebellion', '平叛讨逆', 5, 12, false], ['土默特', '东江镇', 'none', '无端开衅', 5, 60, false]]);
  });

  await test('宣战不落的：已在交战（谁先打的都算）；由头认不出（列本局的理由）；写了轻重；缺缘由；没有可背的约写了背约；停战期内、还有约的没写背约。世界原样，账簿不记', async () => {
    const c = load();
    relWorld(c);
    c.GM.activeWars.push({ id: 'w-1', attacker: '明', defender: '后金', casusBelli: 'holy', casusBelliName: '天子讨不臣', startTurn: 3, truceMonths: 36 });
    c.TreatySystem.createTreaty('trade', '明', '科尔沁');
    c.WarWeightSystem.addTruce('东江镇', '科尔沁', 4); // 至第 9 回合
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '后金', other: '明', kind: '宣战', reason: '边衅' }, input)); need(!r.ok && !r.changed, JSON.stringify(r)); return r.reason; };
    eq(said({}), '后金〔f-hj〕与明〔f-ming〕已在交战：明以「天子讨不臣」为由向后金宣战（第3回合起）。宣战不落');
    eq(said({ other: '科尔沁', casusBelli: '吊民伐罪' }), '由头「吊民伐罪」认不出：写本局的宣战理由之一（名字或编号）：平叛讨逆、边境争端、宣称领土、天子讨不臣、武力征服、无端开衅；不写照「无端开衅」。这笔不落');
    eq(said({ other: '科尔沁', degree: '重' }), '宣战不写 degree（degree 是交好、交恶写的），这笔不落');
    eq(said({ other: '科尔沁', reason: '' }), '缺缘由，这笔不落');
    eq(said({ other: '科尔沁', breach: '背盟' }), '后金〔f-hj〕与科尔沁〔f-kq〕之间没有约、不在停战期内，宣战不是背约，breach 不写，这笔不落');
    eq(said({ faction: '明', other: '科尔沁' }), '明〔f-ming〕与科尔沁〔f-kq〕之间还有约：互市（至第17回合）。宣战就是背约：真要背约开战，在 breach 写明缘由（谁不顾约、为何）；不背约就不落');
    eq(said({ faction: '科尔沁', other: '东江镇' }), '科尔沁〔f-kq〕与东江镇〔f-dj〕还在停战期内（至第9回合）。宣战就是背约：真要背约开战，在 breach 写明缘由（谁不顾约、为何）；不背约就不落');
    eq(said({ faction: 'f-dj', other: '科尔沁', kind: '讲和' }), '东江镇〔f-dj〕与科尔沁〔f-kq〕之间没有战事，讲和不落（关系要动写交好）');
    eq(said({ kind: '讲和', degree: '轻', casusBelli: 'border' }), '讲和不写 degree、casusBelli（degree 是交好、交恶写的，casusBelli 是宣战写的），这笔不落');
    eq(said({ kind: '讲和', reason: '' }), '缺缘由，这笔不落');
    const books = c.CasusBelliSystem;
    c.CasusBelliSystem = undefined; // 战事那本没装上
    eq([said({ other: '科尔沁' }), said({ kind: '讲和' })], ['战事那本没装上，宣战不落', '战事那本没装上，讲和不落']);
    c.CasusBelliSystem = books;
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
    c.GM.facs.push({ id: 'f-hj2', name: '后金', strength: 5 });
    eq([said({ faction: 'f-hj' }), said({ faction: 'f-hj', kind: '讲和' })], ['势力册里还有同名的 后金〔f-hj2〕。宣战落账照名号认势力，分不清是哪一个，这笔不落',
      '势力册里还有同名的 后金〔f-hj2〕。讲和落账照名号认势力，分不清是哪一个，这笔不落']);
  });

  await test('背约开战：停战期内、还有约的，breach 写明缘由才落——毁约（记在攻方名下）、撤停战期，事件簿各记一笔，回执写背了什么；现值里写停战期、约', async () => {
    const c = load();
    relWorld(c);
    c.GM._warTruces = { truces: { [['后金', '明'].sort().join('|')]: 15 } }; // 旧档照名号记的停战（至第 15 回合）
    c.TreatySystem.createTreaty('nonaggression', { id: 'f-hj', name: '后金' }, { id: 'f-ming', name: '明' });
    c.TreatySystem.createTreaty('trade', '后金', '明');
    // 势力自行结约记的（tm-faction-action-engine.js 的样子：title、from/to、status、expiresTurn，type 是关系种类）：到期的不算
    c.GM.treaties.push({ id: 'n-0', turn: 1, from: '后金', to: '明', title: '旧约', type: 'alliance', status: 'active', expiresTurn: 4 },
      { id: 'n-1', turn: 2, from: '后金', to: '明', title: '辽东息兵之约', type: 'alliance', status: 'active', expiresTurn: 20 });
    c.events.length = 0;
    const d = direct(c, 'diplomacy');
    eq(pairNow(c, 'pair:后金|明'), '后金〔f-hj〕与明〔f-ming〕：关系 -40（hostile）；后金对玩家那一方 -40；停战期至第15回合；约：互不侵犯（至第17回合）、互市（至第17回合）、辽东息兵之约（至第20回合）');
    const r = d.call({ faction: '后金', other: '明', kind: '宣战', casusBelli: '边境争端', reason: '己巳之变', breach: '皇太极以明廷屡失信，不顾和约南下' });
    need(r.changed && r.text === '后金向明宣战，由头「边境争端」。背约：停战之期（本至第15回合）作废，毁了互不侵犯（至第17回合）、互市（至第17回合）、辽东息兵之约（至第20回合），记在后金名下。\n记在 m1「甲」下。', r.text || r.reason);
    eq(c.GM.treaties.map((t) => [c.TreatySystem.nameOf(t), t.active !== false, t.status, t.brokenBy || '']),
      [['互不侵犯', false, 'broken', '后金'], ['互市', false, 'broken', '后金'], ['旧约', true, 'active', ''], ['辽东息兵之约', false, 'broken', '后金']]);
    eq([c.WarWeightSystem.truceUntil('后金', '明'), wars(c)], [0, [['后金', '明', 'border', '边境争端', 5, 12, false]]]);
    eq(pairNow(c, 'pair:后金|明'), '后金〔f-hj〕与明〔f-ming〕：关系 -40（hostile）；后金对玩家那一方 -40；交战：后金以「边境争端」为由向明宣战（第5回合起）');
    eq(c.events, ['外交：后金废除了与明的互不侵犯，信誉受损', '外交：后金废除了与明的互市，信誉受损', '外交：后金废除了与明的辽东息兵之约，信誉受损', '违约：后金背弃与明的停战之期（本至第15回合）',
      '外交：后金以"边境争端"为由向明宣战', '〔开战〕{"attacker":"后金","defender":"明","reason":"己巳之变"}']);
    const e = plain(d.w.book.of('m1'))[0];
    eq([e.field, e.breach, e.broke, e.row.breach], ['faction_war_declare', '皇太极以明廷屡失信，不顾和约南下', { truceUntil: 15, pacts: [
      { type: 'nonaggression', typeName: '互不侵犯', expiryTurn: 17, text: '互不侵犯（至第17回合）' }, { type: 'trade', typeName: '互市', expiryTurn: 17, text: '互市（至第17回合）' },
      { type: 'alliance', typeName: '辽东息兵之约', expiryTurn: 20, text: '辽东息兵之约（至第20回合）' }] },
      '皇太极以明廷屡失信，不顾和约南下']);
    // 停战期过了的（到期那回合起）不算背约；看一眼现值不动停战那本（不像 hasTruce 顺手清过期的）
    c.WarWeightSystem.addTruce('土默特', '科尔沁', 2);
    c.GM.turn = 7;
    const kept = JSON.stringify(c.GM._warTruces);
    eq(pairNow(c, 'pair:土默特|科尔沁'), '科尔沁〔f-kq〕与土默特〔f-tm〕：关系未记');
    eq(JSON.stringify(c.GM._warTruces), kept);
    const g = d.call({ faction: '土默特', other: '科尔沁', kind: '宣战', reason: '争牧地' });
    need(g.changed && !g.text.includes('背约'), g.text || g.reason);
  });

  await test('和战·讲和经写口落账：两方之间的战事都了结（随主战了结有据的应盟战），禁战与约期同止，立一份停战之约（两方照编号记）；回执写了结了哪几场、停战期、约到哪一回合；账簿记讲和落账', async () => {
    const c = load();
    relWorld(c);
    c.TreatySystem.createTreaty('alliance', { id: 'f-ming', name: '明' }, { id: 'f-kq', name: '科尔沁' });
    const d = direct(c, 'diplomacy');
    need(d.call({ faction: '后金', other: '明', kind: '宣战', casusBelli: 'claim', reason: '取辽西' }).changed);
    c.GM.activeWars.push({ id: 'w-old', attacker: '明', defender: '后金', casusBelli: 'border', casusBelliName: '边境争端', startTurn: 1, truceMonths: 12 }); // 旧档两向各记一场的
    c.events.length = 0;
    const r = d.call({ faction: '明', other: '后金', kind: '讲和', reason: '己巳议和' });
    need(r.changed && r.text === '明与后金讲和，了结战事3场：后金以「宣称领土」为由向明宣战（第5回合起），明以「边境争端」为由向后金宣战（第1回合起），科尔沁应盟与后金开战（第5回合起）。' +
      '停战期至第17回合；立「停战」之约，至第17回合。\n记在 m1「甲」下。', r.text || r.reason);
    eq(wars(c), []);
    eq(c.WarWeightSystem.truceUntil('后金', '科尔沁'), 17);
    eq(c.WarWeightSystem.truceUntil('后金', '明'), 17);
    const pact = c.GM.treaties[c.GM.treaties.length - 1];
    eq([pact.type, pact.typeName, pact.parties, pact.expiryTurn, pact.terms], ['truce', '停战', [{ id: 'f-ming', name: '明' }, { id: 'f-hj', name: '后金' }], 17, { text: '己巳议和' }]);
    eq(c.events, ['外交：明与后金缔结停战（期限12回合）', '外交：后金与明停战，至第17回合', '外交：科尔沁随明与后金停战，至第17回合', '外交：明与后金停战，至第17回合']);
    eq(plain(d.w.book.of('m1')).slice(1).map((e) => [e.field, e.sides, e.kind, e.ended.map((w) => w.text), e.truceUntil, e.pact, e.row]),
      [['faction_war_peace', [{ id: 'f-ming', name: '明' }, { id: 'f-hj', name: '后金' }], '讲和', ['后金以「宣称领土」为由向明宣战（第5回合起）', '明以「边境争端」为由向后金宣战（第1回合起）', '科尔沁应盟与后金开战（第5回合起）'], 17,
        { type: 'truce', typeName: '停战', expiryTurn: 17 }, { from: '明', to: '后金', fromId: 'f-ming', toId: 'f-hj', reason: '己巳议和' }]]);
    eq(pairNow(c, 'pair:后金|明'), '后金〔f-hj〕与明〔f-ming〕：关系 -40（hostile）；后金对玩家那一方 -40；停战期至第17回合；约：停战（至第17回合）');
    // 关联的应盟战已了结，不需要另讲；不伪造第三方签署。停战期内再宣战就是背约。
    const s = d.call({ faction: '科尔沁', other: '后金', kind: '讲和', reason: '科尔沁求和' });
    need(!s.ok && s.reason.includes('之间没有战事'),s.reason);
    eq(c.TreatySystem.between('后金','科尔沁'),[]);
    eq(pairNow(c,'pair:后金|科尔沁'),'后金〔f-hj〕与科尔沁〔f-kq〕：关系未记；停战期至第17回合');
    const t = d.call({ faction: '后金', other: '明', kind: '宣战', reason: '再犯' });
    need(!t.ok && t.reason.startsWith('后金〔f-hj〕与明〔f-ming〕还在停战期内（至第17回合），之间还有约：停战（至第17回合）。宣战就是背约'), t.reason);
    // 停战之约照本局的条约表立（剧本自定名字、期限的照剧本）
    c.P.diplomacyConfig = { treatyTypes: [{ id: 'truce', name: '罢兵之约', durationMonths: 0 }] };
    c.GM.activeWars.push({ id: 'w-tm', attacker: '土默特', defender: '东江镇', casusBelli: 'none', casusBelliName: '无端开衅', startTurn: 4, truceMonths: 60 });
    const u = d.call({ faction: '东江镇', other: '土默特', kind: '讲和', reason: '罢兵' });
    need(u.changed && u.text.startsWith('东江镇与土默特讲和，了结战事：土默特以「无端开衅」为由向东江镇宣战（第4回合起）。停战期不限期；立「罢兵之约」，不限期。'), u.text || u.reason);
    eq([c.WarWeightSystem.truceUntil('土默特','东江镇'), c.WarWeightSystem.hasTruce('东江镇','土默特')], [-1, true]);
    const held = d.call({faction:'东江镇',other:'土默特',kind:'宣战',reason:'再战'});
    need(!held.ok && held.reason.includes('还在停战期内（不限期）'),held.reason);
    eq(pairNow(c, 'pair:土默特|东江镇'), '东江镇〔f-dj〕与土默特〔f-tm〕：关系未记；停战期不限期；约：罢兵之约（不限期）');
  });


  await test('主战、联动战都先看后写；只有旧标记的应盟战既不连坐，也能单独讲和', async () => {
    const c = load(); relWorld(c);
    c.TreatySystem.createTreaty('alliance','明','科尔沁');
    c.CasusBelliSystem.declareWar('后金','明','claim');
    c.GM.activeWars.push({id:'w-old',attacker:'后金',defender:'东江镇',casusBelli:'mutual_defense',_alliedWar:true,startTurn:5});
    const d = direct(c, 'diplomacy');
    const input = {faction:'明',other:'后金',kind:'讲和',reason:'己巳议和'};
    const preview = d.call(input,{look:false});
    need(!preview.ok && preview.reason.includes('科尔沁应盟与后金开战') && !preview.reason.includes('东江镇'),preview.reason);
    eq(c.GM.activeWars.length,3);
    const r = d.call(input,{look:false});
    need(r.changed && r.text.includes('了结战事2场'),r.reason || r.text);
    eq(c.GM.activeWars.map(w=>w.id),['w-old']);
    const single = d.call({faction:'东江镇',other:'后金',kind:'讲和',reason:'另和'});
    need(single.changed && single.text.includes('东江镇应盟与后金开战'),single.reason || single.text);
    eq(wars(c),[]);
  });

  await test('宣战、讲和落账器没落成的整笔不落：背约时宣战那步没成，先毁的约、先撤的停战一并回滚；讲和时停战之约没立成，了结的战事、上的停战一并回滚；落账器那头没写背约、两方没有战事的不落；不设开关的批（过回合的主写回）落账器照旧不落', async () => {
    const c = load();
    relWorld(c);
    c.WarWeightSystem.addTruce('后金', '明', 10);
    c.TreatySystem.createTreaty('trade', '后金', '明');
    c.GM.activeWars.push({ id: 'w-1', attacker: '东江镇', defender: '科尔沁', casusBelli: 'border', casusBelliName: '边境争端', startTurn: 2, truceMonths: 12 });
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    let half = null; // 宣战那步出错那一刻，约已毁、停战已撤：是落了一半再回滚
    const declare = c.CasusBelliSystem.declareWar;
    c.CasusBelliSystem.declareWar = () => { half = [c.GM.treaties[0].status, c.WarWeightSystem.truceUntil('后金', '明')]; return { success: false, message: '兵部议不出' }; };
    const r = d.call({ faction: '后金', other: '明', kind: '宣战', reason: '边衅', breach: '不顾' });
    need(!r.ok && r.reason === '落账没收，整笔没落：宣战落账没有落下（兵部议不出）', r.reason);
    eq(half, ['broken', 0]);
    c.CasusBelliSystem.declareWar = declare;
    need(snap(c) === before, '世界原样');
    const make = c.TreatySystem.createTreaty;
    c.TreatySystem.createTreaty = (...args) => { make(...args); half = [c.GM.activeWars.length, c.WarWeightSystem.truceUntil('东江镇', '科尔沁')]; return null; };
    const p = d.call({ faction: '东江镇', other: '科尔沁', kind: '讲和', reason: '和' });
    need(!p.ok && p.reason === '落账没收，整笔没落：讲和落账没有落下（停战之约没立成）', p.reason);
    eq(half, [1, 17]); // 先有和书（即已禁战），后撤军
    c.TreatySystem.createTreaty = make;
    need(snap(c) === before, '和书回滚');
    const end = c.CasusBelliSystem.endWar;
    c.CasusBelliSystem.endWar = (w) => { end(w); half = [c.GM.activeWars.length, c.WarWeightSystem.truceUntil('东江镇','科尔沁')]; throw Error('撤兵回执丢失'); };
    const late = d.call({ faction: '东江镇', other: '科尔沁', kind: '讲和', reason: '和' });
    c.CasusBelliSystem.endWar = end;
    need(!late.ok && /撤兵回执丢失/.test(late.reason),late.reason);
    eq(half, [0, 17]);
    need(snap(c) === before, '撤军后报错也须恢复战事与停战');
    eq(d.w.book.size(), 0);
    // 落账器那头自己也查（不经写口直接给批的）
    const failed = (batch) => plain(c.applyAITurnChanges(Object.assign({ _strictValidation: true, narrative: '' }, batch)).applied.failed).map((f) => f.reason);
    eq(failed({ _landFactionWarDeclare: true, faction_war_declare: [{ attacker: '后金', defender: '明', reason: '边衅' }] }), ['faction war declare did not apply: breach not declared']);
    eq(failed({ _landFactionWarPeace: true, faction_war_peace: [{ from: '后金', to: '科尔沁', reason: '和' }] }), ['faction war peace did not apply: no war between them']);
    eq(failed({ _landFactionWarDeclare: true, faction_war_declare: [{ attacker: '后金' }] }), ['faction war declare did not apply: missing sides']);
    const pactBook = c.TreatySystem;
    c.TreatySystem = undefined;
    eq(failed({ _landFactionWarPeace: true, faction_war_peace: [{ from: '东江镇', to: '科尔沁' }] }), ['faction war peace did not apply: war system unavailable']);
    c.TreatySystem = pactBook;
    need(snap(c) === before, '世界原样');
    c.applyAITurnChanges({ faction_war_declare: [{ attacker: '土默特', defender: '科尔沁' }], faction_war_peace: [{ from: '东江镇', to: '科尔沁' }] });
    eq(wars(c), [['东江镇', '科尔沁', 'border', '边境争端', 2, 12, false]]);
  });

  await test('宣战以后同盟那两方的现值也变了：没再看就写那两方的，先不落，回执给现值（写交战）；宣战那两方照写口落下的现值记为看过', async () => {
    const c = load();
    relWorld(c);
    c.TreatySystem.createTreaty('alliance', { id: 'f-ming', name: '明' }, { id: 'f-kq', name: '科尔沁' });
    const d = direct(c, 'diplomacy');
    need(d.call({ faction: '后金', other: '明', kind: '宣战', reason: '己巳之变' }).changed);
    const a = d.call({ faction: '后金', other: '明', kind: '交恶', degree: '中', reason: '破关' }, { look: false });
    need(a.changed, a.reason);
    const b = d.call({ faction: '后金', other: '科尔沁', kind: '交恶', degree: '中', reason: '科尔沁助明' }, { look: false });
    need(!b.ok && b.reason === '写前先看，这笔先不落。现值：后金〔f-hj〕与科尔沁〔f-kq〕：关系未记；交战：科尔沁应盟与后金开战（第5回合起）（你看过以后它变了，你看到的是：后金〔f-hj〕与科尔沁〔f-kq〕：关系未记）。照现值再写一次就落', b.reason);
  });

  // ─── 和战·立约、毁约（盟约那本：tm-feudal-warfare.js 的 TreatySystem；势力上记的盟友照议约那本 tm-faction-diplomacy.js 刷，真代码） ───
  const pacts = (c) => c.GM.treaties.map((t) => [c.TreatySystem.nameOf(t), t.active !== false, t.status || '', t.brokenBy || '']);
  const allies = (c, ...names) => names.map((n) => plain((fac(c, n).aiStrategy || {}).alliances || []));

  await test('和战·立约经写口落账：种类照本局的条约表认（名字、编号都认），约期不写照条约表、写了照所写（0 是不限期）；两方照编号记，约文是缘由，事件簿记一笔；立了同盟，势力上记的盟友跟着刷；回执写约到哪一回合，现值写约；账簿记立约落账；同种的约已在的没有改动', async () => {
    const c = load();
    relWorld(c);
    c.events.length = 0;
    const d = direct(c, 'diplomacy');
    const a = d.call({ faction: '明', other: 'f-kq', kind: '立约', pact: '同盟', reason: '明以岁赏结科尔沁，共御后金' });
    need(a.changed && a.text === '明与科尔沁立「同盟」之约，至第41回合。\n记在 m1「甲」下。', a.text || a.reason);
    const t = c.GM.treaties[0];
    eq([t.type, t.typeName, t.parties, t.expiryTurn, t.terms, t.mutual_defense], ['alliance', '同盟', [{ id: 'f-ming', name: '明' }, { id: 'f-kq', name: '科尔沁' }], 41,
      { text: '明以岁赏结科尔沁，共御后金' }, true]);
    eq(c.events, ['外交：明与科尔沁缔结同盟（期限36回合）']);
    eq(allies(c, '明', '科尔沁', '后金'), [['科尔沁'], ['明'], []]);
    eq(pairNow(c, 'pair:明|科尔沁'), '科尔沁〔f-kq〕与明〔f-ming〕：关系未记；科尔沁对玩家那一方未记；约：同盟（至第41回合）');
    eq(plain(d.w.book.of('m1')).map((e) => [e.tool, e.field, e.sides, e.kind, e.pact, e.months, e.row]),
      [['diplomacy', 'faction_pact_make', [{ id: 'f-ming', name: '明' }, { id: 'f-kq', name: '科尔沁' }], '立约', { type: 'alliance', typeName: '同盟', expiryTurn: 41 }, null,
        { from: '明', to: '科尔沁', pact: 'alliance', reason: '明以岁赏结科尔沁，共御后金', fromId: 'f-ming', toId: 'f-kq' }]]);
    // 照编号认；约期照所写：0 是不限期，几个月照折成回合
    const b = d.call({ faction: '后金', other: '科尔沁', kind: '立约', pact: 'trade', months: 0, reason: '开马市' });
    need(b.changed && b.text === '后金与科尔沁立「互市」之约，不限期。\n记在 m1「甲」下。', b.text || b.reason);
    const e = d.call({ faction: '东江镇', other: '后金', kind: '立约', pact: '互不侵犯', months: 24, reason: '毛文龙私与后金通款' });
    need(e.changed && e.text === '东江镇与后金立「互不侵犯」之约，至第29回合。\n记在 m1「甲」下。', e.text || e.reason);
    eq(plain(d.w.book.of('m1')).slice(1).map((x) => [x.pact, x.months, x.row.months]), [[{ type: 'trade', typeName: '互市', expiryTurn: 0 }, 0, 0],
      [{ type: 'nonaggression', typeName: '互不侵犯', expiryTurn: 29 }, 24, 24]]);
    // 同种的约已在的（两方写反了也算）没有改动
    const before = snap(c);
    const same = d.call({ faction: '科尔沁', other: '明', kind: '立约', pact: 'alliance', reason: '再盟' });
    need(same.ok && !same.changed && same.text === '科尔沁〔f-kq〕与明〔f-ming〕已有同盟（至第41回合），没有改动', JSON.stringify(same));
    need(snap(c) === before, '没有改动的世界原样');
    // 势力自行结约记的那种照名字认：type 记的是关系种类，不当约的种类（记着 alliance 的「和亲」不挡立同盟）
    c.GM.treaties.push({ id: 'n-1', turn: 2, from: '土默特', to: '东江镇', title: '和亲', type: 'alliance', status: 'active', expiresTurn: null });
    const wed = d.call({ faction: '东江镇', other: '土默特', kind: '立约', pact: 'marriage', reason: '联姻' });
    need(wed.ok && !wed.changed && wed.text === '东江镇〔f-dj〕与土默特〔f-tm〕已有和亲（不限期），没有改动', JSON.stringify(wed));
    const ally = d.call({ faction: '东江镇', other: '土默特', kind: '立约', pact: '同盟', reason: '东江镇结土默特为援' });
    need(ally.changed && ally.text === '东江镇与土默特立「同盟」之约，至第41回合。\n记在 m1「甲」下。', ally.text || ally.reason);
    eq(d.w.book.size(), 4);
    // 剧本的条约表只写名字的（绍宋）照名字认，表里没期限的不限期
    c.P.diplomacyConfig = { treatyTypes: ['岁币', '互市'] };
    const f = d.call({ faction: '明', other: '土默特', kind: '立约', pact: '岁币', reason: '明岁输银币于土默特' });
    need(f.changed && f.text === '明与土默特立「岁币」之约，不限期。\n记在 m1「甲」下。', f.text || f.reason);
  });

  await test('立约不落的：种类认不出（列本局的条约表，朝贡不列）、没写；朝贡（宗藩之间的事，归封臣那本）；约期写成负数、小数；两方在交战；缺缘由；写了别几种的参数；盟约那本没装上；同名的势力。世界原样，账簿不记', async () => {
    const c = load();
    relWorld(c);
    c.GM.activeWars.push({ id: 'w-1', attacker: '明', defender: '后金', casusBelli: 'holy', casusBelliName: '天子讨不臣', startTurn: 3, truceMonths: 36 });
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '明', other: '科尔沁', kind: '立约', pact: '同盟', reason: '共御后金' }, input)); need(!r.ok && !r.changed, JSON.stringify(r)); return r.reason; };
    eq(said({ pact: '会盟' }), '约「会盟」认不出：写本局条约表里的一种（名字或编号）：同盟、停战、互不侵犯、共同行动、约定交割、应约事项、和亲、互市。这笔不落');
    eq(said({ pact: '' }), '立约要写 pact：写本局条约表里的一种（名字或编号）：同盟、停战、互不侵犯、共同行动、约定交割、应约事项、和亲、互市。这笔不落');
    eq([said({ pact: '朝贡' }), said({ pact: 'tribute' })], ['朝贡是宗藩之间的事，记在封臣那本：写称臣（bond 写朝贡），不立成两方的约，这笔不落',
      '朝贡是宗藩之间的事，记在封臣那本：写称臣（bond 写朝贡），不立成两方的约，这笔不落']);
    eq([said({ months: -3 }), said({ months: 1.5 })], ['约期 months 写几个月（整数，0 是不限期），这笔不落', '约期 months 写几个月（整数，0 是不限期），这笔不落']);
    eq(said({ other: '后金' }), '明〔f-ming〕与后金〔f-hj〕正在交战：明以「天子讨不臣」为由向后金宣战（第3回合起）。交战中不立约，先讲和（讲和自会立停战之约），这笔不落');
    eq(said({ reason: '' }), '缺缘由，这笔不落');
    eq(said({ degree: '轻', casusBelli: 'border', breach: '不顾' }), '立约不写 degree、casusBelli、breach（degree 是交好、交恶写的，casusBelli、breach 是宣战写的），这笔不落');
    const book = c.TreatySystem;
    c.TreatySystem = undefined;
    eq(said({}), '盟约那本没装上，立约不落');
    c.TreatySystem = book;
    // 剧本的条约表自定朝贡的（只写名字的也算）照样不立
    c.P.diplomacyConfig = { treatyTypes: ['朝贡', '岁币'] };
    eq([said({ pact: '朝贡' }), said({ pact: '会盟' })], ['朝贡是宗藩之间的事，记在封臣那本：写称臣（bond 写朝贡），不立成两方的约，这笔不落',
      '约「会盟」认不出：写本局条约表里的一种（名字或编号）：岁币、同盟、停战、互不侵犯、共同行动、约定交割、应约事项、和亲、互市。这笔不落']);
    delete c.P.diplomacyConfig;
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
    c.GM.facs.push({ id: 'f-kq2', name: '科尔沁', strength: 5 });
    eq(said({ other: 'f-kq' }), '另一方：势力册里还有同名的 科尔沁〔f-kq2〕。立约落账照名号认势力，分不清是哪一个，这笔不落');
  });

  await test('和战·毁约经写口落账：照约名认（两方现值里列的那个，势力自行结约记的照 title 认），叫这个名字的都毁，记在毁约那一方名下，事件簿记一笔；同盟毁了，势力上记的盟友跟着刷；回执写毁了什么、还剩哪几份约；毁掉最后一份停战约才撤禁战；账簿记毁约落账', async () => {
    const c = load();
    relWorld(c);
    const d = direct(c, 'diplomacy');
    need(d.call({ faction: '明', other: '科尔沁', kind: '立约', pact: '同盟', reason: '共御后金' }).changed);
    const m = d.call({ faction: '明', other: '科尔沁', kind: '立约', pact: '互市', reason: '开马市' }); // 两方已有别的约：回执照新立的那份写
    need(m.changed && m.text === '明与科尔沁立「互市」之约，至第17回合。\n记在 m1「甲」下。', m.text || m.reason);
    c.events.length = 0;
    const r = d.call({ faction: '科尔沁', other: '明', kind: '毁约', pact: '同盟', reason: '奥巴受后金厚赂，背明' });
    need(r.changed && r.text === '科尔沁毁了与明的同盟（至第41回合），记在科尔沁名下。还在的约：互市（至第17回合）。\n记在 m1「甲」下。', r.text || r.reason);
    eq(pacts(c), [['同盟', false, 'broken', '科尔沁'], ['互市', true, '', '']]);
    eq(c.events, ['外交：科尔沁废除了与明的同盟，信誉受损']);
    eq(allies(c, '明', '科尔沁'), [[], []]);
    eq(plain(d.w.book.of('m1')).slice(2).map((e) => [e.field, e.sides, e.kind, e.broke, e.truceUntil, e.row]),
      [['faction_pact_break', [{ id: 'f-kq', name: '科尔沁' }, { id: 'f-ming', name: '明' }], '毁约', [{ type: 'alliance', typeName: '同盟', expiryTurn: 41, text: '同盟（至第41回合）' }], 0,
        { from: '科尔沁', to: '明', pact: '同盟', reason: '奥巴受后金厚赂，背明' }]]);
    // 势力自行结约记的（title、from/to、status、expiresTurn）照 title 认；同名的几份都毁
    c.GM.treaties.push({ id: 'n-1', turn: 2, from: '东江镇', to: '后金', title: '辽东息兵之约', type: 'alliance', status: 'active', expiresTurn: 20 },
      { id: 'n-2', turn: 3, from: '后金', to: '东江镇', title: '辽东息兵之约', type: 'friendly', status: 'active', expiresTurn: null });
    c.events.length = 0;
    const s = d.call({ faction: '东江镇', other: '后金', kind: '毁约', pact: '辽东息兵之约', reason: '毛文龙复归明廷' });
    need(s.changed && s.text === '东江镇毁了与后金的辽东息兵之约（至第20回合）、辽东息兵之约（不限期），记在东江镇名下。\n记在 m1「甲」下。', s.text || s.reason);
    eq(c.events, ['外交：东江镇废除了与后金的辽东息兵之约，信誉受损', '外交：东江镇废除了与后金的辽东息兵之约，信誉受损']);
    eq(pacts(c).slice(2), [['辽东息兵之约', false, 'broken', '东江镇'], ['辽东息兵之约', false, 'broken', '东江镇']]);
    // 最后一份停战约毁了，禁战解除，再宣战不重复计算背约
    c.GM.activeWars.push({ id: 'w-1', attacker: '后金', defender: '明', casusBelli: 'border', casusBelliName: '边境争端', startTurn: 3, truceMonths: 12 });
    need(d.call({ faction: '明', other: '后金', kind: '讲和', reason: '议和' }).changed);
    const u = d.call({ faction: '后金', other: '明', kind: '毁约', pact: '停战', reason: '皇太极不认和议' });
    need(u.changed && u.text === '后金毁了与明的停战（至第17回合），记在后金名下。两方停战期解除。\n记在 m1「甲」下。', u.text || u.reason);
    const v = d.call({ faction: '后金', other: '明', kind: '宣战', reason: '再犯' });
    need(v.changed && !v.text.includes('背约'),v.text || v.reason);
    eq(c.WarWeightSystem.truceUntil('后金','明'),0);
    eq(wars(c).map(w=>w.slice(0,2)),[['后金','明']]);
  });

  await test('毁约不落的：两方之间没有约；没有叫这个名字的约、没写哪份（列还在的约）；缺缘由；写了约期等别几种的参数；盟约那本没装上。世界原样，账簿不记', async () => {
    const c = load();
    relWorld(c);
    c.TreatySystem.createTreaty('trade', { id: 'f-ming', name: '明' }, { id: 'f-kq', name: '科尔沁' });
    c.GM.treaties.push({ id: 'n-0', turn: 1, from: '明', to: '科尔沁', title: '旧盟', type: 'alliance', status: 'active', expiresTurn: 4 }); // 已到期的不算还在
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '明', other: '科尔沁', kind: '毁约', pact: '互市', reason: '闭关' }, input)); need(!r.ok && !r.changed, JSON.stringify(r)); return r.reason; };
    eq(said({ faction: '土默特', other: '东江镇' }), '土默特〔f-tm〕与东江镇〔f-dj〕之间没有约，毁约不落');
    eq(said({ pact: '同盟' }), '明〔f-ming〕与科尔沁〔f-kq〕之间没有「同盟」。还在的约：互市（至第17回合）。这笔不落');
    eq(said({ pact: '旧盟' }), '明〔f-ming〕与科尔沁〔f-kq〕之间没有「旧盟」。还在的约：互市（至第17回合）。这笔不落');
    eq(said({ pact: '' }), '毁约要写 pact：毁哪份约（约名）。还在的约：互市（至第17回合）。这笔不落');
    eq(said({ reason: '' }), '缺缘由，这笔不落');
    eq(said({ months: 12, breach: '背盟' }), '毁约不写 breach、months（breach 是宣战写的，months 是立约写的），这笔不落');
    const book = c.TreatySystem;
    c.TreatySystem = undefined;
    eq(said({}), '盟约那本没装上，毁约不落');
    c.TreatySystem = book;
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
  });

  await test('立约、毁约落账器那头自己也查：两方在交战、种类认不出、约期不对、缺约、缺两方、没有这份约、盟约那本没装上的不落；毁约毁到半路出错，先毁的那份一并回滚；不设开关的批（过回合的主写回）落账器照旧不落', async () => {
    const c = load();
    relWorld(c);
    c.GM.activeWars.push({ id: 'w-1', attacker: '明', defender: '后金', casusBelli: 'holy', casusBelliName: '天子讨不臣', startTurn: 3, truceMonths: 36 });
    c.TreatySystem.createTreaty('trade', '明', '科尔沁');
    const before = snap(c);
    const failed = (batch) => plain(c.applyAITurnChanges(Object.assign({ _strictValidation: true, narrative: '' }, batch)).applied.failed).map((f) => f.reason);
    const make = (row) => failed({ _landFactionPactMake: true, faction_pact_make: [row] });
    const brk = (row) => failed({ _landFactionPactBreak: true, faction_pact_break: [row] });
    eq([make({ from: '后金', to: '明', pact: 'alliance' }), make({ from: '明', to: '科尔沁', pact: '会盟' }), make({ from: '明', to: '科尔沁', pact: 'trade', months: -1 }),
      make({ from: '明', to: '科尔沁' }), make({ from: '明' })],
    [['faction pact make did not apply: at war'], ['faction pact make did not apply: pact type unknown'], ['faction pact make did not apply: bad months'],
      ['faction pact make did not apply: missing pact'], ['faction pact make did not apply: missing sides']]);
    eq([brk({ from: '明', to: '科尔沁', pact: '同盟' }), brk({ to: '科尔沁', pact: '互市' })],
      [['faction pact break did not apply: no such pact'], ['faction pact break did not apply: missing sides']]);
    const book = c.TreatySystem;
    c.TreatySystem = undefined;
    eq([make({ from: '明', to: '科尔沁', pact: 'alliance' }), brk({ from: '明', to: '科尔沁', pact: '互市' })],
      [['faction pact make did not apply: treaty system unavailable'], ['faction pact break did not apply: treaty system unavailable']]);
    c.TreatySystem = book;
    need(snap(c) === before, '世界原样');
    // 同名的两份毁到第二份出错：先毁的那份一并回滚（一次原子写）
    c.TreatySystem.createTreaty('trade', '明', '科尔沁');
    const twice = snap(c), breakOne = c.TreatySystem.breakTreaty;
    let n = 0, half = null;
    c.TreatySystem.breakTreaty = function(id, by) { if (++n === 2) { half = pacts(c).map((p) => p[2]); throw new Error('册籍污损'); } return breakOne(id, by); };
    const d = direct(c, 'diplomacy');
    const r = d.call({ faction: '明', other: '科尔沁', kind: '毁约', pact: '互市', reason: '闭关' });
    c.TreatySystem.breakTreaty = breakOne;
    need(!r.ok && /册籍污损/.test(r.reason), r.reason);
    eq(half, ['broken', '']);
    need(snap(c) === twice, '世界原样');
    eq(d.w.book.size(), 0);
    // 不设开关的批：这两个字段落账器不认（落账器照旧整理别的几格，约那本不动）
    const kept = JSON.stringify(plain(c.GM.treaties));
    c.applyAITurnChanges({ faction_pact_make: [{ from: '东江镇', to: '土默特', pact: 'alliance' }], faction_pact_break: [{ from: '明', to: '科尔沁', pact: '互市' }] });
    need(JSON.stringify(plain(c.GM.treaties)) === kept, '不设开关的批不落');
  });

  // 宗藩（封臣那本）：照天启开局的样子摆——剧本给的宗藩只记宗主、贡率、名目（样子没记，封臣那本当封臣）
  const bonds = (c, ...names) => names.map((n) => { const f = fac(c, n); return [f.liege || null, f.relationType || null, f.vassalType || null, f.tributeRate == null ? null : f.tributeRate, plain(f.vassals || [])]; });
  await test('自制剧本的条约表把同盟记成别的编号的（只写名字「同盟」、另起编号带互防）：立了同盟，势力上记的盟友照样刷进去、毁了照样刷掉，同应盟参战一个认法（Codex 12-13 审出）', async () => {
    const c = load();
    relWorld(c);
    c.P.diplomacyConfig = { treatyTypes: ['同盟', { id: 'hezong', name: '合纵', mutual_defense: true, durationMonths: 24 }] };
    const d = direct(c, 'diplomacy');
    need(d.call({ faction: '明', other: '科尔沁', kind: '立约', pact: '同盟', reason: '共御后金' }).changed);
    need(d.call({ faction: '东江镇', other: '土默特', kind: '立约', pact: '合纵', reason: '合纵抗金' }).changed);
    eq(allies(c, '明', '科尔沁', '东江镇', '土默特'), [['科尔沁'], ['明'], ['土默特'], ['东江镇']]);
    need(d.call({ faction: '科尔沁', other: '明', kind: '毁约', pact: '同盟', reason: '奥巴背明' }).changed);
    eq(allies(c, '明', '科尔沁', '东江镇', '土默特'), [[], [], ['土默特'], ['东江镇']]);
  });

  await test('旧档的战事、约有记同一编号的、没编号的：讲和、毁约、背约开战照两方之间的那几场、那几份落，不落到别家头上，没编号的也落得了（Codex 12-13 审出）', async () => {
    const c = load();
    relWorld(c);
    c.GM.activeWars.push(
      { id: 'w-1', attacker: '后金', defender: '科尔沁', casusBelli: 'none', casusBelliName: '无端开衅', startTurn: 2, truceMonths: 12 },
      { id: 'w-1', attacker: '后金', defender: '明', casusBelli: 'none', casusBelliName: '无端开衅', startTurn: 3, truceMonths: 12 },
      { attacker: '明', defender: '后金', casusBelli: 'none', casusBelliName: '无端开衅', startTurn: 1, truceMonths: 12 }); // 旧档两向各记一场、没编号的
    c.GM.treaties = [
      { id: 't-1', type: 'alliance', typeName: '同盟', parties: ['明', '东江镇'], startTurn: 1 },
      { id: 't-1', type: 'trade', typeName: '互市', parties: ['东江镇', '土默特'], startTurn: 1 },
      { id: 't-1', type: 'trade', typeName: '互市', parties: ['土默特', '科尔沁'], startTurn: 1 },
      { type: 'trade', typeName: '互市', parties: ['土默特', '东江镇'], startTurn: 2 }]; // 没编号的
    const d = direct(c, 'diplomacy');
    need(d.call({ faction: '明', other: '后金', kind: '讲和', reason: '己巳议和' }).changed);
    eq([wars(c).map((w) => w.slice(0, 2)), c.WarWeightSystem.truceUntil('后金', '科尔沁')], [[['后金', '科尔沁']], 0]);
    need(d.call({ faction: '东江镇', other: '土默特', kind: '毁约', pact: '互市', reason: '断市' }).changed);
    need(d.call({ faction: '科尔沁', other: '土默特', kind: '宣战', breach: '科尔沁不顾互市', reason: '争牧地' }).changed);
    eq(pacts(c).slice(0, 4), [['同盟', true, '', ''], ['互市', false, 'broken', '东江镇'], ['互市', false, 'broken', '科尔沁'], ['互市', false, 'broken', '东江镇']]);
  });

  function bondWorld(c) {
    Object.assign(fac(c, '科尔沁'), { liege: '后金', tributeRate: 0.1, vassalType: '联姻盟友' });
    Object.assign(fac(c, '东江镇'), { liege: '明', relationType: 'fanzhen', tributeRate: 0.2 });
    fac(c, '后金').vassals = ['科尔沁'];
    fac(c, '明').vassals = ['东江镇'];
  }

  await test('和战·称臣经写口落账：faction 奉 other 为宗主，样子、贡率照所写（不从别朝借集权，写口也不取缺省）；宗主那头记下藩属，事件簿记一笔；回执写宗藩，两方的现值写宗藩；账簿记封臣落账；各方一样，玩家那一方受人奉、奉人都照办；样子、贡率都一样的没有改动', async () => {
    const c = load();
    relWorld(c);
    c.GM.eraState = { centralControl: 0.9 }; // 玩家那一朝集权高：封臣那本缺省的贡率照它算成 56%
    c.events.length = 0;
    const d = direct(c, 'diplomacy');
    const a = d.call({ faction: '科尔沁', other: '后金', kind: '称臣', bond: '朝贡', tribute: 10, reason: '奥巴受后金册封，岁贡马驼' });
    need(a.changed && a.text === '科尔沁奉后金为宗主（朝贡，贡10%）。\n记在 m1「甲」下。', a.text || a.reason);
    eq(bonds(c, '科尔沁', '后金'), [['后金', 'tributary', null, 0.1, []], [null, null, null, null, ['科尔沁']]]);
    eq(c.events, ['封臣：科尔沁奉后金为宗主（朝贡，贡10%）(奥巴受后金册封，岁贡马驼)']);
    eq(pairNow(c, 'pair:科尔沁|后金'), '后金〔f-hj〕与科尔沁〔f-kq〕：关系未记；宗藩：科尔沁奉后金为宗主（朝贡，贡10%）');
    eq(plain(d.w.book.of('m1')).map((e) => [e.tool, e.field, e.sides, e.kind, e.bond, e.row]),
      [['diplomacy', 'vassal_changes', [{ id: 'f-kq', name: '科尔沁' }, { id: 'f-hj', name: '后金' }], '称臣',
        { vassal: '科尔沁', liege: '后金', type: 'tributary', label: '朝贡', named: '', tribute: 10 },
        { action: 'establish', vassal: '科尔沁', liege: '后金', relationType: 'tributary', tributeRate: 0.1, reason: '奥巴受后金册封，岁贡马驼' }]]);
    // 玩家那一方受人奉、奉人都照办（照编号认也行）
    const b = d.call({ faction: 'f-dj', other: '明', kind: '称臣', bond: '藩镇', tribute: 20, reason: '毛文龙开镇皮岛，受明节制' });
    need(b.changed && b.text === '东江镇奉明为宗主（藩镇，贡20%）。\n记在 m1「甲」下。', b.text || b.reason);
    const e = d.call({ faction: '明', other: '后金', kind: '称臣', bond: '朝贡', tribute: 5, reason: '议和，明岁输币帛' });
    need(e.changed && e.text === '明奉后金为宗主（朝贡，贡5%）。\n记在 m1「甲」下。', e.text || e.reason);
    eq(bonds(c, '东江镇', '明', '后金'), [['明', 'fanzhen', null, 0.2, []], ['后金', 'tributary', null, 0.05, ['东江镇']], [null, null, null, null, ['明', '科尔沁']]]);
    eq(pairNow(c, 'pair:明|后金'), '后金〔f-hj〕与明〔f-ming〕：关系 -40（hostile）；后金对玩家那一方 -40；宗藩：明奉后金为宗主（朝贡，贡5%）');
    // 样子、贡率都一样的没有改动
    const before = snap(c);
    const same = d.call({ faction: '科尔沁', other: 'f-hj', kind: '称臣', bond: '朝贡', tribute: 10, reason: '再贡' });
    need(same.ok && !same.changed && same.text === '科尔沁奉后金为宗主（朝贡，贡10%），没有改动', JSON.stringify(same));
    need(snap(c) === before, '没有改动的世界原样');
    eq(d.w.book.size(), 3);
  });

  await test('称臣不落的：缺缘由；样子没写、认不出；贡率没写、出了 5 到 80、不是整数；写了别几种的参数；两方在交战（先讲和）；已奉别家（先脱离）；成环（other 往上数本是 faction 的藩属，隔几层也算）；已奉 other、样子贡率不一样（写改贡）；封臣那本没装上。世界原样，账簿不记', async () => {
    const c = load();
    relWorld(c);
    bondWorld(c);
    // 再摆一层：明奉后金（往上数 东江镇→明→后金）；科尔沁改作在跟后金交战的一方
    Object.assign(fac(c, '科尔沁'), { liege: null, vassalType: null });
    Object.assign(fac(c, '明'), { liege: '后金', relationType: 'tributary', tributeRate: 0.05 });
    fac(c, '后金').vassals = ['明'];
    c.GM.activeWars.push({ id: 'w-1', attacker: '后金', defender: '科尔沁', casusBelli: 'border', casusBelliName: '边境争端', startTurn: 3, truceMonths: 12 });
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '土默特', other: '后金', kind: '称臣', bond: '朝贡', tribute: 10, reason: '土默特内附' }, input)); need(!r.ok && !r.changed, JSON.stringify(r)); return r.reason; };
    eq(said({ reason: '' }), '缺缘由，这笔不落');
    eq([said({ bond: '' }), said({ bond: '属国' })], ['称臣要写 bond：宗藩的样子，封臣、朝贡、羁縻、藩镇之一，这笔不落', '宗藩的样子 bond 写封臣、朝贡、羁縻、藩镇之一，这笔不落']);
    eq(said({ tribute: '' }), '称臣要写 tribute：贡率，百分之几（5 到 80 的整数），这笔不落');
    eq([3, 81, 12.5, 0.1, '一成'].map((t) => said({ tribute: t })), Array(5).fill('贡率 tribute 写百分之几：5 到 80 的整数，这笔不落'));
    eq(said({ pact: '同盟', months: 12 }), '称臣不写 pact、months（pact 是立约、毁约写的，months 是立约写的），这笔不落');
    eq(said({ faction: '科尔沁' }), '科尔沁〔f-kq〕与后金〔f-hj〕正在交战：后金以「边境争端」为由向科尔沁宣战（第3回合起）。交战中不称臣，先讲和（讲和自会立停战之约），这笔不落');
    eq(said({ faction: '东江镇' }), '东江镇现奉明为宗主。改奉后金先写脱离（东江镇与明），这笔不落');
    eq([said({ faction: '后金', other: '明' }), said({ faction: '后金', other: '东江镇' })],
      ['明本是后金的藩属（往上数：明→后金），后金再奉它为宗主就成了环。要倒过来的，先写脱离，这笔不落',
        '东江镇本是后金的藩属（往上数：东江镇→明→后金），后金再奉它为宗主就成了环。要倒过来的，先写脱离，这笔不落']);
    eq(said({ faction: '明', bond: '封臣' }), '明奉后金为宗主（朝贡，贡5%）。要改宗藩的样子、贡率写改贡，这笔不落');
    const est = c.establishVassalage;
    c.establishVassalage = undefined;
    eq(said({}), '封臣那本没装上，称臣不落');
    c.establishVassalage = est;
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
  });

  await test('和战·脱离经写口落账：两方之间的宗藩解了，藩属自去、宗主不认都写脱离（faction 是断的那一方），事件簿照谁断的记；宗主那头的藩属跟着去，剧本给的宗藩名目随宗藩去；回执写原先的宗藩；账簿记谁断的、原先的宗藩；脱离以后另奉别家照称臣写', async () => {
    const c = load();
    relWorld(c);
    bondWorld(c);
    c.events.length = 0;
    const d = direct(c, 'diplomacy');
    eq(pairNow(c, 'pair:后金|科尔沁'), '后金〔f-hj〕与科尔沁〔f-kq〕：关系未记；宗藩：科尔沁奉后金为宗主（封臣「联姻盟友」，贡10%）');
    const a = d.call({ faction: '科尔沁', other: '后金', kind: '脱离', reason: '奥巴不堪后金征发' });
    need(a.changed && a.text === '科尔沁脱离后金，科尔沁不再奉后金为宗主（原是封臣「联姻盟友」，贡10%）。\n记在 m1「甲」下。', a.text || a.reason);
    const b = d.call({ faction: '明', other: 'f-dj', kind: '脱离', reason: '朝廷撤东江镇，不复给饷' });
    need(b.changed && b.text === '明与东江镇断了宗藩，东江镇不再奉明为宗主（原是藩镇，贡20%）。\n记在 m1「甲」下。', b.text || b.reason);
    eq(bonds(c, '科尔沁', '后金', '东江镇', '明'), [[null, null, null, null, []], [null, null, null, null, []], [null, null, null, null, []], [null, null, null, null, []]]);
    eq(c.events, ['封臣：科尔沁脱离后金，科尔沁不再奉后金为宗主（原是封臣「联姻盟友」，贡10%）(奥巴不堪后金征发)',
      '封臣：明与东江镇断了宗藩，东江镇不再奉明为宗主（原是藩镇，贡20%）(朝廷撤东江镇，不复给饷)']);
    eq(pairNow(c, 'pair:后金|科尔沁'), '后金〔f-hj〕与科尔沁〔f-kq〕：关系未记');
    eq(plain(d.w.book.of('m1')).map((e) => [e.field, e.sides, e.kind, e.by, e.was, e.row]),
      [['vassal_changes', [{ id: 'f-kq', name: '科尔沁' }, { id: 'f-hj', name: '后金' }], '脱离', { id: 'f-kq', name: '科尔沁' },
        { vassal: '科尔沁', liege: '后金', type: 'vassal', label: '封臣', named: '联姻盟友', tribute: 10 }, { action: 'break', vassal: '科尔沁', liege: '后金', by: '科尔沁', reason: '奥巴不堪后金征发' }],
      ['vassal_changes', [{ id: 'f-ming', name: '明' }, { id: 'f-dj', name: '东江镇' }], '脱离', { id: 'f-ming', name: '明' },
        { vassal: '东江镇', liege: '明', type: 'fanzhen', label: '藩镇', named: '', tribute: 20 }, { action: 'break', vassal: '东江镇', liege: '明', by: '明', reason: '朝廷撤东江镇，不复给饷' }]]);
    // 脱离以后另奉别家照称臣写
    const e = d.call({ faction: '科尔沁', other: '明', kind: '称臣', bond: '羁縻', tribute: 5, reason: '奥巴遣使款明' });
    need(e.changed && e.text === '科尔沁奉明为宗主（羁縻，贡5%）。\n记在 m1「甲」下。', e.text || e.reason);
  });

  await test('脱离不落的：两方之间没有宗藩（各奉别家、都没有宗主的，回话写各自的宗主）；缺缘由；写了样子、贡率等别几种的参数；封臣那本没装上。世界原样，账簿不记', async () => {
    const c = load();
    relWorld(c);
    bondWorld(c);
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '科尔沁', other: '后金', kind: '脱离', reason: '叛去' }, input)); need(!r.ok && !r.changed, JSON.stringify(r)); return r.reason; };
    eq(said({ other: '明' }), '科尔沁〔f-kq〕与明〔f-ming〕之间没有宗藩（科尔沁奉后金为宗主，明没有宗主），脱离不落');
    eq(said({ faction: '土默特' }), '土默特〔f-tm〕与后金〔f-hj〕之间没有宗藩（土默特没有宗主，后金没有宗主），脱离不落');
    eq(said({ reason: '' }), '缺缘由，这笔不落');
    eq(said({ bond: '封臣', tribute: 10 }), '脱离不写 bond、tribute（bond、tribute 是称臣、改贡写的），这笔不落');
    const brk = c.breakVassalage;
    c.breakVassalage = undefined;
    eq(said({}), '封臣那本没装上，脱离不落');
    c.breakVassalage = brk;
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
  });

  await test('和战·改贡经写口落账：两方之间宗藩的贡率改成所写，样子要一并改的写 bond（剧本给的宗藩名目照留）；两方哪一方写都行；事件簿记条款前后；回执写前后（贡率没记的写未记）；账簿记前后；样子、贡率都一样的没有改动', async () => {
    const c = load();
    relWorld(c);
    bondWorld(c);
    delete fac(c, '东江镇').tributeRate;
    c.events.length = 0;
    const d = direct(c, 'diplomacy');
    const a = d.call({ faction: '后金', other: '科尔沁', kind: '改贡', tribute: 25, reason: '后金征科尔沁兵马' });
    need(a.changed && a.text === '科尔沁奉后金为宗主，贡率 10% → 25%。\n记在 m1「甲」下。', a.text || a.reason);
    const b = d.call({ faction: '科尔沁', other: '后金', kind: '改贡', bond: '朝贡', tribute: 25, reason: '科尔沁只岁贡，不供征发' });
    need(b.changed && b.text === '科尔沁奉后金为宗主，样子由封臣改为朝贡，贡率照旧 25%。\n记在 m1「甲」下。', b.text || b.reason);
    const e = d.call({ faction: '明', other: '东江镇', kind: '改贡', tribute: 15, reason: '东江镇报海运之饷' });
    need(e.changed && e.text === '东江镇奉明为宗主，贡率 未记 → 15%。\n记在 m1「甲」下。', e.text || e.reason);
    eq(bonds(c, '科尔沁', '东江镇'), [['后金', 'tributary', '联姻盟友', 0.25, []], ['明', 'fanzhen', null, 0.15, []]]);
    eq(c.events, ['封臣：科尔沁奉后金为宗主的条款：封臣「联姻盟友」，贡10% → 封臣「联姻盟友」，贡25%(后金征科尔沁兵马)',
      '封臣：科尔沁奉后金为宗主的条款：封臣「联姻盟友」，贡25% → 朝贡「联姻盟友」，贡25%(科尔沁只岁贡，不供征发)',
      '封臣：东江镇奉明为宗主的条款：藩镇，贡率未记 → 藩镇，贡15%(东江镇报海运之饷)']);
    eq(plain(d.w.book.of('m1')).map((e) => [e.sides, e.kind, e.was.type, e.was.tribute, e.bond.type, e.bond.tribute, e.row]),
      [[[{ id: 'f-hj', name: '后金' }, { id: 'f-kq', name: '科尔沁' }], '改贡', 'vassal', 10, 'vassal', 25, { action: 'change_tribute', vassal: '科尔沁', liege: '后金', tributeRate: 0.25, reason: '后金征科尔沁兵马' }],
        [[{ id: 'f-kq', name: '科尔沁' }, { id: 'f-hj', name: '后金' }], '改贡', 'vassal', 25, 'tributary', 25,
          { action: 'change_tribute', vassal: '科尔沁', liege: '后金', tributeRate: 0.25, reason: '科尔沁只岁贡，不供征发', relationType: 'tributary' }],
        [[{ id: 'f-ming', name: '明' }, { id: 'f-dj', name: '东江镇' }], '改贡', 'fanzhen', null, 'fanzhen', 15, { action: 'change_tribute', vassal: '东江镇', liege: '明', tributeRate: 0.15, reason: '东江镇报海运之饷' }]]);
    // 样子、贡率都一样的没有改动（不写样子的照原样子比）
    const before = snap(c);
    [d.call({ faction: '科尔沁', other: '后金', kind: '改贡', tribute: 25, reason: '照旧' }), d.call({ faction: '科尔沁', other: '后金', kind: '改贡', bond: '朝贡', tribute: 25, reason: '照旧' })]
      .forEach((r) => need(r.ok && !r.changed && r.text === '科尔沁奉后金为宗主（朝贡「联姻盟友」，贡25%），没有改动', JSON.stringify(r)));
    need(snap(c) === before, '没有改动的世界原样');
    eq(d.w.book.size(), 3);
  });

  await test('改贡不落的：两方之间没有宗藩（立宗藩写称臣）；缺缘由；贡率没写、不对；样子认不出；写了别几种的参数；封臣那本没装上。世界原样，账簿不记', async () => {
    const c = load();
    relWorld(c);
    bondWorld(c);
    const d = direct(c, 'diplomacy');
    const before = snap(c);
    const said = (input) => { const r = d.call(Object.assign({ faction: '后金', other: '科尔沁', kind: '改贡', tribute: 20, reason: '加征' }, input)); need(!r.ok && !r.changed, JSON.stringify(r)); return r.reason; };
    eq(said({ other: '土默特' }), '后金〔f-hj〕与土默特〔f-tm〕之间没有宗藩（后金没有宗主，土默特没有宗主），改贡不落（立宗藩写称臣）');
    eq(said({ reason: '' }), '缺缘由，这笔不落');
    eq([said({ tribute: '' }), said({ tribute: 90 })], ['改贡要写 tribute：贡率，百分之几（5 到 80 的整数），这笔不落', '贡率 tribute 写百分之几：5 到 80 的整数，这笔不落']);
    eq(said({ bond: '附庸' }), '宗藩的样子 bond 写封臣、朝贡、羁縻、藩镇之一，这笔不落');
    eq(said({ pact: '互市', degree: '轻' }), '改贡不写 degree、pact（degree 是交好、交恶写的，pact 是立约、毁约写的），这笔不落');
    const set = c.setVassalTerms;
    c.setVassalTerms = undefined;
    eq(said({}), '封臣那本没装上，改贡不落');
    c.setVassalTerms = set;
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
  });

  await test('封臣落账器那头自己也查：缺哪件、缺藩属、藩属认不出、缺宗主、宗主认不出、已奉这家、成环（自己奉自己也算）、样子认不出、认不出哪件、没有宗主、宗主不是这家、缺条款、条款不对、封臣那本没装上的不落；称臣落到半路出错（宗主已记、贡率没改成）整批回滚；不设开关的批（过回合的主写回）落账器照旧不落', async () => {
    const c = load();
    relWorld(c);
    bondWorld(c);
    const before = snap(c);
    const failed = (row) => plain(c.applyAITurnChanges({ _strictValidation: true, narrative: '', _landFactionVassal: true, vassal_changes: [row] }).applied.failed).map((f) => f.reason);
    const no = (why) => ['vassal changes did not apply: ' + why];
    eq([failed({ vassal: '东江镇' }), failed({ action: 'establish' }), failed({ action: 'establish', vassal: '察哈尔', liege: '明' }),
      failed({ action: 'establish', vassal: '土默特' }), failed({ action: 'establish', vassal: '土默特', liege: '察哈尔' }),
      failed({ action: 'establish', vassal: '东江镇', liege: '明' })],
    [no('missing action'), no('missing vassal'), no('vassal unknown'), no('missing liege'), no('liege unknown'), no('already vassal')]);
    eq([failed({ action: 'establish', vassal: '明', liege: '东江镇' }), failed({ action: 'establish', vassal: '土默特', liege: '土默特' }),
      failed({ action: 'establish', vassal: '土默特', liege: '明', relationType: '属国' })], Array(3).fill(no('establish failed')));
    eq([failed({ action: 'adopt', vassal: '东江镇' }), failed({ action: 'break', vassal: '土默特' }), failed({ action: 'break', vassal: '东江镇', liege: '后金' }),
      failed({ action: 'change_tribute', vassal: '东江镇', liege: '后金', tributeRate: 0.1 }), failed({ action: 'change_tribute', vassal: '东江镇' }),
      failed({ action: 'change_tribute', vassal: '东江镇', relationType: '属国' })],
    [no('unknown action'), no('no liege'), no('liege mismatch'), no('liege mismatch'), no('missing terms'), no('terms not set')]);
    const set = c.setVassalTerms;
    c.setVassalTerms = undefined;
    eq(failed({ action: 'break', vassal: '东江镇' }), no('vassal system unavailable'));
    c.setVassalTerms = set;
    need(snap(c) === before, '世界原样');
    // 称臣落到半路出错：宗主已记，贡率没改成——宗主、宗主那头的藩属一并回滚（一次原子写）
    let half = null;
    c.setVassalTerms = function() { half = [fac(c, '土默特').liege, plain(fac(c, '后金').vassals)]; throw new Error('册籍污损'); };
    const d = direct(c, 'diplomacy');
    const r = d.call({ faction: '土默特', other: '后金', kind: '称臣', bond: '朝贡', tribute: 10, reason: '土默特内附' });
    c.setVassalTerms = set;
    need(!r.ok && /册籍污损/.test(r.reason), r.reason);
    eq(half, ['后金', ['科尔沁', '土默特']]);
    need(snap(c) === before, '世界原样');
    eq(d.w.book.size(), 0);
    // 不设开关的批：这个字段落账器不认（封臣那本不动）
    c.applyAITurnChanges({ vassal_changes: [{ action: 'establish', vassal: '土默特', liege: '后金', tributeRate: 0.1 }, { action: 'break', vassal: '东江镇' }] });
    eq(bonds(c, '土默特', '东江镇'), [[null, null, null, null, []], ['明', 'fanzhen', null, 0.2, []]]);
  });

  await test('过回合的回写照旧逐条调封臣落账（landFactionVassal）：样子不写是封臣，贡率不写照封臣那本的缺省；原奉别家的照旧一条改奉（事件簿写原奉谁）；脱离不写谁断的记藩属自去；改贡照写了的改；落不了的回缘由、世界不动', async () => {
    const c = load();
    relWorld(c);
    bondWorld(c);
    c.GM.eraState = { centralControl: 0.5 };
    c.events.length = 0;
    const land = (row) => { c.__vc = row; return vm.runInContext('TM.Endturn.AI.apply.landFactionVassal(__vc)', c); };
    eq([land({ action: 'establish', vassal: '土默特', liege: '后金', reason: '土默特内附' }), land({ action: 'establish', vassal: '科尔沁', liege: '明', tributeRate: 0.3 }),
      land({ action: 'change_tribute', vassal: '科尔沁', tributeRate: 0.2, reason: '减贡' }), land({ action: 'break', vassal: '东江镇', reason: '东江镇自立' })], [true, true, true, true]);
    eq(bonds(c, '土默特', '科尔沁', '东江镇', '后金', '明'), [['后金', 'vassal', null, 0.3, []], ['明', 'vassal', null, 0.2, []], [null, null, null, null, []],
      [null, null, null, null, ['土默特']], [null, null, null, null, ['科尔沁']]]);
    eq(c.events, ['封臣：土默特奉后金为宗主（封臣，贡30%）(土默特内附)', '封臣：科尔沁改奉明为宗主（原奉后金；封臣，贡30%）',
      '封臣：科尔沁奉明为宗主的条款：封臣，贡30% → 封臣，贡20%(减贡)', '封臣：东江镇脱离明，东江镇不再奉明为宗主（原是藩镇，贡20%）(东江镇自立)']);
    const before = snap(c);
    eq([land({ action: 'break', vassal: '东江镇' }), land({ action: 'establish', vassal: '后金', liege: '土默特' })], ['no liege', 'establish failed']);
    need(snap(c) === before, '落不了的世界不动');
  });

  console.log('[smoke-referee-write-faction] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
