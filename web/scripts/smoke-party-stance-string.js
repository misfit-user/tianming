#!/usr/bin/env node
// smoke-party-stance-string.js - 党派 policyStance 写成一句话（晚唐剧本 8/8）时，廷议不再抛错。
//
// 老写法把它当数组：生成发言提示时 .slice().join 抛错。起议站班原来拿党的主张去对题目的字定附驳，
// 2026-12-31 起不对字，只照单子写明的和党际关系。

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function fakeEl() {
  return {
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: { cssText: '' },
    appendChild(c) { return c; },
    removeChild(c) { return c; },
    insertBefore(c) { return c; },
    setAttribute() {},
    getAttribute() { return null; },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return fakeEl(); },
    querySelectorAll() { return []; },
    children: [],
    childNodes: [],
    firstChild: null,
    parentNode: null,
    innerHTML: '',
    textContent: '',
    value: '',
    dataset: {},
    remove() {}
  };
}

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error('[assert] ' + msg);
  passed++;
}

const SENTENCE = '主张藩镇自守，反对中央削藩，与神策军素有龃龉';
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  Math, Date, JSON, RegExp, Error, Promise,
  Array, Object, String, Number, Boolean,
  parseInt, parseFloat, isNaN, isFinite,
  document: {
    getElementById: () => fakeEl(),
    querySelector: () => fakeEl(),
    querySelectorAll: () => [],
    addEventListener() {},
    createElement: () => fakeEl(),
    body: fakeEl(),
    head: fakeEl(),
    readyState: 'complete'
  },
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  navigator: { userAgent: 'node' },
  performance: { now: () => Date.now() },
  fetch: () => Promise.reject(new Error('no fetch')),
  alert() {}, confirm: () => true, prompt: () => null,
  HTMLElement: function () {}, Event: function () {}, requestAnimationFrame: (cb) => setTimeout(cb, 16),
  _ty2_enterDecide() {},
  escHtml: (v) => String(v == null ? '' : v),
  addCYBubble() {}, addEB() {}, toast() {}, closeChaoyi() {}, showLoading() {}, hideLoading() {},
  GM: {
    parties: [
      { name: '句子党', policyStance: SENTENCE },
      { name: '数组党', policyStance: ['开海禁', '反加派'] },
      { name: '无纲党' },
      { name: '空串党', policyStance: '' }
    ]
  }
};
sandbox.window = sandbox;
sandbox.global = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

function load(file) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, { filename: file });
}

load('tm-engine-constants.js');
load('tm-class-engine.js');
load('tm-party-goals.js');
load('tm-tinyi-v3-persona.js');
load('tm-tinyi-v3.js');
load('tm-tinyi-v3-edict-personnel.js');
load('tm-tinyi-v3-parties.js');

// ---------- 起议站班：只照单子上写明的和党际关系，党的主张里写什么字都不去对题目 ----------
const sideOf = sandbox._ty3_partySideOnTopic;
assert(sideOf('句子党', { topic: '议' + SENTENCE }) === 'neutral', '题目里出现一党的主张，不当成附议');
assert(sideOf('数组党', { topic: '议开海禁之事', opposingParties: ['数组党'] }) === 'oppose', '单子上写明反对的，算驳');
assert(sideOf('数组党', { topic: '议加派辽饷', supportingParties: ['数组党'] }) === 'support', '单子上写明附议的，算附');
assert(sideOf('无纲党', { proposerParty: '无纲党' }) === 'support', '主奏者本党算附');
assert(sideOf('空串党', null) === 'neutral', '没有单子的不预判');

// ---------- 生成发言提示：内核那一句单独取出来按真字节跑（整段函数要起一局才进得去） ----------
const src = fs.readFileSync(path.join(ROOT, 'tm-chaoyi-tinyi.js'), 'utf8');
const m = src.match(/var _ps = [^\n]*_partyObj\.policyStance[^\n]*;/);
assert(m, 'tm-chaoyi-tinyi.js 里找不到取党派立场的那一句');
const psOf = (party) => vm.runInNewContext(`${m[0]} _ps;`, { _partyObj: party, Array, String });
assert(psOf({ policyStance: SENTENCE }) === SENTENCE, '发言提示：一句话原样读');
assert(psOf({ policyStance: ['甲', '乙'] }) === '甲·乙', '发言提示：数组照旧连写');
assert(psOf({ policyStance: ['一', '二', '三', '四', '五', '六'] }) === '一·二·三·四·五', '发言提示：数组照旧取前五');
assert(psOf({}) === '', '发言提示：没写立场为空');

console.log(`[smoke-party-stance-string] PASS ${passed} assertions`);
