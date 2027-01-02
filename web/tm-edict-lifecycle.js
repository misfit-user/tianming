// @ts-check
// ============================================================
// 诏令生命周期 + 类型分化 + 利益集团阻力模型
// 中国施政真实模型——诏令不是一纸即成，有程序、有阻力、有变形
// ============================================================

// ── 诏令类型（12 大类） ──
// 生命周期以真实时间(天数)表示，游戏运行时按 P.time.daysPerTurn 换算为回合数
// 历史经验值：改革需 3-15 年；减税需数月；人事 1-3 月；大赦即日；战事 1-3 年
var EDICT_TYPES = {
  amnesty: {
    label:'大赦/恩诏', lifecycleDays:7, immediate:true,
    historyPaths:['新帝登基','遇吉祥','平叛后'],
    affectedClasses:{ '农民':+8, '囚犯':+30, '官僚':0 },
    resistance:{ '士绅':5, '官僚':5 },
  },
  reward: {
    label:'封赏/加恩', lifecycleDays:10, immediate:true,
    historyPaths:['功臣封赏','寿辰恩荣'],
    affectedClasses:{ '官僚':+10, '宗室':+15, '国库':-3 },
    resistance:{ '清议士林':10 },
  },
  personnel: {
    label:'人事任免', lifecycleDays:60, immediate:false,
    historyPaths:['新官上任','调任外放','罢免'],
    affectedClasses:{ '官僚':+5, '党派':+10 },
    resistance:{ '失势方':30 },
  },
  tax_reduction: {
    label:'减免赋税', lifecycleDays:180, immediate:false,
    historyPaths:['灾后','新君恩','太平年'],
    affectedClasses:{ '农民':+15, '商贾':+8, '国库':-15 },
    resistance:{ '地方胥吏':30, '征税官':20 },
    unintendedRisk:'middlemen_skim',
  },
  tax_increase: {
    label:'加征/派捐', lifecycleDays:180, immediate:false,
    historyPaths:['军费','灾后','内廷花销'],
    affectedClasses:{ '农民':-20, '商贾':-15, '国库':+10 },
    resistance:{ '农民':60, '士绅':40 },
    unintendedRisk:'peasant_revolt',
  },
  admin_reform: {
    label:'行政改革', lifecycleDays:1095, immediate:false, phased:true, // 3年
    historyPaths:['新君革新','中兴'],
    affectedClasses:{ '官僚':-10, '皇权':+15 },
    resistance:{ '官僚':70, '被裁者':90 },
  },
  economic_reform: {
    label:'经济改革', lifecycleDays:3650, immediate:false, phased:true, // 约10年(王安石变法约15年)
    historyPaths:['王安石','张居正','雍正'],
    affectedClasses:{ '国库':+20, '士绅':-20, '豪强':-25 },
    resistance:{ '士绅':85, '豪强':95, '胥吏':70 },
    unintendedRisk:'elite_backlash',
  },
  military_mobilize: {
    label:'军事动员', lifecycleDays:180, immediate:false,
    historyPaths:['征伐','平叛'],
    affectedClasses:{ '军人':+10, '农民':-15, '国库':-20 },
    resistance:{ '反战派':30 },
  },
  diplomacy: {
    label:'对外战和', lifecycleDays:90, immediate:false,
    historyPaths:['和亲','议和','宣战','册封'],
    affectedClasses:{ '外藩':0 },
    resistance:{ '主战派':50, '主和派':50 },
  },
  imperial_ritual: {
    label:'巡幸/祭祀', lifecycleDays:120, immediate:false,
    historyPaths:['封禅','谒陵','南巡','祭天'],
    affectedClasses:{ '皇权':+10, '地方':-10, '国库':-15 },
    resistance:{ '地方':40, '清议':30 },
  },
  criminal_justice: {
    label:'刑狱敕命', lifecycleDays:14, immediate:true,
    historyPaths:['大狱','平反','诛杀'],
    affectedClasses:{ '朝野':0 },
    resistance:{ '同党':40 },
  },
  education_culture: {
    label:'文教诏', lifecycleDays:730, immediate:false, // 2年(建学/修书周期)
    historyPaths:['开科','兴学','修书'],
    affectedClasses:{ '士人':+15, '寒门':+10, '国库':-5 },
    resistance:{ '世家':20 },
  },
  enke: {
    // G2·Phase G·step 0a·恩科·v3.1 Path C 诏令集成
    label:'恩科',
    lifecycleDays:730,                      // 2 年完成 (筹备 + 乡试 + 会试 + 殿试 + 谢恩)
    immediate:false, phased:true,
    historyPaths:['登基恩科','寿诞恩科','大婚恩科','平乱恩科','瑞祥恩科','无故强发'],
    affectedClasses:{ '士林':+10, '官僚':-5, '国库':-8 },
    resistance:{ '清议士林':30, '常科派':40, '礼部':50 },
    unintendedRisk:'enke_abuse_party',      // 滥开 → 恩科党尾大不掉
  },
  wuju: {
    // G3·Phase G·武举·Path C 诏令集成·M4 strong keyword required
    label:'武举',
    lifecycleDays:1095,                       // 3 年 phased
    immediate:false, phased:true,
    historyPaths:['war-crisis','general-shortage','periodic','muster-warriors','无故强发武举'],
    affectedClasses:{ '军':+15, '士林':-3, '国库':-15 },
    resistance:{ '文官':40, '清议':30, '兵部':20 },
    unintendedRisk:'military_coup_risk',      // 武勋哗变·尾大不掉
  },
  school: {
    // Phase H·私学/书院·Path C 诏令集成·15 类·strong keyword
    label:'兴学/禁讲学',
    lifecycleDays:1095,                       // 3 年 phased
    immediate:false, phased:true,
    historyPaths:['兴官学','禁讲学','扶书院','官化书院','无故强禁'],
    affectedClasses:{ '士林':+10, '国库':-5, '皇权':+5 },
    resistance:{ '士林':50, '在野儒':70, '清议':40 },
    unintendedRisk:'literati_revolt',          // 士林反弹·东林党根源
  },
  tongzi: {
    // G5·Phase G·童子科·Path C 诏令集成·17 类·罕见 (10 年 cooldown)·strong keyword
    label:'童子科',
    lifecycleDays:365,                         // 1 年完成·短周期
    immediate:false, phased:true,
    historyPaths:['recommendation','royal-recognition','无故强荐'],
    affectedClasses:{ '士林':+5, '民心':+3, '国库':-2 },
    resistance:{ '清议':10, '礼部':15 },         // 罕见·resistance 极低
    unintendedRisk:'precocious_decline',        // 神童早凋
  }
};

