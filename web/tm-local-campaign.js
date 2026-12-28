// 战役判断只用公开地势、实际送到本方的边报与本军自身的行军资料。
// 战果、围城、易主都仍由原来的战场和世界结算办理。
(function(root){
  'use strict';
  const TM=root.TM=root.TM||{},S=TM.LocalStrategy;
  const {finite,list,cmp,key,known,clamp}=S;
  const matches=(f,id)=>id!=null&&(f?.id===id||f?.name===id);
  const owner=r=>r?.currentOwner||r?.owner||r?.factionId;
  const get=(g,id)=>TM.MapRouteDays.resolveRegion(g.mapData||g.map,id);
  const num=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
  function publicFort(land){
    if(!known(land)||land.fortHidden||land.worksHidden||land.fortVisibility==='private'||land.fortVisibility==='secret')return 0;
    return Math.floor(clamp(Math.max(finite(land.fortLevel),finite(land.passLevel)),0,5));
  }
  function strength(g,a){
    const calc=TM.__militaryParts?.calculateArmyStrength;
    // 同等训练的常备军折为基准，不向战斗引擎传入对手的真实部队或暗藏属性。
    if(calc){
      const ordinary=calc({soldiers:1000,morale:70,training:50,supply:80});
      const self=calc(a);
      if(ordinary>0&&num(self))return Math.max(0,self/ordinary*1000);
    }
    return finite(a.soldiers)*clamp((finite(a.morale,70)+30)/100,.6,1.25);
  }
  function objective(g,f,t,area){
    const enemy=list(g.facs).find(x=>known(x)&&matches(x,owner(t)));
    const knownArea=area&&known(area)&&area.name===t.name&&(!owner(area)||matches(enemy,owner(area)));
    const fort=Math.max(publicFort(t),knownArea&&!t.fortHidden&&!t.worksHidden&&!['secret','private'].includes(t.fortVisibility)?publicFort(area):0);
    const def=root.BattleEngine?._getConfig?.().fortLevelBonus;
    const multiplier=clamp(def?.[fort]??[1,1.3,1.6,2,2.5,3][fort],1,8);
    const report=TM.FieldReports?.estimate(g,f,t);
    const posted=num(t.publicGarrison)&&!t.garrisonHidden?t.publicGarrison:null;
    // 册中驻军与哨探看见的兵可能重叠。单份小数不抹掉已公布的守额，也不把两数相加。
    const defenders=posted==null?report?.estimate??null:report?.source==='checked'&&report.estimate!=null?report.estimate:Math.max(posted,report?.estimate||0);
    const exits=new Set(list(t.routeEdges).filter(e=>e&&e.available!==false).map(e=>e.to||e.target||e.id).filter(Boolean));
    const junction=Math.min(4,Math.max(0,(exits.size||list(t.neighbors).length)-2));
    const capital=enemy&&[t.name,t.id].includes(enemy.capital);
    const depot=t.supplyDepot===true&&!t.depotHidden;
    const worth=(capital?15:0)+(depot?12:0)+junction*2;
    const aim=depot?'压迫粮道':capital?'进抵敌方治所':junction?'争夺交通要地':fort?'夺取关隘':'推进阵线';
    return {fort,multiplier,worth,aim,defenders,source:report?.source|| (posted==null?'unknown':'public'),
      age:report?.age??null,confidence:report?.confidence??(posted==null?0:1)};
  }
  function prioritize(g,f,fronts,index){
    return fronts.map(t=>({t,intel:objective(g,f,t,index.areas.get(t))}))
      .sort((a,b)=>b.intel.worth-b.intel.fort*6-(a.intel.worth-a.intel.fort*6)||cmp(a.t.id,b.t.id));
  }
  function returnPlan(g,f,a,from,to){
    const p=TM.ArmyMarch.plan(a,to.name,g,{fromRegionId:String(from.id)});
    if(!p?.ok||String(p.toRegionId)!==String(to.id)||!p.route.path.slice(1,-1).every(id=>{
      const r=get(g,id);
      return r.status==='resolved'&&known(r.region)&&(!owner(r.region)||matches(f,owner(r.region)));
    }))return null;
    return {days:Math.ceil(p.days),via:p.route.path.slice(0,12).map(String)};
  }
  function assess(g,f,a,source,t,area,p,info){
    if(!p?.ok)return null;
    const intel=info||objective(g,f,t,area),{fort,multiplier,worth,aim,defenders,confidence}=intel;
    const back=returnPlan(g,f,a,t,source),outDays=Math.ceil(p.days);
    const dwell=1+Math.ceil(fort*.6),reserve=(back?.days||0)+dwell;
    const food=TM.LocalArmyAI.supplies(a),required=outDays+reserve;
    const terrain=t.terrainType||t.terrain||'plains';
    const mods=root.BattleEngine?._getTerrainMod?.(terrain)||{};
    const terrainFactor=clamp(finite(mods.defenseMod,1)/Math.max(.1,finite(mods.attackMod,1)),.5,3);
    const estimate=defenders==null?null:Math.max(0,defenders)*multiplier*terrainFactor;
    const force=strength(g,a);
    const ratio=estimate==null?null:Math.round(100*force/Math.max(1,estimate))/100;
    const difficulty=(multiplier-1)*15+Math.min(12,fort*1350/Math.max(1,force)*6)+Math.max(0,terrainFactor-1)*9;
    let blocked='';
    if(!back)blocked='缺少可核实的退路';
    else if(food.days!=null&&food.days<required)blocked='随军粮不够往返并留营';
    else if(ratio!=null&&ratio<.78&&confidence>=.54)blocked='按已知守军和工事，强攻难以得手';
    else if(fort>=4&&ratio==null&&force<fort*1100)blocked='险关兵情未明，先查守备或另选进路';
    const odds=ratio==null?0:clamp((ratio-1)*15,-30,11)*confidence;
    // 余粮宽裕时，不为少走一日就把整场战役交给小股轻骑。
    const logistics=food.days==null?Math.max(0,(back?.days||0)-2):Math.max(0,required*1.5-food.days);
    const gain=worth+odds-difficulty-logistics;
    const risk=ratio==null?-(fort*3):Math.min(0,ratio-1)*27;
    return {...intel,blocked,gain,risk,ratio,required,reserve,dwell,returnDays:back?.days||null,aim};
  }
  function improve(o,ctx,f,a,source,t,index,bid,p,depot){
    const c=assess(ctx.g,f,a,source,t,index.areas.get(t),p,bid.intel);
    if(!c)return;
    o.campaign=c;
    if(!o.blocked)o.blocked=c.blocked|| (depot&&depot.days<c.required?'同仓兵粮不足以支持往返':'');
    o.gain+=c.gain;
    o.worst+=c.risk;
    o.likely+=Math.min(9,c.worth*.4);
    o.reason+='，'+c.aim+'，预留'+c.reserve+'日粮';
    o.goal=c.aim+'（'+t.name+'）';
    o.steps=['核发军令','核准出发','抵达并核实当地控制权','驻守或回撤'];
    o.facts=key(o.facts,c.fort,c.aim,c.defenders,c.required);
    o.track.campaign={aim:c.aim,fort:c.fort,reserve:c.reserve,dwell:c.dwell,returnDays:c.returnDays};
  }
  // 接令时再看工事和来报。没有实际到达前，出发时的判定不会替将来作保。
  function issue(g,f,a,ref,plan){
    if(ref.kind!=='campaign'||!ref.campaign)return '';
    const src=get(g,ref.originId),dest=get(g,ref.destinationId);
    if(!plan?.ok||src.status!=='resolved'||dest.status!=='resolved'||!known(src.region)||!known(dest.region))return '原进军路线已变';
    const check=assess(g,f,a,src.region,dest.region,TM.LocalArmyAI.mapIndex(g).areas.get(dest.region),plan);
    if(check?.blocked)return check.blocked;
    const days=TM.LocalArmyAI.supplies(a).days;
    if(days!=null&&days<Math.ceil(plan.days)+ref.campaign.reserve)return '途中须为退路留粮';
    return '';
  }
  function enRoute(g,f,a,ref,days){
    if(ref.kind!=='campaign'||!ref.campaign)return '';
    const available=TM.LocalArmyAI.supplies(a).days;
    if(available!=null&&available<days+ref.campaign.reserve)return '兵粮已不足以进退，停军整补';
    const dest=get(g,ref.destinationId);
    if(dest.status!=='resolved')return '目的地已无法核实';
    const origin=get(g,ref.originId);
    if(origin.status!=='resolved'||!matches(f,owner(origin.region))||!returnPlan(g,f,a,dest.region,origin.region))return '原退路已断，暂停进军';
    const x=objective(g,f,dest.region,TM.LocalArmyAI.mapIndex(g).areas.get(dest.region));
    if(x.defenders!=null&&x.confidence>=.54&&strength(g,a)<x.defenders*x.multiplier*.78)return '新到边报不利，暂停强攻';
    if(x.fort>ref.campaign.fort&&x.fort>=4&&strength(g,a)<x.fort*1100)return '沿途新报关防加固，暂停强攻';
    return '';
  }
  function arrived(g,f,a,row){
    const t=row.track,day=S.today(g),dest=get(g,t.destinationId);
    if(dest.status!=='resolved'||!known(dest.region))return {status:'failed',reason:'未能确认目的地归属'};
    if(matches(f,owner(dest.region)))return {status:'completed',reason:'本军抵达且已核实本方控制该地'};
    const enemy=TM.PoliticalActions.resolve('organization',{id:t.targetOrganizationId},g);
    const first=t.reachedDay??Math.min(day,Math.max(finite(row.day),finite(a._arrivedDay,day)));
    if(t.reachedDay==null){t.reachedDay=first;row.stage='in_field';}
    const atWar=enemy&&matches(enemy,owner(dest.region))&&TM.LocalArmyAI.conflict(g,f,enemy);
    const food=TM.LocalArmyAI.supplies(a);
    if(atWar&&day<first+t.campaign.dwell&&day+1<row.untilDay&&
       (food.days==null||food.days>t.campaign.returnDays+1)&&food.ratio>35&&finite(a.morale,70)>=44){
      return {status:'started',reason:'已抵城外，尚未取得控制，待核战况'};
    }
    row.withdrawal=true;
    return {status:'failed',reason:atWar?'驻留期满或补给告紧，未据其地，另请回撤':'原交战依据消失，请回本方驻地'};
  }
  function fallback(ctx,f,a,officer,source,index,out,dispatchDays){
    const {g,day}=ctx;
    const cause=ctx.recent.slice().reverse().find(r=>r.orgId===f.id&&r.kind==='campaign'&&r.withdrawal&&
      r.track?.armyId===a.id&&r.track.destinationId===String(source.id)&&day-r.day<=60);
    if(!cause||a.routed)return;
    if(!a._arrivalSourceActionId||a._arrivalSourceActionId!==cause.arrivalProof)return;
    const choices=[];
    const destinations=index.rows.filter(t=>matches(f,owner(t))&&(String(t.id)===cause.track.originId||
      list(source.neighbors).includes(t.id)||list(source.routeEdges).some(e=>e?.to===t.id))&&!t.underSiege);
    for(const target of destinations.sort((a,b)=>cmp(a.id,b.id)).slice(0,8)){
      const plan=returnPlan(g,f,a,source,target);
      if(plan&&!TM.LocalArmyAI.foodProblem(a,plan,'resupply'))choices.push({target,plan});
    }
    choices.sort((a,b)=>a.plan.days-b.plan.days||cmp(a.target.id,b.target.id));
    if(!choices.length)return;
    const {target,plan}=choices[0];
    ctx.add(out,f,officer,{kind:'withdraw',subject:String(target.id),facts:key(cause.actionId,a.id,source.id,target.id),
      gain:75,urgency:45,cost:plan.days,reason:a.name+'撤回'+target.name+'，整队候令',
      locks:[key('army',a.id),key('destination',f.id,target.id)],steps:['核发撤令','核准出发','核实回营'],goal:'撤至'+target.name,
      window:Math.max(45,plan.days+dispatchDays+8),track:{armyId:a.id,destination:target.name,destinationId:String(target.id),
        originId:String(source.id),targetOrganizationId:f.id,reserve:0,departedWith:a.soldiers,priorBattle:a._battleResultBattleId||''}});
  }
  TM.LocalCampaign=Object.freeze({publicFort,objective,prioritize,improve,assess,issue,enRoute,arrived,fallback});
})(typeof window==='undefined'?globalThis:window);
