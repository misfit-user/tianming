'use strict';
// Genuine forwarded introduction and actual NewUI letters component. Only
// the paint/animation ports and the small historical world are test doubles.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const {dailyFixture}=require('./lib-npc-daily-fixture');
const {saveBuilder,functionSource}=require('./lib-perf-round1');
const {fixture:storageFixture}=require('./lib-storage-read-deadlines');
const noop=()=>{};
let screenRoot;
function h(tag,props,...children){
 if(!props||typeof props!=='object'||props.tag||Array.isArray(props)){children.unshift(props);props={};}
 const n={tag,props,value:'',dataset:{},style:{},children:[],classList:{toggle:noop,add:noop,remove:noop},
  scrollWidth:500,clientWidth:500,addEventListener:noop,scrollIntoView:noop,focus:noop,
  querySelector(sel){return nodes(this).slice(1).find(x=>sel.startsWith('.')?x.tag.includes(sel):x.tag.split('.')[0]===sel)||null;},
  append(...items){this.children.push(...items.flat(Infinity).filter(x=>x!=null&&x!==false));}};
 n.contains=x=>nodes(n).includes(x);n.append(...children);return n;
}
const nodes=n=>n?.tag?[n,...n.children.flatMap(nodes)]:[];
const text=n=>typeof n==='string'?n:n?.children?.map(text).join('')||'';
let template;
async function screen(c){
 const exports=await (template||=esbuild.build({stdin:{contents:"export {game} from './ui/adapter/game.js'; export {bus} from './ui/core/bus.js'; export {createLetters} from './ui/screens/letters.js'; export {profileOf} from './ui/model/identity.js';",
  resolveDir:path.resolve(__dirname,'..')},bundle:true,write:false,platform:'browser',format:'cjs',plugins:[{name:'paint-only',setup(b){
   b.onResolve({filter:/^\.\.\/(core\/dom|kit\/index)\.js$/},a=>a.importer.endsWith('/screens/letters.js')?{path:a.path,namespace:'paper'}:null);
   b.onLoad({filter:/.*/,namespace:'paper'},a=>({contents:a.path.includes('/dom')?'export const {h,replaceChildren}=ports;':'export const {juan,qianzi,faceDot,loadFonts}=ports;'}));
  }}]}));
 const sheets=[],root=screenRoot=h('main'),ports={h,replaceChildren(n,...items){n.children=[];n.append(...items);},
  qianzi(_rows,o){return Object.assign(h('select'),{getValue:()=>o.value});},faceDot:()=>null,loadFonts:async()=>{},
  juan(opts){const s={opts,reason:null,get closing(){return this.reason!==null;},close(why){
   if(s.closing)return;s.reason=why;opts.onClosing?.(why);s.resolve();
  }};s.closed=new Promise(r=>{s.resolve=r;});sheets.push(s);return s;}};
 c.setTimeout=fn=>setImmediate(fn);
 const module={exports:{}};
 vm.runInContext('(function(module,ports){'+exports.outputFiles[0].text+'\n})',c)(module,ports);
 const {game,bus,createLetters,profileOf}=module.exports;
 const page=createLetters({root,game,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},profile:()=>profileOf(game.perspective())});
 return {game,bus,page,sheets};
}

