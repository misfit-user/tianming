#!/usr/bin/env node
'use strict';
// Executable regression smoke: day-clock monthly settlement prorates tax policies over [cycleStartDay, toDay)
// across unified accounting, legacy cascade, and native fiscal without disturbing traditional turn mode or forecasts.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const WEB = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(WEB, file), 'utf8');

let assertions = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  assertions++;
}
function near(actual, expected, msg, tol = 1e-4) {
  const diff = Math.abs(Number(actual) - Number(expected));
  assert.ok(diff <= tol, `${msg}: expected ${expected}, got ${actual}`);
  assertions++;
}

function makeWorld(mode = 'unified') {
  const g = {
    sid: 'smoke-tax-clock',
    turn: 1,
    playerInfo: { factionId: 'own', factionName: '本朝' },
    facs: [
      { id: 'own', name: '本朝', treasury: { money: 0, grain: 0, cloth: 0 } },
      { id: 'other', name: '外国', treasury: { money: 0, grain: 0, cloth: 0 } }
    ],
    chars: [],
    armies: [],
    officeTree: [],
    guoku: { money: 0, grain: 0, cloth: 0 },
    neitang: { money: 0, grain: 0, cloth: 0 },
    fiscalConfig: {
      accounting: mode === 'unified' ? { schema: 'tm-fiscal-ledger/2' } : undefined,
      centralLocalRules: {
        perTax: { tianfu: { qiyun: 1, cunliu: 0 }, shangShui: { qiyun: 1, cunliu: 0 } },
        defaultPerTax: { qiyun: 1, central: 1, local: 0 }
      },
      logisticsLoss: 0,
      taxList: [
        { id: 'land', name: '田赋', sourceTag: 'tianfu', base: 'arableLand', rate: 0.1, annual: false, storeAs: 'money' },
        { id: 'commerce', name: '商税', sourceTag: 'shangShui', base: 'commerce', rate: 0.1, annual: false, storeAs: 'money' }
      ]
    },
    adminHierarchy: {
      '本朝': {
        divisions: [
          {
            id: 'sx', name: '陕西', corruption: 0,
            carryingCapacity: { currentLoad: 1 },
            fiscal: { compliance: 1, skimmingRate: 0, logisticsLoss: 0, autonomyLevel: 0 },
            economyBase: { farmland: 3000, commerceVolume: 3000 }
          },
          {
            id: 'hn', name: '河南', corruption: 0,
            carryingCapacity: { currentLoad: 1 },
            fiscal: { compliance: 1, skimmingRate: 0, logisticsLoss: 0, autonomyLevel: 0 },
            economyBase: { farmland: 3000, commerceVolume: 3000 }
          }
        ]
      },
      '外国': { divisions: [{ id: 'foreign', name: '外国地区' }] }
    },
    mapData: {
      regions: [
        { id: 'sx', name: '陕西', owner: 'own', taxAuthorityFactionId: 'own', taxBase: 3000, taxBaseResource: 'money', taxBaseUnit: '两' },
        { id: 'hn', name: '河南', owner: 'own', taxAuthorityFactionId: 'own', taxBase: 3000, taxBaseResource: 'money', taxBaseUnit: '两' },
        { id: 'foreign', name: '外国地区', owner: 'other', taxAuthorityFactionId: 'other', taxBase: 3000, taxBaseResource: 'money', taxBaseUnit: '两' }
      ]
    }
  };
  if (mode === 'native') {
    g.startContext = { playerFactionId: 'own' };
    g.nativeWorld = {
      financeReady: true,
      accounts: [
        {
          id: 'public', name: '田赋公库', ownerFactionId: 'own', kind: 'public',
          resource: 'money', unit: '两', balance: 0,
          flowModel: { type: 'region-tax', periodDays: 30, rate: 0.1, expense: 0, taxBase: 'arableLand' }
        },
        {
          id: 'foreign_pub', name: '外国公库', ownerFactionId: 'other', kind: 'public',
          resource: 'money', unit: '两', balance: 0,
          flowModel: { type: 'region-tax', periodDays: 30, rate: 0.1, expense: 0, taxBase: 'arableLand' }
        }
      ]
    };
  }
  const c = {
    console,
    Math, Date, JSON, Array, Object, Number, String, RegExp, Map, Set, WeakMap, WeakSet, Promise,
    parseFloat, parseInt, isFinite,
    setTimeout: (fn) => { return 1; },
    clearTimeout() {},
    addEB() {},
    toast() {},
    _tmResolvePlayerAdminKey: () => '本朝',
    GM: g,
    P: { time: { daysPerTurn: 30 }, conf: { clockAutoPause: { monthly: false } } }
  };
  c.window = c;
  c.globalThis = c;
  c.TM = { errors: { capture() {}, captureSilent() {} } };
  if (mode === 'native') {
    c.TM.NativeWorld = { enabled: (w) => !!(w && w.nativeWorld) };
  }
  vm.createContext(c);
  for (const f of [
    'tm-sim-time.js',
    'tm-fiscal-statements.js',
    'tm-fiscal-engine.js',
    'tm-edict-parser.js',
    'tm-tax-policy.js',
    'tm-native-fiscal-adapter.js',
    'tm-clock.js'
  ]) {
    vm.runInContext(read(f), c, { filename: f });
  }
  if (mode === 'native') c.TM.NativeFiscal.bind(g, true);
  c.TM.SimTime.ensure(g);
  c.TM.Clock.enable(g);

  const stepDays = async (n) => {
    for (let i = 0; i < n; i++) {
      await c.TM.Clock.stepDay(g, { silent: true, enforceMaxInterval: false });
    }
  };
  let seq = 0;
  const command = (terms) => c.TM.TaxPolicy.apply(g === c.GM ? g : c.GM, Object.assign({ region: '陕西', tax: '田赋' }, terms), { sourceId: 'order-' + (++seq) });
  const sxLandCollected = () => {
    if (mode === 'unified') {
      const reg = g.guoku.taxCollection.regions.find(r => r.id === 'sx');
      const row = g.guoku.budgetPreview.regions.find(r => r.id === 'sx');
      return row.taxes.find(t => t.id === 'land').central;
    }
    if (mode === 'legacy') {
      return (g.guoku._sourceContributors && g.guoku._sourceContributors.tianfu && g.guoku._sourceContributors.tianfu['陕西']) || 0;
    }
    return g.guoku.money;
  };
  const hnLandCollected = () => {
    if (mode === 'unified') {
      const row = g.guoku.budgetPreview.regions.find(r => r.id === 'hn');
      return row.taxes.find(t => t.id === 'land').central;
    }
    return (g.guoku._sourceContributors && g.guoku._sourceContributors.tianfu && g.guoku._sourceContributors.tianfu['河南']) || 0;
  };
  const sxCommCollected = () => {
    if (mode === 'unified') {
      const row = g.guoku.budgetPreview.regions.find(r => r.id === 'sx');
      return row.taxes.find(t => t.id === 'commerce').central;
    }
    return (g.guoku._sourceContributors && g.guoku._sourceContributors.shangShui && g.guoku._sourceContributors.shangShui['陕西']) || 0;
  };
  return { g, c, stepDays, command, sxLandCollected, hnLandCollected, sxCommCollected };
}

