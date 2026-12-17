'use strict';
// Thin original Treasury fixture: use small game state and fixed replies, not
// a full official map. The original game initializer reads actual scenario values.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {enter}=require('./lib-referee-rehearsal-storage');
const answer=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const {dynasty,guoku,fiscalConfig:{unit}}=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../scenarios/天启七年·九月（官方）.json'),'utf8').replace(/^\uFEFF/,''));
const scenario={guoku,fiscalConfig:{unit}};
const snapshot=g=>JSON.stringify([g.guoku,g.neitang,g.publicTreasuryConfig,g._publicTreasuryTransfers]);
// Ordinary saves synchronize scalar mirrors; the actual balances, reserved
// amounts, stored raw quota fields and received transaction records stay exact.
const savedBooks=g=>JSON.stringify([g.guoku.ledgers,g.guoku.unit,g.neitang.ledgers,g.publicTreasuryConfig,g._publicTreasuryTransfers]);
const none=/中央国库.*未明.*不当零/;
async function verify(kind){
 const {B,c,game:g,db,R,hook,errors,online}=await enter({partial:'central-book-read',sovereign:kind!=='other-role'});
 const central={id:'national-book',kind:'physical',factionId:'fa',scope:'central',source:{kind:'guoku'}};
 g.neitang={ledgers:{money:{stock:992822,available:992822}}};
 let expected;
 if(kind==='legacy'){
  delete g.publicTreasuryConfig;
  g.guoku={};
  c.GuokuEngine.initFromDynasty(dynasty,'peak',scenario);
  assert.deepEqual(['money','grain','cloth'].map(k=>g.guoku.ledgers[k].stock),[850000,13000000,500000]);
  assert.equal(g.guoku.ledgers.money.quota,8000000);
  expected=/钱（两）：实存 850000，可用 未记.*粮（石）：实存 13000000，可用 未记.*帛（匹）：实存 500000，可用 未记/s;
 }else{
  g.publicTreasuryConfig.accounts.unshift(central,{...central,id:'另名不叠加',source:{kind:'faction',id:'fa'}});
  // The three rows use different units. Preserve an exact reserve and real
  // zero, and don't treat contradictory availability as valid stock.
  g.guoku={money:991919,balance:991919,unit:{money:'贯',grain:'石',cloth:'匹'},ledgers:{
   money:{stock:100,available:61,quota:5,used:4},
   grain:{stock:0,available:0,quota:993737},
   cloth:{stock:15,available:16,quota:4,used:1}
  }};
  expected=/钱（贯）：实存 100，可用 61.*粮（石）：实存 0，可用 0.*帛（匹）：实存 15，可用 未记/s;
 }
 if(kind==='missing'){
  delete g.guoku.ledgers.grain;
  g.guoku.ledgers.cloth.isPrivate=true;
  expected=/钱（贯）：实存 100，可用 61.*粮（石）：实存 未记，可用 未记.*帛（匹）：实存 未记，可用 未记/s;
 }
 if(kind==='wrong-owner'){g._possessMeta={origPlayerInfo:{factionId:'fb'}};expected=none;}
 if(kind==='wrong-real-book'){central.source={kind:'department',id:'da'};g.publicTreasuryConfig.accounts.splice(1,1);expected=none;}
 if(kind==='duplicate'){g.publicTreasuryConfig.accounts.push({...central});expected=none;}
 if(kind==='shares-private'){g.guoku.ledgers=g.neitang.ledgers;expected=none;}
 if(kind==='private-box'){g.guoku.ledgers.cloth=g.neitang.ledgers.money;expected=/钱（贯）：实存 100，可用 61.*帛（匹）：实存 未记，可用 未记/s;}
 const before=snapshot(g), beforeSave=savedBooks(g), tool='readFiscalBook';
 assert(!R.Intake.prepare().tools.some(t=>t.name===tool),'old compatibility intake not changed');
 let queue,index=0,step,recognized=false,seenRows=0;
 hook((conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   assert.equal(JSON.parse(conv.messages[0].text).rows.length,0,'looking at a treasury is not a historical act');
   return answer('{"order":[],"style":"annal"}');
  }
  if(!queue){
   const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const fiscal=ids.find(id=>id.endsWith('facet%3A2')),others=ids.filter(id=>id!==fiscal);
   const close=matter=>['closeMatter',{matter,account:'本期无事，因本面未见可核新账'},/已结/,false];
   assert.equal(conv.tools.some(t=>t.name===tool),kind!=='other-role');
   recognized=conv.tools.find(t=>t.name===tool)?.description.includes('中央国库')||false;
   queue=kind==='other-role'?ids.map(close):[
    [tool,{matter:fiscal,query:'中央国库'},/先调财计面/,true],
    ['inspectMatter',{matter:fiscal},/财计/,false],
    [tool,{matter:others[0],query:'中央国库'},/先调财计面/,true],close(others[0]),
    [tool,{matter:fiscal,query:'中央国库'},expected,false],
    close(others[1]),close(others[2]),
    [tool,{matter:fiscal,query:'内帑'},/未明/,false],
    close(others[3]),close(fiscal)
   ];
  }else if(step&&conv.messages.at(-1).role==='tool'){
   const r=conv.messages.at(-1).results[0];
   if(step[0]===tool&&step[1].query==='中央国库'&&!step[3]){
    seenRows++;assert.doesNotMatch(r.content,/992822|991919|993737|另名不叠加|额度 [0-9]/);
    assert.equal(snapshot(g),before,'lookup must not rewrite any treasury, reserve or transaction');
   }
   assert.equal(r.name,step[0]);assert.match(r.content,step[2]);assert.equal(!!r.isError,step[3],r.content);
  }
  step=queue.shift();
  return step?answer('',[{name:step[0],input:step[1],id:'central-book-'+(++index)}]):answer('核原账而无新执行。');
 });
 const result=await B.run(B.request().ticket);
 assert.equal(recognized,kind!=='other-role','the original fiscal facet has not admitted its actual central ledger');
 assert.equal(result.state,'committed',errors.join('\n'));
 assert.equal(seenRows,kind==='other-role'?0:1);
 for(const world of [g,(await db.api.load('autosave')).gameState.GM,(await db.api.load('slot_0')).gameState.GM]){
  assert.equal(world.turn,2);assert.equal(savedBooks(world),beforeSave);
  assert.doesNotMatch(JSON.stringify(world.shijiHistory),/实存 100|850000|992822|991919|993737/);
 }
 assert.equal(online(),0);
}
(async()=>{
 for(const kind of ['legacy','declared','missing','wrong-owner','wrong-real-book','duplicate','shares-private','private-box','other-role'])await verify(kind);
 console.log('PASS native fiscal facet reads the canonical original national book only: actual legacy Tianqi inputs, separate units and reserves, no alias sum, no other source, no writes/authorization');
})().catch(e=>{console.error(e);process.exitCode=1;});
