#!/usr/bin/env node
'use strict';
// 原子写回按需写时复制（A1）行为冒烟：
//   ① 常规事务未碰 GM.mapData / P.scenarios 时，对这些大字段零 deepClone（提交与回滚皆如此）；
//   ② 只读访问 GM.mapData.regions[0].name 不触发深拷，提交后仍为原对象且零 Proxy 泄漏；
//   ③ 写入大字段（属性改写 / 数组 push / Date.setFullYear / Map.clear）时在写入前当场深拷并可无损回滚；
//   ④ 顶层 delete GM.map / P.map = { wrong: 1 } 回滚复原原对象且无需深拷；
//   ⑤ GM._listeners 回调在提交与回滚后都完好保留（不触发 DataCloneError）；
//   ⑥ 嵌套事务各自独立回滚，不串台。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { fixture } = require('./lib-npc-action-fixture');
const { functionSource } = require('./lib-perf-round1');

function makeWorld() {
  const c = fixture();
  const cloneTargets = [];
  c.structuredClone = function (v, o) {
    cloneTargets.push(v);
    return structuredClone(v, o);
  };
  vm.runInContext(
    functionSource(fs.readFileSync(path.join(__dirname, '..', 'tm-utils.js'), 'utf8'), 'deepClone'),
    c,
    { filename: 'tm-utils.js:deepClone' }
  );
  const map = {
    id: 'huge-map',
    regions: [{ id: 'r1', name: '应天', points: [[1, 2], [3, 4]] }],
    updatedAt: new Date('2026-10-21T00:00:00Z'),
    index: new Map([['r1', { owner: 'song' }]])
  };
  const scnMap = { id: 'scn-map', regions: [{ id: 'sr1', name: '汴京' }] };
  const listener = function onTick() { return 'alive'; };
  c.GM.mapData = map;
  c.GM.map = map;
  c.GM.marker = { value: 1 };
  c.GM._listeners = { tick: [listener] };
  c.P.scenarios = [{ id: 'sc-shaosong-1127', name: '绍宋', map: scnMap }];
  c.P.map = scnMap;
  c.P.characters = [{ id: 'c1', name: '赵构' }];
  return {
    c, map, scnMap, listener, cloneTargets,
    run: c.TM.AIChange.WriteGuards.runAtomicMutation,
    hasClonedHeavy() {
      return cloneTargets.some((t) => t && typeof t === 'object' && ('mapData' in t || 'scenarios' in t || 'characters' in t || t === map || t === scnMap));
    },
    clearClones() { cloneTargets.length = 0; }
  };
}

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('PASS ' + name); }

test('untouched heavy fields do zero deepClone on commit and rollback, preserving _listeners', () => {
  const w = makeWorld();
  w.clearClones();
  const r1 = w.run(() => { w.c.GM.marker.value = 2; return { ok: true }; });
  assert.equal(r1.ok, true);
  assert.equal(w.hasClonedHeavy(), false, 'commit without touching heavy fields must not clone mapData/scenarios');
  assert.equal(w.c.GM.mapData, w.map);
  assert.equal(w.c.P.map, w.scnMap);
  assert.equal(w.c.GM._listeners.tick[0], w.listener, '_listeners survives commit');

  w.clearClones();
  const r2 = w.run(() => { w.c.GM.marker.value = 99; return { ok: false, reason: 'reject' }; });
  assert.equal(r2.ok, false);
  assert.equal(r2.rolledBack, true);
  assert.equal(w.hasClonedHeavy(), false, 'rollback without touching heavy fields must not clone mapData/scenarios');
  assert.equal(w.c.GM.marker.value, 2);
  assert.equal(w.c.GM.mapData, w.map);
  assert.equal(w.c.GM._listeners.tick[0], w.listener, '_listeners survives rollback');
});

test('read-only access to GM.mapData and P.scenarios does zero deepClone and leaks no Proxy', () => {
  const w = makeWorld();
  w.clearClones();
  let seenName = '';
  let seenOwner = '';
  let seenScn = '';
  const r = w.run(() => {
    seenName = w.c.GM.mapData.regions[0].name;
    seenOwner = w.c.GM.mapData.index.get('r1').owner;
    seenScn = w.c.P.scenarios[0].name;
    assert.equal(w.c.GM.mapData.regions.indexOf(w.c.GM.mapData.regions[0]), 0);
    w.c.GM._lastRegionRef = w.c.GM.mapData.regions[0];
    return { ok: true };
  });
  assert.equal(r.ok, true);
  assert.equal(seenName, '应天');
  assert.equal(seenOwner, 'song');
  assert.equal(seenScn, '绍宋');
  assert.equal(w.hasClonedHeavy(), false, 'read-only access must not trigger heavy deepClone');
  assert.equal(w.c.GM.mapData, w.map);
  // 若未漏出 Proxy，structuredClone 可直接克隆 GM 的新增引用字段
  assert.equal(structuredClone(w.c.GM._lastRegionRef).name, '应天');
});

