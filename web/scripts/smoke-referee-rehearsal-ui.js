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
  let visible=false,requests=0,advances=0,cancels=0,resolve,onDisk,onRestore,onPhase,appointment='no-proven-authority',custodyReview=false,ready=true,draftKinds=[];
  const ticket={};
  const game={on,refereeTrial:{
    isWorld:()=>visible,request:()=>{requests++;return {ready,ticket,appointment,custodyReview,draftKinds};},
    advance(t,{onCommitted,onRestored,onProgress}){assert.equal(t,ticket);onDisk=onCommitted;onRestore=onRestored;onPhase=onProgress;advances++;return new Promise(r=>{resolve=r;});},
    cancel(t){assert.equal(t,ticket);cancels++;return true;}
  }};
  assert.equal(open(game),false);assert.equal(requests,0);
  visible=true;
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
  onPhase('secret-synthetic-contents');assert.doesNotMatch(note.textContent,/synthetic/);
  onPhase('chronicle');assert.match(note.textContent,/史官正在/);
  onPhase('settling');assert.match(note.textContent,/等待原结算与双槽存档确认/);
  stop.props.onclick();stop.props.onclick();assert.equal(cancels,1);
  onPhase('settling');assert.match(note.textContent,/只能等原存档核对/);
  emit('view:changed');
  assert.equal(progress.why,'changed');
  onPhase('judge');assert.equal(note.textContent,'');
  stop.props.onclick();assert.equal(cancels,1,'a closed progress sheet no longer has a stop control');
  resolve({ok:true,state:'committed',sameView:true});await done;
  assert.equal(progress,sheets.at(-1),'a new viewer does not receive the old success sheet');
  open(game);
  const next=sheets.at(-1),settling=next.opts.actions[0].onclick({close:next.close});
  resolve({ok:false,state:'unconfirmed',sameView:true});await settling;
  const result=sheets.at(-1);
  const reportNote=x=>find(x.opts.content,n=>n.tag==='p'&&!n.props.role)[0];
  const evidence=x=>find(x.opts.content,n=>n.tag==='p.referee-receipt-count')[0]?.textContent||'';
  assert.equal(result.opts.title,'预演回报');
  assert.match(reportNote(result).textContent,/不得再办同一回合/);
  const noReplay=advances,sheetCount=sheets.length;
  onPhase('settling');assert.match(reportNote(result).textContent,/不得再办同一回合/);
  assert.equal(evidence(result),'','unknown save is not zero receipts');
  onDisk(2,undefined,()=>1);
  assert.match(reportNote(result).textContent,/双槽存档已核对确认.*无需重办/);
  assert.match(evidence(result),/本位.*1 条.*原执行回执/);
  assert.equal(advances,noReplay);assert.equal(sheets.length,sheetCount);
  result.close('dismiss');
  open(game);
  const race=sheets.at(-1),starting=race.opts.actions[0].onclick({close:race.close});
  onDisk(3,undefined,()=>0);resolve({ok:false,state:'unconfirmed',sameView:true});await starting;
  assert.match(reportNote(sheets.at(-1)).textContent,/已核对确认/,'terminal notice before the result callback never shows pending');
  assert.match(evidence(sheets.at(-1)),/没有本位可见的已核执行回执.*不等于本期无事/);
  sheets.at(-1).close('dismiss');
  open(game);
  const noProof=sheets.at(-1),waitingProof=noProof.opts.actions[0].onclick({close:noProof.close});
  onDisk(3,undefined,()=>null);resolve({ok:true,state:'committed',sameView:true});await waitingProof;
  assert.equal(evidence(sheets.at(-1)),'','a true commit with no count proof does not claim 0');
  sheets.at(-1).close('dismiss');
  open(game);
  const wait=sheets.at(-1),waiting=wait.opts.actions[0].onclick({close:wait.close});
  resolve({ok:false,state:'unconfirmed',sameView:true});await waiting;
  const stale=sheets.at(-1),staleNote=reportNote(stale);
  emit('view:changed');
  assert.equal(stale.why,'changed');
  onDisk(4,undefined,()=>1);onRestore('prepared-only');
  assert.equal(evidence(stale),'','retired sheet cannot display an old count');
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
    assert.match(reportNote(report).textContent,/预演资格已结束/);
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
  open(game);
  const unopened=sheets.at(-1), beforeStart=unopened.opts.actions[0].onclick({close:unopened.close});
  const beforeCancellations=cancels;
  find(sheets.at(-1).opts.content,n=>n.tag==='button')[0].props.onclick();
  assert.equal(cancels,beforeCancellations+1);
  resolve({ok:false,state:'stopped-before-start',sameView:true});await beforeStart;
  const cancelledBefore=sheets.at(-1);
  assert.match(reportNote(cancelledBefore).textContent,/尚未开始.*未写存档.*重新确认/);
  assert.doesNotMatch(reportNote(cancelledBefore).textContent,/还原|资格已结束|未能开启/);
  assert.equal(find(cancelledBefore.opts.content,n=>n.tag==='button').length,0,'never start another run on the result sheet');
  cancelledBefore.close('dismiss');
  // A successful receipt and one public, unactioned failure are distinct.
  open(game);
  const partialConfirm=sheets.at(-1),partialWait=partialConfirm.opts.actions[0].onclick({close:partialConfirm.close});
  resolve({ok:false,state:'unconfirmed',sameView:true});await partialWait;
  const partialReport=sheets.at(-1);
  const partialResult=find(partialReport.opts.content,n=>n.tag==='p.referee-public-case-result')[0];
  assert.equal(partialResult.textContent,'','no outcome asserted while storage is pending');
  onDisk(2,undefined,()=>1,()=>true);
  assert.match(evidence(partialReport),/本位.*1 条.*原执行回执/);
  assert.match(partialResult.textContent,/未办成.*未记入实账.*「政」/);
  assert(!partialResult.hidden);
  emit('view:changed');
  assert.equal(partialResult.textContent,'');
  onDisk(2,undefined,()=>1,()=>true);
  assert.equal(partialResult.textContent,'','a retired sheet cannot be populated by a late result');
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
  console.log('PASS actual rehearsal sheet: default hidden, explicit action, one invocation, truthful stop and no cross-view receipt');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
