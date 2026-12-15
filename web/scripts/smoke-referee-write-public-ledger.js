#!/usr/bin/env node
'use strict';
const A=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
function use(c,name='courtStall',target='cr_4_0'){
 const R=c.TM.Referee,w=R.Writes.create(),tool=w.tools.find(t=>t.name===name);A.ok(tool);
 const docket=R.Docket.create([{title:'跟进原册公事'}]);docket.activate('m1');
 const seen=R.seenBook(()=>true);let round=0;
 function ctx(){const receiptId='r'+(++round);return {docket,round,receiptId,seen:seen.bind(receiptId,round)};}
 return {w,read(id=target){return R.Writes.show(ctx(),name+':'+id);},act(v){return plain(tool.handler(v,ctx()));}};
}
const row={resolution:'cr_4_0',note:'乡仓账目未齐，核算受阻'};
function publicRecord(){
 const src=require('fs').readFileSync(require('path').join(__dirname,'../tm-chaoyi-changchao-flows.js'),'utf8');
 const state={decisions:[{item:{title:'核对乡仓',detail:'复核仓册',presenter:'李国普'},action:'approve',label:'准'}],
  attendees:['李国普'],_isPostTurn:false,_transcript:[]};
 const g={turn:4};
 require('vm').runInNewContext(src+'\n_cc3_persistCourtRecord();',{GM:g,state,AGENDA:[],Date:{now:()=>12345},window:{},console:{log(){},warn(){},error(){}}});
 const source=plain(g._courtRecords[0]);
 A.equal(source.id,'cc3_4_12345');A.equal(source.decisions[0].approved,true);return source;
}
function resolution(){return {sourceCourtId:'cc3_4_12345',id:'cr_4_0',topic:'核对乡仓',forum:'常朝',decision:'复核仓册',
 adoptedByEmperor:true,requiredActions:['复核仓册'],turn:4,status:'pending'};}