// ── 诏令生命周期阶段 ──
var EDICT_STAGES = {
  drafting:         { label:'草拟', desc:'中书舍人/翰林起草' },
  review:           { label:'审议', desc:'门下省封驳审核' },
  promulgation:     { label:'颁布', desc:'正式下令' },
  transmission:     { label:'传达', desc:'驿道传送，有时滞' },
  interpretation:   { label:'解读', desc:'地方官理解（可能曲解）' },
  execution:        { label:'执行', desc:'实际操作，消耗资源' },
  feedback:         { label:'反馈', desc:'地方上报效果/阻力' },
  adjustment:       { label:'调整', desc:'遇阻力后微调' },
  sedimentation:    { label:'沉淀', desc:'成例或废止' }
};

// ── 改革五阶段（与 stage 平行的另一维度） ──
// 同样以真实天数表示；参照王安石变法(熙宁2年至元丰8年约15年)与张居正改革(万历6年至10年约4年)平均值
var REFORM_PHASES = {
  pilot:    { label:'试点', desc:'选一二地先试行', days:365 },         // 约 1 年
  expand:   { label:'局部推广', desc:'扩至 3-5 省', days:730 },        // 约 2 年
  national: { label:'全国推广', desc:'全面铺开', days:1095 },          // 约 3 年
  backlash: { label:'反扑', desc:'既得利益集团反击', days:730 },       // 约 2 年
  outcome:  { label:'定局', desc:'延续/废止/折中', days:365 }          // 约 1 年
};

// ── 时间单位转换辅助 ──

/**
 * 获取当前剧本的每回合天数
 */
// TM_RETENTION_GUARD: edict-days-per-turn-compatible-redefinition.
// This later definition intentionally mirrors tm-utils.js for the edict module.
// Treat it as duplicated compatibility, not dead code, until the helper is centralized.
function _getDaysPerTurn() {
  if (typeof TM !== 'undefined' && TM.SimTime && typeof GM !== 'undefined') { var locked = TM.SimTime.lockedDays(GM); if (locked != null) return locked; }
  if (typeof P === 'undefined' || !P.time) return 30;
  var dpt = Number(P.time.daysPerTurn);
  if (dpt > 0) return dpt;
  // 兼容旧格式 perTurn
  var perTurn = P.time.perTurn || '1m';
  if (perTurn === 'custom' && Number(P.time.customDays) > 0) return Number(P.time.customDays);
  var map = { '1d':1, '1w':7, '1m':30, '1s':90, '1y':365 };
  if (map[perTurn]) return map[perTurn];
  var n = parseInt(perTurn, 10);
  return n > 0 ? n : 30;
}

/**
 * 将真实天数换算为回合数（至少 1 回合；超过本次回合跨度的事件即 1 回合完成）
 */
function daysToTurns(days) {
  var daysPerTurn = _getDaysPerTurn();
  if (days <= daysPerTurn) return 1; // 一回合内即可完成
  return Math.max(1, Math.ceil(days / daysPerTurn));
}

/**
 * 返回某种诏令类型换算到当前剧本下的回合数
 */
function getEdictLifecycleTurns(edictType) {
  var t = EDICT_TYPES[edictType];
  if (!t) return 1;
  return daysToTurns(t.lifecycleDays || 30);
}

/**
 * 返回改革某阶段在当前剧本下的回合数
 */
function getReformPhaseTurns(phase) {
  var p = REFORM_PHASES[phase];
  if (!p) return 1;
  return daysToTurns(p.days || 365);
}

