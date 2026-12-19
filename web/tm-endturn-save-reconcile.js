// A late, genuine IDB terminal event may finish the existing transaction, never re-run the simulation.
(function(root) {
  'use strict';
  var TM = root.TM = root.TM || {}; TM.Endturn = TM.Endturn || {};
  if (TM.Endturn.SaveReconcile) return;
  var active = null, last = { state: 'idle' };
  var supersededWorlds = new WeakMap(), successorOffers = new WeakMap();
  var configuredStaleWorlds = new WeakMap();
  function current(job) { return active === job && root.GM === job.gm && root.P === job.p && (root._tmLoadGen || 0) === job.generation && root.GM.turn === job.turn && [root.GM._campaignId, root.GM._timelineId].join("|") === job.world && !job.txn.committed && !job.txn.rolledBack; }
  function status() { return Object.assign({}, last); }
  function compatible(proof, identity) {
    return typeof proof?.writeId === 'string' && /^turn-[a-z0-9-]+$/i.test(proof.writeId) && !!identity &&
      ['sid','campaignId','timelineId','actor','faction','ruler']
      .every(function(key) { return proof.stamp?.[key] === identity[key]; });
  }
  function supersededRead(g,p) {
    var hold = g && supersededWorlds.get(g);
    return hold && hold.p === p && g === root.GM && p === root.P &&
      hold.db === root.TM_SaveDB && g._endTurnCommitPending ? hold.offer : null;
  }
  function configuredReadOrigin(g,p) {
    var stale = g && configuredStaleWorlds.get(g);
    return stale && stale.p === p ? stale.origin : null;
  }
  function retireConfiguredStaleWorld(txn,receipt) {
    var certified = txn?.turnStorageFailure?.receipt;
    if (!txn?.configuredSaveFence || txn.offlineRefereePresentation || !certified ||
        receipt?.outcome !== 'aborted' || receipt.reason !== 'configured-archive-advanced' ||
        certified.reason !== receipt.reason || certified.id !== receipt.id || certified.stage !== receipt.stage ||
        (receipt !== certified && certified.outcome !== 'unconfirmed') ||
        root.GM !== txn.gmRef || root.P !== txn.pRef) return false;
    // The native comparison proved this page no longer owns the physical pair.
    // Do not attach anything to save data, or lock a successor world after an explicit load.
    var origin=Object.freeze({sid:txn.gmRef.sid,campaignId:txn.campaignId,turn:txn.turn,db:root.TM_SaveDB});
    configuredStaleWorlds.set(txn.gmRef,{p:txn.pRef,origin:origin});
    return true;
  }
  function retainConfiguredArchiveConflict(txn,error) {
    if (!txn?.turnStorageFailure || txn.turnStorageFailure.error !== error) return false;
    return retireConfiguredStaleWorld(txn,txn.turnStorageFailure.receipt);
  }
  function archiveWritesBlocked() {
    if (supersededRead(root.GM,root.P) || configuredReadOrigin(root.GM,root.P)) return true;
    // During verified reload, globals may already point at a tentative new
    // world. The outgoing superseded page stays read-only until the loader
    // really commits or restores it.
    var applying = root._tmActiveLoadTransaction;
    var hold = applying?.GM && supersededWorlds.get(applying.GM);
    return (!!hold && hold.p === applying.P && hold.db === root.TM_SaveDB) || !!configuredReadOrigin(applying?.GM,applying?.P);
  }
  async function readVerifiedSuccessor(offer) {
    var hold = successorOffers.get(offer);
    if (!hold) return null;
    var currentRead = function() {
      var applying = root._tmActiveLoadTransaction;
      return supersededWorlds.get(hold.g) === hold && hold.db === root.TM_SaveDB &&
        (supersededRead(hold.g,hold.p) === offer || applying?.GM === hold.g && applying.P === hold.p);
    };
    if (!currentRead()) return null;
    var proof = await hold.db.readCommittedRefereeArchive(hold.identity.sid);
    return currentRead() && compatible(proof,hold.identity) && proof.stamp.turn >= hold.turn ? proof : null;
  }
  async function retireSuperseded(job,db) {
    var txn = job.txn, identity = txn.refereeArchiveIdentity;
    if (!identity || !txn.refereeSaveFence || !txn.offlineRefereePresentation ||
        typeof db.readRefereeArchiveAfterLateCommit !== 'function' ||
        typeof root._tmRetireSupersededRefereeTurn !== 'function') return false;
    var proof = await db.readRefereeArchiveAfterLateCommit(job.id,identity.sid);
    if (!current(job) || db !== root.TM_SaveDB || !compatible(proof,identity) ||
        proof.stamp.turn <= job.turn || proof.writeId === txn.transactionId ||
        !job.gm._endTurnCommitPending) return false;
    if (!db.acknowledgeWriteOutcome(job.id)) return false;
    if (!root._tmRetireSupersededRefereeTurn(txn)) throw new Error('不能解除已过期的原回合');
    job.acknowledged = true;
    txn.saveWriteUnconfirmed = false; job.ctx.meta.saveWriteUnconfirmed = false;
    var hold = {g:job.gm,p:job.p,db:db,identity:identity,turn:proof.stamp.turn,offer:Object.freeze({})};
    supersededWorlds.set(hold.g,hold); successorOffers.set(hold.offer,hold);
    last = {state:'superseded',verifiedSlots:2,newerTurn:proof.stamp.turn};
    if (job.dispose) job.dispose(); active = null;
    try { txn.onRefereeRestore?.('superseded',null); } catch (_) {}
    try { TM.Referee?.Rehearsal?.retire?.(); } catch (_) {}
    return true;
  }
  function retireConfiguredDay(job,db,successor) {
    var txn=job.txn;
    if(!txn.refereeConfiguredClock||!txn.configuredSaveFence||!successor||!current(job)||db!==root.TM_SaveDB||
       !job.gm._endTurnCommitPending||!root._tmEndTurnTransactionCurrent(txn)||
       !db.acknowledgeWriteOutcome(job.id))return false;
    var origin=Object.freeze({sid:job.gm.sid,campaignId:txn.campaignId,turn:job.turn,db,clockSuccessor:successor});
    configuredStaleWorlds.set(job.gm,{p:job.p,origin});
    // Keep the old world's interaction barrier. Only a new verified original
    // primary load can replace it. Do not adopt, refresh, or flush the old result.
    txn.superseded=true;txn.saveWriteUnconfirmed=false;job.ctx.meta.saveWriteUnconfirmed=false;
    root._tmSettlingTurns?.delete(job.gm);
    last={state:'superseded',verifiedSlots:2,newerDay:successor.day};
    if(job.dispose)job.dispose();active=null;
    try{root.toast?.('另一个窗口已封存后继日窗。请启封最新自动封存；不会重办或覆写。');}catch(_){}
    return true;
  }
  async function check() {
    var job = active; if (!job || job.checking) return status();
    if (!current(job)) { if (job.dispose) job.dispose(); active = null; last = { state: 'stale' }; return status(); }
    var media=root.TM?.RefereeRehearsalStorage?.scopedStorage?.()||root.localStorage;
    var db = root.TM_SaveDB, outcome = job.confirmedOutcome || db && db.writeOutcome && db.writeOutcome(job.id);
    if (!outcome || outcome.outcome === 'unconfirmed') return status();
    job.confirmedOutcome = outcome;
    job.checking = true;
    try {
      if (job.pre && (outcome.outcome === 'committed' || outcome.outcome === 'aborted')) {
        // 只写了点击恢复点，尚未开始推演。核实原写入后恢复点击现场，不自动补跑、也不写最终双槽。
        if (outcome.outcome === 'committed') {
          var pre = await db.load('pre_endturn'), click = job.txn.captureSession.preEndturnState;
          if (!current(job) || !pre || !click || !click._preEndturn || click._preEndturn.snapshotId !== job.pre ||
              JSON.stringify(pre.gameState) !== JSON.stringify(click)) throw new Error('恢复点与本次点击不一致');
          var marker = JSON.parse(media.getItem('tm_pre_endturn_mark') || 'null');
          if (marker && marker.snapshotId === job.pre && marker.turn === job.turn) {
            marker.commitState = 'committed'; marker.committedAt = Date.now();
            media.setItem('tm_pre_endturn_mark', JSON.stringify(marker));
          }
        }
        if (!job.acknowledged && !db.acknowledgeWriteOutcome(job.id)) throw new Error('还有其他未确认写入，不能解除保护');
        job.acknowledged = true;
        job.txn.saveWriteUnconfirmed = false;
        retireConfiguredStaleWorld(job.txn,outcome);
        if (!root._tmRollbackEndTurnTransaction(job.txn, new Error('推演前恢复点写入已核对，尚未推演'))) throw new Error('恢复点击现场失败');
        last = { state: 'prepared-only', restored: true, outcome: outcome.outcome };
      } else if (outcome.outcome === 'committed') {
        var payload = job.ctx.meta.canonicalWorldPayload;
        if (!payload || typeof payload.json !== 'string') throw new Error('没有完整待提交状态，不能自动采用磁盘结果');
        var clockSource=null;
        if(job.txn.refereeConfiguredClock){
          var dayProof=await db.readConfiguredClockAfterLateCommit?.(job.id);
          if(!current(job)||db!==root.TM_SaveDB)throw new Error('核对期间世界已改变');
          if(dayProof?.state==='superseded'&&retireConfiguredDay(job,db,dayProof.successor))return status();
          if(dayProof?.state!=='committed'||!dayProof.source||
             !TM.Clock?.matchesInferenceWindow?.(job.gm,job.txn.clockWindow,true,payload.state.GM))
            throw new Error('未核对原日窗双槽或其确定后继，继续保留待核对状态');
          clockSource=dayProof.source;
        }else{
          var slots = await Promise.all(['autosave','slot_0'].map(function(id) { return db.load(id); }));
          if (!current(job)) throw new Error('核对期间世界已改变');
          var sameCommit = slots.every(function(row) { return row && JSON.stringify(row.gameState) === payload.json &&
            (!job.txn.refereeSaveFence || row.refereeWriteId === job.txn.transactionId); });
          if (!sameCommit) {
            if (await retireSuperseded(job,db)) return status();
            throw new Error('双槽内容与本回合完整状态不一致，继续保留待核对状态');
          }
        }
        if (typeof job.ctx.meta.acceptReconciledCommit !== 'function') throw new Error('缺少提交回执接收入口');
        if (!job.acknowledged && !db.acknowledgeWriteOutcome(job.id)) throw new Error('还有其他未确认写入，不能解除保护');
        job.acknowledged = true;
        job.txn.saveWriteUnconfirmed = false; job.ctx.meta.saveWriteUnconfirmed = false;
        await job.ctx.meta.acceptReconciledCommit(clockSource);
        job.ctx.meta.endTurnSavePromise = Promise.resolve(true);
        await root._tmFinalizeEndTurnTransaction(job.ctx, job.txn);
        last = { state: 'committed', verifiedSlots: 2 };
      } else if (outcome.outcome === 'aborted') {
        if (!job.acknowledged && !db.acknowledgeWriteOutcome(job.id)) throw new Error('还有其他未确认写入，不能解除保护');
        job.acknowledged = true;
        job.txn.saveWriteUnconfirmed = false; job.ctx.meta.saveWriteUnconfirmed = false;
        retireConfiguredStaleWorld(job.txn,outcome);
        if (!root._tmRollbackEndTurnTransaction(job.txn, new Error('已确认原写事务中止'))) throw new Error('事务已中止，但恢复原世界失败');
        last = { state: 'aborted', restored: true };
      } else return status();
      if (last.restored) {
        var doc = root.document, button = doc && (doc.getElementById('btn-end') || doc.getElementById('btn-end-turn'));
        if (button) { button.textContent = '\u9759\u5F85\u65F6\u53D8'; button.style.opacity = '1'; }
        if (typeof root._tmRefreshEndTurnButtonState === 'function') root._tmRefreshEndTurnButtonState();
      }
      if (job.dispose) job.dispose(); active = null;
      try {
        if (job.txn.offlineRefereePresentation) {
          // The active preview sheet owns presentation; never fall back to a global toast.
          if (last.restored && typeof job.txn.onRefereeRestore === 'function') {
            // Only an actual late abort of the canonical pair retains the
            // already-confirmed pre-turn recovery point for a fresh review.
            var point = last.state === 'aborted' && !job.pre && !outcome.reason && job.txn.rolledBack ? job.txn.preEndTurnSnapshotId : null;
            job.txn.onRefereeRestore(last.state, point || null);
          }
        } else if (typeof root.toast === 'function') {
          root.toast(last.state === 'committed' ? (job.txn.refereeConfiguredClock?'已核对原日窗双槽，无需重新推演。':'已核对完整双槽，原回合已安全完成，无需重新推演。') : archiveWritesBlocked() ? '此窗没有提交；原双槽已由别窗修改，请先启封最新自动封存。' : job.pre ? '已核对恢复点，尚未推演。可重新发起回合。' : '已确认写事务中止并恢复原世界，可以重试。');
        }
      } catch (_) {}
    } catch (e) {
      if (job.txn.committed) { if (job.dispose) job.dispose(); active = null; last = { state: 'committed-display-pending', verifiedSlots: 2 }; return status(); }
      if (!job.txn.canonicalSaveReceipt && !job.txn.rolledBack) { job.txn.saveWriteUnconfirmed = true; job.ctx.meta.saveWriteUnconfirmed = true; }
      last = { state: 'verification-required', error: String(e.message || e).slice(0, 200) }; }
    finally { job.checking = false; }
    return status();
  }
  function watch(ctx, txn, error) {
    var outcome=txn?.turnStorageFailure, db=root.TM_SaveDB;
    if (!txn || (!ctx && !txn.pendingPreSnapshotId) || outcome?.error!==error || outcome?.receipt?.outcome!=='unconfirmed' ||
        !db?.whenWriteSettled) return false;
    var write=db.writeOutcome?.(outcome.receipt.id), stage=txn.pendingPreSnapshotId?'single-save':'canonical-save';
    if (outcome.receipt.stage!==stage || write?.stage!==stage) return false;
    if (active && active.dispose) active.dispose();
    var job = { ctx: ctx || {meta:{}}, pre: txn.pendingPreSnapshotId, txn: txn, id: outcome.receipt.id, gm: root.GM, p: root.P, generation: root._tmLoadGen || 0, turn: root.GM.turn, world: [root.GM._campaignId, root.GM._timelineId].join('|'), checking: false };
    active = job; last = { state: 'awaiting-terminal-event' };
    job.dispose = root.TM_SaveDB.whenWriteSettled(job.id, function() { check(); });
    return true;
  }
  TM.Endturn.SaveReconcile = { watch: watch, check: check, status: status, supersededRead:supersededRead, archiveWritesBlocked:archiveWritesBlocked, retainConfiguredArchiveConflict:retainConfiguredArchiveConflict, configuredReadOrigin:configuredReadOrigin, readVerifiedSuccessor:readVerifiedSuccessor };
})(typeof window !== 'undefined' ? window : globalThis);
