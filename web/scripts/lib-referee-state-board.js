'use strict';
const assert=require('node:assert/strict');
const {configuredDayJudge}=require('./smoke-referee-turn-wire');

async function verify({c,mode,edict,original,open,desk,label,read,setJudge,observe,unexpected}){
  const market=mode.startsWith('market-'),noBoard=mode.endsWith('-receipt-only'),loss=mode.endsWith('-late-private'),
    oldBoard={turn:1,mood:'旧卷当面情形',open_loops:['旧卷的一项普通记录']};
  const board=world=>world._stateBoard;
  if(mode.endsWith('-legacy-shaped')){
    assert.equal(board(original),'不可覆盖的旧状态摘要');
    assert.equal(board(c.GM),board(original));
    assert(desk.notices.some(([name,row])=>name==='kernel:toast'&&row.text.includes('未能写状态板，已核原政策照常封存')));
    return console.log('PASS incompatible legacy board is left untouched after the genuinely verified policy is saved');
  }
  const { _refereeNative, ...ordinary }=board(original);
  assert.deepEqual(JSON.parse(JSON.stringify(ordinary)),oldBoard);
  if(noBoard){
    assert(!_refereeNative);
    return console.log('PASS receipts-only does not add a state board entry or rewrite existing ordinary memory');
  }
  assert.equal(_refereeNative.length,1);
  const item=_refereeNative[0],memo=original._aiMemory.at(-1)._refereeDayCloseout;
  assert.equal(item.edict,edict);
  assert.equal(item.sequence,1);
  assert.equal(item.receipt,memo.receipt);
  assert.equal(item.witness,memo.recordedBy);assert.equal(memo.remember,'active-policy');
  assert(!Object.hasOwn(item,'text')&&!Object.hasOwn(item,'content'),'a memory pointer is not an unconditional prompt');
  assert(desk.notices.some(([name,row])=>name==='kernel:toast'&&row.text.includes('朝堂状态板已记可核原政策')));
  assert.deepEqual(JSON.parse(JSON.stringify(c.TM.Referee.PublicHistory.portableWorld(original)._stateBoard)),oldBoard);
  assert.deepEqual(JSON.parse(JSON.stringify(c.TM.Referee.StateBoard.ordinary(board(c.GM)))),oldBoard);
  const currentAnnals=()=>market?c.GM._nativeMarketReceipts.length:c.GM.fiscalConfig.taxPolicies.length;
  const count=currentAnnals();
  for(let day=2;day<=(market?4:3);day++){
    assert((await c.TM.Clock.stepDay(c.GM,{silent:true,hasKey:false})).ok);
    const shots=[];
    observe((body,wire)=>{if(body.tools?.length)shots.push(wire);});
    if(loss&&day===3){
      const db=c.TM_SaveDB,verify=db.verifyConfiguredLegacyCivilArchive;
      let exercised=false;
      db.verifyConfiguredLegacyCivilArchive=async function(token,origin,live){
        const ok=await verify.call(this,token,origin,live);
        if(origin.stateBoard===true&&ok){
          exercised=true;c.GM.qijuHistory.find(r=>r._edictRef===edict).accessPolicy='ruler';
        }
        return ok;
      };
      c.__boardWithdrawn=()=>exercised;
    }
    const neutral=configuredDayJudge(c,day-1,day,'',1);
    setJudge(neutral);
    const sheet=open();assert(desk.select(sheet,label));await desk.click(sheet,label);
    assert.equal(shots.length,6,'no additional writer or model call for the optional state board');
    const expected=!(market&&day===4||loss&&day===3);
    assert.equal(shots[0].includes('朝堂状态板·仍有效原政策'),expected);
    const fact=market?'登记三日春市':'依原旨登记田赋全免';
    assert.equal(shots[0].includes(fact),expected);
    assert(shots.every(w=>!w.includes(edict)));
    assert(shots.slice(1).every(w=>!w.includes('朝堂状态板·仍有效原政策')&&!w.includes(fact)));
    assert.equal(currentAnnals(),count);
    const pair=await read();assert.deepEqual(pair[0].gameState,pair[1].gameState);
    assert.equal(pair[0].gameState.GM.clock.inferenceSeq,day);
    assert.equal(board(pair[0].gameState.GM)._refereeNative.length,1,'optional withdrawal or expiry does not delete the original pointer');
    if(loss&&day===3)assert(c.__boardWithdrawn?.());
    assert(await c.SaveManager.loadFromSlot(0));
  }
  assert.equal(unexpected(),0);
  return console.log('PASS original optional state board stays factual after normal reopen and omits stale, expired or restricted coverage');
}
module.exports={verify};
