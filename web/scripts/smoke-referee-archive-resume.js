'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup,installJudge,verify}=require('./smoke-referee-exam-quota-turn');
const {restoreFixture}=require('./smoke-referee-portable-memos');
const keys=['slot_0','autosave'],pair=w=>Promise.all(keys.map(id=>w.db.api.load(id)));
const confirm=()=>true;
function originalAdapter(c){
  const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/game.js'),'utf8');
  const start=src.indexOf('const saves ='),end=src.indexOf('// ---------- 动作 ----------',start);
  assert(start>=0&&end>start);
  return vm.runInContext('(()=>{const w=window,boot=async()=>{},rehearse=()=>w.TM.Referee.Rehearsal;'+src.slice(start,end)+';return saves;})()',c);
}
async function prepared(){
  const w=await setup(),{c,B,game}=w;
  game.culturalWorks=[];
  assert.equal(B.offerArchiveResume(),null,'no archive before a real pair');
  installJudge(w);
  assert.equal((await B.run(B.request().ticket)).state,'committed',w.errors.join('\n'));
  verify(w,game,c.P.keju,2);
  restoreFixture(c);
  const node=c._$;c._$=id=>({...node(id),value:''});
  return w;
}
async function actualTurn(){
  const w=await prepared(),{c,B,game}=w,old=await pair(w),ticket=B.request().ticket;
  const token=B.offerArchiveResume(),before=w.asks(),factories=w.factories();
  assert(token);
  // The actual adapter must keep the native applying selection through
  // the expected enter event, not grant a different reader ownership.
  let ownsEntry;
  c.enterGame=()=>{assert(ownsEntry?.());B.changed();};
  const native=originalAdapter(c);
  assert.equal(await native.load('slot:0',{resume:true,current:confirm,watch:fn=>{ownsEntry=fn;}}),true,w.errors.join('\n'));
  assert.equal(await B.reopenArchive(token,confirm),false,'older original-world offers cannot be reused');
  assert.notEqual(c.GM,game,'actual native read');
  assert.equal(c.GM._timelineId,game._timelineId);
  assert.equal(c.GM.turn,2);
  assert.equal(c.P.keju.quotaPerExam,370);
  assert.equal(w.asks(),before);assert.equal(w.factories(),factories);
  assert.deepEqual(await pair(w),old,'explicit reopen itself did not write either slot');
  assert.equal((await B.run(ticket)).state,'blocked','the old permission does not move with the archive');
  const next=B.request();assert(next.ticket,JSON.stringify(next));
  installJudge(w,{requested:false});
  assert.equal((await B.run(next.ticket)).state,'committed',w.errors.join('\n'));
  assert.equal(w.online(),0);
  assert.equal(c.GM._edictTracker.find(x=>x.id===w.id).outcomes.length,1);
  for(const saved of await pair(w))assert.equal(saved.gameState.GM.turn,3);
  assert(B.offerArchiveResume());
}
async function blocked(mode){
  const w=await prepared(),{c,B,db}=w;
  const token=B.offerArchiveResume(),before=w.asks(),factories=w.factories();
  assert(token);
  if(mode==='changed-pair'){
    for(const id of keys){
      const row=await db.api.load(id);
      row.gameState.P.keju.quotaPerExam=390;
      assert(await db.api.save(id,row.gameState,row));
    }
  }else if(mode==='foreign-shelf'){
    const copy=await db.api.load('slot_0');
    copy.gameState.GM._campaignId='different';
    assert(await db.api.save('slot_9',copy.gameState,{turn:2,type:'imported'}));
  }else if(mode==='ordinary'){
    assert(await c.SaveManager.loadFromSlot(0));
    assert.equal(B.offerArchiveResume(),null);
  }else if(mode==='revoked-during-load'){
    const load=c.fullLoadGame;
    c.fullLoadGame=(data,opt)=>load(data,{...opt,beforeCommit:async info=>{B.retire();await opt.beforeCommit(info);}});
  }else if(mode==='preview'){
    c.__newui={game:{perspective:()=>({previewing:true})}};
  }
  const prior=await pair(w);
  assert.equal(await B.reopenArchive(token,mode==='dismissed'?()=>false:confirm),false,mode);
  assert.equal(await B.reopenArchive(token,confirm),false);
  assert.equal(w.asks(),before);assert.equal(w.factories(),factories);
  assert.deepEqual(await pair(w),prior);
}
(async()=>{
  await actualTurn();
  for(const mode of ['changed-pair','foreign-shelf','ordinary','revoked-during-load','dismissed','preview'])await blocked(mode);
  console.log('PASS explicit same-shelf native archive continuation: exact committed pair, fresh confirmation, no replay, ordinary loads and invalidated selections cannot resume');
})().catch(e=>{console.error(e);process.exitCode=1;});
