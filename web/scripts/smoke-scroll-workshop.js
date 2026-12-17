#!/usr/bin/env node
// 从实际文件一直跑到下载 JSON。宿主、字段表、国师路径、导出器与 CAS 为真代码。
// Node 仅替代 DOM 下载动作、IDB 存储设备及外部模型；无网络，无玩家数据。
// node --max-old-space-size=2600 web/scripts/smoke-scroll-workshop.js [--full] [--out 路径]
// 内置大卷分进程依次运行 export、import、save，三步必须共用同一个空测试目录：
// SCROLL_ONLY=shaosong node --max-old-space-size=1900 web/scripts/smoke-scroll-workshop.js --builtin --stage export --out 路径
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict'),{resolveObjectURL}=require('node:buffer');
const web=path.resolve(__dirname,'..'),repo=path.dirname(web);
const full=process.argv.includes('--full');
const output=process.argv.includes('--out')?path.resolve(process.argv[process.argv.indexOf('--out')+1]):null;
if(output)fs.mkdirSync(output,{recursive:true});
let count=0,download,disk=new Map(),storage=new Map(),mockWriteFailure;
const stats=[];
// 大卷回归用临时文件模拟 IDB 背板，不把全库所有旧版都留在 JS 堆里。
const large=process.argv.includes('--builtin'),v8=require('node:v8');
const tmp=large&&fs.mkdtempDisposableSync?fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'scroll-idb-')):null;
let serial=0;
function isolate(v){
  if(!tmp)return structuredClone(v);
  const file=path.join(tmp.path,String(serial++));
  fs.writeFileSync(file,v8.serialize(v));
  return file;
}
function restore(v){
  return v===undefined?undefined:tmp?v8.deserialize(fs.readFileSync(v)):structuredClone(v);
}
function phase(label){
  if(large)console.log('→',label,Math.round(process.memoryUsage().rss/1048576)+' MiB');
}
function ok(condition,label){assert.ok(condition,label);count++;}
function hash(data){return crypto.createHash('sha256').update(data).digest('hex');}
function digest(obj){return hash(JSON.stringify(obj));}
const load=x=>require(path.join(web,x));
global.window=global;
global.fetch=()=>{throw Error('Network disabled in workshop gate');};
global.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>{if(v.length>2000000)throw new DOMException('quota','QuotaExceededError');storage.set(k,v);},removeItem:k=>storage.delete(k)};
global.document={readyState:'loading',addEventListener(){},getElementById(){return null;},querySelector(){return null;},
  body:{appendChild(e){e.parentNode=this;},removeChild(e){e.parentNode=null;}},
  createElement(tag){assert.equal(tag,'a');return {click(){download={blob:resolveObjectURL(this.href),name:this.download};}};}
};
// 内存事务，读写均分离对象，不能靠共享 stub 指针蒙混过关。
function transact(){
  const pending=new Map();let closed=false,n=0;
  function finish(){
    if(closed||n)return;closed=true;
    for(const [k,v] of pending)if(v===undefined)disk.delete(k);else disk.set(k,v);
    tx.oncomplete?.();
  }
  const tx={
    objectStore(){return {
      get(k){const req={};n++;queueMicrotask(()=>{
        if(closed)return;
        req.result=restore(disk.get(k));
        req.onsuccess?.({target:req});n--;finish();
      });return req;},
      getKey(k){const req={};n++;queueMicrotask(()=>{
        if(closed)return;
        req.result=disk.has(k)?k:undefined;req.onsuccess?.({target:req});n--;finish();
      });return req;},
      put(obj){
        if(obj.id===mockWriteFailure){mockWriteFailure=null;throw new DOMException('第二条写入失败','QuotaExceededError');}
        pending.set(obj.id,isolate(obj));queueMicrotask(finish);
      },
      delete(k){pending.set(k,undefined);queueMicrotask(finish);}
    };},
    abort(){closed=true;queueMicrotask(()=>tx.onabort?.());}
  };
  return tx;
}
global.indexedDB={open(){const req={result:{close(){},transaction:transact}};queueMicrotask(()=>req.onsuccess?.({target:req}));return req;}};
if(process.argv.includes('--atlas'))load('preview/scenario-editor-reset-data.js');
for(const f of ['tm-file-export.js','map-editor-to-game.js','tm-start-contracts.js','tm-start-compiler.js','tm-project-assets.js',
  'preview/scenario-editor-reset-app.js','tm-agent-kernel.js','tm-ai-request-options.js','editor-authoring-agent-provider.js',
  'editor-authoring-agent.js','preview/scroll-drafts.js','preview/scroll-locale.js','preview/scroll-fields.js','preview/scroll-document.js','preview/scroll-map.js'])load(f);
