'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {fixture} = require('./lib-npc-action-fixture');
const c = fixture();
const head = c.actor('head','在位者',{isPlayer:true,factionId:'court',role:'皇帝'});
const b = c.actor('reader','远方读书人',{factionId:'court',location:'江州'});
const a = c.actor('sender','写信的友人',{factionId:'court',location:'东都'});
const other = c.actor('other','旁观人',{factionId:'court'});
Object.assign(c.GM,{playerCharacterId:head.id,playerInfo:{characterId:head.id,characterName:head.name,factionId:'court'},
  facs:[{id:'court',name:'朝廷',leaderId:head.id,leader:head.name,isPlayer:true}],
  _campaignId:'fixture-private-letter',_timelineId:'tml_fixture_private_letter'});
c.P.ai.key = '';
c._$=()=>null;
const toasts=[];
c.toast=text=>toasts.push(text);
for(const f of ['tm-indices.js','tm-player-possess.js','tm-hongyan-office.js']) c.load(f);
assert(c.TM.Player.possess(b.id).ok,'use the real current commoner seat, not an injected authority');
assert.equal(c.TM.Player.getCharacter(c.GM).id,b.id);
assert(!b.role && !b.officialTitle,'no seat or grant is needed to answer a personal note');
const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/letters.js'),'utf8')
  .replace(/^import .*$/gm,'').replace(/^export /gm,'');
const letters=vm.runInContext('(()=>{'+src+'\nreturn {letter,send,planChoices,draft,setDraft,contacts,person,thread,inbox,intercepted,routeAlerts,markRead,agents,act,reach,types,typeLabel,ciphers,URGENCY,SEND_MODES};})()',c,{filename:'actual-letter-adapter'});
const ledger=c.TM.NPC.ActionLedger;
const req=ledger.ingest({actionId:'test:private-letter',actorId:a.id,targetId:b.id,name:a.name,target:b.name,
  behaviorType:'private_correspondence',intent:'请帮忙核对旧书名目',task:{kind:'document'}},'main_ai:npc_actions');
