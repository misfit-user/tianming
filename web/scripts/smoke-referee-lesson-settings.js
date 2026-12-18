'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const acorn=require('acorn');
const {setup,issue,installJudge}=require('./smoke-referee-exam-quota-turn');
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
  const inputs={},toasts=[];
  class Node{
    constructor(tag,attrs,children){this.tag=tag;Object.assign(this,attrs);this.children=children;this.events={};}
    addEventListener(type,f){this.events[type]=f;}
    fire(type){this.events[type]();}
  }
  const h=(tag,...args)=>{
    const a=args[0],attrs=a&&typeof a==='object'&&!Array.isArray(a)&&!(a instanceof Node)?args.shift():{};
    const node=new Node(tag,attrs,args.flat(Infinity).filter(Boolean));if(node.id)inputs[node.id]=node;return node;
  };
  const game={refereeTrial:{isWorld:()=>false}};
  Object.assign(c,{game,h,juan:opts=>({...opts,closed:Promise.resolve()}),
    qianzi:()=>h('div'),kaiguan:()=>h('div'),replaceChildren:(el,...children)=>{el.children=children;},bus:{emit(_,e){toasts.push(e.text);}}});
  expose(c,'ui/adapter/config.js',['lessonLimit','setLessonLimit','inference','setInference','STYLES']);
  game.config=c.lessonConfig;
  expose(c,'ui/screens/settings.js',['openSettings']);
  return {game,inputs,toasts};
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
  let field=ui.inputs['st-referee-lesson-limit'];
  assert.equal(field.value,200);
  field.value='1.5';field.fire('change');assert.equal(field.value,'200');assert.equal(scoped.getItem('tm_referee_lesson_limit'),null);
  ui.game.refereeTrial.isWorld=()=>true;
  assert.equal(c.openSettings({tab:'infer'}).title,'离线预演');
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
main().catch(e=>{console.error(e);process.exitCode=1;});