const app=global.TM_SCENARIO_EDITOR_RESET_APP,fields=TM.ScrollFields,doc=TM.ScrollDocument,adapter=doc.adapter;
const state=app.state,current=()=>adapter.getScenario(),get=p=>fields.at(current(),p);
app.setScrollView({canPatch:fields.canPatch,refresh(){},indicator(){},status(){}});
async function open(file){const go=await doc.readFile(file,adapter.captureLease());go();}
function edit(p,value){doc.commit(doc.prepare(p,value),'手工编辑');}
function model(path,text,extra={}){
  const target={path,label:'人物小传',name:'试作',lease:adapter.captureLease()};
  return doc.proposeModel(target,'简明',{caller:async(messages,tools)=>{
    ok(tools.length===1&&tools[0].name==='proposeText'&&!messages[0].text.includes('private-sentinel'),'只送指定内容及单一提案工具');
    return {toolCalls:[{name:'proposeText',input:{text}}],...extra};
  }});
}
async function exportBlob(name,save){
  download=null;const res=await doc.download(name+'.json');
  ok(res.mode==='download'&&download?.name===name+'.json','实际导出器生成下载文件');
  const bytes=Buffer.from(await download.blob.arrayBuffer());download=null;
  if(output&&save)fs.writeFileSync(path.join(output,name+'.json'),bytes);
  return bytes;
}
// 关系测试不调用模型或改写正式游戏。完整回归保留原基准路径，不把这里额外的样本计入旧/新内存对比。
async function linkGate() {
  load('tm-map-locations.js');load('preview/scroll-links.js');
  const links=TM.ScrollLinks;
  const sample={id:'link',name:'关系试卷',emperor:'旧称·甲',
    characters:[{id:'p1',name:'甲',faction:'北廷',factionId:'n',party:'阁臣',partyIds:['side1'],extra:'不可变'},
      {id:'p2',name:'乙',faction:'南庭',factionId:'s',party:'',partyIds:[]},
      {id:'p3',name:'李同',faction:'北廷',title:'侍郎'},{id:'p4',name:'李同',faction:'南庭',title:'尚书'}],
    factions:[{name:'北廷',id:'n',leader:'甲',leadership:{ruler:'甲',regent:'甲（旧）'},members:['甲','旧臣（存疑）']},
      {name:'南庭',id:'s',leader:'李同',leaderId:'p4',capitalId:'c1',capitalName:'南城'},
      {name:'他国',id:'q',leader:'未录（代理）'},{name:'孤国',id:'solo',leaderId:'p4'}],
    parties:[{name:'阁臣',id:'side1',leader:'甲',memberIds:['p1'],members:['甲'],memberNames:['甲'],memberCount:1},
      {name:'清议',id:'side2',memberIds:[],members:[],memberNames:[],memberCount:0}],
    classes:[{name:'士人',leaders:['甲','某乙（先朝）'],representativeNpcs:['甲'],supportingParties:['阁臣']}],
    families:[{name:'甲氏',members:['甲','甲父（故）'],currentHead:'甲（故）'}],
    relations:[{from:'甲',fromId:'p1',to:'乙',toId:'p2',type:'友',value:12,desc:'甲不代乙'}],
    factionRelations:[{from:'n',to:'s',type:'peace',value:60}],
    cities:[{id:'c1',name:'南城',regionId:'a',mapRegionId:'a'},{id:'c2',name:'北城',regionId:'b',mapRegionId:'b'}],
    military:{initialTroops:[{name:'内营',commander:'旧统帅',commanderId:'missing',faction:'北廷',factionId:'n',
      ownerFactionId:'n',payingFactionId:'q',commanderTitle:'保留职衔',extra:{a:3}},{name:'南营',commander:'p3'}]},
    adminHierarchy:{player:{divisions:[{name:'北路',governor:'甲',governorId:'p1',capitalChildId:'z1',
      governorOffice:'上署/主事',children:[{id:'z1',name:'甲镇',capital:true},{id:'z2',name:'乙镇',capital:false}]}]}},
    officeTree:[{name:'上署',positions:[{name:'主事',holder:'甲',holderId:'p1',establishedCount:1,vacancyCount:0,occupancyStatus:'occupied'}],
      subs:[{name:'下署',positions:[{name:'主事',holder:'甲',additionalHolders:['乙']},{name:'禁职',holder:'甲',vacantByRule:true}]}]}],
    events:{historical:[{name:'春',linkedChars:['甲','往昔','甲（异名）'],actors:['甲','往昔','甲（异名）'],
      linkedFactions:['n'],targetArmyId:'old',description:'甲乙'}]},
    map:{regions:[{id:'a',name:'甲镇',extra:'原'},{id:'b',name:'乙镇'}]},mapData:{regions:[{id:'b',name:'乙镇',extra:3}]},
    custom:{text:'甲与乙',nested:[{},null]},variables:[{name:'甲例',initial:24,min:-3,max:32}]};
  const file=o=>new File([JSON.stringify(o)],'关联原卷.json');
  const link=p=>links.create(current()).describe(p);
  const row=(l,id)=>l.table.byId.get(id)?.[0];
  const choose=(path,id)=>{const l=link(path);return doc.commitFields(links.changes(current(),l,id===null?null:row(l,id)),'选择',adapter.captureLease());};
  const add=(path,id)=>{const l=link(path);return doc.commitFields(links.changes(current(),l,links.listEntries(l).concat({row:row(l,id)})),'多选',adapter.captureLease());};
  const rename=(path,next)=>doc.commitFields(links.rename(current(),path,next).edits,'改名',adapter.captureLease());
  const denied=(fn,why)=>{const before=digest(current());assert.throws(fn,why);ok(digest(current())===before,'拒绝后整卷不变');};
  const eq=(v,w)=>{assert.deepEqual(v,w);count++;};
  await open(file(sample));
  const leader='factions.0.leader', army='military.initialTroops.0.', event='events.historical.0.', tree='adminHierarchy.player.divisions.0.';
  const idOnly='factions.3.leader';
  const old=digest(current());
  const samples={
    characters:[{id:'a',name:'甲',party:'旧派',partyIds:['f1'],traitIds:['x'],faction:'北',factionId:'n'}],
    traitDefinitions:[{id:'x',name:'甲一'}],
    parties:[{id:'f1',name:'旧派',members:['甲'],memberIds:['a'],memberNames:['甲'],memberCount:1}],
    military:{initialTroops:[{id:'u1',commander:'甲',commanderId:'a',factionId:'n',faction:'北',
      ownerFactionId:'n',payingFactionId:'n',militarySystemId:'m',garrison:'r',garrisonName:'原地',location:'r',locationName:'原地'}]},
    map:{regions:[{id:'r',name:'原地'}]}};
  const bases=digest(samples);
  const blank=path=>links.newEntry(samples,path,{id:'new'});
  eq(blank('characters'),{id:'new',party:'',partyIds:[],traitIds:[],faction:'',factionId:''});
  eq(blank('parties'),{id:'new',members:[],memberIds:[],memberNames:[],memberCount:0});
  eq(blank('military.initialTroops'),{id:'new',commander:'',commanderId:'',faction:'',factionId:'',ownerFactionId:'',
    payingFactionId:'',militarySystemId:'',garrison:'',garrisonName:'',location:'',locationName:''});
  eq(digest(samples),bases);
  samples.military.initialTroops.push(blank('military.initialTroops'));
  const pairing=links.create(samples).describe('military.initialTroops.1.garrison');
  ok(pairing.locationPair && pairing.required && pairing.storedId,'新增双写驻地空栏仍按编号选择');
  eq(links.changes(samples,pairing,pairing.table.rows[0]).length,4);
  samples.parties=[{name:'记述',members:'甲等',memberCount:3}];
  eq(blank('parties'),{id:'new',members:'',memberCount:0});
  samples.military.initialTroops.push({name:'异本',commander:'旧名'});
  eq(blank('military.initialTroops'),{id:'new'});
  const idOnlySC={factions:[{id:'1',leaderId:'a'}]};
  eq(links.newEntry(idOnlySC,'factions',{leader:'',id:'x'}),{id:'x',leaderId:''});
  const audit=links.audit(current());
  ok(audit.checked>0 && audit.issues.some(x=>x.path===army+'commander' && x.m===6),'关联核对能直达军务原栏');
  ok(audit.issues.every(x=>x.path!==leader && x.path!=='emperor'),'匹配项与可自由书写的陛下称谓不误报');
  const jump=path=>links.destination(current(),link(path),links.lookup(link(path)).row);
  eq(jump(leader),{m:1,r:0,section:0,t:0,path:'characters.0.name'});
  eq(jump('factions.1.leader').path,'characters.3.name');
  eq(jump(tree+'capitalChildId').path,tree+'children.0.name');
  eq(jump(tree+'governorOffice').path,'officeTree.0.positions.0.name');
  eq(jump(army+'commander'),null);
  const extended=structuredClone(current());
  extended.traitDefinitions=[{id:'current',name:'新特质'}];
  extended.characters[0].traitIds=['custom','current'];
  extended.factions[2].leader='李同';
  const auditMore=links.audit(extended);
  eq(auditMore.outside,1);
  ok(auditMore.issues.some(x=>x.path==='factions.2.leader' && x.level==='identity'),'姓名歧义不能静默认领');
  eq(digest(current()),old);
  eq(links.lookup(link(leader)).row.id,'p1');eq(links.lookup(link('factions.1.leader')).row.id,'p4');
  eq(links.lookup(link(idOnly)).row.id,'p4');
  eq(links.lookup(link('factions.2.leader')).warning,'原值未匹配');
  eq(links.lookup(link(army+'commander')).warning,'原值未匹配');
  ok(!link('characters.0.bio')&&!link('events.historical.0.description')&&!link('map.regions.0.name'),'散文和地图不是跨表控件');
  eq(link('emperor').suggest,true);
  eq(digest(current()),old);
  denied(()=>choose(leader,'p3'),/同名/);
  choose(leader,'p2');eq(get(leader),'乙');eq(get('factions.0.leadership.ruler'),'乙');eq(get('factions.0.leadership.regent'),'甲（旧）');
  app.undoEdit();eq(digest(current()),old);app.redoEdit();eq(get(leader),'乙');
  choose(leader,null);eq(get(leader),'');eq(get('factions.0.leadership.ruler'),'');
  choose(leader,'p1');eq(get('factions.0.leadership.ruler'),'甲');
  choose('factions.1.leader','p3');eq(get('factions.1.leaderId'),'p3');eq(get('factions.1.leader'),'李同');
  choose(idOnly,'p2');eq(get('factions.3.leaderId'),'p2');eq(get(idOnly),undefined);
  choose(army+'commander','p4');eq(get(army+'commanderId'),'p4');eq(get(army+'commander'),'李同');eq(get(army+'commanderTitle'),'保留职衔');
  choose(army+'commander',null);eq(get(army+'commanderId'),'');eq(get(army+'commander'),'');
  choose('military.initialTroops.1.commander','p2');eq(get('military.initialTroops.1.commander'),'p2');
  choose(army+'faction','s');eq(get(army+'ownerFactionId'),'s');eq(get(army+'payingFactionId'),'q');eq(get(army+'faction'),'南庭');
  choose('factions.1.capitalName','c2');eq(get('factions.1.capitalId'),'c2');eq(get('factions.1.capitalName'),'北城');
  choose('cities.0.regionId','b');eq(get('cities.0.mapRegionId'),'b');
  choose(tree+'governor','p4');eq(get(tree+'governorId'),'p4');eq(get(tree+'governor'),'李同');
  choose(tree+'capitalChildId','z2');eq(get(tree+'children').map(x=>x.capital),[false,true]);app.undoEdit();eq(get(tree+'children').map(x=>x.capital),[true,false]);
  const gov=link(tree+'governorOffice');
  eq(links.lookup(gov).row.qualified,'上署/主事');
  doc.commitFields(links.changes(current(),gov,gov.table.rows.find(r=>r.qualified==='下署/主事')),'改官位',adapter.captureLease());
  eq(get(tree+'governorOffice'),'下署/主事');
  choose('officeTree.0.positions.0.holder',null);eq(get('officeTree.0.positions.0.occupancyStatus'),'vacant');eq(get('officeTree.0.positions.0.vacancyCount'),1);
  choose('officeTree.0.positions.0.holder','p1');eq(get('officeTree.0.positions.0.occupancyStatus'),'occupied');
  denied(()=>choose('officeTree.0.subs.0.positions.1.holder',null),/专门任职/);
  denied(()=>choose('relations.0.from','p2'),/同一/);
  denied(()=>choose('relations.0.from',null),/留空/);
  choose('relations.0.to','p4');eq(get('relations.0.toId'),'p4');eq(get('relations.0.to'),'李同');
  choose('factionRelations.0.to','q');eq(get('factionRelations.0.to'),'q');
  const relation=links.relationDraft(current(),'relations',app.buildEntityTemplate('relations'));
  relation.set('from',row(relation.describe('from'),'p2'));
  denied(()=>relation.set('to',row(relation.describe('to'),'p2')),/同一/);
  relation.set('to',row(relation.describe('to'),'p3'));
  const extra=relation.finish();eq([extra.from,extra.fromId,extra.to,extra.toId],['乙','p2','李同','p3']);
  doc.commit(doc.prepare('relations',extra,true),'新增关系');eq(get('relations').length,2);
  add(event+'linkedChars','p2');eq(get(event+'linkedChars'),['甲','往昔','甲（异名）','乙']);eq(get(event+'actors'),get(event+'linkedChars'));
  add(event+'linkedFactions','q');eq(get(event+'linkedFactions'),['n','q']);
  add('parties.0.memberIds','p2');eq(get('characters.1.partyIds'),['side1']);eq(get('parties.0.memberNames'),['甲','乙']);eq(get('parties.0.memberCount'),2);
  const sym=digest(current());
  choose('characters.1.party','side2');eq(get('parties.1.memberIds'),['p2']);eq(get('parties.0.memberCount'),1);
  app.undoEdit();eq(digest(current()),sym);app.redoEdit();eq(get('characters.1.party'),'清议');
  const identity=digest(current()), id=get('characters.0.id');
  rename('characters.0.name','改名');
  for (const path of [leader,'relations.0.from','factions.0.leadership.ruler','officeTree.0.positions.0.holder',
      'officeTree.0.subs.0.positions.0.holder',event+'linkedChars.0',event+'actors.0','families.0.members.0',
      'classes.0.representativeNpcs.0','parties.0.memberNames.0','parties.0.members.0']) eq(get(path),'改名');
  eq(get('characters.0.id'),id);eq(get('relations.0.desc'),'甲不代乙');eq(get('emperor'),sample.emperor);eq(get('custom'),sample.custom);
  app.undoEdit();eq(digest(current()),identity);app.redoEdit();eq(get(leader),'改名');
  denied(()=>rename('characters.0.name','乙'),/无法区分/);
  const l=link(leader), chosen=row(l,'p2'), switched=structuredClone(current());
  switched.characters.reverse();const previous=links.create(switched).describe(leader);
  switched.characters.reverse();
  eq(links.changes(switched,previous,chosen)[0].to,'乙');
  switched.characters[1].name='另名';denied(()=>links.changes(switched,previous,chosen),/已变化/);
  switched.factions.reverse();denied(()=>links.changes(switched,previous,chosen),/已变化/);
  const l2=links.create(switched).describe(event+'linkedChars');
  switched.events.historical[0].linkedChars.push('后来');
  denied(()=>links.changes(switched,l2,[]),/已变化/);
  const stale=adapter.captureLease();const batch=links.changes(current(),l,chosen);
  edit('characters.0.extra','留存');
  denied(()=>doc.commitFields(batch,'迟到',stale),/已/);
  denied(()=>doc.commitFields([{path:leader,from:get(leader),to:'乙'},{path:'map.regions.0.name',from:'甲镇',to:'新'}],'越界',adapter.captureLease()),/范围/);
  denied(()=>doc.commitFields([{path:'events.__proto__.name',to:'无效'}],'非法',adapter.captureLease()),/范围/);
  const latest=digest(current()),snap=await app.saveProjectSnapshot('关联',{scrollReceipt:true});
  eq(snap.workbenchRoot.worldHash,latest);eq(snap.workbenchRoot.revision,1);
  const bytes=await exportBlob('关系归档');eq(hash(bytes),latest);
  await open(new File([bytes],'关系导入.json'));eq(digest(current()),latest);ok(!state.currentProjectId,'原生导入不冒充项目');
  await app.loadProjectSnapshot(snap.id,{scrollReceipt:true});eq(digest(current()),latest);eq(adapter.getFileKey(),'proj:'+snap.id);
  eq(get('map'),sample.map);eq(get('mapData'),sample.mapData);
  eq(fields.checkedValue('3','4',[0,10],'characters.0.age'),'4');
  assert.throws(()=>fields.checkedValue(12,'2.5',[0,100],'characters.0.age'),/整数/);count++;
  eq(fields.options('characters.0.gender','female')[2][0],'female');
  ok(fields.options('gameSettings.gameMode','custom').some(p=>p[0]==='custom'),'特殊枚举保留');
  eq(fields.rawNumber('不详',[0,100]),true);eq(fields.rawNumber('0',[0,100]),false);
  eq(fields.options('military.initialTroops.0.loyaltyAttribution','外属').at(-1)[0],'外属');
  const linkSample=structuredClone(sample);
  Object.assign(linkSample.characters[0],{traitIds:['old','brave'],studentsIds:['乙'],class:'士人',classId:'g'});
  linkSample.classes[0].id='g';
  Object.assign(linkSample.parties[0],{rivalParty:'清议',leadership:{chief:'甲',deputy:'乙（原）'}});
  linkSample.traitDefinitions=[{id:'brave',name:'勇',opposite:'coward'},{id:'coward',name:'怯'},{id:'honest',name:'诚'}];
  linkSample.engineConstants={militarySystems:[{id:'sys-a',name:'甲制'},{id:'sys-b',name:'乙制'}]};
  Object.assign(linkSample.military.initialTroops[0],{militarySystemId:'sys-a',location:'a',garrison:'a',locationName:'甲镇',garrisonName:'甲镇'});
  await open(file(linkSample));
  const oldSample=digest(current());
  rename('parties.0.name','旧阁');eq(get('characters.0.party'),'旧阁');eq(get('classes.0.supportingParties.0'),'旧阁');
  app.undoEdit();eq(digest(current()),oldSample);
  rename('parties.1.name','新议');eq(get('parties.0.rivalParty'),'新议');app.undoEdit();
  denied(()=>choose('parties.0.rivalParty','side1'),/自身/);
  rename('officeTree.0.name','新署');eq(get(tree+'governorOffice'),'新署/主事');
  rename('officeTree.0.positions.0.name','新职');eq(get(tree+'governorOffice'),'新署/新职');
  denied(()=>rename('officeTree.0.positions.0.name','职/务'),/无法区分/);
  app.undoEdit();app.undoEdit();eq(digest(current()),oldSample);
  rename('cities.0.name','新城');eq(get('factions.1.capitalName'),'新城');eq(get('factions.1.capitalId'),'c1');
  app.undoEdit();rename('classes.0.name','士族');eq(get('characters.0.class'),'士族');app.undoEdit();
  choose('parties.0.leader','p2');eq(get('parties.0.leadership.chief'),'乙');eq(get('parties.0.leadership.deputy'),'乙（原）');app.undoEdit();
  rename('characters.1.name','乙改');eq(get('characters.0.studentsIds'),['乙改']);app.undoEdit();
  denied(()=>add('characters.0.studentsIds','p1'),/自身/);
  denied(()=>add('characters.0.traitIds','coward'),/相斥/);
  add('characters.0.traitIds','honest');eq(get('characters.0.traitIds'),['old','brave','honest']);app.undoEdit();
  choose(army+'militarySystemId','sys-b');eq(get(army+'militarySystemId'),'sys-b');app.undoEdit();
  choose(army+'garrison','b');for(const k of ['garrison','location']){eq(get(army+k),'b');eq(get(army+k+'Name'),'乙镇');}
  app.undoEdit();eq(digest(current()),oldSample);
  denied(()=>add('officeTree.0.subs.0.positions.0.additionalHolders','p1'),/任职者/);
  denied(()=>choose('officeTree.0.subs.0.positions.0.holder','p2'),/任职者/);
  const ext = structuredClone(sample);
  Object.assign(ext.characters[0], {
    father:'乙',fatherId:'p2',mother:'史料（佚）',spouse:'乙（殁）',superior:'旧任',
    familyMembers:[{name:'乙',characterId:'p2',relation:'父',inLaw:false,note:'原记'},{name:'乙',relation:'题注'},'某氏'],
    mentees:['乙','旧名（存疑）'], historicalSources:['原始引文',{text:'异版'}]
  });
  ext.items=[{name:'画卷',owner:'中书省',quantity:1,value:300,extra:1},{name:'手书',ownerCharacterId:'p2',owner:'乙'}];
  ext.timeline={past:[{year:710,month:1,event:'旧事',linkedChars:['乙','甲注']}],future:[]};
  ext.imperialEdicts=[{secret:false,startTurn:1,condition:'条件',content:'原文',issuer:'待核',target:'群体'}];
  ext.influenceGroups=[{name:'议事',leader:'甲',members:['甲','保留'],keyOffices:['原记']}];
  ext.offendGroups={enabled:true,groups:[{name:'清议',chief:'乙',keyMembers:['甲']}]};
  ext.classes[0].leader='乙';
  const local=ext.adminHierarchy.player.divisions[0].children[0];
  Object.assign(local,{governor:'乙',commander:'甲',capitalChildId:'d2',children:[
    {id:'d1',name:'东里',capital:false,governor:'乙',governorId:'p2',officialPosition:'太守'},
    {id:'d2',name:'西里',capital:true,governor:'甲',governorId:'p1'}
  ]});
  await open(file(ext));
  const original=digest(ext), family='characters.0.familyMembers.', child=tree+'children.0.';
  eq(digest(current()),original);
  eq(fields.buckets(current(),1).at(-1),['items','物品']);
  eq(fields.buckets(current(),7).at(-1),['timeline.past','编年 · 往事']);
  eq(fields.groups(current(),8,'',0).slice(-3).map(it=>it[0]),['初始诏令','影响集团','得罪集团']);
  const all = (m,path,section=0)=>fields.groups(current(),m,path,section).flatMap(g=>g[1].map(item=>item[0]));
  ok(all(4,tree.slice(0,-1),1).includes(child+'children.0.officialPosition'),'下级层级可定位');
  ok(all(1,'characters.0').includes('characters.0.historicalSources.0')&&!all(1,'characters.0').includes('characters.0.historicalSources.1'),'只直改逐条史料，不展平复合史料');
  eq(link('items.0.owner').suggest,true);eq(link(family+'1.name').suggest,true);
  eq(link('characters.0.mother').suggest,true);eq(link('imperialEdicts.0.target'),null);
  denied(()=>choose(family+'0.name','p1'),/自身/);
  denied(()=>choose('characters.0.father','p1'),/自身/);
  denied(()=>add('characters.0.mentees','p1'),/自身/);
  choose(family+'0.name','p4');eq(get(family+'0.characterId'),'p4');eq(get(family+'0.name'),'李同');
  app.undoEdit();eq(digest(current()),original);
  choose(child+'children.0.governor','p4');eq(get(child+'children.0.governorId'),'p4');
  app.undoEdit();choose(child+'capitalChildId','d1');eq(get(child+'children.1.capital'),false);
  app.undoEdit();eq(digest(current()),original);
  choose('items.0.owner','p2');eq(get('items.0.owner'),'乙');
  choose('influenceGroups.0.leader','p2');eq(get('influenceGroups.0.leader'),'乙');
  edit('characters.0.historicalSources.0','文献一');edit('timeline.past.0.month',2);
  edit('imperialEdicts.0.secret',true);
  const checkpoint=digest(current());
  rename('characters.1.name','乙改');
  for(const path of [family+'0.name','characters.0.father','characters.0.mentees.0','classes.0.leader',
    'influenceGroups.0.leader','offendGroups.groups.0.chief','timeline.past.0.linkedChars.0',
    child+'children.0.governor','items.1.owner'])eq(get(path),'乙改');
  eq(get(family+'1.name'),'乙');eq(get(family+'0.note'),'原记');eq(get('items.0.owner'),'乙');
  eq(get('characters.0.spouse'),'乙（殁）');eq(get('timeline.past.0.linkedChars.1'),'甲注');
  eq(get('imperialEdicts.0.target'),'群体');
  app.undoEdit();eq(digest(current()),checkpoint);app.redoEdit();eq(get(family+'0.name'),'乙改');
  const finalDigest=digest(current());
  const reloaded=await exportBlob('谱系物品编年');eq(hash(reloaded),finalDigest);
  await open(new File([reloaded],'重开.json'));eq(digest(current()),finalDigest);
  console.log('PASS 亲属、保管处、下级辖区、史料、编年、初始诏令和集团');

  console.log('PASS 关联、地名与官位、双向名册、原卷特质、整批撤销、重名与重排');
}
// 既有操作指纹必须逐字节兼容。含代理对、原始换行、跨块边界及非数组的旧结构。
async function receipts() {
  const assets=TM.ProjectAssets;
  const eq=(v,w)=>{assert.deepEqual(v,w);count++;};
  const fails=async(action,code)=>{await assert.rejects(action,e=>e.code===code);count++};
  const many=Array.from({length:152},(_,i)=>({id:'城'+i,extra:'\\n🙂\ud800'+i,label:'甲'.repeat(500),n:-0}));
  const fixture={name:'边界',map:{regions:many},id:'原',mapData:{regions:many.slice().reverse()},raw:['",',null,'\t\r\n',0],custom:{'23':null,a:1}};
  const s={id:'proof',name:'旧操作',scenario:fixture,extras:['附记','空'],workbenchRoot:{revision:80,worldHash:'不纳入指纹'}};
  const e={revision:0,worldHash:null}, opt={operationId:'proof-op',expected:e};
  const canonical=JSON.parse(JSON.stringify(s));delete canonical.workbenchRoot;
  const before=digest(fixture), legacy=digest({snapshot:canonical,expected:e});
  const job=assets.saveProject(s,opt);
  // API 在第一次异步切换前就须脱离调用者对象，包括 expected。
  s.scenario.name='稍后改';e.revision=800;
  const written=await job;eq(written.outputSnapshotHash,before);eq(written.outputRevision,1);
  s.scenario.name='边界';e.revision=0;
  const root=await assets.getProject(s.id,{verify:true});
  eq(root.scenario,canonical.scenario);eq(root.workbenchRoot.worldBlob,before);
  eq(restore(disk.get('wb:op:proof:proof-op')).fingerprint,legacy);
  eq(hash(restore(disk.get('wb:blob:'+before)).bytes),before);
  const prior=restore(disk.get('wb:op:proof:proof-op'));
  disk.set('wb:op:proof:proof-op',isolate({...prior,fingerprint:legacy}));
  eq((await assets.saveProject(s,opt)).replayed,true);
  await fails(assets.saveProject({...s,extras:['intentional mismatch']},opt),'operation-id-reused');
  await fails(assets.saveProject(s,{operationId:'stale',expected:e}),'project-conflict');
  await fails(assets.saveProject(s,{operationId:'unchecked'}),'project-expected-required');
  const next={expected:root.workbenchRoot,operationId:'unchanged'};
  const same=await assets.saveProject(s,next);eq(same.outputRevision,1);eq(same.status,'no_change');
  const late={...s,scenario:{...fixture,name:'勿提交'}};
  for(const phase of ['核对正文','写入并回读','核对版本']){
    const c=new AbortController();
    await fails(assets.saveProject(late,{expected:root.workbenchRoot,signal:c.signal,onProgress:label=>{if(label.includes(phase))c.abort()}}),'project-cancelled');
    eq((await assets.getProject(s.id)).scenario.name,'边界');
  }
  await fails(assets.saveProject(late,{expected:root.workbenchRoot,fault:'before-commit'}),'project-injected-abort');
  await fails(assets.saveProject(late,{expected:root.workbenchRoot,fault:'after-blob'}),'project-injected-prepare');
  eq((await assets.getProject(s.id)).workbenchRoot.revision,1);
  await fails(assets.getProject(s.id,{matchScenario:late.scenario}),'project-readback');
  await fails(assets.getProject(s.id,{verify:true,expected:e}),'project-conflict');
  const bad={...root,scenario:late.scenario};disk.set(s.id,isolate(bad));
  await fails(assets.getProject(s.id,{verify:true}),'project-corrupt');
  disk.set('proof-legacy',isolate({id:'proof-legacy',scenario:fixture}));
  eq((await assets.getProject('proof-legacy',{verify:true})).scenario.name,'边界');
  const invalids=[{k:NaN},{k:BigInt(2)},JSON.parse('{"__proto__":{"x":1}}'),{k:1,toJSON(){return '黑箱'}}];
  let touched=false;const accessor={};Object.defineProperty(accessor,'read',{enumerable:true,get(){touched=true;return 1}});
  for(const invalid of invalids.concat([accessor])) {
    await assert.rejects(assets.saveProject({id:'invalid',scenario:invalid}));count++;
  }
  eq(touched,false);eq(disk.has('invalid'),false);
  const data={id:'unique',name:'二次复核',characters:[{id:'a',name:'甲',age:10}],factions:[],map:{regions:[]}};
  await open(new File([JSON.stringify(data)],'fixture.json'));edit('characters.0.age',11);
  const original=assets.getProject;
  assets.getProject=async()=>{throw Error('模拟已提交后回读受阻')};
  await fails(app.saveProjectSnapshot('第一次',{scrollReceipt:true}),'project-unverified');
  assets.getProject=original;ok(state.dirty&&!state.currentProjectId,'未核实不能清空脏态或认领案卷');
  const oldKeys=[...disk.keys()].filter(k=>k.startsWith('project_'));
  const verified=await app.verifyLastScrollSave();
  eq(verified.workbenchRoot.revision,1);eq(oldKeys.includes(verified.id),true);
  eq([...disk.keys()].filter(k=>k.startsWith('project_')),oldKeys);
  edit('characters.0.age',12);assets.getProject=async()=>{throw Error('模拟中断')};
  await fails(app.saveProjectSnapshot('复核过期',{scrollReceipt:true}),'project-unverified');
  assets.getProject=original;edit('characters.0.age',13);
  await assert.rejects(app.verifyLastScrollSave(),/当前编辑已变化/);count++;eq(get('characters.0.age'),13);
  const controller=new AbortController();controller.abort();
  await fails(app.loadProjectSnapshot(verified.id,{scrollReceipt:true,signal:controller.signal}),'project-cancelled');
  eq(get('characters.0.age'),13);
  await fails(doc.readFile(new File(['{}'],'empty.json'),adapter.captureLease(),{signal:controller.signal}),'project-cancelled');
  eq(get('characters.0.age'),13);
  const rich={...data,...fixture,id:'large',name:'下载复核',atlas:'🙂'.repeat(650000),
    pair:[-0,1],xy:{x:1.3,y:-0},yx:{y:3,x:4},extended:{x:2,y:7,raw:'未知字段保留'}};
  await open(new File([JSON.stringify(rich)],'download.json'));
  const encoded=JSON.stringify(current());
  const idle=()=>{}, ready=await doc.prepareDownload(idle,idle);
  eq(ready.size,Buffer.byteLength(encoded));
  download=null;eq((await ready.start('原生.json')).mode,'download');
  eq(await download.blob.text(),encoded);download=null;
  assert.throws(()=>ready.start('重复.json'),/下载已开始/);count++;
  const moved=await doc.prepareDownload(idle,idle);
  edit('characters.0.age',11);assert.throws(()=>moved.start('过期.json'),/原卷已经变化/);count++;
  let cancelled=false;
  await assert.rejects(doc.prepareDownload(()=>{if(cancelled)throw Error('关闭页面');},()=>cancelled=true),/关闭页面/);count++;
  eq(download,null);
  await assert.rejects(doc.prepareDownload(idle,()=>edit('characters.0.age',12)),/原卷已经变化/);count++;
  eq(download,null);eq(state.dirty,true);eq(get('characters.0.age'),12);
  const after=await doc.prepareDownload(idle,idle);await after.start('重试.json');
  eq(await download.blob.text(),JSON.stringify(current()));
  const snapshot=await app.saveProjectSnapshot('数字坐标与旧结构',{scrollReceipt:true});
  eq(snapshot.workbenchRoot.worldHash,digest(current()));
  eq(await assets.getProject(snapshot.id,{verify:true}).then(v=>v.scenario),current());
  console.log('PASS 分段导出、跨块代理对、停止/过期/重试、坐标键序和扩展字段');
  console.log('PASS 旧指纹、回读、CAS、幂等、原子取消与拒绝迟到的复核');
}
async function common(){
  const sample={id:'A',name:'同名',characters:[{name:'试作',age:33,bio:'原文',wuchang:{yi:25},extra:{opaque:true}}],
    factions:[],variables:{base:[{name:'一',initial:0}]},events:{historical:[{name:'门',description:'旧'}],unknown:[{a:1}]},
    globalRules:['甲','乙'],rules:['一','二'],military:{initialTroops:[]},adminHierarchy:{player:{divisions:[{name:'某道',children:[{name:'衙门'}]}]}},
    map:{regions:[]},mapData:{name:'原卷副图独立保留'},_extra:{ver:3,nullable:null,empty:'',safe:'private-sentinel'}};
  const make=()=>new File(['\uFEFF'+JSON.stringify(sample)],'test.json');
  await open(make());const first=adapter.captureLease();
  ok(digest(current())===digest(sample),'BOM 可以打开');
  const pending=await model('characters.0.bio','候选');
  ok(get('characters.0.bio')==='原文','模型返回未接受时，正文不变');
  await assert.rejects(model('characters.0.bio','截断',{truncated:true}));count++;
  const reject=await model('characters.0.bio','放弃');
  ok(reject.to==='放弃'&&get('characters.0.bio')==='原文','退回不落盘');
  doc.commit(pending.plan,'模型提案',true);
  ok(get('characters.0.bio')==='候选','明确采纳才替换原文');
  assert.throws(()=>doc.commit(pending.plan,'重复采纳'));count++;
  app.undoEdit();ok(get('characters.0.bio')==='原文','撤销');app.redoEdit();ok(get('characters.0.bio')==='候选','重做');
  edit('characters.0.wuchang.ren',13);edit('adminHierarchy.player.divisions.0.children.0.name','县');
  edit('variables.base.0.initial',2);edit('globalRules.1','甲乙');edit('events.historical.0.description','新');
  doc.commit(doc.prepare('military.initialTroops',{name:'某部',soldiers:1},true),'新增');
  const expected=structuredClone(sample);expected.characters[0].bio='候选';expected.characters[0].wuchang.ren=13;
  expected.adminHierarchy.player.divisions[0].children[0].name='县';expected.variables.base[0].initial=2;
  expected.globalRules[1]='甲乙';expected.events.historical[0].description='新';expected.military.initialTroops.push({name:'某部',soldiers:1});
  assert.deepEqual(JSON.parse((await exportBlob('边界测试')).toString()),expected);count++;
  let ipcs=0;
  global.tianming={dialogExport:async(s,opts)=>{ipcs++;assert.equal(opts.filename,'桌面.json');assert.deepEqual(s,expected);return {canceled:true};}};
  ok((await doc.download('桌面.json')).mode==='canceled'&&ipcs===1,'Electron 取消不落第二份');
  global.tianming.dialogExport=async()=>({success:true,path:'test'});
  ok((await doc.download('桌面.json')).mode==='native','Electron 回执');delete global.tianming;
  const chunks=[];
  global.Capacitor={isNativePlatform:()=>true,Plugins:{TianmingFileExport:{
    async beginExport(){},async appendChunk({chunk}){chunks.push(chunk);},async finishExport(){return {saved:true};}
  }}};
  ok((await doc.download('安卓.json')).mode==='native'&&digest(JSON.parse(chunks.join('')))===digest(expected),'安卓分块重组一致');
  delete global.Capacitor;
  for(const data of ['{bad','{"name":"新","characters":{}}','{"id":"A","constructor":{}}','{"id":"A","__proto__":{}}','{"name":"新","events":3}']){
    await assert.rejects(open(new File([data],'bad.json')));count++;
  }
  const malformed=Buffer.concat([Buffer.from('{"name":"'),Buffer.from([0xC3]),Buffer.from('","characters":[]}')]);
  await assert.rejects(open(new File([malformed],'invalid-utf8.json')),/UTF-8/);count++;
  const replacementText=await doc.readFile(new File([JSON.stringify({...sample,name:'有效替换字符 \uFFFD'})],'utf8.json'),adapter.captureLease());
  ok(typeof replacementText==='function','合法 U+FFFD 原文可读，未确认前不换卷');
  assert.throws(()=>doc.prepare('characters.0.constructor.x',17));count++;
  assert.throws(()=>doc.prepare('map.regions.0.name','x'));count++;
  assert.throws(()=>doc.prepare('characters.0.age','2'));count++;
  const lease=adapter.captureLease();
  ok(!adapter.isLeaseCurrent(first,true)&&digest(current())===digest(expected),'错误导入、危险路径、类型错写不影响正文');
  const late=await doc.readFile(make(),lease);
  edit('characters.0.age',34);assert.throws(late);count++;
  const snap=await app.saveProjectSnapshot('同名',{scrollReceipt:true});
  ok(snap.workbenchRoot.revision===1&&adapter.getFileKey()==='proj:'+snap.id&&!state.dirty,'首次入库且文件身份正确');
  edit('characters.0.age',35);
  const second=await app.saveProjectSnapshot('同名',{scrollReceipt:true});
  ok(second.id===snap.id&&second.workbenchRoot.revision===2,'同项目二次保存修订号递增');
  const other=await app.saveProjectSnapshot('同名',{newCopy:true,scrollReceipt:true});
  ok(other.id!==snap.id,'另存有独立身份');
  edit('characters.0.age',36);const beforeSwitch=await model('characters.0.bio','旧候选');
  await app.loadProjectSnapshot(snap.id,{scrollReceipt:true});
  ok(get('characters.0.age')===35&&state.currentProjectId===snap.id&&state.undoStack.length===0,'重开不带其他案卷撤销点');
  assert.throws(()=>doc.commit(beforeSwitch.plan,'错卷'));count++;
  state.workbenchRoot={revision:1,worldHash:'stale'};edit('characters.0.age',37);
  await assert.rejects(app.saveProjectSnapshot('冲突',{scrollReceipt:true}),e=>e.code==='project-conflict');count++;
  ok(state.dirty&&restore(disk.get(snap.id)).scenario.characters[0].age===35,'CAS 冲突不能覆盖');
  await open(make());ok(!state.currentProjectId&&!state.workbenchRoot,'重新导入关闭原文件租约');
  console.log('PASS 真实宿主与分支提案、三条导出通道、CAS、旧租约、异常输入',count);
}
async function official(o){
  const began=Date.now(),file=path.join(repo,'scenarios',o.filename),bytes=fs.readFileSync(file);
  const expected=JSON.parse(bytes.toString('utf8'));
  await open(new File([bytes],o.filename));
  const baseline=digest(expected);
  const raw=await exportBlob(o.id+'-原卷');
  ok(hash(raw)===baseline&&baseline===digest(current()),'未改文件与原卷 JSON 全量一致');
  const roots=Object.keys(expected),map=current().map,originalMap=state.historyCheckpoint.map;
  const rows=['gameSettings.startDay','characters.0.age','factions.0.strength','officeTree.0.positions.0.holder',
    'cities.0.population','guoku.initialMoney','military.initialTroops.0.soldiers','events.0.description','rules.base'];
  rows.forEach((p,i)=>{
    const section=fields.buckets(current(),i)[0][0];
    const spec=fields.groups(current(),i,section?section+'.0':'',0).flatMap(([,items])=>items).find(([x])=>x===p);
    ok(spec&&get(p)!==undefined,fields.dict[i][0]+' 编辑路径已绑定 '+p);
    const next=fields.checkedValue(get(p),typeof get(p)==='number'?String(get(p)+1):get(p)+'·工坊核对',spec[2]);
    edit(p,next);const parts=p.split('.'),key=parts.pop();parts.reduce((a,k)=>a[k],expected)[key]=next;
    ok(get(p)===next&&current().map===map&&state.historyCheckpoint.map===originalMap,'每次编辑仅换分支 '+p);
  });
  const beforeUndo=get(rows[8]);app.undoEdit();ok(get(rows[8])!==beforeUndo&&current().map===map,'撤销不克隆大地图');
  app.redoEdit();ok(get(rows[8])===beforeUndo&&current().map===map,'重做不克隆大地图');
  const updated=await exportBlob(o.id+'-修订',true);
  const revised=digest(expected);
  ok(hash(updated)===revised&&digest(state.original)===baseline,'九章修改路径、原始基线与未改字段完整');
  console.log('PASS',o.id,'九章全量对比',revised);
  const snap=await app.saveProjectSnapshot('同名',{scrollReceipt:true});
  ok(snap.workbenchRoot.worldHash===revised,'案卷库回读哈希');
  await open(new File([updated],'再导入.json'));
  ok(digest(current())===revised&&!state.currentProjectId,'编辑后再次导入');
  await app.loadProjectSnapshot(snap.id,{scrollReceipt:true});
  ok(digest(current())===revised&&adapter.getFileKey()==='proj:'+snap.id,'真实案卷重开并关联文件');
  const summary={id:o.id,file:o.filename,keys:roots.length,characters:expected.characters.length,factions:expected.factions.length,
    regions:expected.map.regions.length,sourceBytes:bytes.length,sourceSHA256:hash(bytes),canonicalSHA256:baseline,
    revisedBytes:updated.length,revisedSHA256:revised,revision:snap.workbenchRoot.revision,paths:rows,seconds:(Date.now()-began)/1000};
  console.log('PASS',JSON.stringify(summary));stats.push(summary);disk.clear();storage.clear();
}
async function mapGate(){
  const r={id:'city-1',name:'甲',terrain:'山',neighbors:['city-2'],color:'#ab4e28',polygon:[[0,0],[40,0],[20,30]],extra:{opaque:true}},
    b={...r,id:'city-2',name:'乙',color:'not-a-color'},s={
      id:'isolated', name:'地图',characters:[],factions:[],map:{regions:[r,b],custom:'preserve'},
      mapData:{regions:[b,{...r,private:'mirror'}],admin:{area:9}},adminHierarchy:{own:{divisions:[{name:'甲',mapRegionId:'city-1'}]}}};
  const maps=TM.ScrollMap;
  const reopen=()=>open(new File([JSON.stringify(s)],'地图.json'));
  await reopen();
  const orig=digest(current()),session=maps.open(),plan=maps.review(session,0,'甲城','平原');
  ok(session.rows.length===2 && session.rows[0].path==='M0,0 40,0 20,30Z'&&session.rows[1].color==='#9e936c','实际地图桥与数值几何绘制');
  ok(digest(current())===orig,'勘误复核和放弃均不写入');
  const second=current().map.regions[1],admin=current().adminHierarchy;
  maps.commit(plan);
  ok(current().map.regions[1]===second&&current().adminHierarchy===admin,'不重建其他地块和区划');
  const expected=structuredClone(s);
  for(const k of ['map','mapData']) Object.assign(expected[k].regions.find(x=>x.id==='city-1'),{name:'甲城',terrain:'平原'});
  ok(digest(current())===digest(expected)&&digest(state.original)===orig,'按编号回写双图，保留各自扩展和原卷');
  app.undoEdit();ok(digest(current())===orig&&current().map.regions[1]===second,'双图共同撤销，不复制其他地块');
  app.redoEdit();ok(digest(current())===digest(expected),'双图共同重做');
  await reopen();assert.throws(()=>maps.commit(plan));count++;
  s.mapData.regions[1].name='独立原名';await reopen();
  const bad=maps.review(maps.open(),0,'名称修订','山');
  assert.throws(()=>maps.commit(bad));count++;ok(digest(current())===digest(s),'副图分歧时没有部分写入');
  delete s.map;await reopen();
  ok(maps.open().field==='mapData','仅有 mapData 剧本同样可读');
}
async function atlasGate(o){
  const bytes=fs.readFileSync(path.join(repo,'scenarios',o.filename));
  await open(new File([bytes],o.filename));
  const baseline=digest(current()), session=TM.ScrollMap.open();
  const n=session.rows.length, drawn=session.rows.filter(r=>r.path).length;
  ok(n===current().map.regions.length&&n===drawn,'真实地图的地块与图形覆盖 '+o.id+' '+drawn+'/'+n);
  const original=current().map.regions[0], label=original.name+'·勘误';
  const review=TM.ScrollMap.review(session,0,label,original.terrain||'');
  ok(current().map.regions[0]===original,'未采纳前原地块不变');
  TM.ScrollMap.commit(review);
  ok(current().map.regions[0].name===label && !Object.hasOwn(current(),'mapData'),'没有意外生成另一套地图');
  const edited=current().map.regions[0];
  assert.deepEqual({...edited,name:original.name}, original);count++;
  app.undoEdit();
  ok(digest(current())===baseline,'地图撤销后全卷恢复');
  const preflight=app.buildQuickTestReport({silent:true});
  const source=await TM.StartCompiler.createSource(current());
  try{
    ok(source.hash===baseline&&Array.isArray(TM.StartCompiler.previews(source)),'本机预检源卷与开局选择入口');
  }finally{TM.StartCompiler.cancel(source);}
  const summary={id:o.id,drawn,total:n,preflight: {errors:preflight.errors,warnings:preflight.warnings,sample:preflight.issues.slice(0,3)},hash:baseline};
  console.log('PASS 地图与本机预检',JSON.stringify(summary));stats.push(summary);
}

