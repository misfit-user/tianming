// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-endturn-prep.js — 回合前置 (R138 从 原 tm-endturn-prep.js L1699-end 精简)
// 姊妹: tm-ai-planning.js (启动 AI 规划·L1-1698)
//       tm-endturn-ai-infer.js (10k 单函数推演)
//       tm-endturn-core.js (入口)
// 包含: _generateConsortAudiences/_generateConsortLiterary (后妃请见/文苑)·
//       _endTurn_init (回合初始化)·_reactToAppointments (点任的反应)·
//       _endTurn_collectInput (收集输入)
// ============================================================

// ============================================================
//  结束回合（核心推演函数  - 单一版本）
// ============================================================
// ============================================================
// 纪传体叙事系统（借鉴晚唐风云 Chronicle System）
// 月度摘要累积 → 年度正史生成，含跨年记忆
// 适配天命全朝代设计：不硬编码任何朝代信息
// ============================================================
/**
 * 纪传体叙事系统 - 月度摘要累积→年度正史
 * @namespace
 * @property {function(number,string,string):void} addMonthDraft
 * @property {function(number):Object|null} getYearChronicle
 * @property {function():number[]} getAvailableYears
 * @property {function():Object} serialize
 * @property {function(Object):void} deserialize
 */
// ══════ ChronicleSystem 已迁移到 tm-chronicle-system.js (R89) ══════
// - var ChronicleSystem = { monthDrafts, yearChronicles, addMonthDraft, ... }
// ═══════════════════════════════════════════════════════

// ============================================================
// [MODULE: EndTurn] 子步骤函数
// ============================================================

/** Step 0: 初始化 — 重置系统、构建快照 */
/**
 * 后妃请见生成器——每回合按冷落/性格/情感决定概率
 * - 默认情感私下模式（mode:'private'）
 * - 30% 概率附带留宿请求（overnight）
 */
function _generateConsortAudiences() {
  if (!GM.chars) return;
  var consorts = GM.chars.filter(function(c){
    return c && c.alive !== false && (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(c) : c.spouse === true);
  });
  if (consorts.length === 0) return;
  if (!GM._pendingAudiences) GM._pendingAudiences = [];
  // 已在队列中的不重复加
  var already = {};
  GM._pendingAudiences.forEach(function(q){ if (q && q.isConsort && q.name) already[q.name] = true; });

  consorts.forEach(function(c){
    if (already[c.name]) return;
    // 冷落天数——上次留宿/私见记录
    var lastVisit = c._lastEmperorVisitTurn || 0;
    var neglectTurns = Math.max(0, GM.turn - lastVisit);
    // 基础概率——冷落愈久愈高
    var prob = Math.min(0.6, 0.05 + neglectTurns * 0.06);
    // 高忠诚低压力：主动请见意愿稍高；高压力则频繁请见求慰
    if ((c.stress||0) > 50) prob += 0.1;
    if ((c.loyalty||50) > 80) prob += 0.05;
    // 皇后地位高，主动请见概率略减（更矜持）
    if (c.spouseRank === 'empress') prob *= 0.7;
    // 侍妾身份主动请见概率也低
    if (c.spouseRank === 'attendant') prob *= 0.6;
    // 皇帝荒淫度高——妃嫔主动请见更活跃
    if ((GM._tyrantDecadence||0) > 40) prob += 0.1;
    if (Math.random() > prob) return;
    // 决定情绪基调
    var moods = ['企盼'];
    if (neglectTurns >= 3) moods.push('幽怨','思念','思念');
    if ((c.stress||0) > 60) moods.push('忧惧');
    if (c.children && c.children.length > 0) moods.push('喜悦');
    if ((c.ambition||50) > 70) moods.push('进言');
    // 皇后特有——报告后宫事务（其职责所在，权重较高）
    if (c.spouseRank === 'empress') {
      moods.push('宫务','宫务','宫务');  // 三倍权重，比其他情绪更常出现
    }
    var mood = moods[Math.floor(Math.random()*moods.length)];
    // 留宿概率（按亲密度 + 荒淫度）
    var overnightProb = 0.25 + Math.min(0.3, neglectTurns*0.04) + Math.min(0.2, (GM._tyrantDecadence||0)*0.003);
    if (mood === '幽怨' || mood === '忧惧') overnightProb *= 0.7;
    if (mood === '喜悦' || mood === '思念') overnightProb *= 1.3;
    var requestOvernight = Math.random() < overnightProb;
    // 请见事由
    var reason = (mood === '喜悦' ? '有喜事禀报' : mood === '幽怨' ? '久未蒙幸·心有不平' : mood === '思念' ? '思念陛下·请一叙' : mood === '忧惧' ? '宫中有事相告' : mood === '进言' ? '欲进忠言' : mood === '宫务' ? '奏禀后宫事务' : '请安问候');
    GM._pendingAudiences.push({
      name: c.name, reason: reason, turn: GM.turn,
      isConsort: true, consortMood: mood, requestOvernight: requestOvernight,
      mode: 'private'
    });
    if (typeof addEB === 'function') addEB('\u540E\u5BAB', c.name + '\u8BF7\u89C1\u00B7' + mood + (requestOvernight?'\u00B7\u542B\u7559\u5BBF\u8BF7':''));
  });
}

