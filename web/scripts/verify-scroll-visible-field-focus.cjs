'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const s=fs.readFileSync(path.join(web,'preview','scroll-workshop.js'),'utf8');
const a=s.indexOf('  function workFieldControl('),b=s.indexOf('  function showPanel(',a);
assert(a>=0&&b>a);
const boot=new Function('h',`
 const {$$,revealEventField,editPoint,studioBookLocate,render,close,shut,clearDesk,setPosition,dict,groups}=h;
 let t=0,folioHome=true,folioPerson='list';
 ${s.slice(a,b)}
 return {workFieldControl,locate};
`);
const wanted='events.4.type', other='events.5.type', seen=[], focused=[];let data=[];
const node=(label,opts={})=>({
 dataset:opts.dataset||{path:wanted},disabled:opts.disabled,type:opts.type,visible:opts.visible!==false,details:opts.details,
 getClientRects(){return this.visible&&(!this.details||this.details.open)?[{}]:[]},
 closest(p){return p==='.scrollChoiceRaw[hidden]'?opts.raw:opts.inert?{}:null;},
 focus(){focused.push(label)},scrollIntoView(opts){seen.push([label,opts.inline])}
});
const standby=node('work',{dataset:{}});
const api=boot({$$:()=>data,editPoint:()=>standby,
 revealEventField:n=>{seen.push(n);if(n.details)n.details.open=true;return n},
 studioBookLocate:()=>{},render:()=>{},close:()=>{},shut:()=>{},clearDesk:()=>{},setPosition:()=>{},dict:Array(9).fill([]),groups:()=>[]});
const hidden=node('hidden',{visible:false}), disabled=node('disabled',{disabled:true}), inert=node('inert',{inert:true});
const unwanted=node('other',{dataset:{path:other},details:{open:false}});
const raw=node('native',{details:{open:false}});
const reference=node('picker',{dataset:{refPath:wanted}});
data=[unwanted,hidden,disabled,inert,reference,raw];
assert.equal(api.locate({m:7,r:4,t:0,path:wanted}),raw);assert.equal(focused.at(-1),'native');
assert(!unwanted.details.open);assert(raw.details.open);
const visual=node('localized',{dataset:{choiceFor:wanted}});
data=[hidden,node('literal',{visible:false,raw:{previousElementSibling:visual}}),reference];
assert.equal(api.locate({m:7,r:4,t:0,path:wanted}),visual);
data=[hidden,disabled,reference];
assert.equal(api.workFieldControl(wanted),reference);
data=[hidden,disabled,inert,unwanted];
assert.equal(api.locate({m:7,r:4,t:0,path:wanted}),null);
assert.equal(focused.at(-1),'work');
assert.equal(api.workFieldControl(''),null);
assert.equal(seen.filter(Array.isArray).at(-1)[1],'nearest');
console.log('PASS: 跨章命中、卷内命中与修复复用精确且可见的控件，不抢焦点到隐藏、无关或禁用字段。');
