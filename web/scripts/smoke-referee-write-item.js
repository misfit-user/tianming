#!/usr/bin/env node
// scripts/smoke-referee-write-item.js — 裁判的写口：物品（推演两分·推2b-3 人物九）
//
// 真落账代码（写回入口的打包、回写里抽出的落法）和裁判的循环一起装进 vm，桩模型照脚本调写口。
// 断言世界真的变了、回执写的是落账以后的实况、落了的那笔记在它办的那件下。易手：落到人手里照编号认人、记他的名字；落到处所照字记；
// 玩家已得跟着持有者走（落到玩家所扮的人手里是已得，别的都不是），变了的记一条大事记。各方的人一样落。
// 同名的物品各有编号的照编号落到那一件；认不出、都没编号的同名物品、已殁的人、名册里同名的人、place 写成人名、写错写漏的都不落，世界原样。
// 已是这个持有者、已得也对得上的没有改动。写前先看「物品」那类。落账没装上、落账认不出的整笔不落。
'use strict';
const { need, plain, eq, boot, model, stub, fixture, noViolations } = require('./lib-referee-stub');

const BEFORE = ['tm-utils.js', 'tm-change-queue.js', 'tm-indices.js', 'tm-relations.js', 'tm-faction-perspective.js', 'tm-faction-membership.js',
  'tm-ai-change-pathutils.js', 'tm-ai-change-army.js', 'tm-ai-change-narrative.js', 'generated/tm-ai-change-applier.bundle.js', 'tm-ai-apply-deaths.js', 'tm-endturn-apply.js'];
const AFTER = ['tm-referee-writes.js', 'tm-referee-write-item.js'];

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}

