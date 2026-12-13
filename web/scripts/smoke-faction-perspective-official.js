#!/usr/bin/env node
'use strict';
// 三个官方剧本的原始名册、人和两方关系；正式恢复、存档构建器。不得把剧本 JSON 回写到仓库。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { saveBuilder } = require('./lib-perf-round1');
const folder = path.join(__dirname, '../../scenarios');
let failed = 0;
for (const [prefix, opponent, expected] of [['天启','后金',-95], ['绍宋','大金',28], ['晚唐','海南诸峒',-15]]) {
  try {
    const file = fs.readdirSync(folder).find(x => x.startsWith(prefix) && x.endsWith('（官方）.json'));
    const s = JSON.parse(fs.readFileSync(path.join(folder,file),'utf8'));
    const {c} = saveBuilder();
    c.P = {playerInfo:s.playerInfo,conf:{},ai:{},time:s.time};
    c.GM = {turn:7,_campaignId:'old',_timelineId:'v1',running:true,sid:s.id,playerInfo:s.playerInfo,
      facs:s.factions,chars:s.characters,armies:[],vars:{},rels:{},_savedFactionRelations:s.factionRelations};
    const again = raw => {
      if (raw) { const data = JSON.parse(raw); c.GM=data.GM; c.P=data.P; }
      c._ensurePDefaults(c.P,c.GM); c._ensureGMDefaults(c.GM,c.P); c._restoreSavedFields();
      const other = c.GM.facs.find(f=>f.name===opponent);
      assert.ok(other);
      assert.equal(other.playerRelation,expected);
      assert.equal(c.factionRelationValue(opponent,s.playerInfo.factionName),expected);
      if(prefix==='绍宋') assert.equal(c.factionRelationValue('大宋','大金'),3);
      assert.ok(c.GM.facs.every(f=>!Object.prototype.propertyIsEnumerable.call(f,'playerRelation')));
      const output = c._buildSaveState({format:'idb',detach:true});
      assert.ok(!Object.hasOwn(output.GM,'factionRelations') && !Object.hasOwn(output.GM,'_savedFactionRelations'));
      assert.ok(!Object.hasOwn(output.GM,'_savedFactionRelationsMap'));
      return JSON.stringify(output);
    };
    const one=again(), two=again(one);
    if (one!==two) {
      let k=0; while(k<one.length && one[k]===two[k]) k++;
      throw new Error('重复存读首处差异 '+k+'：'+one.slice(k,k+80)+' ⇄ '+two.slice(k,k+80));
    }
    console.log('PASS '+prefix+' '+opponent+'→'+s.playerInfo.factionName+' '+expected+'；正式存读逐字相同 '+Buffer.byteLength(one)+' bytes');
  } catch(e) { failed++; console.error('FAIL '+prefix+' '+e.message.slice(0,300)); }
}
if (failed) process.exitCode=1;
