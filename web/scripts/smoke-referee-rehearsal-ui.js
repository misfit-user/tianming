'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
function h(tag,props,...children){
  if(typeof props!=='object'||Array.isArray(props)||props===null||props.tag){children.unshift(props);props={};}
  return{tag,props,children:children.flat(Infinity).filter(x=>x!=null),textContent:children.filter(x=>typeof x==='string').join('')};
}
function find(x,match){
  if(!x||typeof x!=='object')return [];
  return [...(match(x)?[x]:[]),...(x.children||[]).flatMap(y=>find(y,match))];
}
const sheets=[],subs=new Map();
const replaceChildren=(node,...children)=>{node.children=children.flat(Infinity).filter(x=>x!=null&&x!==false);node.textContent=node.children.filter(x=>typeof x==='string').join('');};
function juan(opts){
  const s={opts,why:null,get closing(){return !!s.why;},close(why){if(s.why)return;s.why=why;opts.onClosing?.(why);s.finish(why);}};
  s.closed=new Promise(r=>{s.finish=r;});sheets.push(s);return s;
}
const emit=ev=>{for(const f of subs.get(ev)||[])f();};
const on=(ev,f)=>{if(!subs.has(ev))subs.set(ev,new Set());subs.get(ev).add(f);return()=>subs.get(ev).delete(f);};
async function load(){
  const built=await esbuild.build({
    entryPoints:[path.join(__dirname,'../ui/screens/referee-rehearsal.js')],bundle:true,write:false,platform:'browser',format:'cjs',
    plugins:[{name:'minimal-visible-dialog',setup(b){
      b.onResolve({filter:/^\.\.\/(core\/dom|kit\/index)\.js$/},a=>({path:a.path,namespace:'test-ui'}));
      b.onLoad({filter:/.*/,namespace:'test-ui'},a=>({contents:a.path.endsWith('dom.js')?'export const {h,replaceChildren}=uiPorts;':'export const {juan}=uiPorts;'}));
    }}]
  });
  const module={exports:{}};
  vm.runInNewContext(built.outputFiles[0].text,{module,uiPorts:{juan,h,replaceChildren}});
  return module.exports.openRehearsalTurn;
}
async function transportAndSettings(){
  const dir=path.join(__dirname,'..');
  const opts={key:'synthetic-example-not-a-key',url:'https://example.invalid/v1',model:'synthetic'};
  for(const preview of [false,true]){
    const changes=new Map(),calls=[];
    const seed='8'.repeat(32),c={__tmRefereeOfflineShelf:preview?seed:undefined,P:{ai:{},conf:{}},
      location:new URL('http://'+(preview?'tm-referee-'+seed+'.localhost':'127.0.0.1')+':8193'),
      localStorage:{getItem:k=>changes.get(k)||null,setItem:(k,v)=>changes.set(k,v),removeItem:k=>changes.delete(k)},
      fetch:()=>{calls.push('image');return Promise.resolve({ok:true});},saveP(){}};
    c.window=c;vm.createContext(c);
    vm.runInContext(fs.readFileSync(path.join(dir,'tm-referee-rehearsal-storage.js'),'utf8'),c);
    c.ImageAPI={getConfig:()=>({...opts,supported:true})};
    c.TM.APIModels={async list(){calls.push('models');return {models:[{id:'synthetic'}]};}};
    c.probeModelQuickCheck=async()=>{calls.push('text');return {stream:{ok:true},json:{ok:true}};};
    const src=fs.readFileSync(path.join(dir,'ui/adapter/config.js'),'utf8').replace(/^import .*;$/gm,'').replace(/\bexport (async function|function|const)\b/g,'$1');
    vm.runInContext(src+'\nwindow.fixtureConfig={listModels,saveAi,saveImage,testAi,testImage,setWebCorsProxy};',c);
    const x=c.fixtureConfig;
    assert.equal(x.saveAi('primary',opts).ok,!preview);
    assert.equal(x.saveAi('secondary',opts).ok,!preview);
    assert.equal(x.saveImage(opts).ok,!preview);
    assert.equal(x.setWebCorsProxy('https://example.invalid').ok,!preview);
    assert.equal((await x.testAi('primary',opts)).ok,!preview);
    assert.equal((await x.testImage(opts)).ok,!preview);
    if(preview){await assert.rejects(x.listModels(opts),/离线预演/);assert.deepEqual(calls,[]);assert.equal(changes.size,0);assert.deepEqual(c.P.ai,{});}
    else {assert.equal((await x.listModels(opts)).models[0],'synthetic');assert.deepEqual(calls,['text','image','models']);}
  }
}
(async()=>{
  await transportAndSettings();
  const open=await load();
  let visible=false,requests=0,advances=0,cancels=0,resolve,onDisk,onRestore,onPhase,onCasePhase,onUsage,appointment='no-proven-authority',custodyReview=false,ready=true,draftKinds=[],originalCouncil,rechecks=0,recheckReply;
  const ticket={};
  const game={on,refereeTrial:{
    isWorld:()=>visible,request:()=>{requests++;return {ready,ticket,appointment,custodyReview,draftKinds,originalCouncil};},
    advance(t,{onCommitted,onRestored,onProgress,onCaseProgress,onUsage:usage}){assert.equal(t,ticket);onDisk=onCommitted;onRestore=onRestored;onPhase=onProgress;onCasePhase=onCaseProgress;onUsage=usage;advances++;return new Promise(r=>{resolve=r;});},
    recheckStopped(t,here){assert.equal(t,ticket);rechecks++;return new Promise(r=>{recheckReply=ok=>r(ok&&here());});},
    cancel(t){assert.equal(t,ticket);cancels++;return true;}
  }};
  assert.equal(open(game),false);assert.equal(requests,0);
  visible=true;
  let councilOpens=0;
  originalCouncil='awaiting-choice';ready=false;
  open(game,undefined,undefined,undefined,()=>councilOpens++);
  const councilWait=sheets.at(-1),rule=find(councilWait.opts.content,n=>n.tag==='button.q-yapai')[0];
  assert(rule);assert.equal(rule.textContent,'去「政」选原议');assert.equal(councilWait.opts.actions.length,0);
  rule.props.onclick();rule.props.onclick();assert.equal(councilOpens,1);assert.equal(advances,0);
  assert.equal(councilWait.why,'original-council');
  open(game,undefined,undefined,undefined,()=>councilOpens++);
  const staleChoice=find(sheets.at(-1).opts.content,n=>n.tag==='button.q-yapai')[0];
  emit('view:changed');staleChoice.props.onclick();assert.equal(councilOpens,1);
  originalCouncil='unverified';
  open(game,undefined,undefined,undefined,()=>councilOpens++);
  assert.equal(find(sheets.at(-1).opts.content,n=>n.tag==='button.q-yapai').length,0);
  assert.equal(sheets.at(-1).opts.actions.length,0);sheets.at(-1).close('dismiss');
  originalCouncil=undefined;ready=true;
  assert.equal(open(game),true);assert.equal(advances,0);
  const ownLine=find(sheets.at(-1).opts.content,x=>x.tag==='p').at(-1);
  assert.match(ownLine.textContent,/未查到本位有可核验的原任命权.*不接真人送审/);
  const dismissed=sheets.at(-1);
  dismissed.close('dismiss');
  await dismissed.opts.actions[0].onclick({close:dismissed.close});
  assert.equal(advances,0,'a fading, already closed confirmation never opens a transaction');
  appointment='ambiguous-authority';open(game);
  const unclear=sheets.at(-1);
  assert.match(find(unclear.opts.content,x=>x.tag==='p').at(-1).textContent,/不止一项有效.*不能确定.*不任命/);
  const verify=find(unclear.opts.content,x=>x.tag==='button')[0];
  assert.equal(verify.textContent,'重新核对本位');
  appointment='no-proven-vacancy';
  verify.props.onclick();verify.props.onclick();
  assert.equal(unclear.why,'recheck');assert.equal(advances,0);
  const clear=sheets.at(-1);
  assert.match(find(clear.opts.content,x=>x.tag==='p').at(-1).textContent,/未查到辖内适用的正式空缺/);
  clear.close('dismiss');
  appointment='scope-and-vacancy';custodyReview=true;open(game);
  const oldView=sheets.at(-1);
  assert.match(find(oldView.opts.content,x=>x.tag==='p').at(-1).textContent,/有你可处置/);
  emit('view:changed');
  assert.deepEqual(oldView.opts.content.children,[],'the fading sheet cannot retain proof or custody details');
  await oldView.opts.actions[0].onclick({close:oldView.close});
  custodyReview=false;
  assert.equal(advances,0,'a stale-view click never starts a transaction');
  ready=false;draftKinds=['letter','conduct','letter','synthetic-not-a-field'];
  open(game);
  const blocked=sheets.at(-1),labels=find(blocked.opts.content,x=>x.tag==='li');
  assert.deepEqual(labels.map(n=>n.textContent),['书：仍有未提交的书札，请回传书页核对。','行：仍有未提交的行止，请回行止页核对。']);
  assert.equal(blocked.opts.actions.length,0);
  const retry=find(blocked.opts.content,x=>x.tag==='button')[0];
  assert.equal(retry.textContent,'重新核对');
  ready=true;draftKinds=[];
  retry.props.onclick();
  const fresh=sheets.at(-1);
  assert.equal(blocked.why,'recheck');
  assert.equal(fresh.opts.actions.length,1,'recheck offers a new explicit confirmation only');
  retry.props.onclick();assert.equal(sheets.at(-1),fresh);
  assert.equal(advances,0);
  fresh.close('dismiss');
  custodyReview=true;ready=false;draftKinds=['letter'];let shelf=0;
  open(game,()=>{},()=>{shelf++;});
  const reminder=sheets.at(-1),link=find(reminder.opts.content,x=>x.tag==='button'&&x.textContent==='查看接管待办')[0];
  assert.equal(reminder.opts.actions.length,0,'the draft prevents confirmation even with an authorized due case');
  assert.match(link.textContent,/查看接管待办/);
  link.props.onclick();link.props.onclick();assert.equal(shelf,1);
  assert.equal(advances,0,'opening the original desk cannot start a turn or dispose of a case');
  custodyReview=false;ready=true;draftKinds=[];
  appointment='scope-and-vacancy';open(game);
  const consent=sheets.at(-1);
  assert.match(find(consent.opts.content,x=>x.tag==='p').at(-1).textContent,/辖内实缺.*尚未核人选.*不任命/);
  assert.equal(consent.opts.actions.length,1,'the only action is still the ordinary rehearsal confirmation');
  const action=consent.opts.actions[0].onclick;
  const done=action({close:consent.close});
  action({close:consent.close});
  assert.equal(advances,1);
  const progress=sheets.at(-1);
  const stop=find(progress.opts.content,x=>x.tag==='button')[0];
  const note=find(progress.opts.content,x=>x.tag==='p')[0];
  assert.equal(note.props.role,'status');
  assert.match(note.textContent,/等待原回合/);
  onPhase('judge');assert.match(note.textContent,/逐案核对/);
  const publicCases=find(progress.opts.content,x=>x.tag==='p.referee-case-progress')[0];
  assert.equal(publicCases.textContent,'');
  onCasePhase({total:2,checked:1,deferred:1,failed:0,private:'密牍'});
  assert.match(publicCases.textContent,/2 \/ 2.*办结 1，留案 1，未成 0.*尚未入档/);
  onCasePhase({total:1,checked:2,deferred:0,failed:0});
  assert.doesNotMatch(publicCases.textContent,/密牍|2 \/ 1/);
  const publicFocus=find(progress.opts.content,x=>x.tag==='p.referee-case-focus')[0];
  assert.equal(publicFocus.textContent,'');
  onCasePhase({total:2,checked:1,deferred:0,failed:0,activeTitle:'公开水利原案',description:'不要显示原正文'});
  assert.equal(publicFocus.textContent,'正在调阅公开原案：「公开水利原案」。');
  emit('game:changed');assert.equal(publicFocus.textContent,'');
  onCasePhase({total:2,checked:1,deferred:0,failed:0,activeTitle:'另一原案'});
  assert.match(publicFocus.textContent,/另一原案/);
  const usageOf=sheet=>find(sheet.opts.content,x=>x.tag==='p.referee-local-usage')[0];
  const usage=usageOf(progress);
  assert.equal(usage.textContent,'');
  onUsage({calls:3,judge:2,chronicle:1,verify:0,other:0,sent:725,received:113,private:'密牍'});
  assert.match(usage.textContent,/离线答复 3 次.*裁判 2，史官 1，独立核验 0.*请求 725 字符，返回 113 字符/);
  onUsage({calls:1,judge:2,chronicle:1,verify:0,other:0,sent:725,received:113});
  assert.doesNotMatch(usage.textContent,/密牍|离线答复 1 次/);
  onPhase('secret-synthetic-contents');assert.doesNotMatch(note.textContent,/synthetic/);
  onPhase('chronicle');assert.match(note.textContent,/史官正在/);assert.equal(publicFocus.textContent,'');
  onCasePhase({total:2,checked:1,deferred:0,failed:0,activeTitle:'过期回调'});assert.equal(publicFocus.textContent,'');
  onPhase('settling');assert.match(note.textContent,/等待原结算与双槽存档确认/);
  stop.props.onclick();stop.props.onclick();assert.equal(cancels,1);
  onPhase('settling');assert.match(note.textContent,/只能等原存档核对/);
  emit('view:changed');
  assert.equal(progress.why,'changed');
  onPhase('judge');assert.equal(note.textContent,'');
  onUsage({calls:4,judge:2,chronicle:1,verify:1,other:0,sent:900,received:111});
  assert.equal(usage.textContent,'');
  onCasePhase({total:6,checked:6,deferred:0,failed:0});assert.equal(publicCases.textContent,'');
  stop.props.onclick();assert.equal(cancels,1,'a closed progress sheet no longer has a stop control');
  resolve({ok:true,state:'committed',sameView:true});await done;
  assert.equal(progress,sheets.at(-1),'a new viewer does not receive the old success sheet');
  open(game);
  const next=sheets.at(-1),settling=next.opts.actions[0].onclick({close:next.close});
  onUsage({calls:4,judge:2,chronicle:1,verify:1,other:0,sent:900,received:111});
  resolve({ok:false,state:'unconfirmed',sameView:true});await settling;
  const result=sheets.at(-1);
  const reportNote=x=>find(x.opts.content,n=>n.tag==='p')[0];
  assert.equal(result.opts.title,'预演回报');
  assert.match(reportNote(result).textContent,/不得再办同一回合/);
  assert.match(usageOf(result).textContent,/离线答复 4 次.*独立核验 1/);
  const noReplay=advances,sheetCount=sheets.length;
  onPhase('settling');assert.match(reportNote(result).textContent,/不得再办同一回合/);
  const closeoutOf=sheet=>find(sheet.opts.content,x=>x.tag==='div.referee-public-closeout')[0];
  assert.equal(closeoutOf(result),undefined);
  onDisk(2,()=>0,()=>({settled:1,deferred:2,failed:1,private:'勿展暗账'}));
  const summaryWire=JSON.stringify(closeoutOf(result));
  assert.match(summaryWire,/公开实账：1 件；仍可复核的公开留案：2 件/);
  assert.match(summaryWire,/仍可核对的公开未成：1 件。没有处置原案/);
  assert.doesNotMatch(summaryWire,/勿展暗账/);
  assert.match(usageOf(result).textContent,/离线答复 4 次/);
  assert.match(reportNote(result).textContent,/双槽存档已核对确认.*无需重办/);
  assert.equal(advances,noReplay);assert.equal(sheets.length,sheetCount);
  result.close('dismiss');
  open(game);
  const race=sheets.at(-1),starting=race.opts.actions[0].onclick({close:race.close});
  onDisk(3);resolve({ok:false,state:'unconfirmed',sameView:true});await starting;
  assert.match(reportNote(sheets.at(-1)).textContent,/已核对确认/,'terminal notice before the result callback never shows pending');
  sheets.at(-1).close('dismiss');
  open(game);
  const wait=sheets.at(-1),waiting=wait.opts.actions[0].onclick({close:wait.close});
  resolve({ok:false,state:'unconfirmed',sameView:true});await waiting;
  const stale=sheets.at(-1),staleNote=reportNote(stale);
  emit('view:changed');
  assert.equal(stale.why,'changed');
  onDisk(4,()=>0,()=>({settled:1,deferred:2}));onRestore('prepared-only');
  assert.equal(closeoutOf(stale),undefined);
  assert.equal(staleNote.textContent,'','a receipt closed or crossing viewpoint cannot be revived');
  for(const [kind,early,label] of [
    ['prepared-only',false,/本回合尚未推演/],['aborted',false,/本回合没有提交/],['aborted',true,/本回合没有提交/]
  ]){
    open(game);
    const dialog=sheets.at(-1),pending=dialog.opts.actions[0].onclick({close:dialog.close});
    if(early)onRestore(kind);
    resolve({ok:false,state:'unconfirmed',sameView:true});await pending;
    const report=sheets.at(-1);
    if(!early){
      assert.match(reportNote(report).textContent,/不得再办同一回合/);
      onRestore(kind);
    }
    assert.match(reportNote(report).textContent,label);
    assert.match(reportNote(report).textContent,kind==='aborted'?/原确认票已作废/:/预演资格已结束/);
    assert.doesNotMatch(reportNote(report).textContent,/重试|重新发起/);
    report.close('dismiss');
  }
  for(const state of ['unconfirmed','committed','rolled-back']){
    open(game);
    const x=sheets.at(-1),pending=x.opts.actions[0].onclick({close:x.close});
    const progress=sheets.at(-1),note=find(progress.opts.content,n=>n.tag==='p')[0];
    const source=fs.readFileSync(path.join(__dirname,'../ui/kit/components/juan.js'),'utf8').split('export function closeScrolls')[1];
    vm.runInNewContext('function closeScrolls'+source+'\ncloseScrolls();',{stack:[progress]});
    assert.equal(progress.why,'sync');assert.equal(note.textContent,'');
    onPhase('settling');onDisk(9,()=>0);
    resolve({ok:state==='committed',state,sameView:true});await pending;
    assert.equal(sheets.at(-1),progress,'synchronized closing cannot reopen a terminal report');
  }
  for(const [state,stopped,mentionsStop] of [['rolled-back',true,true],['rolled-back',undefined,false],['unconfirmed',true,false]]){
    open(game);
    const x=sheets.at(-1),done=x.opts.actions[0].onclick({close:x.close});
    resolve({ok:false,state,stopped,sameView:true});await done;
    const report=sheets.at(-1);
    assert.equal(/已按停止请求还原/.test(reportNote(report).textContent),mentionsStop);
    report.close('dismiss');
  }
  for(const [state,cause,expected] of [
    ['rolled-back','original-changed',/原凭据或可见范围/],
    ['rolled-back','case-incomplete',/未核完必审事项/],
    ['rolled-back','annal-unverified',/不能发出试录/],
    ['rolled-back','storage-aborted',/确认写入中止/],
    ['rolled-back','draft-changed',/未代你清稿/],
    ['rolled-back','限知故障原文',null],['unconfirmed','storage-aborted',null]
  ]){
    open(game);
    const x=sheets.at(-1),done=x.opts.actions[0].onclick({close:x.close});
    resolve({state,rollbackCause:cause,sameView:true});await done;
    const report=sheets.at(-1),detail=find(report.opts.content,n=>n.tag==='p.referee-rollback-detail')[0];
    if(expected)assert.match(detail.textContent,expected);else assert.equal(detail,undefined);
    assert.doesNotMatch(JSON.stringify(report.opts.content),/限知故障原文/);
    assert.equal(find(report.opts.content,n=>n.tag==='button').length,0,'no automatic replay or reopen offer');
    report.close('dismiss');
  }
  for(const out of ['rechecked','dismiss','denied','immediate-abort']){
    open(game);const x=sheets.at(-1),done=x.opts.actions[0].onclick({close:x.close});
    const reason=out==='immediate-abort'?{rollbackCause:'storage-aborted'}:{stopped:true};
    resolve({state:'rolled-back',...reason,recheckToken:ticket,sameView:true});await done;
    const report=sheets.at(-1),btn=find(report.opts.content,n=>n.tag==='button')[0],oldAdvance=advances;
    assert.match(btn.textContent,/重新核对此回合/);
    const once=rechecks,clicking=btn.props.onclick();await btn.props.onclick();assert.equal(rechecks,once+1);
    if(out==='dismiss')report.close('dismiss');
    recheckReply(out!=='denied');await clicking;
    assert.equal(advances,oldAdvance);
    if(out==='rechecked'||out==='immediate-abort'){
      assert.equal(report.why,'rechecked');assert.equal(sheets.at(-1).opts.actions[0].label,'确认预演本回合');
      sheets.at(-1).close('dismiss');
    }else if(out==='dismiss')assert.equal(sheets.at(-1),report);
    else {assert.match(reportNote(report).textContent,/不能重新核对/);report.close('dismiss');}
  }
  for(const stage of ['late-abort','early-abort','late-prepared','late-commit','dismissed-abort']){
    open(game);
    const x=sheets.at(-1),done=x.opts.actions[0].onclick({close:x.close});
    if(stage==='early-abort')onRestore('aborted',ticket);
    resolve({state:'unconfirmed',sameView:true});await done;
    const sheet=sheets.at(-1),buttons=()=>find(sheet.opts.content,n=>n.tag==='button');
    assert.equal(buttons().length,stage==='early-abort'?1:0);
    if(stage==='late-commit')onDisk(2);
    if(stage==='late-prepared')onRestore('prepared-only',ticket);
    if(stage==='dismissed-abort')sheet.close('dismiss');
    if(stage==='late-abort'||stage==='dismissed-abort')onRestore('aborted',ticket);
    if(stage==='early-abort'||stage==='late-abort'){
      const [button]=buttons();
      assert.match(reportNote(sheet).textContent,/原写盘已确认中止，已回退/);
      const wasAdvances=advances, action=button.props.onclick();
      recheckReply(true);await action;
      assert.equal(sheet.why,'rechecked');assert.equal(advances,wasAdvances);
      assert.equal(sheets.at(-1).opts.actions[0].label,'确认预演本回合');
      sheets.at(-1).close('dismiss');
    }else {
      assert.equal(buttons().length,0);
      sheet.close('dismiss');
    }
  }
  const opened=[], publicButton=sheet=>find(sheet.opts.content,x=>x.tag==='button')[0];
  for(const variant of ['early','late','unavailable','no-callback','rolled-back','changed']){
    open(game,()=>{},null,i=>opened.push(i));
    const x=sheets.at(-1),done=x.opts.actions[0].onclick({close:x.close});
    let locator=8;
    if(variant==='early'||variant==='unavailable'||variant==='changed') onDisk(6,()=>locator);
    resolve({ok:variant==='early',state:variant==='early'||variant==='no-callback'?'committed':variant==='rolled-back'?'rolled-back':'unconfirmed',sameView:true});
    await done;
    const sheet=sheets.at(-1);
    assert.equal(!!publicButton(sheet),['early','unavailable','changed'].includes(variant),variant);
    if(variant==='no-callback'){
      assert.match(reportNote(sheet).textContent,/已按原回执核对，并写入预演存档/);
      assert.doesNotMatch(reportNote(sheet).textContent,/已入史记/);
    }
    if(variant==='late')onDisk(6,()=>locator);
    if(variant==='rolled-back')onRestore('aborted');
    const link=publicButton(sheet);
    if(link){
      assert.match(link.textContent,/查看本回合公开试录/);
      if(variant==='unavailable')locator=null;
      if(variant==='changed')emit('view:changed');
      const expected=opened.length+(['early','late'].includes(variant)?1:0);
      link.props.onclick();link.props.onclick();
      assert.equal(opened.length,expected,'the button never follows a stale, missing, or already opened result');
    }
    sheet.close('dismiss');
  }
  assert.deepEqual(opened,[8,8]);
  const plainRequest=game.refereeTrial.request;
  game.refereeTrial.request=()=>({...plainRequest(),callLimit:3});
  open(game);
  const budget=sheets.at(-1);
  assert(find(budget.opts.content,n=>n.tag==='p').some(n=>n.textContent.includes('最多 3 次离线答复')));
  const completed=budget.opts.actions[0].onclick({close:budget.close});
  resolve({state:'rolled-back',sameView:true,budgetLimitReached:3,recheckToken:ticket});await completed;
  const rollback=sheets.at(-1);
  assert(find(rollback.opts.content,n=>n.tag==='p.referee-rollback-detail').some(n=>n.textContent.includes('已用完 3 次离线答复')));
  assert(find(rollback.opts.content,n=>n.tag==='button').some(n=>n.textContent==='重新核对此回合'));
  rollback.close('dismiss');
  {
    game.refereeTrial.request=()=>({...plainRequest(),waitLimit:2});
    open(game);
    const waitSheet=sheets.at(-1);
    assert(find(waitSheet.opts.content,n=>n.tag==='p').some(n=>n.textContent.includes('答复时限 2 秒')));
    const waiting=waitSheet.opts.actions[0].onclick({close:waitSheet.close});
    resolve({state:'rolled-back',sameView:true,waitLimitReached:2,recheckToken:ticket});await waiting;
    const timeoutReport=sheets.at(-1);
    assert(find(timeoutReport.opts.content,n=>n.tag==='p.referee-rollback-detail').some(n=>n.textContent.includes('等满 2 秒')));
    assert(find(timeoutReport.opts.content,n=>n.tag==='button').some(n=>n.textContent==='重新核对此回合'));
    timeoutReport.close('dismiss');
  }
  {
    game.refereeTrial.request=()=>({...plainRequest(),charsLimit:10000});
    open(game);
    const sizes=sheets.at(-1);
    assert(find(sizes.opts.content,n=>n.tag==='p').some(n=>n.textContent.includes('最多 10000 字符')));
    const running=sizes.opts.actions[0].onclick({close:sizes.close});
    resolve({state:'rolled-back',sameView:true,charsLimitReached:10000,recheckToken:ticket});await running;
    const report=sheets.at(-1);
    assert(find(report.opts.content,n=>n.tag==='p.referee-rollback-detail').some(n=>n.textContent.includes('超限的回包未执行')));
    assert(find(report.opts.content,n=>n.tag==='button').some(n=>n.textContent==='重新核对此回合'));
    report.close('dismiss');
  }
  {
    game.refereeTrial.request=plainRequest;
    open(game);
    const audit=sheets.at(-1);
    const running=audit.opts.actions[0].onclick({close:audit.close});
    resolve({state:'rolled-back',sameView:true,rollbackCause:'audit-incomplete',recheckToken:ticket});await running;
    const report=sheets.at(-1);
    assert(find(report.opts.content,n=>n.tag==='p.referee-rollback-detail').some(n=>n.textContent.includes('独立核账未通过')));
    const button=find(report.opts.content,n=>n.tag==='button'&&n.textContent==='重新核对此回合')[0];
    const wasAdvances=advances, resume=button.props.onclick();recheckReply(true);await resume;
    assert.equal(advances,wasAdvances,'no replay when reopening the original confirmation');
    assert.equal(sheets.at(-1).opts.actions[0].label,'确认预演本回合');
    sheets.at(-1).close('dismiss');
  }
  console.log('PASS actual rehearsal sheet: default hidden, explicit action, one invocation, truthful stop and no cross-view receipt');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
