'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const key='refereeLessonLimit';
function fixture(){
  const nodes=new Map(),device=new Map(),notices=[],saves=[];
  let storageFailure=false,modelCalls=0;
  class El{
    constructor(){this.style={};this.isConnected=true;this.value='';}
    setAttribute(){}
    append(child){this.appendChild(child);}
    appendChild(child){if(child.id)nodes.set(child.id,child);}
    remove(){nodes.delete(this.id);}
    set innerHTML(html){this.html=html;if(this.id==='wt-chat')nodes.delete('wt-confirm-box');for(const m of html.matchAll(/id="(wt-(?:input|chat|cat-bar|mem-target|mem-content))"/g)){const n=new El();n.id=m[1];nodes.set(n.id,n);}}
    get innerHTML(){return this.html;}
    get textContent(){return this.html||'';}
  }
  const document={createElement:()=>new El(),querySelectorAll:()=>[],getElementById:id=>nodes.get(id)||null,body:new El()};
  const c=vm.createContext({document,TM:{Referee:{}},P:{conf:{gameMode:'yanyi',[key]:200},ai:{key:'only-a-fake-local-fixture'}},
    GM:{turn:2,_refereeLessons:[{keep:true}],_playerDirectives:[]},
    _$:document.getElementById,escHtml:String,toast:s=>notices.push(s),
    MutationObserver:class{observe(){}},requestAnimationFrame:()=>0,claimOverlays:()=>{},bus:{emit(){},on(){}},
    callAI:()=>{modelCalls++;throw Error('network forbidden');},
    localStorage:{
      getItem(k){return device.get(k)||null;},
      setItem(k,v){if(storageFailure)throw Error('read-only device preferences');device.set(k,v);saves.push(v);},
      removeItem(k){device.delete(k);}
    }});
  c.window=c;
  vm.runInContext(read('tm-referee-turn.js'),c);
  const core=read('tm-game-loop.js'),hard=read('tm-game-loop-wentian-hardchange.js');
  vm.runInContext(core.slice(core.indexOf('var _wtForceCategory'),core.indexOf('function showCharPopup')),c);
  vm.runInContext(hard.slice(hard.indexOf('function _wtNormalizeHardChangePath'),hard.indexOf('/** 导入文档 */')),c);
  vm.runInContext(read('ui/adapter/wentian.js').replace(/^import .*$/gm,'').replace(/^export /gm,'')+
    '\nwindow.W={send,confirm,cancel,snapshot};',c);
  return {c,W:c.W,notices,saves,modelCalls:()=>modelCalls,storageFailure:v=>{storageFailure=v;},
    input:()=>nodes.get('wt-input'),box:()=>nodes.get('wt-confirm-box')};
}
async function main(){
  const f=fixture(),{c,W}=f;
  await W.send('天意：裁判心得上限改为 300 条','absolute');
  assert.equal(W.snapshot().pending.confirm,'降下天意');
  assert.equal(W.snapshot().pending.localPreference,true);
  assert.match(f.box().innerHTML,/本机识别.*200 → 300/s);
  assert.equal(c.P.conf[key],200);
  assert.equal(f.saves.length,0);
  W.confirm();
  assert.equal(c.P.conf[key],300);assert.equal(f.saves.at(-1),'300');assert.equal(c.P.conf.gameMode,'yanyi');
  assert.equal(c.GM._refereeLessons.length,1);assert.equal(c.GM._playerDirectives.length,0);
  assert.match(W.snapshot().history.at(-1).text,/本机设置.*200 → 300/);
  assert.throws(()=>W.confirm(),/无待确认/);

  await W.send('持久规则：裁判心得上限增加 25 条','');
  assert.equal(W.snapshot().pending.confirm,'确认保存');
  W.cancel();assert.equal(c.P.conf[key],300);
  f.input().value='持久规则：裁判心得上限增加 25 条';await c._wtSend();c._wtConfirmPending();
  assert.equal(c.P.conf[key],325);

  await W.send('裁判心得上限改为 400 条','');
  c.TM.Referee.LessonLimit.set(375);
  W.confirm();assert.equal(c.P.conf[key],375);assert.match(f.notices.at(-1),/上限已改变/);
  assert.equal(W.snapshot().pending,null);

  await W.send('裁判心得上限改为 400 条','');
  c._tmLoadGen=1;
  W.confirm();assert.equal(c.P.conf[key],375);assert.equal(W.snapshot().pending,null);

  for(const text of ['天意：裁判心得上限改为 1001 条','裁判心得上限改为 10 条，并增拨国库 900 两','持久规则：裁判心得上限增加些']){
    await W.send(text,'');assert.equal(W.snapshot().pending,null);assert.equal(c.P.conf[key],375);
  }
  await W.send('裁判心得上限改为 0 条','');
  f.storageFailure(true);W.confirm();assert.equal(c.P.conf[key],375);assert(W.snapshot().pending);assert.match(f.notices.at(-1),/未能核实.*保存/);
  f.storageFailure(false);W.confirm();assert.equal(c.P.conf[key],0);assert.equal(c.GM._refereeLessons.length,1);
  assert.equal(c.GM._playerDirectives.length,0);
  for(const p of ['P.conf.refereeLessonLimit','p.conf[refereeLessonLimit]','P.conf["refereeLessonLimit"]','P.conf']){
    assert.equal(c._wtDryRunHardChange(p,{allowCreate:true}).ok,false);
    assert.equal(c._wtApplyHardChange(p,'set',999,{allowCreate:true}),false);
  }
  assert.equal(c.P.conf[key],0);
  assert.equal(f.modelCalls(),0);
  console.log('PASS existing Wentian native, classic and new adapter confirmation: no pre-write or online call, exact bounded requests, cancel/stale guard, storage rollback, no recurring directive or generic bypass');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
