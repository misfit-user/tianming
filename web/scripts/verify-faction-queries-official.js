#!/usr/bin/env node
'use strict';
// 独立慢验收。复用正式入口 smoke 的脚本顺序、整包散列校验和天启补图；游戏不联网。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createHash } = require('node:crypto');
const file = path.join(__dirname, 'smoke-start-game-data-integrity.js');
const src = fs.readFileSync(file, 'utf8').replace(/^#![^\n]*\n/, '');
const end = src.indexOf('(async function main()');
assert.ok(end > 0);
const harness = new Function('require', 'process', '__dirname', '__filename', 'module', 'exports',
  src.slice(0, end) + '\nreturn {getBootScripts,helpers,attachTianqiMap,installNodeExtras};')(
  require, process, __dirname, file, {exports:{}}, {});
const cases = [
  ['绍宋', 'sc-jianyan1-1127-shaosong', 'fac_song', 4000000, 648, 6],
  ['天启', 'sc-tianqi7-1627', 'fac_mp9rsc3fd62j6', 850000, 184, 5],
  ['晚唐', 'sc-tang840-840', '唐朝廷', 2800000, 271, 271]
];
const cache = new Map();
async function run([name, sid, owner, funds, total, numbered]) {
  const w = harness.helpers.makeStubs().win;
  harness.installNodeExtras(w);
  const timers = new Map();
  let seq = 0;
  function later(fn, ms, ...args) {
    const id = ++seq;
    timers.set(id, setTimeout(() => { timers.delete(id); if (typeof fn === 'function') fn(...args); }, ms));
    return id;
  }
  Object.assign(w, { console:{ log(){},info(){},warn(){},debug(){},error(){} }, setTimeout:later,
    clearTimeout(id){ clearTimeout(timers.get(id)); timers.delete(id); }, setInterval(){}, clearInterval(){},
    requestAnimationFrame:fn => later(fn, 16), cancelAnimationFrame:id => w.clearTimeout(id),
    fetch(){ return Promise.reject(Error('不联网')); },
    tianming:{ autoSave:async () => ({ok:true}), writeTurnData:async () => ({ok:true}), saveGame:async () => ({ok:true}) } });
  const c = vm.createContext(w);
  try {
    console.log(name, '装载正式剧本');
    for (const src of harness.getBootScripts(sid)) {
      if (!cache.has(src)) cache.set(src, new vm.Script(fs.readFileSync(path.join(__dirname, '..', src), 'utf8'), {filename:src}));
      const el = w.document.createElement('script');
      el.src = new URL(src, w.location.href).href;
      w.document.currentScript = el;
      cache.get(src).runInContext(c);
      w.document.currentScript = null;
    }
    if (name === '天启') assert.ok(harness.attachTianqiMap(c));
    vm.runInContext(`
      showLoading = hideLoading = toast = generateMemorials = function(){};
      aiDeepReadScenario = aiPlanScenarioForInference = aiPlanFactionMatrix = aiPlanFirstTurnEvents = async function(){};
      if (typeof TM_SaveDB !== 'undefined' && TM_SaveDB) TM_SaveDB.save = async function(){ return true; };
      P.ai.key = ''; P.ai.model = ''; P.ai.url = '';
      doActualStart(${JSON.stringify(sid)});
    `, c);
    await new Promise(r => setTimeout(r, 300));
    const { FactionBooks:B, FactionOffices:O, Factions:F, OfficeHolderState:H, PoliticalActions:A } = c.TM;
    const g = c.GM;
    assert.ok(g.running && g.turn === 1 && g.sid === sid, '正式开局 ' + name);
    const hash = world => createHash('sha256').update(JSON.stringify(world)).digest('hex');
    const check = fn => {
      const before = hash(c.GM);
      fn(c.GM);
      assert.equal(hash(c.GM), before, '只读调用不得改动世界');
    };
    console.log(name, '开局', JSON.stringify({ player:B.playerFactionId(g), anchor:B.storageOwner(g),
      trees:O.trees(g).code, total:H.positions(g).length }));
    check(() => {
      assert.equal(B.playerFactionId(g), owner);
      assert.equal(F.observer(g).id, owner);
      assert.equal(B.storageOwner(g).faction, owner);
      assert.equal(B.stock(g, owner, 'guoku', 'money'), funds);
      const trees = O.trees(g).trees;
      const positions = trees.flatMap(s => s.positions);
      assert.equal(positions.length, total);
      assert.equal(positions.filter(p => p.positionId).length, numbered);
      let numeric = 0, missing = 0;
      for (const f of g.facs) {
        assert.equal(A.resolve('organization', { id:f.id }, g).id, f.id);
        const data = F.inspectLedgers(g, f.id);
        assert.equal(data.faction, f.id);
        assert.equal((data.offices.positions || []).length, H.positions(g,{ organizationId:f.id }).length, f.id);
        for (const [i, book] of [f.id === owner ? g.guoku : f.treasury, f.id === owner ? g.neitang : f.innerTreasury || f.privateTreasury].entries()) {
          const result = data.accounts[i];
          if (!book && typeof book !== 'number') { assert.equal(result.code, 'no-account'); if (!i) missing++; continue; }
          if (typeof book === 'number') { assert.equal(result.code, 'legacy-scalar'); assert.equal(result.legacyValue, book); numeric++; continue; }
          for (const r of ['money','grain','cloth']) {
            const expected = book.ledgers ? book.ledgers[r]?.stock : book[r];
            if (Number.isFinite(expected)) assert.equal(B.stock(g, f.id, result.target, r), expected, f.id + ':' + r);
          }
        }
      }
      if (name === '绍宋') assert.equal(numeric, 28);
      if (name === '天启') assert.equal(missing, 5);
      console.log(name, '对照', JSON.stringify({ factions:g.facs.length, numeric, missing, funds, total, numbered }));
    });
    assert.equal(A.migrate().ok, true);
    check(() => assert.equal(A.migrate().changed, false));
    check(() => {
      const ps = O.trees(g).trees.flatMap(t => t.positions);
      assert.equal(ps.filter(p => p.positionId).length, total);
      if (name === '晚唐') {
        assert.equal(B.stock(g, '唐·魏博镇', 'guoku', 'money'), 244529);
        assert.equal(B.account(g, '唐·魏博镇', 'province:京兆府·长安').code, 'wrong-region-owner');
        const capital = B.statement(g, owner, 'province:京兆府·长安', 'money');
        assert.ok(capital.ok, capital.reason);
        assert.equal(capital.faction, owner);
      }
    });
    if (name === '天启') {
      const khan = g.chars.find(ch => ch.name === '皇太极');
      const office = O.assignments(g, khan.id).assignments.find(x => x.faction === 'fac_mp9rsc3f4r9co');
      assert.ok(office);
      c.applyCharacterDeaths({ character_deaths:[{ name:khan.name, reason:'病故' }] });
      check(() => {
        assert.equal(khan.alive, false);
        assert.equal(O.assignments(g, khan.id).assignments.length, 0);
        const s = O.seat(g, { faction:office.faction, positionId:office.positionId }).seat;
        assert.equal(s.holders.length, 0);
        assert.equal(s.stale[0].reason, 'dead');
      });
    }
    if (name === '绍宋') {
      const original = g.playerCharacterId, other = g.chars.find(ch => ch.name === '李阳焕'), target = 'fac_daiviet';
      assert.ok(original && other.id);
      const song = O.seat(g, { faction:owner, position:'吏部尚书' }).seat;
      const viet = O.seat(g, { faction:target, position:'吏部尚书' }).seat;
      assert.equal(song.holders[0].name, '路允迪');
      assert.equal(viet.holders.length, 0);
      function verify(expected) {
        check(world => {
          assert.equal(B.playerFactionId(world), expected);
          assert.equal(F.observer(world).id, expected);
          assert.equal(B.stock(world, owner, 'guoku', 'money'), funds);
          assert.equal(B.stock(world, target, 'guoku', 'money'), world.facs.find(f => f.id === target).treasury.money);
          for (const [s, count] of [[song,247], [viet,26]]) {
            const actual = O.seat(world, { faction:s.faction, positionId:s.positionId, position:s.position });
            assert.ok(actual.ok, actual.reason);
            assert.deepEqual(actual.seat.holders, s.holders);
            assert.equal(O.positions(world, s.faction).positions.length, count);
          }
          console.log('绍宋', '操控', expected, '宋/越官位', 247, 26, '原入口', H.positions(world,{organizationId:owner}).length, H.positions(world,{organizationId:target}).length);
        });
      }
      verify(owner);
      assert.ok(c.TM.Player.possess(other.id, { world:g, force:true }).ok);
      verify(target);
      const state = JSON.parse(JSON.stringify(c._buildSaveState({ format:'idb', detach:true })));
      function ledger(world, when) {
        const p = H.positions({ officeTree:world.officeTree }, {positionId:song.positionId})[0].pos;
        const ids = p.actualHolders.filter(row => row.characterId).map(row => row.characterId);
        console.log('绍宋', when, '宋吏部尚书原始占员', Array.from(ids));
        assert.deepEqual(Array.from(ids), ['char_ss_152']);
      }
      ledger(state.GM, '已存');

      await c.fullLoadGame({ gameState:state }, { source:'roundtrip-smoke' });
      await new Promise(r => setTimeout(r, 300));
      assert.ok(c.GM !== g, '读档须替换成恢复的世界');
      ledger(c.GM, '已读');
      verify(target);
      assert.ok(c.TM.Player.possess(original, { world:c.GM, force:true }).ok);
      verify(owner);
    }
    console.log('PASS ' + name);
  } finally { timers.forEach(clearTimeout); }
}
(async () => {
  const selected = cases.filter(row => !process.argv[2] || process.argv[2] === row[0]);
  assert.ok(selected.length, '参数可选：绍宋、天启、晚唐');
  for (const row of selected) {
    try { await run(row); } catch (e) { console.error(row[0], e.stack); process.exitCode=1; }
  }
})();
