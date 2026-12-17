// Human disposal of a protected original decision. No original execution ticket is minted here.
(function(global){
  'use strict';
  const TM=global.TM,R=TM.Referee,tickets=new WeakMap();
  const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
  const obj=o=>o!=null&&typeof o==='object'&&!Array.isArray(o);
  const arr=o=>Array.isArray(o)?o:[];
  const key=id=>JSON.stringify([id,'execute']);
  const sig=o=>TM.PoliticalActions.signature(o);
  const closeStatus={hold:'referee_held',cancel:'referee_cancelled',resume:'waiting'};
  const actionIntent='接管案卷处置';
  const dispositionSignature=h=>sig({actorId:h.actorId,behaviorType:'referee_custody',intent:actionIntent,
    targetType:'referee_case',organizationId:h.organizationId,subjectId:h.original,decision:h.decision});
  const labels={expired:'已过原复核日',changed:'当前凭据不足',unready:'未到原复核期',ready:'原案可复核'};
  function unique(rows,test){
    const q=arr(rows).filter(x=>obj(x)&&test(x));
    return q.length===1?q[0]:null;
  }
  function player(g){
    if(!g||g!==global.GM||g.running!==true||g.busy||!Number.isSafeInteger(g.turn)||g.turn<1||
       (typeof global.isWorldTransactionActive==='function'&&global.isWorldTransactionActive()))return null;
    return R.Pending.playerSeat(g);
  }
  function state(g){return g&&g._npcActionState;}
  function table(g){return state(g)?.refereeDispositions;}
  function row(g,id){return unique(state(g)?.politicalPending,x=>x.sourceId===id);}
  function record(g,p){const rows=table(g);return obj(rows)&&own(rows,p.sourceId)?rows[p.sourceId]:null;}
  function activeOffice(row){
    return !!row&&[row.node,row.pos].every(x=>obj(x)&&x.enabled!==false&&x.disabled!==true&&
      !['abolished','disabled','destroyed'].includes(x.status));
  }
  function localTreasury(g,f,ref){
    const cfg=g.publicTreasuryConfig,defs=cfg?.schema==='tm-public-treasury/2'&&cfg.accounts;
    const d=unique(defs,x=>x.id===ref),id=d?.source?.id;
    if(!d||d.kind!=='physical'||d.factionId!==f.id||d.source?.kind!=='region'||typeof id!=='string')return false;
    const r=R.Writes.find('place',id).it;
    // Verify jurisdiction, not stock, allocations, privacy flags or appropriations.
    return !!r&&r.id===id&&R.Writes.placeOwner(r)===f&&R.Writes.placeOwnership(r,f);
  }
  function authorize(w,p){
    if(!w||!p||w.f.id!==p.organizationId||p.worldId!==(w.g._campaignId||w.g.sid)||
       !TM.PoliticalActions.hasRefereeCustody(p)||!R.Pending.originWitness(p)||!R.Pending.neverExecuted(w.g,p))return false;
    if(w.ruler)return true;
    if(p.actorId!==w.a.id||TM.Seat.of(null,w.g)?.channels?.pi?.level!=='full')return false;
    const a=p.decision.actions[0],money=a.type==='fiscal_policy',power=money?'treasurySpend':'appointment';
    const seats=money?[]:TM.OfficeHolderState.positions(w.g,{positionId:a.positionId});
    const target=money?null:seats.length===1&&seats[0];
    if(!money&&(!activeOffice(target)||target.organizationId!==w.f.id))return false;
    const right=TM.PoliticalActions.authority(w.a,p,power,target,w.g);
    if(!right||right.pos?.id!==p.actingPositionId||!R.Pending.liveOfficeEvidence(w.g,w.a,w.f,right))return false;
    if(!money)return true;
    const binding=right.pos.treasuryBinding,scope=right.pos.authorityScope;
    return binding?.role==='custodian'&&arr(binding.accountRefs||[binding.accountRef]).includes(a.fromAccount)&&
      arr(scope?.accountRefs).includes(a.toAccount)&&localTreasury(w.g,w.f,a.fromAccount)&&localTreasury(w.g,w.f,a.toAccount);
  }
  function stored(g,p){
    const st=state(g),history=record(g,p);
    if(!Array.isArray(history)||!history.length||history.length>3||p.worldId!==(g._campaignId||g.sid)||!R.Pending.originWitness(p))return null;
    let previous='waiting',previousTurn=p.turn;
    for(const [i,h] of history.entries()){
      const stamped=h&&st.receipts?.[key(h.receiptId)],saved=stamped?.result;
      if(!obj(h)||h.from!==previous||!own(closeStatus,h.decision)||h.to!==closeStatus[h.decision]||
          previous==='referee_cancelled'||h.decision==='hold'&&i!==0||h.decision==='resume'&&previous!=='referee_held'||
          h.original!==p.sourceId||h.organizationId!==p.organizationId||!Number.isSafeInteger(h.turn)||h.turn<previousTurn||h.turn>g.turn||
          h.decision==='resume'&&h.turn!==p.readyTurn||saved?.phase!=='execute'||saved.reason!=='referee_case_'+h.decision||
          !saved||stamped.signature!==dispositionSignature(h)||saved.schemaVersion!==2||saved.outcome!=='completed'||
          saved.actionId!==h.receiptId||saved.turn!==h.turn||
          saved.behaviorType!=='referee_custody'||saved.actorId!==h.actorId||saved.operationRefs?.length!==1||
          sig(saved.operationRefs[0])!==sig({kind:'referee_custody',id:h.receiptId}))return null;
      previous=h.to;previousTurn=h.turn;
    }
    return p.status===previous?history.at(-1):null;
  }
  function options(g,p,checkLive=true){
    const last=stored(g,p);
    if(p.status==='waiting'){
      if(p.readyTurn>g.turn)return [];
      return !record(g,p)?['hold','cancel']:last?.decision==='resume'?['cancel']:[];
    }
    if(p.status==='referee_held'&&last?.decision==='hold')
      return (checkLive?R.Pending.canResume(p.sourceId):p.readyTurn===g.turn)?['resume','cancel']:['cancel'];
    return [];
  }
  function data(w,p,details){
    const {g}=w, disposition=stored(g,p);
    if(!authorize(w,p)||!['waiting','referee_held','referee_cancelled'].includes(p.status)||
      p.status==='waiting'&&p.readyTurn>g.turn||
      p.status!=='waiting'&&!disposition||p.status==='waiting'&&record(g,p)&&disposition?.decision!=='resume')return null;
    if(!details)return {actions:options(g,p,false)};
    const code=p.readyTurn<g.turn?'expired':p.readyTurn>g.turn?'unready':R.Pending.view(p.sourceId)?'ready':'changed';
    return {
      status:p.status,
      title:'本方裁判接管原案',
      registeredTurn:p.turn,
      reason:p.status==='waiting'?labels[code]:p.status==='referee_held'?'此案留置，不会由旧推演补办':'此案已撤，原号仍留档',
      receipt:disposition?.receiptId||null,
      actions:options(g,p)
    };
  }
  function visible(details=true,waitingDue=false){
    const g=global.GM,st=state(g),pending=st?.politicalPending;
    if(!Array.isArray(pending)||table(g)!=null&&!obj(table(g)))return [];
    const candidates=pending.filter(p=>obj(p)&&TM.PoliticalActions.hasRefereeCustody(p)&&
      (!waitingDue||p.status==='waiting'&&Number.isSafeInteger(p.readyTurn)&&p.readyTurn<=g.turn));
    if(!candidates.length)return [];
    const w=player(g);
    if(!w)return [];
    const counts=new Map(candidates.map(p=>[p.sourceId,0]));
    for(const p of pending)if(obj(p)&&counts.has(p.sourceId))counts.set(p.sourceId,counts.get(p.sourceId)+1);
    return candidates.flatMap(p=>{
      const d=counts.get(p.sourceId)===1&&data(w,p,details);
      return d?[{w,p,d}]:[];
    });
  }
  function count(){return visible(false).filter(x=>x.d.actions.length).length;}
  // A reminder is not a decision, a disposition ticket or the whole turn gate.
  // Check only originals this exact person may dispose of. Return no case data.
  function needsReview(){
    return visible(false,true).some(({d,p})=>d.actions.length>0&&!R.Pending.view(p.sourceId));
  }
  function list(){
    const lease=TM.NPC.ActionLedger.capture();
    return visible().map(({w,p,d})=>{
      const token=Object.freeze({});
      tickets.set(token,{g:w.g,lease,actor:w.a.id,faction:w.f.id,ref:p.sourceId,proof:sig(p),history:sig(record(w.g,p))});
      // Not the original number, amount, parties, private purpose or authority reason.
      return {...d,token};
    });
  }
  function eligible(ticket){
    const g=global.GM,w=player(g),p=ticket&&row(g,ticket.ref);
    if(!w||g!==ticket?.g||w.a.id!==ticket.actor||w.f.id!==ticket.faction||
       !TM.NPC.ActionLedger.current(ticket.lease)||!p||sig(p)!==ticket.proof||sig(record(g,p))!==ticket.history||
       table(g)!=null&&!obj(table(g))||!authorize(w,p))return null;
    return {w,p};
  }
  function apply(token,choice){
    const saved=tickets.get(token);tickets.delete(token);
    const live=eligible(saved),L=TM.NPC.ActionLedger;
    if(!live||!own(closeStatus,choice)||!options(live.w.g,live.p).includes(choice))
      return {ok:false,reason:'案、席位或回合已有变化，请重开处置卷。'};
    const {w,p}=live,st=state(w.g),n=st.sequence;
    if(!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(n+1))return {ok:false,reason:'原行动账号不可用。'};
    const receiptId='referee-custody:'+String(n+1);
    const d={actionId:receiptId,behaviorType:'referee_custody',intent:actionIntent,source:'player-referee-custody',
      actorId:w.a.id,organizationId:w.f.id,subjectId:p.sourceId,decision:choice,targetType:'referee_case'};
    if(own(st.receipts,key(receiptId)))return {ok:false,reason:'原行动账号有冲突。'};
    const r=L.executeHuman(w.a,d,{_npcLease:saved.lease},()=>{
      const latest=eligible(saved);
      if(!latest||state(w.g)!==st||st.sequence!==n||latest.p!==p||!options(w.g,p).includes(choice))
        return L.result('blocked','referee_case_changed');
      if(st.refereeDispositions==null)st.refereeDispositions=Object.create(null);
      const history=record(w.g,p)||[];
      st.refereeDispositions[p.sourceId]=history.concat([{receiptId,original:p.sourceId,organizationId:w.f.id,
        actorId:w.a.id,turn:w.g.turn,decision:choice,from:p.status,to:closeStatus[choice]}]);
      st.sequence=n+1;
      p.status=closeStatus[choice];
      return L.result('completed','referee_case_'+choice,[{kind:'referee_custody',id:receiptId}]);
    });
    return r?.outcome==='completed'&&stored(w.g,p)?.receiptId===r.actionId?
      {ok:true,receipt:r.actionId,status:p.status}:{ok:false,reason:'未能核实处置；原案不交回旧推演。'};
  }
  function verifyEvidence(ref,d,actor,g,before){
    const old=row(before,d.subjectId),p=row(g,d.subjectId),oldRows=old&&record(before,old),newRows=p&&record(g,p);
    const w=player(g);
    if(!w||w.a!==actor||d.behaviorType!=='referee_custody'||ref.id!==d.actionId||
      d.organizationId!==w.f.id||!p||!old||!authorize(w,p)||!own(closeStatus,d.decision)||
      p.status!==closeStatus[d.decision]||!options(before,old,false).includes(d.decision)||!Array.isArray(newRows)||
      newRows.length!==(oldRows?.length||0)+1||sig(newRows.slice(0,-1))!==sig(oldRows||[])||
      sig({...old,status:p.status})!==sig(p))return false;
    return sig(newRows.at(-1))===sig({receiptId:ref.id,original:p.sourceId,organizationId:w.f.id,
      actorId:actor.id,turn:g.turn,decision:d.decision,from:old.status,to:p.status})&&
      !own(state(before)?.receipts,key(ref.id));
  }
  function canSeeReceipt(id){
    return typeof id==='string'&&visible().some(q=>q.d.receipt===id);
  }
  R.Custody={list,count,apply,verifyEvidence,stored,canSeeReceipt,needsReview};
})(typeof window!=='undefined'?window:globalThis);