/**
 * 生成"几回合推演完"的人类可读描述（自适应回合时长）
 * - 若 daysPerTurn 很大（如 1 年/回合），即使改革也可能 1-2 回合内完成
 * - 若 daysPerTurn 很小（如 1 天/回合），改革可能上百回合
 */
function formatLifecycleForScript(edictType) {
  var t = EDICT_TYPES[edictType];
  if (!t) return '';
  var days = t.lifecycleDays || 30;
  var daysPerTurn = _getDaysPerTurn();
  var turns = daysToTurns(days);
  // 真实时间描述
  var realTime = days < 14 ? days + '日内' : days < 90 ? Math.round(days/30) + '月左右' : days < 730 ? Math.round(days/30) + '月' : Math.round(days/365) + '年';
  // 回合描述
  if (turns === 1 && daysPerTurn >= days) return '1 回合内完成（此剧本 1 回合 ≈ ' + daysPerTurn + '天，可一次推演完成）';
  return '约 ' + turns + ' 回合（真实时间约 ' + realTime + '，此剧本 1 回合 ≈ ' + daysPerTurn + '天）';
}

// ── 阻力来源与应对 ──
var RESISTANCE_SOURCES = {
  '士绅':    { defaultStr:60, counter:'科举怀柔/分化利益' },
  '豪强':    { defaultStr:70, counter:'严法压制/建立地方监察' },
  '官僚':    { defaultStr:40, counter:'加官/调动/清洗' },
  '胥吏':    { defaultStr:65, counter:'严刑/精简编制' },
  '宗室':    { defaultStr:80, counter:'推恩令/宗正监督' },
  '外戚':    { defaultStr:70, counter:'内外隔离' },
  '宦官':    { defaultStr:50, counter:'裁阉党/司礼监改革' },
  '武将':    { defaultStr:50, counter:'杯酒释兵权/定期轮换' },
  '商贾':    { defaultStr:30, counter:'抑商/专卖' },
  '清议':    { defaultStr:20, counter:'言路疏通' },
  '农民':    { defaultStr:30, counter:'赈济/轻徭薄赋' },
  '土司':    { defaultStr:75, counter:'改土归流' },
  '藩王':    { defaultStr:90, counter:'削藩/移封' },
  '僧道':    { defaultStr:35, counter:'度牒管控' }
};

/**
 * 计算诏令执行乘数（0-1.5）
 * 综合执行者能力/忠诚/吏治/阻力/时代
 */
function calcEdictMultiplier(edictType, executor, state) {
  state = state || {};
  var t = EDICT_TYPES[edictType] || {};
  var execAbility = 50, execLoyalty = 50;
  if (executor) {
    // 按诏令类型选用不同能力维度
    if (edictType === 'tax_reduction' || edictType === 'tax_increase' || edictType === 'economic_reform') {
      execAbility = executor.management || executor.administration || 50;
    } else if (edictType === 'military_mobilize' || edictType === 'diplomacy') {
      execAbility = executor.military || executor.administration || 50;
    } else if (edictType === 'admin_reform' || edictType === 'personnel') {
      execAbility = executor.administration || 50;
    } else if (edictType === 'education_culture') {
      execAbility = executor.intelligence || 50;
    } else {
      execAbility = executor.administration || 50;
    }
    execLoyalty = executor.loyalty || 50;
  }
  var resistance = state.resistance || 30; // 由 AI 评估
  var eraBonus = state.eraBonus || 0; // -10 to +10

  var multiplier = (
    (execAbility / 100) * 0.35 +
    (execLoyalty / 100) * 0.25 +
    (eraBonus / 100) * 0.05 -
    (resistance / 100) * 0.25 +
    0.55 // base
  );
  return Math.max(0.1, Math.min(1.5, multiplier));
}

/**
 * 根据诏令预估阻力（0-100）
 */
function estimateResistance(edictType, state) {
  state = state || {};
  var t = EDICT_TYPES[edictType] || {};
  if (!t.resistance) return 30;
  var total = 0, count = 0;
  Object.keys(t.resistance).forEach(function(cls) {
    var base = t.resistance[cls] || 30;
    // 如果该阶层当前满意度低，阻力加倍
    var clsSat = (state.classSatisfaction && state.classSatisfaction[cls]) || 50;
    var mult = clsSat < 30 ? 1.5 : clsSat > 70 ? 0.7 : 1.0;
    total += base * mult;
    count++;
  });
  return count > 0 ? Math.round(total / count) : 30;
}

// 导出
if (typeof window !== 'undefined') {
  window.EDICT_TYPES = EDICT_TYPES;
  window.EDICT_STAGES = EDICT_STAGES;
  window.REFORM_PHASES = REFORM_PHASES;
  window.RESISTANCE_SOURCES = RESISTANCE_SOURCES;
  window.calcEdictMultiplier = calcEdictMultiplier;
  window.estimateResistance = estimateResistance;
  window.daysToTurns = daysToTurns;
  window.getEdictLifecycleTurns = getEdictLifecycleTurns;
  window.getReformPhaseTurns = getReformPhaseTurns;
  window.formatLifecycleForScript = formatLifecycleForScript;
}
