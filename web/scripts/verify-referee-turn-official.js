
'use strict';
// One official game per process. Only network replies and browser services absent in the VM are fixtures.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const B=require('./smoke-start-game-data-integrity');
const {fixture}=require('./lib-storage-read-deadlines');
const copy=x=>JSON.parse(JSON.stringify(x));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function answer(text,calls=[]){return{ok:true,text,assistant:{role:'assistant',text,toolCalls:calls},stop:calls.length?'tool_use':'end_turn'};}
function scripted(c,{source,tool,story='good',rejectFacet=false,own=false,audit=null}){
  let queue,serial=0,storyCalls=0,writes=0,audits=0,auditReceipt,decisionClose,wasDecisionClose=false;
  const judge=(conv,opt)=>{
    if(opt.id==='referee-transfer-audit'||opt.id==='referee-office-audit'){
      const p=JSON.parse(conv.messages[0].text),l=p.ledger,wants=audit?.answers?.[audits++]??'accept';
      const expected=tool==='transferPublic'?'referee-transfer-audit':tool==='fillVacancy'?'referee-office-audit':'';
      assert(own&&opt.id===expected&&decisionClose,'unexpected authority for a second audit');
      assert.equal(conv.tools.length,0);assert.equal(conv.messages.length,1);
      assert.equal(p.receipt,auditReceipt);assert.equal(p.claim,decisionClose.account);
      if(tool==='transferPublic'){
        assert.equal(l.currency,'银');assert.equal(l.out.amount,l.paid);assert.equal(l.in.amount,l.paid);
        assert.notEqual(l.out.account,l.in.account);
      }else{
        assert.equal(l.before,'实缺');assert.equal(l.after,'已任一员');
        assert.ok(l.office&&l.holder);
      }
      audit?.check?.(p);
      return answer(JSON.stringify({accept:wants!=='deny',receipt:wants==='wrong'?'r999':auditReceipt}));
    }
    if(opt.id==='referee-chronicle'){
      console.log('offline chronicle received',story);
      storyCalls++;
      assert.equal(conv.tools.length,0);
      const input=JSON.parse(conv.messages[0].text);
      assert.deepEqual(Object.keys(input),['turn','rows']);
      assert(!conv.system.includes(source));
      assert.equal(input.rows.length,own?1:0);
      return answer(JSON.stringify({order:story==='bad'?['fabricated-ref']:input.rows.map(x=>x.id),style:'annal'}));
    }
    assert.equal(opt.id,'referee-turn');
    if(!queue){
      console.log('offline judge received original docket');
      const raw=conv.messages[0].text;
      const cases=Array.from(raw.matchAll(/^- (p\/\S+?)「([^\n]+?)」〔/gm),m=>[m[1],m[2]]);
      assert.equal(cases.filter(([id])=>id.includes('/facet/')).length,5,raw);
      queue=[];
      const decide=cases.filter(([id])=>id.includes('/decision/'));
      assert.equal(decide.length,tool?1:0,raw);
      for(const [matter] of decide){
        assert.ok(matter.endsWith(encodeURIComponent(source)),matter);
        queue.push(['inspectMatter',{matter}],[tool,{matter,source}],['@close',{matter}]);
      }
      const remaining=cases.filter(([id])=>!id.includes('/facet/')&&!id.includes('/decision/'));
      for(const [matter] of remaining)queue.push(['deferMatter',{matter,reason:'此件无已核原写主，留给复核'}]);
      for(const [matter,title] of cases.filter(([id])=>id.includes('/facet/'))){
        const changed=tool==='transferPublic'&&matter.endsWith('facet%3A2')||
          tool==='fillVacancy'&&matter.endsWith('facet%3A4');
        queue.push(['@facet',{matter,changed,title}]);
      }
    }
    const last=conv.messages.at(-1);
    const prior=last.role==='tool'?last.results[0]:null;
    if(prior){
      if(prior.name===tool){
        assert(!prior.isError,prior.content);
        assert.match(prior.content,/·已落/);
        const lines=prior.content.split('\n');
        assert.equal(lines.length,2,prior.content);
        assert.ok(lines[0].endsWith('（行动号 '+source+':0）'),prior.content);
        assert.equal(lines[1],'记在 p/'+c.GM.turn+'/decision/'+encodeURIComponent(source)+'「登记决定待核」下。');
        auditReceipt=prior.content.match(/^【回执 (r[1-9][0-9]*)/)?.[1];
        assert(auditReceipt);
        writes++;
      }else if(prior.name==='closeMatter'&&prior.isError&&wasDecisionClose&&audit&&/原实账回执或核账范围已变/.test(prior.content)){
        queue=[];
      }else if(prior.name==='closeMatter'&&prior.isError&&wasDecisionClose&&audit&&/独立核账/.test(prior.content)){
        if(!/不得封盘/.test(prior.content))queue.unshift(['closeMatter',{...decisionClose}]);
        else queue=[];
      }else if(prior.name==='closeMatter'&&rejectFacet&&prior.isError){
        rejectFacet=false;queue.unshift(['closeMatter',{matter:previousFacet,account:'本面以实账为准：r2'}]);
      }else assert(!prior.isError,prior.content);
    }
    if(queue.length===0)return answer('按回执已经办完，收工。');
    let [name,input]=queue.shift();
    if(name==='@close'){
      assert.equal(prior.name,tool);
      const body=prior.content.slice(prior.content.indexOf('】')+1);
      name='closeMatter';
      input.account=body.slice(0,body.lastIndexOf('（行动号 '));
      decisionClose={...input};
    }
    if(name==='@facet'){
      name='closeMatter';
      const {matter,changed}=input; if(changed)previousFacet=matter;
      input={matter,account:changed&&!rejectFacet?'本面以实账为准：r2':'本期无事，因本面未见可核新账'};
    }
    wasDecisionClose=name==='closeMatter'&&input.matter.includes('/decision/');
    return answer('',[{name,input,id:'offline-'+(++serial)}]);
  };
  let previousFacet;
  return {judge:(...args)=>{try{return judge(...args);}catch(e){console.error(e.stack);throw e;}},
    storyCalls:()=>storyCalls,writes:()=>writes};
}
// The generic modal runs production markup, focus and click registration.
// Only the innerHTML-created button (not materialized by the headless DOM) needs a node.
function mountGenericModalButton(c){
  const doc=c.document,create=doc.createElement,rendered=[];
  doc.createElement=function(tag){
    const node=create.call(this,tag);
    if(String(tag).toLowerCase()!=='div')return node;
    const query=node.querySelector;
    let save=null;
    node.querySelector=function(selector){
      if(selector==='#gm-save-btn'&&node.id==='gm-overlay'&&node.innerHTML.includes('id="gm-save-btn"')){
        if(!save){
          save=create.call(doc,'button');save.id='gm-save-btn';
          rendered.push(node);
        }
        return save;
      }
      return query.call(this,selector);
    };
    return node;
  };
  return rendered;
}
async function run(money,fixtureQuota){
  const sid=money?'sc-tang840-840':'sc-jianyan1-1127-shaosong';
  const storage=fixture(),c=B.loadGame(sid,storage.c),R=c.TM.Referee;
  const modals=money?[]:mountGenericModalButton(c);
  const songEvent='rh_che_jia_nanxing';
  c.P.ai.key='';
  c.fetch=async()=>{throw Error('no network in referee fixture');};
  try{
    const dir=path.join(__dirname,'../../scenarios'),prefix=money?'晚唐':'绍宋';
    const src=fs.readdirSync(dir).find(x=>x.startsWith(prefix)&&x.endsWith('（官方）.json'));
    const sc=JSON.parse(fs.readFileSync(path.join(dir,src),'utf8'));
    assert.equal(sc.id,sid);
    if(money&&fixtureQuota!==null){
      // Assign only the fixture quota through the original scenario book,
      // explicitly including zero; stocks, bindings and the source file are intact.
      const cells=[];
      function locate(list){
        for(const x of list||[]){
          if(x.id==='魏州')cells.push(x);
          for(const k of ['divisions','children','subRegions'])if(Array.isArray(x[k]))locate(x[k]);
        }
      }
      locate(sc.adminHierarchy['唐·魏博镇'].divisions);
      assert.equal(cells.length,1);
      assert.equal(cells[0].publicTreasuryInit.quotaMoney,undefined);
      cells[0].publicTreasuryInit.quotaMoney=fixtureQuota;
    }
    await c.TM_SaveDB.open(); // Wait for the actual open callback before the heavy official start.
    const official=c.findScenarioById(sid);
    assert.ok(official);
    // This VM has no script loader or network; give the original loader the complete pinned official JSON.
    Object.assign(official,sc,{map:sc.map||sc.mapData,mapData:sc.mapData||sc.map});
    delete official._lazyOfficial;
    delete official._officialRef;
    assert.equal(await c.TMOfficialScenarioLoader.ensure(sid),official);
    c.doActualStart(sid);
    for(let i=0;i<180&&!c.__entered;i++)await wait(30);
    assert.ok(c.__entered&&c.GM.sid===sid,JSON.stringify({entered:c.__entered,sid:c.GM.sid}));
    c.P.ai.key='offline-only';
    assert.equal(c.TM.Clock.getState(c.GM).enabled,false);
    assert.equal(c.TM.Endturn.ModeContract.selectedMode(c.P),'llm');
    let rawCalls=0,legacy=0;
    c._endTurn_aiInfer=async()=>{legacy++;throw Error('legacy infer in private trial');};
    c.TM.Endturn.AgentMode.run=async()=>{legacy++;throw Error('agent in private trial');};
    const org=money?'唐·魏博镇':'fac_jin',actorId=money?'char-eee274437a62':'char_jianyan1_53';
    const actingPositionId=money?'office-4fbc37fa0e19':'political-office:fac_jin:council:0';
    const action=money?{type:'fiscal_policy',fromAccount:'region:魏州',toAccount:'region:博州',amounts:{money:1},purpose:'本镇仓司周转',actingPositionId}:
      {type:'office_change',kind:'appoint',targetId:'char_jianyan1_60',actingPositionId};
    const source='official:referee8:1',id=source+':0',tool=money?'transferPublic':'fillVacancy';
    c.callAI=async()=>{
      rawCalls++;
      if(rawCalls!==1)return '[]'; // fallible auxiliary model entrypoints are still offline
      if(!money)action.positionId=c.TM.OfficeHolderState.positions(c.GM,{organizationId:org}).find(r=>r.pos.name.startsWith('国论忽鲁')).pos.id;
      return JSON.stringify({actions:[action]});
    };
    const packet=()=>c.GM._npcActionState.politicalPending.find(x=>x.sourceId===source);
    const saved=async()=>{const x=await c.TM_SaveDB.load('autosave');console.log('original autosave read',x?.gameState?.GM?.turn);return x?.gameState;};
    const reload=async(s)=>{console.log('original reload from',s.GM.turn);await c.fullLoadGame({gameState:s},{source:'referee-turn-official-smoke'});console.log('original reload complete',c.GM.turn);c.P.ai.key='offline-only';};
    const faction=c.GM.facs.find(x=>x.id===org||x.name===org);
    assert.ok(faction,JSON.stringify(c.GM.facs.map(x=>[x.id,x.name])));
    console.log(sid,'official entered',c.GM.turn,'factions',c.GM.facs.length);
    const plan=await R.Pending.planForTrial(faction.name,{actorId,actingPositionId,sourceId:source,maxAttempts:1});
    assert.equal(plan.queued,true,JSON.stringify(plan));
    assert.equal(plan.trialOwner,source);
    assert.equal(plan.reviewReady,fixtureQuota!==0);
    if(fixtureQuota===0)assert.equal(packet()._reviewProof,undefined);
    else assert.ok(packet()._reviewProof);
    assert.ok(R.Pending.trialOwned(packet()));
    assert.ok(!R.Pending.view(source));
    const initial=c.GM.turn;
    async function advance(args,shouldWork){
      const m=scripted(c,{source,...args});c.callAIConversation=m.judge;
      console.log(sid,'start explicit trial',c.GM.turn,args.tool||'no due',args.story||'good');
      const result=await R.Turn.start();
      console.log(sid,'trial returned',result.state);
      assert.equal(result.state,shouldWork?'committed':'rolled-back',JSON.stringify({result,reason:c.GM._lastEndTurnRollback}));
      assert.equal(m.storyCalls(),1);
      assert.equal(m.writes(),args.tool?1:0);
      assert.equal(legacy,0);
      assert.equal(c.GM.busy,false);
      return result;
    }
    await advance({},true);
    assert.equal(c.GM.turn,initial+1);
    const q=()=>c.TM.PublicTreasury.getAccountView({game:c.GM,ref:action.fromAccount}).resources.money;
    if(money){
      assert.equal(q().quota,fixtureQuota);
      const acting=c.TM.OfficeHolderState.positions(c.GM,{positionId:actingPositionId});
      assert.equal(acting.length,1);
      assert.equal(acting[0].pos.treasuryBinding.allowUnbudgetedInternalTransfer,true,
        'an absent quota in the original scenario has explicit same-faction authority');
    }
    if(money&&fixtureQuota===0){
      assert(q().available>0);
      assert.equal(R.Pending.view(source),null);
      const bank=q().stock;
      const before=await saved();
      let calls=0;c.callAIConversation=async()=>{calls++;throw Error('a zero-quota case must stop before asking');};
      const denied=await R.Turn.start();
      assert.equal(denied.state,'rolled-back');assert.equal(calls,0);
      assert.equal(c.GM.turn,initial+1);assert.equal(q().stock,bank);assert.equal(packet().status,'waiting');
      assert.equal((await saved()).GM.turn,before.GM.turn);
      assert.equal(c.TM.PoliticalActions.flush(),0);
      assert.equal(packet().status,'waiting');assert.equal(q().stock,bank);
      console.log('PASS',sid,'官卷测试副本明确零额：即使原官位另有未设额公拨授权，也拒写且不改主存档');
      return;
    }
    assert.ok(R.Pending.view(source),JSON.stringify({status:packet()?.status,ready:packet()?.readyTurn,beforeReload:true}));
    let pre=await saved();
    assert.equal(pre.GM.turn,initial+1);
    assert.equal(pre.GM.shijiHistory[0].generatedBy,'endturn.referee-receipts');
    assert(!JSON.stringify(pre.GM.shijiHistory[0]).includes(source));
    assert.equal(pre.GM._npcActionState.politicalPending.find(p=>p.sourceId===source)._refereeCustody,'referee-turn/1');
    await reload(pre); pre=null;
    assert.ok(R.Pending.trialOwned(packet()));
    assert.ok(R.Pending.view(source),JSON.stringify({status:packet()?.status,ready:packet()?.readyTurn,afterReload:true}));
    const state=()=>money?[action.fromAccount,action.toAccount].map(ref=>c.TM.PublicTreasury.getAccountView({game:c.GM,ref}).resources.money.stock):
      c.TM.FactionOffices.seat(c.GM,{faction:{id:org},positionId:action.positionId}).seat.holders[0]?.appointmentId;
    const before=state();
    if(money){
      await advance({tool,story:'bad',rejectFacet:true},false);
      assert.equal(c.GM.turn,initial+1);
      assert.equal((await saved()).GM.turn,initial+1);
      assert.deepEqual(state(),before);
      assert.equal(packet().status,'waiting');
      assert.equal(c.TM.PoliticalActions.flush(),0);
      assert.deepEqual(state(),before);
      assert(!c.GM._npcActionState.receipts[JSON.stringify([id,'execute'])]);
      assert.equal(c.TM.Endturn.Validity.rollbackNarrative(),'');
    }
    await advance({tool,rejectFacet:true},true);
    assert.equal(c.GM.turn,initial+2);
    // Normal deterministic ticks can add independent deltas; the originating transfer receipt records its exact own move.
    const after=await saved();
    assert.equal(after.GM.turn,initial+2);
    if(!money){
      const event=after.GM.rigidHistoryEvents.find(e=>e.id===songEvent);
      assert.ok(event&&event.branches.length===3);
      assert.equal(after.GM.triggeredHistoryEvents[songEvent].turn,initial+2);
      const prompts=modals.filter(x=>x.innerHTML.includes("applyEventBranch('"+songEvent+"'"));
      assert.equal(prompts.length,1,'real original history modal displayed exactly once');
      assert.equal((prompts[0].innerHTML.match(new RegExp("applyEventBranch\\('"+songEvent+"'","g"))||[]).length,event.branches.length);
      assert.equal(prompts[0].querySelector('#gm-save-btn').onclick,null);
      assert.equal(after.GM.triggeredHistoryEvents[songEvent].branchApplied,undefined);
      const chosen=new Set(event.branches.map(branch=>event.name+'：'+branch.name));
      assert(!(after.GM.biannianItems||[]).some(row=>row.type==='history_event'&&chosen.has(row.title)),
        'the real choices were rendered, not made by the VM or referee');
    }
    const rows=after.GM._npcActionState.politicalPending.filter(p=>p.sourceId===source);
    assert.equal(rows.length,1);
    assert.equal(rows[0].status,'completed');
    assert.ok(R.Pending.trialOwned(rows[0]));
    assert.equal(rows[0].result.results[0].actionId,id);
    assert.equal(after.GM._npcActionState.receipts[JSON.stringify([id,'execute'])].result.actionId,id);
    assert.equal(after.GM.shijiHistory.at(-1).generatedBy,'endturn.referee-receipts');
    assert.ok(!JSON.stringify(after.GM.shijiHistory.at(-1)).includes(source),'foreign verified action is not revealed in the player story');
    await reload(after);
    if(!money)assert.equal(state(),id);
    if(money){
      const transfers=c.GM._publicTreasuryTransfers.filter(r=>r.id===id+':execute');
      assert.equal(transfers.length,1);
      assert.equal(transfers[0].result.paid.money,1);
      assert.deepEqual(copy(transfers[0].result.debits.map(x=>x.accountId)),[action.fromAccount]);
      assert.deepEqual(copy(transfers[0].result.credits.map(x=>x.accountId)),[action.toAccount]);
    }
    assert.equal(c.TM.PoliticalActions.flush(),0,'legacy must not process completed action again');
    assert(!R.Pending.view(source));
    assert.equal(c.GM.turn,initial+2);
    console.log('PASS',sid,'原计划→真实回合入期→正式存盘读盘→'+(money?'错误史官先回滚、原公库实拨':'原官册实任')+'→同号存盘与旧路防双办；仅模型响应为离线桩');
  }finally{B.stop();}
}
function main(money){
  const options=process.argv.slice(2);
  assert(options.length<=1&&(!options.length||money&&['--allowance','--zero-quota'].includes(options[0])));
  const quota=options[0]==='--allowance'?3:options[0]==='--zero-quota'?0:null;
  run(money,quota).then(()=>process.exit(0)).catch(e=>{console.error(e.stack);process.exit(1);});
}
if(require.main===module)main(true);
module.exports={main,scripted};
