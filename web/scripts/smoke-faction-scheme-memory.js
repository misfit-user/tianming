#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const {politicalFixture} = require('./lib-political-action-fixture');

const c = politicalFixture();
c.P.schemeConfig = {enabled:true};
const cues = [];
c.NpcMemorySystem = {addMemory(...words){cues.push(words);}};
c.GM._feudalSchemes = [{status:'exposed', schemer:c.a.name, target:c.b.name, typeName:'反间'}];
c.SchemeSystem.advanceAll();

assert.deepEqual(cues, [
  [c.a.name, '对' + c.b.name + '的反间阴谋败露，身败名裂', 9, 'scheme'],
  [c.b.name, '识破了' + c.a.name + '的反间阴谋', 7, 'scheme']
]);
assert.equal(c.GM._turnSchemeResults[0].status, 'exposed');
assert.equal(c.GM._feudalSchemes.length, 0);
assert.equal(c.fa._factionRelations, undefined);
assert.equal(c.fb._factionRelations, undefined);
console.log('PASS 阴谋败露照记双方记忆，不另写私有关系表');
