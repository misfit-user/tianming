'use strict';
// Real NewUI components and native kernels in a small isolated world.
// Only view/paint, dense world construction, fixture database and model replies are replaced.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const esbuild=require('esbuild'),{parse}=require('acorn');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const root=path.join(__dirname,'..'),noop=()=>{};
const catalogue=JSON.parse(fs.readFileSync(path.resolve(root,'../scenarios/天启七年·九月（官方）.json'),'utf8').replace(/^\uFEFF/,''));
const {keju:originalRules}=catalogue;
const edict='诏准下科取士名额由350人调至370人。',task='核查乡学名册。',fact='每科取士名额 350 → 370，尚未开科。';
const plain=x=>JSON.parse(JSON.stringify(x)),txt=x=>JSON.stringify(x);
const reply=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const byId=(x,k)=>x._edictTracker?.find(y=>y.id===k);
const safeCopy=(x,withLetters=true)=>JSON.stringify([x.guoku,x.neitang,withLetters?x.letters:null,x._publicTreasuryTransfers]);
const groupText='谨问南京秋日诸君安好。',personalText='一对一原拟稿，不随群函发送。';
function h(tag,props,...children){
 if(!props||typeof props!=='object'||Array.isArray(props)||props.tag){children.unshift(props);props={};}
 const n={tag,props,hidden:props.hidden===true,addEventListener:noop,style:{},dataset:{},value:'',focus:noop,scrollIntoView:noop,options:[],
  querySelector(sel){return find(this,x=>x!==n&&(x.tag===sel||x.tag.startsWith(sel+'.')))[0]||null;},
  append(...rows){this.children.push(...rows);},replaceChildren(...rows){replaceChildren(this,...rows);},
  classList:{add:noop,remove:noop,toggle:noop},setAttribute:noop};
 replaceChildren(n,...children);return n;
}
function replaceChildren(node,...children){
 node.children=children.flat(Infinity).filter(x=>x!=null&&x!==false);
 node.textContent=node.children.filter(x=>typeof x==='string').join('');
}
function find(node,fn){
 if(!node||typeof node!=='object')return [];
 return [...(fn(node)?[node]:[]),...(node.children||[]).flatMap(x=>find(x,fn))];
}
const node=(s,tag,text)=>find(s.opts.content,n=>n.tag===tag&&(!text||text.test(n.textContent)))[0];
const accept=s=>s.opts.actions[0].onclick({close:s.close});
function ports(){
 const sheets=[];
 return {sheets,h,replaceChildren,
  cover:()=>({painted:Promise.resolve(),done:noop}),
  qianzi:(rows,{value='',onchange=noop}={})=>({tag:'select',rows,getValue:()=>value,setValue:v=>{value=v;},
   choose(v){assert(rows.some(x=>x.value===v));value=v;onchange();},children:[]}),
  zhou:()=>h('div'),loadFonts:async()=>{},closeScrolls:noop,yapai:()=>h('button.q-yapai'),
  faceDot:()=>null,
  juan(opts){
   const o={opts,reason:null,get closing(){return this.reason!==null;},close(why){
    if(o.closing)return;o.reason=why;opts.onClosing?.(why);o.finish(why);
   }};
   o.closed=new Promise(r=>{o.finish=r;});sheets.push(o);return o;
  }};
}
let bundled;
async function ui(c,views){
 const {outputFiles}=await (bundled||=esbuild.build({
  stdin:{contents:"export { game } from './ui/adapter/game.js'; export { openRehearsalTurn } from './ui/screens/referee-rehearsal.js'; export { openSaves } from './ui/screens/saves.js'; export { createAudience } from './ui/screens/audience.js'; export { createTitle } from './ui/screens/title.js'; export { createEdict } from './ui/screens/edict.js'; export { createDocket } from './ui/screens/docket.js'; export { createIssues } from './ui/screens/issues.js'; export { createLetters } from './ui/screens/letters.js'; export { showWelcome } from './ui/screens/welcome.js'; export { profileOf } from './ui/model/identity.js';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'cjs',
  plugins:[{name:'no-screen-paint',setup(b){
   b.onResolve({filter:/^(?:\.\.\/core\/dom\.js|\.\.\/kit\/index\.js|\.\/loading\.js)$/},a=>
    /\/(?:referee-rehearsal|saves|audience|title|edict|letters|docket|issues|welcome)\.js$/.test(a.importer)?{namespace:'paint',path:a.path}:null);
   b.onLoad({filter:/.*/,namespace:'paint'},a=>({contents:a.path.includes('/dom.')?
    'export const {h,replaceChildren}=uiPorts;':a.path.includes('/loading.')?
    'export const {cover}=uiPorts;':'export const {juan,qianzi,zhou,loadFonts,closeScrolls,yapai,faceDot}=uiPorts;'}));
  }}]
 }));
 const module={exports:{}};
 const install=vm.runInContext('(function(module,uiPorts){'+outputFiles[0].text+'\n})',c,{filename:'native-player-ui-bundle'});
 install(module,views);
 return module.exports;
}
async function setup({fromTitle=false,chapter=catalogue}={}){
 const w=await enter({partial:'player-composite',...(fromTitle?{startInMenu:true,scenario:chapter.id}:{})}),{c,game:g}=w;
 for(const f of ['tm-tax-policy','tm-imperial-orders','tm-qiju-ledger','tm-edict-outcomes','tm-hongyan-edict-ui','tm-referee-write-civic',
   'tm-wendui','tm-referee-write-order','tm-ai-change-pathutils','tm-ai-change-army','tm-ai-change-narrative','generated/tm-ai-change-applier.bundle',
   'tm-patches-start','tm-save-world-validation','tm-save-stable-id-migration'])c.load(f+'.js');
 const issuer=g.chars.find(x=>x.id===g.playerCharacterId);
 const original=fromTitle&&chapter.characters.find(x=>x.name===chapter.playerInfo.characterName.replace(/[（(].*$/,''));
 if(fromTitle){
  assert(original?.id);
  issuer.name=original.name;
  const faction=g.facs.find(x=>x.id==='fa');faction.leader=issuer.name;
  if(chapter!==catalogue){
   issuer.id=original.id;g.playerCharacterId=original.id;g.playerInfo.characterId=original.id;faction.leaderId=original.id;
   Object.assign(c.P.time,{year:chapter.startYear,startMonth:chapter.startMonth,startDay:1});
  }
 }
 Object.assign(g.playerInfo,{characterName:issuer.name,factionName:'甲国',factionLeader:issuer.name,leaderIsPlayer:true,playerRole:'君主'});
 c.P.playerInfo=plain(g.playerInfo);
 c.P.keju=structuredClone(chapter===catalogue?originalRules:chapter.keju||{});
 if(chapter===catalogue)assert.equal(c.P.keju.quotaPerExam,350);
 c.getTSText=()=> '正月';
 c.escHtml ||= String;
 c.ChronicleSystem.deserialize=noop;
 const fields=new Map(['launch','scn-page','bar','bar-btns','G','E','shiji-btn','save-btn','btn-end','edict-polished-text','wd-order-task','wd-order-deadline']
  .map(k=>[k,{value:'',style:{},classList:{add:noop,remove:noop,contains:()=>false}}]));
 c._$=k=>fields.get(k)||null;c.document.getElementById=c._$;
 c.document.head={};c.document.readyState='complete';c.addEventListener=noop;c.URLSearchParams=URLSearchParams;
 // Represent the native hidden editor's real textarea after its HTML is rendered.
 for(const id of ['edict-pol','edict-mil','edict-dip','edict-eco','edict-oth','xinglu-pub'])fields.set(id,{value:''});
 const panel={style:{},classList:{add:noop,remove:noop},dataset:{}};
 Object.defineProperty(panel,'innerHTML',{set(html){
  const ta=html.match(/<textarea id="edict-polished-text"[^>]*>([\s\S]*?)<\/textarea>/);
  if(ta)fields.set('edict-polished-text',{value:ta[1]});else if(fromTitle)fields.delete('edict-polished-text');
 }});
 fields.set('edict-polished',panel);
 Object.assign(c,{performance:global.performance,queueMicrotask,requestIdleCallback:noop,MutationObserver:class{observe(){} disconnect(){}},
  renderOfficeTree:noop,renderBiannian:noop,renderMemorials:noop,renderJishi:noop});
 // Feed the real enterGame lifecycle event through the frontend kernel bridge.
 const hooks=new Map();
 c.GameHooks={on(name,fn){(hooks.get(name)||hooks.set(name,[]).get(name)).push(fn);}};
 c.enterGame=()=>{for(const f of hooks.get('enterGame:after')||[])f();};
 let launches=0;
 if(fromTitle){
  const chosen={id:chapter.id,name:chapter.name,era:chapter.era,role:chapter.role,opening:chapter.opening,
   background:chapter.background,playerInfo:plain(chapter.playerInfo),_lazyOfficial:true,characters:[plain(original)]};
  c.P.scenarios=[chosen,{id:'other-original',name:'他卷（官方）',_lazyOfficial:true}];
  c.findScenarioById=sid=>c.P.scenarios.find(x=>x.id===sid);
  // Real startGame and _tmShowOpeningCeremony are not replaced. The only
  // opening substitution is the dense world builder after explicit seating.
  assert.equal(typeof c.startGame,'function');assert.equal(typeof c._tmShowOpeningCeremony,'function');
  c.doActualStart=(sid,epoch)=>{launches++;w.constructSmallWorld(sid,epoch);c.enterGame();};
 }else{
  c.startGame=()=>{throw Error('whole scenario startup is outside this fixture');};
  c.doActualStart=()=>{throw Error('no whole scenario startup');};
 }
 const views=ports(),surface=await ui(c,views);
 await surface.game.boot();
 return {...w,...surface,world:g,views,fields,launches:()=>launches};
}
function judge(w,e,t,errors){
 let steps,last,serial=0,applied=0,progress=0,history=0;
 w.hook((conv,opt)=>{
  try{
   assert(!txt(conv).includes(groupText)&&!txt(conv).includes(personalText));
   if(opt.id==='referee-chronicle'){
    const r=JSON.parse(conv.messages[0].text).rows;
    assert.deepEqual(r.map(x=>x.fact),[fact]);
    assert.doesNotMatch(conv.messages[0].text,/乡学|甲代表|王承恩|承办自报|已经开科/);
    history++;
    return reply(JSON.stringify({order:r.map(x=>x.id),style:'annal'}));
   }
   if(!steps){
    const ids=[...conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm)].map(x=>x[1]);
    const om=ids.find(x=>x.includes('/order/')),fm=ids.find(x=>x.includes('/face-order/')),faces=ids.filter(x=>x.includes('/facet/'));
    assert(om&&fm&&faces.length===5,'one authentic edict and one face order coexist with the five required facets');
    assert.equal(conv.tools.some(x=>x.name==='settleExamPlaces'),true);
    assert.equal(conv.tools.some(x=>x.name==='orderProgress'),true);
    steps=[
     ['inspectMatter',{matter:om},/取士/],
     ['readPublishedEdict',{matter:om,source:e.id,page:'1'},/原颁行正文.*350.*370/s],
     ['settleExamPlaces',{matter:om,source:e.id},/350 → 370/],
     ['closeMatter',{matter:om,account:'已经开科并录取370人'},/按本件原制度回执|不报已开科/,true],
     ['closeMatter',{matter:om,account:fact},/已结/],
     ['inspectMatter',{matter:fm},/核查乡学名册.*承办自报 0%/],
     ['orderProgress',{matter:fm,actor:t.actorId,side:'fa',order:t.id,degree:'中',reason:'依原差判作本期承办自报'},/0% → 5%，未验收/],
     ['deferMatter',{matter:fm,reason:'只记承办自报，尚未核成'},/原差仍待核实/],
     ...faces.map(matter=>['closeMatter',{matter,account:'本期无事，因本面未见其他可核新账'},/已结/])
    ];
   }
   if(conv.messages.at(-1).role==='tool'){
    const r=conv.messages.at(-1).results[0];
    assert.equal(r.name,last[0]);assert.equal(!!r.isError,!!last[3],r.content);assert.match(r.content,last[2]);
    if(r.name==='settleExamPlaces'&&!r.isError)applied++;
    if(r.name==='orderProgress'&&!r.isError)progress++;
   }
   last=steps.shift();
   return last?reply('',[{name:last[0],input:last[1],id:'composite-'+(++serial)}]):reply('依实账，查册差事尚待核。');
  }catch(e){errors.push(e);throw e;}
 });
 return ()=>[applied,progress,history];
}
function readState(w,x,e,t,quota,before,turn=2,report=5,{independentLetters=false}={}){
 const {c}=w;
 assert.equal(x.turn,turn);assert.equal(c.TM.SimTime.now(x),(turn-1)*30);
 assert.equal(quota.quotaPerExam,370);
 assert(!quota.currentExam&&!quota.currentEnke&&!x._kejuPendingAssignment?.length);
 assert.equal(safeCopy(x,!independentLetters),before,'neither the quota nor the report implies any money movement; independent mail is verified separately');
 const a=byId(x,e.id),row=c.TM.ImperialOrders.all(x).find(v=>v.c.id===t.id)?.c;
 assert.equal(a.status,'completed');assert.equal(a.outcomes.length,1);
 const r=a.outcomes[0];
 assert.equal(r.edictId,e.id);assert.equal(r.source,'exam-places-ledger');
 assert.deepEqual([r.effects[0].ref,r.effects[0].before,r.effects[0].after],[e.id+':exam-places',350,370]);
 assert.equal(row.progress,report);assert.equal(row.verificationStatus,'pending');assert.equal(row.dueDay,90);
 assert(!row.playerAcceptance&&!row.lastReportId);assert.equal(x._imperialReports?.length||0,0);
 assert.equal(x.edicts.find(y=>y.id===e.id).text,edict);
 assert.doesNotMatch(txt(x.shijiHistory),/350|370|乡学|已经开科|甲代表|王承恩|承办自报/);
}
async function until(read,description){
 for(let i=0;i<100;i++){const seen=read();if(seen)return seen;await tick();}
 throw Error(description+' did not reach expected state');
}
async function combined(abort=false){
 const w=await setup(),{c,world:g,game,openRehearsalTurn,openSaves,views,fields,db}=w,s=views.sheets;
 assert.equal(game.keju.overview().quota,350);
 game.edict.applyPolished(edict,'replace');
 const e=g.edicts.at(-1);assert(e._examPlacesOrigin);assert(!byId(g,e.id));
 assert(g.qijuHistory.find(q=>q._edictRef===e.id).content.endsWith(edict));
 g.wenduiTarget='甲代表';fields.get('wd-order-task').value=task;fields.get('wd-order-deadline').value='3';
 assert.equal(c._wdDoDirectOrder(),true);
 const t=c.TM.ImperialOrders.all(g)[0].c;assert.equal(t.task,task);assert.equal(t.progress,0);
 const before=safeCopy(g),failures=[],counts=judge(w,e,t,failures),publicPages=[];
 let refreshes=0,advanced=0;
 const off=game.on('game:advanced',()=>++advanced);
 assert(openRehearsalTurn(game,()=>++refreshes,i=>publicPages.push(plain(game.select.annal(i)))));
 const confirm=s.at(-1);assert.equal(confirm.opts.actions[0].label,'确认预演本回合');
 assert.equal(g.turn,1);assert.equal(w.asks(),0);assert.equal(await db.api.load('autosave'),null);
 const disk=[...w.worldBooks.backings.values()][0];
 if(abort)disk.options.holdWrites=true;
 const started=accept(confirm);await accept(confirm);
 if(abort){
  const pending=()=>disk.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
  (await until(pending,'native prior-turn checkpoint')).complete();
  const sealing=await until(pending,'native combined two-slot transaction');
  assert.equal(c.P.keju.quotaPerExam,370);assert.equal(c.TM.ImperialOrders.all(g)[0].c.progress,5);
  const staging=s.at(-1);assert.equal(staging.opts.title,'离线裁判预演进行中');
  assert.match(node(staging,'p').textContent,/等待原结算与双槽存档确认/);
  assert.equal(advanced,0);assert(!node(staging,'p.referee-receipt-count'));
  sealing.abort();
 }
 await started;
 if(failures.length)throw failures[0];
 const report=s.at(-1);assert.equal(report.opts.title,'预演回报',w.errors.join('\n'));
 if(abort){
  assert.match(node(report,'p').textContent,/本回合没有提交.*已还原/);
  assert.equal(node(report,'p.referee-receipt-count').hidden,true);
  assert(!node(report,'button',/公开试录/));assert.equal(publicPages.length,0);
  assert.deepEqual(counts(),[1,1,1]);assert.equal(advanced,0);assert.equal(refreshes,1);
  assert.equal(c.GM.turn,1);assert.equal(game.keju.overview().quota,350);
  assert.equal(c.TM.ImperialOrders.all(c.GM)[0].c.progress,0);
  assert.equal(byId(c.GM,e.id),undefined);assert.equal(safeCopy(c.GM),before);
  for(const key of ['autosave','slot_0'])assert.equal(await db.api.load(key),null);
  const pre=(await db.api.load('pre_endturn')).gameState.GM;
  assert.equal(pre.turn,1);assert.equal(pre._savedKeju.quotaPerExam,350);
  assert.equal(c.TM.ImperialOrders.all(pre)[0].c.progress,0);
  assert.equal(w.online(),0);off();return;
 }
 assert.match(node(report,'p').textContent,/核对，并写入预演存档/);
 const count=node(report,'p.referee-receipt-count');
 assert.equal(count.hidden,false);assert.match(count.textContent,/1 条原执行回执/);
 assert.equal(node(report,'p.referee-public-case-result').hidden,true);
 assert.deepEqual(counts(),[1,1,1]);assert.equal(advanced,1);assert.equal(refreshes,1);
 assert.equal(game.keju.overview().quota,370);assert.equal(game.keju.overview().exam,null);
 assert.match(game.edict.archive().find(x=>x.content===edict).feedback,/350 → 370，尚未开科/);
 const line=c._wdCommitBuckets().active.find(x=>x.c.id===t.id);
 assert.match(c._wdCommitRow(line,'active'),/5%/);
 for(const key of ['autosave','slot_0']){
   const saved=(await db.api.load(key)).gameState.GM;
   readState(w,saved,e,t,saved._savedKeju,before);
 }
 readState(w,g,e,t,c.P.keju,before);
 const open=node(report,'button',/查看本回合公开试录/);assert(open);open.props.onclick();
 assert.equal(publicPages.length,1);assert.equal(publicPages[0].turn,1);
 assert.equal(publicPages[0].shilu,w.R.PublicHistory.text);
 assert.doesNotMatch(txt(publicPages),/370|乡学|承办自报/);
 const beforeLoad=w.asks();
 let loaded=0;
 const listing=openSaves({game,inGame:true,onLoaded(){loaded++;}});
 const load=await until(()=>node(listing,'button.q-yapai',/^启封$/),'original saved volume listing');
 const loading=load.props.onclick();
 assert.equal(s.at(-1).opts.title,'启封此卷？');await accept(s.at(-1));await loading;
 assert.equal(loaded,1,w.errors.join('\n'));assert.equal(listing.reason,'ok');
 assert.notEqual(c.GM,g);assert.notEqual(c.GM._timelineId,g._timelineId);
 readState(w,c.GM,e,t,c.P.keju,before);
 assert.equal(game.keju.overview().quota,370);
 assert.equal(w.asks(),beforeLoad);assert.equal(w.online(),0);assert.equal(advanced,1);
 await savedOrderAfterOpening(w,t,beforeLoad);
 assert(openRehearsalTurn(game));const retired=s.at(-1);
 assert.equal(retired.opts.actions.length,0);
 assert(node(retired,'p',/预演资格已结束/));off();
}
async function savedOrderAfterOpening(w,t,asked){
 const {c,game,createAudience,profileOf,openSaves,views}=w;
 let summoned=0,spent=0;
 c.openWenduiModal=()=>{summoned++;throw Error('the reader must not open an audience');};
 c._spendEnergy=()=>{spent++;return false;};
 c.GM.wenduiTarget=null;
 c.GM._capital='京城';
 c.GM.chars.find(a=>a.id===t.actorId).location='远州';
 const g=c.GM,view=game.perspective();
 const u=createAudience({root:{append:noop},study:{},game,profile:()=>profileOf(game.perspective())});
 const sheets=views.sheets,b=()=>sheets.at(-1);
 const link=()=>{
   u.openRoster();return node(b(),'button.q-yapai',/^查看本人交办$/);
 };
 const launch=link();
 assert(launch,'an authentic saved task must be reachable from the original roster even when the assignee is away');
 const before=txt([t.id,g._npcCommitments,g.wenduiHistory,g.qijuHistory,g._imperialReports,g.guoku,g.neitang,g.letters,g._pendingNpcLetters,g.turn]);
 launch.props.onclick();
 const orders=b();assert.equal(orders.opts.title,'本人交办');
 assert(node(orders,'p',/核查乡学名册/));assert(node(orders,'p.fb',/承办自报 5%；尚未验收/));
 assert(node(orders,'small',/第 1 回所交 · 尚余60日/));
 assert.equal(g.wenduiTarget,null);assert.equal(summoned,0);assert.equal(spent,0);
 assert.equal(txt([t.id,g._npcCommitments,g.wenduiHistory,g.qijuHistory,g._imperialReports,g.guoku,g.neitang,g.letters,g._pendingNpcLetters,g.turn]),before);
 assert.equal(w.asks(),asked);assert.equal(w.online(),0);assert.equal(game.refereeTrial.request().ready,false);
 game.observe(t.actorId);
 assert.equal(orders.reason,'changed');assert.equal(orders.opts.content.children.length,0);
 assert.equal(game.audience.ownFaceOrders(game.perspective()).length,0);assert(!link());
 const after=sheets.length;launch.props.onclick();assert.equal(sheets.length,after);
 game.stopObserving();
 const oldUnopened=link(),oldRoster=b();assert(oldUnopened);
 game.observe(t.actorId);assert.equal(oldRoster.reason,'changed');
 game.stopObserving();const reopened=sheets.length;
 oldUnopened.props.onclick();assert.equal(sheets.length,reopened,'view change invalidates the unopened original roster link even after return');
 const q=g.qijuHistory.find(x=>x.taskId===t.id),h=g.wenduiHistory['甲代表'].find(x=>x.taskId===t.id),c0=c.TM.ImperialOrders.all(g)[0].c;
 const scope=(o,key,next)=>{
   const old=o[key];o[key]=next;
   try{assert.equal(game.audience.ownFaceOrders(view).length,0,key);}
   finally{if(old===undefined)delete o[key];else o[key]=old;}
 };
 scope(q,'visibility','private');
 scope(h,'screened',true);
 scope(c0,'audience','household');
 scope(c0.sourceRefs[0],'audience','private');
 scope(g,'_endTurnCommitPending',true);
 scope(q,'_refereeFaceOrder',null);
 scope(g,'_campaignId','other-game');
 scope(g,'playerCharacterId',t.actorId);
 scope(c0,'task','不是上次发下的任务');
 g.qijuHistory.push({...q});assert.equal(game.audience.ownFaceOrders(view).length,0);g.qijuHistory.pop();
 assert.equal(game.audience.ownFaceOrders(view).length,1);
 // Save this child through the original manager, then explicitly open that
 // new slot via the same NewUI archive: past documents survive two real loads,
 // but the first trial ticket and original host timeline still don't.
 assert.equal(await game.saves.save('续阅交办测试卷',{slot:1}),true,w.errors.join('\n'));
 const box=openSaves({game,inGame:true,onLoaded:noop});
 const reopen=await until(()=>find(box.opts.content,x=>x.tag==='div.sv-card')
   .map(x=>({name:find(x,n=>n.tag==='h4')[0]?.textContent,button:find(x,n=>n.tag==='button.q-yapai'&&n.textContent==='启封')[0]}))
   .find(x=>x.name==='续阅交办测试卷')?.button,'same player saved child volume');
 const read=reopen.props.onclick();assert.equal(views.sheets.at(-1).opts.title,'启封此卷？');
 await accept(views.sheets.at(-1));await read;assert.equal(box.reason,'ok',w.errors.join('\n'));
 assert.notEqual(c.GM,g);assert.equal(c.GM._parentTimelineId,g._timelineId);
 assert.equal(c.GM.turn,g.turn);assert.equal(w.asks(),asked);
 assert.equal(game.audience.ownFaceOrders(game.perspective())[0].task,task);
 assert.equal(game.refereeTrial.request().ready,false);
}
async function unresolvedPublication(corrupt=false){
 const w=await setup(),{c,world:g,game,openRehearsalTurn,db,views}=w;
 // Two verified original publications, on different turns. No test docket or
 // tracker is pre-populated, and the old text has no game executor.
 const oldText='州县校订旧桥图记，照原卷收存，不据此开工或拨银。';
 const falseAccount='旧桥已修成，并足额拨银八千两';
 game.edict.applyPolished(oldText,'replace');
 const old=g.edicts.at(-1),before=safeCopy(g),testErrors=[];
 assert.equal(old.status,'promulgated');assert(!byId(g,old.id));
 let queue,last,callNo=0,days=0;
 const heard=[];
 const originalId=(all,ref)=>all.find(x=>x.endsWith(encodeURIComponent('edictTracker:'+ref)));
 const hear=(candidate=null,rejectStory=false)=>{
  queue=null;last=null;
  w.hook((conv,opt)=>{
   try{
    if(opt.id==='referee-chronicle'){
     const rows=JSON.parse(conv.messages[0].text).rows;
     assert.deepEqual(rows.map(x=>x.fact),candidate?[fact]:[]);
     assert.doesNotMatch(conv.messages[0].text,/旧桥|八千两/);
     heard.push(rows.length);
     return reply(JSON.stringify({order:rows.map(x=>x.id),style:'annal'}));
    }
    if(!queue){
     const ids=[...conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm)].map(x=>x[1]);
     const pending=originalId(ids,old.id);
     assert(pending,conv.messages[0].text);
     assert.equal(ids.filter(x=>x.includes('/order/')).length,candidate?2:1);
     assert.equal(conv.tools.some(x=>x.name==='settleExamPlaces'),!!candidate);
     queue=[['inspectMatter',{matter:pending},/原颁行待回报/],
      ['readPublishedEdict',{matter:pending,source:old.id,page:'1'},/州县校订旧桥图记/]];
     if(candidate){
      const own=originalId(ids,candidate.id);
      assert(own&&own!==pending);
      queue.push(['settleExamPlaces',{matter:pending,source:old.id},/不是本案/,true],
       ['inspectMatter',{matter:own},/取士/],
       ['readPublishedEdict',{matter:own,source:candidate.id,page:'1'},/350.*370/s],
       ['settleExamPlaces',{matter:own,source:candidate.id},/350 → 370/],
       ['closeMatter',{matter:own,account:fact},/已结/]);
     }
     if(rejectStory)queue.push(
      ...[1,2,3].map(n=>['closeMatter',{matter:pending,account:falseAccount},n<3?/只供调卷/:/标未成.*只供调卷/,true]));
     else queue.push(['deferMatter',{matter:pending,reason:'未有原卷回报，仍待查'},/留案/]);
     queue.push(...ids.filter(x=>x.includes('/facet/')).map(matter=>
      ['closeMatter',{matter,account:'本期无事，因本面没有可核新实账'},/已结/]));
    }
    if(conv.messages.at(-1).role==='tool'){
     const r=conv.messages.at(-1).results[0];
     assert.equal(r.name,last[0]);assert.equal(!!r.isError,!!last[3],r.content);assert.match(r.content,last[2]);
    }
    last=queue.shift();
    return last?reply('',[{name:last[0],input:last[1],id:'published-pending-'+(++callNo)}]):reply('按实账收束原卷。');
   }catch(e){testErrors.push(e);throw e;}
  });
 };
 const takeTurn=async()=>{
  assert(openRehearsalTurn(game,()=>days++));
  await accept(views.sheets.at(-1));
  if(testErrors.length)throw testErrors[0];
  const r=views.sheets.at(-1);assert.equal(r.opts.title,'预演回报');
  return r;
 };
 hear();assert.match(node(await takeTurn(),'p').textContent,/写入预演存档/);
 const baseline=plain(byId(g,old.id));
 assert.equal(baseline.status,'pending');assert.equal(baseline.progressPercent,0);assert(!baseline.outcomes);
 assert.equal(g.turn,2);assert.equal(c.TM.SimTime.now(g),30);
 const stored=async()=>Promise.all(['slot_0','autosave'].map(k=>db.api.load(k).then(x=>x.gameState.GM)));
 const prior=await stored();
 game.edict.applyPolished(edict,'replace');
 const newOrder=g.edicts.at(-1);
 assert.equal(newOrder.turn,2);assert(newOrder._examPlacesOrigin);
 if(corrupt){
  const settle=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
   const r=await settle(...args);
   // This is a genuine unexplained ledger change after the narrator. Only it,
   // not the rejected sentence, should fail the pre-save consistency check.
   byId(g,old.id).feedback='账封前发生的旧号异常';
   return r;
  };
 }
 hear(newOrder,true);
 const report=await takeTurn();
 assert.deepEqual(heard,[0,1],w.errors.join('\n'));
 if(corrupt){
  assert.match(node(report,'p').textContent,/本回合没有提交.*已还原/);
  assert.match(w.errors.join('\n'),/待回报原诏.*封盘/);
  assert.equal(node(report,'p.referee-receipt-count').hidden,true);
  assert.equal(c.GM.turn,2);assert.equal(c.TM.SimTime.now(c.GM),30);
  assert.deepEqual(plain(byId(c.GM,old.id)),baseline);
  assert.equal(c.P.keju.quotaPerExam,350);assert(!byId(c.GM,newOrder.id));
  assert.deepEqual(await stored(),prior);
 }else{
  assert.match(node(report,'p').textContent,/写入预演存档/);
  assert.match(node(report,'p.referee-receipt-count').textContent,/1 条原执行回执/);
  assert(node(report,'p.referee-public-case-result').hidden,'an unresolved decree is not a player repair or a failed public effect');
  const view=()=>game.edict.archive().find(x=>x.content===oldText);
  assert.equal(view().status,'待办');assert.equal(view().feedback,'');assert.equal(view().progress,0);
  function world(saved,turn,quota){
   assert.equal(saved.turn,turn);assert.equal(c.TM.SimTime.now(saved),(turn-1)*30);
   assert.equal(quota,370);assert.equal(safeCopy(saved),before);
   assert.deepEqual(plain(byId(saved,old.id)),baseline);
   assert.equal(byId(saved,newOrder.id).outcomes.length,1);
   assert.equal(byId(saved,newOrder.id).outcomes[0].effects[0].ref,newOrder.id+':exam-places');
   assert.doesNotMatch(txt(saved.shijiHistory),/旧桥|八千两|370/);
  }
  world(g,3,c.P.keju.quotaPerExam);
  for(const x of await stored())world(x,3,x._savedKeju.quotaPerExam);
  // Next round: the original is still inspectable, and the completed decree
  // has no remaining write tool or opportunity for duplicate application.
  hear();assert.match(node(await takeTurn(),'p').textContent,/写入预演存档/);
  assert.deepEqual(heard,[0,1,0]);assert.equal(days,3);assert.equal(view().status,'待办');
  for(const x of await stored())world(x,4,x._savedKeju.quotaPerExam);
 }
 assert.equal(w.online(),0);
}
async function publishFromOpening(w,remain=[]){
 const {game,views,createEdict,profileOf,world:g,c}=w,canvas=h('main');
 let broadClear=0;
 c.TMPhase8FormalBridge={clearEdictDrafts(){broadClear++;}};
 const screen=createEdict({root:canvas,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},game,profile:()=>profileOf(game.perspective())});
 await screen.open();
 const textarea=find(canvas,n=>n.tag==='textarea.ed-ta'&&n.props['aria-label']==='政令')[0];
 const prepare=find(canvas,n=>n.tag==='button.slip')[0];
 const preview=async()=>{
  await prepare.props.onclick();
  const sheet=views.sheets.at(-1);
  const doc=node(sheet,'textarea.ed-polished');
  assert(doc,'native offline editor produces a real pre-publication sheet');
  assert.equal(doc.value,'【政令】'+edict,'no-key original fallback, not an injected model result');
  doc.value=edict; // Exact authored document before explicit enactment.
  return sheet;
 };
 textarea.value=edict;textarea.props.oninput();
 assert.deepEqual(plain(game.refereeTrial.request().draftKinds),['order',...remain]);
 const hand=await preview();
 hand.opts.actions.find(a=>a.label==='入档').onclick({close:hand.close});
 assert.equal(g.edicts.length,1);assert.equal(g.edicts[0].status,'draft');
 assert.equal(textarea.value,edict);assert.equal(game.edict.draft().political,edict);
 assert.deepEqual(plain(game.refereeTrial.request().draftKinds),['order',...remain]);
 const enact=sheet=>sheet.opts.actions.find(a=>a.label==='颁行').onclick({close:sheet.close});
 const refused=await preview();
 node(refused,'textarea.ed-polished').value='   ';enact(refused);
 assert.equal(refused.closing,false,'native refusal is not visible publication success');
 assert.equal(g.edicts.length,1);assert.equal(game.edict.draft().political,edict);refused.close('close');
 const stale=await preview();
 textarea.value=edict+'此句仍拟。';textarea.props.oninput();enact(stale);
 assert.equal(stale.closing,false);assert.equal(g.edicts.length,1);
 assert.equal(game.edict.draft().political,edict+'此句仍拟。');stale.close('close');
 textarea.value=edict;textarea.props.oninput();
 const conduct=find(canvas,n=>n.tag==='textarea.ed-conduct')[0];
 conduct.value='此为另拟行止。';conduct.props.oninput();
 const seal=await preview();enact(seal);
 const e=g.edicts.at(-1);assert(e._examPlacesOrigin);assert(!byId(g,e.id));
 assert.equal(e.status,'promulgated');assert.equal(g.edicts.filter(a=>a.status==='promulgated').length,1);
 assert.equal(game.edict.draft().xinglu,conduct.value);assert.equal(conduct.value,'此为另拟行止。');
 assert.deepEqual(plain(game.refereeTrial.request().draftKinds),['conduct',...remain]);
 enact(seal);assert.equal(g.edicts.length,2,'the consumed preview cannot publish twice');
 conduct.value='';conduct.props.oninput();
 // The independent draft survives; normally clearing it leaves no hidden copy.
 assert.equal(w.fields.get('xinglu-pub').value,'');
 const after=game.refereeTrial.request();
 assert.equal(after.ready,remain.length===0,'a genuinely enacted decree is not an unsubmitted draft');
 assert.deepEqual(plain(after.draftKinds||[]),remain);
 assert.equal(game.edict.draft().political,'');assert.equal(textarea.value,'');
 assert(g.qijuHistory.some(q=>q._edictRef===e.id&&q.content.endsWith(edict)));
 assert.equal(game.edict.promulgated().length,1);assert.equal(w.c.P.keju.quotaPerExam,350);
 assert.equal(broadClear,0,'the offline polish must not call the old broad draft clear');
 delete c.TMPhase8FormalBridge;
 await screen.close();
 assert.equal(w.asks(),0);assert.equal(w.online(),0);
 async function readArchive(){
  await screen.open();
  const archive=find(canvas,n=>n.tag==='button.q-yapai')[0];assert(archive);
  archive.props.onclick();
  const book=views.sheets.at(-1),rows=find(book.opts.content,n=>n.tag==='article');
  assert.equal(rows.length,1,'the archive lists the real enacted document once, not the candidate draft');
  assert(node(book,'p',/^诏准下科取士名额由350人调至370人。$/));
  assert(node(book,'p.fb',/350 → 370，尚未开科/));
  book.close('ok');
  await screen.close();
 }
 return {e,readArchive};
}
async function writeLettersFromOpening(w,{keepPersonal=false,urgent=false}={}){
 const {game,c,createLetters,profileOf,world:g,B,openRehearsalTurn,views}=w,canvas=h('main');
 const names=['毛一鹭','毕自严'];
 const receivers=names.map(name=>{
  const p=catalogue.characters.find(x=>x.name===name);
  assert(p?.id&&p.location==='南京'&&p.alive!==false);
  return {id:p.id,name:p.name,location:p.location,officialTitle:p.officialTitle,alive:true,faction:'甲国',factionId:'fa'};
 });
 g.chars.push(...receivers);
 g._capital=catalogue.characters.find(x=>x.name===catalogue.playerInfo.characterName).location;
 c._isSameLocation=(x,y)=>x===y;
 let seq=0;
 c.uid=()=> 'first-play-mail-'+(++seq);
 // Real scheduler and letter registration, with all unrelated world systems
 // still absent in this deliberately small official-source fixture.
 const infra=fs.readFileSync(path.join(root,'tm-ai-infra.js'),'utf8');
 const supply=new Set(['SettlementPipeline','SubTickRunner','getCurrentGameDay']);
 const programs=parse(infra,{ecmaVersion:'latest'}).body.filter(d=>
  supply.has(d.id?.name)||d.declarations?.some(x=>supply.has(x.id.name)));
 assert.equal(programs.length,supply.size);
 vm.runInContext(programs.map(d=>infra.slice(d.start,d.end)).join('\n'),c,{filename:'tm-ai-infra.js:original-settlement-scheduler'});
 c.load('tm-hongyan-office.js');
 const original=c.SettlementPipeline.list();
 assert.deepEqual(plain(original.map(x=>[x.id,x.schedule])),[['letters','perturn']]);
 const connect=c._endTurn_updateSystems;
 const ticks=[];
 c._endTurn_updateSystems=async(...args)=>{
  const before=c.TM.SimTime.now(c.GM),result=c.SubTickRunner.run({turn:c.GM.turn});
  assert.deepEqual(plain(result.map(x=>[x.id,x.ok])),[['letters',true]],w.errors.join('\n'));
  ticks.push(before);
  return connect(...args);
 };
 c.renderLetterPanel=noop;
 c.buildIndices();
 const letters=createLetters({root:canvas,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},game,profile:()=>profileOf(game.perspective())});
 await letters.open();
 const ta=find(canvas,n=>n.tag==='textarea.lt-ta')[0],put=text=>{ta.value=text;ta.props.oninput();};
 const choose=name=>{
  const b=find(canvas,n=>n.tag.startsWith('button.lt-pi')&&find(n,x=>x.tag==='b'&&x.textContent===name).length)[0];
  assert(b,'the original remote recipient is available in the actual roster: '+name);b.props.onclick();
 };
 const btn=(tag,label)=>find(canvas,n=>n.tag===tag&&(!label||n.textContent===label))[0];
 const send=()=>{const b=btn('button.slip.go',profileOf(game.perspective()).letters.send);assert(b);b.props.onclick();};
 const personal=personalText,group=groupText;
 choose(names[0]);put(personal);
 assert.deepEqual(plain(B.state().draftKinds),['letter']);
 btn('button.lt-multi').props.onclick();
 put(group);send();
 assert.equal(g.letters?.length||0,0,'a group without a selected addressee is not sent');
 assert.equal(game.letters.draft('\u0000群发'),group,'unsent group draft remains');
 receivers.forEach(x=>choose(x.name));
 if(urgent){
  const picker=find(canvas,n=>n.tag==='select'&&n.rows?.some(r=>r.value==='urgent'))[0];assert(picker);picker.choose('urgent');
 }
 send();
 assert(g.letters.every(l=>l.urgency===(urgent?'urgent':'normal')));
 assert.equal(g.letters.length,2);
 assert.deepEqual(plain(g.letters.map(l=>[l.toId,l.content,l.status,l._sentDay])),
   receivers.map(x=>[x.id,group,'traveling',0]));
 assert.equal(game.letters.draft('\u0000群发'),'');
 assert.equal(game.letters.draft(names[0]),personal,'group send must not consume the separate one-person draft');
 assert.deepEqual(plain(B.state().draftKinds),['letter'],'only genuinely unsent paper should be seen as outstanding');
 await letters.close();
 assert(openRehearsalTurn(game));
 const blocked=views.sheets.at(-1);
 assert.equal(blocked.opts.actions.length,0);
 assert(node(blocked,'li',/书：仍有未提交的书札/));
 assert(!JSON.stringify(blocked.opts.content).includes(personal),'the confirmation only lists the category, not draft contents');
 blocked.close('wait');
 async function clearPersonal(){
  await letters.open(names[0]);
  btn('button.q-yapai.lt-new').props.onclick();assert.equal(ta.value,personal,'returning to the single-letter editor restores its unsent words');
  put('');await letters.close();
  assert.equal(B.state().ready,true,'sent group text is not a remaining or resurrected draft');
 }
 if(!keepPersonal)await clearPersonal();
 return {letters,canvas,receivers,group,ticks,clearPersonal};
}
const startTianqi=options=>startOfficial(options);
async function startOfficial({welcome=false,chapter=catalogue}={}){
 const w=await setup({fromTitle:true,chapter}),{c,world:g,game,B,createTitle,views,db}=w,s=views.sheets;
 const root=h('main'),shots=[],entered=[],advances=[];
 const go=createTitle({root,stage:{},game,study:{onFrame:noop,setShot:x=>shots.push(x)},onEnter:async()=>{
  if(!entered.length)assert(c.GM===g&&B.state().ready);
  if(welcome)w.showWelcome({game,profile:()=>w.profileOf(game.perspective())});
  entered.push(c.GM.turn);
 }});
 const collect=n=>typeof n==='string'?n:(n?.children||[]).map(collect).join('');
 game.on('game:advanced',x=>advances.push(x.turn));
 await go.show();
 assert.deepEqual(shots,['title']);
 assert.equal(c.GM.running,false);assert.equal(w.asks(),0);assert.equal(w.launches(),0);
 const choice=find(root,x=>x.tag==='button.primary'&&collect(x).startsWith('開卷'))[0];
 assert(choice);choice.props.onclick();
 const picker=s.at(-1);
 assert.equal(picker.opts.title,'開卷');
 assert.equal(find(picker.opts.content,x=>x.tag.startsWith('button.pick-item')).length,1);
 assert(collect(picker.opts.content).includes(chapter.name));
 assert.match(collect(picker.opts.content),/离线固定答复/);
 assert.doesNotMatch(collect(picker.opts.content),/他卷/);
 await accept(picker);
 const opening=await until(()=>s.find(x=>node(x,'div.text')?.textContent===chapter.opening),'native official opening ceremony');
 const character=chapter.playerInfo.characterName.replace(/[（(].*$/,'');
 assert(collect(opening.opts.content).includes(chapter.opening),'the original authored opening reaches the player unchanged');
 assert(collect(opening.opts.content).includes(character));
 assert.equal(c.GM.running,false);assert.equal(w.launches(),0);assert.equal(w.asks(),0);
 assert.equal(await db.api.load('autosave'),null);
 assert.match(opening.opts.actions[0].label,/朝/);
 await accept(opening);
 await until(()=>entered.length===1,'native post-enter handler, after actual NewUI bind');
 assert.deepEqual(shots,['title','desk']);assert.deepEqual(entered,[1]);assert.equal(w.launches(),1);
 assert.equal(game.perspective().name,character);
 assert.equal(g.sid,chapter.id);assert.equal(c.TM.SimTime.now(g),0);
 if(chapter===catalogue)assert.equal(game.keju.overview().quota,350);
 assert.equal(w.asks(),0);assert.equal(w.factories(),0,'entering and reading does not perform the turn');
 return {...w,advances,menu:go,menuRoot:root,entered,collect};
}
async function songHistoryStage({abort=false,index=1}={}){
 // Only the exact official opening, three original options and their original
 // variable definitions in a small world; no full map or scenario constructor.
 const chapter=(()=>{
  const sc=JSON.parse(fs.readFileSync(path.resolve(root,'../scenarios/绍宋·建炎元年八月（官方）.json'),'utf8').replace(/^\uFEFF/,''));
  const event=sc.rigidHistoryEvents.filter(x=>x.id==='rh_che_jia_nanxing');
  assert.equal(event.length,1);assert.equal(event[0].triggerTurn,3);assert.equal(event[0].branches.length,3);
  const characters=sc.characters.filter(x=>x.name===sc.playerInfo.factionLeader);
  assert.equal(characters.length,1);
  const keys=new Set(event[0].branches.flatMap(b=>Object.keys(b.impact)));
  const variables=[...sc.variables.base,...sc.variables.other].filter(x=>keys.has(x.name));
  assert.equal(variables.length,keys.size);
  const {id,name,era,role,opening,playerInfo,startYear,startMonth}=sc;
  return {id,name,era,role,opening,playerInfo,startYear,startMonth,characters,variables,event:event[0],tianjiEnabled:sc.tianjiEnabled};
 })();
 const w=await startOfficial({chapter}),{c,world:g,game,openRehearsalTurn,views,db,advances}=w,s=views.sheets,ev=chapter.event;
 const branch=ev.branches[index];assert(branch);
 assert.equal(game.perspective().id,chapter.characters[0].id);
 assert.equal(c.P.time.year,1127);assert.equal(c.P.time.startMonth,8);
 c.load('tm-history-events.js');c.load('tm-tianji.js');g.rigidHistoryEvents=[plain(ev)];g.biannianItems=[];
 g._tianjiEnabled=chapter.tianjiEnabled;assert.equal(g._tianjiEnabled,true);c.TMTianji.build(g);
 c.P.variables=plain(chapter.variables);
 assert.equal(c._tmStartLoadVars(chapter.id,chapter),chapter.variables.length);
 let popups=0,oldChoices=0;
 c.openGenericModal=()=>{popups++;};
 c._chooseIssueOption=()=>{oldChoices++;assert.fail('the ordinary issue selector must not execute the original branch');};
 const systems=c._endTurn_updateSystems;
 c._endTurn_updateSystems=async(...args)=>{const ret=await systems(...args);c.checkHistoryEvents();c.TMTianji.update(g);return ret;};
 const current=()=>game.select.issueList({includeRehearsalHistory:true}).find(x=>x.id==='hist_'+ev.id);
 const chosenRows=x=>x.biannianItems.filter(y=>y.ref===ev.id);
 const values=x=>Object.fromEntries(chapter.variables.map(v=>[v.name,x.vars[v.name].value]));
 const start=values(g),issues=w.createIssues({game,profile:()=>w.profileOf(game.perspective())});
 const turn=async day=>{
  assert(openRehearsalTurn(game));await accept(s.at(-1));
  assert.match(node(s.at(-1),'p').textContent,/写入预演存档/,w.errors.join('\n'));s.at(-1).close('ok');
  assert.equal(c.TM.SimTime.now(g),day);
 };
 const book=async state=>{
  const shelf=issues.open();
  const card=find(shelf.opts.content,n=>n.tag==='button.iss-card.'+state&&find(n,x=>x.tag==='b'&&x.textContent===ev.name).length)[0];
  assert(card,'original 政 has the projected original choice');card.props.onclick();
  return {shelf,detail:s.at(-1)};
 };
 const openArchive=async name=>{
  const shelf=w.openSaves({game,inGame:true,onLoaded:noop});
  const pick=await until(()=>find(shelf.opts.content,x=>x.tag.startsWith('div.sv-card')&&find(x,y=>y.tag==='h4'&&y.textContent===name).length)
   .flatMap(x=>find(x,y=>y.tag==='button.q-yapai'&&y.textContent==='启封'))[0],'original archive card for '+name);
  const loading=pick.props.onclick();await accept(s.at(-1));await loading;
  assert.equal(shelf.reason,'ok',[...w.errors,...w.notices].join('\n'));assert.notEqual(c.GM,g);
 };
 async function slots(day,mark,balances){
  const selected=!!mark.rehearsalChoice.decision;
  for(const key of ['slot_0','autosave']){
   const x=(await db.api.load(key)).gameState.GM;
   assert.equal(c.TM.SimTime.now(x),day);assert.deepEqual(plain(x.triggeredHistoryEvents[ev.id]),mark);
   assert.deepEqual(values(x),balances);
   assert(!x.currentIssues?.some(y=>y.id==='hist_'+ev.id),'never inject into the legacy AI adjudication lane');
   assert.equal(chosenRows(x).length,selected?1:0);
   assert(!x._gaiming.happened.includes(ev.id) && !x._gaiming.averted.includes(ev.id));
   const omen=x.currentIssues.find(y=>y.id==='iss_tianji');
   assert.match(omen.description,/原议临案/);assert.doesNotMatch(omen.description,/已重演|已改命/);
   assert.doesNotMatch(txt(x.shijiHistory),/南幸扬州|还都汴梁|幸襄邓荆湖/);
  }
 }
 await turn(30);assert(!current());assert(!g.triggeredHistoryEvents?.[ev.id]);
 if(abort){
  const disk=[...w.worldBooks.backings.values()][0];disk.options.holdWrites=true;
  const pending=()=>disk.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
  assert(openRehearsalTurn(game));const started=accept(s.at(-1));
  (await until(pending,'original pre-turn backup in the scheduled history round')).complete();
  const sealing=await until(pending,'original dual-slot settlement in the scheduled history round');
  assert(g.triggeredHistoryEvents[ev.id].rehearsalChoice);
  assert(!current(),'an in-flight turn is not a presented docket');
  sealing.abort();await started;
  assert.match(node(s.at(-1),'p').textContent,/本回合没有提交.*已还原/);
  assert(!g.triggeredHistoryEvents?.[ev.id]);assert(!current());
  assert.equal(popups,0);assert.deepEqual(values(g),start);
  assert.deepEqual(advances,[2]);assert.equal(w.online(),0);
  for(const key of ['slot_0','autosave']){
   const x=(await db.api.load(key)).gameState.GM;
   assert.equal(c.TM.SimTime.now(x),30);
   assert(!x.triggeredHistoryEvents?.[ev.id]);
  }
  console.log('PASS failed original dual-slot settlement leaks neither the new history offering nor any selected effect');
  return;
 }
 await turn(60);
 assert.equal(popups,0,'no spill from a transaction into a separate legacy overlay');
 const mark=g.triggeredHistoryEvents[ev.id], offered=plain(mark);
 assert.equal(offered.turn,3);assert(offered.rehearsalChoice&&!offered.rehearsalChoice.decision);
 assert.deepEqual(values(g),start);
 assert(!game.select.issueList().some(x=>x.id==='hist_'+ev.id),'do not change the ordinary list');
 await slots(60,offered,start);
 const first=await book('open');
 const buttons=s=>find(s.opts.content,n=>n.tag==='button.iss-choice');
 assert.deepEqual(buttons(first.detail).map(n=>n.children[0].textContent),ev.branches.map(x=>x.name));
 assert(w.collect(first.detail.opts.content).includes(ev.narrative));
 first.detail.close('cancel');first.shelf.close('cancel');
 assert.deepEqual(values(g),start);
 // An old trigger mark, changed source, or another world identity is no offer.
 const witness=mark.rehearsalChoice;
 delete mark.rehearsalChoice;assert(!current());mark.rehearsalChoice=witness;
 const original=g.rigidHistoryEvents[0].branches[0].description;
 g.rigidHistoryEvents[0].branches[0].description+=' 改本';assert(!current());
 g.rigidHistoryEvents[0].branches[0].description=original;
 const savedActor=witness.actor;witness.actor='different-actor';assert(!current());witness.actor=savedActor;
 assert(!game.act.rehearsalHistoryChoice('different-timeline',1).ok);
 assert.equal(c.applyEventBranch(ev.id,1).ok,false,'the old direct handler must not repeat the projected branch');
 await turn(90);
 assert.deepEqual(advances,[2,3,4]);await slots(90,offered,start);
 assert(await game.saves.save('绍宋·原议未决',{slot:1}));
 const retry=await book('open'),keys=Object.keys(branch.impact),missing=keys.at(-1);
 const last=g.vars[missing];delete g.vars[missing];
 const review=()=>Object.fromEntries(keys.map(k=>[k,g.vars[k]?.value]));const partial=review();
 await buttons(retry.detail)[index].props.onclick();
 assert.deepEqual(review(),partial,'a missing original fact must not partially apply earlier ones');
 assert.equal(retry.detail.reason,null);assert(!witness.decision);assert(!chosenRows(g).length);
 g.vars[missing]=last;
 const before=w.asks();
 const select=buttons(retry.detail)[index].props.onclick;
 await Promise.all([select(),select()]);
 assert.equal(retry.detail.reason,'ok');retry.shelf.close('ok');
 assert.equal(oldChoices+popups,0);assert.equal(w.asks(),before);
 const decision=mark.rehearsalChoice.decision;
 assert.equal(decision.index,index);assert.equal(decision.turn,4);assert.equal(decision.choice,branch.name);
 const expected=Object.fromEntries(Object.entries(start).map(([k,v])=>[k,Object.hasOwn(branch.impact,k)?
  Math.max(0,Math.min(100,v+branch.impact[k])):v]));
 assert.deepEqual(values(g),expected);
 assert.deepEqual(plain(decision.effects),keys.map(k=>({key:k,before:start[k],after:expected[k]})));
 assert.equal(chosenRows(g).length,1);
 assert.equal(game.act.rehearsalHistoryChoice(witness.timeline,(index+1)%ev.branches.length).ok,false);
 assert.deepEqual(values(g),expected);
 const done=await book('done');
 assert.equal(buttons(done.detail).length,0);
 assert.match(w.collect(done.detail.opts.content),/原选择回执/);
 assert(w.collect(done.detail.opts.content).includes('主战派士气：'+start['主战派士气']+' → '+expected['主战派士气']));
 done.detail.close('cancel');done.shelf.close('cancel');
 await turn(120);await slots(120,plain(mark),expected);
 assert.deepEqual(values(g),expected);assert.equal(oldChoices+popups,0);
 const after=w.asks(),latest=(await game.saves.list()).slots.find(x=>x.slot===0);
 await openArchive(latest.name);
 assert.deepEqual(values(c.GM),expected);assert.equal(chosenRows(c.GM).length,1);
 assert.equal(current().group,'done');assert.equal(game.refereeTrial.request().ready,false);
 assert(!game.act.rehearsalHistoryChoice(witness.timeline,1).ok);
 await openArchive('绍宋·原议未决');
 assert.deepEqual(values(c.GM),start);assert.equal(chosenRows(c.GM).length,0);
 const read=await book('open');
 assert.equal(buttons(read.detail).length,0);
 assert.match(w.collect(read.detail.opts.content),/原呈选项 · 此卷仅供查阅/);
 assert(ev.branches.every(x=>w.collect(read.detail.opts.content).includes(x.name)));
 assert(!game.act.rehearsalHistoryChoice(witness.timeline,1).ok);
 assert.equal(game.refereeTrial.request().ready,false);assert.equal(w.asks(),after);assert.equal(w.online(),0);
 // Separate the original legacy lane: without the live rehearsal or the
 // newly witnessed offer, the unchanged legacy three-option modal still opens.
 const ordinary=c.GM;ordinary.turn=3;delete ordinary.triggeredHistoryEvents[ev.id];
 let legacyHtml=''; c.openGenericModal=(_title,html)=>{legacyHtml=html;};
 c.checkHistoryEvents();c.TMTianji.update(ordinary);
 assert(ev.branches.every(x=>legacyHtml.includes(x.name)));
 assert(!ordinary.triggeredHistoryEvents[ev.id].rehearsalChoice);
 assert(ordinary._gaiming.happened.includes(ev.id));
 console.log('PASS original Shaosong branch '+branch.name+': reopened from 政, one exact receipt, dual slots and read-only re-open');
}
async function captureOriginalCraft(){
 const w=await startTianqi(),{c,game,world:g,views,createEdict,profileOf}=w,canvas=h('main');
 c.SettlementPipeline ||= {register:noop};
 c.load('tm-mechanics-world.js');
 if(typeof c.clamp!=='function'){
  const text=fs.readFileSync(path.join(root,'tm-utils.js'),'utf8');
  const fn=parse(text,{ecmaVersion:'latest'}).body.find(x=>x.id?.name==='clamp');
  assert(fn);vm.runInContext(text.slice(fn.start,fn.end),c);
 }
 const actor=g.chars.find(x=>x.id===g.playerCharacterId);
 actor.stress=55;
 const screen=createEdict({root:canvas,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},game,profile:()=>profileOf(game.perspective())});
 await screen.open('conduct');
 const craft=()=>find(canvas,n=>n.tag.startsWith('button')&&n.textContent==='沉迷杂艺')[0];
 assert(craft,'the original 行 panel includes the actual craft option');
 return {...w,screen,canvas,actor,craft};
}
async function originalCraftStage(){
 const w=await captureOriginalCraft(),{c,game,world:g,views,canvas,craft,screen,db,actor,advances}=w,s=views.sheets;
 const system=c.TyrantActivitySystem;
 const receipt=x=>x._tyrantHistory?.map(r=>r.rehearsalCraft).filter(Boolean)||[];
 const stress=x=>x.chars.find(a=>a.id===x.playerCharacterId).stress;
 const say=()=>find(canvas,n=>n.tag==='p.ed-craft-receipt')[0]?.textContent||'';
 const confirm=()=>find(canvas,n=>n.tag==='button.ed-craft-confirm')[0];
 const other=()=>find(canvas,n=>n.tag.startsWith('button')&&n.textContent==='罢朝不出')[0];
 const draft=find(canvas,n=>n.tag==='textarea.ed-conduct')[0];
 const check=(x,turn,rows,pressure)=>{
  assert.equal(x.turn,turn);assert.equal(stress(x),pressure);
  assert.deepEqual(plain(receipt(x)),rows);assert.equal(x._tyrantDecadence,rows.length*5);
  assert.deepEqual(plain(x._tyrantHistory.map(r=>r.acts)),rows.map(()=>['play_craft']));
  assert.equal(x._savedTyrantSelected?.length||0,0);
 };
 const close=()=>screen.close();
 const begin=()=>{assert(w.openRehearsalTurn(game));return s.at(-1);};
 const finish=()=>{const r=s.at(-1);assert.match(node(r,'p').textContent,/写入预演存档/,w.errors.join('\n'));r.close('ok');};
 assert(game.refereeTrial.request().ready);
 const fiscal=safeCopy(g),vars=txt(g.vars);
 c.random=()=>assert.fail('isolated craft does not claim a random completed flavor');
 craft().props.onclick();
 assert(craft().tag.endsWith('.on'));
 assert.deepEqual(plain(system.selectedActivities),['play_craft']);
 assert.equal(actor.stress,55);assert(!g._tyrantHistory?.length);
 assert.deepEqual(plain(game.refereeTrial.request().draftKinds),['activity']);
 const rejected=begin();
 assert.equal(rejected.opts.actions.length,0);assert(node(rejected,'li',/活动/));rejected.close('wait');
 assert.equal(w.asks(),0);
 confirm().props.onclick();
 const cancelled=s.at(-1);assert.equal(cancelled.opts.title,'确认杂艺');
 cancelled.close('cancel');accept(cancelled);
 assert.equal(actor.stress,55);assert(!g._tyrantHistory?.length);
 assert.deepEqual(plain(system.selectedActivities),['play_craft']);
 // Other private and freeform drafts survive this explicitly selected single action.
 other().props.onclick();draft.value='旧拟行止，仍待定。';draft.props.oninput();
 assert(await game.saves.save('杂艺原草稿',{slot:1}));
 const originalDraft=(await db.api.load('slot_1')).gameState.GM;
 assert.deepEqual(plain(originalDraft._savedTyrantSelected),['play_craft','skip_court']);
 confirm().props.onclick();const agreed=s.at(-1);
 accept(agreed);accept(agreed);
 const one=plain(receipt(g));assert.equal(one.length,1);assert.equal(one[0].turn,1);
 assert.deepEqual([one[0].before,one[0].after],[55,40]);
 assert.match(say(),/55 → 40/);
 assert(!confirm());assert.equal(craft().props.disabled,true);
 assert.deepEqual(plain(system.selectedActivities),['skip_court']);
 assert(await game.saves.save('杂艺已办·另一私行尚拟',{slot:2}));
 assert.deepEqual(plain((await db.api.load('slot_2')).gameState.GM._savedTyrantSelected),['skip_court']);
 assert.deepEqual(plain((await db.api.load('slot_1')).gameState.GM._savedTyrantSelected),['play_craft','skip_court']);
 assert.equal(game.edict.draft().xinglu,'旧拟行止，仍待定。');
 assert.deepEqual(plain(game.refereeTrial.request().draftKinds),['conduct','activity']);
 assert(!w.R.Rehearsal.confirmCraft(g,c.P,1).ok);
 assert.deepEqual(plain(receipt(g)),one);
 assert.equal(w.asks(),0);assert.equal(safeCopy(g),fiscal);assert.equal(txt(g.vars),vars);
 // The original form cancels the other draft deliberately, never as a side effect.
 other().props.onclick();draft.value='';draft.props.oninput();
 assert(game.refereeTrial.request().ready,'cancelling the other actual draft does not require a manual save');
 await close();await accept(begin());finish();
 assert.equal(c.TM.SimTime.now(g),30);assert.deepEqual(advances,[2]);
 check(g,2,one,40);
 for(const k of ['autosave','slot_0'])check((await db.api.load(k)).gameState.GM,2,one,40);
 if(process.argv.includes('--original-craft-abort')){
  await screen.open('conduct');craft().props.onclick();confirm().props.onclick();accept(s.at(-1));await close();
  const two=plain(receipt(g));assert.equal(two.length,2);
  assert.notEqual(two[0].id,two[1].id);assert.deepEqual([two[1].before,two[1].after],[40,25]);
  const disk=[...w.worldBooks.backings.values()][0];disk.options.holdWrites=true;
  const pending=()=>disk.transactions.find(x=>x.mode==='readwrite'&&!x.finished&&!x.aborted);
  const started=accept(begin());
  (await until(pending,'native pre-turn backup after the second explicit craft')).complete();
  const sealing=await until(pending,'native two-slot turn commit');sealing.abort();await started;
  assert.match(node(s.at(-1),'p').textContent,/本回合没有提交.*已还原/);
  check(g,2,two,25);assert.deepEqual(advances,[2]);
  check((await db.api.load('pre_endturn')).gameState.GM,2,two,25);
  for(const k of ['autosave','slot_0'])check((await db.api.load(k)).gameState.GM,2,one,40);
  assert(!w.R.Rehearsal.confirmCraft(g,c.P,2).ok);
 }
 const after=w.asks(),volume=(await game.saves.list()).slots.find(x=>x.slot===0);
 const box=w.openSaves({game,inGame:true,onLoaded:noop});
 const pick=await until(()=>find(box.opts.content,x=>x.tag.startsWith('div.sv-card')&&find(x,y=>y.tag==='h4'&&y.textContent===volume.name).length)
  .flatMap(x=>find(x,y=>y.tag==='button.q-yapai'&&y.textContent==='启封'))[0],'original volume with the craft receipt');
 const loading=pick.props.onclick();await accept(s.at(-1));await loading;
 assert.equal(box.reason,'ok',w.errors.join('\n'));assert.notEqual(c.GM,g);
 check(c.GM,2,one,40);
 await screen.open('conduct');assert.match(say(),/55 → 40/);
 assert(!confirm());assert(!game.refereeTrial.request().ready);
 assert(!w.R.Rehearsal.confirmCraft(c.GM,c.P,2).ok);
 assert.equal(w.asks(),after);assert.equal(w.online(),0);
 // Ordinary original handler still queues and collects for its normal round.
 // The non-live shell above supplies the UI; no legacy network turn is started.
 c.random=()=>0;c.addEB=noop;
 craft().props.onclick();assert(craft().tag.endsWith('.on'));assert(!confirm());
 const old=system.collectActivities();assert.equal(old.length,1);assert.equal(old[0].id,'play_craft');
 const result=system.applyEffects(old);
 assert.equal(result.totalStress,-15);assert.equal(stress(c.GM),25);
 assert.deepEqual(plain(c.GM._tyrantHistory.at(-1)),{turn:2,acts:['play_craft']});
 assert.deepEqual(plain(system.selectedActivities),[]);assert.equal(w.asks(),after);assert.equal(w.online(),0);
 console.log('PASS actual 行 panel: draft ignored until explicit craft, one receipt and pressure change, independent drafts, dual slots and read-only archive');
}
async function openingCraftAndEdict(){
 const w=await captureOriginalCraft(),{c,game,world:g,views,canvas,craft,screen,db,actor,advances}=w,s=views.sheets;
 craft().props.onclick();await screen.close();
 const {e,readArchive}=await publishFromOpening(w,['activity']);
 assert.deepEqual(plain(c.TyrantActivitySystem.selectedActivities),['play_craft']);
 assert.equal(actor.stress,55);assert(!g._tyrantHistory?.length);
 // Confirm the specific craft beside a new independent, still-unenacted order.
 await screen.open('conduct');
 const form=find(canvas,n=>n.tag==='textarea.ed-ta'&&n.props['aria-label']==='政令')[0];
 const retained='旧拟补查学籍，另卷未颁。';
 form.value=retained;form.props.oninput();
 const confirm=find(canvas,n=>n.tag==='button.ed-craft-confirm')[0];assert(confirm);confirm.props.onclick();
 accept(s.at(-1));
 assert.equal(actor.stress,40);assert.equal(game.edict.draft().political,retained);
 assert.equal(form.value,retained);
 assert.deepEqual(plain(game.refereeTrial.request().draftKinds),['order']);
 assert.deepEqual(plain(game.edict.promulgated().map(x=>x.id)),[e.id]);
 const craftReceipt=plain(g._tyrantHistory[0].rehearsalCraft);
 assert(craftReceipt.id);assert.equal(craftReceipt.turn,1);
 form.value='';form.props.oninput();await screen.close();
 assert(game.refereeTrial.request().ready);
 // Reuse the checked model-free adjudication sequence for the same real decree.
 const {order:t}=await assignFromOpening(w);
 const before=safeCopy(g),errors=[],calls=judge(w,e,t,errors);
 assert(w.openRehearsalTurn(game));await accept(s.at(-1));
 if(errors.length)throw errors[0];
 assert.match(node(s.at(-1),'p').textContent,/写入预演存档/,w.errors.join('\n'));s.at(-1).close('ok');
 assert.deepEqual(advances,[2]);assert.deepEqual(calls(),[1,1,1]);
 for(const x of [g,...await Promise.all(['autosave','slot_0'].map(async k=>(await db.api.load(k)).gameState.GM))]){
  readState(w,x,e,t,x===g?c.P.keju:x._savedKeju,before);
  assert.equal(x.chars.find(a=>a.id===x.playerCharacterId).stress,40);
  assert.equal(x._tyrantHistory.length,1);assert.deepEqual(plain(x._tyrantHistory[0].rehearsalCraft),craftReceipt);
  assert.equal(x._savedTyrantSelected?.length||0,0);
  assert.doesNotMatch(txt(x.shijiHistory),/杂艺|旧拟补查学籍/);
 }
 await readArchive();await screen.open('conduct');
 assert(find(canvas,n=>n.tag==='p.ed-craft-receipt'&&/55 → 40/.test(n.textContent)).length);
 await screen.close();assert.equal(w.online(),0);
 console.log('PASS original opening: published decree never consumes craft draft; explicit craft only clears itself; both one-time receipts survive one committed turn.');
}
function titleArchiveReader(w){
 const {c,world:g,game,menu,menuRoot,views,entered,collect}=w,s=views.sheets;
 // Use the actual return-to-title handler, with only menu surfaces standing in.
 c.document.querySelector=()=>null;c.document.querySelectorAll=()=>[];c.saveP=noop;c.GameHooks.run=noop;
 const js=fs.readFileSync(path.join(root,'tm-launch.js'),'utf8');
 const names=new Set(['_cleanupOverlays','resetLaunchRuntimeShell','backToLaunch']);
 const native=parse(js,{ecmaVersion:'latest'}).body.filter(f=>names.has(f.id?.name));
 assert.equal(native.length,names.size);
 vm.runInContext(native.map(f=>js.slice(f.start,f.end)).join('\n'),c,{filename:'tm-launch.js:native-return-to-title'});
 return async function openFromTitle(name,enters){
  await game.leave();await menu.show();
  const resume=find(menuRoot,x=>x.tag==='button'&&collect(x).startsWith('續卷'))[0];
  assert(resume);resume.props.onclick();const shelf=s.at(-1);
  const pick=await until(()=>find(shelf.opts.content,x=>x.tag.startsWith('div.sv-card')&&find(x,y=>y.tag==='h4'&&y.textContent===name).length)
   .flatMap(x=>find(x,y=>y.tag==='button.q-yapai'&&y.textContent==='启封'))[0],'actual volume from 續卷');
  await pick.props.onclick();await until(()=>entered.length===enters,'entry after original title archive');
  assert.equal(shelf.reason,'ok');assert.notEqual(c.GM,g);assert.equal(c.GM._parentTimelineId,g._timelineId);
  return shelf;
 }
}
async function resumeWelcome(){
 const w=await startTianqi({welcome:true}),{c,world:g,game,views,collect}=w,s=views.sheets;
 const initial=s.at(-1);assert.equal(initial.opts.title,'天下大势');
 assert.match(collect(initial.opts.content),/每回合在「推演」里确认/);
 assert.doesNotMatch(collect(initial.opts.content),/资格已结束|AI 演绎天下/);
 await accept(initial);
 const name='首日原本·尚未推演';
 assert(await game.saves.save(name,{slot:1}),w.errors.join('\n'));
 assert.equal(c.GM.turn,1);assert.equal(w.asks(),0);
 assert(w.openRehearsalTurn(game));await accept(s.at(-1));
 const finished=s.at(-1);assert.equal(finished.opts.title,'预演回报',w.errors.join('\n'));
 assert.match(node(finished,'p').textContent,/写入预演存档/);finished.close('ok');
 assert.equal(c.TM.SimTime.now(g),30);assert.equal(w.factories(),1);assert(w.asks()>0);
 const askCount=w.asks(),turnTwo=(await game.saves.list()).slots.find(r=>r.slot===0);
 assert(turnTwo?.name);assert.equal(turnTwo.turn,2);
 const openFromTitle=titleArchiveReader(w);
 await openFromTitle(name,2);
 assert.equal(c.GM.turn,1);assert.equal(c.TM.SimTime.now(c.GM),0);assert.equal(game.refereeTrial.request().ready,false);
 const reopened=s.at(-1);assert.equal(reopened.opts.title,'天下大势');
 assert.doesNotMatch(collect(reopened.opts.content),/每回合在「推演」里确认/,'a restored first-day volume must not promise available referee turns');
 assert.match(collect(reopened.opts.content),/预演资格已结束.*仍可查阅/s);
 assert.doesNotMatch(collect(reopened.opts.content),/临朝须知|AI 演绎天下/);
 assert.deepEqual(plain(reopened.opts.actions.map(x=>x.label)),['查阅此卷']);
 await accept(reopened);
 assert(w.openRehearsalTurn(game));const stopped=s.at(-1);
 assert.equal(stopped.opts.actions.length,0);assert(node(stopped,'p',/预演资格已结束/));
 stopped.close('ok');
 const next=await openFromTitle(turnTwo.name,3);
 assert.equal(c.GM.turn,2);assert.equal(c.TM.SimTime.now(c.GM),30);
 assert.equal(s.at(-1),next,'a subsequent dated volume does not replay the opening or no-key guide');
 const story=game.select.annal();assert.equal(story.turn,1);assert.equal(story.shilu,w.R.PublicHistory.text);
 assert(w.openRehearsalTurn(game));assert.equal(s.at(-1).opts.actions.length,0);
 assert.equal(w.factories(),1);assert.equal(w.asks(),askCount);assert.equal(w.online(),0);
 console.log('PASS actual title archive reentry distinguishes a fresh start, a first-day readback and next-period annals without reauthorizing the rehearsal');
}
// Small DOM port for the original detached dialogue pane. Business handlers,
// energy arithmetic, ledger append and screen callbacks still execute as-is.
function mountNativeAudience(w){
 const {c,fields}=w;
 c.document.querySelectorAll=()=>[];
 c.document.querySelector=()=>null;
 c.document.createElement=kind=>{
  const n=h(kind),owned=new Map();
  n.appendChild=(x)=>{n.children.push(x);if(x.id)fields.set(x.id,x);return x;};
  n.remove=()=>{
   if(n.id&&fields.get(n.id)===n)fields.delete(n.id);
   for(const [k,v] of owned)if(fields.get(k)===v)fields.delete(k);
  };
  Object.defineProperty(n,'innerHTML',{set(html){
   n.children.length=0;
   if(n.id==='wendui-modal'){
    for(const m of html.matchAll(/<([a-z]+)[^>]*\bid="(wd-[^"]+)"/g)){
     const el=c.document.createElement(m[1]);el.id=m[2];owned.set(el.id,el);n.appendChild(el);
    }
   }
  }});
  return n;
 };
 const body=c.document.createElement('body');c.document.body=body;
 body.append=(...x)=>x.forEach(n=>body.appendChild(n));
 c.Option=function(text,value){return {tag:'option',textContent:text,value};};
 fields.get('wd-order-deadline').querySelector=()=>({value:'3'});
 const install=(file,names)=>{
  const source=fs.readFileSync(path.join(root,file),'utf8');
  const funcs=parse(source,{ecmaVersion:'latest'}).body.filter(f=>names.includes(f.id?.name));
  assert.equal(funcs.length,names.length);
  vm.runInContext(funcs.map(f=>source.slice(f.start,f.end)).join('\n'),c,{filename:file+':original-audience-support'});
 };
 install('tm-launch.js',['_renderEnergyBar','_restoreEnergySnapshot','_spendEnergy']);
 install('tm-utils.js',['_tmIsPlayerFactionCharLoose','_tmCharacterFactionValues','_tmIsGenericCourtFaction',
  '_tmPlayerFactionNames','_tmFactionMatches','_tmCleanFactionName','_tmPushUnique']);
}
async function assignFromOpening(w,remain=[]){
 const {c,game,createAudience,profileOf,views,world:g}=w,canvas=h('main'),s=views.sheets;
 const asksAtEntry=w.asks();
 mountNativeAudience(w);
 const issuer=catalogue.characters.find(x=>x.name===catalogue.playerInfo.characterName);
 const row=catalogue.characters.find(x=>x.name==='王承恩');
 assert.equal(row.location,issuer.location);
 const aide={id:row.id,name:row.name,officialTitle:row.officialTitle,location:row.location,alive:true,loyalty:row.loyalty,factionId:'fa',faction:'甲国'};
 g.chars.push(aide);
 const pc=g.chars.find(x=>x.id===g.playerCharacterId);pc.location=issuer.location;g._capital=issuer.location;
 c.buildIndices();
 g._energy=8;
 const closed={done:false};
 const ui=createAudience({root:canvas,study:{setShot:noop},game,profile:()=>profileOf(game.perspective()),onClose:()=>{closed.done=true;}});
 const t=profileOf(game.perspective()).audience;
 ui.openRoster();
 const select=find(s.at(-1).opts.content,n=>n.tag==='button.au-face'&&n.props.title.startsWith(aide.name+' ·'))[0];
 assert(select,'true public audience roster includes the in-place official character');select.props.onclick();
 const formal=find(s.at(-1).opts.content,n=>n.tag==='button.au-pick-row'&&find(n,x=>x.tag==='b'&&x.textContent==='朝堂问对').length)[0];
 assert(formal);formal.props.onclick();
 async function waitForUI(ok,label){
  for(let i=0;i<80;i++){if(ok())return;await new Promise(r=>setTimeout(r,15));}
  throw Error(label+': '+w.errors.join('; '));
 }
 await waitForUI(()=>ui.opened,'native formal audience');
 assert.equal(g.wenduiTarget,aide.name);assert.equal(g._energy,3);
 const issue=find(canvas,n=>n.tag==='button.q-yapai'&&n.textContent===t.order)[0];assert(issue);
 const give=text=>{
  issue.props.onclick();
  const scroll=s.at(-1);
  assert.equal(scroll.opts.title,t.order);
  node(scroll,'textarea.au-order').value=text;
  accept(scroll);
  return scroll;
 };
 const first=give(task);
 assert.equal(first.reason,'ok');assert.equal(g._energy,1);
 const placed=c.TM.ImperialOrders.all(g);
 assert.equal(placed.length,1);
 const order=placed[0].c;
 assert.equal(order.actorId,aide.id);assert.equal(order.task,task);
 assert(g.wenduiHistory[aide.name].some(x=>x.taskId===order.id));
 assert(g.qijuHistory.some(x=>x.taskId===order.id&&x._refereeFaceOrder));
 const taskState=txt([g._npcCommitments,g._imperialOrderSequence,g._continuityRevision,g.wenduiHistory,g.qijuHistory,g.guoku,g.neitang]);
 const duplicate=give(task);
 assert.equal(duplicate.reason,'ok');assert.equal(g._energy,1);
 assert.equal(txt([g._npcCommitments,g._imperialOrderSequence,g._continuityRevision,g.wenduiHistory,g.qijuHistory,g.guoku,g.neitang]),taskState);
 const low=give('核对书院书目。');
 assert.equal(c.TM.ImperialOrders.all(g).length,1,'native refusal for insufficient energy must not create a second docket item');
 assert.equal(low.closing,false);assert.equal(g._energy,1);
 assert.equal(txt([g._npcCommitments,g._imperialOrderSequence,g._continuityRevision,g.wenduiHistory,g.qijuHistory,g.guoku,g.neitang]),taskState);
 assert(w.notices.some(x=>/精力不足.*需2.*当前1/.test(x)));
 assert(!g.qijuHistory.some(x=>x.taskId&&x.content.includes('书院书目')));
 low.close('cancel');
 const leave=find(canvas,n=>n.tag==='button.back.q-qi.q-pai')[0];
 leave.props.onclick();
 await waitForUI(()=>closed.done,'actual audience closed by the player');
 assert(!g.wenduiTarget);
 const after=game.refereeTrial.request();assert.equal(after.ready,remain.length===0);
 assert.deepEqual(plain(after.draftKinds||[]),remain);
 assert.equal(w.asks(),asksAtEntry);assert.equal(w.online(),0);
 function readOwnOrders(progress,days){
  ui.openRoster();
  const findOwn=node(s.at(-1),'button.q-yapai',/^查看本人交办$/);
  assert(findOwn,'a signed continuing task should still be available under 查看本人交办');
  findOwn.props.onclick();
  const sheet=s.at(-1);assert.equal(sheet.opts.title,'本人交办');
  assert(node(sheet,'b',/^王承恩$/));assert(node(sheet,'p',/核查乡学名册/));
  assert(node(sheet,'p.fb',new RegExp('承办自报 '+progress+'%；尚未验收')));
  assert(find(sheet.opts.content,n=>n.tag==='small'&&n.textContent==='第 '+order.assignedTurn+' 回所交 · 尚余'+days+'日').length);
  assert(!node(sheet,'p',/核对书院书目/));sheet.close('ok');
  assert(!c.GM.wenduiTarget,'reading the signed order does not re-open the audience');
 }
 return {order,readOwnOrders};
}
async function fractionalFaceOrder(){
 const w=await startTianqi(),{c,world:g,game,openRehearsalTurn,views,db,advances}=w,s=views.sheets;
 const infra=fs.readFileSync(path.join(root,'tm-ai-infra.js'),'utf8');
 const day=parse(infra,{ecmaVersion:'latest'}).body.find(d=>d.id?.name==='getCurrentGameDay');
 assert(day);
 vm.runInContext(infra.slice(day.start,day.end),c,{filename:'tm-ai-infra.js:original-day-reader'});
 // This port supplies only the established kind of short meeting boundary;
 // the real traditional prepare, commit, UI, task book and save paths run.
 c.TM.NPC.Meetings={...c.TM.NPC.Meetings,pendingPlayerChoice:()=>null,nextPlayerBoundary:(from,to)=>from===0&&to===30?
  {day:8.5,planId:'fixture:short-interval',reason:'meeting_event'}:null};
 async function confirm(){
  assert(openRehearsalTurn(game));await accept(s.at(-1));
  assert.equal(s.at(-1).opts.title,'预演回报',w.errors.join('\n'));
  assert.match(node(s.at(-1),'p').textContent,/已按原回执核对，并写入预演存档/,w.errors.join('\n'));
  s.at(-1).close('ok');
 }
 await confirm();
 assert.equal(c.TM.SimTime.now(g),8.5);assert.equal(g._tmTime.continuationEndDay,30);
 assert.deepEqual(plain(g._tmTime.receipts['time:1']),{id:'time:1',fromTurn:1,toTurn:2,fromDay:0,toDay:8.5,days:8.5});
 const {order,readOwnOrders}=await assignFromOpening(w);
 assert.deepEqual([order.assignedTurn,order.assignedDay,order.dueDay],[2,8.5,98.5]);
 readOwnOrders(0,90);
 await confirm();
 assert.equal(c.TM.SimTime.now(g),30);assert.deepEqual(advances,[2,3]);
 assert.deepEqual(plain(g._tmTime.receipts['time:2']),{id:'time:2',fromTurn:2,toTurn:3,fromDay:8.5,toDay:30,days:21.5});
 assert.equal(g._tmTime.continuationEndDay,undefined);
 for(const key of ['slot_0','autosave']){
  const x=(await db.api.load(key)).gameState.GM;
  assert.equal(c.TM.SimTime.dayAtTurn(x,2),8.5);assert.equal(c.TM.SimTime.now(x),30);
  const seen=c.TM.ImperialOrders.all(x).find(r=>r.c.id===order.id)?.c;
  assert.deepEqual([seen.assignedTurn,seen.assignedDay,seen.dueDay,seen.progress],[2,8.5,98.5,0]);
  assert(!seen.playerAcceptance&&!seen.lastReportId);
 }
 const asks=w.asks(),box=w.openSaves({game,inGame:true,onLoaded:noop});
 const target=await until(()=>node(box,'button.q-yapai',/^启封$/),'signed order archive from the split calendar');
 const opening=target.props.onclick();await accept(s.at(-1));await opening;
 assert.equal(box.reason,'ok');assert.notEqual(c.GM,g);assert.equal(c.TM.SimTime.now(c.GM),30);
 assert.equal(game.refereeTrial.request().ready,false);readOwnOrders(0,68.5);
 const ledger=c.GM._tmTime.receipts,real=ledger['time:1'];
 delete ledger['time:1'];
 assert.deepEqual(plain(c.TM.Referee.OrderProgress.ownOpenArchive(c.GM)),[]);
 ledger['time:1']={...real,toDay:9};
 assert.deepEqual(plain(c.TM.Referee.OrderProgress.ownOpenArchive(c.GM)),[]);
 ledger['time:1']=real;ledger.duplicate={...real};
 assert.deepEqual(plain(c.TM.Referee.OrderProgress.ownOpenArchive(c.GM)),[]);
 delete ledger.duplicate;
 c.GM.qijuHistory.find(v=>v.taskId===order.id)._refereeFaceOrder+=' ';
 assert.deepEqual(plain(c.TM.Referee.OrderProgress.ownOpenArchive(c.GM)),[]);
 assert.equal(w.asks(),asks);assert.equal(w.online(),0);
 console.log('PASS a real face order signed after a short traditional interval remains visible after the following close and load');
}
async function heldMemorialDraft(){
 const w=await startTianqi(),{c,world:g,game,openRehearsalTurn,views,db,advances}=w,s=views.sheets,canvas=h('main');
 c.load('tm-memorials.js');c.renderMemorials=noop;c.document.addEventListener=noop;
 const own=g.chars.find(ch=>ch.id===g.playerCharacterId),actor=g.chars.find(ch=>ch.id==='a');
 const petition=(actionId,title,content)=>{
  const r=c.NpcBehaviorRegistry.execute(actor,{actionId,actorId:actor.id,behaviorType:'petition',targetId:own.id,title,content});
  assert.equal(r.outcome,'submitted',txt(r));
  const ref=r.operationRefs.find(x=>x.kind==='memorial'),row=g.memorials.find(x=>x.id===ref.id);
  assert.equal(row._actionId,actionId);assert.equal(row.status,'pending_review');assert.equal(row.content,content);
  return row;
 };
 const first=petition('fixture-held-paper-1','校点卷仓','册页照旧呈阅，未见的缺页仍待查。');
 const second=petition('fixture-held-paper-2','查验库簿','旧库单已有原号，请先阅簿。');
 const screen=w.createDocket({root:canvas,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},game,profile:()=>w.profileOf(game.perspective())});
 const replyBox=find(canvas,n=>n.tag==='textarea.ink')[0],put=text=>{replyBox.value=text;replyBox.props.oninput();};
 await screen.open(second.id);
 const hold=find(canvas,n=>n.tag.startsWith('button.slip')&&n.textContent==='留中')[0];assert(hold);
 hold.props.onclick();assert.equal(second.reply,'再议');
 await screen.close();assert.equal(game.docket.draft(second.id),null,'a recorded hold is not a newly written draft');
 await screen.open(first.id);assert.equal(replyBox.value,'');
 const text='草拟朱批：先查原册，暂不发。';
 put(text);await screen.close();
 assert.equal(game.docket.draft(first.id),text,'the actual held folio needs to keep the newly typed draft when closed');
 assert.equal(first.reply,'');assert.equal(second.reply,'再议');
 assert.deepEqual(plain(w.B.state().draftKinds),['reply']);
 assert(openRehearsalTurn(game));
 const rejected=s.at(-1);
 assert(node(rejected,'li',/批：仍有未提交的批语/));
 assert.equal(rejected.opts.actions.length,0);
 assert.doesNotMatch(txt(rejected.opts.content),/草拟朱批|先查原册/);rejected.close('wait');
 assert.equal(g.turn,1);assert.equal(w.asks(),0);
 assert(await game.saves.save('留中原折批语草稿',{slot:1}));
 const pre=(await db.api.load('slot_1')).gameState.GM;
 assert.deepEqual(plain(pre._memorialDrafts),{[first.id]:text});
 assert.deepEqual(plain(pre.memorials.map(p=>[p.id,p.reply,p.status])),
  [[first.id,'','pending_review'],[second.id,'再议','pending_review']]);
 await screen.open(second.id);assert.equal(replyBox.value,'再议');await screen.close();
 assert.equal(game.docket.draft(first.id),text);assert.equal(game.docket.draft(second.id),null);
 await screen.open(first.id);assert.equal(replyBox.value,text);
 put('');await screen.close();
 assert.equal(game.docket.draft(first.id),null);assert(w.B.state().ready);
 assert(openRehearsalTurn(game));await accept(s.at(-1));
 assert.match(node(s.at(-1),'p').textContent,/写入预演存档/,w.errors.join('\n'));
 s.at(-1).close('ok');assert.deepEqual(advances,[2]);assert.equal(c.TM.SimTime.now(g),30);
 for(const key of ['slot_0','autosave']){
  const x=(await db.api.load(key)).gameState.GM;
  assert(!Object.keys(x._memorialDrafts||{}).length);
  assert.equal(c.TM.SimTime.now(x),30);
  assert.equal(x.letters.length,0);assert.doesNotMatch(txt(x.shijiHistory),/校点卷仓|草拟朱批|先查原册/);
 }
 const calls=w.asks(),book=w.openSaves({game,inGame:true,onLoaded:noop});
 const original=await until(()=>find(book.opts.content,n=>n.tag==='div.sv-card')
  .find(n=>find(n,x=>x.tag==='h4'&&x.textContent==='留中原折批语草稿').length)
  ?.querySelector('button.q-yapai'),'named archive with the original held folio draft');
 const loading=original.props.onclick();await accept(s.at(-1));await loading;
 assert.equal(book.reason,'ok');assert.notEqual(c.GM,g);
 await screen.open(first.id);assert.equal(replyBox.value,text);
 assert.equal(c.GM.memorials.find(x=>x.id===first.id).reply,'');
 await screen.close();assert.equal(game.refereeTrial.request().ready,false);
 assert.equal(w.asks(),calls);assert.equal(w.online(),0);
 console.log('PASS actual held NPC petition keeps and restores only newly typed player draft; clearing it permits original next-day double-slot settlement without applying or sending it');
}
async function submittedMemorialAcrossTurn(){
 const w=await startTianqi(),{c,world:g,game,openRehearsalTurn,views,db,advances}=w,s=views.sheets,canvas=h('main');
 c.load('tm-memorials.js');c.renderMemorials=noop;c.document.addEventListener=noop;
 // Restore the ordinary boot order for the real generator and its production
 // save-lifecycle wrapper without installing the rest of that module twice.
 const code=fs.readFileSync(path.join(root,'tm-save-lifecycle.js'),'utf8');
 const wrapper=parse(code,{ecmaVersion:'latest'}).body.filter(d=>
  d.declarations?.some(x=>x.id.name==='_origGenMem')||d.expression?.left?.name==='generateMemorials');
 assert.equal(wrapper.length,2);
 vm.runInContext(wrapper.map(d=>code.slice(d.start,d.end)).join('\n'),c,{filename:'tm-save-lifecycle.js:original-memorial-refresh'});
 const T=c.TM,L=T.NPC.ActionLedger,own=g.chars.find(ch=>ch.id===g.playerCharacterId),actor=g.chars.find(ch=>ch.id==='a');
 const petition=(actionId,title,content,to=own.id)=>{
  const r=c.NpcBehaviorRegistry.execute(actor,{actionId,actorId:actor.id,behaviorType:'petition',targetId:to,title,content});
  assert.equal(r.outcome,'submitted',txt(r));
  const ref=r.operationRefs.find(v=>v.kind==='memorial'),row=g.memorials.find(x=>x.id===ref.id);
  assert(row&&row._actionId===r.actionId&&row.content===content);
  assert.equal(r.targetId,to);
  return row;
 };
 const ordinary=petition('fixture-ordinary-paper','普通刷新对照','同一原引擎的普通刷新对照。');
 c.generateMemorials();
 assert(!g.memorials.includes(ordinary),'normal generator invocation still uses the existing policy');
 assert(L.state(g).receipts[JSON.stringify([ordinary._actionId,'execute'])],'a receipt alone must not recreate a missing original');
 const first=petition('fixture-carry-paper-1','校勘旧籍','拟点校旧籍，缺册仍待查。');
 const second=petition('fixture-carry-paper-2','库卷比照','两卷已经呈阅，不报核清。');
 const approved=petition('fixture-carry-paper-3','别案文字','别项文书另议，无需同案。');
 const foreign=petition('fixture-carry-paper-4','他人所收','给另位承办查收。','l');
 const tampered=petition('fixture-carry-paper-5','不同正文','第一版已呈，事由照原。');
 tampered.content='另一正文；旧凭据不能覆盖新稿。';
 const reported=L.ingest({actorId:actor.id,behaviorType:'petition',targetId:own.id,
  executionMode:'self_report',intent:'只在结果里说已经上折'},'fixture-npc-report-only');
 assert.equal(reported.outcome,'noop');assert.equal(g.memorials.length,5);
 const screen=w.createDocket({root:canvas,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},game,profile:()=>w.profileOf(game.perspective())});
 const click=name=>{
  const b=find(canvas,n=>n.tag.startsWith('button.slip')&&n.textContent===name)[0];assert(b);b.props.onclick();
 };
 await screen.open(second.id);click('留中');await screen.close();assert.equal(second.reply,'再议');
 await screen.open(approved.id);click('准');await screen.close();assert.equal(approved.status,'approved');
 const originals=plain([first,second]),receipts=originals.map(x=>plain(L.state(g).receipts[JSON.stringify([x._actionId,'execute'])]));
 const check=(x)=>{
  assert.equal(T.SimTime.now(x),30);
  assert.deepEqual(plain(x.memorials),originals,'only the actual unresolved originals with the same recipient and original text survive');
  assert.deepEqual(plain(originals.map(p=>x._npcActionState.receipts[JSON.stringify([p._actionId,'execute'])])),receipts);
  assert.equal(x.letters.length,0);
  assert.doesNotMatch(txt(x.shijiHistory),/校勘旧籍|库卷比照|拟点校旧籍|只在结果里说/);
 };
 const saved=async key=>(await db.api.load(key)).gameState.GM;
 assert(openRehearsalTurn(game));await accept(s.at(-1));
 assert.match(node(s.at(-1),'p').textContent,/写入预演存档/,w.errors.join('\n'));s.at(-1).close('ok');
 check(g);for(const key of ['slot_0','autosave'])check(await saved(key));
 assert.deepEqual(Array.from(game.select.docket(),p=>p.id),[first.id,second.id]);
 // A real additional submission is part of the live original before the
 // second turn. A failed save restores that world but may not publish it.
 const next=petition('fixture-carry-paper-next','次期查报','次期原文仍待裁决。');
 const before=plain(g.memorials),disk=[...w.worldBooks.backings.values()][0];
 disk.options.holdWrites=true;
 assert(openRehearsalTurn(game));const started=accept(s.at(-1));
 const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.finished&&!t.aborted);
 (await until(pending,'original checkpoint before pending petitions')).complete();
 const sealing=await until(pending,'original slots with retained pending petitions');
 assert.deepEqual(plain(g.memorials),before);assert(g.memorials.includes(next));assert.equal(T.SimTime.now(g),60);
 sealing.abort();await started;
 assert(node(s.at(-1),'p',/本回合没有提交.*已还原/));
 assert.deepEqual(plain(c.GM.memorials),before);assert.equal(T.SimTime.now(c.GM),30);
 assert.deepEqual(advances,[2]);
 for(const key of ['slot_0','autosave'])check(await saved(key));
 const calls=w.asks(),book=w.openSaves({game,inGame:true,onLoaded:noop});
 const original=await until(()=>node(book,'button.q-yapai',/^启封$/),'real archive of pending submitted memorials');
 const loading=original.props.onclick();await accept(s.at(-1));await loading;
 assert.equal(book.reason,'ok');check(c.GM);
 await screen.open(second.id);
 assert(find(canvas,n=>n.tag==='div.flow').some(n=>find(n,x=>x.tag==='p'&&x.textContent===second.content).length));
 assert.equal(find(canvas,n=>n.tag==='textarea.ink')[0].value,'再议');await screen.close();
 assert.equal(game.refereeTrial.request().ready,false);assert.equal(w.asks(),calls);assert.equal(w.online(),0);
 console.log('PASS original delivered pending NPC petitions survive across a committed date, a failed double-slot write and deliberate archive read, without creating or resolving another paper');
}
async function npcMemorialOpening(){
 const w=await startTianqi(),{c,world:g,game,openRehearsalTurn,views,advances,db}=w,s=views.sheets;
 c.load('tm-faction-npc-memorial.js');c.load('tm-hongyan-office.js');
 const T=c.TM,L=T.NPC.ActionLedger,fa=g.facs.find(f=>f.id==='fa'),fb=g.facs.find(f=>f.id==='fb');
 const own=g.chars.find(ch=>ch.id===g.playerCharacterId),seat=fb.officeTree[0].positions[0];
 // The same small office complement, but use the real turn finalizer: an
 // office expiring on entry to turn 2 cannot propose in that new period.
 seat.expiresTurn=2;
 fa.officeTree[0].positions.push({id:'own-fixture-seat',name:'本位席',holderId:own.id,holder:own.name});
 assert(T.PoliticalActions.principals(fb,null,g).some(x=>x.actor.id==='b'));
 const stray=[];
 const unexpected=label=>{stray.push(label);throw Error(label+' must not run in the rehearsal');};
 for(const kind of ['Edict','Chaoyi','Office','Guoku'])
  T['FactionNpc'+kind]={generate:()=>unexpected(kind)};
 T.FactionNpcDispatchQueue={scheduleTurnRuns:()=>unexpected('dispatch')};
 c._enqueuePostTurnJob=unexpected;
 const o=T.FactionNpcMemorial.generate,ran=[],heard=[],candidateText='按本人所知决定是否提出文书';
 T.FactionNpcMemorial.generate=function(){
  ran.push([c.GM.turn,T.SimTime.now(c.GM)]);return o.call(this);
 };
 w.hook((conv,opt)=>{
  heard.push(opt.id);
  assert.doesNotMatch(txt(conv),/candidate:local:memorial:|按本人所知决定是否提出文书/);
 });
 const rows=x=>plain((x._npcPlans||[]).filter(v=>v.kind==='political_candidate'));
 const visible=(x)=>{
  assert((x.letters||[]).length===0&&x.memorials.length===0);
  assert(x.facs.every(factor=>!(factor.npcMemorials||[]).length));
  assert.equal(Object.values(x._npcActionState?.receipts||{}).filter(el=>
   el.result?.operationRefs?.some(ref=>ref.kind==='npc_message')).length,0);
  assert.doesNotMatch(txt(x.shijiHistory),/候奏|按本人所知决定是否提出文书/);
  assert.deepEqual(plain(game.letters.inbox().fresh),[]);
  assert.deepEqual(plain(game.select.docket()),[]);
 };
 const saved=async key=>(await db.api.load(key)).gameState.GM;
 const readBoth=async (day,expected)=>{
  for(const key of ['slot_0','autosave']){
   const x=await saved(key);assert.equal(T.SimTime.now(x),day);assert.deepEqual(rows(x),expected);visible(x);
  }
 };
 const turn=async (day)=>{
  assert(openRehearsalTurn(game));const count=advances.length;await accept(s.at(-1));
  const report=s.at(-1);assert.equal(report.opts.title,'预演回报',w.errors.join('\n'));
  assert.match(node(report,'p').textContent,/写入预演存档/);
  assert.match(node(report,'p.referee-receipt-count').textContent,/没有本位可见的已核执行回执/);
  report.close('ok');assert.equal(advances.length,count+1);assert.equal(T.SimTime.now(g),day);
 };
 assert.deepEqual(rows(g),[]);assert.deepEqual(ran,[]);visible(g);
 await turn(30);
 assert.deepEqual(ran,[[2,30]]);
 const [one]=rows(g);assert(one,'candidate appears through the original confirmed close');
 assert.deepEqual(rows(g).map(v=>[v.id,v.actorId,v.organizationId,v.operation.type,v.createdTurn,v.nextTurn,v.status,v.progress]),
  [['candidate:local:memorial:fa:2','a','fa','memorial',2,2,'active',0]]);
 assert.equal(one.intent,candidateText);assert(!one.linkedPlanId&&!one.targetId);
 assert.equal(T.PoliticalActions.principals(fb,null,g).length,0);
 assert.equal(L.planView(one,own),null,'no player knowledge of an NPC internal candidate');
 const binding=T.PoliticalActions.bind(fa,'a',{actingPositionId:'pa',sourceId:'fixture-view-only'});
 const seen=T.PoliticalActions.view(fa,binding).candidates;
 assert.deepEqual(plain(seen.map(v=>[v.id,v.operation.type])),[[one.id,'memorial']]);
 visible(g);
 await readBoth(30,[one]);
 const expectedRequests=heard.length;assert(expectedRequests>0);
 await turn(60);
 assert.equal(heard.length,2*expectedRequests,'existing empty-account round budget is unchanged by an outstanding candidate');
 assert.deepEqual(ran,[[2,30],[3,60]]);assert.deepEqual(rows(g),[one]);visible(g);
 await readBoth(60,[one]);
 // An eligible second office can produce its own candidate, but if the
 // original double-slot transaction fails no new plan or arrival is published.
 delete seat.expiresTurn;
 const disk=[...w.worldBooks.backings.values()][0];
 assert(openRehearsalTurn(game));disk.options.holdWrites=true;
 const started=accept(s.at(-1)),pending=()=>disk.transactions.find(x=>x.mode==='readwrite'&&!x.finished&&!x.aborted);
 (await until(pending,'pre-turn checkpoint before NPC candidates')).complete();
 const sealing=await until(pending,'atomic archive with the native candidates');
 assert.deepEqual(rows(g).map(v=>v.id),[one.id,'candidate:local:memorial:fb:4']);visible(g);
 assert.equal(T.SimTime.now(g),90);assert.deepEqual(advances,[2,3]);
 sealing.abort();await started;
 assert(node(s.at(-1),'p',/本回合没有提交.*已还原/),w.errors.join('\n'));
 assert.deepEqual(ran,[[2,30],[3,60],[4,90]]);
 assert.deepEqual(rows(c.GM),[one]);assert.equal(T.SimTime.now(c.GM),60);
 await readBoth(60,[one]);
 const requests=w.asks(),book=w.openSaves({game,inGame:true,onLoaded:noop});
 const original=await until(()=>node(book,'button.q-yapai',/^启封$/),'actual archive with the native candidate');
 const loading=original.props.onclick();await accept(s.at(-1));await loading;
 assert.equal(book.reason,'ok');assert.equal(T.SimTime.now(c.GM),60);assert.deepEqual(rows(c.GM),[one]);visible(c.GM);
 assert.equal(game.refereeTrial.request().ready,false);
 assert.deepEqual(advances,[2,3]);assert.deepEqual(ran,[[2,30],[3,60],[4,90]]);
 assert.equal(w.asks(),requests);assert.equal(w.online(),0);assert.deepEqual(stray,[]);
 console.log('PASS original opening naturally files only eligible NPC memorial candidates, with original identity, no message or dispatch, and no duplicate or failed-slot publication');
}
async function npcMemorialDelivery(){
 const w=await startTianqi(),{c,world:g,game,openRehearsalTurn,views,db,advances}=w,s=views.sheets,canvas=h('main');
 c.load('tm-faction-npc-memorial.js');c.load('tm-hongyan-office.js');
 c.renderLetterPanel=noop;
 const T=c.TM,P=T.PoliticalActions,L=T.NPC.ActionLedger,f=g.facs.find(o=>o.id==='fa'),other=g.facs.find(o=>o.id==='fb');
 const own=g.chars.find(ch=>ch.id===g.playerCharacterId);
 assert.equal(game.perspective().name,catalogue.playerInfo.characterName);
 const body='请核卷仓馆藏册页，缺页另列报来。',errors=[];
 w.hook(conv=>{try{assert(!txt(conv).includes(body));}catch(err){errors.push(err);throw err;}});
 const settle=async day=>{
  assert(openRehearsalTurn(game));await accept(s.at(-1));
  if(errors.length)throw errors[0];
  assert.equal(s.at(-1).opts.title,'预演回报',w.errors.join('\n'));
  assert.match(node(s.at(-1),'p').textContent,/写入预演存档/);s.at(-1).close('ok');
  assert.equal(T.SimTime.now(g),day);
 };
 // Generate the candidate as in play, then supply an explicitly authored,
 // fixed decision instead of having a model or a placeholder write the paper.
 await settle(30);
 const chosen=g._npcPlans.find(x=>x.sourceId==='local:memorial:fa:2'&&x.operation.type==='memorial');
 const rejected=g._npcPlans.find(x=>x.sourceId==='local:memorial:fb:2');
 assert(chosen&&rejected);assert.equal(chosen.status,'active');assert(!chosen.linkedPlanId);
 const actor=P.resolve('character',{id:chosen.actorId}),seat=f.officeTree[0].positions[0];
 assert(actor&&!actor.isPlayer&&actor.factionId===f.id);
 const draft={type:'memorial',sourcePlanId:chosen.id,targetId:own.id,content:body};
 const origin={actorId:actor.id,sourceId:'office:fixture-memorial-decision'};
 const apply=(op,org=f,from=origin)=>T.FactionActionEngine.applyDecision(org,{actions:[op]},from).results[0];
 const refused=(op,org,opts)=>{
  const prior=plain(L.state(g).receipts),r=apply(op,org,opts);
  assert.equal(r.outcome,'blocked',txt(r));
  assert.deepEqual(plain(L.state(g).receipts),prior);
  assert((g._npcPlans||[]).every(x=>!x.messages?.length));
  assert(g.facs.every(x=>!x.npcMemorials?.length&&!x.npcEdicts?.length));
  assert.deepEqual(plain(game.letters.inbox().fresh),[]);
 };
 refused({...draft,type:'edict'});
 refused({...draft,content:'   '});
 refused({...draft,content:chosen.intent});
 refused({...draft,content:undefined,summary:body});
 refused({...draft},f,{actorId:'l',sourceId:'fixture-wrong-author'});
 assert(P.localCandidates('office_change').generated>0);
 const vacancy=g._npcPlans.find(x=>x.actorId===actor.id&&x.operation?.type==='office_change');
 assert(vacancy);refused({...draft,sourcePlanId:vacancy.id});
 seat.expiresTurn=g.turn;
 assert(!P.principals(f,null,g).some(x=>x.actor===actor));
 refused(draft);
 delete seat.expiresTurn;
 const review=(p,org,decision)=>apply({type:'memorial',sourcePlanId:p.id,decision,reason:'案情未定，请再查原册'},
  org,{actorId:p.actorId,sourceId:'office:fixture-review:'+p.id});
 assert.equal(review(rejected,other,'reject').outcome,'submitted');assert.equal(rejected.status,'cancelled');
 refused({...draft,sourcePlanId:rejected.id},other,{actorId:rejected.actorId,sourceId:'office:old-rejection'});
 assert.equal(review(chosen,f,'defer').outcome,'submitted');assert.equal(chosen.nextTurn,3);
 refused(draft);
 await settle(60);
 assert.equal(chosen.status,'active');assert.equal(chosen.nextTurn,g.turn);
 for(const key of ['slot_0','autosave']){
  const x=(await db.api.load(key)).gameState.GM;
  assert.equal(x._npcPlans.find(y=>y.id===chosen.id).nextTurn,3);
  assert.equal(x._npcPlans.find(y=>y.id===rejected.id).status,'cancelled');
  assert(!x.letters.length);
 }
 assert.deepEqual(plain(game.letters.inbox().fresh),[]);
 assert.deepEqual(plain(game.select.docket()),[]);
 const report=L.ingest({actorId:actor.id,behaviorType:'private_correspondence',targetId:own.id,
  intent:'自报已经送达',executionMode:'self_report'},'referee-fixed-report-control');
 assert.equal(report.outcome,'noop');assert(!chosen.linkedPlanId);
 assert.deepEqual(plain(game.letters.inbox().fresh),[]);
 const sent=apply(draft);
 assert.equal(sent?.outcome,'submitted',txt(sent));
 const replay=apply(draft,f,{...origin,sourceId:'office:fixture-exact-repeat'});
 assert(replay.duplicate);assert.equal(replay.actionId,sent.actionId);
 const changed=apply({...draft,content:'改成相异正文，不能复用原号'});
 assert.equal(changed.reason,'action_id_conflict');
 const redirected=apply({...draft,targetId:'l'});
 assert.equal(redirected.reason,'action_id_conflict');
 assert.equal(sent.actionId,'political-plan:'+chosen.id);
 const p=g._npcPlans.find(x=>x.id===sent.planId),m=p?.messages[0];
 assert(m);assert.deepEqual(plain(sent.operationRefs),[{kind:'npc_message',id:m.id,planId:p.id}]);
 assert.deepEqual(plain(L.state(g).receipts[JSON.stringify([sent.actionId,'execute'])]?.result),plain(sent));
 assert.equal(chosen.linkedPlanId,p.id);
 assert.equal(chosen.status,'waiting');
 const court=f.npcMemorials.find(x=>x.sourceActionId===sent.actionId);
 assert(court);assert.equal(court.planId,p.id);
 assert.equal(m.sourceId,p.id);assert.equal(m.fromId,actor.id);assert.equal(m.toId,own.id);assert.equal(m.content,body);
 assert.equal(m.status,'in_transit');assert.equal(m.deliveryTurn,4);assert(!m.deliveredTurn);
 assert.equal(game.letters.letter(m.id),null);
 assert(!L.planView(p,own),'the player has no original participant knowledge yet');
 assert.deepEqual(plain(game.letters.inbox().fresh),[]);
 assert.deepEqual(plain(game.select.docket()),[]);
 const read=(x,delivery)=>{
  const plan=x._npcPlans.find(row=>row.id===p.id),msg=plan.messages.find(row=>row.id===m.id);
  const receipts=x._npcActionState.receipts,matching=x.letters.filter(l=>l.id===m.id);
  assert.equal(Object.values(receipts).filter(r=>r.result.actionId===sent.actionId).length,1);
  assert.deepEqual(plain(receipts[JSON.stringify([sent.actionId,'execute'])].result),plain(sent));
  assert.equal(plan.messages.length,1,'only actual delivery, no automatic response or decision');
  assert.equal(x._npcPlans.find(a=>a.id===chosen.id).linkedPlanId,p.id);
  assert.equal(msg.status,delivery?'delivered':'in_transit');
  assert.equal(matching.length,delivery?1:0);
  if(delivery){
   assert.equal(msg.deliveredTurn,4);
   assert.equal(plan.knowledge[own.id].lastMessageId,m.id);
   assert.deepEqual(plain([matching[0].npcPlanId,matching[0].npcMessageId,matching[0].toId,matching[0].content]),[p.id,m.id,own.id,body]);
   assert.equal(plan.nextActorId,own.id);assert.equal(plan.status,'awaiting_response');
  }else assert(!plan.knowledge[own.id]);
  assert.equal(x.memorials.length,0,'the received political letter never becomes a second formal petition');
  assert.doesNotMatch(txt(x.shijiHistory),/请核卷仓馆藏册页|缺页另列报来/);
 };
 read(g,false);
 assert(await game.saves.save('原创候奏·仍在驿途',{slot:1}));
 read((await db.api.load('slot_1')).gameState.GM,false);
 await settle(90);
 assert.deepEqual(advances,[2,3,4]);read(g,true);
 for(const key of ['slot_0','autosave'])read((await db.api.load(key)).gameState.GM,true);
 assert.deepEqual(Array.from(game.letters.inbox().fresh,x=>x.id),[m.id]);
 assert.equal(game.letters.letter(m.id).content,body);
 // A normal next period while the player has not acted must retain the
 // single existing delivery, not auto-answer it or stamp a fresh arrival.
 await settle(120);
 assert.deepEqual(advances,[2,3,4,5]);read(g,true);
 for(const key of ['slot_0','autosave'])read((await db.api.load(key)).gameState.GM,true);
 assert.deepEqual(Array.from(game.letters.inbox().fresh,x=>x.id),[m.id]);
 const before=w.asks();
 const book=w.openSaves({game,inGame:true,onLoaded:noop});
 const original=await until(()=>node(book,'button.q-yapai',/^启封$/),'actual archive of the arrived NPC paper');
 const loading=original.props.onclick();await accept(s.at(-1));await loading;
 assert.equal(book.reason,'ok');assert.notEqual(c.GM,g);read(c.GM,true);
 assert.equal(c.TM.SimTime.now(c.GM),120);
 assert.equal(game.refereeTrial.request().ready,false);
 const letters=w.createLetters({root:canvas,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},game,profile:()=>w.profileOf(game.perspective())});
 await letters.open();
 assert(find(canvas,n=>n.tag==='p.body'&&n.textContent===body).length,'actual 鸿雁 opens the received original');
 assert.equal(game.letters.letter(m.id).unread,false);
 await letters.close();
 assert(L.advance(c.GM).ok);read(c.GM,true);
 assert.equal(w.asks(),before);assert.equal(w.online(),0);
 console.log('PASS authentic NPC memorial candidate rejects absent or mismatched drafts, then delivers and archives only the one explicitly authored same-source original');
}
async function openingToNextPeriod(){
 const w=await startTianqi(),{c,world:g,game,openRehearsalTurn,views,db,advances}=w,s=views.sheets;
 const mail=await writeLettersFromOpening(w,{keepPersonal:true,urgent:true});
 const verifyMail=mailWitness(w,mail);
 const {e,readArchive}=await publishFromOpening(w,['letter']);
 const {order:t,readOwnOrders}=await assignFromOpening(w,['letter']);
 assert(openRehearsalTurn(game));
 const blocked=s.at(-1);
 assert.equal(blocked.opts.actions.length,0);
 assert.deepEqual(find(blocked.opts.content,n=>n.tag==='li').map(n=>n.textContent),['书：仍有未提交的书札，请回传书页核对。']);
 assert(!txt(blocked.opts.content).includes(personalText));
 blocked.close('keep');
 assert.equal(w.asks(),0);
 await mail.clearPersonal();
 const before=safeCopy(g,false),errors=[],counts=judge(w,e,t,errors);
 const published=[];
 async function confirmPeriod(expectedTurn){
  assert(openRehearsalTurn(game,noop,i=>published.push(plain(game.select.annal(i)))));
  const confirm=s.at(-1);
  assert.equal(confirm.opts.actions[0].label,'确认预演本回合');
  assert.equal(g.turn,expectedTurn);
  await accept(confirm);
  if(errors.length)throw errors[0];
  const report=s.at(-1);
  assert.equal(report.opts.title,'预演回报',w.errors.join('\n'));
  assert.match(node(report,'p').textContent,/已按原回执核对，并写入预演存档/);
  return report;
 }
 const one=await confirmPeriod(1);
 assert.deepEqual(counts(),[1,1,1]);assert.equal(w.factories(),1);
 assert.match(node(one,'p.referee-receipt-count').textContent,/1 条原执行回执/);
 node(one,'button',/公开试录/).props.onclick();
 async function inspectBoth(turn,progress,status){
  readState(w,g,e,t,c.P.keju,before,turn,progress,{independentLetters:true});verifyMail(g,status);
  for(const k of ['autosave','slot_0']){
   const x=(await db.api.load(k)).gameState.GM;
   assert.equal(x.sid,catalogue.id);assert.equal(x._timelineId,g._timelineId);
   readState(w,x,e,t,x._savedKeju,before,turn,progress,{independentLetters:true});verifyMail(x,status);
  }
 }
 await inspectBoth(2,5,'traveling');
 readOwnOrders(5,60);await readArchive();
 let cmds,last,serial=0,history=0;
 w.hook((conv,opt)=>{
  try{
   assert(!txt(conv).includes(groupText)&&!txt(conv).includes(personalText));
   if(opt.id==='referee-chronicle'){
    history++;assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
    return reply('{"order":[],"style":"annal"}');
   }
   if(!cmds){
    const ids=[...conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm)].map(x=>x[1]),matter=ids.find(x=>x.includes('/face-order/'));
    assert(matter);assert(!ids.some(x=>x.includes('/order/')));
    assert(!conv.tools.some(x=>x.name==='settleExamPlaces'),'the new period cannot repeat a settled original');
    cmds=[['inspectMatter',{matter},/承办自报 5%/],
     ['orderProgress',{matter,actor:t.actorId,side:'fa',order:t.id,degree:'中',reason:'沿原交办据实登记本期自报'},/5% → 10%，未验收/],
     ['deferMatter',{matter,reason:'只记本期自报，未验收'},/原差仍待核实/],
     ...ids.filter(x=>x.includes('/facet/')).map(matter=>['closeMatter',{matter,account:'本期无事，因本面未见其他可核新账'},/已结/])];
   }
   if(conv.messages.at(-1).role==='tool'){
    const r=conv.messages.at(-1).results[0];assert.equal(r.name,last[0]);assert(!r.isError,r.content);assert.match(r.content,last[2]);
   }
   last=cmds.shift();
   return last?reply('',[{name:last[0],input:last[1],id:'opening-next-'+(++serial)}]):reply('原差仍须验收。');
  }catch(e){errors.push(e);throw e;}
 });
 const two=await confirmPeriod(2);
 assert.equal(history,1);assert.deepEqual(advances,[2,3]);
 assert.match(node(two,'p.referee-receipt-count').textContent,/没有本位可见的已核执行回执.*不等于本期无事/);
 node(two,'button',/公开试录/).props.onclick();
 assert.deepEqual(published.map(x=>x.turn),[1,2]);
 assert(published.every(x=>x.shilu===w.R.PublicHistory.text));
 assert.equal(w.factories(),2);assert.equal(w.online(),0);
 await inspectBoth(3,10,'returned');
 assert.deepEqual(mail.ticks,[0,30]);
 const asks=w.asks();
 let loads=0;
 const box=w.openSaves({game,inGame:true,onLoaded:()=>loads++});
 const load=await until(()=>node(box,'button.q-yapai',/^启封$/),'same NewUI archive after two actual turns');
 const file=load.props.onclick();
 assert.equal(s.at(-1).opts.title,'启封此卷？');await accept(s.at(-1));await file;
 assert.equal(loads,1);assert.notEqual(c.GM,g);
 assert.equal(c.GM.sid,catalogue.id);assert.equal(c.GM._campaignId,g._campaignId);assert.notEqual(c.GM._timelineId,g._timelineId);
 assert.equal(game.perspective().name,catalogue.playerInfo.characterName);
 readState(w,c.GM,e,t,c.P.keju,before,3,10,{independentLetters:true});verifyMail(c.GM,'returned');
 assert.deepEqual(advances,[2,3]);assert.equal(w.asks(),asks);assert.equal(w.online(),0);
 assert.equal(game.refereeTrial.request().ready,false,'reading this volume does not open another referee round');
 readOwnOrders(10,30);await readArchive();await readMailInOriginalScreen(mail);
 assert.equal(w.asks(),asks);assert.equal(w.online(),0);
 console.log('PASS three actual player routes in one opening and two referee turns: independent drafts, exact letters, decree receipt and face order all preserved through both slots and opening the saved volume');
}
async function neutralChronicleStage(kind){
 const w=await startTianqi(),{c,world:g,game,openRehearsalTurn,views,db,advances}=w,s=views.sheets;
 const {e,readArchive}=await publishFromOpening(w);
 let steps,last,serial=0,stories=0,finish,applied=0;
 const errors=[],records=[];
 const bad='{"order":["no-such-receipt"],"style":"annal"}';
 w.hook((conv,opt)=>{
  try{
   if(opt.id==='referee-chronicle'){
    const rows=JSON.parse(conv.messages[0].text).rows;
    assert.deepEqual(rows.map(x=>x.fact),[fact]);stories++;
    assert.equal(c.P.keju.quotaPerExam,370);
    if(kind==='changed')c.P.keju.quotaPerExam=999;
    if(kind==='cancel')return new Promise(r=>{finish=()=>r(reply(bad));});
    if(kind==='truncated')return {...reply(bad),ok:false,truncated:true,error:{code:'ai-text-truncated'}};
    if(kind==='valid')return reply(JSON.stringify({order:rows.map(x=>x.id),style:'annal'}));
    return reply(bad);
   }
   if(!steps){
    const ids=[...conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm)].map(x=>x[1]);
    const m=ids.find(x=>x.includes('/order/')),faces=ids.filter(x=>x.includes('/facet/'));
    assert(m&&faces.length===5);
    steps=[['inspectMatter',{matter:m},/取士/],
      ['readPublishedEdict',{matter:m,source:e.id,page:'1'},/原颁行正文.*350.*370/s],
      ['settleExamPlaces',{matter:m,source:e.id},/350 → 370/],
      ['closeMatter',{matter:m,account:fact},/已结/],
      ...faces.map(matter=>['closeMatter',{matter,account:'本期无事，因本面未见其他可核新账'},/已结/])];
   }
   if(conv.messages.at(-1).role==='tool'){
    const r=conv.messages.at(-1).results[0];
    assert.equal(r.name,last[0]);assert(!r.isError,r.content);assert.match(r.content,last[2]);
    if(r.name==='settleExamPlaces')applied++;
   }
   last=steps.shift();
   return last?reply('',[{name:last[0],input:last[1],id:'neutral-chronicle-'+(++serial)}]):reply('依原制度实账收束。');
  }catch(err){errors.push(err);throw err;}
 });
 assert(openRehearsalTurn(game,noop,i=>records.push(plain(game.select.annal(i)))));
 const disk=[...w.worldBooks.backings.values()][0];
 if(kind==='disk')disk.options.holdWrites=true;
 const confirmed=accept(s.at(-1));
 const writing=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
 if(kind==='disk'){
  (await until(writing,'first pre-turn recovery write')).complete();
  const tx=await until(writing,'dual-slot settlement write');assert.equal(c.P.keju.quotaPerExam,370);
  assert.deepEqual(advances,[]);assert(!s.some(sheet=>sheet.opts.title==='预演回报'));
  tx.abort();await tick();
 }
 if(kind==='cancel'){
  await until(()=>finish,'historian awaiting its original answer');
  const running=s.at(-1);assert.equal(running.opts.title,'离线裁判预演进行中');
  node(running,'button',/^请求停止$/).props.onclick();
 }
 await confirmed;
 if(finish){finish();await tick();}
 if(errors.length)throw errors[0];
 assert.equal(stories,1);assert.equal(applied,1);assert.equal(w.online(),0);
 const report=s.at(-1);
 assert.equal(report.opts.title,'预演回报',w.errors.join('\n'));
 const count=node(report,'p.referee-receipt-count');
 assert.equal(count.hidden,kind!=='valid','an invalid order is never counted as verified, not even as zero');
 if(kind==='valid')assert.match(count.textContent,/已对照 1 条原执行回执/);
 const success=node(report,'p',/写入预演存档/);
 if(kind!=='settle'&&kind!=='valid'){
  assert(!success);assert.deepEqual(advances,[]);assert.equal(g.turn,1);
  assert.equal(c.TM.SimTime.now(g),0);assert.equal(c.P.keju.quotaPerExam,350);
  assert(!node(report,'button',/公开试录/));
  assert(!byId(g,e.id)?.outcomes?.length);
  for(const slot of ['autosave','slot_0'])assert.equal(await db.api.load(slot),null);
  return;
 }
 assert(success,'a verified public ruling must advance the date whether the complete answer was correctly numbered or used the narrow neutral path');
 assert.deepEqual(advances,[2]);assert.equal(c.TM.SimTime.now(g),30);
 function inspect(x,k,turn){
  assert.equal(x.turn,turn);assert.equal(c.TM.SimTime.now(x),(turn-1)*30);assert.equal(k.quotaPerExam,370);
  const t=byId(x,e.id),r=t.outcomes[0];
  assert.deepEqual([t.status,t.outcomes.length,r.edictId,r.effects[0].ref,r.effects[0].before,r.effects[0].after],
   ['completed',1,e.id,e.id+':exam-places',350,370]);
  assert(!k.currentExam&&!x._kejuPendingAssignment?.length);
  const proof=x.shijiHistory.filter(y=>y.turn===1);assert.equal(proof.length,1);
  assert.equal(proof[0].shizhengji,w.R.PublicHistory.text);
  assert.doesNotMatch(txt(proof),/no-such-receipt|350|370|录取/);
 }
 inspect(g,c.P.keju,2);
 for(const slot of ['autosave','slot_0']){
  const x=(await db.api.load(slot)).gameState.GM;inspect(x,x._savedKeju,2);
 }
 node(report,'button',/公开试录/).props.onclick();
 assert.equal(records.length,1);assert.equal(records[0].shilu,w.R.PublicHistory.text);
 await readArchive();
 w.hook((conv,opt)=>{
  if(opt.id==='referee-chronicle')assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
  else assert(!conv.tools.some(t=>t.name==='settleExamPlaces'),'no repeat offer for the settled original');
 });
 assert(openRehearsalTurn(game));await accept(s.at(-1));
 assert(node(s.at(-1),'p',/写入预演存档/));inspect(g,c.P.keju,3);assert.deepEqual(advances,[2,3]);
 const asks=w.asks(),factories=w.factories(),slots=['autosave','slot_0'];
 const exact=await Promise.all(slots.map(k=>db.api.load(k)));
 for(const record of exact)inspect(record.gameState.GM,record.gameState.GM._savedKeju,3);
 const numbered=(await game.saves.list()).slots.find(x=>x.slot===0);
 assert(numbered?.name);assert.equal(numbered.turn,3);
 const openFromTitle=titleArchiveReader(w),shelf=await openFromTitle(numbered.name,2);
 assert.equal(s.at(-1),shelf,'the dated actual volume does not replay the first-day opening');
 assert.deepEqual(w.entered,[1,3]);assert.deepEqual(advances,[2,3]);
 inspect(c.GM,c.P.keju,3);await readArchive();
 assert.equal(game.refereeTrial.request().ready,false);
 assert(openRehearsalTurn(game));assert.equal(s.at(-1).opts.actions.length,0);
 assert(node(s.at(-1),'p',/资格已结束/));
 for(const [i,k] of slots.entries())assert.deepEqual(await db.api.load(k),exact[i],'title readback is not a new write');
 assert.equal(w.asks(),asks);assert.equal(w.factories(),factories);assert.equal(w.online(),0);
 console.log('PASS original title opening, public exam ruling, second turn and title archive readback ('+kind+')');
}
function mailWitness(w,{receivers,group}){
 const g=w.world,ids=g.letters.map(l=>l.id),timing=plain(g.letters.map(l=>[l._deliveryDay,l._replyDay]));
 assert.equal(new Set(ids).size,2);
 return (g,status)=>{
  assert.equal(g.letters.length,ids.length);
  assert.deepEqual(plain(g.letters.map(l=>l.id)),ids);
  assert.deepEqual(plain(g.letters.map(l=>[l._deliveryDay,l._replyDay])),timing);
  assert.equal((g.qijuHistory||[]).filter(x=>/回函到达/.test(x.content)).length,status==='returned'?2:0);
  for(const [i,l] of g.letters.entries()){
   assert.equal(l.toId,receivers[i].id);assert.equal(l.content,group);assert.equal(l.status,status);
   assert.equal(!!l.reply,status!=='traveling');
  }
  const history=txt(g.shijiHistory);
  assert(!history.includes(groupText)&&!history.includes(personalText));
  assert.doesNotMatch(history,/臣毛一鹭|臣毕自严/);
 };
}
async function readMailInOriginalScreen({letters,canvas,receivers,group}){
 for(const {name} of receivers){
  await letters.open(name);
  assert(find(canvas,n=>n.tag==='p.body mine'&&n.textContent===group).length);
  assert(find(canvas,n=>n.tag==='p.body'&&n.textContent.includes('臣'+name+'叩首·拜读圣函')).length);
  await letters.close();
 }
}
async function openingMailAcrossDays(abortArrival=false){
 const w=await startTianqi(),{c,world:g,game,views,db,openRehearsalTurn,advances}=w,s=views.sheets;
 const mail=await writeLettersFromOpening(w),{ticks}=mail;
 const verifyMail=mailWitness(w,mail),ids=g.letters.map(l=>l.id),timing=g.letters.map(l=>[l._deliveryDay,l._replyDay]);
 assert(timing.every(([arrives,returns])=>arrives>0&&arrives<=30&&returns>30&&returns<=60),txt(timing));
 const before=txt([g.guoku,g.neitang,g._publicTreasuryTransfers,g._edictTracker]);
 const disk=[...w.worldBooks.backings.values()][0];
 const freshIds=()=>Array.from(game.letters.inbox().fresh, row=>row.id).sort();
 const filed=(world,index)=>{
  if(index<3){assert(world.letters.every(l=>!l._refereeReplyFiled));return;}
  for(const l of world.letters){
   const filed=l._refereeReplyFiled,at=world._tmTime.receipts[filed?.period];
   assert.deepEqual(plain(filed),{id:l.id,from:g.playerCharacterId,to:l.toId,period:'time:3'});
   assert.deepEqual(plain([at.fromDay,at.toDay,at.toTurn]),[60,90,4]);
   assert(l.replyTurn<world.turn,'the old estimate is not the date when this archived reply is first visible');
  }
 };
 let turn,queue,last,serial=0,history=0;
 const errors=[];
 w.hook((conv,opt)=>{
  try{
   assert.doesNotMatch(JSON.stringify(conv),/谨问南京秋日诸君|一对一原拟稿|臣毛一鹭|臣毕自严/);
   if(opt.id==='referee-chronicle'){
    history++;assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
    return reply('{"order":[],"style":"annal"}');
   }
   if(turn!==g.turn){
    turn=g.turn;const all=[...conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm)].map(m=>m[1]);
    assert.equal(all.length,5);
    queue=all.map(matter=>['closeMatter',{matter,account:'本期无事，因本面未见其他可核新账'}]);
   }else{
    const r=conv.messages.at(-1).results?.[0];
    assert(r&&r.name===last[0]&&!r.isError,r?.content);assert.match(r.content,/已结/);
   }
   last=queue.shift();
   return last?reply('',[{name:last[0],input:last[1],id:'opening-mail-'+(++serial)}]):reply('按所核范围收束。');
  }catch(e){errors.push(e);throw e;}
 });
 const read=(g,index,expected)=>{
  assert.equal(c.TM.SimTime.now(g),index*30);
  assert.equal(txt([g.guoku,g.neitang,g._publicTreasuryTransfers,g._edictTracker]),before);
  verifyMail(g,expected);filed(g,index);
 };
 for(const [i,status] of ['traveling','replying','returned'].entries()){
  assert(openRehearsalTurn(game));
  if(i===2&&abortArrival)disk.options.holdWrites=true;
  const started=accept(s.at(-1));
  if(i===2&&abortArrival){
   const pending=()=>disk.transactions.find(x=>x.mode==='readwrite'&&!x.finished&&!x.aborted);
   (await until(pending,'pre-turn checkpoint before the real mail return')).complete();
   const next=await until(pending,'atomic archive with the actual arrived replies');
   assert(next.staged.length>=2);
   read(g,3,'returned');
   assert.deepEqual(freshIds(),[]);
   assert(ids.every(id=>game.letters.letter(id).reply===''));
   next.abort();await started;
   assert(node(s.at(-1),'p',/本回合没有提交.*已还原/));
   assert.deepEqual(advances,[2,3]);assert.equal(w.online(),0);
   read(c.GM,2,'replying');assert.deepEqual(freshIds(),[]);
   for(const k of ['slot_0','autosave'])read((await db.api.load(k)).gameState.GM,2,'replying');
   console.log('PASS an aborted canonical mail return is never advertised, published or filed');
   return;
  }
  await started;
  if(errors.length)throw errors[0];
  const result=s.at(-1);assert.equal(result.opts.title,'预演回报',w.errors.join('\n'));
  assert.match(node(result,'p').textContent,/写入预演存档/);result.close('ok');
  read(g,i+1,status);
  for(const k of ['slot_0','autosave'])read((await db.api.load(k)).gameState.GM,i+1,status);
  if(i<2){
   assert(ids.every(id=>game.letters.letter(id).reply===''),'paper being drafted or carried is not readable before delivery');
   assert.deepEqual(freshIds(),[]);
  }else assert.deepEqual(freshIds(),[...ids].sort());
 }
 assert.deepEqual(ticks,[0,30,60]);assert.deepEqual(advances,[2,3,4]);assert.equal(history,3);
 const calls=w.asks();
 const box=w.openSaves({game,inGame:true,onLoaded:noop});
 const target=await until(()=>node(box,'button.q-yapai',/^启封$/),'original mail volume');
 const pending=target.props.onclick();await accept(s.at(-1));await pending;
 assert.equal(box.reason,'ok');assert.notEqual(c.GM,g);read(c.GM,3,'returned');
 assert.equal(game.refereeTrial.request().ready,false);
 // Old archives are not retroactively marked new simply because a route
 // estimate lies behind today's date. A wrong linked period is not filing.
 const stored=c.GM.letters[0],correct=stored._refereeReplyFiled;
 delete stored._refereeReplyFiled;
 assert(!freshIds().includes(stored.id),'the genuinely old unmarked record keeps legacy treatment');
 stored._refereeReplyFiled={...correct,period:'time:2'};
 assert(!freshIds().includes(stored.id),'wrong interval cannot prove the return');
 stored._refereeReplyFiled=correct;
 assert.deepEqual(freshIds(),[...ids].sort(),
  'two new original replies must be discoverable on the first actual reopening of the returned volume');
 const seat=c.GM.playerCharacterId;
 const another=c.GM.chars.find(ch=>ch.id!==seat&&!mail.receivers.some(r=>r.id===ch.id));
 assert(another);
 c.GM.playerCharacterId=another.id;
 assert(ids.every(id=>!game.letters.letter(id)));
 assert.deepEqual(freshIds(),[]);
 c.GM.playerCharacterId=seat;

 // Actual no-recipient desk shortcut: auto-open the first received paper
 // per existing behavior, then the other still stands at 新到 until read.
 await mail.letters.open();
 assert(find(mail.canvas,n=>n.tag==='span'&&n.textContent==='新到').length);
 const unread=freshIds();assert.equal(unread.length,1);
 const who=c.GM.letters.find(l=>l.id===unread[0]).to;
 const tap=find(mail.canvas,n=>n.tag.startsWith('button.lt-li.new')&&find(n,x=>x.tag==='b'&&x.textContent===who).length)[0];
 assert(tap);tap.props.onclick();
 assert(find(mail.canvas,n=>n.tag==='p.body'&&n.textContent.includes('臣'+who+'叩首·拜读圣函')).length);
 assert.deepEqual(freshIds(),[]);
 await mail.letters.close();
 await readMailInOriginalScreen(mail);
 assert.equal(w.asks(),calls);assert.equal(w.online(),0);
 console.log('PASS original letter UI and registered mail step: exact group draft separation, return without external transport, both saved slots and actual opened letters');
}
(async()=>{
 if(process.argv.includes('--song-history-stage-only')){
  for(const index of [1,0,2])await songHistoryStage({index});
  return songHistoryStage({abort:true});
 }
 if(process.argv.includes('--neutral-chronicle-only')){
  await neutralChronicleStage('valid');
  await neutralChronicleStage('settle');
  for(const kind of ['changed','cancel','disk','truncated'])await neutralChronicleStage(kind);
  console.log('PASS real book change, stop, disk abort and truncated response still do not publish');
  return require('./lib-referee-rehearsal-storage').invalidChronicleWithoutPublicDecree();
 }
 if(process.argv.includes('--craft-and-edict-only'))return openingCraftAndEdict();
 if(process.argv.includes('--original-craft-only'))return originalCraftStage();
 if(process.argv.includes('--submitted-memorial-only'))return submittedMemorialAcrossTurn();
 if(process.argv.includes('--held-memorial-draft-only'))return heldMemorialDraft();
 if(process.argv.includes('--natural-memorial-only'))return npcMemorialOpening();
 if(process.argv.includes('--npc-memorial-only'))return npcMemorialDelivery();
 if(process.argv.includes('--fractional-order-only'))return fractionalFaceOrder();
 await fractionalFaceOrder();await resumeWelcome();await heldMemorialDraft();await submittedMemorialAcrossTurn();await npcMemorialOpening();await npcMemorialDelivery();
 await openingToNextPeriod();await openingMailAcrossDays();await openingMailAcrossDays(true);
 await combined();await combined(true);await unresolvedPublication();await unresolvedPublication(true);
 console.log('PASS original NewUI confirmations, verified receipts and two slots; saved orders survive two real loads; a false completion leaves only its decree pending; genuine pre-save inconsistency restores the original state');
})().catch(e=>{console.error(e);process.exitCode=1;});
