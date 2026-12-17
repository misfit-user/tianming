'use strict';
// Genuine original travel delivery and actual NewUI letters component. Only
// the paint/animation ports and the small historical world are test doubles.
const assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const {dailyFixture}=require('./lib-npc-daily-fixture');
const plain=x=>JSON.parse(JSON.stringify(x)), noop=()=>{};
function h(tag,props,...children){
 if(!props||typeof props!=='object'||props.tag||Array.isArray(props)){children.unshift(props);props={};}
 const n={tag,props,value:'',dataset:{},style:{},children:[],classList:{toggle:noop,add:noop,remove:noop},
  scrollWidth:500,clientWidth:500,addEventListener:noop,scrollIntoView:noop,focus:noop,
  querySelector(sel){return nodes(this).slice(1).find(x=>sel.startsWith('.')?x.tag.includes(sel):x.tag.split('.')[0]===sel)||null;},
  append(...items){this.children.push(...items.flat(Infinity).filter(x=>x!=null&&x!==false));}};
 n.append(...children);return n;
}
const nodes=n=>n?.tag?[n,...n.children.flatMap(nodes)]:[];
const text=n=>typeof n==='string'?n:n?.children?.map(text).join('')||'';
let template;
async function screen(c){
 const exports=await (template||=esbuild.build({stdin:{contents:"export {game} from './ui/adapter/game.js'; export {createLetters} from './ui/screens/letters.js'; export {profileOf} from './ui/model/identity.js';",
  resolveDir:path.resolve(__dirname,'..')},bundle:true,write:false,platform:'browser',format:'cjs',plugins:[{name:'paint-only',setup(b){
   b.onResolve({filter:/^\.\.\/(core\/dom|kit\/index)\.js$/},a=>a.importer.endsWith('/screens/letters.js')?{path:a.path,namespace:'paper'}:null);
   b.onLoad({filter:/.*/,namespace:'paper'},a=>({contents:a.path.includes('/dom')?'export const {h,replaceChildren}=ports;':'export const {juan,qianzi,faceDot,loadFonts}=ports;'}));
  }}]}));
 const sheets=[],root=h('main'),ports={h,replaceChildren(n,...items){n.children=[];n.append(...items);},
  qianzi(_rows,o){return Object.assign(h('select'),{getValue:()=>o.value});},faceDot:()=>null,loadFonts:async()=>{},
  juan(opts){const s={opts,reason:null,get closing(){return this.reason!==null;},close(why){
   if(s.closing)return;s.reason=why;opts.onClosing?.(why);s.resolve();
  }};s.closed=new Promise(r=>{s.resolve=r;});sheets.push(s);return s;}};
 c.setTimeout=fn=>setImmediate(fn);
 const module={exports:{}};
 vm.runInContext('(function(module,ports){'+exports.outputFiles[0].text+'\n})',c)(module,ports);
 const {game,createLetters,profileOf}=module.exports;
 const page=createLetters({root,game,study:{onFrame:noop,setMemorialPaper:noop,setShot:noop},profile:()=>profileOf(game.perspective())});
 return {game,page,sheets,row:()=>nodes(root).find(n=>n.tag==='button.lt-li.bare'&&text(n).includes('相约读札'))};
}
async function play(choice){
 const c=dailyFixture(),g=c.GM,D=c.TM.NPC.DailyActivities,M=c.TM.NPC.Meetings;
 g.mapData={locationBindingContract:{schema:'source-text-location-v2'},regions:[
  {id:'east',name:'东城',geographicCenter:[116,40],neighbors:['west']},
  {id:'west',name:'西城',geographicCenter:[117,40],neighbors:['east']}]};
 const former=c.add('former','旧本位',{location:'东城',isPlayer:true});
 const a=c.add('a','东城学友',{location:'东城'}),b=c.add('b','西城白身',{location:'西城'}),x=c.add('x','旁人',{location:'西城'});
 Object.assign(g,{playerCharacterId:former.id,playerInfo:{characterId:former.id,characterName:former.name},
  affinityMap:{[a.name+'|'+b.name]:75},_campaignId:'local-meeting-test',_timelineId:'tml_local_meeting_test'});
 c._$=()=>null;c.document.querySelector=()=>null;c.toast=noop;
 for(const f of ['tm-indices.js','tm-player-possess.js','tm-seat.js','tm-hongyan-office.js','tm-npc-daily-ui.js'])c.load(f);
 assert(c.TM.Player.possess(b.id).ok);
 const r=D.submitNPC(a,{actionId:'original-local-meeting',activityKind:'meeting',targetId:b.id,
  meeting:{locationId:'west',requestedStartDay:8,durationDays:2,purpose:'相约读札'}});
 assert.equal(r.outcome,'submitted',r.reason);
 const plan=()=>D.get(r.planId), message=()=>plan().messages[0], legacy={querySelector:()=>null};
 assert(!M.view(plan(),b));
 const {game,page,sheets,row}=await screen(c);
 assert.equal(game.perspective().id,b.id);assert.equal(game.perspective().ruler,false);
 await page.open();assert(!row());await page.close();
 g.turn=4;c.advanceCharTravelByDays(3);c.deliver();
 assert.equal(message().status,'delivered');assert.equal(message().deliveryRef.id,'travel-delivery:'+message().id);
 assert.equal(M.view(plan(),b).nextPhase,'respond');assert(!M.view(plan(),x));
 c.TM.NPC.DailyUI.render(legacy);assert.match(legacy.innerHTML,/接受约见/);
 assert.equal(Object.values(game.letters.inbox()).flat().length,0,'no invented GM.letters projection');
 await page.open();
 assert(row());row().props.onclick();
 let sheet=sheets.at(-1);assert.match(sheet.opts.title,/约见来帖/);
 assert(text(sheet.opts.content).includes(message().content));assert.equal(plan().messages.length,1);
 const press=(s,i)=>s.opts.actions[i].onclick({close:s.close});
 sheet.close('cancel');press(sheet,0);assert.equal(plan().messages.length,1);
 // No stale copy can decide after its original delivery changes or viewing changes.
 const held=game.meetingInvites.offer(game.meetingInvites.list()[0]);assert(held);
 const ok=message().deliveryRef.toId;message().deliveryRef.toId=x.id;
 assert(!game.meetingInvites.list().length);assert(!game.meetingInvites.respond(held.token,'accept'));
 message().deliveryRef.toId=ok;
 const old=game.meetingInvites.offer(game.meetingInvites.list()[0]);assert(old);
 assert(game.observe(x.id).ok);assert(game.perspective().previewing);
 assert(!game.meetingInvites.list().length);
 game.stopObserving();assert(!game.meetingInvites.respond(old.token,'accept'));
 await page.close();await page.open();
 const moved=game.meetingInvites.offer(game.meetingInvites.list()[0]);
 b.location='东城';assert(!game.meetingInvites.list().length);assert(!game.meetingInvites.respond(moved.token,'accept'));
 b.location='西城';assert.equal(plan().messages.length,1);
 const beforeRead=game.meetingInvites.offer(game.meetingInvites.list()[0]);
 c.GM=plain(g);assert(!game.meetingInvites.respond(beforeRead.token,'accept'));
 assert.equal(game.meetingInvites.list().length,1,'a valid pending original can be freshly examined after save-shaped restore');
 c.GM=g;
 row().props.onclick();sheet=sheets.at(-1);
 press(sheet,choice==='accept'?0:1);press(sheet,choice==='accept'?0:1);
 assert.equal(sheet.reason,'ok');
 const sent=plan().messages.filter(m=>m.kind==='meeting_response');
 assert.equal(sent.length,1);assert.equal(sent[0].data.response,choice);assert.equal(sent[0].status,'in_transit');
 assert.equal(sent[0].fromId,b.id);assert.equal(sent[0].toId,a.id);
 assert(!plan().localActivity.meeting.actorJourney,'reply cannot make the inviter depart remotely');
 assert(!plan().localActivity.meeting.participation,'no claimed face-to-face meeting');
 assert.equal(b.location,'西城');assert.equal(a.location,'东城');
 assert.equal(g.letters.length,0);assert(!row());
 c.GM=plain(g);assert(!game.meetingInvites.list().length);
 assert.equal(plan().messages.filter(m=>m.kind==='meeting_response').length,1);
 const travelDays=sent[0].deliveryDay-(c.GM.turn-1);
 c.GM.turn+=travelDays;c.advanceCharTravelByDays(travelDays);c.deliver();
 const delivered=plan().messages.filter(m=>m.kind==='meeting_response');
 assert.equal(delivered.length,1);assert.equal(delivered[0].status,'delivered');
 assert.equal(delivered[0].deliveryRef.toId,a.id);
 if(choice==='reject')assert.equal(plan().status,'rejected');
 assert(!plan().localActivity.meeting.participation,'delivery of a reply is not attending the agreed meeting');
 assert.deepEqual(c.apiAttempts,[]);
 await page.close();
 console.log('PASS original non-ruler invitation '+choice+': only delivered, one reply, no invented letter or early arrival');
}
(async()=>{await play('accept');await play('reject');})().catch(e=>{console.error(e);process.exitCode=1;});
