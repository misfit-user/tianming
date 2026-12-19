'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const acorn=require('acorn');
const {setup,issue,installJudge}=require('./smoke-referee-exam-quota-turn');
const {tick}=require('./lib-storage-read-deadlines');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const run=w=>w.B.run(w.B.request().ticket);
function expose(c,file,keys){
  let text=read(file).replace(/^import .*$/gm,'').replace(/^export /gm,'');
  if(file==='ui/adapter/config.js')text='(function(){'+text+'\nObject.assign(globalThis,{lessonConfig:{'+keys.join(',')+'}});})();';
  else text+='\nObject.assign(globalThis,{'+keys.join(',')+'});';
  vm.runInContext(text,c,{filename:file});
}
function fn(c,file,name){
  const src=read(file),n=acorn.parse(src,{ecmaVersion:'latest'}).body.find(n=>n.type==='FunctionDeclaration'&&n.id.name===name);
  assert(n,name);vm.runInContext(src.slice(n.start,n.end),c,{filename:file});
}
function fixtures(c){
  const inputs={},toasts=[],events=new Map();
  const emit=e=>{for(const fn of events.get(e)||[])fn();};
  const on=(ev,fn)=>{
    if(!events.has(ev))events.set(ev,new Set());
    events.get(ev).add(fn);
    return ()=>events.get(ev).delete(fn);
  };
  class Node{
    constructor(tag,attrs,children){this.tag=tag;Object.assign(this,attrs);this.children=children;this.events={};}
    addEventListener(type,f){this.events[type]=f;}
    fire(type){this.events[type]();}
  }
  const h=(tag,...args)=>{
    const a=args[0],attrs=a&&typeof a==='object'&&!Array.isArray(a)&&!(a instanceof Node)?args.shift():{};
    const node=new Node(tag,attrs,args.flat(Infinity).filter(Boolean));if(node.id)inputs[node.id]=node;return node;
  };
  const game={refereeTrial:{isWorld:()=>false},on};
  Object.assign(c,{game,h,juan:opts=>({...opts,closed:Promise.resolve()}),
    qianzi:()=>h('div'),kaiguan:()=>h('div'),replaceChildren:(el,...children)=>{el.children=children;},bus:{emit(_,e){toasts.push(e.text);}}});
  expose(c,'ui/adapter/config.js',['lessonLimit','setLessonLimit','refereeCallLimit','setRefereeCallLimit','refereeWaitLimit','setRefereeWaitLimit','refereeCharsLimit','setRefereeCharsLimit','inference','setInference','refereeLessons','prepareLessonRemoval','confirmLessonRemoval','lessonRemovalPending','cancelLessonRemoval','STYLES']);
  game.config=c.lessonConfig;
  expose(c,'ui/screens/settings.js',['openSettings']);
  return {game,inputs,toasts,emit};
}
async function publicMethods(){
  const w=await setup(),{c,game:g,B,db}=w,ui=fixtures(c);
  const find=(x,tag)=>x?.tag===tag?x:(x?.children||[]).map(n=>find(n,tag)).find(Boolean);
  const rows=()=>c.lessonConfig.refereeLessons(), serialized=x=>JSON.stringify(x);
  ui.game.refereeTrial.isWorld=()=>true;
  const sheet=c.openSettings(), box=find(sheet.content,'div.st-referee-lessons'), button=find(sheet.content,'button');
  assert(box.hidden);assert(!serialized(sheet.content).includes('取士额不等于开科'));
  button.onclick();assert(!box.hidden);assert.match(serialized(box),/没有可核阅/);

  const disk=[...w.worldBooks.backings.values()][0];
  disk.options.holdWrites=true;installJudge(w,{lesson:{}});
  const playing=B.run(B.request().ticket,{onProgress(stage){
    if(stage==='settling')assert.equal(rows(),null,'tentative lesson is not settings data');
  }});
  const next=async()=>{
    const pending=()=>disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
    const until=Date.now()+4000;
    while(!pending()&&Date.now()<until)await tick();
    assert(pending());return pending();
  };
  (await next()).complete();
  const pair=await next();
  assert.equal(rows(),null);
  disk.options.holdWrites=false;pair.complete();
  assert.equal((await playing).state,'committed',w.errors.join('\n'));
  for(const slot of ['slot_0','autosave'])assert.equal((await db.api.load(slot)).gameState.GM._refereeLessons.length,1);

  const expected=[{title:'取士额不等于开科',when:'有原颁行的取士额诏',
    method:'分开取士名额与开科、阅卷、录取；照原诏和新额核结果。',turn:1}];
  assert.equal(serialized(rows()),serialized(expected));
  ui.emit('game:advanced');assert.match(serialized(box),/取士额不等于开科.*第 1 回合收录/);
  assert.doesNotMatch(serialized(box),/350|370|edict-|origina[l]?-quota|甲国|r[0-9]/);
  const [record]=g._refereeLessons,original=g.edicts[0],saved=g._edictTracker[0].outcomes[0]._refereeReceipt;
  saved.number='r999';ui.emit('game:changed');assert.match(serialized(box),/没有可核阅/);
  saved.number=record.receipt;ui.emit('game:changed');assert.match(serialized(box),/取士额不等于开科/);
  original.visibility='private';assert.equal(serialized(rows()),'[]');
  delete original.visibility;
  g._refereeLessons.push({...record});
  assert.equal(serialized(rows()),'[]','ambiguous records are not shown');
  g._refereeLessons.pop();
  g._refereeLessons=[{...record,rule:'fillVacancy',practice:'confirm-seat-ledger'}];
  assert.equal(serialized(rows()),'[]','no grant to read private appointment methods');
  g._refereeLessons=[record];

  c.__newui={game:{perspective:()=>({previewing:true})}};
  ui.emit('view:changed');assert.equal(rows(),null);assert(box.hidden);assert.deepEqual(box.children,[]);
  c.__newui.game.perspective=()=>({previewing:false});
  button.onclick();assert(box.hidden);assert.deepEqual(box.children,[]);
  const reopened=c.openSettings(),button2=find(reopened.content,'button'),list2=find(reopened.content,'div.st-referee-lessons');
  button2.onclick();assert.match(serialized(list2),/取士额不等于开科/);
  const drop=find(list2,'button');assert.match(serialized(drop),/移除这条心得/);
  drop.onclick();assert.equal(c.lessonConfig.lessonRemovalPending(),false,'opening the confirmation cannot queue removal');
  const choice=find(list2,'button');assert.match(serialized(choice),/确认待移除/);
  choice.onclick();assert.equal(c.lessonConfig.lessonRemovalPending(),true);
  assert.match(serialized(list2),/只有存档确认后才移除/);
  assert.equal(g._refereeLessons.length,1,'native confirmation has not changed the live or durable book');
  const cancel=find(list2,'button');assert.match(serialized(cancel),/取消待移除/);
  cancel.onclick();assert.equal(c.lessonConfig.lessonRemovalPending(),false);
  reopened.onClosing();assert.deepEqual(list2.children,[]);
  drop.onclick();choice.onclick();assert.equal(c.lessonConfig.lessonRemovalPending(),false,'closed settings do not admit late clicks');
  B.retire();assert.equal(rows(),null,'a separate ordinary or read-only view cannot read the active archive list');
  assert.equal(w.online(),0);
}
async function main(){
  const w=await setup(),c=w.c,key='refereeLessonLimit';
  const p=c.TM.Referee.LessonLimit;
  const basePrefs=c.P.conf||{};
  const scoped=c.TM.RefereeRehearsalStorage.scopedStorage();
  w.worldBooks.storage.setItem('tm_P_lite','ordinary untouched');
  for(const name of ['saveP','_tmPersistLiteSkeleton','_tmLiteSafeConf','_tmStripAiKeyView'])fn(c,'tm-utils.js',name);
  const ui=fixtures(c);
  assert.equal(p.read(),200);
  assert.equal(c.openSettings({tab:'infer'}).title,'典章');
  assert.equal(ui.inputs['st-referee-call-limit'],undefined);
  let field=ui.inputs['st-referee-lesson-limit'];
  assert.equal(field.value,200);
  field.value='1.5';field.fire('change');assert.equal(field.value,'200');assert.equal(scoped.getItem('tm_referee_lesson_limit'),null);
  ui.game.refereeTrial.isWorld=()=>true;
  const rehearsal=c.openSettings({tab:'infer'});
  assert.equal(rehearsal.title,'离线预演');
  const chars=ui.inputs['st-referee-chars-limit'];
  chars.value='100000';chars.fire('change');
  assert.equal(chars.value,'100000');assert.equal(w.B.request().charsLimit,100000);
  assert.equal(scoped.getItem('rehearsal_chars_limit'),'100000');
  chars.value='0';chars.fire('change');assert.equal(w.B.request().charsLimit,undefined);
  const time=ui.inputs['st-referee-wait-limit'];
  time.value='2';time.fire('change');
  assert.equal(time.value,'2');assert.equal(w.B.request().waitLimit,2);
  assert.equal(scoped.getItem('rehearsal_wait_limit'),'2');
  time.value='0';time.fire('change');assert.equal(w.B.request().waitLimit,undefined);
  const usage=ui.inputs['st-referee-call-limit'];
  usage.value='1.5';usage.fire('change');assert.equal(usage.value,'0');
  usage.value='5';usage.fire('change');assert.equal(usage.value,'5');assert.equal(w.B.request().callLimit,5);
  assert.equal(scoped.getItem('rehearsal_call_limit'),'5');
  assert.equal(w.worldBooks.storage.getItem('rehearsal_call_limit'),null);
  usage.value='0';usage.fire('change');assert.equal(w.B.request().callLimit,undefined);
  rehearsal.onClosing();
  usage.value='7';usage.fire('change');assert.equal(w.B.request().callLimit,undefined);
  c.openSettings({tab:'infer'});
  field=ui.inputs['st-referee-lesson-limit'];field.value='1';field.fire('change');
  assert.equal(c.P.conf[key],1);assert.equal(scoped.getItem('tm_referee_lesson_limit'),'1');
  assert.equal(w.worldBooks.storage.getItem('tm_referee_lesson_limit'),null);
  assert.equal(w.worldBooks.storage.getItem('tm_P_lite'),'ordinary untouched');
  assert.equal(c.P.conf.gameMode,basePrefs.gameMode);
  installJudge(w,{lesson:{}});assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.equal(w.game._refereeLessons.length,1);
  field.value='0';field.fire('change');assert.equal(p.read(),0);
  issue(w,370,390);
  installJudge(w,{offerAvailable:false,readLesson:{prior:w.game.edicts[0].id,present:true}});
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.equal(w.game._refereeLessons.length,1);assert.equal(w.c.P.keju.quotaPerExam,390);
  field.value='1001';field.fire('change');assert.equal(p.read(),0);
  c.TM_SaveDB.assertWritable=()=>{throw Error('read only');};
  field.value='5';field.fire('change');assert.equal(p.read(),0);assert.equal(ui.toasts.at(-1),'read only');
  assert.equal(w.online(),0);
  const device=new Map();
  const legacy=vm.createContext({TM:{Referee:{}},P:{conf:{},ai:{}},document:{querySelectorAll:()=>[]},
    localStorage:{getItem:k=>device.get(k)||null,setItem:(k,v)=>device.set(k,v)},toast:()=>{},saveP:()=>{},_sDeviceSettingsReady:()=>true,
    _$:k=>k==='s-referee-lesson-limit'?{value:legacy.value}:null,
    _sApplyPrimaryApiFields(){legacy.writes++;},value:'1001',writes:0});
  legacy.window=legacy;
  vm.runInContext(read('tm-referee-turn.js'),legacy);
  fn(legacy,'tm-patches.js','sSaveAll');
  assert.equal(legacy.sSaveAll(),false);assert.equal(legacy.writes,0);
  legacy.value='0';legacy.sSaveAll();assert.equal(legacy.P.conf[key],0);assert.equal(device.get('tm_referee_lesson_limit'),'0');assert.equal(legacy.writes,1);
  console.log('PASS classic and new settings entry: normal/isolated controls, numeric validation, read-only store, capped new lessons without deleting or hiding existing, true scoped prefs');
}
(async()=>{await main();await publicMethods();console.log('PASS original isolated settings display only verified public methods after durable paired storage');})().catch(e=>{console.error(e);process.exitCode=1;});
