'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {dailyFixture}=require('./lib-npc-daily-fixture');
function world() {
  const c=dailyFixture();
  const original=c.add('initial','旧视角',{isPlayer:true});
  const sender=c.add('sender','邻里友人'),me=c.add('me','白身受书者'),other=c.add('other','旁人');
  Object.assign(c.GM,{playerCharacterId:original.id,playerInfo:{characterId:original.id,characterName:original.name},
    _campaignId:'local-greeting-fixture',_timelineId:'tml_local_greeting_fixture'});
  c._$=()=>null;c.toast=()=>{};
  for(const f of ['tm-indices.js','tm-player-possess.js','tm-hongyan-office.js','tm-npc-local-ai.js']) c.load(f);
  assert(c.TM.Player.possess(me.id).ok,'authentic current commoner role');
  const D=c.TM.NPC.DailyActivities;
  const s=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const L=vm.runInContext('(()=>{'+s+'\nreturn {letter,offerLocalGreeting,replyLocalGreeting,contacts,person,thread,inbox,intercepted,routeAlerts,markRead,agents,act,reach,types,typeLabel,ciphers,URGENCY,SEND_MODES,draft,setDraft};})()',c);
  const req=D.submitNPC(sender,{actionId:'greeting-probe',activityKind:'greeting',targetId:me.id});
  assert.equal(req.outcome,'submitted',req.reason);
  const plan=()=>D.get(req.planId),msgId=plan().messages[0].id;
  const msg=()=>plan().messages.find(x=>x.id===msgId),raw=()=>c.GM.letters.find(x=>x.id===msgId);
  const letter=()=>L.letter(msgId),offer=()=>L.offerLocalGreeting(msgId,letter());
  assert.equal(letter(),null,'the ordinary recipient has no view or choice before original arrival');
  c.deliver();
  return {c,D,L,plan,msg,raw,letter,offer,sender,me,other};
}

