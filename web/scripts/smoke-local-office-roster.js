'use strict';
// The fast index must give the same holders as a qualified per-person query.
const {politicalFixture}=require('./lib-political-action-fixture');
const assert=require('node:assert/strict');
const c=politicalFixture(),H=c.TM.OfficeHolderState,B=c.TM.PoliticalActions;
const seat=c.fa.officeTree[0].positions[0],proxy=c.liaison;
function compare(g){
  const org={organizationId:'fa'},before=JSON.stringify(g),index=H.activeRoster(g,org);
  const key=a=>[a.key,a.principalCharacterId,a.appointmentId,a.positionId,a.delegated];
  for(const ch of g.chars)assert.equal(JSON.stringify((index.get(ch)||[]).map(key)),JSON.stringify(H.activeAssignments(g,ch,org).map(key)));
  assert.equal(JSON.stringify(g),before);
}
compare(c.GM);
seat.officeLeave={approved:true,characterId:'a',delegateId:proxy.id,startTurn:c.GM.turn,endTurn:c.GM.turn+2};
compare(c.GM);
assert.equal(B.principals(c.fa,'appointment')[0].actor,proxy);
const before=c.GM; c.GM=JSON.parse(JSON.stringify(before));compare(c.GM);
assert(!H.activeRoster(c.GM,{organizationId:'fa'}).has(proxy));
c.GM.turn+=2;compare(c.GM);
assert.equal(B.principals(c.fa,'appointment')[0].actor.id,'a');
c.GM.chars[0].dead=true;compare(c.GM);
assert.equal(B.principals(c.fa,'appointment').length,0);
const g=c.GM,p=g.facs[0].officeTree[0].positions[0];
g.chars[0].dead=false;p.enabled=false;compare(g);p.enabled=true;p.expiresTurn=g.turn;compare(g);
p.expiresTurn=g.turn+1;g.chars.push({...g.chars[0]});compare(g);
assert.equal(H.activeRoster(g,{organizationId:'fa'}).size,0);
console.log('PASS local office index, delegation, expiry, death, ambiguous identity and restored world');
