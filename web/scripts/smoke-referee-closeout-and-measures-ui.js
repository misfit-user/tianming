#!/usr/bin/env node
// scripts/smoke-referee-closeout-and-measures-ui.js
// 推演两分·刀 B 端到端与对抗边界回归：
//   1. 正式裁判结案公开投影、混合并案防泄密、未核必审面与留案待续持久化 + 篡改防护 + 存档往返
//   2. 旧版界面（史记列表、旧档 HTML 兜底重建、关键标签、单回/全史导出、试验态隔离、关键词检索防泄密）
//   3. 非元首视角正式裁判落入个人年谱（GM._personalAnnals）并附带脱敏 refereeCloseout
//   4. 新版界面（select.annal/annals、archive.catalog、annals/archive 真实 DOM 与抄录本库）
//   5. 自定义记量（TM.Referee.Measures）在旧版全部变量与新版诸般数目中的专组展示、势力归属解析、检索、隐藏变量过滤与存档往返
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { boot } = require('./lib-referee-stub');

const WEB = path.resolve(__dirname, '..');

const BEFORE = [
  'tm-sim-time.js',
  'tm-timeline.js',
  'tm-clock.js',
  'tm-mechanics-world.js',
  'tm-matters.js',
  'tm-office-holder-state.js',
  'tm-indices.js',
  'tm-player-possess.js',
  'tm-seat.js',
  'tm-perspective-infer.js',
  'tm-office-system.js',
  'tm-huji-engine.js',
  'tm-start-contracts.js',
  'tm-start-world.js',
  'tm-ai-change-pathutils.js',
  'tm-ai-change-army.js',
  'tm-ai-change-narrative.js',
  'generated/tm-ai-change-applier.bundle.js',
  'tm-ai-apply-deaths.js',
  'tm-endturn-agent-read-tools.js',
  'tm-turn-ledger-facts.js',
  'tm-endturn-mode-contract.js',
  'tm-endturn-validity.js',
  'tm-endturn-reliability.js'
];

const AFTER = [
  'tm-referee-writes.js',
  'tm-referee-write-death.js',
  'tm-referee-measures.js',
  'tm-referee-write-timeline.js',
  'tm-referee-write-message.js',
  'tm-referee-write-fallback.js',
  'tm-referee-read-tools.js',
  'tm-referee-prompt.js',
  'tm-referee-casebook.js',
  'tm-referee-harness.js',
  'tm-referee-history.js',
  'tm-endturn-core.js',
  'tm-endturn-render.js',
  'tm-save-stable-id-migration.js',
  'tm-save-world-validation.js',
  'tm-save-lifecycle.js',
  'tm-shiji-qiju-ui.js',
  'tm-utils.js',
  'tm-topbar-vars.js'
];

let pass = 0;
let fail = 0;

async function test(name, fn) {
  try {
    await fn();
    pass++;
    console.log('PASS ' + name);
  } catch (e) {
    fail++;
    console.error('FAIL ' + name + ': ' + (e && e.stack || e));
  }
}

function makeWorld(opts = {}) {
  const nonSov = opts.nonSovereign === true;
  const gm = {
    turn: 3,
    simDay: 60,
    sid: 'test-slice-b',
    _campaignId: 'camp-slice-b',
    _timelineId: 'tl-slice-b',
    saveName: 'slice-b-save',
    playerCharacterId: nonSov ? 'c-a' : 'c-lord',
    playerInfo: nonSov
      ? { characterId: 'c-a', characterName: '沈甲', factionId: 'f-a', factionName: '甲朝', role: 'official' }
      : { characterId: 'c-lord', characterName: '甲君', factionId: 'f-a', factionName: '甲朝', role: 'emperor' },
    facs: [
      { id: 'f-a', name: '甲朝', isPlayer: true, leaderId: 'c-lord', leader: '甲君', strength: 70, economy: 65, treasury: { money: 10000 } },
      { id: 'f-b', name: '乙国', isPlayer: false, leaderId: 'c-b', leader: '周乙', strength: 62, economy: 55, treasury: { money: 9000 } }
    ],
    chars: [
      { id: 'c-lord', name: '甲君', isPlayer: !nonSov, alive: true, faction: '甲朝', officialTitle: '君主', role: 'emperor', loyalty: 100, location: '京师' },
      { id: 'c-a', name: '沈甲', isPlayer: nonSov, alive: true, faction: '甲朝', officialTitle: '边城巡抚', rank: '从二品', loyalty: 75, location: '边城' },
      { id: 'c-b', name: '周乙', alive: true, faction: '乙国', officialTitle: '主将', loyalty: 78, location: '北塞' }
    ],
    armies: [
      { id: 'a-1', name: '边镇军', faction: '甲朝', commander: '沈甲', soldiers: 10000, morale: 75, supply: 80, location: '边城' }
    ],
    parties: [{ id: 'p-1', name: '清流', influence: 48, cohesion: 60 }],
    classes: [{ id: 'cl-1', name: '士绅', satisfaction: 55, influence: 60 }],
    items: [],
    vars: {
      '边防戒备': { value: 60, min: 0, max: 100, unit: '点', description: '边关常规戒备程度' },
      '军需余粮': { value: 120, unit: '石', description: '转运司临时余粮' },
      '内部暗线计数': { value: 9, hidden: true, description: '绝不可暴露给玩家的暗线标记' },
      '密谋进度': { value: 3, visibility: 'secret', description: '禁中隐秘进度' }
    },
    adminHierarchy: {
      player: { faction: '甲朝', divisions: [{ id: 'd-1', name: '边城', governor: '沈甲', governorId: 'c-a', population: 40000, prosperity: 55, children: [] }] }
    },
    provinceStats: { '边城': { governor: '沈甲', prosperity: 55, minxin: 60, corruption: 20 } },
    guoku: { money: 8000, grain: 3000, cloth: 1000 },
    neitang: { money: 2000, grain: 0, cloth: 0 },
    minxin: { trueIndex: 60, revolts: [] },
    corruption: { trueIndex: 22, activeCases: [] },
    activeWars: [],
    treaties: [],
    activeDisasters: [],
    activeEdicts: [],
    activeProjects: [],
    memorials: [
      { id: 'mem-river', from: '沈甲', title: '巡抚请增河工款', matterKey: 'shared-mix', status: 'pending', content: '河道淤塞，乞增拨款。' }
    ],
    currentIssues: [],
    evtLog: [],
    shijiHistory: [
      {
        turn: 1,
        time: '某朝三年正月',
        szjTitle: '传统旧史一卷',
        turnSummary: '传统推演所得旧史。',
        shilu: '正史记旧回。',
        shizhengji: '旧回合无裁判结案。'
      }
    ],
    _turnReport: [],
    turnChanges: { variables: [], characters: [] },
    _aiMemory: [],
    _edictTracker: [],
    _playerDirectives: []
  };
  const p = {
    conf: { refereeModeEnabled: true, refereeMeasureCap: 100 },
    ai: { key: 'stub-key' },
    time: { year: 1627, startMonth: 1, startDay: 1, daysPerTurn: 30 },
    variables: [{ name: '边防戒备', unit: '点', description: '边关常规戒备程度' }],
    scenarios: [{ id: 'test-slice-b', name: '测试朝代', era: '某朝三年' }],
    playerInfo: Object.assign({}, gm.playerInfo)
  };
  return { gm, p };
}

