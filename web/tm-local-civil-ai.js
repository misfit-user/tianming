// 凡涉及人物的动作都沿用职任、交割、文书和日常活动的提交入口。
(function(root){
  'use strict';
  const TM=root.TM=root.TM||{},AI=TM.LocalStrategy;
  const {cmp,finite,clamp,list,key}=AI;
  const visible=AI.known;
  const role=(p,name)=>TM.PowerLines?.holds?TM.PowerLines.holds(p?.powers,name):p?.powers?.[name]===true;
  const inOrg=(ch,f)=>ch.factionId?ch.factionId===f.id:ch.faction===f.name||ch.faction===f.id;
  const value=(v,def=50)=>clamp(finite(v,def),0,100);
  const profile=ch=>typeof root._npcAbilityProfile==='function'?root._npcAbilityProfile(ch):ch||{};
  function context(g,f,actor,seat,relationships){
    const wars=list(g.activeWars).filter(w=>visible(w)&&!w.ended&&!/^(ended|closed|resolved|peace)$/.test(w.status)&&
      [w.attackerId||w.attacker,w.defenderId||w.defender].some(x=>x===f.id||x===f.name));
    const treasury=role(seat,'treasurySpend')||role(seat,'govern');
    const fiscal=treasury&&(f._fiscalCrisis===true||finite(f.derivedEconomy?.fiscalStress)>65||f.treasury?.money===0);
    const debts=role(seat,'militaryCommand')||treasury?list(g.armies).filter(a=>visible(a)&&inOrg(a,f)&&
      !a.destroyed&&!a.disbanded&&a.id&&finite(a.payArrearsMonths)>0).sort((a,b)=>b.payArrearsMonths-a.payArrearsMonths||cmp(a.id,b.id)):[];
    const enemies=relationships?.get(f.id)||[],other=enemies[0];
    const war=wars.find(w=>other&&[w.attacker,w.defender,w.attackerId,w.defenderId].some(x=>x===other.id||x===other.name));
    return {war:!!other,opponent:other?.name,opponentId:other?.id,warId:war?.id,fiscal,debt:debts[0],actorId:actor.id};
  }
  function classification(p){
    if(role(p,'militaryCommand'))return 'military';
    if(role(p,'taxCollect')||role(p,'treasurySpend'))return 'finance';
    if(role(p,'diplomacy.negotiate')||role(p,'diplomacy.decide'))return 'diplomacy';
    return 'administration';
  }
  function seatValue(p,ctx,g){
    const type=classification(p),status=TM.OfficeHolderState.read(g,p);
    const emergency=type==='military'&&ctx.war?43:type==='finance'&&(ctx.fiscal||ctx.debt)?37:type==='diplomacy'&&ctx.war?17:0;
    const outstanding=Math.max(0,finite(g.turn)-finite(p.vacantSinceTurn,g.turn));
    return emergency+(status.actualCount===0?18:4)+Math.min(12,outstanding)+value(p.priority,0)*.3+
      (p.critical===true?16:0);
  }
  function openSeat(g,p){
    const state=TM.OfficeHolderState.read(g,p);
    return visible(p)&&p.id&&p.enabled!==false&&p.status!=='abolished'&&
      (p.expiresTurn==null||p.expiresTurn>g.turn)&&!state.vacantByRule&&state.vacancyCount>0&&
      !['unresolved','unrecorded'].includes(state.status)&&!p.hereditary&&!p.isRuler&&
      (!p.succession||['appointment','appoint'].includes(p.succession));
  }
  function rankedSeats(g,f,selected,seats,relationships){
    const ctx=context(g,f,selected.actor,selected.assignment.pos,relationships);
    return seats.filter(a=>openSeat(g,a.pos)).map(a=>({seat:a,score:seatValue(a.pos,ctx,g)}))
      .sort((a,b)=>b.score-a.score||cmp(a.seat.pos.id,b.seat.pos.id));
  }
  function proposal(g,f,chosen,kind,relationships){
    const d=chosen.assignment.pos,ch=chosen.actor,ctx=context(g,f,ch,d,relationships);
    const incoming=TM.FactionDiplomacy?.inputView(ch,f).find(p=>p.recipientId===ch.id&&p.version>0);
    if(kind==='court_alignment'&&incoming)return {type:kind,proposalId:incoming.id,proposalVersion:incoming.version,
      intent:'核对本人已收到的第'+incoming.version+'版约书，确定是否需要会商'};
    if(kind==='memorial'&&ctx.debt)return {type:kind,armyId:ctx.debt.id,
      intent:'核实'+ctx.debt.name+'的欠饷月数及现有给付凭据，列出尚缺部分'};
    if(kind==='edict'&&ctx.fiscal)return {type:kind,accountReview:true,
      intent:'核对本方可动用的库储与临期支出，决定哪些非急用度可以缓办'};
    if(ctx.war&&ctx.opponentId){
      const topic=kind==='memorial'?'查明已送达的军报与增援期限':kind==='edict'?'核验可调兵力、道路与守备缺口':'比较继续用兵与议和的代价';
      return {type:kind,warId:ctx.warId,targetOrganizationId:ctx.opponentId,intent:(ctx.opponent?'对'+ctx.opponent+'战事，':'战事未了，')+topic};
    }
    if(kind==='memorial'&&ctx.fiscal)return {type:kind,accountReview:true,intent:'查明已确认的收支缺口，分清实欠与未到款'};
    if(kind==='court_alignment'&&ctx.debt)return {type:kind,armyId:ctx.debt.id,intent:'核对'+ctx.debt.name+'军饷给付先后，避免重复支领'};
    // 没有可指认的事由，不为每个组织反复制造三份空泛待办。
    return null;
  }
  function affinity(a,b){
    const D=TM.NPC?.DailyActivities;
    return D?.relation?clamp(D.relation(a,b),-100,100):0;
  }
  function suitability(g,a,ch,seat){
    const skill=profile(ch),field=classification(seat);
    const main=field==='finance'?skill.management:skill[field];
    const fit=value(main)*.63+value(skill.intelligence)*.19+value(skill.charisma)*.18;
    const personal=(100-value(a.integrity))*.0016+value(a.ambition)*.0006;
    const ties=affinity(a,ch)*personal;
    return {id:String(ch.id),gain:fit+ties+(TM.LocalLives?.observed(g,a,ch,field)||0),cost:30+Math.max(0,40-value(ch.health,100))*.45,
      likely:(value(main)-50)*.35,worst:-Math.max(0,45-value(main)),ch};
  }
  function candidates(g,f,ch,seat,occupied){
    const B=TM.PoliticalActions,H=TM.OfficeHolderState;
    const rows=list(g.chars).filter(person=>visible(person)&&person.id&&person!==ch&&B.live(person)&&
      !person._exiled&&!person._captured&&!person.captured&&!person._mourning&&!B.controlled(person,g)&&
      inOrg(person,f)&&(!occupied||!occupied.has(person))&&(!Number.isFinite(person.age)||person.age>=16)&&
      person.id!==f.leaderId&&person.name!==f.leader&&
      B.resolve('character',{id:person.id},g)===person&&
      !list(g.armies).some(a=>a&&!a.destroyed&&!a.disbanded&&(a.commanderId?a.commanderId===person.id:a.commander===person.name)));
    return AI.rank(rows.map(p=>suitability(g,ch,p,seat.pos))).find(o=>o.score>0&&
      (occupied?!occupied.has(o.ch):!H.assignments(g,o.ch).length)&&H.availability(g,o.ch,seat.pos).capacity>0);
  }
  function collect(ctx,out){
    const {g}=ctx,B=TM.PoliticalActions,H=TM.OfficeHolderState;
    let occupied=null;
    for(const f of ctx.factions){
      const officers=ctx.people(f,'appointment');
      if(!officers.length)continue;
      const vacant=H.positions(g,{organizationId:f.id}).filter(a=>openSeat(g,a.pos));
      if(!vacant.length)continue;
      if(!occupied&&H.activeRoster){occupied=new Set();H.activeRoster(g,{},occupied);}
      if(occupied&&!list(g.chars).some(p=>p&&inOrg(p,f)&&p.id&&!occupied.has(p)&&B.live(p)&&!B.controlled(p,g)))continue;
      for(const r of officers.slice(0,ctx.cfg.depth+1)){
        const available=rankedSeats(g,f,r,B.appointmentSeats(f,r,vacant,g),ctx.wars);
        for(const {seat,score} of available.slice(0,ctx.cfg.depth)){
          const pick=candidates(g,f,r.actor,seat,occupied);
          if(!pick)continue;
          const p=seat.pos,source=list(g._npcPlans).find(v=>v.kind==='political_candidate'&&v.status==='active'&&
            v.organizationId===f.id&&v.actorId===r.actor.id&&v.operation?.type==='office_change'&&
            v.operation?.positionId===p.id&&v.sourceId?.startsWith('vacancy:'));
          ctx.add(out,f,r,{kind:'appoint',subject:p.id,variant:pick.ch.id,reason:'按现任职权补'+p.name+'之缺',
            locks:[key('person',pick.ch.id),key('seat',f.id,p.id)],targetId:pick.ch.id,sourcePlanId:source?.id,
            facts:key(pick.ch.id,p.id,score,list(p.holderHistory).length),gain:pick.score*.6,urgency:score,cost:12,
            risk:pick.gain<48?20:0,likely:pick.likely,worst:pick.worst,cooldown:5});
        }
      }
    }
  }
  function prepare(g,f,ch,o){
    const H=TM.OfficeHolderState,B=TM.PoliticalActions;
    const seat=H.position(g,{organizationId:f.id,positionId:o.subject});
    if(!seat||!openSeat(g,seat.pos)||!B.authority(ch,o.basis,'appointment',seat,g))return null;
    const person=B.resolve('character',{id:o.targetId},g);
    if(!visible(person)||!B.live(person)||B.controlled(person,g)||!inOrg(person,f)||person._captured||person.captured||
      person._exiled||person._mourning||H.assignments(g,person).length||H.availability(g,person,seat.pos).capacity<=0)return null;
    if(o.sourcePlanId&&!list(g._npcPlans).some(p=>p.id===o.sourcePlanId&&p.status==='active'&&p.actorId===ch.id&&p.operation?.positionId===o.subject))return null;
    return {type:'office_change',kind:'appoint',targetId:o.targetId,positionId:o.subject,
      sourcePlanId:o.sourcePlanId,appointmentId:o.basis.appointmentId,intent:o.reason};
  }
  // 本人收到的请假单，只考虑已知行程、可代行人手、职责和本人负担。
  function leaveDecision(g,ch,leave){
    const H=TM.OfficeHolderState,B=TM.PoliticalActions;
    const seat=H.position(g,{organizationId:leave.organizationId,positionId:leave.positionId});
    const applicant=H.identity(g,leave.holderId).char;
    if(!seat||!applicant||!B.live(ch)||B.controlled(ch,g)||!B.live(applicant))return null;
    const config=seat.pos.officeTenure||{},rules=config.delegation||{};
    const others=H.read(g,seat.pos).characters.filter(h=>h.char!==applicant&&H.availability(g,h.char,seat.pos).capacity>0);
    const deputies=rules.allowed===true&&list(rules.allowedPositionIds).some(id=>{
      const p=H.position(g,{organizationId:leave.organizationId,positionId:id});
      return p&&H.read(g,p.pos).characters.some(v=>v.char!==applicant&&B.live(v.char)&&H.availability(g,v.char,p.pos).capacity>0);
    });
    const commitments=TM.NPC?.ActionLedger?.commitments?.(applicant,g)||[];
    const urgent=commitments.some(t=>(t.issuerId===ch.id||t.public===true)&&
      (t.dueDay!=null&&finite(t.dueDay)<=leave.latestReturnDay||t.dueTurn!=null&&finite(t.dueTurn)<=g.turn+1));
    const origin=config.usualDutyLocationId||leave.returnLocationId||applicant.regionId;
    let transit=0;
    const map=g.mapData||g.map;
    if(map&&origin&&leave.destinationId&&TM.MapRouteDays){
      const outward=TM.MapRouteDays.planRoute(map,origin,leave.destinationId,{mode:'land'});
      const back=TM.MapRouteDays.planRoute(map,leave.destinationId,origin,{mode:'land'});
      if(outward.status==='unreachable'||back.status==='unreachable')return {decision:'reject'};
      if(outward.status!=='reachable'||back.status!=='reachable')return null;
      transit=Math.ceil(outward.days)+Math.ceil(back.days);
    }
    const now=Math.max(AI.today(g),leave.startDay),span=leave.latestReturnDay-now;
    if(span<=0||transit>span)return {decision:'reject'};
    const burden=(urgent?48:0)+(seat.pos.critical?22:0)+(deputies||others.length?-18:8)+
      value(ch.stress,0)*.32-affinity(ch,applicant)*.16+Math.min(14,span*.5);
    if(burden>=65||urgent&&!deputies&&!others.length)return {decision:'reject'};
    if(burden>=34){
      const end=now+Math.max(transit+1,Math.ceil(span*.65));
      if(end<leave.latestReturnDay)return {decision:'conditions',latestReturnDay:end};
      if(burden>=48)return {decision:'reject'};
    }
    return {decision:'approve'};
  }
  function social(ch,other,kind){
    if(!other)return 0;
    const D=TM.NPC?.DailyActivities,virtue=root._npcWuchangProfile?.(ch)||{},roleName=D?.relationKind?.(ch,other);
    const study=kind==='consultation'||kind==='meeting',help=kind==='assistance'||kind==='introduction';
    let adjustment=0;
    if(study)adjustment+=(value(virtue.zhi)-50)*.12+(roleName==='teacher'?6:0);
    if(help)adjustment+=(value(virtue.yi)-50)*.14+(roleName==='family'?5:0);
    if((study||kind==='introduction')&&other.officialTitle)adjustment+=(value(ch.ambition)-50)*.10;
    if(affinity(ch,other)<0&&value(ch.integrity)<40)adjustment-=4;
    return clamp(adjustment,-14,14);
  }
  // 从既有支出类型中选两项以内。保留下月刚性开支，效果和扣款均交地方财政原接口。
  function spending(g,rf,region,official,ctx){
    const cash=finite(rf.ledgers?.money),fixed=Math.max(0,finite(rf.annualReport?.spentFixed)/12,finite(rf.monthlyFixed));
    if(!region||cash<1000||fixed>=cash||official&&TM.PoliticalActions.controlled(official,g))return [];
    const disaster=clamp(region.disasterLevel,0,1),unrest=value(region.unrest,30);
    const threat=clamp(finite(region.warThreat)>1?region.warThreat:finite(region.warThreat)*100,0,100);
    const risk=Math.max(threat,value(region.borderRisk,0));
    const integrity=value(official?.integrity,60),compassion=value(official?.benevolence);
    const urgency=Math.max(disaster,unrest>65?unrest/100:0,risk/110);
    const monthly=clamp(ctx?.monthRatio??1,0,1);
    const cap=Math.floor(Math.min(cash-fixed,cash*(.03+.22*urgency)*monthly));
    if(cap<1)return [];
    const recent=list(rf.expenditures?.discretionary).slice(-2);
    const recentPenalty=type=>recent.filter(x=>x.type===type).length*13;
    const options=[];
    function add(type,benefit,why,cost=0,likely=0){
      const fatigue=type==='disaster_relief'||type==='military_prep'?0:recentPenalty(type);
      options.push({id:type,gain:benefit+(TM.LocalLives?.practical(g,official,type)||0),cost:cost+fatigue,likely,why});
    }
    if(disaster>0)add('disaster_relief',disaster*108+unrest*.32+(compassion-50)*.2,'灾情与赈济缺口',0,disaster*28);
    if(unrest>50)add('local_amnesty',(unrest-44)*1.15,'本地不安，先缓积怨');
    if(risk>35)add('military_prep',risk*.94+(100-value(region.troopsQuality,40))*.19,'边警紧迫，整顿守备',0,risk*.15);
    if(finite(region.logisticsLoss)>.15)add('public_works_road',finite(region.logisticsLoss)*76,'运耗偏高，修复道路',0,risk*.24);
    if(urgency<.65){
      add('public_works_water',18+finite(region.logisticsLoss,.15)*48,'整修水利，减少损耗',3,8);
      add('education',(100-value(region.educationLevel,30))*.42,'本地教化不足，兴学补缺',3,6);
    }
    if(official&&integrity<40&&cash>2000&&root.CharEconEngine?.addBribeIncome){
      add('embezzlement',(40-integrity)*1.45+value(official.ambition)*.15,'经手人挪用款项',
        finite(g.fiscal?.auditSystem?.coverageRatio)*42+urgency*30);
    }
    const chosen=AI.rank(options).filter(o=>o.score>0).slice(0,2);
    let left=cap;
    return chosen.map((o,i)=>{
      let amount=i===chosen.length-1?left:Math.ceil(cap*o.score/(o.score+chosen[1].score));
      const illicit=o.id==='embezzlement';
      if(illicit)amount=Math.min(amount,Math.floor(cash*.04),5000);
      amount=Math.min(left,amount);left-=amount;
      return {type:o.id,amount,reason:o.why,turn:g.turn,...(illicit?{official:official.name,officialId:official.id,concealed:true}:{})};
    }).filter(o=>o.amount>0);
  }
  function partyActions(g,party,raw,turn){
    const recent=list(g.party_actions).filter(a=>a.actorId===(party.name||party.partyName)&&a.turn<turn&&turn-a.turn<=3);
    const influence=value(party.influence),cohesion=value(party.cohesion);
    const options=raw.map(action=>{
      const repeated=recent.filter(a=>a.actionType===action.actionType&&a.linkedIssue===action.linkedIssue).length;
      const gains={memorial:36+cohesion*.25,propaganda:27+(100-influence)*.32,alliance:45+(100-influence)*.24,
        obstruction:influence*.78,funding:influence*.62,split:100-cohesion*1.1};
      return {id:action.actionType,gain:gains[action.actionType]??30,cost:repeated*17,
        likely:action.linkedIssue&&action.actionType==='memorial'?10:0,
        worst:action.actionType==='obstruction'&&cohesion<55?-24:0,action};
    });
    const actions=AI.rank(options).filter(o=>o.score>0).map(o=>o.action);
    if(actions[0]?.actionType==='split')return actions.slice(0,1);
    return actions.filter(o=>o.actionType!=='split').slice(0,cohesion>67&&influence>=55?2:1);
  }
  TM.LocalCivilAI=Object.freeze({collect,prepare,proposal,rankedSeats,openSeat,leaveDecision,social,spending,partyActions});
})(typeof window==='undefined'?globalThis:window);
