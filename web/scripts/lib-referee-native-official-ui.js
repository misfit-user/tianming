'use strict';
// Offline DOM ports for the ordinary native clock. This does not emulate map
// rendering, install assets, contact another computer or send a real request.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const start=require('./smoke-start-game-data-integrity'),{fixture}=require('./lib-storage-read-deadlines');
const {openFirstTitle}=require('./smoke-configured-clock-opening'),{openNormalDesk}=require('./smoke-referee-turn-wire');
const {text}=require('./smoke-referee-native-edict-archive');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const target='https://offline.invalid/v1/chat/completions',label='确认联网试办本回合';
const offlineAssets=new Set(['onnx-community/Qwen3-Embedding-0.6B-ONNX','Xenova/bge-base-zh-v1.5','Xenova/bge-small-zh-v1.5']
  .map(name=>'http://localhost/vendor/models/'+name+'/config.json'));
const packet=(content,tool_calls=[])=>new Response(JSON.stringify({choices:[{message:{content,tool_calls},
  finish_reason:tool_calls.length?'tool_calls':'stop'}]}),{headers:{'content-type':'application/json'}});
const coords=row=>[row?.gameState.GM.turn,row?.gameState.GM._tmTime.currentDay,row?.gameState.GM.clock.lastInferenceDay,
  row?.gameState.GM.clock.inferenceSeq,row?.gameState.GM.clock.monthlySeq];
