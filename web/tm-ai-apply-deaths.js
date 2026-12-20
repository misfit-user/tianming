// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-ai-apply-deaths.js — AI 角色死亡应用器（§D 首个真重构抽出）
//
// R100 从 tm-endturn.js _endTurn_aiInfer 内部抽出·原 L7446-7665 (220 行)
// 处理 AI 返回的 character_deaths 字段·涉及：
//   ch.alive/dead/deathTurn/deathReason 标记
//   官制同步 (_offDismissPerson)
//   相关角色记忆 (NpcMemorySystem)
//   家族影响 (updateFamilyRenown + 族人记忆)
//   军队统帅级联 (commander 清空+士气降)
//   丁忧制度 (子女守丧+currentIssues 夺情选项)
//   势力首领级联 (leader 清空+封臣忠诚下降+世袭继承)
//   头衔继承
//   玩家角色死亡特判 (_playerDead 标记)
//
// 关键：是**首次从 tm-endturn.js 内部异步函数抽 helper**·不同于 R88-R99 搬顶级函数
//      调用方从内联 if-block 改为 applyCharacterDeaths(p1) 单句调用
//
// 所有依赖均 window 全局：TM.AIChange.PathUtils/recordCharacterArc/
//   PostTransfer/_offDismissPerson/NpcMemorySystem/addEB/GameEventBus/
//   updateFamilyRenown/getTSText·闭包访问 GM/P
//
// 加载顺序：必须在 tm-endturn.js 之前
// ============================================================

function applyCharacterDeaths(p1) {
        // AI 可以让角色死亡（疾病、战死、暗杀等）
        if (p1.character_deaths && Array.isArray(p1.character_deaths)) {
          p1.character_deaths.forEach(function(cd) {
            applyOneDeath(cd);
          });
        }

}

