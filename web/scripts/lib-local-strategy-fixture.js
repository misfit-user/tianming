'use strict';
const {politicalFixture}=require('./lib-political-action-fixture');
function strategyFixture(options={}){
  const c=politicalFixture();
  c.P.ai={};c.P.time={daysPerTurn:1};c._getDaysPerTurn=c.getTurnDays=()=>c.P.time.daysPerTurn;
  c.P.conf={difficulty:'普通',localStrategyEnabled:true,marchSystemEnabled:true};
  c.apiAttempts=[];
  for(const name of ['fetch','callAI','callAIStream','callAISmart','callAIWithTools','callAIMessages','callAIStreamMessages']){
    c[name]=()=>{c.apiAttempts.push(name);throw Error('no external or local model requests');};
  }
  c.GM.turn=1;c.GM._tmTravelTestHarness=true;
  c.fa.officeTree[0].positions[0].powers.militaryCommand=true;
  c.fa.officeTree[0].positions[0].powers.govern=true;
  const region=(id,name,owner,lon,edges,extra={})=>({id,name,owner,currentOwner:owner,geographicCenter:[100+lon,30],center:[lon*10,0],
    routeEdges:edges,neighbors:edges.map(e=>e.to),aliases:[],...extra});
  const edge=(to,km)=>({to,km});
  c.GM.mapData={regions:[
    region('fort','关城','fa',0,[edge('gate',68)],{underSiege:true,borderRisk:85,defenseDays:3}),
    region('gate','边镇','fa',1,[edge('fort',68),edge('rear',34)]),
    region('rear','后营','fa',2,[edge('gate',34)],{supplyDepot:true}),
    region('island','孤岛','fa',4,[]),
    region('neighbor','邻城','fb',-1,[])
  ],locationAliases:[],locationAreas:[]};
  c.force=(id,name,location,type,soldiers,extra={})=>({id,name,faction:'甲国',factionId:'fa',soldiers,morale:78,loyalty:70,
    commanderId:'l',commander:'联络人',supply:80,location,garrison:location,composition:[{type,count:soldiers}],...extra});
  c.GM.armies=[c.force('horse','轻骑','边镇','骑兵',3000,{supplyDays:5}),
    c.force('foot','步军','边镇','步兵',9000,{supplyDays:8}),c.force('lost','孤军','孤岛','步兵',25000)];
  ['tm-sim-time.js','tm-map-route-days.js','tm-map-locations.js','tm-command-authority.js','tm-army-march.js',
    'tm-military.js','tm-faction-goal-stack.js','tm-local-strategy.js','tm-local-army-ai.js','tm-local-campaign.js','tm-field-reports.js','tm-field-council.js'].concat(options.modules||[]).forEach(c.load);
  for(const a of c.GM.armies)c.TMMapLocations.sync(a,'army',c.GM);
  c.army=id=>c.GM.armies.find(a=>a.id===id);
  c.region=id=>c.GM.mapData.regions.find(r=>r.id===id);
  c.tick=()=>c.TM.LocalStrategy.tick(c.GM);
  c.plan=()=>c.TM.LocalStrategy.preview(c.GM);
  c.advance=()=>{
    const g=c.GM;g.turn++;c.TM.ArmyMarch.advance(g,1);c.TM.NPC.ActionLedger.advance(g);
    c.TM.PoliticalActions.flush();c.TM.FactionDiplomacy.advance();
  };
  return c;
}
module.exports={strategyFixture};
