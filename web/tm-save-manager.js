// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-save-manager.js — 存档管理系统 UI (R134 从 tm-dynamic-systems.js L1038-1788 拆出)
// 姊妹: tm-storage.js (IndexedDB 后端) + TM.Storage 门面 (tm-namespaces.js)
// 包含: SaveManager 对象·openSaveManager/closeSaveManager/loadFromSlot/saveToSlot/
//       exportSave/importSave/showLoading/hideLoading/整卷案目录 UI
// R113 已把底层对齐到 TM_SaveDB·此文件专注 UI 协调
// ============================================================

// ============================================================
// 存档管理系统
// ============================================================

// 轻量索引（localStorage，<2KB，用于UI快速渲染卡片）
function _updateSaveIndex(slotId, meta) {
  try {
    var idx = JSON.parse((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem('tm_save_index') || '{}');
    if (meta) {
      idx['slot_' + slotId] = { name: meta.name, turn: meta.turn, timestamp: Date.now(), scenarioName: meta.scenarioName || '', eraName: meta.eraName || '', dynastyPhase: meta.dynastyPhase || '', date: meta.date || '' };
    } else {
      delete idx['slot_' + slotId];
    }
    try { (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem('tm_save_index', JSON.stringify(idx)); } catch(_){}
  } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-dynamic-systems');}catch(_){}}
}
function _getSaveIndex() {
  try { return JSON.parse((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem('tm_save_index') || '{}'); } catch(e) { return {}; }
}

// pre_endturn 恢复契约：IDB record、内嵌快照信封与（崩溃自动恢复时）localStorage marker
// 必须在 snapshotId / turn / committed 三项上完全一致。旧的无信封快照不冒充新回合，安全回退 autosave。
function _validatePreEndturnSnapshot(record, marker, requireMarker) {
  if (!record || !record.gameState) return { ok: false, reason: 'missing-record' };
  var envelope = record.gameState && record.gameState._preEndturn;
  if (!envelope || !envelope.snapshotId || !envelope.turn) return { ok: false, reason: 'missing-envelope' };
  if (record.commitState !== 'committed' || envelope.commitState !== 'committed') return { ok: false, reason: 'not-committed' };
  if (!record.snapshotId || record.snapshotId !== envelope.snapshotId) return { ok: false, reason: 'record-snapshot-mismatch' };
  if (Number(record.turn) !== Number(envelope.turn)) return { ok: false, reason: 'record-turn-mismatch' };
  var savedGM = record.gameState.GM || record.gameState;
  if (!savedGM || Number(savedGM.turn) !== Number(envelope.turn)) return { ok: false, reason: 'state-turn-mismatch' };
  if (requireMarker) {
    if (!marker || marker.commitState !== 'committed' || !marker.snapshotId) return { ok: false, reason: 'marker-not-committed' };
    if (marker.snapshotId !== envelope.snapshotId) return { ok: false, reason: 'marker-snapshot-mismatch' };
    if (Number(marker.turn) !== Number(envelope.turn)) return { ok: false, reason: 'marker-turn-mismatch' };
  }
  return { ok: true, snapshotId: envelope.snapshotId, turn: Number(envelope.turn) };
}
if (typeof window !== 'undefined') window._validatePreEndturnSnapshot = _validatePreEndturnSnapshot;

// 读档形状守卫（纵深防御）：交给 SaveMigrations/fullLoadGame 前先验 record.gameState 形状，
// 让历史上写了半截的坏档（解压后解析失败置空、残留压缩 Blob / 字符串 / 空对象 / 畸形嵌套）明确报损，
// 而不是把坏数据塞进游戏造成二次崩溃。判别必须与 fullLoadGame(tm-save-lifecycle.js:816) 的分派镜像，
// 且「判真」集合是 fullLoadGame 能正确加载集合的子集，别自创标准：
//   · fullLoadGame 分派：gameState.GM && gameState.P 同真 → 格式B（GM=gameState.GM, P=gameState.P）；否则格式A（GM=gameState）。
//   · 格式B（SaveManager 手动/自动档 {GM,P}）：嵌套 GM、P 都须是像样对象，且 GM 含 GM 特征键——
//     否则如 {GM:{turn:1}}（缺 P）/{GM:[]} 会被 fullLoadGame 当格式A 把整个外层对象误当 GM 加载。
//   · 格式A（老迁移档：gameState 本身即 GM）：外层对象含 chars/turn/sid 特征键（与 importSave 同标准）。
// 校验宁松勿严：只拦明确坏形状（Blob/字符串/数组/空对象/无特征/畸形嵌套），绝不误杀正常好档。
function _isLoadableGameState(gs) {
  function _obj(o) { return !!o && typeof o === 'object' && !Array.isArray(o) && !(typeof Blob !== 'undefined' && o instanceof Blob); }
  function _looksLikeGM(o) { return _obj(o) && (o.turn !== undefined || o.chars !== undefined || o.sid !== undefined); }
  if (!_obj(gs)) return false;                                     // null / 字符串 / 数字 / 数组 / Blob → 坏
  if (gs.GM && gs.P) {                                             // 镜像 fullLoadGame：GM && P 同真 → 走格式B
    return _obj(gs.GM) && _obj(gs.P) && _looksLikeGM(gs.GM);       // 嵌套 GM/P 须像样·GM 须像 GM
  }
  return _looksLikeGM(gs);                                         // 否则走格式A：外层对象须像 GM
}
if (typeof window !== 'undefined') window._isLoadableGameState = _isLoadableGameState;

// File selection and IDB opening are asynchronous. Requests originating in
// an isolated view cannot follow a replacement world or its recovery load.
function _captureSaveShelfMutation(viewCurrent) {
  var w = globalThis, isolated = !!w.TM?.RefereeRehearsalStorage?.name;
  var g = w.GM, p = w.P, generation = w._tmLoadGen;
  return function() {
    return (typeof viewCurrent !== 'function' || viewCurrent() === true) &&
      w.TM?.Endturn?.SaveReconcile?.archiveWritesBlocked?.() !== true &&
      (!isolated || g === w.GM && p === w.P && generation === w._tmLoadGen);
  };
}

function _toastSaveShelfReadOnly() { toast('此窗的旧卷只可核读。请先启封最新自动封存，再修改案卷。'); }

// 存档管理器
var _configuredPhysicalArchiveParents = new WeakMap();
var SaveManager = {
  configuredPhysicalParent: function(g,clockWindow,rollover) {
    var source=_configuredPhysicalArchiveParents.get(g);
    if(!source||g!==GM||source.campaign!==g._campaignId||source.child!==g._timelineId)return null;
    if(source.turn!==g.turn&&(!rollover||
       TM.Clock?.configuredRolloverBasis?.(g,clockWindow,rollover)?.previousTurn!==source.turn))return null;
    return {timeline:source.timeline,token:source.token};
  },

  adoptConfiguredClockSource: function(g,token) {
    var source=TM_SaveDB?.configuredClockSourceIdentity?.(token);
    if(!source||g!==GM||source.campaign!==g._campaignId||source.timeline!==g._timelineId||source.turn!==g.turn||
       g.clock?.enabled!==true||g._tmTime?.currentDay!==source.day||g.clock.lastInferenceDay!==source.lastInferenceDay||
       g.clock.inferenceSeq!==source.inferenceSeq||g.clock.monthlySeq!==source.monthlySeq||
       g.clock.lastMonthlyDay!==source.lastMonthlyDay||g._tmTime.turn!==source.turn)return false;
    _configuredPhysicalArchiveParents.set(g,{campaign:source.campaign,child:source.timeline,timeline:source.timeline,turn:source.turn,token});
    return true;
  },

  // Match the live desk calendar without assigning a date to unbound worlds or old saves without a calendar.
  currentDateLabel: function(g,p) {
    var old = typeof g?.date === 'string' ? g.date : '';
    if (g !== globalThis.GM || p !== globalThis.P || !Number.isSafeInteger(g?.turn) || g.turn < 1 ||
        typeof getTSText !== 'function') return old;
    var year = p?.time?.year;
    if (year == null || !Number.isFinite(Number(year))) year = p?.time?.startYear;
    if (!(typeof year === 'number' || typeof year === 'string' && year.trim()) || !Number.isFinite(Number(year))) return old;
    try { return getTSText(g.turn).trim() || old; } catch (_) { return old; }
  },

  maxSlots: 10,
  autoSaveInterval: 5, // 每5回合自动存档

  // 获取所有存档元信息（从轻量索引，同步）
  getAllSaves: function() {
    var idx = _getSaveIndex();
    var saves = [];
    for (var i = 0; i < this.maxSlots; i++) {
      var info = idx['slot_' + i];
      if (info) {
        saves.push({
          slotId: i,
          name: info.name || ('存档' + (i+1)),
          turn: info.turn || 0,
          timestamp: info.timestamp || 0,
          scenarioName: info.scenarioName || '',
          eraName: info.eraName || ''
        });
      }
    }
    return saves;
  },

  // 保存游戏到指定槽位
  saveToSlot: async function(slotId, saveName, viewCurrent) {
    if (slotId < 0 || slotId >= this.maxSlots) {
      toast('❌ 无效的存档槽位');
      return false;
    }

    try {
    var archiveChange = _captureSaveShelfMutation(viewCurrent);
    if (!archiveChange()) { _toastSaveShelfReadOnly(); return false; }
    // 不等待活动回合完成再悄悄另存：点击时世界必须与实际写入相同。
    var lease = typeof _tmCaptureWorldLease === 'function' ? _tmCaptureWorldLease() : null;
    function current() {
      return archiveChange() && !GM._endTurnCommitPending && !GM._endTurnBusy && !globalThis._tmWorldRollbackActive &&
        !globalThis.TM?.Clock?.nativeMonthPending?.(GM) &&
        (!lease || _tmWorldLeaseCurrent(lease));
    }
    if (!current()) {
      toast(globalThis.TM?.Clock?.nativeMonthPending?.(GM)?
        '原日拍月结尚未完成，请重启时钟重试后再保存。':'回合尚未提交，请待结算完成后再保存。');
      return false;
    }
    // 读档 hydration 未完成时不得构造一个时序不确定的存档快照。
    if (typeof _tmAwaitLoadBarrier === 'function') await _tmAwaitLoadBarrier();
    // 等待保存所需后台任务；序列化只发生在隔离快照上。
    if (!current()) return false;
    if (typeof _awaitPostTurnJobsForSave === 'function') await _awaitPostTurnJobsForSave();
    if (!current()) return false;

    var _sc = typeof findScenarioById === 'function' ? findScenarioById(GM.sid) : null;
    if (typeof _buildSaveState !== 'function') throw new Error('存档快照构造器未就绪');
    var gameState = _buildSaveState({ format: 'idb', detach: true });
    // 打上存档版本号，避免旧存档被误判为 v1 触发全链迁移
    if (typeof SaveMigrations !== 'undefined' && typeof SaveMigrations.stamp === 'function') {
      SaveMigrations.stamp(gameState);
    }
    var meta = {
      name: saveName || ('存档 ' + (slotId + 1)),
      type: slotId === 0 ? 'auto' : 'manual',
      turn: GM.turn,
      scenarioName: _sc ? _sc.name : '',
      eraName: GM.eraName || '',
      date: this.currentDateLabel(GM, typeof P !== 'undefined' ? P : null),
      dynastyPhase: GM.eraState ? GM.eraState.dynastyPhase : ''
    };

    // 写入 IndexedDB（异步）·返回 Promise 让调用方等待 commit 再刷新 UI(修两次保存才生效 bug)
    var slotKey = 'slot_' + slotId;
    console.log('[saveToSlot] 保存到:', slotKey, 'IDB available:', TM_SaveDB.isAvailable());
    return await TM_SaveDB.save(slotKey, gameState, meta, { writeGuard: current }).then(function(ok) {
      if (!current()) return ok === true;
      console.log('[saveToSlot] 保存结果:', ok);
      if (ok === true) {
        toast('\u2705 \u5DF2\u4FDD\u5B58\u5230\u69FD\u4F4D ' + (slotId + 1));
        _updateSaveIndex(slotId, meta);
      } else {
        toast('\u274C \u4FDD\u5B58\u5931\u8D25');
      }
      return ok === true;
    });
    } catch (e) {
      try { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'saveToSlot') : console.error('[saveToSlot] 存档异常:', e); } catch (_) { /* diagnostic only */ }
      toast('\u274C \u5B58\u6863\u5F02\u5E38');
      return false;
    }
  },

  // 只允许替换还在读字节的请求。一旦开始换世界，必须等这一笔 fullLoadGame 完成。
  beginRead: function(key, spinner) {
    var manager = this, previous = this.pendingRead;
    var reconciler = globalThis.TM?.Endturn?.SaveReconcile;
    var configuredOrigin = reconciler?.configuredReadOrigin?.(globalThis.GM,globalThis.P);
    if (configuredOrigin && key!=='slot_0') {
      _toastSaveShelfReadOnly();
      return null;
    }
    var successor = key === 'slot_0' && typeof GM !== 'undefined' && typeof P !== 'undefined' ?
      reconciler?.supersededRead?.(GM,P) : null;
    function blocked() {
      return !!(globalThis._tmActiveLoadTransaction || globalThis._tmWorldRollbackActive ||
        typeof GM !== 'undefined' && GM && (GM._endTurnBusy || GM._endTurnCommitPending &&
          (!successor || reconciler.supersededRead(GM,P) !== successor) &&
          (!configuredOrigin?.clockSuccessor || reconciler.configuredReadOrigin(GM,P)!==configuredOrigin)));
    }
    if (blocked() || previous && (previous.applying || previous.key === key && previous.current())) return null;
    if (previous) previous.finish();
    var lease = typeof _tmCaptureWorldLease === 'function' ? _tmCaptureWorldLease() : null;
    var read = {
      key: key, applying: false, successor: successor, configuredOrigin: configuredOrigin,
      current: function() {
        return manager.pendingRead === read && !blocked() && (!lease || _tmWorldLeaseCurrent(lease)) &&
          configuredOrigin === reconciler?.configuredReadOrigin?.(globalThis.GM,globalThis.P);
      },
      claim: function() {
        if (read.applying || !read.current()) return false;
        read.applying = true;
        return true;
      },
      finish: function() {
        if (manager.pendingRead !== read) return;
        var hide = spinner && (read.applying || read.current());
        manager.pendingRead = null;
        if (hide) hideLoading();
      }
    };
    manager.pendingRead = read;
    return read;
  },

  // 从指定槽位加载游戏（异步）
  loadFromSlot: async function(slotId) {
    if (slotId < 0 || slotId >= this.maxSlots) { toast('无效的存档槽位'); return false; }

    return this._loadStoredArchive('slot_' + slotId, 'slot-' + slotId);
  },

  // 旧式自动档只有镜像时，明示从那个原槽启封；绝不借它遮掩坏主槽。
  loadLegacyAutosave: async function() {
    return this._loadStoredArchive('autosave', 'legacy-auto-mirror', true);
  },

  _loadStoredArchive: async function(slotKey, source, mirrorOnly) {
    var read = this.beginRead(slotKey, true);
    if (!read) return false;
    try {
      console.log('[loadFromSlot] 尝试加载:', slotKey, 'IDB available:', TM_SaveDB.isAvailable());
      showLoading('展卷中……', 30);
      if (mirrorOnly && (await TM_SaveDB.load('slot_0') !== null || !read.current())) return false;
      var reconciler = globalThis.TM?.Endturn?.SaveReconcile, newest = null, db = TM_SaveDB;
      if (read.successor) {
        if (typeof fullLoadGame !== 'function') return false;
        newest = await reconciler.readVerifiedSuccessor(read.successor);
        if (!newest) return false;
      }
      var configuredOrigin = read.configuredOrigin;
      if (configuredOrigin && configuredOrigin.db!==db) throw new Error('原卷存储已不可核对。');
      var record = newest ? {name:'自动封存',gameState:JSON.parse(newest.json)} : configuredOrigin ?
        await db.readConfiguredLatestArchive(configuredOrigin) : await db.load(slotKey);
      if (configuredOrigin && (!record || typeof fullLoadGame !== 'function'))
        throw new Error(configuredOrigin.clockSuccessor
          ? '未能核准最新双槽接续已核原日窗。此窗仍只可核读；请在新窗口核对最新自动封存，不要在旧窗覆写或重办。'
          : '未能核对同一原卷的最新双槽，请重新选择自动封存。');
      if (!read.current()) return false;
      if (mirrorOnly && (await TM_SaveDB.load('slot_0') !== null || !read.current())) return false;
      console.log('[loadFromSlot] 加载结果:', record ? ('有数据, keys:' + Object.keys(record).join(',')) : 'null');
      // 真空槽（IndexedDB 无此记录）唯一判据 = TM_SaveDB.load 返回 null。
      // record 存在即「有记录」：gameState 缺失/为 null（含解出合法 JSON null）/形状损坏一律报损，
      // 绝不静默当空槽（否则坏档看起来像从未存过·玩家以为没存丢进度）。半损档不下传·防二次崩溃。
      if (!record) { toast('该槽位没有存档'); return false; }
      if (record._loadError) {
        toast('❌ 存档已损坏，无法读取（' + (record._loadError === 'parse_failed' ? '存档数据解析失败' : record._loadError) + '）');
        console.error('[loadFromSlot] 存档报损·slot=' + slotKey + '·_loadError=' + record._loadError);
        return false;
      }
      if (!_isLoadableGameState(record.gameState)) {
        toast('❌ 存档已损坏，无法读取');
        console.error('[loadFromSlot] 存档形状校验失败·slot=' + slotKey + '·gameState=' + (record.gameState instanceof Blob ? 'Blob' : (record.gameState == null ? String(record.gameState) : typeof record.gameState)));
        return false;
      }

      // Bind the actual selected, unmigrated payload. The pair is checked
      // only at the load commit boundary, after all asynchronous hydration.
      var quotaArchive = null, saved = record.gameState.GM;
      var history = TM.Referee?.PublicHistory;
      var keepPairedQuota = !!(configuredOrigin && history?.hasConfiguredQuotaAudit(saved));
      var originals=window.StateSnapshot?.nativeOriginalsAtLoad?.(record,source,slotKey);
      var sourceToken=source==='slot-0'?db.configuredSourceFromRecord?.(record):null;
      var physicalParent = sourceToken && record.id==='slot_0' && record.type==='auto' &&
        record.campaignId && record.campaignId===saved?._campaignId && record.timelineId &&
        record.timelineId===saved._timelineId && record.turn===saved.turn
        ? {campaign:record.campaignId,timeline:record.timelineId,turn:record.turn,token:sourceToken} : null;
      if (slotKey === 'slot_0' && !newest && !configuredOrigin && !TM.RefereeRehearsalStorage?.name && record.type === 'auto' &&
          record.id === 'slot_0' && record.turn === saved?.turn &&
          Number.isFinite(record.timestamp) && saved?._campaignId && saved._timelineId &&
          record.campaignId === saved._campaignId && record.timelineId === saved._timelineId &&
          typeof db.configuredQuotaArchiveMatches === 'function' && history?.hasConfiguredQuotaAudit(saved)) {
        quotaArchive = {
          turn: saved.turn, timestamp: record.timestamp, campaignId: saved._campaignId,
          timelineId: saved._timelineId, version: record.archiveWriteVersion, json: JSON.stringify(record.gameState)
        };
      }
      // record.gameState = {GM, P}
      // fullLoadGame期望格式B: data.gameState = {GM, P}
      // 需要包装一层让它识别
      var saveWrapper = { gameState: record.gameState };
      if (typeof SaveMigrations !== 'undefined') saveWrapper = SaveMigrations.run(saveWrapper);

      if (!read.claim()) return false;
      if (typeof fullLoadGame === 'function') {
        var loadOptions = { source: source };
        loadOptions.retainNativeAnnals = !!(newest||configuredOrigin||
          record.id===slotKey&&(record.type==='manual'||record.type==='auto'));
        if (quotaArchive) {
          // The in-flight view cannot present the proof. If lost, withdraw it
          // from this hydrated copy, not the archive or the real quota book.
          loadOptions.retainConfiguredQuota = true;
          loadOptions.beforeCommit = async function({GM: loaded, transaction}) {
            var verified = false;
            try { verified = await db.configuredQuotaArchiveMatches(quotaArchive); }
            catch (_) {} // A failed corroboration never makes the ordinary slot unreadable.
            if (SaveManager.pendingRead !== read || !read.applying ||
                globalThis._tmActiveLoadTransaction !== transaction || globalThis.GM !== loaded)
              throw new Error('不再是原展卷事务。');
            if (!verified || TM_SaveDB !== db) history.withdrawConfiguredQuotaAudits(loaded);
          };
        }
        if (configuredOrigin) {
          loadOptions.retainConfiguredQuota = keepPairedQuota;
          loadOptions.beforeCommit = async function({GM: loaded, transaction}) {
            var verified = await db.configuredLatestArchiveMatches(sourceToken);
            if (!verified || TM_SaveDB !== db || globalThis.GM !== loaded || SaveManager.pendingRead !== read ||
                !read.applying || globalThis._tmActiveLoadTransaction !== transaction ||
                reconciler.configuredReadOrigin(transaction.GM,transaction.P)!==configuredOrigin)
              throw new Error('最新双槽在展卷期间变更或无法核对；此窗仍只可核读，请重新启封自动封存。');
          };
        }
        if (mirrorOnly) loadOptions.beforeCommit = async function({transaction}) {
          if (await TM_SaveDB.hasSaveRecord('slot_0') || SaveManager.pendingRead !== read ||
              !read.applying || globalThis._tmActiveLoadTransaction !== transaction)
            throw new Error('主槽在展卷期间已出现，请从原存档目录重新选择。');
        };
        if (newest) loadOptions.beforeCommit = async function({transaction}) {
          var verified = await reconciler.readVerifiedSuccessor(read.successor);
          if (!verified || verified.writeId !== newest.writeId || verified.json !== newest.json ||
              SaveManager.pendingRead !== read || !read.applying || transaction !== globalThis._tmActiveLoadTransaction)
            throw new Error('最新双槽在展卷期间又变了，请回案卷重新选择。');
        };
        if (originals) {
          var confirmArchive=loadOptions.beforeCommit;
          loadOptions.beforeCommit=async function(ctx) {
            var current=()=>TM_SaveDB===db && GM===ctx.GM && SaveManager.pendingRead===read &&
              read.applying && window._tmActiveLoadTransaction===ctx.transaction;
            try { await window.StateSnapshot.bindNativeOriginalsAtLoad(ctx.GM,originals,current); }
            catch (e) { _tmCaptureLoadStepError(e,'original native archive lineage',true); }
            if (confirmArchive) await confirmArchive(ctx);
          };
        }
        if (await fullLoadGame(saveWrapper, loadOptions) === false) return false;
        if (physicalParent && GM?._campaignId===physicalParent.campaign && GM._parentTimelineId===physicalParent.timeline &&
            GM.turn===physicalParent.turn && GM._forkTurn===physicalParent.turn)
          _configuredPhysicalArchiveParents.set(GM,{...physicalParent,child:GM._timelineId});
      } else {
        var gs = record.gameState;
        GM = deepClone(gs.GM || gs);
        P = deepClone(gs.P || P);
        if (typeof _tmInstallScenarioGetter === 'function') _tmInstallScenarioGetter(); // P 重赋值后重装 P.scenario getter
        try { if (typeof _tmSyncGMCalendar === 'function') _tmSyncGMCalendar(GM, GM.turn || 1); } catch (_calendarFallbackE) {}
        try { if (typeof window !== 'undefined') window._tmLoadGen = (window._tmLoadGen || 0) + 1; } catch (_lg2) {} // 读档代际++(同 fullLoadGame)
        GM.running = true;
        if (typeof buildIndices === 'function') buildIndices();
        if (typeof enterGame === 'function') enterGame();
        if (typeof renderGameState === 'function') renderGameState();
      }
      toast('已加载：' + (record.name || '存档'));
      if (typeof closeSaveManager === 'function') closeSaveManager();
      return true;
    } catch (e) {
      if (read.applying || read.current()) toast('加载失败：' + e.message);
      return false;
    } finally { read.finish(); }
  },

  // 删除指定槽位
  deleteSlot: async function(slotId, viewCurrent) {
    if (slotId < 0 || slotId >= this.maxSlots) return false;
    try {
      var archiveChange = _captureSaveShelfMutation(viewCurrent);
      if (!archiveChange()) { _toastSaveShelfReadOnly(); return false; }
      var deleted = await TM_SaveDB.delete('slot_' + slotId, { writeGuard: archiveChange });
      if (deleted !== true) { toast('删除存档失败'); return false; }
      if (!archiveChange()) return true;
      _updateSaveIndex(slotId, null); // 清除索引
      toast('已删除存档');
      return true;
    } catch (e) { toast('删除存档失败：' + (e.message || e)); return false; }
  },

  // 兼容入口：核心端回合不再调用它（由 tm-endturn-render 统一写 autosave + slot_0）；
  // 旧扩展若显式调用仍保留原语义，并复用 saveToSlot 的统一 snapshot builder。
  autoSave: function() {
    if (!GM.running) return;
    if (GM.turn % this.autoSaveInterval === 0) {
      return this.saveToSlot(0, '自动封存 · 第' + GM.turn + '回合');
    }
  },

  // 导出存档为文件（异步·防御 Blob 未解压/压缩失败/空数据多种边界）
  exportSave: function(slotId) {
    var slotKey = 'slot_' + slotId;

    // 辅助：确保 record.gameState 是可 JSON 化的对象
    function _ensureDecompressed(record) {
      if (!record) return Promise.resolve(null);
      var gs = record.gameState;
      // 已是对象或字符串化 JSON → 直接用
      if (gs && typeof gs === 'object' && !(gs instanceof Blob)) return Promise.resolve(record);
      if (typeof gs === 'string') {
        try { record.gameState = JSON.parse(gs); } catch(_) {}
        return Promise.resolve(record);
      }
      // 是 Blob → 尝试解压
      if (gs instanceof Blob) {
        return SaveCompression.decompress(gs).then(function(jsonStr) {
          try { record.gameState = JSON.parse(jsonStr); }
          catch(_e) {
            // 再尝试把 Blob 当纯文本读
            return gs.text().then(function(t) { try { record.gameState = JSON.parse(t); } catch(_){ record.gameState = null; } return record; });
          }
          return record;
        });
      }
      return Promise.resolve(record);
    }

    return TM_SaveDB.load(slotKey).then(function(record) {
      if (!record) { toast('该槽位没有存档'); return; }
      return _ensureDecompressed(record);
    }).then(function(record) {
      if (!record) return;
      if (!record.gameState || (typeof record.gameState === 'object' && Object.keys(record.gameState).length === 0)) {
        toast('❌ 存档数据为空·无法导出');
        console.error('[exportSave] record.gameState empty:', record);
        return;
      }
      // 存档脱敏·剥离玩家 AI key：gameState 可能是 {GM,P} 也可能直接是 P
      try {
        if (record.gameState && record.gameState.P && typeof record.gameState.P === 'object') _tmStripAiKeyInPlace(record.gameState.P);
        else _tmStripAiKeyInPlace(record.gameState);
      } catch(_){}
      // 便携副本没有本地预演分区的可信来历，不复制该分区内部的记要。
      var portable = window.TM?.Referee?.PublicHistory?.portableWorld, state = record.gameState;
      if (portable) state = state.GM && state.P ? Object.assign({}, state, {GM:portable(state.GM)}) : portable(state);
      // 统一用未压缩(非 gzip·可移植) JSON 导出·紧凑写盘(存档非配置文件·再导入走 JSON.parse 双向兼容·缩进空白约占存档体积一半)
      var exportRec = {
        id: record.id,
        name: record.name,
        type: record.type,
        timestamp: record.timestamp,
        turn: record.turn,
        scenarioName: record.scenarioName,
        eraName: record.eraName,
        date: record.date,
        dynastyPhase: record.dynastyPhase,
        gameState: state,
        _format: 'tianming-save-v1'
      };
      // 2026-10-14：手机「抄送副本」闪退——原来把整档 JSON.stringify 成一个巨串，再整串过 Capacitor 桥（JS 串→桥报文→Java String→JSONObject
      // 四五份拷贝），大档直接把手机内存撑爆。改为按顶层键分块序列化（同一字节流·再导入不变），交给分块导出口逐块落盘。
      var parts;
      try { parts = _tmSerializeExportParts(exportRec); }
      catch(_e) { console.error('[exportSave] 序列化失败:', _e); toast('❌ 序列化失败'); return; }
      var totalLen = 0;
      for (var _pi = 0; _pi < parts.length; _pi++) totalLen += parts[_pi].length;
      if (totalLen < 100) {
        toast('❌ 导出内容异常·请重试');
        console.error('[exportSave] serialized too short:', totalLen);
        return;
      }
      var filename = (record.name || 'save') + '_T' + (record.turn||0) + '.json';
      var saver = (TM.fileExport && typeof TM.fileExport.saveJsonParts === 'function')
        ? TM.fileExport.saveJsonParts(parts, filename)
        : TM.fileExport.saveJson(parts.join(''), filename);
      return saver.then(function(result) {
        if (result.mode === 'canceled') { toast('已取消导出'); return; }
        toast(result.mode === 'native' ? ('✅ 存档已保存到所选位置 · ' + result.fileName) : ('✅ 存档已导出 · ' + (totalLen/1024).toFixed(1) + 'KB'));
      });
    }).catch(function(e) {
      (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'exportSave') : console.error('[exportSave] 异常:', e);
      toast('❌ 导出失败: ' + (e.message || e));
    });
  },

  // 导入存档文件·返回 Promise·兼容三种历史格式
  importSave: function(file, slotId, viewCurrent) {
    var archiveChange = _captureSaveShelfMutation(viewCurrent);
    if (!archiveChange()) { _toastSaveShelfReadOnly(); return Promise.resolve(false); }
    return new Promise(function(resolve) {
      var reader = new FileReader();
      reader.onerror = function() {
        console.error('[importSave] FileReader 读文件失败');
        toast('\u274C \u8BFB\u6587\u4EF6\u5931\u8D25');
        resolve(false);
      };
      reader.onload = function(e) {
        try {
          if (!archiveChange()) { _toastSaveShelfReadOnly(); resolve(false); return; }
          var saveData = e.target.result;
          var save;
          try { save = JSON.parse(saveData); }
          catch(_pe) { console.error('[importSave] JSON 解析失败:', _pe); toast('\u274C JSON \u89E3\u6790\u5931\u8D25\u00B7' + (_pe.message||'')); resolve(false); return; }
          if (!save || typeof save !== 'object') { toast('\u274C \u5B58\u6863\u7ED3\u6784\u5F02\u5E38'); resolve(false); return; }

          // ── 规范化 gameState 为 {GM, P} 结构·兼容三种导出格式 ──
          // 格式 A（SaveManager.exportSave）: save = {id, name, ..., gameState: {GM, P}, _format:'tianming-save-v1'}
          // 格式 B（doSaveGame/desktopDoSave）: save = P 本体 + { gameState: GM_only }
          // 格式 C（极早期/手工导出）: save = { GM, P } 直接顶层无 wrapper
          var gs = save.gameState;
          var normalized = null;
          if (gs && typeof gs === 'object' && gs.GM && gs.P) {
            // 格式 A
            normalized = { GM: gs.GM, P: gs.P };
          } else if (gs && typeof gs === 'object' && (gs.turn !== undefined || gs.chars !== undefined || gs.sid !== undefined)) {
            // 格式 B：gameState 是 GM 本体（含 turn/chars/sid）·save 顶层其余字段作为 P
            var _pObj = {};
            var _skipMeta = {gameState:1,_format:1,id:1,name:1,type:1,timestamp:1,turn:1,scenarioName:1,eraName:1,date:1,dynastyPhase:1};
            Object.keys(save).forEach(function(k) { if (!_skipMeta[k]) _pObj[k] = save[k]; });
            normalized = { GM: gs, P: _pObj };
          } else if (save.GM && save.P) {
            // 格式 C
            normalized = { GM: save.GM, P: save.P };
          } else if (save.turn !== undefined || save.chars !== undefined) {
            // 兜底：save 整体当 GM
            normalized = { GM: save, P: {} };
          } else {
            console.error('[importSave] 无法识别存档格式·keys:', Object.keys(save).slice(0,10));
            toast('\u274C \u65E0\u6CD5\u8BC6\u522B\u7684\u5B58\u6863\u683C\u5F0F');
            resolve(false); return;
          }

          var portable = window.TM?.Referee?.PublicHistory?.portableWorld;
          if(portable)normalized.GM=portable(normalized.GM); // 包括已经抄出的旧副本
          var slotKey = 'slot_' + slotId;
          var _gmRef = normalized.GM || {};
          var meta = {
            name: save.name || ('导入存档 ' + (slotId + 1)),
            type: 'imported',
            turn: save.turn || _gmRef.turn || 0,
            scenarioName: save.scenarioName || '',
            eraName: save.eraName || _gmRef.eraName || '',
            date: save.date || _gmRef.date || '',
            dynastyPhase: save.dynastyPhase || (_gmRef.eraState && _gmRef.eraState.dynastyPhase) || ''
          };
          console.log('[importSave] 规范化完成·slot=' + slotId + '·turn=' + meta.turn + '·gameState keys:', Object.keys(normalized));

          console.log('[importSave] 准备写入 IDB·slotKey=' + slotKey + '·normalized.GM.turn=' + (normalized.GM && normalized.GM.turn));
          if (!archiveChange()) { _toastSaveShelfReadOnly(); resolve(false); return; }
          TM_SaveDB.save(slotKey, normalized, meta, { writeGuard: archiveChange }).then(function(ok) {
            console.log('[importSave] TM_SaveDB.save 返回·ok=' + ok);
            if (ok) {
              if (!archiveChange()) { resolve(true); return; }
              _updateSaveIndex(slotId, meta);
              // 验证·再次 list 确认条目在 IDB
              setTimeout(function(){
                TM_SaveDB.list().then(function(list){
                  var found = list.filter(function(r){return r.id===slotKey;});
                  console.log('[importSave] 写后验证·IDB 共 ' + list.length + ' 条·目标槽位找到: ' + (found.length>0));
                  if (found.length === 0) toast('\u26A0 \u5199\u5165\u540E\u672A\u5728 IDB \u627E\u5230\u00B7\u53EF\u80FD\u7F13\u5B58\u95EE\u9898');
                });
              }, 100);
              toast('\u2705 存档已归档到槽位 ' + (slotId + 1));
              resolve(true);
            } else {
              toast('\u274C \u5199\u5165 IndexedDB \u5931\u8D25');
              resolve(false);
            }
          }).catch(function(_wE) {
            (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_wE, 'importSave') : console.error('[importSave] TM_SaveDB.save 异常:', _wE);
            toast('\u274C \u5199\u5165\u5F02\u5E38\uFF1A' + (_wE.message || _wE));
            resolve(false);
          });
        } catch (err) {
          console.error('[importSave] 内部异常:', err);
          toast('\u274C \u5BFC\u5165\u5F02\u5E38\uFF1A' + (err.message || err));
          resolve(false);
        }
      };
      reader.readAsText(file);
    });
  }
};

// 打开存档管理界面（美化版）
// ═══ 卷宗存档系统 — 竹简·玉轴·朱印 ═══

var _SCROLL_NUMS = ['自动','甲字壹号','甲字贰号','甲字叁号','甲字肆号','甲字伍号','甲字陆号','甲字柒号','甲字捌号','甲字玖号'];

function _saveEsc(value) {
  if (typeof escHtml === 'function') return escHtml(value);
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function _scrollInkAge(timestamp) {
  var h = (Date.now() - (timestamp||0)) / 3600000;
  if (h < 1) return { cls: 'ink-fresh', label: '墨迹未干' };
  if (h < 24) return { cls: 'ink-recent', label: '墨色尚新' };
  if (h < 168) return { cls: 'ink-old', label: '渐已褪色' };
  return { cls: 'ink-ancient', label: '陈年旧墨' };
}

function _scrollTitle(save) {
  if (!save) return '';
  var gm = save.gameState ? (save.gameState.GM || save.gameState) : {};
  // 优先使用存档自带的 date，否则用 eraName，否则回退 turn
  var date = save.date;
  if (!date) {
    if (save.eraName) date = save.eraName + '年';
    else if (save.turn) date = '第' + save.turn + '回';
    else date = '未知时日';
  }
  var phase = (gm.eraState && gm.eraState.dynastyPhase) || save.dynastyPhase || '';
  var prefix = '';
  if (phase === 'collapse') prefix = '末路';
  else if (phase === 'peak') prefix = '盛世';
  else if (phase === 'decline' || phase === 'declining') prefix = '衰颓';
  else if (phase === 'founding' || phase === 'rising') prefix = '开基';
  else if (gm.unrest > 70) prefix = '烽烟';
  else if (gm.partyStrife > 70) prefix = '朝堂';
  else prefix = '国事';
  var suffix;
  if (gm.activeWars && gm.activeWars.length > 0) suffix = '征伐纪要';
  else if (gm.unrest > 60) suffix = '安民密策';
  else suffix = '纪要';
  return '〔' + date + ' ' + prefix + suffix + '〕';
}

function _scrollRibbon(save) {
  if (!save) return { h: '50%', c: 'var(--gold-400)' };
  var gm = save.gameState ? (save.gameState.GM || save.gameState) : {};
  var phase = (gm.eraState && gm.eraState.dynastyPhase) || save.dynastyPhase || 'stable';
  var c = 'var(--gold-400)';
  var h = 50;
  if (phase === 'peak' || phase === 'stable') { c = 'var(--green-400)'; h = 85; }
  else if (phase === 'rising' || phase === 'founding') { c = 'var(--gold-400)'; h = 65; }
  else if (phase === 'decline' || phase === 'declining') { c = 'var(--amber-400)'; h = 40; }
  else if (phase === 'crisis' || phase === 'collapse') { c = 'var(--vermillion-400)'; h = 20; }
  return { h: h + '%', c: c };
}

function openSaveManager() {
  var ov = document.createElement('div');
  ov.className = 'generic-modal-overlay';
  ov.id = 'save-manager-overlay';
  ov.onclick = function(e) { if (e.target === ov) closeSaveManager(); };

  // 先显示加载占位
  ov.innerHTML = '<div class="generic-modal scroll-panel" style="max-width:780px;text-align:center;padding:3rem;"><div class="scroll-manager-header">〔 案 卷 目 录 〕</div><div style="color:var(--color-foreground-muted);margin-top:2rem;">展卷中……</div></div>';
  document.body.appendChild(ov);
  if (typeof _tmPresentModal === 'function') _tmPresentModal(ov, closeSaveManager);

  // 异步从 IndexedDB 加载全部存档元信息
  TM_SaveDB.list().then(function(dbSaves) {
    // 将 IndexedDB 记录映射为 slot → save 对象
    var savesBySlot = {};
    var preEndturnRec = null;
    dbSaves.forEach(function(s) {
      // id 格式: 'slot_0' ~ 'slot_9' 或 'autosave' 或 'pre_endturn'(过回合前·独立槽)
      if (s.id === 'autosave') {
        savesBySlot[0] = { slotId: 0, name: s.name, turn: s.turn, timestamp: s.timestamp, scenarioName: s.scenarioName, eraName: s.eraName, date: s.date || '', dynastyPhase: s.dynastyPhase || '' };
      } else if (s.id && s.id.indexOf('slot_') === 0) {
        var idx = parseInt(s.id.replace('slot_', ''));
        if (!isNaN(idx)) savesBySlot[idx] = { slotId: idx, name: s.name, turn: s.turn, timestamp: s.timestamp, scenarioName: s.scenarioName, eraName: s.eraName, date: s.date || '', dynastyPhase: s.dynastyPhase || '' };
      } else if (s.id === 'pre_endturn') {
        if (s.commitState === 'committed' && s.snapshotId && s.turn) {
          preEndturnRec = { name: s.name, turn: s.turn, timestamp: s.timestamp, scenarioName: s.scenarioName, eraName: s.eraName, snapshotId: s.snapshotId };
        }
      }
    });
    // 同时补充 localStorage 索引中的记录（兼容）
    var lsIdx = _getSaveIndex();
    Object.keys(lsIdx).forEach(function(k) {
      var idx = parseInt(k.replace('slot_', ''));
      if (!isNaN(idx) && !savesBySlot[idx]) {
        var info = lsIdx[k];
        savesBySlot[idx] = { slotId: idx, name: info.name, turn: info.turn, timestamp: info.timestamp, scenarioName: info.scenarioName || '', eraName: info.eraName || '', date: info.date || '', dynastyPhase: info.dynastyPhase || '' };
      }
    });

    var saves = [];
    for (var i = 0; i < SaveManager.maxSlots; i++) {
      if (savesBySlot[i]) saves.push(savesBySlot[i]);
    }

    _renderSaveManagerUI(ov, saves, preEndturnRec);
  }).catch(function(e) {
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'openSaveManager') : console.error('[openSaveManager] 加载失败:', e);
    if(window.tianming&&window.tianming.isDesktop){
      ov.textContent='';var box=document.createElement('div');box.className='generic-modal scroll-panel';box.style.padding='2rem';
      var text=document.createElement('p');text.textContent='暂时无法读取存档目录，这不代表旧存档已经删除。请完全退出天命后重开，并检查磁盘空间。';box.appendChild(text);
      var close=document.createElement('button');close.textContent='关闭';close.onclick=closeSaveManager;box.appendChild(close);ov.appendChild(box);return;
    }
    // 降级：从 localStorage 索引读
    var saves = SaveManager.getAllSaves();
    _renderSaveManagerUI(ov, saves, null);
  });
}

function _renderSaveManagerUI(ov, saves, preEndturnRec) {
  var sc = GM.running ? findScenarioById(GM.sid) : null;
  var _ic = typeof tmIcon === 'function' ? tmIcon : function() { return ''; };

  var html = '<div class="generic-modal scroll-panel" style="max-width:780px;">';

  // 标题
  html += '<div class="scroll-manager-header">';
  html += '〔 案 卷 目 录 〕';
  html += '<button class="bt bs bsm" onclick="closeSaveManager()" style="position:absolute;top:12px;right:16px;border:none;background:none;color:var(--color-foreground-muted);font-size:1rem;cursor:pointer;">'+_ic('close',16)+'</button>';
  html += '</div>';

  html += '<hr class="ink-divider">';
  html += '<div class="generic-modal-body" style="padding:var(--space-3) var(--space-4);">';

  // 当前游戏信息
  if (GM.running) {
    html += '<div style="margin-bottom:var(--space-3);padding:var(--space-2) var(--space-3);background:var(--color-elevated);border-left:3px solid var(--celadon-400);border-radius:var(--radius-md);font-size:var(--text-sm);color:var(--color-foreground-secondary);line-height:var(--leading-normal);">';
    html += _ic('scroll',14) + ' 当前推演：' + _saveEsc(sc ? sc.name : '未知') + ' · 第' + _saveEsc(GM.turn) + '回合 · ' + _saveEsc(typeof getTSText==='function'?getTSText(GM.turn):'');
    html += '</div>';
  }

  // 过回合前自动快照·崩溃恢复用·与案卷目录分离展示
  if (preEndturnRec && preEndturnRec.turn) {
    var _preTime = preEndturnRec.timestamp ? new Date(preEndturnRec.timestamp).toLocaleString('zh-CN') : '';
    html += '<div style="margin-bottom:var(--space-3);padding:var(--space-2) var(--space-3);background:rgba(192,64,48,0.08);border-left:3px solid var(--vermillion-400, #c04030);border-radius:var(--radius-md);font-size:var(--text-sm);color:var(--color-foreground-secondary);line-height:var(--leading-normal);">';
    html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:var(--space-2);">';
    html += '<div>';
    html += '<span style="color:var(--vermillion-400, #c04030);font-weight:700;">⚑ 过回合前快照</span>';
    html += ' · 第' + _saveEsc(preEndturnRec.turn) + '回合 · ' + _saveEsc(preEndturnRec.scenarioName || '');
    if (preEndturnRec.eraName) html += ' · ' + _saveEsc(preEndturnRec.eraName);
    html += '<br><span style="font-size:var(--text-xs);color:var(--color-foreground-muted);">' + _saveEsc(_preTime) + ' · 崩溃恢复用·正常推演完成后自动覆盖</span>';
    html += '</div>';
    html += '<div style="display:flex;gap:var(--space-2);">';
    // 导出录制：录到了这一回合才露出（见渲染后那段）
    html += '<button id="pre-endturn-export-recording" class="bt bs bsm" onclick="exportTurnRecording()" style="white-space:nowrap;display:none;" title="把这一回合点「过回合」那一刻的存档、这一回合 AI 的回答与随机数打成一个文件，报问题时发给开发者（不含 API 密钥）">导出录制</button>';
    html += '<button class="bt bs bsm" onclick="loadPreEndturnSnapshot()" style="white-space:nowrap;">启封此卷</button>';
    html += '</div>';
    html += '</div>';
    html += '</div>';
  }

  // 卷宗网格
  html += '<div class="scroll-save-grid">';
  for (var i = 0; i < SaveManager.maxSlots; i++) {
    var save = saves.find(function(s) { return s.slotId === i; });
    var isAuto = i === 0;
    var archiveId = '案卷·' + (_SCROLL_NUMS[i] || '第'+i+'号');

    if (save) {
      var ink = _scrollInkAge(save.timestamp);
      var title = _scrollTitle(save);
      var ribbon = _scrollRibbon(save);
      var sealType = isAuto ? '' : ' square';
      var freshCls = (window._scrollJustSavedSlot === i || (window._scrollJustSavedSlot === -2 && i > 0 && ink.cls === 'ink-fresh')) ? ' fresh-ink' : '';
      var sealAnim = freshCls ? ' seal-animate' : '';

      html += '<div class="scroll-save-card ' + ink.cls + freshCls + '" style="--ribbon-h:' + ribbon.h + ';--ribbon-c:' + ribbon.c + ';" onclick="event.stopPropagation();">';
      // 归档编号
      html += '<div class="scroll-archive-id">' + _saveEsc(archiveId) + '</div>';
      // 标题：玩家自取名优先(escHtml 防 XSS)·无名字时回退自动生成的卷宗标题
      html += '<div class="scroll-title">' + _saveEsc(save.name || title) + '</div>';
      // 元数据 + P11: 存档预览增强
      html += '<div class="scroll-meta">';
      html += _saveEsc(save.scenarioName) + ' · 第' + _saveEsc(save.turn) + '回合';
      if (save.eraName) html += ' · ' + _saveEsc(save.eraName);
      html += '<br>';
      html += '<span style="font-size:0.66rem;">' + _saveEsc(ink.label) + ' · ' + _saveEsc(new Date(save.timestamp).toLocaleString('zh-CN')) + '</span>';
      html += '</div>';
      // 朱印
      html += '<div class="save-seal' + sealType + sealAnim + '">' + (isAuto ? '自' : '封') + '</div>';
      // 动作栏
      html += '<div class="scroll-actions">';
      html += '<button class="bt bp bsm" onclick="loadSaveSlot('+i+')">启封御览</button>';
      if (GM.running) html += '<button class="bt bs bsm" onclick="saveToSlot('+i+')">重新封缄</button>';
      html += '<button class="bt bs bsm" onclick="exportSaveSlot('+i+')">抄送副本</button>';
      if (!isAuto) html += '<button class="bt bd bsm" onclick="deleteSaveSlot('+i+')">付之丙火</button>';
      html += '</div>';
      html += '</div>';
    } else {
      // 空卷·增本卡位直接「调入外卷」按钮
      html += '<div class="scroll-save-card" style="--ribbon-h:0%;--ribbon-c:transparent;" onclick="event.stopPropagation();">';
      html += '<div class="scroll-empty">';
      html += '<div class="scroll-archive-id">' + _saveEsc(archiveId) + '</div>';
      html += '<div style="font-size:var(--text-sm);color:var(--color-foreground-muted);">此卷暂缺</div>';
      html += '<div class="scroll-empty-hint">轻触归档</div>';
      html += '<div style="display:flex;flex-direction:column;gap:var(--space-1);margin-top:var(--space-2);">';
      if (GM.running && !isAuto) {
        html += '<button class="bt bp bsm" onclick="saveToSlot('+i+')">玉玺封卷</button>';
      }
      if (!isAuto) {
        html += '<label class="bt bs bsm" style="cursor:pointer;">' + _ic('load',12) + ' 调入外卷';
        html += '<input type="file" accept=".json" style="display:none;" onchange="_importToSpecificSlot('+i+', this)">';
        html += '</label>';
      }
      html += '</div>';
      html += '</div></div>';
    }
  }
  html += '</div>';

  // 底部
  html += '</div>';
  html += '<div class="scroll-manager-footer">';
  if (GM.running) html += '<button class="bt bp" onclick="saveToSlot(-1)" style="padding:var(--space-2) var(--space-5);">'+_ic('prestige',16)+' 玉玺封卷（当前）</button>';
  // 发为残局：把当前局发到在线工坊（type=mod·tags 标残局），他人可「从此局接演」。仅局中可见。
  if (GM.running && window.TM && TM.ResumePoint && TM.ResumePoint.canPublish && TM.ResumePoint.canPublish(GM)) {
    html += '<button class="bt bs bsm" onclick="publishCurrentAsResume(this)" style="padding:var(--space-2) var(--space-3);" title="把此局发到在线工坊，他人可从此接演续写">'+_ic('chronicle',14)+' 发为残局</button>';
  }
  html += '<button class="bt bs bsm" onclick="openSaveCompare()" style="padding:var(--space-2) var(--space-3);">\u2696 \u5BF9\u6BD4\u5377\u5B97</button>';
  if (typeof _tmHasNativeFs === 'function' && _tmHasNativeFs() && typeof window.desktopLoadAutoSave === 'function') {
    html += '<button class="bt bs bsm" onclick="loadDesktopAutoSave()" style="padding:var(--space-2) var(--space-3);" title="手动恢复桌面定时备份；不会自动进入上一局">桌面自动存档</button>';
  }
  html += '<label class="bt bs" style="cursor:pointer;padding:var(--space-2) var(--space-4);">';
  html += _ic('load',14) + ' 调入外卷';
  html += '<input type="file" id="import-save-file" accept=".json" style="display:none;">';
  html += '</label>';
  html += '<select id="import-save-slot" style="padding:var(--space-1) var(--space-2);background:var(--color-elevated);border:1px solid var(--color-border);color:var(--color-foreground);border-radius:var(--radius-md);font-size:var(--text-xs);font-family:var(--font-serif);">';
  for (var j = 1; j < SaveManager.maxSlots; j++) {
    html += '<option value="'+j+'">'+(_SCROLL_NUMS[j]||'第'+j+'号')+'</option>';
  }
  html += '</select>';
  html += '<button class="bt bs bsm" onclick="importSaveFileToSlot()">归档</button>';
  html += '</div>';
  html += '</div>';

  ov.innerHTML = html;
  // 动画标记一次性，渲染后清除
  window._scrollJustSavedSlot = undefined;
  // 「导出录制」只在本机存着这一回合的录制时露出：读出最近一盘，快照号对得上才算
  if (preEndturnRec && preEndturnRec.snapshotId && window.TM && TM.TurnRecorder && typeof TM.TurnRecorder.loadLast === 'function') {
    TM.TurnRecorder.loadLast().then(function(rec) {
      var btn = document.getElementById('pre-endturn-export-recording');
      if (btn && rec && rec.snapshotId === preEndturnRec.snapshotId) btn.style.display = '';
    });
  }
}

function closeSaveManager() {
  var ov = document.getElementById('save-manager-overlay');
  if (typeof _tmCloseModalLayer === 'function') _tmCloseModalLayer(ov);
  else if (ov) ov.remove();
}

// P12: 存档对比——选择两个存档比较关键指标
function openSaveCompare() {
  TM_SaveDB.list().then(function(dbSaves) {
    var validSaves = dbSaves.filter(function(s) { return s.id && s.turn; });
    if (validSaves.length < 2) { toast('至少需要2个存档才能对比'); return; }
    var html = '<div style="padding:1.5rem;max-width:550px;">';
    html += '<h3 style="color:var(--gold-400);margin-bottom:1rem;">\u2696 \u5377\u5B97\u5BF9\u6BD4</h3>';
    html += '<div style="display:flex;gap:1rem;margin-bottom:1rem;">';
    html += '<div style="flex:1;"><label style="font-size:0.8rem;color:var(--color-foreground-muted);">卷宗A</label><select id="cmp-a" style="width:100%;padding:0.4rem;background:var(--color-elevated);border:1px solid var(--color-border);color:var(--color-foreground);border-radius:4px;">';
    validSaves.forEach(function(s) { html += '<option value="' + _saveEsc(s.id) + '">' + _saveEsc(s.name||s.id) + ' (T' + _saveEsc(s.turn) + ')</option>'; });
    html += '</select></div>';
    html += '<div style="flex:1;"><label style="font-size:0.8rem;color:var(--color-foreground-muted);">卷宗B</label><select id="cmp-b" style="width:100%;padding:0.4rem;background:var(--color-elevated);border:1px solid var(--color-border);color:var(--color-foreground);border-radius:4px;">';
    validSaves.forEach(function(s, i) { html += '<option value="' + _saveEsc(s.id) + '"' + (i === 1 ? ' selected' : '') + '>' + _saveEsc(s.name||s.id) + ' (T' + _saveEsc(s.turn) + ')</option>'; });
    html += '</select></div></div>';
    html += '<button class="bt bp" style="width:100%;" onclick="_doSaveCompare()">开始对比</button>';
    html += '<div id="cmp-result" style="margin-top:1rem;"></div>';
    html += '</div>';
    var ov = document.createElement('div');
    ov.className = 'generic-modal-overlay';
    ov.id = 'save-compare-overlay';
    var closeCompare = function(){ if (typeof _tmCloseModalLayer === 'function') _tmCloseModalLayer(ov); else ov.remove(); };
    ov.onclick = function(e) { if (e.target === ov) closeCompare(); };
    ov.innerHTML = '<div class="generic-modal" style="max-width:580px;">' + html + '</div>';
    document.body.appendChild(ov);
    if (typeof _tmPresentModal === 'function') _tmPresentModal(ov, closeCompare);
  }).catch(function() { toast('加载存档列表失败'); });
}

function _doSaveCompare() {
  var aId = document.getElementById('cmp-a').value;
  var bId = document.getElementById('cmp-b').value;
  if (aId === bId) { toast('请选择不同的存档'); return; }
  var result = document.getElementById('cmp-result');
  result.innerHTML = '<div style="text-align:center;color:var(--color-foreground-muted);">加载中……</div>';
  Promise.all([TM_SaveDB.load(aId), TM_SaveDB.load(bId)]).then(function(pair) {
    var a = pair[0], b = pair[1];
    if (!a || !b || !a.gameState || !b.gameState) { result.innerHTML = '<div style="color:var(--vermillion-400);">存档数据不完整</div>'; return; }
    var gA = a.gameState.GM || {}, gB = b.gameState.GM || {};
    var metrics = [
      { key: 'turn', label: '回合' },
      { key: 'taxPressure', label: '税压' }
    ];
    var html = '<table style="width:100%;font-size:0.8rem;border-collapse:collapse;">';
    html += '<tr style="border-bottom:2px solid var(--color-border);"><th style="text-align:left;padding:0.3rem;">指标</th><th>卷A</th><th>卷B</th><th>差值</th></tr>';
    metrics.forEach(function(m) {
      var vA = Math.round(gA[m.key] || 0), vB = Math.round(gB[m.key] || 0);
      var diff = vB - vA;
      var dc = diff > 0 ? 'var(--celadon-400)' : diff < 0 ? 'var(--vermillion-400)' : 'var(--color-foreground-muted)';
      html += '<tr style="border-bottom:1px solid var(--color-border-subtle);"><td style="padding:0.3rem;">' + m.label + '</td><td style="text-align:center;">' + vA + '</td><td style="text-align:center;">' + vB + '</td><td style="text-align:center;color:' + dc + ';">' + (diff > 0 ? '+' : '') + diff + '</td></tr>';
    });
    // 角色数量对比
    var charsA = (gA.chars || []).filter(function(c) { return c.alive !== false; }).length;
    var charsB = (gB.chars || []).filter(function(c) { return c.alive !== false; }).length;
    html += '<tr style="border-bottom:1px solid var(--color-border-subtle);"><td style="padding:0.3rem;">存活人物</td><td style="text-align:center;">' + charsA + '</td><td style="text-align:center;">' + charsB + '</td><td style="text-align:center;">' + (charsB - charsA > 0 ? '+' : '') + (charsB - charsA) + '</td></tr>';
    // 势力数量
    var facsA = (gA.facs || []).length, facsB = (gB.facs || []).length;
    html += '<tr><td style="padding:0.3rem;">势力数</td><td style="text-align:center;">' + facsA + '</td><td style="text-align:center;">' + facsB + '</td><td style="text-align:center;">' + (facsB - facsA > 0 ? '+' : '') + (facsB - facsA) + '</td></tr>';
    html += '</table>';
    // 朝代阶段对比
    var phaseA = (gA.eraState || {}).dynastyPhase || '?', phaseB = (gB.eraState || {}).dynastyPhase || '?';
    if (phaseA !== phaseB) {
      html += '<div style="margin-top:0.5rem;font-size:0.8rem;color:var(--gold-400);">朝代阶段：' + _saveEsc(phaseA) + ' → ' + _saveEsc(phaseB) + '</div>';
    }
    result.innerHTML = html;
  }).catch(function(err) {
    result.innerHTML = '<div style="color:var(--vermillion-400);">加载失败: ' + _saveEsc(err && err.message || err) + '</div>';
  });
}

// 宣纸风格确认框——替代 confirm()
function showScrollConfirm(opts) {
  var ov = document.createElement('div');
  ov.className = 'rice-paper-confirm';
  var boxCls = 'rice-paper-box' + (opts.danger ? ' danger' : '');
  var okCls = opts.danger ? 'bt bd' : 'bt bp';
  ov.innerHTML = '<div class="' + boxCls + '">' +
    '<div class="rice-paper-title">' + _saveEsc(opts.title || '请再斟酌') + '</div>' +
    '<div class="rice-paper-body">' + (opts.bodyHtml || _saveEsc(opts.body || '')) + '</div>' +
    '<div class="rice-paper-actions">' +
    '<button class="bt bs bsm" id="_rpc_cancel">' + _saveEsc(opts.cancelText || '搁置') + '</button>' +
    '<button class="' + okCls + ' bsm" id="_rpc_ok">' + _saveEsc(opts.okText || '确认') + '</button>' +
    '</div></div>';
  document.body.appendChild(ov);
  var cleanup = function() { if (typeof _tmCloseModalLayer === 'function') _tmCloseModalLayer(ov); else ov.remove(); };
  ov.addEventListener('click', function(e) { if (e.target === ov) cleanup(); });
  ov.querySelector('#_rpc_cancel').onclick = function() { cleanup(); if (opts.onCancel) opts.onCancel(); };
  ov.querySelector('#_rpc_ok').onclick = function() { cleanup(); if (opts.onOk) opts.onOk(); };
  if (typeof _tmPresentModal === 'function') {
    _tmPresentModal(ov, function(){ cleanup(); if (opts.onCancel) opts.onCancel(); }, '#_rpc_cancel');
  } else {
    var escHandler = function(e) { if (e.key === 'Escape') { document.removeEventListener('keydown', escHandler); cleanup(); if (opts.onCancel) opts.onCancel(); } };
    document.addEventListener('keydown', escHandler);
    setTimeout(function() { var ok = ov.querySelector('#_rpc_ok'); if (ok && ov.isConnected !== false) ok.focus(); }, 80);
  }
}

// 玉玺按压动画——屏幕中央
function _playJadeSealAnimation(glyph) {
  var g = glyph || '封';
  var ov = document.createElement('div');
  ov.className = 'jade-seal-overlay';
  ov.innerHTML = '<div class="jade-seal-glyph">' + _saveEsc(g) + '</div>';
  document.body.appendChild(ov);
  setTimeout(function() { if (ov.parentNode) ov.remove(); }, 900);
}

function saveToSlot(slotId) {
  return new Promise(function(resolve) {
  // 自动生成卷宗标题
  var defaultName = '案卷';
  if (GM.running && typeof getTSText === 'function') {
    defaultName = getTSText(GM.turn) + ' 纪要';
  }
  showPrompt('为此卷命名：', defaultName, function(saveName) {
    // 取消(saveName=null) 或空字符串都跳过；玩家保留默认名也走这里
    if (saveName == null) { resolve(false); return; }
    var trimmedName = String(saveName).trim() || defaultName;
    // 玉玺按压动画
    _playJadeSealAnimation(slotId === 0 ? '自' : '封');
    // 延迟保存让动画先展现，存完(IDB commit)再刷新 UI
    setTimeout(function() {
      var actualSlotId = slotId === -1 ? (function(){
        // 找最早的空槽位或最旧的手动槽位
        for (var i = 1; i < SaveManager.maxSlots; i++) {
          var key = 'slot_' + i;
          var idx = _getSaveIndex();
          if (!idx[key]) return i;
        }
        return 1;
      })() : slotId;
      // 等待 IDB commit 完成再 close+open·避免上一次的存档没刷出来导致需要存两次的 bug
      var p = SaveManager.saveToSlot(actualSlotId, trimmedName);
      var afterSave = function(ok) {
        if (ok !== true) { resolve(false); return; }
        toast('已载入编年');
        window._scrollJustSavedSlot = slotId === -1 ? -2 : actualSlotId;
        closeSaveManager();
        openSaveManager();
        resolve(true);
      };
      Promise.resolve(p).then(afterSave, function() { resolve(false); });
    }, 450);
  });
  });
}

// UI 入口复用桌面读档事务；启动不调用它，也不消费/删除备份。
window.desktopLoadAutoSave=async function(){
  return typeof window.desktopLoadSave === 'function' ? window.desktopLoadSave({ desktopAutoSave: true }) : false;
};

function loadDesktopAutoSave() {
  if (typeof window.desktopLoadAutoSave !== 'function') { toast('桌面自动存档入口未就绪'); return; }
  showScrollConfirm({
    title: '读取桌面自动存档？',
    body: '恢复最近一次桌面定时备份。当前尚未保存的进度将被替换；原自动存档不会删除。',
    okText: '读取备份',
    onOk: function() { window.desktopLoadAutoSave(); }
  });
}

function loadSaveSlot(slotId) {
  showScrollConfirm({
    title: '启封此卷？',
    bodyHtml: '一经启封，当前推演进度将被覆盖<span class="rice-paper-emphasis">（若未封存）</span>。史官将抄录副本，恭迎御览。',
    okText: '启封御览',
    onOk: function() {
      toast('史官正在抄录副本……');
      // 确认即取得读取权；延迟另起请求会反过来覆盖玩家随后选择的卷。
      return SaveManager.loadFromSlot(slotId);
    }
  });
}

// 启封过回合前快照·走 IDB 'pre_endturn' 槽位·走 fullLoadGame
function loadPreEndturnSnapshot() {
  showScrollConfirm({
    title: '启封过回合前快照？',
    bodyHtml: '回到本回合<span class="rice-paper-emphasis">推演开始前</span>·诏令/批复/对话/调动保留·AI 推演需重新执行。',
    okText: '启封御览',
    onOk: async function() {
      toast('史官正在抄录副本……');
      if (typeof TM_SaveDB === 'undefined' || typeof fullLoadGame !== 'function') {
        toast('存档系统未就绪');
        return;
      }
      var read = SaveManager.beginRead('pre_endturn');
      if (!read) return;
      try {
        var record = await TM_SaveDB.load('pre_endturn');
        if (!read.current()) return;
        var _preCheck = (typeof _validatePreEndturnSnapshot === 'function')
          ? _validatePreEndturnSnapshot(record, null, false)
          : { ok: false, reason: 'validator-missing' };
        if (_preCheck.ok) {
          try {
            if (!read.claim() || await fullLoadGame({ gameState: record.gameState }, { source: 'pre-endturn' }) === false) return;
            try { (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).removeItem('tm_pre_endturn_mark'); } catch(_){}
            toast('已恢复至过回合前·第' + _preCheck.turn + '回合');
            closeSaveManager();
          } catch (_e) {
            (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_e, 'loadPreEndturnSnapshot') : console.error('[loadPreEndturnSnapshot]', _e);
            toast('恢复失败：' + (_e.message || _e));
          }
        } else {
          toast('过回合前快照校验失败（' + _preCheck.reason + '）·未恢复');
        }
      } catch (e) {
        if (read.current()) toast('恢复失败：' + (e && e.message || e));
      } finally { read.finish(); }
    }
  });
}

function deleteSaveSlot(slotId) {
  showScrollConfirm({
    title: '将此案卷付之丙火？',
    bodyHtml: '此举<span class="rice-paper-emphasis">不可逆</span>。卷成灰烬，再难追寻。',
    okText: '付之丙火',
    danger: true,
    onOk: function() {
      // 找到对应卡片播放焚毁动画
      var cards = document.querySelectorAll('.scroll-save-card');
      var target = null;
      cards.forEach(function(c) {
        var btn = c.querySelector('button[onclick*="deleteSaveSlot('+slotId+')"]');
        if (btn) target = c;
      });
      if (target) target.classList.add('burning');
      setTimeout(async function() {
        var deleted = await SaveManager.deleteSlot(slotId);
        if (deleted === true) { closeSaveManager(); openSaveManager(); }
        else if (target) target.classList.remove('burning');
      }, 420);
    }
  });
}

function exportSaveSlot(slotId) {
  SaveManager.exportSave(slotId);
}

// ── 回合录制包（2026-12-01）──
// 「过回合前快照」卡上的「导出录制」：点「过回合」那一刻的存档 + 这一回合的录制（AI 每次回了什么、随机数掷出了什么，见 tm-turn-recorder.js）
// + 这一回合提交时那份自动存档的 GM，打成一个文件（tm-turn-package v1）。报问题时发给开发者，开发侧用 scripts/replay-turn.js 照着重放。
// 存档本就不带 API 密钥；这里再剥一遍，并把本机配置过的密钥串在全文里遮成 ***。

// 本机配置过的密钥串：P.ai（含次模型）、P.conf 的 apiKey/aiKey、本机存的 tm_api 与 tm_api_image
function _tmTurnPackageSecrets() {
  var found = [], NAME = /^(key|apiKey|aiKey|token|accessToken|secret)$/i;
  function take(obj, depth) {
    if (!obj || typeof obj !== 'object' || depth > 3) return;
    Object.keys(obj).forEach(function(k) {
      var v = obj[k];
      if (typeof v === 'string') { v = v.trim(); if (NAME.test(k) && v.length >= 8 && found.indexOf(v) < 0) found.push(v); }
      else take(v, depth + 1);
    });
  }
  try { if (typeof P !== 'undefined' && P) { take(P.ai, 0); take({ apiKey: P.conf && P.conf.apiKey, aiKey: P.conf && P.conf.aiKey }, 0); } }
  catch (_) { /* 读不到 P 就少这一处来源，下面本机存的照遮 */ }
  ['tm_api', 'tm_api_image'].forEach(function(name) {
    try { take(JSON.parse((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem(name) || 'null'), 0); }
    catch (_) { /* 这一项没存或不是 JSON，没有可遮的 */ }
  });
  return found;
}

// 拼包：{ ok:true, pkg, scenarioName } 或 { ok:false, reason }。录制与过回合前快照须是同一回合（快照号对得上）；
// 自动存档须是这一回合提交时写下的（回合数、本局、写入时刻落在这一回合里），对不上就不带 after
function _tmBuildTurnPackage() {
  var recorder = typeof TM !== 'undefined' && TM && TM.TurnRecorder;
  if (!recorder || typeof recorder.loadLast !== 'function') return Promise.resolve({ ok: false, reason: '这一版没有回合录制' });
  var autosave = TM_SaveDB.load('autosave').catch(function(e) { console.warn('[回合录制] 读自动存档失败，包里不带回合后存档', e); return null; });
  return Promise.all([recorder.loadLast(), TM_SaveDB.load('pre_endturn'), autosave]).then(function(got) {
    var rec = got[0], pre = got[1], auto = got[2];
    var before = pre && pre.gameState;
    if (!before || !before.GM || !before.P) return { ok: false, reason: '没有过回合前快照' };
    var snap = before._preEndturn && before._preEndturn.snapshotId || pre.snapshotId || '';
    if (!rec) return { ok: false, reason: '这一回合没有录到（录制是新版才有的，或推演中途游戏被关掉了）' };
    if (!rec.snapshotId || rec.snapshotId !== snap) return { ok: false, reason: '最近一次录制与过回合前快照不是同一回合' };
    var after = null, ag = auto && auto.gameState;
    if (ag && ag.GM && rec.outcome === 'committed' && Number(auto.turn) === Number(rec.endTurn)
        && (!rec.campaignId || !auto.campaignId || auto.campaignId === rec.campaignId)
        && Number(auto.timestamp) >= Number(rec.startedAt) && Number(auto.timestamp) <= Number(rec.endedAt) + 60000) {
      after = { GM: ag.GM };
    }
    if (typeof _tmStripAiKeyInPlace === 'function') _tmStripAiKeyInPlace(before.P);
    if (before.P.conf) { if (before.P.conf.apiKey) before.P.conf.apiKey = ''; if (before.P.conf.aiKey) before.P.conf.aiKey = ''; }
    var app = '';
    try { if (typeof TMWorldIdentity !== 'undefined' && TMWorldIdentity && typeof TMWorldIdentity.runningAppVersion === 'function') app = TMWorldIdentity.runningAppVersion() || ''; }
    catch (_) { /* 取不到版本号就空着，重放那边照样认包 */ }
    return { ok: true, scenarioName: pre.scenarioName || '', pkg: { format: 'tm-turn-package', version: 1, app: app, exportedAt: Date.now(), recording: rec, before: before, after: after } };
  });
}

// 导出录制：同「抄送副本」分块序列化（手机上不一次过桥），本机密钥串遮掉后交给导出口
function exportTurnRecording() {
  return _tmBuildTurnPackage().then(function(built) {
    if (!built.ok) { toast('导不出录制：' + built.reason); return built; }
    var secrets = _tmTurnPackageSecrets(), masked = 0, size = 0;
    var parts = _tmSerializeExportParts(built.pkg).map(function(part) {
      secrets.forEach(function(secret) { if (part.indexOf(secret) >= 0) { part = part.split(secret).join('***'); masked++; } });
      size += part.length;
      return part;
    });
    var filename = '回合录制_第' + built.pkg.recording.turn + '回合' + (built.scenarioName ? '_' + built.scenarioName : '') + '.json';
    var saver = (TM.fileExport && typeof TM.fileExport.saveJsonParts === 'function')
      ? TM.fileExport.saveJsonParts(parts, filename)
      : TM.fileExport.saveJson(parts.join(''), filename);
    return saver.then(function(result) {
      if (result.mode === 'canceled') { toast('已取消导出'); return { ok: false, reason: 'canceled' }; }
      toast((result.mode === 'native' ? '录制已存到所选位置 · ' + result.fileName : '录制已导出 · ' + (size / 1048576).toFixed(1) + 'MB')
        + (built.pkg.after ? '' : '（未带回合后存档）'));
      return { ok: true, mode: result.mode, fileName: result.fileName || filename, masked: masked, after: !!built.pkg.after };
    });
  }).catch(function(e) {
    (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'exportTurnRecording') : console.error('[exportTurnRecording]', e);
    toast('导出录制失败：' + (e && e.message || e));
    return { ok: false, reason: String(e && e.message || e) };
  });
}

// 把导出记录按顶层键分块序列化成字符串数组：拼起来与 JSON.stringify(rec) 逐字节相同（键序、undefined/函数跳过、数组内 undefined→null 都照 JSON 规矩），
// 但任何时刻只有一块在手里，大档不再出现整串拷贝。gameState 再往下拆两层（GM/P 及其直属键）。
function _tmSerializeExportParts(rec) {
  var parts = [];
  function emitObject(obj, depth) {
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj) || depth <= 0 || typeof obj.toJSON === 'function') {
      parts.push(JSON.stringify(obj === undefined ? null : obj));
      return;
    }
    var first = true;
    parts.push('{');
    Object.keys(obj).forEach(function(k) {
      var v = obj[k];
      if (v === undefined || typeof v === 'function' || typeof v === 'symbol') return;
      parts.push((first ? '' : ',') + JSON.stringify(k) + ':');
      first = false;
      emitObject(v, depth - 1);
    });
    parts.push('}');
  }
  emitObject(rec, 3);
  return parts;
}
if (typeof window !== 'undefined') window._tmSerializeExportParts = _tmSerializeExportParts;

// 发为残局：把当前局发到在线工坊（走 TM.ResumePoint.publish → 已 E2E 验过的 uploadPack 路径）。
// 落 pending 待审；管理员审批后他人可「从此局接演」。剥 AI key 在 buildPayload 内完成，绝不外泄玩家密钥。
function publishCurrentAsResume(btn) {
  if (!(window.TM && TM.ResumePoint && TM.ResumePoint.publish)) { toast('残局模块未就绪'); return; }
  if (!TM.ResumePoint.canPublish(window.GM)) { toast('需在局中（已推过回合）方可发为残局'); return; }
  var _label = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '发布中…'; }
  var restore = function () { if (btn) { btn.disabled = false; btn.innerHTML = _label; } };
  TM.ResumePoint.publish(window.GM, window.P).then(function (res) {
    restore();
    if (res && res.success) {
      var nm = (res.pack && res.pack.title) || (res._meta && res._meta.name) || '残局';
      toast('✅ 已发为残局：' + nm + '（待审核，通过后他人可接演）');
    } else if (res && res.needLogin) {
      toast('请先登录在线工坊账号，再发为残局');
    } else {
      toast('❌ 发布失败：' + ((res && res.error) || '未知错误'));
    }
  }).catch(function (e) {
    restore();
    toast('❌ 发布失败：' + (e && e.message || '网络错误'));
  });
}

