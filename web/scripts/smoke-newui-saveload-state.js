#!/usr/bin/env node
// 新前端其余存读档 / 跨档状态回归测试：
//   1. 书札未发草稿（单发/群发）：存档写 GM._savedLetterDrafts（不改活 GM）、重启清 localStorage 读档还原、
//      旧御案 letterDraft 兜底与清空不复活、同剧本新开局不串稿、localStorage 满额内存兜底、读档回滚保原稿、附身双角保全
//   2. 帝王私行勾选（TyrantActivitySystem.selectedActivities）：存档落 GM._savedTyrantSelected、读档还原、
//      读空档清空防串档、回合提交剥离快照、读档回滚保原选、开新局不串选
//   3. 奏疏未落签批语草稿（game.docket + _tmNewUiMemorialBridge）：存档落 GM._memorialDrafts（不改活 GM）、
//      重启读档还原、读空档清空不反盖旧档、旧御案 memorialReplies 兜底与清空不复活、回合提交清稿、读档回滚保原稿、附身双角保全
//   4. 看完开场白又合上：这一局作废，开局那边回话 false，再开照常
//   5. 借视角 viewAs 离局/读档复位；舆图 layerCache / settleCache 跨剧本同回合（同 _tmLoadGen）不串缓存；问天跨档隐藏旧 _wtPending
'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');
const acorn = require('acorn');

const WEB = path.resolve(__dirname, '..');