async function segmented(o, stage) {
  const begin=Date.now();
  if(!output||!['export','import','save'].includes(stage)) throw Error('需指定 --out 目录和 --stage export|import|save');
  const filename=path.join(output,o.id+'-runtime.json');
  const manifest=path.join(output,o.id+'-export.json');
  const summary={id:o.id,stage};
  if (stage==='import') {
    const receipt=JSON.parse(fs.readFileSync(manifest));
    const file=new File([fs.readFileSync(filename)],o.id+'.json');
    ok(file.size===receipt.revisedBytes,'实际文件大小');
    await open(file);
    ok(!state.currentProjectId && current().map && current().mapData,'从磁盘打开新副本');
    const bytes=await exportBlob(o.id+'-重导');
    summary.revisedSHA256=hash(bytes);summary.revisedBytes=bytes.length;
    ok(receipt.revisedSHA256===summary.revisedSHA256 && receipt.revisedBytes===bytes.length,'重导字节与导出文件一致');
    ok(get(receipt.path)===receipt.revisionValue,'重导后编辑值存在');
  } else {
    const source=TM_OFFICIAL_SCENARIOS[o.id];
    const p='characters.0.age', revision=source.characters[0].age+1;
    if(stage==='export'){
      summary.sourceChars=JSON.stringify(source).length;
      summary.originalSHA256=digest(source);
    }
    await app.loadOfficialScenario(o.id);
    ok(current()!==source&&current().map!==source.map&&current().mapData!==source.mapData&&state.documentOrigin.key===o.id,'内置来源及独立活动卷');
    const firstMap=current().map,secondMap=current().mapData;
    edit(p,revision);
    ok(get(p)===revision&&current().map===firstMap&&current().mapData===secondMap,'双图未因改字而复制');
    if(stage==='export'){
      const expected={...source,characters:[{...source.characters[0],age:revision},...source.characters.slice(1)]};
      const expectedHash=digest(expected);
      const bytes=await exportBlob(o.id+'-runtime',true);
      ok(hash(bytes)===expectedHash && digest(state.original)===summary.originalSHA256,'完整字节与预期一致，基线原卷未变');
      summary.revisedSHA256=expectedHash;summary.revisedBytes=bytes.length;summary.path=p;summary.revisionValue=revision;
    } else {
      const receipt=JSON.parse(fs.readFileSync(manifest));
      phase('提交');
      const snap=await app.saveProjectSnapshot('双图试修',{scrollReceipt:true});
      summary.revisedSHA256=snap.workbenchRoot.worldHash;
      ok(summary.revisedSHA256===receipt.revisedSHA256,'案卷提交回执与实际导出文件摘要一致');
      ok(get(p)===revision && adapter.getFileKey()==='proj:'+snap.id,'案卷身份与修订值');
      phase('回读');
      ok(digest(state.original)===receipt.revisedSHA256 && state.original!==current(),'提交后由案卷库读回的整卷摘要');
      ok(current().map!==state.original.map && current().mapData!==state.original.mapData,'读回双图与活动卷分离');
      phase('以空白卷释放旧稿并再次打开');
      app.openScrollDocument({id:'blank', name:'换卷', characters:[],factions:[]},{kind:'new',label:'换卷'});
      await app.loadProjectSnapshot(snap.id,{scrollReceipt:true});
      ok(digest(current())===receipt.revisedSHA256&&adapter.getFileKey()==='proj:'+snap.id,'重开后项目身份与全文');
      await new Promise(resolve=>setTimeout(resolve,600));
      const draft=restore(disk.get('__autosaveDraft__'))?.draft;
      ok(draft?.projectReference&&!draft.scenario&&!draft.original&&draft.currentProjectId===snap.id,'重开后自动草稿只写回执引用');
    }
  }
  summary.seconds=(Date.now()-begin)/1000;
  summary.peakRSSKiB=process.resourceUsage().maxRSS;
  fs.writeFileSync(path.join(output,o.id+'-'+stage+'.json'),JSON.stringify(summary,null,2)+'\n');
  console.log('PASS',JSON.stringify(summary));
  stats.push(summary);
}
async function nativeGate(){
  if (!fs.mkdtempDisposableSync) return;
  const temp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'scroll-fs-'));
  try {
    const where=path.join(temp.path,'复制件.json');
    const {createArtifactExporter}=require(path.join(repo,'main-artifact-export.js'));
    const exporter=createArtifactExporter({dialog:{showSaveDialog:async()=>({filePath:where})},window:()=>null,writeFileAtomic:fs.writeFileSync});
    global.tianming={exportArtifact:exporter};
    const result=await doc.download('双图·复制件.json');
    ok(result.mode==='native'&&result.fileName==='双图_复制件.json','桌面复用制品核验通道并清理文件名');
    ok(hash(fs.readFileSync(where))===digest(current()),'真实制品写盘和回读，紧凑字节可再次导入');
    await assert.rejects(doc.download('双图·复制件.json'),/文件已存在/);count++;
    global.tianming.exportArtifact=async()=>({canceled:true});
    ok((await doc.download('双图.json')).mode==='canceled','取消不回落到浏览器下载');
    global.tianming.exportArtifact=async()=>({success:true,sha256:'mismatch',byteLength:9});
    await assert.rejects(doc.download('双图.json'),/未通过文件核验/);count++;
    console.log('PASS 桌面本机制品写盘与防覆盖');
  } finally {delete global.tianming;temp.remove();}
}
async function draftGate(){
  load('preview/scroll-drafts.js');
  const key='__autosaveDraft__',slot=key+'.atlas.v1',api=TM.ScrollDrafts;
  const eq=(x,y)=>{assert.deepEqual(x,y);count++};
  const layer=()=>restore(disk.get(slot)),body=()=>restore(disk.get(key))?.draft;
  const back=()=>api.restore(body(),layer(),slot);
  const settle=()=>new Promise(resolve=>setTimeout(resolve,540));
  const regions=Array.from({length:101},(_,i)=>({id:i,name:'地'+i,owner:'甲',terrain:' 林 ',
    holes:[[[2,1],[1,2],[1,1]]],polygon:[[0,0],[12,0],[6,19]],payload:{unknown:true}}));
  const sample={id:'test-atlas',name:'舆图复核',characters:[{id:'a',age:10,name:'甲'}],factions:[],
    map:{regions,extra:'主'},mapData:{regions:[...regions].reverse(),extra:'副'},custom:{raw:null}};
  await open(new File([JSON.stringify(sample)],'atlas.json'));await settle();
  eq(body().atlasRef.token,layer().token);
  ok(!body().scenario&&!body().original,'旧版不能把缺图的草稿当成完整正文');
  eq(back().scenario,sample);eq(back().original,sample);
  const oldMap=disk.get(slot);edit('characters.0.age',11);await settle();
  ok(oldMap===disk.get(slot),'只改年龄不重写地图');eq(back().scenario.characters[0].age,11);eq(back().original.characters[0].age,10);
  const draft=body(),packet=layer();
  for (const item of [null,{...packet,id:'runtime'},{...packet,token:'different'},
    {...packet,refs:packet.refs.slice(1)},{...packet,refs:packet.refs.map((v,i)=>i===1?null:v)}])
    eq(api.restore(draft,item,slot),null);
  const maps=TM.ScrollMap,session=maps.open();
  const plan=maps.review(session,0,'零号新名',' 林 ');
  mockWriteFailure=key;
  maps.commit(plan);await settle();eq(body(),draft);eq(layer(),packet);eq(get('map.regions.0.name'),'零号新名');
  edit('characters.0.age',12);await settle();ok(layer().token!==packet.token,'改图重试生成新图层');
  const expected=structuredClone(sample);expected.characters[0].age=12;
  expected.map.regions[0].name='零号新名';expected.mapData.regions[100].name='零号新名';
  eq(back().scenario,expected);eq(back().original,sample);eq(digest(back().scenario),digest(expected));
  // 如果修订标识仍相同而地图令牌被换掉，仍须单独拒绝。
  const foreign={...draft,scrollDraftVersion:body().scrollDraftVersion,atlasRef:{...draft.atlasRef,token:'another-tab'}};
  disk.set(key,isolate({id:key,draft:foreign}));disk.set(slot,isolate({...packet,token:'another-tab'}));
  edit('characters.0.age',13);await settle();
  eq(body(),foreign);eq(back().scenario.characters[0].age,11);eq(get('characters.0.age'),13);
  const saved=await app.saveProjectSnapshot('保全本卷',{scrollReceipt:true,newCopy:true});await settle();
  ok(body().projectReference&&body().currentProjectId===saved.id,'另存案卷独立身份');
  eq(layer(),undefined);eq((await app.resolveDraftBody(body())).scenario.characters[0].age,13);
  const receipt=body();
  ok(typeof receipt.scrollDraftVersion==='string' && receipt.scrollDraftVersion!==foreign.scrollDraftVersion,'正文有单独的草稿回执');
  // 另一页从相同项目进入，首次修改时已经有其他人的新草稿，不能抢占共用槽。
  const other={...draft,scrollDraftVersion:'other-tab-newer'};
  disk.set(key,isolate({id:key,draft:other}));disk.set(slot,isolate(packet));
  edit('characters.0.age',14);await settle();
  eq(body(),other);eq(layer(),packet);eq(get('characters.0.age'),14);
  const fork=await app.saveProjectSnapshot('另立一卷',{scrollReceipt:true,newCopy:true});await settle();
  ok(fork.id!==saved.id,'另存仍生成独立案卷');
  eq(body(),other);eq(layer(),packet);
  eq(restore(disk.get(fork.id)).scenario.characters[0].age,14);
  eq(restore(disk.get(saved.id)).scenario.characters[0].age,13);
  console.log('PASS 双图草稿分层、旧格式、写入故障原子回滚、修订冲突、保全当前编辑');
}
async function resumeGate(){
  const snap=await app.saveProjectSnapshot('恢复检查',{scrollReceipt:true});
  await new Promise(resolve=>setTimeout(resolve,550));
  const draft=restore(disk.get('__autosaveDraft__'))?.draft;
  ok(draft?.projectReference&&!draft.scenario&&!draft.original&&draft.currentProjectId===snap.id,'已存大卷自动草稿只写精确引用');
  const resolved=await app.resolveDraftBody(draft);
  ok(digest(resolved.scenario)===digest(current())&&resolved.scenario!==current(),'从引用找回正确案卷');
  ok(!await app.resolveDraftBody({...draft,workbenchRoot:{revision:99,worldHash:'stale'}}),'修订冲突不套入错误文件');
  edit('name','未入库的手稿');
  await new Promise(resolve=>setTimeout(resolve,550));
  const dirty=restore(disk.get('__autosaveDraft__'))?.draft;
  ok(!dirty.projectReference&&dirty.scenario.name==='未入库的手稿'&&dirty.original.name!==dirty.scenario.name,'改后重新保存完整草稿');
  console.log('PASS 引用草稿与修改后落盘');
}
(async()=>{
  const stage=process.argv.includes('--stage')?process.argv[process.argv.indexOf('--stage')+1]:null;
  if(process.argv.includes('--drafts')){
    await draftGate();
  }else if(process.argv.includes('--receipts')){
    await receipts();
  }else if(process.argv.includes('--links')){
    await linkGate();
  }else if(process.argv.includes('--atlas')){
    for(const o of app.officialScenarios) if(!process.env.SCROLL_ONLY||process.env.SCROLL_ONLY===o.id) await atlasGate(o);
  }else if(!stage){
    await common();
    if(!process.argv.includes('--raw-only')){await mapGate();await nativeGate();await resumeGate();}
  }
  if(process.argv.includes('--builtin')){
    if(!stage)throw Error('内置卷需分进程运行 --stage export|import|save');
    if(stage!=='import'){
      for(const name of fs.readdirSync(path.join(web,'scenarios')).filter(n=>n.endsWith('.js')))load('scenarios/'+name);
      load('preview/official-scenarios-bundle.js');
    }
    for(const o of app.officialScenarios)if(!process.env.SCROLL_ONLY||process.env.SCROLL_ONLY===o.id)await segmented(o,stage);
  }
  if(full)for(const o of app.officialScenarios)if(!process.env.SCROLL_ONLY||process.env.SCROLL_ONLY===o.id)await official(o);
  const report={count,official:stats,peakRSSKiB:process.resourceUsage().maxRSS};
  if(output&&!stage)fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  console.log('PASS scroll-workshop:',count,'assertions; peak KiB:',report.peakRSSKiB);
})().catch(err=>{console.error(err.stack||err);process.exitCode=1;}).finally(()=>{if(tmp)process.on('exit',()=>tmp.remove());});
