'use strict';
const assert=require('node:assert/strict');
const {prepared}=require('./smoke-referee-native-dispatch');
const {installNative}=require('./smoke-referee-native-courier-delivery');
const {scripted}=require('./verify-referee-turn-official');

async function exercise(kind){
  const w=await prepared(),{c,game:g,B,db,R}=w;
  installNative(w,30);
  const fac=g.facs[0],npc=g.chars.find(ch=>ch.id==='l');
  const desk={id:'receiving-office',name:'乡学核对官',headCount:1,actualHolders:[],powers:{}};
  fac.officeTree[0].positions.push(desk);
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
  }else if(kind!=='same-turn')first=appoint();
  const P=c.TM.PoliticalActions;
  const context=(id=desk.id)=>{
    const bound=P.bind(fac,npc.id,{actingPositionId:id,sourceId:'original-appointment-episode'});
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
  }else {
    assert.equal(stamp.recipientOffice.tenure.episode,first._appointmentEpisode);
    assert.equal(stamp.recipientOffice.tenure.start,first.appointedTurn);
    if(kind==='same-turn'){
      assert(successor);assert.equal(context().receivedCourtPapers,undefined);
      assert.equal(context().courierReplyCues,undefined);
    }else{
      assert.equal(context().receivedCourtPapers[0].day,stamp.day);
      assert.equal(context().courierReplyCues.length,1);
      assert.equal(c._offAppointCharacter(desk,npc.id).alreadyAppointed,true);
      assert.equal(context().receivedCourtPapers.length,1,'idempotent appoint does not start a new tenure');
      const current=c.TM.OfficeHolderState.activeAssignments(g,npc,{organizationId:fac.id})[0].holder;
      delete current._appointmentEpisode;
      assert.equal(context().receivedCourtPapers,undefined);
      assert.equal(context().courierReplyCues,undefined);
      current._appointmentEpisode=first._appointmentEpisode||stamp.recipientOffice.tenure.episode;
    }
  }
  for(const key of ['slot_0','autosave']){
    const saved=(await db.api.load(key)).gameState.GM;
    assert.equal(saved.letters[0].status,'delivered');
    assert.deepEqual(JSON.parse(JSON.stringify(saved.letters[0]._refereeArrived)),JSON.parse(JSON.stringify(stamp)));
    if(first){
      assert.equal(saved._officeAppointmentSequence,successor?successor._appointmentEpisode:stamp.recipientOffice.tenure.episode);
      const entry=saved.facs[0].officeTree[0].positions.find(p=>p.id===desk.id).actualHolders[0];
      assert.equal(entry._appointmentEpisode,saved._officeAppointmentSequence);
    }
  }
  if(kind==='different-turn'){
    assert.equal(c._offDismissCharacter(desk,npc.id).ok,true);
    const next=appoint();
    assert.equal(next.appointedTurn,3);
    assert.notEqual(next._appointmentEpisode,stamp.recipientOffice.tenure.episode);
    assert.equal(context().receivedCourtPapers,undefined,'a later appointment cannot see the previous term receipt');
    assert.equal(context().courierReplyCues,undefined);
  }
  assert.equal(w.online(),0);
}
(async()=>{
  for(const kind of ['different-turn','same-turn','unproved-old'])await exercise(kind);
  console.log('PASS native appointment episodes preserve original tenure, deny same- and later-turn reappointment, and never backfill old holders');
})().catch(e=>{console.error(e);process.exitCode=1;});
