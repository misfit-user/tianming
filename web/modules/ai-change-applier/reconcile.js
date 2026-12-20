// @ts-check
// Generated mechanically from the former reconcile classic-script fragment.
// Cross-fragment calls are explicit factory dependencies rather than a global bucket.
import { createAtomicSnapshot } from './atomic-snapshot.js';
import { factionBatch } from './faction-roster.js';

export function createReconcile(deps) {
  'use strict';
  if (!deps || !deps.global || !deps.core || !deps.validators) throw new Error('[AIChangeApplier] reconcile dependencies missing');
  var global = deps.global;
  var core = deps.core;
  var validators = deps.validators;
  var _findEntity = core._findEntity;
  var _estimateTravelDays = core._estimateTravelDays;
  var _arriveCharNow = core._arriveCharNow;
  var _sameTravelLocation = core._sameTravelLocation;
  var _travelMirrorFields = core._travelMirrorFields;
  var _syncCharacterLocationMirrors = core._syncCharacterLocationMirrors;
  var _refreshCharacterLocationUiAfterTravel = core._refreshCharacterLocationUiAfterTravel;
  var _applyAITurnChangesUnsafe = core._applyAITurnChangesUnsafe;

  // ═══════════════════════════════════════════════════════════════════
  //  AI 人物死亡写回完整性：char_updates 敏感键 → character_deaths → 唯一死亡 sink
  // ═══════════════════════════════════════════════════════════════════
  var _CHAR_DEATH_FIELD_RE = /^(?:alive|dead|isDead|deceased|positionAtDeath|diedAt|death[a-zA-Z0-9_]*|_death[a-zA-Z0-9_]*)$/i;

  function _strictLivingChar(G, ref) {
    var name = String(ref == null ? '' : ref).trim();
    if (!name || !G || !Array.isArray(G.chars)) return null;
    var ch = G.chars.find(function(c) {
      return c && ((c.name != null && String(c.name).trim() === name) || (c.id != null && String(c.id).trim() === name));
    });
    return ch && ch.alive !== false && ch.dead !== true ? ch : null;
  }

  function _tmResolveStableOrUniqueIdentity(list, stableRef, legacyRef) {
    if (!Array.isArray(list)) return { entity:null, code:'identity-roster-missing' };
    var stable = String(stableRef == null ? '' : stableRef).trim();
    var legacy = String(legacyRef == null ? '' : legacyRef).trim();
    if (stable) {
      var stableMatches = list.filter(function(entity) {
        return entity && entity.id != null && String(entity.id).trim() === stable;
      });
      if (stableMatches.length === 1) return { entity:stableMatches[0], via:'id' };
      return { entity:null, code:stableMatches.length > 1 ? 'ambiguous-reference' : 'identity-not-found', ref:stable };
    }
    if (!legacy) return { entity:null, code:'missing-required-field', ref:'' };
    var idMatches = list.filter(function(entity) {
      return entity && entity.id != null && String(entity.id).trim() === legacy;
    });
    if (idMatches.length === 1) return { entity:idMatches[0], via:'id' };
    if (idMatches.length > 1) return { entity:null, code:'ambiguous-reference', ref:legacy };
    var nameMatches = list.filter(function(entity) {
      return entity && entity.name != null && String(entity.name).trim() === legacy;
    });
    if (nameMatches.length === 1) return { entity:nameMatches[0], via:'unique-name' };
    return { entity:null, code:nameMatches.length > 1 ? 'ambiguous-reference' : 'identity-not-found', ref:legacy };
  }

  function _resolveDeathCharacter(G, row) {
    row = row || {};
    return global.TM.AIChange.PathUtils.resolveExactCharacter(G, row.characterId, row.charId, row.name);
  }

  function normalizeAIWriteBackDeaths(aiOutput, opts) {
    opts = opts || {};
    var G = global.GM;
    var result = { added: [], routed: [], failed: [], normalized: 0 };
    if (!G || !aiOutput || typeof aiOutput !== 'object' || !Array.isArray(aiOutput.char_updates)) return result;
    if (!Array.isArray(aiOutput.character_deaths)) aiOutput.character_deaths = [];

    aiOutput.char_updates.forEach(function(cu, index) {
      if (!cu || typeof cu !== 'object') return;
      var updates = (cu.updates && typeof cu.updates === 'object' && !Array.isArray(cu.updates)) ? cu.updates : null;
      var wantsDeath = !!((updates && (updates.alive === false || updates.dead === true || updates.isDead === true || updates.deceased === true)) ||
        cu.alive === false || cu.dead === true || cu.isDead === true || cu.deceased === true);
      var hadSensitive = false;
      var reason = String(cu.reason || cu.deathReason || cu.deathCause ||
        (updates && (updates.deathReason || updates.deathCause || updates._deathCause)) || 'AI人物死亡').trim();

      if (updates) Object.keys(updates).forEach(function(key) {
        if (_CHAR_DEATH_FIELD_RE.test(key)) { hadSensitive = true; delete updates[key]; }
      });
      Object.keys(cu).forEach(function(key) {
        if (_CHAR_DEATH_FIELD_RE.test(key)) { hadSensitive = true; delete cu[key]; }
      });
      if (!hadSensitive) return;
      if (!wantsDeath) {
        result.failed.push({ char_update: cu.characterId || cu.charId || cu.name || '', index: index, reason: 'sensitive death fields require character_deaths' });
        return;
      }
      var resolved = _resolveDeathCharacter(G, cu);
      var ch = resolved.entity && resolved.entity.alive !== false && !resolved.entity.dead ? resolved.entity : null;
      if (!ch) {
        result.failed.push({ char_update: resolved.target, index: index, reason: 'death target must be an existing living character with unambiguous identity' });
        return;
      }
      var existing = aiOutput.character_deaths.find(function(cd) {
        return _resolveDeathCharacter(G, cd).entity === ch;
      });
      if (!existing) {
        existing = { name: ch.name || ch.id, reason: reason || 'AI人物死亡' };
        aiOutput.character_deaths.push(existing);
        result.added.push(existing);
      } else if (!existing.reason && !existing.cause && !existing.deathReason) {
        existing.reason = reason || 'AI人物死亡';
      }
      if (ch.id != null && String(ch.id).trim()) existing.characterId = ch.id;
      if (result.routed.indexOf(existing) < 0) result.routed.push(existing);
      result.normalized++;
    });
    return result;
  }

  // aiOutput（可缺）：这一批设了 _landCharacterDeaths，显式 character_deaths 也在这里落（裁判的写口「生死」，
  // tm-referee-write-death.js：过了预检的几条交给同一个死亡落账，在这一次原子写里落，没死成的整批回滚）。主写回不设：
  // 显式的几条事后由 applyCharacterDeaths(p1) 落，这里照旧只落 char_updates 合成的。写口不在外面再包一层原子写——
  // 两层套着拍快照，里层要把外层懒拷的整张地图先深拷一遍（大存档一笔多 0.2 秒）
  function applyNormalizedAIWriteBackDeaths(G, normalization, applied, aiOutput) {
    normalization = normalization || { routed: [], added: [], failed: [] };
    applied = applied || { failed: [] };
    if (!Array.isArray(applied.failed)) applied.failed = [];
    if (Array.isArray(normalization.failed) && normalization.failed.length) {
      Array.prototype.push.apply(applied.failed, normalization.failed);
    }
    var routed = Array.isArray(normalization.routed) ? normalization.routed : (normalization.added || []);
    if (aiOutput && Array.isArray(aiOutput.character_deaths)) {
      var accepted = aiOutput.character_deaths;
      routed = aiOutput._landCharacterDeaths === true ? accepted : routed.filter(function(cd) { return accepted.indexOf(cd) >= 0; });
    }
    var appliedChars = [];
    routed.forEach(function(cd) {
      var resolved = _resolveDeathCharacter(G, cd);
      var ch = resolved.entity;
      if (ch && appliedChars.indexOf(ch) >= 0) return;
      if (!ch || ch.alive === false || ch.dead === true) { applied.failed.push({ character_death: cd, reason: resolved.code || 'death target no longer living' }); return; }
      try {
        if (typeof global.applyOneDeath === 'function') global.applyOneDeath(cd);
        else if (typeof global.applyCharacterDeaths === 'function') global.applyCharacterDeaths({ character_deaths: [cd] });
        else { applied.failed.push({ character_death: cd, reason: 'death pipeline unavailable' }); return; }
        if (ch.alive === false || ch.dead === true) appliedChars.push(ch);
        else applied.failed.push({ character_death: cd, reason: 'death pipeline did not apply' });
      } catch (e) {
        applied.failed.push({ character_death: cd, reason: (e && e.message) || 'death pipeline exception' });
      }
    });
    if (appliedChars.length) {
      applied.semantic = applied.semantic || {};
      applied.semantic.character_deaths_normalized = appliedChars.length;
    }
    return appliedChars.length;
  }

  // 裁判的写口（势力 tm-referee-write-faction.js、人物 tm-referee-write-person.js）：这一批设了哪个开关，那个字段就在这一次原子写里落。
  // 落法是回写里那一段（tm-endturn-apply.js 的 land…，过回合的回写照旧逐条调它）；没落成的记进 failed，整批回滚。主写回不设：这几样由回写事后落。
  // eachRow 是 core.js 的逐条（逐条落账时一条坏不连累别条）。made 给落法的另一个参数。落法没落成时回了一句话的，接在原因后面
  var FLAGGED = [
    { flag: '_landFactionSuccession', field: 'faction_succession', land: 'landFactionSuccession', what: 'faction succession' }, // 继承
    // 立国：行上的 factionId、color 是写口定下的新势力编号、颜色（不掷骰，续办重办出同一个）
    { flag: '_landFactionCreate', field: 'faction_create', land: 'landFactionCreate', what: 'faction create',
      made: function(row) { return { id: row.factionId, color: row.color }; } },
    { flag: '_landFactionDissolve', field: 'faction_dissolve', land: 'landFactionDissolve', what: 'faction dissolve' }, // 灭亡
    // 消长：裁判的写口不经这里亡国（落法见 noFall），亡国只经灭亡
    { flag: '_landFactionChanges', field: 'faction_changes', land: 'landFactionChanges', what: 'faction changes',
      made: function(row,batch) { return { noFall: true, batch:batch }; } },
    // 两向各自起算；对玩家关系不再另落一次。
    { flag: '_landFactionRelationShift', field: 'faction_relation_shift', land: 'landFactionRelationShift', what: 'faction relation shift' },
    // 和战·宣战、讲和：战事那本（GM.activeWars），连同停战期、两方之间的约。回写里没有这两段（过回合照 faction_events 的字眼转），
    // 落法是新写的；这两个字段只有裁判的写口给
    { flag: '_landFactionWarDeclare', field: 'faction_war_declare', land: 'landFactionWarDeclare', what: 'faction war declare' },
    { flag: '_landFactionWarPeace', field: 'faction_war_peace', land: 'landFactionWarPeace', what: 'faction war peace' },
    // 和战·立约、毁约：盟约那本（GM.treaties）。同宣战、讲和，落法新写，这两个字段只有裁判的写口给
    { flag: '_landFactionPactMake', field: 'faction_pact_make', land: 'landFactionPactMake', what: 'faction pact make' },
    { flag: '_landFactionPactBreak', field: 'faction_pact_break', land: 'landFactionPactBreak', what: 'faction pact break' },
    // 和战·称臣、脱离、改贡：封臣那本（tm-feudal.js，宗主只记 liege 一处）。回写里那段抽成了 landFactionVassal，过回合的回写照旧逐条调它
    { flag: '_landFactionVassal', field: 'vassal_changes', land: 'landFactionVassal', what: 'vassal changes' },
    // 人物·心性、立场（推2b-3 人物一、二）：回写里 char_updates 扁平那几个键（忠诚、野心、压力、八才、正统、立场……）那段抽成了 landCharUpdate，过回合的回写
    //   照旧逐条调它（缘由写进记忆那句留在回写里）。上面 core.js 本有一段 char_updates（落 updates、careerEvent、travelTo），各批都走；
    //   设了这个开关，扁平那几个键也在这一次原子写里落。写口认过的人照编号认（没编号的照全名），不照名字模糊找；立场不过来源闸（referee）
    { flag: '_landCharUpdates', field: 'char_updates', land: 'landCharUpdate', what: 'char updates',
      made: function(row, batch) { return { referee: true, batch: batch }; } },
    // 人物·爵位（推2b-3 人物五）：回写里 title_changes 那段（封、晋、夺、袭）抽成了 landTitleChange，过回合的回写照旧逐条调它。
    //   写口认过的人照编号认；晋爵只摘写明的那个旧爵（不照等第把同级以下的一并摘了）；玩家扮的那位忠诚不动，同 char_updates
    { flag: '_landTitleChanges', field: 'title_changes', land: 'landTitleChange', what: 'title changes',
      made: function() { return { referee: true }; } },
    // 人物·功名、功过（推2b-3 人物六）：回写里 gongming_grants（授出身、加衔）、merit_changes（记功、记过）两段抽成了 landGongmingGrant、
    //   landMeritChange，过回合的回写照旧逐条调。写口认过的人照编号认；玩家扮的那位照落（出身是别人授的、功过是别人评的，过回合照旧不改他）；
    //   授出身留着原有的荣衔（过回合照旧整份换掉）
    { flag: '_landGongmingGrants', field: 'gongming_grants', land: 'landGongmingGrant', what: 'gongming grants',
      made: function() { return { referee: true }; } },
    { flag: '_landMeritChanges', field: 'merit_changes', land: 'landMeritChange', what: 'merit changes',
      made: function() { return { referee: true }; } },
    // 人物·目标（推2b-3 人物七）：回写里 goal_updates 那段抽成了 landGoalUpdate，过回合的回写照旧逐条调。写口这条路另走一段：照编号认人；
    //   玩家扮的那位不落（目标是他自己定的）；只记一句目标的旧档先记成一个目标再落，不抹；满三个的不立（不截）；成了不记记忆（3.19）
    { flag: '_landGoalUpdates', field: 'goal_updates', land: 'landGoalUpdate', what: 'goal updates',
      made: function() { return { referee: true }; } },
    // 人物·俘还（推2b-3 人物八）：回写里 captive_release 那段抽成了 landCaptiveRelease，过回合的回写照旧逐条调（落账只走放还那本
    //   TM.CaptiveCourt.release）。写口这条路另走一段：照编号认人；赎还只落玩家那一方被俘的人、执者要认得出；别方的人要写去处；不记记忆（3.19）
    { flag: '_landCaptiveReleases', field: 'captive_release', land: 'landCaptiveRelease', what: 'captive releases',
      made: function() { return { referee: true }; } },
    // 物品·易手（推2b-3 人物九，写口 item）：回写里 item_changes 那段抽成了 landItemChange，过回合的回写照旧逐条调。写口这条路另走一段：
    //   物品照编号认，落到人手里的照编号认人；玩家已得跟着持有者走（落到玩家所扮的人手里是已得），不各改各的
    { flag: '_landItemChanges', field: 'item_changes', land: 'landItemChange', what: 'item changes',
      made: function() { return { referee: true }; } }
  ];
  function _applyFlagged(aiOutput, applied, eachRow) {
    if (!aiOutput) return 0;
    var api = global.TM && global.TM.Endturn && global.TM.Endturn.AI && global.TM.Endturn.AI.apply, total = 0;
    FLAGGED.forEach(function(k) {
      if (aiOutput[k.flag] !== true) return;
      var land = api && api[k.land], count = 0;
      eachRow(aiOutput, k.field, aiOutput[k.field], applied, function(row) {
        var miss = {};
        miss[k.field] = row;
        if (typeof land !== 'function') { miss.reason = k.what + ' pipeline unavailable'; applied.failed.push(miss); return; }
        var got = land(row, k.made ? k.made(row || {},aiOutput) : undefined);
        if (got === true) count++;
        else { miss.reason = k.what + ' did not apply' + (typeof got === 'string' && got && got !== k.what + ' did not apply' ? ': ' + got : ''); applied.failed.push(miss); }
      });
      if (count > 0) { applied.semantic = applied.semantic || {}; applied.semantic[k.field] = count; }
      total += count;
    });
    return total;
  }

  // ═══════════════════════════════════════════════════════════════════
  //  死亡墓志铭 & 诈死holding
  // ═══════════════════════════════════════════════════════════════════
  function _processDeathEpitaphs(G, aiOutput) {
    if (!G || !Array.isArray(G.chars)) return;
    if (!G._epitaphs) G._epitaphs = [];
    if (!G._fakeDeathHolding) G._fakeDeathHolding = {};

    // 处理本回合 character_deaths
    var deathList = Array.isArray(aiOutput.character_deaths) ? aiOutput.character_deaths : [];
    deathList.forEach(function(d){
      var ch = _resolveDeathCharacter(G, d).entity;
      if (!ch) return;
      var isFake = (d.type === 'fake' || d.type === '诈死' || /\u8BC8\u6B7B/.test(d.reason || ''));
      if (isFake) {
        ch._fakeDeath = true;
        // holding：保留该角色过往 aiMemory/evtLog 引用·不摘要不清理
        var holdingKey = _resolveDeathCharacter(G, { name:ch.name }).entity === ch ? ch.name : ch.id;
        G._fakeDeathHolding[holdingKey] = {
          turn: G.turn || 0,
          reason: d.reason || '',
          _memorySnapshot: (ch._memory ? ch._memory.slice() : [])
        };
        G._turnReport.push({ type: 'fake_death', char: ch.name, reason: d.reason, turn: G.turn || 0 });
        return;
      }
      // 真死：生成墓志铭
      _generateEpitaph(G, ch, d.reason || '');
    });

    // 补扫：alive=false 但尚无墓志铭的角色（可能被 char_updates 间接赐死）
    G.chars.forEach(function(ch){
      if (!ch || ch.alive !== false || ch._fakeDeath) return;
      if (ch._epitaphed) return;
      _generateEpitaph(G, ch, ch._deathReason || '');
    });
  }

  function _generateEpitaph(G, ch, reason) {
    if (!ch || ch._epitaphed) return;
    var name = ch.name || '';
    var unambiguousName = name && _resolveDeathCharacter(G, { name:name }).entity === ch;
    // 旧文字只在全名唯一时归档；同名人物不能分享同一批记忆/事迹标签。
    function refersToDeceased(entry, text) {
      if (entry.characterId != null) return ch.id != null && String(entry.characterId) === String(ch.id);
      return unambiguousName && text.indexOf(name) >= 0;
    }
    // 摘要：取过去30回合内 aiMemory/evtLog 中涉及该角色的事件
    var snippets = [];
    var curTurn = G.turn || 0;
    (G._aiMemory || []).forEach(function(mem){
      if (!mem) return;
      var mtxt = (typeof memoryEntryText === 'function') ? memoryEntryText(mem) : ((mem.text || mem.content || '') + '');
      if (!mtxt) return;
      if ((curTurn - (mem.turn||0)) > 30) return;
      if (refersToDeceased(mem, mtxt)) snippets.push('T'+mem.turn+' '+mtxt.substring(0,80));
    });
    var _evtLen = (G.evtLog || []).length;
    (G.evtLog || []).forEach(function(ev, idx){
      if (!ev) return;
      var txt = (ev.desc || ev.text || '') + '';
      if (!txt || !refersToDeceased(ev, txt)) return;
      // 最近200条采样入墓志铭
      if ((_evtLen - idx) <= 200) {
        snippets.push('T'+(ev.turn||0)+' '+txt.substring(0,80));
      }
      // 打标：所有提及该死者的事件（不限200条）均标注，后续 prompt 过滤
      ev._charDied = true;
    });
    var epitaph = {
      char: name,
      characterId: ch.id,
      diedTurn: curTurn,
      diedAt: ch.diedAt || (G.eraState && G.eraState.yearLabel) || '',
      reason: reason || ch._deathReason || '',
      positionAtDeath: ch.positionAtDeath || ch.officialTitle || '',  // 死亡应用已清 officialTitle·殁前官衔存于 positionAtDeath
      summary: snippets.slice(0, 10).join(' | ') || ('T'+curTurn+' '+name+'薨'),
      importance: (ch.historicalImportance || 0) + (ch._memory ? ch._memory.length : 0)
    };
    G._epitaphs.push(epitaph);
    // 从 _aiMemory 移除该角色原始条目（保留墓志铭摘要）
    if (Array.isArray(G._aiMemory)) {
      G._aiMemory = G._aiMemory.filter(function(mem){
        var memText = (typeof memoryEntryText === 'function') ? memoryEntryText(mem) : ((mem && (mem.text || mem.content)) || '');
        if (!mem || !memText) return true;
        return !refersToDeceased(mem, memText);
      });
    }
    ch._epitaphed = true;
    G._turnReport.push({ type: 'epitaph', char: name, reason: epitaph.reason, turn: curTurn });
  }

  // ═══════════════════════════════════════════════════════════════════
  //  移动对账层 S3·确定性兜底（2026-05-28）
  //  顽疾根因：人物移动 100% 靠 AI 自愿吐 char_updates.travelTo·AI 只叙事不吐字段→原地不动。
  //  本层在 AI 变更应用后·按 prep 捕获的玩家移动令逐条核对·AI 漏的引擎自己落地。
  // ═══════════════════════════════════════════════════════════════════
  // 是否有"即时/次回合抵达"类玩家持久规则/天意在线（决策2·规则纯 context·这里只读不改规则）
  function _hasInstantArrivalRule(G) {
    if (!G || !Array.isArray(G._playerDirectives)) return false;
    var moveKey = /人事|调动|调任|移动|移驻|赴任|召见|召还|到任|抵达|走位/;
    var instKey = /即刻|即时|瞬间|立即|当回合|次回合|疾驰|星夜|无在途|不在途|不存在.{0,3}在途/;
    return G._playerDirectives.some(function(d){
      if (!d) return false;
      if (d.type !== 'rule' && !d._absolute) return false;   // 仅持久规则/天意
      var t = (d.content || '') + ' ' + (d.structured ? JSON.stringify(d.structured) : '');
      return moveKey.test(t) && instKey.test(t);
    });
  }
  function _ensureTurnReportForReconcile(G) {
    if (!Array.isArray(G._turnReport)) G._turnReport = [];
  }
  // 决策1·即时到达=系统型·须挂后果（轻量·不直写财政账本避免 desync·重后果可后续按距离/品级扩展）
  function _applyInstantArrivalCost(G, ch, mc) {
    try {
      if (typeof ch.stress === 'number') ch.stress = Math.min(100, ch.stress + 5); else ch.stress = 5;
      if (typeof global.addEB === 'function') global.addEB('人事', ch.name + ' 奉诏急递星夜驰抵 ' + mc.to + '·鞍马劳顿（即时到达·驿传代价）');
      _ensureTurnReportForReconcile(G);
      G._turnReport.push({ type:'instant_arrival_cost', char: ch.name, to: mc.to, stress: 5, turn: G.turn || 0 });
    } catch(_){}
  }
  function _reconcilePlayerMovements(G) {
    if (!G || !Array.isArray(G._turnMoveCommands) || G._turnMoveCommands.length === 0) return;
    var cmds = G._turnMoveCommands;
    G._turnMoveCommands = [];   // 本回合消费一次·清空·避免跨回合重复兜底
    if (!Array.isArray(G.chars)) return;
    var instant = _hasInstantArrivalRule(G);
    var dateText = (typeof global.getTSText === 'function') ? global.getTSText(G.turn || 0) : ('T' + (G.turn || 0));
    var fixed = 0;
    cmds.forEach(function(mc){
      if (!mc || !mc.char || !mc.to) return;
      var ch = null;
      for (var i = 0; i < G.chars.length; i++) { if (G.chars[i] && G.chars[i].name === mc.char) { ch = G.chars[i]; break; } }
      if (!ch) return;
      if (ch.alive === false) return;                                  // 已故不动
      if (_sameTravelLocation(ch.location || '', mc.to)) return;        // 已在目标地·达成
      var heading = ch._travelTo && _sameTravelLocation(ch._travelTo, mc.to);  // AI 已为此目标启程在途
      var cmdInstant = instant || !!mc.instant;                        // 即时=持久规则在线 或 本条移动令诏文直言即刻/瞬间(extractEdictMovements 标 mc.instant)
      if (heading && !cmdInstant) return;                              // 已在途·又无即时要求→尊重 AI 行程·不重复兜底
      if (typeof ch._travelAssignPost !== 'string') ch._travelAssignPost = '';
      if (cmdInstant) {
        // 即时抵达规则在线→当回合直接到位（AI 漏吐 或 只启了慢程·都压成即抵·满足"不存在在途"）+ 决策1后果
        if (!heading) ch._travelFrom = ch.location || '';
        ch._travelTo = mc.to;
        ch._travelReason = (mc.reason || '诏令移动') + '·急递即刻抵达(玩家规则)';
        _arriveCharNow(G, ch, dateText);
        _applyInstantArrivalCost(G, ch, mc);
      } else {
        // 无即时规则·AI 又漏了→引擎补启正常多回合行程（至少"走位起步"·不再原地不动）
        ch._travelFrom = ch.location || '';
        ch._travelTo = mc.to;
        ch._travelReason = (mc.reason || '诏令移动') + '·引擎补启';
        ch._travelStartTurn = G.turn || 0;
        ch._travelRemainingDays = _estimateTravelDays(ch._travelFrom, mc.to);
        try { _syncCharacterLocationMirrors(G, ch, _travelMirrorFields(ch), []); } catch(_){}
        if (typeof global.addEB === 'function') global.addEB('人事', ch.name + ' 奉诏启程赴 ' + mc.to + '（引擎补启·AI 漏返 travelTo）');
      }
      _ensureTurnReportForReconcile(G);
      G._turnReport.push({ type:'move_reconciled', char: ch.name, to: mc.to, instant: !!instant, turn: G.turn || 0 });
      fixed++;
    });
    if (fixed > 0 && typeof _refreshCharacterLocationUiAfterTravel === 'function') {
      try { _refreshCharacterLocationUiAfterTravel(); } catch(_){}
    }
  }

  // ── P-VWF·2026-05-29·财政改革对账层 ──
  // 照 _reconcilePlayerMovements 范式·读 GM._turnFiscalReforms·按 type 确定性拨开关（必生效）·
  // 根治"玩家开源改革(肃贪/清丈/盐法/开海/劝农)未接入央地真账·中央月入死焊"。
  // 量：粗保底值（明示·owner 可调·绝非精细基线表）·只是 AI 没吐力度时的"必生效"兜底；
  // AI 按情境吐力度（2b-AI量）留后续 prompt 教 AI 再接·此处先保"生不生效"高一量级的红线。
  function _reconcilePlayerFiscalReforms(G, aiOutput) {
    if (!G || !Array.isArray(G._turnFiscalReforms) || G._turnFiscalReforms.length === 0) return;
    var reforms = G._turnFiscalReforms;
    G._turnFiscalReforms = [];   // 本回合消费一次·清空·避免跨回合重复兜底
    var FE = (typeof window !== 'undefined' && window.FiscalEngine) || (typeof global !== 'undefined' && global.FiscalEngine) || null;
    var _P = (typeof window !== 'undefined' && window.P) || (typeof global !== 'undefined' && global.P) || null;
    var pFac = (_P && _P.playerInfo && _P.playerInfo.factionName) || '';
    _ensureTurnReportForReconcile(G);
    // 粗保底量（owner 可调·非精细分操作表·仅 AI 未吐力度时的必生效兜底）
    var BASE = { compliance: 0.05, saltRate: 0.05, corruption: 3 };
    // 2b-AI量：AI 按情境吐 reform_effects:[{type, complianceDelta?, rateDelta?}]·有则用 AI（夹护栏）·无则走 BASE 粗保底
    var aiMag = {};
    var _aiRe = (aiOutput && Array.isArray(aiOutput.reform_effects)) ? aiOutput.reform_effects : [];
    _aiRe.forEach(function(re) { if (re && re.type) aiMag[re.type] = re; });

    reforms.forEach(function(fr) {
      if (!fr || !fr.type) return;
      var detail = { type: fr.type };
      if (fr.type === 'anticorruption') {
        var cd = (aiMag.anticorruption && typeof aiMag.anticorruption.complianceDelta === 'number') ? Math.max(0, Math.min(0.2, aiMag.anticorruption.complianceDelta)) : BASE.compliance; // AI 给则用·夹护栏 0-0.2·无则粗保底
        var n = (FE && FE.adjustPlayerCompliance) ? FE.adjustPlayerCompliance(pFac, cd, 0.1, 1) : 0;
        if (n === 0 && FE && FE.adjustPlayerCompliance) n = FE.adjustPlayerCompliance('', cd, 0.1, 1); // 势力key对不上→不过滤兜底·保必生效
        detail.complianceUp = cd; detail.fromAI = !!aiMag.anticorruption; detail.divisions = n;
        // P-DZ·吏治接浊度：肃贪降浊度。落点已查死（aggregateRegionsToVariables endturn 把 div.corruption 聚合→subDepts.provincial.true，会覆盖直接写的 provincial），故分两条：
        //   ① provincial 半 + cascade 中央月入：降源头 div.corruption（cascade corrPenalty 直接读·computeTaxAmount→实收；回合末 aggregate 把它聚合成 provincial.true→实征率面板·持久不回弹）
        //   ② fiscal 半：独立全局口·aggregate 不覆盖·直接降 subDepts.fiscal.true + sync（当回合即反映实征率财政半）
        // 确定性管「降这件事 + 护栏」，量交 AI（corruptionDelta 夹 0~15）·无则粗保底
        try {
          var corrDrop = (aiMag.anticorruption && typeof aiMag.anticorruption.corruptionDelta === 'number') ? Math.max(0, Math.min(15, aiMag.anticorruption.corruptionDelta)) : BASE.corruption; // AI 给则用·夹 0~15·无则粗保底
          // ① 降源头 div.corruption（cascade 中央月入 + 回合末 aggregate→provincial.true）
          var _divN = (FE && FE.adjustPlayerDivisionCorruption) ? FE.adjustPlayerDivisionCorruption(pFac, -corrDrop, 0, 100) : 0;
          if (_divN === 0 && FE && FE.adjustPlayerDivisionCorruption) _divN = FE.adjustPlayerDivisionCorruption('', -corrDrop, 0, 100); // 势力 key 对不上→不过滤兜底·保必生效
          // ② fiscal 独立全局口·直接降 + sync（当回合即反映）
          var _CE = (typeof global !== 'undefined' && global.CorruptionEngine) || (typeof window !== 'undefined' && window.CorruptionEngine) || null;
          var _GMc = (typeof global !== 'undefined' && global.GM) || G; // 与 corruption-engine 同源
          if (_GMc && _GMc.corruption && _GMc.corruption.subDepts && _GMc.corruption.subDepts.fiscal && typeof _GMc.corruption.subDepts.fiscal.true === 'number') {
            _GMc.corruption.subDepts.fiscal.true = Math.max(0, _GMc.corruption.subDepts.fiscal.true - corrDrop);
            if (_CE && typeof _CE.syncIndexFromSubDepts === 'function') _CE.syncIndexFromSubDepts('肃贪整饬吏治（P-DZ·财政口·实征率回升）');
          }
          detail.corruptionDrop = corrDrop; detail.corruptionDivisions = _divN; detail.corruptionFromAI = !!(aiMag.anticorruption && typeof aiMag.anticorruption.corruptionDelta === 'number');
        } catch (_dzE) {}
      } else if (fr.type === 'landsurvey') {
        var ns = (FE && FE.triggerPlayerSurvey) ? FE.triggerPlayerSurvey(pFac) : 0;
        if (ns === 0 && FE && FE.triggerPlayerSurvey) ns = FE.triggerPlayerSurvey('');
        detail.surveyed = ns;
      } else if (fr.type === 'saltreform') {
        if (!G.policies) G.policies = {};
        var cur = typeof G.policies.saltTaxRate === 'number' ? G.policies.saltTaxRate : 0.40;
        var sd = (aiMag.saltreform && typeof aiMag.saltreform.rateDelta === 'number') ? Math.max(-0.2, Math.min(0.2, aiMag.saltreform.rateDelta)) : BASE.saltRate; // AI 给则用·夹护栏 ±0.2·无则粗保底
        G.policies.saltTaxRate = Math.max(0, Math.min(0.8, cur + sd)); // 护栏·税率不破0.8崩档
        detail.saltTaxRate = G.policies.saltTaxRate; detail.fromAI = !!aiMag.saltreform;
      } else if (fr.type === 'openmaritime') {
        if (G._maritimeBan) G._maritimeBan = { active: false, turn: G.turn || 0 };
        detail.maritimeBanLifted = true;
      } else if (fr.type === 'encouragefarming') {
        if (!G.policies) G.policies = {};
        G.policies.encourageFarming = true;
        detail.encourageFarming = true;
      } else {
        return;
      }
      G._turnReport.push({ type: 'fiscal_reform_reconciled', reform: fr.type, detail: detail, turn: G.turn || 0 });
      if (typeof global.addEB === 'function') global.addEB('财政改革', ({anticorruption:'肃贪',landsurvey:'丈田',saltreform:'盐政改革',openmaritime:'开海通商',encouragefarming:'劝农'}[fr.type]||fr.type) + '·已确定性落账·必生效');
    });
  }

  // 没有辖区的纠劾官（11-12 同志「三种结合」）：出缺或失职不再把合计加到全国每个府，而是按它所监察的那一部记作监察缺口
  //   （每月压力），交腐败引擎当作该部的一个腐败来源，按引擎自己的速率推高、有上限、补人后回落（CorruptionEngine.setSupervisionGap）。
  //   每回合结算后都报一次，空的也报，免得上回合的缺口挂着不撤。有辖区的照旧落本辖区各府；没有腐败引擎（单测沙箱）时返回 null，照旧加到各府。
  function _routeSupervisionGap(agg, days) {
    var CE = global.CorruptionEngine;
    if (!CE || typeof CE.setSupervisionGap !== 'function' || typeof CE.supervisedDept !== 'function') return null;
    var months = Math.max(1e-6, (Number(days) || 30) / 30), gap = {}, posts = [];
    ((agg && agg.details) || []).forEach(function(d) {
      if (d.lever !== 'corruption' || d.regionId || d.regionName || !d.delta) return;
      var dept = CE.supervisedDept(d.pos, d.dept), pressure = d.delta / months;
      gap[dept] = (gap[dept] || 0) + pressure;
      posts.push({ dept: d.dept || '', pos: d.pos || '', supervises: dept, pressure: pressure, delta: d.delta, band: d.band, fulfillment: d.fulfillment });
    });
    CE.setSupervisionGap(gap, { posts: posts });
    return posts;
  }
  function _supervisionGapText(posts) {
    var CE = global.CorruptionEngine, byDept = {}, order = [];
    (posts || []).forEach(function(x) { if (!(x.supervises in byDept)) { byDept[x.supervises] = 0; order.push(x.supervises); } byDept[x.supervises] += x.pressure; });
    if (!order.length) return '';
    return '监察缺口：' + order.map(function(k) { var v = byDept[k]; return ((CE && CE._deptName) ? CE._deptName(k) : k) + (v >= 0 ? '+' : '') + v.toFixed(1); }).join('、') + '（每月，交腐败引擎）';
  }

  // 没有辖区的掌征收官（11-13 同志「按你推荐来」，同纠劾那套）：出缺或失职原先每回合把合计直接加到全国每个府的实征率
  //   （每职每月 −0.025，只夹 0.1 底，补人后只有称职才每月回 0.01）——绍宋、晚唐户部郎官多数空着，各府实征率三回合 0.75→0.36。
  //   改记「征收缺口」：每月压力照同志 6-20 定的档（出缺或履职<35 每职 −0.025，称职 +0.01）；因此而来的偏移（lift）以 TAX_GAP_CAP 为限，
  //   越近上限动得越慢，另每月按 TAX_GAP_RECOVERY 向零回落（补齐人手后约七个月退一半）。按 dL/dt = p − (|p|/限 + 回落)·L 整段求解，
  //   每回合只把 lift 的变化量加减到各府实征率。有辖区的照旧只落本辖区；没有财政引擎（单测沙箱）返回 null，照旧加到各府。
  var TAX_GAP_CAP = 0.15, TAX_GAP_RECOVERY = 0.1;
  function _routeTaxCollectGap(G, agg, days, FE, pFac) {
    if (!G || !FE || typeof FE.adjustPlayerCompliance !== 'function') return null;
    var months = Math.max(1e-6, (Number(days) || 30) / 30), reported = 0, posts = [];
    ((agg && agg.details) || []).forEach(function(d) {
      if (d.lever !== 'compliance' || d.regionId || d.regionName || !d.delta) return;
      reported += d.delta;
      posts.push({ dept: d.dept || '', pos: d.pos || '', pressure: d.delta / months, delta: d.delta, band: d.band, fulfillment: d.fulfillment });
    });
    var ledger = G._taxCollectGap && typeof G._taxCollectGap === 'object' ? G._taxCollectGap : null;
    if (!ledger && !reported) return { reported: 0, posts: posts, lift: 0, change: 0 };   // 旧档、无缺口：不建账
    if (!ledger) ledger = G._taxCollectGap = { lift: 0 }; // arch-ok: office-duty applier keeps the realm-wide tax-collection gap ledger
    var turn = Number(G.turn) || 0;
    if (ledger.turn === turn) return { reported: reported, posts: posts, lift: Number(ledger.lift) || 0, change: 0, repeated: true };   // 同一回合只结一次
    var lift = Math.max(-TAX_GAP_CAP, Math.min(TAX_GAP_CAP, Number(ledger.lift) || 0)), pressure = reported / months;
    var rate = Math.abs(pressure) / TAX_GAP_CAP + TAX_GAP_RECOVERY, settle = pressure / rate;
    var next = settle + (lift - settle) * Math.exp(-rate * months);
    next = Math.max(-TAX_GAP_CAP, Math.min(TAX_GAP_CAP, next));
    if (Math.abs(next) < 1e-6) next = 0;
    var change = next - lift;
    ledger.lift = next; ledger.pressure = pressure; ledger.turn = turn; ledger.posts = posts.slice(0, 40);
    if (Math.abs(change) > 1e-9) {
      var n = FE.adjustPlayerCompliance(pFac, change, 0.1, 1);
      if (n === 0) FE.adjustPlayerCompliance('', change, 0.1, 1);   // 势力 key 对不上→不过滤兜底·保生效
    }
    return { reported: reported, posts: posts, lift: next, change: change };
  }
  function _taxCollectGapText(gap) {
    if (!gap || (!gap.posts.length && Math.abs(gap.change) < 1e-6)) return '';
    return '征收缺口：各府实征率' + (gap.change >= 0 ? '+' : '') + gap.change.toFixed(3) + '（累计' + (gap.lift >= 0 ? '+' : '') + gap.lift.toFixed(3) + '，以 ' + TAX_GAP_CAP + ' 为限）';
  }

  // ── 官制活化 Slice②·履职 tick → 实征率/腐败（确定性·开关 officeDutyStateEnabled·默认关零回归）──
  // 每回合调 tickOfficeDutyState：失职扣/称职奖·按抽象 power 映射既有 FE 杠杆（taxCollect→compliance·supervise/impeach→corruption）。
  function _applyOfficeDutyTick(G) {
    if (typeof officeFlagOn !== 'function' || !officeFlagOn('officeDutyStateEnabled')) return;
    if (typeof tickOfficeDutyState !== 'function') return;
    var days = typeof global._getDaysPerTurn === 'function' ? global._getDaysPerTurn() : (G.daysPerTurn != null ? G.daysPerTurn : 30);
    var opts = { days: days }, effects = global.TM && global.TM.CircuitGovernorEffects;
    if (effects && effects.enabled() && global.TM.CircuitGovernance) {
      var governors = global.TM.CircuitGovernance.governorPositions(G);
      opts.skip = function (p) { return governors.has(p); };
    }
    var agg = tickOfficeDutyState(G, opts);
    var gapPosts = _routeSupervisionGap(agg, days);
    var FE = (typeof window !== 'undefined' && window.FiscalEngine) || (typeof global !== 'undefined' && global.FiscalEngine) || null;
    var _P = (typeof window !== 'undefined' && window.P) || (typeof global !== 'undefined' && global.P) || null;
    var pFac = (_P && _P.playerInfo && _P.playerInfo.factionName) || '';
    // 征收缺口每回合都结一次（空的也结），补齐人手后的回落才不会停
    var taxGap = _routeTaxCollectGap(G, agg, days, FE, pFac);
    if (!agg || (!agg.compliance && !agg.corruption && !(agg.details || []).length)) return;
    if (!FE) return;
    var unscoped = agg.details && agg.details.length ? {compliance:0,corruption:0} : {compliance:agg.compliance,corruption:agg.corruption};
    (agg.details || []).forEach(function(d) { if (!d.regionId && !d.regionName) unscoped[d.lever] += d.delta; });
    if (gapPosts && gapPosts.length) unscoped.corruption = 0;   // 全国性纠劾官的那部分已交腐败引擎（见 _routeSupervisionGap）
    if (taxGap) unscoped.compliance = 0;                         // 全国性征收官的那部分已记征收缺口（见 _routeTaxCollectGap）
    // Retain the region of each duty. Only realm-wide roles use the legacy aggregate.
    (agg.details || []).filter(function(d) { return d.regionId || d.regionName; }).forEach(function(d) {
      var scope = { regionId:d.regionId, regionName:d.regionName };
      var apply = d.lever === 'compliance' ? FE.adjustPlayerCompliance : FE.adjustPlayerDivisionCorruption;
      var lo = d.lever === 'compliance' ? 0.1 : 0, hi = d.lever === 'compliance' ? 1 : 100;
      if (typeof apply === 'function') {
        var count = apply(d.faction || pFac, d.delta, lo, hi, scope);
        if (count === 0 && !d.faction) apply('', d.delta, lo, hi, scope);
      }
    });
    if (unscoped.compliance && FE.adjustPlayerCompliance) {
      var nc = FE.adjustPlayerCompliance(pFac, unscoped.compliance, 0.1, 1);
      if (nc === 0) FE.adjustPlayerCompliance('', unscoped.compliance, 0.1, 1);   // 势力 key 对不上→不过滤兜底·保生效
    }
    if (unscoped.corruption && FE.adjustPlayerDivisionCorruption) {
      var nk = FE.adjustPlayerDivisionCorruption(pFac, unscoped.corruption, 0, 100);
      if (nk === 0) FE.adjustPlayerDivisionCorruption('', unscoped.corruption, 0, 100);
    }
    try {
      if (typeof global.addEB === 'function' && agg.details && agg.details.length) {
        var _low = agg.details.filter(function (x) { return x.band === 'low'; }).map(function (x) { return x.dept + (x.pos || ''); });
        var _high = agg.details.filter(function (x) { return x.band === 'high'; }).map(function (x) { return x.dept + (x.pos || ''); });
        var _seg = [];
        if (_low.length) _seg.push('失职：' + _low.join('、'));
        if (_high.length) _seg.push('称职：' + _high.join('、'));
        // 实征率、腐败都只记直接落到各府的那部分（有辖区的官）；全国性征收官的另写「征收缺口」（本回合实际加减的数与累计），
        //   全国性纠劾官的另写「监察缺口」，交腐败引擎按月结算
        var _gapTurn = (gapPosts || []).reduce(function (s, x) { return s + x.delta; }, 0);
        var _corrDirect = agg.corruption - _gapTurn, _gapTxt = _supervisionGapText(gapPosts);
        var _compDirect = agg.compliance - (taxGap ? taxGap.reported : 0), _taxTxt = _taxCollectGapText(taxGap);
        var _dutyParts = function (corrLabel) {
          var out = [];
          if (Math.abs(_compDirect) > 1e-9) out.push('实征率' + (_compDirect >= 0 ? '+' : '') + _compDirect.toFixed(3));
          if (_taxTxt) out.push(_taxTxt);
          if (Math.abs(_corrDirect) > 1e-9) out.push(corrLabel + (_corrDirect >= 0 ? '+' : '') + _corrDirect.toFixed(1));
          if (_gapTxt) out.push(_gapTxt);
          return out.join('·');
        };
        var _ebTxt = _dutyParts('腐败'), _lizhiTxt = _dutyParts('吏治');
        if (_seg.length) { global.addEB('官制', '履职结算·' + _seg.join('；') + (_ebTxt ? '（' + _ebTxt + '）' : '')); if (!Array.isArray(G._chronicle)) G._chronicle = []; G._chronicle.push({ turn: G.turn || 0, date: G._gameDate || '', type: (agg.compliance !== 0 && agg.corruption !== 0) ? '官制↔财政·吏治' : (agg.corruption !== 0 ? '官制↔吏治' : '官制↔财政'), text: '百官履职·' + _seg.join('；') + (_lizhiTxt ? '·' + _lizhiTxt : ''), tags: ['联动', '官制'] }); }
      }
    } catch (_ebE) {}
  }

  // ── 官制活化 Slice③ 权限门·税类 income 执行力打折（颁布权≠执行力·开关 officeAuthorityGateEnabled·默认关零回归）──
  function _isTaxIncome(fa) {
    var s = String((fa.category || '') + '|' + (fa.name || '') + '|' + (fa.reason || ''));
    if (/缴获|贡纳|进贡|赏赐|罚没|抄没|抄家|捐纳|卖官|借款|赎银|缴还/.test(s)) return false;
    return /加赋|加派|加征|田赋|商税|盐课|盐税|关税|榷|赋税|税赋|征税|催征|追征|辽饷|练饷|剿饷|杂税|丁银|条鞭|火耗|正赋|钱粮|税银/.test(s);
  }
  function _applyTaxAuthorityGate(G, fa, amount) {
    if (typeof officeFlagOn !== 'function' || !officeFlagOn('officeAuthorityGateEnabled')) return amount;
    if (typeof resolveOfficeAuthority !== 'function') return amount;
    if (!(amount > 0) || fa.kind !== 'income' || !_isTaxIncome(fa)) return amount;
    var auth = resolveOfficeAuthority(G, 'taxCollect');
    if (!auth || auth.effectiveness >= 1) return amount;             // 称职满效·不打折
    var collected = Math.round(amount * auth.effectiveness);
    var shortfall = amount - collected;
    if (shortfall > 0) {
      try {
        var FE = (typeof window !== 'undefined' && window.FiscalEngine) || (typeof global !== 'undefined' && global.FiscalEngine) || null;
        if (FE && FE.adjustPlayerDivisionCorruption) {
          var _P = (typeof window !== 'undefined' && window.P) || (typeof global !== 'undefined' && global.P) || null;
          var pFac = (_P && _P.playerInfo && _P.playerInfo.factionName) || '';
          var corrBump = Math.min(8, (1 - auth.effectiveness) * 10);  // 漏额→中饱私囊·失效越狠涨越多·夹8
          var nn = FE.adjustPlayerDivisionCorruption(pFac, corrBump, 0, 100);
          if (nn === 0) FE.adjustPlayerDivisionCorruption('', corrBump, 0, 100);
        }
      } catch (_cgE) {}
    }
    try { if (typeof global.addEB === 'function') global.addEB('官制', '加赋失实·' + (fa.name || fa.category || '税入') + ' 原额' + amount + ' → 实收' + collected + '（×' + auth.effectiveness.toFixed(2) + '·' + auth.reason + '·漏额中饱）'); } catch (_egE) {}
    try { if (!Array.isArray(G._chronicle)) G._chronicle = []; G._chronicle.push({ turn: G.turn || 0, date: G._gameDate || '', type: '官制↔财政·吏治', text: '掌征税之权' + auth.reason + '·' + (fa.name || fa.category || '税入') + ' 加赋原额' + amount + '·实收' + collected + '·漏额' + shortfall + '中饱', tags: ['联动', '官制'] }); } catch (_cgE2) {}
    return collected;
  }

  function _applyDirectiveCompliance(G, aiOutput) {
    if (!G) return;
    // 刀9·本回合已执行一次性纠正指令暂存：下方 filter 删除 _pendingRemovalAfterApply 指令·validator 本 pass 稍后读其文本判源。
    //   ★turn 级重置(非每 pass 清)：同回合多 pass(sc1/问天/奏疏各调一次 applier)时·后续 pass 不得清掉先前 pass 快照·
    //   否则「王安病故」在后续 pass 被误判无源。按 GM.turn 换回合才清·同 turn 保留并去重 append·重入结算安全。
    var _curTurn = G.turn || 0;
    if (!Array.isArray(G._directivesAppliedThisTurn) || G._directivesAppliedTurn !== _curTurn) {
      G._directivesAppliedThisTurn = [];   // arch-ok
      G._directivesAppliedTurn = _curTurn;   // arch-ok
    }
    if (!Array.isArray(G._playerDirectives) || G._playerDirectives.length === 0) return;
    var reports = aiOutput && Array.isArray(aiOutput.directive_compliance) ? aiOutput.directive_compliance : [];
    // 按 id 索引指令
    var idMap = {};
    G._playerDirectives.forEach(function(d){ if (d && d.id) idMap[d.id] = d; });
    reports.forEach(function(r){
      if (!r || !r.id) return;
      var d = idMap[r.id];
      if (!d) return;
      _landDirectiveStatus(G,d,r);
    });
    // 未回报的 rule 类指令也标记为 unchecked （避免以为被遵守）
    G._playerDirectives.forEach(function(d){
      if (!d || !d.id) return;
      var reported = reports.some(function(r){return r && r.id===d.id;});
      if (!reported && d.type === 'rule' && d._lastCheckTurn !== G.turn) {
        d._lastStatus = 'unchecked';
        d._lastCheckTurn = G.turn || 0;
      }
    });
    // 合规处理完·清理本回合标记的一次性 directive（纠正类执行后移除）·删前把文本快照到本回合暂存(供刀9 源头判据·去重防重入双记)
    G._playerDirectives = G._playerDirectives.filter(function(d){
      if (d && d._pendingRemovalAfterApply) {
        try {
          var _dc = (d.content != null ? String(d.content) : '');
          if (!G._directivesAppliedThisTurn.some(function(x){ return x && x.content === _dc; })) {
            G._directivesAppliedThisTurn.push({ turn: _curTurn, content: _dc });   // arch-ok
          }
        } catch(_) {}
        return false;
      }
      return true;
    });
  }

  // 单条落法。批次的漏报、移除、一次性暂存仍只在上面处理。
  function _landDirectiveStatus(G,d,r,single) {
      // 普通整批在上游已有报告；裁判单笔可先到，开局缺册交由同一个报告写主起首行。
      if (single && G._turnReport === undefined) _ensureTurnReportForReconcile(G);
      d._lastStatus = r.status || 'ignored';
      d._lastReason = r.reason || '';
      d._lastEvidence = r.evidence || '';
      d._lastCheckTurn = G.turn || 0;
      if (d._lastStatus === 'ignored') {
        d._ignoredCount = (d._ignoredCount||0) + 1;
      } else if (d._lastStatus === 'followed') {
        d._followedCount = (d._followedCount||0) + 1;
      } else if (d._lastStatus === 'partial') {
        d._partialCount = (d._partialCount||0) + 1;
      }
      G._turnReport.push({ type: 'directive_compliance', id: r.id, status: r.status, reason: r.reason, evidence: r.evidence, turn: G.turn||0 });
  }

  function _applyRegentDecisions(G, aiOutput) {
    if (!G) return;
    var signal = G.regentSignal || (G.regentState && G.regentState.signal) || null;
    var decisions = aiOutput && Array.isArray(aiOutput.regent_decisions) ? aiOutput.regent_decisions : [];
    if (!signal && decisions.length === 0) {
      if (G.regentState && G.regentState.active === true) {
        G.regentState.active = false;
        G.regentState.hardCeiling = false;
        G.regentState.lastDecisionTurn = G.turn || 0;
      }
      return;
    }
    if (!G.regentState || typeof G.regentState !== 'object') G.regentState = {};
    G.regentState.signal = signal || G.regentState.signal || null;
    G.regentState.decisions = decisions.map(function(r) {
      return {
        subject: r && r.subject || '',
        regentName: r && r.regentName || '',
        action: r && r.action || 'defer',
        hardCeiling: !!(r && r.hardCeiling),
        reason: r && r.reason || ''
      };
    });
    G.regentState.active = !!(signal && signal.active);
    G.regentState.hardCeiling = !!(signal && signal.hardCeiling);
    G.regentState.lastDecisionTurn = G.turn || 0;
    if (signal) {
      G.regentState.rulerName = signal.rulerName || '';
      G.regentState.rulerTitle = signal.rulerTitle || '';
      G.regentState.rulerAge = signal.rulerAge;
      G.regentState.rulerHealth = signal.rulerHealth;
      G.regentState.playerRole = signal.playerRole || '';
      G.regentState.reasons = signal.reasons || [];
    }
    decisions.forEach(function(r) {
      G._turnReport.push({
        type: 'regent_decision',
        subject: r && r.subject || '',
        regentName: r && r.regentName || '',
        action: r && r.action || 'defer',
        hardCeiling: !!(r && r.hardCeiling),
        reason: r && r.reason || '',
        turn: G.turn || 0
      });
    });
  }

  var _tmPreflightCollector = null;
  var _tmPreflightContext = null;
  var _tmPreflightSideEffects = true;

  function _tmGateCode(label, reason) {
    var text = String(reason || '').toLowerCase();
    if (/ambiguous|conflicting|歧义/.test(text)) return 'ambiguous-reference';
    if (/not in active|not active|not found|未找到|不存在|无法解析/.test(text)) return String(label || 'entity') + '-not-found';
    if (/already dead|is dead|死亡/.test(text)) return 'target-not-living';
    if (/duplicate/.test(text)) return 'duplicate-entity';
    if (/missing/.test(text)) return 'missing-required-field';
    if (/amount|finite|numeric|nan|infinity/.test(text)) return 'invalid-numeric-value';
    if (/invalid target/.test(text)) return 'invalid-target';
    if (/invalid kind|unsupported/.test(text)) return 'unsupported-change-type';
    return 'writeback-preflight-rejected';
  }

  function _tmGateTarget(item) {
    if (!item || typeof item !== 'object') return '';
    return item.characterId || item.charId || item.factionId || item.regionId || item.id ||
      item.name || item.charName || item.character || item.faction || item.target || item.post || '';
  }

  function _tmGateReason(label, reason, item, overrideCode, identityFields) {
    var context = _tmPreflightContext || {};
    var payload = {
      label: label || '',
      field: context.field || label || '',
      index: Number.isInteger(context.index) ? context.index : null,
      code: overrideCode || _tmGateCode(label, reason),
      target: _tmGateTarget(item),
      reason: reason || '',
      retryable: /not-found|ambiguous-reference|missing-required-field|invalid-target/.test(overrideCode || _tmGateCode(label, reason)),
      item: item || null
    };
    if (_tmPreflightCollector && context.field === 'character_deaths') payload.alreadyPruned = true;
    if (Array.isArray(identityFields) && identityFields.length) payload.identityFields=identityFields.slice();
    if (Array.isArray(_tmPreflightCollector)) _tmPreflightCollector.push(payload);
    if (!_tmPreflightSideEffects) return false;
    try { if (typeof global.recordAIDiagnostic === 'function') global.recordAIDiagnostic('write_gate', payload); } catch(_) {}
    _tmPushAIWeakHint(label, reason, item);
    return false;
  }

  function _tmNormName(name) {
    return String(name || '').trim().replace(/[\s·\-—、，。（）()《》“”"'：:；;！？?]/g, '');
  }

  function _tmNameOf(entity) {
    return entity && (entity.name || entity.id || entity.title || entity.label);
  }

  function _tmAliasHit(entity, raw, norm) {
    if (!entity) return false;
    var fields = ['_aliases', 'aliases', 'alias', 'courtesyName', 'zi', 'hao', 'posthumousName', 'templeName'];
    for (var i = 0; i < fields.length; i++) {
      var v = entity[fields[i]];
      if (!v) continue;
      var arr = Array.isArray(v) ? v : String(v).split(/[、,，/|;]/);
      for (var j = 0; j < arr.length; j++) {
        var a = String(arr[j] || '').trim();
        if (a && (a === raw || _tmNormName(a) === norm)) return true;
      }
    }
    return false;
  }

  function _tmFindInList(list, name) {
    if (!Array.isArray(list) || !name) return null;
    var raw = String(name).trim();
    var norm = _tmNormName(raw);
    if (!norm) return null;
    var i, e, en;
    for (i = 0; i < list.length; i++) {
      e = list[i]; en = _tmNameOf(e);
      if (e && en && String(en).trim() === raw) return e;
    }
    for (i = 0; i < list.length; i++) {
      e = list[i]; en = _tmNameOf(e);
      if (e && en && _tmNormName(en) === norm) return e;
    }
    for (i = 0; i < list.length; i++) {
      e = list[i];
      if (_tmAliasHit(e, raw, norm)) return e;
    }
    return null;
  }

  function _tmGetScenario(G) {
    try {
      if (typeof global.findScenarioById === 'function' && G && G.sid) return global.findScenarioById(G.sid);
    } catch(_) {}
    return null;
  }

  function _tmPushArrays(root, keys, out) {
    if (!root || typeof root !== 'object') return;
    keys.forEach(function(k) {
      if (Array.isArray(root[k])) out.push(root[k]);
    });
  }

  function _tmResolveChar(G, name) {
    if (!name || !G) return null;
    var active = _tmFindInList(G.chars || [], name);
    if (active) return { entity: active, source: 'GM.chars', active: true };
    try {
      if (global.DA && global.DA.chars && typeof global.DA.chars.findByName === 'function') {
        var da = global.DA.chars.findByName(name);
        if (da) return { entity: da, source: 'DA.chars', active: !!_tmFindInList(G.chars || [], _tmNameOf(da) || name) };
      }
    } catch(_) {}
    try {
      if (typeof global._fuzzyFindChar === 'function') {
        var fuzzy = global._fuzzyFindChar(name);
        if (fuzzy) return { entity: fuzzy, source: '_fuzzyFindChar', active: !!_tmFindInList(G.chars || [], _tmNameOf(fuzzy) || name) };
      }
    } catch(_) {}
    var all = _tmFindInList(G.allCharacters || [], name);
    if (all) return { entity: all, source: 'GM.allCharacters', active: false };
    var sc = _tmGetScenario(G);
    var sd = global.scriptData || {};
    var buckets = [];
    _tmPushArrays(sd, ['characters', 'chars', 'npcs', 'persons', 'allCharacters'], buckets);
    _tmPushArrays(sc, ['characters', 'chars', 'npcs', 'persons', 'allCharacters'], buckets);
    for (var i = 0; i < buckets.length; i++) {
      var hit = _tmFindInList(buckets[i], name);
      if (hit) return { entity: hit, source: 'scenario.characters', active: false };
    }
    return null;
  }

  function _tmResolveFaction(G, name) {
    if (!name || !G) return null;
    var active = _tmFindInList(G.facs || [], name);
    if (active) return { entity: active, source: 'GM.facs', active: true };
    try {
      if (global.DA && global.DA.factions && typeof global.DA.factions.findByName === 'function') {
        var da = global.DA.factions.findByName(name);
        if (da) return { entity: da, source: 'DA.factions', active: !!_tmFindInList(G.facs || [], _tmNameOf(da) || name) };
      }
    } catch(_) {}
    try {
      if (typeof global._fuzzyFindFac === 'function') {
        var fuzzy = global._fuzzyFindFac(name);
        if (fuzzy) return { entity: fuzzy, source: '_fuzzyFindFac', active: !!_tmFindInList(G.facs || [], _tmNameOf(fuzzy) || name) };
      }
    } catch(_) {}
    var sc = _tmGetScenario(G);
    var sd = global.scriptData || {};
    var buckets = [];
    _tmPushArrays(G, ['factions', 'allFactions', 'extForces'], buckets);
    _tmPushArrays(sd, ['factions', 'facs', 'allFactions', 'extForces'], buckets);
    _tmPushArrays(sc, ['factions', 'facs', 'allFactions', 'extForces'], buckets);
    for (var i = 0; i < buckets.length; i++) {
      var hit = _tmFindInList(buckets[i], name);
      if (hit) return { entity: hit, source: 'scenario.factions', active: false };
    }
    return null;
  }

  function _tmPushAIWeakHint(label, reason, item, resolution) {
    var G = global.GM;
    if (!G) return true;
    var hint = {
      label: label || '',
      reason: reason || '',
      itemName: item && (item.name || item.faction || item.newLeader || item.target || ''),
      source: resolution && resolution.source || '',
      active: resolution ? !!resolution.active : null,
      turn: G.turn || 0
    };
    if (!G._aiWeakWriteHints) G._aiWeakWriteHints = [];
    G._aiWeakWriteHints.push(hint);
    if (G._aiWeakWriteHints.length > 20) G._aiWeakWriteHints = G._aiWeakWriteHints.slice(-20);
    try { if (typeof global.recordAIDiagnostic === 'function') global.recordAIDiagnostic('write_hint', hint); } catch(_) {}
    return true;
  }

  function _tmWeakEntityHint(label, reason, item, resolution) {
    if (Array.isArray(_tmPreflightCollector)) return _tmGateReason(label, reason, item, 'entity-reference-not-found');
    _tmPushAIWeakHint(label, reason, item, resolution);
    return true;
  }

  function _tmReferencesPendingFaction(aiOutput, ref) {
    var raw = String(ref == null ? '' : ref).trim();
    if (!raw) return false;
    return (Array.isArray(aiOutput && aiOutput.faction_create) ? aiOutput.faction_create : []).some(function(item) {
      return item && [item.id, item.factionId, item.name].some(function(value) {
        return value != null && String(value).trim() === raw;
      });
    });
  }

  // ── fiscal 别名归一(preflight 白名单判定用·落库契约硬化刀②·2026-07-16·居平内帑案悬案) ──
  //   ★别名表镜像·改须与 tm-ai-change-applier.js 的 _normTarget/_normKind(_flagFiscalTransferPairs 内)
  //     与 fiscal_adjustments 容差归一段(fa.target/fa.kind 中文别名映射)同步·三处逐字一致(反之亦然)。
  //   仅供 preflight 白名单判定·不 mutate 条目(下游 applier 会对留存条目再归一·防重复变换)。
  function _faNormTargetForGate(t) {
    var s = String(t == null ? '' : t).trim();
    if (/^(太仓|太仓库|国库|户部库|外库|公帑|公库|guoku|taicang|taicangku)$/i.test(s)) return 'guoku';
    if (/^(内帑|内库|内承运库|私帑|帝室库|御库|neitang|neicang)$/i.test(s)) return 'neitang';
    if (/^(province|省|布政使司)\s*[:：]/i.test(s)) return 'province:' + s.replace(/^(province|省|布政使司)\s*[:：]\s*/i, '');
    if (s === 'guoku' || s === 'neitang' || /^province:/.test(s)) return s;
    return '';
  }
  function _faNormKindForGate(k) {
    var s = String(k == null ? '' : k).trim();
    if (/^(income|收入|进项|增收|入项)$/i.test(s)) return 'income';
    if (/^(expense|expenditure|支出|开支|耗费|拨支|出项)$/i.test(s)) return 'expense';
    return (s === 'income' || s === 'expense') ? s : '';
  }

  // ── fiscal_adjustments 的另一种写法（11-07 记：玩家 09-21 那局的主推演写成
  //    {subject:"太仓银库", action:"拨发陕西急赈", amount:-100000, note:"……"}）──
  //   没有 target/kind，预检原来整条剔掉（missing target/kind）。就地改成标准形状再过闸，只改认得准的：
  //   subject 认账户（太仓、国库、户部 → guoku；内帑、内库、内承运库 → neitang），认不出不改；
  //   amount 为负是支出；为正看字面（拨发、赈济、犒赏……为出，征收、捐纳、鬻卖……为入），两样都有或都没有就不改；
  //   action 记作名目，note 记作事由，原写法留在 _altShape。
  //   同批央地调拨若是同一笔钱（同账户同资源、金额差 1% 内、调拨的地名出现在这条里），标 _dupOfTransfer，
  //   落账时跳过（applier 的 fiscal 段），免得一笔赈银扣两次。
  //   只就地改、不增删条目：严格预检按下标剔条目。严格预检（validateAIWriteBackBatch）与 applier 入口各调一次，已改过的不再动。
  var _FA_ALT_OUT = /拨|发放|发帑|发银|支|赈|犒|赏|赐|给|付|偿|修|筑|造|建|购|买|采办|转运|运脚|军费|饷|济|恤|贴/;
  var _FA_ALT_IN = /征|收|入库|纳|捐|鬻|卖|售|抄没|籍没|罚|没入|进奉|上缴|解送|解京/;
  var _REGION_NAME_SUFFIX = /(承宣布政使司|布政使司|行都指挥使司|都指挥使司|宣慰使司|宣慰司|宣抚司|省)$/;
  function _normalizeFiscalAltShape(output) {
    var rows = output && Array.isArray(output.fiscal_adjustments) ? output.fiscal_adjustments : [];
    var transfers = output && Array.isArray(output.central_local_actions) ? output.central_local_actions : [];
    var changed = 0;
    rows.forEach(function(fa) {
      if (!fa || typeof fa !== 'object' || fa.target != null || fa.kind != null) return;
      var subject = String(fa.subject || fa.account || fa.treasury || '').trim();
      var amount = parseFloat(fa.amount);
      if (!subject || !isFinite(amount) || amount === 0) return;
      var target = /内帑|内库|内承运|私帑|帝室|御库/.test(subject) ? 'neitang' : (/太仓|国库|户部|外库|公帑|公库/.test(subject) ? 'guoku' : '');
      if (!target) return;
      var desc = String(fa.action || fa.name || '').trim(), note = String(fa.note || fa.reason || '').trim();
      var words = desc + ' ' + note, out = _FA_ALT_OUT.test(words), inn = _FA_ALT_IN.test(words);
      var kind = amount < 0 ? 'expense' : (out && !inn ? 'expense' : (inn && !out ? 'income' : ''));
      if (!kind) return;
      fa._altShape = { subject: fa.subject, action: fa.action, amount: fa.amount, note: fa.note };
      fa.target = target;
      fa.kind = kind;
      if (!fa.resource) fa.resource = /粮|米|麦|粟|谷/.test(subject + desc) ? 'grain' : (/布|绢|帛|缎|棉/.test(subject + desc) ? 'cloth' : 'money');
      fa.amount = Math.abs(amount);
      fa.action = 'add';
      if (!fa.name) fa.name = desc || subject;
      if (!fa.reason) fa.reason = note || desc;
      changed++;
      if (kind !== 'expense') return;
      var text = subject + ' ' + desc + ' ' + note;
      var dup = transfers.filter(function(t) {
        if (!t || typeof t !== 'object') return false;
        if (!/transfer|grant|下拨|拨银|发帑|赈/.test(String(t.action || t.type || t.kind || t.policyId || ''))) return false;
        var from = String(t.fromAccount || 'guoku.money').split('.');
        if (from[0] !== target || (from[1] || 'money') !== fa.resource) return false;
        var tAmt = parseFloat(t.amount || t.money || t.silver);
        if (!(tAmt > 0) || Math.abs(tAmt - fa.amount) > fa.amount * 0.01) return false;
        var region = String(t.regionName || t.region || t.target || t.province || '').trim().replace(_REGION_NAME_SUFFIX, '');
        return region.length >= 2 && text.indexOf(region) >= 0;
      })[0];
      if (dup) fa._dupOfTransfer = String(dup.regionName || dup.region || dup.target || dup.province || '') + ' ' + (parseFloat(dup.amount || dup.money || dup.silver) || '');
    });
    return changed;
  }

  function preflightAIWriteBack(aiOutput, opts) {
    var G = global.GM;
    if (!G || !aiOutput || typeof aiOutput !== 'object') return aiOutput;
    opts = opts || {};
    var blocked = 0;
    function keepArray(field, label, fn) {
      if (!Array.isArray(aiOutput[field])) return;
      var kept = [];
      aiOutput[field].forEach(function(item, index) {
        var previousContext = _tmPreflightContext;
        _tmPreflightContext = { field: field, label: label, index: index };
        try {
          if (fn(item)) kept.push(item);
          else blocked++;
        } finally {
          _tmPreflightContext = previousContext;
        }
      });
      aiOutput[field] = kept;
    }

    function canonicalLeaderFields(item, fields, outputField, label) {
      if (!item || typeof item !== 'object') return { present:false, ok:true };
      var present = fields.filter(function(key) { return Object.prototype.hasOwnProperty.call(item, key); });
      if (!present.length) return { present:false, ok:true };
      var refs = present.map(function(key) { return String(item[key] == null ? '' : item[key]).trim(); });
      if (refs.every(function(ref) { return !ref; })) {
        present.forEach(function(key) { delete item[key]; });
        item[outputField] = '';
        return { present:true, ok:true, name:'' };
      }
      var resolved = refs.map(function(ref) { return ref ? _strictLivingChar(G, ref) : null; });
      if (resolved.some(function(ch) { return !ch; })) {
        _tmGateReason(label, 'leader/head must resolve exactly to a living active character', item);
        return { present:true, ok:false };
      }
      var first = resolved[0];
      if (resolved.some(function(ch) { return ch !== first; })) {
        _tmGateReason(label, 'conflicting leader/head mirrors', item);
        return { present:true, ok:false };
      }
      present.forEach(function(key) { delete item[key]; });
      item[outputField] = first.name || refs[0];
      return { present:true, ok:true, name:item[outputField] };
    }

    keepArray('character_deaths', 'character_deaths', function(d) {
      var resolved = _resolveDeathCharacter(G, d);
      var ch = resolved.entity;
      if (!ch) return _tmGateReason('character_deaths', 'death target must be an existing, unambiguous character: ' + resolved.target, d, resolved.code);
      if (ch.alive === false || ch.dead === true) return _tmGateReason('character_deaths', 'char already dead: ' + d.name, d);
      var deathReason = d.reason || d.cause || d.deathReason;
      if (!deathReason) return _tmGateReason('character_deaths', 'missing cause/reason: ' + d.name, d);
      d.name = ch.name || resolved.target;
      if (ch.id != null && String(ch.id).trim()) d.characterId = ch.id;
      if (!d.reason) d.reason = String(deathReason);
      // ── 刀C·C1(2026-07-19)·结构化死亡来源判据(裸伏诛/自缢/纯病故=bare·无源→疑史实幻觉·不落库) ──
      //   复用刀9：_classifyStructuredDeathKind 分类 bare/active·仅 gate bare 且本回合无任何源头(玩家诏令三源/司法危难态/
      //   其他结构化键互证[排 character_deaths 自证]/npc_actions 涉及·_narrativeDeathSourced)。主动致死/暴力殉难/含本局
      //   具体事由(战殁/奉旨赐死/被斩)=active·照常落。★宁漏勿误杀：非 bare 或有任一源即放行。拒写降级=转弱自查纸条+console 留痕·不静默丢弃。
      try {
        var _c1bkt = validators;
        var _c1classify = _c1bkt && _c1bkt._classifyStructuredDeathKind;
        var _c1sourced = _c1bkt && _c1bkt._narrativeDeathSourced;
        if (_c1classify && _c1sourced && _c1classify(d.reason) === 'bare' &&
            // char_updates can be the very row from which this death was synthesized,
            // including on another preflight pass. A character patch is not independent evidence.
            !_c1sourced(G, aiOutput, ch, { excludeStructuredKeys: ['character_deaths', 'char_updates'] })) {
          console.warn('[preflight/character_deaths] 无源孤立结构化死亡·不落库(疑 AI 史实幻觉·转弱自查纸条留痕): ' + d.name + ' ← 「' + String(d.reason).slice(0, 40) + '」');
          return _tmGateReason('character_deaths', '无源孤立结构化死亡(疑史实幻觉·bare 死因无任何源头): ' + d.name + '·死因「' + String(d.reason).slice(0, 30) + '」', d);
        }
      } catch (_c1e) {}
      return true;
    });

    var rosterBatch = factionBatch(global.TM.AIChange.Narrative.factionRoster);
    keepArray('faction_create', 'faction_create', function(fc) {
      if (!fc || !fc.name) return _tmGateReason('faction_create', 'missing name', fc);
      var fcRes = _tmResolveFaction(G, fc.name);
      if (fcRes && fcRes.active) return _tmGateReason('faction_create', 'duplicate active faction: ' + fc.name, fc);
      if (fcRes && !fcRes.active) _tmPushAIWeakHint('faction_create', 'faction name seems known outside active roster: ' + fc.name, fc, fcRes);
      if (!(fc.reason || fc.triggerEvent || fc.origin || fc.parentFaction)) return _tmGateReason('faction_create', 'missing reason/trigger: ' + fc.name, fc);
      var error = rosterBatch.create(fc);
      return error ? _tmGateReason('faction_create', error, fc) : true;
    });

    keepArray('party_create', 'party_create', function(pc) {
      if (!pc || !pc.name) return _tmGateReason('party_create', 'missing name', pc);
      if ((G.parties || []).some(function(p) { return p && p.name === pc.name; })) return _tmGateReason('party_create', 'duplicate active party: ' + pc.name, pc);
      if (!canonicalLeaderFields(pc, ['leader','head','newLeader','new_leader','leaderName','leader_name','ruler'], 'leader', 'party_create').ok) return false;
      return true;
    });

    keepArray('party_splinter', 'party_splinter', function(sp) {
      if (!sp || !sp.parent || !sp.newName) return _tmGateReason('party_splinter', 'missing parent/newName', sp);
      if (!(G.parties || []).some(function(p) { return p && p.name === sp.parent; })) return _tmGateReason('party_splinter', 'parent party not active: ' + sp.parent, sp);
      if (!canonicalLeaderFields(sp, ['newLeader','new_leader','leader','head','leaderName','leader_name','ruler'], 'newLeader', 'party_splinter').ok) return false;
      return true;
    });

    (Array.isArray(aiOutput.faction_events) ? aiOutput.faction_events : []).forEach(function(fe) {
      var gate = canonicalLeaderFields(fe, ['newLeader','new_leader','leader','head','leaderName','leader_name','ruler'], 'newLeader', 'faction_events');
      if (gate.present && !gate.ok) blocked++;
    });
    (Array.isArray(aiOutput.party_changes) ? aiOutput.party_changes : []).forEach(function(pc) {
      var gate = canonicalLeaderFields(pc, ['new_leader','newLeader','leader','head','leaderName','leader_name','ruler'], 'new_leader', 'party_changes');
      if (gate.present && !gate.ok) blocked++;
    });
    (Array.isArray(aiOutput.party_updates) ? aiOutput.party_updates : []).forEach(function(pu) {
      if (!pu || !pu.updates || typeof pu.updates !== 'object' || Array.isArray(pu.updates)) return;
      var gate = canonicalLeaderFields(pu.updates, ['leader','head','newLeader','new_leader','leaderName','leader_name','ruler'], 'leader', 'party_updates');
      if (gate.present && !gate.ok) blocked++;
    });

    keepArray('faction_succession', 'faction_succession', function(sc) {
      var factionRef = sc && (sc.factionId || sc.faction);
      var leaderRef = sc && (sc.newLeaderId || sc.newLeader);
      if (!sc || !factionRef || !leaderRef) return _tmGateReason('faction_succession', 'missing factionId/faction or newLeaderId/newLeader', sc,
        'missing-required-field', ['factionId','faction','newLeaderId','newLeader']);
      if (_tmReferencesPendingFaction(aiOutput, factionRef)) return _tmGateReason('faction_succession', 'faction succession executes before faction_create; defer it to a later turn', sc, 'batch-dependency-order-unsupported');
      // 稳定 ID 是权威；旧档只有姓名时仅允许唯一命中一次并立即迁移回 ID。
      // 显式 *Id 字段绝不降级为姓名匹配，避免同名势力/人物误中数组首项。
      var facResult = _tmResolveStableOrUniqueIdentity(G.facs || [], sc.factionId, sc.faction);
      if (!facResult.entity) return _tmGateReason('faction_succession', 'faction identity rejected: ' + factionRef, sc,
        facResult.code === 'ambiguous-reference' ? 'ambiguous-reference' : 'faction-not-found', ['factionId','faction']);
      var fac = facResult.entity;
      if (fac.id == null || !String(fac.id).trim()) return _tmGateReason('faction_succession', 'faction has no stable id: ' + factionRef, sc, 'stable-id-missing', ['factionId','faction']);
      var leaderResult = _tmResolveStableOrUniqueIdentity(G.chars || [], sc.newLeaderId, sc.newLeader);
      if (!leaderResult.entity) return _tmGateReason('faction_succession', 'newLeader identity rejected: ' + leaderRef, sc,
        leaderResult.code === 'ambiguous-reference' ? 'ambiguous-reference' : 'character-not-found', ['newLeaderId','newLeader']);
      var leader = leaderResult.entity;
      if (leader.id == null || !String(leader.id).trim()) return _tmGateReason('faction_succession', 'newLeader has no stable id: ' + leaderRef, sc, 'stable-id-missing', ['newLeaderId','newLeader']);
      if (leader.alive === false || leader.dead === true) return _tmGateReason('faction_succession', 'newLeader is dead: ' + leaderRef, sc);
      // sc 是 AI 的继统事件载荷，不是人物/军队成员关系对象；这里只归一化引用，
      // 不触碰任何运行态 entity.faction（后者必须走 FactionMembership API）。
      Object.assign(sc, {
        factionId:String(fac.id),
        faction:String(fac.name || fac.id),
        newLeaderId:String(leader.id),
        newLeader:String(leader.name || leader.id)
      });
      return true;
    });

    keepArray('faction_dissolve', 'faction_dissolve', function(fd) {
      // 单笔和批预检都用同一份名册与 _tmIsPlayerFaction，含旧档只记编号的玩家方。
      var error = rosterBatch.dissolve(fd);
      return error ? _tmGateReason('faction_dissolve', error, fd) : true;
    });

    keepArray('office_assignments', 'office_assignments', function(oa) {
      if (!oa || !oa.name) return _tmGateReason('office_assignments', 'missing name', oa);
      var oaRes = _tmResolveChar(G, oa.name);
      if (!oaRes) return _tmWeakEntityHint('office_assignments', 'char seems not in current known lists: ' + oa.name, oa, oaRes);
      if (!oaRes.active) _tmPushAIWeakHint('office_assignments', 'char seems known but not active roster: ' + oa.name, oa, oaRes);
      var action = String(oa.action || 'appoint').toLowerCase();
      if (/兼/.test(String(oa.action || ''))) action = 'appoint';
      if (action === 'concurrent') action = 'appoint';
      if ((action === 'appoint' || action === 'transfer') && !oa.post) return _tmGateReason('office_assignments', 'missing post: ' + oa.name, oa);
      return true;
    });

    keepArray('fiscal_adjustments', 'fiscal_adjustments', function(fa) {
      if (!fa || !fa.target || !fa.kind) return _tmGateReason('fiscal_adjustments', 'missing target/kind', fa);
      // ★ 落库契约硬化刀②(2026-07-16·居平内帑案悬案)：闸前先做中文→canonical 归一·归一后再过白名单。
      //   此前白名单只认英文 guoku/neitang/province:/income/expense·AI 写中文别名(内帑/国库/太仓/收入/支出…)
      //   的 fiscal 条目在 preflight 即被剔·而下游 applier(fiscal_adjustments 容差归一段)本能吃这些别名
      //   (2026-06-02 bug A 修)——preflight 比消费端更严=好账被冤杀。此处归一「仅供闸判定」·不 mutate fa
      //   (留存条目由 applier 再归一)。真垃圾 target/kind 归一落空照剔。别名表镜像见上方 _faNormTargetForGate 注释。
      var _gateKind = _faNormKindForGate(fa.kind);
      if (_gateKind !== 'income' && _gateKind !== 'expense') return _tmGateReason('fiscal_adjustments', 'invalid kind: ' + fa.kind, fa);
      var fiscalAction = String(fa.action || fa.op || 'add').toLowerCase();
      if (fiscalAction === 'modify' || fiscalAction === 'set') fiscalAction = 'update';
      if (fiscalAction === 'delete' || fiscalAction === 'disable' || fiscalAction === 'cancel') fiscalAction = 'stop';
      if (fiscalAction !== 'stop' && fiscalAction !== 'remove' && !(parseFloat(fa.amount) > 0)) return _tmGateReason('fiscal_adjustments', 'invalid amount', fa);
      if (!_faNormTargetForGate(fa.target)) {
        return _tmGateReason('fiscal_adjustments', 'invalid target: ' + fa.target, fa);
      }
      return true;
    });

    if (aiOutput.battleResult) {
      var br = aiOutput.battleResult;
      var winnerRef = br.winnerFactionId || br.winnerFaction || br.winner;
      var loserRef = br.loserFactionId || br.loserFaction || br.loser;
      if (!winnerRef || !loserRef) {
        _tmGateReason('battleResult', 'missing winner/loser faction reference', br);
        delete aiOutput.battleResult;
        blocked++;
      } else if (_tmReferencesPendingFaction(aiOutput, winnerRef) || _tmReferencesPendingFaction(aiOutput, loserRef)) {
        _tmGateReason('battleResult', 'battleResult executes before faction_create; defer battles involving a newly created faction', br, 'batch-dependency-order-unsupported');
        delete aiOutput.battleResult;
        blocked++;
      } else {
        var battleFailures = Array.isArray(_tmPreflightCollector) ? _tmPreflightCollector : [];
        // 民变的军（民变案起事立的，军上势力写「民变」）还不是势力：这一方认参战的军，跟战果写口同一条规矩（MilitarySystems.battleBandSide）
        var military = global.MilitarySystems || (global.TM && global.TM.MilitarySystems), bandSides = {};
        var bandSide = function(ref) {
          if (!military || typeof military.battleBandSide !== 'function' || !military.battleBandSide(ref, br, G)) return null;
          return bandSides[ref] || (bandSides[ref] = { id: String(ref), name: String(ref) });
        };
        var winner = bandSide(winnerRef) || _tmStrictIdentity(G.facs, winnerRef, 'faction', 'battleResult', null, battleFailures, {
          identityFields:['winnerFactionId', 'winnerFaction', 'winner']
        });
        var loser = bandSide(loserRef) || _tmStrictIdentity(G.facs, loserRef, 'faction', 'battleResult', null, battleFailures, {
          identityFields:['loserFactionId', 'loserFaction', 'loser']
        });
        if (!winner || !loser || winner === loser) {
          if (winner && loser && winner === loser) {
            var sameFailure = { field:'battleResult', index:null, code:'battle-factions-identical', target:String(winner.id || winner.name || ''), retryable:false, reason:'battle winner and loser must be different factions', item:br };
            if (Array.isArray(_tmPreflightCollector)) _tmPreflightCollector.push(sameFailure);
            else _tmGateReason('battleResult', sameFailure.reason, br, sameFailure.code);
          } else if (!Array.isArray(_tmPreflightCollector)) {
            _tmGateReason('battleResult', 'winner/loser faction must resolve uniquely in the current world', br, 'faction-not-found');
          }
          delete aiOutput.battleResult;
          blocked++;
        } else {
          br.winnerFactionId = String(winner.id || winner.name || winnerRef);
          br.loserFactionId = String(loser.id || loser.name || loserRef);
          br.winnerFaction = String(winner.name || winner.id || winnerRef);
          br.loserFaction = String(loser.name || loser.id || loserRef);
        }
      }
    }

    if (blocked > 0 && _tmPreflightSideEffects) {
      try { if (typeof global.recordAIDiagnostic === 'function') global.recordAIDiagnostic('write_gate_summary', { blocked: blocked, source: opts.source || '' }); } catch(_) {}
    }
    return aiOutput;
  }

  function _tmCloneWriteback(value, seen) {
    if (value == null || typeof value !== 'object') return value;
    seen = seen || (typeof WeakMap === 'function' ? new WeakMap() : null);
    if (seen && seen.has(value)) return seen.get(value);
    var out = Array.isArray(value) ? [] : {};
    if (seen) seen.set(value, out);
    Object.keys(value).forEach(function(key) { out[key] = _tmCloneWriteback(value[key], seen); });
    return out;
  }

  function _tmStrictIdentity(rows, ref, kind, field, index, failures, opts) {
    opts = opts || {};
    function fail(payload) {
      if (Array.isArray(opts.identityFields) && opts.identityFields.length) payload.identityFields = opts.identityFields.slice();
      failures.push(payload);
    }
    var raw = String(ref == null ? '' : ref).trim();
    if (!raw) {
      fail({ field: field, index: index, code: 'missing-required-field', target: '', retryable: true, reason: kind + ' reference is missing' });
      return null;
    }
    if (!Array.isArray(rows)) {
      fail({ field: field, index: index, code: kind + '-collection-unavailable', target: raw, retryable: false, reason: kind + ' collection is unavailable' });
      return null;
    }
    var byId = rows.filter(function(row) { return row && row.id != null && String(row.id).trim() === raw; });
    if (byId.length === 1) return byId[0];
    if (byId.length > 1) {
      fail({ field: field, index: index, code: 'ambiguous-reference', target: raw, retryable: true, reason: kind + ' id is not unique' });
      return null;
    }
    var byName = rows.filter(function(row) { return row && row.name != null && String(row.name).trim() === raw; });
    if (byName.length === 1) return byName[0];
    // 区划：落账处（applier 的 _findDivisionForAI）认「陕西省」「陕西承宣布政使司」这类去后缀相等的名字，
    // 预检要和落账用同一规矩，不然好账在预检就被剔（11-07）。只在精确名一个都没有时才放宽；有重名照旧报歧义。
    if (kind === 'region' && byName.length === 0) {
      var pathUtils = global.TM && global.TM.AIChange && global.TM.AIChange.PathUtils;
      var fuzzy = pathUtils && typeof pathUtils.findDivisionByNameFuzzy === 'function' ? pathUtils.findDivisionByNameFuzzy(global.GM, raw) : null;
      if (fuzzy) {
        var same = rows.filter(function(row) { return row && fuzzy.id != null && row.id != null && String(row.id) === String(fuzzy.id); });
        return same.length ? same[0] : fuzzy;
      }
    }
    fail({
      field: field,
      index: index,
      code: byName.length > 1 ? 'ambiguous-reference' : kind + '-not-found',
      target: raw,
      retryable: true,
      reason: byName.length > 1 ? kind + ' name is ambiguous; use stable id' : kind + ' is not in the current world'
    });
    return null;
  }

  function _tmWalkOfficeNodes(nodes, out) {
    if (!Array.isArray(nodes)) return;
    nodes.forEach(function(node) {
      if (!node || typeof node !== 'object') return;
      out.push(node);
      if (Array.isArray(node.subs)) _tmWalkOfficeNodes(node.subs, out);
      if (Array.isArray(node.children)) _tmWalkOfficeNodes(node.children, out);
      if (Array.isArray(node.positions)) _tmWalkOfficeNodes(node.positions, out);
    });
  }

  function _tmStrictOfficeExists(G, ref) {
    var raw = String(ref == null ? '' : ref).trim();
    if (!raw) return false;
    var nodes = [];
    _tmWalkOfficeNodes(G && G.officeTree, nodes);
    var posts = raw.split(/[、,·\s]+/).filter(Boolean);
    return nodes.some(function(node) {
      return [node.id, node.name, node.title, node.position, node.officialTitle].some(function(value) {
        return value != null && String(value).trim() === raw;
      });
    }) || posts.length > 0 && posts.every(function(post) {
      // The appointment sink also supports existing local office types and
      // qualified names; preflight must use the same contract as that sink.
      return !!core._findOfficePos(Array.isArray(G && G.officeTree) ? G.officeTree : [], post) || core._isKnownOfficeType(G, post);
    });
  }

  function _tmStrictRegionRows(G) {
    var rows = [];
    var seen = [], identities = new Set();
    function add(row) {
      if (!row || typeof row !== 'object' || seen.indexOf(row) >= 0) return;
      seen.push(row);
      // regionMap and adminHierarchy contain mirrors of the same division.
      // Different IDs (or conflicting names for one ID) remain ambiguous.
      var identity = row.id != null && row.name != null ? JSON.stringify([String(row.id), String(row.name)]) : null;
      if (identity === null || !identities.has(identity)) rows.push(row);
      if (identity !== null) identities.add(identity);
      if (Array.isArray(row.children)) row.children.forEach(add);
      if (Array.isArray(row.subs)) row.subs.forEach(add);
      if (Array.isArray(row.divisions)) row.divisions.forEach(add);
    }
    var map = G && (G.mapData || G.map);
    if (map && Array.isArray(map.regions)) map.regions.forEach(add);
    if (G && G.regionMap && typeof G.regionMap === 'object') Object.keys(G.regionMap).forEach(function(key) { add(G.regionMap[key]); });
    if (G && G.adminHierarchy && typeof G.adminHierarchy === 'object') Object.keys(G.adminHierarchy).forEach(function(key) { add(G.adminHierarchy[key]); });
    return rows;
  }

  function _tmValidateFiniteFields(root, path, failures, seen) {
    if (!root || typeof root !== 'object') return;
    seen = seen || (typeof WeakSet === 'function' ? new WeakSet() : null);
    if (seen && seen.has(root)) return;
    if (seen) seen.add(root);
    Object.keys(root).forEach(function(key) {
      var value = root[key];
      var nextPath = path ? path + '.' + key : key;
      if (typeof value === 'number' && !Number.isFinite(value)) {
        failures.push({ field: nextPath, index: null, code: 'invalid-numeric-value', target: nextPath, retryable: true, reason: 'numeric writeback value must be finite' });
      } else if (value && typeof value === 'object') {
        _tmValidateFiniteFields(value, nextPath, failures, seen);
      }
    });
  }

  /**
   * 对 detached AI 输出执行严格预检。旧 preflight 的“剔除坏项后继续”仅保留给
   * 兼容调用；主回合使用本入口，任何剔除或弱引用都转成结构化失败。
   */
  function _validateIdentityAgreement(G, output, failures) {
    function check(field, list, ids, names) {
      (Array.isArray(output[field]) ? output[field] : []).forEach(function(item,index) {
        if (!item || !Array.isArray(list)) return;
        var anchors = ids.map(function(k) { return item[k]; }).filter(function(v) { return v != null && String(v).trim(); }).map(function(v) {
          var matches = list.filter(function(row) { return row && String(row.id) === String(v).trim(); });
          return matches.length === 1 ? matches[0] : null;
        }).filter(Boolean);
        if (!anchors.length) return;
        var entity=anchors[0], conflict=anchors.some(function(row) { return row !== entity; });
        names.forEach(function(k) {
          if (item[k] == null || !String(item[k]).trim()) return;
          var accepted = [entity.id,entity.name].concat(Array.isArray(entity.aliases)?entity.aliases:[]).map(String);
          if (accepted.indexOf(String(item[k]).trim()) < 0) conflict=true;
        });
        if (conflict) failures.push({field:field,index:index,code:'conflicting-identity',target:entity.id,reason:'stable identity conflicts with another supplied identity',retryable:false});
      });
    }
    ['char_updates','appointments','office_assignments','personnel_changes'].forEach(function(f) { check(f,G.chars,['characterId','charId'],['name','charName','character']); });
    ['faction_updates','faction_dissolve','faction_succession'].forEach(function(f) { check(f,G.facs,['factionId','id'],['name','faction']); });
    check('faction_succession',G.chars,['newLeaderId'],['newLeader']);
  }
  function _normalizeCharacterUpdateAliases(output, failures) {
    (Array.isArray(output.char_updates) ? output.char_updates : []).forEach(function(row,index) {
      if (!row || row.changes == null) return;
      var a=row.changes, b=row.updates;
      if (typeof a !== 'object' || Array.isArray(a) || b != null && (typeof b !== 'object' || Array.isArray(b))) {
        failures.push({field:'char_updates',index:index,code:'invalid-update-shape',retryable:false,reason:'changes/updates must be objects'}); return;
      }
      var merged=Object.assign({}, a, b || {}), conflict=Object.keys(a).some(function(k) { return b && Object.prototype.hasOwnProperty.call(b,k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]); });
      if (conflict) failures.push({field:'char_updates',index:index,code:'conflicting-update-fields',retryable:false,reason:'changes and updates disagree'});
      else { row.updates=merged; delete row.changes; }
    });
  }
  function validateAIWriteBackBatch(aiOutput, opts) {
    opts = opts || {};
    var G = global.GM;
    var failures = [];
    if (!G || typeof G !== 'object' || !aiOutput || typeof aiOutput !== 'object' || Array.isArray(aiOutput)) {
      return { ok: false, output: null, failures: [{ field: '', index: null, code: 'invalid-writeback-batch', target: '', retryable: false, reason: 'GM and AI writeback must be objects' }] };
    }
    _validateIdentityAgreement(G, aiOutput, failures);
    var detached = _tmCloneWriteback(aiOutput);
    _normalizeCharacterUpdateAliases(detached, failures);
    _normalizeFiscalAltShape(detached);
    var previousCollector = _tmPreflightCollector;
    var previousSideEffects = _tmPreflightSideEffects;
    var previousContext = _tmPreflightContext;
    _tmPreflightCollector = failures;
    _tmPreflightSideEffects = false;
    _tmPreflightContext = null;
    try {
      var deathNormalization = normalizeAIWriteBackDeaths(detached, { source: opts.source || 'strict-preflight', deferDeaths: true });
      (deathNormalization.failed || []).forEach(function(failure) {
        failures.push({ field: 'char_updates', index: failure.index, code: 'invalid-character-death', target: failure.char_update || '', retryable: true, reason: failure.reason || 'invalid character death' });
      });
      preflightAIWriteBack(detached, { source: opts.source || 'strict-preflight' });
    } finally {
      _tmPreflightCollector = previousCollector;
      _tmPreflightSideEffects = previousSideEffects;
      _tmPreflightContext = previousContext;
    }

    function validateRefs(field, rows, kind, refOf, extra) {
      (Array.isArray(detached[field]) ? detached[field] : []).forEach(function(item, index) {
        var ref = refOf(item || {});
        var entity = _tmStrictIdentity(rows, ref, kind, field, index, failures);
        if (entity && extra) extra(item, entity, index);
      });
    }
    validateRefs('appointments', G.chars, 'character', function(item) { return item.characterId || item.charId || item.charName; }, function(item, entity, index) {
      if (entity.alive === false || entity.dead === true) failures.push({ field: 'appointments', index: index, code: 'target-not-living', target: entity.id || entity.name, retryable: true, reason: 'appointment target is not living' });
      var action = String(item.action || '').toLowerCase();
      var post = action === 'transfer' ? item.toPosition : item.position;
      if ((action === 'appoint' || action === 'transfer') && !_tmStrictOfficeExists(G, post)) failures.push({ field: 'appointments', index: index, code: 'office-not-found', target: post || '', retryable: true, reason: 'office position is not declared in current office tree' });
    });
    (Array.isArray(detached.char_updates) ? detached.char_updates : []).forEach(function(item, index) {
      item = item || {};
      var resolved = global.TM.AIChange.PathUtils.resolveLivingCharacter(G, item.characterId, item.charId, item.name);
      if (!resolved.entity) failures.push({
        field: 'char_updates', index: index, code: resolved.code, target: resolved.target,
        retryable: resolved.code !== 'conflicting-identity' && resolved.code !== 'target-not-living',
        reason: resolved.code === 'ambiguous-reference' ? 'character name or id is ambiguous; use a unique stable id' : 'char_updates requires an existing living character'
      });
    });
    validateRefs('office_assignments', G.chars, 'character', function(item) { return item.characterId || item.charId || item.name; }, function(item, entity, index) {
      var action = String(item.action || 'appoint').toLowerCase();
      if ((action === 'appoint' || action === 'transfer' || action === 'concurrent') && !_tmStrictOfficeExists(G, item.post)) failures.push({ field: 'office_assignments', index: index, code: 'office-not-found', target: item.post || '', retryable: true, reason: 'office position is not declared in current office tree' });
    });
    validateRefs('personnel_changes', G.chars, 'character', function(item) { return item.characterId || item.charId || item.name; });
    (Array.isArray(detached.faction_updates) ? detached.faction_updates : []).forEach(function(item, index) {
      var ref = item && (item.factionId || item.id || item.name);
      if (_tmReferencesPendingFaction(detached, ref)) {
        failures.push({
          field:'faction_updates', index:index, code:'batch-dependency-order-unsupported', target:String(ref || ''), retryable:false,
          reason:'faction_updates execute before faction_create; put initial fields in faction_create or defer the update', item:item
        });
        return;
      }
      _tmStrictIdentity(G.facs, ref, 'faction', 'faction_updates', index, failures);
      if (item && global.TM.AIChange.PathUtils.managedFactionWrite('facs.0', item.updates, 'semantic')) {
        failures.push({field:'faction_updates',index:index,code:'faction-managed-write',target:String(ref),
          retryable:false, reason:'势力身份与外交事实须走专用命令',item:item});
      }
    });
    validateRefs('faction_dissolve', G.facs, 'faction', function(item) { return item.factionId || item.id || item.name; });

    var regionRows = _tmStrictRegionRows(G);
    ['region_updates', 'population_adjustments', 'central_local_actions', 'environment_actions'].forEach(function(field) {
      (Array.isArray(detached[field]) ? detached[field] : []).forEach(function(item, index) {
        var ref = item && (item.regionId || item.region_id || item.region || item.targetRegion || item.target);
        if (ref) _tmStrictIdentity(regionRows, ref, 'region', field, index, failures);
      });
    });
    _tmValidateFiniteFields(detached, '', failures);

    var unique = [];
    var seenFailures = Object.create(null);
    failures.forEach(function(failure) {
      var key = _tmWritebackFailureKey(failure);
      if (!seenFailures[key]) { seenFailures[key] = true; unique.push(failure); }
    });
    var verdict = { ok: unique.length === 0, output: detached, failures: unique };
    if (!verdict.ok && opts.prune === true) verdict.pruned = _tmPruneAndRevalidate(detached, unique, opts);
    return verdict;
  }

  function _tmWritebackFailureKey(failure) {
    return [failure && failure.field, failure && failure.index, failure && failure.code, failure && failure.target, failure && failure.reason].join('|');
  }

  /**
   * 逐条落账用：把严格预检点名的坏条目从批里剔掉，其余条目留着照常落地。
   * - 定位得到条目（数组字段 + 下标，或带着条目本身）：只剔这一条。
   * - 字段在批里但定位不到条目：剔掉这个字段。
   * - 批里没有这个字段（多是由别的字段推出来的条目）：没有可剔的，记下来；落地时 applier
   *   自带的预检还会把它挡掉。
   * - 整批形状坏了（invalid-writeback-batch）：致命，整批不落。
   */
  function _tmPruneWritebackFailures(output, failures) {
    var drops = Object.create(null), dropped = [], fatal = [];
    (failures || []).forEach(function(failure) {
      if (!failure || failure.code === 'invalid-writeback-batch') { fatal.push(failure); return; }
      // Death preflight already filtered these rows. Its original index no longer points at the same row.
      if (failure.alreadyPruned) { dropped.push(Object.assign({ droppedBy: 'strict-preflight' }, failure)); return; }
      var field = String(failure.field || ''), index = Number.isInteger(failure.index) ? failure.index : null;
      var dot = field.indexOf('.');
      if (dot > 0) {
        var rest = field.slice(dot + 1).split('.');
        field = field.slice(0, dot);
        if (index === null && /^\d+$/.test(rest[0])) index = Number(rest[0]);
      }
      var value = field ? output[field] : undefined;
      if (value == null || typeof value !== 'object') {
        dropped.push(Object.assign({ droppedBy: 'strict-preflight', unlocated: true }, failure));
        return;
      }
      if (Array.isArray(value) && index === null && failure.item) {
        var at = value.indexOf(failure.item);
        if (at >= 0) index = at;
      }
      var plan = drops[field] || (drops[field] = { whole: false, indexes: Object.create(null) });
      if (!Array.isArray(value) || index === null || index < 0 || index >= value.length) plan.whole = true;
      else plan.indexes[index] = true;
      dropped.push(Object.assign({ droppedBy: 'strict-preflight' }, failure, {
        field: field,
        index: index,
        item: failure.item || (Array.isArray(value) && index !== null ? value[index] : null)
      }));
    });
    if (fatal.length) return { ok: false, fatal: fatal, dropped: [] };
    var next = _tmCloneWriteback(output);
    Object.keys(drops).forEach(function(field) {
      var plan = drops[field];
      if (plan.whole) {
        if (Array.isArray(next[field])) next[field] = [];
        else delete next[field];
        return;
      }
      next[field] = next[field].filter(function(_, i) { return !plan.indexes[i]; });
    });
    return { ok: true, output: next, dropped: dropped };
  }

  // 剔完再验：剔掉一条可能让别的条目失去依托（如更新引用了被剔的新建项），最多再剔几轮。
  // 定位不到的失败只记一次，不因它反复出现而判整批不过。
  function _tmPruneAndRevalidate(output, failures, opts) {
    var dropped = [], current = output, pending = failures, unlocated = Object.create(null);
    for (var round = 0; round < 4; round++) {
      var cut = _tmPruneWritebackFailures(current, pending);
      if (!cut.ok) return { ok: false, output: null, dropped: dropped, failures: cut.fatal };
      cut.dropped.forEach(function(entry) {
        if (entry.unlocated) {
          var key = _tmWritebackFailureKey(entry);
          if (unlocated[key]) return;
          unlocated[key] = true;
        }
        dropped.push(entry);
      });
      var again = validateAIWriteBackBatch(cut.output, { source: (opts && opts.source || 'strict-preflight') + ':pruned' });
      pending = again.failures.filter(function(failure) { return !unlocated[_tmWritebackFailureKey(failure)]; });
      if (!pending.length) return { ok: true, output: again.output, dropped: dropped, failures: [] };
      current = again.output;
    }
    return { ok: false, output: null, dropped: dropped, failures: pending };
  }

  function _applyBattleResult(G, aiOutput, applied) {
    if (!G || !aiOutput || !aiOutput.battleResult) return;
    var api = global.MilitarySystems || (global.TM && global.TM.MilitarySystems);
    if (!api || typeof api.applyBattleResult !== 'function') {
      if (applied && applied.failed) applied.failed.push({ battleResult: true, reason: 'MilitarySystems missing' });
      return;
    }
    var r = api.applyBattleResult(aiOutput.battleResult, G);
    if (r && r.deferred) {
      aiOutput.battleResult._applierAftermathPending = true; // 随队列/存档保留，最终结算再给军功与败将涟漪
      if (applied) { applied.semantic = applied.semantic || {}; applied.semantic.battleResultDeferred = 1; }
      return; // 待玩家裁决不是写入失败，也不可提前发胜仗奖励
    }
    if (r && r.duplicate && arguments[3] !== r.result) return; // 只允许真实结算回调补一次后效，重试不重复加皇威
    if (r && r.ok) {
      if (r.result) r.result._mainWriteback = true; // 主推演报的仗：军事子调用换编号再报同一仗时认它（MilitarySystems.consumeBattleResults）
      if (applied) {
        if (!applied.semantic) applied.semantic = {};
        applied.semantic.battleResult = 1;
      }
      if (!G._turnReport) G._turnReport = [];
      G._turnReport.push({
        type: 'battleResult',
        battleId: r.result && r.result.battleId,
        winner: r.result && r.result.winner,
        loser: r.result && r.result.loser,
        turn: G.turn || 0
      });

      // 标记败方主帅(幸存败将)·供 NPC 战败涟漪反应(_npcDefeatRipple)。阵亡者 alive=false·走死亡涟漪不在此标。
      try {
        var _cfBR = aiOutput.battleResult.commanderFate;
        if (_cfBR && _cfBR.name && /败|挫|溃|defeat|rout|擒|俘|captur|surrender|降|逃|escap|伤|wound/i.test(String(_cfBR.outcome || ''))) {
          var _cfChBR = (G.chars || []).find(function(c){ return c && c.name === _cfBR.name; });
          if (_cfChBR && _cfChBR.alive !== false) { _cfChBR._defeatTurn = G.turn || 0; _cfChBR._defeatReason = String(_cfBR.outcome || '战败'); }
        }
      } catch (_dfBR) {}

      // P-5TK 第二刀：玩家方军胜 → 皇威加分（病根②：军功此前几乎不接皇威，金州/喜峰口胜仗皇威累计≈0）
      // 确定性管「赢了必加 + 护栏 + 保守保底（防面板纹丝不动）」；量优先 AI(battleResult.huangweiDelta)，AI 没吐才走保底
      try {
        var _AE5TK = global.AuthorityEngines || (global.TM && global.TM.AuthorityEngines);
        if (_AE5TK && typeof _AE5TK.adjustHuangwei === 'function') {
          var _winId5TK = String(aiOutput.battleResult.winnerFactionId || aiOutput.battleResult.winnerFaction || aiOutput.battleResult.winner || (r.result && r.result.winner) || '').trim();
          // 宁漏不误：在 G.facs 按 name/id 找到 winner 对应势力、确认 isPlayer 才加；拿不准就不加（绝不给敌胜误涨皇威）
          var _winFac5TK = _winId5TK ? (G.facs || []).find(function(f){ return f && (f.name === _winId5TK || f.id === _winId5TK); }) : null;
          var _P5TK = (typeof window !== 'undefined' && window.P) || (typeof global !== 'undefined' && global.P) || null;
          var _pName5TK = (_P5TK && _P5TK.playerInfo && _P5TK.playerInfo.factionName) || '';
          var _isPlayerWin5TK = !!(_winFac5TK && _winFac5TK.isPlayer) || (!!_pName5TK && _winId5TK === _pName5TK);
          if (_isPlayerWin5TK) {
            var P5TK_HW_WIN_BASE = 2;   // 军胜皇威保底加分（AI 未吐量时兜底·可调）
            var P5TK_HW_WIN_CAP = 8;    // 单场皇威加分护栏上限（防 AI 吐爆表·可调）
            var _aiHw5TK = Number(aiOutput.battleResult.huangweiDelta);
            var _hwGain5TK = (isFinite(_aiHw5TK) && _aiHw5TK > 0) ? Math.min(_aiHw5TK, P5TK_HW_WIN_CAP) : P5TK_HW_WIN_BASE;
            if (_hwGain5TK > 0) {
              var _hwR5TK = _AE5TK.adjustHuangwei('militaryVictory', _hwGain5TK, '玩家方军胜·' + _winId5TK + '（P-5TK 军功接皇威）');
              if (applied) {
                if (!applied.semantic) applied.semantic = {};
                applied.semantic.huangweiMilitaryVictory = (_hwR5TK && _hwR5TK.delta) || _hwGain5TK;
              }
            }
          }
        }
      } catch (_e5TK) {}
    } else if (applied && applied.failed) {
      applied.failed.push({ battleResult: true, reason: r && r.reason });
    }
  }

  // 赤字深度等级：返回 tier 对应的惩罚倍率（越深越重）
  function _deficitTier(amount, scaleMoney) {
    var deep = Math.abs(amount);
    var pct = deep / Math.max(1, scaleMoney);
    if (pct < 0.1) return { tier: 1, label: '微亏', mult: 1 };       // <10%
    if (pct < 0.3) return { tier: 2, label: '告急', mult: 2 };        // 10-30%
    if (pct < 0.8) return { tier: 3, label: '空虚', mult: 4 };        // 30-80%
    if (pct < 2) return { tier: 4, label: '债台高筑', mult: 7 };      // 80-200%
    return { tier: 5, label: '民穷财尽', mult: 12 };                   // >200%
  }

  function _applyFiscalDeficitPenalties(G) {
    if (!G) return;
    var pens = [];
    // 规模参考：用岁入作 baseline（无则 fallback）
    var monthIn = (G.guoku && (G.guoku.monthlyIncome || G.guoku.turnIncome)) || 100000;
    var scaleMoney = Math.max(100000, monthIn * 12);   // 年入作比例基准
    var scaleGrain = Math.max(50000, (G.guoku && G.guoku.monthlyGrainIncome || 10000) * 12);
    var scaleCloth = Math.max(20000, (G.guoku && G.guoku.monthlyClothIncome || 5000) * 12);

    function checkTreasury(targetName, targetObj) {
      if (!targetObj) return;
      var checks = [
        { res:'money', scale:scaleMoney, label:'银' },
        { res:'grain', scale:scaleGrain, label:'粮' },
        { res:'cloth', scale:scaleCloth, label:'布' }
      ];
      checks.forEach(function(ck){
        var v = Number(targetObj[ck.res]);
        if (typeof v !== 'number' || isNaN(v) || v >= 0) return;
        var t = _deficitTier(v, ck.scale);
        pens.push({ target: targetName, resource: ck.res, label: ck.label, tier: t.tier, tierLabel: t.label, amount: v, mult: t.mult });
      });
    }
    checkTreasury('guoku', G.guoku);
    checkTreasury('neitang', G.neitang);
    if (pens.length === 0) return;

    // 汇总倍率（多项赤字累加·累加封顶 ×3）
    var totalMult = 0;
    pens.forEach(function(p){ totalMult += p.mult; });
    totalMult = Math.min(totalMult, 36);

    // 应用到各系统
    // 1) 皇威（真实值）
    if (!G._huangweiState) G._huangweiState = { index: 70 };
    var hwPenalty = Math.round(totalMult * 0.25);  // tier1:-0.25~ tier5:-3
    G._huangweiState.index = Math.max(0, (Number(G._huangweiState.index)||70) - hwPenalty);
    // 2) 民心
    if (!G._minxinState) G._minxinState = { index: 60 };
    var mxPenalty = Math.round(totalMult * 0.3);
    G._minxinState.index = Math.max(0, (Number(G._minxinState.index)||60) - mxPenalty);
    // 3) 动乱
    G.unrest = Math.min(100, (Number(G.unrest)||0) + Math.round(totalMult * 0.4));
    // 4) 吏治 (corruption 上升·越穷越腐)
    if (G._corruptionState) {
      G._corruptionState.index = Math.min(100, (Number(G._corruptionState.index)||0) + Math.round(totalMult * 0.15));
    }
    // 5) 军心（NPC 将领忠诚 -1~-3）—— 仅 tier3+ 才影响武将
    if (pens.some(function(p){return p.tier >= 3;}) && Array.isArray(G.chars)) {
      G.chars.forEach(function(c){
        if (!c || c.alive === false) return;
        var isMilitary = (c.military||0) > 60 || /\u519B|\u5C06|\u5E05|\u53F2/.test(c.officialTitle||'');
        if (isMilitary && typeof c.loyalty === 'number') {
          if (typeof global.adjustCharacterLoyalty === 'function') {
            global.adjustCharacterLoyalty(c, -Math.round(totalMult * 0.08), '\u56FD\u7528\u7A98\u8FEB\u5BFC\u81F4\u519B\u5FC3\u52A8\u6447', { source:'resource-deficit-military-loyalty', oncePerTurn:true });
          } else {
            c.loyalty = Math.max(0, c.loyalty - Math.round(totalMult * 0.08));
          }
        }
      });
    }
    // 6) 粮亏独立加成：饥荒事件概率 + 人口逃散
    var grainDef = pens.find(function(p){return p.resource==='grain' && p.tier>=2;});
    if (grainDef && G.population && G.population.national) {
      var fugitives = Math.round((G.population.national.mouths||0) * 0.002 * grainDef.mult);
      G.population.fugitives = (Number(G.population.fugitives)||0) + fugitives;
      G.population.national.mouths = Math.max(0, (G.population.national.mouths||0) - fugitives);
    }
    // 登记事件
    if (!G._turnReport) G._turnReport = [];
    G._turnReport.push({
      type: 'fiscal_deficit',
      penalties: pens,
      totalMult: totalMult,
      appliedTo: { huangwei: -hwPenalty, minxin: -mxPenalty, unrest: Math.round(totalMult*0.4), corruption: Math.round(totalMult*0.15) },
      turn: G.turn || 0
    });
    // 累计告警（连续赤字计数）
    if (!G._fiscalDeficitStreak) G._fiscalDeficitStreak = 0;
    G._fiscalDeficitStreak++;
    if (G._fiscalDeficitStreak >= 3) {
      // 持续 3+ 回合赤字：弹窗+重大告警
      if (typeof global.addEB === 'function') global.addEB('财政\u2757\u2757', '亏空继续 ' + G._fiscalDeficitStreak + ' 回合！皇威 -' + hwPenalty + ' 民心 -' + mxPenalty + ' 动乱+' + Math.round(totalMult*0.4));
    } else {
      if (typeof global.addEB === 'function') global.addEB('财政\u2757', '国库赤字！' + pens.map(function(p){return p.label+p.tierLabel;}).join('、') + ' \u2192 皇威-' + hwPenalty + ' 民心-' + mxPenalty);
    }
  }
  // 若连续两回合均未赤字·streak 归零（入口：某处定期重置）
  function _resetDeficitStreakIfHealthy(G) {
    if (!G) return;
    var anyDef = false;
    ['money','grain','cloth'].forEach(function(r){
      if (G.guoku && (Number(G.guoku[r])||0) < 0) anyDef = true;
      if (G.neitang && (Number(G.neitang[r])||0) < 0) anyDef = true;
    });
    if (!anyDef) G._fiscalDeficitStreak = 0;
  }
  // AI writeback validation and rollback transaction (split from the origin to keep the runtime shard bounded).
  var _AI_VALIDATOR_LOG_KEYS = [
    '_fiscalValidatorLog','_personnelValidatorLog','_militaryValidatorLog','_sentimentValidatorLog',
    '_populationValidatorLog','_officeValidatorLog','_warValidatorLog','_revoltValidatorLog',
    '_disasterValidatorLog','_diplomacyValidatorLog','_kejuValidatorLog','_partyValidatorLog',
    '_edictEffectValidatorLog','_courtCeremonyValidatorLog','_constructionValidatorLog','_omenValidatorLog',
    '_marriageBirthValidatorLog','_conspiracyValidatorLog','_currencyValidatorLog','_religionValidatorLog'
  ];

  function _captureValidatorBaseline(G) {
    var out = {};
    _AI_VALIDATOR_LOG_KEYS.forEach(function(key) { out[key] = new Set(Array.isArray(G && G[key]) ? G[key] : []); });
    return out;
  }

  function _isNarrativeEventScan(key) {return /^_?(war|revolt|disaster|diplomacy|keju|party|edictEffect|courtCeremony|construction|omen|marriageBirth|conspiracy|currency|religion)(ValidatorLog)?$/.test(key);}
  function _collectNarrativeReviews(G, baseline, opts) {
    var reviews=[];
    _AI_VALIDATOR_LOG_KEYS.filter(function(key){return _isNarrativeEventScan(key);}).forEach(function(key){
      var known=baseline[key] instanceof Set?baseline[key]:new Set();
      (Array.isArray(G&&G[key])?G[key]:[]).forEach(function(row){
        if(!row||known.has(row)||Number(row.turn||0)!==Number(G.turn||0))return;
        var fields=['warnings'];
        fields.forEach(function(field){(Array.isArray(row[field])?row[field]:row[field]?[row[field]]:[]).forEach(function(detail){reviews.push({validator:key,kind:'narrative-warning',field:field,detail:detail,samples:row.samples});});});
      });
    });return reviews;
  }
  // 人事、官职、钱粮三个校验器扫出的是怀疑（经过里写了、账里没有），不算写回失败、不撤回整批：
  //   它们自己逐条记回执交还 AI（2026-11-17·行1·推演稿 5.2 节「旧路径里它们曾让整批回滚，新路径里只触发一次退回」），
  //   这里不再收，免得一条怀疑记两遍，还记成「一致性校验未落地：未落地」这种 AI 看不懂的话。
  var _RECEIPT_VALIDATOR_KEYS = { _personnelValidatorLog: true, _officeValidatorLog: true, _fiscalValidatorLog: true };
  function _collectValidatorFailures(G, baseline, opts) {
    var failures = [];
    _AI_VALIDATOR_LOG_KEYS.forEach(function(key) {
      if (_RECEIPT_VALIDATOR_KEYS[key]) return;
      var known = baseline[key] instanceof Set ? baseline[key] : new Set();
      var rows = Array.isArray(G && G[key]) ? G[key].filter(function(row) { return !known.has(row); }) : [];
      rows.forEach(function(row) {
        if (!row || Number(row.turn || 0) !== Number((G && G.turn) || 0)) return;
        var details = [];
        // Narrative event scans are hypotheses, not proof that a state mutation failed.
        // Keep their warnings for review. Typed commands, identity checks, actual write
        // failures and quantified ledger discrepancies remain transaction failures.
        var fields = ['missing','skipped','errors'];
        var narrativeEventScan=_isNarrativeEventScan(key);
        if (!narrativeEventScan) fields.push('warnings');
        fields.forEach(function(field) {
          if (Array.isArray(row[field]) && row[field].length) details = details.concat(row[field]);
        });
        if (details.length) {
          var description=details.slice(0,3).map(function(detail){
            if(!detail||typeof detail!=='object')return String(detail);
            return String(detail.kind||detail.code||detail.reason||'未落地')+(detail.keyword?'（'+detail.keyword+'）':'')
              +(detail.mentioned!=null?'：叙事 '+detail.mentioned+'，已记录 '+(detail.structured==null?detail.adjusted:detail.structured):'');
          }).join('；');
          failures.push({ validator: key, field:key, code:'consistency-unlanded', reason: '一致性校验未落地：'+description, details: details.slice(0, 8), detailCount:details.length });
        }
      });
    });
    return failures;
  }

  function _runConsistencyValidator(applied, aiOutput, name, fn) {
    try {
      fn();
      return true;
    } catch (error) {
      var message = String(error && (error.message || error) || 'validator exception');
      if (window.TM && TM.errors && TM.errors.capture) TM.errors.capture(error, 'applier] ' + name + ' validator:');
      else console.warn('[applier] ' + name + ' validator:', error);
      if(error.fiscalPosting!==true&&_isNarrativeEventScan(name)) {
        if(!Array.isArray(applied.reviewRequired))applied.reviewRequired=[];
        applied.reviewRequired.push({validator:name,kind:'validator-exception',detail:{message:message}});
      } else if (error.fiscalPosting === true || aiOutput && aiOutput._strictValidation === true) {
        if (!Array.isArray(applied.failed)) applied.failed = [];
        applied.failed.push({ validator: name, reason: 'validator exception', details: [message] });
      }
      return false;
    }
  }
  function _refreshAIIndices(G, P0) {
    try {
      if (typeof global.buildIndices === 'function') global.buildIndices();
      else if (global.TM && global.TM.Indices && typeof global.TM.Indices.invalidate === 'function') global.TM.Indices.invalidate(G, P0);
    } catch (_) {
      try { if (global.TM && global.TM.Indices && typeof global.TM.Indices.invalidate === 'function') global.TM.Indices.invalidate(G, P0); } catch (_) {}
    }
  }

  var _GM_RUNTIME_KEYS = ['_postTurnJobs', '_postTurnDetachedJobs', '_indices', '_listeners'];
  var _GM_LAZY_KEYS = ['mapData', 'map'];
  var _P_RUNTIME_KEYS = ['scenario', '_indices'];
  var _P_LAZY_KEYS = [
    'scenarios', 'map', 'mapData', 'characters', 'factions', 'parties', 'classes',
    'variables', 'events', 'relations', 'items', 'rigidHistoryEvents', 'adminHierarchy'
  ];

  function _captureAIStateObject(obj, runtimeKeys, lazyKeys) {
    // Preserve runtime ownership before cloning; never detach properties from the live world.
    return createAtomicSnapshot(obj, runtimeKeys, lazyKeys);
  }

  function _restoreAIStateObject(target, snapshot) {
    if (snapshot && typeof snapshot.restore === 'function') {
      snapshot.restore(target);
      return;
    }
    Object.getOwnPropertyNames(target || {}).forEach(function(key) { try { delete target[key]; } catch (_) { /* 不可删属性跳过 */ } });
    Object.keys(snapshot.data || {}).forEach(function(key) { target[key] = snapshot.data[key]; });
    Object.keys(snapshot.descriptors || {}).forEach(function(key) {
      try { Object.defineProperty(target, key, snapshot.descriptors[key]); }
      catch (_) { if (Object.prototype.hasOwnProperty.call(snapshot.descriptors[key], 'value')) target[key] = snapshot.descriptors[key].value; }
    });
  }

  // 克隆快照不含嵌套对象上的只读视图。两册恢复后、索引重建前，由各域重新绑定；这里不迁移数据。
  function _restoreWorldViews(g) {
    var views = global.TM && global.TM.WorldRestoreViews;
    if (views) Object.keys(views).forEach(function(key) { views[key](g); });
  }

  function _commitAIStateObject(snapshot) {
    if (snapshot && typeof snapshot.commit === 'function') snapshot.commit();
  }

  function _validateAIResultState(G) {
    var failures = [];
    if (!G || typeof G !== 'object' || Array.isArray(G)) failures.push({ reason: 'GM must remain an object' });
    ['chars','facs','armies'].forEach(function(key) {
      if (G && Object.prototype.hasOwnProperty.call(G, key) && !Array.isArray(G[key])) failures.push({ path: key, reason: key + ' must remain an array' });
    });
    ['guoku','neitang'].forEach(function(key) {
      var box = G && G[key];
      if (!box) return;
      ['money','grain','cloth'].forEach(function(res) {
        if (Object.prototype.hasOwnProperty.call(box, res) && (typeof box[res] !== 'number' || !isFinite(box[res]))) {
          failures.push({ path: key + '.' + res, reason: 'fiscal scalar must be finite' });
        }
      });
    });
    return failures;
  }

  /**
   * AI 写回原子边界：所有 handler 只在可回滚草稿窗口内执行；任一显式失败、
   * validator 命中或全局形状破坏都恢复 GM/P 原状并返回 ok:false。
   */
  // The reviewer commits synchronous canonical tools as one transaction, after parallel inference joins.
  function runAtomicMutation(mutator) {
    var G=global.GM, P0=global.P, gs, ps;
    try {
      gs=_captureAIStateObject(G, _GM_RUNTIME_KEYS, _GM_LAZY_KEYS);
      if(P0) {
        ps=_captureAIStateObject(P0, _P_RUNTIME_KEYS, _P_LAZY_KEYS);
        gs.linkPeer(ps);
        ps.linkPeer(gs);
      }
      var result=mutator({beforeGM:gs.data,beforeP:ps&&ps.data});
      if(result && typeof result.then==='function') throw new Error('atomic mutation must be synchronous');
      var failures=_validateAIResultState(G);
      if(!result || result.ok!==true || failures.length) throw new Error(failures.map(function(f){return f.path+': '+f.reason;}).join('; ') || result && result.reason || 'review write rejected');
      _commitAIStateObject(gs);
      _commitAIStateObject(ps);
      _refreshAIIndices(G,P0);
      return result;
    } catch(e) {
      if(gs) _restoreAIStateObject(G,gs);
      if(ps) _restoreAIStateObject(P0,ps);
      if(gs) _restoreWorldViews(G);
      _refreshAIIndices(G,P0);
      return {ok:false,rolledBack:true,reason:String(e && e.message || e)};
    }
  }

  // 裁判的一笔专写不是过一回合。仍走严格预检和原子快照，不跑死亡/交办/财政等通用收尾。
  var _refereeSingle = [
    { flag:'_landAffinityChanges', field:'affinity_changes', label:'亲疏',
      fields:['a','b','aId','bId','delta','reason','expected','expectedPresent'],
      land:function(row) {
        var ai = global.TM && global.TM.Endturn && global.TM.Endturn.AI;
        var land = ai && ai.apply && ai.apply.landAffinityChange;
        return typeof land === 'function' ? land(row,{ referee:true }) : '亲疏落账没装上';
      } },
    { flag:'_landPopulationLoss', field:'population_adjustments', label:'减口', code:'mixed-referee-population-batch',
      fields:['region','side','mouths','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.PopulationLoss;
        return api && typeof api.land === 'function' ? api.land(row) : '减口落账没装上';
      } },
    { flag:'_landruleMiss', field:'directive_compliance', label:'规则未遵守回报', code:'mixed-referee-ruleMiss-batch',
      fields:['ref','reason','expected'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.ruleMiss;
        return api&&typeof api.land==='function'?api.land(row,_landDirectiveStatus):'规则未遵守回报落账未就绪';
      } },
    { flag:'_landdialogueDelay', field:'dialogue_commitment_feedback', label:'问对承诺缓办', code:'mixed-referee-dialogueDelay-batch',
      fields:['ref','reason','expected','actor','side'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.dialogueDelay;
        return api&&typeof api.land==='function'?api.land(row):'问对承诺缓办落账未就绪';
      } },
    { flag:'_landexamPlaces', field:'keju_quota_change', label:'每科取士名额', code:'mixed-referee-examPlaces-batch',
      fields:['ref','reason','expected','side'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.examPlaces;
        return api&&typeof api.land==='function'?api.land(row):'每科取士名额落账未就绪';
      } },
    { flag:'_landeraStability', field:'era_state_delta', label:'社会稳定度', code:'mixed-referee-eraStability-batch',
      fields:['ref','reason','expected','direction','degree'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.eraStability;
        return api&&typeof api.land==='function'?api.land(row):'社会稳定度落账未就绪';
      } },
    { flag:'_landtaxPressure', field:'global_state_delta', label:'全局税压', code:'mixed-referee-taxPressure-batch',
      fields:['ref','reason','expected','direction','degree'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.taxPressure;
        return api&&typeof api.land==='function'?api.land(row):'全局税压落账未就绪';
      } },
    { flag:'_landregionProsperity', field:'region_updates', label:'州县繁荣度', code:'mixed-referee-regionProsperity-batch',
      fields:['ref','reason','expected','side','direction','degree'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.regionProsperity;
        return api&&typeof api.land==='function'?api.land(row):'州县繁荣度落账未就绪';
      } },
    { flag:'_landclassInfluence', field:'class_updates', label:'阶层影响力', code:'mixed-referee-classInfluence-batch',
      fields:['ref','reason','expected','side','direction','degree'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.classInfluence;
        return api&&typeof api.land==='function'?api.land(row):'阶层影响力落账未就绪';
      } },
    { flag:'_landedictTransit', field:'edict_feedback', label:'异地乡学诏在途', code:'mixed-referee-edictTransit-batch',
      fields:['ref','reason','expected','side'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.edictTransit;
        return api&&typeof api.land==='function'?api.land(row):'异地乡学诏在途落账未就绪';
      } },
    { flag:'_landheldReissue', field:'reissue_topics', label:'公议封驳重提', code:'mixed-referee-heldReissue-batch',
      fields:['ref','reason','expected','side'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.heldReissue;
        return api&&typeof api.land==='function'?api.land(row):'公议封驳重提落账未就绪';
      } },
    { flag:'_landpolicyRepeal', field:'policy_changes', label:'文教国策勾销', code:'mixed-referee-policyRepeal-batch',
      fields:['ref','reason','expected','side'],
      land:function(row) {
        var r=global.TM&&global.TM.Referee, api=r&&r.Civic&&r.Civic.policyRepeal;
        return api&&typeof api.land==='function'?api.land(row):'文教国策勾销落账未就绪';
      } },
    { flag:'_landCourtStall', field:'court_resolution_feedback', label:'朝议首报梗阻', code:'mixed-referee-courtStall-batch',
      fields:['resolution','note','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.CourtStall;
        return api && typeof api.land === 'function' ? api.land(row) : '朝议首报梗阻落账没装上';
      } },
    { flag:'_landIssueAnalysis', field:'current_issues_update', label:'未核要务续析', code:'mixed-referee-issueAnalysis-batch',
      fields:['issue','analysis','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.IssueAnalysis;
        return api && typeof api.land === 'function' ? api.land(row) : '未核要务续析落账没装上';
      } },
    { flag:'_landPartyChief', field:'party_updates', label:'在局新党换首', code:'mixed-referee-partyChief-batch',
      fields:['party','actor','side','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.PartyChief;
        return api && typeof api.land === 'function' ? api.land(row) : '在局新党换首落账没装上';
      } },
    { flag:'_landFamineSignal', field:'revolt_precursor', label:'灾荒轻档先兆', code:'mixed-referee-famineSignal-batch',
      fields:['ref','side','effect','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.FamineSignal;
        return api && typeof api.land === 'function' ? api.land(row) : '灾荒轻档先兆落账没装上';
      } },
    { flag:'_landEdictExecution', field:'edict_lifecycle_update', label:'文教诏接续', code:'mixed-referee-edictExecution-batch',
      fields:['edict','actor','order','side','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.EdictExecution;
        return api && typeof api.land === 'function' ? api.land(row) : '文教诏接续落账没装上';
      } },
    { flag:'_landOrderProgress', field:'commitment_update', label:'交办自报进展', code:'mixed-referee-order-batch',
      fields:['order','actor','side','degree','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.OrderProgress;
        return api && typeof api.land === 'function' ? api.land(row) : '交办进度落账没装上';
      } },
    { flag:'_landProjectProgress', field:'project_updates', label:'在办项目进度', code:'mixed-referee-project-batch',
      fields:['project','side','degree','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.ProjectProgress;
        return api && typeof api.land === 'function' ? api.land(row) : '在办项目落账没装上';
      } },
    { flag:'_landClassAlert', field:'class_alert_responses', label:'阶层警报答复', code:'mixed-referee-class-alert-batch',
      fields:['classId','side','action','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.ClassAlert;
        return api && typeof api.land === 'function' ? api.land(row) : '阶层警报落账没装上';
      } },
    { flag:'_landClassDemand', field:'class_changes', label:'阶层补充诉求', code:'mixed-referee-class-demand-batch',
      fields:['classId','side','demand','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.ClassDemand;
        return api && typeof api.land === 'function' ? api.land(row) : '阶层补充诉求落账没装上';
      } },
    { flag:'_landPostDisruption', field:'route_disruptions', label:'驿路通阻', code:'mixed-referee-post-route-batch',
      fields:['region','side','action','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.PostRoute;
        return api && typeof api.land === 'function' ? api.land(row) : '驿路通阻落账没装上';
      } },
    { flag:'_landRegionStatusChanges', field:'region_status_changes', label:'地块状态',
      fields:['region','action','name','id','kind','econPct','minxinPerTurn','durationDays','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, writes = referee && referee.Writes;
        return writes && typeof writes.landRegionStatus === 'function' ? writes.landRegionStatus(row) : '地块状态落账没装上';
      } },
    { flag:'_landPartyAgenda', field:'party_agenda_shift', label:'党派议程', code:'mixed-referee-party-agenda-batch',
      fields:['party','side','agenda','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.PartyAgenda;
        return api && typeof api.land === 'function' ? api.land(row) : '党派议程落账没装上';
      } },
    { flag:'_landPartyBond', field:'party_relation_changes', label:'党派盟敌', code:'mixed-referee-party-bond-batch',
      fields:['pair','side','relation','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.PartyBond;
        return api && typeof api.land === 'function' ? api.land(row) : '党派盟敌落账没装上';
      } },
    { flag:'_landPartyFortune', field:'party_changes', label:'党派消长', code:'mixed-referee-party-fortune-batch',
      fields:['party','side','metric','direction','degree','reason','expected'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.PartyFortune;
        return api && typeof api.land === 'function' ? api.land(row) : '党派消长落账没装上';
      } },
    { flag:'_landTerritoryTransfer', field:'admin_division_updates', label:'单格易主',
      fields:['action','division','fromId','lostTo','reason','expected','expectedRoot'],
      land:function(row) {
        var referee = global.TM && global.TM.Referee, api = referee && referee.Territory;
        return api && typeof api.land === 'function' ? api.land(row) : '单格易主落账没装上';
      } }
  ];

  function _isSingleRefereeBatch(batch, one) {
    var keys = [one.flag,'_strictValidation','narrative',one.field];
    if (batch[one.flag] !== true || batch._strictValidation !== true ||
        (batch.narrative !== undefined && batch.narrative !== '') ||
        Object.getOwnPropertyNames(batch).some(function(k) { return keys.indexOf(k) < 0; })) return false;
    var rows = batch[one.field];
    if (!Array.isArray(rows) || rows.length !== 1 || !rows[0] ||
        typeof rows[0] !== 'object' || Array.isArray(rows[0])) return false;
    return Object.getOwnPropertyNames(rows[0]).every(function(k) { return one.fields.indexOf(k) >= 0; });
  }

  function _landSingleRefereeRow(one, row) {
    var got = one.land(row);
    var after = one.flag === '_landTerritoryTransfer' && got && got.ok === true && typeof got.afterCommit === 'function' && got.afterCommit;
    if (got === true || after) {
      var n = {}, result = { ok:true, applied:{ failed:[], semantic:n } };
      n[one.field] = 1;
      if (after) result._afterCommit = after;
      return result;
    }
    return { ok:false, applied:{ failed:[{ field:one.field, reason:typeof got === 'string' ? got : one.label+'没落成' }] } };
  }

  /**
   * AI 写回入口。默认整批原子：任一条失败就恢复原状。
   * 主回合写回带 _commitMode:'per-item'，改为逐条落账：
   *   预检点名的坏条目先剔掉，处理时失败的条目只记进 applied.failed，其余照常落地，
   *   返回 ok:true（partial:true 表示有条目没落）。只有世界形状被写坏
   *   （_validateAIResultState 不过）或 applier 在条目之外抛错，才整批恢复原状。
   */
  function applyAITurnChangesAtomic(aiOutput) {
    var G = global.GM;
    var P0 = global.P;
    if (!G || !aiOutput || typeof aiOutput !== 'object') return { ok: false, applied: { failed: [{ reason: 'invalid GM/AI output' }] } };
    var single = _refereeSingle.find(function(one){ return Object.prototype.hasOwnProperty.call(aiOutput,one.flag); });
    if (single && !_isSingleRefereeBatch(aiOutput,single)) {
      return { ok:false, rolledBack:false, preflightRejected:true,
        applied:{ failed:[{ field:single.field, code:single.code || (single.field === 'affinity_changes' ? 'mixed-referee-affinity-batch' : single.field === 'admin_division_updates' ? 'mixed-referee-territory-batch' : 'mixed-referee-region-status-batch'),
          reason:'裁判'+single.label+'只收一条专用字段，不收混合批' }] } };
    }
    var submittedBattle = aiOutput.battleResult; // 同批战报即使在预检中被剔除，也不能改走减兵写口。
    var perItem = aiOutput._commitMode === 'per-item';
    var preflightDropped = [];
    if (aiOutput._strictValidation === true) {
      var strictPreflight = validateAIWriteBackBatch(aiOutput, { source:'applyAITurnChangesAtomic', prune:perItem });
      var pruned = !strictPreflight.ok && perItem ? strictPreflight.pruned : null;
      if (!strictPreflight.ok && !(pruned && pruned.ok)) {
        return {
          ok:false,
          rolledBack:false,
          preflightRejected:true,
          applied:{ failed:((pruned && pruned.failures.length) ? pruned.failures : strictPreflight.failures).map(function(failure) {
            return Object.assign({ reason:failure.reason || failure.code }, failure);
          }) }
        };
      }
      if (pruned) {
        preflightDropped = pruned.dropped.map(function(failure) {
          return Object.assign({ reason:failure.reason || failure.code }, failure);
        });
        aiOutput = pruned.output;
      } else {
        aiOutput = strictPreflight.output;
      }
    }
    if (aiOutput._strictValidation !== true && (aiOutput.char_updates || []).some(function(row) { return row && row.changes != null; })) {
      aiOutput=_tmCloneWriteback(aiOutput); var aliases=[]; _normalizeCharacterUpdateAliases(aiOutput, aliases);
      if (aliases.length) return {ok:false, preflightRejected:true, applied:{failed:aliases}};
    }
    var gSnapshot, pSnapshot;
    try {
      gSnapshot = _captureAIStateObject(G, _GM_RUNTIME_KEYS, _GM_LAZY_KEYS);
      if (P0 && typeof P0 === 'object') {
        pSnapshot = _captureAIStateObject(P0, _P_RUNTIME_KEYS, _P_LAZY_KEYS);
        gSnapshot.linkPeer(pSnapshot);
        pSnapshot.linkPeer(gSnapshot);
      }
      var result = single ? _landSingleRefereeRow(single,aiOutput[single.field][0]) : _applyAITurnChangesUnsafe(aiOutput, submittedBattle);
      result = result && typeof result === 'object' ? result : { ok: false, applied: { failed: [{ reason: 'applier returned no result' }] } };
      result.applied = result.applied || { failed: [] };
      result.applied.failed = Array.isArray(result.applied.failed) ? result.applied.failed : [];
      var stateFailures = _validateAIResultState(G);
      if (stateFailures.length) Array.prototype.push.apply(result.applied.failed, stateFailures);
      if (preflightDropped.length) result.applied.failed = preflightDropped.concat(result.applied.failed);
      var mustRestore = result.ok !== true || stateFailures.length > 0 || (!perItem && result.applied.failed.length > 0);
      if (mustRestore) {
        _restoreAIStateObject(G, gSnapshot);
        if (P0 && pSnapshot) _restoreAIStateObject(P0, pSnapshot);
        _restoreWorldViews(G);
        // 拒绝专用单笔不能重建人物索引并触发迁账；交还既有惰性读口。
        if (!single) _refreshAIIndices(G, P0);
        return { ok: false, applied: result.applied, rolledBack: true, error: 'AI writeback transaction rejected' };
      }
      _commitAIStateObject(gSnapshot);
      _commitAIStateObject(pSnapshot);
      if (single && result._afterCommit) {
        var present = result._afterCommit;
        delete result._afterCommit;
        // 呈现错误不能把已称量且提交的实账说成回滚。既有易主的刷新本来也单独捕错。
        try { present(); } catch (error) {
          if (global.console && typeof global.console.warn === 'function') global.console.warn('裁判易主呈现失败（实账已提交）',error);
        }
      }
      if (perItem && result.applied.failed.length) result.partial = true;
      return result;
    } catch (e) {
      try { if (gSnapshot) _restoreAIStateObject(G, gSnapshot); } catch (_) { /* 尽力恢复 GM */ }
      try { if (P0 && pSnapshot) _restoreAIStateObject(P0, pSnapshot); } catch (_) { /* 尽力恢复 P */ }
      if (gSnapshot) _restoreWorldViews(G);
      if (!single) _refreshAIIndices(G, P0);
      return { ok: false, applied: { failed: [{ reason: String(e && (e.message || e) || 'AI writeback exception') }] }, rolledBack: true, error: e };
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  //  财政三字段同步守卫·确保 GM.guoku/neitang 的 money/balance/ledgers.stock 三字段一致
  //  策略：以 ledgers.stock 为权威源（applier 内 fiscal_adjustments 同时更新它和 .money）·向后写 .money 和 .balance
  //  若 ledger 不存在则以 .money 为准·补全 .balance
  // ═══════════════════════════════════════════════════════════════════
  function _syncFiscalScalars(G) {
    if (!G) return;
    ['guoku', 'neitang'].forEach(function(target) {
      var t = G[target];
      if (!t) return;
      ['money','grain','cloth'].forEach(function(res) {
        var ledStock = (t.ledgers && t.ledgers[res] && typeof t.ledgers[res].stock === 'number') ? t.ledgers[res].stock : null;
        var scalar = (typeof t[res] === 'number') ? t[res] : null;
        // 取权威值：ledger 优先·否则 scalar·否则 0
        var canon = (ledStock != null) ? ledStock : (scalar != null ? scalar : 0);
        // 写回三处
        t[res] = canon;
        if (t.ledgers && t.ledgers[res]) t.ledgers[res].stock = canon;
        if (res === 'money') t.balance = canon;  // balance 仅对 money 有意义
      });
      // 若有 ledger 但 .money 与 stock 之前就不一致·留一条警告
      if (t.ledgers && t.ledgers.money && typeof t.ledgers.money.stock === 'number' && typeof t.money === 'number') {
        // 此时已对齐·不再需要警告
      }
    });
  }
  return {
    _processDeathEpitaphs: _processDeathEpitaphs,
    _applyFlagged: _applyFlagged,
    _reconcilePlayerMovements: _reconcilePlayerMovements,
    _reconcilePlayerFiscalReforms: _reconcilePlayerFiscalReforms,
    _applyOfficeDutyTick: _applyOfficeDutyTick,
    _applyTaxAuthorityGate: _applyTaxAuthorityGate,
    _applyDirectiveCompliance: _applyDirectiveCompliance,
    _applyRegentDecisions: _applyRegentDecisions,
    preflightAIWriteBack: preflightAIWriteBack,
    validateAIWriteBackBatch: validateAIWriteBackBatch,
    _normalizeFiscalAltShape: _normalizeFiscalAltShape,
    _applyBattleResult: _applyBattleResult,
    _applyFiscalDeficitPenalties: _applyFiscalDeficitPenalties,
    _hasInstantArrivalRule: _hasInstantArrivalRule,
    _captureValidatorBaseline: _captureValidatorBaseline,
    _collectValidatorFailures: _collectValidatorFailures,
    _collectNarrativeReviews: _collectNarrativeReviews,
    _runConsistencyValidator: _runConsistencyValidator,
    runAtomicMutation: runAtomicMutation,
    applyAITurnChangesAtomic: applyAITurnChangesAtomic,
    _syncFiscalScalars: _syncFiscalScalars,
    legacyExports: {
      normalizeAIWriteBackDeaths: normalizeAIWriteBackDeaths,
      applyNormalizedAIWriteBackDeaths: applyNormalizedAIWriteBackDeaths,
      _reconcilePlayerMovements: _reconcilePlayerMovements,
      _reconcilePlayerFiscalReforms: _reconcilePlayerFiscalReforms,
      _applyOfficeDutyTick: _applyOfficeDutyTick,
      _applyTaxAuthorityGate: _applyTaxAuthorityGate,
      _applyDirectiveCompliance: _applyDirectiveCompliance,
      _applyRegentDecisions: _applyRegentDecisions,
      preflightAIWriteBack: preflightAIWriteBack,
      validateAIWriteBackBatch: validateAIWriteBackBatch,
      _applyBattleResult: _applyBattleResult,
      _applyFiscalDeficitPenalties: _applyFiscalDeficitPenalties,
      _resetDeficitStreakIfHealthy: _resetDeficitStreakIfHealthy,
      _syncFiscalScalars: _syncFiscalScalars
    }
  };
}
