'use strict';
// Real traditional referee entry and committed dual slots. Only game presentation
// and model answers use a small offline fixture.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const snapshot=g=>JSON.stringify([g.publicTreasuryConfig,g.adminHierarchy,g._publicTreasuryTransfers,g.guoku,g.neitang]);
async function verify({sovereign=true,privateRoot=false}={}){
 const w=await enter({sovereign,partial:'fiscal-original-read'}),{game,B,db}=w;
 const root=game.adminHierarchy.fa,[a,b,c]=root.divisions;
 Object.assign(a.publicTreasury.money,{stock:100,available:65,quota:50,used:12,thisTurnIn:0,thisTurnOut:8});
 Object.assign(b.publicTreasury.money,{stock:70,available:70,quota:null,used:null,thisTurnIn:null,thisTurnOut:null});
 Object.assign(c.publicTreasury.money,{stock:991313,available:991313,isPrivate:true});
 if(privateRoot)root._private=true;
 game.neitang={money:881212};
 game.publicTreasuryConfig.accounts.push(
  {id:'private-palace-881212',kind:'physical',factionId:'fa',source:{kind:'neitang'}},
  {id:'foreign-fund-551515',kind:'physical',factionId:'fb',source:{kind:'region',id:'地外'}});
 assert(!w.R.Intake.prepare().tools.some(t=>t.name==='readFiscalBook'),'ordinary compatibility tools remain unchanged');
 const before=snapshot(game);
 let queue,serial=0,step;
 let sawRead=false;
 const model=(conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[],'lookup is not a writing receipt for the historian');
   assert(!JSON.stringify(conv).includes(a.id));
   return answer('{"order":[],"style":"annal"}');
  }
  if(!queue){
   const raw=conv.messages[0].text,ids=Array.from(raw.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const fiscal=ids.find(x=>x.endsWith('facet%3A2')),wrong=ids.find(x=>x.endsWith('facet%3A4'));
   assert(fiscal&&wrong);
   assert(conv.tools.some(t=>t.name==='readFiscalBook')===sovereign,'the live fiscal facet needs its own genuine read, without exposing other seats');
   const close=matter=>['closeMatter',{matter,account:'本期无事，因本面未见可核新账'},/已结/,false];
   const other=ids.filter(matter=>matter!==fiscal);
   if(!sovereign)queue=ids.map(close);
   else queue=[
    ['readFiscalBook',{matter:fiscal,query:'目录'},/先调财计面/,true],
    ['inspectMatter',{matter:fiscal},/财计/,false],
    ['readFiscalBook',{matter:wrong,query:'目录'},/先调财计面/,true],close(other[0]),
    ['readFiscalBook',{matter:fiscal,query:'目录'},privateRoot?/没有可核原库/:/region:乙州.*region:甲州/s,false],
    ['readFiscalBook',{matter:fiscal,query:'region:甲州'},privateRoot?/未明/:/实存 100.*可用 65.*额度 50.*已用 12.*本期收入 0.*本期支出 8/,false],close(other[1]),
    ['readFiscalBook',{matter:fiscal,query:'region:乙州'},privateRoot?/未明/:/实存 70.*额度 未记.*已用 未记.*本期收入 未记/,false],
    ['readFiscalBook',{matter:fiscal,query:'region:丙州'},/未明/,false],close(other[2]),
    ['readFiscalBook',{matter:fiscal,query:'private-palace-881212'},/未明/,false],
    ['readFiscalBook',{matter:fiscal,query:'foreign-fund-551515'},/未明/,false],close(other[3]),
    ['readFiscalBook',{matter:fiscal,query:'目录/0'},/页码/,true],
    close(fiscal)
   ];
  }else if(conv.messages.at(-1).role==='tool'){
   const res=conv.messages.at(-1).results[0];
   assert.equal(res.name,step[0]);assert.match(res.content,step[2]);assert.equal(!!res.isError,step[3],res.content);
   if(res.name==='readFiscalBook'){
    assert.doesNotMatch(res.content,/991313|881212|551515|region:丙州/);
    if(res.content.includes('实存 100'))sawRead=true;
    assert.equal(snapshot(game),before,'every lookup leaves world and fiscal accounts untouched');
   }
  }
  step=queue.shift();
  return step?answer('',[{name:step[0],input:step[1],id:'fiscal-book-'+(++serial)}]):answer('按本期原账核对。');
 };
 w.hook((...args)=>{try{return model(...args);}catch(e){console.error(e.stack);throw e;}});
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 assert.equal(sawRead,sovereign&&!privateRoot);
 for(const world of [game,...(await Promise.all(['autosave','slot_0'].map(id=>db.api.load(id)))).map(x=>x.gameState.GM)]){
  assert.equal(world.turn,2);assert.equal(world._publicTreasuryTransfers?.length||0,0);
  assert.equal(world.adminHierarchy.fa.divisions[0].publicTreasury.money.stock,100);
  assert.doesNotMatch(JSON.stringify(world.shijiHistory),/991313|881212|551515|实存 100|region:甲州/);
 }
 assert.equal(w.online(),0);
}
(async()=>{
 await verify();
 await verify({privateRoot:true});
 await verify({sovereign:false});
 console.log('PASS native fiscal facet reads only verified local silver books; hidden numbers, invented authorizations and archival facts stay absent');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
