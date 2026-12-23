#!/usr/bin/env node
'use strict';
// 兵力账是权威值。编制给兵种比例，混编再分兵器，两次分配都不能创造或丢掉人。
const assert = require('node:assert/strict');
const units = require('../tm-army-units.js');
const sum = rows => rows.reduce((s, r) => s + r.men, 0);
let count = 0;
function check(army, total) {
  const before = JSON.stringify([army.composition, army.soldiers, army.strength, army.size]);
  const result = units.ensureArmyUnits(army);
  assert.equal(sum(result), total);
  assert(result.every(t => Number.isSafeInteger(t.men) && t.men > 0));
  assert.equal(new Set(result.map(t => t.id)).size, result.length);
  assert.equal(JSON.stringify([army.composition, army.soldiers, army.strength, army.size]), before);
  assert.equal(result, units.ensureArmyUnits(army));
  assert.deepEqual(result, units.deriveArmyUnits(army));
  count++;
  return result;
}
const kinds = ['刀弓弩长矛', '弩手', '步骑', '轻兵', '骑兵'];
const sizes = [...Array.from({length:70}, (_,i)=>i), 299, 1000, 1039, 1047, 2000, 2380, 9623, 10103, 38000];
for (let n=1; n<=8; ++n) {
  for (const total of sizes) for (const step of [0,1,3]) {
    const composition = Array.from({length:n}, (_,j)=>({type:kinds[j%5], count:1+step*j}));
    check({id:'army', soldiers:total, composition}, total);
  }
}
const mixed = [{type:'刀弓弩长矛',count:1},{type:'弩手',count:1},{type:'骑兵',count:1}];
const single = check({soldiers:1, composition:mixed}, 1);
assert.equal(single[0].番号, mixed[0].type);
const s = {strength:88,size:77,composition:mixed};
check(s,88);
s.soldiers=0;
check(s,0);
s.soldiers=1;
check(s,1);
s.soldiers=17;
check(s,17);
check({soldiers:11,composition:[{count:0}]},11);
check({soldiers:10,composition:[null,{count:0}]},10);
check({soldiers:'43'},43);
check({soldiers:0,size:85},0);
check({composition:mixed},3);
check({size:34},34);
const old = {soldiers:3,quality:'普通',composition:[{type:'步',count:1},{type:'骑',count:1}],
  units:[{men:4}],_unitsSig:'步:1|骑:1#3@普通^0'};
check(old,3);
assert.equal(sum(old.units.filter(t => t.番号==='步')),2);
console.log('PASS army-units-conservation · '+count+' cases');
