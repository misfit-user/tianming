'use strict';
// 用官方剧本原值、实际军饷账、补饷付款和 AI 上下文，不连接模型。照诏文认补饷的那套 12-31 删了，只测账。
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert').strict;
const web = process.env.TM_WEB_ROOT || path.resolve(__dirname, '..');
const open = name => JSON.parse(fs.readFileSync(path.join(web, '..', 'scenarios', name + '（官方）.json'), 'utf8'));
const ming = open('天启七年·九月');
function load(c, ...files) {
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(web, file + '.js'), 'utf8'), c, { filename: file + '.js' });
}
function fixture(stock = 20e6, grain = 13e6, scenario = ming) {
  const copy = v => JSON.parse(JSON.stringify(v));
  const led = stock => ({stock, available:stock, deficit:0, thisTurnIn:0, thisTurnOut:0});
  const P = { playerInfo:copy(scenario.playerInfo), fiscalConfig:copy(scenario.fiscalConfig), variables:copy(scenario.variables), conf:{} };
  const g = { sid:scenario.id, turn:2, playerInfo:P.playerInfo, fiscalConfig:P.fiscalConfig, vars:{},
    guoku:{money:stock,balance:stock,grain,cloth:5e5,unit:P.fiscalConfig.unit,ledgers:{money:led(stock),grain:led(grain),cloth:led(5e5)}},
    neitang:{money:2e6,grain:0,cloth:0}, armies:copy(scenario.military.initialTroops), officeTree:[], chars:[], facs:scenario.factions.map(({id,name})=>({id,name})),adminHierarchy:{player:{divisions:[]}} };
  const notices=[],body={innerHTML:''};
  const c = { P, GM:g, notices, body, checkPersonalityEvolution(){}, deepClone:copy, _dbg(){}, addEB:(t,s)=>notices.push(s), _getDaysPerTurn:()=>30,
    document:{readyState:'loading',addEventListener(){},getElementById:id=>id==='all-vars-body'?body:null},
    console:{log(){},warn(){},error(){}}, setTimeout(){}, clearTimeout(){}, setInterval(){}, clearInterval(){},
    fetch(){throw Error('测试禁止联网');}, SettlementPipeline:{register(){}}, EndTurnHooks:{register(){}}, GameHooks:{on(){},register(){}},
    finiteNumberOr:(v,d)=>Number.isFinite(Number(v))?Number(v):d, clamp:(v,min,max)=>Math.max(min,Math.min(max,v)) };
  c.window=c; c.globalThis=c; vm.createContext(c);
  load(c,'bundled-scenarios/manifest','tm-number-parser','tm-field-pipelines','tm-fiscal-statements','tm-public-treasury','tm-fiscal-engine','tm-fiscal-army-pay','tm-military','tm-military-arrears','tm-endturn-edict','tm-edict-outcomes','tm-edict-effects','tm-patches-start','tm-mechanics-world','tm-world','tm-topbar-vars');
  c._tmStartLoadVars(g.sid,scenario);
  const opening=c.MilitarySystems.initializeArmyArrears({game:g,scenario});
  // 补饷只走军饷账的唯一写口：点名哪几军由调用方给（按钮、裁判），不从诏文里认
  const settle=(...names)=>g.armies.filter(a=>names.length?names.includes(a.name):!a.funding?.selfSupplied&&a.payArrearsMonths>0)
    .map(a=>c.MilitarySystems.settleArmyArrears(a,{}));
  return { c, g, opening, find:name=>g.armies.find(a=>a.name===name), settle };
}
const east = '辽饷积欠', border = '九边欠饷总数';
let checks=0;
function eq(value,expected,label) { assert.deepEqual(value,expected,label); checks++; }
function balance(g) { return [g.guoku.money,g.guoku.ledgers.money.stock,g.vars[east].value,g.vars[border].value]; }
{
  const {c,g,opening,settle,find}=fixture();
  eq(opening.ok,true,'官方欠账成功登记');
  eq(balance(g),[20e6,20e6,144.39034,241.21502],'辽饷属于九边，按账列两换成万两');
  const ghost=find('东江镇军').quality;
  const autonomous=g.armies.filter(a=>a.funding?.selfSupplied).map(a=>a.payArrearsMonths);
  settle();
  eq(balance(g),[17514349.8,17514349.8,0,0],'按中央及本路真实欠额交割');
  eq(g.armies.filter(a=>!a.funding?.selfSupplied&&a.payArrearsMonths>0).length,0,'本剧本可付队伍无余欠');
  eq(g.armies.filter(a=>a.funding?.selfSupplied).map(a=>a.payArrearsMonths),autonomous,'屯军自给账不清零');
  eq(find('东江镇军').quality,ghost,'保留冒饷、虚额线索');
  settle('东江镇军');
  eq(balance(g),[17514349.8,17514349.8,0,0],'没有欠账就不扣第二笔');
  c._renderAllVarsBody();
  for(const txt of [c.body.innerHTML,c.buildAIContext(false),c.buildAIContext(true)]) {
    eq(/辽饷积欠/.test(txt)&&/不代表士卒实领/.test(txt),true,'显示清账口径');
    eq(/哗变警报不断|超 1000 万引全面哗变|辽饷积欠:[^\n]*⚠低/.test(txt),false,'不再显示开局警报');
  }
  g.turn++;
  g.guoku.money=g.guoku.balance=g.guoku.ledgers.money.stock=g.guoku.ledgers.money.available=0;
  const next=c.FixedExpense.collect({game:g,turnDays:30,force:true});
  eq(next.ok,true,'下一回合固定支出');
  eq(balance(g),[0,0,50.00022,77.31668],'新欠按军重现，不能永久消零');
}
{
  const {g,settle,find}=fixture();
  settle('东江镇军');
  eq(balance(g),[19845590,19845590,128.94934,225.77402],'只付东江镇');
  eq(find('东江水师').payArrearsMonths,5,'东江水师未被连带结清');
}
{
  const {g,settle}=fixture(850000);
  settle();
  eq(balance(g),[0,0,59.39034,156.21502],'库银不足只扣实付，欠银不清零');
}
{
  const {c,g}=fixture();
  const API=c.TM.MilitaryArrears;
  const v=g.vars[east];delete v.armyArrears;delete v.derived;v.value=215;
  API.syncVariables(g);
  eq(v.value,144.39034,'同剧本同变量旧档由清单恢复映射');
  delete v.armyArrears;delete v.derived;v.id='custom';v.value=215;
  API.syncVariables(g);
  eq(v.value,215,'同名自定义变量不覆盖');
  delete g.guoku.ledgers.money.deficitDetails.junxiang;
  API.syncVariables(g);
  eq(g.vars[border].value,241.21502,'缺账不推算零');
  eq(g.vars[border].desc.includes('待核'),true,'缺账明示');
}
{
  // 模型不能改派生出来的欠饷数；别的开支照落
  const {c,g}=fixture();
  const [e]=c.TM.EdictOutcomes.collect(g,{military:'补发欠饷'},g.turn);
  load(c,'tm-ai-change-pathutils','tm-ai-change-army','tm-ai-change-narrative','generated/tm-ai-change-applier.bundle');
  const ctx={input:{resolutionTurn:g.turn}};
  const p1={resource_changes:{[border]:123},changes:[{path:'vars.'+east+'.value',delta:-200,edictId:e.id}],
    fiscal_adjustments:[{target:'guoku',resource:'money',amount:300,kind:'expense',id:'else',name:'开仓赈济',sourceTag:'zhenzi',recurring:false}]};
  const E=c.TM.EdictEffects;
  E.begin(g,c.P,ctx,p1);
  eq(c.applyAITurnChanges(p1).ok,true,'主写回不因派生余额回滚');
  E.applyAuxiliary(g,ctx);E.finish(g,ctx,p1);
  eq(balance(g),[19999700,19999700,144.39034,241.21502],'欠饷数只跟军饷账走，别的开支照落');
}
for (const name of ['晚唐·开成五年','绍宋·建炎元年八月']) {
  const {g,settle}=fixture(20e6,13e6,open(name));
  eq(g.vars[east],undefined,name+'没有明代欠饷变量');
  settle();
  eq(g.guoku.unit.money,'贯',name+'保留本币');
  eq(g.guoku.money<20e6,name.startsWith('晚唐'),name+'只按已登记欠饷执行');
}
console.log('[smoke-edict-arrears-ledger] PASS '+checks+' assertions');
