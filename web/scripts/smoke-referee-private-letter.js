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
const letters=vm.runInContext('(()=>{'+src+'\nreturn {letter,send,offerDocumentReply,retireDocumentReply,planChoices,draft,setDraft,contacts,person,thread,inbox,intercepted,routeAlerts,markRead,markAllRead,agents,act,reach,types,typeLabel,ciphers,URGENCY,SEND_MODES};})()',c,{filename:'actual-letter-adapter'});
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
const offer=()=>letters.offerDocumentReply(key,yes());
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
 ['name printed on otherwise valid original is another person',()=>l().from=other.name],
 ['recipient printed as another person',()=>l().to=other.name],
 ['same rendered recipient name belongs to two live people',()=>{c.GM.chars.find(ch=>ch.id===other.id).name=a.name;}],
 ['courier not due yet',()=>p().messages[0].deliveryTurn=c.GM.turn+1],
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
  if (name==='duplicate letter') assert.equal(yes(),null,'ambiguous row cannot be selected');
  else {
    assert.equal(yes().documentRequest,'unverified',name);
    assert.equal(yes().can.reply,false,name);
  }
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
assert.equal(letters.send(opts).ok,false,'the new route requires the selection made on the present paper');
for(const [name,disturb] of [
 ['close retired the selection',token=>letters.retireDocumentReply(token)],
 ['a newer draft from both mirrors',()=>{l().content=p().messages[0].content='改后的真书';}],
 ['a newer task from both mirrors',()=>{p().task.basis=p().messages[0].data.task.basis={note:'补条款'};}],
 ['even identical rows replaced',()=>{c.GM=JSON.parse(snapshot);}],
 ['old campaign',()=>{c.GM._campaignId='other';}],
 ['old timeline',()=>{c.GM._timelineId='tml_other';}],
 ['new load generation',()=>{c._tmLoadGen=1;}],
 ['later turn',()=>{c.GM.turn++;}],
 ['the action switched phase',()=>{p().status='ready';}],
 ['the active turn cannot accept a new response',()=>{c.GM.busy=true;}],
]) {
  c.GM=JSON.parse(snapshot);delete c._tmLoadGen;
  const ticket=offer();
  assert(ticket,name);
  disturb(ticket);
  const unchanged=JSON.stringify(c.GM);
  assert.equal(letters.send({...opts,documentReplyTicket:ticket}).ok,false,name);
  assert.equal(letters.send({...opts,documentReplyTicket:ticket}).ok,false,'no fallback on repeat: '+name);
  assert.equal(JSON.stringify(c.GM),unchanged,name);
}
c.GM=JSON.parse(snapshot);delete c._tmLoadGen;
assert.equal(letters.offerDocumentReply(key,{...yes(),content:'不是屏上原书'}),null);
const wrongTarget=offer(), beforeWrongTarget=JSON.stringify(c.GM);
letters.setDraft(a.name,'原收件人草稿');
letters.setDraft(other.name,'不能丢掉旁人草稿');
assert(wrongTarget);
assert.equal(letters.send({...opts,targets:[other.name],documentReplyTicket:wrongTarget}).ok,false);
assert.equal(letters.send({...opts,documentReplyTicket:wrongTarget}).ok,false,'wrong addressing retires the stale gesture');
assert.equal(letters.draft(a.name),'原收件人草稿');
assert.equal(letters.draft(other.name),'不能丢掉旁人草稿');
assert.equal(JSON.stringify(c.GM),beforeWrongTarget);
assert.equal(letters.send({...opts,documentReplyTicket:offer()}).ok,true,
  'use the actual old sendLetter and playerRespond, not a parallel writer');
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
assert.equal(yes().documentRequest,undefined,'the original reply is not shown as an unanswered initial request');
assert.equal(yes().documentDelivery,'waiting');
assert.equal(yes().documentDeliveryDue,p().nextTurn);
assert.equal(letters.planChoices(key),null,'original due date matters, even after the acceptance has arrived');
while(c.GM.turn<p().nextTurn){c.GM.turn++;assert(ledger.advance(c.GM).ok);}
assert.equal(letters.planChoices(key)[0][0],'deliver');
const directReady=JSON.stringify(c.GM), deliver=(id,content,ticket)=>letters.send({
  content,targets:[a.name],replyingTo:id,planChoice:'deliver',documentReplyTicket:ticket
});
for(const [name,disturb] of [
 ['performance already exists',()=>p().steps.push({id:'prior-document'})],
 ['not the first performance',()=>p().progress=1],
 ['actual acceptance still in transit',()=>p().messages[1].status='in_transit'],
 ['role did not actually accept',()=>p().messages[1].data.response='reject'],
 ['promoted board due alone',()=>p().nextTurn--],
 ['hidden extra source material',()=>p().messages[1].data.sourceRefs={id:'invisible'}],
 ['the current actor last received something else',()=>p().knowledge[b.id].lastMessageId='other'],
]) {
  c.GM=JSON.parse(directReady);
  disturb();
  assert.equal(yes().documentDelivery,'unverified',name);
  assert.equal(offer(),null,name);
  assert.equal(deliver(key,'正文',null).ok,false,name);
}
c.GM=JSON.parse(directReady);
c.GM=JSON.parse(directReady);
p().remainingTask={kind:'public_transfer'};
assert.equal(offer(),null,'a substituted performance is never a private document delivery');
c.GM=JSON.parse(directReady);
const directTicket=offer();
assert.equal(deliver(key,'   ',directTicket).ok,false,'a blank document does not make a stock reply');
assert.equal(p().steps.length,0);
assert.equal(deliver(key,'乡志书目：甲、乙两卷。',directTicket).ok,true);
assert.equal(deliver(key,'不要重寄',directTicket).ok,false);
assert.equal(p().messages.at(-1).kind,'delivery');
assert.equal(p().messages.at(-1).status,'in_transit','actual submission is not yet a received document');
assert.equal(p().steps.length,1);
// Use the original NPC response and its arrival to the player, not a staged
// 'awaiting_agreement' flag or an official authority.
c.GM=JSON.parse(snapshot);
assert(c.TM.Player.possess(a.id).ok);
const counter=ledger.ingest({actionId:'test:counteroffer',actorId:b.id,name:b.name,behaviorType:'private_correspondence',
  planId:p().id,phase:'respond',intent:'答复旧书请托',response:'conditions',content:'只抄首卷，后天送',terms:'只抄首卷，后天送'},'main_ai:npc_actions');
