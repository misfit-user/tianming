'use strict';
// The original isolated turn with its original treasury action and local save.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {balances}=require('./smoke-referee-intake');
const reply=(text='',calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
const source='fixture:own-execution', payment=source+':0:execute';
async function main(){
 const w=await enter({accounting:true,partial:'rule-packs'}),{B,c,game,db}=w;
 const run=()=>B.run(B.request().ticket);
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 assert.equal(game.turn,2);
 const known=JSON.stringify(game._publicTreasuryTransfers||[]);
 const initial=balances(c);
 let steps, index=0, pending=null, system, intakeSpec, proof, posted, fiscal, count=0, story=0, offered=false;
 w.hook((conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   story++;
   assert.deepEqual(Array.from(conv.tools),[],'the historian does not receive rules tools');
   const body=JSON.parse(conv.messages[0].text);
   assert.equal(body.rows.length,1);
   assert.equal(body.rows[0].fact,posted);
   assert.doesNotMatch(JSON.stringify(body),/规矩包|叙事-状态同步|历史解说/);
   return reply(JSON.stringify({order:[body.rows[0].id],style:'annal'}));
  }
  assert.equal(opt.id,'referee-turn');
  const tool=conv.tools.find(t=>t.name==='readRulePack');
  if(!tool)return reply();
  offered=true;
  const specs=JSON.stringify(conv.tools);
  if(!steps){
   intakeSpec=specs;system=conv.system;
   assert.match(system,/财计.*仕宦/);assert.doesNotMatch(system,/实库存与可用数|实职不等于称号/);
   const docket=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
   const matter=docket.find(id=>id.endsWith(encodeURIComponent(source)));
   assert(matter);
   const a={matter,source};
   steps=[
    ['fiscal','readRulePack',{pack:'fiscal'}],
    ['office','readRulePack',{pack:'office'}],
    ['unknown','readRulePack',{pack:'other'}],
    ['extra','readRulePack',{pack:'fiscal',chapter:'自选章节'}],
    ['repeat','readRulePack',{pack:'fiscal'}],
    ['unseen','transferPublic',a],
    ['case','inspectMatter',{matter}],
    ['done','transferPublic',a],
    ['close','@close',{matter}],
    ...docket.filter(id=>id.includes('/facet/')).map(matter=>['facet','@facet',{matter}])
   ];
  }
  assert.equal(conv.system,system,'stable system prefix');
  assert.equal(specs,intakeSpec,'tool list remains stable after each lookup');
  const p=conv.messages.at(-1), r=p.role==='tool'?p.results[0]:null;
  if(pending&&r){
   const {content,isError}=r;
   if(['fiscal','office','repeat'].includes(pending)){
    count++;
    assert(!isError,content);
    assert.doesNotMatch(content,/甲州|乙州|筹支六十|fixture:|实拨银60|·已落/);
    if(pending==='repeat'){
     assert.equal(r.sameReadAs,fiscal.receipt);
     assert.match(content,/与第 \d+ 轮所得相同/);
     assert(conv.messages.some(m=>m.results?.some(x=>x.receipt===fiscal.receipt&&!x.folded&&x.content===fiscal.content)));
    }else{
     assert.match(content,/规则说明，不是本案凭据/);
     assert.match(content,/叙事-状态同步/);
     if(pending==='office')assert.match(content,/正式任免.*原任职/);
     else{assert.match(content,/实库存与可用数/);fiscal=r;}
    }
   }
   if(pending==='unknown'||pending==='extra')assert(isError,content);
   if(pending==='unseen')assert(isError&&/先看|先调卷/.test(content),content);
   if(pending==='done'){
    assert(!isError,content);assert.match(content,/·已落/);
    proof=content.match(/r[1-9]\d*/)[0];
    const line=content.split('\n')[0];
    posted=line.slice(line.indexOf('】')+1,line.lastIndexOf('（行动号 '));
   }
   if(!posted){
    assert.equal(JSON.stringify(game._publicTreasuryTransfers||[]),known);
    assert.deepEqual(balances(c),initial);
   }
  }
  if(!steps.length)return reply('按原案的实账回执办毕。');
  let [step,name,input]=steps.shift();pending=step;
  if(name==='@close'){name='closeMatter'; input.account=posted;}
  if(name==='@facet'){
   name='closeMatter';
   input.account=input.matter.endsWith('facet%3A2')?'本面以实账为准：'+proof:'本期无事，因本面未见可核新账';
  }
  return reply('',[{name,input,id:'rules-fixture-'+(++index)}]);
 });
 const result=await run();
 assert(offered,'original adjudication turn did not advertise the official rules tool');
 assert.equal(result.state,'committed',w.errors.join('\n'));
 assert.equal(story,1);assert.equal(count,3);assert.equal(w.online(),0);
 assert.equal(game.turn,3);assert.deepEqual(balances(c),[40,130,80]);
 assert.equal(game._publicTreasuryTransfers.filter(x=>x.id===payment).length,1);
 for(const slot of ['autosave','slot_0']){
  const saved=(await db.api.load(slot)).gameState.GM;
  assert.equal(saved.turn,3);
  assert.equal(saved._publicTreasuryTransfers.filter(x=>x.id===payment).length,1);
  assert.doesNotMatch(JSON.stringify(saved.shijiHistory.at(-1)),/规矩包|叙事-状态同步|自选章节/);
 }
 console.log('PASS official civic rule lookup through the referee turn, pure reads, original case proof, one native payment, history and both existing saves');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
