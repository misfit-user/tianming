'use strict';
// Real title, archive, adapter and SaveManager; only art and the storage device
// are substituted. No native bootstrap, model, or full-world loader.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {build}=require('esbuild');
const root=path.resolve(__dirname,'..');
function h(tag,props,...children) {
  if(!props || typeof props!=='object' || props.tag || Array.isArray(props)){children.unshift(props);props={};}
  return {tag,props,dataset:{},style:{},textContent:'',classList:{add(){},remove(){}},children:children.flat(Infinity).filter(Boolean),
    append(...items){this.children.push(...items.flat(Infinity).filter(Boolean));},replaceChildren(...items){this.children=[];this.append(...items);}};
}
const walk=n=>n?.tag?[n,...n.children.flatMap(walk)]:[];
const text=n=>n?.tag?n.textContent+n.children.map(text).join(''):String(n??'');
async function run() {
  const app=await build({stdin:{contents:"export {game} from './ui/adapter/game.js'; export {createTitle} from './ui/screens/title.js';",resolveDir:root},
    bundle:true,write:false,logLevel:'error',platform:'browser',format:'cjs',plugins:[{name:'paint',setup(b){
      b.onResolve({filter:/^(?:\.\.\/core\/dom\.js|\.\.\/kit\/index\.js|\.\/loading\.js)$/},a=>/\/screens\/(?:title|saves)\.js$/.test(a.importer)?{namespace:'paint',path:a.path}:null);
      b.onLoad({filter:/.*/,namespace:'paint'},a=>({contents:a.path.includes('/dom.')?
        'export const {h,replaceChildren}=ports;':a.path.includes('/loading.')?'export const {cover}=ports;':
        'export const {juan,yapai,qianzi,zhou,loadFonts}=ports;'}));
    }}]});
  for(const mirrorFirst of [false,true]) {
    const old={id:'autosave',name:'首日旧镜像',turn:1,timestamp:300,gameState:{GM:{turn:1,chars:[]},P:{}}};
    const real={id:'slot_0',name:'本人重新封缄',turn:2,timestamp:200,eraName:'开成',date:'开成五年春正月十五',gameState:{GM:{turn:2,chars:[]},P:{}}};
    const manual={id:'slot_1',name:'另外手存',turn:9};
    const rows=mirrorFirst?[old,real,manual]:[real,old,manual];
    const reads=[],sheets=[];
    let entered;
    const atDesk=new Promise(r=>{entered=r;});
    const noop=()=>{};
    const c={console:{...console,warn:noop},URL,URLSearchParams,Blob,performance,setTimeout,clearTimeout,structuredClone,module:{exports:{}},
      location:new URL('http://127.0.0.1/'),MutationObserver:class{observe(){}},localStorage:{getItem:()=>null},
      document:{readyState:'complete',querySelectorAll:()=>[],getElementById:()=>null,documentElement:{classList:{contains:()=>false}},body:h('body')},
      GM:{running:false,turn:7},P:{scenarios:[],conf:{}},addEventListener:noop,startGame:noop,doActualStart:noop,_endTurnInternal:noop,
      toast:noop,_$:()=>null,
      TM_SaveDB:{list:async()=>rows,isAvailable:()=>true,load:async id=>{reads.push(id);return rows.find(s=>s.id===id);}},
      fullLoadGame:async save=>{c.GM=save.gameState.GM;return true;},
      ports:{h,replaceChildren:(n,...items)=>n.replaceChildren(...items),cover:()=>({painted:Promise.resolve(),done:noop}),
        loadFonts:async()=>{},juan(opts){typeChecked(opts);const sheet={opts,close:noop};sheets.push(sheet);return sheet;}}};
    function typeChecked(opts){assert.equal(opts.title,'案卷目录');}
    c.window=c;vm.createContext(c);
    vm.runInContext(fs.readFileSync(path.join(root,'tm-save-manager.js'),'utf8'),c,{filename:'tm-save-manager.js'});
    // The legacy close/progress DOM is not part of the title archive.
    c.showLoading=c.hideLoading=c.closeSaveManager=noop;
    vm.runInContext(app.outputFiles[0].text,c,{filename:'title-archive.bundle.js'});
    const {game,createTitle}=c.module.exports, rootNode=h('main');
    const title=createTitle({root:rootNode,study:{onFrame:noop,setShot:noop},game,onEnter:entered});
    await title.show();
    walk(rootNode).find(n=>n.tag==='button'&&text(n).startsWith('續卷')).props.onclick();
    let auto;
    for(let i=0;i<30&&!auto;i++){
      await new Promise(r=>setImmediate(r));
      auto=walk(sheets[0]?.opts.content).find(n=>n.tag==='div.sv-card.auto');
    }
    assert(auto,'title continuation directory did not render the automatic volume');
    assert.equal(text(walk(auto).find(n=>n.tag==='h4')),real.name,'older mirror must not label the numbered volume');
    assert.match(text(walk(auto).find(n=>n.tag==='div.sv-meta')),/开成五年春正月十五.*第[二两2]回合/);
    assert.deepEqual(reads,[],'listing is metadata-only');
    await walk(auto).find(n=>n.tag.startsWith('button.')&&text(n)==='启封').props.onclick();
    await atDesk;
    assert.deepEqual(reads,['slot_0']);
    assert.equal(c.GM.turn,real.turn);
    const steady=await game.saves.list();
    assert.equal(steady.slots.find(x=>x.slot===1).name,manual.name);
    rows.splice(rows.indexOf(real),1);
    assert.equal((await game.saves.list()).slots[0].name,old.name,'legacy mirror-only listing behavior unchanged');
  }
  console.log('PASS ordinary title continuation: both metadata orders label slot_0, then original opener reads exactly slot_0.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
