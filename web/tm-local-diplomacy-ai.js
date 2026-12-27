// 只处理能够逐项核对的常约。未知文字、额外义务与旧版约书保留给原有交涉入口。
(function(root){
  'use strict';
  const TM=root.TM=root.TM||{},AI=TM.LocalStrategy;
  const {list,finite,clamp,key,cmp}=AI;
  const clauses=Object.freeze({
    nonaggression:'两方约定互不侵犯，有争议先遣使交涉。',
    alliance:'两方约为同盟，一方受攻时依盟约商议援助。',
    peace:'两方议和，罢兵停战，期内不得再相攻。'
  });
  function formal(p){
    const terms=p.terms;
    return Object.prototype.hasOwnProperty.call(clauses,p.type)&&terms?.text===clauses[p.type]&&
      terms.effectiveRule==='both_signatures'&&Array.isArray(terms.obligations)&&!terms.obligations.length&&
      Number.isInteger(terms.durationTurns)&&terms.durationTurns>0&&terms.durationTurns<=120;
  }
  function publicSide(f){return AI.known(f)&&f.id&&!f.destroyed&&!f.eliminated;}
  function office(f,r,type,power){
    return TM.PoliticalActions.authority(r.actor,{organizationId:f.id,actingPositionId:r.assignment.pos?.id,
      authorityRef:r.assignment.authorityRef,treatyType:type},power);
  }
  function partner(g,f,p){
    return TM.PoliticalActions.resolve('organization',{id:p.fromId===f.id?p.toId:p.fromId},g);
  }
  function pair(a,b){return key('talks',...[a.id,b.id].sort(cmp));}
  function relation(g,f,b){
    return clamp(typeof root.factionRelationValue==='function'?root.factionRelationValue(f,b,g):0,-100,100);
  }
  function need(g,f,wars){
    const armies=list(g.armies).filter(a=>AI.known(a)&&!a.disbanded&&!a.destroyed&&
      (a.factionId?a.factionId===f.id:a.faction===f.name)&&finite(a.soldiers)>0);
    const strained=armies.filter(a=>finite(a.morale,70)<45||finite(a.supply,75)<35||finite(a.supplyRatio,1)<.35||finite(a.payArrearsMonths)>=2).length;
    const enemies=wars.get(f.id)||[];
    return {enemies,stress:(f._fiscalCrisis?25:0)+(armies.length?40*strained/armies.length:15)+
      Math.max(0,enemies.length-1)*20};
  }
  function answer(ctx,out,f,r,p,needHere){
    if(p.recipientId!==r.actor.id||p.version<=0||!formal(p))return;
    const g=ctx.g,other=partner(g,f,p);
    if(!publicSide(other)||!office(f,r,p.type,'diplomacy.decide'))return;
    const relationScore=relation(g,f,other),atWar=needHere.enemies.includes(other);
    const common=needHere.enemies.some(x=>ctx.wars.get(other.id)?.includes(x));
    const ambition=finite(r.actor.ambition,50);
    const good=p.type==='peace'?atWar&&(needHere.stress>=15||relationScore>=-20&&ambition<60):
      !atWar&&(p.type==='alliance'?relationScore>=35||common&&relationScore>=0:relationScore>=-25||needHere.stress>=25);
    const counter=good&&p.version===1&&p.terms.durationTurns>24&&ambition>65;
    const decision=counter?'counter':good?'accept':'reject';
    ctx.add(out,f,r,{kind:'reply_treaty',subject:p.id,facts:key(p.id,p.version,decision),locks:[key('response',p.id,p.version)],
      reason:counter?'建议缩短期限再议':good?'核明已收条款，按职权应允':'当前条件不合，明复不允',
      proposal:{id:p.id,version:p.version,type:p.type,decision,signature:TM.PoliticalActions.signature(p.terms)},
      gain:75,urgency:32,cost:4,likely:good?8:0,worst:counter?-5:0,cooldown:2});
  }
  function collect(ctx,out){
    const {g}=ctx,D=TM.FactionDiplomacy;
    if(!D||!root.TreatySystem||!TM.LocalArmyAI)return;
    const hasWar=ctx.wars.size>0;
    const hasLetters=list(g.facs).some(f=>list(f?._incomingProposals).length);
    if(!hasWar&&!hasLetters)return;
    const recipients=new Map();
    function addressee(f){
      if(recipients.has(f.id))return recipients.get(f.id);
      const index=TM.OfficeHolderState.activeRoster(g,{organizationId:f.id}),rows=[];
      for(const [ch,seats] of index){
        if(!TM.PoliticalActions.live(ch)||!ch.id||!AI.known(ch))continue;
        for(const seat of seats){
          if(!AI.known(seat.pos))continue;
          if(TM.PowerLines?.holds(seat.pos.powers,'diplomacy.decide')||seat.pos.powers?.treatySign===true){
            rows.push(ch.id);break;
          }
        }
      }
      const result=rows.sort(cmp)[0]||null;
      recipients.set(f.id,result);return result;
    }
    for(const f of ctx.factions){
      const own=need(g,f,ctx.wars);
      if(!own.enemies.length&&!list(f._incomingProposals).length&&!hasLetters)continue;
      const actual=ctx.seats(f).filter(r=>ctx.holds(f,r,'diplomacy.decide'));
      const pending=new Set();
      for(const r of actual){
        const visible=D.inputView(r.actor,f);
        for(const p of visible){
          const other=partner(g,f,p);
          if(other&&!['rejected','cancelled','lapsed','accepted'].includes(p.status))pending.add(other.id);
          answer(ctx,out,f,r,p,own);
        }
      }
      if(!actual.length||!own.enemies.length)continue;
      for(const target of list(g.facs).filter(publicSide).sort((a,b)=>cmp(a.id,b.id))){
        if(target===f||pending.has(target.id)||target.name===f.name||
          list(root.TreatySystem.between(f.name,target.name)).length)continue;
        const enemies=own.enemies,atWar=enemies.includes(target),common=enemies.some(x=>ctx.wars.get(target.id)?.includes(x));
        const relationScore=relation(g,f,target);
        const liveWar=atWar&&list(g.activeWars).some(w=>{
          if(!AI.known(w)||w.ended||/^(ended|closed|resolved|peace)$/.test(w.status))return false;
          const sides=[w.attackerId||w.attacker,w.defenderId||w.defender];
          return sides.some(v=>v===f.id||v===f.name)&&sides.some(v=>v===target.id||v===target.name);
        });
        const type=liveWar&&own.stress>=22?'peace':
          !atWar&&common&&relationScore>=5?'alliance':
          !atWar&&own.stress>=20&&relationScore>5&&relationScore<50?'nonaggression':'';
        if(!type)continue;
        const prior=ctx.recent.find(v=>v.orgId===f.id&&v.kind==='propose_treaty'&&v.subject===target.id&&ctx.turn-v.turn<6);
        if(prior)continue;
        const r=actual.find(s=>office(f,s,type,'diplomacy.decide')&&office(f,s,type,'diplomacy.negotiate'));
        if(!r)continue;
        const recipient=addressee(target);
        if(!recipient)continue;
        const trust=clamp(relationScore*.2,-12,15);
        const reason=type==='peace'?'战事难以久持，试议停战':type==='alliance'?'共同受敌，提议互援':'避免战端扩大，商议互不侵犯';
        const duration=typeof root.turnsForMonths==='function'?root.turnsForMonths(type==='alliance'?6:3):12;
        ctx.add(out,f,r,{kind:'propose_treaty',subject:target.id,facts:key(type,Math.floor(own.stress/10),Math.floor(relationScore/10)),
          locks:[pair(f,target),key('negotiation',f.id)],reason,goal:'核验议约结果',steps:['递交约书','收到答复'],
          gain:type==='peace'?20+own.stress:type==='alliance'?45:28,urgency:type==='peace'?15:0,
          cost:12,risk:type==='alliance'?8:3,likely:trust+(common?5:0),worst:type==='alliance'?-16:-4,
          proposal:{type,recipient,duration:clamp(Math.round(duration),1,120)},track:{otherId:target.id},
          cooldown:30,window:Math.max(90,5*finite(root.P?.time?.daysPerTurn,30))});
      }
    }
  }
  function prepare(g,f,actor,o){
    const p=o.proposal,B=TM.PoliticalActions,D=TM.FactionDiplomacy;
    if(!B.authority(actor,{...o.basis,treatyType:p.type},'diplomacy.decide'))return null;
    if(o.kind==='reply_treaty'){
      const current=D.inputView(actor,f).find(v=>v.id===p.id&&v.recipientId===actor.id&&v.version===p.version);
      if(!current||!formal(current)||current.type!==p.type||B.signature(current.terms)!==p.signature)return null;
      const reply={type:'diplomacy',proposalId:p.id,proposalVersion:p.version,decision:p.decision};
      if(p.decision==='counter')Object.assign(reply,{counterTerms:clauses[p.type],durationTurns:12});
      return reply;
    }
    const other=B.resolve('organization',{id:o.subject},g),to=B.resolve('character',{id:p.recipient},g);
    if(!publicSide(other)||!B.live(to)||!B.authority(actor,{...o.basis,treatyType:p.type},'diplomacy.negotiate')||
        root.TreatySystem.between(f.name,other.name).length)return null;
    if(TM.LocalArmyAI.conflict(g,f,other)!==(p.type==='peace'))return null;
    return {type:'diplomacy',proposalType:p.type,toFactionId:other.id,recipientId:p.recipient,
      terms:clauses[p.type],durationTurns:p.duration};
  }
  function review(g,row){
    const B=TM.PoliticalActions,f=B.resolve('organization',{id:row.orgId},g),actor=B.resolve('character',{id:row.actorId},g);
    const view=TM.FactionDiplomacy.visible(actor,f).find(p=>p.id===row.proposalId);
    if(!view)return {status:'waiting'};
    if(view.status==='accepted'){
      const lodged=list(g.treaties).some(t=>t.proposalId===view.id&&t.proposalVersion===view.version);
      if(lodged)return {status:'completed',reason:'已收到生效通知并查得双方签署的同版约书'};
    }
    if(['rejected','cancelled','lapsed'].includes(view.status))return {status:'failed',reason:'议约未成'};
    return {status:'waiting'};
  }
  TM.LocalDiplomacyAI=Object.freeze({collect,prepare,review,clauses});
})(typeof window==='undefined'?globalThis:window);