// N2 nest-flatten: per-death cascade body extracted verbatim from applyCharacterDeaths() forEach(cd) (behavior-identical). the inline gm-write directive on the crownPrince line is carried verbatim within the body below.
function applyOneDeath(cd) {
  if (!cd || !cd.reason) return;
  var resolve = TM.AIChange.PathUtils.resolveExactCharacter;
  var resolved = resolve(GM, cd.characterId, cd.charId, cd.name);
  var ch = resolved.entity;
  var nativeDeath = TM.NativeWorld && TM.NativeWorld.enabled(GM);
  if (!ch) return {ok:false,code:nativeDeath ? 'native-death-target-unresolved' : resolved.code,reason:'死亡目标须为存在的稳定 ID 或唯一姓名'};
  var uniqueDeathName = ch.name && resolve(GM, null, null, ch.name).entity === ch;
  // Stable mirrors outrank their display names in legacy saves, too.
  function pointsToDead(id, name) {
    if (id != null && String(id).trim()) return ch.id != null && String(id).trim() === String(ch.id).trim();
    return !nativeDeath && uniqueDeathName && name === ch.name;
  }
  // 唯一死亡 sink 必须幂等：同回合多个结构化入口指向同一人时，只执行一次级联/事件/声望结算。
  if (ch.alive === false || ch.dead === true) return;
  cd.name = ch.name || cd.name;
  ch.alive = false;
  ch.dead = true;
  ch.deathTurn = GM.turn;
  ch.deathReason = cd.reason;
  // ★ 死者不再任职·须清官衔(2026-07-04)：此前只摘 officeTree holder(下方 42-53)却留 ch.officialTitle
  //   → 任何读 officialTitle 又不滤 alive 的 UI/名册把死者显示成"现任陕西巡抚"(玩家报"死人还在任")。
  //   与 onDismissal(tm-ai-change-applier.js:646-651)对齐；殁前官衔存 positionAtDeath 供墓志铭/图志「原任X」。
  if (ch.officialTitle && !ch.positionAtDeath) ch.positionAtDeath = ch.officialTitle;
  ch.officialTitle = null;
  ch.position = '';
  ch.title = '';
  ch.officialTitles = [];
  ch.concurrentTitles = [];
  ch.concurrentTitle = '';
  ch._removedFromOfficeTurn = GM.turn || 0;
  ch._removedReason = '身故';
  if (typeof recordCharacterArc === 'function') recordCharacterArc(nativeDeath || !uniqueDeathName ? ch.id : cd.name, 'death', cd.reason);
  if (!nativeDeath && uniqueDeathName && typeof PostTransfer !== 'undefined') {
    PostTransfer.cascadeVacate(cd.name, {skipAdministration:true});
  }
  var canVacateById = ch.id != null && String(ch.id).trim() && typeof _offVacateByCharId === 'function';
  if (canVacateById) {
    var deathTrees = [GM.officeTree], seenDeathTrees = new Set();
    if (nativeDeath) deathTrees = deathTrees.concat(Object.values(GM.nativeWorld.offices || {}), [GM.nativeWorld.baseOfficeTree]);
    deathTrees.forEach(function(tree) {
      if (!Array.isArray(tree) || seenDeathTrees.has(tree)) return;
      seenDeathTrees.add(tree);
      _offVacateByCharId(ch.id, 'death', tree, {leaveVacancy:!!nativeDeath,world:GM});
    });
  }
  // 无法用稳定编号注销的旧存档，只有在姓名唯一时才用旧注销口。
  if (!nativeDeath && uniqueDeathName && !canVacateById && GM.officeTree && typeof _offDismissPerson === 'function') {
    (function _clearDead(ns) {
      ns.forEach(function(n) {
        if (n.positions) n.positions.forEach(function(p) {
          if (p.holder === cd.name || (Array.isArray(p.actualHolders) && p.actualHolders.some(function(h){return h && h.name===cd.name;}))) {
            _offDismissPerson(p, cd.name);
          }
        });
        if (n.subs) _clearDead(n.subs);
      });
    })(GM.officeTree);
  }
  // Death notices already know the subject and recipient from the roster. Never resolve either by name again.
  function rememberDeath(recipient, event, mood, weight) {
    var subject = nativeDeath || !uniqueDeathName ? ch.id : cd.name;
    NpcMemorySystem.remember(recipient.name || recipient.id, event, mood, weight, subject, {
      characterRef: recipient, deathSubjectRef: ch
    });
  }
  // 相关角色记忆此人之死
  if (typeof NpcMemorySystem !== 'undefined') {
    (GM.chars||[]).forEach(function(c2) {
      if (!c2 || c2 === ch || c2.alive === false || c2.dead === true) return;
      var _rel = (c2.faction === ch.faction) || (c2.party === ch.party) || (c2.family && c2.family === ch.family);
      if (nativeDeath) _rel = (c2.factionId && c2.factionId === ch.factionId) || (c2.familyId && c2.familyId === ch.familyId) || (Array.isArray(c2.relationships) && c2.relationships.some(function(r){return r.targetId===ch.id;}));
      if (_rel) rememberDeath(c2, cd.name + '离世：' + cd.reason, '忧', 7);
    });
  }
  addEB('\u6B7B\u4EA1', cd.name + '\uFF1A' + cd.reason);
  // 2.6: 事件总线广播角色死亡
  if (typeof GameEventBus !== 'undefined') GameEventBus.emit('character:death', { name: cd.name, characterId: ch.id, reason: cd.reason });
  // 家族影响——仅记录记忆和声望，具体情感反应由AI根据每人性格决定
  if (ch.family) {
    if (GM.families && GM.families[ch.family] && typeof updateFamilyRenown === 'function') {
      updateFamilyRenown(ch.family, -2, cd.name + '\u53BB\u4E16');
    }
    // 族人记住此事（AI根据性格决定悲痛/冷漠/窃喜）
    if (GM.chars && typeof NpcMemorySystem !== 'undefined') {
      GM.chars.forEach(function(fm) {
        if (fm && fm !== ch && fm.alive !== false && fm.dead !== true && (nativeDeath ? fm.familyId && fm.familyId === ch.familyId : fm.family === ch.family)) {
          rememberDeath(fm, '\u65CF\u4EBA' + cd.name + '\u53BB\u4E16\uFF1A' + cd.reason, '\u5E73', 6);
        }
      });
    }
  }
  // 级联清理：军队统帅引用
  if (GM.armies) {
    GM.armies.forEach(function(army) {
      if (pointsToDead(army.commanderId, army.commander)) {
        army.commander = '';
        if (army.commanderId != null) army.commanderId = null;
        army.commanderTitle = '';
        army.morale = Math.max(0, (army.morale != null && isFinite(Number(army.morale)) ? Number(army.morale) : 50) - 15); // 主帅阵亡士气骤降
        addEB('\u519B\u4E8B', army.name + '\u4E3B\u5E05' + cd.name + '\u9635\u4EA1\uFF0C\u58EB\u6C14\u9AA4\u964D');
      }
    });
  }
  // 丁忧/服丧——死者的子女如果在任官员，应离职守丧
  var _deadName = cd.name;
  (GM.chars||[]).forEach(function(c3) {
    if (c3.alive === false || c3.isPlayer) return;
    // 检查是否是死者子女（通过family/father/mother字段）
    var _isChild = pointsToDead(c3.fatherId, c3.father) || pointsToDead(c3.motherId, c3.mother);
    if (!_isChild) _isChild = (ch.childrenIds || []).some(function(id) { return resolve(GM, id, null, null).entity === c3; });
    if (!_isChild && !nativeDeath) _isChild = (ch.children || []).some(function(ref) {
      return (ref && typeof ref === 'object' ? resolve(GM, ref.characterId, ref.id, ref.name) : resolve(GM, null, null, ref)).entity === c3;
    });
    if (!_isChild) return;
    // 此NPC是死者子女→标记丁忧
    if (c3.officialTitle) {
      var _mourningDays = Number(P && P.mechanicsConfig && P.mechanicsConfig.mourningDays);
      if (nativeDeath) { _mourningDays=Number((GM.nativeWorld.ruleset.config.government||{}).mourningDays); if(!isFinite(_mourningDays)||_mourningDays<=0)return; }
      if (!isFinite(_mourningDays) || _mourningDays <= 0) _mourningDays = 270; // 兼容旧默认 9×30 日，但不再绑定回合长度
      var _currentDay = (typeof getCurrentGameDay === 'function') ? Number(getCurrentGameDay()) : ((GM.turn - 1) * ((P.time && Number(P.time.daysPerTurn)) || 30));
      var _dpt = (typeof _getDaysPerTurn === 'function') ? Number(_getDaysPerTurn()) : ((P.time && Number(P.time.daysPerTurn)) || 30);
      c3._mourning = { since: GM.turn, sinceDay: _currentDay, untilDay: _currentDay + _mourningDays, until: GM.turn + Math.max(1, Math.ceil(_mourningDays / Math.max(1, _dpt))), parent: _deadName, durationDays: _mourningDays };
      addEB('丁忧', c3.name + '因' + _deadName + '去世而丁忧离职');
      if (typeof NpcMemorySystem !== 'undefined') {
        NpcMemorySystem.remember(nativeDeath ? c3.id : c3.name, '父/母' + _deadName + '去世，丁忧守丧', '悲', 10, nativeDeath ? ch.id : _deadName);
      }
      // 生成时局要务——提醒玩家可夺情
      if (GM.currentIssues) {
        if (nativeDeath && c3.factionId !== GM.startContext.playerFactionId) return;
        GM.currentIssues.push({
          id: 'issue_mourning_' + c3.name,
          title: c3.name + '丁忧——是否夺情？',
          category: '人事',
          description: c3.name + '（' + (c3.officialTitle||'') + '）因' + _deadName + '去世须离职守丧约' + _mourningDays + '日。可通过诏令"夺情"强令其留任，但恐引起朝臣非议。',
          status: 'pending', raisedTurn: GM.turn,
          raisedDate: typeof getTSText === 'function' ? getTSText(GM.turn) : ''
        });
      }
    }
  });
  // 级联清理：若死者是势力首领，标记势力动荡
  if (GM.facs) {
    GM.facs.forEach(function(fac) {
      if (!pointsToDead(fac.leaderId || fac.leaderCharacterId, fac.leader)) return;
      fac.leader = '';
      if (nativeDeath || fac.leaderId != null || fac.leaderCharacterId != null) {fac.leaderId=null;fac.leaderCharacterId=null;}
      addEB('\u52BF\u529B\u52A8\u6001', fac.name + '\u9996\u9886' + cd.name + '\u6B7B\u4EA1\uFF0C\u52BF\u529B\u52A8\u8361');
      fac.strength = Math.max(0, (fac.strength != null && isFinite(Number(fac.strength)) ? Number(fac.strength) : 50) - 10);

      // 封臣级联：宗主首领死亡→所有封臣忠诚度下降
      if (fac.vassals && fac.vassals.length > 0) {
        fac.vassals.forEach(function(vn) {
          var vRuler=TM.Vassals.ruler(GM,TM.Vassals.side(GM,vn));
          if (vRuler) {
            if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(vRuler, -10, '\u5B97\u4E3B\u4E4B\u6B7B', { source:'liege-death-vassal-loyalty' });
            else vRuler.loyalty = Math.max(0, ((typeof vRuler.loyalty === 'number' && isFinite(vRuler.loyalty)) ? vRuler.loyalty : 50) - 10);
            addEB('\u5C01\u81E3\u52A8\u6001', vn + '\u5C01\u81E3' + vRuler.name + '\u56E0\u5B97\u4E3B\u4E4B\u6B7B\u5FE0\u8BDA\u5EA6\u4E0B\u964D');
          }
        });
      }

      // 封臣首领死亡→检查是否世袭
      if (fac.liege) {
        // 查找继承人（子嗣或同族）
        var heir = GM.chars ? GM.chars.find(function(c) {
          return nativeDeath ? c.alive!==false && c.id===fac.heirId : c.alive !== false && c.faction === fac.name && c !== ch && (pointsToDead(c.parentOfId, c.parentOf) || pointsToDead(c.fatherId, c.father));
        }) : null;
        if (heir) {
          fac.leader = heir.name;
          if (nativeDeath || Object.prototype.hasOwnProperty.call(fac, 'leaderId')) {fac.leaderId=heir.id;fac.leaderCharacterId=heir.id;}
          heir.position = '\u9996\u9886';
          addEB('\u5C01\u81E3\u7EE7\u627F', fac.name + '\u5C01\u81E3\u7531' + heir.name + '\u7EE7\u627F');
        } else {
          addEB('\u5C01\u81E3\u5371\u673A', fac.name + '\u5C01\u81E3\u9996\u9886' + cd.name + '\u6B7B\u4EA1\u4E14\u65E0\u7EE7\u627F\u4EBA\uFF0C\u5C01\u81E3\u5173\u7CFB\u52A8\u6447');
        }
      }
    });
  }
  // 级联清理：头衔继承
  if (ch.titles && ch.titles.length > 0) {
    ch.titles.forEach(function(t) {
      if (t.hereditary) {
        // 查找继承人
        var _titleHeir = GM.chars ? GM.chars.find(function(c) {
          return nativeDeath ? c.alive!==false && c.id===(t.heirId || ch.designatedHeirId) : c.alive !== false && c !== ch && (pointsToDead(c.fatherId, c.father) || (c.family && c.family === ch.family));
        }) : null;
        if (_titleHeir) {
          if (!_titleHeir.titles) _titleHeir.titles = [];
          _titleHeir.titles.push({
            name: t.name, level: t.level,
            hereditary: t.hereditary, privileges: t.privileges || [],
            _suppressed: t._suppressed || [],
            grantedTurn: GM.turn, grantedBy: cd.name + '(\u7EE7\u627F)'
          });
          addEB('\u7EE7\u627F', _titleHeir.name + '\u7EE7\u627F\u4E86' + cd.name + '\u7684' + t.name + '\u7235\u4F4D');
        } else {
          addEB('\u7235\u4F4D', cd.name + '\u7684' + t.name + '\u7235\u4F4D\u56E0\u65E0\u7EE7\u627F\u4EBA\u800C\u5E9F\u9664');
        }
      } else {
        // 非世袭头衔→朝廷收回
        addEB('\u7235\u4F4D', cd.name + '\u7684' + t.name + '\u5934\u8854(\u6D41\u5B98)\u7531\u671D\u5EF7\u6536\u56DE');
      }
    });
  }
  // 级联清理：行政区划 governor 免职
  if (GM.adminHierarchy) {
    var _akDeath = Object.keys(GM.adminHierarchy);
    _akDeath.forEach(function(k) {
      var _ahd = GM.adminHierarchy[k];
      if (!_ahd || !_ahd.divisions) return;
      function _removeGov(divs) {
        divs.forEach(function(d) {
          if (pointsToDead(d.governorId, d.governor)) {
            d.governor = '';
            if (d.governorId != null) d.governorId = null;
            addEB('\u884C\u653F', d.name + '\u4E3B\u5B98' + cd.name + '\u53BB\u4E16\uFF0C\u804C\u4F4D\u7A7A\u7F3A');
            // 同步省份
            if (GM.provinceStats && GM.provinceStats[d.name]) {
              GM.provinceStats[d.name].governor = '';
              GM.provinceStats[d.name].corruption = Math.min(100, (GM.provinceStats[d.name].corruption || 20) + 10);
            }
          }
          if (d.children) _removeGov(d.children);
          if (d.divisions) _removeGov(d.divisions);
        });
      }
      _removeGov(_ahd.divisions);
    });
  }
  // 级联清理：配偶死亡→后宫更新
  var nativePlayer = nativeDeath ? TM.NativeWorld.info(GM).character : null;
  if ((nativeDeath ? ch.spouseId===nativePlayer.id || nativePlayer.spouseId===ch.id : (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(ch) : ch.spouse === true)) && GM.harem) {
    // 从继承人列表移除该配偶的子嗣（如果子嗣也死了的话由子嗣的死亡事件处理）
    // 从孕期列表移除
    if (GM.harem.pregnancies) {
      GM.harem.pregnancies = GM.harem.pregnancies.filter(function(p) { return !pointsToDead(p.motherId, p.mother); });
    }
    addEB('\u540E\u5BAB', cd.name + '\u85A8\u901D');
    // 重算继承人（如果有recalculateHeirs函数）
    if (typeof HaremSettlement !== 'undefined' && HaremSettlement.recalculateHeirs) {
      HaremSettlement.recalculateHeirs();
    }
  }
  // 级联清理：继承人死亡→从继承人列表中移除
  function isDeadHeir(ref) {
    return (ref && typeof ref === 'object' ? resolve(GM, ref.characterId, ref.id, ref.name) : resolve(GM, null, null, ref)).entity === ch;
  }
  if (GM.harem && Array.isArray(GM.harem.heirs) && GM.harem.heirs.some(isDeadHeir)) {
    GM.harem.heirs = GM.harem.heirs.filter(function(h) { return !isDeadHeir(h); });
    addEB('\u7EE7\u627F', cd.name + '\u53BB\u4E16\uFF0C\u5DF2\u4ECE\u7EE7\u627F\u4EBA\u5E8F\u5217\u4E2D\u79FB\u9664');
  }
  if (GM.harem && pointsToDead(GM.harem.crownPrinceId, GM.harem.crownPrince)) {
    GM.harem.crownPrince = ''; // arch-ok 储君薨级联清理(国本刀2026-07-07·与本文件既有 harem 级联同区)
    var _pcCP = (GM.chars || []).find(function(x) { return x && x.isPlayer; });
    if (GM.harem.crownPrinceId != null) GM.harem.crownPrinceId = ''; // arch-ok: death owner clears the matching stable crown-prince reference
    if (_pcCP && pointsToDead(_pcCP.designatedHeirId, _pcCP.designatedHeir)) _pcCP.designatedHeirId = '';
    addEB('国本', '皇太子' + cd.name + '薨·东宫虚位，国本动摇');
  }
  _dbg('[AI Death] ' + cd.name + ': ' + cd.reason);
  // 1.4→2.6: 叙事事实已由 GameEventBus character:death 监听器自动添加
// E10: 玩家角色死亡 → 统一走玩家之死裁决器（鼎革R1a·2026-07-07）：
  //   原地内联的世代传承镜像已收拢进 adjudicatePlayerDeath@tm-endturn-helpers
  //   （行为等价：有嗣继统续玩/无嗣 _playerDead 终局/异常回落）。
  var _runtimePlayerForDeath = (typeof TM !== 'undefined' && TM.Player && typeof TM.Player.getCharacter === 'function')
    ? TM.Player.getCharacter(GM)
    : ((GM.chars || []).find(function(row) { return row && row.isPlayer === true; }) || null);
  if (ch === _runtimePlayerForDeath) {
    if (typeof adjudicatePlayerDeath === 'function') {
      adjudicatePlayerDeath(ch, cd.reason, { kind: 'narrative' });
    } else {
      // 沙箱/极端缺位回落：宁终局勿尸政
      GM._playerDead = true;
      GM._playerDeathReason = cd.reason;
    }
  }
}
