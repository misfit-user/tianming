'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=process.argv[2]||path.resolve(__dirname,'..');
const official=process.argv[3]||web;
const c={};c.window=c;vm.createContext(c);
for(const f of ['preview/scroll-locale.js','preview/scroll-fields.js','tm-office-holder-state.js','preview/scroll-links.js'])
  vm.runInContext(fs.readFileSync(path.join(web,f),'utf8'),c);
const L=c.TM.ScrollLinks;
const p={id:'p',name:'韩侍郎'}, q={id:'q',name:'同名'}, r={id:'r',name:'同名'}, dead={id:'dead',name:'旧官',alive:false};
const seats=[
  {id:'ordinary',name:'主簿',holder:p.name,holderId:p.id,establishedCount:1},
  {id:'reserved',name:'右侍郎',holder:'',vacantByRule:true,establishedCount:1,vacancyCount:1},
  {id:'unrecorded',name:'通判',occupancyStatus:'unrecorded',establishedCount:1},
  {id:'plural',name:'参议',holder:'错误旧镜像',holderId:'removed',establishedCount:4,
    actualHolders:[{characterId:'p',name:p.name},{name:q.name},{characterId:'unknown',name:'佚名'},{characterId:'dead',name:dead.name}]}
];
const s={characters:[p,q,r,dead],officeTree:[{name:'官署',positions:seats}]};
const before=JSON.stringify(s);
assert.equal(L.officeEvidence(s,seats[0]),null);
assert.match(L.officeEvidence(s,seats[1]).label,/按制不除/);
assert.match(L.officeEvidence(s,seats[2]).label,/姓名未详/);
assert.match(L.officeEvidence(s,seats[3]).label,/韩侍郎；另有 3 人待考/);
assert.deepEqual(Array.from(L.appointments(s,p),x=>x.path),['officeTree.0.positions.0.holder','officeTree.0.positions.3.name']);
assert.equal(L.appointments(s,q).length,0);assert.equal(L.appointments(s,dead).length,0);
const issues=Array.from(L.audit(s).issues);
const issue=issues.find(x=>x.path==='officeTree.0.positions.3.holder');
assert(issue?.messages.some(x=>x.includes('同名或同号')));
assert(issue?.messages.some(x=>x.includes('已殁')));
assert(issue?.messages.some(x=>x.includes('编号无对应')));
assert.equal(issues.filter(x=>x.path==='officeTree.0.positions.3.holder').length,1);
assert.equal(JSON.stringify(s),before);
const file=path.join(official,'scenarios','shaosong-jianyan-1127.js');
if(fs.existsSync(file)){
  const app={};vm.runInNewContext(fs.readFileSync(file,'utf8'),app);
  const scenario=Object.values(app.TMOfficialScenarioBuiltins)[0], special=[];
  c.TM.OfficeHolderState.walk(scenario.officeTree,(pos)=>{if(pos.vacantByRule)special.push(pos);});
  assert(special.length>=2);
  for(const pos of special)assert.equal(L.officeEvidence(scenario,pos)?.label,'按制不除',pos.name);
  console.log('绍宋实际按制留空职位:',special.map(x=>x.name).join('、'));
}
console.log('PASS: 正式只读官制解析、官署显示、人物反查、身份核对一致；普通名册与原始 JSON 不变。');
