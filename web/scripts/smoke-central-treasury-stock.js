'use strict';
const assert=require('node:assert/strict');
const {politicalFixture}=require('./lib-political-action-fixture');
const json=x=>JSON.parse(JSON.stringify(x));
const resources=['money','grain','cloth'];
const book=(stock,quota,used=0)=>Object.fromEntries(resources.map(k=>[k,{stock,available:stock,quota,used}]));
function setup(declared=true,quotaMoney=60){
  const c=politicalFixture(), G=c.GM, owner=G.facs[0], office=owner.officeTree[0].positions[0];
  G.playerInfo={factionId:'fa',factionName:'甲国'}; G.guoku={};
  G.scenario={guoku:{initialMoney:100,initialGrain:90,initialCloth:80,quotaMoney,quotaGrain:30,quotaCloth:20},playerInfo:{factionId:'fa',factionName:'甲国'}};
  G.neitang={ledgers:book(10,4)};
  G.adminHierarchy=[{id:'county',factionId:'fa',publicTreasury:book(20,4)}];
  owner.officeTree[0].publicTreasury=book(20,4);
  if(declared) G.scenario.publicTreasuryConfig={schema:'tm-public-treasury/2',accounts:[
    {id:'guoku',kind:'physical',scope:'central',factionId:'fa',source:{kind:'guoku'}},
    {id:'fa-central-alias',kind:'physical',scope:'central',factionId:'fa',source:{kind:'faction',id:'fa'}},
    {id:'fb-central',kind:'physical',scope:'central',factionId:'fb',source:{kind:'faction',id:'fb'}},
    {id:'neitang',kind:'physical',scope:'palace',factionId:'fa',source:{kind:'neitang'}},
    {id:'county',kind:'physical',scope:'regional',factionId:'fa',source:{kind:'region',id:'county'}},
    {id:'office',kind:'physical',scope:'central',factionId:'fa',source:{kind:'department',id:'da'}},
    {id:'pool',kind:'pool',scope:'central',factionId:'fa',members:['guoku']}
  ]};
  c.load('tm-fiscal-statements.js');
  c.load('tm-fiscal-engine.js');
  c.load('tm-guoku-engine.js');
  c.GuokuEngine.initFromDynasty('唐','peak',G.scenario);
  const F=c.TM.PublicTreasury;
  F.initialize({game:G,scenario:G.scenario}); F.beginPeriod({game:G,turn:G.turn});
  office.treasuryBinding={accountRef:'guoku',role:'custodian'};
  office.authorityScope={accountRefs:['neitang']};
  const action=(extra={})=>({actionId:'fund-1',actorId:'a',organizationId:'fa',actingPositionId:'pa',behaviorType:'office_duty',step:'transfer',fromAccount:'guoku',toAccount:'neitang',purpose:'库款转运',amounts:{money:50},...extra});
  const transfer=(extra={})=>c.NpcBehaviorRegistry.execute(c.a,action(extra));
  return {c,G,F,office,transfer,action};
}
{
  const {G,F,transfer}=setup();
  assert.equal(G.guoku.ledgers.money.quota,60);
  assert.equal(G.guoku.ledgers.money.used,undefined,'original init/period does not populate old used');
  const r=transfer();
  assert.equal(r.outcome,'completed',JSON.stringify(r));
  assert.equal(G.guoku.money,50);
  assert.equal(G.guoku.ledgers.money.used,undefined);
  assert.equal(G._publicTreasuryTransfers.length,1);
  assert.deepEqual(json(G._publicTreasuryTransfers[0].result.paid),{money:50,grain:0,cloth:0});
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).resources.money.quota,null);
}

