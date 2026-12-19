'use strict';
const SONG_SCENARIO='sc-jianyan1-1127-shaosong',SONG_EVENT='rh_che_jia_nanxing';
const SONG_TITLE='车驾南幸·去就之议',SONG_CHOICE='折中·幸襄邓荆湖';
// These light fixtures use the exact generated event without building the
// scenario's complete 50 MB map. Assertions run the event in the game engine.
function officialSongEvent(){
  const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
  const file=fs.readFileSync(path.join(__dirname,'../scenarios/shaosong-jianyan-1127.js'),'utf8');
  const start=file.indexOf('{"id":"'+SONG_EVENT+'"'),end=file.indexOf('},{"id":',start)+1;
  assert(start>=0&&end>start,'official Song event fixture is missing');
  return JSON.parse(file.slice(start,end));
}
// Self-contained: the local browser fixture serves this exact read-only
// verifier, and the native runner applies it to the same canonical records.
function officialRound(a,b,{turn,fromDay,council}){
  const fail=msg=>{throw Error('Official round '+turn+': '+msg);};
  if(new Set([a?.id,b?.id]).size!==2)fail('missing one of the paired slots');
  const worlds=[a,b].map(row=>{
    const g=row?.gameState?.GM,time=g?._tmTime,p=time?.receipts?.['time:'+turn],stamp=row?.refereeArchive;
    // Normal endturn does not set the pre-endturn snapshotId/commitState
    // fields on autosaves. The actual paired transaction has its own ID and
    // same-shelf canonical payload witness.
    if(!['autosave','slot_0'].includes(row?.id))fail('wrong canonical record');
    if(row.type!=='auto'||!row.refereeWriteId||row.turn!==turn+1||g?.turn!==turn+1||
       row.campaignId!==g._campaignId||row.timelineId!==g._timelineId||!g._timelineId||
       stamp?.schema!==1||!stamp.shelf||stamp.turn!==g.turn||stamp.sid!==g.sid||stamp.actor!==g.playerCharacterId||
       stamp.campaignId!==g._campaignId||stamp.timelineId!==g._timelineId||!/^[a-f0-9]{64}$/.test(stamp.checksum))
      fail('not the original committed slot '+JSON.stringify({id:row?.id,type:row?.type,saveTurn:row?.turn,gameTurn:g?.turn,
        writeId:!!row?.refereeWriteId,campaign:row?.campaignId===g?._campaignId,timeline:row?.timelineId===g?._timelineId,
        schema:stamp?.schema,shelf:!!stamp?.shelf,archiveTurn:stamp?.turn,checksum:!!stamp?.checksum}));
    if(!time||!p||time.currentDay!==p.toDay||time.turn!==turn+1||p.fromDay!==fromDay||
       p.fromTurn!==turn||p.toTurn!==turn+1||!Number.isFinite(p.toDay)||p.toDay<=fromDay||p.days!==p.toDay-fromDay)
      fail('no matching actual day advance');
    if(council){
      const r=g.triggeredHistoryEvents?.rh_che_jia_nanxing?.refereeCouncil,d=r?.decision;
      if(g.sid!=='sc-jianyan1-1127-shaosong')fail('wrong official council scope');
      if(turn===1&&r)fail('future council already issued');
      if(turn===2&&(!r||d||r.receipt))fail('due council was missing or preselected');
      if(turn>=3&&(!d||d.turn!==3||d.index!==2||d.choice!==council||r.receiptSchema!==1||
         r.receipt?.ref!=='rh_che_jia_nanxing'||r.receipt.turn!==3||r.receipt.title!=='车驾南幸·去就之议：'+council||
         !Array.isArray(d.effects)||d.effects.length!==2||
         ![['主战派士气',5],['金军威胁等级',2]].every(([key,delta],i)=>{
           const e=d.effects[i];return e?.key===key&&Number.isFinite(e.before)&&e.after===Math.max(0,Math.min(100,e.before+delta));
         })||
         g.shijiHistory?.some(e=>JSON.stringify(e).includes(council))||
         g.biannianItems?.some(e=>e?.ref==='rh_che_jia_nanxing')))fail('the original private choice was missing or published');
      return {day:p.toDay,campaign:g._campaignId,timeline:g._timelineId,writeId:row.refereeWriteId,stamp:JSON.stringify(stamp),sid:g.sid,
        receipt:turn>=3?JSON.stringify([d,r.receipt]):null};
    }
    return {day:p.toDay,campaign:g._campaignId,timeline:g._timelineId,writeId:row.refereeWriteId,stamp:JSON.stringify(stamp),sid:g.sid,receipt:null};
  });
  if(JSON.stringify(worlds[0])!==JSON.stringify(worlds[1]))fail('paired slots disagree');
  const {day,writeId,campaign,timeline,sid,receipt}=worlds[0];
  return {day,writeId,campaign,timeline,sid,receipt};
}
// Native acceptance has no compositor. Exercise the actual NewUI turn and
// politics modules with their DOM render ports, not a legacy generic popup
// or an engine call that bypasses the visible original choice.
function chooseSongCouncil(c,S){
  const assert=require('node:assert/strict');
  const {h,pick,text,load}=require('./smoke-referee-native-edict-archive');
  const sheets=[],noop=()=>{};
  const bindings={h,num:String,bus:{emit:noop},replaceChildren:(n,...kids)=>n.replaceChildren(...kids),juan(opts){
    let finish;const j={opts,why:null,get closing(){return !!this.why;},close(why){if(this.why)return;this.why=why;
      opts.onClosing?.(why);finish(why);}};
    j.closed=new Promise(r=>{finish=r;});sheets.push(j);return j;
  }};
  const game={
    refereeTrial:{isWorld:()=>S.isWorld(),request:()=>S.request(),historyCouncil:()=>c.readRefereeSongCouncil(),
      chooseCouncil:(token,i)=>c.chooseRefereeSongCouncil(token,i)},
    select:{issueList:()=>[]},on:()=>noop
  };
  const politics=load(c,'ui/screens/issues.js',bindings)({game,profile:()=>({issues:{title:'御案时政',empty:'无事'}})});
  const openTurn=load(c,'ui/screens/referee-rehearsal.js',bindings);
  assert(openTurn(game,noop,null,null,()=>politics.open()));
  const due=sheets.at(-1);
  assert.equal(due.opts.title,'离线裁判预演');
  assert.equal(due.opts.actions.length,0,'due turn offers no submission');
  const route=pick(due.opts.content,n=>n?.tag?.startsWith('button')&&text(n)==='去「政」选原议');
  assert(route,'the actual turn dialog must guide the ruler to Politics');
  route.props.onclick();
  const shelf=sheets.at(-1);
  const open=()=>{
    const item=pick(shelf.opts.content,n=>n?.tag?.startsWith('button.iss-card')&&text(n).includes(SONG_TITLE));
    assert(item,'the actual Politics list includes the original council');
    item.props.onclick();return sheets.at(-1);
  };
  const ballot=open();
  assert.equal(ballot.opts.title,SONG_TITLE);
  const choices=ballot.opts.content.children.find(n=>n.tag==='section.iss-sec')?.children.find(n=>n.tag==='div.iss-choices');
  assert.equal(choices?.children.length,3);
  const branch=pick(choices,n=>n?.tag==='button.iss-choice'&&text(n).startsWith(SONG_CHOICE));
  assert(branch);branch.props.onclick();assert(ballot.closing);
  const receipt=open();
  assert.match(text(receipt.opts.content),/原选择回执/);
  assert(text(receipt.opts.content).includes(SONG_CHOICE));
  assert(!pick(receipt.opts.content,n=>n?.tag==='button.iss-choice'),'the original cannot be chosen twice');
  receipt.close('dismiss');shelf.close('dismiss');
}
module.exports={SONG_SCENARIO,SONG_EVENT,SONG_TITLE,SONG_CHOICE,officialSongEvent,officialRound,chooseSongCouncil};