/**
 * 后妃文苑参与生成器——高学识/智力后妃按概率作诗/词/札记投稿
 * 每回合调用一次，命中则为 GM.culturalWorks 追加作品（若存在），并在史记记录
 * 动机多样：吸引帝注意/发泄闷气/喜爱作文/借物言志/应景
 */
function _generateConsortLiterary() {
  if (!GM.chars) return;
  var spouses = GM.chars.filter(function(c){
    return c && c.alive !== false && (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(c) : c.spouse === true);
  });
  if (spouses.length === 0) return;
  if (!GM.culturalWorks) GM.culturalWorks = [];
  var scn = typeof findScenarioById === 'function' ? findScenarioById(GM.sid) : null;
  var era = scn && (scn.era || scn.dynasty) || '';

  spouses.forEach(function(c){
    // 参与门槛：智力或学识任一 >= 65
    var intel = c.intelligence || 0;
    var hasLearning = c.learning && /(\u8BD7\u8BCD|\u6587\u5B66|\u7ECF\u5B66|\u5112|\u7406\u5B66|\u4E49\u7406|\u8BE0|\u7FB2)/.test(c.learning);
    if (intel < 65 && !hasLearning) return;
    // 基础概率
    var prob = 0.04 + (intel - 60) * 0.005;  // 智力 65 起约 6.5%，智力 90 起约 19%
    if (hasLearning) prob += 0.08;
    if ((c.stress||0) > 55) prob += 0.05;  // 压力大→发泄作文
    var neglectTurns = Math.max(0, GM.turn - (c._lastEmperorVisitTurn||0));
    if (neglectTurns >= 4) prob += 0.06;     // 冷落久→借文抒怀
    if (c.traitIds && P.traitDefinitions) {  // person-ok：特质名只用来加减作文的机率，不进提示词
      var tNames = c.traitIds.map(function(id){var d=P.traitDefinitions.find(function(t){return t.id===id;}); return d?d.name:'';}).join('');  // person-ok
      if (/笔|文|风雅|才女|聪慧/.test(tNames)) prob += 0.1;
    }
    prob = Math.min(0.3, prob);
    if (Math.random() > prob) return;
    // 决定动机
    var motives = ['随心而作'];
    if (neglectTurns >= 4) { motives.push('借物言志','宫怨独吟','寄意君王'); }
    if ((c.stress||0) > 55) { motives.push('发泄幽绪'); }
    if (intel >= 85 || hasLearning) { motives.push('喜作此事','偶得佳句'); }
    if ((c.ambition||50) > 65) { motives.push('欲邀帝赏','传名宫外'); }
    if (GM._tyrantDecadence && GM._tyrantDecadence > 40) { motives.push('规劝君主'); }
    var motive = motives[Math.floor(Math.random()*motives.length)];
    // 体裁
    var genres = ['诗','词','札记','小令','赋'];
    if (/\u7ECF|\u4E49\u7406/.test(c.learning||'')) genres.push('笺释');
    var genre = genres[Math.floor(Math.random()*genres.length)];
    // 风格标签按情绪
    var mood = motive.indexOf('宫怨') >= 0 || motive.indexOf('幽') >= 0 ? '\u5E7D\u6028'
             : motive.indexOf('邀') >= 0 ? '\u7F20\u7EF5'
             : motive.indexOf('规') >= 0 ? '规劝'
             : motive.indexOf('发泄') >= 0 ? '愤懑'
             : '\u6E05\u96C5';
    var work = {
      id: 'cw_consort_' + Date.now() + '_' + Math.random().toString(36).slice(2,6),
      author: c.name,
      authorRole: c.spouseRank || 'consort',
      authorIsSpouse: true,
      title: '',  // AI 下回合可补
      genre: genre,
      subtype: genre,
      mood: mood,
      motive: motive,
      preview: '',  // AI 下回合可补
      turn: GM.turn,
      date: (typeof getTSText === 'function') ? getTSText(GM.turn) : '',
      era: era,
      _pendingAIComplete: true  // 标记·下回合 AI 据此生成题名和首句
    };
    GM.culturalWorks.push(work);
    if (typeof addEB === 'function') addEB('\u6587\u82D1', c.name + '\u4F5C\u300A' + genre + '\u300B\u4E00\u9996\u00B7' + motive);
    // 若是吸引帝意或规劝，标记以便 AI 让皇帝可能读到
    if (motive.indexOf('邀') >= 0 || motive.indexOf('寄意') >= 0 || motive.indexOf('规劝') >= 0) {
      if (!GM._consortPendingLiteraryForEmperor) GM._consortPendingLiteraryForEmperor = [];
      GM._consortPendingLiteraryForEmperor.push({ name: c.name, workId: work.id, motive: motive, turn: GM.turn });
    }
  });
}

