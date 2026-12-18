'use strict';
// Real native-start commit, manual save writer, cumulative calendar and IDB
// adapter. World construction and IndexedDB hardware are test fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const {fixture}=require('./lib-storage-read-deadlines');
async function run(){
  const db=fixture(),c=db.c;
  const source=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  function load(f){vm.runInContext(source(f),c,{filename:f});}
  const calendar=source('tm-ai-infra.js');
  const a=calendar.indexOf('function toChineseReignYear('),b=calendar.indexOf('function getSE(',a);
  assert(a>=0&&b>a);
  const initial={turn:1,sid:'fixture',date:'开成五年春正月十四',eraName:'开成',chars:[],
    eraNames:[{name:'开成',startYear:836,startMonth:1,startDay:1}],
    _campaignId:'tmc_native_calendar',_timelineId:'tml_native_calendar',
    startContext:{startProfileId:'fixture-profile',playerCharacterId:'actor',playerFactionId:'faction'}};
  const time={year:840,calendar:'lunar',startMonth:1,startDay:14,enableEraName:true,enableGanzhiDay:false,daysPerTurn:30};
  Object.assign(c,{crypto:webcrypto,GM:{turn:8},P:{scenarios:[],ai:{}},_tmStartRequestEpoch:1,
    _getDaysPerTurn:()=>30,toast(){},_$:()=>null,
    _buildSaveState:()=>structuredClone({GM:c.GM,P:c.P}),
    async fullLoadGame({gameState},opts={}) {
      if(!opts.beforeCommit){c.GM=gameState.GM;c.P=gameState.P;return true;}
      const [oldG,oldP]=[c.GM,c.P];
      c.GM=gameState.GM;c.P=gameState.P;
      const transaction=c._tmActiveLoadTransaction={};
      try {await opts.beforeCommit({GM:c.GM,P:c.P,transaction});}
      catch(e){c.GM=oldG;c.P=oldP;throw e;}
      finally{c._tmActiveLoadTransaction=null;}
      return true;
    }});
  vm.runInContext(calendar.slice(a,b),c,{filename:'tm-ai-infra.calendar.js'});
  for(const f of ['tm-sim-time.js','tm-save-manager.js','tm-start-commit.js'])load(f);
  c.showLoading=c.hideLoading=c.closeSaveManager=()=>{};
  c.TM.NativeWorld={validateSnapshot:async()=>true};
  const sha256=async bytes=>Buffer.from(await webcrypto.subtle.digest('SHA-256',bytes)).toString('hex');
  c.TM.StartCompiler={sha256};
  const snapshotText=JSON.stringify({GM:initial,P:{time}}),bytes=new TextEncoder().encode(snapshotText);
  const prepared={status:'initialized-not-committed',requestId:'calendar-1',snapshotText,byteLength:bytes.byteLength,snapshotHash:await sha256(bytes)};
  await c.TM.StartCommit.commit(prepared,{gm:c.GM,p:c.P,epoch:1});
  assert.equal(c.getTSText(1),initial.date);
  for(const id of ['autosave','slot_0'])assert.equal((await db.api.load(id)).date,initial.date,'both original slots carry the opening day');
  c.TM.SimTime.advanceDay(c.GM,1);
  const today='开成五年春正月十五';
  assert.equal(c.getTSText(1),today);
  assert.equal(c.GM.date,initial.date,'test must leave the obsolete date mirror untouched');
  assert(await c.SaveManager.saveToSlot(0,'同回合次日重新封缄'));
  const now=await db.api.load('slot_0');
  assert.equal(now.date,today);assert.equal(now.turn,1);
  assert.equal((await db.api.load('autosave')).date,initial.date);
  assert.equal(await c.SaveManager.loadFromSlot(0),true);
  assert.equal(c.TM.SimTime.now(c.GM),1);assert.equal(c.getTSText(1),today);
  delete c.P.time;delete c.GM.date;
  assert(await c.SaveManager.saveToSlot(1,'无确切日期旧卷'));
  assert.equal((await db.api.load('slot_1')).date,'','do not invent a calendar for a legacy save');
  console.log('PASS archive day: real native dual write, cumulative calendar and manual reseal/read; legacy does not guess a day.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
