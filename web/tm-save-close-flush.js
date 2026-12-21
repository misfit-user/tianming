// tm-save-close-flush.js — 应用关闭前同时排空 canonical 后台保存与桌面恢复镜像。
// 【装载序】必须紧随 tm-save-lifecycle.js；共享其世界事务、队列和自动档运行态。
(function(global){
  'use strict';

  function nativeWritePending(){return typeof _tmDesktopAutoSaveTransportStatus==='function'&&_tmDesktopAutoSaveTransportStatus().pending;}
  async function awaitDesktopAutoSave(reason){
    if (!_tmHasNativeFs()) return {ok:true,skipped:true,reason:'desktop-autosave-unavailable'};
    if (isWorldTransactionActive()) return {ok:false,code:'world-transaction-active',reason:'回合、读档或回滚事务仍在进行'};
    if (_autoSaveFlushTimer) { clearTimeout(_autoSaveFlushTimer); _autoSaveFlushTimer=null; }
    var result={ok:true,skipped:true,reason:'desktop-autosave-not-pending'};
    var drains=0;
    while (_autoSaveInFlightPromise||_autoSaveInFlight||_autoSaveDeferred||nativeWritePending()) {
      if(nativeWritePending()&&!_autoSaveInFlightPromise)return {ok:false,code:"desktop-autosave-unconfirmed",reason:"桌面自动存档仍有未确认的原生写入，不可当成已排空"};
      if (++drains>4) return {ok:false,code:'desktop-autosave-drain-limit',reason:'桌面自动存档镜像超过关闭前排空上限'};
      if (_autoSaveInFlightPromise) result=await _autoSaveInFlightPromise;
      else if (_autoSaveInFlight) return {ok:false,code:'desktop-autosave-untracked-in-flight',reason:'桌面自动存档存在无法等待的在途写入'};
      else {
        _autoSaveDeferred=false;
        result=await _tmRunDesktopAutoSaveTick({force:true,reason:reason||'application-close'});
      }
      if (!(result&&result.ok===true)||result.stale===true) {
        _autoSaveDeferred=true;
        return {
          ok:false,
          code:'desktop-autosave-flush-failed',
          reason:String(result&&(result.reason||(result.error&&result.error.message))||'桌面自动存档镜像写入失败'),
          result:result
        };
      }
      if (_autoSaveFlushTimer) { clearTimeout(_autoSaveFlushTimer); _autoSaveFlushTimer=null; }
    }
    return {ok:true,reason:'desktop-autosave-flushed',result:result,drains:drains};
  }

  function closeSaveQueuesQuiet(){
    return !_backgroundSavePending&&!_backgroundSaveInFlight&&!_backgroundSaveTimer
      &&!_autoSaveDeferred&&!_autoSaveFlushTimer&&!_autoSaveInFlight&&!_autoSaveInFlightPromise&&!nativeWritePending();
  }

  async function flushForClose(){
    if (isWorldTransactionActive()) return {ok:false,code:'world-transaction-active',reason:'回合、读档或回滚事务仍在进行'};
    try {
      var result={ok:false,skipped:true,reason:'no-background-save'};
      var desktopResult={ok:true,skipped:true,reason:'desktop-autosave-not-pending'};
      for (var pass=1;pass<=4;pass++) {
        if (isWorldTransactionActive()) return {ok:false,code:'world-transaction-active',reason:'回合、读档或回滚事务仍在进行'};
        result=await _tmAwaitBackgroundAutosaves();
        if (result&&result.error) return {ok:false,code:'background-save-flush-failed',reason:result.error&&result.error.message||String(result.error)};
        if (result&&result.deferred) return {ok:false,code:'background-save-deferred',reason:String(result.reason||'后台保存因世界事务延迟')};
        // A newly completed summary may enqueue another canonical save while the
        // previous drain is resuming. Do not mirror an already superseded state.
        if (_backgroundSavePending||_backgroundSaveInFlight||_backgroundSaveTimer) continue;
        desktopResult=await awaitDesktopAutoSave('application-close');
        if (!(desktopResult&&desktopResult.ok===true)) {
          return {
            ok:false,
            code:String(desktopResult&&desktopResult.code||'desktop-autosave-flush-failed'),
            reason:String(desktopResult&&(desktopResult.reason||(desktopResult.error&&desktopResult.error.message))||'桌面自动存档镜像尚未安全完成')
          };
        }
        // Let promise continuations that completed during the desktop IPC publish
        // their background-save requests, then prove both queues are quiescent.
        await Promise.resolve();
        if (closeSaveQueuesQuiet()) {
          return {
            ok:true,
            reason:result&&result.reason||'background-saves-flushed',
            desktopAutoSave:desktopResult,
            quiescencePasses:pass
          };
        }
      }
      return {ok:false,code:'close-save-quiescence-limit',reason:'关闭期间仍持续产生新的保存任务'};
    } catch(error) {
      try {
        if (global.TM&&TM.errors&&typeof TM.errors.captureSilent==='function') TM.errors.captureSilent(error,'background-save-close-flush');
      } catch(reportError) {
        console.warn('[background-save] 关闭握手错误记录失败:',reportError&&reportError.message||reportError);
      }
      return {ok:false,code:'background-save-flush-exception',reason:error&&error.message||String(error)};
    }
  }

  function install(){
    if (!_tmHasNativeFs()||!global.tianming||typeof global.tianming.onAppCloseFlushRequest!=='function') return false;
    if (typeof global._tmCloseFlushBridgeDisposer==='function') return true;
    var disposer=global.tianming.onAppCloseFlushRequest(function(){ return flushForClose(); });
    if (typeof disposer!=='function') throw new Error('desktop close flush bridge did not return a disposer');
    global._tmCloseFlushBridgeDisposer=disposer;
    return true;
  }

  function persistRefereeInsightsUpdate(gm, reason){
    var liveGM = (typeof GM !== 'undefined') ? GM : null;
    if (!gm || !liveGM || gm !== liveGM || !liveGM.running) {
      return { ok: false, skipped: true, reason: 'not-live-running-world' };
    }
    if (isWorldTransactionActive()) {
      return { ok: false, deferred: true, reason: 'world-transaction-active' };
    }
    var cloneFn = typeof deepClone === 'function' ? deepClone : function(v){ return JSON.parse(JSON.stringify(v)); };
    var insightsCopy = cloneFn(Array.isArray(liveGM._refereeInsights) ? liveGM._refereeInsights : []);
    var seq = liveGM._refereeInsightSeq;
    var syncedSnapshot = false;
    if (lastCommittedSnapshot && lastCommittedSnapshot.GM && _tmCommittedSnapshotMatchesLive()) {
      // 构造新的不可变快照根与 GM 浅副本，仅同步裁判心得与单调序号：
      // 绝不原地篡改在途 IPC 的 sourceSnapshot，也不将其他未提交草稿带入 committed snapshot。
      var nextGM = Object.assign({}, lastCommittedSnapshot.GM, { _refereeInsights: insightsCopy });
      if (seq !== undefined) nextGM._refereeInsightSeq = seq;
      else delete nextGM._refereeInsightSeq;
      lastCommittedSnapshot = Object.assign({}, lastCommittedSnapshot, { GM: nextGM });
      _autoSaveCommittedRevision++;
      syncedSnapshot = true;
    }
    var backgroundScheduled = false;
    if (typeof TM_SaveDB !== 'undefined' && TM_SaveDB && typeof TM_SaveDB.saveManyAtomic === 'function' &&
        typeof requestBackgroundAutosave === 'function') {
      var lease = typeof _tmCaptureWorldLease === 'function' ? _tmCaptureWorldLease() : {
        gmRef: liveGM,
        pRef: (typeof P !== 'undefined') ? P : null,
        campaignId: String(liveGM._campaignId || ''),
        sid: String(liveGM.sid || ''),
        turn: Number(liveGM.turn) || 0,
        loadGen: (typeof global !== 'undefined' && global._tmLoadGen) || 0
      };
      if (lease && lease.pRef) {
        requestBackgroundAutosave({
          reason: String(reason || 'referee-insights-updated'),
          expectedWorldLease: lease,
          expectedTurn: liveGM.turn
        });
        backgroundScheduled = true;
      }
    }
    var desktopFlushScheduled = false;
    if (syncedSnapshot && _tmDesktopAutoSaveBridge()) {
      _autoSaveDeferred = true;
      _tmRequestDeferredDesktopAutoSaveFlush(String(reason || 'referee-insights-updated'));
      desktopFlushScheduled = true;
    }
    return {
      ok: syncedSnapshot || backgroundScheduled,
      syncedSnapshot: syncedSnapshot,
      backgroundScheduled: backgroundScheduled,
      desktopFlushScheduled: desktopFlushScheduled
    };
  }

  global._tmPersistRefereeInsightsUpdate=persistRefereeInsightsUpdate;
  global._tmAwaitDesktopAutoSaveForClose=awaitDesktopAutoSave;
  global._tmFlushBackgroundAutosavesForClose=flushForClose;
  global._tmInstallDesktopCloseFlushBridge=install;
  try { install(); }
  catch(error) { console.warn('[background-save] 桌面关闭握手安装失败:',error&&error.message||error); }
})(window);