function makeAllVarsDom() {
  const modal = { id: 'all-vars-overlay', className: '', style: {}, _cls: new Set(), classList: null, addEventListener() {} };
  modal.classList = {
    add(c) { modal._cls.add(c); },
    remove(c) { modal._cls.delete(c); },
    contains(c) { return modal._cls.has(c); }
  };
  const body = { id: 'all-vars-body', innerHTML: '', _cards: [] };
  const search = { id: 'all-vars-search', value: '' };
  const shijiList = { id: 'shiji-list', innerHTML: '' };
  const byId = {
    'launch': { style: {} },
    'bar-vars': { addEventListener() {} },
    'all-vars-overlay': modal,
    'all-vars-body': body,
    'all-vars-search': search,
    'shiji-list': shijiList
  };
  const downloads = [];
  const doc = {
    body: { appendChild() {} },
    addEventListener() {},
    removeEventListener() {},
    getElementById(id) { return byId[id] || null; },
    querySelectorAll(sel) {
      if (sel === '.all-vars-card' || sel === '#all-vars-body .all-vars-card') {
        if (!body._cards.length && body.innerHTML) {
          const re = /data-vname="([^"]*)"/g;
          let m;
          while ((m = re.exec(body.innerHTML)) !== null) {
            const v = m[1];
            body._cards.push({ dataset: { vname: v }, getAttribute(k) { return k === 'data-vname' ? v : null; }, style: { display: '' } });
          }
        }
        return body._cards;
      }
      return [];
    },
    createElement() {
      const a = { href: '', download: '', click() { downloads.push({ href: this.href, download: this.download }); } };
      return a;
    }
  };
  return { byId, doc, downloads };
}

function setupClassic(opts = {}) {
  const { gm, p } = makeWorld(opts);
  const { byId, doc, downloads } = makeAllVarsDom();
  const toasts = [];
  const clipboardWrites = [];
  const c = boot('https://example.invalid/v1/messages', {
    before: BEFORE,
    after: AFTER,
    globals: {
      GM: gm,
      P: p,
      document: doc,
      addEventListener() {},
      removeEventListener() {},
      setInterval() { return 0; },
      clearInterval() {},
      localStorage: { _m: {}, getItem(k) { return this._m[k] ?? null; }, setItem(k, v) { this._m[k] = String(v); }, removeItem(k) { delete this._m[k]; } },
      navigator: {
        clipboard: {
          writeText(text) { clipboardWrites.push(text); return Promise.resolve(); }
        }
      },
      addEB(type, text) { gm.evtLog.push({ turn: gm.turn, type, text }); },
      SettlementPipeline: { register() {} },
      EndTurnHooks: { register() {}, registerFragment() {} },
      GameHooks: { on() {}, emit() {} },
      initDataListeners() {},
      checkPersonalityEvolution() {},
      findCharByName(n) { return gm.chars.find((x) => x.name === n) || null; },
      findScenarioById(id) { return p.scenarios.find((s) => s.id === id) || null; },
      saveP() {},
      toast(m) { toasts.push(m); },
      _dbg() {},
      _$(id) { return byId[id] || null; },
      escHtml(text) {
        return String(text == null ? '' : text)
          .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      },
      deepClone: structuredClone,
      _safeClone: structuredClone,
      ChronicleSystem: { addMonthDraft() {}, serialize() { return null; }, deserialize() {} },
      generateMemorials() {},
      getTSText(t) { return '某朝三年第' + t + '月'; },
      calcDateFromTurn(turn) { return { adYear: 1627 + Math.floor((turn - 1) / 12), lunarMonth: ((turn - 1) % 12) + 1 }; },
      _getDaysPerTurn() { return 30; },
      showTurnResult() {},
      fetch() { throw new Error('测试禁止真实网络请求'); }
    }
  });
  c._testIO = { byId, downloads, toasts, clipboardWrites };
  return c;
}