for(const declared of [true,false]){
  // A real game action with three resources, all above their old scenario limits.
  const {G,F,office,transfer}=setup(declared,30);
  const scenario=JSON.stringify(G.scenario);
  const originalUsed=[undefined,4,0];
  G.guoku.ledgers.grain.used=4;
  G.guoku.ledgers.cloth.used=0;
  const amounts={money:50,grain:40,cloth:35};
  const r=transfer({amounts});
  assert.equal(r.outcome,'completed',JSON.stringify(r));
  assert.deepEqual(json(r.operationRefs),[{kind:'public_transfer',id:'fund-1:execute',dutyEvidence:null}]);
  assert.deepEqual(json(G._publicTreasuryTransfers[0].result.paid),amounts);
  assert.deepEqual(resources.map(k=>G.guoku[k]),[50,50,45]);
  assert.deepEqual(resources.map(k=>G.neitang[k]),[60,50,45]);
  assert.deepEqual(resources.map(k=>G.guoku.ledgers[k].quota),[30,30,20]);
  assert.deepEqual(resources.map(k=>G.guoku.ledgers[k].used),originalUsed);
  assert.equal(JSON.stringify(G.scenario),scenario);
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).factionId,'fa');
  for(const key of resources){
    const row=F.getAccountView({game:G,ref:'guoku'}).resources[key];
    assert.equal(row.quota,null); assert.equal(row.used,null);
  }
  const post=JSON.stringify(G);
  const duplicate=transfer({amounts});
  assert.equal(duplicate.duplicate,true,JSON.stringify(duplicate));
  assert.equal(JSON.stringify(G),post);
  // Reload the exact ordinary serialized ledger, then retry a matching and a
  // changed original transfer (the NPC action ledger has its own check above).
  const saved=json(G);
  const reloaded=F.transfer({game:saved,from:'guoku',to:'neitang',amounts,enforceQuota:true,transactionId:'fund-1:execute'});
  assert.equal(reloaded.duplicate,true,JSON.stringify(reloaded));
  assert.equal(F.transfer({game:saved,from:'guoku',to:'neitang',amounts:{money:45},enforceQuota:true,transactionId:'fund-1:execute'}).reason,'transaction-id-conflict');
  assert.equal(JSON.stringify(saved),post);
  office.treasuryBinding={accountRef:'guoku',role:'oversight'};
  assert.equal(transfer({actionId:'wrong-custody'}).reason,'account_scope_denied');
  assert.equal(G._publicTreasuryTransfers.length,1);
}

{
  const {c,G,F,transfer}=setup();
  let source=G.guoku.ledgers.money;
  source.available=40; source.used=9;
  const before=JSON.stringify(G);
  assert.equal(transfer({actionId:'only-available'}).reason,'insufficient_resources_or_quota');
  assert.equal(F.spend({game:G,ref:'guoku',amounts:{money:41},enforceQuota:true}).reason,'insufficient-resources:money');
  assert.equal(F.spend({game:G,ref:'guoku',amounts:{money:31,grain:91},enforceQuota:true}).reason,'insufficient-resources:grain');
  assert.equal(JSON.stringify(G.guoku),JSON.stringify(JSON.parse(before).guoku));
  source=G.guoku.ledgers.money;
  assert.equal(F.transfer({game:G,from:'guoku',to:'neitang',amounts:{money:31},enforceQuota:true,_faultInjector(){throw Error('later failure');}}).reason,'transaction-rolled-back');
  assert.equal(JSON.stringify(G.guoku),JSON.stringify(JSON.parse(before).guoku));
  assert.equal(source,G.guoku.ledgers.money,'rollback preserves the native ledger object');
  assert.equal(F.spend({game:G,ref:'guoku',amounts:{money:31},enforceQuota:true}).ok,true);
  assert.equal(source.stock,69); assert.equal(source.available,9); assert.equal(source.used,9);
  assert.equal(c.FiscalEngine.addToGuoku({money:8},'本期确实入账',G).ok,true);
  assert.equal(source.stock,77); assert.equal(source.available,17,'real income releases only the credited amount, not other reserved stock');
  assert.equal(F.spend({game:G,ref:'guoku',amounts:{money:18},enforceQuota:true}).reason,'insufficient-resources:money');
  source.available=10000;
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).resources.money.available,77,'availability cannot manufacture stock');
  assert.equal(F.spend({game:G,ref:'guoku',amounts:{money:78},enforceQuota:true}).reason,'insufficient-resources:money');
}

{
  const {G,F,transfer}=setup();
  // A scoped but ill-named office, local, inner and even a one-member
  // central pool retain ordinary quota checks. A pool is not a physical book.
  for(const ref of ['county','office','neitang','pool']){
    assert.notEqual(F.getAccountView({game:G,ref}).resources.money.quota,null,ref);
    assert.equal(F.spend({game:G,ref,amounts:{money:5},enforceQuota:true}).reason,'quota-unavailable:money',ref);
  }
  assert.equal(F.spend({game:G,ref:'county',amounts:{money:4},enforceQuota:true}).ok,true);
  assert.equal(G.adminHierarchy[0].publicTreasury.money.used,4);
  assert.equal(F.spend({game:G,ref:'office',amounts:{money:3},enforceQuota:true}).ok,true);
  assert.equal(G.facs[0].officeTree[0].publicTreasury.money.used,3);
  assert.equal(F.spend({game:G,ref:'neitang',amounts:{money:2},enforceQuota:true}).ok,true);
  assert.equal(G.neitang.ledgers.money.used,2);
  assert.equal(transfer({actionId:'wrong-destination',toAccount:'county',amounts:{money:3}}).reason,'destination_scope_denied');
  G.facs[0].officeTree[0].positions[0].treasuryBinding={accountRef:'pool',role:'custodian'};
  assert.equal(transfer({actionId:'pool-instead',fromAccount:'pool',amounts:{money:3}}).reason,'physical_accounts_required');
}

