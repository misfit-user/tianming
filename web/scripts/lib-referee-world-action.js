'use strict';
const assert=require('node:assert/strict');
const {pick}=require('./smoke-referee-native-edict-archive');

async function verify({c,mode,desk,open,label,reader,clock,setJudge,requests}){
  const name='河防巡验里程',key='裁判量·'+name,action='加记一程巡勘',
    description='巡勘约定一次加记六里，不作为官令。',bad=mode.endsWith('-invalid'),limited=mode.endsWith('-limited'),
    refusal=bad||limited,invalidSave=mode.endsWith('-canonical');
  const input={name,action,description,delta:6},run={name,action,expected:15};
  const row=g=>g.vars[key],faces=Array.from({length:5},(_,i)=>
    ['closeMatter',{matter:'p/1/facet/day-'+i,account:'本面只核日窗，不追加政务事实'}]);
  const money=g=>[g.money,g.balance,g.ledgers?.money?.stock,g.ledgers?.money?.history?.length];
  const outside=g=>JSON.stringify([money(g.guoku),money(g.neitang),g._publicTreasuryTransfers,g.edicts]);
  let pair;
  for(let day=1;day<=(invalidSave?3:4);day++){
    if(day>1)assert((await c.TM.Clock.stepDay(c.GM,{silent:true,hasKey:false})).ok);
    const baseline=outside(c.GM);
    const page=open(),toggle=pick(page.opts.content,n=>n?.props?.id==='configured-referee-world-measures');
    assert(toggle&&!toggle.props.checked);
    toggle.props.onchange({target:{checked:true}});
    const round=[['readWorldMeasure',{name}],
      ...(day===1?[['declareWorldMeasure',{name,description:'本卷巡勘里程独立记量。',unit:'里',min:0,max:limited?20:400,value:15}]]:
        day===2?[['defineWorldMeasureAction',input],['defineWorldMeasureAction',{...input,delta:1}]]:
        day===3?(bad?[['runWorldMeasureAction',{...run,action:'别的办法'}],['runWorldMeasureAction',{...run,expected:14}]]:
          [['runWorldMeasureAction',run],...(!limited?[['runWorldMeasureAction',{...run,expected:21}]]:[])]):[]),...faces];
    let steps=0,consecutive=0;
    setJudge((packet,opts)=>{
      assert.equal(opts.id,'referee-turn');
      assert.deepEqual(packet.tools.map(t=>t.name),['closeMatter','readWorldMeasure','declareWorldMeasure',
        ...(day>=2?['setWorldMeasure']:[]),...(day===2?['defineWorldMeasureAction']:[]),...(day>=3?['runWorldMeasureAction']:[])]);
      const last=packet.messages.at(-1)?.results?.[0];
      if(last?.name==='readWorldMeasure'&&day>=3){
        assert(last.content.includes(action));
        assert(last.content.includes((day===4&&!refusal?21:15)+' 里'));
      }
      if(last?.name==='defineWorldMeasureAction'||last?.name==='runWorldMeasureAction'){
        const first=consecutive++===0;
        const accepted=first&&(day===2||!refusal);
        assert.match(last.content,accepted?/已落/:/未落/);
        if(day===2)assert.equal(row(c.GM).value,15,'defining an action is not doing it');
        else assert.equal(row(c.GM).value,refusal?15:21,'the original owner changes exactly one register');
      }
      const next=round.shift(),text=next?'':'按原日窗收束。';
      return {ok:true,text,assistant:{role:'assistant',text,
        toolCalls:next?[{id:'name-action-'+day+'-'+(++steps),name:next[0],input:next[1]}]:[]}};
    });
    if(invalidSave&&day===3){
      const db=c.TM_SaveDB,save=db.saveManyAtomic;
      db.saveManyAtomic=function(...args){
        const world=args[0][0].gameState.GM;
        assert.equal(row(world).value,21);row(world)._refereeMeasureChange.actionReceipt='r999';
        return save.apply(this,args);
      };
    }
    await desk.click(page,label);
    const result=await reader();
    assert.equal(requests(),0);
    if(invalidSave&&day===3){
      assert.deepEqual(result.slice(0,2),pair.slice(0,2));assert.equal(row(c.GM).value,15);
      assert(!row(c.GM)._refereeMeasureChange);
      return console.log('PASS a changed staged action reference cannot take effect or commit');
    }
    pair=result;
    assert.deepEqual(clock(pair[0]),[1,day,day,day]);assert.deepEqual(pair[0].gameState,pair[1].gameState);
    const saved=pair[0].gameState.GM;
    assert.equal(outside(saved),baseline);
    assert.equal(row(saved).value,day>=3&&!refusal?21:15);
    if(day>=2){
      const def=row(saved)._refereeMeasureAction;
      assert.equal(def.name,action);assert.equal(def.delta,6);assert.equal(def.day,2);assert.equal(def.receipt,'r2');
      if(!refusal&&day>=3){
        const used=row(saved)._refereeMeasureChange;
        assert.equal(used.before,15);assert.equal(used.after,21);assert.equal(used.action,action);
        assert.equal(used.actionReceipt,def.receipt);assert.equal(used.day,3);
        if(day===3)assert(desk.notices.some(([t,n])=>t==='kernel:toast'&&n.text.includes('已按原定义运行记量动作')));
      }else assert(!row(saved)._refereeMeasureChange);
      if(day===2)assert(desk.notices.some(([t,n])=>t==='kernel:toast'&&n.text.includes('记量动作')&&n.text.includes('未改数值')));
    }
    assert(await c.SaveManager.loadFromSlot(0));
    assert.equal(row(c.GM).value,row(saved).value);
  }
  const portable=c.TM.Referee.PublicHistory.portableWorld(pair[0].gameState.GM);
  assert(!row(portable)._refereeMeasureAction&&!row(portable)._refereeMeasureChange);
  assert.equal(row(portable).value,refusal?15:21);
  return console.log('PASS defined native game action runs by name via original registered value and survives paired reopen without authority transfer');
}
module.exports={verify};
