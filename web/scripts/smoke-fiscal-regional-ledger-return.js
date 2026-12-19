'use strict';
// Regional currency compatibility across the shipped formal and legacy writers.
// Synthetic game data only; the native two-month route is checked by the opening smoke.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const c=vm.createContext({console,Date,JSON,Math,GM:null,P:{}});
c.window=c;
for(const file of ['tm-fiscal-statements.js','tm-fiscal-engine.js'])
 vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),c,{filename:file});
const F=c.FiscalEngine,plain=x=>JSON.parse(JSON.stringify(x));
const money={stock:1900,unit:'两',currency:'money',thisTurnIn:25,thisTurnOut:8,lastTurnIn:3,lastTurnOut:2,
 sources:{旧收:25},sinks:{旧出:8},history:[{turn:1,in:25,out:8,stock:1900}],sourceDetails:{旧收:[{name:'旧收',amount:25}]},
 available:1880};
const grain={stock:120,unit:'石',history:[{turn:1,in:40,out:3,stock:120}]};
const cloth={stock:12,unit:'匹',history:[]};
const fiscal={ledgers:{money:1789,grain:0,cloth:'2.75'},annualReport:{remitted:10},
 _centralLocalLegacyLedgers:{money,grain,cloth}};
const publicTreasury={money:{stock:410,available:375},grain:{stock:50,available:40},cloth:{stock:6,available:6}};
const oldTreasury=plain(publicTreasury);
const division={id:'zhou',name:'小州',fiscal,publicTreasury};
const G=c.GM={turn:2,guoku:{money:200,balance:200},adminHierarchy:{player:{divisions:[division]}},fiscal:{regions:{zhou:fiscal}}};

const draw=F.transferRegionToGuokuAtomic({gameRef:G,regionId:'zhou',amount:17,sourceTag:'旧账实扣'});
assert.equal(draw.ok,true,JSON.stringify(draw));assert.equal(draw.actual,17);
assert.equal(fiscal.ledgers.money,1772);assert.equal(G.guoku.ledgers.money.stock,217);
const oldDebit=plain(fiscal.ledgerAudit);
assert.equal(oldDebit.money.thisTurnOut,17);assert.equal(fiscal.annualReport.remitted,27);
F._ensureRegionFiscal(division);
assert.equal(G.fiscal.regions.zhou,division.fiscal,'the old and official views still reference the same one regional book');
assert.deepEqual([fiscal.ledgers.money.stock,fiscal.ledgers.grain.stock,fiscal.ledgers.cloth.stock],[1772,0,2.75]);
assert.equal(fiscal.ledgers.money.unit,'两');assert.equal(fiscal.ledgers.grain.unit,'石');assert.equal(fiscal.ledgers.cloth.unit,'匹');
assert.equal(fiscal.ledgers.money.thisTurnIn,25);assert.equal(fiscal.ledgers.money.thisTurnOut,8,'do not replay the separately recorded legacy debit');
assert.equal(fiscal.ledgers.money.lastTurnIn,3);assert.equal(fiscal.ledgers.money.lastTurnOut,2);
assert.deepEqual(plain(fiscal.ledgers.money.history),money.history);
assert.deepEqual(plain(fiscal.ledgers.money.sources),money.sources);
assert.deepEqual(plain(fiscal.ledgers.money.sourceDetails),money.sourceDetails);
assert.equal(fiscal.ledgers.money.available,undefined,'an old reserved/cash availability is not a current separate authority');
assert.notEqual(fiscal.ledgers.money.history,money.history);
assert.equal(money.stock,1900);assert.equal(grain.stock,120);assert.equal(cloth.stock,12);
assert.equal(division.publicTreasury,publicTreasury);
assert.deepEqual(publicTreasury,oldTreasury);
assert.deepEqual(plain(fiscal.ledgerAudit),oldDebit);
assert.equal(G.guoku.ledgers.money.stock,217,'converting shape not a second transfer');
const active=fiscal.ledgers.money;
F._ensureRegionFiscal(division);
assert.equal(fiscal.ledgers.money,active);
assert.equal(fiscal.ledgers.money.stock,1772);assert.equal(G.guoku.ledgers.money.stock,217);

for(const bad of [' ','unknown',Infinity,true,[]]){
 const invalid={id:'h',fiscal:{ledgers:{money:9,grain:bad,cloth:0}},publicTreasury};
 assert.throws(()=>F._ensureRegionFiscal(invalid),e=>e.code==='regional-fiscal-ledger-invalid');
 assert.equal(invalid.fiscal.ledgers.money,9,'invalid sibling resource does not convert this ledger partly');
 assert.equal(invalid.fiscal.ledgers.grain,bad);
 assert.deepEqual(publicTreasury,oldTreasury);
}
const plainLegacy={id:'plain',fiscal:{ledgers:{money:0,grain:-2.25,cloth:'0'}}};
F._ensureRegionFiscal(plainLegacy);
assert.deepEqual(['money','grain','cloth'].map(k=>plainLegacy.fiscal.ledgers[k].stock),[0,-2.25,0]);
assert.deepEqual(plain(plainLegacy.fiscal.ledgers.money.history),[]);
console.log('PASS original legacy deduction, exact three currency stocks, unchanged public treasury and no replay');
