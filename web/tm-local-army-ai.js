// 军令规划只认实兵、在任者、已知边报和道路。出发、交锋、抵达交原军务账。
(function(root){
  'use strict';
  const TM=root.TM=root.TM||{},AI=TM.LocalStrategy;
  const {list,cmp,key,clamp,finite}=AI;
  const publicRecord=AI.known;
  const armyOK=a=>publicRecord(a)&&a.id&&!a.disbanded&&!a.destroyed&&!a.dispersed&&!a.routed&&!a._revoltBand&&
    !a._borderInvasion&&!a.isPlayer&&!a.playerControlled&&!/^(disbanded|routed|battle|fighting|siege|engaged)$/.test(a.state)&&finite(a.soldiers)>0;
  const matches=(f,ref)=>ref!=null&&ref!==''&&(String(ref)===String(f.id)||String(ref)===f.name);
  const ownerOf=r=>r.currentOwner||r.owner||r.factionId;
  const regionOf=(g,a)=>String(root.TMMapLocations?.read(a,'army',g)?.regionId||'');
  function belongs(g,a,f){
    return matches(f,a.factionId||a.faction)&&(!a.factionId||!a.faction||matches(f,a.faction))&&
      TM.PoliticalActions.resolve('army',{id:a.id},g)===a&&
      !list(g.armies).some(x=>x&&x!==a&&x.name===a.name)&&
      !list(g.chars).some(ch=>ch&&TM.PoliticalActions.controlled(ch,g)&&
        (a.commanderId?ch.id===a.commanderId:ch.name&&ch.name===a.commander));
  }
  function isBusy(a,g){
    return !!(a.destination||a.state==='marching'||TM.ArmyMarch.activeOrder(a,g)||
      list(g.commandOrders).some(r=>r&&r.armyId===a.id&&/^(pending|delayed)$/.test(r.status)&&
        (!r.basis||r.basis===TM.CommandAuthority.basis(a))));
  }
  function wars(g){
    const pairs=TM.ArmyMarch?.publicWarPairs?.(g)||new Set();
    const matrix=new Map();
    const actors=list(g.facs).filter(x=>publicRecord(x)&&x.id&&!x.destroyed&&!x.eliminated);
    if(!pairs.size)return matrix;
    for(let i=0;i<actors.length;i++)for(let j=i+1;j<actors.length;j++){
      const a=actors[i],b=actors[j];
      if(!pairs.has(a.id+'|'+b.id)||a.id===b.id||a.name===b.name)continue;
      if(root.WarWeightSystem?.truceState?.(a,b,g,false).active)continue;
      if(list(root.TreatySystem?.between?.(a.name,b.name)).some(t=>root.TreatySystem.isTruce(t)||
        root.TreatySystem.isAlliance(t)||['nonaggression','peace','互不侵犯'].includes(t.type)))continue;
      if(!matrix.has(a.id))matrix.set(a.id,[]);
      if(!matrix.has(b.id))matrix.set(b.id,[]);
      matrix.get(a.id).push(b);matrix.get(b.id).push(a);
    }
    for(const v of matrix.values())v.sort((a,b)=>cmp(a.id,b.id));
    return matrix;
  }
  function conflict(g,f,target){return !!(f&&target&&wars(g).get(f.id)?.includes(target));}
  // 边警只留下可见的接壤方向和时效，不把对方守备、库存或私人消息交给进攻方。
  function noteBorder(g,leaf,hostiles){
    if(g!==root.GM||!TM.NPC?.ActionLedger||!leaf||!TM.ArmyMarch?.usable(g))return;
    const index=mapIndex(g),r=index.byId.get(String(leaf.mapRegionId||leaf.regionId||leaf.id))||index.byName.get(leaf.name);
    if(!r||!index.rows.includes(r))return;
    const state=TM.NPC.ActionLedger.state(g);
    const rows=[];
    for(const f of hostiles){
      if(!f?.id||TM.LocalStrategy.owner(g,f))continue;
      for(const own of index.rows){
        if(!matches(f,ownerOf(own)))continue;
        const adjoining=list(own.routeEdges).length?own.routeEdges:list(own.neighbors);
        if(!adjoining.some(e=>e?.available!==false&&[r.id,r.name].includes(typeof e==='object'?e.to??e.target??e.id:e)))continue;
        rows.push({orgId:f.id,ownId:own.id,otherId:r.id,turn:g.turn});
      }
    }
    state.frontierReports=rows.sort((a,b)=>cmp(a.orgId,b.orgId)||cmp(a.ownId,b.ownId)).slice(0,30);
  }
  function pressure(r){
    const threat=finite(r.warThreat);
    return Math.max(r.underSiege?100:0,clamp(r.borderRisk,0,100),clamp(threat<=1?threat*100:threat,0,100));
  }
  // 兵粮剩余日数与百分比是两种量。未知不能推成“有数月军粮”，也不能把 0 当缺值。
  function supplies(a){
    const days=a.supplyDays??a.grainDays??a.rationsDays;
    const ratio=a.supplyRatio==null?null:clamp(finite(a.supplyRatio)*100,0,100);
    const carried=a.supply==null?null:clamp(a.supply,0,100);
    return {days:days==null?null:Math.max(0,finite(days)),
      ratio:ratio==null?(carried??70):Math.min(ratio,carried??100)};
  }
  function mapIndex(g){
    const items=list((g.mapData||g.map)?.regions),byId=new Map(),byName=new Map();
    for(const r of items){
      if(!r?.id||!r.name)continue;
      byId.set(String(r.id),byId.has(String(r.id))?null:r);
      byName.set(r.name,byName.has(r.name)?null:r);
    }
    const areas=new Map(),seen=new Set();
    function walk(n){
      if(!n||typeof n!=='object'||seen.has(n))return;
      seen.add(n);
      if(Array.isArray(n)){n.forEach(walk);return;}
      const row=(n.regionId||n.mapRegionId||n.id)?byId.get(String(n.regionId||n.mapRegionId||n.id)):null;
      const r=row||byName.get(n.name);
      if(r&&n.name===r.name&&publicRecord(n))areas.set(r,n);
      for(const k of ['children','subs','subRegions','divisions','regions','provinces'])walk(n[k]);
    }
    if(Array.isArray(g.adminHierarchy))walk(g.adminHierarchy);
    else Object.values(g.adminHierarchy||{}).forEach(walk);
    walk(g.provs);walk(g.provinces);
    return {byId,byName,rows:items.filter(r=>r&&byId.get(String(r.id))===r&&byName.get(r.name)===r&&
      publicRecord(r)),areas};
  }
  // 相同的“三日内”不能每天自动续三日。消警再起、明确改期或新报延长时重算。
  function defenseWindow(ctx,f,target,area){
    const absolute=area.defenseUntilDay??target.defenseUntilDay;
    const reported=area.defenseDays??area.daysToFall??target.defenseDays??target.daysToFall;
    if(absolute==null&&reported==null)return null;
    const id=String(target.id),prior=ctx.priorAlerts.find(a=>a.orgId===f.id&&a.id===id);
    const days=finite(reported),date=ctx.day+days;
    const untilDay=absolute!=null?finite(absolute):prior&&days<=prior.reported?Math.min(prior.untilDay,date):date;
    ctx.alerts.push({orgId:f.id,id,reported:days,untilDay});
    return Math.max(0,untilDay-ctx.day);
  }
  function guardNeeds(ctx,f,armies,locations,targets,index){
    if(!targets.length)return;
    index.approaches??=TM.MapRouteDays.landApproaches(ctx.g.mapData||ctx.g.map);
    const urgent=targets.filter(t=>!t.screen).length,posts=targets.length;
    // 安静时保留纵深。临敌各营分担前线守备，不把全部机动兵留在同一座关城。
    const lineShare=Math.min(.23,.48/Math.max(1,posts));
    for(const z of targets){
      const id=String(z.t.id),area=index.areas.get(z.t)||z.t;
      z.remaining=defenseWindow(ctx,f,z.t,area);
      const accessible=new Set([id]);
      for(const at of accessible)for(const from of index.approaches.get(at)||[]){
        const p=index.byId.get(from);
        if(publicRecord(p)&&(!ownerOf(p)||matches(f,ownerOf(p))))accessible.add(from);
      }
      let guarding=0,incoming=0,field=0;
      for(const a of armies){
        if(accessible.has(locations.get(a)))field+=finite(a.soldiers);
        const march=TM.ArmyMarch.activeOrder(a,ctx.g);
        if(!march&&!isBusy(a,ctx.g)&&locations.get(a)===id)guarding+=finite(a.soldiers);
        // 只估计真的在路上且仍能按时赶到的援军。候复、遇阻、改令都不能当作已经到达。
        if(march&&march.armyId===a.id&&String(march.toRegionId)===id&&!march.blocked&&
           Array.isArray(march.segments)&&(z.remaining==null||TM.ArmyMarch.daysLeft(march)<=z.remaining)){
          incoming+=finite(a.soldiers);
        }
      }
      const fraction=z.screen?lineShare:Math.max(lineShare,(.12+z.risk*.0015)/Math.sqrt(Math.max(1,urgent)));
      z.required=Math.ceil(Math.max(finite(z.t.garrisonRequired),finite(area.garrisonRequired),field*fraction));
      z.guarding=guarding;z.incoming=incoming;
      z.gap=Math.max(0,z.required-guarding-incoming);
      if(z.screen&&z.gap<z.required*.15)z.gap=0;
    }
  }
  // 在可行首选中前看下一次派兵。下一批要等下一决策点，还要另有驻地、兵力与仓储。
  // 这里只记预估；下次仍须重验道路和军令，不预支兵粮，不承诺另一人一定奉行。
  function forecastRelief(ctx,rows){
    if(ctx.cfg.depth<2)return;
    const step=ctx.g.clock?.enabled?1:Math.max(1,finite(root.getTurnDays?.()??root.P?.time?.daysPerTurn,30));
    const candidates=rows.filter(o=>o.relief&&!o.blocked);
    for(const o of candidates){
      const r=o.relief;
      const left=Math.max(0,r.gap-o.track.departedWith);
      let second=0;
      if(left&&r.remaining!=null){
        for(const other of candidates){
          if(other.subject!==o.subject||other.track.originId===o.track.originId||
             other.relief.eta+step+r.wait>r.remaining||other.locks.some(k=>o.locks.includes(k)&&
               k!==key('task',o.orgId,o.kind,o.subject)&&k!==key('destination',o.orgId,o.subject)))continue;
          second=Math.max(second,other.track.departedWith);
        }
      }
      r.nextWave=Math.min(left,second);
      const shortage=Math.max(0,left-second)/Math.max(1,r.gap);
      if(r.remaining!=null){
        o.likely+=left?-(second?6:12)-shortage*36:14;
        o.worst-=36*left/Math.max(1,r.gap);
      }else o.likely-=Math.min(6,6*left/Math.max(1,r.gap));
    }
  }
  function coveredDepot(g,f,a){
    if(!root.P?.supplySystem?.enabled||!root.SupplyTypes?.food)return null;
    const depId=a.supplyDepotId||list(f.supplyDepots)[0];
    if(!depId)return null;
    const stores=list(g.supplyDepots).filter(s=>s&&s.id===depId&&matches(f,s.factionId||s.faction));
    if(stores.length!==1||!Number.isFinite(stores[0].supplies?.food))return null;
    const monthly=list(g.armies).filter(t=>t&&!t.disbanded&&!t.destroyed&&matches(f,t.factionId||t.faction)&&
      (t.supplyDepotId||list(f.supplyDepots)[0])===depId)
      .reduce((n,t)=>n+finite(t.soldiers),0)*finite(root.SupplyTypes.food.consumeRate,1);
    if(monthly<=0)return null;
    return {id:depId,days:Math.floor(30*stores[0].supplies.food/monthly)};
  }
  function foodProblem(a,plan,mission){
    const food=supplies(a);
    if(food.days!=null&&food.days<Math.ceil(plan.days)+1)return '随军粮不足以维持行程';
    if(food.ratio<25&&!(['resupply','withdraw'].includes(mission)&&food.ratio>0&&food.days!=null))return '补给不足，须先整补';
    if(finite(a.morale,70)<25||finite(a.mutinyRisk)>80)return '军心未稳';
    return '';
  }
  // 只在能听到回报的决策点出发。纯回合制即使使者当天可到，也须下一次复核。
  function dispatchDays(a,g){
    if(!TM.CommandAuthority.enabled(a))return 0;
    const travel=Math.max(1,Math.ceil(finite(a.commandChain.dispatchDays)));
    const step=g.clock?.enabled?1:Math.max(1,finite(root.getTurnDays?.()??root.P?.time?.daysPerTurn,30));
    return Math.ceil(travel/step)*step;
  }
  function purposeIssue(g,f,ref){
    const dest=TM.MapRouteDays.resolveRegion(g.mapData||g.map,ref.destinationId);
    if(dest.status!=='resolved'||!publicRecord(dest.region))return '目的地已无法核实';
    const target=ownerOf(dest.region);
    if(ref.kind!=='campaign')return matches(f,target)?'':'接应地已易主，请另议';
    const other=TM.PoliticalActions.resolve('organization',{id:ref.targetOrganizationId},g);
    return other&&matches(other,target)&&conflict(g,f,other)?'':'交战依据已失效，停止越境';
  }
  function passage(g,f,path){
    return path.every(id=>{
      const r=TM.MapRouteDays.resolveRegion(g.mapData||g.map,id);
      return r.status==='resolved'&&publicRecord(r.region)&&(!ownerOf(r.region)||matches(f,ownerOf(r.region)));
    });
  }
  // 发令后可能隔了数日。再查本军实际所在与留下的友军，不能沿用发令时的人数。
  function guardIssue(g,f,a,ref){
    const at=regionOf(g,a);
    const result=TM.MapRouteDays.resolveRegion(g.mapData||g.map,at);
    if(result.status!=='resolved'||!publicRecord(result.region))return '驻地已无法核实';
    const here=result.region;
    if(!matches(f,ownerOf(here)))return '';
    const crisis=pressure(here)>=60;
    const minimum=Math.max(finite(here.garrisonRequired),ref.originId===at?finite(ref.reserve):0);
    if(!minimum&&!(crisis&&ref.kind==='campaign'))return '';
    let cover=0;
    for(const other of list(g.armies)){
      if(other===a||!armyOK(other)||!belongs(g,other,f)||isBusy(other,g)||regionOf(g,other)!==at)continue;
      cover+=finite(other.soldiers);
    }
    if(ref.kind==='campaign'&&crisis&&(here.underSiege||cover<minimum))return '本处新报受攻，停止外调就地应援';
    return cover<minimum?'驻防已变，所留兵力不足':'';
  }
  function marchIssue(g,a,o){
    const ref=o.localDirective;
    if(!ref||!o.sourceActionId||o.sourceActionId!==ref.sourceActionId||ref.armyId!==a.id||
      ref.destinationId!==String(o.toRegionId))return '原军令与行军账不符';
    const f=TM.PoliticalActions.resolve('organization',{id:ref.organizationId},g);
    if(!f||!matches(f,a.factionId||a.faction))return '本军隶属已经改变';
    if(a.routed||a.dispersed||a.state==='routed')return '溃军须待收整';
    const food=foodProblem(a,{days:TM.ArmyMarch.daysLeft(o)},ref.kind);
    if(food)return food;
    if(ref.kind==='campaign'){
      const hold=guardIssue(g,f,a,ref);
      if(hold)return hold;
      const report=TM.LocalCampaign?.enRoute(g,f,a,ref,TM.ArmyMarch.daysLeft(o));
      if(report)return report;
    }
    return purposeIssue(g,f,ref)||(!passage(g,f,o.regionPath.slice(o.seg+1,-1))?'前方通路已变，请另议':'');
  }
  function estimate(g,f,a,t,known,kind){
    const plan=TM.ArmyMarch.plan(a,t.name,g);
    if(!plan?.ok||String(plan.toRegionId)!==String(t.id))return {blocked:plan?.reason||'路程未核实'};
    if(plan.route.path.slice(1,-1).some(id=>{
      const owner=ownerOf(known.byId.get(String(id))||{});
      return !publicRecord(known.byId.get(String(id)))||owner&&!matches(f,owner);
    }))return {blocked:'中途须借道而未核准'};
    const depot=coveredDepot(g,f,a);
    const reason=foodProblem(a,plan,kind)||(depot&&depot.days<Math.ceil(plan.days)+1?'同仓各军在途粮不足':'');
    const dispatch=dispatchDays(a,g);
    const eta=Math.ceil(plan.days+dispatch);
    return {plan,eta,depot,blocked:reason};
  }
  function evaluate(g,f,a,source,target,index,bid,cover,frontier,required){
    const {kind,risk,gap}=bid;
    const estimateResult=estimate(g,f,a,target,index,kind);
    const {eta,depot}=estimateResult;
    const food=supplies(a),morale=clamp(finite(a.morale,70),0,100);
    const defense=kind==='reinforce',resupply=kind==='resupply';
    const deadline=defense?bid.remaining:null;
    const relief=defense?{gap,guarding:bid.guarding,incoming:bid.incoming,remaining:deadline,eta,wait:dispatchDays(a,g)}:null;
    let blocked=estimateResult.blocked;
    if(!blocked&&defense&&deadline!=null&&eta>finite(deadline))blocked='赶不上守城期限';
    if(!blocked&&cover===0&&!resupply&&(matches({id:source.id,name:source.name},f.capital)||frontier||pressure(source)>=risk))blocked='不能抽空原驻防';
    const reserve=Math.max(finite(required),finite(source.garrisonRequired),
      !resupply&&(frontier||matches({id:source.id,name:source.name},f.capital))?1:0,
      kind==='campaign'&&frontier?Math.ceil(a.soldiers*.25):0);
    if(!blocked&&cover<reserve&&!resupply)blocked='调兵后留守兵力不足';
    if(!blocked&&kind==='campaign'&&pressure(source)>=60)blocked='出发地正在告急';
    if(!blocked&&TM.CommandAuthority.enabled(a)){
      const previous=list(g.commandOrders).slice().reverse().find(x=>x&&x.armyId===a.id&&x.status==='refused'&&
        x.basis===TM.CommandAuthority.basis(a)&&x.requested?.destination===target.name);
      if(previous&&(!previous.internalMarch||previous.refusalCause==='arrears'&&finite(a.payArrearsMonths)>=2))
        blocked='前令未奉行，尚无重新发令的依据';
    }
    if(!blocked&&kind==='campaign'&&(morale<52||food.ratio<55||finite(a.payArrearsMonths)>2))blocked='军粮或欠饷不宜远征';
    const delay=finite(eta,99),urgency=defense?risk*.64:resupply?42:13;
    const strength=defense?Math.min(1,a.soldiers/Math.max(1,gap))*24:Math.min(24,Math.sqrt(a.soldiers)/5);
    const excess=defense?Math.min(15,Math.max(0,a.soldiers-gap)/Math.max(1,a.soldiers)*18):0;
    const knownGrain=food.days!=null||a.supply!=null||a.supplyRatio!=null;
    const option={kind,relief,subject:String(target.id),facts:key(a.id,source.id,target.id,Math.round(risk),food.days,Math.floor(food.ratio/10),deadline,depot?.days,Math.ceil(finite(gap)/500)),
      reason:a.name+(defense?'增援':resupply?'就近整补':'进军')+target.name+(eta!=null?'，预计'+eta+'日':''),
      blocked,locks:[key('army',a.id),key('station',f.id,source.id),key('destination',f.id,target.id),...(depot?[key('depot',f.id,depot.id)]:[])],
      gain:(defense?18:resupply?26:17)+strength,urgency,delay:Math.min(70,delay*(defense?1.25:1)),
      cost:(cover>0?3:12)+excess,risk:Math.max(0,(60-morale)*.55)+finite(a.payArrearsMonths)*2+(kind==='campaign'?12:0),
      confidence:knownGrain ? .95 : .7,likely:knownGrain?4:-(delay*.9),worst:cover===0?-20:-4,
      cooldown:7,window:Math.max(45,2*delay+10),goal:(defense?'救援':resupply?'整补':'进军')+target.name,
      steps:['核发军令','核准出发','抵达目的地'],track:{reserve:resupply?0:reserve,armyId:a.id,destinationId:String(target.id),destination:target.name,originId:String(source.id),
        targetOrganizationId:kind==='campaign'?list(g.facs).find(x=>x&&matches(x,ownerOf(target)))?.id:f.id,
        deadline:deadline==null?null:AI.today(g)+finite(deadline),departedWith:a.soldiers,priorBattle:a._battleResultBattleId||''}};
    if(kind==='campaign')TM.LocalCampaign?.improve(option,bid.ctx,f,a,source,target,index,bid,estimateResult.plan,depot);
    return option;
  }
  function replyOptions(ctx,out,f){
    const {g}=ctx,cmd=TM.CommandAuthority,B=TM.PoliticalActions;
    for(const row of ctx.active){
      if(row.orgId!==f.id||row.provider!=='LocalArmyAI'||!row.track)continue;
      const ticket=list(g.commandOrders).find(o=>o&&o.sourceActionId===row.actionId&&o.armyId===row.track.armyId);
      if(!ticket||!['pending','delayed'].includes(ticket.status)||!cmd.replyDue(ticket))continue;
      const a=B.resolve('army',{id:ticket.armyId},g);
      if(!armyOK(a)||!belongs(g,a,f)||ticket.basis!==cmd.basis(a)||ticket.requested?.destination!==row.track.destination)continue;
      const holders=cmd.holders(a);
      if(holders.length!==1)continue;
      const ch=B.resolve('character',{id:holders[0].id},g);
      if(!B.live(ch)||B.controlled(ch,g))continue;
      const route=TM.ArmyMarch.plan(a,row.track.destination,g);
      const mission={...row.track,kind:row.kind};
      const changed=purposeIssue(g,f,mission)||(route.ok&&TM.LocalCampaign?.issue(g,f,a,mission,route)),guard=mission.kind!=='resupply'?guardIssue(g,f,a,mission):'';
      const expired=route.ok&&mission.deadline!=null&&ctx.day+Math.ceil(route.days)>mission.deadline;
      const depot=coveredDepot(g,f,a);
      const shortage=!route.ok||!passage(g,f,route.route.path.slice(1,-1))?'道路不通或未获借道':
        depot&&depot.days<Math.ceil(route.days)+(mission.campaign?.reserve||1)?'同仓兵粮不足':foodProblem(a,route,mission.kind);
      const loyalty=finite(a.loyalty,65),arrears=finite(a.payArrearsMonths);
      const refusal=loyalty<25&&arrears>=2;
      const cause=changed?'changed':guard?'guard':expired?'late':refusal?'arrears':shortage?'shortage':'';
      const decision=changed||guard||expired||refusal?'refused':shortage?(ticket.status==='delayed'?'refused':'delayed'):'accepted';
      const report=changed||guard||(expired?'已经赶不上原定守城期限':refusal?'军中积欠，士卒不肯奉行':shortage||'军令已至，核明兵粮和道路，奉令启行');
      ctx.add(out,f,{actor:ch,assignment:{}},{kind:'command_reply',subject:ticket.id,gain:100,urgency:45,
        reason:report,facts:key(ticket.status,decision,shortage),locks:[key('reply',ticket.id)],
        response:{...mission,orderId:ticket.id,decision,report,cause}});
    }
  }
  function collect(ctx,out){
    const {g}=ctx;
    if(!TM.ArmyMarch?.usable(g)||!root.MarchSystem?._getConfig?.().enabled||!TM.CommandAuthority||!TM.AIChange?.Army)return;
    const index=mapIndex(g);
    for(const f of ctx.factions){
      replyOptions(ctx,out,f);
      const armies=list(g.armies).filter(a=>armyOK(a)&&belongs(g,a,f));
      if(!armies.length)continue;
      const own=index.rows.filter(t=>matches(f,ownerOf(t)));
      const reports=list(g._npcActionState?.frontierReports).filter(v=>v.orgId===f.id&&v.turn<=g.turn&&g.turn-v.turn<=1&&root.P?.conf?.borderInvasionEnabled!==false);
      const threatened=own.map(t=>({t,risk:Math.max(pressure(t),pressure(index.areas.get(t)||{}),reports.some(v=>v.ownId===t.id)?65:0)}))
        .filter(z=>z.risk>=60).sort((a,b)=>b.risk-a.risk||cmp(a.t.id,b.t.id));
      const foes=ctx.wars.get(f.id)||[];
      const bases=own.filter(t=>pressure(t)<40&&(matches({id:t.id,name:t.name},f.capital)||t.supplyDepot===true)).sort((a,b)=>cmp(a.id,b.id));
      if(!threatened.length&&!foes.length&&!armies.some(a=>supplies(a).ratio<25))continue;
      const officials=ctx.people(f,'militaryCommand');
      if(!officials.length)continue;
      const locations=new Map(armies.map(a=>[a,regionOf(g,a)]));
      const ready=armies.filter(a=>!isBusy(a,g)&&locations.get(a)&&!ctx.occupied.has(key('army',a.id)))
        .sort((a,b)=>finite(b.morale,70)-finite(a.morale,70)||cmp(a.id,b.id));
      // 不扫全图所有起讫对。外向行动只考虑与本方相接的公开战区。
      const borders=new Set(),frontierIds=new Set(),opposed=new Set();
      for(const r of own)for(const edge of list(r.neighbors).concat(list(r.routeEdges))){
        if(edge?.available===false)continue;
        const to=typeof edge==='object'?edge.to??edge.target??edge.id:edge;
        if(to!=null){
          borders.add(String(to));
          const neighbor=index.byId.get(String(to))||index.byName.get(to);
          if(publicRecord(neighbor)&&ownerOf(neighbor)&&!matches(f,ownerOf(neighbor))){
            frontierIds.add(String(r.id));
            if(foes.some(e=>matches(e,ownerOf(neighbor))))opposed.add(String(r.id));
          }
        }
      }
      // 先遣已到但尚无接应请求时，不让同一边城不断吸走后备军。
      const stationed=new Set(armies.filter(a=>!a.destination&&a.state!=='marching').map(a=>locations.get(a)));
      const broken=new Set(list(g.armies).filter(a=>publicRecord(a)&&!a.disbanded&&!a.destroyed&&
        (a.routed||a.state==='routed')&&matches(f,a.factionId||a.faction)).map(a=>regionOf(g,a)));
      const line=own.filter(t=>opposed.has(String(t.id))&&(stationed.has(String(t.id))||broken.has(String(t.id))||finite(t.garrisonRequired)>0)&&
        !threatened.some(z=>z.t===t)).sort((a,b)=>cmp(a.id,b.id));
      for(const t of line)threatened.push({t,risk:broken.has(String(t.id))?56:42,screen:true});
      guardNeeds(ctx,f,armies,locations,threatened,index);
      const fronts=index.rows.filter(t=>!stationed.has(String(t.id))&&foes.some(e=>matches(e,ownerOf(t)))&&
        (borders.has(String(t.id))||borders.has(t.name))).sort((a,b)=>cmp(a.id,b.id));
      // 无路和无权的候选不占有效比较名额，同时限制大剧本每批的查路次数。
      const objectives=TM.LocalCampaign?.prioritize(g,f,fronts,index)||fronts.map(t=>({t}));
      const start=out.length,maxReady=ctx.cfg.alternatives+3;
      const engaged=ctx.active.some(row=>row.orgId===f.id&&row.kind==='campaign');
      const expanding=ctx.aims.some(p=>p.orgId===f.id&&p.mode==='advance');
      let viable=0;
      for(const a of ready.slice(0,maxReady*4)){
        if(viable>=maxReady)break;
        const before=out.length;
        const source=index.byId.get(locations.get(a));
        if(!publicRecord(source))continue;
        const officer=officials.find(r=>!Array.isArray(r.assignment.pos?.authorityScope?.armyIds)||
          r.assignment.pos.authorityScope.armyIds.includes(a.id));
        if(!officer)continue;
        if(!matches(f,ownerOf(source))){
          TM.LocalCampaign?.fallback(ctx,f,a,officer,source,index,out,dispatchDays(a,g));
          continue;
        }
        const cover=ready.filter(other=>other!==a&&locations.get(a)===locations.get(other))
          .reduce((n,other)=>n+finite(other.soldiers),0);
        const local=threatened.find(z=>z.t===source);
        const required=local?.required;
        const targets=threatened.filter(x=>x.t!==source&&x.gap>0).map(z=>({...z,kind:'reinforce'}));
        if(supplies(a).ratio<25)for(const t of bases)targets.push({kind:'resupply',t,risk:50});
        const secondFront=!engaged||expanding&&finite(a.morale,70)>=65&&armies.length>=8;
        if(secondFront&&!threatened.some(z=>z.risk>65)&&armies.length>1&&cover>0)for(const v of objectives)targets.push({kind:'campaign',t:v.t,intel:v.intel,risk:30,ctx});
        for(const bid of targets.filter(z=>z.t!==source).slice(0,ctx.cfg.alternatives)){
          const {t,kind}=bid;
          if(kind!=='reinforce'&&armies.some(v=>v.destinationRegionId===t.id||v.destination===t.name))continue;
          if(kind==='campaign'){
            // 受阻退下的同一军不可在次日改个地名继续强攻，留出整队时间。守备仍可照常响应。
            if(ctx.recent.some(row=>row.orgId===f.id&&row.kind==='campaign'&&row.outcome==='failed'&&
              row.track?.armyId===a.id&&ctx.day-row.day<(row.heavyLoss?14:3)))continue;
            const setbacks=ctx.recent.filter(row=>row.orgId===f.id&&row.subject===String(t.id)&&
              row.kind==='campaign'&&row.outcome==='failed'&&ctx.day-row.day<60);
            if(setbacks.length>=2||setbacks.some(row=>ctx.day-row.day<(row.heavyLoss?30:12)))continue;
          }
          if(kind==='reinforce'&&bid.screen&&a.soldiers>bid.gap*3&&bid.guarding>0)continue;
          ctx.add(out,f,officer,evaluate(g,f,a,source,t,index,bid,cover,frontierIds.has(String(source.id)),required));
        }
        if(out.slice(before).some(o=>!o.blocked))viable++;
      }
      // 主力够攻、原阵地却腾不出人，先从安稳的后营调接防兵。接防未到不能算作驻军，
      // 到了仍须重审战况；这里没有提前签第二道令，也不能把边镇之间的来回挪动算作换防。
      if(expanding&&!engaged&&ctx.cfg.depth>1&&!threatened.some(x=>!x.screen)&&TM.LocalCampaign){
        const bids=out.slice(start).filter(o=>o.kind==='campaign');
        const stuck=bids.filter(o=>o.blocked==='调兵后留守兵力不足'&&!o.campaign?.blocked&&
          o.campaign?.ratio>=1&&o.campaign.confidence>=.4);
        if(stuck.length&&!bids.some(o=>!o.blocked)){
          for(const stalled of stuck.sort((a,b)=>b.campaign.ratio-a.campaign.ratio||cmp(a.id,b.id)).slice(0,3)){
            const post=threatened.find(x=>String(x.t.id)===stalled.track.originId);
            if(!post||post.incoming||post.gap>0||post.guarding<stalled.track.departedWith||
                ctx.recent.some(r=>r.orgId===f.id&&r.subject===stalled.subject&&r.kind==='campaign'&&r.outcome==='failed'&&ctx.day-r.day<14))continue;
            const gap=stalled.track.reserve+stalled.track.departedWith-post.guarding;
            if(gap<=0)continue;
            for(const reserve of ready.filter(v=>v.soldiers>=gap&&!frontierIds.has(locations.get(v))).slice(0,6)){
              if(out.slice(start).some(v=>v.kind==='reinforce'&&v.subject===String(post.t.id)&&v.track?.armyId===reserve.id))continue;
              const place=index.byId.get(locations.get(reserve));
              if(!publicRecord(place)||!matches(f,ownerOf(place))||pressure(place)>=40||
                matches({id:place.id,name:place.name},f.capital)||threatened.some(z=>z.t===place))continue;
              const officer=officials.find(r=>!Array.isArray(r.assignment.pos?.authorityScope?.armyIds)||
                r.assignment.pos.authorityScope.armyIds.includes(reserve.id));
              if(!officer)continue;
              const cover=ready.filter(v=>v!==reserve&&locations.get(v)===String(place.id)).reduce((n,v)=>n+v.soldiers,0);
              const bid={...post,kind:'reinforce',risk:42,gap,remaining:null};
              const option=evaluate(g,f,reserve,place,post.t,index,bid,cover,false,0);
              if(option.blocked||option.relief.eta>10)continue;
              option.reason=reserve.name+'先往'+post.t.name+'接防，主力仍待复核';
              option.track.rotationFor=stalled.track.armyId;
              option.track.frontId=stalled.subject;
              option.goal='接防'+post.t.name;
              option.locks.push(key('rotation',f.id));
              ctx.add(out,f,officer,option);
            }
          }
        }
      }
      forecastRelief(ctx,out.slice(start));
    }
  }
  function prepare(g,f,ch,o){
    const B=TM.PoliticalActions,ref=o.track||o.response,a=B.resolve('army',{id:ref.armyId},g);
    if(!armyOK(a)||!belongs(g,a,f)||TM.ArmyMarch.activeOrder(a,g))return null;
    const destination=ref.destination,mission=o.response?ref.kind:o.kind;
    const op={type:'military_order',armyId:a.id,destination,destinationId:ref.destinationId,intent:o.reason,
      localMission:mission,localCampaign:ref.campaign,localTargetOrganizationId:ref.targetOrganizationId,localOriginId:ref.originId,localReserve:ref.reserve};
    if(o.response){
      const ticket=list(g.commandOrders).find(t=>t.id===ref.orderId&&t.armyId===a.id);
      if(!ticket||ticket.basis!==TM.CommandAuthority.basis(a)||ticket.requested?.destination!==destination||
          !['pending','delayed'].includes(ticket.status)||!TM.CommandAuthority.replyDue(ticket))return null;
      const holders=TM.CommandAuthority.holders(a);
      if(holders.length!==1||holders[0].id!==ch.id)return null;
      op.commandReceipt={orderId:ticket.id,by:[ch.id],decision:ref.decision,report:ref.report,cause:ref.cause};
    }else if(isBusy(a,g)||!B.authority(ch,o.basis,'militaryCommand')||regionOf(g,a)!==ref.originId)return null;
    if(!o.response||o.response.decision==='accepted'){
      const dest=TM.MapRouteDays.resolveRegion(g.mapData||g.map,ref.destinationId);
      if(dest.status!=='resolved'||dest.region.name!==destination)return null;
      if(purposeIssue(g,f,{...ref,kind:mission})||mission!=='resupply'&&guardIssue(g,f,a,{...ref,kind:mission}))return null;
      const route=TM.ArmyMarch.plan(a,destination,g);
      if(!route.ok||String(route.toRegionId)!==String(ref.destinationId)||!passage(g,f,route.route.path.slice(1,-1)))return null;
      if(ref.deadline!=null&&AI.today(g)+Math.ceil(route.days)>ref.deadline)return null;
      if(TM.LocalCampaign?.issue(g,f,a,{...ref,kind:mission},route))return null;
      const depot=coveredDepot(g,f,a);
      if(depot&&depot.days<Math.ceil(route.days)+(ref.campaign?.reserve||1))return null;
      if(foodProblem(a,route,mission))return null;
    }
    return op;
  }
  function review(g,row){
    const t=row.track,a=TM.PoliticalActions.resolve('army',{id:t.armyId},g),org=TM.PoliticalActions.resolve('organization',{id:row.orgId},g);
    if(!armyOK(a)||!org||!belongs(g,a,org))return {status:'failed',reason:'部队已经撤销或改隶'};
    const order=list(g.commandOrders).find(o=>o&&o.armyId===a.id&&o.sourceActionId===row.actionId);
    if(order&&/^(refused|superseded)$/.test(order.status))return {status:'failed',reason:'调令未获奉行'};
    if(order&&/^(pending|delayed)$/.test(order.status)){
      if(order.basis!==TM.CommandAuthority.basis(a))return {status:'failed',reason:'掌兵或驻地已变'};
      return {status:'waiting'};
    }
    const active=TM.ArmyMarch.activeOrder(a,g);
    const proof=order?.status==='executed'?order.lastResponseActionId:row.actionId;
    if(a._arrivalSourceActionId===proof&&proof&&regionOf(g,a)===t.destinationId){
      if(row.kind==='campaign'&&t.campaign&&TM.LocalCampaign){
        row.arrivalProof=proof;
        return TM.LocalCampaign.arrived(g,org,a,row);
      }
      return {status:'completed',reason:'部队已按原令抵达'};
    }
    if(proof&&a._localMarchStop?.sourceActionId===proof)return {status:'failed',reason:a._localMarchStop.reason};
    if(!active||active.sourceActionId!==proof||String(active.toRegionId)!==t.destinationId)return {status:'failed',reason:'军令已变或中止'};
    // 只使用本军自身的已结战果，不窥看对面兵数。一次不利后重新评估，重损时停止强攻。
    if(active.blocked&&row.kind==='campaign'&&a._battleResultBattleId&&a._battleResultBattleId!==t.priorBattle){
      const report=list(g.battleHistory).find(v=>v.battleId===a._battleResultBattleId&&v.structured&&
        v.turn>=row.turn&&list(v.affectedArmies).some(unit=>unit.armyId===a.id&&unit.loss>0));
      const lost=Number(t.departedWith)-Number(a.soldiers);
      if(report&&(lost>=t.departedWith*.09||lost>0&&finite(a.morale,70)<45)){
        const reason='本军伤亡已重，停止强攻，就地整队';
        if(TM.ArmyMarch.reviewLocalRoute(g,a,row,proof,{stop:reason})){
          row.heavyLoss=true;
          return {status:'failed',reason};
        }
      }
    }
    if(active.blocked||row.kind==='campaign'){
      const day=AI.today(g),map=g.mapData||g.map,location=TM.MapRouteDays.resolveRegion(map,t.destinationId);
      const target=location.status==='resolved'&&location.region;
      const stillHostile=target&&list(g.facs).some(x=>x&&matches(x,ownerOf(target))&&conflict(g,org,x));
      let stop='';
      if(!target||row.kind==='campaign'&&!stillHostile&&!matches(org,ownerOf(target)))stop='战况已变，原进军依据失效';
      if(active.blocked&&!stop){
        const avoided=list(active.avoidedRegions).concat(String(active.blocked.regionId));
        const p=avoided.length<=2&&String(active.blocked.regionId)!==t.destinationId?
          TM.ArmyMarch.plan(a,t.destination,g,{avoidRegionIds:avoided,fresh:true}):null;
        if(p?.ok&&!foodProblem(a,p)&&(t.deadline==null||day+Math.ceil(p.days)<=t.deadline)&&
            p.route.path.slice(1,-1).every(id=>{
              const r=TM.MapRouteDays.resolveRegion(map,id);
              return r.status==='resolved'&&matches(org,ownerOf(r.region));
            })&&TM.ArmyMarch.reviewLocalRoute(g,a,row,proof,{plan:p})){
          return {status:'started',reason:'前路受阻，依原令改道'};
        }
        if(t.deadline!=null&&day>=t.deadline||day-finite(active.blocked.sinceDay,day)>=3||day>=row.untilDay)
          stop='沿途受阻且无可用迂回路线';
      }
      if(stop&&TM.ArmyMarch.reviewLocalRoute(g,a,row,proof,{stop}))return {status:'failed',reason:stop};
    }
    return {status:'started',reason:active.blocked?'途中遇阻，尚未到达':'已按原令启行'};
  }
  TM.LocalArmyAI=Object.freeze({collect,prepare,review,mapIndex,coveredDepot,marchIssue,wars,conflict,pressure,foodProblem,supplies,noteBorder});
  TM.ArmyMarch?.registerDirectiveReview?.(marchIssue);
})(typeof window==='undefined'?globalThis:window);
