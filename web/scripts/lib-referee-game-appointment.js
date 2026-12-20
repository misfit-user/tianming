'use strict';
const assert=require('node:assert/strict');
const {pick,text}=require('./smoke-referee-native-edict-archive');
const inputs={officialId:'day-relay-clerk',actingPositionId:'day-relay-seat',departmentId:'day-local-office',
  positionId:'day-recorder-vacancy',nomineeId:'day-local-nominee',days:5};
const authId='configured-referee-game-appointment';
const roster=[
  {id:inputs.officialId,name:'本地书吏',alive:true,factionId:'fa',faction:'甲方'},
  {id:inputs.nomineeId,name:'本地录事',alive:true,factionId:'fa',faction:'甲方'},
  {id:'day-similar-nominee',name:'本地录事',alive:true,factionId:'fa',faction:'甲方'},
];
function vacancy(id,name){return {id,name,establishedCount:1,headCount:1,actualCount:0,vacancyCount:1,actualHolders:[]};}
function offices(){
  const side='fa',seat=vacancy(inputs.actingPositionId,'书吏'),target=vacancy(inputs.positionId,'郡录事');
  const other=vacancy('day-substitute-vacancy','代录事');
  seat.powers={appointment:false};
  return [{id:'day-relay-office',name:'文史署',factionId:side,positions:[seat]},
    {id:inputs.departmentId,name:'记室',factionId:side,positions:[target,other]}];
}
function setup(c){
  const side='fa',where=positionId=>c.TM.OfficeHolderState.position(c.GM,{organizationId:side,positionId});
  const ref=()=>where(inputs.positionId),seat=where(inputs.actingPositionId).pos;
  const incumbent=c.GM.chars.find(ch=>ch.id===inputs.officialId);
  assert(c._offAppointCharacter(seat,incumbent).ok);
  c._offAddCharOfficeTitle(incumbent,seat.name,{concurrent:true,keepConcurrent:true});
  assert(Number.isSafeInteger(seat.actualHolders[0]._appointmentEpisode));
  const vacant=()=>c.TM.OfficeHolderState.read(c.GM,ref().pos).vacancyCount>0;
  const perform=(auth,id='day-authority-original',extra={})=>c.TM.FactionActionEngine.applyDecision(c.GM.facs.find(f=>f.id===side),
    {actions:[{type:'office_change',kind:'appoint',targetId:inputs.nomineeId,positionId:inputs.positionId,
      ...(auth?{authorityRef:auth}:{}),...extra}]},
    {actorId:inputs.officialId,actingPositionId:inputs.actingPositionId,sourceId:id});
  return {vacant,perform};
}
async function verify({c,mode,makeDesk,reader,clock,initial,setJudge,requests}){
  const {vacant,perform}=setup(c),decline=mode.endsWith('-default'),officeChanged=mode.endsWith('-original-changed');
  const discretion=mode.includes('-override'),overrideOK=mode==='game-appointment-override',
    direct=mode.endsWith('-direct'),hardCap=mode.endsWith('-hard-cap'),different=mode.endsWith('-different');
  const long={...inputs,days:15};
  const forced={...long,judgement:'force',...(hardCap?{days:31}:different?{nomineeId:'day-similar-nominee'}:{})};
  assert(vacant());
  const denied=perform(null,'day-before-authority');
  assert.equal(denied.actions,0);assert.equal(denied.results[0].reason,'appointment_authority_required');
  const desk=makeDesk(),sheet=desk.open(),option=pick(sheet.opts.content,n=>n?.props?.id===authId);
  assert(option,'ordinary NewUI offers its own explicit consent for one appointment authority '+JSON.stringify({
    possible:c.TM.Referee.GameAuthority.possible(c.GM,'fa'),ruler:c.TM.Referee.Pending.playerSeat(c.GM)?.ruler,
    notice:text(sheet.opts.content),tree:c.TM.OfficeHolderState.positions(c.GM,{organizationId:'fa'}).map(x=>({id:x.pos.id,node:x.node.id,
      state:c.TM.OfficeHolderState.read(c.GM,x.pos).vacancyCount,powers:x.pos.powers,holders:x.pos.actualHolders,
      pub:c.TM.Referee.PublicHistory.sourceIsUnrestricted(x.pos),nodePub:c.TM.Referee.PublicHistory.sourceIsUnrestricted(x.node),
      posType:x.pos.type,posKind:x.pos.kind,publicTreasury:x.pos.publicTreasury,treasuryBinding:x.pos.treasuryBinding,
      enabled:x.pos.enabled,status:x.pos.status,byRule:x.pos.vacantByRule,expires:x.pos.expiresTurn})),
    active:c.TM.OfficeHolderState.activeAssignments(c.GM,c.GM.chars[1],{organizationId:'fa'}).map(x=>[x.pos.id,x.principalCharacterId,x.delegated]),
    clock:{on:c.GM.clock.enabled,start:c.GM.startContext?.schemaVersion,seq:c.GM._officeAppointmentSequence},
    actors:c.GM.chars.map(x=>({id:x.id,name:x.name,factionId:x.factionId,organizationId:x.organizationId,title:x.officialTitle})),
  }));
  assert.equal(option.props.checked,false);
  if(!decline)option.props.onchange({target:{checked:true}});
  const moves=decline?[]:discretion?[['inspectGameAppointments',{}],
    ...(!direct?[['grantGameAppointment',long],...(overrideOK?[['grantGameAppointment',long]]:[])]:[]),
    ['grantGameAppointment',forced]]:[['inspectGameAppointments',{}],['grantGameAppointment',inputs],
    ['grantGameAppointment',inputs]];
  for(let i=0;i<5;i++)moves.push(['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}]);
  let tick=0,warnings=0,discretionUsed=false;
  setJudge((packet,opts)=>{
    assert.equal(opts.id,'referee-turn');
    assert.deepEqual(packet.tools.map(x=>x.name),['closeMatter',...(!decline?['inspectGameAppointments','grantGameAppointment']:[])]);
    if(!decline&&tick===1){
      const r=packet.messages.at(-1)?.results?.[0];
      assert.match(r.content,/已核.*公开原册/);
      assert.match(packet.messages[0].text,/day-relay-clerk[\s\S]*day-recorder-vacancy/);
      if(officeChanged)c.GM.officeTree[1].positions[0].public=false;
    }
    if(discretion&&tick>=2){
      const r=packet.messages.at(-1)?.results?.[0];
      if(r?.name==='grantGameAppointment'){
        const notice=r.content.includes('惯例提醒');
        if(notice)warnings++;
        if(overrideOK&&tick===4){
          assert.match(r.content,/已落.*裁判明断继续.*未任/s);discretionUsed=true;
        }else assert.match(r.content,/未落/);
        if(!direct&&tick===2)assert(notice,'one real warning, without work yet');
        if(direct||tick>2)assert(!notice,'do not print a second recommendation');
        assert(vacant());
      }
    }
    if(!discretion&&!decline&&tick===2){
      const r=packet.messages.at(-1)?.results?.[0];assert.equal(r?.name,'grantGameAppointment');
      assert.match(r.content,officeChanged?/未落/:/已落.*仅授.*未任/s);
      assert(!packet.messages[0].text.includes('day-recorder-vacancy'),'named source is not retained on a later wire');
      assert(vacant(),'the grant does not perform the real appointment');
    }
    if(!discretion&&!decline&&tick===3)assert.match(packet.messages.at(-1)?.results?.[0]?.content,/未落/);
    const m=moves.shift(),content=m?'':'按原五面收束。';
    return {ok:true,text:content,assistant:{role:'assistant',text:content,toolCalls:m?[{id:'local-authority-'+(++tick),name:m[0],input:m[1]}]:[]}};
  });
  if(mode.endsWith('-canonical')){
    const store=c.TM_SaveDB,save=store.saveManyAtomic;
    store.saveManyAtomic=function(...args){
      const [slot]=args[0];
      assert.equal(slot.gameState.GM._refereeGameAppointments[0].expiresDay,6);
      slot.gameState.GM._refereeGameAppointments[0].expiresDay++;
      return save.apply(this,args);
    };
  }
  await desk.confirm(sheet);
  const pair=await reader();
  if(mode.endsWith('-canonical')){
    assert.deepEqual(pair.slice(0,2),initial.slice(0,2));
    assert(!c.GM._refereeGameAppointments?.length);assert(vacant());assert.equal(requests(),0);
    return console.log('PASS changed detached game authority fails original pair commit without appointing anyone');
  }
  assert.deepEqual(clock(pair[0]),[1,1,1,1]);assert.deepEqual(pair[0].gameState,pair[1].gameState);
  assert.equal(requests(),0);
  if(discretion){
    assert.equal(warnings,direct?0:1);
    assert.equal(discretionUsed,overrideOK);
  }
  if(decline||officeChanged||discretion&&!overrideOK){
    assert.equal((pair[0].gameState.GM._refereeGameAppointments||[]).length,0);
    assert(vacant());
    return console.log('PASS ordinary referee clock leaves normal offices alone without an eligible explicitly confirmed permit');
  }
  const p=pair[0].gameState.GM._refereeGameAppointments[0],ref=p.id;
  assert.equal(p.receipt,overrideOK?'r4':'r2');assert.equal(p.nominee,inputs.nomineeId);
  if(overrideOK){
    assert(desk.notices.some(([name,row])=>name==='kernel:toast'&&row.text.includes('收到一次惯例提醒后明示继续')));
    assert.equal(p.expiresDay,16);
    assert.deepEqual(JSON.parse(JSON.stringify(p.judgement)),{mode:'judge-override',rule:'appointment-usual-seven-days',reminder:'r2'});
  }else assert(!p.judgement);
  assert.equal(pair[0].gameState.GM._aiMemory.at(-1)._refereeDayCloseout.receipt,p.receipt);
  assert(await c.SaveManager.loadFromSlot(0));assert(vacant());
  const G=c.GM,f=G.facs.find(x=>x.id==='fa'),politics=c.TM.PoliticalActions;
  const context=politics.bind(f,inputs.officialId,{actingPositionId:inputs.actingPositionId,sourceId:'see-permit'});
  const prompt=politics.view(f,context);
  assert.match(politics.prompt(f,context).user,/authorityRef/);
  assert.equal(prompt?.refereeAppointments?.[0]?.authorityRef,ref,JSON.stringify({
    context:!!context,record:G._refereeGameAppointments[0],lineage:G._timelineId,
    owns:c.StateSnapshot.ownsNativeOriginal(G,'referee-game-office',p,p.turn),
    offices:politics.view(f,context)?.refereeAppointments??null,
    available:c.TM.Referee.GameAuthority.possible(G,f.id)}));
  assert.equal(politics.authority(G.chars.find(ch=>ch.id===inputs.officialId),
    {organizationId:'fa',actingPositionId:inputs.actingPositionId,authorityRef:ref},'treasurySpend'),null);
  assert.equal(perform(ref,'different-nominee',{targetId:'day-similar-nominee'}).actions,0);
  assert.equal(perform(ref,'different-vacancy',{positionId:'day-substitute-vacancy'}).actions,0);
  assert.equal(perform(ref,'different-operation',{kind:'promote'}).actions,0);
  assert(vacant());
  const port=c.TM.Referee.PublicHistory.portableWorld(G);
  assert(!port._refereeGameAppointments);
  assert.equal(perform(null,'missing-readable-permit').actions,0);
  if(mode.endsWith('-expired')||mode.endsWith('-new-tenure')){
    if(mode.endsWith('-expired')){
      while(c.TM.SimTime.now(c.GM)<=p.expiresDay)assert((await c.TM.Clock.stepDay(c.GM,{silent:true,hasKey:false})).ok);
    }else{
      const actor=G.chars.find(ch=>ch.id===inputs.officialId),seat=c.TM.OfficeHolderState.position(G,{organizationId:'fa',positionId:inputs.actingPositionId}).pos;
      assert(c._offDismissCharacter(seat,actor.id).ok);
      assert(c._offAppointCharacter(seat,actor).ok);
      assert.notEqual(seat.actualHolders[0]._appointmentEpisode,p.tenure.episode);
    }
    assert.equal(perform(ref,'another-tenure').actions,0);assert(vacant());
    assert(!politics.view(f,context)?.refereeAppointments);
    assert(!G._refereeGameAppointments[0].used);
    assert.equal(requests(),0);
    return console.log('PASS old game authority cannot travel across expiry or a real incumbent episode change');
  }
  const done=perform(ref);
  assert.equal(done.actions,1,JSON.stringify(done));assert.equal(done.results[0].authorityRef,ref);assert(!vacant());
  if(overrideOK)assert.equal(done.results[0].authorityBasis.scope.judgement,'judge-override');
  assert.equal(perform(ref).mergedActions,1,'same act repeats receipt, not real work');
  assert.equal(G._refereeGameAppointments[0].used.actionId,done.results[0].actionId);
  assert.equal(requests(),0);
  return console.log('PASS scoped game appointment power survives original readback and only the named real office decision uses it once');
}
module.exports={roster,offices,verify};
