'use strict';

const assert=require('node:assert/strict'),{boot,plain}=require('./lib-referee-stub');
const body='按原件复读，不得同旁卷混记。'.repeat(42);
const publish=(...reads)=>({ok:true,text:'',assistant:{role:'assistant',text:'',toolCalls:reads},stop:'tool_use'});
const ending={ok:true,text:'已留原卷',assistant:{role:'assistant',text:'已留原卷',toolCalls:[]},stop:'end_turn'};
const tool=(n,input={matter:'m1',page:'1'},name='readPage')=>({id:'x'+n,name,input});
const tail=c=>c.messages.at(-1).results;
const full=(r,pattern=body)=>{assert(!r.sameReadAs&&!r.isError,r.content);assert(r.content.endsWith(pattern),r.content);};
const same=(r,id,n)=>{assert.equal(r.sameReadAs,id);assert(r.content.endsWith('与第 '+n+' 轮所得相同，见完整回执 '+id+'。'));};

function fixture({call,opts={},context={},repeatReads=['readPage']}){
 let reads=0;
 const c=boot('http://127.0.0.1:9/v1/messages',{globals:{
   fetch(){throw Error('this fixture does not use external requests');}
 }}),R=c.TM.Referee;
 const scope={current:body,valid:true,look:false};
 const read={
   name:'readPage',description:'读原卷',effect:'read',
   parameters:{type:'object',additionalProperties:false,required:['page','matter'],properties:{page:{type:'string'},matter:{type:'string'}}},
   handler(a,ctx){
     reads++;
     if(!scope.valid)return{ok:false,reason:'当前无此原卷'};
     if(scope.look)ctx.seen.saw(a.page,scope.current,undefined,'known-proof');
     return{ok:true,text:scope.current,matters:[a.matter]};
   }
 };
 let error;
 const run=R.createRun({system:'只查原册',firstMessage:'核原册',items:[{id:'m1',title:'原册',optional:true}],repeatReads,
   tools:[read],rules:{noProgress:25},context:{compactAt:9,...context},...opts,
   call(conv){
     try{return call(conv,scope);}catch(e){error=e;throw e;}
   }
 });
 return {R,run,reads:()=>reads,check:()=>{if(error)throw error;}};
}
async function exact(){
 let phase=0;
 const f=fixture({call(c,s){
   switch(phase++){
   case 0:return publish(tool(1),tool(2)); // results from the same round cannot cite one another
   case 1:full(tail(c)[0]);full(tail(c)[1]);return publish(tool(3,{page:'1',matter:'m1'}));
   case 2:same(tail(c)[0],'r2',1);s.current=body+'新末款';return publish(tool(4));
   case 3:full(tail(c)[0],body+'新末款');s.valid=false;return publish(tool(5));
   case 4:assert(tail(c)[0].isError);assert.match(tail(c)[0].content,/当前无此原卷/);
     s.valid=true;return publish(tool(6,{matter:'m1',page:'2'})); // page 2 cannot cite page 1
   case 5:full(tail(c)[0],body+'新末款');return publish(tool(7));
   case 6:same(tail(c)[0],'r4',3);s.look=true;return publish(tool(8));
   case 7:full(tail(c)[0],body+'新末款');return publish(tool(9));
   case 8:full(tail(c)[0],body+'新末款');return ending;
   default:throw Error('unexpected request');
   }
 }});
 const out=await f.run.go();f.check();assert.equal(out.stop.reason,'done');
 assert.equal(f.reads(),9);
 assert.equal(f.run.receipts().filter(r=>r.sameReadAs).length,2);
 assert(!f.run.receipts().some(r=>r.changed));
}
async function compression(){
 let n=0;
 const f=fixture({call(c){
   switch(n++){
   case 0:return publish(tool(1));
   case 1:full(tail(c)[0]);return publish(tool(2));
   case 2:same(tail(c)[0],'r1',1);return{ok:false,error:{code:'context-length'}};
   case 3:
     assert.match(c.messages[0].text,/前情/);
     assert.match(tail(c)[0].content,/原查阅已收起.*重新查/);
     assert(!tail(c)[0].content.includes('r1'));
     assert(!c.messages.some(m=>m.results?.some(r=>r.receipt==='r1')));
     return publish(tool(3));
   case 4:full(tail(c)[0]);return ending;
   default:throw Error('unexpected request after compression');
   }
 }});
 const result=await f.run.go();f.check();assert.equal(result.stop.reason,'done');
 assert.equal(f.reads(),3);assert.equal(f.run.status().recaps,1);
 const dock=f.R.Docket.create([{id:'m1',title:'甲册'},{id:'m2',title:'乙册'}]);
 const original={role:'tool',results:[{receipt:'r1',content:body}]};
 const ref={role:'tool',results:[{receipt:'r2',sameReadAs:'r1',content:'见完整回执 r1。'}]};
 const source=[original,ref];
 const tailOnly=f.R.Context.compact(source,0,{keep:[],docket:dock,rows:{}});
 assert.match(tailOnly.messages[0].text,/原查阅已收起/,'a recap with no tail must not point at missing material either');
 dock.defer('m1','甲册归卷');
 const folded=f.R.Context.fold(source,{r1:{id:'r1',matters:['m1']},r2:{id:'r2',matters:['m2']}},dock);
 assert(folded.messages[0].results[0].folded);
 assert.match(folded.messages[1].results[0].content,/原查阅已收起/);
 assert.equal(ref.results[0].content,'见完整回执 r1。','only compression replaces recorded presentation, not the given original objects');
}
async function unaffectedAndReplay(){
 for(const repeatReads of [[],['readPage']]){
   let n=0;
   const f=fixture({repeatReads,call(){return n<2?publish(tool(++n)):ending;}});
   const result=await f.run.go();f.check();assert.equal(result.stop.reason,'done');
   const log=plain(f.run.logged()),r=log.receipts;
   if(repeatReads.length)same(r[1],'r1',1);else full(r[1]);
   let called=0;
   const back=fixture({repeatReads,opts:{resume:log},call(){called++;throw Error('unexpected fresh model answer');}});
   assert.equal((await back.run.go()).stop.reason,'done');back.check();assert.equal(called,0);
   assert.equal(back.reads(),2,'original live handler is re-run twice in replay');
   const proof=rows=>plain(rows).map(({at,...row})=>row);
   assert.deepEqual(proof(back.run.receipts()),proof(r));
 }
}
(async()=>{await exact();await compression();await unaffectedAndReplay();
 console.log('PASS exact live reads can cite a prior full page, never after loss, fresh changes/failed/seen reads unaffected, replay deterministic');
})().catch(e=>{console.error(e);process.exitCode=1;});
