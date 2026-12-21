#!/usr/bin/env node
'use strict';
// Exercise the actual registered military settlement using stratified draws.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const steps = new Map();
let u, calls = 0;
const changes = [];
const env = {
  GM: { armies: [] },
  SettlementPipeline: { register(id, label, run) { steps.set(id, run); } },
  random() { calls++; return u; },
  recordChange(...args) { changes.push(args); }
};
env.window = env;
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../tm-feudal-warfare.js'), 'utf8'), env);
const military = steps.get('military');
assert.equal(typeof military, 'function');

const unit = () => ({ name: '守军', morale: 50, training: 50, loyalty: 50 });
function settle(army, ratio, draw, draws = 3) {
  u = draw;
  calls = 0;
  changes.length = 0;
  env.GM.armies = [army];
  military({timeRatio: ratio});
  assert.equal(calls, draws, 'preserve the number of RNG calls for this state');
  return army;
}
function grid(days, count) {
  const net = [0, 0, 0];
  let gains = 0, losses = 0;
  for (let i = 0; i < count; i++) {
    const x = settle(unit(), days / 360, (i + 0.5) / count);
    const delta = [x.morale - 50, x.training - 50, x.loyalty - 50];
    assert(delta.every(Number.isInteger));
    assert(delta[1] >= 0 && delta[1] <= Math.ceil(2 * days / 360));
    assert(Math.abs(delta[0]) <= Math.ceil(3 * days / 360));
    assert(Math.abs(delta[2]) <= Math.ceil(2 * days / 360));
    if (delta[0] > 0) gains++;
    if (delta[0] < 0) losses++;
    for (let j = 0; j < net.length; j++) net[j] += delta[j];
  }
  assert.deepEqual(net, [0, count * days / 360, 0], days + 'd drift or lost training');
  assert(gains > 0 && gains === losses);
}
// Split each annual outcome into an integral number of time intervals.
grid(30, 1260);
grid(1, 37800);
grid(90, 420);
grid(360, 105);
grid(540, 210);

assert.deepEqual(settle(unit(), 0, 0.98), unit());
assert.deepEqual(settle(unit(), 1, 0), {...unit(), morale:47, loyalty:48});
assert.deepEqual(settle(unit(), 1, 1), {...unit(), morale:53, training:52, loyalty:52});
assert.deepEqual(settle({name:'乙', morale:99.8, training:99.5, loyalty:99}, 1, 0.99),
  {name:'乙', morale:100, training:100, loyalty:100});
assert.equal(changes.length, 3);
assert.deepEqual(settle({name:'乙', morale:100, training:100, loyalty:100}, 1, 0.99, 2),
  {name:'乙', morale:100, training:100, loyalty:100});
assert.equal(changes.length, 0, 'no fictitious changes at cap');
assert.deepEqual(settle({name:'乙', morale:0, loyalty:0}, 1, 0, 2), {name:'乙', morale:0, loyalty:0});
assert.equal(changes.length, 0);
const fractional = {name:'乙', morale:11.6, training:22, loyalty:9};
assert.equal(settle(fractional, 1 / 12, 0).morale, 10.6, 'keep earlier fractional morale');
const partial = {name:'乙', training:17};
settle(partial, 1, 0.9, 1);
assert.deepEqual(partial, {name:'乙', training:19});
for (const bad of [-1, Infinity, NaN]) assert.throws(() => military({timeRatio:bad}), /timeRatio/);
console.log('PASS military scaling across 1, 30, 90, 360, 540 days, boundary ledgers and RNG calls');
