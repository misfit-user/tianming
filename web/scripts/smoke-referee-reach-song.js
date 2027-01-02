'use strict';
// 绍宋单独一个进程，断言和 smoke-referee-reach.js 是同一份，不改时限。
process.argv[2] = '绍宋';
require('./smoke-referee-reach');