for(const choice of ['warm','brief','reject']) {
  const {c,L,plan,letter,offer}=world();
  const before=JSON.stringify(c.GM);
  assert(letter()?.localGreeting,JSON.stringify(plan()));
  assert(offer());
  assert.equal(JSON.stringify(c.GM),before,'only a human choice can write, not a surface read');
  assert.equal(letter().can.reply,false,'the old free-text letter reply was not enabled');
  const ticket=offer();
  assert(L.replyLocalGreeting(ticket,choice),choice);
  const sent=plan().messages.find(m=>m.kind==='response');
  assert(sent&&sent.data.response===choice&&sent.fromId==='me'&&sent.toId==='sender');
  assert(!L.replyLocalGreeting(ticket,choice),'one click cannot send a second answer');
  c.GM=JSON.parse(JSON.stringify(c.GM));
  assert(!offer(),'a readback cannot revive the unanswered choice');
  assert.equal(plan().messages.filter(m=>m.kind==='response').length,1);
  c.deliver();
  assert.equal(plan().status,choice==='reject'?'rejected':'done');
  assert.equal(plan().messages.filter(m=>m.kind==='response').length,1);
  assert.equal(c.GM.guoku,undefined);assert.equal(c.GM.facs.length,0);
  assert.equal(c.apiAttempts.length,0);
}
{
  const w=world(),{c,L,offer,letter,msg,raw,plan}=w;
  const start=JSON.stringify(c.GM);
  for(const deny of [
    ()=>raw().from='旁人',
    ()=>c.GM.chars.find(x=>x.id==='other').name=raw().from,
    ()=>msg().deliveryRef.toId='other',
    ()=>msg().status='in_transit',
    ()=>raw().content='不同于原话',
    ()=>plan().knowledge.me.lastMessageId='wrong',
    ()=>c.GM.letters.push({...raw()}),
    ()=>c.GM._npcPlans.push({...plan()}),
    ()=>plan().localActivity.kind='assistance',
    ()=>c.GM._endTurnCommitPending=true,
  ]) {
    c.GM=JSON.parse(start);deny();
    const damaged=JSON.stringify(c.GM);
    assert(!letter()?.localGreeting);assert(!offer());assert.equal(JSON.stringify(c.GM),damaged);
  }
  for(const invalidate of [
    ()=>c.GM=JSON.parse(start),
    ()=>{const text='同时改了纸面';msg().content=raw().content=text;},
    ()=>c.GM._timelineId='tml_other',
    ()=>c._tmLoadGen=4,
    ()=>c.GM.turn++,
    ()=>assert(c.TM.Player.possess('other').ok),
  ]) {
    c.GM=JSON.parse(start);delete c._tmLoadGen;
    const ticket=offer();
    assert(ticket);
    invalidate();
    const current=JSON.stringify(c.GM);
    assert(!L.replyLocalGreeting(ticket,'warm'));
    assert.equal(JSON.stringify(c.GM),current,'stale lease cannot consume or create a daily interaction');
  }
  assert.equal(c.apiAttempts.length,0);
}
async function screen(){
  const {c,L,plan,sender,other,me}=world();
  const events=new Map();
  let borrow=false;
  const el=(tag,props,...children)=>{
    if(!props || typeof props!=='object'||props.tag||Array.isArray(props)){children.unshift(props);props={};}
    const node={tag,props,value:'',dataset:{},style:{},textContent:'',scrollWidth:500,clientWidth:500,
      classList:{toggle(){},add(){},remove(){}},children:[],addEventListener(){},scrollIntoView(){},focus(){},
      querySelector(key){return node.children.find(x=>typeof x==='object'&&(x.tag===key||x.tag.split('.')[0]===key))||null;},
      append(...rows){node.children.push(...rows.flat(Infinity).filter(x=>x!=null&&x!==false));}};
    node.append(...children);
    return node;
  };
  Object.assign(c,{h:el,replaceChildren(n,...x){n.children=[];n.append(...x);},bus:{emit(){}},
    num:String,homography:()=>'',faceDot:()=>null,avatar:()=>null,loadFonts:async()=>{},setTimeout(fn){setImmediate(fn);},
    qianzi(_o,opts){return Object.assign(el('picker'),{getValue:()=>opts.value});}});
  c.document.querySelector=()=>null;
  const js=fs.readFileSync(path.join(__dirname,'../ui/screens/letters.js'),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const create=vm.runInContext('(()=>{'+js+'\nreturn createLetters;})()',c);
  const root=el('root');
  const t={reply:'回书',send:'遣使',compose:'拟书',excerpt:'摘录',empty:'无书',intercepted:'截获',hint:'写信',idle:'等信',
    mine:'本位',types:['personal'],dflt:'personal',to:n=>n,theirs:n=>n};
  const page=create({root,study:{onFrame(){},setMemorialPaper(){},setShot(){}},
    game:{letters:L,select:{date:()=>({text:'今日'})},perspective:()=>({previewing:borrow}),on:(k,f)=>events.set(k,f)},
    profile:()=>({letters:t,desk:'案头',channels:[]})});
  const nodes=n=>n?.tag?[n,...n.children.flatMap(nodes)]:[];
  const button=()=>nodes(root).find(n=>n.tag==='button.slip'&&n.children.includes('简短答复'));
  await page.open(sender.name);
  const old=button();assert(old,'actual new letter screen offers the authentic local choice');
  borrow=true;events.get('view:changed')();await page.open(sender.name);
  assert(!button());old.props.onclick();assert.equal(plan().messages.length,1);
  borrow=false;events.get('view:changed')();await page.open(sender.name);
  old.props.onclick();assert.equal(plan().messages.length,1,'borrow and return did not revive the button');
  const switched=button();
  assert(c.TM.Player.possess(other.id).ok);events.get('view:changed')();
  switched.props.onclick();assert.equal(plan().messages.length,1);
  assert(c.TM.Player.possess(me.id).ok);events.get('view:changed')();
  await page.open(sender.name);
  const closed=button(), wait=page.close();
  closed.props.onclick();assert.equal(plan().messages.length,1,'close revokes the prior private control synchronously');
  await wait;await page.open(sender.name);
  const fresh=button();
  fresh.props.onclick();fresh.props.onclick();
  assert.equal(plan().messages.filter(m=>m.kind==='response').length,1);
  assert.equal(plan().messages.find(m=>m.kind==='response').data.response,'brief');
  assert.equal(c.apiAttempts.length,0);
  await page.close();
}
screen().then(()=>console.log('PASS genuine local greeting receipt and three human choices, source/readback tests and ordinary new letter screen · zero model'),e=>{console.error(e);process.exitCode=1;});
