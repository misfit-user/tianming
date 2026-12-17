'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const w=fs.readFileSync(path.join(web,'preview','scroll-workshop.js'),'utf8');
const chunk=(a,b)=>{const i=w.indexOf(a),j=w.indexOf(b,i);assert(i>=0&&j>i);return w.slice(i,j)};
const code=chunk('  function focusSectionTab(','  function measureTabs(')+chunk("      case 'goTab':","      case 'clear':");
const make=new Function('d',`
 const {$,editPoint,close,shut,layoutMode,renderWork,renderList,renderAI,group,recordDeskPlace}=d;
 let folio=true,m=8,folioHome=true,t=0,bookEditor=null;
 ${code.slice(0,code.indexOf("      case 'goTab'"))}
 function choose(cmd,i){switch(cmd){
 ${code.slice(code.indexOf("      case 'goTab'"))}
 }return t;}
 return {choose,focusSectionTab};
`);
const sequence=[], raw={};const tab=(name,visible=true,opts={})=>({disabled:opts.disabled,
  closest:()=>opts.inert?{}:null,getClientRects:()=>visible?[{}]:[],focus:()=>sequence.push('focus:'+name),
  scrollIntoView:x=>{assert.equal(x.inline,'nearest');sequence.push('scroll:'+name);}});
const work=tab('work');
const env={$:q=>raw[q],editPoint:()=>work,close:()=>sequence.push('close'),shut:()=>{},
  layoutMode:()=>{},renderWork:()=>sequence.push('render'),renderList:()=>{},renderAI:()=>{},group:()=>[0,0,0,'records'],
  recordDeskPlace:()=>sequence.push('bookmark')};
const {choose,focusSectionTab}=make(env);
raw['#work .tabs [data-act="tabIndex"]']=tab('rules trigger');
assert.equal(choose('goTab',2),2);
assert.deepEqual(sequence,['close','render','focus:rules trigger','scroll:rules trigger','bookmark']);
delete raw['#work .tabs [data-act="tabIndex"]'];
raw['#work .tabStrip [data-act="tabIndex"]']=tab('compact index');
const exact='#work .tabs [data-act="tab:1"]';
raw[exact]=tab('tab');
sequence.length=0;assert.equal(choose('tab',1),1);
assert.deepEqual(sequence,['render','focus:tab','scroll:tab','bookmark']);
raw[exact]=tab('hidden tab',false);sequence.length=0;focusSectionTab(1);
assert.deepEqual(sequence,['focus:compact index','scroll:compact index']);
raw['#work .tabStrip [data-act="tabIndex"]']=tab('disabled menu',true,{disabled:true});
raw['#work .tabs.single [data-act="showList"]']=tab('single section');
sequence.length=0;focusSectionTab(1);assert.deepEqual(sequence,['focus:single section','scroll:single section']);
delete raw['#work .tabs.single [data-act="showList"]'];
sequence.length=0;focusSectionTab(1);assert.deepEqual(sequence,['focus:work','scroll:work']);
console.log('PASS: 选择规则分栏后焦点回新版紧凑入口；普通标签仍落原标签，隐藏/禁用项不抢焦点。');
