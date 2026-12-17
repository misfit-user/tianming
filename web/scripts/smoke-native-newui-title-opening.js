'use strict';
// Actual NewUI opening, native selector and contract in one small ordinary game.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const {webcrypto}=require('node:crypto'), {fixture}=require('./fixtures/native-start-fixture.cjs');
const root=path.resolve(__dirname,'..'), noop=()=>{};
const nodes=n=>n&&typeof n==='object'?[n,...n.children.flatMap(nodes)]:[];
const text=n=>typeof n==='string'?n:(n?.textContent||'')+(n?.children||[]).map(text).join('');
function h(tag,p,...children){
 if(!p||typeof p!=='object'||p.tag||Array.isArray(p)){children.unshift(p);p={};}
 const classes=new Set(),events=new Map();
 const n={tag,props:p,tagName:tag.split('.')[0].toUpperCase(),style:{},dataset:{},children:[],className:'',textContent:'',value:'',
  classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),
   toggle(x,on){return (on===undefined?!classes.has(x):on)?classes.add(x):classes.delete(x);}},
  setAttribute(k,v){n[k]=v;},removeAttribute(k){delete n[k];},
  addEventListener(k,fn){(events.get(k)||events.set(k,[]).get(k)).push(fn);},
  trigger(k,e={preventDefault:noop}){return Promise.all((events.get(k)||[]).map(f=>f(e)));},
  focus:noop,showModal(){n.open=true;},close(){n.open=false;},remove(){n.parent?.children.splice(n.parent.children.indexOf(n),1);},
  append(...x){for(const v of x.flat(Infinity).filter(v=>v!=null&&v!==false)){if(typeof v==='object')v.parent=n;n.children.push(v);}},
  appendChild(x){n.append(x);return x;},
  replaceChildren(...x){n.children=[];n.append(...x);},
  querySelectorAll(sel){return nodes(n).slice(1).filter(x=>x.tag===sel||x.tag.startsWith(sel+'.'));}};
 n.append(...children);return n;
}
const pause=()=>new Promise(r=>setImmediate(r));
async function waitFor(f,label){for(let i=0;i<100;i++){const x=f();if(x)return x;await pause();}throw Error(label);}
function book(){
 const {scenario,map,bytes}=fixture(),catalogue=structuredClone(scenario);
 catalogue.nativeStart.rulesets.forEach(r=>Object.assign(r,{requiredCapabilities:['tm-native-world/1'],config:{privateTreasuryEnabled:false}}));
 catalogue.nativeStart.accounts.forEach(a=>Object.assign(a,{resource:'money',flowModel:{type:'none'}}));
 catalogue.military.initialTroops.forEach(a=>Object.assign(a,{monthlyMoneyPayPerSoldier:0,monthlyGrainPayPerSoldier:0,monthlyClothPayPerSoldier:0}));
 catalogue.officeRegistryByFaction.fb[0].positions[0].salaryPayments=[];
 catalogue.nativeStart.assets=[{assetId:catalogue.nativeStart.mapRef.assetId,encoding:'utf8',text:Buffer.from(bytes).toString('utf8')}];
 assert.equal(map.cells.length,3);return catalogue;
}
let build;
async function harness(){
 const scenario=book(), domain=()=>{attempts++;throw Error('model/network out of scope');};
 const body=h('body'),head=h('head'),menu=h('main'),legacy=h('div');legacy.id='scn-page';let attempts=0,entered=0;
 const documents=[body,head,legacy],hooks=new Map(),sheets=[],veils=[],timers=new Set();
 const document={body,head,readyState:'complete',createElement:h,querySelector:()=>null,querySelectorAll:()=>[],
  getElementById:id=>documents.flatMap(nodes).find(x=>x.id===id)||null};
 let last=0;
 const c={document,console,TextEncoder,TextDecoder,AbortController,DOMException,crypto:webcrypto,performance,structuredClone,URLSearchParams,
  location:new URL('http://127.0.0.1/'),
  GM:{running:false,turn:7,saveName:'旧存卷',chars:[]},
  P:{scenarios:[scenario],ai:{},conf:{}},localStorage:{getItem:()=>null,setItem:noop,removeItem:noop},
  _endTurnInternal:domain,callAISmart:domain,callAI:domain,fetch:domain,requestIdleCallback:noop,addEventListener:noop,
  showLoading:noop,hideLoading:noop,toast:noop,showTurnResult:noop,renderGameState:noop,
  MutationObserver:class{observe(){} disconnect(){}},
  setTimeout(f,ms){if(ms===600000){const id=++last;timers.add(id);return id;}return setTimeout(f,ms);},
  clearTimeout(id){timers.delete(id);clearTimeout(id);},
  GameHooks:{on(k,f){(hooks.get(k)||hooks.set(k,[]).get(k)).push(f);},
   run(k,...args){for(const fn of hooks.get(k)||[])fn(...args);}},
  enterGame(){for(const fn of hooks.get('enterGame:after')||[])fn();},
  _$:id=>document.getElementById(id),findScenarioById:id=>c.P.scenarios.find(s=>s.id===id)||null};
 c.window=c;vm.createContext(c);
 c.P.scenarios=vm.runInContext('JSON.parse('+JSON.stringify(JSON.stringify([scenario]))+')',c);
 const load=f=>vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),c,{filename:f});
 for(const f of ['tm-start-contracts.js','tm-start-compiler.js','tm-faction-membership.js','tm-start-world.js','tm-native-fiscal-adapter.js','tm-start-selector.js','tm-patches-start.js','tm-seat.js'])load(f);
 assert.deepEqual(Array.from(c.TM.NativeWorld.inspect(scenario)),[]);
 const bundle=await (build||=esbuild.build({stdin:{contents:"export {game} from './ui/adapter/game.js'; export {createTitle} from './ui/screens/title.js';",resolveDir:root},
  bundle:true,write:false,platform:'browser',format:'cjs',plugins:[{name:'paint-only',setup(b){
   b.onResolve({filter:/^(?:\.\.\/core\/dom\.js|\.\.\/kit\/index\.js|\.\/loading\.js)$/},a=>a.importer.endsWith('/screens/title.js')?{namespace:'paint',path:a.path}:null);
   b.onLoad({filter:/.*/,namespace:'paint'},a=>({contents:a.path.includes('/dom.')?
    'export const {h}=ports;':a.path.includes('/loading.')?
    'export const {cover}=ports;':'export const {juan,qianzi,zhou,loadFonts,yapai}=ports;'}));
  }}]}));
 const ports={h,loadFonts:async()=>{},yapai:noop,zhou:()=>h('div'),qianzi:()=>h('select'),
  cover(){const veil={painted:Promise.resolve(),done(){veil.closed=true;}};veils.push(veil);return veil;},
  juan(opts){const sheet={opts,close(reason){sheet.reason=reason;}};sheets.push(sheet);return sheet;}};
 const module={exports:{}};
 vm.runInContext('(function(module,ports){'+bundle.outputFiles[0].text+'\n})',c)(module,ports);
 const {game,createTitle}=module.exports;
 c.doActualStart=()=>{throw Error('ordinary legacy world builder is out of this synthetic native opening');};
 await game.boot();
 const title=createTitle({root:menu,stage:{},study:{onFrame:noop,setShot:noop},game,onEnter(){entered++;}});
 await title.show();
 const visible=()=>nodes(menu).some(n=>n.tag==='section.scr.scr-title'&&n.classList.contains('on'));
 function open(){
  const item=nodes(menu).find(n=>n.tag==='button.primary'&&text(n).includes('開卷'));
  item.props.onclick();const paper=sheets.at(-1);
  assert.equal(paper.opts.actions[0].label,'展卷');paper.opts.actions[0].onclick({close:paper.close});
 }
 const selector=()=>document.getElementById('tm-native-start-selector');
 async function panel(){
  const dialog=await waitFor(selector,'actual native role selector did not open');
  await waitFor(()=>['choosing','failed'].includes(c.TM.NativeStart.status().phase),'authored roles did not load');
  assert.equal(c.TM.NativeStart.status().phase,'choosing',text(dialog));
  return dialog;
 }
 return {c,scenario,legacy,open,panel,visible,selector,timers,veils,sheets,entered:()=>entered,attempts:()=>attempts,game,load};
}
async function cancellation(before){
 const w=await harness(),identity=w.c.GM;
 w.open();const dialog=await w.panel();
 const person=key=>nodes(dialog).find(n=>n.dataset.profile===key);
 assert(person('pa')&&person('pr'));
 await person('pa').trigger('click');assert.match(text(dialog),/驻地甲城/);
 await person('pr').trigger('click');assert.match(text(dialog),/受托代表/);assert.match(text(dialog),/驻地乙城/);
 const epoch=w.c._tmStartRequestEpoch;
 const back=nodes(dialog).find(n=>n.tag==='button'&&text(n)==='返回');await back.trigger('click');await pause();
 assert(!w.selector());assert.strictEqual(w.c.GM,identity);assert.equal(w.entered(),0);
 assert.equal(w.attempts(),0);
 if(before){
  assert(!w.visible()&&!w.veils[0].closed&&w.timers.size===1);
  assert(w.legacy.classList.contains('show'),'only the old selection surface was restored');
  console.log('BASELINE original NewUI title remains hidden behind veil after cancel of native seat at another place');return;
 }
 assert(w.visible()&&w.veils[0].closed&&w.timers.size===0);
 assert.equal(identity.saveName,'旧存卷');assert.equal(w.c._pendingSaveName,undefined);
 assert.equal(w.c._pendingMapModeSid,undefined);
 const priorSheets=w.sheets.length;
 w.open();const next=await w.panel();
 assert(w.c._tmStartRequestEpoch>epoch);
 w.c.GameHooks.run('nativeStart:cancelled',epoch);await pause();
 assert.strictEqual(w.selector(),next);assert(!w.visible()&&!w.veils[1].closed);
 await next.trigger('cancel');await pause();
 assert(!w.selector());assert(w.visible()&&w.veils[1].closed&&w.timers.size===0);
 assert.equal(w.sheets.length,priorSheets+1,'cancellation is silent, not a launch failure');
 assert.equal(w.entered(),0);assert.equal(w.attempts(),0);assert.strictEqual(w.c.GM,identity);
 console.log('PASS real title + native chooser: two authored roles in different places; Return and Escape release the actual opening, and stale cancellation cannot close the next picker');
}
cancellation(process.argv.includes('--baseline-cancel')).catch(error=>{console.error(error.stack);process.exitCode=1;});