{
  const {G,F,c}=setup();
  const b=G.facs[1];
  b.treasury.ledgers=book(70,2);
  const bpost=b.officeTree[0].positions[0];
  bpost.treasuryBinding={accountRef:'fb-central',role:'custodian'};
  bpost.authorityScope={accountRefs:['guoku']};
  const action={actionId:'foreign-stock',actorId:'b',organizationId:'fb',actingPositionId:'pb',behaviorType:'office_duty',step:'transfer',fromAccount:'fb-central',toAccount:'guoku',purpose:'约定周转',amounts:{money:20}};
  assert.equal(c.NpcBehaviorRegistry.execute(c.b,action).outcome,'completed');
  assert.equal(b.treasury.money,50); assert.equal(G.guoku.money,120);
  assert.equal(b.treasury.ledgers.money.used,0);
  bpost.treasuryBinding={accountRef:'fa-central-alias',role:'custodian'};
  assert.equal(c.NpcBehaviorRegistry.execute(c.b,{...action,actionId:'other-government',fromAccount:'fa-central-alias',toAccount:'fb-central'}).reason,'represented_organization_does_not_own_source');
  const view=F.getAccountView({game:G,ref:'fa-central-alias'});
  assert.equal(view.resources.money.stock,120); assert.equal(view.resources.money.quota,null);
  assert.equal(F.transfer({game:G,from:'guoku',to:'fa-central-alias',amounts:{money:1},enforceQuota:true}).reason,'source-destination-overlap');
  // Same original account still belongs to A when the player changes.
  G.facs[0].treasury=G.guoku; G.guoku=G.facs[1].treasury; G.playerInfo={factionId:'fb'};
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).resources.money.stock,120);
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).resources.money.quota,null);
  assert.equal(F.getAccountView({game:G,ref:'fb-central'}).resources.money.stock,50);
}
{
  const {G,F}=setup();
  const accounts=G.publicTreasuryConfig.accounts;
  accounts.push({...accounts[0]});
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).resources.money.quota,60,'ambiguous definition receives no stock-only treatment');
  assert.equal(F.spend({game:G,ref:'guoku',amounts:{money:5},enforceQuota:true}).reason,'quota-unavailable:money');
  accounts.pop();
  accounts[0].source.id='fb';
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).resources.money.quota,60,'contradictory source receives no stock-only treatment');
  delete accounts[0].source.id;
  G.facs.push({id:'fa',name:'别号冲突'});
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).resources.money.quota,60,'ambiguous owner receives no stock-only treatment');
  G.facs.pop();
  G.facs[1].treasury=G.guoku;
  assert.equal(F.getAccountView({game:G,ref:'guoku'}).resources.money.quota,60,'same mutable stock assigned to multiple owners receives no stock-only treatment');
}
{
  const {c,G,transfer}=setup(true,2);
  ['tm-sim-time.js','tm-npc-daily-activities.js','tm-npc-local-ai.js'].forEach(c.load);
  G.documents=[{id:'doc-water',version:1,kind:'document',public:true,status:'confirmed',factStatus:'confirmed',organizationId:'fa',subjectId:'water-1',content:'已核水利原件'}];
  G.memorials=[{id:'matter-water',version:1,kind:'public_work',public:true,status:'open',organizationId:'fa',subjectId:'water-1',allowPublicTransfer:true,
    transferPolicy:{allowMoney:true,maxMoney:7,allowPartial:false},sourceRefs:[{kind:'document',id:'doc-water',version:1}]}];
  const basis={matterRef:{kind:'memorial',id:'matter-water',version:1},sourceRefs:[{kind:'document',id:'doc-water',version:1}],organizationId:'fa',subjectId:'water-1'};
  const options={dutyRequest:true,basis,allowPartial:false};
  const over=transfer({...options,actionId:'over-matter-cap',amounts:{money:8}});
  assert.equal(over.reason,'duty_amount_exceeds_remaining',JSON.stringify(over));
  const r=transfer({...options,actionId:'within-matter-cap',amounts:{money:7}});
  assert.equal(r.outcome,'completed',JSON.stringify(r));
  assert.equal(G.guoku.money,93);
  assert.equal(G._publicTreasuryTransfers.length,1);
  assert.equal(G._publicTreasuryTransfers[0].result.paid.money,7);
  assert.equal(G._publicTreasuryTransfers[0].dutyEvidence.matterRef.id,'matter-water');
}
console.log('PASS normalized/legacy central stock, raw scenario and old ledgers, native valid receipts, atomic/replay, allocation bounds, custody and distinct other quotas');
