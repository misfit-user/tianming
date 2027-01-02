#!/usr/bin/env node
// scripts/smoke-referee-reach.js — 裁判翻得到、记得下：检索翻页与只在一处搜、长文读全、看这回合落的账、自立册子（推演两分·推2b，对照 #168 补的四样）
//
// 三部官方剧本真开局，工具照裁判会话里装配好的那一套直接调。
//   检索：好的在前，报一共几处，翻得完、不重不漏；写 path 只在那一处里搜；读长文一页接一页拼得回原文；不写路径列得出局面里有哪些账。
//   看账：同一处改几次，合起来是从头到现在；子裁判只看得见归它办的件。
//   册子：立、记、改、删、销都走 edit；不合规矩的整笔不落；存档读回还在；没公开的不进心得、不给玩家看，公开要有凭据。
'use strict';
const assert = require('assert/strict');
const { open } = require('./lib-referee-opening');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + ': ' + (e && e.stack || e)); }
}
const plain = (v) => JSON.parse(JSON.stringify(v));

// 一场会话：工具照装配的来，案单上两件，m1 是玩家明发的令。看过的簿子、回执号都照循环那样给
function session(c) {
  const R = c.TM.Referee, G = c.GM, docket = R.Docket.create([
    { id: 'm1', title: '籍录义军', originId: 'morg:1', kind: 'order', known: true, orders: [], keys: ['edict:edict-pol'], publicKeys: ['edict:edict-pol'], publicBasis: { kind: 'order', ref: 'edict:edict-pol', label: '诏籍义军' }, publicBases: [{ kind: 'order', ref: 'edict:edict-pol', label: '诏籍义军' }] },
    { id: 'm2', title: '密访欠赈', originId: 'morg:2', kind: 'matter', known: false }]);
  docket.activate('m1');
  const kit = R.Casebook.assemble(G, c.P, { includeFacets: false }), book = R.seenBook(() => true);
  let seq = 0;
  const call = (name, input, view) => {
    const tool = kit.tools.find((t) => t.name === name), go = () => { const id = 'r' + (++seq); return tool.handler(Object.assign({}, input), { docket: view || docket, round: seq, receiptId: id, seen: book.bind(id, seq), receipts: () => [] }); };
    let r = go();
    if (r && !r.ok && /写前先看/.test(r.reason)) r = go();
    return r;
  };
  const edit = (matter, path, op, value) => call('edit', { matter, reason: '奉诏', edits: [Object.assign({ path, op }, value === undefined ? {} : { value })] });
  const ok = (...a) => { const r = edit(...a); assert(r.ok && r.changed, a[1] + '：' + (r.reason || r.text)); return r.text; };
  const no = (why, ...a) => { const was = JSON.stringify([G.customLedgers, G.guoku]), r = edit(...a); assert(!r.ok, a[1] + ' 不该落：' + r.text); assert.match(r.reason, why); assert.equal(JSON.stringify([G.customLedgers, G.guoku]), was, '没落的动了账'); };
  return { R, G, docket, kit, call, edit, ok, no };
}

// 一部剧本一个进程：开局再读档，三部挤在一处内存吃紧。晚唐一部就顶另外两部，分两路并着跑
if (!process.argv[2]) {
  const one = (s) => new Promise((done) => require('child_process').spawn(process.execPath, [__filename, s], { stdio: 'inherit' }).on('close', (code) => done(code === 0 ? '' : s)));
  Promise.all([one('晚唐'), one('天启').then(async (a) => [a, await one('绍宋')])]).then((r) => {
    const bad = r.flat().filter(Boolean);
    if (bad.length) console.error('没过：' + bad.join('、'));
    process.exit(bad.length ? 1 : 0);
  });
}

