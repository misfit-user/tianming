'use strict';
// Full authored late Tang, the ordinary title/new desk and actual clock/storage.
// Drawers/rendering and provider replies are offline fixtures; no browser run.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {isDeepStrictEqual}=require('node:util');
const start=require('./smoke-start-game-data-integrity'),{fixture}=require('./lib-storage-read-deadlines');
const {openFirstTitle}=require('./smoke-configured-clock-opening');
const {openNormalDesk}=require('./smoke-referee-turn-wire'),{pick,text}=require('./smoke-referee-native-edict-archive');
const {stationery}=require('./smoke-referee-courier-original-link');
const author=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../scenarios/晚唐·开成五年（官方）.json'),'utf8'));
const ruler='char-e75f49d9605e',recipient='char-4db0d950f314',paper='tang21-letter-bai';
const written='完整原卷离线回书：读履道里来札，托驿问安。';
const service='https://offline.invalid/v1/chat/completions',note='本面只核日窗，不追加政务事实';
const useShort=process.argv.includes('--first-month'),dates=useShort?[1,30]:[1,30,60,61];
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const coords=row=>[row?.gameState.GM.turn,row?.gameState.GM._tmTime.currentDay,row?.gameState.GM.clock.lastInferenceDay,
  row?.gameState.GM.clock.inferenceSeq,row?.gameState.GM.clock.monthlySeq];
