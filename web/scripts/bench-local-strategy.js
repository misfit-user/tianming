#!/usr/bin/env node
'use strict';
// Deterministic paired scenarios. Only the map, crisis calendar and fixtures are synthetic.
// No second copy of planner, march, combat, appointment, treasury or treaty code lives here.
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {fixture}=require('./lib-npc-action-fixture');
const {strategyFixture}=require('./lib-local-strategy-fixture');
const u=fixture();
u.setTimeout=()=>0;
u.localStorage={getItem:()=>null,setItem(){}};
u.load('tm-utils.js');
function environment(seed,swap,options){
  const c=strategyFixture({modules:['tm-battle-contract.js','tm-local-civil-ai.js','tm-local-diplomacy-ai.js',
    'tm-central-local-engine.js','tm-party-class-actors.js','tm-endturn-apply.js']});
  c.createSubRng=u.createSubRng;c._rngState={seed};
  c.P.conf.localStrategyEnabled=options.enabled!==false;c.P.conf.difficulty=options.difficulty||'普通';
  c.P.supplySystem={enabled:false};c.getTimeRatio=()=>1/360;c.turnsForMonths=n=>30*n;
  const g=c.GM;g.sid='paired';g.armies=[];g.regions=[];g.activeWars=[{id:'border-war',attacker:'甲国',defender:'乙国',startTurn:1}];
  g.mapData={regions:[],locationAliases:[],locationAreas:[]};g.fiscal={regions:{}};
  for(let k=0;k<2;k++){
    const f=g.facs[k],short=k?'乙':'甲',other=k?'甲':'乙',richer=!!k===swap;
    f.capital=short+'府';f.treasury.money=richer?92000:60000;
    f.officeTree[0].positions[0].powers.militaryCommand=true;
    f.officeTree[0].positions[1].powers={treasurySpend:true};
    const appointee=c.actor('clerk'+k,short+'书吏',{faction:f.name,factionId:f.id,management:90,administration:78});
    c.actor('reserve'+k,short+'候补',{faction:f.name,factionId:f.id,management:40});
    const region=(name,i,edges)=>{
      const r={id:name,name,owner:f.id,currentOwner:f.id,center:[k*500+i*25,i*12+50],geographicCenter:[94+k+i*.2,35],
        routeEdges:edges.map(([to,km])=>({to,km})),neighbors:edges.map(e=>e[0]),aliases:[],borderRisk:15};
      g.mapData.regions.push(r);return r;
    };
    region(short+'府',1,[[short+'关',68],[short+'寨',51],[short+'营',17]]);
    region(short+'营',2,[[short+'府',17],[short+'关',51],[short+'寨',34]]);
    region(short+'关',3,[[short+'府',68],[short+'营',51],[other+'关',34]]);
    region(short+'寨',4,[[short+'府',51],[short+'营',34],[other+'寨',34]]);
    const town={id:'fund'+k,name:short+'州',disasterLevel:0,unrest:20,warThreat:0,educationLevel:35};
    g.regions.push(town);
    g.fiscal.regions[town.id]={ledgers:{money:richer?210000:135000,grain:6000,cloth:400},monthlyFixed:15000,
      governingOfficial:appointee.name,governingOfficialId:appointee.id};
    const add=(id,title,place,kind,strength)=>{
      const amount=Math.round(strength*(richer?1.2:1));
      g.armies.push(c.force(f.id+id,short+title,short+place,kind,amount,{
        factionId:f.id,faction:f.name,commander:short+'代表',commanderId:k?'b':'a',training:70,quality:'普通',
        loyalty:80,supply:85,morale:75,supplyDays:18}));
    };
    add('rider','轻骑','府','骑兵',4000);add('main','主力','府','步兵',9000);
    add('mobile','机动军','营','骑兵',3500);add('line','步军','营','步兵',6000);
    add('defender','关兵','关','步兵',2500);add('garrison','寨兵','寨','步兵',2800);
  }
  for(const a of g.armies)c.TMMapLocations.sync(a,'army',g);
  if(options.reverse){g.armies.reverse();g.facs.reverse();g.chars.reverse();}
  return c;
}
function sorted(rows){return rows.sort((a,b)=>String(a[0])<String(b[0])?-1:String(a[0])>String(b[0])?1:0);}
function pct(rows,p){return rows.slice().sort((a,b)=>a-b)[Math.max(0,Math.ceil(rows.length*p)-1)]||0;}
function run(seed,turns=240,swap=false,options={}){
  const c=environment(seed,swap,options),tm=c.TM,sys=tm.Endturn.AI.apply;
  const random=c.createSubRng(seed+'/events'),log=[],military=[],samples=[],decisions=[],actions=new Set(),fights=new Set(),engagements=[],checks=[];
  const totals={turns,echoes:0,late:0,dispatches:0,contacts:0,arrivals:0,stops:0,reversals:0,lawful:0,plans:0,
    completed:0,alerts:0,withSupport:0,covered:0,appointments:0,deals:0,emptyPosts:0,blocked:0,waiting:0,modelCalls:0,loss:0,
    initiallyShort:0,filledShortfall:0,stationedCovered:0,emptyGarrisons:0,shortfall:0,lowSupplyStarts:0};
  function homeGuard(g,town){
    const r=g.mapData.regions.find(x=>x.id===town);
    const present=g.armies.filter(a=>a.regionId===town&&a.factionId===r.owner&&!a.disbanded&&!a.destroyed&&a.soldiers>0);
    const posted=present.filter(a=>!a.destination&&a.state!=='marching'&&!a.routed);
    return {present,posted,count:present.reduce((n,a)=>n+a.soldiers,0),available:posted.reduce((n,a)=>n+a.soldiers,0)};
  }
  let money0=c.GM.regions.map(x=>c.GM.fiscal.regions[x.id].ledgers.money);
  const initial=c.GM.armies.reduce((s,a)=>s+a.soldiers,0),trails={},incidents=[];
  for(let d=1;d<=turns;d++){
    if(options.reloadEvery&&d>1&&(d-1)%options.reloadEvery===0)c.GM=JSON.parse(JSON.stringify(c.GM));
    const g=c.GM;g.turn=d;
    for(const side of ['甲','乙']){
      const crisis=d%16===1;
      if(crisis){
        const town=side+(random()<.5?'关':'寨'),z=g.mapData.regions.find(x=>x.id===town);
        z.underSiege=true;z.borderRisk=92;z.defenseDays=random()<.5?3:5;
        const base=homeGuard(g,town);
        const outcome={town,day:d,due:d+z.defenseDays,initial:base.present.map(a=>a.id),prior:base.available};
        incidents.push(outcome);totals.alerts++;
      }
      if(d%16===8)for(const r of g.mapData.regions.filter(x=>x.name.startsWith(side))){r.underSiege=false;r.borderRisk=12;delete r.defenseDays;}
    }
    // The same dated shocks are applied to both runs regardless of their previous choices.
    if(d%30===1){
      for(const town of g.regions){town.disasterLevel=random()*.9;town.unrest=Math.floor(15+random()*71);town.warThreat=random();}
      for(const f of g.facs)f._fiscalCrisis=d>55&&d<95;
      if(d===121&&!g.activeWars.length)g.activeWars.push({id:'second',attacker:'乙国',defender:'甲国',startTurn:d});
    }
    const t0=performance.now();
    tm.ArmyMarch.advance(g,1);sys.advancePoliticalLedger(true);sys.settlePoliticalLedger();
    const st=g._npcActionState?.localStrategy,turnRows=st?.recent.filter(r=>r.turn===d)||[];
    if(st){
      totals.plans+=st.lastChoice.length;
      const again=tm.LocalStrategy.tick(g);
      assert.equal(again.skipped,'already_evaluated');
      assert(st.recent.length<=120&&st.experience.length<=128);
      const chosen=st.lastChoice.filter(o=>o.chosen);
      for(const x of chosen)decisions.push([d,x.id]);
      for(const r of turnRows){
        if(r.outcome==='failed'){totals.stops++;continue;}
        if(r.outcome==='blocked'){totals.blocked++;continue;}
        if(r.outcome==='waiting')totals.waiting++;
        if(r.outcome==='completed'){totals.completed++;if(r.kind==='appoint')totals.appointments++;}
        if(r.outcome==='started')totals.dispatches++;
        if(r.actionId&&r.turn===d&&!r.track){
          if(actions.has(r.actionId))totals.echoes++;
          actions.add(r.actionId);totals.lawful++;
        }
      }
    }
    for(const a of g.armies){
      const trail=trails[a.id]??=[];
      if(a._arrivedTurn===d&&a._arrivalSourceActionId){
        totals.arrivals++;
        if(trail.length>1&&trail.at(-2)[1]===a.regionId&&d-trail.at(-1)[0]<=5)totals.reversals++;
        trail.push([d,a.regionId]);
      }
    }
    const marching=(g.marchOrders||[]).filter(o=>o.status==='marching');
    assert.equal(new Set(marching.map(o=>o.armyId)).size,marching.length,'one army cannot be on two marches');
    samples.push(performance.now()-t0);
    for(const o of marching.filter(v=>v.startTurn===d)){
      const a=g.armies.find(v=>v.id===o.armyId);
      if((a.supply??100)<25||(a.supplyRatio??1)<.25||a.supplyDays!=null&&a.supplyDays<o.totalDays+1)totals.lowSupplyStarts++;
    }
    for(const incident of incidents.filter(x=>x.due===d)){
      const current=homeGuard(g,incident.town);
      const held=current.present.some(a=>!incident.initial.includes(a.id)&&a._arrivedTurn>=incident.day);
      if(held)totals.withSupport++;else totals.late++;
      if(current.count>=5000)totals.covered++;
      if(current.available>=5000)totals.stationedCovered++;
      if(incident.prior<5000){
        totals.initiallyShort++;
        if(current.available>=5000)totals.filledShortfall++;
      }
      totals.shortfall+=Math.max(0,5000-current.available);
      checks.push([incident.town,incident.day,d,incident.prior,current.available,current.count,held]);
      if(current.available<5000&&options.miss)options.miss({incident,day:d,current,world:g,strategy:st});
    }
    for(const o of marching.filter(o=>o.blocked).sort((a,b)=>a.armyId.localeCompare(b.armyId))){
      const a=c.army(o.armyId),b=c.army(o.blocked.armyId);if(!a||!b||!a.soldiers||!b.soldiers)continue;
      // 同一天后走的一方可能已离开原阻截点。再以战果入口的接触条件为准。
      if(!tm.ArmyMarch.contact(a,b,g)?.touch||!tm.ArmyMarch.hostile(a,b,g))continue;
      const id=[d,...[a.id,b.id].sort()].join('-');if(fights.has(id))continue;
      fights.add(id);totals.contacts++;
      engagements.push([d,a.id,b.id,a.soldiers,b.soldiers]);
      const result=c.BattleEngine.resolve(a,b,{battleId:id,forceCompute:true,terrain:'plains',season:'春',fortLevel:1});
      const br=c.MilitarySystems.applyBattleResult({...result,casualties:{attacker:result.attackerLoss,defender:result.defenderLoss}},g);
      assert(br?.ok,JSON.stringify(br));totals.loss+=br.result.attackerLoss+br.result.defenderLoss;
    }
    if(d%30===1){
      const orders=c.CentralLocalEngine.generateLocalActions({turn:d,monthRatio:1});
      c.CentralLocalEngine.executeLocalActions(orders);
      if(options.enabled!==false)c.CentralLocalEngine.executeLocalActions(orders);
      for(let n=0;n<2;n++){
        const fiscal=g.fiscal.regions['fund'+n];
        assert(Math.abs(fiscal.ledgers.money+fiscal.annualReport.spentDiscretionary+fiscal.annualReport.skimmed-money0[n])<1e-4,'ledger must balance');
        if(options.enabled!==false)assert(fiscal.ledgers.money>=fiscal.monthlyFixed);
      }
    }
    for(const town of g.mapData.regions.filter(r=>r.id.endsWith('关')||r.id.endsWith('寨'))){
      const guard=homeGuard(g,town.id);
      if(!guard.present.length)totals.emptyPosts++;
      if(!guard.posted.length)totals.emptyGarrisons++;
    }
    if(d%10===1){
      const summary={turn:d,priorities:st?.priorities?.map(p=>[p.orgId,p.mode]),orders:marching.length,completed:totals.completed};
      log.push(summary);
    }
    assert.equal(g.armies.reduce((s,a)=>s+a.soldiers,0)+totals.loss,initial,'military sources must balance');
    assert.equal(g.armies.length,12);assert.equal(totals.echoes,0);
    if(d===turns){
      totals.deals=(g.treaties||[]).length;totals.modelCalls=c.apiAttempts.length;
      totals.localBytes=Buffer.byteLength(JSON.stringify(g._npcActionState?.localStrategy||{}));
      totals.finishedAlerts=totals.withSupport+totals.late;
      military.push(...sorted(g.armies.map(a=>[a.id,a.regionId,a.soldiers])));
    }
  }
  assert.equal(totals.modelCalls,0);
  return {seed,swap,enabled:options.enabled!==false,totals,log,decisions,military,engagements,checks,
    ms:{p50:+pct(samples,.5).toFixed(2),p95:+pct(samples,.95).toFixed(2),max:+Math.max(...samples).toFixed(2)}};
}
module.exports={run};
if(require.main===module){
  const turns=Number(process.argv[2]||240),seeds=Number(process.argv[3]||3),offset=Number(process.argv[4]||0),difficulty=process.argv[5]||'普通',results=[];
  for(let i=0;i<seeds;i++)for(const swap of [false,true]){
    const seed='local-'+(i+offset);
    const original=run(seed,turns,swap,{enabled:false,difficulty});
    const active=run(seed,turns,swap,{difficulty});
    const reloaded=run(seed,turns,swap,{difficulty,reloadEvery:17,reverse:true});
    for(const field of ['decisions','engagements','military','totals','checks'])assert.deepEqual(reloaded[field],active[field],field+' diverged under reload or roster permutation');
    for(const r of [original,active])results.push({seed,swap,enabled:r.enabled,totals:r.totals,ms:r.ms});
  }
  console.log(JSON.stringify({turns,seeds,offset,difficulty,results,replay:'identical'}));
}
