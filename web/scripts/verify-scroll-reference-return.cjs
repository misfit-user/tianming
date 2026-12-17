'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const w=fs.readFileSync(path.join(web,'preview','scroll-workshop.js'),'utf8');
const a=w.indexOf('  function restoreRelatedOrigin('), b=w.indexOf('  function showLinkAudit(',a);
assert(a>=0&&b>a);
const run=new Function('env',`
  const {val,trail,render,toast,shut,setPosition,nodeFor,moreLinks,inRegister,doc}=env;
  let query;
  ${w.slice(a,b)}
  return {restoreRelatedOrigin,returnEntry};
`);
const hits=[], trail=[], rows=[{id:3,name:'同名'},{id:'b',name:'同名'},{id:'a',name:'同名'}];
const env={val:p=>p==='characters'?rows:undefined,doc:'book',trail,render:v=>hits.push(['render',v]),
  toast:(...x)=>hits.push(x),shut:()=>{},setPosition:(...x)=>hits.push(['position',...x]),
  nodeFor:p=>({scrollIntoView:()=>hits.push(['visible',p])}),inRegister:()=>true,
  moreLinks:(...x)=>hits.push(['links',...x])};
const {restoreRelatedOrigin,returnEntry}=run(env);
const origin={doc:'book',sourcePath:'characters',id:'a',m:1,r:1,t:3,section:0,query:'同名',path:'characters.1.faction',
  references:{reverse:false,path:'characters.1.faction',query:'朝廷',chapter:'2',limit:80,top:31}};
const before=JSON.stringify(origin);
const moved=restoreRelatedOrigin(origin);
assert.equal(moved.r,2);assert.equal(moved.path,'characters.2.faction');assert.equal(moved.references.path,'characters.2.faction');
assert.equal(JSON.stringify(origin),before);
trail.push(origin);returnEntry();
assert.deepEqual(hits,[['position',1,2,3,0],['render',moved],['visible','characters.2.faction'],['links',false,moved.references]]);
assert.equal(restoreRelatedOrigin({...origin,r:2}).r,2);
assert.equal(restoreRelatedOrigin({...origin,id:'3'}),null);
assert.equal(restoreRelatedOrigin({...origin,id:3}).r,0);
assert.equal(restoreRelatedOrigin({...origin,id:null}).r,1);
const unrelated=restoreRelatedOrigin({...origin,path:'characters.10.faction',references:{reverse:true,path:'characters.1.mentor'}});
assert.equal(unrelated.path,'characters.10.faction');assert.equal(unrelated.references.path,'characters.1.mentor');
rows.push({id:'a',name:'差异'});
hits.length=0;trail.push(origin);returnEntry();
assert.equal(hits.length,2);assert.match(hits[1][0],/唯一/);
assert.equal(restoreRelatedOrigin({...origin,r:2}),null);
rows.splice(2);
assert.equal(restoreRelatedOrigin(origin),null);
hits.length=0;trail.push({...origin,doc:'prior-book'});returnEntry();assert.equal(hits.length,0);
console.log('PASS: 关联跨章恢复稳定唯一 ID、回焦、筛选；重号、失踪、不同卷不会跳错。');
