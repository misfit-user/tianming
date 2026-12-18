'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {prepared}=require('./smoke-referee-native-dispatch');
const {scripted}=require('./verify-referee-turn-official');
const {tick}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));

function withTransitReview(){
  let queue=null,count=0;
  const response=(text,toolCalls=[])=>({ok:true,text,assistant:{role:'assistant',text,toolCalls},stop:toolCalls.length?'tool_use':'end_turn'});
  return (conv,opt)=>{
    if(opt.id==='referee-chronicle')return response('{"order":[],"style":"annal"}');
    if(!queue){
      const cases=[...conv.messages[0].text.matchAll(/^- (p\/\S+?)「([^\n]+?)」〔/gm)].map(m=>m[1]);
      const matter=cases.find(m=>m.includes('/order/'));
      assert(matter);
      queue=[['inspectMatter',{matter}],['reportEdictInTransit',{matter}],...cases.filter(m=>m.includes('/facet/')).map(m=>
        ['closeMatter',{matter:m,account:'本期无事，因本面未见原账'}])];
    }
    const prior=conv.messages.at(-1);
    if(prior.role==='tool')assert(!prior.results[0].isError,prior.results[0].content);
    if(!queue.length)return response('仅记原在途，仍留待办。');
    const [name,input]=queue.shift();
    return response('',[{name,input,id:'prior-transit-'+(++count)}]);
  };
}

