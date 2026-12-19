'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const B=require('./smoke-start-game-data-integrity');
const {fixture}=require('./lib-storage-read-deadlines');
const {fixedAnswer}=require('./lib-referee-rehearsal-answer');
const {SONG_EVENT,SONG_CHOICE,officialRound,chooseSongCouncil}=require('./lib-referee-official-round');
const scenarios={tianqi:['sc-tianqi7-1627','天启'],tang:['sc-tang840-840','晚唐'],song:['sc-jianyan1-1127-shaosong','绍宋']};
const mode=process.argv[2]||'tang',bad=process.argv[3]==='bad-story';
assert(scenarios[mode]);
(async function verify(){
  const shelf=require('node:crypto').randomBytes(16).toString('hex');
  const [sid,prefix]=scenarios[mode],book=fixture(),c=B.loadGame(sid,book.c,{location:new URL('http://tm-referee-'+shelf+'.localhost:8372/index.html'),shelf}),R=c.TM.Referee;
  const S=R.Rehearsal;
  const council=mode==='song'?SONG_CHOICE:'';
  c.P.ai.key='';delete c.P.ai.secondary;
  const blocked={fetch:0,legacyAI:0,conversation:0};
  c.fetch=async()=>{blocked.fetch++;throw Error('no network in rehearsal fixture');};
  c.callAI=async()=>{blocked.legacyAI++;throw Error('must not use configured model');};
  c.callAIConversation=async()=>{blocked.conversation++;throw Error('must not use configured transport');};
  const src=path.resolve(__dirname,'../../scenarios');
  try{
    console.log('opening fresh isolated storage',sid);
    await c.TM_SaveDB.open();
    const original=c.findScenarioById(sid);
    assert(original);
    const sc=JSON.parse(fs.readFileSync(path.join(src,fs.readdirSync(src).find(x=>x.startsWith(prefix)&&x.endsWith('（官方）.json'))),'utf8'));
    assert.equal(sc.id,sid);
    Object.assign(original,sc,{map:sc.map||sc.mapData,mapData:sc.mapData||sc.map});
    delete original._lazyOfficial;delete original._officialRef;
    console.log('authenticating original bundled catalogue',sid);
    assert.equal(await c.TMOfficialScenarioLoader.ensure(sid),original,'original official loader installs the bundled character and faction catalogues');
    const source='test:rehearsal:official:'+mode;
    const cut=mode==='tang'?{
      tool:'transferPublic',org:'唐·魏博镇',actorId:'char-eee274437a62',actingPositionId:'office-4fbc37fa0e19',
      action:{type:'fiscal_policy',fromAccount:'region:魏州',toAccount:'region:博州',amounts:{money:1},purpose:'同镇仓司周转'}
    }:mode==='song'?{
      tool:'fillVacancy',org:'fac_jin',actorId:'char_jianyan1_53',actingPositionId:'political-office:fac_jin:council:0',
      action:{type:'office_change',kind:'appoint',targetId:'char_jianyan1_60'}
    }:null;
    let answers=0,commits=0,fixedPlanning=0,ordinary=0;
    c._endTurn_aiInfer=async()=>{ordinary++;throw Error('ordinary LLM is not part of this rehearsal');};
    c.TM.Endturn.AgentMode.run=async()=>{ordinary++;throw Error('Agent is not part of this rehearsal');};
    console.log('preparing empty rehearsal allowance',sid);
    const announced=await S.stage(sid,({turn})=>{
      const read=fixedAnswer(turn===2&&cut?{source,tool:cut.tool,badStory:bad}:{council:turn===3?council:''});
      return (conv,opt)=>{answers++;return read(conv,opt);};
    });
    assert(announced.ok,JSON.stringify(announced));
    const permit=await S.begin(sid);
    let entered=false;
    c.GameHooks.on('enterGame:after',()=>{entered=true;});
    assert(permit&&S.expect(permit));c._tmStartRequestEpoch=(c._tmStartRequestEpoch||0)+1;c.doActualStart(sid,c._tmStartRequestEpoch);
    for(let i=0;i<450&&!entered;i++)await new Promise(resolve=>setTimeout(resolve,30));
    assert(entered&&await S.bind(permit),JSON.stringify({entered,realEnterBegan:!!c.__entered,sid:c.GM?.sid,turn:c.GM?.turn,
      running:c.GM?.running,fresh:c.GM?._isFreshNewGame,clock:c.GM?.clock?.enabled,realSeat:!!R.Pending.playerSeat(c.GM),
      keyConfigured:!!c.P.ai?.key,campaign:!!c.GM?._campaignId,timeline:!!c.GM?._timelineId,
      isDesktop:!!c.tianming?.isDesktop,loopback:c.location?.hostname}));

    assert.equal(c.GM.turn,1);assert.equal(c.P.ai.key,'');
    assert.equal(c.TM.Clock.setSpeed(1).enabled,false);
    console.log('official game entered with an original active player',sid);
    if(cut){
      cut.action.actingPositionId=cut.actingPositionId;
      // Override only the fixture's old "have key?" predicate for one named
      // prerecorded proposal, not its authorization/write or any real credential.
      const gates=c.TM.FactionNpcSettings,originalEnabled=gates.isAiPrecisionEnabled;
      const planner=c.callAI;
      gates.isAiPrecisionEnabled=()=>true;
      c.callAI=async()=>{
        fixedPlanning++;
        if(mode==='song'){
          // Use the authoritative position ID after the real decideFor entry
          // has migrated its office catalogue. The pre-entry seat has no ID.
          const vacancies=c.TM.OfficeHolderState.positions(c.GM,{organizationId:cut.org}).filter(r=>r.pos.name.startsWith('国论忽鲁'));
          assert.equal(vacancies.length,1);
          assert(typeof vacancies[0].pos.id==='string'&&vacancies[0].pos.id);
          cut.action.positionId=vacancies[0].pos.id;
        }
        return JSON.stringify({actions:[cut.action]});
      };
      try{
        const reg=await R.Pending.planForTrial(cut.org,{actorId:cut.actorId,actingPositionId:cut.actingPositionId,sourceId:source,maxAttempts:1});
        assert(reg.reviewReady,JSON.stringify(reg));
      }finally{gates.isAiPrecisionEnabled=originalEnabled;c.callAI=planner;}
    }
    const execute=JSON.stringify([source+':0','execute']);
    let slots,day=c.TM.SimTime.now(c.GM);assert.equal(day,0);
    for(let t=1;t<4;t++){
      if(t===3&&council){
        const before=answers;const awaiting=S.request();
        assert.equal(awaiting.originalCouncil,'awaiting-choice');assert(!awaiting.ready&&!awaiting.ticket);
        chooseSongCouncil(c,S);
        assert.equal(answers,before);assert.equal(c.GM.turn,3);
        for(const row of await Promise.all(['autosave','slot_0'].map(id=>c.TM_SaveDB.load(id))))
          assert(!row.gameState.GM.triggeredHistoryEvents[SONG_EVENT].refereeCouncil.decision,'the drawn choice did not seal a turn');
      }
      console.log('adjudicating original period',sid,t);
      const a=S.request();assert(a.ready,JSON.stringify(a));
      const r=await S.run(a.ticket,{onCommitted:turn=>{assert.equal(turn,t+1);commits++;}});
      assert.equal((await S.run(a.ticket)).state,'blocked','confirmation is single-use');
      slots=await Promise.all(['autosave','slot_0'].map(id=>c.TM_SaveDB.load(id)));
      if(bad&&t===2&&cut){
        assert.equal(r.state,'rolled-back');
        for(const slot of slots){
          const g=slot.gameState.GM;
          assert.equal(g.turn,2);
          assert(!g._npcActionState.receipts[execute]);
          assert.equal(g._npcActionState.politicalPending.find(x=>x.sourceId===source).status,'waiting');
        }
        assert.equal(c.GM.turn,2);assert.equal(commits,1);
        assert(!S.state().ready);
        assert.equal(c.TM.PoliticalActions.flush(),0);
        console.log('PASS official rehearsal: rejected history rolls back real act and leaves both originals unchanged',sid);
        return;
      }
      assert.equal(r.state,'committed',JSON.stringify({r,last:c.GM._lastEndTurnRollback}));
      const checked=officialRound(...slots,{turn:t,fromDay:day,council});
      day=checked.day;assert.equal(c.TM.SimTime.now(c.GM),day);
      console.log('official paired save verified',sid,t,'day',day);
      for(const slot of slots){
        const g=slot.gameState.GM;
        assert.equal(g.turn,t+1);
        assert.equal(g.shijiHistory.filter(x=>x.generatedBy===R.PublicHistory.tag).length,t);
        assert.equal(g.shijiHistory.at(-1).shizhengji,R.PublicHistory.text);
        assert(!JSON.stringify(g.shijiHistory.at(-1)).includes(source));
        if(cut&&t>=2){
          const result=g._npcActionState.receipts[execute].result;
          assert.equal(result.actionId,source+':0');
          assert.equal(g._npcActionState.politicalPending.find(x=>x.sourceId===source).status,'completed');
          if(mode==='tang')assert.equal(g._publicTreasuryTransfers.filter(x=>x.id===source+':0:execute').length,1);
          else assert.equal(c.TM.FactionOffices.seat(g,{faction:{id:cut.org},positionId:cut.action.positionId}).seat.holders[0].appointmentId,source+':0');
        }
      }
    }
    assert.equal(c.P.ai.key,'');assert.equal(ordinary,0);assert.equal(commits,3);assert(answers>3);
    assert.equal(fixedPlanning,cut?1:0);
    assert.deepEqual(blocked,{fetch:0,legacyAI:0,conversation:0});
    const ticket=S.request().ticket;
    await c.fullLoadGame({gameState:slots[0].gameState},{source:'closed-rehearsal-fixture'});
    S.changed();
    assert.equal(c.GM.turn,4);assert.equal(S.isWorld(),false);
    assert.equal((await S.run(ticket)).state,'blocked');
    assert.equal(c.TM.PoliticalActions.flush(),0);
    console.log('PASS official three-round rehearsal: original entry, exact action/receipt, neutral history, mirrored saves and reload revokes',sid,JSON.stringify({day,answers,blocked}));
  }finally{B.stop();}
})().then(()=>process.exit(0),e=>{console.error(e.stack);process.exit(1);});
