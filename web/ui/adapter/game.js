// 对界面的门面：新前端只经这里读状态、交动作、听变化。
//   await game.boot()                       等内核就绪、装上表现函数的替身
//   game.scenarios()                        剧本目录
//   await game.newGame(sid, opts)           开新局（途中发 game:opening，界面演完调 begin()）
//   await game.advance({ court })           过回合（推演）；进度走 game:advance-progress
//   game.saves.list() / save(name) / load(key)
//   game.select.date() …                    读数快照
//   game.config.saveAi(tier, 草稿) …        典章：AI 连接、体检、玩法开关、音量（adapter/config.js）
//   game.edict.setDraft({ political }) …    诏书草稿、议事清册、私行、润色（adapter/edict.js）；推演前自动写进内核
//   game.letters.contacts() / thread(人) / send({…}) …  书札：远方名册、往来、遣使与信上动作（adapter/letters.js）
//   game.audience.roster() / open(人, 体) / say(话, 语气) …  召对问对（adapter/audience.js）
//   game.offices.departments(廷, 组) / department(路径) / appoint(职, 人) …  官制（adapter/offices.js）
//   game.fiscal.account(库) / census() / loans() …  财计（adapter/fiscal.js）
//   game.court.begin(体) / snapshot() / press(签) …  朝议（adapter/court.js，镜老流程）
//   game.army.roster() / detail(键) / battles() …     军务（adapter/army.js）
//   game.guoshi.detail(吏治|民心|皇权|皇威)          国势四项（adapter/guoshi.js）
//   game.realm.factions() / faction(键)              朝野：势力（adapter/realm.js）
//   game.social.parties() / party / classes / klass  朝野：党派、阶层（adapter/social.js）
//   game.bio.person(名) / sources / note / setNote     列传（adapter/bio.js）
//   game.mizhao.open(诸臣, 议题) / ask / end …         独召密问（adapter/mizhao.js 镜老流程）
//   game.archive.catalog() / annotate / star         史馆：四库旧档（adapter/archive.js）
//   game.wenyuan.works() / stats / act(篇, 动作)       文苑：诗文总集（adapter/wenyuan.js）
//   game.keju.overview() / selectExaminer / answer …  科举：制度、本科各阶段、阅卷放榜（adapter/keju.js）
//   game.keyi.snapshot() / speak / toVote / decide …  科议（adapter/keyi.js 照 KEYI_STATE 读）
//   game.wentian.snapshot() / send / confirm …        问天（adapter/wentian.js，老管线照用）
//   game.gongwei.court() / proposeRank / designate …  宫闱：后妃、尊长、皇嗣、宫苑（adapter/gongwei.js）
//   game.help.topics()                                帮助：内核帮助里与界面无关的几卷（adapter/help.js）
//   game.perspective()                      视角人物（身份、官职、辖区）；game.setViewAs(人) 借视角（开发用）
//   game.standing(人?)                      通用一套的「我」：职衔、所掌、上、本家（adapter/standing.js）
//   game.act.memorial(id, action, reply)    交动作
//   game.on(事件, fn)                       事件见 kernel.js
import { bus } from '../core/bus.js';
import { setHantNames, warmHant } from '../core/hant.js';
import { waitKernel, installKernelBridge, disableLegacyStyles, setGameSurface } from './kernel.js';
import * as select from './select.js';
import * as clock from './clock.js';
import * as config from './config.js';
import * as edict from './edict.js';
import * as letters from './letters.js';
import * as audience from './audience.js';
import * as offices from './offices.js';
import * as fiscal from './fiscal.js';
import * as court from './court.js';
import * as army from './army.js';
import * as guoshi from './guoshi.js';
import * as realm from './realm.js';
import * as social from './social.js';
import * as bio from './bio.js';
import * as mizhao from './mizhao.js';
import * as archive from './archive.js';
import * as wenyuan from './wenyuan.js';
import * as keju from './keju.js';
import * as keyi from './keyi.js';
import * as wentian from './wentian.js';
import * as gongwei from './gongwei.js';
import * as help from './help.js';
import * as gaizhi from './gaizhi.js';
import * as turn from './turn.js';
import * as battle from './battle.js';
import * as prison from './prison.js';
import * as endgame from './endgame.js';
import * as fangzhi from './fangzhi.js';
import * as yingzao from './yingzao.js';
import * as ceming from './ceming.js';
import { standing as standingOf } from './standing.js';

const w = window;
const rehearse = () => w.TM?.Referee?.Rehearsal;
let ready = null;

async function boot() {
  if (!ready) {
    ready = (async () => {
      await waitKernel();
      disableLegacyStyles();
      installKernelBridge();
      edict.installBridge();
      letters.installBridge();
      docket.installBridge();
      clock.installClockBridge(bus);
      // 换局、读档或离局时先复原「观」借视角（在外部 ?as= 监听之前执行，保留开发借视角）
      bus.on('game:entered', () => { viewAs = null; rehearse()?.changed(); });
      bus.on('game:left', () => { viewAs = null; rehearse()?.retire(); });
      if (w.GameEventBus && typeof w.GameEventBus.on === 'function') {
        w.GameEventBus.on('player:possessed', (payload) => {
          rehearse()?.retire();
          edict.syncFromPossess();
          letters.syncFromPossess();
          docket.syncFromPossess();
          viewAs = null;
          bus.emit('view:changed', perspective());
          bus.emit('game:changed', { what: 'possess', ...(payload || {}) });
        });
      }
      select.armPeopleCache((invalidate) => {
        for (const ev of ['game:changed', 'game:advanced', 'game:entered', 'game:started', 'view:changed', 'clock:month']) bus.on(ev, invalidate);
      });
      // 刻本字简→繁：人名单（一简多繁的字，人名里照原字）
      setHantNames(() => (w.GM && Array.isArray(w.GM.chars) ? w.GM.chars.map((c) => c && c.name) : []));
      warmHant();
      const loader = w.TMOfficialScenarioLoader;
      if (loader && typeof loader.ready === 'function') await loader.ready();
      bus.emit('kernel:ready', {});
    })();
  }
  return ready;
}