function installNative(w,days){
  const {c,game:g}=w;
  c.load('tm-sim-time.js');
  c.getCurrentGameDay=()=>c.TM.SimTime.now(g);
  c._getDaysPerTurn=()=>days;c.P.time.daysPerTurn=days;
  c.TM.Factions??={relationTo:()=>0};
  // Load the production settlement scheduler and actual letter registration
  // in a tiny world that has no unrelated scenario assets or AI transports.
  const infra=fs.readFileSync(path.join(__dirname,'../tm-ai-infra.js'),'utf8');
  const start=infra.indexOf('var SettlementPipeline = '),end=infra.indexOf('var GameEventBus = ',start);
  assert(start>=0&&end>start);
  vm.runInContext(infra.slice(start,end),c,{filename:'tm-ai-infra.js (settlement scheduler)'});
  c.load('tm-hongyan-office.js');c.load('tm-endturn-systems.js');
  assert(c.SettlementPipeline.list().some(s=>s.id==='letters'&&s.enabled));
  // Minimal world: unrelated economy/chronology globals are intentionally inert.
  c.processBiannian??=()=>{};c.updateProvinceEconomy??=()=>{};
  c.StateCouplingSystem??={processCouplings(){},updateSnapshot(){}};
  c.OffendGroupsSystem??={applyDecay(){}};
  c.AutoReboundSystem??={applyRebounds(){},checkReforms(){}};
}
async function delivered(kind,hooks={}){
  const w=await prepared(),{c,game:g,B,db,id}=w;
  const days=kind==='early'?2:['long-gap','wrong-marker'].includes(kind)?45:30;
  installNative(w,days);
  let replyCalls=0,routeChecks=0;
  const priorRouteCheck=c._ltCalcInterceptRate;
  c._ltCalcInterceptRate=(...args)=>{routeChecks++;return priorRouteCheck(...args);};
  const nativeReply=c._generateLetterReply;
  c._generateLetterReply=(l)=>{replyCalls++;return nativeReply(l);};
  const privateCase=kind.startsWith('private-');
  const run=(report=false)=>{
    const pair=scripted(c,{});
    w.hook(report?withTransitReview():(conv,opt)=>{
      if(privateCase&&g.turn>1){
        const wire=JSON.stringify(conv);
        assert(!wire.includes(id));assert(!wire.includes('令联络人核查乡学账册'));
        assert(!wire.includes('reportEdictInTransit'));
      }
      return pair.judge(conv,opt);
    });
    return B.run(B.request().ticket);
  };
  assert.equal((await run(kind==='reported')).state,'committed',w.errors.join('\n'));
  assert.equal(g.turn,2);assert.equal(c.getCurrentGameDay(),days);
  assert.equal(g.letters.length,1);assert.equal(g.letters[0].status,'traveling');
  const departed=copy(g.letters[0]),past=copy(g._edictTracker[0].outcomes[0]);
  const damagedMark=['missing-marker','wrong-marker','mixed-marker','private-missing','private-mixed','private-ink-missing'].includes(kind);
  const held=damagedMark||privateCase;
  const ordinaryLetter=['ordinary-alongside','mixed-marker','private-mixed'].includes(kind);
  const shouldArrive=!held&&kind!=='early'&&kind!=='changed'&&kind!=='recalled'&&kind!=='alias';
  if(damagedMark&&kind!=='wrong-marker')delete g.letters[0]._refereeDispatch;
  if(privateCase){
    if(kind==='private-ink-missing')g.qijuHistory.find(q=>q._edictRef===id).visibility='private';
    else g.edicts.find(e=>e.id===id).visibility='private';
    if(kind==='private-marked')c.P.conf.gameMode='strict_hist';
  }
  if(kind==='wrong-marker'){
    g.letters[0]._refereeDispatch='not-this-campaign';
    c.P.conf.gameMode='strict_hist';
  }
  if(kind==='changed')g.letters[0]._deliveryDay++;
  if(ordinaryLetter)g.letters.push({...departed,id:'ordinary-out',_refereeDispatch:undefined,_edictId:undefined,
    content:'一般公务书札。'});
  if(kind==='recalled')g.letters[0].status='recalled';
  if(kind==='alias')g._edictTracker.push({id:'unrelated',_letterIds:[departed.id]});
  const disk=[...w.worldBooks.backings.values()][0];
  if(kind==='abort'||hooks.beforeCommit)disk.options.holdWrites=true;
  const work=run();
  if(kind==='abort'||hooks.beforeCommit){
    const next=async()=>{
      const end=Date.now()+4000;
      while(Date.now()<end){
        const tx=disk.transactions.find(t=>t.mode==='readwrite'&&!t.aborted&&!t.finished);
        if(tx)return tx;
        await tick();
      }
      throw Error(w.errors.join('\n')||'native write not reached');
    };
    (await next()).complete();const canonical=await next();
    assert.equal(g.letters[0].status,'delivered');
    hooks.beforeCommit?.(w);
    disk.options.holdWrites=false;
    if(kind==='abort')canonical.abort();else canonical.complete();
  }
  const result=await work;
  assert.equal(result.state,kind==='abort'?'rolled-back':'committed',w.errors.join('\n'));
  if(kind==='abort'){
    assert.deepEqual(copy(g.letters[0]),departed);
    for(const key of ['slot_0','autosave'])assert.deepEqual(copy((await db.api.load(key)).gameState.GM.letters[0]),departed);
  }else if(shouldArrive){
    for(const key of ['slot_0','autosave']){
      const saved=(await db.api.load(key)).gameState.GM,t=saved._edictTracker.find(x=>x.id===id),l=saved.letters[0];
      assert.equal(l.status,'delivered');assert.equal(l._deliveryDay,departed._deliveryDay);assert.equal(l.reply,'');
      assert.equal(t.status,'pending');assert.equal(t.progressPercent,0);assert.equal(t.assignee,'');
      assert.deepEqual(copy(t.outcomes[0]),past);
      assert.equal(t.outcomes[1].source,'official-courier-arrival');assert.equal(t.outcomes[1].turn,2);
      assert.match(t.outcomes[1].feedback,/已送达。未取得承办回报/);
      assert(t.outcomes[1].feedback.includes('日序 '+days));
      assert.deepEqual(copy(t.outcomes[1].effects),[]);
      assert(!JSON.stringify(saved._aiMemory).includes(id));
    }
    if(hooks.committed)await hooks.committed(w);
    assert.equal((await run()).state,'committed',w.errors.join('\n'));
    assert.equal(g.letters.length,kind==='ordinary-alongside'?2:1);assert.equal(g.letters[0].status,'delivered');assert.equal(g.letters[0].reply,'');
    assert.equal(g._edictTracker[0].outcomes.filter(r=>r.source==='official-courier-arrival').length,1);
  }else{
    assert.equal(g.letters[0].status,kind==='recalled'?'recalled':'traveling');
    assert(g._edictTracker[0].outcomes.every(r=>r.source!=='official-courier-arrival'));
    if(held){
      assert.equal(c._ltPlayerRoute(g)(g.letters[0]),'out','owner can still inspect the original outgoing letter');
      assert.equal(g._edictTracker[0].status,'pending');
      for(const key of ['autosave','slot_0']){
        const saved=(await db.api.load(key)).gameState.GM;
        const letter=saved.letters.find(l=>l.id===departed.id);
        assert.equal(letter.status,'traveling');
        assert.equal(letter.reply,'');assert.equal(letter._deliveryDay,departed._deliveryDay);
        assert.equal(letter._refereeDispatch,kind==='wrong-marker'?'not-this-campaign':kind==='private-marked'?departed._refereeDispatch:undefined);
        assert(saved._edictTracker[0].outcomes.every(r=>r.source!=='official-courier-arrival'));
        if(privateCase){
          const book=kind==='private-ink-missing'?saved.qijuHistory.find(q=>q._edictRef===id):saved.edicts.find(e=>e.id===id);
          assert.equal(book.visibility,'private'); // No re-publication or replacement stamp.
          for(const surface of [saved.shijiHistory,saved._aiMemory,saved.evtLog])
            assert(!JSON.stringify(surface||[]).includes('令联络人核查乡学账册'));
        }
      }
    }
  }
  if(kind==='early'){
    while(c.getCurrentGameDay()<departed._deliveryDay){
      assert.equal((await run()).state,'committed',w.errors.join('\n'));
      assert.equal(g.letters[0].status,'traveling');
    }
    assert.equal((await run()).state,'committed',w.errors.join('\n'));
    assert.equal(g.letters[0].status,'delivered');
  }
  if(kind==='wrong-marker'||kind==='private-marked')assert.equal(routeChecks,0,'an unverified original must not acquire a legacy route outcome either');
  assert.equal(replyCalls,ordinaryLetter?1:0,'only the ordinary unrelated letter gets its old reply');
  assert.equal(w.online(),0);
  return w;
}
if(require.main===module)(async()=>{
  for(const kind of ['ok','reported','long-gap','early','changed','alias','recalled','ordinary-alongside','abort','missing-marker','wrong-marker','mixed-marker','private-missing','private-mixed','private-ink-missing','private-marked'])await delivered(kind);
  console.log('PASS native due-letter step records one actual scoped official delivery without reply/execution; premature or damaged couriers stay unverified and save abort rolls back');
})().catch(e=>{console.error(e);process.exitCode=1;});

module.exports={delivered,installNative};
