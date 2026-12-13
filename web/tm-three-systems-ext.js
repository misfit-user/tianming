// @ts-check
/// <reference path="types.d.ts" />
/*
 * tm-three-systems-ext.js
 * 三大系统升级·波1 数据模型补全
 * 势力/党争/军事的运行时字段扩展 + 省份归属反向索引 + 人物社交网络
 * 纯数据扩展·所有 extend 函数幂等(已存在字段不覆盖)·可反复调用
 */
(function(global){
  'use strict';

  // ====== 势力字段扩展 ======
  function extendFactionFields(f) {
    if (!f || typeof f !== 'object') return;
    // 国力维度
    if (f.population === undefined) f.population = 50;           // 相对值 0-100·省份人口汇总后覆盖
    if (f.morale === undefined) f.morale = 50;                    // 民心士气
    if (f.legitimacy === undefined) f.legitimacy = 60;            // 统治合法性
    if (f.stability === undefined) f.stability = 50;              // 内部稳定度
    // 文化宗教
    if (!f.culture) f.culture = f.ideology || '';
    if (!f.faith) f.faith = '';
    // 外交姿态
    if (!f.diplomacyStance) f.diplomacyStance = 'neutral';        // aggressive/defensive/isolationist/expansionist/neutral
    // 附庸宗主关系：宗主只记 liege 一处（封臣那本的称臣、脱离改它），不另抄一份（旧的 suzerainFaction 抄本称臣、脱离都不跟，过回合的局势照它报错宗主）
    if (!f.vassalType) f.vassalType = null;                       // tribute/protectorate/puppet/ally
    // 兼容老数据·territory(单数字符串) → territories(数组)
    if (!Array.isArray(f.territories)) {
      if (typeof f.territory === 'string' && f.territory) f.territories = [f.territory];
      else f.territories = [];
    }
    // 省份 ID 绑定
    if (!Array.isArray(f.provinceIds)) f.provinceIds = f.territories.slice();
    // 外交公开态度
    if (!f.publicAgenda) f.publicAgenda = '';
    if (!f.hiddenAgenda) f.hiddenAgenda = '';
    // 历史动向(最近 5 回合简记)
    if (!Array.isArray(f.recentActions)) f.recentActions = [];
    // 生命周期阶段(rising/consolidating/stable/strained/declining)
    if (!f.lifePhase) f.lifePhase = 'stable';
    // 危急标志
    if (f._collapsing === undefined) f._collapsing = false;
  }

  // ====== 党派量化状态 ======
  // GM.partyState[partyName] = {influence, cohesion, reputationBalance, alliedWith[], conflictWith[], officeCount, recentImpeachWin, recentImpeachLose, recentPolicyWin, recentPolicyLose, lastShift}
  function initPartyState(force) {
    if (!global.GM) return;
    if (!Array.isArray(GM.parties)) GM.parties = [];
    if (!GM.partyState || typeof GM.partyState !== 'object') GM.partyState = {};
    GM.parties.forEach(function(p) {
      if (!p || !p.name) return;
      if (!GM.partyState[p.name] || force) {
        var existing = GM.partyState[p.name] || {};
        GM.partyState[p.name] = {
          name: p.name,
          influence: (typeof p.influence === 'number') ? p.influence : (typeof existing.influence === 'number' ? existing.influence : 30),
          cohesion: (typeof p.cohesion === 'number') ? p.cohesion : (typeof existing.cohesion === 'number' ? existing.cohesion : 50),
          reputationBalance: existing.reputationBalance !== undefined ? existing.reputationBalance : 0,  // -100..100 清名/恶名
          alliedWith: Array.isArray(p.allies) ? p.allies.slice() : (existing.alliedWith || []),
          conflictWith: Array.isArray(p.enemies) ? p.enemies.slice() : (existing.conflictWith || []),
          neutralWith: Array.isArray(p.neutrals) ? p.neutrals.slice() : (existing.neutralWith || []),
          officeCount: existing.officeCount || 0,
          officeWeight: typeof existing.officeWeight === 'number' ? existing.officeWeight : (existing.officeCount || 0),
          standing: existing.standing,
          _officeCountInitialized: existing._officeCountInitialized === true,
          recentImpeachWin: existing.recentImpeachWin || 0,
          recentImpeachLose: existing.recentImpeachLose || 0,
          recentPolicyWin: existing.recentPolicyWin || 0,
          recentPolicyLose: existing.recentPolicyLose || 0,
          lastShift: existing.lastShift || { turn: 0, influenceDelta: 0, reason: '初始' },
          historyLog: existing.historyLog || []
        };
      }
    });
  }

  // ====== 省份-势力反向索引 ======
  // 从 GM.provinceStats 和 GM.facs[i].territories 重建双向索引
  function buildProvinceOwnerIndex() {
    if (global.TM && global.TM.FactionMembership && global.TM.FactionMembership.migrateProvinceOwnership) return global.TM.FactionMembership.migrateProvinceOwnership();
    if (!global.GM) return;
    GM._provinceToFaction = {};
    // 1. 从 provinceStats.owner 拉
    if (GM.provinceStats && typeof GM.provinceStats === 'object') {
      Object.keys(GM.provinceStats).forEach(function(pname) {
        var ps = GM.provinceStats[pname];
        if (ps && ps.owner) GM._provinceToFaction[pname] = ps.owner;
      });
    }
    // 2. 从 GM.facs territories 补全
    if (Array.isArray(GM.facs)) {
      GM.facs.forEach(function(f) {
        var arr = Array.isArray(f.provinceIds) ? f.provinceIds : (Array.isArray(f.territories) ? f.territories : []);
        arr.forEach(function(pid) {
          if (pid && !GM._provinceToFaction[pid]) GM._provinceToFaction[pid] = f.name;
        });
      });
    }
  }
  function getFactionProvinces(factionName) {
    if (!global.GM) return [];
    if (!GM._provinceToFaction) buildProvinceOwnerIndex();
    if (global.TM && global.TM.FactionMembership && global.TM.FactionMembership.getProvinces) return global.TM.FactionMembership.getProvinces(factionName);
    var out = [];
    Object.keys(GM._provinceToFaction).forEach(function(p) {
      if (GM._provinceToFaction[p] === factionName) out.push(p);
    });
    return out;
  }
  // [Slice H·2026-05-10] setProvinceOwner 改为 TM.FactionMembership.assignProvince 的 thin wrapper
  // 保留函数名以维持现有 53+ 调用点向后兼容
  function setProvinceOwner(provinceName, newOwnerName, reason) {
    if (!global.GM || !provinceName) return false;
    if (!GM._provinceToFaction) buildProvinceOwnerIndex();
    if (global.TM && global.TM.FactionMembership && global.TM.FactionMembership.assignProvince) {
      var previousOwner = GM._provinceToFaction[provinceName] || '';
      var ok = global.TM.FactionMembership.assignProvince(provinceName, newOwnerName || '', { reason: reason || '', silent: true });
      // 旧 emit·保留 province:ownerChange 事件名 (订阅者依赖)
      if (ok) {
        try {
          if (global.GameEventBus && typeof global.GameEventBus.emit === 'function') {
            global.GameEventBus.emit('province:ownerChange', { province: provinceName, from: previousOwner, to: newOwnerName, reason: reason || '' });
          }
        } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-three-systems-ext');}catch(_){}}
      }
      return ok;
    }
    // ── legacy fallback (membership 未加载时·理论上不应触发) ──
    var oldOwner = GM._provinceToFaction[provinceName] || null;
    if (oldOwner === newOwnerName) return false;
    GM._provinceToFaction[provinceName] = newOwnerName;
    if (GM.provinceStats && GM.provinceStats[provinceName]) GM.provinceStats[provinceName].owner = newOwnerName;
    if (Array.isArray(GM.facs)) {
      GM.facs.forEach(function(f) {
        if (f.name === oldOwner) {
          if (Array.isArray(f.territories)) f.territories = f.territories.filter(function(t){return t!==provinceName;});
          if (Array.isArray(f.provinceIds)) f.provinceIds = f.provinceIds.filter(function(t){return t!==provinceName;});
        }
        if (f.name === newOwnerName) {
          if (!Array.isArray(f.territories)) f.territories = [];
          if (!Array.isArray(f.provinceIds)) f.provinceIds = [];
          if (f.territories.indexOf(provinceName) < 0) f.territories.push(provinceName);
          if (f.provinceIds.indexOf(provinceName) < 0) f.provinceIds.push(provinceName);
        }
      });
    }
    try {
      if (global.GameEventBus && typeof global.GameEventBus.emit === 'function') {
        global.GameEventBus.emit('province:ownerChange', { province: provinceName, from: oldOwner, to: newOwnerName, reason: reason || '' });
      }
    } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-three-systems-ext');}catch(_){}}
    return true;
  }

  // ====== 军队字段扩展 ======
  function extendArmyFields(a) {
    if (!a || typeof a !== 'object') return;
    // [Slice E·2026-05-10] 所有权统一到 a.faction·从 ownerFaction 兜底·a.owner 已废
    if (!a.faction && a.ownerFaction) a.faction = a.ownerFaction;
    if (!a.faction && a.owner) a.faction = a.owner;
    if ('owner' in a) try { delete a.owner; } catch(_){}
    // 私兵度·0=国家兵·100=完全私兵
    if (a.controlLevel === undefined) {
      // 以 commander 是否有 faction 关联推算·有 faction != owner 则偏私兵
      a.controlLevel = 20;
    }
    // 对主将忠诚·0..100·低则易兵变
    if (a.loyalty === undefined) {
      a.loyalty = (typeof a.morale === 'number') ? Math.min(100, Math.max(20, a.morale)) : 60;
    }
    // 士气/补给/训练度补齐(若缺)
    if (a.morale === undefined) a.morale = 60;            // 军心缺省统一 60(原 50·与 AI 新建军/补饷基线/战力读取一致·keystone 初始化点)
    if (a.supply === undefined) a.supply = 70;
    if (a.training === undefined) a.training = 50;
    // 状态标志
    if (!a.state) a.state = 'garrison';  // garrison/marching/sieging/routed/disbanded
    if (!a.destination) a.destination = '';
    if (a.marchDaysLeft === undefined) a.marchDaysLeft = 0;
    // 兵变风险
    if (a.mutinyRisk === undefined) a.mutinyRisk = 0;
    // 粮饷欠发月数
    if (a.payArrearsMonths === undefined) a.payArrearsMonths = 0;
  }

  // ====== 人物社交网络字段 ======
  function extendCharacterSocialFields(c) {
    if (!c || typeof c !== 'object') return;
    // 师承(mentor 已有·可为字符串)
    if (c.mentor === undefined) c.mentor = '';
    // 门生门徒(指向字符名数组)
    if (!Array.isArray(c.studentsIds)) c.studentsIds = [];
    // 同年同榜(科举同年)
    if (!Array.isArray(c.sameYearMates)) c.sameYearMates = [];
    // 同乡网络
    if (!Array.isArray(c.sameTownNetwork)) c.sameTownNetwork = [];
    // 党派忠诚度·0..100
    if (c.partyLoyal === undefined) {
      if (c.party) {
        var rank = c.partyRank || '';
        if (rank === '党魁' || rank === '领袖') c.partyLoyal = 95;
        else if (rank === '骨干') c.partyLoyal = 80;
        else if (rank === '附党') c.partyLoyal = 55;
        else c.partyLoyal = 65;
      } else {
        c.partyLoyal = 0;
      }
    }
    // 投机度·高则易变节
    if (c.opportunismScore === undefined) {
      // 野心高 + 忠诚低 → 投机度高
      var amb = c.ambition || 50;
      var loy = c.loyalty || 50;
      c.opportunismScore = Math.max(0, Math.min(100, Math.round(amb * 0.6 + (100 - loy) * 0.4)));
    }
    // 政见偏离度·-100..100·距离本党核心政见偏离
    if (c.partyDeviation === undefined) c.partyDeviation = 0;
    // 历史党派(变节记录)
    if (!Array.isArray(c.partyHistory)) c.partyHistory = c.party ? [{party: c.party, fromTurn: 0, reason: '初始归属'}] : [];
  }

  // ====== 外患势力军事力量补齐 ======
  // 为剧本中声明为敌对势力但无 armies 的 faction·兜底生成代表性主力军
  function backfillHostileFactionArmies() {
    if (!global.GM || !Array.isArray(GM.facs) || !Array.isArray(GM.armies)) return;
    var playerFac = (global.P && P.playerInfo && P.playerInfo.factionName) || '';
    GM.facs.forEach(function(f) {
      if (!f || !f.name || f.name === playerFac) return;
      // 只为 strength >= 20 的势力兜底
      var s = typeof f.strength === 'number' ? f.strength : 0;
      if (s < 20) return;
      var hasOwnArmy = GM.armies.some(function(a){ return a.faction === f.name; });
      if (hasOwnArmy) return;
      // 生成代表性部队
      var estSize = Math.round(s * 500);  // strength 60 → 3万
      GM.armies.push({
        name: f.name + '·主力',
        owner: f.name,
        faction: f.name,
        commander: f.leader || '',
        size: estSize, soldiers: estSize, strength: estSize,
        type: '综合',
        morale: Math.round(40 + s * 0.4),
        supply: 60, training: 50,
        location: f.capital || f.name,
        garrison: f.capital || f.name,
        equipment: [],
        controlLevel: 30, loyalty: 70,
        state: 'garrison', destination: '', marchDaysLeft: 0,
        mutinyRisk: 0, payArrearsMonths: 0,
        _autoBackfilled: true
      });
    });
  }

  // ====== 人物门生/同年网络自动推断 ======
  // 从 mentor 字段反向构建 studentsIds·从 birthYear+party 推测 sameYearMates
  function inferCharacterNetworks() {
    if (!global.GM || !Array.isArray(GM.chars)) return;
    // Step 1: mentor → studentsIds 反向
    var mentorOfStudents = {};  // mentor name → [studentNames]
    GM.chars.forEach(function(c) {
      if (!c.mentor) return;
      var m = String(c.mentor).trim();
      if (!m) return;
      // mentor 字段常含注释·如 '韩逢禧(殁·馆师)' → 剥出主名
      m = m.replace(/[\(（][^)）]*[\)）]/g, '').replace(/\s+/g,'').trim();
      if (!m) return;
      // 可能多个 mentor 用 · / 、 分隔
      m.split(/[·\/、，,；;]/).forEach(function(mn) {
        mn = mn.trim();
        if (!mn) return;
        if (!mentorOfStudents[mn]) mentorOfStudents[mn] = [];
        if (mentorOfStudents[mn].indexOf(c.name) < 0) mentorOfStudents[mn].push(c.name);
      });
    });
    // 门生名单按「人名或编号」认人：读档时编号迁移已把名单里的人名换成编号，只按人名查重就会再追加一遍，
    //   每读一次档名单长一截（12-01）；旧档里已经重复的项只留第一个
    var idByName = Object.create(null);
    GM.chars.forEach(function(c) {
      if (!c || !c.name) return;
      var cid = c.id == null ? '' : String(c.id).trim();
      idByName[c.name] = c.name in idByName ? '' : cid; // 重名的不凭编号认
    });
    GM.chars.forEach(function(c) {
      var list = mentorOfStudents[c.name] || [];
      if (!Array.isArray(c.studentsIds)) c.studentsIds = [];
      var seen = Object.create(null), kept = [], changed = false;
      c.studentsIds.forEach(function(k) {
        var key = String(k);
        if (key in seen) { changed = true; return; }
        seen[key] = true; kept.push(k);
      });
      list.forEach(function(s) {
        if (s in seen || (idByName[s] && idByName[s] in seen)) return;
        seen[s] = true; kept.push(s); changed = true;
      });
      if (changed) c.studentsIds = kept;
    });
    // Step 2: 同年(差 3 岁内·同党·同为官)
    // 成本高·只按需·这里跳过强关联·留给 AI 推断
  }

  // ══════════════════════════════════════════════════════════════════════
  //  波2 · 回合结算循环
  //  三个函数在 endturn 的 Phase 1.7(AI推演前)调用·让 AI 看到更新后状态
  // ══════════════════════════════════════════════════════════════════════

  // —— 势力状态更新 ——
  function _updateFactionState() {
    if (!global.GM || !Array.isArray(GM.facs)) return;
    var turn = GM.turn || 1;
    // 先重建省份反向索引
    buildProvinceOwnerIndex();
    GM.facs.forEach(function(f) {
      extendFactionFields(f);
      // 1. 统计人口·兵力·财赋——优先按格子底下的账汇总（与第八、九刀口径一致），且绝不覆盖剧本结构化人口对象
      var membership = global.TM && global.TM.FactionMembership;
      var provs = (membership && typeof membership.getProvinceAccounts === 'function')
        ? membership.getProvinceAccounts(f.name, GM)
        : getFactionProvinces(f.name);
      if ((!provs || !provs.length) && membership && typeof membership.getActivityAccounts === 'function') {
        provs = membership.getActivityAccounts(f.name);
      }
      var popSum = 0, wealthSum = 0, stabSum = 0, unrestSum = 0, provCount = 0;
      provs.forEach(function(pname) {
        var ps = GM.provinceStats && GM.provinceStats[pname];
        if (!ps) return;
        popSum += (ps.population || 0);
        wealthSum += (ps.wealth || 0);
        stabSum += (ps.stability || 0);
        unrestSum += (ps.unrest || 0);
        provCount++;
      });
      if (provCount > 0) {
        var popScore = Math.round(Math.min(100, popSum / provCount / 1000));
        f.populationScore = popScore;
        // 仅当 f.population 不是结构化对象时写入相对分，避免销毁势力卡/地图/凝聚力依赖的 {registered, actual, ethnicities}
        if (!(f.population && typeof f.population === 'object')) {
          f.population = popScore;
        }
        f.stability = Math.round(stabSum / provCount);
        f.morale = Math.round(Math.max(0, Math.min(100, 50 + (stabSum - unrestSum) / provCount * 0.5)));
      }
      // 2. 合法性衰减：若势力长时间无行动·缓慢衰减
      if (!Array.isArray(f.recentActions)) f.recentActions = [];
      if (f.recentActions.length === 0 || (turn - (f._lastActionTurn || turn)) > 4) {
        f.legitimacy = Math.max(20, (f.legitimacy || 60) - 1);
      }
      // 3. 生命周期判定
      var s = typeof f.strength === 'number' ? f.strength : 0;
      var leg = f.legitimacy || 60;
      var prevPhase = f.lifePhase || 'stable';
      var newPhase = prevPhase;
      if (s >= 70 && leg >= 65) newPhase = 'consolidating';
      else if (s >= 55 && leg >= 55) newPhase = 'stable';
      else if (s >= 40 || leg >= 50) newPhase = 'strained';
      else if (s >= 20) newPhase = 'declining';
      else newPhase = 'collapsing';
      if (newPhase !== prevPhase) {
        f.lifePhase = newPhase;
        if (!GM._chronicle) GM._chronicle = [];
        if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
          turn: turn, date: GM._gameDate || '',
          type: '势力阶段',
          text: f.name + '·' + prevPhase + '→' + newPhase + '·strength=' + s + '·leg=' + leg,
          tags: ['势力', '生命周期']
        });
      }
      // 4. 崩溃标志
      if (s < 10 && provs.length === 0) {
        f._collapsing = true;
      } else if (f._collapsing && s >= 20) {
        f._collapsing = false;
      }
      // 5. 兜底：territories/provinceIds 同步——按它实际占的格子（读档时 _deriveTerritoryLists 也用这个 getProvinces 数）。
      //    不用上面的 provs：那是格子底下记着的账、或活动范围里的账，写进领土会让领土每回合变成账名，读档又被改回格子（12-05）
      var cells = getFactionProvinces(f.name);
      if (Array.isArray(cells) && cells.length > 0) {
        f.territories = cells.slice();
        f.provinceIds = cells.slice();
      }
    });
  }

  // Each occupied seat counts once per living, identified holder; concurrent seats count separately.
  // The rank of a party uses authored authority weights, while officeCount remains a literal seat count.
  function partyOfficeSnapshot(G) {
    var counts=Object.create(null),weights=Object.create(null),byId=Object.create(null),byName=Object.create(null),partyNames=Object.create(null),seenNodes=[],seenPositions=[],seenPositionIds=Object.create(null);
    (G.parties||[]).forEach(function(p){if(p&&p.name){partyNames[p.name]=p.name;if(p.id)partyNames[p.id]=p.name;}});
    (G.chars||[]).forEach(function(c){if(!c)return;if(c.id!=null){var id=String(c.id);if(!byId[id])byId[id]=[];byId[id].push(c);}if(c.name){if(!byName[c.name])byName[c.name]=[];byName[c.name].push(c);}});
    function resolve(holder){
      if(!holder||holder.generated===false)return null;
      var id=holder.characterId!=null?String(holder.characterId).trim():'',rows=id?byId[id]:byName[holder.name];
      if(!rows||rows.length!==1)return null;var ch=rows[0];return ch.alive===false||ch.dead===true?null:ch;
    }
    function walk(nodes){(nodes||[]).forEach(function(n){
      if(!n||seenNodes.indexOf(n)>=0)return;seenNodes.push(n);
      (n.positions||[]).forEach(function(p){
        if(!p||seenPositions.indexOf(p)>=0)return;seenPositions.push(p);
        var pid=p.id==null?'':String(p.id);if(pid&&seenPositionIds[pid])return;if(pid)seenPositionIds[pid]=true;
        var holders=Array.isArray(p.actualHolders)?p.actualHolders:[{characterId:p.holderId,name:p.holder}].concat((p.additionalHolders||[]).map(function(name,i){return {characterId:(p.additionalHolderIds||[])[i],name:name};}));
        var weight=typeof p.partyStandingWeight==='number'&&isFinite(p.partyStandingWeight)&&p.partyStandingWeight>=0?p.partyStandingWeight:1,seen=[];
        holders.forEach(function(h){var ch=resolve(h);if(!ch||seen.indexOf(ch)>=0)return;seen.push(ch);var party=partyNames[ch.party];if(!party)return;counts[party]=(counts[party]||0)+1;weights[party]=Math.round(((weights[party]||0)+weight)*1000000)/1000000;});
      });
      if(Array.isArray(n.subs))walk(n.subs);if(Array.isArray(n.children))walk(n.children);
    });}walk(G.officeTree||[]);return {counts:counts,weights:weights};
  }
  function primePartyStrife() {
    if(!global.GM)return {initialized:false,reason:'no-game'};
    if(typeof GM.partyStrife==='number'&&isFinite(GM.partyStrife))return {initialized:false,reason:'saved-value',value:GM.partyStrife};
    var cfg=global.P&&P.mechanicsConfig&&P.mechanicsConfig.partyPolitics,initial=cfg&&cfg.initialStrife;
    if(typeof initial!=='number'||!isFinite(initial)||initial<0||initial>100)return {initialized:false,reason:'no-valid-declaration'};
    GM.partyStrife=initial; // arch-ok ThreeSystemsExt initializes an explicitly declared party-politics value and preserves existing save values
    return {initialized:true,value:initial};
  }

  function partyHasOfficeBaseline(ps){return !!(ps&&(ps._officeCountInitialized===true||(typeof ps.officeCount==='number'&&isFinite(ps.officeCount)&&['governing','opposition','marginal'].indexOf(ps.standing)>=0)));}

  // —— 党派状态更新 ——
  function _updatePartyState(options) {
    if (!global.GM || !Array.isArray(GM.parties) || GM.parties.length === 0) return;
    options=options||{};
    initPartyState();
    var turn = GM.turn || 1, initializing=options.initialize===true;
    var hadBaseline=GM.parties.some(function(p){return p&&partyHasOfficeBaseline(GM.partyState[p.name]);}),quiet={};
    var snapshot=partyOfficeSnapshot(GM),partyOfficeCounts=snapshot.counts;

    // 2. 更新每个党派的 partyState
    GM.parties.forEach(function(p) {
      if (!p || !p.name) return;
      extendCharacterSocialFields_PartyMembers(p);
      var ps = GM.partyState[p.name];
      if (!ps) { initPartyState(); ps = GM.partyState[p.name]; }
      if (!ps) return;
      var prevCount = ps.officeCount || 0;
      var newCount = partyOfficeCounts[p.name] || 0;
      var prior=partyHasOfficeBaseline(ps)||hadBaseline;
      quiet[p.name]=initializing||!prior;
      var delta = !quiet[p.name] ? newCount - prevCount : 0;
      // 官位变化 → influence 推导
      if (delta !== 0) {
        ps.influence = Math.max(0, Math.min(100, ps.influence + delta * 3));
        ps.historyLog = ps.historyLog || [];
        ps.historyLog.push({ turn: turn, type: 'officeShift', delta: delta, influenceDelta: delta * 3 });
        if (ps.historyLog.length > 20) ps.historyLog = ps.historyLog.slice(-20);
      }
      if(!initializing||!prior){ps.officeCount=newCount;ps.officeWeight=snapshot.weights[p.name]||0;}
      else if(typeof ps.officeWeight!=='number')ps.officeWeight=prevCount;
      ps._officeCountInitialized=true;
      ps.officeCountBasis='living-materialized-seats';
      ps.officeCountNote='按具名在任者所占官位计数，兼任不同官位分别计；未具名与已故不计。';
      if(quiet[p.name])return; // A baseline refresh must not consume either side of a pending canonical/engine numeric change.
      // 反响衰减
      ps.recentImpeachWin = Math.max(0, (ps.recentImpeachWin || 0) * 0.7);
      ps.recentImpeachLose = Math.max(0, (ps.recentImpeachLose || 0) * 0.7);
      ps.recentPolicyWin = Math.max(0, (ps.recentPolicyWin || 0) * 0.7);
      ps.recentPolicyLose = Math.max(0, (ps.recentPolicyLose || 0) * 0.7);
      // 清誉向 0 缓归（清名/恶名随时间淡忘·写者在廷议政策胜负/弹劾定罪）
      var _repDecay = Number(ps.reputationBalance) || 0;
      ps.reputationBalance = Math.abs(_repDecay) < 0.25 ? 0 : Math.round(_repDecay * 0.92 * 100) / 100;
      // 回传 p.influence 以供旧 UI 读取
      p.influence = ps.influence;
      ps._synced_influence = ps.influence; // 镜像即已并账·同步水位——否则 syncPartyTruth 按水位差把同笔 delta 再入一次(双倍入账·2026-07-04 审查定罪)
      // cohesion：反弹·如果内部冲突多则下降
      if ((ps.recentPolicyLose || 0) > 2 && (ps.recentImpeachLose || 0) > 1) {
        ps.cohesion = Math.max(0, ps.cohesion - 3);
      }
      p.cohesion = ps.cohesion;
      ps._synced_cohesion = ps.cohesion; // 同上·防二次并账
    });

    // 3. 政柄格局（V3式·2026-07-03）：从占官+影响力派生 秉政(governing)/在野(opposition)/边缘(marginal)。
    //    此前党派只有数值没有「朝局地位」——占官最多也不过 influence±3·在野边缘化无任何后果。
    //    齿①：秉政党的基础阶层「朝中有人」小幅缓升（走 gateSatisfaction 总闸·<70 才升不推顶）；
    //    齿②：边缘党的基础阶层戳 _marginalPatronTurn·由 SocialFoundation.tickClassRadical ⑦ 项抬离心。
    var politics=global.P&&P.mechanicsConfig&&P.mechanicsConfig.partyPolitics;
    var configuredFloor=politics&&politics.governingWeightFloor;
    var governingWeightFloor=typeof configuredFloor==='number'&&isFinite(configuredFloor)&&configuredFloor>0?configuredFloor:null;
    var maxOffice = 0;
    GM.parties.forEach(function(p) {
      if (!p || !p.name || !GM.partyState[p.name]) return;
      var c = GM.partyState[p.name].officeWeight || 0;
      if (c > maxOffice) maxOffice = c;
    });
    GM.parties.forEach(function(p) {
      if (!p || !p.name) return;
      var ps = GM.partyState[p.name];
      if (!ps) return;
      var oc = ps.officeWeight || 0;
      var standing;
      if ((governingWeightFloor !== null && oc >= governingWeightFloor) || (governingWeightFloor === null && maxOffice > 0 && oc > 0 && oc >= maxOffice * 0.7)) standing = 'governing';
      else if (oc > 0 || (ps.influence || 0) >= 25) standing = 'opposition';
      else standing = 'marginal';
      if (!quiet[p.name] && ps.standing && ps.standing !== standing) {
        ps.historyLog = ps.historyLog || [];
        ps.historyLog.push({ turn: turn, type: 'standing', from: ps.standing, to: standing, reason: '朝局更迭' });
        if (ps.historyLog.length > 20) ps.historyLog = ps.historyLog.slice(-20);
        // ★2026-07-04 方向B·政柄更迭入党人记忆：秉政/失柄是党人身家大事·党魁+核心党人须记得·
        //   否则推演/问对里党人对自家进退毫无知觉。仅 standing 真变时写(本块即变更闸)·党魁重要度+1·至多5人。
        try {
          if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember && Array.isArray(GM.chars)) {
            var _smFrom = ps.standing, _smTxt, _smEmo, _smImp;
            if (standing === 'governing') { _smTxt = '吾党声势渐盛，议事又多故旧相援'; _smEmo = '喜'; _smImp = 7; }
            else if (_smFrom === 'governing') { _smTxt = '吾党失柄·见逐于朝堂中枢'; _smEmo = '怒'; _smImp = 8; }
            else if (standing === 'marginal') { _smTxt = '吾党于朝中日渐边缘·同志零落'; _smEmo = '忧'; _smImp = 6; }
            else { _smTxt = '吾党重列朝堂·渐有声势'; _smEmo = '喜'; _smImp = 5; }
            var _smMembers = GM.chars.filter(function(mc) {
              return mc && mc.alive !== false && !mc.isPlayer && (mc.party === p.name || (p.leader && mc.name === p.leader));
            }).sort(function(x, y) {
              return ((p.leader && y.name === p.leader) ? 1 : 0) - ((p.leader && x.name === p.leader) ? 1 : 0);
            }).slice(0, 5);
            _smMembers.forEach(function(mc) {
              var _isLd = p.leader && mc.name === p.leader;
              NpcMemorySystem.remember(mc.name, _smTxt + '（' + p.name + '）', _smEmo, _isLd ? Math.min(9, _smImp + 1) : _smImp, '朝局', { type: 'political' });
            });
          }
        } catch (_smE) {}
      }
      ps.standing = standing;
      p.standing = standing;
      if(quiet[p.name])return;
      var sb = p.socialBase || p.social_base || p.baseClasses;
      var sbList = Array.isArray(sb) ? sb : (typeof sb === 'string' ? sb.split(/[、,，\/]/) : []);
      var baseNames = [];
      sbList.forEach(function(b) {
        var bn = (b && typeof b === 'object') ? String(b.name || b.className || '') : String(b || '');
        bn = bn.trim();
        if (bn) baseNames.push(bn);
      });
      if (!baseNames.length || !Array.isArray(GM.classes)) return;
      GM.classes.forEach(function(cls) {
        if (!cls || !cls.name) return;
        var hit = baseNames.some(function(bn) { return cls.name.indexOf(bn) >= 0 || bn.indexOf(cls.name) >= 0; });
        if (!hit) return;
        if (standing === 'governing' && (Number(cls.satisfaction) || 50) < 70
            && global.TM && global.TM.ClassEngine && typeof global.TM.ClassEngine.gateSatisfaction === 'function') {
          global.TM.ClassEngine.gateSatisfaction(GM, cls, 0.5, { turn: turn, source: 'party-standing', reason: p.name + '秉政·朝中有人' });
        }
        if (standing === 'marginal') cls._marginalPatronTurn = turn;
      });
    });
  }

  // 辅助：动态补齐党派成员列表(从成员文字描述或 chars.party 字段建立)
  function extendCharacterSocialFields_PartyMembers(party) {
    if (!party) return;
    // 从 chars.party 反向推导成员·用于 UI/AI
    if (!Array.isArray(party._memberChars)) party._memberChars = [];
    if (!global.GM || !Array.isArray(GM.chars)) return;
    var members = GM.chars.filter(function(c){ return c.party === party.name; }).map(function(c){ return c.name; });
    party._memberChars = members;
    party.memberCount = members.length;
  }

  // —— 军事状态更新 ——
  function _updateMilitaryState() {
    if (!global.GM || !Array.isArray(GM.armies)) return;
    var daysPerTurn = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 30;
    GM.armies.forEach(function(a) {
      extendArmyFields(a);
      // 1. 行军/围城消耗
      // 有地块的剧本逐块行军（tm-army-march.js），这里不再按天数倒计时送到
      if (a.state === 'marching' && a.marchDaysLeft > 0 && !(global.TM && global.TM.ArmyMarch && global.TM.ArmyMarch.usable(GM))) {
        a.marchDaysLeft = Math.max(0, a.marchDaysLeft - daysPerTurn);
        a.supply = Math.max(0, a.supply - Math.round(daysPerTurn * 0.4));
        if (a.marchDaysLeft === 0 && a.destination) {
          a.garrison = a.destination;
          a.location = a.destination;
          a.destination = '';
          a.state = 'garrison';
          if (window.TMMapLocations) window.TMMapLocations.sync(a, 'army', GM, a.location);
        }
      } else if (a.state === 'sieging') {
        a.supply = Math.max(0, a.supply - Math.round(daysPerTurn * 0.5));
      } else {
        // 驻防小幅消耗·重新获取
        a.supply = Math.min(100, a.supply + 2);
      }
      // 2. 粮饷欠发累计(仅国家兵)
      //   剧本写明承付之路的军（11-14）：欠饷月数照本路账与太仓账（TM.MilitaryArrears 对账写回），这里不再白减白加
      var _routeFunded = !!(global.TM && global.TM.MilitaryArrears && typeof global.TM.MilitaryArrears.isRouteFunded === 'function' && global.TM.MilitaryArrears.isRouteFunded(a));
      if (a.controlLevel < 60 && !_routeFunded) {
        // 简化处理：若势力财政低·累加欠饷
        var owner = a.faction;
        if (owner && global.GM.facs) {
          var f = GM.facs.find(function(ff){ return ff.name === owner; });
          if (f && typeof f.money === 'number' && f.money < 0) {
            a.payArrearsMonths = Math.min(24, (a.payArrearsMonths || 0) + 1);
          } else if (a.payArrearsMonths > 0) {
            a.payArrearsMonths = Math.max(0, a.payArrearsMonths - 1);
          }
        }
      }
      if (global.MilitarySystems && typeof global.MilitarySystems.applyPayArrearsPressure === 'function') {
        global.MilitarySystems.applyPayArrearsPressure(a, { source: 'three-systems-update' }, global.GM);
      } else if (global.TM && global.TM.MilitarySystems && typeof global.TM.MilitarySystems.applyPayArrearsPressure === 'function') {
        global.TM.MilitarySystems.applyPayArrearsPressure(a, { source: 'three-systems-update' }, global.GM);
      }
      // 3. 补给短缺士气惩罚(applyPayArrearsPressure 只管欠饷·补给独立·保留)
      if (a.supply < 20) {
        a.morale = Math.max(0, a.morale - 5);
      }
      // 兵变风险:欠饷→军心→(临界)兵变 已由 applyPayArrearsPressure(管线A·_markRouted 加 10~25)单一负责
      // 此处不再按欠饷二次加兵变(原 morale<30&&arrears>=3:+10 / arrears>=3:+5 每回合叠加·与 A 重复扣·致兵变过快过猛·补饷也压不住残余)
      // 仅保留与欠饷无关的「士气过低」兵变压力 + 无低士气时的自然回落
      if (a.morale < 20) {
        a.mutinyRisk = Math.min(100, (a.mutinyRisk || 0) + 3);
      } else {
        a.mutinyRisk = Math.max(0, (a.mutinyRisk || 0) - 2);
      }
      // 4. 兵变事件触发标记
      if (a.mutinyRisk >= 80 && !a._mutinyTriggered) {
        a._mutinyTriggered = true;
        if (!GM._chronicle) GM._chronicle = [];
        if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
          turn: GM.turn || 0, date: GM._gameDate || '',
          type: '兵变警讯',
          text: a.name + ' 军心大乱·兵变风险极高·士气' + a.morale + '·欠饷' + a.payArrearsMonths + '月',
          tags: ['军事', '兵变', '警讯']
        });
        try {
          if (global.GameEventBus && typeof global.GameEventBus.emit === 'function') {
            global.GameEventBus.emit('army:mutinyRisk', { army: a.name, risk: a.mutinyRisk, owner: a.faction });
          }
        } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-three-systems-ext');}catch(_){}}
      } else if (a.mutinyRisk < 50 && a._mutinyTriggered) {
        a._mutinyTriggered = false;
      }
    });
  }

  // —— 统一 endturn 接口 ——
  function updateThreeSystemsOnEndTurn() {
    if (!global.GM) return;
    try { _updateFactionState(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '三系统回合] faction') : console.warn('[三系统回合] faction', e); }
    try { _updatePartyState(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '三系统回合] party') : console.warn('[三系统回合] party', e); }
    try { _updateMilitaryState(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '三系统回合] military') : console.warn('[三系统回合] military', e); }
  }

  // ══════════════════════════════════════════════════════════════════════
  //  波3 · NPC AI 决策器（单次批量调用·每 3 回合一次）
  //  输出 GM._npcDecisions = {factionActions, partyActions, generalActions}
  //  下一回合推演 sysP 读取并展示
  // ══════════════════════════════════════════════════════════════════════
  async function _scThreeSystemsAI() {
    if (!global.GM || !global.P) return;
    if (!global.P.ai || !global.P.ai.key) return;
    // 频率控制：每 3 回合一次·或首回合立即一次以有开局反应
    var turn = GM.turn || 1;
    if (turn > 1 && (turn % 3) !== 0) return;
    // 避免重复调用
    if (GM._npcDecisions && GM._npcDecisions.generatedTurn === turn) return;

    try {
      var playerFac = (P.playerInfo && P.playerInfo.factionName) || '';
      // 推断势力类型·农耕/游牧/海商/割据/部落/宗教/海盗
      function _inferFacType(f) {
        if (!f) return '农耕';
        var hint = (f.type || f.category || f.culture || f.ideology || '') + (f.name || '') + (f.leader || '');
        if (/游牧|鞑靼|蒙古|女真|建州|后金|瓦剌|蒙兀|察哈尔|喀尔喀|科尔沁|卫拉特|漠南|漠北|鞑/.test(hint)) return '游牧';
        if (/海商|海寇|倭|倭寇|荷兰|葡萄牙|西班牙|郑|红夷/.test(hint)) return '海商';
        if (/起义|流寇|流民|饥民|白莲|闻香|义军|叛|反贼/.test(hint)) return '流寇';
        if (/藩|割据|土司|奢安/.test(hint)) return '割据';
        if (/吐蕃|西藏|喇嘛|番|僧/.test(hint)) return '宗教';
        return '农耕';
      }
      // 推断当前季节(便于建议劫掠/祭祀等季节性动作)
      function _inferSeason() {
        try {
          var mon = 0;
          if (typeof GM._gameMonth === 'number') mon = GM._gameMonth;
          else if (GM._gameDate) {
            var m = String(GM._gameDate).match(/(\d+)月/);
            if (m) mon = parseInt(m[1], 10) || 0;
          }
          if (mon >= 3 && mon <= 5) return '春';
          if (mon >= 6 && mon <= 8) return '夏';
          if (mon >= 9 && mon <= 11) return '秋';
          return '冬';
        } catch(e) { return '春'; }
      }
      var season = _inferSeason();
      // 构建精简上下文
      var hostileFacs = (GM.facs||[]).filter(function(f){
        if (!f || f.name === playerFac) return false;
        var s = f.strength || 0;
        return s >= 15;  // 太弱的不纳入
      }).slice(0, 6).map(function(f) {
        return {
          name: f.name,
          leader: f.leader || '',
          type: _inferFacType(f),
          strength: f.strength || 0,
          legitimacy: f.legitimacy || 0,
          lifePhase: f.lifePhase || 'stable',
          stance: f.diplomacyStance || 'neutral',
          hiddenAgenda: f.hiddenAgenda || '',
          morale: f.morale || 50,
          stability: f.stability || 50,
          provinces: (f.provinceIds||[]).slice(0, 4).join('、'),
          suzerain: f.liege || '',
          vassals: (f.vassals||[]).slice(0, 3).join('、')
        };
      });

      var parties = (GM.parties||[]).filter(function(p){ return (p.influence||0) > 15; }).slice(0, 6).map(function(p){
        var ps = GM.partyState ? GM.partyState[p.name] : null;
        return {
          name: p.name,
          leader: p.leader || '',
          influence: ps ? ps.influence : (p.influence||0),
          officeCount: ps ? ps.officeCount : 0,
          reputationBalance: ps ? ps.reputationBalance : 0,
          cohesion: ps ? ps.cohesion : (p.cohesion||50),
          conflictWith: ps ? (ps.conflictWith||[]).slice(0, 3) : (p.enemies||[]).slice(0, 3),
          currentAgenda: p.currentAgenda || ''
        };
      });

      var riskArmies = (GM.armies||[]).filter(function(a){
        return (a.mutinyRisk||0) >= 40 || (a.supply||100) < 40 || (a.payArrearsMonths||0) >= 2 || (a.state === 'marching') || (a.state === 'sieging');
      }).slice(0, 6).map(function(a){
        return {
          name: a.name,
          commander: a.commander || '',
          owner: a.faction || '',
          size: a.soldiers || a.size || 0,
          state: a.state || 'garrison',
          location: a.garrison || a.location || '',
          supply: a.supply || 0,
          morale: a.morale || 0,
          mutinyRisk: a.mutinyRisk || 0,
          payArrears: a.payArrearsMonths || 0
        };
      });

      // 近 2 回合编年关键事件
      var recentEvents = [];
      if (Array.isArray(GM._chronicle)) {
        recentEvents = GM._chronicle.filter(function(c){
          return c && (c.turn === turn || c.turn === turn-1);
        }).slice(-15).map(function(c){ return (c.type||'')+ ':' + (c.text||'').slice(0,60); });
      }

      // 玩家近 3 回合诏令(供 NPC 势力响应)
      var recentPlayerEdicts = [];
      if (Array.isArray(GM._edictTracker)) {
        recentPlayerEdicts = GM._edictTracker.filter(function(e) {
          return e && (turn - (e.turn||0)) <= 3;
        }).slice(-10).map(function(e) {
          return {
            id: e.id || '',
            turn: e.turn || 0,
            category: e.category || '',
            content: (e.content || '').slice(0, 100),
            status: e.status || '',
            region: e._affectedRegion || ''
          };
        });
      }
      // 御批回听结果(若有·含朝野反响)
      var efficacyBrief = '';
      if (GM._edictEfficacyReport && !GM._edictEfficacyReport.skipped) {
        var ef = GM._edictEfficacyReport;
        efficacyBrief = '上回合玩家代理强度:' + (ef.overallEfficacy||0) + '%';
        if (ef.oppositionSummary && ef.oppositionSummary.length) efficacyBrief += '·主要阻力:' + ef.oppositionSummary.slice(0, 3).join('·');
        if (ef.popularReaction) efficacyBrief += '·民间:' + ef.popularReaction.slice(0, 30);
      }

      var ctx = {
        turn: turn,
        date: GM._gameDate || '',
        season: season,
        playerFaction: playerFac,
        hostileFactions: hostileFacs,
        parties: parties,
        riskArmies: riskArmies,
        recentEvents: recentEvents,
        recentPlayerEdicts: recentPlayerEdicts,  // 新增·供 NPC 势力响应
        playerEfficacyBrief: efficacyBrief
      };

      var prompt = '你是推演 AI。基于以下三系统快照·为 NPC 势力/党派/将领分别规划未来 3 回合的自主行动。务必让势力 actions 丰富多元·不仅限军事·含日常治理/经济/外交/仪轨/季节性活动。\n\n' +
        '【三系统快照·JSON】\n' + JSON.stringify(ctx, null, 2) +
        '\n\n【任务】输出 JSON 结构：\n' +
        '{\n' +
        '  "factionActions": [\n' +
        '    {\n' +
        '      "faction":"势力名",\n' +
        '      "category":"military/daily/diplomatic/internal/religious/economic (6 类必分)",\n' +
        '      "action":"具体动作·见下方动作库",\n' +
        '      "target":"目标(势力/地点/角色/可选)",\n' +
        '      "rationale":"理由(对应 hiddenAgenda·性别/季节/lifePhase)",\n' +
        '      "likelyTurn":"可能发生回合(数字)",\n' +
        '      "scale":"小/中/大 (规模)",\n' +
        '      "precondition":"需要什么条件触发",\n' +
        '      "reactsToPlayerEdict":"(可选)若该 action 是对玩家某诏令的反应·填该诏令 id 或简述",\n' +
        '      "reactionType":"(可选)opportunity(机会窗口)/retaliate(报复)/align(顺从)/exploit(趁虚)/probe(试探)"\n' +
        '    }\n' +
        '  ],\n' +
        '  "partyActions": [{"party":"党派名","action":"弹劾/结社/上疏/结盟/罢黜/密谋/招揽/清议","target":"对象","rationale":"内幕动机","likelyTurn":"回合数"}],\n' +
        '  "generalActions": [{"general":"将领名","action":"请饷/告急/主战/主守/谢罪/请辞/密报/练兵/哗变/降敌","target":"上奏对象","rationale":"边情","likelyTurn":"回合数"}]\n' +
        '}\n\n' +
        '【势力 action 动作库·按势力 type 选择】\n' +
        '· 军事 military: 劫掠·征讨·围城·偷袭·调兵·筑寨·演武·设伏·叛变·投降·夜袭·攻坚·退兵·突围·布防\n' +
        '· 日常 daily: 屯田·筑城·修渠·开互市·抚流民·建粮仓·营造·纳粮·清田·核户·置驿\n' +
        '· 外交 diplomatic: 朝贡·结盟·和谈·遣使·联姻·递书·绝交·立盟·调解·宣战·纳款·请封\n' +
        '· 内务 internal: 内乱·分裂·清洗·改制·立嗣·继位·迁都·改元·祭告·大丧·赐姓·恩赦\n' +
        '· 礼法 religious: 祭天·告庙·封禅·大婚·封册·巡幸·赦囚·求雨·祷祈·降诏\n' +
        '· 经济 economic: 加税·减赋·扩市·开关·封禁·发行·赐赉·赈济·铸币·盐铁\n' +
        '\n' +
        '【按势力类型差异化建议】\n' +
        '· 游牧势力(后金/蒙古/女真)：秋冬必有劫掠(春夏防御·秋高马肥之际劫掠边郡)·夏季会盟/祭祀·冬季打草谷\n' +
        '· 农耕势力：春耕秋收之时不宜大征战·春祭秋报·冬令征伐·夏季多内修\n' +
        '· 海商/海寇(郑氏/荷兰/倭寇)：夏秋风季劫掠沿海·冬春隐伏·常与明朝互市\n' +
        '· 流寇/起义(陕北饥民/白莲)：抢粮为生·春冬缺粮时活跃·秋季暂伏·夏季流动\n' +
        '· 割据藩镇(奢安之乱/土司)：割据自保·常名义臣服实则自治·请封·请兵权\n' +
        '· 宗教势力(吐蕃/喇嘛)：祭祀·朝贡·求赐·少主动军事\n' +
        '\n' +
        '【季节当前 = ' + season + '】\n' +
        '· 春：耕作/开市/春祭/议和·游牧准备劫掠但未动\n' +
        '· 夏：农忙/筑城/结盟/内修·农耕少征战·游牧休养\n' +
        '· 秋：游牧劫掠高峰·秋收·大型军事行动常启动·海寇开始活跃\n' +
        '· 冬：守御/屯粮/祭天·缺粮势力劫掠·大征伐常在此时\n' +
        '\n' +
        '【要求】\n' +
        '1. factionActions 至少 5-10 条·按势力类型差异化+当前季节·不要千篇一律宣战\n' +
        '2. 每个 category 至少出现 1-2 次·不得全部军事\n' +
        '3. 游牧势力+秋冬必有劫掠 action·内容具体(劫某县某路·掳掠多少人畜)\n' +
        '4. 农耕势力冬季可有征伐·但春夏以内务/礼法为主\n' +
        '5. rationale 必须对应 hiddenAgenda/季节/lifePhase·不能模糊\n' +
        '6. precondition 具体化(如"等秋高马肥""借大丧之机")\n' +
        '7. ★【响应玩家】至少 30%-40% 的 factionActions 必须填 reactsToPlayerEdict + reactionType·指出该 action 是针对玩家某条诏令的响应·例:\n' +
        '   · 玩家赈陕→后金趁明廷财困南下(opportunity·exploit)\n' +
        '   · 玩家加派剿饷→流寇蜂起(retaliate)·蒙古瞅边防空虚劫掠(exploit)\n' +
        '   · 玩家重用东林→阉党密谋反扑(retaliate)·浙党观望(probe)\n' +
        '   · 玩家封册附庸→他势力来朝贡试探(probe·align)\n' +
        '   · 玩家议和→敌方得寸进尺要求更大让步(exploit)·或感激停劫(align)\n' +
        '   · 玩家怠政·recentPlayerEdicts 少→各势力普遍 exploit\n' +
        '8. partyActions/generalActions 3-6 条·按 prev 规范·党派/将领也应响应玩家近期行为\n' +
        '9. 不臆造未在快照中的 NPC·不用游戏时间之后的史实\n' +
        '10. 若 hostileFactions 为空则 factionActions=[]\n' +
        '11. playerEfficacyBrief 若显示玩家代理弱+阻力大·NPC 势力/党派应更激进(exploit/retaliate)·反之则更收敛(align/probe)\n' +
        '12. 只输出 JSON·无其他文字';

      var result;
      try {
        if (typeof callAISmart === 'function') {
          result = await callAISmart(prompt, 3000, {
            maxRetries: 1,
            priority: 'background',
            timeoutMs: 30000,
            fetchMaxRetries: 1,
            tier: (typeof _useSecondaryTier === 'function' && _useSecondaryTier()) ? 'secondary' : undefined   // 【降本2026-06-19】NPC行动池(后台批量)走次 API
          });
        } else if (typeof callAI === 'function') {
          result = await callAI(prompt, 3000, null, (typeof _useSecondaryTier === 'function' && _useSecondaryTier()) ? 'secondary' : undefined, {
            priority: 'background',
            timeoutMs: 30000,
            maxRetries: 1
          });
        }
      } catch(e) {
        console.warn('[NPC 决策器] AI 调用失败', e);
        return;
      }

      if (!result) return;
      var text = typeof result === 'string' ? result : (result.text || result.content || JSON.stringify(result));
      var parsed = (typeof extractJSON === 'function') ? extractJSON(text) : null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        console.warn('[NPC 决策器] JSON 解析失败', text.slice(0, 200));
        return;
      }

      GM._npcDecisions = {
        generatedTurn: turn,
        factionActions: Array.isArray(parsed.factionActions) ? parsed.factionActions.slice(0, 10) : [],
        partyActions: Array.isArray(parsed.partyActions) ? parsed.partyActions.slice(0, 10) : [],
        generalActions: Array.isArray(parsed.generalActions) ? parsed.generalActions.slice(0, 10) : []
      };

      // 写入编年史(仅 type 摘要·不会喧宾夺主)
      if (!GM._chronicle) GM._chronicle = [];
      var total = GM._npcDecisions.factionActions.length + GM._npcDecisions.partyActions.length + GM._npcDecisions.generalActions.length;
      if (total > 0) {
        if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
          turn: turn, date: GM._gameDate || '',
          type: 'NPC 预规划',
          text: 'NPC 预规划·势力 ' + GM._npcDecisions.factionActions.length + ' 条·党派 ' + GM._npcDecisions.partyActions.length + ' 条·将领 ' + GM._npcDecisions.generalActions.length + ' 条(生效于未来推演)',
          tags: ['NPC', '决策', 'AI']
        });
      }
      console.log('[NPC 决策器] 已生成 '+total+' 条·回合'+turn);
    } catch(e) {
      console.warn('[NPC 决策器] 异常', e);
    }
  }

  // 构建 NPC 决策注入文本(供 sysP 使用)
  function buildNpcDecisionsForSysP() {
    if (!global.GM || !GM._npcDecisions) return '';
    var d = GM._npcDecisions;
    var out = '';
    if ((d.factionActions||[]).length > 0) {
      out += '\n\n【NPC 势力预规划·AI 推演时优先从此展开·而非凭空】';
      // 按 category 分组·便于 AI 读取
      var catMap = { military:'军事', daily:'日常', diplomatic:'外交', internal:'内务', religious:'礼法', economic:'经济' };
      var byCat = { military:[], daily:[], diplomatic:[], internal:[], religious:[], economic:[], other:[] };
      d.factionActions.forEach(function(fa) {
        var c = fa.category || 'other';
        if (byCat[c]) byCat[c].push(fa); else byCat.other.push(fa);
      });
      Object.keys(byCat).forEach(function(k) {
        if (byCat[k].length === 0) return;
        out += '\n ['+(catMap[k]||'其他')+']';
        byCat[k].forEach(function(fa) {
          var sc = fa.scale ? ('·'+fa.scale) : '';
          var reactMark = '';
          if (fa.reactsToPlayerEdict) {
            var rtMap = { opportunity:'机会', retaliate:'报复', align:'顺从', exploit:'趁虚', probe:'试探' };
            reactMark = '·[响应玩家'+(rtMap[fa.reactionType]||'')+']';
          }
          out += '\n  · ' + fa.faction + '·' + fa.action + (fa.target?('·'+fa.target):'') + sc + reactMark + '·' + (fa.rationale||'').slice(0,70) + (fa.likelyTurn?('·T'+fa.likelyTurn):'') + (fa.precondition?('·前提:'+fa.precondition.slice(0,30)):'');
        });
      });
    }
    if ((d.partyActions||[]).length > 0) {
      out += '\n\n【党派预规划】';
      d.partyActions.forEach(function(pa) {
        out += '\n  · ' + pa.party + '·' + pa.action + (pa.target?('·'+pa.target):'') + '·' + (pa.rationale||'').slice(0,80);
      });
    }
    if ((d.generalActions||[]).length > 0) {
      out += '\n\n【将领预规划】';
      d.generalActions.forEach(function(ga) {
        out += '\n  · ' + ga.general + '·' + ga.action + (ga.target?('·上'+ga.target):'') + '·' + (ga.rationale||'').slice(0,80);
      });
    }
    return out;
  }

  // ====== 统一入口 ======
  function initThreeSystemsOnStart() {
    if (!global.GM) return;
    try {
      // 1. 势力
      if (Array.isArray(GM.facs)) GM.facs.forEach(extendFactionFields);
      // 2. 省份-势力反向索引
      buildProvinceOwnerIndex();
      // 3. 党派量化状态
      primePartyStrife();
      initPartyState();
      _updatePartyState({initialize:true});
      // 4. 军队
      if (Array.isArray(GM.armies)) GM.armies.forEach(extendArmyFields);
      // 5. 敌对势力军队兜底
      backfillHostileFactionArmies();
      // 6. 人物社交网络
      if (Array.isArray(GM.chars)) GM.chars.forEach(extendCharacterSocialFields);
      if (global.RelGraph && typeof global.RelGraph.syncCharRefs === 'function' && Array.isArray(GM.chars)) {
        GM.chars.forEach(function(ch) {
          try { global.RelGraph.syncCharRefs(ch, global.GM); } catch(_) {}
        });
      }
      inferCharacterNetworks();
      console.log('[三系统扩展] 完成·势力+', (GM.facs||[]).length, '·党派+', Object.keys(GM.partyState||{}).length, '·军队+', (GM.armies||[]).length, '·角色+', (GM.chars||[]).length);
    } catch(e) {
      console.warn('[三系统扩展] 初始化异常', e);
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  //  波5 · 跨系统联动(事件总线)
  //  军事→势力 · 势力→党争 · 党争→军事
  // ══════════════════════════════════════════════════════════════════════
  var _crossLinksWired = false;
  function _wireCrossSystemLinks() {
    if (_crossLinksWired) return;  // 防重复·一次游戏进程只连一次
    if (!global.GameEventBus || typeof global.GameEventBus.on !== 'function') return;
    _crossLinksWired = true;

    // ─── 军事→势力 ───
    // 战败：faction strength-5·legitimacy-3·士气 morale-8
    // ★批丙 C3 裁定(2026-07-22)：'army:defeat' 全库无 emitter=死链·本监听器从不触发。同一「战败方
    //   实力/合法性/士气损」语义已由 tm-world-reactors.js WorldReactors.Military.onBattleResolved 承载
    //   (同值 strength-5/legitimacy-3/morale-8·2026-07-22 默认 ON·真接线 tm-military.js:705·自带
    //   _battleSettledFactions 双算护栏)。故此死链保持退役·不补 emitter——补则与 world-reactors 双扣同一账。
    //   详见批丙验收单 C3 裁定书。
    global.GameEventBus.on('army:defeat', function(data) {
      if (!global.GM || !data || !data.owner) return;
      var f = (GM.facs||[]).find(function(x){return x.name === data.owner;});
      if (f) {
        f.strength = Math.max(0, (f.strength||0) - 5);
        f.legitimacy = Math.max(0, (f.legitimacy||0) - 3);
        f.morale = Math.max(0, (f.morale||0) - 8);
        if (!GM._chronicle) GM._chronicle = [];
        if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
          turn: GM.turn||0, date: GM._gameDate||'',
          type: '军事↔势力',
          text: data.owner + ' 战败·strength-5·legitimacy-3·morale-8',
          tags: ['联动','军事','势力']
        });
      }
    });

    // 战胜并占领：setProvinceOwner
    global.GameEventBus.on('army:victoryOccupy', function(data) {
      if (!data || !data.victor || !data.province) return;
      if (typeof setProvinceOwner === 'function') {
        setProvinceOwner(data.province, data.victor, '战胜占领');
      }
      var f = (global.GM && GM.facs || []).find(function(x){return x.name === data.victor;});
      if (f) {
        f.strength = Math.min(100, (f.strength||0) + 5);
        f.legitimacy = Math.min(100, (f.legitimacy||0) + 2);
      }
    });

    // 兵变：owner strength/legitimacy 大挫·对应将领 loyalty 崩溃
    global.GameEventBus.on('army:mutiny', function(data) {
      if (!global.GM || !data || !data.army) return;
      var a = (GM.armies||[]).find(function(x){return x.name === data.army;});
      if (a) {
        a.loyalty = 0;
        a.morale = Math.max(10, a.morale - 20);
        a.state = 'routed';
      }
      if (a && a.faction) {
        var f = (GM.facs||[]).find(function(x){return x.name === a.faction;});
        if (f) {
          f.strength = Math.max(0, (f.strength||0) - 10);
          f.legitimacy = Math.max(0, (f.legitimacy||0) - 5);
          f.stability = Math.max(0, (f.stability||0) - 10);
        }
      }
    });

    // ─── 势力→党争 ───
    // 势力崩溃：附党失根(cohesion -30·influence -20)
    global.GameEventBus.on('faction:collapse', function(data) {
      if (!global.GM || !data || !data.faction) return;
      if (!GM.partyState) return;
      Object.keys(GM.partyState).forEach(function(pn) {
        var ps = GM.partyState[pn];
        var party = (GM.parties||[]).find(function(p){return p.name === pn;});
        if (!party) return;
        if (party.faction === data.faction) {
          ps.cohesion = Math.max(0, ps.cohesion - 30);
          ps.influence = Math.max(0, ps.influence - 20);
          if (!GM._chronicle) GM._chronicle = [];
          if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
            turn: GM.turn||0, date: GM._gameDate||'',
            type: '势力↔党派',
            text: data.faction + ' 崩溃·'+pn+' 失根 cohesion-30·influence-20',
            tags: ['联动','势力','党派']
          });
        }
      });
    });

    // 势力陷入战争：其内各党凝聚力 +5(共同对外)
    global.GameEventBus.on('faction:declareWar', function(data) {
      if (!global.GM || !GM.partyState) return;
      Object.keys(GM.partyState).forEach(function(pn) {
        var ps = GM.partyState[pn];
        ps.cohesion = Math.min(100, ps.cohesion + 5);
      });
    });

    // ─── 党争→军事 ───
    // 首辅换党·同党武将升迁(标记用于下回合 AI 推演)
    global.GameEventBus.on('party:ministershipChange', function(data) {
      if (!global.GM || !data || !data.newParty) return;
      (GM.armies||[]).forEach(function(a) {
        if (!a.commander) return;
        var ch = (GM.chars||[]).find(function(c){return c.name === a.commander;});
        if (ch && ch.party === data.newParty) {
          a._favoredByMinister = true;
          a._favoredTurn = GM.turn||0;
          a.loyalty = Math.min(100, (a.loyalty||60) + 5);
        }
      });
    });

    // 清党：同党武将 loyalty 骤降(恐惧清算)
    global.GameEventBus.on('party:purge', function(data) {
      if (!global.GM || !data || !data.party) return;
      (GM.armies||[]).forEach(function(a) {
        if (!a.commander) return;
        var ch = (GM.chars||[]).find(function(c){return c.name === a.commander;});
        if (ch && ch.party === data.party) {
          a.loyalty = Math.max(0, (a.loyalty||60) - 25);
          a.mutinyRisk = Math.min(100, (a.mutinyRisk||0) + 20);
        }
      });
    });

    // 弹劾成功：对应人物 opportunismScore 微调(投机者看风使舵)
    global.GameEventBus.on('party:impeachSucceed', function(data) {
      if (!global.GM || !data || !data.target) return;
      var ch = (GM.chars||[]).find(function(c){return c.name === data.target;});
      if (ch && ch.party && GM.partyState && GM.partyState[ch.party]) {
        GM.partyState[ch.party].recentImpeachLose = (GM.partyState[ch.party].recentImpeachLose||0) + 1;
      }
    });

    console.log('[三系统联动] 事件总线钩子已连接');
  }

  // 波2 势力更新后检查 collapse → 广播事件
  var _prevFactionCollapseCheck = _updateFactionState;
  _updateFactionState = function() {
    _prevFactionCollapseCheck();
    if (!global.GM || !Array.isArray(GM.facs)) return;
    GM.facs.forEach(function(f) {
      if (f._collapsing && !f._collapseEventFired) {
        f._collapseEventFired = true;
        try {
          if (global.GameEventBus && global.GameEventBus.emit) {
            global.GameEventBus.emit('faction:collapse', { faction: f.name, leader: f.leader });
          }
        } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-three-systems-ext');}catch(_){}}
      } else if (!f._collapsing && f._collapseEventFired) {
        f._collapseEventFired = false;
      }
    });
  };

  // 暴露
  global.ThreeSystemsExt = {
    extendFactionFields: extendFactionFields,
    initPartyState: initPartyState,
    buildProvinceOwnerIndex: buildProvinceOwnerIndex,
    getFactionProvinces: getFactionProvinces,
    setProvinceOwner: setProvinceOwner,
    extendArmyFields: extendArmyFields,
    extendCharacterSocialFields: extendCharacterSocialFields,
    backfillHostileFactionArmies: backfillHostileFactionArmies,
    inferCharacterNetworks: inferCharacterNetworks,
    initThreeSystemsOnStart: initThreeSystemsOnStart,
    // 波2 回合循环
    updateFactionState: _updateFactionState,
    updatePartyState: _updatePartyState,
    primePartyState: function(){return _updatePartyState({initialize:true});},
    primePartyStrife: primePartyStrife,
    partyOfficeSnapshot: partyOfficeSnapshot,
    updateMilitaryState: _updateMilitaryState,
    updateThreeSystemsOnEndTurn: updateThreeSystemsOnEndTurn,
    // 波3 NPC AI 决策器
    scThreeSystemsAI: _scThreeSystemsAI,
    buildNpcDecisionsForSysP: buildNpcDecisionsForSysP
  };
  global.updateThreeSystemsOnEndTurn = updateThreeSystemsOnEndTurn;
  global.scThreeSystemsAI = _scThreeSystemsAI;
  global.buildNpcDecisionsForSysP = buildNpcDecisionsForSysP;

  // 便捷顶级别名(供其他模块和 AI applier 直接调用)
  global.getFactionProvinces = getFactionProvinces;
  global.setProvinceOwner = setProvinceOwner;

  // 开局信件·sc.openingLetters 在 T1 自动 push 到 GM.letters·作为 NPC 来信
  function _activateOpeningLetters() {
    if (!global.GM || !global.P) return;
    if ((GM.turn || 1) !== 1) return;
    // 已激活过则跳过
    if (GM._openingLettersActivated) return;
    // 从当前剧本查 openingLetters
    var sc = null;
    try {
      if (typeof findScenarioById === 'function' && GM.sid) sc = findScenarioById(GM.sid);
    } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-three-systems-ext');}catch(_){}}
    if (!sc || !Array.isArray(sc.openingLetters) || sc.openingLetters.length === 0) { GM._openingLettersActivated = true; return; }
    if (!Array.isArray(GM.letters)) GM.letters = [];
    var _days = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : ((P.time && P.time.daysPerTurn) || 30);
    var playerInfo = GM.playerInfo || P.playerInfo || {};
    var playerName = playerInfo.characterName || sc.emperor || '天子';
    var route = typeof _ltPlayerRoute === 'function' ? _ltPlayerRoute(GM) : null;
    sc.openingLetters.forEach(function(tpl) {
      if (!tpl || !tpl.from) return;
      // 若此信已存在(按 from+subjectLine 去重)则跳过
      var subject = tpl.subjectLine || tpl.title || '';
      var existing = GM.letters.find(function(l){
        return l && ((tpl.id && l.id === tpl.id) || ((l.isOpening || l._fromOpeningLetter) && l.from === tpl.from && (l.subjectLine || l.title || '') === subject));
      });
      if (existing && existing._fromOpeningLetter) return;
      var letter = {
        id: 'op_ltr_' + (tpl.from || '') + '_' + Math.random().toString(36).slice(2, 6),
        from: tpl.from,
        fromId: tpl.fromId,
        to: tpl.to || playerName,
        toId: tpl.toId,
        fromLocation: tpl.fromLocation || '',
        toLocation: tpl.toLocation || '京师',
        letterType: tpl.letterType || 'personal',
        urgency: tpl.urgency || 'normal',
        // R: 字段名统一为 _cipher（渲染端读 l._cipher，下划线开头表"非剧情字段"惯例）
        _cipher: tpl.cipher || tpl._cipher || 'none',
        subjectLine: subject,
        content: tpl.content || '',
        suggestion: tpl.suggestion || '',
        sentTurn: 1,
        sentDate: GM._gameDate || '',
        deliveryTurn: 1,  // 开局即送达·无需等驿
        status: 'delivered',
        _replyExpected: tpl.replyExpected !== false,
        _npcInitiated: true,
        _fromOpeningLetter: true,
        _historicalRef: tpl._historicalRef || '',
        _background: tpl._background || '',
        isOpening: true
      };
      if (existing) {
        // The start constructor may already have copied the scenario row. Fill its runtime envelope without adding a second letter or resetting a read/replied letter.
        Object.keys(letter).forEach(function(k){
          if (existing[k] == null || existing[k] === '') existing[k] = letter[k];
        });
        existing._fromOpeningLetter = true;
        return;
      }
      GM.letters.push(letter);
      if (route && route(letter) !== 'in') return;  // 署名去函、他人私信不触发“来信”提示或上书记忆
      // 记忆：上书者记下此次陈奏
      try {
        if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember && tpl.from) {
          var _opMem = '自' + (tpl.fromLocation||'远方') + '上书天子' + (tpl.subjectLine ? '《'+String(tpl.subjectLine).slice(0,20)+'》' : '') + '：' + String(tpl.content||'').slice(0, 60);
          NpcMemorySystem.remember(tpl.from, _opMem, '忧', 7, '天子', {
            type: 'dialogue',
            source: 'witnessed',
            credibility: 100
          });
        }
      } catch(_opMe) {}
      // 提示 toast
      if (typeof toast === 'function') toast((tpl.from || '远方') + ' 来信·' + (tpl.subjectLine || '').slice(0, 20));
      // 写 evtLog 让玩家面板可见
      if (typeof addEB === 'function') addEB('传书', (tpl.from||'') + ' 来信·' + (tpl.subjectLine || '').slice(0, 30));
      // 写编年
      if (!GM._chronicle) GM._chronicle = [];
      if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
        turn: 1, date: GM._gameDate || '',
        type: '开局来信',
        text: '【开局·鸿雁】' + tpl.from + ' 自 ' + (tpl.fromLocation||'远方') + ' 来书：' + (tpl.subjectLine || '').slice(0, 40),
        tags: ['开局', '传书', tpl.from || '']
      });
      console.log('[开局信件激活] ' + tpl.from + ' → ' + (tpl.to || playerName));
    });
    GM._openingLettersActivated = true;
  }

  // 开局事件(isOpeningEvent/triggerTurn:1)自动 push 到 GM.currentIssues·让玩家首回合看到并选择
  function _activateOpeningEvents() {
    if (!global.GM || !global.P) return;
    var turn = GM.turn || 1;
    // 仅在 T1 处理·避免重复
    if (turn !== 1) return;
    if (!GM.currentIssues) GM.currentIssues = [];
    // 剧本隔离根治：开局事件只读当前局 GM.events(单剧本干净副本)·不读跨剧本累积的 P.events 库
    // (官方天启快照常驻·会让绍宋首回合冒出天启的开局事件)。旧档无 GM.events 时按 sid 过滤 P 兜底。
    var _evList = (GM && Array.isArray(GM.events)) ? GM.events
      : (typeof _tmActiveScenarioRows==='function' ? _tmActiveScenarioRows(P.events) : (Array.isArray(P.events)?P.events:[]));
    if (!_evList.length) return;
    _evList.forEach(function(e) {
      if (!e || e._openingActivated) return;
      var shouldOpen = (e.isOpeningEvent === true) || (e.triggerTurn === 1);
      if (!shouldOpen) return;
      // 避免重复 push
      if (GM.currentIssues.some(function(i){ return i.sourceEventId === e.id || i.title === e.name; })) return;
      var issue = {
        id: 'issue_' + (e.id || Math.random().toString(36).slice(2, 8)),
        sourceEventId: e.id || '',
        title: e.name || '开局要务',
        description: e.narrative || e.description || '',
        category: e.importance === '关键' ? '关键决策' : (e.affectedRegion ? '地方·' + e.affectedRegion : '要事'),
        severity: e.importance === '关键' ? 'urgent' : 'high',
        status: 'pending',
        raisedTurn: 1,
        raisedDate: GM._gameDate || '',
        choices: Array.isArray(e.choices) ? e.choices.slice() : [],
        linkedChars: e.linkedChars || [],
        linkedFactions: e.linkedFactions || [],
        affectedRegion: e.affectedRegion || '',
        longTermConsequences: e.longTermConsequences || null,
        historicalNote: e.historicalNote || '',
        isOpening: true
      };
      GM.currentIssues.push(issue);
      e._openingActivated = true;
      e.triggered = true;
      // 同步写入编年
      if (!GM._chronicle) GM._chronicle = [];
      if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
        turn: 1, date: GM._gameDate || '',
        type: '开局要务',
        text: '【' + (e.name || '') + '】' + (e.description || e.narrative || '').slice(0, 120),
        tags: ['开局', e.importance || '重要'].concat(e.affectedRegion ? [e.affectedRegion] : [])
      });
      console.log('[开局事件激活] ' + e.name + ' → currentIssues');
    });
  }

  // 注册到 GameHooks 的 enterGame:after 和 startGame:after
  if (global.GameHooks && typeof global.GameHooks.on === 'function') {
    global.GameHooks.on('enterGame:after', function(){
      try { initThreeSystemsOnStart(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '三系统扩展] enterGame:after 异常') : console.warn('[三系统扩展] enterGame:after 异常', e); }
      try { _wireCrossSystemLinks(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '三系统联动] wire 异常') : console.warn('[三系统联动] wire 异常', e); }
      try { _activateOpeningEvents(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '开局事件] enterGame:after 异常') : console.warn('[开局事件] enterGame:after 异常', e); }
      try { _activateOpeningLetters(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '开局信件] enterGame:after 异常') : console.warn('[开局信件] enterGame:after 异常', e); }
    });
    global.GameHooks.on('startGame:after', function(){
      try { initThreeSystemsOnStart(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '三系统扩展] startGame:after 异常') : console.warn('[三系统扩展] startGame:after 异常', e); }
      try { _wireCrossSystemLinks(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '三系统联动] wire 异常') : console.warn('[三系统联动] wire 异常', e); }
      try { _activateOpeningEvents(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '开局事件] startGame:after 异常') : console.warn('[开局事件] startGame:after 异常', e); }
      try { _activateOpeningLetters(); } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, '开局信件] startGame:after 异常') : console.warn('[开局信件] startGame:after 异常', e); }
    });
  }
  // 脚本加载即尝试 wire(若事件总线已就绪)
  try { _wireCrossSystemLinks(); } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-three-systems-ext');}catch(_){}}

})(typeof window !== 'undefined' ? window : this);