// 供新前端（ESM）实跑的轻量假 DOM（支持 h()、replaceChildren、juan()、querySelector/All、事件派发）
function makeEsmDom() {
  class FakeClassList {
    constructor(el) { this._el = el; this._set = new Set(); }
    add(...xs) { xs.forEach((x) => { if (x) this._set.add(x); }); }
    remove(...xs) { xs.forEach((x) => this._set.delete(x)); }
    contains(x) { return this._set.has(x); }
    toggle(x, force) {
      if (force === undefined) {
        if (this._set.has(x)) { this._set.delete(x); return false; }
        this._set.add(x); return true;
      }
      if (force) { this._set.add(x); return true; }
      this._set.delete(x); return false;
    }
    toString() { return [...this._set].join(' '); }
  }
  function matchSimple(el, sel) {
    if (!el || typeof el === 'string') return false;
    let s = sel.trim();
    const attrMatches = [];
    s = s.replace(/\[([^\]=]+)(?:="([^"]*)")?\]/g, (_, k, v) => { attrMatches.push([k.trim(), v]); return ''; });
    const parts = s.split('.');
    const tag = parts[0];
    const classes = parts.slice(1).filter(Boolean);
    if (tag && el.tagName.toLowerCase() !== tag.toLowerCase()) return false;
    for (const cls of classes) if (!el.classList.contains(cls)) return false;
    for (const [k, v] of attrMatches) {
      const got = k.startsWith('data-')
        ? el.dataset[k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())]
        : el.attributes[k];
      if (v === undefined) { if (got == null) return false; }
      else if (String(got) !== v) return false;
    }
    return true;
  }
  function matchSelector(el, sel) {
    const chain = sel.trim().split(/\s*>\s*|\s+/).filter(Boolean);
    if (!chain.length) return false;
    if (!matchSimple(el, chain[chain.length - 1])) return false;
    let cur = el.parentNode;
    for (let i = chain.length - 2; i >= 0; i--) {
      let hit = false;
      while (cur) {
        if (matchSimple(cur, chain[i])) { hit = true; cur = cur.parentNode; break; }
        cur = cur.parentNode;
      }
      if (!hit) return false;
    }
    return true;
  }
  const downloads = [];
  class FakeEl {
    constructor(tag) {
      this.tagName = String(tag || 'div').toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.classList = new FakeClassList(this);
      this.dataset = {};
      this.attributes = {};
      this.listeners = {};
      this.value = '';
      this.disabled = false;
      this.scrollTop = 0;
      this.offsetTop = 0;
      this.offsetHeight = 20;
      this.style = {
        _vars: {},
        setProperty(k, v) { this._vars[k] = String(v); },
        getPropertyValue(k) { return this._vars[k] || ''; }
      };
    }
    set className(v) {
      this.classList = new FakeClassList(this);
      String(v || '').split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c));
    }
    get className() { return this.classList.toString(); }
    set title(v) { this.attributes.title = String(v); }
    get title() { return this.attributes.title || ''; }
    get previousElementSibling() {
      if (!this.parentNode) return null;
      const kids = this.parentNode.children.filter((c) => typeof c !== 'string');
      const idx = kids.indexOf(this);
      return idx > 0 ? kids[idx - 1] : null;
    }
    get textContent() {
      return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
    }
    set textContent(v) {
      this.children = [String(v == null ? '' : v)];
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k.startsWith('data-')) {
        this.dataset[k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] = String(v);
      }
    }
    getAttribute(k) { return this.attributes[k] ?? null; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    removeEventListener(type, fn) {
      const list = this.listeners[type];
      if (!list) return;
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    }
    append(...nodes) {
      for (const n of nodes) {
        if (n == null || n === false) continue;
        if (typeof n === 'string' || typeof n === 'number') this.children.push(String(n));
        else { n.parentNode = this; this.children.push(n); }
      }
    }
    appendChild(n) { this.append(n); return n; }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    remove() {
      if (!this.parentNode) return;
      const i = this.parentNode.children.indexOf(this);
      if (i >= 0) this.parentNode.children.splice(i, 1);
      this.parentNode = null;
    }
    click() {
      if (this.tagName === 'A') downloads.push({ href: this.href || this.attributes.href || '', download: this.download || this.attributes.download || '' });
      this.dispatch('click');
    }
    dispatch(type, extra = {}) {
      const ev = Object.assign({ target: this, stopPropagation() {}, preventDefault() {} }, extra);
      if (typeof this['on' + type] === 'function') this['on' + type](ev);
      for (const fn of this.listeners[type] || []) fn(ev);
    }
    focus() {}
    scrollTo() {}
    scrollIntoView() {}
    getBoundingClientRect() { return { width: 800, height: 400, top: 0, bottom: 100, left: 0, right: 800 }; }
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const c of node.children) {
          if (typeof c === 'string') continue;
          if (matchSelector(c, sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const htmlEl = new FakeEl('html');
  const bodyEl = new FakeEl('body');
  htmlEl.append(bodyEl);
  const doc = {
    documentElement: htmlEl,
    body: bodyEl,
    createElement(tag) { return new FakeEl(tag); },
    createTextNode(t) { return String(t); },
    getElementById() { return null; },
    querySelector(sel) { return htmlEl.querySelector(sel); },
    querySelectorAll(sel) { return htmlEl.querySelectorAll(sel); }
  };
  return { FakeEl, doc, downloads };
}

function copyTree(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, ent.name);
    const d = path.join(dstDir, ent.name);
    if (ent.isDirectory()) copyTree(s, d);
    else if (ent.isFile() && ent.name.endsWith('.js')) fs.copyFileSync(s, d);
  }
}

