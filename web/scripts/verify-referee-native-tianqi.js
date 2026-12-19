'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {bootOfficial,stop}=require('./lib-referee-native-official-ui');
const name='顺天府',region='div_pref_ming_01_01',tile='ming-01-p01',paper=name+'免田赋一个月。';
const matter='p/1/fiscal/day-land-tax';
const fact=name+'田赋按原旨全免：第 1 日起，至第 31 日恢复原规；未拨款。';
function signedEdict(c){
  const form={value:paper},get=c.document.getElementById.bind(c.document);
  c.document.getElementById=k=>k==='edict-polished-text'?form:get(k);
  c._edictEl=k=>c.document.getElementById(k);
  const src=fs.readFileSync(path.join(__dirname,'../ui/adapter/edict.js'),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const issue=vm.runInContext('(function(){'+src+';return {applyPolished,clearDraft};})()',c);
  const n=c.GM.edicts?.length||0;
  issue.applyPolished(paper,'replace');issue.clearDraft();form.value='';
  assert.equal(c.GM.edicts.length,n+1);
  const last=c.GM.edicts.at(-1);assert.equal(last.status,'promulgated');assert.equal(last.text,paper);
  return last.id;
}
const amounts=g=>JSON.stringify([g.guoku,g.neitang,g._publicTreasuryTransfers,g.activeProjects]);
// Hydration normally recomputes forecasts with the current rates. Only
// inventories, posted flows and their actual history prove a payment.
const postedMoney=g=>JSON.stringify(['guoku','neitang'].map(key=>{
  const a=g[key];
  return [a.balance,a.money,a.grain,a.cloth,['money','grain','cloth'].map(unit=>{
    const row=a.ledgers?.[unit];
    return [row?.stock,row?.lastTurnIn,row?.lastTurnOut,row?.history];
  })];
}));
async function main(){
  const {c,TM,out,stepTo,seal,setJudge,packet,neutralJudge}=await bootOfficial('天启七年·九月（官方）.json',{
    actor:'char_mp3yvbcal6op0',source:{characters:217,factions:22,officeTree:37,openingLetters:1,rigidHistoryEvents:0}
  });
  assert.equal(c.GM.sid,'sc-tianqi7-1627');
  const F=c.FiscalEngine;
  assert.equal(F.explicitCentralMoneyUnit(c.GM),'两');
  const land=g=>g.adminHierarchy.player.divisions[0];
  const [tax,liao,grain]=['land_silver','liaoxiang','caoliang'].map(id=>F.taxPolicyCatalog(c.GM).find(t=>t.id===id));
  assert.deepEqual([tax.rate,liao.rate,tax.storeAs,grain.storeAs],[0.014,0.009,'money','grain']);
  const calc=g=>{
    const [a,b]=land(g).children;
    assert.deepEqual([a.id,a.mapRegionId],[region,tile]);
    return [[a,tax],[b,tax],[a,liao],[a,grain]].map(([d,t])=>F.assessTax(d,t,{
      game:g,accountingV2:true,turnDays:1,turnFracOfYear:1/360,fiscalConfig:g.fiscalConfig
    }));
  };
  await stepTo(1);
  const base=calc(c.GM);assert(base.every(x=>x>0),String(base));
  const before=amounts(c.GM),posted=postedMoney(c.GM),edict=signedEdict(c);
  let receipt,checks=0,stories=0;
  function call(name,args,step){
    return {id:'fixed-tianqi-'+step,type:'function',function:{name,arguments:JSON.stringify(args)}};
  }
  setJudge(({turn,tools,messages})=>{
    assert.equal(turn,1);
    if(!tools.length){
      const data=JSON.parse(messages[0].content);
      if(Object.hasOwn(data,'ledger')){
        checks++;assert.equal(checks,1);receipt=data.receipt;assert.match(receipt,/^r[1-9]\d*$/);
        assert.deepEqual(data.ledger,{field:'原旨田赋免征',startDay:1,endDay:31,assessmentRate:'全免',charged:false});
        assert.equal(c.GM.fiscalConfig.taxPolicies[0].sourceId,'edict:'+edict);
        assert.deepEqual(calc(c.GM),[0,...base.slice(1)]);
        assert.equal(amounts(c.GM),before,'the true fiscal source registers a duty, not a payment');
        return packet(JSON.stringify({accept:true,receipt}));
      }
      stories++;assert.equal(stories,1);assert.deepEqual(data,{turn:1,rows:[{id:receipt,fact}]});
      return packet(JSON.stringify({style:'annal',order:[receipt]}));
    }
    assert.deepEqual(tools.map(t=>t.function.name).sort(),
      ['applyDayLandTax','closeMatter','inspectDayLandTax','recordDayCloseout']);
    const used=messages.filter(m=>m.role==='assistant').flatMap(m=>m.tool_calls||[]);
    const step=used.length;
    if(!step)return packet('',[call('inspectDayLandTax',{matter},step)]);
    if(step===1)return packet('',[call('applyDayLandTax',{matter},step)]);
    if(step<7){
      const face=call('closeMatter',{matter:'p/1/facet/day-'+(step-2),account:'本面只核日窗，不追加政务事实'},step);
      const closeout=()=>call('recordDayCloseout',{matter:'p/1/closeout/day-note',receipts:[receipt]},7);
      assert(receipt,'real independent verification must come before either later response');
      return packet('',step===6?[face,closeout()]:[face]);
    }
    assert.equal(step,8);return packet('仅核实原田赋。');
  });
  function original(g){
    const policies=g.fiscalConfig.taxPolicies.filter(p=>p.sourceId==='edict:'+edict);
    assert.equal(policies.length,1);
    const q=policies[0];
    assert.deepEqual([q.startDay,q.endDay,[...q.taxIds],[...q.regionKeys]],[1,31,['land_silver'],[region,tile]]);
    assert.equal(g._aiMemory.filter(n=>n?._refereeDayCloseout?.receipt===receipt).length,1);
  }
  await seal(1,1,original);
  assert.deepEqual(calc(c.GM),[0,...base.slice(1)]);assert.equal(postedMoney(c.GM),posted);
  assert.deepEqual([checks,stories,out.fixed],[1,1,10]);
  setJudge(neutralJudge);
  const assessments=[];
  const collect=c.CascadeTax.collect;
  c.CascadeTax.collect=function(opts){
    const result=collect.call(this,opts);
    if(opts.game===c.GM&&opts.turnDays===30){
      assert(result.ok);assert(!result.budget,'the official Tianqi account uses its native legacy cascade');
      assessments.push({day:TM.SimTime.now(opts.game),
        posted:[tax,liao,grain].map(t=>result.totals.contribByCategory[t.sourceTag||t.id]?.[name]||0)});
    }
    return result;
  };
  const monthChecks=[];
  function clocked(tick,day){
    assert.equal(tick.monthlyRan===true,day===30||day===60);
    if(tick.monthlyRan){
      monthChecks.push(day);
      assert.equal(c.GM._invInferTurn,undefined,'an ordinary keyless month does not reserve a qualified model turn');
    }
  }
  function publicMonth(day,reliefDays){
    const collected=assessments.find(r=>r.day===day);
    assert(collected,'actual native collection missing for day '+day);
    const read=TM.Referee.PublicHistory.readNativeLandLevy(c.GM).filter(x=>x.day===day);
    assert.equal(read.length,1,'true own public origin must be readable, not a forecast');
    const [x]=read;
    assert.deepEqual([x.name,x.reliefDays,x.unit,x.central],[name,reliefDays,'两',collected.posted[0]]);
    if(reliefDays===30)assert.deepEqual([x.assessed,x.central],[0,0]);
    else assert(x.central>0&&x.assessed>=x.central);
    assert(collected.posted[1]>0&&collected.posted[2]>0,'different duties continue to collect in their own units');
    return x;
  }
  await stepTo(30,null,clocked);publicMonth(30,30);await seal(30,2,original);const relief=publicMonth(30,30);
  await stepTo(31,null,clocked);assert(calc(c.GM).every(x=>x>0),'the exact charge resumes by day 31');
  await stepTo(60,null,clocked);publicMonth(60,0);await seal(60,3,original);const restored=publicMonth(60,0);
  await stepTo(61,null,clocked);await seal(61,4,original);
  assert.deepEqual(publicMonth(30,30),relief);assert.deepEqual(publicMonth(60,0),restored);
  assert.deepEqual(monthChecks,[30,60]);assert.deepEqual(assessments.map(x=>x.day),monthChecks,'reopening cannot collect the same month again');
  assert.deepEqual(out,{external:0,legacy:0,fixed:30});
  console.log('PASS full Tianqi native original, actual public land-tax relief and expiry, two assessed months and next window',
    JSON.stringify({traffic:out,assessments,rssKiB:process.resourceUsage().maxRSS}));
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;}).finally(stop);
