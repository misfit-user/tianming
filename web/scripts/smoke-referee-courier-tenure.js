'use strict';
const assert=require('node:assert/strict');
const {prepared}=require('./smoke-referee-native-dispatch');
const {installNative}=require('./smoke-referee-native-courier-delivery');
const {scripted}=require('./verify-referee-turn-official');
const {restoreFixture}=require('./smoke-referee-portable-memos');

async function exercise(kind){
  const w=await prepared(),{c,game:g,B,db,R}=w;
  installNative(w,30);
  const fac=g.facs[0],npc=g.chars.find(ch=>ch.id==='l');
  const desk={id:'receiving-office',name:'乡学核对官',headCount:1,actualHolders:[],powers:{}};
  fac.officeTree[0].positions.push(desk);
  g.officeTree=fac.officeTree; // exercise the actual world tree consumed by fullLoadGame
  npc.officialTitle=desk.name;
  const rebuild=()=>c._offSyncHoldersFromChars({importSeats:true,dedupChars:!g.startContext,force:true});
  function appoint(){
    const a=c._offAppointCharacter(desk,npc.id);
    assert.equal(a.ok,true);assert.equal(a.holder.appointedTurn,g.turn);
    assert(!a.holder.appointmentId);
    return a.holder;
  }
  let first,successor;
  if(kind==='unproved-old'){
    desk.appointmentId='legacy-position-ref-not-a-holder-id';
    desk.actualHolders.push({characterId:npc.id,name:npc.name,generated:true,appointedTurn:1});
  }else if(kind==='holder-id'){
    desk.actualHolders.push({characterId:npc.id,name:npc.name,generated:true,appointedTurn:1,appointmentId:'original-holder-tenure'});
  }else if(kind!=='same-turn')first=appoint();
  const P=c.TM.PoliticalActions;
  const bind=(id=npc.id)=>P.bind(fac,id,{actingPositionId:desk.id,sourceId:'original-appointment-episode'});
  const context=(id=npc.id)=>{
    const bound=bind(id);
    assert(bound,'real actor must still have a valid political binding');
    return JSON.parse(P.prompt(fac,bound).user.split('\n')[0]);
  };
  const advance=()=>{
    const pair=scripted(c,{});
    w.hook(pair.judge);
    const offer=B.request();assert(offer.ticket);
    return B.run(offer.ticket);
  };
  assert.equal((await advance()).state,'committed',w.errors.join('\n'));
  if(kind==='same-turn'){
    first=appoint();assert.equal(first.appointedTurn,2);
    const settle=c._settleLettersAndTravel;
    c._settleLettersAndTravel=()=>{
      settle();
      if(successor||g.letters[0].status!=='delivered')return;
      assert.equal(g.turn,2);
      assert.equal(c._offDismissCharacter(desk,npc.id).ok,true);
      successor=appoint();
      assert.equal(first.appointedTurn,successor.appointedTurn);
      assert.notEqual(first._appointmentEpisode,successor._appointmentEpisode);
    };
  }
  assert.equal((await advance()).state,'committed',w.errors.join('\n'));
  assert.equal(g.turn,3);
  const source=g.letters[0],stamp=source._refereeArrived;
  assert.equal(source.status,'delivered');
  if(kind==='unproved-old'){
    assert(!stamp.recipientOffice);assert.equal(context().receivedCourtPapers,undefined);
    assert.equal(context().courierReplyCues,undefined);
  }else if(kind==='holder-id'){
    assert.equal(stamp.recipientOffice.tenure.appointment,'original-holder-tenure');
    assert.equal(rebuild().ok,true);
    assert.equal(desk.actualHolders[0].appointmentId,'original-holder-tenure');
    assert.equal(context().receivedCourtPapers[0].day,stamp.day);
    assert.equal(context().courierReplyCues.length,1);
  }else {
    assert.equal(stamp.recipientOffice.tenure.episode,first._appointmentEpisode);
    assert.equal(stamp.recipientOffice.tenure.start,first.appointedTurn);
    if(kind==='same-turn'){
      assert(successor);assert.equal(context().receivedCourtPapers,undefined);
      assert.equal(context().courierReplyCues,undefined);
      assert.equal(rebuild().ok,true);
      assert.equal(desk.actualHolders[0]._appointmentEpisode,successor._appointmentEpisode);
      assert.equal(context().receivedCourtPapers,undefined);
    }else{
      assert.equal(context().receivedCourtPapers[0].day,stamp.day);
      assert.equal(context().courierReplyCues.length,1);
      assert.equal(c._offAppointCharacter(desk,npc.id).alreadyAppointed,true);
      assert.equal(context().receivedCourtPapers.length,1,'idempotent appoint does not start a new tenure');
      const current=c.TM.OfficeHolderState.activeAssignments(g,npc,{organizationId:fac.id})[0].holder;
      delete current._appointmentEpisode;
      assert.equal(context().receivedCourtPapers,undefined);
      assert.equal(context().courierReplyCues,undefined);
      current._appointmentEpisode=stamp.recipientOffice.tenure.episode;
      if(kind==='synchronization'){
        assert.equal(rebuild().ok,true);
        const incumbent=desk.actualHolders.find(h=>h.characterId==='l');
        assert(incumbent&&incumbent!==first,'the real load-time sync rebuilds the occupant row');
        assert.equal(incumbent.appointedTurn,first.appointedTurn);
        assert.equal(incumbent._appointmentEpisode,stamp.recipientOffice.tenure.episode,'rebuild must preserve the same uninterrupted appointment');
        assert.equal(context().receivedCourtPapers[0].day,stamp.day);
        assert.equal(context().courierReplyCues.length,1);
      }
    }
  }
  for(const key of ['slot_0','autosave']){
    const saved=(await db.api.load(key)).gameState.GM;
    assert.equal(saved.letters[0].status,'delivered');
    assert.deepEqual(JSON.parse(JSON.stringify(saved.letters[0]._refereeArrived)),JSON.parse(JSON.stringify(stamp)));
    if(first){
      assert.equal(saved._officeAppointmentSequence,successor?successor._appointmentEpisode:stamp.recipientOffice.tenure.episode);
      const entry=saved.officeTree[0].positions.find(p=>p.id===desk.id).actualHolders[0];
      assert.equal(entry._appointmentEpisode,saved._officeAppointmentSequence);
    }
  }
  if(kind==='different-turn'){
    assert.equal(c._offDismissCharacter(desk,npc.id).ok,true);
    const next=appoint();
    assert.equal(next.appointedTurn,3);
    assert.notEqual(next._appointmentEpisode,stamp.recipientOffice.tenure.episode);
    assert.equal(rebuild().ok,true);
    assert.equal(desk.actualHolders[0]._appointmentEpisode,next._appointmentEpisode);
    assert.equal(context().receivedCourtPapers,undefined,'a later appointment cannot see the previous term receipt');
    assert.equal(context().courierReplyCues,undefined);
  }
  if(['insertion','changed-holder','duplicate','name-only','expired-holder'].includes(kind)){
    const current=desk.actualHolders.find(h=>h.characterId===npc.id);
    if(kind==='insertion')assert.equal(c._offDismissCharacter(desk,npc.id).ok,true);
    if(kind==='changed-holder'){
      assert.equal(c._offDismissCharacter(desk,npc.id).ok,true);
      npc.officialTitle='';
      const other=g.chars.find(ch=>ch.id==='a');
      other.officialTitle=desk.name;
    }
    if(kind==='duplicate')desk.actualHolders.push({...current});
    if(kind==='name-only'){delete current.characterId;current.appointmentId='unproven-legacy-identity';}
    if(kind==='expired-holder'){current.expiresTurn=g.turn;assert.equal(bind(),null);}
    const sequence=g._officeAppointmentSequence;
    assert.equal(rebuild().ok,true);
    assert.equal(g._officeAppointmentSequence,sequence,'reconciliation never issues a new appointment');
    const after=desk.actualHolders.find(h=>h.characterId===(kind==='changed-holder'?'a':npc.id));
    assert(after);
    if(kind==='expired-holder'){
      assert.equal(after.expiresTurn,g.turn);
      assert.equal(bind(),null);
    }else{
      assert(!Object.hasOwn(after,'_appointmentEpisode'));
      assert(!Object.hasOwn(after,'appointmentId'));
      assert.equal(context(after.characterId).receivedCourtPapers,undefined);
      assert.equal(context(after.characterId).courierReplyCues,undefined);
    }
  }
  if(['live-duplicate','live-identical','live-other-duplicate'].includes(kind)){
    const current=desk.actualHolders.find(h=>h.characterId===npc.id);
    const other=kind==='live-other-duplicate';
    const conflict=kind==='live-duplicate';
    const inserted=other?{...current,characterId:'a',name:g.chars.find(x=>x.id==='a').name}:
      {...current,_appointmentEpisode:current._appointmentEpisode+(conflict?1:0)};
    desk.actualHolders.push(inserted);
    if(other)desk.actualHolders.push({...inserted});
    if(conflict)g._officeAppointmentSequence=inserted._appointmentEpisode;
    const raw=JSON.stringify(desk.actualHolders);
    const baseline=c.TM.OfficeHolderState.activeAssignments(g,npc,{organizationId:fac.id});
    assert.equal(baseline.length,1,'ordinary active assignment still uses its established read fallback');
    if(other)assert.equal(context().receivedCourtPapers[0].day,stamp.day);
    else{
      assert.equal(context().receivedCourtPapers,undefined,'raw ambiguity cannot authorize the actor prompt');
      assert.equal(context().courierReplyCues,undefined);
    }
    assert.equal(JSON.stringify(desk.actualHolders),raw,'reading does not edit the ambiguous original rows');
  }
  const disputedLoad=['duplicate-placeholder-load','duplicate-load','identical-placeholder-load'].includes(kind);
  if(kind==='actual-load'||kind==='holder-id'||kind==='name-only-load'||kind==='placeholder-only-load'||disputedLoad){
    const tenure=stamp.recipientOffice.tenure;
    const idx=kind==='actual-load'||kind==='holder-id'?0:2;
    if(idx){
      const stored=(await db.api.load('slot_0')).gameState;
      const seat=stored.GM.officeTree[0].positions.find(p=>p.id===desk.id),previous=seat.actualHolders[0];
      if(kind==='name-only-load'){
        delete previous.characterId;
        previous.appointmentId='not-a-proved-holder-ref';
      }else{
        previous.appointmentId='prior-holder-appointment';
        if(disputedLoad){
          const next=kind==='identical-placeholder-load'?previous._appointmentEpisode:previous._appointmentEpisode+1;
          seat.actualHolders.push({...previous,_appointmentEpisode:next,
            appointmentId:kind==='identical-placeholder-load'?previous.appointmentId:'other-holder-appointment'});
          stored.GM._officeAppointmentSequence=next;
        }
        if(kind!=='duplicate-load'){
          seat.establishedCount=seat.headCount=2;seat.actualCount=2;seat.vacancyCount=0;
          seat.actualHolders.push({name:'',generated:false,placeholderId:'old-anonymous-seat'});
        }
      }
      assert.equal(await db.api.save('slot_2',stored,{turn:g.turn,type:'manual'}),true);
    }
    B.retire();restoreFixture(c);
    // Restore the real relevant defaulting stage in the lightweight world;
    // unrelated scenario schemas are still not loaded by this fixture.
    c._ensureGMDefaults=target=>c._tmMigrateCoreStableIds(target||c.GM);
    assert.equal(await c.SaveManager.loadFromSlot(idx),true,w.errors.join('\n'));
    assert.notEqual(c.GM,g,'real SaveManager applies the new original world');
    const off=c.GM.officeTree[0].positions.find(p=>p.id===desk.id);
    const holder=off?.actualHolders.find(h=>h.characterId==='l');
    assert.equal(holder?.appointedTurn,1);
    if(kind==='holder-id')assert.equal(holder?.appointmentId,tenure.appointment);
    else if(kind==='name-only-load'){
      assert(holder,'real legacy identity migration can resolve the present holder from the name');
      assert(!Object.hasOwn(holder,'_appointmentEpisode'),'legacy name remapping must not preserve an episode');
      assert(!Object.hasOwn(holder,'appointmentId'));
    }else if(disputedLoad){
      assert(holder,'ordinary office still has its named holder after reconciliation');
      assert.equal(off.actualHolders.filter(h=>h.characterId==='l').length,1);
      assert(!Object.hasOwn(holder,'_appointmentEpisode'),'actual load cannot bless one of two ambiguous raw records');
      assert(!Object.hasOwn(holder,'appointmentId'));
      assert(c.TM.PoliticalActions.bind(c.GM.facs[0],'l',{actingPositionId:desk.id,sourceId:'ordinary-office-still-active'}));
    }else{
      assert.equal(holder?._appointmentEpisode,tenure.episode,'actual exact-slot load must preserve the holder episode');
      if(kind==='placeholder-only-load')assert.equal(holder?.appointmentId,'prior-holder-appointment');
    }
    assert.equal(JSON.stringify(c.GM.letters[0]._refereeArrived.recipientOffice.tenure),JSON.stringify(tenure));
    if(disputedLoad){
      const unmodified=(await db.api.load('slot_0')).gameState.GM;
      const original=unmodified.officeTree[0].positions.find(p=>p.id===desk.id).actualHolders[0];
      assert.equal(original._appointmentEpisode,tenure.episode);
      assert.equal(unmodified.letters[0].status,'delivered');
    }
  }
  assert.equal(w.online(),0);
}
(async()=>{
  for(const kind of process.argv.slice(2).length?process.argv.slice(2):['actual-load','synchronization','holder-id','different-turn','same-turn','unproved-old',
    'insertion','changed-holder','duplicate','name-only','name-only-load','expired-holder','live-duplicate','live-identical','live-other-duplicate',
    'duplicate-placeholder-load','duplicate-load','identical-placeholder-load','placeholder-only-load'])await exercise(kind);
  console.log('PASS real exact-slot load and incumbent sync preserve proved continuous tenure without inheriting proof on reappointment, replacement or ambiguous insertion');
})().catch(e=>{console.error(e);process.exitCode=1;});