test('mutating GM.mapData triggers COW before write and rolls back cleanly without cloning unshared P', () => {
  const w = makeWorld();
  w.clearClones();
  const r = w.run(() => {
    w.c.GM.mapData.regions.push({ id: 'r2', name: '新增' });
    w.c.GM.mapData.updatedAt.setFullYear(1999);
    w.c.GM.mapData.index.clear();
    return { ok: false, reason: 'abort' };
  });
  assert.equal(r.ok, false);
  assert.equal(r.rolledBack, true);
  assert.equal(w.c.GM.mapData.regions.length, 1);
  assert.equal(w.c.GM.mapData.updatedAt.toISOString(), '2026-10-21T00:00:00.000Z');
  assert.equal(w.c.GM.mapData.index.get('r1').owner, 'song');
  // P 与 GM.mapData 不共享对象，P.scenarios 不应被连坐深拷
  assert.equal(w.cloneTargets.some((t) => t && typeof t === 'object' && 'scenarios' in t), false, 'unshared P must stay uncloned');
});

test('top-level delete/replace on lazy keys rolls back without cloning heavy values', () => {
  const w = makeWorld();
  w.clearClones();
  const r = w.run(() => {
    delete w.c.GM.map;
    w.c.P.map = { wrong: true };
    return { ok: false, reason: 'abort' };
  });
  assert.equal(r.ok, false);
  assert.equal(w.hasClonedHeavy(), false, 'top-level delete/replace rollback needs zero heavy clone');
  assert.equal(w.c.GM.map, w.map);
  assert.equal(w.c.P.map, w.scnMap);
});

test('nested runAtomicMutation isolates inner rollback from outer commit', () => {
  const w = makeWorld();
  const outer = w.run(() => {
    w.c.GM.marker.value = 10;
    const inner = w.run(() => {
      w.c.GM.mapData.regions[0].name = '内层脏写';
      return { ok: false, reason: 'inner-abort' };
    });
    assert.equal(inner.ok, false);
    assert.equal(w.c.GM.mapData.regions[0].name, '应天', 'inner rollback restores mapData');
    return { ok: true };
  });
  assert.equal(outer.ok, true);
  assert.equal(w.c.GM.marker.value, 10);
  assert.equal(w.c.GM.mapData.regions[0].name, '应天');
});

test('rollback preserves exact own-key insertion order and JSON.stringify identity', () => {
  const w = makeWorld();
  // 确认 mapData 处于键序中间（marker / _listeners 之后）
  const beforeKeys = Object.keys(w.c.GM);
  const beforeJson = JSON.stringify(w.c.GM);
  assert(beforeKeys.indexOf('mapData') > 0 && beforeKeys.indexOf('mapData') < beforeKeys.length - 1);

  const r1 = w.run(() => {
    w.c.GM.marker.value = 777;
    return { ok: false, reason: 'untouched-rollback' };
  });
  assert.equal(r1.rolledBack, true);
  assert.deepEqual(Object.keys(w.c.GM), beforeKeys, 'untouched lazy rollback keeps key order');
  assert.equal(JSON.stringify(w.c.GM), beforeJson, 'untouched lazy rollback keeps JSON.stringify byte-equal');

  const r2 = w.run(() => {
    w.c.GM.mapData.regions.push({ id: 'tmp', name: '临时' });
    w.c.GM.extraTransient = 1;
    return { ok: false, reason: 'mutated-rollback' };
  });
  assert.equal(r2.rolledBack, true);
  assert.deepEqual(Object.keys(w.c.GM), beforeKeys, 'mutated lazy rollback keeps key order');
  assert.equal(JSON.stringify(w.c.GM), beforeJson, 'mutated lazy rollback keeps JSON.stringify byte-equal');
});

console.log(JSON.stringify({ suite: 'ai-atomic-cow', passed }));
