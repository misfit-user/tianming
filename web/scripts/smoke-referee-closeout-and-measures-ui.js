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
  'tm-referee-paths.js',
  'tm-referee-writes.js',
  'tm-referee-write-death.js',
  'tm-referee-measures.js',
  'tm-referee-ledgers.js',
  'tm-referee-write-timeline.js',
  'tm-referee-write-message.js',
  'tm-referee-write-edit.js',
  'tm-referee-write-fallback.js',
  'tm-referee-read-tools.js',
  'tm-referee-prompt.js',
  'tm-referee-orders.js',
  'tm-referee-casebook.js',
  'tm-referee-historian.js',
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
  const turnModal = { id: 'turn-modal', _cls: new Set() };
  turnModal.classList = {
    add(c) { turnModal._cls.add(c); },
    remove(c) { turnModal._cls.delete(c); },
    contains(c) { return turnModal._cls.has(c); }
  };
  const turnBody = { id: 'turn-body', innerHTML: '' };
  const trTurnNo = { id: 'tr-turn-no', textContent: '' };
  const trDate = { id: 'tr-date', innerHTML: '' };
  const trSummary = { id: 'tr-summary', textContent: '', style: {} };
  const trCritical = { id: 'tr-critical', innerHTML: '', style: {} };
  const trPrev = { id: 'tr-prev', disabled: false };
  const trNext = { id: 'tr-next', disabled: false };
  const byId = {
    'launch': { style: {} },
    'bar-vars': { addEventListener() {} },
    'all-vars-overlay': modal,
    'all-vars-body': body,
    'all-vars-search': search,
    'shiji-list': shijiList,
    'turn-modal': turnModal,
    'turn-body': turnBody,
    'tr-turn-no': trTurnNo,
    'tr-date': trDate,
    'tr-summary': trSummary,
    'tr-critical': trCritical,
    'tr-prev': trPrev,
    'tr-next': trNext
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
      addEB(type, text, opts) {
        const entry = { turn: gm.turn, type, text };
        if (opts) {
          if (opts.credibility) entry.credibility = opts.credibility;
          if (opts.subject) entry.subject = opts.subject;
          if (opts.source) entry.source = opts.source;
          if (opts.ref) entry.ref = opts.ref;
        }
        gm.evtLog.push(entry);
      },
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
        removeProperty(k) { delete this._vars[k]; },
        getPropertyValue(k) { return this._vars[k] || ''; }
      };
    }
    get firstElementChild() { return this.children.find((c) => typeof c !== 'string') || null; }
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

      // 登记两条公开自定义记量（带有效公开凭据与独立玩家可知描述）：一条归属全局，一条归属势力 ID（f-a），并在后续回合变更验证 updatedTurn
      const r1 = c.TM.Referee.Measures.register(c.GM, c.P, {
        name: '冬防薪炭', value: 900, min: 0, max: 2000, unit: '件',
        owner: '全局', description: '内部账：边镇越冬炭薪储备（含未公开军机评估）',
        reason: '内部缺口：现有库账未单列薪炭',
        visibility: 'public',
        sourceVisibility: 'public',
        publicBasis: { kind: 'order', ref: 'order:military', label: '玩家令旨' },
        publicDescription: '边镇越冬炭薪储备（公开军需）'
      });
      assert.equal(r1.ok, true, '全局自定义记量登记成功');
      assert.equal(r1.entry.visibility, 'public');
      const r2 = c.TM.Referee.Measures.register(c.GM, c.P, {
        name: '河道疏浚度', value: 30, min: 0, max: 100, unit: '点',
        owner: 'f-a', description: '内部账：黄河险工整治进度与幕后评估',
        reason: '内部缺口：记录河工阶段性进度',
        visibility: 'public',
        sourceVisibility: 'public',
        publicBasis: { kind: 'evtLog', ref: 'evtLog:t3', label: '朝野公开布告' },
        publicDescription: '黄河险工整治公开进度'
      });
      assert.equal(r2.ok, true, '势力归属自定义记量登记成功');
      assert.equal(r2.entry.visibility, 'public');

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
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].reason, '内部缺口：记录河工阶段性进度');
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].visibility, 'public');
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].publicDescription, '黄河险工整治公开进度');
      assert.equal(c.GM.vars['裁判量·河道疏浚度'].publicBasis.label, '朝野公开布告');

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
        const copyBtn = root.querySelectorAll('.ce-foot button').find((b) => b.textContent === '抄录本库');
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
      assert.match(bodyHtml, /黄河险工整治公开进度/, '旧版应展示独立的玩家可知描述 publicDescription');
      assert.match(bodyHtml, /公开凭据：朝野公开布告/, '旧版提示应标明公开凭据而非内部设立缘由');
      assert.doesNotMatch(bodyHtml, /内部缺口：|未公开军机评估|幕后评估|设立缘由：/, '裁判内部说明与内部设立缘由绝不可泄入旧版全部变量');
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
      assert.equal(mRiver.desc, '黄河险工整治公开进度');
      assert.equal(mRiver.basisLabel, '朝野公开布告');
      assert.equal(mRiver.reason, undefined, '新版 adapter 绝不透出内部 reason');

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
      assert.match(mSec.textContent, /黄河险工整治公开进度/);
      assert.doesNotMatch(jVars.body.textContent, /内部暗线计数|密谋进度|内部缺口：|未公开军机评估|幕后评估/);

      const mCards = mSec.querySelectorAll('.av-measure');
      assert.equal(mCards.length, 2);
      assert.ok(mCards.some((card) => card.title === '公开凭据：朝野公开布告'), '悬停提示应写明公开凭据而非内部设立缘由');
      assert.ok(mCards.every((card) => !/设立缘由|内部缺口/.test(card.title || '')), '悬停提示绝不可泄露内部缘由');

      // 新版搜索过滤
      const avSearch = jVars.body.querySelector('.av-search');
      avSearch.value = '甲朝';
      avSearch.dispatch('input');
      assert.equal(jVars.body.querySelectorAll('.av-measure').length, 1);
      assert.match(jVars.body.querySelector('.av-measure').textContent, /河道疏浚度/);
      jVars.close('test');

      // 5c. 裁判自立的册子：公开了的新旧两卷都列条目，没公开的一个字不露；检得到册里的条目
      const Ledgers = c.TM.Referee.Ledgers;
      for (const g of [c.GM, sharedEsmWin.GM]) {
        Ledgers.create(g, '义军名册', { description: '内部记法', owner: 'f-a', data: [{ name: '王二', 所在: '白水', 备注: '<b>粗</b>' }] });
        assert.equal(Ledgers.setVisibility(g, { name: '义军名册', visibility: 'public', publicBasis: { kind: 'order', ref: 'edict:edict-pol', label: '诏籍义军' }, publicDescription: '朝廷所知各路义军' }).ok, true);
        Ledgers.create(g, '仓亏密单', { description: '密访所得', data: { 永丰仓: '私粜四万石' } });
      }
      sharedEsmWin.TM.Referee.Ledgers = Ledgers;
      c._renderAllVarsBody();
      const oldRoll = c._testIO.byId['all-vars-body'].innerHTML, newRoll = openAllVars({ game: { select } }), lSec = newRoll.body.querySelector('section.av-ledgers');
      for (const [which, text] of [['旧', oldRoll], ['新', lSec.textContent]]) {
        assert(/推演自立的册子/.test(text) && text.includes('义军名册') && text.includes('朝廷所知各路义军') && text.includes('王二：所在 白水') && text.includes('甲朝'), which + '卷：' + text.slice(-600));
        assert.doesNotMatch(text, /仓亏密单|私粜四万石|内部记法|密访所得/, which + '卷露了没公开的');
      }
      assert.doesNotMatch(oldRoll, /<b>粗<\/b>/, '条目里的标签要转义');
      assert.doesNotMatch(newRoll.body.textContent, /仓亏密单|私粜四万石|内部记法/);
      const lSearch = newRoll.body.querySelector('.av-search');
      lSearch.value = '白水';
      lSearch.dispatch('input');
      assert.equal(newRoll.body.querySelectorAll('.av-ledgers').length, 1);
      assert.equal(newRoll.body.querySelectorAll('.av-measures').length, 0);
      newRoll.close('test');
      for (const g of [c.GM, sharedEsmWin.GM]) delete g.customLedgers;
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
        deferredVisible: [{ title: '留案" onclick="evil()', reason: '偷渡自由缘由<b>粗</b>', known: true }],
        resumedFromJournal: true,
        landedUnclosedCount: 1,
        gapCount: 2
      };
      const html = c._tmFormatRefereeCloseoutHtml(xssCloseout);
      assert.match(html, /断点续办/);
      assert.match(html, /已落未结 1/);
      assert.match(html, /缺口 2/);
      assert.doesNotMatch(html, /<img|<script|<b>|onclick="/i, '旧版结案 HTML 必须严格转义所有标签与属性');
      assert.doesNotMatch(html, /偷渡自由缘由/, '非封闭模板的自由留案缘由必须被消毒替换');
      assert.match(html, /尚无回奏，留待下期续办/);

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
        description: '内部说明不可见',
        reason: '内部缘由"quote"',
        visibility: 'public',
        sourceVisibility: 'public',
        publicBasis: { kind: 'order', ref: 'order:test', label: '公开令"quote"' },
        publicDescription: '含<script>说明',
        createdTurn: 2,
        updatedTurn: 2
      };
      c.openAllVarsModal();
      const mHtml = c._testIO.byId['all-vars-body'].innerHTML;
      assert.match(mHtml, /推演自定义记量（1 \/ 上限 25）/, '旧版应读自定义上限 25');
      assert.doesNotMatch(mHtml, /<script>|"quote"|内部说明不可见|内部缘由/, '旧版自定义记量卡片必须转义公开描述与凭据属性且不泄内部字段');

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
      assert.doesNotMatch(refText, /偷渡自由缘由/);
      ja.close('test');
    });

    // =========================================================================
    // 7. 对抗回归（阻断1）：留案内部缘由与隐案关联绝不泄入公开投影/史录/新旧界面/搜索/导出
    // =========================================================================
    await test('7. 对抗回归：deferMatter 自由内部缘由与混合隐案绝不外泄，仅核验公开凭据/封闭提示透出', async () => {
      const c = setupClassic();
      // 预排两条时间线：一条公开（用于合法 publicRef 核验），一条隐秘（到期进入回案，另有一条未到期用于伪造 publicRef 攻击）
      assert.equal(c.TM.Timeline.schedule(c.GM, {
        id: 'pub-river-1', title: '河工验收期日', kind: 'deadline', day: c.GM.simDay + 12, visibility: 'public'
      }).ok, true);
      assert.equal(c.TM.Timeline.schedule(c.GM, {
        id: 'hid-plot-due', title: '独立隐案·刺客潜入行宫', kind: 'deadline', day: c.GM.simDay, visibility: 'hidden', summary: '暗桩密谋刺驾'
      }).ok, true);
      assert.equal(c.TM.Timeline.schedule(c.GM, {
        id: 'hid-plot-future', title: '未到期暗桩接应', kind: 'deadline', day: c.GM.simDay + 9, visibility: 'hidden'
      }).ok, true);
      c.TM.Timeline.advanceToDay(c.GM, c.GM.simDay);

      let round = 0;
      const stubCall = async (conv) => {
        if (/独立史官/.test(String(conv.system || ''))) throw new Error('force-deterministic-historian');
        round++;
        const userText = String((conv.messages || []).map((m) => m.text || '').join('\n'));
        if (round === 1) {
          // 从案单文本里找出各件号：混合河工请款件、纯公开边屯令旨件、独立隐案回案件
          const mMixed = userText.match(/- (m\d+)「[^」]*河工请款[^」]*」/);
          const mPure = userText.match(/- (m\d+)「[^」]*边屯[^」]*」/);
          const mHidden = userText.match(/- (m\d+)「[^」]*独立隐案·刺客潜入行宫[^」]*」/);
          assert.ok(mMixed && mPure && mHidden, '案单应同时包含混合件、纯公开件与独立隐案');
          return {
            ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [
                // 对混合件留案：内部 reason 写满暗线内幕，并试图用隐秘 timeline 伪造 publicRef
                {
                  id: 'd1', name: 'deferMatter',
                  input: {
                    matter: mMixed[1],
                    reason: '因河工银被暗探密谋挪作私兵，须待查明内鬼后再议',
                    publicRef: 'timeline:hid-plot-future'
                  }
                },
                // 对纯公开件留案：内部 reason 写隐秘猜测，同时挂合法公开排期 publicRef
                {
                  id: 'd2', name: 'deferMatter',
                  input: {
                    matter: mPure[1],
                    reason: '怀疑北境将领私通敌营，暗中观察',
                    publicRef: 'timeline:pub-river-1'
                  }
                },
                // 对独立隐案留案：内部 reason 含刺客内幕
                {
                  id: 'd3', name: 'deferMatter',
                  input: {
                    matter: mHidden[1],
                    reason: '刺客潜入行宫尚未动手，暂留暗线待续'
                  }
                }
              ]
            }
          };
        }
        return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
      };

      const ctx = { input: { edicts: { military: '核查边屯军储' } }, results: {}, meta: { aiMode: 'referee' } };
      await c.TM.Referee.Harness.run(ctx, {
        call: stubCall,
        extraItems: [
          { kind: 'engine', from: '引擎', known: false, title: '暗探密谋挪用河工银', keys: ['place:huanghe-mix'], note: '绝密' },
          { kind: 'order', from: '令', known: true, title: '户部河工请款', keys: ['place:huanghe-mix'], note: '公开请款' }
        ],
        limits: { calls: 1 },
        onPause: async () => ({ action: 'wrap-up' })
      });

      // 1) 裁判内部留案承接必须完好保留全部内部缘由（不限制裁判内部决策）
      assert.ok(Array.isArray(c.GM._refereeDeferred) && c.GM._refereeDeferred.length >= 3);
      assert.ok(c.GM._refereeDeferred.some((d) => /挪作私兵/.test(d.reason)), '裁判内部留案须完整保留内部缘由');
      assert.ok(c.GM._refereeDeferred.some((d) => /刺客潜入行宫/.test(d.title) && /尚未动手/.test(d.reason)), '裁判内部留案须完整保留独立隐案');

      // 2) 公开投影、shijiHistory、HTML、存档快照、旧版导出均零泄密，且混合件不泄「（并 2 件）」
      const out = ctx.results.refereeCloseout;
      const outJson = JSON.stringify(out);
      assert.doesNotMatch(outJson, /暗探密谋|挪作私兵|查明内鬼|私通敌营|刺客潜入行宫|尚未动手|并 2 件/, '公开投影绝不可泄露内部缘由、独立隐案或混合暗线件数');
      const pubMixed = out.deferredVisible.find((d) => /河工请款/.test(d.title));
      const pubOrder = out.deferredVisible.find((d) => /边屯/.test(d.title));
      assert.ok(pubMixed, '已知混合件应以公开标题进入 deferredVisible');
      assert.equal(pubMixed.title, '户部河工请款', '混合件公开标题不得夹带隐藏件数');
      assert.equal(pubMixed.reason, '尚无回奏，留待下期续办', '指向隐秘排期的 publicRef 必须被忽略并回退默认封闭提示');
      assert.ok(pubOrder && pubOrder.reason === '待第 72 日公开排期兑现后继办', '指向真实公开排期的 publicRef 应输出核验后的确定性模板');

      c.GM.turn += 1;
      const args = c.TM.Endturn.Validity.renderArgs(ctx);
      c._endTurn_finalizeRecords(...args);
      const savedRow = c.GM.shijiHistory[c.GM.shijiHistory.length - 1];
      const fullSnap = JSON.stringify(savedRow);
      assert.doesNotMatch(fullSnap, /暗探密谋|挪作私兵|查明内鬼|私通敌营|刺客潜入行宫|尚未动手|并 2 件/);

      // 旧版抄录/搜索/导出均零泄密，且人为篡改存档中的自由缘由也会被旧版/新版清洗
      c._sjlExport();
      const oldExp = c._testIO.clipboardWrites[c._testIO.clipboardWrites.length - 1];
      assert.doesNotMatch(oldExp, /暗探密谋|挪作私兵|查明内鬼|私通敌营|刺客潜入行宫|尚未动手/);
      assert.match(oldExp, /待第 72 日公开排期兑现后继办/);

      const tampered = structuredClone(savedRow);
      tampered.refereeCloseout.deferredVisible[0].reason = '篡改注入的绝密私谋';
      c.GM.shijiHistory.push(tampered);
      c.GM._trCurrentIdx = c.GM.shijiHistory.length - 1;
      c._trExportCurrent();
      const trExp = c._testIO.clipboardWrites[c._testIO.clipboardWrites.length - 1];
      assert.doesNotMatch(trExp, /篡改注入的绝密私谋/, '旧版单回导出必须清洗非模板自由缘由');

      // 新版编年 DOM、史馆搜索与抄录均零泄密
      const { doc } = makeEsmDom();
      const blobs = [];
      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      globalThis.Blob = class FakeBlob { constructor(parts) { this.text = parts.join(''); blobs.push(this.text); } };
      URL.createObjectURL = (b) => 'blob:mock/' + blobs.indexOf(b.text);
      URL.revokeObjectURL = () => {};
      try {
        sharedEsmWin.GM = structuredClone(c.GM);
        sharedEsmWin.P = structuredClone(c.P);
        sharedEsmWin.TM = {};
        sharedEsmWin.document = doc;
        globalThis.document = doc;
        globalThis.Node = doc.createElement('div').constructor;
        const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
        const archiveAdp = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/archive.js')).href);
        const { openAnnals } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/annals.js')).href);
        const { createArchive } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/archive.js')).href);
        const fakeProfile = () => ({ annals: { title: '史官实录', archive: '史馆', orders: '诏令', ownOrders: '本回所令', echo: '回响', decree: '诏书', note: '批注' }, ling: { conduct: '行止' }, audience: { me: '朕' } });

        const ja = openAnnals({ game: { select, archive: archiveAdp, on() {} }, profile: fakeProfile, idx: sharedEsmWin.GM.shijiHistory.length - 1 });
        assert.doesNotMatch(ja.body.textContent, /暗探密谋|挪作私兵|刺客潜入行宫|篡改注入的绝密私谋/);
        ja.close('test');

        const cat = archiveAdp.catalog();
        assert.doesNotMatch(cat.map((x) => x.needle).join('\n'), /暗探密谋|挪作私兵|刺客潜入行宫|篡改注入的绝密私谋/);
        const root = doc.createElement('div');
        doc.body.append(root);
        const arch = createArchive({ root, game: { select, archive: archiveAdp, on() {} }, profile: fakeProfile, onPerson() {} });
        arch.show('shiji-' + (sharedEsmWin.GM.shijiHistory.length - 1));
        const searchIn = root.querySelector('.ce-search');
        searchIn.value = '挪作私兵';
        searchIn.dispatch('input');
        assert.equal(root.querySelectorAll('.sg-item').length, 0, '史馆搜索内部留案缘由必须 0 命中');
      } finally {
        URL.createObjectURL = origCreate;
        URL.revokeObjectURL = origRevoke;
      }
    });

    // =========================================================================
    // 8. 对抗回归（阻断2）：隐案衍生自定义记量强制隐身，公开记量须有公开凭据与独立玩家描述
    // =========================================================================
    await test('8. 对抗回归：Timeline(hidden) 衍生记量强制隐身，混合/公开记量按凭据分层且不泄内部缘由', async () => {
      const c = setupClassic();
      assert.equal(c.TM.Timeline.schedule(c.GM, {
        id: 'hid-spy-tl', title: '暗桩渗透密案', kind: 'deadline', day: c.GM.simDay, visibility: 'hidden', summary: '刺客渗入北城'
      }).ok, true);
      c.TM.Timeline.advanceToDay(c.GM, c.GM.simDay);

      let round = 0;
      const stubCall = async (conv) => {
        if (/独立史官/.test(String(conv.system || ''))) throw new Error('force-deterministic-historian');
        round++;
        const userText = String((conv.messages || []).map((m) => m.text || '').join('\n'));
        if (round === 1) {
          const mHidden = userText.match(/- (m\d+)「[^」]*暗桩渗透密案[^」]*」/);
          const mPublic = userText.match(/- (m\d+)「[^」]*修筑官仓[^」]*」/);
          const mMixed = userText.match(/- (m\d+)「[^」]*赈灾粮道[^」]*」/);
          assert.ok(mHidden && mPublic && mMixed, '应找到隐案、纯公开令与混合件');
          return {
            ok: true, stop: 'tool_use', usage: { input: 40, output: 40 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [
                // A: 源自隐案，故意申请 visibility='public' + publicDescription → 必须强制降级为 hidden
                {
                  id: 'rm1', name: 'registerMeasure',
                  input: {
                    name: '暗桩渗透度', unit: '点', min: 0, max: 100, value: 45,
                    description: '暗桩潜入北城的渗透指数',
                    reason: '追踪暗桩渗透密案的隐藏进度',
                    visibility: 'public',
                    publicDescription: '企图伪装公开的渗透数',
                    matter: mHidden[1]
                  }
                },
                // B: 混合件（含隐案）申请 public 但不给显式 publicRef → 必须降级为 hidden
                {
                  id: 'rm2', name: 'registerMeasure',
                  input: {
                    name: '混合未证量', unit: '点', min: 0, max: 100, value: 12,
                    description: '混合件无凭据内部量',
                    reason: '混合件暗中跟踪土匪勾结',
                    visibility: 'public',
                    publicDescription: '未给凭据的混合描述',
                    matter: mMixed[1]
                  }
                },
                // C: 纯公开玩家令，默认不传 visibility → 默认收紧为 hidden（仅裁判掌握）
                {
                  id: 'rm3', name: 'registerMeasure',
                  input: {
                    name: '官仓内部损耗估', unit: '件', min: 0, max: 500, value: 30,
                    description: '裁判内部推算官仓隐性损耗',
                    reason: '内部试算不向玩家公开',
                    matter: mPublic[1]
                  }
                },
                // D: 纯公开玩家令，显式 visibility='public' + 独立 publicDescription → 合法公开，且内部 description/reason 不泄
                {
                  id: 'rm4', name: 'registerMeasure',
                  input: {
                    name: '官仓修筑度', unit: '点', min: 0, max: 100, value: 35,
                    description: '内部备注：工部尚书暗中吃回扣',
                    reason: '内部缺口：工部专项暂缺专账且涉贪墨',
                    visibility: 'public',
                    publicDescription: '本期官仓修筑公开进展',
                    matter: mPublic[1]
                  }
                }
              ]
            }
          };
        }
        return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
      };

      const ctx = { input: { edicts: { economic: '修筑官仓以备荒年' } }, results: {}, meta: { aiMode: 'referee' } };
      await c.TM.Referee.Harness.run(ctx, {
        call: stubCall,
        extraItems: [
          { kind: 'engine', from: '引擎', known: false, title: '山匪暗勾粮官', keys: ['place:grain-road'], note: '暗线' },
          { kind: 'order', from: '令', known: true, title: '疏通赈灾粮道', keys: ['place:grain-road'], note: '公开令' }
        ],
        limits: { calls: 1 },
        onPause: async () => ({ action: 'wrap-up' })
      });

      // 裁判内部仍完整掌握全部 4 个自定义记量
      const allInternal = c.TM.Referee.Measures.list(c.GM);
      assert.equal(allInternal.length, 4, '裁判内部必须完整保留全部 4 条记量');
      assert.equal(c.GM.vars['裁判量·暗桩渗透度'].visibility, 'hidden');
      assert.equal(c.GM.vars['裁判量·暗桩渗透度'].sourceVisibility, 'hidden');
      assert.equal(c.GM.vars['裁判量·暗桩渗透度'].publicBasis, null);
      assert.equal(c.GM.vars['裁判量·混合未证量'].visibility, 'hidden');
      assert.equal(c.GM.vars['裁判量·官仓内部损耗估'].visibility, 'hidden');
      assert.equal(c.GM.vars['裁判量·官仓修筑度'].visibility, 'public');
      assert.equal(c.GM.vars['裁判量·官仓修筑度'].publicBasis.kind, 'order');
      assert.equal(c.TM.Referee.Measures.listPublic(c.GM).length, 1);

      // 再塞入一条「无凭据旧档/伪造公开」记量验证默认收紧
      c.GM.vars['裁判量·伪造无凭据'] = {
        originKind: 'referee-register', value: 88, min: 0, max: 100, unit: '点',
        visibility: 'public', description: '旧档暗事', reason: '旧档机密缘由'
      };

      // 旧版全部变量弹窗：只露 1 条合法公开记量，4 条隐藏/无凭据既不入记量组也不掉入运行时变量组
      c.openAllVarsModal();
      const oldHtml = c._testIO.byId['all-vars-body'].innerHTML;
      assert.match(oldHtml, /推演自定义记量（1 \/ 上限 100）/);
      assert.match(oldHtml, /官仓修筑度/);
      assert.match(oldHtml, /本期官仓修筑公开进展/);
      assert.match(oldHtml, /公开凭据：玩家令旨/);
      assert.doesNotMatch(oldHtml, /暗桩渗透度|企图伪装公开|混合未证量|土匪勾结|官仓内部损耗估|伪造无凭据|旧档机密缘由|吃回扣|涉贪墨/);

      // 新版诸般数目：同样只露 1 条合法公开记量，零内部缘由泄漏
      const { doc } = makeEsmDom();
      sharedEsmWin.GM = structuredClone(c.GM);
      sharedEsmWin.P = structuredClone(c.P);
      sharedEsmWin.TM = { Referee: { Measures: c.TM.Referee.Measures } };
      sharedEsmWin.document = doc;
      globalThis.document = doc;
      globalThis.Node = doc.createElement('div').constructor;
      const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
      const { openAllVars } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/allvars.js')).href);

      const av = select.allVariables();
      assert.equal(av.measures.length, 1);
      assert.equal(av.measures[0].bare, '官仓修筑度');
      assert.equal(av.measures[0].desc, '本期官仓修筑公开进展');
      assert.equal(av.measures[0].basisLabel, '玩家令旨');
      assert.equal(av.runtime.some((r) => /裁判量·/.test(r.key)), false, '未公开的裁判量绝不可落入新版运行时变量');

      const jv = openAllVars({ game: { select } });
      assert.match(jv.body.textContent, /官仓修筑度/);
      assert.match(jv.body.textContent, /本期官仓修筑公开进展/);
      assert.doesNotMatch(jv.body.textContent, /暗桩渗透度|企图伪装公开|混合未证量|官仓内部损耗估|伪造无凭据|吃回扣|涉贪墨/);
      const onlyCard = jv.body.querySelector('.av-measure');
      assert.equal(onlyCard.title, '公开凭据：玩家令旨');
      jv.close('test');
    });

    // =========================================================================
    // 9. 对抗回归（阻断3 + 建议1/2）：非元首新版人物窗/详传履历接通结案 + P.variables 隐藏 + 浮点精度
    // =========================================================================
    await test('9. 对抗回归：非元首新版人物窗与详传履历接通结案摘要、同名 P.variables 隐藏与小数范围精度', async () => {
      // 9a. 真实非元首 Harness.run（5 项未核必审面 + 2 项已知留案 + 1 项隐案）→ _endTurn_finalizeRecords → GM._personalAnnals
      const cNs = setupClassic({ nonSovereign: true });
      cNs.GM.currentIssues = [];
      cNs.GM.memorials = [];
      assert.equal(cNs.TM.PerspectiveInfer.isSovereignMode(cNs.GM), false);
      cNs.TM.Timeline.schedule(cNs.GM, {
        id: 'ns-hid-1', title: '绝密·密信截杀计划', kind: 'deadline', day: cNs.GM.simDay, visibility: 'hidden'
      });
      cNs.TM.Timeline.advanceToDay(cNs.GM, cNs.GM.simDay);

      const ctxNs = { input: { xinglu: '视察西关粮库并复核堤坝' }, results: {}, meta: { aiMode: 'referee' } };
      await cNs.TM.Referee.Harness.run(ctxNs, {
        call: async (conv) => {
          if (/独立史官/.test(String(conv.system || ''))) throw new Error('force-deterministic-historian');
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '暂收工', toolCalls: [] } };
        },
        extraItems: [
          { kind: 'order', from: '令', known: true, title: '核查西关粮库余粮', keys: ['order:ns-grain'] }
        ],
        limits: { calls: 1 },
        onPause: async () => ({ action: 'wrap-up' })
      });
      cNs.GM.turn += 1;
      cNs._endTurn_finalizeRecords(...cNs.TM.Endturn.Validity.renderArgs(ctxNs));

      const rawAnnals = cNs.TM.PerspectiveInfer.getPersonalAnnals(cNs.GM, 'c-a');
      assert.equal(rawAnnals.length, 1);
      assert.equal(rawAnnals[0].refereeCloseout.unverifiedFacets.length, 5, '应保留全部 5 项未核必审面');
      assert.equal(rawAnnals[0].refereeCloseout.deferredVisible.length, 2, '应保留 2 项玩家已知留案');
      // 再追加一条试验态个人年谱（验证绝不展露假结案）
      cNs.GM._personalAnnals['c-a'].push({
        id: 'annal_trial', turn: 4, date: '某朝三年四月', title: '试验个人年谱', summary: '试验摘要',
        generatedBy: 'endturn.referee-receipts',
        refereeCloseout: { badge: '非元首试验假徽章', deferredVisible: [{ title: '试验泄密' }] }
      });

      // 走真实新版 UI 入口：adapter/bio.js → screens/renwu.js（desk「史」入口 tab:'career'）+ screens/bio.js（详传 纪传页 + 导出）
      const { doc, downloads } = makeEsmDom();
      const blobs = [];
      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      globalThis.Blob = class FakeBlob { constructor(parts) { this.text = parts.join(''); blobs.push(this.text); } };
      URL.createObjectURL = (b) => 'blob:mock/' + blobs.indexOf(b.text);
      URL.revokeObjectURL = () => {};
      doc.createElementNS = (_ns, tag) => doc.createElement(tag);
      try {
        sharedEsmWin.GM = structuredClone(cNs.GM);
        sharedEsmWin.P = structuredClone(cNs.P);
        sharedEsmWin.TM = { Referee: { Measures: cNs.TM.Referee.Measures } };
        sharedEsmWin.TMZhi = {
          __parts: {
            adaptChar: (ch) => Object.assign({
              officeTitles: [ch.officialTitle || ch.title || ''],
              wuchang: {}, relationships: [], impressions: [], bloodRelatives: [],
              memory: [], lifeExp: [], career: [], arcs: [], works: [], traits: [],
              intelligence: 60, valor: 50, military: 55, administration: 65, management: 60, diplomacy: 55, charisma: 58, benevolence: 62
            }, ch),
            arcTypeCN: (t) => t || '纪事'
          }
        };
        sharedEsmWin.localStorage = { getItem: () => '', setItem() {}, removeItem() {} };
        sharedEsmWin.document = doc;
        globalThis.document = doc;
        globalThis.Node = doc.createElement('div').constructor;
        globalThis.getComputedStyle = () => ({ getPropertyValue: () => '10', top: '0', paddingTop: '0', rowGap: '0' });

        const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
        const bioAdp = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/bio.js')).href);
        const { createRenwu } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/renwu.js')).href);
        const { createBio } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/bio.js')).href);
        const { openAllVars } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/allvars.js')).href);

        // adapter/bio.js 核验
        const personData = bioAdp.person('沈甲');
        const careerWithRc = personData.career.filter((x) => x.refereeCloseout);
        assert.equal(careerWithRc.length, 1, 'bio.person().career 应保留正式裁判年谱的 refereeCloseout 且屏蔽试验态');
        assert.equal(careerWithRc[0].refereeCloseout.unverifiedFacets.length, 5);
        assert.equal(careerWithRc[0].refereeCloseout.deferredVisible.length, 2);
        assert.equal(personData.personalAnnals[0].refereeCloseout.unverifiedFacets.length, 5);
        assert.equal(personData.personalAnnals[1].refereeCloseout, null, '试验态个人年谱 refereeCloseout 必为 null');

        // screens/renwu.js（非元首桌面「史」真实入口：renwu.show('沈甲', { tab: 'career' })）
        const root = doc.createElement('div');
        doc.body.append(root);
        const fakeGame = { select, bio: bioAdp, on() {} };
        const rw = createRenwu({
          root, game: fakeGame,
          viewer: () => ({ name: '沈甲', player: true, sovereign: false, lord: '主上' }),
          can: () => ({}),
          onAudience() {}, onLetter() {}, onOffice() {}, onBio() {}, onFind() {}
        });
        rw.show('沈甲', { tab: 'career' });
        const rwRef = root.querySelector('.rw-referee');
        assert.ok(rwRef, '非元首人物窗履历页必须渲染 .rw-referee 结案摘要');
        assert.match(rwRef.textContent, /核结/);
        assert.match(rwRef.textContent, /未核必审面 五/);
        assert.match(rwRef.textContent, /本期以下必审面未获核验/);
        assert.match(rwRef.textContent, /核查西关粮库余粮/);
        assert.match(rwRef.textContent, /视察西关粮库/);
        assert.doesNotMatch(rwRef.textContent, /绝密·密信截杀计划|非元首试验假徽章/);

        // screens/bio.js（详传 纪传页 + 导出）
        const bioRoot = doc.createElement('div');
        doc.body.append(bioRoot);
        const bioScreen = createBio({
          root: bioRoot, game: fakeGame,
          profile: () => ({ tier: 'provincial', self: '本官', bio: { lord: '主上', now: '主上', note: '批注' } }),
          viewer: () => '沈甲'
        });
        bioScreen.show('沈甲', 'career');
        const lzRef = bioRoot.querySelector('.lz-referee');
        assert.ok(lzRef, '详传纪传页必须渲染 .lz-referee 结案摘要');
        assert.match(lzRef.textContent, /未核必审面 五/);
        assert.match(lzRef.textContent, /核查西关粮库余粮/);
        assert.doesNotMatch(lzRef.textContent, /绝密·密信截杀计划|非元首试验假徽章/);

        const expBtn = bioRoot.querySelectorAll('.lz-acts button').find((b) => b.textContent === '导出');
        assert.ok(expBtn, '详传应有导出按钮');
        expBtn.click();
        assert.ok(downloads.length >= 1 && blobs.length >= 1);
        const bioExport = blobs[blobs.length - 1];
        assert.match(bioExport, /〔核结〕/);
        assert.match(bioExport, /〔未核必审面〕/);
        assert.match(bioExport, /〔留案待续〕.*核查西关粮库余粮/);
        assert.doesNotMatch(bioExport, /绝密·密信截杀计划|非元首试验假徽章/);

        // 9b. 建议1 + 建议2：同名 P.variables 隐藏判定 + 绝对值 >= 1 的小数精度保留（1.1～1.49）
        const cVars = setupClassic();
        cVars.P.variables = [
          { name: '公开剧本量', value: 1.25, unit: '点', description: '公开变量' },
          { name: '剧本隐量', value: 12, hidden: true, description: '剧本标记隐藏' },
          { name: '同名运行时暗量', value: 3, description: '剧本看似公开但运行时隐蔽' },
          { name: '裁判量·撞名私密量', value: 1, description: '与未公开裁判量撞名' }
        ];
        cVars.GM.vars = {
          '公开剧本量': { value: -1.75, unit: '点' },
          '同名运行时暗量': { value: 99, visibility: 'hidden' },
          '裁判量·撞名私密量': { originKind: 'referee-register', visibility: 'hidden', value: 7, min: 0, max: 10, unit: '点', description: '暗量' },
          '裁判量·浮点刻度': {
            originKind: 'referee-register', value: 1.25, min: 1.1, max: 1.49, unit: '点',
            owner: '全局', description: '内部', reason: '内部',
            visibility: 'public', sourceVisibility: 'public',
            publicBasis: { kind: 'order', ref: 'order:t', label: '玩家令旨' },
            publicDescription: '测试绝对值大于一的小数区间'
          },
          '裁判量·微小正数': {
            originKind: 'referee-register', value: 0.0002, min: 0, max: 1, unit: '点',
            owner: '全局', description: '内部', reason: '内部',
            visibility: 'public', sourceVisibility: 'public',
            publicBasis: { kind: 'order', ref: 'order:t2', label: '玩家令旨' },
            publicDescription: '测试微小正小数不归零'
          }
        };

        // 旧版：只显示「公开剧本量」，隐藏 3 项既不在剧本组也不掉入运行时组
        cVars.openAllVarsModal();
        const oldVarsHtml = cVars._testIO.byId['all-vars-body'].innerHTML;
        assert.match(oldVarsHtml, /剧本编辑变量（1）/, '旧版剧本组计数只计可见项');
        assert.match(oldVarsHtml, /公开剧本量/);
        assert.doesNotMatch(oldVarsHtml, /剧本隐量|同名运行时暗量|撞名私密量/, '同名 P.variables 不得绕过旧版隐藏判定');

        // 新版：同样拦截同名 P.variables，且 1.1～1.49 / -1.75 / 1.25 / 0.0002 精度不丢失
        sharedEsmWin.GM = structuredClone(cVars.GM);
        sharedEsmWin.P = structuredClone(cVars.P);
        sharedEsmWin.TM = { Referee: { Measures: cVars.TM.Referee.Measures } };
        const av2 = select.allVariables();
        assert.deepEqual(av2.scenario.map((x) => x.key), ['公开剧本量'], '新版 scenario 不得放行任何隐藏或同名暗量');
        assert.equal(av2.runtime.length, 0, '被隐藏的同名 P.variables 不得掉入 runtime');
        assert.equal(av2.measures.length, 2);

        const jv2 = openAllVars({ game: { select } });
        const txt2 = jv2.body.textContent;
        assert.doesNotMatch(txt2, /剧本隐量|同名运行时暗量|撞名私密量/);
        assert.match(txt2, /−1\.75点/, '绝对值大于 1 的负小数不得丢失小数位');
        assert.match(txt2, /1\.25点/, '绝对值大于 1 的正小数不得丢失小数位');
        assert.match(txt2, /范围 1\.1～1\.49/, '范围 1.1～1.49 必须原样保留精度而非显示 1～1');
        assert.match(txt2, /0\.0002点/, '微小正小数不得四舍五入为 0');
        jv2.close('test');
      } finally {
        URL.createObjectURL = origCreate;
        URL.revokeObjectURL = origRevoke;
      }
    });

    // =========================================================================
    // 10. 对抗回归（二轮阻断1）：公开凭据必须与具体稳定编号和当前案号绑定，禁通配/无关事件借壳
    // =========================================================================
    await test('10. 对抗回归：registerMeasure 公开凭据严格绑定具体稳定编号与本案，无关公告与无关排期均拒公开', async () => {
      const c = setupClassic();
      // 世界中已存在一条无关天下公告 + 一条无关真实公开排期（不属于混合件 mMixed）
      c.GM.evtLog.push({ id: 'evt-unrelated-99', turn: c.GM.turn, type: '天下', credibility: 'public', text: '京师晴朗无异事' });
      assert.equal(c.TM.Timeline.schedule(c.GM, {
        id: 'pub-unrelated-tl', title: '无关公开排期·秋闱放榜', kind: 'deadline', day: c.GM.simDay + 10, visibility: 'public'
      }).ok, true);

      let round = 0;
      let mMixedId = '';
      let msgReceiptId = '';
      let msgEvtRef = '';
      const stubCall = async (conv) => {
        if (/独立史官/.test(String(conv.system || ''))) throw new Error('force-deterministic-historian');
        round++;
        const allText = String((conv.messages || []).map((m) => {
          const rTxt = Array.isArray(m.results) ? m.results.map((r) => '[' + r.receipt + '] ' + (r.content || '')).join('\n') : '';
          return (m.text || '') + '\n' + rTxt;
        }).join('\n'));
        const allResults = [];
        for (const m of (conv.messages || [])) {
          if (Array.isArray(m.results)) allResults.push(...m.results);
        }
        if (round === 1) {
          const mm = allText.match(/- (m\d+)「[^」]*赈灾粮道[^」]*」/);
          assert.ok(mm, '应定位混合件 mMixed');
          mMixedId = mm[1];
          return {
            ok: true, stop: 'tool_use', usage: { input: 40, output: 40 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [
                // A: 传不存在的 evtLog 编号 → 必须降级 hidden，绝不可改写成 evtLog:t3
                {
                  id: 'b1', name: 'registerMeasure',
                  input: {
                    name: '伪凭据暗量甲', unit: '点', min: 0, max: 100, value: 11,
                    description: '混合暗量甲', reason: '试图借不存在的 evtLog 编号公开',
                    visibility: 'public', publicDescription: '伪装公开甲', publicRef: 'evtLog:不存在编号',
                    matter: mMixedId
                  }
                },
                // B: 传裸 'evtLog' 通配 → 必须降级 hidden
                {
                  id: 'b2', name: 'registerMeasure',
                  input: {
                    name: '裸通配暗量乙', unit: '点', min: 0, max: 100, value: 22,
                    description: '混合暗量乙', reason: '试图借裸 evtLog 公开',
                    visibility: 'public', publicDescription: '伪装公开乙', publicRef: 'evtLog',
                    matter: mMixedId
                  }
                },
                // C: 传无关真实公开排期 → 必须降级 hidden
                {
                  id: 'b3', name: 'registerMeasure',
                  input: {
                    name: '无关排期暗量丙', unit: '点', min: 0, max: 100, value: 33,
                    description: '混合暗量丙', reason: '试图借无关公开排期公开',
                    visibility: 'public', publicDescription: '伪装公开丙', publicRef: 'timeline:pub-unrelated-tl',
                    matter: mMixedId
                  }
                },
                // D: 传其他案件的令旨键 order:military → 必须降级 hidden
                {
                  id: 'b4', name: 'registerMeasure',
                  input: {
                    name: '跨案令旨暗量丁', unit: '点', min: 0, max: 100, value: 44,
                    description: '混合暗量丁', reason: '试图借另一案的 order:military 公开',
                    visibility: 'public', publicDescription: '伪装公开丁', publicRef: 'order:military',
                    matter: mMixedId
                  }
                },
                // E1: 先在本案正式发一条天下公开消息 + 一条本案公开排期，作为本案真实公开凭据
                {
                  id: 'b5', name: 'message',
                  input: { layer: 'world', text: '有司布告疏通赈灾粮道工程开工', evidence: '本案公开令旨', matter: mMixedId }
                },
                {
                  id: 'b6', name: 'timeline',
                  input: { action: 'schedule', id: 'pub-bound-tl', afterDays: 6, kind: 'deadline', visibility: 'public', title: '粮道首段验收', matter: mMixedId }
                }
              ]
            }
          };
        }
        if (round === 2) {
          const b5Res = allResults.find((r) => r.id === 'b5');
          assert.ok(b5Res && !b5Res.isError && b5Res.receipt, '第 1 轮公开消息应返回回执号');
          msgReceiptId = b5Res.receipt;
          const refMatch = String(b5Res.content || '').match(/凭据：(referee-evt:[^）]+)/);
          assert.ok(refMatch, '天下公开消息回执应附本案绑定凭据 ref');
          msgEvtRef = refMatch[1];
          return {
            ok: true, stop: 'tool_use', usage: { input: 40, output: 40 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [
                // E2: 凭本案真实公开回执号登记公开记量 → 必须通过并绑定 matterId
                {
                  id: 'b7', name: 'registerMeasure',
                  input: {
                    name: '粮道通航度', unit: '点', min: 0, max: 100, value: 55,
                    description: '内部备注：含山匪暗中盘查估算', reason: '内部缺口：粮道无专账',
                    visibility: 'public', publicDescription: '赈灾粮道公开疏通进度', publicRef: msgReceiptId,
                    matter: mMixedId
                  }
                },
                // E3: 凭本案真实绑定 evtLog:<referee-evt:...> 登记公开记量 → 也应通过并绑定 matterId
                {
                  id: 'b7b', name: 'registerMeasure',
                  input: {
                    name: '粮道疏浚里程', unit: '里', min: 0, max: 500, value: 80,
                    description: '内部备注：含暗桩估算', reason: '内部缺口：里程无专账',
                    visibility: 'public', publicDescription: '赈灾粮道已疏通里程', publicRef: 'evtLog:' + msgEvtRef,
                    matter: mMixedId
                  }
                },
                // F: 凭本案真实公开排期登记公开记量 → 必须通过并绑定 matterId
                {
                  id: 'b8', name: 'registerMeasure',
                  input: {
                    name: '粮道分段工期', unit: '日', min: 0, max: 60, value: 6,
                    description: '内部备注：含暗桩阻滞估算', reason: '内部缺口：工期无专账',
                    visibility: 'public', publicDescription: '赈灾粮道公开验收倒计', publicRef: 'timeline:pub-bound-tl',
                    matter: mMixedId
                  }
                }
              ]
            }
          };
        }
        return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
      };

      const ctx = { input: { edicts: { military: '整饬北镇军纪' } }, results: {}, meta: { aiMode: 'referee' } };
      const runRes = await c.TM.Referee.Harness.run(ctx, {
        call: stubCall,
        extraItems: [
          { kind: 'engine', from: '引擎', known: false, title: '山匪暗勾粮官', keys: ['place:grain-bind'], note: '暗线' },
          { kind: 'order', from: '令', known: true, title: '疏通赈灾粮道', keys: ['place:grain-bind'], note: '公开令' }
        ],
        limits: { calls: 2 },
        onPause: async () => ({ action: 'wrap-up' })
      });
      assert.equal(runRes && runRes.meta && runRes.meta.aiModeContract && runRes.meta.aiModeContract.ok, true);

      assert.equal(c.GM.vars['裁判量·伪凭据暗量甲'].visibility, 'hidden', '不存在的 evtLog 编号绝不可放行');
      assert.equal(c.GM.vars['裁判量·伪凭据暗量甲'].publicBasis, null, '不得擅自改写成 evtLog:t3');
      assert.equal(c.GM.vars['裁判量·裸通配暗量乙'].visibility, 'hidden', '裸 evtLog 通配绝不可放行');
      assert.equal(c.GM.vars['裁判量·无关排期暗量丙'].visibility, 'hidden', '无关公开排期绝不可放行');
      assert.equal(c.GM.vars['裁判量·跨案令旨暗量丁'].visibility, 'hidden', '跨案令旨键绝不可放行');

      assert.equal(c.GM.vars['裁判量·粮道通航度'].visibility, 'public', '本案真实公开回执应放行公开');
      assert.equal(c.GM.vars['裁判量·粮道通航度'].publicBasis.matterId, mMixedId);
      assert.equal(c.GM.vars['裁判量·粮道通航度'].publicBasis.ref, 'receipt:' + msgReceiptId);
      assert.equal(c.GM.vars['裁判量·粮道疏浚里程'].visibility, 'public', '本案绑定 evtLog:<referee-evt> 应放行公开');
      assert.equal(c.GM.vars['裁判量·粮道疏浚里程'].publicBasis.matterId, mMixedId);
      assert.equal(c.GM.vars['裁判量·粮道疏浚里程'].publicBasis.ref, 'evtLog:' + msgEvtRef);
      assert.equal(c.GM.vars['裁判量·粮道分段工期'].visibility, 'public', '本案真实公开排期应放行公开');
      assert.equal(c.GM.vars['裁判量·粮道分段工期'].publicBasis.matterId, mMixedId);
      assert.equal(c.GM.vars['裁判量·粮道分段工期'].publicBasis.ref, 'timeline:pub-bound-tl');

      // 旧版与新版两端只展示 E2、E3、F 三条合法公开量，A/B/C/D 四条全零泄露
      c.openAllVarsModal();
      const oldH = c._testIO.byId['all-vars-body'].innerHTML;
      assert.match(oldH, /推演自定义记量（3 \/ 上限 100）/);
      assert.match(oldH, /粮道通航度/);
      assert.match(oldH, /粮道疏浚里程/);
      assert.match(oldH, /粮道分段工期/);
      assert.doesNotMatch(oldH, /伪凭据暗量甲|裸通配暗量乙|无关排期暗量丙|跨案令旨暗量丁|山匪暗中盘查|暗桩阻滞/);

      const { doc } = makeEsmDom();
      sharedEsmWin.GM = structuredClone(c.GM);
      sharedEsmWin.P = structuredClone(c.P);
      sharedEsmWin.TM = { Referee: { Measures: c.TM.Referee.Measures } };
      sharedEsmWin.document = doc;
      globalThis.document = doc;
      globalThis.Node = doc.createElement('div').constructor;
      const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
      const av = select.allVariables();
      assert.deepEqual(av.measures.map((x) => x.bare).sort(), ['粮道分段工期', '粮道疏浚里程', '粮道通航度']);
      assert.equal(av.runtime.some((x) => /裁判量·/.test(x.key)), false);
    });

    // =========================================================================
    // 11. 对抗回归（二轮阻断2）：edit 禁绕过记量可见性与上限 + 正式 setMeasureVisibility 主动公开/收回
    // =========================================================================
    await test('11. 对抗回归：edit 严禁改写记量元数据与上限，显式公开/收回须走正式 setMeasureVisibility', async () => {
      const c = setupClassic();
      c.P.conf.refereeMeasureCap = 1;
      c.GM.vars['普通隐秘量'] = { value: 7, hidden: true, description: '不可经 edit 取消隐藏' };
      assert.equal(c.TM.Timeline.schedule(c.GM, {
        id: 'hid-cap-tl', title: '隐案·北城暗探渗透', kind: 'deadline', day: c.GM.simDay, visibility: 'hidden'
      }).ok, true);
      c.TM.Timeline.advanceToDay(c.GM, c.GM.simDay);

      let round = 0;
      let hidMatterId = '';
      let pubMatterId = '';
      const receiptLog = [];
      const stubCall = async (conv) => {
        if (/独立史官/.test(String(conv.system || ''))) throw new Error('force-deterministic-historian');
        round++;
        const msgs = conv.messages || [];
        for (const m of msgs) {
          if (Array.isArray(m.results)) {
            for (const r of m.results) {
              if (!receiptLog.some((x) => x.id === r.id)) receiptLog.push(r);
            }
          }
        }
        const fullText = msgs.map((m) => m.text || '').join('\n');
        if (round === 1) {
          hidMatterId = fullText.match(/- (m\d+)「[^」]*北城暗探渗透[^」]*」/)[1];
          pubMatterId = fullText.match(/- (m\d+)「[^」]*整顿北城防务[^」]*」/)[1];
          return {
            ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [
                {
                  id: 'm1', name: 'registerMeasure',
                  input: {
                    name: '暗探密数', unit: '人', min: 0, max: 100, value: 14,
                    description: '内部机密：北城已查获暗探人数', reason: '追踪隐案暗探',
                    matter: hidMatterId
                  }
                }
              ]
            }
          };
        }
        if (round === 2) {
          // 先在独立一轮经正式 inspect_path 探查受控元数据字段（模拟真实 inspect_path → 次轮 edit 绕过链）
          return {
            ok: true, stop: 'tool_use', usage: { input: 20, output: 20 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [
                { id: 'm2a', name: 'inspect_path', input: { path: 'vars.裁判量·暗探密数.visibility' } },
                { id: 'm2b', name: 'inspect_path', input: { path: 'vars.裁判量·暗探密数.originKind' } },
                { id: 'm2c', name: 'inspect_path', input: { path: 'vars.普通隐秘量.hidden' } }
              ]
            }
          };
        }
        if (round === 3) {
          return {
            ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [
                // 跨轮 edit 篡改 visibility / originKind / 普通隐秘量.hidden / 绕过 cap=1
                { id: 'm3', name: 'edit', input: { edits: [{ path: 'vars.裁判量·暗探密数.visibility', op: 'set', value: 'public' }], reason: '企图偷改公开', matter: hidMatterId } },
                { id: 'm4', name: 'edit', input: { edits: [{ path: 'vars.裁判量·暗探密数.originKind', op: 'set', value: 'ordinary' }], reason: '企图降格为普通变量并绕过上限', matter: hidMatterId } },
                { id: 'm5', name: 'edit', input: { edits: [{ path: 'vars.普通隐秘量.hidden', op: 'set', value: false }], reason: '企图取消隐藏标记', matter: pubMatterId } },
                // 合法修改 .value 仍应允许
                { id: 'm6', name: 'edit', input: { edits: [{ path: 'vars.裁判量·暗探密数.value', op: 'add', value: 6 }], reason: '暗探增至二十', matter: hidMatterId } },
                // cap=1 下再登记第二个量必须被拦截
                { id: 'm7', name: 'registerMeasure', input: { name: '超限第二量', unit: '点', min: 0, max: 10, value: 1, description: '测试超限', reason: '测试', matter: pubMatterId } },
                // 在隐案下调用 setMeasureVisibility 设为 public 必须被拒绝
                { id: 'm8', name: 'setMeasureVisibility', input: { name: '暗探密数', visibility: 'public', publicDescription: '隐案强行公开', reason: '测试隐案拦截', matter: hidMatterId } }
              ]
            }
          };
        }
        if (round === 4) {
          // 裁判在公开案单上主动决定正式公开该量（带本案令旨公开凭据 + 独立玩家可知描述）
          return {
            ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
            assistant: {
              role: 'assistant', text: '',
              toolCalls: [
                {
                  id: 'm9', name: 'setMeasureVisibility',
                  input: {
                    name: '暗探密数', visibility: 'public',
                    publicDescription: '北城公开清查之可疑流民数',
                    publicRef: 'order:military',
                    reason: '朝廷已借整顿防务之名正式布告清查进展',
                    matter: pubMatterId
                  }
                }
              ]
            }
          };
        }
        return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
      };

      const ctx = { input: { edicts: { military: '整顿北城防务' } }, results: {}, meta: { aiMode: 'referee' } };
      const run11 = await c.TM.Referee.Harness.run(ctx, {
        call: stubCall,
        limits: { calls: 4 },
        onPause: async () => ({ action: 'wrap-up' })
      });
      assert.equal(run11 && run11.meta && run11.meta.aiModeContract && run11.meta.aiModeContract.ok, true);

      const byCall = (id) => receiptLog.find((r) => r.id === id);
      assert.equal(byCall('m2a').isError, false, 'inspect_path 只读读取 visibility 不受限');
      assert.equal(byCall('m2b').isError, false, 'inspect_path 只读读取 originKind 不受限');
      assert.equal(byCall('m2c').isError, false, 'inspect_path 只读读取 hidden 不受限');
      assert.equal(byCall('m3').isError, true, '跨轮 edit 篡改 visibility 必须被拦');
      assert.match(byCall('m3').content || '', /setMeasureVisibility/);
      assert.equal(byCall('m4').isError, true, '跨轮 edit 篡改 originKind 必须被拦');
      assert.equal(byCall('m5').isError, true, '跨轮 edit 篡改普通变量 hidden 控制字段必须被拦');
      assert.equal(byCall('m6').isError, false, 'edit 在 [min,max] 内合法改 .value 仍须通过');
      assert.equal(byCall('m7').isError, true, 'originKind 未被改脏，cap=1 仍稳拦第二个记量');
      assert.equal(byCall('m8').isError, true, '隐案下调 setMeasureVisibility(public) 必须被拦');

      const meas = c.GM.vars['裁判量·暗探密数'];
      assert.equal(meas.originKind, 'referee-register');
      assert.equal(meas.value, 20);
      assert.equal(meas.visibility, 'public');
      assert.equal(meas.publicDescription, '北城公开清查之可疑流民数');
      assert.equal(meas.publicBasis.matterId, pubMatterId);

      // 正式公开后：新旧两端展现独立 publicDescription 与「公开凭据：玩家令旨」，仍零泄内部机密描述/缘由
      c.openAllVarsModal();
      const pubOldHtml = c._testIO.byId['all-vars-body'].innerHTML;
      assert.match(pubOldHtml, /暗探密数/);
      assert.match(pubOldHtml, /20人/);
      assert.match(pubOldHtml, /北城公开清查之可疑流民数/);
      assert.match(pubOldHtml, /公开凭据：玩家令旨/);
      assert.doesNotMatch(pubOldHtml, /内部机密：北城已查获暗探人数|追踪隐案暗探|正式布告清查进展/);

      // 再经正式 API 收回为 hidden，并人为在测试快照中篡改另一条「裁判量·伪普通」的 originKind='ordinary' 验证 UI 纵深防御
      const hideRes = c.TM.Referee.Measures.setVisibility(c.GM, { name: '暗探密数', visibility: 'hidden' });
      assert.equal(hideRes.ok, true);
      c.GM.vars['裁判量·伪普通'] = { originKind: 'ordinary', value: 99, description: '绝不可借篡改 originKind 掉入运行时变量' };
      c.openAllVarsModal();
      const hiddenOldHtml = c._testIO.byId['all-vars-body'].innerHTML;
      assert.doesNotMatch(hiddenOldHtml, /暗探密数|伪普通|绝不可借篡改/);

      const { doc } = makeEsmDom();
      sharedEsmWin.GM = structuredClone(c.GM);
      sharedEsmWin.P = structuredClone(c.P);
      sharedEsmWin.TM = { Referee: { Measures: c.TM.Referee.Measures } };
      sharedEsmWin.document = doc;
      globalThis.document = doc;
      globalThis.Node = doc.createElement('div').constructor;
      const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
      const av = select.allVariables();
      assert.equal(av.measures.length, 0);
      assert.equal(av.runtime.some((x) => /暗探密数|伪普通/.test(x.key)), false, '裁判量·前缀即使 originKind 被损坏也绝不掉入新版运行时变量');
    });

    // =========================================================================
    // 12. 对抗回归（二轮阻断3）：旧史记 HTML 缓存全入口脱敏（浏览、弹窗、前后翻回合、要闻标签），保留正常旧史排版
    // =========================================================================
    await test('12. 对抗回归：旧史记 sj.html 缓存在历史浏览与前后翻回合全入口强制脱敏且保留旧史正文', async () => {
      const c = setupClassic();
      const legacyUntouchedHtml = '<div class="tr-section shilu"><div class="tr-shilu">普通旧史正文原样排版<b>保留</b>。</div></div>';
      c.GM.shijiHistory = [
        {
          turn: 1, time: '某朝一年正月', generatedBy: 'endturn.sc1d',
          szjTitle: '普通旧史回', shizhengji: '普通旧史。', html: legacyUntouchedHtml
        },
        {
          turn: 2, time: '某朝一年二月', generatedBy: 'endturn.referee-formal-receipts',
          szjTitle: '正式裁判缓存泄密回', shizhengji: '河工核办记要。', turnSummary: '河工核办记要。',
          refereeCloseout: {
            badge: '已核结 5/6 件，落账 1 条，留案 1 件',
            unverifiedFacets: [],
            deferredVisible: [{ title: '户部河工请款', reason: '密谋待时', known: true }]
          },
          html: '<div class="tr-referee-sheet"><div class="tr-referee-box"><div class="tr-referee-deferred"><ul><li><strong>户部河工请款</strong><span class="tr-referee-reason">（密谋待时）</span></li></ul></div></div><div class="tr-section szj"><p>河工核办记要。</p></div></div>'
        },
        {
          turn: 3, time: '某朝一年三月', generatedBy: 'endturn.sc1d',
          szjTitle: '混合旧档带缓存盒回', shizhengji: '旧史正史记。',
          refereeCloseout: {
            badge: '已核结 4/5 件',
            unverifiedFacets: [],
            deferredVisible: [{ title: '边屯请粮', reason: '旧缓存密谋待时', known: true }]
          },
          html: '<div class="tr-referee-box"><div>内层巢状<span>旧缓存密谋待时</span></div></div><div class="tr-section szj"><p>正常旧史正文与排版</p></div>'
        },
        {
          turn: 4, time: '某朝一年四月', generatedBy: 'endturn.referee-receipts',
          szjTitle: '试验态带伪缓存回', shizhengji: '试验回执。',
          refereeCloseout: { badge: '试验假徽章', deferredVisible: [{ title: '试验泄密', reason: '试验密谋' }] },
          html: '<div class="tr-referee-box">试验缓存泄漏密谋</div><div class="tr-section szj"><p>试验回执正文</p></div>'
        }
      ];

      // 1) _sjlRecordHtmlByIdx 逐条核验
      assert.equal(c._sjlRecordHtmlByIdx(0), legacyUntouchedHtml, '普通旧史 HTML 必须逐字节原样保留');
      const h1 = c._sjlRecordHtmlByIdx(1);
      assert.doesNotMatch(h1, /密谋待时/, '正式裁判回存在 sj.html 缓存时也绝不可透出内部缘由');
      assert.match(h1, /尚无回奏，留待下期续办/);
      const h2 = c._sjlRecordHtmlByIdx(2);
      assert.doesNotMatch(h2, /旧缓存密谋待时/, '含旧缓存 tr-referee-box 的历史记录必须剥离旧盒并重生脱敏盒');
      assert.match(h2, /尚无回奏，留待下期续办/);
      assert.match(h2, /正常旧史正文与排版/, '剥离旧盒后必须完整保留正常旧史正文与排版');
      const h3 = c._sjlRecordHtmlByIdx(3);
      assert.doesNotMatch(h3, /tr-referee-box|试验缓存泄漏密谋/, '试验态缓存盒必须彻底剥离');
      assert.match(h3, /试验回执正文/);

      // 2) 真实 showTurnResult + _trNavTurn 前后翻回合核验
      c.showTurnResult(c.GM.shijiHistory[1].html, 1);
      assert.doesNotMatch(c._testIO.byId['turn-body'].innerHTML, /密谋待时/, 'showTurnResult 直传旧缓存 sj.html 时也必须脱敏');
      assert.match(c._testIO.byId['turn-body'].innerHTML, /尚无回奏，留待下期续办/);
      assert.equal(c._trDetectCritical(c.GM.shijiHistory[1]).some((t) => t.cls === 'scheme'), false, '缓存盒内残留的「密谋」不得触发伪密谋要闻签');

      c._trNavTurn(1); // 翻至索引 2
      assert.equal(c.GM._trCurrentIdx, 2);
      assert.doesNotMatch(c._testIO.byId['turn-body'].innerHTML, /旧缓存密谋待时/, '翻回合至索引 2 必须脱敏旧缓存');
      assert.match(c._testIO.byId['turn-body'].innerHTML, /正常旧史正文与排版/);

      c._trNavTurn(1); // 翻至索引 3（试验态）
      assert.equal(c.GM._trCurrentIdx, 3);
      assert.doesNotMatch(c._testIO.byId['turn-body'].innerHTML, /tr-referee-box|试验缓存泄漏密谋/);

      c._trNavTurn(-1);
      c._trNavTurn(-1);
      c._trNavTurn(-1); // 翻回索引 0（普通旧史）
      assert.equal(c.GM._trCurrentIdx, 0);
      assert.equal(c._testIO.byId['turn-body'].innerHTML, legacyUntouchedHtml, '翻回普通旧史须原样保留排版');
    });

    // =========================================================================
    // 13. 对抗回归（二轮阻断4 + 建议1/2）：进度条不泄混合件数、旧档留案保守兼容、同名非元首稳定 ID 导航与窄小数精度
    // =========================================================================
    await test('13. 对抗回归：progress() 与旧档 _refereeDeferred 不泄混合隐案数、同名非元首按稳定 ID 导航、窄小数范围不压扁', async () => {
      // 13a. 新混合案运行期 progress() 绝不泄出「（并 2 件）」或隐案标题
      const c1 = setupClassic();
      const asm1 = c1.TM.Referee.Casebook.assemble(c1.GM, c1.P, {
        extraItems: [
          { kind: 'engine', from: '引擎', known: false, title: '暗探密谋刺杀', keys: ['place:mix-prog'], note: '绝密' },
          { kind: 'order', from: '令', known: true, title: '公开甲案', keys: ['place:mix-prog'], note: '公开' }
        ]
      });
      const mixItem = asm1.docket.items().find((x) => /公开甲案/.test(x.title));
      assert.ok(mixItem && /并 2 件/.test(mixItem.title), '内部题名供裁判知晓并案数');
      assert.equal(mixItem.publicTitle, '公开甲案', '玩家侧 publicTitle 绝不含并 2 件');

      const progEvents = [];
      let pRound = 0;
      const run1 = asm1.createRun({
        onEvent(ev) { if (ev.type === 'progress') progEvents.push(ev.data); },
        call: async () => {
          pRound++;
          if (pRound === 1) {
            return {
              ok: true, stop: 'tool_use', usage: { input: 20, output: 20 },
              assistant: { role: 'assistant', text: '', toolCalls: [{ id: 'op1', name: 'openMatter', input: { matter: mixItem.id } }] }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '停', toolCalls: [] } };
        },
        limits: { calls: 1 }
      });
      await run1.go();
      assert.ok(progEvents.length > 0, '调卷后应派发 progress 事件');
      assert.ok(progEvents.some((p) => Array.isArray(p.doing) && p.doing.includes('公开甲案')), 'progress().doing 应显示玩家公开题名「公开甲案」');
      assert.doesNotMatch(JSON.stringify(progEvents), /并 2 件|暗探密谋刺杀/, 'progress() 绝不可泄露混合隐案件数或隐案标题');

      // 13b. 旧格式 _refereeDeferred（缺少 publicTitle / hasHiddenSource）经保存/恢复/重新装配后保守兼容
      const c2 = setupClassic();
      c2.GM._refereeDeferred = [
        { id: 'm1', title: '公开甲案（并 2 件）', known: true, reason: '旧档密谋待时', keys: ['place:legacy-mix'] }
      ];
      const snap2 = JSON.parse(JSON.stringify(c2._buildSaveState({ detach: true })));
      c2.GM = snap2.GM;
      c2.P = snap2.P;
      c2._restoreSavedFields();

      const asm2 = c2.TM.Referee.Casebook.assemble(c2.GM, c2.P, {});
      const carry = asm2.docket.items().find((x) => x.kind === 'carry');
      assert.ok(carry, '旧档留案应被续办装配');
      assert.equal(carry.hasHiddenSource, true, '缺 hasHiddenSource 的旧格式留案必须保守标为 true');
      assert.equal(carry.publicTitle, '前期留案', '缺 publicTitle 且无公开源可核实的旧格式留案必须回退中性「前期留案」');

      const carryProg = [];
      let cRound = 0;
      const ctx2 = { input: {}, results: {}, meta: { aiMode: 'referee' } };
      await c2.TM.Referee.Harness.run(ctx2, {
        onEvent(ev) { if (ev.type === 'progress') carryProg.push(ev.data); },
        call: async (conv) => {
          if (/独立史官/.test(String(conv.system || ''))) throw new Error('force-deterministic-historian');
          cRound++;
          const txt = (conv.messages || []).map((m) => m.text || '').join('\n');
          const cid = (txt.match(/- (m\d+)「[^」]*续办留案：公开甲案[^」]*」/) || [])[1];
          if (cRound === 1 && cid) {
            return {
              ok: true, stop: 'tool_use', usage: { input: 20, output: 20 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [
                  { id: 'co1', name: 'openMatter', input: { matter: cid } },
                  // 尝试对旧格式留案无 publicRef 登记 public 记量 → 因 hasHiddenSource=true 必须降级 hidden
                  {
                    id: 'co2', name: 'registerMeasure',
                    input: {
                      name: '旧档续办量', unit: '点', min: 0, max: 100, value: 9,
                      description: '内部', reason: '测试旧档保守边界', visibility: 'public', publicDescription: '不应放行', matter: cid
                    }
                  }
                ]
              }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '停', toolCalls: [] } };
        },
        limits: { calls: 1 },
        onPause: async () => ({ action: 'wrap-up' })
      });
      assert.doesNotMatch(JSON.stringify(carryProg), /并 2 件/, '旧档留案运行期进度条绝不泄「（并 2 件）」');
      assert.doesNotMatch(JSON.stringify(ctx2.results.refereeCloseout), /并 2 件|旧档密谋待时/, '旧档留案公开结案绝不泄「（并 2 件）」或旧内部缘由');
      assert.equal(c2.GM.vars['裁判量·旧档续办量'].visibility, 'hidden', '缺 hasHiddenSource 的旧档留案不可隐式授权公开记量');

      // 13c. 建议1：非元首同名 NPC 排在本人前时，按稳定 ID 导航仍命中本人履历与详传
      const cNs = setupClassic({ nonSovereign: true });
      cNs.GM.chars.unshift({
        id: 'npc-same-name', name: '沈甲', isPlayer: false, alive: true,
        faction: '甲朝', officialTitle: '冒名杂役', title: '冒名杂役', location: '偏远州县', age: 52
      });
      cNs.GM._personalAnnals = {
        'c-a': [{
          id: 'annal_self_1', turn: 3, date: '某朝三年三月', title: '本官巡边纪事', summary: '西关守将亲历记要。',
          refereeCloseout: {
            badge: '已核结 2/7 件，落账 1 条，留案 1 件',
            unverifiedFacets: [{ id: 'facet-military', title: '必审·边事与军情' }],
            deferredVisible: [{ title: '西关防务核查', reason: '尚无回奏，留待下期续办', known: true }],
            wrapped: true
          }
        }]
      };

      const { doc } = makeEsmDom();
      doc.createElementNS = (_ns, tag) => doc.createElement(tag);
      sharedEsmWin.GM = structuredClone(cNs.GM);
      sharedEsmWin.P = structuredClone(cNs.P);
      sharedEsmWin.TM = { Referee: { Measures: cNs.TM.Referee.Measures } };
      sharedEsmWin.TMZhi = {
        __parts: {
          adaptChar: (ch) => Object.assign({
            officeTitles: [ch.officialTitle || ch.title || ''],
            wuchang: {}, relationships: [], impressions: [], bloodRelatives: [],
            memory: [], lifeExp: [], career: [], arcs: [], works: [], traits: [],
            intelligence: 60, valor: 50, military: 55, administration: 65, management: 60, diplomacy: 55, charisma: 58, benevolence: 62
          }, ch),
          arcTypeCN: (t) => t || '纪事'
        }
      };
      sharedEsmWin.localStorage = { getItem: () => '', setItem() {}, removeItem() {} };
      sharedEsmWin.document = doc;
      globalThis.document = doc;
      globalThis.Node = doc.createElement('div').constructor;
      globalThis.getComputedStyle = () => ({ getPropertyValue: () => '10', top: '0', paddingTop: '0', rowGap: '0' });

      const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
      const bioAdp = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/bio.js')).href);
      const { createRenwu } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/renwu.js')).href);
      const { createBio } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/bio.js')).href);
      const { openAllVars } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/allvars.js')).href);

      let bioNavRef = null;
      const root = doc.createElement('div');
      const bioRoot = doc.createElement('div');
      doc.body.append(root, bioRoot);
      const fakeGame = { select, bio: bioAdp, on() {} };
      const bioScreen = createBio({
        root: bioRoot, game: fakeGame,
        profile: () => ({ tier: 'provincial', self: '本官', bio: { lord: '主上', now: '主上', note: '批注' } }),
        viewer: () => ({ id: 'c-a', name: '沈甲' })
      });
      const rw = createRenwu({
        root, game: fakeGame,
        viewer: () => ({ id: 'c-a', name: '沈甲', player: true, sovereign: false, lord: '主上' }),
        can: () => ({}),
        onAudience() {}, onLetter() {}, onOffice() {},
        onBio(ref) { bioNavRef = ref; bioScreen.show(ref, 'career'); },
        onFind() {}
      });
      // 模拟 desk.js:1437 非元首按稳定 ID 打开本人「史」
      rw.show('沈甲', { tab: 'career', id: 'c-a' });
      assert.match(root.textContent, /边城巡抚/, '按稳定 ID 导航必须命中玩家本人而非排在前头的同名 NPC');
      assert.doesNotMatch(root.textContent, /冒名杂役/, '绝不可落入同名 NPC 履历');
      assert.match(root.textContent, /此即本人/);
      assert.ok(root.querySelector('.rw-referee'), '本人履历页必须展示正式结案摘要');
      assert.match(root.querySelector('.rw-referee').textContent, /西关防务核查/);

      // 从人物窗点「详传」也应沿稳定 ID 进入本人详传
      const detailBtn = root.querySelectorAll('.rw-more button').find((b) => b.textContent === '详传');
      assert.ok(detailBtn);
      detailBtn.click();
      assert.equal(bioNavRef && bioNavRef.id, 'c-a', '详传跳转必须携带稳定 ID');
      assert.doesNotMatch(bioRoot.textContent, /冒名杂役/);
      assert.ok(bioRoot.querySelector('.lz-referee'), '本人详传纪传页必须展示正式结案摘要');
      assert.match(bioRoot.querySelector('.lz-referee').textContent, /西关防务核查/);

      // 13d. 建议2：窄小数范围（1.23451～1.23459）保留精确小数不压扁，同时过滤 IEEE-754 尾噪（0.1+0.2→0.3）
      sharedEsmWin.P.variables = [];
      sharedEsmWin.GM.vars = {
        '裁判量·窄幅精密量': {
          originKind: 'referee-register', value: 1.23455, min: 1.23451, max: 1.23459, unit: '点',
          owner: '全局', description: '内部', reason: '内部',
          visibility: 'public', sourceVisibility: 'public',
          publicBasis: { kind: 'order', ref: 'order:prec', label: '玩家令旨', matterId: 'm1' },
          publicDescription: '窄范围高精度小数'
        },
        '裁判量·浮点尾噪量': {
          originKind: 'referee-register', value: 0.1 + 0.2, min: 0, max: 1, unit: '点',
          owner: '全局', description: '内部', reason: '内部',
          visibility: 'public', sourceVisibility: 'public',
          publicBasis: { kind: 'order', ref: 'order:prec2', label: '玩家令旨', matterId: 'm1' },
          publicDescription: '清理浮点尾噪'
        }
      };
      const jvNarrow = openAllVars({ game: { select } });
      const narrowTxt = jvNarrow.body.textContent;
      assert.match(narrowTxt, /1\.23455点/, '窄小数读数须保留完整精度');
      assert.match(narrowTxt, /范围 1\.23451～1\.23459/, '窄小数范围绝不可被三位舍入压扁成 1.235～1.235');
      assert.match(narrowTxt, /0\.3点/, 'IEEE-754 尾噪 0.30000000000000004 应干净显示为 0.3');
      assert.doesNotMatch(narrowTxt, /0\.300000000/);
      jvNarrow.close('test');
    });

    // =========================================================================
    // 14. 对抗回归（三轮阻断1）：跨回合案号 m1 复用绝不串案放行旧排期凭据；同案跨期承接与明确公布既有隐量仍正常
    // =========================================================================
    await test('14. 对抗回归：跨回合案号复用不串案放行旧排期凭据，保留明确公布既有隐量与同案跨期承接能力', async () => {
      const c = setupClassic();
      c.GM.turn = 3;
      c.GM.simDay = 60;
      c.GM.memorials = [];
      c.GM.currentIssues = [];
      c.GM._edictTracker = [];

      // 第 3 回合第 60 日：经正式 Casebook → createRun → timeline.schedule 在河堤案 m1 下登记第 80 日公开验收排期，并登记一条隐秘量
      const asmT3 = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        edicts: { river: '督修北岸河堤并验收石工' }
      });
      const dikeItem = asmT3.docket.items().find((x) => /河堤/.test(x.title));
      assert.ok(dikeItem && dikeItem.id === 'm1', '第 3 回合河堤案应分得 m1');
      assert.ok(dikeItem.originId && /^morg:t3d60/.test(dikeItem.originId), '河堤案须具备跨回合稳定案源身份 originId');

      let t3Round = 0;
      const runT3 = asmT3.createRun({
        call: async () => {
          t3Round++;
          if (t3Round === 1) {
            return {
              ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [
                  {
                    id: 'd1', name: 'timeline',
                    input: { action: 'schedule', id: 'tl-river-dike-80', day: 80, kind: 'deadline', visibility: 'public', title: '河堤石工验收', matter: 'm1' }
                  },
                  {
                    id: 'd2', name: 'registerMeasure',
                    input: {
                      name: '隐秘备忘数', unit: '点', min: 0, max: 100, value: 18,
                      description: '第3回合登记的内部隐秘备忘', reason: '内部观察',
                      visibility: 'hidden', matter: 'm1'
                    }
                  }
                ]
              }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
        },
        limits: { calls: 1 }
      });
      await runT3.go();
      const tlDike = c.TM.Timeline.listPending(c.GM, { visibility: 'public' }).find((e) => e.id === 'tl-river-dike-80');
      assert.ok(tlDike && tlDike.source && tlDike.source.matterId === 'm1' && tlDike.source.matterOrigin === dikeItem.originId, '排期须落盘跨回合稳定 matterOrigin');
      assert.equal(c.GM.vars['裁判量·隐秘备忘数'].visibility, 'hidden');

      // 经正式 SimTime.prepare → commit → Timeline.advanceToDay 进入第 4 回合第 67 日
      c.P.time.daysPerTurn = 7;
      c.GM._tmTime = { version: 1, currentDay: 60, turn: 3, legacy: { throughTurn: 3, daysPerTurn: 30, source: 'test', historyQuality: 'opening' }, segments: [{ startTurn: 3, startDay: 60, daysPerTurn: 7 }], receipts: {} };
      const simWin = c.TM.SimTime.prepare(c.GM);
      assert.equal(simWin.fromDay, 60);
      assert.equal(simWin.toDay, 67);
      c.GM.turn = 4;
      c.TM.SimTime.commit(c.GM, simWin);
      c.TM.Timeline.advanceToDay(c.GM, 67);
      assert.equal(c.TM.SimTime.now(c.GM), 67);

      // 第 4 回合重新装配与河堤完全无关的太学案（同样分得 m1，公开键仅 order:school）
      const asmT4 = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        edicts: { school: '整顿太学学籍并核定膏火' }
      });
      const schoolItem = asmT4.docket.items().find((x) => /太学/.test(x.title));
      assert.ok(schoolItem && schoolItem.id === 'm1', '第 4 回合太学案同样分得 m1');
      assert.notEqual(schoolItem.originId, dikeItem.originId, '跨回合新案 originId 绝不可与旧回合 m1 碰撞');

      let t4Round = 0;
      const t4Results = [];
      const runT4 = asmT4.createRun({
        call: async (conv) => {
          for (const m of (conv.messages || [])) {
            if (Array.isArray(m.results)) {
              for (const r of m.results) if (!t4Results.some((x) => x.id === r.id)) t4Results.push(r);
            }
          }
          t4Round++;
          if (t4Round === 1) {
            return {
              ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [
                  // 尝试借第 3 回合河堤排期作凭据，在太学案 m1 登记公开记量 → 必须降级 hidden
                  {
                    id: 's1', name: 'registerMeasure',
                    input: {
                      name: '学籍额度', unit: '人', min: 0, max: 1000, value: 300,
                      description: '内部太学名额', reason: '试图串案借河堤排期公开',
                      visibility: 'public', publicDescription: '伪借河堤排期的学籍额度',
                      publicRef: 'timeline:tl-river-dike-80', matter: 'm1'
                    }
                  },
                  // 同时查看既有隐量，供次轮测试 setMeasureVisibility
                  { id: 's2', name: 'inspect_path', input: { path: 'vars.裁判量·隐秘备忘数.value' } }
                ]
              }
            };
          }
          if (t4Round === 2) {
            return {
              ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [
                  // setMeasureVisibility 借旧回合河堤排期在太学案 m1 公开既有隐量 → 必须拒绝
                  {
                    id: 's3', name: 'setMeasureVisibility',
                    input: {
                      name: '隐秘备忘数', visibility: 'public',
                      publicDescription: '伪借河堤排期公开既有隐量',
                      publicRef: 'timeline:tl-river-dike-80',
                      reason: '测试跨回合串案拦截', matter: 'm1'
                    }
                  },
                  // 正例 1：改用本案真实公开令旨 order:school 公开既有隐量 → 必须成功（保留裁判主动公布既有隐量能力）
                  {
                    id: 's4', name: 'setMeasureVisibility',
                    input: {
                      name: '隐秘备忘数', visibility: 'public',
                      publicDescription: '太学清查正式公布的备忘数',
                      publicRef: 'order:school',
                      reason: '经太学案正式布告公开', matter: 'm1'
                    }
                  }
                ]
              }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
        },
        limits: { calls: 2 }
      });
      await runT4.go();

      assert.equal(c.GM.vars['裁判量·学籍额度'].visibility, 'hidden', '跨回合复用 m1 绝不可借上回合河堤排期把学籍额度放行公开');
      assert.equal(c.GM.vars['裁判量·学籍额度'].publicBasis, null);
      assert.equal(c.GM.vars['裁判量·隐秘备忘数'].visibility, 'public', '凭本案真实 order:school 仍可正式公布既有隐量');
      assert.equal(c.GM.vars['裁判量·隐秘备忘数'].publicBasis.ref, 'order:school');
      assert.equal(c.GM.vars['裁判量·隐秘备忘数'].publicBasis.originId, schoolItem.originId);
      // 核对旧 UI 不展示「学籍额度」，只展示合法公开的「隐秘备忘数」
      c.openAllVarsModal();
      const oldVarsHtml = c._testIO.byId['all-vars-body'].innerHTML;
      assert.doesNotMatch(oldVarsHtml, /学籍额度|伪借河堤排期/, '旧 UI 绝不可展示串案学籍额度');
      assert.match(oldVarsHtml, /隐秘备忘数/);

      // 正例 2：若第 3 回合河堤案本身留案承接到第 4 回合（哪怕新案号变成 m2），仍因继承 originIds 可引用自己的河堤排期
      c.GM._refereeDeferred = [{
        id: 'm1', originId: dikeItem.originId, originIds: [dikeItem.originId],
        title: dikeItem.title, publicTitle: dikeItem.publicTitle,
        known: true, hasHiddenSource: true, reason: '河堤待验收', keys: ['order:river']
      }];
      const asmT4Carry = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        edicts: { school: '整顿太学学籍并核定膏火' }
      });
      const carriedDike = asmT4Carry.docket.items().find((x) => x.kind === 'carry');
      assert.ok(carriedDike && carriedDike.id !== 'm1', '承接的河堤留案在第 4 回合应顺延为新案号（如 m2）');
      let tcRound = 0;
      const runCarry = asmT4Carry.createRun({
        call: async () => {
          tcRound++;
          if (tcRound === 1) {
            return {
              ok: true, stop: 'tool_use', usage: { input: 20, output: 20 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [{
                  id: 'cd1', name: 'registerMeasure',
                  input: {
                    name: '河堤验收成数', unit: '点', min: 0, max: 100, value: 40,
                    description: '河堤承接续办进度', reason: '承接河堤排期',
                    visibility: 'public', publicDescription: '北岸河堤公开验收进度',
                    publicRef: 'timeline:tl-river-dike-80', matter: carriedDike.id
                  }
                }]
              }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '停', toolCalls: [] } };
        },
        limits: { calls: 1 }
      });
      await runCarry.go();
      assert.equal(c.GM.vars['裁判量·河堤验收成数'].visibility, 'public', '同案跨期承接（继承 originIds）仍可凭本案旧排期公开');
    });

    // =========================================================================
    // 15. 对抗回归（三轮阻断2）：真实 main 风格旧档混合留案（隐案作头题名且缺 publicTitle）绝不泄出暗案题名
    // =========================================================================
    await test('15. 对抗回归：旧档缺 publicTitle 混合留案绝不泄出隐案头题名，无公开源回退「前期留案」、有公开源安全重建', async () => {
      const c = setupClassic();
      // 在世界中准备一条真实公开排期与一条真实隐藏排期，验证可核实重建与隐排期拦截
      assert.equal(c.TM.Timeline.schedule(c.GM, {
        id: 'pub-legacy-canal', title: '公开·河渠岁修', kind: 'deadline', day: c.GM.simDay + 8, visibility: 'public'
      }).ok, true);
      assert.equal(c.TM.Timeline.schedule(c.GM, {
        id: 'hid-legacy-plot', title: '密谋·截杀粮使', kind: 'deadline', day: c.GM.simDay + 9, visibility: 'hidden'
      }).ok, true);

      // 模拟 main 原版 Casebook/Docket 留下的混合留案：先隐藏「暗线·私下移营」、后公开「公开·边路验粮」，
      // 仅保存 known:true 和内部 title='暗线·私下移营（并 2 件）'，无 publicTitle、无 hasHiddenSource
      c.GM._refereeDeferred = [
        {
          id: 'm1', title: '暗线·私下移营（并 2 件）', known: true,
          reason: '旧版内部秘因：私调营兵未毕', keys: ['place:supply-road'],
          materials: ['【暗线】私下移营', '【公开】边路验粮']
        },
        {
          id: 'm2', title: '暗线·内线接应（并 2 件）', known: true,
          reason: '旧版内部缘由', keys: ['place:canal-x', 'timeline:pub-legacy-canal'],
          materials: ['【暗线】内线接应']
        },
        {
          id: 'm3', title: '暗线·密谋毒粮（并 2 件）', known: true,
          reason: '旧版内部缘由', keys: ['timeline:hid-legacy-plot'],
          materials: ['【暗线】密谋毒粮']
        }
      ];

      // 经真实 _buildSaveState → JSON 往返 → _restoreSavedFields
      const snap = JSON.parse(JSON.stringify(c._buildSaveState({ detach: true })));
      c.GM = snap.GM;
      c.P = snap.P;
      c._restoreSavedFields();

      const progEvents = [];
      let openedInternal = '';
      let round = 0;
      const ctx = { input: {}, results: {}, meta: { aiMode: 'referee' } };
      await c.TM.Referee.Harness.run(ctx, {
        onEvent(ev) { if (ev.type === 'progress') progEvents.push(ev.data); },
        call: async (conv) => {
          if (/独立史官/.test(String(conv.system || ''))) throw new Error('force-deterministic-historian');
          round++;
          const txt = (conv.messages || []).map((m) => (m.text || '') + '\n' + (Array.isArray(m.results) ? m.results.map((r) => r.content || '').join('\n') : '')).join('\n');
          if (round === 1) {
            const mA = txt.match(/- (m\d+)「[^」]*暗线·私下移营[^」]*」/);
            const mB = txt.match(/- (m\d+)「[^」]*暗线·内线接应[^」]*」/);
            const mC = txt.match(/- (m\d+)「[^」]*暗线·密谋毒粮[^」]*」/);
            assert.ok(mA && mB && mC, '裁判内部案单仍应完整保留三条留案供续办');
            return {
              ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [
                  { id: 'lg1', name: 'openMatter', input: { matter: mA[1] } },
                  { id: 'lg2', name: 'openMatter', input: { matter: mB[1] } },
                  { id: 'lg3', name: 'openMatter', input: { matter: mC[1] } }
                ]
              }
            };
          }
          openedInternal = txt;
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '停', toolCalls: [] } };
        },
        limits: { calls: 2 },
        onPause: async () => ({ action: 'wrap-up' })
      });

      // 裁判内部调卷完整看到原题名与内部缘由，不影响续办
      assert.match(openedInternal, /暗线·私下移营/, '裁判内部调卷须保留原内部题名');
      assert.match(openedInternal, /私调营兵未毕/, '裁判内部调卷须保留原内部缘由');
      assert.ok(c.GM._refereeDeferred.some((d) => /暗线·私下移营/.test(d.title)), '持久化内部留案须完整保留给下期裁判');

      // 玩家侧进度与公开结案均零泄暗案题名与隐排期标题
      const progJson = JSON.stringify(progEvents);
      assert.doesNotMatch(progJson, /私下移营|内线接应|密谋毒粮|截杀粮使|并 2 件/, 'progress() 绝不可泄露旧档暗案头题名');
      assert.ok(progEvents.some((p) => Array.isArray(p.doing) && p.doing.includes('前期留案')), '无法核实公开源的旧档留案进度应显示中性「前期留案」');
      assert.ok(progEvents.some((p) => Array.isArray(p.doing) && p.doing.includes('续办留案：公开·河渠岁修')), '可核实公开排期的旧档留案应安全重建公开题名');

      const pubJson = JSON.stringify(ctx.results.refereeCloseout);
      assert.doesNotMatch(pubJson, /私下移营|内线接应|密谋毒粮|截杀粮使|私调营兵未毕|并 2 件/, '公开结案绝不可泄露旧档暗案头题名或内部缘由');
      const titles = ctx.results.refereeCloseout.deferredVisible.map((d) => d.title);
      assert.ok(titles.includes('前期留案'), '无法核实的旧档留案公开结案应仅显示中性「前期留案」');
      assert.ok(titles.includes('续办留案：公开·河渠岁修'), '有真实公开排期可核实的旧档留案应显示重建后的公开题名');
    });

    // =========================================================================
    // 16. 对抗回归（三轮缺口3）：旧史缓存结构化 HTML 清洗（等号空格、无引号 class、大小写、属性含 > 与实体编码）
    // =========================================================================
    await test('16. 对抗回归：旧史缓存结构化 HTML 清洗覆盖合法属性变体、不误标 scheme 且原样保留普通旧史', async () => {
      const c = setupClassic();
      const plainProseWithLiteralText = '<div class="tr-section shilu"><div class="tr-shilu">普通旧史原样排版<!-- tr-referee-box 注释不误伤 -->，文内提及 tr-referee-box 字样亦保留。</div></div>';
      const bodyOnly = '<div class="tr-section szj"><p>正常旧史正文与排版</p></div>';
      c.GM.shijiHistory = [
        {
          turn: 1, time: '某朝一年正月', generatedBy: 'endturn.sc1d',
          szjTitle: '普通旧史回', shizhengji: '普通旧史。', html: plainProseWithLiteralText
        },
        {
          turn: 2, time: '某朝一年二月', generatedBy: 'endturn.sc1d',
          szjTitle: '等号空格变体回', shizhengji: '平淡纪要。',
          html: '<div class = "tr-referee-box"><div>内层<span>旧档密谋空格变体</span></div></div>' + bodyOnly
        },
        {
          turn: 3, time: '某朝一年三月', generatedBy: 'endturn.sc1d',
          szjTitle: '无引号属性变体回', shizhengji: '平淡纪要。',
          html: '<div class=tr-referee-box><p>旧档密谋无引号变体</p></div>' + bodyOnly
        },
        {
          turn: 4, time: '某朝一年四月', generatedBy: 'endturn.sc1d',
          szjTitle: '复杂合法HTML变体回', shizhengji: '平淡纪要。',
          html: '<DIV data-x="a></div>b" CLASS = \'foo tr-referee-box bar\'><div title="</div>">旧档密谋复杂变体</div></DIV>' + bodyOnly
        },
        {
          turn: 5, time: '某朝一年五月', generatedBy: 'endturn.sc1d',
          szjTitle: '字符实体编码变体回', shizhengji: '平淡纪要。',
          html: '<div class="&#116;r-referee-box">旧档密谋实体变体</div>' + bodyOnly
        }
      ];

      // 1) 普通旧史（含注释与正文内字面 tr-referee-box）必须逐字节原样保留
      assert.equal(c._sjlRecordHtml(c.GM.shijiHistory[0]), plainProseWithLiteralText, '普通旧史正文与注释必须逐字节保留');

      // 2) 四种合法 HTML 属性变体：历史浏览、showTurnResult 直开、_trNavTurn 翻回合、_trDetectCritical 全入口脱敏且不误标 scheme
      for (let idx = 1; idx <= 4; idx++) {
        const sj = c.GM.shijiHistory[idx];
        const h1 = c._sjlRecordHtml(sj);
        assert.doesNotMatch(h1, /旧档密谋/, `变体 #${idx} 经 _sjlRecordHtml 不得泄露`);
        assert.match(h1, /正常旧史正文与排版/, `变体 #${idx} 经 _sjlRecordHtml 须保留正文`);

        c.showTurnResult(sj.html, idx);
        const h2 = c._testIO.byId['turn-body'].innerHTML;
        assert.doesNotMatch(h2, /旧档密谋/, `变体 #${idx} 经 showTurnResult 不得泄露`);
        assert.match(h2, /正常旧史正文与排版/, `变体 #${idx} 经 showTurnResult 须保留正文`);

        // 即使 showTurnResult 对应 shijiHistory 缺项（sj 为 null），也必须清洗变体盒
        c.showTurnResult(sj.html, 999);
        assert.doesNotMatch(c._testIO.byId['turn-body'].innerHTML, /旧档密谋/, `变体 #${idx} 缺 sj 兜底入口亦不得泄露`);

        const tags = c._trDetectCritical(sj);
        assert.equal(tags.some((t) => t.cls === 'scheme'), false, `变体 #${idx} 经 _trDetectCritical 不得误标 scheme`);
      }

      // 翻回合校验（从第 5 回合一路翻到第 1 回合）
      c.GM._trCurrentIdx = 4;
      for (let step = 0; step < 3; step++) {
        c._trNavTurn(-1);
        const navH = c._testIO.byId['turn-body'].innerHTML;
        assert.doesNotMatch(navH, /旧档密谋/, '翻回合绝不可重新露回旧档密谋');
        assert.match(navH, /正常旧史正文与排版/);
        assert.doesNotMatch(c._testIO.byId['tr-critical'].innerHTML, /密 谋/, '翻回合要闻栏绝不可误标密谋');
      }
      c._trNavTurn(-1);
      assert.equal(c._testIO.byId['turn-body'].innerHTML, plainProseWithLiteralText, '翻回第 1 回合普通旧史须逐字节保留');
    });

    // =========================================================================
    // 17. 对抗回归（三轮建议4）：同名 NPC 人物窗打开时，首次点击桌面自像直接切换本人而非仅关窗
    // =========================================================================
    await test('17. 对抗回归：同名 NPC 窗打开时，首次点击自像直接切换本人、二次点击才收起', async () => {
      const cNs = setupClassic({ nonSovereign: true });
      cNs.GM.chars.unshift({
        id: 'npc-same-name', name: '沈甲', isPlayer: false, alive: true,
        faction: '甲朝', officialTitle: '冒名杂役', title: '冒名杂役', location: '偏远州县', age: 52
      });

      const { doc } = makeEsmDom();
      doc.createElementNS = (_ns, tag) => doc.createElement(tag);
      sharedEsmWin.GM = structuredClone(cNs.GM);
      sharedEsmWin.P = structuredClone(cNs.P);
      sharedEsmWin.TM = {};
      sharedEsmWin.TMZhi = {
        __parts: {
          adaptChar: (ch) => Object.assign({
            officeTitles: [ch.officialTitle || ch.title || ''],
            wuchang: {}, relationships: [], impressions: [], bloodRelatives: [],
            memory: [], lifeExp: [], career: [], arcs: [], works: [], traits: [],
            intelligence: 60, valor: 50, military: 55, administration: 65, management: 60, diplomacy: 55, charisma: 58, benevolence: 62
          }, ch),
          arcTypeCN: (t) => t || '纪事'
        }
      };
      sharedEsmWin.localStorage = { getItem: () => '', setItem() {}, removeItem() {} };
      sharedEsmWin.document = doc;
      globalThis.document = doc;
      globalThis.Node = doc.createElement('div').constructor;
      globalThis.getComputedStyle = () => ({ getPropertyValue: () => '10', top: '0', paddingTop: '0', rowGap: '0' });

      const select = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/select.js')).href);
      const bioAdp = await import(pathToFileURL(path.join(esmDir, 'ui/adapter/bio.js')).href);
      const { createRenwu } = await import(pathToFileURL(path.join(esmDir, 'ui/screens/renwu.js')).href);

      const root = doc.createElement('div');
      doc.body.append(root);
      const fakeGame = { select, bio: bioAdp, on() {} };
      const per = { id: 'c-a', name: '沈甲' };
      const rw = createRenwu({
        root, game: fakeGame,
        viewer: () => ({ id: per.id, name: per.name, player: true, sovereign: false, lord: '主上' }),
        can: () => ({}),
        onAudience() {}, onLetter() {}, onOffice() {}, onBio() {}, onFind() {}
      });
      // 模拟 desk.js:198 桌面自像按钮原回调
      const clickSelfPortrait = () => (rw.isShowing({ id: per.id, name: per.name }) ? rw.hide() : rw.show(per.name, { id: per.id }));

      // 1) 先打开排在前头的同名 NPC（无论是按名打开还是按 NPC ID 打开）
      rw.show('沈甲');
      assert.equal(rw.open, true);
      assert.equal(rw.current, '沈甲');
      assert.equal(rw.currentId, 'npc-same-name', '按名打开时应记录当前已解析 NPC 的稳定 ID');
      assert.match(root.textContent, /冒名杂役/);

      // 2) 首次点击桌面「本人」自像：必须保持开启并立刻切换为玩家本人，绝不可只关掉 NPC 窗
      clickSelfPortrait();
      assert.equal(rw.open, true, '同名 NPC 打开时首次点击自像必须保持开启并切换本人');
      assert.equal(rw.currentId, 'c-a', '首次点击自像后当前 ID 必须切换为玩家本人');
      assert.match(root.textContent, /边城巡抚/);
      assert.match(root.textContent, /此即本人/);
      assert.doesNotMatch(root.textContent, /冒名杂役/);

      // 3) 第二次点击「本人」自像：当前确为本人，才应正常收起
      clickSelfPortrait();
      assert.equal(rw.open, false, '当前已是本人时再点自像应正常收起');
      assert.equal(rw.current, null);
      assert.equal(rw.currentId, null);

      // 4) 第三次点击「本人」自像：再次直接打开本人
      clickSelfPortrait();
      assert.equal(rw.open, true);
      assert.equal(rw.currentId, 'c-a');
    });

    // =========================================================================
    // 18. 回归：公开/隐藏 deadline 正常到期回案严格传递 visibility，跨回合留案存读后零手工拼接继承案源身份
    // =========================================================================
    await test('18. 回归：公开与隐藏 deadline 到期回案保持 visibility，跨回合留案存读后自然继承案源身份且隐藏项零泄露', async () => {
      const c = setupClassic();
      c.GM.turn = 3;
      c.GM.simDay = 60;
      c.GM.memorials = [];
      c.GM.currentIssues = [];
      c.GM._edictTracker = [];
      c.GM.evtLog = [];
      c.P.time.daysPerTurn = 20;
      c.GM._tmTime = {
        version: 1, currentDay: 60, turn: 3,
        legacy: { throughTurn: 3, daysPerTurn: 30, source: 'test', historyQuality: 'opening' },
        segments: [{ startTurn: 3, startDay: 60, daysPerTurn: 20 }],
        receipts: {}
      };

      // 第 3 回合第 60 日：经正式 Casebook → createRun → timeline.schedule 登记公开与隐藏两条第 80 日 deadline
      const asmT3 = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        edicts: { wall: '督修北城墙并限二十日验收' }
      });
      const wallItem = asmT3.docket.items().find((x) => /北城墙/.test(x.title));
      assert.ok(wallItem && wallItem.id === 'm1');
      let t3Round = 0;
      const runT3 = asmT3.createRun({
        call: async () => {
          t3Round++;
          if (t3Round === 1) {
            return {
              ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [
                  {
                    id: 'w1', name: 'timeline',
                    input: { action: 'schedule', id: 'tl-wall-deadline-80', day: 80, kind: 'deadline', visibility: 'public', title: '北城墙石工验收', matter: 'm1' }
                  },
                  {
                    id: 'w2', name: 'timeline',
                    input: { action: 'schedule', id: 'tl-secret-deadline-80', day: 80, kind: 'deadline', visibility: 'hidden', title: '密谋·夜毁粮窖', matter: 'm1' }
                  }
                ]
              }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
        },
        limits: { calls: 1 }
      });
      await runT3.go();

      // 推进到第 4 回合第 80 日，两条 deadline 正常到期（status='overdue'）进入 pendingReview
      const win4 = c.TM.SimTime.prepare(c.GM);
      c.GM.turn = 4;
      c.TM.SimTime.commit(c.GM, win4);
      c.TM.Timeline.advanceToDay(c.GM, 80);

      const revs4 = c.TM.Timeline.listPendingReview(c.GM);
      const revPub4 = revs4.find((r) => r.id === 'tl-wall-deadline-80');
      const revHid4 = revs4.find((r) => r.id === 'tl-secret-deadline-80');
      assert.ok(revPub4 && revPub4.status === 'overdue' && revPub4.visibility === 'public', '公开 deadline 到期回案须保留 visibility=public');
      assert.ok(revHid4 && revHid4.status === 'overdue' && revHid4.visibility === 'hidden', '隐藏 deadline 到期回案须保留 visibility=hidden');
      assert.ok(c.GM.evtLog.some((e) => e.type === '时序' && /北城墙石工验收/.test(e.text)), '公开 deadline 到期应记入时序事件簿');
      assert.equal(c.GM.evtLog.some((e) => /夜毁粮窖/.test(e.text)), false, '隐藏 deadline 到期绝不泄露到玩家事件簿');

      // 第 4 回合正式 Harness.run：公开回案应 known=true、隐藏回案应 known=false；对两者调用正式 deferMatter 留案
      const prog4 = [];
      let t4Round = 0;
      const ctx4 = { input: {}, results: {}, meta: { aiMode: 'referee' } };
      await c.TM.Referee.Harness.run(ctx4, {
        onEvent(ev) { if (ev.type === 'progress') prog4.push(ev.data); },
        call: async (conv) => {
          if (/独立史官/.test(String(conv.system || ''))) throw new Error('force-deterministic-historian');
          t4Round++;
          const txt = (conv.messages || []).map((m) => m.text || '').join('\n');
          if (t4Round === 1) {
            const mp = txt.match(/- (m\d+)「[^」]*北城墙石工验收[^」]*」/);
            const mh = txt.match(/- (m\d+)「[^」]*夜毁粮窖[^」]*」/);
            assert.ok(mp && mh, '第 4 回合案单应同时包含公开与隐藏两条 deadline 回案');
            return {
              ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [
                  { id: 'f1', name: 'openMatter', input: { matter: mp[1] } },
                  { id: 'f2', name: 'openMatter', input: { matter: mh[1] } },
                  { id: 'f3', name: 'deferMatter', input: { matter: mp[1], reason: '雨阻工程延验', publicRef: 'timeline:tl-wall-deadline-80' } },
                  { id: 'f4', name: 'deferMatter', input: { matter: mh[1], reason: '密谋暂缓动手' } }
                ]
              }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
        },
        limits: { calls: 1 },
        onPause: async () => ({ action: 'wrap-up' })
      });

      // 第 4 回合玩家侧进度与公开结案：可见公开验收回案，绝不泄露隐藏回案
      assert.ok(prog4.some((p) => Array.isArray(p.doing) && p.doing.some((t) => /北城墙石工验收/.test(t))), '公开 deadline 回案调卷应显示公开题名');
      assert.doesNotMatch(JSON.stringify(prog4), /夜毁粮窖|密谋暂缓/, '隐藏 deadline 回案绝不可泄入进度');
      const defVis4 = ctx4.results.refereeCloseout.deferredVisible;
      const pubDef4 = defVis4.find((d) => /北城墙石工验收/.test(d.title));
      assert.ok(pubDef4, '公开 deadline 留案应进入 deferredVisible');
      assert.equal(pubDef4.reason, '已记公开排期回案，留待下期续办', '公开 deadline 回案凭 publicRef 应产出核验模板');
      assert.doesNotMatch(JSON.stringify(ctx4.results.refereeCloseout), /夜毁粮窖|雨阻工程延验|密谋暂缓/, '公开结案绝不可泄隐藏回案或内部缘由');

      // 经真实存档序列化 + 还原，不手工拼接任何 originIds
      const snap4 = JSON.parse(JSON.stringify(c._buildSaveState({ detach: true })));
      c.GM = snap4.GM;
      c.P = snap4.P;
      c._restoreSavedFields();

      // 推进到第 5 回合第 97 日（消费前一回案队列仅模拟已留案跨期，亦验证不依赖旧 pendingReview 重复立案时仍凭继承 originIds 绑定）
      c.P.time.daysPerTurn = 17;
      const win5 = c.TM.SimTime.prepare(c.GM);
      c.GM.turn = 5;
      c.TM.SimTime.commit(c.GM, win5);
      c.TM.Timeline.advanceToDay(c.GM, 97);

      // 第 5 回合新太学令占 m1，城防验收续案落到 m2（全程零手工拼接 originIds）
      const asmT5 = c.TM.Referee.Casebook.assemble(c.GM, c.P, {
        edicts: { school: '核定太学新规与岁考' }
      });
      const school5 = asmT5.docket.items().find((x) => /太学/.test(x.title));
      const wallCarry5 = asmT5.docket.items().find((x) => /北城墙石工验收/.test(x.title));
      const hidCarry5 = asmT5.docket.items().find((x) => /夜毁粮窖/.test(x.title));
      assert.ok(school5 && school5.id === 'm1', '第 5 回合新太学令占 m1');
      assert.ok(wallCarry5 && wallCarry5.id !== 'm1' && wallCarry5.known === true, '公开 deadline 留案承接至第 5 回合新案号且保持 known=true');
      assert.ok(wallCarry5.originIds.includes(wallItem.originId), '公开 deadline 回案经留案存读后须自然继承第 3 回合原案源身份');
      assert.ok(hidCarry5 && hidCarry5.known === false, '隐藏 deadline 留案承接至第 5 回合仍保持 known=false');

      let t5Round = 0;
      const runT5 = asmT5.createRun({
        call: async () => {
          t5Round++;
          if (t5Round === 1) {
            return {
              ok: true, stop: 'tool_use', usage: { input: 30, output: 30 },
              assistant: {
                role: 'assistant', text: '',
                toolCalls: [
                  // 正例：承接的公开验收续案 m2 凭原公开 deadline 回案登记公开记量 → 必须通过
                  {
                    id: 'g1', name: 'registerMeasure',
                    input: {
                      name: '城墙复验段数', unit: '处', min: 0, max: 20, value: 5,
                      description: '城墙分段复验实数', reason: '承接第3回合验收排期',
                      visibility: 'public', publicDescription: '北城墙已复验完工段数',
                      publicRef: 'timeline:tl-wall-deadline-80', matter: wallCarry5.id
                    }
                  },
                  // 负例 1：无关新太学令 m1 盗用北城墙排期 → 必须降级 hidden
                  {
                    id: 'g2', name: 'registerMeasure',
                    input: {
                      name: '盗用城墙排期量', unit: '点', min: 0, max: 100, value: 10,
                      description: '试图串案', reason: '测试串案拦截',
                      visibility: 'public', publicDescription: '不应放行',
                      publicRef: 'timeline:tl-wall-deadline-80', matter: 'm1'
                    }
                  },
                  // 负例 2：隐藏 deadline 留案申请公开记量 → 必须强制降级 hidden
                  {
                    id: 'g3', name: 'registerMeasure',
                    input: {
                      name: '隐案强登量', unit: '点', min: 0, max: 100, value: 7,
                      description: '暗线内部计数', reason: '测试隐案拦截',
                      visibility: 'public', publicDescription: '绝不可公开',
                      publicRef: 'timeline:tl-secret-deadline-80', matter: hidCarry5.id
                    }
                  }
                ]
              }
            };
          }
          return { ok: true, stop: 'end_turn', usage: { input: 10, output: 10 }, assistant: { role: 'assistant', text: '收工', toolCalls: [] } };
        },
        limits: { calls: 1 }
      });
      await runT5.go();

      assert.equal(c.GM.vars['裁判量·城墙复验段数'].visibility, 'public', '自然跨期承接的公开 deadline 续案须可凭本案回案登记公开记量');
      assert.equal(c.GM.vars['裁判量·城墙复验段数'].publicBasis.ref, 'timeline:tl-wall-deadline-80');
      assert.equal(c.GM.vars['裁判量·城墙复验段数'].publicBasis.matterId, wallCarry5.id);
      assert.equal(c.GM.vars['裁判量·盗用城墙排期量'].visibility, 'hidden', '无关新案 m1 盗用旧公开 deadline 回案必须保持 hidden');
      assert.equal(c.GM.vars['裁判量·隐案强登量'].visibility, 'hidden', '隐藏 deadline 回案申请公开必须强制降级 hidden');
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