async function run(choice,baseline){
 const c=dailyFixture(),g=c.GM,D=c.TM.NPC.DailyActivities;
 const old=c.add('former','旧本位',{isPlayer:true});
 const a=c.add('reader','塾中旧友'),b=c.add('broker','乡里中人'),me=c.add('weaver','织户白身'),stranger=c.add('stranger','无关旁人');
 Object.assign(g,{playerCharacterId:old.id,playerInfo:{characterId:old.id,characterName:old.name},
  _campaignId:'local-intro-fixture',_timelineId:'tml_local_intro_fixture'});
 c._$=()=>null;c.document.querySelector=()=>null;c.toast=noop;
 for(const f of ['tm-indices.js','tm-player-possess.js','tm-seat.js','tm-hongyan-office.js','tm-npc-daily-ui.js'])c.load(f);
 assert(c.TM.Player.possess(me.id).ok);
 const {game,bus,page}=await screen(c);
 const controls=label=>nodes(screenRoot).find(n=>n.tag.startsWith('button.slip')&&text(n)===label);
 const source=D.submitNPC(a,{actionId:'original-introduction',activityKind:'introduction',targetId:b.id,thirdPartyId:me.id});
 assert.equal(source.outcome,'submitted',source.reason);
 const plan=()=>D.get(source.planId);
 c.deliver();
 assert.equal(c.step(b,plan(),'respond','accept').outcome,'submitted');c.deliver();
 assert.equal(c.step(b,plan(),'forward').outcome,'submitted');
 const offer=()=>plan().messages.find(m=>m.kind==='introduction_offer');
 assert.equal(offer().status,'in_transit');assert(!D.view(plan(),me));assert(!game.letters.letter(offer().id));
 assert(!D.view(plan(),stranger));assert(!plan().localActivity.contact);
 c.deliver();assert.equal(offer().status,'delivered');assert.equal(offer().deliveryRef.toId,me.id);
 assert.equal(D.view(plan(),me).nextPhase,'respond');
 const legacy={querySelector:()=>null};c.TM.NPC.DailyUI.render(legacy);
 assert.match(legacy.innerHTML,/data-daily-answer="accept">接受/);
 assert.equal(game.perspective().id,me.id);assert(!game.perspective().ruler);
 assert.equal(game.letters.letter(offer().id).content,offer().content);
 await page.open();
 assert(nodes(screenRoot).some(n=>n.tag==='div.lt-flow'&&text(n).includes(offer().content)));
 if(baseline){
  assert(!controls('同意先通书'));assert(!controls('婉拒引见'));
  assert(!game.letters.letter(offer().id).can.reply);
  assert.equal(plan().messages.length,3);
  console.log('BASELINE: exact forward and actual non-ruler NewUI paper, missing original consent / refusal available in classic UI');
  await page.close();return;
 }

 // Closing the original letter is reading only; reopening uses the same
 // actual paper (now marked read), not an extra message.
 const initial=controls('同意先通书');
 assert(initial&&controls('婉拒引见'));
 await page.close();initial.props.onclick();assert.equal(plan().messages.length,3);
 const builder=saveBuilder(),db=storageFixture().c.TM_SaveDB;await db.open();
 const lifecycle=fs.readFileSync(path.join(__dirname,'../tm-save-lifecycle.js'),'utf8');
 vm.runInContext(['_tmHasOwn','_restoreSavedFields'].map(n=>functionSource(lifecycle,n)).join('\n'),c);
 async function reload(slot){
  const prepared=builder.c._buildSaveState({format:'idb',detach:true,gm:c.GM,p:c.P});
  assert(await db.save(slot,prepared,{name:'引见原卷',turn:c.GM.turn,type:'manual'}));
  const saved=await db.load(slot);assert(saved?.gameState?.GM?._npcActionState?.receipts);
  c.GM=saved.gameState.GM;c.P=saved.gameState.P;c._restoreSavedFields();
  bus.emit('game:entered',{});
 }
 const shelf=()=>nodes(screenRoot).find(n=>n.tag.startsWith('button.lt-li')&&text(n).includes('待答引见'));
 await reload('slot_1');await page.open();
 const unrelated=()=>JSON.stringify([c.GM.affinityMap,c.GM.treaties,c.GM.guoku]);
 const beforeUnrelated=unrelated();
 assert(shelf(),'a restored and already-read original remains reachable under 来函');
 shelf().props.onclick();
 assert(controls('同意先通书'));
 const oldControl=controls('同意先通书');
 assert(game.observe(stranger.id).ok);assert(!controls('同意先通书'));assert(!shelf());oldControl.props.onclick();
 game.stopObserving();assert.equal(plan().messages.length,3);
 assert(game.possess(stranger.id).ok);
 assert.equal(game.letters.letter(offer().id),null);assert(!shelf());
 oldControl.props.onclick();assert.equal(plan().messages.length,3);
 assert(game.possess(me.id).ok);bus.emit('game:entered',{});
 const book=c.GM._npcActionState.receipts,key=JSON.stringify([offer().actionId,'forward']),receipt=book[key];
 assert(receipt?.result?.planId===plan().id);
 delete book[key];bus.emit('clock:day',{});
 assert(!game.letters.letter(offer().id).localIntroduction&&!shelf(),'unwitnessed old projection cannot grant a choice');
 book[key]=receipt;
 const delivery=offer().deliveryRef;offer().deliveryRef={...delivery,toId:stranger.id};
 assert(!game.letters.letter(offer().id).localIntroduction);
 offer().deliveryRef=delivery;
 const paper=c.GM.letters.find(l=>l.id===offer().id);
 const originalText=paper.content;paper.content='无原据的答复';assert(!game.letters.letter(offer().id).localIntroduction);
 paper.content=originalText;
 bus.emit('clock:day',{});
 assert(shelf());shelf().props.onclick();
 const yesterday=controls('同意先通书');
 c.GM.turn++;c.deliver();bus.emit('clock:day',{});
 yesterday.props.onclick();assert.equal(plan().messages.length,3,'stale dated control cannot answer');
 const own=controls(choice==='accept'?'同意先通书':'婉拒引见');
 assert(own);own.props.onclick();own.props.onclick();
 const replies=()=>plan().messages.filter(m=>m.kind==='third_response');
 assert.equal(replies().length,1);assert.equal(replies()[0].data.response,choice);
 assert.equal(replies()[0].fromId,me.id);assert.equal(replies()[0].toId,b.id);
 assert.equal(replies()[0].status,'in_transit');
 const playerReceipt=c.GM._npcActionState.receipts[JSON.stringify([replies()[0].actionId,'respond'])].result;
 assert.equal(playerReceipt.source,'daily-human');assert.equal(playerReceipt.planId,plan().id);
 assert(!shelf()&&!controls('同意先通书'));
 assert(!plan().localActivity.contact);assert(!D.contactFor(D.person(me.id),D.person(a.id)));
 assert(!plan().messages.some(m=>m.kind==='introduction_result'),'player choice is not the intermediary report');
 assert.equal(D.plans().length,1,'an answer does not start a new interaction');
 await reload('slot_2');
 assert.equal(replies().length,1);assert.equal(replies()[0].status,'in_transit');
 assert(!controls('同意先通书')&&!shelf());own.props.onclick();
 assert.equal(replies().length,1);assert(!plan().localActivity.contact);
 c.GM.turn++;c.deliver();bus.emit('clock:day',{});
 assert.equal(plan().status,'ready_report');assert(!plan().localActivity.contact);
 const queue=[],timer=c.setTimeout;c.setTimeout=fn=>queue.push(fn);
 c.load('tm-npc-local-ai.js');
 c.TM.NPC.LocalAI.wake('turn');for(let n=0;queue.length;n++){assert(n<8);queue.shift()();}
 c.setTimeout=timer;
 const result=plan().messages.filter(m=>m.kind==='introduction_result');
 assert.equal(result.length,1);assert.equal(result[0].fromId,b.id);assert.equal(result[0].toId,a.id);
 assert.equal(result[0].status,'delivered');assert.equal(result[0].data.response,choice);
 if(choice==='accept'){
  assert.equal(plan().status,'done');
  assert.equal(D.contactFor(D.person(me.id),D.person(a.id))?.mode,'correspondence');
  assert.equal(plan().localActivity.contact.sourceMessageId,result[0].id);
 }else{
  assert.equal(plan().status,'rejected');assert(!D.contactFor(D.person(me.id),D.person(a.id)));
 }
 await reload('slot_3');
 assert.equal(replies().length,1);assert(!shelf()&&!controls('同意先通书'));
 assert.equal(plan().messages.filter(m=>m.kind==='introduction_result').length,1);
 assert.equal(D.person(me.id).location,'城内');assert.equal(D.person(a.id).location,'城内');
 assert.equal(unrelated(),beforeUnrelated,'native introduction does not change affection, treaties or stock');
 assert.deepEqual(c.apiAttempts,[]);
 await page.close();
 console.log('PASS local introduction '+choice+': true forwarded original, actual human reply once, original intermediary report after the clock, actual save field readback');
}
(async()=>{const before=process.argv.includes('--baseline');await run('accept',before);if(!before)await run('reject',false);})().catch(e=>{console.error(e);process.exitCode=1;});
