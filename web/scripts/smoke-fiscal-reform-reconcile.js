#!/usr/bin/env node
/* eslint-env node */
'use strict';
// P-VWF 财政改革对账层回归测试·2026-05-29
// 锁 FiscalEngine.adjustPlayerCompliance 真升 cascade 读的 div.fiscal.compliance
//       （"必生效"·实证会动·非"分析完面板纹丝不动"）

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
let passed = 0;
function assert(cond, label) { if (!cond) throw new Error('[assert] ' + label); passed += 1; }

// ── Part B·拨开关真生效（load tm-fiscal-engine.js·验 compliance 真升 + 护栏）──
(function () {
  const sandbox = {
    console, RegExp, Array, Object, String, Number, Boolean, JSON, Math, Date,
    setTimeout: () => {}, clearTimeout: () => {},
    addEB: () => {}, toast: () => {}, _dbg: () => {}
  };
  sandbox.window = sandbox; sandbox.global = sandbox; sandbox.globalThis = sandbox;
  sandbox.TM = { errors: { capture: () => {}, captureSilent: () => {} } };
  sandbox.GM = {
    turn: 28,
    adminHierarchy: {
      '明廷': { divisions: [
        { id: 'shaanxi', name: '陕西', fiscal: { compliance: 0.80 } },
        { id: 'henan', name: '河南', fiscal: { compliance: 0.85 } }
      ] }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'tm-fiscal-engine.js'), 'utf8'), sandbox, { filename: 'tm-fiscal-engine.js' });
  const FE = sandbox.FiscalEngine;
  assert(FE && typeof FE.adjustPlayerCompliance === 'function', 'B·FiscalEngine.adjustPlayerCompliance 已导出');
  const divs = sandbox.GM.adminHierarchy['明廷'].divisions;
  const n = FE.adjustPlayerCompliance('明廷', 0.05, 0.1, 1);
  assert(n === 2, 'B①遍历到 2 个本势力 division·实得 ' + n);
  assert(Math.abs(divs[0].fiscal.compliance - 0.85) < 1e-9, 'B②陕西 compliance 0.80→0.85（真升·必生效）·实得 ' + divs[0].fiscal.compliance);
  assert(Math.abs(divs[1].fiscal.compliance - 0.90) < 1e-9, 'B③河南 compliance 0.85→0.90·实得 ' + divs[1].fiscal.compliance);
  FE.adjustPlayerCompliance('明廷', 0.5, 0.1, 1);
  assert(divs[1].fiscal.compliance === 1, 'B④护栏封顶 1·不越界·实得 ' + divs[1].fiscal.compliance);
})();

console.log('[smoke-fiscal-reform-reconcile] PASS assertions=' + passed);
