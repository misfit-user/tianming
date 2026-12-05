#!/usr/bin/env node
'use strict';
// 判后妃的玩家名单整份名册只取一回（2026-12-01 性能：_tmIsPlayerConsort 逐人现取名单要扫全体人物，
//   新前端开人物窗、寻人时逐人判一遍，几千人的名册就是几百万次）。真跑整份 tm-utils.js，守：
//   ① 给了 _tmPlayerConsortNames() 取的名单，与逐个现取判出来的一模一样（各种配偶写法、尊长名号、外邦、已殁、无关之人）；
//   ② filter/map 直接传本函数时第二参是下标，照旧现取名单、结果不变；
//   ③ 给了名单的那一串判断，一回也不再扫全体人物。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'tm-utils.js'), 'utf8');
let assertions = 0;
function check(value, message) {
  if (!value) throw new Error('[smoke-player-consort-names-once] ' + message);
  assertions++;
}

const store = {};
const ctx = {
  console: { log() {}, warn() {}, error() {}, info() {} },
  JSON, Object, Array, Math, Date, parseFloat, parseInt, isNaN, String, Number, Boolean, RegExp, Promise, Error, TypeError, Map, Set,
  encodeURIComponent, decodeURIComponent,
  setTimeout: () => 0, clearTimeout: () => {},
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  TM_SaveDB: { loadProject: () => new Promise(() => {}), saveProject: () => Promise.resolve() },
  P: { scenarios: [], ai: { key: '', url: '', model: '' }, conf: {}, playerInfo: { characterName: '赵构', name: '赵构', factionName: '宋' } },
  GM: { running: true, playerName: '赵构', chars: [] },
  document: { querySelector: () => null, createElement: () => ({ click: () => {} }), addEventListener: () => {} },
  navigator: { userAgent: 'node-smoke' }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(SRC, ctx, { filename: 'tm-utils.js' });
check(typeof ctx._tmPlayerConsortNames === 'function' && typeof ctx._tmIsPlayerConsort === 'function', '两个函数都在');

const chars = [
  { name: '赵构', isPlayer: true, faction: '宋' },
  { name: '邢秉懿', spouse: '赵 构', faction: '宋' },                        // 配偶名带空格，净名后相符
  { name: '潘贤妃', spouseOf: '赵构·', title: '贤妃' },
  { name: '吴氏', husband: '张俊', title: '夫人' },                          // 配偶是别人
  { name: '张婕妤', playerRelation: '后妃' },
  { name: '某贵妃', spouse: true, title: '贵妃', faction: '宋' },
  { name: '孟太后', spouse: true, title: '皇太后', faction: '宋' },           // 尊长名号不算今上后妃
  { name: '金国妃', spouse: true, title: '妃', faction: '金' },               // 外邦
  { name: '已殁妃', spouse: '赵构', alive: false },
  { name: '才人甲', _isConsort: true, title: '才人' },
  { name: '路人', title: '布衣' }
];
for (let i = 0; i < 1500; i++) chars.push({ name: '吏' + i, title: i % 7 ? '主簿' : '县丞', faction: i % 11 ? '宋' : '金', spouse: i % 13 ? undefined : '某氏' });
ctx.GM.chars = chars;

const names = ctx._tmPlayerConsortNames();
check(Array.isArray(names) && names.includes('赵构'), '名单里有玩家（已净名）');
const each = chars.map((c) => ctx._tmIsPlayerConsort(c));
const given = chars.map((c) => ctx._tmIsPlayerConsort(c, names));
check(each.every((v, i) => v === given[i]), '给名单与逐个现取，逐人结果一模一样');
check(each.slice(0, 11).join(',') === 'false,true,true,false,true,true,false,false,false,true,false', '样例各写法的判定照旧：' + each.slice(0, 11).join(','));
const viaFilter = chars.filter(ctx._tmIsPlayerConsort).map((c) => c.name);
check(viaFilter.join('|') === chars.filter((c, i) => each[i]).map((c) => c.name).join('|'), 'filter 直接传本函数（第二参为下标）结果不变');

let scans = 0;
const orig = ctx._tmPlayerNames;
ctx._tmPlayerNames = function () { scans++; return orig.apply(this, arguments); };
const names2 = ctx._tmPlayerConsortNames();
scans = 0;
chars.forEach((c) => ctx._tmIsPlayerConsort(c, names2));
check(scans === 0, '给了名单的那一串判断不再扫全体人物（扫了 ' + scans + ' 回）');
chars.slice(0, 50).forEach((c) => ctx._tmIsPlayerConsort(c));
check(scans === 50 - chars.slice(0, 50).filter((c) => !c || c.alive === false || c.dead).length, '不给名单仍逐个现取（旧调用法不变）');
ctx._tmPlayerNames = orig;
console.log(JSON.stringify({ suite: 'player-consort-names-once', assertions }));
