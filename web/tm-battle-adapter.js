/* tm-battle-adapter.js — 御驾亲征接入 · Phase 1「适配器」
 * 把主游戏交战双方的 army.units[](队·Phase0 派生)转成战术原型 `startBattle(config)` 的入参。
 * 纯数据转换(读 GM 不改 GM)·朝代中立(方名由 faction 派生)·规模压缩(场上≤35队/方·超出入 reserves 波次)。
 * 依赖:window.TMArmyUnits(Phase0·units[] 派生/自愈)。node 测试时回退 a.units。
 */
(function () {
  'use strict';

  /* 历练 → 品质(vetFromQuality 的逆·喂原型 effStr 的 quality 段) */
  function qualityFromVet(v) {
    v = +v || 0;
    return v >= 55 ? '精锐' : v >= 40 ? '精兵' : v >= 25 ? '普通' : '新募';
  }

  /* 主将名 → 战斗 gen{n,valor,mil,int}(翻 GM.chars·缺则中庸默认·永不崩) */
  function resolveCommander(commander, GMref, commanderId) {
    var object = commander && typeof commander === 'object' ? commander : null;
    var name = String(object ? (object.name || object['姓名'] || '') : (commander || '')).trim();
    commanderId = commanderId || (object && (object.id || object.characterId || object.charId)) || '';
    var g = GMref || (typeof window !== 'undefined' && window.GM) || (typeof GM !== 'undefined' ? GM : null);
    var c = null;
    if (g && Array.isArray(g.chars) && (name || commanderId)) {
      var stableRef = commanderId || name;
      var idMatches = g.chars.filter(function(ch) {
        if (!ch) return false;
        return [ch.id, ch.characterId, ch.charId].some(function(id) { return id != null && String(id) === String(stableRef); });
      });
      if (idMatches.length === 1) c = idMatches[0];
      if (!c && !commanderId && name) {
        var nameMatches = g.chars.filter(function(ch) { return ch && (ch.name === name || ch['姓名'] === name); });
        // 同名人物没有稳定 ID 时宁可使用中庸默认，也不能绑定到数组中的第一个人。
        if (nameMatches.length === 1) c = nameMatches[0];
      }
    }
    return { character: c, name: name, requestedId: commanderId };
  }
  function genFor(commander, GMref, commanderId) {
    var resolved = resolveCommander(commander, GMref, commanderId), c = resolved.character, name = resolved.name, defaultStats = [];
    function pick(o, keys, d) {
      var pools = o ? [o, o.abilities, o.stats, o.attributes, o.capabilities] : [];
      for (var p = 0; p < pools.length; p++) for (var k = 0; k < keys.length; k++) {
        var raw = pools[p] && pools[p][keys[k]];
        if ((typeof raw !== 'number' && typeof raw !== 'string') || String(raw).trim() === '') continue;
        var n = Number(raw); if (Number.isFinite(n)) return Math.max(0, Math.min(100, Math.round(n)));
      }
      defaultStats.push(keys[0]); return d;
    }
    var g = GMref || (typeof window !== 'undefined' && window.GM) || (typeof GM !== 'undefined' ? GM : null);
    var portrait = (c && typeof c.portrait === 'string' && c.portrait.trim()) ? c.portrait.trim() : '';
    if (!portrait && c && typeof c.avatar === 'string' && c.avatar.trim()) portrait = c.avatar.trim();
    if (!portrait && g) {
      var empObj = g.emperor || g.player || null;
      var empName = empObj && (empObj.name || empObj['姓名'] || empObj.emperorName || '');
      if (empObj && name && empName && (empName === name || name.indexOf(empName) >= 0) && typeof empObj.portrait === 'string' && empObj.portrait.trim()) {
        portrait = empObj.portrait.trim();
      }
    }
    if (!portrait && (name || (c && (c.name || c['姓名'])))) {
      try {
        var wa = typeof window !== 'undefined' && window.TM && window.TM.WorkshopAssets;
        if (wa && typeof wa.portraitFor === 'function') portrait = String(wa.portraitFor((c && (c.name || c['姓名'])) || name) || '').trim();
      } catch (e) { /* workshop portrait lookup is optional */ }
    }
    return {
      n: (c && (c.name || c['姓名'])) || name || '裨将',
      characterId: c ? String(c.id || c.characterId || c.charId || '') : '',
      portrait: portrait,
      recognized: !!c, role: name || c || resolved.requestedId ? 'commander' : 'deputy',
      available: !(c && (c.alive === false || c.dead === true || c.capturedBy)),
      defaultStats: defaultStats,
      valor: pick(c, ['valor', '武力', '勇武', '武勇'], 60),
      mil: pick(c, ['military', '军事', '统率', '将略', 'mil'], 62),
      int: pick(c, ['intelligence', '智力', '智谋', '智', 'int'], 55)
    };
  }
  /* 麾下分队主官(裨将·主将的削弱影子·避免每队都成具名英雄) */
  function deputyGen(gen) {
    return { n: '裨将', role: 'deputy', valor: Math.max(38, gen.valor - 18), mil: Math.max(38, gen.mil - 14), int: Math.max(38, gen.int - 8) };
  }

  /* 装备态→品质降级(武库供械不足→战术战斗品质降·与 calculateArmyStrength equipMod 呼应) */
  var _QTIERS = ['新募', '普通', '精兵', '精锐'];
  function degradeQualityByEquip(q, condition) {
    var c = String(condition || '');
    var drop = /严重不足|匮乏|奇缺/.test(c) ? 2 : /简陋|破败|朽钝|不足|短缺/.test(c) ? 1 : 0;
    if (!drop) return q;
    var i = _QTIERS.indexOf(q); if (i < 0) i = 1;
    return _QTIERS[Math.max(0, i - drop)];
  }
  /* 原型 flag 覆盖层认的修饰位(与 proto hasFlag 注入点对齐·§3"LLM直出flag拼装") */
  var TOKEN_FLAGS = { elite: 1, heavy: 1, shield: 1, baggage: 1, shock: 1, scare: 1, slow: 1, antiCav: 1 };
  /* 队 → 兵牌(原型 roster 单位形状:type/sub/name/soldiers/mor/training/quality/supply/gen/id/parentArmyId[/flags]) */
  function unitToToken(u, army, gen) {
    var tok = {
      id: u.id, parentArmyId: u.parentArmyId != null ? u.parentArmyId : (army && army.id) || null,
      type: u.arm || 'step', sub: u.sub || 'sword',
      name: u['番号'] || u.name || (army && army.name) || '队',
      soldiers: Math.max(0, Math.round(Number(u.men) || 0)),
      mor: Math.round(army && army.morale != null ? Number(army.morale) : 60),
      training: Math.round(army && army.training != null ? Number(army.training) : 50),
      quality: degradeQualityByEquip(qualityFromVet(u['历练']), army && army.equipmentCondition),
      supply: Math.round(army && army.supply != null ? Number(army.supply) : 80),
      gen: gen
    };
    if (u.cardArt || u.portrait || u.image) tok.cardArt = String(u.cardArt || u.portrait || u.image).trim();
    if (Array.isArray(u.flags) && u.flags.length) {   // 修饰位透传(识别瀑布正则+LLM词典直出)·原型 spread 进 sim 单位·hasFlag 消费
      var fl = u.flags.filter(function (f) { return TOKEN_FLAGS[f]; });
      if (fl.length) tok.flags = fl;
    }
    return tok;
  }

  function armyUnits(a) {
    var us = ((typeof window !== 'undefined' && window.TMArmyUnits) ? window.TMArmyUnits.ensureArmyUnits(a) : (a && a.units)) || [];
    return us;
  }

  /* 一方军群 → 兵牌列表(每军:首队挂主将·余队挂裨将·联军合流=多军汇一方) */
  function sideTokens(armies, GMref, emperorArmyId) {
    var out = [];
    (armies || []).forEach(function (a) {
      if (!a) return;
      var commanderId = a.commanderId || a.commanderCharacterId || a.generalId || a.leaderId || '';
      var us = armyUnits(a), gen = genFor(a.commander, GMref, commanderId), dep = deputyGen(gen);
      var isEmp = emperorArmyId != null && (a.id === emperorArmyId);
      us.filter(function (u) { return u && Number(u.men) > 0; }).forEach(function (u, i) {
        var tok = unitToToken(u, a, i === 0 ? gen : dep);
        tok.commandGen = gen; tok.commandKey = gen.characterId ? 'id:' + gen.characterId : 'army:' + a.id;
        if (isEmp && i === 0) tok.emperor = true;   // 御营=御驾亲征者所在军的首队(天子亲临·护住御营)
        out.push(tok);
      });
    });
    return out;
  }

  /* 省名 → 确定性地图种子(同址每战一致·喂 genMap) */
  function provinceSeed(name) {
    var s = String(name || ''), h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return (h >>> 0) || 1;
  }

  /* 省地形标签 → genMap 地形档(§8 适配器·dens/biome/语义位)。标签缺省→默认随机感(dens 0.3)
   * 词素(morpheme)表:各原子地貌 {dens:林障密度, biome:PROC_BIOMES主题键, 语义位?}。
   * 语义位:coast(沿海)/island(群岛)/desert(荒漠·绿洲)/wetland(河套·水乡)/fort(边塞·边堡)——透传原型据以生军事地貌/新主题。
   * 无分隔复合词(如"山地海岸"/"寒地岛屿林海")由 _matchMorphemes 长词优先扫子串拆解·全部观测词皆命中(不再落默认 dens0.3)。 */
  var TERRAIN_PROFILE = {
    '平原': { dens: 0.18, biome: 'plain' }, '草原': { dens: 0.10, biome: 'plain' }, '高原': { dens: 0.26, biome: 'plain' },
    '丘陵': { dens: 0.34, biome: 'verdant' }, '山地': { dens: 0.52, biome: 'verdant' }, '山林': { dens: 0.46, biome: 'verdant' },
    '林地': { dens: 0.40, biome: 'verdant' }, '林海': { dens: 0.50, biome: 'verdant' }, '盆地': { dens: 0.24, biome: 'verdant' }, '河谷': { dens: 0.28, biome: 'verdant' },
    '沿海': { dens: 0.22, biome: 'verdant', coast: true }, '海岸': { dens: 0.24, biome: 'verdant', coast: true },
    '群岛': { dens: 0.18, biome: 'verdant', coast: true, island: true }, '岛屿': { dens: 0.20, biome: 'verdant', coast: true, island: true }, '半岛': { dens: 0.22, biome: 'verdant', coast: true },
    '边塞': { dens: 0.30, biome: 'snow', fort: true }, '边堡': { dens: 0.30, biome: 'snow', fort: true }, '寒地': { dens: 0.22, biome: 'snow' },
    '河套': { dens: 0.16, biome: 'plain', wetland: true }, '水乡': { dens: 0.30, biome: 'wetland', wetland: true },
    '绿洲': { dens: 0.20, biome: 'desert', desert: true }, '荒漠': { dens: 0.08, biome: 'desert', desert: true },
    '漠南草原': { dens: 0.10, biome: 'plain' }
  };
  var _SEM_BITS = ['coast', 'island', 'desert', 'wetland', 'fort'];
  /* 复合地形标签拆分:"平原/山地"、"沿海/海域" → ['平原','山地'](分隔号切) */
  function _splitTags(tag) {
    return String(tag || '').split(/[\/、,，;；\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  var _MORPHEMES = null;   // 词素表·长词优先(漠南草原 先于 草原·山地海岸 先取 山地/海岸)
  function _morphemes() { if (!_MORPHEMES) _MORPHEMES = Object.keys(TERRAIN_PROFILE).sort(function (a, b) { return b.length - a.length; }); return _MORPHEMES; }
  /* 单个子标签 → 命中 profile 列表(按出现位置排序·主地貌在前)。直配优先;否则长词优先贪心扫子串(occupancy 位标记防重叠) */
  function _matchMorphemes(token) {
    token = String(token || '').trim(); if (!token) return [];
    if (TERRAIN_PROFILE[token]) return [TERRAIN_PROFILE[token]];
    var ms = _morphemes(), used = [], hits = [];
    for (var i = 0; i < ms.length; i++) { var mo = ms[i], from = 0, idx; while ((idx = token.indexOf(mo, from)) >= 0) { var free = true; for (var u = 0; u < mo.length; u++) { if (used[idx + u]) { free = false; break; } } if (free) { for (var u2 = 0; u2 < mo.length; u2++) used[idx + u2] = true; hits.push({ at: idx, p: TERRAIN_PROFILE[mo] }); break; } from = idx + 1; } }
    hits.sort(function (a, b) { return a.at - b.at; });
    return hits.map(function (h) { return h.p; });
  }
  /* 单标签直取·复合标签取已知子地貌的 dens 均值(biome 取首个已知=通常写在前的主地貌)·语义位按各子地貌并取。缺省/全未知→null(原型用默认随机感 dens0.3) */
  function terrainProfile(tag) {
    var parts = _splitTags(tag), all = [];
    for (var i = 0; i < parts.length; i++) { var ms = _matchMorphemes(parts[i]); for (var k = 0; k < ms.length; k++) all.push(ms[k]); }
    if (!all.length) return null;
    var dens = 0; for (var j = 0; j < all.length; j++) dens += all[j].dens;
    dens = all.length === 1 ? all[0].dens : Math.round(dens / all.length * 100) / 100;
    var out = { dens: dens, biome: all[0].biome };
    for (var b = 0; b < _SEM_BITS.length; b++) { for (var n = 0; n < all.length; n++) { if (all[n][_SEM_BITS[b]]) { out[_SEM_BITS[b]] = true; break; } } }
    return out;
  }

  /* ── 战场环境解析(Phase4 收尾:军队所在省 → 地形标签 / 全局回合 → 天候·喂 buildBattleConfig)── */

  /* adminHierarchy（只读游戏里那份 GM，剧本库那份只给开局与编辑器·2026-11-15）·运行时形状 {side:{divisions:[{name,terrain,children,mapRegionId}]}} */
  function _ahOf(GMref) {
    var g = GMref || (typeof window !== 'undefined' && window.GM) || (typeof GM !== 'undefined' ? GM : null);
    if (g && g.adminHierarchy && typeof g.adminHierarchy === 'object' && Object.keys(g.adminHierarchy).length) return g.adminHierarchy;
    return null;
  }
  /* 递归收集所有 division 节点(各方 .divisions → 每节点 .children 下钻)·扁平数组·永不崩。
   * terrain 在省级·故向下传播:子节点(府/州/县)继承最近祖先省的 terrain(军队常驻府州级·须climb到省地形)。 */
  function _collectDivisions(ah) {
    var out = [];
    if (!ah || typeof ah !== 'object') return out;
    function walk(node, inherited) {
      if (!node || typeof node !== 'object') return;
      var terr = node.terrain || inherited || '';
      if (node.name) out.push({ name: node.name, terrain: terr, mapRegionId: node.mapRegionId, id: node.id, regionId: node.regionId });
      var kids = node.children;
      if (Array.isArray(kids)) for (var i = 0; i < kids.length; i++) walk(kids[i], terr);
    }
    if (Array.isArray(ah.divisions)) ah.divisions.forEach(function (n) { walk(n, ''); });          // 顶层直接 divisions(编辑器形态兜底)
    Object.keys(ah).forEach(function (k) { var side = ah[k]; if (side && Array.isArray(side.divisions)) side.divisions.forEach(function (n) { walk(n, ''); }); });
    return out;
  }
  /* 军队所在地 → 省地形标签(读 adminHierarchy·永不崩·缺则 '')。链:regionId/mapRegionId 直配 → location/garrison/regionHint token 配 division.name(全等→双向包含)。节点已带继承 terrain(府州→省) */
  function resolveTerrainTag(GMref, army) {
    try {
      if (!army) return '';
      var divs = _collectDivisions(_ahOf(GMref)).filter(function (d) { return d && d.terrain; }); if (!divs.length) return '';
      var rid = army.regionId || army.mapRegionId || army.regionHintId;
      if (rid) { for (var i = 0; i < divs.length; i++) { var d = divs[i]; if (d.mapRegionId === rid || d.id === rid || d.regionId === rid) return d.terrain; } }
      var toks = [];
      [army.regionHint, army.location, army.garrison].forEach(function (s) { if (s) String(s).split(/[\/、,，\-－—~～·・‧至\s]+/).forEach(function (t) { t = (t || '').trim(); if (t) toks.push(t); }); });   // 含连字符/波浪/间隔号·/"至"(如"宁远-锦州"、"北直·通州"、"宁远至锦州")
      for (var a = 0; a < toks.length; a++) { for (var j = 0; j < divs.length; j++) { if (divs[j].name === toks[a]) return divs[j].terrain; } }                                   // 全等
      for (var b = 0; b < toks.length; b++) { for (var k = 0; k < divs.length; k++) { var nm = divs[k].name; if (nm && (nm.indexOf(toks[b]) >= 0 || toks[b].indexOf(nm) >= 0)) return divs[k].terrain; } }   // 双向包含
      var raw = String((army.location || '') + ' ' + (army.garrison || '') + ' ' + (army.regionHint || ''));   // 末级兜底:位置文本本身含地形词(如"福建沿海"→沿海·"陕北高原"→高原)
      var keys = Object.keys(TERRAIN_PROFILE).sort(function (x, y) { return y.length - x.length; });            // 长词优先(漠南草原 先于 草原)
      for (var q = 0; q < keys.length; q++) { if (raw.indexOf(keys[q]) >= 0) return keys[q]; }
      return '';
    } catch (e) { return ''; }
  }

  /* 中文月名 → 月序(1-12·正/腊/冬月特办) */
  function _cnMonth(s) {
    s = String(s || ''); if (!s) return 0;
    if (s === '正') return 1; if (s === '腊') return 12; if (s === '冬') return 11;
    var map = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
    if (s === '十一' || s === '十有一') return 11;
    if (s === '十二') return 12;
    if (s.length === 2 && s.charAt(0) === '十' && map[s.charAt(1)]) return 10 + map[s.charAt(1)];
    return map[s] || 0;
  }
  /* GM → 季节(优先纪年文本月份·回退统一历法·确定性无随机) */
  function seasonOf(GMref) {
    var g = GMref || (typeof window !== 'undefined' && window.GM) || (typeof GM !== 'undefined' ? GM : null);
    var t = g && (g.dateText || g.date || g.time || g.monthText || (g.gameTime && g.gameTime.text));
    var m = t ? String(t).match(/([正腊冬一二三四五六七八九十有]+)月/) : null;
    if (m) { var mn = _cnMonth(m[1]); if (mn >= 1) return mn <= 3 ? '春' : mn <= 6 ? '夏' : mn <= 9 ? '秋' : '冬'; }
    var turn = Number(g && g.turn) || 1;
    try {
      var cal = (typeof window !== 'undefined' && window.TimeUtils) || (typeof TimeUtils !== 'undefined' ? TimeUtils : null);
      var di = cal && typeof cal.turnToDate === 'function' ? cal.turnToDate(turn)
        : (typeof calcDateFromTurn === 'function' ? calcDateFromTurn(turn) : null);
      // TimeUtils owns the calendar-to-season contract.  Its season field may
      // intentionally follow the scenario's historical calendar boundaries,
      // so do not reinterpret its numeric month with a second, conflicting
      // four-quarter table here.
      if (di && /^(春|夏|秋|冬)$/.test(di.season || '')) return di.season;
      var month = di && Number(di.month || di.solarMonth || di.lunarMonth);
      if (month >= 1 && month <= 12) return (month === 12 || month <= 2) ? '冬' : month <= 5 ? '春' : month <= 8 ? '夏' : '秋';
    } catch (_calE) {}
    return '春';
  }
  /* 确定性单步 roll(mulberry32 一步·→[0,1))·喂 fog 概率·非 Math.random */
  function _detRoll(seed) {
    var a = (seed >>> 0) || 1; a = a + 0x6D2B79F5 | 0;
    var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  /* 季节 → 战场天候(冬→雪·春秋小概率雾·余→晴)。雾由 provinceSeed^turn 确定性派生(非随机·同址同回合恒一致)·原型 sim 认雾-38%射程。
   * 空省名(裸调 deriveWeather(GM))不起雾→需真实战场省份上下文·喂 startBattle(config).weather */
  function deriveWeather(GMref, provinceName) {
    try {
      var s = seasonOf(GMref);
      if (s === '冬') return 'snow';
      var pn = (provinceName == null ? '' : String(provinceName)).trim();   // 标准化:纯空白/首尾空格→归一(空白省名不起雾·需真实战场上下文)
      if ((s === '春' || s === '秋') && pn) {
        var g = GMref || (typeof window !== 'undefined' && window.GM) || (typeof GM !== 'undefined' ? GM : null);
        var turn = Number(g && g.turn) || 1;
        var seed = (provinceSeed(pn) ^ Math.imul(turn, 0x9e3779b9)) >>> 0;
        if (_detRoll(seed) < 0.16) return 'fog';
      }
      return 'clear';
    } catch (e) { return 'clear'; }
  }

  var ONFIELD_CAP = 35;   // 场上≤35队/方(全场≤70·§4/§12.1)·超出入波次 reserves
  var DIVERSE_FLOOR = 2;  // 每个在场兵种至少 N 队上阵(保骑/炮/铳露面·不被步兵挤光)

  /* 场上选取:按兵种(sub)分层比例取样+保底·非「按队序取前N」(否则首支大军步兵占满·骑炮铳全沉预备队)。
   * 御营队(emperor)强制上场;每兵种按其占比分配场上名额(≥DIVERSE_FLOOR·≤该兵种队数)·余数补给最大缺口兵种;剩余入 reserves。确定性(纯排序算术·无随机)。 */
  function selectOnField(tokens, cap) {
    cap = cap || ONFIELD_CAP;
    if (tokens.length <= cap) return { field: tokens.slice(), reserve: [] };
    var forced = [], rest = [];
    tokens.forEach(function (t) { (t && t.emperor ? forced : rest).push(t); });
    var budget = Math.max(0, cap - forced.length);
    var groups = {}, order = [];
    rest.forEach(function (t) { var k = t.sub || t.type || '?'; if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(t); });
    var total = rest.length || 1, want = {};
    order.forEach(function (k) { var sz = groups[k].length; want[k] = Math.min(sz, Math.max(Math.min(sz, DIVERSE_FLOOR), Math.round(budget * sz / total))); });
    var sum = order.reduce(function (s, k) { return s + want[k]; }, 0);
    var guard = 0;
    while (sum > budget && guard++ < 9999) { var k = order.filter(function (k) { return want[k] > DIVERSE_FLOOR; }).sort(function (a, b) { return want[b] - want[a]; })[0]; if (!k) { k = order.filter(function (k) { return want[k] > 0; }).sort(function (a, b) { return want[b] - want[a]; })[0]; } if (!k) break; want[k]--; sum--; }
    while (sum < budget && guard++ < 9999) { var k2 = order.filter(function (k) { return want[k] < groups[k].length; }).sort(function (a, b) { return (groups[b].length - want[b]) - (groups[a].length - want[a]); })[0]; if (!k2) break; want[k2]++; sum++; }
    var field = forced.slice(), reserve = [];
    order.forEach(function (k) { for (var i = 0; i < groups[k].length; i++) (i < want[k] ? field : reserve).push(groups[k][i]); });
    return { field: field, reserve: reserve };
  }

  /* ── 省实况元数据(梯队三E:打到哪省像哪省)。读 GM.mapData.regions/oceans(回退 P.map/P.mapData)·全部确定性派生·拿不到就省略不造 ── */
  function _mapDataOf(GMref) {
    var g = GMref || (typeof window !== 'undefined' && window.GM) || (typeof GM !== 'undefined' ? GM : null);
    if (g && g.mapData && Array.isArray(g.mapData.regions) && g.mapData.regions.length) return g.mapData;
    var p = (typeof window !== 'undefined' && window.P) || (typeof P !== 'undefined' ? P : null);
    if (p) { if (p.mapData && Array.isArray(p.mapData.regions) && p.mapData.regions.length) return p.mapData; if (p.map && Array.isArray(p.map.regions) && p.map.regions.length) return p.map; }
    return null;
  }
  function _rCenter(r) { if (!r) return null; if (Array.isArray(r.center) && r.center.length >= 2) return { x: +r.center[0] || 0, y: +r.center[1] || 0 }; if (r.centroid && typeof r.centroid === 'object') return { x: +r.centroid.x || 0, y: +r.centroid.y || 0 }; return null; }
  /* 位置文本/hint → 匹配 region(id/mapRegionId/sourceId 直配 → name 全等 → 双向包含)。永不崩 */
  function _findRegion(md, army, hintName) {
    if (!md || !Array.isArray(md.regions)) return null; var regs = md.regions;
    var rid = army && (army.regionId || army.mapRegionId || army.regionHintId);
    if (rid) { for (var i = 0; i < regs.length; i++) { var r = regs[i]; if (r.id === rid || r.mapRegionId === rid || r.sourceId === rid) return r; } }
    var toks = [];
    [hintName, army && army.location, army && army.garrison, army && army.regionHint].forEach(function (s) { if (s) String(s).split(/[\/、,，\-－—~～·・‧至\s]+/).forEach(function (t) { t = (t || '').trim(); if (t) toks.push(t); }); });
    for (var a = 0; a < toks.length; a++) { for (var j = 0; j < regs.length; j++) { if (regs[j].name === toks[a] || regs[j].id === toks[a]) return regs[j]; } }
    for (var b = 0; b < toks.length; b++) { for (var k = 0; k < regs.length; k++) { var nm = regs[k].name; if (nm && (nm.indexOf(toks[b]) >= 0 || toks[b].indexOf(nm) >= 0)) return regs[k]; } }
    return null;
  }
  /* region → 省会/府名:data.children[capitalChildId] → 含'府'子节点 → officialPosition府名(前缀≠省名·如 顺天巡抚→顺天府) → region.name(兜底) */
  function _capitalOf(r) {
    if (!r) return ''; var d = r.data || {}, ch = d.children;
    if (Array.isArray(ch) && ch.length) {
      if (d.capitalChildId) { for (var i = 0; i < ch.length; i++) { if (ch[i] && (ch[i].id === d.capitalChildId || ch[i].childId === d.capitalChildId)) return ch[i].name || ''; } }
      for (var j = 0; j < ch.length; j++) { if (ch[j] && ch[j].name && ch[j].name.indexOf('府') >= 0) return ch[j].name; }
    }
    var op = d.officialPosition || r.officialPosition || '';
    var m = String(op).match(/^(.{2,4}?)(巡抚|总督|巡按|府尹|留守|镇守)/);
    if (m && m[1] && m[1] !== r.name) return m[1] + '府';
    return r.name || '';
  }
  /* region.resources → 军政风物类·截前2(盐/铁/漕/矿/煤/马/港/贸/船/茶/丝/瓷 优先) */
  function _salientResources(r) {
    var rs = (r && Array.isArray(r.resources)) ? r.resources : []; if (!rs.length) return null;
    var sal = rs.filter(function (x) { return /盐|铁|漕|矿|煤|马|港|贸|船|茶|丝|瓷/.test(String(x)); });
    var pick = (sal.length ? sal : rs).slice(0, 2);
    return pick.length ? pick : null;
  }
  /* 海岸方位:该省最近 ocean 相对省 center 的东/西 → 战场 right/left。判不出→null */
  function _oceanSide(md, r) {
    var rc = _rCenter(r); if (!rc || !md || !Array.isArray(md.oceans) || !md.oceans.length) return null;
    var best = null, bd = Infinity;
    for (var i = 0; i < md.oceans.length; i++) { var oc = _rCenter(md.oceans[i]); if (!oc) continue; var dd = (oc.x - rc.x) * (oc.x - rc.x) + (oc.y - rc.y) * (oc.y - rc.y); if (dd < bd) { bd = dd; best = oc; } }
    return best ? (best.x >= rc.x ? 'right' : 'left') : null;
  }
  /* 敌军来向:敌省 center 相对本省 center 方位 → N/S/E/W(y 小为北·主轴取绝对值大者)。判不出→null */
  function _neighborDir(ownC, foeC) {
    if (!ownC || !foeC) return null; var dx = foeC.x - ownC.x, dy = foeC.y - ownC.y;
    if (dx === 0 && dy === 0) return null;
    if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'E' : 'W';
    return dy >= 0 ? 'S' : 'N';
  }
  /* 省实况元数据(挂 terrainProfile.provinceMeta·透传原型)。字段独立·拿不到即省略;整体拿不到→null */
  function provinceMeta(GMref, playerArmy, enemyArmy, provinceName, terrainTag) {
    try {
      var md = _mapDataOf(GMref); var r = _findRegion(md, playerArmy, provinceName); if (!r) return null;
      var meta = {};
      var cap = _capitalOf(r); if (cap) meta.capitalName = cap;
      var res = _salientResources(r); if (res) meta.resources = res;
      var prof = terrainProfile(terrainTag); if (prof && (prof.coast || prof.island)) { var os = _oceanSide(md, r); if (os) meta.oceanSide = os; }   // 海岸方位仅对沿海省有意义
      var foeR = _findRegion(md, enemyArmy, null); var nd = _neighborDir(_rCenter(r), _rCenter(foeR)); if (nd) meta.neighborDir = nd;
      return Object.keys(meta).length ? meta : null;
    } catch (e) { return null; }
  }

  /* 主入口:交战双方 army 群 → startBattle(config)。
   * playerArmies/enemyArmies = 该接触节点上 同/敌 faction 在场全部军(联军合流)。
   * opts:{ provinceName, terrainTag, weather, playerFactionName, enemyFactionName, emperorArmyId, GM } */
  function buildBattleConfig(playerArmies, enemyArmies, opts) {
    opts = opts || {};
    var G = opts.GM || (typeof window !== 'undefined' && window.GM) || (typeof GM !== 'undefined' ? GM : null);
    var p0 = (playerArmies && playerArmies[0]) || null;
    var provinceName = opts.provinceName != null ? opts.provinceName : ((p0 && (p0.location || p0.garrison)) || '');
    var terrainTag = opts.terrainTag != null ? opts.terrainTag : resolveTerrainTag(G, p0);   // 未显式给→由玩家主军所在省解析(§8)
    var weather = opts.weather || deriveWeather(G, provinceName);                            // 未显式给→由季节推导(冬→雪·春秋按省址+回合确定性小概率雾)
    var ming = sideTokens(playerArmies, G, opts.emperorArmyId);
    var jin = sideTokens(enemyArmies, G, null);
    var enemyLead = jin.length && jin[0].commandGen ? jin[0].commandGen.n : '敌帅';
    var mSel = selectOnField(ming, ONFIELD_CAP), jSel = selectOnField(jin, ONFIELD_CAP);   // 兵种分层取样(非按队序截断)
    var tp = terrainProfile(terrainTag);                                                    // {dens,biome,语义位} 或 null
    var pMeta = provinceMeta(G, p0, (enemyArmies && enemyArmies[0]) || null, provinceName, terrainTag);   // 省实况(省会/资源/海岸方位/敌军来向)
    if (pMeta) { tp = tp || {}; tp.provinceMeta = pMeta; }                                   // 挂 terrainProfile 透传原型(即便地形未知也带 meta·原型 dens/biome 缺则默认)
    return {
      mapSeed: provinceSeed(provinceName),
      terrainProfile: tp,
      weather: weather,
      sideName: { ming: opts.playerFactionName || '我军', jin: opts.enemyFactionName || '敌军' },
      lead: enemyLead,
      emperorSide: 'ming',
      armies: { ming: mSel.field, jin: jSel.field },
      reserves: { ming: mSel.reserve, jin: jSel.reserve },   // 溢出波次(接 proto reinf)
      meta: { provinceName: provinceName || '', terrainTag: terrainTag || '', weather: weather, onFieldCap: ONFIELD_CAP, mingTotal: ming.length, jinTotal: jin.length }
    };
  }

  function stampResultContext(result, battle, GMref) {
    if (!result || !battle) return result;
    result.location = result.location || battle.location || battle.province || '';
    result.locationNodeId = result.locationNodeId || battle.locationNodeId || battle.regionId || battle.mapRegionId || '';
    result.turn = result.turn != null ? result.turn : ((GMref && GMref.turn) || 0);
    return result;
  }

  var API = {
    buildBattleConfig: buildBattleConfig, sideTokens: sideTokens, unitToToken: unitToToken, selectOnField: selectOnField, degradeQualityByEquip: degradeQualityByEquip,
    genFor: genFor, resolveCommander: resolveCommander, qualityFromVet: qualityFromVet, provinceSeed: provinceSeed, terrainProfile: terrainProfile,
    resolveTerrainTag: resolveTerrainTag, deriveWeather: deriveWeather, seasonOf: seasonOf,
    provinceMeta: provinceMeta, stampResultContext: stampResultContext,
    ONFIELD_CAP: ONFIELD_CAP
  };
  if (typeof window !== 'undefined') window.TMBattleAdapter = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
