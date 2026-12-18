'use strict';
const assert=require('node:assert/strict');
const {prepared}=require('./smoke-referee-native-dispatch');
const {installNative}=require('./smoke-referee-native-courier-delivery');
const {scripted}=require('./verify-referee-turn-official');
const copy=x=>JSON.parse(JSON.stringify(x));
const ask=(name,input,n)=>({ok:true,text:'',assistant:{role:'assistant',text:'',
  toolCalls:[{name,input,id:'courier-wait-'+n}]},stop:'tool_use'});
const finish=(text)=>({ok:true,text,assistant:{role:'assistant',text},stop:'end_turn'});
async function caseRun(kind){
  const w=await prepared(),{c,B,db,game:g,id}=w;
  installNative(w,30);
  const advance=(reply,caseProgress)=>{
    const fixture=scripted(c,{});
    w.hook(reply||( (conv,opt)=>fixture.judge(conv,opt)));
    return B.run(B.request().ticket,{onCaseProgress:caseProgress});
  };
  assert.equal((await advance()).state,'committed',w.errors.join('\n'));
  assert.equal((await advance()).state,'committed',w.errors.join('\n'));
  assert.equal(g.turn,3);assert.equal(g.letters[0].status,'delivered');
  const cId=g.letters[0].id,receipt=copy(g._edictTracker[0].outcomes.find(r=>r.turn===2)),original=copy(g.edicts);
  const matter='p/3/courierAwait/'+encodeURIComponent('courierAwait:'+id);
  const authored='令联络人核查乡学账册';
  const counts=[];
  if(kind==='private')g.edicts[0].visibility='private';
  if(kind==='altered')g.letters[0]._refereeArrived.day++;
  if(kind==='replied'){g.letters[0].status='returned';g.letters[0].reply='原来的真实书面回报。';}
  const eligible=!['private','altered','replied'].includes(kind);
  let inspect=false,closedRejected=false,left=false,chronicle=false,round=0,facets=[];
  const judge=(conv,opt)=>{
    if(opt.id==='referee-chronicle'){
      chronicle=true;
      const raw=JSON.stringify(conv);
      for(const needle of [id,cId,authored,'核到送达','原来的真实书面回报'])assert(!raw.includes(needle),needle);
      assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[]);
      return finish('{"order":[],"style":"annal"}');
    }
    assert.equal(opt.id,'referee-turn');
    const prior=conv.messages.at(-1);
    if(round===0){
      const raw=conv.messages[0].text;
      assert.equal(raw.includes(matter),eligible);
      assert(!raw.includes(authored));assert(!raw.includes(cId));assert(!raw.includes('日序 30 核到'));
      facets=[...raw.matchAll(/^- (p\/\S+?\/facet\/\S+)「/gm)].map(m=>m[1]);
      assert.equal(facets.length,5);
      if(eligible)return ask('inspectMatter',{matter},++round);
    }
    if(eligible&&round===1){
      assert(!prior.results[0].isError);
      assert.match(prior.results[0].content,/日序 30 核到送达，尚无收函人回书或承办回报/);
      assert(prior.results[0].content.includes(authored));
      assert(!prior.results[0].content.includes(cId));
      inspect=true;
      if(kind==='turns-private')g.qijuHistory.find(x=>x._edictRef===id).hidden=true;
      return ask('closeMatter',{matter,account:'本件已经结案，乡学核查完毕'},++round);
    }
    if(eligible&&round===2){
      assert(prior.results[0].isError,prior.results[0].content);
      closedRejected=true;
      return ask('deferMatter',{matter,reason:'无原承办回书，仍留本册。'},++round);
    }
    if(eligible&&round===3){assert(!prior.results[0].isError);left=true;}
    if(facets.length)return ask('closeMatter',{matter:facets.shift(),account:'本期无事，因本面未见可核实账'},++round);
    return finish('按实际可核所见收工。');
  };
  const result=await advance(judge,x=>counts.push(x));
  assert.equal(result.state,kind==='turns-private'?'rolled-back':'committed',w.errors.join('\n'));
  assert.equal(inspect,eligible);
  if(kind==='turns-private'){
    assert(!chronicle&&!left&&!closedRejected);
    assert.equal((await db.api.load('slot_0')).gameState.GM.turn,3);
    return;
  }
  assert.equal(closedRejected,eligible);assert.equal(left,eligible);assert(chronicle);
  const saved=(await db.api.load('slot_0')).gameState.GM, t=saved._edictTracker[0];
  assert.deepEqual(copy(t.outcomes.find(r=>r.turn===2)),receipt);
  assert.equal(t.outcomes.filter(r=>r.source==='official-courier-arrival').length,1);
  assert(!JSON.stringify(saved.shijiHistory).includes(authored));
  assert(!JSON.stringify(saved._aiMemory).includes(authored));
  if(kind==='ok'){
    assert.deepEqual(copy(saved.edicts),original);
    assert(counts.length&&counts.every(c=>!c.checked)&&counts.some(c=>c.deferred===1));
    let sawNext=false;
    const fixture=scripted(c,{});
    assert.equal((await advance((conv,opt)=>{
      if(!sawNext&&opt.id==='referee-turn'){
        const raw=conv.messages[0].text;
        assert(raw.includes('p/4/courierAwait/'));assert(!raw.includes('p/3/courierAwait/'));
        sawNext=true;
      }
      return fixture.judge(conv,opt);
    })).state,'committed',w.errors.join('\n'));
    assert(sawNext);
  }
  assert.equal(w.online(),0);
}
(async()=>{
  for(const kind of ['ok','private','altered','replied','turns-private'])await caseRun(kind);
  console.log('PASS wait case in later native referee dossier is derived from the still-public delivery receipt; no execution, no historian details, no stale or decided case');
})().catch(e=>{console.error(e);process.exitCode=1;});
