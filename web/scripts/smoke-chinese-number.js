#!/usr/bin/env node
'use strict';
// 中文、阿拉伯混写的数目怎么读（tm-number-parser.js）
const assert = require('node:assert/strict');
globalThis.window = globalThis;
require('../tm-number-parser.js');
const { parseNumber } = globalThis.TMNumberParser;
for (const [text, want] of [['五万', 50000], ['十万', 100000], ['十二万三千', 123000], ['一亿零五万', 100050000], ['两万', 20000], ['3.5万', 35000], ['壹拾万', 100000], ['三千五百', 3500]]) {
  const got = parseNumber(text);
  assert.equal(got.ok && got.value, want, text);
}
assert.equal(parseNumber('五贯').ok, false);
console.log('smoke-chinese-number: PASS');
