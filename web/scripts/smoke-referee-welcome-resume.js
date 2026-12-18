'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {h,pick,text,load}=require('./smoke-referee-native-edict-archive');
const noop=()=>{},identity=x=>x;
async function run(){
 const w=await enter(),{c,game:g,B,db}=w;
 const sheets=[];
 const juan=opts=>{
  let finish;const s={opts,reason:'',get closing(){return !!this.reason;},closed:new Promise(r=>{finish=r;}),
    close(r){if(!s.closing){s.reason=r;opts.onClosing?.(r);finish(r);}}};sheets.push(s);return s;
 };
 c.document={getElementById:()=>null,body:h('body')};
 const cover=()=>({painted:Promise.resolve(),done:noop});
 let ordinarySettings=0,modeReads=0;
 const support={h,juan,num:identity,openSettings:()=>{ordinarySettings++;},homeMode:()=>{modeReads++;return 'desk';},
   guideOf:()=>[['开局要点','本位行事']],replaceChildren:(n,...kids)=>n.replaceChildren(...kids),cover,bus:{on:()=>noop,emit:noop},
   yapai:noop,qianzi:noop,zhou:noop,loadFonts:noop,SHOTS:{title:{}},TITLE_TO_DESK:[],profileOf:noop,
   demoBuild:()=>false,fullscreenSupported:()=>false};
 const welcome=load(c,'ui/screens/welcome.js',support),saves=load(c,'ui/screens/saves.js',support);
 const title=load(c,'ui/screens/title.js',{...support,openSaves:saves});
 const profile=()=>({guideTitle:'临朝须知'});
 const game={config:{canQuit:()=>false,aiConfig:()=>{assert.fail('isolated welcome must not request model configuration');}},
  refereeTrial:{isWorld:()=>true,hasLiveSession:()=>B.ownsView(c.GM,c.P),
    worldIdentity:()=>c.GM._campaignId+':'+c.GM._timelineId,request:()=>B.request()},
  perspective:()=>({name:'元首'}),scenarios:()=>[],on:()=>noop,
  select:{date:()=>({turn:c.GM.turn,text:c.GM.turn===1?'首日':'第二期'}),
   situation:()=>({player:{name:'元首'},factions:[],contradictions:[]})}};
 const splash=()=>sheets.at(-1),latest=()=>text(splash().opts.content);
 g._savedTyrantSelected=['play_craft'];
 assert(!B.request().ready,'a live rehearsal may still have an unsubmitted draft');
 welcome({game,profile});delete g._savedTyrantSelected;
 assert.equal(splash().opts.title,'天下大势');
 assert.match(latest(),/每回合在「推演」里确认/);assert.match(latest(),/临朝须知/);
 splash().close('ok');
 assert.equal(w.asks(),0);
 assert(await c.SaveManager.saveToSlot(1,'首日原本·尚未推演'));
 const before=await db.api.load('slot_1');
 assert.equal(before.gameState.GM.turn,1);
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 const both=await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k))),asks=w.asks();
 assert.equal(both[0].gameState.GM.turn,2);assert(asks>0);
 c.fullLoadGame=async({gameState})=>{c.GM=gameState.GM;c.P=gameState.P;c._tmForkLoadedTimeline(c.GM,'title fixture read');c._tmLoadGen++;return true;};c.closeSaveManager=noop;
 let entered=0;
 game.saves={list:async()=>{
   const rows=await Promise.all([1,0].map(i=>db.api.load('slot_'+i)));
   return {slots:rows.map((v,i)=>({name:v.name||v.gameState.GM.saveName,turn:v.turn,key:'slot:'+(1-i),auto:i===1})),pre:null,desktop:[]};
 },load:async key=>assert(await c.SaveManager.loadFromSlot(Number(key.split(':')[1])))};
 const stage=h('main'),menu=title({root:stage,stage,game,study:{onFrame:noop,setShot:noop},onEnter:async()=>{entered++;welcome({game,profile});}});
 async function resume(which){
  await menu.show();
  pick(stage,n=>n.tag?.startsWith('button')&&text(n).startsWith('續卷')).props.onclick();
  const shelf=splash();
  let row;
  for(let i=0;i<500&&!row;i++){
    row=pick(shelf.opts.content,n=>n.tag?.startsWith('div.sv-card')&&pick(n,x=>x.tag==='h4'&&String(text(x)).includes(which)));
    if(!row)await new Promise(r=>setImmediate(r));
  }
  assert(row,'wanted the real existing archive card');
  await pick(row,n=>n.tag==='button.q-yapai'&&text(n)==='启封').props.onclick();
  assert.equal(shelf.reason,'ok');return shelf;
 }
 const first=await resume('首日原本');
 assert.notEqual(splash(),first);assert.equal(c.GM.turn,1);assert.equal(entered,1);
 assert.match(latest(),/预演资格已结束.*仍可查阅/);
 assert.doesNotMatch(latest(),/每回合在「推演」里确认|临朝须知|密钥未配/);
 assert.deepEqual(Array.from(splash().opts.actions,x=>x.label),['查阅此卷']);
 assert.equal(B.request().ready,false);splash().close('ok');
 const next=await resume(String(both[1].name||both[1].gameState.GM.saveName));
 assert.equal(splash(),next,'second-period archive does not open a first-day/no-key guide');
 assert.equal(entered,2);assert.equal(c.GM.turn,2);assert(!B.request().ready);
 assert.equal(c.GM.shijiHistory[0].shizhengji,w.R.PublicHistory.text);
 assert.deepEqual(await db.api.load('slot_1'),before);
 assert.deepEqual(await Promise.all(['autosave','slot_0'].map(k=>db.api.load(k))),both);
 assert.equal(w.asks(),asks);assert.equal(w.factories(),1);assert.equal(w.online(),0);
 assert.equal(modeReads,1,'the read-only archive cannot reopen the original actionable guide');
 assert.equal(ordinarySettings,0);
 const count=sheets.length;
 welcome({game:{...game,refereeTrial:{isWorld:()=>false},config:{aiConfig:()=>({configured:false})}},profile});
 assert.equal(sheets.length,count+1);assert.equal(splash().opts.title,'密钥未配','ordinary no-key guidance stays in the normal game');
 console.log('PASS actual title continue and first-day welcome: active offline trial, first-day read-only archive, dated public history and unchanged slots.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
