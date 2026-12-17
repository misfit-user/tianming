'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const web=process.argv[2]||path.resolve(__dirname,'..');
const source=process.argv[3]||web;
const env={}; env.window=env; vm.createContext(env);
for(const file of ['scroll-locale.js','scroll-fields.js'])
  vm.runInContext(fs.readFileSync(path.join(web,'preview',file),'utf8'),env);
const Fields=env.TM.ScrollFields;
const s={events:[
  {name:'营门外的冬衣',type:'conditional',category:'地方事由',extension:{po:'守候',checks:[1,null]}},
  {name:'旧分类',type:'story',category:'unresolved_legacy',pluginFlag:false},
  {name:'未填标签',type:'chain'}
]};
const spec=Fields.groups(s,7,'events.0',0)[0];
assert.deepEqual(Array.from(spec[1].slice(1,3),r=>Array.from(r.slice(0,2))),[
  ['events.0.type','载入类型'], ['events.0.category','题材标签']
]);
assert.match(spec[2],/分别保存，不必填成同一个值/);
assert.equal(env.TM.ScrollLocale.value('events.0.type','conditional'),'条件');
assert(Fields.suggestions(s,'events.0.category').includes('地方事由'));
const edited=JSON.parse(JSON.stringify(s));
edited.events[0].type=Fields.checkedValue(edited.events[0].type,'historical','s','events.0.type');
assert.deepEqual(edited, {events:[{...s.events[0],type:'historical'},...s.events.slice(1)]});
edited.events[0].category=Fields.checkedValue(edited.events[0].category,'外蕃','s','events.0.category');
assert.deepEqual(JSON.parse(JSON.stringify(edited)),{events:[{...s.events[0],type:'historical',category:'外蕃'},...s.events.slice(1)]});
for(const [id,count,distinct] of [['tianqi7-1627',62,0],['shaosong-jianyan-1127',59,11],['tang840-840',12,12]]){
  const file=path.join(source,'scenarios',id+'.js');if(!fs.existsSync(file))continue;
  const world={};vm.runInNewContext(fs.readFileSync(file,'utf8'),world);
  const e=Object.values(world.TMOfficialScenarioBuiltins)[0].events;
  assert.equal(e.length,count);assert.equal(e.filter(x=>x.category!==x.type).length,distinct);
  console.log(id,count,distinct);
}
console.log('PASS: 独立展示、编辑和 JSON 往返保留未知分类及扩展；未运行浏览器');
