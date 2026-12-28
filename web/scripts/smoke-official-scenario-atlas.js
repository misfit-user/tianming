#!/usr/bin/env node
'use strict';
// 选卷时一卷先看的几样（主角、天下大势、取景的重心）：官方的卷从剧本派生在目录里（scripts/official-scenario-atlas.js），自家的卷在游戏里现取（ui/adapter/volume.js）。
// 拿同一卷走这两条路，看见的得是同一片天下。认地名、配准都是正式游戏的那几份代码，这里给它一张小图
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { opening, frameOf } = require('./official-scenario-atlas.js');
const { outlines } = require('./official-scenario-outline.js');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

// 一张等距经纬的小图：西北角在东经一百度、北纬四十度，一度二十像素。落到山河境的世界坐标，正好是平移
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const mid = (pts) => [0, 1].map((k) => (Math.min(...pts.map((p) => p[k])) + Math.max(...pts.map((p) => p[k]))) / 2);
const region = (id, factionId, pts) => ({ id, name: id, factionId, points: pts, center: mid(pts) });
const at = ([x, y]) => [(100 - 55) * 20 + x, (67 - 40) * 20 + y];
const book = () => ({
  id: 'sc', playerInfo: { characterName: '某（新君）', factionName: '甲朝' }, modelRequirements: { minContextK: 32 },
  characters: [{ name: '旁人', title: '宰辅' }, { name: '某', title: '甲朝皇帝', age: 17, portrait: 'a.png' }],
  factions: [{ id: 'jia', name: '甲朝', leader: '某', strength: 60 }, { id: 'yi', name: '乙国', leader: '乙王', strength: 80 }, { id: 'bing', name: '丙部', leader: '' }],
  map: {
    id: 'm', width: 400, height: 400, projection: { type: 'equirectangular', bbox: [100, 20, 120, 40], scale: 20, offset: [0, 0] },
    factions: { jia: { name: '甲朝', color: '#d6b25e' }, yi: { name: '乙国', color: '#446688' }, x3: { name: '丙部', color: '#884444', scenarioFactionId: 'bing' } },
    // 甲朝两府，当中有一道细缝；乙国在东边紧挨着，肚子里含着丙部的一小块
    regions: [region('甲一', 'jia', box(20, 20, 100, 200)), region('甲二', 'jia', box(100.6, 20, 180, 200)), region('乙一', 'yi', box(180, 20, 360, 200)), region('丙一', 'x3', box(250, 90, 270, 110))]
  }
});
const area = (rings) => Math.abs(rings.reduce((sum, r) => sum + r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2, 0));

// ———— 并界 ————
{
  // 两块之间的细缝补上，成一圈；碎屑并给四邻；一方总共只有一点点地的留着
  const got = outlines([{ owner: 1, rings: [box(10, 10, 50, 50)] }, { owner: 1, rings: [box(50.5, 10, 90, 50)] }, { owner: 2, rings: [box(20, 20, 21, 21)] }, { owner: 2, rings: [box(200, 10, 240, 50)] }, { owner: 3, rings: [box(300, 300, 301, 301)] }]);
  assert.deepEqual([...got].map(([k, r]) => [k, r.length]), [[1, 1], [2, 1], [3, 1]], '两府并成一圈；落在别人地里的一粒并给人家；只有巴掌大的那一方还在');
  assert.ok(Math.abs(area(got.get(1)) - 80 * 40) < 40, '并出来还是那么大一片');
  // 弯弯曲曲的界：两边减弯减得一样，不露缝也不叠
  const bend = Array.from({ length: 60 }, (_, i) => [100 + Math.sin(i / 5) * 9, 10 + i * 2]);
  const [w, e] = [outlines([{ owner: 1, rings: [[[20, 10], ...bend, [20, 128]]] }, { owner: 2, rings: [[[180, 10], ...bend, [180, 128]]] }])].map((m) => [m.get(1)[0], m.get(2)[0]])[0];
  const shared = (r) => r.filter(([x, y]) => x > 60 && x < 140 && y > 12 && y < 126).map(String).sort();
  assert.ok(shared(w).length > 6 && shared(w).length < 40, `界上的点减过了：${shared(w).length}`);
  assert.deepEqual(shared(w), shared(e), '两方共用一条界');
}