// 从空卡位直接触发导入·省去选槽位步骤
function _importToSpecificSlot(slotId, fileInput) {
  if (!fileInput || !fileInput.files || fileInput.files.length === 0) return;
  if (isNaN(slotId) || slotId < 0) { toast('\u274C \u69FD\u4F4D\u65E0\u6548'); return; }
  var file = fileInput.files[0];
  var _ret = SaveManager.importSave(file, slotId);
  if (_ret && typeof _ret.then === 'function') {
    _ret.then(function(ok) {
      console.log('[_importToSpecificSlot] slot=' + slotId + '·ok=' + ok);
      setTimeout(function() {
        closeSaveManager();
        openSaveManager();
        if (!ok) toast('\u26A0 \u5BFC\u5165\u672A\u6210\u529F\u00B7\u8BF7\u67E5\u63A7\u5236\u53F0');
      }, 200);
    }).catch(function(e) {
      (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '_importToSpecificSlot') : console.error('[_importToSpecificSlot] 异常:', e);
      toast('\u274C \u5BFC\u5165\u5F02\u5E38\uFF1A' + (e.message||e));
      setTimeout(function(){ closeSaveManager(); openSaveManager(); }, 200);
    });
  }
}

function importSaveFileToSlot() {
  var fileInput = document.getElementById('import-save-file');
  var slotSelect = document.getElementById('import-save-slot');

  if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
    toast('❌ 请先选择卷宗文件');
    return;
  }
  if (!slotSelect) { toast('❌ 未找到槽位选择器'); return; }

  var file = fileInput.files[0];
  var slotId = parseInt(slotSelect.value);
  if (isNaN(slotId) || slotId < 0) { toast('❌ 槽位无效'); return; }

  // 等待 Promise 完成后再刷新·避免 setTimeout 500ms 竞态·无条件 reopen 以展示结果
  var _ret = SaveManager.importSave(file, slotId);
  if (_ret && typeof _ret.then === 'function') {
    _ret.then(function(ok) {
      console.log('[importSaveFileToSlot] importSave 返回·ok=', ok);
      // 无论 ok 还是 false 都 reopen·让玩家看到最新状态
      setTimeout(function() {
        closeSaveManager();
        openSaveManager();
        if (!ok) toast('\u26A0 \u5BFC\u5165\u672A\u6210\u529F\u00B7\u8BF7\u67E5\u63A7\u5236\u53F0');
      }, 200);  // 200ms 等 IDB commit
    }).catch(function(e) {
      (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'importSaveFileToSlot') : console.error('[importSaveFileToSlot] Promise 异常:', e);
      toast('\u274C \u5BFC\u5165\u5F02\u5E38\uFF1A' + (e.message||e));
      setTimeout(function(){ closeSaveManager(); openSaveManager(); }, 200);
    });
  } else {
    // 兜底（旧版本同步返回）
    setTimeout(function() { closeSaveManager(); openSaveManager(); }, 800);
  }
}
