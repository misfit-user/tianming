'use strict';
// Each mutation leaves the original disposition and amounts unchanged; it
// only breaks a distinct link in the right to treat the proof as public.
const mutations=[
  ['restricted decree',g=>{g.edicts[0].visibility='private';}],
  ['hidden ink',g=>{g.qijuHistory.find(x=>x._edictRef===g.edicts[0].id).hidden=true;}],
  ['restricted execution book',g=>{g._edictTracker[0].audience='ruler';}],
  ['private outcome',g=>{g._edictTracker[0].outcomes[0].private=true;}],
  ['restricted effects row',g=>{g._edictTracker[0].outcomes[0].effects[0].visibility='restricted';}],
  ['hidden receipt stamp',g=>{g._edictTracker[0].outcomes[0]._refereeReceipt.hidden=true;}],
  ['same-id outgoing original',g=>{(g.letters||=[]).push({id:'fixture:unrelated-outgoing-original',_edictId:g.edicts[0].id});}]
];
module.exports={mutations};
