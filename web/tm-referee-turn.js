// 推3 接线：只存在于一次真实回合事务内的显式试验许可；不在 P、GM、设置或存档里保存。
(function (global) {
  'use strict';
  const TM = global.TM, R = TM.Referee;
  const offers = new WeakMap(), claims = new WeakSet(), controls = new WeakMap(), turns = new WeakMap();
  const auditRollbacks=new WeakSet(), configuredOffers=new WeakMap(), configuredRestorations=new WeakMap();
  const configuredProviderErrors=new WeakMap(), configuredWireProofs=new WeakMap(), clockTurns=new WeakMap(), freshDayOpenings=new WeakMap();
  const supplementEpochs=new WeakMap();
  let configuredWire=null;
  const wireLimits=Object.freeze([8,16,32,64]), defaultWireLimit=32;
  const generation = () => Number(global._tmLoadGen || 0);
  const message = (code, text) => Object.assign(new Error(text), { code });
  const lease = s => global.GM === s.g && global.P === s.p && s.gen === generation() &&
    s.sid === s.g.sid && s.campaign === s.g._campaignId && s.timeline === s.g._timelineId &&
    s.actor === s.g.playerCharacterId;
  const abort = () => message('AI_ABORTED', '裁判试验已取消，未提交本回合');
  function claim(token) {
    const control = offers.get(token);
    offers.delete(token);
    if (!control || !lease(control) || control.g.turn !== control.turn || control.signal && control.signal.aborted)
      throw message('REFEREE_TRIAL_REQUIRED', '裁判试验许可缺失或已失效，不改跑旧推演');
    claims.add(control);
    return control;
  }
  function bind(ctx, control) {
    const txn = ctx && ctx.meta && ctx.meta.transaction;
    if (!claims.delete(control) || !txn || !txn.refereeTrial || control.txn !== txn ||
        txn.gmRef !== control.g || txn.pRef !== control.p || txn.turn !== control.turn || !lease(control))
      throw message('AI_STALE_WORLD', '裁判案单不是本回合事务');
    controls.set(ctx, control);
    if(control.configured)supplementEpochs.set(control.g,Symbol('configured-referee-settlement'));
    if (control.signal) ctx.meta.signal = control.signal;
  }
  function isTrial(ctx) { return controls.has(ctx); }

  const formIds=['edict-pol','edict-mil','edict-dip','edict-eco','edict-oth','xinglu','xinglu-pub','xinglu-prv'];
  const draftPorts=[['_tmNewUiEdictBridge','_savedEdictDrafts'],['_tmNewUiLetterBridge','_savedLetterDrafts'],
    ['_tmNewUiMemorialBridge','_memorialDrafts']];
  function captureDrafts(g) {
    const data={}, fields={};
    // Formal bridge only snapshots editor text here; never sync it into the command executor.
    const formalEditor=global.TMPhase8FormalBridge?.getEdictDraftSnapshot?.();
    for(const [bridge,key] of draftPorts){
      const x=global[bridge];
      const live=x && typeof x.exportForSave==='function' ? x.exportForSave(g) : null;
      if(live!=null || g[key]!=null)data[key]=JSON.parse(JSON.stringify(live==null?g[key]:live));
    }
    for(const id of formIds){
      const el=typeof global._$==='function' && global._$(id);
      if(el&&typeof el.value==='string')fields[id]=el.value;
    }
    if(g._phase8FormalDrafts!=null)data._phase8FormalDrafts=JSON.parse(JSON.stringify(g._phase8FormalDrafts));
    return {data,fields,formalEditor};
  }
  function restoreDraftFields(fields){
    for(const [id,text] of Object.entries(fields||{})){
      const el=typeof global._$==='function'&&global._$(id);
      if(el&&typeof el.value==='string')el.value=text;
    }
  }
  const draftKinds=['order','conduct','letter','reply','activity','other'];
  const legacyOrder=['edict-pol','edict-mil','edict-dip','edict-eco','edict-oth'];
  const legacyConduct=['xinglu','xinglu-pub','xinglu-prv'];
  const formalOrder=['political','military','diplomatic','economic','other'];
  function categories(g,snapshot){
    const found=new Set();
    const present=x=>typeof x==='string'?!!x.trim():x!==null&&typeof x==='object'?Object.values(x).some(present):!!x;
    function mixed(x,orders,conducts){
      if(!present(x))return;
      if(!x||typeof x!=='object'||Array.isArray(x)){found.add('other');return;}
      for(const [k,value] of Object.entries(x))if(present(value))
        found.add(orders.includes(k)?'order':conducts.includes(k)?'conduct':'other');
    }
    const data=snapshot.data,formal=data._phase8FormalDrafts||{};
    mixed(snapshot.fields,legacyOrder,legacyConduct);
    mixed(data._savedEdictDrafts,legacyOrder,legacyConduct);
    mixed(snapshot.formalEditor,formalOrder,['xingluPub']);
    if(present(formal.edictDraft)||present(formal.edictDrafts))found.add('order');
    if(present(formal.playerAction))found.add('conduct');
    if(present(data._savedLetterDrafts)||present(formal.letterDraft))found.add('letter');
    if(present(data._memorialDrafts)||present(formal.memorialReplies))found.add('reply');
    if(present(g._savedTyrantSelected)||global.TyrantActivitySystem?.selectedActivities?.length)found.add('activity');
    return draftKinds.filter(k=>found.has(k));
  }
  function assertNoDrafts(g,includeKinds=false) {
    let kinds;
    try{kinds=categories(g,captureDrafts(g));}
    catch(_){throw message('REFEREE_OPEN_DRAFT','不能核定有无未提交草稿，本次裁判未执行');}
    if(!kinds.length)return;
    const error=message('REFEREE_OPEN_DRAFT','裁判试验不核办未提交诏书、行止、信件或批语；草稿保留');
    if(includeKinds)error.draftKinds=kinds;
    throw error;
  }
  function current(ctx, settling) {
    const s = controls.get(ctx), txn = ctx && ctx.meta && ctx.meta.transaction;
    if (s?.configured?.limitReached) throw message('AI_REFEREE_WIRE_LIMIT','本回合联网裁判已触及确认的发送尝试上限');
    if (s?.configured && !s.configured.current()) throw message('AI_STALE_WORLD','联网裁判的原局、已颁原令或主模型设置已变，不继续发送');
    if (s && (s.signal && s.signal.aborted || s.offline && !s.offline.valid())) throw abort();
    if (!s || !lease(s) || txn !== s.txn || !global._tmEndTurnTransactionCurrent(txn) ||
        !settling && s.g.turn !== s.turn || txn.saveWriteUnconfirmed || txn.canonicalSaveReceipt)
      throw message('AI_STALE_WORLD', '裁判凭据不再属于当前世界、身份或回合');
    const live=R.Pending.playerSeat(s.g);
    if (!live || live.a.id!==s.actor || live.f.id!==s.faction || live.ruler!==s.ruler)
      throw message('AI_STALE_WORLD','裁判办案或成史时的视角身份已改变');
    if(s.configured?.providerError)throw s.configured.providerError;
    return s;
  }
  function configuredProviderStop(error){return configuredProviderErrors.get(error)||null;}
  function rejectedConfiguredProvider(ref,reply,stage){
    const status=reply?.error?.status;
    // Do not infer auth/billing from provider prose, candidate text or a
    // historian's exception. Only the configured transport's exact HTTP result.
    if(!ref.configured||reply?.ok!==false||reply.error?.code!=='http'||![401,402,403,404].includes(status))return null;
    const error=message('REFEREE_PROVIDER_STOP','已确认的模型接入返回不可继续的 HTTP 状态，本回合停止');
    configuredProviderErrors.set(error,Object.freeze({status,stage}));
    ref.configured.providerError=error;
    return error;
  }
  function originalCouncilGate(g,configured=false){
    switch(global.refereeSongCouncilGate?.(g,configured)){
      case 'awaiting-choice':return {ok:false,state:'blocked',originalCouncil:'awaiting-choice',
        reason:'原议已到。请先在「政」亲选应对；裁判不能代选。'};
      case 'unverified':return {ok:false,state:'blocked',originalCouncil:'unverified',
        reason:'原议或本人签据对不上，本回合不能略过。请核对原卷。'};
      default:return null;
    }
  }
  function configuredMemorialPending(g,turn){
    return global._memNativeVerdictPending?.(g,turn)===true;
  }
  function pendingMeetingChoice(){
    return TM.NPC?.Meetings?.pendingPlayerChoice?.() || null;
  }
  function readiness(g,p,offline,signal,configured=false,clockWindow=null){
    const existing = global.endTurn;
    if (!g || g.running !== true || !p || !offline && !String(p.ai?.key || '').trim() ||
        !TM.Endturn?.ModeContract || TM.Endturn.ModeContract.selectedMode(p) !== 'llm')
      return {ok:false,state:'blocked',reason:'裁判试验须在正常传统回合单独发起；在线调用须配置 AI。'};
    if ((!clockWindow && g.clock && g.clock.enabled !== false) || g.busy || g._endTurnBusy || g._endTurnCommitPending || existing?._preSubmitInFlight ||
        g._pendingShijiModal && g._pendingShijiModal.courtDone === false ||
        TM.TurnRecorder?.active() || TM.TurnRecorder?.replayReport() ||
        signal && (signal.aborted || typeof signal.addEventListener !== 'function'))
      return {ok:false,state:'blocked',reason:'该世界已有日钟、推演、后朝或无效取消信号，未发问'};
    const council=(offline||configured)&&originalCouncilGate(g,configured);
    if(council)return council;
    if((offline||configured)&&pendingMeetingChoice())
      return {ok:false,state:'blocked',reason:'现场交流仍在等你作答，推演尚未开始。',meetingChoice:configured};
    const choice=configured?global._memCurrentConfiguredVerdict?.(g,g.turn,!!clockWindow):null;
    const verdict=choice&&(!clockWindow||global._memConfiguredDayVerdictAllowed?.(g,g.turn,choice,false))?choice:null;
    if(configured&&configuredMemorialPending(g,g.turn)&&!verdict)
      return {ok:false,state:'blocked',reason:'原有批件还有待提交的后果，联网裁判不会代办。可回案前另选普通推演。'};
    try {
      assertNoDrafts(g,offline===true);
      if(offline){
        global.TM_SaveDB?.assertWritable();
      }
    }catch(e){
      const result={ok:false,state:'blocked',reason:offline&&e.code!=='REFEREE_OPEN_DRAFT'?'此窗口的存档架暂不可写。':e.message};
      // The category list belongs only to the live isolated viewpoint and is never an execution input.
      if(offline===true&&e.draftKinds&&R.Rehearsal?.ownsView?.(g,p)===true)result.draftKinds=e.draftKinds;
      return result;
    }
    const live = R.Pending.playerSeat(g);
    if (!live) return {ok:false,state:'blocked',reason:'裁判尚不能核定当前在局角色'};
    return {ok:true,localRejection:!!verdict};
  }
  function configuredMode(g,p) {
    if(g?.running!==true||TM.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||
       TM.Endturn?.ModeContract?.selectedMode(p)!=='llm')return null;
    if(g._tmTurnTiming==='traditional'&&g.clock?.enabled===false)return 'traditional';
    // Native NewUI defaults to the day clock and only stamps traditional starts.
    if((g._tmTurnTiming===undefined||g._tmTurnTiming==='daily')&&g.clock?.enabled===true)return 'daily';
    return null;
  }
  function configuredClockClear(g,turn,selectedReview,win,originalPaper,verdict) {
    // The narrow daily lane cannot silently consume one of the clock's real
    // pending reviews/marches or run old writers. Each optional writer has a separate guard.
    const nonempty=x=>x!=null&&(!Array.isArray(x)||x.length!==0);
    const blocked=(x,test)=>x!=null&&(!Array.isArray(x)||x.some(test));
    const due=r=>!r||!Number.isSafeInteger(r.turn)||r.turn<=turn;
    const pending=TM.Timeline?.blocksConfiguredDayReview?.(g,selectedReview,win)??nonempty(g.timeline?.pendingReview);
    return !pending&&!nonempty(g._clockMarchEvents)&&
      !blocked(g.edicts,r=>(!r||r.status==='promulgated')&&due(r)&&
        (!originalPaper||r?.id!==originalPaper.edict)&&!TM.BuildingOrders?.retiredOriginalPaper?.(g,r)&&!TM.TaxPolicy?.retiredOriginalPaper?.(g,r)&&!R.SpringMarket?.retiredMarketPaper?.(g,r)&&
        !R.Civic?.examPlaces?.retiredDayPaper?.(g,r)&&!R.ReliefGrant?.retired?.(g,r)&&!global._offRetiredDayCivilAppointment?.(g,r))&&
      !blocked(g._edictTracker,r=>(!r||r.status==='pending')&&due(r)&&
        !(originalPaper?.quota&&r?.id===originalPaper.edict||originalPaper?.appointment&&r?.id===originalPaper.tracker))&&
      !blocked(g._npcActionState?.politicalPending,r=>!r||
        (!['completed','referee_held','referee_cancelled','cancelled','evaluated'].includes(r.status)&&
        (!Number.isSafeInteger(r.readyTurn)||r.readyTurn<=turn)))&&
      (verdict||!configuredMemorialPending(g,turn))&&!pendingMeetingChoice()&&!originalCouncilGate(g,true)&&
      R.Intake?.dayHasSignals?.(g,selectedReview?.id,originalPaper?.quota?originalPaper.edict:originalPaper?.appointment?originalPaper.tracker:null)===false;
  }
  function configuredDayProjects(g) {
    return R.ProjectProgress?.trialOffers?.(g)||[];
  }
  function dayProjectMatches(g,chosen,phase) {
    const offers=configuredDayProjects(g);
    if(!chosen)return phase.rollRead?offers.length===1&&offers[0].proof===phase.rollRead.proof&&
      JSON.stringify(g._refereeDayProjectReceipt??null)===phase.originalSeal:offers.length===0;
    if(!phase.projectProof)return offers.length===1&&offers[0].proof===chosen.proof&&
      JSON.stringify(g._refereeDayProjectReceipt??null)===phase.originalSeal;
    return offers.length===0&&R.ProjectProgress.trialRetained(g,phase.projectProof)&&
      JSON.stringify(g._refereeDayProjectReceipt??null)===(phase.seal?JSON.stringify(phase.seal):phase.originalSeal);
  }
  function configuredPublicPapers(g,turn){
    const entries=Array.isArray(g.edicts)?g.edicts:[];
    return entries.filter(e=>e?.turn===turn&&e.status==='promulgated'&&publicStateRow(e)&&!TM.BuildingOrders?.retiredOriginalPaper?.(g,e)&&!TM.TaxPolicy?.retiredOriginalPaper?.(g,e)&&!R.SpringMarket?.retiredMarketPaper?.(g,e)&&!R.Civic?.examPlaces?.retiredDayPaper?.(g,e)&&!R.ReliefGrant?.retired?.(g,e)&&!global._offRetiredDayCivilAppointment?.(g,e));
  }
  function configuredOrderAnchor(g,turn,papers=configuredPublicPapers(g,turn)){
    const notes=Array.isArray(g.qijuHistory)?g.qijuHistory:[];
    return JSON.stringify(papers.map(e=>[e,notes.filter(row=>row?._edictRef===e.id)]));
  }
  function constructedFreshDay(g,p,request) {
    // Only the active ordinary title constructor has this exact start lease;
    // do not initialize, change settings, or save anything here.
    const db=global.TM_SaveDB,day=g?._tmTime?.currentDay??g?.currentDay;
    if(!Number.isSafeInteger(request)||request<1||global._tmStartRequestEpoch!==request||
       global.GM!==g||global.P!==p||g?.running!==true||g._isFreshNewGame!==true||g.turn!==1||day!==0||
       !g.playerCharacterId||!g._campaignId||!g._timelineId||(g.clock?.monthlySeq??0)!==0||(g.clock?.inferenceSeq??0)!==0||
       (g._tmTurnTiming!==undefined&&g._tmTurnTiming!=='daily')||TM.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||
       typeof db?.captureFreshConfiguredClockShelf!=='function'||freshDayOpenings.has(g))return;
    const opening={g,p,db,request,gen:generation(),sid:g.sid,campaign:g._campaignId,timeline:g._timelineId,
      actor:g.playerCharacterId,pending:true,shelf:null};
    freshDayOpenings.set(g,opening);
    Promise.resolve().then(()=>db.captureFreshConfiguredClockShelf(opening.campaign,opening.timeline)).then(token=>{
      if(freshDayOpening(g,p)===opening&&g.turn===1&&(g.clock?.monthlySeq??0)===0&&(g.clock?.inferenceSeq??0)===0)opening.shelf=token;
    }).catch(()=>{}).finally(()=>{opening.pending=false;});
  }
  function freshDayOpening(g,p,win,rolled) {
    const proof=freshDayOpenings.get(g);
    const first=!win||win.fromDay===0&&win.inferenceSeq===0&&
      (win.turn===1&&win.monthlySeq===0&&win.lastMonthlyDay===0||rolled?.previousTurn===1&&rolled.previousDay===0&&rolled.previousMonth===0);
    return proof&&proof.p===p&&proof.db===global.TM_SaveDB&&proof.request===global._tmStartRequestEpoch&&lease(proof)&&first?
      proof:null;
  }
  function configuredRequest(inView) {
    const g=global.GM,p=global.P,denied=reason=>({ready:false,reason});
    if(TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.())
      return denied('此窗的旧卷只可核读。请先启封最新自动封存，再发起推演。');
    const mode=configuredMode(g,p);
    if(!mode)
      return denied('联网裁判须从普通 LLM 推演设置发起。不会替你关日钟或换推演方式。');
    if(typeof inView!=='function'||inView()!==true)
      return denied('须回自己的案前确认。');
    const clockWindow=mode==='daily'?TM.Clock?.captureInferenceWindow?.(g):null;
    if(mode==='daily'&&(!clockWindow||!(clockWindow.elapsedDays>0)))
      return denied('日窗试办须先暂停日钟并走过尚未核阅的新日数；不会替你走日或改时序。');
    const conversation=TM.AIConversation;
    const bound=conversation?.call===global.callAIConversation&&conversation?.bindPrimary?.();
    if(!bound)return {...denied('未能核验本机的主模型地址、密钥和模型名，或本机网页中转。请在典章重新保存完整设置。'),deviceSetup:true};
    const ready=readiness(g,p,false,null,true,clockWindow);
    if(!ready.ok)return {...denied(ready.reason),originalCouncil:ready.originalCouncil,meetingChoice:ready.meetingChoice===true};
    const seat=R.Pending.playerSeat(g),turn=g.turn,token={};
    if(!seat)return denied('裁判尚不能核定当前在局角色。');
    const isDueSong=clockWindow&&turn===3&&g.sid==='sc-jianyan1-1127-shaosong'&&clockWindow.fromDay<60&&
      [g.triggeredHistoryEvents?.rh_che_jia_nanxing?.refereeCouncilMode,
       g.triggeredHistoryEvents?.rh_che_jia_nanxing?.refereeCouncil?.mode].includes('configured-day');
    const daySong=isDueSong?global.refereeSongDailyProof?.(g):null;
    if(isDueSong&&!daySong)return denied('绍宋原议签据或即时实账已变，请核对原卷。');
    const verdict=ready.localRejection?global._memCurrentConfiguredVerdict?.(g,turn,!!clockWindow):null,choice={applied:false};
    if(ready.localRejection&&!verdict)return denied('待提交的本地奏疏原件已变。');
    const timeline=TM.Timeline;
    const dayReview=clockWindow&&timeline?.configuredDayReview?.(g,clockWindow);
    const granary=clockWindow&&TM.BuildingOrders?.granaryDeferralOffer?.(g);
    const landRelief=clockWindow&&TM.TaxPolicy?.landReliefOffer?.(g),springMarket=clockWindow&&R.SpringMarket?.marketOffer?.(g);
    const dayQuota=clockWindow&&R.Civic?.examPlaces?.dayOffer?.(g);
    const dayRelief=clockWindow&&R.ReliefGrant?.offer?.(g);
    const dayOffice=clockWindow&&global._offDayCivilAppointmentOffer?.(g);
    const granaryStart=clockWindow&&TM.BuildingOrders?.granaryStartOffer?.(g);
    const originalPapers=[granary,landRelief,springMarket,dayQuota,dayRelief,dayOffice,granaryStart].filter(Boolean),originalPaper=originalPapers[0];
    if(clockWindow&&!configuredClockClear(g,turn,dayReview,clockWindow,originalPaper,verdict))
      return denied('本日窗有原政务、待回案或其他不在试办范围的材料。请保留原件，回案前选择普通推演。');
    const sameMonth=clockWindow&&global.SaveManager?.configuredPhysicalParent?.(g)?.token;
    const rollover=clockWindow&&!sameMonth?TM.Clock?.captureConfiguredRollover?.(g,clockWindow):null;
    const rolled=rollover?TM.Clock.configuredRolloverBasis(g,clockWindow,rollover):null;
    const physical=sameMonth||rolled&&global.SaveManager?.configuredPhysicalParent?.(g,clockWindow,rollover)?.token;
    const projects=clockWindow?configuredDayProjects(g):[];
    // One human rejection has no modeled action. The independent public
    // tax paper uses the regional tax writer; do not generalize this to
    // other original papers, court referrals, or an extra modeled writer.
    const localRejectionWithTax=verdict?.kind!=='opening-court'&&verdict?.paper?.status==='rejected'&&
      originalPapers.length===1&&originalPaper===landRelief&&landRelief.edict!==verdict.paper.id;
    if(clockWindow&&verdict&&(rolled||clockWindow.fromDay<clockWindow.lastMonthlyDay||dayReview||
       originalPaper&&!localRejectionWithTax||projects.length))
      return denied(verdict.kind==='opening-court'?'本人已发交廷议的原奏仍须同月单独封存；有其他同窗事项请走普通推演。':
        '本人已驳本地原奏只接同月单一原批，可同封另经核对的田赋原旨；其他同窗事项请走普通推演。');
    if(originalPaper&&(originalPapers.length!==1||rolled||clockWindow.fromDay<clockWindow.lastMonthlyDay||dayReview||projects.length))
      return denied('本日窗另有月结、原提醒或项目，原旨只接这一项核办。请选择普通推演。');
    const dayProject=projects.length===1&&['学堂','商队'].includes(projects[0].type)&&!rolled&&
      clockWindow.fromDay>=clockWindow.lastMonthlyDay?Object.freeze(projects[0]):null;
    if(dayReview&&(rolled||clockWindow.fromDay<clockWindow.lastMonthlyDay||dayProject?.type==='商队'))
      return denied('到期原提醒只在同月核阅，可与一项原在办学堂同封；同窗另有月结或商队时，请回案前选择普通推演。');
    const priorProject=g._refereeDayProjectReceipt;
    const rollRead=rolled&&physical&&projects.length===1&&projects[0].type==='学堂'&&
      priorProject?.schema===1&&priorProject.project===projects[0].id&&priorProject.actor===seat.a.id&&
      priorProject.side===seat.f.id&&priorProject.campaign===g._campaignId&&
      priorProject.turn===rolled.previousTurn&&priorProject.toDay===rolled.fromDay&&
      priorProject.inferenceSeq===rolled.sequence?Object.freeze(projects[0]):null;
    if(projects.length&&!dayProject&&!rollRead)return denied('此日窗不是同月一项可核的本方在办学堂或商队，也无原月结可核读的上期项目；请保留原项目，回案前选择普通推演。');
    const reliefArrival=rolled&&physical&&!rollRead&&!projects.length&&!dayReview&&!originalPaper?
      R.ReliefGrant?.arrivalPreview?.(g,rolled):null;
    const granaryCompletion=rolled&&physical&&!rollRead&&!projects.length&&!dayReview&&!originalPaper?
      TM.BuildingOrders?.granaryCompletionPreview?.(g,rolled):null;
    const nativeSalary=rolled&&physical?R.PublicHistory.nativeSalaryOffer(g,rolled):null;
    const nativeCentral=rolled&&physical?R.PublicHistory.nativeCentralOffer(g,rolled):null;
    const nativeMint=rolled&&physical?R.PublicHistory.nativeMintOffer?.(g,rolled):null;
    const opening=clockWindow&&!physical?freshDayOpening(g,p,clockWindow,rolled):null;
    if(clockWindow&&!opening?.shelf&&!physical)
      return denied(opening?.pending?'正在核对新局原档架，请稍后重开确认。':
        '日窗试办须有核实为空的原新局档架、同月已核的原双槽，或刚自然月结的原前身。不会替换现有主槽、镜槽或恢复点。');
    const papers=configuredPublicPapers(g,turn);
    const order=papers.length===1&&seat.ruler?R.Civic?.examPlaces?.configuredPaper?.(g,papers[0].id):null;
    if(papers.length&&!order&&(!originalPaper||papers.length!==1||papers[0].id!==originalPaper.edict))
      return denied('本期有已颁公开原令不在联网试办的核办范围。可回案前另选普通推演；不会跳过原令，也不会替你切换。');
    const anchor=configuredOrderAnchor(g,turn,papers);
    const raw={g,p,gen:generation(),sid:g.sid,campaign:g._campaignId,timeline:g._timelineId,actor:seat.a.id,
      faction:seat.f.id,ruler:seat.ruler};
    // The consumed paper remains in the filing ledger, but the generic list
    // must no longer classify it as outstanding after its actual receipt.
    const sameOrder=()=>configuredOrderAnchor(g,turn,originalPaper?(Array.isArray(g.edicts)?g.edicts.filter(e=>e?.id===originalPaper.edict):[]):undefined)===anchor;
    const clockPhase={staged:false,projectProof:null,seal:null,rollRead,originalSeal:JSON.stringify(g._refereeDayProjectReceipt??null)};
    const sameReview=()=>{
      if(!dayReview)return true;
      if(clockPhase.reviewStamp)return timeline.configuredDayReviewRetained(g,dayReview,clockPhase.reviewStamp);
      const live=timeline.configuredDayReview(g,clockWindow,dayReview.id);
      return live?.proof===dayReview.proof&&live.pending===dayReview.pending;
    };
    const sameGranary=()=>!granary||(clockPhase.granaryReceipt?
      TM.BuildingOrders.granaryDeferralRetained(g,granary,clockPhase.granaryReceipt):
      TM.BuildingOrders.granaryDeferralOffer(g)?.proof===granary.proof);
    const sameLandRelief=()=>{
      if(!landRelief)return true;
      if(clockPhase.landTaxReceipt)return TM.TaxPolicy.landReliefRetained(g,landRelief,clockPhase.landTaxReceipt);
      const fresh=TM.TaxPolicy.landReliefOffer(g);
      return fresh?.proof===landRelief.proof&&fresh.plan===landRelief.plan;
    };
    const sameSpringMarket=()=>{
      if(!springMarket)return true;
      if(clockPhase.marketReceipt)return R.SpringMarket.marketRetained(g,springMarket,clockPhase.marketReceipt);
      const fresh=R.SpringMarket.marketOffer(g);
      return fresh?.proof===springMarket.proof&&fresh.ledger===springMarket.ledger;
    };
    const sameDayQuota=()=>!dayQuota||(clockPhase.quotaProof?
      R.Civic.examPlaces.dayRetained(g,clockPhase.quotaProof):R.Civic.examPlaces.dayOffer(g)?.proof===dayQuota.proof);
    const sameDayRelief=()=>!dayRelief||(clockPhase.reliefProof?
      R.ReliefGrant.retained(g,clockPhase.reliefProof):JSON.stringify(R.ReliefGrant.offer(g))===JSON.stringify(dayRelief));
    const sameGranaryStart=()=>!granaryStart||(clockPhase.granaryStartProof?
      TM.BuildingOrders.granaryStartRetained(g,granaryStart,clockPhase.granaryStartProof):
      JSON.stringify(TM.BuildingOrders.granaryStartOffer(g))===JSON.stringify(granaryStart));
    const sameDayOffice=()=>!dayOffice||(clockPhase.officeProof?
      global._offDayCivilAppointmentRetained?.(g,dayOffice,clockPhase.officeProof)===true:
      JSON.stringify(global._offDayCivilAppointmentOffer?.(g))===JSON.stringify(dayOffice));
    const sameDayVerdict=()=>!verdict||global._memConfiguredDayVerdictAllowed?.(g,turn,verdict,choice.applied)===true;
    const current=()=>lease(raw)&&inView()===true&&configuredMode(g,p)===mode&&conversation===TM.AIConversation&&
      conversation.call===global.callAIConversation&&bound.current()&&sameOrder()&&(clockWindow
        ?TM.Clock?.matchesInferenceWindow?.(g,clockWindow,clockPhase.staged)===true&&
          (!rollover||TM.Clock.configuredRolloverBasis(g,clockWindow,rollover,clockPhase.staged)===rolled)&&sameReview()&&sameGranary()&&sameLandRelief()&&sameSpringMarket()&&sameDayQuota()&&sameDayRelief()&&sameDayOffice()&&sameGranaryStart()&&sameDayVerdict()&&configuredClockClear(g,turn,clockPhase.reviewStamp?null:dayReview,clockWindow,originalPaper,verdict)&&dayProjectMatches(g,dayProject,clockPhase)
        :(verdict?global._memLocalRejectionRetained?.(g,turn,verdict,choice.applied)===true:!configuredMemorialPending(g,turn))&&
          (g.turn!==turn||!pendingMeetingChoice()));
    const mayRegisterMeasure=!!clockWindow&&!rolled&&!verdict&&!daySong&&!dayReview&&!originalPaper&&!projects.length&&
      R.WorldMeasures?.open?.(g)===true;
    const mayGrantGameAppointment=mayRegisterMeasure&&raw.ruler===true&&!!R.GameAuthority?.possible(g,raw.faction);
    const mayJudgeQuota=!!dayQuota&&!rolled&&!verdict&&!dayReview&&!daySong&&!projects.length;
    configuredOffers.set(token,{current,inView,turn,raw,mayRegisterMeasure,mayGrantGameAppointment,mayJudgeQuota,relay:bound.relay,permits:bound.permits,order,paper:papers[0]?.id,verdict,choice,clockWindow,clockPhase,opening,rollover,rolled,dayProject,dayReview,granary,landRelief,springMarket,dayQuota,dayRelief,dayOffice,granaryStart,reliefArrival,granaryCompletion,nativeSalary,nativeCentral,nativeMint,daySong});
    const daySpan=clockWindow?Object.freeze({from:clockWindow.fromDay,to:clockWindow.toDay}):null;
    return {ready:true,token,primaryOrigin:bound.primaryOrigin,relayOrigin:bound.relayOrigin,wireLimits,defaultWireLimit,order,daySpan,mayRegisterMeasure,mayGrantGameAppointment,mayJudgeQuota,dayProject:dayProject?{name:dayProject.name,type:dayProject.type}:null,dayCarryOnly:!!rollRead,
      dayReview:dayReview?{title:dayReview.title,day:dayReview.day,resolvedDay:dayReview.resolvedDay}:null,dayGranary:granary?{region:granary.region}:null,dayLandRelief:landRelief?{region:landRelief.region,day:landRelief.day,end:landRelief.end}:null,
      daySpringMarket:springMarket?{region:springMarket.region,day:springMarket.day,end:springMarket.end}:null,
      dayRelief:dayRelief?{region:dayRelief.name,amount:dayRelief.amount}:null,dayReliefArrival:!!reliefArrival,dayGranaryCompletion:!!granaryCompletion,dayOffice:dayOffice?{person:dayOffice.person,role:dayOffice.role,arrivedDay:dayOffice.arrivedDay,destination:dayOffice.destination}:null,
      dayGranaryStart:granaryStart?{region:granaryStart.region,cost:granaryStart.cost,duration:granaryStart.duration}:null,
      localRejection:!!verdict&&verdict.kind!=='opening-court',openingCourt:verdict?.kind==='opening-court'};
  }
  function configuredStart(token,options) {
    const selected=configuredOffers.get(token);
    configuredOffers.delete(token);
    if(configuredWire||!selected||!wireLimits.includes(options?.wireLimit)||!selected.current()||selected.raw.g.turn!==selected.turn)
      return {ok:false,state:'blocked'};
    const seat=R.Pending.playerSeat(selected.raw.g);
    if(!seat||seat.f.id!==selected.raw.faction||seat.ruler!==selected.raw.ruler||originalCouncilGate(selected.raw.g,true))
      return {ok:false,state:'blocked'};
    if(selected.order){
      const live=R.Civic?.examPlaces?.configuredPaper?.(selected.raw.g,selected.paper);
      if(!live||live.before!==selected.order.before||live.after!==selected.order.after)return {ok:false,state:'blocked'};
    }
    if(options.worldMeasures===true&&!selected.mayRegisterMeasure||
       options.gameAppointment===true&&(!selected.mayGrantGameAppointment||options.worldMeasures===true)||
       options.quotaJudgement===true&&!selected.mayJudgeQuota)return {ok:false,state:'blocked'};
    selected.worldMeasures=options.worldMeasures===true;
    selected.gameAppointment=options.gameAppointment===true;
    selected.quotaJudgement=options.quotaJudgement===true;
    selected.wireLimit=options.wireLimit;selected.wireAttempts=0;selected.limitReached=false;
    configuredWire=selected;
    return (async()=>{
      const {g,campaign,timeline}=selected.raw;
      try{
        // A legacy supplement queued before consent cannot send a retry or
        // replace the original docket during (or after restoring) this turn.
        global._memStopLegacyGeneration?.(g);
        global._ltStopLegacyReplyGeneration?.(g);
        global.CharArcs?.suspendForReferee?.(g);
        const parent=global.SaveManager?.configuredPhysicalParent?.(g,selected.clockWindow,selected.rollover);
        const opening=selected.opening;
        if(opening&&(parent?.token||freshDayOpening(g,selected.raw.p,selected.clockWindow,selected.rolled)!==opening))
          return {ok:false,state:'blocked',archiveUnavailable:true};
        selected.archiveFence=await global.TM_SaveDB?.captureConfiguredTurnFence?.({
          campaignId:campaign,timelineId:timeline,turn:selected.turn,archiveParent:parent?.timeline,archiveSource:parent?.token,
          ...(selected.clockWindow?{clockWindow:selected.clockWindow}:{}),
          ...(selected.rollover?{clockRollover:selected.rollover}:{}),
          ...(opening?{openingSource:opening.shelf}:{})
        });
      }catch(_){}
      if(!selected.current()||g.turn!==selected.turn||options.signal?.aborted)return {ok:false,state:'blocked'};
      if(!selected.archiveFence)return {ok:false,state:'blocked',archiveUnavailable:true};
      if(selected.clockPhase.rollRead){
        const prior=global.TM_SaveDB?.configuredDayProjectMemory?.(selected.archiveFence);
        if(!prior?.rollover||prior.memo.project!==selected.clockPhase.rollRead.id||!R.ProjectProgress.dayMemory(g,prior))
          return {ok:false,state:'blocked',archiveUnavailable:true};
      }
      return start(options,null,selected);
    })().finally(()=>{
      if(configuredWire===selected)configuredWire=null;
    });
  }
  const supplementEpoch=g=>supplementEpochs.get(g);
  function configuredLocalSupplements(g){
    const raw=configuredWire?.raw;
    // Only the active configured transaction's own world. Stay on the
    // local lanes through rollback; never awaken a legacy route on stale consent.
    return !!raw&&raw.g===g&&g===global.GM&&raw.p===global.P;
  }
  function configuredHistorySettlement(g,p){
    const own=configuredWire,txn=global._tmSettlingTurns?.get(g);
    return own?.archiveFence&&own.raw.g===g&&own.raw.p===p&&g===global.GM&&p===global.P&&
      txn?.configuredSaveFence===own.archiveFence&&g.turn===own.turn+1&&
      global._tmEndTurnTransactionCurrent(txn)?txn:null;
  }
  function configuredTransportRoute(){
    const own=configuredWire;
    return own?{relay:own.relay,beforeSend(resource,headers,proof){
      if(configuredWire!==own||!own.current()||!own.permits(resource,headers))
        throw message('AI_STALE_WORLD','联网裁判的原局、已颁原令或已确认主模型传输不符，不继续发送');
      if(configuredWireProofs.get(proof)!==own)
        throw message('AI_STALE_WORLD','该发送不属本回合确认的裁判请求');
      if(own.wireAttempts>=own.wireLimit){
        own.limitReached=true;
        throw message('AI_REFEREE_WIRE_LIMIT','本回合联网裁判已触及确认的发送尝试上限');
      }
      own.wireAttempts++;
    }}:null;
  }
  // Only the private transaction that restored this exact view can supply this
  // one-use presentation receipt. It cannot authorize a request or a retry.
  function configuredRestored(s,txn,marker){
    if(!s.configured||!marker||!txn.rolledBack||txn.gmRef!==s.g||txn.pRef!==s.p||
       txn.loadGen!==s.gen||txn.turn!==s.turn||generation()!==s.gen+1||
       global.GM!==s.g||global.P!==s.p||s.g.sid!==s.sid||
       s.g._campaignId!==s.campaign||s.g._timelineId!==s.timeline||
       s.g.turn!==s.turn||s.g.playerCharacterId!==s.actor||
       s.g._lastEndTurnRollback!==marker||marker.turn!==s.turn||s.configured.inView()!==true)
      return false;
    const original=R.Pending.playerSeat(s.g);
    return !!original&&original.a.id===s.actor&&original.f.id===s.faction&&original.ruler===s.ruler;
  }
  function takeConfiguredRestoration(result){
    const proof=configuredRestorations.get(result);
    configuredRestorations.delete(result);
    return !!proof&&configuredRestored(proof.s,proof.txn,proof.marker);
  }
  // Isolated test calls still use the existing configured entry; the explicit
  // offline port never looks up a credential or uses callAIConversation.
  function rollbackCause(error,storage) {
    if(storage?.outcome==='aborted')return storage.reason==='referee-archive-advanced'?'archive-advanced':
      storage.reason==='referee-write-lease'?'original-changed':'storage-aborted';
    if(auditRollbacks.has(error))return 'audit-incomplete';
    switch(error?.code){
      case 'AI_STALE_WORLD':
      case 'REFEREE_SOURCE_CHANGED':
      case 'REFEREE_REVIEW_INVALID':
      case 'REFEREE_ORIGINAL_COUNCIL':return 'original-changed';
      case 'REFEREE_INCOMPLETE':return 'case-incomplete';
      case 'REFEREE_STORY_UNVERIFIED':
      case 'REFEREE_STORY_LIMIT':return 'annal-unverified';
      case 'REFEREE_OPEN_DRAFT':return 'draft-changed';
      default:return null;
    }
  }
  async function start(options,offline,configured) {
    options = options || {};
    const g = global.GM, p = global.P, signal = options.signal;
    const ready=readiness(g,p,!!offline,signal,!!configured,configured?.clockWindow);
    if(!ready.ok)return ready;
    const live=R.Pending.playerSeat(g);
    const s = { g, p, signal, offline, configured, gen:generation(), sid:g.sid, campaign:g._campaignId, timeline:g._timelineId,
      actor:live.a.id, faction:live.f.id, ruler:live.ruler, turn:g.turn }, token = {};
    offers.set(token, s);
    try {
      await global._endTurnInternal({refereeTrial:token,clockDriven:!!configured?.clockWindow,
        onCommitted:offline?.committed || (configured && options.onCommitted)});
    } finally { offers.delete(token); }
    const txn = s.txn;
    const wire=configured?{wireAttempts:configured.wireAttempts,wireLimit:configured.wireLimit,
      wireLimitReached:configured.limitReached}:null;
    if (txn && txn.committed) return {ok:true, state:'committed', turn:s.turn,...wire,
      ...(configured?.annalReceiptOnly||configured?.clockPhase?.annalReceiptOnly?{annalReceiptOnly:true}:{}),
      ...(configured?.clockPhase?.annalUnavailable?{annalUnavailable:true}:{}),
      ...(configured?.clockPhase?.closeoutReceiptOnly?{closeoutReceiptOnly:true}:{}),
      ...(configured?.clockPhase?.monthHistoryWithheld?{monthHistoryWithheld:true}:{}),
      ...(configured?.clockPhase?.worldMeasureWritten?{worldMeasureWritten:true,worldMeasureRevised:configured.clockPhase.worldMeasureOperation==='revised',
        worldMeasureOperation:configured.clockPhase.worldMeasureOperation}:{}),
      ...(configured?.clockPhase?.gameAppointmentGranted?{gameAppointmentGranted:true,gameAppointmentOverrode:configured.clockPhase.gameAppointmentOverrode===true}:{}),
      ...(configured?.clockPhase?.nativeStateBoard?{nativeStateBoard:configured.clockPhase.nativeStateBoard}:{}),
      ...(configured?.clockPhase?.openReliefThread?{openReliefThread:configured.clockPhase.openReliefThread}:{}),
      ...(configured?.clockPhase?.quotaJudgement?{quotaJudgement:true}:{})};
    if (txn && txn.superseded) return {ok:false, state:'superseded', turn:s.turn};
    if (txn && txn.saveWriteUnconfirmed) return {ok:false, state:'unconfirmed', turn:s.turn,...wire};
    // 原恢复已复原两份对象并提升加载代次。明确回滚优先于过期的执行租约。
    if (txn && txn.rolledBack) {
      const result={ok:false, state:'rolled-back', turn:s.turn,...wire,
        ...(configured&&txn.configuredProviderStop?{providerStop:txn.configuredProviderStop}:{}),
        ...(configured&&['configured-archive-advanced','configured-recovery-advanced'].includes(txn.turnStorageFailure?.receipt?.reason)?{archiveAdvanced:true}:{}),
        ...(offline&&signal?.aborted&&txn.offlineRefereeStopped===true?{
          cancelled:true,rollbackPoint:txn.preEndTurnSnapshotId
        }:{}),
        ...(offline&&txn.offlineRefereeRollbackCause?{rollbackCause:txn.offlineRefereeRollbackCause}:{}),
        ...(offline&&txn.offlineRefereeAbortedPoint?{diskRecheckPoint:txn.offlineRefereeAbortedPoint}:{}),
        ...(offline&&txn.offlineRefereeRollbackCause==='audit-incomplete'&&txn.preEndTurnSnapshotId?
          {auditRecheckPoint:txn.preEndTurnSnapshotId}:{})};
      const marker=s.g._lastEndTurnRollback;
      if(configuredRestored(s,txn,marker)){
        if(configured?.opening&&freshDayOpenings.get(s.g)===configured.opening)
          configured.opening.gen=generation(); // preserve only this positively restored original launch
        configuredRestorations.set(result,{s,txn,marker});
      }
      return result;
    }
    if (!lease(s)) return {ok:false, state:'world-changed', turn:s.turn};
    return {ok:false, state:'blocked', turn:s.turn};
  }


  async function configuredCall(ref,conv,opts,beforeWire) {
    // Caller-owned proof is consumed only by the exact bound transport. No
    // second model, save-supplied endpoint or unsanctioned legacy helper.
    const proof=ref.configured?Object.freeze({}):null;
    if(proof)configuredWireProofs.set(proof,ref.configured);
    try{return await global.callAIConversation(conv,{...opts,_beforeWire:beforeWire,_refereeWireProof:proof});}
    finally{if(proof)configuredWireProofs.delete(proof);}
  }
  function neutralRecapAnswer(reply,faceIds,account){
    if(!reply?.ok||!reply.assistant)return reply;
    // This route has only the fixed five read closures. Keep the model's
    // actual choices among those tools and its stop/refusal; do not replay
    // raw prose, reasoning or arbitrary fields that could echo the recap.
    const toolCalls=(reply.assistant.toolCalls||[]).map((call,i)=>{
      const a=call.input,id='toolu_tm_day_note_'+i;
      return !call.invalid&&call.name==='closeMatter'&&faceIds.has(a?.matter)&&a.account===account&&
        Object.keys(a).length===2?{id,name:'closeMatter',input:{matter:a.matter,account}}:
        {id,name:'closeMatter',input:{},invalid:'bad-input'};
    });
    return {...reply,assistant:{role:'assistant',text:'',toolCalls,_neutralCivilPrelude:true},toolCalls,text:'',thinking:'',
      protocolError:reply.protocolError?'首轮工具格式未能识别。':null};
  }
  function withoutCivilPrelude(conv,docket){
    const i=conv.messages.findIndex(row=>row?._neutralCivilPrelude===true);
    if(i<0)return conv;
    // The whole first assistant/tool exchange is local. Provider-specific
    // reasoning signatures are not needed to replay an absent call. Carry
    // the actual fixed face states, never an untrusted summary of that turn.
    const after=conv.messages[i+1]?.role==='tool'?i+2:i+1,remaining=docket.remaining();
    const note={role:'user',text:'【本窗续核】'+(remaining.length?
      '已收前次五面调用，只续核未结原项：\n'+docket.render(remaining):'五面均已核完，请据实收束。')};
    return {...conv,messages:[...conv.messages.slice(0,i),note,...conv.messages.slice(after)]};
  }
  function summaryFor(ref, summary, correction=false) {
    // 独立史官只得见限知后的官方实账。它可以安排篇次，不能写新事实或盖过原行动回执。
    const rows = summary.visible;
    if (rows.length > 64) throw message('REFEREE_STORY_LIMIT', '可核材料超过此试验史官的上限');
    const material = {turn:ref.turn, rows:rows.map(x => ({id:x.id, fact:x.text})),
      ...(summary.personCheck?{personCheck:summary.personCheck}:{})};
    const system = '你是本回合另一位史官。你只收到此人物能见的实账。不能添加情节、人物、数字或结论。' +
      '只返回 JSON：{"order":["原编号"],"style":"annal"}。依叙事顺序列出所有编号，每号恰一次；没有编号则给空数组。' +
      'style 只能是 annal 或 plain；系统按此排版原回执。不要输出正文，不调用工具。'+
      (summary.personCheck?'人事自查只认 personCheck 的同号当日原证。不得另报姓名、存殁、所在、官任或所属，返回格式不变。':'')+
      (summary.previousFiled?'若有 previousFiled，只是本席可见的上一篇末段，不是本期材料，不得添加到本期编号。':'')+
      (correction?'【史官补编】前次编次未能按原凭核准。本次只重交编号和体例，不复核或重办裁判，不写原文之外的话。':'');
    return { system, tools:[], transport:'native', messages:[{role:'user',text:JSON.stringify(material)}] };
  }
  function orderFromText(text) {
    if(typeof text!=='string'||text.length>1400)return null;
    const fields=annalVerdict.exec(text);
    if(!fields||fields[0].length!==text.length)return null;
    const [,firstName,firstValue,secondName,secondValue]=fields;
    const first=JSON.parse(firstName),second=JSON.parse(secondName);
    let style,order;
    if(first==='style'&&second==='order'){style=JSON.parse(firstValue);order=JSON.parse(secondValue);}
    else if(first==='order'&&second==='style'){style=JSON.parse(secondValue);order=JSON.parse(firstValue);}
    return ['annal','plain'].includes(style)&&Array.isArray(order)&&order.length<=64?{style,order}:null;
  }
  function orderCandidate(response) {
    if(!chronicleComplete(response)||[response.toolCalls,response.assistant?.toolCalls].some(calls=>
      calls!=null&&(!Array.isArray(calls)||calls.length)))return null;
    const texts=[response.text,response.assistant?.text].filter(text=>text!=null&&text!=='');
    const primary=orderFromText(texts[0]);
    if(!primary||texts.length>1&&JSON.stringify(orderFromText(texts[1]))!==JSON.stringify(primary))return null;
    return primary;
  }
  function parseOrder(candidate,rows) {
    if(!candidate||candidate.order.length!==rows.length||new Set(candidate.order).size!==rows.length)return null;
    const allowed=new Map(rows.map(r=>[r.id,r]));
    return candidate.order.every(id=>allowed.has(id))?candidate.order.map(id=>allowed.get(id)):null;
  }
  function chronicleComplete(reply) {
    return reply?.ok===true&&!reply.error&&!reply.protocolError&&!reply.truncated&&
      ['end','end_turn'].includes(reply.stop);
  }
  function historianUnreadableReply(reply){
    // The real provider parser supplied an unusable optional body, not an
    // authority, transport or storage failure from an unrelated exception.
    return reply?.ok===false&&reply.error?.status===0&&
      ['response-invalid','ai-text-empty','ai-text-reasoning-only'].includes(reply.error.code);
  }
  function historianTemporarilyUnavailable(reply){
    if(reply?.ok!==false)return false;
    const {code,status}=reply.error||{};
    return code==='http'&&(status===429||Number.isSafeInteger(status)&&status>=500&&status<=599)||
      ['network','timeout','queue-timeout','broken'].includes(code)&&(!status||status>=500);
  }
  // One independently proved, public decree may keep its original ledger even
  // if a complete offline rendition only gets the indexing wrong.
  function canKeepNeutralQuota(ref,summary,candidate) {
    if(!ref.offline||!ref.ruler||!candidate||candidate.order.length>64||
       candidate.order.some(id=>typeof id!=='string')||summary.rows.length||
       summary.visible.length!==1||summary.examSettlements.length!==1||
       summary.counts.total!==6||summary.counts.closed!==6)return false;
    const v=summary.visible[0],q=summary.examSettlements[0],p=q.proof;
    return v.id===q.receipt&&v.actionId===q.actionId&&p.actor===ref.actor&&p.side===ref.faction&&p.turn===ref.turn&&
      R.Civic?.examPlaces?.trialRetained(ref.g,p)===true;
  }
  // A preference, not an enable switch. Legacy or malformed preferences
  // use the documented default; only exact integers may be saved.
  const lessonPref='refereeLessonLimit', lessonDeviceKey='tm_referee_lesson_limit', lessonDefault=200, lessonMax=1000;
  const lessonStore=()=>TM.RefereeRehearsalStorage?.scopedStorage?.()||global.localStorage;
  function lessonLimit(p=global.P){
    // The single verified device record wins over boot caches and game saves.
    // Keep the old P.conf value as the migration fallback until a device write.
    if(p===global.P){
      try{
        const stored=lessonStore()?.getItem(lessonDeviceKey);
        if(stored!==null&&stored!==undefined)return parseLessonLimit(stored);
      }catch(_){}
    }
    const value=p?.conf?.[lessonPref];
    return Number.isSafeInteger(value)&&value>=0&&value<=lessonMax?value:lessonDefault;
  }
  function parseLessonLimit(input){
    const n=typeof input==='string'&&/^(0|[1-9]\d{0,3})$/.test(input.trim())?Number(input):input;
    if(!Number.isSafeInteger(n)||n<0||n>lessonMax)throw Error('心得上限只收 0 至 '+lessonMax+' 的整数');
    return n;
  }
  function lessonLimitRequest(raw,forced,p=global.P){
    const text=String(raw||'').normalize('NFKC').trim();
    if(!/^(?:天意[ :：，,]*|持久规则[ :：，,]*)?(?:请)?(?:把|将)?\s*裁判心得(?:条数)?上限/.test(text))return null;
    const m=/^(?:(天意|持久规则)[ :：，,]*)?(?:请)?(?:把|将)?\s*裁判心得(?:条数)?上限\s*(改为|设为|调到|提高到|提高至|增至|增加到|增加|加|减少|减)\s*(0|[1-9]\d{0,3})\s*条?\s*[。!]?$/.exec(text);
    if(!m||forced&&!['absolute','narrative'].includes(forced)||m[1]==='持久规则'&&forced==='absolute')
      return {error:'请单独写明一项，例如「天意：裁判心得上限改为 300 条」或「持久规则：裁判心得上限增加 50 条」。'};
    const before=lessonLimit(p),operand=Number(m[3]),op=m[2];
    try{
      const after=parseLessonLimit(/^(减|减少)$/.test(op)?before-operand:/^(加|增加)$/.test(op)?before+operand:operand);
      return {before,after,absolute:m[1]==='天意'||forced==='absolute'};
    }catch(e){return {error:e.message};}
  }
  function setLessonLimit(value){
    value=parseLessonLimit(value);
    const p=global.P;
    if(!p)throw Error('心得上限设置未装载');
    if(global._tmActiveLoadTransaction)throw Error('正在读档，请稍后再改心得上限');
    global.TM_SaveDB?.assertWritable?.();
    const next={...(p.conf||{}),[lessonPref]:value};
    let store,old,written=false;
    try{
      store=lessonStore();
      old=store.getItem(lessonDeviceKey);
      store.setItem(lessonDeviceKey,String(value));
      written=true;
      if(store.getItem(lessonDeviceKey)!==String(value))throw Error('回读不符');
    }catch(e){
      // Web Storage writes are synchronous/atomic. On a successful write
      // followed by an unverifiable read, put back the previous device value.
      if(written)try{if(old==null)store.removeItem(lessonDeviceKey);else store.setItem(lessonDeviceKey,old);}catch(_){}
      throw Error('未能核实心得上限已保存：'+(e?.message||'本机存储不可用'));
    }
    p.conf=next;
    return value;
  }
  function lessonRoom(g,p){
    const books=g._refereeLessons;
    return lessonLimit(p)>0&&(books==null||Array.isArray(books)&&books.length<lessonLimit(p));
  }
  function lessonCandidate(g,turn,evidence,p){
    if(!evidence||!g._campaignId||!Number.isSafeInteger(turn))return null;
    const books=g._refereeLessons;
    if(!lessonRoom(g,p)||books?.some(x=>!x||x.campaign!==g._campaignId))return null;
    if(books?.some(x=>x.practice===evidence.practice))return null;
    return {schema:1,campaign:g._campaignId,turn,matter:evidence.matter,receipt:evidence.receipt,
      rule:evidence.rule,practice:evidence.practice,source:evidence.source};
  }
  function usableNativeQuotaLesson(ref,rule){
    const g=ref.g,book=Array.isArray(g._refereeLessons)?g._refereeLessons:[];
    const rows=book.filter(r=>r?.route==='native-day-quota'&&r.practice===rule.practice);
    const row=rows.length===1&&rows[0];
    return !!(row&&ref.ruler&&row.actor===ref.actor&&row.side===ref.faction&&row.turn<ref.turn&&
      (row.timeline===ref.timeline||global.StateSnapshot?.ownsNativeOriginal?.(g,'day-quota-method',row,row.turn))&&
      R.Civic?.examPlaces?.nativeLessonBasis(g,row));
  }
  function lessonCheck(candidate,evidence){
    return {system:'你是独立核对员。只对照候选办事办法、官方规矩和本案已核原账的编号与类别。它不得含具体人物、数字或当时隐情。只答 JSON：{"accept":true或false,"receipt":"原编号"}。',
      tools:[],messages:[{role:'user',text:JSON.stringify({method:evidence.tip,rule:evidence.official,
        source:{receipt:candidate.receipt,kind:candidate.rule}})}],transport:'native'};
  }
  const originalAuditRules={
    quota:['referee-quota-audit','检对这一个公开取士制度回执：结案所称的额度前后是否一致，是否越报开科、录取或其他执行，回执中有的效果也不得漏报。'],
    project:['referee-project-audit','检对本方一项在办项目的原进度前后是否一致；不得声称新设、完工或拨款。'],
    transfer:['referee-transfer-audit','检对这一个本方公库的同号实付回执：核对借项、贷项是否不同库，银数、实存与经过是否相符，不把申请或在途写作到账。'],
    review:['referee-clock-review-audit','只检对已经到期的原案提醒签收和原定、实到日期；不得把签收当成裁断或处理原告状。'],
    springMarket:['referee-clock-market-audit','对照一州开春市三日的原收据和岁入乘数一成，不得记为新税、实际已收款、民心增益或拨款。'],
    landTax:['referee-clock-tax-audit','只检对一州一个月的原颁免田赋：核生效、恢复原规日和全免，不能当作拨款或免其他税。'],
    relief:['referee-clock-relief-audit','只核公开原诏的银数、太仓原账扣款和同号在途单。不能写作已经到账、散赈或本地受赈。'],
    granaryStart:['referee-clock-granary-start-audit','只核这一项已颁义仓的实际国库付款和原工期，不追加建成、积谷、开仓、发粮或其他效果。'],
    civilAppointment:['referee-clock-appointment-audit','核原官制已有的一项同地文职实任，只有原名册核实，不得写成再任、升迁、改署、调兵或实到旅程。'],
    arrivedCivilAppointment:['referee-clock-arrived-appointment-audit','只核本人已颁的唯一文职原任、原日拍已经发生的真实到任和本次原账提交。不代任命、调任或旅行。'],
    granary:['referee-clock-granary-audit','只检对已颁原旨的义仓缓办回执。缓办不等于开工、拨款、另立项目或改变这张原纸。'],
    office:['referee-office-audit','检对这一个本方单员实缺的任命回执：核同一职位由实缺变成一人实任，已任者与经过相符。不得当作代署、升迁、替换或另一次任命。']
  };
  function originalAuditPacket(rule,material){
    return {system:'你是独立核账人，不是主裁判。'+rule[1]+'不得追加事实或调用工具。只答 JSON：{"accept":true或false,"receipt":"原回执号"}。',
      tools:[],messages:[{role:'user',text:JSON.stringify(material)}],transport:'native'};
  }
  // This reply has exactly two fields. Match their JSON tokens before
  // decoding them individually, since JSON.parse of the whole object
  // silently overwrites duplicate names (including escaped spellings).
  const replyJsonString=/"(?:[^"\\\x00-\x1f]|\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4}))*"/u.source;
  const replyJsonWs=/[ \n\r\t]*/u.source;
  const replyStringArray='\\['+replyJsonWs+'(?:'+replyJsonString+
    '(?:'+replyJsonWs+','+replyJsonWs+replyJsonString+')*)?'+replyJsonWs+'\\]';
  function exactReplyPair(values) {
    const field='('+replyJsonString+')'+replyJsonWs+':'+replyJsonWs+'('+values+')';
    return new RegExp('^'+replyJsonWs+'\\{'+replyJsonWs+field+replyJsonWs+','+
      replyJsonWs+field+replyJsonWs+'\\}'+replyJsonWs+'$','u');
  }
  const auditVerdict=exactReplyPair('true|false|'+replyJsonString);
  const annalVerdict=exactReplyPair(replyJsonString+'|'+replyStringArray);
  function isReceiptVerdict(text,receipt,accept){
    if(typeof text!=='string'||text.length>200)return false;
    const fields=auditVerdict.exec(text);
    if(!fields||fields[0].length!==text.length)return false;
    const [,firstName,firstValue,secondName,secondValue]=fields;
    const first=JSON.parse(firstName),second=JSON.parse(secondName);
    if(first==='accept'&&second==='receipt')return firstValue===accept&&JSON.parse(secondValue)===receipt;
    if(first==='receipt'&&second==='accept')return secondValue===accept&&JSON.parse(firstValue)===receipt;
    return false;
  }
  function checkedReceiptVerdict(reply,receipt,accept){
    if(typeof receipt!=='string'||!chronicleComplete(reply)||reply.toolCalls?.length||reply.assistant?.toolCalls?.length)return false;
    // Native and text transports can supply either view. When both are
    // present, both must independently express the same exact approval.
    const texts=[reply.text,reply.assistant?.text].filter(text=>text!=null&&text!=='');
    return texts.length>0&&texts.every(text=>isReceiptVerdict(text,receipt,accept));
  }
  const acceptedReceiptCheck=(reply,receipt)=>checkedReceiptVerdict(reply,receipt,'true');
  const refusedReceiptCheck=(reply,receipt)=>checkedReceiptVerdict(reply,receipt,'false');
  // Ordinary memory consumers share this ledger. Only a validated public
  // statute can enter it here, not the ruler's wider view of private accounts.
  const neutralCloseout='本期裁判收工；未录可公开且已核的制度实账。';
  function quotaAuditSeal(g,p,configured=false){
    const scope=configured?{schema:2,timeline:g._timelineId}:{schema:1,shelf:TM.RefereeRehearsalStorage?.name};
    return {...scope,campaign:g._campaignId,turn:p.turn,edict:p.id,matter:p.matter,receipt:p.receipt,before:p.before,after:p.after};
  }
  function quotaOriginalStamp(g,id){
    const rows=Array.isArray(g._edictTracker)?g._edictTracker.filter(x=>x?.id===id):[];
    return rows.length===1&&rows[0].outcomes?.length===1?rows[0].outcomes[0]?._refereeReceipt:null;
  }
  function sameQuotaAudit(actual,expected){
    return !!actual&&Object.keys(actual).length===Object.keys(expected).length&&
      Object.entries(expected).every(([k,v])=>Object.hasOwn(actual,k)&&actual[k]===v);
  }
  function saveQuotaAudit(ref,summary){
    const rows=summary.examSettlements;
    if(!rows.length)return null;
    const p=rows[0].proof,stamp=quotaOriginalStamp(ref.g,p.id);
    const scope=ref.configured?ref.g._timelineId:TM.RefereeRehearsalStorage?.name;
    if(rows.length!==1||!ref.g._campaignId||!scope||!stamp||Object.hasOwn(stamp,'independent')||
       !R.Civic?.examPlaces?.trialRetained(ref.g,p))
      throw message('REFEREE_RESULT_INVALID','原取士核账不能与制度回执同封');
    const signed=Object.freeze(quotaAuditSeal(ref.g,p,!!ref.configured));
    stamp.independent={...signed};
    return signed;
  }
  function appendCloseout(ref,summary,reviewReads,carry,quotaAudit){
    const g=ref.g,old=g._aiMemory;
    if(old!=null&&!Array.isArray(old))throw message('REFEREE_MEMO_INVALID','原局内记忆册格式异常，不能封存本期记要');
    const prior=old||[];
    if(prior.some(x=>x?._refereeCloseout&&x.turn===ref.turn))
      throw message('REFEREE_MEMO_INVALID','本期已留有裁判记要，不能重复封存');
    const sources=summary.examSettlements
      .filter(x=>summary.visible.some(v=>v.id===x.receipt&&v.actionId===x.actionId)&&
        R.Civic?.examPlaces?.trialRetained(ref.g,x.proof))
      .map(x=>({matter:x.proof.matter,receipt:x.receipt,edict:x.proof.id}));
    const publicText=summary.examSettlements.filter(x=>sources.some(s=>s.matter===x.proof.matter))
      .map(x=>R.Civic.examPlaces.trialFact(x.proof)).join('；');
    const content=publicText||neutralCloseout;
    const memo={turn:ref.turn,type:'turn',priority:'normal',content,text:content,
      _refereeCloseout:{schema:1,campaign:g._campaignId,sources}};
    if(reviewReads.length)memo._refereeCloseout.reviewReads=reviewReads.map(x=>({
      id:x.id,receipt:x.stamp.receipt,day:x.day,resolvedDay:x.resolvedDay,publicOrigin:x.publicOrigin
    }));
    // Independent native closeout witness; never promote a carry box on its own.
    if(quotaAudit) memo._refereeCloseout.quotaAudit={...quotaAudit};
    if(carry) memo._refereeCloseout.publicCarry=JSON.stringify(carry);
    if(summary.publicFailures.length)memo._refereeCloseout.publicFailures=summary.publicFailures.map(x=>({...x}));
    // A separate bound on this writer's rows; leave ordinary memory untouched.
    const bounded=new Set(prior.filter(x=>x?._refereeCloseout?.schema===1&&
      x._refereeCloseout.campaign===g._campaignId).slice(-19));
    g._aiMemory=prior.filter(x=>x?._refereeCloseout?.schema!==1||x._refereeCloseout.campaign!==g._campaignId||
      bounded.has(x)).concat([memo]);
    return JSON.stringify(memo);
  }
  function historicalMemo(g,row){
    const sources=row?._refereeCloseout?.sources;
    if(row?.type!=='turn'||!Array.isArray(sources)||sources.length!==1)return null;
    const src=sources[0];
    if(!src||typeof src.edict!=='string'||typeof src.matter!=='string'||typeof src.receipt!=='string')return null;
    const fact=R.Civic?.examPlaces?.historicalFact?.(g,src.edict,row.turn,src.matter,src.receipt);
    return fact&&row.text===fact&&row.content===fact?fact:null;
  }
  function memoForTurn(g,turn){
    if(g!==global.GM||!g._campaignId||!Number.isSafeInteger(g.turn)||!Number.isSafeInteger(turn)||turn<1||turn>=g.turn)return null;
    const bank=Array.isArray(g._aiMemory)?g._aiMemory:[];
    const rows=bank.filter(x=>x?.turn===turn&&x._refereeCloseout?.campaign===g._campaignId);
    return rows.length===1&&rows[0]._refereeCloseout.schema===1?rows[0]:null;
  }
  function publicMemoFact(g,turn){
    const memo=memoForTurn(g,turn);
    return memo?historicalMemo(g,memo):null;
  }
  function publicMemoAudit(g,turn){
    const memo=memoForTurn(g,turn),mark=memo?._refereeCloseout?.quotaAudit;
    if(!TM.RefereeRehearsalStorage?.name||!mark||!historicalMemo(g,memo)||
       ['private','_private','secret','hidden','_hidden','isHidden','_secret','screened'].some(k=>memo[k])||
       memo.public===false||memo.visibility!==undefined&&memo.visibility!=='public'||memo.audience!==undefined&&memo.audience!=='public')return null;
    const src=memo._refereeCloseout.sources[0],stamp=quotaOriginalStamp(g,src.edict);
    const entries=Array.isArray(g.edicts)?g.edicts.filter(e=>e?.id===src.edict):[];
    if(!stamp||entries.length!==1)return null;
    const o=entries[0]._examPlacesOrigin;
    const expected=quotaAuditSeal(g,{id:src.edict,turn,matter:src.matter,receipt:src.receipt,before:o?.from,after:o?.to});
    return sameQuotaAudit(stamp.independent,expected)&&sameQuotaAudit(mark,expected)?true:null;
  }
  function configuredQuotaAnnals(g,idx,turn,audit=false){
    if(g!==global.GM||!g?.running||g._tmTurnTiming!=='traditional'||!g._campaignId||
       g.busy||g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||global._tmActiveLoadTransaction||
       TM.RefereeRehearsalStorage?.name||R.Rehearsal?.partition?.()||global.__newui?.game?.perspective?.()?.previewing||
       !Number.isSafeInteger(idx)||idx<0||!Number.isSafeInteger(turn)||turn<1||turn>=g.turn)return null;
    const fact=configuredQuotaFact(g,g.shijiHistory?.[idx],turn,R.Pending.playerSeat(g));
    return fact?(audit===true?true:fact.text):null;
  }
  // The history drawer and the next authorised referee use the same original
  // native receipt. The latter does not collect new evidence or carry old drafts.
  function configuredQuotaFact(g,record,turn,seat){
    const history=R.PublicHistory;
    if(!seat?.ruler||!record||record._refereeStoryUncompiled===true||record.turn!==turn||record.generatedBy!==history?.tag||record.refereeHistory!==history?.copyTag||
       !history?.sourceIsUnrestricted?.(record)||g.shijiHistory.filter(row=>row?.turn===turn).length!==1)return null;
    const ledgers=Array.isArray(g._edictTracker)?g._edictTracker.filter(row=>row?.turn===turn&&
      Array.isArray(row.outcomes)&&row.outcomes.some(o=>o?._refereeReceipt?.independent?.schema===2)):[];
    if(ledgers.length!==1||!Array.isArray(g.edicts))return null;
    const id=ledgers[0].id,stamp=quotaOriginalStamp(g,id),mark=stamp?.independent;
    const e=g.edicts.find(row=>row?.id===id),o=e?._examPlacesOrigin;
    if(!mark||mark.schema!==2||o?.actor!==seat.a.id||o?.side!==seat.f.id)return null;
    // A normal archive reload creates a child timeline. The completed parent
    // round precedes the fork; do not treat a separate branch as the original.
    const own=mark.timeline===g._timelineId;
    const inherited=mark.timeline===g._parentTimelineId&&Number.isSafeInteger(g._forkTurn)&&turn<g._forkTurn;
    if(typeof mark.timeline!=='string'||!/^tml_[A-Za-z0-9_-]+$/.test(mark.timeline)||(!own&&!inherited))return null;
    const expected=quotaAuditSeal(g,{turn,id,matter:stamp.matter,receipt:stamp.number,before:o.from,after:o.to},true);
    expected.timeline=mark.timeline;
    if(!sameQuotaAudit(mark,expected))return null;
    const fact=R.Civic?.examPlaces?.historicalFact?.(g,id,turn,stamp.matter,stamp.number);
    return fact?{text:fact,proof:JSON.stringify(expected)}:null;
  }
  function configuredRecall(ref){
    const g=ref.g,turn=ref.turn-1;
    if(!ref.configured||!Number.isSafeInteger(turn)||turn<1||turn>=g.turn||!Array.isArray(g.shijiHistory))return null;
    const found=configuredQuotaFact(g,g.shijiHistory.find(r=>r?.turn===turn),turn,R.Pending.playerSeat(g));
    return found?{text:'第'+turn+'回合：'+found.text,proof:found.proof}:null;
  }
  function verifiedReviewRows(g,turn){
    const memo=memoForTurn(g,turn), rows=memo?._refereeCloseout.reviewReads;
    if(!Array.isArray(rows)||!rows.length||rows.length>100||
       ['private','secret','hidden','_hidden','isHidden','_secret','screened'].some(k=>memo[k])||
       memo.public===false||memo.visibility!==undefined&&memo.visibility!=='public'||memo.audience!==undefined&&memo.audience!=='public')return null;
    const valid=new Set(), collisions=new Set();
    for(const x of rows){
      if(valid.has(x?.id))collisions.add(x?.id);
      valid.add(x?.id);
    }
    return rows.filter(x=>x&&!collisions.has(x.id));
  }
  function publicReviewFacts(g,turn){
    const facts=verifiedReviewRows(g,turn)?.map(x=>TM.Timeline.readPublicCaseReview(g,turn,x)).filter(Boolean);
    return facts?.length?facts:null;
  }
  function publicReviewFollowUps(g){
    const turn=g?.turn-1;
    return verifiedReviewRows(g,turn)?.map(x=>TM.Timeline.readPublicCaseFollowUp(g,turn,x)).filter(Boolean)||[];
  }
  function playerCaseRulings(ctx){
    const ref=current(ctx);
    return ref.offline?TM.Timeline.playerCaseRulingFacts(ref.g,ref):[];
  }
  function publicCarryEvidence(g,turn){
    if(turn!==g?.turn-1||!g._refereePublicCarry)return null;
    const memo=memoForTurn(g,turn);
    if(!memo||memo.type!=='turn'||['private','secret','hidden','_hidden','isHidden','_secret','screened'].some(k=>memo[k])||
       memo.public===false||memo.visibility!==undefined&&memo.visibility!=='public'||memo.audience!==undefined&&memo.audience!=='public'||
       memo._refereeCloseout.publicCarry!==JSON.stringify(g._refereePublicCarry))return null;
    return R.Intake.publicCarrySources(g);
  }
  const publicStateRow=x=>x&&!['private','_private','secret','hidden','_hidden','isHidden','_secret','screened'].some(k=>x[k])&&
    x.public!==false&&(x.visibility===undefined||x.visibility==='public')&&(x.audience===undefined||x.audience==='public');
  function publicFailureRows(g,turn){
    if(turn!==g?.turn-1)return null;
    const box=g._refereePublicFailures,memo=memoForTurn(g,turn),tag=R.PublicHistory;
    const records=Array.isArray(g.shijiHistory)?g.shijiHistory.filter(x=>x?.turn===turn):[];
    if(box?.schema!==1||box.campaign!==g._campaignId||box.turn!==turn||!box.cases?.length||
       !tag||records.length!==1||!publicStateRow(records[0])||records[0].generatedBy!==tag.tag||records[0].refereeHistory!==tag.copyTag||
       !publicStateRow(memo)||memo.type!=='turn'||
       JSON.stringify(memo._refereeCloseout.publicFailures)!==JSON.stringify(box.cases)||
       !R.Intake.publicFailuresRetained(g,turn,box.cases))return null;
    return box.cases;
  }
  function publicFailureFacts(g,turn){
    const rows=publicFailureRows(g,turn);
    return rows?Object.freeze(rows.map(x=>Object.freeze({title:JSON.parse(x.proof).title,reason:x.reason}))):null;
  }
  function playerCloseout(g,turn){
    if(turn!==g?.turn-1)return null;
    const memo=memoForTurn(g,turn);
    if(!memo)return null;
    const done=historicalMemo(g,memo);
    if(!done&&(memo.type!=='turn'||memo.text!==neutralCloseout||memo.content!==neutralCloseout||
       !Array.isArray(memo._refereeCloseout.sources)||memo._refereeCloseout.sources.length!==0))return null;
    return Object.freeze({settled:done?1:0,deferred:R.Intake.visibleCarryCount(g)});
  }
  function closeoutRecall(ref){
    const g=ref.g,rows=Array.isArray(g._aiMemory)?g._aiMemory:[];
    const byTurn=new Map();
    for(const row of rows){
      const meta=row?._refereeCloseout,turn=row?.turn;
      if(meta?.schema!==1||meta.campaign!==g._campaignId||!Number.isSafeInteger(turn)||turn<1||turn>=ref.turn)continue;
      byTurn.set(turn,byTurn.has(turn)?null:row);
    }
    const recent=[];
    for(const [turn,row] of [...byTurn].sort((a,b)=>b[0]-a[0])){
      const fact=historicalMemo(g,row);
      // Use a freshly derived public fact, never arbitrary persisted prose.
      if(fact)recent.push('第'+turn+'回合：'+fact);
      if(recent.length===6)break;
    }
    return recent.reverse().join('\n');
  }
  function removedLessonRetained(ref,request){
    return !request||(Array.isArray(ref.g._refereeLessons)&&
      !ref.g._refereeLessons.some(x=>x?.practice===request.row.practice)&&
      JSON.stringify(request.row)===request.proof&&
      R.Intake.playerLessonMatches(ref.g,R.Pending.playerSeat(ref.g),request.row));
  }
  const courierRounds=new WeakMap();
  function originalCourierContext(g,letter){
    const ctx=courierRounds.get(g),tag=ctx&&attested(ctx),holder=ctx&&controls.get(ctx);
    if(!tag||!letter||!holder?.offline||!global._tmEndTurnTransactionCurrent?.(holder.txn))return null;
    return letter._refereeDispatch===g._campaignId||R.Civic?.edictTransit?.identifiesOriginal?.(g,letter,holder)?
      {ctx,tag}:null;
  }
  function ownsOriginalCourier(g,letter){return !!originalCourierContext(g,letter);}
  function holdsUnverifiedCourier(g,letter){
    return ownsOriginalCourier(g,letter)&&(letter._refereeDispatch!==g._campaignId||
      R.Civic?.edictTransit?.isStillPublic?.(g,letter)!==true);
  }
  function settleOriginalRecall(g,letter){
    const owner=originalCourierContext(g,letter);
    if(!owner)return false;
    try{
      const ref=current(owner.ctx),result=R.Civic?.edictTransit?.settleRecall?.(ref,letter);
      if(result)owner.tag.arrivals.push(result);
    }catch(_){owner.tag.arrivalFailed=true;}
    return true;
  }
  function settleOriginalCourier(g,letter){
    const owner=originalCourierContext(g,letter);
    if(!owner)return false;
    const {ctx,tag}=owner;
    try{
      const ref=current(ctx), arrived=R.Civic?.edictTransit?.arriveTrial?.(ref,letter);
      if(arrived)tag.arrivals.push(arrived);
    }catch(_){tag.arrivalFailed=true;}
    return true; // Never let the legacy path invent a reply for this original.
  }
  const neutralDayNote='本日窗已核并封存记要。详情只按原档原据复读。';
  function matchesDayNote(g,note) {
    const bank=g?._aiMemory,seal=note?._refereeDayCloseout;
    if(!Array.isArray(bank)||!seal)return false;
    const rows=bank.filter(row=>row?.id===note.id||
      row?._refereeDayCloseout?.campaign===seal.campaign&&row._refereeDayCloseout.sequence===seal.sequence);
    return rows.length===1&&JSON.stringify(rows[0])===JSON.stringify(note);
  }
  function appendDayNote(ref,win,proof,checked,closeout,compilation) {
    const g=ref.g,prior=g._aiMemory;
    if(prior!=null&&!Array.isArray(prior))
      throw message('REFEREE_MEMO_INVALID','原记忆册格式不符，日窗未封存。');
    const bank=prior||[],sequence=win.inferenceSeq+1;
    const own=row=>row?._refereeDayCloseout?.schema===1&&row._refereeDayCloseout.campaign===ref.campaign;
    const text=proof.kind==='exam-quota-judged'?'按裁判明断封存原取士定额；独立核账未同意，未列入独核史。':
      closeout?.receiptOnly?'裁判明示不添记要，仅封存原核凭。':
      proof.kind==='facets'?'本日窗五面只核阅日序，不追加政务事实。':neutralDayNote;
    const note=Object.freeze({id:'referee-day-closeout:'+sequence,type:'turn',turn:ref.turn,priority:'normal',
      text,content:text,_refereeDayCloseout:Object.freeze({schema:1,campaign:ref.campaign,
        timeline:ref.timeline,sequence,fromDay:win.fromDay,toDay:win.toDay,kind:proof.kind,
        matter:proof.matter,receipt:proof.receipt,checked:Object.freeze(checked),
        ...(closeout?closeout.receiptOnly?{receiptOnlyBy:closeout.witness}:{recordedBy:closeout.witness}:{}),
        ...(proof.pairedReview?{pairedReview:Object.freeze(proof.pairedReview)}:{}),
        ...(proof.pairedConstruction?{pairedConstruction:Object.freeze(proof.pairedConstruction)}:{}),
        ...(compilation?{compilation}:{}),
        ...(closeout?.pendingRelief?{pendingRelief:closeout.pendingRelief}:{}),
        ...(closeout?.stateBoard?{remember:'active-policy'}:{}),
        ...(closeout?.openThread?{openThread:'relief-unresolved'}:{})})});
    if(bank.some(row=>row?.id===note.id||own(row)&&row._refereeDayCloseout.sequence===sequence))
      throw message('REFEREE_MEMO_INVALID','本日窗已有同号记要，不能再封。');
    // Ring cap for our own structural notes, not ordinary or older memory.
    const keep=new Set(bank.filter(own).slice(-19));
    const agedRecall=R.StateBoard?.age(g,bank.filter(row=>own(row)&&!keep.has(row)))||[];
    g._aiMemory=bank.filter(row=>!own(row)||keep.has(row)).concat(note);
    return {note,agedRecall};
  }
  async function runConfiguredClock(ctx) {
    const ref=current(ctx),chosen=ref.configured,win=chosen?.clockWindow;
    if(!win||win!==ref.txn.clockWindow||!ctx.meta.clockDriven||!chosen.archiveFence||ref.txn.postTurnCourt||clockTurns.has(ctx))
      throw message('REFEREE_TRIAL_CLOCK','没有核定本次日窗；没有改走普通推演。');
    const {dayProject:project,dayReview:review,granary,landRelief,springMarket,dayQuota,dayRelief,dayOffice,granaryStart,clockPhase:phase}=chosen,api=R.ProjectProgress;
    const quotaApi=R.Civic?.examPlaces;
    if(chosen.daySong&&global.refereeSongDailyProof?.(ref.g)!==chosen.daySong)
      throw message('REFEREE_SOURCE_CHANGED','绍宋本人原签或原实账已变，未送模型。');
    if(dayQuota&&!quotaApi.trialView(ref.g,dayQuota.edict).proof&&!quotaApi.registerTrial(ctx))
      throw message('REFEREE_SOURCE_CHANGED','本日窗的取士原诏未能在原领件册登记。');
    // Only a neutral following window can recall this preceding, already
    // committed fact. It cannot turn recollection into a second writer.
    const neutral=!project&&!review&&!granary&&!landRelief&&!springMarket&&!dayQuota&&!dayRelief&&!dayOffice&&!granaryStart,db=global.TM_SaveDB;
    const previous=neutral&&db?.configuredDayProjectMemory?.(chosen.archiveFence);
    const earlierReview=neutral&&db?.configuredDayReviewMemory?.(chosen.archiveFence);
    const funding=neutral&&chosen.reliefArrival&&db?.configuredDayReliefFunding?.(chosen.archiveFence);
    let reliefArrival=funding&&R.ReliefGrant.arrivalCandidate(ref.g,chosen.rolled,funding,chosen.reliefArrival);
    const previousWorks=neutral&&chosen.granaryCompletion&&db?.configuredDayGranaryCompletion?.(chosen.archiveFence);
    let completion=previousWorks&&TM.BuildingOrders.granaryCompletionCandidate(ref.g,chosen.rolled,previousWorks,chosen.granaryCompletion);
    if(chosen.granaryCompletion&&!completion||chosen.reliefArrival&&!reliefArrival)phase.monthHistoryWithheld=true;
    const remembered=previous?api?.dayMemory(ref.g,previous):null;
    if(phase.rollRead&&(!remembered||!previous.rollover))
      throw message('REFEREE_SOURCE_CHANGED','上期项目的原月结或双槽记要已变，未送模型。');
    const recalled=earlierReview?TM.Timeline.configuredDayReviewMemory(ref.g,earlierReview):null;
    if(remembered)phase.recall={previous,remembered};
    if(recalled)phase.reviewRecall={earlierReview,recalled};
    // A previous school recap is not an alternative to the later proved
    // human adjudication of the other original in a mixed sealed window.
    const ruling=earlierReview&&!recalled?
      TM.Timeline.configuredDayRulingAnnalCandidate(ref.g,earlierReview,win):null;
    const lane=project?.type==='商队'?{kind:'caravan',title:'商队',inspect:'inspectDayCaravan',advance:'advanceDayCaravan'}:
      {kind:'school',title:'学堂',inspect:'inspectDaySchool',advance:'advanceDaySchool'};
    const matter=project?'p/'+ref.turn+'/project/day-'+lane.kind:null;
    const reminder=review?'p/'+ref.turn+'/review/day-due':null;
    const building=granary?'p/'+ref.turn+'/construction/day-defer':null;
    const taxMatter=landRelief?'p/'+ref.turn+'/fiscal/day-land-tax':null;
    const marketMatter=springMarket?'p/'+ref.turn+'/region/day-market':null;
    const reliefMatter=dayRelief?'p/'+ref.turn+'/fiscal/day-relief':null;
    const appointmentMatter=dayOffice?'p/'+ref.turn+'/office/day-civil':null;
    const granaryStartMatter=granaryStart?'p/'+ref.turn+'/construction/day-granary-start':null;
    const quotaMatter=dayQuota?'p/'+ref.turn+'/order/'+encodeURIComponent('edictTracker:'+dayQuota.edict):null;
    const readFact=review?'原提醒已阅：原定第 '+review.day+' 日，实到第 '+review.resolvedDay+' 日；不处置原案。':null;
    const faces=R.Intake.dayFacets.map((name,i)=>({id:'p/'+ref.turn+'/facet/day-'+i,title:'日窗·'+name,kind:'facet',known:true}));
    const actualCases=[
      ...(project?[{id:matter,title:'本方在办'+lane.title,kind:'project',known:true,important:true}]:[]),
      ...(review?[{id:reminder,title:'到期原提醒',kind:'review',known:true,important:true}]:[]),
      ...(granary?[{id:building,title:'本方原颁义仓缓办',kind:'construction',known:true,important:true}]:
        landRelief?[{id:taxMatter,title:'本方一州原旨免田赋',kind:'fiscal',known:true,important:true}]:
        springMarket?[{id:marketMatter,title:'本方原旨三日春市',kind:'local-status',known:true,important:true}]:
        dayQuota?[{id:quotaMatter,title:'本方取士定额原诏',kind:'order',known:true,important:true}]:
        dayRelief?[{id:reliefMatter,title:'本方太仓赈款原诏',kind:'fiscal',known:true,important:true}]:
        dayOffice?[{id:appointmentMatter,title:'本方已颁文职原任核册',kind:'office',known:true,important:true}]:
        granaryStart?[{id:granaryStartMatter,title:'本方已颁原旨义仓开工',kind:'construction',known:true,important:true}]:[])];
    const closeout=actualCases.length?'p/'+ref.turn+'/closeout/day-note':null;
    const docket=R.Docket.create([...faces,...actualCases,...(closeout?
      [{id:closeout,title:'收工记要',kind:'closeout',known:true,important:true}]:[])]);
    const allowed=new Set(faces.map(x=>x.id)),scope={phase:'running',audited:false,reviewAudited:false,auditFailed:false};
    const faceReceipts=new Map(),caseReceipts=new Map();
    const receiptId=id=>typeof id==='string'&&/^r[1-9]\d{0,9}$/.test(id);
    function closeOriginalCase(id,receipt,account){
      if(!receiptId(receipt)||caseReceipts.has(id))return {ok:false,reason:'没有该案唯一的审核回执。'};
      const closed=docket.close(id,{account});
      if(closed.ok)caseReceipts.set(id,receipt);
      return closed;
    }
    clockTurns.set(ctx,scope);
    const covered='本面只核日窗，不追加政务事实';
    const shape=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties});
    const str={type:'string'};
    const proof=()=>phase.projectProof;
    const invalid=reason=>({ok:false,reason});
    const tool={name:'closeMatter',description:project?'五面用固定核阅语；'+lane.title+'案须用写后回执的原文，另送独立核账。':
        '只核日窗的这一个面，不报天下无事，也不可新增办结事实。',
      parameters:shape({matter:str,account:project?str:{type:'string',enum:[covered]}}),
      async handler(a,step){
        current(ctx);
        if(allowed.has(a.matter)&&a.account===covered){
          if(!/^r[1-9]\d{0,9}$/.test(step.receiptId)||faceReceipts.has(a.matter))
            return invalid('此面未取得唯一核阅回执。');
          const closed=docket.close(a.matter,{account:covered});
          if(closed.ok)faceReceipts.set(a.matter,step.receiptId);
          return closed;
        }
        if(a.matter!==matter||!proof()||scope.audited||scope.auditFailed||step.round<=scope.writeRound||
           a.account!==api.trialFact(proof()))return invalid('须用同案、另轮及正式回执的原文核账。');
        const original=proof(),rule=originalAuditRules.project;
        const reply=await send(originalAuditPacket(rule,{receipt:original.receipt,claim:a.account,
          ledger:{field:'在办项目进度',project:original.name,before:original.before,after:original.after}}),
          {id:rule[0],maxTokens:160,temperature:0,signal:ref.signal},'audit');
        if(!acceptedReceiptCheck(reply,original.receipt)){
          scope.auditFailed=true;
          return invalid('独立核账未认可原回执，日窗不封存。');
        }
        const result=closeOriginalCase(matter,original.receipt,a.account);
        scope.audited=result.ok===true;
        return result;
      }};
    const tools=[tool];
    if(chosen.worldMeasures)tools.push(...R.WorldMeasures.tools(ctx,win,proof=>{
      scope.worldMeasure=proof;phase.worldMeasureWritten=true;phase.worldMeasureOperation=proof.operation;
    }));
    if(chosen.gameAppointment)tools.push(...R.GameAuthority.tools(ctx,win,proof=>{
      scope.gameAppointment=proof;phase.gameAppointmentGranted=true;phase.gameAppointmentOverrode=proof.overrode===true;
    },read=>{scope.gameAppointmentRead=read;}));
    if(project){
      tools.push({name:lane.inspect,description:'调阅已经确认的本方'+lane.title+'公开原册。',
        parameters:shape({matter:str}),handler(a,step){
          current(ctx);
          if(a.matter!==matter||proof())return invalid('无可调阅的原在办'+lane.title+'。');
          scope.readRound=step.round;
          return {ok:true,text:project.text,matters:[matter]};
        }});
      tools.push({name:lane.advance,effect:'runtime-write',description:'另轮依据已调原册续推一次，力度固定为轻。不动库、不完工。',
        parameters:shape({matter:str,project:str}),handler(a,step){
          current(ctx);
          if(a.matter!==matter||a.project!==project.id||proof()||!Number.isSafeInteger(scope.readRound)||
             scope.readRound>=step.round||!/^r[1-9]\d{0,9}$/.test(step.receiptId))
            return invalid('仅可另轮续办这一项已调的'+lane.title+'。');
          const out=api.trialApply(ctx,project,'轻','照本日窗已确认的原册续办',matter,step.receiptId);
          if(!out.ok)return invalid(out.reason);
          phase.projectProof=out.proof;scope.writeRound=step.round;
          return {ok:true,changed:true,text:api.trialFact(proof()),matters:[matter]};
        }});
    }
    if(closeout){
      const count=actualCases.length,rule=dayQuota&&R.Intake.nativeQuotaLesson,canRemember=!!(landRelief||springMarket),
        canStudy=rule&&!!lessonCandidate(ref.g,ref.turn,{...rule,matter:quotaMatter,
          source:dayQuota.edict},ref.p);
      tools.push({name:'recordDayCloseout',description:'五面及各核准原案就绪后，只交本窗原案回执。不添记要但明确决定按原凭封存时，加 disposition 为 receipts-only；不改原案或其回执。'+
        (chosen.quotaJudgement?'取士经裁判明断仍引用原写回执，不能当独核同意或作为已核心得。':'')+
        (dayRelief?'如要记下已实拨但仍待起运的原转运单，另填 followUp: pending-relief；如同时希望继续在伏笔簿留原凭，再填 remember: open-thread。都不排动作、无到账结论；仅封原凭时不记留查。':'')+
        (canRemember?'如要使本次核定的现行原政策留查，可填 remember: active-policy；只记可追溯原凭，不改原政策。选择仅封原凭时不写状态板。':'')+
        (canStudy?'如认为值得留下分开取士名额与开科的办法，可另填 lesson: '+rule.practice+'；心得另核，既不必提也不改原断。':''),
        parameters:{...shape({matter:str,receipts:{type:'array',items:str,minItems:count,maxItems:count},
          disposition:{type:'string',enum:['receipts-only']},...(dayRelief?{followUp:{type:'string',enum:['pending-relief']}}:{}),
          ...(canStudy?{lesson:{type:'string',enum:[rule.practice]}}:{}),
          ...(canRemember?{remember:{type:'string',enum:['active-policy']}}:
             dayRelief?{remember:{type:'string',enum:['open-thread']}}:{})}),required:['matter','receipts']},
        handler(a,step){
          current(ctx);
          const expected=actualCases.map(row=>caseReceipts.get(row.id)),offered=new Set(Array.isArray(a.receipts)?a.receipts:[]);
          const checks=[...faceReceipts.values(),...expected,step.receiptId];
          if(a.matter!==closeout||scope.closeout||scope.auditFailed||faceReceipts.size!==faces.length||
             !checks.every(receiptId)||new Set(checks).size!==checks.length||
             a.receipts?.length!==count||offered.size!==count||!expected.every(id=>offered.has(id)))
            return invalid('须先核齐五面及各案，只交本窗有凭的原案回执号。');
          const receiptOnly=a.disposition==='receipts-only',stamp=dayRelief&&phase.reliefProof?.stamp,
            pendingRelief=!receiptOnly&&a.followUp==='pending-relief'&&stamp?.order&&expected.includes(stamp.receipt)?
              Object.freeze({kind:'pending-relief',order:stamp.order}):null;
          const result=docket.close(closeout,{account:receiptOnly?'裁判明示仅封原凭，不添记要':
            pendingRelief?'已交独核原凭；只留查该实拨转运，未报到账':
              scope.judgedQuota?'只收取士原回执；明断与独核分开':'只收已核原回执'});
          if(result.ok)scope.closeout=Object.freeze({witness:step.receiptId,receiptOnly,pendingRelief,
            quotaLesson:!receiptOnly&&canStudy&&scope.audited&&a.lesson===rule.practice,
            stateBoard:!receiptOnly&&canRemember&&a.remember==='active-policy',
            openThread:!!pendingRelief&&a.remember==='open-thread'});
          return result;
        }});
    }
    if(review){
      tools.push({name:'inspectDayReview',description:'读取这一条已确认到期提醒的原公开告状和日期，不调案底。',
        parameters:shape({matter:str}),handler(a,step){
          current(ctx);
          if(a.matter!==reminder||phase.reviewStamp)return invalid('无可调阅的到期原提醒。');
          scope.reviewRound=step.round;
          return {ok:true,text:review.title+'：'+review.text+'。原定第 '+review.day+' 日，实到第 '+review.resolvedDay+' 日。',matters:[reminder]};
        }});
      tools.push({name:'acknowledgeDayReview',effect:'runtime-write',description:'另轮签收唯一已调阅的原提醒，仅记已阅；不判案。',
        parameters:shape({matter:str}),async handler(a,step){
          current(ctx);
          if(a.matter!==reminder||phase.reviewStamp||!Number.isSafeInteger(scope.reviewRound)||scope.reviewRound>=step.round)
            return invalid('须另轮签收原提醒；不可重办或判案。');
          const stamp=TM.Timeline.acknowledgeConfiguredDayReview(ref.g,win,review,step.receiptId);
          if(!stamp)return invalid('原提醒已改变，未能签收。');
          phase.reviewStamp=stamp;
          const rule=originalAuditRules.review,reply=await send(originalAuditPacket(rule,{
            receipt:stamp.receipt,claim:readFact,ledger:{field:'到期原提醒签收',day:review.day,resolvedDay:review.resolvedDay}}),
            {id:rule[0],maxTokens:160,temperature:0,signal:ref.signal},'audit');
          if(!acceptedReceiptCheck(reply,stamp.receipt)){
            scope.auditFailed=true;
            return invalid('独立核对未认可提醒签收，本日窗不封存。');
          }
          const result=closeOriginalCase(reminder,stamp.receipt,readFact);
          scope.reviewAudited=result.ok===true;
          return result.ok?{ok:true,changed:true,text:readFact,matters:[reminder]}:result;
        }});
    }
    if(granary){
      tools.push({name:'inspectDayGranary',description:'只调阅真人已颁的一项义仓暂缓原旨，不调估工或钱粮。',
        parameters:shape({matter:str}), handler(a,step){
          current(ctx);
          if(a.matter!==building||phase.granaryReceipt)return invalid('无可调阅的义仓缓办原件。');
          scope.readRound=step.round;
          return {ok:true,text:'原旨：'+granary.region+'义仓暂缓兴工。本日窗只记缓办。',matters:[building]};
        }});
      tools.push({name:'deferDayGranary',effect:'runtime-write',description:'另轮仅在原营造簿记这项真人原旨缓办，不准行、不拨款。',
        parameters:shape({matter:str}),async handler(a,step){
          current(ctx);
          if(a.matter!==building||phase.granaryReceipt||!Number.isSafeInteger(scope.readRound)||scope.readRound>=step.round)
            return invalid('须先另轮调阅同号原案；不能补第二条回执。');
          const out=TM.BuildingOrders.deferOriginalGranary(ctx,granary,step.receiptId);
          if(!out?.ok)return invalid('原义仓现案未能依原旨记缓办。');
          phase.granaryReceipt=step.receiptId;scope.buildingFact=out.text;
          const rule=originalAuditRules.granary,reply=await send(originalAuditPacket(rule,{receipt:phase.granaryReceipt,
            claim:out.text,ledger:{field:'义仓原案状态',before:'未提案执行',after:'按真人原旨缓办',charged:false}}),
            {id:rule[0],maxTokens:160,temperature:0,signal:ref.signal},'audit');
          if(!acceptedReceiptCheck(reply,phase.granaryReceipt)){
            scope.auditFailed=true;
            return invalid('独立核对未认可原缓办回执，不封存。');
          }
          const result=closeOriginalCase(building,phase.granaryReceipt,out.text);
          scope.audited=result.ok===true;
          return result.ok?{ok:true,changed:true,text:out.text,matters:[building]}:result;
        }});
    }
    // These two explicitly authored local policies use different actual
    // writers and facts, but the same mandatory inspect/write/audit order.
    const localRule=landRelief?{
      matter:taxMatter,names:['inspectDayLandTax','applyDayLandTax'],rule:originalAuditRules.landTax,stamp:'landTaxReceipt',fact:'landTaxFact',
      inspect:'一州已颁的一个月田赋全免原旨',write:'只在税册登记原有蠲免，不动银粮或其他税种',
      original:'真人原旨：'+landRelief.region+'免田赋一个月。日序 '+landRelief.day+' 始，至 '+landRelief.end+' 日恢复。',
      apply:receipt=>TM.TaxPolicy.applyOriginalLandRelief(ctx,landRelief,receipt),
      ledger:{field:'原旨田赋免征',startDay:landRelief.day,endDay:landRelief.end,assessmentRate:'全免',charged:false}
    }:springMarket?{
      matter:marketMatter,names:['inspectDaySpringMarket','openDaySpringMarket'],rule:originalAuditRules.springMarket,stamp:'marketReceipt',fact:'marketFact',
      inspect:'一州已颁的三日春市原旨',write:'只在原州登记三日春市和原旨载明的一成，不收或拨库款',
      original:'真人原旨：'+springMarket.region+'开春市三日，岁入加一成。日序 '+springMarket.day+' 起，至 '+springMarket.end+' 日止。',
      apply:receipt=>R.SpringMarket.openOriginalMarket(ctx,springMarket,receipt),
      ledger:{field:'原旨春市',startDay:springMarket.day,endDay:springMarket.end,economyMultiplier:1.1,charged:false}
    }:dayRelief?{
      matter:reliefMatter,names:['inspectDayRelief','fundDayRelief'],rule:originalAuditRules.relief,stamp:'reliefReceipt',fact:'reliefFact',
      inspect:'一州太仓赈银的真人原旨',write:'只在太仓实拨一次并登记旧转运单，不能交割或判已到账',
      original:'真人原旨：从太仓发'+dayRelief.amount+'两赈济'+dayRelief.name+'，只记真实实拨，不报到账。',
      apply:receipt=>{
        const out=R.ReliefGrant.apply(ctx,dayRelief,receipt);
        if(out?.ok)phase.reliefProof=out;
        return out?.ok?{ok:true,text:out.fact}:null;
      },
      ledger:{field:'原旨实拨赈银',amount:dayRelief.amount,disbursed:true,received:false}
    }:dayOffice?{
      matter:appointmentMatter,names:['inspectDayCivilAppointment','verifyDayCivilAppointment'],
      rule:dayOffice.arrivedDay!=null?originalAuditRules.arrivedCivilAppointment:originalAuditRules.civilAppointment,stamp:'officeReceipt',fact:'officeFact',
      inspect:dayOffice.arrivedDay!=null?'原日拍已经实到的真人文职原任':'真人已正式颁行的同地文职原任',write:'只经原官制核册与原任后果，不能重任或改任',
      original:dayOffice.arrivedDay!=null?
        dayOffice.person+'第 '+dayOffice.arrivedDay+' 日实际抵'+dayOffice.destination+'；核册'+dayOffice.role+'的已颁原任，不重任。':
        dayOffice.person+'已经由原官制授'+dayOffice.role+'。只核同一原册。',
      apply:receipt=>{
        const out=global._offDayCivilAppointmentApply?.(ctx,dayOffice,receipt);
        if(out?.ok)phase.officeProof=out;
        return out?.ok?{ok:true,text:out.fact}:null;
      },
      ledger:{field:'文职原任核册',holder:dayOffice.person,office:dayOffice.role,alreadyAppointed:true,reappointed:false,
        ...(dayOffice.arrivedDay!=null?{arrivedDay:dayOffice.arrivedDay,destination:dayOffice.destination}:{})}
    }:granaryStart?{
      matter:granaryStartMatter,names:['inspectDayGranaryStart','startDayGranary'],rule:originalAuditRules.granaryStart,
      stamp:'granaryStartReceipt',fact:'granaryStartFact',
      inspect:'已颁的本方义仓原旨与确定银数、工期',write:'只足额实拨并原案立项，不能声称工竣或新生效果',
      original:'真人原旨：'+granaryStart.region+'义仓准立项，国库实拨 '+granaryStart.cost+
        ' 两，工期 '+granaryStart.duration+' 回合。只办这一项，不增设建筑收益。',
      apply:receipt=>{
        const out=TM.BuildingOrders.startOriginalGranary(ctx,granaryStart,receipt);
        if(out?.ok)phase.granaryStartProof=out;
        return out?.ok?{ok:true,text:out.fact}:null;
      },
      ledger:{field:'原旨义仓开工',paid:granaryStart.cost,duration:granaryStart.duration,completed:false}
    }:null;
    if(localRule){
      const {matter,names,rule,stamp,fact,inspect,write,original,apply,ledger}=localRule;
      tools.push({name:names[0],description:'只查'+inspect+'。',parameters:shape({matter:str}),handler(a,step){
        current(ctx);
        if(a.matter!==matter||phase[stamp])return invalid('无可调阅的这项原旨。');
        scope.readRound=step.round;
        return {ok:true,text:original,matters:[matter]};
      }});
      tools.push({name:names[1],effect:'runtime-write',description:'另轮'+write+'。',parameters:shape({matter:str}),async handler(a,step){
        current(ctx);
        if(a.matter!==matter||phase[stamp]||!Number.isSafeInteger(scope.readRound)||scope.readRound>=step.round)
          return invalid('须先另轮调阅同号原旨，不能补第二条收据。');
        const out=apply(step.receiptId);
        if(!out?.ok)return invalid('未能按照原旨和原账登记。');
        phase[stamp]=step.receiptId;scope[fact]=out.text;
        const reply=await send(originalAuditPacket(rule,{receipt:phase[stamp],claim:out.text,ledger}),
          {id:rule[0],maxTokens:160,temperature:0,signal:ref.signal},'audit');
        if(!acceptedReceiptCheck(reply,phase[stamp])){
          scope.auditFailed=true;return invalid('独立核对未认可原旨回执，不封存。');
        }
        const result=closeOriginalCase(matter,phase[stamp],out.text);scope.audited=result.ok===true;
        return result.ok?{ok:true,changed:true,text:out.text,matters:[matter]}:result;
      }});
    }
    if(dayQuota){
      const practice=R.Intake.nativeQuotaLesson;
      tools.push({name:'readDayQuotaLesson',description:'只看同类已核的办事方法（如有）。不能代替调本诏或核账，不读旧人事或旧数。',
        parameters:shape({matter:str}),handler(a){
          current(ctx);
          if(a.matter!==quotaMatter)return invalid('只核当前已确认的取士原案。');
          const text=usableNativeQuotaLesson(ref,practice)?'心得（仅经验）：'+practice.title+'。'+practice.tip:
            '本案无可引用的已核心得，仍按本案与原规矩办理。';
          return {ok:true,text,matters:[quotaMatter]};
        }});
      tools.push({name:'inspectDayQuota',description:'只调阅真人已颁的每科取士原额与新额。',
        parameters:shape({matter:str}),handler(a,step){
          current(ctx);
          const checked=quotaApi.trialView(ref.g,dayQuota.edict);
          if(a.matter!==quotaMatter||phase.quotaProof||!checked.proof)return invalid('无可调阅的原取士定额。');
          scope.quotaView={round:step.round,proof:checked.proof};
          return {ok:true,text:'原旨每科 '+dayQuota.before+' → '+dayQuota.after+' 人；未开科。',matters:[quotaMatter]};
        }});
      tools.push({name:'applyDayQuota',effect:'runtime-write',description:'另轮仅将原诏的确数写入每科名额原册，不开科、不录取。',
        parameters:shape({matter:str}),async handler(a,step){
          current(ctx);
          if(a.matter!==quotaMatter||phase.quotaProof||!scope.quotaView||scope.quotaView.round>=step.round)
            return invalid('须先另轮调阅同号取士原诏，不能补第二条回执。');
          const out=quotaApi.trialApply(ctx,dayQuota.edict,scope.quotaView.proof,quotaMatter,step.receiptId);
          if(!out?.ok)return invalid('未能按原旨写入每科取士名额。');
          const p=phase.quotaProof=out.proof,fact=quotaApi.trialFact(p),rule=originalAuditRules.quota;
          const reply=await send(originalAuditPacket(rule,{receipt:p.receipt,claim:fact,
            ledger:{field:'本期每科取士定额',before:p.before,after:p.after}}),
            {id:rule[0],maxTokens:160,temperature:0,signal:ref.signal},'audit');
          if(!acceptedReceiptCheck(reply,p.receipt)){
            if(chosen.quotaJudgement&&refusedReceiptCheck(reply,p.receipt)&&quotaApi.dayRetained(ref.g,p)){
              scope.quotaAdvisory=Object.freeze({round:step.round,receipt:p.receipt});
              return {ok:true,changed:true,text:'独立核账明确未同意 '+p.receipt+
                '；只提醒一次，原旨确数暂留未封。若裁判明断按原旨封存，另轮用 confirmDayQuotaJudgement 明示同案同号。',matters:[quotaMatter]};
            }
            scope.auditFailed=true;return invalid('独立核对未认可取士原回执，不封存。');
          }
          const closed=closeOriginalCase(quotaMatter,p.receipt,fact);
          scope.audited=closed.ok===true;
          return closed.ok?{ok:true,changed:true,text:fact,matters:[quotaMatter]}:closed;
        }});
      if(chosen.quotaJudgement)tools.push({name:'confirmDayQuotaJudgement',effect:'runtime-write',
        description:'仅在本窗收到同案同号的明确未同意提醒后，裁判可另轮明断只封原取士定额；不记独核、不开科。',
        parameters:shape({matter:str,receipt:str,judgement:{type:'string',enum:['force']}}),
        handler(a,step){
          current(ctx);
          const v=scope.quotaAdvisory,p=phase.quotaProof;
          if(a.matter!==quotaMatter||a.judgement!=='force'||!p||!v||a.receipt!==v.receipt||
             step.round<=v.round||scope.judgedQuota||!receiptId(step.receiptId)||step.receiptId===p.receipt||
             !quotaApi.dayRetained(ref.g,p))return invalid('没有可明断的本窗同号原据。');
          const closed=closeOriginalCase(quotaMatter,p.receipt,'裁判明断，未获独核同意；按原旨只封每科名额。');
          if(!closed.ok)return closed;
          scope.judgedQuota=Object.freeze({...quotaAuditSeal(ref.g,p,true),schema:1,mode:'judge-override',
            fromDay:win.fromDay,day:win.toDay,sequence:win.inferenceSeq+1,independentVerdict:'rejected',decision:step.receiptId});
          return {ok:true,changed:true,text:'裁判明断，未获独核同意。'+quotaApi.trialFact(p),matters:[quotaMatter]};
        }});
    }
    let wireError;
    const beforeWire=()=>{try{
      current(ctx);assertNoDrafts(ref.g);
      if(remembered&&api.dayMemory(ref.g,previous)!==remembered||
         recalled&&TM.Timeline.configuredDayReviewMemory(ref.g,earlierReview)!==recalled)
        throw message('REFEREE_SOURCE_CHANGED','前一日窗的公开记要已失去原据。');
      // These are optional readings of already settled accounts, not
      // this window's writers. Withdrawal removes only that old fact.
      if(reliefArrival&&!scope.reliefArrivalAnnal&&
         JSON.stringify(R.ReliefGrant.arrivalCandidate(ref.g,chosen.rolled,funding,chosen.reliefArrival))!==JSON.stringify(reliefArrival)){
        reliefArrival=null;phase.monthHistoryWithheld=true;
      }
      if(completion&&!scope.granaryCompletionAnnal&&
         JSON.stringify(TM.BuildingOrders.granaryCompletionCandidate(ref.g,chosen.rolled,previousWorks,chosen.granaryCompletion))!==JSON.stringify(completion)){
        completion=null;phase.monthHistoryWithheld=true;
      }
      if(ruling){
        const retained=scope.caseStory?TM.Timeline.configuredDayRulingAnnalRetained(ref.g,ruling,scope.caseStory):
          JSON.stringify(TM.Timeline.configuredDayRulingAnnalCandidate(ref.g,earlierReview,win))===JSON.stringify(ruling);
        if(!retained)throw message('REFEREE_SOURCE_CHANGED','待入史的真人原批已失去原据。');
      }
    }catch(error){wireError=error;throw error;}};
    async function send(conv,opts,stage='judge',checkMaterial){
      beforeWire();
      let recalledCivil=false;
      const first=neutral&&!chosen.worldMeasures&&!chosen.gameAppointment&&!chosen.rolled&&!chosen.verdict&&!chosen.daySong&&!ruling&&!remembered&&!recalled&&
        stage==='judge'&&opts.id==='referee-turn'&&conv.messages.length===1&&conv.messages[0].role==='user'&&
        (R.PublicHistory.hasLegacyCivilRecall(ref.g)||R.PublicHistory.hasNativeMonthRecap(ref.g)||
         R.PublicHistory.hasPendingReliefRecap(ref.g)||R.PublicHistory.hasOpenReliefThreads(ref.g));
      const wireOpts=first?{...opts,_prepareConfiguredDayRecall:async()=>{
        const history=R.PublicHistory;
        // Both optional readers recheck the real primary/mirror. A failed
        // reader omits its own past facts without vetoing this window.
        const ready=await Promise.all([
          Promise.all([history.prepareLegacyCivilRecall(ref.g,true,true).catch(()=>null),
            history.prepareLegacyCivilRecall(ref.g,true).catch(()=>null)])
            .then(([board,civil])=>()=>history.civilRecallParts(board,civil).join('\n')),
          history.prepareNativeMonthRecap(ref.g).catch(()=>null),
          history.prepareOpenReliefThreads(ref.g).catch(()=>null)
            .then(thread=>thread||history.preparePendingReliefRecap(ref.g).catch(()=>null))
        ]);
        return ()=>ready.map(f=>f?.()).filter(Boolean).join('\n');
      },_configuredDayRecallSent:()=>{recalledCivil=true;}}:chosen.gameAppointment&&scope.gameAppointmentRead&&stage==='judge'
        ?{...opts,_prepareConfiguredDayRecall:()=>scope.gameAppointmentRead,_configuredDayRecallSent:()=>{}}
        :opts;
      const packet=neutral&&stage==='judge'?withoutCivilPrelude(conv,docket):conv;
      let reply=await configuredCall(ref,packet,wireOpts,checkMaterial?()=>{beforeWire();checkMaterial();}:beforeWire);
      if(recalledCivil)reply=neutralRecapAnswer(reply,allowed,covered);
      beforeWire();
      // A separately offered practice is not an authorization or a
      // condition of the completed world decision. Its refusal sends no
      // further request and cannot take back an already verified levy.
      const terminal=stage==='lesson'?null:rejectedConfiguredProvider(ref,reply,stage);
      if(terminal){wireError=terminal;throw terminal;}
      return reply;
    }
    const recaps=[remembered,recalled].filter(Boolean).join('\n');
    const judge=R.createRun({docket,tools,call:send,signal:ref.signal,
      callOptions:{id:'referee-turn',maxTokens:900},limits:{calls:14,tokens:20000,ms:4*60*1000},
      ...(closeout?{closeoutCorrection:{id:closeout,tool:'recordDayCloseout',
        ready:()=>!scope.auditFailed&&caseReceipts.size===actualCases.length&&faceReceipts.size===faces.length,hint:()=>
        '【收工补交】已核各案，不重办。若确认提交，只调用一次 recordDayCloseout，matter 为 '+closeout+
        '，receipts 仅用本窗原案回执 '+actualCases.map(row=>caseReceipts.get(row.id)).join('、')+
        '。如果你明确决定仅封已有原凭、不添记要，用同一调用加 disposition: receipts-only；不重新办理原案。'}}:{}),
      gate:()=>{beforeWire();if(scope.auditFailed)throw message('REFEREE_INCOMPLETE','本日窗的独立核对未通过，不封存。');return '';},
      system:(project&&review?'只核已走日窗、这项公开学堂和这条到期原提醒。学堂先 inspectDaySchool、另轮 advanceDaySchool，再另轮用正式回执原文 closeMatter 独立核账。原提醒先 inspectDayReview，另轮 acknowledgeDayReview 独立核对，只记签收，不判案。五面各用 closeMatter 和固定核阅语「'+covered+'」。全部核齐后用 recordDayCloseout 交两个各自独立核准的原回执号。两个都要核完，不得造新事项、不完工、不拨款。':
        project?'你只核已经走过的日窗及唯一已确认的公开'+lane.title+'。此案先 '+lane.inspect+'，另轮 '+lane.advance+
        '，再另轮用原回执文字 closeMatter。其余五面用 closeMatter 和固定核阅语「'+covered+'」。五面和'+lane.title+
        '核完后，务必另用 recordDayCloseout 在收工件引用独立核准的'+lane.title+'回执号。不可新增其他政务、完工、拨款。':
        review?'只核已走日窗和唯一到期的公开原提醒。先 inspectDayReview，另轮 acknowledgeDayReview。独立核对通过才签收；绝不判案。五面用 closeMatter 和固定核阅语「'+covered+'」。':
        springMarket?'只核真人已颁的一州三日春市。先 inspectDaySpringMarket，另轮 openDaySpringMarket，仅在地方原账登记期限与岁入乘数，不收不拨库款，不改民心。五面用 closeMatter 和固定核阅语「'+covered+'」。':
        landRelief?'只核已走日窗和真人已颁的一州免田赋。先 inspectDayLandTax，另轮 applyDayLandTax，只登记原旨，不拨钱粮、不免其他税。五面用 closeMatter 和固定核阅语「'+covered+'」。':
        dayRelief?'只核已走日窗和本位颁下的太仓赈银原旨。先 inspectDayRelief，另轮 fundDayRelief 只记太仓实拨和原转运单，不报到账。五面用 closeMatter 和固定核阅语「'+covered+'」。':
        dayOffice?(dayOffice.arrivedDay!=null?'只核已经走过的日窗及本位已颁、确已实到的一项文职原任。':
          '只核已经走过的日窗及本位已颁的一项同地文职原任。')+'先 inspectDayCivilAppointment，另轮 verifyDayCivilAppointment；不得重任、代署、调职、拨款或代造抵任。五面用 closeMatter 和固定核阅语「'+covered+'」。':
        dayQuota?'只核已走日窗和本位已颁每科取士原诏。先 inspectDayQuota，另轮 applyDayQuota，只记原额新额，不开科、不录取。五面用 closeMatter 和固定核阅语「'+covered+'」。':
        granaryStart?'只核已走日窗与原旨定银、定工期的一件义仓。先 inspectDayGranaryStart，另轮 startDayGranary；只报实际付银与立项，未开仓、未完工。五面用 closeMatter 和固定核阅语「'+covered+'」。':
        granary?'只核已走日窗和本位已颁的义仓缓办原案。先 inspectDayGranary，另轮 deferDayGranary，只记缓办。不建设、不拨款，其他五面用 closeMatter 和固定核阅语「'+covered+'」。':'你只核已经走过的日窗。本窗没有政令、人物、账目或新事实可供裁断；如有前窗记要，只作过去事实参阅。五个面分别用 closeMatter 和固定核阅语「'+covered+'」收束。不可报告天下无事或已办理其他政务。')+(closeout&&!project?
        '各原案与五面核毕后，用 recordDayCloseout 只交本窗独立核准的原案回执；不引五面回执、前情或拟定事实。':'')+
        (chosen.worldMeasures?' 本次另允许办理一项局内公开独立记量事务：登记、更订、给它定义一次固定增减办法，或运行已生效的同名办法。先查名，另轮才办理；定义不等于运行。不代办其他政务，可以不动册。':'')+
        (chosen.gameAppointment?' 另许可从公开政务册授一人一项限期文职实缺任命权。先 inspectGameAppointments，另轮 grantGameAppointment；本窗只授权，不代当事任命。可以不授。':''),
      firstMessage:'已走日序 '+win.fromDay+' 至 '+win.toDay+'，原回合 '+win.turn+'。'+
        (recaps?'\n'+recaps+'\n':'')+(chosen.worldMeasures?'\n本局现可调阅的记量名：'+
          (R.WorldMeasures.names(ref.g).join('、')||'无')+'。每窗最多办理一项独立记量，不改原账。\n':'')+(project&&review?'只核这五面、一项原在办学堂和一条到期原提醒：':project?'只核这五面和一份原在办'+lane.title+'：':review?'只核这五面和一条到期原提醒：':granary?'只核这五面和一项原义仓缓办：':landRelief?'只核这五面和一项本方原定田赋减免：':springMarket?'只核这五面和一项原旨春市：':dayQuota?'只核这五面和一项原旨取士定额：':dayRelief?'只核这五面和一项原旨太仓赈款：':dayOffice?'只核这五面和一项已颁原文职任命：':granaryStart?'只核这五面和一项原旨确定的义仓营造：':'只核这五个面：')+'\n'+docket.render()});
    let answer;
    try{answer=await judge.go();}catch(error){throw wireError||error;}
    if(wireError)throw wireError;
    beforeWire();
    if(answer?.stop?.reason==='closeout-unverified')
      throw message('REFEREE_MEMO_UNVERIFIED','原案已核，但未交可核收工回执，本日窗未提交；原案仍可走普通推演。');
    if(answer?.stop?.reason!=='done'||docket.summary().closed!==faces.length+actualCases.length+(closeout?1:0)||
       closeout&&!scope.closeout||project&&!scope.audited||
       review&&(!scope.reviewAudited||!phase.reviewStamp)||granary&&(!scope.audited||!phase.granaryReceipt)||landRelief&&(!scope.audited||!phase.landTaxReceipt)||springMarket&&(!scope.audited||!phase.marketReceipt)||
       dayQuota&&(!phase.quotaProof||!scope.audited&&!scope.judgedQuota)||dayRelief&&(!scope.audited||!phase.reliefReceipt||!phase.reliefProof)||
       dayOffice&&(!scope.audited||!phase.officeReceipt||!phase.officeProof)||
       granaryStart&&(!scope.audited||!phase.granaryStartReceipt||!phase.granaryStartProof))
      throw message('REFEREE_INCOMPLETE','日窗必核事项或原据记要未齐，不能封存。');
    const checked=faces.map(face=>faceReceipts.get(face.id));
    if(checked.some(r=>!r)||new Set(checked).size!==faces.length)
      throw message('REFEREE_MEMO_INVALID','五面核阅没有完整且唯一的本窗回执，日窗未封存。');
    const visible=project||review?[
      ...(project?[{id:proof().receipt,text:api.trialFact(proof())}]:[]),
      ...(review?[{id:phase.reviewStamp.receipt,text:readFact}]:[])]:
      granary?[{id:phase.granaryReceipt,text:scope.buildingFact}]:landRelief?[{id:phase.landTaxReceipt,text:scope.landTaxFact}]:springMarket?[{id:phase.marketReceipt,text:scope.marketFact}]:
      dayQuota?(scope.audited?[{id:phase.quotaProof.receipt,text:quotaApi.trialFact(phase.quotaProof)}]:[]):
      dayRelief?[{id:phase.reliefReceipt,text:scope.reliefFact}]:
      dayOffice?[{id:phase.officeReceipt,text:scope.officeFact}]:
      granaryStart?[{id:phase.granaryStartReceipt,text:scope.granaryStartFact}]:ruling?[{id:ruling.receipt,text:ruling.text}]:
      [...(reliefArrival?[{id:reliefArrival.receipt,text:reliefArrival.fact}]:[]),
       ...(completion?[{id:completion.receipt,text:completion.fact}]:[])];
    // No independent ranking is possible without a single visible original.
    // Retain the actual five-face closeout and any separately pre-signed
    // local consequence, not a made-up entry or made-up historian response.
    // The real rollover and the named historic choice keep their prior path.
    let compilation;
    const historicalMode=global.P?.conf?.gameMode;
    const isHistoricalMode=mode=>['light_hist','strict_hist'].includes(mode);
    const strictPerson=!!dayOffice&&isHistoricalMode(historicalMode);
    const checkPerson=()=>{
      try{
        return historicalMode===global.P?.conf?.gameMode?
          R.PublicHistory.checkedOfficePerson(ref.g,dayOffice,phase.officeProof,win.toDay):null;
      }catch(_){return null;} // Optional historic context, never a second office action.
    };
    const personCheck=strictPerson?checkPerson():null;
    if(strictPerson&&!personCheck)phase.annalReceiptOnly=true;
    else if(visible.length||chosen.rolled&&!phase.monthHistoryWithheld||chosen.daySong){
      const opts={id:'referee-chronicle',maxTokens:160,temperature:0,signal:ref.signal};
      const included=[reliefArrival,completion].filter(Boolean);
      const changed=()=>included.some(row=>row!==reliefArrival&&row!==completion)||
        (dayOffice&&historicalMode!==global.P?.conf?.gameMode&&isHistoricalMode(global.P?.conf?.gameMode))||
        (strictPerson&&JSON.stringify(personCheck)!==JSON.stringify(checkPerson()));
      let withheld=false;
      const wireMaterial=()=>{
        if(!changed())return;
        withheld=true;
        throw message('AI_STALE_WORLD','本次史官待送材料中有过往原据已撤回，未交旧文。');
      };
      const room=()=>chosen.wireLimit-chosen.wireAttempts>=(chosen.relay?2:1);
      const previousFiled=visible.length>0&&db?.hasConfiguredPriorFolio?.(chosen.archiveFence);
      const stillHere=()=>{try{return current(ctx)===ref;}catch(_){return false;}};
      const preparePrevious=async()=>{
        let timer;
        try{
          const prior=await Promise.race([db.verifyConfiguredPriorFolio(chosen.archiveFence,stillHere),
            new Promise(resolve=>{timer=setTimeout(()=>resolve(null),350);})]);
          return prior?()=>{
            try{
              if(!stillHere())return null;
              const fresh=R.PublicHistory.filedHistorianEnd(ref.g,win.toDay,prior.sequence);
              return fresh?.proof===prior.proof?{day:prior.day,ending:prior.ending}:null;
            }catch(_){return null;}
          }:null;
        }catch(_){return null;}
        finally{clearTimeout(timer);}
      };
      async function compile(correction=false){
        try{
          return await send(summaryFor(ref,{visible,personCheck,previousFiled},correction),
            {...opts,maxRetries:0,retryBudget:global._aiCreateRetryBudget({maxAttempts:1}),
              ...(previousFiled?{_prepareConfiguredDayRecall:preparePrevious,_configuredDayRecallSent:()=>{}}:{})
            },'chronicle',wireMaterial);
        }catch(error){
          if(!withheld)throw error;
          beforeWire(); // Do not confuse a true change in current write authority with a withheld old fact.
          return null;
        }
      }
      // The judge and independent account checks are already complete.
      // An optional storyteller cannot exhaust their agreed budget, undo
      // valid decisions for a temporary outage, or invent a successful reply.
      const started=room(),order=started?await compile():null;
      const unreadable=historianUnreadableReply(order);
      phase.annalUnavailable=!started||historianTemporarilyUnavailable(order);
      if(!withheld&&!phase.annalUnavailable&&!unreadable&&order?.ok!==true)
        throw message('REFEREE_STORY_UNVERIFIED','未能取得本日窗的史官答复。');
      let candidate=!changed()&&orderCandidate(order),selected=parseOrder(candidate,visible);
      // One tool-free correction only for a received response: no replay
      // for unavailable history, and an approved relay may cost two sends.
      if((order?.ok===true||unreadable)&&!selected&&!changed()&&visible.length&&room()){
        const again=await compile(true);
        candidate=!changed()&&orderCandidate(again);
        selected=parseOrder(candidate,visible);
      }
      phase.annalReceiptOnly=!selected;
      // The reply arranges a body; only already-verified source types may
      // supply its words. Keep no drafted prose or duplicate ledger in saves.
      const nativeOriginal=dayQuota?phase.quotaProof.receipt:landRelief?phase.landTaxReceipt:springMarket?phase.marketReceipt:
        dayOffice?phase.officeReceipt:null;
      const oneComposition=scope.audited&&nativeOriginal&&selected?.length===1&&selected[0].id===nativeOriginal;
      if(oneComposition||selected?.length&&included.length===selected.length&&
         selected.every(row=>included.some(source=>source.receipt===row.id))){
        compilation=Object.freeze({style:candidate.style,order:Object.freeze(selected.map(row=>row.id))});
      }
      // Only the still valid sources below can get original annal marks.
    }
    if(project){
      const p=proof();
      if(!p||p.after!==p.before+2||p.matter!==matter)
        throw message('REFEREE_RESULT_INVALID','日窗'+lane.title+'回执未按原数核定。');
      phase.seal=Object.freeze({schema:1,campaign:ref.campaign,timeline:ref.timeline,actor:p.actor,side:p.side,
        project:p.id,region:p.region,turn:win.turn,monthlySeq:win.monthlySeq,fromDay:win.fromDay,toDay:win.toDay,
        inferenceSeq:win.inferenceSeq+1,matter,receipt:p.receipt,before:p.before,after:p.after});
      ref.g._refereeDayProjectReceipt=phase.seal;
    }
    if(ruling){
      scope.caseStory=TM.Timeline.stageConfiguredDayRulingAnnal(ref.g,earlierReview,win,ruling);
      if(!scope.caseStory)throw message('REFEREE_SOURCE_CHANGED','待入史的真人原批未能按原据登记。');
      scope.caseStorySource=ruling;
    }
    if(completion){
      scope.granaryCompletionAnnal=TM.BuildingOrders.fileGranaryCompletion(ref.g,win,completion);
      if(!scope.granaryCompletionAnnal)throw message('REFEREE_SOURCE_CHANGED','义仓工竣无法按工程原据登记。');
      scope.granaryCompletionSource=completion;
    }
    if(reliefArrival){
      scope.reliefArrivalAnnal=R.ReliefGrant.fileArrival(ref.g,win,reliefArrival);
      if(!scope.reliefArrivalAnnal)throw message('REFEREE_SOURCE_CHANGED','史官未能按赈银本月原账存证。');
      scope.reliefArrivalSource=reliefArrival;
    }
    if(dayQuota){
      const p=phase.quotaProof,stamp=quotaOriginalStamp(ref.g,p.id);
      if(!stamp||Object.hasOwn(stamp,'independent')||Object.hasOwn(stamp,'judgeOverride')||!quotaApi.dayRetained(ref.g,p))
        throw message('REFEREE_SOURCE_CHANGED','取士原制度和原日序不能同封。');
      if(scope.judgedQuota){
        stamp.judgeOverride=scope.judgedQuota;
        phase.quotaJudgement=true;
      }else{
        scope.quotaAudit=Object.freeze({...quotaAuditSeal(ref.g,p,true),schema:3,
          fromDay:win.fromDay,day:win.toDay,sequence:win.inferenceSeq+1});
        stamp.independent={...scope.quotaAudit};
        const rule=R.Intake.nativeQuotaLesson,evidence={...rule,matter:p.matter,receipt:p.receipt,source:p.id};
        const candidate=scope.closeout?.quotaLesson&&lessonCandidate(ref.g,ref.turn,evidence,ref.p);
        if(candidate&&chosen.wireLimit-chosen.wireAttempts>=(chosen.relay?2:1)){
          const answer=await send(lessonCheck(candidate,evidence),{id:'referee-lesson-check',maxTokens:160,temperature:0,
            signal:ref.signal,maxRetries:0,retryBudget:global._aiCreateRetryBudget({maxAttempts:1})},'lesson');
          if(acceptedReceiptCheck(answer,p.receipt)&&
             JSON.stringify(lessonCandidate(ref.g,ref.turn,evidence,ref.p))===JSON.stringify(candidate)&&
             quotaApi.dayRetained(ref.g,p)&&sameQuotaAudit(stamp.independent,scope.quotaAudit)){
            scope.nativeLesson=Object.freeze({...candidate,schema:2,route:'native-day-quota',timeline:ref.timeline,
              actor:ref.actor,side:ref.faction,fromDay:win.fromDay,day:win.toDay,sequence:win.inferenceSeq+1,
              recordedBy:scope.closeout.witness});
            stamp.nativeLesson=Object.freeze({schema:1,practice:rule.practice,receipt:p.receipt,
              recordedBy:scope.closeout.witness,sequence:win.inferenceSeq+1});
            ref.g._refereeLessons=(ref.g._refereeLessons||[]).concat(scope.nativeLesson);
          }
        }
      }
    }
    if(chosen.verdict){
      // The original author, memorial and response are local. Apply this
      // already human-signed choice only after there will be no more wires.
      applyLocalRejection(ctx);
      scope.localVerdictProof=global._memConfiguredDayVerdictPersistence?.(ref.g,ref.turn,chosen.verdict);
      if(!scope.localVerdictProof)throw message('REFEREE_SOURCE_CHANGED','本地原批的原件或后果未落实，未提交。');
    }
    // Store only typed references, never the complaint, project, model
    // prose or a claim that an unreported matter did not occur.
    const rollover=remembered&&previous?.rollover?previous.rollover:null;
    if(rollover){
      const m=previous.memo;
      scope.schoolCarry=Object.freeze({schema:1,campaign:ref.campaign,timeline:ref.timeline,actor:ref.actor,side:ref.faction,
        turn:ref.turn,priorTurn:m.turn,project:m.project,receipt:m.receipt,priorSequence:m.inferenceSeq,
        boundary:rollover.day,day:win.toDay,sequence:win.inferenceSeq+1,month:rollover.month,monthReceipt:rollover.receipt});
      ref.g._refereeMonthSchoolCarry=scope.schoolCarry;
    }
    const source=project?{kind:lane.kind,matter,receipt:proof().receipt,
      ...(review?{pairedReview:{matter:reminder,receipt:phase.reviewStamp.receipt}}:{})}:review?{kind:'review',matter:reminder,receipt:phase.reviewStamp.receipt}:
      granary?{kind:'granary-deferred',matter:building,receipt:phase.granaryReceipt}:
      landRelief?{kind:'land-tax',matter:taxMatter,receipt:phase.landTaxReceipt}:
      springMarket?{kind:'spring-market',matter:marketMatter,receipt:phase.marketReceipt}:
      dayQuota?{kind:scope.judgedQuota?'exam-quota-judged':'exam-quota',matter:quotaMatter,receipt:phase.quotaProof.receipt}:
      dayRelief?{kind:'relief-funds',matter:reliefMatter,receipt:phase.reliefReceipt}:
      dayOffice?{kind:dayOffice.arrivedDay!=null?'arrived-civil-appointment':'civil-appointment',matter:appointmentMatter,receipt:phase.officeReceipt}:
      granaryStart?{kind:'granary-start',matter:granaryStartMatter,receipt:phase.granaryStartReceipt}:
      ruling?{kind:'ruling',matter:'p/'+ref.turn+'/closeout/day-case',receipt:ruling.receipt}:
      reliefArrival&&completion?{kind:'native-month-annals',matter:'p/'+ref.turn+'/closeout/day-relief-arrival',receipt:reliefArrival.receipt,
        pairedConstruction:{kind:'granary-completion',matter:'p/'+ref.turn+'/closeout/day-granary-completion',receipt:completion.receipt}}:
      reliefArrival?{kind:'relief-arrival',matter:'p/'+ref.turn+'/closeout/day-relief-arrival',receipt:reliefArrival.receipt}:
      completion?{kind:'granary-completion',matter:'p/'+ref.turn+'/closeout/day-granary-completion',receipt:completion.receipt}:
      chosen.verdict?.kind==='opening-court'?{kind:'opening-court',matter:'p/'+ref.turn+'/closeout/day-opening-court',receipt:null}:
      chosen.verdict?{kind:'local-rejection',matter:'p/'+ref.turn+'/closeout/day-local-rejection',receipt:null}:
      rollover?{kind:'school-carry',matter:'p/'+ref.turn+'/closeout/day-school-carry',receipt:scope.schoolCarry.receipt}:
      scope.worldMeasure?{kind:'world-measure',matter:scope.worldMeasure.matter,receipt:scope.worldMeasure.receipt}:
      scope.gameAppointment?{kind:'game-appointment-authority',matter:scope.gameAppointment.matter,receipt:scope.gameAppointment.receipt}:
      {kind:'facets',matter:'p/'+ref.turn+'/closeout/day-note',receipt:null};
    // No prompt, tool, second payment or public narrative for this receipt.
    if(chosen.nativeSalary)scope.salary=R.PublicHistory.stageNativeSalary(ref.g,win,chosen.rolled,chosen.nativeSalary);
    if(chosen.nativeCentral)scope.central=R.PublicHistory.stageNativeCentralMonth(ref.g,win,chosen.rolled,chosen.nativeCentral);
    if(chosen.nativeMint)scope.mint=R.PublicHistory.stageNativeMintMonth(ref.g,win,chosen.rolled,chosen.nativeMint);
    Object.assign(scope,appendDayNote(ref,win,source,checked,scope.closeout,compilation));
    phase.closeoutReceiptOnly=scope.closeout?.receiptOnly===true;
    if(landRelief||springMarket){
      scope.civilAnnal=R.PublicHistory.stageNativeCivilAnnal(ctx,source.kind,(landRelief||springMarket).edict,
        win,source.matter,source.receipt);
      if(!scope.civilAnnal)throw message('REFEREE_SOURCE_CHANGED','合法民生原据未能入史，日窗不封存。');
    }
    if(dayOffice){
      scope.officeAnnal=R.PublicHistory.stageNativeOfficeAnnal(ctx,win,source);
      if(!scope.officeAnnal)throw message('REFEREE_SOURCE_CHANGED','官职原据不能按史官收工存证，日窗不封存。');
    }
    scope.phase='verified';
    // The native clock consumes the exact token, then the original dual-slot
    // commit decides whether this cursor is durable. Never advance the date.
    if(!TM.Clock.stageInferenceCompletion(ref.g,win))
      throw message('REFEREE_TRIAL_CLOCK','原日窗在封存前已改变。');
    chosen.clockPhase.staged=true;
    ctx.meta.clockInferenceMarked=true;
    if(scope.closeout?.stateBoard){
      scope.nativeStateBoard=R.StateBoard?.stage(ref.g,scope.civilAnnal,scope.note);
      phase.nativeStateBoard=scope.nativeStateBoard?'recorded':'unavailable';
    }
    if(scope.closeout?.openThread){
      scope.openReliefThread=R.StateBoard?.stampThread(ref.g,scope.note);
      phase.openReliefThread=scope.openReliefThread?'recorded':'unavailable';
    }
    if(compilation){
      const bookBefore=ref.g._refereeDayBodies;
      scope.nativeDayBody=R.PublicHistory.fileNativeDayBody(ref.g,scope.note);
      if(!scope.nativeDayBody)phase.annalReceiptOnly=true;
      else if(strictPerson)scope.strictOfficeFolio={mode:historicalMode,personCheck,
        bookBefore,bookAfter:JSON.stringify(ref.g._refereeDayBodies)};
    }
    beforeWire();
  }
  async function run(ctx) {
    const ref = current(ctx);
    const council=(ref.offline||ref.configured)&&originalCouncilGate(ref.g,!!ref.configured);
    if(council)throw message('REFEREE_ORIGINAL_COUNCIL',council.reason);
    if (turns.has(ctx) || ctx.meta.clockDriven || ref.txn.postTurnCourt)
      throw message('REFEREE_TRIAL_SCOPE', '本次裁判不可重跑，不接日拍或后朝');
    const tag = {phase:'running',
      councilSkipBasis:(ref.offline||ref.configured)?global.refereeSongCouncilSkipBasis?.(ref.g,!!ref.configured):null,
      configuredCouncil:ref.configured?global.configuredSongCouncilProof?.(ref.g):null};
    turns.set(ctx, tag);
    if(ref.offline){courierRounds.set(ref.g,ctx);tag.arrivals=[];}
    const apply = TM.Endturn.AI && TM.Endturn.AI.apply;
    if (!apply || !apply.advancePoliticalLedger || !apply.settlePoliticalLedger)
      throw message('REFEREE_PRELUDE_MISSING', '原政治与行动账入口未装载');
    const acts = ctx.input.edictActions;
    if (acts && Object.values(acts).some(x => !Array.isArray(x) || x.length))
      throw message('REFEREE_UNSUPPORTED_ORDER', '本试验尚无此玩家批令的独立写口；未交原批写回补办');
    const time = TM.SimTime && TM.SimTime.read(ref.g);
    if (!time || !time.pending || time.pending.fromTurn !== ref.turn || time.pending.kind === 'monthly')
      throw message('REFEREE_TRIAL_CLOCK', '未取得传统回合的原时段凭据');
    const requested=ref.offline?.lessonRemoval?.();
    if(requested){
      const live=R.Intake.playerLessonSource(ref.g,R.Pending.playerSeat(ref.g));
      if(requested.turn!==ref.turn||live!==requested.row||JSON.stringify(live)!==requested.proof)
        throw message('REFEREE_SOURCE_CHANGED','待移除心得的原凭据已变，未移除');
      ref.g._refereeLessons=ref.g._refereeLessons.filter(row=>row!==live);
      tag.removedLesson=requested;
    }
    if(ref.offline||ref.configured)R.Civic?.examPlaces?.registerTrial?.(ctx);
    if(ref.offline)tag.dispatched=R.Civic?.edictTransit?.registerTrial?.(ctx);
    apply.advancePoliticalLedger(true);
    const staged = R.Intake.prepare(null,ctx), reserved = R.Intake.reserved(staged.intake,ref.g);
    if (!R.Intake.coversOrders(staged.intake,ctx.input.edicts))
      throw message('REFEREE_UNSUPPORTED_ORDER', '现有令未全部获得公开原号，不能漏案收工');
    apply.settlePoliticalLedger(staged.intake);
    async function reviewOriginal(kind,material,live){
      const rule=originalAuditRules[kind];
      if(!rule)return false;
      let result;
      try{
        result=await guardedCall(originalAuditPacket(rule,material),{id:rule[0],maxTokens:160,temperature:0,signal:ref.signal},null,live);
      }catch(_){
        current(ctx); // Preserve native abort and do not turn stale input into a received verification.
        return false;
      }
      current(ctx);
      return live()&&acceptedReceiptCheck(result,material.receipt);
    }
    const a = R.Intake.prepare(null,ctx,ref.offline||ref.configured?reviewOriginal:null), finalReserved = R.Intake.reserved(a.intake,ref.g);
    if (reserved.size !== finalReserved.size || [...reserved].some(([k,v]) => finalReserved.get(k) !== v) ||
        !R.Intake.coversOrders(a.intake,ctx.input.edicts))
      throw message('REFEREE_SOURCE_CHANGED', '原队列结算后案据变化，须重核');
    const packs=R.Intake.ruleCatalogue(a.intake),lessons=R.Intake.lessonCatalogue(a.intake);
    const instructions = '你是本期的裁判，只能用具名工具办原案。不得虚构案件、金额、职权、官员、授意或效果。' +
      '先通盘，再逐件调卷，动账前另轮先看；写后按真实回执逐字结账。' +
      '五个面都要结：无实账时只说本面本期未见可核事务并按工具格式说明缘由；有回执照真回执核面。' +
      '尚无写主的公文只调卷和留案，不冒充办妥；登记决定没结则不能收工。' +
      (a.docket.items().some(x=>x.kind==='royalNotice')?'本人已签原议只调原回执、另轮核阅；不得再选，不进公开史。':'') +
      (a.docket.items().some(x=>x.kind==='rulingNotice')?'真人已处置的弹章只核本人原批；不得重审、加判或新作回执。':'') +
      (a.tools.some(t=>t.name==='acknowledgeDueReview')?'公开到期弹章可另轮签收提醒，原案仍待决，不当作已办。':'') +
      (a.tools.some(t=>t.name==='reportEdictInTransit')?'本期原交驿可另轮留经核的在途回报，不列作送达或已办。':'') +
      '办事只通过工具，文字不是动作。不写史记，不提交旧模式的字段。'+
      (packs.length?'\n官方规矩（readRulePack 按案展开；不代替调卷）：'+packs.map(x=>x.id+'「'+x.title+'」·'+x.when).join('；'):'') +
      (lessons.length?'\n本局心得（仅经验，readLesson 按案展开）：'+lessons.map(x=>x.id+'「'+x.title+'」·'+x.when).join('；'):'');
    const previous=ref.configured?configuredRecall(ref):null;
    if(ref.configured)tag.configuredRecall=JSON.stringify(previous);
    const remembered=ref.offline?closeoutRecall(ref):previous?.text||'';
    const input = '第'+ref.turn+'回合，日序 '+time.pending.fromDay+' 至 '+time.pending.toDay+
      '。先说明优先次序，再逐件核办。'+
      (remembered?'\n本局已核公开记要（往事，不代替现案或现值）：\n'+remembered:'')+'\n案单：\n'+a.docket.render();
    const disclosure=R.Intake.replayGuard(a.docket),modelScope={docket:a.docket};
    let originalWireError;
    const guardedCall = async (conv, opts, expected, auditLive) => {
      function assertWire(){
        current(ctx);
        const councilNow=(ref.offline||ref.configured)&&originalCouncilGate(ref.g,!!ref.configured);
        if(councilNow)throw message('REFEREE_ORIGINAL_COUNCIL',councilNow.reason);
        if(tag.configuredCouncil&&global.configuredSongCouncilProof?.(ref.g)!==tag.configuredCouncil)
          throw message('REFEREE_ORIGINAL_COUNCIL','本回合本人原议回执已改变，未提交。');
        if(tag.councilSkipBasis&&global.refereeSongCouncilSkipBasis?.(ref.g,!!ref.configured)!==tag.councilSkipBasis)
          throw message('REFEREE_ORIGINAL_COUNCIL','关闭史事的原议凭据改变，本回合未提交');
        if(tag.dispatched&&!R.Civic?.edictTransit?.trialRetained(ref.g,tag.dispatched))
          throw message('REFEREE_SOURCE_CHANGED','本回合原交驿凭据改变，未提交');
        if(!removedLessonRetained(ref,tag.removedLesson))
          throw message('REFEREE_SOURCE_CHANGED','待移除心得或原依据已变，未提交');
        if(auditLive&&!auditLive())
          throw message('REFEREE_SOURCE_CHANGED','独立核账的本案原据已变');
        if(ref.configured&&JSON.stringify(configuredRecall(ref))!==tag.configuredRecall)
          throw message('REFEREE_SOURCE_CHANGED','上期公开核账原据已变，不再沿用本次记要');
        if(!disclosure?.visible() || (ref.offline&&!expected&&remembered!==closeoutRecall(ref)) || (expected &&
           JSON.stringify(expected)!==JSON.stringify(R.Intake.trialSummary(a.intake,modelScope))))
          throw message('AI_STALE_WORLD','原案、可见范围或记要改变，不再发送旧依据');
      }
      function beforeWire(){
        try{assertWire();}
        catch(e){
          // The reusable loop folds thrown transport errors into a generic
          // stop. Preserve only our own original-evidence guard failure.
          if(ref.offline&&rollbackCause(e)==='original-changed')originalWireError=e;
          throw e;
        }
      }
      beforeWire();
      ref.offline?.progress?.(expected ? 'chronicle' : 'judge');
      if(ref.offline&&!expected&&!auditLive&&ref.offline.caseProgress){
        beforeWire();
        const status=R.Intake.playerDocketProgress(a.intake,modelScope);
        if(status)ref.offline.caseProgress(status);
        beforeWire(); // a presentation callback is not authority to send stale material
      }
      let reply;
      if(ref.offline)reply=await ref.offline.model(conv,opts);
      else reply=await configuredCall(ref,conv,opts,beforeWire);
      if(reply?.error?.code!=='stale-world')beforeWire();
      const terminal=rejectedConfiguredProvider(ref,reply,auditLive?'audit':expected?'chronicle':'judge');
      if(terminal){originalWireError=terminal;throw terminal;}
      return reply;
    };
    function ensureAuditsAvailable(){
      if(!R.Intake.exhaustedOriginalAudit(a.intake,modelScope))return;
      const error=message('REFEREE_AUDIT_INCOMPLETE','原实账独立核账用尽核退，本回合未提交');
      auditRollbacks.add(error);
      throw error;
    }
    const run = R.createRun({system:instructions,firstMessage:input,docket:a.docket,tools:a.tools,
      call:guardedCall, callOptions:{id:'referee-turn',maxTokens:2400}, signal:ref.signal,
      limits:{calls:60,tokens:70000,ms:12*60*1000},
      gate:() => { current(ctx); ensureAuditsAvailable(); return ''; }});
    let got;
    try{got=await run.go();}
    catch(e){throw originalWireError||e;}
    current(ctx);
    if(originalWireError)throw originalWireError;
    ensureAuditsAvailable();
    if (!got || !got.stop || got.stop.reason !== 'done')
      throw message('REFEREE_INCOMPLETE','裁判未核完全部必审面与实账，本回合没有提交');
    const summary = R.Intake.trialSummary(a.intake,modelScope);
    const confirmedOrder=ref.configured?.order;
    if(confirmedOrder&&!summary.examSettlements.some(({proof})=>proof.id===ref.configured.paper&&
      proof.before===confirmedOrder.before&&proof.after===confirmedOrder.after))
      throw message('REFEREE_RESULT_INVALID','本期已确认的公开取士原诏未按原数另行核办，试办不提交');

    const storyOptions={id:'referee-chronicle',maxTokens:480,temperature:0,signal:ref.signal};
    const reply=await guardedCall(summaryFor(ref,summary),storyOptions,summary);
    let candidate=orderCandidate(reply),selected=parseOrder(candidate,summary.visible);
    if(!selected&&ref.configured&&reply?.ok===true){
      const room=ref.configured.wireLimit-ref.configured.wireAttempts>=(ref.configured.relay?2:1);
      if(room){
        const correction=await guardedCall(summaryFor(ref,summary,true),
          {...storyOptions,maxRetries:0,retryBudget:global._aiCreateRetryBudget({maxAttempts:1})},summary);
        candidate=orderCandidate(correction);selected=parseOrder(candidate,summary.visible);
      }
      // A received but invalid composition is not a failed adjudication.
      // Preserve exact adjudicated receipts, never the rejected narrative.
      tag.storyUncompiled=ref.configured.annalReceiptOnly=!selected;
    }
    const again = R.Intake.trialSummary(a.intake,modelScope);
    if (JSON.stringify(summary)!==JSON.stringify(again)) throw message('REFEREE_SOURCE_CHANGED','成史期间本期已核账或知情范围改变');
    if (!selected&&!tag.storyUncompiled&&!canKeepNeutralQuota(ref,again,candidate))
      throw message('REFEREE_STORY_UNVERIFIED','史官没有按原回执编次，本回合没有提交');
    if(ref.offline){
      const evidence=R.Intake.lessonEvidence(a.intake,modelScope),candidate=lessonCandidate(ref.g,ref.turn,evidence,ref.p);
      if(candidate&&candidate.practice!==tag.removedLesson?.row.practice){
        let reviewed;
        try{reviewed=await guardedCall(lessonCheck(candidate,evidence),{id:'referee-lesson-check',maxTokens:160,temperature:0,signal:ref.signal},again);}
        catch(_){current(ctx);}
        current(ctx);
        if(!disclosure.visible()||JSON.stringify(again)!==JSON.stringify(R.Intake.trialSummary(a.intake,modelScope)))
          throw message('REFEREE_SOURCE_CHANGED','心得核对期间原案或实账改变，未提交');
        if(acceptedReceiptCheck(reviewed,candidate.receipt)&&JSON.stringify(candidate)===
           JSON.stringify(lessonCandidate(ref.g,ref.turn,R.Intake.lessonEvidence(a.intake,modelScope),ref.p))){
          ref.g._refereeLessons=(ref.g._refereeLessons||[]).concat([candidate]);
          tag.lesson=Object.freeze({...candidate});
        }
      }
    }
    let carry;
    if(ref.offline){
      carry=R.Intake.carryAfter(a.intake,modelScope);
      if(carry||Object.hasOwn(ref.g,'_refereePublicCarry'))ref.g._refereePublicCarry=carry;
      tag.carry=JSON.stringify(carry);
      const failures=summary.publicFailures;
      const failureBox=failures.length?{schema:1,campaign:ref.g._campaignId,turn:ref.turn,cases:failures.map(x=>({...x}))}:null;
      if(failureBox||Object.hasOwn(ref.g,'_refereePublicFailures'))ref.g._refereePublicFailures=failureBox;
      tag.publicFailures=failures;
      tag.failureBox=JSON.stringify(failureBox);
      tag.royalNotice=R.Intake.signedCouncilProof(a.intake,modelScope);
      tag.caseRulings=R.Intake.signedCaseRulings(a.intake,modelScope);
      tag.reviewReads=R.Intake.closeReviewReads(a.intake,modelScope);
      if(!tag.reviewReads)throw message('REFEREE_SOURCE_CHANGED','待签收到期提醒的原据已变，未提交');
      const dispatch=R.Intake.reviewedDispatch(a.intake,modelScope);
      if(dispatch){
        tag.dispatchReport=R.Civic?.edictTransit?.recordTrial(ctx,tag.dispatched,dispatch);
        if(!tag.dispatchReport)throw message('REFEREE_SOURCE_CHANGED','交驿回报与本期原寄凭据不符');
      }
    }
    if(ref.offline||ref.configured)tag.quotaAudit=saveQuotaAudit(ref,summary);
    if(ref.offline)tag.memo=appendCloseout(ref,summary,tag.reviewReads,carry,tag.quotaAudit);
    // Only the fixed neutral entry is saved. Rejected indexing never becomes
    // prose, a public fact, or authority to commit another case.
    const {title,text}=R.PublicHistory;
    const out = TM.Endturn.ModeContract.normalizeResult({
      shizhengji:text, zhengwen:text, shiluText:text, szjTitle:title,
      szjSummary:text, turnSummary:text, basis_refs:[], personnelChanges:[], suggestions:[]
    },'referee');
    const proof = TM.Endturn.ModeContract.validateResult(out,'referee');
    if (!proof.ok) throw message('REFEREE_RESULT_INVALID',proof.problems.join('；'));
    ctx.results.aiResult = Object.freeze(out);
    ctx.meta.aiModeContract = proof;
    ctx.input._aiInferRan = true;
    tag.phase = 'verified';
    tag.result = ctx.results.aiResult;
    tag.rows = summary.rows;
    tag.examSettlements = summary.examSettlements;
    tag.projectSettlements=summary.projectSettlements;
    tag.publicRefs = [];
    ref.offline?.progress?.('settling');
    return ctx;
  }
  function attested(ctx) {
    const a=turns.get(ctx);
    return a&&isTrial(ctx)&&a.phase==='verified'&&ctx.results&&ctx.results.aiResult===a.result ? a : null;
  }
  function mainResult(ctx) {
    const a=attested(ctx);
    return a ? {referee:a.result,narrative:a.result.shizhengji} : null;
  }
  function publicRefs(ctx) {
    const a=attested(ctx);
    return a ? a.publicRefs.map(x=>({...x})) : [];
  }
  const storyUncompiled=ctx=>attested(ctx)?.storyUncompiled===true;
  function allowHistorySettingChange(key) {
    if(key!=='rigidHistEventsOff'&&key!=='gameMode')return true;
    // The same native transaction remains current while storage is unconfirmed.
    // Its confirmed commit, rollback or world replacement releases the lock.
    const txn=global._tmSettlingTurns?.get(global.GM);
    if(!txn?.refereeSongSkipStaged||!global._tmEndTurnTransactionCurrent(txn))return true;
    global.toast?.('本回合正在存档，请等存档完成或回退后再改史实设置。');
    return false;
  }
  const replyCueTickets=new WeakMap(),replyLandingTickets=new WeakMap();
  function settleCourierReply(g,l){
    const ctx=courierRounds.get(g),a=ctx&&attested(ctx);
    if(!a||!controls.get(ctx)?.offline)return;
    const ticket={};
    replyLandingTickets.set(ticket,{ctx,l});
    try{
      const proof=R.Civic?.edictTransit?.landReply?.(ticket,l);
      if(proof)(a.replyLandings??=[]).push(proof);
    }catch(_){a.replyLandingFailed=true;}
    finally{replyLandingTickets.delete(ticket);}
  }
  function takeCourierReplyLanding(ticket){
    const grant=replyLandingTickets.get(ticket);
    if(!grant)return null;
    replyLandingTickets.delete(ticket);
    const ref=current(grant.ctx);
    return ref.offline?{ref,letter:grant.l}:null;
  }
  function openCourierReplyCues(ctx){
    const ref=current(ctx,true),a=attested(ctx);
    if(!ref.offline||!a||ref.g.turn!==ref.turn+1||a.replyCues)return;
    const ticket={};
    replyCueTickets.set(ticket,{ctx,a});
    try{a.replyCues=R.Civic?.edictTransit?.openReplyCues(ticket)||[];}
    finally{replyCueTickets.delete(ticket);}
  }
  function takeCourierReplyCue(ticket){
    const grant=replyCueTickets.get(ticket);
    if(!grant)return null;
    replyCueTickets.delete(ticket);
    const ref=current(grant.ctx,true);
    return ref.offline&&ref.g.turn===ref.turn+1&&attested(grant.ctx)===grant.a?
      {ref,arrivals:grant.a.arrivals}:null;
  }
  function settleOriginalReviewDeadlines(ctx) {
    const ref=current(ctx,true),a=attested(ctx);
    if(!ref.offline||!a||ref.g.turn!==ref.turn+1||a.reviewArrivals)return;
    if(typeof TM.Timeline?.settleCaseReviewInterval!=='function')throw message('REFEREE_REVIEW_INVALID','原弹章到期登记入口未装载');
    a.reviewArrivals=TM.Timeline.settleCaseReviewInterval(ref.g,ref.turn);
  }
  function applyLocalRejection(ctx) {
    const ref=current(ctx),chosen=ref.configured;
    if(!chosen?.verdict)return;
    if(chosen.choice.applied||global._memApplyConfiguredVerdict?.(ref.g,ref.turn,chosen.verdict)!==true)
      throw message('REFEREE_SOURCE_CHANGED','原本地奏疏批件已变，未提交。');
    chosen.choice.applied=true;
  }
  function stagePersonalAnnals(ctx) {
    const a=attested(ctx), ref=current(ctx,true);
    if(!a||!ref.offline||ref.ruler||ref.g.turn!==ref.turn+1||Object.hasOwn(a,'personalAnnal'))return;
    if(!R.PublicHistory?.stagePersonal)throw message('REFEREE_RESULT_INVALID','本人收件年谱原写口未装载');
    a.personalAnnal=R.PublicHistory.stagePersonal(ref.g,ref.actor,ref.turn);
  }
  // Only the optional full office folio may be withdrawn. The real
  // appointment, proof and five-face closeout are not undone or rerun.
  function omitRejectedOfficeFolio(ctx){
    const ref=current(ctx,true),day=clockTurns.get(ctx),saved=day?.strictOfficeFolio;
    if(!saved||!day.officeFolioRejected||day.phase!=='verified'||!day.nativeDayBody||
       !matchesDayNote(ref.g,day.note)||JSON.stringify(ref.g._refereeDayBodies)!==saved.bookAfter||
       !R.PublicHistory.nativeDayBodyRetained(ref.g,day.nativeDayBody))return false;
    const {compilation,...memo}=day.note._refereeDayCloseout;
    const note=Object.freeze({...day.note,_refereeDayCloseout:Object.freeze(memo)});
    ref.g._aiMemory=ref.g._aiMemory.map(row=>row?.id===day.note.id?note:row);
    if(saved.bookBefore===undefined)delete ref.g._refereeDayBodies;
    else ref.g._refereeDayBodies=saved.bookBefore;
    day.note=note;delete day.nativeDayBody;delete day.strictOfficeFolio;
    ref.configured.clockPhase.annalReceiptOnly=true;
    return true;
  }
  function assertCommit(ctx,canonical) {
    const ref = current(ctx,true), a=attested(ctx);
    if(ref.configured?.clockWindow){
      const day=clockTurns.get(ctx);
      if(day?.phase!=='verified'||ref.g.turn!==ref.turn||!ctx.meta.clockInferenceMarked||
         !ref.configured.clockPhase.staged||ref.txn.clockWindow!==ref.configured.clockWindow)
        throw message('REFEREE_RESULT_INVALID','没有同事务日窗与已核五面，不封存。');
      if(!TM.Clock.matchesInferenceWindow(ref.g,ref.configured.clockWindow,true,canonical)||
         !matchesDayNote(ref.g,day.note)||canonical&&!matchesDayNote(canonical,day.note))
        throw message('REFEREE_MEMO_INVALID','日窗封存前丢失本窗核阅记要或原日序，不提交。');
      if(day.worldMeasure&&!R.WorldMeasures.retained(ref.g,day.worldMeasure,canonical))
        throw message('REFEREE_MEMO_INVALID','本局登记量的原回执或双槽候写不符。');
      if(day.gameAppointment&&!R.GameAuthority.retained(ref.g,day.gameAppointment,canonical))
        throw message('REFEREE_SOURCE_CHANGED','本局具名授权的原职任、实缺或候写不再相合。');
      if(day.agedRecall.length&&!R.StateBoard.agedRetained(ref.g,day.agedRecall,canonical))
        throw message('REFEREE_MEMO_INVALID','到龄的原卷留查凭与候写不符。');
      if(day.nativeStateBoard&&!R.StateBoard.retained(ref.g,day.nativeStateBoard,canonical))
        throw message('REFEREE_MEMO_INVALID','朝堂状态板原凭与候写不符。');
      if(day.openReliefThread&&!R.StateBoard.threadRetained(ref.g,day.openReliefThread,canonical))
        throw message('REFEREE_MEMO_INVALID','伏笔簿的已封原据与候写不符。');
      if(day.nativeDayBody&&!R.PublicHistory.nativeDayBodyRetained(ref.g,day.nativeDayBody,canonical))
        throw message('REFEREE_MEMO_INVALID','月结史册候写与本窗编次不符，不冒认该正文已封。');
      if(ref.configured.verdict&&(!ref.configured.choice.applied||!day.localVerdictProof||
         global._memConfiguredDayVerdictPersistence?.(ref.g,ref.turn,ref.configured.verdict)!==day.localVerdictProof||
         canonical&&global._memConfiguredDayVerdictPersistence?.(canonical,ref.turn,ref.configured.verdict)!==day.localVerdictProof))
        throw message('REFEREE_SOURCE_CHANGED','本地原批或其已核后果封盘前有变，未提交。');
      if(day.granaryCompletionSource&&!TM.BuildingOrders.granaryCompletionRetained(ref.g,day.granaryCompletionSource,day.granaryCompletionAnnal,canonical))
        throw message('REFEREE_SOURCE_CHANGED','义仓工竣原据不在封存账中，未写入。');
      if(day.reliefArrivalSource&&!R.ReliefGrant.arrivalRetained(ref.g,day.reliefArrivalSource,day.reliefArrivalAnnal,canonical))
        throw message('REFEREE_SOURCE_CHANGED','首期赈银原到账凭据封盘前有变，未提交。');
      if(day.caseStorySource&&!TM.Timeline.configuredDayRulingAnnalRetained(ref.g,day.caseStorySource,day.caseStory,canonical))
        throw message('REFEREE_SOURCE_CHANGED','真人原批史条或原据封盘前有变。');
      const song=ref.configured.daySong;
      if(song&&(global.refereeSongDailyProof?.(ref.g)!==song||
         canonical&&global.refereeSongDailyProof?.(canonical,ref.g)!==song))
        throw message('REFEREE_SOURCE_CHANGED','绍宋本人原议或原实账在封存前有变，未提交。');
      if(day.salary&&!R.PublicHistory.retainedNativeSalary(ref.g,day.salary,canonical))
        throw message('REFEREE_SOURCE_CHANGED','本人俸料收讫原据在封存前已变，未提交。');
      if(day.mint&&!R.PublicHistory.retainedNativeMintMonth(ref.g,day.mint,canonical))
        throw message('REFEREE_SOURCE_CHANGED','官铸的原钱监簿或实入库凭据封存前已变。');
      if(day.central&&!R.PublicHistory.retainedNativeCentralMonth(ref.g,day.central,canonical))
        throw message('REFEREE_SOURCE_CHANGED','帑廪原月结凭条或实账在封存前已变，未提交。');
      if(day.schoolCarry&&(JSON.stringify(ref.g._refereeMonthSchoolCarry)!==JSON.stringify(day.schoolCarry)||
         canonical&&JSON.stringify(canonical._refereeMonthSchoolCarry)!==JSON.stringify(day.schoolCarry)))
        throw message('REFEREE_MEMO_INVALID','过月原校记要封存前失去原据。');
      const recall=ref.configured.clockPhase.recall;
      if(recall){
        const {previous,remembered}=recall;
        const projects=canonical&&Array.isArray(canonical.activeProjects)?
          canonical.activeProjects.filter(x=>x?.id===previous.memo.project):[];
        if(R.ProjectProgress.dayMemory(ref.g,previous)!==remembered||canonical&&
           (JSON.stringify(canonical._refereeDayProjectReceipt)!==JSON.stringify(previous.memo)||
            projects.length!==1||JSON.stringify(projects[0])!==previous.project))
          throw message('REFEREE_SOURCE_CHANGED','日窗封存前，前一日窗公开记要原据已变。');
      }
      const older=ref.configured.clockPhase.reviewRecall;
      if(older&&TM.Timeline.configuredDayReviewMemory(ref.g,older.earlierReview,canonical)!==older.recalled)
        throw message('REFEREE_SOURCE_CHANGED','封存前已失去前一窗签收记要的原据。');
      if(ref.configured.dayReview&&(!day.reviewAudited||
         !TM.Timeline.configuredDayReviewRetained(ref.g,ref.configured.dayReview,ref.configured.clockPhase.reviewStamp,canonical)))
        throw message('REFEREE_SOURCE_CHANGED','待签收的到期原提醒或告状已变，未提交。');
      if(ref.configured.granary&&(!day.audited||
         !TM.BuildingOrders.granaryDeferralRetained(ref.g,ref.configured.granary,ref.configured.clockPhase.granaryReceipt,canonical)))
        throw message('REFEREE_SOURCE_CHANGED','原营造缓办回执或其原旨已变，未提交。');
      if(ref.configured.landRelief&&(!day.audited||
         !TM.TaxPolicy.landReliefRetained(ref.g,ref.configured.landRelief,ref.configured.clockPhase.landTaxReceipt,canonical)))
        throw message('REFEREE_SOURCE_CHANGED','原田赋蠲免回执或原税旨已变，未提交。');
      if(ref.configured.springMarket&&(!day.audited||
         !R.SpringMarket.marketRetained(ref.g,ref.configured.springMarket,ref.configured.clockPhase.marketReceipt,canonical)))
        throw message('REFEREE_SOURCE_CHANGED','春市原旨、地方原账或收据已变，未提交。');
      if((ref.configured.landRelief||ref.configured.springMarket)&&
         !R.PublicHistory.nativeCivilAnnalRetained(ref.g,day.civilAnnal,canonical))
        throw message('REFEREE_SOURCE_CHANGED','民生原据入史签在真实封盘前改变，日窗不提交。');
      if(day.nativeLesson){
        const same=G=>{
          const rows=(Array.isArray(G._refereeLessons)?G._refereeLessons:[]).filter(r=>r?.practice===day.nativeLesson.practice);
          return rows.length===1&&JSON.stringify(rows[0])===JSON.stringify(day.nativeLesson)&&
            R.Civic.examPlaces.nativeLessonBasis(G,rows[0]);
        };
        if(!same(ref.g)||canonical&&!same(canonical))
          throw message('REFEREE_MEMO_INVALID','原取士心得候写不符，不能误认已收。');
      }
      if(ref.configured.dayRelief&&(!day.audited||
         !R.ReliefGrant.retained(ref.g,ref.configured.clockPhase.reliefProof,canonical)))
        throw message('REFEREE_SOURCE_CHANGED','本位太仓实拨、原转运单或原旨待写前有变，未提交。');
      if(ref.configured.granaryStart&&(!day.audited||
         !TM.BuildingOrders.granaryStartRetained(ref.g,ref.configured.granaryStart,ref.configured.clockPhase.granaryStartProof,canonical)))
        throw message('REFEREE_SOURCE_CHANGED','义仓开工原旨、足额实付或地方工期封盘前有变，未提交。');
      if(ref.configured.dayOffice&&(!day.audited||
         !R.PublicHistory.retainedNativeOfficeAnnal(ref.g,day.officeAnnal,canonical)||
         global._offDayCivilAppointmentRetained?.(ref.g,ref.configured.dayOffice,ref.configured.clockPhase.officeProof,canonical)!==true))
        throw message('REFEREE_SOURCE_CHANGED','原文职实名任期、回执或已核后果封盘前改变，未提交。');
      if(canonical&&day.strictOfficeFolio){
        const s=day.strictOfficeFolio,phase=ref.configured.clockPhase,expected=JSON.stringify(s.personCheck);
        const matches=world=>{
          try{return JSON.stringify(R.PublicHistory.checkedOfficePerson(world,ref.configured.dayOffice,
            phase.officeProof,s.personCheck.day,ref.g))===expected;}catch(_){return false;}
        };
        if(day.officeFolioRejected||s.mode!==global.P?.conf?.gameMode||!matches(ref.g)||!matches(canonical)){
          day.officeFolioRejected=true;
          throw message('REFEREE_OPTIONAL_OFFICE_FOLIO','严史原依据封盘前失去可核性，只封原任与短记。');
        }
      }
      if(ref.configured.dayQuota){
        const p=ref.configured.clockPhase.quotaProof;
        const retained=g=>{
          const stamp=quotaOriginalStamp(g,p.id);
          return day.judgedQuota?
            !day.audited&&!stamp?.independent&&!stamp?.nativeLesson&&sameQuotaAudit(stamp?.judgeOverride,day.judgedQuota):
            day.audited&&!stamp?.judgeOverride&&sameQuotaAudit(stamp?.independent,day.quotaAudit);
        };
        if(!p||!R.Civic.examPlaces.dayRetained(ref.g,p,canonical)||!retained(ref.g)||canonical&&!retained(canonical))
          throw message('REFEREE_SOURCE_CHANGED','取士原额、独立核对或原日序封盘前已变，未提交。');
      }
      if(ref.configured.dayProject){
        const {projectProof:p,seal}=ref.configured.clockPhase;
        const rows=canonical&&Array.isArray(canonical.activeProjects)?canonical.activeProjects.filter(x=>x?.id===p?.id):[];
        if(!day.audited||!p||!seal||
           canonical&&(canonical._campaignId!==seal.campaign||canonical._timelineId!==seal.timeline||
           canonical.playerCharacterId!==seal.actor||JSON.stringify(canonical._refereeDayProjectReceipt)!==JSON.stringify(seal)||
           rows.length!==1||JSON.stringify(rows[0])!==p.saved))
          throw message('REFEREE_SOURCE_CHANGED','待写的日窗原项目或回执已改变，未提交。');
      }
      return;
    }
    if(!a||ref.g.turn!==ref.turn+1)throw message('REFEREE_RESULT_INVALID','裁判本期没有同事务可提交结案与唯一进位');
    if(ref.configured){
      if(JSON.stringify(configuredRecall(ref))!==a.configuredRecall)
        throw message('REFEREE_SOURCE_CHANGED','上期公开核账原据封盘前已失效，未提交');
      if(ref.configured.verdict&&!ref.configured.choice.applied)
        throw message('REFEREE_SOURCE_CHANGED','原奏疏后果未写入本回合，未提交。');
      if(ref.txn.configuredCouncilPresented&&originalCouncilGate(ref.g,true)?.originalCouncil!=='awaiting-choice')
        throw message('REFEREE_ORIGINAL_COUNCIL','待封存的绍宋原议已失去本期呈递凭据。');
      if(a.configuredCouncil&&!global.refereeSongCouncilRetained?.(ref.g,ref.turn,a.configuredCouncil,true))
        throw message('REFEREE_ORIGINAL_COUNCIL','待封存的本人原议回执已改变，未提交。');
    }
    if(ref.offline){
      if(!ref.ruler&&!R.PublicHistory?.personalRetained(ref.g,ref.actor,ref.turn,a.personalAnnal))
        throw message('REFEREE_SOURCE_CHANGED','本位受理回函原收件失据，未封年谱');
      if(a.dispatched&&!R.Civic?.edictTransit?.trialRetained(ref.g,a.dispatched,true,a.dispatchReport))
        throw message('REFEREE_SOURCE_CHANGED','待封存的本期交驿凭据已变，未提交');
      if(a.arrivalFailed||a.arrivals.some(p=>!R.Civic?.edictTransit?.arrivalRetained?.(ref.g,p)))
        throw message('REFEREE_SOURCE_CHANGED','待封存的原官驿回报已变，未提交');
      if(a.replyLandingFailed||a.replyLandings?.length&&!R.Civic?.edictTransit?.replyCuesRetained(ref.g,a.replyLandings))
        throw message('REFEREE_SOURCE_CHANGED','待封存的呈复实到原据已变，未提交');
      if(a.replyCues?.length&&!R.Civic?.edictTransit?.replyCuesRetained(ref.g,a.replyCues))
        throw message('REFEREE_SOURCE_CHANGED','待封存候拟呈复失去原实到凭据，未提交');
      if(!removedLessonRetained(ref,a.removedLesson))
        throw message('REFEREE_SOURCE_CHANGED','待封存的心得移除不再与原凭据相符');
      if(a.royalNotice&&!global.refereeSongCouncilRetained?.(ref.g,ref.turn,a.royalNotice))
        throw message('REFEREE_REVIEW_INVALID','待封存的本人原议回执已变');
      if(a.caseRulings?.length){
        const live=TM.Timeline.playerCaseRulingFacts(ref.g,ref);
        if(!a.caseRulings.every(row=>live.some(now=>now.id===row.id&&now.proof===row.proof)))
          throw message('REFEREE_REVIEW_INVALID','待封存的真人原处置已失去公开互证，本回合未提交');
      }
      if(!TM.Timeline.caseReviewArrivalsRetained(ref.g,a.reviewArrivals||[]))
        throw message('REFEREE_REVIEW_INVALID','待封存的原弹章到期凭据已变，本回合未提交');
      if(!TM.Timeline.caseReviewReadsRetained(ref.g,a.reviewReads))
        throw message('REFEREE_REVIEW_INVALID','待封存的回案签收失去公开原件或原到期凭据，本回合未提交');
      if(JSON.stringify(ref.g._refereePublicCarry??null)!==a.carry)
        throw message('REFEREE_CARRY_INVALID','待封存留案与本期案单对不上');
      if(JSON.stringify(ref.g._refereePublicFailures??null)!==a.failureBox||
         !R.Intake.publicFailuresRetained(ref.g,ref.turn,a.publicFailures))
        throw message('REFEREE_SOURCE_CHANGED','未成公案的原公开凭据已变，未提交');
      const memos=Array.isArray(ref.g._aiMemory)?ref.g._aiMemory.filter(x=>x?._refereeCloseout&&x.turn===ref.turn):[];
      if(memos.length!==1||JSON.stringify(memos[0])!==a.memo)
        throw message('REFEREE_MEMO_INVALID','待封存记要与本期实账对不上');
    }
    if(a.quotaAudit&&!sameQuotaAudit(quotaOriginalStamp(ref.g,a.quotaAudit.edict)?.independent,a.quotaAudit))
      throw message('REFEREE_RESULT_INVALID','原取士核账凭据封盘前不符');
    if(a.lesson&&(!Array.isArray(ref.g._refereeLessons)||
      ref.g._refereeLessons.filter(x=>x?.practice===a.lesson.practice).length!==1||
      !ref.g._refereeLessons.some(x=>JSON.stringify(x)===JSON.stringify(a.lesson))))
      throw message('REFEREE_RESULT_INVALID','待封存心得与原核定出处不符');
    if(!a.examSettlements.every(x=>R.Civic?.examPlaces?.trialRetained(ref.g,x.proof)))
      throw message('REFEREE_RESULT_INVALID','原取士实额或同号制度回执封盘前不符');
    if(!a.projectSettlements.every(x=>R.ProjectProgress?.trialRetained(ref.g,x.proof)))
      throw message('REFEREE_RESULT_INVALID','原在办项目的实数或归属封盘前不符');
    for(const x of a.rows) {
      const state=ref.g._npcActionState, p=state&&Array.isArray(state.politicalPending)&&
        state.politicalPending.filter(row=>row&&row.sourceId===x.source);
      const rs=state&&state.receipts&&state.receipts[JSON.stringify([x.actionId,'execute'])];
      const origin=state?.politicalSources?.[x.actionId],signature=TM.PoliticalActions.signature;
      if(!p||p.length!==1||p[0].status!=='completed'||p[0]._reviewProof!==x.proof||
         signature(p[0])!==x.packet||!origin||signature(origin)!==x.origin||
         !p[0].result||p[0].result.review?.matter!==x.matter||p[0].result.review?.receipt!==x.receipt||
         !rs||TM.PoliticalActions.signature(rs.result)!==x.fact||
         TM.PoliticalActions.signature(p[0].result.results)!==TM.PoliticalActions.signature([rs.result])||
         state.politicalSources?.[x.actionId]?.actionId!==x.actionId)
        throw message('REFEREE_RESULT_INVALID','结算后未能重新对照原行动与回执，本回合不提交');
    }
    if(a.councilSkipBasis){
      a.councilSkip=global.settleRefereeSongCouncilSkip?.(ctx,a.councilSkipBasis,a.councilSkip);
      if(!a.councilSkip)throw message('REFEREE_ORIGINAL_COUNCIL','关闭史事的原议凭据或选项已变，未提交跳过');
    }
  }

  function dispatchId(ctx) {
    return current(ctx).offline?turns.get(ctx)?.dispatched?.id:undefined;
  }
  function startOffline(signal,port){
    if(R.Rehearsal?.authorized?.(port)!==true)return {ok:false,state:'blocked'};
    return start({signal},port);
  }
  R.LessonLimit=Object.freeze({key:lessonPref,def:lessonDefault,max:lessonMax,parse:parseLessonLimit,request:lessonLimitRequest,read:lessonLimit,set:setLessonLimit,room:lessonRoom});
  R.Turn = {start:options=>start(options),startOffline,constructedFreshDay,configuredRequest,configuredStart,configuredTransportRoute,configuredLocalSupplements,configuredHistorySettlement,configuredProviderStop,supplementEpoch,takeConfiguredRestoration,readiness,originalCouncilGate,claim, bind, isTrial, current, run, runConfiguredClock, mainResult, publicRefs, storyUncompiled, dispatchId, ownsOriginalCourier, holdsUnverifiedCourier, settleOriginalCourier, settleOriginalRecall, openCourierReplyCues, takeCourierReplyCue, settleCourierReply, takeCourierReplyLanding, settleOriginalReviewDeadlines, applyLocalRejection, stagePersonalAnnals, assertCommit, omitRejectedOfficeFolio, rollbackCause, allowHistorySettingChange, playerCloseout, publicMemoFact, publicMemoAudit, configuredQuotaAnnals, publicReviewFacts, publicReviewFollowUps, playerCaseRulings, publicCarryEvidence, publicFailureRows, publicFailureFacts,
    captureDrafts, restoreDraftFields, assertNoDrafts};
})(typeof window !== 'undefined' ? window : globalThis);
