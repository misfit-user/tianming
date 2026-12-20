// ============================================================
// tm-seat.js — 席位内核引擎（阶段四 · 换 2）
// 设计依据：docs/guanben-roleplay-20260930/zonggang.md §2.3、§2.4、§6、§8
//          docs/guanben-roleplay-20260930/design.md §9.1–§9.4
//
// 核心契约：
//   1. 纯只读现算（绝不向 GM 或 ch 写回任何派生字段），任何在册人物随时可算、不报错。
//   2. 官职以官制树实际在任记录（TM.OfficeHolderState.activeAssignments）为准，不看头衔文字。
//   3. 五渠道矩阵（ling/pi/shu/jian/xing）综合档位 + 失位/羁束状态现算；
//      被俘、下狱、被废、傀儡、丁忧、流放、逃亡、在途、已故等状态真实关/限对应渠道并写明缘由。
//   4. 「观」一步到位（任何在册人物 observable=true）；「扮」按权力线逐步放开（换2阶段元首可扮，
//      其余写明 playable 缘由，待阶段五逐线放开）。
// ============================================================
(function (global) {
  'use strict';

  var TM = global.TM = global.TM || {};

  var CHANNEL_KEYS = ['ling', 'pi', 'shu', 'jian', 'xing'];
  var LOCAL_POST_RE = /督抚|总督|巡抚|经略|督师|布政|按察|都指挥|总兵|知府|知州|知县|府尹|节度|观察|刺史|安抚|转运|提刑|太守|县令|兵备|道$/;
  var LOCAL_TITLE_RE = /知府|知州|知县|府尹|巡抚|总督|布政|按察|兵备|节度|观察|刺史|太守|县令/;
  var MILITARY_POST_RE = /总兵|副总兵|参将|游击|守备|都督|提督|镇守|宣抚使|宣慰使|大将军|将军|提刑|都指挥/;
  var OFF_BOOK_RE = /^[（(]编制外[）)]/;
  var POST_TAIL_RE = /(左|右)?(尚书|侍郎|郎中|员外郎|主事|都御史|副都御史|佥都御史|御史|给事中|少卿|卿|丞|学士|侍读|侍讲|编修|检讨|太监|少监|提督|掌印)$/;
  var RANK_RE = /([正从])([一二三四五六七八九])品/;
  var RANK_NUMS = '一二三四五六七八九';

  var CONSORT_RE = /皇后|皇贵妃|贵妃|贤妃|淑妃|德妃|丽妃|昭仪|婕妤|才人|美人|选侍|答应|常在|太后|皇太后|太皇太后|太妃|妃$|嫔$/;
  var ROYAL_RE = /太子|皇子|亲王|郡王|世子|宗室|公主|长公主|藩王|太上皇|皇弟|皇兄|皇叔/;
  var EUNUCH_RE = /太监|宦官|司礼监|东厂|西厂|内官|秉笔|掌印太监|提督太监|中官|内侍/;
  var GENTRY_TITLE_RE = /进士|举人|贡生|监生|生员|秀才|状元|榜眼|探花|解元|会元|翰林|乡绅|致仕|宿儒|山长/;
  var MERCHANT_RE = /商|盐商|海商|牙行|票号|掌柜|富商|巨贾|行商/;
  var REBEL_RE = /起义|民变|流贼|义军|闯王|寨主|渠帅|贼首/;

  function _str(v) {
    return v == null ? '' : String(v).trim();
  }

  function _gm(world) {
    return world || (typeof global.GM !== 'undefined' ? global.GM : null);
  }

  function _rankLevel(rank) {
    var m = RANK_RE.exec(_str(rank));
    if (!m) return 99;
    var idx = RANK_NUMS.indexOf(m[2]);
    return idx >= 0 ? idx * 2 + (m[1] === '正' ? 1 : 2) : 99;
  }

  function _resolveChar(G, ref) {
    if (!G || !Array.isArray(G.chars)) return null;
    if (!ref) {
      if (TM.Player && typeof TM.Player.getCharacter === 'function') return TM.Player.getCharacter(G);
      var pid = _str(G.playerCharacterId || (G.playerInfo && G.playerInfo.characterId));
      if (pid) {
        for (var p = 0; p < G.chars.length; p++) {
          if (G.chars[p] && _str(G.chars[p].id) === pid) return G.chars[p];
        }
      }
      for (var q = 0; q < G.chars.length; q++) {
        if (G.chars[q] && G.chars[q].isPlayer === true) return G.chars[q];
      }
      return null;
    }
    if (typeof ref === 'object') {
      if (G.chars.indexOf(ref) >= 0) return ref;
      ref = ref.id != null ? ref.id : ref.name;
    }
    var key = _str(ref);
    if (!key) return null;
    for (var i = 0; i < G.chars.length; i++) {
      var c = G.chars[i];
      if (c && c.id != null && _str(c.id) === key) return c;
    }
    for (var j = 0; j < G.chars.length; j++) {
      var c2 = G.chars[j];
      if (c2 && c2.name === key) return c2;
    }
    return null;
  }

  function _currentPlayerChar(G) {
    return _resolveChar(G, null);
  }

  function _factionOf(G, ch) {
    var facs = Array.isArray(G && G.facs) ? G.facs : [];
    var f = null;
    if (ch) {
      var fid = _str(ch.factionId);
      if (fid) {
        for (var i = 0; i < facs.length; i++) {
          if (facs[i] && _str(facs[i].id) === fid) { f = facs[i]; break; }
        }
      }
      if (!f && ch.faction) {
        for (var j = 0; j < facs.length; j++) {
          if (facs[j] && facs[j].name === ch.faction) { f = facs[j]; break; }
        }
      }
    }
    if (!f && ch && ch === _currentPlayerChar(G)) {
      var pi = (G && G.playerInfo) || {};
      var pfid = _str(pi.factionId || (G.startContext && G.startContext.playerFactionId));
      var pfn = _str(pi.factionName);
      for (var k = 0; k < facs.length; k++) {
        var row = facs[k];
        if (row && ((pfid && _str(row.id) === pfid) || (pfn && row.name === pfn) || row.isPlayer === true)) {
          f = row;
          break;
        }
      }
    }
    return f ? {
      id: f.id != null ? String(f.id) : '',
      name: _str(f.name),
      isPlayer: !!f.isPlayer,
      leaderId: f.leaderId != null ? String(f.leaderId) : (f.leaderCharacterId != null ? String(f.leaderCharacterId) : ''),
      leader: _str(f.leader)
    } : {
      id: _str(ch && ch.factionId),
      name: _str(ch && ch.faction),
      isPlayer: false,
      leaderId: '',
      leader: ''
    };
  }

  function _collectDivisions(G) {
    var ah = (G && G.adminHierarchy) || {};
    var out = [];
    function walk(list, parents) {
      if (!Array.isArray(list)) return;
      for (var i = 0; i < list.length; i++) {
        var d = list[i];
        if (!d) continue;
        out.push({ d: d, parents: parents });
        var children = d.children || d.divisions;
        if (Array.isArray(children) && children.length) {
          walk(children, parents.concat([d]));
        }
      }
    }
    var keys = Object.keys(ah);
    for (var k = 0; k < keys.length; k++) {
      var root = ah[keys[k]];
      if (root && Array.isArray(root.divisions)) walk(root.divisions, []);
    }
    return out;
  }

  function _divisionByTitle(allDivs, title) {
    var t = _str(title);
    if (!t) return null;
    var hit = null;
    for (var i = 0; i < allDivs.length; i++) {
      var x = allDivs[i];
      var nm = _str(x.d.name);
      if (nm.length >= 2 && t.indexOf(nm) >= 0 && (!hit || nm.length > _str(hit.d.name).length)) {
        hit = x;
      }
    }
    return hit;
  }

  function _divisionByPlace(allDivs, place) {
    var segs = _str(place).split(/[·・,，\s]+/).filter(Boolean).reverse();
    for (var s = 0; s < segs.length; s++) {
      var seg = segs[s];
      var hit = null;
      for (var i = 0; i < allDivs.length; i++) {
        var x = allDivs[i];
        var nm = _str(x.d.name);
        if (nm.length >= 2 && (seg === nm || seg.indexOf(nm) === 0 || seg.indexOf(nm) >= 0) && (!hit || nm.length > _str(hit.d.name).length)) {
          hit = x;
        }
      }
      if (hit) return hit;
    }
    return null;
  }

  function _officeTree(G) {
    if (G && Array.isArray(G.officeTree) && G.officeTree.length) return G.officeTree;
    if (typeof global.P !== 'undefined' && global.P && Array.isArray(global.P.officeTree)) return global.P.officeTree;
    return [];
  }

  function _holdersOfPos(pos) {
    var out = [];
    if (!pos) return out;
    if (Array.isArray(pos.actualHolders)) {
      for (var i = 0; i < pos.actualHolders.length; i++) {
        var h = pos.actualHolders[i];
        if (h && h.name) out.push({ id: _str(h.characterId || h.id), name: _str(h.name) });
      }
    }
    if (!out.length && (pos.holderId || pos.holder)) {
      out.push({ id: _str(pos.holderId), name: _str(pos.holder) });
    }
    return out;
  }

  function _samePostName(a, b) {
    a = _str(a);
    b = _str(b);
    if (!a || !b) return false;
    var shortS = a.length <= b.length ? a : b;
    var longS = a.length <= b.length ? b : a;
    var idx = 0;
    for (var i = 0; i < longS.length; i++) {
      if (longS.charAt(i) === shortS.charAt(idx)) idx++;
      if (idx === shortS.length) return true;
    }
    return false;
  }

  function _findDeptNode(tree, charId, charName, deptName) {
    var hit = null;
    function walk(nodes) {
      if (!Array.isArray(nodes) || hit) return;
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if (!n || hit) continue;
        var posList = Array.isArray(n.positions) ? n.positions : [];
        var hasMe = false;
        for (var j = 0; j < posList.length; j++) {
          var hs = _holdersOfPos(posList[j]);
          for (var k = 0; k < hs.length; k++) {
            if ((charId && hs[k].id === charId) || (charName && hs[k].name === charName)) { hasMe = true; break; }
          }
          if (hasMe) break;
        }
        var nName = _str(n.name);
        if (hasMe && (!deptName || nName === deptName || deptName.indexOf(nName) === deptName.length - nName.length)) {
          hit = n;
          return;
        }
        walk((n.subs || []).concat(n.children || []));
      }
    }
    walk(tree);
    return hit;
  }

  function _readOffices(G, ch, batchCache) {
    if (!ch) return [];
    var raw = [];
    if (batchCache && batchCache.activeByChar) {
      raw = batchCache.activeByChar.get(ch) || [];
    } else if (TM.OfficeHolderState && typeof TM.OfficeHolderState.activeAssignments === 'function') {
      try {
        raw = TM.OfficeHolderState.activeAssignments(G, ch) || [];
      } catch (_ohErr) {
        if (global.console && console.warn) console.warn('[TM.Seat] activeAssignments:', _ohErr);
        raw = [];
      }
    }
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var a = raw[i];
      if (!a || !a.pos) continue;
      var pos = a.pos;
      var dept = _str(a.dept || (a.node && a.node.name));
      var title = _str(pos.name);
      var rank = _str(pos.rank);
      var powersObj = (pos.powers && typeof pos.powers === 'object') ? pos.powers : {};
      var powers = [];
      var pKeys = Object.keys(powersObj);
      for (var pk = 0; pk < pKeys.length; pk++) {
        if (powersObj[pKeys[pk]]) powers.push(pKeys[pk]);
      }
      var isLocal = pos.bindingHint === 'region' || LOCAL_POST_RE.test(dept + title);
      out.push({
        dept: dept,
        title: title,
        rank: rank,
        rankLevel: _rankLevel(rank),
        positionId: _str(a.positionId || pos.id),
        organizationId: _str(a.organizationId),
        powers: powers,
        jurisdiction: _str(a.jurisdiction || pos.jurisdictionId || pos.regionId),
        reportsTo: _str(pos.reportsTo || pos.superiorPositionId || ''),
        local: isLocal,
        delegated: !!a.delegated,
        offBook: OFF_BOOK_RE.test(dept)
      });
    }
    return out;
  }

  // ── 纯只读出身解析（绝不调用 ensureGongming 写回 ch.resources）──
  function _readOrigin(ch, offices) {
    var pathVal = 'buyi';
    var tierVal = '';
    var honors = [];
    var source = 'inferred';
    var g = ch && ch.resources && ch.resources.gongming;
    if (!g && ch && ch.gongmingOrigin && typeof ch.gongmingOrigin === 'object') {
      g = ch.gongmingOrigin;
      source = 'scenario';
    }
    if (g && typeof g === 'object') {
      pathVal = _str(g.path) || 'buyi';
      tierVal = _str(g.tier);
      honors = Array.isArray(g.honors) ? g.honors.slice() : [];
      if (g.source) source = _str(g.source);
    } else if (ch) {
      var learn = _str(ch.learning);
      var title = _str(ch.officialTitle || ch.title);
      var probe = learn + ' ' + title;
      if (/状元|榜眼|探花|进士/.test(probe)) { pathVal = 'keju'; tierVal = '进士'; source = 'learning'; }
      else if (/举人|解元|孝廉/.test(probe)) { pathVal = 'keju'; tierVal = '举人'; source = 'learning'; }
      else if (/贡生|监生|太学生|国子监/.test(probe)) { pathVal = 'keju'; tierVal = '监生'; source = 'learning'; }
      else if (/生员|秀才|诸生|庠生/.test(probe)) { pathVal = 'keju'; tierVal = '生员'; source = 'learning'; }
      else if (/武进士|武举/.test(probe)) { pathVal = 'junggong'; tierVal = /武进士/.test(probe) ? '武进士' : '武举'; source = 'learning'; }
      else if (/荫生|恩荫|门荫/.test(probe)) { pathVal = 'menyin'; tierVal = '荫生'; source = 'learning'; }
      else if (/捐纳|纳赀/.test(probe)) { pathVal = 'nazi'; tierVal = '捐纳'; source = 'learning'; }
      else if (/吏员|书吏/.test(probe)) { pathVal = 'lijin'; tierVal = '吏员'; source = 'learning'; }
    }
    var hasOffice = offices.length > 0;
    var hasExam = pathVal === 'keju' && !!tierVal;
    var retiredOrMourning = !!(ch && (ch._retired || ch.retired || ch._mourning || ch._dingyou));
    var gentry = hasOffice || hasExam || pathVal === 'menyin' || retiredOrMourning || GENTRY_TITLE_RE.test(_str(ch && (ch.title || ch.officialTitle)));
    var label = tierVal || (pathVal === 'junggong' ? '军功' : pathVal === 'menyin' ? '门荫' : pathVal === 'lijin' ? '吏进' : pathVal === 'nazi' ? '捐纳' : '布衣');
    return {
      path: pathVal,
      tier: tierVal,
      honors: honors,
      gentry: gentry,
      label: label,
      source: source
    };
  }

  function _readFamily(G, ch) {
    var fams = (G && G.families && typeof G.families === 'object') ? G.families : {};
    var chFam = _str(ch && ch.family);
    var key = '';
    var f = null;
    if (chFam) {
      if (fams[chFam]) {
        key = chFam;
        f = fams[chFam];
      } else {
        var fKeys = Object.keys(fams);
        for (var i = 0; i < fKeys.length; i++) {
          var row = fams[fKeys[i]];
          if (row && _str(row.name) === chFam) { key = fKeys[i]; f = row; break; }
        }
      }
    }
    var headName = _str(f && (f.head || f.patriarch));
    var headId = _str(f && (f.headId || f.patriarchId));
    var isHead = !!(ch && ((headId && _str(ch.id) === headId) || (!headId && headName && headName === ch.name)));
    var childrenCount = Array.isArray(ch && ch.children) ? ch.children.length : (Array.isArray(ch && ch.childrenIds) ? ch.childrenIds.length : 0);
    var membersCount = Array.isArray(f && f.members) ? f.members.length : 0;
    return {
      key: key,
      name: _str((f && f.name) || chFam),
      head: headName,
      headId: headId,
      isHead: isHead,
      renown: f && (f.renown != null || f.prestige != null) ? Math.round(Number(f.renown != null ? f.renown : f.prestige) || 0) : null,
      spouse: !!(ch && (ch.spouse || ch.spouseId)),
      childrenCount: childrenCount,
      membersCount: membersCount
    };
  }

  // ── 羁束与失位状态检测（真正消费 _captured / _deposed / _puppet / _imprisoned / _exiled / _mourning / _fled / _retired / _travelTo）──
  function _readConstraints(G, ch, isCurrentPlayer) {
    var out = [];
    if (!ch) return out;
    var cid = _str(ch.id);

    if (ch.alive === false || ch.dead === true) {
      out.push({ kind: 'dead', label: '已故', detail: _str(ch.deathReason || ch._deathReason) });
      return out;
    }

    var globalCaptive = isCurrentPlayer && G && G._playerCaptive && (
      G._playerCaptive === true ||
      (_str(G._playerCaptive.characterId) === cid) ||
      (!G._playerCaptive.characterId && _str(G._playerCaptive.name) === ch.name)
    );
    var presenceCaptive = /^(北狩|被俘|被掳|陷虏|没蕃)/.test(_str(ch.presenceState));
    if (ch._captured || ch.captured || globalCaptive || presenceCaptive) {
      out.push({
        kind: 'captured',
        label: '被俘',
        detail: _str(ch._capturedBy || (G && G._playerCaptive && G._playerCaptive.by) || ch._capturedLocation || ch.presenceState)
      });
    }

    var globalDep = isCurrentPlayer && G && G._playerDeposed && typeof G._playerDeposed === 'object' ? G._playerDeposed : null;
    if (ch._deposed || ch.deposed || (globalDep && globalDep.mode === 'deposed')) {
      out.push({
        kind: 'deposed',
        label: '被废',
        detail: _str((globalDep && globalDep.by) || ch._deposedBy)
      });
    } else if (ch._puppet || ch.puppet || (globalDep && globalDep.mode === 'puppet')) {
      out.push({
        kind: 'puppet',
        label: '傀儡',
        detail: _str((globalDep && globalDep.by) || ch._puppetBy)
      });
    }

    if (ch._imprisoned || ch.imprisoned) {
      out.push({
        kind: 'imprisoned',
        label: '下狱',
        detail: _str(ch._imprisonReason || ch.imprisonReason)
      });
    }

    if (ch._exiled || ch.exiled) {
      out.push({
        kind: 'exiled',
        label: '流放',
        detail: _str(ch._exileLocation || ch.exileLocation || ch.location)
      });
    }

    if (ch._mourning || ch._dingyou || ch._status === 'mourning') {
      out.push({
        kind: 'mourning',
        label: '丁忧',
        detail: ch._mourningRemaining ? ('余' + ch._mourningRemaining + '期') : '居丧守制'
      });
    }

    if (ch._fled || ch._missing || ch._status === 'fled') {
      out.push({
        kind: 'fled',
        label: ch._missing ? '失踪' : '逃亡',
        detail: _str(ch.location)
      });
    }

    if (ch._retired || ch.retired || ch._status === 'retired') {
      out.push({
        kind: 'retired',
        label: '致仕',
        detail: ''
      });
    }

    if (ch._travelTo || (ch._travelState && ch._travelState.inTransit)) {
      var dest = _str(typeof ch._travelTo === 'object' ? (ch._travelTo.toLocation || ch._travelTo.name) : ch._travelTo);
      out.push({
        kind: 'traveling',
        label: '在途',
        detail: dest ? ('正往' + dest) : '赶路途中'
      });
    }

    return out;
  }

  function _hasConstraint(constraints, kind) {
    for (var i = 0; i < constraints.length; i++) {
      if (constraints[i].kind === kind) return constraints[i];
    }
    return null;
  }

  function _isNominalSovereign(G, ch, fac, isCurrentPlayer) {
    if (!ch) return false;
    var cid = _str(ch.id);
    // 1. 原生世界权威元首
    if (G && G.nativeWorld && G.nativeWorld.authority && G.nativeWorld.authority.roleKind === 'headOfState') {
      if (cid && _str(G.nativeWorld.authority.characterId) === cid) return true;
    }
    // 2. 任意势力现任首领
    var facs = Array.isArray(G && G.facs) ? G.facs : [];
    for (var i = 0; i < facs.length; i++) {
      var f = facs[i];
      if (!f) continue;
      if (cid && (_str(f.leaderId) === cid || _str(f.leaderCharacterId) === cid)) return true;
      if (!f.leaderId && !f.leaderCharacterId && f.leader && f.leader === ch.name) return true;
    }
    // 3. 角色明确标为皇帝/元首（排除已被废为太上皇/前任元首）
    if (ch.role === '皇帝' || ch.role === 'headOfState') return true;
    // 4. 当前玩家且运行态 playerInfo（非模板投毒覆盖后的非元首）声明为元首
    if (isCurrentPlayer && G && G.playerInfo) {
      var gpi = G.playerInfo;
      var gpiMatches = (!gpi.characterId || _str(gpi.characterId) === cid);
      if (gpiMatches) {
        if (/^(emperor|君主|headOfState)$/i.test(_str(gpi.playerRole))) return true;
        if (!gpi.playerRole && gpi.leaderIsPlayer === true) return true;
      }
      // 尚未落运行态 playerRole 时退回模板（仅当玩家本人仍是开局原主角）
      if (!gpi.playerRole && gpi.leaderIsPlayer !== false && typeof global.P !== 'undefined' && global.P && global.P.playerInfo) {
        var tpi = global.P.playerInfo;
        var origId = (TM.Player && typeof TM.Player.getOriginalPlayerId === 'function') ? TM.Player.getOriginalPlayerId(G) : cid;
        if (!origId || origId === cid) {
          if (/^(emperor|君主)$/i.test(_str(tpi.playerRole)) || (!tpi.playerRole && tpi.leaderIsPlayer === true)) return true;
        }
      }
    }
    return false;
  }

  function _readSpecialRoles(G, ch, nominalRuler, constraints) {
    var roles = [];
    if (!ch) return roles;
    var title = _str(ch.officialTitle || ch.title);
    var roleText = _str(ch.role);
    var probe = title + ' ' + roleText;
    var isDeposed = !!_hasConstraint(constraints, 'deposed');
    var isPuppet = !!_hasConstraint(constraints, 'puppet');

    if (nominalRuler && !isDeposed) roles.push('sovereign');
    if (isDeposed || roleText === '太上皇' || roleText === 'formerHeadOfState' || /太上皇/.test(title)) {
      roles.push('formerSovereign');
    }
    if (isPuppet) roles.push('puppet');
    if (G && G._regent && (_str(G._regent.id || G._regent.characterId) === _str(ch.id) || _str(G._regent.name || G._regent) === ch.name) || /摄政|监国/.test(probe)) {
      roles.push('regent');
    }
    if (ch.spouse === true || (typeof global._tmIsPlayerConsort === 'function' && global._tmIsPlayerConsort(ch)) || CONSORT_RE.test(probe)) {
      roles.push('consort');
    }
    if (ch.isCrownPrince || ch.isDesignatedHeir || ch.isRoyal || ROYAL_RE.test(probe)) {
      roles.push('royal');
    }
    if (ch.isEunuch || EUNUCH_RE.test(probe)) {
      roles.push('eunuch');
    }
    if (MERCHANT_RE.test(probe)) roles.push('merchant');
    if (REBEL_RE.test(probe)) roles.push('rebel');
    return roles;
  }

  // ── 所掌现算：辖区、公库、兵权、本衙门、属官 ──
  function _readCharges(G, ch, offices, allDivs, batchCache) {
    var cid = _str(ch && ch.id);
    var cname = _str(ch && ch.name);
    var regions = [];
    var circuits = [];
    var seenDiv = Object.create(null);

    function addDiv(x, inferred) {
      if (!x || !x.d) return;
      var d = x.d;
      var did = _str(d.id || d.name);
      if (!did || seenDiv[did]) return;
      seenDiv[did] = true;
      var mIds = [];
      var seenM = Object.create(null);
      function pushM(v) { var s = _str(v); if (s && !seenM[s]) { seenM[s] = true; mIds.push(s); } }
      pushM(d.mapRegionId || d.regionId);
      if (Array.isArray(d.mappedRegions)) {
        for (var i = 0; i < d.mappedRegions.length; i++) pushM(d.mappedRegions[i]);
      }
      var row = {
        id: did,
        name: _str(d.name),
        level: _str(d.level),
        depth: x.parents.length,
        mapRegionId: mIds[0] || '',
        regionIds: mIds,
        inferred: !!inferred,
        parents: x.parents
      };
      if (d.level === 'province') circuits.push(row);
      regions.push(row);
    }

    // 1. 行政树上显式挂为主官的辖区
    for (var di = 0; di < allDivs.length; di++) {
      var x = allDivs[di];
      var d = x.d;
      var mine = (d.governorId != null && _str(d.governorId) !== '')
        ? (_str(d.governorId) === cid)
        : (!!d.governor && _str(d.governor) === cname);
      if (mine) addDiv(x, false);
    }
    // 2. 官职名/辖区 id 指向的地方主官（如区划上未挂 governorId 的知府/知县）
    for (var oi = 0; oi < offices.length; oi++) {
      var op = offices[oi];
      if (op.local || LOCAL_TITLE_RE.test(op.title)) {
        var matchedDiv = null;
        if (op.jurisdiction) {
          var jKey = _str(op.jurisdiction);
          for (var ji = 0; ji < allDivs.length; ji++) {
            var jx = allDivs[ji];
            if (jx && jx.d && (_str(jx.d.id) === jKey || _str(jx.d.name) === jKey || _str(jx.d.mapRegionId) === jKey)) {
              matchedDiv = jx;
              break;
            }
          }
        }
        if (!matchedDiv) matchedDiv = _divisionByTitle(allDivs, op.title);
        if (matchedDiv) addDiv(matchedDiv, true);
      }
    }
    regions.sort(function (a, b) { return a.depth - b.depth; });

    // 3. 所统之兵（军队主帅 + TM.CommandAuthority.holders）
    var armies = [];
    var seenArmy = Object.create(null);
    var armyList = Array.isArray(G && G.armies) ? G.armies : [];
    for (var ai = 0; ai < armyList.length; ai++) {
      var army = armyList[ai];
      if (!army) continue;
      var aKey = _str(army.id || army.name || ai);
      var leadsArmy = (cid && _str(army.commanderId) === cid) || (!army.commanderId && cname && _str(army.commander) === cname);
      if (!leadsArmy && TM.CommandAuthority && typeof TM.CommandAuthority.holders === 'function') {
        try {
          var hs = TM.CommandAuthority.holders(army) || [];
          for (var hi = 0; hi < hs.length; hi++) {
            if (hs[hi] === ch || (cid && hs[hi] && _str(hs[hi].id) === cid)) { leadsArmy = true; break; }
          }
        } catch (_caErr) { /* 兵权读异常降级回主帅字段 */ }
      }
      if (leadsArmy && !seenArmy[aKey]) {
        seenArmy[aKey] = true;
        armies.push({
          id: aKey,
          name: _str(army.name),
          soldiers: Number(army.soldiers != null ? army.soldiers : army.size) || 0,
          location: _str(army.location)
        });
      }
    }

    // 4. 所掌之库（实体公帑保管绑定）
    var treasuries = [];
    if (cid && TM.PublicTreasury && typeof TM.PublicTreasury.getCharacterPublicAccounts === 'function') {
      try {
        var pt = TM.PublicTreasury.getCharacterPublicAccounts({ game: G, characterId: cid });
        if (pt && Array.isArray(pt.accounts)) {
          for (var ti = 0; ti < pt.accounts.length; ti++) {
            var acc = pt.accounts[ti];
            if (acc) treasuries.push({ id: _str(acc.id || acc.ref), name: _str(acc.name || acc.id), scope: _str(acc.scope) });
          }
        }
      } catch (_ptErr) { /* 非统一账目或未启用公库时保持空表 */ }
    }

    // 5. 京官本衙门与属官（从官制树现算）
    var officeCharges = [];
    var subordinates = [];
    var seenSub = Object.create(null);
    var tree = (batchCache && batchCache.tree) || _officeTree(G);
    var seenDept = Object.create(null);
    for (var pi = 0; pi < offices.length; pi++) {
      var p = offices[pi];
      if (p.offBook) {
        var dupReal = false;
        for (var q = 0; q < offices.length; q++) {
          if (q !== pi && !offices[q].offBook && _samePostName(p.title, offices[q].title)) { dupReal = true; break; }
        }
        if (dupReal) continue;
      }
      if (p.local || LOCAL_TITLE_RE.test(p.title) || MILITARY_POST_RE.test(p.title)) continue;
      if (seenDept[p.dept]) continue;
      seenDept[p.dept] = true;
      if (p.offBook) {
        var dName = p.title.replace(POST_TAIL_RE, '');
        officeCharges.push({
          dept: p.dept,
          name: dName && dName !== p.title ? dName : p.title,
          title: p.title,
          head: null,
          staff: null,
          vacant: null,
          offBook: true
        });
        continue;
      }
      var node = _findDeptNode(tree, cid, cname, p.dept) || _findDeptNode(tree, cid, cname, '');
      var oc = { dept: p.dept, name: p.dept || p.title, title: p.title, head: null, staff: 0, vacant: 0, offBook: false };
      if (node && Array.isArray(node.positions)) {
        var mineLv = p.rankLevel;
        var bestHead = null;
        for (var np = 0; np < node.positions.length; np++) {
          var npos = node.positions[np];
          if (!npos) continue;
          var phs = _holdersOfPos(npos);
          var cap = Math.max(1, Number(npos.establishedCount || npos.headCount || npos.count || npos.slots) || phs.length || 1);
          oc.staff += phs.length;
          oc.vacant += Math.max(0, cap - phs.length);
          var lv = _rankLevel(npos.rank);
          for (var nh = 0; nh < phs.length; nh++) {
            var h = phs[nh];
            if (h.name === cname || (cid && h.id === cid)) continue;
            if (lv < mineLv && (!bestHead || lv < bestHead.lv)) {
              bestHead = { lv: lv, id: h.id, name: h.name, title: _str(npos.name) };
            } else if (lv > mineLv && h.name && !seenSub[h.name]) {
              seenSub[h.name] = true;
              subordinates.push({ id: h.id, name: h.name, title: _str(npos.name), dept: oc.name });
            }
          }
        }
        if (bestHead) oc.head = { id: bestHead.id, name: bestHead.name, title: bestHead.title };
      }
      officeCharges.push(oc);
    }

    return {
      regions: regions.map(function (r) {
        return { id: r.id, name: r.name, level: r.level, mapRegionId: r.mapRegionId, regionIds: r.regionIds, inferred: r.inferred };
      }),
      circuits: circuits.map(function (r) {
        return { id: r.id, name: r.name, mapRegionId: r.mapRegionId, regionIds: r.regionIds, inferred: r.inferred };
      }),
      armies: armies,
      treasuries: treasuries,
      offices: officeCharges,
      subordinates: subordinates,
      _regionAnchors: regions
    };
  }

  // ── 谁能考他、劾他、罢他 + 上司链 ──
  function _readAccountability(G, ch, fac, ruler, offices, charges, allDivs) {
    var superiors = [];
    var seen = Object.create(null);
    var cname = _str(ch && ch.name);
    function pushSup(u) {
      if (!u || !u.name || u.name === cname || seen[u.name]) return;
      seen[u.name] = true;
      superiors.push({ id: u.id || '', name: u.name, title: u.title || '', relation: u.relation || 'superior' });
    }

    var anchor = charges._regionAnchors && charges._regionAnchors.length
      ? charges._regionAnchors[0]
      : (offices.length === 0 ? _divisionByPlace(allDivs, ch && ch.location) : null);
    if (anchor && Array.isArray(anchor.parents)) {
      for (var i = anchor.parents.length - 1; i >= 0; i--) {
        var par = anchor.parents[i];
        var gv = _str(par && par.governor);
        if (gv) pushSup({ id: _str(par.governorId), name: gv, title: _str(par.name) + '主官', relation: 'jurisdiction' });
      }
    }
    for (var j = 0; j < charges.offices.length; j++) {
      var head = charges.offices[j].head;
      if (head) pushSup({ id: head.id, name: head.name, title: head.title, relation: 'department' });
    }
    if (!ruler && fac && fac.leader) {
      pushSup({ id: fac.leaderId, name: fac.leader, title: '元首', relation: 'sovereign' });
    }

    var canImpeachBy = ruler ? [] : ['censors', 'superiors'];
    var canDismissBy = ruler ? [] : (offices.length > 0 ? ['sovereign', 'superiors'] : []);
    return {
      superiors: superiors,
      examiners: ruler ? [] : superiors.slice(0, 2),
      canImpeachBy: canImpeachBy,
      canDismissBy: canDismissBy
    };
  }

  // ── 五渠道可用矩阵（总纲 §2.3 + 设计稿 §9.2：失位/羁束真关渠道并写明缘由）──
  function _buildChannels(tier, constraints) {
    var base;
    if (tier === 'sovereign') {
      base = {
        ling: { key: 'ling', open: true, level: 'full', scope: 'imperial_edict', reason: '' },
        pi:   { key: 'pi',   open: true, level: 'full', scope: 'imperial_memorial', reason: '' },
        shu:  { key: 'shu',  open: true, level: 'full', scope: 'imperial_letter', reason: '' },
        jian: { key: 'jian', open: true, level: 'full', scope: 'imperial_court', reason: '' },
        xing: { key: 'xing', open: true, level: 'full', scope: 'imperial_travel', reason: '' }
      };
    } else if (tier === 'official') {
      base = {
        ling: { key: 'ling', open: true, level: 'full', scope: 'official_dispatch', reason: '' },
        pi:   { key: 'pi',   open: true, level: 'full', scope: 'official_docket', reason: '' },
        shu:  { key: 'shu',  open: true, level: 'full', scope: 'private_letter', reason: '' },
        jian: { key: 'jian', open: true, level: 'full', scope: 'official_audience', reason: '' },
        xing: { key: 'xing', open: true, level: 'full', scope: 'official_travel', reason: '' }
      };
    } else {
      base = {
        ling: { key: 'ling', open: true, level: 'limited', scope: 'household_order', reason: '' },
        pi:   { key: 'pi',   open: true, level: 'limited', scope: 'household_docket', reason: '' },
        shu:  { key: 'shu',  open: true, level: 'full', scope: 'private_letter', reason: '' },
        jian: { key: 'jian', open: true, level: 'limited', scope: 'social_visit', reason: '' },
        xing: { key: 'xing', open: true, level: 'full', scope: 'personal_travel', reason: '' }
      };
    }

    function close(k, reason) {
      base[k].open = false;
      base[k].level = 'closed';
      base[k].reason = reason;
    }
    function limit(k, reason, scope) {
      if (!base[k].open) return;
      base[k].level = 'limited';
      if (!base[k].reason) base[k].reason = reason;
      if (scope) base[k].scope = scope;
    }

    if (_hasConstraint(constraints, 'dead')) {
      for (var i = 0; i < CHANNEL_KEYS.length; i++) close(CHANNEL_KEYS[i], '其人已故，无可施为');
      return base;
    }

    var cap = _hasConstraint(constraints, 'captured');
    if (cap) {
      var capWho = cap.detail ? ('（' + cap.detail + '）') : '';
      close('ling', '身陷虏营' + capWho + '，不能行令');
      close('pi', '身陷虏营' + capWho + '，无由批阅公文');
      close('jian', '身陷虏营' + capWho + '，不能召对朝议');
      limit('shu', '身陷虏营，仅可暗通书信', 'captive_letter');
      limit('xing', '身陷虏营，仅可图谋脱归或待赎', 'captive_action');
    }

    var imp = _hasConstraint(constraints, 'imprisoned');
    if (imp) {
      var impWhy = imp.detail ? ('（' + imp.detail + '）') : '';
      close('ling', '身陷囹圄' + impWhy + '，不能行令');
      close('pi', '身陷囹圄' + impWhy + '，不得理事批文');
      close('jian', '身陷囹圄' + impWhy + '，不能自由谒见');
      close('xing', '身陷囹圄' + impWhy + '，不得出行');
      limit('shu', '身在狱中，仅可托人传受限书信', 'prison_letter');
    }

    var dep = _hasConstraint(constraints, 'deposed');
    if (dep) {
      var depBy = dep.detail ? ('（为' + dep.detail + '所废）') : '';
      close('ling', '已遭废黜' + depBy + '，无诏令之权');
      close('pi', '已遭废黜' + depBy + '，无奏疏公事可批');
      limit('shu', '遭废看管，书信往来受限', 'restricted_letter');
      limit('jian', '遭废闲居，仅可私下见人', 'restricted_visit');
      limit('xing', '遭废软禁，行止受限', 'restricted_travel');
    }

    var pup = _hasConstraint(constraints, 'puppet');
    if (pup) {
      var pupBy = pup.detail ? ('（受' + pup.detail + '挟制）') : '';
      close('xing', '身处傀儡之局' + pupBy + '，不得擅出宫禁');
      limit('ling', '大权旁落' + pupBy + '，诏令须受掣肘', 'puppet_edict');
      limit('pi', '政出权臣' + pupBy + '，批红受限', 'puppet_memorial');
      limit('jian', '左右皆权臣耳目' + pupBy + '，召对受限', 'puppet_audience');
      limit('shu', '宫禁受监' + pupBy + '，仅可密札通音', 'secret_letter');
    }

    if (_hasConstraint(constraints, 'exiled')) {
      close('ling', '身在流放，无权行令');
      close('pi', '身在流放，无公事可批');
      limit('jian', '谪戍远地，仅可见同地之人', 'local_visit');
      limit('shu', '谪戍远地，书信受限', 'exile_letter');
      limit('xing', '身在流放，非赦不得擅离配所', 'exile_travel');
    }

    if (_hasConstraint(constraints, 'fled')) {
      close('ling', '流亡在外，无由行令');
      close('pi', '流亡在外，无公事可批');
      limit('jian', '行踪隐匿，仅可暗中相见', 'clandestine_visit');
      limit('shu', '流亡在外，仅可暗递书信', 'clandestine_letter');
      limit('xing', '流亡在途，仅可潜行避祸', 'flee_travel');
    }

    if (_hasConstraint(constraints, 'mourning') && tier !== 'sovereign') {
      close('pi', '丁忧守制，停办一切公事');
      limit('ling', '丁忧在籍，不得行官府公文，仅余家令', 'household_order');
      limit('jian', '丁忧守制，不与官场酬酢', 'mourning_visit');
    }

    if (_hasConstraint(constraints, 'traveling')) {
      limit('jian', '身在途中，须抵目的地再行会晤');
    }

    return base;
  }

  function _buildDeskSources(tier, constraints, origin) {
    if (_hasConstraint(constraints, 'dead')) return [];
    if (_hasConstraint(constraints, 'captured')) return ['captive_letters'];
    if (_hasConstraint(constraints, 'imprisoned')) return ['prison_letters'];
    if (_hasConstraint(constraints, 'deposed')) return ['household_matters', 'letters'];
    if (_hasConstraint(constraints, 'exiled') || _hasConstraint(constraints, 'fled')) return ['letters'];
    if (_hasConstraint(constraints, 'mourning') && tier !== 'sovereign') {
      return origin.gentry ? ['household_matters', 'gentry_affairs', 'letters'] : ['household_matters', 'letters'];
    }
    if (tier === 'sovereign') return ['memorials', 'issues', 'edicts', 'letters'];
    if (tier === 'official') return ['official_docs', 'superior_orders', 'jurisdiction_matters', 'letters'];
    return origin.gentry ? ['household_matters', 'gentry_affairs', 'letters'] : ['household_matters', 'letters'];
  }

  function _buildVision(tier, constraints, charges) {
    var regionIds = [];
    var seen = Object.create(null);
    for (var i = 0; i < charges.regions.length; i++) {
      var r = charges.regions[i];
      for (var j = 0; j < r.regionIds.length; j++) {
        if (!seen[r.regionIds[j]]) { seen[r.regionIds[j]] = true; regionIds.push(r.regionIds[j]); }
      }
    }
    if (_hasConstraint(constraints, 'dead')) {
      return { level: 'none', accounts: 'none', regions: [], seesHearts: false, seesTruthVia: [] };
    }
    if (_hasConstraint(constraints, 'captured')) {
      return { level: 'captive', accounts: 'personal', regions: [], seesHearts: false, seesTruthVia: [] };
    }
    if (_hasConstraint(constraints, 'imprisoned')) {
      return { level: 'prison', accounts: 'personal', regions: [], seesHearts: false, seesTruthVia: [] };
    }
    if (tier === 'sovereign' && !_hasConstraint(constraints, 'deposed')) {
      return { level: 'realm', accounts: 'reported', regions: regionIds, seesHearts: true, seesTruthVia: ['memorials', 'intelligence', 'censors'] };
    }
    if (tier === 'official' && !_hasConstraint(constraints, 'mourning') && !_hasConstraint(constraints, 'exiled') && !_hasConstraint(constraints, 'fled')) {
      return { level: 'jurisdiction', accounts: 'jurisdiction_reported', regions: regionIds, seesHearts: false, seesTruthVia: ['jurisdiction_ledgers', 'gazette', 'letters'] };
    }
    return { level: 'local', accounts: 'personal', regions: regionIds, seesHearts: false, seesTruthVia: ['gazette', 'letters', 'local_rumor'] };
  }

  function _buildBatchCache(G) {
    var activeByChar = new Map();
    var allDivs = _collectDivisions(G);
    var tree = _officeTree(G);
    if (TM.OfficeHolderState && typeof TM.OfficeHolderState.positions === 'function') {
      try {
        var posList = TM.OfficeHolderState.positions(G) || [];
        for (var i = 0; i < posList.length; i++) {
          var a = posList[i];
          var p = a && a.pos;
          if (!p || p.enabled === false || p.status === 'abolished') continue;
          if (p.expiresTurn != null && G.turn >= p.expiresTurn) continue;
          var info = TM.OfficeHolderState.read(G, p);
          var holders = (info && info.holders) || [];
          for (var j = 0; j < holders.length; j++) {
            var h = holders[j];
            if (!h || !h.char) continue;
            if (h.row && h.row.expiresTurn != null && G.turn >= h.row.expiresTurn) continue;
            var av = TM.OfficeHolderState.availability(G, h.char, p);
            if (!av || !av.char || !(av.capacity > 0)) continue;
            var actor = av.char;
            var rec = Object.assign({}, a, {
              dept: (a.node && a.node.name) || '',
              holder: h.row,
              principalCharacterId: h.characterId,
              delegated: av.char !== h.char,
              appointmentId: _str((h.row && h.row.appointmentId) || p.appointmentId),
              positionId: _str(p.id),
              jurisdiction: _str(p.jurisdictionId || p.jurisdiction || (a.node && (a.node.jurisdictionId || a.node.jurisdiction || a.node.id || a.node.name)))
            });
            var arr = activeByChar.get(actor);
            if (!arr) { arr = []; activeByChar.set(actor, arr); }
            arr.push(rec);
          }
        }
      } catch (_bcErr) {
        if (global.console && console.warn) console.warn('[TM.Seat] batch cache fallback:', _bcErr);
        return { activeByChar: null, allDivs: allDivs, tree: tree };
      }
    }
    return { activeByChar: activeByChar, allDivs: allDivs, tree: tree };
  }

  function _computeSeat(G, ch, batchCache) {
    var playerChar = _currentPlayerChar(G);
    var isCurrentPlayer = !!(ch && playerChar && ch === playerChar);
    var allDivs = (batchCache && batchCache.allDivs) || _collectDivisions(G);
    var fac = _factionOf(G, ch);
    var constraints = _readConstraints(G, ch, isCurrentPlayer);
    var offices = _readOffices(G, ch, batchCache);
    var charges = _readCharges(G, ch, offices, allDivs, batchCache);

    var nominalRuler = _isNominalSovereign(G, ch, fac, isCurrentPlayer);
    var isDeposed = !!_hasConstraint(constraints, 'deposed');
    var isDead = !!_hasConstraint(constraints, 'dead');
    var isMourning = !!_hasConstraint(constraints, 'mourning');

    // 被废或已故不再算在位元首；丁忧在籍不算当值有官
    var ruler = nominalRuler && !isDeposed && !isDead;
    var hasActivePost = !isDead && !isMourning && (offices.length > 0 || charges.regions.length > 0);
    var tier = ruler ? 'sovereign' : (hasActivePost ? 'official' : 'unofficial');
    var uiTier = ruler
      ? 'sovereign'
      : (!hasActivePost
          ? 'gentry'
          : ((charges.regions.length > 0 || offices.some(function (o) { return o.local; })) ? 'provincial' : 'minister'));

    var origin = _readOrigin(ch, offices);
    var family = _readFamily(G, ch);
    var specialRoles = _readSpecialRoles(G, ch, nominalRuler, constraints);
    var channels = _buildChannels(tier, constraints);
    var deskSources = _buildDeskSources(tier, constraints, origin);
    var vision = _buildVision(tier, constraints, charges);
    var accountability = _readAccountability(G, ch, fac, ruler, offices, charges, allDivs);

    var travelDest = ch && ch._travelTo ? _str(typeof ch._travelTo === 'object' ? (ch._travelTo.toLocation || ch._travelTo.name) : ch._travelTo) : '';
    var playable = ruler
      ? { ok: true, reason: '' }
      : { ok: false, reason: isDead ? '其人已故，仅可观其生平' : '此席位可观；可扮随阶段五权力线逐线放开' };

    return {
      character: {
        id: ch && ch.id != null ? String(ch.id) : '',
        name: _str(ch && ch.name),
        alive: !(ch && (ch.alive === false || ch.dead === true)),
        gender: _str(ch && ch.gender),
        age: ch && ch.age != null ? Number(ch.age) : null,
        title: _str(ch && ch.title),
        officialTitle: _str(ch && ch.officialTitle),
        role: _str(ch && ch.role),
        portrait: _str(ch && ch.portrait)
      },
      faction: fac,
      location: {
        text: _str(ch && ch.location),
        regionId: _str(ch && (ch.regionId || ch.mapRegionId || ch.locationRegionId)),
        traveling: !!travelDest || !!(ch && ch._travelState && ch._travelState.inTransit),
        travelTo: travelDest
      },
      offices: offices,
      charges: {
        regions: charges.regions,
        circuits: charges.circuits,
        armies: charges.armies,
        treasuries: charges.treasuries,
        offices: charges.offices,
        subordinates: charges.subordinates
      },
      origin: origin,
      family: family,
      specialRoles: specialRoles,
      constraints: constraints,
      tier: tier,
      uiTier: uiTier,
      ruler: ruler,
      official: ruler || hasActivePost,
      channels: channels,
      deskSources: deskSources,
      vision: vision,
      accountability: accountability,
      observable: true,
      playable: playable,
      isPlayer: isCurrentPlayer
    };
  }

  function of(charRef, world) {
    var G = _gm(world);
    if (!G || !Array.isArray(G.chars)) return null;
    var ch = _resolveChar(G, charRef);
    if (!ch) return null;
    return _computeSeat(G, ch, null);
  }

  // Current named authority, stricter than a display/borrowed seat or legacy
  // title. Ordinary document actions and referee checks share this read-only
  // identity; each caller still selects its own authorized channel.
  function namedPlayerAuthority(g){
    if(!g||g!==global.GM||!Number.isSafeInteger(g.turn)||g.turn<1)return null;
    const P=TM.PoliticalActions, s=TM.Seat.of(null,g), id=g.playerCharacterId;
    if(!P)return null;
    const one=(xs,pred)=>{
      const found=Array.isArray(xs)?xs.filter(x=>x&&typeof x==='object'&&!Array.isArray(x)&&pred(x)):[];
      return found.length===1?found[0]:null;
    };
    const a=one(g.chars,x=>x.id===id),f=one(g.facs,x=>x.id===s?.faction?.id);
    if(!a||!f||!s?.isPlayer||s.character?.id!==id||s.character.alive!==true||!P.live(a)||!P.controlled(a,g)||
       ['_extinct','extinct','_destroyed','destroyed','_dissolved','dissolved'].some(k=>f[k])||
       f._dissolvedTurn!=null||['extinct','destroyed','dissolved','abolished'].includes(f.status)||
       a.factionId!==f.id||(a.faction&&![f.id,f.name].includes(a.faction))||(a.factionName&&a.factionName!==f.name)||
       typeof TM.Player?.getCharacter==='function'&&TM.Player.getCharacter(g)!==a||
       (g.currentPlayerCharacterId&&g.currentPlayerCharacterId!==id)||
       [a.status,a._status].some(v=>['dead','missing','fled','captured','captive','exiled','imprisoned','retired','banished','mourning','deposed'].includes(v))||
       (Array.isArray(s.constraints)?s.constraints:[]).some(why=>['dead','deposed','captive','captured','prisoner','imprisoned','mourning','exiled','fled','retired','deposed-ruler','puppet'].includes(why?.id||why?.type||why?.kind||why))||
       ['_dead','_captured','captured','capturedBy','_captive','_retired','retired','_banished','banished','_fled','fled',
         '_fakeDeath','_mourning','_exiled','exiled','missing','_deposed','deposed'].some(k=>a[k]))return null;
    const revoked=g.nativeWorld?.revokedAuthorityCharacters;
    if(revoked!=null&&(!Array.isArray(revoked)||revoked.includes(id)))return null;
    // Seat's sovereign inference has legacy fallbacks; require the same actual faction's named leader as well.
    const heads=[f.leaderId,f.leaderCharacterId].filter(x=>x!=null&&x!=='');
    const ruler=s.ruler===true&&s.channels?.pi?.open===true&&s.channels.pi.level==='full'&&
      (heads.length?heads.every(x=>x===a.id):f.leader===a.name&&one(g.chars,c=>c.name===f.leader)===a)&&
      (!f.leader||f.leader===a.name||f.leader===a.id)&&!f._extinct&&!f.extinct&&!f.dissolved;
    return {g,a,f,ruler,seat:s};
  }

  function all(world) {
    var G = _gm(world);
    if (!G || !Array.isArray(G.chars)) return [];
    var batch = _buildBatchCache(G);
    var out = [];
    for (var i = 0; i < G.chars.length; i++) {
      if (!G.chars[i]) continue;
      out.push(_computeSeat(G, G.chars[i], batch));
    }
    return out;
  }

  function canUseChannel(world, charRef, channelKey) {
    var seat = of(charRef, world);
    if (!seat) return { open: false, level: 'closed', reason: '未找到对应人物席位', seat: null };
    var ch = seat.channels && seat.channels[channelKey];
    if (!ch) return { open: false, level: 'closed', reason: '未知渠道：' + String(channelKey || ''), seat: seat };
    return { open: !!ch.open, level: ch.level, scope: ch.scope, reason: ch.reason || '', seat: seat };
  }

  TM.Seat = {
    of: of,
    namedPlayerAuthority: namedPlayerAuthority,
    all: all,
    canUseChannel: canUseChannel,
    CHANNEL_KEYS: CHANNEL_KEYS.slice()
  };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