function _endTurn_init() {
  _dbg('========== 回合结算开始 (T' + GM.turn + ') ==========');
  // 快照本回合结算前的经济/户口状态（供 _renderUnifiedChanges 显示增减）
  try {
    GM._prevGuoku      = GM.guoku      ? JSON.parse(JSON.stringify(GM.guoku))      : null;
    GM._prevNeitang    = GM.neitang    ? JSON.parse(JSON.stringify(GM.neitang))    : null;
    GM._prevPopulation = GM.population ? JSON.parse(JSON.stringify(GM.population)) : null;
  } catch(_snapE) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(_snapE, 'endTurn] snapshot failed:') : console.warn('[endTurn] snapshot failed:', _snapE); }
  // RNG检查点（支持存档重放）
  if (typeof checkpointRng === 'function') checkpointRng();
  // 角色完整字段守卫（回合中若有新角色产生，下一回合始端补齐）
  try {
    if (typeof CharFullSchema !== 'undefined' && typeof CharFullSchema.ensureAll === 'function' && Array.isArray(GM.chars)) {
      CharFullSchema.ensureAll(GM.chars);
    }
  } catch(e) { (window.TM && TM.errors && TM.errors.capture) ? TM.errors.capture(e, 'endTurn_init] CharFullSchema.ensureAll 失败:') : console.error('[endTurn_init] CharFullSchema.ensureAll 失败:', e); }
  // 清空本回合机械结算暂存
  GM._turnBattleResults = [];
  GM._turnRebellionResults = [];
  GM._turnSiegeResults = [];
  GM._turnSchemeResults = [];
  AccountingSystem.resetLedger();
  var queueStats = ChangeQueue.getStats();
  _dbg('[endTurn] 变动队列状态:', queueStats);
  // npcContext 死流已移除(buildNpcContext + 决策驱动 vestigial·ctx.input.npcContext 全库零功能读取)
  return null;
}

function _appointmentNameInList(list, targetName) {
  if (!list || !targetName) return false;
  if (Array.isArray(list)) {
    return list.some(function(x){
      if (!x) return false;
      if (typeof x === 'string') return x === targetName || x.indexOf(targetName) >= 0;
      return x.name === targetName || x.id === targetName || x.target === targetName || x.character === targetName;
    });
  }
  if (typeof list === 'object') return !!list[targetName];
  return false;
}