assert.equal(req.outcome,'submitted',req.reason);
const p=()=>c.GM._npcPlans.find(x=>x.id===req.planId);
const key=p().messages[0].id;
assert.equal(letters.letter(key),null,'a request on the road has no response UI');
c.GM.turn++;
assert(ledger.advance(c.GM).ok);
const l=()=>c.GM.letters.find(x=>x.id===key);
const yes=()=>letters.letter(key);
const opts={content:'已见请书，明日可核',targets:[a.name],planChoice:'accept',replyingTo:key};
const snapshot=JSON.stringify(c.GM);
assert.equal(yes().documentRequest,'ready');
assert.equal(yes().can.reply,true);
assert.equal(letters.planChoices(key)[0][0],'accept');
assert.equal(JSON.stringify(c.GM),snapshot,'the proof neither accepts nor changes the original supplied letter');
assert.equal(p().messages.length,1);
for(const [name,change] of [
 ['wrong original link',()=>l().npcMessageId='another'],
 ['stale revision',()=>p().revision++],
 ['stale terms',()=>p().termsVersion++],
 ['other round',()=>p().nextTurn++],
 ['different paper body',()=>l().content+='修订'],
 ['misrouted sender',()=>l().fromId=other.id],
 ['printed arrival mismatch',()=>l().deliveryTurn++],
 ['duplicate letter',()=>c.GM.letters.push({...l()})],
 ['duplicate plan',()=>c.GM._npcPlans.push({...p()})],
 ['duplicate canonical message',()=>p().messages.push({...p().messages[0]})],
 ['not the latest thing received',()=>p().knowledge[b.id].lastMessageId='other'],
 ['conflicting active identity',()=>c.GM.playerInfo.characterId=other.id],
 ['changed task without raising version',()=>p().task.basis={id:'other-document'}],
 ['inconsistent subject',()=>l().subjectLine='different topic'],
 ['in flight canonical proof',()=>p().messages[0].status='in_transit'],
 ['the original cancellation has begun',()=>p().cancelRequested=true],
 ['no longer a present actor',()=>c.TM.Player.getCharacter(c.GM)._captured=true],
]) {
  c.GM=JSON.parse(snapshot);
  change();
  const damaged=JSON.stringify(c.GM);
  letters.setDraft(a.name,'保留这份尚未寄出的草稿');
  assert.equal(yes().documentRequest,'unverified',name);
  assert.equal(yes().can.reply,false,name);
  assert.equal(letters.planChoices(key),null,name);
  assert.equal(letters.send(opts).ok,false,name);
  assert.equal(letters.draft(a.name),'保留这份尚未寄出的草稿',name);
  assert.equal(JSON.stringify(c.GM),damaged,name);
}
c.GM=JSON.parse(snapshot);
assert(c.TM.Player.possess(other.id).ok);
assert.equal(letters.letter(key),null,'ordinary mailbox direction remains participant-only');
assert.equal(letters.send(opts).ok,false);
assert(c.TM.Player.possess(b.id).ok);
assert.equal(yes().documentRequest,'ready');
assert.equal(letters.send(opts).ok,true,'use the actual old sendLetter and playerRespond, not a parallel writer');
assert.equal(p().messages.length,2);
assert.equal(p().messages[1].kind,'response');
assert.equal(p().messages[1].status,'in_transit');
assert.equal(l()._playerReplied,true);
assert.equal(letters.send(opts).ok,false,'repeated response is still rejected by the original write path');
assert.equal(p().steps.length,0,'a reply neither makes a document nor executes the request');
c.GM=JSON.parse(JSON.stringify(c.GM));
assert.equal(letters.send(opts).ok,false,'an ordinary restored mail state does not resend');
c.GM.turn++;assert(ledger.advance(c.GM).ok);
assert.equal(p().status,'ready','normal delivery still advances the original case');
assert.equal(yes().documentRequest,undefined,'later phases remain old, not asserted as a new initial request');
c.GM.turn++;assert(ledger.advance(c.GM).ok);
assert.equal(letters.planChoices(key)[0][0],'deliver','original later delivery choice is untouched');
async function screen() {
  c.GM=JSON.parse(snapshot);
  const events=new Map();
  let borrowed=false;
  const el=(tag,props,...children)=>{
    if(!props || typeof props!=='object'||props.tag||Array.isArray(props)){children.unshift(props);props={};}
    const node={tag,props,value:'',dataset:{},style:{},textContent:'',scrollWidth:500,clientWidth:500,
      classList:{toggle(){},add(){},remove(){}},children:[],addEventListener(){},scrollIntoView(){},focus(){},
      querySelector(key){return node.children.find(x=>typeof x==='object'&&(x.tag===key||x.tag.split('.')[0]===key))||null;},
      append(...rows){node.children.push(...rows.flat(Infinity).filter(x=>x!=null&&x!==false));}};
    node.append(...children);
    return node;
  };
  Object.assign(c,{h:el,replaceChildren(node,...rows){node.children=[];node.append(...rows);},bus:{emit(){}},
    num:String,homography:()=>'',faceDot:()=>null,avatar:()=>null,loadFonts:async()=>{},setTimeout(fn){setImmediate(fn);},
    qianzi(_rows,opts){return Object.assign(el('picker'),{getValue:()=>opts.value});}});
  c.document.querySelector=()=>null;
  const screenJs=fs.readFileSync(path.join(__dirname,'../ui/screens/letters.js'),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const create=vm.runInContext('(()=>{'+screenJs+'\nreturn createLetters;})()',c,{filename:'actual-letter-screen'});
  const root=el('root');
  const t={reply:'回书',send:'遣使',compose:'拟书',excerpt:'摘录',empty:'无书',intercepted:'截获',hint:'写信',idle:'等信',mine:'本位',
    types:['personal'],dflt:'personal',to:name=>name,theirs:name=>name};
  const book=create({root,study:{onFrame(){},setMemorialPaper(){},setShot(){}},
    game:{letters,select:{date:()=>({text:'次月'})},perspective:()=>({previewing:borrowed}),on:(k,f)=>events.set(k,f)},
    profile:()=>({letters:t,desk:'案头',channels:[]})});
  const nodes=n=>n?.tag?[n,...n.children.flatMap(nodes)]:[];
  const meta=()=>nodes(root).find(n=>n.tag==='div.lt-meta').textContent;
  const response=()=>nodes(root).find(n=>n.tag==='button.slip.go'&&n.children.includes(t.reply));
  await book.open(a.name);
  assert.match(meta(),/请书已到 · 轮到本人回书/);
  assert(response(),'the ordinary real letter panel actually offers a reply to the commoner');
  borrowed=true;events.get('view:changed')();await book.open(a.name);
  assert.doesNotMatch(meta(),/轮到本人/);assert(!response(),'observation does not show the verified choice');
  borrowed=false;events.get('view:changed')();
  l().content='另一张纸';
  await book.open(a.name);
  assert.doesNotMatch(meta(),/轮到本人/);assert(!response(),'a same-ID changed letter is not displayed as currently answerable');
  l().content=p().messages[0].content;
  await book.open(a.name);
  assert(response(),'valid original reply returns after a fresh ordinary open');
  await book.close();
}
screen().then(()=>console.log('PASS private letter · real commoner possession/request/delivery, 17 source conflicts, old reply and next phase, restore, actual screen'),err=>{
  console.error(err);process.exitCode=1;
});
