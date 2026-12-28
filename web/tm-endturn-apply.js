// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-endturn-apply.js - endturn AI sc1 writeback
//
// Phase 7 P7-epsilon (2026-05-05, Codex).
// Extracted from tm-endturn-ai-infer.js section 4.
// Refactor-only: preserves writeback order and runs inside the sc1 callback.
// Exports: TM.Endturn.AI.apply.writeBack(ctx).
// ============================================================
// ── 章节导航（§ 锚点；跳转请 grep 小节标题，行号会随改动漂移）──
//   入口  TM.Endturn.AI.apply.writeBack(ctx) —— endturn sc1 的回写主体，按下列顺序写回 GM
//   §1 忠诚/基础   adjustCharacterLoyalty · setCharacterLoyalty · ensureGroups
//   §2 玩家保护     grep「玩家保护」—— 禁 AI 改玩家角色的立场/党派/官职/势力外交
//   §3 势力机制     势力自治事件 · 机械系统自动路由 · 势力间关系变化
//   §4 党派演进     党派议程演进 · 党派分裂 · 党派合流 · 党派新建/覆灭
//   §5 问对承诺     问对承诺进展更新
//   §6 起义生命周期 起义前兆 → 爆发 → 进展 → 镇压/招安 → 转化（建政/编入/改朝）
//   §7 实体增减     势力新建/覆灭 · 阶层兴起/消亡 · 势力关系动态变化 · 势力继承
//   §8 议题/军事    _ty3_applyAIReissueTopics（重发议题）· applyAIArmyChange（军事变更）
//   §9 著作效果     按动机应用差异化效果（grep「按动机应用差异化效果」）
//   §10 autonomous  NPC 自主互动：名望/贤能涨跌 · 当事人记忆 · 对玩家分发 · 风闻录事
//   §11 官职/账本   官职位移辅助(_tmFindOfficePosition…) · NPC 账本(_tmNpcLedger…) · addEB
// ============================================================
(function(global) {


  // ── NPC 行为类型→中文动词(供记忆/事件文案·复用 prompt 既有标签·防英文 behaviorType 漏进中文叙事·2026-06-13) ──
  var _NPC_BEHAVIOR_CN = { appoint:'任用', dismiss:'罢黜', declare_war:'宣战', reward:'赏赐', punish:'惩处', request_loyalty:'拉拢', reform:'推行新政', betray:'背叛', conspire:'密谋串联', petition:'进谏', investigate:'查劾', impeach:'弹劾', obstruct:'阻挠', slander:'中伤', reconcile:'和解', mentor:'提携', train_troops:'操练', fortify:'整饬城防', patrol:'巡防', flee:'出逃', retire:'告老', travel:'游历', develop:'兴修', donate:'捐输', hoard:'囤积', smuggle:'走私', suppress:'镇压', petition_jointly:'联名上书', recruit:'招募', study:'查访', recommend:'举荐', confront:'对质', mediate:'调和', frame_up:'构陷', expose_secret:'揭发', share_intelligence:'通风报信', guarantee:'担保', gift_present:'馈赠', private_visit:'私访', invite_banquet:'宴请', correspond_secret:'通密信', form_clique:'结党', marriage_alliance:'联姻', master_disciple:'收徒', duel_poetry:'诗文唱和', mourn_together:'共哀', mourn:'致哀', rival_compete:'争胜', obey:'听命', desert:'哗变', condole:'吊唁', celebrate_birthday:'贺寿', propose_match:'作伐', entrust_orphan:'托孤', seek_instruction:'求教', gift_medicine:'赠药', farewell_feast:'饯行', welcome_feast:'接风', express_gratitude:'谢恩', intercede:'求情', petition_retire:'乞休' };
  function _npcBehaviorVerbCN(bt) {
    var k = String(bt == null ? '' : bt).toLowerCase().trim();
    if (_NPC_BEHAVIOR_CN[k]) return _NPC_BEHAVIOR_CN[k];
    return /[a-z]/i.test(k) ? '处置' : (bt || '处置'); // 未知英文型→中性词·绝不漏英文;已中文则原样
  }
  // 暴露 NPC 行为中文译名为单一真源（朝野动态 feed 等只读消费方复用·勿在别处复制此表）
  try { global.TM = global.TM || {}; global.TM.NPC = global.TM.NPC || {}; if (typeof global.TM.NPC.behaviorVerbCN !== 'function') global.TM.NPC.behaviorVerbCN = _npcBehaviorVerbCN; } catch (_e) {}
  // ── 诏令类型 key→中文(未知/英文键则隐去括注·绝不显原始英文键) ──
  var _EDICT_TYPE_CN = { political:'朝政', policy:'朝政', personnel:'人事', military:'军务', military_order:'军务', military_reform:'军改', diplomatic:'外交', diplomacy:'外交', finance:'财赋', fiscal:'财赋', economy:'财赋', economic:'财赋', taxation:'赋税', agriculture:'农政', education:'教化', culture:'文教', education_culture:'文教', religion:'礼制', justice:'刑名', law:'律令', province:'地方', province_policy:'地方', social:'民生', minsheng:'民生', other:'其他' };
  function _edictTypeCN(et) {
    var k = String(et == null ? '' : et).toLowerCase().trim();
    if (!k) return '';
    if (_EDICT_TYPE_CN[k]) return '（' + _EDICT_TYPE_CN[k] + '）';
    return /[a-z]/i.test(k) ? '' : '（' + et + '）'; // 英文键隐去·中文键保留
  }
  if (typeof global.TM === "undefined") global.TM = {};
  if (typeof global.TM.Endturn === "undefined") global.TM.Endturn = {};
  if (typeof global.TM.Endturn.AI === "undefined") global.TM.Endturn.AI = {};
  if (typeof global.TM.Endturn.AI.apply === "undefined") global.TM.Endturn.AI.apply = {};

  var ns = global.TM.Endturn.AI.apply;

  function ensureGroups(ctx) {
    ctx.input = ctx.input || {};
    ctx.prompt = ctx.prompt || {};
    ctx.subcalls = ctx.subcalls || {};
    ctx.results = ctx.results || {};
    ctx.apply = ctx.apply || {};
    ctx.apply.applied = ctx.apply.applied || { chars: null, factions: null, offices: null, fiscal: null, admin: null, events: null, harem: null };
    ctx.followup = ctx.followup || {};
    ctx.record = ctx.record || {};
    ctx.meta = ctx.meta || { errors: [], warnings: [], timing: {}, retries: {} };
    ctx.meta.timing = ctx.meta.timing || {};
    return ctx;
  }
  function _tmRecordSemanticFailure(kind, ref, reason) {
    var sink = global.TM && global.TM.Endturn && global.TM.Endturn.AI && global.TM.Endturn.AI.apply && global.TM.Endturn.AI.apply.recordUnappliedChange;
    if (typeof sink === 'function') sink({ kind:kind, ref:ref, reason:reason }, 'endturn-writeback');
    try { if (typeof global.recordAIDiagnostic === 'function') global.recordAIDiagnostic('write_gate', { label:kind, ref:ref, reason:reason }); } catch (_) {}
    return false;
  }
  function _tmExactEntity(rows, ref) {
    var raw = String(ref == null ? '' : ref).trim(); if (!raw || !Array.isArray(rows)) return null;
    var matches=rows.filter(function(entity) { return entity && entity.id != null && String(entity.id).trim()===raw; });
    if (matches.length) return matches.length===1 ? matches[0] : null;
    matches=rows.filter(function(entity) { return entity && entity.name != null && String(entity.name).trim()===raw; });
    return matches.length===1 ? matches[0] : null;
  }
  function _tmExactChar(ref) { var G=global.GM; return G ? _tmExactEntity(G.chars,ref) : null; }
  // 人在远方，来信不能写下就到：即时制照路程上路、到日才到；旧回合制原样
  function _tmNpcLetterOnRoad(l) { var CL = global.TM && global.TM.CourierLetters; return CL && CL.putOnRoad ? CL.putOnRoad(global.GM, l) : l; }
  function _tmExactFaction(ref) { var G=global.GM; return G ? _tmExactEntity(G.facs,ref) : null; }
  // ── 认区划与任免同步地方主官（2026-11-17 精确认名，行动结算稿 3.4 节）──
  //   找区划先认 TM.FieldPipes.resolveDivision（编号或全名正好相等，否则去后缀后唯一）；认不到返回候选，调用方写进回执。
  //   任免同步地方主官：官制里的座和区划对得上才同步。对得上＝
  //     区划官名就是座名，且全国只有这一个区划用这个官名（天启「浙江巡抚」）；
  //     或官名相同、座所在衙门就是这个区划（晚唐「京兆府」衙门的「京兆尹」）；
  //     或座名＝区划名＋官名（「大名府」＋「知府」＝「大名府知府」），区划名去掉行政后缀也算（「陕西」＋「巡抚」）。
  //   原先只比官名：AI 任一个「知府」，全国主官空着的一百多个府都挂上这个人；座名带地名的（「大名府知府」）又一个都对不上。
  //   对出来不止一个就不同步。
  function _tmEachAdminDivision(G, fn) {
    if (!G || !G.adminHierarchy || typeof G.adminHierarchy !== 'object') return;
    var seen = typeof Set !== 'undefined' ? new Set() : null;
    Object.keys(G.adminHierarchy).forEach(function(k) {
      var fh = G.adminHierarchy[k];
      if (!fh || !Array.isArray(fh.divisions)) return;
      (function walk(ds) {
        ds.forEach(function(d) {
          if (!d || typeof d !== 'object') return;
          if (seen) { if (seen.has(d)) return; seen.add(d); }
          fn(d);
          if (Array.isArray(d.children)) walk(d.children);
          if (Array.isArray(d.divisions)) walk(d.divisions);
        });
      })(fh.divisions);
    });
  }
  function _tmResolveDivision(G, name) {
    var FP = global.TM && global.TM.FieldPipes;
    if (FP && typeof FP.resolveDivision === 'function') return FP.resolveDivision(G, name);
    var key = String(name == null ? '' : name).trim(), hits = [];
    if (key) _tmEachAdminDivision(G, function(d) { if ((d.id != null && String(d.id) === key) || String(d.name || '').trim() === key) hits.push(d); });
    return { div: hits.length === 1 ? hits[0] : null, candidates: hits.length > 1 ? hits.map(function(d) { return String(d.name || d.id || ''); }).slice(0, 5) : [] };
  }
  function _tmDivisionMissReason(name, hit) {
    return '认不到区划「' + name + '」' + (hit && hit.candidates && hit.candidates.length ? '，候选：' + hit.candidates.join('、') : '') + '；须写区划全名';
  }
  function _tmStripAdminSuffix(s) {
    var FP = global.TM && global.TM.FieldPipes;
    return FP && typeof FP.stripAdminSuffix === 'function' ? FP.stripAdminSuffix(s) : String(s == null ? '' : s).trim();
  }
  function _tmOfficialPositionCount(G) {
    var count = {};
    _tmEachAdminDivision(G, function(d) { var op = String(d.officialPosition || '').trim(); if (op) count[op] = (count[op] || 0) + 1; });
    return count;
  }
  function _tmSeatMatchesDivision(dv, seatName, nodeName, opCount) {
    var op = String(dv && dv.officialPosition || '').trim(), sn = String(seatName || '').trim();
    var dn = String(dv && dv.name || '').trim();
    if (!op || !sn) return false;
    if (sn === op) {
      if (opCount[op] === 1) return true;
      var nn = String(nodeName || '').trim();
      return !!(nn && dn && (nn === dn || (_tmStripAdminSuffix(nn).length >= 2 && _tmStripAdminSuffix(nn) === _tmStripAdminSuffix(dn))));
    }
    if (!dn) return false;
    if (sn === dn + op) return true;
    var sdn = _tmStripAdminSuffix(dn);
    return sdn.length >= 2 && sdn !== dn && sn === sdn + op;
  }
  function _tmDivisionsForSeat(G, seatName, nodeName) {
    var opCount = _tmOfficialPositionCount(G), out = [];
    _tmEachAdminDivision(G, function(d) { if (_tmSeatMatchesDivision(d, seatName, nodeName, opCount)) out.push(d); });
    return out;
  }
  function _tmSeatsForDivision(G, dv) {
    var out = [];
    if (!G || !Array.isArray(G.officeTree) || !dv) return out;
    var opCount = _tmOfficialPositionCount(G);
    (function walk(nodes) {
      (nodes || []).forEach(function(nd) {
        if (!nd) return;
        (nd.positions || []).forEach(function(p) { if (p && _tmSeatMatchesDivision(dv, p.name, nd.name, opCount)) out.push({ node: nd, pos: p }); });
        if (Array.isArray(nd.subs)) walk(nd.subs);
      });
    })(G.officeTree);
    return out;
  }
  function _tmExactLivingChar(ref) {
    var ch = _tmExactChar(ref);
    return ch && ch.alive !== false && ch.dead !== true ? ch : null;
  }
  function _tmApplyCanonicalDeath(ref, reason, kind) {
    var ch = _tmExactChar(ref);
    if (!ch) return _tmRecordSemanticFailure(kind || 'character_death', ref, 'death target not in active roster');
    if (ch.alive === false || ch.dead === true) return false; // 已由唯一 sink 处理过；调用方不得重复记“死亡”日志
    var cd = { name:ch.name || String(ref), characterId:ch.id, reason:String(reason || '死亡') };
    try {
      if (typeof global.applyOneDeath === 'function') global.applyOneDeath(cd);
      else if (typeof global.applyCharacterDeaths === 'function') global.applyCharacterDeaths({ character_deaths:[cd] });
      else return _tmRecordSemanticFailure(kind || 'character_death', ref, 'death pipeline unavailable');
    } catch (e) {
      return _tmRecordSemanticFailure(kind || 'character_death', ref, 'death pipeline exception: ' + ((e && e.message) || e));
    }
    return (ch.alive === false || ch.dead === true) || _tmRecordSemanticFailure(kind || 'character_death', ref, 'death pipeline did not apply');
  }
  function _tmSetFactionLeaderCanonical(fac, ref, reason, kind) {
    var living = _tmExactLivingChar(ref);
    if (!living) return _tmRecordSemanticFailure(kind || 'faction_leader', ref, 'leader must be an existing living character');
    var sink = global.TM && global.TM.AIChange && global.TM.AIChange.Narrative && global.TM.AIChange.Narrative.setFactionLeader;
    if (typeof sink !== 'function') return _tmRecordSemanticFailure(kind || 'faction_leader', ref, 'faction leader sink unavailable');
    sink(fac, living.id || living.name, global.GM, reason || '势力首领变更');
    return fac && fac.leader === living.name && (!living.id || String(fac.leaderId || '')===String(living.id)) ? true : _tmRecordSemanticFailure(kind || 'faction_leader', ref, 'faction leader sink rejected write');
  }
  function _tmSetPartyLeaderCanonical(party, ref, reason, kind) {
    var living = _tmExactLivingChar(ref);
    if (!living) return _tmRecordSemanticFailure(kind || 'party_leader', ref, 'leader must be an existing living character');
    var sink = global.TM && global.TM.AIChange && global.TM.AIChange.Narrative && global.TM.AIChange.Narrative.setPartyLeader;
    if (typeof sink !== 'function') return _tmRecordSemanticFailure(kind || 'party_leader', ref, 'party leader sink unavailable');
    sink(party, living.id || living.name, global.GM, reason || '党派首领变更');
    return party && party.leader === living.name && party.head === living.name ? true : _tmRecordSemanticFailure(kind || 'party_leader', ref, 'party leader sink rejected write');
  }
  function _tmApplyLoyaltyDelta(ch, delta, reason, source, opts) {
    if (!ch) return null;
    opts = opts || {};
    opts.source = source || opts.source;
    if (typeof global.adjustCharacterLoyalty === "function") return global.adjustCharacterLoyalty(ch, delta, reason, opts); if (!reason && opts.ai !== true) return { ok: false, blocked: true, reason: "missing-reason" };
    var oldValue = (typeof ch.loyalty === "number" && isFinite(ch.loyalty)) ? ch.loyalty : 50;
    ch.loyalty = Math.max(0, Math.min(100, oldValue + Math.round(Number(delta) || 0)));
    return { ok: true, oldValue: oldValue, newValue: ch.loyalty, fallback: true };
  }
  function _tmApplyLoyaltySet(ch, value, reason, source, opts) {
    if (!ch) return null;
    opts = opts || {};
    opts.source = source || opts.source;
    if (typeof global.setCharacterLoyalty === "function") return global.setCharacterLoyalty(ch, value, reason, opts);
    if (!reason && opts.ai !== true) return { ok: false, blocked: true, reason: "missing-reason" };
    var oldValue = (typeof ch.loyalty === "number" && isFinite(ch.loyalty)) ? ch.loyalty : 50;
    var target = Number(value);
    if (!isFinite(target)) target = oldValue;
    ch.loyalty = Math.max(0, Math.min(100, Math.round(target)));
    return { ok: true, oldValue: oldValue, newValue: ch.loyalty, fallback: true };
  }
  function _tmFirstText() {
    for (var i = 0; i < arguments.length; i++) {
      var v = arguments[i];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return "";
  }
  function _tmAppendUniqueText(base, extra) {
    base = (typeof base === "string") ? base.trim() : "";
    extra = (typeof extra === "string") ? extra.trim() : "";
    if (!extra) return base;
    if (!base) return extra;
    if (base.indexOf(extra) >= 0) return base;
    return base + "\n\n" + extra;
  }
  // W2a 双算硬护栏谓词（抽出·可单测真代码）：会战 reactor 本回合(容 1 拍·覆盖 GM.turn++ 在 ai/post-turn 之间
  //   的边界)已负扣的 loser，AI 再负扣 strength_delta 即双算 → 返 0 拦截；正向/未结算/超 1 拍 原样返回。
  function _tmGuardBattleStrengthDelta(G, facName, sd) {
    if (!(sd < 0) || !G || !Array.isArray(G._battleSettledFactions) || !facName) return sd;
    var hit = G._battleSettledFactions.some(function(b){ var _dt = (G.turn||0) - (b && b.turn || 0); return b && b.faction === facName && _dt >= 0 && _dt <= 1 && (b.strengthDelta||0) < 0; });
    return hit ? 0 : sd;
  }
  ns.guardBattleStrengthDelta = _tmGuardBattleStrengthDelta;   // 暴露供单测真代码（smoke-w2a-doublecount-guard）
  // 势力继承（推演两分·推2b-3 从回写里原样抽出）：过回合的回写照旧逐条调它；裁判的写口「继承」经落账器在一次原子写里调它
  //   （设 _landFactionSuccession，web/modules/ai-change-applier/core.js）。落了回 true；认不出势力、新首领不是在世的人，不落
  function _tmLandFactionSuccession(sc) {
    if (!sc) return '缺继统人选';
    var roster = TM.AIChange.Narrative.factionRoster;
    var fObj = _tmExactFaction(sc.factionId || sc.faction);
    if (!fObj || fObj.destroyed || fObj._dissolvedTurn != null || (sc.factionId && sc.faction && sc.faction !== fObj.name && sc.faction !== fObj.id) || !roster.living(sc.newLeaderId, sc.newLeader)) return '继统身份未能唯一确定';
    var oldLeader = fObj.leader;
    if (!_tmSetFactionLeaderCanonical(fObj, sc.newLeaderId || sc.newLeader, sc.narrative || '势力继统', 'faction_succession.newLeader')) return 'faction succession did not apply';
    if (!fObj.succession) fObj.succession = { rule: 'primogeniture', designatedHeir: '', stability: 60 };
    var _stBefore = fObj.succession.stability; // 压到 0 的照 0 起算；没记、不是数的照 60
    if (typeof _stBefore !== 'number' || !isFinite(_stBefore)) _stBefore = 60;
    fObj.succession.stability = Math.max(0, Math.min(100, _stBefore + (parseInt(sc.stability_delta)||0)));
    if (!Array.isArray(fObj.historicalEvents)) fObj.historicalEvents = [];
    fObj.historicalEvents.push({ turn: GM.turn, event: sc.disputeType || '继承', impact: oldLeader + '→' + fObj.leader });
    addEB('\u7EE7\u627F', '\u3010' + (fObj.name || sc.faction) + '\u3011' + (oldLeader||'?') + '\u2192' + fObj.leader + '(' + ({forced_abdication:'逼宫禅位',contested_succession:'争立',usurpation:'篡位',coup:'政变夺位',regency:'摄政',peaceful:'平稳承袭'}[sc.disputeType]||sc.disputeType||'\u6B63\u5E38\u7EE7\u627F') + ')' + (sc.narrative ? '\uFF1A' + sc.narrative.slice(0,80) : ''));
    if (GM.qijuHistory) {
      if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({ turn: GM.turn, date: typeof getTSText==='function'?getTSText(GM.turn):'', content: '\u3010\u7EE7\u627F\u4E8B\u3011' + (fObj.name || sc.faction) + '\uFF1A' + sc.narrative, category: '\u52BF\u529B' });
    }
    return true;
  }
  ns.landFactionSuccession = _tmLandFactionSuccession;
  // 势力新建（推演两分·推2b-3 从回写里原样抽出）：过回合的回写照旧逐条调它；裁判的写口「立国」经落账器在一次原子写里调它
  //   （设 _landFactionCreate，web/modules/ai-change-applier/core.js）。made 是写口定下的新势力编号、颜色，不掷骰，续办重办出同一个；
  //   回写不给，照旧现掷。落了回 true；缺名、同名已在、首领不是在世的人，不落
  function _tmLandFactionCreate(fc, made) {
    var plan = TM.AIChange.Narrative.factionRoster.create(fc);
    if (plan.error) return plan.error;
    if (made && made.id && GM.facs.some(function(f) { return f && String(f.id) === String(made.id); })) return 'duplicate active faction id';
    fc = Object.assign({}, fc, { name: plan.name, parentFaction: plan.parent && plan.parent.name });
    // 与民变成势同一写口；领袖只解析一次，入册、入籍按同一个人办。
    var _fcMade = TM.FactionMembership.createFaction({
      name: fc.name, type: fc.type, leader: plan.leader, territory: fc.territory, strength: fc.strength,
      militaryStrength: fc.militaryStrength, economy: fc.economy, attitude: fc.attitude, playerRelation: fc.playerRelation,
      cohesion: fc.cohesion, parentFaction: fc.parentFaction, reason: fc.reason, triggerEvent: fc.triggerEvent,
      color: made && made.color, extra: made && made.id ? { id: made.id } : undefined
    }, { reason: fc.reason || fc.triggerEvent || '势力新建' });
    if (!_fcMade.ok) return '立国未落：' + _fcMade.reason;
    // 若有 parentFaction，母势力凝聚力下降
    var _par = plan.parent;
    if (_par) {
        // 记 0 的照 0 起算，没记、不是数的照 50（同 tm-ai-apply-deaths.js 首领死后减实力）；实力下限 5，不到 5 的不往上抬
        var _num50 = function(v) { return Number.isFinite(v) || (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) ? Number(v) : 50; };
        if (_par.cohesion) _par.cohesion.political = Math.max(0, _num50(_par.cohesion.political) - 15);
        var _parSt = _num50(_par.strength);
        _par.strength = _parSt > 5 ? Math.max(5, _parSt - 10) : _parSt;
        if (!Array.isArray(_par.historicalEvents)) _par.historicalEvents = [];
        _par.historicalEvents.push({ turn: GM.turn, event: fc.name + '脱离', impact: '政治统一度下降' });
    }
    addEB('\u52BF\u529B', '\u3010\u65B0\u52BF\u529B\u7AD6\u8D77\u3011' + fc.name + '\u6210\u7ACB\uFF08' + (({military:'军镇',religious:'教门',warlord:'藩镇',foreign:'外藩',dynasty:'王朝',rebel:'义军',tribe:'部族',sect:'会党',separatist:'割据',bandit:'草寇',peasant:'民军'}[fc.type])||fc.type||'') + '\uFF09' + (fc.parentFaction?'\u2014\u2014\u8131\u79BB\u81EA' + fc.parentFaction:'') + (fc.triggerEvent?'\uFF1A' + fc.triggerEvent:''));
    if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({ turn: GM.turn, date: typeof getTSText==='function'?getTSText(GM.turn):'', content: '\u3010\u65B0\u52BF\u529B\u3011' + fc.name + '\u7AD6\u8D77\u3002' + (fc.reason||''), category: '\u52BF\u529B' });
    return true;
  }
  ns.landFactionCreate = _tmLandFactionCreate;
  // 势力覆灭（推演两分·推2b-3 从回写里原样抽出）：过回合的回写照旧逐条调它；裁判的写口「灭亡」经落账器在一次原子写里调它
  //   在注销前一次定准两方、成员与出逃人。生命周期入口负责转籍和清理，不再按姓名预搬一遍。
  function _tmLandFactionDissolve(fd) {
    var plan = TM.AIChange.Narrative.factionRoster.dissolve(fd);
    if (plan.protected) return; // 旧裁判的保护性空返回；预检已给出缘由。
    if (plan.error) return plan.error;
    var fObj = plan.target, _con = plan.taken ? plan.winner : null;
    fd = Object.assign({}, fd, { name: fObj.name, conqueror: plan.winner && plan.winner.name });
    var result = TM.Factions.removeFaction(fObj.id, {
      world: GM,
      reason: '势力解散·' + (fd.cause || '') + (_con ? '→' + _con.name : ''),
      transferTo: _con ? (_con.id || _con) : null,
      removeArmies: true
    });
    if (!result.ok || !result.removed) return '势力注销失败：' + result.reason;
    // 真正注销后才能记收获和损失。取注销前选定的对象，不回头用已改变的名册反查成员。
    if (_con) {
      var _numOr = function(v, d) { return v != null && v !== '' && isFinite(Number(v)) ? Number(v) : d; };
      _con.strength = Math.min(100, _numOr(_con.strength, 50) + Math.floor(_numOr(fObj.strength, 30) * 0.4));
      if (fObj.militaryStrength) _con.militaryStrength = _numOr(_con.militaryStrength, 0) + Math.floor(fObj.militaryStrength * 0.3);
      if (!Array.isArray(_con.historicalEvents)) _con.historicalEvents = [];
      _con.historicalEvents.push({ turn: GM.turn, event: '吞并' + fd.name, impact: '国力增强' });
    }
    plan.members.forEach(function(c) {
      c._formerFaction = fObj.name;
      if (_con) {
        _tmApplyLoyaltyDelta(c, -25, '势力被征服', 'faction-dissolve-conquered');
        c.stress = Math.min(100, (Number.isFinite(c.stress) ? c.stress : 0) + 30);
      }
      if (typeof NpcMemorySystem !== 'undefined') {
        NpcMemorySystem.remember(c.name, fd.name + '亡国：' + (fd.cause || '') + '——' + (fd.leaderFate || ''), '悲', 8);
      }
    });
    plan.fled.forEach(function(ch) {
      // 既有裁判约定：随归并、另扣十点；出逃只在本次转籍记一次。
      TM.FactionMembership.noteFlight(ch, GM.turn);
      _tmApplyLoyaltyDelta(ch, -10, '势力覆灭出逃', 'faction-dissolve-refugee');
    });
    var _fcLbl = {conquered:'被征服',absorbed:'被并入',collapsed:'内部崩解',seceded_all:'分崩离析',replaced:'被取代'}[fd.cause] || fd.cause || '覆灭';
    addEB('势力', '【势力覆灭】' + fd.name + _fcLbl + (fd.conqueror?'（为' + fd.conqueror + '所终）':'') + (fd.territoryFate?'，疆土:' + fd.territoryFate:'') + (fd.leaderFate?'——首脑:' + fd.leaderFate:'') + (fd.reason?'：' + fd.reason:''));
    if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({ turn: GM.turn, date: typeof getTSText==='function'?getTSText(GM.turn):'', content: '【势力覆灭】' + fd.name + _fcLbl + '。' + (fd.reason||''), category: '势力' });
    return true;
  }
  ns.landFactionDissolve = _tmLandFactionDissolve;
  // 势力消长（推演两分·推2b-3 从回写里原样抽出）：过回合的回写照旧逐条调它；裁判的写口「消长」经落账器在一次原子写里调它
  //   （设 _landFactionChanges，web/modules/ai-change-applier/core.js）。落了回 true；缺名、认不出势力，不落；
  //   覆灭注销不了的回具体缘由。how.noFall 是落账器给裁判的写口设的：这一笔把实力压到 0 的
  //   不落、回 'would fall'（整批回滚）——亡国只经写口「灭亡」；过回合的回写不给，照旧覆灭。
  //   玩家那一方（_tmIsPlayerFaction，旧档也认资料编号）不因消长覆灭，同灭亡那段不得灭玩家势力（终局只认玩家之死）：实力压不到 0、止于 1，已是 0 的不注销
  function _tmLandFactionChanges(fc, how) {
    var roster = TM.AIChange.Narrative.factionRoster;
    var fac = fc && roster.side(fc.factionId, fc.name);
    if (!fac) return '势力不在册或身份不明';
    var protectedSide = roster.player(fac), collapse = null;
    var movement = fc.playerRelation_delta ? TM.Factions.planObserverShift(fac,fc,how && how.batch) : null;
    if (movement && movement.error) return movement.error;
    fc = Object.assign({}, fc, { name: fac.name });
    // 记 0 的照 0 起算，没记、不是数的照 50（同立国、灭亡那两段）
    var _numOr = function(v, fallback) {
      return Number.isFinite(v) || (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) ? Number(v) : fallback;
    };
    if (fc.strength_delta) {
      var oldS = _numOr(fac.strength, 50);
      var _strClamp = (typeof _getModeParams === 'function') ? _getModeParams().strengthClamp * 2 : 20;
      var _sd = (typeof fc.strength_delta === 'string' && fc.strength_delta.trim()) || Number.isFinite(fc.strength_delta) ? Math.trunc(Number(fc.strength_delta)) : NaN;
      if (!Number.isFinite(_sd)) return '实力变动不是数';
      _sd = clamp(_sd, -_strClamp, _strClamp);
      // W2a \u786C\u62A4\u680F\uFF1A\u672C\u56DE\u5408\u8BE5\u52BF\u529B\u5B9E\u529B\u5DF2\u7531\u4F1A\u6218 reactor \u7ED3\u7B97\uFF08_battleSettledFactions\u00B7prompt \u5DF2\u544A\u77E5\u300C\u519B\u52A1\u5DF2\u7ED3\u7B97\u00B7\u52FF\u91CD\u590D\u6263\u300D\uFF09\uFF0C
      //   AI \u82E5\u4ECD\u8D1F\u6263\u5176\u5B9E\u529B\u5373\u53CC\u7B97 \u2192 \u786C\u7F6E 0 \u62E6\u622A\u3002\u8F6F\u9632(prompt)+\u786C\u9632(\u6B64\u5904)\u53CC\u4FDD\u9669\u3002\u8C13\u8BCD\u62BD _tmGuardBattleStrengthDelta \u53EF\u5355\u6D4B\u3002
      var _sdG = _tmGuardBattleStrengthDelta(GM, fc.name, _sd);
      if (_sdG === 0 && _sd < 0) {
        addEB('\u52BF\u529B\u52A8\u6001', fc.name + '\u00B7\u672C\u56DE\u5408\u5B9E\u529B\u5DF2\u7531\u519B\u52A1\u7ED3\u7B97\u00B7\u62E6\u622A AI \u91CD\u590D\u6263' + _sd + '\uFF08\u9632\u53CC\u7B97\uFF09');
      }
      _sd = _sdG;
      if (_sd !== 0) {
        // 只有这次实际扣实力才会亡国。先查身份、占位与接收方，再走可回滚的注销，成功后方可改数和发事件。
        if (_sd < 0 && oldS + _sd <= 0 && !protectedSide) {
          if (how && how.noFall) return 'would fall';
          var taken = !!(fc.conqueror || fc.conquerorId);
          collapse = roster.dissolve({ name: fac.name, factionId: fac.id, cause: taken ? 'conquered' : 'collapsed',
            conqueror: fc.conqueror, conquerorId: fc.conquerorId });
          if (collapse.error) return collapse.error;
          var transfer = collapse.winner;
          collapse.hostile = TM.Factions.relationTo(fac,GM) < 0;
          var removed = TM.Factions.removeFaction(fac.id, { world: GM, reason: 'strength-collapse', removeArmies: true,
            transferTo: transfer ? (transfer.id || transfer) : null });
          if (!removed.ok || !removed.removed) return '势力覆灭注销失败：' + removed.reason;
          collapse.members.forEach(function(ch) { ch._formerFaction = fac.name; });
        }
        fac.strength = clamp(oldS + _sd, protectedSide ? Math.min(1, oldS) : 0, 100); // 玩家那一方止于 1（原已不到 1 的照原数）
        recordChange('factions', fc.name, 'strength', oldS, fac.strength, fc.reason || 'AI\u63A8\u6F14');
      }
    }
    if (fc.economy_delta) {
      fac.economy = clamp(_numOr(fac.economy, 50) + clamp(parseInt(fc.economy_delta)||0, -20, 20), 0, 100);
    }
    if (movement && !collapse && !TM.Factions.changeObserverRelation(fac,movement.patch,movement.other)) return '对己关系未落';
    if (collapse) {
      fac.destroyed = true;
      addEB('势力动态', fc.name + '已覆灭：' + (fc.reason || ''));
      // 注销完成才通知；订阅者用原成员位置找人，不能从新归属反推。事件不存人物对象。
      var original = new Set(collapse.members);
      var members = [];
      (GM.chars || []).forEach(function(ch, i) { if (original.has(ch)) members.push(i); });
      if (typeof GameEventBus !== 'undefined') GameEventBus.emit('faction:defeated', {
        name: fc.name,
        factionId: fac.id,
        reason: fc.reason || '',
        memberIndices: members,
        hostile: collapse.hostile
      });
      if (GM.armies) {
        GM.armies.forEach(function(a) {
          if (!a.destroyed && a._factionHistory && a._factionHistory.length > 0) {
            var _lastH = a._factionHistory[a._factionHistory.length - 1];
            if (_lastH.from === fc.name && _lastH.turn === (GM.turn || 0)) {
              a.morale = Math.max(0, _numOr(a.morale, 50) - 30);
              addEB('\u519B\u4E8B', a.name + '\u56E0\u52BF\u529B\u8986\u706D\u58EB\u6C14\u5D29\u6E83');
            }
          }
        });
      }
    }
    return true;
  }
  ns.landFactionChanges = _tmLandFactionChanges;
  // 两方关系（推演两分·推2b-3 从回写里原样抽出）：过回合的回写照旧逐条调它；裁判的写口「和战」经落账器在一次原子写里调它
  //   （设 _landFactionRelationShift，web/modules/ai-change-applier/reconcile.js）。落了回 true；缺两方的不落。
  //   核实两方在册且不同；一般双向各从本向起算，来自裁判的写口同样依各自现值，不另记一份。
  function _tmLandFactionRelationShift(rs, policy) {
    if (!rs || !rs.from || !rs.to) return '两方不全';
    var raw = rs.relation_delta !== undefined ? rs.relation_delta : rs.delta;
    var type = rs.new_type !== undefined ? rs.new_type : rs.type;
    var reason = rs.event || rs.reason;
    if (raw === undefined && !type && !reason) return '未给关系变化';
    if (raw !== undefined && !Number.isFinite(raw)) return '关系变化不是数值';
    var committed = setFactionRelation(rs.from, rs.to, {
      delta:raw, type:type, event:reason
    }, { mirror:rs.mirror !== false && !rs.directional, source:policy && policy.source });
    if (!committed) return '势力未入册、同名、已亡或自指';
    var what = type || (raw > 0 ? '改善' : raw < 0 ? '恶化' : '记事');
    if (!policy || !policy.quiet) addEB('外交', rs.from + (rs.directional ? '→' : '↔') + rs.to + ' ' + what + (reason ? '：'+reason : ''));
    return true;
  }
  function _tmLandRelationOnce(row, ledger, field, quiet) {
    var token = row && (row.actionId || row._actionId || row.sourceActionId);
    var key = token != null && JSON.stringify([token,row.from,row.to]);
    if (key && ledger.has(key)) return;
    var result = _tmLandFactionRelationShift(row,{quiet:quiet,source:'endturn'});
    if (result !== true) return _tmRecordSemanticFailure(field, row && row.from, result);
    if (key) ledger.add(key);
  }
  ns.landFactionRelationShift = _tmLandFactionRelationShift;
  // 宣战（推演两分·推2b-3 新写）：裁判的写口「和战」经落账器在一次原子写里调它（设 _landFactionWarDeclare，
  //   web/modules/ai-change-applier/reconcile.js）；过回合的自治事件也走同一落账体，提交后才报开战。
  //   攻方 attacker、守方 defender 照名号，理由 casusBelli 照编号或名字（认不出照无端开衅）。两方之间还有约、还在停战期内的，
  //   宣战就是背约：行上写了 breach 的才落——先毁那几份约（毁约记在攻方名下）、撤停战期，再宣战；没写的不落。
  //   宣战照 CasusBelliSystem.declareWar：已在交战的不落，守方的同盟应约参战照它。落了回 true；落不了回缘由（落账器照没落记，整批回滚）
  function _tmCommitFactionWar(row) {
    if (!row || !row.attacker || !row.defender) return 'missing sides';
    if (typeof CasusBelliSystem === 'undefined' || typeof WarWeightSystem === 'undefined' || typeof TreatySystem === 'undefined') return 'war system unavailable';
    var pacts = TreatySystem.between(row.attacker, row.defender), truceUntil = WarWeightSystem.truceUntil(row.attacker, row.defender);
    if ((pacts.length || truceUntil) && !row.breach) return 'breach not declared';
    pacts.forEach(function(t) { TreatySystem.breakTreaty(t, row.attacker); }); // 照那份约本身毁（旧档有记同一编号的几份）
    if (truceUntil && !pacts.some(TreatySystem.isTruce)) {
      WarWeightSystem.removeTruce(row.attacker, row.defender);
      addEB('\u8FDD\u7EA6', row.attacker + '\u80CC\u5F03\u4E0E' + row.defender + '的停战之期（本' + WarWeightSystem.truceLabel(truceUntil) + '）');
    }
    var r = CasusBelliSystem.declareWar(row.attacker, row.defender, row.casusBelli || 'none');
    if (!r || r.success !== true) return (r && r.message) || 'declare war failed';
    if (typeof row.region === 'string' && row.region.trim()) r.war.region = row.region.trim();
    return true;
  }
  function _tmPublishFactionWar(row) {
    if (typeof GameEventBus !== 'undefined' && GameEventBus && typeof GameEventBus.emit === 'function') {
      GameEventBus.emit('war:start', { attacker: row.attacker, defender: row.defender, reason: row.reason || '' });
    }
  }
  function _tmLandFactionWarDeclare(row) {
    var result = _tmCommitFactionWar(row);
    if (result === true) _tmPublishFactionWar(row);
    return result;
  }
  ns.landFactionWarDeclare = _tmLandFactionWarDeclare;
  ns.resolveVassalRebellion = function(f,l,ch,cfg) {
    return global.TM.Vassals.rebellion(f,l,ch,cfg,_tmCommitFactionWar,_tmPublishFactionWar);
  };
  // 两方之间的战事（照名号，不分攻守）：讲和了结它们，立约在交战的不立
  function _tmWarsBetween(a, b) {
    return (GM.activeWars || []).filter(function(w) {
      return w && (w.attacker === a && w.defender === b || w.attacker === b && w.defender === a);
    });
  }
  // 讲和（推演两分·推2b-3 新写）：裁判的写口「和战」经落账器在一次原子写里调它（设 _landFactionWarPeace）。
  //   先立一份按当局模板或明定月数的停战之约，后撤兵。禁战直接读这份约，不另加一份禁战期。
  //   落了回 true。过回合的回写照字眼转讲和、停战的也调它（routeFactionEventWar）
  function _tmLandFactionWarPeace(row) {
    if (!row || !row.from || !row.to) return 'missing sides';
    if (typeof CasusBelliSystem === 'undefined' || typeof TreatySystem === 'undefined') return 'war system unavailable';
    var wars = _tmWarsBetween(row.from, row.to);
    if (!wars.length) return 'no war between them';
    var side = function(name, id) { return id != null && id !== '' ? { id: id, name: name } : name; };
    var pact = TreatySystem.createTreaty('truce', side(row.from, row.fromId), side(row.to, row.toId), row.terms != null ? row.terms : { text: row.reason || '' }, row.months);
    if (!pact) return 'truce pact not made';
    CasusBelliSystem.endWars(wars);
    return true;
  }
  ns.landFactionWarPeace = _tmLandFactionWarPeace;
  // 立约（推演两分·推2b-3 新写）：裁判的写口「和战」经落账器在一次原子写里调它（设 _landFactionPactMake）；过回合的自治事件也调它。
  //   两方照名号（有编号的照 {id,name} 记），约的种类 pact 照本局的
  //   条约表认（编号或名字），约期 months 几个月（0 不限期），不写照条约表；约文照行上的 terms，没写的是缘由。两方在交战的不落
  //   （先讲和）。立了约，势力上记的盟友照约那本刷一遍（同议约签成、毁约：TreatySystem.onChange）。落了回 true
  function _tmLandFactionPactMake(row) {
    if (!row || !row.from || !row.to) return 'missing sides';
    if (!row.pact) return 'missing pact';
    if (typeof TreatySystem === 'undefined') return 'treaty system unavailable';
    if (_tmWarsBetween(row.from, row.to).length) return 'at war';
    var months = row.months != null && row.months !== '' ? Number(row.months) : null;
    if (months != null && !(months >= 0)) return 'bad months';
    var side = function(name, id) { return id != null && id !== '' ? { id: id, name: name } : name; };
    var pact = TreatySystem.createTreaty(row.pact, side(row.from, row.fromId), side(row.to, row.toId), row.terms != null ? row.terms : { text: row.reason || '' }, months);
    if (!pact) return 'pact type unknown';
    return true;
  }
  ns.landFactionPactMake = _tmLandFactionPactMake;
  // 毁约（推演两分·推2b-3 新写）：裁判的写口「和战」经落账器在一次原子写里调它（设 _landFactionPactBreak）。毁约的一方 from、
  //   另一方 to 照名号，pact 是约名（照约那本的 nameOf 认）：两方之间还在的约里叫这个名字的都毁，记在 from 名下（breakTreaty：
  //   事件簿记一笔，势力上记的盟友照约那本刷一遍）。两方之间没有叫这个名字的约不落。落了回 true
  function _tmLandFactionPactBreak(row) {
    if (!row || !row.from || !row.to) return 'missing sides';
    if (!row.pact) return 'missing pact';
    if (typeof TreatySystem === 'undefined') return 'treaty system unavailable';
    var pacts = TreatySystem.between(row.from, row.to).filter(function(t) { return TreatySystem.nameOf(t) === row.pact; });
    if (!pacts.length) return 'no such pact';
    pacts.forEach(function(t) { TreatySystem.breakTreaty(t, row.from); }); // 照那份约本身毁（旧档有记同一编号的几份）
    return true;
  }
  ns.landFactionPactBreak = _tmLandFactionPactBreak;
  // 封臣（宗藩，推演两分·推2b-3 从回写里抽出）：过回合的回写照旧逐条调它（vassal_changes）；裁判的写口「和战」（称臣、脱离、改贡）经落账器
  //   在一次原子写里调它（设 _landFactionVassal，web/modules/ai-change-applier/reconcile.js）。封臣那本（tm-feudal.js）照名号认势力，宗主只记
  //   liege 一处。一条一件，action 是哪件：
  //   establish：vassal 奉 liege 为宗主，样子 relationType（不写是封臣），贡率 tributeRate（不写照封臣那本的缺省）。已奉这家的不落，成环的、
  //     样子认不出的封臣那本不立；原奉别家的改奉（回写照旧，裁判的写口先要脱离）；
  //   break：vassal 不再奉宗主。写了 liege 的要是它的宗主才落；by 是宗主那一方的，事件簿记宗主断了宗藩，不然记 vassal 脱离；
  //   change_tribute：改宗藩的条款，贡率 tributeRate、样子 relationType 写了哪样改哪样。写了 liege 的要是它的宗主才落。
  //   落了回 true；落不了回缘由（落账器照没落记、整批回滚；回写照旧不管）
  var _TM_VASSAL_KIND = { vassal: '封臣', tributary: '朝贡', jimi: '羁縻', fanzhen: '藩镇' };
  function _tmVassalTerms(f) {
    var rate = f.tributeRate != null && f.tributeRate !== '' ? Number(f.tributeRate) : NaN;
    return (_TM_VASSAL_KIND[f.relationType || 'vassal'] || f.relationType) + (f.vassalType ? '「' + f.vassalType + '」' : '') + '，' +
      (isFinite(rate) ? '贡' + Math.round(rate * 100) + '%' : '贡率未记');
  }
  function _tmLandFactionVassal(vc) {
    if (!vc || !vc.action) return 'missing action';
    if (!vc.vassal) return 'missing vassal';
    if (typeof establishVassalage !== 'function' || typeof breakVassalage !== 'function' || typeof setVassalTerms !== 'function') return 'vassal system unavailable';
    var V=global.TM.Vassals, v=V.side(GM,vc.vassal);
    if (!v) return 'vassal unknown';
    var why = vc.reason ? '(' + vc.reason + ')' : '', had = v.liege || '';
    if (vc.action === 'establish') {
      if (!vc.liege) return 'missing liege';
      var l=V.side(GM,vc.liege);
      if (!l) return 'liege unknown';
      if (had===l.name) return 'already vassal';
      if (vc.tributeRate!==undefined && V.rate(vc.tributeRate,true)===null) return '贡率须为 5% 到 80% 的整数百分点';
      return V.atomic(GM,v,P,function() {
        if (!establishVassalage(v.name,l.name,vc.relationType)) return 'establish failed';
        if (vc.tributeRate!==undefined && !setVassalTerms(v.name,{tributeRate:vc.tributeRate})) return 'tribute not set';
        addEB('封臣', v.name + (had ? '改奉' : '奉') + l.name + '为宗主（' + (had ? '原奉' + had + '；' : '') + _tmVassalTerms(v) + '）' + why);
        return true;
      });
    }
    if (vc.action !== 'break' && vc.action !== 'change_tribute') return 'unknown action';
    if (!had) return 'no liege';
    if (vc.liege && vc.liege !== had) return 'liege mismatch';
    var was = _tmVassalTerms(v);
    if (vc.action === 'break') {
      if (!breakVassalage(vc.vassal)) return 'break failed';
      addEB('封臣', (vc.by === had ? had + '与' + vc.vassal + '断了宗藩，' : vc.vassal + '脱离' + had + '，') + vc.vassal + '不再奉' + had + '为宗主（原是' + was + '）' + why);
      return true;
    }
    var terms = {};
    if (vc.tributeRate !== undefined) terms.tributeRate = vc.tributeRate;
    if (vc.relationType !== undefined) terms.relationType = vc.relationType;
    if (!Object.keys(terms).length) return 'missing terms';
    if (!setVassalTerms(vc.vassal, terms)) return 'terms not set';
    addEB('封臣', vc.vassal + '奉' + had + '为宗主的条款：' + was + ' → ' + _tmVassalTerms(v) + why);
    return true;
  }
  ns.landFactionVassal = _tmLandFactionVassal;
  // 人物心性等（推演两分·推2b-3 人物一，从回写里原样抽出 char_updates 扁平的那几个键）：过回合的回写照旧逐条调它，
  //   缘由写进记忆那句留在回写里，不进落法（人物各自的记忆裁判不写，规划稿 3.19）；裁判的写口「人物」经落账器在一次原子写里调它
  //   （设 _landCharUpdates，web/modules/ai-change-applier/reconcile.js）。认出了人回 true（哪几样没动，回写本来不报）；缺名、认不出人回一句话。
  //   how.batch：立场、党派那道来源闸看的那一批（过回合是 p1）；how.referee：裁判的写口那条路——照 characterId 认，没编号的照全名、要只有一个叫这个的（写口认过的人，
  //   名字要对得上），不照名字模糊找；立场不过来源闸（人物二：写口那一笔有它办的那件，写前先看、结案核管着；过回合照旧过）
  // 裁判的写口认过的人（人物几段的 how.referee）：照编号认；没编号的照全名，要只有一个叫这个的；认出的名字要对得上（写口认过的那位）。
  //   不照名字模糊找。认不出回 null
  function _tmRefereeChar(id, name) {
    var hits = id != null && String(id) !== ''
      ? (GM.chars || []).filter(function(c) { return c && c.id != null && String(c.id) === String(id); })
      : (GM.chars || []).filter(function(c) { return c && c.name === name; });
    return hits.length === 1 && hits[0].name === name ? hits[0] : null;
  }
  function _tmLandCharUpdate(cu, how) {
    how = how || {};
    if (!cu) return '缺人';
    var p1 = how.batch || {};
    var ch;
    if (how.referee) {
      ch = _tmRefereeChar(cu.characterId, cu.name);
    } else {
      var ref = _tmLivingWriteTarget(cu.characterId, cu.charId, cu.name);
      ch = ref.entity;
      if (!ch) return ref.code === 'ambiguous-reference' ? '同名，须给人物编号' : ref.code === 'target-not-living' ? '人物已殁' : '认不出人';
    }
    if (!ch) return '认不出人';
    var name = ch.name;
    // 记了数的照原数起算（0 照 0），没记、不是数的照缺省（同势力消长、立国、灭亡那几段）。以前写的是「ch.x||50」：
    //   野心、八项能力、正统记 0 的当成没记，升的从 50 起（0 加 2 成 52），压的反倒升到 45
    var _was = function(v, dflt) { return v != null && v !== '' && isFinite(Number(v)) ? Number(v) : dflt; };
    // ── 玩家保护：玩家角色的决策字段(立场/党派/官职) 不允许 AI 修改 ──
    var _isPlayerTarget = _tmIsPlayerChar(ch);
    if (_isPlayerTarget) {
      // 移除玩家决策字段——只保留状态影响字段(stress/health/能力变化)
      delete cu.new_stance;
      delete cu.new_party;
      delete cu.new_location; // 玩家位置由玩家自行决定
      delete cu.add_traits;
      delete cu.remove_traits;
      // loyalty_delta 对玩家无意义（玩家不会对自己忠诚）
      delete cu.loyalty_delta;
      delete cu.legitimacy_delta;
    }
    if (cu.loyalty_delta) {
      var oldL = (typeof ch.loyalty === 'number' && isFinite(ch.loyalty)) ? ch.loyalty : 50;
      var _loyClamp = (typeof _getModeParams === 'function') ? _getModeParams().loyaltyClamp : 20;
      var _loyDelta = clamp(parseInt(cu.loyalty_delta)||0, -_loyClamp, _loyClamp);
      if (typeof adjustCharacterLoyalty === 'function') {
        adjustCharacterLoyalty(ch, _loyDelta, cu.reason || '', { source:'ai-char-updates', ai:true, defaultReason:'AI\u63A8\u6F14', maxAbs:_loyClamp });
      } else if (cu.reason) {
        ch.loyalty = clamp(((typeof ch.loyalty === 'number' && isFinite(ch.loyalty)) ? ch.loyalty : 50) + _loyDelta, 0, 100);
        if (Math.abs(cu.loyalty_delta) >= 5) recordChange('characters', name, 'loyalty', oldL, ch.loyalty, cu.reason || 'AI推演');
      }
    }
    if (cu.ambition_delta) {
      ch.ambition = clamp(_was(ch.ambition, 50) + clamp(parseInt(cu.ambition_delta)||0, -15, 15), 0, 100);
    }
    if (cu.stress_delta && typeof StressSystem !== 'undefined') {
      ch.stress = clamp(_was(ch.stress, 0) + clamp(parseInt(cu.stress_delta)||0, -20, 20), 0, 100);
    }
    // 外交能力变化
    if (cu.diplomacy_delta) {
      ch.diplomacy = clamp(_was(ch.diplomacy, 50) + clamp(parseInt(cu.diplomacy_delta)||0, -15, 15), 0, 100);
    }
    // 其余 7 维能力变化（AI可根据经历调整）
    ['intelligence','valor','military','administration','management','charisma','benevolence'].forEach(function(_dim) {
      var _deltaKey = _dim + '_delta';
      if (cu[_deltaKey]) {
        ch[_dim] = clamp(_was(ch[_dim], 50) + clamp(parseInt(cu[_deltaKey])||0, -15, 15), 0, 100);
      }
    });
    // 特质增删（如经历事件后新获特质/失去特质）
    if (Array.isArray(cu.add_traits) && cu.add_traits.length) {
      if (!Array.isArray(ch.traits)) ch.traits = [];
      cu.add_traits.forEach(function(tid) {
        if (typeof TRAIT_LIBRARY === 'undefined' || !TRAIT_LIBRARY[tid]) return;
        // 自动移除冲突特质
        if (typeof traitsConflict === 'function') {
          ch.traits = ch.traits.filter(function(x) { return !traitsConflict(x, tid); });
        }
        if (ch.traits.indexOf(tid) < 0) ch.traits.push(tid);
      });
    }
    if (Array.isArray(cu.remove_traits) && cu.remove_traits.length && Array.isArray(ch.traits)) {
      ch.traits = ch.traits.filter(function(tid) { return cu.remove_traits.indexOf(tid) < 0; });
    }
    // 正统性变化
    if (cu.legitimacy_delta) {
      ch.legitimacy = clamp(_was(ch.legitimacy, 50) + clamp(parseInt(cu.legitimacy_delta)||0, -20, 20), 0, 100);
    }
    // 所在地变更（如被外派、流放、召回京城等）
    if (cu.new_location && typeof cu.new_location === 'string') {
      var _oldLoc = ch.location || GM._capital || '京城';
      if (typeof _tmMoveCharToward === 'function') _tmMoveCharToward(ch, cu.new_location, cu.reason || ''); else { ch.location = cu.new_location; if (window.TMMapLocations) window.TMMapLocations.sync(ch, 'character', undefined, cu.new_location); }
      ch._locationExplicit = false; // AI设置的非编辑器显式
      if (_oldLoc !== cu.new_location) {
        recordChange('characters', name, 'location', _oldLoc, cu.new_location, cu.reason || 'AI推演');
        if (typeof addEB === 'function') addEB('人事', name + '从' + _oldLoc + '赴' + cu.new_location);
      }
    }
    // 立场变化 ── 刀C·返工issue1(2026-07-19)·扁平 new_stance/new_party 是真实 SC1 消费点(此前 C3 只识别嵌套 updates.{}·扁平绕过)。
    //   过 C3 同款字段级来源判据 _sensitiveCharFieldSourced(无源→跳过该字段+留痕·有源→照落)。玩家目标字段已在上方 1027 行删除·此处只作非玩家。
    var _wgFlat = global.TM && global.TM.AIChange && global.TM.AIChange.WriteGuards;
    if (cu.new_stance && typeof cu.new_stance === 'string' && (how.referee || !(_wgFlat && _wgFlat.sensitiveCharFieldSourced) || _wgFlat.sensitiveCharFieldSourced(GM, p1, ch, 'stance', ch.name))) {
      ch.stance = cu.new_stance;
    }
    // 党派变化
    if (cu.new_party !== undefined && (!(_wgFlat && _wgFlat.sensitiveCharFieldSourced) || _wgFlat.sensitiveCharFieldSourced(GM, p1, ch, 'party', ch.name))) {
      ch.party = cu.new_party || '';
    }
    // 压力-特质挂钩
    if (cu.action_type && typeof StressTraitSystem !== 'undefined') {
      var _stressDelta = StressTraitSystem.evaluateStress(ch, cu.action_type);
      if (_stressDelta !== 0) {
        ch.stress = clamp(_was(ch.stress, 0) + _stressDelta, 0, 100);
      }
    }
    return ch;
  }
  ns.landCharUpdate = function(cu, how) {
    var outcome = _tmLandCharUpdate(cu, how);
    return typeof outcome === 'string' ? outcome : true;
  };
  // 爵位（推演两分·推2b-3 人物五，从回写里原样抽出 title_changes 那段）：过回合的回写照旧逐条调它；裁判的写口「人物」（封爵、夺爵、晋爵、袭爵）
  //   经落账器在一次原子写里调它（设 _landTitleChanges，web/modules/ai-change-applier/reconcile.js）。一条一件，action 是哪件：
  //   grant 册封（已有同名的不封；忠诚 +5）；revoke 剥夺（忠诚 −15、压力 +10）；promote 晋升（忠诚 +3）；inherit 承袭（from 是出处那人：
  //   他身上这个爵世袭的，或集权不到一半的，照袭；出处那人身上的不去）。爵记在人身上的 titles。落了回 true，没落回一句话（回写照旧不管）。
  //   how.referee：裁判的写口那条路——照 characterId 认人（出处照 fromId），没编号的照全名、要只有一个叫这个的，不照名字模糊找；晋升只去 fromTitle
  //   写明的那一个爵（过回合照旧把等级低于新爵的一概去掉，旧毛病交人物旧账 E2）；谁封的照 grantedBy（过回合晋升照旧记「朝廷」）；
  //   玩家所扮的人忠诚不动（同 char_updates 那段的规矩，压力照动）；外方封的、夺的（foreign：宗主封藩王这类，写口照它写的哪一方定）忠诚不动——忠诚是对本方的
  function _tmLivingWriteTarget(id, legacyId, name) {
    return TM.AIChange.PathUtils.resolveLivingCharacter(GM, id, legacyId, name);
  }
  function _tmIsPlayerChar(ch) {
    if (!ch) return false;
    var player = global.TM && global.TM.Player;
    return player && typeof player.isCurrentCharacter === 'function' ? player.isCurrentCharacter(ch, GM) : !!ch.isPlayer;
  }
  // A name field is not an ID field. A connected person's name can itself be another person's ID.
  function _tmExactNpcName(label, allowAliases) {
    if (!label) return null;
    var chars = GM.chars || [];
    var matches = chars.filter(function(ch) { return ch && ch.name === label; });
    if (!matches.length && allowAliases) matches = chars.filter(function(ch) { return ch && _tmNpcAlias(ch, label); });
    var living = matches.filter(function(ch) { return ch.alive !== false && ch.dead !== true; });
    return living.length === 1 ? living[0] : null;
  }
  function _tmNpcAlias(ch, label) {
    return !!label && ([ch.zi, ch.haoName, ch.milkName].indexOf(label) >= 0 ||
      [ch.aliases, ch.formerNames, ch._aliases].some(function(list) { return Array.isArray(list) && list.indexOf(label) >= 0; }));
  }
  function _tmResolveNpcPerson(id, legacyId, name) {
    var label = name == null ? '' : String(name).trim();
    if (![id, legacyId].some(function(value) { return value != null && String(value).trim(); })) return _tmExactNpcName(label, true);
    var ch = _tmLivingWriteTarget(id, legacyId, null).entity;
    if (!ch || !label || label === ch.name || _tmNpcAlias(ch, label)) return ch;
    // Bare ID echoes are compatible only if that spelling does not identify another person's name or alias.
    return label === String(ch.id) && !(GM.chars || []).some(function(c) {
      return c && c !== ch && (c.name === label || _tmNpcAlias(c, label));
    }) ? ch : null;
  }
  // Legacy AffinityMap stores display-name pairs; do not write an ambiguous pair.
  function _tmNpcUniqueRosterName(ch) {
    return ch && (GM.chars || []).filter(function(c) { return c && c.name === ch.name; }).length === 1;
  }
  function _tmNpcAffinityNameSafe(ch) {
    if (!_tmNpcUniqueRosterName(ch) || !ch.name || ch.name.indexOf('|') >= 0) return false;
    if (typeof _tmPlayerCharAliases !== 'function' || typeof _tmFindPlayerCharRaw !== 'function') return true;
    var player = _tmFindPlayerCharRaw();
    // If this NPC shares the player's title/alias, the name-only social ledger cannot encode this endpoint.
    return !player || ch === player || _tmPlayerCharAliases().indexOf(ch.name) < 0;
  }
  function _tmRememberResolvedChar(ch, event, emotion, importance, who, senderOnly) {
    NpcMemorySystem.remember(ch.name, event, emotion, importance, who, { characterRef: ch, _noMirror: senderOnly === true });
  }
  function _tmLandTitleChange(tc, how) {
    how = how || {};
    if (!tc || !tc.action || !tc.character) return '缺 action 或人';
    var _tch = how.referee ? _tmRefereeChar(tc.characterId, tc.character) : _tmLivingWriteTarget(tc.characterId, tc.charId, tc.character).entity;
    if (!_tch) return '认不出人';
    if (!_tch.titles) _tch.titles = [];
    var _loy = !_tmIsPlayerChar(_tch) && !(how.referee && tc.foreign === true);

    if (tc.action === 'grant') {
      // 册封头衔
      var _tName = tc.titleName || '';
      var _tLevel = parseInt(tc.titleLevel) || 5;
      var _existing = _tch.titles.find(function(t) { return t.name === _tName; });
      if (!_tName) return '缺爵名';
      if (_existing) return '已有此爵';
      _tch.titles.push({
        name: _tName, level: _tLevel,
        hereditary: tc.hereditary || false,
        grantedTurn: GM.turn, grantedBy: tc.grantedBy || '朝廷',
        privileges: tc.privileges || [], _suppressed: []
      });
      addEB('册封', tc.character + '被册封为' + _tName + (tc.reason ? '(' + tc.reason + ')' : ''));
      if (typeof recordCharacterArc === 'function') recordCharacterArc(tc.character, 'title_grant', '册封' + _tName);
      if (_loy) _tmApplyLoyaltyDelta(_tch, 5, '册封爵位', 'title-grant');
      return true;
    }
    if (tc.action === 'revoke') {
      // 剥夺头衔
      var _tIdx = _tch.titles.findIndex(function(t) { return t.name === (tc.titleName || ''); });
      if (_tIdx === -1) return '没有这个爵';
      var _removed = _tch.titles.splice(_tIdx, 1)[0];
      addEB('降爵', tc.character + '的' + _removed.name + '头衔被剥夺' + (tc.reason ? '(' + tc.reason + ')' : ''));
      if (typeof recordCharacterArc === 'function') recordCharacterArc(tc.character, 'title_revoke', '被夺' + _removed.name);
      if (_loy) _tmApplyLoyaltyDelta(_tch, -15, '夺去爵位', 'title-revoke');
      _tch.stress = Math.min(100, (_tch.stress || 0) + 10);
      return true;
    }
    if (tc.action === 'promote') {
      // 晋升头衔（移除旧最高，授予新的更高头衔）
      var _tName2 = tc.titleName || '';
      var _tLevel2 = parseInt(tc.titleLevel) || 3;
      if (how.referee) {
        // 写口写明晋的是哪个爵（fromTitle），只去那一个
        var _fIdx = _tch.titles.findIndex(function(t) { return t.name === (tc.fromTitle || ''); });
        if (!_tName2) return '缺爵名';
        if (_fIdx === -1) return '没有原来那个爵';
        _tch.titles.splice(_fIdx, 1);
      } else {
        // 移除同类型的旧头衔（等级更低的）
        _tch.titles = _tch.titles.filter(function(t) { return t.level <= _tLevel2; });
      }
      _tch.titles.push({
        name: _tName2, level: _tLevel2,
        hereditary: tc.hereditary || false,
        grantedTurn: GM.turn, grantedBy: (how.referee && tc.grantedBy) || '朝廷',
        privileges: tc.privileges || [], _suppressed: []
      });
      addEB('晋爵', tc.character + '晋升为' + _tName2 + (tc.reason ? '(' + tc.reason + ')' : ''));
      if (typeof recordCharacterArc === 'function') recordCharacterArc(tc.character, 'title_promote', '晋升' + _tName2);
      if (_loy) _tmApplyLoyaltyDelta(_tch, 3, '晋升爵位', 'title-promote');
      return true;
    }
    if (tc.action === 'inherit') {
      // 继承头衔
      if (!tc.from) return '缺出处';
      var _deceased = how.referee ? _tmRefereeChar(tc.fromId, tc.from) : findCharByName(tc.from);
      if (!_deceased) return '认不出出处那人';
      var _iTitle = (_deceased.titles || []).find(function(t) { return t.name === (tc.titleName || ''); });
      if (!_iTitle) return '出处那人没有这个爵';
      if (!(_iTitle.hereditary || (GM.eraState && (GM.eraState.centralControl || 0.5) < 0.5))) return '这个爵不世袭（集权不低于一半，流爵收回）';
      _tch.titles.push({
        name: _iTitle.name, level: _iTitle.level,
        hereditary: _iTitle.hereditary,
        grantedTurn: GM.turn, grantedBy: tc.from + '(继承)',
        privileges: _iTitle.privileges || [], _suppressed: _iTitle._suppressed || []
      });
      addEB('继承', tc.character + '继承了' + tc.from + '的' + _iTitle.name + '头衔');
      return true;
    }
    return '不认得的 action';
  }
  ns.landTitleChange = _tmLandTitleChange;
  // 功名出身（推演两分·推2b-3 人物六，从回写里原样抽出 gongming_grants 那段）：过回合的回写照旧逐条调它；裁判的写口「人物」（授出身、加衔）
  //   经落账器在一次原子写里调它（设 _landGongmingGrants，web/modules/ai-change-applier/reconcile.js）。一条一件：action 是 honor 的加衔
  //   （出身那本 TMGongming.addHonor，叠在原有的出身上）；是五种预设之一的授出身（grantPreset：menyin 荫叙、nazi 捐纳例监、junggong 录军功、
  //   lijin 吏员升流、enci 特赐进士出身；整份换成新的出身，tier 写等第）。落了回 true，没落回一句话（回写照旧不管：出错一声不响）。
  //   过回合照旧：玩家所扮的人不改（大事记记一条「已过滤」），照名字认人。
  //   how.referee：裁判的写口那条路——照 characterId 认人（没编号的照全名、要只有一个叫这个的），不照名字模糊找；玩家所扮的人照落
  //   （出身是别人授的，不是他自己定的）；授出身留着身上原有的荣衔（过回合照旧整份换掉，荣衔丢了，旧毛病交人物旧账）
  var _TM_GONGMING_ACT_LABEL = { menyin: '荫叙', nazi: '捐纳例监', junggong: '录军功', lijin: '吏员升流', enci: '特赐进士出身' };
  function _tmLandGongmingGrant(gg, how) {
    how = how || {};
    if (!gg || !gg.action) return '缺人或 action';
    if (!global.TMGongming) return '出身那本没装上';
    var _gch = how.referee ? _tmRefereeChar(gg.characterId, gg.name) : _tmLivingWriteTarget(gg.characterId, gg.charId, gg.name).entity;
    if (!_gch) return '认不出人';
    if (!how.referee && _tmIsPlayerChar(_gch)) { addEB('过滤', 'AI 试图改玩家功名出身，已过滤'); return '玩家所扮的人，过回合不改'; }
    try {
      if (gg.action === 'honor' && gg.honor) {
        TMGongming.addHonor(_gch, String(gg.honor), GM);
        addEB('功名', _gch.name + ' 加衔「' + gg.honor + '」' + (gg.reason ? '·' + gg.reason : ''));
        return true;
      } else if (TMGongming.PRODUCTION_PRESETS && TMGongming.PRODUCTION_PRESETS[gg.action]) {
        var _gmHonors = gg.honor ? [String(gg.honor)] : undefined;
        if (how.referee) _gmHonors = (TMGongming.ensureGongming(_gch, GM).honors || []).slice();
        var granted = TMGongming.grantPreset(_gch, gg.action, { tier: gg.tier, honors: _gmHonors, turn: GM.turn }, GM);
        if (!granted || !granted.tier) return '没有授予出身';
        var via = gg.action === 'enci' ? '特赐' + granted.tier + '出身' : _TM_GONGMING_ACT_LABEL[gg.action] || gg.action;
        addEB('功名', _gch.name + ' 由' + via + '授功名' + (gg.reason ? '·' + gg.reason : ''));
        return true;
      }
      return gg.action === 'honor' ? '缺荣衔' : '不认得的 action';
    } catch (_gge) { return '出身那本出错：' + String((_gge && _gge.message) || _gge).slice(0, 80); }
  }
  ns.landGongmingGrant = _tmLandGongmingGrant;
  // 功过（推演两分·推2b-3 人物六，从回写里原样抽出 merit_changes 那段）：过回合的回写照旧逐条调它；裁判的写口「人物」（记功、记过）经落账器
  //   在一次原子写里调它（设 _landMeritChanges）。kind 是 failure 的记过：照升迁那本的失职表（TMPromotion.failureDelta，failureType 是哪种）
  //   直接减功名（CharEconEngine.adjustVirtueMerit，到 0 为止）；其余记功：进近期功绩（addAchievement，amount 至多 20、缺省 8，往后按月化进功名；
  //   同回合同一人同缘由同数的只收一笔）。落了回 true，没落回一句话（回写照旧不管：出错一声不响）。
  //   过回合照旧：玩家所扮的人不改（君上功名不受 AI 改），照任官那本认人（OfficeHolderState，没装上照名字）。
  //   how.referee：照 characterId 认人（没编号的照全名、要只有一个叫这个的）；玩家所扮的人照落（功过是别人评的，不是他自己定的）
  function _tmLandMeritChange(mc, how) {
    how = how || {};
    if (!mc) return '缺人';
    if (!global.CharEconEngine) return '人物经济那本没装上';
    var _mch = how.referee ? _tmRefereeChar(mc.characterId, mc.name) : _tmLivingWriteTarget(mc.characterId, mc.charId, mc.name).entity;
    if (!_mch) return '认不出人';
    if (!how.referee && _tmIsPlayerChar(_mch)) return '玩家所扮的人，过回合不改';
    if (how.referee && mc.kind === 'failure' && !global.TMPromotion) return '升迁那本没装上';
    try {
      if (mc.kind === 'failure' && window.TMPromotion) {
        var _fd = TMPromotion.failureDelta(mc.failureType || 'task_botched');
        if (!_fd) return '不认得的失职';
        var why = mc.reason || mc.failureType || '失职';
        var posted = CharEconEngine.adjustVirtueMerit(_mch, _fd, why, { legacyFirstFailure: !how.referee && how.legacyFirstFailure === true });
        if (posted == null) return '功名数值不明';
        if (!(posted < 0)) return '功名没有减少';
        addEB('功名', _mch.name + ' 因「' + why + '」失功名 ' + Math.abs(posted));
        return true;
      }
      var full = typeof CharEconEngine.achievementBalance === 'function' && CharEconEngine.achievementBalance(_mch) === CharEconEngine.ACHIEVEMENT_CAP;
      if (how.referee && full) return '近期功绩已满';
      var _awarded = CharEconEngine.addAchievement && CharEconEngine.addAchievement(_mch, Math.min(20, mc.amount == null ? 8 : Number(mc.amount)), mc.reason || '立功', mc);
      if (!_awarded) return '功没记上（数不是正数，或同回合同一人同缘由同数的已记过一笔）';
      addEB('功名', _mch.name + ' 以「' + (mc.reason || '功绩') + '」著功名' + (full ? '（近期功绩已满，未增加）' : ''));
      return true;
    } catch (_mce) { return '功过那本出错：' + String((_mce && _mce.message) || _mce).slice(0, 80); }
  }
  ns.landMeritChange = _tmLandMeritChange;
  // 目标（推演两分·推2b-3 人物七，从回写里原样抽出 goal_updates 那段，4.1 NPC 动态目标）：过回合的回写照旧逐条调它；裁判的写口「人物」
  //   （立志、进展、遂志、弃志）经落账器在一次原子写里调它（设 _landGoalUpdates，web/modules/ai-change-applier/reconcile.js）。
  //   人的目标记在 personalGoals（编号 id、哪类 type、长志 longTerm、近步 shortTerm、进展 progress 0～100、要紧 priority 1～10、缘起 context），
  //   另有一句 personalGoal 照第一个的长志抄（旧的读法读它）。落了回 true，没落回一句话（回写照旧不管）。
  //   过回合照旧：action 是 add 立、replace 换（照编号换，编号认不出、没写的添一个）、complete 成（去掉，记一条记忆、一条大事记）、其余是改
  //   （照编号；没写编号的改第一个；进展到 0、100 为止）；立、换的编号没写的照钟和掷骰起；多过三个照要紧截掉（新立的也会被截）；
  //   照名字认人，玩家所扮的人也改；只记一句目标的旧档，改了那句就被抹掉（旧毛病，交人物旧账）。
  //   how.referee：裁判的写口那条路，另走 _tmLandGoalByReferee
  function _tmLandGoalUpdate(gu, how) {
    how = how || {};
    if (how.referee) return _tmLandGoalByReferee(gu);
    if (!gu || !gu.name) return '缺名';
    var ch = findCharByName(gu.name);
    if (!ch) return '认不出人';
    if (!ch.personalGoals) ch.personalGoals = [];
    var action = gu.action || 'update', got = true;
    if (action === 'add' || action === 'replace') {
      // 添加新目标或替换已完成的目标
      var newGoal = {
        id: gu.goalId || ('goal_' + Date.now() + '_' + Math.floor(Math.random()*1000)),
        type: gu.type || 'power',
        longTerm: gu.longTerm || gu.goal || '',
        shortTerm: gu.shortTerm || '',
        progress: gu.progress || 0,
        priority: gu.priority || 5,
        context: gu.context || '',
        createdTurn: GM.turn,
        dynamic: true
      };
      if (action === 'replace' && gu.goalId) {
        var idx = ch.personalGoals.findIndex(function(g){return g.id===gu.goalId;});
        if (idx >= 0) ch.personalGoals[idx] = newGoal;
        else ch.personalGoals.push(newGoal);
      } else {
        ch.personalGoals.push(newGoal);
      }
      // 最多3个目标
      if (ch.personalGoals.length > 3) ch.personalGoals = ch.personalGoals.sort(function(a,b){return (b.priority||5)-(a.priority||5);}).slice(0,3);
    } else if (action === 'complete') {
      // 目标达成
      var gi = ch.personalGoals.findIndex(function(g){return g.id===gu.goalId;});
      if (gi >= 0) {
        var completed = ch.personalGoals.splice(gi, 1)[0];
        if (typeof NpcMemorySystem !== 'undefined') NpcMemorySystem.remember(ch.name, '达成目标：' + completed.longTerm, '喜', 8);
        addEB('目标', ch.name + '达成：' + completed.longTerm);
      } else got = '认不出是哪一个目标';
    } else {
      // update: 更新现有目标的短期目标/进度/上下文
      var existing = gu.goalId ? ch.personalGoals.find(function(g){return g.id===gu.goalId;}) : ch.personalGoals[0];
      if (existing) {
        if (gu.shortTerm) existing.shortTerm = gu.shortTerm;
        if (gu.progress !== undefined) existing.progress = Math.max(0, Math.min(100, gu.progress));
        if (gu.context) existing.context = gu.context;
        if (gu.longTerm) existing.longTerm = gu.longTerm;
      } else got = '认不出是哪一个目标';
    }
    // 兼容旧格式
    ch.personalGoal = ch.personalGoals.length > 0 ? ch.personalGoals[0].longTerm : '';
    _dbg('[Goal] ' + gu.name + ' ' + action + ': ' + (gu.longTerm || gu.shortTerm || gu.goalId));
    return got;
  }
  ns.landGoalUpdate = _tmLandGoalUpdate;
  // 只供裁判的目标写前与落账两道闸用。优先认运行态本人，不能把模板里的同名者一并当成玩家。
  ns.isRefereeGoalPlayer = function(ch) {
    var player = global.TM.Player, actor = player && typeof player.getCharacter === 'function' && player.getCharacter(GM);
    if (actor) return actor === ch;
    var info = GM.playerInfo || {};
    var id = [GM.playerCharacterId, info.characterId].find(function(ref) {
      return ref != null && String(ref).trim() && (GM.chars || []).some(function(c) { return c && c.id != null && String(c.id).trim() === String(ref).trim(); });
    });
    if (id != null) return ch.id != null && String(ch.id).trim() === String(id).trim();
    var name = info.characterName || (global.P && P.playerInfo && P.playerInfo.characterName);
    return !!ch.isPlayer || (!!name && ch.name === name);
  };
  // 裁判的写口那条路（how.referee）：照 characterId 认人（没编号的照全名、要只有一个叫这个的）；玩家所扮的人不落（目标是他自己定的）。
  //   只记一句目标的旧档，先把那句记成一个目标（编号 goal_0，类 custom）再落，不抹。立 add：编号写口定（不掷骰，续办重办出同一个），
  //   已有三个的不立（不截）。改 update（进展、近步、要紧）、成 complete、弃 abandon 照编号和长志原话一起认（旧档有同号的），
  //   认不出、认出不止一个的不落。成、弃去掉那一个，记一条大事记；成了不记记忆（人物各自的记忆裁判不写，规划稿 3.19）。
  //   personalGoal 照旧抄第一个的长志
  function _tmLandGoalByReferee(gu) {
    if (!gu || (!gu.name && gu.characterId == null)) return '缺人';
    var ch = _tmRefereeChar(gu.characterId, gu.name);
    if (!ch) return '认不出人';
    if (ns.isRefereeGoalPlayer(ch)) return '玩家所扮的人，目标由他自己定';
    var list = Array.isArray(ch.personalGoals) ? ch.personalGoals.slice() : [], action = gu.action;
    if (!list.length && typeof ch.personalGoal === 'string' && ch.personalGoal.trim()) {
      list.push({ id: 'goal_0', type: 'custom', longTerm: ch.personalGoal, shortTerm: '', progress: 0, priority: 5, context: '', dynamic: false });
    }
    var writes = global.TM.Referee && global.TM.Referee.Writes;
    if (!writes || typeof writes.goalNumbers !== 'function') return '目标读数没装上';
    var values = writes.goalNumbers(gu, true);
    if (!values) return '进展或要紧无效';
    if (action === 'add') {
      if (values.progress !== 0) return '立志的进展从 0 开始';
      if (!gu.goalId) return '缺编号';
      if (!gu.longTerm) return '缺长志';
      if (list.some(function(g) { return g && String(g.id) === String(gu.goalId); })) return '编号重了';
      if (list.length >= 3) return '已有三个目标（至多三个）';
      list.push({ id: String(gu.goalId), type: gu.type || 'custom', longTerm: String(gu.longTerm), shortTerm: gu.shortTerm || '', progress: 0,
        priority: values.priority, context: gu.context || '', createdTurn: GM.turn, dynamic: true });
    } else if (action === 'update' || action === 'complete' || action === 'abandon') {
      var _gid = gu.goalId == null ? '' : String(gu.goalId);
      var hits = list.filter(function(g) { return g && String(g.id == null ? '' : g.id) === _gid && (gu.goalText == null || g.longTerm === gu.goalText); });
      if (hits.length !== 1) return hits.length ? '认出的目标不止一个' : '认不出是哪一个目标';
      var g = hits[0];
      if (!writes.goalNumbers(g)) return '原目标进展或要紧无效';
      if (action === 'update') {
        if (gu.shortTerm != null) g.shortTerm = String(gu.shortTerm);
        if (gu.progress != null) g.progress = values.progress;
        if (gu.priority != null) g.priority = values.priority;
        if (gu.context != null) g.context = String(gu.context);
      } else {
        list.splice(list.indexOf(g), 1);
        addEB('目标', ch.name + (action === 'complete' ? '达成：' : '放弃：') + g.longTerm);
      }
    } else return '不认得的 action';
    ch.personalGoals = list;
    ch.personalGoal = list.length > 0 ? list[0].longTerm : '';
    return true;
  }
  // 回合回写的亲疏落法原样抽出。旧路径的别名、relType 以及数值处理保持原样；裁判只调整 AffinityMap 实际的双人值。
  function _tmLandAffinityChange(ac, how) {
    if (how && how.referee) {
      var writes = global.TM && global.TM.Referee && global.TM.Referee.Writes;
      if (!writes || !ac || typeof ac.reason !== 'string' || !ac.reason.trim() || typeof ac.delta !== 'number' || ![2,5,10,18].includes(Math.abs(ac.delta))) return '亲疏写口、缘由或轻重不对';
      if (ac.relType !== undefined) return '只落双人亲疏，不追加关系类型';
      var a = _tmRefereeChar(ac.aId, ac.a), b = _tmRefereeChar(ac.bId, ac.b);
      var was = writes.affinityPair(a,b);
      if (was.error) return was.error;
      if (was.value !== ac.expected || was.present !== ac.expectedPresent) return '亲疏现值已变，须先重看';
      var next = clamp(was.value + ac.delta,-100,100);
      if (next === was.value) return '亲疏已到限值';
      AffinityMap.add(a.name,b.name,ac.delta,ac.reason);
      var now = writes.affinityPair(a,b);
      return !now.error && now.present && now.value === next ? true : '亲疏账没落成预期实值';
    }
    if (!ac.a || !ac.b || !ac.delta) return;
    var _rawA = ac.a, _rawB = ac.b;
    if (typeof canonicalizeCharName === 'function') {
      try {
        ac.a = canonicalizeCharName(ac.a) || ac.a;
        ac.b = canonicalizeCharName(ac.b) || ac.b;
      } catch (_) {}
    }
    if (ac.a !== _rawA && !ac.raw_a) ac.raw_a = _rawA;
    if (ac.b !== _rawB && !ac.raw_b) ac.raw_b = _rawB;
    if (ac.a === ac.b) return;
    var delta = clamp(parseInt(ac.delta) || 0, -30, 30);
    if (delta !== 0 && typeof AffinityMap !== 'undefined') {
      AffinityMap.add(ac.a, ac.b, delta, ac.reason || 'AI\u63A8\u6F14');
    }
    // 4.2: 存储结构化关系类型
    if (ac.relType) {
      var ch_a = findCharByName(ac.a);
      if (ch_a) {
        if (!ch_a._relationships) ch_a._relationships = {};
        if (!ch_a._relationships[ac.b]) ch_a._relationships[ac.b] = [];
        var existingRel = ch_a._relationships[ac.b].find(function(r){return r.type===ac.relType;});
        if (existingRel) { existingRel.strength = Math.max(-100, Math.min(100, (existingRel.strength||0) + (ac.delta||0))); }
        else { ch_a._relationships[ac.b].push({type: ac.relType, strength: ac.delta||0, since: GM.turn}); }
        // 双向
        var ch_b = findCharByName(ac.b);
        if (ch_b) {
          if (!ch_b._relationships) ch_b._relationships = {};
          if (!ch_b._relationships[ac.a]) ch_b._relationships[ac.a] = [];
          var existingRel2 = ch_b._relationships[ac.a].find(function(r){return r.type===ac.relType;});
          if (existingRel2) { existingRel2.strength = Math.max(-100, Math.min(100, (existingRel2.strength||0) + (ac.delta||0))); }
          else { ch_b._relationships[ac.a].push({type: ac.relType, strength: ac.delta||0, since: GM.turn}); }
        }
      }
    }
  }
  ns.landAffinityChange = _tmLandAffinityChange;
  // 原回写仍发党争消息、可另带影响力；单笔只写议程不发邸报。
  // 旧整批先按编号或题名找；单笔严核原号与现状后只借这一段，不能触发整册出期或发旁报。
  function _tmLandCourtFeedback(_cr,fb,silent) {
    var _st = fb.status;
    if (_st === 'resolved' || _st === 'completed' || _st === 'done') {
      _cr.status = 'resolved'; _cr.resolvedTurn = GM.turn;
      if (fb.note) _cr.followupNote = String(fb.note).slice(0, 80);
      if (!silent && typeof addEB === 'function') addEB('朝议·落实', String(_cr.topic || '').slice(0, 30) + '·' + String(fb.note || _cr.decision || '').slice(0, 40));
    } else if (_st === 'stalled' || _st === 'obstructed' || _st === 'blocked') {
      _cr.status = 'stalled'; _cr.lastUpdateTurn = GM.turn;
      if (fb.note) _cr.followupNote = String(fb.note).slice(0, 80);
      if (!silent && typeof addEB === 'function') addEB('朝议·梗阻', String(_cr.topic || '').slice(0, 30) + '·' + String(fb.note || '').slice(0, 40));
    }
  }
  ns.landCourtFeedback = _tmLandCourtFeedback;
  // 两条管线共用原国策移除动作；消息、记忆、事件仍由旧批负责。
  function _tmLandPolicyRemoval(g,name,expected) {
    var i=g.customPolicies.findIndex(function(cp){return cp.name===name||cp.id===name;});
    if (i<0||expected&&g.customPolicies[i]!==expected) return false;
    g.customPolicies.splice(i,1);
    return true;
  }
  ns.landPolicyRemoval = _tmLandPolicyRemoval;
  // 每科取士名额。沿用绝对值优先、旧增减与原上下限；单笔落账期间不发报。
  function _tmLandExamPlaces(p1, silent) {
    if (p1.keju_quota_change && typeof p1.keju_quota_change === 'object' && typeof P !== 'undefined' && P && P.keju) {
      var _kq = p1.keju_quota_change, _kcur = Number(P.keju.quotaPerExam) || 0;
      var _knv = (_kq.value != null) ? Number(_kq.value) : (_kcur + (Number(_kq.delta) || 0));
      if (isFinite(_knv)) {
        _knv = Math.max(50, Math.min(1500, Math.round(_knv)));
        if (_knv !== _kcur) {
          // 制度册只由原写主落一次；裁判单笔的防重回合与数值同时入册。
          var quotaChange = {quotaPerExam: _knv};
          if (silent) quotaChange._lastQuotaRuling = GM.turn;
          Object.assign(P.keju, quotaChange);
          if (!silent && typeof addEB === 'function') addEB('科举', '诏调科举名额 ' + _kcur + '→' + _knv + (_kq.reason ? '·' + _kq.reason : '') + (_knv < _kcur ? '（取士益严·恐激士林怨望）' : '（广开取士·然稀清流增优免）'));
        }
      }
    }
  }
  ns.landExamPlaces = _tmLandExamPlaces;
  function _tmLandEraDelta(p1) {
    if (p1.era_state_delta && GM.eraState) {
      ['socialStability','economicProsperity','centralControl','militaryProfessionalism','culturalVibrancy','bureaucracyStrength'].forEach(function(key) {
        var dk = key + '_delta';
        if (p1.era_state_delta[dk]) {
          var d = parseFloat(p1.era_state_delta[dk]) || 0;
          d = Math.max(-0.1, Math.min(0.1, d)); // 每回合最大±10%
          var oldV = GM.eraState[key] || 0.5;
          GM.eraState[key] = Math.max(0, Math.min(1, oldV + d));
        }
      });
      // 朝代阶段可由AI直接调整
      if (p1.era_state_delta.dynastyPhase) GM.eraState.dynastyPhase = p1.era_state_delta.dynastyPhase;
    }
  }
  ns.landEraDelta = _tmLandEraDelta;
  function _tmLandGlobalDelta(p1) {
    if (p1.global_state_delta) {
      var gsd = p1.global_state_delta;
      if (gsd.taxPressure_delta) GM.taxPressure = clamp((GM.taxPressure||50) + clamp(parseInt(gsd.taxPressure_delta)||0, -15, 15), 0, 100);
    }
  }
  ns.landGlobalDelta = _tmLandGlobalDelta;

  // 更新既有要务的字段段。旧批保留原归一与连边；单笔只带旧文和一段未核续析。
  function _tmLandIssueUpdate(_ui,iu,_updatedMeta,supplement) {
    // 专写把续析放到原文旁边。普通更新没有第四参，不能新建或重置已用的续析槽。
    if (supplement) _ui._refereeAnalysis = supplement;
    if (iu.description) _ui.description = iu.description;
    if (iu.title) _ui.title = iu.title;
    if (iu.category) _ui.category = iu.category;
    _ui.sourceType = _updatedMeta.sourceType;
    _ui.authorityLevel = _updatedMeta.authorityLevel;
    _ui.confidence = _updatedMeta.confidence;
    if (Array.isArray(iu.evidenceRefs) || Array.isArray(iu.basisRefs) || !_ui.evidenceRefs || !_ui.evidenceRefs.length) _ui.evidenceRefs = _updatedMeta.evidenceRefs;
    _ui.basisRefs = _updatedMeta.basisRefs;
    if (iu.factStatus || !_ui.factStatus || _updatedMeta.factStatus === 'advisory_unverified') _ui.factStatus = _updatedMeta.factStatus;
  }
  ns.landIssueUpdate = _tmLandIssueUpdate;

  // 普通推演仍逐行清理十五轮旧账并发报；专写口只共享追加与本阶层的原阈值算法。
  function _tmEnsurePrecursorBook(GM) {
    if (!Array.isArray(GM._revoltPrecursors)) GM._revoltPrecursors = [];
  }
  function _tmAppendPrecursor(GM,pc) {
    GM._revoltPrecursors.push({
      turn: GM.turn, class: pc.class, region: pc.region || '',
      indicator: pc.indicator, severity: pc.severity || 'mild',
      detail: pc.detail || '', couldLeadTo: pc.couldLeadTo || ''
    });
  }
  function _tmApplyPrecursorLevel(_cObj,pc) {
    if (_cObj) {
      if (!_cObj.unrestLevels) _cObj.unrestLevels = { grievance: 60, petition: 70, strike: 80, revolt: 90 };
      var _drop = pc.severity === 'critical' ? 10 : pc.severity === 'severe' ? 5 : 2;
      _cObj.unrestLevels.grievance = Math.max(0, (_cObj.unrestLevels.grievance||60) - _drop);
      if (pc.severity !== 'mild') _cObj.unrestLevels.petition = Math.max(0, (_cObj.unrestLevels.petition||70) - _drop * 0.7);
      if (pc.severity === 'critical') _cObj.unrestLevels.revolt = Math.max(0, (_cObj.unrestLevels.revolt||90) - _drop * 0.5);
    }
  }
  ns.appendPrecursor = function(GM,pc) {
    // 专写仍由本写主建缺册；旧册若有而不明，绝不借旧批清空。
    if (GM._revoltPrecursors===undefined) _tmEnsurePrecursorBook(GM);
    _tmAppendPrecursor(GM,pc);
  };
  ns.applyPrecursorLevel = _tmApplyPrecursorLevel;

  // 只共享原有阶段追加。原有建档、改革、效果、完成核验与播报仍留在旧批。
  function _tmAppendEdictStage(entry,u) {
    var stageEntry = {
      turn: GM.turn,
      stage: u.stage || 'execution',
      progress: u.stageProgress || 0,
      executor: u.executor || '',
      executorEffectiveness: u.executorEffectiveness || 0.5,
      resistanceDescription: u.resistanceDescription || '',
      narrativeSnippet: u.narrativeSnippet || ''
    };
    entry.stages.push(stageEntry);
  }
  ns.appendEdictStage = _tmAppendEdictStage;

  function _tmLandPartyAgenda(sh,silent) {
    if (!sh || !sh.party) return;
    var pObj = GM.parties.find(function(p){return p.name === sh.party;});
    if (!pObj) return;
    var old = pObj.currentAgenda || sh.oldAgenda || '';
    pObj.currentAgenda = sh.newAgenda || pObj.currentAgenda;
    if (sh.influence_delta) pObj.influence = Math.max(0, Math.min(100, (pObj.influence||50) + parseFloat(sh.influence_delta)));
    if (!Array.isArray(pObj.agenda_history)) pObj.agenda_history = [];
    pObj.agenda_history.push({ turn: GM.turn, agenda: sh.newAgenda || '', outcome: sh.reason || '', prev: old });
    if (pObj.agenda_history.length > 20) pObj.agenda_history = pObj.agenda_history.slice(-20);
    if (!silent) addEB('\u515A\u4E89', sh.party + '\u8BAE\u7A0B\u8F6C\u5411\u300C' + (sh.newAgenda || '') + '\u300D' + (sh.reason ? '\uFF08' + sh.reason + '\uFF09' : ''));
    return true;
  }
  ns.landPartyAgenda = _tmLandPartyAgenda;
  // 党派盟敌仍按旧回写的双方近账和 16 笔上限。裁判单笔由外层另验双方，不代发邸报。
  function _tmLandPartyRelation(prc,silent) {
    if (!prc || !prc.party || !prc.target || !GM.partyState) return;
    var rel = String(prc.relation || '').toLowerCase();
    var relCn = (rel === 'ally' || rel === '\u76DF') ? '\u7ED3\u76DF' : (rel === 'rival' || rel === '\u654C') ? '\u4EA4\u6076' : '\u5F52\u5E73';
    function applyOne(selfName, otherName) {
      var ps = GM.partyState[selfName];
      if (!ps) return false;
      function arr(k) { if (!Array.isArray(ps[k])) ps[k] = []; return ps[k]; }
      function drop(k) { ps[k] = arr(k).filter(function(x) { return String(x) !== otherName; }); }
      if (relCn === '\u7ED3\u76DF') { drop('conflictWith'); if (arr('alliedWith').indexOf(otherName) < 0) ps.alliedWith.push(otherName); }
      else if (relCn === '\u4EA4\u6076') { drop('alliedWith'); if (arr('conflictWith').indexOf(otherName) < 0) ps.conflictWith.push(otherName); }
      else { drop('alliedWith'); drop('conflictWith'); }
      if (!Array.isArray(ps.historyLog)) ps.historyLog = [];
      ps.historyLog.push({ turn: GM.turn, field: 'relation', delta: 0, reason: relCn + '\u00B7' + otherName + (prc.reason ? '\u00B7' + String(prc.reason).slice(0, 40) : '') });
      if (ps.historyLog.length > 16) ps.historyLog = ps.historyLog.slice(-16);
      return true;
    }
    var ok1 = applyOne(String(prc.party), String(prc.target));
    var ok2 = applyOne(String(prc.target), String(prc.party));
    if (ok1 && !silent) addEB('\u515A\u6D3E', String(prc.party) + '\u4E0E' + String(prc.target) + relCn + (prc.reason ? '\uFF1A' + String(prc.reason).slice(0, 40) : ''));
    return ok1 && ok2;
  }
  ns.landPartyRelation = _tmLandPartyRelation;
  // 旧报逐条走原路；裁判只落已核过的单州驿路，复通与立账均不发消息。
  function _tmLandPostDisruption(rd,detail) {
    if (!rd.route && !rd.from) return;
    var route = rd.route || (rd.from + '-' + rd.to);
    if (!GM._routeDisruptions) GM._routeDisruptions = [];
    var existing = GM._routeDisruptions.find(function(d) { return d.route === route && !d.resolved; });
    if (rd.resolved) {
      if (existing) {
        existing.resolved = true;
        if (detail) { existing.resolvedTurn = GM.turn; existing.resolution = rd.reason; }
      }
      if (!detail) _dbg('[route_disruptions] 驿路恢复：' + route);
      return !!existing;
    }
    if (existing) return false;
    var row = { route:route, from:rd.from||'', to:rd.to||'', reason:rd.reason||'', resolved:false, turn:GM.turn };
    if (detail) Object.assign(row,detail);
    GM._routeDisruptions.push(row);
    if (!detail) {
      _dbg('[route_disruptions] 驿路阻断：' + route + '（' + (rd.reason||'') + '）');
      if (typeof addEB === 'function') addEB('传书', '⚠ 驿路阻断：' + route + (rd.reason ? '（' + rd.reason + '）' : ''));
    }
    return true;
  }
  ns.landPostDisruption = _tmLandPostDisruption;
  // 被俘之人放还（推演两分·推2b-3 人物八，从回写里原样抽出 captive_release 那段，同志 11-22「按你推荐来」甲）：过回合的回写照旧逐条调它；
  //   裁判的写口「人物」（俘还）经落账器在一次原子写里调它（设 _landCaptiveReleases，web/modules/ai-change-applier/reconcile.js）。
  //   落账只走 TM.CaptiveCourt.release（全游戏解除被俘的唯一写口：验在俘、执者对得上、赎金付得起；人即刻到去处）。落了回 true，没落回一句话。
  //   过回合照旧：缺名的不管；照名字认人；落不成的记写回落空（回写照旧不看回的话）。
  //   how.referee：裁判的写口那条路，另走 _tmLandCaptiveByReferee
  function _tmLandCaptiveRelease(cr, how) {
    how = how || {};
    if (how.referee) return _tmLandCaptiveByReferee(cr);
    if (!cr || !cr.name) return '缺名';
    var _CC = (typeof TM !== 'undefined' && TM.CaptiveCourt && typeof TM.CaptiveCourt.release === 'function') ? TM.CaptiveCourt : null;
    var _crR = _CC ? _CC.release(GM, cr) : { ok: false, why: 'captive court unavailable' };
    if (_crR && _crR.ok) return true;
    var why = String((_crR && _crR.why) || '');
    _tmRecordSemanticFailure('captive_release', String(cr.name), why);
    return why || '没落';
  }
  ns.landCaptiveRelease = _tmLandCaptiveRelease;
  // 裁判的写口那条路（how.referee）：照 characterId 认人（没编号的照全名、要只有一个叫这个的），认好的人交给放还那本（不再照名字找）。
  //   赎还只落被俘那人是玩家那一方的：赎金从玩家那一方的国库、内帑出（别的方出钱赎人归各方的账，规划稿推2b-3 人物八）；
  //   执者要认得出是哪一方、还在、不是玩家那一方（赎金入它的库）。被俘那人不是玩家那一方的要写去处（不写回的是玩家那一方的朝廷所在）。
  //   不给他记记忆（人物各自的记忆裁判不写，规划稿 3.19）、不记编年；落不成的不记写回落空（写口的账记）
  function _tmLandCaptiveByReferee(cr) {
    if (!cr || (!cr.name && cr.characterId == null)) return '缺人';
    var ch = _tmRefereeChar(cr.characterId, cr.name);
    if (!ch) return '认不出人';
    var _CC = (typeof TM !== 'undefined' && TM.CaptiveCourt && typeof TM.CaptiveCourt.release === 'function') ? TM.CaptiveCourt : null;
    if (!_CC) return '放还被俘之人那本没装';
    var side = (ch.factionId != null && ch.factionId !== '' ? _tmExactFaction(ch.factionId) : null) || (ch.faction ? _tmExactFaction(ch.faction) : null);
    var mine = _tmIsPlayerFaction(side, GM, P);
    if (cr.how === 'ransom') {
      if (!mine) return '被俘那人不是玩家那一方的，赎还不落';
      var cap = _tmExactFaction(String(ch._capturedBy || cr.by || '').trim());
      if (!cap || cap._dissolvedTurn != null || cap.destroyed === true || _tmIsPlayerFaction(cap, GM, P)) return '执者认不出是哪一方，赎金没处入账';
    }
    if (!mine && !String(cr.to || '').trim()) return '缺去处';
    var r = _CC.release(GM, { how: cr.how, by: cr.by, ransom: cr.ransom, from: cr.from, to: cr.to }, { ch: ch, memory: false });
    return r && r.ok ? true : String((r && r.why) || '没落');
  }
  // 物品（推演两分·推2b-3 人物九，从回写里原样抽出 item_changes 那段）：过回合的回写照旧逐条调它；裁判的写口「物品」（易手）经落账器
  //   在一次原子写里调它（设 _landItemChanges，web/modules/ai-change-applier/reconcile.js）。物品只有一本（GM.items）：持有者 owner 记的是字
  //   （人名、官署、「为金所掠」），acquired 是玩家已得；玩家已得变了的记一条大事记（获得、失去）。落了回 true，没落回一句话（回写照旧不看）。
  //   过回合照旧：照名字找物品；owner、acquired 写了哪样改哪样，两样各改各的（可以写成「玩家已得、持有者是皇太极」，旧毛病交人物旧账 D2）。
  //   how.referee：裁判的写口那条路，另走 _tmLandItemByReferee
  function _tmLandItemChange(ic, how) {
    how = how || {};
    if (how.referee) return _tmLandItemByReferee(ic);
    if (!ic || !ic.name) return '缺名';
    var item = GM.items ? GM.items.find(function(it) { return it.name === ic.name; }) : null;
    if (!item) return '认不出物品';
    var wasAcquired = item.acquired;
    if (ic.acquired !== undefined) item.acquired = !!ic.acquired;
    if (ic.owner !== undefined) item.owner = ic.owner;
    _tmItemNews(item, wasAcquired, ic.name, ic.reason);
    return true;
  }
  ns.landItemChange = _tmLandItemChange;
  // 玩家已得变了的记一条大事记：得了「获得」，没了「失去」（照回写那段的旧样子）
  function _tmItemNews(item, wasAcquired, name, reason) {
    if (item.acquired && !wasAcquired) {
      addEB('\u7269\u54C1', '\u83B7\u5F97' + name + (reason ? '\uFF1A' + reason : ''));
    } else if (!item.acquired && wasAcquired) {
      addEB('\u7269\u54C1', '\u5931\u53BB' + name + (reason ? '\uFF1A' + reason : ''));
    }
  }
  // 裁判的写口那条路（how.referee）：物品照 itemId 认（没编号的照全名，要只有一件叫这个的；认出的名字要对得上），不照名字模糊找。
  //   holder 是 char 的归人：照 characterId 认人（没编号的照全名、要只有一个叫这个的），持有者记他的名字；是 place 的落到处所，照写的字记。
  //   玩家已得跟着持有者改：以当前运行席主为准，其他持有者都不算玩家已得
  //   （两样说的是一件事，归一交人物旧账 D2）。玩家已得变了的照旧记大事记
  function _tmLandItemByReferee(ic) {
    if (!ic || (!ic.name && ic.itemId == null)) return '缺物品';
    var hits = ic.itemId != null && String(ic.itemId) !== ''
      ? (GM.items || []).filter(function(it) { return it && it.id != null && String(it.id) === String(ic.itemId); })
      : (GM.items || []).filter(function(it) { return it && it.name === ic.name; });
    var item = hits.length === 1 && hits[0].name === ic.name ? hits[0] : null;
    if (!item) return '认不出物品';
    var owner = String(ic.owner == null ? '' : ic.owner).trim();
    if (!owner) return '缺持有者';
    if (ic.holder !== 'char' && ic.holder !== 'place') return '持有者是人还是处所不明';
    var ch = ic.holder === 'char' ? _tmRefereeChar(ic.characterId, owner) : null;
    if (ic.holder === 'char' && !ch) return '认不出人';
    var wasAcquired = item.acquired;
    item.owner = owner;
    item.acquired = !!ch && _tmIsPlayerChar(ch);
    _tmItemNews(item, wasAcquired, item.name, ic.reason);
    return true;
  }
  // 自治叙事留在事件簿；条约只交给选定种类的原写主，未成不挡整回合。
  var _TM_FE_NOWAR = /(?:避免|免于|不敢|不愿|不欲|不肯|不再|无意|拒绝|拒不|反对|劝阻|谏阻|阻止|暂缓|推迟|尚未|并未|未曾|未敢|勿|欲|拟|图谋|谋划|密谋|筹划|请求|奏请|主张|力主|扬言|威胁)[^，。；,;！!？?]{0,6}(?:宣战|开战)/;
  function _tmRouteFactionEventWar(fe) {
    if (!fe) return;
    var events = global.TM.FactionWarEvents;
    var hasOutcome = Object.prototype.hasOwnProperty.call(fe, 'diplomaticOutcome');
    // 明确的条约结构优先于叙事。未决、矛盾或不认得的结构不能回退猜约/猜战。
    if (hasOutcome && fe.diplomaticOutcome !== null) {
      var confirmed = events.pactOutcome(fe);
      return confirmed ? events.pact(fe, confirmed, _tmWarsBetween) : 'pact not agreed';
    }
    // 含宣战字样但未成的，不能把来由中的“同盟、停战”再当成立约。
    var act = String(fe.action || '');
    if (/宣战|开战/.test(act)) {
      var canonical = events.declaringAction(fe);
      if (!/宣战|开战/.test(canonical) || _TM_FE_NOWAR.test(canonical)) return 'war not declared';
      return events.declare(fe, _tmCommitFactionWar, _tmPublishFactionWar);
    }
    // 旧推演结果兼容；显式 null 不是旧格式，不再从文本推断。
    var legacy = hasOutcome ? null : events.pactOutcome(fe);
    if (legacy) return events.pact(fe, legacy, _tmWarsBetween);
    // 遣使朝贡只记叙事；宗藩变更另走 vassal_changes。
    if (act.indexOf('朝贡') >= 0) return 'tribute requires vassal_changes';
  }
  ns.routeFactionEventWar = _tmRouteFactionEventWar;
  // 确定性到期任务的共同账头。旧模式用原先次序；试验先按同一事实立案，再把其余原待办交旧写主。
  ns.advancePoliticalLedger = function(strict) {
    var ledger = global.TM && global.TM.NPC && global.TM.NPC.ActionLedger;
    if (strict && (!ledger || !TM.PoliticalActions)) throw Error('原行动账或政治账未装载');
    if (ledger) {
      var advanced = ledger.advance(GM);
      if (strict && (!advanced || advanced.ok !== true)) throw Error(advanced && advanced.reason || '原行动账未能结转');
      ledger.flushDeferred();
    }
    if (global.TM && TM.PoliticalActions) {
      var migrated = TM.PoliticalActions.migrate(GM);
      if (!migrated.ok) throw Error(migrated.reason || 'political-migration-failed');
    }
  };
  ns.settlePoliticalLedger = function(intake) {
    if (global.TM && TM.PoliticalActions) {
      if (intake) TM.PoliticalActions.flushUnreviewed(intake);
      else TM.PoliticalActions.flush();
      if (TM.FactionDiplomacy) TM.FactionDiplomacy.advance();
    }
  };
  ns.writeBack = async function(ctx) {
    ensureGroups(ctx);
    var checkMain = TM.Endturn.Validity && TM.Endturn.Validity.assertMainOwner;
    if (checkMain) checkMain(ctx);
    var _applyStart = Date.now();
    var p1 = ctx.results.sc1 || null;
    var submittedBattle = p1 && p1.battleResult; // 即使预检剔掉战果，也不从同批改军偷扣。
    ns.advancePoliticalLedger();
    ns.settlePoliticalLedger();
    if (global.TM && TM.AIResultContract) { TM.AIResultContract.normalizeOutput(p1); TM.AIResultContract.normalizeRecord(ctx.record); }
    var sc = ctx.prompt.sc;
    var shizhengji = ctx.record.shizhengji || "";
    var zhengwen = ctx.record.zhengwen || "";
    var playerStatus = ctx.record.playerStatus || "";
    var playerInner = ctx.record.playerInner || "";
    var turnSummary = ctx.record.turnSummary || "";
    var shiluText = ctx.record.shiluText || "";
    var szjTitle = ctx.record.szjTitle || "";
    var szjSummary = ctx.record.szjSummary || "";
    var personnelChanges = Array.isArray(ctx.record.personnelChanges) ? ctx.record.personnelChanges : [];
    var hourenXishuo = ctx.record.hourenXishuo || "";
    var _applied = ctx.apply.applied;

      // §4 sc1 写回（applyAITurnChanges + 各字段族 GM 落地·~4000 行）
      // ═══════════════════════════════════════════════════════════
      if(p1){
        if (TM.EdictEffects) TM.EdictEffects.begin(GM, P, ctx, p1);
        if (!TM.BuildingOrders && ctx.input.buildingOrders && ctx.input.buildingOrders.ids.length) throw new Error('营造案写回模块未加载，未执行旧版兼容写法');
        if (TM.BuildingOrders) TM.BuildingOrders.protectOutput(GM, P, ctx.input.buildingOrders, p1);
        var buildingTransaction = TM.BuildingOrders && TM.BuildingOrders.begin(GM, P, ctx.input.buildingOrders);
        try {
          if (TM.BuildingOrders) ctx.apply.buildingReceipts = TM.BuildingOrders.apply(GM, P, ctx.input.buildingOrders, p1, false);
          var _officePlan = typeof _offPlayerAppointmentPlan === 'function' && _offPlayerAppointmentPlan(GM);
          await ns.stages._applyCore_reconcile(ctx, _officePlan);
          if (checkMain) checkMain(ctx);
          p1 = ctx.results.sc1 || p1; // Use the detached, revalidated repair for every remaining consumer.
          if (buildingTransaction) buildingTransaction.commit();
        } catch (buildingApplyError) {
          if (checkMain) checkMain(ctx);
          if (buildingTransaction) buildingTransaction.rollback();
          throw buildingApplyError;
        }

        // v5·人物生成 B · 取消每回合 API 调用·改为玩家手动点击 pending 名时按需生成
        // scanMentionedCharacters 只允许登记 pending，不允许在回合推演中自动调用 AI 生成人物
        // pending 名仍由 char-link 的 onclick 触发 _tmClickPendingChar → crystallizePendingCharacter

        shizhengji = _tmFirstText(p1.shizhengji, p1.shizheng, p1.szj, p1.zhengwen, p1.shilu_text);
        turnSummary = _tmFirstText(p1.turn_summary, p1.summary);
        playerStatus = _tmFirstText(p1.player_status, p1.playerStatus); // 兼容旧字段
        playerInner = _tmFirstText(p1.player_inner, p1.playerInner);   // 兼容旧字段
        // 新增字段
        shiluText = _tmFirstText(p1.shilu_text, p1.shilu, p1.record);
        szjTitle = _tmFirstText(p1.szj_title, p1.shizhengji_title, p1.title);
        szjSummary = _tmFirstText(p1.szj_summary, p1.shizhengji_summary, p1.summary);
        if (!zhengwen) zhengwen = _tmFirstText(p1.zhengwen, p1.houren_xishuo, p1.hourenXishuo, p1.houren);
        personnelChanges = Array.isArray(p1.personnel_changes) ? p1.personnel_changes : [];
        try {
          if (global.TM && global.TM.FactionAiMainloopBridge && typeof global.TM.FactionAiMainloopBridge.applyTurnOutcomes === 'function') {
            var _faiBridge = global.TM.FactionAiMainloopBridge.applyTurnOutcomes(GM, p1, { source: 'sc1-writeback' });
            if (_faiBridge && _faiBridge.shizhengjiAppend) {
              shizhengji = _tmAppendUniqueText(shizhengji, _faiBridge.shizhengjiAppend);
              p1.shizhengji = shizhengji;
            }
            if (_faiBridge && _faiBridge.hourenAppend) {
              hourenXishuo = _tmAppendUniqueText(hourenXishuo, _faiBridge.hourenAppend);
              p1.houren_xishuo = _tmAppendUniqueText(p1.houren_xishuo || p1.hourenXishuo || '', _faiBridge.hourenAppend);
              p1.hourenXishuo = p1.houren_xishuo;
            }
          }
        } catch(_faiBridgeE) { try { console.warn('[faction-ai-mainloop] apply failed', _faiBridgeE); } catch(_) {} }
        // 将主角内省记入角色记忆（兼容旧逻辑）
        if (playerInner && typeof NpcMemorySystem !== 'undefined') {
          var _innerChar = (GM.chars || []).find(_tmIsPlayerChar);
          if (_innerChar) {
            var _innerEmo = /痛|苦|忧|恨|怒|惧|恐|悲|泪/.test(playerInner) ? '忧' : /喜|乐|慰|畅|笑/.test(playerInner) ? '喜' : '平';
            _tmRememberResolvedChar(_innerChar, playerInner, _innerEmo, 6);
          }
        }
        if (TM.EdictEffects) TM.EdictEffects.applyAuxiliary(GM, ctx);
        if(!TM.EdictEffects && p1.resource_changes){
          Object.entries(p1.resource_changes).forEach(function(e){
            var d=parseFloat(e[1]);if(isNaN(d))return;
            if(GM.vars[e[0]]){
              GM.vars[e[0]].value=clamp(GM.vars[e[0]].value+d,GM.vars[e[0]].min,GM.vars[e[0]].max);
            } else {
              // AI动态创建新变量（如改革进度、特殊资源等）
              GM.vars[e[0]]={value:clamp(d,0,9999),min:0,max:9999,unit:''};
              _dbg('[resource_changes] \u52A8\u6001\u521B\u5EFA\u53D8\u91CF: ' + e[0] + ' = ' + d);
            }
          });
          // 公式约束校验+联动执行
          _enforceFormulas(p1.resource_changes);
        }
        if(p1.relation_changes)Object.entries(p1.relation_changes).forEach(function(e){var d=parseFloat(e[1]);if(isNaN(d))return;if(GM.rels[e[0]])GM.rels[e[0]].value=clamp(GM.rels[e[0]].value+d,-100,100);});
        if(p1.event&&p1.event.title){
          // 事件白名单校验
          var _evtCheck = (typeof EventConstraintSystem!=='undefined') ? EventConstraintSystem.validate(p1.event) : {allowed:true};
          if (_evtCheck.allowed) {
            addEB(p1.event.type||"\u4E8B\u4EF6",p1.event.title + (_evtCheck.downgraded ? '（纯叙事）' : ''));
            if (!_evtCheck.downgraded && typeof EventConstraintSystem!=='undefined') EventConstraintSystem.recordTriggered(p1.event.type);
          } else {
            _dbg('[EventConstraint] 事件被拒绝:', p1.event.type, _evtCheck.reason);
          }
        }

        // 地图变化在本响应的新势力登记后统一应用，见下方 map_changes。
        // 处理 NPC 自主行为（AI 报告的 NPC 独立行动）
        if (p1.npc_actions && Array.isArray(p1.npc_actions)) {
          p1.npc_actions.forEach(function(act) {
            if (!act || !act.action) return;
            var _actionLedger = global.TM && global.TM.NPC && global.TM.NPC.ActionLedger;
            if (_actionLedger && _actionLedger.owns(act.behaviorType || act.type)) {
              _actionLedger.ingest(act, 'main_ai:npc_actions');
              return;
            }
            var _directHarm = act.behaviorType === 'slander' || act.behaviorType === 'frame_up' || act.behaviorType === 'expose_secret';
            var _harmActor, _harmTarget, _harmUniquePair;
            if (_directHarm) {
              _harmActor = _tmResolveNpcPerson(act.actorId, act.characterId, act.name);
              _harmTarget = _tmResolveNpcPerson(act.targetId, null, act.target);
              if (!_harmActor || !_harmTarget || _tmIsPlayerChar(_harmActor)) {
                act._hallucinated = true; // Exclude rejected acts from downstream inference and reports, too.
                return;
              }
              act.name = _harmActor.name;
              act.target = _harmTarget.name;
              _harmUniquePair = _tmNpcAffinityNameSafe(_harmActor) && _tmNpcAffinityNameSafe(_harmTarget);
            } else {
              var _officeIdentity = global.TM && global.TM.OfficeHolderState;
              if (_officeIdentity && (act.characterId != null || act.actorId != null)) {
                var _stableActor = _officeIdentity.identity(GM, act.characterId != null ? act.characterId : act.actorId, '').char;
                if (!_stableActor) return;
                act.name = _stableActor.name;
              }
              if (!act.name) return;
              // 2.3: 模糊匹配名称（防止AI用字/号/略称导致匹配失败）
              var _ff = typeof _fuzzyFindChar === 'function' ? _fuzzyFindChar : null;
              if (_ff && act.name && !findCharByName(act.name)) {
                var _fm = _ff(act.name);
                if (_fm) act.name = _fm.name;
              }
              if (_ff && act.target && !findCharByName(act.target)) {
                var _ft = _ff(act.target);
                if (_ft) act.target = _ft.name;
              }
            }
            if (!_tmNpcLedgerPreflight({ source: 'main_ai:npc_actions', kind: 'npc_action', actor: act.name, characterId: _harmActor ? _harmActor.id : (act.characterId != null ? act.characterId : act.actorId), behaviorType: act.behaviorType || act.type || 'unknown', type: act.type || act.behaviorType || 'unknown', target: act.target || '', targetId: _harmTarget ? _harmTarget.id : act.targetId, action: act.action || '' }, 'AI NPC行动已阻止')) return;

            // 官制活化 ④B·npc_action → 履职反哺（开 officeDutyStateEnabled·官的本回合行止定性回调其履职度·与才五常基线漂移叠加·关则零回归）
            try {
              if (typeof officeFlagOn === 'function' && officeFlagOn('officeDutyStateEnabled') && typeof applyNpcActionToDuty === 'function') {
                var _dutyBack = applyNpcActionToDuty(GM, act);
                if (_dutyBack && typeof addEB === 'function') addEB('官制', '履职随行·' + _dutyBack.dept + _dutyBack.pos + '(' + _dutyBack.holder + ')因本回合行止·履职' + (_dutyBack.delta > 0 ? '+' : '') + _dutyBack.delta + '→' + _dutyBack.fulfillment);
              }
            } catch (_dutyBackE) {}

            // 尝试机械执行（让 AI 的决策产生真实游戏效果）
            var mechanicallyExecuted = false;

            if (act.behaviorType === 'appoint' && act.target) {
              // NPC 任命：尝试通过 PostTransfer 执行
              if (typeof PostTransfer !== 'undefined' && GM.postSystem && GM.postSystem.posts) {
                var targetPost = null;
                GM.postSystem.posts.forEach(function(p) {
                  if (p.name && act.action.indexOf(p.name) >= 0 && (!p.holder || p.status === 'vacant')) targetPost = p;
                });
                if (targetPost) {
                  PostTransfer.seat(targetPost.id, act.target, act.name);
                  if (typeof recordCharacterArc === 'function') recordCharacterArc(act.target, 'appointment', '被' + act.name + '任命为' + targetPost.name);
                  if (typeof CorruptionEngine !== 'undefined' && CorruptionEngine.markAsRecentAppointment) {
                    var _tc = (GM.chars || []).find(function(c){ return c.name === act.target; });
                    if (_tc) CorruptionEngine.markAsRecentAppointment(_tc);
                  }
                  if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.target, act.name, 8, '被提拔');
                  mechanicallyExecuted = true;
                }
              }
            } else if (act.behaviorType === 'dismiss' && act.target) {
              // NPC 罢免
              if (typeof PostTransfer !== 'undefined') {
                PostTransfer.cascadeVacate(act.target);
                if (typeof recordCharacterArc === 'function') recordCharacterArc(act.target, 'dismissal', '被' + act.name + '罢免');
                if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.target, act.name, -12, '被罢免');
                mechanicallyExecuted = true;
              }
            } else if (act.behaviorType === 'declare_war' && act.target) {
              // NPC 宣战：更新亲疏
              if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.name, act.target, -30, '宣战');
              if (typeof WarWeightSystem !== 'undefined') WarWeightSystem.addTruce(act.name, act.target);
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'reward' && act.target) {
              // NPC 赏赐
              var targetChar = findCharByName(act.target);
              if (targetChar) {
                if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(targetChar, 5, (act.name || 'NPC') + '\u8D4F\u8D50', { source:'npc-action-reward' });
                else targetChar.loyalty = Math.min(100, ((typeof targetChar.loyalty === 'number' && isFinite(targetChar.loyalty)) ? targetChar.loyalty : 50) + 5);
              }
              if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.target, act.name, 10, '受赏');
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'punish' && act.target) {
              // NPC 惩罚
              var pChar = findCharByName(act.target);
              if (pChar) {
                if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(pChar, -8, (act.name || 'NPC') + '\u60E9\u7F5A', { source:'npc-action-punish' });
                else pChar.loyalty = Math.max(0, ((typeof pChar.loyalty === 'number' && isFinite(pChar.loyalty)) ? pChar.loyalty : 50) - 8);
              }
              if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.target, act.name, -15, '受罚');
              if (typeof StressSystem !== 'undefined' && pChar) StressSystem.checkStress(pChar, '受罚');
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'request_loyalty' && act.target) {
              // NPC 拉拢/试探忠诚
              var rlChar = findCharByName(act.target);
              if (rlChar) {
                if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.target, act.name, 3, '被拉拢');
                if (typeof NpcMemorySystem !== 'undefined') {
                  NpcMemorySystem.remember(act.target, act.name + '暗中拉拢示好', '平', 6, act.name);  // ★5→6 被拉拢方知情记忆过推演门槛
                  NpcMemorySystem.remember(act.name, '试探' + act.target + '的立场', '平', 4, act.target);
                }
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'reform') {
              // NPC 推行改革
              if (typeof AutoReboundSystem !== 'undefined' && AutoReboundSystem.checkReforms) {
                var reformChanges = {};
                reformChanges[act.intent || '改革'] = 5;
                AutoReboundSystem.checkReforms(reformChanges);
              }
              if (typeof NpcMemorySystem !== 'undefined') {
                NpcMemorySystem.remember(act.name, '推行改革：' + (act.intent || act.action), '平', 6);
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'betray') {
              // NPC 背叛
              var bCh = findCharByName(act.name);
              if (bCh) {
                if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(bCh, -25, '\u80CC\u53DB\uFF1A' + (act.action || act.intent || ''), { source:'npc-action-betray' });
                else bCh.loyalty = Math.max(0, ((typeof bCh.loyalty === 'number' && isFinite(bCh.loyalty)) ? bCh.loyalty : 50) - 25);
                bCh.stance = '投机';
              }
              if (typeof AffinityMap !== 'undefined' && act.target) AffinityMap.add(act.name, act.target, -25, '背叛');
              if (typeof NpcMemorySystem !== 'undefined') NpcMemorySystem.remember(act.name, '背叛：' + act.action, '忧', 9, act.target||'');
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'conspire') {
              // NPC 密谋串联
              if (typeof AffinityMap !== 'undefined' && act.target) AffinityMap.add(act.name, act.target, 8, '密谋同盟');
              if (typeof NpcMemorySystem !== 'undefined') {
                NpcMemorySystem.remember(act.name, '暗中串联' + (act.target||''), '平', 6, act.target||'');
                if (act.target) NpcMemorySystem.remember(act.target, act.name + '来联络密事', '平', 6, act.name);  // ★5→6 被联络方知情记忆过推演门槛
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'petition' || act.behaviorType === 'investigate') {
              // NPC 上疏/弹劾调查
              if (act.target) {
                var _tgt = findCharByName(act.target);
                if (_tgt) { _tgt.stress = Math.min(100, (_tgt.stress||0) + 8); }
                if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.name, act.target, -8, act.behaviorType === 'investigate' ? '弹劾' : '进谏批评');
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'obstruct') {
              // NPC 阻挠政令（仅事件，不修改顶栏数值）
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'slander') {
              // NPC 造谣中伤
              if (act.target) {
                var _slCh = _harmTarget;
                if (_slCh) {
                  if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(_slCh, -5, (act.name || 'NPC') + '\u9020\u8C23\u4E2D\u4F24', { source:'npc-action-slander' });
                  else _slCh.loyalty = Math.max(0, ((typeof _slCh.loyalty === 'number' && isFinite(_slCh.loyalty)) ? _slCh.loyalty : 50) - 5);
                  _slCh.stress = Math.min(100, (_slCh.stress||0) + 10);
                }
                if (typeof AffinityMap !== 'undefined' && _harmUniquePair) AffinityMap.add(act.target, act.name, -12, '被中伤');
                if (typeof FaceSystem !== 'undefined' && typeof FaceSystem.changeFace === 'function' && _slCh) FaceSystem.changeFace(_slCh, -10, act.name + '造谣');
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'reconcile' || act.behaviorType === 'mentor') {
              // NPC 和解/提携
              if (act.target) {
                if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.name, act.target, act.behaviorType === 'mentor' ? 12 : 8, act.behaviorType === 'mentor' ? '师徒提携' : '冰释前嫌');
                var _rcCh = findCharByName(act.target);
                if (_rcCh) {
                  if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(_rcCh, 3, act.behaviorType === 'mentor' ? '\u5E08\u5F92\u63D0\u643A' : '\u51B0\u91CA\u524D\u5ACC', { source:'npc-action-reconcile-mentor' });
                  else _rcCh.loyalty = Math.min(100, ((typeof _rcCh.loyalty === 'number' && isFinite(_rcCh.loyalty)) ? _rcCh.loyalty : 50) + 3);
                }
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'train_troops' || act.behaviorType === 'fortify' || act.behaviorType === 'patrol') {
              // 军事行为——提升相关军队士气/训练
              var _armyMatch = (GM.armies||[]).find(function(a){return !a.destroyed && (a.commander === act.name || (act.target && a.name === act.target));});
              if (_armyMatch) {
                if (act.behaviorType === 'train_troops') _armyMatch.training = Math.min(100, (_armyMatch.training||50) + 5);
                else if (act.behaviorType === 'patrol') _armyMatch.morale = Math.min(100, (_armyMatch.morale||50) + 3);
                else if (act.behaviorType === 'fortify') { _armyMatch.morale = Math.min(100, (_armyMatch.morale||50) + 2); _armyMatch.fortification = Math.min(100, (Number(_armyMatch.fortification) || 0) + 5); }
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'flee' || act.behaviorType === 'retire' || act.behaviorType === 'travel') {
              // NPC 出逃/告老/游历——移动位置
              if (act.new_location) {
                var _flCh = findCharByName(act.name);
                if (_flCh) { if (typeof _tmMoveCharToward === 'function') _tmMoveCharToward(_flCh, act.new_location, act.description || act.behaviorType || ''); else { _flCh.location = act.new_location; if (window.TMMapLocations) window.TMMapLocations.sync(_flCh, 'character', undefined, act.new_location); } _flCh._locationExplicit = false; }
              }
              if (act.behaviorType === 'flee') {
                var _flCh2 = findCharByName(act.name);
                if (_flCh2) {
                  if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(_flCh2, -20, '\u51FA\u9003\u907F\u7978', { source:'npc-action-flee' });
                  else _flCh2.loyalty = Math.max(0, ((typeof _flCh2.loyalty === 'number' && isFinite(_flCh2.loyalty)) ? _flCh2.loyalty : 50) - 20);
                }
              }
              if (act.behaviorType === 'retire') {
                // 告老还乡——从官制中移除（新老模型同步）
                if (GM.officeTree) (function _rmHolder(nodes) {
                  nodes.forEach(function(n) {
                    if (n.positions) n.positions.forEach(function(p) {
                      if (p.holder === act.name || (Array.isArray(p.actualHolders) && p.actualHolders.some(function(h){return h && h.name===act.name;}))) {
                        if (typeof _offDismissPerson === 'function') _offDismissPerson(p, act.name);
                        else p.holder = '';
                      }
                    });
                    if (Array.isArray(n.subs)) _rmHolder(n.subs);
                  });
                })(GM.officeTree);
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'develop' || act.behaviorType === 'donate') {
              // 地方发展/赈灾
              if (act.target && GM.provinceStats && GM.provinceStats[act.target]) {
                var ps = GM.provinceStats[act.target];
                if (act.behaviorType === 'develop') ps.prosperity = Math.min(100, (ps.prosperity||50) + 5);
                if (act.behaviorType === 'donate') ps.unrest = Math.max(0, (ps.unrest||0) - 5);
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'hoard' || act.behaviorType === 'smuggle') {
              // 囤积/走私——损害经济
              if (GM.taxPressure !== undefined) GM.taxPressure = Math.min(100, GM.taxPressure + 2);
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'suppress') {
              // 镇压——仅事件，不修改顶栏数值
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'gift_present' || act.behaviorType === 'invite_banquet' || act.behaviorType === 'private_visit' || act.behaviorType === 'correspond_secret' || act.behaviorType === 'share_intelligence' || act.behaviorType === 'duel_poetry' || act.behaviorType === 'mourn_together' || act.behaviorType === 'mourn' || act.behaviorType === 'master_disciple' || act.behaviorType === 'guarantee' || act.behaviorType === 'obey') {
              // 社交结好——馈赠/宴请/私访/密信/通风报信/唱和/共哀/师徒/担保/听命:增进亲疏(软纽带·不碰编制/兵额)
              if (act.target && typeof AffinityMap !== 'undefined') {
                var _bondTbl = { master_disciple: 12, guarantee: 8, gift_present: 6, invite_banquet: 6, private_visit: 6, correspond_secret: 6, share_intelligence: 6, duel_poetry: 5, mourn_together: 5, mourn: 5, obey: 5 };
                var _bd = _bondTbl[act.behaviorType] || 5;
                // ★2026-07-04 AffinityMap 是对称无向图(key 按名排序)·此前调两次(A→B _bd + B→A 0.6×)落同一条边叠成 1.6×·系"以为有向"之误。单次即双向。
                AffinityMap.add(act.name, act.target, _bd, _npcBehaviorVerbCN(act.behaviorType));
                if (act.behaviorType === 'master_disciple' || act.behaviorType === 'guarantee' || act.behaviorType === 'obey') {
                  var _bondCh = findCharByName(act.behaviorType === 'obey' ? act.name : act.target);
                  if (_bondCh && typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(_bondCh, act.behaviorType === 'master_disciple' ? 3 : 2, _npcBehaviorVerbCN(act.behaviorType), { source: 'npc-action-bond' });
                }
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'frame_up' || act.behaviorType === 'expose_secret') {
              // 构陷/揭发——重于中伤:损忠诚/加压力/掉面子/亲疏崩
              if (act.target) {
                var _fuCh = _harmTarget;
                if (_fuCh) {
                  if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(_fuCh, -6, (act.name || 'NPC') + _npcBehaviorVerbCN(act.behaviorType), { source: 'npc-action-frameup' });
                  _fuCh.stress = Math.min(100, (_fuCh.stress || 0) + 12);
                  if (typeof FaceSystem !== 'undefined' && typeof FaceSystem.changeFace === 'function') FaceSystem.changeFace(_fuCh, -12, act.name + _npcBehaviorVerbCN(act.behaviorType));
                }
                if (typeof AffinityMap !== 'undefined' && _harmUniquePair) AffinityMap.add(act.target, act.name, -15, '被' + _npcBehaviorVerbCN(act.behaviorType));
                if (typeof NpcMemorySystem !== 'undefined') _tmRememberResolvedChar(_fuCh, '遭' + act.name + _npcBehaviorVerbCN(act.behaviorType), '怒', 7, _harmActor, true);
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'confront' || act.behaviorType === 'rival_compete') {
              // 对质/争胜——双向交恶·各添压力
              if (act.target) {
                if (typeof AffinityMap !== 'undefined') { AffinityMap.add(act.name, act.target, -8, _npcBehaviorVerbCN(act.behaviorType)); }  // ★对称图·单次即双向交恶(原调两次叠成 -16)
                var _cfCh = findCharByName(act.target);
                if (_cfCh) _cfCh.stress = Math.min(100, (_cfCh.stress || 0) + 5);
                var _cfSelf = findCharByName(act.name);
                if (_cfSelf) _cfSelf.stress = Math.min(100, (_cfSelf.stress || 0) + 3);
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'impeach' || act.behaviorType === 'petition_jointly') {
              // 弹劾/联名上书——同 investigate:被劾者加压·亲疏降
              if (act.target) {
                var _imCh = findCharByName(act.target);
                if (_imCh) _imCh.stress = Math.min(100, (_imCh.stress || 0) + 8);
                if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.name, act.target, -8, _npcBehaviorVerbCN(act.behaviorType));
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'form_clique' || act.behaviorType === 'marriage_alliance') {
              // 结党/联姻——缔结强纽带(软亲疏·派系归属仍走 faction_updates·此处不动编册)
              if (act.target && typeof AffinityMap !== 'undefined') {
                var _alD = act.behaviorType === 'marriage_alliance' ? 15 : 10;
                AffinityMap.add(act.name, act.target, _alD, _npcBehaviorVerbCN(act.behaviorType));  // ★对称图·单次即双向缔结(原调两次叠成 2×)
                if (act.behaviorType === 'marriage_alliance') {
                  var _maCh = findCharByName(act.target);
                  if (_maCh && typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(_maCh, 3, '联姻之好', { source: 'npc-action-marriage' });
                }
                if (typeof NpcMemorySystem !== 'undefined') NpcMemorySystem.remember(act.target, act.name + '与己' + _npcBehaviorVerbCN(act.behaviorType), '平', 6, act.name);
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'recommend') {
              // 举荐——被荐者感念举主(亲疏+)·记一笔(擢用仍由铨政/功名系统定夺·此处只记人情)
              if (act.target) {
                if (typeof AffinityMap !== 'undefined') AffinityMap.add(act.target, act.name, 8, '荐拔之恩');
                if (typeof NpcMemorySystem !== 'undefined') NpcMemorySystem.remember(act.target, act.name + '举荐提携', '喜', 6, act.name);  // ★5→6 被荐者感念记忆过推演门槛
              }
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'mediate') {
              // 调和——居中转圜·弱化版和解(亲疏+)
              if (act.target && typeof AffinityMap !== 'undefined') AffinityMap.add(act.name, act.target, 6, '居中调和');
              mechanicallyExecuted = true;
            } else if (act.behaviorType === 'recruit' || act.behaviorType === 'desert') {
              // 募兵/哗变——只动军队士气训练(软)·兵额由 army_changes 权威通道结算·此处不重复计
              var _milMatch = (GM.armies||[]).find(function(a){return !a.destroyed && (a.commander === act.name || (act.target && a.name === act.target));});
              if (_milMatch) {
                if (act.behaviorType === 'recruit') { _milMatch.morale = Math.min(100, (_milMatch.morale||50) + 3); }
                else { _milMatch.morale = Math.max(0, (_milMatch.morale||50) - 6); _milMatch.training = Math.max(0, (_milMatch.training||50) - 5); }
              }
              mechanicallyExecuted = true;
            }

            // NPC行为导致的位置移动（通用处理——flee/retire/travel已内部处理，此处兜底其他情况）
            if (act.new_location && !mechanicallyExecuted) {
              var _nlCh = findCharByName(act.name);
              if (_nlCh && !_isSameLocation(_nlCh.location, act.new_location)) {
                if (typeof _tmMoveCharToward === 'function') _tmMoveCharToward(_nlCh, act.new_location, act.description || act.behaviorType || ''); else { _nlCh.location = act.new_location; if (window.TMMapLocations) window.TMMapLocations.sync(_nlCh, 'character', undefined, act.new_location); }
                _nlCh._locationExplicit = false;
              }
            }

            // NPC行为产生连锁记忆——行动者、被动者、旁观同僚都会记住
            if (typeof NpcMemorySystem !== 'undefined' && act.behaviorType && act.behaviorType !== 'none') {
              // ★2026-07-04 交互双向性·公开互动当事人(B)的知情记忆(B视角措辞+正确情绪)·imp6 过 <npc-hearts> 推演门槛(impMin6-8)·
              //   治「B 该知情却在朝议/问对/推演失忆穿帮」。此前 B 只拿到自动镜像的 imp4(且情绪被 flipMap 翻成中性)→取不到。
              //   排除:covert(slander/frame_up/expose_secret/betray·被算计者不该/已按知情边界另处理)与
              //   已显式强双写者(request_loyalty/conspire/recommend→下方5→6·form_clique/marriage_alliance imp6)。
              var _bKnow = {
                appoint:['受'+act.name+'擢任','喜'], dismiss:['遭'+act.name+'罢黜','怒'],
                reward:['蒙'+act.name+'赏赐','喜'], punish:['受'+act.name+'惩处','怒'],
                declare_war:['遭'+act.name+'宣战','惧'],
                petition:['遭'+act.name+'上疏参劾','怒'], investigate:['遭'+act.name+'弹劾查勘','惧'],
                impeach:['遭'+act.name+'弹劾','怒'], petition_jointly:['遭'+act.name+'联名参劾','怒'],
                reconcile:['与'+act.name+'冰释前嫌','喜'], mentor:['蒙'+act.name+'提携','敬'],
                mediate:[act.name+'居中调和','平'], confront:['与'+act.name+'当廷对质','怒'],
                rival_compete:['与'+act.name+'争锋','怒'],
                gift_present:['受'+act.name+'馈赠','喜'], invite_banquet:['受'+act.name+'宴请','喜'],
                private_visit:['受'+act.name+'登门私访','喜'], duel_poetry:['与'+act.name+'诗文唱和','喜'],
                mourn_together:['与'+act.name+'共哀','平'], mourn:['受'+act.name+'吊唁','平'],
                master_disciple:['与'+act.name+'结师徒之谊','敬'], guarantee:['蒙'+act.name+'担保','敬'],
                obey:[act.name+'听命归附','平'],
                correspond_secret:['与'+act.name+'密信往还','平'], share_intelligence:['得'+act.name+'通风报信','平']
              };
              var _hasBKnow = !!(act.target && act.target !== act.name && _bKnow[act.behaviorType]);
              // ★covert(诽谤/背叛/构陷/揭发)的 actor 记忆也须 _noMirror·否则通用镜像会把 imp4 泄露给被算计者(codex 审)。
              //   slander 由此真正单向(被中伤者不自动知情);betray/frame_up/expose_secret 的"受害者会发现"由各自 branch 显式 target 写(imp7/8)保留·此处只去掉冗余镜像。
              var _isCovert = act.behaviorType === 'slander' || act.behaviorType === 'betray' || act.behaviorType === 'frame_up' || act.behaviorType === 'expose_secret';
              // 行动者自己的记忆(显式写 B 或 covert 时关自动镜像)
              var _actEmo = (act.behaviorType === 'reward' || act.behaviorType === 'appoint') ? '喜' : (act.behaviorType === 'punish' || act.behaviorType === 'dismiss') ? '平' : (act.behaviorType === 'declare_war') ? '怒' : '平';
              if (_harmActor) _tmRememberResolvedChar(_harmActor, act.action, _actEmo, 5, _harmTarget, true);
              else NpcMemorySystem.remember(act.name, act.action, _actEmo, 5, act.target || '', (_hasBKnow || _isCovert) ? { _noMirror: true } : undefined);
              // 当事人(B)按 B 视角留一条 imp6 知情记忆
              if (_hasBKnow) {
                try { NpcMemorySystem.remember(act.target, _bKnow[act.behaviorType][0], _bKnow[act.behaviorType][1], 6, act.name, { _noMirror: true, source: 'witnessed', type: 'general' }); } catch(_bkE) {}
              }
              // 同势力同僚也会知道这件事（朝堂无秘密）
              if (act.target && GM.chars && (act.behaviorType === 'punish' || act.behaviorType === 'dismiss' || act.behaviorType === 'declare_war')) {
                var _actChar = findCharByName(act.name);
                if (_actChar && _actChar.faction) {
                  GM.chars.forEach(function(colleague) {
                    if (colleague.alive !== false && colleague.name !== act.name && colleague.name !== act.target && colleague.faction === _actChar.faction) {
                      NpcMemorySystem.remember(colleague.name, act.name + '对' + act.target + '施以' + _npcBehaviorVerbCN(act.behaviorType), '忧', 3, act.name);
                    }
                  });
                }
              }
            }

            // 无论是否机械执行，都记录事件
            // 公开事件中只显示 publicReason（对外说辞），不泄露 privateMotiv（真实动机）
            var _pubReason = act.publicReason || act.intent || '';
            var _evtText = act.name + '：' + act.action + (act.target ? '（对象：' + act.target + '）' : '') + (act.result ? ' → ' + act.result : '');
            if (_pubReason) _evtText += '（' + _pubReason + '）';
            _tmNpcLedgerRecord({ source: 'main_ai:npc_actions', kind: 'npc_action', actor: act.name, characterId: _harmActor ? _harmActor.id : (act.characterId != null ? act.characterId : act.actorId), behaviorType: act.behaviorType || act.type || 'unknown', type: act.type || act.behaviorType || 'unknown', target: act.target || '', targetId: _harmTarget ? _harmTarget.id : act.targetId, action: act.action || '', result: act.result || '', publicReason: _pubReason, motivePrivate: act.privateMotiv || act.innerThought || '', intent: act.intent || '', status: mechanicallyExecuted ? 'applied' : 'narrative_only', uiRoutes: ['event', 'memory'] });
            addEB('NPC自主', _evtText);
            // 角色弧线记录真实动机（玩家通过人物志可窥见深层故事）
            var _arcDesc = act.action;
            if (act.privateMotiv) _arcDesc += '——' + act.privateMotiv;
            else if (act.innerThought) _arcDesc += '——' + act.innerThought;
            if (typeof recordCharacterArc === 'function' && (!_directHarm || _tmNpcUniqueRosterName(_harmActor))) recordCharacterArc(act.name, 'autonomous', _arcDesc);

            if (!mechanicallyExecuted && act.behaviorType && act.behaviorType !== 'none') {
              _dbg('[npc_actions] ' + act.name + ' 行为 ' + act.behaviorType + ' 无法机械执行，仅记录叙事');
            }

            // 3.1: 涟漪效应——与被影响者关系密切的人额外触发记忆
            if (act.target && typeof NpcMemorySystem !== 'undefined' && GM.chars) {
              var _targetCh = _harmTarget || findCharByName(act.target);
              if (_targetCh && _targetCh._impressions) {
                for (var _rpn in _targetCh._impressions) {
                  if (!_directHarm && (_rpn === act.name || _rpn === act.target)) continue;
                  var _rpImp = _targetCh._impressions[_rpn];
                  if (Math.abs(_rpImp.favor) >= 15) {
                    var _rpCh = !_directHarm ? findCharByName(_rpn) : GM.startContext && TM.StartContracts
                      ? _tmLivingWriteTarget(_rpn, null, null).entity : _tmExactNpcName(_rpn, false);
                    if (_directHarm && (!_rpCh || _tmIsPlayerChar(_rpCh) || _rpCh === _harmActor || _rpCh === _harmTarget)) continue;
                    if (_rpCh && _rpCh.alive !== false) {
                      var _rpEmo = _rpImp.favor > 0 ? (act.behaviorType === 'punish' || act.behaviorType === 'dismiss' || act.behaviorType === 'slander' ? '\u6012' : '\u559C') : '\u5E73';
                      var _rpDelta = _rpImp.favor > 0 ? -3 : 2; // 友被害→怨施害者；敌被害→对施害者好感
                      var _rippleText = act.target + '\u88AB' + act.name + _npcBehaviorVerbCN(act.behaviorType);
                      if (_directHarm) {
                        // A bystander's recollection must not mirror to a namesake or create an ambiguous impression.
                        _tmRememberResolvedChar(_rpCh, _rippleText, _rpEmo, 4, _harmActor, true);
                      } else {
                        NpcMemorySystem.remember(_rpn, _rippleText, _rpEmo, 4, act.name);
                      }
                      if (typeof AffinityMap !== 'undefined' && (!_directHarm || (_tmNpcAffinityNameSafe(_harmActor) && _tmNpcAffinityNameSafe(_rpCh)))) {
                        AffinityMap.add(_directHarm ? _rpCh.name : _rpn, act.name, _rpDelta, act.target + '\u88AB' + _npcBehaviorVerbCN(act.behaviorType));
                      }
                    }
                  }
                }
              }
            }
          });
        }

        // 处理 NPC 主动来书（AI推演的远方NPC写信给皇帝）
        if (p1.npc_letters && Array.isArray(p1.npc_letters)) {
          if (!GM._pendingNpcLetters) GM._pendingNpcLetters = [];
          var _nlAccepted = 0, _nlSkipNoChar = 0, _nlSkipCapital = 0, _nlSkipMissing = 0;
          p1.npc_letters.forEach(function(nl) {
            if (!nl || typeof nl.content !== 'string' || !nl.content.trim()) { _nlSkipMissing++; return; }
            // fromId 是来信身份；兼容旧编号和唯一全名。两条落地路线共用同一位发信者。
            var ids = [nl.fromId, nl.actorId, nl.characterId].map(function(id) { return String(id == null ? '' : id).trim(); }).filter(Boolean);
            var fromId = ids[0];
            var sender = ids.some(function(id) { return id !== fromId; })
              ? { entity:null, code:'conflicting-identity' }
              : TM.AIChange.PathUtils.resolveExactCharacter(GM, fromId, null, nl.from, true);
            var _nlCh = sender.entity;
            if (!_nlCh) { _nlSkipNoChar++; _dbg('[npc_letters] 发信人无法确认: ' + sender.code); return; }
            if (_tmIsPlayerChar(_nlCh)) { _nlSkipMissing++; return; }
            if (_nlCh.alive === false || _nlCh.dead) { _nlSkipMissing++; return; }
            nl = Object.assign({}, nl, { from:_nlCh.name, fromId:_nlCh.id });
            if (global.TM.NPC && global.TM.NPC.ActionLedger) {
              var mailType = typeof _npcIsAtPlayerLocation === 'function' && _npcIsAtPlayerLocation(_nlCh) ? 'petition' : 'send_letter';
              global.TM.NPC.ActionLedger.ingest(Object.assign(nl, {
                name:_nlCh.name, actor:_nlCh.name, actorId:_nlCh.id, characterId:_nlCh.id, behaviorType:mailType
              }), 'main_ai:npc_letters');
              return;
            }
            var _cap = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
            if (_isSameLocation(_nlCh.location, _cap)) {
              // 在京 NPC 不应走鸿雁——但 AI 已生成内容·改投奏疏避免内容浪费
              _nlSkipCapital++;
              // 势力守卫(owner 2026-06)：奏疏=臣→君·仅本朝臣子可转奏疏。敌方/异势力角色(纵在京·如质子/降人/使节)不上奏疏给玩家。
              if (typeof _memSameFactionAsPlayer === 'function' && !_memSameFactionAsPlayer(_nlCh)) {
                _dbg('[npc_letters] 在京NPC ' + nl.from + ' 非本朝(' + (_nlCh.faction||'?') + ')·不转奏疏'); return;
              }
              _dbg('[npc_letters] 在京NPC ' + nl.from + ' 写信·改投奏疏');
              if (!GM.memorials) GM.memorials = [];
              GM.memorials.push({
                id: uid(), from: nl.from, fromId: nl.fromId, title: _nlCh.officialTitle||_nlCh.title||'',
                type: nl.type === 'impeach' ? '人事' : (nl.type === 'warning' ? '军务' : '政务'),
                subtype: nl.type === 'intelligence' ? '密折' : '题本',
                content: nl.content, status: 'pending', turn: GM.turn, reply: '',
                reliability: 'medium', bias: 'none', priority: nl.urgency === 'extreme' ? 'urgent' : 'normal',
                _convertedFromLetter: true
              });
              _tmNpcLedgerRecord({ source: 'main_ai:npc_letters', kind: 'npc_letter', actor: nl.from, characterId: nl.fromId, type: nl.type || 'report', behaviorType: nl.type || 'report', target: '天子', action: nl.content || '', result: nl.suggestion || '', status: 'converted_to_memorial', uiRoutes: ['memorials', 'memory'] });
              return;
            }
            _nlAccepted++;
            var pendingLetter = {
              from: nl.from, fromId: _nlCh.id, toId: GM.playerCharacterId,
              type: nl.type || 'report',
              urgency: nl.urgency || 'normal',
              content: nl.content,
              suggestion: nl.suggestion || '',
              replyExpected: nl.replyExpected !== false
            };
            GM._pendingNpcLetters.push(pendingLetter);
            _tmNpcLedgerRecord({ source: 'main_ai:npc_letters', kind: 'npc_letter', actor: nl.from, characterId: nl.fromId, type: nl.type || 'report', behaviorType: nl.type || 'report', target: '天子', action: nl.content || '', result: nl.suggestion || '', status: 'queued', uiRoutes: ['letters', 'memory'] });
            // NPC 记一笔·"我写过这封信"·以备日后推演时保持一致
            try {
              if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
                var emoMap = { warning: '忧', plea: '忧', report: '敬', intelligence: '惧', thanks: '敬', impeach: '怒', condolence: '哀', personal: '平', recommend: '敬', greeting: '平' };
                var emo = emoMap[nl.type] || '平';
                var memTxt = '自' + (_nlCh.location || '远方') + '上书天子：' + (nl.subjectLine ? '《'+nl.subjectLine.slice(0,20)+'》' : '') + String(nl.content).slice(0, 60);
                _tmRememberResolvedChar(_nlCh, memTxt, emo, nl.urgency === 'extreme' ? 9 : nl.urgency === 'urgent' ? 7 : 5, '天子', true);
                pendingLetter._senderMemoryRecorded = true;
              }
            } catch(_memE) {}
            _dbg('[npc_letters] ' + nl.from + ' 主动来书（' + (nl.type||'report') + '）');
          });
          _dbg('[npc_letters] 入队 ' + _nlAccepted + ' 封·跳过(无角色 ' + _nlSkipNoChar + '·在京改奏疏 ' + _nlSkipCapital + '·缺字段 ' + _nlSkipMissing + ')');
        }

        // 处理 NPC 间通信（密谋/结盟/情报交换）
        if (p1.npc_correspondence && Array.isArray(p1.npc_correspondence)) {
          if (!GM._pendingNpcCorrespondence) GM._pendingNpcCorrespondence = [];
          p1.npc_correspondence.forEach(function(nc) {
            if (global.TM && global.TM.NPC && global.TM.NPC.ActionLedger) {
              global.TM.NPC.ActionLedger.ingest(Object.assign(nc, { behaviorType:'private_correspondence' }), 'main_ai:npc_correspondence');
              return;
            }
            if (!nc.from || !nc.to) return;
            var _ncF = findCharByName(nc.from), _ncT = findCharByName(nc.to);
            if ((_ncF && (_ncF.alive === false || _ncF.dead)) || (_ncT && (_ncT.alive === false || _ncT.dead))) return; // 死者不参与密信
            if (!_tmNpcLedgerPreflight({ source: 'main_ai:npc_correspondence', kind: 'npc_correspondence', actor: nc.from, type: nc.type || 'secret', behaviorType: nc.type || 'secret', target: nc.to, action: nc.content || nc.summary || '' }, 'AI NPC通信已阻止')) return;
            GM._pendingNpcCorrespondence.push({
              from: nc.from, to: nc.to,
              content: nc.content||'', summary: nc.summary||'',
              implication: nc.implication||'', type: nc.type||'secret'
            });
            _tmNpcLedgerRecord({ source: 'main_ai:npc_correspondence', kind: 'npc_correspondence', actor: nc.from, type: nc.type || 'secret', behaviorType: nc.type || 'secret', target: nc.to || '', action: nc.content || nc.summary || '', result: nc.implication || '', status: 'queued', uiRoutes: ['correspondence', 'memory'] });
            _dbg('[npc_correspondence] ' + nc.from + ' → ' + nc.to + '（' + (nc.type||'secret') + '）');
          });
        }

        // 处理驿路阻断
        if (p1.route_disruptions && Array.isArray(p1.route_disruptions)) {
          if (!GM._routeDisruptions) GM._routeDisruptions = [];
          p1.route_disruptions.forEach(function(rd) { _tmLandPostDisruption(rd); });
        }

        // 处理 NPC 间亲疏变化（AI 推演的人际关系变动）
        if (p1.affinity_changes && Array.isArray(p1.affinity_changes)) {
          p1.affinity_changes.forEach(function(ac) { _tmLandAffinityChange(ac); });
        }

        // 处理角色目标更新（4.1: NPC动态目标系统）：那段抽成了落法 landGoalUpdate（推演两分·推2b-3 人物七），这里逐条调它
        if (p1.goal_updates && Array.isArray(p1.goal_updates)) {
          p1.goal_updates.forEach(function(gu) { _tmLandGoalUpdate(gu); });
        }

        // 6.1: 伏笔/回收系统处理
        if (p1.foreshadowing && Array.isArray(p1.foreshadowing)) {
          if (!GM._foreshadowings) GM._foreshadowings = [];
          p1.foreshadowing.forEach(function(fs) {
            if (!fs.content || !fs.action) return;
            if (fs.action === 'plant') {
              var newFs = {
                id: 'fs_' + Date.now() + '_' + Math.floor(Math.random()*1000),
                content: fs.content,
                type: fs.type || 'mystery',
                resolveCondition: fs.resolveCondition || '',
                plantTurn: GM.turn,
                resolved: false
              };
              GM._foreshadowings.push(newFs);
              if (GM._foreshadowings.length > 250) {
                var _fsKeep = GM._foreshadowings.filter(function(f){ return f && !f.resolved; });
                var _fsRes = GM._foreshadowings.filter(function(f){ return f && f.resolved; });
                GM._foreshadowings = _fsKeep.concat(_fsRes.slice(-60));
              }
              addEB('\u6697\u7EBF', fs.content.slice(0, 40));
              // 6.1联动编年纪事：在编年面板创建一个"进行中"事件（玩家可见的表层线索）
              if (!GM.biannianItems) GM.biannianItems = [];
              GM.biannianItems.push({
                id: newFs.id,
                name: fs.content.slice(0, 15),
                title: fs.content.slice(0, 15),
                content: fs.content,
                startTurn: GM.turn,
                turn: GM.turn,
                duration: 9999, // 持续到被回收
                date: typeof getTSText === 'function' ? getTSText(GM.turn) : '',
                _isForeshadow: true // 内部标记
              });
              _dbg('[Foreshadow] plant: ' + fs.content.slice(0, 40));
            } else if (fs.action === 'resolve') {
              // 模糊匹配最佳伏笔
              var bestMatch = null;
              var bestScore = 0;
              GM._foreshadowings.forEach(function(existing) {
                if (existing.resolved) return;
                var score = 0;
                // 内容相似度：简单字符匹配
                var keywords = fs.content.replace(/[，。、！？\s]/g, '').split('');
                var existWords = new Set(existing.content.replace(/[，。、！？\s]/g, '').split(''));
                keywords.forEach(function(ch) { if (existWords.has(ch)) score++; });
                if (fs.type && fs.type === existing.type) score += 5;
                if (score > bestScore) { bestScore = score; bestMatch = existing; }
              });
              if (bestMatch && bestScore >= 3) {
                bestMatch.resolved = true;
                bestMatch.resolveTurn = GM.turn;
                bestMatch.resolveContent = fs.content;
                addEB('\u8F6C\u6298', bestMatch.content.slice(0,15) + '\u2192' + fs.content.slice(0, 25));
                if (typeof ChronicleSystem !== 'undefined' && typeof ChronicleSystem.addMonthDraft === 'function') {
                  ChronicleSystem.addMonthDraft(GM.turn, '\u4F0F\u7B14\u56DE\u6536', bestMatch.content + ' \u2192 ' + fs.content);
                }
                // 6.1联动编年纪事：完成对应的biannian事件
                if (GM.biannianItems) {
                  var _bIdx = GM.biannianItems.findIndex(function(b){ return b._isForeshadow && b.id === bestMatch.id; });
                  if (_bIdx >= 0) {
                    GM.biannianItems[_bIdx].duration = GM.turn - GM.biannianItems[_bIdx].startTurn;
                    GM.biannianItems[_bIdx].content = bestMatch.content + ' \u2192 ' + fs.content;
                  }
                }
                _dbg('[Foreshadow] resolve: ' + fs.content.slice(0, 40) + ' matched: ' + bestMatch.content.slice(0, 30));
              } else {
                _dbg('[Foreshadow] resolve failed - no match for: ' + fs.content.slice(0, 40));
              }
            }
          });
          // 动态上限控制
          var _dpt = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 30;
          var _fsLimit = _dpt <= 3 ? 100 : _dpt <= 40 ? 40 : _dpt <= 100 ? 25 : 15;
          var _unresolvedFs = GM._foreshadowings.filter(function(f) { return !f.resolved; });
          if (_unresolvedFs.length > _fsLimit) {
            // 按埋下回合排序，移除最老的
            _unresolvedFs.sort(function(a, b) { return a.plantTurn - b.plantTurn; });
            var _toRemove = _unresolvedFs.length - _fsLimit;
            for (var _ri = 0; _ri < _toRemove; _ri++) {
              _unresolvedFs[_ri].resolved = true;
              _unresolvedFs[_ri].resolveTurn = GM.turn;
              _unresolvedFs[_ri].resolveContent = '\u8D85\u4E0A\u9650\u81EA\u52A8\u79FB\u9664';
              // 清理对应的biannianItem（防止幽灵条目）
              if (GM.biannianItems) {
                var _bci = GM.biannianItems.findIndex(function(b){ return b._isForeshadow && b.id === _unresolvedFs[_ri].id; });
                if (_bci >= 0) GM.biannianItems.splice(_bci, 1);
              }
            }
            _dbg('[Foreshadow] trimmed ' + _toRemove + ' oldest unresolved (limit=' + _fsLimit + ')');
          }
        }

        // 处理时局要务更新
        if (p1.current_issues_update && Array.isArray(p1.current_issues_update)) {
          if (!GM.currentIssues) GM.currentIssues = [];
          function _normalizeIssueUpdate(iu, existing) {
            if (typeof TM !== 'undefined' && TM.MemoryIssueGovernance && typeof TM.MemoryIssueGovernance.normalizeIssueUpdate === 'function') {
              return TM.MemoryIssueGovernance.normalizeIssueUpdate(iu, GM, existing);
            }
            var _ev = Array.isArray(iu.evidenceRefs) ? iu.evidenceRefs.slice(0, 8) : [];
            var _hasEv = _ev.length > 0;
            var _conf = typeof iu.confidence === 'number' ? Math.max(0, Math.min(1, iu.confidence)) : (_hasEv ? 0.55 : 0.4);
            return {
              sourceType: iu.sourceType || (existing && existing.sourceType) || 'ai_analysis',
              authorityLevel: _hasEv ? (iu.authorityLevel || (existing && existing.authorityLevel) || 'ai_analysis') : 'ai_analysis',
              confidence: _hasEv ? _conf : Math.min(_conf, 0.45),
              evidenceRefs: _ev,
              basisRefs: _ev,
              generatedBy: iu.generatedBy || (existing && existing.generatedBy) || 'sc1.current_issues_update',
              factStatus: _hasEv ? (iu.factStatus || (existing && existing.factStatus) || 'advisory') : 'advisory_unverified'
            };
          }
          function _recordIssueEdge(edge) {
            if (typeof TM !== 'undefined' && TM.MemoryIssueGovernance && typeof TM.MemoryIssueGovernance.recordIssueEdge === 'function') {
              return TM.MemoryIssueGovernance.recordIssueEdge(GM, edge);
            }
            return null;
          }
          p1.current_issues_update.forEach(function(iu) {
            if (!iu.action) return;
            if (iu.action === 'add' && iu.title) {
              var _issues = global.TM && global.TM.MemoryIssueGovernance;
              if (_issues && _issues.repeatedBrief && _issues.repeatedBrief(GM, iu)) return;
              var _issueMeta = _normalizeIssueUpdate(iu, null);
              var newIssue = {
                id: 'issue_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
                title: iu.title,
                category: iu.category || '',
                description: iu.description || '',
                status: 'pending',
                raisedTurn: GM.turn,
                raisedDate: typeof getTSText === 'function' ? getTSText(GM.turn) : '',
                sourceType: _issueMeta.sourceType,
                authorityLevel: _issueMeta.authorityLevel,
                confidence: _issueMeta.confidence,
                evidenceRefs: _issueMeta.evidenceRefs,
                basisRefs: _issueMeta.basisRefs,
                generatedBy: _issueMeta.generatedBy,
                factStatus: _issueMeta.factStatus
              };
              GM.currentIssues.push(newIssue);
              if (iu.supersedes || iu.replacesId) {
                _recordIssueEdge({ type: 'supersedes', src: newIssue.id, dst: iu.supersedes || iu.replacesId, reason: iu.reason || iu.edgeReason || 'current issue add' });
              }
              addEB('\u65F6\u5C40', '\u65B0\u8981\u52A1\uFF1A' + iu.title);
              _dbg('[Issues] add: ' + iu.title);
            } else if (iu.action === 'resolve' && iu.id) {
              var _ri = GM.currentIssues.find(function(i) { return i.id === iu.id && i.status === 'pending'; });
              if (_ri) {
                _ri.status = 'resolved';
                _ri.resolvedTurn = GM.turn;
                _ri.resolvedDate = typeof getTSText === 'function' ? getTSText(GM.turn) : '';
                _ri.factStatus = 'resolved_advisory';
                if (typeof TM !== 'undefined' && TM.MemoryIssueGovernance && typeof TM.MemoryIssueGovernance.createIssueResolutionEdge === 'function') TM.MemoryIssueGovernance.createIssueResolutionEdge(GM, iu.id, iu.id, GM.turn);
                else _recordIssueEdge({ type: 'supersedes', src: 'issue_resolution:' + iu.id, dst: 'strategic_issue:' + iu.id, reason: iu.reason || 'issue_resolution' });
                addEB('\u65F6\u5C40', '\u8981\u52A1\u89E3\u51B3\uFF1A' + _ri.title);
                _dbg('[Issues] resolve: ' + _ri.title);
              }
            } else if (iu.action === 'update' && iu.id) {
              var _ui = GM.currentIssues.find(function(i) { return i.id === iu.id; });
              if (_ui) {
                var _updatedMeta = _normalizeIssueUpdate(iu, _ui);
                _tmLandIssueUpdate(_ui,iu,_updatedMeta);
                if (iu.supersedes || iu.replacesId) {
                  _recordIssueEdge({ type: 'supersedes', src: _ui.id, dst: iu.supersedes || iu.replacesId, reason: iu.reason || iu.edgeReason || 'current issue update' });
                }
                if (iu.contradicts) {
                  _recordIssueEdge({ type: 'contradicts', src: _ui.id, dst: iu.contradicts, reason: iu.reason || iu.edgeReason || 'current issue contradiction' });
                }
                _dbg('[Issues] update: ' + _ui.title);
              }
            }
          });
        }

        applyCharacterDeaths(p1);  // R100 抽出·原 220 行 if-block → tm-ai-apply-deaths.js

        // 检测AI叙事中的怀孕事件（从shizhengji中提取）
        if (typeof HaremSettlement !== 'undefined' && GM.chars) {
          var _pregKeywords = /(\S{1,4})(有孕|怀孕|有喜|身怀六甲|珠胎暗结)/;
          var _pregMatch = (shizhengji || '').match(_pregKeywords);
          if (_pregMatch) {
            var _pregMother = findCharByName(_pregMatch[1]);
            if (_pregMother && (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(_pregMother) : _pregMother.spouse === true)) {
              HaremSettlement.registerPregnancy(_pregMother.name);
            }
          }
        }

        // 处理角色属性变化（AI直接调整个体角色忠诚/野心等）
        if (p1.char_updates && Array.isArray(p1.char_updates)) {
          // 落法抽成了 landCharUpdate（推演两分·推2b-3 人物一，见文件开头），这里逐条调它；记忆那句照旧留在这里
          p1.char_updates.forEach(function(cu) {
            var ch = _tmLandCharUpdate(cu, { batch: p1 });
            if (typeof ch === 'string') return;
            // NPC记忆只交给这一笔真正写入的角色，不再解析模型提供的名字或编号。
            if (typeof NpcMemorySystem !== 'undefined' && cu.reason) {
              var _emo = '平';
              if (cu.loyalty_delta && cu.loyalty_delta < -5) _emo = '怒';
              else if (cu.loyalty_delta && cu.loyalty_delta > 5) _emo = '喜';
              else if (cu.stress_delta && cu.stress_delta > 5) _emo = '忧';
              var _imp = Math.min(10, Math.max(1, Math.abs(cu.loyalty_delta||0) + Math.abs(cu.stress_delta||0)));
              if (_imp >= 3) _tmRememberResolvedChar(ch, cu.reason, _emo, _imp, '天子');
            }
          });
        }

        // 处理势力变化
        if (p1.faction_changes && Array.isArray(p1.faction_changes)) {
          p1.faction_changes.forEach(function(fc) { var r = _tmLandFactionChanges(fc,{batch:p1}); if (r !== true) _tmRecordSemanticFailure('faction_changes', fc.name, r); });
        }

        // ── 处理势力自治事件 ──（照约查违约挪进 routeFactionEventWar：真宣战的那一件才查）
        if (p1.faction_events && Array.isArray(p1.faction_events)) {
          p1.faction_events.forEach(function(fe) {
            if (!fe.actor || !fe.action) return;
            var evt = { turn: GM.turn, actor: fe.actor, target: fe.target || '', action: fe.action, result: fe.result || '' };
            if (!GM.factionEvents) GM.factionEvents = [];
            GM.factionEvents.push(evt);
            // 防止无限增长——保留最近100条
            if (GM.factionEvents.length > 100) GM.factionEvents = GM.factionEvents.filter(function(e) { return e.turn >= GM.turn - 5; });
            // 内政事件的strength_effect自动应用
            var _seVal = parseFloat(fe.strength_effect);
            if (!isNaN(_seVal) && _seVal !== 0) {
              var _seFac = findFacByName(fe.actor);
              if (_seFac) {
                _seFac.strength = clamp((_seFac.strength||50) + clamp(_seVal, -10, 10), 0, 100);
              }
            }
            // 分类事件日志
            var _feTag = fe.actionType ? fe.actionType : (fe.target ? '外交' : '内政');
            addEB('势力·' + _feTag, fe.actor + (fe.target ? '→' + fe.target : '') + '：' + fe.action + (fe.result ? '(' + fe.result + ')' : ''));
            _dbg('[FactionEvent/' + _feTag + '] ' + fe.actor + ' → ' + (fe.target || '自身') + ': ' + fe.action);

            // ── 机械系统自动路由 ──
            var _act = (fe.action || '').toLowerCase();
            // 宣战、立约 → 战事、盟约那本（照字眼转的那几样抽成 routeFactionEventWar）
            _tmRouteFactionEventWar(fe);
            // 行军 → MarchSystem
            if ((_act.indexOf('行军') >= 0 || _act.indexOf('调军') >= 0 || _act.indexOf('进军') >= 0) && typeof MarchSystem !== 'undefined' && MarchSystem._getConfig().enabled) {
              var _marchArmy = (GM.armies||[]).find(function(a) { return a.name === fe.actor || a.faction === fe.actor; });
              if (_marchArmy && fe.target) {
                MarchSystem.createMarchOrder(_marchArmy, _marchArmy.garrison || _marchArmy.location || fe.actor, fe.target, fe.geoData || null);
              }
            }
            // 政变/叛乱 → 势力实力大幅变动
            if (_act.indexOf('政变') >= 0 || _act.indexOf('叛乱') >= 0 || _act.indexOf('篡位') >= 0) {
              var _coupFac = findFacByName(fe.actor);
              if (_coupFac) {
                _coupFac.strength = Math.max(5, (_coupFac.strength||50) - 15); // 内部动荡大减实力
                if (fe.result && (fe.result.indexOf('成功') >= 0 || fe.result.indexOf('胜') >= 0)) {
                  // 政变成功——可能更换首领
                  if (fe.newLeader) _tmSetFactionLeaderCanonical(_coupFac, fe.newLeader, fe.reason || fe.result || '政变成功', 'faction_events.newLeader');
                  _coupFac.strength = Math.min(100, (_coupFac.strength||30) + 10); // 稳定后回升
                }
              }
            }
            // 改革 → 实力缓慢提升（但可能引发内部不满）
            if (_act.indexOf('改革') >= 0 || _act.indexOf('变法') >= 0) {
              var _reformFac = findFacByName(fe.actor);
              if (_reformFac) _reformFac.strength = Math.min(100, (_reformFac.strength||50) + 2);
            }
            // 征兵 → 军事力量增长
            if (_act.indexOf('征兵') >= 0 || _act.indexOf('扩军') >= 0) {
              var _recFac = findFacByName(fe.actor);
              if (_recFac && _recFac.militaryStrength) {
                _recFac.militaryStrength = Math.round(_recFac.militaryStrength * 1.1);
              }
            }
            // 围城 → SiegeSystem
            if ((_act.indexOf('围城') >= 0 || _act.indexOf('攻城') >= 0 || _act.indexOf('围困') >= 0) && typeof SiegeSystem !== 'undefined' && SiegeSystem._getConfig().enabled) {
              var _siegeArmy = (GM.armies||[]).find(function(a) { return a.name === fe.actor || a.faction === fe.actor; });
              if (_siegeArmy) {
                // 三层读取：AI事件字段 → AI geoData → 地图区域 → 默认值
                var _siegeRegion = (P.map&&P.map.regions||[]).find(function(r){return (r.id||r.name)===fe.target;});
                var _geo = fe.geoData || {};
                var _divFort = 0;
                try { // 2026-06-12: 建筑工役引擎写的 division.fortLevel（城墙/敌台完工档位）进围城读链
                  if (GM.adminHierarchy) Object.keys(GM.adminHierarchy).forEach(function(_fk){
                    var _fh = GM.adminHierarchy[_fk]; if (!_fh || !_fh.divisions) return;
                    (function _wk(_ds){ _ds.forEach(function(_d){
                      if (_d && _d.name === fe.target && _d.fortLevel > _divFort) _divFort = _d.fortLevel;
                      if (_d && _d.children) _wk(_d.children); if (_d && _d.divisions) _wk(_d.divisions);
                    }); })(_fh.divisions);
                  });
                } catch(_) {}
                var _siegeFort = fe.fortLevel || _geo.fortLevel || _divFort || (_siegeRegion ? (_siegeRegion.passLevel||0) : 2);
                var _siegeGarrison = fe.garrison || _geo.garrison || (_siegeRegion ? (_siegeRegion.troops||3000) : 3000);
                SiegeSystem.createSiege(_siegeArmy, fe.target || '未知城池', _siegeFort, _siegeGarrison);
              }
            }
          });
        }

        // ── 处理势力间关系变化 ──
        var relationActions = new Set();
        if (Array.isArray(p1.faction_relation_changes)) {
          p1.faction_relation_changes.forEach(function(rc) {
            // 未定义的旧字段不是增量，不能按增量造一条中立记录。
            if (rc && rc.delta === undefined && !rc.type && !rc.reason) return;
            _tmLandRelationOnce(rc,relationActions,'faction_relation_changes',true);
          });
        }
        // 处理党派变化
        if (p1.party_changes && Array.isArray(p1.party_changes)) {
          p1.party_changes.forEach(function(pc) {
            if (!pc) return;
            var party = TM.EdictEffects ? TM.EdictEffects.socialTarget(GM,'parties',pc)
              : _tmExactEntity(GM.parties,pc.name);
            if (!party) return;
            if (TM.EdictEffects && pc.cohesion_delta) TM.EdictEffects.partyNumeric(GM, party, 'cohesion', Number(pc.cohesion_delta), pc.reason || '诏令推演', pc);
            if (TM.EdictEffects && pc.influence_delta) TM.EdictEffects.partyNumeric(GM, party, 'influence', Number(pc.influence_delta), pc.reason || '诏令推演', pc);
            if (!TM.EdictEffects && pc.influence_delta) {
              var oldI = party.influence || 50;
              party.influence = clamp(oldI + clamp(parseInt(pc.influence_delta)||0, -20, 20), 0, 100);
              recordChange('parties', pc.name, 'influence', oldI, party.influence, pc.reason || 'AI\u63A8\u6F14');
              // 党派近账+引擎账即时镜像（单源对账：AI 写的是 canonical，立刻同步 partyState 防漂移）
              try {
                var _psn = GM.partyState && GM.partyState[pc.name];
                if (_psn) {
                  if (!Array.isArray(_psn.historyLog)) _psn.historyLog = [];
                  _psn.historyLog.push({ turn: GM.turn, field: 'influence', delta: party.influence - oldI, reason: pc.reason || 'AI\u63A8\u6F14' });
                  if (_psn.historyLog.length > 16) _psn.historyLog = _psn.historyLog.slice(-16);
                  _psn.influence = party.influence;
                  _psn._synced_influence = party.influence;
                }
              } catch(_psSyncE) {}
            }
            if (pc.new_status) { party.status = pc.new_status; addEB('\u515A\u6D3E', pc.name + '\u72B6\u6001\u53D8\u4E3A' + pc.new_status); }
            if (pc.new_leader && _tmSetPartyLeaderCanonical(party, pc.new_leader, pc.reason || '党派首领变更', 'party_changes.new_leader')) { addEB('\u515A\u6D3E', pc.name + '\u65B0\u9996\u9886:' + party.leader); }
            if (pc.new_agenda) { party.currentAgenda = pc.new_agenda; party._agendaTurn = GM.turn; party._agendaSource = 'ai'; }
            if (pc.new_shortGoal) party.shortGoal = pc.new_shortGoal;
          });
        }

        // 党派结盟/交恶（2026-06-12 backlog）：对称写入双方 partyState 盟敌名册 + 近账
        if (p1.party_relation_changes && Array.isArray(p1.party_relation_changes)) {
          p1.party_relation_changes.forEach(function(prc) { _tmLandPartyRelation(prc); });
        }

        // 处理阶层变化
        if (p1.class_changes && Array.isArray(p1.class_changes)) {
          p1.class_changes.forEach(function(cc) {
            if (!cc) return;
            var cls = TM.EdictEffects ? TM.EdictEffects.socialTarget(GM,'classes',cc)
              : _tmExactEntity(GM.classes,cc.name);
            if (!cls) return;
            var _classWrite = null;
            if (TM && TM.ClassEngine && typeof TM.ClassEngine.applyClassChange === 'function') {
              try {
                _classWrite = TM.ClassEngine.applyClassChange(GM, cls, cc, { turn: GM.turn, source: 'endturn-ai-infer' });
              } catch(_clsE) {
                (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_clsE, 'endturn] class change helper:') : console.warn('[endturn] class change helper:', _clsE);
              }
            }
            if (_classWrite && _classWrite.ok) {
              if (TM.EdictEffects) ['satisfaction','influence'].forEach(function(k){TM.EdictEffects.recordApplied(GM,cc,{ok:true,old:_classWrite.before[k],new:_classWrite.after[k]},'classes.'+(cls.id||cls.name)+'.'+k);});
              recordChange('classes', cc.name, 'satisfaction', _classWrite.before.satisfaction, _classWrite.after.satisfaction, cc.reason || 'AI\u63A8\u6F14');
              recordChange('classes', cc.name, 'influence', _classWrite.before.influence, _classWrite.after.influence, cc.reason || 'AI\u63A8\u6F14');
            } else {
              var _fallbackSatApplied = 0;
              if (cc.satisfaction_delta) {
                var oldS = parseInt(cls.satisfaction) || 50;
                cls.satisfaction = clamp(oldS + clamp(parseInt(cc.satisfaction_delta)||0, -20, 20), 0, 100);
                _fallbackSatApplied = cls.satisfaction - oldS;
                recordChange('classes', cc.name, 'satisfaction', oldS, cls.satisfaction, cc.reason || 'AI\u63A8\u6F14');
              }
              if (cc.influence_delta) {
                var oldI = parseInt(cls.influence || cls.classInfluence) || 50;
                cls.influence = clamp(oldI + clamp(parseInt(cc.influence_delta)||0, -20, 20), 0, 100);
                recordChange('classes', cc.name, 'influence', oldI, cls.influence, cc.reason || 'AI\u63A8\u6F14');
              }
              if (cc.new_demands) cls.demands = cc.new_demands;
              if (cc.new_status) cls.status = cc.new_status;
              if (_fallbackSatApplied && TM && TM.ClassEngine && typeof TM.ClassEngine.applyClassPartyCoupling === 'function') {
                try {
                  TM.ClassEngine.applyClassPartyCoupling(GM, cls, _fallbackSatApplied, { turn: GM.turn, source: 'endturn-ai-infer', reason: cc.reason || '' });
                } catch(_classCoupleFallbackE) {
                  (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_classCoupleFallbackE, 'endturn] class party fallback coupling:') : console.warn('[endturn] class party fallback coupling:', _classCoupleFallbackE);
                }
              }
            }
          });
        }

        if (TM && TM.ClassEngine && typeof TM.ClassEngine.applyAlertResponses === 'function') {
          try {
            TM.ClassEngine.applyAlertResponses(GM, p1.class_alert_responses, { turn: GM.turn, source: 'endturn-ai-infer' });
          } catch(_classAlertE) {
            (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_classAlertE, 'endturn] class alert responses:') : console.warn('[endturn] class alert responses:', _classAlertE);
          }
        }

        if (Array.isArray(p1.reissue_topics) && p1.reissue_topics.length > 0 && typeof window._ty3_applyAIReissueTopics === 'function') {
          try {
            window._ty3_applyAIReissueTopics(p1.reissue_topics, { turn: GM.turn, source: 'endturn-ai-infer', deferOpen: true });
          } catch(_reissueTopicsE) {
            (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_reissueTopicsE, 'endturn] reissue topics:') : console.warn('[endturn] reissue topics:', _reissueTopicsE);
          }
        }

        // 处理部队变化
        if (p1.army_changes && Array.isArray(p1.army_changes)) {
          p1.army_changes.forEach(function(ac) {
            if (!ac.name) return;
            if (typeof global.applyAIArmyChange === 'function') {
              var armyResult = global.applyAIArmyChange(ac, { source: 'endturn.army_changes', recordChange: recordChange, lossBattles:[p1.battleResult || submittedBattle] });
              // 同回合战果也会改变兵数；诏令回执不能把整回合的差额算作改军这一笔。
              if (armyResult && armyResult.lossReceipt && ac._edictRef && TM.EdictEffects && TM.EdictEffects.recordApplied) {
                var lr = armyResult.lossReceipt, target = armyResult.army;
                var effect = lr.reason || lr.duplicate ? { ok:false, old:target.soldiers, new:target.soldiers, reason:lr.reason || '同笔减员，未重复扣兵' } : lr;
                TM.EdictEffects.recordApplied(GM, ac, effect, 'armies.' + (target.id || target.name) + '.soldiers');
              }
              return;
            }
            var army = GM.armies ? GM.armies.find(function(a) { return a.name === ac.name; }) : null;
            if (!army) return;
            if (ac.soldiers_delta) _tmRecordSemanticFailure('army_changes', ac.name, '军队写口未加载，未改兵数');
            if (ac.morale_delta) {
              var oldM = army.morale || 50;
              army.morale = clamp(oldM + clamp(parseInt(ac.morale_delta) || 0, -30, 30), 0, 100);
              recordChange('military', ac.name, 'morale', oldM, army.morale, ac.reason || 'AI推演');
            }
            if (ac.training_delta) {
              var oldT = army.training || 50;
              army.training = clamp(oldT + clamp(parseInt(ac.training_delta) || 0, -20, 20), 0, 100);
            }
            // 5.2: AI调兵——设置行军目的地
            if (ac.destination && typeof ac.destination === 'string') {
              army.destination = ac.destination;
              army._remainingDistance = 0; // 重置，armyMarch pipeline会重新计算
              addEB('\u884C\u519B', ac.name + '\u63A5\u4EE4\u8C03\u5F80' + ac.destination);
            }
          });
        }

        // 处理物品变动（推演两分·推2b-3 人物九）：逐条调抽出的那段（_tmLandItemChange）
        if (p1.item_changes && Array.isArray(p1.item_changes)) p1.item_changes.forEach(function(ic) { _tmLandItemChange(ic); });

        // 处理时代状态变动
        _tmLandEraDelta(p1);

        // 处理全局状态指标变动（税压）
        _tmLandGlobalDelta(p1);

        // 处理官制占位实体化（将 generated:false 占位变成真角色）
        if (p1.office_spawn && Array.isArray(p1.office_spawn) && GM.officeTree) {
          var _spawnedCount = 0;
          p1.office_spawn.forEach(function(sp) {
            if (!sp || !sp.dept || !sp.position || !sp.holderName) return;
            if (_spawnedCount >= 5) return; // 单回合上限
            // 重名校验
            if (findCharByName(sp.holderName)) {
              _dbg('[office_spawn] 跳过：姓名重复 ' + sp.holderName);
              return;
            }
            // 递归找 position
            var targetPos = null, targetDept = null;
            (function walk(ns, deptChain) {
              ns.forEach(function(n) {
                if (!n) return;
                var chain = deptChain ? deptChain + '·' + n.name : n.name;
                if ((n.name === sp.dept || chain.indexOf(sp.dept) >= 0) && Array.isArray(n.positions)) {
                  var found = n.positions.find(function(p){ return p && p.name === sp.position; });
                  if (found && !targetPos) { targetPos = found; targetDept = n; }
                }
                if (Array.isArray(n.subs)) walk(n.subs, chain);
              });
            })(GM.officeTree, '');
            if (!targetPos) {
              _dbg('[office_spawn] 未找到 ' + sp.dept + '·' + sp.position);
              return;
            }
            if (!Array.isArray(targetPos.actualHolders)) targetPos.actualHolders = [];
            // 找第一个 generated:false 占位
            var slot = targetPos.actualHolders.find(function(h){ return h && h.generated === false; });
            if (!slot) {
              _dbg('[office_spawn] ' + sp.position + ' 无占位可实体化');
              return;
            }
            // 实体化占位
            slot.name = sp.holderName;
            slot.generated = true;
            slot.spawnedTurn = GM.turn;
            // 双向同步老字段（双层模型）
            if (!targetPos.holder) {
              targetPos.holder = sp.holderName;
            } else if (targetPos.holder !== sp.holderName) {
              if (!Array.isArray(targetPos.additionalHolders)) targetPos.additionalHolders = [];
              if (targetPos.additionalHolders.indexOf(sp.holderName) < 0) targetPos.additionalHolders.push(sp.holderName);
            }
            // 更新 actualCount（具象+占位共计）
            var _totalActual = targetPos.actualHolders.length;
            if (targetPos.actualCount == null || targetPos.actualCount < _totalActual) targetPos.actualCount = _totalActual;
            // 创建角色
            var abilities = sp.abilities || {};
            var newChar = {
              name: sp.holderName,
              title: targetDept.name + sp.position,
              officialTitle: sp.position,
              age: parseInt(sp.age, 10) || 35,
              gender: 'male',
              faction: _tmPlayerFactionName(GM,P),
              stance: sp.stance || '中立',
              loyalty: Math.max(0, Math.min(100, parseInt(sp.loyalty, 10) || 50)),
              intelligence: Math.max(1, Math.min(100, parseInt(abilities.intelligence, 10) || 50)),
              administration: Math.max(1, Math.min(100, parseInt(abilities.administration, 10) || 50)),
              military: Math.max(1, Math.min(100, parseInt(abilities.military, 10) || 40)),
              valor: Math.max(1, Math.min(100, parseInt(abilities.valor, 10) || 40)),
              charisma: Math.max(1, Math.min(100, parseInt(abilities.charisma, 10) || 50)),
              diplomacy: Math.max(1, Math.min(100, parseInt(abilities.diplomacy, 10) || 50)),
              benevolence: Math.max(1, Math.min(100, parseInt(abilities.benevolence, 10) || 50)),
              personality: sp.personality || '',
              alive: true,
              _spawnedFromOffice: { dept: targetDept.name, position: sp.position, turn: GM.turn, reason: sp.reason || '' }
            };
            if (!Array.isArray(GM.chars)) GM.chars = [];
            createRuntimeCharacter(newChar);
            _spawnedCount++;
            addEB('\u5B98\u5236', '\u3010\u5B9E\u4F53\u5316\u3011' + sp.holderName + '\u5C31\u4EFB' + targetDept.name + sp.position + (sp.reason ? '\uFF08' + sp.reason + '\uFF09' : ''));
            if (GM.qijuHistory) {
              if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({
                turn: GM.turn,
                date: typeof getTSText === 'function' ? getTSText(GM.turn) : '',
                content: '【官制实体】透过推演涉及，' + targetDept.name + sp.position + '之位之任职者' + sp.holderName + '浮出水面。' + (sp.reason || ''),
                category: '\u5B98\u5236'
              });
            }
          });
        }

        // ── 党派议程演进 ──
        if (p1.party_agenda_shift && Array.isArray(p1.party_agenda_shift) && GM.parties) {
          p1.party_agenda_shift.forEach(function(sh) { _tmLandPartyAgenda(sh); });
        }

        // ── 党派分裂 ──
        if (p1.party_splinter && Array.isArray(p1.party_splinter) && GM.parties) {
          p1.party_splinter.forEach(function(sp) {
            if (!sp || !sp.parent || !sp.newName) return;
            var parent = GM.parties.find(function(p){return p.name === sp.parent;});
            if (!parent) return;
            if (GM.parties.some(function(p){return p.name === sp.newName;})) return;
            var newParty = {
              name: sp.newName,
              ideology: sp.ideology || parent.ideology || '',
              leader: '',
              head: '',
              influence: Math.floor((parent.influence||50) * 0.4),
              status: '活跃',
              splinterFrom: parent.name,
              cohesion: 70,
              agenda_history: [{ turn: GM.turn, agenda: '立派', outcome: sp.reason||'' }],
              socialBase: parent.socialBase ? JSON.parse(JSON.stringify(parent.socialBase)) : [],
              memberCount: (sp.members && sp.members.length) || 0,
              description: '自' + parent.name + '分裂，' + (sp.reason||''),
              _createdTurn: GM.turn
            };
            if (sp.newLeader && !_tmSetPartyLeaderCanonical(newParty, sp.newLeader, sp.reason || '党派分裂立首', 'party_splinter.newLeader')) return;
            GM.parties.push(newParty);
            parent.influence = Math.max(5, (parent.influence||50) - 15);
            parent.cohesion = Math.max(10, (parent.cohesion||60) - 15);
            // 迁移成员
            if (Array.isArray(sp.members) && GM.chars) {
              sp.members.forEach(function(nm) {
                var ch = findCharByName(nm);
                if (ch && ch.party === parent.name) ch.party = sp.newName;
              });
            }
            addEB('\u515A\u4E89', '\u3010\u5206\u88C2\u3011' + parent.name + '\u5206\u88C2\u51FA' + sp.newName + (sp.reason ? '\uFF08' + sp.reason + '\uFF09' : ''));
          });
        }

        // ── 党派合流 ──
        if (p1.party_merge && Array.isArray(p1.party_merge) && GM.parties) {
          p1.party_merge.forEach(function(mg) {
            if (!mg || !mg.absorber || !mg.absorbed) return;
            var abs = GM.parties.find(function(p){return p.name === mg.absorber;});
            var absd = GM.parties.find(function(p){return p.name === mg.absorbed;});
            if (!abs || !absd) return;
            abs.influence = Math.min(100, (abs.influence||50) + Math.floor((absd.influence||50) * 0.5));
            abs.memberCount = (abs.memberCount||0) + (absd.memberCount||0);
            absd.mergedWith = abs.name;
            absd.status = '已解散';
            // 迁移成员
            if (GM.chars) GM.chars.forEach(function(c){ if (c.party === absd.name) c.party = abs.name; });
            // 从 parties 中移除被吸收方（旧写法 `|| p.mergedWith` 对刚打标的被吸收方恒真=filter 空转·
            // 已解散党永久留在 parties 参与票权/列表·2026-07-04 审查定罪）
            GM.parties = GM.parties.filter(function(p){return p.name !== absd.name;});
            addEB('\u515A\u4E89', '\u3010\u5408\u6D41\u3011' + absd.name + '\u5E76\u5165' + abs.name + (mg.reason ? '\uFF08' + mg.reason + '\uFF09' : ''));
          });
        }

        // ── 势力继承事件 ──
        if (p1.faction_succession && Array.isArray(p1.faction_succession) && GM.facs) {
          p1.faction_succession.forEach(_tmLandFactionSuccession);
        }

        if (p1.commitment_update && Array.isArray(p1.commitment_update)) {
          if (!(TM && TM.ImperialOrders)) throw new Error('交办核验模块未加载，已停止不安全的完成写回');
          TM.ImperialOrders.updates(GM, p1.commitment_update);
        }

        // #1·帝王治术 court-level 涟漪：本回合问对赏罚的集体后果（滥刑→在京群臣震恐离心·广恩→归心；有界封顶·经 canonical adjustCharacterLoyalty·prompt 已去重）
        if (GM._wdRewardPunish && Array.isArray(GM._wdRewardPunish)) {
          var _ccRp = GM._wdRewardPunish.filter(function(r){ return r && r.turn === GM.turn; });
          if (_ccRp.length) {
            var _ccHarsh = 0, _ccGrace = 0, _ccTargets = {};
            _ccRp.forEach(function(r){ _ccTargets[r.target] = true; if (r.type === 'reward') _ccGrace++; else _ccHarsh += (r.detail === 'imprison' ? 3 : (r.detail === 'cane' || r.detail === 'demote') ? 2 : 1); });
            var _ccDelta = 0, _ccStress = 0, _ccTag = '';
            if (_ccHarsh >= 3) { _ccDelta = -1; _ccStress = 3; _ccTag = '滥刑·群臣自危'; }
            else if (_ccGrace >= 2 && _ccHarsh === 0) { _ccDelta = 1; _ccStress = -2; _ccTag = '广恩·朝堂归心'; }
            if (_ccDelta !== 0) {
              var _ccN = 0;
              (GM.chars || []).forEach(function(c) {
                if (!c || _tmIsPlayerChar(c) || c.alive === false || _ccTargets[c.name]) return;
                if (typeof _wdIsAtCapital === 'function' && !_wdIsAtCapital(c)) return;
                if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(c, _ccDelta, '帝王治术·' + _ccTag, { source:'wendui-court-conduct' });
                else c.loyalty = Math.max(0, Math.min(100, ((typeof c.loyalty === 'number') ? c.loyalty : 50) + _ccDelta));
                if (_ccStress) c.stress = Math.max(0, Math.min(100, (c.stress || 0) + _ccStress));
                _ccN++;
              });
              if (_ccN && typeof addEB === 'function') addEB('朝堂', '帝王治术（' + _ccTag + '）·在京 ' + _ccN + ' 员忠诚' + (_ccDelta > 0 ? '+' : '') + _ccDelta);
            }
          }
        }

        // ④ 朝堂噤声：本回合屡拒忠谏（拒见 warn 求见）→ 在京忠正之臣集体心灰、噤声自保（接 #1 帝王治术涟漪·只伤忠正者·谄佞本不谏）
        if (Array.isArray(GM._wdRefusedCounsel)) {
          var _rcThis = GM._wdRefusedCounsel.filter(function(r){ return r && r.turn === GM.turn; });
          if (_rcThis.length >= 2) {
            var _silN = 0;
            (GM.chars || []).forEach(function(c){
              if (!c || _tmIsPlayerChar(c) || c.alive === false) return;
              if (typeof _wdIsAtCapital === 'function' && !_wdIsAtCapital(c)) return;
              if ((c.loyalty || 50) < 55) return;  // 只忠正之臣会因"进言无用"心灰
              if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(c, -1, '帝屡拒忠谏·群臣噤声自保', { source:'wendui-counsel-chill' });
              else c.loyalty = Math.max(0, Math.min(100, ((typeof c.loyalty === 'number') ? c.loyalty : 50) - 1));
              c.stress = Math.max(0, Math.min(100, (c.stress || 0) + 2));
              _silN++;
            });
            GM._courtSilenced = GM.turn;  // 噤声标记（供求见/进谏意愿参考）
            if (_silN && typeof addEB === 'function') addEB('朝堂', '帝屡拒忠谏（' + _rcThis.length + ' 起）·群臣噤声自保（在京 ' + _silN + ' 忠正之臣离心）');
          }
        }

        // dialogue_commitment_feedback remains distinct from commitment_update.
        // Every sc1q source is reconciled, including sources for which SC1 emitted no feedback.
        var _sc1qCommits = (GM._turnAiResults && GM._turnAiResults.subcall1q && GM._turnAiResults.subcall1q.dialogue_commitments) || [];
        if (_sc1qCommits.length || (p1.dialogue_commitment_feedback || []).length) {
          if (!(TM && TM.ImperialOrders)) throw new Error('交办核验模块未加载');
          TM.ImperialOrders.fromDialogue(GM, _sc1qCommits, p1.dialogue_commitment_feedback || []);
          _dbg('[dialogue_commitment_feedback] applied with source-bound verification');
        }

        // 【sc1q 升级·Q2·修死车道】collective_resolutions(朝议决议)原只进 prompt、从不持久化 → 朝堂决议零跟进问责。
        //   存进 GM._courtResolutions(滚动·带 turn/status)·给决议一个状态之家·可被下回合承接与追责(不像 per-NPC 承诺那样有闭环)。
        try {
          var _q2Res = (GM._turnAiResults && GM._turnAiResults.subcall1q && Array.isArray(GM._turnAiResults.subcall1q.collective_resolutions)) ? GM._turnAiResults.subcall1q.collective_resolutions : [];
          if (_q2Res.length) {
            if (!Array.isArray(GM._courtResolutions)) GM._courtResolutions = [];
            var _q2T = GM.turn || 1;
            _q2Res.forEach(function(r) {
              if (!r || !r.topic || !r.decision) return;
              if (GM._courtResolutions.some(function(e){ return e && e.turn === _q2T && e.topic === String(r.topic).slice(0, 60); })) return;   // 同回合同议题去重(Codex修·MED:比存储的截断版·否则>60字议题一回合重复入两条)
              var _projection = {
                id: 'cr_' + _q2T + '_' + GM._courtResolutions.length,   // 【Q2闭环】稳定 id·供下回合 court_resolution_feedback 匹配
                topic: String(r.topic).slice(0, 60),
                forum: String(r.forum || '').slice(0, 12),
                decision: String(r.decision).slice(0, 120),
                adoptedByEmperor: !!r.adopted_by_emperor,
                requiredActions: Array.isArray(r.required_actions) ? r.required_actions.slice(0, 6).map(function(a){ return String(a).slice(0, 60); }) : [],
                turn: _q2T,
                status: 'pending'
              };
              // 只为带正式号与真布尔的输入保存来源，旧摘要仍照旧；专写还须反查原公开议事正册。
              if (r.adopted_by_emperor===true && r.topic===_projection.topic && r.forum===_projection.forum &&
                  r.decision===_projection.decision && Array.isArray(r.required_actions) &&
                  r.required_actions.length===1 && r.required_actions[0]===_projection.requiredActions[0] &&
                  typeof r.source_court_id==='string' && /^cc3_[0-9]+_[0-9]+$/.test(r.source_court_id)) {
                _projection.sourceCourtId=r.source_court_id;
              }
              GM._courtResolutions.push(_projection);
            });
            if (GM._courtResolutions.length > 40) GM._courtResolutions = GM._courtResolutions.slice(-40);
            _dbg('[sc1q·Q2] 持久化 ' + _q2Res.length + ' 条朝议决议进 GM._courtResolutions');
          }
        } catch(_q2E) { _dbg('[sc1q·Q2] fail:', _q2E); }

        // 【Q2 闭环·消费】court_resolution_feedback:SC1 跟进往期未结朝议决议 → 更新 GM._courtResolutions 状态(resolved/stalled)·让决议问责闭环(原先只持久化无人回读)。
        try {
          if (Array.isArray(p1.court_resolution_feedback) && Array.isArray(GM._courtResolutions)) {
            p1.court_resolution_feedback.forEach(function(fb) {
              if (!fb) return;
              var _cr = null;
              if (fb.id) _cr = GM._courtResolutions.find(function(e){ return e && e.id === fb.id; });
              if (!_cr && fb.topic) {   // id 未回带→按 topic 相似度兜底
                var _ft = String(fb.topic).slice(0, 10);
                _cr = GM._courtResolutions.find(function(e){ return e && (e.status === 'pending' || e.status === 'stalled') && e.topic && (e.topic.indexOf(_ft) >= 0 || String(fb.topic).indexOf(e.topic.slice(0, 10)) >= 0); });
              }
              if (!_cr || (_cr.status !== 'pending' && _cr.status !== 'stalled')) return;
              _tmLandCourtFeedback(_cr,fb);
            });
          }
        } catch(_crfE) { _dbg('[sc1q·Q2 feedback] fail:', _crfE); }

        // 【Q2 闭环·确定性追责】pending/stalled 决议超 _crMaxAge 回合仍无跟进 → 判 lapsed(决而不行·束之高阁)·出事件·避免决议永远悬而不决。
        try {
          if (Array.isArray(GM._courtResolutions) && GM._courtResolutions.length) {
            var _crT = GM.turn || 1;
            var _crMaxAge = (P.conf && P.conf.courtResolutionMaxAge) || 5;
            GM._courtResolutions.forEach(function(e){
              if (!e || (e.status !== 'pending' && e.status !== 'stalled')) return;
              if (_crT - (e.turn || _crT) >= _crMaxAge) {
                e.status = 'lapsed'; e.lapsedTurn = _crT;
                if (typeof addEB === 'function') addEB('朝议·搁置', String(e.topic || '').slice(0, 30) + '·决而不行·束之高阁');
              }
            });
          }
        } catch(_crAgeE) {}

        // ── 起义前兆（酝酿期） ──
        if (p1.revolt_precursor && Array.isArray(p1.revolt_precursor)) {
          _tmEnsurePrecursorBook(GM);
          p1.revolt_precursor.forEach(function(pc) {
            if (!pc || !pc.class || !pc.indicator) return;
            _tmAppendPrecursor(GM,pc);
            // 老前兆自动过期（>15 回合）
            GM._revoltPrecursors = GM._revoltPrecursors.filter(function(p){return GM.turn - p.turn < 15;});
            // 推动 unrestLevels 下降（对应阶层）
            var _cObj = (GM.classes||[]).find(function(c){return c.name === pc.class;});
            _tmApplyPrecursorLevel(_cObj,pc);
            var _indLbl = {famine:'饥荒',landConcentration:'土地兼并',heavyTax:'苛税',corvee:'繁役',officialCorruption:'吏治腐败',propheticOmen:'谶纬异象',secretSociety:'教门密谋'}[pc.indicator] || pc.indicator;
            addEB('\u524D\u5146', '\u3010' + (pc.region||'') + '\u3011' + pc.class + '——' + _indLbl + '(' + (pc.severity||'') + ')' + (pc.detail?'：' + pc.detail.slice(0,80):''));
          });
        }

        // ── 阶层起义爆发 ──
        // 民变重做·民2b（同志 11-14 定）：落在本朝一州的并进民变案（TM.RevoltCases.riseFromAI）——该州有案当「起」、没案立案并起，
        //   首领、骨干按 AI 给的名字先在档里找，找不到用这名字按出身新生；人数按户口算，不取 AI 报的兵数；游击不挂战事。
        //   之后的剿、抚、自散、成势都在民变案那一套里（tm-revolt-band.js）。
        // 11-21 删旧（同志「按你推荐来」）：落不到本朝州县的（别家境内、地名对不上），首领是在任官员、将帅、宗室、别家人的，
        //   民族、边疆、宗室起事的，不再记进旧账 GM._activeRevolts（旧账连同 revolt_update 删了），记一笔写回落空。
        //   兵变、割据、土司起事不是民变：推演照通用的 faction_create（领袖须是档里在世的人）＋ map_changes 易主＋ army_changes 写。
        if (p1.class_revolt && Array.isArray(p1.class_revolt)) {
          p1.class_revolt.forEach(function(rv) {
            if (!rv) return;
            var _rise = null;
            if (typeof TM !== 'undefined' && TM.RevoltCases && typeof TM.RevoltCases.riseFromAI === 'function') {
              try {
                _rise = TM.RevoltCases.riseFromAI(GM, {
                  by: 'class_revolt', region: rv.region, leaderName: rv.leaderName, secondaryLeaders: rv.secondaryLeaders,
                  className: rv.class, ideology: rv.ideology, organizationType: rv.organizationType, religiousSect: rv.religiousSect,
                  slogan: rv.slogan, demands: rv.demands, historicalArchetype: rv.historicalArchetype, reason: rv.reason
                });
              } catch (_riseE) {
                _rise = null;
                (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_riseE, 'endturn] class_revolt riseFromAI:') : console.warn('[endturn] class_revolt riseFromAI:', _riseE);
              }
            }
            if (_rise && (_rise.landed || _rise.already)) {
              if (_rise.landed) {
                var _rCls = rv.class && Array.isArray(GM.classes) ? GM.classes.find(function(c){return c.name === rv.class;}) : null;
                if (_rCls) {
                  if (!Array.isArray(_rCls.leaders)) _rCls.leaders = [];
                  if (_rCls.leaders.indexOf(_rise.leaderName) < 0) _rCls.leaders.push(_rise.leaderName);
                }
                if (Array.isArray(GM._revoltPrecursors)) {
                  GM._revoltPrecursors = GM._revoltPrecursors.filter(function(pc){return !(pc.class === rv.class && pc.region === rv.region);});
                }
              }
              return;
            }
            _tmRecordSemanticFailure('class_revolt', String(rv.leaderName || rv.region || ''), (_rise && _rise.why) ? String(_rise.why) : 'revolt cases unavailable');
          });
        }

        // ── 民变案的各股（民变重做·收口，同志 11-15「民变是治理的一部分」）──
        //   剿平、受抚、自散由推演判，按编号落到这一股（TM.RevoltBand.conclude）：首领去向取它给的 leaderFate（没给当脱身），
        //   剿平的接皇威（平乱），人数在过回合 6.1455 善后。下面三段原先还管旧账 GM._activeRevolts，那半 11-21 删旧时删了。
        //   交战照常走 battleResult（这股的军在军册里）；剿而未平（partial/stalemate/defeat）不在这里记。
        var _bandConclude = function(id, status, extra) {
          if (!id || typeof TM === 'undefined' || !TM.RevoltBand || typeof TM.RevoltBand.conclude !== 'function') return null;
          var _bd = null;
          try { _bd = TM.RevoltBand.conclude(GM, Object.assign({ revoltId: id, status: status, endedBy: 'ai' }, extra || {})); }
          catch (_bdE) { _bd = null; (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_bdE, 'endturn] revolt band conclude:') : console.warn('[endturn] revolt band conclude:', _bdE); }
          return _bd && _bd.handled ? _bd : null;
        };
        var _bandQiju = function(tag, text, narrative) {
          if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({ turn: GM.turn, date: typeof getTSText==='function'?getTSText(GM.turn):'', content: '【' + tag + '】' + text + '。' + (narrative || ''), category: '起义' });
        };

        // ── 剿平（民变案的一股；旧账 GM._activeRevolts 那半 11-21 删旧时删了）──
        //   victory 才了结；剿而未平（partial/stalemate/defeat）不在这里记，交战照常写 battleResult
        if (p1.revolt_suppress && Array.isArray(p1.revolt_suppress)) {
          p1.revolt_suppress.forEach(function(sp) {
            if (!sp || !sp.revoltId || sp.outcome !== 'victory') return;
            var _bdS = _bandConclude(sp.revoltId, 'suppressed', { by: sp.suppressor, leaderFate: sp.leaderFate });
            if (_bdS) _bandQiju('镇压', (sp.suppressor || '官军') + '剿平' + _bdS.leaderName + '一股', sp.narrative);
            else _tmRecordSemanticFailure('revolt_suppress', String(sp.revoltId), 'no ongoing revolt band with this id');
          });
        }

        // ── 受抚（民变案的一股）：首领与骨干归顺朝廷——照旧账招安同一个办法，归入玩家势力、忠诚 45；
        //   授什么官、赏多少走 office_changes、fiscal_adjustments。拒抚、分化没有可落的账，不记（这股照旧在）
        if (p1.revolt_amnesty && Array.isArray(p1.revolt_amnesty)) {
          p1.revolt_amnesty.forEach(function(am) {
            if (!am || !am.revoltId || am.outcome !== 'accepted') return;
            var _bdA = _bandConclude(am.revoltId, 'appeased', { by: am.envoy });
            if (!_bdA) { _tmRecordSemanticFailure('revolt_amnesty', String(am.revoltId), 'no ongoing revolt band with this id'); return; }
            var _bdNames = Array.isArray(am.acceptedLeaders) && am.acceptedLeaders.length ? am.acceptedLeaders : [_bdA.leaderName];
            _bdNames.forEach(function(nm) {
              var _ch = findCharByName(nm);
              if (!_ch || _ch.alive === false) return;
              var _pi = (typeof TM !== 'undefined' && TM.Player && typeof TM.Player.getInfo === 'function') ? TM.Player.getInfo() : ((GM.playerInfo && typeof GM.playerInfo === 'object') ? GM.playerInfo : {});
              var _nf = _pi.factionName || _ch.faction;
              if (_nf !== _ch.faction && typeof TM !== 'undefined' && TM.FactionMembership && typeof TM.FactionMembership.assignChar === 'function') TM.FactionMembership.assignChar(_ch, _nf, { reason: '招安归附' });
              _tmApplyLoyaltySet(_ch, 45, '招安归附', 'revolt-amnesty-accepted');
              _ch._cooptedTurn = GM.turn;
            });
            _bandQiju('招安', (am.envoy || '朝廷') + '抚' + _bdA.leaderName + '一股，受抚' + (am.terms ? '；条件：' + String(am.terms).slice(0, 60) : ''), am.narrative);
          });
        }

        // ── 自散、建政名号（民变案的一股）──
        //   dissolved：这股自行溃散；toFaction：只记下推演起的名号，这股的军攻下城才立成势力（同志 11-15「攻下一座城就算成势」，
        //   tm-revolt-band.js 成势）。旧账那半（并入他部、招安编入、改朝换代、直接立势力）11-21 删旧时删了：割据立国照通用的 faction_create 写
        if (p1.revolt_transform && Array.isArray(p1.revolt_transform)) {
          p1.revolt_transform.forEach(function(tr) {
            if (!tr || !tr.revoltId) return;
            if (tr.transformType === 'dissolved') {
              var _bdT = _bandConclude(tr.revoltId, 'dispersed', {});
              if (_bdT) { _bandQiju('起义', _bdT.leaderName + '一股自行溃散', tr.narrative); return; }
            } else if (tr.transformType === 'toFaction' && typeof TM !== 'undefined' && TM.RevoltBand && typeof TM.RevoltBand.nameHint === 'function') {
              if (TM.RevoltBand.nameHint(GM, tr.revoltId, tr.newFactionName).handled) return;
            }
            _tmRecordSemanticFailure('revolt_transform', String(tr.revoltId), 'not applicable: ' + String(tr.transformType || ''));
          });
        }

        // ── 被俘之人放还（同志 11-22「按你推荐来」甲）：推演判谁回来、怎么回来（ransom 赎还／release 放还／escape 逃归／rescue 救回），
        //   逐条调抽出的那段（_tmLandCaptiveRelease：落账只走 TM.CaptiveCourt.release）；落不成的记写回落空
        if (p1.captive_release && Array.isArray(p1.captive_release)) p1.captive_release.forEach(function(cr) { _tmLandCaptiveRelease(cr); });

        // ── 新群体形成：先建阶层再建党派，共用与 Agent/校准一致的写口 ──
        if ((p1.party_create && p1.party_create.length) || (p1.class_emerge && p1.class_emerge.length)) {
          if (!(TM && TM.SocialFormation)) throw new Error('新群体登记模块未加载，未虚报创建');
          TM.SocialFormation.apply(GM, p1, {source:'endturn.social-formation'});
        }

        // ── 党派覆灭 ──
        if (p1.party_dissolve && Array.isArray(p1.party_dissolve) && GM.parties) {
          p1.party_dissolve.forEach(function(pd) {
            if (!pd || !pd.name) return;
            var pObj = GM.parties.find(function(p){return p.name === pd.name;});
            if (!pObj) return;
            pObj.status = '已解散';
            pObj._dissolvedTurn = GM.turn;
            pObj._dissolveCause = pd.cause;
            // 成员去向
            if (GM.chars) {
              GM.chars.filter(function(c){return c.party === pd.name;}).forEach(function(c) {
                c.party = '';
                c.partyRank = '';
                c._formerParty = pd.name;
                // 按 fatePerMember 调整状态
                if (pd.cause === 'liquidated' || pd.cause === 'leaderKilled') {
                  _tmApplyLoyaltyDelta(c, -20, '\u515A\u6D3E\u88AB\u6E05\u7B97', 'party-dissolve-liquidated');
                  c.stress = Math.min(100, (c.stress||0) + 25);
                }
                if (typeof NpcMemorySystem !== 'undefined') {
                  var _emo = pd.cause === 'liquidated' ? '恨' : pd.cause === 'leaderKilled' ? '悲' : '忧';
                  NpcMemorySystem.remember(c.name, pd.name + '被' + (pd.cause||'解散') + '——' + (pd.fatePerMember||''), _emo, 7);
                }
              });
            }
            // 从列表中移除（保留 _dissolvedTurn 供历史追溯）
            GM.parties = GM.parties.filter(function(p){return p.name !== pd.name;});
            var _cLbl = {banned:'被查禁',liquidated:'被肃清',faded:'自然消亡',leaderKilled:'领袖被杀而散',absorbed:'被吞并'}[pd.cause] || pd.cause || '覆灭';
            addEB('党争', '【党派覆灭】' + pd.name + _cLbl + (pd.perpetrator?'（' + pd.perpetrator + '主使）':'') + (pd.reason?'：' + pd.reason:''));
            if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({ turn: GM.turn, date: typeof getTSText==='function'?getTSText(GM.turn):'', content: '【党派覆灭】' + pd.name + _cLbl + '。' + (pd.reason||''), category: '党派' });
          });
        }

        // ── 势力新建 ──
        if (p1.faction_create && Array.isArray(p1.faction_create)) {
          if (!Array.isArray(GM.facs)) GM.facs = [];
          p1.faction_create.forEach(function(fc) { var r = _tmLandFactionCreate(fc); if (r !== true) _tmRecordSemanticFailure('faction_create', fc.name, r); });
        }

        // 当前世界拥有地图；错误交回回合事务，不得吞掉后继续提交。
        if(p1.map_changes) {
          if (typeof applyAIMapChanges !== 'function') throw new Error('地图变更模块未加载，本回合未能完成写入');
          ctx.apply.mapChanges = applyAIMapChanges(p1, GM.mapData || GM.map);
        }

        // ── 势力覆灭 ──
        if (p1.faction_dissolve && Array.isArray(p1.faction_dissolve) && GM.facs) {
          p1.faction_dissolve.forEach(function(fd) { var r = _tmLandFactionDissolve(fd); if (r !== true) _tmRecordSemanticFailure('faction_dissolve', fd.name, r === undefined ? '玩家一方受保护' : r); });
        }

        // 新阶层已在新群体形成写口处理；此处继续处理消亡与关系。

        // ── 阶层消亡 ──
        if (p1.class_dissolve && Array.isArray(p1.class_dissolve) && GM.classes) {
          p1.class_dissolve.forEach(function(cd) {
            if (!cd || !cd.name) return;
            var cObj = GM.classes.find(function(c){return c.name === cd.name;});
            if (!cObj) return;
            cObj._dissolvedTurn = GM.turn;
            cObj._dissolveCause = cd.cause;
            // 成员流向：character.class 迁移
            if (GM.chars) {
              GM.chars.filter(function(c){return c.class === cd.name;}).forEach(function(c) {
                c._formerClass = cd.name;
                c.class = cd.successorClass || '';
                if (typeof NpcMemorySystem !== 'undefined') {
                  NpcMemorySystem.remember(c.name, cd.name + '消亡：' + (cd.cause||'') + '——' + (cd.membersFate||''), '忧', 6);
                }
              });
            }
            // 依赖该阶层的党派 socialBase 清理
            if (Array.isArray(GM.parties)) {
              GM.parties.forEach(function(p) {
                if (Array.isArray(p.socialBase)) p.socialBase = p.socialBase.filter(function(sb){return sb.class !== cd.name;});
              });
            }
            // 从 classes 移除
            GM.classes = GM.classes.filter(function(c){return c.name !== cd.name;});
            var _ccLbl = {abolished:'被法令废除',assimilated:'被吸收融合',extincted:'衰落消亡',replaced:'被新阶层取代'}[cd.cause] || cd.cause || '消亡';
            addEB('\u9636\u5C42', '\u3010\u9636\u5C42\u6D88\u4EA1\u3011' + cd.name + _ccLbl + (cd.successorClass?'\uFF08\u7EE7\u4EFB\uFF1A' + cd.successorClass + '\uFF09':'') + (cd.membersFate?'\u2014\u2014\u6210\u5458:' + cd.membersFate:'') + (cd.reason?'\uFF1A' + cd.reason:''));
            if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({ turn: GM.turn, date: typeof getTSText==='function'?getTSText(GM.turn):'', content: '\u3010\u9636\u5C42\u6D88\u4EA1\u3011' + cd.name + _ccLbl + '\u3002' + (cd.reason||''), category: '\u9636\u5C42' });
          });
        }

        // ── 势力关系动态变化 ──
        if (TM && TM.ClassEngine && typeof TM.ClassEngine.finalizeTurn === 'function') {
          try {
            TM.ClassEngine.finalizeTurn(GM, p1, { turn: GM.turn, source: 'endturn-ai-infer' });
          } catch(_clsFinalizeE) {
            (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_clsFinalizeE, 'endturn] class finalize:') : console.warn('[endturn] class finalize:', _clsFinalizeE);
          }
        }

        if (p1.faction_relation_shift && Array.isArray(p1.faction_relation_shift)) {
          p1.faction_relation_shift.forEach(function(rs) { _tmLandRelationOnce(rs,relationActions,'faction_relation_shift',false); });
        }

        // 官制活化 Slice④ 改制裁定 pass：拟制满一回合→裁定（开关 officeReformAdjudicationEnabled·默认关零回归）
        if (typeof officeFlagOn === 'function' && officeFlagOn('officeReformAdjudicationEnabled') && typeof adjudicatePendingReforms === 'function') {
          try { adjudicatePendingReforms(GM, { aiVerdicts: (p1 && p1.reform_verdicts) || null }); } catch (_arpE) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_arpE, 'apply] reform adjudicate:') : console.warn('[apply] reform adjudicate:', _arpE); }
        }
        // 处理官制变动（AI可任命/罢免官员）
        if (p1.office_changes && Array.isArray(p1.office_changes) && p1.office_changes.length) {
          if (GM.officeTree == null && window.TM && TM.OfficeCreation && p1.office_changes.some(function(oc){return TM.OfficeCreation.isCreation(oc);})) GM.officeTree = [];
          if (!Array.isArray(GM.officeTree)) throw new Error('官制名册结构无效');
          if (window.TM && TM.OfficeCreation) p1.office_changes = p1.office_changes.map(function (oc) { return TM.OfficeCreation.normalize(oc) || oc; });
          // 官制活化 Slice④ 拟制态捕获：adjudication 开时·reform oc 入队(拟制中)·不即落·关则原样(3340 即落·零回归)
          if (typeof officeFlagOn === 'function' && officeFlagOn('officeReformAdjudicationEnabled') && typeof enqueuePendingReform === 'function') {
            p1.office_changes = p1.office_changes.filter(function (oc) { if (oc && oc.action === 'reform' && oc.reformDetail) { enqueuePendingReform(GM, oc); return false; } return true; });
          }
          var _officeMoveExitMap = _tmBuildOfficeMoveExitMap(GM, p1);
          p1.office_changes.forEach(function(oc) {
            if (!oc || typeof oc !== 'object') return;
            if (window.TM && TM.OfficeCreation && TM.OfficeCreation.isCreation(oc)) {
              var _createdOffice = typeof applyReformToTree === 'function' ? applyReformToTree(GM, oc) : { applied: false, summary: '官制创建入口未加载' };
              addEB(_createdOffice.applied ? '官制改革' : (_createdOffice.unchanged ? '官制核对' : '官制未施行'), _createdOffice.summary);
              if (!_createdOffice.applied && !_createdOffice.unchanged && typeof _tmRecordSemanticFailure === 'function') _tmRecordSemanticFailure('office_creation', oc.newDept || oc.dept || '', _createdOffice.summary);
              return;
            }
            if (!oc.dept || !oc.position || !oc.action) return;
            var _ocMatchedTree = false; // 单一真相源:树是否精确匹配·未匹配则回退写人物 officialTitle
            // 单一真相源·robust 解析:AI 官衔常啰嗦(如"内阁首辅·建极殿大学士"·树座名"首辅·建极殿大学士"),
            //   精确相等对不上→旧任职者不让位、新官溢出编制外(ghost 病)。先解析到正座·使任免可靠落座。
            var _ocSeat = null;
            if (/^(appoint|dismiss|promote|demote|transfer)$/.test(oc.action) && typeof _offResolveSeat === 'function') {
              try { _ocSeat = _offResolveSeat(oc.dept, oc.position); } catch (_ocResErr) {}
            }
            // 遍历官制树查找匹配的部门和职位
            (function walkTree(nodes) {
              nodes.forEach(function(node) {
                if (node.positions) {
                  node.positions.forEach(function(pos) {
                    var _ocMatchPos = _ocSeat ? (node === _ocSeat.node && pos === _ocSeat.pos) : (node.name === oc.dept && pos.name === oc.position);
                    if (_ocMatchPos) {
                      _ocMatchedTree = true;
                      if (oc.action === 'appoint' && oc.person) {
                        var oldHolder = pos.holder || '';
                        // 新模型：把旧 holder 转成占位再把新 holder 填入
                        if (oldHolder && oldHolder !== oc.person && typeof _offDismissPerson === 'function') _offDismissPerson(pos, oldHolder);
                        if (typeof _offAppointPerson === 'function') _offAppointPerson(pos, oc.person);
                        else pos.holder = oc.person;
                        // 记录继任方式到事件（让叙事更准确）
                        var _succDesc = '';
                        if (pos.succession) {
                          var _succMap = {appointment:'\u6D41\u5B98\u4EFB\u547D',hereditary:'\u4E16\u88AD\u7EE7\u4EFB',examination:'\u79D1\u4E3E\u9009\u62D4',military:'\u519B\u529F\u6388\u804C',recommendation:'\u4E3E\u8350\u4EFB\u7528'};
                          _succDesc = _succMap[pos.succession] ? '(\u4EE5' + _succMap[pos.succession] + ')' : '';
                        }
                        addEB('\u4EFB\u547D', oc.person + _succDesc + '\u4EFB' + oc.dept + oc.position + (oc.reason ? '(' + oc.reason + ')' : ''));
                        var ch = findCharByName(oc.person);
                        if (ch) {
                          _tmApplyLoyaltyDelta(ch, 5, '\u83B7\u4EFB\u5B98\u804C', 'office-change-appoint');
                          if (typeof _offIsConcurrentAppointment === 'function' && _offIsConcurrentAppointment(oc, oc.position)) {
                            _offAddCharOfficeTitle(ch, pos.name, {concurrent:true});
                          } else {
                            ch.officialTitle = _ocSeat ? pos.name : oc.position;
                            ch.title = _ocSeat ? pos.name : (oc.dept + oc.position);
                          }
                          // 举主追踪——从reason中提取"由某某举荐"
                          if (oc.reason) {
                            var _jzMatch = (oc.reason||'').match(/由(.{1,6})举荐|(.{1,6})推荐/);
                            if (_jzMatch) {
                              ch._recommendedBy = _jzMatch[1] || _jzMatch[2];
                              ch._recommendTurn = GM.turn;
                            }
                          }
                          if (typeof recordCharacterArc === 'function') recordCharacterArc(oc.person, 'appointment', '\u4EFB' + oc.dept + oc.position);
                          if (typeof CorruptionEngine !== 'undefined' && CorruptionEngine.markAsRecentAppointment) {
                            CorruptionEngine.markAsRecentAppointment(ch);
                          }
                          if (window.TM && TM.OfficeTenure && typeof TM.OfficeTenure.notifyOfficeChange === 'function') {
                            TM.OfficeTenure.notifyOfficeChange(GM, ch, { kind: 'appointment', positionId: pos.id || '', organizationId: node.id || node.organizationId || '', appointmentId: pos.appointmentId || '', intent: '任职已有变化', content: '官署通知：你已被任用' + oc.dept + oc.position + '，请按收到的现行安排重新考虑后续。' });
                          }
                        }
                        // 单一真相源·让位:仅单编制座位自动腾退被顶替的现任(多编制靠 vacancy 容纳)·robust 按座撤衔治 ghost
                        var _estab1 = (pos.establishedCount || pos.headCount || 1) <= 1;
                        if (_estab1 && oldHolder && oldHolder !== oc.person) {
                          var _oldCh = findCharByName(oldHolder);
                          if (_oldCh && typeof _offVacateCharFromSeat === 'function') {
                            if (_offVacateCharFromSeat(_oldCh, node.name, pos.name)) addEB('去位', oldHolder + '去' + node.name + pos.name + '（由' + oc.person + '接任）');
                          } else if (_oldCh && _oldCh.officialTitle === oc.position) { _oldCh.officialTitle = ''; _oldCh.title = ''; }
                        }
                        // 同步PostSystem（如果有对应post）
                        if (typeof PostTransfer !== 'undefined' && GM.postSystem && GM.postSystem.posts) {
                          var _mp = GM.postSystem.posts.find(function(p) { return p.name === oc.position || p.name === oc.dept + oc.position; });
                          if (_mp && oc.person) PostTransfer.seat(_mp.id, oc.person, 'AI\u63A8\u6F14');
                        }
                        // 同步行政区划主官：只同步和这个座对得上的那一个区划（2026-11-17，对法见 _tmSeatMatchesDivision）
                        if (GM.adminHierarchy) {
                          var _govDivs = _tmDivisionsForSeat(GM, pos.name, node.name);
                          if (_govDivs.length === 1) {
                            _govDivs[0].governor = oc.person;
                            if (GM.provinceStats && GM.provinceStats[_govDivs[0].name]) GM.provinceStats[_govDivs[0].name].governor = oc.person;
                          }
                        }
                      } else if (oc.action === 'promote' && pos.holder) {
                        // 晋升——品级提升，可能调任新职
                        if (oc.newRank) pos.rank = oc.newRank;
                        addEB('晋升', pos.holder + '晋升' + (oc.newRank||'') + (oc.reason ? '（' + oc.reason + '）' : ''));
                        var _pch = findCharByName(pos.holder);
                        if (_pch) {
                          _tmApplyLoyaltyDelta(_pch, 8, '\u664B\u5347\u5B98\u9636', 'office-change-promote');
                          if (typeof recordCharacterArc === 'function') recordCharacterArc(pos.holder, 'promotion', '晋升' + (oc.newRank||''));
                        }
                        // 如果指定了新职位，执行调任
                        if (oc.newPosition && oc.newDept) {
                          var _transferPerson = pos.holder;
                          if (_transferPerson && typeof _offDismissPerson === 'function') _offDismissPerson(pos, _transferPerson);
                          else pos.holder = ''; // 空出旧位
                          // 查找新职位并任命
                          (function _findNewPos(ns) {
                            ns.forEach(function(nd) {
                              if (nd.name === oc.newDept && nd.positions) {
                                nd.positions.forEach(function(np) {
                                  if (np.name === oc.newPosition) {
                                    // 记录历任
                                    if (!np._history) np._history = [];
                                    if (np.holder) np._history.push({ holder: np.holder, to: GM.turn });
                                    if (typeof _offSeatPersonInPosition === 'function') {
                                      _offSeatPersonInPosition(np, _transferPerson, { replace: true });
                                    } else if (typeof _offAppointPerson === 'function') {
                                      if (np.holder && np.holder !== _transferPerson && typeof _offDismissPerson === 'function') _offDismissPerson(np, np.holder);
                                      _offAppointPerson(np, _transferPerson);
                                    } else {
                                      np.holder = _transferPerson;
                                    }
                                  }
                                });
                              }
                              if (Array.isArray(nd.subs)) _findNewPos(nd.subs);
                            });
                          })(GM.officeTree);
                        }
                      } else if (oc.action === 'demote' && pos.holder) {
                        if (oc.newRank) pos.rank = oc.newRank;
                        addEB('降级', pos.holder + '降为' + (oc.newRank||'') + (oc.reason ? '（' + oc.reason + '）' : ''));
                        var _dch2 = findCharByName(pos.holder);
                        if (_dch2) {
                          _tmApplyLoyaltyDelta(_dch2, -8, '\u964D\u7EA7\u5B98\u9636', 'office-change-demote');
                          _dch2.stress = Math.min(100, (_dch2.stress||0) + 10);
                          if (typeof recordCharacterArc === 'function') recordCharacterArc(pos.holder, 'demotion', '降为' + (oc.newRank||''));
                        }
                      } else if (oc.action === 'transfer' && pos.holder && oc.newDept && oc.newPosition) {
                        var _tPerson = pos.holder;
                        // 记录历任
                        if (!pos._history) pos._history = [];
                        pos._history.push({ holder: _tPerson, to: GM.turn });
                        if (typeof _offDismissPerson === 'function') _offDismissPerson(pos, _tPerson);
                        else pos.holder = '';
                        addEB('调任', _tPerson + '调任' + oc.newDept + oc.newPosition);
                        // 任命到新位
                        (function _findTP(ns2) {
                          ns2.forEach(function(nd2) {
                            if (nd2.name === oc.newDept && nd2.positions) {
                              nd2.positions.forEach(function(np2) {
                                if (np2.name === oc.newPosition) {
                                  if (!np2._history) np2._history = [];
                                  if (np2.holder) np2._history.push({ holder: np2.holder, to: GM.turn });
                                  if (typeof _offSeatPersonInPosition === 'function') {
                                    _offSeatPersonInPosition(np2, _tPerson, { replace: true });
                                  } else if (typeof _offAppointPerson === 'function') {
                                    if (np2.holder && np2.holder !== _tPerson && typeof _offDismissPerson === 'function') _offDismissPerson(np2, np2.holder);
                                    _offAppointPerson(np2, _tPerson);
                                  } else {
                                    np2.holder = _tPerson;
                                  }
                                }
                              });
                            }
                            if (Array.isArray(nd2.subs)) _findTP(nd2.subs);
                          });
                        })(GM.officeTree);
                        var _tch = findCharByName(_tPerson);
                        if (_tch) {
                          _tch.officialTitle = oc.newPosition;
                          _tch.title = oc.newDept + oc.newPosition;
                          if (typeof recordCharacterArc === 'function') recordCharacterArc(_tPerson, 'transfer', '调任' + oc.newDept + oc.newPosition);
                        }
                      } else if (oc.action === 'evaluate' && pos.holder && oc.evaluator) {
                        // NPC考评——由负责考察的官员执行（带偏见）
                        if (!pos._evaluations) pos._evaluations = [];
                        pos._evaluations.push({
                          turn: GM.turn, evaluator: oc.evaluator,
                          grade: oc.grade || '平庸', comment: oc.comment || '',
                          holder: pos.holder
                        });
                        if (pos._evaluations.length > 10) pos._evaluations.shift();
                        addEB('考评', oc.evaluator + '考评' + pos.holder + '：' + (oc.grade||'') + (oc.comment ? '（' + oc.comment + '）' : ''));
                        // 考评者记忆
                        if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
                          NpcMemorySystem.remember(oc.evaluator, '考评' + pos.holder + '为' + oc.dept + oc.position + '：' + (oc.grade||''), '平', 4);
                          NpcMemorySystem.remember(pos.holder, '被' + oc.evaluator + '考评为' + (oc.grade||''), oc.grade === '失职' ? '怨' : '平', 5);
                        }
                        // 举主连坐——失职考评追溯举主
                        if (oc.grade === '失职') {
                          var _evalCh = findCharByName(pos.holder);
                          if (_evalCh && _evalCh._recommendedBy) {
                            addEB('举主连坐', pos.holder + '考评失职，举主' + _evalCh._recommendedBy + '受牵连（举人不当）');
                            if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
                              NpcMemorySystem.remember(_evalCh._recommendedBy, '所举荐的' + pos.holder + '被评为失职，本人受"举人不当"之责', '忧', 6);
                            }
                            var _jzCh = findCharByName(_evalCh._recommendedBy);
                            if (_jzCh) {
                              _tmApplyLoyaltyDelta(_jzCh, -5, '\u4E3E\u4E3B\u8FDE\u5750', 'office-evaluation-sponsor');
                              _jzCh.stress = Math.min(100, (_jzCh.stress||0) + 8);
                            }
                          }
                        }
                      } else if (oc.action === 'dismiss') {
                        var dismissed = pos.holder;
                        var _pairedMoveExit = dismissed ? _officeMoveExitMap[_tmOfficeDismissKey(oc.dept, oc.position, dismissed)] : null;
                        var _isMoveExit = !!_pairedMoveExit || _tmIsNonPunitiveOfficeExitReason(oc.reason);
                        // 新模型：把该任职者从 actualHolders 移除，留占位
                        if (dismissed && typeof _offDismissPerson === 'function') _offDismissPerson(pos, dismissed);
                        else pos.holder = '';
                        if (dismissed) {
                          addEB(_isMoveExit ? '\u8F6C\u4EFB' : '\u7F62\u514D', dismissed + (_isMoveExit ? '\u5378\u4EFB' : '\u88AB\u514D\u53BB') + oc.dept + oc.position + (oc.reason ? '(' + oc.reason + ')' : ''));
                          var dch = findCharByName(dismissed);
                          if (dch) {
                            // 致仕（退休）vs 罢免——情绪影响不同
                          var _isRetire = (oc.reason||'').indexOf('\u81F4\u4ED5') >= 0 || (oc.reason||'').indexOf('\u9000\u4F11') >= 0 || (oc.reason||'').indexOf('\u4E5E\u9AB8\u9AA8') >= 0 || (oc.reason||'').indexOf('\u8D50\u91D1\u8FD8\u4E61') >= 0;
                          if (_isRetire) {
                            _tmApplyLoyaltyDelta(dch, 5, '\u6069\u51C6\u81F4\u4ED5', 'office-dismiss-retire'); // 恩准致仕→感恩
                            dch.stress = Math.max(0, (dch.stress||0) - 20); // 卸任减压
                            dch._retired = true;
                            dch._retireTurn = GM.turn;
                            addEB('\u81F4\u4ED5', dismissed + '\u6069\u51C6\u81F4\u4ED5\u5F52\u7530' + (oc.reason ? '（' + oc.reason + '）' : ''));
                          } else if (_isMoveExit) {
                            dch.stress = Math.max(0, (dch.stress||0) - 3);
                          } else {
                            _tmApplyLoyaltyDelta(dch, -10, '\u88AB\u514D\u53BB\u5B98\u804C', 'office-dismiss-remove');
                            dch.stress = Math.min(100, (dch.stress||0) + 15);
                          }
                          // 单一真相源:规范卸任·robust 按座撤衔(治啰嗦/简衔精确相等清不掉的 ghost)·回退精确·title 同步剩余主职防误成布衣(症状②)
                          var _dchVacated = false;
                          if (typeof _offVacateCharFromSeat === 'function') _dchVacated = _offVacateCharFromSeat(dch, node.name, pos.name);
                          if (!_dchVacated) {
                            if (_isMoveExit) { if (dch.officialTitle === oc.position) dch.officialTitle = ''; }
                            else if (typeof _offRemoveCharOfficeTitle === 'function') _offRemoveCharOfficeTitle(dch, oc.position);
                            else if (dch.officialTitle === oc.position) dch.officialTitle = '';
                          }
                          if (_isRetire) dch.title = '致仕';
                          else if (!_dchVacated && typeof _offRemoveCharOfficeTitle !== 'function' && !_isMoveExit) dch.title = '';
                          if (typeof recordCharacterArc === 'function') recordCharacterArc(dismissed, _isRetire ? 'retirement' : (_isMoveExit ? 'transfer' : 'dismissal'), (_isRetire ? '\u6069\u51C6\u81F4\u4ED5' : (_isMoveExit ? '\u8F6C\u4EFB\u5378\u804C' : '\u88AB\u514D\u53BB')) + oc.dept + oc.position + (oc.reason ? '：' + oc.reason : ''));
                          if (typeof TM !== 'undefined' && TM.OfficeTenure && typeof TM.OfficeTenure.notifyOfficeChange === 'function') {
                            TM.OfficeTenure.notifyOfficeChange(GM, dch, { kind: 'dismissal', positionId: pos.id || '', organizationId: node.id || node.organizationId || '', intent: '任职已有变化', content: '官署通知：你已离开' + oc.dept + oc.position + '，请按收到的现行安排重新考虑后续。' });
                          }
                          }
                          // 同步PostSystem
                          if (typeof PostTransfer !== 'undefined') PostTransfer.cascadeVacate(dismissed);
                          // 同步行政区划：清除被免职者的governor
                          if (GM.adminHierarchy) {
                            (function _clearAdmGov(ah) {
                              var _aks2 = Object.keys(ah);
                              _aks2.forEach(function(k) {
                                if (!ah[k] || !ah[k].divisions) return;
                                (function _walk2(divs) {
                                  divs.forEach(function(dv) {
                                    if (dv.governor === dismissed) {
                                      dv.governor = '';
                                      if (GM.provinceStats && GM.provinceStats[dv.name]) GM.provinceStats[dv.name].governor = '';
                                    }
                                    if (dv.children) _walk2(dv.children);
                                  });
                                })(ah[k].divisions);
                              });
                            })(GM.adminHierarchy);
                          }
                        }
                      }
                    }
                  });
                }
                if (Array.isArray(node.subs)) walkTree(node.subs);
              });
            })(GM.officeTree);
            // 单一真相源:树无精确匹配的人事变动·仍把意图写入人物 officialTitle(派生据此落座/卸座)·
            //   否则推演叙事显示了官职变化但图志/树都不变(症状③)
            if (!_ocMatchedTree && oc.action === 'appoint' && oc.person) {
              var _ucCh = findCharByName(oc.person);
              if (_ucCh) {
                if (typeof _offAddCharOfficeTitle === 'function') _offAddCharOfficeTitle(_ucCh, oc.position, { concurrent: !!oc.concurrent });
                else _ucCh.officialTitle = oc.position;
                if (!_ucCh.title) _ucCh.title = (oc.dept || '') + oc.position;
                addEB('任命', oc.person + '任' + (oc.dept || '') + oc.position + (oc.reason ? '(' + oc.reason + ')' : ''));
              }
            } else if (!_ocMatchedTree && oc.action === 'dismiss' && oc.person) {
              var _ucCh2 = findCharByName(oc.person);
              if (_ucCh2 && typeof _offRemoveCharOfficeTitle === 'function') {
                _offRemoveCharOfficeTitle(_ucCh2, oc.position);
                addEB('罢免', oc.person + '免去' + (oc.dept || '') + oc.position + (oc.reason ? '(' + oc.reason + ')' : ''));
              }
            }
            // reform动作——在walkTree之外处理（修改树结构）
            if (oc.action === 'reform' && oc.reformDetail) {
              var _rd = oc.reformDetail;
              if (oc.position && (_rd.indexOf('增设') >= 0 || _rd.indexOf('新设') >= 0)) {
                // 增设官职（在指定部门下）——同时填充老字段与新字段
                (function _addPos(ns) {
                  ns.forEach(function(n) {
                    if (n.name === oc.dept) {
                      if (!n.positions) n.positions = [];
                      var _newPos = {
                        name: oc.position, rank: oc.newRank||'', holder: '', desc: oc.reason||'',
                        headCount: 1, actualCount: 0, additionalHolders: [],
                        establishedCount: 1, vacancyCount: 1, actualHolders: []
                      };
                      n.positions.push(_newPos);
                    }
                    if (Array.isArray(n.subs)) _addPos(n.subs);
                  });
                })(GM.officeTree);
                addEB('官制改革', oc.dept + '增设' + oc.position + (oc.reason ? '（' + oc.reason + '）' : ''));
              } else if (!oc.position && (_rd.indexOf('增设') >= 0 || _rd.indexOf('新设') >= 0)) {
                // 增设部门
                if (oc.newDept) {
                  // 增设为某部门的下属
                  (function _addSub(ns) {
                    ns.forEach(function(n) {
                      if (n.name === oc.dept) {
                        if (!Array.isArray(n.subs)) n.subs = [];
                        n.subs.push({ name: oc.newDept, desc: oc.reason||'', positions: [], subs: [], functions: [] });
                      }
                      if (Array.isArray(n.subs)) _addSub(n.subs);
                    });
                  })(GM.officeTree);
                  addEB('官制改革', oc.dept + '下增设' + oc.newDept);
                } else {
                  // 增设顶层部门
                  var _newName = oc.dept || '新设部门';
                  GM.officeTree.push({ name: _newName, desc: oc.reason||'', positions: [], subs: [], functions: [] });
                  addEB('官制改革', '增设' + _newName + (oc.reason ? '（' + oc.reason + '）' : ''));
                }
              } else if (_rd.indexOf('裁撤') >= 0 || _rd.indexOf('废除') >= 0) {
                if (oc.position) {
                  // 裁撤官职
                  (function _delPos(ns) {
                    ns.forEach(function(n) {
                      if (n.name === oc.dept && n.positions) {
                        var _dismissed = n.positions.filter(function(p){ return p.name === oc.position && p.holder; });
                        _dismissed.forEach(function(p) {
                          var dch = findCharByName(p.holder);
                          if (dch) { if (typeof _offVacateCharFromSeat === 'function') _offVacateCharFromSeat(dch, oc.dept, oc.position); else if (typeof _offRemoveCharOfficeTitle === 'function') _offRemoveCharOfficeTitle(dch, oc.position); else { dch.officialTitle = ''; dch.title = ''; } } // 单一真相源:裁撤官职并清兼职数组·否则派生从残留 officialTitles 进编制外幻影
                        });
                        n.positions = n.positions.filter(function(p) { return p.name !== oc.position; });
                      }
                      if (Array.isArray(n.subs)) _delPos(n.subs);
                    });
                  })(GM.officeTree);
                  addEB('官制改革', '裁撤' + oc.dept + oc.position);
                } else {
                  // 裁撤部门
                  GM.officeTree = GM.officeTree.filter(function(d) { return d.name !== oc.dept; });
                  (function _delSub(ns) { if (!Array.isArray(ns)) return; ns.forEach(function(n) { if (Array.isArray(n.subs)) { n.subs = n.subs.filter(function(s) { return s.name !== oc.dept; }); _delSub(n.subs); } }); })(GM.officeTree);
                  addEB('官制改革', '裁撤' + oc.dept + (oc.reason ? '（' + oc.reason + '）' : ''));
                }
              } else if (_rd.indexOf('改名') >= 0 || _rd.indexOf('更名') >= 0) {
                (function _rename(ns) { if (!Array.isArray(ns)) return; ns.forEach(function(n) { if (n.name === oc.dept && oc.newDept) n.name = oc.newDept; if (Array.isArray(n.subs)) _rename(n.subs); }); })(GM.officeTree);
                addEB('官制改革', oc.dept + '更名为' + (oc.newDept||''));
              } else if (_rd.indexOf('合并') >= 0) {
                // 合并：将oc.dept合并入oc.newDept（职位转移）
                var _srcDept = null;
                (function _findSrc(ns) { if (!Array.isArray(ns)) return; ns.forEach(function(n) { if (n.name === oc.dept) _srcDept = n; if (Array.isArray(n.subs)) _findSrc(n.subs); }); })(GM.officeTree);
                if (_srcDept) {
                  (function _findDst(ns) {
                    ns.forEach(function(n) {
                      if (n.name === oc.newDept) {
                        if (!n.positions) n.positions = [];
                        (_srcDept.positions||[]).forEach(function(p) { n.positions.push(p); });
                        if (!Array.isArray(n.subs)) n.subs = [];
                        (Array.isArray(_srcDept.subs) ? _srcDept.subs : []).forEach(function(s) { n.subs.push(s); });
                      }
                      if (Array.isArray(n.subs)) _findDst(n.subs);
                    });
                  })(GM.officeTree);
                  // 删除源部门
                  GM.officeTree = GM.officeTree.filter(function(d) { return d.name !== oc.dept; });
                  (function _delMerged(ns) { if (!Array.isArray(ns)) return; ns.forEach(function(n) { if (Array.isArray(n.subs)) { n.subs = n.subs.filter(function(s) { return s.name !== oc.dept; }); _delMerged(n.subs); } }); })(GM.officeTree);
                  addEB('官制改革', oc.dept + '并入' + oc.newDept);
                }
              } else if (_rd.indexOf('拆分') >= 0 && Array.isArray(oc.splitInto) && oc.splitInto.length > 0) {
                // 拆分：将 oc.dept 按 splitInto 分成多个新部门；原部门的 positions 按 splitInto 指定的 positions 分配
                var _splitSrc = null, _splitParent = null;
                (function _findSp(ns, parent) {
                  ns.forEach(function(n) {
                    if (n.name === oc.dept) { _splitSrc = n; _splitParent = parent; }
                    if (Array.isArray(n.subs)) _findSp(n.subs, n);
                  });
                })(GM.officeTree, null);
                if (_splitSrc) {
                  var _splitSiblings = _splitParent ? _splitParent.subs : GM.officeTree;
                  var _srcIdx = _splitSiblings.indexOf(_splitSrc);
                  var _newDepts = oc.splitInto.map(function(info) {
                    var posList = Array.isArray(info.positions) ? info.positions : [];
                    // 从源部门摘取匹配 positions（按 name）
                    var takenPos = [];
                    posList.forEach(function(pn) {
                      var pname = typeof pn === 'string' ? pn : (pn && pn.name);
                      if (!pname) return;
                      var idx = (_splitSrc.positions||[]).findIndex(function(p){return p.name===pname;});
                      if (idx >= 0) { takenPos.push(_splitSrc.positions[idx]); _splitSrc.positions.splice(idx,1); }
                    });
                    return { name: info.name || '新部门', desc: info.desc || '', positions: takenPos, subs: [], functions: info.functions || [] };
                  });
                  // 未分配的 positions 追加到第一个新部门
                  if (_splitSrc.positions && _splitSrc.positions.length > 0 && _newDepts.length > 0) {
                    _newDepts[0].positions = _newDepts[0].positions.concat(_splitSrc.positions);
                  }
                  // 替换：移除原部门，插入新部门
                  _splitSiblings.splice.apply(_splitSiblings, [_srcIdx, 1].concat(_newDepts));
                  addEB('官制改革', oc.dept + '拆分为' + _newDepts.map(function(d){return d.name;}).join('、'));
                }
              } else if (_rd.indexOf('改制') >= 0 && Array.isArray(oc.restructurePlan) && oc.restructurePlan.length > 0) {
                // 改制：执行一揽子原子动作，每项是一个 reform 子命令 {action, dept, position, newDept, ...}
                var _restructureCount = 0;
                oc.restructurePlan.forEach(function(atom) {
                  if (!atom || !atom.action) return;
                  var subOC = {
                    dept: atom.dept, position: atom.position,
                    newDept: atom.newDept, newPosition: atom.newPosition,
                    newRank: atom.newRank,
                    reason: atom.reason || oc.reason || '改制',
                    action: 'reform',
                    reformDetail: atom.action,
                    splitInto: atom.splitInto,
                    intoDept: atom.intoDept
                  };
                  // 复用本分支处理逻辑——简化起见用 addEB 日志（实际结构变更依赖下一 oc 迭代）
                  // 直接调用自身分支不方便，这里做常见原子动作的内联处理
                  if (atom.action === '增设' && subOC.position && subOC.dept) {
                    (function _ap(ns) { ns.forEach(function(n) {
                      if (n.name === subOC.dept) {
                        if (!n.positions) n.positions = [];
                        n.positions.push({
                          name: subOC.position, rank: subOC.newRank||'', holder: '', desc: subOC.reason||'',
                          headCount: 1, actualCount: 0, additionalHolders: [],
                          establishedCount: 1, vacancyCount: 1, actualHolders: []
                        });
                      }
                      if (Array.isArray(n.subs)) _ap(n.subs);
                    }); })(GM.officeTree);
                    _restructureCount++;
                  } else if (atom.action === '裁撤' && subOC.position && subOC.dept) {
                    (function _dp(ns) { if (!Array.isArray(ns)) return; ns.forEach(function(n) { if (n.name === subOC.dept && n.positions) n.positions = n.positions.filter(function(p) { return p.name !== subOC.position; }); if (Array.isArray(n.subs)) _dp(n.subs); }); })(GM.officeTree);
                    _restructureCount++;
                  } else if (atom.action === '改名' && subOC.dept && subOC.newDept) {
                    (function _rn(ns) { if (!Array.isArray(ns)) return; ns.forEach(function(n) { if (n.name === subOC.dept) n.name = subOC.newDept; if (Array.isArray(n.subs)) _rn(n.subs); }); })(GM.officeTree);
                    _restructureCount++;
                  }
                });
                addEB('官制改革', '【改制】' + (oc.reason||'') + '——执行' + _restructureCount + '项原子变更');
              }
              _dbg('[office_reform] ' + _rd + ' ' + (oc.dept||''));
            }
            // 任命/免职时记录历任
            if ((oc.action === 'appoint' || oc.action === 'dismiss') && oc.dept && oc.position) {
              (function _recHistory(ns) {
                ns.forEach(function(n) {
                  if (n.name === oc.dept && n.positions) {
                    n.positions.forEach(function(p) {
                      if (p.name === oc.position) {
                        if (!p._history) p._history = [];
                        if (oc.action === 'dismiss' && oc.person) {
                          p._history.push({ holder: oc.person, to: GM.turn, reason: oc.reason||'' });
                        } else if (oc.action === 'appoint' && oc.person) {
                          p._history.push({ holder: oc.person, from: GM.turn });
                        }
                        if (p._history.length > 20) p._history = p._history.slice(-20);
                      }
                    });
                  }
                  if (Array.isArray(n.subs)) _recHistory(n.subs);
                });
              })(GM.officeTree);
            }
          });
        }

        // ── 官制树确定性任命·过回合权威落地：不再只改官衔后就宣布已办。先同步，等写回结束再逐座核对。
        var _officeSyncFailed = false;
        try {
          if (typeof _offSyncHoldersFromChars === 'function') {
            var _officeSync = _offSyncHoldersFromChars({ force:true });
            _officeSyncFailed = !_officeSync || !_officeSync.ok;
          } else _officeSyncFailed = true;
        } catch (_syncError) {
          _officeSyncFailed = true;
          _tmRecordSemanticFailure('office_sync', '', _syncError.message || '官制名册同步失败');
        }

        // 处理部门聚合事件（双层模型）
        if (p1.office_aggregate && Array.isArray(p1.office_aggregate) && GM.officeTree) {
          p1.office_aggregate.forEach(function(oa) {
            if (!oa.dept) return;
            // 找到对应部门
            var _targetDept = null;
            (function _fd(ns) { if (!Array.isArray(ns)) return; ns.forEach(function(n) { if (n.name === oa.dept) _targetDept = n; if (Array.isArray(n.subs)) _fd(n.subs); }); })(GM.officeTree);
            if (!_targetDept) return;
            // actualCount变动（递补/离职）
            if (oa.actualCount_delta) {
              var delta = parseInt(oa.actualCount_delta) || 0;
              // 分摊到各职位的actualCount
              (_targetDept.positions||[]).forEach(function(p) {
                if (typeof _offMigratePosition === 'function') _offMigratePosition(p);
                if (delta > 0 && (p.actualCount||0) < (p.headCount||1)) {
                  var canAdd = Math.min(delta, (p.headCount||1) - (p.actualCount||0));
                  p.actualCount = (p.actualCount||0) + canAdd;
                  // 新模型同步：递补增加占位，减少 vacancyCount
                  if (!Array.isArray(p.actualHolders)) p.actualHolders = [];
                  for (var _ai = 0; _ai < canAdd; _ai++) {
                    p.actualHolders.push({ name:'', generated:false, placeholderId:'ph_'+Math.random().toString(36).slice(2,8), filledTurn: GM.turn });
                  }
                  p.vacancyCount = Math.max(0, (p.establishedCount||p.headCount||1) - p.actualCount);
                  delta -= canAdd;
                } else if (delta < 0 && (p.actualCount||0) > _offMaterializedCount(p)) {
                  var canRemove = Math.min(-delta, (p.actualCount||0) - _offMaterializedCount(p));
                  p.actualCount = (p.actualCount||0) - canRemove;
                  // 新模型同步：移除占位（仅 generated:false 的），增加 vacancyCount
                  if (Array.isArray(p.actualHolders)) {
                    for (var _ri = 0; _ri < canRemove; _ri++) {
                      var _phIdx = p.actualHolders.findIndex(function(h){return h && h.generated===false;});
                      if (_phIdx >= 0) p.actualHolders.splice(_phIdx, 1);
                    }
                  }
                  p.vacancyCount = Math.max(0, (p.establishedCount||p.headCount||1) - p.actualCount);
                  delta += canRemove;
                }
              });
              if (delta > 0) addEB('官制', oa.dept + '递补' + delta + '人');
              else if (delta < 0) addEB('官制', oa.dept + '减员' + Math.abs(delta) + '人');
            }
            // 考评摘要（存入部门级别）
            if (oa.evaluation_summary) {
              if (!_targetDept._evalHistory) _targetDept._evalHistory = [];
              _targetDept._evalHistory.push({ turn: GM.turn, summary: oa.evaluation_summary });
              if (_targetDept._evalHistory.length > 5) _targetDept._evalHistory.shift();
              // 具象角色的考评同步到position._evaluations
              var _namedAll = [].concat(oa.evaluation_summary.named_excellent||[], oa.evaluation_summary.named_good||[], oa.evaluation_summary.named_average||[], oa.evaluation_summary.named_poor||[]);
              _namedAll.forEach(function(name) {
                var _grade = (oa.evaluation_summary.named_excellent||[]).indexOf(name) >= 0 ? '卓越' :
                             (oa.evaluation_summary.named_good||[]).indexOf(name) >= 0 ? '称职' :
                             (oa.evaluation_summary.named_poor||[]).indexOf(name) >= 0 ? '失职' : '平庸';
                (_targetDept.positions||[]).forEach(function(p) {
                  if (p.holder === name || (p.additionalHolders||[]).indexOf(name) >= 0) {
                    if (!p._evaluations) p._evaluations = [];
                    p._evaluations.push({ turn: GM.turn, evaluator: '有司', grade: _grade, comment: '', holder: name });
                  }
                });
              });
              if (oa.narrative) addEB('考评', oa.narrative);
            }
            // 贪腐查处
            if (oa.corruption_found) {
              addEB('吏治', oa.dept + '查出' + oa.corruption_found + '人贪腐' + ((oa.named_corrupt||[]).length > 0 ? '（' + oa.named_corrupt.join('、') + '等）' : ''));
              // 贪腐案发 → 被查者减功名（FAILURE_DELTA corruption_exposed·激活既有失败表·功名=政绩·唯贪腐"案发"与廉洁相关）
              if (Array.isArray(oa.named_corrupt) && window.CharEconEngine && window.TMPromotion) {
                oa.named_corrupt.forEach(function(_cn) {
                  var _cc = (typeof findCharByName === 'function') ? findCharByName(_cn) : null;
                  if (_cc) CharEconEngine.adjustVirtueMerit(_cc, TMPromotion.failureDelta('corruption_exposed'), '贪腐案发');
                });
              }
            }
          });
        }

        // 处理封臣关系变动（AI新通道）：一条一件，落法见 landFactionVassal（裁判的写口「和战」照它落）
        if (p1.vassal_changes && Array.isArray(p1.vassal_changes)) {
          p1.vassal_changes.forEach(function(vc) {
            var result=_tmLandFactionVassal(vc);
            if (result!==true) _tmRecordSemanticFailure('vassal_changes',vc && vc.vassal,result);
          });
        }

        // 处理头衔爵位变动（AI新通道）：一条一件，落法见 landTitleChange（裁判的写口「人物」封爵、夺爵、晋爵、袭爵照它落）
        if (p1.title_changes && Array.isArray(p1.title_changes)) {
          p1.title_changes.forEach(function(tc) { _tmLandTitleChange(tc); });
        }

        // 处理建筑变动（AI新通道）
        if (p1.building_changes && Array.isArray(p1.building_changes)) {
          // 确保GM建筑数据结构存在
          if (!GM.buildings) GM.buildings = [];
          if (!GM._indices) GM._indices = {};
          if (!GM._indices.buildingById) GM._indices.buildingById = new Map();
          if (!GM._indices.buildingByTerritory) GM._indices.buildingByTerritory = new Map();

          p1.building_changes.forEach(function(bc) {
            if (!bc.action || !bc.territory) return;

            // 同步写入 adminHierarchy 的 division.buildings（新模式——去结构化，由AI自判效果）
            if (bc.action === 'build' || bc.action === 'custom_build' || bc.action === 'upgrade' || bc.action === 'destroy') {
              // 影子根治刀1(2026-07-04)：P/GM 双源搜地块——真机存档 P.adminHierarchy 常为空{}·活树在 GM。
              // 旧只搜 P 树→他档真记录(名/描述/工期)静默没建·掉进下方旧兼容通道铸「未知建筑」影子。
              // 镜像 _adminSources 范式：P 先·GM 树非同一对象才补·顶层 divisions||children 都认。
              if (GM.adminHierarchy) {
                var _targetDiv = null;
                var _bcRoots = [];
                // 2026-11-15 区划只留游戏里那份（GM）：营造不再落剧本库那份（落那边完工效果算税看不到）。
                if (typeof GM.adminHierarchy === 'object') _bcRoots.push(GM.adminHierarchy);
                _bcRoots.forEach(function(_ahRoot) {
                  if (_targetDiv) return;
                  Object.keys(_ahRoot).forEach(function(fk) {
                    if (_targetDiv) return;
                    var fh = _ahRoot[fk]; var _ds0 = fh && (fh.divisions || fh.children); if (!_ds0 || !_ds0.length) return;
                    (function _walk(ds) {
                      ds.forEach(function(d) {
                        if (!d || _targetDiv) return;
                        if (d.name === bc.territory) { _targetDiv = d; return; }
                        if (d.children) _walk(d.children);
                        if (d.divisions) _walk(d.divisions);
                      });
                    })(_ds0);
                  });
                });
                if (_targetDiv) {
                  if (!_targetDiv.buildings) _targetDiv.buildings = [];
                  var _bcDisp = ((typeof BUILDING_TYPES !== 'undefined' && BUILDING_TYPES[bc.type] && BUILDING_TYPES[bc.type].name) || bc.type);
                  // 影子根治刀1b(2026-07-04)：同名工程仍在建 → AI 复报(续修/重申)是常态·静默勿重
                  // (勿重复立项·也勿走 upgrade 分支——那会 level++ 且 applyCompletion 提前入账未竣之效)。
                  // bc.action 置 noop 同时令下方旧兼容通道跳过·两本账都不重记。
                  if ((bc.action === 'build' || bc.action === 'custom_build') && _targetDiv.buildings.some(function(b){ return b && b.name === bc.type && b.status === 'building'; })) {
                    bc.action = 'noop_inprogress';
                  } else if (bc.action === 'build' && !bc.isCustom) {
                    // 刀三:标准 build 但该地已有同名建筑 → 规范为 upgrade(扩建意图),不重复新建同名工程
                    var _sameName = _targetDiv.buildings.find(function(b){ return b && b.name === bc.type; });
                    if (_sameName) bc.action = 'upgrade';
                  }
                  if (bc.action === 'destroy') {
                    // 2026-06-12: 拆毁前按 appliedDelta 回退已入账效果（建筑工役引擎·存量可逆）
                    _targetDiv.buildings.forEach(function(b) {
                      if (b && b.name === bc.type && typeof TM !== 'undefined' && TM.BuildingWorks) {
                        try { TM.BuildingWorks.revertBuilding(_targetDiv, b); } catch(_) {}
                      }
                    });
                    _targetDiv.buildings = _targetDiv.buildings.filter(function(b) { return b.name !== bc.type; });
                    addEB('\u5EFA\u8BBE', bc.territory + '拆除 ' + _bcDisp);
                  } else if (bc.action === 'upgrade') {
                    var _exB = _targetDiv.buildings.find(function(b) { return b.name === bc.type; });
                    if (_exB) {
                      _exB.level = (_exB.level || 1) + 1;
                      // 丙:扩建按本次追加投入/新核定入账——回报随投入,不再只给固定一级
                      if (bc.costActual) _exB.costActual = bc.costActual;
                      if (bc.effectsStructured && typeof bc.effectsStructured === 'object') _exB.effectsStructured = bc.effectsStructured;
                      // 2026-06-12: 升级即时再入账一级份效果（appliedDelta 累计·拆毁整体回退）
                      if (typeof TM !== 'undefined' && TM.BuildingWorks) {
                        try {
                          var _bwPrevTurn = _exB.appliedTurn; delete _exB.appliedTurn;
                          var _bwPrevDelta = _exB.appliedDelta || {}; delete _exB.appliedDelta;
                          TM.BuildingWorks.applyCompletion(_targetDiv, _exB, P, GM);
                          var _bwNewDelta = _exB.appliedDelta || {};
                          Object.keys(_bwPrevDelta).forEach(function(k){ _bwNewDelta[k] = (_bwNewDelta[k] || 0) + _bwPrevDelta[k]; });
                          _exB.appliedDelta = _bwNewDelta;
                          if (_exB.appliedTurn == null && _bwPrevTurn != null) _exB.appliedTurn = _bwPrevTurn;
                        } catch(_) {}
                      }
                      addEB('\u5EFA\u8BBE', bc.territory + '的' + _bcDisp + '升级至' + _exB.level + '级');
                    }
                  } else if (bc.action === 'build' || bc.action === 'custom_build') {
                    // build 或 custom_build（显式条件·刀1b 的 noop_inprogress 从此整链穿过不落账）
                    var _isCustom = bc.action === 'custom_build' || bc.isCustom;
                    var _feasibility = bc.feasibility || '合理';
                    if (_feasibility === '不合理') {
                      addEB('\u5EFA\u8BBE', bc.territory + '拟建 ' + _bcDisp + ' 因不合理未能实施');
                    } else {
                      var _newBld = {
                        name: bc.type,
                        level: bc.level || 1,
                        isCustom: _isCustom,
                        description: bc.description || '',
                        judgedEffects: bc.judgedEffects || '',
                        effectsStructured: (bc.effectsStructured && typeof bc.effectsStructured === 'object') ? bc.effectsStructured : null,
                        costActual: bc.costActual || null,
                        timeActual: bc.timeActual || null,
                        status: (bc.timeActual && bc.timeActual > 0) ? 'building' : 'completed',
                        remainingTurns: bc.timeActual || 0,
                        startTurn: GM.turn
                      };
                      _targetDiv.buildings.push(_newBld);
                      // 完工入账缺口修（2026-07-03）：timeActual≤0 直落 completed 的建筑绕过 tick→
                      // applyCompletion 永不触发·效果从不入账（也进不了工竣立制钩）。此处即时补入账。
                      if (_newBld.status === 'completed') {
                        try {
                          var _BW = (typeof TM !== 'undefined' && TM.BuildingWorks) || (typeof window !== 'undefined' && window.TM && window.TM.BuildingWorks);
                          if (_BW && typeof _BW.applyCompletion === 'function') _BW.applyCompletion(_targetDiv, _newBld, P, GM);
                        } catch (_bwcE) {}
                      }
                      addEB('\u5EFA\u8BBE', bc.territory + (_isCustom?'自定义建造 ':'建造 ') + _bcDisp + (_feasibility!=='合理'?('('+_feasibility+')'):'') + (bc.reason?' —— '+bc.reason:''));
                    }
                  }
                }
              }
            }

            // 以下为旧版本的 BUILDING_TYPES/GM.buildings 逻辑（保留兼容）
            // 支持中文建筑名匹配到type key
            var _bcType = (bc.type || '').replace(/\s/g, '_').toLowerCase();
            if (!_bcType) return;
            // 如果type是中文名，尝试从BUILDING_TYPES反查key
            if (typeof BUILDING_TYPES !== 'undefined') {
              var _btKeys = Object.keys(BUILDING_TYPES);
              for (var _bk = 0; _bk < _btKeys.length; _bk++) {
                if (BUILDING_TYPES[_btKeys[_bk]].name === bc.type) { _bcType = _btKeys[_bk]; break; }
              }
            }
            // 影子根治刀2(2026-07-04)：反查不到类型 = 自拟/未知中文名——真记录已由上方双源通道
            // 落 div.buildings 新账。旧账 createBuilding(未知type) 只会铸「未知建筑」死影子
            // (无描述/无 status/无效果·且按键位把营造志真记录挤出)——绝不再铸。
            var _btResolved = (typeof BUILDING_TYPES !== 'undefined') && !!BUILDING_TYPES[_bcType];

            if (bc.action === 'build' && _bcType && _btResolved) {
              if (typeof createBuilding === 'function') {
                // 推断势力归属
                var _bFaction = bc.faction || '';
                if (!_bFaction && GM.facs) {
                  var _ownerFac = GM.facs.find(function(f) { return f.territories && f.territories.indexOf(bc.territory) !== -1; });
                  if (_ownerFac) _bFaction = _ownerFac.name;
                }
                var _newB = createBuilding(_bcType, bc.level || 1, _bFaction, bc.territory);
                GM.buildings.push(_newB);
                GM._indices.buildingById.set(_newB.id, _newB);
                if (!GM._indices.buildingByTerritory.has(bc.territory)) GM._indices.buildingByTerritory.set(bc.territory, []);
                GM._indices.buildingByTerritory.get(bc.territory).push(_newB);
                addEB('\u5EFA\u8BBE', bc.territory + '\u5EFA\u9020\u4E86' + _newB.name + (bc.reason ? '(' + bc.reason + ')' : ''));
              }
            } else if (bc.action === 'upgrade' && _bcType) {
              // 升级建筑
              var _bList = GM._indices.buildingByTerritory ? GM._indices.buildingByTerritory.get(bc.territory) : null;
              if (_bList) {
                var _bMatch = _bList.find(function(b) { return b.type === _bcType; });
                if (_bMatch) {
                  var _btInfo = typeof BUILDING_TYPES !== 'undefined' ? BUILDING_TYPES[_bcType] : null;
                  var _maxLv = (_btInfo && _btInfo.maxLevel) || 5;
                  if (_bMatch.level < _maxLv) {
                    _bMatch.level++;
                    if (typeof getBuildingEffects === 'function') _bMatch.effects = getBuildingEffects(_bcType, _bMatch.level);
                    addEB('\u5EFA\u8BBE', bc.territory + '\u7684' + _bMatch.name + '\u5347\u7EA7\u81F3' + _bMatch.level + '\u7EA7' + (bc.reason ? '(' + bc.reason + ')' : ''));
                  }
                }
              }
            } else if (bc.action === 'destroy' && _bcType) {
              // 拆除建筑
              var _bList2 = GM._indices.buildingByTerritory ? GM._indices.buildingByTerritory.get(bc.territory) : null;
              if (_bList2) {
                var _bIdx = _bList2.findIndex(function(b) { return b.type === _bcType; });
                if (_bIdx !== -1) {
                  var _removed = _bList2.splice(_bIdx, 1)[0];
                  if (GM.buildings) GM.buildings = GM.buildings.filter(function(b) { return b.id !== _removed.id; });
                  if (GM._indices.buildingById) GM._indices.buildingById.delete(_removed.id);
                  addEB('\u5EFA\u8BBE', bc.territory + '\u7684' + _removed.name + '\u88AB\u62C6\u9664' + (bc.reason ? '(' + bc.reason + ')' : ''));
                }
              }
            }
          });
        }

        // 处理行政区划变动（AI新通道）
        if (p1.admin_changes && Array.isArray(p1.admin_changes) && GM.adminHierarchy) {
          p1.admin_changes.forEach(function(ac) {
            if (!ac.action || !ac.division) return;

            // 在行政区划树中查找目标节点：精确认名，认不到记未落地、写明候选（2026-11-17）
            var _acHit = _tmResolveDivision(GM, ac.division);
            var _targetDiv = _acHit.div;
            if (!_targetDiv) {
              _tmRecordSemanticFailure('admin_changes.' + ac.action, ac.division, _tmDivisionMissReason(ac.division, _acHit));
              return;
            }

            if (ac.action === 'appoint_governor' && ac.person) {
              var oldGov = _targetDiv.governor || '';
              _targetDiv.governor = ac.person;
              addEB('\u4EFB\u547D', ac.person + '\u88AB\u4EFB\u547D\u4E3A' + ac.division + '\u4E3B\u5B98' + (ac.reason ? '(' + ac.reason + ')' : ''));
              var _govCh = findCharByName(ac.person);
              if (_govCh) _tmApplyLoyaltyDelta(_govCh, 3, '\u4EFB\u5730\u65B9\u4E3B\u5B98', 'admin-governor-appoint');
              // 同步到官制：只同步和这个区划对得上的那一个座（2026-11-17，对法见 _tmSeatMatchesDivision），走官制任免接口
              var _govSeats = _tmSeatsForDivision(GM, _targetDiv);
              if (_govSeats.length === 1) {
                var _gsPos = _govSeats[0].pos, _gsOld = _gsPos.holder || '';
                if (_gsOld && _gsOld !== ac.person && typeof _offDismissPerson === 'function') _offDismissPerson(_gsPos, _gsOld);
                if (_gsOld !== ac.person) {
                  if (typeof _offAppointPerson === 'function') _offAppointPerson(_gsPos, ac.person);
                  else _gsPos.holder = ac.person;
                }
              }
            } else if (ac.action === 'remove_governor') {
              var _removedGov = _targetDiv.governor;
              _targetDiv.governor = '';
              if (_removedGov) {
                addEB('\u7F62\u514D', _removedGov + '\u88AB\u514D\u53BB' + ac.division + '\u4E3B\u5B98' + (ac.reason ? '(' + ac.reason + ')' : ''));
                var _rCh = findCharByName(_removedGov);
                if (_rCh) { _tmApplyLoyaltyDelta(_rCh, -8, '\u514D\u53BB\u5730\u65B9\u4E3B\u5B98', 'admin-governor-remove'); _rCh.stress = Math.min(100, (_rCh.stress || 0) + 10); }
                // 同步清除官制里的任职：只动和这个区划对得上的那一个座（2026-11-17）
                var _rmSeats = _tmSeatsForDivision(GM, _targetDiv);
                if (_rmSeats.length === 1 && _rmSeats[0].pos.holder === _removedGov) {
                  if (typeof _offDismissPerson === 'function') _offDismissPerson(_rmSeats[0].pos, _removedGov);
                  else _rmSeats[0].pos.holder = '';
                }
              }
            } else if (ac.action === 'adjust') {
              addEB('\u5730\u65B9', ac.division + ': ' + (ac.reason || '\u5730\u65B9\u5B98\u6CBB\u7406'));
            }

            // delta字段统一处理（所有action类型都可附带）
            // S6（2026-06-12）：治理效果按本地政令执行率打折——官缺/主官出缺/驿路阻滞/贪腐全在执行率里。
            var _s6ExecRate = 1;
            try {
              if (typeof TM !== 'undefined' && TM.FieldPipes && typeof TM.FieldPipes.policyExecRate === 'function') {
                _s6ExecRate = TM.FieldPipes.policyExecRate(_targetDiv).rate;
              }
            } catch(_) {}
            function _s6Scale(v) {
              var n = parseInt(v) || 0;
              if (!n || _s6ExecRate >= 1) return n;
              var scaled = Math.round(n * _s6ExecRate);
              return scaled === 0 ? (n > 0 ? 1 : -1) : scaled; // 不归零：至少存一分政令余效
            }
            if (ac.prosperity_delta) {
              _targetDiv.prosperity = clamp((_targetDiv.prosperity || 50) + clamp(_s6Scale(ac.prosperity_delta), -20, 20), 0, 100);
            }
            if (ac.population_delta) {
              // 人口是户口系统的账（populationDetail 与户、丁、全国总数连着），这里不直接改数字（2026-11-15）：
              //   减口走 HujiEngine.applyPopulationLoss（按州记死亡逃散账）；增口没说从哪来（迁来、招抚逃户），不收，记未落地。
              //   旧写法把剧本库那份的人口对象当数字加，算出 NaN 还抄进省份统计，从没生效过。
              var _popDelta = clamp(_s6Scale(ac.population_delta), -50000, 50000);
              if (_popDelta < 0) {
                var _popLoss = (typeof HujiEngine !== 'undefined' && HujiEngine && typeof HujiEngine.applyPopulationLoss === 'function')
                  ? HujiEngine.applyPopulationLoss({ cause: 'admin_changes:' + (ac.reason || ac.action), regionId: _targetDiv.id || _targetDiv.name, regionName: _targetDiv.name, mouths: -_popDelta })
                  : null;
                if (!_popLoss || _popLoss.ok === false) _tmRecordSemanticFailure('admin_changes.population_delta', ac.division, '户口账未落：' + ((_popLoss && _popLoss.reason) || '户口引擎未就绪'));
              } else if (_popDelta > 0) {
                _tmRecordSemanticFailure('admin_changes.population_delta', ac.division, '人口只随迁徙、招抚逃户等有来处的事增加，admin_changes 不凭空加口');
              }
            }

            // 同步到地方区划
            if (GM.provinceStats && GM.provinceStats[ac.division]) {
              var _ps = GM.provinceStats[ac.division];
              if (_targetDiv.governor !== undefined) _ps.governor = _targetDiv.governor;
              if (_targetDiv.prosperity !== undefined) _ps.wealth = _targetDiv.prosperity;
              if (_targetDiv.population !== undefined) _ps.population = _targetDiv.population;
              if (ac.corruption_delta) _ps.corruption = clamp((_ps.corruption || 0) + clamp(_s6Scale(ac.corruption_delta), -20, 20), 0, 100);
              if (ac.stability_delta) _ps.stability = clamp((_ps.stability || 50) + clamp(_s6Scale(ac.stability_delta), -20, 20), 0, 100);
              if (ac.unrest_delta) _ps.unrest = clamp((_ps.unrest || 0) + clamp(_s6Scale(ac.unrest_delta), -20, 20), 0, 100);
            }
          });
        }

        // 处理地块状态变更（2026-06-12·状态系统）：奇观/灾异/风云/圣裁落地块持续境况。
        // 只拦物理上不可能的（岁入至多减尽，见 TM.RegionStatus.invalidReason），立不起来的记未落地、写明原因；
        // 期限按日（durationDays）；旧写法 durationTurns 按每回合天数折成日（2026-11-17，行动结算稿 3.4 节）。
        if (p1.region_status_changes && Array.isArray(p1.region_status_changes) && GM.adminHierarchy) {
          p1.region_status_changes.forEach(function(sc) {
            if (!sc || !sc.region) return;
            var _rsApi = (typeof TM !== 'undefined' && TM.RegionStatus) || null;
            var _fpApi = (typeof TM !== 'undefined' && TM.FieldPipes) || null;
            if (!_rsApi || !_fpApi) return;
            var _scHit = _tmResolveDivision(GM, sc.region);
            var _scDiv = _scHit.div;
            if (!_scDiv) {   // 精确认名，认不到记未落地、写明候选（2026-11-17）
              _tmRecordSemanticFailure('region_status_changes.' + (sc.action || 'add'), sc.region, _tmDivisionMissReason(sc.region, _scHit));
              return;
            }
            if (sc.action === 'remove') {
              if (_rsApi.remove(_scDiv, sc.name || sc.id, undefined, GM)) {
                addEB('地方', sc.region + '状态消解：' + (sc.name || sc.id) + (sc.reason ? '——' + sc.reason : ''));
              } else {   // 名字对不上原先一声不吭；现在记未落地，列出该地现有的状态
                var _scHave = (Array.isArray(_scDiv.statusEffects) ? _scDiv.statusEffects : []).map(function(e) { return e && e.name; }).filter(Boolean);
                _tmRecordSemanticFailure('region_status_changes.remove', sc.region, '「' + (_scDiv.name || sc.region) + '」没有状态「' + (sc.name || sc.id || '') + '」' + (_scHave.length ? '，现有：' + _scHave.slice(0, 8).join('、') : '，该地眼下没有状态'));
              }
            } else {
              var _scRaw = { kind: sc.kind, name: sc.name, desc: sc.desc || sc.reason || '', econPct: sc.econPct, minxinPerTurn: sc.minxinPerTurn, source: 'ai' };
              if (sc.durationDays != null && sc.durationDays !== '') _scRaw.durationDays = sc.durationDays;
              else if (Number(sc.durationTurns) > 0) {
                var _scST = (typeof TM !== 'undefined' && TM.SimTime) || null;
                var _scPer = (_scST && typeof _scST.configuredDays === 'function') ? Number(_scST.configuredDays()) : ((typeof _getDaysPerTurn === 'function') ? Number(_getDaysPerTurn()) : 30);
                _scRaw.durationDays = Number(sc.durationTurns) * (_scPer > 0 ? _scPer : 30);
              }
              var _scWhy = typeof _rsApi.invalidReason === 'function' ? _rsApi.invalidReason(_scRaw) : '';
              var _scFx = _scWhy ? null : _rsApi.add(_scDiv, _scRaw, GM);
              if (_scFx) {
                addEB('地方', sc.region + '现状态【' + _scFx.name + '】' + (_scFx.econPct ? '·岁入 ' + (_scFx.econPct > 0 ? '+' : '') + Math.round(_scFx.econPct * 100) + '%' : '') + (sc.reason ? '——' + sc.reason : ''));
              } else {
                _tmRecordSemanticFailure('region_status_changes.add', sc.region, '状态「' + (sc.name || '') + '」未立：' + (_scWhy || '规整后为空'));
              }
            }
          });
        }

        // 处理中国化管辖层级变更（封建/削藩/改土归流等）
        if (p1.autonomy_changes && Array.isArray(p1.autonomy_changes) && GM.adminHierarchy) {
          p1.autonomy_changes.forEach(function(ac) {
            if (!ac || !ac.action || !ac.division) return;
            // 查找区划
            var _targetAutDiv = null, foundDivisions=new Set();
            Object.keys(GM.adminHierarchy).forEach(function(fk) {
              var fh = GM.adminHierarchy[fk];
              if (!fh || !fh.divisions) return;
              (function _w(ds) {
                ds.forEach(function(d) { if (d.name === ac.division) foundDivisions.add(d); if (d.children) _w(d.children); if (d.divisions) _w(d.divisions); });
              })(fh.divisions);
            });
            if (foundDivisions.size!==1) return _tmRecordSemanticFailure('autonomy_changes',ac.division,'区划不存在或同名，未授封');
            _targetAutDiv=foundDivisions.values().next().value;
            var grantRate=ac.tributeRate==null ? null : global.TM.Vassals.rate(ac.tributeRate,false);
            if (grantRate==null && ac.tributeRate!=null) return _tmRecordSemanticFailure('autonomy_changes',ac.division,'授封贡率无效');
            // 按动作分支
            if (ac.action === 'enfeoff_prince' || ac.action === 'enfeoff_duke') {
              _targetAutDiv.autonomy = {
                source: 'autonomy_changes',
                type: 'fanguo',
                subtype: ac.subtype || (ac.action === 'enfeoff_prince' ? 'real' : 'nominal'),
                holder: ac.holder || '',
                suzerain: _tmPlayerFactionName(GM,P),
                titleType: ac.titleName || '',
                loyalty: ac.loyalty !== undefined ? ac.loyalty : 80,
                tributeRate: grantRate!=null ? grantRate : (ac.subtype === 'real' ? 0.5 : 0.15),
                grantedTurn: GM.turn
              };
              addEB('\u518C\u5C01', (ac.holder || '某人') + ' 受封为' + (ac.titleName || '王') + '，封地 ' + ac.division);
              // NPC 记忆：受封者感恩
              if (ac.holder && typeof NpcMemorySystem !== 'undefined') {
                NpcMemorySystem.remember(ac.holder, '受封' + (ac.titleName || '王') + '于' + ac.division + '，皇恩浩荡', '喜', 8);
              }
            } else if (ac.action === 'enfeoff_tusi') {
              _targetAutDiv.autonomy = {
                source: 'autonomy_changes',
                type: 'jimi', subtype: null,
                holder: ac.holder || '',
                suzerain: _tmPlayerFactionName(GM,P),
                titleType: ac.titleName || '宣慰使',
                loyalty: ac.loyalty !== undefined ? ac.loyalty : 70,
                tributeRate: grantRate!=null ? grantRate : 0.1
              };
              addEB('\u6388\u7F81\u7E3B', (ac.holder || '某部') + ' 授' + (ac.titleName || '宣慰使') + '，镇守 ' + ac.division);
            } else if (ac.action === 'invest_tributary') {
              _targetAutDiv.autonomy = {
                source: 'autonomy_changes',
                type: 'chaogong', subtype: null,
                holder: ac.holder || '',
                suzerain: _tmPlayerFactionName(GM,P),
                loyalty: ac.loyalty !== undefined ? ac.loyalty : 60,
                tributeRate: grantRate!=null ? grantRate : 0.05
              };
              addEB('\u518C\u5C01\u5C5E\u56FD', (ac.holder || '某国') + ' 受册为属国，朝贡 ' + ac.division);
            } else if (ac.action === 'establish_fanzhen') {
              _targetAutDiv.autonomy = {
                source: 'autonomy_changes',
                type: 'fanzhen', subtype: null,
                holder: ac.holder || '',
                suzerain: _tmPlayerFactionName(GM,P),
                titleType: ac.titleName || '节度使',
                loyalty: ac.loyalty !== undefined ? ac.loyalty : 50,
                tributeRate: grantRate!=null ? grantRate : 0.1
              };
              addEB('\u8BBE\u7F6E\u85E9\u9547', (ac.holder || '') + ' 任' + (ac.titleName || '节度使') + '，镇守 ' + ac.division);
            } else if (ac.action === 'grace_edict') {
              // 推恩令——分封子弟后逐代分薄
              if (_targetAutDiv.autonomy) {
                _targetAutDiv.autonomy.source='autonomy_changes';
                delete _targetAutDiv.autonomy._fromLiege;
                _targetAutDiv.autonomy.gracePartitions = (_targetAutDiv.autonomy.gracePartitions || 0) + 1;
                var _holder = _targetAutDiv.autonomy.holder;
                if (_targetAutDiv.autonomy.gracePartitions >= 5) {
                  // 五代后自动回收
                  _targetAutDiv.autonomy = { source: 'autonomy_changes', type: 'zhixia', subtype: null, holder: null, suzerain: null, loyalty: 100, tributeRate: 0 };
                  addEB('\u63A8\u6069\u4EE4', ac.division + ' 五代分封完毕，自然回归直辖');
                } else {
                  // 削弱藩王实力
                  _targetAutDiv.autonomy.loyalty = Math.min(100, (_targetAutDiv.autonomy.loyalty==null ? 70 : _targetAutDiv.autonomy.loyalty) + 5);
                  var oldRate=global.TM.Vassals.rate(_targetAutDiv.autonomy.tributeRate,false);
                  if (oldRate!=null) _targetAutDiv.autonomy.tributeRate=Math.min(oldRate,Math.max(0.05,oldRate-0.05));
                  addEB('\u63A8\u6069\u4EE4', ac.division + ' 行推恩（第' + _targetAutDiv.autonomy.gracePartitions + '代），藩权逐代分薄');
                }
                // NPC记忆：持爵者忧虑
                if (_holder && typeof NpcMemorySystem !== 'undefined') {
                  NpcMemorySystem.remember(_holder, '朝廷行推恩令于 ' + ac.division + '，宗业渐分于子孙，藩权日薄', '忧', 6);
                }
              }
            } else if (ac.action === 'abolish_fief') {
              // 削藩——直接回收，引发忠诚暴跌
              var _hld = _targetAutDiv.autonomy && _targetAutDiv.autonomy.holder || '';
              _targetAutDiv.autonomy = { source: 'autonomy_changes', type: 'zhixia', subtype: null, holder: null, suzerain: null, loyalty: 100, tributeRate: 0 };
              addEB('\u524A\u85E9', '回收' + _hld + '之封地 ' + ac.division + '，改为直辖');
              // 如果该 holder 对应一个势力，忠诚度暴跌 + 初始化 rebellionRisk
              var _hldFac = (GM.facs || []).find(function(f) { return f.name === _hld; });
              if (_hldFac) {
                _hldFac.loyaltyToLiege = Math.max(0, (_hldFac.loyaltyToLiege !== undefined ? _hldFac.loyaltyToLiege : 60) - 40);
                _hldFac.rebellionRisk = Math.min(100, (_hldFac.rebellionRisk !== undefined ? _hldFac.rebellionRisk : 20) + 40);
              }
              // 持爵者 NPC 本人记仇
              var _hldChar = GM._indices && GM._indices.charByName ? GM._indices.charByName.get(_hld) : null;
              if (_hldChar && typeof NpcMemorySystem !== 'undefined') {
                NpcMemorySystem.remember(_hld, '封地' + ac.division + '被朝廷削夺，宗业尽失', '恨', 10);
                if (_hldChar.loyalty !== undefined) _tmApplyLoyaltyDelta(_hldChar, -30, '\u5C01\u5730\u88AB\u524A\u593A', 'autonomy-abolish-fief');
                if (_hldChar.ambition !== undefined) _hldChar.ambition = Math.min(100, (_hldChar.ambition||50) + 20);
              }
            } else if (ac.action === 'tusi_to_liuguan') {
              // 改土归流
              var _oldTusi = _targetAutDiv.autonomy && _targetAutDiv.autonomy.holder || '';
              _targetAutDiv.autonomy = { source: 'autonomy_changes', type: 'zhixia', subtype: null, holder: null, suzerain: null, loyalty: 100, tributeRate: 0 };
              addEB('\u6539\u571F\u5F52\u6D41', ac.division + ' 改土归流，设流官');
              if (_oldTusi && typeof NpcMemorySystem !== 'undefined') {
                NpcMemorySystem.remember(_oldTusi, '祖传土司之位被改流官夺去，族人散失', '恨', 9);
              }
            } else if (ac.action === 'conquer_as_prefecture') {
              // 征讨设郡
              var _oldKing = _targetAutDiv.autonomy && _targetAutDiv.autonomy.holder || '';
              _targetAutDiv.autonomy = { source: 'autonomy_changes', type: 'zhixia', subtype: null, holder: null, suzerain: null, loyalty: 100, tributeRate: 0 };
              addEB('\u5F81\u4F10\u8BBE\u90E1', '征讨' + ac.division + '，于其地置郡');
              if (_oldKing && typeof NpcMemorySystem !== 'undefined') {
                NpcMemorySystem.remember(_oldKing, '国破家亡，宗社沦丧于 ' + ac.division, '恨', 10);
              }
            }
          });
        }

        // 处理行政区划树结构变更（P1/P2/P4）
        if (p1.admin_division_updates && Array.isArray(p1.admin_division_updates)) {
          // 2026-11-15 区划只留游戏里那份（GM.adminHierarchy），剧本库那份（P）只给开局与编辑器。
          //   旧写法全改在剧本库那份上：增设的府不收税、撤掉的照收、改名不进游戏，只给 AI 看。
          //   而游戏那份的户口是严格对账的（上级＝下级之和、全国＝末级之和），旧的增设、撤销、合并、拆分
          //   只改一个人口数字或凭空给五万口，改名也不同步势力辖地、驻军、地图——搬过来会弄乱户口、税基与名册。
          //   故这几样先不收、记未落地，待接上户口账与改隶式多处同步后另开写口（行2）；
          //   得地、失地改走统一领地模块（与地图易主同一个写口）。改制（如四级变三级）旧写法只往事件流写一句、区划不动，
          //   是假事件，同样记未落地。
          p1.admin_division_updates.forEach(function(adu) {
            if (!adu || !adu.action) return;
            var act = adu.action;
            if (act === 'territory_gain' || act === 'territory_loss') {
              var _tfOwner = act === 'territory_gain'
                ? (_tmPlayerFactionName(GM,P))
                : (adu.lostTo || adu.newOwner || adu.toFaction || adu.to_faction || adu.owner || adu.faction || adu.to || '');
              var _tfApi = (typeof TM !== 'undefined' && TM.FactionMembership && typeof TM.FactionMembership.applyProvinceTransfers === 'function') ? TM.FactionMembership : null;
              if (!adu.division || !_tfOwner || !_tfApi) {
                _tmRecordSemanticFailure('admin_division_updates.' + act, adu.division || '', !_tfApi ? '统一领地模块未就绪' : (!adu.division ? '缺区划名' : '失地须写明落入哪个势力（lostTo）'));
                return;
              }
              try {
                _tfApi.applyProvinceTransfers([{ regionRef: adu.division, newOwner: _tfOwner, reason: adu.reason || (act === 'territory_gain' ? '得地' : '失地') }]);
              } catch (_tfE) {
                _tmRecordSemanticFailure('admin_division_updates.' + act, adu.division, String((_tfE && _tfE.message) || _tfE));
              }
              return;
            }
            _tmRecordSemanticFailure('admin_division_updates.' + act, adu.division || '', '区划增设、撤销、合并、拆分、改名、改层级须接户口账与多处同步，写口未开，暂不受理');
          });
        }

        // 处理后宫事件
        if (p1.harem_events && Array.isArray(p1.harem_events) && GM.harem) {
          p1.harem_events.forEach(function(he) {
            if (!he.type || !he.character) return;
            if (he.type === 'pregnancy') {
              if (!GM.harem.pregnancies) GM.harem.pregnancies = [];
              GM.harem.pregnancies.push({ mother: he.character, startTurn: GM.turn, detail: he.detail || '' });
              addEB('\u540E\u5BAB', he.character + '\u6709\u5B55');
            } else if (he.type === 'birth') {
              addEB('\u540E\u5BAB', he.character + '\u8BDE\u4E0B\u5B50\u55E3' + (he.detail || ''));
              // 从pregnancies移除
              if (GM.harem.pregnancies) GM.harem.pregnancies = GM.harem.pregnancies.filter(function(p) { return p.mother !== he.character; });
            } else if (he.type === 'rank_change') {
              var sp = GM.chars ? GM.chars.find(function(c) { return c.name === he.character && (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(c) : c.spouse === true); }) : null;
              if (sp) {
                // 优先使用结构化newRank字段，回退到detail文本
                var _newRankId = he.newRank || he.detail || '';
                sp.spouseRank = _newRankId;
                // 获取位份中文名显示
                var _rankDisplayName = _newRankId;
                if (typeof getHaremRankName === 'function') {
                  var _rn = getHaremRankName(_newRankId);
                  if (_rn && _rn !== _newRankId) _rankDisplayName = _rn;
                }
                addEB('\u540E\u5BAB', he.character + '\u664B\u5C01\u4E3A' + _rankDisplayName);
              }
            } else if (he.type === 'death') {
              if (_tmApplyCanonicalDeath(he.character, he.detail || '薨逝', 'harem_events.death')) {
                var _haremDead = _tmExactChar(he.character);
                addEB('\u540E\u5BAB', ((_haremDead && _haremDead.name) || he.character) + '\u85A8\u901D' + (he.detail ? '\uFF1A' + he.detail : ''));
              }
            } else if (he.type === 'favor_change') {
              // 宠爱变化
              var spf = GM.chars ? GM.chars.find(function(c) { return c.name === he.character && (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(c) : c.spouse === true); }) : null;
              if (spf) {
                if (spf.favor === undefined) spf.favor = 50;
                spf.favor = clamp(spf.favor + clamp(parseInt(he.favor_delta) || 0, -30, 30), 0, 100);
                if (he.detail) addEB('\u540E\u5BAB', he.character + '\uFF1A' + he.detail);
                // 宠爱极端值影响忠诚
                if (spf.favor > 85) _tmApplyLoyaltyDelta(spf, 2, '\u540E\u5BAB\u5BA0\u7231\u589E\u76CA', 'harem-favor-high');
                if (spf.favor < 20) _tmApplyLoyaltyDelta(spf, -3, '\u540E\u5BAB\u5BA0\u7231\u51B7\u843D', 'harem-favor-low');
              }
            } else if (he.type === 'scandal') {
              // 丑闻/纠纷
              var sps = GM.chars ? GM.chars.find(function(c) { return c.name === he.character && (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(c) : c.spouse === true); }) : null;
              if (sps) {
                sps.stress = Math.min(100, (sps.stress || 0) + 15);
                if (sps.favor !== undefined) sps.favor = Math.max(0, sps.favor - 10);
              }
              addEB('\u540E\u5BAB', he.character + '\u4E11\u95FB' + (he.detail ? '\uFF1A' + he.detail : ''));
              // NPC记忆
              if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
                NpcMemorySystem.remember(he.character, '\u540E\u5BAB\u4E11\u95FB\uFF1A' + (he.detail || ''), '\u5FE7', 7, undefined, { type: 'scandal' }); // \u53C2\u6570\u9519\u4F4D\u4FEE:'scandal'\u66FE\u5360emotion\u4F4D(2026-07-04 \u5BA1\u67E5\u5B9A\u7F6A)
              }
            }
          });
        }

        // 处理皇城宫殿变更
        if (p1.palace_changes && Array.isArray(p1.palace_changes)) {
          // 自动初始化（若剧本未启用皇城系统但AI尝试建）
          if (!P.palaceSystem) P.palaceSystem = { enabled: true, capitalName: '', capitalDescription: '', palaces: [] };
          if (!P.palaceSystem.palaces) P.palaceSystem.palaces = [];
          p1.palace_changes.forEach(function(pc) {
            if (!pc.action) return;
            var palaces = P.palaceSystem.palaces;
            if (pc.action === 'build') {
              var nm = pc.newPalace || pc.palace;
              if (!nm) return;
              var _feas = pc.feasibility || '合理';
              if (_feas === '不合理') {
                addEB('\u5BAB\u5EFA', '拟建 ' + nm + ' 因不合理未能实施');
                return;
              }
              palaces.push({
                id: 'pal_' + Date.now() + '_' + Math.random().toString(36).slice(2,5),
                name: nm,
                type: pc.palaceType || 'main_hall',
                function: pc.reason || '',
                description: pc.judgedEffects || '',
                status: (pc.timeActual && pc.timeActual > 0) ? 'underconstruction' : 'intact',
                level: 1,
                subHalls: [],
                isHistorical: false,
                costActual: pc.costActual || 0,
                remainingTurns: pc.timeActual || 0,
                startTurn: GM.turn
              });
              addEB('\u5BAB\u5EFA', '新建' + nm + (pc.reason ? '：' + pc.reason : ''));
            } else if (pc.action === 'renovate') {
              var _p = palaces.find(function(x) { return x.name === pc.palace; });
              if (_p) {
                _p.status = 'intact';
                _p.lastRenovation = GM.turn;
                addEB('\u5BAB\u5EFA', _p.name + ' 修缮完工');
              }
            } else if (pc.action === 'ruined') {
              var _p2 = palaces.find(function(x) { return x.name === pc.palace; });
              if (_p2) {
                _p2.status = 'ruined';
                addEB('\u5BAB\u5EFA', _p2.name + ' 荒废' + (pc.reason ? '：' + pc.reason : ''));
              }
            } else if (pc.action === 'abandon') {
              var _idx = palaces.findIndex(function(x) { return x.name === pc.palace; });
              if (_idx >= 0) {
                var _ab = palaces[_idx];
                palaces.splice(_idx, 1);
                addEB('\u5BAB\u5EFA', _ab.name + ' 废弃' + (pc.reason ? '：' + pc.reason : ''));
              }
            } else if (pc.action === 'assign') {
              // 居所分配/移居
              var _tp = palaces.find(function(x) { return x.name === pc.palace; });
              if (_tp && _tp.subHalls) {
                var _sh = _tp.subHalls.find(function(s) { return s.name === pc.subHall; });
                if (_sh && pc.occupant) {
                  // 获取原居所用于比较（判断是晋升还是贬谪）
                  var _prevRole = null;
                  palaces.forEach(function(xp) {
                    if (!xp.subHalls) return;
                    xp.subHalls.forEach(function(xs) {
                      if (xs.occupants && xs.occupants.indexOf(pc.occupant) >= 0) _prevRole = xs.role;
                    });
                  });
                  // 从原位移除
                  palaces.forEach(function(xp) {
                    if (!xp.subHalls) return;
                    xp.subHalls.forEach(function(xs) {
                      if (xs.occupants) xs.occupants = xs.occupants.filter(function(n) { return n !== pc.occupant; });
                    });
                  });
                  // 移入新位
                  if (!_sh.occupants) _sh.occupants = [];
                  _sh.occupants.push(pc.occupant);
                  // 更新 character.residence
                  var _ch = (GM.chars || []).find(function(c) { return c.name === pc.occupant; });
                  if (_ch) _ch.residence = { palaceId: _tp.id, subHallId: _sh.id };
                  addEB('\u5BAB\u5EFA', pc.occupant + ' 移居' + _tp.name + '·' + _sh.name + (pc.reason ? '（' + pc.reason + '）' : ''));
                  // NPC 记忆：按升降分级写入
                  if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
                    var _roleRank = { main:3, side:2, attached:1 };
                    var _prevRk = _prevRole ? _roleRank[_prevRole] : 0;
                    var _newRk = _roleRank[_sh.role] || 1;
                    var _moodText, _moodKey;
                    if (_newRk > _prevRk) { _moodText = '迁居' + _tp.name + '·' + _sh.name + '，位遇晋升'; _moodKey = '喜'; }
                    else if (_newRk < _prevRk) { _moodText = '由旧居迁至 ' + _tp.name + '·' + _sh.name + '，位遇下降，恐圣眷不再'; _moodKey = '忧'; }
                    else { _moodText = '迁居 ' + _tp.name + '·' + _sh.name; _moodKey = '平'; }
                    NpcMemorySystem.remember(pc.occupant, _moodText, _moodKey, 5);
                  }
                }
              }
            } else if (pc.action === 'build' && pc.occupant) {
              // AI若在新建时指定居住者，也写入记忆
              if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
                NpcMemorySystem.remember(pc.occupant, '蒙恩新赐' + (pc.newPalace || pc.palace) + '为居所', '喜', 7);
              }
            } else if (pc.action === 'abandon' || pc.action === 'ruined') {
              // 若废弃/荒废的宫殿有居住者，通知NPC记忆
              var _ruinedPal = palaces.find(function(x) { return x.name === pc.palace; });
              if (!_ruinedPal && pc.action === 'abandon') {
                // already removed, lookup previous occupants is not possible
              }
              // 对于 ruined，occupants仍然在对象中可查
              if (_ruinedPal && _ruinedPal.subHalls) {
                _ruinedPal.subHalls.forEach(function(sh) {
                  (sh.occupants || []).forEach(function(occ) {
                    if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
                      NpcMemorySystem.remember(occ, '所居 ' + _ruinedPal.name + ' 荒废，流离失所', '忧', 6);
                    }
                  });
                });
              }
            }
          });
        }

        // 处理文事作品（诗词文赋画等）
        if (p1.cultural_works && Array.isArray(p1.cultural_works) && p1.cultural_works.length > 0) {
          if (!GM.culturalWorks) GM.culturalWorks = [];
          p1.cultural_works.forEach(function(w) {
            if (!w || !w.author || !w.content || !w.title) return;
            if (typeof _tmFindPresetCulturalWork === 'function' && _tmFindPresetCulturalWork(GM,w)) return;
            // ── 玩家保护：作者是玩家——除非玩家在本回合诏令中明确命自己作，否则过滤 ──
            var authorRef = _tmLivingWriteTarget(w.authorId, null, w.author);
            var authorCh = authorRef.entity;
            // Do not credit an unnamed choice among living namesakes or a dead/incorrect ID.
            if (!authorCh && (authorRef.code !== 'character-not-found' || (w.authorId != null && String(w.authorId).trim()))) return;
            if (_tmIsPlayerChar(authorCh)) {
              // 检查 motivation 是否 commissioned（由玩家诏令命作）
              if (w.motivation !== 'commissioned' && w.motivation !== 'duty') {
                addEB('\u8FC7\u6EE4', 'AI 试图让玩家 ' + authorCh.name + ' 擅自代行 ' + w.title + '，已过滤');
                return;
              }
            }
            // 补全字段
            var work = {
              id: 'work_T' + GM.turn + '_' + Math.random().toString(36).slice(2, 8),
              author: authorCh ? authorCh.name : w.author,
              turn: GM.turn,
              date: (typeof getTSText === 'function' ? getTSText(GM.turn) : (w.date || '')),  // engine-deterministic year for this-turn works; ignore AI-hallucinated dates
              location: w.location || '',
              triggerCategory: w.triggerCategory || 'mood',
              trigger: w.trigger || 'casual_mood',
              motivation: w.motivation || 'spontaneous',
              lifeStage: w.lifeStage || '',
              genre: w.genre || 'shi',
              subtype: w.subtype || '',
              title: w.title,
              content: w.content,
              mood: w.mood || '',
              theme: w.theme || '',
              elegance: w.elegance || 'refined',
              dedicatedTo: Array.isArray(w.dedicatedTo) ? w.dedicatedTo : [],
              inspiredBy: w.inspiredBy || '',
              commissionedBy: w.commissionedBy || '',
              praiseTarget: w.praiseTarget || '',
              satireTarget: w.satireTarget || '',
              quality: parseInt(w.quality) || 60,
              politicalImplication: w.politicalImplication || '',
              politicalRisk: w.politicalRisk || 'low',
              narrativeContext: w.narrativeContext || '',
              preservationPotential: w.preservationPotential || 'low',
              isPreserved: (w.preservationPotential === 'high' || (parseInt(w.quality) || 0) >= 88),
              appreciatedBy: [],
              echoResponses: [],
              isForbidden: false,
              authorTraits: []
            };
            // 记录作者特质快照
            if (authorCh) {
              work.authorTraits = Array.isArray(authorCh.traits) ? authorCh.traits.slice() : [];
              // 作者索引
              if (!Array.isArray(authorCh.works)) authorCh.works = [];
              authorCh.works.push(work.id);
              // ── 作者自身记忆——"我记得自己写过这篇" ──
              if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
                var _authorMood = (work.motivation === 'mourning' || work.mood === '悲怆' || work.mood === '凄苦') ? '忧' :
                                  (work.mood === '豪迈' || work.mood === '豪放' || work.motivation === 'celebration') ? '喜' :
                                  (work.motivation === 'critique' || work.mood === '讽刺') ? '恨' : '平';
                var _importance = Math.min(10, Math.max(4, Math.round((work.quality || 60) / 12)));
                var _memText = '作《' + work.title + '》于' + (work.location || '此地') + '——' +
                               (work.mood ? work.mood + '之作' : '') +
                               (work.narrativeContext ? '：' + work.narrativeContext.substring(0, 50) : '');
                _tmRememberResolvedChar(authorCh, _memText, _authorMood, _importance);
              }
            }
            GM.culturalWorks.push(work);
            // === 按动机应用差异化效果 ===
            var _mot = work.motivation;
            var _qBonus = Math.max(0, (work.quality - 50)) / 10; // 0-5
            if (authorCh) {
              if (_mot === 'spontaneous' || _mot === 'self_express') {
                // 自发之作：单纯文名
                if (work.quality >= 85) addEB('文事', authorCh.name + '作' + work.title + '，一时传诵');
              } else if (_mot === 'flattery') {
                // 干谒求官——看质量+委托对象
                var _target = (work.dedicatedTo && work.dedicatedTo[0]) || work.praiseTarget;
                var _targetCh = _target ? findCharByName(_target) : null;
                if (work.elegance === 'refined' && work.quality >= 75) {
                  if (_targetCh) {
                    _targetCh.affinity = (_targetCh.affinity || 50) + 5;
                    addEB('\u6587\u4E8B', authorCh.name + '以《' + work.title + '》干谒' + _target + '，得赏识');
                  }
                } else if (work.elegance === 'vernacular' || work.quality < 60) {
                  // 谄媚过度 → 士林讥嘲
                  authorCh.prestige = Math.max(0, (authorCh.prestige || 50) - 2);
                  addEB('\u6587\u4E8B', authorCh.name + '作《' + work.title + '》献媚于' + _target + '，士林讥之');
                }
              } else if (_mot === 'critique' || work.politicalRisk === 'high') {
                // 讽谕之作：风险+长远文名
                addEB('\u6587\u4E8B', '【讽谕】' + authorCh.name + '《' + work.title + '》出，' + (work.satireTarget ? '暗讽' + work.satireTarget + '，' : '') + '士论哗然');
                // 讽刺对象若为权贵，其可能记恨
                var _satCh = work.satireTarget ? findCharByName(work.satireTarget) : null;
                if (_satCh && typeof NpcMemorySystem !== 'undefined') {
                  NpcMemorySystem.remember(_satCh.name, authorCh.name + '作讽谕之文《' + work.title + '》暗刺吾，宜记之', '恨', 7);
                  _satCh.affinity = Math.max(0, (_satCh.affinity || 50) - 8);
                }
                if (work.quality >= 85) {
                  authorCh.prestige = Math.min(100, (authorCh.prestige || 50) + 3);
                }
              } else if (_mot === 'ghostwrite' && work.commissionedBy) {
                // 代笔：委托人署名得名声，作者得润笔
                addEB('\u6587\u4E8B', authorCh.name + '代' + work.commissionedBy + '撰《' + work.title + '》');
                var _commCh = findCharByName(work.commissionedBy);
                if (_commCh) {
                  _commCh.prestige = Math.min(100, (_commCh.prestige || 50) + Math.round(_qBonus));
                  _commCh.affinity = (_commCh.affinity || 50) + 3;
                  // 双方都记忆此事（委托人知道这是代笔，作者也记得）
                  if (typeof NpcMemorySystem !== 'undefined') {
                    NpcMemorySystem.remember(_commCh.name, '托' + authorCh.name + '代作《' + work.title + '》——知其实笔', '平', 5, authorCh.name);
                  }
                }
              } else if (_mot === 'mourning' || _mot === 'memorial') {
                // 悼亡/祭文：仁孝名声
                authorCh.benevolence = Math.min(100, (authorCh.benevolence || 50) + 1);
                addEB('\u6587\u4E8B', authorCh.name + '撰《' + work.title + '》以祭，情深意切');
              } else if (_mot === 'celebration') {
                // 颂扬
                var _prTar = work.praiseTarget ? findCharByName(work.praiseTarget) : null;
                if (_prTar) {
                  _prTar.affinity = (_prTar.affinity || 50) + 4;
                  addEB('\u6587\u4E8B', authorCh.name + '作' + work.title + '颂' + work.praiseTarget);
                  // 被颂者的记忆
                  if (typeof NpcMemorySystem !== 'undefined') {
                    NpcMemorySystem.remember(_prTar.name, authorCh.name + '作《' + work.title + '》颂吾——感其知遇', '喜', 6, authorCh.name);
                  }
                }
              } else if (_mot === 'farewell') {
                // 送别
                (work.dedicatedTo || []).forEach(function(n) {
                  var _ch = findCharByName(n);
                  if (_ch) {
                    _ch.affinity = (_ch.affinity || 50) + 5;
                    _tmApplyLoyaltyDelta(_ch, 2, '\u6587\u4E8B\u8D60\u522B', 'cultural-work-farewell');
                    // 受赠者记忆
                    if (typeof NpcMemorySystem !== 'undefined') {
                      NpcMemorySystem.remember(n, authorCh.name + '于别时赠《' + work.title + '》，情深意厚', '喜', 7);
                    }
                  }
                });
                addEB('\u6587\u4E8B', authorCh.name + '送别' + (work.dedicatedTo||[]).join('、') + '，作《' + work.title + '》');
              } else if (_mot === 'response') {
                // 次韵酬答：文友关系
                (work.dedicatedTo || []).forEach(function(n) {
                  var _ch = findCharByName(n);
                  if (_ch) {
                    _ch.affinity = (_ch.affinity || 50) + 4;
                    if (typeof NpcMemorySystem !== 'undefined') {
                      NpcMemorySystem.remember(n, authorCh.name + '次韵和余作《' + work.title + '》——文友相重', '喜', 5);
                    }
                  }
                });
              } else if (_mot === 'duty' || _mot === 'commissioned') {
                // 应制：皇恩+
                _tmApplyLoyaltyDelta(authorCh, 1, '\u5E94\u5236\u5949\u8BCF\u4F5C\u6587', 'cultural-work-duty');
              }
              // 通用效果：威望与文化影响
              authorCh.prestige = Math.min(100, (authorCh.prestige || 50) + Math.round(_qBonus * 0.5));
              if (GM.eraState && typeof GM.eraState.culturalVibrancy === 'number') {
                GM.eraState.culturalVibrancy = Math.min(1.0, GM.eraState.culturalVibrancy + Math.max(0, work.quality - 70) * 0.001);
              }
            }
          });
        }

        // 处理诏令生命周期更新（AI每回合推进的阶段状态）
        if (p1.edict_lifecycle_update && Array.isArray(p1.edict_lifecycle_update) && p1.edict_lifecycle_update.length > 0) {
          if (!GM._edictLifecycle) GM._edictLifecycle = [];
          p1.edict_lifecycle_update.forEach(function(u) {
            if (!u || !u.edictId) return;
            // 查找或创建生命周期记录
            var entry = GM._edictLifecycle.find(function(e) { return e.edictId === u.edictId; });
            if (!entry) {
              // 新条目——必须能在 _edictTracker 找到对应诏令，否则视为 AI 臆造并拒绝
              var _src = (GM._edictTracker || []).find(function(t) { return t.id === u.edictId; });
              if (!_src) {
                addEB('\u8BCF\u4EE4', '【过滤】AI 试图为不存在的诏令ID(' + u.edictId + ')创建生命周期，已拒绝');
                _dbg('[edict_lifecycle] 拒绝臆造 edictId=' + u.edictId);
                return;
              }
              entry = {
                edictId: u.edictId,
                edictType: u.edictType || '',
                edictContent: _src.content || '',
                edictCategory: _src.category || '',
                startTurn: GM.turn,
                stages: [],
                reformPhase: u.reformPhase || null,
                pilotRegion: u.pilotRegion || '',
                expansionRegions: [],
                oppositionLeaders: [],
                supporters: [],
                totalEffects: {},
                isCompleted: false
              };
              GM._edictLifecycle.push(entry);
            }
            // 推进阶段
            _tmAppendEdictStage(entry,u);
            if (u.reformPhase) entry.reformPhase = u.reformPhase;
            if (u.pilotRegion && !entry.pilotRegion) entry.pilotRegion = u.pilotRegion;
            if (Array.isArray(u.expansionRegions)) {
              u.expansionRegions.forEach(function(r) {
                if (entry.expansionRegions.indexOf(r) < 0) entry.expansionRegions.push(r);
              });
            }
            if (Array.isArray(u.oppositionLeaders)) {
              u.oppositionLeaders.forEach(function(n) {
                if (entry.oppositionLeaders.indexOf(n) < 0) entry.oppositionLeaders.push(n);
              });
            }
            if (Array.isArray(u.supporters)) {
              u.supporters.forEach(function(n) {
                if (entry.supporters.indexOf(n) < 0) entry.supporters.push(n);
              });
            }
            // 阶段 = sedimentation 标为完成
            if (u.stage === 'sedimentation') {
              var verdict = TM && TM.ImperialOrders ? TM.ImperialOrders.guardEdict(GM,{edictId:u.edictId,status:'completed'}) : null;
              entry.reportedCompleted = true;
              entry.isCompleted = !verdict || verdict.status === 'completed';
              entry.verificationStatus = verdict && verdict.completionVerified === true ? 'verified' : entry.isCompleted ? 'reported_stage' : 'pending_review';
            }

            // 应用 currentEffects 到资源/阶层
            if (!u._effectsRouted && u.currentEffects && typeof u.currentEffects === 'object') {
              Object.keys(u.currentEffects).forEach(function(k) {
                if (/^(stateTreasury|privateTreasury|guoku|neitang)(?:\.(money|grain|cloth))?$/.test(k)) {
                  _tmRecordSemanticFailure('fiscal',u.edictId,'诏令收支须另具财务凭据，本项尚未入账');
                  return;
                }
                var v = parseFloat(u.currentEffects[k]) || 0;
                entry.totalEffects[k] = (entry.totalEffects[k] || 0) + v;
                // 已有变量：直接应用
                if (GM.vars && GM.vars[k]) {
                  GM.vars[k].value = Math.max(GM.vars[k].min || 0, Math.min(GM.vars[k].max || 999999999, (GM.vars[k].value || 0) + v));
                }
              });
            }
            // 阶层影响 → classSatisfaction / unrest 联动
            if (!u._effectsRouted && u.classesAffected && typeof u.classesAffected === 'object' && GM.classes) {
              Object.keys(u.classesAffected).forEach(function(cls) {
                var info = u.classesAffected[cls] || {};
                var impact = parseFloat(info.impact) || 0;
                var clsObj = (GM.classes || []).find(function(c) { return c.name === cls; });
                if (clsObj) {
                  var _uaOldSat = Number(clsObj.satisfaction || 50) || 50;
                  if (TM && TM.ClassEngine && typeof TM.ClassEngine.gateSatisfaction === 'function') {
                    TM.ClassEngine.gateSatisfaction(GM, clsObj, impact, { turn: GM.turn, source: 'unlock-effect', reason: info.reason || '解锁影响' });
                  } else {
                    clsObj.satisfaction = Math.max(0, Math.min(100, _uaOldSat + impact));
                  }
                  var _uaApplied = (Number(clsObj.satisfaction) || _uaOldSat) - _uaOldSat;
                  if (TM && TM.ClassEngine && typeof TM.ClassEngine.applyClassPartyCoupling === 'function' && _uaApplied) {
                    try {
                      TM.ClassEngine.applyClassPartyCoupling(GM, clsObj, _uaApplied, { turn: GM.turn, source: 'endturn-ai-infer', reason: info.reason || '' });
                    } catch(_classCoupleImpactE) {
                      (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_classCoupleImpactE, 'endturn] class party impact coupling:') : console.warn('[endturn] class party impact coupling:', _classCoupleImpactE);
                    }
                  }
                  // 联动分级不满：满意度剧降推高 unrestLevels 阶梯
                  if (!clsObj.unrestLevels) clsObj.unrestLevels = { grievance: 60, petition: 70, strike: 80, revolt: 90 };
                  if (impact < -5) {
                    clsObj.unrestLevels.grievance = Math.max(0, (clsObj.unrestLevels.grievance || 60) + impact * 0.8);
                    if (impact < -10) clsObj.unrestLevels.petition = Math.max(0, (clsObj.unrestLevels.petition || 70) + impact * 0.5);
                    if (impact < -20) clsObj.unrestLevels.strike = Math.max(0, (clsObj.unrestLevels.strike || 80) + impact * 0.3);
                  }
                }
              });
            }
            // 诏令只改变受影响一方对发令方的态度，不虚构反向。
            if (u.factionsAffected && typeof u.factionsAffected === 'object' && GM.facs) {
              Object.keys(u.factionsAffected).forEach(function(fn) {
                var info = u.factionsAffected[fn];
                var effect = info && TM.Factions.edictEffect(GM,fn,info);
                if (effect !== true) _tmRecordSemanticFailure('edict_lifecycle_update.factionsAffected',fn,effect || '缺少势力影响');
              });
            }
            // 党派影响 → influence / agenda_history 联动
            if (u.partiesAffected && typeof u.partiesAffected === 'object' && GM.parties) {
              Object.keys(u.partiesAffected).forEach(function(pn) {
                var info = u.partiesAffected[pn] || {};
                var infDelta = parseFloat(info.influence_delta) || 0;
                var pObj = (GM.parties || []).find(function(pp) { return pp.name === pn; });
                if (pObj) {
                  if (!u._effectsRouted && infDelta) pObj.influence = Math.max(0, Math.min(100, (pObj.influence || 50) + infDelta));
                  // 写入议程演进
                  if (info.agenda_impact || info.reason) {
                    if (!Array.isArray(pObj.agenda_history)) pObj.agenda_history = [];
                    pObj.agenda_history.push({ turn: GM.turn, agenda: info.agenda_impact || '诏令反应', outcome: info.reason || '' });
                    if (pObj.agenda_history.length > 20) pObj.agenda_history = pObj.agenda_history.slice(-20);
                  }
                  // 反对派 → 党员写入恨意记忆
                  if (info.agenda_impact === '反对' && typeof NpcMemorySystem !== 'undefined' && GM.chars) {
                    GM.chars.filter(function(c){return c.party === pn;}).slice(0, 3).forEach(function(c) {
                      NpcMemorySystem.remember(c.name, '党议反对诏令' + _edictTypeCN(u.edictType), '恨', 5);
                    });
                  }
                }
              });
            }

            // 意外后果 → 编年 + 起居注
            if (u.unintendedConsequences) {
              addEB('\u8BCF\u4EE4', '【意外】' + u.unintendedConsequences);
              if (GM.qijuHistory) {
                if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({
                  turn: GM.turn,
                  date: typeof getTSText==='function'?getTSText(GM.turn):'',
                  content: '【意外后果】' + u.unintendedConsequences,
                  category: '诏令'
                });
              }
            }

            // 阻力生成 → 反对派 NPC 记忆（恨意积累）
            if (Array.isArray(u.oppositionLeaders) && typeof NpcMemorySystem !== 'undefined') {
              u.oppositionLeaders.forEach(function(oppName) {
                NpcMemorySystem.remember(oppName, '反对诏令' + _edictTypeCN(u.edictType) + '——深恶之', '恨', 6);
                // 与执行者建立冲突级关系
                if (u.executor && typeof applyNpcInteraction === 'function') {
                  // 这里不直接 applyNpcInteraction（避免叠加过多），只做记忆标记
                }
              });
            }
            // 事件板简要记录
            var stageLabel = (typeof EDICT_STAGES !== 'undefined' && EDICT_STAGES[u.stage]) ? EDICT_STAGES[u.stage].label : (u.stage||'');
            var typeLabel = (typeof EDICT_TYPES !== 'undefined' && EDICT_TYPES[u.edictType]) ? EDICT_TYPES[u.edictType].label : (u.edictType||'');
            var phaseTag = '';
            if (u.reformPhase && typeof REFORM_PHASES !== 'undefined' && REFORM_PHASES[u.reformPhase]) {
              phaseTag = '·' + REFORM_PHASES[u.reformPhase].label;
            }
            addEB('\u8BCF\u4EE4', typeLabel + phaseTag + ' → ' + stageLabel + (u.executor ? '(' + u.executor + '督办)' : '') + (u.narrativeSnippet ? '：' + u.narrativeSnippet.substring(0,60) : ''));
          });
        }

        // 处理 AI 授功名出身（门荫/捐纳/军功/吏进/特赐/加衔）——结构化出身生成路径；逐条调落法 landGongmingGrant（推演两分·推2b-3 人物六抽出）
        if (p1.gongming_grants && Array.isArray(p1.gongming_grants) && p1.gongming_grants.length > 0 && window.TMGongming) {
          p1.gongming_grants.forEach(function(gg) { _tmLandGongmingGrant(gg); });
        }


        // ④·G 名额杠杆（AI keju_quota_change→调 quotaPerExam·夹50-1500·下一科 _kejuMobilityFlow 据此 throttle 士人受阻）
        _tmLandExamPlaces(p1);

        // 处理 AI 功名升降（立功涨/失职减·失败全表由 AI 按情节报责任人·激活既有 FAILURE_DELTA 全表）；逐条调落法 landMeritChange（推演两分·推2b-3 人物六抽出）
        if (p1.merit_changes && Array.isArray(p1.merit_changes) && p1.merit_changes.length > 0 && window.CharEconEngine) {
          p1.merit_changes.forEach(function(mc) { _tmLandMeritChange(mc, { legacyFirstFailure: true }); });
        }

        // 处理 NPC 互动
        if (p1.npc_interactions && Array.isArray(p1.npc_interactions) && p1.npc_interactions.length > 0) {
          p1.npc_interactions.forEach(function(it) {
            if (!it || !it.type || !it.actor || !it.target) return;
            var _interactionLedger = global.TM && global.TM.NPC && global.TM.NPC.ActionLedger;
            if (_interactionLedger && _interactionLedger.owns(it.type)) {
              _interactionLedger.ingest(it, 'main_ai:npc_interactions');
              return;
            }
            // ── 玩家保护：actor=玩家的 autonomous 互动一律过滤（玩家应通过诏令/批奏疏/问对自行操作）──
            // The old relations writer uses names; do not let it guess between namesakes.
            var _actorCh = _tmResolveNpcPerson(it.actorId, it.characterId, it.actor);
            var _targetCh = _tmResolveNpcPerson(it.targetId, null, it.target);
            if (!_actorCh || !_targetCh) return;
            if (_tmIsPlayerChar(_actorCh)) {
              addEB('\u8FC7\u6EE4', 'AI 试图替玩家 ' + _actorCh.name + ' 擅自互动(' + it.type + '→' + it.target + ')，已过滤');
              return;
            }
            if (!_tmNpcLedgerPreflight({ source: 'main_ai:npc_interactions', kind: 'npc_interaction', actor: _actorCh.name, characterId: _actorCh.id, type: it.type, behaviorType: it.type, target: _targetCh.name, targetId: _targetCh.id, action: it.description || '' }, 'AI NPC互动已阻止')) return;
            if (typeof applyNpcInteraction !== 'function') return;
            var extra = { description: it.description || '', actorRef: _actorCh, targetRef: _targetCh };
            var ok = applyNpcInteraction(_actorCh.name, _targetCh.name, it.type, extra);
            if (ok) {
              var typeInfo = (typeof NPC_INTERACTION_TYPES !== 'undefined' && NPC_INTERACTION_TYPES[it.type]) ? NPC_INTERACTION_TYPES[it.type].label : it.type;
              _tmNpcLedgerRecord({ source: 'main_ai:npc_interactions', kind: 'npc_interaction', actor: _actorCh.name, characterId: _actorCh.id, type: it.type, behaviorType: it.type, target: _targetCh.name, targetId: _targetCh.id, action: it.description || typeInfo || '', result: it.result || '', status: 'applied', uiRoutes: ['relations', 'memory'] });
              addEB('\u4EBA\u7269', it.actor + '→' + it.target + ' ' + typeInfo + (it.description ? '：' + it.description : ''));
              // ── 名望/贤能涨跌（由行为定义查询）──
              try {
                var _typeDef = (typeof NPC_INTERACTION_TYPES !== 'undefined' && NPC_INTERACTION_TYPES[it.type]) ? NPC_INTERACTION_TYPES[it.type] : null;
                var _cEng = (typeof CharEconEngine !== 'undefined') ? CharEconEngine : null;
                if (_typeDef && _cEng) {
                  if (_actorCh && _typeDef.fameActor) _cEng.adjustFame(_actorCh, _typeDef.fameActor, typeInfo+'→'+it.target);
                  if (_targetCh && _typeDef.fameTarget) _cEng.adjustFame(_targetCh, _typeDef.fameTarget, '被'+it.actor+typeInfo);
                  // 功名×SCALE 对齐 0-15000 尺度·仅正政绩(举荐/调和/师徒等)入功名;负的(构陷/背叛)属政治品行·#3 功名=政绩不直接扣
                  if (_actorCh && _typeDef.virtueActor > 0) { _cEng.adjustVirtueMerit(_actorCh, Math.round(_typeDef.virtueActor * (window.TMPromotion ? TMPromotion.SCALE : 1)), typeInfo); if (_cEng.addAchievement) _cEng.addAchievement(_actorCh, Math.min(8, _typeDef.virtueActor), typeInfo); }
                  if (_targetCh && _typeDef.virtueTarget > 0) _cEng.adjustVirtueMerit(_targetCh, Math.round(_typeDef.virtueTarget * (window.TMPromotion ? TMPromotion.SCALE : 1)), '被'+typeInfo);
                }
              } catch(_fve){}
              // ── 当事人（actor、target）写入记忆 ──
              if (typeof NpcMemorySystem !== 'undefined') {
                var _aggressive = ['impeach','slander','frame_up','betray','expose_secret'].indexOf(it.type) >= 0;
                var _friendly = ['recommend','guarantee','petition_jointly','private_visit','invite_banquet','gift_present','duel_poetry','celebrate_birthday','propose_match','seek_instruction','gift_medicine','welcome_feast','express_gratitude'].indexOf(it.type) >= 0;
                var _emo = _aggressive ? '怒' : (_friendly ? '喜' : '平');
                var _wt = _aggressive ? 6 : (_friendly ? 4 : 3);
                _tmRememberResolvedChar(_actorCh, '我对 ' + it.target + ' ' + typeInfo + (it.description ? '：' + it.description.slice(0,30) : ''), _emo, _wt);
                if (!_tmIsPlayerChar(_targetCh)) {
                  _tmRememberResolvedChar(_targetCh, ' ' + it.actor + ' 对我 ' + typeInfo + (it.description ? '——' + it.description.slice(0,30) : ''), _aggressive ? '恨' : _emo, _wt);
                }
              }
              // 涉及第三方——记入他们的记忆·并与 actor 结轻社交纽带（批辛·多人雅集：宴集/诗会/饯行的与会者同席之谊）
              if (Array.isArray(it.involvedOthers) && typeof NpcMemorySystem !== 'undefined') {
                var _tieN = 0;   // 走 AffinityMap 因其为玩家可见系统(图志关系页读)·+2 轻纽带·封顶6人·死者/玩家跳过
                var _seenWitnesses = new Set();
                it.involvedOthers.forEach(function(n) {
                  var _invCh = _tmExactNpcName(n, false);
                  if (!_invCh || _tmIsPlayerChar(_invCh) || _seenWitnesses.has(_invCh)) return;
                  _seenWitnesses.add(_invCh);
                  _tmRememberResolvedChar(_invCh, '见 ' + it.actor + ' 对 ' + it.target + ' ' + typeInfo, '平', 3);
                  if (_invCh !== _actorCh && _tieN < 6 && typeof AffinityMap !== 'undefined' && _tmNpcAffinityNameSafe(_invCh) && _tmNpcAffinityNameSafe(_actorCh)) {
                    AffinityMap.add(_actorCh.name, _invCh.name, 2, '同席·' + typeInfo); _tieN++;
                  }
                });
              }
              // ── NPC 对玩家行为的分发 ──
              if (_tmIsPlayerChar(_targetCh) && _tmNpcUniqueRosterName(_actorCh)) {
                _dispatchNpcActionToPlayer(it, typeInfo, _actorCh);
              }
              // ── publicKnown 的 NPC 间互动 → 起居注风闻 + 风闻录事 ──
              if (it.publicKnown) {
                if (GM.qijuHistory) {
                  if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({
                    turn: GM.turn,
                    date: typeof getTSText==='function'?getTSText(GM.turn):'',
                    content: '【风闻】' + it.actor + ' 对 ' + it.target + ' ' + typeInfo + (it.description ? '——' + it.description.substring(0,60) : ''),
                    category: '风闻'
                  });
                }
                if (typeof PhaseD !== 'undefined' && PhaseD.addFengwen) {
                  var _fwType = (['impeach','slander','frame_up','expose_secret'].indexOf(it.type)>=0) ? '告状'
                              : (['correspond_secret','share_intelligence'].indexOf(it.type)>=0) ? '密札'
                              : (['private_visit','invite_banquet','duel_poetry','gift_present','recommend','guarantee','petition_jointly','condole','celebrate_birthday','propose_match','entrust_orphan','seek_instruction','gift_medicine','farewell_feast','welcome_feast'].indexOf(it.type)>=0) ? '耳报'
                              : '风议';
                  PhaseD.addFengwen({
                    type: _fwType,
                    text: it.actor + '·' + typeInfo + '·' + it.target + (it.description ? '——' + it.description.slice(0,80) : ''),
                    credibility: 0.7,
                    source: 'npc_interaction',
                    actors: [it.actor, it.target].concat(it.involvedOthers||[]),
                    turn: GM.turn
                  });
                }
              } else if (typeof PhaseD !== 'undefined' && PhaseD.addFengwen && Math.random() < 0.2) {
                // 非公开互动 20% 概率由耳目察觉，走"密札"
                PhaseD.addFengwen({
                  type: '密札',
                  text: '耳目报：' + it.actor + '→' + it.target + ' ' + typeInfo + '（未广传）',
                  credibility: 0.4,
                  source: 'spy',
                  actors: [it.actor, it.target],
                  turn: GM.turn
                });
              }
            }
          });
        }

        // 辅助：NPC 对玩家的互动分发到相应 tab
        function _dispatchNpcActionToPlayer(it, typeInfo, actorCh) {
          if (!GM) return;
          var actor = actorCh.name, desc = it.description || typeInfo;
          var turn = GM.turn;
          var date = typeof getTSText==='function'?getTSText(turn):'';
          // 势力守卫(owner 2026-06)：弹章/荐表=臣→君奏疏·须本朝臣子。异势力角色不上奏疏给玩家(其私信/通报仍可走鸿雁·见下分支)。
          // actor 解析为真实角色且非本朝→视为「非本朝臣」;无名职衔(解析为 null)属本朝官·放行。
          var _actorChDp = actorCh;
          var _actorNonCourt = !!(_actorChDp && typeof _memSameFactionAsPlayer === 'function' && !_memSameFactionAsPlayer(_actorChDp));
          // 按 type 分发
          if (it.type === 'impeach' || it.type === 'slander' || it.type === 'expose_secret') {
            // 弹劾/诽谤/揭发 → 奏疏（弹章）
            if (_actorNonCourt) return; // 异势力不上弹章
            if (!GM.memorials) GM.memorials = [];
            GM.memorials.push({
              id: 'mem_auto_'+Date.now()+'_'+Math.random().toString(36).slice(2,5),
              from: actor, type: '弹章', subtype: '公疏',
              title: actor + '弹劾' + (it.involvedOthers && it.involvedOthers[0] ? it.involvedOthers[0] : ''),
              content: desc, status: 'pending_review', turn: turn, _arrivedTurn: turn
            });
          } else if (it.type === 'recommend' || it.type === 'guarantee' || it.type === 'petition_jointly') {
            // 举荐/担保/联名 → 奏疏
            if (_actorNonCourt) return; // 异势力不上荐表
            if (!GM.memorials) GM.memorials = [];
            GM.memorials.push({
              id: 'mem_auto_'+Date.now()+'_'+Math.random().toString(36).slice(2,5),
              from: actor, type: '荐表', subtype: '公疏',
              title: actor + (it.type==='recommend'?'举荐':it.type==='guarantee'?'担保':'联名'),
              content: desc, status: 'pending_review', turn: turn, _arrivedTurn: turn
            });
          } else if (it.type === 'private_visit' || it.type === 'invite_banquet' || it.type === 'duel_poetry') {
            // 私访/宴请/切磋 → 问对（求见队列）
            // 势力守卫(2026-07-04)：殿外求见=臣候于阶下·须本朝人物。上方弹章/荐表已有 _actorNonCourt 闸·此分支原漏——外邦君主经此入求见队列再喂推演·被放大成「皇太极奏请陛下」级污染。只拦明确标了异势力者(空 faction/无名职衔沿弹章惯例视为本朝放行)。外藩正规往来走 isEnvoy 使节线(_dispatchFactionActionToPlayer)不经此处。
            if (_actorChDp && typeof _tmIsForeignCourtChar === 'function' && _tmIsForeignCourtChar(_actorChDp)) return;
            if (!GM._pendingAudiences) GM._pendingAudiences = [];
            GM._pendingAudiences.push({ name: actor, reason: desc, turn: turn });
          } else if (it.type === 'gift_present' || it.type === 'correspond_secret' || it.type === 'share_intelligence') {
            // 馈赠/密信/通报 → 鸿雁（NPC 主动来书）
            // R: 旧版只填 from/to/letterType/content/turn/status·缺 _npcInitiated/sentTurn/deliveryTurn/
            //    fromLocation·导致 Section 3 不接管·UI 不显示「回书/摘入」按钮·日期渲染异常
            if (!GM.letters) GM.letters = [];
            var _actorCh = actorCh;
            var _capital = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
            var _fromLoc = (_actorCh && _actorCh.location) || '远方';
            var _dpv1 = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 30;
            var _nowD1 = (typeof getCurrentGameDay === 'function') ? getCurrentGameDay() : (turn-1)*_dpv1;
            GM.letters.push({
              id: 'letter_auto_'+Date.now()+'_'+Math.random().toString(36).slice(2,5),
              from: actor, to: '玩家', toId: GM.playerCharacterId,
              fromLocation: _fromLoc, toLocation: _capital,
              letterType: it.type === 'gift_present' ? 'gift' : 'intelligence',
              content: (it.giftPurpose ? '（' + it.giftPurpose + '之礼）' : '') + desc,   // 批辛·giftPurpose(贺寿/求情/谢恩)进鸿雁文案
              sentTurn: turn, deliveryTurn: turn,
              _sentDay: _nowD1, _deliveryDay: _nowD1, _travelDays: 0,
              status: 'delivered', urgency: 'normal',
              _npcInitiated: true, _replyExpected: it.type !== 'gift_present',
              _playerRead: false, _sendMode: 'multi_courier'
            });
          } else if (it.type === 'frame_up' || it.type === 'betray') {
            // 构陷/背叛 → 奏疏(警报) + 起居注
            if (!GM.memorials) GM.memorials = [];
            GM.memorials.push({
              id: 'mem_auto_'+Date.now()+'_'+Math.random().toString(36).slice(2,5),
              from: '有司', type: '警报', subtype: '密折',
              title: actor + (it.type==='betray'?'似有不臣之心':'恐有构陷之谋'),
              content: desc, status: 'pending_review', turn: turn, _arrivedTurn: turn
            });
          } else if (it.type === 'condole' || it.type === 'celebrate_birthday' || it.type === 'farewell_feast' || it.type === 'welcome_feast') {
            // 批辛·吊唁/贺寿/饯行/接风 → 在京者阶下求见·在外者鸿雁附书（按在京与否路由）
            if (_actorChDp && typeof _tmIsForeignCourtChar === 'function' && _tmIsForeignCourtChar(_actorChDp)) return;
            var _feCap = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城')), _feLoc = _actorChDp && _actorChDp.location;
            if (!_feLoc || (typeof _isSameLocation === 'function' ? _isSameLocation(_feLoc, _feCap) : String(_feLoc) === String(_feCap))) {
              (GM._pendingAudiences = GM._pendingAudiences || []).push({ name: actor, reason: desc, turn: turn });   // arch-ok·dispatch 既有玩家求见队列写口(镜像 private_visit 分支)
            } else {
              (GM.letters = GM.letters || []).push(_tmNpcLetterOnRoad({ id: 'letter_auto_'+Date.now()+'_'+Math.random().toString(36).slice(2,5), from: actor, to: '玩家', toId: GM.playerCharacterId, fromLocation: _feLoc||'远方', toLocation: _feCap, letterType: 'personal', content: desc, sentTurn: turn, deliveryTurn: turn, _sentDay: 0, _deliveryDay: 0, _travelDays: 0, status: 'delivered', urgency: 'normal', _npcInitiated: true, _replyExpected: false, _playerRead: false, _sendMode: 'multi_courier' }));   // arch-ok·dispatch 既有鸿雁写口(镜像 gift_present 分支)
            }
          } else if (it.type === 'express_gratitude' || it.type === 'intercede' || it.type === 'petition_retire') {
            // 批辛·谢恩→谢表·求情→讼冤·乞休→乞休疏（本朝臣工上奏疏·pending·乞休疏批红接线见 tm-memorials._commitMemorialDecisions）
            if (_actorNonCourt) return;
            var _m4t = it.type === 'express_gratitude' ? '谢表' : it.type === 'intercede' ? '讼冤' : '乞休';
            var _m4h = it.type === 'express_gratitude' ? (actor + '谢恩') : it.type === 'intercede' ? (actor + '为' + ((it.involvedOthers && it.involvedOthers[0]) || '同僚') + '求情') : (actor + '乞骸骨');
            (GM.memorials = GM.memorials || []).push({ id: 'mem_auto_'+Date.now()+'_'+Math.random().toString(36).slice(2,5), from: actor, type: _m4t, subtype: '公疏', title: _m4h, content: desc, status: 'pending_review', turn: turn, _arrivedTurn: turn });   // arch-ok·dispatch 既有奏疏写口(镜像 impeach/recommend 分支)
          }
          // 所有对玩家的 NPC 行为也记起居注
          if (GM.qijuHistory) {
            if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({
              turn: turn, date: date,
              content: '【' + typeInfo + '】' + actor + '→陛下' + (desc ? '：' + desc : ''),
              category: '对上'
            });
          }
        }

        // 处理势力深度互动
        if (p1.faction_interactions_advanced && Array.isArray(p1.faction_interactions_advanced) && p1.faction_interactions_advanced.length > 0) {
          var _pFac = _tmPlayerFactionName(GM,P);
          p1.faction_interactions_advanced.forEach(function(it) {
            if (!it || !it.type || !it.from || !it.to) return;
            // ── 玩家势力保护：from=玩家势力的主动宣战/结盟/毁约等一律过滤——这些只能由玩家诏令触发 ──
            var _playerInitiatedTypes = ['declare_war','sue_for_peace','form_confederation','break_confederation','trade_embargo','open_market','send_envoy','demand_tribute','pay_tribute','royal_marriage','send_hostage','cultural_exchange','spy_infiltration','assassin_dispatch','annex_vassal','recognize_independence','incite_rebellion','proxy_war'];
            if (_pFac && it.from === _pFac && _playerInitiatedTypes.indexOf(it.type) >= 0) {
              addEB('\u8FC7\u6EE4', 'AI 试图替玩家势力 ' + _pFac + ' 擅自对外 ' + it.type + '，已过滤（须玩家诏令）');
              return;
            }
            if (typeof applyFactionInteraction !== 'function') return;
            var extra = {
              description: it.description || it.terms || '',
              viaProxy: it.viaProxy || '',
              action: it.action || '',
              treatyType: it.treatyType || '',
              terms: it.terms || '',
              until: it.until || null
            };
            var ok = applyFactionInteraction(it.from, it.to, it.type, extra);
            if (ok) {
              var typeInfo = (typeof FACTION_INTERACTION_TYPES !== 'undefined' && FACTION_INTERACTION_TYPES[it.type]) ? FACTION_INTERACTION_TYPES[it.type].label : it.type;
              addEB('\u52BF\u529B', it.from + '→' + it.to + ' ' + typeInfo + (it.description ? '：' + it.description : ''));
              // 公开势力互动 → 风闻录事（机密类除外）
              try {
                var _covertTypes = ['spy_infiltration','assassin_dispatch','incite_rebellion'];
                var _isCovert = _covertTypes.indexOf(it.type) >= 0;
                if (!_isCovert && typeof PhaseD !== 'undefined' && PhaseD.addFengwen) {
                  var _fwType = it.type === 'declare_war' ? '\u6218\u62A5'
                              : it.type === 'border_clash' ? '\u8FB9\u62A5'
                              : it.type === 'royal_marriage' ? '\u548C\u4EB2'
                              : it.type === 'send_hostage' ? '\u8D28\u5B50'
                              : it.type === 'demand_tribute' || it.type === 'pay_tribute' ? '\u671D\u8D21'
                              : it.type === 'open_market' || it.type === 'trade_embargo' ? '\u4E92\u5E02'
                              : it.type === 'form_confederation' || it.type === 'break_confederation' ? '\u76DF\u7EA6'
                              : it.type === 'send_envoy' ? '\u9063\u4F7F'
                              : it.type === 'cultural_exchange' || it.type === 'religious_mission' ? '\u4F7F\u8282'
                              : it.type === 'military_aid' || it.type === 'proxy_war' ? '\u519B\u60C5'
                              : it.type === 'pay_indemnity' ? '\u8D54\u6B3E'
                              : it.type === 'annex_vassal' || it.type === 'recognize_independence' ? '\u5916\u4EA4'
                              : it.type === 'gift_treasure' ? '\u8D60\u8D22'
                              : it.type === 'sue_for_peace' ? '\u8BF7\u548C'
                              : '\u98CE\u8BAE';
                  PhaseD.addFengwen({
                    type: _fwType,
                    text: it.from + '\u00B7' + typeInfo + '\u00B7' + it.to + (it.description ? '\u2014\u2014' + String(it.description).slice(0,60) : ''),
                    credibility: 0.85,
                    source: 'faction_public',
                    actors: [it.from, it.to],
                    turn: GM.turn
                  });
                }
              } catch(_fwErr){}
              // 联姻细节——写入角色数据
              if (it.type === 'royal_marriage' && it.marriageDetails) {
                addEB('\u548C\u4EB2', it.marriageDetails);
              }
              // 质子细节
              if (it.type === 'send_hostage' && it.hostageDetails) {
                addEB('\u8D28\u5B50', it.hostageDetails);
              }
              // 宣战——联动 activeWars + 编年
              if (it.type === 'declare_war') {
                if (GM.activeWars) GM.activeWars.push({ attacker: it.from, defender: it.to, startTurn: GM.turn, reason: it.reason || '', declared: true });
                if (!GM.biannianItems) GM.biannianItems = [];
                GM.biannianItems.unshift({
                  turn: GM.turn, startTurn: GM.turn,
                  date: typeof getTSText==='function'?getTSText(GM.turn):'',
                  title: it.from + ' 对 ' + it.to + ' 宣战',
                  content: it.description || (it.from + '向' + it.to + '下战书，两国开战。'),
                  duration: 1, importance: 'high', category: '军事'
                });
              }
              // ── 势力对玩家势力的分发 ──
              if (_pFac && it.to === _pFac) {
                _dispatchFactionActionToPlayer(it, typeInfo);
              }
            }
          });
        }

        // 辅助：他国势力对玩家势力的互动分发
        function _dispatchFactionActionToPlayer(it, typeInfo) {
          if (!GM) return;
          var from = it.from, desc = it.description || typeInfo;
          var turn = GM.turn;
          var date = typeof getTSText==='function'?getTSText(turn):'';
          // 外交类 → 鸿雁（国书）
          var diplomaticTypes = ['send_envoy','demand_tribute','pay_tribute','royal_marriage','send_hostage','sue_for_peace','form_confederation','break_confederation','cultural_exchange','religious_mission','gift_treasure','pay_indemnity','open_market','trade_embargo','recognize_independence'];
          if (diplomaticTypes.indexOf(it.type) >= 0) {
            if (!GM.letters) GM.letters = [];
            // R: 旧版缺 _npcInitiated/sentTurn/deliveryTurn·to 用"朝廷"与其它路径不一致·补齐
            var _capital2 = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
            var _dpv2 = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 30;
            var _nowD2 = (typeof getCurrentGameDay === 'function') ? getCurrentGameDay() : (turn-1)*_dpv2;
            GM.letters.push({
              id: 'letter_diplomatic_'+Date.now()+'_'+Math.random().toString(36).slice(2,5),
              from: from, to: '玩家', toId: GM.playerCharacterId,
              fromLocation: from + '·使节', toLocation: _capital2,
              letterType: 'diplomatic',
              subtype: it.type,
              content: desc + (it.terms ? '\n条款：'+it.terms : '') + (it.tributeItems ? '\n贡物：'+it.tributeItems : ''),
              sentTurn: turn, deliveryTurn: turn,
              _sentDay: _nowD2, _deliveryDay: _nowD2, _travelDays: 0,
              status: 'delivered', urgency: 'normal',
              _npcInitiated: true, _replyExpected: true, _playerRead: false,
              _sendMode: 'multi_courier'
            });
            // 需要玩家回应的重大外交（和亲/索贡/请和/联盟）→ 问对待接见
            var requireResponseTypes = ['royal_marriage','demand_tribute','sue_for_peace','form_confederation','send_envoy'];
            if (requireResponseTypes.indexOf(it.type) >= 0) {
              if (!GM._pendingAudiences) GM._pendingAudiences = [];
              GM._pendingAudiences.push({
                name: from + '使节', reason: typeInfo + '——' + desc, turn: turn,
                isEnvoy: true, fromFaction: from, interactionType: it.type
              });
            }
          }
          // 军事类 → 编年（重大）+ 奏疏（边报）
          var militaryTypes = ['declare_war','border_clash','assassin_dispatch','incite_rebellion','proxy_war','spy_infiltration'];
          if (militaryTypes.indexOf(it.type) >= 0) {
            if (!GM.memorials) GM.memorials = [];
            GM.memorials.push({
              id: 'mem_border_'+Date.now()+'_'+Math.random().toString(36).slice(2,5),
              from: '边军塘报', type: '边报', subtype: '公疏',
              title: from + ' ' + typeInfo,
              content: desc, status: 'pending_review', turn: turn, _arrivedTurn: turn,
              urgency: it.type === 'declare_war' ? 'extreme' : 'urgent'
            });
            // 宣战已在上方入编年；其余军事事件也入编年
            if (it.type !== 'declare_war') {
              if (!GM.biannianItems) GM.biannianItems = [];
              GM.biannianItems.unshift({
                turn: turn, startTurn: turn, date: date,
                title: from + ' ' + typeInfo,
                content: desc, duration: 1,
                importance: it.type === 'border_clash' ? 'high' : 'medium',
                category: '军事'
              });
            }
          }
          // 并吞/承认独立 → 编年
          if (it.type === 'annex_vassal' || it.type === 'recognize_independence') {
            if (!GM.biannianItems) GM.biannianItems = [];
            GM.biannianItems.unshift({
              turn: turn, startTurn: turn, date: date,
              title: it.type === 'annex_vassal' ? (from + '并吞' + it.to) : (from + '宣告独立'),
              content: desc, duration: 1, importance: 'high', category: '政治'
            });
          }
          // 所有对玩家势力的行为都入起居注
          if (GM.qijuHistory) {
            if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({
              turn: turn, date: date,
              content: '【外藩】' + from + ' → 本朝：' + typeInfo + (desc ? '——' + desc.substring(0,80) : ''),
              category: '外交'
            });
          }
        }

        // 处理科技/民政解锁（AI可在推演中解锁科技或推行政策）
        if (p1.tech_civic_unlocks && Array.isArray(p1.tech_civic_unlocks)) {
          p1.tech_civic_unlocks.forEach(function(tu) {
            if (!tu.name) return;
            if (tu.type === 'tech') {
              var tech = GM.techTree ? GM.techTree.find(function(t) { return t.name === tu.name && !t.unlocked; }) : null;
              if (tech) {
                tech.unlocked = true;
                // 扣除费用（如果有）
                if (tech.costs && Array.isArray(tech.costs)) {
                  tech.costs.forEach(function(c) { if (c.variable && GM.vars[c.variable]) GM.vars[c.variable].value = Math.max(GM.vars[c.variable].min||0, GM.vars[c.variable].value - (c.amount||0)); });
                }
                // 应用效果
                if (tech.effect) {
                  Object.entries(tech.effect).forEach(function(e) { if (GM.vars[e[0]]) GM.vars[e[0]].value = clamp(GM.vars[e[0]].value + (parseFloat(e[1])||0), GM.vars[e[0]].min||0, GM.vars[e[0]].max||9999); });
                }
                addEB('\u79D1\u6280', '\u89E3\u9501' + tu.name + (tu.reason ? '(' + tu.reason + ')' : ''));
              }
            } else if (tu.type === 'civic') {
              var civic = GM.civicTree ? GM.civicTree.find(function(c) { return c.name === tu.name && !c.adopted; }) : null;
              if (civic) {
                civic.adopted = true;
                if (civic.costs && Array.isArray(civic.costs)) {
                  civic.costs.forEach(function(c) { if (c.variable && GM.vars[c.variable]) GM.vars[c.variable].value = Math.max(GM.vars[c.variable].min||0, GM.vars[c.variable].value - (c.amount||0)); });
                }
                if (civic.effect) {
                  Object.entries(civic.effect).forEach(function(e) { if (GM.vars[e[0]]) GM.vars[e[0]].value = clamp(GM.vars[e[0]].value + (parseFloat(e[1])||0), GM.vars[e[0]].min||0, GM.vars[e[0]].max||9999); });
                }
                addEB('\u6C11\u653F', '\u63A8\u884C' + tu.name + (tu.reason ? '(' + tu.reason + ')' : ''));
              }
            }
          });
        }

        // 4.1: 处理国策变更（AI可添加/废除国策）
        if (p1.policy_changes && Array.isArray(p1.policy_changes)) {
          if (!GM.customPolicies) GM.customPolicies = [];
          var _pTree = (P.mechanicsConfig && P.mechanicsConfig.policyTree) || [];
          p1.policy_changes.forEach(function(pc) {
            if (!pc.action || !pc.name) return;
            if (pc.action === 'add') {
              // 检查前置条件
              var pDef = _pTree.find(function(pt) { return pt.name === pc.name || pt.id === pc.name; });
              if (pDef && pDef.prerequisites && pDef.prerequisites.length > 0) {
                var allMet = pDef.prerequisites.every(function(pre) {
                  return GM.customPolicies.some(function(cp) { return cp.name === pre || cp.id === pre; });
                });
                if (!allMet) { addEB('国策', pc.name + '前置条件不满足，未能施行'); return; }
              }
              if (!GM.customPolicies.some(function(cp) { return cp.name === pc.name; })) {
                GM.customPolicies.push({ name: pc.name, id: pc.name, enactedTurn: GM.turn, reason: pc.reason || '' });
                addEB('国策', '施行新国策：' + pc.name + (pc.reason ? '（' + pc.reason + '）' : ''));
                // NPC记忆：所有在朝NPC记住新国策
                if (typeof NpcMemorySystem !== 'undefined') {
                  (GM.chars || []).forEach(function(c) {
                    if (c.alive !== false && !_tmIsPlayerChar(c) && c.officialTitle) {
                      NpcMemorySystem.remember(c.name, '朝廷推行新国策：' + pc.name, '平', 4);
                    }
                  });
                }
                if (typeof GameEventBus !== 'undefined') GameEventBus.emit('policy:enacted', { name: pc.name, reason: pc.reason });
              }
            } else if (pc.action === 'remove') {
              if (_tmLandPolicyRemoval(GM, pc.name)) {
                addEB('国策', '废除国策：' + pc.name + (pc.reason ? '（' + pc.reason + '）' : ''));
                // NPC记忆：在朝NPC记住国策废除
                if (typeof NpcMemorySystem !== 'undefined') {
                  (GM.chars || []).forEach(function(c) {
                    if (c.alive !== false && !_tmIsPlayerChar(c) && c.officialTitle) {
                      NpcMemorySystem.remember(c.name, '朝廷废除国策：' + pc.name, '平', 4);
                    }
                  });
                }
                if (typeof GameEventBus !== 'undefined') GameEventBus.emit('policy:abolished', { name: pc.name, reason: pc.reason });
              }
            }
          });
          if (GM.customPolicies.length > 30) GM.customPolicies = GM.customPolicies.slice(-30);
        }

        // 2.4: 处理阴谋干预（AI可推进/破坏/中止阴谋）
        if (p1.scheme_actions && Array.isArray(p1.scheme_actions) && GM.activeSchemes) {
          p1.scheme_actions.forEach(function(sa) {
            if (!sa.schemeId && !sa.schemer) return;
            var scheme = GM.activeSchemes.find(function(s) {
              // 【Codex 审查修·F2】旧存档 sc1c 阴谋无 status → 缺 status 视作 active(仅终态 failure/exposed 才排除)·否则永远推进不了。
              return (sa.schemeId && s.id === sa.schemeId) || (sa.schemer && s.schemer === sa.schemer && (s.status === 'active' || s.status == null));
            });
            if (!scheme) return;
            // 【sc1c 升级·C1 + Codex 审查修·F1】progress 双表征:sc1c=字符串阶段(ChronicleTracker 读)+数值 progressPct(推进);
            //   ★feudal 阴谋(数值 progress)已迁 GM._feudalSchemes 自管(刀丁2)·此账本只余叙事字符串 scheme·故不再按 progress 类型分流。
            var _stagePctC1 = { '长期布局':15, '酝酿中':35, '即将发动':70, '已发':90 };
            var _pctToStageC1 = function(p){ return p < 25 ? '长期布局' : (p < 55 ? '酝酿中' : (p < 85 ? '即将发动' : '已发')); };
            var _tnC1 = scheme.typeName || '密谋';
            if (sa.action === 'advance') {
              var _advAmt = Math.abs(parseInt(sa.amount) || 20);
              // 刀丁2·feudal 数值 scheme 已迁 GM._feudalSchemes(自家账本自管)·此处只余叙事字符串 scheme·撤 typeof 数值分流
              var _pctA = (typeof scheme.progressPct === 'number') ? scheme.progressPct : (_stagePctC1[scheme.progress] || 30);
              _pctA = Math.min(100, _pctA + Math.min(_advAmt, 50));
              scheme.progressPct = _pctA; scheme.progress = _pctToStageC1(_pctA);
              scheme.lastTurn = GM.turn;   // 刀丁1·advance 刷新 lastTurn
              addEB('阴谋', scheme.schemer + '的' + _tnC1 + '被推进(' + sa.reason + ')');
              if (typeof NpcMemorySystem !== 'undefined') NpcMemorySystem.remember(scheme.schemer, _tnC1 + '计划推进顺利', '喜', 5, scheme.target);
            } else if (sa.action === 'disrupt') {
              var _disAmt = Math.abs(parseInt(sa.amount) || 30);
              var _pctD = (typeof scheme.progressPct === 'number') ? scheme.progressPct : (_stagePctC1[scheme.progress] || 30);
              _pctD = Math.max(0, _pctD - Math.min(_disAmt, 50));
              scheme.progressPct = _pctD; scheme.progress = _pctToStageC1(_pctD);
              scheme.lastTurn = GM.turn;   // 刀丁1·disrupt 刷新 lastTurn
              addEB('阴谋', scheme.schemer + '的' + _tnC1 + '受阻(' + sa.reason + ')');
              if (typeof NpcMemorySystem !== 'undefined') NpcMemorySystem.remember(scheme.schemer, _tnC1 + '计划受阻：' + (sa.reason || ''), '忧', 6, scheme.target);
            } else if (sa.action === 'abort') {
              scheme.status = 'failure';
              addEB('阴谋', scheme.schemer + '的' + scheme.typeName + '被迫中止(' + sa.reason + ')');
              if (typeof NpcMemorySystem !== 'undefined') NpcMemorySystem.remember(scheme.schemer, scheme.typeName + '计划被迫中止', '忧', 8, scheme.target);
            } else if (sa.action === 'expose') {
              scheme.status = 'exposed';
              scheme.discovered = true;
              addEB('阴谋', scheme.schemer + '的' + scheme.typeName + '阴谋败露(' + sa.reason + ')');
              if (typeof NpcMemorySystem !== 'undefined') {
                NpcMemorySystem.remember(scheme.schemer, '对' + scheme.target + '的' + scheme.typeName + '阴谋败露，身败名裂', '忧', 9, scheme.target);
                NpcMemorySystem.remember(scheme.target, '识破了' + scheme.schemer + '的' + scheme.typeName + '阴谋', '怒', 8, scheme.schemer);
              }
              // 暴露的阴谋 → 风闻录事（高可信度公告）
              try {
                if (typeof PhaseD !== 'undefined' && PhaseD.addFengwen) {
                  PhaseD.addFengwen({
                    type: '\u63ED\u79C1',
                    text: scheme.schemer + '\u8C0B\u5BB3 ' + scheme.target + ' \u4E4B\u4E8B\u8D25\u9732\u2014\u2014' + String(sa.reason||'').slice(0,60),
                    credibility: 0.9,
                    source: 'scheme_exposed',
                    actors: [scheme.schemer, scheme.target],
                    turn: GM.turn
                  });
                }
              } catch(_e){}
              // 同步更新 ChronicleTracker 条目（阴谋暴露后对玩家可见）
              try {
                if (typeof ChronicleTracker !== 'undefined' && scheme.id) {
                  var _ex = ChronicleTracker.findBySource('scheme', scheme.id);
                  if (_ex) {
                    ChronicleTracker.update(_ex.id, { hidden: false, currentStage: '\u5DF2\u66B4\u9732', result: sa.reason || '' });
                    ChronicleTracker.abort(_ex.id, '\u5DF2\u66B4\u9732');
                  }
                }
              } catch(_e){}
            }
          });
        }

        // 处理时间线/事件触发（统一处理timeline和events）
        if (p1.timeline_triggers && Array.isArray(p1.timeline_triggers)) {
          // 1. 查找时间线事件
          if (P.timeline) {
            var _allTL = [].concat(P.timeline.past||[]).concat(P.timeline.future||[]);
            p1.timeline_triggers.forEach(function(tt) {
              if (!tt || !tt.name) return;
              var evt = _allTL.find(function(t) { return (t.name === tt.name || t.event === tt.name) && !t.triggered; });
              if (evt) {
                evt.triggered = true;
                evt.triggeredTurn = GM.turn;
                evt.triggeredResult = tt.result || '';
                addEB('\u5386\u53F2\u8282\u70B9', evt.name + '\u5DF2\u53D1\u751F' + (tt.result ? '\uFF1A' + tt.result : ''));
                _dbg('[TimelineTrigger] ' + evt.name);
              }
            });
          }
          // 2. 也查找编辑器定义的事件（GM.events）
          if ((GM.events && GM.events.length > 0) || (GM.nativeWorld && GM.nativeWorld.events && GM.nativeWorld.events.length)) {
            p1.timeline_triggers.forEach(function(tt) {
              if (!tt || (!tt.name && !tt.eventId)) return;
              var gmEvt = (global.TM && global.TM.NativeWorld && global.TM.NativeWorld.enabled(GM)) ? global.TM.NativeWorld.resolveEvent(GM,tt) : GM.events.find(function(e) { return e.name === tt.name && !e.triggered; });
              if(gmEvt&&gmEvt.triggered)return;
              if (gmEvt) {
                gmEvt.triggered = true;
                gmEvt.triggeredTurn = GM.turn;
                gmEvt.triggeredResult = tt.result || '';
                if(global.TM&&global.TM.NativeWorld&&global.TM.NativeWorld.enabled(GM)&&!global.TM.NativeWorld.eventVisible(GM,gmEvt))return;
                // v0.2\u00B7\u4E8B\u4EF6\u5E76\u5165\u5FA1\u6848\u65F6\u653F:\u88AB AI \u89E6\u53D1\u7684\u7F16\u8F91\u5668\u4E8B\u4EF6\u82E5\u5E26 choices(\u5F85\u73A9\u5BB6\u51B3\u65AD)\u2192 \u8FDB currentIssues \u5FA1\u6848\u65F6\u653F\u00B7\u8BA9\u73A9\u5BB6\u5728\u90A3\u91CC\u6289\u62E9(\u5F00\u5173\u5F00\u00B7\u590D\u7528\u5F00\u5C40\u4E8B\u4EF6 issue \u7ED3\u6784)\u3002
                //   \u65E0 choices(\u7EAF\u53D9\u4E8B/\u7EAF effect \u4E8B\u4EF6)\u2192 \u8D70\u539F addEB \u4E8B\u4EF6\u680F\u64AD\u62A5(\u8FD1\u4E8B\u901A\u77E5)\u3002\u5F00\u5173\u5173 \u2192 \u5168\u8D70\u539F addEB(\u96F6\u56DE\u5F52)\u3002
                // 选项来源:choices(开局/史实式·tianqi7 用此)优先·playerChoices(剧本作者玩家选项·{label,consequence})兜底映射→choice 结构。
                var _evChoices = (Array.isArray(gmEvt.choices) && gmEvt.choices.length) ? gmEvt.choices
                  : (Array.isArray(gmEvt.playerChoices) && gmEvt.playerChoices.length)
                    ? gmEvt.playerChoices.map(function(_pc){ return { text: _pc.label || _pc.text || '应对', desc: _pc.consequence || _pc.desc || '', aiHint: _pc.consequence || _pc.aiHint || '' }; })
                    : null;
                var _evToIssue = (typeof _eventAdjudicationOn === 'function' && _eventAdjudicationOn() && _evChoices && _evChoices.length);
                if (_evToIssue) {
                  if (!Array.isArray(GM.currentIssues)) GM.currentIssues = [];
                  var _evIid = 'issue_' + (gmEvt.id || gmEvt.name || 'evt');
                  var _evDup = GM.currentIssues.some(function(i){ return (gmEvt.id && i.sourceEventId === gmEvt.id) || i.id === _evIid; });
                  if (!_evDup) {
                    GM.currentIssues.push({
                      id: _evIid, sourceEventId: gmEvt.id || '',
                      title: gmEvt.name || '\u4E8B\u4EF6', description: gmEvt.narrative || gmEvt.description || '',
                      category: gmEvt.importance === '\u5173\u952E' ? '\u5173\u952E\u51B3\u7B56' : '\u8981\u4E8B',
                      status: 'pending', raisedTurn: GM.turn, raisedDate: typeof getTSText === 'function' ? getTSText(GM.turn) : '',
                      choices: _evChoices.slice(),
                      linkedChars: gmEvt.linkedChars || [], linkedFactions: gmEvt.linkedFactions || [],
                      longTermConsequences: gmEvt.longTermConsequences || null,
                      historicalNote: gmEvt.historicalNote || ''
                    });
                    addEB('\u8981\u52A1', '\u4E8B\u4EF6\u4E34\u5FA1\u6848\uFF1A' + (gmEvt.name || ''));
                  }
                } else {
                  addEB('\u4E8B\u4EF6', gmEvt.name + '\u5DF2\u89E6\u53D1' + (tt.result ? '\uFF1A' + tt.result : ''));
                }
                _dbg('[EventTrigger] ' + gmEvt.name);
                // 连锁事件：如果有chainNext，提示AI关注
                if (gmEvt.chainNext) {
                  addEB('\u8FDE\u9501', gmEvt.name + '\u89E6\u53D1\u540E\u5E94\u7EE7\u7EED\u5F15\u53D1: ' + gmEvt.chainNext);
                }
              }
            });
          }
        }
        // 人事记录只供展示，不反喂给已结算的 personnel_changes 兜底写口。
        if (_officePlan) {
          personnelChanges = personnelChanges.slice();
          _officePlan.finish(personnelChanges, _tmRecordSemanticFailure, _officeSyncFailed);
        }
        // Same-turn execution receipts are derived after all domain writers finish.
        if (TM.EdictOutcomes) {
          var _edictEffects = TM.EdictEffects ? TM.EdictEffects.finish(GM, ctx, p1) : [];
          ctx.record.edictReports = TM.EdictOutcomes.receive(GM, p1, ctx.input.edicts || {}, GM.turn, _edictEffects,
            ctx.input.edictActions && ctx.input.edictActions.payArrears);
        }
      }else{
        shizhengji="\u63A8\u6F14\u5B8C\u6210";
      }

    return ns.stages._applyPostValidateAssemble(ctx, { p1: p1, shizhengji: shizhengji, zhengwen: zhengwen, playerStatus: playerStatus, playerInner: playerInner, turnSummary: turnSummary, shiluText: shiluText, szjTitle: szjTitle, szjSummary: szjSummary, personnelChanges: personnelChanges, hourenXishuo: hourenXishuo, _applied: _applied, _applyStart: _applyStart });
  };

  function _tmOfficeDismissKey(dept, position, holder) {
    return [dept || "", position || "", holder || ""].join("\u001f");
  }
  function _tmFindOfficePosition(nodes, dept, position) {
    var found = null;
    (function walk(list) {
      (list || []).forEach(function(node) {
        if (found || !node) return;
        if (node.name === dept && Array.isArray(node.positions)) {
          node.positions.forEach(function(pos) {
            if (!found && pos && pos.name === position) found = { node: node, pos: pos };
          });
        }
        if (!found && Array.isArray(node.subs)) walk(node.subs);
      });
    })(nodes || []);
    return found;
  }
  function _tmIsNonPunitiveOfficeExitReason(reason) {
    var text = String(reason || "");
    if (!text) return false;
    if (/罪|贪|赃|劾|弹|罢|黜|夺|革|免职|下狱|系狱|流放|处决|赐死|失职|问罪|查办|处分/.test(text)) return false;
    return /升任|晋升|擢|超擢|迁任|迁转|转任|调任|改任|补授|拜|授|入阁|起复|外放|赴任/.test(text);
  }
  function _tmBuildOfficeMoveExitMap(G, p1) {
    var map = {};
    if (!G || !p1 || !Array.isArray(p1.office_changes)) return map;
    var appointees = {};
    p1.office_changes.forEach(function(oc) {
      if (!oc || oc.action !== "appoint" || !oc.person) return;
      appointees[oc.person] = oc;
    });
    var assignments = Array.isArray(p1.office_assignments) ? p1.office_assignments : [];
    p1.office_changes.forEach(function(oc) {
      if (!oc || oc.action !== "dismiss" || !oc.dept || !oc.position) return;
      var hit = _tmFindOfficePosition(G.officeTree || [], oc.dept, oc.position);
      var holder = oc.person || oc.name || (hit && hit.pos && hit.pos.holder) || "";
      if (!holder) return;
      var paired = appointees[holder] || assignments.find(function(oa) {
        if (!oa || oa.name !== holder) return false;
        var act = oa.action || "appoint";
        return act === "appoint" || act === "transfer" || act === "promote";
      }) || null;
      if (paired || _tmIsNonPunitiveOfficeExitReason(oc.reason)) {
        map[_tmOfficeDismissKey(oc.dept, oc.position, holder)] = paired || { action: "office_move", reason: oc.reason || "" };
      }
    });
    return map;
  }

  function _tmNpcLedger() {
    return global.TM && global.TM.NPC && global.TM.NPC.ActionLedger ? global.TM.NPC.ActionLedger : null;
  }
  function _tmNpcLedgerPreflight(raw, label) {
    try {
      var L = _tmNpcLedger();
      if (!L || !L.preflight) return true;
      var pf = L.preflight(raw, global.GM);
      if (pf && !pf.ok) {
        if (typeof global.addEB === 'function') global.addEB('过滤', (label || 'AI NPC行动已阻止') + '：' + (raw.actor || raw.name || raw.from || '') + '·' + (pf.errors || []).join('/'));
        return false;
      }
    } catch(_npcLedgerPreflightErr) {}
    return true;
  }
  function _tmNpcLedgerRecord(raw) {
    try {
      var L = _tmNpcLedger();
      if (L && L.record) L.record(raw, { markHandled: false });
    } catch(_npcLedgerRecordErr) {}
  }

})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
