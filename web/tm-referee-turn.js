// 推3 接线：只存在于一次真实回合事务内的显式试验许可；不在 P、GM、设置或存档里保存。
(function (global) {
  'use strict';
  const TM = global.TM, R = TM.Referee;
  const offers = new WeakMap(), claims = new WeakSet(), controls = new WeakMap(), turns = new WeakMap();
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
    if (s && (s.signal && s.signal.aborted || s.offline && !s.offline.valid())) throw abort();
    if (!s || !lease(s) || txn !== s.txn || !global._tmEndTurnTransactionCurrent(txn) ||
        !settling && s.g.turn !== s.turn || txn.saveWriteUnconfirmed || txn.canonicalSaveReceipt)
      throw message('AI_STALE_WORLD', '裁判凭据不再属于当前世界、身份或回合');
    if (!sameSeat(s))
      throw message('AI_STALE_WORLD','裁判办案或成史时的视角身份已改变');
    return s;
  }
  function sameSeat(s){
    const live=R.Pending.playerSeat(s.g);
    return !!live&&live.a.id===s.actor&&live.f.id===s.faction&&live.ruler===s.ruler;
  }
  function readiness(g,p,offline,signal){
    const existing = global.endTurn;
    if (!g || g.running !== true || !p || !offline && !String(p.ai?.key || '').trim() ||
        !TM.Endturn?.ModeContract || TM.Endturn.ModeContract.selectedMode(p) !== 'llm')
      return {ok:false,state:'blocked',reason:'裁判试验须在正常传统回合单独发起；在线调用须配置 AI。'};
    if (g.clock && g.clock.enabled !== false || g.busy || g._endTurnBusy || g._endTurnCommitPending || existing?._preSubmitInFlight ||
        g._pendingShijiModal && g._pendingShijiModal.courtDone === false ||
        TM.TurnRecorder?.active() || TM.TurnRecorder?.replayReport() ||
        signal && (signal.aborted || typeof signal.addEventListener !== 'function'))
      return {ok:false,state:'blocked',reason:'该世界已有日钟、推演、后朝或无效取消信号，未发问'};
    try {
      assertNoDrafts(g,offline===true);
      if(offline){
        if(TM.NPC?.Meetings?.pendingPlayerChoice?.())return {ok:false,state:'blocked',reason:'现场交流仍在等你作答。'};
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
    return {ok:true};
  }
  // Isolated test calls still use the existing configured entry; the explicit
  // offline port never looks up a credential or uses callAIConversation.
  async function start(options,offline) {
    options = options || {};
    const g = global.GM, p = global.P, signal = options.signal;
    const ready=readiness(g,p,!!offline,signal);
    if(!ready.ok)return ready;
    const live=R.Pending.playerSeat(g);
    const s = { g, p, signal, offline, gen:generation(), sid:g.sid, campaign:g._campaignId, timeline:g._timelineId,
      actor:live.a.id, faction:live.f.id, ruler:live.ruler, turn:g.turn }, token = {};
    offers.set(token, s);
    try {
      await global._endTurnInternal({refereeTrial:token,
        onCommitted:offline&&(()=>offline.committed?.(()=>confirmedReceiptCount(s),()=>confirmedPublicFailure(s)))});
    } finally { offers.delete(token); }
    const txn = s.txn;
    if (txn && txn.committed) return {ok:true, state:'committed', turn:s.turn};
    if (txn && txn.saveWriteUnconfirmed) return {ok:false, state:'unconfirmed', turn:s.turn};
    // 原恢复已复原两份对象并提升加载代次。明确回滚优先于过期的执行租约。
    if (txn && txn.rolledBack) return {ok:false, state:'rolled-back', turn:s.turn,
      ...(offline&&signal?.aborted&&txn.offlineRefereeStopped===true?{cancelled:true}:{})};
    if (!lease(s)) return {ok:false, state:'world-changed', turn:s.turn};
    return {ok:false, state:'blocked', turn:s.turn};
  }


  function summaryFor(ref, summary) {
    // 独立史官只得见限知后的官方实账。它可以安排篇次，不能写新事实或盖过原行动回执。
    const rows = summary.visible;
    if (rows.length > 64) throw message('REFEREE_STORY_LIMIT', '可核材料超过此试验史官的上限');
    const material = {turn:ref.turn, rows:rows.map(x => ({id:x.id, fact:x.text}))};
    const system = '你是本回合另一位史官。你只收到此人物能见的实账。不能添加情节、人物、数字或结论。' +
      '只返回 JSON：{"order":["原编号"],"style":"annal"}。依叙事顺序列出所有编号，每号恰一次；没有编号则给空数组。' +
      'style 只能是 annal 或 plain；系统按此排版原回执。不要输出正文，不调用工具。';
    return { system, tools:[], transport:'native', messages:[{role:'user',text:JSON.stringify(material)}] };
  }
  function orderCandidate(response) {
    const txt = response && (response.text || response.assistant && response.assistant.text);
    if (!response || !response.ok || typeof txt !== 'string' || txt.length > 1400 ||
        response.toolCalls && response.toolCalls.length || response.assistant && response.assistant.toolCalls &&
        response.assistant.toolCalls.length) return null;
    let b;
    try { b = JSON.parse(txt); } catch (_) { return null; }
    return b && Object.keys(b).length === 2 && ['annal','plain'].includes(b.style) && Array.isArray(b.order) ? b : null;
  }
  function parseOrder(candidate, rows) {
    if (!candidate || candidate.order.length !== rows.length || new Set(candidate.order).size !== rows.length) return null;
    const byId = new Map(rows.map(r => [r.id,r]));
    return candidate.order.every(x => byId.has(x)) ? candidate.order.map(k => byId.get(k)) : null;
  }
  function publicExamMayUseNeutral(ref,summary,reply,candidate){
    // This is not a transport or generic story fallback. The only executed
    // item must be the original, publicly promulgated exam decree, currently
    // proved by its matching official inscription and durable quota receipt.
    if(!ref.offline||!candidate||reply.ok!==true||reply.protocolError||reply.error||reply.truncated||
       !['end','end_turn'].includes(reply.stop)||candidate.order.length>64||
       candidate.order.some(id=>typeof id!=='string')||summary.visible.length!==1||summary.examSettlements.length!==1||
       [summary.rows,summary.reviewSchedules,summary.taxChanges,summary.reissued,summary.civicDefers,summary.faceReports].some(rows=>rows.length))
      return false;
    const x=summary.examSettlements[0],v=summary.visible[0],p=x.proof;
    return ref.ruler&&p.actor===ref.actor&&p.side===ref.faction&&p.turn===ref.turn&&
      v.id===x.receipt&&v.actionId===x.actionId&&R.Civic.examPlaces.trialRetained(ref.g,p);
  }
  // 固定的游戏内规则摘录。来源于既有推演规则，不读剧本或存档正文，
  // 不登记「已阅原案」；每一笔实办仍由本轮已开放的原案工具判断。
  const civicRulePacks=Object.freeze([
    Object.freeze({id:'fiscal',title:'财计',use:'钱粮帛、库口、税制与一次性收支',
      source:'旧推演「叙事-状态同步·财政调整／税制结构 vs 钱粮流动」',
      body:'钱、粮、帛分账；税率和税种的制度调整、长期年例，与已经交割的一次性收支是不同的事实。' +
        '国库、内帑与地方库查各自原账，按实库存与可用数，不由政策面额推定已经拨交。' +
        '既有同号交割只认一笔实收实付；不足或未拨按原回执说明，不把差额或一次性预估写成收入。'}),
    Object.freeze({id:'office',title:'仕宦',use:'任免调转、空缺与赴任',
      source:'旧推演「叙事-状态同步·授官／调任」及「差遣与寄禄分离」',
      body:'实职不等于称号。正式任免以原官册与实际任职记录为准，叙述或旧称不能证明任职；未查清原任职或实缺，不把空缺当授权。' +
        '议定调往别地与已经赴任是两件事；离任、在途、到任分别核原任职与位置，不把应到当实到。'})
  ]);
  function civicRuleTool(){
    return {name:'readRulePack',description:'取官方规矩包，仅办案参考，不查个案或写账。',
      effect:'read',parameters:{type:'object',additionalProperties:false,required:['pack'],
        properties:{pack:{type:'string',enum:civicRulePacks.map(p=>p.id)}}},
      handler(input){
        const p=input&&Object.hasOwn(input,'pack')&&Object.keys(input).length===1&&civicRulePacks.find(item=>item.id===input.pack);
        if(!p)return {ok:false,changed:false,reason:'没有这则官方规矩包'};
        return {ok:true,changed:false,text:p.title+'｜规则说明，不是本案凭据。来源：'+p.source+'。\n'+p.body+
          '\n此摘录不改本回合制度、不授职权。当前适用范围和结果，以原案、本轮可用工具及实账回执为准。'};
      }};
  }
  async function run(ctx) {
    const ref = current(ctx);
    if (turns.has(ctx) || ctx.meta.clockDriven || ref.txn.postTurnCourt)
      throw message('REFEREE_TRIAL_SCOPE', '本次裁判不可重跑，不接日拍或后朝');
    const tag = {phase:'running'};
    turns.set(ctx, tag);
    const apply = TM.Endturn.AI && TM.Endturn.AI.apply;
    if (!apply || !apply.advancePoliticalLedger || !apply.settlePoliticalLedger)
      throw message('REFEREE_PRELUDE_MISSING', '原政治与行动账入口未装载');
    const acts = ctx.input.edictActions;
    if (acts && Object.values(acts).some(x => !Array.isArray(x) || x.length))
      throw message('REFEREE_UNSUPPORTED_ORDER', '本试验尚无此玩家批令的独立写口；未交原批写回补办');
    const time = TM.SimTime && TM.SimTime.read(ref.g);
    if (!time || !time.pending || time.pending.fromTurn !== ref.turn || time.pending.kind === 'monthly')
      throw message('REFEREE_TRIAL_CLOCK', '未取得传统回合的原时段凭据');
    const dayPass=[time.pending.id,time.pending.fromDay,time.pending.toDay];
    R.Intake.admitPublished(ctx);
    apply.advancePoliticalLedger(true);
    const staged = R.Intake.prepare(null,ctx), initial = R.Intake.partition(staged.intake,ref.g);
    if (!R.Intake.coversOrders(staged.intake,ctx.input.edicts))
      throw message('REFEREE_UNSUPPORTED_ORDER', '现有令未全部获得公开原号，不能漏案收工');
    apply.settlePoliticalLedger(staged.intake);
    const a = R.Intake.prepare(null,ctx), currentCases = R.Intake.partition(a.intake,ref.g);
    if (initial.due.size !== currentCases.due.size ||
        [...initial.due].some(([id,proof]) => currentCases.due.get(id)!==proof) ||
        !R.Intake.coversOrders(a.intake,ctx.input.edicts))
      throw message('REFEREE_SOURCE_CHANGED', '原队列结算后案据变化，须重核');
    // The original record carries an unresolved case into the next round.
    // Do not create a hold/disposition, action receipt, or new due date.
    const unresolvedOriginals = new Map([...currentCases.due].filter(([id])=>!currentCases.reservations.has(id)));
    const instructions = '你是本期的裁判，只能用具名工具办原案。不得虚构案件、金额、职权、官员、授意或效果。' +
      '先通盘，再逐件调卷，动账前另轮先看；写后按真实回执逐字结账。' +
      '五个面都要审：证据不足就留面待核，不编造无事；有回执按真回执核面，不收未经核实的经过。' +
      '尚无写主的公文只调卷和留案，不冒充办妥；登记决定的实际执行必须可核，未经核实的经过不作实账。' +
      '案单标撞车的原决定只留案，不代选；分开的已核事项照办。' +
      (R.Intake.hasCaseReviewOffer(a.intake)?
        '案单里的原弹章另轮调 W08（case_review）只可立复核期限，立限后留案，不得宣布原案已处置；不立限也可留案。':'') +
      '办事只通过工具，文字不是动作。不写史记，不提交旧模式的字段。' +
      '查阅若注明与前轮相同，读所指的完整回执；原回执已收起就重新查，不把引用当新的实办回执。' +
      '可用 readRulePack 展开官方办案规矩（不是案情、授权或回执）：' +
      civicRulePacks.map(p=>p.title+'('+p.id+'，'+p.use+')').join('；')+'。';
    const input = '第'+ref.turn+'回合，日序 '+time.pending.fromDay+' 至 '+time.pending.toDay+
      '。先说明优先次序，再逐件核办。\n案单：\n'+a.docket.render();
    const disclosure=R.Intake.replayGuard(a.docket),modelScope={docket:a.docket};
    const guardedCall = async (conv, opts, expected) => {
      function beforeWire(){
        current(ctx);
        if(!disclosure?.visible() || expected &&
           JSON.stringify(expected)!==JSON.stringify(R.Intake.trialSummary(a.intake,modelScope)))
          throw message('AI_STALE_WORLD','原案或可见范围改变，本次不再发送历史回执');
      }
      beforeWire();
      ref.offline?.progress?.(expected ? 'chronicle' : 'judge');
      const reply = ref.offline ? await ref.offline.model(conv,opts) :
        await global.callAIConversation(conv,{...opts,_beforeWire:beforeWire});
      if(reply?.error?.code!=='stale-world')beforeWire();
      return reply;
    };
    const run = R.createRun({system:instructions,firstMessage:input,docket:a.docket,tools:a.tools.concat(civicRuleTool()),
      repeatReads:['readPublishedEdict','readReceivedDeal','readOfficeBook','readFiscalBook','readLocalRegister','readRulePack'],
      call:guardedCall, callOptions:{id:'referee-turn',maxTokens:2400}, signal:ref.signal,
      limits:{calls:60,tokens:70000,ms:12*60*1000},
      gate:() => { current(ctx); return ''; }});
    const got = await run.go();
    current(ctx);
    if (!got || !got.stop || got.stop.reason !== 'done')
      throw message('REFEREE_INCOMPLETE','裁判未核完全部必审面与实账，本回合没有提交');
    const summary = R.Intake.trialSummary(a.intake,modelScope);
    const reply = await guardedCall(summaryFor(ref,summary),{id:'referee-chronicle',maxTokens:480,temperature:0,signal:ref.signal},summary);
    const candidate = orderCandidate(reply), selected = parseOrder(candidate,summary.visible);
    const again = R.Intake.trialSummary(a.intake,modelScope);
    if (JSON.stringify(summary)!==JSON.stringify(again)) throw message('REFEREE_SOURCE_CHANGED','成史期间本期已核账或知情范围改变');
    if (!selected&&!publicExamMayUseNeutral(ref,again,reply,candidate))
      throw message('REFEREE_STORY_UNVERIFIED','史官没有按原回执编次，本回合没有提交');
    // Only the game's neutral trial entry is persisted. A rejected numbering
    // never becomes a checked narration, a receipt count or a public fact.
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
    const ordered = new Map((selected||[]).map(row=>[row.id,row.actionId]));
    const storyRows = summary.rows.filter(row=>ordered.get(row.receipt)===row.actionId);
    const examStoryRows = summary.examSettlements.filter(row=>ordered.get(row.receipt)===row.actionId);
    const taxStoryRows=summary.taxChanges.filter(row=>ordered.get(row.receipt)===row.actionId);
    if(storyRows.length+examStoryRows.length+taxStoryRows.length!==ordered.size)
      throw message('REFEREE_STORY_UNVERIFIED','史官编次未能重新对照逐条执行回执');
    // Preserve the existing once-per-round mechanical settlement without the
    // legacy SC1 payload (including class changes and missing alert responses).
    // Still inside the original transaction and before advancing its date.
    TM.ClassEngine?.finalizeTurn?.(ref.g,null,{turn:ref.turn,source:'endturn-referee'});
    const courtExpiry=R.CourtStall?.expireVerified?.(ref.g)||[];
    const courtRegistered=R.CourtStall?.registerRecorded?.(ref.g)||[];
    if(summary.unresolved.length)
      ref.g._refereeUnresolvedFacets={version:1,turn:ref.turn,facets:summary.unresolved.slice()};
    else if(ref.g._refereeUnresolvedFacets!==undefined)delete ref.g._refereeUnresolvedFacets;
    for(const [id,proof] of summary.budgetWaiting)unresolvedOriginals.set(id,proof);
    for(const [id,proof] of [...summary.collisionWaiting,...summary.dismissalWaiting]){
      if(currentCases.due.get(id)!==proof)
        throw message('REFEREE_SOURCE_CHANGED','留办原决定与开工时的保管凭据不符');
      unresolvedOriginals.set(id,proof);
    }
    Object.assign(tag,{phase:'verified',storyChecked:!!selected,result:ctx.results.aiResult,rows:summary.rows,storyRows,examStoryRows,taxStoryRows,taxChanges:summary.taxChanges,reviewSchedules:summary.reviewSchedules,examSettlements:summary.examSettlements,reissued:summary.reissued,civicDefers:summary.civicDefers,faceReports:summary.faceReports,courtExpiry,courtRegistered,dayPass,
      facets:JSON.stringify(ref.g._refereeUnresolvedFacets),unresolvedOriginals,publicFailures:summary.publicFailures,pendingPublications:summary.pendingPublications,dueReviews:summary.dueReviews,publicRefs:[]});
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
  function advanceReviewDeadlines(ctx){
    const a=attested(ctx);
    if(!a||ctx.meta.clockDriven)return;
    const ref=current(ctx,true),g=ref.g,s=TM.SimTime?.read(g),p=s?.pending;
    const posted=p&&s.receipts?.[p.id];
    // The native traditional interval has already advanced the date in this
    // same transaction. Never run at an estimated date or on missing proof.
    if(g.clock?.enabled===true||ref.txn.postTurnCourt||g.turn!==ref.turn+1||
       p?.status!=='committed'||p.id!=='time:'+ref.turn||p.fromTurn!==ref.turn||p.toTurn!==g.turn||
       a.dayPass[0]!==p.id||a.dayPass[1]!==p.fromDay||a.dayPass[2]!==p.toDay||s.currentDay!==p.toDay||
       posted?.id!==p.id||posted.fromTurn!==p.fromTurn||posted.toTurn!==p.toTurn||
       posted.fromDay!==p.fromDay||posted.toDay!==p.toDay)return;
    TM.Timeline?.advanceCaseReviewDeadlines?.(g,p.toDay);
  }
  function assertCommit(ctx) {
    const ref = current(ctx,true), a=attested(ctx);
    if(!a||ref.g.turn!==ref.turn+1)throw message('REFEREE_RESULT_INVALID','裁判本期没有同事务可提交结案与唯一进位');
    if(JSON.stringify(ref.g._refereeUnresolvedFacets)!==a.facets)
      throw message('REFEREE_RESULT_INVALID','未明面记号在提交前已变动');
    if(!R.Intake.unresolvedStillMatch(ref.g,a.unresolvedOriginals))
      throw message('REFEREE_SOURCE_CHANGED','留待复核的原决定或其凭据在本期发生不明变化');
    if(!R.Intake.pendingPublicationsStillMatch(ref.g,a.pendingPublications))
      throw message('REFEREE_SOURCE_CHANGED','待回报原诏或其原册在封盘前发生不明变化');
    if(!R.Intake.dueReviewsStillMatch(ref.g,a.dueReviews))
      throw message('REFEREE_SOURCE_CHANGED','弹章到期复核原簿在封盘前发生不明变化');
    if(!a.rows.every(x=>receiptMatches(ref.g,x)))
      throw message('REFEREE_RESULT_INVALID','结算后未能重新对照原行动与回执，本回合不提交');
    if(!a.reviewSchedules.every(x=>TM.Timeline.caseReviewWriteRetained(ref.g,x,a.dayPass[2])))
      throw message('REFEREE_RESULT_INVALID','结算后不能重新对照原公开弹章的复核期限，本回合不提交');
    if(!a.examSettlements.every(x=>R.Civic.examPlaces.trialRetained(ref.g,x.proof)))
      throw message('REFEREE_RESULT_INVALID','封盘前取士名额与原诏回执不一致');
    if(!a.taxChanges.every(x=>R.Civic.landRemission.retained(ref.g,x.proof)))
      throw message('REFEREE_RESULT_INVALID','封盘前原免赋条款与征算回执不能互证');
    if(!a.reissued.every(p=>R.Civic.heldReissue.trialRetained(ref.g,p)))
      throw message('REFEREE_RESULT_INVALID','封盘前原封驳与待议册同号收件不能相互证明');
    if(!a.civicDefers.every(p=>R.Intake.civicBuildRetained(ref.g,p)))
      throw message('REFEREE_RESULT_INVALID','封盘前原营造缓议凭据不能互证');
    if(!a.faceReports.every(p=>R.OrderProgress.trialRetained(ref.g,p,a.dayPass[2])))
      throw message('REFEREE_RESULT_INVALID','封盘前原交办承办自报与原册不能互证');
    if(a.courtExpiry.length&&!R.CourtStall.expiryRetained(ref.g,a.courtExpiry))
      throw message('REFEREE_RESULT_INVALID','原公开常朝决议的期限状态在封盘前发生不明变化');
    if(a.courtRegistered.length&&!R.CourtStall.registrationRetained(ref.g,a.courtRegistered))
      throw message('REFEREE_RESULT_INVALID','常朝准奏的新登记未能核对原正册与原命令凭据');
    if(a.storyChecked){
      ref.verifiedStoryRows=a.storyRows;
      ref.verifiedExamStoryRows=a.examStoryRows;
      ref.verifiedTaxStoryRows=a.taxStoryRows;
    }
    ref.verifiedPublicFailures=a.publicFailures;
  }
  function receiptMatches(g,x) {
    const state=g._npcActionState, p=state&&Array.isArray(state.politicalPending)&&
      state.politicalPending.filter(row=>row&&row.sourceId===x.source);
    const rs=state?.receipts?.[JSON.stringify([x.actionId,'execute'])];
    const origin=state?.politicalSources?.[x.actionId],signature=TM.PoliticalActions.signature;
    return !!p&&p.length===1&&p[0].status==='completed'&&p[0]._reviewProof===x.proof&&
      signature(p[0])===x.packet&&!!origin&&signature(origin)===x.origin&&
      p[0].result?.review?.matter===x.matter&&p[0].result?.review?.receipt===x.receipt&&
      !!rs&&signature(rs.result)===x.fact&&signature(p[0].result.results)===signature([rs.result])&&
      origin.actionId===x.actionId;
  }

  // Advisory only. An uncertain save, changed view, or unprovable match
  // yields no number; 0 means the verified narrator was given no visible rows.
  function confirmedView(s){
    const txn=s.txn, disk=txn?.canonicalSaveReceipt;
    return txn?.committed&&!txn.rolledBack&&!txn.saveWriteUnconfirmed&&lease(s)&&s.g.turn===s.turn+1&&
      disk?.state==='committed'&&disk.transactionId===txn.transactionId&&sameSeat(s);
  }
  function confirmedReceiptCount(s){
    const rows=s.verifiedStoryRows,exam=s.verifiedExamStoryRows,tax=s.verifiedTaxStoryRows;
    return confirmedView(s)&&rows&&exam&&tax&&rows.every(x=>receiptMatches(s.g,x))&&
      exam.every(x=>R.Civic.examPlaces.trialRetained(s.g,x.proof))&&tax.every(x=>R.Civic.landRemission.retained(s.g,x.proof))?
      rows.length+exam.length+tax.length:null;
  }
  function confirmedPublicFailure(s){
    const rows=s.verifiedPublicFailures;
    if(!confirmedView(s)||!rows||!R.Intake.publicFailuresStillMatch(s.g,rows))return null;
    return rows.length>0;
  }

  function startOffline(signal,port){
    if(R.Rehearsal?.authorized?.(port)!==true)return {ok:false,state:'blocked'};
    return start({signal},port);
  }
  R.Turn = {start:options=>start(options),startOffline,readiness,claim, bind, isTrial, current, run, mainResult, publicRefs, advanceReviewDeadlines, assertCommit,
    captureDrafts, restoreDraftFields, assertNoDrafts};
})(typeof window !== 'undefined' ? window : globalThis);
