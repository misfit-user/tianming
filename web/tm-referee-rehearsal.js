// Developer-authorized, same-browser rehearsal. Only isolated numeric limits are saved, not the grant or credentials.
(function(w){
  'use strict';
  const TM=w.TM,R=TM.Referee;
  const official=new Set(['sc-tianqi7-1627','sc-tang840-840','sc-jianyan1-1127-shaosong']);
  const worlds=new WeakMap(), launchLeases=new WeakMap(), turnLeases=new WeakMap();
  let staged=null,stagedArchive=null,session=null,busy=null,opening=false,launching=null,archiveOpening=null,epochId=0;
  const driverPorts=new WeakMap(), stoppedRechecks=new WeakMap(), lessonRemovals=new WeakMap(), courierLinks=new WeakMap(), archiveOffers=new WeakMap();
  const gen=()=>Number(w._tmLoadGen||0);
  const startEpoch=()=>Number(w._tmStartRequestEpoch||0);
  const emptyShelf=async db=>(await db?.isolationShelf?.())===true;
  const noKey=()=>!!w.P&&!String(w.P.ai?.key||'').trim()&&!String(w.P.ai?.secondary?.key||'').trim();
  const fail=reason=>({ok:false,reason});
  const off='本版不开放裁判设置。只可在隔离的离线预演窗试用。';
  const partition=TM.RefereeRehearsalStorage?.name||'';
  const isolated=()=>!!partition&&TM.RefereeRehearsalStorage?.local()&&noKey();
  const callLimit={key:'rehearsal_call_limit',max:60,label:'预演调用上限'};
  const waitLimit={key:'rehearsal_wait_limit',max:600,label:'预演答复时限'};
  const charsLimit={key:'rehearsal_chars_limit',max:10000000,label:'预演字符总上限'};
  function parseLimit(rule,value){
    const n=typeof value==='string'&&/^(0|[1-9][0-9]{0,7})$/.test(value.trim())?Number(value):value;
    if(!Number.isSafeInteger(n)||n<0||n>rule.max)throw Error(rule.label+'只收 0 至 '+rule.max+' 的整数。');
    return n;
  }
  function readLimit(rule){
    try{
      const v=TM.RefereeRehearsalStorage.scopedStorage().getItem(rule.key);
      return v==null?0:parseLimit(rule,v);
    }catch(_){return null;}
  }
  const elapsedNow=()=>w.performance?.now?.()??Date.now();
  function budgetView(){
    const g=w.GM,owned=g&&worlds.get(g);
    return !!owned&&isolated()&&g.running&&g._campaignId===owned.campaignId&&g._timelineId===owned.timelineId&&
      !g._loadHydrationPending&&!w._tmActiveLoadTransaction&&!w.__newui?.game?.perspective?.()?.previewing;
  }
  function limitView(rule){return budgetView()?{value:readLimit(rule)??'',max:rule.max}:null;}
  const readCallLimit=()=>limitView(callLimit), readWaitLimit=()=>limitView(waitLimit);
  const setCallLimit=value=>setLimit(callLimit,value), setWaitLimit=value=>setLimit(waitLimit,value);
  const readCharsLimit=()=>limitView(charsLimit),setCharsLimit=value=>setLimit(charsLimit,value);
  function setLimit(rule,raw){
    if(!budgetView()||busy||w.GM.busy||w.GM._endTurnBusy||w.GM._endTurnCommitPending||session?.pendingCommit)
      throw Error('只能在原预演窗空闲时改离线预算。');
    const n=parseLimit(rule,raw),store=TM.RefereeRehearsalStorage.scopedStorage();
    let prior,written=false;
    try{
      prior=store.getItem(rule.key);
      store.setItem(rule.key,String(n));written=true;
      if(store.getItem(rule.key)!==String(n))throw Error('回读不符');
    }catch(_){
      if(written)try{if(prior==null)store.removeItem(rule.key);else store.setItem(rule.key,prior);}catch(_){}
      throw Error('未能核实'+rule.label+'已保存。');
    }
    return n;
  }
  function waitReply(make,signal){
    const aborted=()=>Object.assign(Error('已停止等待本回合离线答复'),{code:'AI_ABORTED'});
    return new Promise((resolve,reject)=>{
      if(signal.aborted){reject(aborted());return;}
      const stop=()=>reject(aborted());
      signal.addEventListener('abort',stop,{once:true});
      Promise.resolve().then(()=>{
        if(signal.aborted)throw aborted();
        return make();
      }).then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop));
    });
  }
  // The standalone fixture owns this initial grant. URL flags can never enable
  // rehearsal, and even the developer bridge refuses occupied save shelves.
  async function stage(sid,factory){
    if(staged||stagedArchive||launching||session||opening||busy||!isolated()||w.GM?.running||!official.has(sid)||typeof factory!=='function')return fail(off);
    const oldG=w.GM,oldP=w.P,epoch=gen(),epochStart=startEpoch(),life=epochId,db=w.TM_SaveDB;
    if(!db||typeof db.isolationShelf!=='function'||typeof db.assertWritable!=='function')return fail('未能核定独立存档架。');
    opening=true;
    try{
      db.assertWritable();
      if(!await emptyShelf(db))return fail('此窗口已有存档，不用于裁判预演。请用全新的隔离预演窗口。');
      if(life!==epochId||w.GM!==oldG||w.P!==oldP||gen()!==epoch||startEpoch()!==epochStart||!isolated()||w.GM?.running)return fail(off);
      staged={sid,factory,oldG,oldP,epoch,epochStart,life};
      return {ok:true};
    }catch(_){return fail('未能核定独立存档架。');}
    finally{opening=false;}
  }
  function resumeMenu(menu){
    return !!menu&&menu.g===w.GM&&menu.p===w.P&&menu.gen===gen()&&menu.epoch===epochId&&
      !w.GM?.running&&!w._tmActiveLoadTransaction&&isolated()&&
      !w.__newui?.game?.perspective?.()?.previewing;
  }
  // The trusted local driver must provide a fresh fixed-reply factory.
  // Disk metadata only proves which volume it may offer, never permission.
  async function stageSavedArchive(sid,factory,mode){
    if(staged||stagedArchive||launching||session||opening||archiveOpening||busy||
       !official.has(sid)||typeof factory!=='function')return fail(off);
    const menu={g:w.GM,p:w.P,gen:gen(),epoch:epochId},db=w.TM_SaveDB;
    const read=mode==='initial'?db?.readInitialRefereeArchive:mode==='next'?db?.readNextRefereeArchive:db?.readCommittedRefereeArchive;
    if(!resumeMenu(menu)||typeof read!=='function')return fail(off);
    opening=true;
    try{
      const proof=await read.call(db,sid);
      if(db!==w.TM_SaveDB||!resumeMenu(menu)||!proof)return fail(mode==='initial'?'未能核到唯一尚未封盘的首回恢复点。':'找不到可核的原隔离双槽。');
      const {actor,faction,ruler,campaignId,timelineId,turn}=proof.stamp;
      const anchor=proof.anchor?Object.freeze({turn:proof.anchor.stamp.turn,json:proof.anchor.json,stamp:proof.anchor.stamp,
        writeId:proof.anchor.writeId,timestamp:proof.anchor.timestamp}):null;
      stagedArchive={...menu,sid,actor,faction,ruler,campaign:campaignId,timeline:timelineId,
        factory,archive:Object.freeze({mode,turn,json:proof.json,stamp:proof.stamp,anchor,writeId:proof.writeId,timestamp:proof.timestamp})};
      return {ok:true};
    }catch(_){return fail('未能核对原隔离双槽。');}
    finally{opening=false;}
  }
  const stageArchive=(sid,factory)=>stageSavedArchive(sid,factory,'committed');
  const stageInitialArchive=(sid,factory)=>stageSavedArchive(sid,factory,'initial');
  const stageNextArchive=(sid,factory)=>stageSavedArchive(sid,factory,'next');
  function offered(sid){
    return !!staged&&staged.oldG===w.GM&&staged.oldP===w.P&&staged.epoch===gen()&&staged.epochStart===startEpoch()&&staged.life===epochId&&!w.GM?.running&&
      isolated()&&(!sid||sid===staged.sid);
  }
  async function begin(sid){
    if(!offered(sid)||opening)return null;
    const s=staged;opening=true;
    try{
      if(!await emptyShelf(w.TM_SaveDB)||s!==staged||!offered(sid))return null;
      staged=null;
      const token={};launchLeases.set(token,s);launching=s;return token;
    }catch(_){return null;}
    finally{opening=false;}
  }
  function expect(token){
    const s=launchLeases.get(token);
    if(!s||s!==launching||s.life!==epochId||s.oldG!==w.GM||s.oldP!==w.P||
       s.epoch!==gen()||s.epochStart!==startEpoch()||s.start||!isolated())return false;
    s.start=startEpoch()+1;
    return true;
  }
  // Called only when the existing opening constructor actually creates its own GM.
  function constructed(sid,id,g){
    const s=launching;
    if(!s||s.life!==epochId||!s.start||s.start!==id||id!==startEpoch()||s.sid!==sid||
       g!==w.GM||g===s.oldG||w.P!==s.oldP||gen()!==s.epoch||s.world||!g._campaignId||!g._timelineId)return;
    s.world=g;
    worlds.set(g,Object.freeze({campaignId:g._campaignId,timelineId:g._timelineId}));
  }
  async function bind(token){
    const s=launchLeases.get(token);launchLeases.delete(token);
    const g=w.GM;
    const valid=()=>s&&s===launching&&s.life===epochId&&s.world===g&&g===w.GM&&w.P===s.oldP&&
      s.epoch===gen()&&s.start===startEpoch()&&g.sid===s.sid&&g.turn===1&&g.running===true&&
      g._isFreshNewGame===true&&(!g.clock||g.clock.enabled===false)&&isolated();
    try{
      if(!valid()||!await emptyShelf(w.TM_SaveDB)||!valid())return false;
      const live=R.Pending.playerSeat(g);
      if(!live)return false;
      session={g,p:w.P,gen:gen(),sid:g.sid,campaign:g._campaignId,timeline:g._timelineId,
        actor:live.a.id,faction:live.f.id,ruler:live.ruler,factory:s.factory};
      return true;
    }catch(_){return false;}
    finally{if(s===launching)launching=null;}
  }
  function isWorld(){return !!w.GM&&worlds.has(w.GM);}
  function storageIdentity(){return w.GM&&worlds.get(w.GM);}
  function same(s){
    if(!s||session!==s||s.g!==w.GM||s.p!==w.P||s.gen!==gen()||s.sid!==s.g.sid||
      s.campaign!==s.g._campaignId||s.timeline!==s.g._timelineId||!isolated()||
      s.g.playerCharacterId!==s.actor||s.g.clock&&s.g.clock.enabled!==false)return false;
    const live=R.Pending.playerSeat(s.g);
    return !!live&&live.a.id===s.actor&&live.f.id===s.faction&&live.ruler===s.ruler;
  }
  const ownsView=(g,p)=>session?.g===g&&session?.p===p&&same(session);
  const craftTickets=new WeakMap();
  function craftSeat(g){
    return isolated()&&g?.running&&!g.busy&&!g._endTurnBusy&&!g._endTurnCommitPending&&!g._loadHydrationPending&&
      !w.__newui?.game?.perspective?.()?.previewing?R.Pending?.playerSeat(g):null;
  }
  // Deliberate player action on the original public notice, not a judge decision.
  const caseReviewTickets=new WeakMap(),caseReviewDates=Object.freeze([5,15,30]);
  function humanPublicCase(id,requireOpenDeadline){
    const g=w.GM,s=session;
    if(!g||busy||archiveOpening||s?.pendingCommit||w._tmActiveLoadTransaction||
        !craftSeat(g)?.ruler||!ownsView(g,w.P))return null;
    try{
      const day=TM.SimTime?.now(g),time=TM.Timeline;
      const view=(requireOpenDeadline?time?.openCaseReviewView:time?.caseReviewView)?.(g,id);
      return Number.isSafeInteger(day+30)&&day>=0&&view?{s,g,day,turn:g.turn,view}:null;
    }catch(_){return null;}
  }
  const humanCaseReview=id=>humanPublicCase(id,true);
  const canScheduleCaseReview=id=>!!humanCaseReview(id);
  function prepareCaseReview(id){
    const q=humanCaseReview(id);if(!q)return null;
    const token=Object.freeze({});
    caseReviewTickets.set(token,q);
    return {token,title:q.view.title,text:q.view.text,dates:caseReviewDates.map(days=>({days,day:q.day+days}))};
  }
  function confirmCaseReview(token,days){
    const q=caseReviewTickets.get(token);caseReviewTickets.delete(token);
    const cur=q&&humanCaseReview(q.view.id);
    if(!cur||cur.s!==q.s||cur.turn!==q.turn||cur.day!==q.day||cur.view.signature!==q.view.signature||
       !caseReviewDates.includes(days))return fail('原案、职掌或日序已变，请重阅当下公开原件。');
    const result=TM.Timeline.scheduleCaseReview(q.g,q.view.id,q.view.signature,days,'player-case-review:'+q.turn+':'+q.view.id);
    return result.ok?{ok:true,day:result.entry.day}:fail(result.reason);
  }
  const cancelCaseReview=token=>caseReviewTickets.delete(token);
  // Expose two already implemented options only when the actual case carries
  // the original template's exact option. Never fill in a missing option or
  // use the legacy loose "first pending case" text routing.
  const caseRulingTickets=new WeakMap();
  const humanRulings=new Set(['moderate','leave']);
  function humanCaseRuling(id){
    const q=humanPublicCase(id,false);if(!q)return null;
    try{
      const {g}=q,engine=w.CorruptionEngine,history=g.corruption.history?.exposedCases;
      const original=g.corruption.activeCases.find(r=>r?.id===id);
      if(!Array.isArray(history)||history.some(r=>r?.id===id)||
         g.evtLog.some(r=>r?.ref===id&&r.type==='朝代')||original._refereePlayerRuling||
         typeof engine?.applyCaseHandling!=='function'||typeof TM.AIChange?.WriteGuards?.runAtomicMutation!=='function')return null;
      const templates=engine.EXPOSURE_CASES.filter(t=>t?.id===original.templateId);
      const supplied=original.options,options=templates.length===1&&templates[0].options;
      if(!Array.isArray(supplied)||!Array.isArray(options))return null;
      const picks=[];
      for(const key of humanRulings){
        const stock=options.filter(o=>o?.id===key),row=supplied.filter(o=>o?.id===key);
        if(stock.length===1&&row.length===1&&engine.boundedPlayerCaseOption?.(row[0])===true&&
           JSON.stringify(stock[0])===JSON.stringify(row[0]))
          picks.push({id:key,label:stock[0].label});
      }
      return picks.length?{...q,original,picks}:null;
    }catch(_){return null;}
  }
  const canRuleCase=id=>!!humanCaseRuling(id);
  function prepareCaseRuling(id){
    const q=humanCaseRuling(id);if(!q)return null;
    const token=Object.freeze({});
    caseRulingTickets.set(token,q);
    return {token,title:q.view.title,text:q.view.text,options:q.picks.map(o=>({...o}))};
  }
  function confirmCaseRuling(token,choice){
    const q=caseRulingTickets.get(token);caseRulingTickets.delete(token);
    const cur=q&&humanCaseRuling(q.view.id),picked=cur?.picks.find(o=>o.id===choice);
    if(!picked||cur.s!==q.s||cur.original!==q.original||cur.turn!==q.turn||cur.day!==q.day||
       cur.view.signature!==q.view.signature||!q.picks.some(o=>o.id===choice&&o.label===picked.label))
      return fail('原案、原选项或当下职掌已变，须重新核对。');
    const {g,s,turn,day,original,view}=cur,id=view.id;
    const result=TM.AIChange.WriteGuards.runAtomicMutation(()=>{
      const timeline=TM.Timeline,reminder=timeline.prepareCaseReviewRetirement(g,id,view.signature);
      const landed=w.CorruptionEngine.applyCaseHandling(id,choice);
      const matching=g.corruption.history.exposedCases.filter(r=>r?.id===id);
      const notices=g.evtLog.filter(r=>r?.type==='朝代'&&r.ref===id);
      const record=matching[0],note=notices[0];
      if(!landed?.success||landed.case!==record||landed.option?.id!==choice||matching.length!==1||
         record.status!=='resolved'||record.resolvedTurn!==turn||record.resolvedAction!==choice||
         notices.length!==1||note.turn!==turn||note.credibility!=='high'||note.text!=='「'+original.name+'」：'+picked.label||
         g.corruption.activeCases.some(r=>r?.id===id))
        return fail('原吏治簿未能同时核明原案与处置录事。');
      record._refereePlayerRuling={schema:1,campaign:s.campaign,timeline:s.timeline,shelf:partition,
        actor:s.actor,faction:s.faction,turn,day,case:id,origin:view.origin,choice,notice:view.publicText};
      const retired=reminder?timeline.finishCaseReviewRetirement(g,reminder,{...s,turn},choice):null;
      if(reminder&&!retired)return fail('原复核期限在处置时改变，未改案簿。');
      return {ok:true,retired};
    });
    return result.ok?{ok:true,label:picked.label,retired:result.retired}:fail('原处置未能核明，原案与账目未改。');
  }
  const cancelCaseRuling=token=>caseRulingTickets.delete(token);
  function requestOriginalRecall(g,letter){
    if(!isolated()||g!==w.GM||!letter)return null;
    const api=R.Civic?.edictTransit,seat=R.Pending?.playerSeat(g);
    const original=letter._refereeDispatch===g._campaignId||seat&&
      api?.identifiesOriginal?.(g,letter,{actor:seat.a.id,faction:seat.f.id});
    if(!original)return null; // Ordinary mail keeps its stock condition and chance.
    return !!(craftSeat(g)?.ruler&&ownsView(g,w.P)&&api?.requestRecall?.(g,letter));
  }
  function craftReceipt(g,seat){
    const rows=Array.isArray(g._tyrantHistory)?g._tyrantHistory.filter(row=>{
      const r=row?.refereeCraft;
      return r?.actor===seat.a.id&&r.campaign===g._campaignId&&
        (r.timeline===g._timelineId||r.timeline===g._parentTimelineId)&&r.turn===row.turn&&r.turn<=g.turn&&
        r.id===r.timeline+'/play_craft/'+r.turn&&Array.isArray(row.acts)&&row.acts.length===1&&row.acts[0]==='play_craft'&&
        Number.isFinite(r.before)&&r.before>0&&r.before<=100&&r.after===w._tyrantActivityStress(r.before,-15);
    }):[];
    if(!rows.length)return null;
    const r=rows.at(-1).refereeCraft;
    return rows.filter(row=>row.refereeCraft.turn===r.turn).length===1?{turn:r.turn,before:r.before,after:r.after}:null;
  }
  function craftView(){
    const g=w.GM,seat=craftSeat(g);
    if(!seat?.ruler||typeof w._tyrantActivityStress!=='function')return null;
    const spent=Array.isArray(g._tyrantHistory)&&g._tyrantHistory.some(row=>row?.turn===g.turn&&Array.isArray(row.acts)&&row.acts.includes('play_craft'));
    return {active:ownsView(g,w.P)&&!busy&&!session?.pendingCommit,spent,
      receipt:craftReceipt(g,seat)};
  }
  function prepareCraft(){
    const g=w.GM,view=craftView(),actor=craftSeat(g)?.a,selected=w.TyrantActivitySystem?.selectedActivities;
    if(!view?.active||view.spent||!Array.isArray(selected)||selected.filter(id=>id==='play_craft').length!==1||
       !Number.isFinite(actor?.stress)||actor.stress<=0||actor.stress>100)return null;
    const token=Object.freeze({});
    craftTickets.set(token,{g,p:w.P,actor,turn:g.turn,gen:gen(),before:actor.stress});
    return token;
  }
  function confirmCraft(token){
    const q=craftTickets.get(token);craftTickets.delete(token);
    const g=w.GM,view=craftView(),seat=craftSeat(g),selected=w.TyrantActivitySystem?.selectedActivities;
    if(!q||!view?.active||view.spent||q.g!==g||q.p!==w.P||q.turn!==g.turn||q.gen!==gen()||
       q.actor!==seat?.a||q.before!==seat.a.stress||!Array.isArray(selected)||selected.filter(id=>id==='play_craft').length!==1)
      return {ok:false};
    const defs=w.TYRANT_ACTIVITIES?.filter(a=>a?.id==='play_craft'),def=defs?.[0],history=g._tyrantHistory;
    const guards=TM.AIChange?.WriteGuards;
    if(defs?.length!==1||def.stress!==-15||def.costType||def.costPct||def.gainType||def.gainPct||
       (history!=null&&(!Array.isArray(history)||history.some(row=>!Array.isArray(row?.acts))))||
       typeof guards?.runAtomicMutation!=='function'||typeof w._recordTyrantActivity!=='function')return {ok:false};
    const turn=g.turn,before=q.before,after=w._tyrantActivityStress(before,def.stress);
    const receipt={id:g._timelineId+'/play_craft/'+turn,actor:q.actor.id,campaign:g._campaignId,timeline:g._timelineId,turn,before,after};
    const r=guards.runAtomicMutation(()=>{
      q.actor.stress=after;
      w._recordTyrantActivity(['play_craft'],receipt);
      const witness=craftReceipt(g,seat);
      return witness?.turn===turn&&witness.before===before&&witness.after===after?{ok:true}:{ok:false,reason:'私行回执未能核对'};
    });
    if(!r.ok)return {ok:false};
    w.TyrantActivitySystem.selectedActivities=selected.filter(id=>id!=='play_craft');
    return {ok:true,receipt:{turn,before,after}};
  }
  function cancelLaunch(token){
    const s=launchLeases.get(token);
    launchLeases.delete(token);
    if(s&&s===launching)retire();
  }
  function retire(){
    epochId++;staged=null;stagedArchive=null;launching=null;archiveOpening=null;session=null;
    if(busy)busy.controller.abort();
  }
  function state(){
    if(!partition)return {visible:false};
    if(!same(session))return {visible:true,ready:false,reason:'原预演资格已结束；不会代切普通推演。'};
    if(busy||archiveOpening||session.pendingCommit)return {visible:true,ready:false,reason:'本回合仍在核账或等待存盘确认。'};
    const r=R.Turn.readiness(session.g,session.p,true);
    return {visible:true,ready:r.ok,reason:r.reason||'',...(r.draftKinds?{draftKinds:r.draftKinds}:{}),
      ...(r.originalCouncil?{originalCouncil:r.originalCouncil}:{})};
  }
  function request(){
    const st=state(),s=session;
    if(!st.ready&&!st.draftKinds?.length)return st;
    if(!same(s))return state();
    // Due-custody review does not need a turn lease. A positively identified
    // open draft still blocks proceeding, but not checking authorized cases.
    let custodyReview=false;
    try{custodyReview=R.Custody?.needsReview()===true;}catch(_){/* no reminder if the current viewer cannot be confirmed */}
    if(!same(s))return state();
    if(!st.ready)return custodyReview?{...st,custodyReview}:st;
    // 此结果只供当前玩家的确认卷展示；不随回合许可、案单、模型或存档发出。
    let appointment='unverified';
    try{appointment=R.Pending.appointmentPreflight(s.g);}catch(_){/* read-only evidence may be incomplete */}
    if(!same(s))return state();
    const ticket={},calls=readLimit(callLimit),wait=readLimit(waitLimit),chars=readLimit(charsLimit);
    if(calls===null||wait===null||chars===null)return {...st,ready:false,reason:'未能核实本机离线预算。请回离线预演设置重新保存。'};
    turnLeases.set(ticket,{session:s,turn:s.g.turn,callLimit:calls,waitLimit:wait,charsLimit:chars});
    return {...st,ticket,appointment,custodyReview,...(calls?{callLimit:calls}:{}),...(wait?{waitLimit:wait}:{}),...(chars?{charsLimit:chars}:{})};
  }
  function lessonView(){
    const s=session,g=w.GM;
    if(!same(s)||busy||s.pendingCommit||!g?.running||g.busy||g._endTurnBusy||
       g._endTurnCommitPending||g._loadHydrationPending||w.__newui?.game?.perspective?.()?.previewing)return null;
    return {s,g,seat:R.Pending.playerSeat(g)};
  }
  function readPlayerLessons(){
    try{
      const v=lessonView();
      return v?R.Intake.playerLessonMethods(v.g,v.seat):null;
    }catch(_){return null;}
  }
  function lessonRemovalPending(){
    return !!lessonView()?.s.lessonRemoval;
  }
  function prepareLessonRemoval(){
    try{
      const v=lessonView(),row=v&&R.Intake.playerLessonSource(v.g,v.seat);
      if(!row||v.s.lessonRemoval)return null;
      const token={};
      lessonRemovals.set(token,{s:v.s,turn:v.g.turn,row,proof:JSON.stringify(row)});
      return token;
    }catch(_){return null;}
  }
  function confirmLessonRemoval(token){
    const choice=lessonRemovals.get(token);
    lessonRemovals.delete(token);
    try{
      const v=lessonView();
      if(!v||!choice||v.s!==choice.s||v.s.lessonRemoval||v.g.turn!==choice.turn||
         R.Intake.playerLessonSource(v.g,v.seat)!==choice.row||JSON.stringify(choice.row)!==choice.proof)return false;
      v.s.lessonRemoval=Object.freeze({row:choice.row,proof:choice.proof,turn:choice.turn});
      return true;
    }catch(_){return false;}
  }
  function cancelLessonRemoval(){
    const v=lessonView();
    if(!v?.s.lessonRemoval)return false;
    v.s.lessonRemoval=null;
    return true;
  }
  function publicRecord(g,turn){
    const rule=R.PublicHistory;
    if(!rule||!Array.isArray(g.shijiHistory))return null;
    const rows=g.shijiHistory.filter(row=>row?.turn===turn);
    return rows.length===1&&rows[0].generatedBy===rule.tag&&rows[0].refereeHistory===rule.copyTag?rows[0]:null;
  }
  // Original local archive only: a read, not a session grant or exported chronicle.
  function eligiblePublicAnnals(idx,turn){
    const g=w.GM;
    if(!isolated()||!g?.running||busy||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||
       session?.pendingCommit||w.__newui?.game?.perspective?.()?.previewing||!Number.isSafeInteger(idx)||idx<0||
       !R.Pending?.playerSeat(g))return null;
    const row=publicRecord(g,turn);
    if(!row||g.shijiHistory[idx]!==row||
       ['private','secret','hidden','_hidden','isHidden','_secret','screened'].some(k=>row[k])||row.public===false||
       row.visibility!==undefined&&row.visibility!=='public'||row.audience!==undefined&&row.audience!=='public')return null;
    return g;
  }
  function readCourierReturn(g,l){
    const turn=l?._refereeCourierReturned?.turn;
    if(g!==w.GM||l?.status!=='returned'||!Number.isSafeInteger(turn))return false;
    const record=publicRecord(g,turn),idx=record?g.shijiHistory.indexOf(record):-1;
    try{return eligiblePublicAnnals(idx,turn)===g&&R.Civic?.edictTransit?.readReply(g,R.Pending.playerSeat(g),l)===true;}
    catch(_){return false;}
  }
  function readPublicAnnals(idx,turn,audit=false){
    const g=eligiblePublicAnnals(idx,turn);
    if(!g||audit===true&&w._tmActiveLoadTransaction)return null;
    try{return audit===true?R.Turn.publicMemoAudit(g,turn):R.Turn.publicMemoFact(g,turn);}catch(_){return null;}
  }
  function readPublicReviewAnnals(idx,turn){
    const g=eligiblePublicAnnals(idx,turn);
    try{return g?R.Turn.publicReviewFacts(g,turn):null;}catch(_){return null;}
  }
  const carryLinks=new WeakMap();
  let carryView=0;
  const invalidateCarryView=()=>{carryView++;};
  function readPublicCarryAnnals(idx,turn,withLinks=false){
    const g=eligiblePublicAnnals(idx,turn);
    if(!g||w._tmActiveLoadTransaction)return null;
    try{
      const rows=R.Turn.publicCarryEvidence(g,turn);
      if(!rows?.length)return null;
      if(withLinks!==true)return Object.freeze(rows.map(x=>x.fact));
      const seat=R.Pending.playerSeat(g);
      return Object.freeze(rows.map(x=>{
        const token={};
        carryLinks.set(token,{g,p:w.P,generation:gen(),epoch:epochId,view:carryView,
          line:g._timelineId,campaign:g._campaignId,actor:seat.a.id,side:seat.f.id,ruler:seat.ruler,worldTurn:g.turn,
          idx,turn,record:g.shijiHistory[idx],anchor:x.anchor,key:x.key,proof:x.proof});
        return Object.freeze({...x.fact,token});
      }));
    }catch(_){return null;}
  }
  function takeOriginalCarry(token){
    const b=carryLinks.get(token);
    carryLinks.delete(token);
    if(!b)return null;
    // Each read snapshots just the current public original, never a normal
    // issue selector, connection, or authority to decide this issue.
    const read=()=>{
      try{
        const g=eligiblePublicAnnals(b.idx,b.turn);
        if(g!==b.g||w.P!==b.p||gen()!==b.generation||epochId!==b.epoch||carryView!==b.view||
           w._tmActiveLoadTransaction||g._timelineId!==b.line||g._campaignId!==b.campaign||
           g.turn!==b.worldTurn||g.shijiHistory[b.idx]!==b.record)return null;
        const seat=R.Pending.playerSeat(g);
        if(!seat||seat.a.id!==b.actor||seat.f.id!==b.side||seat.ruler!==b.ruler)return null;
        const rows=R.Turn.publicCarryEvidence(g,b.turn)?.filter(x=>x.anchor===b.anchor&&x.key===b.key&&x.proof===b.proof);
        return rows?.length===1?Object.freeze({...rows[0].fact,description:rows[0].description}):null;
      }catch(_){return null;}
    };
    return read()?read:null;
  }
  function readPublicFailureAnnals(idx,turn){
    const g=eligiblePublicAnnals(idx,turn);
    try{return g&&!w._tmActiveLoadTransaction?R.Turn.publicFailureFacts(g,turn):null;}catch(_){return null;}
  }
  function readPublicCourierAnnals(idx,turn,withLinks=false){
    const g=eligiblePublicAnnals(idx,turn),api=R.Civic?.edictTransit;
    if(!g||!api)return null;
    try{
      const seat=R.Pending.playerSeat(g);
      if(withLinks!==true)return api.playerArrivals(g,turn,seat);
      const rows=api.playerArrivalLinks(g,turn,seat);
      return rows.length?rows.map(x=>{
        const token={};
        courierLinks.set(token,{g,p:w.P,generation:gen(),line:g._timelineId,worldTurn:g.turn,idx,turn,id:x.id,anchor:x.anchor,proof:x.proof});
        return Object.freeze({...x.fact,token});
      }):null;
    }catch(_){return null;}
  }
  function takeOriginalCourier(token){
    const bound=courierLinks.get(token);
    courierLinks.delete(token);
    if(!bound)return null;
    const locate=()=>{
      try{
        const g=eligiblePublicAnnals(bound.idx,bound.turn);
        if(g!==bound.g||w.P!==bound.p||gen()!==bound.generation||g._timelineId!==bound.line||g.turn!==bound.worldTurn)return null;
        const rows=R.Civic.edictTransit.playerArrivalLinks(g,bound.turn,R.Pending.playerSeat(g))
          .filter(x=>x.id===bound.id&&x.anchor===bound.anchor&&x.proof===bound.proof);
        return rows.length===1?bound.id:null;
      }catch(_){return null;}
    };
    return locate()?locate:null;
  }
  function mayReopenArchive(s){
    return same(s)&&!opening&&!busy&&!s.pendingCommit&&!s.g.busy&&!s.g._endTurnBusy&&
      !s.g._endTurnCommitPending&&!s.g._loadHydrationPending&&!w._tmActiveLoadTransaction&&
      !w.__newui?.game?.perspective?.()?.previewing&&s.archive?.turn===s.g.turn;
  }
  const canReopenArchive=(mode='committed')=>!archiveOpening&&
    (mode==='committed'&&mayReopenArchive(session)||resumeMenu(stagedArchive)&&stagedArchive.archive.mode===mode);
  function offerArchiveResume(mode='committed'){
    if(!canReopenArchive(mode))return null;
    const token={};
    const fromMenu=mode!=='committed'||!mayReopenArchive(session),s=fromMenu?stagedArchive:session;
    archiveOffers.set(token,{s,fromMenu,proof:s.archive,epoch:epochId});
    return token;
  }
  async function originalArchivePair(db,grant,valid,readState=false){
    const {s,proof}=grant;
    if(proof.mode==='initial'||proof.mode==='next'){
      const first=proof.mode==='initial';
      if(first){
        const available=await db.list();
        if(!valid()||available?.length!==1||available[0].id!=='pre_endturn')return null;
      }else if(!proof.anchor||!await originalArchivePair(db,{s,proof:proof.anchor},valid))return null;
      const row=await db.load('pre_endturn');
      if(!valid()||!row||row.id!=='pre_endturn'||row.type!=='pre_endturn'||row.turn!==proof.turn||
         row.commitState!=='committed'||row.snapshotId!==proof.stamp.snapshotId||
         row.campaignId!==s.campaign||row.timelineId!==s.timeline||
         JSON.stringify(first?row.refereeInitialArchive:row.refereeNextArchive)!==JSON.stringify(proof.stamp)||
         JSON.stringify(row.gameState)!==proof.json)return null;
      return readState?row.gameState:true;
    }
    for(const id of ['autosave','slot_0']){
      const row=await db.load(id);
      if(!valid()||!row||row.id!==id||row.type!=='auto'||row.turn!==proof.turn||
         row.campaignId!==s.campaign||row.timelineId!==s.timeline||
         proof.writeId&&row.refereeWriteId!==proof.writeId||
         proof.stamp&&(JSON.stringify(row.refereeArchive)!==JSON.stringify(proof.stamp)||row.timestamp!==proof.timestamp)||
         JSON.stringify(row.gameState)!==proof.json)return null;
      if(id==='slot_0'&&readState)return row.gameState;
    }
    return true;
  }
  // Deliberate original archive resume, distinct from ordinary loading. A
  // live fixed-reply grant may reenter only its most recent native paired
  // commit. No file, earlier restore point, URL or copied object carries it.
  async function reopenArchive(token,stillHere,watchRead){
    const offer=archiveOffers.get(token);
    archiveOffers.delete(token);
    const originalGrant=()=>offer?.fromMenu?stagedArchive===offer.s&&resumeMenu(offer.s):mayReopenArchive(offer?.s);
    if(!offer||archiveOpening||offer.epoch!==epochId||!originalGrant()||
       offer.s.archive!==offer.proof||typeof stillHere!=='function'||stillHere()!==true)return false;
    const {s,proof}=offer,db=w.TM_SaveDB,manager=w.SaveManager;
    if(!db||!manager||typeof w.fullLoadGame!=='function')return false;
    archiveOpening=offer;
    let read=null,loaded=null;
    const occupied=()=>archiveOpening===offer&&offer.epoch===epochId&&db===w.TM_SaveDB&&manager===w.SaveManager&&
      stillHere()===true&&isolated()&&!w.__newui?.game?.perspective?.()?.previewing;
    const original=()=>occupied()&&originalGrant()&&s.archive===proof;
    try{
      read=manager.beginRead(proof.mode==='initial'||proof.mode==='next'?'pre_endturn':'slot_0',false);
      if(!read)return false;
      watchRead?.(read);
      db.assertWritable();
      if(!await db.isolationShelf({campaignId:s.campaign,timelineId:s.timeline})||!original()||!read.current())return false;
      const saved=await originalArchivePair(db,offer,()=>original()&&read.current(),true);
      if(!saved?.GM||!saved.P||!original()||!read.claim())return false;
      let wrapper={gameState:saved};
      if(w.SaveMigrations)wrapper=w.SaveMigrations.run(wrapper);
      session=null;stagedArchive=null; // revoke old tickets before the actual load
      const current=(g,p)=>occupied()&&w.GM===g&&w.P===p&&g!==s.g&&p!==s.p&&gen()===s.gen+1&&
        g.turn===proof.turn&&g.sid===s.sid&&g._campaignId===s.campaign&&g._timelineId===s.timeline&&
        g.playerCharacterId===s.actor&&(!g.clock||g.clock.enabled===false);
      const eligible=(g,p)=>current(g,p)&&g.running&&(()=>{
        const seat=R.Pending.playerSeat(g);
        return seat?.a.id===s.actor&&seat.f.id===s.faction&&seat.ruler===s.ruler;
      })();
      const then=await w.fullLoadGame(wrapper,{source:proof.mode==='initial'?'referee-initial-recovery':proof.mode==='next'?'referee-current-recovery':'referee-original-archive',preserveTimeline:true,
        beforeCommit:async ({GM:g,P:p,transaction})=>{
          const valid=()=>eligible(g,p)&&manager.pendingRead===read&&read.applying&&
            transaction===w._tmActiveLoadTransaction&&transaction.GM===s.g&&transaction.P===s.p;
          if(!valid()||!await originalArchivePair(db,offer,valid)||!valid())
            throw Error('原隔离双槽或在局视角已变，未能续办');
          db.assertWritable();
          loaded={g,p};
        }
      });
      if(then===false||!loaded||w._tmActiveLoadTransaction||!eligible(loaded.g,loaded.p))return false;
      worlds.set(loaded.g,Object.freeze({campaignId:s.campaign,timelineId:s.timeline}));
      session={g:loaded.g,p:loaded.p,gen:gen(),sid:s.sid,campaign:s.campaign,timeline:s.timeline,
        actor:s.actor,faction:s.faction,ruler:s.ruler,factory:s.factory,
        archive:proof.mode==='initial'?null:proof.mode==='next'?proof.anchor:proof,reopened:{proof,db}};
      return true;
    }catch(_){return false;}
    finally{
      read?.finish();
      if(archiveOpening===offer)archiveOpening=null;
    }
  }
  function stoppedWorld(s,turn,genAfter,epoch){
    const g=s.g,p=s.p;
    if(epoch!==epochId||w.GM!==g||w.P!==p||genAfter!==s.gen+1||genAfter!==gen()||
       !worlds.has(g)||!isolated()||!g.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||
       g._loadHydrationPending||g.turn!==turn||g.sid!==s.sid||g._campaignId!==s.campaign||
       g._timelineId!==s.timeline||g.playerCharacterId!==s.actor||g.clock&&g.clock.enabled!==false||
       w.__newui?.game?.perspective?.()?.previewing)return false;
    const live=R.Pending.playerSeat(g);
    return !!live&&live.a.id===s.actor&&live.f.id===s.faction&&live.ruler===s.ruler;
  }
  function offerRecheck(s,turn,epoch,snapshotId,checkpoint,baseline){
    const generation=gen();
    if(typeof snapshotId!=='string'||!snapshotId||checkpoint?.snapshotId!==snapshotId||
        !stoppedWorld(s,turn,generation,epoch))return null;
    const token={};
    stoppedRechecks.set(token,{s,turn,generation,epoch,snapshotId,checkpoint,baseline});
    return token;
  }
  function pairStamp(rows,s,turn){
    if(!Array.isArray(rows)||!rows.every(x=>x?.campaignId===s.campaign&&x.timelineId===s.timeline))return null;
    const pair=rows.filter(x=>x.id==='slot_0'||x.id==='autosave').sort((a,b)=>a.id.localeCompare(b.id));
    if(!pair.length)return turn===1?'[]':null;
    if(pair.length!==2||pair[0].id===pair[1].id||pair.some(x=>x.turn!==turn))return null;
    return JSON.stringify(pair.map(x=>[x.id,x.turn,x.snapshotId,x.commitState,x.timestamp]));
  }
  async function stoppedShelf(stop){
    const db=w.TM_SaveDB,rows=await db.list(),pair=pairStamp(rows,stop.s,stop.turn);
    if(pair===null||stop.baseline!==undefined&&pair!==stop.baseline)return false;
    const pre=rows.filter(x=>x.id==='pre_endturn');
    if(pre.length!==1||pre[0].snapshotId!==stop.snapshotId||pre[0].commitState!=='committed'||
       pre[0].turn!==stop.turn)return false;
    const loaded=await db.load('pre_endturn');
    return db===w.TM_SaveDB&&!!loaded&&loaded.snapshotId===stop.snapshotId&&loaded.commitState==='committed'&&
      loaded.turn===stop.turn&&loaded.campaignId===stop.s.campaign&&loaded.timelineId===stop.s.timeline&&
      JSON.stringify(loaded.gameState)===stop.checkpoint.json;
  }
  async function recheckStopped(token,stillHere){
    const stop=stoppedRechecks.get(token);
    stoppedRechecks.delete(token);
    const valid=()=>!!stop&&!session&&!busy&&!staged&&!launching&&!opening&&typeof stillHere==='function'&&
      stillHere()===true&&stoppedWorld(stop.s,stop.turn,stop.generation,stop.epoch);
    try{
      if(!valid())return false;
      w.TM_SaveDB.assertWritable();
      if(!await stoppedShelf(stop)||!valid())return false;
      w.TM_SaveDB.assertWritable();
      // New object: never revive earlier turn tickets. This only restores
      // eligibility for a fresh native confirmation, never runs a turn.
      session={...stop.s,gen:stop.generation,pendingCommit:false,lessonRemoval:null,recheck:stop};
      return true;
    }catch(_){return false;}
  }
  function packetChars(value){
    // Count Unicode characters in the actual local exchange shape, not
    // estimated model tokens, money, or the provider's usage fields.
    try{
      let n=0;const wire=JSON.stringify(value);
      if(typeof wire==='string')for(const unit of wire)n++;
      return n;
    }catch(_){return 0;}
  }
  async function run(ticket,{onCommitted,onRestored,onProgress,onCaseProgress,onUsage}={}){
    const check=turnLeases.get(ticket);turnLeases.delete(ticket);
    const s=check?.session;
    if(!same(s)||busy||check.turn!==s.g.turn)return {ok:false,state:'blocked',sameView:same(s)};
    const r=state();if(!r.ready)return {ok:false,state:'blocked',sameView:same(s)};
    if(check.callLimit!==readLimit(callLimit)||check.waitLimit!==readLimit(waitLimit)||check.charsLimit!==readLimit(charsLimit))return {ok:false,state:'blocked',sameView:true,budgetChanged:true};
    const controller=new AbortController(), turn=check.turn, epoch=epochId;
    const job={controller,ticket};busy=job;
    // Use the requested turn only before entering inference. The canonical
    // commit advances that turn, so the in-transaction view lease stays separate.
    const currentStart=()=>busy===job&&!controller.signal.aborted&&same(s)&&s.g.turn===turn;
    let stopNotice=false,restoredView=false,progressStage=-1,lastCaseProgress='',checkpoint=null;
    const usage={calls:0,judge:0,chronicle:0,verify:0,other:0,sent:0,received:0};
    const metered=typeof onUsage==='function';
    let usageView=true,actualCalls=0,exchanged=0,budgetStop='',optionalCheckSkipped=false;
    function beyondCharacters(size){return check.charsLimit&&(size<1||exchanged+size>check.charsLimit);}
    let deadline=null,timer=null,optionalWait=null;
    function stopClock(){
      if(timer!==null)w.clearTimeout(timer);
      timer=null;deadline=null;
    }
    function timeOut(){
      if(!currentStart()||progressStage>=2||deadline===null)return false;
      const remain=deadline-elapsedNow();
      if(remain>0)return false;
      stopClock();
      if(optionalWait){optionalCheckSkipped=true;optionalWait.abort();}
      else {budgetStop='wait';controller.abort();}
      return true;
    }
    function alarm(){
      timer=null;
      if(currentStart()&&progressStage<2&&deadline!==null&&!timeOut())
        timer=w.setTimeout(alarm,Math.max(1,deadline-elapsedNow()));
    }
    function beginClock(){
      if(!check.waitLimit||deadline!==null)return;
      deadline=elapsedNow()+check.waitLimit*1000;
      timer=w.setTimeout(alarm,check.waitLimit*1000);
    }
    const publishUsage=()=>{
      if(!currentStart()||w.__newui?.game?.perspective?.()?.previewing){usageView=false;return;}
      if(usageView)try{onUsage(Object.freeze({...usage}));}catch(_){/* UI telemetry cannot interrupt the turn */}
    };
    try{
      if(await w.TM_SaveDB.isolationShelf(storageIdentity())!==true||!currentStart())
        return {ok:false,state:'blocked',sameView:same(s),reason:'此存档架不再属于本预演。'};
      if(s.recheck){
        if(!await stoppedShelf(s.recheck)||!currentStart()){
          if(currentStart())retire();
          return {ok:false,state:'blocked',sameView:false};
        }
      }
      // Record the prior pair before any native write. No baseline means no
      // retry offer after an immediate abort, not denial of the original play.
      let baseline=null;
      try{baseline=pairStamp(await w.TM_SaveDB.list(),s,turn);}catch(_){}
      if(!currentStart())return {ok:false,state:'blocked',sameView:same(s)};
      // A sibling writer may finish while the reopened volume is merely
      // on screen. The first new confirmation must still match the source.
      if(s.reopened){
        const entry=s.reopened;
        if(entry.db!==w.TM_SaveDB||!await originalArchivePair(entry.db,{s,proof:entry.proof},currentStart)||!currentStart()){
          if(currentStart())retire();
          return {ok:false,state:'blocked',sameView:false};
        }
      }
      const gate=R.Turn.originalCouncilGate(s.g);
      if(gate)return {...gate,sameView:same(s)};
      // A valid opened archive is a candidate predecessor, not a write reservation.
      // Pass its original generation to native IDB; never replace it with
      // whatever another document recently stored in the same shelf.
      const prior=turn===1?null:s.archive;
      if(turn!==1&&prior?.turn!==turn)return {ok:false,state:'blocked',sameView:true,reason:'请重新展卷，核对原预演双槽。'};
      const resumed=s.reopened?.proof;
      const click=s.recheck?.snapshotId??(resumed?.mode==='initial'||resumed?.mode==='next'?resumed.stamp.snapshotId:
        turn===1?null:undefined);
      const fence=Object.freeze({prior:prior&&Object.freeze({turn,writeId:prior.writeId,stamp:prior.stamp&&JSON.stringify(prior.stamp),timestamp:prior.timestamp}),click});
      const reply=s.factory({turn,sid:s.sid});
      if(typeof reply!=='function'||!currentStart())return {ok:false,state:'blocked',sameView:same(s)};
      const stale=R.Turn.originalCouncilGate(s.g);
      if(stale)return {...stale,sameView:same(s)};
      const parentArchive=s.archive?.turn===turn?(s.archive.stamp?.checksum||s.archive.checksum):null;
      const port={
        fence,
        ...(typeof parentArchive==='string'&&/^[a-f0-9]{64}$/.test(parentArchive)?{parentArchive}:{}),
        model:(conv,opt)=>{
          if(!same(s)||controller.signal.aborted||s.g.turn!==turn)
            throw Object.assign(Error('本回合预演许可失效'),{code:'AI_ABORTED'});
          const optional=opt?.id==='referee-lesson-check',skip={ok:false,stop:'budget-no-optional-check'};
          if(check.callLimit&&actualCalls>=check.callLimit){
            if(optional){optionalCheckSkipped=true;return skip;}
            budgetStop='calls';
            controller.abort(); // use original rollback, not a fabricated save failure
            throw Object.assign(Error('已到本回合离线调用上限'),{code:'AI_ABORTED'});
          }
          const part=optional&&check.waitLimit?new AbortController():null;
          const cancelOptional=()=>part?.abort();
          if(part){optionalWait=part;controller.signal.addEventListener('abort',cancelOptional,{once:true});}
          const drive=waitReply(async()=>{
            if(timeOut())throw Object.assign(Error('已到本回合离线答复时限'),{code:'AI_ABORTED'});
            const measured=metered||check.charsLimit;
            // Meter the same complete conversation handed to the driver below (including transport).
            const sent=measured?packetChars(conv):0;
            function stopCharacters(){
              if(optional){optionalCheckSkipped=true;return skip;}
              budgetStop='chars';controller.abort();
              throw Object.assign(Error('本回合离线文书超出字符总上限'),{code:'AI_ABORTED'});
            }
            if(beyondCharacters(sent))return stopCharacters();
            beginClock();
            actualCalls++;exchanged+=sent;
            if(metered){
              const kind=opt?.id==='referee-turn'?'judge':opt?.id==='referee-chronicle'?'chronicle':
                optional||['referee-quota-audit','referee-transfer-audit','referee-office-audit'].includes(opt?.id)?'verify':'other';
              usage.calls++;usage[kind]++;usage.sent+=sent;
            }
            let response;
            try{response=reply(conv,opt);}
            finally{if(metered)publishUsage();}
            const real=await response;
            if((part?.signal.aborted||controller.signal.aborted)||timeOut())
              throw Object.assign(Error('本次离线答复已经作废'),{code:'AI_ABORTED'});
            const received=measured?packetChars(real):0;
            const tooLong=beyondCharacters(received);
            exchanged+=received;
            if(metered&&received){usage.received+=received;publishUsage();}
            // The reply really arrived, so count it, but never hand over any
            // of its tools or prose when the remaining budget could not fit it.
            if(tooLong)return stopCharacters();
            return real;
          },part?.signal??controller.signal);
          return drive.catch(e=>{
            if(part?.signal.aborted&&optionalCheckSkipped&&!controller.signal.aborted)return skip;
            throw e;
          }).finally(()=>{
            if(part){
              controller.signal.removeEventListener('abort',cancelOptional);
              if(optionalWait===part)optionalWait=null;
            }
          });
        },
        valid:()=>same(s),
        lessonRemoval:()=>s.lessonRemoval,
        progress:stage=>{
          const n=['judge','chronicle','settling'].indexOf(stage);
          if(n!==progressStage+1||!currentStart())return;
          progressStage=n;
          if(stage==='settling')stopClock(); // never time out canonical storage
          // Presentation is never part of the commit or cancellation decision.
          try{onProgress?.(stage);}catch(_){/* no visible progress if the UI port fails */}
        },
        caseProgress:status=>{
          if(progressStage!==0||!currentStart()||typeof onCaseProgress!=='function'||!status)return;
          const {total,checked,deferred,failed}=status;
          if(![total,checked,deferred,failed].every(x=>Number.isSafeInteger(x)&&x>=0)||
             !total||checked+deferred+failed>total)return;
          const title=status.activeTitle;
          const activeTitle=typeof title==='string'&&title.trim()&&title.length<=120?title:null;
          const stamp=JSON.stringify([total,checked,deferred,failed,activeTitle]);
          if(stamp===lastCaseProgress)return;
          lastCaseProgress=stamp;
          try{onCaseProgress(Object.freeze({total,checked,deferred,failed,...(activeTitle?{activeTitle}:{})}));}catch(_){/* presentation is optional */}
        },
        committed:()=>{
          if(stopNotice||!same(s)||s.g.turn!==turn+1)return;
          s.pendingCommit=false;s.lessonRemoval=null;stopNotice=true;
          // Return a read-only locator, not a copy of a scroll or a reusable turn id.
          const original=publicRecord(s.g,turn);
          const locate=()=>{
            if(!original||!same(s)||s.g.turn!==turn+1||publicRecord(s.g,turn)!==original)return null;
            return s.g.shijiHistory.indexOf(original);
          };
          const review=()=>{
            const idx=locate();
            if(idx===null)return null;
            try{
              const closeout=R.Turn.playerCloseout?.(s.g,turn),facts=readPublicFailureAnnals(idx,turn);
              return closeout&&facts?.length?Object.freeze({...closeout,failed:facts.length}):closeout||null;
            }catch(_){return null;}
          };
          onCommitted?.(s.g.turn,locate,review);
        },
        archive:(json,checksum,writeId)=>{
          if((busy===job||!busy&&s.pendingCommit)&&same(s)&&s.g.turn===turn+1&&typeof json==='string'&&json&&
             typeof writeId==='string'&&writeId)
            s.archive=Object.freeze({turn:turn+1,json,checksum,writeId});
        },
        checkpoint:(snapshotId,json)=>{
          if(busy===job&&same(s)&&s.g.turn===turn&&!checkpoint&&
             typeof snapshotId==='string'&&snapshotId&&typeof json==='string'&&json)
            checkpoint=Object.freeze({snapshotId,json});
        },
        restored:(kind,rollbackPoint)=>{
          if(kind==='superseded'){
            if(!restoredView&&!stopNotice&&same(s)&&s.g.turn===turn+1){
              s.pendingCommit=false;session=null;checkpoint=null;restoredView=true;
              onRestored?.(kind,null);
            }
            return;
          }
          if(restoredView||stopNotice||!['prepared-only','aborted'].includes(kind)||session!==s||
              w.GM!==s.g||w.P!==s.p||gen()!==s.gen+1||s.g.turn!==turn||s.g.sid!==s.sid||
              s.g._campaignId!==s.campaign||s.g._timelineId!==s.timeline||!isolated())return;
          const live=R.Pending.playerSeat(s.g);
          if(!live||live.a.id!==s.actor||live.f.id!==s.faction||live.ruler!==s.ruler)return;
          session=null;s.pendingCommit=false;restoredView=true;
          const token=kind==='aborted'?offerRecheck(s,turn,epoch,rollbackPoint,checkpoint):null;
          checkpoint=null;
          onRestored?.(kind,token);
        }
      };
      driverPorts.set(port,currentStart);
      s.reopened=null;
      const result=await R.Turn.startOffline(controller.signal,port);
      s.recheck=null;
      if(result.state==='unconfirmed'&&!stopNotice&&!restoredView)s.pendingCommit=true;
      // The original rollback restores GM in place, revokes its old load generation,
      // and never makes the branded volume eligible for ordinary play in this tab.
      // Separate objects (including reads of the same timeline) inherit no grant.
      const live=result.state==='rolled-back'&&w.GM===s.g&&w.P===s.p&&R.Pending.playerSeat(s.g);
      const restore=session===s&&live&&live.a.id===s.actor&&live.f.id===s.faction&&live.ruler===s.ruler;
      if(result.state==='rolled-back'&&session===s)session=null;
      const {cancelled,rollbackPoint,rollbackCause,diskRecheckPoint,auditRecheckPoint,...outcome}=result;
      const stopped=cancelled&&job.stopRequested&&restore;
      const capped=cancelled&&budgetStop&&!job.stopRequested&&restore;
      const direct=restore&&baseline!==null&&(rollbackCause==='storage-aborted'?diskRecheckPoint:
        rollbackCause==='audit-incomplete'?auditRecheckPoint:null);
      const recheckToken=stopped?offerRecheck(s,turn,epoch,rollbackPoint,checkpoint):
        capped&&baseline!==null?offerRecheck(s,turn,epoch,rollbackPoint,checkpoint,baseline):
        direct?offerRecheck(s,turn,epoch,direct,checkpoint,baseline):null;
      if(outcome.state!=='unconfirmed')checkpoint=null;
      return {...outcome,...(stopped?{stopped:true}:{}),...(recheckToken?{recheckToken}:{}),
        ...(capped?budgetStop==='wait'?{waitLimitReached:check.waitLimit}:
          budgetStop==='chars'?{charsLimitReached:check.charsLimit}:{budgetLimitReached:check.callLimit}:{}),
        ...(outcome.state==='committed'&&optionalCheckSkipped?{optionalCheckSkipped:true}:{}),
        ...(rollbackCause&&restore?{rollbackCause}:{}),sameView:restoredView||!!restore||same(s)};
    }catch(_){return {ok:false,state:'blocked',sameView:same(s)};}
    finally{stopClock();if(busy===job)busy=null;}
  }
  function stop(ticket){
    // Explicit presentation controls can only stop their own wait.
    // The original no-argument developer cleanup remains internal to the runtime.
    if(!busy||(arguments.length&&busy.ticket!==ticket))return false;
    if(arguments.length)busy.stopRequested=true;
    busy.controller.abort();return true;
  }
  function authorized(port){
    const current=driverPorts.get(port);driverPorts.delete(port);
    return typeof current==='function'&&current();
  }
  const changed=()=>{if(session&&!same(session)||stagedArchive&&!resumeMenu(stagedArchive))retire();};
  R.Rehearsal={authorized,changed,ownsView,readCallLimit,setCallLimit,readWaitLimit,setWaitLimit,readCharsLimit,setCharsLimit,requestOriginalRecall,canScheduleCaseReview,prepareCaseReview,confirmCaseReview,cancelCaseReview,canRuleCase,prepareCaseRuling,confirmCaseRuling,cancelCaseRuling,craftView,prepareCraft,confirmCraft,readCourierReturn,readPublicAnnals,readPublicReviewAnnals,readPublicCarryAnnals,takeOriginalCarry,invalidateCarryView,readPublicFailureAnnals,readPublicCourierAnnals,takeOriginalCourier,readPlayerLessons,lessonRemovalPending,prepareLessonRemoval,confirmLessonRemoval,cancelLessonRemoval,stage,stageArchive,stageInitialArchive,stageNextArchive,offered,begin,expect,constructed,bind,cancelLaunch,isWorld,storageIdentity,partition:()=>partition,state,request,run,recheckStopped,canReopenArchive,offerArchiveResume,reopenArchive,stop,retire};
})(typeof window!=='undefined'?window:globalThis);