(async () => {
  const esmDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-sliceb-esm-'));
  let sharedWorld = null;
  let sharedEsmWin = null;

  try {
    fs.writeFileSync(path.join(esmDir, 'package.json'), '{"type":"module"}');
    copyTree(path.join(WEB, 'ui'), path.join(esmDir, 'ui'));
    fs.mkdirSync(path.join(esmDir, 'vendor/opencc'), { recursive: true });
    fs.copyFileSync(path.join(WEB, 'vendor/opencc/s2t.js'), path.join(esmDir, 'vendor/opencc/s2t.js'));

    // =========================================================================
    // 1. 正式裁判结案公开投影、混合并案防泄密、留案待续、篡改防护与存档往返
    // =========================================================================
    await test('1. 正式裁判结案投影 + 混合并案防泄密 + 篡改拦截 + 存档往返完整保真', async () => {
      const c = setupClassic();

      // 写入一条真实到期隐秘时间线项，并推进使其进入待核回案（listPendingReview）
      const schRes = c.TM.Timeline.schedule(c.GM, {
        title: '绝密·禁中谋变密议',
        kind: 'deadline',
        day: c.GM.simDay,
        visibility: 'hidden',
        summary: '绝密计划不可进入公开结案'
      });
      assert.equal(schRes.ok, true, '隐秘排期登记应成功');
      c.TM.Timeline.advanceToDay(c.GM, c.GM.simDay);
      assert.ok(c.TM.Timeline.listPendingReview(c.GM).some((r) => r.title === '绝密·禁中谋变密议'), '隐秘排期应进入待核回案');

      // 先核验 Casebook.assemble 混合并案（隐秘项排在已知项之前且共享 keys）绝不泄出隐秘标题
      const preAsm = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        edicts: { military: '整顿北疆边屯' },
        extraItems: [
          { kind: 'engine', from: '引擎', known: false, title: '密谋暗算边帅', keys: ['matter:shared-mix'], note: '绝密内幕' },
          { kind: 'matter', from: '奏疏', known: true, title: '巡抚请增河工款', keys: ['matter:shared-mix'], note: '河道淤塞乞增拨款' }
        ]
      });
      const mixed = preAsm.docket.items().find((it) => Array.isArray(it.keys) && it.keys.includes('matter:shared-mix'));
      assert.ok(mixed, '混合并案应成功按共享键合并');
      assert.equal(mixed.known, true, '含玩家已知事源的混合并案应标 known=true');
      assert.match(mixed.title, /^巡抚请增河工款/, '混合并案 head.title 必须选已知源，绝不泄出 hidden 标题');
      assert.doesNotMatch(mixed.title, /密谋暗算/);

      // 登记两条自定义记量：一条归属全局，一条归属势力 ID（f-a），并在后续回合变更验证 updatedTurn
      const r1 = c.TM.Referee.Measures.register(c.GM, c.P, {
        name: '冬防薪炭', value: 900, min: 0, max: 2000, unit: '件',
        owner: '全局', description: '边镇越冬炭薪储备', reason: '现有库账未单列薪炭'
      });
      assert.equal(r1.ok, true, '全局自定义记量登记成功');
      const r2 = c.TM.Referee.Measures.register(c.GM, c.P, {
        name: '河道疏浚度', value: 30, min: 0, max: 100, unit: '点',
        owner: 'f-a', description: '黄河险工整治进度', reason: '记录河工阶段性进度'
      });
      assert.equal(r2.ok, true, '势力归属自定义记量登记成功');

      // 跑完整正式裁判：1 轮触发调用上限 → 玩家选「就此收束（wrap-up）」 + 史官抛错触发确定性兜底成史
      let refCallCount = 0;
      const stubCall = async (conv) => {
        const sys = String(conv.system || '');
        if (/独立史官/.test(sys)) throw new Error('stub-historian-down');
        refCallCount++;
        if (refCallCount === 1) {
          return {
            ok: true, stop: 'tool_use', usage: { input: 20, output: 15 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [{ id: 'tc1', name: 'write_public_note', input: { text: '边城冬防炭薪如期筹齐，河工奏请留待下期议决。', category: '朝政' } }]
            }
          };
        }
        return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
      };
      const ctx = { input: { edicts: { military: '整顿北疆边屯' } }, results: {}, meta: { aiMode: 'referee' } };
      await c.TM.Referee.Harness.run(ctx, {
        call: stubCall,
        limits: { calls: 1 },
        onPause: async () => ({ action: 'wrap-up' })
      });

      const out = ctx.results.refereeCloseout;
      assert.ok(out, 'Harness 应输出 refereeCloseout');
      assert.equal(out.wrapped, true, 'wrap-up 标记应为 true');
      assert.equal(out.historianFallback, true, '史官抛错兜底标记应为 true');
      assert.ok(out.unverifiedFacets.length > 0 && Array.isArray(out.unverifiedFacetDetails), '应记录未核必审面详情');
      assert.ok(out.deferredVisible.length >= 1, '玩家已知未结事项应进入 deferredVisible');
      assert.ok(out.deferredVisible.some((d) => /河工|边屯/.test(d.title)), 'deferredVisible 应含玩家已知事目');
      assert.doesNotMatch(JSON.stringify(out), /绝密·禁中谋变密议|密谋暗算边帅/, 'refereeCloseout 绝不可泄漏隐秘标题或内幕');

      // 篡改防护：伪造无同事务证明的 referee-formal-receipts 必须抛错
      const args = c.TM.Endturn.Validity.renderArgs(ctx);
      assert.throws(
        () => c._endTurn_finalizeRecords(...args.slice(0, -1), { source: 'referee-formal-receipts', refereeReceipts: [] }),
        /同事务公开回执/
      );

      // 正常正式落账
      c.GM.turn += 1; // 对齐 _endTurn_finalizeRecords 写入 GM.turn - 1
      c._endTurn_finalizeRecords(...args);
      const row = c.GM.shijiHistory[c.GM.shijiHistory.length - 1];
      assert.equal(row.generatedBy, 'endturn.referee-formal-receipts');
      assert.ok(row.refereeCloseout, '正式裁判史录必须持久化 refereeCloseout');
      assert.equal(row.refereeCloseout.wrapped, true);
      assert.equal(row.refereeCloseout.historianFallback, true);
      assert.ok(row.refereeCloseout.unverifiedFacets.length > 0);
      assert.ok(row.refereeCloseout.deferredVisible.some((d) => /河工|边屯/.test(d.title)));
      assert.doesNotMatch(JSON.stringify(row), /绝密·禁中谋变密议|密谋暗算边帅/, '落入 shijiHistory 的整条史录零泄密');
      assert.match(row.html, /class="tr-referee-box"/, '正式裁判史记弹窗 HTML 应含结案区');
      assert.match(row.html, /本期以下必审面未获核验/, 'HTML 应含未核必审面提示');
      assert.match(row.html, /本期留案待续/, 'HTML 应含已知留案待续');
      assert.doesNotMatch(row.html, /绝密·禁中谋变密议|密谋暗算边帅/);

      // 在后续回合更新其中一条记量（验证 createdTurn=3 vs updatedTurn=5）
      c.GM.turn = 5;
      c.GM.vars['裁判量·河道疏浚度'].value = 68;
      c.TM.Referee.Measures.touch(c.GM, '河道疏浚度');
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].createdTurn, 3);
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].updatedTurn, 5);

      // 真实 _buildSaveState → JSON 往返 → _restoreSavedFields
      const saved = c._buildSaveState({ detach: true });
      const roundtripped = JSON.parse(JSON.stringify(saved));
      c.GM = roundtripped.GM;
      c.P = roundtripped.P;
      c._restoreSavedFields();

      const restoredRow = c.GM.shijiHistory[c.GM.shijiHistory.length - 1];
      assert.equal(JSON.stringify(restoredRow.refereeCloseout), JSON.stringify(row.refereeCloseout), '存档往返后 refereeCloseout 应逐字段一致');
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].originKind, 'referee-register');
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].value, 68);
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].owner, 'f-a');
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].createdTurn, 3);
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].updatedTurn, 5);
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].reason, '记录河工阶段性进度');

      sharedWorld = { gm: structuredClone(c.GM), p: structuredClone(c.P) };
    });

    // =========================================================================
    // 2. 旧版界面（史记列表、兜底重建、关键标签、导出、试验态隔离、泄密拦截）
    // =========================================================================
    await test('2. 旧版界面史记卡片、无 html 重建、导出与试验态/隐秘项隔离', async () => {
      const c = setupClassic();
      c.GM = structuredClone(sharedWorld.gm);
      c.P = structuredClone(sharedWorld.p);

      // 追加一条「试验态」史录并故意塞入带机密的假 refereeCloseout（验证旧 UI 绝不展示/导出）
      c.GM.shijiHistory.push({
        turn: 4,
        time: '某朝三年四月',
        generatedBy: 'endturn.referee-receipts',
        szjTitle: '裁判试验回',
        shizhengji: '裁判试验回执正文。',
        refereeCloseout: {
          badge: '不应显示的试验徽章',
          unverifiedFacets: [{ id: 'f1', title: '试验必审面' }],
          deferredVisible: [{ title: '试验泄密项', reason: '绝不可露出' }],
          wrapped: true
        }
      });
      // 追加一条仅含 known:false 畸形留案的条目（验证不渲染空留案框）
      c.GM.shijiHistory.push({
        turn: 5,
        time: '某朝三年五月',
        generatedBy: 'endturn.referee-formal-receipts',
        szjTitle: '隐秘留案防漏回',
        shizhengji: '正文。',
        refereeCloseout: {
          badge: '已核结 2/2 件',
          unverifiedFacets: [],
          deferredVisible: [{ title: '非法偷渡暗事', known: false }],
          wrapped: true
        }
      });

      c.renderShijiList(true);
      const listHtml = c._testIO.byId['shiji-list'].innerHTML;
      assert.match(listHtml, /class="sj-referee-row"/, '正式裁判卡片应展示结案条');
      assert.match(listHtml, /未核必审面/, '卡片应提示未核必审面数');
      assert.match(listHtml, /留案待续/, '卡片应提示已知留案数');
      assert.match(listHtml, /就此收束/, '卡片应提示就此收束');
      assert.doesNotMatch(listHtml, /不应显示的试验徽章|试验泄密项|非法偷渡暗事/, '试验态与 known:false 绝不入旧史记列表');

      // 关键词搜索：搜已知留案命中，搜机密或试验假徽章 0 命中
      c._sjlKw = '河工';
      c.renderShijiList(true);
      assert.equal((c._testIO.byId['shiji-list'].innerHTML.match(/class="sj-card/g) || []).length, 1, '搜已知留案应精准命中 1 条');
      c._sjlKw = '非法偷渡暗事';
      c.renderShijiList(true);
      assert.equal((c._testIO.byId['shiji-list'].innerHTML.match(/class="sj-card/g) || []).length, 0, '搜 known:false 项必须 0 命中');
      c._sjlKw = '不应显示的试验徽章';
      c.renderShijiList(true);
      assert.equal((c._testIO.byId['shiji-list'].innerHTML.match(/class="sj-card/g) || []).length, 0, '搜试验态假徽章必须 0 命中');
      c._sjlKw = '';

      // 删掉正式裁判条目的 html 后，_sjlRecordHtmlByIdx 应自动重建结案区
      const formalIdx = 1;
      const trialIdx = 2;
      const hiddenOnlyIdx = 3;
      delete c.GM.shijiHistory[formalIdx].html;
      const rebuilt = c._sjlRecordHtmlByIdx(formalIdx);
      assert.match(rebuilt, /class="tr-referee-box"/, '无 html 时旧史记重建须前置结案区');
      assert.match(rebuilt, /本期以下必审面未获核验/);
      assert.match(rebuilt, /本期留案待续/);
      assert.doesNotMatch(c._sjlRecordHtmlByIdx(trialIdx), /tr-referee-box|试验泄密项/, '试验态无 html 重建绝不展示结案区');
      assert.doesNotMatch(c._sjlRecordHtmlByIdx(hiddenOnlyIdx), /tr-referee-deferred|非法偷渡暗事/, '仅含 known:false 留案时不渲染空留案块');

      // 关键标签判定
      const tFormal = c._trDetectCritical(c.GM.shijiHistory[formalIdx]);
      assert.ok(tFormal.some((t) => t.cls === 'referee-warn' && t.txt === '待核必审'), '含未核必审面应挂「待核必审」签');
      const tWrappedOnly = c._trDetectCritical(c.GM.shijiHistory[hiddenOnlyIdx]);
      assert.ok(tWrappedOnly.some((t) => t.cls === 'referee' && t.txt === '就此收束'), '无未核面但收束应挂「就此收束」签');
      const tTrial = c._trDetectCritical(c.GM.shijiHistory[trialIdx]);
      assert.equal(tTrial.some((t) => /^referee/.test(t.cls)), false, '试验态绝不挂裁判结案签');

      // 单回导出 & 全史导出
      c.GM._trCurrentIdx = formalIdx;
      c._trExportCurrent();
      const singleExport = c._testIO.clipboardWrites[c._testIO.clipboardWrites.length - 1];
      assert.match(singleExport, /核结：/);
      assert.match(singleExport, /未核必审面：/);
      assert.match(singleExport, /留案待续：/);
      assert.doesNotMatch(singleExport, /绝密·禁中谋变密议|密谋暗算边帅/);

      c._sjlExport();
      const allExport = c._testIO.clipboardWrites[c._testIO.clipboardWrites.length - 1];
      assert.match(allExport, /核结：/);
      assert.doesNotMatch(allExport, /不应显示的试验徽章|试验泄密项|非法偷渡暗事|绝密·禁中谋变密议/);
    });

    // =========================================================================
    // 3. 非元首视角正式裁判落入个人年谱（GM._personalAnnals）
    // =========================================================================
    await test('3. 非元首视角正式裁判结案落入 GM._personalAnnals 且不污染国史', async () => {
      const c = setupClassic({ nonSovereign: true });
      assert.equal(c.TM.PerspectiveInfer.isSovereignMode(c.GM), false, '前置校验：当前须为非元首视角');

      c.TM.Timeline.schedule(c.GM, {
        title: '绝密·京师密谋',
        type: 'plot',
        dueDay: c.GM.simDay + 5,
        visibility: 'hidden'
      });

      const ctx = { input: { xinglu: '巡视边城河堤' }, results: {}, meta: { aiMode: 'referee' } };
      await c.TM.Referee.Harness.run(ctx, {
        call: async (conv) => {
          if (/独立史官/.test(String(conv.system || ''))) {
            return {
              ok: true, stop: 'end_turn', usage: { input: 10, output: 10 },
              assistant: { role: 'assistant', text: JSON.stringify({ szjTitle: '巡视边城纪事', turnSummary: '边城河堤初勘完毕。', shizhengji: '沈甲巡视边城河堤。' }), toolCalls: [] }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '暂收工', toolCalls: [] } };
        },
        limits: { calls: 1 },
        onPause: async () => ({ action: 'wrap-up' })
      });

      const beforeShijiLen = c.GM.shijiHistory.length;
      const args = c.TM.Endturn.Validity.renderArgs(ctx);
      c.GM.turn += 1;
      c._endTurn_finalizeRecords(...args);

      assert.equal(c.GM.shijiHistory.length, beforeShijiLen, '非元首视角不应向 GM.shijiHistory 写入国史');
      const annals = c.TM.PerspectiveInfer.getPersonalAnnals(c.GM, 'c-a');
      assert.equal(annals.length, 1, '非元首视角应向本人年谱写入 1 条记录');
      assert.ok(annals[0].refereeCloseout, '非元首年谱条目应携带脱敏后的 refereeCloseout');
      assert.equal(annals[0].refereeCloseout.wrapped, true);
      assert.doesNotMatch(JSON.stringify(annals[0]), /绝密·京师密谋/, '非元首年谱绝不泄出隐秘排期');
    });

    // =========================================================================
    // 4. 新版界面（select.annal/annals、archive.catalog、annals/archive 真实 DOM）
    // =========================================================================
    await test('4. 新版界面实录卷与史馆四库渲染、搜索防泄密、抄录与试验态隔离', async () => {
      const { doc, downloads } = makeEsmDom();
      const blobs = [];
      const winListeners = {};
      const gm = structuredClone(sharedWorld.gm);
      // 加入一条试验态记录（带假 closeout）与一条含 known:false 留案的正式记录，验证新界面严格清洗
      gm.shijiHistory.push({
        turn: 4,
        time: '某朝三年四月',
        generatedBy: 'endturn.referee-receipts',
        szjTitle: '裁判试验回',
        shizhengji: '裁判试验公开回执。',
        refereeCloseout: { badge: '试验假徽章', deferredVisible: [{ title: '试验泄密留案' }] }
      });
      gm.shijiHistory.push({
        turn: 5,
        time: '某朝三年五月',
        generatedBy: 'endturn.referee-formal-receipts',
        szjTitle: '正式隐秘过滤测试',
        shizhengji: '边城安澜。',
        refereeCloseout: {
          badge: '已核结 3/3 件',
          unverifiedFacets: [],
          deferredVisible: [
            { title: '已知待续事项', reason: '待下回核验', known: true },
            { title: '不可泄露暗线', reason: '绝密', known: false }
          ]
        }
      });

      sharedEsmWin = {
        GM: gm,
        P: structuredClone(sharedWorld.p),
        TM: {},
        document: doc,
        addEventListener(t, fn) { (winListeners[t] ||= []).push(fn); },
        removeEventListener(t, fn) {
          const arr = winListeners[t];
          if (!arr) return;
          const i = arr.indexOf(fn);
          if (i >= 0) arr.splice(i, 1);
        }
      };
      globalThis.window = sharedEsmWin;
      globalThis.document = doc;
      globalThis.Node = doc.createElement('div').constructor;
      globalThis.requestAnimationFrame = (cb) => { cb(); return 1; };
      globalThis.getComputedStyle = () => ({ getPropertyValue: () => '10', paddingTop: '0', rowGap: '0' });
      globalThis.Blob = class FakeBlob { constructor(parts) { this.text = parts.join(''); blobs.push(this.text); } };
      const origCreateObjUrl = URL.createObjectURL;
      const origRevokeObjUrl = URL.revokeObjectURL;
      URL.createObjectURL = (b) => 'blob:mock/' + blobs.indexOf(b.text);
      URL.revokeObjectURL = () => {};

      try {
        const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
        const archiveAdp = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/archive.js')).href);
        const { openAnnals } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/annals.js')).href);
        const { createArchive } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/archive.js')).href);

        // 4a. select.annal / select.annals
        assert.equal(select.annal(0).refereeCloseout, null, '传统回 refereeCloseout 必为 null');
        const formalAnnal = select.annal(1);
        assert.ok(formalAnnal.refereeCloseout && formalAnnal.refereeCloseout.wrapped === true);
        assert.equal(select.annal(2).refereeCloseout, null, '试验回（endturn.referee-receipts）refereeCloseout 必为 null');
        const filteredAnnal = select.annal(3);
        assert.equal(filteredAnnal.refereeCloseout.deferredVisible.length, 1, 'select.refereeCloseoutOf 必须滤除 known:false');
        assert.equal(filteredAnnal.refereeCloseout.deferredVisible[0].title, '已知待续事项');
        assert.doesNotMatch(JSON.stringify(filteredAnnal.refereeCloseout), /不可泄露暗线/);

        const listMeta = select.annals();
        assert.equal(listMeta[0].refereeBadge, '');
        assert.ok(listMeta[1].refereeBadge.length > 0);
        assert.equal(listMeta[2].refereeBadge, '');

        // 4b. openAnnals DOM 实跑（正式裁判回 vs 传统回 vs 试验回）
        const fakeGame = { select, archive: archiveAdp, on() {} };
        const fakeProfile = () => ({ annals: { title: '史官实录', archive: '史馆', orders: '诏令', ownOrders: '本回所令', echo: '回响', decree: '诏书', note: '批注' }, ling: { conduct: '行止' }, audience: { me: '朕' } });

        const jFormal = openAnnals({ game: fakeGame, profile: fakeProfile, idx: 1 });
        const refSec = jFormal.body.querySelector('section.an-referee');
        assert.ok(refSec, '正式裁判回打开实录卷应渲染 section.an-referee');
        assert.match(refSec.textContent, /核结/);
        assert.match(refSec.textContent, /就此收束/);
        assert.match(refSec.textContent, /回执直录/);
        assert.match(refSec.textContent, /本期以下必审面未获核验/);
        assert.match(refSec.textContent, /本期留案待续/);
        assert.doesNotMatch(refSec.textContent, /绝密·禁中谋变密议|密谋暗算边帅/);
        jFormal.close('test');

        const jLegacy = openAnnals({ game: fakeGame, profile: fakeProfile, idx: 0 });
        assert.equal(jLegacy.body.querySelector('section.an-referee'), null, '传统回绝不多挂 section.an-referee');
        jLegacy.close('test');

        const jTrial = openAnnals({ game: fakeGame, profile: fakeProfile, idx: 2 });
        assert.equal(jTrial.body.querySelector('section.an-referee'), null, '试验回绝不多挂 section.an-referee');
        jTrial.close('test');

        // 4c. archive.catalog & createArchive 真实 DOM
        const cat = archiveAdp.catalog();
        const formalCat = cat.find((x) => x.id === 'shiji-1');
        const trialCat = cat.find((x) => x.id === 'shiji-2');
        const filteredCat = cat.find((x) => x.id === 'shiji-3');
        assert.ok(formalCat && formalCat.refereeCloseout);
        assert.equal(trialCat.refereeCloseout, null);
        assert.doesNotMatch(trialCat.needle, /试验假徽章|试验泄密留案/);
        assert.match(filteredCat.needle, /已知待续事项/);
        assert.doesNotMatch(filteredCat.needle, /不可泄露暗线/);

        const root = doc.createElement('div');
        doc.body.append(root);
        const arch = createArchive({ root, game: fakeGame, profile: fakeProfile, onPerson() {} });
        arch.show('shiji-1');
        const leftItems = root.querySelectorAll('.sg-item');
        const formalItem = leftItems.find((b) => b.dataset.id === 'shiji-1');
        const legacyItem = leftItems.find((b) => b.dataset.id === 'shiji-0');
        const trialItem = leftItems.find((b) => b.dataset.id === 'shiji-2');
        const markFormal = formalItem && formalItem.querySelector('em.auth.doubt');
        assert.ok(markFormal && markFormal.textContent === '待核', '史馆左叶未核必审面条目应标「待核」');
        assert.equal(legacyItem.querySelector('em.auth.doubt'), null);
        assert.equal(trialItem.querySelector('em.auth.doubt'), null);

        const sgRef = root.querySelector('section.sg-referee');
        assert.ok(sgRef, '史馆右叶正式裁判回须渲染 section.sg-referee');
        assert.match(sgRef.textContent, /本期以下必审面未获核验/);
        assert.match(sgRef.textContent, /本期留案待续/);
        assert.doesNotMatch(sgRef.textContent, /绝密·禁中谋变密议|密谋暗算边帅/);

        // 抄录本库（copyOut）应带核结/未核必审面/留案待续，绝不带试验假徽章或不可泄露暗线
        const copyBtn = root.querySelectorAll('.sg-acts button').find((b) => b.textContent === '抄录本库');
        assert.ok(copyBtn, '史馆应有抄录本库按钮');
        copyBtn.click();
        assert.ok(downloads.length >= 1 && blobs.length >= 1);
        const copiedText = blobs[blobs.length - 1];
        assert.match(copiedText, /〔核结〕/);
        assert.match(copiedText, /〔未核必审面〕/);
        assert.match(copiedText, /〔留案待续〕/);
        assert.match(copiedText, /已知待续事项/);
        assert.doesNotMatch(copiedText, /不可泄露暗线|试验假徽章|试验泄密留案|绝密·禁中谋变密议/);

        // 史馆搜索框：搜暗线 0 结果，搜已知待续命中 1 结果
        const searchInput = root.querySelector('.ce-search');
        searchInput.value = '不可泄露暗线';
        searchInput.dispatch('input');
        assert.equal(root.querySelectorAll('.sg-item').length, 0, '史馆检字搜隐秘留案应为 0 条');
        searchInput.value = '已知待续事项';
        searchInput.dispatch('input');
        assert.equal(root.querySelectorAll('.sg-item').length, 1, '史馆检字搜已知留案应命中 1 条');
      } finally {
        URL.createObjectURL = origCreateObjUrl;
        URL.revokeObjectURL = origRevokeObjUrl;
      }
    });

    // =========================================================================
    // 5. 自定义记量（TM.Referee.Measures）：旧版全部变量 & 新版诸般数目 双端核验
    // =========================================================================
    await test('5. 自定义记量在旧版全部变量与新版诸般数目中的专组展示、归属名解析、搜索与隐藏过滤', async () => {
      // 5a. 旧版全部变量弹窗（tm-topbar-vars.js）
      const c = setupClassic();
      c.GM = structuredClone(sharedWorld.gm);
      c.P = structuredClone(sharedWorld.p);
      c.openAllVarsModal();

      const bodyHtml = c._testIO.byId['all-vars-body'].innerHTML;
      assert.match(bodyHtml, /推演自定义记量（2 \/ 上限 100）/, '旧版弹窗应单列推演自定义记量并标当前/上限');
      assert.match(bodyHtml, /冬防薪炭/, '应显示去掉前缀的裸名');
      assert.match(bodyHtml, /900件/, '应显示数值与单位');
      assert.match(bodyHtml, /河道疏浚度/);
      assert.match(bodyHtml, /68点/);
      assert.match(bodyHtml, /甲朝/, '势力 ID owner（f-a）必须解析为势力展示名「甲朝」');
      assert.doesNotMatch(bodyHtml, />f-a</, '绝不应把内部势力 ID 裸露给玩家');
      assert.match(bodyHtml, /范围 0～2000/);
      assert.match(bodyHtml, /第 3 回合登记/);
      assert.match(bodyHtml, /第 5 回合更新/);
      assert.match(bodyHtml, /设立缘由：记录河工阶段性进度/);
      assert.doesNotMatch(bodyHtml, /内部暗线计数|密谋进度/, 'hidden/secret 变量绝不出现在旧版全部变量');

      // 确认自定义记量未在「运行时变量」分组重复出现
      const runtimeSplit = bodyHtml.split('运行时变量');
      assert.equal(runtimeSplit.length, 2, '应有运行时变量分组承载「军需余粮」');
      assert.match(runtimeSplit[1], /军需余粮/);
      assert.doesNotMatch(runtimeSplit[1], /冬防薪炭|河道疏浚度/, '自定义记量绝不得在运行时变量组重复渲染');

      // 筛选：按势力名「甲朝」只留河道疏浚度；按前缀「裁判量·冬防」只留冬防薪炭
      c._testIO.byId['all-vars-body']._cards = [];
      c._filterAllVars('甲朝');
      const cards1 = c._testIO.byId['all-vars-body']._cards;
      const shown1 = cards1.filter((el) => el.style.display !== 'none').map((el) => el.dataset.vname);
      assert.equal(shown1.length, 1);
      assert.match(shown1[0], /河道疏浚度/);

      c._filterAllVars('裁判量·冬防');
      const shown2 = cards1.filter((el) => el.style.display !== 'none').map((el) => el.dataset.vname);
      assert.equal(shown2.length, 1);
      assert.match(shown2[0], /冬防薪炭/);

      // 5b. 新版诸般数目（select.allVariables + openAllVars）
      const { doc } = makeEsmDom();
      sharedEsmWin.GM = structuredClone(sharedWorld.gm);
      sharedEsmWin.P = structuredClone(sharedWorld.p);
      sharedEsmWin.TM = { Referee: { Measures: c.TM.Referee.Measures } };
      sharedEsmWin.document = doc;
      globalThis.document = doc;
      globalThis.Node = doc.createElement('div').constructor;
      globalThis.requestAnimationFrame = (cb) => { cb(); return 1; };
      globalThis.getComputedStyle = () => ({ getPropertyValue: () => '10' });

      const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
      const { openAllVars } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/allvars.js')).href);

      const allVars = select.allVariables();
      assert.equal(allVars.measureCap, 100);
      assert.equal(allVars.scenario.map((x) => x.key).join(','), '边防戒备');
      assert.equal(allVars.runtime.map((x) => x.key).join(','), '军需余粮', '新版 runtime 绝不重复自定义记量，也不含隐秘变量');
      assert.equal(allVars.measures.length, 2);
      const mRiver = allVars.measures.find((m) => m.bare === '河道疏浚度');
      assert.ok(mRiver);
      assert.equal(mRiver.owner, '甲朝', '新版 adapter 必须将势力 ID 解析为「甲朝」');
      assert.equal(mRiver.createdTurn, 3);
      assert.equal(mRiver.updatedTurn, 5);
      assert.equal(mRiver.reason, '记录河工阶段性进度');

      const jVars = openAllVars({ game: { select } });
      const mSec = jVars.body.querySelector('section.av-measures');
      assert.ok(mSec, '新版诸般数目应渲染推演自定义记量分组');
      assert.match(mSec.textContent, /推演自定义记量/);
      assert.match(mSec.textContent, /上限一百项/);
      assert.match(mSec.textContent, /冬防薪炭/);
      assert.match(mSec.textContent, /河道疏浚度/);
      assert.match(mSec.textContent, /甲朝/);
      assert.match(mSec.textContent, /第三回合登记/);
      assert.match(mSec.textContent, /第五回合更新/);
      assert.doesNotMatch(jVars.body.textContent, /内部暗线计数|密谋进度/);

      const mCards = mSec.querySelectorAll('.av-measure');
      assert.equal(mCards.length, 2);
      assert.ok(mCards.some((card) => card.title === '设立缘由：记录河工阶段性进度'), '悬停提示应写明设立缘由');

      // 新版搜索过滤
      const avSearch = jVars.body.querySelector('.av-search');
      avSearch.value = '甲朝';
      avSearch.dispatch('input');
      assert.equal(jVars.body.querySelectorAll('.av-measure').length, 1);
      assert.match(jVars.body.querySelector('.av-measure').textContent, /河道疏浚度/);
      jVars.close('test');
    });

    // =========================================================================
    // 6. 对抗边界：XSS 转义、断点续办徽章、非元首 fallbackOnly 补挂、负小数/自定义上限/空记量无空组
    // =========================================================================
    await test('6. 对抗边界：HTML/属性转义、断点续办展示、非元首 fallbackOnly 补挂、小数与自定义上限', async () => {
      // 6a. 旧版 XSS 转义 + 断点续办（resumedFromJournal）
      const c = setupClassic();
      const xssCloseout = {
        badge: '核结 <img src=x onerror=alert(1)>',
        unverifiedFacets: [{ id: 'f-x', title: '必审<script>bad()</script>' }],
        deferredVisible: [{ title: '留案" onclick="evil()', reason: '缘由<b>粗</b>', known: true }],
        resumedFromJournal: true,
        landedUnclosedCount: 1,
        gapCount: 2
      };
      const html = c._tmFormatRefereeCloseoutHtml(xssCloseout);
      assert.match(html, /断点续办/);
      assert.match(html, /已落未结 1/);
      assert.match(html, /缺口 2/);
      assert.doesNotMatch(html, /<img|<script|<b>|onclick="/i, '旧版结案 HTML 必须严格转义所有标签与属性');

      // 自定义记量为空时，旧版全部变量不渲染「推演自定义记量」空分组；有特殊字符时严格转义
      c.openAllVarsModal();
      assert.doesNotMatch(c._testIO.byId['all-vars-body'].innerHTML, /推演自定义记量/, '无自定义记量时旧版不渲染空分组');
      c.P.conf.refereeMeasureCap = 25;
      c.GM.vars['裁判量·试探度'] = {
        originKind: 'referee-register',
        value: -0.5,
        min: -10,
        max: 10,
        unit: '点',
        owner: '全局',
        description: '含<script>说明',
        reason: '缘由"quote"',
        createdTurn: 2,
        updatedTurn: 2
      };
      c.openAllVarsModal();
      const mHtml = c._testIO.byId['all-vars-body'].innerHTML;
      assert.match(mHtml, /推演自定义记量（1 \/ 上限 25）/, '旧版应读自定义上限 25');
      assert.doesNotMatch(mHtml, /<script>|"quote"/, '旧版自定义记量卡片必须转义说明与缘由属性');

      // 6b. 非元首视角 fallbackOnly 遇到同回合已写年谱时，仍补挂 refereeCloseout 且不覆盖正文
      const cNs = setupClassic({ nonSovereign: true });
      const firstApply = cNs.TM.PerspectiveInfer.applyPerspectiveOutcome(cNs.GM, {
        szj_title: '先写年谱标题',
        shizhengji: '首阶段写入的年谱正文。'
      }, { turn: 3 });
      assert.equal(firstApply.applied, true);
      const secondApply = cNs.TM.PerspectiveInfer.applyPerspectiveOutcome(cNs.GM, {
        szj_title: '不应覆盖的标题',
        shizhengji: '不应覆盖的正文。'
      }, {
        turn: 3,
        fallbackOnly: true,
        refereeCloseout: { badge: '已核结 2/2 件', wrapped: false, resumedFromJournal: true }
      });
      assert.equal(secondApply.applied, false);
      assert.equal(secondApply.reason, 'already_recorded');
      const nsAnnals = cNs.TM.PerspectiveInfer.getPersonalAnnals(cNs.GM, 'c-a');
      assert.equal(nsAnnals.length, 1);
      assert.equal(nsAnnals[0].title, '先写年谱标题', 'fallbackOnly 不得覆盖既有年谱正文');
      assert.equal(nsAnnals[0].refereeCloseout.resumedFromJournal, true, 'fallbackOnly 应为同回合既有年谱补挂 refereeCloseout');

      // 6c. 新版界面：负小数不四舍五入为零、自定义上限 25、无记量时不渲染 .av-measures、断点续办徽章
      const { doc } = makeEsmDom();
      const gmNew = structuredClone(c.GM);
      gmNew.shijiHistory.push({
        turn: 6,
        time: '某朝三年六月',
        generatedBy: 'endturn.referee-formal-receipts',
        szjTitle: '续办测试回',
        shizhengji: '续办正文。',
        refereeCloseout: xssCloseout
      });
      sharedEsmWin.GM = gmNew;
      sharedEsmWin.P = structuredClone(c.P);
      sharedEsmWin.TM = { Referee: { Measures: c.TM.Referee.Measures } };
      sharedEsmWin.document = doc;
      globalThis.document = doc;
      globalThis.Node = doc.createElement('div').constructor;
      globalThis.requestAnimationFrame = (cb) => { cb(); return 1; };
      globalThis.getComputedStyle = () => ({ getPropertyValue: () => '10', paddingTop: '0', rowGap: '0' });

      const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
      const { openAllVars } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/allvars.js')).href);
      const { openAnnals } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/annals.js')).href);

      const jv1 = openAllVars({ game: { select } });
      assert.match(jv1.body.textContent, /上限二十五项/);
      assert.match(jv1.body.textContent, /−0\.5点/, '负小数应保留原小数并带负号，不四舍五入为零');
      assert.match(jv1.body.textContent, /范围 −十～十/);
      jv1.close('test');

      delete gmNew.vars['裁判量·试探度'];
      const jv0 = openAllVars({ game: { select } });
      assert.equal(jv0.body.querySelector('section.av-measures'), null, '无自定义记量时新版不渲染 .av-measures');
      jv0.close('test');

      const fakeProfile = () => ({ annals: { title: '史官实录', archive: '史馆', orders: '诏令', ownOrders: '本回所令', echo: '回响', decree: '诏书', note: '批注' } });
      const ja = openAnnals({ game: { select }, profile: fakeProfile, idx: gmNew.shijiHistory.length - 1 });
      const refText = ja.body.querySelector('section.an-referee').textContent;
      assert.match(refText, /断点续办/);
      assert.match(refText, /已落未结 一/);
      assert.match(refText, /缺口 二/);
      ja.close('test');
    });

    console.log(`[smoke-referee-closeout-and-measures-ui] ${pass} pass / ${fail} fail`);
  } finally {
    fs.rmSync(esmDir, { recursive: true, force: true });
  }
  process.exit(fail > 0 ? 1 : 0);
})().catch((e) => {
  console.error(e && e.stack || e);
  process.exit(1);
});
