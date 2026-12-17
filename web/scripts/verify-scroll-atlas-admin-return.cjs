'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const web=process.argv[2]||path.resolve(__dirname,'..');
const w=fs.readFileSync(path.join(web,'preview','scroll-workshop.js'),'utf8');
const a=w.indexOf('  function canResumeAtlasAdmin('),b=w.indexOf('  async function checkSandbox(',a);
assert(a>=0&&b>a);
const run=new Function('env',`
  const {slot,other,work,calls,draft}=env;
  const doc='案卷一', m=4, section=1, r=3, adminId='同卷甲';
  const E=x=>x, icon=E, sheet={}, app={}, state={},adapter={};
  let atlasOrigin,atlasBookmark,atlasStudio;
  const atlasTargetKey=x=>typeof x==='string'?x:x?.id||(x?.scope?JSON.stringify([x.owner,x.scope]):'');
  const mapReturn=x=>atlasTargetKey(x)===atlasBookmark?.key?atlasBookmark.view:null;
  const view={section,r,adminId,query:'直隶',tab:242,list:140,scroll:183,path:null,action:'mapHere'};
  const captureView=()=>view,currentAdmin=()=>slot;
  const close=()=>{},shut=close,clearDesk=close,agentDesk={setFocus:close,closeReview:close};
  const table={link:x=>({id:x.id}),cells:new Map([[slot.id,slot],[other.id,other]])},adminIndex=()=>table;
  const focusAdmin=x=>calls.push(['selection',x.id]);
  const syncSummary=()=>calls.push(['summary']),renderWork=()=>calls.push(['work']);
  const restoreView=x=>calls.push(['restore',x]);
  const $=()=>work,restoreRevision=()=>{},root={};
  const window={TM:{ScrollAtlas:{create:api=>({
    active:()=>false,leave:silent=>calls.push(['leave',silent]),open:(id,invite,pack,opts)=>calls.push(['open',id,opts])
  }),}}};
  window.TM.ScrollAtlas.create=api=>{
    env.api=api;
    return {active:()=>false,leave:silent=>calls.push(['leave',silent]),open:(id,invite,pack,opts)=>calls.push(['open',id,opts])};
  };
  ${w.slice(a,b)}
  return {mapPage, canResumeAtlasAdmin,view,table, state:()=>({atlasOrigin,atlasBookmark})};
`);
const slot={id:'甲',pathKey:'adminHierarchy.player.divisions.3.children.2'};
const other={id:'乙',pathKey:'adminHierarchy.player.divisions.3.children.3'};
const calls=[], draft={value:'未发国师手稿'}, work={classList:{remove:()=>{}},focus:()=>calls.push(['focus'])};
const env={slot,other,work,calls,draft};
const engine=run(env);
engine.mapPage('甲',false,'',{returnToMap:true});
const o=engine.state().atlasOrigin;
const camera={layer:'roads',camera:{x:17,y:37,s:1.6}};
assert(!engine.canResumeAtlasAdmin({...o,document:'另一卷'},slot,{id:'甲'},engine.table));
assert(!engine.canResumeAtlasAdmin(o,other,{id:'乙'},engine.table));
assert(!engine.canResumeAtlasAdmin(o,slot,{id:'乙'},engine.table));
env.api.admin({id:'甲'},camera);
assert.deepEqual(calls.slice(1),[['leave',true],['summary'],['work'],['restore',engine.view]]);
assert.equal(engine.state().atlasBookmark.view,camera);
assert.equal(draft.value,'未发国师手稿');
engine.mapPage('甲',false,'',{returnToMap:true});
assert.equal(calls.at(-1)[2].resume,camera);
env.api.admin({id:'乙'},camera);
assert.deepEqual(calls.slice(-2),[['leave',true],['selection','乙']]);
const count=calls.length;
assert.throws(()=>env.api.admin({id:'不认识'},camera),/没有唯一/);
assert.equal(calls.length,count);
console.log('PASS: 同卷同一辖区回原页签、筛词及滚动，舆图层与镜头书签不丢；不同辖区不误复用。');
