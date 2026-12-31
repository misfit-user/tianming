/*
 * tm-player-action-signals.js
 * 玩家做了什么的流水：哪个按钮、对谁、原话。给推演和党派阶层校准看原文用；程序不从话里认题目、阶层、党派，也不替谁加减满意。
 */
(function(global) {
  'use strict';

  var TM = global.TM = global.TM || {};
  var MAX_ITEMS = 80;

  function toArray(v) {
    if (v === undefined || v === null || v === '') return [];
    return Array.isArray(v) ? v.slice() : [v];
  }

  function clone(v) {
    if (v === undefined || v === null) return v;
    try { return JSON.parse(JSON.stringify(v)); }
    catch (_) {
      if (Array.isArray(v)) return v.slice();
      if (typeof v === 'object') {
        var out = {};
        Object.keys(v).forEach(function(k) { out[k] = v[k]; });
        return out;
      }
      return v;
    }
  }

  function pickRoot(root) {
    if (root && typeof root === 'object') return root;
    if (global.GM && typeof global.GM === 'object') return global.GM;
    if (global.scriptData && typeof global.scriptData === 'object') return global.scriptData;
    return {};
  }

  function normalize(v) {
    return String(v || '').replace(/[\s\u3000'"`.,;:!?()[\]{}<>\/\\|_-]+/g, '').toLowerCase().trim();
  }

  function compact(v, maxLen) {
    var text = textOf(v).replace(/\s+/g, ' ').trim();
    maxLen = Number(maxLen) || 180;
    return text.length > maxLen ? text.slice(0, maxLen) : text;
  }

  function textOf(raw) {
    if (raw === undefined || raw === null) return '';
    if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
    if (Array.isArray(raw)) return raw.map(textOf).filter(Boolean).join(' ');
    if (typeof raw === 'object') {
      var keys = ['text', 'content', 'summary', 'desc', 'description', 'agenda', 'goal', 'objective', 'topic', 'title', 'name', 'demand', 'action', 'targetText'];
      for (var i = 0; i < keys.length; i += 1) {
        if (raw[keys[i]] != null && raw[keys[i]] !== '') return textOf(raw[keys[i]]);
      }
    }
    return '';
  }

  function getCharacters(root) {
    root = pickRoot(root);
    var lists = [
      root.characters,
      root.chars,
      root.people,
      root.ministers,
      root.scriptData && root.scriptData.characters,
      root.scriptData && root.scriptData.chars,
      global.P && global.P.characters,
      global.P && global.P.chars,
      global.scriptData && global.scriptData.characters,
      global.scriptData && global.scriptData.chars
    ];
    var out = [];
    var seen = {};
    lists.forEach(function(list) {
      toArray(list).forEach(function(ch) {
        if (!ch || typeof ch !== 'object') return;
        var name = characterNameOf(ch);
        var id = characterIdOf(ch);
        var key = normalize(id || name);
        if (!key || seen[key]) return;
        seen[key] = true;
        out.push(ch);
      });
    });
    return out;
  }

  function characterNameOf(ch) {
    return String(ch && (ch.name || ch.characterName || ch.id) || '').trim();
  }

  function characterIdOf(ch) {
    return String(ch && (ch.id || ch.key || ch.charId || ch.characterId) || '').trim();
  }

  function resolveCharacter(root, raw) {
    raw = raw || {};
    var explicitName = compact(raw.characterName || raw.executorName || raw.delegateCharacter || raw.sourceCharacter || raw.actorName || raw.personName || '', 80);
    var explicitId = compact(raw.characterId || raw.executorId || raw.delegateCharacterId || raw.sourceCharacterId || raw.charId || raw.personId || '', 80);
    var candidates = [
      explicitId,
      explicitName,
      raw.targetId,
      raw.target,
      raw.actor,
      raw.from,
      raw.to,
      raw.proposer
    ].map(textOf).filter(Boolean);
    var chars = getCharacters(root);
    for (var i = 0; i < chars.length; i += 1) {
      var ch = chars[i];
      var name = characterNameOf(ch);
      var id = characterIdOf(ch);
      for (var j = 0; j < candidates.length; j += 1) {
        var c = candidates[j];
        if (!c) continue;
        if ((id && normalize(c) === normalize(id)) || (name && normalize(c) === normalize(name))) {
          return { name: name, id: id };
        }
      }
    }
    if (explicitName || explicitId) return { name: explicitName || explicitId, id: explicitId };
    return { name: '', id: '' };
  }

  function ensureStore(root) {
    root = pickRoot(root);
    if (!root._playerActionSignals || typeof root._playerActionSignals !== 'object' || Array.isArray(root._playerActionSignals)) {
      root._playerActionSignals = {
        turn: Number(root.turn) || 0,
        seq: 0,
        items: [],
        stats: { recorded: 0 }
      };
    }
    if (!Array.isArray(root._playerActionSignals.items)) root._playerActionSignals.items = [];
    if (!root._playerActionSignals.stats) root._playerActionSignals.stats = { recorded: 0 };
    return root._playerActionSignals;
  }

  function buildSignal(root, raw, seq) {
    raw = raw || {};
    var text = compact(raw.text || raw.content || raw.targetText || raw.summary || raw.title || raw.topic || raw.action || '', 240);
    var fallbackText = [
      raw.action || raw.actionKind || raw.kind || '',
      raw.topic || raw.title || '',
      raw.target || raw.targetId || '',
      raw.actor || raw.from || ''
    ].map(textOf).filter(Boolean).join(' ');
    if (!text) text = compact(fallbackText, 240);
    var kind = compact(raw.kind || raw.actionKind || raw.action || 'player-action', 80);
    var character = resolveCharacter(root, raw);
    return {
      id: 'pas-' + (Number(root.turn) || 0) + '-' + seq,
      turn: Number(raw.turn != null ? raw.turn : root.turn) || 0,
      seq: seq,
      calibrationSeq: raw.calibrationSeq || raw.partyClassSeq || 0,
      kind: kind,
      source: raw.source || 'player-action',
      action: raw.action || raw.actionKind || '',
      topic: compact(raw.topic || raw.title || '', 80),
      text: text,
      actor: compact(raw.actor || raw.from || raw.proposer || '', 80),
      target: compact(raw.target || raw.to || raw.targetId || '', 80),
      targetId: raw.targetId || '',
      characterName: compact(character.name || '', 80),
      characterId: compact(character.id || '', 80),
      intensity: Math.max(0, Math.min(1, Number(raw.intensity != null ? raw.intensity : 0.5) || 0.5)),
      policyTags: toArray(raw.policyTags).map(textOf).filter(Boolean), // 按钮自己标的，不是从话里认的
      evidence: toArray(raw.evidence).map(textOf).filter(Boolean).slice(0, 5),
      at: Date.now()
    };
  }

  function mirrorLegacy(root, signal) {
    if (!root || !signal) return;
    root._partyClassLlmActionSignals = toArray(root._partyClassLlmActionSignals);
    root._partyClassLlmActionSignals.push({
      turn: signal.turn,
      seq: signal.calibrationSeq || signal.seq,
      source: signal.source,
      action: signal.action || signal.kind,
      targetId: signal.targetId || signal.target,
      targetText: signal.text,
      at: signal.at
    });
    if (root._partyClassLlmActionSignals.length > 30) root._partyClassLlmActionSignals = root._partyClassLlmActionSignals.slice(-30);
  }

  function record(rootOrSignal, maybeSignal) {
    var root;
    var raw;
    if (maybeSignal === undefined && rootOrSignal && typeof rootOrSignal === 'object' && (rootOrSignal.kind || rootOrSignal.text || rootOrSignal.content || rootOrSignal.action || rootOrSignal.targetText)) {
      root = pickRoot();
      raw = rootOrSignal;
    } else {
      root = pickRoot(rootOrSignal);
      raw = maybeSignal || {};
    }
    var store = ensureStore(root);
    store.turn = Number(root.turn) || store.turn || 0;
    store.seq = (Number(store.seq) || 0) + 1;
    store.stats.recorded = (Number(store.stats.recorded) || 0) + 1;
    var signal = buildSignal(root, raw, store.seq);
    store.items.push(signal);
    if (store.items.length > MAX_ITEMS) store.items = store.items.slice(-MAX_ITEMS);
    if (raw.mirrorLegacy !== false) mirrorLegacy(root, signal);
    return clone(signal);
  }

  function snapshot(root, options) {
    root = pickRoot(root);
    options = options || {};
    var store = ensureStore(root);
    var limit = Math.max(1, Math.min(40, Number(options.limit || 12) || 12));
    var items = store.items.slice(-limit).map(clone);
    var summaryLines = items.map(function(signal) {
      return 'T' + signal.turn + '#' + signal.seq + ' [' + signal.kind + '] ' + signal.text;
    });
    return {
      turn: Number(root.turn) || 0,
      count: store.items.length,
      seq: Number(store.seq) || 0,
      signals: items,
      summaryText: summaryLines.join('\n'),
      stats: clone(store.stats)
    };
  }

  function formatForPrompt(root, options) {
    var snap = snapshot(root, options || {});
    if (!snap.signals.length) return '';
    var lines = [];
    lines.push('\n\n=== Player Action Signals ===');
    lines.push('Use these as recent player-operation evidence only. Do not create fixed class-party pairings; let relations evolve from the current scenario data.');
    snap.signals.forEach(function(signal) {
      lines.push('- T' + signal.turn + '#' + signal.seq + ' [' + signal.kind + '] ' + compact(signal.text, 140));
    });
    return lines.join('\n');
  }

  function clear(root, options) {
    root = pickRoot(root);
    options = options || {};
    var store = ensureStore(root);
    store.items = [];
    store.stats.clearedAt = Date.now();
    if (options.resetSeq) store.seq = 0;
    return true;
  }

  function fromDomAction(root, target, options) {
    root = pickRoot(root);
    options = options || {};
    if (!target) return null;
    var dataset = target.dataset || {};
    var action = dataset.moduleAction || dataset.rightAction || dataset.action || options.action || '';
    var raw = {
      source: options.source || (dataset.moduleAction ? 'phase8-module-dom' : dataset.rightAction ? 'phase8-right-dom' : 'player-action-dom'),
      kind: options.kind || '',
      action: action || options.action || '',
      targetId: target.id || dataset.id || '',
      target: dataset.id || dataset.name || dataset.target || '',
      topic: dataset.topic || dataset.tab || dataset.kind || '',
      text: target.textContent || target.value || options.text || ''
    };
    return record(root, raw);
  }

  function getDiagnostics(root) {
    var snap = snapshot(root, { limit: 12 });
    return {
      count: snap.count,
      seq: snap.seq,
      recent: snap.signals
    };
  }

  TM.PlayerActionSignals = {
    record: record,
    snapshot: snapshot,
    formatForPrompt: formatForPrompt,
    clear: clear,
    fromDomAction: fromDomAction,
    getDiagnostics: getDiagnostics
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = TM.PlayerActionSignals;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : globalThis));
