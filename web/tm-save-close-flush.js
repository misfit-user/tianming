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

  var _insightsCanonicalPending=null;
  var _insightsCanonicalInFlight=null;
  var _insightsCanonicalTimer=null;
  var _insightsCanonicalSeq=0;
  var _insightsMutationVersion=0;
  var _insightsCanonicalFailed=null;
  var _INSIGHTS_SAVE_MAX_ATTEMPTS=(typeof _BACKGROUND_SAVE_MAX_ATTEMPTS==='number'&&_BACKGROUND_SAVE_MAX_ATTEMPTS>=2)
    ?_BACKGROUND_SAVE_MAX_ATTEMPTS
    :2;

  function cloneVal(v){
    return typeof deepClone==='function'?deepClone(v):JSON.parse(JSON.stringify(v));
  }

  function applyInsightsToSnapshot(snap, insightsCopy, seq){
    if (!snap || !snap.GM) return null;
    var nextGM = Object.assign({}, snap.GM, { _refereeInsights: cloneVal(insightsCopy) });
    if (seq !== undefined) nextGM._refereeInsightSeq = seq;
    else delete nextGM._refereeInsightSeq;
    return Object.assign({}, snap, { GM: nextGM });
  }

  function snapshotHasInsights(snapGM, wantInsights, wantSeq){
    if (!snapGM) return false;
    var curSeq = snapGM._refereeInsightSeq;
    if (wantSeq !== undefined ? curSeq !== wantSeq : curSeq !== undefined) return false;
    var curList = Array.isArray(snapGM._refereeInsights) ? snapGM._refereeInsights : [];
    if (curList.length !== wantInsights.length) return false;
    try { return JSON.stringify(curList) === JSON.stringify(wantInsights); }
    catch (_cmpErr) { return false; }
  }

  function insightsRequestStillRelevant(request){
    return !!(request
      &&Array.isArray(request.insights)
      &&request.version===_insightsMutationVersion
      &&_tmCommittedSnapshotMatchesLive()
      &&_tmBackgroundSaveLeaseCurrent({lease:request.lease}));
  }

  function hasActiveInsightsFailure(){
    if (!_insightsCanonicalFailed) return false;
    if (!insightsRequestStillRelevant(_insightsCanonicalFailed.request)) {
      _insightsCanonicalFailed=null;
      return false;
    }
    return true;
  }

  function closeSaveQueuesQuiet(){
    return !_backgroundSavePending&&!_backgroundSaveInFlight&&!_backgroundSaveTimer
      &&!_insightsCanonicalPending&&!_insightsCanonicalInFlight&&!_insightsCanonicalTimer
      &&!hasActiveInsightsFailure()
      &&!_autoSaveDeferred&&!_autoSaveFlushTimer&&!_autoSaveInFlight&&!_autoSaveInFlightPromise&&!nativeWritePending();
  }

  function scheduleInsightsCanonical(delay){
    if (_insightsCanonicalTimer||_insightsCanonicalInFlight) return;
    _insightsCanonicalTimer=setTimeout(function(){
      _insightsCanonicalTimer=null;
      drainInsightsCanonical().catch(function(error){
        if (typeof _tmReportDesktopAutoSaveBoundaryError==='function') {
          _tmReportDesktopAutoSaveBoundaryError(error,'referee-insights canonical save');
        }
      });
    },Math.max(0,Number(delay)||0));
  }

  async function commitInsightsSnapshot(request){
    if (!request||!Array.isArray(request.insights)) return {ok:false,skipped:true,reason:'no-insights'};
    if (!_tmCommittedSnapshotMatchesLive()||!_tmBackgroundSaveLeaseCurrent({lease:request.lease})) {
      return {ok:false,stale:true,reason:'world-lease-stale'};
    }
    if (request.version!==_insightsMutationVersion) {
      // 仅当有更新的心得编辑时才算被取代；普通后台存档接管 lastCommittedSnapshot 绝不可吞掉心得删改
      return {ok:true,superseded:true,reason:'newer-insights-edit'};
    }
    if (isWorldTransactionActive()) return {ok:false,deferred:true,reason:'world-transaction-active'};
    // 若在途普通后台存档刚用旧心得覆盖了 lastCommittedSnapshot，则在当前已提交快照之上重放本次心得删改，
    // 既保留后台存档新成果（如摘要/月纪），又确保删改不丢且绝不回读无关实时草稿。
    var targetSnapshot=lastCommittedSnapshot;
    if (!targetSnapshot||!targetSnapshot.GM) return {ok:false,skipped:true,reason:'no-committed-snapshot'};
    if (!snapshotHasInsights(targetSnapshot.GM,request.insights,request.seq)) {
      targetSnapshot=applyInsightsToSnapshot(targetSnapshot,request.insights,request.seq);
      lastCommittedSnapshot=targetSnapshot;
      _autoSaveCommittedRevision++;
      if (_tmDesktopAutoSaveBridge()) {
        _autoSaveDeferred=true;
        _tmRequestDeferredDesktopAutoSaveFlush('referee-insights-reapply');
      }
    }
    if (!(typeof TM_SaveDB!=='undefined'&&TM_SaveDB&&typeof TM_SaveDB.saveManyAtomic==='function')) {
      return {ok:true,skipped:true,reason:'canonical-save-unavailable'};
    }
    var writeGuard=function(){
      return _tmCommittedSnapshotMatchesLive()
        &&lastCommittedSnapshot===targetSnapshot
        &&request.version===_insightsMutationVersion
        &&_tmBackgroundSaveLeaseCurrent({lease:request.lease})
        &&!isWorldTransactionActive();
    };
    var state=cloneVal(targetSnapshot);
    if (!state||!state.GM||!state.P) throw new Error('referee-insights invalid committed snapshot');
    if (!writeGuard()) {
      if (isWorldTransactionActive()) return {ok:false,deferred:true,reason:'world-transaction-active'};
      return {ok:false,stale:true,reason:'world-changed-before-write'};
    }
    var transactionId='insights:'+String(state.GM._campaignId||'')+':'+String(state.GM._timelineId||'')+':'+String(state.GM.turn||0)+':'+String(++_insightsCanonicalSeq);
    var identity={
      campaignId:String(state.GM._campaignId||''),
      timelineId:String(state.GM._timelineId||''),
      turn:Number(state.GM.turn)||0,
      transactionId:transactionId,
      schemaVersion:1
    };
    var payload=typeof TM_SaveDB.createCanonicalPayload==='function'
      ?await TM_SaveDB.createCanonicalPayload(state,identity)
      :null;
    if (!writeGuard()) {
      if (isWorldTransactionActive()) return {ok:false,deferred:true,reason:'world-transaction-active'};
      return {ok:false,stale:true,reason:'world-changed-before-write'};
    }
    var meta=typeof _tmBackgroundSaveMeta==='function'
      ?_tmBackgroundSaveMeta({reasons:request.reasons})
      :{name:'自动封存·T'+Number(state.GM.turn||0),type:'auto',turn:Number(state.GM.turn||0),backgroundReasons:Array.from(request.reasons).slice(0,8)};
    var saved=await TM_SaveDB.saveManyAtomic([
      {id:'autosave',gameState:state,canonicalPayload:payload,meta:meta},
      {id:'slot_0',gameState:state,canonicalPayload:payload,meta:meta}
    ],{transactionId:transactionId,writeGuard:writeGuard});
    if (saved!==true) {
      if (isWorldTransactionActive()) return {ok:false,deferred:true,reason:'world-transaction-active'};
      if (!insightsRequestStillRelevant(request)) return {ok:false,stale:true,reason:'world-changed-during-write'};
      throw new Error('referee-insights canonical slots were not committed atomically');
    }
    if (lastCommittedSnapshot!==targetSnapshot&&insightsRequestStillRelevant(request)
        &&lastCommittedSnapshot&&lastCommittedSnapshot.GM&&!snapshotHasInsights(lastCommittedSnapshot.GM,request.insights,request.seq)) {
      if (!_insightsCanonicalPending) {
        request.attempts=0;
        _insightsCanonicalPending=request;
      }
    }
    return {ok:true,turn:Number(state.GM.turn)||0,transactionId:transactionId,reasons:Array.from(request.reasons)};
  }

  async function drainInsightsCanonical(){
    if (_insightsCanonicalInFlight) return _insightsCanonicalInFlight;
    if (!_insightsCanonicalPending) return {ok:true,skipped:true,reason:'no-insights-save'};
    var request=_insightsCanonicalPending;
    _insightsCanonicalPending=null;
    var retryDelay=0;
    _insightsCanonicalInFlight=(async function(){
      if (_backgroundSaveInFlight) {
        try { await _backgroundSaveInFlight; } catch(_bgWaitErr) { /* 背景槽错误由原队列处理 */ }
      }
      if (!insightsRequestStillRelevant(request)) {
        if (_insightsCanonicalFailed&&_insightsCanonicalFailed.request===request) _insightsCanonicalFailed=null;
        return {ok:false,stale:true,reason:'world-lease-stale'};
      }
      if (isWorldTransactionActive()) {
        if (!_insightsCanonicalPending) {
          _insightsCanonicalPending=request;
          retryDelay=50;
        }
        return {ok:false,deferred:true,reason:'world-transaction-active'};
      }
      request.attempts=(Number(request.attempts)||0)+1;
      try {
        var res=await commitInsightsSnapshot(request);
        if (res&&res.ok) {
          if (_insightsCanonicalFailed&&_insightsCanonicalFailed.request.version<=request.version) {
            _insightsCanonicalFailed=null;
          }
          return res;
        }
        if (res&&res.deferred) {
          request.attempts=Math.max(0,request.attempts-1);
          if (!_insightsCanonicalPending&&insightsRequestStillRelevant(request)) {
            _insightsCanonicalPending=request;
            retryDelay=50;
          }
          return res;
        }
        if (res&&res.stale) {
          if (!insightsRequestStillRelevant(request)) {
            if (_insightsCanonicalFailed&&_insightsCanonicalFailed.request===request) _insightsCanonicalFailed=null;
            return res;
          }
          if (!_insightsCanonicalPending) {
            if (request.attempts<_INSIGHTS_SAVE_MAX_ATTEMPTS) {
              _insightsCanonicalPending=request;
              retryDelay=50;
            } else {
              var staleErr=new Error(String(res.reason||'referee-insights canonical save preempted'));
              _insightsCanonicalFailed={request:request,error:staleErr,attempts:request.attempts,at:Date.now()};
              return {ok:false,error:staleErr,attempts:request.attempts};
            }
          }
          return res;
        }
        return res;
      } catch (error) {
        if (typeof _tmReportDesktopAutoSaveBoundaryError==='function') {
          _tmReportDesktopAutoSaveBoundaryError(error,'referee-insights canonical save');
        }
        if (insightsRequestStillRelevant(request)) {
          // 保留失败请求以便有界重试；即使重试耗尽也保留失败标记，防止关窗将空队列误判为已落盘
          _insightsCanonicalFailed={request:request,error:error,attempts:request.attempts,at:Date.now()};
          if (!_insightsCanonicalPending&&request.attempts<_INSIGHTS_SAVE_MAX_ATTEMPTS) {
            _insightsCanonicalPending=request;
            retryDelay=100;
          }
        } else if (_insightsCanonicalFailed&&_insightsCanonicalFailed.request===request) {
          _insightsCanonicalFailed=null;
        }
        return {ok:false,error:error,attempts:request.attempts};
      }
    })();
    try { return await _insightsCanonicalInFlight; }
    finally {
      _insightsCanonicalInFlight=null;
      if (_insightsCanonicalPending) scheduleInsightsCanonical(retryDelay);
    }
  }

  async function awaitInsightsCanonical(){
    if (_insightsCanonicalTimer) {
      clearTimeout(_insightsCanonicalTimer);
      _insightsCanonicalTimer=null;
    }
    var result={ok:true,skipped:true,reason:'no-insights-save'};
    var drains=0;
    var triedInThisWait=false;
    while (_insightsCanonicalPending||_insightsCanonicalInFlight||(!triedInThisWait&&hasActiveInsightsFailure())) {
      if (_insightsCanonicalTimer) {
        clearTimeout(_insightsCanonicalTimer);
        _insightsCanonicalTimer=null;
      }
      triedInThisWait=true;
      if (_insightsCanonicalInFlight) {
        result=await _insightsCanonicalInFlight;
      } else if (_insightsCanonicalPending) {
        result=await drainInsightsCanonical();
      } else if (hasActiveInsightsFailure()) {
        // 后台有界重试已耗尽且该笔心得变更仍未落盘：关窗时仅再做一次挽救尝试，仍失败则明确回报失败
        _insightsCanonicalPending=_insightsCanonicalFailed.request;
        result=await drainInsightsCanonical();
      }
      drains++;
      if (result&&result.deferred) return result;
      if (drains>_INSIGHTS_SAVE_MAX_ATTEMPTS+2) {
        return {ok:false,error:new Error('referee-insights save drain exceeded limit'),attempts:drains};
      }
    }
    if (hasActiveInsightsFailure()) {
      return {
        ok:false,
        error:_insightsCanonicalFailed.error||new Error('referee-insights canonical save failed'),
        attempts:_insightsCanonicalFailed.attempts||0
      };
    }
    return result;
  }

  async function drainCanonicalForClose(){
    var result=await _tmAwaitBackgroundAutosaves();
    if (result&&result.error) return {stop:{ok:false,code:'background-save-flush-failed',reason:result.error&&result.error.message||String(result.error)}};
    if (result&&result.deferred) return {stop:{ok:false,code:'background-save-deferred',reason:String(result.reason||'后台保存因世界事务延迟')}};
    var insResult=await awaitInsightsCanonical();
    if (insResult&&insResult.error) return {stop:{ok:false,code:'background-save-flush-failed',reason:insResult.error&&insResult.error.message||String(insResult.error)}};
    if (insResult&&insResult.deferred) return {stop:{ok:false,code:'background-save-deferred',reason:String(insResult.reason||'心得保存因世界事务延迟')}};
    return {result:result};
  }

  async function flushForClose(){
    if (isWorldTransactionActive()) return {ok:false,code:'world-transaction-active',reason:'回合、读档或回滚事务仍在进行'};
    try {
      var result={ok:false,skipped:true,reason:'no-background-save'};
      var desktopResult={ok:true,skipped:true,reason:'desktop-autosave-not-pending'};
      for (var pass=1;pass<=4;pass++) {
        if (isWorldTransactionActive()) return {ok:false,code:'world-transaction-active',reason:'回合、读档或回滚事务仍在进行'};
        var drained=await drainCanonicalForClose();
        if (drained.stop) return drained.stop;
        result=drained.result;
        if (_backgroundSavePending||_backgroundSaveInFlight||_backgroundSaveTimer||_insightsCanonicalPending||_insightsCanonicalInFlight||_insightsCanonicalTimer||hasActiveInsightsFailure()) continue;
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
    if (!lastCommittedSnapshot || !lastCommittedSnapshot.GM || !_tmCommittedSnapshotMatchesLive()) {
      return { ok: false, skipped: true, reason: 'no-committed-snapshot' };
    }
    var insightsCopy = cloneVal(Array.isArray(liveGM._refereeInsights) ? liveGM._refereeInsights : []);
    var seq = liveGM._refereeInsightSeq;
    var version = ++_insightsMutationVersion;
    _insightsCanonicalFailed = null;
    // 构造新的不可变快照根与 GM 浅副本，仅同步裁判心得与单调序号：
    // 绝不原地篡改在途 IPC 的 sourceSnapshot，也绝不从实时 GM 顺带落盘无关草稿。
    var nextSnapshot = applyInsightsToSnapshot(lastCommittedSnapshot, insightsCopy, seq);
    lastCommittedSnapshot = nextSnapshot;
    _autoSaveCommittedRevision++;

    var canonicalScheduled = false;
    var lease = typeof _tmCaptureWorldLease === 'function' ? _tmCaptureWorldLease() : {
      gmRef: liveGM,
      pRef: (typeof P !== 'undefined') ? P : null,
      campaignId: String(liveGM._campaignId || ''),
      sid: String(liveGM.sid || ''),
      turn: Number(liveGM.turn) || 0,
      loadGen: (typeof global !== 'undefined' && global._tmLoadGen) || 0
    };
    if (lease && lease.pRef && (
      (typeof TM_SaveDB !== 'undefined' && TM_SaveDB && typeof TM_SaveDB.saveManyAtomic === 'function') ||
      _backgroundSavePending || _backgroundSaveInFlight
    )) {
      var rLabel = String(reason || 'referee-insights-updated');
      var samePending = _insightsCanonicalPending && typeof _tmBackgroundSaveLeaseSame === 'function'
        ? _tmBackgroundSaveLeaseSame(_insightsCanonicalPending.lease, lease)
        : !!(_insightsCanonicalPending && _insightsCanonicalPending.lease && _insightsCanonicalPending.lease.gmRef === lease.gmRef);
      var reasons = (samePending && _insightsCanonicalPending.reasons) ? _insightsCanonicalPending.reasons : new Set();
      reasons.add(rLabel);
      _insightsCanonicalPending = { version: version, insights: insightsCopy, seq: seq, lease: lease, reasons: reasons, attempts: 0 };
      scheduleInsightsCanonical(25);
      canonicalScheduled = true;
    }
    var desktopFlushScheduled = false;
    if (_tmDesktopAutoSaveBridge()) {
      _autoSaveDeferred = true;
      _tmRequestDeferredDesktopAutoSaveFlush(String(reason || 'referee-insights-updated'));
      desktopFlushScheduled = true;
    }
    return {
      ok: true,
      syncedSnapshot: true,
      canonicalScheduled: canonicalScheduled,
      desktopFlushScheduled: desktopFlushScheduled
    };
  }

  global._tmPersistRefereeInsightsUpdate=persistRefereeInsightsUpdate;
  global._tmAwaitRefereeInsightsSaves=awaitInsightsCanonical;
  global._tmAwaitDesktopAutoSaveForClose=awaitDesktopAutoSave;
  global._tmFlushBackgroundAutosavesForClose=flushForClose;
  global._tmInstallDesktopCloseFlushBridge=install;
  try { install(); }
  catch(error) { console.warn('[background-save] 桌面关闭握手安装失败:',error&&error.message||error); }
})(window);
