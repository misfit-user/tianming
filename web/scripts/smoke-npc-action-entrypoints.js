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
(async()=>{await namesakeSettlement();await legacyNpcSettlement();saveRoundtrip(await social());saveRoundtrip(await office());console.log('[smoke-npc-action-entrypoints] PASS '+checks+' assertions');})().catch(e=>{console.error(e.stack);process.exitCode=1;});
