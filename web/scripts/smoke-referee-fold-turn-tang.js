#!/usr/bin/env node
// scripts/smoke-referee-fold-turn-tang.js — 并掉窄工具以后真过一回合（晚唐）：见 smoke-referee-fold-turn.js
'use strict';
require('./smoke-referee-fold-turn').main('晚唐').catch((e) => { console.error('FAIL ' + (e && e.stack || e)); process.exit(1); });
