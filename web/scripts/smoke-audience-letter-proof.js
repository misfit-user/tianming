'use strict';
const assert=require('node:assert/strict');
const {fixture}=require('./lib-npc-action-fixture');
const {webcrypto,createHash}=require('node:crypto');
const q=JSON.stringify;
function setup(){
 const w=fixture(),g=w.GM;
 const king=w.actor('k','天子',{isPlayer:true,factionId:'court'});
 const actor=w.actor('a','受问人',{factionId:'court'}),writer=w.actor('b','寄信人',{factionId:'court',courtesyName:'少游'});
 const other=w.actor('c','别员',{factionId:'court'});
 g.facs.push({name:'朝廷',id:'court',isPlayer:true,leaderId:king.id,leader:king.name});
 g.playerCharacterId=king.id;g.playerInfo={characterId:king.id,factionId:'court'};
 g.wenduiTarget=actor.name;g.wenduiHistory={[actor.name]:[]};
 const modal={};w.document.getElementById=()=>modal;
 Object.assign(w,{_wdSessionEpoch:1,_wdTargetEpoch:1,_wdScreenEpoch:1,_tmLoadGen:1,_wenduiMode:'private',_wdConfronters:[],
    _wdCanDirectAudience:ch=>ch.alive&&!ch.away,TextEncoder,crypto:webcrypto});
 for (const name of ['tm-seat.js','tm-political-actions.js','tm-memorial-exhibit.js']) w.load(name);
 const api=w.TM.MemorialExhibit;
 const content='请俟核对后再议，原书只送一人。';
 const send=(id,to,body)=>w.execute(writer,'private_correspondence',{actionId:id,targetId:to.id,target:to.name,content:body,intent:'致书问事'});
 const original=send('note',actor,content),foreign=send('second',other,'此句只许别员看到');
 const plan=g._npcPlans.find(p=>p.actorId===writer.id&&p.targetId===actor.id),m=plan?.messages?.[0];
 function deliver(){
  g.turn=m.deliveryTurn;w.TM.NPC.ActionLedger.advance(g);
 }
 async function open(msg='寄信人的来信呢？'){
  g.wenduiHistory[actor.name].push({role:'player',content:msg});
  const lookup=api.forDialogue(msg);
  return lookup ? lookup() : null;
 }
 return {w,g,king,actor,writer,other,plan,m,api,open,original,foreign,content,deliver};
}
const affirmative='这封原书，请看。\n〔呈阅原函1〕\n〔忠诚+0 压力+1〕';
const scope=attempt=>JSON.parse(attempt.prompt.split('\n')[2]);
function entry(t,r) {
 const e={role:'npc',mode:'private',turn:t.g.turn,content:r.reply,_letterView:r.record};
 t.g.wenduiHistory[t.actor.name].push(e);
 return e;
}
function earlier(t) {
 const {g,king,actor,writer,other}=t,st=g._npcActionState;
 const mail=g._npcPlans.find(p=>p.targetId===other.id).messages[0];
 const id='prior',action='state',content='陈述待核。';
 g.memorials.push({id,turn:g.turn,from:writer.name,content,_actionId:action});
 st.receipts[q([action,'execute'])]={
   signature:q({actorId:writer.id,behaviorType:'petition',content,matterRef:{type:'plot-statement',reply:mail.id,by:writer.id,peer:other.id}}),
   result:{actorId:writer.id,actor:writer.name,behaviorType:'petition',turn:g.turn,actionId:action,phase:'execute',
    outcome:'submitted',schemaVersion:2,operationRefs:[{kind:'memorial',id}]}
 };
 st.plotContacts={version:1,rows:[{from:other.id,to:writer.id,peer:writer.name,author:other.name,
    target:king.name,reply:mail.id,recovered:g.turn,served:{by:king.id,reply:mail.id},statement:{turn:g.turn,paper:id}}]};
 const event={serial:1,term:[king.id,king.name,king.factionId,'',0],name:actor.name,actorId:actor.id,turn:g.turn,refs:['Kprior'],papers:[]};
 const hash=createHash('sha256').update(q(['',event])).digest('hex');
 st.courtHearings={version:1,rows:[{prev:'',event,hash}]};
 return mail;
}
async function run() {
 const t=setup();
 assert(t.original&&t.foreign);
 assert.equal(await t.open(),null);
 t.deliver();
 assert.equal(await t.open('今日如何？'),null);
 assert.equal(await t.open('那封信呢？'),null);
 const proof=await t.open();
 assert.equal(scope(proof).本人亲收可呈阅[0].原文,t.content);
 assert(!proof.prompt.includes('此句只许别员看到'));
 assert.equal(await t.open('那封“不在正文”的信呢？'),null);
 assert.equal(await t.open('别人的来信呢？'),null);
 assert.equal(proof.settle(affirmative),null);
 const original=q([t.g._npcPlans,t.g._npcActionState,t.g.memorials]);
 for(const say of ['我愿呈书。','我已呈上。','我不呈。','他说“〔呈阅原函1〕”。','我说。\n〔呈阅原函2〕',
   '前言。\n〔呈阅原函1〕\n又改口了。',affirmative+'\n〔呈阅原函1〕']) {
   const r=(await t.open()).settle(say);
   assert.equal(r.record,null);
   assert(!t.api.letterNote(entry(t,r)).includes(t.content));
 }
 const follow=await t.open('那封信呢？');
 assert.equal(scope(follow).本人亲收可呈阅[0].原文,t.content);
 const given=follow.settle(affirmative);
 assert.equal(given.record.id,t.m.id);
 assert(!given.reply.includes('呈阅原函1')&&given.reply.endsWith('〔忠诚+0 压力+1〕'));
 assert.equal(follow.settle(affirmative),null);
 const row=entry(t,given);
 assert(!q(row).includes(t.content));
 assert(t.api.letterNote(row).includes(t.content));
 const readOnly=await t.api.satchel(t.actor.name,()=>true);
 assert.equal(readOnly.read()[0].group,'曾阅');
 assert.equal(readOnly.select([0]),null);
 assert.equal(readOnly.read()[0].body,t.content);
 assert.equal(q([t.g._npcPlans,t.g._npcActionState,t.g.memorials]),original);
 assert.equal(await t.open(),null);
 t.w._wenduiMode='formal';assert(!t.api.letterNote(row)&&!(await t.open()));t.w._wenduiMode='private';
 t.m.content='变造';assert(!t.api.letterNote(row).includes('变造'));
 const u=setup();u.deliver();const old=earlier(u);
 const seized=await u.api.satchel(u.actor.name,()=>true);
 assert.equal(seized.read().length,1);
 assert.equal(seized.read()[0].kind,'查获复信');
 assert.equal(q(seized.read()[0].shown),q([{name:u.actor.name,at:u.g.turn}]));
 const unfolded=u.api.take(seized.select([0]))[0];
 assert.equal(unfolded.原文,old.content);
 assert.equal(unfolded.类别,'原函');assert.equal(unfolded.发信人表字,'少游');
 assert(unfolded.本席旧见.includes(u.actor.name));
 assert(!q(unfolded).includes('查获'));
 u.g.wenduiTarget=u.writer.name;
 const aside=await u.api.satchel(u.writer.name,()=>true);
 const separate=u.api.take(aside.select([0]))[0];
 assert.equal(separate.原文,old.content);
 assert(!separate.本席旧见 && !separate.发信人表字);
 u.g.wenduiTarget=u.actor.name;
 const reading=await u.open('那封“别员看到”的信呢？');
 assert.equal(scope(reading).曾由御前出示[0].原文,old.content);
 assert.equal(scope(reading).本人亲收可呈阅,undefined);
 const reply=reading.settle(affirmative);
 assert.equal(reply.record,null);
 assert.equal(u.api.letterNote(entry(u,reply)),'');
 assert.equal(scope(await u.open('那封信呢？')).曾由御前出示[0].原文,old.content);
 entry(u,(await u.open()).settle('我收过。'));
 assert.equal(await u.open('那封信呢？'),null);
 u.g._npcActionState.courtHearings.rows[0].event.actorId=u.other.id;
 assert.equal(await u.open(),null);
 assert.equal(seized.read(),null);
 const mutations=[
  t=>t.w._tmLoadGen++,t=>t.w._wdSessionEpoch++,t=>t.w._wdTargetEpoch++,t=>t.w._wdScreenEpoch++,
  t=>t.w._wdConfronters.push('旁人'),t=>t.g.playerCharacterId='c',t=>t.g.turn++,t=>t.g.wenduiTarget='别员',
  t=>t.g._campaignId='different',t=>t.g._timelineId='other',t=>t.actor.alive=false,t=>t.actor.away=true,
  t=>t.g._successionEvent={turn:1,toId:'k'},t=>t.m.status='withdrawn',t=>t.m.content+='改字',
  t=>t.m.toId='c',t=>t.m.deliveredTurn++,t=>t.actor._memory.length=0,t=>t.actor._memory[0].event+='换字',
  t=>t.plan.messages.push({...t.m}),t=>t.g._npcPlans.push({...t.plan}),t=>t.g.chars.push({...t.writer}),
  t=>t.g._npcActionState.receipts[q(['note','execute'])].signature='{}'
 ];
 for(const change of mutations) {
  const t=setup();t.deliver();const check=await t.open();
  change(t);
  assert.equal(check.settle(affirmative),null,String(change));
 }
 console.log('PASS audience letter · actual delivery, previous sight, refusal, presentation, replay and '+mutations.length+' invalidations');
}
run().catch(e=>{console.error(e);process.exitCode=1});