(async () => {
  installFakeDom();
  globalThis.DOMPoint = class { constructor(x, y) { Object.assign(this, { x, y }); } };
  const frame = (map) => { const f = frameOf(map); return f && { ...f, world: { ...f.world, transformPoint: ({ x, y }) => ({ x: f.world.a * x + f.world.c * y + f.world.e, y: f.world.b * x + f.world.d * y + f.world.f }) } }; };   // node 里没有 DOMMatrix，补上落点这一样
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-volume-'));
  try {
    const { volume, fitFor } = await copyModules(dir, ['ui/adapter/volume.js'])('ui/adapter/volume.js');
    window.TMShanheRuntime = { projection: frame };
    const by = (v, name) => v.realms.find((r) => r.name === name);

    // ———— 同一卷：目录里派生的、现取的 ————
    window.TMOfficialScenarioManifest = { entries: [{ id: 'sc', opening: opening(book()) }] };
    window.P = { scenarios: [], ai: {}, conf: {} };
    const kept = volume('sc');
    delete window.TMOfficialScenarioManifest;
    window.P.scenarios = [book()];
    const live = volume('sc');
    for (const [v, how] of [[kept, '目录里的'], [live, '现取的']]) {
      assert.equal(v.own, '甲朝', how + '：本方');
      assert.deepEqual([v.hero.name, v.hero.title, v.hero.portrait], ['某', '甲朝皇帝', 'a.png'], how + '：没标主角的照开局写的姓名找，括注不算');
      assert.deepEqual(v.realms.map((r) => [r.name, r.color, r.leader, r.rank]), [['甲朝', '#d6b25e', '某', 2], ['乙国', '#446688', '乙王', 1], ['丙部', '#884444', '', 0]], how + '：列国的色、主与名次；没写国势的不排名');
      const c = at([(60 + 140.3) / 2, 110]);
      assert.ok(Math.hypot(v.heart[0] - c[0], v.heart[1] - c[1]) < 1, how + '：重心在本方府州正中');
      assert.ok(Math.abs(area(by(v, '甲朝').rings) - 160 * 180) < 160, how + '：甲朝的地方');
      assert.deepEqual(mid(by(v, '丙部').rings.flat()), at([260, 100]), how + '：丙部在原处');
    }
    assert.equal(by(kept, '乙国').rings.length, 2, '飞地那一块在乙国的地上是个孔');

    // ———— 缺这缺那的卷 ————
    const flat = { ...book(), playerInfo: {}, map: { ...book().map, projection: undefined } }, bare = { id: 'sc', name: '空卷' };
    for (const [sc, hero] of [[flat, null], [bare, null]]) {
      window.TMOfficialScenarioManifest = { entries: [{ id: 'sc', opening: opening(sc) }] };
      const a = volume('sc');
      window.TMOfficialScenarioManifest = { entries: [] };
      window.P.scenarios = [sc];
      for (const v of [a, volume('sc')]) assert.deepEqual([v.realms, v.heart, v.hero], [[], null, hero], '没有经纬、没有舆图、没写主角的，也读得出，只是没有那几样');
    }
    assert.equal(volume('没有这一卷'), null);

    // ———— 模型接不接得住 ————
    window.P.scenarios = [{ ...book(), modelRequirements: { minContextK: 32, minOutputK: 8, recommendedModels: ['甲', '乙'] } }];
    assert.equal(fitFor('sc'), null, '没配模型，不说够不够');
    window.P.ai.model = '小模型';
    assert.equal(fitFor('sc'), null, '量不出来的，不冤枉它');
    window._matchModelCtx = () => 16;
    window._matchModelOutput = () => 16;
    assert.deepEqual(fitFor('sc'), { model: '小模型', lacks: [{ what: 'reads', has: 16, wants: 32 }], models: ['甲', '乙'] }, '缺哪样说哪样');
    window.P.conf = { _detectedContextK: 200, _measuredMaxOutput: 4096 };
    assert.deepEqual(fitFor('sc').lacks, [{ what: 'writes', has: 4, wants: 8 }], '实测过的比照名字猜的作数');
    window.P.conf._measuredMaxOutput = 16384;
    assert.equal(fitFor('sc'), null, '都够');
    console.log('[smoke-official-scenario-atlas] PASS');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
