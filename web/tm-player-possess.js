// ============================================================
// tm-player-possess.js — 附身引擎（阶段四 · 换 1）
// 设计依据：docs/guanben-roleplay-20260930/zonggang.md §2.2、§6、§8、§13.16
//
// 职责边界：
//   1. TM.Player.possess(target, opts)：只换「谁替这个人拿主意」
//      - 唯一真源：GM.playerCharacterId；isPlayer 与 GM.playerInfo 为运行态派生视图
//      - 绝不改动任何人的官职、头衔、officeTree、势力首领、nativeWorld.authority、关系、家产
//      - 前置校验：目标在册、活着、具稳定 ID；且时钟停着、不在推演中、不在月结中
//      - 零脏写往返：在真档上 A → B → A（未改 B 状态）后，GM 逐字段零差异
//   2. 按人隔离草稿（令 / 批 / 书）与精力（GM._personDrafts / GM._personEnergy）
//      - 切走时封存原角色名下未发出草稿与当前精力；切回时原样恢复
//      - TM.Player.tickPersonEnergies 供时钟日拍与回合结束为离线角色同步回复精力
//   3. 兼容 §13.16 赋予人格（GM.ensouled）：附身到该人时暂挂，离开时恢复 AI 接管
//   4. TM.Player.recordActionMemory：把玩家以当前附身角色所做之事记入本人记忆
// ============================================================
(function (global) {
  'use strict';

  var TM = global.TM = global.TM || {};
  TM.Player = TM.Player || {};

  var EDICT_DRAFT_IDS = ['edict-pol', 'edict-mil', 'edict-dip', 'edict-eco', 'edict-oth', 'xinglu-pub'];
  var DEFAULT_ENERGY = 100;
  var MONTHLY_DAYS = 30;

  function _hasOwn(obj, key) {
    return !!(obj && Object.prototype.hasOwnProperty.call(obj, key));
  }

  function _clone(val) {
    if (val === undefined || val === null || typeof val !== 'object') return val;
    if (typeof global.deepClone === 'function') return global.deepClone(val);
    return JSON.parse(JSON.stringify(val));
  }

  function _isEmptyObj(obj) {
    if (!obj || typeof obj !== 'object') return true;
    for (var k in obj) {
      if (_hasOwn(obj, k)) return false;
    }
    return true;
  }

  function _gm(world) {
    return world || (typeof global.GM !== 'undefined' ? global.GM : null);
  }

  function _resolveChar(G, ref) {
    if (!G || !Array.isArray(G.chars) || !ref) return null;
    if (typeof ref === 'object') {
      if (G.chars.indexOf(ref) >= 0) return ref;
      if (ref.id != null) ref = ref.id;
      else if (ref.name) ref = ref.name;
      else return null;
    }
    var key = String(ref).trim();
    if (!key) return null;
    var byId = [];
    for (var i = 0; i < G.chars.length; i++) {
      var c = G.chars[i];
      if (c && c.id != null && String(c.id).trim() === key) byId.push(c);
    }
    if (byId.length === 1) return byId[0];
    var byName = [];
    for (var j = 0; j < G.chars.length; j++) {
      var c2 = G.chars[j];
      if (c2 && c2.name === key) byName.push(c2);
    }
    return byName.length === 1 ? byName[0] : null;
  }

  function _getCurrentPlayer(G) {
    if (!G || !Array.isArray(G.chars)) return null;
    if (typeof TM.Player.getCharacter === 'function') {
      var ch = TM.Player.getCharacter(G);
      if (ch) return ch;
    }
    if (G.playerCharacterId != null && String(G.playerCharacterId).trim()) {
      var byCanonical = _resolveChar(G, G.playerCharacterId);
      if (byCanonical) return byCanonical;
    }
    var flagged = G.chars.filter(function (c) { return c && c.isPlayer === true; });
    return flagged.length === 1 ? flagged[0] : null;
  }

  function _findFactionForChar(G, ch) {
    if (!G || !Array.isArray(G.facs) || !ch) return null;
    if (ch.factionId != null && String(ch.factionId).trim()) {
      var fid = String(ch.factionId).trim();
      for (var i = 0; i < G.facs.length; i++) {
        var f = G.facs[i];
        if (f && f.id != null && String(f.id).trim() === fid) return f;
      }
    }
    if (ch.faction) {
      for (var j = 0; j < G.facs.length; j++) {
        var f2 = G.facs[j];
        if (f2 && f2.name === ch.faction) return f2;
      }
    }
    return null;
  }

  function _isSovereignOrLeader(G, ch) {
    if (!G || !ch) return false;
    if (ch._deposed || ch.deposed) return false;
    var cid = ch.id != null ? String(ch.id).trim() : '';
    if (G.nativeWorld && G.nativeWorld.authority && G.nativeWorld.authority.roleKind === 'headOfState') {
      if (cid && String(G.nativeWorld.authority.characterId || '') === cid) return true;
    }
    if (ch.role === '皇帝' || ch.role === 'headOfState') return true;
    var facs = Array.isArray(G.facs) ? G.facs : [];
    for (var i = 0; i < facs.length; i++) {
      var f = facs[i];
      if (!f) continue;
      if (cid && (String(f.leaderId || '') === cid || String(f.leaderCharacterId || '') === cid)) return true;
      if (!f.leaderId && !f.leaderCharacterId && f.leader && f.leader === ch.name) return true;
    }
    return false;
  }

  // ── DOM 安全读写（无 DOM 的 Node / 烟测环境自动退为纯数据）──
  function _getEl(id) {
    if (typeof global.document === 'undefined' || !global.document || typeof global.document.getElementById !== 'function') return null;
    return global.document.getElementById(id);
  }

  function _readDomDrafts() {
    var edicts = {};
    var domPresent = false;
    for (var i = 0; i < EDICT_DRAFT_IDS.length; i++) {
      var id = EDICT_DRAFT_IDS[i];
      var el = _getEl(id);
      if (el && typeof el.value === 'string') {
        domPresent = true;
        if (el.value.trim()) edicts[id] = el.value;
      }
    }
    var letterEl = _getEl('letter-textarea');
    var letterDomPresent = !!(letterEl && typeof letterEl.value === 'string');
    var letter = letterDomPresent && letterEl.value.trim() ? letterEl.value : '';
    return {
      domPresent: domPresent,
      edicts: edicts,
      letterDomPresent: letterDomPresent,
      letter: letter
    };
  }

  function _writeDomDrafts(edicts, letter) {
    for (var i = 0; i < EDICT_DRAFT_IDS.length; i++) {
      var id = EDICT_DRAFT_IDS[i];
      var el = _getEl(id);
      if (el && typeof el.value === 'string') {
        el.value = (edicts && typeof edicts[id] === 'string') ? edicts[id] : '';
      }
    }
    var letterEl = _getEl('letter-textarea');
    if (letterEl && typeof letterEl.value === 'string') {
      letterEl.value = typeof letter === 'string' ? letter : '';
    }
  }

  function _cleanDraftMap(src) {
    var out = {};
    if (!src || typeof src !== 'object') return out;
    var keys = Object.keys(src);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = src[k];
      if (typeof v === 'string' && v.trim()) out[k] = v;
    }
    return out;
  }

  function _captureActiveDrafts(G) {
    var rawBridge = (typeof global !== 'undefined' && global._tmNewUiEdictBridge)
      || (typeof global !== 'undefined' && global.window && global.window._tmNewUiEdictBridge)
      || null;
    var bridge = (rawBridge && typeof rawBridge.exportForSave === 'function') ? rawBridge : null;
    var bridgedEdicts = bridge ? bridge.exportForSave(G) : null;
    var dom = _readDomDrafts();
    var savedEdicts = (G && G._savedEdictDrafts && typeof G._savedEdictDrafts === 'object')
      ? _cleanDraftMap(G._savedEdictDrafts)
      : {};
    var edicts;
    if (bridgedEdicts && typeof bridgedEdicts === 'object') {
      edicts = _cleanDraftMap(bridgedEdicts);
    } else {
      edicts = dom.domPresent ? Object.assign({}, savedEdicts, dom.edicts) : savedEdicts;
      if (dom.domPresent) {
        // DOM 存在且对应框已被清空时，以 DOM 现值为准
        for (var i = 0; i < EDICT_DRAFT_IDS.length; i++) {
          var did = EDICT_DRAFT_IDS[i];
          var el = _getEl(did);
          if (el && typeof el.value === 'string' && !el.value.trim()) delete edicts[did];
        }
      }
    }
    var letter = dom.letterDomPresent
      ? dom.letter
      : (G && typeof G._letterDraft === 'string' && G._letterDraft.trim() ? G._letterDraft : '');
    var rawLetterBridge = (typeof global !== 'undefined' && global._tmNewUiLetterBridge)
      || (typeof global !== 'undefined' && global.window && global.window._tmNewUiLetterBridge)
      || null;
    var bridgedLetters = (rawLetterBridge && typeof rawLetterBridge.exportForSave === 'function')
      ? rawLetterBridge.exportForSave(G)
      : null;
    var letterDrafts = (bridgedLetters && typeof bridgedLetters === 'object')
      ? _cleanDraftMap(bridgedLetters)
      : ((G && G._savedLetterDrafts && typeof G._savedLetterDrafts === 'object') ? _cleanDraftMap(G._savedLetterDrafts) : {});
    var rawMemBridge = (typeof global !== 'undefined' && global._tmNewUiMemorialBridge)
      || (typeof global !== 'undefined' && global.window && global.window._tmNewUiMemorialBridge)
      || null;
    var bridgedMemorials = (rawMemBridge && typeof rawMemBridge.exportForSave === 'function')
      ? rawMemBridge.exportForSave(G)
      : null;
    var memorials = (bridgedMemorials && typeof bridgedMemorials === 'object')
      ? _cleanDraftMap(bridgedMemorials)
      : ((G && G._memorialDrafts && typeof G._memorialDrafts === 'object') ? _cleanDraftMap(G._memorialDrafts) : {});
    var hasAny = !_isEmptyObj(edicts) || !!letter || !_isEmptyObj(letterDrafts) || !_isEmptyObj(memorials);
    return {
      edicts: edicts,
      letter: letter,
      letterDrafts: letterDrafts,
      memorials: memorials,
      hasAny: hasAny
    };
  }

  function _applyActiveDrafts(G, bundle, origPresence) {
    var edicts = (bundle && bundle.edicts) ? _cleanDraftMap(bundle.edicts) : {};
    var letter = (bundle && typeof bundle.letter === 'string' && bundle.letter.trim()) ? bundle.letter : '';
    var letterDrafts = (bundle && bundle.letterDrafts) ? _cleanDraftMap(bundle.letterDrafts) : {};
    var memorials = (bundle && bundle.memorials) ? _cleanDraftMap(bundle.memorials) : {};

    _writeDomDrafts(edicts, letter);

    if (!_isEmptyObj(edicts)) {
      G._savedEdictDrafts = edicts; // arch-ok TM.Player restores active character edict drafts
    } else if (origPresence && origPresence.hadSavedEdictDrafts) {
      G._savedEdictDrafts = _clone(origPresence.origSavedEdictDrafts); // arch-ok TM.Player restores exact original draft container
    } else if (_hasOwn(G, '_savedEdictDrafts')) {
      delete G._savedEdictDrafts; // arch-ok TM.Player clears empty edict drafts on switch
    }

    if (letter) {
      G._letterDraft = letter; // arch-ok TM.Player restores active character letter draft
    } else if (origPresence && origPresence.hadLetterDraft) {
      G._letterDraft = origPresence.origLetterDraft; // arch-ok TM.Player restores exact original letter draft
    } else if (_hasOwn(G, '_letterDraft')) {
      delete G._letterDraft; // arch-ok TM.Player clears empty letter draft on switch
    }

    if (!_isEmptyObj(letterDrafts)) {
      G._savedLetterDrafts = letterDrafts; // arch-ok TM.Player restores active character letter drafts map
    } else if (origPresence && origPresence.hadSavedLetterDrafts) {
      G._savedLetterDrafts = _clone(origPresence.origSavedLetterDrafts); // arch-ok TM.Player restores exact original letter drafts container
    } else if (_hasOwn(G, '_savedLetterDrafts')) {
      delete G._savedLetterDrafts; // arch-ok TM.Player clears empty letter drafts map on switch
    }

    if (!_isEmptyObj(memorials)) {
      G._memorialDrafts = memorials; // arch-ok TM.Player restores active character memorial drafts
    } else if (origPresence && origPresence.hadMemorialDrafts) {
      G._memorialDrafts = _clone(origPresence.origMemorialDrafts); // arch-ok TM.Player restores exact original memorial drafts
    } else if (_hasOwn(G, '_memorialDrafts')) {
      delete G._memorialDrafts; // arch-ok TM.Player clears empty memorial drafts on switch
    }
  }

  function _captureActiveEnergy(G) {
    var hadEnergy = _hasOwn(G, '_energy');
    var hadMax = _hasOwn(G, '_energyMax');
    var hadFrac = !!(G.clock && _hasOwn(G.clock, 'energyFrac'));
    return {
      energy: hadEnergy ? G._energy : undefined,
      max: hadMax ? G._energyMax : undefined,
      frac: hadFrac ? G.clock.energyFrac : undefined,
      hadEnergy: hadEnergy,
      hadMax: hadMax,
      hadFrac: hadFrac
    };
  }

  function _applyActiveEnergy(G, rec) {
    if (!rec) return;
    if (rec.hadEnergy) {
      G._energy = rec.energy; // arch-ok TM.Player switches active character energy
    } else if (_hasOwn(G, '_energy')) {
      delete G._energy; // arch-ok TM.Player restores absent energy property on roundtrip
    }
    if (rec.hadMax) {
      G._energyMax = rec.max; // arch-ok TM.Player switches active character energy max
    } else if (_hasOwn(G, '_energyMax')) {
      delete G._energyMax; // arch-ok TM.Player restores absent energyMax property on roundtrip
    }
    if (G.clock && typeof G.clock === 'object') {
      if (rec.hadFrac) {
        G.clock.energyFrac = rec.frac; // arch-ok TM.Player switches active character clock energy fraction
      } else if (_hasOwn(G.clock, 'energyFrac')) {
        delete G.clock.energyFrac; // arch-ok TM.Player restores absent energyFrac on roundtrip
      }
    }
  }

  function _sameEnergyState(a, b) {
    if (!a || !b) return false;
    return a.hadEnergy === b.hadEnergy &&
      a.hadMax === b.hadMax &&
      a.hadFrac === b.hadFrac &&
      a.energy === b.energy &&
      a.max === b.max &&
      a.frac === b.frac;
  }

  // ── §13.16 赋予人格（GM.ensouled）附身暂挂与离开恢复 ──
  function _findEnsouledEntry(G, ch) {
    if (!G || !G.ensouled || !ch) return null;
    var cid = ch.id != null ? String(ch.id).trim() : '';
    if (Array.isArray(G.ensouled)) {
      for (var i = 0; i < G.ensouled.length; i++) {
        var row = G.ensouled[i];
        if (!row || typeof row !== 'object') continue;
        var rid = row.characterId != null ? String(row.characterId).trim() : (row.id != null ? String(row.id).trim() : '');
        if ((cid && rid === cid) || (!rid && row.name && row.name === ch.name)) return row;
      }
      return null;
    }
    if (typeof G.ensouled === 'object') {
      if (cid && G.ensouled[cid] && typeof G.ensouled[cid] === 'object') return G.ensouled[cid];
      if (ch.name && G.ensouled[ch.name] && typeof G.ensouled[ch.name] === 'object') return G.ensouled[ch.name];
    }
    return null;
  }

  function _pauseEnsouled(G, ch, meta) {
    var entry = _findEnsouledEntry(G, ch);
    if (!entry) return false;
    var cid = String(ch.id);
    if (!entry.pausedByPossession) {
      entry.pausedByPossession = true;
      if (meta && meta.ensouledPaused) meta.ensouledPaused[cid] = true;
      return true;
    }
    return false;
  }

  function _resumeEnsouled(G, ch, meta) {
    var entry = _findEnsouledEntry(G, ch);
    if (!entry) return false;
    var cid = String(ch.id);
    if (entry.pausedByPossession === true) {
      delete entry.pausedByPossession;
      if (meta && meta.ensouledPaused) delete meta.ensouledPaused[cid];
      return true;
    }
    return false;
  }

  // ── 公共 API ──

  function getOriginalPlayerId(world) {
    var G = _gm(world);
    if (!G) return '';
    if (G._possessMeta && G._possessMeta.originId) return String(G._possessMeta.originId);
    if (G.startContext && G.startContext.playerCharacterId) return String(G.startContext.playerCharacterId);
    if (G.playerCharacterId != null && String(G.playerCharacterId).trim()) return String(G.playerCharacterId).trim();
    if (G.playerInfo && G.playerInfo.characterId != null && String(G.playerInfo.characterId).trim()) return String(G.playerInfo.characterId).trim();
    var ch = _getCurrentPlayer(G);
    return ch && ch.id != null ? String(ch.id) : '';
  }

  function canPossess(target, opts) {
    opts = opts || {};
    var G = _gm(opts.world);
    if (!G || !Array.isArray(G.chars)) return { ok: false, reason: 'world-missing' };

    var to = _resolveChar(G, target);
    if (!to) return { ok: false, reason: 'target-not-found' };
    if (to.alive === false || to.dead) return { ok: false, reason: 'target-not-alive', target: to };
    if (to.id == null || !String(to.id).trim()) return { ok: false, reason: 'target-stable-id-missing', target: to };

    if (!opts.allowBusy && !opts.force) {
      if (G.busy || G._endTurnBusy) return { ok: false, reason: 'inference-busy', target: to };
      if (G._clockMonthlyBusy) return { ok: false, reason: 'monthly-busy', target: to };
      if (TM.Clock && typeof TM.Clock.getState === 'function') {
        var st = TM.Clock.getState(G);
        if (st && st.settling) return { ok: false, reason: 'monthly-busy', target: to };
        if (st && st.speed > 0) return { ok: false, reason: 'clock-running', target: to };
      }
    }

    var from = _getCurrentPlayer(G);
    return { ok: true, from: from, to: to, noop: !!(from && from === to) };
  }

  function _buildPlayerInfoView(G, to, prevInfo) {
    var fac = _findFactionForChar(G, to);
    var isLeader = _isSovereignOrLeader(G, to);
    var base = (prevInfo && typeof prevInfo === 'object') ? _clone(prevInfo) : {};
    return Object.assign(base, {
      characterId: String(to.id),
      characterName: to.name || '',
      characterTitle: to.officialTitle || to.title || '',
      characterBio: to.bio || '',
      characterPersonality: to.personality || '', // person-ok runtime playerInfo projection mirrors character personality for UI view
      factionId: (fac && fac.id != null) ? String(fac.id) : (to.factionId != null ? String(to.factionId) : ''),
      factionName: (fac && fac.name) ? fac.name : (to.faction || ''),
      playerRole: isLeader ? (to.role === 'headOfState' ? 'headOfState' : 'emperor') : 'character',
      leaderIsPlayer: isLeader
    });
  }

  function possess(target, opts) {
    opts = opts || {};
    var G = _gm(opts.world);
    var check = canPossess(target, opts);
    if (!check.ok) return check;
    var from = check.from;
    var to = check.to;
    if (check.noop) {
      return {
        ok: true,
        noop: true,
        from: from,
        to: to,
        fromId: String(from.id),
        toId: String(to.id),
        fromName: from.name || '',
        toName: to.name || ''
      };
    }

    var fromId = from && from.id != null ? String(from.id) : '';
    var toId = String(to.id);
    var fromSuccession = !!opts.fromSuccession;

    // 1. 建立或复用附身元记录（用于 A → B → A 零脏写往返；继位则重设基准）
    var meta = G._possessMeta && typeof G._possessMeta === 'object' ? G._possessMeta : null;
    if (fromSuccession) {
      meta = null;
      if (_hasOwn(G, '_possessMeta')) delete G._possessMeta; // arch-ok TM.Player resets origin baseline on world succession
    }
    if (!meta && !fromSuccession) {
      meta = {
        originId: fromId,
        hadPlayerCharacterId: _hasOwn(G, 'playerCharacterId'),
        origPlayerCharacterId: G.playerCharacterId,
        hadPlayerInfo: _hasOwn(G, 'playerInfo'),
        origPlayerInfo: _hasOwn(G, 'playerInfo') ? _clone(G.playerInfo) : undefined,
        hadStartCurrentId: !!(G.startContext && _hasOwn(G.startContext, 'currentPlayerCharacterId')),
        origStartCurrentId: G.startContext ? G.startContext.currentPlayerCharacterId : undefined,
        hadOriginIsPlayer: !!(from && _hasOwn(from, 'isPlayer')),
        origOriginIsPlayer: from ? from.isPlayer : undefined,
        originDraftPresence: {
          hadSavedEdictDrafts: _hasOwn(G, '_savedEdictDrafts'),
          origSavedEdictDrafts: _hasOwn(G, '_savedEdictDrafts') ? _clone(G._savedEdictDrafts) : undefined,
          hadLetterDraft: _hasOwn(G, '_letterDraft'),
          origLetterDraft: G._letterDraft,
          hadSavedLetterDrafts: _hasOwn(G, '_savedLetterDrafts'),
          origSavedLetterDrafts: _hasOwn(G, '_savedLetterDrafts') ? _clone(G._savedLetterDrafts) : undefined,
          hadMemorialDrafts: _hasOwn(G, '_memorialDrafts'),
          origMemorialDrafts: _hasOwn(G, '_memorialDrafts') ? _clone(G._memorialDrafts) : undefined
        },
        targetIsPlayerOwn: {},
        ensouledPaused: {},
        activeEnergyBaseline: null,
        activeHadStoredEnergy: false
      };
      G._possessMeta = meta; // arch-ok TM.Player tracks possession baseline for lossless roundtrip
    }

    // 2. 封存离开角色的精力与草稿
    var leavingEnergy = _captureActiveEnergy(G);
    var leavingDrafts = _captureActiveDrafts(G);
    var isLeavingOrigin = !!(meta && fromId && fromId === meta.originId);

    if (fromId) {
      var energyChanged = !meta || isLeavingOrigin || meta.activeHadStoredEnergy ||
        !_sameEnergyState(leavingEnergy, meta.activeEnergyBaseline);
      if (energyChanged) {
        if (!G._personEnergy || typeof G._personEnergy !== 'object') {
          G._personEnergy = {}; // arch-ok TM.Player stores per-person energy map
        }
        G._personEnergy[fromId] = leavingEnergy; // arch-ok TM.Player saves leaving character energy
      }

      if (leavingDrafts.hasAny) {
        if (!G._personDrafts || typeof G._personDrafts !== 'object') {
          G._personDrafts = {}; // arch-ok TM.Player stores per-person drafts map
        }
        G._personDrafts[fromId] = {
          edicts: leavingDrafts.edicts,
          letter: leavingDrafts.letter,
          letterDrafts: leavingDrafts.letterDrafts,
          memorials: leavingDrafts.memorials
        }; // arch-ok TM.Player saves leaving character drafts
      } else if (G._personDrafts && _hasOwn(G._personDrafts, fromId)) {
        delete G._personDrafts[fromId]; // arch-ok TM.Player prunes empty stored drafts
      }
    }

    // 3. §13.16 离开角色恢复赋予人格的 AI 接管
    if (from) _resumeEnsouled(G, from, meta);

    // 4. 仅更新离场者与入场者的 isPlayer 派生标记，不污染其他无关在册人物
    if (from) {
      if (meta && !fromSuccession && _hasOwn(meta.targetIsPlayerOwn, fromId)) {
        var prevDesc = meta.targetIsPlayerOwn[fromId];
        if (prevDesc.had) from.isPlayer = prevDesc.val;
        else delete from.isPlayer;
        delete meta.targetIsPlayerOwn[fromId];
      } else {
        from.isPlayer = false;
      }
    }
    // 防御：清理任何异常遗留的第三者 isPlayer === true
    for (var ci = 0; ci < G.chars.length; ci++) {
      var chRow = G.chars[ci];
      if (chRow && chRow !== from && chRow !== to && chRow.isPlayer === true) {
        chRow.isPlayer = false;
      }
    }
    var returningToOrigin = !!(meta && !fromSuccession && toId === meta.originId);
    if (returningToOrigin) {
      if (meta.hadOriginIsPlayer) to.isPlayer = meta.origOriginIsPlayer;
      else to.isPlayer = true;
    } else {
      if (meta && !_hasOwn(meta.targetIsPlayerOwn, toId)) {
        meta.targetIsPlayerOwn[toId] = { had: _hasOwn(to, 'isPlayer'), val: to.isPlayer };
      }
      to.isPlayer = true;
    }

    // 5. 切换玩家真源（GM.playerCharacterId）与派生视图（GM.playerInfo / startContext.currentPlayerCharacterId）
    //    绝不触碰 G.nativeWorld.authority、G.startContext.playerFactionId、officeTree、facs[].leader
    if (returningToOrigin) {
      if (meta.hadPlayerCharacterId) {
        G.playerCharacterId = meta.origPlayerCharacterId; // arch-ok TM.Player restores canonical playerCharacterId
      } else if (_hasOwn(G, 'playerCharacterId')) {
        delete G.playerCharacterId; // arch-ok TM.Player restores absent playerCharacterId on legacy roundtrip
      }
      if (G.startContext && typeof G.startContext === 'object') {
        if (meta.hadStartCurrentId) {
          G.startContext.currentPlayerCharacterId = meta.origStartCurrentId; // arch-ok TM.Player restores native currentPlayerCharacterId
        } else if (_hasOwn(G.startContext, 'currentPlayerCharacterId')) {
          delete G.startContext.currentPlayerCharacterId; // arch-ok TM.Player restores absent currentPlayerCharacterId
        }
      }
      if (meta.hadPlayerInfo) {
        G.playerInfo = _clone(meta.origPlayerInfo); // arch-ok TM.Player restores exact original playerInfo on return
      } else if (_hasOwn(G, 'playerInfo')) {
        delete G.playerInfo; // arch-ok TM.Player restores absent playerInfo on legacy roundtrip
      }
    } else {
      G.playerCharacterId = to.id; // arch-ok TM.Player sets canonical playerCharacterId
      if (G.startContext && typeof G.startContext === 'object') {
        G.startContext.currentPlayerCharacterId = to.id; // arch-ok TM.Player updates active native perspective ID
      }
      if (!fromSuccession) {
        var baseInfo = (meta && meta.hadPlayerInfo) ? meta.origPlayerInfo : G.playerInfo;
        G.playerInfo = _buildPlayerInfoView(G, to, baseInfo); // arch-ok TM.Player derives runtime playerInfo view for possessed char
      }
    }

    // 6. 恢复目标角色的精力与草稿
    var storedEnergy = (G._personEnergy && _hasOwn(G._personEnergy, toId)) ? G._personEnergy[toId] : null;
    if (storedEnergy) {
      _applyActiveEnergy(G, storedEnergy);
      delete G._personEnergy[toId]; // arch-ok TM.Player moves restored energy back to active slot
      if (meta) {
        meta.activeEnergyBaseline = _captureActiveEnergy(G);
        meta.activeHadStoredEnergy = !returningToOrigin;
      }
    } else {
      // 目标从未被附身且无暂存精力：保持当前精力框架存在时给满值（不凭空创建原本没有的字段）
      var initRec = {
        hadEnergy: leavingEnergy.hadEnergy,
        energy: leavingEnergy.hadEnergy ? (Number(leavingEnergy.max) || DEFAULT_ENERGY) : undefined,
        hadMax: leavingEnergy.hadMax,
        max: leavingEnergy.hadMax ? (Number(leavingEnergy.max) || DEFAULT_ENERGY) : undefined,
        hadFrac: leavingEnergy.hadFrac,
        frac: leavingEnergy.hadFrac ? 0 : undefined
      };
      _applyActiveEnergy(G, initRec);
      if (meta) {
        meta.activeEnergyBaseline = _captureActiveEnergy(G);
        meta.activeHadStoredEnergy = false;
      }
    }
    if (G._personEnergy && _isEmptyObj(G._personEnergy)) {
      delete G._personEnergy; // arch-ok TM.Player removes empty per-person energy map
    }

    var storedDrafts = (G._personDrafts && _hasOwn(G._personDrafts, toId)) ? G._personDrafts[toId] : null;
    if (storedDrafts) {
      delete G._personDrafts[toId]; // arch-ok TM.Player moves restored drafts back to active slot
    }
    _applyActiveDrafts(G, storedDrafts, returningToOrigin && meta ? meta.originDraftPresence : null);
    if (G._personDrafts && _isEmptyObj(G._personDrafts)) {
      delete G._personDrafts; // arch-ok TM.Player removes empty per-person drafts map
    }

    // 7. §13.16 若目标在赋予人格名单中，附身期间暂挂（含继位切人）
    _pauseEnsouled(G, to, meta);

    // 8. 若已完整归位且无任何残留元状态，彻底清理 _possessMeta 实现零差异
    if (returningToOrigin && meta && _isEmptyObj(meta.targetIsPlayerOwn) && _isEmptyObj(meta.ensouledPaused)) {
      delete G._possessMeta; // arch-ok TM.Player removes clean roundtrip metadata on return to origin
    }

    // 9. 刷新运行态索引与缓存（不破坏 pristine `_indices: null`）
    if (!opts.skipInvalidate) {
      if (G._indices && typeof global.invalidateGameIndices === 'function') {
        global.invalidateGameIndices(G, null);
        if (G === global.GM && typeof global.buildIndices === 'function') {
          try { global.buildIndices({ skipScenarioIndex: true }); } catch (_biErr) {
            if (global.console && console.warn) console.warn('[TM.Player.possess] buildIndices:', _biErr);
          }
        }
      }
      if (global.TMZhi && typeof global.TMZhi.invalidatePeople === 'function') {
        try { global.TMZhi.invalidatePeople(); } catch (_zpErr) {
          if (global.console && console.warn) console.warn('[TM.Player.possess] TMZhi.invalidatePeople:', _zpErr);
        }
      }
    }

    // 9b. 演员线：来的那位往后由玩家拿主意；走的那位，代码照玩家替他办过的事写一份交接
    if (TM.Actors && G === global.GM) TM.Actors.possessed(G, from, to);

    // 10. 通知界面与事件总线
    var payload = {
      ok: true,
      from: from,
      to: to,
      fromId: fromId,
      toId: toId,
      fromName: from ? (from.name || '') : '',
      toName: to.name || '',
      fromSuccession: fromSuccession
    };
    if (!opts.silent && global.GameEventBus && typeof global.GameEventBus.emit === 'function') {
      try {
        global.GameEventBus.emit('player:possessed', {
          fromId: payload.fromId,
          fromName: payload.fromName,
          toId: payload.toId,
          toName: payload.toName,
          fromSuccession: fromSuccession
        });
      } catch (_ebErr) {
        if (global.console && console.warn) console.warn('[TM.Player.possess] event emit:', _ebErr);
      }
    }
    return payload;
  }

  // ── 按人精力读写与日拍回复 ──
  function getEnergy(world, charRef) {
    var G = _gm(world);
    if (!G) return { energy: DEFAULT_ENERGY, max: DEFAULT_ENERGY, frac: 0, active: false };
    var active = _getCurrentPlayer(G);
    var target = charRef ? _resolveChar(G, charRef) : active;
    if (!target || target === active) {
      var max = Number(G._energyMax) > 0 ? Number(G._energyMax) : DEFAULT_ENERGY;
      var energy = typeof G._energy === 'number' && isFinite(G._energy) ? G._energy : max;
      var frac = (G.clock && typeof G.clock.energyFrac === 'number' && isFinite(G.clock.energyFrac)) ? G.clock.energyFrac : 0;
      return { energy: energy, max: max, frac: frac, active: true };
    }
    var cid = target.id != null ? String(target.id) : '';
    var stored = (cid && G._personEnergy && _hasOwn(G._personEnergy, cid)) ? G._personEnergy[cid] : null;
    if (stored) {
      var smax = Number(stored.max) > 0 ? Number(stored.max) : DEFAULT_ENERGY;
      var sen = typeof stored.energy === 'number' && isFinite(stored.energy) ? stored.energy : smax;
      var sfrac = typeof stored.frac === 'number' && isFinite(stored.frac) ? stored.frac : 0;
      return { energy: sen, max: smax, frac: sfrac, active: false };
    }
    var fallbackMax = Number(G._energyMax) > 0 ? Number(G._energyMax) : DEFAULT_ENERGY;
    return { energy: fallbackMax, max: fallbackMax, frac: 0, active: false };
  }

  function setEnergy(world, charRef, energy, max) {
    var G = _gm(world);
    if (!G) return false;
    var active = _getCurrentPlayer(G);
    var target = charRef ? _resolveChar(G, charRef) : active;
    if (!target) return false;
    var effMax = (typeof max === 'number' && isFinite(max) && max > 0)
      ? Math.round(max)
      : (Number(G._energyMax) || DEFAULT_ENERGY);
    var effVal = (typeof energy === 'number' && isFinite(energy))
      ? Math.max(0, Math.min(effMax, energy))
      : effMax;
    if (target === active) {
      G._energyMax = effMax; // arch-ok TM.Player sets active character energyMax
      G._energy = effVal; // arch-ok TM.Player sets active character energy
      return true;
    }
    var cid = target.id != null ? String(target.id) : '';
    if (!cid) return false;
    if (!G._personEnergy || typeof G._personEnergy !== 'object') {
      G._personEnergy = {}; // arch-ok TM.Player initializes per-person energy store
    }
    var prev = G._personEnergy[cid];
    G._personEnergy[cid] = {
      energy: effVal,
      max: effMax,
      frac: prev && typeof prev.frac === 'number' ? prev.frac : 0,
      hadEnergy: true,
      hadMax: true,
      hadFrac: !!(prev && prev.hadFrac)
    }; // arch-ok TM.Player updates stored inactive character energy
    return true;
  }

  function tickPersonEnergies(world, days, opts) {
    var G = _gm(world);
    if (!G || !G._personEnergy || typeof G._personEnergy !== 'object') return 0;
    opts = opts || {};
    var d = Math.max(0, Number(days) || 0);
    var active = _getCurrentPlayer(G);
    var activeId = active && active.id != null ? String(active.id) : '';
    var updated = 0;
    var keys = Object.keys(G._personEnergy);
    for (var i = 0; i < keys.length; i++) {
      var cid = keys[i];
      if (cid === activeId) continue;
      var rec = G._personEnergy[cid];
      if (!rec || !rec.hadEnergy || typeof rec.energy !== 'number' || !isFinite(rec.energy)) continue;
      var eMax = Number(rec.max) > 0 ? Number(rec.max) : DEFAULT_ENERGY;
      if (opts.resetFull) {
        if (rec.energy < eMax || rec.frac) {
          rec.energy = eMax;
          if (rec.hadFrac) rec.frac = 0;
          updated++;
        }
        continue;
      }
      if (d <= 0) continue;
      if (rec.energy < eMax) {
        var nextFrac = (Number(rec.frac) || 0) + (eMax / MONTHLY_DAYS) * d;
        var whole = Math.floor(nextFrac + 1e-9);
        rec.frac = nextFrac - whole;
        if (whole > 0) {
          rec.energy = Math.min(eMax, rec.energy + whole);
          if (rec.energy >= eMax) rec.frac = 0;
          updated++;
        }
      } else if (rec.frac) {
        rec.frac = 0;
      }
    }
    return updated;
  }

  // ── 按人草稿读写 ──
  function getDrafts(world, charRef) {
    var G = _gm(world);
    if (!G) return { edicts: {}, letter: '', memorials: {} };
    var active = _getCurrentPlayer(G);
    var target = charRef ? _resolveChar(G, charRef) : active;
    if (!target || target === active) {
      var cur = _captureActiveDrafts(G);
      return { edicts: cur.edicts, letter: cur.letter, memorials: cur.memorials };
    }
    var cid = target.id != null ? String(target.id) : '';
    var stored = (cid && G._personDrafts && _hasOwn(G._personDrafts, cid)) ? G._personDrafts[cid] : null;
    if (!stored) return { edicts: {}, letter: '', memorials: {} };
    return {
      edicts: _cleanDraftMap(stored.edicts),
      letter: typeof stored.letter === 'string' ? stored.letter : '',
      memorials: _cleanDraftMap(stored.memorials)
    };
  }

  function setDrafts(world, charRef, patch) {
    var G = _gm(world);
    if (!G || !patch || typeof patch !== 'object') return false;
    var active = _getCurrentPlayer(G);
    var target = charRef ? _resolveChar(G, charRef) : active;
    if (!target) return false;
    var cur = getDrafts(G, target);
    var next = {
      edicts: patch.edicts !== undefined ? _cleanDraftMap(patch.edicts) : cur.edicts,
      letter: patch.letter !== undefined ? (typeof patch.letter === 'string' && patch.letter.trim() ? patch.letter : '') : cur.letter,
      memorials: patch.memorials !== undefined ? _cleanDraftMap(patch.memorials) : cur.memorials
    };
    if (target === active) {
      _applyActiveDrafts(G, next, null);
      return true;
    }
    var cid = target.id != null ? String(target.id) : '';
    if (!cid) return false;
    var hasAny = !_isEmptyObj(next.edicts) || !!next.letter || !_isEmptyObj(next.memorials);
    if (hasAny) {
      if (!G._personDrafts || typeof G._personDrafts !== 'object') {
        G._personDrafts = {}; // arch-ok TM.Player initializes per-person drafts store
      }
      G._personDrafts[cid] = next; // arch-ok TM.Player saves inactive character drafts
    } else if (G._personDrafts && _hasOwn(G._personDrafts, cid)) {
      delete G._personDrafts[cid]; // arch-ok TM.Player removes empty inactive character drafts
      if (_isEmptyObj(G._personDrafts)) delete G._personDrafts; // arch-ok TM.Player removes empty drafts map
    }
    return true;
  }

  // ── 玩家所为入本人记忆（总纲 §2.2）──
  function recordActionMemory(world, opts) {
    opts = opts || {};
    var G = _gm(world);
    if (!G || !opts.event) return false;
    var eventText = String(opts.event).trim();
    if (!eventText) return false;
    var memSys = global.NpcMemorySystem;
    if (!memSys || typeof memSys.remember !== 'function') return false;
    var actor = opts.actor ? _resolveChar(G, opts.actor) : _getCurrentPlayer(G);
    if (!actor || actor.alive === false || actor.dead) return false;
    var actorName = actor.name || '';
    if (!actorName) return false;

    var emotion = opts.emotion || '平';
    var importance = (typeof opts.importance === 'number' && isFinite(opts.importance)) ? opts.importance : 6;
    var related = opts.related ? String(opts.related).trim() : '';
    if (related === actorName) related = '';

    var meta = {
      characterId: actor.id != null ? String(actor.id) : undefined,
      source: opts.source || 'player_action',
      type: opts.type || 'general',
      sourceId: opts.sourceId || '',
      location: opts.location || actor.location || '',
      participants: Array.isArray(opts.participants) ? opts.participants.slice(0, 10) : [],
      credibility: 100,
      _noMirror: true
    };
    try {
      memSys.remember(actorName, eventText, emotion, importance, related, meta);
      return true;
    } catch (err) {
      if (TM.errors && typeof TM.errors.captureSilent === 'function') {
        TM.errors.captureSilent(err, 'tm-player-possess.recordActionMemory');
      } else if (global.console && console.warn) {
        console.warn('[TM.Player.recordActionMemory]', err);
      }
      return false;
    }
  }

  TM.Player.possess = possess;
  TM.Player.canPossess = canPossess;
  TM.Player.getOriginalPlayerId = getOriginalPlayerId;
  TM.Player.getEnergy = getEnergy;
  TM.Player.setEnergy = setEnergy;
  TM.Player.tickPersonEnergies = tickPersonEnergies;
  TM.Player.getDrafts = getDrafts;
  TM.Player.setDrafts = setDrafts;
  TM.Player.recordActionMemory = recordActionMemory;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