// 照官方剧本开出来的局的样子：物品多有编号（崇祯旧本没有），持有者记的是字；开局玩家已得一概记成未得（持有者是玩家所扮的人的也一样）
function world() {
  return {
    turn: 5, _campaignId: 'camp', _timelineId: 'tl',
    chars: [
      { id: 'c-zyj', name: '朱由检', isPlayer: true, alive: true, officialTitle: '皇帝', faction: '明' },
      { id: 'c-ycw', name: '袁崇焕', alive: true, officialTitle: '蓟辽督师', faction: '明' },
      { id: 'c-htj', name: '皇太极', alive: true, title: '大汗', faction: '后金' },
      { id: 'c-nhc', name: '努尔哈赤', alive: false, dead: true, title: '天命汗', faction: '后金' },
      { id: 'c-wzx', name: '魏忠贤', alive: false, _fakeDeath: true, officialTitle: '司礼监秉笔', faction: '明' },
      { id: 'c-wz1', name: '王忠', alive: true, officialTitle: '知县', faction: '明' },
      { id: 'c-wz2', name: '王忠', alive: true, title: '牛录额真', faction: '后金' },
      // 旧档人物：没编号，同名两位
      { name: '李三', alive: true, faction: '明' },
      { name: '李三', alive: true, faction: '后金' }
    ],
    facs: [
      { id: 'f-ming', name: '明', leader: '朱由检', leaderId: 'c-zyj', isPlayer: true },
      { id: 'f-hj', name: '后金', leader: '皇太极', leaderId: 'c-htj' }
    ],
    items: [
      { id: 'it-sfj', name: '尚方剑', type: 'weapon', owner: '袁崇焕', acquired: false },
      { id: 'it-hdzb', name: '皇帝之宝', type: 'seal', owner: '朱由检', acquired: false },
      { id: 'it-dsz', name: '大晟钟', type: 'treasure', owner: '(为金所掠)' },
      { id: 'it-hf', name: '虎符', type: 'token', owner: '兵部尚书崔呈秀', acquired: false },
      { id: 'it-mg1', name: '明光铠', type: 'armor', owner: '将帅', acquired: false },
      { id: 'it-mg2', name: '明光铠', type: 'armor', owner: '袁崇焕', acquired: false },
      // 崇祯旧本的物品：没编号；同名两件
      { name: '河防图', type: 'document', owner: '工部' },
      { name: '红衣大炮', type: 'weapon', owner: '关宁军' },
      { name: '红衣大炮', type: 'weapon', owner: '京营' }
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
const thing = (c, id) => c.GM.items.find((it) => it.id === id);
const news = (c) => { const eb = []; c.addEB = (k, t) => eb.push([k, t]); return eb; };
// 测试自备的「查」（正式的查的工具是推3 的事）：给模型看一样东西的现值，记进这条对话看过的
function peek(c) {
  return {
    name: 'peek', description: '查', effect: 'read', parameters: { type: 'object', properties: { ref: { type: 'string' } }, required: ['ref'] },
    handler: (input, ctx) => { const n = c.TM.Referee.Writes.show(ctx, input.ref); return n ? { ok: true, text: n.text } : { ok: false, reason: '认不出「' + input.ref + '」' }; }
  };
}
// 不走循环、直接调写口：开一件，按调用先后编回执号。写之前先把物品册看一遍（blind：不替模型先看，测写前闸）
function direct(c, blind) {
  const R = c.TM.Referee, w = R.Writes.create();
  const docket = R.Docket.create([{ title: '甲' }]);
  docket.activate('m1');
  const book = R.seenBook(() => true);
  let seq = 0, round = 0;
  const call = (input) => {
    const tool = w.tools.find((t) => t.name === 'item');
    if (!blind) {
      const ctx = { seen: book.bind('look' + (++round), round) };
      c.GM.items.forEach((it) => R.Writes.show(ctx, 'item:' + (it.id || it.name)));
    }
    const rid = 'x' + (++seq); round++;
    return plain(tool.handler(input, { docket, round, receiptId: rid, seen: book.bind(rid, round) }));
  };
  const said = (input) => { const r = call(Object.assign({ reason: '这回合的事' }, input)); return [r.ok, r.changed, r.reason || r.text]; };
  const now = (ref) => { const n = R.Writes.show({ seen: book.bind('now' + (++round), round) }, ref); return n && n.text; };
  return { w, said, now };
}
// 世界的快照：键排了序比
const sorted = (v) => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = sorted(v[k]); return o; }, {}) : v;
const snap = (c) => JSON.stringify(sorted(plain(c.GM)));

(async () => {
  await test('易手经写口落账：查过这件再写；落到玩家所扮的人手里，玩家得之、记一条大事记；回执写持有者原来、现在；账簿记在那件下，现值跟着变', async () => {
    const m = model();
    const s = await stub([
      m.use([['open', { id: 'm1' }], ['peek', { ref: 'item:it-sfj' }]]),
      m.use([['item', { item: '尚方剑', holder: '朱由检', reason: '督师擅杀毛文龙，收回御赐' }]]),
      m.use([['close', { id: 'm1', account: '收回尚方剑' }]]),
      m.say('收工。')
    ]);
    const c = load(s.url);
    const eb = news(c);
    const w = c.TM.Referee.Writes.create();
    const f = fixture(c, { addTools: () => w.tools.concat(peek(c)), items: [{ title: '辽东事' }], firstMessage: '这次推演的案单：\n- m1「辽东事」' });
    const r = await f.run.go();
    noViolations(s);
    await s.close();
    eq(plain(r.stop).reason, 'done');
    const peeks = plain(f.run.receipts()).filter((x) => x.tool === 'peek').map((x) => x.content);
    need(peeks[0].endsWith('尚方剑〔it-sfj〕：持有者 袁崇焕（明·蓟辽督师）；玩家未得'), peeks[0]);
    const rows = plain(f.run.receipts()).filter((x) => x.tool === 'item');
    eq(rows.map((x) => x.tag), ['已落']);
    need(rows[0].content === '【回执 r3·已落】尚方剑〔it-sfj〕·持有者 袁崇焕（明·蓟辽督师） → 朱由检（明·皇帝）；玩家得之（记了一条大事记）。\n记在 m1「辽东事」下。', rows[0].content);
    eq([thing(c, 'it-sfj').owner, thing(c, 'it-sfj').acquired], ['朱由检', true]);
    eq(eb, [['物品', '获得尚方剑：督师擅杀毛文龙，收回御赐']]);
    eq(plain(w.book.of('m1')).map((e) => [e.tool, e.field, e.item, e.kind, e.row, e.from, e.to, e.receipt]),
      [['item', 'item_changes', { id: 'it-sfj', name: '尚方剑' }, '易手',
        { name: '尚方剑', owner: '朱由检', holder: 'char', reason: '督师擅杀毛文龙，收回御赐', itemId: 'it-sfj', characterId: 'c-zyj' },
        { owner: '袁崇焕', acquired: false }, { owner: '朱由检', acquired: true }, 'r3']]);
    eq(direct(c).now('item:it-sfj'), '尚方剑〔it-sfj〕：持有者 朱由检（明·皇帝）；玩家已得');
  });

  await test('各方的人一样落：落到别方的人手里玩家失之；诈死的照收；落到处所照字记；持有者记的字认不出是谁的，现值照字写', async () => {
    const c = load();
    const eb = news(c);
    const d = direct(c);
    eq(d.now('item:虎符'), '虎符〔it-hf〕：持有者 「兵部尚书崔呈秀」；玩家未得');
    eq(d.said({ item: '皇帝之宝', holder: '皇太极', reason: '城破，宝玺为金所得' }),
      [true, true, '皇帝之宝〔it-hdzb〕·持有者 朱由检（明·皇帝） → 皇太极（后金·大汗）。\n记在 m1「甲」下。']);
    eq([thing(c, 'it-hdzb').owner, thing(c, 'it-hdzb').acquired], ['皇太极', false]);
    eq(d.said({ item: 'it-hf', holder: '魏忠贤', reason: '矫诏夺符' }),
      [true, true, '虎符〔it-hf〕·持有者 「兵部尚书崔呈秀」 → 魏忠贤（明·司礼监秉笔·已殁）。\n记在 m1「甲」下。']);
    eq(d.said({ item: '大晟钟', place: '宗庙', reason: '金人归还礼器' }),
      [true, true, '大晟钟〔it-dsz〕·持有者 「(为金所掠)」 → 「宗庙」。\n记在 m1「甲」下。']);
    eq([thing(c, 'it-dsz').owner, thing(c, 'it-dsz').acquired], ['宗庙', false]);
    eq(eb, [], '玩家已得没变的不记大事记');
    // 落到玩家所扮的人手里得之，再落到处所失之
    eq(d.said({ item: '大晟钟', holder: '朱由检', reason: '御前陈设' })[2], '大晟钟〔it-dsz〕·持有者 「宗庙」 → 朱由检（明·皇帝）；玩家得之（记了一条大事记）。\n记在 m1「甲」下。');
    eq(d.said({ item: '大晟钟', place: '毁于兵火', reason: '宫城大火' })[2], '大晟钟〔it-dsz〕·持有者 朱由检（明·皇帝） → 「毁于兵火」；玩家失之（记了一条大事记）。\n记在 m1「甲」下。');
    eq(eb, [['物品', '获得大晟钟：御前陈设'], ['物品', '失去大晟钟：宫城大火']]);
  });

  await test('玩家已得跟着持有者走：开局记成未得、持有者是玩家所扮的人的，写他照落（得之）；已是他的、已得的没有改动；玩家所扮的人照名字认', async () => {
    const c = load();
    const eb = news(c);
    const d = direct(c);
    eq(d.said({ item: '皇帝之宝', holder: '朱由检', reason: '登极' }),
      [true, true, '皇帝之宝〔it-hdzb〕·持有者 朱由检（明·皇帝） → 朱由检（明·皇帝）；玩家得之（记了一条大事记）。\n记在 m1「甲」下。']);
    const before = snap(c);
    eq(d.said({ item: 'it-hdzb', holder: 'c-zyj', reason: '再写一遍' }), [true, false, '皇帝之宝〔it-hdzb〕：持有者已是 朱由检（明·皇帝），玩家已得，没有改动。']);
    eq(d.said({ item: '河防图', place: '工部', reason: '照旧' }), [true, false, '河防图：持有者已是 「工部」，玩家未得，没有改动。']);
    need(snap(c) === before, '没有改动的世界不动');
    eq(eb, [['物品', '获得皇帝之宝：登极']]);
    // 没标 isPlayer 的，照名字对上 P.playerInfo.characterName 认
    const c2 = load();
    delete c2.GM.chars.find((ch) => ch.id === 'c-zyj').isPlayer;
    eq(direct(c2).said({ item: '尚方剑', holder: '朱由检', reason: '收回' })[2], '尚方剑〔it-sfj〕·持有者 袁崇焕（明·蓟辽督师） → 朱由检（明·皇帝）；玩家得之（记了一条大事记）。\n记在 m1「甲」下。');
    eq(thing(c2, 'it-sfj').acquired, true);
    eq(direct(c2).said({ item: '尚方剑', holder: '朱由检', reason: '再写' }), [true, false, '尚方剑〔it-sfj〕：持有者已是 朱由检（明·皇帝），玩家已得，没有改动。']);
  });

  await test('同名的物品各有编号的照编号落到那一件；没编号的照全名落（要只有一件叫这个的）', async () => {
    const c = load();
    const d = direct(c);
    eq(d.said({ item: '明光铠', holder: '袁崇焕', reason: '赐甲' }),
      [false, false, '物品册里有2件「明光铠」：明光铠（持有者：将帅）〔it-mg1〕；明光铠（持有者：袁崇焕）〔it-mg2〕。这笔不落']);
    eq(d.said({ item: 'it-mg2', holder: '皇太极', reason: '阵上缴获' })[1], true);
    eq([thing(c, 'it-mg1').owner, thing(c, 'it-mg2').owner], ['将帅', '皇太极']);
    eq(d.said({ item: '河防图', holder: '袁崇焕', reason: '督师调阅' }),
      [true, true, '河防图·持有者 「工部」 → 袁崇焕（明·蓟辽督师）。\n记在 m1「甲」下。']);
    eq(c.GM.items.filter((it) => it.name === '河防图').map((it) => [it.owner, it.acquired]), [['袁崇焕', false]]);
    eq(plain(d.w.book.of('m1')).map((e) => [e.item, e.row]).slice(-1),
      [[{ id: null, name: '河防图' }, { name: '河防图', owner: '袁崇焕', holder: 'char', reason: '督师调阅', characterId: 'c-ycw' }]]);
  });

  await test('不落：认不出的、都没编号的同名物品、已殁的人、名册里同名的人、place 写成人名、两样都写或都没写、写错写漏的；世界原样', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    eq(d.said({ item: '皇帝之玺', holder: '朱由检' }), [false, false, '未找到物品「皇帝之玺」；近似：皇帝之宝（持有者：朱由检）。这笔不落']);
    eq(d.said({ item: '传国玉玺', holder: '朱由检' }), [false, false, '未找到物品「传国玉玺」；物品册里没有相近的名字。这笔不落']);
    eq(d.said({ item: '红衣大炮', holder: '袁崇焕' }),
      [false, false, '物品册里有2件「红衣大炮」：红衣大炮（持有者：关宁军）；红衣大炮（持有者：京营）。这几件都没有编号，落账分不清是哪一件。这笔不落']);
    eq(d.said({ item: '尚方剑', holder: '努尔哈赤' }), [false, false, '努尔哈赤（后金·天命汗·已殁）〔c-nhc〕已殁：遗物落到谁手里写谁（人写 holder，处所写 place）。这笔不落']);
    const twins = '名册里叫「王忠」的不止一位：王忠（后金·牛录额真）〔c-wz2〕；王忠（明·知县）〔c-wz1〕。物品的持有者只记名字，记了分不清是哪一位，这笔不落';
    eq(d.said({ item: '尚方剑', holder: '王忠', side: '后金' }), [false, false, twins]);
    eq(d.said({ item: '尚方剑', holder: 'c-wz2' }), [false, false, twins]);
    eq(d.said({ item: '尚方剑', holder: '王忠' }), [false, false, '名册里有2位「王忠」：王忠（明·知县）〔c-wz1〕；王忠（后金·牛录额真）〔c-wz2〕。这笔不落']);
    eq(d.said({ item: '尚方剑', holder: '张三' }), [false, false, '未找到「张三」；近似：李三（明）；李三（后金）。这笔不落']);
    eq(d.said({ item: '尚方剑', holder: '诸葛亮' }), [false, false, '未找到「诸葛亮」；名册里没有相近的名字。这笔不落']);
    eq(d.said({ item: '尚方剑', holder: '皇太极', side: '明' })[2], '明那一方未找到「皇太极」；别的方有：皇太极（后金·大汗）〔c-htj〕。这笔不落');
    eq(d.said({ item: '尚方剑', place: '袁崇焕' }), [false, false, '「袁崇焕」是名册里的人（袁崇焕（明·蓟辽督师）〔c-ycw〕）：落到人手里写 holder，这笔不落']);
    eq(d.said({ item: '尚方剑', place: '李三' }), [false, false, '「李三」是名册里的人（李三（明）；李三（后金））：落到人手里写 holder，这笔不落']);
    eq(d.said({ item: '尚方剑', holder: '朱由检', place: '宗庙' }), [false, false, 'holder、place 只写一样：落到谁手里写 holder，落到哪里写 place。这笔不落']);
    eq(d.said({ item: '尚方剑' }), [false, false, '要写落到谁手里（holder）或落到哪里（place）。这笔不落']);
    eq(d.said({ item: '尚方剑', place: '宗庙', side: '明' }), [false, false, 'side 写的是 holder 那人是哪一方的，写了 place 不写 side。这笔不落']);
    eq(d.said({ item: '尚方剑', place: '宗'.repeat(21) }), [false, false, 'place 写 20 字以内（处所、去向），这笔不落']);
    eq(d.said({ item: '尚方剑', holder: '朱由检', reason: '  ' }), [false, false, '缺缘由，这笔不落']);
    eq(d.said({ holder: '朱由检' }), [false, false, '没写是哪件物品。这笔不落']);
    need(snap(c) === before, '不落的世界不动');
  });

  await test('先看「物品」那类：没看过这件就写，写前闸先不落，回执给现值；照现值再写一次就落', async () => {
    const c = load();
    const d = direct(c, true);
    const go = { item: '尚方剑', holder: '皇太极', reason: '督师降金' };
    const before = snap(c);
    eq(d.said(go), [false, false, '写前先看，这笔先不落。现值：尚方剑〔it-sfj〕：持有者 袁崇焕（明·蓟辽督师）；玩家未得（这次对话里你还没看过）。照现值再写一次就落']);
    need(snap(c) === before, '先不落的世界不动');
    eq(d.said(go)[1], true);
    eq(thing(c, 'it-sfj').owner, '皇太极');
  });

  await test('落账没装上、落账认不出的整笔不落，世界原样；落账那段写口这条路照编号认物品、认人，名字对不上的不落', async () => {
    const c = load();
    const d = direct(c);
    const before = snap(c);
    const A = c.TM.Endturn.AI.apply, land = A.landItemChange;
    delete A.landItemChange;
    eq(d.said({ item: '尚方剑', holder: '朱由检' }), [false, false, '落账没收，整笔没落：物品落账没装上']);
    A.landItemChange = land;
    need(snap(c) === before, '落账没收的世界不动');
    const R = { referee: true };
    eq([land({}, R), land({ name: '尚方剑', itemId: 'it-hf', owner: '朱由检', holder: 'char' }, R), land({ name: '河防图', owner: '朱由检', holder: 'char', characterId: 'c-ycw' }, R),
      land({ name: '尚方剑', itemId: 'it-sfj', owner: ' ', holder: 'place' }, R), land({ name: '尚方剑', itemId: 'it-sfj', owner: '宗庙' }, R),
      land({ name: '红衣大炮', owner: '宗庙', holder: 'place' }, R)],
    ['缺物品', '认不出物品', '认不出人', '缺持有者', '持有者是人还是处所不明', '认不出物品']);
    need(snap(c) === before, '落账认不出的世界不动');
  });

  console.log('[smoke-referee-write-item] ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
