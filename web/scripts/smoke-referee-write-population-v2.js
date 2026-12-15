#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{plain}=require('./lib-referee-stub'),{use,row}=require('./smoke-referee-write-population');
async function tang() {
 const B=require('./smoke-start-game-data-integrity'),fs=require('fs'),path=require('path'),sid='sc-tang840-840',c=B.loadGame(sid);
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  const src=JSON.parse(fs.readFileSync(path.join(__dirname,'../../scenarios/晚唐·开成五年（官方）.json'),'utf8'));
  const sc=c.findScenarioById(sid);sc.map=src.map||src.mapData;sc.mapData=src.mapData||src.map;
  c.doActualStart(sid);
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  const f=()=>c.HujiEngine.factionLeafGroups(c.GM).find(g=>g.isPlayer);
  const id=f().leaves[0].id,d=use(c);
  A.equal(f().leaves[0].name,'京兆府·长安');
  const cell=c.GM.mapData.regions.find(r=>r.id===id);
  A.equal(cell.adminBinding,id);
  for(const key of ['controller','occupiedBy','ownerKey','adminBinding']){
   const old=cell[key];cell[key]='外方';
   A.ok(c.TM.Referee.PopulationLoss.view(id).error,key);A.ok(c.TM.Referee.PostRoute.view(id).error,key);
   if(old===undefined)delete cell[key];else cell[key]=old;
  }
  const detail=g=>JSON.stringify([g.population.byCategory,g.population.byLegalStatus]);
  const oldClasses=detail(c.GM);
  A.ok(d.read(id),JSON.stringify(c.TM.Referee.PopulationLoss.view(id).error));
  const r=d.act({...row,region:id,side:f().factionId,mouths:1000});A.ok(r.ok,JSON.stringify(r));
  function verify(){
   const g=f(),l=g.leaves[0],t=g.branch.divisions[0],pd=l.populationDetail,p=c.GM.population;
   A.equal(detail(c.GM),oldClasses,'不按猜测改写身份与户等');
   A.equal(pd.mouths,1344359);A.equal(pd.registeredMouths,951563);A.equal(pd.taxableMouths,685623);
   A.equal(pd.hiddenCount,97074);A.equal(pd.fugitives,17477);
   for (const mirror of [t.populationDetail,t.population,p.byProvince[t.id],p.byLeafRegion[id],p.byRegion[id]]){
    for(const key of ['mouths','households','ding','registeredMouths','registeredHouseholds','registeredDing','taxableMouths',
      'taxableHouseholds','hidden','hiddenCount','fugitives','fledDing','hiddenDing','baselineExemptDing','exemptDing']){
     if(key in mirror) A.equal(mirror[key],pd[key],key);
    }
   }
   const sum=k=>g.leaves.reduce((v,l)=>v+l.populationDetail[k],0);
   for(const k of ['registeredMouths','registeredHouseholds','taxableMouths','taxableHouseholds','hiddenCount','fugitives']) A.equal(p.national[k],sum(k),k);
   A.equal(c.GM.hukou.registeredMouths,sum('registeredMouths'));
   A.equal(c.GM.hukou.estimatedHidden,sum('hiddenCount'));A.equal(c.GM.hukou.refugees,sum('fugitives'));
   A.equal(c.GM.hukou.effectiveTaxHouseholds,sum('taxableHouseholds'));
   A.equal(p.hiddenCount,sum('hiddenCount'));A.equal(p.fugitives,sum('fugitives'));
   A.equal(g.faction.population,sum('mouths'));A.ok(use(c).read(id),c.TM.Referee.PopulationLoss.view(id).error);
  }
  verify();const saved=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:saved},{source:'referee-population-tang-smoke'});verify();
  console.log('PASS 晚唐京兆府：实有、在籍、可征与隐逃的明细、省级分账和全国镜像，正式存读一致');
 }finally{B.stop();}
}
tang().then(()=>process.exit(0)).catch(e=>{console.error((e.stack||String(e)).slice(0,800));process.exit(1);});