if (process.argv[2]) (async () => {
  const K = { 天启: { word: '陕西', deep: 'quotaPerExam', at: 'keju.quotaPerExam', tax: 'fiscalConfig.customTaxes' }, 绍宋: { word: '李纲', deep: '经总制钱', at: 'fiscalConfig.taxList.经总制钱' }, 晚唐: { word: '回鹘', deep: '仇士良', at: 'chars.仇士良' } };
  const scenario = process.argv[2];
  const k = K[scenario], c = await open(scenario), s = session(c), { R, G, call, ok, no } = s;

  await test(scenario + '·检索：报一共几处，一页页翻得完、不重不漏；写 path 只在那一处里搜；路径不对说得出', async () => {
    const first = await call('search_world', { mode: 'search', query: k.word });
    const total = Number(/^搜到 (\d+) 处，这里是第 1～14（往后翻：from=14）/.exec(first.text)[1]);
    // 晚唐搜一遍全局要大半秒，页又多：工具自己搜出来的那一页记下来对，不另搜一遍
    const seen = [], real = R.Paths.search; let page = [];
    R.Paths.search = function () { page = real.apply(this, arguments); return page; };
    for (let from = 0, n = 0; from < total; from += 40, n++) {
      assert(n < 200);
      const r = await call('search_world', { mode: 'search', query: k.word, from, limit: 40 });
      const at = [...page].map((x) => x.at), lines = r.text.split('\n').filter((l) => l.startsWith('· '));
      assert(lines.length === at.length && at.every((x, i) => lines[i].startsWith('· ' + x + '：')), r.text.slice(0, 200));
      seen.push(...at);
    }
    R.Paths.search = real;
    assert.deepEqual([seen.length, new Set(seen).size], [total, total]);
    assert.match((await call('search_world', { mode: 'search', query: k.word, from: total + 5 })).text, /from 过了头/);
    const hit = await call('search_world', { mode: 'search', query: k.deep });
    assert(hit.text.split('\n')[1].startsWith('· ' + k.at + '：'), hit.text.slice(0, 200));
    const inside = await call('search_world', { mode: 'search', query: k.word, path: 'chars', limit: 40 });
    const paths = inside.text.split('\n').filter((l) => l.startsWith('· ')).map((l) => l.slice(2));
    assert(paths.length > 3 && paths.every((p) => p.startsWith('chars.')), inside.text.slice(0, 300));
    const bad = await call('search_world', { mode: 'search', query: k.word, path: 'fiscalConfig.没有这本' });
    assert(!bad.ok || /没搜到|没有/.test(bad.text), JSON.stringify(bad));
    assert.match((await call('search_world', { mode: 'search', query: k.word, path: '没有这本.再里头' })).reason, /没有/);
  });

  await test(scenario + '·编号是个数的认得准：第几条和编号分得开，说不清的不猜；没名没号的那条，搜出来的路径指得回它自己', async () => {
    G.testRoll = [{ id: '1', name: '甲君', note: '头一条' }, { id: '0', name: '乙君', note: '次一条' }, { note: '无名的那条' }, { id: 2, name: '丁君', note: '第四条' }, { id: '甲君', name: '戊君', note: '末一条' }];
    const at = (p) => { const f = R.Paths.find(G, p); return f.error || f.hits.map((h) => h.value).join(); };
    assert.deepEqual(['[id=1]', '[id="0"]', '#0', '#1', '#2', '[id=2]', '丁君'].map((k) => at('testRoll.' + k + '.note')), ['头一条', '次一条', '头一条', '次一条', '无名的那条', '第四条', '第四条']);
    ['testRoll[1].note', 'testRoll.0.note', 'testRoll.2.note'].forEach((p) => assert.match(at(p), /说不清是哪一条：编号是 \d 的写 \[id=\d\]（.+君），第 \d 条写 #\d/));
    G.testRoll.forEach((x, i) => { const [hit] = R.Paths.search(G, x.note, { path: 'testRoll' }).filter((r) => /note$/.test(r.at)); assert.equal(R.Paths.find(G, hit.at).hits[0].box, x, '第 ' + i + ' 条搜出来的路径指到了别人：' + hit.at); });
    G.testBare = [{ note: 'a' }, { note: 'b' }];
    assert.equal(at('testBare[1].note'), 'b');
    delete G.testRoll; delete G.testBare;
    const book = (G.culturalWorks || [])[0], words = book && String(book.desc || book.content || '').split(/[，。、；：·\s]/).sort((a, b) => b.length - a.length)[0];
    if (words) assert((await call('search_world', { mode: 'search', query: words })).text.includes('culturalWorks.'), '全局搜不到典籍里的话：' + words);
  });

  await test(scenario + '·读：不写路径列出局面里有哪些账；长文一页接一页，拼回来一字不差；搜到长文里的一处，照字数翻得到', async () => {
    const top = (await call('inspect_path', {})).text + '\n' + (await call('inspect_path', { from: 60 })).text;
    ['guoku', 'chars', 'armies', 'fiscalConfig', 'officeTree', 'timeline'].forEach((r) => assert(top.includes('\n· ' + r), '没列出 ' + r));
    const text = Array.from({ length: 900 }, (_, i) => '第' + i + '营逃卒').join('，') + '。末营主将自缢';
    G.memorials.push({ id: 'long-1', title: '营伍实录', content: text });
    let got = '', from = 0, n = 0;
    for (;;) {
      const r = await call('inspect_path', { path: 'memorials.营伍实录.content', from }), m = /共 (\d+) 字，这里是第 (\d+)～(\d+)(?:（往后翻：from=(\d+)）|，到底了)：\n([\s\S]*)$/.exec(r.text);
      assert(m && ++n < 10, r.text.slice(0, 120));
      assert.equal(Number(m[1]), text.length);
      got += m[5];
      if (!m[4]) break;
      from = Number(m[4]);
    }
    assert.equal(got, text);
    const spot = (await call('search_world', { mode: 'search', query: '末营主将自缢' })).text, at = Number(/在第 (\d+) 字/.exec(spot)[1]);
    assert(spot.includes('memorials.营伍实录.content'));
    assert.match((await call('inspect_path', { path: 'memorials.营伍实录.content', from: at - 1 })).text, /末营主将自缢/);
    G.memorials.pop();
  });

  await test(scenario + '·看这回合落的账：一笔一行写着原来和现在，同一处改几次合起来是从头到现在；子裁判只看得见归它办的件', async () => {
    assert.match((await call('viewDocket', { changes: '全部' })).text, /还没有落过账/);
    const at = 'armies.' + G.armies.find((a) => a.name && a.morale > 30 && G.armies.filter((b) => b.name === a.name).length === 1).name + '.morale', was = R.Paths.find(G, at).hits[0].value;
    ok('m1', at, 'add', -3); ok('m2', 'eraState.contextDescription', 'set', '边事方殷'); ok('m1', at, 'set', was - 7);
    const all = (await call('viewDocket', { changes: '全部' })).text;
    assert.match(all, /共 3 笔：/);
    assert(all.includes('· ' + at + '：' + was + ' → ' + (was - 7) + '（改了 2 次）'), all);
    assert(all.split('\n').some((l) => /^· m2 edit（r\d+）：eraState\.contextDescription：.*→ 「边事方殷」/.test(l)), all);
    const one = (await call('viewDocket', { changes: 'm2' })).text;
    assert(/m2 名下共 1 笔/.test(one) && !one.includes(at), one);
    const sub = R.Docket.view(s.docket, ['m2'], { name: 's1' });
    const mine = (await call('viewDocket', { changes: '全部' }, sub)).text;
    assert(/共 1 笔/.test(mine) && !mine.includes(at), '子裁判看见了别人的账：' + mine);
    assert.match((await call('viewDocket', { changes: 'm1' }, sub)).reason, /案单上没有 m1/);
    assert.match((await call('viewDocket', {})).text, /^【案单状态】共 2 件/);
  });

  await test(scenario + '·看账：能只看一个写口的；别件也动过同一处的，合起来只算自己的，另说眼下是多少', async () => {
    const at = 'eraState.contextDescription';
    ok('m1', at, 'set', '一'); ok('m2', at, 'set', '二'); ok('m1', at, 'set', '三'); ok('m2', at, 'set', '四');
    const m1 = (await call('viewDocket', { changes: 'm1' })).text;
    assert(m1.includes('→ 「三」（改了 2 次；眼下是 「四」，别处也动过）'), m1);
    const edits = (await call('viewDocket', { changes: 'edit' })).text;
    assert(/^【这回合落的账】edit 共 7 笔/.test(edits), edits);
    assert.match((await call('viewDocket', { changes: 'treasury' })).text, /treasury 还没有落过账/);
    assert.match((await call('viewDocket', { changes: 'm9' })).reason, /没有 m9/);
  });

  await test(scenario + '·改账不拆底：整本账不整换，整块换不许丢东西、不许夹带归别处管的，同一个人从别处挂着的路径改不了', async () => {
    const a = G.chars.find((x) => !x.isPlayer && x.alive !== false && x.name && G.chars.filter((y) => y.name === x.name).length === 1), copy = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k.charAt(0) === '_' ? undefined : x)));
    const refuse = async (why, path, value, op) => { const was = JSON.stringify([a, G.vars, G.currency, G.fiscalConfig]), r = await call('edit', { matter: 'm1', reason: '试', edits: [{ path, op: op || 'set', value }] }); assert(!r.ok, path + ' 不该收：' + r.text); assert.match(r.reason, why, path); assert.equal(JSON.stringify([a, G.vars, G.currency, G.fiscalConfig]), was); };
    for (const k of ['vars', 'currency', 'culturalWorks', 'harem', 'classes']) if (G[k]) await refuse(/整本账|东西多/, k, Array.isArray(G[k]) ? [] : {});
    await refuse(/整块换会丢了|东西多/, 'chars.' + a.name, { name: a.name, loyalty: 1 });
    G.testBox = { who: a, 名: '盒' };
    await refuse(/这就是 chars\..+ 本身/, 'testBox.who.alive', false);
    await refuse(/这就是 chars\..+ 本身/, 'testBox.who.loyalty', 1);
    delete G.testBox;
    const find = (list, up) => (list || []).reduce((hit, d) => hit || (d.positions || []).filter((p) => p.name && p.holder && G.officeTree.indexOf(d) >= 0 && JSON.stringify(p).length < 5000).map((p) => ['officeTree.' + d.name + '.positions.' + p.name, p])[0], null);
    const seat = find(G.officeTree);
    if (seat) {
      await refuse(/用 office|东西多/, seat[0], Object.assign(copy(seat[1]), { holder: '伪人' }));
      const mark = seat[1]._mark = { 留: 1 }, r = await call('edit', { matter: 'm1', reason: '试', edits: [{ path: seat[0], op: 'set', value: Object.assign(copy(seat[1]), { duties: '专管一事' }) }] });
      assert(r.ok && r.changed, r.reason);
      const now = R.Paths.find(G, seat[0]).hits[0].value;
      assert.equal(now.duties, '专管一事'); assert.deepEqual(plain(now._mark), mark, '引擎自己的账丢了');
    }
    const taxes = (G.fiscalConfig.taxList || []).filter((t) => t.name);
    if (taxes.length > 1) await refuse(/整块换会丢了|东西多/, 'fiscalConfig.taxList', copy(taxes.slice(1)));
  });

  const L = 'customLedgers.义军名册', rows = () => G.customLedgers.义军名册.data;
  await test(scenario + '·册子：立一本、添一条、改一条、照条件改、删一条都走 edit；栏目自定；记到第几期跟着走', async () => {
    assert.match(s.edit('m1', L + '.data', 'push', { name: '王二' }).reason, /还没有的册子先立/);
    const said = ok('m1', 'customLedgers["义军名册"]', 'set', { description: '各路义军的头领与兵数', data: [{ name: '王二', 所在: '白水', 兵数: 800 }] });
    assert.match(said, /立了新册子，只有你看得见/);
    G.turn += 1;
    ok('m1', L + '.data', 'push', { name: '高迎祥', 所在: '安塞', 兵数: 3000, 已受抚: false });
    ok('m1', L + '.data.王二.兵数', 'add', 500);
    ok('m1', L + '.data.王二.欠粮', 'set', '两月');
    ok('m1', L + '.data.[所在=安塞].已受抚', 'set', true);
    assert.deepEqual(plain(rows()), [{ name: '王二', 所在: '白水', 兵数: 1300, 欠粮: '两月' }, { name: '高迎祥', 所在: '安塞', 兵数: 3000, 已受抚: true }]);
    const e = G.customLedgers.义军名册;
    assert.deepEqual([e.kind, e.originKind, e.createdTurn, e.updatedTurn, e.visibility, e.sourceMatterId, e.owner], ['array', 'referee-ledger', G.turn - 1, G.turn, 'hidden', 'm1', '全局']);
    ok('m1', L + '.data.王二', 'remove');
    assert.deepEqual(plain(rows()).map((x) => x.name), ['高迎祥']);
    assert.match((await call('inspect_path', { path: L + '.data.高迎祥' })).text, /安塞/);
    assert.match((await call('search_world', { mode: 'search', query: '高迎祥 安塞', path: 'customLedgers' })).text, /customLedgers\.义军名册\.data\.高迎祥/);
    assert(s.kit.writes.gaps.list().some((g) => g.source === 'ledger' && g.target === L), '另立册子没记进缺口单');
    G.turn -= 1;
  });

  await test(scenario + '·册子的规矩：局里本来有账的不另立，来历、公开不改，代码、太大、同名不收，一处不合整笔撤回', async () => {
    no(/局里本来就有账/, 'm1', 'customLedgers.国库', 'set', { description: '另一本国库' });
    no(/局里本来就有账/, 'm1', 'customLedgers.人物', 'set', { description: '另一本名册' });
    no(/已有这本册子/, 'm1', L, 'set', { description: '重立' });
    no(/缺 description/, 'm1', 'customLedgers.空册', 'set', { data: [] });
    no(/没有「visibility」/, 'm1', 'customLedgers.偷开', 'set', { description: '想直接公开', visibility: 'public', data: [] });
    no(/局里本来就有账/, 'm1', 'customLedgers["税目"]', 'set', { description: '另一本税目' });
    no(/setMeasureVisibility/, 'm1', L + '.visibility', 'set', 'public');
    no(/来历不改/, 'm1', L + '.originKind', 'set', 'x');
    no(/会运行的代码/, 'm1', L + '.data', 'push', { name: '甲', 备注: '<script>alert(1)</script>' });
    no(/册里已有「高迎祥」/, 'm1', L + '.data', 'push', { name: '高迎祥' });
    no(/一本册子装不下/, 'm1', L + '.data', 'push', { name: '乙', 卷: Array.from({ length: 6 }, () => '卒'.repeat(3900)) });
    no(/下划线/, 'm1', L + '.data.高迎祥._x', 'set', 1);
    no(/要清空就 set/, 'm1', L + '.data', 'remove');
    const was = JSON.stringify([G.customLedgers, G.guoku.money]);
    const r = await call('edit', { matter: 'm1', reason: '一并', edits: [{ path: L + '.data.高迎祥.兵数', op: 'add', value: 10 }, { path: 'guoku.money', op: 'add', value: -1e15 }] });
    assert(!r.ok); assert.equal(JSON.stringify([G.customLedgers, G.guoku.money]), was, '半笔落了');
    for (let i = 0; Object.keys(G.customLedgers).length < R.Ledgers.CAP; i++) R.Ledgers.create(G, '填' + i, { description: '占位' });
    no(/已有 40 本册子/, 'm1', 'customLedgers.第四十一', 'set', { description: '多一本' });
    ok('m1', 'customLedgers.填0', 'remove');
    assert(!('填0' in G.customLedgers));
    Object.keys(G.customLedgers).filter((x) => /^填/.test(x)).forEach((x) => delete G.customLedgers[x]);
  });

  await test(scenario + '·公不公开：没凭据公不开；公开了玩家连条目看得见，收回就看不见', async () => {
    const see = () => plain(R.Ledgers.listPublic(G));
    ok('m2', 'customLedgers.欠赈密单', 'set', { description: '密访所得各仓亏空', data: { 永丰仓: { 亏空石数: 42000, 经手: '仓大使私粜与晋商范家' } } });
    assert.deepEqual(see(), []);
    const show = (matter, name, more) => call('setMeasureVisibility', Object.assign({ matter, name, visibility: 'public', publicDescription: '朝廷所知各路义军', reason: '诏籍义军' }, more));
    assert.match((await show('m2', '欠赈密单')).reason, /公开凭据/);
    const opened = await show('m1', '义军名册');
    assert(opened.ok && opened.changed && /玩家都看得见/.test(opened.text), JSON.stringify(opened));
    assert.deepEqual(see().map((l) => [l.name, l.description, l.basis, l.rows]), [['义军名册', '朝廷所知各路义军', '诏籍义军', ['高迎祥：所在 安塞，兵数 3000，已受抚 是']]]);
    const M = { matter: 'm1', name: '抚局进度', description: '招抚办到几成', unit: '点', min: 0, max: 100, value: 10, reason: '局里没有' };
    assert.match((await call('registerMeasure', { ...M, description: '几成<script>x</script>' })).reason, /可执行代码/);
    assert.match((await show('m1', '义军名册', { publicDescription: '名册 ${eval (1)}' })).reason, /可执行代码/);
    assert((await call('registerMeasure', M)).ok);
    ok('m1', 'vars["裁判量·抚局进度"].value', 'set', 20);
    assert.equal(G.vars['裁判量·抚局进度'].value, 20);
    const back = await call('setMeasureVisibility', { matter: 'm1', name: '义军名册', visibility: 'hidden', reason: '收回' });
    assert(back.ok && back.changed);
    assert.deepEqual(see(), []);
  });

  await test(scenario + '·心得里写不进没公开的册子：现记着的、这回合删掉的都查得出；寻常门道不误拦', async () => {
    ok('m2', 'customLedgers.欠赈密单.data.永丰仓.经手', 'set', '仓场侍郎幕友代为遮掩');
    ok('m2', 'customLedgers.夜访录', 'set', { description: '夜访所得', data: { 南门交割暗号: { 接头: [{ name: '陈九', 所在: '通州' }] }, 旧约: '亥时运银三万两入北仓' } });
    ['m1', 'm2'].forEach((id) => s.docket.close(id, { account: '已办', result: '已办' }));
    const learn = async (body) => (await call('recordInsight', { name: '查仓门道', when: '核仓廪亏空时', body, sources: ['m1'] })).reason || '';
    assert.match(await learn('遇仓亏先查经手，仓场侍郎幕友代为遮掩的最多。'), /疑似夹带暗事或限知实情/);
    assert.match(await learn('遇仓亏先查经手，仓大使私粜与晋商范家一类最多。'), /疑似夹带暗事或限知实情/, '改掉以前写的也算没公开');
    assert.match(await learn('各仓另立欠赈密单，照单追比。'), /疑似夹带暗事或限知实情/, '册名没公开');
    R.Ledgers.create(G, '旧岁密访', { description: '去岁所得', data: [{ name: '通州', 供: '粮道私改仓斛一成二' }] });
    assert.match(await learn('仓亏常见的一样是粮道私改仓斛一成二。'), /疑似夹带暗事或限知实情/, '以前几期记着的也算');
    delete G.customLedgers.旧岁密访;
    G.evtLog.push({ type: '暗流', text: '有人', detail: { 牵连: { 上家: { 供词: [{ 话: '夜半自西华门递出黄匣' }] } } } });
    assert.match(await learn('宫门失禁先查夜半自西华门递出黄匣之类。'), /疑似夹带暗事或限知实情/, '埋得深的暗事也查得出');
    G.evtLog.pop();
    // 条目的名字、栏目名也是内情；改掉了，往后各回合照样写不出去
    assert.match(await learn('先对南门交割暗号，再开仓。'), /夹带/, '栏目名');
    assert.match(await learn('凡仓中失银，先寻陈九。'), /夹带/, '条目的名字');
    const swap = session(c); swap.ok('m2', 'customLedgers.夜访录.data.旧约', 'set', '事已罢'); swap.ok('m2', 'customLedgers.夜访录.data.南门交割暗号', 'remove');
    G.turn += 1;
    const next = session(c); ['m1', 'm2'].forEach((id) => next.docket.close(id, { account: '已办', result: '已办' }));
    const later = async (body) => (await next.call('recordInsight', { name: '查仓门道', when: '核仓廪亏空时', body, sources: ['m1'] })).reason || '';
    for (const body of ['若见亥时运银三万两入北仓即封。', '先对南门交割暗号，再开仓。', '凡仓中失银，先寻陈九。']) assert.match(await later(body), /夹带/, '上回合改掉的旧密：' + body);
    assert.doesNotMatch(await later('仓亏先问经手，再核出入两簿，接头的人与簿对不上的才立案。'), /夹带/);
    G.turn -= 1;
    assert.doesNotMatch(await learn('仓亏先问经手，再核出入两簿，人与簿对不上的才立案。'), /夹带/);
  });

  await test(scenario + '·存了档再读回来：册子一样不少，还接着记得下去，开卷告诉裁判手上有哪几本', async () => {
    const old = c.GM, was = JSON.stringify(old.customLedgers), state = plain(c._buildSaveState({ format: 'idb', detach: true }));
    await c.fullLoadGame({ gameState: state }, { source: 'referee-reach-smoke' });
    for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 25));
    assert.notEqual(c.GM, old);
    assert.equal(JSON.stringify(c.GM.customLedgers), was);
    const again = session(c);
    again.ok('m1', L + '.data', 'push', { name: '张存孟', 所在: '洛川' });
    assert.deepEqual(plain(c.GM.customLedgers.义军名册.data).map((x) => x.name), ['高迎祥', '张存孟']);
    const first = R.Casebook.assemble(c.GM, c.P, {}).firstMessage;
    assert.match(first, /【你以前立的册子（inspect_path 看，edit 接着记）】\n· customLedgers\.义军名册（2 条，全局，只有你看得见，第 \d+ 期记到）：各路义军的头领与兵数/);
  });
  console.log(`\nsmoke-referee-reach ${process.argv[2]}: ${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
