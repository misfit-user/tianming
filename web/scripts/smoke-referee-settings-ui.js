#!/usr/bin/env node
// scripts/smoke-referee-settings-ui.js — 新裁判线设置页开关与本局心得删除 UI（新旧双界面行为回归）
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const WEB = path.resolve(__dirname, '..');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('PASS ' + name);
}

class MiniNode {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.className = '';
    this.children = [];
    this.dataset = {};
    this.attrs = {};
    this.style = { setProperty(k, v) { this[k] = v; } };
    this.listeners = {};
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.parentNode = null;
    this.classList = {
      add: (...cs) => { const s = new Set((this.className || '').split(/\s+/).filter(Boolean)); cs.forEach((c) => s.add(c)); this.className = [...s].join(' '); },
      remove: (...cs) => { const s = new Set((this.className || '').split(/\s+/).filter(Boolean)); cs.forEach((c) => s.delete(c)); this.className = [...s].join(' '); },
      toggle: (c, f) => { const s = new Set((this.className || '').split(/\s+/).filter(Boolean)); const n = f === undefined ? !s.has(c) : !!f; if (n) s.add(c); else s.delete(c); this.className = [...s].join(' '); return n; },
      contains: (c) => (this.className || '').split(/\s+/).includes(c)
    };
  }
  append(...kids) {
    for (const k of kids) {
      if (k == null || k === false) continue;
      if (typeof k !== 'string') k.parentNode = this;
      this.children.push(k);
    }
  }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener(type, fn) { if (this.listeners[type]) this.listeners[type] = this.listeners[type].filter((x) => x !== fn); }
  dispatch(type, ev = {}) { (this.listeners[type] || []).forEach((fn) => fn(Object.assign({ target: this, preventDefault() {}, stopPropagation() {} }, ev))); }
  click() { this.dispatch('click'); }
  focus() {}
  getBoundingClientRect() { return { top: 0, left: 0, width: 600, height: 400, right: 600, bottom: 400 }; }
  scrollTo() {}
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; }
  closest() { return null; }
  set textContent(t) { this.children = [String(t)]; }
  get textContent() { return this.children.map((c) => typeof c === 'string' ? c : c.textContent).join(''); }
  _matches(sel) {
    const attrRe = /\[([^=\]]+)(?:=["']?([^"'\]]+)["']?)?\]/g;
    let rest = sel.trim(), m;
    while ((m = attrRe.exec(sel)) !== null) {
      const k = m[1], v = m[2];
      let actual;
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        actual = this.dataset[camel];
      } else actual = this.getAttribute(k);
      if (v === undefined ? actual == null : String(actual) !== v) return false;
      rest = rest.replace(m[0], '');
    }
    const segs = rest.split('.');
    if (segs[0] && this.tagName !== segs[0].toUpperCase()) return false;
    for (let i = 1; i < segs.length; i++) if (segs[i] && !this.classList.contains(segs[i])) return false;
    return true;
  }
  querySelectorAll(sel) {
    const chain = sel.trim().split(/\s+/);
    if (chain.length > 1) {
      let roots = [this];
      for (const part of chain) {
        const next = [];
        for (const r of roots) next.push(...r.querySelectorAll(part));
        roots = next;
      }
      return [...new Set(roots)];
    }
    const out = [];
    const walk = (node) => {
      if (typeof node === 'string') return;
      for (const ch of node.children) {
        if (typeof ch === 'string') continue;
        if (ch._matches(sel)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

function bootLegacyRuntime() {
  const toasts = [];
  let saveCalls = 0;
  const domById = {};
  const ctx = {
    console: { log() {}, warn() {}, error() {} },
    Number, Math, Array, Object, String, RegExp, Date, Error, Promise, Map, Set, WeakMap, JSON, parseInt, parseFloat, isFinite, isNaN,
    setTimeout() {}, clearTimeout() {},
    document: {
      getElementById(id) { return domById[id] || null; }
    },
    localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
    P: { conf: {}, ai: {} },
    GM: { running: true, turn: 4, _refereeInsights: [] },
    TM: {},
    escHtml: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    saveP() { saveCalls++; },
    toast(msg) { toasts.push(String(msg)); }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const rel of ['tm-endturn-mode-contract.js', 'tm-referee-prompt.js', 'tm-referee-historian.js', 'tm-referee-harness.js', 'tm-player-settings.js']) {
    vm.runInContext(fs.readFileSync(path.join(WEB, rel), 'utf8'), ctx, { filename: rel });
  }
  return { ctx, toasts, domById, getSaveCalls: () => saveCalls };
}

async function main() {
  await test('1. 旧界面设置页：新裁判开关默认关、切换持久化、上限校验与本局心得逐条删除/清空', async () => {
    const { ctx, toasts, domById, getSaveCalls } = bootLegacyRuntime();
    assert.equal(ctx.TM.Referee.Harness.isEnabled(ctx.P), false, 'referee mode must default OFF');
    assert.equal(ctx.TM.Endturn.ModeContract.selectedMode(ctx.P), 'llm');

    // Legacy ai.refereeModeEnabled=true MUST be reliably turned OFF by toggling OFF
    ctx.P.ai.refereeModeEnabled = true;
    ctx.P.conf.refereeModeEnabled = undefined;
    assert.equal(ctx.TM.Referee.Harness.isEnabled(ctx.P), true, 'legacy ai.refereeModeEnabled honored when conf unset');
    assert.equal(ctx.TM.Endturn.ModeContract.selectedMode(ctx.P), 'referee');
    ctx._toggleRefereeModeEnabled(false);
    assert.equal(ctx.P.conf.refereeModeEnabled, false);
    assert.equal(ctx.P.ai.refereeModeEnabled, false, 'legacy ai.refereeModeEnabled synced to false');
    assert.equal(ctx.TM.Referee.Harness.isEnabled(ctx.P), false, 'Harness.isEnabled must be false after turning off');
    assert.equal(ctx.TM.Endturn.ModeContract.selectedMode(ctx.P), 'llm', 'ModeContract must return llm after turning off');

    // Toggle ON -> persists & switches mode contract
    ctx._toggleRefereeModeEnabled(true);
    assert.equal(ctx.P.conf.refereeModeEnabled, true);
    assert.equal(ctx.TM.Endturn.ModeContract.selectedMode(ctx.P), 'referee');
    assert.ok(getSaveCalls() >= 1);

    // Toggle OFF -> restores LLM
    ctx._toggleRefereeModeEnabled(false);
    assert.equal(ctx.P.conf.refereeModeEnabled, false);
    assert.equal(ctx.TM.Endturn.ModeContract.selectedMode(ctx.P), 'llm');

    // Caps clamp cleanly
    ctx._setRefereeInsightCap(2500);
    assert.equal(ctx.P.conf.refereeInsightCap, 1000);
    ctx._setRefereeMeasureCap(999);
    assert.equal(ctx.P.conf.refereeMeasureCap, 500);
    ctx._setRefereeInsightCap(120);
    assert.equal(ctx.P.conf.refereeInsightCap, 120);

    // 一次推演的上限：缺省不限；乱填归零，设了就照设的拦
    const limitsNow = () => JSON.parse(JSON.stringify(ctx.TM.Referee.Harness.limitsOf(ctx.P)));
    assert.deepEqual(limitsNow(), {});
    ctx._setRefereeLimit('refereeCallCap', '40'); ctx._setRefereeLimit('refereeTokenCap', 60); ctx._setRefereeLimit('refereeMinuteCap', 15); ctx._setRefereeLimit('key', 9);
    assert.deepEqual(limitsNow(), { calls: 40, tokens: 600000, ms: 900000 });
    assert.equal(ctx.P.conf.key, undefined);
    ctx._setRefereeLimit('refereeCallCap', '不限'); ctx._setRefereeLimit('refereeTokenCap', -5); ctx._setRefereeLimit('refereeMinuteCap', '');
    assert.deepEqual(limitsNow(), {});

    // Add 3 insights on same turn, delete middle, add 4th -> ID MUST NOT collide!
    const a1 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, {
      name: '边饷折损门道',
      when: '拨付边军粮饷时',
      body: '长途转运损耗须按实距与吏治双扣。',
      sources: ['T3:r1']
    });
    const a2 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, {
      name: '河防抢修先看库',
      when: '汛期河工请款时',
      body: '先查工部与州府专账，不足再议调拨。',
      sources: ['T4:r2']
    });
    const a3 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, {
      name: '盐课核销口径',
      when: '查验两淮盐引时',
      body: '实入以到库回执为准。',
      sources: ['T4:r3']
    });
    assert.ok(a1.ok && a2.ok && a3.ok);
    const delMid = ctx.TM.Referee.Prompt.removeInsight(ctx.GM, a2.insight.id);
    assert.equal(delMid.ok, true);
    const a4 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, {
      name: '驿传加急折耗',
      when: '八百里加急连发时',
      body: '驿马疲敝须计损。',
      sources: ['T4:r4']
    });
    assert.ok(a4.ok);
    assert.notEqual(a4.insight.id, a3.insight.id, 'same-turn delete-middle + add-new MUST NOT reuse existing insight ID');
    const delA3 = ctx.TM.Referee.Prompt.removeInsight(ctx.GM, a3.insight.id);
    assert.equal(delA3.ok, true);
    assert.equal(delA3.remaining, 2, 'single delete must remove strictly 1 insight');
    assert.equal(ctx.GM._refereeInsights.length, 2);

    // Inject special-character ID into save data: Old UI renders ZERO inline onclick and deletes via delegated listener
    const specialId = `ins_4_'"<img src=x onerror=alert(1)>`;
    ctx.GM._refereeInsights.push({ id: specialId, name: '特殊符号心得', when: '测试转义', body: '正文', sources: ['T4:r5'], turn: 4, updatedTurn: 4 });

    const listeners = {};
    const box = {
      innerHTML: '',
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); }
    };
    domById['s-referee-insights-box'] = box;
    box.innerHTML = ctx._renderRefereeInsightsHtml();
    ctx._bindRefereeInsightsEvents(box);
    assert.match(box.innerHTML, /3 \/ 120 条/);
    assert.match(box.innerHTML, /边饷折损门道/);
    assert.match(box.innerHTML, /驿传加急折耗/);
    assert.match(box.innerHTML, /s-referee-insights-clear/);
    assert.doesNotMatch(box.innerHTML, /\bonclick=/i, 'Old UI must NEVER embed save fields inside inline onclick handlers');

    // Simulate delegated click on the special-character delete button (ID passed strictly as attribute data)
    const fakeDelBtn = {
      parentNode: box,
      getAttribute(k) {
        if (k === 'data-referee-insight-action') return 'delete';
        if (k === 'data-delete-referee-insight') return specialId;
        return null;
      }
    };
    listeners.click.forEach((fn) => fn({ target: fakeDelBtn }));
    assert.equal(ctx.GM._refereeInsights.some((x) => x.id === specialId), false, 'delegated click safely removes special-char insight');
    assert.equal(ctx.GM._refereeInsights.length, 2);

    // Delete single insight -> DOM refreshes in place, other insight remains
    const del1 = ctx._deleteRefereeInsight(a1.insight.id);
    assert.equal(del1.ok, true);
    assert.equal(del1.remaining, 1);
    assert.equal(ctx.GM._refereeInsights.length, 1);
    assert.doesNotMatch(box.innerHTML, /边饷折损门道/);
    assert.match(box.innerHTML, /驿传加急折耗/);
    assert.match(box.innerHTML, /1 \/ 120 条/);

    // Clear all via delegated clear button -> DOM refreshes to empty hint
    const fakeClearBtn = {
      parentNode: box,
      getAttribute(k) { return k === 'data-referee-insight-action' ? 'clear' : null; }
    };
    listeners.click.forEach((fn) => fn({ target: fakeClearBtn }));
    assert.equal(ctx.GM._refereeInsights.length, 0);
    assert.match(box.innerHTML, /0 \/ 120 条/);
    assert.match(box.innerHTML, /尚无裁判心得/);
    assert.ok(toasts.some((t) => t.includes('已清空本局裁判心得')));
  });

  await test('3. 删改心得走正式自动存档与关闭握手：不手动存盘也同步 lastCommittedSnapshot、canonical 双槽与桌面恢复档', async () => {
    const desktopWrites = [];
    const canonicalWrites = [];
    let closeFlushCallback = null;
    const sessionToken = 'ins-session-1';
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const ctx = {
      console: { log() {}, warn() {}, error() {} },
      Number, Math, Array, Object, String, RegExp, Date, Error, Promise, Map, Set, WeakMap, JSON, parseInt, parseFloat, isFinite, isNaN,
      setTimeout, clearTimeout,
      setInterval() { return 0; }, clearInterval() {},
      addEventListener() {}, removeEventListener() {},
      crypto: { randomUUID: () => 'ins-autosave-uuid' },
      document: { getElementById() { return null; }, addEventListener() {}, body: null },
      localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
      deepClone: clone,
      _tmStripAiKeyInPlace: (v) => v,
      _tmStripAiKeyView: (v) => v,
      _tmLiteSafeConf: (v) => v,
      _prepareGMForSave: (gm, p) => ({ GM: gm, P: p }),
      _tmHasNativeFs: () => true,
      findScenarioById: () => ({ name: '心得持久测试局' }),
      getTSText: (t) => '第' + t + '回合',
      escHtml: String,
      saveP() {},
      toast() {},
      generateMemorials() {},
      TM: {},
      P: { conf: {}, ai: {}, scenarios: [] },
      GM: {
        running: true, turn: 4, sid: 'sc-ins-test', saveName: '心得测试',
        _campaignId: 'camp-ins', _timelineId: 'tl-ins', treasury: 100, _refereeInsights: []
      },
      _tmLoadGen: 2,
      tianming: {
        isDesktop: true,
        getAutoSaveSessionToken: () => sessionToken,
        async autoSaveJson(jsonStr) {
          desktopWrites.push(JSON.parse(jsonStr));
          return { success: true, sessionToken };
        },
        onAppCloseFlushRequest(cb) {
          closeFlushCallback = cb;
          return () => { closeFlushCallback = null; return true; };
        }
      },
      TM_SaveDB: {
        async createCanonicalPayload(state, identity) {
          return { state: clone(state), identity: clone(identity), json: JSON.stringify(state), checksum: 'ins-chk' };
        },
        async saveManyAtomic(entries, options) {
          assert.equal(options && typeof options.writeGuard === 'function' && options.writeGuard(), true);
          canonicalWrites.push({
            ids: entries.map((e) => e.id),
            states: entries.map((e) => clone(e.gameState))
          });
          return true;
        }
      }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    for (const rel of ['tm-save-lifecycle.js', 'tm-save-close-flush.js', 'tm-endturn-mode-contract.js', 'tm-referee-prompt.js', 'tm-referee-historian.js', 'tm-referee-harness.js', 'tm-player-settings.js']) {
      vm.runInContext(fs.readFileSync(path.join(WEB, rel), 'utf8'), ctx, { filename: rel });
    }
    ctx._prepareGMForSave = (gm, p) => ({ GM: gm, P: p });
    ctx._tmHasNativeFs = () => true;
    assert.equal(typeof closeFlushCallback, 'function', 'close flush handler installed');

    const x1 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, { name: '存盘心得甲', when: '时机甲', body: '内容甲', sources: ['T4:r1'] });
    const x2 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, { name: '存盘心得乙', when: '时机乙', body: '内容乙', sources: ['T4:r2'] });
    assert.ok(x1.ok && x2.ok);

    // Commit initial world snapshot with 2 insights and write desktop autosave #1 (becomes idle baseline)
    assert.equal(ctx._tmCaptureCommittedWorldSnapshotFromLive('turn-4-committed'), true);
    const baseTick = await ctx._tmRunDesktopAutoSaveTick({ force: true });
    assert.equal(baseTick.ok, true);
    assert.equal(desktopWrites.length, 1);
    assert.equal(desktopWrites[0].gameState._refereeInsights.length, 2);

    // Mutate an unrelated mid-turn draft field AND delete 1 insight without manual save
    ctx.GM.treasury = 777;
    const delRes = ctx._deleteRefereeInsight(x1.insight.id);
    assert.equal(delRes.ok, true);
    assert.equal(ctx.GM._refereeInsights.length, 1);

    // Immediately verify lastCommittedSnapshot updated cleanly (only insights synced, not stale 2-item snapshot, and draft treasury untouched)
    assert.equal(ctx.lastCommittedSnapshot.GM._refereeInsights.length, 1, 'lastCommittedSnapshot must immediately reflect insight deletion');
    assert.equal(ctx.lastCommittedSnapshot.GM._refereeInsights[0].id, x2.insight.id);
    assert.equal(ctx.lastCommittedSnapshot.GM.treasury, 100, 'immediate snapshot sync must not leak unrelated mid-turn draft fields');

    // Run non-forced desktop autosave tick (must NOT return idle-unchanged!) -> persists updated snapshot!
    const afterDelTick = await ctx._tmRunDesktopAutoSaveTick();
    assert.equal(afterDelTick.ok, true, 'non-forced desktop autosave must write after insight deletion instead of idle-unchanged');
    const latestDesktop = desktopWrites[desktopWrites.length - 1];
    assert.equal(latestDesktop.gameState._refereeInsights.length, 1);
    assert.equal(latestDesktop.gameState._refereeInsights[0].id, x2.insight.id);

    // Drain canonical background save & close handshake -> both IDB slots (autosave + slot_0), desktop mirror AND committed snapshot MUST reflect deletion WITHOUT sweeping mid-turn draft treasury=777!
    const closeAfterDelete = await closeFlushCallback({ reason: 'window-close' });
    assert.equal(closeAfterDelete.ok, true, 'close flush drains canonical and desktop mirror cleanly');
    assert.ok(canonicalWrites.length >= 1, 'canonical insights autosave wrote autosave+slot_0');
    const lastCanonical = canonicalWrites[canonicalWrites.length - 1];
    assert.equal(lastCanonical.ids.join(','), 'autosave,slot_0');
    assert.equal(lastCanonical.states[0].GM._refereeInsights.length, 1);
    assert.equal(lastCanonical.states[0].GM._refereeInsights[0].id, x2.insight.id);
    assert.equal(lastCanonical.states[0].GM.treasury, 100, 'autosave slot MUST NOT sweep unrelated mid-turn draft treasury=777');
    assert.equal(lastCanonical.states[1].GM.treasury, 100, 'slot_0 MUST NOT sweep unrelated mid-turn draft treasury=777');
    assert.equal(ctx.lastCommittedSnapshot.GM.treasury, 100, 'lastCommittedSnapshot MUST remain 100 after close flush');
    assert.equal(desktopWrites[desktopWrites.length - 1].gameState.treasury, 100, 'desktop recovery mirror MUST remain 100 after close flush');
    assert.equal(ctx.GM.treasury, 777, 'live mid-turn draft remains untouched in memory');

    // Restore from the actual persisted desktop recovery payload into a fresh runtime -> deletion survives, draft absent & sequence stays monotonic!
    const recoveredDesktop = desktopWrites[desktopWrites.length - 1];
    assert.equal(recoveredDesktop.gameState.treasury, 100);
    const { ctx: ctx2 } = bootLegacyRuntime();
    ctx2.GM = clone(recoveredDesktop.gameState);
    ctx2.P = clone(recoveredDesktop);
    delete ctx2.P.gameState;
    const listAfterReload = ctx2.TM.Referee.Prompt.listInsights(ctx2.GM);
    assert.equal(listAfterReload.length, 1, 'deleted insight remains absent after desktop autosave recovery');
    assert.equal(listAfterReload[0].id, x2.insight.id);
    const x3 = ctx2.TM.Referee.Prompt.addInsight(ctx2.GM, ctx2.P, { name: '读档后新增心得丙', when: '时机丙', body: '内容丙', sources: ['T4:r3'] });
    assert.ok(x3.ok);
    assert.notEqual(x3.insight.id, x2.insight.id, 'post-reload insight ID must not collide with surviving insight');

    // New UI adapter clearRefereeInsights() -> immediate window close handshake persists empty insights to both canonical IDB and desktop recovery WITHOUT sweeping draft treasury=777
    const prevWin = global.window;
    global.window = ctx;
    try {
      const cfgMod = await import(pathToFileURL(path.join(WEB, 'ui', 'adapter', 'config.js')).href + '?autosave=1');
      assert.equal(cfgMod.clearRefereeInsights(), 1);
      const closeAfterClear = await closeFlushCallback({ reason: 'window-close' });
      assert.equal(closeAfterClear.ok, true);
      assert.equal(canonicalWrites[canonicalWrites.length - 1].states[0].GM._refereeInsights.length, 0);
      assert.equal(canonicalWrites[canonicalWrites.length - 1].states[0].GM.treasury, 100, 'clearRefereeInsights close flush MUST NOT leak draft treasury');
      assert.equal(desktopWrites[desktopWrites.length - 1].gameState._refereeInsights.length, 0);
      assert.equal(desktopWrites[desktopWrites.length - 1].gameState.treasury, 100, 'desktop mirror after clear MUST NOT leak draft treasury');
      assert.equal(ctx.lastCommittedSnapshot.GM.treasury, 100, 'committed snapshot after clear MUST remain 100');
    } finally {
      global.window = prevWin;
    }
  });

  await test('4. 删心得与在途普通后台存档重叠：旧后台存档落盘接管后，关窗仍把删除重放并持久化到双槽、桌面镜像与已提交快照', async () => {
    const desktopWrites = [];
    const canonicalWrites = [];
    let closeFlushCallback = null;
    let holdNextOrdinarySave = false;
    let releaseOrdinarySave = null;
    const sessionToken = 'ins-overlap-session';
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const ctx = {
      console: { log() {}, warn() {}, error() {} },
      Number, Math, Array, Object, String, RegExp, Date, Error, Promise, Map, Set, WeakMap, JSON, parseInt, parseFloat, isFinite, isNaN,
      setTimeout, clearTimeout,
      setInterval() { return 0; }, clearInterval() {},
      addEventListener() {}, removeEventListener() {},
      crypto: { randomUUID: () => 'ins-overlap-uuid' },
      document: { getElementById() { return null; }, addEventListener() {}, body: null },
      localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
      deepClone: clone,
      _tmStripAiKeyInPlace: (v) => v,
      _tmStripAiKeyView: (v) => v,
      _tmLiteSafeConf: (v) => v,
      _tmHasNativeFs: () => true,
      findScenarioById: () => ({ name: '并发存档测试局' }),
      getTSText: (t) => '第' + t + '回合',
      escHtml: String,
      saveP() {},
      toast() {},
      generateMemorials() {},
      TM: {},
      P: { conf: {}, ai: {}, scenarios: [] },
      GM: {
        running: true, turn: 4, sid: 'sc-ins-overlap', saveName: '并发测试',
        _campaignId: 'camp-ov', _timelineId: 'tl-ov', treasury: 100, _refereeInsights: []
      },
      _tmLoadGen: 3,
      tianming: {
        isDesktop: true,
        getAutoSaveSessionToken: () => sessionToken,
        async autoSaveJson(jsonStr) {
          desktopWrites.push(JSON.parse(jsonStr));
          return { success: true, sessionToken };
        },
        onAppCloseFlushRequest(cb) {
          closeFlushCallback = cb;
          return () => { closeFlushCallback = null; return true; };
        }
      },
      TM_SaveDB: {
        async createCanonicalPayload(state, identity) {
          return { state: clone(state), identity: clone(identity), json: JSON.stringify(state), checksum: 'ov-chk' };
        },
        async saveManyAtomic(entries, options) {
          assert.equal(options && typeof options.writeGuard === 'function' && options.writeGuard(), true);
          if (holdNextOrdinarySave && String(options.transactionId || '').startsWith('background:')) {
            holdNextOrdinarySave = false;
            await new Promise((resolve) => { releaseOrdinarySave = resolve; });
          }
          canonicalWrites.push({
            txId: options.transactionId,
            ids: entries.map((e) => e.id),
            states: entries.map((e) => clone(e.gameState))
          });
          return true;
        }
      }
    };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    for (const rel of ['tm-save-lifecycle.js', 'tm-save-close-flush.js', 'tm-endturn-mode-contract.js', 'tm-referee-prompt.js', 'tm-referee-historian.js', 'tm-referee-harness.js', 'tm-player-settings.js']) {
      vm.runInContext(fs.readFileSync(path.join(WEB, rel), 'utf8'), ctx, { filename: rel });
    }
    ctx._prepareGMForSave = (gm, p) => ({ GM: gm, P: p });
    ctx._tmHasNativeFs = () => true;

    const k1 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, { name: '并发心得甲', when: '时机甲', body: '内容甲', sources: ['T4:r1'] });
    const k2 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, { name: '并发心得乙', when: '时机乙', body: '内容乙', sources: ['T4:r2'] });
    assert.ok(k1.ok && k2.ok);
    assert.equal(ctx._tmCaptureCommittedWorldSnapshotFromLive('turn-4-base'), true);

    // 1. Kick an ordinary background save that snapshots 2 insights + new memory summary, and pause it mid-write
    ctx.GM._aiMemorySummary = '重叠期间完成的后台摘要';
    holdNextOrdinarySave = true;
    const lease = { gmRef: ctx.GM, pRef: ctx.P, campaignId: ctx.GM._campaignId, sid: ctx.GM.sid, turn: ctx.GM.turn, loadGen: ctx._tmLoadGen };
    await ctx.requestBackgroundAutosave({ reason: 'ai-memory-summary-complete', expectedWorldLease: lease, expectedTurn: ctx.GM.turn, immediate: true });
    for (let spin = 0; !releaseOrdinarySave && spin < 40; spin++) {
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.equal(typeof releaseOrdinarySave, 'function', 'ordinary background save paused mid-write after snapshotting 2 insights');

    // 2. While ordinary background save is in-flight, delete 1 insight -> live GM now has 1 insight (k2)
    const delRes = ctx._deleteRefereeInsight(k1.insight.id);
    assert.equal(delRes.ok, true);
    assert.equal(ctx.GM._refereeInsights.length, 1);

    // 3. Initiate close handshake and release the older ordinary background save (which temporarily overwrites lastCommittedSnapshot with 2 insights!)
    const closePromise = closeFlushCallback({ reason: 'window-close' });
    releaseOrdinarySave();
    const closeRes = await closePromise;
    assert.equal(closeRes.ok, true, 'close handshake succeeds cleanly after re-applying insight deletion');

    // 4. Verify ALL FOUR persisted/committed targets keep strictly 1 insight (k2) AND retain the ordinary save's new summary!
    const lastCan = canonicalWrites[canonicalWrites.length - 1];
    assert.equal(lastCan.ids.join(','), 'autosave,slot_0');
    assert.equal(lastCan.states[0].GM._refereeInsights.length, 1, 'autosave must NOT resurrect deleted insight after overlapping background save');
    assert.equal(lastCan.states[0].GM._refereeInsights[0].id, k2.insight.id);
    assert.equal(lastCan.states[0].GM._aiMemorySummary, '重叠期间完成的后台摘要');
    assert.equal(lastCan.states[1].GM._refereeInsights.length, 1, 'slot_0 must NOT resurrect deleted insight');
    assert.equal(lastCan.states[1].GM._refereeInsights[0].id, k2.insight.id);
    assert.equal(desktopWrites[desktopWrites.length - 1].gameState._refereeInsights.length, 1, 'desktop mirror must NOT resurrect deleted insight');
    assert.equal(desktopWrites[desktopWrites.length - 1].gameState._refereeInsights[0].id, k2.insight.id);
    assert.equal(desktopWrites[desktopWrites.length - 1].gameState._aiMemorySummary, '重叠期间完成的后台摘要');
    assert.equal(ctx.lastCommittedSnapshot.GM._refereeInsights.length, 1, 'lastCommittedSnapshot must NOT resurrect deleted insight');
    assert.equal(ctx.lastCommittedSnapshot.GM._refereeInsights[0].id, k2.insight.id);
  });

  await test('5. 心得双槽首写失败后有界重试与持续失败阻断关窗：瞬时失败自动补写成功，重试仍失败绝不假报关窗成功', async () => {
    const clone = (v) => JSON.parse(JSON.stringify(v));
    function makeFailureFixture(mode) {
      const desktopWrites = [];
      const canonicalWrites = [];
      let closeFlushCallback = null;
      let saveAttempts = 0;
      let failAlways = mode === 'always';
      let failCount = mode === 'once' ? 1 : 0;
      let attemptWaiters = [];
      const waitForAttempt = (n) => saveAttempts >= n
        ? Promise.resolve()
        : new Promise((resolve) => attemptWaiters.push({ n, resolve }));
      const sessionToken = 'ins-fail-' + mode;
      const ctx = {
        console: { log() {}, warn() {}, error() {} },
        Number, Math, Array, Object, String, RegExp, Date, Error, Promise, Map, Set, WeakMap, JSON, parseInt, parseFloat, isFinite, isNaN,
        setTimeout, clearTimeout,
        setInterval() { return 0; }, clearInterval() {},
        addEventListener() {}, removeEventListener() {},
        crypto: { randomUUID: () => 'ins-fail-uuid-' + mode },
        document: { getElementById() { return null; }, addEventListener() {}, body: null },
        localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
        deepClone: clone,
        _tmStripAiKeyInPlace: (v) => v,
        _tmStripAiKeyView: (v) => v,
        _tmLiteSafeConf: (v) => v,
        _tmHasNativeFs: () => true,
        findScenarioById: () => ({ name: '心得写入故障回归局' }),
        getTSText: (t) => '第' + t + '回合',
        escHtml: String,
        saveP() {},
        toast() {},
        generateMemorials() {},
        TM: {},
        P: { conf: {}, ai: {}, scenarios: [] },
        GM: {
          running: true, turn: 4, sid: 'sc-ins-fail', saveName: '写入故障测试',
          _campaignId: 'camp-fail', _timelineId: 'tl-fail', treasury: 100, _refereeInsights: []
        },
        _tmLoadGen: 5,
        tianming: {
          isDesktop: true,
          getAutoSaveSessionToken: () => sessionToken,
          async autoSaveJson(jsonStr) {
            desktopWrites.push(JSON.parse(jsonStr));
            return { success: true, sessionToken };
          },
          onAppCloseFlushRequest(cb) {
            closeFlushCallback = cb;
            return () => { closeFlushCallback = null; return true; };
          }
        },
        TM_SaveDB: {
          async createCanonicalPayload(state, identity) {
            return { state: clone(state), identity: clone(identity), json: JSON.stringify(state), checksum: 'fail-chk' };
          },
          async saveManyAtomic(entries, options) {
            saveAttempts++;
            attemptWaiters = attemptWaiters.filter((w) => {
              if (saveAttempts >= w.n) { w.resolve(); return false; }
              return true;
            });
            assert.equal(options && typeof options.writeGuard === 'function' && options.writeGuard(), true);
            if (failAlways || saveAttempts <= failCount) {
              throw new Error('simulated-idb-write-error-' + saveAttempts);
            }
            canonicalWrites.push({
              txId: options.transactionId,
              ids: entries.map((e) => e.id),
              states: entries.map((e) => clone(e.gameState))
            });
            return true;
          }
        }
      };
      ctx.window = ctx;
      ctx.globalThis = ctx;
      vm.createContext(ctx);
      for (const rel of ['tm-save-lifecycle.js', 'tm-save-close-flush.js', 'tm-endturn-mode-contract.js', 'tm-referee-prompt.js', 'tm-referee-historian.js', 'tm-referee-harness.js', 'tm-player-settings.js']) {
        vm.runInContext(fs.readFileSync(path.join(WEB, rel), 'utf8'), ctx, { filename: rel });
      }
      ctx._prepareGMForSave = (gm, p) => ({ GM: gm, P: p });
      ctx._tmHasNativeFs = () => true;
      const i1 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, { name: '故障心得甲', when: '时机甲', body: '内容甲', sources: ['T4:r1'] });
      const i2 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, { name: '故障心得乙', when: '时机乙', body: '内容乙', sources: ['T4:r2'] });
      assert.ok(i1.ok && i2.ok);
      assert.equal(ctx._tmCaptureCommittedWorldSnapshotFromLive('turn-4-base'), true);
      ctx.GM.treasury = 777; // unrelated live mid-turn draft must never leak
      return {
        ctx, i1, i2, desktopWrites, canonicalWrites,
        getAttempts: () => saveAttempts,
        waitForAttempt,
        setFailAlways: (v) => { failAlways = !!v; },
        closeFlush: () => closeFlushCallback({ reason: 'window-close' })
      };
    }

    // 5A: First canonical write throws once; wait for background retry to finish, then close -> both slots succeed!
    {
      const f = makeFailureFixture('once');
      assert.equal(f.ctx._deleteRefereeInsight(f.i1.insight.id).ok, true);
      for (let spin = 0; f.canonicalWrites.length < 1 && spin < 120; spin++) {
        await new Promise((r) => setTimeout(r, 15));
      }
      assert.equal(f.getAttempts(), 2, 'transient 1st failure automatically retried once and succeeded in background');
      assert.equal(f.canonicalWrites.length, 1, 'canonical autosave+slot_0 succeeded on retry');
      const closeRes = await f.closeFlush();
      assert.equal(closeRes.ok, true, 'close succeeds after retry committed both canonical slots');
      assert.equal(f.canonicalWrites[0].ids.join(','), 'autosave,slot_0');
      assert.equal(f.canonicalWrites[0].states[0].GM._refereeInsights.length, 1);
      assert.equal(f.canonicalWrites[0].states[0].GM._refereeInsights[0].id, f.i2.insight.id);
      assert.equal(f.canonicalWrites[0].states[0].GM.treasury, 100, 'retry must not sweep live draft treasury=777');
      assert.equal(f.desktopWrites[f.desktopWrites.length - 1].gameState._refereeInsights.length, 1);
      assert.equal(f.desktopWrites[f.desktopWrites.length - 1].gameState.treasury, 100);
    }

    // 5B: First canonical write throws once; close immediately after 1st failure settles (before 100ms retry timer) -> close drives retry cleanly!
    {
      const f = makeFailureFixture('once');
      const attempt1Hit = f.waitForAttempt(1);
      assert.equal(f.ctx._deleteRefereeInsight(f.i1.insight.id).ok, true);
      await attempt1Hit;
      // Let attempt #1 rejection settle through drainInsightsCanonical finally without waiting for the 100ms retry timer
      for (let i = 0; i < 6; i++) await Promise.resolve();
      assert.equal(f.getAttempts(), 1, '1st canonical write failed');
      assert.equal(f.canonicalWrites.length, 0);
      const closeRes = await f.closeFlush();
      assert.equal(closeRes.ok, true, 'close handshake immediately retries pending failed request and succeeds');
      assert.equal(f.getAttempts(), 2);
      assert.equal(f.canonicalWrites.length, 1);
      assert.equal(f.canonicalWrites[0].states[0].GM._refereeInsights.length, 1);
      assert.equal(f.canonicalWrites[0].states[0].GM.treasury, 100);
    }

    // 5C: Persistent canonical write failure -> background retries stay bounded, desktop mirror may succeed,
    //     yet close MUST return ok:false (never false success); once storage recovers, next close succeeds!
    {
      const f = makeFailureFixture('always');
      const attempt2Hit = f.waitForAttempt(2);
      assert.equal(f.ctx._deleteRefereeInsight(f.i1.insight.id).ok, true);
      await attempt2Hit;
      await new Promise((r) => setTimeout(r, 160));
      assert.equal(f.getAttempts(), 2, 'background retries MUST be bounded (no infinite retry loop)');
      assert.equal(f.canonicalWrites.length, 0, 'no canonical slot write succeeded');
      // Even if desktop recovery mirror already wrote successfully, close MUST NOT claim success!
      const desktopTick = await f.ctx._tmRunDesktopAutoSaveTick({ force: true });
      assert.equal(desktopTick.ok, true);
      assert.ok(f.desktopWrites.length >= 1, 'desktop recovery mirror updated');

      const closeFail1 = await f.closeFlush();
      assert.equal(closeFail1.ok, false, 'close MUST NOT report success when canonical insight write failed');
      assert.equal(closeFail1.code, 'background-save-flush-failed');
      assert.match(String(closeFail1.reason || ''), /simulated-idb-write-error/);
      assert.equal(f.getAttempts(), 3, 'close performs at most 1 bounded final recovery attempt');
      assert.equal(f.canonicalWrites.length, 0);

      // A second close attempt while storage is still broken MUST still fail cleanly
      const closeFail2 = await f.closeFlush();
      assert.equal(closeFail2.ok, false, 'repeated close while storage broken still refuses false success');
      assert.equal(f.getAttempts(), 4);

      // Once storage recovers, closing again commits both canonical slots cleanly without leaking live draft
      f.setFailAlways(false);
      const closeRecovered = await f.closeFlush();
      assert.equal(closeRecovered.ok, true, 'after storage recovers, close commits failed insight edit cleanly');
      assert.equal(f.canonicalWrites.length, 1);
      assert.equal(f.canonicalWrites[0].ids.join(','), 'autosave,slot_0');
      assert.equal(f.canonicalWrites[0].states[0].GM._refereeInsights.length, 1);
      assert.equal(f.canonicalWrites[0].states[0].GM._refereeInsights[0].id, f.i2.insight.id);
      assert.equal(f.canonicalWrites[0].states[0].GM.treasury, 100, 'recovered close write must not leak live draft treasury=777');
    }

    // 5D: Stale failure from a previous world (after load/turn change) MUST NOT block closing the new world
    {
      const f = makeFailureFixture('always');
      const attempt2Hit = f.waitForAttempt(2);
      assert.equal(f.ctx._deleteRefereeInsight(f.i1.insight.id).ok, true);
      await attempt2Hit;
      for (let i = 0; i < 6; i++) await Promise.resolve();
      assert.equal(f.getAttempts(), 2);
      // Advance to a new loaded world / turn and commit its snapshot
      f.ctx._tmLoadGen++;
      f.ctx.GM.turn = 5;
      f.ctx.GM.treasury = 250;
      assert.equal(f.ctx._tmCaptureCommittedWorldSnapshotFromLive('turn-5-loaded'), true);
      const closeNewWorld = await f.closeFlush();
      assert.equal(closeNewWorld.ok, true, 'stale insight failure from previous world must not block closing the new world');
      assert.equal(f.getAttempts(), 2, 'stale failed request must not write to the new world');
    }
  });

  await test('2. 新界面典章设置：玩法页展示新裁判开关、上限与本局心得列表，点击删除与清空即时同步', async () => {
    const { ctx } = bootLegacyRuntime();
    for (const rel of ['tm-timeline.js', 'tm-actor-mind.js', 'tm-actor-inbox.js', 'tm-actors.js']) vm.runInContext(fs.readFileSync(path.join(WEB, rel), 'utf8'), ctx, { filename: rel });
    const a1 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, {
      name: '赈灾实拨核验',
      when: '灾荒开仓放粮时',
      body: '只按有实拨回执的条目计入已办。',
      sources: ['T4:r3']
    });
    const a2 = ctx.TM.Referee.Prompt.addInsight(ctx.GM, ctx.P, {
      name: '同名官职按号查',
      when: '朝中出现同名官员时',
      body: '任免与传书一律传稳定人物编号。',
      sources: ['T4:r5']
    });
    assert.ok(a1.ok && a2.ok);

    const head = new MiniNode('head');
    const body = new MiniNode('body');
    const doc = {
      head, body,
      createElement: (tag) => new MiniNode(tag),
      getElementById: () => null,
      querySelector: (sel) => body.querySelector(sel),
      querySelectorAll: (sel) => body.querySelectorAll(sel)
    };
    const prevWin = global.window;
    const prevDoc = global.document;
    const prevNode = global.Node;
    const prevLS = global.localStorage;
    const prevSetTimeout = global.setTimeout;
    const prevRAF = global.requestAnimationFrame;
    const prevGCS = global.getComputedStyle;

    global.Node = MiniNode;
    global.document = doc;
    global.localStorage = ctx.localStorage;
    global.setTimeout = () => 0;
    global.requestAnimationFrame = () => 0;
    global.getComputedStyle = () => ({ transitionDuration: '0s', getPropertyValue: () => '' });
    ctx.addEventListener = () => {};
    ctx.removeEventListener = () => {};
    ctx.document = doc;
    ctx.matchMedia = () => ({ matches: false });
    ctx.navigator = { userAgent: 'node' };
    global.window = ctx;

    try {
      const cfgMod = await import(pathToFileURL(path.join(WEB, 'ui', 'adapter', 'config.js')).href);
      // Verify adapter state & rehearsal guard
      assert.equal(cfgMod.referee().enabled, false);
      assert.equal(cfgMod.referee().insights.length, 2);

      // Mount actual New UI settings screen on tab='play'
      const settingsMod = await import(pathToFileURL(path.join(WEB, 'ui', 'screens', 'settings.js')).href);
      const j = settingsMod.openSettings({ tab: 'play' });

      // Toggle referee mode ON via real checkbox in DOM
      const modeInput = body.querySelector('[data-referee-mode-toggle="1"] input');
      assert.ok(modeInput, 'New UI play tab must render referee mode toggle');
      assert.equal(modeInput.checked, false, 'toggle starts unchecked by default');
      modeInput.checked = true;
      modeInput.dispatch('change');
      assert.equal(ctx.P.conf.refereeModeEnabled, true);
      assert.equal(cfgMod.referee().enabled, true);

      const boxes = body.querySelectorAll('[data-referee-limit]');
      assert.deepEqual(boxes.map((x) => [x.dataset.refereeLimit, x.value]), [['calls', '0'], ['tokens', '0'], ['minutes', '0']]);
      boxes[1].value = '80'; boxes[1].dispatch('change');
      assert.equal(ctx.P.conf.refereeTokenCap, 80); assert.equal(cfgMod.referee().limits.tokens, 80);
      boxes[1].value = '0'; boxes[1].dispatch('change');
      assert.equal(cfgMod.referee().limits.tokens, 0);
      // 人物自己动（演2）：缺省关，开了存下；保底逐样改，越界的收回来；旧界面那一份照着同一处读
      const actorsInput = body.querySelector('[data-actors-toggle="1"] input');
      assert.equal(actorsInput.checked, false, 'actors switch starts off');
      actorsInput.checked = true;
      actorsInput.dispatch('change');
      assert.equal(ctx.P.conf.actorsEnabled, true);
      const floorBox = body.querySelector('[data-actor-floor="奏疏"]');
      assert.equal(floorBox.value, '2', '奏疏缺省每三十日两道');
      floorBox.value = '99';
      floorBox.dispatch('change');
      assert.equal(floorBox.value, '10'); assert.equal(ctx.TM.Actors.floors()['奏疏'], 10); assert.equal(ctx.TM.Actors.floors()['来信'], 0);
      const oldPanel = ctx._renderActorSettingsHtml();
      assert.match(oldPanel, /id="s-actors-enabled" checked/); assert.match(oldPanel, /data-actor-floor="奏疏" min="0" max="10" value="10"/);

      // Verify both insights rendered
      let items = body.querySelectorAll('[data-referee-insight-id]');
      assert.equal(items.length, 2, 'both insights rendered in New UI settings');

      // Click single delete button on a1
      const delBtn = body.querySelector(`[data-delete-referee-insight="${a1.insight.id}"]`);
      assert.ok(delBtn, 'delete button rendered for insight 1');
      delBtn.click();
      items = body.querySelectorAll('[data-referee-insight-id]');
      assert.equal(items.length, 1, 'insight 1 removed from DOM immediately');
      assert.equal(items[0].dataset.refereeInsightId, a2.insight.id);
      assert.equal(ctx.GM._refereeInsights.length, 1);

      // Click clear-all button
      const clearBtn = body.querySelector('[data-referee-insights-clear="1"]');
      assert.ok(clearBtn, 'clear-all button rendered when insights exist');
      clearBtn.click();
      items = body.querySelectorAll('[data-referee-insight-id]');
      assert.equal(items.length, 0, 'all insights cleared from DOM');
      assert.equal(ctx.GM._refereeInsights.length, 0);

      // Turn referee mode back OFF
      const modeInput2 = body.querySelector('[data-referee-mode-toggle="1"] input');
      modeInput2.checked = false;
      modeInput2.dispatch('change');
      assert.equal(ctx.P.conf.refereeModeEnabled, false);

      // Verify offline rehearsal isolation blocks toggling
      ctx.TM.RefereeRehearsalStorage = { name: 'rehearsal-slot' };
      const blocked = cfgMod.setRefereeEnabled(true);
      assert.equal(blocked.ok, false, 'offline rehearsal cannot mutate normal referee toggle');
      assert.equal(ctx.P.conf.refereeModeEnabled, false);
      delete ctx.TM.RefereeRehearsalStorage;
      if (j && typeof j.close === 'function') j.close();
    } finally {
      global.window = prevWin;
      global.document = prevDoc;
      global.Node = prevNode;
      global.localStorage = prevLS;
      global.setTimeout = prevSetTimeout;
      global.requestAnimationFrame = prevRAF;
      global.getComputedStyle = prevGCS;
    }
  });

  console.log(`\n[smoke-referee-settings-ui] PASS ${passed} suites`);
}

main().catch((err) => {
  console.error(err && err.stack || err);
  process.exitCode = 1;
});