assert.equal(counter.outcome,'submitted',counter.reason);
const counterId=p().messages[1].id;
assert.equal(letters.letter(counterId),null,'the proposal still travelling offers no agreement');
c.GM.turn++;assert(ledger.advance(c.GM).ok);
const proposed=JSON.stringify(c.GM);
const offerRow=()=>c.GM.letters.find(x=>x.id===counterId);
const offerMessage=()=>p().messages.find(x=>x.id===counterId);
const offerChoice=(ticket,planChoice)=>({content:'回你所议',targets:[b.name],replyingTo:counterId,planChoice,documentReplyTicket:ticket});
const chooseAgreement=()=>letters.offerDocumentReply(counterId,letters.letter(counterId));
assert.equal(letters.letter(counterId).documentAgreement,'ready');
assert.equal(letters.letter(counterId).documentAgreementDue,offerMessage().data.dueTurn);
const oldDuePaper=letters.letter(counterId);
p().agreedDueTurn=++offerMessage().data.dueTurn;
assert.equal(letters.offerDocumentReply(counterId,oldDuePaper),null,'a coedited deadline cannot reuse the old visible offer');
c.GM=JSON.parse(proposed);
assert.equal(JSON.stringify(letters.planChoices(counterId).map(x=>x[0])), '["","accept","reject"]');
for(const [label,disturb] of [
 ['terms known to plan differ from the letter',()=>{p().terms='未展出的新条件';offerMessage().data.terms=p().terms;}],
 ['same ID but proposed replacement task is not on the paper',()=>{p().proposedTask=offerMessage().data.revisedTask={kind:'document',sources:['另册']};}],
 ['needs a source supplement',()=>{offerMessage().data.sourceRefs=[{id:'not-visible'}];}],
 ['live task swapped for an unshown original without any version change',()=>{
   p().task={kind:'document',scope:'另一部案卷',basis:{sourceRefs:[{id:'unshown-book',kind:'document',version:2}]}};
 }],
 ['one extra unshown task field even without added source materials',()=>{p().task={...p().task,documentTitle:'另一部案卷'};}],
 ['two competing proposed due turns',()=>p().agreedDueTurn++],
 ['does not match the original knowledge',()=>p().knowledge[a.id].lastMessageId='other'],
 ['original received sheet changed',()=>offerRow().content='未收到的正文'],
]) {
  c.GM=JSON.parse(proposed);
  disturb();
  const damaged=JSON.stringify(c.GM);
  assert.equal(letters.letter(counterId).documentAgreement,'unverified',label);
  assert.equal(chooseAgreement(),null,label);
  assert.equal(letters.planChoices(counterId),null,label);
  assert.equal(letters.send(offerChoice(null,'accept')).ok,false,label);
  assert.equal(JSON.stringify(c.GM),damaged,label);
}
for(const [key,status] of [['accept','ready'],['reject','rejected']]) {
  c.GM=JSON.parse(proposed);
  const ticket=chooseAgreement();
  assert(ticket,'stored actual receive evidence still permits choosing the counteroffer');
  assert.equal(letters.send(offerChoice(ticket,'')).ok,false,'a blank choice does not accidentally consent');
  assert.equal(letters.send(offerChoice(ticket,'conditions')).ok,false,'the negotiation menu cannot recursively start the wrong phase');
  assert.equal(JSON.stringify(c.GM),proposed);
  assert.equal(letters.send(offerChoice(ticket,key)).ok,true,'the original code sends only the chosen agreement decision');
  assert.equal(p().messages.at(-1).kind,'agreement');
  assert.equal(p().messages.at(-1).status,'in_transit');
  assert.equal(p().progress,0);
  assert.equal(letters.send(offerChoice(ticket,key)).ok,false);
  c.GM.turn++;assert(ledger.advance(c.GM).ok);
  assert.equal(p().status,status,'the original receiver updates the state only upon delivery');
}
c.GM=JSON.parse(proposed);
assert.equal(letters.send(offerChoice(chooseAgreement(),'accept')).ok,true);
const acceptedAgreement=p().messages.at(-1);
assert(c.TM.Player.possess(b.id).ok);
c.GM.turn++;assert(ledger.advance(c.GM).ok);
const agreementPaper=()=>letters.letter(acceptedAgreement.id);
assert.equal(yes().documentDelivery,'unverified','an old request is not the vehicle for delivery under changed terms');
assert(['waiting','ready'].includes(agreementPaper().documentDelivery),'received agreement is the actual current paper');
while(c.GM.turn<p().nextTurn){c.GM.turn++;assert(ledger.advance(c.GM).ok);}
const agreedTicket=letters.offerDocumentReply(acceptedAgreement.id,agreementPaper());
assert(agreedTicket);
assert.equal(deliver(acceptedAgreement.id,'首卷书目按新约写妥。',agreedTicket).ok,true);
assert.equal(p().steps.length,1);
assert.equal(p().messages.at(-1).status,'in_transit');
// The recorder is not the courier. Only the named actual receiver may
// acknowledge the document, once its own original envelope has been delivered.
const documentId=p().messages.at(-1).id;
assert(c.TM.Player.possess(a.id).ok);
assert.equal(letters.letter(documentId),null);
c.GM.turn++;assert(ledger.advance(c.GM).ok);
const receivedDocument=JSON.stringify(c.GM), chosenDocument=()=>letters.letter(documentId);
const feedback=(ticket,planChoice='ack')=>letters.send({content:'此卷已经收到',targets:[b.name],
  replyingTo:documentId,planChoice,documentReplyTicket:ticket});