function neutralJudge({turn,tools,messages}){
  if(!tools.length){
    assert.deepEqual(JSON.parse(messages[0].content),{turn,rows:[]},'the story channel receives no private or invented facts');
    return packet(JSON.stringify({style:'annal',order:[]}));
  }
  assert.deepEqual(tools.map(x=>x.function.name),['closeMatter']);
  const used=messages.filter(m=>m.role==='assistant').flatMap(m=>(m.tool_calls||[]).map(call=>JSON.parse(call.function.arguments).matter));
  const matter=Array.from({length:5},(_,i)=>'p/'+turn+'/facet/day-'+i).find(id=>!used.includes(id));
  return matter?packet('',[{id:'fixed-official-face-'+used.length,type:'function',function:{name:'closeMatter',
    arguments:JSON.stringify({matter,account:'本面只核日窗，不追加政务事实'})}}]):packet('本窗已核。');
}
async function bootOfficial(file,expected){
  const author=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../scenarios',file),'utf8'));
  const disk=fixture({promptWriteReads:true}),snap=fixture();
  const indexedDB={open:(name,...args)=>(name==='tianming_db'?disk:snap).c.indexedDB.open(name,...args)};
  const c=start.loadGame(author.id,{indexedDB,localStorage:disk.c.localStorage}),TM=c.TM,db=c.TM_SaveDB;
  const out={external:0,legacy:0,fixed:0};
  let judge=neutralJudge;
  const setJudge=next=>{judge=next;};
  Object.assign(c,{Headers,AbortController,performance,Audio:class{play(){return Promise.resolve();}pause(){}addEventListener(){}removeEventListener(){}}});
  const off=()=>{c.P.ai={key:'',url:'',model:''};c.localStorage.removeItem('tm_api');};
  const on=()=>{c.P.ai={key:'fixture-not-a-key',url:'https://offline.invalid/v1',model:'fixture'};
    c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));assert(TM.AIConversation.bindPrimary());};
  off();
  assert.equal(typeof c.__smokeRealGenerateMemorials,'function');
  c.generateMemorials=c.__smokeRealGenerateMemorials;c.renderMemorials=()=>{};
  c.callAI=async(_conversation,_limit,_callback,_tier,options)=>{
    out.legacy++;
    console.error('Blocked old model entry in formal offline fixture',
      JSON.stringify({id:options?.id,day:TM.SimTime.now(c.GM)}));
    throw Error('no old model request in this test');
  };
  c.fetch=async(url,req)=>{
    url=String(url);
    if(offlineAssets.has(url)&&['GET','HEAD'].includes(req?.method||'GET')&&req?.body==null&&!new Headers(req?.headers).has('authorization'))
      return new Response('',{status:404});
    if(url!==target||req?.redirect!=='error'){out.external++;throw Error('no external fetch in this test');}
    out.fixed++;
    assert(!(expected.privateText||[]).some(line=>req.body.includes(line)),'a private in-game original must stay off the wire');
    const body=JSON.parse(req.body);
    return judge({turn:c.GM.turn,tools:body.tools||[],messages:body.messages.filter(m=>m.role!=='system')});
  };
  await db.open();
  const card=c.findScenarioById(author.id);assert(card,'ordinary official catalogue record missing');
  Object.assign(card,author,{map:author.map||author.mapData,mapData:author.mapData||author.map});
  delete card._lazyOfficial;delete card._officialRef;
  assert.equal(await c.TMOfficialScenarioLoader.ensure(author.id),card);
  for(const [key,count] of Object.entries(expected.source))assert.equal(author[key]?.length,count);
  await openFirstTitle(c,author.name);assert.equal(c.GM.sid,author.id);assert.equal(c.GM.playerCharacterId,expected.actor);
  assert.equal(c.GM.chars.length,author.characters.length);assert.equal(c.GM.facs.length,author.factions.length);
  const day=()=>TM.SimTime.now(c.GM);
  assert.equal(day(),0);assert.equal(c.GM.clock.enabled,true);
  assert(!await db.load('slot_0'));assert(!await db.load('autosave'));
  c.renderGameState=()=>{}; // actual runtime/loading still runs; absent DOM cannot validate a map canvas
  const menu=()=>{
    const desk=openNormalDesk(c);c.__newui={game:{perspective:desk.perspective}};desk.show();
    assert(desk.select(desk.last(),'联网裁判试办'));desk.click(desk.last(),'联网裁判试办');
    return {desk,page:desk.last()};
  };
  async function stepTo(to,before,after){
    off();
    while(day()<to){
      before?.(day()+1);
      const tick=await TM.Clock.stepDay(c.GM,{silent:true,hasKey:false});
      assert(tick.ok,JSON.stringify({day:day(),reason:tick.reason,pause:tick.pauseReasons}));
      after?.(tick,day());
    }
  }
  async function seal(to,sequence,original){
    on();
    for(let j=0;j<250&&/正在核对新局原档架/.test(TM.Referee.Turn.configuredRequest(()=>true).reason||'');j++)await wait(8);
    const {desk,page}=menu();assert(desk.select(page,label),text(page.opts.content));await desk.click(page,label);
    const [mirror,primary]=await Promise.all(['autosave','slot_0'].map(id=>db.load(id)));
    const month=Math.floor(to/30);
    assert.deepEqual(coords(primary),[month+1,to,to,sequence,month]);assert.deepEqual(coords(mirror),coords(primary));
    assert(isDeepStrictEqual(mirror.gameState,primary.gameState),'complete physical primary and mirror must match');
    for(let i=1;i<=month;i++){
      const r=primary.gameState.GM._tmTime.receipts['monthly:'+i+':'+i*30];
      assert.deepEqual([r?.fromTurn,r?.toTurn,r?.fromDay,r?.toDay,r?.days],[i,i+1,i*30,i*30,30]);
    }
    original?.(primary.gameState.GM);
    off();assert(await c.SaveManager.loadFromSlot(0));assert.equal(day(),to);assert.equal(c.GM.playerCharacterId,expected.actor);
    original?.(c.GM);
    console.log('PASS full authored native seal and reopen',author.id,
      JSON.stringify({day:to,turn:c.GM.turn,month,requests:out.fixed}));
  }
  return {c,TM,db,out,author,menu,stepTo,seal,on,off,setJudge,packet,neutralJudge,label};
}
module.exports={bootOfficial,stop:()=>start.stop()};
