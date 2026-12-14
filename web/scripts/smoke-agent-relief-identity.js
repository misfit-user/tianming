#!/usr/bin/env node
'use strict';
// 实际采集端与 Agent / SC1 分别重放；不能用同省同额或理由近似代替玩家的稳定诏号。
const assert=require('node:assert/strict'),h=require('./lib-player-error-regression');
const {setup,short,nativeSetup,funds}=h.fixturePrefix('smoke-edict-relief-receipt.js','function ai(','{setup,short,nativeSetup,funds}');
const tests=[];
function prepare(mode,src=short){
  const {G,c}=mode==='legacy'||mode==='formal'?setup(src,mode==='legacy'):nativeSetup(mode==='native',src);
  c._endTurn_collectInput();h.load(c,'tm-endturn-agent-write-tools.js');
  const edictId=G._edictTracker[0].id;
  const paid=mode==='denied'||src!==short?0:5000000;
  function check(n){
    funds(G,n);
    if(G.nativeWorld)assert.equal(G.nativeWorld.accounts[0].balance,G.guoku.money);
  }
  check(paid);
  const ctx={GM:G,P:c.P,input:{resolutionTurn:G.turn},apply:{}};
  const treasury={account:'guoku',currency:'money',delta:-5000000};
  const fiscal={kind:'expense',amount:5000000,target:'guoku',name:'陕西赈济',resource:'money',action:'add'};
  function action(name,args={}){
    const input=Object.assign({edictId,reason:short},name==='adjust_treasury'?treasury:fiscal,args);
    return c.TM.Endturn.AgentWriteTools.handleSync(name,input,ctx);
  }
  function structured(field,args={}){
    const input=Object.assign({edictId,reason:short},field==='central_local_actions'?
      {action:'transfer_to_region',fromAccount:'guoku.money',region:'陕西布政使司',amount:5000000,purpose:'disaster_relief'}:
      fiscal,args);
    const p={_strictValidation:true,_commitMode:'per-item',[field]:[input]};
    c.TM.EdictEffects.begin(G,c.P,ctx,p);
    const result=c.applyAITurnChanges(p);assert(result.ok,JSON.stringify(result.applied.failed));
    c.TM.EdictEffects.finish(G,ctx,p);return ctx.apply.edictEffectState.descriptors;
  }
  return {G,action,check,structured};
}
for(const mode of ['legacy','formal','native','denied']){
  for(const tool of ['adjust_treasury','adjust_fiscal_item'])tests.push({name:mode+' '+tool+'：同号真实实拨只认一次，无授权不得代付',fn(){
    const {G,action,check}=prepare(mode),r=action(tool,{effectId:'mirror'});
    check(mode==='denied'?0:5000000);
    assert.equal(r.ok,mode!=='denied');assert.equal(r.changed,false);
    if(mode==='denied')assert.match(r.text,/授权/);
    else assert.equal(r.result.orderId,G.transferOrders[0].id);
  }});
  if(mode==='denied')for(const field of ['central_local_actions','fiscal_adjustments'])tests.push({name:field+'：原生无授权同号代付不能绕过拒绝',fn(){
    const {check,structured}=prepare(mode),d=structured(field);
    check(0);assert(d.some(x=>x.status==='blocked'&&/授权/.test(x.note)));
  }});
}
for(const tool of ['adjust_treasury','adjust_fiscal_item'])for(const [name,args,total]of [
  ['新款号',{operationId:'separate-grant'},10000000],
  ['不同用途',{name:'河工款',reason:'修堤银'},10000000],
  ['近似正文无诏号',{edictId:undefined,reason:'陕西赈济拨款五百万两'},10000000],
  ['不同金额',{amount:1000000,delta:-1000000},6000000],
  ['异地拨款',{regionId:'elsewhere'},10000000]
])tests.push({name:tool+'：'+name+'单独入账',fn(){
  const {action,check}=prepare('legacy'),r=action(tool,args);assert(r.ok&&r.changed,r.text);check(total);
}});
for(const field of ['central_local_actions','fiscal_adjustments'])tests.push({name:field+'：同额无号独立款不被误吞',fn(){
  const {structured,check}=prepare('formal');structured(field,{edictId:undefined,reason:'陕西灾赈五百万两'});check(10000000);
}});
for(const tool of ['adjust_treasury','adjust_fiscal_item'])for(const reason of ['陕西赈银五百万两','奉诏给陕西拨赈银','依原单拨出'])tests.push({name:tool+'：'+reason+'对应已实拨回执',fn(){
  const {G,action,check}=prepare('legacy');
  const args=tool==='adjust_treasury'?{reason}:{name:'陕西赈银',reason};
  if(reason!=='陕西赈银五百万两')args.orderId=G.transferOrders[0].id;
  if(reason==='依原单拨出')args.name='按令支出';
  const r=action(tool,args);
  check(5000000);assert(r.ok&&!r.changed);assert.equal(r.result.orderId,G.transferOrders[0].id);
}});
for(const tool of ['adjust_treasury','adjust_fiscal_item'])tests.push({name:tool+'：原生无权的赈银转述拒绝，非诏令的世界支出不干预',fn(){
  const {action,check}=prepare('denied');
  const grant={reason:'陕西赈银五百万两'};
  if(tool==='adjust_fiscal_item')grant.name='陕西赈银';
  const blocked=action(tool,grant);
  assert(!blocked.ok&&!blocked.changed);assert.match(blocked.text,/授权/);check(0);
  const independent=action(tool,{...grant,edictId:undefined});assert(independent.ok&&independent.changed);check(5000000);
}});
for(const src of ['不得'+short,short+'、河南',short.replace('陕西','未知地方'),short.replace('两','贯'),short.replace('五百万','五千万')]){
  tests.push({name:src+'：同一被拒原令不可借 Agent 或 SC1 再扣，不影响另款',fn(){
    const {action,structured,check}=prepare(src.includes('贯')?'native':'legacy',src);
    const amount=src.includes('五千万')?50000000:5000000;
    for(const tool of ['adjust_treasury','adjust_fiscal_item']){
      const r=action(tool,{reason:src,amount,delta:-amount});
      check(0);assert(!r.ok&&!r.changed,r.text);
    }
    for(const field of ['central_local_actions','fiscal_adjustments']){
      const d=structured(field,{reason:src,amount});check(0);assert(d.some(x=>x.status==='blocked'));
    }
    const independent=action('adjust_treasury',{operationId:'another',reason:'另批修堤款'});
    assert(independent.ok&&independent.changed);check(5000000);
  }});
}
h.run(tests);