const chooseFeedback=()=>letters.offerDocumentReply(documentId,chosenDocument());
assert.equal(chosenDocument().documentFeedback,'ready');
assert.equal(JSON.stringify(letters.planChoices(documentId).map(o=>o[0])),'["","ack","satisfied","unsatisfied"]');
for(const [label,disturb] of [
 ['claimed material has no original step',()=>p().steps=[]],
 ['mismatching original source operation',()=>p().steps[0].operationRefs[0].id='another-doc'],
 ['original task identity changed',()=>p().steps[0].requestedTask.basis={sourceRefs:['another-doc']}],
 ['false claim of a payment accompanying the paper',()=>p().steps[0].paid={money:5}],
 ['fake extra proof on the delivered envelope',()=>p().messages.at(-1).data.operationRefs=[{kind:'another_operation'}]],
 ['spoofed latest authorized paper',()=>p().knowledge[a.id].lastMessageId='another-doc'],
]) {
  c.GM=JSON.parse(receivedDocument);disturb();
  const saved=JSON.stringify(c.GM);
  assert.equal(chosenDocument().documentFeedback,'unverified',label);
  assert.equal(chooseFeedback(),null,label);
  assert.equal(feedback(null).ok,false,label);
  assert.equal(JSON.stringify(c.GM),saved,label);
}
c.GM=JSON.parse(receivedDocument);
const feedbackTicket=chooseFeedback();
const opinionBefore=JSON.stringify(c.GM.chars.map(ch=>ch._eventOpinions||[]));
assert.equal(feedback(feedbackTicket,'').ok,false,'leaving it blank never confirms receipt or rates the paper');
assert.equal(JSON.stringify(c.GM),receivedDocument);
assert.equal(feedback(feedbackTicket).ok,true);
assert.equal(p().messages.at(-1).kind,'feedback');
assert.equal(p().messages.at(-1).status,'in_transit');
assert.equal(JSON.stringify(c.GM.chars.map(ch=>ch._eventOpinions||[])),opinionBefore,'ack is not satisfaction or dissatisfaction');
c.GM=JSON.parse(JSON.stringify(c.GM));
assert.equal(feedback(feedbackTicket).ok,false,'same acknowledgement cannot be issued again after restore');
assert.equal(p().steps.length,1,'receiving it does not make, pay for, or send the document again');
c.GM.turn++;assert(ledger.advance(c.GM).ok);
assert.equal(p().status,'done','the existing receiver only closes after that confirmation arrives');
// A real defer is not a rejection, and does not lose the original once
// the usual response and delivery dates have advanced.
c.GM=JSON.parse(snapshot);
assert.equal(letters.send({...opts,planChoice:'defer',documentReplyTicket:offer()}).ok,true);
function passTurn(){c.GM.turn++;assert(ledger.advance(c.GM).ok);}
passTurn();
assert.equal(p().status,'deferred');
while(c.GM.turn<p().nextTurn) passTurn();
assert.equal(letters.send({...opts,planChoice:'defer'}).ok,false,'deferred reply still requires its original paper');
const deferredReady=JSON.stringify(c.GM);
const secondOffer=offer();
p().messages[1].data.dueTurn += 7;
assert.equal(letters.send({...opts,planChoice:'defer',documentReplyTicket:secondOffer}).ok,false,'edited defer cannot authorize the due response');
c.GM=JSON.parse(deferredReady);
assert.equal(letters.send({...opts,planChoice:'defer',documentReplyTicket:offer()}).ok,true);
passTurn();while(c.GM.turn<p().nextTurn) passTurn();
assert.equal(letters.send({...opts,planChoice:'accept',documentReplyTicket:offer()}).ok,true);
passTurn();
assert.equal(p().status,'ready');
assert.equal(yes().documentDelivery,'waiting');
while(c.GM.turn<p().nextTurn) passTurn();
const deferredDelivery=JSON.stringify(c.GM);
assert.equal(yes().documentDelivery,'ready');
for(const bad of [
  ()=>p().messages[1].status='in_transit',
  ()=>p().messages[2].sentTurn--,
  ()=>p().messages[1].data.dueTurn=p().messages[2].sentTurn+5,
  ()=>p().messages[2].data.sourceRefs=[{id:'other-paper'}],
  ()=>p().messages[2].id=p().messages[1].id
]) {
  c.GM=JSON.parse(deferredDelivery);bad();
  assert.equal(yes().documentDelivery,'unverified');
  assert.equal(offer(),null);
}
c.GM=JSON.parse(deferredDelivery);
assert.equal(deliver(key,'两次展期后亲写的原文书。',offer()).ok,true);
assert.equal(p().steps.length,1);
assert.equal(p().messages.at(-1).status,'in_transit');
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
    qianzi(_rows,opts){let chosen=opts.value;return Object.assign(el('picker'),{getValue:()=>chosen,setValue:v=>chosen=v});}});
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
  const oldButton=response();
  const sendButton=()=>nodes(root).find(n=>n.tag==='button.slip.go'&&n.children.includes(t.send));
  const box=()=>nodes(root).find(n=>n.tag==='textarea.lt-ta');
  oldButton.props.onclick();assert(sendButton(),'real reply enters the matching composer');
  box().value='尚未寄出的私人草稿';box().props.oninput();
  const oldSend=sendButton();
  const close=book.close();
  oldSend.props.onclick();
  assert.equal(p().messages.length,1,'an animation-period old send does not fall through into ordinary outgoing mail');
  assert.equal(c.GM.letters.length,1);
  assert.equal(letters.draft(a.name),'尚未寄出的私人草稿');
  await close;await book.open(a.name);
  oldButton.props.onclick();
  assert(!sendButton(),'an old reply control cannot open a confirmation for the new paint with the same ID');
  response().props.onclick();
  const beforeBorrow=sendButton();
  borrowed=true;events.get('view:changed')();
  borrowed=false;events.get('view:changed')();await book.open(a.name);
  beforeBorrow.props.onclick();
  assert.equal(p().messages.length,1,'borrowing and returning also retires the first composer action');
  response().props.onclick();
  const pending=sendButton();
  c.GM.turn++;events.get('game:advanced')();
  pending.props.onclick();
  assert.equal(p().messages.length,1,'a new world turn discards the old send action, while the draft stays');
  assert.equal(letters.draft(a.name),'尚未寄出的私人草稿');
  response().props.onclick();sendButton().props.onclick();
  assert.equal(p().messages.length,2,'a fresh game-screen send takes the same original branch exactly once');
  assert.equal(l()._playerReplied,true);
  await book.close();
  c.GM=JSON.parse(proposed);
  await book.open(b.name);
  assert.match(meta(),/改约回书已到 · 待本人明定/);
  response().props.onclick();
  const agreement=()=>nodes(root).find(n=>n.tag==='picker'&&n.dataset.choices==='/accept/reject');
  assert(agreement(),'same production composer offers the correct two choices, not the old response options');
  agreement().setValue('accept');
  box().value='保留之前写下的字句';box().props.oninput();
  await book.close();
  p().terms=offerMessage().data.terms=offerMessage().content=offerRow().content='改为三天以后送';
  p().agreedDueTurn=++offerMessage().data.dueTurn;
  await book.open(b.name);
  assert.match(meta(),new RegExp('第'+p().agreedDueTurn+'回合'));
  response().props.onclick();
  assert.equal(agreement().getValue(),'','a fresh same-ID agreement cannot inherit the prior consent');
  assert.equal(box().value,'保留之前写下的字句','the player can keep editing the old draft text');
  sendButton().props.onclick();
  assert.equal(p().messages.length,2,'pressing send without choosing does not consent');
  agreement().setValue('reject');
  sendButton().props.onclick();
  assert.equal(p().messages.at(-1).data.response,'reject');
  assert.equal(p().messages.at(-1).status,'in_transit');
  await book.close();
  c.GM=JSON.parse(directReady);
  await book.open(a.name);
  assert.match(meta(),/原约已成 · 可亲写交付/);
  const deliverControl=nodes(root).find(n=>n.tag==='button.slip.go'&&n.children.includes('交付文书'));
  assert(deliverControl);deliverControl.props.onclick();
  box().value='';
  sendButton().props.onclick();
  assert.equal(p().steps.length,0,'the real delivery form never sends a placeholder');
  box().value='真实填写的文书草案。';
  sendButton().props.onclick();
  assert.equal(p().steps.length,1,'the original writer sends one actual composed document');
  assert.equal(p().messages.at(-1).content,'真实填写的文书草案。');
  await book.close();
  c.GM=JSON.parse(receivedDocument);
  await book.open(b.name);
  assert.match(meta(),/原文书已送达 · 待本人回示/);
  const received=nodes(root).find(n=>n.tag==='button.slip.go'&&n.children.includes('回示文书'));
  assert(received);received.props.onclick();
  sendButton().props.onclick();
  assert.equal(p().status,'awaiting_feedback');
  const picker=nodes(root).find(n=>n.tag==='picker'&&n.dataset.choices==='/ack/satisfied/unsatisfied');
  assert(picker);picker.setValue('ack');
  sendButton().props.onclick();
  assert.equal(p().messages.at(-1).kind,'feedback');
  assert.equal(p().messages.at(-1).status,'in_transit');
  await book.close();

  const visibleText=()=>nodes(root).map(n=>n.textContent+' '+n.children.filter(x=>typeof x==='string').join(' ')).join(' ');
  for (const change of ['possess','change-world']) {
    c.GM=JSON.parse(snapshot);
    const oldText=l().content;
    let release;
    c.loadFonts=()=>new Promise(r=>{release=r;});
    const opening=book.open(a.name);
    for(let i=0;i<12&&!release;i++) await new Promise(r=>setImmediate(r));
    assert(release,'wait inside the real screen font stage');
    assert(!book.opened&&!visibleText().includes(oldText),'warming fonts does not paint the pending private paper');
    if(change==='possess') {
      assert(c.TM.Player.possess(other.id).ok);
      assert.equal(letters.letter(key),null,'the stable native viewing actor actually changed');
      events.get('view:changed')();
    } else {
      c.GM={...c.GM,_campaignId:'new-file',_timelineId:'tml_new_file',letters:[],_npcPlans:[]};
      events.get('game:left')();events.get('game:entered')();
    }
    release();await opening;
    assert(!book.opened&&!visibleText().includes(oldText),'a delayed font cannot show the prior private letter: '+change);
    c.loadFonts=async()=>{};
  }
  c.GM=JSON.parse(snapshot);
  l()._playerRead=false;
  await book.open(a.name);
  assert(book.opened&&response()&&visibleText().includes(l().content),'correct recipient can still open the authentic mailbox after lost selections');
  const unrelated={...l(),id:'unrelated-fresh-paper',npcPlanId:undefined,npcMessageId:undefined,
    from:other.name,fromId:other.id,content:'别人的新到私札',_playerRead:false};
  c.GM.letters.unshift(unrelated);
  const rowByExcerpt=()=>nodes(root).find(n=>n.tag.startsWith('button.lt-li') &&
    nodes(n).some(x=>x.children.includes(unrelated.content)));
  const tabs=()=>nodes(root).find(n=>n.tag==='nav.lt-tabs');
  const inboxTab=()=>tabs().children.find(n=>nodes(n).some(x=>x.children.includes('来函')));
  inboxTab().props.onclick();
  const oldRow=rowByExcerpt();assert(oldRow);
  borrowed=true;events.get('view:changed')();
  assert.equal(unrelated._playerRead,false,'entering observation with the existing screen open never reads an unrelated fresh letter');
  assert.equal(l()._playerRead,false,'opening and selecting a correspondent is not an explicit letter read');
  const borrowedRow=rowByExcerpt();assert(borrowedRow);borrowedRow.props.onclick();
  assert.equal(unrelated._playerRead,false,'an observed letter remains read-only');
  borrowed=false;events.get('view:changed')();
  assert.equal(unrelated._playerRead,false,'returning to the native seat opens only its list');
  const replaced=JSON.parse(JSON.stringify(c.GM));c.GM=replaced;events.get('game:entered')();
  const newLetter=()=>c.GM.letters.find(x=>x.id===unrelated.id);
  assert.equal(newLetter()._playerRead,false,'on load, matching IDs do not make read marks');
  oldRow.props.onclick();
  assert.equal(newLetter()._playerRead,false,'a retained button from before observation/load does not consume a fresh paper');
  const currentRow=rowByExcerpt();assert(currentRow);currentRow.props.onclick();
  assert.equal(newLetter()._playerRead,true,'explicit same-world click from the native seat marks precisely the selected letter');
  assert.equal(l()._playerRead,false,'explicit click does not mark a different paper');
  await book.close();

  const sharedId='historical-shared-envelope';
  const paper=(from,to,content)=>({id:sharedId,from:from.name,fromId:from.id,to:to.name,toId:to.id,content,
    status:'delivered',sentTurn:1,deliveryTurn:c.GM.turn,_npcInitiated:true,_playerRead:false});
  const first=paper(head,b,'旧档第一封异文'),second=paper(a,b,'旧档第二封异文');
  const otherSeat=paper(a,other,'旁座独有原函');
  c.GM.letters.unshift(first,second,otherSeat);
  await book.open();
  const rowByBody=text=>nodes(root).find(n=>n.tag.startsWith('button.lt-li')&&nodes(n).some(x=>x.children.includes(text)));
  const secondRow=rowByBody(second.content);assert(secondRow,'the second old card is visible by its own preview');
  const sheet=()=>nodes(root).filter(n=>n.tag==='div.lt-flow').map(visibleTextOf).join('');
  function visibleTextOf(el){return nodes(el).flatMap(n=>n.children.filter(x=>typeof x==='string')).join(' ');}
  assert.equal(letters.letter(sharedId),null,'ambiguous visible ID does not resolve to the first original');
  secondRow.props.onclick();
  assert(!sheet().includes(first.content)&&!sheet().includes(second.content),'a click on a duplicate ID opens neither original');
  assert(!first._playerRead&&!second._playerRead,'nothing is consumed by the ambiguous selection');
  const beforeReply=JSON.stringify(c.GM);
  assert.equal(letters.send({content:'不得替换原函',targets:[a.name],replyingTo:sharedId}).ok,false);
  assert.equal(JSON.stringify(c.GM),beforeReply,'ambiguous paper cannot reach the original send writer');
  letters.markRead(sharedId);letters.markAllRead();
  assert(!first._playerRead&&!second._playerRead&&!otherSeat._playerRead,'neither direct nor bulk read marks ambiguous or hidden originals');
  assert.equal(letters.letter(key).can.reply,true,'unique original plan still has its ordinary reply');
  const removeSecond=c.GM.letters.indexOf(second);c.GM.letters.splice(removeSecond,1);
  secondRow.props.onclick();
  assert(!first._playerRead,'a stale second card cannot silently open the first when its duplicate disappears');
  c.GM.letters.splice(removeSecond,0,second);
  borrowed=true;events.get('view:changed')();
  const observedRow=rowByBody(second.content);assert(observedRow);observedRow.props.onclick();
  assert(!first._playerRead&&!second._playerRead,'observing duplicate IDs never consumes either original');
  borrowed=false;
  assert(c.TM.Player.possess(other.id).ok);
  events.get('view:changed')();
  assert.equal(letters.letter(sharedId)?.content,otherSeat.content,'the hidden duplicates do not replace the unique visible record for another real seat');
  const freshOther=rowByBody(otherSeat.content);assert(freshOther);freshOther.props.onclick();
  assert(otherSeat._playerRead&&!first._playerRead&&!second._playerRead,'only the newly possessed seat’s unique original can be marked');
  await book.close();
}
screen().then(()=>console.log('PASS private letter · real commoner possession/request/delivery, actual screen reply, agreed and deferred paths, authored document and final private receipt · source, identity, old-choice and late-open negatives'),err=>{
  console.error(err);process.exitCode=1;
});
