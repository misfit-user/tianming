'use strict';
// Original face-order handler, state owner/atomic writer, traditional turn and both saves.
const assert=require('node:assert/strict');
const {enter}=require('./lib-referee-rehearsal-storage');
const {tick}=require('./lib-storage-read-deadlines');
const reply=(t='',toolCalls=[])=>({ok:true,text:t,assistant:{role:'assistant',text:t,toolCalls},stop:toolCalls.length?'tool_use':'end_turn'});
const original='核查乡学名册。', other='核对书院书目。', tool='orderProgress';
const orders=(c,g)=>c.TM.ImperialOrders.all(g).map(x=>x.c);
const initial=t=>[t.assignedTurn,t.assignedDay,t.deadline,t.dueDay,t.task];
async function start({ruler=true, mode='formal', screened=false, deadline='3',name='甲代表',second=false}={}){
  const w=await enter({partial:'face-order-progress',sovereign:ruler}),{c,game:g}=w;
  c.P.playerInfo={...g.playerInfo,characterName:ruler?'元首':'仕宦者',factionName:'甲国'};
  for(const f of ['tm-tax-policy','tm-qiju-ledger','tm-edict-outcomes','tm-imperial-orders','tm-wendui','tm-referee-write-order',
    'tm-ai-change-pathutils','tm-ai-change-army','tm-ai-change-narrative','generated/tm-ai-change-applier.bundle'])c.load(f+'.js');
  c.getTSText=()=> '正月';
  c._wenduiMode=mode;c._wdScreened=screened;
  function give(task,who,days){
    g.wenduiTarget=who;
    const get=c._$;
    c._$=k=>k==='wd-order-task'?{value:task}:k==='wd-order-deadline'?{value:days}:get(k);
    try { assert.equal(c._wdDoDirectOrder(),true); }
    finally { c._$=get; }
    return orders(c,g).find(t=>t.task===task);
  }
  let t=give(original,name,deadline),additional=second?give(other,name,'5'):null;
  assert(t&&g.qijuHistory.some(x=>x.taskId===t.id));
  assert(g.wenduiHistory[name].some(x=>x.taskId===t.id));
  return {...w,t,additional,give};
}
function judge(w,{has=true,act=true,negative=false,repeat=false,fault=false,otherMatter=false}={}){
  const {t,additional}=w;let queue,last,n=0,seen=0,stories=0;
  w.hook((conv,opt)=>{try{
    if(opt.id==='referee-chronicle'){
      assert.deepEqual(JSON.parse(conv.messages[0].text).rows,[],'a self-report is not a verified historical effect');
      assert.doesNotMatch(conv.messages[0].text,/乡学|书院|原差/);
      stories++;return reply('{"order":[],"style":"annal"}');
    }
    if(!queue){
      const ids=Array.from(conv.messages[0].text.matchAll(/^- (p\/\S+?)「/gm),m=>m[1]);
      const face=ids.filter(x=>x.includes('/face-order/'));
      assert.equal(face.length,has?(additional?2:1):0);
      assert.equal(conv.tools.some(x=>x.name===tool),has);
      queue=[];
      if(has){
        const matter=face.find(x=>x.endsWith(encodeURIComponent(tool+':'+t.id)));
        assert(matter);
        const args={matter,actor:t.actorId,side:'fa',order:t.id,degree:'中',reason:'依确切原交办，模拟本期承办自报'};
        const status=repeat?'10':'5';
        if(negative)queue.push([tool,args,/先调/,true]);
        queue.push(['inspectMatter',{matter},/原交办.*核查乡学名册.*承办自报/]);
        if(negative)queue.push(
          [tool,{...args,order:additional.id},/同号原面谕/,true],
          [tool,{...args,actor:'b'},/在册承办人/,true],
          [tool,{...args,side:'fb'},/所属方/,true],
          [tool,{...args,status:'completed'},/只收交办号|参数/,true]);
        if(act){
          queue.push([tool,args,fault?/不符|中断|原子/:new RegExp('→ '+status+'%，未验收'),fault]);
          if(negative&&!fault)queue.push([tool,args,/不重写/,true],['closeMatter',{matter,account:'乡学名册已核验办成'},/不能认作办成/,true]);
        }
        if(!otherMatter)queue.push(['deferMatter',{matter,reason:'仅承办自报，原差仍待核'},act&&!fault?/原差仍待核实/:/尚无回奏/]);
        if(additional&&otherMatter){
          const next=face.find(x=>x!==matter);
          queue.push(['inspectMatter',{matter:next},/核对书院书目/],['deferMatter',{matter:next,reason:'不代办另件'},/留案/]);
        }
      }
      for(const id of ids.filter(x=>!face.includes(x)))queue.push(
        ['closeMatter',{matter:id,account:'本期无事，因本面未见可核新账'},/已结/]);
    }
    const lastTool=conv.messages.at(-1);
    if(lastTool?.role==='tool'){
      const r=lastTool.results[0];
      assert.equal(r.name,last[0]);assert.equal(!!r.isError,!!last[3],r.content);assert.match(r.content,last[2]);
      if(r.name===tool&&!r.isError)seen++;
    }
    last=queue.shift();
    return last?reply('',[{name:last[0],input:last[1],id:'real-face-'+(++n)}]):reply('未得核验凭据，不作实办。');
  }catch(e){console.error(e);throw e;}});
  return ()=>({seen,stories});
}
const run=w=>w.B.run(w.B.request().ticket);
const persisted=async w=>[w.game,...await Promise.all(['slot_0','autosave'].map(s=>w.db.api.load(s).then(p=>p.gameState.GM)))];
async function work(){
  const w=await start({second:true}),{c,game:g,t,additional}=w;
  const keep=initial(t),org=JSON.stringify(g.qijuHistory.find(x=>x.taskId===t.id)),
    old=JSON.stringify(additional),finance=JSON.stringify([g.guoku,g.neitang]);
  assert(g.qijuHistory.find(x=>x.taskId===t.id)._refereeFaceOrder);
  for(const [date,amount] of [[2,5],[3,10]]){
    const proof=judge(w,{negative:date===2,repeat:date===3,otherMatter:date===3});
    assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
    assert.deepEqual(proof(),{seen:1,stories:1});
    for(const x of await persisted(w)){
      assert.equal(x.turn,date);assert.equal(c.TM.SimTime.now(x),(date-1)*30);
      const ts=orders(c,x),o=ts.find(a=>a.id===t.id);
      assert.equal(o.progress,amount);assert.equal(o.lastUpdateTurn,date-1);assert.equal(o._updateKeys.length,1);
      assert.deepEqual(initial(o),keep);assert.equal(o.verificationStatus,'pending');assert.equal(o.reportState,'not_due');
      assert.equal(o.status,'executing');assert(!o.playerAcceptance&&!o.evidenceRefs&&!o.reportedComplete);
      assert.equal(JSON.stringify(x.qijuHistory.find(a=>a.taskId===t.id)),org);
      assert.equal(JSON.stringify(ts.find(a=>a.id===additional.id)),old);
      assert.equal(JSON.stringify([x.guoku,x.neitang]),finance);
      assert.equal(x._imperialReports?.length||0,0);
      assert.doesNotMatch(JSON.stringify(x.shijiHistory),/乡学|承办自报/);
      const live=c.GM;c.GM=x;
      try{
        const r=c._wdCommitBuckets().active.find(r=>r.c.id===t.id);
        c.escHtml ||= String;
        assert.match(c._wdCommitRow(r,'active'),new RegExp(amount+'%'));
      }finally{c.GM=live;}
    }
  }
  // At the next seal, the original deadline comes due. It receives the existing
  // native "no proof" report, with no additional progress or invented completion.
  w.hook((conv,opt)=>{
    if(opt.id==='referee-chronicle')return;
    assert(!conv.messages[0].text.includes(encodeURIComponent(tool+':'+t.id)));
  });
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  for(const x of await persisted(w)){
    assert.equal(x.turn,4);const o=orders(c,x).find(a=>a.id===t.id);
    assert.equal(o.progress,10);assert.equal(o.status,'delayed');assert(o.overdue);
    const due=x._imperialReports.filter(r=>r.taskId===t.id);
    assert.equal(due.length,1);assert.equal(due[0].reason,'overdue');
    assert.match(due[0].content,/尚未取得可验证的完成凭据/);
    assert.doesNotMatch(JSON.stringify(x.shijiHistory),/乡学|承办自报/);
    c.TM.ImperialOrders.tick(x);
    assert.equal(x._imperialReports.filter(r=>r.taskId===t.id).length,1);
    assert.equal(orders(c,x).find(a=>a.id===t.id).progress,10);
  }
  // Formal slot load forks the timeline and retires the isolated judging lease.
  // The already recorded ledger/report remain true without replaying old calls.
  const slot=await w.db.api.load('slot_0');
  for(const f of ['tm-patches-start','tm-save-world-validation','tm-save-stable-id-migration'])c.load(f+'.js');
  c.ChronicleSystem.deserialize=()=>{};
  c._$=()=>({style:{},classList:{add(){},remove(){}}});
  for(const f of ['enterGame','renderOfficeTree','renderBiannian','renderMemorials','renderJishi'])c[f]=()=>{};
  assert.notEqual(await c.fullLoadGame({gameState:slot.gameState},{source:'fixture-face-order-read'}),false);
  assert.notEqual(c.GM,g);assert.notEqual(c.GM._timelineId,g._timelineId);
  assert.equal(c.GM.turn,4);assert.equal(w.B.request().ready,false);
  c.TM.ImperialOrders.tick(c.GM);
  assert.equal(orders(c,c.GM).find(a=>a.id===t.id).progress,10);
  assert.equal(c.GM._imperialReports.filter(r=>r.taskId===t.id).length,1);
  assert.equal(w.online(),0);
}
async function exclusions(){
  const modes=[
    [{mode:'private'},()=>{}],[{screened:true},()=>{}],[{ruler:false},()=>{}],[{deadline:'1'},()=>{}],
    [{},w=>delete w.game.qijuHistory[0]._refereeFaceOrder],[{},w=>w.game.qijuHistory[0].content+='私录'],
    [{},w=>w.game.qijuHistory.push({...w.game.qijuHistory[0]})],
    [{},w=>w.game.wenduiHistory['甲代表'][0].hidden=true],
    [{},w=>w.game.wenduiHistory['甲代表'][0].content+='旁记'],
    [{},w=>w.game.qijuHistory[0].visibility='private'],
    [{},w=>w.game.chars.find(a=>a.id===w.t.actorId).factionId='fb'],
    [{},w=>w.t.dueDay+=60],
  ];
  for(const [opts,mutate] of modes){
    const w=await start(opts);mutate(w);
    judge(w,{has:false});
    assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
    for(const x of await persisted(w))assert.equal(orders(w.c,x).find(a=>a.id===w.t.id).progress,0);
    assert.equal(w.online(),0);
  }
}
async function retained(){
  const w=await start(),{c,game:g,t,db,worldBooks}=w,io=c.TM.ImperialOrders;
  const old=io.updates;
  io.updates=(world,rows)=>{old(world,rows);world.guoku.money=999;};
  judge(w,{fault:true});
  const cash=g.guoku.money;
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.equal(g.guoku.money,cash);assert.equal(orders(c,g)[0].progress,0);
  io.updates=old;
  judge(w);
  const disk=[...worldBooks.backings.values()][0];
  disk.options.holdWrites=true;
  const oldA=(await db.api.load('autosave')).gameState.GM,oldB=(await db.api.load('slot_0')).gameState.GM;
  const p=run(w);
  const pending=()=>disk.transactions.find(x=>x.mode==='readwrite'&&!x.aborted&&!x.finished);
  for(let i=0;i<160&&!pending();i++)await tick();
  assert(pending());pending().complete();
  for(let i=0;i<160&&!pending();i++)await tick();
  assert(pending());assert.equal(g.turn,3);assert.equal(orders(c,g)[0].progress,5);
  pending().abort();assert.notEqual((await p).state,'committed');
  assert.equal(c.GM.turn,2);assert.equal(orders(c,c.GM)[0].progress,0);
  assert.deepEqual((await db.api.load('autosave')).gameState.GM,oldA);
  assert.deepEqual((await db.api.load('slot_0')).gameState.GM,oldB);
  assert.equal(w.online(),0);
}
async function departure(){
  const w=await start(),{c,game:g,t}=w;
  judge(w);
  const old=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{
    await old(...args);
    g.chars.find(a=>a.id===t.actorId).factionId='fb'; // independent known outcome in the enclosing turn
  };
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  for(const x of await persisted(w)){
    assert.equal(x.turn,2);
    assert.equal(x.chars.find(a=>a.id===t.actorId).factionId,'fb');
    assert.equal(orders(c,x)[0].progress,5);
  }
  c._endTurn_updateSystems=old;
  judge(w,{has:false});
  assert.equal((await run(w)).state,'committed',w.errors.join('\n'));
  assert.equal(g.turn,3);assert.equal(orders(c,g)[0].progress,5);
}
(async()=>{await work();await exclusions();await retained();await departure();
  console.log('PASS actual face order -> native referee progress and visible order panel; exact date, dual save, due and replay, private/wrong/old proof exclusions, atomic and save-abort rollback');
})().catch(e=>{console.error(e);process.exitCode=1;});