function _appointmentRelationValue(from, to) {
  if (!from || !to || !from.name || !to.name) return 0;
  try {
    if (typeof AffinityMap !== 'undefined' && AffinityMap && typeof AffinityMap.get === 'function') {
      var aff = Number(AffinityMap.get(from.name, to.name));
      if (isFinite(aff)) return aff;
    }
  } catch(_) {}
  var maps = [from.relations, from.relationships, from.relationMap];
  for (var i = 0; i < maps.length; i++) {
    var rel = maps[i] && maps[i][to.name];
    if (typeof rel === 'number' && isFinite(rel)) return rel;
    if (rel && typeof rel.value === 'number' && isFinite(rel.value)) return rel.value;
    if (rel && typeof rel.score === 'number' && isFinite(rel.score)) return rel.score;
  }
  return 0;
}

function _appointmentIsPoliticalEnemy(rival, appointed) {
  if (!rival || !appointed) return false;
  var targetName = appointed.name;
  if (_appointmentNameInList(rival.rivals, targetName) ||
      _appointmentNameInList(rival.enemies, targetName) ||
      _appointmentNameInList(rival.politicalRivals, targetName) ||
      _appointmentNameInList(rival.politicalEnemies, targetName) ||
      _appointmentNameInList(rival.opponents, targetName)) return true;
  return false;
}

function _appointmentShouldResent(rival, appointed) {
  return !!rival && !!appointed && (_appointmentIsPoliticalEnemy(rival, appointed) || _appointmentRelationValue(rival, appointed) <= -25);
}

/** 官制树点了谁：关系差的、政敌会不满。只看关系簿，不看性情描写里的字 */
function _reactToAppointments(appointments) {
  if (!GM.chars) return;
  appointments.forEach(function(a) {
    var appointed = findCharByName(a.character);
    if (!appointed) return;
    GM.chars.forEach(function(rival) {
      if (rival.name === a.character || rival.isPlayer || rival.alive === false) return;
      if (rival.faction && rival.faction === appointed.faction && _appointmentShouldResent(rival, appointed)) {
        if (typeof adjustCharacterLoyalty === 'function') {
          adjustCharacterLoyalty(rival, -3, '\u540C\u52BF\u529B\u5B98\u5458\u5AC9\u5992' + a.character + '\u5347\u8FC1', { source:'appointment-rival-jealousy' });
        } else {
          var oldRivalL = (typeof rival.loyalty === 'number' && isFinite(rival.loyalty)) ? rival.loyalty : 50;
          rival.loyalty = Math.max(0, oldRivalL - 3);
        }
        if (typeof AffinityMap !== 'undefined') AffinityMap.add(rival.name, a.character, -5, '嫉妒其升迁');
        if (typeof StressSystem !== 'undefined') StressSystem.checkStress(rival, '屈居人下');
      }
      // 对立势力的角色可能不满
      if (rival.faction && rival.faction !== appointed.faction && (rival.loyalty || 50) < 40) {
        if (typeof adjustCharacterLoyalty === 'function') {
          adjustCharacterLoyalty(rival, -2, '\u5BF9\u7ACB\u52BF\u529B\u4EBA\u4E8B\u4EFB\u547D\u4E0D\u6EE1', { source:'appointment-opposition-discontent' });
        } else {
          var oldOppL = (typeof rival.loyalty === 'number' && isFinite(rival.loyalty)) ? rival.loyalty : 50;
          rival.loyalty = Math.max(0, oldOppL - 2);
        }
      }
    });
  });

}

