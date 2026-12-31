// tm-number-parser.js — shared, deterministic Chinese quantity parsing.
(function (root) {
  'use strict';

  var DIGITS = {
    '零': 0, '〇': 0,
    '一': 1, '二': 2, '两': 2, '三': 3, '四': 4,
    '五': 5, '六': 6, '七': 7, '八': 8, '九': 9,
    '壹': 1, '贰': 2, '叁': 3, '肆': 4, '伍': 5,
    '陆': 6, '柒': 7, '捌': 8, '玖': 9
  };
  var SMALL_UNITS = {
    '十': 10, '拾': 10,
    '百': 100, '佰': 100,
    '千': 1000, '仟': 1000
  };
  var LARGE_UNITS = {
    '万': 10000, '萬': 10000,
    '亿': 100000000, '億': 100000000
  };
  var NUMBER_CHARS = '0-9零〇一二两三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾佰仟萬億';

  function _failure(reason, details) {
    var out = { ok: false, reason: reason };
    if (details) out.details = details;
    return out;
  }

  function _finiteLimit(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function parseNumber(expression, options) {
    options = options || {};
    var max = _finiteLimit(options.max, 1000000000000);
    var raw = String(expression == null ? '' : expression).replace(/[\s,，]/g, '');
    if (!raw) return _failure('empty');

    var arabic = raw.match(/^(\d+(?:\.\d+)?)([十百千万亿萬億]?)$/);
    if (arabic) {
      var numeric = Number(arabic[1]);
      var unit = arabic[2];
      var multiplier = unit === '十' ? 10
        : unit === '百' ? 100
        : unit === '千' ? 1000
        : (unit === '万' || unit === '萬') ? 10000
        : (unit === '亿' || unit === '億') ? 100000000
        : 1;
      var arabicValue = numeric * multiplier;
      if (!Number.isFinite(arabicValue) || arabicValue < 0 || arabicValue > max || !Number.isSafeInteger(Math.round(arabicValue))) {
        return _failure('out-of-range');
      }
      return { ok: true, value: Math.round(arabicValue), normalized: raw };
    }

    if (!(new RegExp('^[' + NUMBER_CHARS.replace('0-9', '') + ']+$')).test(raw)) {
      return _failure('invalid-character');
    }

    var total = 0;
    var section = 0;
    var number = null;
    var previousWasDigit = false;
    var lastSmallUnit = Infinity;
    var lastLargeUnit = Infinity;
    for (var i = 0; i < raw.length; i++) {
      var ch = raw.charAt(i);
      if (Object.prototype.hasOwnProperty.call(DIGITS, ch)) {
        number = previousWasDigit ? ((number || 0) * 10 + DIGITS[ch]) : DIGITS[ch];
        previousWasDigit = true;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(SMALL_UNITS, ch)) {
        var small = SMALL_UNITS[ch];
        if (small >= lastSmallUnit) return _failure('ambiguous-unit-order');
        section += (number == null || number === 0 ? 1 : number) * small;
        number = null;
        previousWasDigit = false;
        lastSmallUnit = small;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(LARGE_UNITS, ch)) {
        var large = LARGE_UNITS[ch];
        if (large >= lastLargeUnit) return _failure('ambiguous-unit-order');
        section += number == null ? 0 : number;
        if (section === 0) section = 1;
        total += section * large;
        section = 0;
        number = null;
        previousWasDigit = false;
        lastSmallUnit = Infinity;
        lastLargeUnit = large;
        continue;
      }
      return _failure('invalid-character');
    }

    var value = total + section + (number == null ? 0 : number);
    if (!Number.isFinite(value) || value < 0 || value > max || !Number.isSafeInteger(value)) {
      return _failure('out-of-range');
    }
    return { ok: true, value: value, normalized: raw };
  }

  root.TMNumberParser = { parseNumber: parseNumber };
})(typeof window !== 'undefined' ? window : globalThis);
