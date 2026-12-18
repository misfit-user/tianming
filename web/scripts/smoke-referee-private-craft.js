'use strict';
const assert=require('node:assert/strict');
const {prepareAuthor,installJudge}=require('./smoke-referee-exam-quota-turn');
const {h,pick,text,load}=require('./smoke-referee-native-edict-archive');
const noop=()=>{},plain=x=>JSON.parse(JSON.stringify(x));
async function run(){
 const w=await prepareAuthor(),{c,game:g,db,B}=w;
 c.load('tm-mechanics-world.js');
 const system=c.TyrantActivitySystem,actor=()=>c.GM.chars.find(a=>a.id===g.playerCharacterId);
 actor().stress=55;
 const count=x=>x._tyrantHistory?.filter(v=>!!v.refereeCraft).length||0;
 const view=()=>B.craftView();
 const roots=h('main'),E=load(c,'ui/adapter/edict.js',{}),sheets=[];
 c.addEventListener=noop;
 E.installBridge();
 const make=load(c,'ui/screens/edict.js',{h,replaceChildren:(el,...kids)=>el.replaceChildren(...kids),num:x=>x,
   qianzi:()=>({getValue:()=> 'elegant'}),bus:{emit:noop},loadFonts:async()=>{},homography:()=>'',juan(opts){
     const s={opts,reason:'',get closing(){return !!this.reason;},close(r){s.reason=r;}};sheets.push(s);return s;
   }});
 const study={onFrame:noop,setShot:noop,setMemorialPaper:noop};
 const game={edict:E,select:{date:()=>({text:'首月'})},on:()=>noop,perspective:()=>({previewing:false})};
 const screen=make({root:roots,study,game,profile:()=>({desk:'御案',docket:{name:'原折'},ling:{},channels:[]})});
 const privateBtn=name=>pick(roots,n=>n.tag?.startsWith('button')&&text(n)===name);
 const confirmButton=()=>pick(roots,n=>n.tag==='button.ed-craft-confirm');
 const receiptText=()=>pick(roots,n=>n.tag==='p.ed-craft-receipt')?.textContent;
 const accept=s=>s.opts.actions[0].onclick({close:r=>s.close(r)});
 await screen.open('conduct');
 assert(B.request().ready);
 privateBtn('沉迷杂艺').props.onclick();assert.deepEqual(plain(B.request().draftKinds),['activity']);
 assert.equal(actor().stress,55);assert.equal(count(g),0);
 assert(confirmButton(),'the original 行 sheet lets the player deliberately confirm this one act');
 confirmButton().props.onclick();const cancelled=sheets.at(-1);cancelled.close('cancel');accept(cancelled);
 assert.equal(actor().stress,55);assert.equal(count(g),0);
 confirmButton().props.onclick();const stale=sheets.at(-1);
 actor().stress=60;accept(stale);assert.equal(actor().stress,60);assert.equal(count(g),0);actor().stress=55;
 privateBtn('罢朝不出').props.onclick();
 const conduct=pick(roots,n=>n.tag==='textarea.ed-conduct');
 conduct.value='另有本期行止未拟毕。';conduct.props.oninput();
 assert(await c.SaveManager.saveToSlot(1,'原待选活动'));
 const prior=await db.api.load('slot_1');assert.deepEqual(plain(prior.gameState.GM._savedTyrantSelected),['play_craft','skip_court']);
 confirmButton().props.onclick();const confirmed=sheets.at(-1);accept(confirmed);accept(confirmed);
 assert.equal(actor().stress,40);assert.equal(g._tyrantDecadence,5);assert.equal(count(g),1);
 assert.match(receiptText(),/55 → 40/);assert(view().spent);
 assert(!confirmButton());assert(privateBtn('沉迷杂艺').props.disabled);
 assert.deepEqual(plain(system.selectedActivities),['skip_court']);
 assert.deepEqual(plain(B.request().draftKinds),['conduct','activity']);
 assert.equal(conduct.value,'另有本期行止未拟毕。');
 assert.deepEqual(await db.api.load('slot_1'),prior);
 privateBtn('罢朝不出').props.onclick();conduct.value='';conduct.props.oninput();
 assert(B.request().ready);await screen.close();
 installJudge(w,{requested:false});
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 const stored=[];
 for(const key of ['autosave','slot_0']){
  const x=(await db.api.load(key)).gameState.GM;stored.push(x);
  assert.equal(count(x),1);assert.equal(x.chars.find(a=>a.id===g.playerCharacterId).stress,40);assert(!x._savedTyrantSelected?.length);
  assert.doesNotMatch(JSON.stringify(x.shijiHistory),/杂艺|55 → 40/);
 }
 await screen.open('conduct');
 privateBtn('沉迷杂艺').props.onclick();confirmButton().props.onclick();accept(sheets.at(-1));
 assert.equal(actor().stress,25);assert.equal(count(g),2);await screen.close();
 const backend=[...w.worldBooks.backings.values()][0];backend.options.holdWrites=true;
 const pending=()=>backend.transactions.find(n=>n.mode==='readwrite'&&!n.finished&&!n.aborted);
 const nextWrite=async()=>{
  const end=Date.now()+4000;
  while(!pending()&&Date.now()<end)await new Promise(r=>setImmediate(r));
  assert(pending());return pending();
 };
 installJudge(w,{requested:false});
 const round=B.run(B.request().ticket);
 (await nextWrite()).complete();(await nextWrite()).abort();
 assert.equal((await round).state,'rolled-back');
 assert.equal(actor().stress,25);assert.equal(count(g),2,'a turn abort preserves the separately confirmed human act, not a new turn');
 for(const key of ['autosave','slot_0'])assert.equal(count((await db.api.load(key)).gameState.GM),1);
 backend.options.holdWrites=false;
 c.fullLoadGame=async({gameState})=>{c.GM=gameState.GM;c.P=gameState.P;c._tmLoadGen++;return true;};c.closeSaveManager=noop;
 assert(await c.SaveManager.loadFromSlot(0));assert.equal(count(c.GM),1);assert.equal(actor().stress,40);
 await screen.open('conduct');assert.match(receiptText(),/55 → 40/);assert(!view().active&&!confirmButton()&&!B.request().ready);
 assert.throws(()=>E.togglePrivate('play_craft'),/只供查阅/);
 assert.equal(w.online(),0);
 // Ordinary queued behavior still owns its original monthly batch calculations.
 c.addEB=noop;c.random=()=>0;actor().stress=40;
 system.selectedActivities=['play_craft'];const old=system.applyEffects(system.collectActivities());
 assert.equal(old.totalStress,-15);assert.equal(actor().stress,25);assert.equal(count(c.GM),1);
 assert.deepEqual(plain(c.GM._tyrantHistory.at(-1)),{turn:2,acts:['play_craft']});
 console.log('PASS actual 行 confirm, cancel and stale input, single normal stress effect, retained other drafts and exact private archive.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
