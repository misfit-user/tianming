'use strict';
const assert=require('node:assert/strict');
const {prepared}=require('./smoke-referee-native-dispatch');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));
const answer=(text,toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls},stop:toolCalls.length?'tool_use':'end_turn'});

async function exercise(kind){
  const w=await prepared(kind==='not-authorized'?{foreign:true}:{}),{c,B,db,game:g,id}=w;
  const report='reportEdictInTransit',body='尚未送达，未开始执行。';
  const original=copy(g.edicts),inventory=copy(g._edictTracker),canReport=kind!=='not-authorized';
  const nativeDays=c.calcLetterDays('顺天府','应天府','urgent');
  let matter,facets,steps=0,serial=0,read=false,accepted=false,story=false;
  w.hook((conv,opt)=>{
    const prior=conv.messages.at(-1);
    const call=(name,input)=>({name,input,id:'dispatch-'+(++serial)});
    if(opt.id==='referee-chronicle'){
      story=true;
      assert(!JSON.stringify(conv).includes(id));
      assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
      assert(g._edictTracker.every(t=>!t.outcomes),'no original outcome staged before the historian');
      if(kind==='changed-before-seal')g.letters[0].content+='异本';
      return answer('{"order":[],"style":"annal"}');
    }
    assert.equal(opt.id,'referee-turn');
    if(!facets){
      const cases=[...conv.messages[0].text.matchAll(/^- (p\/\S+?)「([^\n]+?)」〔/gm)].map(m=>m[1]);
      facets=cases.filter(x=>x.includes('/facet/'));
      matter=cases.find(x=>x.endsWith(encodeURIComponent('edictTracker:'+id)));
      assert.equal(facets.length,5);
      assert.equal(conv.tools.some(x=>x.name===report),canReport);
      assert.equal(Boolean(matter),canReport);
      assert.doesNotMatch(conv.messages[0].text,/原驿程预计送达/);
      if(canReport)assert(!conv.messages[0].text.includes(g.letters[0].id));
    }
    if(canReport){
      if(steps===0){
        steps++;return answer('',[call(report,{matter})]); // Before inspection.
      }
      if(steps===1){
        assert(prior.results[0].isError);steps++;
        return answer('',[call('inspectMatter',{matter}),call(report,{matter})]); // Same model round.
      }
      if(steps===2){
        assert.equal(prior.results.length,2);assert(!prior.results[0].isError);assert(prior.results[1].isError);
        assert(prior.results[0].content.includes('鸿雁实寄日序 0，原驿程预计送达日序 '+nativeDays));
        assert(prior.results[0].content.includes(body));assert(!prior.results[0].content.includes(g.letters[0].id));
        read=true;steps++;
        return answer('',[call(report,{matter})]);
      }
      if(steps===3){
        assert(!prior.results[0].isError);assert.match(prior.results[0].content,/待存档确认。未送达、未执行/);
        assert.equal(g._edictTracker[0].outcomes,undefined,'model control operation did not write yet');
        accepted=true;steps++;return answer('',[call(report,{matter})]); // Repetition changes nothing.
      }
      if(steps===4){assert(prior.results[0].isError);steps++;}
    }
    if(facets.length)return answer('',[call('closeMatter',{matter:facets.shift(),account:'本期无事，因本面未见可核新实账'})]);
    return answer('无已完成诏令，诸面照实际回报收工。');
  });
  const disk=[...w.worldBooks.backings.values()][0];
  if(kind==='abort')disk.options.holdWrites=true;
  const work=B.run(B.request().ticket);
  if(kind==='abort'){
    const next=async()=>{
      const end=Date.now()+4000;
      while(Date.now()<end){
        const tx=disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
        if(tx)return tx;
        await tick();
      }
      throw Error(w.errors.join('\n')||'storage settlement missing');
    };
    (await next()).complete();
    const real=await next();
    assert.equal(g._edictTracker[0].outcomes[0].status,'pending_delivery');
    disk.options.holdWrites=false;real.abort();
  }
  const result=await work;
  const bad=kind==='abort'||kind==='changed-before-seal';
  assert.equal(result.state,bad?'rolled-back':'committed',w.errors.join('\n'));
  assert.equal(read,canReport);assert.equal(accepted,canReport);assert(story);
  if(bad){
    assert.deepEqual(copy(g._edictTracker),inventory);assert.equal(g.letters.length,0);
    assert.equal(await db.api.load('slot_0'),null);assert.equal(await db.api.load('autosave'),null);
  }else if(canReport){
    for(const slot of ['autosave','slot_0']){
      const saved=(await db.api.load(slot)).gameState.GM,t=saved._edictTracker.find(t=>t.id===id),l=saved.letters[0];
      assert.equal(t.outcomes.length,1);assert.equal(t.outcomes[0].status,'pending_delivery');
      assert.equal(t.outcomes[0].coverage,'reported');assert.equal(t.outcomes[0].assignee,'');
      assert.equal(t.progressPercent,0);assert.equal(t.outcomes[0].progressPercent,0);
      assert.deepEqual(copy(t.outcomes[0].effects),[]);assert.deepEqual(copy(t.outcomes[0].clauses),[]);
      assert.equal(l._edictId,id);assert.equal(l.status,'traveling');assert.equal(l.reply,'');
      assert.deepEqual(copy(saved.edicts),original);assert(!JSON.stringify(saved._aiMemory).includes(id));
      const html=c.TM.EdictOutcomes.feedbackHtml(c.TM.EdictOutcomes.forTurn(saved,1),1);
      assert.match(html,/传递途中/);assert.doesNotMatch(html,/已办结|承办：/);
    }
  }else{
    assert.deepEqual(copy(g._edictTracker),inventory);assert.equal(g.letters.length,0);
  }
  assert.equal(w.online(),0);
}
(async()=>{
  for(const kind of ['ok','abort','changed-before-seal','not-authorized'])await exercise(kind);
  console.log('PASS inspect original official courier in a separate exchange, leave one pending-delivery receipt in both native slots only if confirmed');
})().catch(e=>{console.error(e);process.exitCode=1;});
