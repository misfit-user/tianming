#!/usr/bin/env node
// 新前端诏书草稿存读档回归测试（web/ui/adapter/edict.js + tm-save-lifecycle.js + tm-endturn-render.js + tm-player-possess.js）
// 实跑真实函数，覆盖：
//   1. 新前端六栏（五类诏令 + 起居行止）存档写入 GM._savedEdictDrafts 且不污染活 GM；同步镜像快照 _phase8FormalDrafts
//   2. 读档（_tmLoadGen++ + 清 localStorage 模拟重启）同步恢复全部六栏草稿，不依赖 500ms 定时器
//   3. 存后改稿再读旧档回退旧稿；读空档清空新旧草稿与老 DOM 框防串档
//   4. 旧御案存档（仅 _phase8FormalDrafts）在新前端读回；清空后重存不让旧御案残稿复活
//   5. 同剧本新开局（新 _campaignId）不串稿；时钟月结 GM.turn++ 不丢未颁草稿；回合作废快照剥离与提交清稿
//   6. 读档失败回滚保原稿；localStorage 满额报错时内存兜底；跨世界离线快照不串活局草稿
//   7. 附身换人（A→B 存档读档→回 A）双角色草稿均保全，空稿往返零脏写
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
  if (!cond) throw new Error('[smoke-newui-edict-save-load] FAIL: ' + msg);
  passed++;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-edict-saveload-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    fs.mkdirSync(path.join(dir, 'ui/adapter'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'ui/core'), { recursive: true });
    fs.copyFileSync(path.join(WEB, 'ui/core/bus.js'), path.join(dir, 'ui/core/bus.js'));
    fs.copyFileSync(path.join(WEB, 'ui/adapter/edict.js'), path.join(dir, 'ui/adapter/edict.js'));

    // 最小假浏览器环境（ESM 模块读写 globalThis.window / localStorage / document）
    const lsMap = new Map();
    let lsQuotaThrow = false;
    const domInputs = {};
    for (const id of ['edict-pol', 'edict-mil', 'edict-dip', 'edict-eco', 'edict-oth', 'xinglu-pub']) {
      domInputs[id] = { id, value: '', dataset: {}, style: {} };
    }
    const timers = [];
    const localStorageStub = {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => {
        if (lsQuotaThrow) throw new Error('QuotaExceededError');
        lsMap.set(k, String(v));
      },
      removeItem: (k) => { lsMap.delete(k); },
      clear: () => { lsMap.clear(); }
    };
    const documentStub = {
      getElementById: (id) => domInputs[id] || null,
      createElement: (tag) => ({ tag, id: '', value: '', dataset: {}, style: {} }),
      body: { append(el) { if (el && el.id) domInputs[el.id] = el; } }
    };

    const windowStub = {
      _tmLoadGen: 0,
      GM: null,
      P: { conf: {}, ai: {}, meta: { v: '1.3.5.3' }, scenarios: [] },
      TM: {},
      localStorage: localStorageStub,
      document: documentStub,
      TMPhase8FormalBridge: {
        _state: { edictDraft: [], edictDrafts: {}, playerAction: '' },
        saveDraftsToGM(_cap, targetGM) {
          targetGM._phase8FormalDrafts = {
            edictDraft: this._state.edictDraft.slice(),
            edictDrafts: structuredClone(this._state.edictDrafts),
            playerAction: this._state.playerAction,
            turn: targetGM.turn || 1
          };
        },
        restoreDraftsFromGM(force) {
          const st = windowStub.GM && windowStub.GM._phase8FormalDrafts;
          if (!st) {
            if (force) this._state = { edictDraft: [], edictDrafts: {}, playerAction: '' };
            return;
          }
          this._state = {
            edictDraft: Array.isArray(st.edictDraft) ? st.edictDraft.slice() : [],
            edictDrafts: structuredClone(st.edictDrafts || {}),
            playerAction: String(st.playerAction || '')
          };
        },
        clearEdictDrafts() {
          this._state = { edictDraft: [], edictDrafts: {}, playerAction: '' };
          return { ok: true };
        }
      }
    };
    windowStub.window = windowStub;

    globalThis.window = windowStub;
    globalThis.localStorage = localStorageStub;
    globalThis.document = documentStub;

    const edict = await import(pathToFileURL(path.join(dir, 'ui/adapter/edict.js')).href);
    edict.installBridge();
    const { bus } = await import(pathToFileURL(path.join(dir,'ui/core/bus.js')).href);
    const proofCalls=[];
    windowStub.TM.EdictConfirmedIntent={
      open:()=>({ticket:{},choices:{quota:350}}),
      prepare:(t,payload,text)=>{proofCalls.push([t,payload,text]);return {typed:true};},
      retire:t=>proofCalls.push(t)
    };
    domInputs['edict-polished-text']={value:''};
    windowStub._applyPolishedEdict=(mode,token)=>({status:mode==='keep'?'draft':'promulgated',_confirmedEdictIntent:token});
    check(edict.reviewIntent(false)===null,'借观不能获得明确原意选择');
    const review=edict.reviewIntent(true), input={ticket:review.ticket,choice:{kind:'quota',to:370},originalView:true};
    bus.emit('view:changed',{});bus.emit('view:changed',{});
    assert.throws(()=>edict.applyPolished('已改定。','replace',input),/失效/);
    check(proofCalls.length===1,'借观归位不续旧入口');
    const fresh=edict.reviewIntent(true);
    const result=edict.applyPolished('已改定！','replace',{...input,ticket:fresh.ticket});
    check(!!result._confirmedEdictIntent&&proofCalls[1][2]==='已改定！','新界面显式按最终稿交单');
    const ordinary=edict.applyPolished('普通自由诏。','replace');
    check(!ordinary._confirmedEdictIntent,'普通颁行不会继承上一笔选择');
    delete windowStub.TM.EdictConfirmedIntent;delete windowStub._applyPolishedEdict;

    check(!!windowStub._tmNewUiEdictBridge, 'installBridge 注册了 window._tmNewUiEdictBridge');

    // 在 VM 中装入真实内核函数（共享同一个 windowStub）
    const lifecycleSrc = fs.readFileSync(path.join(WEB, 'tm-save-lifecycle.js'), 'utf8');
    const renderSrc = fs.readFileSync(path.join(WEB, 'tm-endturn-render.js'), 'utf8');
    const possessSrc = fs.readFileSync(path.join(WEB, 'tm-player-possess.js'), 'utf8');

    const ctx = vm.createContext({
      window: windowStub,
      global: windowStub,
      document: documentStub,
      localStorage: localStorageStub,
      console,
      Date,
      JSON,
      Object,
      Array,
      String,
      Number,
      Boolean,
      Math,
      setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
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
      get GM() { return windowStub.GM; },
      set GM(v) { windowStub.GM = v; },
      get P() { return windowStub.P; },
      set P(v) { windowStub.P = v; }
    });
    ctx.globalThis = ctx;

    const neededLifecycle = [
      '_tmSaveSnapshotSkipKeys',
      '_autoSaveSnapshotGM',
      '_prepareGMForSave',
      '_buildSaveState',
      '_restoreSavedFields',
      '_tmCaptureLoadTransaction',
      '_tmRestoreLoadTransaction'
    ];
    vm.runInContext(neededLifecycle.map((n) => extractFn(lifecycleSrc, n)).join('\n'), ctx, { filename: 'tm-save-lifecycle.js' });
    vm.runInContext(
      ['_endTurn_stripCommittedDraftsFromSnapshot', '_endTurn_clearCommittedInputs'].map((n) => extractFn(renderSrc, n)).join('\n'),
      ctx,
      { filename: 'tm-endturn-render.js' }
    );
    vm.runInContext(possessSrc, ctx, { filename: 'tm-player-possess.js' });

    function makeWorld(opts = {}) {
      return {
        running: true,
        busy: false,
        sid: opts.sid || 'sc_tianqi',
        _campaignId: opts.campaignId || 'tmc_alpha',
        _timelineId: opts.timelineId || 'tml_alpha_1',
        turn: opts.turn || 1,
        playerCharacterId: opts.charId || 'char_emperor',
        playerInfo: { characterId: opts.charId || 'char_emperor', name: opts.charName || '朱由校', factionName: '大明' },
        chars: [
          { id: 'char_emperor', name: '朱由校', alive: true, isPlayer: true, faction: '大明', role: '皇帝' },
          { id: 'char_minister', name: '袁崇焕', alive: true, isPlayer: false, faction: '大明', role: '臣子' }
        ],
        facs: [{ id: 'fac_ming', name: '大明', isPlayer: true, leaderId: 'char_emperor' }],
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
    }

    // ── 1. 六栏草稿存档与读档（含重启清 localStorage，且不等 500ms 定时器） ──
    windowStub.GM = makeWorld();
    const expected = {
      political: '命吏部澄汰冗员，起复旧臣',
      military: '调关宁铁骑增援山海关',
      diplomatic: '遣使朝鲜申明唇齿之义',
      economic: '核查太仓欠饷，免陕西今年田赋',
      other: '诏开恩科取士',
      xinglu: '微服巡视京营'
    };
    edict.setDraft(expected);
    // 确认老 DOM 框仍为空（复现原 bug 前提：新前端未写老 DOM）
    check(domInputs['edict-pol'].value === '' && domInputs['xinglu-pub'].value === '', '存档前老 DOM 框为空');

    const liveBeforeSave = JSON.stringify(windowStub.GM);
    const saved1 = ctx._buildSaveState({ format: 'idb', detach: true });
    check(JSON.stringify(windowStub.GM) === liveBeforeSave, '存档构造不修改活 GM');
    check(saved1.GM._savedEdictDrafts && saved1.GM._savedEdictDrafts['edict-pol'] === expected.political, '快照含政令草稿');
    check(saved1.GM._savedEdictDrafts['edict-mil'] === expected.military, '快照含军令草稿');
    check(saved1.GM._savedEdictDrafts['edict-dip'] === expected.diplomatic, '快照含外交草稿');
    check(saved1.GM._savedEdictDrafts['edict-eco'] === expected.economic, '快照含经济草稿');
    check(saved1.GM._savedEdictDrafts['edict-oth'] === expected.other, '快照含其他草稿');
    check(saved1.GM._savedEdictDrafts['xinglu-pub'] === expected.xinglu, '快照含起居行止草稿');
    check(saved1.GM._phase8FormalDrafts.edictDrafts.policy === expected.political, '快照同步镜像至老御案 _phase8FormalDrafts');
    check(saved1.GM._phase8FormalDrafts.playerAction === expected.xinglu, '快照同步镜像行止至老御案');

    // 模拟重开浏览器（清空 localStorage）后读档
    localStorageStub.clear();
    simulateLoad(saved1);
    assert.deepEqual(edict.draft(), expected, '读档后同步恢复全部六栏草稿（不依赖 500ms 定时器）');
    passed++;

    // 读档完成后立即拍 desktop autosave 基线（load-complete），也应保住草稿
    const baselineAfterLoad = ctx._buildSaveState({ format: 'idb', detach: true });
    check(baselineAfterLoad.GM._savedEdictDrafts['edict-pol'] === expected.political, '读档后立刻拍基线快照仍保全草稿');

    // ── 2. 存后再改稿，读回旧档应还原旧稿 ──
    edict.setDraft({ political: '后来乱改的新内容', military: '' });
    check(edict.draft().political === '后来乱改的新内容', '改稿生效');
    simulateLoad(saved1);
    check(edict.draft().political === expected.political && edict.draft().military === expected.military, '读旧档回退为旧稿，不被改后残留覆盖');

    // ── 3. 读入空档（无草稿）必须清空新前端草稿与老 DOM 框，不串档 ──
    const emptyWorld = makeWorld({ campaignId: 'tmc_empty' });
    const savedEmpty = { GM: emptyWorld, P: structuredClone(windowStub.P) };
    // 先故意给老 DOM 放脏值
    domInputs['edict-pol'].value = '上一局残留政令';
    simulateLoad(savedEmpty);
    check(!edict.hasAny(), '读空档后新前端诏书为空');
    check(domInputs['edict-pol'].value === '', '读空档后老 DOM 框也被清空防串档');

    // 校验陈旧 500ms 定时器（来自 saved1）触发时因 _tmLoadGen 不符不会把旧稿灌回空档
    while (timers.length) timers.shift().fn();
    check(domInputs['edict-pol'].value === '', '过期定时器不会把旧档草稿写回新读空档');

    // ── 4. 旧御案存档（无 _savedEdictDrafts，仅 _phase8FormalDrafts）读入新前端，清空重存后不复活 ──
    const phase8World = makeWorld({ campaignId: 'tmc_p8' });
    phase8World._phase8FormalDrafts = {
      edictDraft: [],
      edictDrafts: { policy: '旧御案政令', finance: '旧御案经济', private: '旧御案其他' },
      playerAction: '旧御案行止',
      turn: 1
    };
    simulateLoad({ GM: phase8World, P: structuredClone(windowStub.P) });
    check(edict.draft().political === '旧御案政令' && edict.draft().economic === '旧御案经济'
      && edict.draft().other === '旧御案其他' && edict.draft().xinglu === '旧御案行止', '旧御案存档在新前端完整还原');
    // 清空后重存再读档，旧御案残稿不得复活
    edict.clearDraft();
    const savedCleared = ctx._buildSaveState({ format: 'idb', detach: true });
    check(!savedCleared.GM._savedEdictDrafts, '清空后存档无 _savedEdictDrafts');
    check(Object.keys(savedCleared.GM._phase8FormalDrafts.edictDrafts).length === 0 && savedCleared.GM._phase8FormalDrafts.playerAction === '',
      '清空后快照内 _phase8FormalDrafts 同步清零');
    simulateLoad(savedCleared);
    check(!edict.hasAny(), '清空重存再读档，旧御案残稿不再复活');

    // ── 5. 同剧本开新局（新 _campaignId，同 turn=1，同 _tmLoadGen）不串稿 ──
    edict.setDraft({ political: '甲局草稿' });
    windowStub.GM = makeWorld({ campaignId: 'tmc_brand_new_game', turn: 1 });
    check(!edict.hasAny(), '同剧本新开局因 _campaignId 不同，不串上局草稿');

    // ── 6. 时钟月结 GM.turn++ 不丢未颁草稿；回合提交剥离快照并清稿 ──
    edict.setDraft({ political: '跨月未颁政令', xinglu: '视察太学' });
    windowStub.GM.turn += 1;
    check(edict.draft().political === '跨月未颁政令' && edict.draft().xinglu === '视察太学', '时钟月结 GM.turn 递增不丢失未颁草稿');
    const postTurnSnap = ctx._buildSaveState({ format: 'idb', detach: true });
    ctx._endTurn_stripCommittedDraftsFromSnapshot(postTurnSnap);
    check(!postTurnSnap.GM._savedEdictDrafts, '回合提交剥离自动存档里的已颁草稿');
    check(ctx._endTurn_clearCommittedInputs() === true, '回合提交清稿返回成功');
    check(!edict.hasAny(), '回合提交后新前端草稿已清空');

    // ── 7. 读档失败回滚不丢原稿 ──
    edict.setDraft({ military: '待颁北伐军令' });
    const txn = ctx._tmCaptureLoadTransaction();
    // 模拟读档中途切了世界并清了稿，再回滚
    windowStub.GM = makeWorld({ campaignId: 'tmc_broken' });
    windowStub._tmLoadGen += 1;
    edict.clearDraft();
    ctx._tmRestoreLoadTransaction(txn);
    check(edict.draft().military === '待颁北伐军令', '读档失败回滚保留读档前的诏书草稿');

    // ── 8. localStorage 满额报错时，内存兜底仍可读写存读 ──
    lsQuotaThrow = true;
    edict.setDraft({ diplomatic: '满盘内存兜底外交旨意' });
    check(edict.draft().diplomatic === '满盘内存兜底外交旨意', 'localStorage 抛错时仍可读回内存草稿');
    const savedQuota = ctx._buildSaveState({ format: 'idb', detach: true });
    check(savedQuota.GM._savedEdictDrafts['edict-dip'] === '满盘内存兜底外交旨意', 'localStorage 满额时存档仍带出草稿');
    lsQuotaThrow = false;

    // ── 9. 离线/异世界快照构造不串当前活局草稿 ──
    const otherWorld = makeWorld({ campaignId: 'tmc_detached_other', turn: 1 });
    const otherSnap = ctx._buildSaveState({ format: 'idb', detach: true, gm: otherWorld, p: windowStub.P });
    check(!otherSnap.GM._savedEdictDrafts, '构造异世界快照时不串入活局草稿');

    // ── 10. 附身换人（A 拟稿 → 换 B 拟稿 → 存档 → 读档 → 换回 A）双角草稿齐全 ──
    windowStub.GM = makeWorld({ campaignId: 'tmc_possess' });
    edict.clearDraft();
    edict.setDraft({ political: '皇帝拟的政令' });
    const p1 = windowStub.TM.Player.possess('char_minister');
    check(p1 && p1.ok, '附身切至袁崇焕成功');
    edict.syncFromPossess();
    check(!edict.hasAny(), '刚切到袁崇焕时诏书为空');
    edict.setDraft({ military: '袁崇焕拟的军务条陈' });

    const savedPossess = ctx._buildSaveState({ format: 'idb', detach: true });
    check(savedPossess.GM._savedEdictDrafts && savedPossess.GM._savedEdictDrafts['edict-mil'] === '袁崇焕拟的军务条陈', '存档含当前角（袁崇焕）草稿');
    check(savedPossess.GM._personDrafts && savedPossess.GM._personDrafts.char_emperor.edicts['edict-pol'] === '皇帝拟的政令', '存档含封存角（皇帝）草稿');

    localStorageStub.clear();
    simulateLoad(savedPossess);
    check(edict.draft().military === '袁崇焕拟的军务条陈' && !edict.draft().political, '读档后袁崇焕草稿完好');

    const p2 = windowStub.TM.Player.possess('char_emperor');
    check(p2 && p2.ok, '读档后附身切回皇帝成功');
    edict.syncFromPossess();
    check(edict.draft().political === '皇帝拟的政令' && !edict.draft().military, '切回皇帝后皇帝原稿完好还原');

    // 空稿附身往返（A→B→A）不留 _personDrafts 脏字段
    edict.clearDraft();
    windowStub.GM = makeWorld({ campaignId: 'tmc_possess_clean' });
    const rA2B = windowStub.TM.Player.possess('char_minister');
    edict.syncFromPossess();
    const rB2A = windowStub.TM.Player.possess('char_emperor');
    edict.syncFromPossess();
    check(rA2B.ok && rB2A.ok && !('_personDrafts' in windowStub.GM) && !('_savedEdictDrafts' in windowStub.GM),
      '空稿附身往返不向 GM 写入冗余草稿容器');

    console.log(`[smoke-newui-edict-save-load] PASS ${passed}/${passed}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