const packet=(json)=>new Response(JSON.stringify(json),{headers:{'content-type':'application/json'}});
async function main(){
  const disk=fixture({promptWriteReads:true}),snap=fixture();
  const indexedDB={open:(name,...args)=>(name==='tianming_db'?disk:snap).c.indexedDB.open(name,...args)};
  const c=start.loadGame(author.id,{indexedDB,localStorage:disk.c.localStorage}),{TM,TM_SaveDB:book}=c;
  const traffic={external:0,legacy:0,fixed:0};
  Object.assign(c,{Headers,AbortController,performance,Audio:class{play(){return Promise.resolve();}pause(){}addEventListener(){}removeEventListener(){}}});
  const off=()=>{c.P.ai={key:'',url:'',model:''};c.localStorage.removeItem('tm_api');};
  off();
  // Use the actual old memorial path as well, not the fast-start smoke's stub.
  assert.equal(typeof c.__smokeRealGenerateMemorials,'function');
  c.generateMemorials=c.__smokeRealGenerateMemorials;c.renderMemorials=()=>{};
  c.callAI=async()=>{traffic.legacy++;throw Error('no legacy model in this fixed test');};
  const offlineAsset=new Set(['onnx-community/Qwen3-Embedding-0.6B-ONNX','Xenova/bge-base-zh-v1.5','Xenova/bge-small-zh-v1.5']
    .map(name=>'http://localhost/vendor/models/'+name+'/config.json'));
  c.fetch=async(url,req)=>{
    url=String(url);
    if(offlineAsset.has(url)&&['GET','HEAD'].includes(req?.method||'GET')&&req?.body==null&&!new Headers(req?.headers).has('authorization'))
      return new Response('',{status:404});
    if(url!==service||req?.redirect!=='error'){traffic.external++;throw Error('no external fetch in this fixed test');}
    traffic.fixed++;
    assert(!req.body.includes(written),'private player paper must not appear in the actual configured transport');
    const payload=JSON.parse(req.body),tools=payload.tools||[],turn=c.GM.turn;
    const messages=payload.messages.filter(row=>row.role!=='system');
    if(!tools.length){
      assert.deepEqual(JSON.parse(messages[0].content),{turn,rows:[]},'old private mail is not newly public history');
      return packet({choices:[{message:{content:JSON.stringify({style:'annal',order:[]})},finish_reason:'stop'}]});
    }
    assert.deepEqual(tools.map(t=>t.function.name),['closeMatter']);
    const used=messages.filter(m=>m.role==='assistant').flatMap(m=>(m.tool_calls||[]).map(t=>JSON.parse(t.function.arguments).matter));
    const next=Array.from({length:5},(_,i)=>'p/'+turn+'/facet/day-'+i).find(id=>!used.includes(id));
    const tool_calls=next?[{id:'fixed-official-face-'+used.length,type:'function',function:{name:'closeMatter',
      arguments:JSON.stringify({matter:next,account:note})}}]:[];
    return packet({choices:[{message:{content:next?'':'本窗已核。',tool_calls},finish_reason:next?'tool_calls':'stop'}]});
  };
  await book.open();
  const catalogue=c.findScenarioById(author.id);
  assert(catalogue,'normal catalogue entry must already exist');
  Object.assign(catalogue,author,{map:author.map||author.mapData,mapData:author.mapData||author.map});
  delete catalogue._lazyOfficial;delete catalogue._officialRef;
  assert.equal(await c.TMOfficialScenarioLoader.ensure(author.id),catalogue);
  assert.deepEqual([author.characters.length,author.factions.length,author.officeTree.length,author.memorials.length],[142,42,108,10]);
  await openFirstTitle(c,author.name);
  assert.equal(c.GM.sid,author.id);assert.equal(c.GM.playerCharacterId,ruler);
  assert.equal(c.GM.chars.length,author.characters.length);assert.equal(c.GM.facs.length,author.factions.length);
  assert.equal(TM.SimTime.now(c.GM),0);assert.equal(c.GM.clock.enabled,true);
  assert(!await book.load('slot_0'));assert(!await book.load('autosave'));
  c.renderGameState=()=>{}; // DOM render is not part of native save/clock validation.
  vm.runInContext('Math.random=()=>0.92',c);
  let outgoing,due,arrival;
  const row=()=>c.GM.letters.find(x=>x.id===outgoing);
  function checkMail(){
    const l=row();assert(l);assert.equal(l.content,written);
    assert.equal(l.status,'delivered');assert.equal(l.reply||'','');
    assert.deepEqual(JSON.parse(JSON.stringify(l._nativeOnlyLetterArrival)),{schema:1,id:outgoing,day:due,recipient});
    assert.equal(c.GM.letters.filter(x=>x._replyingTo===paper).length,1);
  }
  for(const [i,to] of dates.entries()){
    off();
    while(TM.SimTime.now(c.GM)<to){
      const tick=await TM.Clock.stepDay(c.GM,{silent:true,hasKey:false});
      assert(tick.ok,JSON.stringify({day:TM.SimTime.now(c.GM),reason:tick.reason,pause:tick.pauseReasons}));
      const date=TM.SimTime.now(c.GM);
      if(outgoing&&date<due)assert.equal(row().status,'traveling');
      if(outgoing&&date>=due){
        checkMail();
        if(date===due){assert(tick.onlyLetterArrived>=1);arrival=JSON.stringify(row()._nativeOnlyLetterArrival);}
        else assert.equal(JSON.stringify(row()._nativeOnlyLetterArrival),arrival);
      }
    }
    c.P.ai={key:'fixture-not-a-key',url:'https://offline.invalid/v1',model:'fixture'};
    c.localStorage.setItem('tm_api',JSON.stringify(c.P.ai));assert(TM.AIConversation.bindPrimary());
    for(let j=0;j<250&&/正在核对新局原档架/.test(TM.Referee.Turn.configuredRequest(()=>true).reason||'');j++)await wait(8);
    const desk=openNormalDesk(c),go='确认联网试办本回合';desk.show();
    const normal=desk.last();assert(desk.select(normal,'联网裁判试办'));desk.click(normal,'联网裁判试办');
    const ready=desk.last();assert(desk.select(ready,go),text(ready.opts.content));
    await desk.click(ready,go);
    const [mirror,primary]=await Promise.all(['autosave','slot_0'].map(id=>book.load(id)));
    const month=Math.floor(to/30);
    assert.deepEqual(coords(primary),[month+1,to,to,i+1,month]);assert.deepEqual(coords(mirror),coords(primary));
    assert.equal(isDeepStrictEqual(mirror.gameState,primary.gameState),true,'complete primary and mirror bodies must agree');
    off();assert(await c.SaveManager.loadFromSlot(0));assert.equal(TM.SimTime.now(c.GM),to);assert.equal(c.GM.playerCharacterId,ruler);
    if(to===1){
      const original=author.openingLetters.find(l=>l.id===paper),incoming=c.GM.letters.find(l=>l.id===paper);
      assert(original&&incoming);assert.equal(incoming.status,'delivered');assert.equal(incoming.content,original.content);
      c.__newui={game:{perspective:desk.perspective}};
      const timer=c.setTimeout,ui=stationery(c);c.setTimeout=timer;
      await ui.book.open(original.from);
      const control=label=>pick(ui.root,n=>n.tag?.startsWith('button')&&n.children.includes(label));
      assert(control('回书'));control('回书').props.onclick();assert(control('遣使'));
      const input=pick(ui.root,n=>n.tag==='textarea.lt-ta');assert(input);
      input.value=written;input.props.oninput?.();control('遣使').props.onclick();
      const matches=c.GM.letters.filter(l=>l._replyingTo===paper);assert.equal(matches.length,1);
      const l=matches[0];outgoing=l.id;due=l._deliveryDay;
      assert.deepEqual([l.fromId,l.toId,l._sentDay,due,l._replyExpected,l.status],[ruler,recipient,1,13,true,'traveling']);
    }else{
      checkMail();assert.equal(JSON.stringify(row()._nativeOnlyLetterArrival),arrival);
    }
    console.log('PASS authored late Tang native seal and exact reopen',JSON.stringify({day:to,turn:c.GM.turn,month,requests:traffic.fixed}));
  }
  assert(arrival);assert.deepEqual(traffic,{external:0,legacy:0,fixed:useShort?13:26});
  console.log('PASS full late-Tang original, real default dispatch, actual arrival without invented reply and no model spill',
    JSON.stringify({days:dates,arrival:due,traffic,rssKiB:process.resourceUsage().maxRSS}));
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;}).finally(()=>start.stop());
