'use strict';
// Actual authored Tianqi open + day30 settlement + ordinary Keju adapter.
// The test begins just before the due final day of an already opened exam;
// lower tier paperwork is not in scope. All model replies are local constants.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const {bootOfficial,stop}=require('./lib-referee-native-official-ui');
const source=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')
  .replace(/^import .*$/gm,'').replace(/^export /gm,'');
function find(root,match){
  if(!root||typeof root!=='object')return;
  return match(root)?root:root.children.map(x=>find(x,match)).find(Boolean);
}
function actualKejuBook(c){
  const noop=()=>{},events=new Map();
  const bus={on(k,f){events.set(k,f);},emit(k,p){events.get(k)?.(p);}};
  function h(tag,p,...rest){
    const props=p&&typeof p==='object'&&!p.tag&&!Array.isArray(p),children=(props?rest:[p,...rest]).flat(Infinity).filter(x=>x!=null);
    const node={tag,props:props?p:{},children,style:{},value:'',textContent:'',classList:{add:noop,remove:noop,toggle:noop},
      addEventListener:noop,setAttribute:noop,append(...rows){node.children.push(...rows);},
      querySelector(selector){
        let scope=node;
        for(const part of selector.split(' ')){
          scope=find(scope,x=>part.startsWith('.')?x.tag.split('.').includes(part.slice(1)):x.tag.split('.')[0]===part);
          if(!scope)break;
        }
        return scope;
      }};
    return node;
  }
  c.claimOverlays=noop;c.bus=bus;
  const keju=vm.runInContext('(()=>{'+source('ui/adapter/keju.js')+
    '\nreturn {overview,alignment,setTopic,setQuestion,openHuishi,startDianshi};})()',c);
  const create=vm.runInNewContext('(()=>{'+source('ui/screens/keju.js')+'\nreturn createKeju;})()',{
    document:{querySelector:()=>null},window:{addEventListener:noop},h,bus,num:String,hantName:String,juan:noop,
    replaceChildren:(el,...rows)=>{el.children=rows.flat(Infinity).filter(x=>x!=null);}
  });
  const root=h('root'),view=create({root,game:{keju,on:noop,fiscal:{money:()=>({unit:'两'})}},profile:()=>({keju:{}})});
  const button=label=>find(root,x=>x.tag.startsWith('button')&&x.children.includes(label));
  const click=async label=>{const btn=button(label);assert(btn,'missing ordinary Keju button: '+label);await btn.props.onclick();};
  return {view,root,keju,click,button,textArea:()=>find(root,x=>x.tag.startsWith('textarea'))};
}
(async()=>{
  const {c,TM,db,stepTo,off,on,out}=await bootOfficial('天启七年·九月（官方）.json',{
    actor:'char_mp3yvbcal6op0',source:{characters:217,factions:22,officeTree:37,openingLetters:1,rigidHistoryEvents:0}
  });
  const active=()=>c.P.keju.currentExam,day=()=>TM.SimTime.now(c.GM),money=()=>Number(c.GM.guoku.money);
  await stepTo(29);
  c.startKejuExam({type:'zhengke',launchMethod:'council'});
  const exam=active(),id=exam.id;
  assert(c._kejuHasImperialExam(exam),'Tianqi uses the actual central two-stage system');
  exam.stage='huishi';
  exam.stageElapsedDays=c._kejuStageDays(exam,'huishi')-1;
  exam.huishiTopic='何以平田赋而守军储？';
  await stepTo(30);
  assert.equal(day(),30);assert.equal(c.GM.turn,2);assert.equal(c.GM.clock.monthlySeq,1);
  assert.equal(c.GM._tmTime.receipts['monthly:1:30'].toTurn,2);
  assert.equal(active().id,id);assert.equal(active().stage,'huishi');
  assert(!active().costsPaid._stage_huishi&&!active().huishiPassed.length&&!active().finalRanking);
  assert(await c.SaveManager.saveToSlot(2));assert(await c.SaveManager.loadFromSlot(2));
  assert.equal(day(),30);assert.equal(active().id,id);assert.equal(active().stage,'huishi');

  const ui=actualKejuBook(c);ui.view.show();
  const mode=process.argv[2],count=mode==='small'?2:4;
  const ranks=Array.from({length:count},(_,i)=>i+1);
  let attempts=0;
  c.callAISmart=async prompt=>{
    assert.match(prompt,/会试评判系统/);
    attempts++;
    return JSON.stringify({passedCount:10,dianshiCount:count,quality:'一般'});
  };
  const costs=()=>Number(c.GM.guoku.ledgers.money.sinks['科举经费']||0);
  const before=money(),beforeSink=costs(),fee=Number(c.P.keju.costs.huishi||10000);
  assert.equal(beforeSink,0,'the actual month did not collect a fee with no results');
  assert(before>=fee);
  on();await ui.click('开榜·批卷');
  assert.equal(day(),30);assert.equal(active().id,id);assert.equal(active().stage,'dianshi');
  assert.equal(active().dianshiCandidates.length,count);assert.equal(attempts,1);
  assert.equal(active().costsPaid.central,fee);assert.equal(money(),before-fee);
  assert.equal(Number(c.GM.guoku.balance),money());
  assert.equal(Number(c.GM.guoku.ledgers.money.stock),money());
  assert.equal(costs(),beforeSink+fee);
  off();assert(await c.SaveManager.saveToSlot(2));
  const row=await db.load('slot_2');
  assert.equal(row.gameState.GM._savedKeju.currentExam.costsPaid.central,fee);
  assert(await c.SaveManager.loadFromSlot(2));
  assert.equal(active().stage,'dianshi');assert.equal(money(),before-fee);
  await stepTo(31);
  assert.equal(attempts,1);assert.equal(active().costsPaid.central,fee);
  assert.equal(money(),before-fee);
  assert.deepEqual([out.external,out.legacy],[0,0]);
  if(mode==='palace'||mode==='small'){
    c.pickHistoricalCandidates=async()=>[];
    c._kejuOpenDianshiProgress=()=>{};c._kejuCloseDianshiProgress=()=>{};c._kejuUpdateDianshiProgress=()=>{};
    // Actual NewUI owns a different textarea. The native DOM stub returns
    // fake IDs on demand, unlike the absent old dialog in normal NewUI.
    const lookup=c.document.getElementById.bind(c.document);
    c.document.getElementById=id=>id==='dianshi-question'?null:lookup(id);
    let incomplete=mode==='palace';const received=[];
    c.callAISmart=async prompt=>{
      if(prompt.includes('暂不写答卷')){
        return JSON.stringify(ranks.map(rank=>({rank,name:'原场举子'+rank,age:30+rank,origin:'甲乡',score:93-rank})));
      }
      if(prompt.startsWith('请按')){
        const names=[...prompt.matchAll(/第(\d+)名：([^（\n]+)（/g)].map(m=>({rank:Number(m[1]),name:m[2]}));
        received.push(names.map(x=>x.rank));
        return JSON.stringify(names.filter(x=>!incomplete||x.rank!==4).map(r=>({...r,fullAnswer:'臣请申明税粮、循册核给，不误州县农时。'.repeat(44),evaluation:'其言有据。'})));
      }
      throw Error('Unexpected fixed exam packet');
    };
    const original=JSON.stringify(active().dianshiCandidates),beforePalace=money(),palaceFee=c.P.keju.costs.dianshi||4000;
    on();ui.view.show();
    ui.textArea().value='请论赋役如何不夺农时。';
    await ui.click('开殿试');
    if(mode==='palace'){
      assert.equal(active().stage,'dianshi','three papers cannot close the four original admission seats');
      assert.equal(JSON.stringify(active().dianshiCandidates),original);
      assert.equal(active().dianshiResults.length,0);assert(!active().costsPaid._stage_dianshi);
      assert(!active().finalRanking);assert.equal(money(),beforePalace);assert(received[0].includes(4));
      off();assert(await c.SaveManager.saveToSlot(2));
      assert.equal((await db.load('slot_2')).gameState.GM._savedKeju.currentExam.stage,'dianshi');
      assert(await c.SaveManager.loadFromSlot(2));
      assert.equal(JSON.stringify(active().dianshiCandidates),original);
      ui.view.hide();ui.view.show();assert(ui.button('重试殿试'),'the same real Keju screen offers a retry after reopen');
      incomplete=false;on();await ui.click('重试殿试');
    }
    assert.equal(active().stage,'finished');assert.equal(active().id,id);
    assert.deepEqual(Array.from(active().dianshiResults,r=>r.name),ranks.map(i=>'原场举子'+i));
    assert.equal(JSON.stringify(active().dianshiCandidates),original);
    assert.equal(money(),beforePalace-palaceFee);assert.equal(costs(),fee+palaceFee);
    assert.equal(Number(c.GM.guoku.ledgers.money.stock),money());assert(!active().finalRanking);
    off();assert(await c.SaveManager.saveToSlot(2));assert(await c.SaveManager.loadFromSlot(2));await stepTo(32);
    assert.equal(active().costsPaid.central,fee+palaceFee);
    assert.equal(money(),beforePalace-palaceFee);assert.deepEqual([out.external,out.legacy],[0,0]);
    return console.log('PASS actual Keju controls and real reopening for '+(mode==='palace'?
      'four admitted seats with initial three papers':'a complete legitimately admitted two-person list'));
  }
  console.log('PASS full authored Tianqi day30, exact reopened exam and ordinary same-day Keju retry with one real fiscal debit');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(stop);
