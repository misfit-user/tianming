'use strict';
const assert=require('node:assert/strict');
const {setup}=require('./smoke-referee-intake');
const c=setup(),H=c.TM.Referee.PublicHistory;
const sentinel='〔r2〕受限甲帐演示文字：验收标志仅在受权原卷可见。';
const ordinary={id:'normal',turn:9,year:839,generatedBy:'endturn.sc1d',shizhengji:'正常旧政记'};
const ordinaryOnSameTurn={id:'normal-same',turn:10,content:'同轮正式公开奏章'};
const stale={id:'former-trial',turn:10,time:'九月',generatedBy:H.tag,shizhengji:sentinel,zhengwen:sentinel,
  shilu:sentinel,turnSummary:sentinel,html:'<p>'+sentinel+'</p>',refereeReceipts:[{receipt:'r2',actionId:'old:locked'}]};
const openAnnual={content:'往年正常编成',afterword:'往年按语',read:true,generatedAt:1};
const affected={content:'受这年来源派生的旧页，即便没有逐字复述',afterword:'旧按语',read:true,generatedAt:2};
const anotherAnnual={content:'另年普通篇',afterword:'公开篇',read:false,generatedAt:3};
const g={
  shijiHistory:[ordinary,stale],
  qijuHistory:[ordinaryOnSameTurn,{id:'old-qiju',turn:10,generatedBy:'endturn.finalize',zhengwen:sentinel}],
  _yearlyDigest:[{turn:9,year:839,summary:'正常旧政记'},{turn:10,year:840,summary:sentinel}],
  _savedYearlyDigest:[{turn:10,year:840,summary:sentinel}],
  _chronicle:[{turn:10,type:'邸报',text:sentinel},ordinaryOnSameTurn],
  _savedChronicle:[{turn:10,type:'邸报',text:sentinel}],
  _chronicleSysState:{
    monthDrafts:{9:{turn:9,year:839,summary:'正常旧政记'},10:{turn:10,year:840,summary:sentinel,narrative:sentinel}},
    yearChronicles:{839:openAnnual,840:affected,841:anotherAnnual},yearBases:{839:{kept:true},840:{inherited:true}}
  },
  _memoryArchiveFull:[{turn:10,text:sentinel},{turn:9,text:'正常旧政记'}],
  _memoryLayers:{L2:[{body:'查询缓存',sourceRefs:[{type:'shijiHistory',id:'former-trial'}]}]},
  _npcActionState:{receipts:{secret:{exact:'Original authority ledger is not altered'}}}
};
H.cleanIncoming(g);
assert.equal(g.shijiHistory[0],ordinary);
assert.equal(g.qijuHistory[0],ordinaryOnSameTurn);
assert.equal(g._chronicleSysState.yearChronicles[839],openAnnual);
assert.equal(g._chronicleSysState.yearChronicles[841],anotherAnnual);
assert.equal(g._chronicleSysState.yearBases[839].kept,true);
assert.equal(g._chronicleSysState.yearBases[840],undefined);
assert.equal(g.shijiHistory[1].shizhengji,H.text);
assert.equal(g.qijuHistory[1].zhengwen,H.text);
assert.equal(g._savedChronicle[0].text,H.text);assert.equal(g._chronicle[1],ordinaryOnSameTurn);
assert.equal(g._memoryLayers.L2.length,0);
assert.equal(g._chronicleSysState.yearChronicles[840].refereeHistory,H.copyTag);
assert.equal(H.blockedYear(g,840),true);
assert.equal(H.blockedYear(g,839),false);
assert.equal(H.blockedYear(g,841),false);
assert(!JSON.stringify(g).includes(sentinel));assert(!JSON.stringify(g).includes('old:locked'));
assert.equal(g._npcActionState.receipts.secret.exact,'Original authority ledger is not altered');
const saved=JSON.stringify(g);H.cleanIncoming(g);assert.equal(JSON.stringify(g),saved);
const empty={
 shijiHistory:[{turn:4,generatedBy:H.tag,shizhengji:'旧空卷未列任何回执',refereeReceipts:[]}],
 _chronicleSysState:{yearChronicles:{839:openAnnual},yearBases:{839:{kept:true}},monthDrafts:{}}
};
H.cleanIncoming(empty);
assert.equal(empty._chronicleSysState.yearChronicles[839],openAnnual);
assert.equal(empty._refereeRestrictedAnnual,undefined);
assert.equal(H.publicTurn(stale).html,'<p>'+H.text+'</p>');
assert.equal(H.publicTurn(ordinary),ordinary);
console.log('PASS neutral public trial history, legacy source mirrors, retrieval and proven annual cache without rewriting older ordinary history');

// Both activity views suppress a matching custody action, even when only the
// durable disposition survives, and keep ordinary NPC actions untouched.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const canary={actionId:'removed-original:0',actor:'受限示意',action:'受限示意',turn:10};
const normalAction={actionId:'ordinary:0',actor:'原普通',action:'原常事',turn:10};
const world={turn:10,_npcActionLedger:[canary,normalAction],_npcActionState:{
  politicalPending:[],refereeDispositions:{'removed-original':[]}
}};
const folio={innerHTML:''},main={innerHTML:''};
const w={GM:world,TM:c.TM};
const doc={getElementById:id=>id==='tm-zhi-overlay'?{querySelector:s=>
  ({'#tm-zhi-main':main,'#tm-zhi-folio':folio})[s]||null}:null};
