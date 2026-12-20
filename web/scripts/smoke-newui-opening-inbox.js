#!/usr/bin/env node
'use strict';
// 走正式剧本加载、开局钩子、读档默认值和新界面 ES 适配器，不以模板条数冒充可见条数。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');
const web = path.resolve(__dirname, '..');
const sid = 'sc-jianyan1-1127-shaosong';

// 同 smoke-tang840-opening-ledgers，复用真实启动环境；关掉联网预热，恢复本地奏疏生成。
const file = path.join(__dirname, 'smoke-start-game-data-integrity.js');
const source = fs.readFileSync(file, 'utf8').replace(/^#![^\n]*\n/, '');
// 仅加载启动工具定义，不运行原文件的独立 main 测试。
const main = require('acorn').parse(source, { ecmaVersion: 'latest' }).body
  .find(node => node.type === 'ExpressionStatement' && node.expression.callee?.object?.callee?.id?.name === 'main');
assert(main, 'startup fixture missing');
const host = new Function('require', '__dirname', '__filename',
  source.slice(0, main.start).replace('generateMemorials = function(){};', '') +
  '\nreturn { loadGame, dispose: () => disposeGame() };')(require, __dirname, file);
const w = host.loadGame(sid);
try {
  w.P.ai.key = '';
  w.doActualStart(sid);
  assert.equal(w.GM.turn, 1);
  const ui = esbuild.buildSync({
    stdin: { contents: "export * as D from './ui/adapter/edict.js'; export * as S from './ui/adapter/select.js'; export * as L from './ui/adapter/letters.js'; export * as F from './ui/adapter/fiscal.js';", resolveDir: web },
    bundle: true, format: 'iife', globalName: 'uiTest', write: false
  });
  vm.runInContext(ui.outputFiles[0].text, w);
  const { D, S, L, F } = w.uiTest;
  const g = w.GM;
  const checks = [];
  function test(title, run) {
    try { run(); console.log('PASS ' + title); }
    catch (error) { console.error(title, error); checks.push(title); }
  }

  test('预置奏疏：收到、留中、批复、旧档补全、历史隔离', () => {
    const rows = g.memorials;
    const originals = w.findScenarioById(sid).memorials;
    assert.equal(originals.length, 9);
    assert.equal(rows.length, 9);
    assert.equal(S.memorials().length, 9);
    assert.equal(S.docket().filter(m => m.group === 'pending').length, 9);
    assert(rows.every(m => m.status === 'pending' && m.turn === 1));
    assert(originals.every(m => m.status == null && m.turn == null), '不得改写剧本模板');
    w._stageMemorialDecision(rows[0], 'approved', '准');
    w._holdMemorial(rows[1].id, '再议');
    assert.equal(S.memorials().length, 8);
    assert.equal(S.docket().find(m => m.id === rows[0].id).group, 'done');
    assert.equal(S.docket().find(m => m.id === rows[1].id).group, 'held');
    delete rows[2].status; delete rows[2].turn; // 修复前的同剧本存档
    rows.push({ id: 'reply', _sid: sid, reply: '已批' }, { id: 'old', _sid: sid, turn: 0 },
      { id: 'decided', _sid: sid, status: 'approved' }, { id: 'historical', _sid: sid, status: 'archived', turn: 2 },
      { id: 'not-opening' }, { id: 'elsewhere', _sid: 'other' }, { id: 'future', _sid: sid, turn: 4, status: 'pending' });
    g.turn = 2;
    w._ensureGMDefaults(g, w.P);
    w._ensureGMDefaults(g, w.P);
    assert.equal(rows[2].status, 'pending');
    assert.equal(rows[2].turn, 1);
    assert.equal(rows[0].reply, '准');
    assert.equal(rows[1].status, 'pending_review');
    assert.equal(S.memorials().length, 8);
    assert.equal(S.docket().length, 8);
    assert(S.docket().every(m => m.turn === 1 && m.group !== 'done'));
    g.turn = 1;
  });

  test('开场鸿雁：本人收件、署名去信、他人私信、无名册来信各归其位', () => {
    g.turn = 1;
    assert.equal(g.letters.length, 21, '原信完整保留');
    const box = L.inbox();
    assert.equal(box.fresh.length, 6);
    assert.equal(L.unreadTotal(), 6);
    assert.equal(Array.from(L.freshFrom()).sort().join(), ['李纲', '宗泽', '孟太后', '赵佶', '渡江流民耆老'].sort().join());
    assert(box.fresh.every(v => !v.out && v.statusText === '来函已收'));
    assert.equal(box.recent.length, 1);
    const out = box.recent[0];
    assert(out.out && out.to === '孟太后' && !out.unread && !out.can.reply);
    assert.equal(L.thread('孟太后').length, 2);
    assert.equal(L.person('渡江流民耆老').away, 'unknown');
    assert.equal(L.contacts().find(c => c.name === '韩世忠')?.fresh || 0, 0);
    assert.equal(L.thread('韩世忠').length, 0);
    assert.equal(L.thread('宗泽').length, 2);
    assert.equal(L.intercepted().length, 0, '不能凭空截获他人私信');
    const hidden = g.letters.find(l => l.to === '梁氏');
    assert.equal(L.letter(hidden.id), null);
    assert.equal(w._ltCountUnread('韩世忠'), 0);
    assert.equal(w._ltCountUnread('宗泽'), 2);
    assert(!w.getLocationPromptInjection().includes('赵构→皇帝'));
    L.markRead(hidden.id);
    L.markAllRead();
    assert(!hidden._playerRead && !g.letters.find(l => l.id === out.id)._playerRead);
    assert.equal(L.unreadTotal(), 0);
    const notices = [];
    w.addEB = (type, text) => { if (type === '传书') notices.push(text); };
    w._settleLettersAndTravel();
    assert(!notices.some(t => /韩世忠|秦桧|黄潜善|赵构/.test(t)), '结算不能重新冒出来函');
    assert.equal(L.inbox().waiting.length, 6);
    assert.equal(L.unreadTotal(), 0);
  });

  test('鸿雁兼容：人物 ID 优先、改换身份、旧信、在途、截获、回书、已故', () => {
    const pc = { id: 'pc', name: '李瀍', isPlayer: true };
    w.GM = { turn: 4, playerCharacterId: 'pc', playerInfo: { characterId: 'pc', characterName: pc.name, playerRole: 'character' },
      chars: [pc, { name: '故人', alive: false }, { id: 'other', name: '崔珙', location: '扬州' }],
      _npcCorrespondence: [{ turn: 4, from: '甲', to: '乙', content: '确已截获' }],
      letters: [
        { id: 'sent', from: '玩家', to: '甲', status: 'returned', reply: '覆书', replyTurn: 4 },
        { id: 'sent-name', from: '李瀍', to: '崔珙', status: 'returned', reply: '回信', replyTurn: 4 },
        { id: 'by-name', from: '李德裕', to: '李瀍', status: 'delivered', _npcInitiated: true },
        { id: 'by-id', from: '崔珙', toId: 'pc', to: '旧名', status: 'returned', _npcInitiated: true },
        { id: 'wrong-id', from: '甲', toId: 'other', to: '李瀍', status: 'returned', _npcInitiated: true },
        { id: 'title', from: '乙', to: '陛下', status: 'delivered', _npcInitiated: true },
        { id: 'reader', from: '丙', to: '玩家', status: 'returned', _playerRead: true },
        { id: 'legacy', from: '丁', status: 'returned', _npcInitiated: true },
        { id: 'private', from: '崔珙', to: '甲', status: 'returned', reply: '私信', _starred: true, _npcInitiated: true },
        { id: 'travel', from: '故人', to: '玩家', status: 'traveling', content: '未到' },
        { id: 'lost', from: '玩家', to: '崔珙', status: 'intercepted' },
        { id: 'old-reply', from: '玩家', to: '己', status: 'returned', reply: '已阅回书', _replyRead: true }
      ] };
    const visible = L.inbox(new Set(['private']));
    assert.equal(L.unreadTotal(), 5);
    assert.equal(visible.fresh.map(v => v.id).sort().join(), 'by-id,by-name,legacy,sent,sent-name');
    assert.equal(visible.trouble[0].id, 'lost');
    assert.equal(visible.recent[0].id, 'reader');
    assert.equal(visible.transit[0].content, '');
    assert.equal(visible.starred.length, 0);
    assert.equal(L.intercepted()[0].content, '确已截获');
    assert.equal(L.person('故人').away, 'dead');
    L.markAllRead();
    assert.equal(L.unreadTotal(), 0);
    assert(w.GM.letters[0]._replySeen && w.GM.letters[1]._replySeen && !w.GM.letters[9]._playerRead);
    w.GM.playerCharacterId = 'other';
    assert.equal(L.letter('by-id').out, true, '附身原发件人，按当前身份重算');
    assert.equal(L.letter('wrong-id').out, false);
    assert.equal(L.letter('by-name'), null, '旧身份的姓名不可继续收信');
    assert.equal(L.letter('legacy'), null);
    assert.equal(L.letter('sent'), null);
    const route = w._ltPlayerRoute(w.GM);
    assert.equal(route({ from: '甲', recipient: '乙', _npcInitiated: true }), '');
    assert.equal(route({ from: '玩家', fromId: 'pc', to: '乙' }), '');
    w.GM = g;
  });

  test('赈济：三档金额、动态货币、清册措辞、诏令识别，不在拟稿时扣款', () => {
    w.GM = g;
    const balance = g.guoku.balance;
    const grain = g.guoku.ledgers.grain.stock;
    assert.equal(F.money().unit, '贯');
    let legacy;
    w.openGenericModal = (title, text) => { legacy = text; };
    const currency = w.CurrencyUnit;
    for (const unit of ['贯', '两', '钱']) {
      if (unit !== '贯') w.CurrencyUnit = { getUnit: () => ({ money: unit }) };
      w._guoku_openGranary();
      for (const [i, [scale, , note]] of F.MEASURES.granary.entries()) {
        const amount = ['五万', '十五万', '五十万'][i] + unit;
        assert(note.includes(amount) && legacy.includes(amount), '新旧界面金额应相同：' + amount);
        F.granary(scale);
        const draft = g._edictSuggestions.at(-1).content;
        assert(draft.includes(amount) && !/粟米|万石/.test(draft), draft);
        const actions = w.extractEdictFiscalActions(draft);
        assert.equal(actions.length, 1);
        assert.equal(actions[0].type, 'openGranary');
        assert.equal(actions[0].tier, scale);
      }
    }
    w.CurrencyUnit = currency;
    assert.equal(g.guoku.balance, balance);
    assert.equal(g.guoku.ledgers.grain.stock, grain);
    for (const [scale, cost] of [['county', 50000], ['regional', 150000], ['national', 500000]]) {
      const before = g.guoku.balance;
      assert(w.GuokuEngine.Actions.openGranary(scale).success);
      assert.equal(before - g.guoku.balance, cost);
      assert.equal(g.guoku.ledgers.grain.stock, grain);
    }
  });
  test('私信按人物收发：推演、回书、改换视角、存读档与在途隔离', () => {
    w.fetch = () => { throw Error('offline test'); };
    w.renderLetterPanel = () => {}; // 本项走新界面，旧版名册渲染另有专测。
    const summary = () => {
      w.P.ai.key = 'offline-fixture';
      try { return w.EndTurnHooks.collectFragments({}).find(f => f.name === 'letters-recent')?.text || ''; }
      finally { w.P.ai.key = ''; }
    };
    const ops = () => w.TM.Endturn.AgentMode.playerOpsDigest({ input: {} }, w.GM, 1);
    const calibration = () => w.TM.PartyClassLlmCalibrator.buildSnapshot(w.GM).playerOperations.recentLetters;
    const agenda = () => JSON.stringify(w._cc2_collectAgendaSources({ max: 200 }));
    const person = name => g.chars.find(c => c.name === name);
    const zhao = person('赵构'), li = person('李纲'), zong = person('宗泽');
    const start = summary();
    assert.equal(start.split('\n').filter(x => x.startsWith('[T1·')).length, 7);
    assert(start.includes('赵构→孟太后') && start.includes('赵佶→赵构'));
    assert(!ops().includes('鸿雁书信'), '预置书信不是本回合操作');
    assert.equal(calibration().length, 7);
    for (const l of g.letters.filter(l => !L.letter(l.id))) {
      assert(!start.includes(l.content.replace(/\s+/g, ' ').slice(0, 20)), l.from + '→' + l.to);
    }
    const entry = g.letters.find(l => l.from === zong.name && L.letter(l.id)?.can.reply);
    const secret = '只有赵构与宗泽的密书甲';
    const result = L.send({ targets: [zong.name], content: secret, replyingTo: entry.id });
    assert(result.ok && result.count === 1 && entry._playerReplied);
    const sent = g.letters.at(-1);
    assert.equal(sent.fromId, zhao.id);
    assert.equal(sent.toId, zong.id);
    assert.equal(sent._replyingTo, entry.id);
    assert(ops().includes(secret) && summary().includes('赵构→宗泽'));
    assert(!agenda().includes(secret));
    const legacy = { id: 'archive', from: '玩家', to: zong.name, status: 'returned', sentTurn: 1, reply: '旧函回书' };
    const arriving = { id: 'arriving', from: li.name, to: '玩家', toId: zhao.id, sentTurn: 1,
      status: 'traveling', _npcInitiated: true, _deliveryDay: 2, content: '尚未送达的密信乙' };
    g.letters.push(legacy, arriving);
    assert(!summary().includes(arriving.content) && !agenda().includes(arriving.content));
    assert(L.letter(legacy.id).out && !L.letter(arriving.id).content);
    assert(w.TM.Player.possess(li.id).ok);
    function isolated() {
      assert.equal(L.letter(sent.id), null);
      assert.equal(L.letter(legacy.id), null);
      assert(!L.thread(zong.name).some(l => l.id === sent.id || l.id === legacy.id));
      assert(!summary().includes(secret) && !ops().includes(secret) && !agenda().includes(secret));
      assert(!w.getLocationPromptInjection().includes(secret));
      assert(!calibration().some(l => l.content.includes(secret)));
      assert.equal(L.letter(arriving.id).out, true, '李纲是另一封信的发件人');
      assert(!ops().includes(arriving.content), '附身不能把 NPC 自己寄的信变成玩家操作');
    }
    isolated();
    L.act.resend(sent.id, 'secret_agent');
    L.act.verify(sent.id);
    L.act.recall(sent.id);
    L.act.star(sent.id);
    assert(!sent._starred && !sent._resendIssued && !sent._recallSent && g.letters.length === 24);
    const reply = '李纲另致宗泽的密信丙';
    assert(L.send({ targets: [zong.name], content: reply }).ok);
    const other = g.letters.at(-1);
    assert.equal(other.fromId, li.id);
    assert(summary().includes('李纲→宗泽') && ops().includes(reply));
    assert(!w.getLocationPromptInjection().includes('皇帝→宗泽'));
    // 宗泽向李纲私函进言。换回赵构时不仅原信，还要隔离由它派生的清册建议。
    const advice = '仅请李纲核查甲册';
    const body = '宗泽单独知会李纲乙事';
    const proposals = () => w.TM.PartyClassLlmCalibrator.buildSnapshot(w.GM).playerOperations.edictSuggestions;
    w.executeSendLetterBehavior(zong, li.name, { target: li.name, targetId: li.id, letterType: 'personal',
      content: body, suggestion: advice, replyExpected: true }, {});
    assert(w.TM.Player.possess(zhao.id).ok);
    w._settleLettersAndTravel();
    const note = g.letters.find(l => l.content === body);
    assert.equal(note.toId, li.id);
    assert.equal(zong._memory.filter(m => m.event.includes(body) && m.who === li.name && !m.event.includes('天子')).length, 1);
    assert(!(li._memory || []).some(m => m.event.includes(body)), '信在途中时收件人尚不知道内容');
    note._deliveryDay = w.getCurrentGameDay();
    note._interceptChecked = true;
    w._settleLettersAndTravel();
    assert.equal(note.status, 'delivered');
    assert(!D.suggestions().some(s => s.content === advice));
    assert(w.TM.Player.possess(li.id).ok);
    w._settleLettersAndTravel();
    w._settleLettersAndTravel();
    assert.equal(D.suggestions().filter(s => s.content === advice).length, 1);
    const adviceIndex = D.suggestions().find(s => s.content === advice).i;
    const select = w.getSelection;
    w.getSelection = () => body;
    w._ltExcerptToEdict(note.id);
    w.getSelection = select;
    assert(proposals().some(s => s.content === body));
    assert(D.suggest('奏疏', zong.name, '', '可公开的建言'));
    const saved = JSON.parse(JSON.stringify(w._buildSaveState({ format: 'idb', detach: true })));
    w.GM = saved.GM;
    w._restoreSavedFields({});
    w._ensureGMDefaults(w.GM, w.P);
    isolated();
    assert(L.letter(other.id).out);
    assert(w.TM.Player.possess(zhao.id).ok);
    assert(L.letter(sent.id).out && L.letter(legacy.id).out);
    assert.equal(L.letter(other.id), null);
    assert(!summary().includes(reply) && !ops().includes(reply));
    assert(!D.suggestions().some(s => s.content === advice || s.content === body));
    assert(!proposals().some(s => s.content === advice || s.content === body));
    assert(!w.DA.edict.suggestions().some(s => s.content === advice || s.content === body));
    assert.equal(D.useSuggestion(adviceIndex), false, '切人前的旧按钮不能删除他人建议');
    const shared = D.suggestions().find(s => s.content === '可公开的建言');
    assert(shared.i > adviceIndex && D.useSuggestion(shared.i), '过滤后仍按原清册下标采用');
    const own = w.GM._edictSuggestions[adviceIndex];
    assert.equal(own._letterOwnerId, li.id);
    assert(!own.used);
    const archive = { source: '鸿雁', from: zong.name, content: advice };
    assert.equal(w._ltSuggestionRows(w.GM, [archive])[0], null, '旧档建议按原函核验');
    assert.equal(w.GM.letters.length, 26, '他人原信仍随世界存档');
    const pending = w.GM.letters.find(l => l.id === sent.id);
    pending.status = 'replying';
    pending.reply = '未到的回信丁';
    assert(!summary().includes(pending.reply));
    pending.status = 'returned';
    assert(summary().includes(pending.reply) && L.letter(sent.id).replyNew);
    assert(w.TM.Player.possess(li.id).ok);
    assert.equal(w._ltSuggestionRows(w.GM, [archive])[0], archive);
    assert(D.suggestions().some(s => s.content === body) && proposals().some(s => s.content === advice));
    assert(D.useSuggestion(adviceIndex) && own.used);
    w.GM = g;
  });
  assert.deepEqual(checks, []);
} finally {
  host.dispose();
}
