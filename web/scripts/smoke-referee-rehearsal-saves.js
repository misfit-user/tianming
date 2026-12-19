'use strict';
// Test the actual isolated archive chooser and its async hand-off only.
// Original slot reads are stubbed at the adapter, never using an existing save.
const assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const nodes=x=>x&&typeof x==='object'?[x,...(x.children||[]).flatMap(nodes)]:[];
const text=x=>typeof x==='string'?x:(x?.children||[]).map(text).join('');
const h=(tag,attrs,...children)=>{
 if(!attrs||typeof attrs!=='object'||attrs.tag||Array.isArray(attrs)){children.unshift(attrs);attrs={};}
 return {tag,attrs,children:children.flat(Infinity).filter(x=>x!=null&&x!==false)};
};
const wait=()=>new Promise(r=>setImmediate(r));
async function fixture(preview,inGame,delayRead,deferConfirmClose=false,resume=false,mirrorOnly=false){
 const sheets=[],subs=new Map(),loads=[],warnings=[],covers=[],intents=[];
 let transitioned=0;
 const on=(e,f)=>{if(!subs.has(e))subs.set(e,new Set());subs.get(e).add(f);return()=>subs.get(e).delete(f);};
 const emit=e=>{for(const f of subs.get(e)||[])f();};
 const ports={h,replaceChildren(x,...children){x.children=children.flat(Infinity).filter(x=>x!=null&&x!==false);},
   juan(opts){
    let done,queued=false;
    const j={opts,why:null,get closing(){return !!j.why;},close(reason){
      if(j.why)return;j.why=reason;opts.onClosing?.(reason);
      if(deferConfirmClose&&['启封此卷？','续离线预演？','恢复首回开工前？','恢复本回合开工前？'].includes(opts.title))queued=true;else done(reason);
    },finishClose(){assert(queued);queued=false;done(j.why);}};
    j.closed=new Promise(r=>{done=r;});sheets.push(j);return j;
   },
   num:n=>n,toast:s=>warnings.push(s),bus:{on},cover(){
    let reveal;
    const painted=new Promise(r=>{reveal=r;});
    const state={painted,reveal,closed:false,done(){state.closed=true;}};
    covers.push(state);return state;
   }};
 const names=Object.keys(ports);
 const built=await esbuild.build({
  entryPoints:[path.join(__dirname,'../ui/screens/saves.js')],bundle:true,write:false,format:'cjs',platform:'browser',
  plugins:[{name:'isolated-archive-ports',setup(b){
   b.onResolve({filter:/^\.\.?\//},a=>({path:a.path,namespace:'test-archive'}));
   b.onLoad({filter:/.*/,namespace:'test-archive'},()=>({contents:'export const {'+names.join(',')+'}=ports;'}));
  }}]
 });
 const module={exports:{}};
 vm.runInNewContext(built.outputFiles[0].text,{module,ports,document:{getElementById:()=>null,body:{}},setTimeout,clearTimeout});
 const game={refereeTrial:{isWorld:()=>preview,canReopenArchive:mode=>typeof resume==='string'?mode===resume:resume===true&&(mode===undefined||mode==='committed')},on,saves:{
  list:async()=>({slots:[mirrorOnly?{key:'auto-mirror',name:'旧式镜像',turn:4,slot:null,auto:true,mirrorOnly}:{key:'slot:0',name:'本窗合成档',turn:4,slot:0,auto:true}],pre:{key:'pre',name:'恢复点',turn:4},desktop:[]}),
  async load(key,entry){
   if(entry&&!entry.current())throw Error('obsolete archive selection');
   let ownEntry=false;
   entry?.watch(()=>ownEntry);
   loads.push(key);intents.push(typeof entry?.resume==='string'?entry.resume:entry?.resume===true);if(delayRead)await delayRead;
   ownEntry=true;emit('game:entered');ownEntry=false;return true;
  }
 }};
 const sheet=module.exports.openSaves({game,inGame,onLoaded:cov=>{transitioned++;cov.done();}});
 await wait();
 const button=label=>nodes(sheet.opts.content).find(n=>n.tag.startsWith('button')&&text(n)===label);
 return {sheet,button,emit,sheets,loads,warnings,covers,intents,get transitioned(){return transitioned;}};
}
(async()=>{
 const ordinary=await fixture(false,false);
 assert.match(text(ordinary.sheet.opts.content),/推演须重来/);
 assert.equal(ordinary.button('读恢复点'),undefined);
 const regular=ordinary.button('启封').attrs.onclick();
 ordinary.covers[0].reveal();await regular;
 assert.deepEqual(ordinary.loads,['slot:0']);assert.equal(ordinary.transitioned,1);

 for(const choice of ['close','borrow','paint','success']){
  const x=await fixture(true,true);
  assert.match(text(x.sheet.opts.content),/不恢复裁判预演资格/);
  assert.match(text(x.sheet.opts.content),/不表示该回合已经提交/);
  assert.doesNotMatch(text(x.sheet.opts.content),/推演须重来/);
  const click=x.button('读恢复点').attrs.onclick;
  const pending=click();click();assert.equal(x.sheets.length,2);
  const ask=x.sheets.at(-1);
  const confirm=()=>ask.opts.actions[0].onclick({close:ask.close});
  if(choice==='close'||choice==='borrow'){
   if(choice==='close')x.sheet.close('dismiss');else x.emit('view:changed');
   assert.equal(ask.why,'changed');
   confirm();await pending;
   assert.deepEqual(x.loads,[]);assert.deepEqual(x.covers,[]);
   assert.equal(text(x.sheet.opts.content),'');
   continue;
  }
  confirm();await wait();
  assert.equal(x.covers.length,1);
  if(choice==='paint') x.emit('game:entered');
  x.covers[0].reveal();await pending;
  assert(x.covers[0].closed);assert.deepEqual(x.warnings,[]);
  assert.deepEqual(x.loads,choice==='success'?['pre']:[]);
  assert.equal(x.transitioned,choice==='success'?1:0);
  assert.equal(x.sheet.why,choice==='success'?'ok':'changed');
 }
 // Original juan marks it closing synchronously, but resolves .closed only
 // after the fold animation. A callback retained during that animation is not consent.
 for(const reason of ['dismiss','sync','ok']){
  const x=await fixture(true,true,undefined,true);
  const pending=x.button('读恢复点').attrs.onclick();
  const ask=x.sheets.at(-1),confirm=()=>ask.opts.actions[0].onclick({close:ask.close});
  if(reason==='ok')confirm();else ask.close(reason);
  assert(ask.closing);
  confirm(); // The original button can still exist until the veil is gone.
  assert.equal(ask.why,reason);
  ask.finishClose();
  await wait();
  assert.equal(x.covers.length,reason==='ok'?1:0,'only an actual confirmation may begin loading');
  if(reason==='ok')x.covers[0].reveal();
  await pending;
  assert.deepEqual(x.loads,reason==='ok'?['pre']:[]);
  assert.equal(x.transitioned,reason==='ok'?1:0);
 }
 for(const decline of [false,true]){
  let release,fail;
  const delay=new Promise((resolve,reject)=>{release=resolve;fail=reject;});
  const pending=await fixture(true,false,delay);
  const read=pending.button('启封').attrs.onclick();
  pending.covers[0].reveal();await wait();
  assert.deepEqual(pending.loads,['slot:0'],'the original reader has already taken ownership');
  pending.emit('view:changed');
  if(decline)fail(Error('synthetic load failure'));else release();
  await read;
  assert.equal(pending.sheet.why,'changed');
  assert.equal(pending.transitioned,0);
  assert.deepEqual(pending.warnings,[]);
  assert(pending.covers[0].closed);
 }
 // The old reader is still in storage and has not claimed the actual
 // replacement transaction. Another completed read must close this directory.
 let supersede;
 const old=await fixture(true,false,new Promise((_,reject)=>{supersede=reject;}));
 const read=old.button('启封').attrs.onclick();
 old.covers[0].reveal();await wait();
 assert.deepEqual(old.loads,['slot:0']);
 old.emit('game:entered');
 assert.equal(old.sheet.why,'changed');
 assert.equal(text(old.sheet.opts.content),'');
 supersede(Error('synthetic superseded read'));
 await read;
 assert.deepEqual(old.warnings,[]);
 assert.equal(old.transitioned,0);
 assert(old.covers[0].closed);
 const shelved=await fixture(true,false);
 const start=shelved.button('启封').attrs.onclick();
 shelved.covers[0].reveal();await start;
 assert.deepEqual(shelved.loads,['slot:0']);
 assert.equal(shelved.transitioned,1);
 const onlyOriginal=await fixture(true,true);
 assert.equal(onlyOriginal.button('续离线预演'),undefined);
 assert.equal(ordinary.button('续离线预演'),undefined);
 for(const reason of ['dismiss','ok']){
  const x=await fixture(true,true,undefined,true,true);
  const pending=x.button('续离线预演').attrs.onclick();
  const ask=x.sheets.at(-1);assert.equal(ask.opts.title,'续离线预演？');
  assert.match(text(ask.opts.content),/仍须另行确认下一回合/);
  const select=()=>ask.opts.actions[0].onclick({close:ask.close});
  if(reason==='ok')select();else ask.close(reason);
  select();ask.finishClose();await wait();
  assert.equal(x.covers.length,reason==='ok'?1:0);
  if(reason==='ok')x.covers[0].reveal();await pending;
  assert.deepEqual(x.loads,reason==='ok'?['slot:0']:[]);
  assert.deepEqual(x.intents,reason==='ok'?[true]:[]);
  assert.equal(x.transitioned,reason==='ok'?1:0);
 }
 {
  const x=await fixture(true,false,undefined,false,true,true);
  assert.match(text(x.sheet.opts.content),/旧式自动存档，只供启封/);
  assert.equal(x.button('续离线预演'),undefined);
  assert.equal(x.button('抄送副本'),undefined);
  const reading=x.button('启封').attrs.onclick();
  x.covers[0].reveal();await reading;
  assert.deepEqual(x.loads,['auto-mirror']);assert.deepEqual(x.intents,[false]);
  assert.equal(x.transitioned,1);
 }
 {
  const x=await fixture(true,false,undefined,false,'initial');
  assert.equal(x.button('续离线预演'),undefined);
  const waiting=x.button('恢复首回预演').attrs.onclick();
  const ask=x.sheets.at(-1);assert.equal(ask.opts.title,'恢复首回开工前？');
  assert.match(text(ask.opts.content),/首回没有封盘/);
  assert.equal(ask.opts.actions[0].label,'读回开工前');
  ask.opts.actions[0].onclick({close:ask.close});await wait();
  x.covers[0].reveal();await waiting;
  assert.deepEqual(x.loads,['pre']);assert.deepEqual(x.intents,['initial']);
 }
 {
  const x=await fixture(true,false,undefined,false,'next');
  assert.equal(x.button('恢复首回预演'),undefined);
  const waiting=x.button('恢复本回合预演').attrs.onclick();
  const ask=x.sheets.at(-1);assert.equal(ask.opts.title,'恢复本回合开工前？');
  assert.match(text(ask.opts.content),/上期的封盘结果保留/);
  assert.equal(ask.opts.actions[0].label,'读回开工前');
  ask.opts.actions[0].onclick({close:ask.close});await wait();
  x.covers[0].reveal();await waiting;
  assert.deepEqual(x.loads,['pre']);assert.deepEqual(x.intents,['next']);
 }
 console.log('PASS isolated archive explains checkpoints and hands only a current deliberate selection to the original reader');
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