/** 一道旨发给一个外地的人：立一封信，路程按日子走，到以前他不知道。发给谁由调用方定；裁判的写口也走这里 */
function _sendEdictLetter(et, ch, text) {
  // 收件人是别家的，作外交文书；否则走原路径
  var _own = (P.playerInfo && P.playerInfo.factionName) || '';
  var _ltType = _own && ch.faction && ch.faction !== _own ? 'diplomatic_dispatch' :
                (et.category === '军令' ? 'military_order' : 'formal_edict');
  // 诏令走官驿：常诏经急递铺（日行三百里），军令马上飞递（八百里）；日行五十里是私人捎信的脚程
  var _urgency = et.category === '军令' ? 'extreme' : 'urgent';
  var _capital = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
  var toLoc = ch.location || _capital;
  var days = (typeof calcLetterDays === 'function') ? calcLetterDays(_capital, toLoc, _urgency) : 5;
  var dpv = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 15;
  var deliveryTurns = Math.max(1, Math.ceil(days / dpv));
  var nowDay = (typeof getCurrentGameDay === 'function') ? getCurrentGameDay() : (GM.turn-1)*dpv;
  var letter = {
    id: (typeof uid === 'function') ? uid() : 'lt_' + Date.now() + '_' + Math.random(),
    from: '玩家', to: ch.name,
    fromLocation: _capital, toLocation: toLoc,
    content: '【' + et.category + '】' + (text || et.content),
    sentTurn: GM.turn,
    deliveryTurn: GM.turn + deliveryTurns,
    replyTurn: GM.turn + deliveryTurns + Math.max(1, Math.ceil(days / dpv)),
    // 时间制·权威
    _sentDay: nowDay,
    _deliveryDay: nowDay + days,
    _replyDay: nowDay + days * 2 + 3,
    _travelDays: days,
    reply: '', status: 'traveling',
    urgency: _urgency,
    letterType: _ltType,
    _edictId: et.id, // 关联诏令
    _autoFromEdict: true, // 标记为诏令自动生成
    _sendMode: 'multi_courier', // 默认多路驿递·更真实·享 ×0.15
    _replyExpected: true
  };
  if (!GM.letters) GM.letters = [];
  if (typeof _ltAddressOutgoing === 'function') letter = _ltAddressOutgoing(letter, ch);
  GM.letters.push(letter);
  if (typeof addEB === 'function') addEB('诏令传书', '诏令「' + et.content.slice(0,20) + '…」已遣使致' + ch.name + '（' + toLoc + '）');
  return letter;
}

