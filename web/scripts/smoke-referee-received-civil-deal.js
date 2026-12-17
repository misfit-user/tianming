'use strict';
// Existing diplomatic engine, signed receipt and delivery; fixed answers only at the real game turn bridge.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const plain='春市互递桑麻册目，仍各司原市。';
const terms=plain+'州县各自留簿，勿以抄本抵原纸。'.repeat(36)+'\n附卷末字：𠮷。';
const json=x=>JSON.stringify(x);
const reply=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const savedIds=['autosave','slot_0'];
const keys=Object.keys;
const isPresent=(conv,name)=>JSON.stringify(conv).includes(name);
function book(g){
 return g.facs.find(f=>f.id==='fa')._incomingProposals||[];
}
let sequence=0;
function issue(w,text,opts={}){
 const {c,game:g}=w,D=c.TM.FactionDiplomacy,P=c.TM.PoliticalActions;
 const options={type:'deal',toFactionId:'fa',terms:text,...opts};
 const q=D.recordProposals(c.fb,[options],g.turn,
  {binding:P.bind(c.fb,'b',{actingPositionId:'pb',sourceId:'civil-test-'+(++sequence)})}).results[0];
 assert.equal(q.outcome,'submitted',q.reason);
 const a=D.get(q.proposalId);
 assert.equal(a.history[0].actionId,q.actionId);
 assert.equal(a.decisions[0].organizationId,'fb');
 return a;
}
async function start(){
 const w=await enter({partial:'original-civil-deal'}),{c,game:g}=w;
 c.load('tm-wendui.js');
 const own=g.chars.find(x=>x.id==='own-actor');
 own.location='京师';
 c.fa.officeTree[0].positions.push({id:'palace-exchange',name:'本位使署',holderId:own.id,holder:own.name,
  powers:{diplomacy:true,treatySign:true}});
 return {...w,own};
}
function judge(w,readPaper,{errorsBefore=false,miscount=false,remaining=[]}={}){
 let calls=0,planned,last,docs=[],chronicles=0,rounds=0,mis=0;
 w.hook((conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   chronicles++;
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
   assert(!isPresent(conv,'桑麻')&&!isPresent(conv,'不可见')&&!isPresent(conv,'待本人应答'));
   return reply('{"order":[],"style":"annal"}');
  }
  if(!planned){
   rounds++;
   const first=conv.messages[0].text;
   assert.doesNotMatch(first,/不可见|附卷末字|桑麻/);
   const ids=Array.from(first.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const cases=ids.filter(x=>x.includes('/received-deal/'));
   assert.deepEqual(cases.map(x=>decodeURIComponent(x.split('/').at(-1))),remaining.map(p=>'deliveredDeal:'+p.id));
   assert.equal((conv.tools||[]).some(t=>t.name==='readReceivedDeal'),remaining.length>0);
   planned=[];
   if(readPaper){
    const m=cases[0];
    assert(m);
    const input={matter:m,source:readPaper.id,page:'1'};
    if(errorsBefore)planned.push(['readReceivedDeal',input,/先调本件/]);
    planned.push(['inspectMatter',{matter:m},/尚未成约或交割/]);
    if(errorsBefore)planned.push(
      ['readReceivedDeal',{...input,source:remaining[1]?.id||'dp:999'},/不是本件/],
      ['readReceivedDeal',{...input,page:'3'},/没有这一页/]);
    planned.push(['readReceivedDeal',input,/交割或公开记载|履付或公开记载/],['readReceivedDeal',{...input,page:'2'},/第 2 页/]);
    if(miscount)for(let i=0;i<3;i++)planned.push(['closeMatter',{matter:m,account:'已订约与付讫'},/只供调卷|无此在办件/,true]);
    else planned.push(['deferMatter',{matter:m,reason:'尚等本人应答，不代签'},/留案复核/]);
   }
   for(const matter of ids.filter(x=>!cases.includes(x)))
    planned.push(['closeMatter',{matter,account:'本期无事，因未新造执行回执'},undefined]);
  }
  const tail=conv.messages.at(-1);
  if(tail.role==='tool'){
   const r=tail.results[0];
   if(last[2])assert.match(r.content,last[2]);
   if(last[0]==='readReceivedDeal'&&!r.isError)docs.push(r.content.split('\n\n').slice(1).join('\n\n'));
   if(last[3]){assert(r.isError);mis++;}
  }
  last=planned.shift();
  return last?reply('',[{name:last[0],input:last[1],id:'real-civil-docket-'+(++calls)}]):reply('按原凭据留卷，不作履付。');
 });
 return {docs,stats:()=>({rounds,chronicles,mis})};
}
const assets=g=>json([g.guoku,g.neitang,g._publicTreasuryTransfers,g.facs.map(f=>f.treasury)]);
async function compare(w,day,p,state,assetsBefore){
 const {db,game:g}=w;
 for(const x of [g,...await Promise.all(savedIds.map(k=>db.api.load(k).then(s=>s.gameState.GM)))]){
  assert.equal(x.turn,day);
  const originals=book(x).filter(r=>r.id===p.id);
  assert.equal(originals.length,1);
  assert.equal(originals[0].status,state);
  assert.equal(w.c.TM.FactionDiplomacy.get(p.id,x),originals[0]);
  assert.equal(assets(x),assetsBefore,'only reading the native proposal leaves fiscal stock and receipts untouched');
  assert.equal(x.treaties?.filter(t=>t.proposalId===p.id).length||0,state==='accepted'?1:0);
 }
}
async function commit(w){
 const {B}=w;const t=B.request().ticket;
 assert(t);
 assert.equal((await B.run(t)).state,'committed',w.errors.join('\n'));
}
async function pendingThenRealDecision(){
 const w=await start(),{game:g,c,own,R}=w,D=c.TM.FactionDiplomacy;
 // A native automatically selected representative is tested: only the current player has local negotiating power.
 c.fa.officeTree[0].positions[0].powers.diplomacy=false;
 c.fa.officeTree[0].positions[0].powers.treatySign=false;
 const p=issue(w,terms),second=issue(w,'末来另一封交割文，不得串进前件。');D.advance();
 assert.equal(p.messages[0].toId,own.id);assert.equal(p.messages[0].deliveredTurn,1);
 assert.equal(p.knownState[own.id].needsResponse,true);
 assert(g._pendingAudiences.some(q=>q._diplomacyMessageId===p.messages[0].id));
 const snapshot=json(p),numbers=assets(g),stamps=keys(g._npcActionState.receipts);
 const old=R.Intake.prepare();
 assert(!old.tools.some(t=>t.name==='readReceivedDeal'));
 assert(!old.docket.render().includes('待本人应答'));
 let m=judge(w,p,{errorsBefore:true,remaining:[p,second]});
 await commit(w);await compare(w,2,p,'pending',numbers);
 assert.equal(m.docs.join(''),terms);
 assert.deepEqual(m.stats(),{rounds:1,chronicles:1,mis:0});
 assert.equal(json(D.get(p.id)),snapshot);assert.deepEqual(keys(g._npcActionState.receipts),stamps);
 m=judge(w,p,{miscount:true,remaining:[p,second]});
 await commit(w);await compare(w,3,p,'pending',numbers);
 assert.equal(m.docs.join(''),terms);
 assert.equal(m.stats().chronicles,1);assert.equal(m.stats().mis,3);
 assert.equal(json(D.get(p.id)),snapshot);assert.deepEqual(keys(g._npcActionState.receipts),stamps);
 // The original human button, not a model tool, signs exactly this own received document.
 const q=g._pendingAudiences.find(x=>x._factionProposalId===p.id);
 assert(q?._qid);
 c._wdOpenAudience=name=>g.wenduiTarget=name; // only paint/mock the dialogue surface
 c.closeWenduiModal=()=>{};
 c._wdOpenAudienceQueue(q._qid);
 assert.equal(g.wenduiTarget,q.name);
 c._wdEnvoyDecision('accept');
 const signed=D.get(p.id);
 assert.equal(signed.status,'accepted');assert.equal(signed.effectiveTurn,3);
 const t=g.treaties.find(t=>t.proposalId===p.id);
 assert.equal(t.proposalVersion,1);assert.equal(t.terms.text,terms);assert.equal(t.signatures.length,2);
 assert.equal(t.sourceStatus,'verified_decision');
 const receipt=g._npcActionState.receipts[json([t.sourceActionId,'execute'])].result;
 assert.equal(receipt.actorId,own.id);assert.equal(receipt.outcome,'completed');
 assert.equal(receipt.operationRefs[0].id,t.id);
 assert.equal(assets(g),numbers);
 assert(!g._pendingAudiences.some(x=>x._diplomacyMessageId===p.messages[0].id));
 m=judge(w,null,{remaining:[second]});
 await commit(w);await compare(w,4,p,'accepted',numbers);await compare(w,4,second,'pending',numbers);
 assert.equal(m.stats().chronicles,1);
 assert.equal(g.treaties.filter(x=>x.proposalId===p.id).length,1);
 assert.equal(w.online(),0);
}
async function invalidSources(){
 const w=await start(),{game:g,c,own}=w,D=c.TM.FactionDiplomacy;
 const non=issue(w,'不可见－别人所收的文书',{recipientId:'a'});
 const privatePaper=issue(w,'不可见－这份卷内标记为密',{recipientId:own.id});
 const duplicate=issue(w,'不可见－原件出现两本',{recipientId:own.id});
 const broken=issue(w,'不可见－没有原签发行动回执',{recipientId:own.id});
 const changed=issue(w,'不可见－原稿改写导致不核',{recipientId:own.id});
 const missing=issue(w,'不可见－投递出处失证',{recipientId:own.id});
 const other=issue(w,'不可见－非首版交割种类',{recipientId:own.id,type:'alliance'});
 D.advance();
 assert.equal(non.messages[0].toId,'a');
 assert.equal(non.knowledge[own.id],undefined);
 assert.equal(privatePaper.knowledge[own.id],1);
 privatePaper.messages[0].visibility='private';
 book(g).push(JSON.parse(json(duplicate)));
 delete g._npcActionState.receipts[json([broken.history[0].actionId,'execute'])];
 changed.versions[0].terms.text=changed.terms='不可见－原件遭替换';
 assert.equal(other.type,'alliance');
 c.b.location='乙地';
 const inFlight=issue(w,'不可见－仍然在路上的文书',{recipientId:own.id});
 assert.equal(inFlight.messages[0].deliveredTurn,null);
 assert(inFlight.messages[0].deliveryTurn>g.turn);
 // After all native worker advances, invalidate only the last original proof.
 Object.assign(missing.messages[0],{deliveredTurn:null,deliveryTurn:g.turn+4});
 const after=json(book(g)),m=judge(w,null);
 await commit(w);
 assert.equal(g.turn,2);
 assert.equal(json(book(g)),after);assert.equal(m.stats().chronicles,1);
 // A genuine delivery stays local to the original authorized player; loss of current power cannot acquire a read.
 c.b.location='京师';
 const ownPaper=issue(w,'不可见－本人确收，但之后不再使职',{recipientId:own.id});D.advance();
 assert.equal(ownPaper.messages[0].deliveredTurn,2);assert.equal(ownPaper.knownState[own.id].needsResponse,true);
 c.fa.officeTree[0].positions.find(p=>p.id==='palace-exchange').powers={};
 const lost=judge(w,null);await commit(w);assert.equal(lost.stats().chronicles,1);
 assert.equal(w.online(),0);
}
(async()=>{
 await pendingThenRealDecision();
 await invalidSources();
 console.log('referee received civic deal: true first delivery, exact pages, ordinary human signing, visibility, both saves and non-dispatch passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
