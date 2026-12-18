'use strict';
// Actual NewUI decree, title and save screens. Fixed dialogue, a tiny initialized world,
// drawing ports, a minimal DOM and IndexedDB test backend; no developer/user credentials.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {prepareAuthor,installJudge,verify,exact,fact}=require('./smoke-referee-exam-quota-turn');
const {functionSource}=require('./lib-perf-round1');
const plain=x=>JSON.parse(JSON.stringify(x)),noop=()=>{},root=path.join(__dirname,'..');
const pick=(el,test)=>test(el)?el:el.children?.map(n=>pick(n,test)).find(Boolean);
const text=n=>typeof n==='string'?n:n.textContent;
function h(tag,props,...kids){
  if(!props||typeof props!=='object'||props.tag||Array.isArray(props)){kids.unshift(props);props={};}
  const node={tag,props,children:[],classList:{add:noop,remove:noop,toggle:noop},style:{},dataset:{},focus:noop,
    append(...nodes){this.children.push(...nodes.flat(Infinity).filter(x=>x!=null&&x!==false));},
    replaceChildren(...nodes){this.children=[];this.append(...nodes);},
    querySelector(name){return this.children.map(n=>pick(n,x=>x.tag?.split('.')[0]===name)).find(Boolean);}};
  let override;
  Object.defineProperty(node,'textContent',{get:()=>override??node.children.map(text).join(''),set:t=>{override=t;}});
  node.append(...kids);return node;
}
function load(c,file,bindings){
  const code=fs.readFileSync(path.join(root,file),'utf8').replace(/^import .*$/gm,'').replace(/^export /gm,'');
  const names=Object.keys(bindings);
  return vm.runInContext('(function('+names.join(',')+'){'+code+'\nreturn '+({'ui/adapter/edict.js':'{CATS,STYLES,archive,polish,applyPolished,draft,setDraft,hasAny,installBridge,promulgated,privateActs,togglePrivate,privateCraft,preparePrivateCraft,doPrivateCraft,suggestions,header}',
    'ui/screens/edict.js':'createEdict','ui/screens/saves.js':'openSaves','ui/screens/title.js':'createTitle','ui/screens/issues.js':'createIssues','ui/screens/welcome.js':'showWelcome',
    'ui/screens/referee-rehearsal.js':'openRehearsalTurn'})[file]+';})',c,{filename:file})(...Object.values(bindings));
}
async function until(test){
  for(let i=0;i<150;i++){const v=test();if(v)return v;await new Promise(r=>setImmediate(r));}
  assert.fail('expected a real title/archive control');
}
async function run(){
  const w=await prepareAuthor(),{c,game:g,db,B}=w;
  g.edicts=[];
  const fields=new Map(),sheets=[],mk=tag=>h(tag),events={};
  for(const id of ['launch','scn-page','bar','E','G','edict-polished','xinglu-pub','edict-polish-style'])
    fields.set(id,mk('div'));
  fields.get('edict-polish-style').value='elegant';
  const doc={body:mk('body'),createElement:mk,getElementById:id=>fields.get(id)||null,querySelector:()=>null,querySelectorAll:()=>[]};
  doc.body.append=el=>fields.set(el.id,el);
  const panel=fields.get('edict-polished');
  Object.defineProperty(panel,'innerHTML',{set(html){
    const match=html.match(/<textarea id="edict-polished-text"[^>]*>(.*?)<\/textarea>/s);
    if(match)fields.set('edict-polished-text',Object.assign(mk('textarea'),{value:match[1]}));
    else fields.delete('edict-polished-text');
  }});
  c.document=doc;c._$=id=>doc.getElementById(id);c.escHtml=String;c.addEventListener=noop;c.saveP=noop;c.GameHooks.run=noop;
  const juan=opts=>{
    let finish;const j={opts,reason:'',closed:new Promise(r=>{finish=r;}),get closing(){return !!this.reason;},
      close(reason){if(!this.closing){this.reason=reason;opts.onClosing?.(reason);finish(reason);}}};
    sheets.push(j);return j;
  };
  const cover=()=>({painted:Promise.resolve(),done:noop});
  const common={h,replaceChildren:(el,...kids)=>el.replaceChildren(...kids),bus:{emit:noop,on:()=>noop},num:x=>x,juan,cover,
    qianzi:()=>({getValue:()=> 'elegant'}),loadFonts:async()=>{},homography:()=>'',profileOf:noop};
  const E=load(c,'ui/adapter/edict.js',{});E.installBridge();
  const make=load(c,'ui/screens/edict.js',common),canvas=mk('main');
  const profile={desk:'案',docket:{name:'奏疏'},ling:{polish:'有司润色',archive:'往期诏令',promulgate:'钤玺颁行'},channels:[]};
  const game={edict:E,select:{date:()=>({text:'首月'})},on:(k,f)=>{(events[k]??=[]).push(f);return noop;}};
  const study={onFrame:noop,setShot:noop,setMemorialPaper:noop};
  const screen=make({root:canvas,study,game,profile:()=>profile});
  await screen.open();
  const order=pick(canvas,n=>n.props?.['aria-label']==='政令'),conduct=pick(canvas,n=>n.tag==='textarea.ed-conduct');
  const write=(input,value)=>{input.value=value;input.props.oninput();};
  const confirm=(s,label)=>s.opts.actions.find(x=>x.label===label).onclick({close:r=>s.close(r)});
  const polish=async()=>{
    const count=sheets.length;
    await pick(canvas,n=>n.tag==='button.slip').props.onclick();
    assert.equal(sheets.length,count+1,'the real no-key polish opens the prepared paper');
    const j=sheets.at(-1),clean=pick(j.opts.content,n=>n.tag==='textarea.ed-polished');
    assert.match(clean.value,/【政令】.*取士名额/);clean.value=exact;
    return j;
  };
  write(order,exact);write(conduct,'另拟行止，不随此诏。');
  assert.deepEqual(plain(B.request().draftKinds),['order','conduct']);
  const stale=await polish();write(order,exact+'另加一条。');confirm(stale,'颁行');
  assert.equal(stale.closing,false);assert.equal(g.edicts.length,0);stale.close('cancel');
  write(order,exact);
  const blank=await polish();pick(blank.opts.content,n=>n.tag==='textarea.ed-polished').value=' ';
  confirm(blank,'颁行');assert.equal(blank.closing,false);assert.equal(g.edicts.length,0);blank.close('cancel');
  const filed=await polish();confirm(filed,'入档');assert.equal(g.edicts[0].status,'draft');assert.equal(order.value,exact);
  const switched=await polish();
  c.GM={...g};confirm(switched,'颁行');assert.equal(g.edicts.length,1);assert.equal(switched.closing,false);switched.close('cancel');c.GM=g;
  const prior=await polish(),fresh=await polish();
  confirm(prior,'颁行');assert.equal(g.edicts.length,1);prior.close('cancel');
  confirm(fresh,'颁行');confirm(fresh,'颁行');
  assert.equal(g.edicts.length,2);assert.equal(order.value,'');
  assert.equal(conduct.value,'另拟行止，不随此诏。');assert.deepEqual(plain(B.request().draftKinds),['conduct']);
  const e=g.edicts.at(-1);assert(e._examPlacesOrigin&&g.qijuHistory.some(r=>r._edictRef===e.id));
  write(conduct,'');assert(B.request().ready);
  w.id=e.id;w.original=plain(e);
  await screen.close();
  const openTurn=load(c,'ui/screens/referee-rehearsal.js',common);
  Object.assign(game,{refereeTrial:{isWorld:()=>true,request:()=>B.request(),advance:(id,watch)=>B.run(id,watch),cancel:id=>B.stop(id)}});
  async function settle(){
    assert(openTurn(game));
    await confirm(sheets.at(-1),'确认预演本回合');
    const report=sheets.at(-1);
    assert.equal(report.opts.title,'预演回报',w.errors.join('\n'));
    assert.match(text(report.opts.content),/已按原回执核对/);
    report.close('ok');
  }
  installJudge(w,{invalidChronicle:true});
  await settle();
  installJudge(w,{requested:false});
  await settle();
  const keys=['autosave','slot_0'],stored=await Promise.all(keys.map(k=>db.api.load(k)));
  for(const {gameState:{GM}} of stored)verify(w,GM,GM._savedKeju,3);
  const rec=stored[1];
  c.fullLoadGame=async ({gameState})=>{
    c.GM=gameState.GM;c.P=gameState.P;c._tmLoadGen++;return true;
  };
  c.closeSaveManager=noop;
  const launch=fs.readFileSync(path.join(root,'tm-launch.js'),'utf8');
  vm.runInContext(['_cleanupOverlays','resetLaunchRuntimeShell','backToLaunch'].map(n=>functionSource(launch,n)).join('\n'),c);
  c.backToLaunch();
  const openSaves=load(c,'ui/screens/saves.js',common);
  const title=load(c,'ui/screens/title.js',{...common,openSaves,yapai:noop,zhou:noop,SHOTS:{title:{}},TITLE_TO_DESK:[],
    demoBuild:()=>false,fullscreenSupported:()=>false});
  const asks=w.asks();let opened=0;
  Object.assign(game,{scenarios:()=>[],refereeTrial:{isWorld:()=>true},config:{canQuit:()=>false},saves:{
    list:async()=>({slots:[{name:rec.name||'实际自动卷',turn:rec.turn,key:'slot:0',auto:true}],pre:null,desktop:[]}),
    load:async key=>{assert.equal(key,'slot:0');assert(await c.SaveManager.loadFromSlot(0));}
  }});
  const stage=mk('main'),menu=title({root:stage,stage,study,game,onEnter:async()=>{opened++;}});
  await menu.show();
  pick(stage,n=>n.tag?.startsWith('button')&&text(n).startsWith('續卷')).props.onclick();
  const shelf=sheets.at(-1);
  const read=await until(()=>pick(shelf.opts.content,n=>n.tag==='button.q-yapai'&&text(n)==='启封'));
  await read.props.onclick();assert.equal(shelf.reason,'ok');assert.equal(opened,1);
  verify(w,c.GM,c.GM._savedKeju,3);assert.equal(B.request().ready,false);assert.equal(w.asks(),asks);assert.equal(w.online(),0);
  await screen.open();
  pick(canvas,n=>n.tag==='button.q-yapai'&&text(n)==='往期诏令').props.onclick();
  const original=sheets.at(-1).opts.content;
  assert(pick(original,n=>n.tag==='p'&&text(n)===exact));
  assert(pick(original,n=>n.tag==='p.fb'&&text(n)===fact));
  for(const [i,key] of keys.entries())assert.deepEqual(await db.api.load(key),stored[i]);
  console.log('PASS actual decree publication and title archive UI, exact same receipt after two twin saves, no replay.');
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={h,pick,text,load};
