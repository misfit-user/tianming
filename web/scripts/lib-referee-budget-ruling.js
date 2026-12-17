'use strict';
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {balances}=require('./smoke-referee-intake');
const source='fixture:own-execution', id=source+':0', hush='额度规则提醒';
const reply=(text,calls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'});
function budgetScript(limit,{ruling,fault=false,alreadyWarned=false,change}={}){
 let queue,serial=0,warnings=0,posted,postedId,reread=false;
 const judge=(conv,opt)=>{
  if(opt.id==='referee-chronicle'){
   const rows=JSON.parse(conv.messages[0].text).rows;
   assert.equal(rows.length,posted?1:0,'no execution fact for an unexecuted ruling');
   if(posted)assert.equal(rows[0].fact,posted);
   return reply(JSON.stringify({order:rows.map(r=>r.id),style:'annal'}));
  }
  if(!queue){
   const docket=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「[^\n]+?」〔/gm),m=>m[1]);
   const matter=docket.find(x=>x.endsWith(encodeURIComponent(source)));
   assert(matter,'the original known decision must enter the docket as a policy conflict');
   const a={matter,source};
   const how=ruling?{...a,budgetDecision:ruling,budgetReason:'原工役交割如实核验',...(ruling==='amend'?{budgetAmount:20}:{})}:a;
   queue=[['inspectMatter',{matter}],['transferPublic',a]];
   if(!alreadyWarned)queue.push(['transferPublic',a]);
   if(change)queue.push(['@change',how],['inspectMatter',{matter}]);
   if(!alreadyWarned||ruling)queue.push(['transferPublic',how]);
   if(!fault)queue.push(['transferPublic',how]);
   queue.push(['@close',{matter}]);
   for(const face of docket.filter(x=>x.includes('/facet/')))queue.push(['@face',{matter:face}]);
  }
  const p=conv.messages.at(-1),prior=p.role==='tool'?p.results[0]:null;
  if(prior?.name==='transferPublic'){
   if(prior.content.includes(hush))warnings++;
   if(prior.isError&&prior.content.includes('写前先看'))reread=true;
   if(!prior.isError&&prior.content.includes('·已落')){
    assert(!posted,'a second tool attempt may not produce another receipt');
    const l=prior.content.split('\n')[0];
    postedId=l.match(/r[1-9]\d*/)?.[0];
    posted=l.slice(l.indexOf('】')+1,l.lastIndexOf('（行动号 '));
   }
  }
  if(!queue.length)return reply('核定此件和其余各面。');
  let [name,input]=queue.shift();
  if(name==='@close'){
   if(fault){
    assert(!posted,'the failed writer must not claim a posted result');
    name='deferMatter';input.reason='实账执行无凭，原裁定留待执行';
   }else{
    assert(posted);name='closeMatter';input.account=posted;
   }
  }else if(name==='@face'){
   const finance=input.matter.endsWith('facet%3A2');
   if(finance&&!posted){
    name='deferMatter';input.reason='仍有原案尚无实付回执，财计留待核明';
   }else{
    name='closeMatter';input.account=finance?'本面以实账为准：'+postedId:'本期无事，因本面暂无已核新账';
   }
  }else if(name==='@change'){
   name='transferPublic';limit.used+=3;
  }
  return reply('',[{name,input,id:'budget-fixture-'+(++serial)}]);
 };
 return {judge,warnings:()=>warnings,posted:()=>posted,reread:()=>reread};
}
async function runFixture(choice){
 const afterChange=choice==='after-change',faulty=choice==='fault'||choice==='partial'||afterChange,
   changed=choice==='changed',undecided=choice==='unapproved',w=await enter({accounting:true,partial:'budget'}),{B,c,game,db,R}=w;
 const run=()=>B.run(B.request().ticket), sourceGame=(g=game)=>g._npcActionState.politicalPending.find(p=>p.sourceId===source);
 let bank=game.adminHierarchy.fa.divisions[0].publicTreasury.money;
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 bank.quota=30;
 const transfer=c.TM.PublicTreasury.transfer;
 const forgery=transfer({game,from:'region:甲州',to:'region:乙州',amounts:{money:60},
   transactionId:id+':execute',enforceQuota:true,refereeBudgetDecision:{kind:'force',actionId:id}});
 assert.equal(forgery.reason,'referee_budget_evidence_changed');
 assert.deepEqual(balances(c),[100,70,80]);
 if(faulty)c.TM.PublicTreasury.transfer=(d)=>{
   if(d.transactionId!==id+':execute')return transfer(d);
   if(choice==='partial'){
    // A writer that temporarily applies 20 against a ruling for 60 cannot
    // make the just-applied numbers into a lawful partial receipt.
    const side=transfer({...d,refereeBudgetDecision:undefined,enforceQuota:false,amounts:{money:20}});
    assert(side.ok&&side.paid.money===20);
    return side;
   }
   return transfer({...d,_faultInjector:stage=>{if(stage==='after-debit')throw Error('fixture actual atomic debit interrupted');}});
 };
 let b=budgetScript(bank,{ruling:undecided?undefined:choice==='amend'?'amend':'force',fault:faulty||undecided,change:changed});
 w.hook((conv,opts)=>b.judge(conv,opts));
 assert.equal((await run()).state,'committed',w.errors.join('\n'));
 assert.equal(b.warnings(),1,'only one policy return across repeated calls on the same decision');
 if(changed)assert(b.reread(),'changed usage must be read again before any explicit ruling is applied');
 if(faulty||undecided){
  assert.equal(sourceGame().status,'waiting');
  assert.equal(b.posted(),undefined);assert.deepEqual(balances(c),[100,70,80]);assert.equal(bank.used,0);
  for(const slot of ['autosave','slot_0']){
   const g=(await db.api.load(slot)).gameState.GM,p=sourceGame(g);
   assert.equal(g.turn,3);assert(!g._npcActionState.receipts[JSON.stringify([id,'execute'])]);
   if(undecided)assert.equal(p._refereeBudgetReview.ruling,null,'repeated ordinary calls never imply force approval');
   else assert.equal(p._refereeBudgetReview.ruling.kind,'force','the verified ruling survives a failed proposed execution');
   assert.equal(g.shijiHistory.at(-1).turn,2);
   assert.deepEqual(Array.from(g._refereeUnresolvedFacets.facets),[2]);
   assert.doesNotMatch(JSON.stringify(g.shijiHistory.at(-1)),/原工役|银60/);
  }
  if(undecided){assert.equal(w.online(),0);return;}
  c.TM.PublicTreasury.transfer=transfer;
  if(afterChange){
   bank=game.adminHierarchy.fa.divisions[0].publicTreasury.money;
   bank.used=3; // authorized prior use changed between two game turns
  }
  b=budgetScript(bank,{alreadyWarned:true,fault:afterChange});
  assert.equal((await run()).state,'committed',w.errors.join('\n'));
  assert.equal(b.warnings(),0,'the same recorded ruling does not receive a fresh policy warning next turn');
  if(afterChange){
   assert.equal(b.posted(),undefined);assert.deepEqual(balances(c),[100,70,80]);assert.equal(bank.used,3);
   assert.equal(game.turn,4);assert.equal(sourceGame()._refereeBudgetReview.ruling.approved,60);
   for(const slot of ['autosave','slot_0']){
    const g=(await db.api.load(slot)).gameState.GM;
    assert.equal(g.turn,4);assert.equal(sourceGame(g).status,'waiting');
    assert(!g._npcActionState.receipts[JSON.stringify([id,'execute'])]);
   }
   assert.equal(w.online(),0);return;
  }
 }
 const value=choice==='amend'?20:60, expectedUsed=value+(changed?3:0);
 const check=g=>{
  assert.equal(g.turn,faulty?4:3);
  const p=sourceGame(g),rule=p._refereeBudgetReview.ruling;
  assert.equal(p.status,'completed');
  assert.equal(p.decision.actions[0].amounts.money,60,'preserve the source decision');
  assert.equal(rule.kind,choice==='amend'?'amend':'force');assert.equal(rule.approved,value);
  assert.equal(rule.reason,'原工役交割如实核验');
  const r=g._npcActionState.receipts[JSON.stringify([id,'execute'])].result;
  assert.equal(r.transfer.paid.money,value);
  assert.equal(r.transfer.debits.length,1);assert.equal(r.transfer.credits.length,1);
  assert.equal(g._publicTreasuryTransfers.filter(x=>x.id===id+':execute').length,1);
  assert.equal(g.adminHierarchy.fa.divisions[0].publicTreasury.money.used,expectedUsed);
  assert.equal(g.adminHierarchy.fa.divisions[0].publicTreasury.money.quota,30);
  assert.equal(g._refereeUnresolvedFacets,undefined);
  assert.doesNotMatch(JSON.stringify(g.shijiHistory.at(-1)),/原工役|工役交割|实存/);
 };
 check(game);assert.deepEqual(balances(c),[100-value,70+value,80]);
 for(const slot of ['autosave','slot_0'])check((await db.api.load(slot)).gameState.GM);
 assert.equal(c.TM.PoliticalActions.flush(),0);assert.equal(R.Pending.view(source),null);
 assert.equal(w.online(),0);
}
async function main(){
 for(const x of ['force','amend','fault','partial','changed','after-change','unapproved'])await runFixture(x);
 console.log('PASS fictional budget ruling: one referee warning, explicit force or amended amount, atomic evidence and absence of double payment');
}
module.exports={main};
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
