'use strict';
// Real traditional adjudication, original faction/gazette office books, offline replies.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const books=g=>JSON.stringify(g.facs.map(x=>x.officeTree));
async function run(sovereign){
 const w=await enter({sovereign,partial:'office-original-read'}),{c,game,db,B,R}=w;
 const node=c.fa.officeTree[0], pa=node.positions[0];
 pa.officeLeave={approved:true,canPerform:false,startTurn:1,endTurn:3};
 node.positions.push(
  {id:'rule-post',name:'按制未除',headCount:1,actualHolders:[],vacantByRule:true},
  {id:'unclear-post',name:'缺名之职',headCount:1,actualCount:1,unrecordedCount:1,actualHolders:[]},
  {id:'hidden-post',name:'私簿哨兵',headCount:1,actualHolders:[],_private:true});
 c.liaison.private=true;
 node.positions.push({id:'unknown-holder',name:'原册不明',headCount:1,actualHolders:[{characterId:c.liaison.id,name:c.liaison.name,appointmentId:'CLASSIFIED-APPOINTMENT'}]});
 node.children=[{id:'hidden-dept',name:'密署哨兵',secret:true,positions:[{id:'hidden-by-tree',name:'密下哨兵',headCount:1,actualHolders:[]}]}];
 let before;
 assert(!R.Intake.prepare().tools.some(x=>x.name==='readOfficeBook'));
 let queue,step,serial=0,own=0;
 const model=(conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
   assert.doesNotMatch(JSON.stringify(conv),/甲使|甲代表|按制未除|私簿哨兵/);
   return answer('{"order":[],"style":"annal"}');
  }
  if(!queue){
   before=books(game); // the native one-time legacy office migration precedes adjudication
   const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const docket=ids.find(id=>id.endsWith('facet%3A4')),outside=ids.find(id=>id.endsWith('facet%3A2'));
   const other=ids.filter(x=>x!==docket);
   assert(docket&&outside);
   assert.equal(conv.tools.some(t=>t.name==='readOfficeBook'),sovereign,'the current court facet can read its genuine named seats');
   const close=matter=>['closeMatter',{matter,account:'本期无事，因本面未见可核新账'},/已结/,false];
   queue=!sovereign?ids.map(close):[
    ['readOfficeBook',{matter:docket,query:'目录'},/先调朝局面/,true],
    ['inspectMatter',{matter:docket},/朝局.*原官册/s,false],
    ['readOfficeBook',{matter:outside,query:'目录'},/先调朝局面/,true],close(other[0]),
    ['readOfficeBook',{matter:docket,query:'目录'},/甲署.*甲使.*〔pa〕.*〔va〕/s,false],
    ['readOfficeBook',{matter:docket,query:'pa'},/甲使.*甲代表.*在任.*暂不能履职.*不授任命权/s,false],close(other[1]),
    ['readOfficeBook',{matter:docket,query:'va'},/甲缺.*原册空缺.*不授任命权/,false],
    ['readOfficeBook',{matter:docket,query:'rule-post'},/按制不除.*不作可补实缺/,false],
    ['readOfficeBook',{matter:docket,query:'unclear-post'},/仍待核.*不作空缺/,false],close(other[2]),
    ['readOfficeBook',{matter:docket,query:'unknown-holder'},/仍待核.*不作空缺/,false],
    ['readOfficeBook',{matter:docket,query:'vb'},/原官册未明/,false],
    close(other[3]),
    ['readOfficeBook',{matter:docket,query:'hidden-post'},/原官册未明/,false],
    ['readOfficeBook',{matter:docket,query:'hidden-by-tree'},/原官册未明/,false],
    close(docket)
   ];
  }else if(conv.messages.at(-1).role==='tool'){
   const got=conv.messages.at(-1).results[0];
   assert.equal(got.name,step[0]);assert.match(got.content,step[2]);assert.equal(!!got.isError,step[3]);
   assert.doesNotMatch(got.content,/私簿哨兵|密署哨兵|密下哨兵|乙缺|CLASSIFIED-APPOINTMENT|联络人/);
   if(got.name==='readOfficeBook'&&got.content.includes('甲代表')){
    own++;assert(!got.content.includes('treasurySpend'),'holder data is not an authority grant');
   }
   assert.equal(books(game),before,'court dossier never edits the official records');
  }
  step=queue.shift();
  return step?answer('',[{name:step[0],input:step[1],id:'office-book-'+(++serial)}]):answer('依原册记录。');
 };
 w.hook((...args)=>{try{return model(...args);}catch(e){console.error(e.stack);throw e;}});
 assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
 assert.equal(own,sovereign?1:0);
 for(const state of [game,...(await Promise.all(['autosave','slot_0'].map(id=>db.api.load(id)))).map(r=>r.gameState.GM)]){
  assert.equal(state.turn,2);
  assert.equal(books(state),before);
  assert.doesNotMatch(JSON.stringify(state.shijiHistory),/甲代表|甲使|按制未除|私簿哨兵/);
 }
 assert.equal(w.online(),0);
}
async function ambiguousOriginal(){
 const {c,game,R}=await enter({partial:'office-duplicate-read'}),original=c.fa.officeTree[0].positions[0];
 const prior=R.Pending.officeDossier(game,original.id);
 assert(prior&&prior.status.includes('在任'));
 original.appointedTurn=5;
 assert.match(R.Pending.officeDossier(game,original.id).status,/仍待核.*不作空缺/);
 delete original.appointedTurn;
 c.fa.officeTree[0].positions.push({...original,name:'同号待核'});
 assert.equal(R.Pending.officeDossier(game,original.id),null,'ambiguous native id cannot select a post');
 assert(!R.Pending.officeCatalogue(game,1).rows.some(x=>x.id===original.id));
}
(async()=>{await run(true);await run(false);await ambiguousOriginal();console.log('PASS actual court docket reads only original visible office status; not an appointment, power grant or new history');})()
 .catch(e=>{console.error(e.stack);process.exitCode=1;});
