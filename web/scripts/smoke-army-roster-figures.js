#!/usr/bin/env node
'use strict';
// 军籍册详情必须用本次可见的总额，不能把旧编制权重当作现员，也不能从分队读出尚未点验的实额。
const assert = require('node:assert/strict');
const base = [{type:'步兵', count:18000}, {type:'骑兵', count:3000}, {type:'弩手·床弩', count:4000}];
const army = { id:'a', name:'前军', soldiers:974, composition:structuredClone(base) };
global.window = { GM:{turn:10,armies:[army],corruption:{trueIndex:90}}, P:{conf:{}} };
window.TMArmyUnits = require('../tm-army-units.js');
const view = require('../tm-reported-view.js');

async function run() {
  const armyUI = await import('../ui/adapter/army.js');
  const show = () => armyUI.detail(army.id);
  const balance = d => {
    assert.equal(d.composition.reduce((s,c)=>s+c.count,0),d.soldiers);
    assert.equal(d.units.flatMap(u=>u.sizes).reduce((s,n)=>s+n,0),d.soldiers);
    return d;
  };
  show();
  army.soldiers = 939;
  const detail = balance(show());
  assert.deepEqual(detail.composition.map(c=>c.count),[676,113,150]);
  assert.deepEqual(army.composition,base);
  assert.equal(detail.reported,false);
  const snapshot = JSON.stringify(army);
  window.P.conf.gameMode = 'strict_hist';
  const estimated = balance(show());
  assert(estimated.reported && estimated.soldiers > 939);
  assert.equal(JSON.stringify(army),snapshot);
  assert(armyUI.inspect(army.id).revealed);
  assert.deepEqual(balance(show()),detail);
  window.GM.turn += view.REVEAL_TTL;
  assert(balance(show()).reported);
  window.P.conf.reportedViewEnabled = false;
  army.soldiers = 0;
  assert.deepEqual(balance(show()).composition,[]);
  army.composition = [{type:'弓弩手',count:4},{type:'骑兵',count:2},{type:'弓弩手',count:1}];
  army.soldiers = 7007;
  const mixed = balance(show());
  assert.deepEqual(mixed.composition,[{type:'弓弩手',count:5005},{type:'骑兵',count:2002}]);
  assert(mixed.units.length >= 3);
  army.composition = [{type:'长枪兵',count:1}];
  army.soldiers = 2117;
  assert.deepEqual(balance(show()).units[0].sizes,[1000,1117]);
  // 可选引擎未就绪时，不能把旧缓存或旧额报成现员。
  delete window.TMArmyUnits;
  army.soldiers = 9;
  assert.deepEqual(show().units,[]);
  assert.deepEqual(show().composition,[]);
  console.log('PASS army roster · headcount, mixed units, inspection, expiry, stale cache');
}
run().catch(e=>{console.error(e);process.exitCode=1});
