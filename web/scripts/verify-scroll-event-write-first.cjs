'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const script=fs.readFileSync(path.join(web,'preview','scroll-workshop.js'),'utf8');
const start=script.indexOf('  function eventSummary('), end=script.indexOf('  function refreshEventMeta(',start);
assert(start>=0&&end>start);
const factory=new Function('stub',`
  const {base,scalar,locale,viewTable,btn,E,fieldHTML}=stub;
  let t=0;const entry=()=>stub.record;
  ${script.slice(start,end)}
  return {eventSummary, eventFields:(items,note,tab=0)=>{t=tab;return eventFields(items,note)}};
`);
const stub={base:()=>'events.0',scalar:x=>typeof x==='string'?x:'', locale:{enumLabel:()=>'',machineKey:()=>false},
  viewTable:null,btn:()=>'',E:s=>String(s).replaceAll('<','&lt;'),
  fieldHTML:(row,_size,i)=>'<div data-index="'+i+'">'+row[0]+'</div>'};
const {eventSummary,eventFields}=factory(stub);
const rows=(...keys)=>keys.map(k=>['events.0.'+k,k]);
stub.record={name:'营门外的冬衣',desc:'正文',type:'conditional',category:'地方事由',triggerTurn:4,trigger:'入冬 < 5 日',effect:'送衣',extension:{a:true}};
const old=JSON.stringify(stub.record);
assert.equal(eventSummary(stub.record).cue,'第 4 回合 · 条件原文：入冬 < 5 日');
assert.equal(eventSummary({triggerTurn:0}).cue,'第 0 回合');
assert.equal(eventSummary({trigger:{custom:1}}).cue,'未登记回合或条件');
const first=eventFields(rows('name','type','category','importance','desc'),'两者分别保存');
assert(first.indexOf('events.0.name')<first.indexOf('<details'));
assert(first.indexOf('events.0.desc')<first.indexOf('<details'));
assert(first.indexOf('events.0.type')>first.indexOf('<details'));
assert(first.indexOf('events.0.category')>first.indexOf('<details'));
assert(first.includes('两者分别保存'));
assert(first.includes('入冬 &lt; 5 日'));
const schedule=eventFields(rows('triggerTurn','trigger','effect','aiHint','isOpeningEvent','triggered'),'',1);
for(const key of ['triggerTurn','trigger','effect','aiHint']) assert(schedule.indexOf('events.0.'+key)<schedule.indexOf('<details'));
for(const key of ['isOpeningEvent','triggered']) assert(schedule.indexOf('events.0.'+key)>schedule.indexOf('<details'));
const relations=eventFields(rows('linkedChars','linkedFactions','affectedRegion','nextEventId'),'',2);
assert(relations.indexOf('events.0.linkedChars')<relations.indexOf('<details'));
assert(relations.indexOf('events.0.nextEventId')>relations.indexOf('<details'));
assert.equal(JSON.stringify(stub.record),old);
console.log('PASS: 工作台事件模板首屏、回合与原文并显、原调度和关联路径未移除、模板不改动案卷。');
