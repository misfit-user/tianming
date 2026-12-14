// @ts-check
// ============================================================
// tm-time-utils.js — 时间一等公民系统（2026-04-30 Phase 4.1）
//
// 设计来源：Horae 插件的 timeUtils.js（472 行）·适配天命语境
//
// 天命已有：_getDaysPerTurn()·turnsForDuration()·turnsForMonths()
// 缺的是：把回合 → 干支年月日 + 相对时间口语化（"上个月初十/3年前"）+ 时辰季节
//
// 核心思想（Horae）：
// > AI 把"3 天前"说成"昨天"·原因是它看不到"3 天 = 跨周/跨月/前回合"的语义
// > 解决：每个事件挂相对时间括号·sc1 prompt 注入"时间参考"行
// ============================================================

(function(global) {
  'use strict';

  // ────── 干支 ──────
  var TIANGAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var DIZHI   = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var ZODIAC  = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];
  var SEASONS = ['冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬', '冬'];
  var MONTH_CN = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];

  // 十二地支时辰映射（24 小时制·与 Horae 同款）
  var EARTHLY_BRANCH_HOURS = {
    '子': 23, '丑': 1, '寅': 3, '卯': 5, '辰': 7, '巳': 9,
    '午': 11, '未': 13, '申': 15, '酉': 17, '戌': 19, '亥': 21
  };

  function _getDaysPerTurn_() {
    if (typeof _getDaysPerTurn === 'function') return _getDaysPerTurn();
    return 30;
  }

  // 读起始日期（P.time.year 是当前运行时 canonical；startYear 兼容旧格式）。
  // 不使用 Date(year,...)：JavaScript 会把 0..99 年偷偷映射成 1900..1999。
  function _getStartDate() {
    if (typeof P !== 'undefined' && P && P.time) {
      var pt = P.time;
      var py = pt.startYear != null ? Number(pt.startYear) : Number(pt.year);
      if (isFinite(py)) return { year: py, month: _validMonth(pt.startMonth), day: _validDay(pt.startDay) };
    }
    if (typeof GM !== 'undefined' && GM && GM._startYear != null && isFinite(Number(GM._startYear))) {
      return { year: Number(GM._startYear), month: _validMonth(GM._startMonth), day: _validDay(GM._startDay) };
    }
    if (typeof findScenarioById === 'function' && typeof GM !== 'undefined' && GM && GM.sid) {
      try {
        var sc = findScenarioById(GM.sid);
        if (sc) {
          var gs = sc.gameSettings || {}, st = sc.time || {};
          var sy = gs.startYear != null ? Number(gs.startYear) : (st.year != null ? Number(st.year) : Number(sc.startYear));
          if (isFinite(sy)) return { year: sy, month: _validMonth(gs.startMonth != null ? gs.startMonth : st.startMonth), day: _validDay(gs.startDay != null ? gs.startDay : st.startDay) };
        }
      } catch(_e){}
    }
    return { year: 1, month: 1, day: 1 };
  }

  function _validMonth(value) {
    var n = Math.floor(Number(value));
    return isFinite(n) && n >= 1 && n <= 12 ? n : 1;
  }
  function _isLeapYear(year) { return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0; }
  function _daysInMonth(year, month) {
    if (month === 2) return _isLeapYear(year) ? 29 : 28;
    return [4, 6, 9, 11].indexOf(month) >= 0 ? 30 : 31;
  }
  function _validDay(value, year, month) {
    var n = Math.floor(Number(value));
    var max = (year != null && month != null) ? _daysInMonth(year, month) : 31;
    return isFinite(n) && n >= 1 && n <= max ? n : 1;
  }
  // Howard Hinnant civil calendar conversion；支持负年、0 年及 0..99 年。
  function _daysFromCivil(year, month, day) {
    year -= month <= 2 ? 1 : 0;
    var era = Math.floor(year / 400);
    var yoe = year - era * 400;
    var mp = month + (month > 2 ? -3 : 9);
    var doy = Math.floor((153 * mp + 2) / 5) + day - 1;
    return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  }
  function _civilFromDays(days) {
    var era = Math.floor(days / 146097);
    var doe = days - era * 146097;
    var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    var year = yoe + era * 400;
    var doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
    var mp = Math.floor((5 * doy + 2) / 153);
    var day = doy - Math.floor((153 * mp + 2) / 5) + 1;
    var month = mp + (mp < 10 ? 3 : -9);
    year += month <= 2 ? 1 : 0;
    return { year: year, month: month, day: day };
  }

  // ────── 1. 回合 → 绝对日期 ──────
  // 把 turn=N 转为 {year, month, day, gan, zhi, season, monthLabel}
  function turnToDate(turn) {
    if (turn == null) turn = (typeof GM !== 'undefined' && GM && GM.turn) || 1;
    var dpv = _getDaysPerTurn_();
    var start = _getStartDate();
    start.day = _validDay(start.day, start.year, start.month);
    // 回合开始那天·距离剧本起点的天数
    var daysFromStart = (typeof TM !== 'undefined' && TM.SimTime && typeof GM !== 'undefined' && GM)
      ? TM.SimTime.dayAtTurn(GM, Number(turn)) : Math.floor((Number(turn) - 1) * dpv);
    if (!isFinite(daysFromStart)) daysFromStart = 0;
    // Civil dates project the current day; daysFromStart retains exact elapsed time.
    var d = _civilFromDays(_daysFromCivil(start.year, start.month, start.day) + Math.floor(daysFromStart));
    var year = d.year;
    var month = d.month;
    var day = d.day;
    var ganIdx = ((year - 4) % 10 + 10) % 10;
    var zhiIdx = ((year - 4) % 12 + 12) % 12;
    return {
      year: year,
      month: month,
      day: day,
      gan: TIANGAN[ganIdx],
      zhi: DIZHI[zhiIdx],
      ganzhi: TIANGAN[ganIdx] + DIZHI[zhiIdx],
      zodiac: ZODIAC[zhiIdx],
      season: SEASONS[month - 1],
      monthLabel: MONTH_CN[month - 1] || String(month),
      daysFromStart: daysFromStart
    };
  }

  // ────── 2. 相对时间口语化（核心 Horae 借鉴） ──────
  // 根据"现在 - 之前"的天数差·返回口语化表达
  function formatRelativeTime(thenTurn, nowTurn) {
    if (thenTurn == null || nowTurn == null) return '';
    if (thenTurn === nowTurn) return '本回合';
    var dpv = _getDaysPerTurn_();
    var diffDays = (typeof TM !== 'undefined' && TM.SimTime && typeof GM !== 'undefined' && GM)
      ? TM.SimTime.dayAtTurn(GM, Number(nowTurn)) - TM.SimTime.dayAtTurn(GM, Number(thenTurn))
      : (nowTurn - thenTurn) * dpv;
    var future = diffDays < 0;
    diffDays = Math.abs(diffDays);

    // < 1 天
    if (diffDays < 1) return future ? '即刻' : '今日';
    // 0 < diffDays <= 7
    if (diffDays <= 1) return future ? '明日' : '昨日';
    if (diffDays <= 2) return future ? '后日' : '前日';
    if (diffDays <= 3) return future ? '三日后' : '三日前';
    if (diffDays <= 7) return future ? Math.round(diffDays) + '日后' : Math.round(diffDays) + '日前';
    // 旬是月内位置，不是持续时长；8—14 天仍按天数表达。
    if (diffDays <= 14) return future ? Math.round(diffDays) + '日后' : Math.round(diffDays) + '日前';
    // 14 < diffDays <= 60
    if (diffDays <= 60) {
      var months = Math.round(diffDays / 30);
      return future ? months + '月后' : months + '月前';
    }
    // 60 < diffDays <= 365
    if (diffDays <= 365) {
      var months2 = Math.round(diffDays / 30);
      return future ? months2 + '月后' : months2 + '月前';
    }
    // > 365
    var years = Math.floor(diffDays / 365);
    var leftMonths = Math.round((diffDays - years * 365) / 30);
    var s = years + '年';
    if (leftMonths > 0 && leftMonths < 12) s += leftMonths + '月';
    return future ? s + '后' : s + '前';
  }

  // ────── 3. 时辰转换 ──────
  function getShichen(hour24) {
    if (hour24 == null || hour24 < 0) return '';
    var h = hour24 % 24;
    // 子时 23-1
    if (h >= 23 || h < 1) return '子';
    var keys = Object.keys(EARTHLY_BRANCH_HOURS);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var s = EARTHLY_BRANCH_HOURS[k];
      var e = (s + 2) % 24;
      if (s < e) {
        if (h >= s && h < e) return k;
      } else {
        if (h >= s || h < e) return k;
      }
    }
    return '';
  }

  // ────── 4. 描述当前回合（一句话） ──────
  // 例如："皇明十一年正月辛酉·春·龙年" 或 "T15·公元 1611 春正月"
  function describeCurrentTurn(turn) {
    if (turn == null) turn = (typeof GM !== 'undefined' && GM && GM.turn) || 1;
    var d = turnToDate(turn);
    var era = '';
    if (typeof GM !== 'undefined' && GM && GM.eraName) era = GM.eraName;
    else if (typeof P !== 'undefined' && P && P.playerInfo && P.playerInfo.dynasty) era = P.playerInfo.dynasty;
    var parts = [];
    parts.push('T' + turn);
    if (era) parts.push(era);
    parts.push(d.year + '年' + d.monthLabel + '月');
    parts.push(d.ganzhi + '年');
    parts.push(d.season);
    return parts.join('·');
  }

  // 推演只读点击时冻结的累计日序。与 ui/adapter/select.date 同口径：
  // 年号自带游戏月日；无年号时按剧本历法。turnToDate 仍是旧系统的公历投影。
  function displayDate(turn, day) {
    if (typeof calcDateFromTurn !== 'function' || typeof P === 'undefined' || !P || !P.time) return null;
    var d = calcDateFromTurn(turn, { simulationDay: day });
    if (!d || typeof lunarMonthName !== 'function' || typeof lunarDayName !== 'function') return null;
    var e = d.eraInfo, lunar = !!e || d.calendar === 'lunar';
    var m = e ? e.month : lunar ? d.lunarMonth : d.solarMonth;
    var n = e ? e.day : lunar ? d.lunarDay : d.solarDay;
    if (!m || !n) return null;
    var year = e ? e.era + e.ryStr : (d.adYear < 0 ? '公元前' + Math.abs(d.adYear) : d.adYear) + '年';
    return { month: m, day: n, year: year, adYear: d.adYear, season: d.season, lunar: lunar, ganzhi: d.gzDayStr, label: year + (m === 11 ? '十一月' : lunarMonthName(m)) + (n === 31 ? '三十一' : lunarDayName(n)) };
  }

  // Examples are computed from the frozen game-day window, not from real historical almanacs.
  // Endpoints are already in the header; at most five interior examples even for years-long turns.
  function narrativeDateExamples(turn, fromDay, toDay) {
    var start = Math.floor(fromDay), span = Math.floor(toDay) - start;
    var count = Math.min(Math.max(0, span - 1), 5), examples = [];
    for (var i = 1; i <= count; i++) {
      var date = displayDate(turn, start + Math.floor(i * span / (count + 1)));
      if (date) examples.push(date.label + (date.ganzhi ? '（' + date.ganzhi + '日）' : ''));
    }
    return examples.length ? '【本期纪日参考·举例，不限于此】' + examples.join('；') + '。\n' : '';
  }

  function narrativeWindow(ctx) {
    var meta = ctx && ctx.meta;
    if (!meta || typeof GM === 'undefined' || !GM) return null;
    if (meta.narrativeWindow) return meta.narrativeWindow;
    var t = (ctx.input && ctx.input.resolutionTurn) || GM.turn || 1;
    var span = meta.clockWindow;
    if (!meta.clockDriven) {
      var clock = global.TM && global.TM.SimTime;
      var state = clock && clock.read && clock.read(GM);
      span = state && state.pending;
      // 月结本身不再流逝时间；它的 pending 不能代替自上次推演以来的窗口。
      if (!span || span.kind === 'monthly' || span.fromTurn !== t) return null;
    }
    if (!span || !Number.isFinite(span.fromDay) || !Number.isFinite(span.toDay) || span.fromDay < 0 || span.toDay < span.fromDay) return null;
    var from = displayDate(t, span.fromDay), to = displayDate(t, span.toDay);
    if (!from || !to) return null;
    var days = span.toDay - span.fromDay;
    var header = '【本回合时间·叙事时限】' + (meta.clockDriven ? '回顾已过时段，不再推进' : '本次推进')
      + '：' + from.label + '（' + (from.ganzhi ? from.ganzhi + '日，' : '') + '累计' + span.fromDay + '日）→' + to.label + '（' + (to.ganzhi ? to.ganzhi + '日，' : '') + '累计' + span.toDay + '日），历时' + days + '天。';
    var rules = (days === 0 ? '只记当下，未过日；若写卷首或场景纪日，只能用这一天。' : '期初和截止日均可入叙，游戏给定的整期起止不得改写；期初以前已经发生的旧事只作回顾。')
      + '叙述者的“今日／眼下”固定是截止日；不要把截止日再加一个回合，也不以配置步长、公历或真实史历另算。'
      + '本期新事可以推演。可为卷首、分日和场景自选本期纪日，按时序从期初到截止日写，已发生情节不得越界；已知事件日期不得改动。不写具体日期也可以。'
      + '用上面同一套游戏历；月日、干支须对应，农历初一才能称“朔”。不确定配对或游戏未提供干支时，只写月日或用相对措辞，不猜干支。'
      + '史实、旧文、往期记忆只用“据旧档／此前”等明确引述，不得认作本期已经发生。将来安排、预告或预测只用“拟／待／若”等未然表达，不许作为本期到件或既成结果。'
      + '\n';
    var range = from.label === to.label ? to.label : from.label + '至' + to.label;
    meta.narrativeWindow = { from: from, to: to, days: days, header: header, prompt: header + rules + narrativeDateExamples(t, span.fromDay, span.toDay), archiveTime: meta.clockDriven ? range : '' };
    return meta.narrativeWindow;
  }

  // 单独的正文/史官调用未必取得主推演长提示，必须带上同一截止点。
  function buildTimeReferenceBlock(ctx) {
    if (typeof GM === 'undefined' || !GM) return '';
    var w = narrativeWindow(ctx);
    var turn = GM.turn || 1;
    var now = w ? w.to : displayDate(turn);
    if (!now) return '';
    var lines = [w ? w.header : '[当前] T' + turn + ' = ' + now.label];
    // 只列实有回合。日拍中回合号不等于推演次数，改步长后也不能倒算“去年”。
    [1, 3].forEach(function(back) {
      if (turn <= back) return;
      var prev = displayDate(turn - back);
      if (prev) lines.push('[旧回合] T' + (turn - back) + ' = ' + prev.label);
    });
    return lines.join('\n') + '\n';
  }

  // ────── 6. 给事件挂相对时间标注 ──────
  // 输入 "T15: 沈炼背叛"·当前 turn 20·返回 "T15(五月前): 沈炼背叛"
  function annotateRelativeTime(text, eventTurn, nowTurn) {
    if (!text || eventTurn == null) return text || '';
    if (nowTurn == null) nowTurn = (typeof GM !== 'undefined' && GM && GM.turn) || 1;
    var rel = formatRelativeTime(eventTurn, nowTurn);
    if (!rel || rel === '本回合') return text;
    return text.replace(/T(\d+)/, 'T$1(' + rel + ')');
  }

  // ────── 暴露 ──────
  global.TimeUtils = {
    TIANGAN: TIANGAN,
    DIZHI: DIZHI,
    ZODIAC: ZODIAC,
    SEASONS: SEASONS,
    MONTH_CN: MONTH_CN,
    turnToDate: turnToDate,
    formatRelativeTime: formatRelativeTime,
    getShichen: getShichen,
    describeCurrentTurn: describeCurrentTurn,
    narrativeWindow: narrativeWindow,
    narrativePrompt: function(ctx) { var w = narrativeWindow(ctx); return w ? w.prompt : ''; },
    narrativeGranularity: function(w) {
      return '\n\n【叙事详略】' + (w.days <= 7 ? '叙事如起居注；可给场景选本期内的纪日，不写过截止日。'
        : w.days <= 60 ? '写本期局势与场景，不以自然月划界。' : '可归纳本期较长的变化，但只到实际截止日。');
    },
    buildTimeReferenceBlock: buildTimeReferenceBlock,
    annotateRelativeTime: annotateRelativeTime
  };
  global._formatRelativeTime = formatRelativeTime;
  global._buildTimeRef = buildTimeReferenceBlock;
  global._describeCurrentTurn = describeCurrentTurn;
})(typeof window !== 'undefined' ? window : this);
