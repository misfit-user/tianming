// tm-knowing.js — 三层所知与独立消息册（推演两分·消1）
//
// 唯一拥有 GM.news（消息册：天下/地方）与 GM.knows（最小知情账：个人层明/暗）写权的模块。
// 提供统一只读入口 TM.Knowing.of(personRef, opts)，返回五份：
//   1. world（天下）：已传到其所在地的天下公开层（按邸报路程 1.0×，不走样）+ 只读适配的既有公开事实
//   2. local（地方）：已传到其所在地的地方风闻层（按路程 1.5× 与 size 覆盖范围现算，远处按(消息,人)确定性走样）
//   3. personal（个人）：GM.knows 中 knowers 严格命中本人的条目（暗事强隔离，不在 knowers 中连君主也查不到）
//   4. duty（职掌）：经 TM.Seat.of 读取其职掌所及的呈报数账本（绝不泄暗扣实账，外官不见国库）
//   5. self（自己）：直读原账的本人打算、承诺、本人参与的阴谋、手持物品、有来有往与已达/已寄书信
//      （不抄进 GM.knows；且绝不读/外泄演员交接 handoff、常例 standingRules、扮演想法 actingThought）
//
// 遵循：全用日序 TM.SimTime.now（不按回合数判时间）；零剧本/朝代/人物/官名硬编码；
// 接通 TM.Referee.Writes.setMessageSink，承接裁判发消息（world/local → GM.news，rumor → GM.knows）。
(function (global) {
  'use strict';

  var TM = global.TM = global.TM || {};

  var NEWS_CAP = 400;
  var NEWS_PRUNED_CAP = 2000;
  var NEWS_RETENTION_AFTER_SPREAD_DAYS = 30;
  var KNOWS_PER_PERSON = 40;
  var KNOWS_TOTAL_CAP = 1600;
  var WORLD_SPEED_FACTOR = 1.0;
  var LOCAL_SPEED_FACTOR = 1.5;
  var TEXT_MIN = 2;
  var TEXT_MAX = 360;
  var NEWS_TEXT_MAX = 300;

  var SIZE_SPREAD_DAYS = { 1: 1, 2: 5, 3: 11, 4: 23, 5: 30 };
  var CAPITAL_WORDS_RE = /^(?:京师|京城|京都|皇城|宫中|大内|朝中|禁中|行在|王城|都城)$/;
  var FISCAL_OFFICE_RE = /(?:户部|度支|财政|计相|司农|三司|转运|盐铁|太府|内帑|库藏|国库|财计|度支部|treasury|fiscal|finance)/i;
  var NON_PUBLIC_EVT_TYPES = {
    '暗事': 1, '暗流': 1, '密谋': 1, '阴谋': 1, '势力·内幕': 1,
    '风闻': 1, '耳报': 1, '密札': 1, '密报': 1, '私议': 1
  };
  var SECRET_FLAG_RE = /(?:secret|private|hidden|confidential|covert|internal|rumor|暗|密)/i;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function copy(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function worldOf(w) { return w || global.GM || null; }

  function fnv1a32(s) {
    var h = 2166136261;
    var text = String(s || '');
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0);
  }

  function hash4(s) {
    return fnv1a32(s).toString(16).padStart(8, '0').slice(0, 4);
  }

  function currentDay(w) {
    var g = worldOf(w);
    if (!g) return 0;
    if (TM.SimTime && typeof TM.SimTime.now === 'function') {
      try {
        var d = Number(TM.SimTime.now(g));
        if (isFinite(d) && d >= 0) return d;
      } catch (_stErr) { /* 异常时钟回退安全日序 */ }
    }
    if (typeof g.simDay === 'number' && isFinite(g.simDay) && g.simDay >= 0) return g.simDay;
    if (g.clock && typeof g.clock.day === 'number' && isFinite(g.clock.day) && g.clock.day >= 0) return g.clock.day;
    var turn = Number(g.turn) || 1;
    var dpt = (global.P && global.P.time && Number(global.P.time.daysPerTurn)) || 30;
    return Math.max(0, turn - 1) * (dpt > 0 && isFinite(dpt) ? dpt : 30);
  }

  function ensure(w) {
    var g = worldOf(w);
    if (!g) return { news: [], knows: [] };
    if (!Array.isArray(g.news)) g.news = [];
    if (!Array.isArray(g.knows)) g.knows = [];
    return { news: g.news, knows: g.knows };
  }

  // ── 稳定人物识别（绝不凭同名模糊串人）──
  function allChars(g) {
    return arr(g && g.chars).filter(function (c) { return c && typeof c === 'object'; });
  }

  function sameNameCount(g, name) {
    var n = str(name);
    if (!n) return 0;
    var cnt = 0;
    allChars(g).forEach(function (c) { if (str(c.name) === n) cnt++; });
    return cnt;
  }

  function resolvePerson(g, ref) {
    if (!g || ref == null) return null;
    var list = allChars(g);
    if (typeof ref === 'object') {
      if (list.indexOf(ref) >= 0) return ref;
      var oid = str(ref.id != null ? ref.id : ref.characterId);
      var oname = str(ref.name);
      if (oid) {
        var byObjId = list.filter(function (c) { return str(c.id) === oid; });
        if (byObjId.length !== 1) return null;
        var hit = byObjId[0];
        if (oname && str(hit.name) !== oname &&
            !(Array.isArray(hit.aliases) && hit.aliases.some(function (a) { return str(a) === oname; }))) {
          return null;
        }
        return hit;
      }
      if (oname) {
        var byObjName = list.filter(function (c) { return str(c.name) === oname; });
        if (byObjName.length === 1) return byObjName[0];
      }
      return null;
    }
    var key = str(ref);
    if (!key) return null;
    var byId = list.filter(function (c) { return c.id != null && str(c.id) === key; });
    if (byId.length === 1) return byId[0];
    if (byId.length > 1) return null;
    var byName = list.filter(function (c) { return str(c.name) === key; });
    if (byName.length === 1) return byName[0];
    return null;
  }

  function personStableKey(ch, g) {
    if (!ch || typeof ch !== 'object') return '';
    var id = str(ch.id);
    if (id) return id;
    var nm = str(ch.name);
    if (!nm) return '';
    return sameNameCount(g, nm) <= 1 ? nm : '';
  }

  function normalizeKnowerToken(g, ref, opts) {
    if (ref == null) return { ok: false, reason: '知情者为空' };
    var ch = resolvePerson(g, ref);
    if (ch) {
      var k = personStableKey(ch, g);
      if (!k) return { ok: false, reason: '知情者缺少唯一标识：' + str(ch.name) };
      return { ok: true, key: k, char: ch };
    }
    if (typeof ref === 'string') {
      var raw = str(ref);
      if (!raw) return { ok: false, reason: '知情者为空' };
      var list = allChars(g);
      // 若姓名在名册中命中多人，必须拒收以免同名串人
      var dups = list.filter(function (c) { return str(c.name) === raw; });
      if (dups.length > 1) return { ok: false, reason: '知情者「' + raw + '」存在同名多人，须改用稳定编号' };
      // 仅在空名册测试世界或显式 allowUnlisted 时放行非在册标识；有在册名册时拒收无效编号以免误落
      if (list.length === 0 || (opts && opts.allowUnlisted === true)) {
        return { ok: true, key: raw, char: null };
      }
      return { ok: false, reason: '未在名册中找到知情者：' + raw };
    }
    return { ok: false, reason: '无法识别知情者：' + str(typeof ref === 'object' ? (ref.id || ref.characterId || ref.name) : ref) };
  }

  function knowerMatchesPerson(token, ch, g) {
    var t = str(token);
    if (!t || !ch) return false;
    var cid = str(ch.id);
    if (cid && t === cid) return true;
    // 若 token 是其他在册人物的稳定 ID，绝不按姓名误认
    var list = allChars(g);
    for (var i = 0; i < list.length; i++) {
      var other = list[i];
      if (other !== ch && other.id != null && str(other.id) === t) return false;
    }
    var cname = str(ch.name);
    if (cname && t === cname) {
      // 同名多人时绝不凭纯姓名匹配
      if (sameNameCount(g, cname) > 1) return false;
      return true;
    }
    return false;
  }

  function displayNameOfKnower(g, token) {
    var t = str(token);
    if (!t) return '';
    var ch = resolvePerson(g, t);
    return ch ? str(ch.name) || t : t;
  }

  // ── 地理、行政区划与路程现算（完全朝代中立，零地名硬编码）──
  function mapOf(g) {
    return (g && (g.mapData || g.map)) || null;
  }

  function primaryPlaceToken(raw) {
    var s = str(raw);
    if (!s) return '';
    // 支持「京师·文渊阁」「顺天府·大兴」等带子处所格式：取主地名
    var idx = s.search(/[·・\-—/／(（]/);
    return idx > 0 ? s.slice(0, idx).trim() : s;
  }

  function buildAdminIndex(g) {
    var byId = Object.create(null);
    var byName = Object.create(null);
    var nameCounts = Object.create(null);
    var byMapRegion = Object.create(null);
    var seen = new Set();
    var ah = g && g.adminHierarchy;

    function walk(list, topProvince, facKey) {
      arr(list).forEach(function (d) {
        if (!d || typeof d !== 'object' || seen.has(d)) return;
        seen.add(d);
        var nm = str(d.name);
        var id = str(d.id);
        var mr = str(d.mapRegionId || d.regionId);
        var prov = topProvince || nm || id;
        var info = { node: d, id: id, name: nm, mapRegionId: mr, province: prov, facKey: facKey };
        if (id && !byId[id]) byId[id] = info;
        if (nm) {
          nameCounts[nm] = (nameCounts[nm] || 0) + 1;
          byName[nm] = nameCounts[nm] === 1 ? info : null;
        }
        if (mr && !byMapRegion[mr]) byMapRegion[mr] = info;
        walk(d.children, prov, facKey);
        walk(d.divisions, prov, facKey);
        walk(d.subRegions, prov, facKey);
        walk(d.subdivisions, prov, facKey);
        walk(d.subs, prov, facKey);
      });
    }

    if (Array.isArray(ah)) {
      walk(ah, '', 'player');
    } else if (ah && typeof ah === 'object') {
      Object.keys(ah).forEach(function (k) {
        var root = ah[k];
        if (!root || typeof root !== 'object') return;
        var fk = str(root.factionId || root.factionName || k);
        walk(root.divisions || root.children, '', fk);
      });
    }
    return { byId: byId, byName: byName, byMapRegion: byMapRegion };
  }

  function sameRegionNameCount(map, rawName) {
    if (!map || !Array.isArray(map.regions)) return 0;
    var target = primaryPlaceToken(rawName);
    if (!target) return 0;
    var cnt = 0;
    for (var i = 0; i < map.regions.length; i++) {
      var r = map.regions[i];
      if (!r) continue;
      var rn = primaryPlaceToken(r.name || r.title);
      if (rn && rn === target) cnt++;
    }
    return cnt;
  }

  function lookupRegionOnMap(map, ref) {
    if (!map || !Array.isArray(map.regions) || !ref) return null;
    var key = str(ref);
    if (!key) return null;
    var regions = map.regions;
    // 1. 稳定地块 ID 绝对优先（同名异地绝不误认）
    var byId = [];
    for (var i = 0; i < regions.length; i++) {
      var r = regions[i];
      if (r && r.id != null && str(r.id) === key) byId.push(r);
    }
    if (byId.length === 1) return byId[0];
    if (byId.length > 1) return null;
    // 2. 地名仅在唯一时匹配；存在同名异地时绝不猜第一块
    var byName = [];
    for (var j = 0; j < regions.length; j++) {
      var r2 = regions[j];
      if (r2 && (str(r2.name) === key || str(r2.title) === key)) byName.push(r2);
    }
    if (byName.length === 1) return byName[0];
    if (byName.length > 1) return null;
    // 3. 其余别名/模糊形式仅在非同名歧义时交 MapRouteDays 解析
    if (sameRegionNameCount(map, key) <= 1 && TM.MapRouteDays && typeof TM.MapRouteDays.resolveRegion === 'function') {
      var res = TM.MapRouteDays.resolveRegion(map, key);
      if (res && res.status === 'resolved' && res.region) return res.region;
    }
    return null;
  }

  function factionOfChar(g, ch) {
    if (!g || !ch) return null;
    var facs = arr(g.facs);
    if (ch.factionId != null && str(ch.factionId)) {
      var byId = facs.find(function (f) { return f && str(f.id) === str(ch.factionId); });
      if (byId) return byId;
    }
    var fn = str(ch.faction || ch.factionName);
    if (fn) {
      var byName = facs.find(function (f) { return f && (str(f.name) === fn || str(f.id) === fn); });
      if (byName) return byName;
    }
    return null;
  }

  function resolveCapital(g, fac, adminIdx) {
    var map = mapOf(g);
    adminIdx = adminIdx || buildAdminIndex(g);
    var candidates = [];
    if (fac) {
      if (str(fac.capitalRegionId)) candidates.push(str(fac.capitalRegionId));
      if (str(fac.capitalId)) candidates.push(str(fac.capitalId));
      if (str(fac.capital)) candidates.push(str(fac.capital));
    }
    if (g && str(g._capital)) candidates.push(str(g._capital));
    if (g && g.capitalRegionId) candidates.push(str(g.capitalRegionId));
    if (map && Array.isArray(map.regions)) {
      var capReg = map.regions.find(function (r) { return r && r.isCapital === true; });
      if (capReg) candidates.push(str(capReg.id || capReg.name));
    }
    for (var i = 0; i < candidates.length; i++) {
      var c = primaryPlaceToken(candidates[i]);
      if (!c) continue;
      var reg = lookupRegionOnMap(map, c);
      if (reg) {
        var ai = adminIdx.byMapRegion[str(reg.id)] || adminIdx.byName[str(reg.name)];
        return {
          regionId: str(reg.id),
          name: str(reg.name || reg.title || c),
          province: str((ai && ai.province) || reg.province || reg.circuit || reg.parentId || reg.name)
        };
      }
      var adm = adminIdx.byId[c] || adminIdx.byName[c];
      if (adm) {
        var r2 = adm.mapRegionId ? lookupRegionOnMap(map, adm.mapRegionId) : null;
        return {
          regionId: str((r2 && r2.id) || adm.mapRegionId || adm.id),
          name: str((r2 && r2.name) || adm.name || c),
          province: str(adm.province || adm.name)
        };
      }
    }
    if (map && Array.isArray(map.regions) && map.regions[0]) {
      var r0 = map.regions[0];
      return { regionId: str(r0.id), name: str(r0.name || r0.id), province: str(r0.province || r0.name) };
    }
    var fallbackName = str((fac && fac.capital) || (g && g._capital) || '京城');
    return { regionId: '', name: fallbackName, province: fallbackName };
  }

  function resolvePlaceRef(g, rawRef, fallbackFac, adminIdx) {
    adminIdx = adminIdx || buildAdminIndex(g);
    var map = mapOf(g);
    var raw = str(rawRef);
    if (!raw) return { regionId: '', name: '', province: '' };

    var primary = primaryPlaceToken(raw);
    if (CAPITAL_WORDS_RE.test(primary) || CAPITAL_WORDS_RE.test(raw)) {
      return resolveCapital(g, fallbackFac, adminIdx);
    }

    // 1. 直接匹配地图地块
    var reg = lookupRegionOnMap(map, raw) || (primary !== raw ? lookupRegionOnMap(map, primary) : null);
    if (reg) {
      var ai = adminIdx.byMapRegion[str(reg.id)] || adminIdx.byName[str(reg.name)];
      return {
        regionId: str(reg.id),
        name: str(reg.name || reg.title || primary),
        province: str((ai && ai.province) || reg.province || reg.circuit || reg.parentId || reg.name)
      };
    }

    // 2. 匹配行政树节点
    var adm = adminIdx.byId[raw] || adminIdx.byName[raw] || adminIdx.byId[primary] || adminIdx.byName[primary];
    if (adm) {
      var r2 = adm.mapRegionId ? lookupRegionOnMap(map, adm.mapRegionId) : null;
      return {
        regionId: str((r2 && r2.id) || adm.mapRegionId || ''),
        name: str((r2 && r2.name) || adm.name || primary),
        province: str(adm.province || adm.name)
      };
    }

    // 3. 若传入的是势力编号或势力名，落到该势力首府
    var facs = arr(g && g.facs);
    var fac = facs.find(function (f) { return f && (str(f.id) === raw || str(f.name) === raw); });
    if (fac) return resolveCapital(g, fac, adminIdx);

    return { regionId: '', name: primary || raw, province: '' };
  }

  function resolvePersonPlace(g, ch, seat, adminIdx) {
    adminIdx = adminIdx || buildAdminIndex(g);
    var fac = factionOfChar(g, ch);
    var map = mapOf(g);

    // 优先 TMMapLocations（若启用）
    var L = global.TMMapLocations;
    if (L && typeof L.enabled === 'function' && typeof L.read === 'function' && map && L.enabled(map)) {
      try {
        var b = L.read(ch, 'char', g);
        if (b && (b.regionId || b.regionName)) {
          var p0 = resolvePlaceRef(g, b.regionId || b.regionName, fac, adminIdx);
          if (p0.regionId || p0.name) return p0;
        }
      } catch (_locErr) { /* 地块绑定读取异常时回退角色位置字段 */ }
    }

    var candidates = [
      ch && ch.regionId,
      ch && ch.mapRegionId,
      ch && ch.locationRegionId,
      seat && seat.location && seat.location.regionId,
      ch && ch.location,
      seat && seat.location && seat.location.text
    ];
    for (var i = 0; i < candidates.length; i++) {
      var c = str(candidates[i]);
      if (!c) continue;
      var p = resolvePlaceRef(g, c, fac, adminIdx);
      if (p.regionId || p.name) return p;
    }
    return resolveCapital(g, fac, adminIdx);
  }

  function hasMapGeometry(map) {
    if (!map || !Array.isArray(map.regions) || !map.regions.length) return false;
    var withCoord = 0;
    var withEdges = Array.isArray(map.routeEdges) && map.routeEdges.length > 0;
    for (var i = 0; i < map.regions.length; i++) {
      var r = map.regions[i];
      if (!r) continue;
      if (r.geographicCenter || r.center || r.centroid || r.referenceSeat) withCoord++;
      if ((Array.isArray(r.neighbors) && r.neighbors.length) || (Array.isArray(r.routeEdges) && r.routeEdges.length)) withEdges = true;
    }
    return withCoord >= 2 && withEdges;
  }

  function samePlace(a, b, map) {
    if (!a || !b) return false;
    if (a.regionId && b.regionId) return a.regionId === b.regionId;
    if (a.name && b.name && primaryPlaceToken(a.name) === primaryPlaceToken(b.name)) {
      if (map && sameRegionNameCount(map, a.name) > 1) return false;
      return true;
    }
    return false;
  }

  function sameProvince(a, b, map) {
    if (!a || !b) return false;
    if (samePlace(a, b, map)) return true;
    return !!(a.province && b.province && a.province === b.province);
  }

  function travelDaysBetween(g, fromPlace, toPlace) {
    if (!fromPlace || !toPlace) return { days: Infinity, reachable: false, samePlace: false, estimated: true };
    var map = mapOf(g);
    if (samePlace(fromPlace, toPlace, map)) return { days: 0, reachable: true, samePlace: true, estimated: false };

    var MRD = TM.MapRouteDays;
    if (map && MRD && hasMapGeometry(map)) {
      var fromReg = lookupRegionOnMap(map, fromPlace.regionId || fromPlace.name);
      var toReg = lookupRegionOnMap(map, toPlace.regionId || toPlace.name);
      if (fromReg && toReg) {
        if (String(fromReg.id) === String(toReg.id)) {
          return { days: 0, reachable: true, samePlace: true, estimated: false };
        }
        // 1. 优先用 routeDays（沿邻接图 Dijkstra，不可达不在 Map 中）
        if (typeof MRD.routeDays === 'function') {
          var table = MRD.routeDays(map, fromReg);
          if (table && typeof table.get === 'function') {
            var hit = table.get(String(toReg.id));
            if (hit && typeof hit.days === 'number' && isFinite(hit.days)) {
              return { days: hit.days, reachable: true, samePlace: false, estimated: !!hit.estimated };
            }
          }
        }
        // 2. 兼容仅配置 routeEdges 而无 neighbors 的地图
        if (typeof MRD.planRoute === 'function') {
          var plan = MRD.planRoute(map, fromReg, toReg, { mode: 'courier' });
          if (plan && plan.status === 'reachable' && typeof plan.days === 'number' && isFinite(plan.days)) {
            return { days: plan.days, reachable: true, samePlace: false, estimated: !!plan.estimated };
          }
          var planLand = MRD.planRoute(map, fromReg, toReg);
          if (planLand && planLand.status === 'reachable' && typeof planLand.days === 'number' && isFinite(planLand.days)) {
            return { days: planLand.days, reachable: true, samePlace: false, estimated: !!planLand.estimated };
          }
        }
        // 地图几何与边表齐备但目标不可达：诚实返回不可达，不伪造 10 日到达
        return { days: Infinity, reachable: false, samePlace: false, estimated: false };
      }
      // 地图几何齐备时，同名歧义或无法落地的地点也保守判不可达，避免同名异地误通
      if ((fromPlace.name && sameRegionNameCount(map, fromPlace.name) > 1) ||
          (toPlace.name && sameRegionNameCount(map, toPlace.name) > 1)) {
        return { days: Infinity, reachable: false, samePlace: false, estimated: false };
      }
    }

    // 兼容无地图或仅有地名文本的旧档/轻量世界
    if (sameProvince(fromPlace, toPlace, map)) {
      return { days: 3, reachable: true, samePlace: false, estimated: true };
    }
    return { days: 8, reachable: true, samePlace: false, estimated: true };
  }

  // ── 地方层走样：沿用 TM.Gossip._distort，种子取 (消息id, 人稳定键)，同人同说 ──
  function distortForPerson(news, personKey, distDays) {
    var orig = str(news && news.text);
    if (!orig) return { text: '', distorted: false };
    if (!(distDays > 0)) return { text: orig, distorted: false };

    var seed = fnv1a32(str(news.id || orig) + '|' + str(personKey));
    var out = orig;
    var hostile = distDays >= 6 && ((seed & 3) === 0);
    // 越远越易经低操守耳口转述，确定性决定虚拟传话者操守
    var carrierIntegrity = distDays >= 6 ? (24 + (seed % 20)) : (distDays >= 3 ? (32 + (seed % 26)) : (42 + (seed % 30)));

    if (TM.Gossip && typeof TM.Gossip._distort === 'function') {
      out = TM.Gossip._distort(out, { integrity: carrierIntegrity }, hostile);
    } else {
      if (hostile) out = out.replace(/往来|私议|议及|走动/g, '密谋').replace(/或有|恐有|似/g, '确有');
      if (carrierIntegrity < 38) out = out.replace(/风闻|据传|似乎|恐|或/g, '').replace(/近日|日前/g, '');
    }

    // 中远距离确定性转述模糊化（不动实情原条，只改此人听到的说法）
    if (distDays >= 3) {
      var prefixes = ['据传，', '外间风闻：', '闻说', '市井传言，'];
      var pfx = prefixes[seed % prefixes.length];
      if (!/^(?:据传|外间风闻|闻说|市井传言|风闻)/.test(out)) {
        out = pfx + out;
      }
    }
    if (distDays >= 6) {
      // 远传时精确数字易变为约数
      out = out.replace(/(\d{2,})([石两匹人名户文贯])/g, function (_m, num, unit) {
        return '约' + num + unit;
      });
      if (!/(?:真伪待核|众说纷纭|难辨虚实)/.test(out)) {
        var tails = ['（路远传闻，真伪待核）', '（辗转相传，众说纷纭）'];
        out += tails[(seed >>> 4) % tails.length];
      }
    }

    return { text: out, distorted: out !== orig };
  }

  function canHearNews(g, item, personPlace, queryDay, capitalPlace, adminIdx) {
    if (!item || typeof item !== 'object') return { heard: false, reason: 'invalid' };
    var day = Number(item.day);
    if (!isFinite(day)) day = 0;
    var elapsed = queryDay - day;
    if (elapsed < 0) return { heard: false, reason: 'future' };

    var layer = str(item.layer);
    var originPlace = str(item.at || item.atName)
      ? resolvePlaceRef(g, item.at || item.atName, null, adminIdx)
      : capitalPlace;

    var dist = travelDaysBetween(g, originPlace, personPlace);
    if (!dist.reachable) return { heard: false, reason: 'unreachable' };

    if (layer === 'world') {
      var needWorld = Math.round(dist.days * WORLD_SPEED_FACTOR * 10) / 10;
      if (elapsed + 1e-9 < needWorld) {
        return { heard: false, reason: 'in_transit', travelDays: needWorld };
      }
      return {
        heard: true,
        travelDays: needWorld,
        arrivalDay: Math.round((day + needWorld) * 10) / 10,
        samePlace: dist.samePlace
      };
    }

    if (layer === 'local') {
      var size = Number(item.size) || 2;
      if (size < 1) size = 1;
      if (size > 5) size = 5;

      var map = mapOf(g);
      var inRange = false;
      if (size === 1) {
        inRange = dist.samePlace;
      } else if (size === 2) {
        inRange = dist.days <= 3;
      } else if (size === 3) {
        inRange = sameProvince(originPlace, personPlace, map) || dist.days <= 7;
      } else if (size === 4) {
        var atCap = samePlace(personPlace, capitalPlace, map);
        if (atCap || dist.days <= 15) {
          inRange = true;
        } else {
          var toCap = travelDaysBetween(g, originPlace, capitalPlace);
          inRange = toCap.reachable && dist.days <= toCap.days + 2;
        }
      } else {
        inRange = true;
      }

      if (!inRange) return { heard: false, reason: 'out_of_range', travelDays: dist.days };

      var needLocal = Math.round(dist.days * LOCAL_SPEED_FACTOR * 10) / 10;
      if (elapsed + 1e-9 < needLocal) {
        return { heard: false, reason: 'in_transit', travelDays: needLocal };
      }
      return {
        heard: true,
        travelDays: needLocal,
        rawDays: dist.days,
        arrivalDay: Math.round((day + needLocal) * 10) / 10,
        samePlace: dist.samePlace
      };
    }

    return { heard: false, reason: 'unknown_layer' };
  }

  // ── GM.news 写入与有界管理（唯一写主）──
  function makeDeterministicId(prefix, list, day, contentSeed) {
    var d = Math.max(0, Math.floor(Number(day) || 0));
    var used = Object.create(null);
    var maxSeq = 0;
    var pat = new RegExp('^' + prefix + '_d' + d + '_(\\d+)(?:_|$)');
    for (var i = 0; i < list.length; i++) {
      var id = str(list[i] && list[i].id);
      if (!id) continue;
      used[id] = 1;
      var m = id.match(pat);
      if (m) {
        var n = parseInt(m[1], 10);
        if (n > maxSeq) maxSeq = n;
      }
    }
    var h = hash4(contentSeed);
    var seq = maxSeq + 1;
    var cand = prefix + '_d' + d + '_' + seq + '_' + h;
    while (used[cand]) {
      seq++;
      cand = prefix + '_d' + d + '_' + seq + '_' + h;
    }
    return cand;
  }

  function ensureNewsPruned(g) {
    if (!g || typeof g !== 'object') return { refs: [], hashes: [] };
    if (!g._newsPruned || typeof g._newsPruned !== 'object') {
      g._newsPruned = { refs: [], hashes: [] };
    }
    if (!Array.isArray(g._newsPruned.refs)) g._newsPruned.refs = [];
    if (!Array.isArray(g._newsPruned.hashes)) g._newsPruned.hashes = [];
    return g._newsPruned;
  }

  function pushBoundedUnique(arrList, val, cap) {
    if (!val) return;
    if (arrList.indexOf(val) >= 0) return;
    arrList.push(val);
    if (arrList.length > cap) arrList.splice(0, arrList.length - cap);
  }

  function recordPrunedNewsItem(g, it) {
    if (!g || !it || typeof it !== 'object') return;
    var bag = ensureNewsPruned(g);
    var id = str(it.id);
    if (id) pushBoundedUnique(bag.refs, id, NEWS_PRUNED_CAP);
    var sr = str(it.source && it.source.ref);
    if (sr) pushBoundedUnique(bag.refs, sr, NEWS_PRUNED_CAP);
    var se = str(it.source && it.source.evtRef);
    if (se) pushBoundedUnique(bag.refs, se, NEWS_PRUNED_CAP);
    if (it._origHash) pushBoundedUnique(bag.hashes, str(it._origHash), NEWS_PRUNED_CAP);
    var txt = str(it.text);
    if (txt) pushBoundedUnique(bag.hashes, String(fnv1a32(txt)), NEWS_PRUNED_CAP);
  }

  function pruneNews(w, nowDay) {
    var g = worldOf(w);
    if (!g || !Array.isArray(g.news)) return 0;
    var cur = typeof nowDay === 'number' && isFinite(nowDay) ? nowDay : currentDay(g);
    var changed = 0;

    // 过了传播期 + 30 日的旧条压成简句（压缩前留存原文指纹，防止残存 evtLog 绕过消息册）
    for (var i = 0; i < g.news.length; i++) {
      var it = g.news[i];
      if (!it || typeof it !== 'object') continue;
      var d = Number(it.day) || 0;
      var spread = it.layer === 'world' ? 30 : (SIZE_SPREAD_DAYS[Number(it.size) || 2] || 11);
      var expireDay = d + spread + NEWS_RETENTION_AFTER_SPREAD_DAYS;
      if (cur > expireDay && !it.compressed) {
        var origText = str(it.text);
        if (origText) {
          if (!it._origHash) it._origHash = String(fnv1a32(origText));
          pushBoundedUnique(ensureNewsPruned(g).hashes, it._origHash, NEWS_PRUNED_CAP);
        }
        if (origText.length > 48) {
          it.text = origText.slice(0, 45) + '…';
        }
        it.compressed = true;
        it.expiredAt = expireDay;
        changed++;
      }
    }

    // 超上限 400 条：优先淘汰已压缩最旧条，再淘汰最早起日条；淘汰条的凭据与原文指纹记入有界墓碑防止 evtLog 旁路复活
    if (g.news.length > NEWS_CAP) {
      var indexed = g.news.map(function (it, idx) {
        return { it: it, idx: idx, comp: it && it.compressed ? 1 : 0, day: Number(it && it.day) || 0 };
      });
      indexed.sort(function (a, b) {
        // 保留未压缩优先、新日期优先、靠后写入优先
        return (a.comp - b.comp) || (b.day - a.day) || (b.idx - a.idx);
      });
      var evicted = indexed.slice(NEWS_CAP);
      for (var e = 0; e < evicted.length; e++) {
        recordPrunedNewsItem(g, evicted[e].it);
      }
      var keep = indexed.slice(0, NEWS_CAP).sort(function (a, b) { return a.idx - b.idx; }).map(function (x) { return x.it; });
      changed += g.news.length - keep.length;
      g.news = keep;
    }
    return changed;
  }

  function addNews(w, spec) {
    var g = worldOf(w);
    if (!g) return { ok: false, reason: '世界对象未就绪' };
    spec = spec || {};
    var layer = str(spec.layer);
    if (layer !== 'world' && layer !== 'local') {
      return { ok: false, reason: '消息册（GM.news）仅收 world 或 local，暗事请写入知情账（addKnows）' };
    }
    var text = str(spec.text);
    if (text.length < TEXT_MIN || text.length > NEWS_TEXT_MAX) {
      return { ok: false, reason: '消息正文须为 ' + TEXT_MIN + ' 至 ' + NEWS_TEXT_MAX + ' 字' };
    }
    var size = spec.size === undefined ? (layer === 'world' ? 5 : 2) : Number(spec.size);
    if (!Number.isInteger(size) || size < 1 || size > 5) {
      return { ok: false, reason: '消息烈度（size）须为 1 至 5 的整数' };
    }
    var day = (typeof spec.day === 'number' && isFinite(spec.day) && spec.day >= 0) ? spec.day : currentDay(g);

    var adminIdx = buildAdminIndex(g);
    var rawAt = str(spec.at || spec.originId || spec.origin);
    var place = rawAt ? resolvePlaceRef(g, rawAt, null, adminIdx) : (layer === 'world' ? resolveCapital(g, null, adminIdx) : { regionId: '', name: '', province: '' });
    var atKey = str(place.regionId || place.name || rawAt);
    var atName = str(place.name || rawAt);

    ensure(g);
    var subject = str(spec.subject);
    var evidence = str(spec.evidence);
    var srcObj = (spec.source && typeof spec.source === 'object') ? {
      kind: str(spec.source.kind || 'manual'),
      ref: str(spec.source.ref),
      evtRef: str(spec.source.evtRef),
      matter: str(spec.source.matter),
      matterOrigin: str(spec.source.matterOrigin),
      actorId: str(spec.source.actorId)
    } : {
      kind: str(spec.sourceKind || 'manual'),
      ref: str(spec.sourceRef || spec.receipt),
      evtRef: str(spec.evtRef),
      matter: str(spec.matter),
      matterOrigin: str(spec.matterOrigin),
      actorId: str(spec.actorId)
    };

    // 同源/同日同地同文去重
    for (var i = 0; i < g.news.length; i++) {
      var ex = g.news[i];
      if (!ex || ex.compressed) continue;
      if (ex.layer === layer && str(ex.text) === text && str(ex.at) === atKey) {
        var sameRef = !!(srcObj.ref && ex.source && str(ex.source.ref) === srcObj.ref);
        var closeDay = Math.abs((Number(ex.day) || 0) - day) <= 3;
        if (sameRef || closeDay) {
          return { ok: true, duplicate: true, id: ex.id, entry: copy(ex) };
        }
      }
    }

    var id = makeDeterministicId('news', g.news, day, layer + '|' + atKey + '|' + text + '|' + srcObj.ref);
    var entry = {
      id: id,
      layer: layer,
      text: text,
      at: atKey,
      atName: atName,
      day: day,
      size: size,
      subject: subject,
      evidence: evidence,
      source: srcObj
    };
    if (str(spec.promotedFrom)) entry.promotedFrom = str(spec.promotedFrom);

    g.news.push(entry);
    pruneNews(g, Math.max(day, currentDay(g)));
    return { ok: true, duplicate: false, id: entry.id, entry: copy(entry) };
  }

  function promoteToWorld(w, newsId, opts) {
    var g = worldOf(w);
    if (!g) return { ok: false, reason: '世界对象未就绪' };
    ensure(g);
    opts = opts || {};
    var id = str(newsId);
    var orig = g.news.find(function (n) { return n && str(n.id) === id; });
    if (!orig) return { ok: false, reason: '未找到待升格的地方消息：' + id };
    if (orig.layer === 'world') return { ok: true, duplicate: true, id: orig.id, entry: copy(orig) };

    var day = (typeof opts.day === 'number' && isFinite(opts.day) && opts.day >= 0) ? opts.day : currentDay(g);
    return addNews(g, {
      layer: 'world',
      text: str(opts.text) || orig.text,
      at: str(opts.at),
      day: day,
      size: 5,
      subject: str(opts.subject) || orig.subject,
      evidence: str(opts.evidence) || orig.evidence || '奏报登邸报',
      promotedFrom: orig.id,
      source: {
        kind: 'promote',
        ref: str(opts.ref) || orig.id,
        matter: str(opts.matter) || str(orig.source && orig.source.matter),
        matterOrigin: str(opts.matterOrigin) || str(orig.source && orig.source.matterOrigin),
        actorId: str(opts.actorId)
      }
    });
  }

  // ── GM.knows 最小知情账写入与每人 40 条有界裁剪（唯一写主）──
  function pruneKnows(w) {
    var g = worldOf(w);
    if (!g || !Array.isArray(g.knows)) return 0;
    var removed = 0;

    // 统计每个 knower 拥有的条目索引（越靠后/日序越大越新）
    var byKnower = Object.create(null);
    for (var i = 0; i < g.knows.length; i++) {
      var k = g.knows[i];
      if (!k || typeof k !== 'object' || !Array.isArray(k.knowers)) continue;
      for (var j = 0; j < k.knowers.length; j++) {
        var kn = str(k.knowers[j]);
        if (!kn) continue;
        if (!byKnower[kn]) byKnower[kn] = [];
        byKnower[kn].push({ idx: i, day: Number(k.day) || 0 });
      }
    }

    var dropFor = Object.create(null); // idx -> Set of knower keys to prune
    Object.keys(byKnower).forEach(function (kn) {
      var list = byKnower[kn];
      if (list.length <= KNOWS_PER_PERSON) return;
      list.sort(function (a, b) { return (b.day - a.day) || (b.idx - a.idx); });
      for (var x = KNOWS_PER_PERSON; x < list.length; x++) {
        var idx = list[x].idx;
        if (!dropFor[idx]) dropFor[idx] = Object.create(null);
        dropFor[idx][kn] = 1;
      }
    });

    var kept = [];
    for (var m = 0; m < g.knows.length; m++) {
      var row = g.knows[m];
      if (!row || typeof row !== 'object') { removed++; continue; }
      var drops = dropFor[m];
      if (drops && Array.isArray(row.knowers)) {
        row.knowers = row.knowers.filter(function (kn) { return !drops[str(kn)]; });
      }
      if (!Array.isArray(row.knowers) || !row.knowers.length) {
        removed++;
        continue;
      }
      kept.push(row);
    }

    if (kept.length > KNOWS_TOTAL_CAP) {
      var extra = kept.length - KNOWS_TOTAL_CAP;
      kept = kept.slice(extra);
      removed += extra;
    }

    g.knows = kept;
    return removed;
  }

  function addKnows(w, spec) {
    var g = worldOf(w);
    if (!g) return { ok: false, reason: '世界对象未就绪' };
    spec = spec || {};
    var what = str(spec.what || spec.text);
    if (what.length < TEXT_MIN || what.length > TEXT_MAX) {
      return { ok: false, reason: '知情内容（what）须为 ' + TEXT_MIN + ' 至 ' + TEXT_MAX + ' 字' };
    }
    var secret = spec.secret === undefined ? true : !!spec.secret;
    var rawKnowers = Array.isArray(spec.knowers) ? spec.knowers : (spec.knower != null ? [spec.knower] : []);
    if (!rawKnowers.length) return { ok: false, reason: '须至少指定一位知情者（knowers）' };

    var knowerKeys = [];
    for (var i = 0; i < rawKnowers.length; i++) {
      var res = normalizeKnowerToken(g, rawKnowers[i]);
      if (!res.ok) return { ok: false, reason: res.reason };
      if (knowerKeys.indexOf(res.key) < 0) knowerKeys.push(res.key);
    }

    var day = (typeof spec.day === 'number' && isFinite(spec.day) && spec.day >= 0) ? spec.day : currentDay(g);
    var about = str(spec.about);
    var claimBy = str(spec.claimBy);
    var kind = str(spec.kind || (secret ? 'secret' : 'known'));
    var srcObj = (spec.source && typeof spec.source === 'object') ? {
      kind: str(spec.source.kind || 'manual'),
      ref: str(spec.source.ref),
      matter: str(spec.source.matter),
      actorId: str(spec.source.actorId)
    } : {
      kind: str(spec.sourceKind || 'manual'),
      ref: str(spec.sourceRef || spec.receipt),
      matter: str(spec.matter),
      actorId: str(spec.actorId)
    };

    ensure(g);

    // 同源/同文去重：若已存在相同条目，合并新知情者；全已在内则标 duplicate
    for (var j = 0; j < g.knows.length; j++) {
      var ex = g.knows[j];
      if (!ex) continue;
      if (!!ex.secret === secret && str(ex.what) === what && str(ex.about) === about && str(ex.claimBy) === claimBy) {
        var sameRef = !!(srcObj.ref && ex.source && str(ex.source.ref) === srcObj.ref);
        var closeDay = Math.abs((Number(ex.day) || 0) - day) <= 3;
        if (sameRef || closeDay) {
          var added = false;
          knowerKeys.forEach(function (k) {
            if (ex.knowers.indexOf(k) < 0) { ex.knowers.push(k); added = true; }
          });
          if (added) pruneKnows(g);
          return { ok: true, duplicate: !added, id: ex.id, entry: copy(ex) };
        }
      }
    }

    var id = makeDeterministicId('know', g.knows, day, (secret ? 'S' : 'O') + '|' + what + '|' + knowerKeys.join(',') + '|' + srcObj.ref);
    var entry = {
      id: id,
      what: what,
      secret: secret,
      knowers: knowerKeys,
      day: day,
      source: srcObj,
      about: about,
      claimBy: claimBy,
      kind: kind
    };
    g.knows.push(entry);
    pruneKnows(g);
    return { ok: true, duplicate: false, id: entry.id, entry: copy(entry) };
  }

  function shareKnows(w, knowsId, targets, opts) {
    var g = worldOf(w);
    if (!g) return { ok: false, reason: '世界对象未就绪' };
    ensure(g);
    opts = opts || {};
    var id = str(knowsId);
    var entry = g.knows.find(function (k) { return k && str(k.id) === id; });
    if (!entry) return { ok: false, reason: '未找到知情记录：' + id };
    var list = Array.isArray(targets) ? targets : [targets];
    if (!list.length) return { ok: false, reason: '须指定被告知者' };

    // 两阶段原子提交：先全部核验有效，任一人失败整批不改原账
    var resolvedKeys = [];
    for (var i = 0; i < list.length; i++) {
      var res = normalizeKnowerToken(g, list[i], opts);
      if (!res.ok) return { ok: false, reason: res.reason };
      if (resolvedKeys.indexOf(res.key) < 0) resolvedKeys.push(res.key);
    }
    var added = [];
    for (var j = 0; j < resolvedKeys.length; j++) {
      if (entry.knowers.indexOf(resolvedKeys[j]) < 0) {
        entry.knowers.push(resolvedKeys[j]);
        added.push(resolvedKeys[j]);
      }
    }
    if (added.length) pruneKnows(g);
    return { ok: true, added: added, entry: copy(entry) };
  }

  function recordHandoff(w, spec) {
    spec = spec || {};
    var knowers = [];
    if (spec.from != null) knowers.push(spec.from);
    if (spec.to != null) knowers.push(spec.to);
    if (Array.isArray(spec.with)) spec.with.forEach(function (x) { knowers.push(x); });
    return addKnows(w, {
      what: str(spec.what),
      secret: spec.secret === undefined ? true : !!spec.secret,
      knowers: knowers,
      day: spec.day,
      about: str(spec.obj || spec.about),
      kind: 'handoff',
      source: {
        kind: 'handoff',
        ref: str(spec.ref || spec.act),
        matter: str(spec.matter),
        actorId: str(spec.actorId)
      }
    });
  }

  // ── 接通裁判写口 message（Writes.setMessageSink）──
  function messageSink(g, spec) {
    if (!g || !spec || typeof spec !== 'object') return { ok: false, reason: '消息参数无效' };
    var layer = str(spec.layer);
    var text = str(spec.text);
    if (!text) return { ok: false, reason: '消息正文为空' };

    if (layer === 'world' || layer === 'local') {
      var nr = addNews(g, {
        layer: layer,
        text: text,
        at: str(spec.originId || spec.origin),
        day: typeof spec.day === 'number' ? spec.day : currentDay(g),
        size: Number(spec.size) || (layer === 'world' ? 5 : 2),
        subject: str(spec.subject),
        evidence: str(spec.evidence),
        source: {
          kind: 'referee_message',
          ref: str(spec.evtRef || spec.receipt),
          evtRef: str(spec.evtRef),
          matter: str(spec.matter),
          matterOrigin: str(spec.matterOrigin),
          actorId: ''
        }
      });
      if (!nr.ok) return nr;
      return { ok: true, channel: 'news', id: nr.id, duplicate: !!nr.duplicate, entry: nr.entry };
    }

    if (layer === 'rumor') {
      var knowers = Array.isArray(spec.seedIds) && spec.seedIds.length ? spec.seedIds : arr(spec.seeds);
      if (!knowers.length) return { ok: false, reason: '暗事风声缺少有效发端人（knowers）' };
      var originPrefix = str(spec.origin) ? str(spec.origin) + '：' : '';
      var kr = addKnows(g, {
        what: originPrefix + text,
        secret: true,
        knowers: knowers,
        day: typeof spec.day === 'number' ? spec.day : currentDay(g),
        about: str(spec.subject),
        kind: 'rumor',
        source: {
          kind: 'referee_message',
          ref: str(spec.receipt),
          matter: str(spec.matter),
          actorId: str(knowers[0])
        }
      });
      if (!kr.ok) return kr;
      return { ok: true, channel: 'knows', id: kr.id, duplicate: !!kr.duplicate, entry: kr.entry };
    }

    return { ok: false, reason: '不支持的消息层级：' + layer };
  }

  // ── 话题匹配辅助 ──
  function topicTokens(topic) {
    var t = str(topic);
    if (!t) return [];
    if (TM.PersonalMemoryRecall && typeof TM.PersonalMemoryRecall.tokens === 'function') {
      try {
        var r = TM.PersonalMemoryRecall.tokens(t);
        if (Array.isArray(r) && r.length) return r;
      } catch (_tkErr) { /* 回退基础分词 */ }
    }
    return t.split(/[\s,，。、；;：:！？!?]+/).map(str).filter(function (x) { return x.length >= 2; });
  }

  function topicScore(text, tokens) {
    if (!tokens.length) return 0;
    var s = str(text);
    if (!s) return 0;
    var score = 0;
    for (var i = 0; i < tokens.length; i++) {
      if (s.indexOf(tokens[i]) >= 0) score++;
    }
    return score;
  }

  function isPublicLegacyEvt(e) {
    if (!e || typeof e !== 'object') return false;
    if (e.hidden === true || e.secret === true || e.private === true) return false;
    var vis = str(e.visibility || e.scope);
    if (vis && SECRET_FLAG_RE.test(vis)) return false;
    var cred = str(e.credibility);
    if (cred === 'rumor' || cred === 'low' || cred === 'biased' || cred === 'secret') return false;
    var tp = str(e.type || e.kind || e.category);
    if (tp && NON_PUBLIC_EVT_TYPES[tp]) return false;
    if (tp && SECRET_FLAG_RE.test(tp)) return false;
    if (cred === 'public') return true;
    // 无 credibility 标记的旧公开事件（如 天下/朝廷/诏令/战报/邸报）放行，但过滤含明显暗谋标头者
    var rawText = str(typeof e.text === 'string' ? e.text : (e.summary || e.title));
    if (!rawText) return false;
    if (/^(?:暗流|暗事|密谋|阴谋|密札|耳报)[：:]/.test(rawText)) return false;
    return true;
  }

  function seatAllowsItem(g, seat, item) {
    if (!TM.PerspectiveInfer || typeof TM.PerspectiveInfer.isKnownToSeat !== 'function') return true;
    try {
      var res = TM.PerspectiveInfer.isKnownToSeat(g, seat, item);
      return !!(res && res.known);
    } catch (_piErr) {
      return true;
    }
  }

  // ── 职掌所及呈报数账本（严格依 TM.Seat.of，绝不漏暗扣实账，外官不见国库）──
  function pickReportedNumber(obj, reportedKeys, fallbackKeys) {
    if (!obj || typeof obj !== 'object') return null;
    for (var i = 0; i < reportedKeys.length; i++) {
      var v = obj[reportedKeys[i]];
      if (typeof v === 'number' && isFinite(v)) return v;
      if (v && typeof v === 'object' && typeof v.value === 'number' && isFinite(v.value)) return v.value;
    }
    for (var j = 0; j < fallbackKeys.length; j++) {
      var fv = obj[fallbackKeys[j]];
      if (typeof fv === 'number' && isFinite(fv)) return fv;
      if (fv && typeof fv === 'object' && typeof fv.value === 'number' && isFinite(fv.value)) return fv.value;
    }
    return null;
  }

  function hasFiscalCentralOffice(seat) {
    if (!seat || seat.official !== true) return false;
    var offices = arr(seat.offices).concat(arr(seat.charges && seat.charges.offices));
    for (var i = 0; i < offices.length; i++) {
      var o = offices[i];
      if (!o || o.local === true) continue;
      if (o.fiscal === true || o.treasury === true) return true;
      var probe = str(o.dept) + ' ' + str(o.name) + ' ' + str(o.title) + ' ' + str(o.role);
      if (probe && FISCAL_OFFICE_RE.test(probe)) return true;
    }
    return false;
  }

  function readDutyLedger(g, ch, seat, adminIdx) {
    var vision = (seat && seat.vision) || { level: 'local', accounts: 'personal', regions: [] };
    var blocked = !seat || ch.alive === false || ch.dead === true ||
      vision.level === 'none' || vision.level === 'captive' || vision.level === 'prison';
    var out = {
      level: str(vision.level || 'local'),
      accountsScope: str(vision.accounts || 'personal'),
      offices: [],
      subordinates: [],
      regions: [],
      circuits: [],
      armies: [],
      treasuries: []
    };
    if (blocked) return out;

    var charges = seat.charges || {};
    out.offices = arr(charges.offices).map(function (o) {
      return { dept: str(o.dept), name: str(o.name), title: str(o.title), offBook: !!o.offBook };
    });
    out.subordinates = arr(charges.subordinates).map(function (s) {
      return { id: str(s.id), name: str(s.name), title: str(s.title), dept: str(s.dept) };
    });

    // 辖区呈报数（只读呈报字段，跳过 trueIndex/actualIssued/skimmed/_hidden* 等实账/暗扣）
    var map = mapOf(g);
    var seenReg = Object.create(null);
    arr(charges.regions).forEach(function (cr) {
      if (!cr) return;
      var key = str(cr.id || cr.name);
      if (!key || seenReg[key]) return;
      seenReg[key] = 1;
      var adm = adminIdx.byId[str(cr.id)] || adminIdx.byName[str(cr.name)] || (cr.mapRegionId ? adminIdx.byMapRegion[str(cr.mapRegionId)] : null);
      var node = adm && adm.node;
      var mapReg = (cr.mapRegionId ? lookupRegionOnMap(map, cr.mapRegionId) : null) || lookupRegionOnMap(map, cr.name);
      var rec = {
        id: str(cr.id),
        name: str(cr.name || (node && node.name) || (mapReg && mapReg.name)),
        level: str(cr.level),
        mapRegionId: str(cr.mapRegionId || (mapReg && mapReg.id))
      };
      var repMinxin = pickReportedNumber(node, ['reportedMinxin', 'perceivedMinxin', 'perceivedIndex'], ['minxin']);
      if (repMinxin == null && mapReg) repMinxin = pickReportedNumber(mapReg, ['reportedMinxin', 'perceivedMinxin'], ['minxin']);
      if (repMinxin != null) rec.reportedMinxin = repMinxin;
      var repGrain = pickReportedNumber(node, ['reportedGrain', 'reportedGranary', 'reportedIssued'], ['granary', 'grain']);
      if (repGrain != null) rec.reportedGrain = repGrain;
      var repTax = pickReportedNumber(node, ['reportedTax', 'reportedRevenue'], ['tax', 'taxRevenue']);
      if (repTax != null) rec.reportedTax = repTax;
      var pop = pickReportedNumber(node, ['reportedPopulation'], ['population']) || pickReportedNumber(mapReg, ['reportedPopulation'], ['population']);
      if (pop != null) rec.reportedPopulation = pop;
      var unrest = pickReportedNumber(node, ['reportedUnrest'], ['unrest']) || pickReportedNumber(mapReg, ['reportedUnrest'], ['unrest']);
      if (unrest != null) rec.reportedUnrest = unrest;
      out.regions.push(rec);
    });

    out.circuits = arr(charges.circuits).map(function (ci) {
      return { id: str(ci.id), name: str(ci.name), mapRegionId: str(ci.mapRegionId) };
    });

    // 所统之军（只读本人统领之军，优先呈报数）
    var armyList = arr(g.armies);
    arr(charges.armies).forEach(function (ca) {
      if (!ca) return;
      var full = armyList.find(function (a) { return a && (str(a.id) === str(ca.id) || (!ca.id && str(a.name) === str(ca.name))); }) || ca;
      var repSoldiers = pickReportedNumber(full, ['reportedSoldiers', 'reportedSize'], ['soldiers', 'size']);
      out.armies.push({
        id: str(ca.id || full.id),
        name: str(ca.name || full.name),
        reportedSoldiers: repSoldiers != null ? repSoldiers : 0,
        morale: typeof full.morale === 'number' ? full.morale : null,
        supply: typeof full.supply === 'number' ? full.supply : null,
        location: str(full.location || ca.location)
      });
    });

    // 所掌之库：优先绑定公库；中枢财计/在位元首可读本方国库呈报数（绝不跨方，绝不给外官/边将看国库）
    var seenTr = Object.create(null);
    arr(charges.treasuries).forEach(function (tr) {
      if (!tr) return;
      var tk = str(tr.id || tr.name);
      if (!tk || seenTr[tk]) return;
      seenTr[tk] = 1;
      out.treasuries.push({ id: str(tr.id), name: str(tr.name), scope: str(tr.scope || 'bound') });
    });

    var canSeeRealmTreasury = !!(seat.ruler === true || hasFiscalCentralOffice(seat));
    if (canSeeRealmTreasury) {
      var pf = (typeof global._tmPlayerFaction === 'function') ? global._tmPlayerFaction(g, global.P) : null;
      var myFac = factionOfChar(g, ch);
      var isPlayerSide = !myFac || !pf || str(myFac.id) === str(pf.id) || myFac.isPlayer === true;
      if (isPlayerSide && g.guoku && typeof g.guoku === 'object') {
        var gkPayload = {
          id: 'guoku',
          name: '国库（呈报数）',
          scope: 'realm_reported',
          money: pickReportedNumber(g.guoku, ['reportedMoney'], ['money']),
          grain: pickReportedNumber(g.guoku, ['reportedGrain'], ['grain']),
          cloth: pickReportedNumber(g.guoku, ['reportedCloth'], ['cloth'])
        };
        var existingGk = out.treasuries.find(function (t) { return t && t.id === 'guoku'; });
        if (existingGk) Object.assign(existingGk, gkPayload);
        else out.treasuries.push(gkPayload);
      } else if (!isPlayerSide && myFac && myFac.treasury && typeof myFac.treasury === 'object') {
        var ftId = 'fac-treasury:' + str(myFac.id);
        var ftPayload = {
          id: ftId,
          name: str(myFac.name) + '库账（呈报数）',
          scope: 'faction_reported',
          money: pickReportedNumber(myFac.treasury, ['reportedMoney'], ['money']),
          grain: pickReportedNumber(myFac.treasury, ['reportedGrain'], ['grain']),
          cloth: pickReportedNumber(myFac.treasury, ['reportedCloth'], ['cloth'])
        };
        var existingFt = out.treasuries.find(function (t) { return t && t.id === ftId; });
        if (existingFt) Object.assign(existingFt, ftPayload);
        else out.treasuries.push(ftPayload);
      }
    }

    return out;
  }

  // ── 自身原账（直读原账不抄进 GM.knows；严格不读 GM.actors.handoff / standingRules / actingThought）──
  // 无稳定 ID 的「玩家」旧标签只归原初始主角，换角/附身后绝不转交给新主角（与 _ltPlayerRoute 契约一致）
  function isLegacyPlayerRefOwner(g, ch) {
    if (!g || !ch) return false;
    var cid = str(ch.id);
    if (g._possessMeta && !str(g._possessMeta.originId)) return false;
    var origId = str(
      (TM.Player && typeof TM.Player.getOriginalPlayerId === 'function' && TM.Player.getOriginalPlayerId(g)) ||
      (g._possessMeta && g._possessMeta.originId) ||
      (g.startContext && g.startContext.playerCharacterId)
    );
    if (origId) return !!cid && cid === origId;
    var pid = str(g.playerCharacterId || g.currentPlayerCharacterId || (g.startContext && g.startContext.currentPlayerCharacterId));
    if (pid) return !!cid && cid === pid;
    return ch.isPlayer === true;
  }

  function matchesActorRef(g, ch, idVal, nameVal) {
    var id = str(idVal);
    if (id) return str(ch.id) === id;
    var nm = str(nameVal);
    if (!nm) return false;
    if (nm === '玩家') return isLegacyPlayerRefOwner(g, ch);
    return knowerMatchesPerson(nm, ch, g);
  }

  var UNREADABLE_INCOMING_LETTER_STATUS_RE = /^(?:traveling|in_transit|blocked|intercepted|intercepted_forging|forged|recalled|undelivered|failed|pending|queued|draft|cancelled|lost)$/i;
  var UNREADABLE_INCOMING_PHASE_RE = /^(?:blocked|in_transit|intercepted|recalled|undelivered)$/i;
  var UNREADABLE_INCOMING_OUTCOME_RE = /^(?:recipient_unavailable|undeliverable|blocked|intercepted|reply_recipient_unavailable|reply_intercepted|failed)$/i;

  function isIncomingLetterReadable(g, l, queryDay) {
    var st = str(l.status);
    if (st && UNREADABLE_INCOMING_LETTER_STATUS_RE.test(st)) return false;
    var phase = str(l._courierPhase || l._courierState);
    if (phase && UNREADABLE_INCOMING_PHASE_RE.test(phase)) return false;
    if (l._isForged === true || l.isForged === true || l.forged === true || l._forged === true) return false;
    var outcome = str(l._deliveryOutcome);
    if (outcome && UNREADABLE_INCOMING_OUTCOME_RE.test(outcome)) return false;
    if (l.delivered === false || l._delivered === false) return false;
    var delDay = l._deliveryDay != null ? Number(l._deliveryDay) : (l.deliveryDay != null ? Number(l.deliveryDay) : null);
    if (delDay != null && isFinite(delDay) && delDay > queryDay) return false;
    if (l.deliveryTurn != null && isFinite(Number(l.deliveryTurn))) {
      var delTurn = Number(l.deliveryTurn);
      var explicitlyDone = l.delivered === true || l._delivered === true || st === 'delivered' || st === 'returned' || st === 'replied' || st === 'read';
      if (!explicitlyDone) {
        var delTurnDay = null;
        if (TM.SimTime && typeof TM.SimTime.dayAtTurn === 'function') {
          try { delTurnDay = Number(TM.SimTime.dayAtTurn(g, delTurn)); } catch (_dtE) { delTurnDay = null; }
        }
        if (delTurnDay != null && isFinite(delTurnDay) && delTurnDay > queryDay) return false;
        if (delTurnDay == null && g && typeof g.turn === 'number' && delTurn > g.turn) return false;
      }
    }
    return true;
  }

  function readSelfLedger(g, ch, queryDay, personalKnows) {
    var cid = str(ch.id);
    var cname = str(ch.name);

    // 1. 自己的打算（GM._npcPlans）
    var plans = arr(g._npcPlans).filter(function (p) {
      if (!p || typeof p !== 'object') return false;
      if (p.status === 'done' || p.status === 'cancelled' || p.status === 'expired') return false;
      return matchesActorRef(g, ch, p.actorId || p.characterId, p.actor || p.characterName);
    }).slice(-12).map(function (p) {
      return {
        id: str(p.id),
        kind: str(p.kind || (p.localActivity && p.localActivity.kind)),
        goal: str(p.goal || p.intent || p.title || p.summary),
        status: str(p.status || 'active')
      };
    });

    // 2. 自己的承诺（GM._npcCommitments + ch._commitments）
    var commitments = [];
    var seenCommit = Object.create(null);
    function pushCommit(c) {
      if (!c || typeof c !== 'object') return;
      if (c.fulfilled === true || c.status === 'done' || c.status === 'cancelled') return;
      var txt = str(c.content || c.promise || c.text || c.summary);
      if (!txt || seenCommit[txt]) return;
      seenCommit[txt] = 1;
      commitments.push({ id: str(c.id), content: txt, to: str(c.to || c.target), dueDay: c.dueDay != null ? Number(c.dueDay) : null });
    }
    arr(g._npcCommitments).forEach(function (c) {
      if (c && matchesActorRef(g, ch, c.actorId || c.characterId || c.fromId, c.actor || c.who || c.from)) pushCommit(c);
    });
    arr(ch._commitments).forEach(pushCommit);

    // 3. 自己参与的阴谋（绝不放别人的阴谋）
    var schemes = [];
    arr(g.activeSchemes).concat(arr(g._feudalSchemes)).forEach(function (sc) {
      if (!sc || typeof sc !== 'object') return;
      var isSchemer = matchesActorRef(g, ch, sc.schemerId || sc.actorId, sc.schemer || sc.actor);
      var inCo = arr(sc.coConspirators || sc.participants || sc.allies).some(function (x) {
        return typeof x === 'object' ? matchesActorRef(g, ch, x.id || x.characterId, x.name) : knowerMatchesPerson(x, ch, g);
      });
      if (!isSchemer && !inCo) return;
      schemes.push({
        id: str(sc.id),
        type: str(sc.type || sc.kind),
        plan: str(sc.plan || sc.description || sc.summary || sc.title),
        target: str(sc.target),
        status: str(sc.status || 'active')
      });
    });

    // 4. 手上的东西（GM.items 中归属本人，精确认主，绝不混入他人私密物品）
    var items = arr(g.items).filter(function (it) {
      if (!it || typeof it !== 'object') return false;
      if (it.ownerId != null && str(it.ownerId)) return cid && str(it.ownerId) === cid;
      return knowerMatchesPerson(it.owner, ch, g);
    }).map(function (it) {
      return { id: str(it.id), name: str(it.name), status: str(it.status || 'held'), note: str(it.note || it.desc).slice(0, 80) };
    });

    // 5. 待收 / 交出去的有来有往（4.5：仅限本人涉及的待收、已交出、交接记录）
    var pendingHandoffs = [];
    arr(g._pendingHandoffs).forEach(function (h) {
      if (!h || typeof h !== 'object') return;
      var isFrom = matchesActorRef(g, ch, h.fromId || h.from, h.fromName);
      var isTo = matchesActorRef(g, ch, h.toId || h.to, h.toName);
      var isWait = matchesActorRef(g, ch, h.waitId || h.wait, h.waitName);
      if (!isFrom && !isTo && !isWait) return;
      pendingHandoffs.push({
        id: str(h.id),
        obj: str(h.obj || h.item || h.name),
        state: str(h.state || 'pending'),
        role: isFrom ? 'from' : (isTo ? 'to' : 'wait'),
        from: str(h.fromName || h.from),
        to: str(h.toName || h.to),
        what: str(h.what || h.note)
      });
    });
    // 将 personalKnows 中 kind === 'handoff' 的本人交接一并投影到 self.pendingHandoffs 视图
    arr(personalKnows).forEach(function (pk) {
      if (!pk || pk.kind !== 'handoff') return;
      pendingHandoffs.push({
        id: pk.id,
        obj: pk.about,
        state: 'recorded',
        role: 'participant',
        what: pk.what,
        day: pk.day
      });
    });

    // 6. 本人已寄出或已送达本人的私信（严守跨剧本隔离、换角隔离、在途/阻断/截获/伪造/收件人不可达隔离）
    var letters = [];
    var allLetters = arr(g.letters).concat(arr(g._npcCorrespondence));
    var curSid = str(g.sid);
    for (var li = 0; li < allLetters.length; li++) {
      var l = allLetters[li];
      if (!l || typeof l !== 'object') continue;
      var lSid = str(l._sid || l.sid || l.scenarioId);
      if (curSid && lSid && lSid !== curSid) continue;
      if (l.sentDay != null && isFinite(Number(l.sentDay)) && Number(l.sentDay) > queryDay) continue;
      var sentByMe = matchesActorRef(g, ch, l.fromId || l.senderId, l.from || l.sender || l.author);
      var sentToMe = matchesActorRef(g, ch, l.toId || l.recipientId, l.to || l.recipient || l.receiver);
      if (!sentByMe && !sentToMe) continue;
      var isForgedLetter = l._isForged === true || l.isForged === true || l.forged === true || l._forged === true;
      if (isForgedLetter) {
        if (!sentByMe || !cid || str(l._forgedById) !== cid) continue;
      }
      if (sentToMe && !sentByMe) {
        if (!isIncomingLetterReadable(g, l, queryDay)) continue;
      }
      letters.push({
        id: str(l.id),
        direction: sentByMe ? 'sent' : 'received',
        counterpart: sentByMe ? str(l.to || l.recipient || l.receiver || l.toId) : str(l.from || l.sender || l.author || l.fromId),
        subject: str(l.subject || l.title),
        text: str(l.content || l.text || l.body).slice(0, 160),
        day: l.deliveredDay != null ? Number(l.deliveredDay) : (l.sentDay != null ? Number(l.sentDay) : null)
      });
    }
    if (letters.length > 16) letters = letters.slice(-16);

    return {
      plans: plans,
      commitments: commitments,
      schemes: schemes,
      items: items,
      pendingHandoffs: pendingHandoffs,
      letters: letters
    };
  }

  // ── 核心统一只读入口：TM.Knowing.of(personRef, opts) ──
  function of(personRef, opts) {
    opts = opts || {};
    var g = worldOf(opts.world);
    if (!g) return null;
    var ch = resolvePerson(g, personRef);
    if (!ch) return null;

    var queryDay = (typeof opts.day === 'number' && isFinite(opts.day) && opts.day >= 0) ? opts.day : currentDay(g);
    var seat = (TM.Seat && typeof TM.Seat.of === 'function') ? TM.Seat.of(ch, g) : null;
    var adminIdx = buildAdminIndex(g);
    var fac = factionOfChar(g, ch);
    var capitalPlace = resolveCapital(g, fac, adminIdx);
    var personPlace = resolvePersonPlace(g, ch, seat, adminIdx);
    var pKey = personStableKey(ch, g) || str(ch.name);

    var tokens = topicTokens(opts.topic);
    var limWorld = typeof opts.limit === 'number' ? opts.limit : (opts.limit && Number(opts.limit.world)) || 20;
    var limLocal = typeof opts.limit === 'number' ? opts.limit : (opts.limit && Number(opts.limit.local)) || 20;
    var limPersonal = typeof opts.limit === 'number' ? opts.limit : (opts.limit && Number(opts.limit.personal)) || KNOWS_PER_PERSON;
    var includeLegacyPublic = opts.includeLegacyPublic !== false;

    var newsList = arr(g.news);
    var knowsList = arr(g.knows);

    // 1 & 2. 从 GM.news 现算天下层与地方层（连君主也受路程与 size 约束，绝不开上帝视角）
    var worldItems = [];
    var localItems = [];
    var seenWorldText = Object.create(null);
    // 所有已归入 GM.news 管辖（含已压缩与已裁剪淘汰墓碑）的消息均登记防旁路集合，
    // 避免兼容读取 GM.evtLog 时把在途或已淘汰消息重新认成即时公开事件泄给远处/孤岛人物。
    var managedNewsTexts = Object.create(null);
    var managedNewsRefs = Object.create(null);
    var managedNewsHashes = Object.create(null);
    for (var mi = 0; mi < newsList.length; mi++) {
      var mn = newsList[mi];
      if (!mn || typeof mn !== 'object') continue;
      var mt = str(mn.text);
      if (mt) {
        managedNewsTexts[mt] = 1;
        managedNewsHashes[String(fnv1a32(mt))] = 1;
      }
      if (mn._origHash) managedNewsHashes[str(mn._origHash)] = 1;
      var mid = str(mn.id);
      if (mid) managedNewsRefs[mid] = 1;
      var mr = str(mn.source && mn.source.ref);
      if (mr) managedNewsRefs[mr] = 1;
      var me = str(mn.source && mn.source.evtRef);
      if (me) managedNewsRefs[me] = 1;
    }
    if (g._newsPruned && typeof g._newsPruned === 'object') {
      arr(g._newsPruned.refs).forEach(function (r) { if (str(r)) managedNewsRefs[str(r)] = 1; });
      arr(g._newsPruned.hashes).forEach(function (h) { if (str(h)) managedNewsHashes[str(h)] = 1; });
    }

    for (var i = 0; i < newsList.length; i++) {
      var item = newsList[i];
      if (!item || typeof item !== 'object') continue;
      if (item.layer !== 'world' && item.layer !== 'local') continue;
      var heard = canHearNews(g, item, personPlace, queryDay, capitalPlace, adminIdx);
      if (!heard.heard) continue;

      if (item.layer === 'world') {
        seenWorldText[str(item.text)] = 1;
        worldItems.push({
          id: str(item.id),
          layer: 'world',
          text: str(item.text),
          at: str(item.at),
          atName: str(item.atName || item.at),
          day: Number(item.day) || 0,
          arrivalDay: heard.arrivalDay,
          travelDays: heard.travelDays,
          size: Number(item.size) || 5,
          subject: str(item.subject),
          source: copy(item.source || null),
          from: 'news',
          _score: topicScore(str(item.text) + ' ' + str(item.subject), tokens)
        });
      } else {
        var distInfo = distortForPerson(item, pKey, heard.rawDays != null ? heard.rawDays : heard.travelDays);
        localItems.push({
          id: str(item.id),
          layer: 'local',
          text: distInfo.text,
          distorted: distInfo.distorted,
          at: str(item.at),
          atName: str(item.atName || item.at),
          day: Number(item.day) || 0,
          arrivalDay: heard.arrivalDay,
          travelDays: heard.travelDays,
          size: Number(item.size) || 2,
          subject: str(item.subject),
          source: copy(item.source || null),
          from: 'news',
          _score: topicScore(distInfo.text + ' ' + str(item.subject) + ' ' + str(item.atName), tokens)
        });
      }
    }

    // 只读适配既有公开事实（空 GM.news 旧档平滑过渡；严格过滤一切暗事/风闻与已由 GM.news 管辖/淘汰的条目，并遵地图可达与路程）
    if (includeLegacyPublic) {
      var mapGeoActive = hasMapGeometry(mapOf(g));
      var evtList = arr(g.evtLog);
      for (var ei = Math.max(0, evtList.length - 80); ei < evtList.length; ei++) {
        var ev = evtList[ei];
        if (!isPublicLegacyEvt(ev)) continue;
        if (ev._managedByNews === true || str(ev.newsId)) continue;
        var evRefKey = str(ev.ref || ev.id);
        if (evRefKey && managedNewsRefs[evRefKey]) continue;
        var evDay = (typeof ev.day === 'number' && isFinite(ev.day)) ? ev.day : null;
        if (evDay == null && typeof ev.turn === 'number' && isFinite(ev.turn) && TM.SimTime && typeof TM.SimTime.dayAtTurn === 'function') {
          try { evDay = Number(TM.SimTime.dayAtTurn(g, ev.turn)); } catch (_dtErr) { evDay = null; }
        }
        if (evDay != null && isFinite(evDay) && evDay > queryDay) continue;
        if (seat && seat.ruler !== true && !seatAllowsItem(g, seat, ev)) continue;
        var evText = str(typeof ev.text === 'string' ? ev.text : (ev.summary || ev.title));
        if (!evText) continue;
        // 若与已落或曾落 GM.news 的任意条目重合（含压缩/裁剪后墓碑与带【起处】前缀的形式），跳过防旁路泄漏和重复
        var strippedEv = evText.replace(/^【[^】]{1,40}】/, '').trim();
        if (managedNewsTexts[evText] || managedNewsTexts[strippedEv]) continue;
        if (managedNewsHashes[String(fnv1a32(evText))] || (strippedEv && managedNewsHashes[String(fnv1a32(strippedEv))])) continue;
        if (seenWorldText[evText] || seenWorldText[strippedEv]) continue;

        var evOriginRef = str(ev.at || ev.originId || ev.origin || ev.regionId);
        var evOriginPlace = evOriginRef ? resolvePlaceRef(g, evOriginRef, null, adminIdx) : capitalPlace;
        var evTravelDays = 0;
        if (mapGeoActive) {
          var evDist = travelDaysBetween(g, evOriginPlace, personPlace);
          if (!evDist.reachable) continue;
          evTravelDays = Math.round(evDist.days * WORLD_SPEED_FACTOR * 10) / 10;
          if (evDay != null && isFinite(evDay) && (queryDay - evDay) + 1e-9 < evTravelDays) continue;
        }
        seenWorldText[evText] = 1;
        var finalEvDay = (evDay != null && isFinite(evDay)) ? evDay : queryDay;
        worldItems.push({
          id: str(ev.ref || ev.id || ('evt:' + ei)),
          layer: 'world',
          text: evText,
          at: evOriginPlace.regionId || evOriginPlace.name,
          atName: evOriginPlace.name,
          day: finalEvDay,
          arrivalDay: Math.round((finalEvDay + evTravelDays) * 10) / 10,
          travelDays: evTravelDays,
          size: 5,
          subject: str(ev.subject || ev.type),
          source: { kind: 'legacy_evtLog', ref: evRefKey },
          from: 'evtLog',
          _score: topicScore(evText + ' ' + str(ev.subject), tokens)
        });
      }

      // 明发公开诏令
      arr(g.activeEdicts).forEach(function (ed, idx) {
        if (!ed || typeof ed !== 'object') return;
        if (ed.secret === true || ed.hidden === true || ed.private === true || SECRET_FLAG_RE.test(str(ed.visibility))) return;
        var edDay = (typeof ed.day === 'number' && isFinite(ed.day)) ? ed.day : null;
        if (edDay != null && edDay > queryDay) return;
        if (seat && seat.ruler !== true && !seatAllowsItem(g, seat, Object.assign({ visibility: 'public' }, ed))) return;
        var edText = str(ed.title || ed.summary || ed.content || ed.text);
        if (!edText || seenWorldText[edText]) return;
        var edTravelDays = 0;
        if (mapGeoActive) {
          var edDist = travelDaysBetween(g, capitalPlace, personPlace);
          if (!edDist.reachable) return;
          edTravelDays = Math.round(edDist.days * WORLD_SPEED_FACTOR * 10) / 10;
          if (edDay != null && isFinite(edDay) && (queryDay - edDay) + 1e-9 < edTravelDays) return;
        }
        seenWorldText[edText] = 1;
        var finalEdDay = edDay != null ? edDay : queryDay;
        worldItems.push({
          id: str(ed.id || ('edict:' + idx)),
          layer: 'world',
          text: edText.slice(0, 160),
          at: capitalPlace.regionId || capitalPlace.name,
          atName: capitalPlace.name,
          day: finalEdDay,
          arrivalDay: Math.round((finalEdDay + edTravelDays) * 10) / 10,
          travelDays: edTravelDays,
          size: 5,
          subject: '诏令',
          source: { kind: 'legacy_edict', ref: str(ed.id) },
          from: 'activeEdicts',
          _score: topicScore(edText, tokens)
        });
      });
    }

    // 3. 个人层：GM.knows 严格按 knowers 稳定身份匹配（不在 knowers 中连君主也查不到）
    var personalItems = [];
    for (var ki = 0; ki < knowsList.length; ki++) {
      var kw = knowsList[ki];
      if (!kw || typeof kw !== 'object') continue;
      var kDay = Number(kw.day);
      if (isFinite(kDay) && kDay > queryDay) continue;
      var knowers = arr(kw.knowers);
      var hitMe = false;
      for (var kj = 0; kj < knowers.length; kj++) {
        if (knowerMatchesPerson(knowers[kj], ch, g)) { hitMe = true; break; }
      }
      if (!hitMe) continue;
      var sharedWith = knowers.filter(function (tk) { return !knowerMatchesPerson(tk, ch, g); }).map(function (tk) {
        return displayNameOfKnower(g, tk);
      });
      personalItems.push({
        id: str(kw.id),
        what: str(kw.what),
        secret: !!kw.secret,
        day: isFinite(kDay) ? kDay : 0,
        about: str(kw.about),
        claimBy: str(kw.claimBy),
        kind: str(kw.kind || (kw.secret ? 'secret' : 'known')),
        sharedWith: sharedWith,
        source: copy(kw.source || null),
        from: 'knows',
        _score: topicScore(str(kw.what) + ' ' + str(kw.about) + ' ' + str(kw.claimBy), tokens)
      });
    }

    function sortAndTrim(list, cap) {
      list.sort(function (a, b) {
        return (b._score - a._score) || (b.day - a.day);
      });
      return list.slice(0, Math.max(0, cap)).map(function (x) {
        var clean = Object.assign({}, x);
        delete clean._score;
        return clean;
      });
    }

    var finalWorld = sortAndTrim(worldItems, limWorld);
    var finalLocal = sortAndTrim(localItems, limLocal);
    var finalPersonal = sortAndTrim(personalItems, limPersonal);

    // 4. 职掌所及呈报数
    var duty = readDutyLedger(g, ch, seat, adminIdx);

    // 5. 自身原账
    var self = readSelfLedger(g, ch, queryDay, finalPersonal);

    return {
      person: {
        id: str(ch.id),
        name: str(ch.name),
        factionId: str(fac && fac.id || ch.factionId),
        factionName: str(fac && fac.name || ch.faction),
        location: personPlace.name,
        regionId: personPlace.regionId,
        province: personPlace.province
      },
      day: queryDay,
      world: finalWorld,
      local: finalLocal,
      personal: finalPersonal,
      duty: duty,
      self: self
    };
  }

  // ── 供演员/调试侧使用的只读纯文本格式化 ──
  function format(known, opts) {
    if (!known || typeof known !== 'object') return '';
    opts = opts || {};
    var lines = [];

    if (arr(known.world).length) {
      lines.push('【天下所闻】');
      known.world.forEach(function (w) {
        lines.push('· ' + str(w.text));
      });
    }
    if (arr(known.local).length) {
      lines.push('【地方风闻】');
      known.local.forEach(function (l) {
        lines.push('· ' + (l.atName ? '（传自' + l.atName + '）' : '') + str(l.text));
      });
    }
    if (arr(known.personal).length) {
      lines.push('【个人所知】');
      known.personal.forEach(function (p) {
        var tag = p.secret ? '〔暗〕' : '〔明〕';
        var who = p.claimBy ? p.claimBy + '称：' : '';
        var co = arr(p.sharedWith).length ? '（共知：' + p.sharedWith.join('、') + '）' : '';
        lines.push('· ' + tag + who + str(p.what) + co);
      });
    }
    if (known.duty && opts.includeDuty !== false) {
      var dLines = [];
      arr(known.duty.treasuries).forEach(function (t) {
        var nums = [];
        if (t.money != null) nums.push('银' + t.money);
        if (t.grain != null) nums.push('粮' + t.grain);
        if (t.cloth != null) nums.push('布' + t.cloth);
        dLines.push('· 库账·' + str(t.name) + (nums.length ? '：' + nums.join('，') : ''));
      });
      arr(known.duty.regions).forEach(function (r) {
        var rbits = [];
        if (r.reportedMinxin != null) rbits.push('呈报民心' + r.reportedMinxin);
        if (r.reportedGrain != null) rbits.push('呈报仓粮' + r.reportedGrain);
        if (r.reportedTax != null) rbits.push('呈报税入' + r.reportedTax);
        if (r.reportedUnrest != null) rbits.push('动荡' + r.reportedUnrest);
        dLines.push('· 辖地·' + str(r.name) + (rbits.length ? '：' + rbits.join('，') : ''));
      });
      arr(known.duty.armies).forEach(function (a) {
        dLines.push('· 统军·' + str(a.name) + '：呈报兵额' + a.reportedSoldiers + (a.location ? '，驻' + a.location : ''));
      });
      if (dLines.length) {
        lines.push('【职掌所及（呈报数）】');
        lines = lines.concat(dLines);
      }
    }
    if (known.self && opts.includeSelf !== false) {
      var sLines = [];
      arr(known.self.plans).forEach(function (pl) { if (pl.goal) sLines.push('· 打算：' + pl.goal); });
      arr(known.self.commitments).forEach(function (cm) { if (cm.content) sLines.push('· 承诺：' + cm.content); });
      arr(known.self.schemes).forEach(function (sc) { if (sc.plan) sLines.push('· 隐谋：' + sc.plan); });
      arr(known.self.items).forEach(function (it) { if (it.name) sLines.push('· 所持：' + it.name); });
      arr(known.self.pendingHandoffs).forEach(function (hd) { if (hd.what || hd.obj) sLines.push('· 交接：' + (hd.what || hd.obj)); });
      if (sLines.length) {
        lines.push('【自身所怀与所持】');
        lines = lines.concat(sLines);
      }
    }
    return lines.join('\n');
  }

  function attachRefereeSink() {
    if (TM.Referee && TM.Referee.Writes && typeof TM.Referee.Writes.setMessageSink === 'function') {
      TM.Referee.Writes.setMessageSink(messageSink);
      return true;
    }
    return false;
  }

  TM.Knowing = {
    NEWS_CAP: NEWS_CAP,
    KNOWS_PER_PERSON: KNOWS_PER_PERSON,
    LOCAL_SPEED_FACTOR: LOCAL_SPEED_FACTOR,
    WORLD_SPEED_FACTOR: WORLD_SPEED_FACTOR,
    ensure: ensure,
    currentDay: currentDay,
    addNews: addNews,
    promoteToWorld: promoteToWorld,
    pruneNews: pruneNews,
    addKnows: addKnows,
    shareKnows: shareKnows,
    recordHandoff: recordHandoff,
    pruneKnows: pruneKnows,
    distortForPerson: distortForPerson,
    travelDaysBetween: travelDaysBetween,
    of: of,
    format: format,
    messageSink: messageSink,
    attachRefereeSink: attachRefereeSink
  };

  // 自动接通裁判发消息接缝（若 tm-referee-writes.js 已先装载）
  attachRefereeSink();
})(typeof window !== 'undefined' ? window : globalThis);