// 剧本目录（官方剧本懒加载，目录元数据先就绪）
function scenarios() {
  return ((w.P && w.P.scenarios) || []).map((s) => ({
    id: s.id, name: s.name || '', era: s.era || '', role: s.role || '', background: String(s.background || ''),
    official: !!s._lazyOfficial || /官方/.test(s.name || ''), workshop: !!s._workshopPackId, nativeStart: !!s.nativeStart
  }));
}

// 等某个事件，或超时、或内核报错（toast）时失败
function until(event, { timeoutMs = 120000, failOn = null } = {}) {
  return new Promise((resolve, reject) => {
    const offs = [];
    const done = (fn, v) => { offs.forEach((off) => off()); fn(v); };
    offs.push(bus.on(event, (p) => done(resolve, p)));
    if (failOn) offs.push(bus.on('kernel:toast', (t) => { if (failOn.test(t.text)) done(reject, new Error(t.text)); }));
    const timer = setTimeout(() => done(reject, new Error(`等 ${event} 超时`)), timeoutMs);
    offs.push(() => clearTimeout(timer));
  });
}

// 开新局。opts：difficulty、useMap（用剧本地图，默认是）、gameMode（yanyi 演义 / strict_hist 严格史实）、refText、saveName。
// 与老界面开局弹窗一样先把选项放进内核约定的几处，再调内核 startGame；进入游戏（enterGame 之后）时兑现
async function newGame(sid, { difficulty, useMap = true, gameMode = 'yanyi', refText = '', saveName, rehearsal = false, turnTiming = 'daily' } = {}) {
  await boot();
  if (!rehearsal && rehearse()?.partition()) throw new Error('此窗口只供独立离线预演。普通开卷请用正常窗口。');
  const rehearsalLease = rehearsal ? await rehearse()?.begin(sid) : null;
  if (rehearsal && !rehearsalLease) throw new Error('未获得隔离的官方离线预演资格。');
  if (!rehearsal) rehearse()?.retire();
  if (difficulty !== undefined) w._pendingDifficulty = difficulty;
  w._pendingUseMap = useMap;
  w._pendingMapModeSid = sid;
  w._pendingMapModeAt = Date.now();
  w.P.conf = w.P.conf || {};
  w.P.conf.gameMode = gameMode;
  w.P.conf.refText = gameMode === 'strict_hist' ? refText : '';
  const sc = typeof w.findScenarioById === 'function' ? w.findScenarioById(sid) : null;
  const d = new Date();
  const pad = (n) => (n < 10 ? '0' + n : n);
  const name = (rehearsal ? '离线裁判预演·'+sid : saveName) || `${(sc && sc.name) || '新纪元'}·${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  if (w.GM) w.GM.saveName = name;
  w._pendingSaveName = name;
  if (rehearsal && !rehearse()?.expect(rehearsalLease)) throw new Error('预演开卷资格已失效。');
  const entered = until('game:entered', { timeoutMs: 600000, failOn: /未找到|剧本错误|剧本加载失败|剧本校验失败|已取消/ });
  try {
    await w.startGame(sid, !rehearsal && turnTiming === 'traditional' ? { turnTiming } : undefined);
    const result = await entered;
    if (rehearsal && (perspective().previewing || !await rehearse()?.bind(rehearsalLease)))
      throw new Error('已开卷，但未能核定隔离的传统回合与本位，裁判预演未开启。');
    return result;
  } catch (e) {
    if (rehearsal) rehearse()?.cancelLaunch(rehearsalLease);
    throw e;
  }
}

// 过回合（推演）。court：推演后是否召集朝会（老界面在此弹「召集朝会／静候有司」）
async function advance({ court = false } = {}) {
  await boot();
  const g = w.GM;
  if (!g || !g.running) throw new Error('尚未开局');
  if (rehearse()?.partition()) throw new Error('此卷是隔离的离线预演，请使用裁判预演入口。');
  if (w.TM?.Endturn?.SaveReconcile?.archiveWritesBlocked?.())
    throw new Error('此窗的旧卷只可核读。请先启封最新自动封存，再发起推演。');
  if (w.TM?.Clock?.nativeMonthPending?.(g)) throw new Error('原日拍月结尚未完成，请重新启动时钟重试当天结算。');
  if (g.busy) throw new Error('推演进行中');
  const council=w.TM?.Referee?.Turn?.originalCouncilGate?.(g,true);
  if(council)throw new Error(council.reason);
  if (!(w.P && w.P.ai && w.P.ai.key)) {
    bus.emit('kernel:toast', { text: '未设置 AI 密钥，不能推演' });
    throw Object.assign(new Error('未设置 AI 密钥'), { shown: true });   // 已提示过，调用方不必再报
  }
  bus.emit('game:advance-start', { turn: g.turn });
  const generation = w._tmLoadGen || 0;
  const clockOn = clock.state().enabled;
  const owns = () => w.GM === g && (w._tmLoadGen || 0) === generation;
  if (clockOn) clock.pause('inference');
  edict.inject();                                   // 新前端的诏书草稿此刻才写进内核读取处
  try {
    const run = w._endTurnInternal({ postTurnCourt: !!court, clockDriven: clockOn,
      // 回合号可以先动，双槽回执却可能迟到或中止。只有提交方有权清稿、发推进事件。
      onCommitted: () => { if (owns()) bus.emit('game:advanced', { turn: g.turn }); }
    });
    // 后朝与推演并行：内核在推演前快照之后才起后朝之态（GM._isPostTurnCourt），时长不定——每 200ms 看一次，
    // 起了就让新前端的朝议页接过去（老界面是 200ms 后径开）；推演先了结（出错回滚）就不开
    if (court) {
      let settled = false;
      run.then(() => { settled = true; }, () => { settled = true; });
      const t0 = Date.now();
      const poll = () => {
        if (!owns()) return;
        if (g._isPostTurnCourt) { bus.emit('game:post-turn-court', {}); return; }
        if (!settled && Date.now() - t0 < 60000) setTimeout(poll, 200);
      };
      setTimeout(poll, 200);
    }
    await run;
  } finally {
    // 失败或待核对只刷新状态，不触发推进后的派生操作。
    if (w.GM === g && (!owns() || g.busy)) bus.emit('game:changed', {});
  }
}

// 离局回启幕：走内核 backToLaunch（作废未完的开局、收拾运行壳），发 game:left 由应用壳切回启幕
async function leave() {
  await boot();
  if (w.GM && w.GM.busy) throw new Error('推演进行中，不能离开');
  clock.pause('leave');
  if (typeof w.backToLaunch !== 'function') throw new Error('内核缺 backToLaunch');
  const r = w.backToLaunch();
  if (r === false) throw new Error('此刻不能离开');
  viewAs = null;
  bus.emit('game:left', {});
}

// ---------- 奏疏未落签批语草稿（随写随存，经 _tmNewUiMemorialBridge 接入存读档与附身换人） ----------
const MEM_KEY = 'tm_ui_memorial_draft';
const memStamp = (g = w.GM || {}) => `${(g && g.sid) || ''}@${(g && g._campaignId) || ''}@${w._tmLoadGen || 0}`;
const memCharKey = (g = w.GM || {}) => {
  const cur = g || {};
  const pi = cur.playerInfo || {};
  return String(cur.playerCharacterId || pi.characterId || '_default');
};
let memDraftStore = null;
function cleanMemMap(src) {
  const out = {};
  if (!src || typeof src !== 'object' || Array.isArray(src)) return out;
  for (const [k, v] of Object.entries(src)) {
    if (typeof v === 'string' && v.trim()) out[k] = v;
  }
  return out;
}
function readMemStore(g = w.GM || {}) {
  const st = memStamp(g);
  if (memDraftStore && memDraftStore.stamp === st && memDraftStore.byChar && typeof memDraftStore.byChar === 'object') {
    return memDraftStore;
  }
  try {
    const raw = JSON.parse((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem(MEM_KEY) || 'null');
    if (raw && raw.stamp === st && raw.byChar && typeof raw.byChar === 'object') {
      memDraftStore = raw;
      return raw;
    }
  } catch (_e) { /* 读不出当空 */ }
  memDraftStore = { stamp: st, byChar: {} };
  return memDraftStore;
}
function writeMemStore(store) {
  memDraftStore = store;
  try {
    if (!store.byChar || Object.keys(store.byChar).length === 0) (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).removeItem(MEM_KEY);
    else (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem(MEM_KEY, JSON.stringify(store));
  } catch (_e) { /* 本机存不下就留在 memDraftStore 内存里 */ }
}
function memMatchesLive(targetGM) {
  const live = w.GM;
  if (!live || typeof live !== 'object') return false;
  if (!targetGM || targetGM === live) return true;
  if (String(targetGM.sid || '') !== String(live.sid || '')) return false;
  if (String(targetGM._campaignId || '') !== String(live._campaignId || '')) return false;
  if (Number(targetGM.turn || 0) !== Number(live.turn || 0)) return false;
  if (memCharKey(targetGM) !== memCharKey(live)) return false;
  return true;
}
const openingReadViews = new WeakMap();
function ordinaryDocketView() { return perspective().previewing === false && !rehearse()?.partition?.(); }
const docket = {
  namedOpeningOriginal(id) { return docket.openingReadState(id) !== null; },
  openingReadState(id,displayed) {
    return ordinaryDocketView() ? w.TM?.OpeningMemorialReceipt?.state(id,displayed) ?? null : null;
  },
  openingReadHistory(id,displayed) {
    return ordinaryDocketView() ? w.TM?.OpeningMemorialReceipt?.history(id,displayed) ?? null : null;
  },
  offerOpeningRead(id,displayed,kind='read') {
    const owner=w.TM?.OpeningMemorialReceipt;
    const token=ordinaryDocketView() ? owner?.offer(id,displayed,kind) : null;
    if (token) openingReadViews.set(token,{owner,epoch:officeReceiptEpoch,kind});
    return token || null;
  },
  retireOpeningRead(token) {
    const entry=openingReadViews.get(token);
    openingReadViews.delete(token);
    entry?.owner.retire(token);
  },
  acknowledgeOpeningRead(token,kind='read') {
    const entry=openingReadViews.get(token);
    openingReadViews.delete(token);
    if (!entry) return false;
    if (entry.owner!==w.TM?.OpeningMemorialReceipt || entry.epoch!==officeReceiptEpoch || entry.kind!==kind || !ordinaryDocketView()) {
      entry.owner.retire(token);
      return false;
    }
    if (kind==='read') return entry.owner.acknowledge(token)===true;
    if (kind==='held' ? entry.owner.hold(token)!==true : kind!=='reopen' || entry.owner.reopen(token)!==true) return false;
    bus.emit('game:changed',{what:'memorial'});
    return entry.epoch===officeReceiptEpoch && ordinaryDocketView();
  },
  draft(id) {
    if (id == null) return null;
    const by = readMemStore().byChar[memCharKey()];
    const k = String(id);
    return by && Object.prototype.hasOwnProperty.call(by, k) ? by[k] : null;
  },
  setDraft(id, text) {
    if (id == null) return;
    const store = readMemStore();
    const ck = memCharKey();
    const by = { ...(store.byChar[ck] || {}) };
    const k = String(id);
    const v = String(text == null ? '' : text);
    if (v) by[k] = v; else delete by[k];
    if (Object.keys(by).length) store.byChar[ck] = by;
    else delete store.byChar[ck];
    writeMemStore(store);
  },
  clearDraft(id) {
    if (id == null) return;
    const store = readMemStore();
    const ck = memCharKey();
    const by = store.byChar[ck];
    if (!by) return;
    delete by[String(id)];
    if (Object.keys(by).length === 0) delete store.byChar[ck];
    writeMemStore(store);
  },
  clearAll() {
    const store = readMemStore();
    delete store.byChar[memCharKey()];
    writeMemStore(store);
  },
  exportForSave(targetGM) {
    if (!memMatchesLive(targetGM)) return null;
    const by = readMemStore().byChar[memCharKey()] || {};
    const out = cleanMemMap(by);
    if (targetGM && targetGM !== w.GM && targetGM._phase8FormalDrafts && typeof targetGM._phase8FormalDrafts === 'object' && !Array.isArray(targetGM._phase8FormalDrafts)) {
      targetGM._phase8FormalDrafts.memorialReplies = { ...out };
    }
    return out;
  },
  restoreFromLoad(savedMap, targetGM, opts) {
    const g = targetGM || w.GM || {};
    const store = { stamp: memStamp(g), byChar: {} };
    let active = cleanMemMap(savedMap);
    const skipP8 = !!(opts && opts.skipPhase8Fallback);
    if (!skipP8 && Object.keys(active).length === 0) {
      const p8 = g && g._phase8FormalDrafts && g._phase8FormalDrafts.memorialReplies;
      if (p8 && typeof p8 === 'object') active = cleanMemMap(p8);
    }
    if (Object.keys(active).length) store.byChar[memCharKey(g)] = active;
    const pd = g && g._personDrafts && typeof g._personDrafts === 'object' ? g._personDrafts : null;
    if (pd) {
      for (const [cid, bundle] of Object.entries(pd)) {
        if (!bundle || !bundle.memorials || typeof bundle.memorials !== 'object') continue;
        const cd = cleanMemMap(bundle.memorials);
        if (Object.keys(cd).length) store.byChar[String(cid)] = cd;
      }
    }
    writeMemStore(store);
    return active;
  },
  syncFromPossess(targetGM) {
    const g = targetGM || w.GM || {};
    const store = readMemStore(g);
    const ck = memCharKey(g);
    const restored = cleanMemMap(g && g._memorialDrafts);
    if (Object.keys(restored).length) store.byChar[ck] = restored;
    else delete store.byChar[ck];
    writeMemStore(store);
  },
  installBridge() {
    w._tmNewUiMemorialBridge = {
      exportForSave: docket.exportForSave,
      restoreFromLoad: docket.restoreFromLoad,
      clearCommitted: docket.clearAll
    };
  }
};

// ---------- 存读档 ----------
const desktop = () => !!(w.tianming && w.tianming.isDesktop !== false && typeof w.tianming.listSaves === 'function');
// 案卷目录与老界面同口径（tm-save-manager.js openSaveManager）：TM_SaveDB 的槽位——0 自动、1～9 手存——与已落档的过回合前快照，
// 兼容老的本机索引；桌面端另有按名存的卷宗（tianming.listSaves）与桌面自动存档。卷的键：slot:N、pre、desk:名、deskauto
const saveMeta = (s, key, slot) => ({
  key, slot, name: s.name || '', turn: s.turn, time: s.date || s.eraName || '', scenario: s.scenarioName || '', phase: s.dynastyPhase || '',
  modified: s.timestamp || 0, auto: slot === 0
});
const saves = {
  captureMutation() {
    const g = w.GM, p = w.P, generation = w._tmLoadGen;
    const allowed = w._captureSaveShelfMutation?.();
    return () => g === w.GM && p === w.P && generation === w._tmLoadGen && (!allowed || allowed());
  },
  async list() {
    await boot();
    const out = { slots: [], pre: null, desktop: [], desktopAuto: false };
    const sm = w.SaveManager || {};
    const max = sm.maxSlots || 10;
    const bySlot = {};
    let preSnapshot = '', mirror = null;
    try {
      const rows = w.TM_SaveDB && typeof w.TM_SaveDB.list === 'function' ? await w.TM_SaveDB.list() : [];
      for (const s of rows || []) {
        if (!s) continue;
        // A lone legacy mirror is selectable by its own actual key.
        if (s.id === 'autosave') mirror = s;
        else if (/^slot_\d+$/.test(s.id || '')) bySlot[+s.id.slice(5)] = s;
        else if (s.id === 'pre_endturn' && s.commitState === 'committed' && s.snapshotId && s.turn) { out.pre = saveMeta(s, 'pre', null); preSnapshot = s.snapshotId; }
      }
    } catch (err) {
      console.warn('[newui] 读案卷目录出错，退回本机索引', err);
    }
    // 过回合前快照配得上本机存着的回合录制（快照号对上）才露「导出录制」；读录制从不抛错，读不出当没有
    if (out.pre && w.TM && w.TM.TurnRecorder && typeof w.TM.TurnRecorder.loadLast === 'function') {
      const rec = await w.TM.TurnRecorder.loadLast();
      out.pre.recording = !!(rec && rec.snapshotId && rec.snapshotId === preSnapshot);
    }
    const mirrorOnly = mirror && !bySlot[0];
    if (mirrorOnly) out.slots.push({ ...saveMeta(mirror, 'auto-mirror', null), auto: true, mirrorOnly: true });
    const idx = typeof w._getSaveIndex === 'function' ? w._getSaveIndex() || {} : {};
    for (const [k, info] of Object.entries(idx)) {
      const n = parseInt(String(k).replace('slot_', ''), 10);
      if (!Number.isNaN(n) && !bySlot[n] && !(n === 0 && mirrorOnly)) bySlot[n] = info;
    }
    for (let i = 0; i < max; i++) if (bySlot[i]) out.slots.push(saveMeta(bySlot[i], 'slot:' + i, i));
    if (desktop()) {
      try {
        const r = await w.tianming.listSaves();
        out.desktop = (r && r.success ? r.files : []).filter((f) => f.name !== '__autosave__').map((f) => ({ key: 'desk:' + f.name, name: f.name, turn: f.turn, time: f.time || '', scenario: f.scenario || '', modified: f.modified || 0 }));
      } catch (err) { console.warn('[newui] 读桌面卷宗出错', err); }
      out.desktopAuto = typeof w.desktopLoadAutoSave === 'function' && (typeof w._tmHasNativeFs !== 'function' || w._tmHasNativeFs());
    }
    return out;
  },
  // 封存：给了槽就存那一槽（重新封缄）；不给就取最早的空手存槽，满了覆盖最旧的手存
  async save(name, { slot, current } = {}) {
    const allowed = w._captureSaveShelfMutation?.(current) || current;
    if (allowed && !allowed()) return false;
    await boot();
    if (allowed && !allowed()) return false;
    const sm = w.SaveManager;
    if (!sm || typeof sm.saveToSlot !== 'function') throw new Error('内核缺 SaveManager');
    let target = slot;
    if (target == null) {
      const { slots } = await saves.list();
      const max = sm.maxSlots || 10;
      const used = new Map(slots.map((s) => [s.slot, s]));
      target = null;
      for (let i = 1; i < max; i++) if (!used.has(i)) { target = i; break; }
      if (target == null) target = slots.filter((s) => s.slot > 0).sort((a, b) => a.modified - b.modified)[0]?.slot ?? 1;
    }
    if (allowed && !allowed()) return false;
    return sm.saveToSlot(target, String(name), allowed);
  },
  async load(key, archiveView) {
    await boot();
    // 这些入口都已等待各自的 fullLoadGame。不能再借用其他开局或读档的 game:entered 事件。
    const view = rehearse()?.partition?.() ? archiveView : null;
    const k = String(key);
    const reconcile = w.TM?.Endturn?.SaveReconcile;
    const newerOriginal = k === 'slot:0' && !view?.resume &&
      (reconcile?.supersededRead?.(w.GM,w.P) || reconcile?.configuredReadOrigin?.(w.GM,w.P)?.clockSuccessor);
    if (w.GM && (w.GM._endTurnBusy || w.GM._endTurnCommitPending && !newerOriginal)) throw new Error('回合尚未提交，请稍候再读档');
    if (view && !view.current()) throw new Error('隔离案卷确认已失效');
    const manager = w.SaveManager, originalGM = w.GM, originalP = w.P;
    const watchRead = (read) => view?.watch(() => {
      const applying = w._tmActiveLoadTransaction;
      return !!read && manager === w.SaveManager && manager.pendingRead === read &&
        read.applying === true && !!applying && applying.GM === originalGM && applying.P === originalP && w.GM !== originalGM;
    });
    let loaded;
    if (view?.resume === true || view?.resume === 'initial' || view?.resume === 'next') {
      const bridge = rehearse(), mode = view.resume === true ? 'committed' : view.resume;
      const token = (mode === 'committed' ? k === 'slot:0' : k === 'pre') ? bridge?.offerArchiveResume(mode) : null;
      loaded = token ? await bridge.reopenArchive(token, view.current, watchRead) : false;
    } else if (k === 'pre') {
      const read = w.SaveManager.beginRead('pre_endturn');
      if (!read) throw new Error('已有读档正在进行');
      try {
        watchRead(read);
        const rec = await w.TM_SaveDB.load('pre_endturn');
        if (!read.current()) throw new Error('已切换卷宗，本次读档取消');
        const chk = typeof w._validatePreEndturnSnapshot === 'function' ? w._validatePreEndturnSnapshot(rec, null, false) : { ok: false, reason: 'validator-missing' };
        if (!chk.ok) throw new Error(`过回合前快照校验失败（${chk.reason}）`);
        if (!read.claim()) throw new Error('已切换卷宗，本次读档取消');
        loaded = await w.fullLoadGame({ gameState: rec.gameState }, { source: 'pre-endturn' });
        if (loaded !== false) {
          try { (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).removeItem('tm_pre_endturn_mark'); } catch (_e) { /* 标记清不掉不碍 */ }
        }
      } finally { read.finish(); }
    } else {
      // Slot/desktop readers acquire their original SaveManager lease before
      // awaiting bytes. Do not claim an existing lease if this attempt was rejected.
      const before = view ? manager?.pendingRead : null;
      const pending = k.startsWith('desk:') ? w.desktopLoadSave(k.slice(5))
        : k === 'deskauto' ? w.desktopLoadAutoSave()
        : k === 'auto-mirror' ? manager.loadLegacyAutosave()
        : w.SaveManager.loadFromSlot(+(k.startsWith('slot:') ? k.slice(5) : k));
      if (view && manager?.pendingRead !== before) watchRead(manager.pendingRead);
      loaded = await pending;
    }
    if (loaded === false) throw new Error('未能读入该存档。请检查是否已切换卷宗或存档损坏。');
    rehearse()?.changed();
    return true;
  },
  async remove(slot,current) {
    const allowed = w._captureSaveShelfMutation?.(current) || current;
    if (allowed && !allowed()) return false;
    await boot();
    return (!allowed || allowed()) && w.SaveManager.deleteSlot(slot,allowed);
  },
  // 抄送副本：导出为本机文件（内核会剥掉 API 密钥）
  exportSlot(slot) {
    return w.SaveManager.exportSave(slot);
  },
  // 导出录制：过回合前快照 + 这一回合 AI 的回答与随机数 + 提交时的存档，打成一个文件给开发者重放（内核剥掉 API 密钥、自己 toast 成败）
  exportRecording() {
    return w.exportTurnRecording();
  },
  // 调入外卷：把一个存档文件放进某槽
  async importFile(file, slot, current) {
    const allowed = w._captureSaveShelfMutation?.(current) || current;
    if (allowed && !allowed()) return false;
    await boot();
    return (!allowed || allowed()) && w.SaveManager.importSave(file, slot, allowed);
  }
};

// ---------- 动作 ----------
let officeReceiptEpoch = 0;
const officeReceiptOffers = new WeakMap();
for (const event of ['view:changed','game:entered','game:left']) bus.on(event, () => { officeReceiptEpoch++; });
function currentOfficeReceiptView() {
  return perspective().previewing === false && !rehearse()?.partition?.();
}
const act = {
  offerOfficeReceiptAcknowledgement() {
    if (!currentOfficeReceiptView()) return null;
    const token = w.TM?.NPC?.ActionLedger?.offerOfficeReceiptAcknowledgement?.();
    if (token) officeReceiptOffers.set(token, officeReceiptEpoch);
    return token || null;
  },
  acknowledgeOfficeReceipt(token) {
    const epoch = officeReceiptOffers.get(token);
    officeReceiptOffers.delete(token);
    if (epoch == null || epoch !== officeReceiptEpoch || !currentOfficeReceiptView()) return null;
    const result = w.TM?.NPC?.ActionLedger?.acknowledgeOfficeReceipt?.(token);
    if (result !== 'sent') return null;
    bus.emit('game:changed', { what:'office-receipt' });
    return epoch === officeReceiptEpoch && currentOfficeReceiptView() ? result : null;
  },
  captureMemorialDecision(id,shown) {
    const g=w.GM, turn=g?.turn, actor=g?.playerCharacterId, gen=w._tmLoadGen||0, epoch=configuredViewEpoch;
    const referee=w.TM?.Referee?.Turn, supplement=referee?.supplementEpoch?.(g);
    const original=()=>g?.memorials?.find(m=>m?.id===id);
    const row=original(), edition=()=>[row?.title,row?.subjectLine,row?.content,row?.body,row?.from,row?.to,row?.status,row?.reply];
    const version=edition();
    const visible=!!row&&(!shown||(shown.body===String(row.content||row.body||'')&&
      shown.title===(row.title||row.subjectLine||'')&&shown.from===select.memorialSender(row)&&shown.status===(row.status||'pending')));
    return ()=>visible&&w.GM===g&&g.turn===turn&&g.playerCharacterId===actor&&
      (w._tmLoadGen||0)===gen&&configuredViewEpoch===epoch&&!perspective().previewing&&
      original()===row&&edition().every((value,i)=>value===version[i])&&referee?.supplementEpoch?.(g)===supplement&&!referee?.configuredLocalSupplements?.(g);
  },
  // 奏疏批复：approved 准 / rejected 驳 / annotated 批（附朱批）/ referred 交部议（extra.referral 人物身份）/ court_debate 付廷议 / held 留中。
  // 只改奏疏状态，后果在过回合推演前由内核 _commitMemorialDecisions 落地。
  // 付廷议、留中、交部议走老面板同名函数（它们另有排廷议议题、改留中状态等），批语经接缝参数直接给
  memorial(id, action, reply = '', extra) {
    const m = ((w.GM && w.GM.memorials) || []).find((x) => x && x.id === id);
    if (!m) throw new Error('没有这件奏疏：' + id);
    const need = (name) => {
      if (typeof w[name] !== 'function') throw new Error('内核缺 ' + name);
      return w[name];
    };
    let r;
    if (action === 'court_debate') r = need('_courtDebateMemorial')(id, reply);
    else if (action === 'held') r = need('_holdMemorial')(id, reply);
    else if (action === 'referred') {
      const recipient=select.resolveMemorialReferral(id,extra?.referral);
      if(!recipient)throw new Error('这名承办人已不符合批转条件，批语仍在。请重新选人。');
      r=need('_doReferMemorial')(id,recipient,reply);
    }
    else r = need('_stageMemorialDecision')(m, action, reply, extra);
    if(r===false)throw new Error('本回合联网裁判正在办理，奏疏未改。请待结算后再落签。');
    bus.emit('game:changed', { what: 'memorial', id });
    return r;
  },
  // 侨置：mode 为 none（撤销）、nominal（纯名义）、allocated（划出治所，须给宿主 host）。
  // 内核 doQiaozhi 划治所时从 #qiaozhi-host 下拉取宿主——临时垫一个，用毕撤去
  qiaozhi(name, mode, host) {
    if (typeof w.doQiaozhi !== 'function') throw new Error('内核缺 doQiaozhi');
    let pad = null;
    if (mode === 'allocated') {
      pad = document.createElement('select');
      pad.id = 'qiaozhi-host';
      pad.hidden = true;
      const o = document.createElement('option');
      o.value = String(host || '');
      o.selected = true;
      pad.append(o);
      document.body.append(pad);
    }
    try {
      w.doQiaozhi(name, mode);
    } finally {
      if (pad) pad.remove();
    }
    const done = !((w.GM && w.GM._lostTerritories) || {})[name];
    bus.emit('game:changed', { what: 'qiaozhi', name });
    return done;
  },
  // 时政决断：选第 index 项。异步——开关开着时内核先请 AI 据国势裁定后果（数秒），失败回落固定后果。
  // 返回内核的结果（{ ok:false, code } 表示没办成，例如世局已变、事件不许此选）
  async issue(id, index) {
    if (typeof w._chooseIssueOption !== 'function') throw new Error('内核缺 _chooseIssueOption');
    bus.emit('game:changed', { what: 'issue', id, resolving: true });
    // 内核决断末尾「关闭并重开面板」会摘掉页面上第一个 .modal-bg——新前端下那可能是别处藏在画外、还在用的老弹层；
    // 垫一个空的在最前头让它摘
    const decoy = document.createElement('div');
    decoy.className = 'modal-bg';
    decoy.hidden = true;
    document.body.prepend(decoy);
    try {
      return await w._chooseIssueOption(id, index);
    } finally {
      decoy.remove();
      bus.emit('game:changed', { what: 'issue', id });
    }
  },
  // 摘入：把页面上划选的奏疏文字摘进诏书建议库（内核读 window.getSelection）
  excerpt(id) {
    if (typeof w._memExcerptToEdict !== 'function') throw new Error('内核缺 _memExcerptToEdict');
    w._memExcerptToEdict(id);
    bus.emit('game:changed', { what: 'edict-suggestion', id });
  },
  // 退位：把玩家之位传给 heirId。落位走内核 _confirmAbdication（移交玩家控制、记事、记忆）；
  // 它自带一问 window.confirm，新前端已先问过，这里临时代答「是」
  abdicate(heirId) {
    if (typeof w._confirmAbdication !== 'function') throw new Error('内核缺 _confirmAbdication');
    const ask = w.confirm;
    w.confirm = () => true;
    let ok;
    try { ok = w._confirmAbdication(heirId); } finally { w.confirm = ask; }
    if (ok) bus.emit('game:changed', { what: 'abdicate', heirId });
    return !!ok;
  },
  // 履职：回应一件公事（官制面板里的「应对」）
  duty(planId, response, opts) {
    const ledger = w.TM && w.TM.NPC && w.TM.NPC.ActionLedger;
    if (!ledger || typeof ledger.playerRespond !== 'function') throw new Error('内核缺 TM.NPC.ActionLedger.playerRespond');
    const r = ledger.playerRespond(planId, response, opts);
    bus.emit('game:changed', { what: 'duty', planId });
    return r;
  }
};

// ---------- 视角与席位（换 2：借视角转正成「观」，席位直读内核 TM.Seat.of） ----------
// 默认视角为当前附身玩家本人；game.observe(人) / game.setViewAs(人) 以只读视角观任何在册人物的案前、所掌与眼界，
// 内核照旧以玩家身份运转；game.stopObserving() 一键归本位。
let viewAs = null;
function perspective() {
  return select.perspective(viewAs || undefined);
}
function seat(as) {
  return select.seat(as || viewAs || undefined);
}
// as：看某人的（人物窗读其职衔、所掌）；不给是视角人物
function standing(as) {
  return standingOf(as || viewAs || undefined);
}
function setViewAs(ref) {
  if ((ref || null) !== viewAs && rehearse()?.isWorld()) rehearse().retire();
  viewAs = ref || null;
  bus.emit('view:changed', perspective());
}
function observe(ref) {
  const s = ref ? select.seat(ref) : null;
  if (ref && !s) return { ok: false, reason: 'target-not-found' };
  setViewAs(s ? (s.character.id || s.character.name) : null);
  return { ok: true, observing: !!viewAs, seat: s };
}
function stopObserving() {
  setViewAs(null);
  return { ok: true, observing: false };
}
function canPossess(target, opts) {
  const fn = w.TM && w.TM.Player && w.TM.Player.canPossess;
  return typeof fn === 'function' ? fn(target, opts) : { ok: false, reason: 'possess-unavailable' };
}
function possess(target, opts) {
  const fn = w.TM && w.TM.Player && w.TM.Player.possess;
  if (typeof fn !== 'function') return { ok: false, reason: 'possess-unavailable' };
  const res = fn(target, opts);
  if (res && res.ok && !res.noop && !(w.GameEventBus && typeof w.GameEventBus.emit === 'function')) {
    rehearse()?.retire();
    viewAs = null;
    bus.emit('view:changed', perspective());
    bus.emit('game:changed', { what: 'possess', fromId: res.fromId, toId: res.toId });
  }
  return res;
}

// 现有时政卷内独立处置口：不走普通 issue/AI 裁断，不把观察对象当作本人。
let custodyViewEpoch = 0;
bus.on('view:changed', () => { custodyViewEpoch++; });
const custody = {
  list() {
    return perspective().previewing ? [] : w.TM?.Referee?.Custody?.list() || [];
  },
  count() {
    return perspective().previewing ? 0 : w.TM?.Referee?.Custody?.count() || 0;
  },
  async apply(token, decision) {
    if (perspective().previewing) return { ok: false, reason: '借观不能代人处置。' };
    const ledger = w.TM?.NPC?.ActionLedger, app = w.TM?.Referee?.Custody;
    const g = w.GM, lease = ledger?.capture(), actor = g?.playerCharacterId;
    const org = w.TM?.Seat?.of(null, g)?.faction?.id, epoch = custodyViewEpoch;
    const turn = g?.turn;
    const result = app?.apply(token, decision);
    if (!result?.ok) return result || { ok: false, reason: '原处置入口未就绪。' };
    bus.emit('game:changed', { what: 'custody' });
    let scheduled = false;
    try {
      const saved = await w.requestBackgroundAutosave?.({ reason: 'referee-custody', expectedTurn: turn, immediate: true });
      scheduled = saved?.scheduled === true;
    } catch (_) { /* Receipt stays in the live original ledger; do not claim storage. */ }
    const mayShow = () => custodyViewEpoch === epoch && w.GM === g && !!lease && !!ledger?.current(lease) &&
      g?.playerCharacterId === actor && w.TM?.Seat?.of(null, g)?.faction?.id === org &&
      !perspective().previewing && app?.canSeeReceipt(result.receipt) === true;
    return { ...result, scheduled, mayShow };
  }
};

for(const event of ['view:changed','game:entered','game:left'])
  bus.on(event,()=>rehearse()?.invalidateCarryView?.());

let configuredViewEpoch=0;
for(const event of ['view:changed','game:entered','game:left'])
  bus.on(event,()=>{configuredViewEpoch++;});
function pendingLocalMeeting(g){
  if(g!==w.GM||g?.running!==true||g.clock?.enabled!==true||perspective().previewing||
     g._tmTurnTiming==='traditional'||g._loadHydrationPending||w._tmActiveLoadTransaction||w._tmWorldRollbackActive||
     g.busy||g._endTurnBusy||g._endTurnCommitPending||g._clockMonthlyBusy||rehearse()?.partition()||
     w.TM?.RefereeRehearsalStorage?.name||w.TM?.Endturn?.SaveReconcile?.archiveWritesBlocked?.())return null;
  const pending=w.TM?.NPC?.Meetings?.pendingPlayerChoice?.();
  if(!pending||pending.actorId!==g.playerCharacterId)return null;
  const clockState=w.TM?.Clock?.getState?.(g);
  return clockState?.enabled&&clockState.speed===0&&!clockState.busy&&!clockState.monthlyRetryPending?clockState:null;
}
const dailyMeeting={
  pending:()=>!!pendingLocalMeeting(w.GM),
  offer(){
    const g=w.GM,initial=pendingLocalMeeting(g);
    if(!initial)return null;
    const epoch=configuredViewEpoch,actor=g.playerCharacterId,gen=w._tmLoadGen||0;
    const current=()=>configuredViewEpoch===epoch&&(w._tmLoadGen||0)===gen&&g.playerCharacterId===actor&&
      pendingLocalMeeting(g)?.day===initial.day;
    const meeting=w.TM?.NPC?.DailyUI?.meetingChoice?.(current);
    return meeting?{current,meeting}:null;
  }
};
const refereeConfigured = {
  offer() {
    const g=w.GM,actor=g?.playerCharacterId,gen=w._tmLoadGen||0,epoch=configuredViewEpoch,turn=g?.turn;
    if(g?.running!==true||rehearse()?.partition()||perspective().previewing)return null;
    if(!['traditional','daily'].includes(g._tmTurnTiming)&&!(g._tmTurnTiming===undefined&&g.clock?.enabled===true))return null;
    const sameAudience=()=>configuredViewEpoch===epoch&&w.GM===g&&
      g.playerCharacterId===actor&&!perspective().previewing;
    const stillHere=()=>sameAudience()&&(w._tmLoadGen||0)===gen;
    const current=()=>stillHere()&&g.turn===turn;
    const port=w.TM?.Referee?.Turn;
    const request=port?.configuredRequest?.(sameAudience)||{ready:false,reason:'联网裁判入口尚未装载。'};
    return {
      current,ready:request.ready,reason:request.reason,deviceSetup:request.deviceSetup===true,
      primaryOrigin:request.primaryOrigin,relayOrigin:request.relayOrigin,wireLimits:request.wireLimits,defaultWireLimit:request.defaultWireLimit,
      order:request.order,daySpan:request.daySpan,mayRegisterMeasure:request.mayRegisterMeasure===true,mayGrantGameAppointment:request.mayGrantGameAppointment===true,mayJudgeQuota:request.mayJudgeQuota===true,dayProject:request.dayProject,dayCarryOnly:request.dayCarryOnly===true,dayReview:request.dayReview,dayGranary:request.dayGranary,dayLandRelief:request.dayLandRelief,daySpringMarket:request.daySpringMarket,dayRelief:request.dayRelief,dayReliefArrival:request.dayReliefArrival===true,dayGranaryCompletion:request.dayGranaryCompletion===true,dayOffice:request.dayOffice,dayGranaryStart:request.dayGranaryStart,localRejection:request.localRejection===true,openingCourt:request.openingCourt===true,originalCouncil:request.originalCouncil,
      meetingChoice:request.meetingChoice===true?()=>current()&&w.TM?.NPC?.DailyUI?.meetingChoice?.(current):null,
      mayPresent:result=>result?.state==='rolled-back'?
        sameAudience()&&port?.takeConfiguredRestoration?.(result)===true:stillHere(),
      async run(signal,wireLimit,worldMeasures=false,gameAppointment=false,quotaJudgement=false){
        if(!current()||!request.ready)return {state:'blocked'};
        return await port.configuredStart(request.token,{signal,wireLimit,worldMeasures,gameAppointment,quotaJudgement,onCommitted:()=>{
          if(!stillHere())return;
          if(request.daySpan)bus.emit('game:changed',{what:'configured-clock',turn:g.turn});
          else bus.emit('game:advanced',{turn:g.turn});
        }});
      }
    };
  }
};

const refereeTrial = {
  offered(sid) { return rehearse()?.offered(sid) === true; },
  isWorld() { return !!rehearse()?.partition(); },
  hasLiveSession() { return !perspective().previewing && rehearse()?.ownsView?.(w.GM,w.P) === true; },
  canReopenArchive(mode) { return !perspective().previewing && rehearse()?.canReopenArchive?.(mode) === true; },
  worldIdentity() { return w.GM?._campaignId+':'+w.GM?._timelineId; },
  readPublicAnnals(idx,turn,audit) {
    if(perspective().previewing)return null;
    return rehearse()?.readPublicAnnals?.(idx,turn,audit) ??
      w.TM?.Referee?.Turn?.configuredQuotaAnnals?.(w.GM,idx,turn,audit) ?? null;
  },
  readPublicReviewAnnals(idx,turn) { return perspective().previewing ? null : rehearse()?.readPublicReviewAnnals?.(idx,turn) || null; },
  readPublicCarryAnnals(idx,turn,withLinks=false) { return perspective().previewing ? null : rehearse()?.readPublicCarryAnnals?.(idx,turn,withLinks) || null; },
  takeOriginalCarry(token) {
    const read=!perspective().previewing&&rehearse()?.takeOriginalCarry?.(token);
    return typeof read==='function'?()=>perspective().previewing?null:read():null;
  },
  readPublicFailureAnnals(idx,turn) { return perspective().previewing ? null : rehearse()?.readPublicFailureAnnals?.(idx,turn) || null; },
  readPublicCourierAnnals(idx,turn,withLinks=false) { return perspective().previewing ? null : rehearse()?.readPublicCourierAnnals?.(idx,turn,withLinks) || null; },
  takeOriginalCourier(token) {
    const locate=!perspective().previewing&&rehearse()?.takeOriginalCourier?.(token);
    return typeof locate==='function'?()=>perspective().previewing?null:locate():null;
  },
  historyCouncil() { return perspective().previewing ? null : w.readRefereeSongCouncil?.() || null; },
  chooseCouncil(token, index) {
    if (perspective().previewing) return { ok:false, code:'借观时不可决议' };
    return w.chooseRefereeSongCouncil?.(token,index) || { ok:false, code:'无原议' };
  },
  request() { return perspective().previewing ? {visible:this.isWorld(),ready:false,reason:'借观时不能启动裁判。'} : rehearse()?.request() || {visible:false}; },
  async advance(ticket, { onCommitted, onRestored, onProgress, onCaseProgress, onUsage } = {}) {
    if (perspective().previewing) return {ok:false,state:'blocked'};
    return await rehearse()?.run(ticket, {
      onCommitted: (turn, locate, review) => {
        if (perspective().previewing) return;
        bus.emit('game:advanced', {turn});
        if (!perspective().previewing && typeof onCommitted === 'function') {
          const find = typeof locate === 'function' ? () => perspective().previewing ? null : locate() : null;
          const safeReview=typeof review==='function'?()=>perspective().previewing?null:review():null;
          try { onCommitted(turn,find,safeReview); } catch (error) { console.warn('[referee-rehearsal] commit notice unavailable', error); }
        }
      },
      onProgress: stage => {
        if (!perspective().previewing && typeof onProgress === 'function') onProgress(stage);
      },
      onCaseProgress: counts => {
        if (!perspective().previewing && typeof onCaseProgress === 'function') onCaseProgress(counts);
      },
      onUsage: typeof onUsage==='function' ? counts=>{
        if (!perspective().previewing) onUsage(counts);
      } : undefined,
      onRestored: (kind,recheckToken) => {
        if (!perspective().previewing && typeof onRestored === 'function') onRestored(kind,recheckToken);
      }
    }) || {ok:false,state:'blocked'};
  },
  async recheckStopped(token,stillHere) {
    if(!token||perspective().previewing||typeof stillHere!=='function')return false;
    return await rehearse()?.recheckStopped(token,()=>!perspective().previewing&&stillHere()===true)===true;
  },
  cancel(ticket) { return !!ticket && rehearse()?.stop(ticket) === true; }
};

export const game = {
  boot, scenarios, newGame, advance, leave, saves, act, select, custody, refereeTrial, refereeConfigured, dailyMeeting, clock, config, edict, docket, letters, audience, offices, fiscal, court, army, guoshi, realm, social, archive, bio, mizhao, prison, endgame, fangzhi, yingzao, ceming, wenyuan, keju, gaizhi, turn, battle, keyi, wentian, gongwei, help, perspective, seat, standing, setViewAs, observe, stopObserving, possess, canPossess,
  // 书案显隐时告知内核「是否在局中的案前」（内核的 Esc 暂停、Ctrl+S 案卷等快捷键据此生效）
  setSurface: setGameSurface,
  get viewAs() { return viewAs; },
  on: (name, fn) => bus.on(name, fn),
  once: (name, fn) => bus.once(name, fn),
  get running() { return !!(w.GM && w.GM.running); }
};
