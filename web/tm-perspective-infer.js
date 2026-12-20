// ============================================================
// tm-perspective-infer.js — 推演按视角内核（阶段四 · 换 3）
// 设计依据：docs/guanben-roleplay-20260930/zonggang.md §2.7、§2.8、§8、§13.4、§13.7、§13.16
//          docs/guanben-roleplay-20260930/design.md §13.1–§13.6
//
// 核心契约：
//   1. 世界层与视角层两分：世界层身份中立写天下实变（皇帝为最高优先级 NPC，朝廷粗办走统一写口）；
//      视角层按 TM.Seat.of 过滤为视角人物看得见、够得着的东西，用其位置与口吻。
//   2. 上场两圈名额（初值 50% 近圈 / 50% 天下圈）：玩家是皇帝时两圈自然重合，推演总量不因换人膨胀。
//   3. 三档身份词表（sovereign / official / unofficial）：非元首档绝不泄漏「陛下/朕/诏书/御案/朱批」。
//   4. 成史按档分：皇帝局写国史（GM.shijiHistory，零退化）；非皇帝局写本人年谱（GM._personalAnnals），
//      严格经 isKnownToSeat 过滤，不泄未传到的暗事与他处私事；朝廷粗办经邸报（GM._chronicle）传到。
// ============================================================
(function (global) {
  'use strict';

  var TM = global.TM = global.TM || {};

  var SOVEREIGN_ONLY_TERMS = [
    '陛下', '朕', '皇上', '圣上', '天子', '诏书', '诏令', '圣旨',
    '御案', '御览', '御批', '御前', '朱批', '批红', '奏疏', '奏折', '玉玺'
  ];

  var SOVEREIGN_ONLY_SYSTEMS = {
    harem: true,
    imperial_exam_host: true,
    imperial_sacrifice: true,
    court_meter: true,
    sovereign_shiji: true,
    tyrant_activity: true,
    edict_efficacy_audit: true
  };

  var SECRET_VISIBILITY_RE = /^(secret|private|confidential|hidden|covert|dark|clandestine|inner_only)$/i;
  var PUBLIC_VISIBILITY_RE = /^(public|gazette|realm|proclamation|open|broadcast|dibao)$/i;
  var SECRET_TAG_RE = /密谋|暗线|密事|机密|密奏|密疏|密议|密札|密信|暗桩|私谋|禁中密|暗中克扣|克扣/;
  var PUBLIC_TAG_RE = /邸报|明发|朝廷粗办|公开|诏告|天下皆知|布告天下/;
  var DIRECT_SOURCE_RE = /^(亲历|self|本人|公文|来信|回批|详文|札付|申文|私书|告示)$/;

  var MAX_ANNALS_PER_CHAR = 120;
  var MAX_COURT_RECEIPTS = 120;
  var MAX_CHRONICLE_CAP = 320;

  function _str(v) {
    return v == null ? '' : String(v).trim();
  }

  function _gm(world) {
    return world || (typeof global.GM !== 'undefined' ? global.GM : null);
  }

  function _arr(v) {
    return Array.isArray(v) ? v : [];
  }

  function _normPlace(s) {
    var t = _str(s);
    if (!t) return '';
    return t.replace(/(布政使司|按察使司|宣慰司|都司|承宣布政使司|府|州|县|道|路|镇|卫|所)$/g, '');
  }

  function _placeMatches(a, b) {
    var sa = _str(a);
    var sb = _str(b);
    if (!sa || !sb) return false;
    if (sa === sb) return true;
    var na = _normPlace(sa);
    var nb = _normPlace(sb);
    if (na.length >= 2 && nb.length >= 2 && (na === nb || na.indexOf(nb) >= 0 || nb.indexOf(na) >= 0)) return true;
    if (sa.length >= 2 && sb.length >= 2 && (sa.indexOf(sb) >= 0 || sb.indexOf(sa) >= 0)) return true;
    return false;
  }

  function _resolveSeat(G, actorOrSeat) {
    if (actorOrSeat && typeof actorOrSeat === 'object' && actorOrSeat.tier && actorOrSeat.character) {
      return actorOrSeat;
    }
    if (TM.Seat && typeof TM.Seat.of === 'function') {
      return TM.Seat.of(actorOrSeat || null, G);
    }
    return null;
  }

  function _deriveOfficialSelfPronoun(seat) {
    var title = '';
    if (seat && Array.isArray(seat.offices) && seat.offices.length) {
      title = _str(seat.offices[0].post || seat.offices[0].title || seat.offices[0].dept);
    }
    if (!title && seat && seat.character) {
      title = _str(seat.character.officialTitle || seat.character.title);
    }
    if (/总督|巡抚|经略|督师|尚书|侍郎/.test(title)) return '本部堂';
    if (/都御史|御史|巡按|给事中|按察/.test(title)) return '本院';
    if (/布政/.test(title)) return '本司';
    if (/知府|府尹|太守/.test(title)) return '本府';
    if (/知州|刺史/.test(title)) return '本州';
    if (/知县|县令/.test(title)) return '本县';
    if (/总兵|副总兵|参将|游击|都督|提督|大将军|节度使|将军/.test(title)) return '本镇';
    if (/学士|大学士|宰相|丞相|中书/.test(title)) return '本阁';
    return '本官';
  }

  function _deriveOfficialAddress(seat) {
    var title = '';
    if (seat && Array.isArray(seat.offices) && seat.offices.length) {
      title = _str(seat.offices[0].post || seat.offices[0].title);
    }
    if (!title && seat && seat.character) {
      title = _str(seat.character.officialTitle || seat.character.title);
    }
    if (/知府|府尹|太守/.test(title)) return '府尊';
    if (/知州|刺史/.test(title)) return '州尊';
    if (/知县|县令/.test(title)) return '县尊';
    if (/总督|巡抚|经略|督师/.test(title)) return '抚台';
    if (/总兵|大将军|将军|提督|都督|节度/.test(title)) return '将军';
    if (/大学士|宰相|丞相/.test(title)) return '阁老';
    return '大人';
  }

  function _deriveUnofficialSelfPronoun(seat) {
    var origin = seat && seat.origin;
    var title = _str(seat && seat.character && (seat.character.title || seat.character.officialTitle));
    if (origin && /生员|秀才|监生/.test(_str(origin.tier || origin.label))) return '生员';
    if (origin && /举人|进士/.test(_str(origin.tier || origin.label))) return '晚生';
    if (/乡绅|致仕|宿儒|山长/.test(title)) return '老夫';
    return '某';
  }

  // ── 1. 三档身份词表（元首 / 有官 / 无官）──
  function vocab(seatOrTier, opts) {
    opts = opts || {};
    var seat = null;
    var tier = 'sovereign';
    if (typeof seatOrTier === 'string') {
      tier = seatOrTier === 'official' ? 'official' : (seatOrTier === 'unofficial' ? 'unofficial' : 'sovereign');
    } else if (seatOrTier && typeof seatOrTier === 'object' && seatOrTier.tier) {
      seat = seatOrTier;
      tier = seat.ruler ? 'sovereign' : (seat.tier === 'official' ? 'official' : 'unofficial');
    } else {
      var G = _gm(opts.G || opts.world);
      seat = _resolveSeat(G, opts.actor || null);
      if (seat) tier = seat.ruler ? 'sovereign' : (seat.tier === 'official' ? 'official' : 'unofficial');
    }

    if (tier === 'sovereign') {
      return {
        tier: 'sovereign',
        isSovereign: true,
        selfPronoun: '朕',
        addressToPlayer: '陛下',
        roleLabel: '在位元首',
        actionSectionLabel: '诏令',
        orderLabel: '诏令',
        docLabel: '奏疏',
        replyLabel: '朱批',
        deskLabel: '御案',
        recordLabel: '国史（时政记、实录）',
        recordKind: 'state_annal',
        hallLabel: '朝会',
        innerVoiceHint: '第一人称「朕/我」'
      };
    }

    if (tier === 'official') {
      var selfOff = _deriveOfficialSelfPronoun(seat);
      var addrOff = _deriveOfficialAddress(seat);
      return {
        tier: 'official',
        isSovereign: false,
        selfPronoun: selfOff,
        addressToPlayer: addrOff,
        roleLabel: '在任官员',
        actionSectionLabel: '行文与公事处置',
        orderLabel: '公文（札付/详文/咨文/告示）',
        docLabel: '上下来文',
        replyLabel: '批复',
        deskLabel: '公案',
        recordLabel: '本人年谱',
        recordKind: 'personal_annal',
        hallLabel: '衙署公议',
        innerVoiceHint: '第一人称「' + selfOff + '/我」，须合在任官员身份，禁用帝王口吻'
      };
    }

    var selfUn = _deriveUnofficialSelfPronoun(seat);
    var isGentry = !!(seat && seat.origin && seat.origin.gentry);
    return {
      tier: 'unofficial',
      isSovereign: false,
      selfPronoun: selfUn,
      addressToPlayer: isGentry ? '先生' : '阁下',
      roleLabel: '无官士民',
      actionSectionLabel: '私行与书信往来',
      orderLabel: '呈状与私书',
      docLabel: '来信与告示',
      replyLabel: '回书',
      deskLabel: '书案',
      recordLabel: '本人年谱',
      recordKind: 'personal_annal',
      hallLabel: '乡里聚议',
      innerVoiceHint: '第一人称「' + selfUn + '/我」，以在野士民口吻自叙，禁用帝王官府口吻'
    };
  }

  function checkVocabIsolation(v) {
    if (!v || v.isSovereign) return { ok: true, leaks: [] };
    var leaks = [];
    var keys = Object.keys(v);
    for (var i = 0; i < keys.length; i++) {
      var val = v[keys[i]];
      if (typeof val !== 'string') continue;
      for (var j = 0; j < SOVEREIGN_ONLY_TERMS.length; j++) {
        if (val.indexOf(SOVEREIGN_ONLY_TERMS[j]) >= 0) {
          leaks.push({ field: keys[i], term: SOVEREIGN_ONLY_TERMS[j], value: val });
        }
      }
    }
    return { ok: leaks.length === 0, leaks: leaks };
  }

  function isSovereignMode(world, actorOrSeat) {
    var G = _gm(world);
    var seat = _resolveSeat(G, actorOrSeat || null);
    if (!seat) return true;
    return seat.ruler === true;
  }

  function shouldSkipSovereignOnly(world, systemKey, actorOrSeat) {
    if (isSovereignMode(world, actorOrSeat)) return false;
    if (!systemKey) return true;
    return !!SOVEREIGN_ONLY_SYSTEMS[systemKey];
  }

  // ── 2. 识别在位皇帝 NPC（玩家非元首时优先级最高）──
  function _isAliveChar(c) {
    return !!(c && c.id != null && c.alive !== false && c.dead !== true);
  }

  function findEmperorNpc(world, seatOrActor) {
    var G = _gm(world);
    if (!G || !Array.isArray(G.chars)) return null;
    var seat = _resolveSeat(G, seatOrActor || null);
    var selfId = seat && seat.character ? _str(seat.character.id) : '';
    var targetFacId = seat && seat.faction ? _str(seat.faction.id) : '';
    var targetFacName = seat && seat.faction ? _str(seat.faction.name) : '';

    var facs = _arr(G.facs);
    var preferredFac = null;
    for (var fi = 0; fi < facs.length; fi++) {
      var f = facs[fi];
      if (!f) continue;
      if ((targetFacId && _str(f.id) === targetFacId) || (targetFacName && _str(f.name) === targetFacName)) {
        preferredFac = f;
        break;
      }
    }
    if (!preferredFac) {
      for (var fj = 0; fj < facs.length; fj++) {
        if (facs[fj] && facs[fj].isPlayer) { preferredFac = facs[fj]; break; }
      }
    }

    var leaderId = preferredFac ? _str(preferredFac.leaderId || preferredFac.leaderCharacterId) : '';
    var leaderName = preferredFac ? _str(preferredFac.leader) : '';

    var best = null;
    var bestScore = -1;
    for (var i = 0; i < G.chars.length; i++) {
      var c = G.chars[i];
      if (!_isAliveChar(c)) continue;
      var cid = _str(c.id);
      if (selfId && cid === selfId) continue;
      if (c._deposed || c.deposed) continue;

      var score = 0;
      var cSeat = (TM.Seat && typeof TM.Seat.of === 'function') ? TM.Seat.of(c, G) : null;
      var isRuler = !!(cSeat && cSeat.ruler);
      var sameFac = (targetFacId && _str(c.factionId) === targetFacId) || (targetFacName && _str(c.faction) === targetFacName);
      var matchesLeader = (leaderId && cid === leaderId) || (leaderName && _str(c.name) === leaderName);
      var isEmpRole = c.isEmperor === true || c.role === 'emperor' || c.role === '皇帝' || c.role === 'headOfState' || /皇帝|天子|官家|圣上|可汗|大汗/.test(_str(c.officialTitle || c.title));

      if (matchesLeader && isRuler) score += 200;
      else if (matchesLeader) score += 150;
      if (sameFac && isRuler) score += 120;
      if (sameFac && isEmpRole) score += 90;
      if (isRuler && !sameFac && !preferredFac) score += 60;
      if (score <= 0) continue;

      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }

    if (!best) return null;
    return {
      id: _str(best.id),
      name: _str(best.name),
      title: _str(best.officialTitle || best.title || '皇帝'),
      faction: _str(best.faction || (preferredFac && preferredFac.name)),
      location: _str(best.location || G._capital || '京师'),
      char: best
    };
  }

  // ── 3. 上场两圈名额分配（近圈 50% / 天下圈 50%，皇帝局自然重合，总量不膨胀）──
  function _collectRelationScores(G, selfChar) {
    var relMap = {};
    if (!selfChar) return relMap;
    var selfId = _str(selfChar.id);
    var selfName = _str(selfChar.name);

    // AffinityMap if loaded
    try {
      if (typeof global.AffinityMap !== 'undefined' && global.AffinityMap && typeof global.AffinityMap.getRelations === 'function' && selfName) {
        var afs = _arr(global.AffinityMap.getRelations(selfName));
        for (var i = 0; i < afs.length; i++) {
          var a = afs[i];
          if (a && a.name) relMap[_str(a.name)] = Math.max(relMap[_str(a.name)] || 0, Math.abs(Number(a.value) || 0));
        }
      }
    } catch (_afErr) {
      if (global.console && console.warn) console.warn('[TM.PerspectiveInfer] AffinityMap read skip:', _afErr);
    }

    // ch.relationships
    var rels = _arr(selfChar.relationships);
    for (var j = 0; j < rels.length; j++) {
      var r = rels[j];
      if (!r) continue;
      var k = _str(r.id || r.charId || r.name);
      if (k) relMap[k] = Math.max(relMap[k] || 0, Math.abs(Number(r.strength || r.value || 40) || 40));
      if (r.name) relMap[_str(r.name)] = Math.max(relMap[_str(r.name)] || 0, Math.abs(Number(r.strength || r.value || 40) || 40));
    }

    // GM.rels / GM._npcRelations
    var gmRels = G && G.rels;
    if (Array.isArray(gmRels)) {
      for (var m = 0; m < gmRels.length; m++) {
        var gr = gmRels[m];
        if (!gr) continue;
        var aId = _str(gr.a || gr.from || gr.fromId);
        var bId = _str(gr.b || gr.to || gr.toId);
        if (aId === selfId || aId === selfName) relMap[bId] = Math.max(relMap[bId] || 0, 50);
        else if (bId === selfId || bId === selfName) relMap[aId] = Math.max(relMap[aId] || 0, 50);
      }
    }
    return relMap;
  }

  function _collectSeatPlaces(seat) {
    var places = [];
    var seen = {};
    function add(p) {
      var s = _str(p);
      if (!s || seen[s]) return;
      seen[s] = true;
      places.push(s);
    }
    if (!seat) return places;
    add(seat.location && seat.location.text);
    add(seat.location && seat.location.regionId);
    var chg = seat.charges || {};
    _arr(chg.regions).forEach(function (r) {
      if (typeof r === 'string') add(r);
      else if (r) { add(r.name); add(r.id); }
    });
    _arr(chg.circuits).forEach(function (c) {
      if (typeof c === 'string') add(c);
      else if (c) { add(c.name); add(c.id); }
    });
    _arr(seat.offices).forEach(function (o) {
      if (o && o.local && o.jurisdiction) add(o.jurisdiction);
    });
    return places;
  }

  function _collectEnsouledIds(G) {
    var set = {};
    var raw = G && G.ensouled;
    if (!raw) return set;
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var row = raw[i];
        var id = typeof row === 'string' ? _str(row) : _str(row && (row.id || row.characterId));
        if (id) set[id] = true;
      }
    } else if (typeof raw === 'object') {
      var ks = Object.keys(raw);
      for (var j = 0; j < ks.length; j++) {
        if (raw[ks[j]]) set[_str(ks[j])] = true;
      }
    }
    return set;
  }

  function _packCastEntry(c, circle, score, reasons) {
    return {
      id: _str(c.id),
      name: _str(c.name),
      title: _str(c.officialTitle || c.title || ''),
      faction: _str(c.faction || ''),
      location: _str(c.location || ''),
      circle: circle,
      score: score,
      reasons: reasons
    };
  }

  function selectCast(world, opts) {
    opts = opts || {};
    var G = _gm(world);
    var quota = Math.max(2, Math.min(40, Number(opts.quota) || 12));
    var nearRatio = opts.nearRatio != null ? Math.max(0.1, Math.min(0.9, Number(opts.nearRatio))) : 0.5;
    var seat = _resolveSeat(G, opts.seat || opts.actor || null);
    var chars = _arr(G && G.chars);
    var selfId = seat && seat.character ? _str(seat.character.id) : '';
    var selfName = seat && seat.character ? _str(seat.character.name) : '';
    var selfChar = null;
    for (var sIdx = 0; sIdx < chars.length; sIdx++) {
      if (chars[sIdx] && _str(chars[sIdx].id) === selfId) { selfChar = chars[sIdx]; break; }
    }

    var ensouledMap = _collectEnsouledIds(G);
    var ensouledList = [];

    // Pre-build lookup tables for fast scoring (no O(N^2) TM.Seat.of calls)
    var facLeaderIds = {};
    var facLeaderNames = {};
    _arr(G && G.facs).forEach(function (f) {
      if (!f) return;
      if (f.leaderId != null) facLeaderIds[_str(f.leaderId)] = _str(f.name || f.id);
      if (f.leaderCharacterId != null) facLeaderIds[_str(f.leaderCharacterId)] = _str(f.name || f.id);
      if (f.leader) facLeaderNames[_str(f.leader)] = _str(f.name || f.id);
    });

    var commanderIds = {};
    var commanderNames = {};
    _arr(G && G.armies).forEach(function (a) {
      if (!a) return;
      if (a.commanderId != null) commanderIds[_str(a.commanderId)] = _str(a.name || a.id);
      if (a.commander) commanderNames[_str(a.commander)] = _str(a.name || a.id);
    });

    var superiorKeys = {};
    var subordinateKeys = {};
    var seatDepts = {};
    if (seat) {
      _arr(seat.accountability && seat.accountability.superiors).forEach(function (s) {
        if (!s) return;
        if (s.id) superiorKeys[_str(s.id)] = true;
        if (s.name) superiorKeys[_str(s.name)] = true;
      });
      _arr(seat.charges && seat.charges.subordinates).forEach(function (s) {
        if (!s) return;
        if (s.id) subordinateKeys[_str(s.id)] = true;
        if (s.name) subordinateKeys[_str(s.name)] = true;
      });
      _arr(seat.offices).forEach(function (o) {
        if (o && o.dept) seatDepts[_str(o.dept)] = true;
      });
    }

    var seatPlaces = _collectSeatPlaces(seat);
    var selfFamily = _str(seat && seat.family && seat.family.name);
    var selfParty = _str(selfChar && selfChar.party);
    var relScores = _collectRelationScores(G, selfChar);
    var isRuler = !seat || seat.ruler === true;
    var emperorNpc = isRuler ? null : findEmperorNpc(G, seat);
    var emperorId = emperorNpc ? emperorNpc.id : '';

    var nearCandidates = [];
    var realmCandidates = [];

    for (var i = 0; i < chars.length; i++) {
      var c = chars[i];
      if (!_isAliveChar(c)) continue;
      var cid = _str(c.id);
      var cname = _str(c.name);
      if (selfId && cid === selfId) continue;

      if (ensouledMap[cid]) {
        ensouledList.push(_packCastEntry(c, 'ensouled', 999, ['赋予人格（免排常额）']));
      }

      var cTitle = _str(c.officialTitle || c.title);
      var cLoc = _str(c.location);
      var cFac = _str(c.faction);
      var cParty = _str(c.party);
      var cFam = _str(typeof c.family === 'object' && c.family ? c.family.name : c.family);
      var cDept = _str(c.dept || c.department);

      // Near-circle score
      var nScore = 0;
      var nReasons = [];
      if (superiorKeys[cid] || superiorKeys[cname]) { nScore += 110; nReasons.push('直属上官'); }
      if (subordinateKeys[cid] || subordinateKeys[cname]) { nScore += 100; nReasons.push('直属属官'); }
      if (seatPlaces.length && cLoc) {
        for (var pi = 0; pi < seatPlaces.length; pi++) {
          if (_placeMatches(cLoc, seatPlaces[pi])) {
            nScore += 75;
            nReasons.push('同辖区/同地（' + cLoc + '）');
            break;
          }
        }
      }
      if (selfFamily && cFam && selfFamily === cFam) { nScore += 65; nReasons.push('同族家人'); }
      if (selfChar && (c.father === selfName || c.mother === selfName || selfChar.father === cname || selfChar.mother === cname || selfChar.spouse === cname || c.spouse === selfName)) {
        nScore += 75;
        nReasons.push('至亲眷属');
      }
      if (cDept && seatDepts[cDept]) { nScore += 55; nReasons.push('同署同僚'); }
      var relVal = relScores[cid] || relScores[cname] || 0;
      if (relVal > 0) { nScore += Math.min(60, 25 + Math.round(relVal / 2)); nReasons.push('私人交游'); }
      if (selfParty && cParty && selfParty === cParty) { nScore += 25; nReasons.push('同党'); }
      if (seat && seat.faction && seat.faction.name && cFac === seat.faction.name && nScore > 0) {
        nScore += 10;
      }

      // Realm-circle score
      var rScore = 0;
      var rReasons = [];
      if (emperorId && cid === emperorId) {
        rScore += 1000;
        rReasons.push('在位元首（朝廷粗办最高优先）');
      }
      if (facLeaderIds[cid] || facLeaderNames[cname]) {
        rScore += 130;
        rReasons.push('势力首领（' + (facLeaderIds[cid] || facLeaderNames[cname]) + '）');
      }
      if (/内阁|大学士|首辅|宰相|丞相|尚书|都御史|司礼监|枢密|太尉|节度使|总督|巡抚|经略/.test(cTitle)) {
        rScore += 85;
        rReasons.push('朝廷要员/封疆大吏');
      }
      if (commanderIds[cid] || commanderNames[cname]) {
        rScore += 75;
        rReasons.push('主将统兵');
      }
      if (cParty && /党魁|首领|领袖|魁首/.test(_str(c.partyRank))) {
        rScore += 70;
        rReasons.push('党魁');
      }
      if (Number(c.ambition || 0) >= 75 || Number(c.mingwang || 0) >= 75) {
        rScore += 20;
        rReasons.push('时局要人');
      }
      if (c.isEmperor || c.role === 'emperor' || c.role === '皇帝' || c.role === 'headOfState') {
        rScore += 140;
        if (rReasons.indexOf('在位元首（朝廷粗办最高优先）') < 0) rReasons.push('君主');
      }

      if (nScore > 0) {
        nearCandidates.push({ c: c, id: cid, score: nScore, reasons: nReasons });
      }
      if (rScore > 0) {
        realmCandidates.push({ c: c, id: cid, score: rScore, reasons: rReasons });
      }
    }

    function _cmp(a, b) {
      return (b.score - a.score) || a.id.localeCompare(b.id);
    }
    nearCandidates.sort(_cmp);
    realmCandidates.sort(_cmp);

    // 皇帝局：两圈自然重合，保持总量 = quota（绝不缩薄亦不膨胀）
    if (isRuler) {
      var mergedMap = {};
      var mergedList = [];
      function _mergeFrom(list) {
        for (var k = 0; k < list.length; k++) {
          var row = list[k];
          if (!mergedMap[row.id]) {
            mergedMap[row.id] = { c: row.c, id: row.id, score: row.score, reasons: row.reasons.slice() };
            mergedList.push(mergedMap[row.id]);
          } else {
            mergedMap[row.id].score += row.score;
            for (var r = 0; r < row.reasons.length; r++) {
              if (mergedMap[row.id].reasons.indexOf(row.reasons[r]) < 0) {
                mergedMap[row.id].reasons.push(row.reasons[r]);
              }
            }
          }
        }
      }
      _mergeFrom(realmCandidates);
      _mergeFrom(nearCandidates);
      mergedList.sort(_cmp);
      var picked = mergedList.slice(0, quota).map(function (row) {
        return _packCastEntry(row.c, 'merged', row.score, row.reasons);
      });
      return {
        seat: seat,
        mode: 'sovereign',
        merged: true,
        quota: quota,
        nearRatio: 1,
        nearQuota: quota,
        realmQuota: 0,
        near: picked,
        realm: picked,
        ensouled: ensouledList,
        combined: picked,
        emperorNpc: null
      };
    }

    // 非皇帝局：近圈 50% / 天下圈 50%，严格去重、总量封顶 quota
    var nearQuota = Math.max(1, Math.min(quota - 1, Math.round(quota * nearRatio)));
    var realmQuota = Math.max(1, quota - nearQuota);

    var pickedIds = {};
    var nearPicked = [];
    var realmPicked = [];

    // 1) 在位皇帝 NPC 必居天下圈首位
    if (emperorId) {
      for (var ei = 0; ei < realmCandidates.length; ei++) {
        if (realmCandidates[ei].id === emperorId) {
          var empRow = realmCandidates[ei];
          realmPicked.push(_packCastEntry(empRow.c, 'realm', empRow.score, empRow.reasons));
          pickedIds[empRow.id] = true;
          break;
        }
      }
    }

    // 2) 填满近圈配额（不抢已占位皇帝）
    for (var ni = 0; ni < nearCandidates.length && nearPicked.length < nearQuota; ni++) {
      var nr = nearCandidates[ni];
      if (pickedIds[nr.id]) continue;
      nearPicked.push(_packCastEntry(nr.c, 'near', nr.score, nr.reasons));
      pickedIds[nr.id] = true;
    }

    // 3) 填满天下圈配额
    for (var ri = 0; ri < realmCandidates.length && realmPicked.length < realmQuota; ri++) {
      var rr = realmCandidates[ri];
      if (pickedIds[rr.id]) continue;
      realmPicked.push(_packCastEntry(rr.c, 'realm', rr.score, rr.reasons));
      pickedIds[rr.id] = true;
    }

    // 4) 若一圈不足半数，余名额可顺延补另一圈，总和永不超 quota
    for (var ni2 = 0; ni2 < nearCandidates.length && (nearPicked.length + realmPicked.length) < quota; ni2++) {
      var nr2 = nearCandidates[ni2];
      if (pickedIds[nr2.id]) continue;
      nearPicked.push(_packCastEntry(nr2.c, 'near', nr2.score, nr2.reasons));
      pickedIds[nr2.id] = true;
    }
    for (var ri2 = 0; ri2 < realmCandidates.length && (nearPicked.length + realmPicked.length) < quota; ri2++) {
      var rr2 = realmCandidates[ri2];
      if (pickedIds[rr2.id]) continue;
      realmPicked.push(_packCastEntry(rr2.c, 'realm', rr2.score, rr2.reasons));
      pickedIds[rr2.id] = true;
    }

    return {
      seat: seat,
      mode: seat.tier,
      merged: false,
      quota: quota,
      nearRatio: nearRatio,
      nearQuota: nearQuota,
      realmQuota: realmQuota,
      near: nearPicked,
      realm: realmPicked,
      ensouled: ensouledList,
      combined: nearPicked.concat(realmPicked),
      emperorNpc: emperorNpc ? {
        id: emperorNpc.id,
        name: emperorNpc.name,
        title: emperorNpc.title,
        faction: emperorNpc.faction,
        location: emperorNpc.location
      } : null
    };
  }

  // ── 4. 限知过滤（世界层 → 视角层）──
  function _strList(v) {
    if (!v) return [];
    if (Array.isArray(v)) {
      return v.map(function (x) {
        if (typeof x === 'string') return _str(x);
        if (x && typeof x === 'object') return _str(x.id || x.name || x.character || x.npc);
        return '';
      }).filter(Boolean);
    }
    if (typeof v === 'string') return [_str(v)];
    if (typeof v === 'object') {
      var out = [];
      if (v.id) out.push(_str(v.id));
      if (v.name) out.push(_str(v.name));
      return out;
    }
    return [];
  }

  function _matchesSelf(list, selfId, selfName) {
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      if ((selfId && s === selfId) || (selfName && s === selfName)) return true;
    }
    return false;
  }

  function _extractParticipants(item) {
    if (!item || typeof item !== 'object') return [];
    var out = [];
    var fields = ['actor', 'actorId', 'npc', 'name', 'character', 'who', 'from', 'to', 'recipient', 'target', 'assignee', 'ownerId'];
    for (var i = 0; i < fields.length; i++) {
      var v = item[fields[i]];
      if (v) out = out.concat(_strList(v));
    }
    var arrFields = ['actors', 'participants', 'targets', 'recipients', 'involved', 'knownBy'];
    for (var j = 0; j < arrFields.length; j++) {
      if (item[arrFields[j]]) out = out.concat(_strList(item[arrFields[j]]));
    }
    return out;
  }

  function _extractItemPlaces(item) {
    if (!item || typeof item !== 'object') return [];
    var out = [];
    var fields = ['region', 'location', 'place', 'province', 'regionName', 'regionId', 'toLocation', 'fromLocation'];
    for (var i = 0; i < fields.length; i++) {
      var v = _str(item[fields[i]]);
      if (v) out.push(v);
    }
    return out;
  }

  function isKnownToSeat(world, seatOrActor, item, opts) {
    opts = opts || {};
    var G = _gm(world);
    var seat = _resolveSeat(G, seatOrActor || null);
    if (!seat || seat.ruler === true) {
      return { known: true, channel: 'sovereign', reason: '在位元首视角' };
    }
    if (item == null) {
      return { known: false, channel: 'blocked_empty', reason: '空条目' };
    }

    var obj = typeof item === 'string' ? { text: item } : item;
    var selfId = _str(seat.character && seat.character.id);
    var selfName = _str(seat.character && seat.character.name);
    var vis = _str(obj.visibility || obj.scope);
    var src = _str(obj.source || obj.channel);
    var typeStr = _str(obj.type || obj.kind || obj.category);
    var titleStr = _str(obj.title || obj.headline || obj.gazette_headline || obj.topic);
    var textStr = _str(obj.text || obj.description || obj.desc || obj.summary || obj.decision || obj.content || obj.feedback);
    var tags = _arr(obj.tags).map(_str);
    var tagJoined = tags.join(' ');
    var knownBy = _strList(obj.knownBy);
    var participants = _extractParticipants(obj);

    var isPublic = (
      obj.public === true ||
      obj.isPublic === true ||
      PUBLIC_VISIBILITY_RE.test(vis) ||
      PUBLIC_TAG_RE.test(src) ||
      PUBLIC_TAG_RE.test(typeStr) ||
      PUBLIC_TAG_RE.test(tagJoined)
    );

    var directActors = []
      .concat(_strList(obj.actor), _strList(obj.actorId), _strList(obj.ownerId), _strList(obj.from), _strList(obj.to), _strList(obj.recipient), _strList(obj.assignee), _strList(obj.participants));
    var directActorSelf = _matchesSelf(directActors, selfId, selfName) || _str(obj.reply_to_player || obj.replyToPlayer).length > 0;

    var explicitSecret = (
      obj.secret === true ||
      obj.isSecret === true ||
      obj.hidden === true ||
      obj.confidential === true ||
      SECRET_VISIBILITY_RE.test(vis) ||
      SECRET_TAG_RE.test(typeStr) ||
      SECRET_TAG_RE.test(tagJoined) ||
      (!isPublic && !directActorSelf && SECRET_TAG_RE.test(titleStr))
    );

    // 1. 暗事/密谋优先闸：即便发生在本辖区（如属县暗中克扣），非共知者一律不得知情
    if (explicitSecret) {
      var hasSecretAccess = false;
      if (knownBy.length > 0) {
        hasSecretAccess = _matchesSelf(knownBy, selfId, selfName);
      } else {
        hasSecretAccess = directActorSelf;
      }
      if (hasSecretAccess) {
        return { known: true, channel: 'personal_secret', reason: '本人参与或共知之密事' };
      }
      return { known: false, channel: 'blocked_secret', reason: '未传到的暗事/密谋' };
    }

    // 2. 公开邸报 / 明发朝廷消息
    if (isPublic) {
      return { known: true, channel: 'gazette', reason: '经邸报/朝廷明发传到' };
    }

    // 3. 明确指明 knownBy 的非密条目
    if (knownBy.length > 0) {
      if (_matchesSelf(knownBy, selfId, selfName)) {
        return { known: true, channel: 'direct', reason: '在知情者名单中' };
      }
      return { known: false, channel: 'blocked_restricted', reason: '非本人所知范围' };
    }

    // 4. 本人直接参与或直达案头（亲历/来信/回批/直达公文）
    if (directActorSelf) {
      return { known: true, channel: 'direct', reason: '本人亲历或直达案头' };
    }

    // 5. 辖区与当前所在地判定
    var seatPlaces = _collectSeatPlaces(seat);
    var itemPlaces = _extractItemPlaces(obj);
    if (itemPlaces.length > 0) {
      var localMatch = false;
      for (var i = 0; i < itemPlaces.length; i++) {
        for (var j = 0; j < seatPlaces.length; j++) {
          if (_placeMatches(itemPlaces[i], seatPlaces[j])) {
            localMatch = true;
            break;
          }
        }
        if (localMatch) break;
      }
      if (localMatch) {
        return { known: true, channel: 'jurisdiction', reason: '本辖区/所在地见闻' };
      }
      return { known: false, channel: 'blocked_distant', reason: '他处未传到之事（' + itemPlaces[0] + '）' };
    }

    // 6. 明确标为本人亲历/公文/来信且无他地或他方收件人冲突
    if (DIRECT_SOURCE_RE.test(src)) {
      var recipientList = _strList(obj.to).concat(_strList(obj.recipient));
      if (recipientList.length === 0 || _matchesSelf(recipientList, selfId, selfName)) {
        return { known: true, channel: 'direct', reason: '案头来文/亲历记述' };
      }
      return { known: false, channel: 'blocked_other_recipient', reason: '他人往来文书' };
    }

    // 7. 文本中直接点名本辖区地名（仅限无明确他地字段时）
    var combinedText = titleStr + ' ' + textStr;
    for (var sp = 0; sp < seatPlaces.length; sp++) {
      var normSp = _normPlace(seatPlaces[sp]);
      if (normSp.length >= 2 && combinedText.indexOf(normSp) >= 0) {
        return { known: true, channel: 'jurisdiction', reason: '涉及本辖区/所在地（' + seatPlaces[sp] + '）' };
      }
    }

    // 8. 近圈人物的非密动向（无明确他地冲突）
    var nearIds = opts.nearIds || {};
    var nearNames = opts.nearNames || {};
    for (var p = 0; p < participants.length; p++) {
      if (nearIds[participants[p]] || nearNames[participants[p]]) {
        return { known: true, channel: 'near_circle', reason: '近圈相关见闻' };
      }
    }

    return { known: false, channel: 'blocked_out_of_scope', reason: '超出视角人物当前所知范围' };
  }

  function _buildNearLookups(cast) {
    var nearIds = {};
    var nearNames = {};
    var list = _arr(cast && cast.near);
    for (var i = 0; i < list.length; i++) {
      if (list[i].id) nearIds[list[i].id] = true;
      if (list[i].name) nearNames[list[i].name] = true;
    }
    return { nearIds: nearIds, nearNames: nearNames };
  }

  function filterWorldFactsForSeat(world, facts, opts) {
    opts = opts || {};
    var G = _gm(world);
    var seat = _resolveSeat(G, opts.seat || opts.actor || null);
    if (!facts || typeof facts !== 'object') {
      return { filtered: facts, keptCount: 0, blockedCount: 0, blockedReasons: [] };
    }
    if (!seat || seat.ruler === true) {
      return { filtered: facts, keptCount: 0, blockedCount: 0, blockedReasons: [] };
    }
    var cast = opts.cast || selectCast(G, { seat: seat });
    var nearLookups = _buildNearLookups(cast);
    var out = {};
    var keys = Object.keys(facts);
    var keptCount = 0;
    var blockedCount = 0;
    var blockedReasons = [];
    var arrayBuckets = {
      events: true,
      npc_actions: true,
      faction_events: true,
      province_changes: true,
      army_changes: true,
      edict_feedback: true,
      char_updates: true,
      personnel_changes: true,
      office_changes: true,
      office_assignments: true,
      faction_changes: true,
      court_coarse_decisions: true,
      gazette_items: true
    };

    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var val = facts[k];
      if (arrayBuckets[k] && Array.isArray(val)) {
        var kept = [];
        for (var j = 0; j < val.length; j++) {
          var item = val[j];
          var probe = item;
          if (k === 'gazette_items' && item && typeof item === 'object' && item.public == null && item.visibility == null) {
            probe = Object.assign({ public: true, source: '邸报' }, item);
          }
          var check = isKnownToSeat(G, seat, probe, nearLookups);
          if (check.known) {
            kept.push(item);
            keptCount++;
          } else {
            blockedCount++;
            blockedReasons.push({ bucket: k, title: _str(item && (item.title || item.name || item.topic || item.text)).slice(0, 40), reason: check.reason });
          }
        }
        out[k] = kept;
      } else {
        out[k] = val;
      }
    }

    return {
      filtered: out,
      keptCount: keptCount,
      blockedCount: blockedCount,
      blockedReasons: blockedReasons
    };
  }

  // ── 5. 世界层与视角层提示词块（皇帝局返回空串，零退化）──
  function promptActionFraming(world, opts) {
    opts = opts || {};
    var G = _gm(world);
    var seat = _resolveSeat(G, opts.seat || opts.actor || null);
    if (!seat || seat.ruler === true) {
      return null;
    }
    var v = vocab(seat);
    var actorName = _str(seat.character && seat.character.name) || '视角人物';
    var actorTitle = (seat.offices && seat.offices[0] && (seat.offices[0].title || seat.offices[0].post)) || _str(seat.character && (seat.character.officialTitle || seat.character.title)) || v.roleLabel;
    var emp = findEmperorNpc(G, seat);
    var empText = emp ? (emp.name + '（' + emp.title + '）') : '在位元首';

    return {
      vocab: v,
      basisA: '  A. 视角人物公私行文：下方【' + v.actionSectionLabel + '】段是 ' + actorName + '（' + actorTitle + '）本段所发' + v.orderLabel + '，须按其席位职权与路程判其所及；绝不视作朝廷中枢发令\n',
      basisB: '  B. 视角人物私人行止：下方【主角行止】段是 ' + actorName + ' 的个人举止（公务巡视/拜访/私书/读卷等），影响近圈人物关系与本地见闻\n',
      basisC: '  C. 案头往来与回应：下方【' + v.docLabel + '】【交涉/问对记录】体现 ' + actorName + ' 对上官、属官、同僚或乡邻诉求的态度；朝廷大政由 AI 扮演的 ' + empText + ' 与中枢照常粗办\n',
      innerVoiceLine: '  player_inner写视角人物（' + actorName + '）内心独白——以' + v.innerVoiceHint + '，体现：\n',
      xingluLine: '\n  视角人物的【行止】是 ' + actorName + '（' + actorTitle + '）的个人举动（与' + v.orderLabel + '互补），AI 根据其所在与席位判断哪些近圈人物会知情。',
      nonDecisionNote: '  · 视角人物："' + actorName + '"（' + v.roleLabel + '）——仅本人行文与私行归玩家决定；朝廷大政与他方决策由 AI 扮演的 ' + empText + ' 及各 NPC 自主推进\n'
    };
  }

  function buildPromptBlock(world, opts) {
    opts = opts || {};
    var G = _gm(world);
    var seat = _resolveSeat(G, opts.seat || opts.actor || null);
    var v = vocab(seat);
    var cast = selectCast(G, { seat: seat, quota: opts.quota || 12, nearRatio: opts.nearRatio });

    if (!seat || seat.ruler === true) {
      return {
        mode: 'sovereign',
        isSovereign: true,
        seat: seat,
        vocab: v,
        cast: cast,
        emperorNpc: null,
        tpBlock: '',
        sysBlock: '',
        sc1dBlock: '',
        sc1qAdoptField: 'adopted_by_emperor',
        skipSovereignOnly: false
      };
    }

    var actorName = _str(seat.character && seat.character.name) || '视角人物';
    var officeNames = _arr(seat.offices).map(function (o) {
      return [o.dept, o.title || o.post].filter(Boolean).join('·');
    }).filter(Boolean);
    var regionNames = _arr(seat.charges && seat.charges.regions).map(function (r) {
      return typeof r === 'string' ? r : _str(r && r.name);
    }).filter(Boolean);
    var constraintLabels = _arr(seat.constraints).map(function (c) {
      return c.label + (c.detail ? '（' + c.detail + '）' : '');
    }).filter(Boolean);

    var emp = cast.emperorNpc;
    var empLine = emp
      ? ('在位元首 ' + emp.name + '（' + emp.title + '，所在：' + (emp.location || '京师') + '）此刻由 AI 扮演，是世界层最高优先级演员。')
      : '本势力在位元首此刻由 AI 扮演，是世界层最高优先级演员。';

    var nearLine = cast.near.length
      ? cast.near.map(function (x) { return x.name + (x.title ? '(' + x.title + ')' : '') + '[' + x.reasons.slice(0, 2).join('/') + ']'; }).join('、')
      : '（暂无在册近圈人物）';
    var realmLine = cast.realm.length
      ? cast.realm.map(function (x) { return x.name + (x.title ? '(' + x.title + ')' : '') + '[' + x.reasons.slice(0, 2).join('/') + ']'; }).join('、')
      : '（暂无在册天下圈人物）';

    var sysLines = [
      '',
      '【推演按视角·世界层与视角层两分（非元首席位）】',
      '  · 当前视角人物：' + actorName + '｜档位：' + v.roleLabel + '（' + v.tier + '）｜自称：' + v.selfPronoun + '｜所在：' + (_str(seat.location && seat.location.text) || '未详'),
      '  · 实任官职：' + (officeNames.length ? officeNames.join('、') : '无在任实职') + '｜所掌辖区：' + (regionNames.length ? regionNames.join('、') : '无辖地'),
      constraintLabels.length ? ('  · 当前羁束：' + constraintLabels.join('、') + '（受限渠道不得越位生效）') : '',
      '  · 身份词表约束：面向视角人物只用「' + v.selfPronoun + '」「' + v.addressToPlayer + '」「' + v.orderLabel + '」「' + v.docLabel + '」「' + v.deskLabel + '」「' + v.recordLabel + '」，严禁把视角人物当作在位君主或错套帝王专称。',
      '  · 【世界层（身份中立）】天下实变、财政、军政、人事、灾伤按实际事发地与当事人照现有写口落账，不另设第二套通道。',
      '  · 【皇帝由 AI 扮 · 朝廷粗办】' + empLine + '玩家离朝廷远时，朝廷粗办：同一次推演内以元首与中枢身份处置到京题奏（含视角人物所上详文/呈请），常规事务照例批复、要事按性情裁断，明发回批与邸报；宫闱、科举钦定、皇家祭祀等仅元首系统不开玩家专场。',
      '  · 【上场两圈（名额各半，总量不膨胀，上限 ' + cast.quota + ' 人）】',
      '    - 近圈（' + cast.near.length + '/' + cast.nearQuota + '）：' + nearLine,
      '    - 天下圈（' + cast.realm.length + '/' + cast.realmQuota + '）：' + realmLine,
      '  · 【视角层（限知与年谱）】非元首局成史写「本人年谱」而非国史；年谱只记传到 ' + actorName + ' 处与他亲历之事，未传到的他地密谋、暗中克扣、禁中私议必须标 visibility:"secret" 或标注实际事发地，严禁漏入 personal_annal。天下的公开发布经 gazette_items（邸报）传到。',
      '  · 【可选结构化输出字段】',
      '    - court_coarse_decisions:[{"actor":"在位元首名","topic":"议题","decision":"朝廷粗办批复/裁断","target":"受文对象或地区","reply_to_player":"若涉及视角人物请示则写回批","gazette_headline":"邸报标题","public":true}]',
      '    - gazette_items:[{"title":"邸报题","text":"明发正文","source":"邸报","importance":"急|议|闻","region":"可选"}]',
      '    - personal_annal:{"title":"本段年谱题","summary":"视角人物本段所知所历摘要","entries":[{"title":"条目题","text":"只写其亲历、案头来文、本辖区见闻或已传到邸报之事","source":"亲历|公文|来信|地方传闻|邸报","visibility":"local|personal|public"}]}'
    ].filter(Boolean);

    var tpLines = [
      '【视角模式：' + v.roleLabel + ' · ' + actorName + '】',
      '  ※ 世界层如实推演天下与' + (emp ? emp.name : '朝廷') + '粗办；视角层严格遵守限知律，' + v.recordLabel + '仅录传到 ' + actorName + ' 处之事。',
      '  ※ 请以「' + v.selfPronoun + '」口吻写 player_inner，不得以在位君主口吻代写。',
      ''
    ];

    var sc1dLines = [
      '【非元首成史契约：写「' + actorName + '」本人年谱（非国史）】',
      '  ※ 上方账本已按视角限知过滤，只含 ' + actorName + ' 亲历、本辖区见闻、直达公文来信与已传到之邸报。',
      '  ※ shizhengji / shilu_text 改以「' + actorName + '（' + (officeNames[0] || v.roleLabel) + '）」年谱纪事笔法成文，严禁补写其不可能知晓的远方暗事、朝廷密议或属下隐秘克扣。',
      '  ※ 如需单列结构化年谱，可附可选字段 personal_annal:{"title":"","summary":"","entries":[{"title":"","text":"","source":"亲历|公文|来信|邸报"}]}。',
      ''
    ];

    return {
      mode: seat.tier,
      isSovereign: false,
      seat: seat,
      vocab: v,
      cast: cast,
      emperorNpc: emp,
      tpBlock: tpLines.join('\n'),
      sysBlock: sysLines.join('\n'),
      sc1dBlock: sc1dLines.join('\n'),
      sc1qAdoptField: 'adopted_by_actor',
      skipSovereignOnly: true
    };
  }

  // ── 6. 朝廷粗办回执、邸报与本人年谱落账（含确定性限知过滤）──
  function _appendChronicleEntry(G, entry) {
    if (!G || !entry || !entry.text) return false;
    var list = Array.isArray(G._chronicle) ? G._chronicle : null;
    if (list) {
      for (var i = list.length - 1; i >= Math.max(0, list.length - 30); i--) {
        var prev = list[i];
        if (prev && prev.turn === entry.turn && _str(prev.text) === _str(entry.text)) {
          return false;
        }
      }
    }
    if (TM.Chronicle && typeof TM.Chronicle.record === 'function') {
      TM.Chronicle.record(entry);
      return true;
    }
    if (!Array.isArray(G._chronicle)) G._chronicle = []; // arch-ok TM.PerspectiveInfer initializes chronicle fallback for gazette dispatch
    G._chronicle.push(entry); // arch-ok TM.PerspectiveInfer publishes public court gazette to chronicle
    if (G._chronicle.length > MAX_CHRONICLE_CAP) {
      G._chronicle.splice(0, G._chronicle.length - MAX_CHRONICLE_CAP); // arch-ok TM.PerspectiveInfer bounds chronicle length
    }
    return true;
  }

  function _collectCourtDecisions(parsed, emperorNpc) {
    var out = [];
    var seen = {};
    function pushRow(raw) {
      if (!raw || typeof raw !== 'object') return;
      var topic = _str(raw.topic || raw.title || raw.gazette_headline || raw.headline);
      var decision = _str(raw.decision || raw.result || raw.text || raw.action || raw.summary);
      if (!topic && !decision) return;
      var key = topic + '|' + decision;
      if (seen[key]) return;
      seen[key] = true;
      out.push({
        actor: _str(raw.actor || raw.emperor || (emperorNpc && emperorNpc.name) || '朝廷'),
        topic: topic || decision.slice(0, 18),
        decision: decision || topic,
        target: _str(raw.target || raw.to || raw.recipient || ''),
        replyToPlayer: _str(raw.reply_to_player || raw.replyToPlayer || ''),
        gazetteHeadline: _str(raw.gazette_headline || raw.headline || topic || '朝廷政令'),
        public: raw.public !== false && raw.isPublic !== false && !SECRET_VISIBILITY_RE.test(_str(raw.visibility)),
        region: _str(raw.region || ''),
        importance: _str(raw.importance || '议')
      });
    }

    var buckets = ['court_coarse_decisions', 'court_decisions', 'emperor_decisions'];
    for (var i = 0; i < buckets.length; i++) {
      _arr(parsed && parsed[buckets[i]]).forEach(pushRow);
    }

    // Also inspect npc_actions performed by emperorNpc if not explicitly listed
    if (emperorNpc && Array.isArray(parsed && parsed.npc_actions)) {
      var empName = emperorNpc.name;
      var empId = emperorNpc.id;
      parsed.npc_actions.forEach(function (a) {
        if (!a || typeof a !== 'object') return;
        var aName = _str(a.npc || a.actor || a.name);
        var aId = _str(a.actorId || a.charId);
        if ((empName && aName === empName) || (empId && aId === empId)) {
          if (a.secret === true || SECRET_VISIBILITY_RE.test(_str(a.visibility))) return;
          pushRow({
            actor: empName,
            topic: _str(a.topic || a.title || a.type || '中枢处置'),
            decision: _str(a.action || a.detail || a.result || a.text || a.summary),
            target: _str(a.target || ''),
            reply_to_player: _str(a.reply_to_player || ''),
            gazette_headline: _str(a.gazette_headline || a.title || (empName + '批示政事')),
            public: a.public !== false
          });
        }
      });
    }
    return out;
  }

  function applyPerspectiveOutcome(world, parsed, opts) {
    opts = opts || {};
    var G = _gm(world);
    if (!G) return { applied: false, reason: 'no_world' };
    var seat = _resolveSeat(G, opts.seat || opts.actor || null);
    if (!seat || seat.ruler === true) {
      return { applied: false, mode: 'sovereign', reason: 'sovereign_uses_state_annals' };
    }

    var p = (parsed && typeof parsed === 'object') ? parsed : {};
    var sc1d = (opts.sc1d && typeof opts.sc1d === 'object') ? opts.sc1d : null;
    var aiResult = (opts.aiResult && typeof opts.aiResult === 'object') ? opts.aiResult : null;
    var charId = _str(seat.character && seat.character.id);
    var charName = _str(seat.character && seat.character.name);
    if (!charId) return { applied: false, reason: 'missing_actor_id' };

    var cast = opts.cast || selectCast(G, { seat: seat });
    var nearLookups = _buildNearLookups(cast);
    var emp = cast.emperorNpc;
    var turn = opts.turn != null ? Number(opts.turn) : Number(G.turn || 1);
    var day = opts.day != null ? Number(opts.day) : (TM.SimTime && typeof TM.SimTime.now === 'function' ? TM.SimTime.now(G) : Number((G.clock && G.clock.day) || 0));
    var seq = opts.inferenceSeq != null ? Number(opts.inferenceSeq) : Number((G.clock && G.clock.inferenceSeq) || turn);
    var dateText = _str(opts.dateText || G._gameDate || (typeof global.getTSText === 'function' ? global.getTSText(turn) : '')) || ('第' + turn + '期');

    // Step 1: 朝廷粗办回执与邸报落地
    var courtDecisions = _collectCourtDecisions(p, emp);
    if (!Array.isArray(G._courtCoarseReceipts)) G._courtCoarseReceipts = []; // arch-ok TM.PerspectiveInfer initializes court coarse receipts ledger
    var receiptsAdded = [];
    var gazettesAdded = [];
    var repliesForActor = [];

    for (var ci = 0; ci < courtDecisions.length; ci++) {
      var cd = courtDecisions[ci];
      var recId = 'cc_' + turn + '_' + seq + '_' + ci + '_' + cd.topic.slice(0, 12);
      var exists = G._courtCoarseReceipts.some(function (r) {
        return r && r.turn === turn && r.inferenceSeq === seq && r.topic === cd.topic && r.decision === cd.decision;
      });
      var receipt = {
        id: recId,
        turn: turn,
        day: day,
        date: dateText,
        inferenceSeq: seq,
        emperorId: emp ? emp.id : '',
        emperorName: cd.actor,
        topic: cd.topic,
        decision: cd.decision,
        target: cd.target,
        replyToPlayer: cd.replyToPlayer,
        gazetteHeadline: cd.gazetteHeadline,
        public: cd.public,
        source: 'court_coarse'
      };
      if (!exists) {
        G._courtCoarseReceipts.push(receipt); // arch-ok TM.PerspectiveInfer records AI emperor court coarse receipt
        receiptsAdded.push(receipt);
      }

      var aimedAtActor = (cd.replyToPlayer.length > 0) ||
        (charName && (cd.target.indexOf(charName) >= 0 || cd.decision.indexOf(charName) >= 0)) ||
        _collectSeatPlaces(seat).some(function (pl) { return _placeMatches(cd.target, pl); });
      if (aimedAtActor) {
        repliesForActor.push({
          from: cd.actor,
          topic: cd.topic,
          text: cd.replyToPlayer || cd.decision
        });
      }

      if (cd.public) {
        var gTags = ['邸报', '朝廷粗办'];
        if (cd.importance === '急') gTags.push('重要');
        var gText = '【' + cd.gazetteHeadline + '】' + cd.actor + '裁处「' + cd.topic + '」：' + cd.decision;
        if (_appendChronicleEntry(G, {
          turn: turn,
          day: day,
          date: dateText,
          type: '邸报',
          text: gText,
          tags: gTags,
          _perspectiveSource: 'court_coarse',
          _emperorId: emp ? emp.id : ''
        })) {
          gazettesAdded.push({ title: cd.gazetteHeadline, text: cd.decision, source: '邸报' });
        }
      }
    }
    if (G._courtCoarseReceipts.length > MAX_COURT_RECEIPTS) {
      G._courtCoarseReceipts.splice(0, G._courtCoarseReceipts.length - MAX_COURT_RECEIPTS); // arch-ok TM.PerspectiveInfer bounds court coarse receipts
    }

    // Explicit gazette_items / dibao
    var rawGazettes = _arr(p.gazette_items).concat(_arr(p.dibao), _arr(sc1d && sc1d.gazette_items));
    for (var gi = 0; gi < rawGazettes.length; gi++) {
      var gz = rawGazettes[gi];
      if (!gz) continue;
      var gzTitle = _str(typeof gz === 'string' ? '' : (gz.title || gz.headline)) || '朝廷邸报';
      var gzBody = _str(typeof gz === 'string' ? gz : (gz.text || gz.content || gz.summary));
      if (!gzBody) continue;
      if (typeof gz === 'object' && (gz.secret === true || SECRET_VISIBILITY_RE.test(_str(gz.visibility)))) continue;
      var gzTags = ['邸报'];
      if (typeof gz === 'object' && _str(gz.importance) === '急') gzTags.push('重要');
      if (typeof gz === 'object' && Array.isArray(gz.tags)) {
        gz.tags.forEach(function (t) { var ts = _str(t); if (ts && gzTags.indexOf(ts) < 0) gzTags.push(ts); });
      }
      if (_appendChronicleEntry(G, {
        turn: turn,
        day: day,
        date: _str(typeof gz === 'object' && gz.date) || dateText,
        type: '邸报',
        text: '【' + gzTitle + '】' + gzBody,
        tags: gzTags,
        _perspectiveSource: 'gazette'
      })) {
        gazettesAdded.push({ title: gzTitle, text: gzBody, source: '邸报' });
      }
    }

    // Step 2: 视角过滤并汇集本人年谱条目（所有候选必经 isKnownToSeat 闸门）
    var keptEntries = [];
    var filteredOut = [];
    var entrySeen = {};

    function considerCandidate(cand, defaultSource) {
      if (!cand) return;
      var obj = typeof cand === 'string' ? { text: cand, source: defaultSource } : Object.assign({}, cand);
      if (!obj.source && defaultSource) obj.source = defaultSource;
      var title = _str(obj.title || obj.headline || obj.gazette_headline || obj.topic || obj.type);
      var text = _str(obj.text || obj.description || obj.desc || obj.summary || obj.decision || obj.reply_to_player || obj.feedback || obj.action);
      if (!title && !text) return;

      var check = isKnownToSeat(G, seat, obj, nearLookups);
      if (!check.known) {
        filteredOut.push({
          title: title || text.slice(0, 24),
          channel: check.channel,
          reason: check.reason
        });
        return;
      }

      var dedupKey = (title + '|' + text).slice(0, 120);
      if (entrySeen[dedupKey]) return;
      entrySeen[dedupKey] = true;
      keptEntries.push({
        title: title || '记事',
        text: text || title,
        source: _str(obj.source) || (check.channel === 'gazette' ? '邸报' : (check.channel === 'direct' ? '亲历' : '见闻')),
        channel: check.channel,
        region: _str(obj.region || obj.location || '')
      });
    }

    // Priority 1: explicit personal_annal entries (still filtered by isKnownToSeat!)
    var rawAnnal = (sc1d && sc1d.personal_annal) || p.personal_annal || (aiResult && aiResult.personal_annal) || null;
    if (rawAnnal && typeof rawAnnal === 'object') {
      _arr(rawAnnal.entries).forEach(function (e) { considerCandidate(e, '亲历'); });
    }

    // Priority 2: court coarse replies & public court decisions
    for (var cdIdx = 0; cdIdx < courtDecisions.length; cdIdx++) {
      var dItem = courtDecisions[cdIdx];
      considerCandidate({
        title: dItem.gazetteHeadline || dItem.topic,
        text: dItem.replyToPlayer ? (dItem.actor + '回批：' + dItem.replyToPlayer) : (dItem.actor + '裁处「' + dItem.topic + '」：' + dItem.decision),
        source: dItem.replyToPlayer ? '回批' : (dItem.public ? '邸报' : '朝廷'),
        public: dItem.public,
        to: dItem.replyToPlayer ? charName : dItem.target,
        region: dItem.region
      }, dItem.public ? '邸报' : '公文');
    }

    // Priority 3: gazette_items
    for (var gzIdx = 0; gzIdx < rawGazettes.length; gzIdx++) {
      var gItem = rawGazettes[gzIdx];
      if (!gItem) continue;
      var gObj = typeof gItem === 'string'
        ? { title: '邸报', text: gItem, public: true, source: '邸报' }
        : Object.assign({ public: gItem.secret !== true && !SECRET_VISIBILITY_RE.test(_str(gItem.visibility)), source: '邸报' }, gItem);
      considerCandidate(gObj, '邸报');
    }

    // Priority 4: world events, edict_feedback, npc_actions (all deterministically filtered!)
    _arr(p.events).forEach(function (ev) { considerCandidate(ev, ''); });
    _arr(p.edict_feedback).forEach(function (ef) {
      if (!ef || typeof ef !== 'object') return;
      considerCandidate(Object.assign({ actor: charName, source: '公文', title: _str(ef.content || ef.title || '公事处置') }, ef), '公文');
    });
    _arr(p.npc_actions).forEach(function (na) { considerCandidate(na, ''); });

    // Priority 5: fallback summary text from sc1d / aiResult if no structured entries survived
    var annalTitle = _str(rawAnnal && rawAnnal.title) || _str((sc1d && sc1d.szj_title) || (aiResult && aiResult.szjTitle) || p.szj_title) || (dateText + '·' + charName + '年谱');
    var annalSummary = _str(rawAnnal && rawAnnal.summary);
    if (!annalSummary) {
      if (keptEntries.length > 0) {
        annalSummary = keptEntries.slice(0, 3).map(function (e) { return e.title + '：' + e.text; }).join('；');
      } else {
        var fbText = _str((sc1d && sc1d.shizhengji) || (aiResult && aiResult.shizhengji) || p.turn_summary);
        if (fbText && !SECRET_TAG_RE.test(fbText)) {
          annalSummary = fbText;
          keptEntries.push({
            title: annalTitle,
            text: fbText,
            source: '亲历',
            channel: 'direct',
            region: _str(seat.location && seat.location.text)
          });
        } else {
          annalSummary = '本段任上照常，未闻他变。';
        }
      }
    }

    var primaryOffice = (seat.offices && seat.offices[0] && (seat.offices[0].title || seat.offices[0].post)) || _str(seat.character && (seat.character.officialTitle || seat.character.title)) || vocab(seat).roleLabel;
    var annalKey = 'annal_' + charId + '_t' + turn + '_seq' + seq;
    var record = {
      id: annalKey,
      charId: charId,
      charName: charName,
      tier: seat.tier,
      office: primaryOffice,
      location: _str(seat.location && seat.location.text),
      turn: turn,
      day: day,
      date: dateText,
      inferenceSeq: seq,
      title: annalTitle,
      summary: annalSummary,
      entries: keptEntries,
      gazetteCount: gazettesAdded.length,
      courtReplies: repliesForActor,
      filteredCount: filteredOut.length
    };

    if (!G._personalAnnals || typeof G._personalAnnals !== 'object') G._personalAnnals = {}; // arch-ok TM.PerspectiveInfer initializes per-character personal annals store
    if (!Array.isArray(G._personalAnnals[charId])) G._personalAnnals[charId] = []; // arch-ok TM.PerspectiveInfer initializes actor personal annals list
    var bucket = G._personalAnnals[charId];
    var replaced = false;
    for (var bi = 0; bi < bucket.length; bi++) {
      if (bucket[bi] && bucket[bi].id === annalKey) {
        if (opts.fallbackOnly) {
          return {
            applied: false,
            mode: seat.tier,
            charId: charId,
            charName: charName,
            annal: bucket[bi],
            receiptsAdded: receiptsAdded,
            gazettesAdded: gazettesAdded,
            filteredOut: filteredOut,
            reason: 'already_recorded'
          };
        }
        bucket[bi] = record;
        replaced = true;
        break;
      }
    }
    if (!replaced) bucket.push(record);
    if (bucket.length > MAX_ANNALS_PER_CHAR) {
      bucket.splice(0, bucket.length - MAX_ANNALS_PER_CHAR);
    }

    return {
      applied: true,
      mode: seat.tier,
      charId: charId,
      charName: charName,
      annal: record,
      receiptsAdded: receiptsAdded,
      gazettesAdded: gazettesAdded,
      filteredOut: filteredOut
    };
  }

  function getPersonalAnnals(world, charRef) {
    var G = _gm(world);
    if (!G) return [];
    var seat = _resolveSeat(G, charRef || null);
    var cid = seat && seat.character ? _str(seat.character.id) : _str(typeof charRef === 'object' ? (charRef && charRef.id) : charRef);
    if (!cid) return [];
    return projectPersonalAnnals(G,cid);
  }
  // Biography already identifies its character. Preserve that normal bucket
  // without relying on seat fallback, but revalidate private referee entries.
  function projectPersonalAnnals(G,cid) {
    var ordinary=_arr(G?._personalAnnals?.[cid]).flatMap(function(row){
      if(!row||!Object.hasOwn(row,'_refereePrivateAnnal'))return [row];
      var allowed=TM.Referee?.PublicHistory?.readPersonal?.(G,cid,row);
      return allowed ? [allowed] : [];
    });
    var native=TM.NPC?.ActionLedger?.playerNativeOfficeClosureAnnals?.(G,cid)||[];
    var salary=TM.Referee?.PublicHistory?.readNativeSalaryAnnals?.(G,cid)||[];
    var letters=global._ltReadNativePersonalReceiptAnnals?.(G,cid)||[];
    return ordinary.concat(salary,letters,native.map(function(fact){
      var title='公库请示·原案收悉',date='第 '+fact.day+' 日';
      var summary=date+'，本人收到'+(fact.count>1?fact.count+' 件':'')+'原案实付的收悉回函，原案已结。收悉不等于满意。';
      return {id:'referee-native-office-close:'+fact.turn+':'+fact.day,turn:fact.turn,day:fact.day,date,
        title,summary,privateLocal:true,entries:[{title,text:summary,source:'原收件',channel:'direct'}]};
    }));
  }

  function getCourtCoarseReceipts(world, limit) {
    var G = _gm(world);
    var list = _arr(G && G._courtCoarseReceipts);
    if (limit && limit > 0) return list.slice(-limit);
    return list.slice();
  }

  TM.PerspectiveInfer = {
    SOVEREIGN_ONLY_TERMS: SOVEREIGN_ONLY_TERMS.slice(),
    vocab: vocab,
    checkVocabIsolation: checkVocabIsolation,
    isSovereignMode: isSovereignMode,
    shouldSkipSovereignOnly: shouldSkipSovereignOnly,
    findEmperorNpc: findEmperorNpc,
    selectCast: selectCast,
    isKnownToSeat: isKnownToSeat,
    filterWorldFactsForSeat: filterWorldFactsForSeat,
    promptActionFraming: promptActionFraming,
    buildPromptBlock: buildPromptBlock,
    applyPerspectiveOutcome: applyPerspectiveOutcome,
    getPersonalAnnals: getPersonalAnnals,
    projectPersonalAnnals: projectPersonalAnnals,
    getCourtCoarseReceipts: getCourtCoarseReceipts
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
