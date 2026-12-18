'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {enter}=require('./lib-referee-rehearsal-storage');
const {h,pick,text,load}=require('./smoke-referee-native-edict-archive');
const plain=x=>JSON.parse(JSON.stringify(x)),noop=()=>{};
const id='rh_che_jia_nanxing',sid='sc-jianyan1-1127-shaosong';
function official(){
  const file=fs.readFileSync(path.join(__dirname,'../scenarios/shaosong-jianyan-1127.js'),'utf8'),start=file.indexOf('{"id":"'+id+'"'),end=file.indexOf('},{"id":',start)+1;
  assert(start>=0&&end>start);return JSON.parse(file.slice(start,end));
}
async function opening(which,abort=false){
  const source=official(),{c,game:g,db,B,...w}=await enter({scenarioId:sid,actorId:'char_jianyan1_01',actorName:'赵构'});
  c.load('tm-history-events.js');
  c.load('tm-tianji.js');
  c.P.time.year=1127;c.P.time.startMonth=8;
  let popup=0,ordinary=0;
  c.openGenericModal=()=>{popup++;};c._eventAdjudicationOn=()=>false;
  c._chooseIssueOption=()=>{ordinary++;return {ok:true};};
  g.rigidHistoryEvents=[plain(source)];g.biannianItems=[];
  g.vars={'主战派士气':{id:'var_party_morale_zhanghan',value:98},'金军威胁等级':{id:'var_jin_threat_level',value:10},'民心':{id:'var_morale',value:50}};
  g._tianjiEnabled=true;c.TMTianji.build(g);
  w.hook((conversation,option)=>{
    if(option.id==='referee-chronicle')assert.doesNotMatch(JSON.stringify(conversation),/原选择回执|纳宗泽议/);
  });
  const update=c._endTurn_updateSystems;
  c._endTurn_updateSystems=async(...args)=>{await update(...args);c.checkHistoryEvents();c.TMTianji.update(c.GM);};
  const settle=async()=>assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  const book=()=>c.readRefereeSongCouncil?.();
  const actual=world=>Object.fromEntries(Object.entries(world.vars).map(([k,v])=>[k,v.value]));
  const start=actual(g);
  await settle();assert.equal(g.turn,2);assert(!book());assert(!g.triggeredHistoryEvents?.[id]);
  if(abort){
    const backend=[...w.worldBooks.backings.values()][0];backend.options.holdWrites=true;
    const pending=()=>backend.transactions.find(n=>n.mode==='readwrite'&&!n.finished&&!n.aborted);
    const next=async()=>{
      const deadline=Date.now()+4000;
      while(!pending()&&Date.now()<deadline)await new Promise(r=>setImmediate(r));
      assert(pending());return pending();
    };
    const run=B.run(B.request().ticket);
    (await next()).complete();const pair=await next();
    assert(g.triggeredHistoryEvents[id].refereeCouncil);assert(!book());pair.abort();
    assert.equal((await run).state,'rolled-back');
    assert(!g.triggeredHistoryEvents?.[id]&&!book());assert.deepEqual(actual(g),start);
    for(const key of ['autosave','slot_0'])assert(!(await db.api.load(key)).gameState.GM.triggeredHistoryEvents?.[id]);
    return;
  }
  await settle();assert.equal(g.turn,3);
  assert.equal(popup,0,'original due choice must not open a legacy dialog during settlement');
  assert(book()?.token);assert.deepEqual(actual(g),start);
  assert(!g.currentIssues.some(x=>x.id==='hist_'+id));
  assert(!g._gaiming.happened.includes(id)&&!g._gaiming.averted.includes(id));
  assert.match(g.currentIssues.find(x=>x.id==='iss_tianji').description,/原议临案/);
  const before=(await db.api.load('slot_0')).gameState.GM;
  assert(before.triggeredHistoryEvents[id]?.refereeCouncil&&!before.triggeredHistoryEvents[id].refereeCouncil.decision);
  assert.deepEqual(actual(before),start);
  assert.equal(c.applyEventBranch(id,which).ok,false);
  const old=book();g.rigidHistoryEvents[0].branches[0].description+='另案';
  assert.equal(book(),null);assert.equal(c.chooseRefereeSongCouncil(old.token,which).ok,false);
  g.rigidHistoryEvents[0]=plain(source);
  const sheets=[];
  const screen=load(c,'ui/screens/issues.js',{h,num:x=>x,bus:{emit:noop},
    replaceChildren:(n,...kids)=>n.replaceChildren(...kids),juan(opts){
      let resolve;const sheet={opts,closed:new Promise(r=>{resolve=r;}),reason:'',get closing(){return !!this.reason;},
        close(r){if(!this.closing){this.reason=r;opts.onClosing?.(r);resolve(r);}}};
      sheets.push(sheet);return sheet;
    }})({
    game:{refereeTrial:{historyCouncil:book,chooseCouncil:(t,i)=>c.chooseRefereeSongCouncil(t,i)},select:{issueList:()=>[]},
      act:{issue:()=>c._chooseIssueOption()},on:()=>noop},profile:()=>({issues:{title:'御案时政',empty:'无事'}})
  });
  function open(){
    const shelf=screen.open(),card=pick(shelf.opts.content,n=>n.tag?.startsWith('button.iss-card'));
    assert(card);card.props.onclick();return sheets.at(-1);
  }
  const detail=open();
  const choose=pick(detail.opts.content,n=>n.tag==='button.iss-choice'&&text(n).startsWith(source.branches[which].name));
  assert(choose,'real 政 shows all official choices');
  const k=Object.keys(source.branches[which].impact).at(-1),saved=g.vars[k];delete g.vars[k];
  const incomplete=plain(g.vars);choose.props.onclick();assert.deepEqual(plain(g.vars),incomplete);assert(!detail.closing);g.vars[k]=saved;
  choose.props.onclick();assert(detail.closing);choose.props.onclick();
  const expected=Object.fromEntries(Object.keys(start).map(k=>[k,Math.min(100,Math.max(0,start[k]+(source.branches[which].impact[k]||0)))]));
  const read=world=>{
    assert.deepEqual(actual(world),expected);
    const r=world.triggeredHistoryEvents[id].refereeCouncil.decision;
    assert.equal(r.index,which);assert.equal(r.choice,source.branches[which].name);assert.equal(r.turn,3);
    assert.equal(world.biannianItems.filter(x=>x.ref===id).length,1);
  };
  read(g);assert.equal(popup+ordinary,0);assert(!pick(open().opts.content,n=>n.tag==='button.iss-choice'));
  assert.match(text(sheets.at(-1).opts.content),/原选择回执/);
  await settle();
  for(const key of ['autosave','slot_0'])read((await db.api.load(key)).gameState.GM);
  const asks=w.asks();
  c.fullLoadGame=async({gameState})=>{c.GM=gameState.GM;c.P=gameState.P;c._tmLoadGen++;return true;};c.closeSaveManager=noop;
  assert(await c.SaveManager.loadFromSlot(0));read(c.GM);assert(book()?.receipt&&!book().token);
  assert(!pick(open().opts.content,n=>n.tag==='button.iss-choice'));assert.equal(w.asks(),asks);assert.equal(w.online(),0);
  assert.equal(c.chooseRefereeSongCouncil(old.token,which).ok,false);
  c.GM.turn=3;delete c.GM.triggeredHistoryEvents[id];c.checkHistoryEvents();
  assert.equal(popup,1,'without a live trial, original history still uses the old presenter');
}
(async()=>{
  for(const i of [0,1,2])await opening(i);
  await opening(1,true);
  console.log('PASS Shaosong original choices in 政: one matching effect receipt, no false replay, two archive copies, readable only and save-abort rollback.');
})().catch(e=>{console.error(e);process.exitCode=1;});
