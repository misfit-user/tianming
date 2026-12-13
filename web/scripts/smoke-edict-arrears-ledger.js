'use strict';
// 用官方剧本原值、实际军饷账、补饷付款和 AI 上下文，不连接模型。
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
  return { c, g, opening, find:name=>g.armies.find(a=>a.name===name), pay:text=>c.applyEdictActions(c.extractEdictActions(text)) };
}
const all = '着户部将所欠军饷全数结清', named = '速发东江镇粮饷，以安军心';
const east = '辽饷积欠', border = '九边欠饷总数';
let checks=0;
function eq(value,expected,label) { assert.deepEqual(value,expected,label); checks++; }
function balance(g) { return [g.guoku.money,g.guoku.ledgers.money.stock,g.vars[east].value,g.vars[border].value]; }
function submit(c,g,text) {
  const [e]=c.TM.EdictOutcomes.collect(g,{military:text},g.turn);
  const task={id:'order',sourceId:'edict:'+e.id,task:text,sourceText:text,assignedTurn:g.turn};
  return { e, task, proof:()=>c.TM.MilitaryArrears.verifiedTask(g,task) };
}
{
  const {c,g,opening,pay,find}=fixture();
  const parse=t=>c.extractEdictActions(t).payArrears;
  eq(opening.ok,true,'官方欠账成功登记');
  eq(parse(all)[0]?.all,true,'名词在前：所欠军饷全数结清');
  eq(parse(named)[0]?.names.join('、'),'东江镇军','东江镇只指东江镇军');
  eq(parse('着户部速拨东江镇欠饷')[0]?.names.join('、'),'东江镇军','镇名仅可补军字');
  eq(parse('结清祖氏家丁军饷')[0]?.names.join('、'),'宁远副总兵·祖氏家丁','分隔符后的完整军名');
  eq(parse('补发东江镇军、东江水师积欠军饷')[0]?.names.join('、'),'东江镇军、东江水师','全列明才执行');
  eq(parse('暂停发饷；'+named)[0]?.all,false,'分号隔开的独立命令');
  eq(parse('命户部清偿欠饷。\n着吏部核议。').length,1,'不同政令栏以换行分开');
  for(const t of ['不得补发欠饷','着户部将所欠军饷暂不结清','暂停发军饷','各军所欠军饷已结清','全军军饷未发','是否补发欠饷？',
    '下月发全军军饷','待库银充足，着户部将所欠军饷全数结清','若有余款，补发全部欠饷','补发欠饷；暂缓执行',
    '拨银五万两补发全军欠饷','补发两月军饷','补发东江镇欠饷三万两','速发闽军欠饷','速发三边欠饷','速发东江镇及不明镇粮饷',
    '着户部查清欠饷','查报所欠军饷','补饷交割：已实付，尚欠0','上月奏称“补发全军欠饷”。','东江镇欠饷，余皆停发']) {
    eq(parse(t).length,0,'不自动支出：'+t);
  }
  eq(balance(g),[20e6,20e6,144.39034,241.21502],'辽饷属于九边，按账列两换成万两');
  const ghost=find('东江镇军').quality;
  const autonomous=g.armies.filter(a=>a.funding?.selfSupplied).map(a=>a.payArrearsMonths);
  pay(all);
  eq(balance(g),[17514349.8,17514349.8,0,0],'按中央及本路真实欠额交割');
  eq(g.armies.filter(a=>!a.funding?.selfSupplied&&a.payArrearsMonths>0).length,0,'本剧本可付队伍无余欠');
  eq(g.armies.filter(a=>a.funding?.selfSupplied).map(a=>a.payArrearsMonths),autonomous,'屯军自给账不清零');
  eq(find('东江镇军').quality,ghost,'保留冒饷、虚额线索');
  pay('补发全部欠饷');
  eq(balance(g),[17514349.8,17514349.8,0,0],'重复命令不再扣款');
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
  const {g,pay,find}=fixture();
  pay(named);
  eq(balance(g),[19845590,19845590,128.94934,225.77402],'命令只付东江镇');
  eq(find('东江水师').payArrearsMonths,5,'东江水师未被连带结清');
  pay('将辽东所欠军饷全数结清');
  eq(balance(g),[18556096.6,18556096.6,0,96.82468],'辽东清而其余边镇仍欠');
  pay('着户部速发九边欠饷·安定军心。');
  eq(balance(g),[17587849.8,17587849.8,0,0],'九边清不波及京营、本路');
  eq(find('京营·五军营').payArrearsMonths,1,'京营不属九边');
  eq(find('福建水师').payArrearsMonths,2,'本路不属九边');
}
{
  const {c,g,pay,find}=fixture();
  const target=find('东江镇军');
  g.armies.push({...target,id:'duplicate'});
  eq(c.extractEdictActions(named).payArrears.length,0,'重名不猜');
  g.armies.pop();
  const parsed=c.extractEdictActions(named);
  target.faction='别国';
  c.applyEdictActions(parsed);pay(named);
  eq(g.guoku.money,20e6,'执行前归属变化，点名亦不支付外军');
  target.faction='明朝廷';target.destroyed=true;
  pay(named);
  eq(g.guoku.money,20e6,'已解散不付');
}
{
  const {c,g,pay}=fixture(850000);
  const {e,proof}=submit(c,g,all);
  const payload={edict_feedback:[{edictId:e.id,status:'completed',feedback:'军饷已结清',progressPercent:100}]};
  c.TM.EdictOutcomes.receive(g,payload,{military:all},g.turn,[]);
  pay(all);
  eq(e.status,'partial','先口头报完成，实际短发必须回退');
  eq(e.outcomes[0].feedback.includes('实拨钱850000两'),true,'只保留本诏一份实拨汇总');
  eq(proof(),null,'不足不核销');
  c.TM.EdictOutcomes.receive(g,payload,{military:all},g.turn,[]);
  eq(e.outcomes[0].status,'partial','后到的口头报完成仍以实拨为准');
  eq(balance(g),[0,0,59.39034,156.21502],'库银不足只扣实付，欠银不清零');
  eq(c.notices.some(s=>s.includes('仍有余欠')),true,'披露短发');
}
{
  const {c,g,pay}=fixture(20e6,0);
  const {proof}=submit(c,g,'补发九边欠饷');
  pay('补发九边欠饷');
  eq(g.vars[east].value,0,'银和粮单列');
  eq(g.vars[east].desc.includes('另欠粮56661石'),true,'欠粮不折银、未全清');
  eq(proof(),null,'缺粮不核销');
}
{
  const {c,g,pay}=fixture();
  const {e,proof}=submit(c,g,named);
  e._letterIds=['mail'];g.letters=[{id:'mail',status:'sent'}];pay(named);
  eq(g.guoku.money,20e6,'在途不先交割');
  g.letters[0].status='delivered';e.status='cancelled';pay(named);
  eq(g.guoku.money,20e6,'撤回不交割');
  eq(proof(),null,'未执行无凭据');
}
{
  const {c,g,pay}=fixture();
  const order='命毕自严将东江镇所欠军饷全数结清。';
  g.chars=[{id:'bi',name:'毕自严',faction:'明朝廷'}];
  const {e,task,proof}=submit(c,g,order);
  load(c,'tm-ai-change-pathutils','tm-ai-change-army','tm-ai-change-narrative','generated/tm-ai-change-applier.bundle');
  const ctx={input:{resolutionTurn:g.turn,edictActions:c.extractEdictActions(order)}};
  const p1={resource_changes:{[border]:123},changes:[{path:'vars.'+east+'.value',delta:-200,edictId:e.id}],
    fiscal_adjustments:[{target:'guoku',resource:'money',amount:154410,kind:'expense',id:'pay',name:'补发军饷',sourceTag:'junxiang',recurring:false,edictId:e.id},
      {target:'guoku',resource:'money',amount:300,kind:'expense',id:'else',name:'开仓赈济',sourceTag:'zhenzi',recurring:false}]};
  const E=c.TM.EdictEffects;
  E.begin(g,c.P,ctx,p1);
  eq(c.applyAITurnChanges(p1).ok,true,'主写回不因派生余额回滚');
  E.applyAuxiliary(g,ctx);E.finish(g,ctx,p1);
  eq(balance(g),[19999700,19999700,144.39034,241.21502],'同源费用不提前扣，无关开支仍执行，AI 不可改派生数');
  pay(order);
  eq(balance(g),[19845290,19845290,128.94934,225.77402],'实际只扣一笔补饷');
  eq(proof()?.ok,true,'同源全额交割可核销');
  load(c,'tm-endturn-agent-write-tools');
  const agent=c.TM.Endturn.AgentWriteTools;
  const op={edictId:e.id,reason:'补发东江镇欠饷'};
  eq(agent.handleSync('adjust_treasury',{...op,delta:-154410,account:'guoku'},ctx).ok,false,'Agent 不能再扣同一笔');
  eq(agent.handleSync('adjust_fiscal_item',{...op,target:'guoku',amount:154410,kind:'expense',name:'补发军饷'},ctx).ok,false,'Agent 岁出流水不能再扣同一笔');
  eq(g.guoku.money,19845290,'Agent 重复写口不动实账');
  eq(agent.handleSync('adjust_treasury',{edictId:e.id,reason:'赈济',delta:-1,account:'guoku'},ctx).ok,true,'非军饷费用不受影响');
  eq(g.guoku.money,19845289,'非军饷费用另行扣减');
  task.task+='另查案';eq(proof(),null,'复合任务不凭补饷核销');task.task=order;
  const id=e._armyPayReceipt.payments[0],saved=g._publicLiabilityPayments[id];
  delete g._publicLiabilityPayments[id];eq(proof(),null,'只见零余额不能核销');
  g._publicLiabilityPayments[id]=saved;
  const original=saved.result.id;saved.result.id='mismatched';eq(proof(),null,'同额但非同军债项不可核销');
  saved.result.id=original;g.turn++;
  g.guoku.money=g.guoku.balance=g.guoku.ledgers.money.stock=g.guoku.ledgers.money.available=0;
  c.FixedExpense.collect({game:g,turnDays:30,force:true});
  eq(proof(),null,'复欠不能复用旧凭据');
}
{
  const {c,g,pay}=fixture();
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
  const before=JSON.stringify(g);
  assert.throws(()=>pay(all),/奉诏补饷失败/);checks++;
  eq(JSON.stringify(g),before,'账簿异常保留整道诏令回滚');
}
for (const name of ['晚唐·开成五年','绍宋·建炎元年八月']) {
  const {g,pay}=fixture(20e6,13e6,open(name));
  pay('补发九边欠饷');
  eq(g.guoku.money,20e6,name+'无九边映射，不扩大到全军');
  eq(g.vars[east],undefined,name+'没有明代欠饷变量');
  pay(all);
  eq(g.guoku.unit.money,'贯',name+'保留本币');
  eq(g.guoku.money<20e6,name.startsWith('晚唐'),name+'只按已登记欠饷执行');
}
// 同一诏令既可包含补饷，也可同时有其他收支。先走正式 AI 账务写口，再走原定的诏令交割。
{
  const simple='补发东江镇军欠饷。',mixed='补发东江镇军欠饷；另拨国库六十两入内帑修缮。';
  const debit={id:'wages',target:'guoku',kind:'expense',resource:'money',amount:154410,name:'补发东江镇军欠饷',sourceTag:'junxiang',recurring:false};
  const out={...debit,id:'out',amount:60,name:'国库拨入内帑修缮'},inc={...out,id:'in',target:'neitang',kind:'income',sourceTag:'qita'};
  function run(text,rows,opts={}){
    const {c,g,find}=fixture(opts.stock),{e}=submit(c,g,text),E=c.TM.EdictEffects;
    load(c,'tm-ai-change-pathutils','tm-ai-change-army','tm-ai-change-narrative','generated/tm-ai-change-applier.bundle');
    const ctx={input:{resolutionTurn:g.turn,edictActions:c.extractEdictActions(text)}};
    if(opts.status)e.status=opts.status;
    if(opts.letter)e._letterIds=['unreceived'];
    if(opts.extraOrder)submit(c,g,'另诏修桥。');
    const p1={_commitMode:'per-item',_strictValidation:true,fiscal_adjustments:rows.map(row=>({edictId:e.id,...row})),
      edict_feedback:[{edictId:e.id,status:'executing',feedback:'户部正在核验',effectRefs:opts.refs||[],clauses:opts.clauses||[]}],
      resource_changes:opts.resources||{},changes:(opts.changes||[]).map(row=>({edictId:e.id,...row})),
      edict_lifecycle_update:opts.lifecycle?[{edictId:e.id,currentEffects:opts.lifecycle}]:[]};
    const before=JSON.stringify(g);
    E.begin(g,c.P,ctx,p1);eq(JSON.stringify(g),before,'去重预览不得写账');
    const result=c.applyAITurnChanges(p1);
    eq(result.ok&&!result.partial,true,'保留完整的有效调拨：'+JSON.stringify(result.applied?.failed));
    E.applyAuxiliary(g,ctx);E.finish(g,ctx,p1);
    const fee=g.guoku.money;
    c.applyEdictActions(ctx.input.edictActions);
    return [fee,g.guoku.money,g.neitang.money,find('东江镇军').payArrearsMonths];
  }
  const once=[20e6,19845590,2e6,0];
  function linked(content,ref='fiscal_adjustments[0]'){
    return {clauses:[{content,status:'completed',effectRefs:[ref]}]};
  }
  const alias='补发东江镇欠饷',other='补发东江水师欠饷',investigation='东江镇军欠饷案查办费用';
  const separate=[19845590,19691180,2e6,0];
  eq(run(simple,[debit],linked(alias)),once,'条款只省镇军的军字，同一支实账不能再扣');
  eq(run(mixed,[debit],linked(alias)),once,'合诏中按同一明确目标核对缩写');
  eq(run(mixed,[debit,out,inc],linked(alias)),[19999940,19845530,2000060,0],'缩写不影响另项真实调拨');
  eq(run(simple,[],{resources:{国库:-154410},...linked('东江镇军补饷','resource_changes.国库')}),once,'资源镜像所指短标题仍需同军同额');
  eq(run(mixed,[],{resources:{国库:-154410},...linked('另拨国库六十两入内帑修缮','resource_changes.国库')}),separate,'同额资源明确另指，不从补饷扣除');
  eq(run(simple,[debit,{...debit,id:'investigate',name:investigation,amount:60}]),[19999940,19845530,2e6,0],'涉及欠饷的查办费不是支付军饷');
  eq(run(simple,[{...debit,name:'补发东江镇军欠饷道路修缮'}],linked(alias)),separate,'同额也须为完整付款用途，不截取标题中的发饷动词');
  eq(run(simple,[{...debit,name:other}],linked(alias)),separate,'款项本身点名另一军不能按条款略称核销');
  for(const reason of [investigation,other]){
    eq(run(simple,[{...debit,name:'军饷',reason}],linked(alias)),separate,'通用科目不得覆盖明确用途：'+reason);
  }
  eq(run(simple,[{...debit,name:'军饷',reason:alias}],linked(alias)),once,'通用科目下有同一用途、同军和同额仍可核实');
  for(const content of [other,'补发东江镇及不明镇欠饷','补发全军欠饷',alias+'；另修道路','暂缓补发东江镇欠饷']){
    eq(run(mixed,[debit],linked(content)),separate,'不同、无效或不完整的分款不能猜：'+content);
  }
  eq(run(mixed,[debit],{clauses:[...linked(alias).clauses,...linked(other).clauses]}),separate,'两条分款同时指向一笔支出不猜');
  eq(run(simple,[],{resources:{国库:-60},...linked(alias,'resource_changes.国库')}),[19999940,19845530,2e6,0],'仅有缩写但数额无关的资源变化保留');
  eq(run(mixed,[debit,out,inc]),[19999940,19845530,2000060,0],'合诏仅剔军饷重复支出，保留两库互拨');
  eq(run(simple,[debit,{...out,amount:154410},{...inc,amount:154410}]),[19845590,19691180,2154410,0],'军饷同标签同额的另笔两库互拨必须守恒');
  eq(run(simple,[debit,{...out,name:'运饷道路修缮'}]),[19999940,19845530,2e6,0],'军饷科目下其他开支仍执行');
  eq(run(simple,[debit,{...debit,id:'relief',name:'赈灾',sourceTag:'zhenzi'}]),[19845590,19691180,2e6,0],'等额赈款不按补饷删除');
  eq(run(simple,[{...debit,kind:'开支',target:'太仓库'}]),once,'财政中文别名');
  eq(run(simple,[{...debit,kind:'expenditure',target:'taicangku'}]),once,'财政英文别名');
  eq(run(simple,[{...debit,target:'公帑',kind:'耗费'}]),once,'公帑耗费别名');
  eq(run(simple,[{subject:'太仓银库',action:'补发东江镇军欠饷',amount:-154410}]),once,'旧协议的 subject/action 不能绕过');
  eq(run(simple,[],{resources:{'国库':-154410}}),once,'唯一纯令、唯一无名数额与本次实际欠额吻合');
  eq(run(simple,[debit],{resources:{'国库':-154410},refs:['resource_changes.国库']}),once,'绑定的资源镜像不可先扣');
  eq(run(simple,[],{lifecycle:{'国库':-154410}}),once,'生命周期不能先扣');
  eq(run(simple,[],{changes:[{path:'guoku.balance',delta:-154410}]}),once,'同令 changes 不能先扣');
  eq(run(simple,[],{changes:[{path:'guoku.money',value:19845590}]}),once,'同令指定目标余额不可先扣');
  eq(run(simple,[{...debit,amount:60000}],{stock:60000}),[60000,0,2e6,4],'部分可付金额保留给军饷账');
  eq(run(simple,[],{stock:60000,lifecycle:{'国库':-60000}}),[60000,0,2e6,4],'生命周期按本次可付的部分余额去重');
  eq(run(simple,[],{resources:{'国库':-154410},extraOrder:true}),[19845590,19691180,2e6,0],'多令无归属的数额不能猜');
  eq(run(simple,[{...debit,id:'other',name:'道路维护',amount:40,edictId:undefined}]),[19999960,19845550,2e6,0],'无绑定的一般军费不能吞掉');
  eq(run(simple,[],{lifecycle:{'国库':-60}}),[19999940,19845530,2e6,0],'不同金额的阶段成本保留');
  eq(run(simple,[],{changes:[{path:'guoku.money',delta:-154410,reason:'赈灾'}]}),[19845590,19691180,2e6,0],'有独立用途的同额数值仍执行');
  for(const opt of [{status:'cancelled'},{status:'pending_delivery'},{letter:true}]){
    eq(run(simple,[debit],{...opt,lifecycle:{'国库':-154410}}),[20e6,20e6,2e6,5],'撤销、在途不落任何补饷扣款');
  }
  eq(run(mixed,[{...debit,name:'补发东江水师欠饷'}]),[19845590,19691180,2e6,0],'同额但明确另一个目标不误吞');
  eq(run(mixed,[{...debit,name:'军饷',amount:154410}]),once,'同诏唯一匹配的实欠及军饷科目');
  const {g,c}=fixture(),book=c.TM.MilitaryArrears;
  submit(c,g,all);
  const before=JSON.stringify(g),plan=book.payPlan(g,c.extractEdictActions(all).payArrears[0],g.turn);
  eq(plan.due.money,2485650.2,'合计包含未首次读取的本路账');
  eq(JSON.stringify(g),before,'试算不得初始化真实本路账');
  const agent=c.TM.EdictOutcomes,{e}=submit(c,g,mixed);
  e._armyPayReceipt={turn:g.turn,content:mixed,pure:false,parts:[{command:'补发东江镇军欠饷',paid:{money:154410}}]};
  const op={edictId:e.id,delta:-154410,account:'guoku',sourceTag:'junxiang'};
  for(const reason of [other,investigation]){
    eq(!!agent.toolStart(g,'adjust_treasury',{...op,reason},g.turn).blocked,false,'同额另项不能按补饷拦截：'+reason);
  }
  eq(!!agent.toolStart(g,'adjust_treasury',{...op,reason:'东江镇军补饷'},g.turn).blocked,true,'同额且同军的补饷短标题仍不可重复入账');
  eq(!!agent.toolStart(g,'adjust_treasury',{...op,reason:'补发东江镇军欠饷'},g.turn).blocked,true,'合诏的 Agent 重复补饷受限');
  eq(!!agent.toolStart(g,'adjust_treasury',{...op,reason:'修缮道路'},g.turn).blocked,false,'合诏同分类同额其他事项仍可处理');
  eq(!!agent.toolStart(g,'adjust_treasury',{...op,reason:'补发另一镇欠饷',delta:-40},g.turn).blocked,false,'合诏其他款项不可整单拦截');
}
(async function(){
  for (const [order,stock] of [
    ['补发东江镇军欠饷。',60000],
    ['补发东江镇军欠饷；另拨国库六十两入内帑修缮。',2e7]
  ]) {
    const {c,g}=fixture(stock);
    const {e,proof}=submit(c,g,order);
    const ea=c.extractEdictActions(order);
    const O=c.TM.EdictOutcomes;
    const model={edictId:e.id,status:'completed',feedback:'东江军饷已全数结清',nextStep:'无须再补',
      clauses:[{content:'补发东江镇军欠饷',status:'completed',feedback:'东江军饷已全数结清'},
        ...(stock===2e7?[{content:'另拨国库六十两入内帑修缮',status:'completed',feedback:'划拨另报'},{content:'东江军饷悉数缴清',status:'completed',feedback:'无须再补'}]:[])]};
    const record={edictReports:O.receive(g,{edict_feedback:[model]},{military:order},g.turn,[],ea.payArrears)};
    eq(record.edictReports[0].status,'pending','SC1 后预览未交割不是办结');
    eq(c.notices.some(v=>v.includes('已全数结清')),false,'未交割不先公布已清');
    const prompt=O.narrativeFacts(g,g.turn)+JSON.stringify(O.narrativeReports(g,g.turn,[model]));
    eq(/已全数结清|无须再补/.test(prompt),false,'未核模型原话不进入史官的确定事实输入');
    load(c,'tm-endturn-pipeline-steps');
    await c.TM.Endturn.PipelineSteps.list.find(s=>s.name==='post-ai-edict').fn({input:{edictActions:ea},results:{},record});
    const fresh=record.edictReports[0];
    const html=O.feedbackHtml(record.edictReports,g.turn);
    eq(fresh.status,'partial','真实 post-ai 回报局部执行');
    eq(fresh.clauses[0].status,stock===60000?'partial':'completed','补饷子句单独落账');
    eq(fresh.reportedFeedback,model.feedback,'模型原话可供核对但不覆盖交割');
    eq(/东江军饷已全数结清|无须再补/.test(html),false,'玩家正文不把原报当实账');
    eq(stock===60000?html.includes('尚有1军欠饷'):html.includes('本回报只核实补饷'),true,'展示明确的欠款或合诏范围');
    eq(proof(),null,'短发或含其他事项不能核销整项交办');
    const state=JSON.stringify([g.guoku.money,e.status,e.outcomes]);
    c.GM=JSON.parse(JSON.stringify(g));
    await c.TM.Endturn.PipelineSteps.list.find(s=>s.name==='post-ai-edict').fn({input:{edictActions:ea},results:{},record});
    const savedE=c.GM._edictTracker.find(t=>t.id===e.id);
    eq(JSON.stringify([c.GM.guoku.money,savedE.status,savedE.outcomes]),state,'同回合存读重放保留实付与真实回报');
    if(stock===2e7){
      eq(fresh.clauses[1].feedback,'划拨另报','明确的另项不被补饷改写');
      eq(fresh.reportedClauses.length,1,'未准确匹配的重复模型子句退回原报而非确定事项');
      eq(fresh.clauses[1].note.includes('尚未在此核实'),true,'另项没有实际凭据时须标原报');
    }
  }
  for(const status of ['cancelled','pending_delivery']){
    const {c,g,pay}=fixture(),{e}=submit(c,g,named);
    const actions=c.extractEdictActions(named);
    e.status=status;
    if(status==='pending_delivery'){e._letterIds=['in-flight'];g.letters=[{id:'in-flight',status:'sent'}];}
    const reports=c.TM.EdictOutcomes.receive(g,{edict_feedback:[{edictId:e.id,status:'completed',feedback:'已经办妥。',nextStep:'无需再拨',
      clauses:[{content:named,status:'completed',feedback:'已经办妥。'}]}]}, {military:named},g.turn,[],actions.payArrears);
    eq(e.status,status,'模型不能复活撤令或跳过传递');
    const html=c.TM.EdictOutcomes.feedbackHtml(reports,g.turn);
    eq(/已经办妥|无需再拨/.test(html),false,'不向玩家展示已撤销或在途诏令已办结');
    pay(named);
    eq(g.guoku.money,2e7,'未到、生效已取消的命令不扣款');
  }
  {
    const {c,g,pay}=fixture();
    pay(named);
    const {e,proof}=submit(c,g,named);
    const before=g.guoku.money;
    pay(named);
    eq(g.guoku.money,before,'已经没有欠账就不扣第二笔');
    eq(e.outcomes[0].feedback.includes('本次未拨'),true,'无欠款的回执不虚报刚刚付款');
    eq(proof(),null,'零余额不是新增付款证据');
  }
  console.log('[smoke-edict-arrears-ledger] PASS '+checks+' assertions');
})().catch(err=>{console.error(err);process.exitCode=1;});
