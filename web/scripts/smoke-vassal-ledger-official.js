'use strict';
// 正式剧本只读。先跑原开局宗藩入口，再造一张有旧反向名单和过期临时率的旧档，经真读档、真存档两轮。
const fs=require('fs'), path=require('path'), vm=require('vm'), assert=require('node:assert/strict');
const {saveBuilder}=require('./lib-perf-round1');
const folder=path.join(__dirname,'../../scenarios');
const start=fs.readFileSync(path.join(__dirname,'../tm-patches-start.js'),'utf8');
const init=start.split('// 应用编辑器预设的封臣关系')[1].split('// 应用编辑器预设的角色头衔')[0];
let failed=0,passed=0;
for(const prefix of ['天启','绍宋','晚唐','可匹配零贡模板']){
  try {
    const file=fs.readdirSync(folder).find(n=>n.startsWith(prefix==='可匹配零贡模板'?'天启':prefix)&&n.endsWith('（官方）.json'));
    const s=JSON.parse(fs.readFileSync(path.join(folder,file),'utf8'));
    const {c}=saveBuilder();
    c.P={playerInfo:s.playerInfo,vassalSystem:s.vassalSystem,conf:{},ai:{},time:s.time};
    c.GM={turn:6,_campaignId:'old',_timelineId:'r',sid:s.id,running:true,playerInfo:s.playerInfo,
      facs:s.factions,chars:s.characters,armies:[],vars:{},rels:{},_savedFactionRelations:s.factionRelations};
    const find=n=>c.GM.facs.find(f=>f.name===n);
    if(prefix==='可匹配零贡模板'){
      const row=s.vassalSystem.vassalRelations.find(r=>r.vassal==='福王朱常洵');
      c.P.vassalSystem.vassalRelations=[{...row,vassal:'朝鲜'}];
      vm.runInContext(init,c);
      assert.equal(find('朝鲜').tributeRate,0);
      console.log('PASS 零贡副本 0%');passed++;continue;
    }
    vm.runInContext(init,c);
    if(prefix==='天启'){
      assert.equal(find('福王朱常洵'),undefined);assert.equal(find('瑞王朱常浩'),undefined);
      assert.equal(find('朝鲜').liege,'后金');assert.equal(find('朝鲜').tributeRate,.15);
      assert.equal(find('明朝廷').vassals.includes('朝鲜'),false);
      assert.equal(find('后金').vassals.filter(n=>n==='朝鲜').length,1);
    }else {
      assert.ok(c.GM.facs.every(f=>!f.liege),'历史关系标注或人名不应自动生成宗藩');
    }
    c.GM=JSON.parse(JSON.stringify(c.GM));
    const a=c.GM.facs[0],b=c.GM.facs[1],d=c.GM.facs[2];
    a.vassals=[b.name,b.name];d.vassals=[b.name];b._effectiveTributeRate=.30;
    if(!b.liege){b.liege=d.name;b.tributeRate=0;}
    const expected=b.liege;
    const cycle=raw=>{
      if(raw){const val=JSON.parse(raw);c.GM=val.GM;c.P=val.P;}
      c._ensurePDefaults(c.P,c.GM);c._ensureGMDefaults(c.GM,c.P);c._restoreSavedFields();
      assert.equal(find(b.name).liege,expected);
      assert.equal(find(b.name).tributeRate,0);
      assert.deepEqual(c.GM.facs.filter(f=>f.vassals.includes(b.name)).map(f=>f.name),[expected]);
      const out=c._buildSaveState({format:'idb',detach:true});
      assert.doesNotMatch(JSON.stringify(out.GM.facs),/"vassals"|"_effectiveTributeRate"/);
      return JSON.stringify(out);
    };
    const one=cycle(),two=cycle(one);
    if(one!==two){let k=0;while(k<one.length&&one[k]===two[k])k++;throw Error('复存首差 '+k+'：'+one.slice(k,k+70)+' / '+two.slice(k,k+70));}
    console.log('PASS '+prefix+' 旧档双存逐字节相同 '+Buffer.byteLength(one)+' bytes');passed++;
  } catch(e){console.error('FAIL '+prefix+' '+e.message.slice(0,205));failed++;}
}
console.log('smoke-vassal-ledger-official.js: '+passed+' passed, '+failed+' failed');
if(failed)process.exitCode=1;