function fixture(){
 const c=boot('http://127.0.0.1:9/v1/messages',{before:['tm-utils.js','tm-change-queue.js','tm-indices.js','tm-native-scope.js',
  'tm-memory-issue-governance.js','tm-ai-change-pathutils.js','tm-ai-change-army.js','tm-ai-change-narrative.js',
  'generated/tm-ai-change-applier.bundle.js','tm-ai-apply-deaths.js','tm-endturn-apply.js'],
  after:['tm-referee-writes.js','tm-referee-write-public-ledger.js'],
  globals:{SettlementPipeline:{register(){}},addEB(){throw Error('不得旁发');},_dbg(){},escHtml:String,getTSText:()=>''}});
 c.GM={turn:7,chars:[],armies:[],classes:[],parties:[],facs:[{id:'e',name:'东',isPlayer:true}],
  _courtRecords:[publicRecord()],_courtResolutions:[resolution(),{...resolution(),sourceCourtId:'old',id:'cr_1_1',turn:1,topic:'旧案'}],
  evtLog:[],currentIssues:[],_turnReport:[],guoku:{money:100}};
 c.P.conf={};c.P.playerInfo={factionId:'e',factionName:'东'};c.buildIndices();return c;
}
function snap(c){const v=plain(c.GM);delete v._indices;return JSON.stringify(v);}
function reject(r){A.equal(r.ok,false,JSON.stringify(r));A.ok(!r.changed);}
function tests(){
 const c=fixture(),g=c.GM,d=use(c),e=g._courtResolutions[0];
 A.ok(d.read().text.includes('复核仓册'));
 const r=d.act(row); A.ok(r.ok,JSON.stringify(r));
 A.deepEqual(plain(e),{...resolution(),status:'stalled',lastUpdateTurn:7,followupNote:row.note});
 A.equal(g._courtResolutions[1].status,'pending');A.equal(g.evtLog.length,0);
 A.equal(d.w.book.size(),1);reject(d.act(row));
 g.turn=8;const fresh=use(c);A.ok(fresh.read().text.includes(row.note));reject(fresh.act(row));
 g.turn=9;A.equal(fresh.read(),null);
 for(const edit of [
  (e,g)=>g._courtResolutions.push({...e,topic:'追加'}),(e,g)=>g._courtResolutions.push({...e,id:'cr_4_4'}),
  (e,g)=>delete g._courtRecords,(e,g)=>g._courtRecords.push({...g._courtRecords[0]}),
  (e,g)=>delete e.sourceCourtId,(e,g)=>g._courtRecords[0]._secret=true,
  (e,g)=>g._courtRecords[0].decisions[0].approved='false',(e,g)=>g._courtRecords[0].decisions[0].action='hold',
  (e,g)=>g._courtRecords[0].adopted[0].content+='改议',(e,g)=>g._courtRecords[0].decisions[0].title='同名另议',
  (e,g)=>g._courtRecords[0].targetTurn++, (e,g)=>g._courtRecords[0].hidden=true,
  (e,g)=>g.currentIssues.push(e),(e,g)=>{g._courtResolutions={0:e};},
  (e,g)=>g.turn=4,(e,g)=>g.turn=9,(e,g,c)=>c.P.conf.courtResolutionMaxAge=3,
  (e,g,c)=>c.P.conf.courtResolutionMaxAge='5',e=>e.turn=5,e=>e.status='resolved',
  e=>e.adoptedByEmperor=false,e=>e.forum='密议',e=>e.hidden=true,e=>e.private=true,
  e=>e.requiredActions=[{}],e=>e.followupNote='他项',e=>e.lastUpdateTurn=4,e=>e.topic='',
  (e,g)=>{for(let i=0;i<6;i++)g._courtResolutions.push({...e,id:'cr_5_'+i,turn:5,topic:'他项'+i});}
 ]){
  const c=fixture(),g=c.GM,d=use(c);edit(g._courtResolutions[0],g,c);const old=snap(c);
  A.equal(d.read(),null);reject(d.act(row));A.equal(snap(c),old);A.equal(d.w.book.size(),0);
 }
 for(const bad of [{status:'resolved'},{topic:'核对乡仓'},{note:' '},{note:'太'.repeat(81)},{note:'<br>'},{resolution:'核对乡仓'}]){
  const c=fixture(),d=use(c),s=snap(c);d.read();reject(d.act({...row,...bad}));A.equal(snap(c),s);
 }
 const x=fixture(),v=use(x);v.read();x.GM._courtResolutions[0].requiredActions=['已另派勘查'];const prior=snap(x);
 reject(v.act(row));A.equal(snap(x),prior);
 const single={_strictValidation:true,_landCourtStall:true,court_resolution_feedback:[{...row,expected:'stale'}]};
 for(const p of [single,{...single,changes:[]},{...single,court_resolution_feedback:[row,row]}]){
  reject(x.applyAITurnChanges(p));A.equal(snap(x),prior);
 }
 for(const corrupt of [(old,...a)=>true,(old,...a)=>{old(...a);throw Error('中断');},
  (old,e,fb,silent,g)=>{old(e,fb,silent);g._courtResolutions[1].status='lapsed';},
  (old,e,fb,silent,g)=>{old(e,fb,silent);g._courtRecords[0].adopted[0].author='换人';},
  (old,e,fb,silent,g)=>{old(e,fb,silent);g.guoku.money=20;}]){
  const c=fixture(),d=use(c),api=c.TM.Endturn.AI.apply,old=api.landCourtFeedback;
  d.read();const s=snap(c);api.landCourtFeedback=(...a)=>corrupt(old,...a,c.GM);
  reject(d.act(row));A.equal(snap(c),s);A.equal(d.w.book.size(),0);api.landCourtFeedback=old;
  A.ok(d.read());A.ok(d.act(row).ok);
 }
 console.log('PASS 朝议首报、末六、承办与原题、出期、混批、旁账、假成功与中断回滚');
}
// 按真正的 subcall1q→writeBack 路径制上一回合决议，不靠手填投影。

const issueRow={issue:'issue_999888_42',analysis:'或有重抄之误，宜先核对各里底册'};
function issue(){return {id:issueRow.issue,title:'乡仓异数',description:'乡册与仓册所记不合。',category:'民情',status:'pending',
 raisedTurn:4,raisedDate:'天启四年',sourceType:'ai_analysis',authorityLevel:'ai_analysis',confidence:0.4,
 evidenceRefs:[],basisRefs:[],generatedBy:'sc1.current_issues_update',factStatus:'advisory_unverified'};}
