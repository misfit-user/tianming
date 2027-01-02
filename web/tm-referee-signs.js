// tm-referee-signs.js — 苗头：程序算得出的条件，摆给裁判看（推演两分，规划稿 0.7）
//
// 从前程序自己拿主意的那些步骤（哪家来犯、哪里闹事、藩属反不反、国势盛衰……）：裁判开着时只算账、不动手。
// 算出来的条件在这里写成一行一行的话，开卷时给个大概，调那一面的卷时给全。起不起、多大、落在哪，由裁判判、由裁判落账；他不落，就没发生。
// 每一样的门槛、算法都留在它自己那个文件里（各自的 signs(g)），这里只管收齐、排好，不另算一遍。
// 各方一样对待：有账的都给，不只给玩家这一方。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var TOP = 2, MAX = 16; // 开卷给前几条、调卷给多少条〔初值〕
  // 上一回推演在哪一期：一年一度、几年一度的例行事，钟走着的时候到了期、裁判还没见过的，照这个认
  function since(g) { var h = Array.isArray(g.shijiHistory) ? g.shijiHistory[g.shijiHistory.length - 1] : null; return h && Number(h.turn) || 0; }
  // 引擎自己的 signs(g, 上一回推演在哪一期)；给几个名字就接成一串，有的挂在全局上，有的挂在 TM 下
  function of() {
    var names = [].slice.call(arguments);
    return function(g) { return [].concat.apply([], names.map(function(n) { var E = global[n] || TM[n]; return E && E.signs ? E.signs(g, since(g)) : []; })); };
  }
  function call(name) { return function(g) { return typeof global[name] === 'function' ? global[name](g, since(g)) : []; }; }
  // [哪一面, 叫什么, 从哪里取]；取回来的每条是一句话，要紧的在前
  var SOURCES = [
    ['facet-military', '边境', function(g) { return TM.BorderInvasion && TM.BorderInvasion.signs && TM.BorderInvasion.signs(g); }],
    ['facet-military', '海路', function(g) { return global.CoastalRaid && global.CoastalRaid.signs && global.CoastalRaid.signs(g); }],
    ['facet-military', '围城', function(g) { return TM.ArmyMarch && TM.ArmyMarch.siegeSigns && TM.ArmyMarch.siegeSigns(g); }],
    ['facet-military', '军心', of('PhaseF3')],
    ['facet-fiscal', '贪墨、欠解', of('CorruptionEngine', 'PhaseF2', 'NeitangEngine', 'PhaseA', 'CentralLocalEngine')],
    ['facet-local', '缺粮、逃亡', of('Renli')],
    ['facet-local', '天时、地力、疫、役', of('GuokuEngine', 'PhaseB', 'HujiDeepFill')],
    ['facet-court', '京师', function(g) { return TM.CapitalFall && TM.CapitalFall.signs && TM.CapitalFall.signs(g); }],
    ['facet-local', '快闹起来的地方', function(g) { return TM.RevoltCases && TM.RevoltCases.signs && TM.RevoltCases.signs(g); }],
    ['facet-local', '在闹的', function(g) { return TM.RevoltBand && TM.RevoltBand.signs && TM.RevoltBand.signs(g); }],
    ['facet-diplomacy', '藩属', function(g) { return TM.Vassals && TM.Vassals.signs && TM.Vassals.signs(g, global.P); }],
    ['facet-court', '君上', of('CaptiveCourt')],
    ['facet-court', '国势', call('eraStateSigns')],
    ['facet-court', '考课', call('annualReviewSigns')],
    ['facet-court', '升降', function(g) { return global.TMPromotion && global.TMPromotion.signs && global.TMPromotion.signs(g); }],
    ['facet-court', '年高求去', call('officeAgeSigns')],
    ['facet-court', '科举', call('kejuSigns')],
    ['facet-court', '待铨', call('kejuWaitingSigns')],
    ['facet-court', '异心', of('SchemeSystem', 'ConspiracyEngine')],
    ['facet-court', '牵动的人', call('fateSigns')],
    ['facet-court', '在押的', of('WenduiPrison')],
    ['facet-court', '宫中', of('HaremSettlement')],
    ['facet-court', '党与人群', call('partySigns')],
    ['facet-court', '心里压得重的', of('StressTraitSystem')],
    ['facet-court', '矛盾', of('ContradictionSystem')],
    ['facet-court', '由头', of('EdictComplete')],
    ['facet-court', '君权', of('AuthorityComplete')],
    ['facet-court', '许过的', of('PhaseF4')]
  ];

  /** 这会儿是不是裁判说了算：各步骤动手以前问这一句 */
  function on() {
    var H = Referee.Harness;
    try { return !!(H && H.isEnabled && H.isEnabled()); } catch (_e) { return false; }
  }
  function read(g, s) {
    try { return (s[2](g) || []).filter(Boolean); }
    catch (e) { try { if (TM.errors && TM.errors.capture) TM.errors.capture(e, '裁判·苗头·' + s[1]); } catch (_e) { /* 记不下错，只少这一样材料 */ } return []; }
  }
  function cut(rows, n) { return rows.slice(0, n).map(function(r) { return '· ' + r; }).concat(rows.length > n ? '（另有 ' + (rows.length - n) + ' 条）' : []); }

  /** 调某一面的卷：这一面的苗头，给全 @returns {Array<[string, string[]]>} */
  function facet(g, id) {
    return SOURCES.filter(function(s) { return s[0] === id; }).map(function(s) { return ['苗头·' + s[1], cut(read(g, s), MAX)]; });
  }
  /** 开卷：各样只给最要紧的几条 */
  function brief(g) {
    return [].concat.apply([], SOURCES.map(function(s) {
      var rows = read(g, s);
      return rows.slice(0, TOP).map(function(r) { return '· ' + s[1] + '：' + r; }).concat(rows.length > TOP ? '（' + s[1] + '还有 ' + (rows.length - TOP) + ' 条，调那一面的卷看）' : []);
    }));
  }

  Referee.Signs = { on: on, facet: facet, brief: brief, TITLE: '露了苗头、还没成事的（程序只算条件，不动手：起不起、多大、落在哪，由你判、由你落账；你不落，就没发生）' };
})(typeof window !== 'undefined' ? window : globalThis);
