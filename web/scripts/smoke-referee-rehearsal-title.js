'use strict';
// Exercise the real title screen with tiny DOM/animation ports and an explicit
// grant witness. No real scenario, files, model or account is opened by this test.
const assert=require('node:assert/strict'),path=require('node:path'),vm=require('node:vm'),esbuild=require('esbuild');
const nodes=x=>x&&typeof x==='object'?[x,...(x.children||[]).flatMap(nodes)]:[];
const show=x=>typeof x==='string'?x:(x?.children||[]).map(show).join('');
function h(tag,attrs,...children){
 if(!attrs||typeof attrs!=='object'||attrs.tag||Array.isArray(attrs)){children.unshift(attrs);attrs={};}
 const n={tag,attrs,children:children.flat(Infinity).filter(x=>x!=null&&x!==false),
   classList:{add(){},remove(){},toggle(){}},append(...rows){this.children.push(...rows);},
   replaceChildren(...rows){this.children=rows;}};
 return n;
}
async function title(ports){
 const names=Object.keys(ports);
 const out=await esbuild.build({
  entryPoints:[path.join(__dirname,'../ui/screens/title.js')],bundle:true,write:false,format:'cjs',platform:'browser',
  plugins:[{name:'isolated-title-ports',setup(b){
   b.onResolve({filter:/^\.\.?\//},a=>({path:a.path,namespace:'test-title'}));
   b.onLoad({filter:/.*/,namespace:'test-title'},()=>({contents:'export const {'+names.join(',')+'}=ports;'}));
  }}]
 });
 const module={exports:{}};
 vm.runInNewContext(out.outputFiles[0].text,{module,ports,setTimeout});
 return module.exports.createTitle;
}
(async()=>{
 const chapters=[
  {id:'sc-tang840-840',name:'晚唐·开成五年',official:true},
  {id:'sc-tianqi7-1627',name:'天启七年',official:true},
  {id:'unofficial',name:'私人卷',official:false}
 ];
 for(const preview of [false,true]){
  const sheets=[],starts=[],loads=[];
  let grant=null,visits=0;
  const create=await title({h,juan(opts){
   const view={opts,reason:'',get closing(){return !!this.reason;},close(reason){view.reason=reason;}};
   sheets.push(view);return view;
  },yapai(){},qianzi(choices,opts){return h('div.mode',{choices,opts});},zhou(){},loadFonts(){},num:x=>x,SHOTS:{title:{}},TITLE_TO_DESK:[],
   profileOf(){},openSettings(){},openSaves(x){loads.push(x.inGame);},demoBuild:()=>false,switchUiMode(){},
   fullscreenSupported:()=>false,isBrowserFullscreen:()=>false,toggleBrowserFullscreen(){},onFullscreenChange(){},
   cover:()=>({painted:Promise.resolve(),done(){}}),plainError:x=>x});
  const root=h('main'),stage={};
  const game={config:{canQuit:()=>false},scenarios:()=>chapters,
   refereeTrial:{isWorld:()=>preview,offered:id=>grant!==null&&(!id||id===grant)},
   once(){return ()=>{};},async newGame(id,opts){starts.push({id,mode:opts.gameMode,offline:opts.rehearsal,...(opts.turnTiming&&{timing:opts.turnTiming})});}};
  const home=create({root,stage,study:{onFrame(){},setShot(){}},game,onEnter:async()=>{visits++;}});
  await home.show();
  const menu=label=>nodes(root).find(n=>n.tag.startsWith('button')&&show(n).includes(label));
  const choose=()=>{menu('開卷').attrs.onclick();return sheets.at(-1);};
  const buttons=j=>j.opts.actions||[];
  const names=j=>buttons(j).map(a=>a.label).join('|');
  const items=j=>nodes(j.opts.content).filter(n=>n.tag.startsWith('button.pick-item')).map(show);
  const launch=j=>buttons(j)[0].onclick({close:j.close});
  if(preview){
   menu('續卷').attrs.onclick();assert.deepEqual(loads,[false]);
   const denied=choose();
   assert.equal(names(denied),'');assert.match(show(denied.opts.content),/读回不会恢复预演资格/);
   grant='unofficial';const unsupported=choose();
   assert.equal(names(unsupported),'');assert.equal(starts.length,0);
   grant='sc-tang840-840';
   menu('天启七年').attrs.onclick();
   assert.equal(names(sheets.at(-1)),'','explicitly picking another volume cannot silently switch scenarios');
   const stale=choose();
   assert.equal(items(stale).length,1);assert.match(items(stale)[0],/晚唐/);
   assert.match(show(stale.opts.content),/只用离线固定答复/);
   assert.equal(names(stale),'隔离的离线裁判预演');
   grant=null;launch(stale);
   assert.equal(stale.reason,'expired');assert.match(sheets.at(-1).opts.note,/暂无开卷许可/);
   grant='sc-tang840-840';launch(stale);assert.equal(starts.length,0,'a used denial control cannot reactivate');
   const fresh=choose();assert.equal(nodes(fresh.opts.content).filter(n=>n.tag==='div.mode').length,1);
   launch(fresh);launch(fresh);
   await new Promise(r=>setImmediate(r));
   assert.deepEqual(starts,[{id:'sc-tang840-840',mode:'yanyi',offline:true}]);assert.equal(visits,1);
  }else{
   menu('續卷').attrs.onclick();assert.deepEqual(loads,[false]);
   const ordinary=choose();
   assert.equal(items(ordinary).length,3);assert.match(show(ordinary.opts.content),/演义任 AI 铺陈/);
   assert.equal(names(ordinary),'展卷');
   const time=j=>nodes(j.opts.content).find(n=>n.tag==='div.mode'&&n.attrs.choices[0].value==='daily');
   assert.equal(time(ordinary).attrs.opts.value,'daily');
   time(ordinary).attrs.opts.onchange('traditional');ordinary.close('dismiss');launch(ordinary);
   assert.equal(starts.length,0,'choice on a dismissed scroll cannot open a game');
   const next=choose();assert.equal(time(next).attrs.opts.value,'daily');
   time(next).attrs.opts.onchange('traditional');launch(next);
   await new Promise(r=>setImmediate(r));
   assert.deepEqual(starts,[{id:'sc-tang840-840',mode:'yanyi',offline:false,timing:'traditional'}]);assert.equal(visits,1);
  }
 }
 console.log('PASS real title selects only an existing official isolation grant, never falls through to ordinary play');
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