async function run() {
  // 1. Unified accounting: Day 0 one-month exemption -> Month 1 (Day 30) = 0 land tax; Month 2 (Day 60) = full 300.
  {
    const h = makeWorld('unified');
    ok(h.command({ times: 0, days: 30 }).ok, 'day-0 one-month exemption registers');
    await h.stepDays(30);
    near(h.sxLandCollected(), 0, 'day-0 one-month exemption zeroes Month 1 land tax on Day 30');
    near(h.hnLandCollected(), 300, 'neighboring region land tax untouched in Month 1');
    near(h.sxCommCollected(), 300, 'other tax type in same region untouched in Month 1');
    // Annual forecast computed during Day-30 settlement stays forward-looking [30, 390), so full rate applies.
    near(h.g.guoku.budgetPreview.annual.central.money, 1200, 'annual forecast inside monthly settlement stays forward-looking');
    await h.stepDays(30);
    near(h.sxLandCollected(), 300, 'Month 2 (Day 60) restores full land tax after 30-day exemption');
  }

  // 2. Unified accounting: Day 10 fifteen-day exemption [10, 25) -> Month 1 settles exact 50% (150), NOT 300.
  {
    const h = makeWorld('unified');
    await h.stepDays(10);
    ok(h.command({ times: 0, days: 15 }).ok, 'day-10 fifteen-day exemption registers');
    await h.stepDays(20);
    near(h.sxLandCollected(), 150, 'mid-month 15-day exemption [10,25) prorates Month 1 to 15/30 = 150');
    await h.stepDays(30);
    near(h.sxLandCollected(), 300, 'Month 2 restores 100% after mid-month exemption expires');
  }

  // 3. Unified accounting: Day 20 one-month exemption [20, 50) -> Month 1 = 200 (20/30), Month 2 = 100 (10/30), Month 3 = 300.
  {
    const h = makeWorld('unified');
    await h.stepDays(20);
    ok(h.command({ times: 0, days: 30 }).ok, 'day-20 one-month exemption registers');
    await h.stepDays(10);
    const m1 = h.sxLandCollected();
    near(m1, 200, 'cross-month exemption [20,50) collects 20/30 = 200 in Month 1');
    await h.stepDays(30);
    const m2 = h.sxLandCollected();
    near(m2, 100, 'cross-month exemption [20,50) collects 10/30 = 100 in Month 2');
    near((300 - m1) + (300 - m2), 300, 'total exempted tax across Month 1 + Month 2 equals exact one full month');
    await h.stepDays(30);
    near(h.sxLandCollected(), 300, 'Month 3 restores full land tax');
  }

  // 4. Unified accounting: Day 15 permanent 50% cut + Day 40 restore -> Month 1 = 250, Month 2 = 250, Month 3 = 300.
  {
    const h = makeWorld('unified');
    await h.stepDays(15);
    ok(h.command({ times: 0.5 }).ok, 'day-15 permanent 50% reduction registers');
    await h.stepDays(15);
    near(h.sxLandCollected(), 225, 'day-15 half-cut prorates Month 1 [0,30) to (15*1 + 15*0.5)/30 = 225');
    await h.stepDays(10); // Day 40
    ok(h.command({ restore: true }).ok, 'day-40 restoration registers');
    await h.stepDays(20); // Day 60
    near(h.sxLandCollected(), 250, 'day-40 restore prorates Month 2 [30,60) to (10*0.5 + 20*1)/30 = 250');
    await h.stepDays(30); // Day 90
    near(h.sxLandCollected(), 300, 'Month 3 collects full 300 after restoration');
  }

  // 5. Mid-month save/reload at Day 15 preserves cycleStartDay=0 so Day 30 settlement remains exact.
  {
    const h = makeWorld('unified');
    await h.stepDays(15);
    ok(h.command({ times: 0, days: 15 }).ok, 'day-15 fifteen-day exemption registers before save');
    const reloaded = JSON.parse(JSON.stringify(h.g));
    h.c.GM = reloaded;
    for (let i = 0; i < 15; i++) {
      await h.c.TM.Clock.stepDay(reloaded, { silent: true, enforceMaxInterval: false });
    }
    const row = reloaded.guoku.budgetPreview.regions.find(r => r.id === 'sx');
    near(row.taxes.find(t => t.id === 'land').central, 150, 'save/reload mid-month preserves exact [0,30) monthly tax window');
  }

  // 6. Legacy cascade path respects the exact same day-clock monthly window.
  {
    const h = makeWorld('legacy');
    await h.stepDays(10);
    ok(h.command({ times: 0, days: 15 }).ok, 'legacy cascade registers day-10 15-day exemption');
    await h.stepDays(20);
    near(h.sxLandCollected(), 150, 'legacy cascade prorates Month 1 to 15/30 = 150');
    near(h.hnLandCollected(), 300, 'legacy cascade leaves neighbor untouched');
  }

  // 7. Native fiscal path respects the exact same day-clock monthly window.
  {
    const h = makeWorld('native');
    ok(h.command({ times: 0, days: 30 }).ok, 'native fiscal registers day-0 one-month exemption');
    await h.stepDays(30);
    // sx exempted (0), hn taxed (300) => guoku delta = 300 instead of 600
    near(h.g.guoku.money, 300, 'native fiscal Month 1 exempts sx (0) and taxes hn (300)');
    await h.stepDays(30);
    // Month 2 restores sx (300) + hn (300) => cumulative 900
    near(h.g.guoku.money, 900, 'native fiscal Month 2 restores sx (300) + hn (300)');
  }

  // 8. Traditional turn mode & outside-settlement forecasts keep forward-looking [now, now + turnDays] behavior.
  {
    const h = makeWorld('unified');
    await h.stepDays(15);
    ok(h.command({ times: 0, days: 30 }).ok, 'day-15 exemption registers for mid-month forecast check');
    const forecast = h.c.CascadeTax.previewBudget({ game: h.g, faction: 'own', turnDays: 30 });
    const sxRow = forecast.regions.find(r => r.id === 'sx');
    near(sxRow.taxes.find(t => t.id === 'land').central, 0, 'mid-month forecast outside settlement still projects forward [15,45) -> 0');
    // Explicit ctx.taxWindow overrides cleanly when passed directly.
    const sxDiv = h.g.adminHierarchy['本朝'].divisions[0];
    const eff = h.c.TM.TaxPolicy.effectiveTax(h.g, sxDiv, h.g.fiscalConfig.taxList[0], { turnDays: 30, taxWindow: { startDay: 0, endDay: 30 } });
    near(eff.rate, 0.05, 'explicit ctx.taxWindow integrates exact [0,30) window');
  }

  console.log('PASS smoke-tax-policy-clock-window: ' + assertions + ' assertions');
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
