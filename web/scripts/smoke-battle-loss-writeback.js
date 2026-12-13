#!/usr/bin/env node
'use strict';
// 军损只由战果结算。用正式主写回、完整军事子调用和通用应用器，只替换模型返回。
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const file = path.join(__dirname,'smoke-start-game-data-integrity.js');
const src = fs.readFileSync(file,'utf8').replace(/^#![^\n]*\n/,'');
// 复用启动冒烟的完整装载环境，不执行其自有的场景测试。
const ast = require('acorn').parse(src,{ecmaVersion:'latest'});
function isMainCall(n) {
  if (!n || n.type !== 'CallExpression') return false;
  return n.callee.type === 'FunctionExpression' ? n.callee.id?.name === 'main' :
    n.callee.type === 'MemberExpression' && isMainCall(n.callee.object);
}
const end = ast.body.find(n=>n.type==='ExpressionStatement' && isMainCall(n.expression)).start;
const game = new Function('require','process','__dirname',src.slice(0,end)+'\nreturn {loadGame,dispose:()=>disposeGame()};')(require,process,__dirname);
const ctx = game.loadGame(null);

function world() {
  const c = ctx;
  c.TMBattleTurn._clear();
  c.seed = JSON.stringify({
    sid:'check', vars:{}, evtLog:[], conv:[], qijuHistory:[], jishiRecords:[], biannianItems:[],
    classes:[], parties:[], officeTree:[], events:[], memorials:[], population:{military:{types:{}}},
    guoku:{money:100000, grain:100000, cloth:10000}, chars:[{name:'甲君', id:'king', isPlayer:true, faction:'甲朝', alive:true}],
    turn:5, currentYear:1627, _turnReport:[], _turnChanges:[], _turnAiResults:{}, turnChanges:{variables:[]},
    facs:[{id:'one', name:'甲朝', isPlayer:true}, {id:'two', name:'乙部'}],
    armies:[{id:'a', name:'关宁军', soldiers:8000, faction:'甲朝'}, {id:'b', name:'二营', soldiers:30000, faction:'乙部'}]
      .map(a=>({...a, size:a.soldiers, strength:a.soldiers, composition:[{type:'步军',count:a.soldiers}], morale:80, training:50, _createdTurn:1})),
  });
  vm.runInContext("GM=JSON.parse(seed);P.playerInfo={characterName:'甲君',factionName:'甲朝'};P.ai.sc18Lite=false;",c);
  return c;
}
function battle(battleId='case1', loss=1000) {
  return {battleId, winnerFactionId:'乙部', loserFactionId:'甲朝', attackerArmyId:'b', defenderArmyId:'a',
    casualties:{attacker:0, defender:loss}, affectedArmies:[{armyId:'a', side:'defender', loss}, {armyId:'b', side:'attacker', loss:0}]};
}
const army = (extra={}) => ({name:'关宁军', soldiers_delta:-1000, reason:'case1 交战折损', ...extra});
function context(sc1) {
  return {input:{}, prompt:{sc:{}}, subcalls:{}, results:{sc1}, apply:{}, followup:{}, record:{}, meta:{errors:[], warnings:[], timing:{}, retries:{}}};
}
async function sc1(c, payload) {
  const ctx = context(payload);
  await c.TM.Endturn.AI.apply.writeBack(ctx);
  return ctx.results.sc1;
}
async function sc18(c, payload, main={}) {
  const ctx = context(main), calls = [];
  Object.assign(ctx.subcalls, {
    _tok:n=>n, _checkTruncated(){}, _parseOrRepairJsonResult:async raw=>({raw, parsed:JSON.parse(raw)}),
    _callEndturnAI:async (body, opt)=>{calls.push(opt.id);return {ok:true, data:{}, raw:JSON.stringify(payload)};},
    _runSubcall:async(id,label,depth,fn)=>id==='sc18'?fn():null,
    _runSubcallBatch:async (name,jobs)=>Promise.all(jobs.map(f=>f())),
    _queuePostTurnSubcall(){}, _flushQueuedPostTurnSubcalls(){}
  });
  await c.TM.Endturn.AI.followup.run(ctx);
  assert.deepEqual(calls, ['sc18']);
  assert.ok(ctx.results.sc18);
}
const stock = c => c.GM.armies[0].soldiers;
const reports = c => c.GM._turnReport.filter(r=>r.field==='soldiers');
const held = c => (c.GM._unappliedChanges || []).filter(r=>r.kind==='army_loss');
const disease = (id='d1') => army({reason:'病故', sourceKind:'attrition', effectId:id});

async function main() {
  for (const invoke of [sc1, sc18]) {
    const key = invoke===sc1?'army_changes':'supplementary_army_changes';
    let c = world();
    await invoke(c, {battleResult:battle()});
    assert.equal(stock(c),7000);
    c = world();
    await invoke(c, {[key]:[army()]});
    assert.equal(stock(c),7000);
    c = world();
    await invoke(c, {battleResult:battle(), [key]:[army({training_delta:5})]});
    assert.equal(stock(c),7000,invoke.name);
    assert.equal(c.GM.armies[0].training,55);
    assert.equal(c.GM.battleHistory.length,1);
    assert.equal(reports(c).length,0,'不伪造改军回执');
    assert.equal(held(c)[0].battleId,'case1');
    assert.ok(c.GM.evtLog.some(e=>JSON.stringify(e).includes('关宁军报减1000人，未另扣')),'玩家事件簿有未落地原因');
    c = world();
    const request = () => ({battleResult:battle(), [key]:[army({battleId:'case1'}), disease()]});
    await invoke(c,request());
    assert.equal(stock(c),6000,'同额独立病损须落账');
    assert.equal(held(c).length,0);
    await invoke(c,request());
    assert.equal(stock(c),6000,'同号重试不二扣');
    assert.equal(c.GM.battleHistory.length,1);
    assert.equal(reports(c).length,1);
    await invoke(c,{[key]:[{...disease(), soldiers_delta:-600}, disease('case1'), {...disease('d2'),battleId:'case1'}, army({battleId:'case1', soldiers_delta:-300})]});
    assert.equal(stock(c),6000,'同号异额、占用战果号或冒充独立损耗不得改数');
    assert.equal(held(c).length,4);
    await invoke(c,{[key]:[disease('d2'), {...disease(), name:'二营'}, army({soldiers_delta:100,reason:'援兵'})]});
    assert.equal(stock(c),5100,'同军异号减员、增兵并存');
    assert.equal(c.GM.armies[1].soldiers,29000,'同一事由另一军的减员独立');
    c = world();
    const alt = {...battle(), id:'case1', effectId:'battle-event'};
    delete alt.battleId;
    alt.affectedArmies[0].effectId = 'battle-army';
    await invoke(c,{battleResult:alt,[key]:[army({name:'a', sourceBattleId:'case1'}),
      army({battleId:'case1', sourceBattleId:'other'}), disease('battle-event'), disease('battle-army'),
      {...disease(),armyId:'b'},army({sourceKind:'attrition'})]});
    assert.equal(stock(c),7000,'战果、军队或来源编号冲突不另扣');
    assert.equal(held(c).length,5);
    c = world();
    const verdict = {battleId:'v1',winnerFactionId:'甲朝',loserFactionId:'乙部',affectedArmies:[{armyId:'a',side:'attacker'}]};
    await invoke(c,{battleResult:verdict,[key]:[army({reason:'到期遣散'})]});
    assert.equal(c.GM.battleHistory.length,1);
    assert.equal(stock(c),7000,'有胜负而无人员伤亡不能拦下另一笔旧格式减兵');
    assert.equal(held(c).length,0);
    c=world();
    c.GM._yujiaQinzheng = true;
    await invoke(c,{battleResult:battle(),[key]:[army(),army({battleId:'case1'})]});
    assert.equal(stock(c),8000,'未亲裁不得预扣');
    assert.equal(c.GM._pendingAbstractBattles.length,1);
    assert.equal(c.GM.battleHistory?.length || 0,0);
    assert.equal(c.GM.guoku._battleCasualtyBonus || 0,0);
    await sc18(c,{supplementary_army_changes:[army({reason:'补报'})]});
    assert.equal(stock(c),8000);
    assert.equal(held(c).length,1,'同号待裁重报只发一次提示');
    assert.equal(c.GM.evtLog.filter(e=>JSON.stringify(e).includes('战果待裁，伤亡以裁定为准')).length,1);
    c.TMBattleTurn._clear();
    c.GM._pendingAbstractBattles=JSON.parse(JSON.stringify(c.GM._pendingAbstractBattles));
    c.TMBattleTurn.recoverPending(c.GM);
    assert.equal(stock(c),7000);
    assert.equal(c.GM.battleHistory.length,1);
    assert.equal(c.GM.guoku._battleCasualtyBonus,5000);
    c.TMBattleTurn.recoverPending(c.GM);
    assert.equal(stock(c),7000);
    console.log('PASS',invoke.name,'旧格式、显式重报、冲突、独立减员、混合字段、待裁恢复');
  }
  {
    const c=world();
    const main=await sc1(c,{battleResult:battle()});
    await sc18(c,{supplementary_army_changes:[army({reason:'补报',soldiers_delta:-900}),army({name:'二营',soldiers_delta:-100})]},main);
    assert.equal(stock(c),7000,'SC18 不重传战果也不重扣');
    assert.equal(c.GM.armies[1].soldiers,29900,'零伤亡一方另有独立旧格式变化');
    const r=c.applyAITurnChanges({army_changes:[army({reason:'另旨裁军'})]});
    assert.equal(r.ok,true);
    assert.equal(stock(c),6000,'另一次诏令不受同军同回合封锁');
    c.GM.turn++;
    await sc18(c,{supplementary_army_changes:[army()]});
    assert.equal(stock(c),5000,'上回合的战史不能封住本回合独立减员');
  }
  {
    const c=world();
    await sc18(c,{battleResults:[battle('x'),battle('y')], supplementary_army_changes:[army({battleId:'x'}),army({battleId:'y'})]});
    assert.equal(stock(c),6000,'同军同额两仗均应结算');
    assert.equal(c.GM.battleHistory.length,2);
    assert.equal(held(c).length,0);
  }
  {
    const c=world();
    const result=c.applyAITurnChanges({battleResult:battle(), military_changes:[{armyName:'关宁军',delta:-1000}],
      army_changes:[{name:'a',strength_delta:-500,battleId:'case1'},army({soldiers_delta:150,reason:'增援'})]});
    assert.equal(result.ok,true);
    assert.equal(stock(c),7150,'通用应用器先改军后结战果也安全');
    assert.equal(result.applied.heldArmyLosses.length,2);
    assert.equal(c.GM.battleHistory.length,1);
  }
  {
    // 同侧总额只给第一条可写军队兜底。后军省略战损时，不得吞掉它另一笔事由清楚的减员。
    for (const mode of ['generic','sc1','sc18']) {
      const c=world(), br=battle();
      c.GM.armies.push({id:'c',name:'三营',soldiers:8000,faction:'甲朝'});
      br.affectedArmies.push({armyId:'c',side:'defender'});
      const row={name:'三营',soldiers_delta:-120,reason:'另有裁撤'};
      if (mode==='generic') assert.equal(c.applyAITurnChanges({battleResult:br,army_changes:[row]}).ok,true);
      else if (mode==='sc1') await sc1(c,{battleResult:br,army_changes:[row]});
      else await sc18(c,{battleResult:br,supplementary_army_changes:[row]});
      assert.equal(c.GM.battleHistory[0].affectedArmies.find(r=>r.armyId==='c').loss,0);
      assert.equal(c.GM.armies[2].soldiers,7880,mode+' 后军无默认损失，另令裁撤须落账');
      assert.equal(held(c).length,0);
    }
    for (const [first, later, expected] of [
      [{armyId:'a'}, {}, 0], [{armyId:'a',loss:0}, {}, 0], [{ref:'a',soldiersLost:40}, {}, 0],
      [{armyId:'a',loss:0}, {casualties:{defender:90}}, 90],
      [{armyId:'missing'}, {}, 1000], [{commander:'关宁军'}, {}, 1000]
    ]) {
      const c=world(), br=battle(), ms=c.MilitarySystems;
      c.GM.armies.push({id:'c',name:'三营',soldiers:8000,faction:'甲朝'});
      br.affectedArmies=[{...first,side:'DEFENDER'},br.affectedArmies[1],{armyId:'c',side:'defender',...later}];
      const predicted=()=>ms.pendingBattleLoss(br,ms.battleParticipants(br,c.GM).find(p=>p.army.id==='c'),c.GM);
      assert.equal(predicted(),expected,'同侧前军须经结算口识别，后军明报优先');
      br.affectedArmies.reverse();
      assert.equal(predicted(),expected===90?90:1000,'倒序后首军仍可取全侧默认值');
      br.affectedArmies.reverse();
      const settled=ms.applyBattleResult(br,c.GM).result.affectedArmies.find(r=>r.armyId==='c');
      assert.equal(settled.loss,expected,'预判与正式逐军落账一致');
    }
    for (const mode of ['generic','pending','generic-pending']) {
      for (const kind of ['invalid','omitted','alias','auto','zero']) {
        const c=world(), br=battle();
        c.GM._yujiaQinzheng=mode.includes('pending');
        c.GM.armies[0]._battleStance='delegate';
        if (kind==='invalid') br.affectedArmies[0].loss='unknown';
        if (kind==='omitted') delete br.affectedArmies[0].loss;
        if (kind==='alias') Object.assign(br.affectedArmies[0],{loss:'unknown',soldiersLost:'1000'});
        if (kind==='auto') { br.casualties={attacker:0,defender:0}; delete br.affectedArmies; }
        if (kind==='zero') br.affectedArmies[0].loss=0;
        const payload={battleResult:br,army_changes:[army()]};
        if (mode==='pending') await sc1(c,payload);
        else assert.equal(c.applyAITurnChanges(payload).ok,true);
        if (c.GM._yujiaQinzheng) {
          assert.equal(stock(c),kind==='zero'?7000:8000,mode+' '+kind+' 裁定前');
          const body=c.document.body;
          try { c.document.body=null; await c.TMBattleTurn.runPending(c.GM); } finally { c.document.body=body; }
        }
        const loss=c.GM.battleHistory[0].affectedArmies.find(r=>r.armyId==='a').loss;
        if (kind==='auto') assert.ok(loss>0,'双方零总数由引擎补算');
        else assert.equal(loss,kind==='zero'?0:1000);
        assert.equal(stock(c),8000-loss-(kind==='zero'?1000:0),mode+' '+kind+' 最终兵数');
        assert.equal(reports(c).length,kind==='zero'?1:0);
      }
    }
    for (const link of [{effectId:'e1'},{sourceKind:'attrition',effectId:'e1'},{sourceKind:'attrition',effectId:'separate'}]) {
      const c=world(), br=battle();
      c.GM.armies.push({id:'c',name:'三营',soldiers:8000,faction:'甲朝',training:50,commander:'丁将'});
      br.affectedArmies=[{commander:'丁将',side:'defender'},br.affectedArmies[1],{armyId:'c',side:'defender',loss:1000,effectId:'e1'}];
      const row=army({name:'三营',armyId:'c',...link});
      assert.equal(c.applyAITurnChanges({battleResult:br,army_changes:[row]}).ok,true);
      const separate=link.effectId==='separate';
      assert.equal(c.GM.armies[2].soldiers,separate?6000:7000,'仅主帅一行不能遮掉同军后续战损明细');
      assert.equal(reports(c).length,separate?1:0);
    }
    for (const settled of [false,true]) {
      const c=world(), br=battle();
      br.affectedArmies=[{armyId:'a',side:'defender',loss:400,effectId:'p1'},
        {armyId:'a',side:'defender',loss:600,effectId:'p2'},br.affectedArmies[1]];
      const changes=[army({battleId:'case1'}),disease('p2'),{...disease('p2'),name:'二营'}];
      if (settled) {
        await sc1(c,{battleResult:br});
        await sc18(c,{supplementary_army_changes:changes});
      } else assert.equal(c.applyAITurnChanges({battleResult:br,army_changes:changes}).ok,true);
      assert.equal(stock(c),7000,'同战同军按合计去重，第二条行号也不能重扣');
      assert.equal(c.GM.armies[1].soldiers,29000,'该行号不能占用另一军的独立病损');
      assert.equal(held(c).length,1,'只退回占用战损行号的病损，合计重报直接去重');
    }
    const c=world(), br=battle();
    br.effectId='top'; br.affectedArmies[0].effectId='row';
    await sc1(c,{battleResult:br});
    const save=c._buildSaveState({format:'idb',detach:true});
    c.reloaded=JSON.stringify(save.GM);
    vm.runInContext('GM=JSON.parse(reloaded)',c);
    await sc18(c,{supplementary_army_changes:[disease('top'),disease('row'),{...disease('another'),id:'b'}]});
    assert.equal(stock(c),7000,'跨报重用战果总号、军损行号、错军号均须退回');
    assert.equal(held(c).length,3);
    await sc18(c,{supplementary_army_changes:[{...disease('row'),name:'二营'}]});
    assert.equal(c.GM.armies[1].soldiers,29000,'行号不能占用另一军的独立减员');
    console.log('PASS 战果有限数回退、零值补算、明确零损和存读后跨报编号');
  }
  {
    const action={faction:'甲朝',battleId:'case1',casualties:1000,action:'补报'};
    const conflicts=c=>(c.GM._unappliedChanges||[]).filter(r=>r.kind==='faction_battle_loss');
    for (const pending of [false,true]) for (const casualties of [1000,900,1200]) {
      const c=world();
      c.GM._yujiaQinzheng=pending;
      c.GM.armies[0]._battleStance='delegate';
      await sc1(c,{battleResult:battle()});
      await sc18(c,{faction_military_actions:[{...action,casualties}]});
      assert.equal(stock(c),pending?8000:7000,'同场同方不能按补报数字再扣一次');
      assert.equal(c.GM._factionMilitaryLog[0].action,'补报');
      assert.equal(c.GM._factionMilitaryLog[0].casualties,casualties,'保留原报');
      assert.equal(conflicts(c).length,casualties===1000?0:1);
      if (casualties!==1000) {
        const receipt=conflicts(c)[0];
        assert.equal(receipt.battleId,'case1');
        assert.equal(receipt.reportedCasualties,casualties);
        assert.equal(receipt.battleCasualties,1000);
        assert.equal(receipt.pending,pending);
        assert.ok(c.GM.evtLog.some(e=>JSON.stringify(e).includes(receipt.reason)));
      }
      if (pending) {
        assert.equal(c.GM.guoku._battleCasualtyBonus||0,0);
        const body=c.document.body;
        try { c.document.body=null; await c.TMBattleTurn.runPending(c.GM); } finally { c.document.body=body; }
      }
      assert.equal(stock(c),7000);
      assert.equal(c.GM.battleHistory.length,1);
      assert.equal(c.GM.guoku._battleCasualtyBonus,5000);
      assert.equal(c.GM.guoku.money,100000);
    }
    for (const pending of [false,true]) {
      const c=world();
      c.GM._yujiaQinzheng=pending;
      c.GM.facs.push({id:'third',name:'丙方'});
      c.GM.armies.push({id:'c',name:'三营',faction:'丙方',soldiers:4000});
      const br={...battle(),id:'case1'};
      delete br.battleId;
      await sc1(c,{battleResult:br});
      await sc18(c,{faction_military_actions:[
        {...action,faction:'one',casualties:900}, {...action,factionId:'two'},
        {...action,battleId:'other',sourceBattleId:'case1'}, {...action,faction:'乙部',casualties:7}
      ]});
      assert.equal(conflicts(c).length,4,'势力别名、身份矛盾、战果号矛盾、零伤亡一方均能核对');
      assert.equal(stock(c),pending?8000:7000);
      assert.equal(c.GM.armies[1].soldiers,30000);
      await sc18(c,{faction_military_actions:[
        {...action,battleId:'other'}, {...action,battleId:undefined}, {...action,faction:'丙方'}
      ]});
      assert.equal(stock(c),pending?6000:5000,'异号、无号仍按原规则');
      assert.equal(c.GM.armies[2].soldiers,3000,'与本仗无关的一方照旧结算');
      assert.equal(conflicts(c).length,4);
    }
    for (const pending of [false,true]) {
      const c=world(), br=battle(' case1 ');
      c.GM._yujiaQinzheng=pending;
      br.effectId=' top '; br.affectedArmies[0].effectId=' row ';
      await sc1(c,{battleResult:br});
      await sc18(c,{faction_military_actions:[{...action,casualties:1200}],supplementary_army_changes:[disease('top'),disease('row')]});
      assert.equal(stock(c),pending?8000:7000,'战果号、减员号比较去除首尾空白');
      assert.equal(conflicts(c).length,1);
      if (pending) { c.TMBattleTurn._clear(); c.TMBattleTurn.recoverPending(c.GM); }
      assert.equal(stock(c),7000);
    }
    console.log('PASS 已结/待裁：同号势力补报 1000、900、1200、别名、矛盾身份、无关方');
  }
  {
    // changes 和 anyPathChanges 先于战果写入。这里只核同号、同军的兵额项。
    for (const phase of ['sc1','generic']) for (const field of ['changes','anyPathChanges']) {
      for (const pending of [false,true]) {
        const c=world(), push=(value,refs={})=>({op:'push',path:'armies',value,...refs});
        c.GM._yujiaQinzheng=pending;
        const batch={battleResult:battle(),[field]:[
          push(army({training_delta:3}),{battleId:'case1'}),
          push(army({sourceBattleId:'case1'})),
          push(army({battleId:'other',training_delta:2}),{sourceBattleId:' case1 '}),
          push(army()),
          push(army({soldiers_delta:150,reason:'援兵'})),
          push(army({soldiers_delta:-40}),{battleId:'other'}),
          push({action:'create',name:'三营',faction:'乙部',soldiers:400}),
          push({name:'二营',soldiers_delta:-70}),
          {op:'push',path:'evtLog',value:{text:'独立记录'},battleId:'case1'}
        ]};
        if (phase==='sc1') await sc1(c,batch);
        else assert.equal(c.applyAITurnChanges(batch).ok,true);
        assert.equal(stock(c),pending?8110:7110,[phase,field,'push',pending].join(' '));
        assert.equal(c.GM.armies[0].training,55,'同号和双号冲突都只拦兵额');
        assert.ok(held(c).some(r=>r.reason.includes('战果编号不一致') && r.battleId==='case1'));
        assert.equal(batch[field][2].value.battleId,'other','外层不能覆盖内层');
        assert.equal(c.GM.armies[1].soldiers,29930);
        assert.equal(c.GM.armies.find(a=>a.name==='三营').soldiers,400);
        assert.ok(c.GM.evtLog.some(r=>r.text==='独立记录'));
        if (pending) { c.TMBattleTurn._clear(); c.TMBattleTurn.recoverPending(c.GM); }
        assert.equal(stock(c),7110);
        assert.equal(c.GM.battleHistory.length,1);
        assert.equal(c.applyAITurnChanges({[field]:[push(army({soldiers_delta:-10}))]}).ok,true);
        assert.equal(stock(c),7100,'另批无号改军不拦');
      }
      for (const op of ['delta','set','merge']) {
        const c=world();
        const row={battleId:'case1',op,path:'armies.a.soldiers',reason:'另报战损'};
        if (op==='delta') row.delta=-1000;
        if (op==='set') row.value=7000;
        if (op==='merge') Object.assign(row,{path:'armies.a',value:{soldiers:7000,training:57}});
        const batch={battleResult:battle(),[field]:[row]};
        if (phase==='sc1') await sc1(c,batch);
        else assert.equal(c.applyAITurnChanges(batch).ok,true);
        assert.equal(stock(c),7000,[phase,field,op].join(' '));
        assert.equal(c.GM.armies[0].training,op==='merge'?57:50);
        assert.equal(c.GM.battleHistory.length,1);
        assert.equal(c.GM.guoku._battleCasualtyBonus,5000);
      }
      for (const op of ['set','merge']) {
        const c=world(), path='armies.a.soldiers';
        const row=op==='set' ? {op,path,value:8000} : {op,path:'armies.a',value:{soldiers:8500,training:58}};
        const batch={battleResult:battle(),[field]:[{op:'delta',path,delta:1000},{...row,battleId:'case1'}]};
        if (phase==='sc1') await sc1(c,batch);
        else assert.equal(c.applyAITurnChanges(batch).ok,true);
        assert.equal(stock(c),8000,[phase,field,op,'绝对兵额不得覆盖同批独立增兵'].join(' '));
        assert.equal(c.GM.armies[0].training,op==='merge'?58:50);
        assert.equal(c.GM.battleHistory.length,1);
      }
      const c=world();
      c.GM._yujiaQinzheng=true;
      const batch={battleResult:battle(),[field]:[
        {sourceBattleId:'case1',op:'delta',path:'GM.armies[0].soldiers',delta:-900},
        {battleId:'wrong',sourceBattleId:'case1',op:'set',path:'armies.关宁军.soldiers',value:6800},
        {battleId:'case1',op:'delta',path:'armies.a.training',delta:2},
        {battleId:'different',op:'delta',path:'armies.b.soldiers',delta:-200}
      ]};
      if (phase==='sc1') await sc1(c,batch);
      else assert.equal(c.applyAITurnChanges(batch).ok,true);
      assert.equal(stock(c),8000,'待裁不能经路径预扣');
      assert.equal(held(c).length,2,'异额和双号冲突均有回执');
      assert.equal(c.GM.armies[0].training,52);
      assert.equal(c.GM.armies[1].soldiers,29800);
      c.TMBattleTurn._clear(); c.TMBattleTurn.recoverPending(c.GM);
      assert.equal(stock(c),7000);
      const independent=c.applyAITurnChanges({[field]:[
        {op:'delta',path:'armies.a.soldiers',delta:-100},
        {battleId:'case1',op:'delta',path:'armies.a.soldiers',delta:-1000},
        {op:'delta',path:'armies.a.soldiers',delta:30}
      ]});
      assert.equal(independent.ok,true);
      assert.equal(stock(c),6930,'仅同场战损不能再扣，独立减员、增兵照旧');
    }
    console.log('PASS SC1/通用 changes 和 anyPathChanges：同号 delta/set/merge/push、内外编号、混合字段、待裁、独立改动');
  }
  {
    const c=world();
    const invalid={...battle(),winnerFactionId:'不存在'};
    const result=c.applyAITurnChanges({_strictValidation:true,_commitMode:'per-item',battleResult:invalid,army_changes:[army({training_delta:2})]});
    assert.equal(stock(c),8000,'预检剔掉的战果不得通过军报偷扣');
    assert.equal(result.ok,true);
    assert.equal(c.GM.armies[0].training,52);
    assert.equal(held(c).length,1);
  }
  {
    const c=world();
    const txn=c._tmCaptureEndTurnTransaction();
    await sc1(c,{battleResult:battle(),army_changes:[disease(),army()]});
    assert.equal(stock(c),6000);
    assert.equal(c._tmRollbackEndTurnTransaction(txn,Error('取消本回合')),true);
    assert.equal(stock(c),8000);
    assert.equal(c.GM.battleHistory?.length || 0,0);
    assert.equal(reports(c).length,0);
    await sc18(c,{supplementary_army_changes:[disease(), army()]});
    assert.equal(stock(c),6000,'回滚后无残留占位或去重回执');
  }
  {
    for (const independent of [false,true]) {
      const c=world();
      c.GM._edictTracker=[{id:'reduce',turn:5,content:'另令裁军',status:'executing'}];
      const change = {...(independent ? disease() : army()), edictId:'reduce'};
      const ctx=context({battleResult:battle(),army_changes:[change]});
      await c.TM.Endturn.AI.apply.writeBack(ctx);
      const receipt=ctx.apply.edictEffects.find(r=>r.path==='armies.a.soldiers');
      assert.equal(receipt.status,independent?'applied':'blocked');
      assert.equal(receipt.before,7000,'诏令不能冒领战果所扣的兵数');
      assert.equal(receipt.after,independent?6000:7000);
    }
  }
  {
    const c=world(), tools=c.TM.Endturn.AgentWriteTools;
    await tools.handle('resolve_battle',{battleResult:battle()},{GM:c.GM});
    assert.equal(stock(c),7000);
    const rejected=await tools.handle('command_army',{armyName:'关宁军',soldiersDelta:-1000},{GM:c.GM});
    assert.equal(stock(c),7000);
    assert.equal(rejected.ok,false);
    const mixed=await tools.handle('command_army',{armyName:'关宁军',soldiersDelta:-1000,location:'北京'},{GM:c.GM});
    assert.equal(c.GM.armies[0].location,'北京');
    assert.equal(stock(c),7000);
    assert.ok(mixed.ok && mixed.changed && mixed.partial && !mixed.verified);
    assert.match(mixed.text,/部分落地.*兵数未另扣/);
    const input={armyName:'关宁军',soldiersDelta:-1000,sourceKind:'attrition',effectId:'march-1'};
    await tools.handle('command_army',input,{GM:c.GM});
    await tools.handle('command_army',input,{GM:c.GM});
    assert.equal(stock(c),6000,'Agent 独立减员一次');
  }
  {
    const c=world(), fn=c.applyAIArmyChange;
    try {
      c.applyAIArmyChange=undefined;
      await sc1(c,{battleResult:battle(),army_changes:[army()]});
      await sc18(c,{supplementary_army_changes:[army(),army({name:'二营',soldiers_delta:10})]});
      assert.equal(stock(c),7000);
      assert.equal(c.GM.armies[1].soldiers,30000);
      assert.equal(c.GM._unappliedChanges.filter(r=>r.reason.includes('军队写口')).length,3);
    } finally { c.applyAIArmyChange=fn; }
  }
  console.log('PASS SC1→SC18、通用改军、两场、回滚、Agent、缺写口');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(game.dispose);