function issueFixture(){
 const c=fixture();c.GM.currentIssues=[issue(),{id:'other',title:'另议',status:'pending',choices:[{text:'议'}]}];c.GM._memEdges=[];
 return [c,use(c,'issueAnalysis',issueRow.issue)];
}
function issueTests(){
 const [c,d]=issueFixture(),g=c.GM,e=g.currentIssues[0];A.ok(d.read());
 const gov=c.TM.MemoryIssueGovernance,repeat={action:'add',title:e.title,category:e.category,description:e.description};
 A.equal(gov.repeatedBrief(g,repeat),true);
 const r=d.act(issueRow);A.ok(r.ok,JSON.stringify(r));
 A.equal(gov.repeatedBrief(g,repeat),true);
 A.equal(gov.repeatedBrief(g,{...repeat,evidenceRefs:['新凭']}),false);
 A.deepEqual(plain(e),{...issue(),_refereeAnalysis:{issue:e.id,title:e.title,description:e.description,turn:g.turn,text:issueRow.analysis}});
 A.ok(c.TM.MemoryIssueGovernance.describe(g,e).includes(issueRow.analysis));A.equal(g._memEdges.length,0);
 A.equal(d.w.book.size(),1);reject(d.act(issueRow));g.turn++;const next=use(c,'issueAnalysis',issueRow.issue);
 A.ok(next.read().text.includes('未核续析'));reject(next.act({...issueRow,analysis:'另补旁证'}));
 const normal={action:'update',id:e.id,description:'复查已毕，仍待实核。'};
 c.TM.Endturn.AI.apply.landIssueUpdate(e,normal,gov.normalizeIssueUpdate(normal,g,e));
 A.equal(e.description,normal.description);A.equal(gov.describe(g,e).includes(issueRow.analysis),false);
 const reread=use(c,'issueAnalysis',e.id);A.ok(reread.read());reject(reread.act(issueRow));
 for(const alter of [e=>e.status='resolved',e=>e.resolvedTurn=2,e=>e.isOpening=true,e=>e._spyReport=true,
  e=>e._info=true,e=>e.choices=[{text:'玩家自决'}],e=>e.generatedBy='sc1',e=>e.sourceType='event',
  e=>e.factStatus='verified_fact',e=>e.authorityLevel='official',e=>e.allocatedTo='tinyi',e=>e.secret=true,
  e=>e.evidenceRefs=['卷一'],e=>e.basisRefs=['卷二'],e=>e.confidence=0.46,e=>e.raisedTurn=7,
  (e,g)=>g.currentIssues.push({...e,title:'他项'}),(e,g)=>g.events=[e],(e,g)=>g.currentIssues[1].title=e.title,
  (e,g,c)=>c.TM.MemoryIssueGovernance.createIssueResolutionEdge(g,e.id,'other',g.turn),
  (e,g,c)=>c.TM.MemoryIssueGovernance.recordIssueEdge(g,{type:'contradicts',src:e.id,dst:'other'})
 ]){
  const [c,d]=issueFixture(),g=c.GM;alter(g.currentIssues[0],g,c);const old=snap(c);
  A.equal(d.read(),null);reject(d.act(issueRow));A.equal(snap(c),old);
 }
 for(const bad of [{status:'resolved'},{title:'换题'},{action:'resolve'},{evidenceRefs:['旁证']},{analysis:'【据账核对】已办'},
  {analysis:issue().description},{analysis:'太'.repeat(121)}]){
  const [c,d]=issueFixture(),s=snap(c);d.read();reject(d.act({...issueRow,...bad}));A.equal(snap(c),s);
 }
 const [x,v]=issueFixture();v.read();x.GM.currentIssues[0].confidence=0.3;const prior=snap(x);reject(v.act(issueRow));A.equal(snap(x),prior);
 const direct={_strictValidation:true,_landIssueAnalysis:true,current_issues_update:[{...issueRow,expected:'stale'}]};
 for(const p of [direct,{...direct,changes:[]},{...direct,current_issues_update:[issueRow,issueRow]}]){
  reject(x.applyAITurnChanges(p));A.equal(snap(x),prior);
 }
 for(const corrupt of [(old,...a)=>true,(old,...a)=>{old(...a);throw Error('中断');},
  (old,e,iu,meta,n,g)=>{old(e,iu,meta,n);g._memEdges.push({});},(old,e,iu,meta,n,g)=>{old(e,iu,meta,n);e.confidence=0.42;}]){
  const [c,d]=issueFixture(),api=c.TM.Endturn.AI.apply,old=api.landIssueUpdate;
  d.read();const s=snap(c);api.landIssueUpdate=(...a)=>corrupt(old,...a,c.GM);
  reject(d.act(issueRow));A.equal(snap(c),s);A.equal(d.w.book.size(),0);api.landIssueUpdate=old;
  A.ok(d.read());A.ok(d.act(issueRow).ok);
 }
 console.log('PASS 要务保原文续析、据账核对与旧报分列、密项/选项/已核拒写及异常回滚');
}

