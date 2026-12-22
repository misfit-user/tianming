'use strict';
const assert=require('assert/strict'),{fixture}=require('./lib-npc-action-fixture');
let checks=0;const eq=(a,b,m)=>{assert.equal(a,b,m);checks++;};
function formal(c){['tm-ai-apply-deaths.js','tm-endturn-apply.js','tm-endturn-apply-stages.js'].forEach(c.load);return async output=>{
 const context={results:{sc1:output},record:{},prompt:{sc:''},input:{},meta:{timing:{}},apply:{applied:{}}};
 await c.TM.Endturn.AI.apply.writeBack(context);return context;
};}
function output(actor,target,phase,plan,extra={}){return {actorId:actor.id,name:actor.name,behaviorType:'private_correspondence',targetId:target.id,target:target.name,action:'办理书目事项',intent:'办理书目事项',phase,planId:plan&&plan.id,...extra};}
async function social(){
 const c=fixture(),a=c.actor('a','甲'),b=c.actor('b','乙'),apply=formal(c);
 const first=output(a,b,'execute',null,{actionId:'formal-social'}),initial=await apply({npc_actions:[first]});
 let plan=c.GM._npcPlans[0];eq(plan.status,'in_transit','formal SC1 creates one real request');eq(initial.results.sc1.npc_actions[0].status,'submitted','UI result comes from actual receipt');
 await apply({npc_actions:[{...first}],npc_correspondence:[{...first,from:a.name,to:b.name}]});eq(c.GM._npcPlans.length,1,'main actions and correspondence share the same action');
 c.GM.turn++;await apply({npc_interactions:[{...output(b,a,'respond',plan,{response:'accept'}),actor:b.name,type:'private_correspondence'}]});eq(plan.status,'in_transit','formal interaction returns a response');
 c.GM.turn++;await apply({});c.GM.turn++;
 await apply({npc_actions:[output(b,a,'perform',plan,{content:'目录：礼、史、文'})]});eq(plan.steps.length,1,'actual document submitted');
 c.GM.turn++;await apply({npc_actions:[output(a,b,'feedback',plan,{content:'目录已核收',evaluation:'satisfied'})]});c.GM.turn++;await apply({});eq(plan.status,'done','formal social loop closes');
 eq(c.GM._npcActionLedger.filter(e=>e.actionId==='formal-social').length,1,'one originating action ledger entry');
 eq(c.NpcEngine,undefined,'retired engine remains absent');
 // Agent's existing relation entry resolves the same action ID; it cannot replay the request.
 eq(c.applyNpcInteraction(a.name,b.name,'private_correspondence',{actionId:'formal-social',actorId:a.id,targetId:b.id,description:'办理书目事项',_agent:true}),true,'Agent entry reads the original receipt');
 eq(c.GM._npcPlans.length,1,'Agent replay does not fork another obligation');
 return c;
}
async function office(){
 const c=fixture(),a=c.actor('a','主簿',{officialTitle:'主簿'}),b=c.actor('b','库吏',{officialTitle:'库吏'}),apply=formal(c),box=n=>({stock:n,available:n,quota:60,used:0});
 c.GM.officeTree=[{id:'source',name:'甲署',publicTreasury:{money:box(100),grain:box(0),cloth:box(0)},positions:[{id:'supervise',name:'主簿',holder:a.name,holderId:a.id,powers:{supervise:true}},{id:'cashier',name:'库吏',holder:b.name,holderId:b.id,powers:{treasurySpend:true},treasuryBinding:{role:'custodian',accountRef:'source'}}]},{id:'dest',name:'乙署',publicTreasury:{money:box(0),grain:box(0),cloth:box(0)},positions:[]}];
 c.GM.publicTreasuryConfig={schema:'tm-public-treasury/2',accounts:['source','dest'].map(id=>({id,kind:'physical',factionId:'朝廷',source:{kind:'department',id}}))};
 await apply({npc_actions:[output(a,b,'execute',null,{behaviorType:'office_duty',actingPositionId:'supervise',actionId:'formal-duty',task:{kind:'public_transfer',fromAccount:'source',toAccount:'dest',amounts:{money:40}},intent:'核对并移交四十贯'})]});
 const p=c.GM._npcPlans[0];c.GM.turn++;await apply({npc_actions:[output(b,a,'respond',p,{response:'accept',actingPositionId:'cashier',content:'已核材料'})]});c.GM.turn++;await apply({});c.GM.turn++;
 c.GM.officeTree[0].positions[1].powers.treasurySpend=false;
 await apply({npc_actions:[output(b,a,'perform',p)]});eq(c.GM.officeTree[0].publicTreasury.money.stock,100,'reformed power prevents pending expense');eq(p.status,'needs_replan','obligation survives reform');
 c.GM.officeTree[0].positions[1].powers.treasurySpend=true;c.GM.turn++;await apply({npc_actions:[output(b,a,'perform',p,{actionId:'formal-duty-transfer'})]});
 if(c.GM.officeTree[0].publicTreasury.money.stock!==60)console.error(JSON.stringify({plan:p,diagnostics:c.GM._npcDecisionDiagnostics.slice(-3),office:c.GM.officeTree[0]}));eq(c.GM.officeTree[0].publicTreasury.money.stock,60,'real source debit');eq(c.GM.officeTree[1].publicTreasury.money.stock,40,'real destination credit');eq(c.GM.officeTree[0].publicTreasury.money.used,40,'separate spending quota consumed');
 c.GM.turn++;await apply({npc_actions:[output(a,b,'feedback',p,{content:'交割已核'})]});c.GM.turn++;await apply({});eq(p.status,'done','formal duty loop closes');
 eq(c.GM._publicTreasuryTransfers.length,1,'one financial operation');return c;
}
function saveRoundtrip(c){
 c.setTimeout=()=>0;c.clearTimeout=()=>{};c.localStorage={getItem:()=>null,setItem(){},removeItem(){}};c.generateMemorials=()=>{};
 ['tm-utils.js','tm-save-stable-id-migration.js','tm-save-world-validation.js','tm-save-lifecycle.js'].forEach(c.load);
 const snapshot=c._buildSaveState({format:'idb',prepare:false,detach:true}),money=c.GM.guoku.money,count=c.GM._npcPlans.length,receipts=Object.keys(c.GM._npcActionState.receipts).length;
 c.GM=JSON.parse(JSON.stringify(snapshot.GM));c._restoreSavedFields({});
 eq(c.GM._npcPlans.length,count,'actual save builder and restore preserve plans');eq(Object.keys(c.GM._npcActionState.receipts).length,receipts,'actual save builder preserves durable operation index');eq(c.GM.guoku.money,money,'load has no inferred monetary effects');
 const before=JSON.stringify(c.GM._npcActionState);c.TM.NPC.ActionLedger.migrate(c.GM);eq(JSON.stringify(c.GM._npcActionState),before,'migration is repeatable');
}
async function legacyNpcSettlement(){
 const c=fixture(), a=c.actor('a','甲'), b=c.actor('b','乙',{_face:60}), witness=c.actor('w','见证人');
 const player=c.actor('p','今主'), former=c.actor('old','前主',{isPlayer:true});
 c.actor('dup-a','同名旁人'); c.actor('dup-b','同名旁人'); c.actor('dead','已故旁人',{alive:false});
 c.P.playerInfo.characterName=former.name;
 c.GM.playerCharacterId=player.id;
 c.TM.Player={isCurrentCharacter:(ch,g)=>ch.id===g.playerCharacterId};
 const apply=formal(c), memories=[], ties=[];
 c.NpcMemorySystem.remember=(name,_txt,_mood,_weight,_who,opts)=>memories.push([name,opts?.characterRef?.id]);
 c.AffinityMap.add=(...args)=>ties.push(args);
 c.applyNpcInteraction=()=>true;
 const type='frame_up';
 eq(c.TM.NPC.ActionLedger.owns(type),false,'test reaches the ordinary settlement branch');
 await apply({npc_interactions:[
  {actor:a.name,target:b.name,type,description:'议论',involvedOthers:[player.name,witness.name,'同名旁人','已故旁人']},
  {actor:a.name,target:player.name,type,description:'弹劾'},
  {actor:a.name,target:former.name,type,description:'不送给现视角'}
 ]});
 eq(memories.some(m=>m[1]===witness.id),true,'witness gets memory bound to the resolved character');
 eq(memories.some(m=>m[0]===player.name),false,'current player is not a third-party NPC memory recipient');
 eq(ties.some(x=>x[1]===player.name),false,'current player is skipped for third-party affinity');
 eq(memories.some(m=>['同名旁人','已故旁人'].includes(m[0])),false,'ambiguous/deceased witnesses receive no memory');
 eq(ties.some(x=>['同名旁人','已故旁人'].includes(x[1])),false,'ambiguous/deceased witnesses are not linked');
 eq(c.GM.memorials.length,1,'dispatch only when target is the current player, not the stale player name');
 // Exercise the legacy route when the optional registered slander handler is absent.
 const ledger=c.TM.NPC.ActionLedger, owns=ledger.owns;
 ledger.owns=type=>type==='slander'?false:owns(type);
 for (const [behaviorType,loss] of [['frame_up',12],['expose_secret',12],['slander',10]]) {
  b._face=60;
  await apply({npc_actions:[{name:a.name,target:b.name,action:'人物活动',behaviorType}]});
  eq(b._face,60-loss,behaviorType+' uses the actual FaceSystem write path');
 }
}
async function namesakeSettlement(){
 const c=fixture(); c.initDataListeners=()=>{}; c.load('tm-indices.js');
 const a=c.actor('a','甲'), wrong=c.actor('wrong','同名乙',{_face:60}), right=c.actor('right','同名乙',{_face:60});
 const witness=c.actor('w','见证人'), second=c.actor('w2','另一见证人');
 const apply=formal(c);
 const act={name:a.name,target:right.name,targetId:right.id,action:'构陷案',behaviorType:'frame_up'};
 await apply({npc_actions:[act]});
 eq(right._face,48,'direct consequence follows targetId');eq(wrong._face,60,'namesake face unchanged');
 eq(right.stress,12,'direct consequence affects only the target');eq(wrong.stress,undefined,'namesake stress unchanged');
 eq(right._memory.some(m=>/构陷/.test(m.event)),true,'victim memory follows resolved object');
 eq((wrong._memory||[]).length,0,'namesake receives no victim memory');
 await apply({npc_actions:[{...act,targetId:undefined},{...act,targetId:'unknown'},{...act,target:a.name}]});
 eq(right._face,48,'ambiguous, unknown and mismatched references do not apply');
 eq(wrong._face,60,'ambiguous references do not fall back to first namesake');
 const interact={actor:a.name,target:right.name,targetId:right.id,type:'frame_up',description:'二人对质',involvedOthers:[...Array(7).fill(witness.name),second.name]};
 await apply({npc_interactions:[interact]});
 eq(right.relations[a.name].hostility,30,'real relationship write targets the chosen living person');
 eq(wrong.relations,undefined,'another living namesake receives no relationship');
 eq(!!a.relations[right.id],true,'reverse relationship uses stable key when name is ambiguous');
 eq(c.AffinityMap.get(a.name,witness.name),2,'duplicate witnesses count once');
 eq(c.AffinityMap.get(a.name,second.name),2,'duplicate witnesses do not crowd out others');
 wrong.alive=false; c.buildIndices();
 await apply({npc_interactions:[{...interact,description:'次日对质',involvedOthers:[]}]});
 eq(right.relations[a.name].hostility,60,'deceased namesake does not steal the living target write');
 eq(wrong.relations,undefined,'deceased namesake remains untouched');
 const rival=c.actor('aa','同名行动人'), actual=c.actor('ab','同名行动人');
 const victim=c.actor('v','受害者',{_face:60});
 c.buildIndices();
 await apply({npc_actions:[{name:actual.name,actorId:actual.id,target:victim.name,targetId:victim.id,behaviorType:'frame_up',action:'同名构陷案'}]});
 eq(victim._face,48,'resolved actor action still applies');
 eq(actual._memory.some(m=>m.event==='同名构陷案'),true,'actor memory goes to the explicit actor');
 eq((rival._memory||[]).length,0,'wrong actor never receives action memory');
 eq(c.AffinityMap.get(victim.name,actual.name),0,'legacy ambiguous shared pair is not written');
 eq(c.GM._npcActionLedger.some(e=>e.characterId===actual.id&&e.targetId===victim.id),true,'receipt retains both stable IDs');
 a.aliases=['甲公'];const aliasRival=c.actor('ar','甲公'), aliasWitness=c.actor('aw','新旁人');
 c.buildIndices();
 await apply({npc_interactions:[{actor:'甲公',actorId:a.id,target:victim.name,targetId:victim.id,type:'frame_up',description:'别名对质',involvedOthers:[aliasWitness.name]}]});
 eq(c.AffinityMap.get(a.name,aliasWitness.name),2,'witness affinity uses resolved actor name');
 eq(c.AffinityMap.get(aliasRival.name,aliasWitness.name),0,'actor alias does not write to namesake');
 c.GM.playerCharacterId=victim.id;
 c.TM.Player={isCurrentCharacter:(ch,g)=>ch.id===g.playerCharacterId};
 const prev=c.GM.memorials.length;
 await apply({npc_interactions:[{actor:actual.name,actorId:actual.id,target:victim.name,targetId:victim.id,type:'express_gratitude',description:'不应送入按名处理的奏疏'}]});
 eq(c.GM.memorials.length,prev,'ambiguous sender does not enter name-only memorial pipeline');
 victim.aliases=['受害人别号'];victim._face=60;
 c.buildIndices();
 await apply({npc_actions:[{name:a.name,target:'受害人别号',action:'按别号结算',behaviorType:'frame_up'}]});
 eq(victim._face,48,'a unique known legacy target alias resolves without a targetId');
 wrong.name='已改名';c.buildIndices();
 await apply({npc_interactions:[{...interact,description:'改名后对质',involvedOthers:[]}]});
 eq(!!a.relations[right.id],true,'existing stable relationship key survives roster disambiguation');
 eq(a.relations[right.name],undefined,'do not fork a parallel relationship under the now unique name');
}
function identityRuntime() {
  const c = fixture();
  c.initDataListeners = () => {};
  c.localStorage = {getItem: () => null};
  c.DebugLog = {log(){}, warn(){}};
  c.setTimeout = () => 0;
  ['tm-utils.js', 'tm-indices.js', 'tm-player-core.js'].forEach(c.load);
  return c;
}
async function strictHarmLabels() {
  const c = identityRuntime(), apply = formal(c);
  const a = c.actor('maker','陆伯安',{zi:'思远'}), b = c.actor('chosen','张仲景',{zi:'仲明',haoName:'山居',_face:60});
  const harm = (fields) => apply({npc_actions:[{name:a.name, actorId:a.id, target:b.name, targetId:b.id, action:'构陷一事', behaviorType:'frame_up', ...fields}]});
  c.buildIndices();
  // Both tools are live: the legacy fuzzy reader actually WOULD choose this person.
  eq(c._fuzzyFindChar('张仲达'), b, 'control: real fuzzy reader guesses by prefix');
  const rejected = await harm({target:'张仲达'});
  eq(rejected.results.sc1.npc_actions.length,0,'rejected harm is not presented as a completed act');
  await harm({target:'张仲达', targetId:undefined});
  await harm({name:'陆伯德'}); await harm({name:'陆伯德', actorId:undefined});
  await harm({characterId:'wrong'}); await harm({target:'仲明', targetId:'missing'});
  eq(b._face,60,'wrong labels, missing ids and prefix guesses cannot spend face');
  eq(b.stress,undefined,'rejected harms do not add stress');
  eq((c.GM._npcActionLedger||[]).length,0,'rejected harms do not create receipts');
  await harm({name:a.zi,target:b.zi}); eq(b._face,48,'matching actor and target ids accept declared courtesy names');
  await harm({target:b.zi,targetId:undefined}); eq(b._face,36,'unique declared courtesy name works without id');
  const twin=c.actor('twin','旁人',{zi:b.zi,_face:60});
  c.buildIndices(); await harm({target:b.zi,targetId:undefined});
  eq(b._face,36,'a shared courtesy name alone cannot spend face');
  await harm({target:b.zi}); eq(b._face,24,'id disambiguates two declared courtesy names');
  eq(twin._face,60,'other courtesy-name bearer is untouched');
  c.actor('dead-prior',a.name,{alive:false}); c.buildIndices();
  await harm({actorId:undefined, target:b.haoName});
  eq(b._face,12,'one living actor with a deceased namesake still files a receipt');
}
async function opaqueRelationKeys() {
  const c = identityRuntime(), apply = formal(c);
  const player=c.actor('seat','今主',{isPlayer:true}), a=c.actor('a','司马'), aliasTarget=c.actor('皇帝','同名乙'), other=c.actor('b2','同名乙');
  c.GM.playerCharacterId=player.id; c.P.playerInfo.characterName=player.name; c.buildIndices();
  eq(c.canonicalizeCharName(aliasTarget.id), player.name, 'control: runtime interprets this text as a player title');
  const interact=(actor,target)=>apply({npc_interactions:[{actor:actor.name, actorId:actor.id, target:target.name, targetId:target.id, type:'frame_up',description:'二人议事'}]});
  await interact(a,aliasTarget);
  eq(a.relations[aliasTarget.id]?.history.length,1,'stable id matching player title remains literal in forward key');
  eq(a.relations[player.name],undefined,'player is not inserted as relation endpoint');
  eq(aliasTarget.relations[a.name]?.hostility,30,'reverse relation belongs to correct namesake');
  eq(other.relations,undefined,'unchosen namesake remains unchanged');
  a.relations['陛下']={hostility:4}; // old, genuinely name-keyed player relation
  other.name='王司业'; c.GM.turn++; c.buildIndices();
  eq(a.relations[aliasTarget.id]?.history.length,1,'turn change and alias-ledger normalization preserve the stable key');
  eq(a.relations[player.name]?.hostility,4,'ordinary legacy player alias still normalizes');
  await interact(a,aliasTarget);
  eq(a.relations[aliasTarget.id]?.history.length,2,'existing opaque key reused after namesake renamed');
  eq(a.relations[aliasTarget.name],undefined,'no parallel name key');
  eq(c.ensureCharRelation(a.name,'皇帝'),a.relations[player.name],'legacy name APIs still resolve player titles');
}
async function rippleEndpoints() {
  for (const duplicate of [true,false]) {
    const c=identityRuntime(), apply=formal(c);
    const actual=c.actor('actual','行动人'), rival=duplicate?c.actor('rival',actual.name):null;
    const friend=c.actor('friend','挚友'), same1=c.actor('f1','同名友'), same2=c.actor('f2',same1.name);
    const player=c.actor('p','今主'), ghost=c.actor('d','亡人',{alive:false});
    const b=c.actor('subject','案中人',{_face:60,_impressions:{挚友:{favor:20},同名友:{favor:20},今主:{favor:-20},亡人:{favor:20}}});
    c.GM.playerCharacterId=player.id; c.buildIndices();
    await apply({npc_actions:[{name:actual.name, actorId:actual.id, target:b.name, targetId:b.id, action:'一桩构陷',behaviorType:'frame_up'}]});
    eq(b._face,48,'real frame_up applies');
    eq((friend._memory||[]).some(m=>m.actorId===friend.id&&m.event.includes(b.name)),true,'unambiguous friend gets real ripple memory');
    if (rival) {
      eq((rival._memory||[]).length,0,'wrong actor never receives mirrored ripple');
      eq(rival._impressions,undefined,'wrong actor impressions remain untouched');
      eq(friend._impressions?.[actual.name],undefined,'friend does not attach a name-only impression to ambiguous actor');
    }
    for (const excluded of [same1,same2,player,ghost]) {
      eq((excluded._memory||[]).length,0,'excluded recipient gets no memory: '+excluded.id);
      eq(c.AffinityMap.get(excluded.name,actual.name),0,'excluded recipient gets no ripple affinity: '+excluded.id);
    }
    eq(c.AffinityMap.get(friend.name,actual.name),duplicate?0:-3,'unique pair alone receives distinct -3 ripple');
  }
}
async function crossNamespaceSettlement() {
  const c=identityRuntime(), apply=formal(c);
  const player=c.actor('p','今主',{isPlayer:true}), a=c.actor('a','徐州');
  const friend=c.actor('third','司马',{zi:'季民',_face:60}), side=c.actor('司马','李卿',{_face:60});
  const twin=c.actor('徐州','李卿',{_face:60}), ziCollision=c.actor('季民','其他',{_face:60});
  const owner=c.actor('old','旧主簿',{relations:{皇帝:{trust:73,history:[{event:'旧事'}]}}});
  const target=c.actor('v','案中人',{_face:60,_impressions:{司马:{favor:21}}});
  c.actor('皇帝','商人');
  c.GM.playerCharacterId=player.id; c.P.playerInfo.characterName=player.name;
  a.relations={司马:{trust:72,history:[{event:'来源不明的旧事'}]}};
  c.buildIndices();
  eq(owner.relations[player.name]?.trust,73,'legacy title remains the player even if someone else has that literal ID');
  eq(owner.relations[player.name]?.history[0].event,'旧事','legacy history retained');
  eq(owner.relations['皇帝'],undefined,'legacy title migrates normally');
  const interact=(to,description)=>apply({npc_interactions:[{actor:a.name,actorId:a.id,target:to.name,targetId:to.id,type:'frame_up',description}]});
  const row=to=>Object.values(a.relations).filter(r=>r.peerCharacterId===to.id);
  for (const [i,to] of [friend,side,twin].entries()) {
    await interact(to,'本次第'+i+'事');
    eq(row(to).length,1,'exactly one slot for each resolved person');
    eq(row(to)[0].history[0].event,'本次第'+i+'事','only intended event exists in their own slot');
    eq(Object.values(to.relations).some(r=>r.peerCharacterId===a.id&&r.hostility===30),true,'reverse relation not lost to false self-check');
  }
  eq(a.relations['司马'].trust,72,'unproven legacy collision is preserved unchanged');
  eq(a.relations['司马'].history.length,1,'no new action overwrites old unbound history');
  a.relations=JSON.parse(JSON.stringify(a.relations)); c.GM.turn++; c.buildIndices();
  await interact(side,'次日之事'); eq(row(side).length,1,'same person reuses bound slot after serialized round trip');
  eq(row(side)[0].history.length,2,'exactly one new event for chosen target');
  eq(row(friend)[0].history.length,1,'unique friend did not acquire another person’s event');
  eq(row(twin)[0].history.length,1,'actor-name/id collision remains independent');
  const harm=(label,id)=>apply({npc_actions:[{name:a.name,actorId:a.id,target:label,targetId:id,action:'行事·'+label,behaviorType:'frame_up'}]});
  await harm(friend.name); await harm(friend.zi);
  eq(friend._face,36,'name and courtesy name select their bearer, not a coincidentally equal ID');
  eq(side._face,60,'name-collision ID never receives face loss');
  eq(ziCollision._face,60,'courtesy-name-collision ID never receives face loss');
  const marker=(ch)=>(ch._memory||[]).filter(m=>m.event.includes(target.name)).length;
  const before=marker(friend), wrong=marker(side), rightAffinity=c.AffinityMap.get(a.name,friend.name);
  await harm(target.name,target.id);
  eq(marker(friend),before+1,'name-keyed legacy impression reaches actual friend');
  eq(marker(side),wrong,'unrelated ID collision gets no ripple memory');
  eq(c.AffinityMap.get(a.name,friend.name),rightAffinity-3,'only the named friend receives the ripple');
}
async function nativeMemoryEndpoints() {
  for (const collision of [false,true]) {
    const c=identityRuntime(), apply=formal(c);
    c.load('tm-start-contracts.js');
    const a=c.actor('a-real','主事'), b=c.actor('v-real','被害者',{_face:60}), f=c.actor(collision?a.name:'f-real','好友');
    c.actor('other-a','主事'); // explicit IDs also work when there are display namesakes
    c.actor(b.name,'无关人'); if (!collision) c.actor(a.name,'无关二人');
    c.GM.startContext={characterId:'p'}; b._impressions={[f.id]:{favor:21}}; c.buildIndices();
    await apply({npc_actions:[{name:a.name,actorId:a.id,target:b.name,targetId:b.id,behaviorType:'frame_up',action:'一桩构陷'}]});
    eq(b._face,48,'native settlement debits the real victim');
    eq(b._memory.find(m=>m.event.includes('遭'))?.who,a.id,'victim knows the actor ID, not their namesake');
    eq(a._memory.find(m=>m.event==='一桩构陷')?.who,b.id,'actor knows the actual victim ID');
    eq(f._memory.find(m=>m.event.includes(b.name))?.who,a.id,'native friend impression key is the actual actor ID');
    eq(Object.hasOwn(f._impressions,a.id),true,'native impression owned by intended actor');
    eq(Object.hasOwn(f._impressions,a.name),false,'native impression not attached to matching name or ID');
    await apply({npc_interactions:[{actor:a.name,actorId:a.id,target:b.name,targetId:b.id,type:'frame_up',description:'另作对质'}]});
    eq(a._memory.find(m=>m.event.includes('另作对质')&&m.who)?.who,b.id,'native interaction actor memory carries the confirmed target ID');
    eq(b._memory.find(m=>m.event.includes('另作对质')&&m.who)?.who,a.id,'native interaction victim memory carries the confirmed actor ID');
  }
}
async function unboundAliasIdentity() {
  for (const title of [false,true]) {
    const c=identityRuntime(), apply=formal(c);
    const alias=title?'皇帝':'子明', name=title?'今主':'同名';
    const player=c.actor('p', '今主', {isPlayer:true});
    const actual=title?player:c.actor('real',name,{zi:alias}), other=c.actor(alias,name);
    const actor=c.actor('a','主簿'); c.GM.playerCharacterId=player.id; c.buildIndices();
    actor.relations={[alias]:{trust:88,history:[{event:'前任旧交'}]}};
    const interact=(n)=>apply({npc_interactions:[{actor:actor.name,actorId:actor.id,target:other.name,targetId:other.id,type:'frame_up',description:n}]});
    await interact('本日新事');
    eq(actor.relations[alias].peerCharacterId,undefined,'an unmarked courtesy/title slot cannot be claimed by the namesake ID');
    eq(actor.relations[alias].history.length,1,'new relationship never appends to unproven history');
    const slot=Object.keys(actor.relations).find(k=>actor.relations[k].peerCharacterId===other.id);
    eq(!!slot && slot!==alias,true,'a distinct stable slot was created');
    c.GM.turn++; c.buildIndices(); await interact('隔日新事');
    eq(actor.relations[slot].history.length,2,'second interaction stays in same new slot');
    const old=actor.relations[title?player.name:alias];
    eq(old?.trust,88,'old relationship survives next turn');
    eq(old?.history[0].event,'前任旧交','old history is preserved');
    eq(actual.relations,undefined,'the true namesake is not updated by the new interaction');
  }
}
async function nativeTitleIdentity() {
  const c=identityRuntime(), apply=formal(c); c.load('tm-start-contracts.js');
  const p=c.actor('seat','今主',{isPlayer:true}), actor=c.actor('皇帝','主事'), friend=c.actor('f','挚友');
  const b=c.actor('v','案中人',{_face:60,_impressions:{f:{favor:21}}});
  c.GM.playerCharacterId=p.id; c.GM.startContext={characterId:p.id}; c.buildIndices();
  await apply({npc_actions:[{name:actor.name,actorId:actor.id,target:b.name,targetId:b.id,action:'立案',behaviorType:'frame_up'}]});
  const read=() => {
    const find=id=>c.GM.chars.find(ch=>ch.id===id), selected=find(b.id), witness=find(friend.id);
    eq(selected._memory.find(m=>m.event.includes('遭'))?.who,actor.id,'victim memory keeps original native counterparty');
    eq(witness._memory.find(m=>m.event.includes(b.name))?.who,actor.id,'friend remembers native actor id');
    eq(Object.hasOwn(witness._impressions,actor.id),true,'friend impression stays on original person');
    eq(Object.hasOwn(selected._impressions,actor.id),true,'victim impression stays on original person');
    eq(Object.hasOwn(selected._relationHistory||{},actor.id),true,'victim relationship history stays under actual actor id');
    eq(c.GM._memoryArchiveFull.some(m=>m.char===actor.id&&m.who===b.id),true,'archived actor id unmodified');
    eq(c.GM._memoryArchiveFull.some(m=>m.char===b.id&&m.who===actor.id),true,'archived related person id unmodified');
    eq(Object.hasOwn(selected._impressions,p.name),false,'no player-name impression manufactured');
  };
  read(); c.GM.turn++; c.buildIndices(); read();
  // Both full/archive memory arrays carry native identities. An *unclaimed* legacy title can still be migrated.
  const mark={who:actor.id,char:actor.id,participants:[actor.id,'陛下'],witnesses:[actor.id,'陛下']};
  b._memArchive=[{...mark}]; b._scars=[{...mark}]; b._impressions['陛下']={favor:6}; b._relationHistory['陛下']=[{turn:1,marker:true}];
  c.GM._memoryArchiveFull.push({...mark}); c.GM.turn++; c.buildIndices();
  for (const row of [b._memArchive[0],b._scars[0],c.GM._memoryArchiveFull.at(-1)]) {
    eq(row.who,actor.id,'title ID in compressed memory stays put');eq(row.char,actor.id,'title ID as owner stays put');
    eq(JSON.stringify(row.participants),JSON.stringify([actor.id,p.id]),'participants preserve ID and convert actual title to correct native player ID');
    eq(JSON.stringify(row.witnesses),JSON.stringify([actor.id,p.id]),'witnesses preserve both distinctions');
  }
  eq(b._impressions[p.id]?.favor,6,'unclaimed legacy title migrates to the native player identity'); eq(b._relationHistory[p.id]?.[0].marker,true,'legacy history migrates correctly');
  c.setTimeout=()=>0;c.clearTimeout=()=>{};c.localStorage={getItem:()=>null,setItem(){},removeItem(){}};c.generateMemorials=()=>{};
  ['tm-save-stable-id-migration.js','tm-save-world-validation.js','tm-save-lifecycle.js'].forEach(c.load);
  const snapshot=c._buildSaveState({format:'idb',prepare:false,detach:true}); c.GM=JSON.parse(JSON.stringify(snapshot.GM));c._restoreSavedFields({});c.GM.turn++;c.buildIndices();read();
}
async function nameVersusPlayerTitle() {
  const c=identityRuntime(),apply=formal(c),p=c.actor('p','今主',{isPlayer:true,officialTitle:'司马'}),a=c.actor('a','甲');
  const n=c.actor('n','司马',{_face:60}),f=c.actor('f','同席友人'),b=c.actor('b','案中人',{_face:60,_impressions:{司马:{favor:21},同席友人:{favor:21}}});
  c.GM.playerCharacterId=p.id; c.buildIndices();
  await apply({npc_interactions:[{actor:a.name,actorId:a.id,target:b.name,targetId:b.id,type:'frame_up',involvedOthers:[n.name,f.name]}]});
  eq(c.AffinityMap.get(a.name,n.name),0,'ambiguous witness receives no name-only tie');
  eq(c.AffinityMap.get(a.name,f.name),2,'ordinary witness keeps the normal tie');
  await apply({npc_actions:[{name:a.name,actorId:a.id,target:b.name,targetId:b.id,behaviorType:'frame_up',action:'另案'}]});
  eq(c.AffinityMap.get(a.name,n.name),0,'ambiguous bystander receives no anonymous ripple affinity');
  eq((n._memory||[]).some(m=>m.event.includes(b.name)),true,'identified NPC keeps the bystander memory');
  eq(c.AffinityMap.get(a.name,f.name),-1,'ordinary friend receives the normal -3 ripple');
  await apply({npc_actions:[{name:a.name,actorId:a.id,target:n.name,targetId:n.id,behaviorType:'frame_up',action:'实人受罚'}]});
  eq(n._face,48,'direct damage still applies to the named NPC'); eq(c.AffinityMap.get(a.name,n.name),0,'ambiguous direct pair is not written');
  c.GM.affinityMap['司马|甲']=11; c.GM.affinityMap['甲|陛下']=4; c.GM.turn++;c.buildIndices();
  eq(c.AffinityMap.get(a.name,n.name),11,'old ambiguous edge is preserved, never silently reassigned');
  eq(c.AffinityMap.get(a.name,p.name),4,'only the genuine unclaimed historical title migrates');
}
(async()=>{await unboundAliasIdentity();await nativeTitleIdentity();await nameVersusPlayerTitle();await nativeMemoryEndpoints();await crossNamespaceSettlement();await strictHarmLabels();await opaqueRelationKeys();await rippleEndpoints();await namesakeSettlement();await legacyNpcSettlement();saveRoundtrip(await social());saveRoundtrip(await office());console.log('[smoke-npc-action-entrypoints] PASS '+checks+' assertions');})().catch(e=>{console.error(e.stack);process.exitCode=1;});