function extractFn(source, name) {
  const ast = acorn.parse(source, { ecmaVersion: 'latest' });
  const node = ast.body.find((n) => n.type === 'FunctionDeclaration' && n.id && n.id.name === name);
  if (!node) throw new Error('missing function: ' + name);
  return source.slice(node.start, node.end);
}

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-saveload-state] FAIL: ' + msg);
  passed++;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-saveload-state-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    // 拷贝需要实跑的新前端模块及其相对依赖
    const copyList = [
      'ui/core/bus.js',
      'ui/core/net.js',
      'ui/core/numerals.js',
      'ui/core/dom.js',
      'ui/core/hant.js',
      'ui/core/hanzi.js',
      'ui/core/places.js',
      'ui/core/plain.js',
      'ui/core/settings.js',
      'ui/core/pins.js',
      'ui/adapter/kernel.js',
      'ui/adapter/edict.js',
      'ui/adapter/letters.js',
      'ui/adapter/select.js',
      'ui/adapter/volume.js',
      'ui/adapter/wentian.js',
      'ui/adapter/game.js',
      'ui/adapter/clock.js',
      'ui/adapter/config.js',
      'ui/adapter/audience.js',
      'ui/adapter/offices.js',
      'ui/adapter/fiscal.js',
      'ui/adapter/court.js',
      'ui/adapter/army.js',
      'ui/adapter/guoshi.js',
      'ui/adapter/realm.js',
      'ui/adapter/social.js',
      'ui/adapter/bio.js',
      'ui/adapter/mizhao.js',
      'ui/adapter/archive.js',
      'ui/adapter/wenyuan.js',
      'ui/adapter/keju.js',
      'ui/adapter/keyi.js',
      'ui/adapter/gongwei.js',
      'ui/adapter/help.js',
      'ui/adapter/gaizhi.js',
      'ui/adapter/turn.js',
      'ui/adapter/battle.js',
      'ui/adapter/prison.js',
      'ui/adapter/endgame.js',
      'ui/adapter/fangzhi.js',
      'ui/adapter/yingzao.js',
      'ui/adapter/ceming.js',
      'ui/adapter/standing.js',
      'ui/adapter/currency.js',
      'ui/model/identity.js',
      'ui/model/place.js',
      'ui/model/settlement.js',
      'vendor/opencc/s2t.js'
    ];
    for (const rel of copyList) {
      const dst = path.join(dir, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), dst);
    }

    const lsMap = new Map();
    let lsQuotaThrow = false;
    const localStorageStub = {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => {
        if (lsQuotaThrow) throw new Error('QuotaExceededError');
        lsMap.set(k, String(v));
      },
      removeItem: (k) => { lsMap.delete(k); },
      clear: () => { lsMap.clear(); }
    };

    const domEls = new Map();
    function makeEl(tag) {
      return {
        tagName: String(tag || 'div').toUpperCase(),
        id: '',
        value: '',
        dataset: {},
        style: { cssText: '' },
        attrs: {},
        classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
        setAttribute(k, v) { this.attrs[k] = String(v); },
        getAttribute(k) { return this.attrs[k] ?? null; },
        append() {},
        prepend() {},
        remove() {},
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener() {},
        isConnected: true
      };
    }
    const documentStub = {
      readyState: 'complete',
      head: makeEl('head'),
      body: makeEl('body'),
      getElementById: (id) => domEls.get(id) || null,
      createElement: (tag) => makeEl(tag),
      querySelector: () => null,
      querySelectorAll: () => []
    };

    const hooks = { handlers: {}, on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }, emit(ev, arg) { (this.handlers[ev] || []).forEach((f) => f(arg)); } };
    const geb = { handlers: {}, on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }, emit(ev, arg) { (this.handlers[ev] || []).forEach((f) => f(arg)); } };
    const tyrantSystem = { selectedActivities: [] };
    let modeScoreCalls = 0;

    const windowStub = {
      _tmLoadGen: 0,
      GM: null,
      P: { conf: {}, ai: {}, meta: { v: '1.3.5.3' }, scenarios: [] },
      TM: {},
      GameHooks: hooks,
      GameEventBus: geb,
      TyrantActivitySystem: tyrantSystem,
      localStorage: localStorageStub,
      document: documentStub,
      startGame: () => {},
      doActualStart: () => {},
      _tmShowOpeningCeremony: () => {},
      _endTurnInternal: () => {},
      backToLaunch: () => true,
      addEventListener() {},
      removeEventListener() {},
      requestAnimationFrame: (fn) => { fn(); return 1; },
      TMPhase8FormalBridge: {
        _state: { edictDraft: [], edictDrafts: {}, playerAction: '', letterDraft: {}, memorialReplies: {} },
        saveDraftsToGM(_cap, targetGM) {
          targetGM._phase8FormalDrafts = {
            edictDraft: this._state.edictDraft.slice(),
            edictDrafts: structuredClone(this._state.edictDrafts),
            playerAction: this._state.playerAction,
            letterDraft: structuredClone(this._state.letterDraft),
            memorialReplies: structuredClone(this._state.memorialReplies),
            turn: targetGM.turn || 1
          };
        },
        restoreDraftsFromGM(force) {
          const st = windowStub.GM && windowStub.GM._phase8FormalDrafts;
          if (!st) {
            if (force) this._state = { edictDraft: [], edictDrafts: {}, playerAction: '', letterDraft: {}, memorialReplies: {} };
            return;
          }
          this._state = {
            edictDraft: Array.isArray(st.edictDraft) ? st.edictDraft.slice() : [],
            edictDrafts: structuredClone(st.edictDrafts || {}),
            playerAction: String(st.playerAction || ''),
            letterDraft: structuredClone(st.letterDraft || {}),
            memorialReplies: structuredClone(st.memorialReplies || {})
          };
        },
        clearEdictDrafts() {
          this._state.edictDraft = [];
          this._state.edictDrafts = {};
          this._state.playerAction = '';
          return { ok: true };
        },
        __p8MapParts: {
          GRADE_BANDS: { mood: { bands: [[0, 100, '#888', '平']] } },
          getMapData: () => (windowStub.GM && windowStub.GM.mapData) || { regions: [] },
          modeScore: (r) => { modeScoreCalls++; return r._score; },
          gradeOf: (_m, s) => ({ color: s > 50 ? '#0f0' : '#f00', mark: s > 50 ? '安' : '危' }),
          regionBundle: (r) => ({ data: { prosperity: r._prosperity || 10, population: r._pop || 1000, economyBase: { commerceVolume: 5 } }, liveDivision: { id: r.id, name: r.name } }),
          regionLevel: () => '府'
        }
      }
    };
    windowStub.window = windowStub;

    globalThis.window = windowStub;
    globalThis.localStorage = localStorageStub;
    globalThis.document = documentStub;
    globalThis.MutationObserver = class { observe() {} disconnect() {} };
    globalThis.requestAnimationFrame = windowStub.requestAnimationFrame;

    const { game } = await import(pathToFileURL(path.join(dir, 'ui/adapter/game.js')).href);
    const { bus } = await import(pathToFileURL(path.join(dir, 'ui/core/bus.js')).href);
    const letters = game.letters;
    const docket = game.docket;
    const select = game.select;
    const wentian = game.wentian;

    // 启动 game.boot() 安装全部新前端桥
    windowStub.GM = { running: true, sid: 'sc_init', _campaignId: 'tmc_init', turn: 1, chars: [], facs: [] };
    await game.boot();
    check(!!windowStub._tmNewUiLetterBridge && !!windowStub._tmNewUiMemorialBridge, 'boot() 安装了书札与奏疏草稿桥');

    // 在 VM 中装入真实内核函数
    const lifecycleSrc = fs.readFileSync(path.join(WEB, 'tm-save-lifecycle.js'), 'utf8');
    const renderSrc = fs.readFileSync(path.join(WEB, 'tm-endturn-render.js'), 'utf8');
    const possessSrc = fs.readFileSync(path.join(WEB, 'tm-player-possess.js'), 'utf8');

    const ctx = vm.createContext({
      window: windowStub,
      global: windowStub,
      document: documentStub,
      localStorage: localStorageStub,
      console, Date, JSON, Object, Array, String, Number, Boolean, Math,
      setTimeout: () => 0,
      clearTimeout: () => {},
      deepClone: (v) => structuredClone(v),
      _safeClone: (v) => structuredClone(v),
      _tmHasOwn: (o, k) => !!(o && Object.prototype.hasOwnProperty.call(o, k)),
      _$: (id) => documentStub.getElementById(id),
      _tmStripAiKeyInPlace: (p) => p,
      _tmMapAliasesOfGM: () => [],
      _tmRebindRuntimeWorld: () => {},
      _tmGetDesktopAutoSaveSessionToken: () => 'tok-1',
      _tmRotateDesktopAutoSaveSession: () => {},
      _tmNewDesktopAutoSaveSessionToken: () => 'tok-2',
      _ensureGMDefaults: () => {},
      _ensurePDefaults: () => {},
      TM: windowStub.TM,
      TMPhase8FormalBridge: windowStub.TMPhase8FormalBridge,
      TyrantActivitySystem: tyrantSystem,
      get GM() { return windowStub.GM; },
      set GM(v) { windowStub.GM = v; },
      get P() { return windowStub.P; },
      set P(v) { windowStub.P = v; }
    });
    ctx.globalThis = ctx;

    for (const n of ['_tmSaveSnapshotSkipKeys', '_autoSaveSnapshotGM', '_prepareGMForSave', '_buildSaveState', '_restoreSavedFields', '_tmCaptureLoadTransaction', '_tmRestoreLoadTransaction']) {
      vm.runInContext(extractFn(lifecycleSrc, n), ctx, { filename: 'tm-save-lifecycle.js' });
    }
    const startSrc = fs.readFileSync(path.join(WEB, 'tm-patches-start.js'), 'utf8');
    for (const n of ['_tmCancelPendingStartRequest', '_tmStartRequestCurrent']) windowStub[n] = vm.runInContext('(' + extractFn(startSrc, n) + ')', ctx, { filename: 'tm-patches-start.js' });
    for (const n of ['_endTurn_stripCommittedDraftsFromSnapshot', '_endTurn_clearCommittedInputs']) {
      vm.runInContext(extractFn(renderSrc, n), ctx, { filename: 'tm-endturn-render.js' });
    }
    vm.runInContext(possessSrc, ctx, { filename: 'tm-player-possess.js' });

    function makeWorld(opts = {}) {
      return {
        running: true,
        busy: false,
        sid: opts.sid || 'sc_tianqi',
        _campaignId: opts.campaignId || 'tmc_a',
        _timelineId: opts.timelineId || 'tml_a',
        turn: opts.turn || 1,
        playerCharacterId: opts.charId || 'char_emp',
        playerInfo: { characterId: opts.charId || 'char_emp', name: '朱由校', factionName: '大明' },
        chars: [
          { id: 'char_emp', name: '朱由校', alive: true, isPlayer: true, faction: '大明', role: '皇帝' },
          { id: 'char_yuan', name: '袁崇焕', alive: true, isPlayer: false, faction: '大明', role: '臣子' }
        ],
        facs: [{ id: 'fac_ming', name: '大明', isPlayer: true, leaderId: 'char_emp' }],
        mapData: { regions: [{ id: opts.regionId || 'r1', name: opts.regionName || '顺天府', _score: opts.score ?? 80, _prosperity: opts.prosperity ?? 75, _pop: 50000 }] },
        _energy: 80,
        _energyMax: 100
      };
    }

    function simulateLoad(savedState) {
      const incoming = structuredClone(savedState);
      windowStub.GM = incoming.GM;
      windowStub.P = incoming.P;
      windowStub._tmLoadGen = (windowStub._tmLoadGen || 0) + 1;
      ctx._restoreSavedFields({});
      windowStub.TMPhase8FormalBridge.restoreDraftsFromGM(true);
      hooks.emit('enterGame:after');
    }

    // ══════ 1. 书札未发草稿存读档、重启、旧御案兜底、清空不复活、满额兜底、回滚、附身 ══════
    windowStub.GM = makeWorld({ campaignId: 'tmc_letters' });
    letters.setDraft('袁崇焕', '辽东防务切勿轻进，先固宁锦。');
    letters.setDraft('\u0000群发', '各镇督抚速报秋粮实数。');
    const liveBefore = JSON.stringify(windowStub.GM);
    const savedLt = ctx._buildSaveState({ format: 'idb', detach: true });
    check(JSON.stringify(windowStub.GM) === liveBefore, '书札存档不污染活 GM');
    check(savedLt.GM._savedLetterDrafts['袁崇焕'] === '辽东防务切勿轻进，先固宁锦。', '快照含单发书札草稿');
    check(savedLt.GM._savedLetterDrafts['\u0000群发'] === '各镇督抚速报秋粮实数。', '快照含群发书札草稿');

    localStorageStub.clear();
    simulateLoad(savedLt);
    check(letters.draft('袁崇焕') === '辽东防务切勿轻进，先固宁锦。' && letters.draft('\u0000群发') === '各镇督抚速报秋粮实数。', '重启读档恢复全部未发书札草稿');

    // 旧御案单封 letterDraft 读入新前端 + 清空重存不复活
    const p8LtWorld = makeWorld({ campaignId: 'tmc_p8_lt' });
    p8LtWorld._phase8FormalDrafts = { letterDraft: { to: '袁崇焕', body: '旧御案草稿信' }, memorialReplies: { m9: '旧御案批语' }, turn: 1 };
    simulateLoad({ GM: p8LtWorld, P: structuredClone(windowStub.P) });
    check(letters.draft('袁崇焕') === '旧御案草稿信', '旧御案书札草稿兜底恢复');
    check(docket.draft('m9') === '旧御案批语', '旧御案奏疏批语兜底恢复');
    letters.setDraft('袁崇焕', '');
    docket.clearDraft('m9');
    const savedCleared = ctx._buildSaveState({ format: 'idb', detach: true });
    simulateLoad(savedCleared);
    check(letters.draft('袁崇焕') === '' && docket.draft('m9') === null, '清空重存再读档，旧御案书札与批语残稿不复活');

    // 同剧本新开局（新 _campaignId）不串书札与奏疏草稿
    letters.setDraft('袁崇焕', '甲局书札');
    docket.setDraft('m1', '甲局批语');
    windowStub.GM = makeWorld({ campaignId: 'tmc_new_game_2' });
    check(letters.draft('袁崇焕') === '' && docket.draft('m1') === null, '同剧本新开局不串书札与奏疏草稿');

    // localStorage 满额报错时内存兜底
    lsQuotaThrow = true;
    letters.setDraft('袁崇焕', '满盘书札');
    docket.setDraft('m2', '满盘批语');
    check(letters.draft('袁崇焕') === '满盘书札' && docket.draft('m2') === '满盘批语', 'localStorage 满额时书札与批语走内存兜底');
    lsQuotaThrow = false;

    // ══════ 2. 帝王私行勾选存读档、读空档清空、回合剥离、回滚 ══════
    windowStub.GM = makeWorld({ campaignId: 'tmc_tyrant' });
    tyrantSystem.selectedActivities = ['hunt', 'banquet'];
    const savedTy = ctx._buildSaveState({ format: 'idb', detach: true });
    check(Array.isArray(savedTy.GM._savedTyrantSelected) && savedTy.GM._savedTyrantSelected.join(',') === 'hunt,banquet', '快照保存帝王私行勾选');

    // 模拟重启清空内存后读档
    tyrantSystem.selectedActivities = [];
    simulateLoad(savedTy);
    check(tyrantSystem.selectedActivities.join(',') === 'hunt,banquet', '读档恢复帝王私行勾选');

    // 读入无私行空档必须清掉上一局残留
    simulateLoad({ GM: makeWorld({ campaignId: 'tmc_tyrant_empty' }), P: structuredClone(windowStub.P) });
    check(tyrantSystem.selectedActivities.length === 0, '读入空档后清空上一局残留帝王私行');

    // 回合提交剥离快照里的私行
    tyrantSystem.selectedActivities = ['palace_feast'];
    const postTurnSnap = ctx._buildSaveState({ format: 'idb', detach: true });
    ctx._endTurn_stripCommittedDraftsFromSnapshot(postTurnSnap);
    check(!postTurnSnap.GM._savedTyrantSelected, '回合提交剥离自动存档里的帝王私行');

    // ══════ 3. 奏疏未落签批语存读档、读空档不反盖、回合提交清空 ══════
    windowStub.GM = makeWorld({ campaignId: 'tmc_docket' });
    docket.setDraft('mem_101', '着户部速议减免之法');
    const liveBeforeMem = JSON.stringify(windowStub.GM);
    const savedMem = ctx._buildSaveState({ format: 'idb', detach: true });
    check(JSON.stringify(windowStub.GM) === liveBeforeMem, '奏疏批语存档不污染活 GM');
    check(savedMem.GM._memorialDrafts && savedMem.GM._memorialDrafts.mem_101 === '着户部速议减免之法', '快照保存未落签奏疏批语');

    // 改稿后读回旧档恢复旧稿
    docket.setDraft('mem_101', '临时改的草稿');
    localStorageStub.clear();
    simulateLoad(savedMem);
    check(docket.draft('mem_101') === '着户部速议减免之法', '读旧档恢复旧批语，不被读档前改稿反盖');

    // 读空档清空批语
    simulateLoad({ GM: makeWorld({ campaignId: 'tmc_docket_empty' }), P: structuredClone(windowStub.P) });
    check(docket.draft('mem_101') === null, '读空档清空奏疏批语草稿');

    // 回合提交剥离与清空奏疏未落签批语
    docket.setDraft('mem_202', '待批之语');
    const snapMemTurn = ctx._buildSaveState({ format: 'idb', detach: true });
    ctx._endTurn_stripCommittedDraftsFromSnapshot(snapMemTurn);
    check(!snapMemTurn.GM._memorialDrafts, '回合提交剥离自动存档里的奏疏未落签批语');
    check(ctx._endTurn_clearCommittedInputs() === true && docket.draft('mem_202') === null, '回合提交清空新前端奏疏批语草稿');

    // ══════ 4. 读档失败回滚保留书札、批语、帝王私行 ══════
    windowStub.GM = makeWorld({ campaignId: 'tmc_rb' });
    letters.setDraft('袁崇焕', '回滚保书札');
    docket.setDraft('mem_rb', '回滚保批语');
    tyrantSystem.selectedActivities = ['hunt'];
    const txn = ctx._tmCaptureLoadTransaction();
    windowStub.GM = makeWorld({ campaignId: 'tmc_rb_broken' });
    windowStub._tmLoadGen += 1;
    letters.clearDrafts();
    docket.clearAll();
    tyrantSystem.selectedActivities = [];
    ctx._tmRestoreLoadTransaction(txn);
    check(letters.draft('袁崇焕') === '回滚保书札', '读档失败回滚保留书札草稿');
    check(docket.draft('mem_rb') === '回滚保批语', '读档失败回滚保留奏疏批语草稿');
    check(tyrantSystem.selectedActivities.join(',') === 'hunt', '读档失败回滚保留帝王私行勾选');

    // ══════ 5. 附身换人（A→B 存读档→回 A）保全双角书札与奏疏批语，空稿往返零脏写 ══════
    windowStub.GM = makeWorld({ campaignId: 'tmc_possess_all' });
    letters.clearDrafts();
    docket.clearAll();
    letters.setDraft('袁崇焕', '皇帝给袁崇焕的信');
    docket.setDraft('mem_emp', '皇帝朱批草稿');
    const sw1 = windowStub.TM.Player.possess('char_yuan');
    check(sw1 && sw1.ok, '附身切换至袁崇焕成功');
    geb.emit('player:possessed', { fromId: 'char_emp', toId: 'char_yuan' });
    check(letters.draft('袁崇焕') === '' && docket.draft('mem_emp') === null, '切入袁崇焕后原角色书札与批语隔离');
    letters.setDraft('朱由校', '袁崇焕密奏底稿');
    docket.setDraft('mem_yuan', '袁崇焕签注');

    const savedPos = ctx._buildSaveState({ format: 'idb', detach: true });
    localStorageStub.clear();
    simulateLoad(savedPos);
    check(letters.draft('朱由校') === '袁崇焕密奏底稿' && docket.draft('mem_yuan') === '袁崇焕签注', '读档后袁崇焕书札与批语完好');

    const sw2 = windowStub.TM.Player.possess('char_emp');
    check(sw2 && sw2.ok, '读档后切回皇帝成功');
    geb.emit('player:possessed', { fromId: 'char_yuan', toId: 'char_emp' });
    check(letters.draft('袁崇焕') === '皇帝给袁崇焕的信' && docket.draft('mem_emp') === '皇帝朱批草稿', '切回皇帝后皇帝书札与批语完整还原');

    // 空稿附身往返零脏写
    windowStub.GM = makeWorld({ campaignId: 'tmc_possess_zero' });
    letters.clearDrafts();
    docket.clearAll();
    windowStub.TM.Player.possess('char_yuan');
    geb.emit('player:possessed', {});
    windowStub.TM.Player.possess('char_emp');
    geb.emit('player:possessed', {});
    check(!('_personDrafts' in windowStub.GM) && !('_savedLetterDrafts' in windowStub.GM) && !('_memorialDrafts' in windowStub.GM),
      '空稿附身往返不向 GM 写入冗余书札/批语容器');

    // ══════ 6. 借视角 viewAs 离局/读档复位；舆图缓存跨剧本不串；问天跨档隐藏残卡 ══════
    windowStub.GM = makeWorld({ campaignId: 'tmc_view' });
    game.setViewAs('袁崇焕');
    check(game.viewAs === '袁崇焕', '借视角设定生效');
    hooks.emit('enterGame:after');
    check(game.viewAs === null, '读档/进局（game:entered）自动复位借视角 viewAs');
    game.setViewAs('袁崇焕');
    await game.leave();
    check(game.viewAs === null, '离局（game.leave）自动复位借视角 viewAs');

    // 看完开场白又合上：这一局作废，回话 false；再开一回，照常入局
    const begun = [];
    let token = 0, watch = null;
    bus.on('game:opening', (o) => watch(o));
    windowStub.startGame = (sid) => { token = windowStub._tmCancelPendingStartRequest(); windowStub._tmShowOpeningCeremony({ name: '甲卷', opening: '秋风起' }, sid, token); };
    windowStub.doActualStart = (sid) => { begun.push(sid); hooks.emit('enterGame:after'); };
    watch = (o) => { o.leave(); o.begin(); };
    check(await game.newGame('sc-a') === false && !begun.length && !windowStub._tmStartRequestCurrent(token), '合上开场白：回话 false，内核那一趟作废，再催也不入局');
    watch = (o) => { o.begin(); o.leave(); };
    check(await game.newGame('sc-a') !== false && begun.join() === 'sc-a' && windowStub._tmStartRequestCurrent(token), '再开一回，看完入局；入了局就合不上了');

    // 官方剧本玩过一局，内存里换成了全文、挪到末尾、不再带懒加载的记号：回到启幕仍认得它是官方卷，照旧排在它的次序上
    const keptP = windowStub.P;
    windowStub.TMOfficialScenarioManifest = { entries: [{ id: 'sc-a' }, { id: 'sc-b' }] };
    windowStub.P = { ...keptP, scenarios: [{ id: 'sc-mine', name: '自撰' }, { id: 'sc-b', name: '乙卷', _lazyOfficial: true }, { id: 'sc-a', name: '甲卷', characters: [{}] }] };
    check(JSON.stringify(game.scenarios().map((s) => [s.id, s.official])) === '[["sc-a",true],["sc-b",true],["sc-mine",false]]', '官方与否、排第几照剧本派生的目录认，玩过的那一卷不挪地方');
    windowStub.P = keptP;

    // 舆图 layerCache / settleCache：同 turn=1、同 _tmLoadGen，不同剧本/战役不得命中旧缓存
    windowStub.GM = makeWorld({ sid: 'sc_tianqi', campaignId: 'tmc_sc1', turn: 1, regionId: 'r_tq', regionName: '顺天府', score: 20, prosperity: 30 });
    const l1 = await select.mapLayer('mood');
    const s1 = await select.settlements();
    check(l1.byId.r_tq && l1.byId.r_tq.score === 20 && s1.r_tq && s1.r_tq.prosperity === 30, '剧本 A 舆图图层与聚落计算正确');
    windowStub.GM = makeWorld({ sid: 'sc_shaosong', campaignId: 'tmc_sc2', turn: 1, regionId: 'r_ss', regionName: '临安府', score: 90, prosperity: 88 });
    const l2 = await select.mapLayer('mood');
    const s2 = await select.settlements();
    check(!l2.byId.r_tq && l2.byId.r_ss && l2.byId.r_ss.score === 90, '切换剧本 B（同 T1、同 _tmLoadGen）layerCache 不串剧本 A');
    check(!s2.r_tq && s2.r_ss && s2.r_ss.prosperity === 88, '切换剧本 B（同 T1、同 _tmLoadGen）settleCache 不串剧本 A');

    // 问天待确认卡片跨档不可见且自动清理
    const oldGm = windowStub.GM;
    windowStub._wtPending = { category: 'narrative', interpretation: '旧档问天待确认', _world: oldGm, turn: 1 };
    check(wentian.snapshot().pending && wentian.snapshot().pending.interpretation === '旧档问天待确认', '同局问天待确认卡片可见');
    windowStub.GM = makeWorld({ campaignId: 'tmc_wt_next' });
    check(wentian.snapshot().pending === null, '切换存档后问天不再显示旧局待确认残卡');
    bus.emit('game:entered', {});
    check(windowStub._wtPending === null, '进新局事件触发后清理旧局 _wtPending');

    console.log(`[smoke-newui-saveload-state] PASS ${passed}/${passed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