async function issued(approve=true){
 const G=require('./verify-writeback-golden'),c=G.buildSandbox();G.installCommonStubs(c,[],[]);
 const g=c.GM=G.makeBaseGM();g.turn=4;g._courtResolutions=[];g._courtRecords=[publicRecord()];
 g._turnAiResults={subcall1q:{collective_resolutions:[{topic:'核对乡仓',forum:'常朝',decision:'复核仓册',source_court_id:g._courtRecords[0].id,adopted_by_emperor:approve,required_actions:['复核仓册']}]}};
 const sc1=G.makeP1();sc1.court_resolution_feedback=[];
 sc1.current_issues_update=[{action:'add',title:issue().title,category:'民情',description:issue().description}];
 await c.TM.Endturn.AI.apply.writeBack({input:{},prompt:{sc:{}},subcalls:{},results:{sc1},apply:{},followup:{},record:{},meta:{errors:[],warnings:[],timing:{},retries:{}}});
 if(approve!==true){
  const unverified=plain(g._courtResolutions[0]);A.equal(unverified.adoptedByEmperor,true);A.equal(unverified.sourceCourtId,undefined);
  const old=fixture();old.GM._courtResolutions=[unverified];A.equal(use(old).read(),null);return;
 }
 A.deepEqual(plain(g._courtResolutions),[resolution()]);
 const brief=g.currentIssues.find(e=>e.title===issue().title);A.ok(brief);
 A.equal(brief.factStatus,'advisory_unverified');A.equal(brief.generatedBy,'sc1.current_issues_update');
 return {records:plain(g._courtRecords),court:plain(g._courtResolutions),brief:plain(brief)};
}
async function live(){
 const source=await issued(),B=require('./smoke-start-game-data-integrity'),c=B.loadGame();
 c.P.ai.key=c.P.ai.url=c.P.ai.model='';c.fetch=async()=>{throw Error('no network');};
 if(c.TM_SaveDB){c.TM_SaveDB.save=async()=>true;c.TM_SaveDB.listChronicleRecords=async()=>[];}
 try{
  A.ok(B.attachTianqiMap(c));c.doActualStart('sc-tianqi7-1627');
  for(let i=0;i<180&&!c.__entered;i++)await new Promise(r=>setTimeout(r,30));A.ok(c.__entered);
  c.GM.turn=5;c.GM._courtRecords=source.records;c.GM._courtResolutions=source.court;
  c.GM.currentIssues=c.GM.currentIssues||[];c.GM.currentIssues.push(source.brief);
  const action={...issueRow,issue:source.brief.id},i=use(c,'issueAnalysis',action.issue);
  A.ok(i.read(),c.TM.Referee.IssueAnalysis.view(action.issue).error);
  const res=i.act(action);A.ok(res.ok,JSON.stringify(res));
  A.ok(c._renderIssueCard(source.brief).includes(action.analysis));
  const d=use(c);A.ok(d.read(),c.TM.Referee.CourtStall.view(row.resolution).error);
  const r=d.act(row);A.ok(r.ok,JSON.stringify(r));
  const gov=c.TM.MemoryIssueGovernance,ordinary={action:'update',id:action.issue,description:'后报补正原文。'};
  A.equal(gov.repeatedBrief(c.GM,{action:'add',title:issue().title,category:issue().category,description:issue().description}),true);
  c.TM.Endturn.AI.apply.landIssueUpdate(source.brief,ordinary,gov.normalizeIssueUpdate(ordinary,c.GM,source.brief));
  const save=plain(c._buildSaveState({format:'idb',detach:true}));
  await c.fullLoadGame({gameState:save},{source:'referee-court-stall'});
  const again=use(c,'issueAnalysis',action.issue);
  A.ok(again.read().text.includes(ordinary.description));reject(again.act(action));
  const brief=c.GM.currentIssues.find(v=>v.id===action.issue);A.equal(brief._refereeAnalysis.text,action.analysis);A.equal(c._renderIssueCard(brief).includes(action.analysis),false);
  A.equal(brief.factStatus,'advisory_unverified');A.equal(brief.confidence,0.4);
  const next=use(c);A.ok(next.read().text.includes(row.note));reject(next.act(row));
  A.equal(c.GM._courtResolutions[0].lastUpdateTurn,5);A.equal(c.GM._courtResolutions[0].turn,4);
  console.log('PASS 原回写落朝议→天启回填上期决议夹具→首报梗阻→正式存读不重报');
 }finally{B.stop();}
}
(async()=>{if(!process.argv.includes('--live')){tests();issueTests();await issued();await issued('false');}if(!process.argv.includes('--tiny'))await live();process.exit(0);})().catch(e=>{console.error((e.stack||String(e)).slice(0,660));process.exit(1);});