const viewContext={window:w,GM:world,TM:c.TM,document:doc,setInterval:()=>1,clearInterval(){}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../tm-renwu-tuzhi.js'),'utf8'),viewContext);
w.TMZhi.setDtWin(6);
assert.match(main.innerHTML,/原普通/);
assert.doesNotMatch(main.innerHTML,/受限示意/);
assert.match(folio.innerHTML,/1 桩/);
assert.deepEqual(world._npcActionLedger,[canary,normalAction]);
async function agedAnnualSources(restrictedTurn){
  const game=setup(),g=game.GM,history=game.TM.Referee.PublicHistory;
  const annualSource='〔r2〕跨年原卷限知验收标志。',paraphrase='仅旧年稿使用的转述验收标志。';
  const checkpts=[];
  Object.assign(game.P,{time:{startYear:839,startMonth:1,startDay:1,daysPerTurn:30},
    conf:{chronicleKeep:1},ai:{key:'fixed-annual'}});
  Object.assign(g,{_campaignId:'trial-aged-monthly',_timelineId:'trial-aged-timeline',
    shijiHistory:[{id:'old-trial-turn',turn:restrictedTurn,shizhengji:annualSource,generatedBy:history.tag,
      refereeReceipts:[{receipt:'r2',actionId:'old-hidden:0'}]}]});
  Object.assign(game,{_getDaysPerTurn:()=>30,findScenarioById:()=>null,_dbg(){},
    _getCharRange:()=>[1,100],_charRangeText:()=>'',_charRangeScaled:()=>'',extractJSON:JSON.parse,
    callAI:async prompt=>JSON.stringify({chronicle:prompt.includes(annualSource)?paraphrase:'另年普通编年保持原文。',
      afterword:'原赞曰。'}),
    TM_SaveDB:{async saveChronicleRecord(rec){checkpts.push(structuredClone(rec));return true;},
      async listChronicleRecords(){return structuredClone(checkpts);}}
  });
  g.turn=1;delete g._tmTime;
  game.load('tm-sim-time.js');game.load('tm-time-utils.js');game.load('tm-chronicle-system.js');
  const clock=game.TM.SimTime;
  clock.ensure(g);
  for(let t=1;t<=26;t++){
    g.turn=t;
    game.ChronicleSystem.addMonthDraft(t,t===restrictedTurn?annualSource:'另回合公开起居。','');
    const year=game.TimeUtils.turnToDate(t).year;
    if(year!==game.TimeUtils.turnToDate(t+1).year)
      assert.equal((await game.ChronicleSystem._tryGenerateYearChronicle(year)).ok,true);
    assert.equal(clock.commit(g,clock.prepare(g)).ok,true);
    g.turn=t+1;
  }
  assert.equal(g._chronicleSysState.monthDrafts[restrictedTurn],undefined);
  const annual=game.ChronicleSystem.getYearChronicle(839),peer=game.ChronicleSystem.getYearChronicle(840);
  assert.equal(annual.content,paraphrase);
  assert.equal(g._chronicleSysState.yearBases[839].sourceTurn,13);
  assert.equal(checkpts[0].historyBasisHash,g._chronicleSysState.yearBases[839].historyBasisHash);
  const foreign=structuredClone(g);
  foreign._chronicleSysState.yearBases[839].year=838;
  const incomingP=structuredClone(game.P);
  // The incoming archive must not borrow the currently loaded world's clock.
  game.P.time.startYear=1300;
  assert.equal(game.TimeUtils.exactSavedTurnDate(g,incomingP,restrictedTurn).year,839);
  history.cleanIncoming(foreign,incomingP);
  assert.equal(history.blockedYear(foreign,839),false,'a malformed unrelated year link is not provenance');
  if(restrictedTurn===2){
    const approximate=structuredClone(g);
    approximate._tmTime.legacy.throughTurn=3;
    history.cleanIncoming(approximate,incomingP);
    assert.equal(history.blockedYear(approximate,839),false,'unknown early clock is not guessed');
    const crossed=structuredClone(g);
    crossed._startYear=840;
    history.cleanIncoming(crossed,incomingP);
    assert.equal(history.blockedYear(crossed,839),false,'contradictory scenario origin is not guessed');
    const unrelated=structuredClone(g);
    unrelated._chronicleSysState.monthDrafts[2]={turn:2,year:839,summary:'正常但不同的来稿'};
    history.cleanIncoming(unrelated,incomingP);
    assert.equal(history.blockedYear(unrelated,839),false,'contradictory original monthly source does not corroborate');
  }
  game.P.time.startYear=839;
  history.cleanIncoming(g,incomingP);
  assert.equal(history.blockedYear(g,839),true);
  assert.equal(history.blockedYear(g,840),false);
  assert.equal(game.ChronicleSystem.getYearChronicle(840),peer);
  assert.doesNotMatch(game.ChronicleSystem.getYearChronicle(839).content,/转述验收标志/);
  assert.equal(g._chronicleSysState.yearBases[839],undefined);
  assert.equal((await game.ChronicleSystem.hydrateDurableRecords()).ok,true);
  assert.doesNotMatch(game.ChronicleSystem.getYearChronicle(839).content,/转述验收标志/);
  assert.equal(game.ChronicleSystem.getYearChronicle(840),peer);
  console.log('PASS actual annual generation, rolling monthly aging and later sidecar hydration isolate only the corroborated older year');
}
(async()=>{
  global.window=w;
  try{
    const {dongtai}=await import('../ui/adapter/social.js');
    assert.deepEqual(dongtai().map(x=>x.actor),['原普通']);
    assert.deepEqual(world._npcActionLedger,[canary,normalAction]);
    console.log('PASS original modern and legacy activity views use the same narrow public projection');
    await agedAnnualSources(13);
    await agedAnnualSources(2);
  }finally{delete global.window;}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
