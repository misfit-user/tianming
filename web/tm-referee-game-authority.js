// Only in-game authority: one named fellow officer may later fill one
// vacant civil seat with the named appointee. This does not appoint anyone.
(function(root){
  'use strict';
  const TM=root.TM,R=TM.Referee,idPrefix='referee-office-',kind='civil-appointment',cap=40;
  const usualDays=7,advice='appointment-usual-seven-days';
  const list=x=>Array.isArray(x)?x:[],json=JSON.stringify,n=x=>Number.isSafeInteger(x)&&x>0;
  const id=x=>typeof x==='string'&&/^[\p{L}\p{N}_:-]{1,120}$/u.test(x);
  const receipt=x=>typeof x==='string'&&/^r[1-9]\d{0,9}$/.test(x);
  const publicRow=x=>R.PublicHistory?.sourceIsUnrestricted?.(x)===true;
  const active=p=>p.enabled!==false&&p.status!=='abolished';
  const day=g=>root.TM.SimTime?.now(g);
  const opens=g=>g?.clock?.enabled===true&&!!g._campaignId&&!!g._timelineId&&
    g.startContext?.schemaVersion!=='tm-start-context/1'&&TM.PublicTreasury?.isDeclared(g)===true;
  const hs=()=>TM.OfficeHolderState;
  function sideMatches(o,side){
    return o?.public!==false&&o?.factionId===side&&(!o.organizationId||o.organizationId===side);
  }
  function person(g,side,who){
    const c=hs()?.identity(g,who).char;
    return c&&publicRow(c)&&sideMatches(c,side)&&c.alive!==false&&!c.dead&&!c._fakeDeath&&!c._missing&&
      !c.isPlayer&&!c.playerControlled&&c.controlledBy!=='player'&&c.id!==g.playerCharacterId?c:null;
  }
  function tenure(g,side,official,office){
    const seats=hs().activeAssignments(g,official,{organizationId:side,positionId:office})
      .filter(a=>!a.delegated&&a.principalCharacterId===official.id);
    if(seats.length!==1)return null;
    const a=seats[0],h=a.holder;
    if(!publicRow(a.pos)||!publicRow(a.node)||hs().position(g,{organizationId:side,positionId:office})?.pos!==a.pos)return null;
    const raw=hs().rawHoldersByCharacterId(a.pos).get(official.id);
    if(raw?.length!==1||raw[0]!==h||h.generated===false)return null;
    if(Object.hasOwn(h,'_appointmentEpisode')){
      if(!n(h._appointmentEpisode)||!n(g._officeAppointmentSequence)||h._appointmentEpisode>g._officeAppointmentSequence||
         !n(h.appointedTurn)||h.appointedTurn>g.turn)return null;
      return {episode:h._appointmentEpisode,start:h.appointedTurn};
    }
    return id(h?.appointmentId)?{appointment:h.appointmentId}:null;
  }
  function target(g,side,position,dept){
    const hit=hs()?.position(g,{organizationId:side,positionId:position}),p=hit?.pos;
    if(!p||dept&&hit.node?.id!==dept||!id(hit.node?.id)||!publicRow(p)||!publicRow(hit.node)||
       !active(p)||p.expiresTurn!=null&&p.expiresTurn<=g.turn||p.publicTreasury||!TM.PublicTreasury.unboundPosition(g,hit.node,p)||
       /military|军|兵/.test(p.kind||p.type||'')||['militaryCommand','declareWar','treasurySpend','appointment'].some(k=>TM.PowerLines?.holds(p.powers,k)||p.powers?.[k]===true))return null;
    const state=hs().read(g,p);
    return state.vacantByRule||state.actualCount!==0||state.vacancyCount!==1?null:hit;
  }
  function possible(g,side){
    if(!opens(g)||!id(side)||!hs())return null;
    const positions=hs().positions(g,{organizationId:side});
    const people=[],vacancies=[];
    for(const x of list(g.chars)){
      const c=id(x?.id)&&sideMatches(x,side)&&person(g,side,x.id);
      if(c)people.push(c);
      if(people.length===32)break;
    }
    for(const a of positions){
      if(!id(a.pos.id)||hs().read(g,a.pos).vacancyCount!==1)continue;
      const match=target(g,side,a.pos.id);
      if(match)vacancies.push({position:match.pos.id,dept:match.node.id,name:match.pos.name});
      if(vacancies.length===20)break;
    }
    const officials=[];
    for(const p of people)for(const a of hs().activeAssignments(g,p,{organizationId:side})){
      const t=id(a.pos.id)&&tenure(g,side,p,a.pos.id);
      if(t)officials.push({person:p.id,office:a.pos.id,name:p.name,label:a.pos.name,tenure:t});
    }
    return vacancies.length&&officials.length&&people.length>1?
      {officials:officials.slice(0,16),vacancies,nominees:people.map(p=>({id:p.id,name:p.name}))}:null;
  }
  function scope(g,r){
    const ch=person(g,r.side,r.official),nominee=person(g,r.side,r.nominee),slot=target(g,r.side,r.position,r.department);
    const t=ch&&tenure(g,r.side,ch,r.actingOffice);
    return ch&&nominee&&ch!==nominee&&slot&&t&&json(t)===json(r.tenure)?{ch,slot}:null;
  }
  const originalStamp=r=>Object.fromEntries(Object.entries(r).filter(([k])=>k!=='used'));
  function properJudgement(r){
    if(!Object.hasOwn(r,'judgement'))return true; // a lawful grant from before this optional advisory
    const j=r.judgement;
    return j&&j.mode==='judge-override'&&j.rule===advice&&receipt(j.reminder)&&j.reminder!==r.receipt&&
      r.expiresDay-r.day>usualDays&&Object.keys(j).length===3;
  }
  function original(g,r){
    return opens(g)&&r?.schema===1&&r.kind===kind&&r.campaign===g._campaignId&&id(r.side)&&
      [r.actor,r.official,r.actingOffice,r.position,r.department,r.nominee].every(id)&&
      n(r.turn)&&r.turn<=g.turn&&n(r.day)&&r.day<=g.clock.lastInferenceDay&&n(r.sequence)&&r.sequence<=g.clock.inferenceSeq&&
      n(r.expiresDay)&&r.expiresDay>r.day&&r.expiresDay<=r.day+30&&day(g)<=r.expiresDay&&
      receipt(r.receipt)&&r.id===idPrefix+r.sequence+'-'+r.receipt&&properJudgement(r)&&
      (r.timeline===g._timelineId||root.StateSnapshot?.ownsNativeOriginal?.(g,'referee-game-office',originalStamp(r),r.turn)===true);
  }
  function presents(g,actor,side,office){
    if(!opens(g)||!actor||!id(side)||!id(office))return [];
    const all=list(g._refereeGameAppointments);
    return all.filter(r=>r&&r.side===side&&r.official===actor.id&&r.actingOffice===office&&!Object.hasOwn(r,'used')&&
      all.filter(x=>x?.id===r.id).length===1&&original(g,r)&&scope(g,r)?.ch===actor);
  }
  function forActor(g,actor,side,office){
    return presents(g,actor,side,office).map(r=>({authorityRef:r.id,positionId:r.position,
      departmentId:r.department,targetId:r.nominee,expiresDay:r.expiresDay,kind:'appoint'}));
  }
  const refers=x=>typeof x==='string'&&x.startsWith(idPrefix);
  function authority(g,actor,d,subject){
    if(!subject||d.kind!=='appoint'||d.behaviorType!=='appoint'||!refers(d.authorityRef)||
       d.organizationId!==subject.organizationId||!id(d.targetId)||d.positionId!==subject.pos.id)return null;
    const hits=presents(g,actor,d.organizationId,d.actingPositionId).filter(r=>
      r.id===d.authorityRef&&r.position===subject.pos.id&&r.department===subject.node.id&&r.nominee===d.targetId);
    if(hits.length!==1)return null;
    const r=hits[0];
    return {actorId:actor.id,organizationId:d.organizationId,authorityRef:r.id,power:'appointment',
      basisSource:'referee_named_civil_vacancy',nativeAuthority:{authorityScope:{positionIds:[r.position],nomineeId:r.nominee,
        expiresDay:r.expiresDay,...(r.judgement?{judgement:r.judgement.mode}:{})}}};
  }
  function consume(g,binding,d,holder){
    if(binding?.basisSource!=='referee_named_civil_vacancy')return;
    const hits=list(g._refereeGameAppointments).filter(r=>r?.id===binding.authorityRef);
    if(hits.length!==1||Object.hasOwn(hits[0],'used')||holder?.characterId!==hits[0].nominee||holder.appointmentId!==d.actionId)
      throw Error('missing_named_referee_appointment_postcondition');
    hits[0].used={actionId:d.actionId,day:day(g),turn:g.turn};
  }
  function retained(g,p,saved){
    const keep=x=>{
      const hits=list(x?._refereeGameAppointments).filter(r=>r?.id===p.id);
      return hits.length===1&&json(hits[0])===p.row&&x._timelineId===g._timelineId&&x._campaignId===g._campaignId&&
        x.playerCharacterId===g.playerCharacterId&&scope(x,hits[0]);
    };
    return !!(g===root.GM&&keep(g)&&(saved===undefined||keep(saved)));
  }
  const shape=properties=>({type:'object',required:Object.keys(properties),additionalProperties:false,properties});
  const str={type:'string'},int={type:'integer'};
  function tools(ctx,win,remember,keepRead){
    let read,advisory,done=false;
    const grantShape=shape({officialId:str,actingPositionId:str,departmentId:str,positionId:str,nomineeId:str,days:int});
    grantShape.properties.judgement={type:'string',enum:['force']};
    return [
      {name:'inspectGameAppointments',description:'查看当前同方公开的具名在任经办人、单一文职实缺和本方候选。只调卷，不授权或任命。',
        parameters:shape({}),handler(_,step){
          const ref=R.Turn.current(ctx),l=possible(ref.g,ref.faction);
          if(!l)return {ok:false,reason:'原职任或实缺已不可核。'};
          read={round:step.round,scope:json(l)};
          const snapshot=read;
          // Project this small optional public view only at the real outgoing
          // call. Do not retain named source material in the loop transcript.
          keepRead(()=>{
            if(read!==snapshot||done||json(possible(ref.g,ref.faction))!==snapshot.scope)return '';
            const {officials,vacancies,nominees}=l;
            return '本方可授局内职权的公开原册：'+json({officials:officials.map(({tenure,...rest})=>rest),vacancies,nominees});
          });
          return {ok:true,text:'已核本方公开原册；仅可按同窗仍可核的名单另轮具名。'};
        }},
      {name:'grantGameAppointment',effect:'runtime-write',
        description:'另轮对所读一位实际在任具名同方官授予短期权：由其本人以后经原任命口决定是否任命所列候选。1至30日，不当场任命。超过七日只回一次惯例提醒；如裁判明断仍要原方案，在另一轮原样重交并加 judgement:force。',
        parameters:grantShape,
        handler(a,step){
          const ref=R.Turn.current(ctx),g=ref.g,current=possible(g,ref.faction);
          const blocked={ok:false,changed:false,reason:'未授予；仅限另轮确读、本方仍在任具名经办、同一实缺与候选，期为1至30日。可继续核五面。'};
          if(done||!read||step.round<=read.round||!current||read.scope!==json(current)||!ref.ruler||
             ref.configured?.gameAppointment!==true||ref.configured.clockWindow!==win||!receipt(step.receiptId)||
             !n(a.days)||a.days>30||!n(win.toDay+a.days)||a.officialId===a.nomineeId)return blocked;
          const official=current.officials.find(x=>x.person===a.officialId&&x.office===a.actingPositionId);
          const vac=current.vacancies.find(x=>x.position===a.positionId&&x.dept===a.departmentId);
          const nominee=current.nominees.find(x=>x.id===a.nomineeId);
          if(!official||!vac||!nominee)return blocked;
          const sequence=win.inferenceSeq+1,id=idPrefix+sequence+'-'+step.receiptId;
          const book=list(g._refereeGameAppointments),matter='p/'+win.turn+'/world/game-appointment';
          if(book.length>=cap||book.some(x=>x?.id===id||x?.position===vac.position&&x.side===ref.faction&&!x.used&&original(g,x)))return blocked;
          const row={schema:1,kind,id,campaign:g._campaignId,timeline:g._timelineId,actor:ref.actor,side:ref.faction,
            turn:win.turn,day:win.toDay,sequence,matter,receipt:step.receiptId,expiresDay:win.toDay+a.days,
            official:official.person,actingOffice:official.office,tenure:official.tenure,position:vac.position,department:vac.dept,nominee:nominee.id};
          if(!scope(g,row))return blocked;
          const force=a.judgement==='force';
          if(a.days>usualDays||force){
            // The one advisory is about in-game discretion, not a waiver
            // of the original people, scope, typed duration or save proof.
            const choice=json([read.scope,a.officialId,a.actingPositionId,a.departmentId,a.positionId,a.nomineeId,a.days]);
            if(!advisory&&!force){
              advisory=Object.freeze({choice,round:step.round,receipt:step.receiptId});
              return {ok:false,changed:false,reason:'惯例提醒：单项任命权通常不逾七日；尚未授予。若裁判明断仍要原条款，另轮原样提交并填 judgement:force。'};
            }
            if(a.days<=usualDays||!force||!advisory||advisory.choice!==choice||advisory.round>=step.round||
               advisory.receipt===step.receiptId)return blocked;
            row.judgement=Object.freeze({mode:'judge-override',rule:advice,reminder:advisory.receipt});
          }
          g._refereeGameAppointments=book.concat(row);
          remember(Object.freeze({id,matter,receipt:step.receiptId,row:json(row),overrode:!!row.judgement}));done=true;
          return {ok:true,changed:true,text:(row.judgement?'裁判明断继续。':'')+
            '仅授所核具名原册的一次任命权限，至第 '+row.expiresDay+' 日；未任任何人。'};
        }}
    ];
  }
  R.GameAuthority={possible,tools,refers,authority,forActor,consume,retained,originalStamp};
})(typeof window==='undefined'?globalThis:window);
