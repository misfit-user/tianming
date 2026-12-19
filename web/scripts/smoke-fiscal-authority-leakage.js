#!/usr/bin/env node
'use strict';

// Real PhaseF2 and fiscal ledger, with only local synthetic account states.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),root=path.resolve(__dirname,'..');
const tag='皇威漏损',floor=-9e9,reported=[];
const box={console,GM:null,P:{},TM:{errors:{capture(e){reported.push(e.message);}}}};
box.window=box;box.globalThis=box;
vm.createContext(box);
for(const file of ['tm-fiscal-statements.js','tm-fiscal-engine.js','tm-event-bus.js'])
 vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),box,{filename:file});
const copy=x=>JSON.parse(JSON.stringify(x));
function configure(stock){
 const money={stock,thisTurnOut:40,sources:{},sinks:{'旧支出':40},deficit:12,deficitDetails:{existing:[{amount:12}]}};
 return box.GM={turn:2,huangwei:{index:55},corruption:{trueIndex:60,overall:60},
   guoku:{money:stock,balance:stock,annualIncome:96000,grain:21,cloth:7,ledgers:{money,
     grain:{stock:62},cloth:{stock:9}}},
   neitang:{money:111}};
}
const phase=()=>box.PhaseF2.tick({turn:box.GM.turn,monthRatio:1});
const details=G=>Object.values(G.guoku.ledgers.money.sinkDetails||{}).flat();
{
 const G=configure(43);
 phase();
 const g=G.guoku,m=g.ledgers.money,loss=120;
 assert.equal(G._leakageState.loss,loss);
 assert.deepEqual([g.money,g.balance,m.stock],Array(3).fill(43-loss));
 assert.equal(m.thisTurnOut,40+loss);assert.deepEqual(m.sinks,{'旧支出':40,[tag]:120});
 assert.equal(m.deficit,12);assert.deepEqual(m.deficitDetails,{existing:[{amount:12}]});
 assert.deepEqual(copy(details(G)),[{id:'authority-leakage',name:tag,amount:120}]);
 assert.deepEqual([g.grain,g.cloth,g.ledgers.grain.stock,g.ledgers.cloth.stock,G.neitang.money],[21,7,62,9,111]);
 const unchanged=copy(G.guoku);
 box.GM=copy(G);phase();
 assert.deepEqual(copy(box.GM.guoku),unchanged,'same period does not book again after deserializing');
 box.GM.turn++;phase();
 assert.equal(box.GM.guoku.ledgers.money.sinks[tag],240,'next real period can book its own loss');
}
{
 const G=configure(floor+2),g=G.guoku,m=g.ledgers.money;
 phase();
 assert.deepEqual([g.money,g.balance,m.stock],Array(3).fill(floor));
 assert.equal(g._leakageThisTurn,120);
 assert.deepEqual(copy(g._authorityLeakageReceipt),{turn:2,assessed:120,posted:2});
 assert.equal(m.thisTurnOut,42);assert.equal(m.sinks[tag],2);assert.equal(details(G)[0].amount,2);
 box.GM.turn++;phase();
 assert.deepEqual(copy(g._authorityLeakageReceipt),{turn:3,assessed:120,posted:0});
 assert.equal(m.thisTurnOut,42);assert.equal(details(G)[0].amount,2,'no new treasury credit, charge or debt beyond old floor');
}
{
 const G=configure(1000),g=G.guoku;
 g.money-=77;g._leakageThisTurn=91;G._leakageState={phase:'normal',loss:91};
 const before=copy(g.ledgers);
 phase();
 assert.equal(g.money,803);assert.equal(g.balance,1000);
 assert.deepEqual(copy(g.ledgers),before);assert(!g._authorityLeakageReceipt);
 delete g.ledgers;box.GM.turn++;phase();
 assert.equal(g.money,683);assert.equal(g.balance,1000);assert(!g.ledgers,'scalar-only old game does not acquire a fabricated book');
}
{
 const G=configure(500),before=copy(G.guoku),record=box.FiscalStatement.recordFlow;
 box.FiscalStatement.recordFlow=function(){throw Error('fixed audit detail write failed');};
 phase();box.FiscalStatement.recordFlow=record;
 assert.deepEqual(copy(G.guoku),before,'no half-posted treasury entry when detail writing fails');
 assert.deepEqual(reported,['fixed audit detail write failed']);
 phase();assert.equal(G.guoku.money,380);assert.equal(details(G).length,1);
}
console.log('PASS actual authority leakage preserves legacy floor, named flow, exact repeat, incompatible records and rollback');
