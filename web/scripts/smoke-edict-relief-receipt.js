#!/usr/bin/env node
'use strict';
// 玩家反馈 C2 / C3：草稿采集 → 指定账库实拨 → 结构化写回 → 驿信 → 地方签收。
const assert=require('node:assert/strict'), h=require('./lib-player-error-regression');
const fixture=h.fixturePrefix('smoke-fiscal-ai-posting.js',"run('real central-local bridge",'fixture');
const short='发太仓银五百万两赈济陕西';
const known='从太仓拨银五百万两，赈济陕西布政使司。';
function setup(text=short,legacy=true){
  const c=fixture(legacy,'两'),G=c.GM;
  Object.assign(G,{vars:{},letters:[],memorials:[],_capital:'京师',_edictTracker:[],edicts:[],activeDisasters:[{region:'陕西'},{region:'河南'}]});
  const region=G.adminHierarchy.player.divisions[0];
  region.name='陕西布政使司';region.disaster={active:true};
  G.fiscal={regions:{r:{name:region.name,ledgers:{money:100,grain:50,cloth:20}}}};
  region.fiscal=G.fiscal.regions.r;
  G.chars=[{id:'b',name:'孙传庭',alive:true,location:'商州',faction:'甲'}];
  c.P.playerInfo.factionName='甲';c.P.conf={};
  c.FiscalEngine.addToGuoku({money:19999000},'实测起始',G);
  G.guoku.unit={money:'两',grain:'石',cloth:'匹'}; // This legacy treasury fixture explicitly models a silver book.
  let n=0,rng=0;
  c.Math=Object.create(Math);c.Math.random=()=>0.37+(++rng)/1000;
  Object.assign(c,{_$:id=>id==='edict-eco'?{value:text}:null,uid:()=>String(++n),recordPlayerDecision(){},addEB(){},_dbg(){},
    generateChancellorSuggestions:()=>[],resetTurnChanges(){},toast(){},findCharByName:name=>G.chars.find(ch=>ch.name===name),
    _isSameLocation:(a,b)=>a===b,_reactToEdicts(){}});
  for(const fn of ['tm-number-parser.js','tm-economy-engine.js','tm-edict-parser.js','tm-guoku-engine.js','tm-endturn-edict.js','tm-edict-effects.js','tm-edict-outcomes.js','tm-endturn-prep.js'])h.load(c,fn);
  return {c,G,region};
}
function funds(G,paid){
  for(const n of [G.guoku.balance,G.guoku.money,G.guoku.ledgers.money.stock])assert.equal(n,20000000-paid);
  assert.equal(G.guoku.ledgers.money.thisTurnOut||0,paid);
}
function post(text) {
  const {G,c,region}=setup(text);
  c._endTurn_collectInput();funds(G,5000000);
  assert.equal(G.transferOrders.length,1);const r=G.transferOrders[0];assert.equal(r.toRegion,'r');
  const details=Object.values(G.guoku.ledgers.money.sinkDetails).flat().filter(d=>d.id===r.id);
  assert.equal(details.length,1);assert.equal(details[0].amount,5000000);assert(details[0].name.includes('陕西'));
  assert.equal(r.amount,5000000);assert.equal(r.deliveredAmount,0);assert(!G.activeDisasters.some(d=>d._relieved));
  assert(G._edictExecutionReport.includes(r.id));assert(G._edictExecutionReport.includes('5000000'));
  c._endTurn_collectInput();funds(G,5000000);assert.equal(G.transferOrders.length,1);
  G.turn=r.expectedEndTurn;c.EconomyLinkage.processTransferOrders(1);
  assert.equal(r.status,'completed');assert.equal(region.fiscal.ledgers.money,100+r.deliveredAmount);
  assert(G.activeDisasters[0]._relieved&&region.disaster._relieved);assert(!G.activeDisasters[1]._relieved);
}
function nativeSetup(grant,text) {
  const {G,c}=setup(text);
  for(const f of ['tm-start-contracts.js','tm-start-world.js','tm-native-fiscal-adapter.js'])h.load(c,f);
  G.chars.push({id:'a',alive:true,name:'主角',faction:'甲'});
  G.startContext={schemaVersion:'tm-start-context/1',playerCharacterId:'a',playerFactionId:'A'};
  G.nativeWorld={authority:{characterId:'a',status:'active',grants:grant?['treasury']:[],jurisdiction:{factionIds:['A']}},
    accounts:[{id:'bank',kind:'public',resource:'money',unit:'两',ownerFactionId:'A',balance:20000000,flowModel:{type:'none'}}]};
  c.TM.NativeFiscal.bind(G,true);
  assert.equal(c.TM.NativeWorld.allowed(G,'treasury','A'),grant);
  return {c,G};
}
function native(grant, mismatch=false) {
  const {c,G}=nativeSetup(grant,mismatch?short.replace('两','贯'):short);
  c._endTurn_collectInput();funds(G,grant&&!mismatch?5000000:0);
  assert.equal(G.nativeWorld.accounts[0].balance,G.guoku.balance);
  assert.equal((G.transferOrders||[]).length,grant&&!mismatch?1:0);
}
function ai(field,independent=false) {
  const {G,c}=setup(known,false);
  G._edictTracker=[{id:'ed1',content:known,category:'经济',turn:G.turn,status:'pending'}];
  c.processEdictEffects(known,'经济');funds(G,5000000);
  const ids=independent?{operationId:'grant-2'}:{edictId:'ed1',operationId:'ed1'};
  const ctx={input:{edicts:{economic:known}},apply:{}};
  const p={_strictValidation:true,_commitMode:'per-item',edict_feedback:independent?[]:[{edictId:'ed1',status:'completed',feedback:'已发',effectRefs:[field+'[0]']}]};
  const reason=independent?'第二笔独立赈济':known;
  p[field]=[field==='central_local_actions'?{action:'transfer_to_region',fromAccount:'guoku.money',region:'陕西布政使司',amount:5000000,purpose:'disaster_relief',reason,...ids}
    :{id:'row',target:'guoku',kind:'expense',resource:'money',amount:5000000,name:'陕西赈济',sourceTag:'qita',reason,...ids}];
  c.TM.EdictEffects.begin(G,c.P,ctx,p);
  const r=c.applyAITurnChanges(p);assert(r.ok,JSON.stringify(r.applied.failed));
  c.TM.EdictEffects.finish(G,ctx,p);
  funds(G,independent?10000000:5000000);
}
const tests=[
  {name:'原文实拨、入账、再采集不重扣、到账才标受赈',fn:()=>post(short)},
  {name:'传统写法也不叠扣十五万',fn:()=>post(known)},
  {name:'原生财政真账户及授权',fn:()=>native(true)},
  {name:'无国库授权不允许实拨',fn:()=>native(false)},
  {name:'两项独立拨款分别结算',fn(){
    const {G,c}=setup(short+'；另发太仓银一百万两赈济陕西。');c._endTurn_collectInput();funds(G,6000000);assert.equal(G.transferOrders.length,2);
  }},
  {name:'自动驿信送达不会再次收款',fn(){
    const {G,c}=setup(known+'告孙传庭知悉。');c._endTurn_collectInput();funds(G,5000000);
    const letter=G.letters[0];G.turn++;letter.status='delivered';
    h.extracted(c,'tm-hongyan-office.js',['_ltUpdateEdictTrackerForLetter','_ltApplyFormalPolicyOnDelivery']);
    c._ltApplyFormalPolicyOnDelivery(letter);funds(G,5000000);
  }}
];
tests.push({name:'原生赈济账户单位不符不得实拨',fn:()=>native(true,true)});
for(const text of ['严禁'+short,'已'+short,'上月已经'+short,'取消'+short,'奏报：'+short,'查明上回'+short+'一事','不得'+short,'计划'+short,short.replace('五百万两','五百万两或四百万两'),short.replace('陕西','未知地方'),short.replace('五百万','五千万')]) {
  tests.push({name:text+'：不得降档扣款',fn(){const {G,c}=setup(text);c._endTurn_collectInput();funds(G,0);assert(!(G.transferOrders||[]).length);}});
}
for(const field of ['central_local_actions','fiscal_adjustments']) for(const independent of [false,true]) {
  tests.push({name:field+(independent?'：独立等额仍生效':'：同一实拨不得重扣'),fn:()=>ai(field,independent)});
}
tests.push({name:'三官方区划真源：原省名与简称均解析到真实 ID',fn(){
  const path=require('path'),fs=require('fs'),dir=path.resolve(__dirname,'../../scenarios');
  const files=fs.readdirSync(dir).filter(x=>x.endsWith('（官方）.json'));assert(files.length>=3);
  for(const file of files){
    const data=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
    const region=data.adminHierarchy.player.divisions.find(x=>x.name==='陕西布政使司')||data.adminHierarchy.player.divisions[0];
    const {unit}=data.fiscalConfig;
    const original='发太仓'+(unit.money==='两'?'银':'钱')+'五百万'+unit.money+'赈济'+(region.name==='陕西布政使司'?'陕西':region.name);
    const {c,G}=setup(original);
    G.guoku.unit=unit;G.fiscalConfig={unit};
    G.adminHierarchy=data.adminHierarchy;delete G.fiscal;
    G.adminHierarchy.player.divisions.forEach(r=>c.FiscalEngine._ensureRegionFiscal(r,null));
    c._endTurn_collectInput();funds(G,5000000);assert.equal(G.transferOrders[0].toRegion,region.id);
  }
}});
for(const type of ['旧式','原生'])for(const mode of ['同文双诏','已有编号','次回合新诏','草稿镜像','待确认']){
  tests.push({name:type+mode+'：编号优先，复采不重付',fn(){
    const raw=mode==='草稿镜像'?short:'';
    const {G,c}=type==='原生'?nativeSetup(true,raw):setup(raw);
    const issue=id=>({id,text:short,turn:G.turn,status:'promulgated'});
    G.edicts=[issue('one')];
    if(mode==='次回合新诏'){
      c._endTurn_collectInput();funds(G,5000000);
      G.turn++;
    }
    if(mode!=='草稿镜像')G.edicts.push(issue('two'));
    if(mode==='待确认')G.edicts[1].status='draft';
    if(mode==='已有编号')G._edictTracker=G.edicts.map(e=>({id:e.id,content:short,status:'pending',turn:G.turn,category:'诏书'}));
    const expected=mode==='草稿镜像'||mode==='待确认'?['one']:['one','two'];
    for(let i=0;i<2;i++){
      c._endTurn_collectInput();funds(G,expected.length*5000000);
      assert.deepEqual(Array.from(G.transferOrders,x=>x.edictId),expected);
      assert.deepEqual(Array.from(G._edictTracker,x=>x.id),expected);
      assert.ok(G._edictTracker.every(x=>x._reliefReceipts.length===1));
      if(type==='原生')assert.equal(G.nativeWorld.accounts[0].balance,G.guoku.balance);
    }
  }});
}
for(const head of ['暂未','未曾','昨曾','有司奏请','奏请','有司建议','户部拟请','听闻','尚未','转述：','未获准']){
  tests.push({name:head+'不是实拨授权',fn(){
    const {G,c}=setup(head+short);const r=c.EdictParser.tryExecute(head+short,{},{});assert(!r.ok);
    c._endTurn_collectInput();funds(G,0);assert.equal((G.transferOrders||[]).length,0);
  }});
}
tests.push({name:'多省仅一处可识别也不独断实拨',fn(){
  const {G,c}=setup(short+'、河南');c._endTurn_collectInput();funds(G,0);
}});
for(const [scope,price,tier] of [['州县','五万','county'],['一省','十五万','regional'],['普天','五十万','national']]){
  tests.push({name:'开仓菜单'+scope+'按档执行且不另发赈款',fn(){
    const text='开仓赈济'+scope+'，由帑廪拨赈款约'+price+'两以济饥民。着户部即行勘灾散赈，毋使流离。';
    const {G,c}=setup(text);const calls=[];
    const invoke=c.GuokuEngine.Actions.openGranary;
    c.GuokuEngine.Actions.openGranary=function(scale){calls.push(scale);return invoke.apply(this,arguments);};
    c._endTurn_collectInput();assert.deepEqual(calls,[tier]);assert.equal((G.transferOrders||[]).length,0);
    for(const altered of ['不得'+text,text.replace(price,'三万'),text.replace(scope,'陕西')])
      assert(!c.extractEdictFiscalActions(altered).some(a=>a.type==='openGranary'));
  }});
}
tests.push({name:'结构化赈款简称也不越过本方区划或否决',fn(){
  const {G,c}=setup();const ctx={source:'ai-structured-policy',field:'central_local_actions',expectedType:'central_local_finance'};
  c.TM.AIChange.PathUtils.findDivisionByNameFuzzy=()=>({id:'foreign',name:'河南布政使司'});
  for(const [text,region] of [['诏令：下拨河南银40000两赈济水灾。','河南'],['不得下拨陕西银40000两赈济水灾。','陕西']]){
    const r=c.EdictParser.tryExecute(text,{action:'transfer_to_region',region,amount:40000,purpose:'disaster_relief'},ctx);assert(!r.ok);
  }
  funds(G,0);assert.equal((G.transferOrders||[]).length,0);
}});
h.run(tests);