/** Step 1: 收集玩家输入 */
function _endTurn_collectInput(ctx) {
  // 旧档里照字眼抓来的移动、改革、财政、外交簿：引擎删了，留着的这一批不再兜底
  GM._turnMoveCommands = []; GM._turnFiscalReforms = []; GM._turnFiscalActions = []; GM._turnDiploActions = [];
  var trial = typeof TM !== 'undefined' && TM.Referee && TM.Referee.Turn && TM.Referee.Turn.isTrial(ctx);
  // 裁判开着：诏令、行止的意思只由裁判读原文来判。这里登记原文、记本子、走时间，不照字眼动世界
  var referee = !trial && typeof TM !== 'undefined' && !!(TM.Endturn && TM.Endturn.ModeContract) && TM.Endturn.ModeContract.selectedMode(P, ctx) === 'referee';
  if (!trial) try {
    if (window.TMPhase8FormalBridge && typeof window.TMPhase8FormalBridge.syncEdictDraftsToLegacy === 'function') window.TMPhase8FormalBridge.syncEdictDraftsToLegacy();
    else if (typeof window.syncPhase8FormalEdictDrafts === 'function') window.syncPhase8FormalEdictDrafts();
  } catch(_) {}
  var edicts={political:(_$("edict-pol")?_$("edict-pol").value:"").trim(),military:(_$("edict-mil")?_$("edict-mil").value:"").trim(),diplomatic:(_$("edict-dip")?_$("edict-dip").value:"").trim(),economic:(_$("edict-eco")?_$("edict-eco").value:"").trim(),other:(_$("edict-oth")?_$("edict-oth").value:"").trim()};
  if (trial) {
    TM.Referee.Turn.current(ctx);
    TM.Referee.Turn.assertNoDrafts(GM);
    // 已在原公文账上的材料经案单调卷；绝不走下面旧文字落效、发信或复制批令。
    if (TM.EdictEfficacy) {
      TM.EdictEfficacy.tick(GM);
      TM.EdictEfficacy.prune(GM, typeof turnsForMonths === 'function' ? turnsForMonths(24) : 24);
    }
    resetTurnChanges();
    var previous={};Object.entries(GM.vars).forEach(function(e){previous[e[0]]=e[1].value;});
    if (TM.ImperialOrders) TM.ImperialOrders.tick(GM);
    return {edicts:{},xinglu:'',memRes:[],oldVars:previous,edictActions:null,tyrantActivities:[]};
  }
  // 记录玩家决策
  if (edicts.political) recordPlayerDecision('edict', '政令:' + edicts.political.substring(0, 80));
  if (edicts.military) recordPlayerDecision('edict', '军令:' + edicts.military.substring(0, 80));
  if (edicts.diplomatic) recordPlayerDecision('edict', '外交:' + edicts.diplomatic.substring(0, 80));
  if (edicts.economic) recordPlayerDecision('edict', '经济:' + edicts.economic.substring(0, 80));
  // 1.1: 诏令执行追踪——记录本回合所有诏令·同 content 未完成诏令去重
  if (!GM._edictTracker) GM._edictTracker = [];
  var _thisTurnPromulgated = (GM.edicts||[]).filter(function(e){ return e && typeof e === 'object' && e.turn === GM.turn && e.status === 'promulgated'; });
  var _edictCats = [{key:'political',label:'政令'},{key:'military',label:'军令'},{key:'diplomatic',label:'外交'},{key:'economic',label:'经济'},{key:'other',label:'其他'}];
  _edictCats.forEach(function(cat) {
    if (!edicts[cat.key]) return;
    var _content = edicts[cat.key];
    if (typeof TM !== 'undefined' && TM.EdictOutcomes && _thisTurnPromulgated.some(function(p) {
      return p.id && String(p.text || '').trim() === _content;
    })) return;
    var _dup = GM._edictTracker.some(function(t) {
      if (!t || t.content !== _content) return false;
      return t.status === 'pending' || t.status === 'executing' || t.status === 'partial' || t.status === 'obstructed' || t.status === 'pending_delivery';
    });
    if (!_dup) {
      GM._edictTracker.push({ id: uid(), content: _content, category: cat.label, turn: GM.turn, status: 'pending', assignee: '', feedback: '', progressPercent: 0 });
    }
  });
  // 诏令效力（tm-edict-efficacy.js）：补齐编号、有期诏令期满转为已到期，再清理旧追踪记录。
  // 保留：本回合全部 + 未完成诏令（跨回合追踪·无年限）+ 仍现行的诏令（办结不等于废止）+ 其余已完成/失败者两年
  if (typeof TM !== 'undefined' && TM.EdictEfficacy) {
    TM.EdictEfficacy.tick(GM);
    TM.EdictEfficacy.prune(GM, (typeof turnsForMonths === 'function') ? turnsForMonths(24) : 24);
  }

  // 判定本回合 edicts 来源：已颁行润色稿 / 玩家原文（不含润色）
  var _edictsSource = _thisTurnPromulgated.length > 0 ? 'promulgated' : 'original';
  // 整体颁行的润色诏书（颁行天下）：作为「一道完整诏书」整体注入推演·不拆进政令类·
  // AI 通览全文自行识别其中任命/钱粮/军务/外交各项。留档(手稿入档·status=draft)不在此列·仍走分类草拟。
  if (_thisTurnPromulgated.length > 0) {
    var _decreeText = _thisTurnPromulgated.map(function(e){ return String((e && e.text) || '').trim(); }).filter(Boolean).join('\n\n');
    if (_decreeText) {
      edicts.decree = _decreeText;
      if (typeof recordPlayerDecision === 'function') recordPlayerDecision('edict', '颁行诏书:' + _decreeText.substring(0, 80));
    }
  }
  if (typeof TM !== 'undefined' && TM.EdictOutcomes) TM.EdictOutcomes.collect(GM, edicts, GM.turn);

  // A typed attachment is read only from the exact sole issued original,
  // not from the tracker text, a draft, or a similar name.
  var _typedEdict = _thisTurnPromulgated.length===1 && _thisTurnPromulgated[0];
  var _typedProof = _typedEdict && typeof TM!=='undefined' && TM.EdictConfirmedIntent?.read(GM,_typedEdict);
  var _typedGovernance = _typedProof && _typedProof.kind!=='quota' &&
    TM.EdictOrigin?.originalDeclaration(GM,_typedEdict);
  var _typedQuota = _typedProof?.kind==='quota' && TM.EdictOrigin?.quota(GM,_typedEdict);
  if (_typedProof && (_typedProof.kind==='quota'?
      !_typedQuota||JSON.stringify(_typedQuota)!==JSON.stringify(_typedEdict._examPlacesOrigin):!_typedGovernance)) _typedProof=null;
  function isThisTypedEdict(et){
    return _typedProof&&et.id===_typedEdict.id&&et.turn===_typedEdict.turn&&et.content===_typedEdict.text&&
      et.category==='诏书'&&GM._edictTracker.filter(t=>t?.id===et.id).length===1;
  }
  // 1.2: 告身和发文。收件人只认两样：官制树点任的新旧两人，颁诏时点选的那一位。
  // 诏令正文里提到谁不算；裁判开着时发给谁由裁判读了诏令再发（写口 message）
  var _capital = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
  GM._edictTracker.forEach(function(et) {
    if (et.turn !== GM.turn || et._deliveryChecked) return;
    et._deliveryChecked = true;
    var _notice = !referee && et._offTreeAppoint && et._appointmentAction;
    var _to = _notice ? [_notice.character, _notice.oldHolder].filter(Boolean) : [];
    var _picked = isThisTypedEdict(et) && _typedProof.kind === 'dispatch' ? _typedProof.toId : null;
    var _remoteTargets = (GM.chars || []).filter(function(c) {
      return c.alive !== false && !c.isPlayer && c.location && !_isSameLocation(c.location, _capital) &&
        (_picked ? c.id === _picked : _to.indexOf(c.name) >= 0);
    });
    et._deliveryStatus = _remoteTargets.length && !_notice ? 'sending' : 'local'; // 任免本身不等告身
    if (!_remoteTargets.length) return;
    et._remoteTargets = _notice ? [] : _remoteTargets.map(function(c) { return c.name; });
    et._letterIds = [];
    if (_notice) et._noticeLetterIds = [];
    _remoteTargets.forEach(function(ch) { (_notice ? et._noticeLetterIds : et._letterIds).push(_sendEdictLetter(et, ch).id); });
  });

  // 主角行止（单一输入框）
  var xinglu = (_$("xinglu-pub") ? _$("xinglu-pub").value : "").trim() || (_$("xinglu") ? _$("xinglu").value : "").trim();
  // 行止记入玩家角色记忆
  var _prepPlayer = (typeof TM !== 'undefined' && TM.Player && typeof TM.Player.getCharacter === 'function')
    ? TM.Player.getCharacter(GM)
    : (GM.chars || []).find(function(c) { return c && c.isPlayer === true; });
  if (xinglu && typeof NpcMemorySystem !== 'undefined' && _prepPlayer) {
    NpcMemorySystem.remember(_prepPlayer.name, xinglu, '\u5E73', 5, '', { type: 'personal' }); // 写明是自己的行止，不让记忆照字眼猜是恩是叛
  }
  var memRes=GM.memorials.map(function(m){return{from:m.from,type:m.type,status:m.status,reply:m.reply};});
  // 事的容器（甲1a，开关默认关）：本回合诏令登记之后、推演之前，把旧账整理成案单存进 GM.matters。
  // 只读，不改世界，不调模型；出错只记下，绝不挡回合。
  if (typeof TM !== 'undefined' && TM.Matters && P.conf && P.conf.mattersLedgerEnabled === true) {
    try { TM.Matters.file(GM, { edictDrafts: edicts, xinglu: xinglu }); }
    catch (_mtE) {
      try { console.warn('[事的容器] 整理案单失败', _mtE); } catch (_) {}
      try { if (TM.errors && typeof TM.errors.captureSilent === 'function') TM.errors.captureSilent(_mtE, 'matters-file'); } catch (_) {}
    }
  }
  if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({turn:GM.turn,time:getTSText(GM.turn),edicts:edicts,xinglu:xinglu,memorials:memRes,edictsSource:_edictsSource});
  resetTurnChanges();
  // 注意：不在此处清空 _couplingReport/_edictExecutionReport/_buildingOutputReport/_npcIntents/_healthAlerts/_decisionAlerts
  // 这些字段由上一回合的 SettlementPipeline 设置，在本回合 AI prompt 中读取（"上回合发生了什么"）
  // 它们会在本回合的 SettlementPipeline 中被覆盖为新值
  var oldVars={};Object.entries(GM.vars).forEach(function(e){oldVars[e[0]]=e[1].value;});
  var input = {edicts:edicts,xinglu:xinglu,memRes:memRes,oldVars:oldVars,edictActions:null};
  // 宰相建议（供 AI prompt 参考）
  var chancellorSuggestions = generateChancellorSuggestions();
  if (chancellorSuggestions.length > 0) {
    input.suggestions = chancellorSuggestions;
  }

  // 收集昏君活动
  function collectPicked() {
    if (typeof TyrantActivitySystem !== 'undefined') input.tyrantActivities = TyrantActivitySystem.collectActivities();
  }
  function finish() {
    if (!input.tyrantActivities) collectPicked();
    // 裁判开着：玩家点选的消遣记成他当面做的事，花多少、落什么名声由裁判判；写定的数附在后头，不照着扣加
    if (referee && TM.PlayerOrders) (input.tyrantActivities || []).forEach(function(act) {
      TM.PlayerOrders.issue({ act: 'activity.' + act.id, label: '消遣', deed: true, quiet: true, set: act.id, text: '这一回' + act.name + (act.desc ? '：' + act.desc : '') + '。', facts: [['什么', act.name], ['剧本写的花费', act.cost], ['剧本写的所得', act.gain]] });
    });
    if (window.TM && TM.BuildingOrders) input.buildingOrders = TM.BuildingOrders.collect(GM, P, edicts);
    else if (Object.keys(edicts).some(function(k) { return String(edicts[k] || '').indexOf('〔营造案 build-') >= 0; }) || (GM.edicts || []).some(function(e) { return e && e.turn === GM.turn && e.status === 'promulgated' && e.buildingOrderRefs && e.buildingOrderRefs.length; })) throw new Error('营造案核办模块未加载，已停止提交，请重新加载游戏');
    if (window.TM && TM.ImperialOrders) TM.ImperialOrders.tick(GM);
    return input;
  }

  // 颁诏时点选、核过印的立策（不是从字里认的）照旧入册，办得怎样由推演判
  if (_typedProof && _typedProof.kind === 'enact' && edicts.decree === _typedEdict.text && TM.EdictOrigin?.canEnact(GM, _typedEdict)) {
    var _enacted = { id: 'custom_' + uid(), name: _typedProof.name, category: 'general', turn: GM.turn };
    applyCustomPolicies([_enacted]);
    try { TM.EdictOrigin.admitted(GM, _typedEdict, edicts, _enacted); } catch (_) { /* 证不全不改变入册 */ }
  }
  if (referee) return finish();

  // 执行管线只摆给模型看；官制树点的任命按原编号带下去，别的令由模型给结构化字段落账
  var _edictCategory = edicts.decree ? '诏书' : edicts.political ? '政令' : edicts.military ? '军令' : edicts.diplomatic ? '外交' : edicts.economic ? '经济' : '';
  processEdictEffects(_edictCats.map(function(c) { return edicts[c.key]; }).concat(edicts.decree).filter(Boolean).join('\n'), _edictCategory);
  input.edictActions = { appointments: officePickerAppointments(edicts.political) };
  if (input.edictActions.appointments.length) _reactToAppointments(input.edictActions.appointments);
  return finish();
}

/** Step 2: AI 推演 — 调用 AI 生成时政记/正文/数值变化 */
